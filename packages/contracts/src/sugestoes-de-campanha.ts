import { z } from 'zod';
import { NewCampaignObjective } from './campanhas-novas.js';
import { InstagramMedia } from './fotos.js';

// As sugestões de campanha do plano de conteúdo (PC9, parte 2; `docs/plano-conteudo.md` §8 e §10; protótipo P50 aprovado
// pelo dono em 30/11/2026, com as decisões D-PC-52 a D-PC-65 na recomendada). O código, sem IA, sugere a campanha a partir
// do post que foi bem ("Impulsionar o que foi bem") e do cardápio (o ranking da PC4). Nada vira campanha sozinho: "Usar a
// sugestão" abre a gaveta da campanha nova (P42), pré-preenchida, e o pedido vai a Aprovações, com o teto de verba.

const Slug = z.string().regex(/^[a-z0-9_]+$/).max(60);
const Dia = z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/);
const Quantidade = z.string().regex(/^[0-9]+(\.[0-9]+)?$/);

/**
 * As regras das sugestões que a tela e o servidor dividem (D-PC-53 a D-PC-58): no máximo 2 abertas e 3 novas por semana;
 * o post de 24 horas a 7 dias depois de publicado, "ainda contando" até 48 horas; os 20% melhores dos últimos 50 posts lidos
 * ou 3 pedidos; R$ 6 por dia, por 5 dias; o raio de 5 km fora do objetivo de pedidos; o produto dispensado volta em 28 dias.
 */
export const CAMPAIGN_SUGGESTION_RULES = {
  openMax: 2,
  weekMax: 3,
  minHours: 24,
  countingHours: 48,
  windowDays: 7,
  pool: 50,
  topShare: 0.2,
  minOrders: 3,
  dailyBudgetMicros: 6_000_000,
  days: 5,
  radiusKm: 5,
  productReturnDays: 28,
} as const;

export const CampaignSuggestionsQuery = z.strictObject({ brand_id: z.uuid() });
export type CampaignSuggestionsQuery = z.infer<typeof CampaignSuggestionsQuery>;

/** Um post entre os melhores da conta (o Pro: os 5 de cima), pelos envios e salvos por mil alcançados. */
export const CampaignSuggestionTopPost = z.strictObject({
  id: z.string().min(1).max(40),
  kind: Slug,
  published_at: z.iso.datetime({ offset: true }),
  reach: z.int().min(0),
  value: z.number().min(0),
});

/** A média de um formato da conta (o Pro): quantos posts lidos e os envios e salvos por mil alcançados. */
export const CampaignSuggestionFormat = z.strictObject({ kind: Slug, posts: z.int().min(0), value: z.number().min(0).nullable() });

/** Um produto com destaque no ranking (o Pro da sugestão pelo cardápio). */
export const CampaignSuggestionProduct = z.strictObject({
  code: z.string().min(1).max(120),
  name: z.string(),
  rank: z.int().min(1),
  quantity: Quantidade,
  previous_quantity: Quantidade,
  /** O porquê dele no ranking: `vende_bem_nunca_apareceu`, `margem_boa_pouca_venda` ou `subindo` (V23). */
  highlight: Slug,
  /** Em quantos posts do Instagram ele apareceu (pela legenda, D-PC-35). */
  instagram_posts: z.int().min(0),
});

/**
 * O porquê, com os números e a data da leitura (D-PC-57, D-PC-58 e D-PC-62): a frase do código (`text`), de onde vieram
 * os números (`source`) e, para o Pro, os números por trás. No post: a taxa por mil alcançados (`value`), a posição entre
 * os lidos (`rank` de `pool`), a linha dos 20% melhores (`line_rank`, `line_value`), os pedidos pelo link (`orders`), os 5
 * melhores e a média de cada formato. No cardápio: os produtos com destaque, na ordem da sugestão.
 */
export const CampaignSuggestionWhy = z.strictObject({
  text: z.string(),
  source: z.string(),
  read_at: z.iso.datetime({ offset: true }).nullable(),
  value: z.number().min(0).nullable(),
  rank: z.int().min(1).nullable(),
  pool: z.int().min(0).nullable(),
  line_rank: z.int().min(1).nullable(),
  line_value: z.number().min(0).nullable(),
  orders: z.int().min(0).nullable(),
  best: z.array(CampaignSuggestionTopPost),
  formats: z.array(CampaignSuggestionFormat),
  products: z.array(CampaignSuggestionProduct),
});
export type CampaignSuggestionWhy = z.infer<typeof CampaignSuggestionWhy>;

/**
 * O que a sugestão propõe para a campanha nova (D-PC-55 e D-PC-56), calculado na leitura: o objetivo pelo objetivo do plano
 * (o post que trouxe pedidos vai como pedidos; alcance e seguidores dentro dos 25% do teto do mês) e o porquê dele em código
 * (`objective_reason`); R$ 6 por dia, por 5 dias, a verba diária baixando para o que cabe no teto por campanha e no que sobra
 * do mês (`budget.status`: `cabe`, `baixou`, `acabou` ou `sem_teto`); o fim; a loja e o raio (o de entrega com o objetivo
 * de pedidos, `radius_source` = `entrega`; 5 km nos outros). A pessoa muda tudo na gaveta da campanha nova.
 */
export const CampaignSuggestionProposal = z.strictObject({
  objective: NewCampaignObjective,
  objective_reason: Slug,
  /** O objetivo do plano de conteúdo em andamento (`marca`, `engajamento`, `seguidores`, `produto` ou `sugerir`); nulo sem plano. */
  plan_objective: Slug.nullable(),
  daily_budget_micros: z.int().min(0),
  days: z.int().min(1).max(31),
  total_micros: z.int().min(0),
  end_date: Dia,
  unit_id: z.uuid().nullable(),
  radius_km: z.number().min(1).max(15).nullable(),
  radius_source: Slug,
  budget: z.strictObject({
    status: Slug,
    /** O mês (`AAAA-MM`) e quantos dias faltam nele, contando hoje. */
    period: z.string().regex(/^[0-9]{4}-[0-9]{2}$/),
    days_left: z.int().min(0),
    /** O teto do mês da empresa e o que sobra dele (nulos sem teto); o teto por campanha da Meta (nulo sem ele). */
    month_cap_micros: z.int().min(0).nullable(),
    remaining_micros: z.int().nullable(),
    campaign_cap_micros: z.int().min(0).nullable(),
  }),
});
export type CampaignSuggestionProposal = z.infer<typeof CampaignSuggestionProposal>;

/**
 * O desconto de um cupom, como a lista do Liame guarda e o contrato de cupons cria (§3.3): o tipo (`percentual`, `valor` ou
 * `frete_gratis`; V23), o percentual com duas casas ou o valor, o teto do desconto, o pedido mínimo e o limite por cliente.
 */
export const CampaignCouponDiscount = z.strictObject({
  kind: Slug,
  percent: z.string().nullable(),
  value_micros: z.int().min(0).nullable(),
  max_discount_micros: z.int().min(0).nullable(),
  min_order_micros: z.int().min(0).nullable(),
  max_per_customer: z.int().min(1).nullable(),
});
export type CampaignCouponDiscount = z.infer<typeof CampaignCouponDiscount>;

/**
 * O cupom exclusivo da campanha do destaque (PC9, parte 3; D-PC-61), como sairia agora: `status` `exclusivo` (um cupom só
 * da campanha, criado no Regem no mesmo pedido de Aprovações, quando ele for aprovado, com o mesmo desconto do cupom da
 * oferta: `code` e `discount`) ou por que não sai, e a campanha vai com o link rastreado: `sem_oferta` (o destaque não é
 * uma oferta), `sem_regem` (a loja não está ligada ao Regem), `sem_cupom_da_oferta` (a oferta não cita, pelo código, um
 * cupom do Regem da loja que vale hoje), `cupom_da_oferta_nao_copia` (o cupom da oferta tem uma regra que a criação não
 * carrega), `sem_cupons_criar` (a ligação com o Regem não cria cupom) ou `escrita_desligada` (a criação de cupom no Regem
 * não está ligada para a empresa). A lista pode crescer (V23). `source_code`: o cupom da oferta, de onde vem o desconto.
 */
export const CampaignHighlightCoupon = z.strictObject({
  status: Slug,
  code: z.string().regex(/^[A-Z0-9]{4,20}$/).nullable(),
  source_code: z.string().nullable(),
  discount: CampaignCouponDiscount.nullable(),
});
export type CampaignHighlightCoupon = z.infer<typeof CampaignHighlightCoupon>;

/**
 * A campanha do destaque (PC9, parte 3; D-PC-59 e D-PC-60): o plano, o destaque (`kind`: `produto`, `oferta`, `evento` ou
 * `objetivo`, "Divulgar um produto" sem destaque; V23) e o nome dele, a semana dos posts que a escolha conferiu e quando ela
 * saiu (a segunda às 9h, com o ajuste da semana), e o cupom exclusivo (D-PC-61).
 */
export const CampaignSuggestionHighlight = z.strictObject({
  plan_id: z.uuid(),
  kind: Slug,
  label: z.string().nullable(),
  posts_from: Dia,
  posts_to: Dia,
  chosen_at: z.iso.datetime({ offset: true }),
  coupon: CampaignHighlightCoupon,
});
export type CampaignSuggestionHighlight = z.infer<typeof CampaignSuggestionHighlight>;

export const CampaignSuggestion = z.strictObject({
  id: z.uuid(),
  /**
   * `post` ("Impulsionar o que foi bem"), `cardapio` (a sugestão pelo cardápio) ou `destaque` (a campanha do destaque do
   * plano, PC9 parte 3: entra sempre e não conta na semana, D-PC-53). A lista pode crescer (V23).
   */
  kind: Slug,
  /** No post, `pedidos` ou `engajamento`; no cardápio, o destaque do ranking; no destaque, o tipo dele. */
  reason: Slug,
  opened_at: z.iso.datetime({ offset: true }),
  /** Até quando a sugestão vale (o post: 7 dias depois de publicado); nulo no cardápio. */
  expires_at: z.iso.datetime({ offset: true }).nullable(),
  /** O post tem menos de 48 horas: o número ainda está contando, e o Liame confere de novo antes da campanha (D-PC-57). */
  counting: z.boolean(),
  /** O post, como a leitura de "Do seu Instagram" guarda (o mesmo da gaveta da campanha nova); nulo no cardápio. */
  post: InstagramMedia.nullable(),
  /** O produto do cardápio (o código do Regem e o nome); nulo no post. */
  product: z.strictObject({ code: z.string().min(1).max(120), name: z.string() }).nullable(),
  why: CampaignSuggestionWhy,
  /** A proposta da campanha; nula no cardápio, que pede o post antes (D-PC-62). */
  proposal: CampaignSuggestionProposal.nullable(),
  /** A campanha do destaque (só no `destaque`; PC9, parte 3). Opcional: a resposta de antes de 01/12/2026 não traz. */
  highlight: CampaignSuggestionHighlight.nullable().optional(),
});
export type CampaignSuggestion = z.infer<typeof CampaignSuggestion>;

/**
 * A campanha do destaque que não saiu na escolha desta semana (PC9, parte 3; D-PC-59): nenhum post do destaque da semana
 * anterior ficou acima da conta. O plano, o destaque, a segunda da escolha, a semana dos posts e a próxima escolha (nula
 * quando o plano termina sem a campanha).
 */
export const CampaignHighlightWaiting = z.strictObject({
  plan_id: z.uuid(),
  kind: Slug,
  label: z.string().nullable(),
  week_start: Dia,
  posts_from: Dia,
  next_choice: Dia.nullable(),
});
export type CampaignHighlightWaiting = z.infer<typeof CampaignHighlightWaiting>;

/**
 * As sugestões da marca para o cartão "Sugestões de campanha" (D-PC-52): a disponibilidade (`desligado_pela_liame` com a
 * função `plano_conteudo` desligada; `sem_conta_de_anuncios` sem uma conta de anúncios da Meta só; `disponivel`), se quem vê
 * pode usar e dispensar (`can_use`: `campanhas.operar`, D-PC-63), as abertas, a do post que a Meta não deixa impulsionar
 * (`meta_refused`: a Meta respondeu "não" quando a campanha foi criada), as vagas (D-PC-53: as abertas, as novas da semana, de
 * segunda a domingo no fuso da loja, e a primeira da fila) e quando o Liame conferiu pela última vez.
 */
export const CampaignSuggestionsResponse = z.strictObject({
  brand_id: z.uuid(),
  generated_at: z.iso.datetime({ offset: true }),
  /** O fuso da loja (as datas da tela). */
  timezone: z.string(),
  availability: z.strictObject({ status: Slug }),
  can_use: z.boolean(),
  items: z.array(CampaignSuggestion),
  meta_refused: z
    .strictObject({
      suggestion_id: z.uuid(),
      post: InstagramMedia.nullable(),
      why: CampaignSuggestionWhy,
      refused_at: z.iso.datetime({ offset: true }),
    })
    .nullable(),
  slots: z.strictObject({
    open: z.int().min(0),
    open_max: z.int().min(1),
    week: z.int().min(0),
    week_max: z.int().min(1),
    week_from: Dia,
    week_to: Dia,
    next_week_from: Dia,
    /** A primeira da fila (o tipo e o nome curto), quando alguma espera a vez. */
    waiting: z.strictObject({ kind: Slug, label: z.string() }).nullable(),
  }),
  checked_at: z.iso.datetime({ offset: true }).nullable(),
  /**
   * A campanha do destaque que não saiu na escolha desta semana (PC9, parte 3), para a faixa do cartão. Opcional: a resposta
   * de antes de 01/12/2026 não traz.
   */
  highlight_waiting: CampaignHighlightWaiting.nullable().optional(),
});
export type CampaignSuggestionsResponse = z.infer<typeof CampaignSuggestionsResponse>;
