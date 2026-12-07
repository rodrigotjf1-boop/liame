import type {
  ActionComment,
  ActionMessage,
  ActionPost,
  ActionProposal,
  ActionResponse,
  ActionReview,
  ActionStatus,
  ApproveActionRequest,
  ApproveActionsBatchRequest,
  AutonomyMode,
  CreateActionRequest,
  PolicyDecision,
  PolicyRule,
  RejectActionRequest,
  SandboxResourceRequest,
  SandboxResourceResponse,
  UpdateActionRequest,
} from '@liame/contracts';
import { type Tx, uuidv7 } from '@liame/database';
import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { activeTraceId, canonicalJson, sha256, writeAudit } from '../audit/audit.js';
import { ConfirmacaoService, type ProvaDaPessoa } from '../auth/confirmacao.service.js';
import { pessoasQuePodem } from '../auth/pessoa-pode.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { PROVEDOR_PERFIL_GOOGLE as PROVEDOR_DO_PERFIL } from '../connectors/google-business/perfil-google.js';
import { afterCommit, type AuthContext, auditDetail, currentTx } from '../context/request-context.js';
import { AppProblem, type FieldError, issuesToErrors, ValidationProblem } from '../errors/problems.js';
import { emitEvent } from '../events/outbox.js';
import { FlagService } from '../flags/flag.service.js';
import { DATAS_SE_SAIR_HOJE } from '../mensageria/data-do-cupom.js';
import { KillSwitchService } from '../kill-switch/kill-switch.service.js';
import { Mailer } from '../mail/mailer.js';
import { actionMatches, evaluatePolicy, type LoadedPolicy, rateLimitsFor } from '../policy/engine.js';
import { PolicyService } from '../policy/policy.service.js';
import { currentTraceparent, inSpan } from '../observability/trace.js';
import { fusoDaEmpresa, lerPosts, postComCanalSaindo } from '../posts/ler-posts.js';
import { CANAIS_DA_META, postDoRecurso, PROVEDOR_DO_CANAL } from '../posts/post-plano.js';
import { alvoDaRecomendacao, direcaoDaRecomendacao, type FalhaDaLigacao } from '../sombra/pedido.js';
import type { AcaoSombra } from '../sombra/regras.js';
import { advance, workflowOf } from '../workflow/workflow.js';
import { SOCIAL } from '../ai/social/prompt.js';
import { abrirSegundaRodada, maisSugestoes, oQueDesligaAsSugestoes, paramsDaResposta, type SituacaoDaSugestao } from '../avaliacoes/sugestoes.js';
import { FERRAMENTA_DA_SITUACAO_DO_RITMO, FERRAMENTA_DA_VERBA_DO_DIA, FERRAMENTA_DO_RITMO, type PassoDoRitmo } from '../campanhas/ritmo-plano.js';
import { campanhaNovaDoRecurso, recursoDaCampanhaNova } from '../campanhas/campanha-nova-plano.js';
import { oQueSeguraOPassoDoRitmo } from '../campanhas/ritmo-portao.js';
import { oQueSeguraOCupomDoTeste } from '../campanhas/teste-portao.js';
import { oQueSeguraOAutomatico } from '../comentarios/automatico.js';
import { ehAutomatica, oQueSeguraODirectAutomatico } from '../direct/automatico.js';
import { conversaDoRecurso, FERRAMENTA_DO_DIRECT_AUTOMATICO } from './direct-plano.js';
import { abrirSegundaRodadaDoComentario, FERRAMENTA_DA_OPERACAO, oQueDesligaOsPedidos } from '../comentarios/pedidos.js';
import { EstadoDaAvaliacao, ParametrosDaResposta, resumoDoTexto } from './avaliacao-plano.js';
import { BudgetService, estadoNaResposta } from './budget.service.js';
import { comentarioDoRecurso } from './comentario-na-rede.js';
import { EstadoDoComentario, foraDoLote, ParametrosDaRespostaAoComentario, resumoDoComentario } from './comentario-plano.js';
import { CONNECTORS, type Connector, flagsDeEscrita, type ReadResult, type ResourceRef } from './connectors.js';
import { problemaDaLeitura, recursoNaoEncontrado } from './leitura-na-plataforma.js';
import { avisoDeMensagemLiberada, EstadoDaMensagem } from './mensagem-plano.js';
import { avaliacaoDoRecurso } from './perfil-avaliacao.js';
import type { RegraDoCupom } from './regem-cupom.js';
import { mensagemDoRecurso } from './regemcast-mensagem.js';
import { respostaDaPlataforma } from './resposta-da-plataforma.js';
import { type DecisaoJaTomada, PlanoRecusado, type ResourceState, regraDoCupomDosParametros, saiPorDecisaoJaTomada, TOOLS, type ToolDefinition, type ToolPlan } from './tools.js';

/** Pedido que ninguém aprova expira (e devolve a reserva). */
export const ACTION_TTL_HOURS = 72;
const ACTIVE: ActionStatus[] = ['aguardando_aprovacao', 'aprovada', 'executando'];

export type ActionRow = {
  id: string;
  tenant_id: string;
  brand_id: string | null;
  tool: string;
  action: string;
  provider: string;
  account_id: string;
  resource_id: string;
  params: Record<string, unknown>;
  risk_level: ActionResponse['risk_level'];
  budget_impact: ActionResponse['budget_impact'];
  value_micros: string | null;
  current_value_micros: string | null;
  reserved_micros: string;
  before_state: Record<string, unknown> | null;
  before_version: number | null;
  desired_state: Record<string, unknown>;
  plan_hash: string;
  action_fingerprint: string;
  mode: AutonomyMode;
  policy_decision: PolicyDecision;
  status: ActionStatus;
  status_reason: string | null;
  /** A execução que a plataforma mandou esperar: quantas vezes e quando tenta de novo (migration 0044). */
  attempts: number;
  next_attempt_at: Date | string | null;
  /** A ação que este pedido desfaz (a volta; migration 0045). */
  compensates_action_id: string | null;
  /** A recomendação do Gestor de tráfego de que o pedido nasceu (migration 0047). */
  shadow_decision_id: string | null;
  /** Quem pediu: `human` ou `agent`; no pedido de um funcionário de IA, a chave dele (migration 0048). */
  actor_type: string;
  agent_key: string | null;
  /** A pessoa que pediu; no pedido de um funcionário de IA, a que o deixou pedir. */
  requested_by: string;
  /** Quando a rotina do worker olhou pela última vez o plano do pedido que espera aprovação (migration 0060). */
  plan_checked_at: Date | string | null;
  expires_at: Date | string;
  created_at: Date | string;
  updated_at: Date | string;
};

/** O que a tela mostra de cada pedido e não mora na linha dele: quem pediu, a conta do alvo e a campanha citada. */
type Apresentacao = {
  pessoas: Map<string, string>;
  contas: Map<string, string>;
  campanhas: Map<string, NonNullable<ActionResponse['campaign']>>;
  /** O pedido de volta mais recente de cada ação. */
  voltas: Map<string, NonNullable<ActionResponse['undone_by']>>;
  /** A recomendação de que cada pedido nasceu, pelo id dela. */
  recomendacoes: Map<string, NonNullable<ActionResponse['recommendation']>>;
  /** A campanha (na lista do Liame) de cada objeto de anúncio, pela chave `conta/recurso`. */
  campanhasDosObjetos: Map<string, { id: string; name: string }>;
  /** A tentativa de execução mais recente de cada pedido. */
  execucoes: Map<string, NonNullable<ActionResponse['execution']>>;
  /** O retrato da mensagem de cada pedido de envio ou de pausa (A5, Y5), pela chave `conta/campanha do RegemCast`. */
  mensagens: Map<string, RetratoDaMensagem>;
  /** As datas que o cupom teria se a mensagem saísse hoje, só do cupom que ainda não nasceu nem foi datado (mesma chave). */
  cuponsSemData: Map<string, { de: string; ate: string }>;
  /** A avaliação do Google de cada pedido de resposta (A6, Z2), como o Liame a guarda agora, pelo id dela. */
  avaliacoes: Map<string, NonNullable<ActionReview['current']>>;
  /** A segunda rodada das sugestões do Social media (o "Pedir outras", A6, Z6), pelo id da avaliação. */
  segundasRodadas: Map<string, { status: SituacaoDaSugestao; reason: string | null; pedidaEm: string }>;
  /** O post de cada pedido de publicar (A6, Z5c, parte 4), como a Agenda o lê e com o fuso da empresa, pelo id do post. */
  posts: Map<string, ActionPost>;
  /** O comentário de cada pedido sobre um comentário (A6, Z11, parte 2c), como o Liame o guarda agora, pela chave `conta:comentário`. */
  comentarios: Map<string, ComentarioGuardado>;
  /** O post de onde veio o comentário de cada pedido, pela chave `conta:post`. */
  postsDosComentarios: Map<string, NonNullable<ActionComment['post']>>;
  /** A rodada 2 do Social media no comentário (o "Pedir outra", A6, Z11, parte 3c), pela chave `conta:comentário`. */
  segundasDosComentarios: Map<string, { status: SituacaoDaSugestao; reason: string | null; pedidaEm: string }>;
  /** Os pedidos da campanha nova que nasceu de uma sugestão do plano de conteúdo (PC9, parte 2), pelo recurso do pedido. */
  sugeridasPeloPlano: Set<string>;
};

/** O comentário como o Liame o guarda agora (`social_comment`), com o que decide se ele mudou desde o pedido. */
type ComentarioGuardado = {
  current: NonNullable<ActionComment['current']>;
  postId: string;
  /** A última leitura do comentário na rede: o "mudou" só vale com uma leitura feita depois do pedido. */
  lidoEm: Date;
  resumo: string | null;
};

/** As ferramentas que o funcionário pede em nome do dono, pela rotina das respostas (A6, Z6 e Z11). */
const FERRAMENTAS_DE_RESPOSTA_DO_FUNCIONARIO: readonly string[] = ['avaliacao_responder', 'comentario_responder', 'comentario_ocultar'];

/** A legenda do post no pedido de comentário: até este tanto de caracteres (o resto vira reticências). */
const LEGENDA_NO_PEDIDO_DE_COMENTARIO = 280;

/**
 * Os provedores do pedido de post (o da conta do primeiro canal: o Instagram, a Página ou, desde a Z5, a loja do Perfil
 * no Google, que divide o provedor com a resposta às avaliações: o recurso `post:` separa).
 */
const PROVEDORES_DO_POST: readonly string[] = Object.values(PROVEDOR_DO_CANAL);
/** Os provedores com comentários (a Meta: o Instagram e a Página). */
const PROVEDORES_COM_COMENTARIOS: readonly string[] = CANAIS_DA_META.map((c) => PROVEDOR_DO_CANAL[c]);

/** O id do post de um pedido de post; nulo nos outros pedidos. */
function postDoPedido(row: Pick<ActionRow, 'provider' | 'resource_id'>): string | null {
  return PROVEDORES_DO_POST.includes(row.provider) ? postDoRecurso(row.resource_id) : null;
}

/** O id do comentário (na rede) de um pedido sobre um comentário; nulo nos outros pedidos. */
function comentarioDoPedido(row: Pick<ActionRow, 'provider' | 'resource_id'>): string | null {
  return PROVEDORES_COM_COMENTARIOS.includes(row.provider) ? comentarioDoRecurso(row.resource_id) : null;
}

/** O retrato da mensagem, como a resposta o mostra (sem o plano do disparo, que é de cada pedido). */
type RetratoDaMensagem = Omit<ActionMessage, 'campaign_id' | 'plan'>;
type VariavelGuardada = { origem: string; valor?: string };
type LinhaDaMensagem = {
  connected_account_id: string;
  campaign_id: string;
  name: string;
  template_name: string;
  template_language: string;
  template_category: string | null;
  template_header: string | null;
  template_body: string;
  template_footer: string | null;
  template_buttons: string[];
  variables: VariavelGuardada[];
  header_variable: VariavelGuardada | null;
  audience_name: string;
  audience_rule: string | null;
  people_can_receive: number;
  people_resting: number;
  rest_days: number | null;
  window_days: number[];
  window_start: string;
  window_end: string;
  coupon_code: string | null;
  coupon_rule: RegraDoCupom | null;
  coupon_created_at: Date | string | null;
  /** O dia em que as datas do cupom foram fixadas (o do envio); nulo enquanto o pedido espera. */
  coupon_dated_on: Date | string | null;
  /** O pedido no destino (Hub DMS F5, parte D). */
  destination_status: string | null;
  destination_expires_at: Date | string | null;
  destination_url: string | null;
  destination_reason: string | null;
  destination_checked_at: Date | string | null;
  coupon_deactivated_at: Date | string | null;
  /** As datas que o cupom teria se a mensagem saísse hoje (nulas no pedido sem cupom). */
  se_sair_hoje_de: string | null;
  se_sair_hoje_ate: string | null;
};

/** Enquanto o pedido está numa destas situações, o envio ainda pode acontecer. */
const AINDA_PODE_SAIR: readonly ActionStatus[] = ['aguardando_aprovacao', 'aprovada', 'executando'];

const variavelDaResposta = (v: VariavelGuardada) => ({ origin: v.origem, value: v.valor ?? null });

const emIso = (d: Date | string | null): string | null => (d === null ? null : new Date(d).toISOString());

function retratoDaMensagem(l: LinhaDaMensagem): RetratoDaMensagem {
  const regra = l.coupon_rule;
  return {
    destination: l.destination_status
      ? {
          status: l.destination_status,
          expires_at: emIso(l.destination_expires_at),
          url: l.destination_url,
          reason: l.destination_reason,
          checked_at: emIso(l.destination_checked_at),
          coupon_deactivated: l.coupon_deactivated_at !== null,
        }
      : null,
    name: l.name,
    template: { name: l.template_name, language: l.template_language, category: l.template_category, header: l.template_header, body: l.template_body, footer: l.template_footer, buttons: l.template_buttons },
    variables: l.variables.map(variavelDaResposta),
    header_variable: l.header_variable ? variavelDaResposta(l.header_variable) : null,
    audience: { name: l.audience_name, rule: l.audience_rule, can_receive: Number(l.people_can_receive), resting: Number(l.people_resting), rest_days: l.rest_days === null ? null : Number(l.rest_days) },
    window: { days: l.window_days.map(Number), start: l.window_start, end: l.window_end },
    coupon:
      l.coupon_code && regra
        ? {
            code: l.coupon_code,
            kind: regra.tipo,
            percent: regra.percentual === undefined ? null : Number(regra.percentual),
            value_cents: regra.valor_centavos ?? null,
            min_order_cents: regra.pedido_minimo_centavos ?? null,
            valid_from: regra.valido_de,
            valid_until: regra.valido_ate,
            created: l.coupon_created_at !== null,
          }
        : null,
  };
}

/** `campanha`, `conjunto` ou `anuncio` quando o recurso é um objeto de anúncio (`tipo:id na plataforma`); senão, nulo. */
function tipoDoObjeto(resourceId: string): 'campanha' | 'conjunto' | 'anuncio' | null {
  const tipo = resourceId.split(':')[0];
  return resourceId.includes(':') && (tipo === 'campanha' || tipo === 'conjunto' || tipo === 'anuncio') ? tipo : null;
}

/** O retrato que a sombra grava com a recomendação (`shadow_decision.state_snapshot`): só o que a resposta mostra. */
type RetratoDaRecomendacao = {
  campanha?: { verba_diaria_micros?: string | null };
  plataforma?: { spend_micros?: string | null };
  caixa?: { orders?: number | null; revenue_micros?: string | null; margin_known_micros?: string | null; margin_coverage_pct?: string | null };
};

/** O que a conferência feita pelo sistema achou no pedido que espera aprovação (A5, Y5). */
export type ConferenciaDoSistema =
  /** Não havia o que conferir: o pedido saiu da fila, não tem mais impedimento, ou o plano dele não muda sozinho. */
  | { resultado: 'fora' }
  /** A escrita desta conta está desligada: o Liame nem lê a plataforma. */
  | { resultado: 'desligada' }
  /** A plataforma não respondeu, ou o recurso não está mais como o pedido precisa. Fica para a próxima volta. */
  | { resultado: 'sem-leitura'; motivo: string }
  /** O impedimento continua. `mudou`: o plano guardado é outro (o motivo, o custo ou o público mudaram). */
  | { resultado: 'continua'; mudou: boolean }
  /** O impedimento saiu: o pedido já pode ser aprovado, e `avisados` pessoas recebem o e-mail. */
  | { resultado: 'liberou'; avisados: number };

/** Como a recusa fica gravada no motivo do pedido (a aba Cupons e a tela Aprovações reconhecem por aqui). */
export const PREFIXO_RECUSA = 'recusada por ';
/**
 * Como a retirada pelo funcionário de IA fica gravada no motivo do pedido, seguida do código dela (A6, Z6: o Social
 * media tira o pedido quando a avaliação muda ou é respondida direto no Google). A resposta da API o devolve em
 * `review.withdrawn`.
 */
export const PREFIXO_RETIRADA = 'retirada pelo funcionário: ';
const ehUuid = (v: unknown): v is string => z.uuid().safeParse(v).success;

type ApprovalRow = {
  action_request_id: string;
  approved_by: string;
  approver_name: string;
  approver_role: string;
  sufficient: boolean;
  plan_hash: string;
  created_at: Date | string;
};

const notFound = () => new AppProblem(404, 'nao-encontrado', 'Não encontramos', 'Ação não encontrada nesta empresa.');
/** O que a pessoa precisa saber quando falta um limite da empresa: quem o define, e onde. */
const ONDE_SE_DEFINE = 'Quem define é o Dono ou o Administrador, em Verba do mês.';
/** O pedido aumenta verba ou volta a gastar numa plataforma de anúncio: passa pela conta do mês inteiro (D-A4-19). */
const sobeOGasto = (connector: Connector, plan: ToolPlan): boolean => connector.requiresSpendLimits && (plan.budgetImpact === 'increase' || plan.budgetImpact === 'new_spend');
const micros = (v: string | null) => (v === null ? null : Number(v));
const brl = (m: number) => (m / 1_000_000).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/**
 * Action Service, lado do pedido (ADR-007): ferramenta → trava → estado no provedor → política →
 * orçamento (reserva) → aprovação amarrada ao hash do plano. A execução fica no worker (E6d).
 */
/**
 * As frases de cada decisão já tomada (`decisaoJaTomada`): o 422 de quem pede a ferramenta fora da rotina, o 409 de
 * quando a política da empresa ou da marca pede outra coisa, e o motivo que fica no pedido (aprovado pela decisão, ou
 * esperando porque não veio pela rotina).
 */
const FRASES_DA_DECISAO: Record<DecisaoJaTomada, { soPelaRotina: string; seguradoTitulo: string; seguradoPelaPolitica: (modo: string) => string; aprovada: string; soPelaDecisao: string }> = {
  atendimento_automatico: {
    soPelaRotina: 'A resposta automática só sai pelo atendimento automático da marca: para responder, peça a resposta ao comentário.',
    seguradoTitulo: 'O atendimento automático não responde este',
    seguradoPelaPolitica: (modo) => `A política desta conta pede ${modo} para a resposta automática: o comentário vai para uma pessoa.`,
    aprovada: 'atendimento automático: a marca ligou, com o código do app',
    soPelaDecisao: 'a resposta automática só sai pelo atendimento automático',
  },
  ritmo_da_semana: {
    soPelaRotina: 'O passo do ritmo só sai pelo ritmo da semana que uma pessoa aprovou: para mudar a verba, peça o ajuste da verba.',
    seguradoTitulo: 'O ritmo da semana não muda esta verba',
    seguradoPelaPolitica: (modo) => `A política desta conta pede ${modo} para o passo do ritmo da semana: a verba fica como está.`,
    aprovada: 'ritmo da semana: uma pessoa aprovou a semana, com o código do app',
    soPelaDecisao: 'o passo do ritmo só sai pelo ritmo da semana aprovado',
  },
  teste: {
    soPelaRotina: 'O cupom do teste só sai pelo teste de criativo que uma pessoa aprovou: para um cupom avulso, peça o cupom de campanha.',
    seguradoTitulo: 'O cupom do teste não é criado',
    seguradoPelaPolitica: (modo) => `A política desta conta pede ${modo} para o cupom do teste de criativo: o cupom não é criado, e o teste não fica pronto.`,
    aprovada: 'teste de criativo: uma pessoa aprovou o teste, com o código do app',
    soPelaDecisao: 'o cupom do teste só sai pelo teste de criativo aprovado',
  },
};

@Injectable()
export class ActionService {
  constructor(
    private readonly policies: PolicyService,
    private readonly budget: BudgetService,
    private readonly switches: KillSwitchService,
    private readonly flags: FlagService,
    private readonly confirmacao: ConfirmacaoService,
    private readonly mailer: Mailer,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async create(auth: AuthContext, input: CreateActionRequest): Promise<ActionResponse> {
    return this.get(auth, await this.pedir(pessoa(auth), input, null));
  }

  /**
   * O pedido que um funcionário de IA faz no modo Aprovação (A4, X3; D-A4-26), a partir de uma recomendação dele. Quem
   * chama é a rotina do worker, na transação da empresa. O pedido passa pelo mesmo trilho do de uma pessoa (trava, flag
   * de escrita, política, limites da empresa, reserva) e só entra se o modo do funcionário para esta ação nesta conta
   * for Aprovação; depois, espera a aprovação de uma pessoa com o código do app, como qualquer outro. `emNomeDe` é a
   * pessoa que deixou o funcionário pedir (quem publicou a regra do modo): o funcionário nunca pode mais do que ela.
   * A auditoria fica em nome do funcionário. Devolve o id do pedido.
   */
  async pedirPeloFuncionario(
    alvo: { tenantId: string; agentKey: string; agentLabel: string; emNomeDe: string },
    input: CreateActionRequest & { recommendation_id: string },
  ): Promise<string> {
    const tx = currentTx();
    // A flag do modo é conferida aqui também (e não só por quem chama), com a marca da conta do pedido.
    const marca = await this.marcaDoPedido(tx, alvo.tenantId, input);
    if (!(await this.flags.isEnabled('modo_aprovacao', this.flags.context({ tenantId: alvo.tenantId, brandId: marca })))) {
      throw new AppProblem(403, 'modo-aprovacao-desligado', 'Modo Aprovação desligado', 'O modo Aprovação não está liberado para esta empresa: o funcionário de IA não faz pedidos.');
    }
    return this.pedirEmNomeDoFuncionario(alvo, input, { recommendation_id: input.recommendation_id });
  }

  /**
   * O pedido do ritmo da semana, que o Gestor de tráfego monta uma vez por semana (plano da região, R7; D-RG-58 e
   * D-RG-62). Quem chama é a rotina do worker, na transação da empresa, com o ritmo já guardado. Passa pelo mesmo trilho
   * do pedido de uma pessoa (trava, flag de escrita, política) e sempre espera a aprovação com o código do app: a
   * política da distribuição põe `ritmo.*` em Aprovação para quem quer que peça, e a ferramenta tem a trava
   * `alwaysApproval`. Não depende do modo Aprovação do Gestor para as recomendações. `emNomeDe` é o dono da empresa.
   */
  async pedirRitmoPeloFuncionario(alvo: { tenantId: string; agentKey: string; agentLabel: string; emNomeDe: string }, input: CreateActionRequest): Promise<string> {
    if (input.tool !== FERRAMENTA_DO_RITMO) {
      throw new AppProblem(400, 'ferramenta-nao-e-o-ritmo', 'Não é o ritmo da semana', 'Por aqui o funcionário só pede o ritmo da semana.');
    }
    return this.pedirEmNomeDoFuncionario(alvo, input, { rhythm: true });
  }

  /**
   * O passo de um dia do ritmo da semana (R7, parte 1b-2; D-RG-62 e D-RG-63): a verba de uma campanha passa à do dia, ou
   * volta à de antes. Quem chama é a rotina do ritmo, na transação da empresa, com o passo já guardado. O portão (as
   * funções, o ritmo aprovado e não parado, o passo de hoje e o valor dentro do aprovado) é conferido aqui, na mesma
   * transação do pedido, e de novo pelo executor antes de mudar a verba. Fechado o portão, ou a política da empresa
   * pedindo outra coisa para o passo, 409 (`ritmo-segurado` ou `automatico-segurado`): o passo não sai. O pedido nasce
   * aprovado (a pessoa aprovou a semana com o código do app) e passa pelos limites de sempre: os 10% por mudança, as
   * mudanças por hora, o teto por campanha e, quando aumenta, a verba do mês. `emNomeDe` é quem aprovou o ritmo.
   * O passo de situação do horário (R7, parte 2b: ligar, pausar e deixar ligado) vem pelo mesmo caminho, com a ferramenta
   * própria; nele a verba não muda, e o valor do portão é a verba que o Liame deixou.
   */
  async ajustarPeloRitmo(
    alvo: { tenantId: string; agentKey: string; agentLabel: string; emNomeDe: string },
    input: CreateActionRequest,
    passo: PassoDoRitmo,
    agora = new Date(),
  ): Promise<string> {
    const params = input.params as { daily_budget_micros?: unknown; expected_micros?: unknown };
    const deVerba = input.tool === FERRAMENTA_DA_VERBA_DO_DIA && (passo.tipo === 'ritmo' || passo.tipo === 'volta');
    const deSituacao = input.tool === FERRAMENTA_DA_SITUACAO_DO_RITMO && (passo.tipo === 'ligar' || passo.tipo === 'pausar' || passo.tipo === 'soltar');
    const valor = deVerba ? params.daily_budget_micros : deSituacao ? params.expected_micros : null;
    if ((!deVerba && !deSituacao) || !input.brand_id || typeof valor !== 'number') {
      throw new AppProblem(400, 'ferramenta-nao-e-o-ritmo', 'Não é o passo do ritmo', 'Por aqui o funcionário só pede o passo de um dia do ritmo da semana.');
    }
    const segura = await oQueSeguraOPassoDoRitmo(
      currentTx(),
      this.flags,
      { tenantId: alvo.tenantId, brandId: input.brand_id, accountId: input.account_id, resourceId: input.resource_id, valorMicros: valor, passo },
      agora,
    );
    if (segura) throw new AppProblem(409, 'ritmo-segurado', 'O ritmo da semana não muda esta verba', `O ritmo da semana não muda esta verba agora (${segura}).`);
    return this.pedirEmNomeDoFuncionario(alvo, input, { rhythm: passo.ritmo, day: passo.dia, kind: passo.tipo }, true);
  }

  /**
   * O pedido de envio de mensagem que o funcionário de CRM e mensageria propõe (A5, Y5 e Y6; D-A5-11), depois de montar
   * a campanha em rascunho no RegemCast. Quem chama é o serviço do pedido de mensagem, na transação da empresa. Passa
   * pelo mesmo trilho do pedido de uma pessoa (trava, flag de escrita, política) e sempre espera a aprovação com o
   * código do app: a política da distribuição põe `mensagem.*` em Aprovação para quem quer que peça, e a ferramenta
   * tem a trava `alwaysApproval`. Não depende do modo Aprovação do Gestor de tráfego: para mensagem não há sombra nem
   * subida de autonomia nesta fase. `emNomeDe` é a pessoa em nome de quem o funcionário trabalha.
   */
  async pedirMensagemPeloFuncionario(alvo: { tenantId: string; agentKey: string; agentLabel: string; emNomeDe: string }, input: CreateActionRequest): Promise<string> {
    // `mensagem_pedir_ao_destino`: a conta ligada por clique com a flag da parte D (Hub DMS F5), aprovada no RegemCast.
    if (input.tool !== 'mensagem_disparar' && input.tool !== 'mensagem_pedir_ao_destino') {
      throw new AppProblem(400, 'ferramenta-nao-e-de-mensagem', 'Não é um envio de mensagem', 'Por aqui o funcionário só pede o envio de uma mensagem.');
    }
    return this.pedirEmNomeDoFuncionario(alvo, input, {});
  }

  /**
   * O pedido de publicar o post que o Social media propôs para um dia da pauta (A6, Z6, os posts; D-A6-60). Quem chama é
   * o serviço dos posts, na transação da empresa em que a rotina grava o post. Passa pelo mesmo trilho do pedido de uma
   * pessoa (trava, flag de escrita, política, o post lido, o plano) e sempre espera a aprovação de uma pessoa com o
   * código do app (a regra `post.*` da política e a trava `alwaysApproval`). `emNomeDe` é o dono da empresa: é ele quem
   * responde pelo que o funcionário propõe em público.
   */
  async pedirPostPeloFuncionario(alvo: { tenantId: string; agentKey: string; agentLabel: string; emNomeDe: string }, input: CreateActionRequest): Promise<string> {
    if (input.tool !== 'post_publicar') {
      throw new AppProblem(400, 'ferramenta-nao-e-de-post', 'Não é um post', 'Por aqui o funcionário só pede a publicação de um post.');
    }
    return this.pedirEmNomeDoFuncionario(alvo, input, {});
  }

  /**
   * O pedido de resposta a uma avaliação do Google que o Social media propõe (A6, Z6; D-A6-26 e D-A6-27), com as
   * sugestões que ele escreveu nos parâmetros. Quem chama é a rotina das sugestões, na transação da empresa. Passa pelo
   * mesmo trilho do pedido de uma pessoa (trava, flag de escrita, política, a avaliação lida no Google, o plano) e
   * sempre espera a aprovação de uma pessoa com o código do app (a trava `alwaysApproval`); a de 1 ou 2 estrelas, só a
   * do dono (D-A6-4). `emNomeDe` é o dono da empresa: é ele quem responde pelo que o funcionário propõe em público.
   * Desde a A6, Z11 (parte 2d-2; D-A6-88 e D-A6-89), também a resposta a um comentário (a pronta ou com as sugestões) e
   * ocultar um comentário, pelo mesmo trilho e sempre com a aprovação de uma pessoa (`alwaysApproval`).
   */
  async pedirRespostaPeloFuncionario(alvo: { tenantId: string; agentKey: string; agentLabel: string; emNomeDe: string }, input: CreateActionRequest): Promise<string> {
    if (!FERRAMENTAS_DE_RESPOSTA_DO_FUNCIONARIO.includes(input.tool)) {
      throw new AppProblem(400, 'ferramenta-nao-e-de-resposta', 'Não é uma resposta', 'Por aqui o funcionário só pede a resposta a uma avaliação do Google ou a um comentário, ou ocultar um comentário.');
    }
    return this.pedirEmNomeDoFuncionario(alvo, input, {});
  }

  /**
   * O funcionário de IA tira de Aprovações um pedido que ele mesmo fez e que ainda espera a decisão (A6, Z6; P31: a
   * avaliação mudou depois das sugestões, ou foi respondida direto no Google). Quem chama é a rotina, na transação da
   * empresa. O pedido é cancelado, a reserva volta ao envelope, nada é executado, e o porquê fica em código no motivo do
   * pedido (`PREFIXO_RETIRADA`). Devolve falso, sem mudar nada, quando o pedido não é dele ou já não espera (alguém
   * decidiu antes).
   */
  async retirarPeloFuncionario(alvo: { tenantId: string; agentKey: string; agentLabel: string }, id: string, motivo: string): Promise<boolean> {
    if (!/^[a-z_]{2,40}$/.test(motivo)) throw new Error('retirada: o motivo é um código');
    const tx = currentTx();
    const r = await tx.execute<ActionRow>(sql`select * from liame.action_request where id = ${id} and tenant_id = ${alvo.tenantId} for update`);
    const row = r.rows[0];
    if (!row || row.status !== 'aguardando_aprovacao' || row.actor_type !== 'agent' || row.agent_key !== alvo.agentKey) return false;
    await tx.execute(sql`
      update liame.action_request set status = 'cancelada', status_reason = ${`${PREFIXO_RETIRADA}${motivo}`}, updated_at = now()
       where id = ${id} and tenant_id = ${alvo.tenantId}`);
    const released = await this.budget.release(tx, alvo.tenantId, id);
    await advance(tx, { tenantId: alvo.tenantId, kind: 'acao', subjectId: id, steps: [{ name: 'execucao', status: 'pulado', output: { motivo: 'retirada' } }], run: 'cancelado' });
    await emitEvent(tx, { tenantId: alvo.tenantId, type: 'liame.action.cancelled', subject: id, data: { action_id: id, withdrawn: true } });
    await writeAudit(tx, {
      tenantId: alvo.tenantId,
      actorType: 'agent',
      actorId: null,
      actorLabel: alvo.agentLabel,
      action: 'acao.retirar',
      resourceType: 'action_request',
      resourceId: id,
      before: { status: row.status, plan_hash: row.plan_hash },
      after: { status: 'cancelada', reason: motivo, released_micros: released, agent_key: alvo.agentKey },
      tool: row.tool,
      traceId: activeTraceId(),
      origin: 'worker',
    });
    return true;
  }

  /**
   * O "Pedir outras" (A6, Z6; P31; D-A6-27): no pedido de resposta que o Social media fez e que espera a decisão, a
   * pessoa pede outras sugestões, uma vez por avaliação. Abre a segunda rodada, que a rotina do worker trata: as novas
   * chegam no mesmo pedido, antes das que já estavam, e o texto escolhido passa a ser o da primeira nova, a menos que a
   * pessoa já o tenha ajustado. A de 1 ou 2 estrelas, só o dono pede. Com as sugestões desligadas para a loja, 409.
   */
  async pedirOutrasSugestoes(auth: AuthContext, id: string): Promise<ActionResponse> {
    const tx = currentTx();
    const tenantId = tenantOf(auth);
    const row = await this.lock(tx, tenantId, id);
    if (row.tool === FERRAMENTA_DA_OPERACAO.responder) return this.pedirOutraAoComentario(tx, tenantId, auth, row);
    const reviewId = row.provider === PROVEDOR_DO_PERFIL ? avaliacaoDoRecurso(row.resource_id) : null;
    const semSugestoes = () => new AppProblem(409, 'sem-sugestoes', 'Este pedido não tem sugestões', 'Só o pedido de resposta que o Social media fez tem outras sugestões para pedir.');
    if (row.tool !== 'avaliacao_responder' || row.agent_key !== SOCIAL.key || !reviewId || !row.brand_id) throw semSugestoes();
    if (row.status !== 'aguardando_aprovacao') throw new AppProblem(409, 'acao-nao-aguarda', 'Não espera aprovação', 'Este pedido não está esperando aprovação.');
    await this.exigirODono(tx, tenantId, auth, row, 'pedir outras sugestões para');
    if (await oQueDesligaAsSugestoes(tx, this.flags, { tenantId, brandId: row.brand_id, connectedAccountId: row.account_id })) {
      throw new AppProblem(409, 'sugestoes-desligadas', 'Sugestões desligadas', 'As sugestões de resposta do Social media não estão ligadas para esta loja agora. Ajuste o texto ou escreva do zero.');
    }
    const aberta = await abrirSegundaRodada(tx, { tenantId, reviewId, pedido: id, quem: auth.userId }, new Date());
    if (aberta === 'ja_pedida') {
      throw new AppProblem(
        409,
        'outras-ja-pedidas',
        'Outras sugestões já foram pedidas',
        'Para esta avaliação, as outras sugestões já foram pedidas (uma vez por avaliação). Para outro texto, ajuste uma das sugestões ou escreva do zero.',
      );
    }
    if (aberta === 'sem_primeira') throw semSugestoes();
    auditDetail({ after: { round: 2, review_id: reviewId } });
    return this.get(auth, id);
  }

  /**
   * O "Pedir outra" no comentário (A6, Z11, parte 3c; D-A6-88 e D-A6-103): no pedido de responder que o Social media
   * escreveu (a pergunta e a reclamação: o elogio e a marcação têm a resposta pronta, sem sugestões) e que espera a
   * decisão, uma vez por comentário. Abre a rodada 2, que a rotina dos pedidos trata: as novas chegam no mesmo pedido,
   * antes das que já estavam. Com os pedidos ou a IA desligados para a marca, 409.
   */
  private async pedirOutraAoComentario(tx: Tx, tenantId: string, auth: AuthContext, row: ActionRow): Promise<ActionResponse> {
    const commentId = comentarioDoPedido(row);
    const params = ParametrosDaRespostaAoComentario.safeParse(row.params);
    const semSugestoes = () =>
      new AppProblem(409, 'sem-sugestoes', 'Este pedido não tem sugestões', 'Só o pedido de resposta que o Social media escreveu (a uma pergunta ou a uma reclamação) tem outra sugestão para pedir.');
    if (row.agent_key !== SOCIAL.key || !commentId || !row.brand_id || !params.success || !params.data.sugestoes) throw semSugestoes();
    if (row.status !== 'aguardando_aprovacao') throw new AppProblem(409, 'acao-nao-aguarda', 'Não espera aprovação', 'Este pedido não está esperando aprovação.');
    await this.exigirODono(tx, tenantId, auth, row, 'pedir outras sugestões para');
    const conta = { tenantId, brandId: row.brand_id, connectedAccountId: row.account_id };
    const desligado = (await oQueDesligaOsPedidos(tx, this.flags, conta)) ?? ((await this.flags.isEnabled('ia', this.flags.context({ tenantId, brandId: row.brand_id, accountId: row.account_id }))) ? null : 'ia_desligada');
    if (desligado) {
      throw new AppProblem(409, 'sugestoes-desligadas', 'Sugestões desligadas', 'As sugestões do Social media para os comentários não estão ligadas para esta marca agora. Ajuste o texto ou escreva do zero.');
    }
    const aberta = await abrirSegundaRodadaDoComentario(tx, { tenantId, contaId: row.account_id, commentId, pedido: row.id, quem: auth.userId }, new Date());
    if (aberta === 'ja_pedida') {
      throw new AppProblem(
        409,
        'outras-ja-pedidas',
        'Outra sugestão já foi pedida',
        'Para este comentário, outra sugestão já foi pedida (uma vez por comentário). Para outro texto, ajuste uma das sugestões ou escreva do zero.',
      );
    }
    if (aberta === 'sem_primeira') throw semSugestoes();
    auditDetail({ after: { round: 2, comment_id: commentId } });
    return this.get(auth, row.id);
  }

  /**
   * A segunda rodada do Social media chega ao pedido (A6, Z6; P31): as sugestões novas vêm antes das da primeira, e o
   * texto escolhido passa a ser o da primeira nova, a menos que a pessoa já o tenha ajustado (o texto não é nenhuma das
   * sugestões: o dela fica). O plano é montado de novo, como numa alteração (a avaliação lida no Google agora, a política
   * para o funcionário), com o hash novo: a aprovação dada ao plano anterior deixa de valer. Só no pedido dele que ainda
   * espera; devolve falso, sem mudar nada, nos outros. Quem chama é a rotina, na transação da empresa.
   */
  async trocarSugestoesPeloFuncionario(alvo: { tenantId: string; agentKey: string; agentLabel: string }, id: string, novas: readonly { enfoque: string; texto: string }[]): Promise<boolean> {
    const tx = currentTx();
    const r = await tx.execute<ActionRow>(sql`select * from liame.action_request where id = ${id} and tenant_id = ${alvo.tenantId} for update`);
    const row = r.rows[0];
    if (!row || row.status !== 'aguardando_aprovacao' || row.actor_type !== 'agent' || row.agent_key !== alvo.agentKey) return false;
    // A resposta à avaliação (Z6) e ao comentário (Z11, parte 3c): o mesmo desenho, cada uma com os limites dela.
    const antes = (row.tool === FERRAMENTA_DA_OPERACAO.responder ? ParametrosDaRespostaAoComentario : ParametrosDaResposta).safeParse(row.params);
    if (!antes.success || !antes.data.sugestoes) return false;
    const { tool, connector } = this.resolve(row.tool, row.provider);
    const daPrimeira = antes.data.sugestoes.filter((s) => s.rodada === 1);
    const ajustado = !antes.data.sugestoes.some((s) => s.texto === antes.data.texto);
    const novos = paramsDaResposta(novas, 2, daPrimeira);
    const params = this.parseParams(tool, { ...novos, texto: ajustado ? antes.data.texto : novos.texto });
    const read = await this.lerNoProvedor(connector, tx, { tenantId: alvo.tenantId, accountId: row.account_id, resourceId: row.resource_id });
    const plan = this.planejar(tool, read.state, params, read.transient);
    const request = { brand_id: row.brand_id, provider: row.provider, account_id: row.account_id, resource_id: row.resource_id, tool: row.tool, params };
    const decision = await this.decide(tx, alvo.tenantId, row.brand_id, tool, connector, request, plan, false, 'agent');
    // A mesma regra do pedido do funcionário: o modo Aprovação, ou o ESCALATE do pedido que só o dono decide.
    if (decision.mode !== 'APPROVAL' && !(decision.mode === 'ESCALATE' && tool.ownerOnly?.(read.state) === true)) {
      throw new AppProblem(409, 'modo-nao-e-aprovacao', 'O modo não é Aprovação', `Nesta conta, esta ação está em ${decision.mode} para o funcionário de IA: ele não faz o pedido.`);
    }
    const { mode, status, reason } = await this.statusFor(decision.mode, { tenantId: alvo.tenantId, userId: row.requested_by, ator: 'agent' }, row.brand_id, tool);
    const planHash = planHashOf(request, plan, read.version);
    await this.budget.release(tx, alvo.tenantId, id);
    await tx.execute(sql`
      update liame.action_request
         set params = ${JSON.stringify(params)}::jsonb, action = ${plan.action}, budget_impact = ${plan.budgetImpact},
             value_micros = ${plan.valueMicros}, current_value_micros = ${plan.currentValueMicros},
             reserved_micros = ${status === 'sombra' ? 0 : plan.reserveMicros}, before_state = ${JSON.stringify(read.state)}::jsonb,
             before_version = ${read.version}, desired_state = ${JSON.stringify(plan.desiredState)}::jsonb, plan_hash = ${planHash},
             mode = ${mode}, policy_decision = ${JSON.stringify(decision)}::jsonb, status = ${status}, status_reason = ${reason}, updated_at = now()
       where id = ${id} and tenant_id = ${alvo.tenantId}`);
    if (status !== 'sombra') {
      await this.budget.reserve(tx, { tenantId: alvo.tenantId, brandId: row.brand_id, actionId: id, amountMicros: plan.reserveMicros, sobeOGasto: sobeOGasto(connector, plan), provider: connector.provider });
    }
    await advance(tx, { tenantId: alvo.tenantId, kind: 'acao', subjectId: id, ...flowAfterRequest(status, mode, decision, plan.reserveMicros) });
    await writeAudit(tx, {
      tenantId: alvo.tenantId,
      actorType: 'agent',
      actorId: null,
      actorLabel: alvo.agentLabel,
      action: 'acao.trocar_sugestoes',
      resourceType: 'action_request',
      resourceId: id,
      before: { plan_hash: row.plan_hash },
      after: { plan_hash: planHash, round: 2, suggestions: novas.length, kept_text: ajustado, agent_key: alvo.agentKey },
      tool: row.tool,
      traceId: activeTraceId(),
      origin: 'worker',
    });
    return true;
  }

  /**
   * A resposta automática a um comentário (A6, Z11, parte 2e-1; D-A6-92 e D-A6-104): o atendimento automático que a
   * marca ligou responde sozinho, sem pedido de aprovação. Quem chama é a rotina dos pedidos dos comentários, na
   * transação da empresa. O portão (a função, os pedidos dos comentários ligados, a marca ligada e o tipo de agora do
   * comentário entre os marcados) é conferido aqui, na mesma transação do pedido, e de novo pelo executor antes de
   * publicar. Fechado o portão, ou a política da empresa pedindo aprovação para ela, 409 (`automatico-segurado`): quem
   * chama manda o comentário para uma pessoa. O pedido nasce aprovado e sai na volta seguinte do executor.
   */
  async responderSozinhoPeloFuncionario(alvo: { tenantId: string; agentKey: string; agentLabel: string; emNomeDe: string }, input: CreateActionRequest): Promise<string> {
    const tool = TOOLS[input.tool];
    const commentId = comentarioDoPedido({ provider: input.provider, resource_id: input.resource_id });
    if (tool?.decisaoJaTomada !== 'atendimento_automatico' || !commentId || !input.brand_id) {
      throw new AppProblem(400, 'ferramenta-nao-e-automatica', 'Não é a resposta automática', 'Por aqui o funcionário só pede a resposta automática a um comentário.');
    }
    const segura = await oQueSeguraOAutomatico(currentTx(), this.flags, { tenantId: alvo.tenantId, brandId: input.brand_id, connectedAccountId: input.account_id, commentId });
    if (segura) throw new AppProblem(409, 'automatico-segurado', 'O atendimento automático não responde este', `O atendimento automático não responde este comentário agora (${segura}).`);
    return this.pedirEmNomeDoFuncionario(alvo, input, { automatic: true }, true);
  }

  /**
   * A resposta automática numa conversa do Direct (A6, Z12, parte 5a; D-A6-115 e D-A6-119): o mesmo caminho da dos
   * comentários, com o portão do Direct (a função, o Direct ligado e lido, o automático ligado na marca e a conversa de
   * agora: esperando, na janela, o tipo entre os marcados, sem pedir uma pessoa e sem duas automáticas seguidas). Quem
   * chama é a rotina do atendimento automático do Direct, na transação da empresa; fechado o portão, ou a política
   * pedindo outra coisa, 409 (`automatico-segurado`) e a conversa fica com uma pessoa. O texto termina sempre com o aviso
   * de resposta automática (Termos 5.5 e 6.3; o portão conta as seguidas por ele): sem o aviso, 400 (parte 5c, D-A6-148,
   * agora que o texto da pergunta vem do Social media).
   */
  async responderSozinhoNoDirect(alvo: { tenantId: string; agentKey: string; agentLabel: string; emNomeDe: string }, input: CreateActionRequest, agora = new Date()): Promise<string> {
    const conversationId = conversaDoRecurso(input.resource_id);
    if (input.tool !== FERRAMENTA_DO_DIRECT_AUTOMATICO || !conversationId || !input.brand_id) {
      throw new AppProblem(400, 'ferramenta-nao-e-automatica', 'Não é a resposta automática', 'Por aqui o funcionário só pede a resposta automática numa conversa do Direct.');
    }
    const texto = (input.params as { texto?: unknown } | undefined)?.texto;
    if (typeof texto !== 'string' || !ehAutomatica(texto)) {
      throw new AppProblem(400, 'sem-aviso-de-automatica', 'Falta o aviso de resposta automática', 'A resposta automática do Direct termina sempre com o aviso de resposta automática.');
    }
    const portao = await oQueSeguraODirectAutomatico(currentTx(), this.flags, { tenantId: alvo.tenantId, brandId: input.brand_id, connectedAccountId: input.account_id, conversationId }, agora);
    if ('segura' in portao) {
      throw new AppProblem(409, 'automatico-segurado', 'O atendimento automático não responde esta', `O atendimento automático não responde esta conversa agora (${portao.segura}).`);
    }
    return this.pedirEmNomeDoFuncionario(alvo, input, { automatic: true }, true);
  }

  /** O pedido do funcionário de IA pelo trilho, com a auditoria em nome dele. `extra` vai para a auditoria. */
  /**
   * O cupom de um criativo do teste de criativo (plano da região, R8; D-RG-77). Quem chama é a rotina dos testes, na
   * transação da empresa, depois de a campanha de teste existir na Meta. O portão (a função, o teste aprovado e em
   * criação, o código e a regra exatamente como aprovados, a loja do teste) é conferido aqui, na mesma transação do
   * pedido, e de novo pelo executor antes de criar. Fechado o portão, ou a política da empresa pedindo outra coisa, 409
   * (`teste-segurado` ou `automatico-segurado`): o cupom não sai. O pedido nasce aprovado (a pessoa aprovou o teste com o
   * código do app). `emNomeDe` é quem pediu o teste.
   */
  async criarCupomDoTeste(alvo: { tenantId: string; agentKey: string; agentLabel: string; emNomeDe: string }, input: CreateActionRequest): Promise<string> {
    const p = input.params as { teste?: unknown; letra?: unknown; codigo?: unknown };
    const regra = regraDoCupomDosParametros(input.params);
    if (input.tool !== 'cupom_do_teste' || !input.brand_id || typeof p.teste !== 'string' || (p.letra !== 'A' && p.letra !== 'B') || typeof p.codigo !== 'string' || !regra) {
      throw new AppProblem(400, 'ferramenta-nao-e-o-cupom-do-teste', 'Não é o cupom do teste', 'Por aqui o funcionário só pede o cupom de um criativo do teste de criativo.');
    }
    const segura = await oQueSeguraOCupomDoTeste(currentTx(), this.flags, { tenantId: alvo.tenantId, brandId: input.brand_id, accountId: input.account_id, codigo: p.codigo, regra, teste: p.teste, letra: p.letra });
    if (segura) throw new AppProblem(409, 'teste-segurado', 'O cupom do teste não é criado', `O cupom do teste não é criado agora (${segura}).`);
    return this.pedirEmNomeDoFuncionario(alvo, input, { test: p.teste, letter: p.letra }, true);
  }

  private async pedirEmNomeDoFuncionario(
    alvo: { tenantId: string; agentKey: string; agentLabel: string; emNomeDe: string },
    input: CreateActionRequest,
    extra: Record<string, unknown>,
    automatico = false,
  ): Promise<string> {
    const tx = currentTx();
    const id = await this.pedir({ tenantId: alvo.tenantId, userId: alvo.emNomeDe, ator: 'agent', agentKey: alvo.agentKey }, input, null, null, automatico);
    const r = await tx.execute<{ tool: string; action: string; mode: string; status: string; plan_hash: string; reserved_micros: string }>(sql`
      select tool, action, mode, status, plan_hash, reserved_micros::text as reserved_micros from liame.action_request where id = ${id} and tenant_id = ${alvo.tenantId}`);
    const feito = r.rows[0]!;
    await writeAudit(tx, {
      tenantId: alvo.tenantId,
      actorType: 'agent',
      actorId: null,
      actorLabel: alvo.agentLabel,
      action: 'acao.pedir',
      resourceType: 'action_request',
      resourceId: id,
      after: {
        tool: feito.tool,
        action: feito.action,
        mode: feito.mode,
        status: feito.status,
        plan_hash: feito.plan_hash,
        reserved_micros: Number(feito.reserved_micros),
        ...extra,
        agent_key: alvo.agentKey,
        on_behalf_of: alvo.emNomeDe,
      },
      tool: feito.tool,
      traceId: activeTraceId(),
      origin: 'worker',
    });
    return id;
  }

  /**
   * A volta de uma ação executada (A4, X2; A4-5): um pedido novo, com a ferramenta inversa, pelo mesmo trilho (trava,
   * flag, política, reserva, aprovação com o código do app, validação e escrita). Só é aceita se o objeto está como a
   * ação o deixou: se alguém mexeu depois, a mudança humana vence e nada é desfeito.
   */
  async undo(auth: AuthContext, id: string): Promise<ActionResponse> {
    const tx = currentTx();
    const tenantId = tenantOf(auth);
    const row = await this.lock(tx, tenantId, id);
    if (row.status !== 'executada') throw new AppProblem(409, 'acao-nao-desfaz', 'Não dá para desfazer', 'Só dá para desfazer uma ação que foi executada.');
    // O pedido que só o dono decidiu, só o dono desfaz (A6, D-A6-4: a resposta a uma avaliação de 1 ou 2 estrelas).
    await this.exigirODono(tx, tenantId, auth, row, 'desfazer');
    const semVolta = (detalhe: string) => new AppProblem(409, 'acao-sem-volta', 'Esta ação não tem volta', detalhe);
    const volta = TOOLS[row.tool]?.undo;
    if (!volta || !row.before_state) throw semVolta('Esta ação não tem volta pelo Liame.');
    const { tool: inversa, params } = volta(row.before_state);
    if (!TOOLS[inversa]?.providers.includes(row.provider)) throw semVolta('Esta ação não tem volta pelo Liame neste provedor.');
    const jaPedida = await tx.execute<{ id: string }>(sql`
      select id from liame.action_request
       where tenant_id = ${tenantId} and compensates_action_id = ${id} and status in ('aguardando_aprovacao', 'aprovada', 'executando', 'executada')
       limit 1`);
    if (jaPedida.rows[0]) throw new AppProblem(409, 'volta-ja-pedida', 'A volta já foi pedida', 'Já existe um pedido de volta para esta ação.');
    const exec = await tx.execute<{ provider_version: number | null; result_state: Record<string, unknown> | null }>(sql`
      select provider_version, result_state from liame.action_execution
       where action_request_id = ${id} and status = 'executada' order by finished_at desc limit 1`);
    const feita = exec.rows[0];
    if (!feita || feita.provider_version === null) throw semVolta('O Liame não tem o registro de como esta ação deixou o objeto.');
    // O objeto já estava como o pedido queria (alguém fez antes): o Liame não mudou nada, e não desfaz o que não fez.
    if (feita.result_state?.sem_escrita === true) {
      throw semVolta('O objeto já estava assim quando o Liame foi executar: o Liame não mudou nada, então não há o que desfazer por aqui.');
    }
    const pedidoDeVolta = await this.pedir(
      pessoa(auth),
      { tool: inversa, brand_id: row.brand_id, provider: row.provider, account_id: row.account_id, resource_id: row.resource_id, params },
      { de: id, versaoDepois: feita.provider_version },
    );
    return this.get(auth, pedidoDeVolta);
  }

  /**
   * A nova tentativa de um post no canal que não saiu (A6, Z5d; D-A6-54; P19), pedida pela rota do post, que já conferiu o
   * pedido anterior, o prazo e o motivo, e pôs o canal de volta na espera: um pedido novo, pelo mesmo trilho (a trava, a
   * flag, a política, o plano). `de`: o pedido que terminou sem sair no canal. Devolve o id do pedido novo.
   */
  async pedirNovaTentativa(auth: AuthContext, input: CreateActionRequest, de: string): Promise<string> {
    return this.pedir(pessoa(auth), input, null, { de });
  }

  /**
   * O pedido da ferramenta que só se pede pela rota do próprio recurso (A6, Z12, parte 2: a resposta no Direct, pela rota
   * da conversa, que conferiu o atendimento aberto com o código do app). É o mesmo trilho (a trava, as flags, a política,
   * o plano); devolve o id do pedido.
   */
  async pedirPelaRota(auth: AuthContext, input: CreateActionRequest): Promise<string> {
    return this.pedir(pessoa(auth), input, null, null, false, true);
  }

  /**
   * A volta pedida pela rota do próprio recurso (A6, Z5d, parte 6; D-A6-57: apagar das redes o post que o Liame publicou,
   * pela rota do post, que travou o post, conferiu que ele está no ar e que nada dele ainda executa). É o mesmo trilho da
   * volta de sempre (a trava, a flag, a política, o plano), com a versão em que o recurso está agora. `de`: o pedido que
   * publicou. Devolve o pedido novo, para quem chama aprovar com o código na mesma transação.
   */
  async pedirVolta(auth: AuthContext, input: CreateActionRequest, volta: { de: string; versaoDepois: number }): Promise<ActionResponse> {
    const id = await this.pedir(pessoa(auth), input, volta);
    return this.get(auth, id);
  }

  /**
   * O pedido, do começo ao fim; devolve o id dele. `quem`: a pessoa que pede ou o funcionário de IA (em nome de uma
   * pessoa). `volta`: a ação que este pedido desfaz e a versão em que ela deixou o objeto. `tentativa`: o pedido de que
   * este é a nova tentativa (A6, Z5d).
   */
  private async pedir(
    quem: Solicitante,
    input: CreateActionRequest,
    volta: { de: string; versaoDepois: number } | null,
    tentativa: { de: string } | null = null,
    automatico = false,
    pelaRota = false,
  ): Promise<string> {
    const tx = currentTx();
    const tenantId = quem.tenantId;
    const { tool, connector } = this.resolve(input.tool, input.provider);
    // A ferramenta que só se pede pela rota do recurso (A6, Z12: a resposta no Direct, que pede o atendimento aberto).
    if (tool.onlyByRoute && (!pelaRota || quem.ator !== 'human')) {
      throw new AppProblem(422, 'acao-so-pela-rota', 'Esta ação não se pede direto', 'Esta ação só se pede pela tela do recurso: para responder no Direct, use a conversa, com o atendimento aberto.');
    }
    // O pedido que só o funcionário de IA faz, pela rotina dele (plano da região, R7: o ritmo da semana, que o Gestor de
    // tráfego monta e guarda antes de pedir). A pessoa aprova ou recusa; o recusado não volta por um pedido avulso.
    if (tool.onlyByAgent && quem.ator !== 'agent') {
      throw new AppProblem(422, 'acao-so-pelo-funcionario', 'Esta ação não se pede direto', 'O ritmo da semana é montado pelo Gestor de tráfego, uma vez por semana: você aprova ou recusa em Aprovações.');
    }
    // A resposta automática (A6, Z11, parte 2e-1) só se pede pelo atendimento automático, que conferiu o portão antes.
    // E o passo do ritmo da semana (plano da região, R7) só pela rotina do ritmo: o mesmo predicado, a mesma regra.
    if (saiPorDecisaoJaTomada(tool) && (!automatico || quem.ator !== 'agent')) {
      throw new AppProblem(422, 'acao-so-pelo-automatico', 'Esta ação não se pede direto', FRASES_DA_DECISAO[tool.decisaoJaTomada].soPelaRotina);
    }
    // A ferramenta que só existe como a volta de outra ação não se pede direto (A6, Z2: apagar a resposta a uma avaliação).
    if (tool.onlyAsUndo && !volta) {
      throw new AppProblem(422, 'acao-so-como-volta', 'Esta ação não se pede direto', 'Esta ação só existe como a volta de outra: desfaça o pedido que foi executado.');
    }
    // Nem a que só existe como a nova tentativa de outra (A6, Z5d: o post no canal que não saiu, pela rota do post).
    if (tool.onlyAsRetry && !tentativa) {
      throw new AppProblem(422, 'acao-so-como-nova-tentativa', 'Esta ação não se pede direto', 'Esta ação só existe como a nova tentativa de um post: use "Tentar de novo" no post.');
    }
    if (input.brand_id) await this.assertBrand(tx, tenantId, input.brand_id);
    const brandId = await this.marcaDoPedido(tx, tenantId, input);
    const target = { tenantId, provider: input.provider, brandId, accountId: input.account_id, tool: tool.name };
    await this.assertNotStopped(tx, target);
    // A trava de outra ferramenta que também para esta (A6, Z5d: a do `post_publicar` para a nova tentativa do post).
    if (tool.travaTambem) await this.assertNotStopped(tx, { ...target, tool: tool.travaTambem });
    await this.assertWriteEnabled(quem, connector, brandId, input.account_id, input.resource_id, tool);

    const params = this.parseParams(tool, input.params);
    // O que só o funcionário de IA preenche (A6, Z6: as sugestões de resposta) não vem no pedido de uma pessoa.
    if (quem.ator === 'human') this.semParamsDoFuncionario(tool, params);
    // O pedido que nasce de uma recomendação (X3): o alvo é conferido antes de gastar a leitura na plataforma.
    const recomendacao = input.recommendation_id ? await this.recomendacaoDoPedido(tx, tenantId, input.recommendation_id, input) : null;
    const read = await this.lerNoProvedor(connector, tx, { tenantId, accountId: input.account_id, resourceId: input.resource_id });
    // A volta só vale sobre o que a ação deixou: outra versão é sinal de que alguém mexeu depois.
    if (volta && read.version !== volta.versaoDepois) {
      throw new AppProblem(409, 'estado-mudou', 'Alguém mexeu depois', 'O objeto mudou depois desta ação. A volta não é feita, para não sobrescrever o que foi mudado.');
    }
    const plan = this.planejar(tool, read.state, params, read.transient);
    // Com o estado lido, a direção: reduzir quando a recomendação é de reduzir (o valor pode ser outro).
    if (recomendacao) naoLiga(direcaoDaRecomendacao(recomendacao.tool, plan.action));
    const decision = await inSpan('politica.avaliar', { 'liame.tool': tool.name, 'liame.action': plan.action }, () =>
      this.decide(tx, tenantId, brandId, tool, connector, input, plan, Boolean(volta), quem.ator),
    );
    // O funcionário de IA só pede no modo Aprovação (D-A4-26): em Sombra ou em Sugerir quem pede é a pessoa, e os modos
    // automáticos não existem nesta fase. A regra é conferida aqui, com a política de agora, e não só por quem chama.
    // A exceção é o pedido que só o dono decide (A6, D-A6-4 e D-A6-27: a resposta a uma avaliação de 1 ou 2 estrelas,
    // que a política põe em ESCALATE): ele pede, e só a aprovação do dono, com o código do app, faz o pedido andar.
    const soDoDono = decision.mode === 'ESCALATE' && tool.ownerOnly?.(read.state) === true;
    // A outra exceção é a resposta automática (A6, Z11, parte 2e-1): ela só existe no modo automático da regra própria
    // dela; se a política da empresa ou da marca pedir outra coisa, ela não sai, e o comentário vai para uma pessoa.
    // O passo do ritmo da semana, igual: se a política da empresa ou da marca pedir outra coisa, o passo não sai.
    if (saiPorDecisaoJaTomada(tool) && decision.mode !== 'AUTO') {
      const frases = FRASES_DA_DECISAO[tool.decisaoJaTomada];
      throw new AppProblem(409, 'automatico-segurado', frases.seguradoTitulo, frases.seguradoPelaPolitica(decision.mode));
    }
    if (quem.ator === 'agent' && decision.mode !== 'APPROVAL' && !soDoDono && !saiPorDecisaoJaTomada(tool)) {
      throw new AppProblem(409, 'modo-nao-e-aprovacao', 'O modo não é Aprovação', `Nesta conta, esta ação está em ${decision.mode} para o funcionário de IA: ele não faz o pedido.`);
    }

    const id = uuidv7();
    const { mode, status, reason } = await this.statusFor(decision.mode, quem, brandId, tool, automatico);
    const fingerprint = sha256(canonicalJson({ tenantId, tool: tool.name, provider: input.provider, account: input.account_id, resource: input.resource_id }));
    const planHash = planHashOf({ ...input, brand_id: brandId, tool: tool.name, params }, plan, read.version);
    try {
      await tx.execute(sql`
        insert into liame.action_request (id, tenant_id, brand_id, tool, action, provider, account_id, resource_id, params, risk_level,
                                          budget_impact, value_micros, current_value_micros, reserved_micros, before_state, before_version,
                                          desired_state, plan_hash, action_fingerprint, mode, policy_decision, status, status_reason,
                                          requested_by, expires_at, trace_context, compensates_action_id, shadow_decision_id,
                                          actor_type, agent_key)
        values (${id}, ${tenantId}, ${brandId}, ${tool.name}, ${plan.action}, ${input.provider}, ${input.account_id},
                ${input.resource_id}, ${JSON.stringify(params)}::jsonb, ${tool.risk}, ${plan.budgetImpact}, ${plan.valueMicros},
                ${plan.currentValueMicros}, ${status === 'sombra' ? 0 : plan.reserveMicros}, ${JSON.stringify(read.state)}::jsonb,
                ${read.version}, ${JSON.stringify(plan.desiredState)}::jsonb, ${planHash}, ${fingerprint}, ${mode},
                ${JSON.stringify(decision)}::jsonb, ${status}, ${reason}, ${quem.userId},
                now() + make_interval(hours => ${ACTION_TTL_HOURS}), ${currentTraceparent()}, ${volta?.de ?? null}, ${recomendacao?.id ?? null},
                ${quem.ator}, ${quem.agentKey})`);
    } catch (err) {
      const causa = (err as { cause?: { code?: string; constraint?: string } }).cause;
      // Duas voltas da mesma ação ao mesmo tempo (a trava da ação original já barra; o índice é a segunda barreira).
      if (causa?.code === '23505' && causa.constraint === 'uq_action_volta_viva') {
        throw new AppProblem(409, 'volta-ja-pedida', 'A volta já foi pedida', 'Já existe um pedido de volta para esta ação.');
      }
      // Outro pedido ativo para a mesma ferramenta no mesmo recurso (A1-8): inclusive dois ao mesmo tempo.
      if (causa?.code === '23505') {
        throw new AppProblem(409, 'acao-duplicada', 'Já existe um pedido igual', 'Já há um pedido ativo desta ferramenta para este recurso. Aprove, altere ou cancele o que existe.');
      }
      throw err;
    }
    if (status !== 'sombra') {
      await inSpan('orcamento.reservar', { 'liame.action_id': id }, () =>
        this.budget.reserve(tx, { tenantId, brandId, actionId: id, amountMicros: plan.reserveMicros, sobeOGasto: sobeOGasto(connector, plan), provider: connector.provider }),
      );
    }
    await advance(tx, { tenantId, kind: 'acao', subjectId: id, ...flowAfterRequest(status, mode, decision, plan.reserveMicros) });
    await emitEvent(tx, { tenantId, type: 'liame.action.requested', subject: id, data: { action_id: id, tool: tool.name, action: plan.action, mode, status } });
    // O pedido que só o dono decide e que outra pessoa fez: o dono é avisado na hora (A6, D-A6-4; P17).
    if (status === 'aguardando_aprovacao' && tool.ownerOnly?.(read.state)) await this.avisarODono(tx, tenantId, tool, id, quem.ator === 'human' ? quem.userId : null);
    auditDetail({
      resourceId: id,
      after: {
        tool: tool.name,
        action: plan.action,
        mode,
        status,
        plan_hash: planHash,
        reserved_micros: plan.reserveMicros,
        ...(volta ? { volta_de: volta.de } : {}),
        ...(tentativa ? { tentativa_de: tentativa.de } : {}),
        ...(recomendacao ? { recommendation_id: recomendacao.id } : {}),
      },
    });
    return id;
  }

  /**
   * A recomendação de que o pedido diz nascer (A4, X3), lida sob a RLS da empresa: a de outra empresa não existe. Ela
   * precisa estar em aberto e ser da conta e da campanha do pedido; a direção é conferida depois, com o plano.
   */
  private async recomendacaoDoPedido(
    tx: Tx,
    tenantId: string,
    id: string,
    pedido: Pick<CreateActionRequest, 'provider' | 'account_id' | 'resource_id'>,
  ): Promise<{ id: string; tool: AcaoSombra }> {
    const r = await tx.execute<{ id: string; tool: AcaoSombra; status: string; provider: string; connected_account_id: string; external_id: string }>(sql`
      select d.id, d.tool, d.status, d.provider, d.connected_account_id, c.external_id
        from liame.shadow_decision d join liame.campaign c on c.id = d.campaign_id
       where d.id = ${id} and d.tenant_id = ${tenantId}`);
    const d = r.rows[0];
    if (!d) throw new AppProblem(404, 'nao-encontrado', 'Não encontramos', 'Recomendação não encontrada nesta empresa.');
    naoLiga(
      alvoDaRecomendacao(
        { tool: d.tool, status: d.status, provider: d.provider, connectedAccountId: d.connected_account_id, campanhaExterna: d.external_id },
        { provider: pedido.provider, accountId: pedido.account_id, resourceId: pedido.resource_id },
      ),
    );
    return { id: d.id, tool: d.tool };
  }

  /**
   * A marca do pedido. Quando o alvo é uma conta conectada, é a marca dela: o pedido não escolhe outra (nem nenhuma),
   * para a política, o envelope, a trava e as flags da marca valerem sempre. No sandbox (conta de mentira), é a do pedido.
   */
  private async marcaDoPedido(tx: Tx, tenantId: string, input: Pick<CreateActionRequest, 'brand_id' | 'account_id'>): Promise<string | null> {
    const pedida = input.brand_id ?? null;
    if (!ehUuid(input.account_id)) return pedida;
    const r = await tx.execute<{ brand_id: string }>(sql`
      select brand_id from liame.connected_account where id = ${input.account_id} and tenant_id = ${tenantId} and disconnected_at is null`);
    const daConta = r.rows[0]?.brand_id;
    // Conta que a empresa não tem: segue como veio, e o conector responde "não existe".
    if (!daConta) return pedida;
    if (pedida && pedida !== daConta) {
      throw new AppProblem(422, 'marca-nao-confere', 'A conta é de outra marca', 'A conta deste pedido pertence a outra marca da empresa. Peça pela marca da conta.');
    }
    return daConta;
  }

  /** Mudar os parâmetros gera plano novo: a aprovação dada ao plano anterior deixa de valer. */
  async update(auth: AuthContext, id: string, input: UpdateActionRequest): Promise<ActionResponse> {
    const tx = currentTx();
    const tenantId = tenantOf(auth);
    const row = await this.lock(tx, tenantId, id);
    if (row.status !== 'aguardando_aprovacao' && row.status !== 'sombra') {
      throw new AppProblem(409, 'acao-nao-altera', 'Não dá para alterar', 'Só se altera um pedido que ainda espera aprovação.');
    }
    // A volta devolve o que estava antes: não tem parâmetro para escolher. Para mudar de ideia, cancela-se a volta.
    if (row.compensates_action_id) throw new AppProblem(409, 'acao-nao-altera', 'Não dá para alterar', 'O pedido de volta não se altera: cancele e peça outra ação.');
    await this.exigirODono(tx, tenantId, auth, row, 'alterar');
    const { tool, connector } = this.resolve(row.tool, row.provider);
    const params = this.manterParamsDoFuncionario(tool, row, this.parseParams(tool, input.params));
    const read = await this.lerNoProvedor(connector, tx, { tenantId, accountId: row.account_id, resourceId: row.resource_id });
    const plan = this.planejar(tool, read.state, params, read.transient);
    const request = { brand_id: row.brand_id, provider: row.provider, account_id: row.account_id, resource_id: row.resource_id, tool: row.tool, params };
    // Quem altera é uma pessoa: o plano novo é avaliado como pedido dela, também no pedido que o funcionário de IA fez.
    const decision = await this.decide(tx, tenantId, row.brand_id, tool, connector, request, plan);
    const { mode, status, reason } = await this.statusFor(decision.mode, { tenantId, userId: auth.userId, ator: 'human' }, row.brand_id, tool);
    const planHash = planHashOf(request, plan, read.version);
    // O pedido que nasceu de uma recomendação e passa a fazer outra coisa (de reduzir para aumentar) deixa de ser dela:
    // a ligação sai, para a prontidão do funcionário não contar o que a pessoa decidiu por conta própria.
    const recomendacao = row.shadow_decision_id !== null && plan.action === row.action ? row.shadow_decision_id : null;

    await this.budget.release(tx, tenantId, id);
    await tx.execute(sql`
      update liame.action_request
         set params = ${JSON.stringify(params)}::jsonb, action = ${plan.action}, budget_impact = ${plan.budgetImpact},
             value_micros = ${plan.valueMicros}, current_value_micros = ${plan.currentValueMicros},
             reserved_micros = ${status === 'sombra' ? 0 : plan.reserveMicros}, before_state = ${JSON.stringify(read.state)}::jsonb,
             before_version = ${read.version}, desired_state = ${JSON.stringify(plan.desiredState)}::jsonb, plan_hash = ${planHash},
             mode = ${mode}, policy_decision = ${JSON.stringify(decision)}::jsonb, status = ${status}, status_reason = ${reason},
             shadow_decision_id = ${recomendacao}, updated_at = now()
       where id = ${id} and tenant_id = ${tenantId}`);
    if (status !== 'sombra') {
      await this.budget.reserve(tx, { tenantId, brandId: row.brand_id, actionId: id, amountMicros: plan.reserveMicros, sobeOGasto: sobeOGasto(connector, plan), provider: connector.provider });
    }
    await advance(tx, { tenantId, kind: 'acao', subjectId: id, ...flowAfterRequest(status, mode, decision, plan.reserveMicros) });
    auditDetail({
      before: { plan_hash: row.plan_hash, params: row.params },
      after: { plan_hash: planHash, params, mode, status, ...(row.shadow_decision_id && !recomendacao ? { recommendation_unlinked: row.shadow_decision_id } : {}) },
    });
    return this.get(auth, id);
  }

  /**
   * Conferir de novo (A5, Y5): lê o recurso na plataforma e guarda no pedido o plano de agora, sem mudar o que foi
   * pedido. Só para a ferramenta cujo plano muda sozinho (`revalidateOnApproval`: a mensagem, que espera a Meta aprovar
   * o modelo ou o teto de gasto caber) e só no pedido que espera aprovação. Com o plano novo, o hash muda: a aprovação
   * dada ao plano anterior deixa de valer, como em alterar. A política não é avaliada de novo: o pedido é o mesmo.
   */
  async recheck(auth: AuthContext, id: string): Promise<ActionResponse> {
    const tx = currentTx();
    const tenantId = tenantOf(auth);
    const row = await this.lock(tx, tenantId, id);
    if (row.status !== 'aguardando_aprovacao') {
      throw new AppProblem(409, 'acao-nao-aguarda', 'Não espera aprovação', 'Este pedido não está esperando aprovação.');
    }
    const { tool, connector } = this.resolve(row.tool, row.provider);
    if (!tool.revalidateOnApproval) {
      throw new AppProblem(409, 'acao-nao-confere', 'Não há o que conferir', 'O plano deste pedido não muda sozinho. Para mudar o pedido, altere-o.');
    }
    const read = await this.lerNoProvedor(connector, tx, { tenantId, accountId: row.account_id, resourceId: row.resource_id });
    const plan = this.planejar(tool, read.state, row.params, read.transient);
    const planHash = await this.guardarOPlanoDeAgora(tx, tenantId, row, connector, read, plan);
    auditDetail({ before: { plan_hash: row.plan_hash }, after: { plan_hash: planHash, changed: planHash !== row.plan_hash, blocked: Boolean(plan.blocked) } });
    return this.get(auth, id);
  }

  /** Guarda no pedido o plano lido agora, quando ele é outro (a reserva acompanha). Devolve o hash do plano de agora. */
  private async guardarOPlanoDeAgora(tx: Tx, tenantId: string, row: ActionRow, connector: Connector, read: ReadResult, plan: ToolPlan): Promise<string> {
    const request = { brand_id: row.brand_id, provider: row.provider, account_id: row.account_id, resource_id: row.resource_id, tool: row.tool, params: row.params };
    const planHash = planHashOf(request, plan, read.version);
    if (planHash === row.plan_hash) return planHash;
    await this.budget.release(tx, tenantId, row.id);
    await tx.execute(sql`
      update liame.action_request
         set action = ${plan.action}, budget_impact = ${plan.budgetImpact}, value_micros = ${plan.valueMicros},
             current_value_micros = ${plan.currentValueMicros}, reserved_micros = ${plan.reserveMicros},
             before_state = ${JSON.stringify(read.state)}::jsonb, before_version = ${read.version},
             desired_state = ${JSON.stringify(plan.desiredState)}::jsonb, plan_hash = ${planHash}, updated_at = now()
       where id = ${row.id} and tenant_id = ${tenantId}`);
    await this.budget.reserve(tx, { tenantId, brandId: row.brand_id, actionId: row.id, amountMicros: plan.reserveMicros, sobeOGasto: sobeOGasto(connector, plan), provider: connector.provider });
    return planHash;
  }

  /**
   * A conferência que o Liame faz sozinho (A5, Y5; P15: "o Liame avisa"): o pedido que espera aprovação COM um
   * impedimento é lido de novo na plataforma, e o plano de agora fica guardado, como em "Conferir de novo". Quem chama
   * é a rotina do worker (`worker/pedidos-que-esperam.ts`), na transação da empresa, sem a sessão de ninguém.
   *
   * O que ela não faz: não aprova, não recusa, não cancela e não avalia a política de novo (o pedido é o mesmo). Com a
   * escrita da conta desligada, nem lê. Quando o impedimento sai, quem pode aprovar recebe um e-mail; quando o motivo
   * só muda (a Meta recusou o modelo, por exemplo), o motivo novo fica no pedido, e a tela o mostra. A auditoria ganha
   * uma linha só quando o plano guardado mudou: conferir e achar tudo igual não deixa rastro a cada volta.
   */
  async conferirPeloSistema(tenantId: string, id: string, agora?: Date): Promise<ConferenciaDoSistema> {
    const tx = currentTx();
    const row = await this.lock(tx, tenantId, id);
    // O relógio de quem chama vale para a marca de "olhado" (V34): é por ela que a rotina não olha de novo antes da hora.
    const instante = agora ? sql`${agora.toISOString()}::timestamptz` : sql`now()`;
    const conferido = () => tx.execute(sql`update liame.action_request set plan_checked_at = ${instante} where id = ${id} and tenant_id = ${tenantId}`);
    const tool = TOOLS[row.tool];
    const connector = CONNECTORS[row.provider];
    const antes = row.status === 'aguardando_aprovacao' && row.before_state ? (tool?.blockedBy?.(row.before_state) ?? null) : null;
    // Saiu da fila, alguém já conferiu (não há mais impedimento) ou a ferramenta não tem plano que mude sozinho.
    if (!tool?.revalidateOnApproval || !connector || !tool.providers.includes(row.provider) || !antes) {
      await conferido();
      return { resultado: 'fora' };
    }
    // As flags do conector para o recurso (A6, Z5: o post no Perfil no Google pede duas) e a da ferramenta (A6, Z11: o
    // comentário), todas ligadas.
    for (const flag of [...flagsDeEscrita(connector, row.resource_id), tool.flag]) {
      if (flag && !(await this.flags.isEnabled(flag, this.flags.context({ tenantId, brandId: row.brand_id, accountId: row.account_id })))) {
        await conferido();
        return { resultado: 'desligada' };
      }
    }
    let read: ReadResult;
    let plan: ToolPlan;
    try {
      read = await this.lerNoProvedor(connector, tx, { tenantId, accountId: row.account_id, resourceId: row.resource_id });
      plan = this.planejar(tool, read.state, row.params, read.transient);
    } catch (err) {
      // A plataforma não respondeu, a autorização caiu ou o recurso não está mais como o pedido precisa: fica para a
      // próxima volta, com o motivo (quem abre o pedido e confere pelo botão vê a mesma frase).
      if (!(err instanceof AppProblem)) throw err;
      await conferido();
      return { resultado: 'sem-leitura', motivo: `${err.code}: ${err.detail}` };
    }
    const planHash = await this.guardarOPlanoDeAgora(tx, tenantId, row, connector, read, plan);
    await conferido();
    const depois = plan.blocked ?? null;
    const mudou = planHash !== row.plan_hash;
    if (mudou || !depois) {
      await writeAudit(tx, {
        tenantId,
        actorType: 'system',
        actorId: null,
        actorLabel: 'Liame (conferência do pedido)',
        action: 'acao.conferir',
        resourceType: 'action_request',
        resourceId: id,
        before: { plan_hash: row.plan_hash, blocked: true },
        after: { plan_hash: planHash, changed: mudou, blocked: Boolean(depois) },
        tool: row.tool,
        traceId: activeTraceId(),
        origin: 'worker',
      });
    }
    if (depois) return { resultado: 'continua', mudou };
    return { resultado: 'liberou', avisados: await this.avisarQueLiberou(tx, tenantId, row, read.state, antes) };
  }

  /**
   * O e-mail de "já pode ser aprovada", para quem pode aprovar na empresa (`acoes.aprovar`), depois do commit. Hoje só
   * o envio de mensagem tem plano que muda sozinho; para outra ferramenta, não há texto, e ninguém é avisado.
   */
  private async avisarQueLiberou(tx: Tx, tenantId: string, row: ActionRow, estado: ResourceState, antes: string): Promise<number> {
    if (row.tool !== 'mensagem_disparar') return 0;
    const lido = EstadoDaMensagem.safeParse(estado);
    const nome = lido.success && lido.data.nome ? lido.data.nome : 'sem nome';
    const aviso = avisoDeMensagemLiberada({ nome, antes, link: `${this.config.appUrl}/aprovacoes?pedido=${row.id}` });
    const pessoas = await pessoasQuePodem(tx, { tenantId, permissao: 'acoes.aprovar' });
    for (const { email } of pessoas) afterCommit(() => this.mailer.send({ to: email, subject: aviso.subject, text: aviso.text }));
    return pessoas.length;
  }

  /**
   * Aprovar (ADR-007, ADR-017): código do app agora, para o plano que a pessoa viu. Basta sozinha quando o
   * limite dela cobre o valor; acima disso (ou se o modo é ESCALATE), falta o dono.
   */
  async approve(auth: AuthContext, id: string, input: ApproveActionRequest): Promise<ActionResponse> {
    const tx = currentTx();
    const tenantId = tenantOf(auth);
    const row = await this.lock(tx, tenantId, id);
    if (row.status !== 'aguardando_aprovacao') {
      throw new AppProblem(409, 'acao-nao-aguarda', 'Não espera aprovação', 'Este pedido não está esperando aprovação.');
    }
    if (row.plan_hash !== input.plan_hash) {
      throw new AppProblem(409, 'plano-mudou', 'O plano mudou', 'O pedido foi alterado depois que você abriu. Confira o plano novo e aprove de novo.');
    }
    // A peça de um calendário que ainda espera a aprovação, recusado, cancelado, ou de um item tirado dele (PC13: só com a
    // função `criacao_ia` uma peça nasce assim) não sai por aqui: a aprovação é a única do plano, e o plano que saiu não
    // vira post.
    const fora = await this.pecaForaDoCalendario(tx, tenantId, [row]);
    if (fora.has(row.id)) {
      throw new AppProblem(409, 'peca-fora-do-calendario', 'Aprove pelo plano', 'Esta peça é de um calendário que ainda espera a aprovação, ou que saiu do caminho: ela se aprova pelo "Aprovar e agendar" do plano.');
    }
    // Antes do código do app: quem não pode decidir este pedido não gasta um código nele.
    await this.exigirODono(tx, tenantId, auth, row, 'aprovar');
    // O plano de uma mensagem muda sozinho na plataforma: a pessoa aprova o de agora (A5, Y5). Antes do código do app,
    // para ela não gastar um código num pedido que ainda não pode ser aprovado.
    if (TOOLS[row.tool]?.revalidateOnApproval) await this.conferirOPlanoDeAgora(tx, tenantId, row);
    await this.confirmacao.confirmar(tx, auth.userId, input);

    const m = await tx.execute<{ role_key: string; approve_limit_micros: string | null }>(sql`
      select role_key, approve_limit_micros from liame.membership
       where tenant_id = ${tenantId} and user_id = ${auth.userId} and revoked_at is null`);
    const role = m.rows[0]?.role_key ?? auth.roleKey ?? '';
    const limit = micros(m.rows[0]?.approve_limit_micros ?? null);
    const amount = Number(row.reserved_micros);
    const sufficient = role === 'dono' || (row.mode !== 'ESCALATE' && (limit === null || amount <= limit));
    try {
      await tx.execute(sql`
        insert into liame.approval (id, tenant_id, action_request_id, plan_hash, approved_by, approver_role, approver_limit_micros, sufficient, method)
        values (${uuidv7()}, ${tenantId}, ${id}, ${row.plan_hash}, ${auth.userId}, ${role}, ${limit}, ${sufficient}, 'totp')`);
    } catch (err) {
      if ((err as { cause?: { code?: string } }).cause?.code === '23505') {
        throw new AppProblem(409, 'ja-aprovou', 'Você já aprovou', 'Sua aprovação para este plano já está registrada.');
      }
      throw err;
    }
    if (sufficient) {
      // O pedido que tem hora para sair (A6, Z5b: o post, D-A6-8) espera por ela no próprio trilho: o executor só pega
      // o aprovado quando a `next_attempt_at` chega. Sem hora, ele executa como sempre.
      const quando = await this.horaDeExecutar(tx, tenantId, row);
      await tx.execute(sql`
        update liame.action_request set status = 'aprovada', status_reason = null, next_attempt_at = ${quando ? quando.toISOString() : null}::timestamptz, updated_at = now()
         where id = ${id}`);
      await advance(tx, {
        tenantId,
        kind: 'acao',
        subjectId: id,
        steps: [
          { name: 'aprovacao', status: 'concluido', output: { plan_hash: row.plan_hash, approved_by: auth.userId } },
          { name: 'execucao', status: 'aguardando' },
        ],
        run: 'em_andamento',
      });
      await emitEvent(tx, { tenantId, type: 'liame.action.approved', subject: id, data: { action_id: id, plan_hash: row.plan_hash } });
    } else {
      await this.notifyOwners(tx, tenantId, row, auth.name);
    }
    auditDetail({ after: { plan_hash: row.plan_hash, sufficient, amount_micros: amount } });
    return this.get(auth, id);
  }

  /**
   * Aprovar vários com uma confirmação só (A6, Z11, parte 2c-2; P38, D-A6-93 e D-A6-97). Tudo ou nada: cada pedido é
   * conferido como na aprovação de um (espera a aprovação, o plano é o que a pessoa viu) e pela regra do lote
   * (`foraDoLote`, pelo tipo do comentário que o Liame guarda agora e, desde a PC6, parte 1, pela peça de um plano de
   * conteúdo aprovado: D-PC-3 e D-PC-25), TUDO antes da confirmação; com um item que não serve, nenhum é aprovado e a
   * confirmação não é gasta. Os pedidos são travados em ordem de id (dois lotes com pedidos em comum não se travam um ao
   * outro).
   */
  async approveBatch(auth: AuthContext, input: ApproveActionsBatchRequest): Promise<ActionResponse[]> {
    const tx = currentTx();
    const tenantId = tenantOf(auth);
    const ids = input.items.map((i) => i.id);
    if (new Set(ids).size !== ids.length) throw new AppProblem(400, 'lote-repetido', 'Pedido repetido no lote', 'Cada pedido entra no lote uma vez só.');
    const rows = (await tx.execute<ActionRow>(sql`select * from liame.action_request where tenant_id = ${tenantId} and id in ${ids} order by id for update`)).rows;
    const porId = new Map(rows.map((r) => [r.id, r]));
    const tipos = await this.tiposDosComentarios(tx, tenantId, rows);
    const pecas = await this.pecasDePlanosAprovados(tx, tenantId, rows);
    const m = await tx.execute<{ role_key: string; approve_limit_micros: string | null }>(sql`
      select role_key, approve_limit_micros from liame.membership
       where tenant_id = ${tenantId} and user_id = ${auth.userId} and revoked_at is null`);
    const role = m.rows[0]?.role_key ?? auth.roleKey ?? '';
    const limit = micros(m.rows[0]?.approve_limit_micros ?? null);
    const basta = (row: ActionRow) => role === 'dono' || (row.mode !== 'ESCALATE' && (limit === null || Number(row.reserved_micros) <= limit));

    const errors: FieldError[] = [];
    input.items.forEach((item, i) => {
      const row = porId.get(item.id);
      const motivo = !row
        ? 'pedido não encontrado nesta empresa'
        : row.status !== 'aguardando_aprovacao'
          ? 'não espera mais aprovação'
          : row.plan_hash !== item.plan_hash
            ? 'o pedido mudou depois que você abriu: confira o plano novo'
            : (foraDoLote(row.tool, tipos.get(row.id), pecas.has(row.id)) ?? (basta(row) ? null : 'precisa também do dono: aprove este pedido sozinho'));
      if (motivo) errors.push({ path: `items.${i}`, message: motivo });
    });
    if (errors.length) {
      const quantos = errors.length === 1 ? 'Um pedido do lote não pode ser aprovado assim' : `${errors.length} pedidos do lote não podem ser aprovados assim`;
      throw new AppProblem(409, 'lote-recusado', 'O lote não foi aprovado', `${quantos}: nenhum foi aprovado, e a confirmação não foi usada. Tire o pedido do lote ou decida-o sozinho.`, {}, errors);
    }
    await this.confirmacao.confirmar(tx, auth.userId, input);

    await this.registrarAprovacoes(
      tx,
      auth,
      input.items.map((item) => porId.get(item.id)!),
      { role, limit },
      { lote: true },
    );
    auditDetail({ after: { lote: input.items.map((i) => ({ id: i.id, plan_hash: i.plan_hash })) } });
    const aprovados = (await tx.execute<ActionRow>(sql`select * from liame.action_request where tenant_id = ${tenantId} and id in ${ids}`)).rows;
    const [approvals, flows, ap] = [await this.approvalsOf(tx, ids), await workflowOf(tx, 'acao', ids), await this.apresentacaoDe(tx, aprovados, veVendas(auth))];
    const resposta = new Map(aprovados.map((row) => [row.id, toResponse(row, approvals, flows.get(row.id) ?? null, ap)]));
    return ids.map((id) => resposta.get(id)!);
  }

  /**
   * Os pedidos de publicar post que são a peça pronta de um item de um plano de conteúdo aprovado (PC6, parte 1; D-PC-3 e
   * D-PC-25): o post é o da peça (`content_plan_item.post_id`), o pedido é o de agora do post (`social_post.action_id`; o
   * de antes de mudar a hora não conta), o item segue no calendário aprovado e o plano, `aprovado`. Os outros pedidos de
   * post (de uma pessoa, da pauta) ficam fora do lote.
   */
  private async pecasDePlanosAprovados(tx: Tx, tenantId: string, rows: ActionRow[]): Promise<Set<string>> {
    const doPost = rows.filter((r) => r.tool === 'post_publicar').map((r) => r.id);
    if (!doPost.length) return new Set();
    const r = await tx.execute<{ action_id: string }>(sql`
      select p.action_id from liame.social_post p
        join liame.content_plan_item i on i.post_id = p.id and i.tenant_id = p.tenant_id
        join liame.content_plan c on c.id = i.plan_id and c.tenant_id = i.tenant_id
       where p.tenant_id = ${tenantId} and p.action_id in ${doPost}
         and i.status = 'aprovado' and i.piece_status = 'pronta' and c.status = 'aprovado'`);
    return new Set(r.rows.map((l) => l.action_id));
  }

  /**
   * Os pedidos de publicar post que são a peça de um item fora do calendário aprovado (PC13): o calendário ainda espera a
   * aprovação (`proposto`), foi recusado ou cancelado, ou o item foi tirado dele. Só com a função `criacao_ia` uma peça
   * nasce assim (sem ela, a peça só existe no calendário aprovado, e o item aprovado não é tirado): a trava não muda nada
   * para quem não tem a função.
   */
  private async pecaForaDoCalendario(tx: Tx, tenantId: string, rows: ActionRow[]): Promise<Set<string>> {
    const doPost = rows.filter((r) => r.tool === 'post_publicar').map((r) => r.id);
    if (!doPost.length) return new Set();
    const r = await tx.execute<{ action_id: string }>(sql`
      select p.action_id from liame.social_post p
        join liame.content_plan_item i on i.post_id = p.id and i.tenant_id = p.tenant_id
        join liame.content_plan c on c.id = i.plan_id and c.tenant_id = i.tenant_id
       where p.tenant_id = ${tenantId} and p.action_id in ${doPost}
         and (c.status in ('proposto', 'recusado', 'cancelado') or i.status = 'tirado')`);
    return new Set(r.rows.map((l) => l.action_id));
  }

  /** Registra a aprovação de cada pedido já conferido: a aprovação, a hora de sair, o fluxo e o evento (o lote e o plano). */
  private async registrarAprovacoes(tx: Tx, auth: AuthContext, rows: readonly ActionRow[], quem: { role: string; limit: number | null }, marca: Record<string, boolean>): Promise<void> {
    const tenantId = tenantOf(auth);
    for (const row of rows) {
      await tx.execute(sql`
        insert into liame.approval (id, tenant_id, action_request_id, plan_hash, approved_by, approver_role, approver_limit_micros, sufficient, method)
        values (${uuidv7()}, ${tenantId}, ${row.id}, ${row.plan_hash}, ${auth.userId}, ${quem.role}, ${quem.limit}, true, 'totp')`);
      const quando = await this.horaDeExecutar(tx, tenantId, row);
      await tx.execute(sql`
        update liame.action_request set status = 'aprovada', status_reason = null, next_attempt_at = ${quando ? quando.toISOString() : null}::timestamptz, updated_at = now()
         where id = ${row.id}`);
      await advance(tx, {
        tenantId,
        kind: 'acao',
        subjectId: row.id,
        steps: [
          { name: 'aprovacao', status: 'concluido', output: { plan_hash: row.plan_hash, approved_by: auth.userId, ...marca } },
          { name: 'execucao', status: 'aguardando' },
        ],
        run: 'em_andamento',
      });
      await emitEvent(tx, { tenantId, type: 'liame.action.approved', subject: row.id, data: { action_id: row.id, plan_hash: row.plan_hash } });
    }
  }

  /**
   * "Aprovar e agendar N itens" (PC13; D-PC-76, §18.7): os pedidos das peças prontas de um plano, com uma confirmação só,
   * pela MESMA confirmação do lote (`confirmacao.confirmar`: a chave de acesso ou o código do app). Quem chama
   * (`PlanoDeConteudoService.aprovarEAgendar`) já travou o plano e os itens e conferiu o que é do plano; os motivos dele
   * chegam em `errosAntes`. Aqui, cada pedido como no lote: espera a aprovação, o `plan_hash` é o que a pessoa viu e a
   * pessoa basta sozinha. Tudo antes da confirmação: com um motivo, nada é aprovado, a confirmação não é gasta e volta 409
   * `itens-recusados` com o motivo de cada item no caminho dele (`items.<posição>`). Os pedidos são travados em ordem de id.
   */
  async aprovarPecasDoPlano(
    auth: AuthContext,
    pedidos: ReadonlyArray<{ id: string; plan_hash: string; path: string }>,
    prova: ProvaDaPessoa,
    errosAntes: readonly FieldError[],
  ): Promise<void> {
    const tx = currentTx();
    const tenantId = tenantOf(auth);
    const ids = pedidos.map((p) => p.id);
    const rows = ids.length ? (await tx.execute<ActionRow>(sql`select * from liame.action_request where tenant_id = ${tenantId} and id in ${ids} order by id for update`)).rows : [];
    const porId = new Map(rows.map((r) => [r.id, r]));
    const m = await tx.execute<{ role_key: string; approve_limit_micros: string | null }>(sql`
      select role_key, approve_limit_micros from liame.membership
       where tenant_id = ${tenantId} and user_id = ${auth.userId} and revoked_at is null`);
    const role = m.rows[0]?.role_key ?? auth.roleKey ?? '';
    const limit = micros(m.rows[0]?.approve_limit_micros ?? null);
    const basta = (row: ActionRow) => role === 'dono' || (row.mode !== 'ESCALATE' && (limit === null || Number(row.reserved_micros) <= limit));
    const errors: FieldError[] = [...errosAntes];
    for (const p of pedidos) {
      const row = porId.get(p.id);
      const motivo = !row
        ? 'pedido não encontrado nesta empresa'
        : row.status !== 'aguardando_aprovacao'
          ? 'não espera mais aprovação'
          : row.plan_hash !== p.plan_hash
            ? 'a peça mudou depois que você abriu: confira de novo'
            : basta(row)
              ? null
              : 'precisa também do dono: aprove este pedido sozinho';
      if (motivo) errors.push({ path: p.path, message: motivo });
    }
    if (errors.length) {
      const posicao = (e: FieldError) => Number(e.path.split('.')[1] ?? 0);
      errors.sort((a, b) => posicao(a) - posicao(b));
      const quantos = errors.length === 1 ? 'Um item não pode ser aprovado assim' : `${errors.length} itens não podem ser aprovados assim`;
      throw new AppProblem(409, 'itens-recusados', 'Nada foi agendado', `${quantos}: nenhum foi agendado, e a confirmação não foi usada. Confira os itens e aprove de novo.`, {}, errors);
    }
    if (!rows.length) return;
    await this.confirmacao.confirmar(tx, auth.userId, prova);
    await this.registrarAprovacoes(
      tx,
      auth,
      pedidos.map((p) => porId.get(p.id)!),
      { role, limit },
      { plano_unico: true },
    );
  }

  /**
   * O tipo que o Liame guarda agora do comentário de cada pedido sobre um comentário, pelo id do pedido (nulo = ainda
   * não decidido); o pedido cujo comentário não está mais guardado fica fora do mapa.
   */
  private async tiposDosComentarios(tx: Tx, tenantId: string, rows: ActionRow[]): Promise<Map<string, string | null>> {
    const alvos = rows.flatMap((r) => {
      const id = comentarioDoPedido(r);
      return id ? [{ pedido: r.id, conta: r.account_id, id }] : [];
    });
    const tipos = new Map<string, string | null>();
    if (!alvos.length) return tipos;
    const lidos = await tx.execute<{ conta: string; comment_id: string; kind: string | null }>(sql`
      select c.connected_account_id::text as conta, c.comment_id, c.kind from liame.social_comment c
       where c.tenant_id = ${tenantId} and c.connected_account_id::text in ${[...new Set(alvos.map((a) => a.conta))]}
         and c.comment_id in ${[...new Set(alvos.map((a) => a.id))]} and c.parent_comment_id is null`);
    const porComentario = new Map(lidos.rows.map((l) => [`${l.conta}:${l.comment_id}`, l.kind]));
    for (const a of alvos) {
      const chave = `${a.conta}:${a.id}`;
      if (porComentario.has(chave)) tipos.set(a.pedido, porComentario.get(chave) ?? null);
    }
    return tipos;
  }

  /** A hora em que o pedido aprovado executa, pela ferramenta (`executeAt`), no fuso da empresa; nula = na hora. */
  private async horaDeExecutar(tx: Tx, tenantId: string, row: ActionRow): Promise<Date | null> {
    const tool = TOOLS[row.tool];
    if (!tool?.executeAt) return null;
    const r = await tx.execute<{ timezone: string | null }>(sql`select timezone from liame.organization where id = ${tenantId}`);
    return tool.executeAt(row.before_state ?? {}, new Date(), r.rows[0]?.timezone ?? 'America/Sao_Paulo');
  }

  /**
   * A aprovação que lê o recurso de novo (A5, Y5: a mensagem de WhatsApp; `revalidateOnApproval`). O plano guardado no
   * pedido é o da hora em que ele foi feito ou conferido, e a plataforma pode ter mudado desde então. Com um
   * impedimento, ninguém aprova: o pedido espera. Com o plano diferente do que a pessoa viu, ela confere o de agora
   * (alterar o pedido com os mesmos parâmetros lê e guarda o plano novo) e aprova de novo.
   */
  private async conferirOPlanoDeAgora(tx: Tx, tenantId: string, row: ActionRow): Promise<void> {
    const { tool, connector } = this.resolve(row.tool, row.provider);
    const read = await this.lerNoProvedor(connector, tx, { tenantId, accountId: row.account_id, resourceId: row.resource_id });
    const plan = this.planejar(tool, read.state, row.params, read.transient);
    if (plan.blocked) throw new AppProblem(409, 'pedido-impedido', 'Ainda não dá para aprovar', plan.blocked);
    const request = { brand_id: row.brand_id, provider: row.provider, account_id: row.account_id, resource_id: row.resource_id, tool: row.tool, params: row.params };
    if (planHashOf(request, plan, read.version) !== row.plan_hash) {
      throw new AppProblem(409, 'plano-mudou', 'O plano mudou', 'O plano deste pedido mudou na plataforma depois que ele foi feito. Confira o plano de agora e aprove de novo.');
    }
  }

  /**
   * Recusar (quem pode aprovar): o pedido sai da fila, a reserva volta ao envelope e nada é executado. O motivo
   * fica no pedido, com o nome de quem recusou, e na auditoria. Não pede o código do app: recusar não executa nada.
   */
  async reject(auth: AuthContext, id: string, input: RejectActionRequest): Promise<ActionResponse> {
    const tx = currentTx();
    const tenantId = tenantOf(auth);
    const row = await this.lock(tx, tenantId, id);
    if (row.status !== 'aguardando_aprovacao') {
      throw new AppProblem(409, 'acao-nao-aguarda', 'Não espera aprovação', 'Este pedido não está esperando aprovação.');
    }
    if (row.plan_hash !== input.plan_hash) {
      throw new AppProblem(409, 'plano-mudou', 'O plano mudou', 'O pedido foi alterado depois que você abriu. Confira o plano novo antes de recusar.');
    }
    await this.exigirODono(tx, tenantId, auth, row, 'recusar');
    const motivo = `${PREFIXO_RECUSA}${auth.name}: ${input.reason}`;
    await tx.execute(sql`update liame.action_request set status = 'cancelada', status_reason = ${motivo}, updated_at = now() where id = ${id}`);
    const released = await this.budget.release(tx, tenantId, id);
    await advance(tx, {
      tenantId,
      kind: 'acao',
      subjectId: id,
      steps: [
        { name: 'aprovacao', status: 'falhou', output: { motivo: 'recusada', por: auth.userId } },
        { name: 'execucao', status: 'pulado', output: { motivo: 'recusada' } },
      ],
      run: 'cancelado',
    });
    await emitEvent(tx, { tenantId, type: 'liame.action.cancelled', subject: id, data: { action_id: id, rejected: true } });
    auditDetail({ before: { status: row.status, plan_hash: row.plan_hash }, after: { status: 'cancelada', recusada: true, reason: input.reason, released_micros: released } });
    return this.get(auth, id);
  }

  /**
   * Cancela o pedido que ainda não executou. `motivo`: o que fica no pedido (A6, Z5d: o post que mudou de hora troca o
   * pedido aprovado por um novo, aprovado de novo; o antigo fica cancelado com a hora nova no motivo).
   */
  async cancel(auth: AuthContext, id: string, motivo = 'cancelada por quem opera'): Promise<ActionResponse> {
    const tx = currentTx();
    const tenantId = tenantOf(auth);
    const row = await this.lock(tx, tenantId, id);
    if (!['sombra', 'aguardando_aprovacao', 'aprovada'].includes(row.status)) {
      throw new AppProblem(409, 'acao-nao-cancela', 'Não dá para cancelar', 'A ação já está em execução ou terminou.');
    }
    // O post aprovado que já começou a sair (a Meta preparando o vídeo): ela já recebeu, e cancelar mentiria (ERR-207).
    if ((row.tool === 'post_publicar' || row.tool === 'post_tentar_de_novo') && (await postComCanalSaindo(tx, tenantId, id))) {
      throw new AppProblem(
        409,
        'post-saindo',
        'O post já está saindo',
        'A Meta já recebeu o post e está preparando para publicar: não dá mais para cancelar. Depois que ele sair, dá para apagar das redes.',
      );
    }
    await tx.execute(sql`update liame.action_request set status = 'cancelada', status_reason = ${motivo}, updated_at = now() where id = ${id}`);
    const released = await this.budget.release(tx, tenantId, id);
    await advance(tx, { tenantId, kind: 'acao', subjectId: id, steps: [{ name: 'execucao', status: 'pulado', output: { motivo: 'cancelada' } }], run: 'cancelado' });
    await emitEvent(tx, { tenantId, type: 'liame.action.cancelled', subject: id, data: { action_id: id } });
    auditDetail({ before: { status: row.status }, after: { status: 'cancelada', released_micros: released } });
    return this.get(auth, id);
  }

  async list(auth: AuthContext, status?: ActionStatus): Promise<ActionResponse[]> {
    const tx = currentTx();
    const r = await tx.execute<ActionRow>(sql`
      select * from liame.action_request where tenant_id = ${tenantOf(auth)} ${status ? sql`and status = ${status}` : sql``}
       order by created_at desc limit 100`);
    const ids = r.rows.map((x) => x.id);
    const [approvals, flows, ap] = [await this.approvalsOf(tx, ids), await workflowOf(tx, 'acao', ids), await this.apresentacaoDe(tx, r.rows, veVendas(auth))];
    return r.rows.map((row) => toResponse(row, approvals, flows.get(row.id) ?? null, ap));
  }

  async get(auth: AuthContext, id: string): Promise<ActionResponse> {
    const tx = currentTx();
    const r = await tx.execute<ActionRow>(sql`select * from liame.action_request where id = ${id} and tenant_id = ${tenantOf(auth)}`);
    const row = r.rows[0];
    if (!row) throw notFound();
    return toResponse(row, await this.approvalsOf(tx, [id]), (await workflowOf(tx, 'acao', [id])).get(id) ?? null, await this.apresentacaoDe(tx, [row], veVendas(auth)));
  }

  // ------------------------------------------------------------------ sandbox

  async putSandbox(auth: AuthContext, input: SandboxResourceRequest): Promise<SandboxResourceResponse> {
    const tenantId = tenantOf(auth);
    const r = await currentTx().execute<{ state: Record<string, unknown>; version: number }>(sql`
      insert into liame.sandbox_resource (tenant_id, account_id, resource_id, state)
      values (${tenantId}, ${input.account_id}, ${input.resource_id}, ${JSON.stringify(input.state)}::jsonb)
      on conflict (tenant_id, account_id, resource_id)
        do update set state = excluded.state, version = liame.sandbox_resource.version + 1, updated_at = now()
      returning state, version`);
    auditDetail({ resourceId: `${input.account_id}/${input.resource_id}` });
    return { account_id: input.account_id, resource_id: input.resource_id, state: r.rows[0]!.state, version: r.rows[0]!.version };
  }

  // ------------------------------------------------------------------ apoio

  private resolve(toolName: string, provider: string): { tool: ToolDefinition; connector: Connector } {
    const tool = TOOLS[toolName];
    if (!tool) throw new AppProblem(400, 'ferramenta-desconhecida', 'Ferramenta desconhecida', `Não existe a ferramenta "${toolName}".`);
    const connector = CONNECTORS[provider];
    if (!connector || !tool.providers.includes(provider)) {
      throw new AppProblem(400, 'provedor-nao-suportado', 'Provedor não suportado', `A ferramenta ${tool.name} não atende o provedor "${provider}".`);
    }
    return { tool, connector };
  }

  /**
   * O plano da ferramenta; o que ela recusa pelo estado do recurso (`PlanoRecusado`) volta como 422, com o motivo.
   * `context` é o que o conector leu junto e o pedido não guarda (`ReadResult.transient`): só o plano o vê.
   */
  private planejar(tool: ToolDefinition, before: ResourceState, params: Record<string, unknown>, context?: ResourceState | null): ToolPlan {
    try {
      return tool.plan(before, params, context ?? null);
    } catch (err) {
      if (err instanceof PlanoRecusado) throw new AppProblem(422, 'plano-recusado', 'Não dá para pedir isto', err.message);
      throw err;
    }
  }

  private parseParams(tool: ToolDefinition, params: Record<string, unknown>): Record<string, unknown> {
    const parsed = tool.params.safeParse(params);
    if (!parsed.success) {
      throw new ValidationProblem(issuesToErrors(parsed.error.issues).map((e) => ({ ...e, path: `params.${e.path}` })));
    }
    return parsed.data;
  }

  /** O pedido de uma pessoa não traz o que só o funcionário de IA preenche (`agentParams`; A6, Z6: as sugestões). */
  private semParamsDoFuncionario(tool: ToolDefinition, params: Record<string, unknown>): void {
    const doFuncionario = (tool.agentParams ?? []).filter((k) => params[k] !== undefined);
    if (doFuncionario.length) throw new ValidationProblem(doFuncionario.map((k) => ({ path: `params.${k}`, message: 'Só o funcionário de IA preenche este campo.' })));
  }

  /**
   * Alterar um pedido mantém o que só o funcionário de IA preenche (`agentParams`): vale o que está no pedido. A pessoa
   * pode mandar de volta o mesmo valor; outro é recusado, como no pedido novo. A comparação é pelo JSON canônico (a
   * coluna `jsonb` devolve as chaves em outra ordem).
   */
  private manterParamsDoFuncionario(tool: ToolDefinition, row: Pick<ActionRow, 'params'>, params: Record<string, unknown>): Record<string, unknown> {
    const chaves = tool.agentParams ?? [];
    if (!chaves.length) return params;
    const mantidos: Record<string, unknown> = { ...params };
    const recusados: string[] = [];
    for (const k of chaves) {
      const doPedido = row.params[k];
      if (params[k] !== undefined && (doPedido === undefined || canonicalJson(params[k]) !== canonicalJson(doPedido))) recusados.push(k);
      if (doPedido === undefined) delete mantidos[k];
      else mantidos[k] = doPedido;
    }
    if (recusados.length) {
      throw new ValidationProblem(recusados.map((k) => ({ path: `params.${k}`, message: 'Só o funcionário de IA preenche este campo: ao alterar o pedido, ele fica como estava.' })));
    }
    return this.parseParams(tool, mantidos);
  }

  private async assertNotStopped(tx: Tx, target: Parameters<KillSwitchService['check']>[1]): Promise<void> {
    const stop = await this.switches.check(tx, target);
    if (stop) {
      throw new AppProblem(423, 'parada-acionada', 'Execução parada', `Há uma trava ativa (nível ${stop.level}): ${stop.reason}`);
    }
  }

  private async assertWriteEnabled(
    quem: Solicitante,
    connector: Connector,
    brandId: string | null,
    accountId: string,
    resourceId: string,
    tool?: ToolDefinition,
  ): Promise<void> {
    const contexto = this.flags.context({ tenantId: quem.tenantId, userId: quem.userId, brandId, accountId });
    // As flags do conector para o recurso, todas ligadas (A6, Z5: o post no Perfil no Google pede a dos posts e a do Perfil).
    for (const flag of flagsDeEscrita(connector, resourceId)) {
      if (!(await this.flags.isEnabled(flag, contexto))) {
        throw new AppProblem(403, 'escrita-desligada', 'Escrita desligada', `A escrita em ${connector.provider} não está liberada para esta conta.`);
      }
    }
    // A flag da ferramenta, além da do conector (A6, Z11: responder e ocultar comentários).
    if (tool?.flag && !(await this.flags.isEnabled(tool.flag, contexto))) {
      throw new AppProblem(403, 'escrita-desligada', 'Escrita desligada', `A ação ${tool.name} não está liberada para esta conta.`);
    }
  }

  /**
   * Lê o estado do recurso no provedor. Com conector de plataforma (Meta), a leitura é uma chamada de verdade e pode
   * falhar: cada falha vira um problema que a pessoa entende, em vez de um erro interno.
   */
  private async lerNoProvedor(connector: Connector, tx: Tx, ref: ResourceRef): Promise<ReadResult> {
    let read: ReadResult | null;
    try {
      read = await connector.read(tx, ref);
    } catch (err) {
      throw problemaDaLeitura(connector.provider, err) ?? err;
    }
    if (!read) throw recursoNaoEncontrado();
    return read;
  }

  /**
   * No provedor que gasta dinheiro de mídia de verdade (a Meta), aumentar a verba ou voltar a gastar pede dois limites
   * que só a empresa define (A4, D-A4-13 e D-A4-19): o teto por campanha e o teto do mês. Sem eles, o pedido é negado,
   * em vez de seguir sem limite. A volta de uma ação fica fora do teto por campanha (devolve o valor de antes), mas não
   * do teto do mês.
   */
  private async exigirLimitesDaEmpresa(tx: Tx, tenantId: string, brandId: string | null, connector: Connector, plan: ToolPlan, policies: LoadedPolicy[], volta: boolean): Promise<void> {
    if (!connector.requiresSpendLimits || (plan.budgetImpact !== 'increase' && plan.budgetImpact !== 'new_spend')) return;
    const aumento = plan.budgetImpact === 'increase' && !volta;
    const osDois = `Para aumentar a verba, a empresa precisa definir antes o teto do mês e o teto por campanha. Reduzir e pausar não dependem deles. ${ONDE_SE_DEFINE}`;
    if (aumento) {
      const temTeto = policies.some(
        (p) =>
          p.source !== 'platform' &&
          p.document.rules.some((r) => r.type === 'max_value' && actionMatches(r.action, plan.action) && (!r.provider || r.provider === connector.provider)),
      );
      if (!temTeto) throw new AppProblem(422, 'teto-nao-definido', 'Falta o teto por campanha', osDois);
    }
    const envelope = await tx.execute(sql`select 1 from liame.budget_policy where tenant_id = ${tenantId} and (brand_id is null or brand_id = ${brandId}) limit 1`);
    if (!envelope.rows[0]) {
      const so = volta
        ? 'Para desfazer esta ação, a empresa precisa definir antes o teto do mês: a volta faz o gasto subir.'
        : 'Para retomar, a empresa precisa definir antes o teto do mês. Reduzir e pausar não dependem dele.';
      throw new AppProblem(422, 'envelope-nao-definido', 'Falta o teto do mês', aumento ? osDois : `${so} ${ONDE_SE_DEFINE}`);
    }
  }

  /**
   * As execuções recentes que contam para cada regra de frequência que vale para a ação: as ações do padrão da regra
   * (`orcamento.*` conta aumentar e reduzir), na janela dela, na conta ou só no mesmo recurso (`per`).
   */
  private async execucoesRecentes(
    tx: Tx,
    tenantId: string,
    policies: LoadedPolicy[],
    alvo: { provider: string; account_id: string; resource_id: string },
    action: string,
  ): Promise<Map<PolicyRule, number>> {
    const recent = new Map<PolicyRule, number>();
    for (const rule of rateLimitsFor(policies, { action, provider: alvo.provider })) {
      const daAcao = !rule.action ? sql`` : rule.action.endsWith('.*') ? sql`and starts_with(action, ${rule.action.slice(0, -1)})` : sql`and action = ${rule.action}`;
      const doRecurso = rule.per === 'resource' ? sql`and resource_id = ${alvo.resource_id}` : sql``;
      const r = await tx.execute<{ n: number }>(sql`
        select count(*)::int as n from liame.action_request
         where tenant_id = ${tenantId} and provider = ${alvo.provider} and account_id = ${alvo.account_id} ${doRecurso} ${daAcao}
           and status in ('executada', 'executando', 'aprovada') and updated_at > now() - make_interval(mins => ${rule.window_minutes})`);
      recent.set(rule, r.rows[0]?.n ?? 0);
    }
    return recent;
  }

  /** Política (plataforma + empresa + marca) com a contagem recente para os limites de frequência. */
  private async decide(
    tx: Tx,
    tenantId: string,
    brandId: string | null,
    tool: ToolDefinition,
    connector: Connector,
    input: { provider: string; account_id: string; resource_id: string },
    plan: ToolPlan,
    volta = false,
    ator: Solicitante['ator'] = 'human',
  ): Promise<PolicyDecision> {
    const { policies, timezone } = await this.policies.load(tx, tenantId, brandId);
    await this.exigirLimitesDaEmpresa(tx, tenantId, brandId, connector, plan, policies, volta);
    const recent = await this.execucoesRecentes(tx, tenantId, policies, input, plan.action);
    const proposal: ActionProposal = {
      tool: tool.name,
      action: plan.action,
      brand_id: brandId,
      provider: input.provider,
      account_id: input.account_id,
      risk_level: tool.risk,
      budget_impact: plan.budgetImpact,
      value_micros: plan.valueMicros,
      current_value_micros: plan.currentValueMicros,
      categories: [],
      // O texto que a ação publica em nome da empresa (a resposta a uma avaliação): as palavras que a empresa ou a
      // marca proíbem na política valem para ele. As outras ações não publicam texto.
      text: plan.text ?? null,
      recent_count: Math.max(0, ...recent.values()),
      // Quem pede: uma pessoa (a regra da distribuição para a Meta manda esperar aprovação) ou o funcionário de IA (vale
      // o modo dele nesta conta, a regra com `actor: 'agent'`).
      actor: ator,
      ...(volta ? { undo: true } : {}),
    };
    const decision = evaluatePolicy(policies, proposal, { at: new Date(), timezone, recent });
    if (!decision.allowed) {
      throw new AppProblem(
        422,
        'politica-negou',
        'A política não permite',
        'Esta ação fere uma regra da política da empresa ou da plataforma.',
        {},
        decision.violations.map((v) => ({ path: `politica.${v.source}.${v.rule_index}`, message: v.message })),
      );
    }
    return decision;
  }

  /**
   * Autonomia sem o autopilot ligado volta para aprovação (ADR-012: flag de escrita nasce desligada). A ferramenta que
   * sempre espera uma pessoa (`alwaysApproval`) volta para aprovação mesmo com ele ligado. A ação que uma pessoa faz
   * direto (`directByPerson`: pausar um envio de mensagem) já sai aprovada quando é ela que pede, sem o autopilot.
   */
  private async statusFor(
    mode: AutonomyMode,
    quem: Pick<Solicitante, 'tenantId' | 'userId' | 'ator'>,
    brandId: string | null,
    tool?: Pick<ToolDefinition, 'alwaysApproval' | 'directByPerson' | 'decisaoJaTomada' | 'aprovacaoNoDestino'>,
    automatico = false,
  ): Promise<{ mode: AutonomyMode; status: ActionStatus; reason: string | null }> {
    if (mode === 'SHADOW') return { mode, status: 'sombra', reason: 'modo sombra: registra, não executa' };
    // A aprovação é de uma pessoa no destino (Hub DMS F5, parte D; decisão F5-9): uma aprovação por ação. O executor leva
    // o pedido ao destino, e a pessoa aprova lá; o Liame não pede a própria (a flag da ferramenta segura o caminho).
    if (tool?.aprovacaoNoDestino) return { mode, status: 'aprovada', reason: 'a aprovação é de uma pessoa no destino (o RegemCast), com o código do aplicativo autenticador' };
    if (mode === 'LIMITED_AUTO' || mode === 'AUTO') {
      if (tool?.alwaysApproval) return { mode: 'APPROVAL', status: 'aguardando_aprovacao', reason: `autonomia ${mode} pedida, mas esta ação sempre espera a aprovação de uma pessoa` };
      if (tool?.directByPerson && quem.ator === 'human') return { mode, status: 'aprovada', reason: 'pedida por uma pessoa: esta ação não espera aprovação' };
      // A resposta automática (A6, Z11, parte 2e-1): o portão é o do atendimento automático, conferido por quem pediu na
      // mesma transação (e de novo pelo executor), e não o `autopilot`.
      // O passo do ritmo da semana (R7), igual: o portão é o do ritmo que a pessoa aprovou.
      if (saiPorDecisaoJaTomada(tool)) {
        const frases = FRASES_DA_DECISAO[tool.decisaoJaTomada];
        if (automatico && quem.ator === 'agent') return { mode, status: 'aprovada', reason: frases.aprovada };
        return { mode: 'APPROVAL', status: 'aguardando_aprovacao', reason: frases.soPelaDecisao };
      }
      const autopilot = await this.flags.isEnabled('autopilot', this.flags.context({ tenantId: quem.tenantId, userId: quem.userId, brandId }));
      if (autopilot) return { mode, status: 'aprovada', reason: 'aprovada pela política (autonomia)' };
      return { mode: 'APPROVAL', status: 'aguardando_aprovacao', reason: `autonomia ${mode} pedida, mas o autopilot está desligado` };
    }
    return { mode, status: 'aguardando_aprovacao', reason: mode === 'ESCALATE' ? 'precisa do dono' : null };
  }

  /**
   * O pedido que só o dono decide (a ferramenta declara `ownerOnly`; A6, D-A6-4: a resposta a uma avaliação de 1 ou 2
   * estrelas): quem não é o dono lê o pedido e não o aprova, não o recusa, não o altera e, depois de executado, não o
   * desfaz. O papel é lido do banco agora, e não da sessão. A política põe a mesma ação em ESCALATE (a aprovação de
   * outro papel nunca bastaria); isto barra a tentativa antes, com a frase certa.
   */
  private async exigirODono(
    tx: Tx,
    tenantId: string,
    auth: AuthContext,
    row: ActionRow,
    verbo: 'aprovar' | 'recusar' | 'alterar' | 'desfazer' | 'pedir outras sugestões para',
  ): Promise<void> {
    if (!row.before_state || !TOOLS[row.tool]?.ownerOnly?.(row.before_state)) return;
    const m = await tx.execute<{ role_key: string }>(sql`
      select role_key from liame.membership where tenant_id = ${tenantId} and user_id = ${auth.userId} and revoked_at is null`);
    if (m.rows[0]?.role_key === 'dono') return;
    const espera = verbo === 'desfazer' ? '' : ' Ele espera o dono em Aprovações.';
    throw new AppProblem(403, 'so-o-dono', 'Só o dono decide este pedido', `Só o dono da empresa pode ${verbo} este pedido.${espera}`);
  }

  /**
   * O pedido que só o dono decide, feito por outra pessoa ou por um funcionário de IA: o dono é avisado por e-mail,
   * depois do commit. Hoje só a resposta a uma avaliação de nota baixa é assim; para outra ferramenta, não há texto.
   * O e-mail não leva o texto da avaliação nem o da resposta: só o endereço do pedido.
   */
  private async avisarODono(tx: Tx, tenantId: string, tool: ToolDefinition, id: string, pessoaQuePediu: string | null): Promise<void> {
    if (tool.name !== 'avaliacao_responder') return;
    const donos = await tx.execute<{ id: string; email: string }>(sql`
      select u.id, u.email from liame.membership m join liame.app_user u on u.id = m.user_id
       where m.tenant_id = ${tenantId} and m.role_key = 'dono' and m.revoked_at is null`);
    // Foi o próprio dono que pediu, pela tela: ele já sabe. O pedido de um funcionário de IA sempre avisa.
    if (pessoaQuePediu !== null && donos.rows.some((d) => d.id === pessoaQuePediu)) return;
    const text =
      'Há uma resposta a uma avaliação de 1 ou 2 estrelas do Google esperando a sua decisão.\n\n' +
      'A resposta é pública e sai em nome da empresa: neste caso, só o dono aprova, com o código do app. Nada é publicado sem essa aprovação.\n\n' +
      `${this.config.appUrl}/aprovacoes?pedido=${id}`;
    for (const { email } of donos.rows) afterCommit(() => this.mailer.send({ to: email, subject: 'Liame: uma resposta a avaliação espera a sua decisão', text }));
  }

  private async lock(tx: Tx, tenantId: string, id: string): Promise<ActionRow> {
    const r = await tx.execute<ActionRow>(sql`select * from liame.action_request where id = ${id} and tenant_id = ${tenantId} for update`);
    const row = r.rows[0];
    if (!row) throw notFound();
    return row;
  }

  private async assertBrand(tx: Tx, tenantId: string, brandId: string): Promise<void> {
    const b = await tx.execute(sql`select 1 from liame.brand where id = ${brandId} and tenant_id = ${tenantId}`);
    if (!b.rows[0]) throw new AppProblem(404, 'nao-encontrado', 'Não encontramos', 'Marca não encontrada nesta empresa.');
  }

  /**
   * O comentário de cada pedido sobre um comentário (A6, Z11, parte 2c; P38) e o post de onde ele veio, do que o Liame
   * guarda (`social_comment`, 90 dias): o pedido não leva o texto do comentário nem nada de quem comentou, só um resumo.
   * O post sai mesmo quando o comentário já saiu da guarda (apagado na rede), pelo id que o pedido guarda.
   */
  private async comentariosDosPedidos(tx: Tx, rows: ActionRow[], ap: Apresentacao): Promise<void> {
    const alvos = rows.flatMap((r) => {
      const id = comentarioDoPedido(r);
      if (!id) return [];
      const estado = EstadoDoComentario.safeParse(r.desired_state);
      return [{ conta: r.account_id, id, postId: estado.success ? estado.data.post_id : null }];
    });
    if (!alvos.length) return;
    const tenantId = rows[0]!.tenant_id;
    const contas = [...new Set(alvos.map((a) => a.conta))];
    const ids = [...new Set(alvos.map((a) => a.id))];
    const lidos = await tx.execute<{
      conta: string;
      comment_id: string;
      post_id: string;
      author_name: string | null;
      message: string;
      published_at: Date | string;
      kind: string | null;
      hidden: boolean;
      read_at: Date | string;
      brand_reply: string | null;
    }>(sql`
      select c.connected_account_id::text as conta, c.comment_id, c.post_id, c.author_name, c.message, c.published_at, c.kind,
             c.hidden, c.read_at,
             (select r.message from liame.social_comment r
               where r.connected_account_id = c.connected_account_id and r.parent_comment_id = c.comment_id and r.by_brand
               order by r.published_at desc, r.comment_id desc limit 1) as brand_reply
        from liame.social_comment c
       where c.tenant_id = ${tenantId} and c.connected_account_id::text in ${contas} and c.comment_id in ${ids}
         and c.parent_comment_id is null`);
    for (const l of lidos.rows) {
      ap.comentarios.set(`${l.conta}:${l.comment_id}`, {
        current: {
          author: l.author_name,
          message: l.message,
          published_at: new Date(l.published_at).toISOString(),
          kind: l.kind,
          hidden: l.hidden,
          brand_reply: l.brand_reply,
        },
        postId: l.post_id,
        lidoEm: new Date(l.read_at),
        resumo: resumoDoComentario(l.message),
      });
    }
    // O "Pedir outra" do Social media (A6, Z11, parte 3c): a rodada 2 de cada comentário, quando há.
    const r2 = await tx.execute<{ conta: string; comment_id: string; status: SituacaoDaSugestao; reason: string | null; created_at: string | Date }>(sql`
      select connected_account_id::text as conta, comment_id, status, reason, created_at from liame.comment_suggestion
       where tenant_id = ${tenantId} and round = 2 and connected_account_id::text in ${contas} and comment_id in ${ids}`);
    for (const l of r2.rows) ap.segundasDosComentarios.set(`${l.conta}:${l.comment_id}`, { status: l.status, reason: l.reason, pedidaEm: new Date(l.created_at).toISOString() });
    const postIds = [
      ...new Set(
        alvos.flatMap((a) => {
          const p = ap.comentarios.get(`${a.conta}:${a.id}`)?.postId ?? a.postId;
          return p ? [p] : [];
        }),
      ),
    ];
    if (!postIds.length) return;
    const posts = await tx.execute<{
      conta: string;
      post_id: string;
      caption: string;
      permalink: string | null;
      thumbnail_url: string | null;
      published_at: Date | string;
    }>(sql`
      select p.connected_account_id::text as conta, p.post_id, p.caption, p.permalink, p.thumbnail_url, p.published_at
        from liame.social_comment_post p
       where p.tenant_id = ${tenantId} and p.connected_account_id::text in ${contas} and p.post_id in ${postIds}`);
    for (const p of posts.rows) {
      const letras = Array.from(p.caption);
      ap.postsDosComentarios.set(`${p.conta}:${p.post_id}`, {
        id: p.post_id,
        caption: letras.length > LEGENDA_NO_PEDIDO_DE_COMENTARIO ? `${letras.slice(0, LEGENDA_NO_PEDIDO_DE_COMENTARIO).join('')}…` : p.caption,
        permalink: p.permalink,
        thumbnail_url: p.thumbnail_url,
        published_at: new Date(p.published_at).toISOString(),
      });
    }
  }

  /**
   * Os nomes que a tela precisa, lidos de uma vez para a página inteira (sob a RLS da empresa). `comVendas`: os números
   * do caixa no retrato da recomendação (pedidos, receita, margem) só saem para quem vê as vendas.
   */
  private async apresentacaoDe(tx: Tx, rows: ActionRow[], comVendas: boolean): Promise<Apresentacao> {
    const ap: Apresentacao = {
      pessoas: new Map(),
      contas: new Map(),
      campanhas: new Map(),
      voltas: new Map(),
      recomendacoes: new Map(),
      campanhasDosObjetos: new Map(),
      execucoes: new Map(),
      mensagens: new Map(),
      cuponsSemData: new Map(),
      avaliacoes: new Map(),
      segundasRodadas: new Map(),
      posts: new Map(),
      comentarios: new Map(),
      postsDosComentarios: new Map(),
      segundasDosComentarios: new Map(),
      sugeridasPeloPlano: new Set(),
    };
    if (!rows.length) return ap;
    await this.comentariosDosPedidos(tx, rows, ap);
    // A campanha nova que nasceu de uma sugestão do plano de conteúdo (PC9, parte 2; D-PC-65): a linha da lista diz
    // "Sugerida pelo plano". Uma consulta para todos os pedidos da campanha nova.
    const daCampanhaNova = [...new Set(rows.flatMap((r) => (r.provider === 'meta_ads' ? (campanhaNovaDoRecurso(r.resource_id) ?? []) : [])))];
    if (daCampanhaNova.length) {
      const sugeridas = await tx.execute<{ id: string }>(sql`
        select id from liame.ad_campaign_new where tenant_id = ${rows[0]!.tenant_id} and id in ${daCampanhaNova} and origin is not null`);
      for (const s of sugeridas.rows) ap.sugeridasPeloPlano.add(recursoDaCampanhaNova(s.id));
    }
    // O post do pedido de publicar (A6, Z5c, parte 4): como a Agenda o lê, com o fuso da empresa (a hora se mostra nele).
    const dePost = [...new Set(rows.flatMap((r) => postDoPedido(r) ?? []))];
    if (dePost.length) {
      const tenantId = rows[0]!.tenant_id;
      const posts = await lerPosts(tx, tenantId, sql`p.id in ${dePost}`, PREFIXO_RECUSA);
      const fuso = await fusoDaEmpresa(tx, tenantId);
      for (const p of posts) ap.posts.set(p.id, { ...p, timezone: fuso });
    }
    // A avaliação do pedido de resposta (A6, Z2), do que o Liame guarda dela: o pedido não leva o texto.
    const deAvaliacao = [...new Set(rows.flatMap((r) => (r.provider === PROVEDOR_DO_PERFIL ? (avaliacaoDoRecurso(r.resource_id) ?? []) : [])))];
    if (deAvaliacao.length) {
      const a = await tx.execute<{
        id: string;
        store_id: string;
        stars: number;
        comment: string | null;
        reviewed_at: Date | string;
        changed_at: Date | string;
        reply_text: string | null;
        reply_state: string | null;
        reply_changed_at: Date | string | null;
        reply_violation: string | null;
      }>(sql`
        select r.id, r.connected_account_id as store_id, r.stars, r.comment, r.reviewed_at, r.changed_at,
               r.reply_text, r.reply_state, r.reply_changed_at, r.reply_violation
          from liame.profile_review r
         where r.tenant_id = ${rows[0]!.tenant_id} and r.id in ${deAvaliacao}`);
      for (const l of a.rows) {
        ap.avaliacoes.set(l.id, {
          id: l.id,
          store_id: l.store_id,
          stars: Number(l.stars),
          text: l.comment,
          reviewed_at: new Date(l.reviewed_at).toISOString(),
          changed_at: new Date(l.changed_at).toISOString(),
          reply:
            l.reply_text === null
              ? null
              : { text: l.reply_text, state: l.reply_state ?? 'desconhecida', changed_at: l.reply_changed_at ? new Date(l.reply_changed_at).toISOString() : null, violation: l.reply_violation },
        });
      }
      // O "Pedir outras" do Social media (A6, Z6, parte 3b): a segunda rodada de cada avaliação, quando há.
      const r2 = await tx.execute<{ review_id: string; status: SituacaoDaSugestao; reason: string | null; created_at: string | Date }>(sql`
        select review_id, status, reason, created_at from liame.review_suggestion
         where tenant_id = ${rows[0]!.tenant_id} and round = 2 and review_id in ${deAvaliacao}`);
      for (const l of r2.rows) ap.segundasRodadas.set(l.review_id, { status: l.status, reason: l.reason, pedidaEm: new Date(l.created_at).toISOString() });
    }
    // O retrato da mensagem (A5, Y5): o envio e a pausa são da mesma campanha em rascunho que o Liame montou.
    const deMensagem = rows.filter((r) => r.provider === 'regemcast' && mensagemDoRecurso(r.resource_id) !== null);
    if (deMensagem.length) {
      const m = await tx.execute<LinhaDaMensagem>(sql`
        select m.connected_account_id, m.campaign_id, m.name, m.template_name, m.template_language, m.template_category, m.template_header, m.template_body,
               m.template_footer, m.template_buttons, m.variables, m.header_variable, m.audience_name, m.audience_rule, m.people_can_receive,
               m.people_resting, m.rest_days, m.window_days, m.window_start, m.window_end, m.coupon_code, m.coupon_rule, m.coupon_created_at,
               m.coupon_dated_on, ${DATAS_SE_SAIR_HOJE.de} as se_sair_hoje_de, ${DATAS_SE_SAIR_HOJE.ate} as se_sair_hoje_ate,
               m.destination_status, m.destination_expires_at, m.destination_url, m.destination_reason, m.destination_checked_at, m.coupon_deactivated_at
          from liame.message_request m
         where m.connected_account_id in ${[...new Set(deMensagem.map((r) => r.account_id))]}
           and m.campaign_id in ${[...new Set(deMensagem.map((r) => mensagemDoRecurso(r.resource_id)!))]}`);
      for (const l of m.rows) {
        const chave = `${l.connected_account_id}/${l.campaign_id}`;
        ap.mensagens.set(chave, retratoDaMensagem(l));
        // O cupom que ainda não nasceu nem teve as datas fixadas: as datas dele são as do dia em que a mensagem sair.
        if (l.coupon_rule && !l.coupon_dated_on && !l.coupon_created_at && l.se_sair_hoje_de && l.se_sair_hoje_ate) ap.cuponsSemData.set(chave, { de: l.se_sair_hoje_de, ate: l.se_sair_hoje_ate });
      }
    }
    const recomendacoes = [...new Set(rows.map((r) => r.shadow_decision_id).filter((id): id is string => id !== null))];
    if (recomendacoes.length) {
      const d = await tx.execute<{
        id: string;
        tool: string;
        rule_key: string;
        rule_version: number;
        confidence_pct: string;
        percent: number | string | null;
        decided_on: string;
        window_from: string;
        window_to: string;
        state_snapshot: RetratoDaRecomendacao;
      }>(sql`
        select id, tool, rule_key, rule_version, to_char(confidence * 100, 'FM990.0') as confidence_pct, (params->>'percent')::numeric::integer as percent,
               decided_on::text as decided_on, window_from::text as window_from, window_to::text as window_to, state_snapshot
          from liame.shadow_decision where id in ${recomendacoes}`);
      for (const l of d.rows) {
        const caixa = comVendas ? l.state_snapshot.caixa : undefined;
        ap.recomendacoes.set(l.id, {
          id: l.id,
          tool: l.tool,
          rule: l.rule_key,
          rule_version: Number(l.rule_version),
          confidence_pct: l.confidence_pct,
          percent: l.percent === null ? null : Number(l.percent),
          decided_on: l.decided_on,
          window: { from: l.window_from, to: l.window_to },
          daily_budget_micros: l.state_snapshot.campanha?.verba_diaria_micros ?? null,
          spend_micros: l.state_snapshot.plataforma?.spend_micros ?? null,
          orders: caixa?.orders ?? null,
          revenue_micros: caixa?.revenue_micros ?? null,
          margin_known_micros: caixa?.margin_known_micros ?? null,
          margin_coverage_pct: caixa?.margin_coverage_pct ?? null,
        });
      }
    }
    // O pedido de volta mais recente de cada ação (a volta cancelada ou que falhou também aparece: é a história dela).
    const voltas = await tx.execute<{ id: string; status: ActionStatus; compensates_action_id: string }>(sql`
      select distinct on (compensates_action_id) id, status, compensates_action_id from liame.action_request
       where tenant_id = ${rows[0]!.tenant_id} and compensates_action_id in ${rows.map((r) => r.id)}
       order by compensates_action_id, created_at desc, id desc`);
    for (const v of voltas.rows) ap.voltas.set(v.compensates_action_id, { id: v.id, status: v.status });
    const pessoas = [...new Set(rows.map((r) => r.requested_by))];
    const contas = [...new Set(rows.map((r) => r.account_id).filter(ehUuid))];
    const campanhas = [...new Set(rows.map((r) => r.params.campaign_id).filter(ehUuid))];
    const u = await tx.execute<{ id: string; name: string }>(sql`select id, name from liame.app_user where id in ${pessoas}`);
    for (const l of u.rows) ap.pessoas.set(l.id, l.name);
    if (contas.length) {
      // A loja do Liame, quando a conta é de uma loja; senão, o nome da conta conectada.
      const a = await tx.execute<{ id: string; name: string }>(sql`
        select a.id, coalesce(un.name, a.name) as name from liame.connected_account a left join liame.unit un on un.id = a.unit_id where a.id in ${contas}`);
      for (const l of a.rows) ap.contas.set(l.id, l.name);
    }
    if (campanhas.length) {
      const c = await tx.execute<{ id: string; name: string; provider: string; status: string }>(sql`
        select id, name, provider, status from liame.campaign where id in ${campanhas}`);
      for (const l of c.rows) ap.campanhas.set(l.id, l);
    }
    // Os objetos de anúncio (pelo id deles na plataforma): a campanha de cada um na lista do Liame (X8).
    const objetos = rows.flatMap((r) => {
      const tipo = tipoDoObjeto(r.resource_id);
      return tipo && ehUuid(r.account_id) ? [{ conta: r.account_id, tipo, externo: r.resource_id.slice(tipo.length + 1) }] : [];
    });
    if (objetos.length) {
      const contasDosObjetos = [...new Set(objetos.map((o) => o.conta))];
      const externos = (tipo: string) => [...new Set(objetos.filter((o) => o.tipo === tipo).map((o) => o.externo))];
      type Linha = { conta: string; externo: string; id: string; name: string };
      const guardar = (tipo: string, linhas: Linha[]) => {
        for (const l of linhas) ap.campanhasDosObjetos.set(`${l.conta}/${tipo}:${l.externo}`, { id: l.id, name: l.name });
      };
      const [dasCampanhas, dosConjuntos, dosAnuncios] = [externos('campanha'), externos('conjunto'), externos('anuncio')];
      if (dasCampanhas.length) {
        const c = await tx.execute<Linha>(sql`
          select c.connected_account_id::text as conta, c.external_id as externo, c.id, c.name from liame.campaign c
           where c.connected_account_id in ${contasDosObjetos} and c.external_id in ${dasCampanhas}`);
        guardar('campanha', c.rows);
      }
      if (dosConjuntos.length) {
        const g = await tx.execute<Linha>(sql`
          select g.connected_account_id::text as conta, g.external_id as externo, c.id, c.name
            from liame.ad_group g join liame.campaign c on c.id = g.campaign_id
           where g.connected_account_id in ${contasDosObjetos} and g.external_id in ${dosConjuntos}`);
        guardar('conjunto', g.rows);
      }
      if (dosAnuncios.length) {
        const a = await tx.execute<Linha>(sql`
          select ad.connected_account_id::text as conta, ad.external_id as externo, c.id, c.name
            from liame.ad ad join liame.ad_group g on g.id = ad.ad_group_id join liame.campaign c on c.id = g.campaign_id
           where ad.connected_account_id in ${contasDosObjetos} and ad.external_id in ${dosAnuncios}`);
        guardar('anuncio', a.rows);
      }
    }
    // A tentativa de execução mais recente de cada pedido (a adiada também: é ela que diz que a plataforma mandou esperar).
    const execucoes = await tx.execute<{
      action_request_id: string;
      status: string;
      finished_at: Date | string;
      result_state: Record<string, unknown> | null;
      observed_state: Record<string, unknown> | null;
    }>(sql`
      select distinct on (action_request_id) action_request_id, status, finished_at, result_state, observed_state
        from liame.action_execution
       where tenant_id = ${rows[0]!.tenant_id} and action_request_id in ${rows.map((r) => r.id)}
       order by action_request_id, finished_at desc, id desc`);
    for (const x of execucoes.rows) {
      ap.execucoes.set(x.action_request_id, {
        status: x.status,
        finished_at: new Date(x.finished_at).toISOString(),
        no_write: x.result_state?.sem_escrita === true,
        observed: x.status === 'estado_mudou' && x.observed_state ? estadoNaResposta(x.observed_state) : null,
      });
    }
    return ap;
  }

  private async approvalsOf(tx: Tx, ids: string[]): Promise<ApprovalRow[]> {
    if (!ids.length) return [];
    const r = await tx.execute<ApprovalRow>(sql`
      select a.action_request_id, a.approved_by, u.name as approver_name, a.approver_role, a.sufficient, a.plan_hash, a.created_at
        from liame.approval a join liame.app_user u on u.id = a.approved_by
       where a.action_request_id in ${ids} order by a.created_at`);
    return r.rows;
  }

  private async notifyOwners(tx: Tx, tenantId: string, row: ActionRow, approverName: string): Promise<void> {
    const owners = await tx.execute<{ email: string }>(sql`
      select u.email from liame.membership m join liame.app_user u on u.id = m.user_id
       where m.tenant_id = ${tenantId} and m.role_key = 'dono' and m.revoked_at is null`);
    const text =
      `${approverName} aprovou a ação ${row.action} (${row.tool}), mas o valor de ${brl(Number(row.reserved_micros))} passa do limite dela` +
      `${row.mode === 'ESCALATE' ? ' ou a política pede a sua decisão' : ''}. Falta a sua aprovação:\n\n${this.config.appUrl}/aprovacoes?pedido=${row.id}`;
    for (const { email } of owners.rows) afterCommit(() => this.mailer.send({ to: email, subject: 'Liame: uma ação espera a sua aprovação', text }));
  }
}

export function planHashOf(
  input: { tool: string; brand_id?: string | null; provider: string; account_id: string; resource_id: string; params: Record<string, unknown> },
  plan: ToolPlan,
  beforeVersion: number,
): string {
  return sha256(
    canonicalJson({
      tool: input.tool,
      action: plan.action,
      brand_id: input.brand_id ?? null,
      provider: input.provider,
      account_id: input.account_id,
      resource_id: input.resource_id,
      params: input.params,
      value_micros: plan.valueMicros,
      current_value_micros: plan.currentValueMicros,
      desired_state: plan.desiredState,
      before_version: beforeVersion,
    }),
  );
}

function tenantOf(auth: AuthContext): string {
  if (!auth.tenantId) throw new AppProblem(403, 'sem-empresa-ativa', 'Escolha uma empresa', 'Selecione uma empresa com acesso ativo.');
  return auth.tenantId;
}

/**
 * Quem pede: uma pessoa (pela API) ou um funcionário de IA (pela rotina da sombra, no modo Aprovação). No pedido do
 * funcionário, `userId` é a pessoa que o deixou pedir: é ela que fica em `requested_by`, e as flags valem como para ela.
 */
type Solicitante = { tenantId: string; userId: string; ator: 'human' | 'agent'; agentKey: string | null };
const pessoa = (auth: AuthContext): Solicitante => ({ tenantId: tenantOf(auth), userId: auth.userId, ator: 'human', agentKey: null });

/** Pedidos, receita e margem são do ciclo fechado: só para quem vê as vendas (ADR-013). */
const veVendas = (auth: AuthContext): boolean => auth.permissions.has('vendas.ver');

/** O pedido que não confere com a recomendação citada não entra: 409 se ela já se encerrou, 422 se é de outra coisa. */
function naoLiga(falha: FalhaDaLigacao | null): void {
  if (!falha) return;
  if (falha.codigo === 'recomendacao-encerrada') throw new AppProblem(409, falha.codigo, 'A recomendação se encerrou', falha.detalhe);
  throw new AppProblem(422, falha.codigo, 'O pedido não confere com a recomendação', falha.detalhe);
}

/** Passos depois do pedido (ou da alteração): política e orçamento feitos; aprovação conforme o modo. */
function flowAfterRequest(
  status: ActionStatus,
  mode: AutonomyMode,
  decision: PolicyDecision,
  reserve: number,
): { steps: Array<{ name: string; status: 'aguardando' | 'concluido' | 'pulado'; output?: Record<string, unknown> }>; run: 'aguardando' | 'em_andamento' | 'concluido' } {
  const policy = { name: 'politica', status: 'concluido' as const, output: { mode, versions: decision.versions } };
  if (status === 'sombra') {
    return {
      steps: [policy, { name: 'orcamento', status: 'pulado' }, { name: 'aprovacao', status: 'pulado' }, { name: 'execucao', status: 'pulado', output: { motivo: 'sombra' } }],
      run: 'concluido',
    };
  }
  const budget = { name: 'orcamento', status: 'concluido' as const, output: { reserved_micros: reserve } };
  if (status === 'aprovada') {
    return { steps: [policy, budget, { name: 'aprovacao', status: 'concluido', output: { por: 'politica' } }, { name: 'execucao', status: 'aguardando' }], run: 'em_andamento' };
  }
  return { steps: [policy, budget, { name: 'aprovacao', status: 'aguardando' }], run: 'aguardando' };
}

/** A mensagem do pedido de envio ou de pausa: o retrato guardado e o plano do disparo que o pedido leu. Nulo nos outros pedidos. */
function mensagemDaResposta(row: ActionRow, ap: Apresentacao): ActionMessage | null {
  const campanha = row.provider === 'regemcast' ? mensagemDoRecurso(row.resource_id) : null;
  const retrato = campanha ? ap.mensagens.get(`${row.account_id}/${campanha}`) : undefined;
  if (!campanha || !retrato) return null;
  const lido = EstadoDaMensagem.safeParse(row.before_state);
  const e = lido.success ? lido.data : null;
  // O cupom vale por tantos dias, contando o dia do envio. Enquanto o envio ainda pode acontecer e as datas não foram
  // fixadas, a resposta mostra as que ele teria saindo hoje; depois do envio, as de verdade. No pedido que acabou sem
  // enviar, ficam as do dia em que foi montado.
  const envio = row.tool === 'mensagem_disparar' || row.tool === 'mensagem_pedir_ao_destino';
  const seSairHoje = envio && AINDA_PODE_SAIR.includes(row.status) ? ap.cuponsSemData.get(`${row.account_id}/${campanha}`) : undefined;
  return {
    campaign_id: campanha,
    ...retrato,
    coupon: retrato.coupon && seSairHoje ? { ...retrato.coupon, valid_from: seSairHoje.de, valid_until: seSairHoje.ate } : retrato.coupon,
    plan: e
      ? {
          status: e.situacao,
          people: e.pessoas,
          recipients: e.destinatarios,
          cost_cents: e.custo_centavos,
          currency: e.moeda,
          budget: {
            defined: e.orcamento.definido,
            periods: e.orcamento.periodos.map((p) => ({ period: p.periodo, label: p.rotulo, limit_cents: p.teto_centavos, spent_cents: p.gasto_centavos, signal: p.sinal })),
            notice: e.orcamento.aviso,
          },
        }
      : null,
  };
}

/**
 * A avaliação do pedido de resposta, ou de apagar a resposta: a nota e o texto da resposta saem do que o pedido
 * guardou; o texto da avaliação e a resposta que está no Google, do que o Liame guarda dela agora. Nulo nos outros
 * pedidos.
 */
function avaliacaoDaResposta(row: ActionRow, ap: Apresentacao): ActionReview | null {
  const id = row.provider === PROVEDOR_DO_PERFIL ? avaliacaoDoRecurso(row.resource_id) : null;
  if (!id) return null;
  const antes = EstadoDaAvaliacao.safeParse(row.before_state);
  const depois = EstadoDaAvaliacao.safeParse(row.desired_state);
  const atual = ap.avaliacoes.get(id) ?? null;
  const pedida = depois.success ? depois.data.resposta : null;
  const deAntes = antes.success ? antes.data.resposta : null;
  // As sugestões do Social media (A6, Z6): as do pedido que ele fez, como estão nos parâmetros.
  const pedido = ParametrosDaResposta.safeParse(row.params);
  const sugestoes = pedido.success && pedido.data.sugestoes ? pedido.data.sugestoes.map((s) => ({ focus: s.enfoque, text: s.texto, round: s.rodada })) : null;
  const segunda = ap.segundasRodadas.get(id) ?? null;
  const mais = row.agent_key === SOCIAL.key && sugestoes ? maisSugestoes(segunda, row.status === 'aguardando_aprovacao') : null;
  return {
    id,
    stars: antes.success ? antes.data.estrelas : null,
    owner_only: Boolean(row.before_state && TOOLS[row.tool]?.ownerOnly?.(row.before_state)),
    reply_text: pedida?.texto ?? deAntes?.texto ?? null,
    current: atual,
    changed: antes.success && atual !== null && (atual.stars !== antes.data.estrelas || resumoDoTexto(atual.text) !== antes.data.texto_resumo),
    suggestions: sugestoes,
    withdrawn: retiradaDe(row),
    // Só no pedido do Social media, que nasceu das sugestões; no de uma pessoa, não há "Pedir outras".
    more_suggestions: mais,
    more_suggestions_asked_at: mais !== null && segunda ? segunda.pedidaEm : null,
  };
}

/** O código da retirada pelo funcionário de IA, quando o pedido foi tirado de Aprovações por ele; nulo nos outros. */
export function retiradaDe(row: Pick<ActionRow, 'status' | 'status_reason'>): string | null {
  if (row.status !== 'cancelada' || !row.status_reason?.startsWith(PREFIXO_RETIRADA)) return null;
  const codigo = row.status_reason.slice(PREFIXO_RETIRADA.length);
  return /^[a-z_]{2,40}$/.test(codigo) ? codigo : null;
}

function toResponse(row: ActionRow, approvals: ApprovalRow[], workflow: ActionResponse['workflow'], ap: Apresentacao): ActionResponse {
  const campanha = row.params.campaign_id;
  const execucao = ap.execucoes.get(row.id) ?? null;
  // O objeto de anúncio do pedido: o tipo e o nome são os da leitura na plataforma, guardados com o pedido.
  const tipo = tipoDoObjeto(row.resource_id);
  const alvo = tipo
    ? {
        kind: typeof row.before_state?.tipo === 'string' ? row.before_state.tipo : tipo,
        name: typeof row.before_state?.nome === 'string' && row.before_state.nome ? row.before_state.nome : row.resource_id,
        campaign: ap.campanhasDosObjetos.get(`${row.account_id}/${row.resource_id}`) ?? null,
      }
    : null;
  return {
    id: row.id,
    tool: row.tool,
    action: row.action,
    brand_id: row.brand_id,
    provider: row.provider,
    account_id: row.account_id,
    resource_id: row.resource_id,
    params: row.params,
    risk_level: row.risk_level,
    budget_impact: row.budget_impact,
    value_micros: micros(row.value_micros),
    current_value_micros: micros(row.current_value_micros),
    reserved_micros: Number(row.reserved_micros),
    plan_hash: row.plan_hash,
    mode: row.mode,
    status: row.status,
    status_reason: row.status_reason,
    blocked_reason: row.status === 'aguardando_aprovacao' && row.before_state ? (TOOLS[row.tool]?.blockedBy?.(row.before_state) ?? null) : null,
    attempts: Number(row.attempts ?? 0),
    next_attempt_at: row.next_attempt_at ? new Date(row.next_attempt_at).toISOString() : null,
    undoes: row.compensates_action_id ?? null,
    undone_by: ap.voltas.get(row.id) ?? null,
    policy: row.policy_decision,
    approvals: approvals
      .filter((a) => a.action_request_id === row.id)
      .map((a) => ({
        approved_by: a.approved_by,
        approver_name: a.approver_name,
        approver_role: a.approver_role,
        sufficient: a.sufficient,
        current_plan: a.plan_hash === row.plan_hash,
        created_at: new Date(a.created_at).toISOString(),
      })),
    workflow,
    expires_at: new Date(row.expires_at).toISOString(),
    created_at: new Date(row.created_at).toISOString(),
    updated_at: new Date(row.updated_at).toISOString(),
    requested_by: { id: row.requested_by, name: ap.pessoas.get(row.requested_by) ?? 'Pessoa removida' },
    account_name: ap.contas.get(row.account_id) ?? null,
    campaign: typeof campanha === 'string' ? (ap.campanhas.get(campanha) ?? null) : null,
    recommendation: row.shadow_decision_id ? (ap.recomendacoes.get(row.shadow_decision_id) ?? null) : null,
    agent_key: row.agent_key ?? null,
    target: alvo,
    from: alvo ? estadoNaResposta(row.before_state) : null,
    to: alvo ? estadoNaResposta(row.desired_state) : null,
    execution: execucao ? { ...execucao, provider_reply: execucao.status === 'falhou' ? respostaDaPlataforma(row.provider, row.status_reason) : null } : null,
    message: mensagemDaResposta(row, ap),
    review: avaliacaoDaResposta(row, ap),
    post: postDaResposta(row, ap),
    comment: comentarioDaResposta(row, ap),
    // Só no pedido da campanha nova que nasceu de uma sugestão do plano (PC9, parte 2): os outros ficam como estavam.
    ...(ap.sugeridasPeloPlano.has(row.resource_id) ? { from_plan_suggestion: true } : {}),
  };
}

/** O que a ferramenta do pedido de comentário faz, para o pedido antigo sem a `operacao` no estado desejado. */
const OPERACAO_DA_FERRAMENTA: Record<string, string> = {
  comentario_responder: 'responder',
  comentario_responder_auto: 'responder',
  comentario_apagar_resposta: 'apagar_resposta',
  comentario_ocultar: 'ocultar',
  comentario_mostrar: 'mostrar',
};

/**
 * O comentário do pedido de responder, apagar a resposta, ocultar ou mostrar (A6, Z11, parte 2c); nulo nos outros
 * pedidos. `changed`: o texto guardado, lido na rede DEPOIS do pedido, não é mais o da hora do pedido (pelo resumo).
 */
function comentarioDaResposta(row: ActionRow, ap: Apresentacao): ActionComment | null {
  const id = comentarioDoPedido(row);
  if (!id) return null;
  const antes = EstadoDoComentario.safeParse(row.before_state);
  const desejado = EstadoDoComentario.safeParse(row.desired_state);
  const operacao = (desejado.success ? desejado.data.operacao : undefined) ?? OPERACAO_DA_FERRAMENTA[row.tool] ?? 'responder';
  const textoDaResposta =
    operacao === 'responder' ? (desejado.success ? (desejado.data.resposta?.texto ?? null) : null) : operacao === 'apagar_resposta' ? (antes.success ? (antes.data.resposta?.texto ?? null) : null) : null;
  const guardado = ap.comentarios.get(`${row.account_id}:${id}`) ?? null;
  const postId = guardado?.postId ?? (desejado.success ? desejado.data.post_id : null);
  const canal = desejado.success ? desejado.data.canal : row.provider === PROVEDOR_DO_CANAL.facebook ? 'facebook' : 'instagram';
  // As sugestões do Social media (A6, Z11, partes 2d e 3c): as do pedido de responder que ele fez, como estão nos
  // parâmetros (as da rodada 2 antes das da rodada 1). O pedido de uma pessoa não as traz.
  const pedido = operacao === 'responder' ? ParametrosDaRespostaAoComentario.safeParse(row.params) : null;
  const sugestoes = pedido?.success && pedido.data.sugestoes ? pedido.data.sugestoes.map((s) => ({ focus: s.enfoque, text: s.texto, round: s.rodada })) : null;
  const segunda = ap.segundasDosComentarios.get(`${row.account_id}:${id}`) ?? null;
  const mais = row.agent_key === SOCIAL.key && sugestoes ? maisSugestoes(segunda, row.status === 'aguardando_aprovacao') : null;
  return {
    id,
    channel: canal,
    operation: operacao,
    reply_text: textoDaResposta,
    current: guardado?.current ?? null,
    post: postId ? (ap.postsDosComentarios.get(`${row.account_id}:${postId}`) ?? null) : null,
    changed: Boolean(guardado && antes.success && guardado.lidoEm > new Date(row.created_at) && guardado.resumo !== antes.data.texto_resumo),
    // O Social media tirou o pedido de Aprovações (A6, Z11, parte 2d-5): o porquê, para a tela dizer o que houve.
    withdrawn: retiradaDe(row),
    suggestions: sugestoes,
    more_suggestions: mais,
    more_suggestions_asked_at: mais !== null && segunda ? segunda.pedidaEm : null,
  };
}

/** O post do pedido de publicar, como o Liame o guarda agora; nulo nos outros pedidos e no post que saiu do Liame. */
function postDaResposta(row: ActionRow, ap: Apresentacao): ActionPost | null {
  const id = postDoPedido(row);
  return id ? (ap.posts.get(id) ?? null) : null;
}

export { ACTIVE as ACTIVE_ACTION_STATUSES };
