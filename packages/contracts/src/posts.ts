import { z } from 'zod';
import { ChaveNoLugarDoCodigo } from './passkeys.js';

// Os posts da marca (A6, Z5; protótipo P19, aprovado pelo dono em 21/10/2026): a foto das Fotos, os canais (o Instagram
// e a Página do Facebook, ligados à marca em Contas conectadas), o texto de cada canal e a hora. O post vira um pedido em
// Aprovações, como os outros: só sai com a aprovação de uma pessoa, com o código do app (D-A6-3), na hora marcada, que o
// Liame segura (D-A6-8). A aprovação vale para o conjunto: mudar o texto, a foto ou os canais é um post novo (D-A6-7).

/**
 * Os canais onde o Liame publica nesta fase: o Instagram, a Página do Facebook e o Perfil da Empresa no Google (a loja do
 * Perfil ligada à marca, desde 07/12/2026; só o post com uma foto). O Threads fica de fora. Lista do pedido: na resposta o
 * canal é texto (V23).
 */
export const POST_CHANNELS = ['instagram', 'facebook', 'google'] as const;
export const PostChannel = z.enum(POST_CHANNELS);
export type PostChannel = z.infer<typeof PostChannel>;

/**
 * Os canais do pacote pronto (A6, Z8; D-A6-12 e D-A6-25; P22): o Liame monta o texto, a foto e a hora, e quem publica é a
 * pessoa. Cada rede vira um pacote à parte, sem pedido em Aprovações.
 */
export const PACKAGE_CHANNELS = ['tiktok', 'youtube'] as const;
export const PackageChannel = z.enum(PACKAGE_CHANNELS);
export type PackageChannel = z.infer<typeof PackageChannel>;

/**
 * O limite do texto de cada canal: a legenda do Instagram até 2.200 caracteres; a Página, o do Liame; o Perfil no Google,
 * 1.500 (a referência do `summary` não escreve o limite [NC]: o Liame fica no da tela do Google); o TikTok, 2.200 (o que
 * vale em toda conta: a Central do TikTok não publica o número, e há contas com 4.000 [NC]); o YouTube, os 5.000 da
 * descrição (Central do YouTube, lida em 29/10/2026).
 */
export const POST_TEXT_LIMITS = { instagram: 2200, facebook: 10000, google: 1500, tiktok: 2200, youtube: 5000 } as const;

/**
 * A foto do post no Perfil no Google (a referência do `MediaItem`, lida em 07/12/2026): pelo menos 250 px no lado menor e
 * 10.240 bytes. Fora disso, 422 `foto-pequena-para-o-google`.
 */
export const GOOGLE_POST_PHOTO_LIMITS = { minShortEdgePx: 250, minBytes: 10_240 } as const;

/**
 * O formato (A6, Z13; P41; D-A6-126): `post` (o de sempre) ou `story` (o Story do Instagram e da Página, sem texto, 24
 * horas no ar). A lista pode crescer.
 */
export const POST_FORMATS = ['post', 'story'] as const;
export const PostFormat = z.enum(POST_FORMATS);
export type PostFormat = z.infer<typeof PostFormat>;

/**
 * O Story com o texto na imagem (PC19; D-PC-95): a foto com a altura de pelo menos 1,6 vez a largura cobre a tela; a outra
 * fica inteira sobre o fundo da marca, acima da faixa. A mesma conta na montagem (o servidor) e na prévia (a tela), para a
 * prévia não mostrar inteira a foto que sai cortada (ERR-322). O Story sem texto vai cru ao Instagram, com a regra dele.
 */
export const STORY_COM_TEXTO_EM_PE = 1.6;

/**
 * O carrossel no trilho (PC7, parte 1; base §2.2, reconferida em 28/11/2026): de 2 a 10 fotos. O Instagram aceita até 20
 * itens; a Página não escreve o limite, e 10 é o que se sabe que passa nos dois canais.
 */
export const CAROUSEL_LIMITS = { min: 2, max: 10 } as const;

/**
 * A proporção do carrossel no Instagram: todos os itens no recorte da primeira foto ("Carousel images are all cropped
 * based on the first image in the carousel"): em pé, `4:5`; quadrada ou deitada, `1:1`. A lista pode crescer.
 */
export const CAROUSEL_ASPECTS = ['1:1', '4:5'] as const;

/** Uma foto do carrossel: uma pronta das Fotos da marca e a posição do recorte do Instagram (na proporção do carrossel). */
export const CreatePostItem = z.strictObject({
  photo_id: z.uuid(),
  /**
   * De 0 a 100 ao longo do lado que sobra na proporção do carrossel (0 = o começo, 50 = o centro). Só vale com o Instagram
   * no post e a foto fora da proporção; ausente, o recorte é no centro.
   */
  crop_pos: z.int().min(0).max(100).optional(),
});
export type CreatePostItem = z.infer<typeof CreatePostItem>;

export const CreatePostRequest = z.strictObject({
  brand_id: z.uuid(),
  /**
   * `post` (o padrão) ou `story` (A6, Z13; P41; D-A6-126 a D-A6-128), com a função `stories` ligada: a foto ou o vídeo
   * inteiros, no Instagram e na Página, sem texto em nenhum canal (422 `story-sem-texto`), sem o pacote (422
   * `story-sem-pacote`), sem recorte nem capa; dentro dos limites da Meta para o Story (no Instagram, a foto até 8 MB e o
   * vídeo até 60 s e 100 MB; na Página, a foto até 10 MB; 422 `story-fora-do-limite`). Sem a função, 409
   * `funcao-desligada`.
   */
  format: PostFormat.optional(),
  /**
   * Uma foto pronta das Fotos da marca (D-A6-6: só a foto de verdade, como ela é) ou, com a função `videos` ligada, um vídeo
   * pronto das Fotos e vídeos (A6, Z10; D-A6-69): ele sai como Reels no Instagram e, na Página, como Reels (em pé) ou
   * vídeo comum (deitado). O post com vídeo vai só aos canais em que o Liame publica, sem o recorte. Obrigatório fora do
   * carrossel; no carrossel, as fotos vão em `items` (422 `foto-ou-carrossel` com os dois, ou com nenhum).
   */
  photo_id: z.uuid().optional(),
  /**
   * O carrossel (PC7, parte 1), com a função `plano_conteudo` ligada (sem ela, 409 `funcao-desligada`): de 2 a 10 fotos
   * prontas das Fotos da marca, na ordem, sem repetir (422 `foto-repetida`; a de fora da marca ou que não está pronta,
   * `foto-fora-da-marca`; o vídeo, `carrossel-so-de-fotos`, com o campo `items.<n>.photo_id`). Só no Instagram e na
   * Página, como post: sem Story (422 `carrossel-sem-story`), sem o pacote (422 `carrossel-sem-pacote`), sem capa (422
   * `capa-so-no-video`) e sem o `crop_pos` do post (422 `recorte-por-foto`: o recorte é de cada foto). No Instagram, todas
   * vão recortadas na proporção da primeira (em pé, 4:5; quadrada ou deitada, 1:1); na Página, as fotos vão inteiras. Um
   * carrossel é uma publicação na cota da Meta.
   */
  items: z
    .array(CreatePostItem)
    .min(CAROUSEL_LIMITS.min, { error: 'O carrossel leva de 2 a 10 fotos' })
    .max(CAROUSEL_LIMITS.max, { error: 'O carrossel leva de 2 a 10 fotos' })
    .optional(),
  /**
   * Só no post com vídeo (D-A6-70): uma foto pronta das Fotos da marca como a capa do Reels, em JPEG até 8 MB. Ausente, a
   * capa é a do próprio vídeo (o quadro guardado com ele) ou, sem ela, o quadro do meio. A capa fica presa na hora do
   * pedido: se ela mudar depois, o post não sai. A capa é a do Reels: só com o pacote (o TikTok e o YouTube), 422
   * `capa-so-no-reels`.
   */
  cover_photo_id: z.uuid().optional(),
  /**
   * Só no post com vídeo, no lugar de `cover_photo_id` (D-A6-70; A6, Z10, parte 4a): um quadro do próprio vídeo como a
   * capa, pelo tempo dele em milissegundos (dentro da duração). O Instagram usa o quadro desse tempo; ausente, vale a
   * capa guardada com o vídeo. Só com o pacote, 422 `capa-so-no-reels`.
   */
  cover_offset_ms: z.int().min(0).max(900_000).optional(),
  /** A hora marcada, com o fuso. Entre 8h e 22h no fuso da empresa, depois de agora e até 60 dias. */
  publish_at: z.iso.datetime({ offset: true }),
  /**
   * A posição do recorte do Instagram (D-A6-21), de 0 a 100 ao longo do lado comprido da foto (0 = o começo, 50 = o
   * centro). Só quando o Instagram está entre os canais e a foto é mais alta que 4:5 ou mais larga que 1,91:1; ausente,
   * o recorte é no centro.
   */
  crop_pos: z.int().min(0).max(100).optional(),
  /**
   * De um a cinco canais, cada um com o texto dele (sem repetir o canal). Os do Liame (o Instagram, a Página e o Perfil no
   * Google) viram o post com o pedido em Aprovações; os do pacote (o TikTok e o YouTube) viram um pacote para cada rede,
   * pronto na Agenda, sem pedido (D-A6-25). O Perfil no Google (`google`): com a função `perfil_google` ligada (sem ela,
   * 409 `funcao-desligada`) e a loja do Perfil ligada à marca (sem ela, 422 `canal-nao-conectado`); só o post com uma foto
   * (o Story, o vídeo e o carrossel, 422 `perfil-so-com-uma-foto`), de pelo menos 250 px no lado menor e 10.240 bytes (422
   * `foto-pequena-para-o-google`), e o texto até 1.500 caracteres; o link do post vai no botão "Pedir online", e não no
   * texto.
   */
  channels: z
    // O texto: obrigatório no post (422 `texto-vazio`); no Story, nenhum (A6, Z13).
    .array(z.strictObject({ channel: z.enum([...POST_CHANNELS, ...PACKAGE_CHANNELS]), text: z.string().trim().max(10000).optional() }))
    .min(1)
    .max(POST_CHANNELS.length + PACKAGE_CHANNELS.length),
});
export type CreatePostRequest = z.infer<typeof CreatePostRequest>;

/**
 * Mudar a hora de um post aprovado que ainda espera a hora (A6, Z5d; P19; D-A6-23 e D-A6-55): a hora nova (entre 8h e 22h
 * no fuso da empresa, depois de agora e até 60 dias) e a confirmação de quem aprova de novo (a chave de acesso ou o código do app).
 */
export const ReschedulePostRequest = z.strictObject({
  publish_at: z.iso.datetime({ offset: true }),
  code: z.string().regex(/^\d{6}$/, { error: 'Digite os 6 números do app' }).optional(),
  passkey: ChaveNoLugarDoCodigo,
});
export type ReschedulePostRequest = z.infer<typeof ReschedulePostRequest>;

/**
 * Apagar das redes o post que o Liame publicou (A6, Z5d, parte 6; P19; D-A6-57): a chave de acesso ou o código do app de quem aprova. Sai de
 * cada canal em que o post está no ar.
 */
export const UnpublishPostRequest = z.strictObject({
  code: z.string().regex(/^\d{6}$/, { error: 'Digite os 6 números do app' }).optional(),
  passkey: ChaveNoLugarDoCodigo,
});
export type UnpublishPostRequest = z.infer<typeof UnpublishPostRequest>;

/**
 * O pedido de apagar das redes mais novo do post (A6, Z5d, parte 6; D-A6-57). `status`: `apagando` (aprovado, executa
 * agora), `apagado` (saiu de todos os canais em que estava no ar), `em_parte` (saiu de um e continua no outro) ou
 * `nao_apagou` (continua no ar); a lista pode crescer. `reason`: por que não saiu de algum canal, em palavras do Liame.
 */
export const PostRemoval = z.strictObject({
  action_id: z.uuid(),
  status: z.string().regex(/^[a-z_]{2,30}$/),
  reason: z.string().nullable(),
  /** Quem pediu (e aprovou, com o código do app); nulo quando a pessoa saiu da empresa. */
  requested_by_name: z.string().nullable(),
  requested_at: z.iso.datetime(),
});
export type PostRemoval = z.infer<typeof PostRemoval>;

const numero = z.int().min(0).nullable();
/** Os números de um post num canal (A6, Z7, parte c). */
export const PostMetrics = z.strictObject({
  views: numero,
  reach: numero,
  likes: numero,
  comments: numero,
  shares: numero,
  saves: numero,
  clicks: numero,
  reactions: numero,
});
export type PostMetrics = z.infer<typeof PostMetrics>;

export const PostChannelResponse = z.strictObject({
  /**
   * `instagram`, `facebook` ou `google` (o Perfil no Google; o post de lá sai com o botão "Pedir online" e o link do post
   * nele); no pacote, `tiktok` ou `youtube`. A lista pode crescer (o Threads).
   */
  channel: z.string().regex(/^[a-z_]{2,30}$/),
  /** A conta ligada do canal e o nome dela; nulos quando ela foi desligada da marca depois. */
  account_id: z.uuid().nullable(),
  account_name: z.string().nullable(),
  text: z.string(),
  /**
   * `aguardando` (o pedido espera a aprovação ou a hora), `publicando`, `publicado`, `falhou`, `cancelado` ou `apagado`;
   * no pacote, `pronto` (espera a pessoa publicar), `publicado` (a pessoa marcou) ou `cancelado` (tirado da Agenda). A
   * lista pode crescer.
   */
  status: z.string().regex(/^[a-z_]{2,30}$/),
  /** O endereço do post publicado na rede. */
  permalink: z.string().nullable(),
  /** Por que não saiu neste canal, em palavras do Liame. */
  error: z.string().nullable(),
  published_at: z.iso.datetime().nullable(),
  /** Quando o post saiu do ar neste canal, apagado pelo Liame (A6, Z5d, parte 6). */
  removed_at: z.iso.datetime().nullable(),
  /**
   * Os números do post neste canal, lidos da rede como apoio (A6, Z7, parte c; o resultado do post é o pedido pelo link
   * dele): as vezes em que foi visto, as pessoas que viram (estimado pela rede), as curtidas, os comentários, os
   * compartilhamentos, os salvos, os cliques e as reações. Nulo o que a rede não dá; o objeto inteiro, nulo antes da
   * primeira leitura.
   */
  metrics: PostMetrics.nullable(),
  /**
   * A situação da leitura: `lido`, `sem_dados` (a rede ainda não tem o número, ou não tem para este post: a Página com
   * menos de 100 curtidas), `poucas_pessoas` (a última leitura do Instagram voltou "Not enough viewers": poucas pessoas
   * viram o Story, e a Meta não mostra os números; não é falta de permissão), `sem_permissao` (a autorização não permite
   * ler os números) ou `sem_conta` (a conta saiu da marca ou a autorização venceu); nulo antes da primeira leitura. A
   * lista pode crescer.
   */
  metrics_status: z.string().regex(/^[a-z_]{2,30}$/).nullable(),
  metrics_read_at: z.iso.datetime().nullable(),
  /**
   * Até quando dá para "Tentar de novo" neste canal (A6, Z5d; P19; D-A6-54: `POST /v1/posts/{id}/retry`): o post saiu no
   * outro canal e não neste, por um motivo que pode passar (a conta, a permissão, a rede fora do ar, uma trava), e faz
   * menos de 24 horas que ele saiu no outro. Nulo: não dá (o canal saiu ou ainda vai sair, o post não saiu em nenhum, o
   * prazo passou, ou o motivo pede um post novo: a foto recusada, o arquivo que sumiu, a foto grande demais para a Página,
   * a tentativa que não deu para conferir).
   */
  retry_until: z.iso.datetime().nullable(),
});
export type PostChannelResponse = z.infer<typeof PostChannelResponse>;

/** Uma foto do carrossel na resposta (PC7, parte 1). */
export const PostItemResponse = z.strictObject({
  /** A ordem no carrossel, de 1 a 10: a primeira decide a proporção. */
  position: z.int().min(1).max(10),
  /** A foto das Fotos; nula quando ela foi apagada depois (o post não sai). */
  photo_id: z.uuid().nullable(),
  /** A posição do recorte do Instagram na proporção do carrossel (0 a 100); nula quando a foto já está nela, ou sem o Instagram. */
  crop_pos: z.int().min(0).max(100).nullable(),
});
export type PostItemResponse = z.infer<typeof PostItemResponse>;

export const PostResponse = z.strictObject({
  id: z.uuid(),
  brand_id: z.uuid(),
  /**
   * `post` (o Liame publica, depois do pedido aprovado) ou `pacote` (o pacote pronto de uma rede, que a pessoa publica;
   * A6, Z8). A lista pode crescer.
   */
  kind: z.string().regex(/^[a-z_]{2,30}$/),
  /**
   * A foto das Fotos, ou o vídeo (`media`); nula quando ela foi apagada depois (o post não sai). No carrossel, a primeira
   * foto (a capa na Agenda); as fotos todas vêm em `items`.
   */
  photo_id: z.uuid().nullable(),
  /**
   * `video` no post com vídeo (A6, Z10) e `carrossel` no carrossel (PC7); ausente no post de foto (como antes da Z10). A
   * lista pode crescer.
   */
  media: z.string().regex(/^[a-z_]{2,30}$/).optional(),
  /**
   * No carrossel (PC7, parte 1), a proporção de todas as fotos no Instagram: `1:1` ou `4:5` (a da primeira); ausente fora
   * dele. A lista pode crescer.
   */
  carousel_aspect: z.string().regex(/^\d{1,2}:\d{1,2}$/).optional(),
  /** No carrossel (PC7, parte 1), as fotos na ordem, cada uma com o recorte do Instagram; ausente fora dele. */
  items: z.array(PostItemResponse).optional(),
  /** `story` no Story (A6, Z13): sem texto, 24 horas no ar; ausente no post (como antes da Z13). A lista pode crescer. */
  format: z.string().regex(/^[a-z_]{2,30}$/).optional(),
  /** No post com vídeo, a foto das Fotos escolhida como capa (D-A6-70); nula com a capa do próprio vídeo; ausente na foto. */
  cover_photo_id: z.uuid().nullable().optional(),
  /** No post com vídeo, o tempo do quadro escolhido como capa (A6, Z10, parte 4a); nulo com a capa guardada ou uma foto; ausente na foto. */
  cover_offset_ms: z.int().min(0).nullable().optional(),
  crop_pos: z.int().min(0).max(100).nullable(),
  publish_at: z.iso.datetime(),
  /**
   * O pedido do post no trilho: o de publicar, que passou por Aprovações, ou, depois de um "Tentar de novo" (A6, Z5d), o
   * da nova tentativa, que é o mais novo e diz a situação. Nulo no pacote.
   */
  action_id: z.uuid().nullable(),
  /**
   * A situação do post: `esperando_aprovacao`, `agendado` (aprovado, espera a hora), `publicando`, `publicado`,
   * `em_parte` (saiu num canal e não no outro), `nao_saiu`, `cancelado`, `recusado`, `expirado` (ninguém aprovou no
   * prazo) ou `apagado` (apagado das redes em todos os canais em que saiu; o que continua no ar num canal é `publicado`);
   * a do pacote: `pacote_pronto` (a pessoa publica), `pacote_publicado` (ela marcou "Publiquei") ou `cancelado` (tirado da
   * Agenda). A lista pode crescer.
   */
  status: z.string().regex(/^[a-z_]{2,30}$/),
  created_at: z.iso.datetime(),
  channels: z.array(PostChannelResponse),
  /** O pedido de apagar das redes mais novo (A6, Z5d, parte 6); nulo sem pedido, e no pacote. */
  removal: PostRemoval.nullable(),
  /**
   * O link do post (A6, Z7; D-A6-16 e D-A6-46): o cardápio da loja com o código só deste post. No post com a Página, ele
   * já está no fim do texto dela (D-A6-47); no Perfil no Google, é o do botão "Pedir online" (o mesmo link); no pacote, é
   * o link da bio. Nulo quando o post nasceu sem link (sem a Página nem o Perfil no Google, ou a marca sem uma loja só
   * com o cardápio ligado): no Perfil no Google, o post sai sem o botão.
   */
  link: z.string().nullable(),
  /**
   * O que o post trouxe pelo link dele, desde que saiu (A6, Z7, parte b; P33, D-A6-53; a mesma conta de Resultados, P32):
   * os pedidos confirmados no caixa sem prova de anúncio e o valor deles, e os que também têm prova de anúncio e ficam com
   * o anúncio (D-A6-48). Nulo quando o post não tem link. Opcional: a resposta de antes de 01/11/2026 não traz.
   */
  link_orders: z
    .strictObject({
      orders: z.int().min(0),
      revenue_micros: z.string().regex(/^-?\d+$/),
      with_ad_orders: z.int().min(0),
    })
    .nullable()
    .optional(),
  /**
   * A mídia que a IA mexeu (PC15, parte 1; L3 e D-PC-77 do `plano-conteudo.md` §18): `ajustada` quando a foto do post, a do
   * Story, a capa do Reels, uma foto do carrossel ou uma das fotos do vídeo montado é uma foto editada pelo DMS Graph. O
   * post com ela sai marcado como IA no Instagram (`is_ai_generated`; no carrossel, só no contêiner). Ausente sem mídia de
   * IA (como antes). A lista pode crescer (`criada`, a imagem criada pela IA).
   */
  ai_media: z.string().regex(/^[a-z_]{2,30}$/).optional(),
  /**
   * O texto escrito na imagem do Story de foto (PC19; D-PC-95 do `plano-conteudo.md` §19.8): a pergunta ou a chamada, numa
   * faixa com as cores da marca, desenhada pelo Liame na hora de publicar. Ausente sem texto (como antes da PC19), no
   * Story de vídeo e fora do Story.
   */
  story_text: z.string().min(1).max(80).optional(),
  /** As cores da faixa do texto do Story (o fundo, a faixa e a letra), como `#rrggbb`; ausente sem `story_text`. */
  story_colors: z
    .strictObject({
      fundo: z.string().regex(/^#[0-9a-f]{6}$/),
      faixa: z.string().regex(/^#[0-9a-f]{6}$/),
      faixa_tinta: z.string().regex(/^#[0-9a-f]{6}$/),
    })
    .optional(),
});
export type PostResponse = z.infer<typeof PostResponse>;

/** Os posts da marca num período (a Agenda): de `from` a `to`, os dois dias inclusive, até 62 dias. */
export const PostListQuery = z.strictObject({ brand_id: z.uuid(), from: z.iso.date(), to: z.iso.date() });
export type PostListQuery = z.infer<typeof PostListQuery>;

/**
 * As contas conectadas à marca num canal (a Página, o Instagram, a loja do Perfil no Google), para o novo post escolher e a
 * Agenda dizer o que falta.
 */
export const PostChannelAccounts = z.strictObject({
  /**
   * `instagram`, `facebook` ou `google` (a loja do Perfil no Google: só vem com a função `perfil_google` ligada e a loja
   * ligada à marca; sem ela, o canal não aparece). A lista pode crescer (V23).
   */
  channel: z.string().regex(/^[a-z_]{2,30}$/),
  /** As contas conectadas (ligadas e sem a recusa da plataforma); o post pede uma só por canal (D-A6-36). */
  accounts: z.array(z.strictObject({ id: z.uuid(), name: z.string() })),
});
export type PostChannelAccounts = z.infer<typeof PostChannelAccounts>;

export const PostListResponse = z.strictObject({
  /** A função dos posts (`social_write`) ligada para a empresa; desligada, a lista vem vazia. */
  enabled: z.boolean(),
  /** O fuso da empresa: os dias da Agenda e a janela das 8h às 22h são nele. */
  timezone: z.string().min(1).max(64),
  /** As contas conectadas à marca em cada canal do post; vazio com a função desligada. */
  channels: z.array(PostChannelAccounts),
  items: z.array(PostResponse),
  /**
   * Se o post novo da marca ganha o link do post (D-A6-46): `ok`, ou o porquê de não ganhar, em `reason`:
   * `sem_cardapio` (nenhuma loja da marca com o cardápio do Regem ligado), `varias_lojas` (mais de uma; a escolha da
   * loja ainda não existe) ou `outra_plataforma` (a loja diz, em Links e cupons, que recebe os pedidos online por outra
   * plataforma). A lista pode crescer.
   */
  post_link: z.strictObject({ ok: z.boolean(), reason: z.string().regex(/^[a-z_]{2,30}$/).nullable() }),
  /**
   * A pauta da semana nos dias do período (A6, Z5d, parte 5; D-A6-20 e D-A6-56): o item de cada dia, do plano de pauta do
   * Estrategista aprovado mais novo que cobre o dia (`plan_id`). Só para quem vê os planos (`planos.ver`); vazia sem
   * eles e com a função desligada.
   */
  pauta: z.array(z.strictObject({ day: z.iso.date(), item: z.string(), plan_id: z.uuid() })),
  /**
   * As datas do calendário comercial do Liame no período (D-A6-20): feriados nacionais e datas do varejo, as mesmas que o
   * Estrategista usa. `kind`: `feriado_nacional` ou `varejo` (a lista pode crescer). Vazia com a função desligada.
   */
  dates: z.array(z.strictObject({ day: z.iso.date(), name: z.string(), kind: z.string().regex(/^[a-z_]{2,30}$/) })),
  /** A função `stories` ligada para a empresa (A6, Z13): o novo post oferece o formato Story. Ausente: desligada. */
  stories_enabled: z.boolean().optional(),
});
export type PostListResponse = z.infer<typeof PostListResponse>;

/**
 * A foto do pacote pronto para baixar (A6, Z8; P22, o passo "Baixe a foto"): a cópia que o Liame guarda, em JPEG, sem os
 * dados do celular. No pacote com vídeo (A6, Z10, parte 4c), o vídeo como a loja gravou (MP4 ou MOV). O endereço vale
 * poucos minutos e baixa como arquivo (D-A6-43).
 */
export const PostPhotoResponse = z.strictObject({
  url: z.string().min(1),
  /** O nome do arquivo: `liame-<rede>-<dia>.jpg` (no vídeo, `.mp4` ou `.mov`), o dia da hora marcada no fuso da empresa. */
  filename: z.string().regex(/^[a-z0-9-]{1,80}\.(jpg|mp4|mov)$/),
  expires_at: z.iso.datetime(),
});
export type PostPhotoResponse = z.infer<typeof PostPhotoResponse>;
