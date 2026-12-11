import { z } from 'zod';
import { BrandPhotoEdited } from './dms-graph.js';

// Fotos dos produtos (A6, Z4; ADR-021; protótipo P20, aprovado em 21/10/2026). As fotos de verdade que a empresa envia
// para os posts. O Liame guarda uma cópia em JPEG, com o lado maior em até 2.048 px e sem os dados do celular (como a
// localização), e uma miniatura para a grade. O nome do arquivo não é guardado. A foto se vê por um endereço assinado,
// que vale poucos minutos (`urls_expire_at`). Listas que crescem vão como texto na resposta (V23).

const Slug = z.string().regex(/^[a-z0-9_]+$/).max(60);

/** Os limites da foto (ADR-021, item 3; aprovados pelo dono em 21/10/2026). A tela e o servidor usam os mesmos. */
export const BRAND_PHOTO_LIMITS = {
  /** O arquivo enviado: até 10 MB. */
  maxBytes: 10 * 1024 * 1024,
  /** O lado menor do arquivo enviado: 600 px ou mais. */
  minShortSide: 600,
  /** O lado maior do arquivo enviado: até 10.000 px. */
  maxLongSide: 10_000,
  /** O lado maior da cópia guardada. */
  storedLongSide: 2048,
  /** A largura com que o Instagram mostra a foto: abaixo dela, o aviso de nitidez. */
  instagramWidth: 1080,
  /** Quantas fotos a tela envia de uma vez (cada uma num pedido). */
  perBatch: 20,
  /** O que aparece na foto: até 120 letras. */
  descriptionMax: 120,
} as const;

/**
 * Os limites do vídeo das Fotos (A6 · Z10; D-A6-68, aprovada pelo dono em 04/11/2026): MP4 ou MOV, de 3 a 90 segundos
 * (os 90 s são o máximo do Reels da Página: um arquivo só serve para os dois Reels, o TikTok e o YouTube Shorts), até
 * 300 MB. O 4K do celular entra (até 4.096 px no lado maior): para o Instagram, o servidor faz uma cópia reduzida aos
 * 1.920 px do Reels (parte 3b; D-A6-149). Nos outros lugares, o vídeo vai como a loja gravou: em H.264 ou HEVC, com o
 * áudio em AAC.
 */
export const BRAND_VIDEO_LIMITS = {
  maxBytes: 300 * 1024 * 1024,
  minDurationMs: 3_000,
  maxDurationMs: 90_000,
  /** O lado maior que entra em Fotos (o 4K do celular). */
  maxLongSide: 4096,
  /** O lado maior do Reels: o vídeo maior que isso vai reduzido, na mesma proporção (D-A6-68). */
  reelsLongSide: 1920,
  /** Quanto vale o endereço de envio direto (o bucket recusa assinatura com mais de 10 minutos). */
  uploadSeconds: 600,
} as const;

/**
 * O vídeo no post (A6, Z10; as especificações da Meta, conferidas em 06/11/2026): o Reels do Instagram aceita o arquivo
 * com até 1.920 px de largura e até 25 Mbps (o maior leva a cópia reduzida: `instagram_version`); o Reels da Página, em
 * pé a partir de 540 × 960 (deitado, ou menor, sai como vídeo comum). As mesmas contas no servidor e na tela (V74).
 */
export const REELS_LIMITS = { instagramMaxWidth: 1920, instagramMaxBitrate: 25_000_000, pageMinWidth: 540, pageMinHeight: 960 } as const;

/** A taxa média do arquivo, em bits por segundo (o som junto); sem a duração, infinita. */
export function reelsBitrate(bytes: number, durationMs: number): number {
  if (!(durationMs > 0)) return Number.POSITIVE_INFINITY;
  return (bytes * 8) / (durationMs / 1000);
}

/** O vídeo vai ao Reels do Instagram como está (a largura gravada e a taxa no limite)? */
export function fitsInstagramReels(width: number, bytes: number, durationMs: number): boolean {
  return width > 0 && width <= REELS_LIMITS.instagramMaxWidth && reelsBitrate(bytes, durationMs) <= REELS_LIMITS.instagramMaxBitrate;
}

/**
 * O vídeo no Instagram (A6, Z10, parte 3b; D-A6-149): `como_esta` (cabe no Reels e no Story como a loja gravou);
 * `preparando` (não cabe, e o servidor está fazendo a cópia reduzida: alguns minutos); `reduzida` (a cópia está pronta:
 * o Instagram leva ela); `nao_deu` (a cópia não saiu: o vídeo vai só na Página, como antes).
 */
export const INSTAGRAM_VIDEO_VERSIONS = ['como_esta', 'preparando', 'reduzida', 'nao_deu'] as const;
export type InstagramVideoVersion = (typeof INSTAGRAM_VIDEO_VERSIONS)[number];

/** O vídeo pode ir ao Instagram agora: como está, ou pela cópia reduzida já pronta. */
export function instagramVideoReady(version: InstagramVideoVersion): boolean {
  return version === 'como_esta' || version === 'reduzida';
}

/** Como o vídeo sai na Página: `reels` (em pé, a partir de 540 × 960) ou `video` (o vídeo comum: deitado ou menor). */
export function pageVideoFormat(width: number, height: number): 'reels' | 'video' {
  if (width > height) return 'video';
  return width >= REELS_LIMITS.pageMinWidth && height >= REELS_LIMITS.pageMinHeight ? 'reels' : 'video';
}

/** Os formatos do vídeo: o tipo que o navegador manda no envio (e que vai na assinatura). */
export const BrandVideoMediaType = z.enum(['video/mp4', 'video/quicktime']);

/** Pedir o envio de um vídeo (com a função `videos` ligada): o servidor guarda o pedido e devolve o endereço de envio. */
export const CreateBrandVideoRequest = z.strictObject({
  brand_id: z.uuid(),
  media_type: BrandVideoMediaType,
  /**
   * O tamanho exato do arquivo, em bytes (até 300 MB): entra na assinatura do endereço de envio, e o armazenamento
   * recusa o arquivo de outro tamanho. Conferido de novo quando o envio termina.
   */
  bytes: z.int().min(1).max(BRAND_VIDEO_LIMITS.maxBytes),
});
export type CreateBrandVideoRequest = z.infer<typeof CreateBrandVideoRequest>;

/**
 * O endereço de envio direto: o navegador manda o arquivo (com exatamente os `bytes` do pedido) com `PUT` e o cabeçalho
 * `content-type` como está aqui, até `expires_at`; depois, pede a conferência (`POST /v1/brand-photos/{id}/video`).
 */
export const BrandVideoUploadResponse = z.strictObject({
  id: z.uuid(),
  upload: z.strictObject({
    url: z.string().min(1),
    method: z.string().regex(/^[A-Z]{3,6}$/),
    headers: z.strictObject({ 'content-type': z.string().min(1) }),
    expires_at: z.iso.datetime(),
  }),
});
export type BrandVideoUploadResponse = z.infer<typeof BrandVideoUploadResponse>;

/**
 * A régua da biblioteca de Fotos por código (plano de conteúdo, PC3, parte 1; D-PC-37; a medida em `plano-conteudo.md`
 * §12.6): o servidor decide e a tela escreve os mesmos números. A foto escura: nem a parte mais clara dela (os 5% de
 * pixels mais claros) chega a 40 de 100. A tremida: a nitidez abaixo de 0,55 (de 0 a 1). A pequena: a largura abaixo da
 * do Instagram (`BRAND_PHOTO_LIMITS.instagramWidth`). As quase iguais descansam juntas os 21 dias da R4.
 */
export const BRAND_PHOTO_QUALITY = {
  lightHighMin: 40,
  sharpnessMin: 0.55,
  restDays: 21,
} as const;

/**
 * A análise da foto por código (com a função `plano_conteudo` ligada). `status`: `analisando` (na fila do worker),
 * `pronta`, `falhou` ou `sem_capa` (o vídeo sem a capa ainda). `warnings`: `escura`, `tremida`, `pequena` e
 * `quase_igual` (a lista pode crescer, V23); a foto marcada "está boa" não tem os três primeiros.
 */
export const BrandPhotoQuality = z.strictObject({
  status: Slug,
  /** A luz média, de 0 a 100 (a tela mostra); nula antes da análise. */
  light_mean: z.number().min(0).max(100).nullable(),
  /** A luz da parte mais clara (os 5% de pixels mais claros), de 0 a 100: é ela que decide a "escura". */
  light_high: z.number().min(0).max(100).nullable(),
  /** A nitidez, de 0 a 1; nula no vídeo, na imagem sem bordas para medir e antes da análise. */
  sharpness: z.number().min(0).max(1).nullable(),
  warnings: z.array(Slug),
  /** "A foto está boa": quando e quem marcou (nulo quando a pessoa já não está na empresa); nulo sem a marca. */
  marked_ok: z.strictObject({ at: z.iso.datetime(), by: z.string().nullable() }).nullable(),
  /** As fotos quase iguais a esta (as que estão em Fotos, sem as marcadas "não é igual"), com a distância do pHash (de 64). */
  similar: z.array(z.strictObject({ id: z.uuid(), phash_distance: z.int().min(0).max(64) })),
  analyzed_at: z.iso.datetime().nullable(),
});
export type BrandPhotoQuality = z.infer<typeof BrandPhotoQuality>;

/**
 * Um uso da foto: `kind` é `post`, `carrossel`, `story`, `reels`, `video_montado` ou, na foto trazida do Instagram (PC3,
 * parte 3), `origem_post` e `origem_carrossel`, o post de onde ela veio (a lista pode crescer); os canais
 * (`instagram`, `facebook`; vazio no vídeo montado); `status` `saiu` ou `agendado`; e o resultado, que é o selo da
 * medida do plano de conteúdo (PC8: `acima`, `na_media`, `abaixo`, `sem_media`, `sem_numero`, `esperando`), ou nulo sem
 * medida (o post fora do plano não é medido).
 */
export const BrandPhotoUse = z.strictObject({
  kind: Slug,
  channels: z.array(Slug),
  status: Slug,
  at: z.iso.datetime(),
  result: Slug.nullable(),
  /** O motivo do `sem_numero` e do `sem_media`, em código (o da PC8); nulo nos outros. */
  result_reason: Slug.nullable(),
  post_id: z.uuid().nullable(),
  montage_id: z.uuid().nullable(),
  /**
   * O endereço do post no Instagram, no uso que é a origem da foto trazida de lá (PC3, parte 3; D-PC-38: `kind`
   * `origem_post` ou `origem_carrossel`, o post de onde a foto veio, que conta como o primeiro uso). Opcional: os outros
   * usos e a resposta de antes de 30/11/2026 não trazem.
   */
  permalink: z.string().nullable().optional(),
});
export type BrandPhotoUse = z.infer<typeof BrandPhotoUse>;

/**
 * De onde veio a foto trazida do Instagram (PC3, parte 3; D-PC-38): o post (o id, o tipo `foto` ou `carrossel`, o
 * endereço e a data), a posição dela no carrossel e quantos itens ele tem. Nulo na foto enviada.
 */
export const BrandPhotoOrigin = z.strictObject({
  /** De onde: `instagram` (a lista pode crescer, V23). */
  source: Slug,
  media_id: z.string().min(1).max(40),
  kind: Slug,
  permalink: z.string().nullable(),
  published_at: z.iso.datetime(),
  position: z.int().min(1).max(20),
  items: z.int().min(1).max(20).nullable(),
});
export type BrandPhotoOrigin = z.infer<typeof BrandPhotoOrigin>;

/**
 * Onde e quando a foto saiu (com a função `plano_conteudo` ligada), o mais novo primeiro (até 12), e quantas vezes ao
 * todo. `verdict`: `bem` (a última medida do plano ficou acima da conta), `mal` (abaixo) ou nulo. `rests_until`: o dia
 * (no fuso da loja) em que ela pode voltar a um post pela R4, contando a quase igual do grupo; nulo quando ela já pode.
 * `rests_because_of`: a quase igual cujo uso a pôs para descansar (nulo quando foi ela mesma).
 */
export const BrandPhotoUsage = z.strictObject({
  items: z.array(BrandPhotoUse),
  total: z.int().min(0),
  verdict: Slug.nullable(),
  rests_until: z.iso.date().nullable(),
  rests_because_of: z.uuid().nullable(),
  /**
   * Por que a escolha automática do plano de conteúdo deixa esta foto de lado (PC3, parte 2; D-PC-37): `aviso` (um aviso
   * de luz, nitidez ou tamanho em aberto, com a análise feita e sem a marca "a foto está boa") e `foi_mal` (a lista pode
   * crescer, V23). Vazia quando o plano pode escolhê-la sozinho. A pessoa pode escolher a foto mesmo assim. Opcional: a
   * resposta de antes de 30/11/2026 não traz.
   */
  left_out: z.array(Slug).optional(),
});
export type BrandPhotoUsage = z.infer<typeof BrandPhotoUsage>;

/** "Não é igual": a foto quase igual que a pessoa diz que é outra (o par sai do grupo e do aviso, e não volta sozinho). */
export const BrandPhotoNotSimilarRequest = z.strictObject({ other_id: z.uuid() });
export type BrandPhotoNotSimilarRequest = z.infer<typeof BrandPhotoNotSimilarRequest>;

export const BrandPhotosQuery = z.strictObject({ brand_id: z.uuid() });
export type BrandPhotosQuery = z.infer<typeof BrandPhotosQuery>;

export const BrandPhotoUploadQuery = z.strictObject({ brand_id: z.uuid() });
export type BrandPhotoUploadQuery = z.infer<typeof BrandPhotoUploadQuery>;

export const BrandPhoto = z.strictObject({
  id: z.uuid(),
  brand_id: z.uuid(),
  /** O produto de Minha marca que aparece na foto, como estava escrito lá; nulo = "Sem produto". */
  product: z.string().nullable(),
  /** O que aparece na foto, escrito por uma pessoa da empresa; vazio quando ninguém escreveu. */
  description: z.string(),
  /**
   * As medidas com que a mídia vai aos posts: a da cópia guardada da foto; no vídeo, a do Reels (o vídeo maior que
   * 1.920 px no lado maior vai reduzido, na mesma proporção; as medidas gravadas ficam em `video`). E o tamanho do
   * arquivo guardado (no vídeo, o arquivo como a loja gravou).
   */
  width: z.int().min(1).max(BRAND_PHOTO_LIMITS.storedLongSide),
  height: z.int().min(1).max(BRAND_PHOTO_LIMITS.storedLongSide),
  bytes: z.int().min(1),
  /** `quadrada`, `horizontal` ou `vertical`. */
  orientation: Slug,
  /** A largura da cópia fica abaixo da que o Instagram usa (1.080 px): lá, a foto pode sair sem nitidez. */
  narrow_for_instagram: z.boolean(),
  /**
   * O recorte que o Instagram vai pedir: `nenhum`; `alta` (mais alta que 4:5); `larga` (mais larga que 1,91:1). Como o
   * recorte é feito fica para o post (Z5).
   */
  instagram_crop: Slug,
  uploaded_at: z.iso.datetime(),
  /** Quem enviou; nulo quando a pessoa já não está na empresa. */
  uploaded_by: z.strictObject({ id: z.uuid(), name: z.string() }).nullable(),
  /** O endereço da foto e o da miniatura (para a grade), assinados: valem até `urls_expire_at`. */
  url: z.string().min(1),
  thumbnail_url: z.string().min(1),
  urls_expire_at: z.iso.datetime(),
  /**
   * O que é (A6 · Z10): `foto_produto` ou `video` (a lista pode crescer). No vídeo, `url` é o do arquivo, e
   * `thumbnail_url` o da capa (um quadro do vídeo; o do próprio arquivo enquanto a capa não chega). Opcional: a resposta
   * de antes de 05/11/2026 não traz.
   */
  kind: Slug.optional(),
  /**
   * O vídeo: as medidas como a loja gravou (até o 4K, na orientação em que ele aparece), a duração, o formato, se tem
   * som e se a capa já chegou; nulo na foto. Opcional, como o de cima.
   */
  video: z
    .strictObject({
      width: z.int().min(1).max(BRAND_VIDEO_LIMITS.maxLongSide),
      height: z.int().min(1).max(BRAND_VIDEO_LIMITS.maxLongSide),
      duration_ms: z.int().min(1),
      media_type: z.string().min(1),
      has_audio: z.boolean(),
      has_cover: z.boolean(),
      /**
       * Como o vídeo vai ao Instagram (A6, Z10, parte 3b; D-A6-149): `como_esta`, `preparando`, `reduzida` ou `nao_deu`.
       * Opcional: a resposta de antes de 14/11/2026 não traz (a tela confere pelas medidas, como antes).
       */
      instagram_version: z.enum(INSTAGRAM_VIDEO_VERSIONS).optional(),
    })
    .nullable()
    .optional(),
  /**
   * O vídeo montado pelo Liame (A6 · Z15, parte 4; D-A6-136): o pedido de onde ele saiu (`GET /v1/video-montages/{id}`);
   * a tela põe a etiqueta "Montado pelo Liame". Nulo no que a loja enviou. Opcional: a resposta de antes de 12/11/2026 não
   * traz.
   */
  montage_id: z.uuid().nullable().optional(),
  /**
   * A foto editada pelo DMS Graph (F4): a original, quem editou, o que mudou e o pedido escrito. Nulo na foto como a loja
   * enviou. Só post e Story aceitam a editada. Opcional: a resposta de antes de 22/11/2026 não traz.
   */
  edited: BrandPhotoEdited.nullable().optional(),
  /**
   * A análise por código (PC3, parte 1; D-PC-37): a luz, a nitidez, os avisos e as quase iguais. Nula com a função
   * `plano_conteudo` desligada. Opcional: a resposta de antes de 30/11/2026 não traz.
   */
  quality: BrandPhotoQuality.nullable().optional(),
  /** Onde e quando a foto saiu, o resultado, "foi bem / foi mal" e o descanso da R4 (PC3, parte 1). Nulo como o de cima. */
  usage: BrandPhotoUsage.nullable().optional(),
  /**
   * A foto trazida do Instagram (PC3, parte 3; D-PC-38): o post de onde ela veio. Nulo na foto enviada. Opcional: a
   * resposta de antes de 30/11/2026 não traz.
   */
  origin: BrandPhotoOrigin.nullable().optional(),
});
export type BrandPhoto = z.infer<typeof BrandPhoto>;

export const BrandPhotosResponse = z.strictObject({
  brand_id: z.uuid(),
  /** A função `fotos` está ligada para a empresa. Desligada, a lista vem vazia. */
  enabled: z.boolean(),
  /** Quem pede pode enviar, mudar o produto e apagar (`fotos.enviar`). */
  can_manage: z.boolean(),
  /** Os produtos de Minha marca, na ordem de lá: as opções do campo "Produto". */
  products: z.array(z.string()),
  /** A função `videos` está ligada para a empresa: a tela aceita vídeo (A6 · Z10). Opcional: a resposta de antes não traz. */
  videos_enabled: z.boolean().optional(),
  /**
   * A biblioteca por código (PC3, parte 1) está ligada: a função `plano_conteudo` para a empresa. Ligada, cada foto traz
   * `quality` e `usage`. Opcional: a resposta de antes de 30/11/2026 não traz.
   */
  quality_enabled: z.boolean().optional(),
  /** Hoje, no fuso da loja (AAAA-MM-DD): a tela conta os dias até a foto poder voltar. Só com `quality_enabled`. */
  today: z.iso.date().optional(),
  /** As fotos da marca, a mais nova primeiro (até 500). */
  items: z.array(BrandPhoto),
});
export type BrandPhotosResponse = z.infer<typeof BrandPhotosResponse>;

export const UpdateBrandPhotoRequest = z
  .strictObject({
    /** Um dos produtos de Minha marca, como está escrito lá; nulo tira o produto da foto. */
    product: z.string().trim().min(1).max(160).nullable().optional(),
    description: z.string().trim().max(BRAND_PHOTO_LIMITS.descriptionMax).optional(),
  })
  .refine((b) => b.product !== undefined || b.description !== undefined, { error: 'Mande o produto, o que aparece na foto, ou os dois.' });
export type UpdateBrandPhotoRequest = z.infer<typeof UpdateBrandPhotoRequest>;

// Os trechos do vídeo (plano de conteúdo, PC3, parte 4; `docs/plano-conteudo.md` §6.1 e §12.7; protótipo P48, estado
// `fotos-video`): cada vídeo de Fotos é lido uma vez pelo serviço de montagem do Liame (o ffmpeg, sem IA) e vira trechos
// marcados pela troca de cena, com o som e o movimento de cada um. Listas que crescem vão como texto (V23).

/**
 * As regras dos trechos que a tela e o servidor dividem: até 100 trechos por vídeo, de 1 a 12 s (o longo se divide; o
 * teto pode deixar um trecho maior), e "Mais movimento" com o movimento a partir de 70 (de 100).
 */
export const BRAND_VIDEO_SEGMENTS = { max: 100, minMs: 1_000, maxMs: 12_000, motionStrong: 70 } as const;

/**
 * Um trecho do vídeo: a posição (de 1 a 100), o começo e o fim em milissegundos, como ele começa (`inicio`, `cena`: uma
 * troca de cena, ou `tamanho`: a divisão do trecho longo) e a nota da mudança ali (de 0 a 100; nula no primeiro), o som
 * (`forte`, `medio`, `baixo` ou `sem_som`) com a força em dBFS (nula sem a faixa de som), o movimento (a parte da imagem
 * que muda a cada 0,2 s, de 0 a 100) e a miniatura (um quadro do meio do trecho, assinado: vale até `urls_expire_at`;
 * nula quando o quadro não saiu).
 */
export const BrandVideoSegment = z.strictObject({
  position: z.int().min(1).max(BRAND_VIDEO_SEGMENTS.max),
  start_ms: z.int().min(0),
  end_ms: z.int().min(1),
  starts_by: Slug,
  cut_score: z.number().min(0).max(100).nullable(),
  sound: Slug,
  loudness_db: z.number().min(-120).max(0).nullable(),
  motion: z.int().min(0).max(100),
  thumbnail_url: z.string().min(1).nullable(),
});
export type BrandVideoSegment = z.infer<typeof BrandVideoSegment>;

/**
 * Os trechos de um vídeo. `status`: `desligada` (a função `plano_conteudo` desligada: o resto vem vazio), `lendo` (na fila
 * do serviço, ou esperando a vez de abrir), `pronto` ou `falhou` (com o motivo em `reason`: `nao_abre`, `sem_arquivo`,
 * `nao_leu`, `nao_deu`; a lista pode crescer, V23). `has_audio`: se o vídeo tem a faixa de som (nulo antes de ler).
 * `scene_cuts`: quantas trocas de cena viraram começo de trecho (zero: o vídeo é uma cena só). `took_ms`: o tempo da
 * leitura no serviço.
 */
export const BrandVideoSegmentsResponse = z.strictObject({
  photo_id: z.uuid(),
  status: Slug,
  reason: Slug.nullable(),
  has_audio: z.boolean().nullable(),
  scene_cuts: z.int().min(0).nullable(),
  analyzed_at: z.iso.datetime().nullable(),
  took_ms: z.int().min(0).nullable(),
  urls_expire_at: z.iso.datetime().nullable(),
  items: z.array(BrandVideoSegment),
});
export type BrandVideoSegmentsResponse = z.infer<typeof BrandVideoSegmentsResponse>;

// "A produzir" (plano de conteúdo, PC3, parte 2; D-PC-39; protótipo P48, estado 25): as fotos e os vídeos que o plano de
// conteúdo precisa e a biblioteca não tem. Cada pedido é um item do calendário aprovado com a "Foto a produzir" (D-PC-24)
// que ainda espera a mídia: o id do pedido é o do item do plano. Sai da lista quando a foto é ligada, quando o item sai do
// plano (ou o plano sai de `aprovado`), quando a peça da semana é feita sem ela e quando a hora do item passa.

/** Um pedido de "A produzir": o que mostrar, se é foto ou vídeo, o prazo e o item do plano que espera a mídia. */
export const BrandPhotoRequest = z.strictObject({
  /** O pedido: o id do item do calendário que espera a mídia. */
  id: z.uuid(),
  plan_id: z.uuid(),
  /** O que mostrar, como o Estrategista escreveu ("o que fotografar"). */
  what: z.string(),
  /** `foto` ou `video` (o Reels pede vídeo; o Story aceita os dois). A lista pode crescer (V23). */
  media: Slug,
  /**
   * Até quando a mídia entra na peça da semana (D-PC-24): o começo do dia do lote (5 dias antes da semana, D-PC-25) ou, na
   * semana da aprovação, a véspera do item às 14h. Depois dele, a peça usa outra de Fotos ou o item sai.
   */
  due_at: z.iso.datetime(),
  /** O item do plano: o dia e a hora (no fuso da loja), o formato (`foto`, `carrossel`, `reels`, `story`), a ideia e o porquê. */
  item: z.strictObject({
    day: z.iso.date(),
    time: z.string().regex(/^[0-9]{2}:[0-9]{2}$/),
    format: Slug,
    idea: z.string(),
    why: z.string(),
  }),
  /** A peça da semana: `no_plano` (a semana ainda não abriu), `esperando` ou `esperando_foto`. A lista pode crescer (V23). */
  piece_status: Slug,
});
export type BrandPhotoRequest = z.infer<typeof BrandPhotoRequest>;

export const BrandPhotoRequestsQuery = z.strictObject({ brand_id: z.uuid() });
export type BrandPhotoRequestsQuery = z.infer<typeof BrandPhotoRequestsQuery>;

export const BrandPhotoRequestsResponse = z.strictObject({
  brand_id: z.uuid(),
  /** A função `plano_conteudo` está ligada para a empresa. Desligada, a lista vem vazia. */
  enabled: z.boolean(),
  /** Quem pede pode ligar a foto ao pedido: muda Fotos (`fotos.enviar`) e mexe no plano (`campanhas.operar`). */
  can_link: z.boolean(),
  /** Os pedidos abertos, o prazo mais perto primeiro. */
  items: z.array(BrandPhotoRequest),
  generated_at: z.iso.datetime(),
});
export type BrandPhotoRequestsResponse = z.infer<typeof BrandPhotoRequestsResponse>;

/** Ligar a foto (ou o vídeo) de Fotos ao pedido de "A produzir". */
export const LinkBrandPhotoRequest = z.strictObject({ photo_id: z.uuid() });
export type LinkBrandPhotoRequest = z.infer<typeof LinkBrandPhotoRequest>;

// "Do seu Instagram" (A6 · Z10, parte 5; D-A6-71 e D-A6-83): o que a loja já publicou na conta do Instagram ligada à
// marca, lido uma vez por dia pelo worker, com os números. Nada aqui foi enviado para o Liame: a miniatura é a do
// próprio Instagram, no endereço da Meta.

/** Quantas publicações o Liame lê da conta: as mais novas. */
export const INSTAGRAM_MEDIA_LIMIT = 50;

export const InstagramMediaQuery = z.strictObject({ brand_id: z.uuid() });
export type InstagramMediaQuery = z.infer<typeof InstagramMediaQuery>;

/** Os números de uma publicação; nulo o que a Meta não deu (a conta que esconde as curtidas, o número que ainda não veio). */
export const InstagramMediaMetrics = z.strictObject({
  views: z.int().min(0).nullable(),
  reach: z.int().min(0).nullable(),
  likes: z.int().min(0).nullable(),
  comments: z.int().min(0).nullable(),
  saved: z.int().min(0).nullable(),
  shares: z.int().min(0).nullable(),
});
export type InstagramMediaMetrics = z.infer<typeof InstagramMediaMetrics>;

export const InstagramMedia = z.strictObject({
  /** O id da publicação no Instagram. */
  id: z.string().min(1).max(40),
  /** `reels`, `foto`, `carrossel` ou `video` (o vídeo do feed de antes do Reels). A lista pode crescer. */
  kind: Slug,
  /** A legenda, como está no Instagram; vazia quando não há. */
  caption: z.string(),
  /** O endereço da publicação no Instagram. */
  permalink: z.string().nullable(),
  /**
   * A miniatura, no endereço da Meta: vale alguns dias, e a leitura de cada dia traz um novo. Nula quando a Meta não
   * manda (a tela mostra o lugar vazio e o link para o Instagram).
   */
  thumbnail_url: z.string().nullable(),
  /** A Meta entrega o arquivo do vídeo. Falso no Reels com música do Instagram (a Meta não entrega o arquivo). */
  has_file: z.boolean(),
  published_at: z.iso.datetime(),
  metrics: InstagramMediaMetrics,
  /** Quando os números foram lidos; nulo antes da primeira leitura deles. */
  metrics_read_at: z.iso.datetime().nullable(),
  /**
   * Trazer este post para Fotos (PC3, parte 3; D-PC-38), com as funções `fotos`, `videos` e `plano_conteudo` ligadas;
   * nulo com elas desligadas. Opcional: a resposta de antes de 30/11/2026 não traz.
   */
  bring: z
    .strictObject({
      /**
       * `pode` (dá para trazer), `na_fila` (trazendo), `em_fotos` (trazido: ao menos um item está em Fotos), `ja_esta` (o
       * mesmo arquivo já estava em Fotos, ou o post saiu pelo próprio Liame com uma foto de Fotos), `nao_da` (com o motivo)
       * ou `nao_veio` (a vez falhou; dá para pedir de novo). A lista pode crescer (V23).
       */
      status: Slug,
      /**
       * O motivo, em código: no `nao_da`, `musica` (o Reels com música do Instagram: a Meta não entrega o arquivo),
       * `video` (o vídeo ainda não vem nesta parte), `pequena`, `grande`, `nao_abre`, `formato`, `grande_demais`,
       * `sem_arquivo` e outros; no `nao_veio`, `sem_permissao`, `sem_conta`, `nao_achou`, `nao_respondeu` e outros; no
       * `ja_esta`, `publicado_pelo_liame`. Nulo nos outros. A lista pode crescer (V23).
       */
      reason: Slug.nullable(),
      /** Quantos itens o post tem (o carrossel), depois de o Liame ler o post; nulo antes. */
      items: z.int().min(1).max(20).nullable(),
      /** Quantas fotos deste post estão em Fotos. */
      in_photos: z.int().min(0).max(20),
      /** No `ja_esta`, a foto de Fotos que já é este post (para a tela dizer qual); nulo nos outros. */
      same_as: z.strictObject({ id: z.uuid(), product: z.string().nullable(), description: z.string() }).nullable(),
    })
    .nullable()
    .optional(),
  /**
   * Por que o post não vira anúncio pelo que ele diz (D-A4-59, aprovada pelo dono em 07/12/2026); nulo quando nada
   * impede. `reason` em código: `legenda_com_bebida` (a legenda cita bebida alcoólica, pelo mesmo detector das regras de
   * anúncio do Criativo, e o anúncio a partir de um post usa a legenda como está, sem lugar para a cláusula de
   * advertência; a lista pode crescer, V23). `words`: as palavras achadas, sem acento e em minúsculas, como o detector
   * devolve (`captionWordSpans` diz onde elas estão na legenda). Opcional: a resposta de antes de 07/12/2026 não traz.
   * Desde a X10 (P53): `units`, as palavras de mais de uma unidade ou de excesso da mesma legenda ("em dobro", "balde"),
   * pelo mesmo detector, do jeito de `words` (vazio quando não há), e `rules_version`, a versão das regras de anúncio que
   * leu a legenda. Opcionais: a resposta de antes da X10 não traz.
   */
  ad_block: z
    .strictObject({
      reason: Slug,
      words: z.array(z.string().min(1).max(60)).min(1).max(20),
      units: z.array(z.string().min(1).max(60)).max(20).optional(),
      rules_version: z.int().min(1).optional(),
    })
    .nullable()
    .optional(),
});
export type InstagramMedia = z.infer<typeof InstagramMedia>;

/** Um trecho da legenda: o começo e o fim (os índices do texto, o fim de fora) e a palavra do detector que casou ali. */
export type CaptionWordSpan = { start: number; end: number; word: string };

const letraOuAlgarismo = (c: string | undefined): boolean => c !== undefined && ((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9'));

/**
 * Onde as palavras de `ad_block.words` (sem acento e em minúsculas) estão na legenda como foi publicada, em ordem: a mesma
 * normalização do detector das regras de anúncio (sem acento, minúsculas, os espaços seguidos como um só), letra a letra,
 * e a palavra inteira (nem letra nem algarismo antes ou depois). A tela marca os trechos; o servidor cita a palavra como
 * foi escrita. Sem regex montada com a palavra (V116): `indexOf` no texto normalizado.
 */
export function captionWordSpans(caption: string, words: readonly string[]): CaptionWordSpan[] {
  // O texto normalizado e, para cada letra dele, de onde ela veio na legenda (o começo e o fim do caractere de origem).
  let normal = '';
  const de: number[] = [];
  const ate: number[] = [];
  let i = 0;
  for (const ch of caption) {
    const inicio = i;
    i += ch.length;
    if (ch.trim() === '') {
      // Os espaços seguidos viram um só, que cobre todos eles.
      if (normal.endsWith(' ')) ate[ate.length - 1] = i;
      else {
        normal += ' ';
        de.push(inicio);
        ate.push(i);
      }
      continue;
    }
    const n = ch.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    for (let k = 0; k < n.length; k += 1) {
      normal += n[k];
      de.push(inicio);
      ate.push(i);
    }
  }
  const trechos: CaptionWordSpan[] = [];
  for (const word of new Set(words)) {
    if (!word) continue;
    for (let k = normal.indexOf(word); k >= 0; k = normal.indexOf(word, k + 1)) {
      if (letraOuAlgarismo(normal[k - 1]) || letraOuAlgarismo(normal[k + word.length])) continue;
      trechos.push({ start: de[k]!, end: ate[k + word.length - 1]!, word });
    }
  }
  return trechos.sort((a, b) => a.start - b.start || b.end - a.end);
}

/** O id de um post do Instagram no caminho da rota: só algarismos, até 40. */
export const InstagramMediaParam = z.string().regex(/^[0-9]{1,40}$/, 'o id do post no Instagram tem só algarismos');

/** Trazer do Instagram para Fotos (um post ou todos os que dá): a marca. */
export const BringInstagramMediaRequest = z.strictObject({ brand_id: z.uuid() });
export type BringInstagramMediaRequest = z.infer<typeof BringInstagramMediaRequest>;

export const InstagramMediaResponse = z.strictObject({
  brand_id: z.uuid(),
  /** As funções `fotos` e `videos` ligadas para a empresa. Desligadas, a conta e a lista vêm vazias. */
  enabled: z.boolean(),
  /** A conta do Instagram ligada à marca (o nome, como `@loja`); nula sem conta, ou com mais de uma. */
  account: z.strictObject({ name: z.string() }).nullable(),
  /**
   * A situação da leitura: `desligada`, `sem_conta`, `duas_contas`, `primeira_leitura` (a conta ligada e ainda não lida),
   * `lido`, `sem_permissao` (a autorização da Meta sem a permissão de ler) ou `falhou` (a leitura não deu certo e ainda
   * não há o que mostrar). A lista pode crescer (V23).
   */
  situation: Slug,
  /** A última leitura que deu certo. */
  read_at: z.iso.datetime().nullable(),
  /** As publicações, a que mais rendeu primeiro (pelas visualizações; sem o número, as mais novas depois). */
  items: z.array(InstagramMedia),
  /**
   * Trazer para Fotos (PC3, parte 3; D-PC-38): ligado (as funções `fotos`, `videos` e `plano_conteudo`), quem pede pode
   * trazer (`fotos.enviar`) e as contas da aba, pela mesma régua de cada post: quantos "Trazer todos os que dá" leva
   * (`available`: os que dá e os que não vieram), quantos estão na fila, quantos já estão em Fotos (os trazidos e os
   * mesmos) e quantos não dá. Opcional: a resposta de antes de 30/11/2026 não traz.
   */
  bring: z
    .strictObject({
      enabled: z.boolean(),
      can_bring: z.boolean(),
      available: z.int().min(0),
      in_queue: z.int().min(0),
      already: z.int().min(0),
      not_possible: z.int().min(0),
    })
    .optional(),
});
export type InstagramMediaResponse = z.infer<typeof InstagramMediaResponse>;
