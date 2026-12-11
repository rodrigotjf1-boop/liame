import { type MediaCreateKind, type MediaCreateProvider, type MediaCreateSize } from '@liame/contracts';
import { type Database, type Tx, uuidv7, withSystem } from '@liame/database';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { conferirPedidoDaCriacao, contextoDaCriacao, mensagemDaCriacao, PROMPT_CRIATIVO_CRIAR, pedidoAoGerador, RespostaDaCriacao, TAREFA_CRIATIVO_CRIAR, WORKFLOW_DO_CRIATIVO_CRIAR } from '../ai/criativo/criar.js';
import { CRIATIVO } from '../ai/criativo/prompt.js';
import { AiError, type AiErrorCode, AiGateway } from '../ai/gateway.js';
import { LIMITES_DAS_IMAGENS } from '../ai/imagens.js';
import { GeradorDeMidia } from '../ai/midia-criada/gerador.js';
import { MIDIA_MAX_BYTES } from '../ai/midia-criada/provedores.js';
import { naTransacaoDaEmpresa } from '../ai/na-empresa.js';
import { registrarRecusa } from '../ai/recusas.js';
import { funcionarioAtivo } from '../ai/registro/ativacao.js';
import { type ConferenciaDaCriada, conferirCriada, contextoDaCriada, mensagemDaCriada, PROMPT_COMPLIANCE_CRIADA, RespostaDaCriada, TAREFA_COMPLIANCE_CRIADA, WORKFLOW_DO_COMPLIANCE_CRIADA } from '../ai/revisor/criada.js';
import { activeTraceId, writeAudit } from '../audit/audit.js';
import { criacaoLigada } from '../conteudo/criacao-ia.js';
import { CRIACAO_NO_WORKER, itemForaDaCriacao } from '../conteudo/criar-do-zero.js';
import { currentTx } from '../context/request-context.js';
import { DATABASE } from '../database/database.module.js';
import { FlagService } from '../flags/flag.service.js';
import { lerCabecalhoDoVideo, VideoIlegivel } from '../fotos/cabecalho-do-video.js';
import { chaveDaFoto, chaveDaMiniatura, chaveDoVideo, conferirVideo } from '../fotos/conferencia.js';
import { carregarSharp, processarFoto, RecusaDaFoto } from '../fotos/processar.js';
import { copiaAoEntrar } from '../fotos/versao-do-instagram.js';
import { ARMAZEM_DE_IMAGENS, type ArmazemDeImagens, chaveDoQuadroDaCriada } from '../imagens/armazem.js';
import { type JobScope, tenantFilter } from './outbox-publisher.js';

// Criar a imagem e o vídeo do zero pela chave de IA da empresa (A7, W15d; os limites L1 a L6 do `plano-conteudo.md` §18;
// protótipo P52): a rotina que atende o pedido da pessoa no item do plano SEM produto. A ordem: o item ainda serve (no
// calendário, sem produto, fora dos pilares do produto, o formato do tipo), a função `criacao_ia` e o Criativo ativo; o
// gerador pronto SEM gastar (a rota ativa, a chave da empresa conferida no provedor, o teto da chave; `GeradorDeMidia.pronto`);
// o Criativo escreve o pedido ao gerador (conferido pelo código, L6; tenta de novo uma vez); o gerador cria pela chave da
// empresa; a mídia é guardada FORA de Fotos (`brand_photo` com `ai_created_at`, ainda `enviando`), e o item já aponta para
// ela (o worker que cai depois não cria de novo: a próxima vez parte da mídia guardada); o Compliance da mídia criada olha a
// imagem (na hora) ou 6 quadros do vídeo (o serviço `liame-render` os tira: `quadros` → `tirando` → `conferir`) e o código
// decide. Passou: a mídia fica pronta, conferida (`ai_created_confirmed_at`), e espera a pessoa ("Usar esta imagem" ou
// "Criar outra"); não passou: sai, com os problemas no item. Nada cai calado: o que impede fica no item, com o motivo.

/** A reserva de um item; o worker que cai no meio devolve o item à fila quando ela vence. */
const RESERVA = '15 minutes';
/** As tentativas de cada etapa (a reserva conta uma); depois, `falhou`, com o motivo. */
const TENTATIVAS_MAXIMAS = 3;
/** A espera antes de tentar de novo o que falhou por fora (a IA fora do ar, o gerador sem resposta). */
const ESPERA_MS = 10 * 60_000;
/** Os erros da IA que passam: o item volta à fila (os outros falham, com o motivo). */
const DE_NOVO_NA_IA: ReadonlySet<AiErrorCode> = new Set<AiErrorCode>(['indisponivel', 'teto', 'limite-usuario', 'travada']);

export type VezDaCriacao = { status: 'feita' | 'quadros' | 'barrada' | 'falhou' | 'de_novo' | 'ocupada'; motivo?: string };

/** A etapa do worker: a geração (`fazendo`) ou a conferência dos quadros do vídeo (`conferindo`). */
type Etapa = 'fazendo' | 'conferindo';
const FILA_DA_ETAPA: Record<Etapa, 'na_fila' | 'conferir'> = { fazendo: 'na_fila', conferindo: 'conferir' };

type ItemLido = {
  id: string;
  tenant_id: string;
  plan_id: string;
  brand_id: string;
  format: string;
  pillar: string;
  product_code: string | null;
  idea: string | null;
  date_ref: string | null;
  status: string;
  plan_status: string;
  ai_create_kind: MediaCreateKind;
  ai_create_provider: MediaCreateProvider;
  ai_create_options: { size?: MediaCreateSize | null; seconds?: number | null } | null;
  ai_create_status: string;
  ai_create_request: string | null;
  ai_create_media_id: string | null;
  ai_create_frames: number;
  brand_name: string | null;
};

type MidiaLida = { id: string; kind: string; status: string; object_key: string; removed_at: Date | null; ai_created_prompt: string | null; width: number | null; bytes: number; duration_ms: number | null };

function mensagem(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

@Injectable()
export class CriarDoZeroService {
  private readonly logger = new Logger('criar-do-zero');

  constructor(
    @Inject(DATABASE) private readonly database: Database | null,
    @Inject(ARMAZEM_DE_IMAGENS) private readonly armazem: ArmazemDeImagens,
    private readonly gateway: AiGateway,
    private readonly flags: FlagService,
    private readonly gerador: GeradorDeMidia,
  ) {}

  /** Reserva os itens cuja vez chegou (SKIP LOCKED, a tentativa contada na reserva) e trata cada um, na ordem. */
  async executarLote(limite = 2, scope: JobScope = {}, agora = new Date()): Promise<Array<{ id: string; feito: VezDaCriacao }>> {
    if (!this.database) return [];
    const quando = agora.toISOString();
    const reservados = await withSystem(this.database.db, async (tx) =>
      (
        await tx.execute<{ id: string; tenant_id: string; etapa: Etapa }>(sql`
          with devidos as materialized (
            select i.id from liame.content_plan_item i
             where i.ai_create_status in ${[...CRIACAO_NO_WORKER]} and i.ai_create_next_at <= ${quando}::timestamptz
               ${tenantFilter(scope, sql`i.tenant_id`)}
             order by i.ai_create_next_at, i.id
             limit ${limite}
             for update of i skip locked
          )
          update liame.content_plan_item i
             set ai_create_status = case when i.ai_create_status in ('na_fila', 'fazendo') then 'fazendo' else 'conferindo' end,
                 ai_create_next_at = ${quando}::timestamptz + ${RESERVA}::interval,
                 ai_create_attempts = least(i.ai_create_attempts + 1, 10)
            from devidos d
           where i.id = d.id
          returning i.id, i.tenant_id, i.ai_create_status as etapa`)
      ).rows,
    );
    const feitos: Array<{ id: string; feito: VezDaCriacao }> = [];
    for (const r of reservados) {
      let feito: VezDaCriacao;
      try {
        feito = await this.tratar(r.tenant_id, r.id, r.etapa, agora);
      } catch (err) {
        // Falha fora do previsto: o item volta à fila mais tarde (ou falha, depois das tentativas).
        this.logger.error(`item ${r.id}: ${err instanceof Error ? (err.stack ?? err.message) : mensagem(err)}`);
        feito = await this.deNovoOuFalhou(r.tenant_id, r.id, r.etapa, 'erro', agora);
      }
      feitos.push({ id: r.id, feito });
    }
    return feitos;
  }

  private async tratar(tenantId: string, itemId: string, etapa: Etapa, agora: Date): Promise<VezDaCriacao> {
    const lido = await this.naEmpresa(tenantId, async () => {
      const tx = currentTx();
      const item = (
        await tx.execute<ItemLido>(sql`
          select i.id, i.tenant_id, i.plan_id, p.brand_id, i.format, i.pillar, i.product_code, i.idea, i.date_ref, i.status, p.status as plan_status,
                 i.ai_create_kind, i.ai_create_provider, i.ai_create_options, i.ai_create_status, i.ai_create_request, i.ai_create_media_id,
                 i.ai_create_frames, b.name as brand_name
            from liame.content_plan_item i
            join liame.content_plan p on p.id = i.plan_id and p.tenant_id = i.tenant_id
            left join liame.brand b on b.id = p.brand_id
           where i.id = ${itemId} and i.tenant_id = ${tenantId}`)
      ).rows[0];
      if (!item || item.ai_create_status !== etapa) return null;
      const midia = item.ai_create_media_id ? await this.midiaDoItem(tx, tenantId, item.ai_create_media_id) : null;
      const ativo = await funcionarioAtivo(tx, { tenantId, brandId: item.brand_id, agentKey: CRIATIVO.key, ativoPorPadrao: CRIATIVO.ativoPorPadrao });
      return { item, midia, ativo };
    });
    if (!lido) return { status: 'ocupada' };
    const { item, midia, ativo } = lido;
    const final = (motivo: string, explicacao: string | null = null) => this.falhou(item, etapa, motivo, explicacao, agora);

    // ---- 1. O item ainda serve (a mesma regra da rota), a função e o Criativo.
    const fora = itemForaDaCriacao(item, item.ai_create_kind);
    if (fora) return final(fora);
    if (!(await criacaoLigada(this.flags, { tenantId }, item.brand_id))) return final('funcao_desligada');
    if (!ativo) return final('criativo_desligado');
    // A mídia guardada que não está mais lá (a rotina `fotos` tirou o envio abandonado).
    const guardada = midia && !midia.removed_at && midia.status === 'enviando' ? midia : null;
    if (etapa === 'conferindo') return guardada ? this.conferirOVideo(item, guardada, agora) : final('midia_saiu');
    // A vez anterior caiu depois de guardar a mídia: segue dela, sem criar (e sem cobrar) de novo.
    if (guardada) return item.ai_create_kind === 'video' ? this.paraOsQuadros(item, guardada.id, agora) : this.conferirAImagem(item, guardada, await this.armazem.ler(guardada.object_key), agora);

    // ---- 2. O gerador pronto, sem gasto: antes do pedido do Criativo, para não gastar IA num pedido que não vai sair.
    const base = {
      tenantId,
      brandId: item.brand_id,
      tipo: item.ai_create_kind,
      provider: item.ai_create_provider,
      formato: item.format as 'foto' | 'story' | 'reels',
      tamanho: item.ai_create_options?.size ?? null,
      segundos: item.ai_create_options?.seconds ?? null,
    };
    const pronto = await this.gerador.pronto(base);
    if (!pronto.ok) return pronto.definitivo ? final(pronto.motivo) : this.deNovoOuFalhou(tenantId, item.id, etapa, pronto.motivo, agora);

    // ---- 3. O pedido do Criativo (L6): conferido pelo código; o fora da regra tenta de novo uma vez.
    const pedidoDaCriacao = {
      marca: item.brand_name ?? 'a marca',
      tipo: item.ai_create_kind,
      formato: base.formato,
      segundos: base.segundos,
      ideia: item.idea,
      data: item.date_ref,
      pedidoDaPessoa: item.ai_create_request,
    };
    let escrito: { pedido: string; explicacao: string } | null = null;
    for (let vez = 0; vez < 2 && !escrito; vez++) {
      let r: Awaited<ReturnType<AiGateway['structured']>>;
      try {
        r = await this.gateway.structured({
          tenantId,
          brandId: item.brand_id,
          userId: null,
          workflow: WORKFLOW_DO_CRIATIVO_CRIAR,
          task: TAREFA_CRIATIVO_CRIAR,
          promptVersion: `${PROMPT_CRIATIVO_CRIAR.key}@${PROMPT_CRIATIVO_CRIAR.version}`,
          instructions: PROMPT_CRIATIVO_CRIAR.content,
          context: contextoDaCriacao(pedidoDaCriacao),
          messages: [{ role: 'user', content: mensagemDaCriacao(pedidoDaCriacao) }],
          schema: RespostaDaCriacao,
        });
      } catch (err) {
        if (!(err instanceof AiError)) throw err;
        return this.quandoAIaNaoResponde(item, etapa, err, agora);
      }
      await this.somarCusto(item, BigInt(Math.max(0, Math.round(r.costUsdMicros))));
      const c = conferirPedidoDaCriacao(r.object);
      if (c.ok && c.criacao.decisao === 'recusar') return final('criativo_recusou', c.criacao.explicacao);
      if (c.ok && c.criacao.decisao === 'criar') escrito = { pedido: c.criacao.pedido, explicacao: c.criacao.explicacao };
      else if (!c.ok) {
        await registrarRecusa(this.banco(), { tenantId, brandId: item.brand_id, userId: null, usageId: r.usageId, member: CRIATIVO.key, workflow: WORKFLOW_DO_CRIATIVO_CRIAR, kind: c.motivo === 'formato' ? 'formato' : 'regra', rules: [c.motivo] });
      }
    }
    if (!escrito) return final('pedido_recusado');
    const explicacao = escrito.explicacao;

    // ---- 4. O gerador cria pela chave da empresa; o custo soma no item e no plano, mesmo na falha com uso.
    const prompt = pedidoAoGerador(escrito.pedido, item.ai_create_kind);
    const criada = await this.gerador.criar({ ...base, prompt });
    await this.somarCusto(item, criada.custo);
    if (!criada.ok) return criada.definitivo ? final(criada.motivo, explicacao) : this.deNovoOuFalhou(tenantId, item.id, etapa, criada.motivo, agora);

    // ---- 5. A mídia guardada fora de Fotos, e o item já aponta para ela.
    const guardou = item.ai_create_kind === 'video' ? await this.guardarOVideo(item, criada, prompt) : await this.guardarAImagem(item, criada, prompt);
    if (!guardou.ok) return final(guardou.motivo, explicacao);
    const apontou = await this.naEmpresa(tenantId, () =>
      currentTx().execute(sql`
        update liame.content_plan_item set ai_create_media_id = ${guardou.id}, ai_create_explanation = ${explicacao || null}, updated_at = ${agora.toISOString()}::timestamptz
         where id = ${item.id} and tenant_id = ${tenantId} and ai_create_status = 'fazendo'
        returning id`),
    );
    if (!apontou.rows.length) {
      await this.tirarAMidia(tenantId, guardou.id);
      return { status: 'ocupada' };
    }
    if (item.ai_create_kind === 'video') return this.paraOsQuadros(item, guardou.id, agora);
    return this.conferirAImagem(item, { id: guardou.id, kind: 'foto_produto', status: 'enviando', object_key: guardou.chave, removed_at: null, ai_created_prompt: prompt, width: null, bytes: 0, duration_ms: null }, guardou.jpeg, agora);
  }

  /** A imagem criada vira a cópia e a miniatura (como a foto enviada), guardada `enviando`, fora de Fotos. */
  private async guardarAImagem(item: ItemLido, criada: { bytes: Buffer; provider: string; model: string; custo: bigint }, prompt: string): Promise<{ ok: true; id: string; chave: string; jpeg: Buffer } | { ok: false; motivo: string }> {
    let foto;
    try {
      foto = await processarFoto(criada.bytes);
    } catch (e) {
      if (e instanceof RecusaDaFoto) return { ok: false, motivo: 'resultado_recusado' };
      throw e;
    }
    const id = uuidv7();
    const chave = chaveDaFoto(item.tenant_id, item.brand_id, id);
    const inserida = await this.naEmpresa(item.tenant_id, () =>
      currentTx().execute(sql`
        insert into liame.brand_photo (id, tenant_id, brand_id, status, object_key, sha256, bytes, width, height, product, description, uploaded_by,
                                       ai_created_at, ai_created_provider, ai_created_model, ai_created_prompt, ai_created_cost_usd_micros)
        values (${id}, ${item.tenant_id}, ${item.brand_id}, 'enviando', ${chave}, ${foto.sha256}, ${foto.copia.bytes.length}, ${foto.copia.largura}, ${foto.copia.altura},
                null, '', null, now(), ${criada.provider}, ${criada.model}, ${prompt.slice(0, 1500)}, ${criada.custo.toString()})
        on conflict do nothing
        returning id`),
    );
    // A mesma imagem já está na marca (o índice das repetidas): não guarda outra.
    if (!inserida.rows.length) return { ok: false, motivo: 'imagem_repetida' };
    await this.armazem.gravar(chave, foto.copia.bytes);
    await this.armazem.gravar(chaveDaMiniatura(chave), foto.miniatura.bytes);
    return { ok: true, id, chave, jpeg: foto.copia.bytes };
  }

  /** O vídeo criado, conferido pelo cabeçalho como o vídeo enviado (o mesmo `conferirVideo`), guardado `enviando`, fora de Fotos. */
  private async guardarOVideo(item: ItemLido, criada: { bytes: Buffer; mime: string; provider: string; model: string; custo: bigint }, prompt: string): Promise<{ ok: true; id: string; chave: string; jpeg: Buffer } | { ok: false; motivo: string }> {
    const bytes = criada.bytes;
    if (criada.mime !== 'video/mp4' || bytes.length > MIDIA_MAX_BYTES.video) return { ok: false, motivo: 'video_recusado' };
    let cabecalho: Awaited<ReturnType<typeof lerCabecalhoDoVideo>>;
    try {
      cabecalho = await lerCabecalhoDoVideo(async (inicio, fim) => bytes.subarray(inicio, Math.min(fim + 1, bytes.length)), bytes.length);
    } catch (err) {
      if (err instanceof VideoIlegivel) return { ok: false, motivo: 'video_recusado' };
      throw err;
    }
    if (conferirVideo(cabecalho, bytes.length)) return { ok: false, motivo: 'video_recusado' };
    const id = uuidv7();
    const chave = chaveDoVideo(item.tenant_id, item.brand_id, id, 'video/mp4');
    // A linha antes do arquivo (como a foto): o arquivo que não chegou sai com a linha pela rotina `fotos`.
    await this.naEmpresa(item.tenant_id, () =>
      currentTx().execute(sql`
        insert into liame.brand_photo (id, tenant_id, brand_id, kind, status, object_key, bytes, media_type, width, height, duration_ms, has_audio, uploaded_by,
                                       ai_created_at, ai_created_provider, ai_created_model, ai_created_prompt, ai_created_cost_usd_micros)
        values (${id}, ${item.tenant_id}, ${item.brand_id}, 'video', 'enviando', ${chave}, ${bytes.length}, 'video/mp4', ${cabecalho.largura}, ${cabecalho.altura},
                ${cabecalho.duracaoMs}, ${cabecalho.temAudio}, null, now(), ${criada.provider}, ${criada.model}, ${prompt.slice(0, 1500)}, ${criada.custo.toString()})`),
    );
    await this.armazem.gravar(chave, bytes, 'video/mp4');
    return { ok: true, id, chave, jpeg: Buffer.alloc(0) };
  }

  /** O vídeo guardado espera os quadros do `liame-render`: a vez e a tentativa zeram para ele contar as dele. */
  private async paraOsQuadros(item: ItemLido, midiaId: string, agora: Date): Promise<VezDaCriacao> {
    const r = await this.naEmpresa(item.tenant_id, () =>
      currentTx().execute(sql`
        update liame.content_plan_item
           set ai_create_status = 'quadros', ai_create_media_id = ${midiaId}, ai_create_frames = 0, ai_create_attempts = 0,
               ai_create_next_at = ${agora.toISOString()}::timestamptz, updated_at = ${agora.toISOString()}::timestamptz
         where id = ${item.id} and tenant_id = ${item.tenant_id} and ai_create_status = 'fazendo'
        returning id`),
    );
    return r.rows.length ? { status: 'quadros' } : { status: 'ocupada' };
  }

  /** O Compliance da imagem criada, na hora. */
  private async conferirAImagem(item: ItemLido, midia: MidiaLida, bytes: Buffer, agora: Date): Promise<VezDaCriacao> {
    const imagem = await this.reduzir(bytes);
    return this.conferir(item, 'fazendo', midia, [imagem], agora);
  }

  /** O Compliance dos quadros do vídeo criado (o `liame-render` os tirou). */
  private async conferirOVideo(item: ItemLido, midia: MidiaLida, agora: Date): Promise<VezDaCriacao> {
    const chaves = this.chavesDosQuadros(item, item.ai_create_frames);
    if (!chaves.length) return this.falhou(item, 'conferindo', 'sem_quadros', null, agora);
    const quadros: Uint8Array[] = [];
    for (const chave of chaves) quadros.push(await this.reduzir(await this.armazem.ler(chave)));
    return this.conferir(item, 'conferindo', midia, quadros, agora);
  }

  /** O Compliance da mídia criada e a decisão do código, numa transação: a mídia pronta e conferida, ou fora. */
  private async conferir(item: ItemLido, etapa: Etapa, midia: MidiaLida, imagens: Uint8Array[], agora: Date): Promise<VezDaCriacao> {
    let conferencia: ConferenciaDaCriada;
    try {
      const p = { marca: item.brand_name ?? 'a marca', tipo: item.ai_create_kind, oQueFoiPedido: midia.ai_created_prompt ?? '', imagens };
      const r = await this.gateway.structured({
        tenantId: item.tenant_id,
        brandId: item.brand_id,
        userId: null,
        workflow: WORKFLOW_DO_COMPLIANCE_CRIADA,
        task: TAREFA_COMPLIANCE_CRIADA,
        promptVersion: `${PROMPT_COMPLIANCE_CRIADA.key}@${PROMPT_COMPLIANCE_CRIADA.version}`,
        instructions: PROMPT_COMPLIANCE_CRIADA.content,
        context: contextoDaCriada(p),
        messages: [{ role: 'user', content: mensagemDaCriada(p) }],
        schema: RespostaDaCriada,
      });
      await this.somarCusto(item, BigInt(Math.max(0, Math.round(r.costUsdMicros))));
      conferencia = conferirCriada(r.object);
    } catch (err) {
      if (!(err instanceof AiError)) throw err;
      // Sem a conferência, a mídia não chega à pessoa: espera a IA (a mídia e os quadros ficam guardados para a próxima vez).
      return this.quandoAIaNaoResponde(item, etapa, err, agora);
    }

    const q = agora.toISOString();
    const feito = await this.naEmpresa(item.tenant_id, async (): Promise<VezDaCriacao> => {
      const tx = currentTx();
      if (!conferencia.ok) {
        const r = await tx.execute(sql`
          update liame.content_plan_item
             set ai_create_status = 'barrada', ai_create_reason = 'compliance', ai_create_compliance = ${`{${conferencia.problemas.join(',')}}`}::text[],
                 ai_create_media_id = null, ai_create_next_at = null, ai_create_frames = 0, updated_at = ${q}::timestamptz
           where id = ${item.id} and tenant_id = ${item.tenant_id} and ai_create_status = ${etapa}
          returning id`);
        await tx.execute(sql`update liame.brand_photo set removed_at = now(), updated_at = now() where id = ${midia.id} and tenant_id = ${item.tenant_id} and status = 'enviando' and ai_created_at is not null and removed_at is null`);
        if (r.rows.length) await this.auditar(tx, item, 'conteudo.midia_criada_barrada', { midia: midia.id, problemas: conferencia.problemas });
        return r.rows.length ? { status: 'barrada', motivo: conferencia.problemas.join(',') } : { status: 'ocupada' };
      }
      // O item primeiro: se ele saiu da vez no meio, a mídia sai e nada fica solto.
      const r = await tx.execute(sql`
        update liame.content_plan_item
           set ai_create_status = 'feita', ai_create_reason = null, ai_create_compliance = '{}'::text[], ai_create_next_at = null, ai_create_frames = 0, updated_at = ${q}::timestamptz
         where id = ${item.id} and tenant_id = ${item.tenant_id} and ai_create_status = ${etapa} and ai_create_media_id = ${midia.id}
        returning id`);
      if (!r.rows.length) {
        await tx.execute(sql`update liame.brand_photo set removed_at = now(), updated_at = now() where id = ${midia.id} and tenant_id = ${item.tenant_id} and status = 'enviando' and ai_created_at is not null and removed_at is null`);
        return { status: 'ocupada' };
      }
      // O vídeo que não cabe no Instagram como está entra na fila da cópia reduzida (o mesmo do vídeo enviado).
      const copia = midia.kind === 'video' && midia.width && midia.duration_ms ? copiaAoEntrar({ width: midia.width, bytes: midia.bytes, duration_ms: midia.duration_ms }) : null;
      await tx.execute(sql`
        update liame.brand_photo set status = 'pronta', ai_created_confirmed_at = coalesce(ai_created_confirmed_at, now()), instagram_status = coalesce(instagram_status, ${copia}), updated_at = now()
         where id = ${midia.id} and tenant_id = ${item.tenant_id} and status = 'enviando' and ai_created_at is not null and removed_at is null`);
      await this.auditar(tx, item, 'conteudo.midia_criada_feita', { midia: midia.id, tipo: item.ai_create_kind, provider: item.ai_create_provider });
      return { status: 'feita' };
    });
    if (etapa === 'conferindo' && feito.status !== 'ocupada') await this.apagarQuadros(item, item.ai_create_frames);
    return feito;
  }

  /** A IA desligada, sem rota, a entrada grande ou parada: falha, com o motivo. Fora do ar, no teto, no limite ou travada: de novo mais tarde. */
  private quandoAIaNaoResponde(item: ItemLido, etapa: Etapa, err: AiError, agora: Date): Promise<VezDaCriacao> {
    const motivo = `ia_${err.code.replace(/-/g, '_')}`;
    if (DE_NOVO_NA_IA.has(err.code)) return this.deNovoOuFalhou(item.tenant_id, item.id, etapa, motivo, agora);
    return this.falhou(item, etapa, motivo, null, agora);
  }

  /** Volta à fila da etapa, mais tarde; depois das tentativas, falha (a mídia guardada e os quadros saem). */
  private async deNovoOuFalhou(tenantId: string, itemId: string, etapa: Etapa, motivo: string, agora: Date): Promise<VezDaCriacao> {
    const q = agora.toISOString();
    const ate = new Date(agora.getTime() + ESPERA_MS).toISOString();
    const r = await this.naEmpresa(tenantId, () =>
      currentTx().execute<{ ai_create_status: string; ai_create_media_id: string | null; ai_create_frames: number; brand_id: string }>(sql`
        update liame.content_plan_item i
           set ai_create_status = case when i.ai_create_attempts >= ${TENTATIVAS_MAXIMAS} then 'falhou' else ${FILA_DA_ETAPA[etapa]} end,
               ai_create_reason = ${motivo.slice(0, 60)},
               ai_create_next_at = case when i.ai_create_attempts >= ${TENTATIVAS_MAXIMAS} then null else ${ate}::timestamptz end,
               updated_at = ${q}::timestamptz
          from liame.content_plan p
         where i.id = ${itemId} and i.tenant_id = ${tenantId} and i.ai_create_status = ${etapa} and p.id = i.plan_id and p.tenant_id = i.tenant_id
        returning i.ai_create_status, i.ai_create_media_id, i.ai_create_frames, p.brand_id`),
    );
    const l = r.rows[0];
    if (!l) return { status: 'ocupada' };
    if (l.ai_create_status === 'falhou') {
      if (l.ai_create_media_id) await this.tirarAMidia(tenantId, l.ai_create_media_id);
      await this.apagarQuadros({ id: itemId, tenant_id: tenantId, brand_id: l.brand_id }, l.ai_create_frames);
      return { status: 'falhou', motivo };
    }
    return { status: 'de_novo', motivo };
  }

  /** Falha de vez, com o motivo; a mídia guardada e os quadros saem. */
  private async falhou(item: ItemLido, etapa: Etapa, motivo: string, explicacao: string | null, agora: Date): Promise<VezDaCriacao> {
    const q = agora.toISOString();
    const r = await this.naEmpresa(item.tenant_id, async () => {
      const tx = currentTx();
      const l = await tx.execute<{ ai_create_media_id: string | null }>(sql`
        update liame.content_plan_item
           set ai_create_status = 'falhou', ai_create_reason = ${motivo.slice(0, 60)}, ai_create_explanation = coalesce(${explicacao || null}, ai_create_explanation),
               ai_create_next_at = null, updated_at = ${q}::timestamptz
         where id = ${item.id} and tenant_id = ${item.tenant_id} and ai_create_status = ${etapa}
        returning ai_create_media_id`);
      return l.rows[0] ?? null;
    });
    if (!r) return { status: 'ocupada' };
    if (r.ai_create_media_id) await this.tirarAMidia(item.tenant_id, r.ai_create_media_id);
    await this.apagarQuadros(item, item.ai_create_frames);
    return { status: 'falhou', motivo };
  }

  /** A mídia criada que não chega à pessoa sai (a rotina `fotos` apaga o arquivo e a linha). */
  private async tirarAMidia(tenantId: string, midiaId: string): Promise<void> {
    await this.naEmpresa(tenantId, () =>
      currentTx().execute(sql`
        update liame.brand_photo set removed_at = now(), updated_at = now()
         where id = ${midiaId} and tenant_id = ${tenantId} and status = 'enviando' and ai_created_at is not null and removed_at is null`),
    );
  }

  private chavesDosQuadros(item: Pick<ItemLido, 'id' | 'tenant_id' | 'brand_id'>, quantos: number): string[] {
    return Array.from({ length: Math.max(0, Math.min(16, quantos)) }, (_, n) => chaveDoQuadroDaCriada(item.tenant_id, item.brand_id, item.id, n));
  }

  private async apagarQuadros(item: Pick<ItemLido, 'id' | 'tenant_id' | 'brand_id'>, quantos: number): Promise<void> {
    const chaves = this.chavesDosQuadros(item, quantos);
    if (!chaves.length) return;
    await this.armazem.apagar(chaves).catch((err: unknown) => this.logger.warn(`item ${item.id}: os quadros da mídia criada não saíram do armazenamento (${mensagem(err)})`));
  }

  private async midiaDoItem(tx: Tx, tenantId: string, midiaId: string): Promise<MidiaLida | null> {
    const r = await tx.execute<MidiaLida>(sql`
      select id, kind, status, object_key, removed_at, ai_created_prompt, width, bytes, duration_ms
        from liame.brand_photo where id = ${midiaId} and tenant_id = ${tenantId} and ai_created_at is not null`);
    return r.rows[0] ?? null;
  }

  /** A imagem reduzida ao lado maior do Compliance da mídia criada, em JPEG (o teto de custo de `LIMITES_DAS_IMAGENS`). */
  private async reduzir(bytes: Buffer): Promise<Uint8Array> {
    const lado = LIMITES_DAS_IMAGENS[TAREFA_COMPLIANCE_CRIADA]?.lado ?? 768;
    const sharp = await carregarSharp();
    return new Uint8Array(await sharp(bytes, { failOn: 'error' }).rotate().resize({ width: lado, height: lado, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer());
  }

  /** O custo soma no item (o que a criação dele gastou) e no plano (o custo de IA do plano). */
  private async somarCusto(item: ItemLido, custo: bigint): Promise<void> {
    if (custo <= 0n) return;
    await this.naEmpresa(item.tenant_id, async () => {
      const tx = currentTx();
      await tx.execute(sql`
        update liame.content_plan_item set ai_create_cost_usd_micros = ai_create_cost_usd_micros + ${custo.toString()}::bigint
         where id = ${item.id} and tenant_id = ${item.tenant_id}`);
      await tx.execute(sql`
        update liame.content_plan set ai_cost_usd_micros = coalesce(ai_cost_usd_micros, 0) + ${custo.toString()}::bigint
         where id = ${item.plan_id} and tenant_id = ${item.tenant_id}`);
    });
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
    if (!this.database) throw new Error('criar do zero: sem banco');
    return this.database;
  }
}
