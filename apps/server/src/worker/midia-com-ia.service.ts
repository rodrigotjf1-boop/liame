import { type Database, type Tx, withSystem } from '@liame/database';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { conferirReceita, contextoDaReceita, mensagemDaReceita, PROMPT_CRIATIVO_MIDIA, type ReceitaConferida, RespostaDaReceita, TAREFA_CRIATIVO_MIDIA, WORKFLOW_DO_CRIATIVO_MIDIA } from '../ai/criativo/midia.js';
import { CRIATIVO } from '../ai/criativo/prompt.js';
import { AiError, type AiErrorCode, AiGateway } from '../ai/gateway.js';
import { LIMITES_DAS_IMAGENS } from '../ai/imagens.js';
import { naTransacaoDaEmpresa } from '../ai/na-empresa.js';
import { registrarRecusa } from '../ai/recusas.js';
import { funcionarioAtivo } from '../ai/registro/ativacao.js';
import { conferirImagem, contextoDaImagem, mensagemDaImagem, oQueOAjustePediu, PROMPT_COMPLIANCE_IMAGEM, RespostaDaImagem, TAREFA_COMPLIANCE_IMAGEM, WORKFLOW_DO_COMPLIANCE_IMAGEM } from '../ai/revisor/imagem.js';
import { activeTraceId, writeAudit } from '../audit/audit.js';
import { ITENS_NO_CALENDARIO, criacaoLigada } from '../conteudo/criacao-ia.js';
import { FORMATOS_COM_AJUSTE, fotoCriadaPelaIa, IA_NA_MIDIA_EM_CURSO, nivelQueVale, planoDoItemNoTeto } from '../conteudo/ia-na-midia.js';
import { currentTx } from '../context/request-context.js';
import { DATABASE } from '../database/database.module.js';
import { DmsGraphService } from '../dms-graph/dms-graph.service.js';
import { FlagService } from '../flags/flag.service.js';
import { carregarSharp } from '../fotos/processar.js';
import { ARMAZEM_DE_IMAGENS, type ArmazemDeImagens } from '../imagens/armazem.js';
import { type JobScope, tenantFilter } from './outbox-publisher.js';

// A IA no material (plano de conteúdo, PC15, parte 2; §18.4, §18.5 e §18.8; D-PC-71 e D-PC-82; protótipo P51): a rotina
// que ajusta a foto do item no nível "Ajustes com IA". A ordem é a da §18.5: o Criativo escreve a receita (conferida pelo
// código, L6; tenta de novo uma vez), o DMS Graph edita (a franquia lida antes do gasto), o Compliance da imagem confere o
// antes e o depois (L1 e L2) e o código decide. Passou: a foto ajustada entra em Fotos e toma o lugar da original no item
// que ainda não tem peça nem decisão; senão (e sempre no "Refazer esta mídia"), chega ao lado da atual, e a pessoa fica com
// uma das duas. A peça da semana espera a vez da IA na foto (`esperaAIaNaMidia`). Cada passo grava o que fez; o worker que
// cai no meio devolve o item à fila sozinho (a reserva vence) e não cobra de novo o que o Graph já fez (a mesma chave).
// Nada cai calado: o que impede (a função desligada, o Graph desligado, a franquia que acabou, a IA sem rota) fica no item
// com o motivo, e a peça segue com a original.

/** A reserva de um item; o worker que cai no meio devolve o item à fila quando ela vence. */
const RESERVA = '15 minutes';
/** As tentativas de um item (a reserva conta uma); depois, a original fica, com o motivo. */
const TENTATIVAS_MAXIMAS = 3;
/** A espera antes de tentar de novo o que falhou por fora (a IA fora do ar, o Graph sem resposta). */
const ESPERA_MS = 10 * 60_000;
/** Os erros da IA que passam: o item volta à fila (os outros deixam a original, com o motivo). */
const DE_NOVO_NA_IA: ReadonlySet<AiErrorCode> = new Set<AiErrorCode>(['indisponivel', 'teto', 'limite-usuario', 'travada']);

export type VezDaMidia = { status: 'feita' | 'mantida' | 'original' | 'barrada' | 'falhou' | 'de_novo' | 'ocupada'; motivo?: string };

type ItemLido = {
  id: string;
  tenant_id: string;
  plan_id: string;
  brand_id: string;
  format: string;
  idea: string | null;
  status: string;
  plan_status: string;
  level: string;
  photo_id: string | null;
  decision: string | null;
  post_id: string | null;
  piece_status: string | null;
  ai_media_status: string | null;
  ai_media_request: string | null;
  ai_media_request_key: string | null;
  ai_media_attempts: number;
  brand_name: string | null;
};

type FotoLida = { id: string; kind: string; status: string; removed_at: Date | null; edited_from_id: string | null; edited_at: Date | null; ai_created_at: Date | null; object_key: string | null; width: number | null; height: number | null; light_high: string | number | null };

@Injectable()
export class MidiaComIaService {
  private readonly logger = new Logger('midia-com-ia');

  constructor(
    @Inject(DATABASE) private readonly database: Database | null,
    @Inject(ARMAZEM_DE_IMAGENS) private readonly armazem: ArmazemDeImagens,
    private readonly gateway: AiGateway,
    private readonly flags: FlagService,
    private readonly graph: DmsGraphService,
  ) {}

  /**
   * Abre a vez dos itens no nível "Ajustes com IA" ainda sem a IA na foto: a fila, ou o motivo de ficar com a original
   * (o formato que esta parte não ajusta). Só itens do calendário de planos vivos, com foto.
   */
  async abrir(limite = 200, scope: JobScope = {}, agora = new Date()): Promise<number> {
    if (!this.database) return 0;
    const quando = agora.toISOString();
    return withSystem(this.database.db, async (tx) => {
      const r = await tx.execute<{ id: string }>(sql`
        with novos as materialized (
          select i.id, i.format from liame.content_plan_item i
            join liame.content_plan p on p.id = i.plan_id and p.tenant_id = i.tenant_id
           where i.ai_media_status is null and i.photo_id is not null and i.post_id is null and not ${fotoCriadaPelaIa(sql`i`)}
             and i.status in ${[...ITENS_NO_CALENDARIO]} and p.status in ('proposto', 'aprovado')
             and ${nivelQueVale(sql`i`, sql`p`)} = 'ajustes'
             ${tenantFilter(scope, sql`i.tenant_id`)}
           order by i.id
           limit ${limite}
           for update of i skip locked
        )
        update liame.content_plan_item i
           set ai_media_status = case when n.format in ${[...FORMATOS_COM_AJUSTE]} then 'na_fila' else 'original' end,
               ai_media_reason = case when n.format in ${[...FORMATOS_COM_AJUSTE]} then null else 'formato' end,
               ai_media_next_at = case when n.format in ${[...FORMATOS_COM_AJUSTE]} then ${quando}::timestamptz end,
               updated_at = ${quando}::timestamptz
          from novos n
         where i.id = n.id
        returning i.id`);
      return r.rows.length;
    });
  }

  /** Reserva os itens cuja vez chegou (SKIP LOCKED, a tentativa contada na reserva) e trata cada um, na ordem. */
  async executarLote(limite = 2, scope: JobScope = {}, agora = new Date()): Promise<Array<{ id: string; feito: VezDaMidia }>> {
    if (!this.database) return [];
    const quando = agora.toISOString();
    const reservados = await withSystem(this.database.db, async (tx) =>
      (
        await tx.execute<{ id: string; tenant_id: string }>(sql`
          with devidos as materialized (
            select i.id from liame.content_plan_item i
             where i.ai_media_status in ${[...IA_NA_MIDIA_EM_CURSO]} and i.ai_media_next_at <= ${quando}::timestamptz
               -- O teto do plano (D-PC-79): no plano que chegou a 120% da estimativa, o ajuste que ainda não começou espera o
               -- "Continuar" (no where, antes do limit: V84). O que já começou termina.
               and not (i.ai_media_status = 'na_fila' and ${planoDoItemNoTeto(sql`i`)})
               ${tenantFilter(scope, sql`i.tenant_id`)}
             order by i.ai_media_next_at, i.id
             limit ${limite}
             for update of i skip locked
          )
          update liame.content_plan_item i
             set ai_media_status = 'fazendo', ai_media_next_at = ${quando}::timestamptz + ${RESERVA}::interval,
                 ai_media_attempts = least(i.ai_media_attempts + 1, 10)
            from devidos d
           where i.id = d.id
          returning i.id, i.tenant_id`)
      ).rows,
    );
    const feitos: Array<{ id: string; feito: VezDaMidia }> = [];
    for (const r of reservados) {
      let feito: VezDaMidia;
      try {
        feito = await this.tratar(r.tenant_id, r.id, agora);
      } catch (err) {
        // Falha fora do previsto: o item volta à fila mais tarde (ou fica com a original, depois das tentativas).
        this.logger.error(`item ${r.id}: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
        feito = await this.deNovoOuOriginal(r.tenant_id, r.id, 'erro', agora);
      }
      feitos.push({ id: r.id, feito });
    }
    return feitos;
  }

  private async tratar(tenantId: string, itemId: string, agora: Date): Promise<VezDaMidia> {
    const lido = await this.naEmpresa(tenantId, async () => {
      const tx = currentTx();
      const item = (
        await tx.execute<ItemLido>(sql`
          select i.id, i.tenant_id, i.plan_id, p.brand_id, i.format, i.idea, i.status, p.status as plan_status, ${nivelQueVale(sql`i`, sql`p`)} as level,
                 i.photo_id, i.decision, i.post_id, i.piece_status, i.ai_media_status, i.ai_media_request, i.ai_media_request_key::text as ai_media_request_key,
                 i.ai_media_attempts, b.name as brand_name
            from liame.content_plan_item i
            join liame.content_plan p on p.id = i.plan_id and p.tenant_id = i.tenant_id
            left join liame.brand b on b.id = p.brand_id
           where i.id = ${itemId} and i.tenant_id = ${tenantId}`)
      ).rows[0];
      if (!item || item.ai_media_status !== 'fazendo') return null;
      const fotos = item.photo_id ? await this.fotosDoItem(tx, tenantId, item.photo_id) : [];
      const ativo = await funcionarioAtivo(tx, { tenantId, brandId: item.brand_id, agentKey: CRIATIVO.key, ativoPorPadrao: CRIATIVO.ativoPorPadrao });
      return { item, fotos, ativo };
    });
    if (!lido) return { status: 'ocupada' };
    const { item, fotos, ativo } = lido;
    const pedido = item.ai_media_request;
    const final = (status: 'mantida' | 'original' | 'falhou', motivo: string, explicacao: string | null = null) => this.fechar(item, { status, motivo, explicacao }, agora);

    // ---- 1. O item ainda serve: no calendário, plano vivo, o nível, o formato e a foto original. O item com a peça já
    // feita (o nível mudado na gaveta, ou o "Refazer esta mídia") recebe a versão nova ao lado, nunca a troca.
    if (!(ITENS_NO_CALENDARIO as readonly string[]).includes(item.status) || !['proposto', 'aprovado'].includes(item.plan_status)) return final('original', 'item_fora');
    if (item.level !== 'ajustes' && !pedido) return final('original', 'nivel');
    if (!(FORMATOS_COM_AJUSTE as readonly string[]).includes(item.format)) return final('original', 'formato');
    const atual = fotos.find((f) => f.id === item.photo_id);
    // A edição parte sempre da foto original (a do item, ou a de onde veio a ajustada).
    const original = atual?.edited_from_id ? fotos.find((f) => f.id === atual.edited_from_id) : atual;
    if (!atual || !original || original.kind !== 'foto_produto' || original.status !== 'pronta' || original.removed_at || !original.object_key || !original.width || !original.height) return final('original', atual?.edited_from_id ? 'original_saiu' : 'foto');
    if (atual.edited_at && !pedido) return final('mantida', 'ja_ajustada');
    // A mídia criada do zero pela IA (A7, W15d) não volta a ser ajustada: ela já foi conferida como criada.
    if (atual.ai_created_at) return final('mantida', 'criada_pela_ia');
    if (!(await criacaoLigada(this.flags, { tenantId }, item.brand_id))) return final('original', 'funcao_desligada');
    if (!ativo) return final('original', 'criativo_desligado');
    // O Graph pronto (a ligação, a permissão e a franquia de agora), sem gasto: antes da receita, para não gastar IA numa
    // foto que ele não vai editar. A edição confere de novo.
    const graph = await this.graph.prontoParaEditarPeloPlano(tenantId);
    if (!graph.ok) return graph.definitivo ? final('original', graph.motivo) : this.deNovoOuOriginal(tenantId, item.id, graph.motivo, agora);

    // ---- 2. A receita do Criativo (L6): conferida pelo código; a fora do catálogo tenta de novo uma vez.
    const jpegOriginal = await this.reduzir(await this.armazem.ler(original.object_key), TAREFA_CRIATIVO_MIDIA);
    const pedidoDaReceita = {
      marca: item.brand_name ?? 'a marca',
      nivel: 'ajustes' as const,
      formato: item.format,
      medidas: { largura: original.width, altura: original.height, parteMaisClara: original.light_high === null ? null : Number(original.light_high) },
      ideia: item.idea,
      pedidoDaPessoa: pedido,
      foto: jpegOriginal,
    };
    let receita: ReceitaConferida | null = null;
    for (let vez = 0; vez < 2 && !receita; vez++) {
      let r: Awaited<ReturnType<AiGateway['structured']>>;
      try {
        r = await this.gateway.structured({
          tenantId,
          brandId: item.brand_id,
          userId: null,
          workflow: WORKFLOW_DO_CRIATIVO_MIDIA,
          task: TAREFA_CRIATIVO_MIDIA,
          promptVersion: `${PROMPT_CRIATIVO_MIDIA.key}@${PROMPT_CRIATIVO_MIDIA.version}`,
          instructions: PROMPT_CRIATIVO_MIDIA.content,
          context: contextoDaReceita(pedidoDaReceita),
          messages: [{ role: 'user', content: mensagemDaReceita(pedidoDaReceita) }],
          schema: RespostaDaReceita,
        });
      } catch (err) {
        if (!(err instanceof AiError)) throw err;
        return this.quandoAIaNaoResponde(item, err, agora);
      }
      await this.somarCusto(item, r.costUsdMicros);
      const lida = RespostaDaReceita.safeParse(r.object);
      const c = lida.success ? conferirReceita(lida.data, { nivel: 'ajustes', formato: item.format }) : ({ ok: false, motivo: 'formato', detalhe: '' } as const);
      if (c.ok) receita = c.receita;
      else {
        await registrarRecusa(this.banco(), { tenantId, brandId: item.brand_id, userId: null, usageId: r.usageId, member: CRIATIVO.key, workflow: WORKFLOW_DO_CRIATIVO_MIDIA, kind: c.motivo === 'formato' ? 'formato' : 'regra', rules: [c.motivo] });
      }
    }
    if (!receita) return final('original', 'receita_recusada');
    if (receita.decisao === 'manter') return final('mantida', pedido ? 'pedido_sem_ajuste' : 'ja_serve', receita.explicacao);

    // ---- 3. A edição pelo DMS Graph, com a franquia lida antes do gasto; a mesma chave não cobra de novo.
    const edicao = await this.graph.editarPeloPlano({ tenantId, fotoId: original.id, opcoes: receita.opcoes, pedido: receita.pedido, chave: `${item.id}:${item.ai_media_request_key ?? 'plano'}` });
    if (!edicao.ok) return edicao.definitivo ? final('original', edicao.motivo, receita.explicacao) : this.deNovoOuOriginal(tenantId, item.id, edicao.motivo, agora);

    // ---- 4. O Compliance da imagem: o antes e o depois; qualquer problema barra, e a original fica.
    let conferencia: ReturnType<typeof conferirImagem>;
    try {
      const antes = await this.reduzir(Buffer.from(jpegOriginal), TAREFA_COMPLIANCE_IMAGEM);
      const depois = await this.reduzir(Buffer.from(edicao.jpeg), TAREFA_COMPLIANCE_IMAGEM);
      const p = { marca: pedidoDaReceita.marca, oQueFoiPedido: oQueOAjustePediu(receita.opcoes, receita.pedido), antes, depois };
      const r = await this.gateway.structured({
        tenantId,
        brandId: item.brand_id,
        userId: null,
        workflow: WORKFLOW_DO_COMPLIANCE_IMAGEM,
        task: TAREFA_COMPLIANCE_IMAGEM,
        promptVersion: `${PROMPT_COMPLIANCE_IMAGEM.key}@${PROMPT_COMPLIANCE_IMAGEM.version}`,
        instructions: PROMPT_COMPLIANCE_IMAGEM.content,
        context: contextoDaImagem(p),
        messages: [{ role: 'user', content: mensagemDaImagem(p) }],
        schema: RespostaDaImagem,
      });
      await this.somarCusto(item, r.costUsdMicros);
      conferencia = conferirImagem(r.object);
    } catch (err) {
      if (!(err instanceof AiError)) throw err;
      // Sem a conferência, a foto ajustada não entra: a prévia sai.
      await this.naEmpresa(tenantId, () => this.graph.descartarEdicaoDoPlano(currentTx(), tenantId, edicao.id));
      return this.quandoAIaNaoResponde(item, err, agora);
    }

    // ---- 5. O código decide e grava, numa transação: a foto em Fotos e o item (a troca só se nada mudou desde a leitura).
    const passos = [{ tool: 'editar_imagem', options: receita.opcoes, prompt: receita.pedido }];
    return this.naEmpresa(tenantId, async () => {
      const tx = currentTx();
      const q = agora.toISOString();
      if (!conferencia.ok) {
        await this.graph.descartarEdicaoDoPlano(tx, tenantId, edicao.id);
        const r = await tx.execute(sql`
          update liame.content_plan_item
             set ai_media_status = 'barrada', ai_media_reason = 'compliance', ai_media_explanation = ${receita.explicacao}, ai_media_steps = ${JSON.stringify(passos)}::jsonb,
                 ai_media_compliance = ${`{${conferencia.problemas.join(',')}}`}::text[], ai_media_next_at = null, updated_at = ${q}::timestamptz
           where id = ${item.id} and tenant_id = ${tenantId} and ai_media_status = 'fazendo'
          returning id`);
        if (r.rows.length) await this.auditar(tx, item, 'conteudo.midia_ia_barrada', { problemas: conferencia.problemas, edicao: edicao.id });
        return r.rows.length ? { status: 'barrada', motivo: conferencia.problemas.join(',') } : { status: 'ocupada' };
      }
      // Toma o lugar da original só no item sem pedido da pessoa, sem decisão e sem peça; senão, chega ao lado. O item
      // primeiro: se ele saiu da vez no meio (a pessoa mudou o nível), a prévia sai e nada fica solto em Fotos.
      const r = await tx.execute<{ trocou: boolean }>(sql`
        update liame.content_plan_item
           set photo_id = case when ${pedido === null} and decision is null and post_id is null and photo_id = ${original.id} then ${edicao.id}::uuid else photo_id end,
               ai_media_candidate_id = case when ${pedido === null} and decision is null and post_id is null and photo_id = ${original.id} then null else ${edicao.id}::uuid end,
               ai_media_status = 'feita', ai_media_reason = null, ai_media_explanation = ${receita.explicacao}, ai_media_steps = ${JSON.stringify(passos)}::jsonb,
               ai_media_compliance = '{}'::text[], ai_media_next_at = null, updated_at = ${q}::timestamptz
         where id = ${item.id} and tenant_id = ${tenantId} and ai_media_status = 'fazendo'
        returning (photo_id = ${edicao.id}::uuid) as trocou`);
      const l = r.rows[0];
      if (!l) {
        await this.graph.descartarEdicaoDoPlano(tx, tenantId, edicao.id);
        return { status: 'ocupada' };
      }
      await this.graph.confirmarEdicaoDoPlano(tx, tenantId, edicao.id);
      await this.auditar(tx, item, 'conteudo.midia_ia_feita', { edicao: edicao.id, original: original.id, no_lugar: l.trocou, pedido: pedido !== null });
      return { status: 'feita' };
    });
  }

  /**
   * A IA desligada, sem rota, a entrada grande ou parada: a original fica, com o motivo. Fora do ar, no teto, no limite ou
   * travada pela distribuição: tenta de novo mais tarde (depois das tentativas, a original fica, com o motivo).
   */
  private quandoAIaNaoResponde(item: ItemLido, err: AiError, agora: Date): Promise<VezDaMidia> {
    const motivo = `ia_${err.code.replace(/-/g, '_')}`;
    if (DE_NOVO_NA_IA.has(err.code)) return this.deNovoOuOriginal(item.tenant_id, item.id, motivo, agora);
    return this.fechar(item, { status: 'original', motivo, explicacao: null }, agora);
  }

  /** Volta à fila, mais tarde; depois das tentativas, a original fica, com o motivo. */
  private async deNovoOuOriginal(tenantId: string, itemId: string, motivo: string, agora: Date): Promise<VezDaMidia> {
    const q = agora.toISOString();
    const ate = new Date(agora.getTime() + ESPERA_MS).toISOString();
    const r = await this.naEmpresa(tenantId, () =>
      currentTx().execute<{ ai_media_status: string }>(sql`
        update liame.content_plan_item
           set ai_media_status = case when ai_media_attempts >= ${TENTATIVAS_MAXIMAS} then 'original' else 'na_fila' end,
               ai_media_reason = ${motivo.slice(0, 60)},
               ai_media_next_at = case when ai_media_attempts >= ${TENTATIVAS_MAXIMAS} then null else ${ate}::timestamptz end,
               updated_at = ${q}::timestamptz
         where id = ${itemId} and tenant_id = ${tenantId} and ai_media_status = 'fazendo'
        returning ai_media_status`),
    );
    const s = r.rows[0]?.ai_media_status;
    return s === 'original' ? { status: 'original', motivo } : s ? { status: 'de_novo', motivo } : { status: 'ocupada' };
  }

  private async fechar(item: ItemLido, f: { status: 'mantida' | 'original' | 'falhou'; motivo: string; explicacao: string | null }, agora: Date): Promise<VezDaMidia> {
    const q = agora.toISOString();
    const r = await this.naEmpresa(item.tenant_id, () =>
      currentTx().execute(sql`
        update liame.content_plan_item
           set ai_media_status = ${f.status}, ai_media_reason = ${f.motivo.slice(0, 60)}, ai_media_explanation = ${f.explicacao}, ai_media_next_at = null, updated_at = ${q}::timestamptz
         where id = ${item.id} and tenant_id = ${item.tenant_id} and ai_media_status = 'fazendo'
        returning id`),
    );
    return r.rows.length ? { status: f.status, motivo: f.motivo } : { status: 'ocupada' };
  }

  private async fotosDoItem(tx: Tx, tenantId: string, fotoId: string): Promise<FotoLida[]> {
    return (
      await tx.execute<FotoLida>(sql`
        select f.id, f.kind, f.status, f.removed_at, f.edited_from_id, f.edited_at, f.ai_created_at, f.object_key, f.width, f.height, a.light_high
          from liame.brand_photo f
          left join liame.brand_photo_analysis a on a.photo_id = f.id
         where f.tenant_id = ${tenantId}
           and (f.id = ${fotoId} or f.id = (select e.edited_from_id from liame.brand_photo e where e.id = ${fotoId} and e.tenant_id = ${tenantId}))`)
    ).rows;
  }

  /** A foto reduzida ao lado maior da tarefa, em JPEG: o que vai ao modelo (o teto de custo de `LIMITES_DAS_IMAGENS`). */
  private async reduzir(bytes: Buffer, tarefa: string): Promise<Uint8Array> {
    const lado = LIMITES_DAS_IMAGENS[tarefa]?.lado ?? 768;
    const sharp = await carregarSharp();
    return new Uint8Array(await sharp(bytes, { failOn: 'error' }).rotate().resize({ width: lado, height: lado, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer());
  }

  private async somarCusto(item: ItemLido, custo: number): Promise<void> {
    if (!(custo > 0)) return;
    await this.naEmpresa(item.tenant_id, () =>
      currentTx().execute(sql`
        update liame.content_plan set ai_cost_usd_micros = coalesce(ai_cost_usd_micros, 0) + ${Math.round(custo)}::bigint
         where id = ${item.plan_id} and tenant_id = ${item.tenant_id}`),
    );
  }

  private auditar(tx: Tx, item: ItemLido, acao: string, depois: Record<string, unknown>): Promise<string> {
    return writeAudit(tx, {
      tenantId: item.tenant_id,
      actorType: 'agent',
      actorId: null,
      actorLabel: CRIATIVO.name,
      action: acao,
      resourceType: 'content_plan_item',
      resourceId: item.id,
      after: { ...depois, plan_id: item.plan_id, agent_key: CRIATIVO.key },
      traceId: activeTraceId(),
      origin: 'worker',
      agent: CRIATIVO.key,
    });
  }

  private naEmpresa<T>(tenantId: string, fn: () => Promise<T>): Promise<T> {
    return naTransacaoDaEmpresa<T>(this.banco(), { tenantId, userId: null }, fn);
  }

  private banco(): Database {
    if (!this.database) throw new Error('mídia com IA: sem banco');
    return this.database;
  }
}
