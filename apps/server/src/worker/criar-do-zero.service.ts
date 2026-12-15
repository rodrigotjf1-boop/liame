import { type MediaCreateKind, type MediaCreateProvider, type MediaCreateSize } from '@liame/contracts';
import { type Database, type Tx, uuidv7, withSystem } from '@liame/database';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import {
  conferirPedidoDaCriacao,
  contextoDaCriacao,
  mensagemDaCriacao,
  type PedidoDaCriacao,
  PROMPT_CRIATIVO_CRIAR,
  pedidoAoGerador,
  RespostaDaCriacao,
  TAREFA_CRIATIVO_CRIAR,
  WORKFLOW_DO_CRIATIVO_CRIAR,
} from '../ai/criativo/criar.js';
import { CRIATIVO } from '../ai/criativo/prompt.js';
import { AiError, type AiErrorCode, AiGateway } from '../ai/gateway.js';
import { LIMITES_DAS_IMAGENS } from '../ai/imagens.js';
import { GeradorDeMidia, rotaDoGraph } from '../ai/midia-criada/gerador.js';
import { MIDIA_MAX_BYTES } from '../ai/midia-criada/provedores.js';
import { imagemComSimbolo } from '../ai/midia-criada/simbolo.js';
import { naTransacaoDaEmpresa } from '../ai/na-empresa.js';
import { registrarRecusa } from '../ai/recusas.js';
import { funcionarioAtivo } from '../ai/registro/ativacao.js';
import { type ConferenciaDaCriada, conferirCriada, contextoDaCriada, mensagemDaCriada, PROMPT_COMPLIANCE_CRIADA, RespostaDaCriada, TAREFA_COMPLIANCE_CRIADA, WORKFLOW_DO_COMPLIANCE_CRIADA } from '../ai/revisor/criada.js';
import { activeTraceId, writeAudit } from '../audit/audit.js';
import { criacaoLigada, ITENS_NO_CALENDARIO } from '../conteudo/criacao-ia.js';
import { PILARES_QUE_A_IA_CRIA } from '../conteudo/regras.js';
import { CRIACAO_NO_WORKER, itemForaDaCriacao } from '../conteudo/criar-do-zero.js';
import { planoDoItemNoTeto } from '../conteudo/ia-na-midia.js';
import { montarChaveIdempotencia } from '../connectors/dms/integracao-dms.js';
import { currentTx } from '../context/request-context.js';
import { DATABASE } from '../database/database.module.js';
import { CONSULTA_DO_VIDEO_MS, ESPERA_DO_VIDEO_EM_USO_MS, PRAZO_DO_VIDEO_MS, proporcaoNoGraph } from '../dms-graph/dms-graph.regras.js';
import { DmsGraphService } from '../dms-graph/dms-graph.service.js';
import { FlagService } from '../flags/flag.service.js';
import { lerCabecalhoDoVideo, VideoIlegivel } from '../fotos/cabecalho-do-video.js';
import { chaveDaFoto, chaveDaMiniatura, chaveDoSimbolo, chaveDoVideo, conferirVideo } from '../fotos/conferencia.js';
import { carregarSharp, processarFoto, RecusaDaFoto } from '../fotos/processar.js';
import { copiaAoEntrar } from '../fotos/versao-do-instagram.js';
import { ARMAZEM_DE_IMAGENS, type ArmazemDeImagens, chaveDoQuadroDaCriada } from '../imagens/armazem.js';
import { naOrdemDaFila, vezNaFila } from './ordem-da-fila.js';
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
//
// A fonte DMS Graph (A7, W15g; P54; D-A7-128 a D-A7-141): o item pedido com `ai_create_source = 'graph'` cria pela
// franquia do Graph, nunca pela chave (a fonte que cai não troca sozinha). A ordem: a rota do Graph ativa (senão, "Em
// avaliação"), a ligação com a permissão do tipo; o Criativo escreve o pedido UMA vez, guardado no item antes de chamar o
// Graph (`ai_create_prompt`): a nova tentativa manda o MESMO pedido com a MESMA chave de idempotência, e o Graph devolve o
// mesmo resultado sem gastar de novo. A imagem volta na hora. O vídeo é por tarefa: o número dela fica no item antes de
// seguir (`ai_create_graph_task`), o worker consulta a cada 15 s até 10 minutos (o que reinicia continua da tarefa), e o MP4
// pronto é baixado na hora (até 16 MB, só da origem do Graph). Um vídeo do Graph por empresa de cada vez. O Compliance e a
// escolha são os mesmos das duas fontes. O custo do Graph é a franquia: não soma dólar no item nem em `ai_usage`.
// O símbolo de IA (D-A7-137): a mídia guarda o original e a cópia com o chip "IA" (a imagem aqui; o vídeo, no serviço de
// montagem); `ai_mark` nasce do padrão de Minha marca.

/** A reserva de um item; o worker que cai no meio devolve o item à fila quando ela vence. */
const RESERVA = '15 minutes';
/** As tentativas de cada etapa (a reserva conta uma); depois, `falhou`, com o motivo. */
const TENTATIVAS_MAXIMAS = 3;
/** A espera antes de tentar de novo o que falhou por fora (a IA fora do ar, o gerador sem resposta). */
const ESPERA_MS = 10 * 60_000;
/** Os erros da IA que passam: o item volta à fila (os outros falham, com o motivo). */
const DE_NOVO_NA_IA: ReadonlySet<AiErrorCode> = new Set<AiErrorCode>(['indisponivel', 'teto', 'limite-usuario', 'travada']);

/** `esperando`: o vídeo do Graph em curso (a tarefa no item; a próxima consulta em 15 s), sem contar tentativa. */
export type VezDaCriacao = { status: 'feita' | 'quadros' | 'barrada' | 'falhou' | 'de_novo' | 'ocupada' | 'esperando'; motivo?: string };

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
  ai_create_source: 'chave' | 'graph' | null;
  ai_create_prompt: string | null;
  ai_create_request_key: string | null;
  ai_create_graph_task: string | null;
  ai_create_graph_at: Date | string | null;
  ai_create_attempts: number;
  ai_mark_default: boolean | null;
  /** Quem pôs na fila: `plano` (PC20) ou nulo (a pessoa, na gaveta). */
  ai_create_by: string | null;
};

/**
 * O formato que o gerador entende (a proporção da imagem): o fundo do carrossel criado sai quadrado, como a foto do feed
 * (D-PC-87; os cartões, em 4:5, cortam pelo centro). O Story e o Reels, em pé.
 */
const formatoDoGerador = (formato: string): 'foto' | 'story' | 'reels' => (formato === 'story' || formato === 'reels' ? formato : 'foto');

/** O que guardar da mídia criada: os bytes, de quem veio (a fonte, o provedor gravado e o modelo) e o custo pela chave. */
type Criada = { bytes: Buffer; mime?: string; provider: string; model: string; custo: bigint; fonte: 'chave' | 'graph' };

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
    @Optional() private readonly graph?: DmsGraphService,
  ) {}

  /**
   * Reserva os itens cuja vez chegou (SKIP LOCKED, a tentativa contada na reserva) e trata cada um, na ordem da fila. A
   * ordem decide (um vídeo do Graph por empresa de cada vez: quem acha o Graph livre depende de quem foi tratado antes na
   * mesma volta), e o `returning` não volta na ordem da reserva: a vez de cada item volta junto e ordena o lote (V127).
   */
  async executarLote(limite = 2, scope: JobScope = {}, agora = new Date()): Promise<Array<{ id: string; feito: VezDaCriacao }>> {
    if (!this.database) return [];
    const quando = agora.toISOString();
    const reservados = await withSystem(this.database.db, async (tx) =>
      (
        await tx.execute<{ id: string; tenant_id: string; etapa: Etapa; vez: string }>(sql`
          with devidos as materialized (
            select i.id, ${vezNaFila(sql`i.ai_create_next_at`)} as vez from liame.content_plan_item i
             where i.ai_create_status in ${[...CRIACAO_NO_WORKER]} and i.ai_create_next_at <= ${quando}::timestamptz
               -- O teto do plano (D-PC-79): a criação que o plano pôs e ainda não começou espera o "Continuar" quando o gasto
               -- chegou a 120% da estimativa (no where, antes do limit: V84). A pedida na gaveta e a que já começou seguem.
               and not (coalesce(i.ai_create_by = 'plano', false) and i.ai_create_status = 'na_fila' and ${planoDoItemNoTeto(sql`i`)})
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
          returning i.id, i.tenant_id, i.ai_create_status as etapa, d.vez`)
      ).rows,
    );
    const feitos: Array<{ id: string; feito: VezDaCriacao }> = [];
    for (const r of naOrdemDaFila(reservados)) {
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
                 i.ai_create_frames, b.name as brand_name, i.ai_create_source, i.ai_create_prompt, i.ai_create_request_key::text as ai_create_request_key,
                 i.ai_create_graph_task::text as ai_create_graph_task, i.ai_create_graph_at, i.ai_create_attempts, b.ai_mark_default, i.ai_create_by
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

    // ---- 1. O item ainda serve (a mesma regra da rota), a função e o Criativo. O carrossel cria só o que o plano pôs na
    // fila: o fundo dos cartões (ERR-318).
    const fora = itemForaDaCriacao(item, item.ai_create_kind, item.ai_create_by === 'plano');
    if (fora) return final(fora);
    if (!(await criacaoLigada(this.flags, { tenantId }, item.brand_id))) return final('funcao_desligada');
    if (!ativo) return final('criativo_desligado');
    // A mídia guardada que não está mais lá (a rotina `fotos` tirou o envio abandonado).
    const guardada = midia && !midia.removed_at && midia.status === 'enviando' ? midia : null;
    if (etapa === 'conferindo') return guardada ? this.conferirOVideo(item, guardada, agora) : final('midia_saiu');
    // A vez anterior caiu depois de guardar a mídia: segue dela, sem criar (e sem cobrar) de novo.
    if (guardada) return item.ai_create_kind === 'video' ? this.paraOsQuadros(item, guardada.id, agora) : this.conferirAImagem(item, guardada, await this.armazem.ler(guardada.object_key), agora);

    // A fonte DMS Graph segue o caminho dela (a franquia, nunca a chave da empresa).
    if (item.ai_create_source === 'graph') return this.peloGraph(item, etapa, agora);

    // ---- 2. O gerador pronto, sem gasto: antes do pedido do Criativo, para não gastar IA num pedido que não vai sair.
    const base = {
      tenantId,
      brandId: item.brand_id,
      tipo: item.ai_create_kind,
      provider: item.ai_create_provider,
      formato: formatoDoGerador(item.format),
      tamanho: item.ai_create_options?.size ?? null,
      segundos: item.ai_create_options?.seconds ?? null,
    };
    const pronto = await this.gerador.pronto(base);
    if (!pronto.ok) return pronto.definitivo ? final(pronto.motivo) : this.deNovoOuFalhou(tenantId, item.id, etapa, pronto.motivo, agora);

    // ---- 3. O pedido do Criativo (L6): conferido pelo código; o fora da regra tenta de novo uma vez.
    const escrito = await this.escreverOPedido(item, etapa, agora);
    if (!escrito.ok) return escrito.vez;
    const explicacao = escrito.explicacao;

    // ---- 4. O gerador cria pela chave da empresa; o custo soma no item e no plano, mesmo na falha com uso.
    const prompt = pedidoAoGerador(escrito.pedido, item.ai_create_kind);
    const criada = await this.gerador.criar({ ...base, prompt });
    await this.somarCusto(item, criada.custo);
    if (!criada.ok) return criada.definitivo ? final(criada.motivo, explicacao) : this.deNovoOuFalhou(tenantId, item.id, etapa, criada.motivo, agora);

    // ---- 5. A mídia guardada fora de Fotos, e o item já aponta para ela.
    return this.guardarEConferir(item, { ...criada, fonte: 'chave' }, prompt, explicacao, agora);
  }

  /** O pedido do Criativo ao gerador (L6), conferido pelo código; o fora da regra tenta de novo uma vez. Igual nas duas fontes. */
  private async escreverOPedido(item: ItemLido, etapa: Etapa, agora: Date): Promise<{ ok: true; pedido: string; explicacao: string } | { ok: false; vez: VezDaCriacao }> {
    const pedidoDaCriacao = {
      marca: item.brand_name ?? 'a marca',
      tipo: item.ai_create_kind,
      formato: item.format as PedidoDaCriacao['formato'],
      segundos: item.ai_create_options?.seconds ?? null,
      ideia: item.idea,
      data: item.date_ref,
      pedidoDaPessoa: item.ai_create_request,
    };
    for (let vez = 0; vez < 2; vez++) {
      let r: Awaited<ReturnType<AiGateway['structured']>>;
      try {
        r = await this.gateway.structured({
          tenantId: item.tenant_id,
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
        return { ok: false, vez: await this.quandoAIaNaoResponde(item, etapa, err, agora) };
      }
      await this.somarCusto(item, BigInt(Math.max(0, Math.round(r.costUsdMicros))));
      const c = conferirPedidoDaCriacao(r.object);
      if (c.ok && c.criacao.decisao === 'recusar') return { ok: false, vez: await this.falhou(item, etapa, 'criativo_recusou', c.criacao.explicacao, agora) };
      if (c.ok && c.criacao.decisao === 'criar') return { ok: true, pedido: c.criacao.pedido, explicacao: c.criacao.explicacao };
      if (!c.ok) {
        await registrarRecusa(this.banco(), { tenantId: item.tenant_id, brandId: item.brand_id, userId: null, usageId: r.usageId, member: CRIATIVO.key, workflow: WORKFLOW_DO_CRIATIVO_CRIAR, kind: c.motivo === 'formato' ? 'formato' : 'regra', rules: [c.motivo] });
      }
    }
    return { ok: false, vez: await this.falhou(item, etapa, 'pedido_recusado', null, agora) };
  }

  /** A mídia guardada fora de Fotos, o item apontando para ela e o passo seguinte (os quadros do vídeo, ou o Compliance da imagem). */
  private async guardarEConferir(item: ItemLido, criada: Criada, prompt: string, explicacao: string, agora: Date): Promise<VezDaCriacao> {
    const guardou = item.ai_create_kind === 'video' ? await this.guardarOVideo(item, criada, prompt) : await this.guardarAImagem(item, criada, prompt);
    if (!guardou.ok) return this.falhou(item, 'fazendo', guardou.motivo, explicacao, agora);
    const apontou = await this.naEmpresa(item.tenant_id, () =>
      currentTx().execute(sql`
        update liame.content_plan_item set ai_create_media_id = ${guardou.id}, ai_create_explanation = ${explicacao || null}, updated_at = ${agora.toISOString()}::timestamptz
         where id = ${item.id} and tenant_id = ${item.tenant_id} and ai_create_status = 'fazendo'
        returning id`),
    );
    if (!apontou.rows.length) {
      await this.tirarAMidia(item.tenant_id, guardou.id);
      return { status: 'ocupada' };
    }
    if (item.ai_create_kind === 'video') return this.paraOsQuadros(item, guardou.id, agora);
    return this.conferirAImagem(item, { id: guardou.id, kind: 'foto_produto', status: 'enviando', object_key: guardou.chave, removed_at: null, ai_created_prompt: prompt, width: null, bytes: 0, duration_ms: null }, guardou.jpeg, agora);
  }

  // ---------------------------------------------------------------- a fonte DMS Graph (A7, W15g)

  /** O item volta à vez sem contar a tentativa (a tarefa do vídeo em curso, ou outro vídeo da empresa no Graph). */
  private async esperar(item: ItemLido, motivo: string | null, ms: number, agora: Date): Promise<VezDaCriacao> {
    const r = await this.naEmpresa(item.tenant_id, () =>
      currentTx().execute(sql`
        update liame.content_plan_item
           set ai_create_next_at = ${new Date(agora.getTime() + ms).toISOString()}::timestamptz, ai_create_attempts = greatest(ai_create_attempts - 1, 0),
               ai_create_reason = ${motivo}, updated_at = ${agora.toISOString()}::timestamptz
         where id = ${item.id} and tenant_id = ${item.tenant_id} and ai_create_status = 'fazendo'
        returning id`),
    );
    return r.rows.length ? { status: 'esperando', ...(motivo ? { motivo } : {}) } : { status: 'ocupada' };
  }

  /**
   * A criação pela franquia do Graph: a rota do Graph ativa e a ligação com a permissão (senão, falha com o motivo, sem
   * tentar a chave); o pedido do Criativo uma vez, guardado no item; a imagem na hora, ou o vídeo por tarefa.
   */
  private async peloGraph(item: ItemLido, etapa: Etapa, agora: Date): Promise<VezDaCriacao> {
    const final = (motivo: string, explicacao: string | null = null) => this.falhou(item, etapa, motivo, explicacao, agora);
    const tipo = item.ai_create_kind;
    // O vídeo com a tarefa no item: continua dela (o worker que reiniciou não pede outra).
    if (tipo === 'video' && item.ai_create_graph_task) return this.acompanharOVideo(item, item.ai_create_graph_task, agora);
    if (!this.graph) return final('graph_desligado');
    const rota = await this.naEmpresa(item.tenant_id, () => rotaDoGraph(currentTx(), tipo));
    if (!rota?.ativa) return final('em_avaliacao');
    const ligacao = await this.graph.ligacaoDaCriacao(item.tenant_id, tipo);
    if (!ligacao.ok) return final(ligacao.motivo === 'sem_permissao' ? 'graph_sem_permissao' : ligacao.motivo === 'sem_conexao' ? 'graph_sem_conexao' : 'graph_desligado');
    // Um vídeo do Graph por empresa de cada vez: o outro item espera a vez, sem contar tentativa (o Graph também recusa).
    if (tipo === 'video') {
      const outro = await this.naEmpresa(item.tenant_id, () =>
        currentTx().execute(sql`
          select 1 from liame.content_plan_item
           where tenant_id = ${item.tenant_id} and id <> ${item.id} and ai_create_graph_task is not null and ai_create_status = 'fazendo' limit 1`),
      );
      if (outro.rows.length) return this.esperar(item, 'graph_em_uso', ESPERA_DO_VIDEO_EM_USO_MS, agora);
    }

    // O pedido do Criativo, uma vez: guardado no item ANTES do Graph, para a nova tentativa mandar o mesmo pedido.
    let prompt = item.ai_create_prompt;
    if (!prompt) {
      const escrito = await this.escreverOPedido(item, etapa, agora);
      if (!escrito.ok) return escrito.vez;
      prompt = pedidoAoGerador(escrito.pedido, tipo);
      const gravou = await this.naEmpresa(item.tenant_id, () =>
        currentTx().execute(sql`
          update liame.content_plan_item set ai_create_prompt = ${prompt!.slice(0, 1500)}, ai_create_explanation = ${escrito.explicacao || null}, updated_at = ${agora.toISOString()}::timestamptz
           where id = ${item.id} and tenant_id = ${item.tenant_id} and ai_create_status = 'fazendo'
          returning id`),
      );
      if (!gravou.rows.length) return { status: 'ocupada' };
      prompt = prompt.slice(0, 1500);
    }
    const chave = montarChaveIdempotencia(tipo === 'imagem' ? 'liame-criar-imagem' : 'liame-criar-video', item.tenant_id, item.id, item.ai_create_request_key ?? item.id);

    if (tipo === 'imagem') {
      const r = await this.graph.criarImagem({ tenantId: item.tenant_id, descricao: prompt, proporcao: proporcaoNoGraph(item.format), tamanho: item.ai_create_options?.size === '2K' ? '2K' : '1K', chave });
      if (!r.ok) return r.definitivo ? final(r.motivo) : this.deNovoOuFalhou(item.tenant_id, item.id, etapa, r.motivo, agora);
      return this.guardarEConferir(item, { bytes: r.bytes, provider: 'google', model: rota.model, custo: 0n, fonte: 'graph' }, prompt, await this.explicacaoDoItem(item), agora);
    }
    const segundos = item.ai_create_options?.seconds ?? 0;
    const r = await this.graph.pedirVideo({ tenantId: item.tenant_id, descricao: prompt, proporcao: '9:16', segundos, chave });
    if (!r.ok) {
      if (r.motivo === 'graph_em_uso') return this.esperar(item, 'graph_em_uso', ESPERA_DO_VIDEO_EM_USO_MS, agora);
      return r.definitivo ? final(r.motivo) : this.deNovoOuFalhou(item.tenant_id, item.id, etapa, r.motivo, agora);
    }
    // A tarefa fica no item antes de seguir: o worker que cair continua dela.
    const q = agora.toISOString();
    const gravou = await this.naEmpresa(item.tenant_id, () =>
      currentTx().execute(sql`
        update liame.content_plan_item
           set ai_create_graph_task = ${r.tarefa}::uuid, ai_create_graph_at = ${q}::timestamptz, ai_create_reason = null,
               ai_create_next_at = ${new Date(agora.getTime() + CONSULTA_DO_VIDEO_MS).toISOString()}::timestamptz,
               ai_create_attempts = greatest(ai_create_attempts - 1, 0), updated_at = ${q}::timestamptz
         where id = ${item.id} and tenant_id = ${item.tenant_id} and ai_create_status = 'fazendo'
        returning id`),
    );
    return gravou.rows.length ? { status: 'esperando' } : { status: 'ocupada' };
  }

  /** A explicação do Criativo guardada no item (a vez que escreveu o pedido pode ter sido outra). */
  private async explicacaoDoItem(item: ItemLido): Promise<string> {
    const r = await this.naEmpresa(item.tenant_id, () =>
      currentTx().execute<{ e: string | null }>(sql`select ai_create_explanation as e from liame.content_plan_item where id = ${item.id} and tenant_id = ${item.tenant_id}`),
    );
    return r.rows[0]?.e ?? '';
  }

  /**
   * A tarefa do vídeo no Graph: processando, consulta de novo em 15 s (sem contar tentativa); passou de 10 minutos, falha
   * (`graph_prazo`); erro, falha com o motivo; pronto, baixa o MP4 na hora (até 16 MB, só da origem do Graph) e segue para
   * os quadros como o vídeo pela chave. O Graph fora do ar no meio não derruba: a consulta repete até o prazo.
   */
  private async acompanharOVideo(item: ItemLido, tarefa: string, agora: Date): Promise<VezDaCriacao> {
    const final = (motivo: string) => this.falhou(item, 'fazendo', motivo, null, agora);
    const desde = item.ai_create_graph_at ? new Date(item.ai_create_graph_at).getTime() : agora.getTime();
    if (agora.getTime() - desde > PRAZO_DO_VIDEO_MS) return final('graph_prazo');
    if (!this.graph) return final('graph_desligado');
    const t = await this.graph.consultarVideo({ tenantId: item.tenant_id, tarefa });
    if (t.situacao === 'processando') return this.esperar(item, null, CONSULTA_DO_VIDEO_MS, agora);
    if (t.situacao === 'falhou') return t.definitivo ? final(t.motivo) : this.esperar(item, t.motivo, CONSULTA_DO_VIDEO_MS, agora);
    if (t.situacao === 'erro') return final(t.motivo);
    if (t.situacao === 'torta') {
      this.logger.error(`item ${item.id}: a tarefa do vídeo no DMS Graph respondeu fora do contrato`);
      return this.esperar(item, 'graph_fora', CONSULTA_DO_VIDEO_MS, agora);
    }
    const bytes = await this.graph.baixarVideo(t.link);
    if (!bytes) return final('graph_video_recusado');
    const rota = await this.naEmpresa(item.tenant_id, () => rotaDoGraph(currentTx(), 'video'));
    return this.guardarEConferir(item, { bytes, mime: 'video/mp4', provider: 'google', model: rota?.model ?? 'dms-graph', custo: 0n, fonte: 'graph' }, item.ai_create_prompt ?? '', await this.explicacaoDoItem(item), agora);
  }

  /**
   * A imagem criada vira a cópia e a miniatura (como a foto enviada), guardada `enviando`, fora de Fotos. Junto, a cópia com
   * o símbolo de IA (D-A7-137): as duas ficam guardadas, e `ai_mark` nasce do padrão de Minha marca (tirar ou pôr depois
   * só troca qual sai). A fonte (`chave` ou `graph`) fica na mídia.
   */
  private async guardarAImagem(item: ItemLido, criada: Criada, prompt: string): Promise<{ ok: true; id: string; chave: string; jpeg: Buffer } | { ok: false; motivo: string }> {
    let foto;
    try {
      foto = await processarFoto(criada.bytes);
    } catch (e) {
      if (e instanceof RecusaDaFoto) return { ok: false, motivo: 'resultado_recusado' };
      throw e;
    }
    const simbolo = await imagemComSimbolo(foto.copia.bytes);
    const id = uuidv7();
    const chave = chaveDaFoto(item.tenant_id, item.brand_id, id);
    const chaveComSimbolo = chaveDoSimbolo(chave);
    const inserida = await this.naEmpresa(item.tenant_id, () =>
      currentTx().execute(sql`
        insert into liame.brand_photo (id, tenant_id, brand_id, status, object_key, sha256, bytes, width, height, product, description, uploaded_by,
                                       ai_created_at, ai_created_provider, ai_created_model, ai_created_prompt, ai_created_cost_usd_micros,
                                       ai_created_source, ai_mark, ai_mark_key, ai_mark_bytes)
        values (${id}, ${item.tenant_id}, ${item.brand_id}, 'enviando', ${chave}, ${foto.sha256}, ${foto.copia.bytes.length}, ${foto.copia.largura}, ${foto.copia.altura},
                null, '', null, now(), ${criada.provider}, ${criada.model}, ${prompt.slice(0, 1500)}, ${criada.custo.toString()},
                ${criada.fonte}, ${item.ai_mark_default ?? true}, ${chaveComSimbolo}, ${simbolo.bytes.length})
        on conflict do nothing
        returning id`),
    );
    // A mesma imagem já está na marca (o índice das repetidas): não guarda outra.
    if (!inserida.rows.length) return { ok: false, motivo: 'imagem_repetida' };
    await this.armazem.gravar(chave, foto.copia.bytes);
    await this.armazem.gravar(chaveDaMiniatura(chave), foto.miniatura.bytes);
    await this.armazem.gravar(chaveComSimbolo, simbolo.bytes);
    return { ok: true, id, chave, jpeg: foto.copia.bytes };
  }

  /**
   * O vídeo criado, conferido pelo cabeçalho como o vídeo enviado (o mesmo `conferirVideo`), guardado `enviando`, fora de
   * Fotos. A cópia com o símbolo sai do serviço de montagem, junto com os quadros (`quadros-da-criada.ts`): até lá, sem a
   * chave dela.
   */
  private async guardarOVideo(item: ItemLido, criada: Criada, prompt: string): Promise<{ ok: true; id: string; chave: string; jpeg: Buffer } | { ok: false; motivo: string }> {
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
                                       ai_created_at, ai_created_provider, ai_created_model, ai_created_prompt, ai_created_cost_usd_micros,
                                       ai_created_source, ai_mark)
        values (${id}, ${item.tenant_id}, ${item.brand_id}, 'video', 'enviando', ${chave}, ${bytes.length}, 'video/mp4', ${cabecalho.largura}, ${cabecalho.altura},
                ${cabecalho.duracaoMs}, ${cabecalho.temAudio}, null, now(), ${criada.provider}, ${criada.model}, ${prompt.slice(0, 1500)}, ${criada.custo.toString()},
                ${criada.fonte}, ${item.ai_mark_default ?? true})`),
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
        update liame.brand_photo set status = 'pronta', ai_created_confirmed_at = coalesce(ai_created_confirmed_at, now()), instagram_status = coalesce(instagram_status, ${copia}), updated_at = now(),
               -- Sem a cópia com o símbolo (a montagem não a fez), a mídia sai sem ele: nunca "com o símbolo" sem o arquivo.
               ai_mark = case when ai_mark_key is null then false else ai_mark end
         where id = ${midia.id} and tenant_id = ${item.tenant_id} and status = 'enviando' and ai_created_at is not null and removed_at is null`);
      await this.auditar(tx, item, 'conteudo.midia_criada_feita', { midia: midia.id, tipo: item.ai_create_kind, provider: item.ai_create_provider });
      // O item que o plano pôs para criar (PC20; D-PC-90): a mídia pronta entra sozinha, sem o "Usar esta imagem", se o item
      // ainda está no calendário, sem mídia própria, sem post preparado e dentro da R9 de agora (V130: o item trocado por uma
      // alternativa, com outra mídia posta no meio ou com o post já preparado fica com a mídia esperando a pessoa, como na
      // W15g; só o texto editado não segura). A peça que esperava a mídia acorda, como na foto a produzir que chega.
      const usada = (
        await tx.execute<{ day: string; plan_id: string }>(sql`
          update liame.content_plan_item i
             set photo_id = ${midia.id}, photo_to_produce = null, produced_photo_id = null, ai_create_status = 'usada',
                 piece_status = case when i.piece_status = 'esperando_foto' then 'esperando' else i.piece_status end,
                 piece_reason = case when i.piece_status = 'esperando_foto' then null else i.piece_reason end,
                 piece_next_at = case when i.piece_status in ('esperando', 'esperando_foto') then ${q}::timestamptz else i.piece_next_at end,
                 updated_at = ${q}::timestamptz
           where i.id = ${item.id} and i.tenant_id = ${item.tenant_id} and i.ai_create_by = 'plano' and i.ai_create_status = 'feita'
             and i.ai_create_media_id = ${midia.id} and i.photo_id is null and i.post_id is null
             and i.status in ${[...ITENS_NO_CALENDARIO]} and i.product_code is null and i.pillar in ${[...PILARES_QUE_A_IA_CRIA]}
             and exists (select 1 from liame.content_plan p where p.id = i.plan_id and p.tenant_id = i.tenant_id and p.status in ('proposto', 'aprovado'))
          returning to_char(i.day, 'YYYY-MM-DD') as day, i.plan_id`)
      ).rows[0];
      if (usada) {
        // A semana que prepara olha de novo na hora: a peça que esperava a mídia entra no lote seguinte.
        await tx.execute(sql`
          update liame.content_plan_week set next_attempt_at = ${q}::timestamptz, updated_at = ${q}::timestamptz
           where plan_id = ${usada.plan_id} and tenant_id = ${item.tenant_id} and status = 'preparando'
             and week_start <= ${usada.day}::date and week_start + 6 >= ${usada.day}::date`);
        await this.auditar(tx, item, 'conteudo.midia_criada_usada', { midia: midia.id, pelo: 'plano' });
      }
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
