import { z } from 'zod';
import { CampaignHighlightCoupon, CampaignSuggestionProposal } from './sugestoes-de-campanha.js';

// As campanhas do plano de conteúdo (PC9, parte 3; `docs/plano-conteudo.md` §8, §9.2 bloco D e §10; protótipo P50 aprovado
// pelo dono em 30/11/2026, D-PC-59, D-PC-60, D-PC-63 e D-PC-64): a campanha do destaque no calendário (o item "Campanha ·
// escolhe o melhor post da semana", a escolha de cada segunda e a régua) e as campanhas que nasceram das sugestões do plano,
// com os números que o Liame já guarda (a campanha nova, a Verba do mês e os pedidos pelo link e pelo cupom). Só código.

const Slug = z.string().regex(/^[a-z0-9_]+$/).max(60);
const Dia = z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/);
const Hora = z.string().regex(/^[0-9]{2}:[0-9]{2}$/);
/** Uma razão com duas casas ("9.76"), como a de Resultados. */
const Razao = z.string().regex(/^-?[0-9]+\.[0-9]{2}$/);

/**
 * Um post do destaque na régua da escolha (D-PC-60): o item do calendário (o formato, o dia, a hora, a ideia e a métrica),
 * o post que saiu (o id e o tipo na leitura do Instagram), a medida de 48 horas da PC8 (`measure_status` e `result`: o
 * selo, `acima`, `na_media`, `abaixo`, `sem_media` ou `sem_numero`; o número, a base e a diferença em %), os pedidos
 * confirmados pelo link e a receita, e o veredito em código (`escolhido`, `entra`, `story`, `nao_vira_anuncio`,
 * `legenda_com_bebida` — a legenda cita bebida alcoólica, D-A4-59 —, `nao_saiu`, `medindo`, o selo, `com_campanha`,
 * `meta_recusou` ou `fora_da_janela`; V23) com a posição de quem entra.
 */
export const HighlightCandidate = z.strictObject({
  item_id: z.uuid(),
  format: Slug,
  day: Dia,
  time: Hora,
  idea: z.string(),
  metric: Slug,
  media_id: z.string().nullable(),
  instagram_kind: Slug.nullable(),
  published_at: z.iso.datetime({ offset: true }).nullable(),
  measure_status: Slug.nullable(),
  result: Slug.nullable(),
  value: z.number().nullable(),
  baseline: z.number().nullable(),
  diff_pct: z.number().nullable(),
  orders: z.int().min(0).nullable(),
  revenue_micros: z.int().min(0).nullable(),
  verdict: Slug,
  position: z.int().min(1).nullable(),
});
export type HighlightCandidate = z.infer<typeof HighlightCandidate>;

/** Uma escolha feita (a segunda, às 9h): `escolhido` ou `sem_acima`, os posts que ela conferiu e o post escolhido. */
export const HighlightChoice = z.strictObject({
  week_start: Dia,
  posts_from: Dia,
  posts_to: Dia,
  status: Slug,
  decided_at: z.iso.datetime({ offset: true }),
  candidates: z.array(HighlightCandidate),
  chosen_media_id: z.string().nullable(),
});
export type HighlightChoice = z.infer<typeof HighlightChoice>;

/**
 * A campanha do destaque do plano (D-PC-59): o destaque (`kind`: `produto`, `oferta`, `evento` ou `objetivo`, "Divulgar um
 * produto" sem destaque) e o nome dele; a situação (`a_escolher`, `escolhido`, `sem_acima`: a escolha passa para a semana
 * seguinte, ou `sem_campanha`: o plano termina sem a campanha; V23); a próxima escolha (a segunda às 9h, no fuso da loja) e
 * a semana dos posts que ela confere; os itens do destaque no calendário; os posts que concorrem na próxima escolha; as
 * escolhas feitas; a sugestão que a escolhida abriu (a situação dela) e, para o item do calendário, a proposta da campanha
 * e o cupom exclusivo como sairiam agora (D-PC-55, D-PC-56 e D-PC-61).
 */
export const ContentPlanHighlightCampaign = z.strictObject({
  kind: Slug,
  label: z.string().nullable(),
  status: Slug,
  next_choice: Dia.nullable(),
  next_choice_at: z.iso.datetime({ offset: true }).nullable(),
  next_posts_from: Dia.nullable(),
  item_ids: z.array(z.uuid()),
  upcoming: z.array(HighlightCandidate),
  choices: z.array(HighlightChoice),
  suggestion: z.strictObject({ id: z.uuid(), status: Slug, expires_at: z.iso.datetime({ offset: true }).nullable() }).nullable(),
  proposal: CampaignSuggestionProposal.nullable(),
  coupon: CampaignHighlightCoupon,
});
export type ContentPlanHighlightCampaign = z.infer<typeof ContentPlanHighlightCampaign>;

/**
 * Uma campanha que nasceu de uma sugestão do plano (D-PC-64): a origem (`origin_kind`: `post` ou `destaque`; o porquê em
 * código), o post de origem, o objetivo, as datas, a situação (`pedida`, `criando`, `pausada`, `no_ar`, `terminou`,
 * `nao_criada` ou `cancelada`; V23), a verba (a diária, a gasta e a planejada), os pedidos confirmados e a receita no caixa
 * do Regem (nulos nas campanhas de alcance e de seguidores: sem pedido atribuído, D-RG-52), o custo por pedido, o retorno
 * (a receita sobre a verba gasta), o cupom exclusivo (o código e os usos que a leitura do Regem trouxe) e se ela está no
 * ritmo da semana (R7).
 */
export const ContentPlanCampaign = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  origin_kind: Slug,
  origin_reason: Slug,
  instagram_media_id: z.string().nullable(),
  instagram_kind: Slug.nullable(),
  published_at: z.iso.datetime({ offset: true }).nullable(),
  objective: Slug,
  situation: Slug,
  requested_at: z.iso.datetime({ offset: true }),
  starts_on: Dia.nullable(),
  ends_on: Dia.nullable(),
  daily_budget_micros: z.int().min(0),
  spend_micros: z.int().min(0),
  planned_micros: z.int().min(0).nullable(),
  orders: z.int().min(0).nullable(),
  revenue_micros: z.int().nullable(),
  cost_per_order_micros: z.int().min(0).nullable(),
  return: Razao.nullable(),
  coupon: z.strictObject({ code: z.string(), status: Slug, uses: z.int().min(0).nullable() }).nullable(),
  in_rhythm: z.boolean(),
  action_id: z.uuid().nullable(),
  /**
   * O alcance (pessoas diferentes) e a frequência (as impressões sobre o alcance: quantas vezes, em média, cada pessoa viu)
   * da campanha até `to`, pela leitura da Meta que já existe: o alcance de 30 dias da campanha (`reach_30d`, P23, até a
   * véspera da última leitura) e as impressões dos anúncios dela na mesma janela. Nulo para quem não vê os números, sem a
   * leitura, no Google e na campanha que começou antes da janela de 30 dias (o alcance não se soma, e a janela não a cobre
   * inteira).
   */
  reach: z.strictObject({ people: z.int().min(0), impressions: z.int().min(0), frequency: Razao.nullable(), to: Dia }).nullable(),
});
export type ContentPlanCampaign = z.infer<typeof ContentPlanCampaign>;

/**
 * As campanhas do plano (D-PC-64, o bloco D do resumo): quantas; e, para quem vê as campanhas (`campanhas.ver`, D-PC-63), os
 * números somados (a verba gasta e a planejada, os pedidos e a receita das campanhas de pedidos, o custo por pedido e o
 * retorno no caixa), cada campanha e o ritmo da semana (quantas estão no ritmo aprovado desta semana e os avisos da última
 * conferência dele). Sem `campanhas.ver`, só quantas: `totals`, `items` e `rhythm` vêm nulos.
 */
export const ContentPlanCampaignsSummary = z.strictObject({
  count: z.int().min(0),
  totals: z
    .strictObject({
      spend_micros: z.int().min(0),
      planned_micros: z.int().min(0),
      orders: z.int().min(0),
      revenue_micros: z.int(),
      orders_campaigns: z.int().min(0),
      orders_spend_micros: z.int().min(0),
      cost_per_order_micros: z.int().min(0).nullable(),
      return: Razao.nullable(),
    })
    .nullable(),
  items: z.array(ContentPlanCampaign).nullable(),
  rhythm: z.strictObject({ week_from: Dia, in_rhythm: z.int().min(0), warnings: z.int().min(0), checked_on: Dia.nullable() }).nullable(),
  /** Até quando os números valem: o período lido (do primeiro pedido até hoje, no fuso da loja). */
  period: z.strictObject({ from: Dia, to: Dia }).nullable(),
});
export type ContentPlanCampaignsSummary = z.infer<typeof ContentPlanCampaignsSummary>;

/**
 * A campanha do destaque e as campanhas do plano (PC9, parte 3). Com a função `plano_conteudo` desligada,
 * `availability.status` é `desligado_pela_liame`, sem a campanha do destaque e com as campanhas como estão.
 */
export const ContentPlanCampaignsResponse = z.strictObject({
  plan_id: z.uuid(),
  generated_at: z.iso.datetime({ offset: true }),
  timezone: z.string(),
  availability: z.strictObject({ status: Slug }),
  highlight: ContentPlanHighlightCampaign.nullable(),
  campaigns: ContentPlanCampaignsSummary,
});
export type ContentPlanCampaignsResponse = z.infer<typeof ContentPlanCampaignsResponse>;
