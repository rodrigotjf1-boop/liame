import {
  type ApproveAndScheduleContentPlanRequest,
  type ApproveAndScheduleContentPlanResponse,
  type ApproveContentPlanRequest,
  type ContentPlanAlternative,
  CONTENT_PLAN_MAX_DAYS,
  CONTENT_PLAN_OBJECTIVES,
  CONTENT_PLAN_REFERENCE_MAX,
  CONTENT_PLAN_FORMS_THAT_CREATE,
  type ContentPlan,
  type ContentPlanDetailResponse,
  type ContentPlanDirectionItem,
  type ContentPlanForm,
  type ContentPlanGoalProgress,
  type ContentPlanGoalProposalResponse,
  type ContentPlanNiche,
  type ContentPlanItem,
  type ContentPlanMaterialCheck,
  type ContentPlanMaterialCheckRequest,
  type ContentPlanPiece,
  type ContentPlanPiecesResponse,
  type ContentPlansResponse,
  type ContentPlanWeek,
  type CreateContentPlanRequest,
  INSTAGRAM_MEDIA_LIMIT,
  type MarkContentPlanItemPhotoRequest,
  type RaiseContentPlanCostCapRequest,
  type RemoveContentPlanItemRequest,
  type SwapContentPlanItemRequest,
} from '@liame/contracts';
import { uuidv7 } from '@liame/database';
import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { ActionService } from '../actions/action.service.js';
import { formatosQueAIaCria, TROCAS_POR_PLANO } from '../ai/estrategista/conteudo.js';
import { shaDoTexto } from '../ai/pesquisador/direcao.js';
import { juntarTemas, type TemasGuardados, temasDoBanco } from '../ai/pesquisador/legendas.js';
import { SOCIAL } from '../ai/social/prompt.js';
import { canonicalJson, sha256 } from '../audit/audit.js';
import { contaConectada } from '../connections/conectada.js';
import { FLAG_DOS_STORIES, PROVEDOR_INSTAGRAM } from '../connectors/meta/publicacao.js';
import { type AuthContext, auditDetail, currentTx } from '../context/request-context.js';
import { AppProblem } from '../errors/problems.js';
import { FlagService } from '../flags/flag.service.js';
import { diaNoFuso } from '../results/fora-do-normal.js';
import { FLAG_DO_PLANO_DE_CONTEUDO } from './conteudo.service.js';
import { decidirAte, DIAS_DO_AVISO_AO_MISTER, planosNoFimDasMarcas, planosSemOProximo } from './fim-do-plano.js';
import { aindaConferindo, usoQuePrendeAFoto } from '../fotos/biblioteca.js';
import { FLAG_VIDEOS } from '../fotos/fotos.service.js';
import { estadosParaTrazer, trazerLigado } from '../fotos/para-trazer.js';
import { FLAG_DOS_MELHORES_MOMENTOS } from '../video/cortes-do-social.service.js';
import {
  conferirMaterial,
  contarDoInstagram,
  type EntradaDoMaterial,
  midiaDoMaterial,
  midiasDoCalendario,
  type MudancaDoMix,
  mixComOQueTem,
  totalDoMix,
  videosQueDaoTrechos,
} from './material.js';
import {
  aberturaDoLote,
  FLAG_DO_VIDEO_MONTADO,
  instanteLocal,
  midiaServe,
  modeloDoItemNoBanco,
  nomesDosProdutosNoBanco,
  PECA_ACABOU,
  prazoDaFotoDaPeca,
  type SituacaoDaPeca,
  segundaDaSemana,
  semanasDoPlano,
  somarDias,
} from './pecas.js';
import { diasEntre } from './regras.js';
import { STORY_SEM_LEGENDA } from './edicao.js';
import { dadosDaMeta, janelaDaBase, METRICA_DO_OBJETIVO, NOME_DA_METRICA, pedidosDoPlano, progressoDaMeta, propostaDaMeta as propostaDoObjetivo } from './meta-do-plano.js';
import { FUSO_DO_PLANO } from './ajuste-leitura.js';
import { criacaoLigada } from './criacao-ia.js';
import { conferirModeloNovo, custoDaLeituraNoPlano, formasLigadas, gravarModelo, itensDoBanco, leituraDoPedido, nomeDoModelo, nomeLimpo } from './direcao-do-plano.js';
import { camposDaCriacao, COLUNAS_DA_CRIACAO, type FonteDaCriacao, type LinhaDaCriacao } from './criar-do-zero.js';
import { camposDaIaNaMidia, COLUNAS_DA_IA_NA_MIDIA, type LinhaDaIaNaMidia } from './ia-na-midia.js';
import { camposDaAlteracao, COLUNAS_DA_ALTERACAO, type LinhaDaAlteracao } from './pedido-de-alteracao.js';
import { MAIS_AO_CONTINUAR_USD_MICROS, tetoComLimite, tetoDoPedido, tetoParaResposta } from './teto-do-plano.js';
import { conferirContas, FONTE_DO_NICHO, juntarPadroes, normalizarConta, type PadraoGuardado, padraoParaResposta } from './padrao-do-nicho.js';
import { REGRAS_DE_TEXTO_VERSAO } from '../policy/texto.js';
import type { FieldError } from '../errors/problems.js';
import { MIDIA_AJUSTADA, MIDIA_CRIADA, midiaDeIaDoItem, postComMidiaCriada, postComMidiaDeIa } from '../posts/midia-de-ia.js';

// O plano de conteúdo (PC5, partes 1 e 3): o pedido do plano, a lista, o detalhe, a aprovação do calendário com um clique
// e o tirar e voltar de cada item. Quem cria post pede e mexe nos itens (`campanhas.operar`, D-PC-19); quem aprova post
// aprova o calendário (`acoes.aprovar`). Um plano montando ou proposto por marca (D-PC-20), e o próximo começa depois do
// fim do aprovado. O calendário vem do Estrategista (parte 2); aqui o pedido nasce `montando`. Sob a função `plano_conteudo`.

export const TETO_PADRAO = { feed: 1, stories: 3, feed_gap_min: 180 } as const;
/** Os itens que valem no calendário: os que a pessoa não tirou. */
const ITENS_QUE_VALEM = new Set(['proposto', 'trocado', 'aprovado']);
/** O motivo do item sem decisão no "Aprovar e agendar" (PC14): só o aceito e o editado entram. */
export const MOTIVO_SEM_DECISAO = 'o item ainda não foi aceito nem editado: aceite ou edite antes de aprovar';
/** O que a aprovação assina de cada item: tudo o que a pessoa vê, sem a situação nem as conferências. */
const CAMPOS_DO_HASH = ['id', 'day', 'time', 'format', 'pillar', 'metric', 'photo_id', 'photo_to_produce', 'idea', 'cta', 'product_code', 'date_ref', 'why', 'trial_reel'] as const;

/**
 * O hash dos itens que valem, em JSON canônico e na ordem do calendário: o que a pessoa viu e aprovou (D-PC-22). O que a
 * edição à mão muda fora das colunas do item (PC14: o texto da pessoa, pelo resumo dele em `textos`, e a capa do Reels)
 * entra só quando existe: o hash dos itens sem edição é o mesmo de antes.
 */
export function hashDosItens(itens: readonly ContentPlanItem[], textos: ReadonlyMap<string, string> = new Map()): string {
  const valem = itens
    .filter((i) => ITENS_QUE_VALEM.has(i.status))
    .map((i) => {
      const campos: Record<string, unknown> = Object.fromEntries(CAMPOS_DO_HASH.map((c) => [c, i[c] ?? null]));
      const texto = textos.get(i.id);
      if (texto) campos.person_text = texto;
      if (i.cover_photo_id) campos.cover_photo_id = i.cover_photo_id;
      if (i.cover_offset_ms !== null && i.cover_offset_ms !== undefined) campos.cover_offset_ms = i.cover_offset_ms;
      return campos;
    });
  return sha256(canonicalJson(valem));
}

type LinhaDoPlano = {
  id: string;
  brand_id: string;
  unit_id: string | null;
  status: string;
  from_day: string;
  to_day: string;
  objective: string;
  highlight: ContentPlan['highlight'];
  channels: string[];
  mix: ContentPlan['mix'];
  daily_cap: ContentPlan['daily_cap'];
  /** A meta como o banco guarda: o pedido de antes da proposta (D-PC-15) não tem a base. */
  goal: { metric: string; target: number; base?: NonNullable<ContentPlan['goal']>['base'] } | null;
  material_choice: string;
  mix_changes: ContentPlan['mix_changes'] | null;
  summary: string | null;
  swaps_used: number;
  ai_cost_usd_micros: string | number | null;
  error: string | null;
  requested_by: string | null;
  approved_at: Date | string | null;
  created_at: Date | string;
  /** As contas de referência do pedido, na ordem (PC16, parte 1); vazio sem nenhuma. */
  reference_accounts: string[] | null;
  /** O nível de IA no material (PC15, parte 2); nulo no plano de antes, que vale como `originais`. */
  ai_level: string | null;
  ai_media_requests: number | string;
  /** As formas e a direção (PC18): a parte da forma 4, o "Ajustar também os originais", o texto, a lista e o modelo. */
  ai_share: number | null;
  ai_adjust_originals: boolean;
  direction: string | null;
  direction_items: unknown;
  direction_model_name: string | null;
  /** A estimativa e o teto do custo (D-PC-79; 0207, parte 5): nulos nos planos de antes. */
  ai_cost_estimate_usd_micros: string | null;
  ai_cost_cap_usd_micros: string | null;
  /** Por onde a IA cria e a franquia lida no pedido (PC20; 0207, partes 1 e 3): nulas no plano que não cria. */
  ai_create_source: string | null;
  ai_create_quota: { images?: unknown; seconds?: unknown } | null;
  /** O pedido pelo Mister de onde o plano nasceu (P55; 0210); nulo no plano pedido na tela. */
  mister_request: { requester_name: string; requested_at: string } | null;
};

/** Os formatos da conferência do material, como o contrato os mostra (a mesma lista na rota e na estimativa do pedido). */
function formatosDaConferencia(conta: ReturnType<typeof conferirMaterial>): ContentPlanMaterialCheck['formats'] {
  return conta.formatos.map((f) => ({
    format: f.formato,
    requested: f.pedido,
    from_brand: f.daMarca,
    assembled: f.montadas,
    ai_adjusted: f.comIa,
    missing: f.faltam,
    reason: f.motivo,
    sources: f.fontes.map((x) => ({ kind: x.fonte, count: x.pecas })),
  }));
}

function problema(status: number, codigo: string, titulo: string, detalhe: string): AppProblem {
  return new AppProblem(status, codigo, titulo, detalhe);
}

/** O "de → para" do ajuste ao material como o contrato e o banco guardam (`format`, `from`, `to`). */
const paraOContrato = (mudancas: readonly MudancaDoMix[]): ContentPlan['mix_changes'] => mudancas.map((m) => ({ format: m.formato, from: m.de, to: m.para }));

const COLUNAS = sql`
  p.id, p.brand_id, p.unit_id, p.status, to_char(p.from_day, 'YYYY-MM-DD') as from_day, to_char(p.to_day, 'YYYY-MM-DD') as to_day,
  p.objective, p.highlight, p.channels, p.mix, p.daily_cap, p.goal, p.material_choice, p.mix_changes, p.summary, p.swaps_used,
  p.ai_cost_usd_micros::text as ai_cost_usd_micros, p.error, u.name as requested_by, p.approved_at, p.created_at,
  (select coalesce(jsonb_agg(r.username order by r.position), '[]'::jsonb) from liame.content_plan_reference r
    where r.plan_id = p.id and r.tenant_id = p.tenant_id) as reference_accounts, p.ai_level, p.ai_media_requests,
  p.ai_share, p.ai_adjust_originals, p.direction, p.direction_items, p.direction_model_name,
  p.ai_cost_estimate_usd_micros::text as ai_cost_estimate_usd_micros, p.ai_cost_cap_usd_micros::text as ai_cost_cap_usd_micros,
  p.ai_create_source, p.ai_create_quota,
  (select jsonb_build_object('requester_name', q.requester_name, 'requested_at', q.requested_at) from liame.mister_plan_request q
    where q.content_plan_id = p.id and q.tenant_id = p.tenant_id) as mister_request`;

/** A fonte da criação do plano como o contrato mostra (PC20, parte 3): a franquia só com os dois números inteiros. */
function fonteParaResposta(l: Pick<LinhaDoPlano, 'ai_create_source' | 'ai_create_quota'>): ContentPlan['create_source'] {
  if (l.ai_create_source !== 'chave' && l.ai_create_source !== 'graph') return undefined;
  const q = l.ai_create_quota;
  const inteiro = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null);
  const images = q ? inteiro(q.images) : null;
  const seconds = q ? inteiro(q.seconds) : null;
  return { source: l.ai_create_source, quota: l.ai_create_source === 'graph' && images !== null && seconds !== null ? { images, seconds } : null };
}

function paraResposta(l: LinhaDoPlano): ContentPlan {
  const teto = tetoParaResposta(l);
  const criacao = fonteParaResposta(l);
  return {
    id: l.id,
    brand_id: l.brand_id,
    unit_id: l.unit_id,
    status: l.status,
    from: l.from_day,
    to: l.to_day,
    objective: l.objective,
    highlight: l.highlight,
    channels: l.channels,
    mix: l.mix,
    daily_cap: { ...TETO_PADRAO, ...l.daily_cap },
    goal: l.goal ? { metric: l.goal.metric, target: l.goal.target, base: l.goal.base ?? null } : null,
    material_choice: l.material_choice,
    mix_changes: l.mix_changes ?? [],
    summary: l.summary,
    swaps_used: l.swaps_used,
    ai_cost_usd: l.ai_cost_usd_micros === null ? null : Number(l.ai_cost_usd_micros) / 1_000_000,
    error: l.error,
    requested_by: l.requested_by,
    approved_at: l.approved_at ? new Date(l.approved_at).toISOString() : null,
    created_at: new Date(l.created_at).toISOString(),
    // As contas de referência (PC16, parte 1): só no plano que tem; o próximo pedido começa delas.
    ...(l.reference_accounts?.length ? { reference_accounts: l.reference_accounts } : {}),
    // O nível de IA no material (PC15, parte 2): o do plano de antes vale como "Só os originais".
    ai_level: l.ai_level ?? 'originais',
    ai_media_requests_used: Number(l.ai_media_requests),
    // As formas e a direção (PC18): o texto como a pessoa escreveu e a lista conferida que os agentes recebem.
    ai_share: l.ai_share,
    ai_adjust_originals: l.ai_adjust_originals,
    direction: l.direction ? { text: l.direction, items: itensDoBanco(l.direction_items), model_name: l.direction_model_name } : null,
    // O teto do custo (D-PC-79): só no plano que tem (os de antes ficam só com o `ai_budget`).
    ...(teto ? { cost_cap: teto } : {}),
    // Por onde a IA cria e a franquia lida no pedido (PC20, parte 3; D-PC-89): só no plano que cria.
    ...(criacao ? { create_source: criacao } : {}),
    // O pedido pelo Mister (P55): o nome de quem pediu no Regem, ao lado de quem ligou a função aqui.
    ...(l.mister_request ? { mister_request: { requester_name: l.mister_request.requester_name, requested_at: new Date(l.mister_request.requested_at).toISOString() } } : {}),
  };
}

@Injectable()
export class PlanoDeConteudoService {
  constructor(
    private readonly flags: FlagService,
    private readonly actions: ActionService,
  ) {}

  /**
   * A função `criacao_ia` (PC13) ligada para a marca: as peças junto do calendário e a aprovação única. Pública: a decisão
   * de cada item (PC14, `DecisaoDoItemService`) e o campo `creation_ai` do detalhe leem pela mesma regra.
   */
  criacao(auth: AuthContext, brandId: string): Promise<boolean> {
    return criacaoLigada(this.flags, auth, brandId);
  }

  /**
   * A função `stories` ligada para a marca (D-PC-95): a mesma leitura da publicação (`FLAG_DOS_STORIES`). O pedido com Story
   * acima de 0 é recusado sem ela, e a lista e o detalhe dizem à gaveta "Planejar conteúdo" (`stories_enabled`).
   */
  private storiesLigados(auth: AuthContext, brandId: string): Promise<boolean> {
    return this.flags.isEnabled(FLAG_DOS_STORIES, this.flags.context({ tenantId: auth.tenantId, userId: auth.userId, brandId }));
  }

  /**
   * A função `formas_e_direcao` (PC18) ligada para a marca: as formas 3 a 5, a direção e os modelos. Pública: a conferência
   * do material só traz a fonte da criação (`creation`) com ela.
   */
  formas(auth: AuthContext, brandId: string): Promise<boolean> {
    return formasLigadas(this.flags, auth, brandId);
  }

  private async exigirLigada(auth: AuthContext, brandId: string): Promise<void> {
    const ligada = await this.flags.isEnabled(FLAG_DO_PLANO_DE_CONTEUDO, this.flags.context({ tenantId: auth.tenantId, userId: auth.userId, brandId }));
    if (!ligada) throw problema(409, 'funcao-desligada', 'Função desligada', 'O plano de conteúdo ainda não está ligado para esta empresa.');
  }

  /**
   * A montagem do Reels é possível (a R8: a função `video_montado` ligada)? O Reels com foto serve e vira o vídeo montado.
   * Pública: o resumo para o Mister conta "A produzir" pela mesma regra.
   */
  montagemDoReels(quem: { tenantId: string | null; userId: string | null }, brandId: string): Promise<boolean> {
    return this.flags.isEnabled(FLAG_DO_VIDEO_MONTADO, this.flags.context({ tenantId: quem.tenantId, userId: quem.userId, brandId }));
  }

  private montagemLigada(auth: AuthContext, brandId: string): Promise<boolean> {
    return this.montagemDoReels(auth, brandId);
  }

  private async marca(brandId: string): Promise<void> {
    const r = await currentTx().execute<{ id: string }>(sql`select id from liame.brand where id = ${brandId} and archived_at is null`);
    if (!r.rows[0]) throw problema(404, 'nao-encontrado', 'Não encontramos', 'Marca não encontrada nesta empresa.');
  }

  /**
   * A marca, a função, a loja, o período e o mix de um pedido (o do plano e o da conferência do material): 404 sem a marca
   * ou a loja, 409 com a função desligada, 422 com o período fora (de hoje em diante, até 31 dias) ou o mix vazio. Devolve a
   * loja (a primeira da marca, sem `unit_id`) e o fuso dela.
   */
  async conferirPedido(
    auth: AuthContext,
    body: { brand_id: string; unit_id?: string; from: string; to: string; mix: ContentPlan['mix']; channels?: readonly string[] },
    agora: Date,
  ): Promise<{ loja: string | null; fuso: string }> {
    await this.marca(body.brand_id);
    await this.exigirLigada(auth, body.brand_id);
    const loja = (
      await currentTx().execute<{ id: string; timezone: string | null }>(sql`
        select id, timezone from liame.unit
         where brand_id = ${body.brand_id} ${body.unit_id ? sql`and id = ${body.unit_id}` : sql``}
         order by created_at, id limit 1`)
    ).rows[0];
    if (body.unit_id && !loja) throw problema(404, 'nao-encontrado', 'Não encontramos', 'Loja não encontrada nesta marca.');
    const fuso = loja?.timezone ?? 'America/Sao_Paulo';
    const hoje = diaNoFuso(agora, fuso);
    if (body.from < hoje) throw problema(422, 'periodo-invalido', 'Período inválido', 'O plano começa de hoje em diante.');
    if (body.to < body.from || diasEntre(body.from, body.to) + 1 > CONTENT_PLAN_MAX_DAYS) {
      throw problema(422, 'periodo-invalido', 'Período inválido', `O plano vai de 1 a ${CONTENT_PLAN_MAX_DAYS} dias.`);
    }
    if (body.channels && !body.channels.includes('instagram')) throw problema(422, 'canal-invalido', 'Escolha o Instagram', 'O plano sai sempre no Instagram; os outros canais são cópias.');
    if (totalDoMix(body.mix) === 0) {
      throw problema(422, 'mix-vazio', 'Escolha o que publicar', 'O plano precisa de ao menos um post, carrossel, Reels ou Story.');
    }
    return { loja: loja?.id ?? null, fuso };
  }

  /**
   * A entrada da conferência do material (PC12, parte 2; `material.ts`): as funções que a conta usa e a mídia de Fotos que
   * o Estrategista recebe (`midiasDoCalendario`), com os vídeos cujos trechos bastam. Na transação da requisição.
   */
  private async entradaDoMaterial(
    auth: AuthContext,
    body: { brand_id: string; from: string; to: string; mix: ContentPlan['mix'] },
    fuso: string,
  ): Promise<{ entrada: EntradaDoMaterial; linhas: number }> {
    const tx = currentTx();
    const contexto = this.flags.context({ tenantId: auth.tenantId, userId: auth.userId, brandId: body.brand_id });
    const montagem = await this.flags.isEnabled(FLAG_DO_VIDEO_MONTADO, contexto);
    const funcoes = {
      videos: await this.flags.isEnabled(FLAG_VIDEOS, contexto),
      stories: await this.flags.isEnabled(FLAG_DOS_STORIES, contexto),
      montagem,
      momentos: montagem && (await this.flags.isEnabled(FLAG_DOS_MELHORES_MOMENTOS, contexto)),
    };
    const linhas = await midiasDoCalendario(tx, body.brand_id, fuso);
    const comTrechos = await videosQueDaoTrechos(tx, auth.tenantId!, linhas);
    const midias = linhas.map((l) => midiaDoMaterial(l, comTrechos)).filter((m) => m !== null);
    return { entrada: { de: body.from, ate: body.to, mix: { ...body.mix }, funcoes, midias }, linhas: linhas.length };
  }

  /**
   * Os posts do Instagram da marca que ainda podem vir para Fotos (o "pode" de `situacaoParaTrazer`, entre os 50 mais novos
   * da conta, como "Do seu Instagram"), à parte da conta: com as funções de trazer e uma conta do Instagram só.
   */
  private async doInstagram(auth: AuthContext, brandId: string): Promise<ContentPlanMaterialCheck['instagram']> {
    const zero = { photos: 0, carousels: 0, videos: 0 };
    if (!(await trazerLigado(this.flags, { tenantId: auth.tenantId!, userId: auth.userId, brandId }))) return { status: 'desligado', ...zero };
    const tx = currentTx();
    const contas = (
      await tx.execute<{ id: string }>(sql`
        select a.id from liame.connected_account a
         where a.brand_id = ${brandId} and a.provider = ${PROVEDOR_INSTAGRAM} and ${contaConectada('a')}
         order by a.connected_at, a.id`)
    ).rows;
    if (contas.length === 0) return { status: 'sem_conta', ...zero };
    if (contas.length > 1) return { status: 'duas_contas', ...zero };
    const conta = contas[0]!.id;
    const posts = (
      await tx.execute<{ media_id: string }>(sql`
        select media_id from liame.instagram_media where connected_account_id = ${conta}
         order by published_at desc, media_id limit ${INSTAGRAM_MEDIA_LIMIT}`)
    ).rows.map((p) => p.media_id);
    const c = contarDoInstagram((await estadosParaTrazer(tx, brandId, conta, posts)).values());
    return { status: 'disponivel', photos: c.fotos, carousels: c.carrosseis, videos: c.videos };
  }

  /**
   * A conferência do material antes do calendário (PC12, parte 2; §18.3), por código, sem IA, sem custo e sem gravar nada:
   * por formato, o que sai com o que a marca tem, o que o Liame monta e o que falta, para o período e o mix do pedido; os
   * posts do Instagram que ainda podem vir para Fotos, à parte; e o mix que `montar_com_o_que_tem` usaria agora.
   */
  async conferirMaterial(auth: AuthContext, body: ContentPlanMaterialCheckRequest, agora = new Date()): Promise<ContentPlanMaterialCheck> {
    const { fuso } = await this.conferirPedido(auth, body, agora);
    const { entrada } = await this.entradaDoMaterial(auth, body, fuso);
    const conta = conferirMaterial(entrada);
    const ajuste = mixComOQueTem(entrada);
    return {
      brand_id: body.brand_id,
      from: body.from,
      to: body.to,
      functions: { videos: entrada.funcoes.videos, stories: entrada.funcoes.stories, video_montado: entrada.funcoes.montagem, video_momentos: entrada.funcoes.momentos },
      totals: {
        requested: conta.totais.pedido,
        with_material: conta.totais.comMaterial,
        from_brand: conta.totais.daMarca,
        assembled: conta.totais.montadas,
        ai_adjusted: conta.totais.comIa,
        missing: conta.totais.faltam,
      },
      formats: formatosDaConferencia(conta),
      material: { photos: conta.material.fotos, videos: conta.material.videos, videos_with_segments: conta.material.videosComTrechos },
      instagram: await this.doInstagram(auth, body.brand_id),
      adjusted_mix: ajuste.mix,
      mix_changes: paraOContrato(ajuste.mudancas),
      checked_at: agora.toISOString(),
    };
  }

  /**
   * As contas de referência do pedido (PC16, parte 1; D-PC-68), conferidas por `conferirContas`: só com a função
   * `criacao_ia` (sem ela, 409 `funcao-desligada` no campo); cada recusa no campo dela, 422 `contas-de-referencia`, e nada
   * é salvo. A própria conta é qualquer conta do Instagram da marca, ligada ou não (o @ de `provider_attributes.usuario`,
   * como a conexão grava, ou o nome).
   */
  private async contasDeReferencia(auth: AuthContext, body: CreateContentPlanRequest): Promise<string[]> {
    const brutas = body.reference_accounts ?? [];
    if (brutas.length === 0) return [];
    if (!(await this.criacao(auth, body.brand_id))) {
      const frase = 'As contas de referência ainda não estão ligadas para esta empresa. Peça o plano sem elas.';
      throw new AppProblem(409, 'funcao-desligada', 'Função desligada', frase, {}, [{ path: 'reference_accounts', message: frase }]);
    }
    const proprias = (
      await currentTx().execute<{ usuario: string | null }>(sql`
        select coalesce(a.provider_attributes->>'usuario', a.name) as usuario from liame.connected_account a
         where a.brand_id = ${body.brand_id} and a.provider = ${PROVEDOR_INSTAGRAM}`)
    ).rows
      .map((r) => normalizarConta(r.usuario ?? ''))
      .filter((u) => u !== '');
    const { contas, erros } = conferirContas(brutas, new Set(proprias));
    if (erros.length) {
      const detalhe = erros.length === 1 ? erros[0]!.message : `${erros.length} pontos nas contas de referência. Nada foi salvo.`;
      throw new AppProblem(422, 'contas-de-referencia', 'Confira as contas de referência', detalhe, {}, erros);
    }
    return contas;
  }

  /**
   * A proposta da meta de cada objetivo (D-PC-15; P47), por código, sem IA e sem gravar nada: a média das 4 semanas
   * completas até ontem da conta, no fuso da primeira loja da marca (a do pedido sem `unit_id`), mais 20%, ao passo do
   * campo; sem as 4 semanas de dado, o motivo, e a pessoa escreve a meta. 404 sem a marca, 409 com a função desligada.
   */
  async propostaDaMeta(auth: AuthContext, brandId: string, agora = new Date()): Promise<ContentPlanGoalProposalResponse> {
    await this.marca(brandId);
    await this.exigirLigada(auth, brandId);
    const fuso = await this.fusoDaPrimeiraLoja(brandId);
    const hoje = diaNoFuso(agora, fuso);
    const { de, ate } = janelaDaBase(hoje);
    const dados = await dadosDaMeta(currentTx(), brandId, de, ate);
    return {
      brand_id: brandId,
      generated_at: agora.toISOString(),
      proposals: CONTENT_PLAN_OBJECTIVES.map((objective) => ({ objective, ...propostaDoObjetivo(objective, dados, fuso, hoje) })),
    };
  }

  /** O fuso da primeira loja da marca (a loja do pedido sem `unit_id`, a regra de `conferirPedido`). */
  private async fusoDaPrimeiraLoja(brandId: string): Promise<string> {
    const r = await currentTx().execute<{ timezone: string | null }>(sql`select timezone from liame.unit where brand_id = ${brandId} order by created_at, id limit 1`);
    return r.rows[0]?.timezone ?? 'America/Sao_Paulo';
  }

  /**
   * A meta do pedido (D-PC-15), conferida antes de qualquer gravação: a métrica é a do objetivo (outra, 422
   * `meta-fora-do-objetivo` no campo) e o alvo é maior que zero (422 `meta-invalida` no campo); o contrato aceita o que
   * aceitava antes da meta por código (sem quebra, V97), e a régua mora aqui. O plano guarda o alvo da pessoa e a base que a
   * proposta usaria agora (a mesma conta de `propostaDaMeta`), nula sem as 4 semanas de dado.
   */
  private async metaDoPedido(body: CreateContentPlanRequest, fuso: string, agora: Date): Promise<NonNullable<ContentPlan['goal']> | null> {
    if (!body.goal) return null;
    const esperada = METRICA_DO_OBJETIVO[body.objective];
    if (body.goal.metric !== esperada) {
      const frase = `A meta deste objetivo é em ${esperada ? NOME_DA_METRICA[esperada] : 'outra medida'}. Escolha a meta de novo.`;
      throw new AppProblem(422, 'meta-fora-do-objetivo', 'Meta fora do objetivo', frase, {}, [{ path: 'goal.metric', message: frase }]);
    }
    if (!(body.goal.target > 0)) {
      const frase = 'A meta tem de ser maior que zero.';
      throw new AppProblem(422, 'meta-invalida', 'Meta inválida', frase, {}, [{ path: 'goal.target', message: frase }]);
    }
    const hoje = diaNoFuso(agora, fuso);
    const { de, ate } = janelaDaBase(hoje);
    const proposta = propostaDoObjetivo(body.objective, await dadosDaMeta(currentTx(), body.brand_id, de, ate), fuso, hoje);
    return { metric: body.goal.metric, target: body.goal.target, base: proposta.base };
  }

  /**
   * O nível de IA no material do pedido (PC15, parte 2; §18.4; D-PC-71): sem o campo, `originais` (o nível que mexe na
   * mídia nunca começa sozinho); `ajustes` só com a função `criacao_ia` (sem ela, 409 `funcao-desligada` no campo, antes de
   * qualquer gravação). O contrato aceita o pedido de antes sem o campo (V97); a régua mora aqui.
   */
  private async nivelDoPedido(
    auth: AuthContext,
    body: CreateContentPlanRequest,
    fonte: FonteDaCriacao | null,
  ): Promise<{ nivel: ContentPlanForm; parte: number | null; ajustar: boolean; fonte: FonteDaCriacao | null }> {
    const nivel = body.ai_level ?? 'originais';
    if (nivel !== 'originais' && !(await this.criacao(auth, body.brand_id))) {
      const frase = 'Os ajustes com IA ainda não estão ligados para esta empresa. Peça o plano com "Só os originais".';
      throw new AppProblem(409, 'funcao-desligada', 'Função desligada', frase, {}, [{ path: 'ai_level', message: frase }]);
    }
    // As formas 3 a 5 (PC18; §19.2; D-PC-83): também com a função `formas_e_direcao` (a Política 7.20 nova em vigor).
    if (CONTENT_PLAN_FORMS_THAT_CREATE.includes(nivel) && !(await formasLigadas(this.flags, auth, body.brand_id))) {
      const frase = 'As formas que criam com IA ainda não estão ligadas para esta empresa. Peça o plano com "Só os originais" ou "Ajustes com IA".';
      throw new AppProblem(409, 'funcao-desligada', 'Função desligada', frase, {}, [{ path: 'ai_level', message: frase }]);
    }
    // A parte da forma 4 (D-PC-85): obrigatória nela, e só nela.
    if ((nivel === 'misturar') !== (body.ai_share !== undefined)) {
      const frase = nivel === 'misturar' ? 'Escolha a parte do plano criada pela IA: 25%, 50% ou 75%.' : 'A parte criada pela IA vale só para "Originais e criados pela IA".';
      throw new AppProblem(422, 'parte-da-ia', 'Parte da IA', frase, {}, [{ path: 'ai_share', message: frase }]);
    }
    // "Ajustar também os originais": só nas formas 3 e 4 (na 2 os ajustes já são a forma; na 5 não há original no plano).
    const ajustar = body.ai_adjust_originals ?? false;
    if (ajustar && nivel !== 'completar' && nivel !== 'misturar') {
      const frase = '"Ajustar também os originais" vale só para "A IA completa o que falta" e "Originais e criados pela IA".';
      throw new AppProblem(422, 'ajustar-os-originais', 'Ajustar os originais', frase, {}, [{ path: 'ai_adjust_originals', message: frase }]);
    }
    // A fonte da criação (PC20; §19.2): as formas que criam só com uma (a tela mostra as três desligadas, com o que resolve).
    // Quem lê a fonte é a rota (`CriarMidiaDoItemService.fonteDaCriacao`); a régua do pedido mora aqui.
    if (!CONTENT_PLAN_FORMS_THAT_CREATE.includes(nivel)) return { nivel, parte: body.ai_share ?? null, ajustar, fonte: null };
    if (!fonte?.source || !fonte.imagem) {
      const frase =
        fonte?.reason === 'sem_permissao'
          ? 'O DMS Graph está conectado só para ajustar as fotos. Libere "criar imagem e vídeo" no cartão dele, ou peça o plano com "Ajustes com IA".'
          : fonte?.reason === 'em_avaliacao'
            ? 'A criação pelo DMS Graph ainda está em avaliação no Liame. Peça o plano com "Ajustes com IA" por enquanto.'
            : 'Para a IA criar as peças, conecte o DMS Graph ou informe a chave de IA da empresa em Contas conectadas. Ou peça o plano com "Ajustes com IA".';
      throw new AppProblem(409, 'sem-fonte-para-criar', 'Sem por onde criar', frase, {}, [{ path: 'ai_level', message: frase }]);
    }
    return { nivel, parte: body.ai_share ?? null, ajustar, fonte };
  }

  /**
   * A direção do pedido (PC18; §19.6; D-PC-91 a D-PC-93), conferida antes de qualquer gravação: só com a função
   * `formas_e_direcao`; a leitura (`direction_reading_id`) desta marca, deste texto e ainda valendo, travada (409
   * `direcao-sem-leitura`); o modelo usado, da marca e não apagado (404); e o modelo novo que cabe e tem o nome livre (409
   * `modelos-no-limite` e `modelo-repetido`). Sem o texto, os outros campos da direção sozinhos são 422 `direcao-vazia`.
   * Quem grava o modelo novo é o `pedir`, depois de todas as recusas.
   */
  private async direcaoDoPedido(
    auth: AuthContext,
    body: CreateContentPlanRequest,
    agora: Date,
  ): Promise<{ texto: string; itens: ContentPlanDirectionItem[]; leitura: string; modelo: string | null; guardarComo: string | null } | null> {
    const texto = body.direction?.trim() ?? '';
    if (!texto) {
      if (body.direction_reading_id || body.save_direction_as !== undefined || body.direction_model_id) {
        const frase = 'Escreva a direção do plano, ou peça o plano sem ela.';
        throw new AppProblem(422, 'direcao-vazia', 'Direção vazia', frase, {}, [{ path: 'direction', message: frase }]);
      }
      return null;
    }
    if (!(await formasLigadas(this.flags, auth, body.brand_id))) {
      const frase = 'A direção do plano ainda não está ligada para esta empresa. Peça o plano sem ela.';
      throw new AppProblem(409, 'funcao-desligada', 'Função desligada', frase, {}, [{ path: 'direction', message: frase }]);
    }
    const tx = currentTx();
    const lida = body.direction_reading_id ? await leituraDoPedido(tx, body.brand_id, body.direction_reading_id, shaDoTexto(texto), agora) : null;
    if (!lida) {
      const frase = 'Toque em "Ver o que o Liame entendeu" de novo: a leitura é de outro texto ou já venceu.';
      throw new AppProblem(409, 'direcao-sem-leitura', 'Leia a direção de novo', frase, {}, [{ path: 'direction_reading_id', message: frase }]);
    }
    let modelo: string | null = null;
    if (body.direction_model_id) {
      modelo = await nomeDoModelo(tx, body.brand_id, body.direction_model_id);
      if (!modelo) {
        const frase = 'Esse modelo de direção não existe mais nesta marca.';
        throw new AppProblem(404, 'nao-encontrado', 'Não encontramos', frase, {}, [{ path: 'direction_model_id', message: frase }]);
      }
    }
    let guardarComo: string | null = null;
    if (body.save_direction_as !== undefined) {
      guardarComo = nomeLimpo(body.save_direction_as);
      if (!guardarComo) {
        const frase = 'Escreva o nome do modelo, ou peça o plano sem guardar a direção.';
        throw new AppProblem(422, 'nome-vazio', 'Nome vazio', frase, {}, [{ path: 'save_direction_as', message: frase }]);
      }
      await conferirModeloNovo(tx, body.brand_id, guardarComo, 'save_direction_as');
    }
    return { texto, itens: lida.itens, leitura: body.direction_reading_id!, modelo, guardarComo };
  }

  /**
   * Cria o pedido do plano (`montando`). Um por marca montando ou proposto, e o aprovado só se o pedido começa depois dele.
   * `limiteDeCusto` (P55; D-PC-99; em micros de dólar): o do pedido pelo Mister, conferido antes de qualquer gravação e de
   * qualquer chamada de IA (409 `acima-do-limite-de-custo`), e o teto do plano nunca passa dele. Nulo no pedido pela tela.
   */
  async pedir(
    auth: AuthContext,
    body: CreateContentPlanRequest,
    agora = new Date(),
    fonteLida: FonteDaCriacao | null = null,
    limiteDeCusto: bigint | null = null,
  ): Promise<ContentPlan> {
    const tx = currentTx();
    const { loja, fuso } = await this.conferirPedido(auth, body, agora);
    // Os Stories desligados (D-PC-95, a PC17): o plano não promete o que não publica. Recusa antes de qualquer gravação, sem
    // tirar os Stories calado. A conferência do material segue explicando a falta (`stories_desligados`), sem recusar.
    if (body.mix.story > 0 && !(await this.storiesLigados(auth, body.brand_id))) {
      throw problema(422, 'stories-desligados', 'Os Stories estão desligados', 'Os Stories estão desligados nesta conta: peça o plano sem Story.');
    }
    // As contas de referência (PC16, parte 1; D-PC-68): conferidas antes de qualquer gravação; gravadas com o plano.
    const contas = await this.contasDeReferencia(auth, body);
    // A meta (D-PC-15): a métrica conferida antes de qualquer gravação; a base, guardada com o alvo da pessoa.
    const meta = await this.metaDoPedido(body, fuso, agora);
    // Como criar as peças (PC15, parte 2, e PC18; §18.4 e §19.2): sem a escolha, "Só os originais"; "Ajustes com IA" só com
    // a função `criacao_ia`; as formas 3 a 5 também com a `formas_e_direcao`.
    const { nivel, parte, ajustar, fonte } = await this.nivelDoPedido(auth, body, fonteLida);
    // A direção (PC18; §19.6): a leitura conferida e travada, e o modelo novo conferido, antes de qualquer gravação.
    const direcao = await this.direcaoDoPedido(auth, body, agora);
    const ocupada = await tx.execute<{ status: string; to_day: string }>(sql`
      select status, to_char(to_day, 'YYYY-MM-DD') as to_day from liame.content_plan
       where brand_id = ${body.brand_id}
         and (status in ('montando', 'proposto') or (status = 'aprovado' and to_day >= ${body.from}::date))
       limit 1
       for update`);
    if (ocupada.rows[0]) {
      const o = ocupada.rows[0];
      throw problema(
        409,
        'plano-em-andamento',
        'Já há um plano',
        o.status === 'aprovado' ? `O plano atual vai até ${o.to_day.split('-').reverse().join('/')}. O próximo começa no dia seguinte.` : 'Há um plano montando ou esperando a sua aprovação. Termine ou cancele esse antes de pedir outro.',
      );
    }
    // A escolha do material (PC12, parte 2; §18.3): com `montar_com_o_que_tem`, o mix que o Estrategista recebe é o ajustado
    // ao material (pelos mesmos números de hoje: nem o prompt nem a forma do contexto mudam), e o plano guarda o "de → para".
    const escolha = body.material_choice ?? 'montar_e_pedir';
    // A conferência do material do pedido, lida uma vez: a escolha do material e a estimativa do custo (D-PC-79) saem dela.
    const { entrada } = await this.entradaDoMaterial(auth, body, fuso);
    // A estimativa que a pessoa viu (a conta da gaveta, `custoDasFormas`, sobre a mesma conferência e o mesmo mix pedido) e o
    // teto, 120% dela: as filas da criação e dos ajustes param nele e perguntam antes de continuar.
    const custo = tetoComLimite(
      tetoDoPedido({ conferencia: { formats: formatosDaConferencia(conferirMaterial(entrada)) }, nivel, parte, ajustar, fonte, direcao: direcao !== null }),
      limiteDeCusto,
    );
    if (custo === 'acima') {
      throw problema(409, 'acima-do-limite-de-custo', 'Acima do limite de custo', 'A estimativa de IA deste plano passa do limite dos pedidos pelo Mister. Peça o plano aqui no Liame.');
    }
    let mix = body.mix;
    let mudancas: ContentPlan['mix_changes'] = [];
    if (escolha === 'montar_com_o_que_tem') {
      // Nas formas que criam (PC20), o que falta nos formatos da IA sai criado: o mix não encolhe neles, e as vagas que
      // faltam nos outros formatos do feed podem passar a eles (a mesma conta, com a IA como material).
      const criados = fonte && (nivel === 'completar' || nivel === 'misturar' || nivel === 'tudo_ia') ? formatosQueAIaCria({ forma: nivel, parte, video: fonte.video !== null }) : [];
      const ajuste = mixComOQueTem({ ...entrada, criados });
      if (totalDoMix(ajuste.mix) === 0) {
        throw problema(
          422,
          'material-insuficiente',
          'Falta material',
          'A marca ainda não tem fotos nem vídeos livres para nenhum post do pedido. Envie o material em Fotos, ou peça o plano pedindo o que falta.',
        );
      }
      mix = ajuste.mix;
      mudancas = paraOContrato(ajuste.mudancas);
    }
    const id = uuidv7();
    try {
      await tx.execute(sql`
        insert into liame.content_plan (id, tenant_id, brand_id, unit_id, status, from_day, to_day, objective, highlight, channels, mix, daily_cap, goal,
                                        material_choice, mix_changes, created_by, ai_level, ai_share, ai_adjust_originals,
                                        direction, direction_items, direction_model_name, ai_create_source, ai_create_image_provider, ai_create_video_provider,
                                        ai_create_quota, ai_cost_estimate_usd_micros, ai_cost_cap_usd_micros)
        values (${id}, ${auth.tenantId}, ${body.brand_id}, ${loja}, 'montando', ${body.from}::date, ${body.to}::date, ${body.objective},
                ${body.highlight ? JSON.stringify(body.highlight) : null}::jsonb, ${JSON.stringify([...new Set(body.channels)])}::jsonb, ${JSON.stringify(mix)}::jsonb,
                ${JSON.stringify(body.daily_cap ?? TETO_PADRAO)}::jsonb, ${meta ? JSON.stringify(meta) : null}::jsonb,
                ${escolha}, ${mudancas.length ? JSON.stringify(mudancas) : null}::jsonb, ${auth.userId}, ${nivel}, ${parte}, ${ajustar},
                ${direcao?.texto ?? null}, ${direcao ? JSON.stringify(direcao.itens) : null}::jsonb, ${direcao ? (direcao.guardarComo ?? direcao.modelo) : null},
                ${fonte?.source ?? null}, ${fonte?.imagem ?? null}, ${fonte?.video ?? null},
                ${fonte?.source === 'graph' && fonte.cota ? JSON.stringify({ images: fonte.cota.imagens, seconds: fonte.cota.segundos }) : null}::jsonb,
                ${custo ? custo.estimativa.toString() : null}::bigint, ${custo ? custo.teto.toString() : null}::bigint)`);
    } catch (e) {
      if ((e as { code?: string }).code === '23505') throw problema(409, 'plano-em-andamento', 'Já há um plano', 'Há um plano montando ou esperando a sua aprovação.');
      throw e;
    }
    if (direcao) {
      // O custo da leitura entra só no primeiro plano que a usa; o modelo novo, com o texto da direção.
      await custoDaLeituraNoPlano(tx, direcao.leitura, id);
      if (direcao.guardarComo) {
        await gravarModelo(tx, { tenantId: auth.tenantId!, brandId: body.brand_id, nome: direcao.guardarComo, texto: direcao.texto, userId: auth.userId }, 'save_direction_as');
      }
    }
    if (contas.length) {
      // Na fila do worker desde já (`contas-de-referencia.service.ts`): o plano não espera a leitura.
      const linhas = contas.map((username, i) => ({ id: uuidv7(), position: i + 1, username }));
      await tx.execute(sql`
        insert into liame.content_plan_reference (id, tenant_id, plan_id, position, username, status, next_attempt_at)
        select x.id, ${auth.tenantId}, ${id}, x.position, x.username, 'na_fila', ${agora.toISOString()}::timestamptz
          from jsonb_to_recordset(${JSON.stringify(linhas)}::jsonb) as x (id uuid, position smallint, username text)`);
    }
    // O detalhe da auditoria troca o `after` inteiro: as marcas do pedido vão juntas, numa chamada só.
    // A direção entra só pela contagem das direções e pela marca do modelo: o texto fica no plano, nunca na auditoria.
    const marcas = {
      ...(contas.length ? { reference_accounts: contas.length } : {}),
      ...(nivel !== 'originais' ? { ai_level: nivel } : {}),
      ...(parte !== null ? { ai_share: parte } : {}),
      ...(ajustar ? { ai_adjust_originals: true } : {}),
      ...(fonte?.source ? { ai_create_source: fonte.source, ai_create_video: fonte.video !== null } : {}),
      ...(direcao ? { direction_items: direcao.itens.length } : {}),
      ...(direcao?.guardarComo ? { direction_model_saved: true } : direcao?.modelo ? { direction_model_used: true } : {}),
    };
    if (Object.keys(marcas).length) auditDetail({ after: marcas });
    const criado = (await tx.execute<LinhaDoPlano>(sql`select ${COLUNAS} from liame.content_plan p left join liame.app_user u on u.id = p.created_by where p.id = ${id}`)).rows[0]!;
    return paraResposta(criado);
  }

  /** Os últimos planos da marca, do mais novo ao mais antigo. */
  async listar(auth: AuthContext, brandId: string, agora = new Date()): Promise<ContentPlansResponse> {
    await this.marca(brandId);
    const base = { brand_id: brandId, generated_at: agora.toISOString() };
    const ligada = await this.flags.isEnabled(FLAG_DO_PLANO_DE_CONTEUDO, this.flags.context({ tenantId: auth.tenantId, userId: auth.userId, brandId }));
    if (!ligada) return { ...base, availability: { status: 'desligado_pela_liame' }, plans: [] };
    const linhas = (
      await currentTx().execute<LinhaDoPlano>(sql`
        select ${COLUNAS} from liame.content_plan p left join liame.app_user u on u.id = p.created_by
         where p.brand_id = ${brandId} order by p.created_at desc, p.id limit 10`)
    ).rows;
    // `creation_ai` (PC16, parte 1): a gaveta "Planejar conteúdo" da Agenda mostra as contas de referência só com a função.
    // `stories_enabled` (a PC17): a gaveta deixa os Stories em 0 e desligados sem a função, como o servidor confere.
    return {
      ...base,
      availability: { status: 'disponivel' },
      plans: linhas.map(paraResposta),
      creation_ai: await this.criacao(auth, brandId),
      stories_enabled: await this.storiesLigados(auth, brandId),
      forms_and_direction: await formasLigadas(this.flags, auth, brandId),
    };
  }

  /**
   * A análise do nicho do plano (PC16): as contas de referência na ordem do pedido, cada uma com a situação, o padrão e os
   * temas dela, e o padrão e os temas das lidas, juntos, pelo código (`padrao-do-nicho.ts`, `ai/pesquisador/legendas.ts`).
   * Nula sem contas. O uso pelo Estrategista (parte 2) sai das marcas que o worker grava quando começa o calendário
   * (`used_in_plan` e `niche_accounts_used`), nunca de uma dedução da tela.
   */
  private async nichoDoPlano(id: string, situacao: string): Promise<ContentPlanNiche | null> {
    type Linha = {
      username: string;
      status: string;
      meta_code: string | null;
      followers_count: string | null;
      media_count: string | null;
      pattern: PadraoGuardado | null;
      read_at: Date | string | null;
      themes: unknown;
      themes_status: string | null;
      used_in_plan: boolean;
      niche_accounts_used: number | null;
    };
    const linhas = (
      await currentTx().execute<Linha>(sql`
        select r.username, r.status, r.meta_code, r.followers_count::text, r.media_count::text, r.pattern, r.read_at, r.themes, r.themes_status,
               r.used_in_plan, p.niche_accounts_used
          from liame.content_plan_reference r join liame.content_plan p on p.id = r.plan_id
         where r.plan_id = ${id} order by r.position limit ${CONTENT_PLAN_REFERENCE_MAX}`)
    ).rows;
    if (linhas.length === 0) return null;
    const numero = (v: string | null): number | null => (v === null ? null : Number(v));
    const lidas = linhas.filter((l) => l.status === 'lida' && l.pattern !== null && l.read_at !== null);
    const juntas = juntarPadroes(lidas.map((l) => l.pattern!));
    const ultima = lidas.reduce<number | null>((m, l) => Math.max(m ?? 0, new Date(l.read_at!).getTime()), null);
    const temasDe = (l: Linha) => (l.status === 'lida' ? temasDoBanco(l.themes) : null);
    const usadas = linhas[0]!.niche_accounts_used;
    const uso = usadas === null ? (situacao === 'montando' ? 'esperando' : 'nao_usado') : usadas > 0 ? 'usado' : 'sem_padrao';
    return {
      accounts: linhas.map((l) => ({
        username: l.username,
        status: l.status,
        meta_code: l.meta_code,
        followers_count: numero(l.followers_count),
        media_count: numero(l.media_count),
        read_at: l.read_at ? new Date(l.read_at).toISOString() : null,
        pattern: l.status === 'lida' && l.pattern ? padraoParaResposta(l.pattern) : null,
        themes: temasDe(l)?.temas.map((t) => ({ topic: t.tema, posts: t.posts })) ?? null,
        themes_status: l.status === 'lida' ? l.themes_status : null,
        used_by_strategist: l.used_in_plan,
      })),
      pattern: juntas ? padraoParaResposta(juntas) : null,
      themes: juntarTemas(lidas.map(temasDe).filter((t): t is TemasGuardados => t !== null)).map((t) => ({ topic: t.tema, accounts: t.contas, posts: t.posts })),
      source: FONTE_DO_NICHO,
      read_at: ultima === null ? null : new Date(ultima).toISOString(),
      used_by_strategist: uso === 'usado',
      strategist_status: uso,
    };
  }

  /**
   * Os itens do calendário, na ordem do dia e da hora (os tirados também, com a situação), e o hash dos que valem. A
   * decisão da pessoa (PC14) vem em cada item; o motivo da recusa, só no item tirado; o texto da pessoa não sai daqui (só
   * o `text_by_person`), e entra no hash pelo resumo.
   */
  private async itensDoPlano(id: string): Promise<{ itens: ContentPlanItem[]; hash: string }> {
    type Linha = Omit<ContentPlanItem, 'removal' | 'text_by_person' | 'ai_level' | 'ai_work' | 'ai_create' | 'product_waiting' | 'change' | 'ai_requests_used'> & {
      removal_reason: string | null;
      removal_note: string | null;
      text_sha: string | null;
      waiting_product_code: string | null;
      waiting_photo_request: string | null;
      waiting_due: string | null;
      pedidos_usados: number;
    } & LinhaDaIaNaMidia &
      LinhaDaCriacao &
      LinhaDaAlteracao;
    const linhas = (
      await currentTx().execute<Linha>(sql`
        select id, position, to_char(day, 'YYYY-MM-DD') as day, to_char(time_local, 'HH24:MI') as time, format, pillar, metric, photo_id, photo_to_produce,
               template, idea, cta, link_url, product_code, date_ref, why, trial_reel, collaborators, status, checks,
               alternatives_status, alternatives, alternatives_error, decision, removal_reason, removal_note, cover_photo_id, cover_offset_ms,
               case when person_text is null then null else encode(sha256(convert_to(person_text, 'UTF8')), 'hex') end as text_sha,
               waiting_product_code, waiting_photo_request, case when waiting_product_code is null then null else to_char(day - 1, 'YYYY-MM-DD') end as waiting_due,
               ${midiaDeIaDoItem(sql`i`)} as ai_media, ${COLUNAS_DA_IA_NA_MIDIA(sql`i`)}, ${COLUNAS_DA_CRIACAO(sql`i`)}, ${COLUNAS_DA_ALTERACAO},
               ai_media_requests as pedidos_usados
          from liame.content_plan_item i where i.plan_id = ${id} order by day, time_local, position limit 200`)
    ).rows;
    const textos = new Map<string, string>();
    const itens = linhas.map((linha): ContentPlanItem => {
      const { resto: semACriacao, ai_create } = camposDaCriacao(linha);
      const { resto: semAAlteracao, change } = camposDaAlteracao(semACriacao);
      const { resto, campos } = camposDaIaNaMidia(semAAlteracao);
      const { removal_reason, removal_note, text_sha, ai_media, waiting_product_code, waiting_photo_request, waiting_due, pedidos_usados, ...i } = resto;
      if (text_sha) textos.set(i.id, text_sha);
      return {
        ...i,
        removal: i.status === 'tirado' && (removal_reason || removal_note) ? { reason: removal_reason, note: removal_note } : null,
        text_by_person: text_sha !== null,
        // A mídia que a IA mexeu (PC15, parte 1): só no item com ela (fora do hash; o item sem ela segue sem a chave).
        ...(ai_media ? { ai_media } : {}),
        // O nível do próprio item e o trabalho da IA na foto (PC15, parte 2): só no item com eles (fora do hash).
        ...(campos.ai_level ? { ai_level: campos.ai_level } : {}),
        ...(campos.ai_work ? { ai_work: campos.ai_work } : {}),
        // A mídia criada do zero pela chave da empresa (A7, W15d): só no item que a pediu (fora do hash).
        ...(ai_create ? { ai_create } : {}),
        // O produto sem foto que ficaria na vaga (PC20; D-PC-88): só no item criado no lugar dele (fora do hash).
        ...(waiting_product_code && waiting_photo_request && waiting_due
          ? { product_waiting: { product_code: waiting_product_code, photo_request: waiting_photo_request, due: waiting_due } }
          : {}),
        // O pedido de alteração em aberto e os pedidos à IA do item (PC21): só quando há (fora do hash).
        ...(change ? { change } : {}),
        ...(Number(pedidos_usados) > 0 ? { ai_requests_used: Number(pedidos_usados) } : {}),
      };
    });
    return { itens, hash: hashDosItens(itens, textos) };
  }

  /**
   * O plano com os itens do calendário, na ordem do dia e da hora, e o hash dos que valem (a aprovação o confere). No plano
   * aprovado, o aviso do fim (PC8, parte 2): a mesma regra e as mesmas frases do aviso da Atenção (`fim-do-plano.ts`), para
   * a tela do calendário não refazer a conta; nulo fora dos 5 dias, com o próximo pedido ou com a função desligada.
   */
  async detalhe(auth: AuthContext, id: string, agora = new Date()): Promise<ContentPlanDetailResponse> {
    const tx = currentTx();
    const plano = (await tx.execute<LinhaDoPlano>(sql`select ${COLUNAS} from liame.content_plan p left join liame.app_user u on u.id = p.created_by where p.id = ${id}`)).rows[0];
    if (!plano) throw problema(404, 'nao-encontrado', 'Não encontramos', 'Plano não encontrado nesta empresa.');
    const { itens, hash } = await this.itensDoPlano(id);
    // A criação com IA vale para o plano agora (PC14): a mesma leitura da função que as rotas usam, para a tela não deduzir.
    const nicho = await this.nichoDoPlano(id, plano.status);
    const resposta: ContentPlanDetailResponse = {
      plan: paraResposta(plano),
      items: itens,
      content_hash: hash,
      creation_ai: await this.criacao(auth, plano.brand_id),
      stories_enabled: await this.storiesLigados(auth, plano.brand_id),
      // As formas 3 a 5 e a direção (PC18): a função `formas_e_direcao`, a mesma leitura do pedido.
      forms_and_direction: await formasLigadas(this.flags, auth, plano.brand_id),
      // A análise do nicho (PC16, parte 1): só no plano com contas de referência.
      ...(nicho ? { niche: nicho } : {}),
    };
    // O realizado da meta (D-PC-15): no plano aprovado ou encerrado que tem meta.
    const comMeta = plano.goal && (plano.status === 'aprovado' || plano.status === 'encerrado') ? { ...resposta, goal_progress: await this.progressoDaMeta(auth, plano, plano.goal, agora) } : resposta;
    if (plano.status !== 'aprovado') return comMeta;
    return { ...comMeta, end_notice: await this.avisoDoFim(auth, plano, agora) };
  }

  /**
   * O realizado da meta do plano do primeiro dia até ontem (ou até o fim), no fuso da loja do plano, pela conta da proposta
   * (`meta-do-plano.ts`). É o número da tela do plano e o que o bloco E do resumo do Mister leva (V74).
   */
  private async progressoDaMeta(auth: AuthContext, plano: LinhaDoPlano, meta: NonNullable<LinhaDoPlano['goal']>, agora: Date): Promise<ContentPlanGoalProgress> {
    const tx = currentTx();
    const fuso = (
      await tx.execute<{ fuso: string }>(sql`
        select coalesce((select u.timezone from liame.unit u where u.id = ${plano.unit_id}::uuid),
                        (select u.timezone from liame.unit u where u.brand_id = ${plano.brand_id} order by u.created_at, u.id limit 1),
                        'America/Sao_Paulo') as fuso`)
    ).rows[0]!.fuso;
    const hoje = diaNoFuso(agora, fuso);
    const ontem = somarDias(hoje, -1);
    const ate = plano.to_day < ontem ? plano.to_day : ontem;
    const periodo = { from: plano.from_day, to: plano.to_day };
    const alvo = { metric: meta.metric, target: Number(meta.target) };
    // Antes do primeiro dia completo não há o que ler: a conta diz por quê.
    if (ate < plano.from_day) return progressoDaMeta(alvo, periodo, { publicacoes: null, semPublicacoes: null, maisAntiga: null, serie: [], pedidos: null }, fuso, hoje);
    const pedidos = meta.metric === METRICA_DO_OBJETIVO.produto ? await pedidosDoPlano(tx, auth.tenantId!, plano.id, plano.from_day, ate, fuso, agora) : null;
    return progressoDaMeta(alvo, periodo, await dadosDaMeta(tx, plano.brand_id, plano.from_day, ate, pedidos), fuso, hoje);
  }

  /**
   * O aviso do fim do plano aprovado (a regra de `fim-do-plano.ts`, com a função conferida); nulo quando não vale. O texto é o
   * de quem lê (`campanhas.operar`: quem pede o próximo plano), como na Atenção — a tela mostra o que vem, sem escrever o
   * número de dias à mão (AG0, B4: o número fica num lugar só).
   */
  private async avisoDoFim(auth: AuthContext, plano: LinhaDoPlano, agora: Date): Promise<ContentPlanDetailResponse['end_notice']> {
    const podeCriar = auth.permissions.has('campanhas.operar');
    const doPlano = (await planosNoFimDasMarcas(currentTx(), [plano.brand_id], agora.toISOString(), podeCriar)).find((p) => p.plano === plano.id);
    if (!doPlano) return null;
    const ligada = await this.flags.isEnabled(FLAG_DO_PLANO_DE_CONTEUDO, this.flags.context({ tenantId: auth.tenantId, userId: auth.userId, brandId: plano.brand_id }));
    if (!ligada) return null;
    return { ends_on: plano.to_day, next_day: somarDias(plano.to_day, 1), title: doPlano.aviso.title, detail: doPlano.aviso.detail };
  }

  /**
   * O fim do plano para o aviso ao Mister do Regem (D-AG-19): a mesma condição do aviso do fim (aprovado, sem o próximo pedido e
   * com a função ligada), 14 dias antes, com os dois prazos — o último dia e o dia até quando decidir. Nulo quando não vale.
   */
  async fimParaOMister(auth: AuthContext, plano: { id: string; brand_id: string }, agora: Date): Promise<{ termina: string; decidir_ate: string } | null> {
    const doPlano = (await planosSemOProximo(currentTx(), [plano.brand_id], agora.toISOString(), DIAS_DO_AVISO_AO_MISTER)).find((p) => p.plano === plano.id);
    if (!doPlano) return null;
    const ligada = await this.flags.isEnabled(FLAG_DO_PLANO_DE_CONTEUDO, this.flags.context({ tenantId: auth.tenantId, userId: auth.userId, brandId: plano.brand_id }));
    return ligada ? { termina: doPlano.ate, decidir_ate: decidirAte(doPlano.ate) } : null;
  }

  /** O plano travado para mudar, com a função conferida; 404 fora da empresa. Pública: a decisão de cada item (PC14) trava igual. */
  async travado(auth: AuthContext, id: string): Promise<{ status: string; brand_id: string }> {
    const atual = (await currentTx().execute<{ status: string; brand_id: string }>(sql`select status, brand_id from liame.content_plan where id = ${id} for update`)).rows[0];
    if (!atual) throw problema(404, 'nao-encontrado', 'Não encontramos', 'Plano não encontrado nesta empresa.');
    await this.exigirLigada(auth, atual.brand_id);
    return atual;
  }

  /**
   * Aprova o calendário com um clique (D-PC-22: não publica nada nem gasta verba). A tela manda o hash do que a pessoa
   * viu (`content_hash` do detalhe): se o calendário mudou depois, volta 409 `plano-mudou`. Os itens que valem passam a
   * `aprovado`; as peças de cada semana ainda vão a Aprovações num lote com o código do app (D-PC-25, PC6).
   */
  async aprovar(auth: AuthContext, id: string, body: ApproveContentPlanRequest, agora = new Date()): Promise<ContentPlanDetailResponse> {
    const tx = currentTx();
    const atual = await this.travado(auth, id);
    if (atual.status !== 'proposto') throw problema(409, 'plano-nao-aprovavel', 'Não dá para aprovar', 'Só dá para aprovar o calendário que está esperando a sua aprovação.');
    const { itens, hash } = await this.itensDoPlano(id);
    if (!itens.some((i) => ITENS_QUE_VALEM.has(i.status))) throw problema(409, 'plano-vazio', 'Calendário vazio', 'Todos os itens foram tirados. Volte algum ou peça outro plano.');
    // O hash do calendário que a pessoa viu, não um segredo: comparar direto não vaza nada.
    // nosemgrep: ajinabraham.njsscan.crypto.timing_attack_node.node_timing_attack
    if (hash !== body.content_hash) throw problema(409, 'plano-mudou', 'O calendário mudou', 'O calendário mudou desde que você abriu. Confira de novo e aprove.');
    const quando = agora.toISOString();
    await tx.execute(sql`
      update liame.content_plan_item
         set status = 'aprovado', alternatives_status = null, alternatives = null, alternatives_error = null, alternatives_requested_at = null, updated_at = ${quando}::timestamptz
       where plan_id = ${id} and status in ('proposto', 'trocado')`);
    await tx.execute(sql`
      update liame.content_plan
         set status = 'aprovado', approved_by = ${auth.userId}, approved_at = ${quando}::timestamptz, content_hash = ${hash}, updated_at = ${quando}::timestamptz
       where id = ${id}`);
    return this.detalhe(auth, id);
  }

  /** A pessoa recusa o calendário (quer outro): o plano sai do caminho e outro pode ser pedido. */
  async recusar(auth: AuthContext, id: string, agora = new Date()): Promise<ContentPlan> {
    const tx = currentTx();
    const atual = await this.travado(auth, id);
    if (atual.status !== 'proposto') throw problema(409, 'plano-nao-recusavel', 'Não dá para recusar', 'Só dá para recusar o calendário que está esperando a sua aprovação.');
    await tx.execute(sql`update liame.content_plan set status = 'recusado', updated_at = ${agora.toISOString()}::timestamptz where id = ${id}`);
    // As peças já feitas com o calendário proposto (PC13, função `criacao_ia`) saem de Aprovações: o plano recusado não
    // vira post. As semanas e o que ainda esperava saem na mesma transação.
    await this.retirarPecas(auth, id, null, 'plano_recusado', agora);
    return paraResposta((await tx.execute<LinhaDoPlano>(sql`select ${COLUNAS} from liame.content_plan p left join liame.app_user u on u.id = p.created_by where p.id = ${id}`)).rows[0]!);
  }

  /**
   * Tira um item do calendário ou o volta (D-PC-23: tirar não tem limite e se desfaz até aprovar). Só no calendário que
   * espera a aprovação. O hash muda: quem abriu antes precisa conferir de novo para aprovar.
   * PC14, parte 1: tirar é recusar, com o motivo opcional (`recusa`: o código e o texto da pessoa, até 300 letras, guardado
   * como dado e nunca mandado a um modelo de IA), que vale com a função `criacao_ia` ligada ou não. Tirar guarda a decisão
   * de antes (`decision_before`); voltar apaga o motivo, refaz a peça e devolve só o `editado` (PC14, parte 2: o aceite
   * valia para a peça que saiu).
   */
  async mudarItem(
    auth: AuthContext,
    id: string,
    itemId: string,
    acao: 'tirar' | 'voltar',
    recusa: RemoveContentPlanItemRequest | null = null,
    agora = new Date(),
  ): Promise<ContentPlanDetailResponse> {
    const tx = currentTx();
    const atual = await this.travado(auth, id);
    if (atual.status !== 'proposto') throw problema(409, 'plano-nao-editavel', 'Não dá para mudar', 'Só dá para tirar ou voltar item no calendário que está esperando a sua aprovação.');
    const item = (await tx.execute<{ status: string }>(sql`select status from liame.content_plan_item where id = ${itemId} and plan_id = ${id} for update`)).rows[0];
    if (!item) throw problema(404, 'nao-encontrado', 'Não encontramos', 'Item não encontrado neste plano.');
    const pode = acao === 'tirar' ? item.status === 'proposto' || item.status === 'trocado' : item.status === 'tirado';
    if (!pode) {
      throw problema(409, 'item-sem-mudanca', acao === 'tirar' ? 'O item já saiu' : 'O item já está no calendário', acao === 'tirar' ? 'Este item já foi tirado do calendário.' : 'Este item já está no calendário.');
    }
    const quando = agora.toISOString();
    if (acao === 'tirar') {
      const motivo = recusa?.reason ?? null;
      const nota = recusa?.note?.trim() || null;
      await tx.execute(sql`
        update liame.content_plan_item
           set status = 'tirado', decision_before = decision, decision = null, removal_reason = ${motivo}, removal_note = ${nota}, updated_at = ${quando}::timestamptz
         where id = ${itemId} and plan_id = ${id}`);
      // Na trilha, só o código do motivo e se houve texto: o texto da pessoa fica no item, não na auditoria.
      auditDetail({ after: { item_id: itemId, status: 'tirado', removal_reason: motivo, removal_note: nota !== null } });
    } else {
      // Voltar refaz a peça (`refazerPecaDoItem`, abaixo): o aceite de antes valia para a peça que saiu, então o item volta
      // sem decisão e a pessoa aceita a peça nova (PC14, parte 2). O editado continua editado: a peça é montada de novo com
      // o texto, a mídia e a capa que a pessoa deixou no item (`person_text`, `photo_id` e `cover_*` ficam como estão).
      await tx.execute(sql`
        update liame.content_plan_item
           set status = 'proposto', decision = case when decision_before = 'editado' then 'editado' end, decision_before = null, removal_reason = null,
               removal_note = null, updated_at = ${quando}::timestamptz
         where id = ${itemId} and plan_id = ${id}`);
      auditDetail({ after: { item_id: itemId, status: 'proposto' } });
    }
    await tx.execute(sql`update liame.content_plan set updated_at = ${quando}::timestamptz where id = ${id}`);
    // A peça já feita com o calendário proposto (PC13): o item tirado tira o pedido dela de Aprovações; o item que volta
    // tem a peça refeita (o pedido de antes saiu quando ele foi tirado).
    if (acao === 'tirar') await this.retirarPecas(auth, id, itemId, 'item_tirado');
    else await this.refazerPecaDoItem(auth, id, itemId, agora);
    return this.detalhe(auth, id);
  }

  /** Cancela o plano que ainda monta ou espera a pessoa; o aprovado se encerra pelo lote (parte 3). */
  async cancelar(auth: AuthContext, id: string, agora = new Date()): Promise<ContentPlan> {
    const tx = currentTx();
    const atual = (await tx.execute<{ status: string; brand_id: string }>(sql`select status, brand_id from liame.content_plan where id = ${id} for update`)).rows[0];
    if (!atual) throw problema(404, 'nao-encontrado', 'Não encontramos', 'Plano não encontrado nesta empresa.');
    await this.exigirLigada(auth, atual.brand_id);
    if (!['montando', 'proposto'].includes(atual.status)) {
      throw problema(409, 'plano-nao-cancelavel', 'Não dá para cancelar', 'Só dá para cancelar um plano que ainda está montando ou esperando a sua aprovação.');
    }
    await tx.execute(sql`update liame.content_plan set status = 'cancelado', updated_at = ${agora.toISOString()}::timestamptz where id = ${id}`);
    // Como no recusar: as peças já feitas com o calendário proposto (PC13) saem de Aprovações.
    await this.retirarPecas(auth, id, null, 'plano_cancelado', agora);
    return paraResposta(
      (await tx.execute<LinhaDoPlano>(sql`select ${COLUNAS} from liame.content_plan p left join liame.app_user u on u.id = p.created_by where p.id = ${id}`)).rows[0]!,
    );
  }

  /**
   * "Continuar, até mais US$ 0,30" (D-PC-79; P51 v3, "O plano parou em 120% da estimativa"): a pessoa deixa a IA seguir
   * depois do teto. Sobe o teto em US$ 0,30 só se ele ainda é o que a tela mostrou (409 `teto-mudou`: o segundo toque não
   * sobe duas vezes) e se o plano parou nele (409 `nao-parou`). Só no plano vivo (esperando a aprovação ou aprovado). As
   * peças que esperavam voltam sozinhas: a condição do teto sai do `where` das filas da criação e dos ajustes.
   */
  async continuarCriacao(auth: AuthContext, id: string, body: RaiseContentPlanCostCapRequest, agora = new Date()): Promise<ContentPlanDetailResponse> {
    const tx = currentTx();
    const atual = await this.travado(auth, id);
    if (atual.status !== 'proposto' && atual.status !== 'aprovado') {
      throw problema(409, 'plano-nao-editavel', 'Não dá para continuar', 'Só dá para continuar a criação de um plano esperando a sua aprovação ou já aprovado.');
    }
    const custo = (
      await tx.execute<{ teto: string | null; gasto: string }>(sql`
        select ai_cost_cap_usd_micros::text as teto, coalesce(ai_cost_usd_micros, 0)::text as gasto from liame.content_plan where id = ${id}`)
    ).rows[0]!;
    if (custo.teto === null || BigInt(custo.teto) !== BigInt(body.cap_usd_micros)) {
      throw problema(409, 'teto-mudou', 'O teto já mudou', 'A criação deste plano já foi continuada. Confira o que está pronto.');
    }
    if (BigInt(custo.gasto) < BigInt(custo.teto)) throw problema(409, 'nao-parou', 'A criação não parou', 'A criação deste plano não parou no teto do custo.');
    const novo = BigInt(custo.teto) + MAIS_AO_CONTINUAR_USD_MICROS;
    await tx.execute(sql`update liame.content_plan set ai_cost_cap_usd_micros = ${novo.toString()}::bigint, updated_at = ${agora.toISOString()}::timestamptz where id = ${id}`);
    auditDetail({ after: { cap_before_usd_micros: Number(custo.teto), cap_usd_micros: Number(novo), spent_usd_micros: Number(custo.gasto) } });
    return this.detalhe(auth, id, agora);
  }

  /**
   * Pede ao Estrategista 3 alternativas para um item (D-PC-23): até 20 por plano, só no calendário que espera a
   * aprovação. A fila do worker monta e confere as alternativas; o detalhe mostra `alternatives_status` até ficarem prontas.
   */
  async pedirAlternativas(auth: AuthContext, id: string, itemId: string, agora = new Date()): Promise<ContentPlanDetailResponse> {
    const tx = currentTx();
    const atual = await this.travado(auth, id);
    if (atual.status !== 'proposto') throw problema(409, 'plano-nao-editavel', 'Não dá para mudar', 'Só dá para trocar item no calendário que está esperando a sua aprovação.');
    const plano = (await tx.execute<{ swaps_used: number }>(sql`select swaps_used from liame.content_plan where id = ${id}`)).rows[0]!;
    if (plano.swaps_used >= TROCAS_POR_PLANO) throw problema(409, 'trocas-esgotadas', 'As trocas acabaram', `Este plano já usou as ${TROCAS_POR_PLANO} trocas. Tire o item ou peça outro plano.`);
    const item = (
      await tx.execute<{ status: string; alternatives_status: string | null; change_to: string | null }>(sql`
        select status, alternatives_status, change_to from liame.content_plan_item where id = ${itemId} and plan_id = ${id} for update`)
    ).rows[0];
    if (!item) throw problema(404, 'nao-encontrado', 'Não encontramos', 'Item não encontrado neste plano.');
    if (item.status !== 'proposto' && item.status !== 'trocado') throw problema(409, 'item-fora', 'O item saiu', 'Volte o item ao calendário antes de trocar.');
    if (item.alternatives_status === 'pedido') throw problema(409, 'alternativas-em-andamento', 'Já estamos buscando', 'O Estrategista já está montando as alternativas deste item.');
    // A ideia nova pedida pelo "Pedir alteração" (PC21) usa as mesmas alternativas: a troca espera a escolha.
    if (item.change_to === 'estrategista') throw problema(409, 'alteracao-esperando', 'Uma ideia nova espera', 'Fique com uma das versões da ideia deste item antes de trocar.');
    const quando = agora.toISOString();
    await tx.execute(sql`
      update liame.content_plan_item
         set alternatives_status = 'pedido', alternatives = null, alternatives_error = null, alternatives_requested_at = ${quando}::timestamptz, updated_at = ${quando}::timestamptz
       where id = ${itemId} and plan_id = ${id}`);
    await tx.execute(sql`update liame.content_plan set swaps_used = swaps_used + 1, updated_at = ${quando}::timestamptz where id = ${id}`);
    return this.detalhe(auth, id);
  }

  /**
   * "Outro texto" na peça (P47; D-PC-23): o Social media escreve o texto da peça de novo, pelo caminho de sempre (a rotina
   * das peças, com o mesmo prompt e o mesmo contexto; nada muda no agente). Conta uma troca (até 20 por plano). Só a peça
   * pronta que ainda espera a aprovação (a agendada não muda por aqui) e fora do Story (sem legenda; o texto curto na imagem
   * do Story de foto não muda por aqui, ERR-320). O pedido dela sai
   * de Aprovações, o texto que a pessoa escreveu e a decisão sobre a peça de antes saem do item (a peça nova se decide de
   * novo), e a peça volta à fila da semana. Todas as recusas antes da primeira gravação (V86).
   */
  async outroTexto(auth: AuthContext, id: string, itemId: string, agora = new Date()): Promise<ContentPlanDetailResponse> {
    const tx = currentTx();
    const atual = await this.travado(auth, id);
    if (atual.status !== 'proposto' && atual.status !== 'aprovado') {
      throw problema(409, 'plano-nao-editavel', 'Não dá para mudar', 'Só dá para pedir outro texto no calendário que espera a aprovação ou no aprovado.');
    }
    const plano = (await tx.execute<{ swaps_used: number }>(sql`select swaps_used from liame.content_plan where id = ${id}`)).rows[0]!;
    const item = (
      await tx.execute<{ status: string; format: string; piece_status: string | null; action_status: string | null; change_request: string | null }>(sql`
        select i.status, i.format, i.piece_status, a.status as action_status, i.change_request
          from liame.content_plan_item i
          left join liame.social_post p on p.id = i.post_id and p.tenant_id = i.tenant_id
          left join liame.action_request a on a.id = p.action_id and a.tenant_id = p.tenant_id
         where i.id = ${itemId} and i.plan_id = ${id}
           for update of i`)
    ).rows[0];
    if (!item) throw problema(404, 'nao-encontrado', 'Não encontramos', 'Item não encontrado neste plano.');
    if (item.status === 'tirado') throw problema(409, 'item-fora', 'O item saiu', 'Volte o item ao calendário antes de pedir outro texto.');
    if (item.format === 'story') throw problema(409, 'peca-sem-texto', 'O Story não tem legenda', STORY_SEM_LEGENDA);
    // O pedido de alteração em aberto (PC21): a versão nova espera a escolha, e o texto de antes ficaria sem par.
    if (item.change_request !== null) throw problema(409, 'alteracao-esperando', 'Uma alteração espera', 'Este item tem um pedido de alteração: fique com uma das versões antes de pedir outro texto.');
    if (item.piece_status !== 'pronta' || item.action_status !== 'aguardando_aprovacao') {
      throw item.piece_status === 'pronta' && ['aprovada', 'executando', 'executada'].includes(item.action_status ?? '')
        ? problema(409, 'peca-aprovada', 'A peça já foi aprovada', 'A peça aprovada não muda por aqui: o texto fica como saiu na aprovação.')
        : problema(409, 'peca-nao-pronta', 'A peça não espera a aprovação', 'Outro texto vale para a peça pronta que ainda espera a aprovação. O texto chega com a peça.');
    }
    if (plano.swaps_used >= TROCAS_POR_PLANO) throw problema(409, 'trocas-esgotadas', 'As trocas acabaram', `Este plano já usou as ${TROCAS_POR_PLANO} trocas. Edite o texto à mão ou tire a peça.`);
    const quando = agora.toISOString();
    await tx.execute(sql`update liame.content_plan_item set person_text = null, decision = null, updated_at = ${quando}::timestamptz where id = ${itemId} and plan_id = ${id}`);
    await tx.execute(sql`update liame.content_plan set swaps_used = swaps_used + 1, updated_at = ${quando}::timestamptz where id = ${id}`);
    auditDetail({ after: { item_id: itemId, swaps_used: plano.swaps_used + 1 } });
    await this.retirarPecas(auth, id, itemId, 'outro_texto', agora);
    await this.refazerPecaDoItem(auth, id, itemId, agora);
    return this.detalhe(auth, id);
  }

  /** Troca o item pela alternativa escolhida: o dia, a hora e o formato ficam; o resto vem da alternativa (já conferida). */
  async trocar(auth: AuthContext, id: string, itemId: string, body: SwapContentPlanItemRequest, agora = new Date()): Promise<ContentPlanDetailResponse> {
    const tx = currentTx();
    const atual = await this.travado(auth, id);
    if (atual.status !== 'proposto') throw problema(409, 'plano-nao-editavel', 'Não dá para mudar', 'Só dá para trocar item no calendário que está esperando a sua aprovação.');
    const item = (await tx.execute<{ status: string; alternatives_status: string | null; alternatives: ContentPlanAlternative[] | null }>(sql`
      select status, alternatives_status, alternatives from liame.content_plan_item where id = ${itemId} and plan_id = ${id} for update`)).rows[0];
    if (!item) throw problema(404, 'nao-encontrado', 'Não encontramos', 'Item não encontrado neste plano.');
    const escolhida = item.alternatives_status === 'pronto' && (item.status === 'proposto' || item.status === 'trocado') ? item.alternatives?.[body.alternative] : undefined;
    if (!escolhida) throw problema(409, 'alternativa-indisponivel', 'Alternativa indisponível', 'Esta alternativa não está mais disponível. Abra o item de novo.');
    const quando = agora.toISOString();
    await tx.execute(sql`
      update liame.content_plan_item
         set pillar = ${escolhida.pillar}, metric = ${escolhida.metric}, photo_id = ${escolhida.photo_id}, photo_to_produce = ${escolhida.photo_to_produce ? JSON.stringify(escolhida.photo_to_produce) : null}::jsonb,
             template = ${modeloDoItemNoBanco(sql`format`, sql`${escolhida.photo_id}::uuid`)},
             idea = ${escolhida.idea}, cta = ${escolhida.cta}, product_code = ${escolhida.product_code}, date_ref = ${escolhida.date_ref}, why = ${escolhida.why},
             trial_reel = ${escolhida.trial_reel}, checks = ${JSON.stringify(escolhida.checks)}::jsonb, status = 'trocado',
             alternatives_status = null, alternatives = null, alternatives_error = null, alternatives_requested_at = null,
             -- O pedido de alteração que trouxe a ideia (PC21) se resolve com a troca.
             change_request = null, change_to = null, change_previous_text = null,
             decision = null, person_text = null, cover_photo_id = null, cover_offset_ms = null, updated_at = ${quando}::timestamptz,
             -- A criação que o plano pediu para o item de antes deixa de entrar sozinha (PC20): o que chegar espera a pessoa.
             -- A que ainda não começou sai da fila, sem gasto, como na volta ao produto: ela levava a cena do item de antes, e
             -- sem a marca do plano escaparia do teto do custo (D-PC-79; a fila só segura no teto a do plano — ERR-331). Os
             -- lados direitos leem a linha de antes do update (o ai_create_by ainda é o do plano).
             ai_create_status = case when ai_create_by = 'plano' and ai_create_status = 'na_fila' then 'deixada' else ai_create_status end,
             ai_create_next_at = case when ai_create_by = 'plano' and ai_create_status = 'na_fila' then null else ai_create_next_at end,
             ai_create_media_id = case when ai_create_by = 'plano' and ai_create_status = 'na_fila' then null else ai_create_media_id end,
             ai_create_by = null,
             -- O produto que o item de antes esperava (D-PC-88) não vale para a alternativa escolhida.
             waiting_product_code = null, waiting_photo_request = null
       where id = ${itemId} and plan_id = ${id}`);
    await tx.execute(sql`update liame.content_plan set updated_at = ${quando}::timestamptz where id = ${id}`);
    // A peça já feita com o item de antes (PC13): o pedido dela sai de Aprovações e a peça se refaz com o item novo; as
    // outras peças ficam como estão.
    await this.retirarPecas(auth, id, itemId, 'item_trocado');
    await this.refazerPecaDoItem(auth, id, itemId, agora);
    return this.detalhe(auth, id);
  }

  // ---------------------------------------------------------------- PC13: o plano completo

  /**
   * Retira de Aprovações os pedidos que ainda esperam das peças do plano (ou de um item dele): o Social media tira o
   * pedido que ele mesmo fez (`retirarPeloFuncionario`), com o motivo em código; a reserva volta, nada é executado. Só com
   * a função `criacao_ia` há peça com o calendário proposto: sem ela, a consulta não acha pedido. Devolve quantos saíram.
   * O plano inteiro (recusado ou cancelado, `itemId` nulo) também encerra as semanas dele na mesma transação, com o
   * motivo: a peça que ainda esperava sai (`fora`) e nenhuma semana fica `preparando` nem `pronta`. O post de cada pedido
   * retirado não sai mais: os canais dele deixam de esperar (`cancelarCanaisDosPosts`, ERR-278).
   */
  async retirarPecas(auth: AuthContext, planId: string, itemId: string | null, motivo: string, agora = new Date()): Promise<number> {
    const quando = agora.toISOString();
    if (!itemId) {
      await currentTx().execute(sql`
        update liame.content_plan_item
           set piece_status = 'fora', piece_reason = ${motivo}, piece_next_at = null, piece_done_at = ${quando}::timestamptz, updated_at = ${quando}::timestamptz
         where plan_id = ${planId} and tenant_id = ${auth.tenantId} and piece_status in ('esperando', 'esperando_foto')`);
      await currentTx().execute(sql`
        update liame.content_plan_week set status = 'descartada', reason = ${motivo}, next_attempt_at = null, finished_at = ${quando}::timestamptz, updated_at = ${quando}::timestamptz
         where plan_id = ${planId} and tenant_id = ${auth.tenantId} and status <> 'descartada'`);
    }
    const r = await currentTx().execute<{ id: string; post_id: string }>(sql`
      select a.id, p.id as post_id from liame.content_plan_item i
        join liame.social_post p on p.id = i.post_id and p.tenant_id = i.tenant_id
        join liame.action_request a on a.id = p.action_id and a.tenant_id = p.tenant_id
       where i.plan_id = ${planId} ${itemId ? sql`and i.id = ${itemId}` : sql``} and a.status = 'aguardando_aprovacao'
       order by a.id`);
    const retirados: string[] = [];
    for (const l of r.rows) {
      if (await this.actions.retirarPeloFuncionario({ tenantId: auth.tenantId!, agentKey: SOCIAL.key, agentLabel: SOCIAL.name }, l.id, motivo)) retirados.push(l.post_id);
    }
    await this.cancelarCanaisDosPosts(auth, retirados, quando);
    return retirados.length;
  }

  /**
   * O post da peça cujo pedido saiu de Aprovações pelo plano (retirado, ou o aprovado cancelado pela edição) não sai mais:
   * os canais que ainda esperavam passam a `cancelado`, como o "Tirar da Agenda" do pacote (`PostsService.tirar`). Sem
   * isso, o canal ficava `aguardando` com o pedido cancelado, e o post seguia contando como uso da foto (a R4) e da hora (a
   * R2) no ajuste, na edição e no próximo plano: o item editado não voltava à hora de antes (ERR-278). Numa instrução só.
   */
  async cancelarCanaisDosPosts(auth: AuthContext, postIds: readonly string[], quando: string): Promise<void> {
    if (!postIds.length) return;
    await currentTx().execute(sql`
      update liame.social_post_channel set status = 'cancelado', removed_at = ${quando}::timestamptz, updated_at = now()
       where tenant_id = ${auth.tenantId} and post_id in ${postIds} and status = 'aguardando'`);
  }

  /**
   * A peça do item volta a ser feita (PC13; D-PC-74: só o item que muda): o item trocado, o que voltou ao calendário ou o
   * que o ajuste da semana mudou. A peça volta a `esperando`, sem o post de antes (o pedido dele já saiu de Aprovações), o
   * vídeo montado do conteúdo de antes deixa de ser do item (o vídeo pronto continua em Fotos) e a vez da semana volta a
   * preparar. O item sem peça (a semana ainda não abriu) fica como está. Devolve se refez.
   */
  async refazerPecaDoItem(auth: AuthContext, planId: string, itemId: string, agora: Date): Promise<boolean> {
    const tx = currentTx();
    const quando = agora.toISOString();
    const r = await tx.execute<{ day: string }>(sql`
      update liame.content_plan_item
         set piece_status = 'esperando', piece_reason = null, piece_notes = null, piece_attempts = 0, piece_next_at = ${quando}::timestamptz,
             piece_done_at = null, post_id = null, piece_rules_version = null, piece_approved_at = null, piece_checked_at = null, piece_check_failed = null,
             piece_cards = null, updated_at = ${quando}::timestamptz
       where id = ${itemId} and plan_id = ${planId} and piece_status is not null
      returning to_char(day, 'YYYY-MM-DD') as day`);
    const item = r.rows[0];
    if (!item) return false;
    await tx.execute(sql`update liame.video_montage set plan_item_id = null, updated_at = ${quando}::timestamptz where plan_item_id = ${itemId} and tenant_id = ${auth.tenantId}`);
    await tx.execute(sql`
      update liame.content_plan_week
         set status = 'preparando', reason = null, attempts = 0, finished_at = null, updated_at = ${quando}::timestamptz,
             next_attempt_at = case when status = 'pronta' then ${quando}::timestamptz else least(coalesce(next_attempt_at, ${quando}::timestamptz), ${quando}::timestamptz) end
       where plan_id = ${planId} and week_start = ${segundaDaSemana(item.day)}::date and status in ('pronta', 'preparando')`);
    return true;
  }

  /**
   * "Aprovar e agendar N itens" (PC13; D-PC-76, §18.7): com a função `criacao_ia`, uma aprovação só, com a chave de acesso
   * ou o código do app, agenda as peças prontas do plano e, no calendário que ainda espera, aprova o calendário (como o
   * um clique de hoje: os itens que valem passam a `aprovado`). Amarrada ao que a pessoa viu: cada item vem com o
   * `plan_hash` do pedido da peça, conferido numa transação; o que mudou volta 409 `itens-recusados`, com o motivo de cada
   * item no caminho dele, e nada é agendado. O item que espera material ou alteração fica de fora e se aprova depois, pela
   * mesma rota. A repetição com os mesmos itens não agenda de novo (nem pede o código: nada muda). Desde a PC14, só o item
   * aceito ou editado (`decision`) entra: o sem decisão volta no 409 com `MOTIVO_SEM_DECISAO`.
   */
  async aprovarEAgendar(auth: AuthContext, id: string, body: ApproveAndScheduleContentPlanRequest, agora = new Date()): Promise<ApproveAndScheduleContentPlanResponse> {
    const tx = currentTx();
    const atual = await this.travado(auth, id);
    if (!(await this.criacao(auth, atual.brand_id))) {
      throw problema(409, 'funcao-desligada', 'Função desligada', 'A aprovação única do plano ainda não está ligada para esta empresa.');
    }
    if (atual.status !== 'proposto' && atual.status !== 'aprovado') {
      throw problema(409, 'plano-nao-aprovavel', 'Não dá para aprovar', 'Só dá para aprovar e agendar o calendário que espera a sua aprovação, ou o já aprovado.');
    }
    const ids = body.items.map((i) => i.item_id);
    if (new Set(ids).size !== ids.length) throw problema(400, 'lote-repetido', 'Item repetido', 'Cada item entra uma vez só.');
    type LinhaDoItem = {
      id: string;
      status: string;
      piece_status: string | null;
      piece_rules_version: number | null;
      piece_approved_at: Date | string | null;
      action_id: string | null;
      action_status: string | null;
      plan_hash: string | null;
      decision: string | null;
    };
    const linhas = (
      await tx.execute<LinhaDoItem>(sql`
        select i.id, i.status, i.piece_status, i.piece_rules_version, i.piece_approved_at, a.id as action_id, a.status as action_status, a.plan_hash, i.decision
          from liame.content_plan_item i
          left join liame.social_post p on p.id = i.post_id and p.tenant_id = i.tenant_id
          left join liame.action_request a on a.id = p.action_id and a.tenant_id = p.tenant_id
         where i.plan_id = ${id} and i.id in ${ids}
         order by i.id
           for update of i`)
    ).rows;
    const porId = new Map(linhas.map((l) => [l.id, l]));
    const erros: FieldError[] = [];
    const novos: Array<{ id: string; plan_hash: string; path: string; item: string }> = [];
    const jaAgendados: string[] = [];
    body.items.forEach((pedido, i) => {
      const path = `items.${i}`;
      const l = porId.get(pedido.item_id);
      const agendado = ['aprovada', 'executando', 'executada'];
      let motivo: string | null = null;
      if (!l) motivo = 'item não encontrado neste plano';
      else if (l.status === 'tirado') motivo = 'o item saiu do calendário';
      else if (l.piece_status === null || l.piece_status === 'esperando' || l.piece_status === 'esperando_foto') motivo = 'a peça ainda espera o material ou está sendo feita: aprove depois';
      else if (l.piece_status !== 'pronta' || !l.action_id) motivo = 'a peça não ficou pronta';
      // O hash do pedido que a pessoa viu, não um segredo: comparar direto não vaza nada.
      // nosemgrep: ajinabraham.njsscan.crypto.timing_attack_node.node_timing_attack
      else if (l.plan_hash !== pedido.plan_hash) motivo = 'a peça mudou depois que você abriu: confira de novo';
      else if (l.action_status !== 'aguardando_aprovacao') {
        if (l.piece_approved_at !== null && agendado.includes(l.action_status ?? '')) jaAgendados.push(l.id);
        else motivo = 'não espera mais aprovação';
      } else if (l.piece_rules_version !== null && Number(l.piece_rules_version) !== REGRAS_DE_TEXTO_VERSAO) motivo = 'as regras de texto mudaram depois da peça: ela precisa ser feita de novo';
      // PC14: só o item aceito ou editado entra (o sem decisão volta com o motivo; o recusado é o tirado, acima).
      else if (l.decision !== 'aceito' && l.decision !== 'editado') motivo = MOTIVO_SEM_DECISAO;
      else novos.push({ id: l.action_id, plan_hash: pedido.plan_hash, path, item: l.id });
      if (motivo) erros.push({ path, message: motivo });
    });
    // Os pedidos (espera a aprovação, o hash, quem basta) e a confirmação: o mesmo serviço do lote, tudo antes do código.
    await this.actions.aprovarPecasDoPlano(auth, novos, body, erros);

    const quando = agora.toISOString();
    const aprovouOCalendario = atual.status === 'proposto';
    if (aprovouOCalendario) {
      const { itens, hash } = await this.itensDoPlano(id);
      if (!itens.some((i) => ITENS_QUE_VALEM.has(i.status))) throw problema(409, 'plano-vazio', 'Calendário vazio', 'Todos os itens foram tirados. Volte algum ou peça outro plano.');
      await tx.execute(sql`
        update liame.content_plan_item
           set status = 'aprovado', alternatives_status = null, alternatives = null, alternatives_error = null, alternatives_requested_at = null, updated_at = ${quando}::timestamptz
         where plan_id = ${id} and status in ('proposto', 'trocado')`);
      await tx.execute(sql`
        update liame.content_plan
           set status = 'aprovado', approved_by = ${auth.userId}, approved_at = ${quando}::timestamptz, content_hash = ${hash}, updated_at = ${quando}::timestamptz
         where id = ${id}`);
    }
    const agendados = novos.map((n) => n.item);
    if (agendados.length) {
      await tx.execute(sql`update liame.content_plan_item set piece_approved_at = ${quando}::timestamptz, updated_at = ${quando}::timestamptz where plan_id = ${id} and id in ${agendados}`);
    }
    // Uma linha na trilha (a da rota): a contagem e os ids, nunca o texto das peças.
    auditDetail({ after: { agendados: agendados.length, itens: agendados, ja_agendados: jaAgendados.length, calendario_aprovado: aprovouOCalendario } });
    return { plan_id: id, plan_status: 'aprovado', scheduled: agendados, already_scheduled: jaAgendados, left_out: await this.deFora(id, agora) };
  }

  /**
   * O que ficou de fora do plano depois do "Aprovar e agendar" (o "Ainda esperam" do P51), contado por motivo, só nos itens
   * cuja hora ainda não passou: a peça esperando o material, sendo feita (ou a semana sem abrir), pronta e não enviada
   * nesta aprovação, que não ficou pronta, e o item tirado. Uma consulta, com os filtros no `select`.
   */
  private async deFora(id: string, agora: Date): Promise<ApproveAndScheduleContentPlanResponse['left_out']> {
    const r = await currentTx().execute<ApproveAndScheduleContentPlanResponse['left_out']>(sql`
      select count(*) filter (where i.status <> 'tirado' and i.piece_status = 'esperando_foto')::int as waiting_material,
             count(*) filter (where i.status <> 'tirado' and (i.piece_status is null or i.piece_status = 'esperando'))::int as in_production,
             count(*) filter (where i.status <> 'tirado' and i.piece_status = 'pronta' and i.piece_approved_at is null and a.status = 'aguardando_aprovacao')::int as ready_not_sent,
             count(*) filter (where i.status <> 'tirado' and i.piece_status in ('barrada', 'fora', 'falhou'))::int as not_ready,
             count(*) filter (where i.status = 'tirado')::int as removed
        from liame.content_plan_item i
        join liame.content_plan p on p.id = i.plan_id
        left join liame.social_post sp on sp.id = i.post_id and sp.tenant_id = i.tenant_id
        left join liame.action_request a on a.id = sp.action_id and a.tenant_id = sp.tenant_id
       where i.plan_id = ${id} and ((i.day + i.time_local)::timestamp at time zone ${FUSO_DO_PLANO}) > ${agora.toISOString()}::timestamptz`);
    return r.rows[0]!;
  }

  // ---------------------------------------------------------------- PC6, parte 1: as peças da semana

  /**
   * As peças do plano por semana (D-PC-25), de segunda a domingo no fuso da loja: a situação da vez de cada semana, quando
   * o lote abre e quando chegou, e cada item aprovado com a peça (a situação, o porquê, o prazo da "Foto a produzir", o
   * post e o pedido em Aprovações com o hash do plano, que vai no lote). Com `semana` (uma segunda-feira do plano), só ela.
   */
  async pecas(auth: AuthContext, id: string, semana?: string, agora = new Date()): Promise<ContentPlanPiecesResponse> {
    const tx = currentTx();
    const plano = (
      await tx.execute<{ status: string; brand_id: string; from_day: string; to_day: string; approved_at: Date | string | null; fuso: string }>(sql`
        select p.status, p.brand_id, to_char(p.from_day, 'YYYY-MM-DD') as from_day, to_char(p.to_day, 'YYYY-MM-DD') as to_day, p.approved_at,
               coalesce((select u.timezone from liame.unit u where u.id = p.unit_id),
                        (select u.timezone from liame.unit u where u.brand_id = p.brand_id order by u.created_at, u.id limit 1),
                        'America/Sao_Paulo') as fuso
          from liame.content_plan p where p.id = ${id}`)
    ).rows[0];
    if (!plano) throw problema(404, 'nao-encontrado', 'Não encontramos', 'Plano não encontrado nesta empresa.');
    const todas = semanasDoPlano(plano.from_day, plano.to_day);
    if (semana !== undefined && !todas.includes(semana)) throw problema(404, 'semana-fora-do-plano', 'Semana fora do plano', 'Escolha a segunda-feira de uma semana do plano.');
    const semanas = semana === undefined ? todas : [semana];
    const vezes = new Map(
      (
        await tx.execute<{ week_start: string; status: string; first_week: boolean; ready_at: Date | string | null }>(sql`
          select to_char(week_start, 'YYYY-MM-DD') as week_start, status, first_week, ready_at from liame.content_plan_week where plan_id = ${id}`)
      ).rows.map((w) => [w.week_start, w]),
    );
    type LinhaDaPeca = {
      item_id: string;
      day: string;
      time: string;
      format: string;
      idea: string;
      piece_status: SituacaoDaPeca | null;
      piece_reason: string | null;
      piece_notes: string[] | null;
      piece_next_at: Date | string | null;
      produced_photo_id: string | null;
      media_kind: string | null;
      post_id: string | null;
      post_media: string | null;
      post_format: string | null;
      post_photo_id: string | null;
      post_ia: boolean | null;
      post_ia_criada: boolean | null;
      publish_at: Date | string | null;
      request_id: string | null;
      request_status: string | null;
      plan_hash: string | null;
      piece_approved_at: Date | string | null;
      piece_checked_at: Date | string | null;
      piece_check_failed: string[] | null;
      piece_cards: string[] | null;
      product_code: string | null;
    };
    // Com a função `criacao_ia` (PC13), as peças nascem com o calendário proposto: os itens que estão nele (proposto ou
    // trocado) entram; sem ela, só os do calendário aprovado, como sempre.
    const doProposto = plano.status === 'proposto' && (await this.criacao(auth, plano.brand_id));
    const noLote = doProposto ? sql`i.status in ('proposto', 'trocado')` : sql`i.status = 'aprovado'`;
    // A mídia do item conta só pronta e não apagada: sem ela (ou sem servir ao formato), o item espera a foto a produzir.
    const linhas = (
      await tx.execute<LinhaDaPeca>(sql`
        select i.id as item_id, to_char(i.day, 'YYYY-MM-DD') as day, to_char(i.time_local, 'HH24:MI') as time, i.format, i.idea,
               i.piece_status, i.piece_reason, i.piece_notes, i.piece_next_at, i.produced_photo_id,
               (select f.kind from liame.brand_photo f where f.id = i.photo_id and f.status = 'pronta' and f.removed_at is null) as media_kind,
               p.id as post_id, p.media as post_media, p.format as post_format, p.photo_id as post_photo_id, p.publish_at,
               case when p.id is null then false else ${postComMidiaDeIa(sql`p`)} end as post_ia,
               case when p.id is null then false else ${postComMidiaCriada(sql`p`)} end as post_ia_criada,
               a.id as request_id, a.status as request_status, a.plan_hash, i.piece_approved_at, i.piece_checked_at, i.piece_check_failed, i.product_code, i.piece_cards
          from liame.content_plan_item i
          left join liame.social_post p on p.id = i.post_id
          left join liame.action_request a on a.id = p.action_id
         where i.plan_id = ${id} and ${noLote}
         order by i.day, i.time_local, i.position, i.id
         limit 200`)
    ).rows;
    const aprovadoEm = plano.approved_at ? new Date(plano.approved_at) : null;
    const instante = (x: Date | string | null): string | null => (x ? new Date(x).toISOString() : null);
    // O produto da falha "fora de venda" da conferência antes de publicar (PC14): o código e o nome pelas vendas, numa consulta.
    const foraDeVenda = (l: LinhaDaPeca): l is LinhaDaPeca & { product_code: string } => l.product_code !== null && (l.piece_check_failed ?? []).includes('produto_fora_de_venda');
    const nomes = await nomesDosProdutosNoBanco(tx, plano.brand_id, linhas.filter(foraDeVenda).map((l) => l.product_code), agora);
    // A R8: o Reels com foto tem mídia quando a montagem é possível (a mesma regra da peça e de "A produzir").
    const montagem = await this.montagemLigada(auth, plano.brand_id);
    const semanasDaResposta: ContentPlanWeek[] = semanas.map((s) => {
      const vez = vezes.get(s);
      const abertura = aprovadoEm ? aberturaDoLote(s, aprovadoEm, plano.fuso) : null;
      const primeira = vez?.first_week ?? abertura?.primeira ?? false;
      const fim = somarDias(s, 6);
      const pecas: ContentPlanPiece[] = linhas
        .filter((l) => l.day >= s && l.day <= fim)
        .map((l) => {
          const acabou = l.piece_status !== null && PECA_ACABOU.includes(l.piece_status);
          const temMidia = midiaServe(l.format, l.media_kind, montagem) || l.produced_photo_id !== null;
          const prazo =
            l.piece_status === 'esperando_foto'
              ? instante(l.piece_next_at)
              : !acabou && !temMidia && (aprovadoEm || vez)
                ? prazoDaFotoDaPeca(l.day, s, primeira, plano.fuso).toISOString()
                : null;
          return {
            item_id: l.item_id,
            day: l.day,
            time: l.time,
            format: l.format,
            idea: l.idea,
            status: l.piece_status ?? 'no_plano',
            reason: l.piece_reason,
            notes: l.piece_notes ?? [],
            photo_due_at: prazo,
            produced_photo_id: l.produced_photo_id,
            post: l.post_id
              ? {
                  id: l.post_id,
                  media: l.post_media ?? 'foto',
                  format: l.post_format ?? 'post',
                  photo_id: l.post_photo_id,
                  publish_at: instante(l.publish_at) ?? '',
                  // A mídia que a IA mexeu (PC15, parte 1): a regra da publicação; sem ela, sem a chave.
                  ...(l.post_ia ? { ai_media: l.post_ia_criada ? MIDIA_CRIADA : MIDIA_AJUSTADA } : {}),
                }
              : null,
            request: l.request_id ? { id: l.request_id, status: l.request_status ?? 'desconhecida', plan_hash: l.plan_hash } : null,
            scheduled_at: instante(l.piece_approved_at),
            pre_publish_check: l.piece_checked_at
              ? {
                  checked_at: instante(l.piece_checked_at)!,
                  failed: l.piece_check_failed ?? [],
                  product: foraDeVenda(l) ? { code: l.product_code, name: nomes.get(l.product_code) ?? null } : null,
                }
              : null,
            // Os textos dos cartões do carrossel criado (PC20, parte 3), só com o post da peça; sem eles, sem a chave.
            ...(l.post_id && l.piece_cards?.length ? { cards: l.piece_cards } : {}),
          };
        });
      return {
        start: s,
        end: fim,
        status: vez?.status ?? 'a_abrir',
        first: primeira,
        opens_at: abertura ? abertura.abre.toISOString() : null,
        arrived_at: instante(vez?.ready_at ?? null),
        pieces: pecas,
      };
    });
    return { plan_id: id, plan_status: plano.status, weeks: semanasDaResposta, generated_at: agora.toISOString() };
  }

  /**
   * A foto de Fotos que chegou para a "Foto a produzir" de um item do calendário aprovado (D-PC-24), pelo calendário e
   * pela página das peças. A ligação é a mesma de "A produzir", em Fotos (`ligarFoto`). Devolve as peças da semana do item.
   */
  async marcarFoto(auth: AuthContext, id: string, itemId: string, body: MarkContentPlanItemPhotoRequest, agora = new Date()): Promise<ContentPlanPiecesResponse> {
    const { semana } = await this.ligarFoto(auth, id, itemId, body.photo_id, agora);
    return this.pecas(auth, id, semana, agora);
  }

  /**
   * Liga a foto (no Reels, o vídeo) de Fotos à "Foto a produzir" de um item do calendário aprovado: a peça da semana
   * passa a ter a mídia (D-PC-24; e o pedido de "A produzir" de Fotos, D-PC-39, PC3 parte 2). Os dois caminhos, o do
   * calendário (`POST /v1/content/plans/{id}/items/{itemId}/photo`) e o de Fotos (`POST /v1/brand-photos/to-produce/{id}/photo`),
   * passam por aqui, com as mesmas regras:
   *   - o calendário aprovado (`plano-nao-aprovado`), o item nele (`item-fora`), sem a mídia de Fotos (`item-com-foto`), a
   *     peça ainda não feita (`peca-ja-feita`: a peça montada com outra foto depois do prazo fica como está; o post não troca
   *     de foto depois de feito, e o código das peças nunca refaz uma peça pronta), a hora do item ainda por vir
   *     (`pedido-vencido`) e sem outra foto já ligada (`pedido-atendido`);
   *   - a foto pronta da mesma marca (`foto-fora-da-marca`), que serve ao formato (`foto-nao-serve`), que já passou pela
   *     conferência da entrada (`foto-conferindo`: a foto que acabou de entrar ainda não sabe se tem uma quase igual; a
   *     conferência leva segundos) e que a R4 deixa usar no dia do item, ela e a quase igual dela (`foto-descansando`, com o
   *     dia e a foto que a prendem). A foto com aviso de qualidade ou que foi mal PODE ser ligada: o plano não a escolhe
   *     sozinho, a pessoa pode (D-PC-37).
   * Ligar de novo a mesma foto, com a peça ainda por fazer, devolve o mesmo, sem gravar. Na peça que esperava a foto, ela
   * volta para a fila da semana na hora e entra no lote depois, sozinha (D-PC-25). O calendário aprovado não muda: a foto
   * fica à parte (`produced_photo_id`), fora do hash da aprovação.
   */
  async ligarFoto(auth: AuthContext, id: string, itemId: string, photoId: string, agora = new Date()): Promise<{ semana: string; jaLigada: boolean; brandId: string }> {
    const tx = currentTx();
    const atual = await this.travado(auth, id);
    // Com a função `criacao_ia` (PC13), as peças nascem com o calendário proposto, e a foto que chega entra nelas também.
    const doProposto = atual.status === 'proposto' && (await this.criacao(auth, atual.brand_id));
    if (atual.status !== 'aprovado' && !doProposto) throw problema(409, 'plano-nao-aprovado', 'O calendário não está aprovado', 'A foto entra nas peças do calendário aprovado.');
    const item = (
      await tx.execute<{
        day: string;
        time: string;
        format: string;
        status: string;
        piece_status: SituacaoDaPeca | null;
        media_kind: string | null;
        produced_photo_id: string | null;
        produced_kind: string | null;
        tenant_id: string;
        fuso: string;
      }>(sql`
        select to_char(i.day, 'YYYY-MM-DD') as day, to_char(i.time_local, 'HH24:MI') as time, i.format, i.status, i.piece_status, i.produced_photo_id, i.tenant_id,
               (select f.kind from liame.brand_photo f where f.id = i.photo_id and f.status = 'pronta' and f.removed_at is null) as media_kind,
               (select f.kind from liame.brand_photo f where f.id = i.produced_photo_id and f.status = 'pronta' and f.removed_at is null) as produced_kind,
               coalesce((select u.timezone from liame.unit u where u.id = p.unit_id),
                        (select u.timezone from liame.unit u where u.brand_id = p.brand_id order by u.created_at, u.id limit 1),
                        'America/Sao_Paulo') as fuso
          from liame.content_plan_item i join liame.content_plan p on p.id = i.plan_id
         where i.id = ${itemId} and i.plan_id = ${id} for update of i`)
    ).rows[0];
    if (!item) throw problema(404, 'nao-encontrado', 'Não encontramos', 'Item não encontrado neste plano.');
    const noCalendario = item.status === 'aprovado' || (doProposto && (item.status === 'proposto' || item.status === 'trocado'));
    if (!noCalendario) throw problema(409, 'item-fora', 'O item saiu', 'Este item não está no calendário aprovado.');
    // A R8: com a montagem possível, a foto serve ao Reels (a peça monta o vídeo com ela e as do mesmo produto).
    const montagem = await this.montagemLigada(auth, atual.brand_id);
    if (midiaServe(item.format, item.media_kind, montagem)) throw problema(409, 'item-com-foto', 'O item já tem a foto', 'Este item já tem a foto de Fotos escolhida no calendário.');
    const semana = segundaDaSemana(item.day);
    const acabou = item.piece_status !== null && PECA_ACABOU.includes(item.piece_status);
    const ligada = midiaServe(item.format, item.produced_kind, montagem) ? item.produced_photo_id : null;
    // De novo, a mesma foto, com a peça ainda por fazer: devolve o mesmo (o pedido que se repete, o clique duplo).
    if (!acabou && ligada === photoId) {
      auditDetail({ after: { item_id: itemId, plan_id: id, photo_id: photoId, ja_ligada: true } });
      return { semana, jaLigada: true, brandId: atual.brand_id };
    }
    if (acabou) throw problema(409, 'peca-ja-feita', 'A peça já foi feita', 'A peça deste item já foi preparada (ou o item saiu do lote): a foto não muda mais nada.');
    if (ligada) throw problema(409, 'pedido-atendido', 'Já tem a foto', 'Este item já tem outra foto de Fotos ligada. Abra o calendário para ver qual.');
    if (instanteLocal(item.day, item.time, item.fuso).getTime() <= agora.getTime()) {
      throw problema(409, 'pedido-vencido', 'A hora do item passou', 'A hora deste item já passou: a foto não entra mais nele.');
    }
    const foto = (
      await tx.execute<{ id: string; kind: string; status: string | null; priority: number | null; attempts: number | null; updated_at: Date | string | null }>(sql`
        select f.id, f.kind, a.status, a.priority, a.attempts, a.updated_at
          from liame.brand_photo f left join liame.brand_photo_analysis a on a.photo_id = f.id
         where f.id = ${photoId} and f.brand_id = ${atual.brand_id} and f.status = 'pronta' and f.removed_at is null`)
    ).rows[0];
    if (!foto) throw new AppProblem(422, 'foto-fora-da-marca', 'Foto não encontrada', 'A foto não está nas Fotos desta marca (ou ainda não terminou de chegar).', {}, [{ path: 'photo_id', message: 'Foto não encontrada nas Fotos desta marca.' }]);
    if (!midiaServe(item.format, foto.kind, montagem)) {
      const frase = item.format === 'reels' ? 'O Reels precisa de um vídeo de Fotos.' : 'Este item precisa de uma foto, não de um vídeo.';
      throw new AppProblem(422, 'foto-nao-serve', 'A mídia não serve ao item', frase, {}, [{ path: 'photo_id', message: frase }]);
    }
    // A foto que acabou de entrar (a vez da frente, na primeira tentativa) ainda não sabe se tem uma quase igual que descansa;
    // com prazo (`MINUTOS_CONFERINDO`): a rotina da análise parada não prende a ligação para sempre.
    if (aindaConferindo({ status: foto.status, priority: foto.priority, attempts: foto.attempts, updatedAt: foto.updated_at }, agora)) {
      throw problema(409, 'foto-conferindo', 'A foto ainda está sendo conferida', 'A foto acabou de entrar e ainda está sendo conferida (a luz, a nitidez e se há uma quase igual). Tente de novo em alguns segundos.');
    }
    const presa = await usoQuePrendeAFoto(tx, { tenantId: item.tenant_id, brandId: atual.brand_id, planId: id, itemId, dia: item.day, fuso: item.fuso }, foto.id);
    if (presa) {
      const quem = presa.foto === foto.id ? 'Esta foto' : 'Uma foto quase igual a esta';
      // O post do Instagram de onde a foto foi trazida é o primeiro uso dela (PC3, parte 3; D-PC-38).
      const onde =
        presa.onde === 'post'
          ? presa.dia > diaNoFuso(agora, item.fuso)
            ? `vai sair em ${ddmm(presa.dia)}`
            : `saiu em ${ddmm(presa.dia)}`
          : presa.onde === 'origem'
            ? `saiu no Instagram em ${ddmm(presa.dia)} (o post de onde ela foi trazida)`
            : `está no calendário em ${ddmm(presa.dia)}`;
      const frase = `${quem} ${onde}, e o item é de ${ddmm(item.day)}: a mesma foto não volta em menos de 21 dias (R4). Escolha outra ou envie uma nova.`;
      throw new AppProblem(409, 'foto-descansando', 'A foto descansa pela regra dos 21 dias', frase, {}, [{ path: 'photo_id', message: frase }]);
    }
    const quando = agora.toISOString();
    await tx.execute(sql`
      update liame.content_plan_item
         set produced_photo_id = ${foto.id}, produced_at = ${quando}::timestamptz,
             piece_status = case when piece_status = 'esperando_foto' then 'esperando' else piece_status end,
             piece_reason = case when piece_status = 'esperando_foto' then null else piece_reason end,
             piece_next_at = case when piece_status in ('esperando', 'esperando_foto') then ${quando}::timestamptz else piece_next_at end,
             updated_at = ${quando}::timestamptz
       where id = ${itemId} and plan_id = ${id}`);
    // A semana que prepara olha de novo na hora: a peça que esperava a foto entra no lote depois, sozinha.
    await tx.execute(sql`
      update liame.content_plan_week set next_attempt_at = ${quando}::timestamptz, updated_at = ${quando}::timestamptz
       where plan_id = ${id} and week_start = ${semana}::date and status = 'preparando'`);
    auditDetail({ after: { item_id: itemId, plan_id: id, photo_id: foto.id } });
    return { semana, jaLigada: false, brandId: atual.brand_id };
  }
}

/** "04/12" de "2026-12-04". */
const ddmm = (dia: string): string => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
