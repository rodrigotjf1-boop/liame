import { z } from 'zod';
import { FOTO_EDICAO_PEDIDO_MAX, FotoEdicaoOpcoes, problemaDoPedidoDaFoto } from './dms-graph.js';
import { MEDIA_CREATE_GRAPH_PROVIDER, MEDIA_CREATE_KINDS, MEDIA_CREATE_PROMPT_MAX, MEDIA_CREATE_PROVIDERS, MEDIA_CREATE_SIZES, MEDIA_CREATE_SOURCES, SegundosDaCriacao } from './midia-criada.js';
import { ChaveNoLugarDoCodigo } from './passkeys.js';

// O plano de conteúdo (`docs/plano-conteudo.md`, aprovado pelo dono em 28/11/2026; base de conhecimento §20). PC4, parte
// 1: o ranking dos produtos do cardápio do Regem, que o plano e as campanhas usam (seção 6.2). Agrupa pelo CÓDIGO do
// produto do Regem, nunca pelo nome escrito no pedido (cada canal escreve o mesmo produto de um jeito). Só leitura; só
// somas da loja, sem dado de pessoa.

const Slug = z.string().regex(/^[a-z0-9_]+$/).max(60);
const Dia = z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/);
const Micros = z.string().regex(/^-?[0-9]+$/);
const Quantidade = z.string().regex(/^[0-9]+(\.[0-9]+)?$/);

export const ContentProductsQuery = z.strictObject({
  brand_id: z.uuid(),
  /** Uma loja da marca; sem ela, a marca inteira. */
  unit_id: z.uuid().optional(),
});
export type ContentProductsQuery = z.infer<typeof ContentProductsQuery>;

export const ContentProduct = z.strictObject({
  /** A posição pelos pedidos (empate: a receita). */
  rank: z.number().int().min(1),
  /** O código do produto no Regem. */
  code: z.string().min(1).max(200),
  /** O nome do cadastro do Regem (o mais usado nos canais da própria loja); sem eles, o mais usado em qualquer canal. */
  name: z.string().max(300),
  /** Como os outros canais escrevem o mesmo produto (até 5). */
  other_names: z.array(z.string().max(300)).max(5),
  orders: z.number().int().min(0),
  quantity: Quantidade,
  /** A receita dos itens do produto (a soma das linhas, antes do estorno do pedido). */
  revenue_micros: Micros,
  previous: z.strictObject({ orders: z.number().int().min(0), quantity: Quantidade, revenue_micros: Micros }),
  /** `subindo`, `caindo`, `estavel` ou `novo` (sem venda nas 4 semanas antes). */
  trend: Slug,
  /** A variação dos pedidos contra as 4 semanas antes, em pontos percentuais; nula sem venda antes. */
  trend_percent: z.number().int().nullable(),
  /**
   * Receita menos custo, só com o custo do Regem em todas as linhas da janela; nula sem ele. O custo zero conta como
   * desconhecido (o Regem manda zero quando o produto não tem custo cadastrado).
   */
  margin_micros: Micros.nullable(),
  margin_percent: z.number().nullable(),
  /**
   * Onde a marca já mostrou o produto, pelo nome: as legendas das publicações lidas do Instagram (as mais novas, até
   * onde a leitura vai). `photos` é só informação: as fotos de Fotos com o produto escrito (o material que existe); a
   * foto só conta como aparição quando estiver etiquetada e tiver saído em post (D-PC-35, com a PC3).
   */
  seen: z.strictObject({ instagram_posts: z.number().int().min(0), last_post_at: z.string().nullable(), photos: z.number().int().min(0) }),
  /**
   * Os destaques, em ordem: `vende_bem_nunca_apareceu` (entre os 20% que mais vendem e sem legenda de post; D-PC-35),
   * `margem_boa_pouca_venda` (a margem acima da mediana e os pedidos abaixo, com 5 ou mais produtos com custo) e
   * `subindo`.
   */
  highlights: z.array(Slug).max(10),
});
export type ContentProduct = z.infer<typeof ContentProduct>;

export const ContentProductsResponse = z.strictObject({
  brand_id: z.uuid(),
  unit_id: z.uuid().nullable(),
  /**
   * `disponivel`, `desligado_pela_liame` (a função `plano_conteudo` desta empresa), `sem_regem` (a marca sem o Regem
   * ligado: o Liame não tem os pedidos) ou `sem_permissao` (quem pergunta não vê Resultados, `vendas.ver`).
   */
  availability: z.strictObject({ status: Slug }),
  /**
   * Nulo fora de `disponivel`. Os pedidos confirmados nas 4 semanas completas até ontem, no fuso da loja (a marca
   * inteira: o fuso da primeira loja), contra as 4 semanas antes. `status`: `pronto`, `poucos_pedidos` (abaixo de
   * `minimum_orders`) ou `sem_pedidos`.
   */
  ranking: z
    .strictObject({
      status: Slug,
      from: Dia,
      to: Dia,
      previous_from: Dia,
      previous_to: Dia,
      days: z.number().int().min(1),
      minimum_orders: z.number().int().min(0),
      orders: z.number().int().min(0),
      /** Os que mais venderam, até 100. */
      products: z.array(ContentProduct).max(100),
      /** Quantos produtos venderam na janela. */
      products_total: z.number().int().min(0),
      /**
       * As linhas sem o código do produto do Regem, fora do ranking (D-PC-35; comuns na 99): os pedidos, a receita e os
       * nomes mais vendidos (até 10).
       */
      without_code: z.strictObject({ orders: z.number().int().min(0), revenue_micros: Micros, names: z.array(z.string().max(300)).max(10) }),
    })
    .nullable(),
  generated_at: z.string(),
});
export type ContentProductsResponse = z.infer<typeof ContentProductsResponse>;

// PC4, parte 2: as datas e as tendências do período (seção 6.3; D-PC-10 e D-PC-18). O calendário comercial do Liame e os
// eventos do Pulso, o produto da DMS que lê as fontes públicas (os feriados do estado e da cidade, os dias de comida, os
// jogos, as estreias), e o "Em alta" do Pulso (só assunto com manchete de portal brasileiro). Só leitura.

export const ContentDatesQuery = z.strictObject({
  brand_id: z.uuid(),
  /** Uma loja da marca (o município dela); sem ela, a primeira loja da marca com o município. */
  unit_id: z.uuid().optional(),
  /** O primeiro dia; sem ele, hoje (no fuso da loja). */
  from: Dia.optional(),
  /** O último dia; sem ele, 30 dias depois do primeiro. Até 62 dias no período. */
  to: Dia.optional(),
});
export type ContentDatesQuery = z.infer<typeof ContentDatesQuery>;

export const ContentDate = z.strictObject({
  day: Dia,
  end_day: Dia,
  /** A hora (HH:MM, no fuso do evento) do evento com hora, como o jogo; nula no evento do dia inteiro. */
  time: z.string().regex(/^[0-9]{2}:[0-9]{2}$/).nullable(),
  name: z.string().max(300),
  /**
   * `feriado_nacional` e `varejo` (o calendário do Liame, com a lei ou a regra); `feriado`, `ponto_facultativo`, `comida`
   * (o dia de comida), `comemorativa`, `dinheiro`, `jogo`, `estreia` e `tv` (o Pulso).
   */
  kind: Slug,
  /** `nacional`, `uf` ou `municipio`. */
  scope: Slug,
  source: z.strictObject({ name: z.string().max(300), url: z.string().max(2000).nullable() }),
  /** `liame` (o calendário comercial) ou `pulso`. */
  origin: Slug,
  /** O tema do dia de comida (`hamburguer`, `pizza`...); nulo nos outros. */
  food_theme: Slug.nullable(),
  /** O dia de comida combina com o cardápio da marca (o tema aparece nos nomes dos produtos ou em Minha marca). */
  menu_match: z.boolean(),
});
export type ContentDate = z.infer<typeof ContentDate>;

export const ContentTrend = z.strictObject({
  title: z.string().max(500),
  /** A nota do Pulso, de 0 a 100. */
  score: z.number().min(0).max(100),
  /** A faixa da nota no Pulso. */
  band: Slug,
  /** `do_tema` (um tema que a DMS vigia) ou `em_alta` (o que o Brasil ou o estado está lendo). */
  pile: Slug,
  /** `nacional`, `uf` ou `municipio`. */
  scope: Slug,
  /** Até 3 manchetes de portal brasileiro: só o título, o endereço e a fonte. */
  headlines: z.array(z.strictObject({ title: z.string().max(500), url: z.string().max(2000), source: z.string().max(200).nullable() })).max(3),
});
export type ContentTrend = z.infer<typeof ContentTrend>;

export const ContentDatesResponse = z.strictObject({
  brand_id: z.uuid(),
  unit_id: z.uuid().nullable(),
  /** `disponivel` ou `desligado_pela_liame` (a função `plano_conteudo` desta empresa). */
  availability: z.strictObject({ status: Slug }),
  from: Dia,
  to: Dia,
  /** O município da loja (o código IBGE, da loja no mapa); nulo sem loja no mapa. */
  municipality: z.strictObject({ ibge_code: z.string().regex(/^[0-9]{7}$/), name: z.string().max(200).nullable(), state: z.string().max(2).nullable() }).nullable(),
  /**
   * A situação do Pulso nesta resposta: `em_dia`, `desligado` (o Liame ainda não está ligado ao Pulso), `sem_municipio`
   * (a loja não está no mapa: só as datas nacionais do Liame) ou `falhou` (o Pulso não respondeu agora: só as do Liame).
   */
  pulse_status: Slug,
  dates: z.array(ContentDate).max(500),
  /** Os assuntos em alta no Brasil e no estado da loja, até 10; vazio fora de `em_dia`. */
  trends: z.array(ContentTrend).max(10),
  generated_at: z.string(),
});
export type ContentDatesResponse = z.infer<typeof ContentDatesResponse>;

// PC1, parte 2: o raio-x do Instagram da marca por código (seção 5.1; D-PC-6 e D-PC-30), sem IA: os formatos com a média
// e a mediana, o "quando" (dia da semana × faixa de hora, no fuso da loja), os melhores e os piores, a tendência das 4
// semanas e as legendas. Lido das publicações que a rotina de "Do seu Instagram" guarda (até 300 ou 12 meses com a função
// `plano_conteudo`). Só leitura.

export const ContentInstagramXrayQuery = z.strictObject({ brand_id: z.uuid() });
export type ContentInstagramXrayQuery = z.infer<typeof ContentInstagramXrayQuery>;

const NumeroOuNulo = z.number().nullable();
const PostDoRanking = z.strictObject({
  id: z.string().max(40),
  kind: Slug,
  permalink: z.string().max(500).nullable(),
  published_at: z.string(),
  reach: z.number().int().min(0),
  /** Envios mais salvos por mil alcançados. */
  engagement_per_1000: z.number().min(0),
});

export const ContentInstagramXray = z.strictObject({
  /** A cobertura: quantas publicações, quantas com os números, a mais antiga e a mais nova, e se a primeira leitura terminou. */
  coverage: z.strictObject({ posts: z.number().int().min(0), with_metrics: z.number().int().min(0), oldest: z.string().nullable(), newest: z.string().nullable(), first_read_done: z.boolean() }),
  /** Por formato (`reels`, `carrossel`, `foto`, `video`): `test` com menos de 5 posts (o formato entra como teste no plano, R3). */
  formats: z
    .array(
      z.strictObject({
        kind: Slug,
        posts: z.number().int().min(0),
        test: z.boolean(),
        reach_mean: NumeroOuNulo,
        reach_median: NumeroOuNulo,
        views_mean: NumeroOuNulo,
        shares_per_1000: NumeroOuNulo,
        saves_per_1000: NumeroOuNulo,
        comments_per_1000: NumeroOuNulo,
      }),
    )
    .max(4),
  /**
   * O "quando", no fuso da loja: a grade dia da semana (0 = domingo) × faixa de hora (`madrugada`, `manha`, `almoco`,
   * `tarde`, `fim_da_tarde`, `noite`) com os posts e a mediana do alcance; os dias sem post; a mediana do espaço entre posts.
   */
  when: z.strictObject({
    grid: z.array(z.strictObject({ weekday: z.number().int().min(0).max(6), band: Slug, posts: z.number().int().min(1), reach_median: NumeroOuNulo })).max(42),
    weekdays_without_posts: z.array(z.number().int().min(0).max(6)).max(7),
    gap_days_median: NumeroOuNulo,
  }),
  /** Os 5 que mais trouxeram envios e salvos por alcance e os 5 que menos (com 100 alcançados ou mais e fora das 48 horas). */
  best: z.array(PostDoRanking).max(5),
  worst: z.array(PostDoRanking).max(5),
  /** As 4 semanas completas até ontem contra as 4 antes, e quantos posts das últimas 48 horas ainda estão contando. */
  trend: z.strictObject({
    last: z.strictObject({ from: Dia, to: Dia, posts: z.number().int().min(0), reach_mean: NumeroOuNulo }),
    previous: z.strictObject({ from: Dia, to: Dia, posts: z.number().int().min(0), reach_mean: NumeroOuNulo }),
    still_counting: z.number().int().min(0),
  }),
  /** As legendas: o tamanho médio, a parte com pergunta e com chamada para a ação, as hashtags por post e as mais usadas. */
  captions: z.strictObject({
    length_mean: NumeroOuNulo,
    with_question_pct: NumeroOuNulo,
    with_call_pct: NumeroOuNulo,
    hashtags_mean: NumeroOuNulo,
    top_hashtags: z.array(z.strictObject({ tag: z.string().max(200), posts: z.number().int().min(1) })).max(10),
  }),
});
export type ContentInstagramXray = z.infer<typeof ContentInstagramXray>;

export const ContentInstagramXrayResponse = z.strictObject({
  brand_id: z.uuid(),
  /**
   * `disponivel`, `desligado_pela_liame` (a função `plano_conteudo` desta empresa), `sem_conta` (a marca sem o Instagram
   * ligado) ou `duas_contas` (duas contas do Instagram na marca: a tela pede uma só).
   */
  availability: z.strictObject({ status: Slug }),
  /**
   * A leitura da conta (a rotina de "Do seu Instagram"): `situation` (`lido`, `primeira_leitura`, `falhou` ou
   * `sem_permissao`), a última leitura, a próxima e se a Meta deixa ler os números. Nula fora de `disponivel`.
   */
  reading: z.strictObject({ situation: Slug, read_at: z.string().nullable(), next_at: z.string().nullable(), metrics_permission: z.boolean() }).nullable(),
  xray: ContentInstagramXray.nullable(),
  /**
   * Os pedidos confirmados da loja por hora (24 números, a hora do pedido no fuso da loja) nas 4 semanas completas até
   * ontem, para comparar com a hora dos posts. Nulo sem `vendas.ver` ou sem o Regem ligado na marca.
   */
  sales_by_hour: z.array(z.number().int().min(0)).min(24).max(24).nullable(),
  generated_at: z.string(),
});
export type ContentInstagramXrayResponse = z.infer<typeof ContentInstagramXrayResponse>;

// PC2, parte 1: o raio-x das imagens por código, no servidor (seção 5.2 e 5.4; D-PC-7 e D-PC-32; P48, estados 1, 2 e 7).
// As miniaturas das publicações que a PC1 lê passam pelo worker, sem IA: as cores, a impressão digital, o texto na arte e
// o preço escrito. A imagem e o texto lido não são guardados. A identidade sai só como proposta (confirmar e corrigir
// ficam para a parte seguinte). Sob a função `plano_conteudo`.

export const ContentInstagramXrayImagesQuery = z.strictObject({ brand_id: z.uuid() });
export type ContentInstagramXrayImagesQuery = z.infer<typeof ContentInstagramXrayImagesQuery>;

const Hex = z.string().regex(/^#[0-9a-f]{6}$/);
/** O nome da cor em palavras (`preto`, `vermelho`, `mostarda`…), para a tela; o código é a fonte. */
const NomeDaCor = z.string().max(40);
const ParteDaArea = z.number().min(0).max(100);

/** Uma cor da paleta da marca: o código, o nome, a parte média da área nos posts lidos (%) e em quantos posts ela pesa. */
export const ContentBrandColor = z.strictObject({ hex: Hex, name: NomeDaCor, weight_pct: ParteDaArea, posts: z.number().int().min(0) });
export type ContentBrandColor = z.infer<typeof ContentBrandColor>;

/** Um grupo de posts muito parecidos: o modelo que se repete ou o mesmo post de novo. */
export const ContentImageTemplate = z.strictObject({
  /** `modelo` (a mesma moldura e o texto no mesmo lugar) ou `repetido` (a mesma imagem de novo). */
  kind: Slug,
  posts: z.number().int().min(2),
  /** Os posts do grupo (o id da publicação no Instagram), os mais novos primeiro. */
  media_ids: z.array(z.string().max(40)).max(300),
  /** Três exemplos com o endereço no Instagram. */
  examples: z.array(z.strictObject({ id: z.string().max(40), permalink: z.string().max(500).nullable() })).max(3),
  /** A mediana do alcance dos posts do grupo com os números; nula sem eles. */
  reach_median: z.number().nullable(),
  with_text: z.number().int().min(0),
  with_price: z.number().int().min(0),
  /** Onde fica o texto: `sem_texto`, `so_texto` (cobre mais de um terço), `em_cima`, `no_meio`, `embaixo` ou `espalhado`. */
  text_place: Slug,
  /** As cores que mais pesam no grupo (até 3). */
  colors: z.array(Hex).max(3),
  /** O grupo em palavras, pelo código ("Fundo preto, texto embaixo, com preço"). */
  description: z.string().max(200),
  /** A nota com os números ("7 dos 9 com o preço escrito na arte."). */
  note: z.string().max(300),
});
export type ContentImageTemplate = z.infer<typeof ContentImageTemplate>;

/** Um papel da identidade proposta: a cor e de onde veio (`paleta` ou, sem uma cor da paleta que sirva, `padrao`). */
const PapelDaCor = z.strictObject({ hex: Hex, name: NomeDaCor, source: Slug, weight_pct: ParteDaArea.nullable() });

/**
 * Um par de cores que o modelo usa, com o contraste medido (4,5:1, D-PC-32; a regra em `modelContrastPairs`). Os números
 * vão com uma casa, cortados para baixo (4,48 sai 4,4: nunca parece passar quando não passa); `passes` é decidido pelo
 * número cheio.
 */
export const ContentColorContrast = z.strictObject({
  /** `texto_sobre_faixa` ou `preco_sobre_destaque`. */
  pair: Slug,
  foreground: Hex,
  background: Hex,
  /** O contraste do par escolhido (uma casa, para baixo). */
  ratio: z.number().min(1).max(21),
  passes: z.boolean(),
  /**
   * A tinta que o modelo usa: a escolhida, se passa; senão, a legível (o branco ou a tinta escura); e, quando nem a
   * legível alcança 4,5:1 sobre a cor da marca, a tinta escura sobre a cor do Liame (`used_background`).
   */
  used: Hex,
  /**
   * O fundo que o modelo usa neste papel: a cor da marca (`background`) ou, quando nenhuma tinta se lê sobre ela, a cor
   * de hoje do Liame nesse papel (a faixa coral ou a pílula âmbar). Diferente de `background` só nesse caso.
   */
  used_background: Hex,
  /** O contraste do que o modelo usa (`used` sobre `used_background`; uma casa, para baixo). */
  used_ratio: z.number().min(1).max(21),
  /** A tinta que mais contrasta com a cor da marca (o branco ou a tinta escura) e o contraste dela (uma casa, para baixo). */
  ink: Hex,
  ink_ratio: z.number().min(1).max(21),
  /** O aviso em palavras, quando a cor escolhida não alcança 4,5:1; nulo quando passa. */
  warning: z.string().max(300).nullable(),
});
export type ContentColorContrast = z.infer<typeof ContentColorContrast>;

export const ContentImagesXray = z.strictObject({
  /** Quantos posts têm a imagem lida (a base de tudo abaixo). */
  posts: z.number().int().min(0),
  /** A paleta da marca: as 5 ou 6 cores que mais se repetem em todos os posts lidos, agrupadas. */
  palette: z.array(ContentBrandColor).max(6),
  /** Os modelos que se repetem (3 posts ou mais) e as imagens repetidas (2 ou mais), os maiores primeiro. */
  templates: z.array(ContentImageTemplate).max(10),
  /**
   * O texto na arte: quantos têm texto, em quantos ele cobre mais de um terço, quantos têm preço escrito e a mediana do
   * alcance de cada grupo contra a da conta (só os posts com os números).
   */
  text_in_art: z.strictObject({
    with_text: z.number().int().min(0),
    over_third: z.number().int().min(0),
    with_price: z.number().int().min(0),
    reach_median_with_text: z.number().nullable(),
    reach_median_without_text: z.number().nullable(),
    reach_median_with_price: z.number().nullable(),
    reach_median_account: z.number().nullable(),
  }),
  /**
   * A identidade visual proposta (só a proposta, sem confirmar; D-PC-31 fica para a parte seguinte): as cores por papel
   * (fundo, texto, destaque e preço, faixa) tiradas da paleta, o contraste de cada par que o modelo usa e os modelos que
   * a marca já usa. Nula enquanto a leitura não terminou (P48, estado 7) ou sem cor lida.
   */
  identity: z
    .strictObject({
      status: Slug,
      roles: z.strictObject({ background: PapelDaCor, text: PapelDaCor, highlight: PapelDaCor, band: PapelDaCor }),
      contrast: z.array(ContentColorContrast).max(4),
      /** Os modelos da marca (a descrição de cada um), os maiores primeiro. */
      templates: z.array(z.string().max(200)).max(3),
    })
    .nullable(),
});
export type ContentImagesXray = z.infer<typeof ContentImagesXray>;

export const ContentInstagramXrayImagesResponse = z.strictObject({
  brand_id: z.uuid(),
  /** Como na rota do raio-x: `disponivel`, `desligado_pela_liame`, `sem_conta` ou `duas_contas`. */
  availability: z.strictObject({ status: Slug }),
  /**
   * A leitura das imagens: `situation` (`na_fila`, `lendo`, `pronta`, `falhou` ou `sem_publicacoes`), quantas
   * publicações, quantas lidas, quantas falharam (com o motivo) e quantas esperam, a última leitura e a medida de cada
   * imagem no worker (a mediana e o maior tempo, e a maior memória do processo). Nula fora de `disponivel`.
   */
  reading: z
    .strictObject({
      situation: Slug,
      posts: z.number().int().min(0),
      read: z.number().int().min(0),
      failed: z.number().int().min(0),
      waiting: z.number().int().min(0),
      read_at: z.string().nullable(),
      failures: z.array(z.strictObject({ reason: Slug, posts: z.number().int().min(1) })).max(20),
      took_ms_median: z.number().int().min(0).nullable(),
      took_ms_max: z.number().int().min(0).nullable(),
      memory_mb_max: z.number().int().min(0).nullable(),
    })
    .nullable(),
  /** O que sai do raio-x das imagens; nulo sem nenhuma imagem lida. */
  images: ContentImagesXray.nullable(),
  generated_at: z.string(),
});
export type ContentInstagramXrayImagesResponse = z.infer<typeof ContentInstagramXrayImagesResponse>;

// PC2, parte 4: a descrição do estilo da marca pelas miniaturas, com IA (seção 5.3; D-PC-7 e D-PC-33; P48, estados 8 a 10).
// Desligada por padrão e com o preço ao lado: o Dono ou o Administrador liga por marca; a IA lê as miniaturas que o código
// escolhe ao ligar e a cada 30 dias, e "Ler de novo" vale uma vez por semana; cada leitura anota o custo. A descrição entra
// nas observações da identidade proposta; desligar a apaga (o que já foi confirmado continua). A imagem não é guardada.

export const ContentStyleQuery = z.strictObject({ brand_id: z.uuid() });
export type ContentStyleQuery = z.infer<typeof ContentStyleQuery>;

/** Um post citado por um item da descrição: o id da publicação, o endereço no Instagram (a imagem não é guardada) e o dia. */
export const ContentStylePost = z.strictObject({ id: z.string().max(40), permalink: z.string().max(500).nullable(), published_at: z.string().nullable() });
export type ContentStylePost = z.infer<typeof ContentStylePost>;

const TextoDoEstilo = z.string().min(1).max(300);
const PostsDoItem = z.array(ContentStylePost).max(6);

export const ContentStyleDescription = z.strictObject({
  /** O estilo das fotos: um item por aspecto (`luz`, `enquadramento`, `close_do_produto`, `pessoas`, `ambiente`), nesta ordem. */
  style: z.array(z.strictObject({ aspect: Slug, text: TextoDoEstilo, media: PostsDoItem })).max(5),
  /**
   * Os temas: um item por tema (`produto`, `promocao`, `bastidor`, `cliente`, `data`), nesta ordem, com a frequência em
   * palavras (`quase_sempre`, `as_vezes`, `raramente`, `nunca`; o que nunca aparece não cita post).
   */
  themes: z.array(z.strictObject({ theme: Slug, frequency: Slug, text: TextoDoEstilo, media: PostsDoItem })).max(5),
  captions_tone: z.strictObject({ text: TextoDoEstilo, media: PostsDoItem }),
  brand_way: z.strictObject({ text: TextoDoEstilo, media: PostsDoItem }),
  /** Quantas miniaturas foram ao modelo. */
  miniatures: z.number().int().min(0).max(30),
});
export type ContentStyleDescription = z.infer<typeof ContentStyleDescription>;

export const ContentStyleResponse = z.strictObject({
  brand_id: z.uuid(),
  /** Como na rota das imagens: `disponivel`, `desligado_pela_liame`, `sem_conta` ou `duas_contas`. */
  availability: z.strictObject({ status: Slug }),
  /** Ligada pelo Dono ou pelo Administrador (desligada por padrão). */
  enabled: z.boolean(),
  /**
   * A leitura: `desligada`, `na_fila`, `lendo`, `pronta`, `nao_liberada` (a leitura ainda não foi liberada pelo Liame: sem
   * a rota de modelo da tarefa, nada vai ao modelo e nada é cobrado), `esperando` (com o motivo) ou `falhou` (com o motivo).
   */
  situation: Slug,
  /**
   * O porquê da espera ou da falha: `sem_rota`, `funcao_desligada`, `ia_desligada`, `funcionario_desligado`, `travada`,
   * `teto`, `limite_usuario`, `sem_conta`, `imagens_lendo`, `poucas_miniaturas`, `sem_miniaturas`, `indisponivel`,
   * `entrada_grande`, `formato`, `miniatura_fora`, `numero_fora`, `link`, `dado_pessoal`, `pessoa_descrita`; nulo sem eles.
   */
  reason: Slug.nullable(),
  /** Quando o Liame olha de novo: a leitura pedida, a releitura dos 30 dias ou a próxima tentativa; nulo desligada. */
  next_at: z.string().nullable(),
  /** Quando "Ler de novo" libera (uma vez por semana, contada da última leitura pedida); nulo quando pode agora. */
  read_again_from: z.string().nullable(),
  /** Pode ligar, desligar e pedir "Ler de novo" (o Dono e o Administrador). */
  can_edit: z.boolean(),
  /**
   * O preço estimado de uma leitura, no máximo (o maior pedido possível pela tabela de preço do Liame): `basis` é `rota`
   * (o modelo da rota da tarefa) ou `tabela` (sem rota: o modelo mais caro da tabela). Nulo sem preço na tabela.
   */
  estimate: z.strictObject({ usd_micros: Micros, basis: Slug }).nullable(),
  /** O preço medido: a média das leituras desta empresa que chegaram ao fim (90 dias). Nulo sem nenhuma. */
  measured: z.strictObject({ usd_micros: Micros, readings: z.number().int().min(1) }).nullable(),
  /** A última leitura desta marca que chegou ao modelo: o custo dela (a soma das tentativas) e quando. */
  last_reading: z.strictObject({ cost_usd_micros: Micros, at: z.string() }).nullable(),
  /** A descrição pronta (a última que passou na conferência); nula sem ela. */
  description: ContentStyleDescription.nullable(),
  described_at: z.string().nullable(),
  enabled_at: z.string().nullable(),
  enabled_by: z.strictObject({ id: z.uuid(), name: z.string() }).nullable(),
  generated_at: z.string(),
});
export type ContentStyleResponse = z.infer<typeof ContentStyleResponse>;

/** Ligar a descrição: a marca e o preço que a pessoa viu no diálogo (nulo sem preço), que vai para a auditoria. */
export const EnableContentStyleRequest = z.strictObject({ brand_id: z.uuid(), seen_estimate_usd_micros: Micros.nullable() });
export type EnableContentStyleRequest = z.infer<typeof EnableContentStyleRequest>;

/** Desligar a descrição ou pedir "Ler de novo": só a marca. */
export const ContentStyleBrandRequest = z.strictObject({ brand_id: z.uuid() });
export type ContentStyleBrandRequest = z.infer<typeof ContentStyleBrandRequest>;

// PC5, parte 1: o plano de conteúdo (seção 2 e 7; P47; D-PC-4, D-PC-15 e D-PC-19 a D-PC-29). A pessoa pede um plano de
// uma semana a 31 dias; o Estrategista monta o calendário (parte 2); a pessoa aprova o calendário com um clique (D-PC-22) e
// as peças por semana (parte 3). Nada publica nem gasta por aqui. Sob a função `plano_conteudo`.

export const CONTENT_PLAN_OBJECTIVES = ['marca', 'engajamento', 'seguidores', 'produto', 'sugerir'] as const;
export const CONTENT_FORMATS = ['reels', 'carrossel', 'foto', 'story'] as const;
export const CONTENT_PLAN_CHANNELS = ['instagram', 'pagina', 'threads', 'google'] as const;
/** O intervalo máximo do plano (D-PC-4). */
export const CONTENT_PLAN_MAX_DAYS = 31;
/** O que fazer com o material que falta, no pedido do plano (PC12, parte 2; §18.3). O padrão é `montar_e_pedir`. */
export const CONTENT_MATERIAL_CHOICES = ['montar_com_o_que_tem', 'montar_e_pedir'] as const;
/** O máximo de contas de referência num pedido do plano (PC16, parte 1; D-PC-68). */
export const CONTENT_PLAN_REFERENCE_MAX = 5;
/** O tamanho máximo do nome de uma conta do Instagram (letras, números, ponto e sublinhado). */
export const INSTAGRAM_HANDLE_MAX = 30;

const Mix = z.strictObject({
  reels: z.number().int().min(0).max(31),
  carrossel: z.number().int().min(0).max(31),
  foto: z.number().int().min(0).max(31),
  story: z.number().int().min(0).max(93),
});
const Teto = z.strictObject({
  feed: z.number().int().min(1).max(3),
  stories: z.number().int().min(0).max(5),
  /** O espaço mínimo entre dois posts do feed, em minutos. */
  feed_gap_min: z.number().int().min(60).max(720),
});
const Destaque = z.strictObject({ kind: z.enum(['produto', 'oferta', 'evento']), ref: z.string().trim().min(1).max(200), label: z.string().trim().min(1).max(200) });
/**
 * As métricas da meta do plano (D-PC-15; P47), uma por objetivo: Força da marca, o alcance médio por post; Engajamento e
 * "Deixar o Liame sugerir", os envios e os salvos por mil alcançados; Seguidores, os seguidores ganhos por semana; Divulgar
 * um produto, os pedidos pelo link dos posts do plano no período (`plano-conteudo.md` §7.3).
 */
export const CONTENT_PLAN_GOAL_METRICS = ['alcance_medio_por_post', 'envios_e_salvos_por_mil', 'seguidores_por_semana', 'pedidos_pelo_link'] as const;
/** A situação da meta (a do bloco E do resumo do Mister): perto da meta, abaixo ou acima. */
export const CONTENT_PLAN_GOAL_SITUATIONS = ['no_caminho', 'abaixo', 'acima'] as const;
/**
 * Por que o código não propõe a meta: sem o Instagram conectado (ou com dois), a conta com menos de 4 semanas de posts, sem
 * post com números nas 4 semanas, sem a série dos seguidores nos dois dias, a média zero ou abaixo (os 20% a mais não
 * fazem sentido) e, nos pedidos pelo link, a falta da base.
 */
export const CONTENT_PLAN_GOAL_NO_PROPOSAL = ['sem_instagram', 'duas_contas', 'menos_de_4_semanas', 'sem_posts_nas_4_semanas', 'sem_serie_de_4_semanas', 'sem_crescimento', 'sem_base_de_pedidos'] as const;
// O pedido aceita o que aceitava antes da meta por código (sem quebra, oasdiff; V97): a métrica do objetivo e o alvo maior
// que zero são conferidos no serviço (422, antes de gravar). Limites com .min/.max, nunca .positive() (V21, ERR-013).
const Meta = z.strictObject({ metric: Slug, target: z.number().min(0).max(1_000_000) });
/** A média das 4 semanas completas antes do pedido, na conta da métrica (a base da proposta, guardada no pedido). */
const BaseDaMeta = z.strictObject({ value: z.number(), from: Dia, to: Dia });
/** A meta como o plano guarda: a métrica, o alvo e a base de quando foi pedido (nula sem a base ou no pedido de antes). */
const MetaDoPlano = z.strictObject({ metric: Slug, target: z.number().min(0).max(1_000_000), base: BaseDaMeta.nullable() });

/**
 * Como a IA pode usar o material (PC15, parte 2; §18.4; D-PC-71): `originais` ("Só os originais": o código monta e recorta,
 * a IA não mexe na mídia) ou `ajustes` ("Ajustes com IA": a luz, o fundo e o enquadramento da foto pelo DMS Graph, sem mexer
 * no produto, com a receita do Criativo e o Compliance da imagem). "Liberdade de criação" ainda não existe.
 */
export const CONTENT_AI_LEVELS = ['originais', 'ajustes'] as const;
export type ContentAiLevel = (typeof CONTENT_AI_LEVELS)[number];
/** "Refazer esta mídia" (D-PC-82): até 5 pedidos por item e 40 por plano. */
export const CONTENT_MEDIA_REDO_LIMITS = { item: 5, plan: 40 } as const;
/** O tamanho do pedido de alteração do texto ou da ideia de um item (PC21; §19.7). */
export const CONTENT_CHANGE_REQUEST_MAX = 300;
/** A quem vai o pedido do texto ou da ideia (PC21; §19.7): o Social media (o texto do post) ou o Estrategista (a ideia). */
export const CONTENT_CHANGE_TARGETS = ['social', 'estrategista'] as const;
/**
 * Por que um post fica de fora do pedido do dia (PC21, parte 2; §19.7; nota 12 do P51 v3), na ordem em que se confere:
 * `recusado` (o item tirado), `ja_saiu` (o post já está saindo ou saiu), `ia_criando` (a IA ainda cria a mídia),
 * `espera_material` (sem mídia), `alteracao_aberta` (um pedido, uma troca ou a IA na foto ainda esperando),
 * `limite_do_item` (os 5 pedidos do item) e `nada_a_refazer` (nenhuma das partes marcadas vale para ele: o Story sem
 * texto, a peça que não chegou, a foto fora de "Ajustes com IA").
 */
export const CONTENT_DAY_LEFT_OUT = ['recusado', 'ja_saiu', 'ia_criando', 'espera_material', 'alteracao_aberta', 'limite_do_item', 'nada_a_refazer'] as const;
/** Quem refaz cada post no pedido do dia: o Estrategista (a ideia), o Social media (o texto) e o Criativo (a imagem). */
export const CONTENT_DAY_CHANGE_TARGETS = ['estrategista', 'social', 'criativo'] as const;

/**
 * As cinco formas de criar as peças do plano (PC18; `plano-conteudo.md` §19.2; D-PC-83), na ordem da tela: `originais` (1 ·
 * Só os originais), `ajustes` (2 · Originais com ajustes da IA), `completar` (3 · A IA completa o que falta), `misturar`
 * (4 · Originais e criados pela IA, com a parte da IA) e `tudo_ia` (5 · Tudo pela IA). As duas primeiras são os níveis de
 * antes (`CONTENT_AI_LEVELS`), que o item continua usando na gaveta.
 */
export const CONTENT_PLAN_FORMS = ['originais', 'ajustes', 'completar', 'misturar', 'tudo_ia'] as const;
export type ContentPlanForm = (typeof CONTENT_PLAN_FORMS)[number];
/** As formas em que a IA cria do zero o que falta (§19.3): pedem a fonte para criar e a função `formas_e_direcao`. */
export const CONTENT_PLAN_FORMS_THAT_CREATE: readonly ContentPlanForm[] = ['completar', 'misturar', 'tudo_ia'];
/** A parte mínima do plano criada pela IA na forma 4 (D-PC-85): 1 em 4 (a que vem marcada), metade ou 3 em 4. */
export const CONTENT_PLAN_AI_SHARES = [25, 50, 75] as const;
export type ContentPlanAiShare = (typeof CONTENT_PLAN_AI_SHARES)[number];
/**
 * A direção do plano (D-PC-91 a D-PC-93): até 4.000 letras de texto; a leitura dá até 20 direções, cada uma com até 160
 * letras; até 10 modelos por marca, com nome de até 60 letras.
 */
export const CONTENT_PLAN_DIRECTION_LIMITS = { text: 4000, items: 20, item: 160, models: 10, model_name: 60 } as const;
/** Por quanto tempo a leitura da direção vale para pedir o plano (7 dias): depois, lê-se de novo. */
export const CONTENT_PLAN_DIRECTION_READING_DAYS = 7;

export const CreateContentPlanRequest = z.strictObject({
  brand_id: z.uuid(),
  unit_id: z.uuid().optional(),
  /** O primeiro dia (no fuso da loja), de hoje em diante. */
  from: Dia,
  /** O último dia, até 31 dias depois do primeiro. */
  to: Dia,
  objective: z.enum(CONTENT_PLAN_OBJECTIVES),
  highlight: Destaque.nullable().optional(),
  channels: z.array(z.enum(CONTENT_PLAN_CHANNELS)).min(1).max(4),
  mix: Mix,
  daily_cap: Teto.optional(),
  /**
   * A meta (D-PC-15): a métrica do objetivo (`CONTENT_PLAN_GOAL_METRICS`; outra, 422 `meta-fora-do-objetivo`) e o alvo que
   * a pessoa deixou, maior que zero (422 `meta-invalida`), a partir da proposta de `GET /v1/content/plans/goal-proposal`. O
   * servidor guarda a base que usou.
   */
  goal: Meta.nullable().optional(),
  /**
   * O que fazer com o material que falta (PC12, parte 2; §18.3): `montar_e_pedir` (o padrão, como sempre: o que falta vira
   * "Foto a produzir") ou `montar_com_o_que_tem` (o código ajusta o mix ao material antes do Estrategista: tira as vagas do
   * formato sem material e põe no formato com material, mantendo o total quando dá; senão, reduz; o plano guarda o "de →
   * para" em `mix_changes`). Sem material para nenhum post, 422 `material-insuficiente`.
   */
  material_choice: z.enum(CONTENT_MATERIAL_CHOICES).optional(),
  /**
   * As contas de referência (PC16, parte 1; D-PC-68; só com a função `criacao_ia`: sem ela, 409 `funcao-desligada`): até 5
   * contas profissionais do Instagram, concorrentes ou inspirações, pelo @. O servidor tira o "@" e os espaços, põe em
   * minúsculas e tira as repetidas; recusa, campo a campo e sem salvar nada (422 `contas-de-referencia`), o nome fora do
   * formato do Instagram (letras, números, ponto e sublinhado, até 30), a conta da própria marca e mais de 5. O worker lê
   * cada uma pelo Business Discovery da Meta depois do pedido, sem segurar o calendário.
   */
  reference_accounts: z.array(z.string().max(100)).max(20).optional(),
  /**
   * Como criar as peças (PC15, parte 2, e PC18; §19.2; D-PC-83): a tela pergunta em todo pedido, sem forma escolhida de
   * antemão. Sem o campo, `originais`: a forma que mexe na mídia nunca começa sozinha. `ajustes` só com a função
   * `criacao_ia`; `completar`, `misturar` e `tudo_ia` também com a função `formas_e_direcao` (sem uma delas, 409
   * `funcao-desligada` no campo).
   */
  ai_level: z.enum(CONTENT_PLAN_FORMS).optional(),
  /** A parte mínima do plano criada pela IA na forma 4 (D-PC-85): só com `misturar`, e obrigatória nela (422 `parte-da-ia`). */
  ai_share: z.union([z.literal(25), z.literal(50), z.literal(75)]).optional(),
  /**
   * "Ajustar também os originais" (§19.2): só nas formas 3 e 4 (`completar` e `misturar`); verdadeiro em outra forma, 422
   * `ajustar-os-originais`. Sem o campo, falso.
   */
  ai_adjust_originals: z.boolean().optional(),
  /**
   * A direção do plano (D-PC-91; opcional): a história, o enredo, o modelo de postagens, o tom, o que mostrar e o que evitar,
   * ou as dicas coladas de outra ferramenta, até 4.000 letras. Só com a função `formas_e_direcao`. É dado, nunca ordem
   * (D-PC-92): os agentes recebem só a lista conferida da leitura (`direction_reading_id`), que precisa ser deste texto,
   * desta marca e ainda valer (409 `direcao-sem-leitura`).
   */
  direction: z.string().max(4000).optional(),
  /** A leitura deste texto (`POST /v1/content/plans/direction-reading`): obrigatória com a direção. */
  direction_reading_id: z.uuid().optional(),
  /**
   * "Guardar esta direção como modelo da marca" (D-PC-93): o nome do modelo novo, até 60 letras, guardado com o plano. Com
   * 10 modelos, 409 `modelos-no-limite`; com o nome de outro modelo da marca, 409 `modelo-repetido`.
   */
  save_direction_as: z.string().max(60).optional(),
  /** O modelo usado (D-PC-93): o nome dele vai para "O que o plano cobre". O texto continua o de `direction`. */
  direction_model_id: z.uuid().optional(),
});
export type CreateContentPlanRequest = z.infer<typeof CreateContentPlanRequest>;

// A direção do plano (PC18; `plano-conteudo.md` §19.6; D-PC-91 a D-PC-93). A leitura é do Pesquisador em quarentena (sem
// ferramentas): o texto vai na mensagem, como dado; o código confere cada direção pelas regras fixas (o que a API não
// publica, a L1 e a L2, o tamanho do plano e o pedido de ação) e guarda só a lista conferida e o sha256 do texto.

export const ContentPlanDirectionReadingRequest = z.strictObject({
  brand_id: z.uuid(),
  unit_id: z.uuid().optional(),
  /** O período e o mix do pedido: a leitura confere a série e o modelo de postagens contra o tamanho do plano. */
  from: Dia,
  to: Dia,
  mix: Mix,
  /** O texto da direção, até 4.000 letras (não vazio). */
  text: z.string().min(1).max(4000),
});
export type ContentPlanDirectionReadingRequest = z.infer<typeof ContentPlanDirectionReadingRequest>;

/**
 * Uma direção da leitura: a linha curta (`text`) e a marca. `status`: `segue` (vai ser seguida, por `who`: `estrategista`,
 * `criativo` ou `social_media`) ou `nao_da` (não vai, pelo motivo `reason`: `api_nao_publica`, `l1_produto`,
 * `l2_pessoa`, `tamanho_do_plano`, `acao_fora_do_plano`, `fora_do_conteudo`), com a frase do porquê em `note`.
 */
export const ContentPlanDirectionItem = z.strictObject({
  text: z.string().max(160),
  status: z.enum(['segue', 'nao_da']),
  who: Slug.nullable(),
  reason: Slug.nullable(),
  note: z.string().max(300).nullable(),
});
export type ContentPlanDirectionItem = z.infer<typeof ContentPlanDirectionItem>;

export const ContentPlanDirectionReading = z.strictObject({
  /** A leitura, para o pedido do plano (`direction_reading_id`); nula quando a leitura não saiu. */
  id: z.uuid().nullable(),
  /**
   * `lida` (as direções em `items`) ou a leitura que não saiu: `sem_rota` (o Liame ainda não liberou a leitura), `ia_desligada`,
   * `ia_pausada`, `teto` (o teto de IA do dia ou do mês), `limite` (muitas leituras seguidas), `instrucao` (o texto tenta dar
   * ordens à IA: nada dele é seguido) ou `falhou`. Sem a leitura, o plano sai sem a direção.
   */
  status: Slug,
  items: z.array(ContentPlanDirectionItem).max(20),
  /** Quantas direções a conferência tirou (link, @, dado pessoal, repetida, longa): só a contagem. */
  discarded: z.number().int().min(0).max(100),
  /** Quanto a leitura custou, em dólar; entra no custo do plano. */
  ai_cost_usd: z.number().min(0),
  read_at: z.string(),
  /** Até quando a leitura vale para pedir o plano; nula sem leitura. */
  expires_at: z.string().nullable(),
});
export type ContentPlanDirectionReading = z.infer<typeof ContentPlanDirectionReading>;

/** Um modelo de direção da marca (D-PC-93): o nome e o texto; a leitura roda de novo a cada plano. */
export const ContentDirectionModel = z.strictObject({
  id: z.uuid(),
  name: z.string().max(60),
  text: z.string().max(4000),
  created_at: z.string(),
  updated_at: z.string(),
});
export type ContentDirectionModel = z.infer<typeof ContentDirectionModel>;

export const ContentDirectionModelsQuery = z.strictObject({ brand_id: z.uuid() });
export type ContentDirectionModelsQuery = z.infer<typeof ContentDirectionModelsQuery>;

export const ContentDirectionModelsResponse = z.strictObject({
  brand_id: z.uuid(),
  /** `disponivel` ou `desligado_pela_liame` (a função `formas_e_direcao` desta empresa). */
  availability: z.strictObject({ status: Slug }),
  /** Os modelos da marca, do mais novo ao mais antigo, até 10. */
  models: z.array(ContentDirectionModel).max(10),
  limit: z.int().min(1).max(100),
});
export type ContentDirectionModelsResponse = z.infer<typeof ContentDirectionModelsResponse>;

export const RenameContentDirectionModelRequest = z.strictObject({ name: z.string().min(1).max(60) });
export type RenameContentDirectionModelRequest = z.infer<typeof RenameContentDirectionModelRequest>;

/** O modelo apagado (D-PC-93, nota 11 do P51): volta com "Desfazer" até `restorable_until` (1 dia). */
export const DeletedContentDirectionModel = z.strictObject({ id: z.uuid(), restorable_until: z.string() });
export type DeletedContentDirectionModel = z.infer<typeof DeletedContentDirectionModel>;

/** Uma mediana do padrão do nicho e quantos posts trouxeram o número (a Meta não manda o número em todo post). */
const MedianaDoNicho = z.strictObject({ median: z.number().min(0).nullable(), posts: z.number().int().min(0).max(10_000) });
/**
 * O padrão do nicho de uma conta de referência, ou das contas lidas juntas (PC16, parte 1), calculado pelo código com os
 * posts dos últimos 90 dias: a parte de cada formato, os posts por semana, as faixas de 2 horas mais usadas no fuso da
 * marca, as medianas de comentários, visualizações e curtidas por formato (curtidas só quando a Meta manda) e as hashtags
 * mais usadas. Só números, horas, formatos e hashtags: a legenda não fica.
 */
export const ContentPlanNichePattern = z.strictObject({
  /** Quantos posts entraram na conta (os dos últimos 90 dias, entre os 50 mais novos de cada conta). */
  posts: z.number().int().min(0).max(10_000),
  /** O período que os posts cobrem, em dias: 90, ou menos quando os 50 mais novos não chegam aos 90 dias. */
  window_days: z.number().int().min(1).max(90),
  per_week: z.number().min(0).max(10_000),
  /** `reels`, `carrossel`, `foto` ou `video` (o vídeo do feed que não é Reels), do maior para o menor. */
  formats: z
    .array(
      z.strictObject({
        format: Slug,
        posts: z.number().int().min(0).max(10_000),
        share: z.number().min(0).max(1),
        comments: MedianaDoNicho,
        views: MedianaDoNicho,
        likes: MedianaDoNicho,
      }),
    )
    .max(4),
  /** As faixas de 2 horas com mais posts, no fuso da marca (`from` e `to` em horas), até 3. */
  hours: z.array(z.strictObject({ from: z.number().int().min(0).max(22), to: z.number().int().min(2).max(24), posts: z.number().int().min(0).max(10_000), share: z.number().min(0).max(1) })).max(3),
  /** As hashtags mais usadas, sem o "#", em minúsculas, até 10; cada uma com quantos posts a usaram. */
  hashtags: z.array(z.strictObject({ tag: z.string().max(100), posts: z.number().int().min(0).max(10_000) })).max(10),
  /** O fuso das horas (o da loja da marca). */
  timezone: z.string().max(60),
});
export type ContentPlanNichePattern = z.infer<typeof ContentPlanNichePattern>;

/** Uma conta de referência do plano e a sua leitura. */
export const ContentPlanReferenceAccount = z.strictObject({
  /** O @, sem o "@". */
  username: z.string().max(30),
  /**
   * `na_fila`, `lida`, `nao_encontrada` (não existe, não é profissional ou a Meta não devolve: tirar ou trocar),
   * `sem_permissao` (a conexão da Meta da marca não pode ler: reconectar), `limite` (a cota da Meta: o Liame tenta de novo)
   * ou `erro` (com o código da Meta).
   */
  status: Slug,
  /** O código da Meta da última recusa (`110` ou `110/2207013`); nulo sem recusa. */
  meta_code: z.string().max(30).nullable(),
  followers_count: z.number().int().min(0).nullable(),
  media_count: z.number().int().min(0).nullable(),
  read_at: z.string().nullable(),
  /** O padrão desta conta; nulo enquanto não foi lida. */
  pattern: ContentPlanNichePattern.nullable(),
  /**
   * Os temas das legendas desta conta (PC16, parte 2): os assuntos que o Pesquisador tirou e passaram na conferência do
   * código, cada um com de quantas legendas saiu; a lista vazia quando nenhum passou. Nulo sem temas: a conta não lida, a
   * lida antes da parte 2, ou a leitura dos temas que não aconteceu (`themes_status` diz por quê). As legendas não ficam.
   */
  themes: z.array(z.strictObject({ topic: z.string().max(60), posts: z.number().int().min(1).max(50) })).max(8).nullable(),
  /**
   * A situação dos temas (PC16, parte 2): `lidos`, `nenhum` (leu e nenhum tema passou), `sem_legendas`, `instrucao` (legenda
   * com ordens para a IA: nada dela é usado), `ia_desligada`, `ia_pausada`, `sem_rota`, `teto`, `limite`,
   * `pesquisador_desligado` ou `falhou`. Nula na conta não lida e na lida antes da parte 2.
   */
  themes_status: Slug.nullable(),
  /** O padrão desta conta entrou no calendário (marcada quando o Estrategista começou a montar; PC16, parte 2). */
  used_by_strategist: z.boolean(),
});
export type ContentPlanReferenceAccount = z.infer<typeof ContentPlanReferenceAccount>;

/**
 * A análise do nicho do plano (PC16; D-PC-68): as contas de referência com a situação de cada uma, o padrão e os temas das
 * lidas, juntos, e se o calendário usou o padrão (parte 2). O calendário não espera a leitura: o Estrategista usa as contas
 * lidas quando começa a montar.
 */
export const ContentPlanNiche = z.strictObject({
  accounts: z.array(ContentPlanReferenceAccount).max(5),
  /** O padrão das contas lidas, juntas; nulo sem nenhuma lida. */
  pattern: ContentPlanNichePattern.nullable(),
  /**
   * Os temas das contas lidas, juntos (PC16, parte 2): o mesmo assunto de contas diferentes vira um, com as contas e as
   * legendas somadas; do que veio de mais contas para o de menos, até 8. Vazia sem temas.
   */
  themes: z.array(z.strictObject({ topic: z.string().max(60), accounts: z.number().int().min(1).max(5), posts: z.number().int().min(1).max(250) })).max(8),
  /** De onde vêm os números: `business_discovery` (o Business Discovery da Meta). */
  source: Slug,
  /** A leitura mais recente das contas lidas; nula sem nenhuma. */
  read_at: z.string().nullable(),
  /** O calendário usou o padrão (`strategist_status` `usado`)? */
  used_by_strategist: z.boolean(),
  /**
   * O uso do padrão pelo Estrategista (PC16, parte 2): `usado` (o padrão das contas com `used_by_strategist` entrou no
   * calendário), `sem_padrao` (o calendário começou antes de alguma conta ficar pronta: lida, com post no período),
   * `esperando` (o plano ainda não começou o calendário) ou `nao_usado` (o plano é de antes da parte 2, ou terminou antes de
   * o Estrategista começar).
   */
  strategist_status: Slug,
});
export type ContentPlanNiche = z.infer<typeof ContentPlanNiche>;

/** O que o código mudou no mix de um formato com `montar_com_o_que_tem`: de quantos para quantos. */
const MudancaDoMix = z.strictObject({ format: Slug, from: z.number().int().min(0).max(93), to: z.number().int().min(0).max(93) });

// PC12, parte 2: a conferência do material antes do calendário (`plano-conteudo.md` §18.3), por código, sem IA e sem custo.
// A tela manda o período e o mix do pedido e recebe, por formato, o que sai com o que a marca tem, o que o Liame monta e o
// que falta; os posts do Instagram que ainda podem vir para Fotos vêm à parte. Números e códigos: a tela monta a frase.

export const ContentPlanMaterialCheckRequest = z.strictObject({
  brand_id: z.uuid(),
  unit_id: z.uuid().optional(),
  /** O primeiro dia (no fuso da loja), de hoje em diante, como no pedido do plano. */
  from: Dia,
  /** O último dia, até 31 dias depois do primeiro. */
  to: Dia,
  mix: Mix,
});
export type ContentPlanMaterialCheckRequest = z.infer<typeof ContentPlanMaterialCheckRequest>;

const PecasDoMaterial = z.number().int().min(0).max(93);

export const ContentPlanMaterialFormat = z.strictObject({
  /** `reels`, `carrossel`, `foto` ou `story`. */
  format: Slug,
  requested: PecasDoMaterial,
  /** As peças que saem com a mídia da marca como está: o vídeo inteiro no Reels e no Story, a foto no post de foto. */
  from_brand: PecasDoMaterial,
  /** As peças que o código do Liame monta, sem IA: o carrossel, o Reels com os trechos ou com 3 a 8 fotos, o Story com uma foto. */
  assembled: PecasDoMaterial,
  /** As ajustadas com IA: zero até os níveis de IA (PC15). */
  ai_adjusted: PecasDoMaterial,
  /** O que falta: vira "Foto a produzir" com `montar_e_pedir`. */
  missing: PecasDoMaterial,
  /** Por que falta: `sem_material`, `videos_desligados` (o Reels pede a função `videos`) ou `stories_desligados`; nulo sem falta. */
  reason: Slug.nullable(),
  /**
   * De onde saem as peças, na ordem da conta: `video_inteiro`, `foto`, `carrossel_de_fotos`, `trechos_dos_videos`,
   * `fotos_montadas`, `video_no_story` e `foto_no_story`, com quantas peças cada uma.
   */
  sources: z.array(z.strictObject({ kind: Slug, count: PecasDoMaterial })).max(8),
});
export type ContentPlanMaterialFormat = z.infer<typeof ContentPlanMaterialFormat>;

const TotalDoMaterial = z.number().int().min(0).max(186);

export const ContentPlanMaterialCheck = z.strictObject({
  brand_id: z.uuid(),
  from: Dia,
  to: Dia,
  /** As funções que a conta usou: os vídeos (o Reels), os Stories, o vídeo montado com fotos e os melhores trechos. */
  functions: z.strictObject({ videos: z.boolean(), stories: z.boolean(), video_montado: z.boolean(), video_momentos: z.boolean() }),
  /** A linha da §18.3: o pedido, o que sai com material (da marca + montadas + com IA), cada parte e o que falta. */
  totals: z.strictObject({
    requested: TotalDoMaterial,
    with_material: TotalDoMaterial,
    from_brand: TotalDoMaterial,
    assembled: TotalDoMaterial,
    ai_adjusted: TotalDoMaterial,
    missing: TotalDoMaterial,
  }),
  /** Um por formato, na ordem Reels, carrossel, foto e Story. */
  formats: z.array(ContentPlanMaterialFormat).max(4),
  /**
   * O que a conta leu de Fotos (as mesmas que o Estrategista recebe, até 60): as fotos e os vídeos que servem e estão livres
   * pela R4 em algum dia do período, e os vídeos com trechos que bastam para o Reels com os trechos.
   */
  material: z.strictObject({
    photos: z.number().int().min(0).max(60),
    videos: z.number().int().min(0).max(60),
    videos_with_segments: z.number().int().min(0).max(60),
  }),
  /**
   * Os posts do Instagram da marca que ainda podem vir para Fotos (o "pode" de "Do seu Instagram", entre os 50 mais novos),
   * à parte: ainda não estão em Fotos e não entram na conta. `status`: `disponivel`, `desligado` (as funções de trazer),
   * `sem_conta` ou `duas_contas`.
   */
  instagram: z.strictObject({
    status: Slug,
    photos: z.number().int().min(0).max(50),
    carousels: z.number().int().min(0).max(50),
    videos: z.number().int().min(0).max(50),
  }),
  /** O mix que `montar_com_o_que_tem` usaria agora, e o "de → para" de cada formato que muda. */
  adjusted_mix: Mix,
  mix_changes: z.array(MudancaDoMix).max(4),
  checked_at: z.string(),
  /**
   * Por onde a IA criaria as peças das formas 3 a 5 (PC18; §19.2; a regra da W15g): `source` `chave` (a chave de IA da
   * empresa, conferida primeiro) ou `graph` (o DMS Graph com a criação de imagem liberada); nula sem fonte, com o motivo em
   * `reason`: `funcao` (a `criacao_ia` desligada), `sem_conexao` (sem o DMS Graph e sem a chave), `sem_permissao` (o DMS
   * Graph conectado só para ajustar) ou `em_avaliacao` (o DMS Graph pronto, com a criação ainda não liberada pelo Liame).
   * `video`: a fonte cria vídeo. A franquia que resta vem de `GET /v1/dms-graph`. Ausente sem a função `formas_e_direcao`.
   */
  creation: z.strictObject({ source: Slug.nullable(), reason: Slug.nullable(), video: z.boolean() }).optional(),
});
export type ContentPlanMaterialCheck = z.infer<typeof ContentPlanMaterialCheck>;

/** Uma regra conferida no item: R1 a R7 em todos; a R9 (PC20) só no item que a IA cria. */
export const ContentPlanCheck = z.strictObject({ rule: z.string().regex(/^R[1-79]$/), ok: z.boolean(), note: z.string().max(300) });

/** Uma alternativa para trocar um item (PC5, parte 3b): o que muda no item; o dia, a hora e o formato ficam. */
export const ContentPlanAlternative = z.strictObject({
  pillar: Slug,
  metric: Slug,
  photo_id: z.uuid().nullable(),
  photo_to_produce: z.strictObject({ what: z.string().max(300), format: Slug, due: Dia }).nullable(),
  idea: z.string().max(600),
  cta: z.string().max(300).nullable(),
  product_code: z.string().max(200).nullable(),
  date_ref: z.string().max(200).nullable(),
  why: z.string().max(600),
  trial_reel: z.boolean(),
  checks: z.array(ContentPlanCheck).max(10),
});
export type ContentPlanAlternative = z.infer<typeof ContentPlanAlternative>;

export const ContentPlanItem = z.strictObject({
  id: z.uuid(),
  position: z.number().int().min(0),
  day: Dia,
  time: z.string().regex(/^[0-9]{2}:[0-9]{2}$/),
  format: Slug,
  pillar: Slug,
  metric: Slug,
  photo_id: z.uuid().nullable(),
  photo_to_produce: z.strictObject({ what: z.string().max(300), format: Slug, due: Dia }).nullable(),
  template: z.string().max(60).nullable(),
  idea: z.string().max(600),
  cta: z.string().max(300).nullable(),
  link_url: z.string().max(500).nullable(),
  product_code: z.string().max(200).nullable(),
  date_ref: z.string().max(200).nullable(),
  why: z.string().max(600),
  trial_reel: z.boolean(),
  collaborators: z.array(z.string().max(100)).max(3).nullable(),
  /** `proposto`, `trocado`, `tirado` ou `aprovado`. */
  status: Slug,
  /** As regras do código conferidas quando o item foi proposto (R1 a R7). */
  checks: z.array(ContentPlanCheck).max(10),
  /** As alternativas pedidas para trocar o item (PC5, parte 3b): `pedido` (o Estrategista está montando), `pronto` ou `falhou`; nulo sem pedido. */
  alternatives_status: Slug.nullable(),
  /** Até 3 alternativas conferidas pelo código como o calendário, no mesmo dia, hora e formato do item. */
  alternatives: z.array(ContentPlanAlternative).max(3).nullable(),
  /** Por que as alternativas não vieram, em palavras para a pessoa. */
  alternatives_error: z.string().max(300).nullable(),
  /**
   * A decisão da pessoa sobre o item (PC14, parte 1; função `criacao_ia`): `aceito` ou `editado`; nula = sem decisão (o
   * padrão; o item recusado é o tirado, `status = 'tirado'`). Só o aceito e o editado entram no "Aprovar e agendar".
   */
  decision: Slug.nullable().optional(),
  /**
   * O motivo da recusa do item tirado (PC14, parte 1): `reason` é um dos códigos de `CONTENT_PLAN_REMOVAL_REASONS` e
   * `note` o texto da pessoa (até 300 letras); nulo fora do item tirado, ou tirado sem motivo.
   */
  removal: z.strictObject({ reason: Slug.nullable(), note: z.string().max(300).nullable() }).nullable().optional(),
  /** O texto do post é o que a pessoa escreveu na edição (PC14): a peça é montada com ele, e a IA não o reescreve. */
  text_by_person: z.boolean().optional(),
  /** A capa do Reels escolhida na edição (PC14): uma foto de Fotos ou um quadro do vídeo do item; nulas = a capa do próprio vídeo. */
  cover_photo_id: z.uuid().nullable().optional(),
  cover_offset_ms: z.int().min(0).max(900_000).nullable().optional(),
  /**
   * A mídia do item que a IA mexeu (PC15, parte 1; L3 e 18.6 do `plano-conteudo.md`): a foto do item (ou a que chegou para a
   * "Foto a produzir") é uma foto editada pelo DMS Graph. `kind`: `ajustada` (a lista pode crescer: `criada`); `photo_id`:
   * a foto ajustada; `original_id`: a original, só quando ela continua pronta em Fotos (nula quando foi apagada: "Usar o
   * original" não tem para onde voltar); o que foi feito (`options`, as opções da edição) e o pedido escrito (`prompt`).
   * Derivada da mídia: não entra no hash do calendário. Nula sem mídia de IA. Opcional: a resposta de antes de 06/12/2026
   * não traz.
   */
  ai_media: z
    .strictObject({
      kind: Slug,
      photo_id: z.uuid(),
      original_id: z.uuid().nullable(),
      options: FotoEdicaoOpcoes,
      prompt: z.string().max(FOTO_EDICAO_PEDIDO_MAX).nullable(),
    })
    .nullable()
    .optional(),
  /** O nível de IA do próprio item (PC15, parte 2; `originais` ou `ajustes`); nulo: vale o do plano. */
  ai_level: Slug.nullable().optional(),
  /**
   * O trabalho da IA na foto do item (PC15, parte 2): `status` (`na_fila`, `fazendo`, `feita`, `mantida` quando a foto já
   * servia, `original` quando o item ficou com a original por um motivo de fora — `reason`: `funcao_desligada`,
   * `graph_desligado`, `franquia_acabou`, `formato` —, `barrada` pelo Compliance da imagem ou `falhou`), a explicação do
   * Criativo, os passos da receita como o código conferiu, os problemas que o Compliance achou, o pedido da pessoa
   * ("Refazer esta mídia"), a versão nova ao lado da atual (`candidate_id`) e quantos pedidos o item já usou (até 5).
   * Nulo quando a IA não mexeu nem vai mexer na foto do item.
   */
  ai_work: z
    .strictObject({
      status: Slug,
      reason: Slug.nullable(),
      explanation: z.string().max(400).nullable(),
      steps: z.array(z.strictObject({ tool: Slug, options: FotoEdicaoOpcoes, prompt: z.string().max(FOTO_EDICAO_PEDIDO_MAX).nullable() })).max(4),
      compliance: z.array(Slug).max(8),
      request: z.string().max(FOTO_EDICAO_PEDIDO_MAX).nullable(),
      candidate_id: z.uuid().nullable(),
      requests_used: z.int().min(0).max(100),
    })
    .nullable()
    .optional(),
  /**
   * A mídia criada do zero pela chave de IA da empresa (A7, W15d; P52), no item sem produto: `status` (`na_fila`,
   * `fazendo`, `quadros` e `conferir` no vídeo — os quadros para o Compliance —, `feita`, `barrada` pelo Compliance da mídia
   * criada ou `falhou`, com o motivo), o tipo, o provedor e o modelo, o tamanho ou a duração, o pedido da pessoa, a mídia
   * criada (`media_id`, que espera "Usar esta imagem"), o custo (pela chave da empresa; a fatura é do provedor), a
   * explicação do Criativo, os problemas que o Compliance achou e quantas criações o item usou. Nula sem criação. Opcional:
   * a resposta de antes da W15d não traz.
   */
  ai_create: z
    .strictObject({
      status: Slug,
      reason: Slug.nullable(),
      kind: z.enum(MEDIA_CREATE_KINDS),
      provider: z.enum(MEDIA_CREATE_PROVIDERS),
      model: z.string().max(100).nullable(),
      size: z.enum(MEDIA_CREATE_SIZES).nullable(),
      seconds: z.int().min(1).max(15).nullable(),
      request: z.string().max(MEDIA_CREATE_PROMPT_MAX).nullable(),
      media_id: z.uuid().nullable(),
      cost_usd_micros: z.int().min(0),
      explanation: z.string().max(400).nullable(),
      compliance: z.array(Slug).max(8),
      requests_used: z.int().min(0).max(100),
      /**
       * A fonte da criação (A7, W15g; D-A7-128): `chave` (a chave de IA da empresa) ou `graph` (a franquia do DMS Graph).
       * Opcional: a resposta de antes da W15g não traz.
       */
      source: Slug.optional(),
      /**
       * A mídia criada sai com o símbolo de IA no canto (D-A7-137); nula sem mídia criada. Opcional: a resposta de antes da
       * W15g não traz.
       */
      mark: z.boolean().nullable().optional(),
      /**
       * Quem pediu a criação (PC20; D-PC-90): `plano` (o plano das formas 3 a 5 pôs o item para criar, e a mídia pronta entra
       * sozinha) ou nulo (a pessoa, na gaveta: a mídia espera "Usar esta imagem"). Opcional: a resposta de antes da PC20 não traz.
       */
      by: z.enum(['plano']).nullable().optional(),
    })
    .nullable()
    .optional(),
  /**
   * O produto sem foto que ficaria na vaga (PC20; D-PC-88): no item criado pela IA no lugar dele, com "Montar com o que
   * tem", o código do produto, o que fotografar dele com o celular e o prazo (a véspera do item, às 14h, no fuso da loja;
   * a foto é opcional). Com a foto em Fotos, "Voltar ao produto". Só no item com ele (fora do `content_hash`).
   */
  product_waiting: z
    .strictObject({ product_code: z.string().min(1).max(200), photo_request: z.string().min(1).max(200), due: Dia })
    .optional(),
  /**
   * O pedido de alteração do texto ou da ideia em aberto (PC21, parte 1; §19.7; o "Pedir alteração" da gaveta): a quem foi
   * (`social`, o texto do post; `estrategista`, a ideia do item), o pedido da pessoa e a situação da versão nova
   * (`refazendo`, `nova` — chegou e espera a escolha — ou `falhou`). No `social`, o texto de antes (`previous_text`) e o
   * texto novo do post (`new_text`, na versão nova); no `estrategista`, a ideia nova é a `alternatives[0]`. O pedido para a
   * mídia segue em `ai_work`. Fora do hash do calendário. Ausente sem pedido em aberto.
   */
  change: z
    .strictObject({
      to: z.enum(CONTENT_CHANGE_TARGETS),
      request: z.string().min(1).max(CONTENT_CHANGE_REQUEST_MAX),
      state: z.enum(['refazendo', 'nova', 'falhou']),
      previous_text: z.string().max(4000).nullable(),
      new_text: z.string().max(4000).nullable(),
    })
    .optional(),
  /**
   * Quantos pedidos à IA o item já usou (PC21; o "Pedir alteração" e o "Refazer esta mídia" dividem o limite de 5 por item,
   * `CONTENT_MEDIA_REDO_LIMITS`). Ausente com zero.
   */
  ai_requests_used: z.int().min(1).max(100).optional(),
});
export type ContentPlanItem = z.infer<typeof ContentPlanItem>;

export const ContentPlan = z.strictObject({
  id: z.uuid(),
  brand_id: z.uuid(),
  unit_id: z.uuid().nullable(),
  /**
   * `montando` (espera o Estrategista), `proposto` (espera a pessoa), `aprovado`, `recusado`, `falhou`, `encerrado` (o
   * intervalo passou) ou `cancelado`.
   */
  status: Slug,
  from: Dia,
  to: Dia,
  objective: Slug,
  highlight: Destaque.nullable(),
  channels: z.array(Slug).max(4),
  /** O mix que o Estrategista recebe: o pedido, ou o ajustado ao material com `montar_com_o_que_tem`. */
  mix: Mix,
  daily_cap: Teto,
  /** A meta (D-PC-15): a métrica do objetivo, o alvo que a pessoa deixou e a base que o código usou para propor. */
  goal: MetaDoPlano.nullable(),
  /** `montar_e_pedir` (o padrão) ou `montar_com_o_que_tem` (PC12, parte 2). */
  material_choice: Slug,
  /** O que o ajuste ao material mudou no mix, por formato ("de → para"); vazio sem ajuste. */
  mix_changes: z.array(MudancaDoMix).max(4),
  /** O que o calendário propõe, em uma ou duas frases do Estrategista (PC5, parte 2); nulo até ele montar. */
  summary: z.string().max(600).nullable(),
  /** Quantas alternativas a pessoa já pediu neste plano (até 20, D-PC-23; a troca que falha devolve a sua). */
  swaps_used: z.number().int().min(0).max(20),
  /** Quanto a IA custou para montar (todas as tentativas), em dólar; nulo até o Estrategista ser chamado. */
  ai_cost_usd: z.number().min(0).nullable(),
  /** Por que o plano falhou, em palavras para a pessoa (sem o Instagram, as tentativas, o período que começou). */
  error: z.string().max(500).nullable(),
  requested_by: z.string().max(200).nullable(),
  approved_at: z.string().nullable(),
  created_at: z.string(),
  /**
   * As contas de referência do pedido, na ordem, sem o "@" (PC16, parte 1): o próximo pedido começa delas. Ausente no plano
   * sem nenhuma.
   */
  reference_accounts: z.array(z.string().max(30)).max(5).optional(),
  /**
   * Como criar as peças (PC15, parte 2, e PC18): `originais`, `ajustes`, `completar`, `misturar` ou `tudo_ia`; o plano de
   * antes é `originais`.
   */
  ai_level: Slug.optional(),
  /** Quantos "Refazer esta mídia" o plano já usou (até 40). */
  ai_media_requests_used: z.int().min(0).max(1000).optional(),
  /** A parte mínima criada pela IA na forma 4 (25, 50 ou 75); nula nas outras formas. Ausente no plano de antes da PC18. */
  ai_share: z.int().min(0).max(100).nullable().optional(),
  /** "Ajustar também os originais" nas formas 3 e 4. Ausente no plano de antes da PC18. */
  ai_adjust_originals: z.boolean().optional(),
  /**
   * A direção do plano (D-PC-91 a D-PC-93): o texto como a pessoa escreveu (só quem pediu e quem vê o plano o leem), a lista
   * conferida que os agentes recebem e o nome do modelo usado ou guardado. Nula sem direção; ausente no plano de antes da PC18.
   */
  direction: z
    .strictObject({
      text: z.string().max(4000),
      items: z.array(ContentPlanDirectionItem).max(20),
      model_name: z.string().max(60).nullable(),
    })
    .nullable()
    .optional(),
  /**
   * O teto do custo do plano (D-PC-79): a estimativa que a pessoa viu ao pedir, o teto (120% dela, mais US$ 0,30 a cada
   * "Continuar") e se o gasto chegou a ele (as filas da criação e dos ajustes não começam peça nova). Em micros de dólar.
   * Ausente nos planos de antes da PC20.
   */
  cost_cap: z
    .strictObject({
      estimate_usd_micros: z.int().min(1),
      cap_usd_micros: z.int().min(1),
      reached: z.boolean(),
    })
    .optional(),
  /**
   * Por onde a IA cria as peças do plano (PC20, parte 3; D-PC-89): a chave de IA da empresa ou o DMS Graph, gravado no pedido.
   * Pelo Graph, `quota` é o que restava da franquia quando a pessoa pediu o plano (imagens e segundos de vídeo); nula pela
   * chave e quando o Graph não respondeu. Ausente no plano que não cria (as formas 1 e 2 e os planos de antes da PC20).
   */
  create_source: z
    .strictObject({
      source: z.enum(MEDIA_CREATE_SOURCES),
      quota: z.strictObject({ images: z.int().min(0), seconds: z.int().min(0) }).nullable(),
    })
    .optional(),
  /**
   * O plano pedido pelo Mister do Regem (P55; D-PC-97): o nome de quem pediu lá e quando; `requested_by` segue sendo a
   * pessoa do Liame que ligou a função. Ausente no plano pedido na tela.
   */
  mister_request: z.strictObject({ requester_name: z.string().max(60), requested_at: z.string() }).optional(),
});
export type ContentPlan = z.infer<typeof ContentPlan>;

/**
 * "Continuar, até mais US$ 0,30" (D-PC-79): o teto que a tela mostrou. O servidor sobe o teto só se ainda é esse e se o plano
 * parou nele (409 `teto-mudou` ou `nao-parou`, com o plano de agora).
 */
export const RaiseContentPlanCostCapRequest = z.strictObject({ cap_usd_micros: z.int().min(1) });
export type RaiseContentPlanCostCapRequest = z.infer<typeof RaiseContentPlanCostCapRequest>;

export const ContentPlansQuery = z.strictObject({ brand_id: z.uuid() });
export type ContentPlansQuery = z.infer<typeof ContentPlansQuery>;

export const ContentPlansResponse = z.strictObject({
  brand_id: z.uuid(),
  /** `disponivel` ou `desligado_pela_liame` (a função `plano_conteudo` desta empresa). */
  availability: z.strictObject({ status: Slug }),
  /** Os últimos planos da marca, do mais novo ao mais antigo, até 10. */
  plans: z.array(ContentPlan).max(10),
  generated_at: z.string(),
  /**
   * A criação com IA vale para a marca agora (a função `criacao_ia`, pela mesma leitura das rotas): a gaveta "Planejar
   * conteúdo" mostra as contas de referência só com ela (PC16, parte 1). Ausente com a função `plano_conteudo` desligada.
   */
  creation_ai: z.boolean().optional(),
  /**
   * Os Stories valem para a marca agora (a função `stories`, a mesma leitura da publicação; D-PC-95, a PC17): sem ela, a
   * gaveta "Planejar conteúdo" deixa os Stories em 0 e desligados, e o pedido com Story é recusado (422
   * `stories-desligados`). Ausente com a função `plano_conteudo` desligada e na resposta de antes de 14/12/2026.
   */
  stories_enabled: z.boolean().optional(),
  /**
   * As cinco formas de criar e a direção do plano valem para a marca agora (a função `formas_e_direcao`; PC18; §19.2 e
   * §19.6): sem ela, a gaveta "Planejar conteúdo" pergunta só "Só os originais" ou "Ajustes com IA" e não mostra a direção.
   * A função só liga com o texto novo da Política 7.20 em vigor (§19.13). Ausente com a função `plano_conteudo` desligada.
   */
  forms_and_direction: z.boolean().optional(),
});
export type ContentPlansResponse = z.infer<typeof ContentPlansResponse>;

/**
 * O aviso do fim do plano (PC8, parte 2; D-PC-28, P47 estado 26): o plano aprovado termina dentro do prazo do aviso
 * (`DIAS_DO_AVISO_DO_FIM`, no servidor — o número fica num lugar só) e nenhum plano que começa depois dele foi pedido. A
 * mesma regra e as mesmas frases do aviso `plano_conteudo_no_fim` da Atenção, com o texto de quem lê (quem cria post ou não).
 */
export const ContentPlanEndNotice = z.strictObject({
  /** O último dia do plano, no fuso da loja. */
  ends_on: z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/),
  /** A segunda-feira (o dia seguinte ao fim) que fica sem peças se o próximo não for pedido. */
  next_day: z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/),
  title: z.string().max(300),
  detail: z.string().max(500),
});
export type ContentPlanEndNotice = z.infer<typeof ContentPlanEndNotice>;

/**
 * O realizado da meta (D-PC-15), pelo código: a mesma conta da proposta, do primeiro dia do plano até ontem (ou até o fim),
 * no fuso da loja. A situação compara com a meta (os pedidos, com a parte da meta dos dias que passaram): 10% acima ou mais,
 * `acima`; 10% abaixo ou mais, `abaixo`; no meio, `no_caminho`. Sem número, `realized` e `situation` nulos e o motivo.
 * É o número que o bloco E do resumo do Mister leva (V74).
 */
export const ContentPlanGoalProgress = z.strictObject({
  metric: Slug,
  target: z.number().min(0).max(1_000_000),
  realized: z.number().nullable(),
  from: Dia,
  /** O último dia contado (ontem, ou o fim do plano); nulo antes do primeiro dia completo. */
  to: Dia.nullable(),
  /** `acima`, `no_caminho` ou `abaixo` (`CONTENT_PLAN_GOAL_SITUATIONS`); texto na resposta, a lista cresce (V23). */
  situation: Slug.nullable(),
  /** `plano_sem_dia_completo`, `sem_instagram`, `duas_contas`, `sem_posts_com_numeros`, `sem_a_serie_dos_seguidores`, `sem_pedidos` ou `metrica_sem_conta`. */
  reason: Slug.nullable(),
});
export type ContentPlanGoalProgress = z.infer<typeof ContentPlanGoalProgress>;

export const ContentPlanGoalProposalQuery = z.strictObject({ brand_id: z.uuid() });
export type ContentPlanGoalProposalQuery = z.infer<typeof ContentPlanGoalProposalQuery>;
/** A proposta da meta de um objetivo: a base (a média das 4 últimas semanas) e o alvo (a base mais 20%, P47), ou o motivo. */
export const ContentPlanGoalProposal = z.strictObject({
  /** Um de `CONTENT_PLAN_OBJECTIVES`; na resposta, texto (a lista cresce com a §18.2; V23). */
  objective: Slug,
  /** Uma de `CONTENT_PLAN_GOAL_METRICS` (texto na resposta; V23). */
  metric: Slug,
  base: BaseDaMeta.nullable(),
  target: z.number().min(0).max(1_000_000).nullable(),
  /** Um de `CONTENT_PLAN_GOAL_NO_PROPOSAL` (texto na resposta; V23). */
  reason: Slug.nullable(),
});
export type ContentPlanGoalProposal = z.infer<typeof ContentPlanGoalProposal>;
export const ContentPlanGoalProposalResponse = z.strictObject({
  brand_id: z.uuid(),
  generated_at: z.string(),
  /** Um por objetivo, na ordem de `CONTENT_PLAN_OBJECTIVES`. */
  proposals: z.array(ContentPlanGoalProposal).max(CONTENT_PLAN_OBJECTIVES.length),
});
export type ContentPlanGoalProposalResponse = z.infer<typeof ContentPlanGoalProposalResponse>;

/**
 * O plano com o calendário. `content_hash` é o resumo dos itens que valem (os que a pessoa não tirou) agora: a tela o
 * manda de volta ao aprovar, e o servidor recusa se o calendário mudou depois (PC5, parte 3). `end_notice` (PC8, parte 2):
 * no plano aprovado, o aviso do fim (nulo fora do prazo do aviso, com o próximo já pedido ou com a função desligada); ausente
 * nas outras situações.
 */
export const ContentPlanDetailResponse = z.strictObject({
  plan: ContentPlan,
  items: z.array(ContentPlanItem).max(200),
  content_hash: z.string().regex(/^[0-9a-f]{64}$/),
  end_notice: ContentPlanEndNotice.nullable().optional(),
  /**
   * A criação com IA vale para este plano agora (PC14; a função `criacao_ia` ligada para a marca, pela mesma leitura que o
   * servidor usa nas rotas): as peças junto do calendário, a decisão de cada item e a aprovação única. A tela lê este
   * campo em vez de deduzir pelas peças. Opcional: a resposta de antes de 05/12/2026 não traz.
   */
  creation_ai: z.boolean().optional(),
  /** Os Stories valem para a marca agora (a função `stories`; D-PC-95, a PC17): o "Pedir de novo" sem eles abre em 0. Opcional: a resposta de antes de 14/12/2026 não traz. */
  stories_enabled: z.boolean().optional(),
  /** As cinco formas e a direção valem para a marca agora (a função `formas_e_direcao`; PC18): o "Pedir de novo" abre com elas. Opcional. */
  forms_and_direction: z.boolean().optional(),
  /**
   * A análise do nicho (PC16, parte 1): as contas de referência do pedido, a situação da leitura de cada uma e o padrão das
   * lidas, calculado pelo código. Ausente no plano sem contas de referência.
   */
  niche: ContentPlanNiche.nullable().optional(),
  /** O realizado da meta: no plano aprovado ou encerrado que tem meta; ausente nos outros. */
  goal_progress: ContentPlanGoalProgress.nullable().optional(),
});
export type ContentPlanDetailResponse = z.infer<typeof ContentPlanDetailResponse>;

/** Aprovar o calendário com um clique (D-PC-22): o hash do calendário que a pessoa viu (`content_hash` do detalhe). */
export const ApproveContentPlanRequest = z.strictObject({ content_hash: z.string().regex(/^[0-9a-f]{64}$/) });
export type ApproveContentPlanRequest = z.infer<typeof ApproveContentPlanRequest>;

/** Trocar o item pela alternativa escolhida (PC5, parte 3b; D-PC-23): a posição dela na lista de `alternatives` do item. */
export const SwapContentPlanItemRequest = z.strictObject({ alternative: z.number().int().min(0).max(2) });
export type SwapContentPlanItemRequest = z.infer<typeof SwapContentPlanItemRequest>;

// PC6, parte 1: as peças da semana (seções 7.4 e 13; D-PC-3, D-PC-22, D-PC-24 e D-PC-25). O Social media prepara a peça de
// cada item do calendário aprovado (o post na Agenda e o pedido em Aprovações), e as peças de cada semana (de segunda a
// domingo, no fuso da loja) chegam num lote, aprovado de uma vez com a chave de acesso ou o código do app
// (`POST /v1/actions/approve-batch`). Tirar uma peça é recusar o pedido dela. Sob a função `plano_conteudo`.

/** As peças de uma semana do plano (a segunda-feira dela) ou, sem `week`, de todas as semanas. */
export const ContentPlanPiecesQuery = z.strictObject({ week: Dia.optional() });
export type ContentPlanPiecesQuery = z.infer<typeof ContentPlanPiecesQuery>;

const Instante = z.string().max(40);
const ResumoDoPlano = z.string().regex(/^[0-9a-f]{64}$/);

export const ContentPlanPiece = z.strictObject({
  item_id: z.uuid(),
  day: Dia,
  time: z.string().regex(/^[0-9]{2}:[0-9]{2}$/),
  /** O formato do item: `foto`, `carrossel`, `reels` ou `story`. */
  format: Slug,
  idea: z.string().max(600),
  /**
   * `no_plano` (a semana ainda não abriu), `esperando` (o Social media prepara), `esperando_foto` (a "Foto a produzir"
   * até o prazo), `pronta` (o post na Agenda e o pedido em Aprovações), `barrada` (a conferência barrou o texto), `fora`
   * (o item saiu do lote, com o motivo) ou `falhou` (depois das tentativas).
   */
  status: Slug,
  /**
   * O porquê, em código: na espera (`ia_desligada`, `video_preparando`…) e no fim (`hora_passou`, `sem_foto_que_sirva`,
   * `sem_video_que_sirva`, `foto_nao_combina`, `stories_desligados`, `videos_desligados`, `plano_encerrado`…).
   */
  reason: Slug.nullable(),
  /**
   * O que mudou na peça: `outra_foto` (a foto a produzir não chegou no prazo, e a peça usa outra de Fotos), `virou_foto`
   * (o carrossel sem fotos bastantes do mesmo produto saiu como foto), `video_montado` (o Reels saiu como o vídeo montado
   * pelo Liame, PC12), `video_trechos` (com os melhores trechos dos vídeos do produto, PC12, parte 2) e
   * `carrossel_sem_cartoes` (o carrossel criado saiu sem os cartões, como a foto do fundo, junto da `virou_foto`; PC20,
   * parte 3). Na barrada, os nomes do que barrou.
   */
  notes: z.array(Slug).max(20),
  /** Até quando a foto a produzir pode chegar; nulo quando o item tem a mídia, ou a peça já acabou. */
  photo_due_at: Instante.nullable(),
  /** A foto de Fotos que chegou para a "Foto a produzir" (marcada no item). */
  produced_photo_id: z.uuid().nullable(),
  /**
   * O post da peça na Agenda (na peça pronta). `ai_media` (PC15, parte 1): `ajustada` quando a mídia do post tem uma foto
   * editada pelo DMS Graph (a mesma regra do post e da publicação: sai marcado como IA no Instagram); ausente sem ela.
   */
  post: z
    .strictObject({ id: z.uuid(), media: Slug, format: Slug, photo_id: z.uuid().nullable(), publish_at: Instante, ai_media: Slug.optional() })
    .nullable(),
  /**
   * O pedido de publicar a peça em Aprovações, com o hash do plano que vai no lote: `aguardando_aprovacao`, `aprovada`,
   * `executando`, `concluida`, `cancelada` (a peça tirada: o pedido recusado) e as outras situações do trilho.
   */
  request: z.strictObject({ id: z.uuid(), status: Slug, plan_hash: ResumoDoPlano.nullable() }).nullable(),
  /** Quando o "Aprovar e agendar" agendou a peça (PC13, função `criacao_ia`); nulo na peça aprovada por Aprovações ou no lote. */
  scheduled_at: Instante.nullable(),
  /**
   * A última conferência antes de publicar a peça agendada pelo "Aprovar e agendar" (PC13, §18.7): a hora e os itens que
   * falharam, em código e na ordem (`produto_fora_de_venda`: o produto pausado ou fora do cardápio no Regem, a R7;
   * `midia_fora_de_fotos`; `conta_desconectada`; `regras_mudaram`: a versão das regras de texto mudou depois da peça).
   * Vazio: passou nos quatro. Com falha, o post não sai (o pedido falha com a frase, como todo post que não sai) e nada
   * muda sozinho. Nulo antes da primeira conferência ou fora dessa aprovação.
   */
  pre_publish_check: z
    .strictObject({
      checked_at: Instante,
      failed: z.array(Slug).max(4),
      /**
       * O produto do item, quando a falha é `produto_fora_de_venda` (PC14): o código do Regem e o nome pelas vendas dos
       * últimos 90 dias (nulo quando não houve venda com o código). A hora da pausa o Liame não sabe: o Regem não a manda.
       * Nulo nas outras falhas. Opcional: a resposta de antes de 05/12/2026 não traz.
       */
      product: z.strictObject({ code: z.string().max(200), name: z.string().max(200).nullable() }).nullable().optional(),
    })
    .nullable(),
  /**
   * Os textos dos cartões do carrossel criado (PC20, parte 3; §19.3 e D-PC-87), na ordem: o fundo criado pela IA, o mesmo em
   * todos, e o texto de cada um escrito pela Social media e posto pelo código, com as cores da marca. Só na peça pronta com
   * eles; ausente no resto (e no carrossel criado que saiu como a foto do fundo, a nota `carrossel_sem_cartoes`).
   */
  cards: z.array(z.string().min(1).max(90)).min(3).max(6).optional(),
});
export type ContentPlanPiece = z.infer<typeof ContentPlanPiece>;

export const ContentPlanWeek = z.strictObject({
  /** A segunda-feira e o domingo da semana, no fuso da loja. */
  start: Dia,
  end: Dia,
  /**
   * `a_abrir` (o lote ainda não chegou a hora), `preparando` (o Social media prepara, ou peças esperam a foto), `pronta`
   * (toda peça acabou) ou `descartada` (o plano saiu de `aprovado` antes).
   */
  status: Slug,
  /** A semana que começa em menos de 5 dias quando o calendário é aprovado: o lote em até 24 horas, a foto até a véspera do item às 14h. */
  first: z.boolean(),
  /** Quando o lote abre (com o calendário aprovado); nulo antes de o calendário ser aprovado. */
  opens_at: Instante.nullable(),
  /** Quando o lote chegou: nenhuma peça mais sendo preparada (as que esperam a foto entram depois, sozinhas). */
  arrived_at: Instante.nullable(),
  /** Os itens aprovados da semana, na ordem do dia e da hora. */
  pieces: z.array(ContentPlanPiece).max(200),
});
export type ContentPlanWeek = z.infer<typeof ContentPlanWeek>;

export const ContentPlanPiecesResponse = z.strictObject({
  plan_id: z.uuid(),
  /** A situação do plano (as peças só existem no `aprovado` e, com a função `criacao_ia`, também no `proposto`: PC13). */
  plan_status: Slug,
  weeks: z.array(ContentPlanWeek).max(6),
  generated_at: z.string(),
});
export type ContentPlanPiecesResponse = z.infer<typeof ContentPlanPiecesResponse>;

/** A foto de Fotos que chegou para a "Foto a produzir" de um item (a PC3 ligará sozinha). */
export const MarkContentPlanItemPhotoRequest = z.strictObject({ photo_id: z.uuid() });
export type MarkContentPlanItemPhotoRequest = z.infer<typeof MarkContentPlanItemPhotoRequest>;

// PC13: o plano completo (seção 18.7; D-PC-74 e D-PC-76). Com a função `criacao_ia`, as peças de todas as semanas são
// feitas com o calendário proposto, e uma aprovação só, com a chave de acesso ou o código do app, aprova o calendário e
// agenda as peças prontas ("Aprovar e agendar N itens"). Os itens que esperam material ficam de fora e se aprovam depois,
// pela mesma rota.

/** Quantos itens cabem numa aprovação: o calendário inteiro (até 31 dias, com o teto de cada dia). */
export const CONTENT_PLAN_SCHEDULE_LIMIT = 200;

/**
 * "Aprovar e agendar N itens": cada item com o `plan_hash` do pedido da peça que a tela mostrou (`request.plan_hash` de
 * `GET /v1/content/plans/{id}/pieces`), e a chave de acesso ou o código do app.
 */
export const ApproveAndScheduleContentPlanRequest = z.strictObject({
  items: z
    .array(z.strictObject({ item_id: z.uuid(), plan_hash: ResumoDoPlano }))
    .min(1)
    .max(CONTENT_PLAN_SCHEDULE_LIMIT),
  code: z.string().regex(/^\d{6}$/, { error: 'Digite os 6 números do app' }).optional(),
  passkey: ChaveNoLugarDoCodigo,
});
export type ApproveAndScheduleContentPlanRequest = z.infer<typeof ApproveAndScheduleContentPlanRequest>;

export const ApproveAndScheduleContentPlanResponse = z.strictObject({
  plan_id: z.uuid(),
  /** A situação do plano depois da aprovação (`aprovado`). */
  plan_status: Slug,
  /** Os itens que esta aprovação agendou. */
  scheduled: z.array(z.uuid()).max(CONTENT_PLAN_SCHEDULE_LIMIT),
  /** Os itens que uma aprovação anterior já tinha agendado com o mesmo hash: a repetição não agenda de novo. */
  already_scheduled: z.array(z.uuid()).max(CONTENT_PLAN_SCHEDULE_LIMIT),
  /**
   * O que ficou de fora do plano depois desta aprovação, contado por motivo (o "Ainda esperam" do P51; cada um se aprova
   * depois, pela mesma rota, quando a peça ficar pronta): `waiting_material` (a peça espera a "Foto a produzir"),
   * `in_production` (a peça ainda está sendo feita, ou a semana dela não abriu), `ready_not_sent` (pronta, esperando a
   * aprovação, mas não veio nesta: nova desde que a tela abriu), `not_ready` (a peça não ficou pronta: barrada, fora ou
   * falhou; não sai sem mudar o item) e `removed` (o item tirado do calendário: não sai).
   */
  left_out: z.strictObject({
    waiting_material: z.int().min(0).max(CONTENT_PLAN_SCHEDULE_LIMIT),
    in_production: z.int().min(0).max(CONTENT_PLAN_SCHEDULE_LIMIT),
    ready_not_sent: z.int().min(0).max(CONTENT_PLAN_SCHEDULE_LIMIT),
    not_ready: z.int().min(0).max(CONTENT_PLAN_SCHEDULE_LIMIT),
    removed: z.int().min(0).max(CONTENT_PLAN_SCHEDULE_LIMIT),
  }),
});
export type ApproveAndScheduleContentPlanResponse = z.infer<typeof ApproveAndScheduleContentPlanResponse>;

// PC14, parte 1: a decisão de cada item (seção 18.6; migration 0193). Com a função `criacao_ia`, a pessoa aceita, edita à
// mão ou recusa cada item antes do "Aprovar e agendar", que passa a levar só o aceito e o editado. O motivo da recusa
// vale também com a função desligada.

/** Os motivos da recusa de um item (o protótipo `prototipo-plano-cria-com-ia.html`), em código. */
export const CONTENT_PLAN_REMOVAL_REASONS = ['nao_combina_com_a_marca', 'nao_quero_este_produto_agora', 'imagem_nao_ficou_boa', 'dia_ou_hora_nao_servem', 'outro_motivo'] as const;
export type ContentPlanRemovalReason = (typeof CONTENT_PLAN_REMOVAL_REASONS)[number];
/** O texto do motivo da recusa: até 300 letras, aparado. */
export const CONTENT_PLAN_REMOVAL_NOTE_MAX = 300;
/** O texto do post na edição (o limite do Instagram) e as hashtags (a R2). */
export const CONTENT_PLAN_TEXT_MAX = 2200;
export const CONTENT_PLAN_HASHTAGS_MAX = 5;

/**
 * Tirar o item do calendário (recusar), com o motivo opcional: um dos códigos de `CONTENT_PLAN_REMOVAL_REASONS` e o texto
 * da pessoa (até 300 letras, aparado; vazio conta como sem texto). Sem corpo, como antes.
 */
export const RemoveContentPlanItemRequest = z.strictObject({
  reason: z.enum(CONTENT_PLAN_REMOVAL_REASONS).optional(),
  note: z.string().trim().max(CONTENT_PLAN_REMOVAL_NOTE_MAX, { error: 'O motivo vai até 300 letras' }).optional(),
});
export type RemoveContentPlanItemRequest = z.infer<typeof RemoveContentPlanItemRequest>;

/** Desfazer o aceite de vários itens de uma vez (o "Desfazer" do "Aceitar todos"). */
export const UndoContentPlanAcceptsRequest = z.strictObject({ item_ids: z.array(z.uuid()).min(1).max(CONTENT_PLAN_SCHEDULE_LIMIT) });
export type UndoContentPlanAcceptsRequest = z.infer<typeof UndoContentPlanAcceptsRequest>;

/** O que uma decisão de vários itens mudou: os itens (aceitos ou com o aceite desfeito) e o plano depois. */
export const ContentPlanDecisionsResponse = z.strictObject({
  items: z.array(z.uuid()).max(CONTENT_PLAN_SCHEDULE_LIMIT),
  detail: ContentPlanDetailResponse,
});
export type ContentPlanDecisionsResponse = z.infer<typeof ContentPlanDecisionsResponse>;

/**
 * Editar o item à mão (PC14, parte 1): só os campos que mudam, com o `content_hash` do calendário que a pessoa viu.
 * `text` é o texto do post (até 2.200 letras; com `hashtags`, as hashtags dele dão lugar às da lista); `hashtags`, até 5,
 * cada uma com o `#`; a capa do Reels é uma foto de Fotos (`cover_photo_id`) ou um quadro do vídeo do item
 * (`cover_offset_ms`), uma só; nulo volta à capa do próprio vídeo.
 */
export const EditContentPlanItemRequest = z.strictObject({
  content_hash: ResumoDoPlano,
  day: Dia.optional(),
  time: z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/).optional(),
  format: z.enum(['reels', 'carrossel', 'foto', 'story']).optional(),
  photo_id: z.uuid().optional(),
  text: z.string().trim().min(1, { error: 'Escreva o texto' }).max(CONTENT_PLAN_TEXT_MAX, { error: 'O texto vai até 2.200 letras' }).optional(),
  hashtags: z
    .array(z.string().regex(/^#[\p{L}\p{N}_]{1,100}$/u, { error: 'Cada hashtag começa com # e não tem espaço' }))
    .max(CONTENT_PLAN_HASHTAGS_MAX, { error: 'Até 5 hashtags' })
    .optional(),
  cover_photo_id: z.uuid().nullable().optional(),
  cover_offset_ms: z.int().min(0).max(900_000).nullable().optional(),
});
export type EditContentPlanItemRequest = z.infer<typeof EditContentPlanItemRequest>;

/**
 * "Voltar ao produto" (PC20; D-PC-88): a foto do celular, já em Fotos, com o `content_hash` do calendário que a pessoa viu.
 */
export const BackToProductContentPlanItemRequest = z.strictObject({
  content_hash: ResumoDoPlano,
  photo_id: z.uuid(),
});
export type BackToProductContentPlanItemRequest = z.infer<typeof BackToProductContentPlanItemRequest>;

export const EditContentPlanItemResponse = z.strictObject({
  /** Se a edição mudou alguma coisa (a repetição do mesmo pedido não muda nada a mais). */
  changed: z.boolean(),
  /**
   * O que acontece com a peça: `refeita` (o Social media escreve de novo, como na troca: o texto não foi mexido e o item
   * mudou), `com_o_seu_texto` (a peça é montada de novo com o texto da pessoa, sem chamar a IA) ou `sem_peca` (o item
   * ainda não tem peça); nulo quando nada mudou.
   */
  piece: Slug.nullable(),
  /** O item estava agendado e perdeu a aprovação: o post saiu da agenda e o item volta para "Aprovar e agendar". */
  unscheduled: z.boolean(),
  detail: ContentPlanDetailResponse,
});
export type EditContentPlanItemResponse = z.infer<typeof EditContentPlanItemResponse>;

/**
 * O nível de IA de um item (PC15, parte 2; §18.4: "cada item pode mudar o nível na gaveta dele"), com o `content_hash` do
 * calendário que a pessoa viu. Nulo volta ao nível do plano. `ajustes` só com a função `criacao_ia` (409
 * `funcao-desligada`) e só na foto do feed e no Story (422 `nivel-fora-do-formato`).
 */
export const SetContentPlanItemAiLevelRequest = z.strictObject({
  content_hash: ResumoDoPlano,
  level: z.enum(CONTENT_AI_LEVELS).nullable(),
});
export type SetContentPlanItemAiLevelRequest = z.infer<typeof SetContentPlanItemAiLevelRequest>;

/**
 * "Refazer esta mídia" (PC15, parte 2; D-PC-82): o pedido da pessoa para a foto do item, até 200 letras, vai ao Criativo
 * depois das regras fixas, como dado. A edição parte sempre da foto original. A versão nova chega ao lado da atual
 * (`ai_work.candidate_id`), e a pessoa fica com uma das duas. `key` é gerada pela tela a cada pedido: repetir com a mesma
 * não conta de novo.
 */
export const RedoContentPlanItemMediaRequest = z.strictObject({
  content_hash: ResumoDoPlano,
  prompt: z.string().trim().max(FOTO_EDICAO_PEDIDO_MAX),
  key: z.uuid(),
});
export type RedoContentPlanItemMediaRequest = z.infer<typeof RedoContentPlanItemMediaRequest>;

/** "Ficar com esta" (PC15, parte 2): `new`, a versão nova toma o lugar da atual; `previous`, a atual fica e a nova sai. */
export const ChooseContentPlanItemMediaRequest = z.strictObject({
  content_hash: ResumoDoPlano,
  keep: z.enum(['new', 'previous']),
});
export type ChooseContentPlanItemMediaRequest = z.infer<typeof ChooseContentPlanItemMediaRequest>;

/**
 * "Pedir alteração" de um item (PC21, parte 1; §19.7; D-PC-82): o que mudar no texto ou na ideia (`text`, até 300 letras,
 * com `text_to`: o Social media escreve o texto do post de novo, ou o Estrategista refaz a ideia) e o que mudar na imagem
 * (`media`, até 200 letras, ao Criativo, como o "Refazer esta mídia"). Um campo ou os dois; os dois juntos contam 1 pedido.
 * O pedido vai como dado, depois das regras fixas. `key` é gerada pela tela a cada pedido: a mesma chave de novo não conta
 * de novo; com outro pedido, 409.
 */
export const ChangeContentPlanItemRequest = z.strictObject({
  content_hash: ResumoDoPlano,
  key: z.uuid(),
  text: z.string().trim().max(CONTENT_CHANGE_REQUEST_MAX).optional(),
  text_to: z.enum(CONTENT_CHANGE_TARGETS).optional(),
  media: z.string().trim().max(FOTO_EDICAO_PEDIDO_MAX).optional(),
});
export type ChangeContentPlanItemRequest = z.infer<typeof ChangeContentPlanItemRequest>;

/** "Ficar com esta" do pedido de alteração do texto ou da ideia (PC21, parte 1): `new`, a versão nova; `previous`, a anterior. */
export const ChooseContentPlanItemChangeRequest = z.strictObject({
  content_hash: ResumoDoPlano,
  keep: z.enum(['new', 'previous']),
});
export type ChooseContentPlanItemChangeRequest = z.infer<typeof ChooseContentPlanItemChangeRequest>;

/**
 * "Pedir alteração do dia" (PC21, parte 2; §19.7; D-PC-94): um pedido só (`request`, até 300 letras) para os posts de um dia
 * (`day`), e o que refazer (`parts`). `idea` vai ao Estrategista (uma ideia nova em cada post, no mesmo dia, hora e formato,
 * sem repetir a ideia nem a foto dos outros posts do dia; só no calendário proposto) e traz o texto e a mídia dela: vai
 * sozinha. Sem ela, `text` vai ao Social media (o texto de cada post de peça pronta) e `media` ao Criativo (a foto de cada
 * post em "Ajustes com IA"; com ela, o pedido tem até 200 letras e passa pela régua da foto). Cada post refeito conta 1
 * pedido nos limites de hoje (5 por item e 40 por plano), e cada um ganha a versão nova ao lado da anterior. `key` é gerada
 * pela tela a cada pedido: a mesma chave de novo não conta de novo; com outro pedido, 409.
 */
export const ChangeContentPlanDayRequest = z.strictObject({
  content_hash: ResumoDoPlano,
  key: z.uuid(),
  day: Dia,
  request: z.string().trim().max(CONTENT_CHANGE_REQUEST_MAX),
  parts: z.strictObject({ idea: z.boolean(), text: z.boolean(), media: z.boolean() }),
});
export type ChangeContentPlanDayRequest = z.infer<typeof ChangeContentPlanDayRequest>;

export const ChangeContentPlanDayResponse = z.strictObject({
  /** Se o pedido mudou alguma coisa (a repetição com a mesma chave não muda nada a mais). */
  changed: z.boolean(),
  /** Os posts refeitos, na ordem da hora, e quem refaz cada um. */
  items: z.array(z.strictObject({ item_id: z.uuid(), to: z.array(z.enum(CONTENT_DAY_CHANGE_TARGETS)).min(1).max(2) })).max(40),
  /** Os posts do dia que ficaram de fora, com o motivo. */
  left_out: z.array(z.strictObject({ item_id: z.uuid(), reason: z.enum(CONTENT_DAY_LEFT_OUT) })).max(40),
  /** Quantos posts agendados perderam a aprovação (o pedido do texto: o post sai da agenda e volta para "Aprovar e agendar"). */
  unscheduled: z.int().min(0).max(40),
  detail: ContentPlanDetailResponse,
});
export type ChangeContentPlanDayResponse = z.infer<typeof ChangeContentPlanDayResponse>;

/**
 * "Ficar com as novas (N)" (PC21, parte 2; D-PC-94): todas as versões novas que chegaram nos posts de um dia (a do texto ou
 * da ideia e a da foto) ficam de uma vez, como o "Ficar com esta" de cada uma, com o `content_hash` do calendário que a
 * pessoa viu. A escolha post a post continua na gaveta.
 */
export const ChooseContentPlanDayChangesRequest = z.strictObject({
  content_hash: ResumoDoPlano,
  day: Dia,
});
export type ChooseContentPlanDayChangesRequest = z.infer<typeof ChooseContentPlanDayChangesRequest>;

export const ChooseContentPlanDayChangesResponse = z.strictObject({
  /** Quantos posts ficaram com a versão nova (o post com o texto novo e a foto nova conta um). */
  kept: z.int().min(0).max(40),
  /** Quantos posts agendados perderam a aprovação (a foto nova, como no "Editar"). */
  unscheduled: z.int().min(0).max(40),
  detail: ContentPlanDetailResponse,
});
export type ChooseContentPlanDayChangesResponse = z.infer<typeof ChooseContentPlanDayChangesResponse>;

export type ContentDayLeftOut = (typeof CONTENT_DAY_LEFT_OUT)[number];
export type ContentDayChangeTarget = (typeof CONTENT_DAY_CHANGE_TARGETS)[number];
export type PartesDoPedidoDoDia = ChangeContentPlanDayRequest['parts'];

/**
 * O que o pedido do dia lê de cada post (PC21, parte 2), já traduzido por cada lado (o servidor, das colunas do item; a
 * tela, do item e da peça): a decisão de quem entra é a mesma função nos dois (V74, `destinoNoPedidoDoDia`).
 */
export type PostDoPedidoDoDia = {
  /** O item tirado (recusado). */
  tirado: boolean;
  /** O post já está saindo ou saiu (o pedido de publicar executando ou executado). */
  saindo: boolean;
  /** A IA ainda cria a mídia do item (a criação do zero em curso). */
  criando: boolean;
  /** O item ainda não tem mídia (espera o material). */
  semMidia: boolean;
  /** Um pedido de alteração em aberto, uma troca pedida ou esperando a escolha, a IA na foto ou a versão nova da foto esperando. */
  alteracaoAberta: boolean;
  /** Quantos pedidos à IA o item já usou (o limite é 5). */
  pedidosUsados: number;
  /** O texto do post pode ser escrito de novo: a peça pronta e com texto, fora do Story. */
  textoRefazivel: boolean;
  /** A foto pode ir ao Criativo: o nível "Ajustes com IA", o formato com ajuste e a foto. */
  midiaRefazivel: boolean;
};

/**
 * Quem refaz o post no pedido do dia, ou por que ele fica de fora (na ordem de `CONTENT_DAY_LEFT_OUT`). A ideia vai sozinha
 * ao Estrategista (ela traz o texto e a mídia dela); sem ela, o texto vai ao Social media e a imagem ao Criativo, cada um
 * só onde vale. O post sem nenhuma das partes marcadas fica de fora (`nada_a_refazer`).
 */
export function destinoNoPedidoDoDia(p: PostDoPedidoDoDia, partes: PartesDoPedidoDoDia): { ok: true; to: ContentDayChangeTarget[] } | { ok: false; reason: ContentDayLeftOut } {
  if (p.tirado) return { ok: false, reason: 'recusado' };
  if (p.saindo) return { ok: false, reason: 'ja_saiu' };
  if (p.criando) return { ok: false, reason: 'ia_criando' };
  if (p.semMidia) return { ok: false, reason: 'espera_material' };
  if (p.alteracaoAberta) return { ok: false, reason: 'alteracao_aberta' };
  if (p.pedidosUsados >= CONTENT_MEDIA_REDO_LIMITS.item) return { ok: false, reason: 'limite_do_item' };
  if (partes.idea) return { ok: true, to: ['estrategista'] };
  const to: ContentDayChangeTarget[] = [];
  if (partes.text && p.textoRefazivel) to.push('social');
  if (partes.media && p.midiaRefazivel) to.push('criativo');
  return to.length ? { ok: true, to } : { ok: false, reason: 'nada_a_refazer' };
}

/** A recusa do pedido do dia antes de qualquer conferência do banco (422), com o campo dela; nula quando pode ir. */
export type RecusaDoPedidoDoDia = { code: string; path: 'request' | 'parts'; frase: string };

/**
 * A conferência do pedido do dia que não depende do banco, na ordem das recusas 422 do servidor (V74): o pedido vazio, nada
 * marcado, a ideia junto de outra parte (ela traz o texto e a mídia dela), o tamanho do pedido com a imagem marcada (200
 * letras, como o "Refazer esta mídia") e a régua da foto.
 */
export function conferirPedidoDoDia(pedido: string, partes: PartesDoPedidoDoDia): RecusaDoPedidoDoDia | null {
  const t = pedido.trim();
  if (!t) return { code: 'pedido-vazio', path: 'request', frase: `Escreva o que mudar no dia, em até ${CONTENT_CHANGE_REQUEST_MAX} letras.` };
  if (!partes.idea && !partes.text && !partes.media) return { code: 'sem-partes', path: 'parts', frase: 'Marque o que refazer: a ideia, o texto ou a imagem.' };
  if (partes.idea && (partes.text || partes.media)) return { code: 'ideia-sozinha', path: 'parts', frase: 'A ideia nova traz o texto e a mídia dela: marque só a ideia, ou o texto e a imagem.' };
  if (partes.media && t.length > FOTO_EDICAO_PEDIDO_MAX) return { code: 'pedido-longo-para-a-imagem', path: 'request', frase: `Com a imagem marcada, o pedido tem até ${FOTO_EDICAO_PEDIDO_MAX} letras: encurte ou desmarque a imagem.` };
  if (partes.media) {
    const daFoto = problemaDoPedidoDaFoto(t);
    if (daFoto) return { code: daFoto.code, path: 'request', frase: `${daFoto.frase} Ou desmarque a imagem.` };
  }
  return null;
}

/**
 * O post entra no "Ficar com as novas (N)" (PC21, parte 2): ao menos uma versão nova chegou (a do texto ou da ideia, ou a
 * da foto) e nenhuma outra dele ainda está chegando. A mesma régua na tela (o N) e no servidor (o que fica).
 */
export function prontoParaFicarComAsNovas(v: { textoNovo: boolean; textoChegando: boolean; fotoNova: boolean; fotoChegando: boolean }): boolean {
  return (v.textoNovo || v.fotoNova) && !v.textoChegando && !v.fotoChegando;
}

/**
 * "Criar a imagem com IA" / "Criar o vídeo com IA" (A7, W15d; P52): no item sem produto, pela chave da empresa no
 * provedor escolhido. A imagem com o tamanho (`size`); o vídeo com a duração (`seconds`, em 720p). O pedido da pessoa é
 * opcional (até 200 letras) e passa pela regra da mídia criada (`problemaDoPedidoDaCriacao`). `key` é gerada pela tela a
 * cada pedido: repetir com a mesma não cria de novo.
 */
export const CreateContentPlanItemMediaRequest = z
  .strictObject({
    content_hash: ResumoDoPlano,
    kind: z.enum(MEDIA_CREATE_KINDS),
    provider: z.enum(MEDIA_CREATE_PROVIDERS),
    size: z.enum(MEDIA_CREATE_SIZES).nullable(),
    seconds: SegundosDaCriacao.nullable(),
    prompt: z.string().trim().max(MEDIA_CREATE_PROMPT_MAX),
    key: z.uuid(),
    /**
     * Por onde criar (A7, W15g; P54, "Por onde criar"): `chave` (o padrão, a chave da empresa no `provider`) ou `graph` (a
     * franquia do DMS Graph, que cria no Google: o `provider` é `google`).
     */
    source: z.enum(MEDIA_CREATE_SOURCES).optional(),
  })
  .refine((b) => (b.kind === 'imagem' ? b.size !== null && b.seconds === null : b.seconds !== null && b.size === null), {
    message: 'a imagem leva o tamanho; o vídeo, a duração',
    path: ['kind'],
  })
  .refine((b) => b.source !== 'graph' || b.provider === MEDIA_CREATE_GRAPH_PROVIDER, { message: 'o DMS Graph cria no Google', path: ['provider'] });
export type CreateContentPlanItemMediaRequest = z.infer<typeof CreateContentPlanItemMediaRequest>;

/**
 * "Tirar o símbolo de IA" (`mark: false`) e "Pôr o símbolo de volta" (`mark: true`) na mídia criada do item (A7, W15g;
 * D-A7-137): troca só qual arquivo vai ao post (o original sem o símbolo ou a cópia com ele), sem criar de novo nem gastar.
 */
export const SetContentPlanItemMediaMarkRequest = z.strictObject({
  content_hash: ResumoDoPlano,
  mark: z.boolean(),
});
export type SetContentPlanItemMediaMarkRequest = z.infer<typeof SetContentPlanItemMediaMarkRequest>;

/** "Usar esta imagem" (`new`) ou deixar a mídia criada de lado (`previous`): a mesma edição do "Ficar com esta". */
export const ChooseCreatedContentPlanItemMediaRequest = z.strictObject({
  content_hash: ResumoDoPlano,
  keep: z.enum(['new', 'previous']),
});
export type ChooseCreatedContentPlanItemMediaRequest = z.infer<typeof ChooseCreatedContentPlanItemMediaRequest>;

// PC8, parte 1: medir e ajustar (seção 7.5; D-PC-27 e D-PC-28). Cada item publicado é medido pelo código, sem IA, em 48
// horas e em 7 dias (o Story antes de 24 horas), contra a conta no mesmo formato; toda segunda às 9h, no fuso da loja, o
// código propõe o ajuste do resto do plano, só nas semanas cujo lote ainda não abriu, aprovado com um clique. Nada
// publica nem gasta por aqui. Sob a função `plano_conteudo`.

const Numero = z.number().min(-1_000_000_000).max(1_000_000_000);

/** Uma medida de um item (D-PC-27). */
export const ContentPlanMeasure = z.strictObject({
  /** A janela: `24h` (o Story, lido antes de sumir), `48h` ou `7d`. */
  span: Slug,
  /** `esperando` (a leitura ainda não chegou) ou `feito`. */
  status: Slug,
  /** A marca da janela: a publicação + 48 horas, + 7 dias ou, no Story, + 20 horas. */
  due_at: Instante,
  /** A métrica do item: `alcance`, `envios`, `salvos`, `comentarios`, `seguidores` ou `pedidos`. */
  metric: Slug,
  /** O número da métrica: o alcance, os pedidos pelo link ou, nos envios, salvos e comentários, a taxa por mil alcançados. */
  value: Numero.nullable(),
  /** A base da conta no mesmo formato: a mediana do alcance e a média por mil alcançados do raio-x; o Story e os pedidos, pelas medidas anteriores da marca. */
  baseline: Numero.nullable(),
  /** De quantas publicações saiu a base (ou quantas havia, quando faltou: a base pede 5). */
  baseline_posts: z.number().int().min(0).max(100_000).nullable(),
  /** A diferença em % contra a base, com uma casa. */
  diff_pct: Numero.nullable(),
  /**
   * O selo: `acima` e `abaixo` (20% ou mais de diferença), `na_media`, `sem_media` (o número sem a base) ou `sem_numero`;
   * nulo enquanto espera.
   */
  result: Slug.nullable(),
  /**
   * O porquê do `sem_media` (`poucos_posts_no_formato`, `poucos_medidos`, `media_zero`, `sem_raio_x`) e do `sem_numero`
   * (`sem_dados`, `poucas_pessoas`, `sem_permissao`, `sem_conta`, `sem_leitura`, `sem_alcance`, `sem_link`,
   * `metrica_nao_lida`, `post_apagado`). `poucas_pessoas`: poucas pessoas viram o Story, e a Meta não mostra os números
   * (não é falta de permissão).
   */
  reason: Slug.nullable(),
  /** Os números lidos (contagens): o alcance, as vezes vistas, as curtidas, os comentários, os envios, os salvos e os pedidos pelo link. */
  numbers: z
    .strictObject({
      reach: z.number().int().min(0).nullable(),
      views: z.number().int().min(0).nullable(),
      likes: z.number().int().min(0).nullable(),
      comments: z.number().int().min(0).nullable(),
      shares: z.number().int().min(0).nullable(),
      saves: z.number().int().min(0).nullable(),
      orders: z.number().int().min(0).nullable(),
    })
    .nullable(),
  /** Quando foi feita a leitura dos números usada. */
  read_at: Instante.nullable(),
  measured_at: Instante.nullable(),
});
export type ContentPlanMeasure = z.infer<typeof ContentPlanMeasure>;

/** Um item no relatório da semana: o veredito, a frase com o número e a regra que o classificou, e as medidas. */
export const ContentPlanReportEntry = z.strictObject({
  item_id: z.uuid(),
  day: Dia,
  time: z.string().regex(/^[0-9]{2}:[0-9]{2}$/),
  format: Slug,
  pillar: Slug,
  metric: Slug,
  idea: z.string().max(600),
  post_id: z.uuid().nullable(),
  /** `acima`, `na_media`, `abaixo`, `sem_media`, `sem_numero` ou `esperando` (a medida da janela ainda não saiu). */
  verdict: Slug,
  /** A medida que deu o veredito: a de 7 dias, se feita; senão, a de 48 horas; no Story, a de antes de 24 horas. */
  verdict_span: Slug.nullable(),
  /** O número, a base e a régua do selo, em palavras (do código; nenhuma vem da IA). */
  explanation: z.string().max(500),
  measures: z.array(ContentPlanMeasure).max(3),
});
export type ContentPlanReportEntry = z.infer<typeof ContentPlanReportEntry>;

export const ContentPlanReportWeek = z.strictObject({
  start: Dia,
  end: Dia,
  /** Os itens aprovados da semana e quantos deles saíram no Instagram. */
  items: z.number().int().min(0).max(200),
  published: z.number().int().min(0).max(200),
  /** O que funcionou: acima da conta. */
  worked: z.array(ContentPlanReportEntry).max(200),
  /** Na média da conta. */
  average: z.array(ContentPlanReportEntry).max(200),
  /** O que não funcionou: abaixo da conta. */
  did_not_work: z.array(ContentPlanReportEntry).max(200),
  /** Sem selo: o número sem a base, ou sem o número (com o motivo). */
  without_seal: z.array(ContentPlanReportEntry).max(200),
  /** Medindo: saiu e a medida da janela ainda não saiu. */
  waiting: z.array(ContentPlanReportEntry).max(200),
});
export type ContentPlanReportWeek = z.infer<typeof ContentPlanReportWeek>;

/** O relatório de uma semana do plano (a segunda-feira dela) ou, sem `week`, de todas as semanas. */
export const ContentPlanReportQuery = z.strictObject({ week: Dia.optional() });
export type ContentPlanReportQuery = z.infer<typeof ContentPlanReportQuery>;

export const ContentPlanReportResponse = z.strictObject({
  plan_id: z.uuid(),
  plan_status: Slug,
  /** A régua do selo (D-PC-27): a diferença, em %, que faz "acima" e "abaixo". */
  threshold_pct: z.number().int().min(0).max(100),
  weeks: z.array(ContentPlanReportWeek).max(6),
  generated_at: z.string(),
});
export type ContentPlanReportResponse = z.infer<typeof ContentPlanReportResponse>;

const Hora = z.string().regex(/^[0-9]{2}:[0-9]{2}$/);
const FotoAProduzir = z.strictObject({ what: z.string().max(300), format: Slug, due: Dia });

/** Os campos de um item que a mudança toca (só os que mudam), antes ou depois. */
const CamposDoItem = z.strictObject({
  format: Slug.optional(),
  time: Hora.optional(),
  pillar: Slug.optional(),
  product_code: z.string().max(200).nullable().optional(),
  idea: z.string().max(600).optional(),
  cta: z.string().max(300).nullable().optional(),
  photo_id: z.uuid().nullable().optional(),
  photo_to_produce: FotoAProduzir.nullable().optional(),
  date_ref: z.string().max(200).nullable().optional(),
  why: z.string().max(600).optional(),
});

/** Uma mudança do ajuste: o item, a regra que a puxou, o antes e o depois e a frase com os números. */
export const ContentPlanAdjustmentChange = z.strictObject({
  item_id: z.uuid(),
  day: Dia,
  /** A regra do "o que mudar": `formato_abaixo`, `hora_que_rendeu` ou `tema_que_foi_bem`. */
  rule: Slug,
  /** `formato`, `hora` ou `tema`. */
  kind: Slug,
  before: CamposDoItem,
  after: CamposDoItem,
  reason: z.string().max(600),
  /** Depois da aprovação: `aplicada` ou `pulada`; nulo enquanto espera. */
  outcome: Slug.nullable(),
  /** Por que a mudança ficou de fora: `item_mudou`, `semana_abriu`, `regras` (não cabe mais nas regras R1 a R7) ou, com a função `criacao_ia` (PC13), `peca_aprovada`. */
  skipped_reason: Slug.nullable(),
});
export type ContentPlanAdjustmentChange = z.infer<typeof ContentPlanAdjustmentChange>;

export const ContentPlanAdjustment = z.strictObject({
  id: z.uuid(),
  plan_id: z.uuid(),
  /** A segunda-feira do ajuste, no fuso da loja (D-PC-28: toda segunda às 9h). */
  week_start: Dia,
  /** `proposto` (espera a decisão), `aprovado`, `recusado`, `expirado` (ninguém respondeu até a segunda seguinte) ou `sem_mudanca`. */
  status: Slug,
  /** As segundas-feiras das semanas que o ajuste pode mudar: as do plano cujo lote ainda não abriu. */
  weeks: z.array(Dia).max(6),
  changes: z.array(ContentPlanAdjustmentChange).max(60),
  /** Cada regra do "o que mudar", com quantas mudanças puxou e a nota (também o porquê de ainda não se aplicar). */
  rules: z.array(z.strictObject({ rule: Slug, changes: z.number().int().min(0).max(60), note: z.string().max(1000) })).max(10),
  /** Os números que decidiram as regras. */
  basis: z.strictObject({
    measured_items: z.number().int().min(0),
    formats: z
      .array(
        z.strictObject({
          format: Slug,
          weeks: z.array(z.strictObject({ start: Dia, items: z.number().int().min(0), diff_pct: Numero.nullable() })).max(4),
          below_3_weeks: z.boolean(),
        }),
      )
      .max(4),
    bands: z.array(z.strictObject({ band: Slug, items: z.number().int().min(0), diff_pct: Numero })).max(6),
    winner: z.strictObject({ item_id: z.uuid(), day: Dia, metric: Slug, value: Numero, baseline: Numero, diff_pct: Numero }).nullable(),
  }),
  mix_before: Mix,
  mix_after: Mix,
  /** O hash do ajuste: a aprovação manda de volta o que a pessoa viu. */
  content_hash: ResumoDoPlano,
  /** O hash do calendário aprovado recalculado depois da aprovação. */
  plan_hash_after: ResumoDoPlano.nullable(),
  /** Até quando vale: a segunda seguinte às 9h, no fuso da loja. */
  expires_at: Instante,
  decided_by: z.string().max(200).nullable(),
  decided_at: Instante.nullable(),
  created_at: Instante,
});
export type ContentPlanAdjustment = z.infer<typeof ContentPlanAdjustment>;

export const ContentPlanAdjustmentsResponse = z.strictObject({
  plan_id: z.uuid(),
  /** Os últimos ajustes do plano, do mais novo ao mais antigo, até 10. */
  adjustments: z.array(ContentPlanAdjustment).max(10),
  generated_at: z.string(),
});
export type ContentPlanAdjustmentsResponse = z.infer<typeof ContentPlanAdjustmentsResponse>;

/** Aprovar o ajuste com um clique (D-PC-28, como o calendário, D-PC-22): o hash do ajuste que a pessoa viu. */
export const ApproveContentPlanAdjustmentRequest = z.strictObject({ content_hash: ResumoDoPlano });
export type ApproveContentPlanAdjustmentRequest = z.infer<typeof ApproveContentPlanAdjustmentRequest>;
