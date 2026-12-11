import { z } from 'zod';

// A campanha nova na Meta, criada pausada (A4, X5, parte 1; P10 aprovado em 05/10/2026; D-A4-31, D-A4-35, D-A4-40 e
// D-A4-41): a peça de texto aprovada em Criativos, com a foto ou o vídeo da loja (Fotos), vira um pedido de criar a
// campanha, o conjunto e o anúncio na Meta, tudo pausado. O pedido espera a aprovação com o código do app em Aprovações;
// ativar é outro pedido (a parte 3).

export const NEW_CAMPAIGN_OBJECTIVES = ['cardapio', 'whatsapp', 'alcance', 'seguidores'] as const;
/**
 * O que a pessoa quer do anúncio: pedidos pelo cardápio da loja, conversas no WhatsApp da Página e, da R6 do plano da
 * região (D-RG-48), ser conhecido no raio (`alcance`: o botão leva ao cardápio, no máximo 2 vezes por pessoa a cada 7
 * dias) e seguidores no Instagram (`seguidores`: o destino é o perfil do Instagram ligado à Página). Alcance e
 * seguidores dividem até 25% do teto do mês (D-RG-49).
 */
export const NewCampaignObjective = z.enum(NEW_CAMPAIGN_OBJECTIVES);
export type NewCampaignObjective = z.infer<typeof NewCampaignObjective>;

export const NEW_CAMPAIGN_STATUSES = ['pedida', 'criando', 'criada', 'nao_criada', 'cancelada'] as const;
/**
 * `pedida` (espera a aprovação, ou aprovada e esperando a vez), `criando` (o Liame cria na Meta, passo a passo), `criada`
 * (a campanha, o conjunto e o anúncio existem na Meta, pausados), `nao_criada` (a Meta recusou, ou a mídia saiu: o
 * porquê em `error`; o que já existia ficou pausado) ou `cancelada` (o pedido foi recusado ou expirou).
 */
export const NewCampaignStatus = z.enum(NEW_CAMPAIGN_STATUSES);
export type NewCampaignStatus = z.infer<typeof NewCampaignStatus>;

/** O código do bairro no IBGE: 10 algarismos (o município e mais 3). Conferido sem regex (V48). */
const soAlgarismos = (v: string): boolean => v.length > 0 && [...v].every((c) => c >= '0' && c <= '9');
export const DistrictCode = z.string().length(10).refine(soAlgarismos, 'o código do bairro no IBGE tem 10 algarismos');
/** Até 20 bairros por campanha (R6, D-RG-53). */
export const NEW_CAMPAIGN_DISTRICTS_MAX = 20;

/** O id de uma publicação no Instagram (só algarismos). */
const InstagramMediaId = z.string().regex(/^[0-9]{1,40}$/, 'o id da publicação no Instagram tem só algarismos');

/** Um código curto em minúsculas (a lista de valores pode crescer, V23). */
const Slug = z.string().regex(/^[a-z0-9_]+$/).max(60);

/**
 * Os tipos de post do Instagram que viram campanha nova, como "Do seu Instagram" os grava: o Reels (A4, X5, parte 6;
 * D-A4-46) e, desde a PC9, parte 1, a foto e o carrossel. O guia "Use Posts as Instagram Ads" da Meta (lido em
 * 30/11/2026, v27.0) aceita o post do feed com uma foto, um vídeo, um carrossel ou um Reels e o Story ativo; o vídeo do
 * feed fica de fora (o mesmo guia recusa o post do Instagram TV, que a leitura não separa dele), e o Story não está na
 * leitura de "Do seu Instagram".
 */
export const NEW_CAMPAIGN_INSTAGRAM_KINDS = ['reels', 'foto', 'carrossel'] as const;
export type NewCampaignInstagramKind = (typeof NEW_CAMPAIGN_INSTAGRAM_KINDS)[number];
/** O tipo do post vira campanha nova: o Reels, a foto ou o carrossel. Uma regra só, para o servidor e a tela. */
export const instagramKindForCampaign = (kind: string): NewCampaignInstagramKind | null =>
  (NEW_CAMPAIGN_INSTAGRAM_KINDS as readonly string[]).includes(kind) ? (kind as NewCampaignInstagramKind) : null;

export const MEDIA_CONFIRMATIONS = ['sem_bebida', 'so_a_bebida_da_oferta'] as const;
/**
 * O que a pessoa confirma sobre a foto, o vídeo ou o post do anúncio (D-A4-59, a parte 0 do anúncio de bebida, aprovada
 * pelo dono em 07/12/2026): `sem_bebida`, a mídia não mostra bebida alcoólica (nem copo, garrafa ou lata de bebida, nem
 * alguém bebendo). Na peça de bebida (X10; D-A4-53), só na campanha nova: `so_a_bebida_da_oferta`, a foto mostra só a
 * bebida da oferta, sem ninguém bebendo e sem pessoa que pareça ter menos de 25 anos. O Liame não vê o que a foto mostra:
 * a confirmação é da pessoa e fica na auditoria do pedido. Vale na campanha nova, no teste de criativo e, desde a X10, na
 * campanha nova no Google (os dois últimos aceitam só `sem_bebida`). Enum só no pedido (V23).
 */
export const MediaConfirmation = z.enum(MEDIA_CONFIRMATIONS);
export type MediaConfirmation = z.infer<typeof MediaConfirmation>;

/**
 * A campanha nova sai de uma de duas origens, nunca das duas: a peça aprovada em Criativos com uma foto ou um vídeo de
 * Fotos (`piece_id` e `media_id`), ou um post já publicado no Instagram da Página (`instagram_media_id`): o Reels (A4,
 * X5, parte 6; D-A4-46) e, desde a PC9, parte 1, a foto e o carrossel. O post vai como está: a mídia e a legenda; o
 * Liame põe o botão e o rastreio.
 */
export const CreateNewCampaignRequest = z
  .strictObject({
    brand_id: z.uuid(),
    /** Uma peça aprovada em Criativos; vai a versão atual dela. Junto com `media_id`. */
    piece_id: z.uuid().optional(),
    /** Uma foto ou um vídeo pronto de Fotos, da marca. Junto com `piece_id`. */
    media_id: z.uuid().optional(),
    /**
     * Um post de Fotos › Do seu Instagram (o Reels, a foto ou o carrossel), do Instagram ligado à Página da marca. Sem
     * `piece_id` e `media_id`.
     */
    instagram_media_id: InstagramMediaId.optional(),
    /** A loja do raio: o ponto dela precisa estar no endereço (D-A4-41; D-RG-14). */
    unit_id: z.uuid(),
    /** O nome da campanha na Meta e em Resultados. */
    name: z.string().trim().min(1).max(80),
    objective: NewCampaignObjective,
    /** O raio em volta da loja, de 1 a 15 km, em passos de 0,5 km. Ou o raio, ou os bairros (`districts`). */
    radius_km: z
      .number()
      .min(1)
      .max(15)
      .refine((v) => Number.isInteger(v * 2), 'o raio vai em passos de 0,5 km')
      .optional(),
    /**
     * Os bairros do município da loja (R6, parte 3; D-RG-53), pelo código do IBGE, de 1 a 20, sem repetir: cada um vai
     * para a Meta como o bairro dela (quando a busca de lugares da Meta acha o mesmo nome na cidade) ou como um círculo no
     * centro do bairro (D-RG-54). Os bairros vêm de `GET /v1/new-campaigns/districts`, já com o centro achado.
     */
    districts: z
      .array(DistrictCode)
      .min(1)
      .max(NEW_CAMPAIGN_DISTRICTS_MAX)
      .refine((l) => new Set(l).size === l.length, 'o mesmo bairro duas vezes')
      .optional(),
    /** A verba diária, em micros da moeda da conta de anúncios (R$ 30,00 = 30000000), sem fração de centavo. */
    daily_budget_micros: z.int().min(10_000).max(100_000_000_000),
    /** O último dia, no fuso da empresa; ausente, a campanha não tem data de fim. */
    end_date: z.iso.date().optional(),
    /**
     * A sugestão do plano de conteúdo de onde o pedido saiu ("Usar a sugestão", PC9, parte 2; D-PC-65): a aberta, do mesmo
     * post (`instagram_media_id`). O Liame confere de novo o post antes (a janela de 7 dias e a régua, D-PC-57) e guarda a
     * origem e o porquê, como estavam, no pedido e na campanha. Opcional: sem ela, o pedido de sempre.
     */
    suggestion_id: z.uuid().optional(),
    /**
     * A pessoa confirma que a foto, o vídeo ou o post não mostra bebida alcoólica (`sem_bebida`; D-A4-59) ou, na peça de
     * bebida (X10; D-A4-53), que a foto mostra só a bebida da oferta, sem ninguém bebendo e sem pessoa que pareça ter menos
     * de 25 anos (`so_a_bebida_da_oferta`). Opcional no schema, para não apertar o pedido de antes (V97); sem a confirmação
     * certa para a peça, o pedido é recusado (422 `midia-sem-confirmacao`). Fica na campanha e na auditoria do pedido.
     */
    media_confirmation: MediaConfirmation.optional(),
  })
  .refine(
    (b) =>
      b.instagram_media_id === undefined ? b.piece_id !== undefined && b.media_id !== undefined : b.piece_id === undefined && b.media_id === undefined,
    { error: 'Mande a peça com a foto ou o vídeo de Fotos, ou o post do Instagram: um dos dois.' },
  )
  .refine((b) => (b.radius_km === undefined) !== (b.districts === undefined), { error: 'Mande o raio em volta da loja ou os bairros: um dos dois.' });
export type CreateNewCampaignRequest = z.infer<typeof CreateNewCampaignRequest>;

/**
 * De onde a campanha nova veio, quando ela nasceu de uma sugestão do plano de conteúdo (PC9, parte 2; D-PC-65): o tipo da
 * sugestão (`post`, "Impulsionar o que foi bem"; `destaque`, a campanha do destaque do plano, PC9 parte 3; a lista pode
 * crescer, V23) e o porquê dela, com o número e a data da
 * leitura, congelados na hora do pedido. `current_value` é o número de agora (os envios e os salvos por mil alcançados do
 * post, pela leitura de agora), para o Pro comparar; nulo quando o post saiu da leitura ou não tem os números.
 */
export const NewCampaignOrigin = z.strictObject({
  /** A sugestão (nula se ela saiu); o tipo e o porquê em código (`pedidos` ou `engajamento`). */
  suggestion_id: z.uuid().nullable(),
  suggestion_kind: Slug,
  reason: Slug,
  /** O porquê em palavras, com os números, como estava no pedido. */
  why: z.string(),
  /** De onde vieram os números (a leitura do Instagram e o caixa do Regem), em palavras. */
  source: z.string(),
  /** O número que decidiu (os envios e os salvos por mil alcançados) e a hora da leitura dele. */
  value: z.number().nullable(),
  read_at: z.iso.datetime({ offset: true }).nullable(),
  /** Quem pediu a partir da sugestão, e quando. */
  used_by: z.string().nullable(),
  used_at: z.iso.datetime({ offset: true }),
  current_value: z.number().nullable(),
  current_read_at: z.iso.datetime({ offset: true }).nullable(),
});
export type NewCampaignOrigin = z.infer<typeof NewCampaignOrigin>;

/**
 * O cupom exclusivo da campanha do destaque (PC9, parte 3; D-PC-61), como foi pedido: o código, o desconto (o mesmo do
 * cupom da oferta, `source_code`: o tipo, `percentual`, `valor` ou `frete_gratis`, o percentual com duas casas ou o valor,
 * o teto, o pedido mínimo e o limite por cliente) e a validade. Ele é criado no Regem só quando o pedido da campanha é
 * aprovado, junto com ela, e vai no link do anúncio (`?cupom=`). `status`: `a_criar` (espera a aprovação e a criação),
 * `criado` (existe no Regem), `desativado` (a campanha não nasceu, e o cupom criado foi desativado) ou `nao_criado` (a
 * campanha não nasceu antes de o cupom ser criado). A lista pode crescer (V23).
 */
export const NewCampaignCoupon = z.strictObject({
  code: z.string(),
  kind: Slug,
  percent: z.string().nullable(),
  value_micros: z.int().min(0).nullable(),
  max_discount_micros: z.int().min(0).nullable(),
  min_order_micros: z.int().min(0).nullable(),
  max_per_customer: z.int().min(1).nullable(),
  valid_from: z.iso.date(),
  valid_until: z.iso.date(),
  source_code: z.string().nullable(),
  status: Slug,
});
export type NewCampaignCoupon = z.infer<typeof NewCampaignCoupon>;

export const NewCampaignResponse = z.strictObject({
  id: z.uuid(),
  brand_id: z.uuid(),
  /** A peça e a versão dela; nulas na campanha a partir de um post do Instagram. */
  piece_id: z.uuid().nullable(),
  piece_version: z.int().min(1).nullable(),
  /** A foto ou o vídeo de Fotos; nulo na campanha a partir de um post do Instagram. */
  media_id: z.uuid().nullable(),
  /** O post do Instagram de onde a campanha saiu (o Reels, D-A4-46; a foto e o carrossel, PC9); nulo na campanha com a peça. */
  instagram_media_id: z.string().nullable(),
  /**
   * O tipo desse post (PC9, parte 1), guardado na campanha quando ela foi pedida: `reels`, `foto` ou `carrossel`. Nulo na
   * campanha com a peça. Texto: a lista pode crescer (V23).
   */
  instagram_kind: Slug.nullable(),
  /**
   * O post como o Liame leu do Instagram (a legenda, o link, a miniatura e o dia): o nome ficou do Reels, e desde a PC9
   * vale também para a foto e o carrossel. Nulo na campanha com a peça, ou quando o post saiu da leitura do Instagram da
   * marca.
   */
  reels: z
    .strictObject({ caption: z.string(), permalink: z.string().nullable(), thumbnail_url: z.string().nullable(), published_at: z.iso.datetime() })
    .nullable(),
  unit_id: z.uuid(),
  name: z.string(),
  objective: NewCampaignObjective,
  /** O raio em volta da loja; nulo na campanha por bairros. */
  radius_km: z.number().nullable(),
  /**
   * Os bairros da campanha por bairros (R6, parte 3), como foram para o pedido: o código e o nome do IBGE, se vai como o
   * bairro da Meta (`meta`) ou como um círculo no centro, e o raio do círculo. Nulo na campanha com raio.
   */
  districts: z.array(z.strictObject({ code: z.string(), name: z.string(), meta: z.boolean(), radius_km: z.number() })).nullable(),
  daily_budget_micros: z.int(),
  end_date: z.iso.date().nullable(),
  /** O cardápio da loja (o destino de "pedidos pelo cardápio" e de "ser conhecido no raio"); nulo no WhatsApp e em seguidores. */
  link: z.string().nullable(),
  /** A estimativa de público da Meta no raio quando a pessoa pediu (R6, D-RG-50): o mínimo e o máximo; nula sem estimativa. */
  audience: z.strictObject({ lower: z.int(), upper: z.int() }).nullable(),
  status: NewCampaignStatus,
  /** O pedido em Aprovações. */
  action_id: z.uuid().nullable(),
  /** O porquê de `nao_criada`, em palavras. */
  error: z.string().nullable(),
  /** Ativada pelo Liame (A4, X5, parte 3): rodando na Meta, depois da revisão dela. A volta é pausar. */
  active: z.boolean(),
  activated_at: z.iso.datetime({ offset: true }).nullable(),
  /** O pedido de ativar (ou a volta, pausar) que ainda espera a decisão ou a execução, se houver. */
  pending_action_id: z.uuid().nullable(),
  /** O que já existe na Meta (os ids), na ordem em que o Liame cria; e a conta de anúncios (para o link do Gerenciador). */
  meta: z.strictObject({
    account_id: z.string().nullable(),
    campaign_id: z.string().nullable(),
    adset_id: z.string().nullable(),
    video_id: z.string().nullable(),
    creative_id: z.string().nullable(),
    ad_id: z.string().nullable(),
  }),
  created_at: z.iso.datetime({ offset: true }),
  /**
   * A origem e o porquê, quando a campanha nasceu de uma sugestão do plano de conteúdo (PC9, parte 2; D-PC-65); nula no
   * pedido de sempre. Opcional: a resposta de antes de 01/12/2026 não traz.
   */
  origin: NewCampaignOrigin.nullable().optional(),
  /** O cupom exclusivo da campanha do destaque (PC9, parte 3; D-PC-61); nulo sem cupom. Opcional: a resposta de antes não traz. */
  coupon: NewCampaignCoupon.nullable().optional(),
});
export type NewCampaignResponse = z.infer<typeof NewCampaignResponse>;

// ---------------------------------------------------------------- as opções da gaveta (A4, X5, parte 2; P42)

export const NewCampaignOptionsQuery = z.strictObject({ brand_id: z.uuid() });
export type NewCampaignOptionsQuery = z.infer<typeof NewCampaignOptionsQuery>;

/** O que impede pedir a campanha nova agora: o mesmo `code` e as mesmas palavras da recusa de `POST /v1/new-campaigns`. */
export const NewCampaignBlock = z.strictObject({ code: z.string(), title: z.string(), detail: z.string() });
export type NewCampaignBlock = z.infer<typeof NewCampaignBlock>;

export const NewCampaignUnitOption = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  /** O endereço da loja numa linha (rua, número e bairro), quando há. */
  address: z.string().nullable(),
  /** O ponto da loja está no endereço: a campanha só nasce assim (D-A4-41; D-RG-14). */
  has_address: z.boolean(),
  /** O raio de entrega da loja, em km, quando a loja informou (a gaveta oferece como uma das opções do raio). */
  delivery_radius_km: z.number().nullable(),
  /** "Pedidos pelo cardápio" vale para esta loja; quando não, `menu_block` diz o porquê, com as palavras da recusa. */
  menu_available: z.boolean(),
  menu_block: z.string().nullable(),
});
export type NewCampaignUnitOption = z.infer<typeof NewCampaignUnitOption>;

export const NewCampaignOptionsResponse = z.strictObject({
  /** A função `campanha_nova` ligada para esta marca. Desligada, a tela não mostra o botão. */
  enabled: z.boolean(),
  /** O que impede pedir agora (a função, a conta de anúncios, a Página), na ordem em que a rota confere. Vazio: dá. */
  blocks: z.array(NewCampaignBlock),
  /** A conta de anúncios da Meta da marca (uma só), a Página que assina o anúncio e o Instagram ligado a ela. */
  ad_account: z.strictObject({ name: z.string(), currency: z.string().nullable() }).nullable(),
  page: z.strictObject({ name: z.string() }).nullable(),
  instagram: z.strictObject({ name: z.string() }).nullable(),
  units: z.array(NewCampaignUnitOption),
  /** O teto por campanha da Meta (a verba diária), quando a empresa definiu; a verba acima dele é recusada. */
  campaign_cap_micros: z.int().nullable(),
  /**
   * O teto de alcance e seguidores no mês (R6, D-RG-49): 25% do teto do mês da empresa (`cap_micros`), o que já está
   * reservado para campanhas assim, pedidas ou ativas, até o fim do mês (`used_micros`) e os dias que faltam, contando
   * hoje (`days_left`). Nulo quando a empresa ainda não definiu o teto do mês.
   */
  top_of_funnel: z.strictObject({ cap_micros: z.int(), used_micros: z.int(), days_left: z.int() }).nullable(),
  /** A campanha nova mais recente de cada peça da marca (a cancelada fica fora): a tela mostra em que pé ela está. */
  by_piece: z.array(
    z.strictObject({ piece_id: z.uuid(), campaign_id: z.uuid(), status: NewCampaignStatus, active: z.boolean(), action_id: z.uuid().nullable() }),
  ),
  /**
   * O mesmo para cada post do Instagram da marca que virou campanha nova: o Reels (A4, X5, parte 6) e, desde a PC9,
   * parte 1, a foto e o carrossel. O nome ficou do Reels.
   */
  by_reels: z.array(
    z.strictObject({ instagram_media_id: z.string(), campaign_id: z.uuid(), status: NewCampaignStatus, active: z.boolean(), action_id: z.uuid().nullable() }),
  ),
});
export type NewCampaignOptionsResponse = z.infer<typeof NewCampaignOptionsResponse>;

// ---------------------------------------------------------------- a estimativa de público no raio (R6, parte 2; D-RG-50)

export const NewCampaignAudienceQuery = z.strictObject({
  brand_id: z.uuid(),
  /** A loja do raio (o ponto dela no endereço). */
  unit_id: z.uuid(),
  /** O raio em volta da loja, de 1 a 15 km, em passos de 0,5 km. Ou o raio, ou os bairros. */
  radius_km: z.coerce
    .number()
    .min(1)
    .max(15)
    .refine((v) => Number.isInteger(v * 2), 'o raio vai em passos de 0,5 km')
    .optional(),
  /** Os bairros (R6, parte 3): os códigos do IBGE separados por vírgula, de 1 a 20. */
  districts: z
    .string()
    .max(NEW_CAMPAIGN_DISTRICTS_MAX * 11)
    .refine((v) => {
      const l = v.split(',');
      return l.length <= NEW_CAMPAIGN_DISTRICTS_MAX && l.every((c) => c.length === 10 && soAlgarismos(c));
    }, 'os bairros vão pelo código do IBGE (10 algarismos), separados por vírgula, até 20')
    .optional(),
}).refine((q) => (q.radius_km === undefined) !== (q.districts === undefined), { error: 'Mande o raio ou os bairros: um dos dois.' });
export type NewCampaignAudienceQuery = z.infer<typeof NewCampaignAudienceQuery>;

/**
 * A estimativa da Meta para o raio (18 anos ou mais): `pronta` (com o mínimo e o máximo e se dá para a Meta entregar:
 * `enough`, o máximo a partir de `minimum` pessoas), `sem_estimativa` (a Meta não estimou: não quer dizer público vazio)
 * ou `indisponivel` (sem conta de anúncios, sem o ponto da loja, ou a Meta não respondeu agora).
 */
export const NewCampaignAudienceResponse = z.strictObject({
  status: z.enum(['pronta', 'sem_estimativa', 'indisponivel']),
  lower: z.int().nullable(),
  upper: z.int().nullable(),
  minimum: z.int(),
  enough: z.boolean().nullable(),
});
export type NewCampaignAudienceResponse = z.infer<typeof NewCampaignAudienceResponse>;

// ---------------------------------------------------------------- os bairros da campanha (R6, parte 3; D-RG-53 a D-RG-56)

export const NewCampaignDistrictsQuery = z.strictObject({
  brand_id: z.uuid(),
  /** A loja: os bairros são os do município dela. */
  unit_id: z.uuid(),
  /** Os bairros escolhidos pela busca (`/districts/search`), além dos sugeridos: os códigos do IBGE separados por vírgula. */
  extra: z
    .string()
    .max(NEW_CAMPAIGN_DISTRICTS_MAX * 11)
    .refine((v) => {
      const l = v.split(',');
      return l.length <= NEW_CAMPAIGN_DISTRICTS_MAX && l.every((c) => c.length === 10 && soAlgarismos(c));
    }, 'os bairros vão pelo código do IBGE (10 algarismos), separados por vírgula, até 20')
    .optional(),
});
export type NewCampaignDistrictsQuery = z.infer<typeof NewCampaignDistrictsQuery>;

export const NewCampaignDistrict = z.strictObject({
  /** O código do bairro no IBGE. */
  code: z.string(),
  name: z.string(),
  /** Uma das áreas de entrega da loja (Minha marca › Região): vem marcado ao abrir (D-RG-55). */
  delivery_area: z.boolean(),
  /** Os pedidos do bairro na última leitura do Regem (Sua região) e os dias dela; nulos sem pedidos. */
  orders: z.int().nullable(),
  orders_days: z.int().nullable(),
  /**
   * Como o bairro vai para a Meta (D-RG-54): `meta` (o bairro dela: a busca de lugares achou o mesmo nome na cidade),
   * `circulo` (um círculo no centro do bairro, do tamanho dele pelo IBGE), `procurando` (o Liame ainda procura o centro
   * do bairro: pergunte de novo em alguns segundos) ou `sem_centro` (o mapa não achou o bairro: não dá para escolher).
   * Texto, para a lista poder crescer.
   */
  how: z.string(),
  /** O raio do círculo, de 1 a 3 km; nulo enquanto o centro não foi achado. */
  radius_km: z.number().nullable(),
  /** O centro do bairro a partir da loja, em km (para leste e para norte), para a prévia em escala; nulos sem o centro. */
  x_km: z.number().nullable(),
  y_km: z.number().nullable(),
});
export type NewCampaignDistrict = z.infer<typeof NewCampaignDistrict>;

/**
 * Os bairros que a gaveta sugere (D-RG-55): as áreas de entrega da loja, os bairros com pedidos e os da busca, cada um
 * com o jeito de ir para a Meta. `status`: `pronta` ou `sem_cidade` (a loja sem o ponto no endereço ou sem o município).
 * `pending`: há bairro `procurando` (a gaveta pergunta de novo). `unmatched`: áreas de entrega que não estão entre os
 * bairros do IBGE do município.
 */
export const NewCampaignDistrictsResponse = z.strictObject({
  status: z.enum(['pronta', 'sem_cidade']),
  city: z.string().nullable(),
  maximum: z.int(),
  items: z.array(NewCampaignDistrict),
  pending: z.boolean(),
  unmatched: z.array(z.string()),
});
export type NewCampaignDistrictsResponse = z.infer<typeof NewCampaignDistrictsResponse>;

export const NewCampaignDistrictSearchQuery = z.strictObject({
  brand_id: z.uuid(),
  unit_id: z.uuid(),
  /** O nome (ou o começo dele), sem diferença de acento e de maiúscula; de 2 a 60 letras. */
  q: z.string().trim().min(2).max(60),
});
export type NewCampaignDistrictSearchQuery = z.infer<typeof NewCampaignDistrictSearchQuery>;

/** Os bairros do IBGE do município da loja com o nome procurado, até 10, por nome. */
export const NewCampaignDistrictSearchResponse = z.strictObject({
  items: z.array(z.strictObject({ code: z.string(), name: z.string() })),
});
export type NewCampaignDistrictSearchResponse = z.infer<typeof NewCampaignDistrictSearchResponse>;
