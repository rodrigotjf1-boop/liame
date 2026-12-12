import { BRAND_PHOTO_LIMITS as L, BRAND_VIDEO_LIMITS as V } from '@liame/contracts';

// A conferência da foto que a empresa envia (ADR-021, item 3; protótipo P20). Funções puras: o serviço, a rotina e os
// testes usam as mesmas. Os textos das recusas são os do P20 (a tela mostra "Não entrou: …" com o `detail`).

/** O tipo do arquivo pelo conteúdo (os primeiros bytes), nunca pela extensão nem pelo cabeçalho do pedido. */
export type TipoDoArquivo = 'jpeg' | 'png' | 'webp' | 'heic' | 'outro';

// As marcas da caixa `ftyp` de um arquivo HEIF (a foto do iPhone). O AVIF tem marca própria e cai em `outro`.
const MARCAS_HEIF = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1']);

function texto(b: Uint8Array, de: number, ate: number): string {
  let s = '';
  for (let i = de; i < ate; i++) s += String.fromCharCode(b[i] ?? 0);
  return s;
}

export function tipoPeloConteudo(b: Uint8Array): TipoDoArquivo {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b.length >= 8 && texto(b, 0, 8) === '\x89PNG\r\n\x1a\n') return 'png';
  if (b.length >= 12 && texto(b, 0, 4) === 'RIFF' && texto(b, 8, 12) === 'WEBP') return 'webp';
  if (b.length >= 12 && texto(b, 4, 8) === 'ftyp' && MARCAS_HEIF.has(texto(b, 8, 12))) return 'heic';
  return 'outro';
}

/** Por que a foto não entrou: o `code` vai no problema (422), e o `detail` é o texto da tela. */
export type MotivoDaRecusa = 'formato' | 'heic' | 'nao_abre' | 'pequena' | 'grande';

export const RECUSAS: Record<MotivoDaRecusa, { code: string; title: string; detail: string }> = {
  formato: { code: 'foto-formato', title: 'Formato não aceito', detail: 'Só JPEG, PNG ou WebP.' },
  heic: { code: 'foto-heic', title: 'Foto em HEIC', detail: 'Foto em HEIC. Envie em JPEG.' },
  nao_abre: { code: 'foto-nao-abre', title: 'O arquivo não abre', detail: 'O arquivo não abre como foto.' },
  pequena: { code: 'foto-pequena', title: 'Foto pequena demais', detail: `Tem menos de ${L.minShortSide} px no lado menor.` },
  grande: { code: 'foto-grande-demais', title: 'Foto grande demais', detail: 'Passa de 10.000 px no lado maior.' },
};

/** As medidas do arquivo enviado (já na orientação da câmera): recusa abaixo de 600 px no lado menor e acima de 10.000 no maior. */
export function conferirMedidas(largura: number, altura: number): MotivoDaRecusa | null {
  if (!Number.isInteger(largura) || !Number.isInteger(altura) || largura < 1 || altura < 1) return 'nao_abre';
  if (Math.min(largura, altura) < L.minShortSide) return 'pequena';
  if (Math.max(largura, altura) > L.maxLongSide) return 'grande';
  return null;
}

/** As medidas na orientação que a câmera gravou (EXIF 5 a 8 giram a foto em 90 graus). */
export function medidasOrientadas(m: { width?: number; height?: number; orientation?: number }): { largura: number; altura: number } {
  const largura = m.width ?? 0, altura = m.height ?? 0;
  return (m.orientation ?? 1) >= 5 ? { largura: altura, altura: largura } : { largura, altura };
}

export function orientacao(largura: number, altura: number): 'quadrada' | 'horizontal' | 'vertical' {
  if (largura === altura) return 'quadrada';
  return largura > altura ? 'horizontal' : 'vertical';
}

/** A largura da cópia fica abaixo da que o Instagram usa: lá, a foto pode sair sem nitidez (ERR-152: pela largura). */
export function estreitaParaOInstagram(largura: number): boolean {
  return largura < L.instagramWidth;
}

/** O Instagram aceita a foto de 4:5 (vertical) a 1,91:1 (horizontal); fora disso, ela precisa de um recorte. */
export function recorteDoInstagram(largura: number, altura: number): 'nenhum' | 'alta' | 'larga' {
  const r = largura / altura;
  if (r < 4 / 5 - 0.001) return 'alta';
  if (r > 1.91 + 0.001) return 'larga';
  return 'nenhum';
}

/** A chave do objeto no armazenamento (ADR-021, item 5): apagar a marca ou a empresa é apagar um prefixo. */
export function chaveDaFoto(tenantId: string, brandId: string, id: string): string {
  return `${prefixoDaMarca(tenantId, brandId)}foto_produto/${id}.jpg`;
}

/**
 * A chave do recorte do post do Instagram (A6 · Z5b): ao lado das fotos da marca, para sair junto quando a marca ou a
 * empresa é apagada. Só existe enquanto o Instagram busca a imagem.
 */
export function chaveDoRecorteDoPost(tenantId: string, brandId: string, postId: string): string {
  return `${prefixoDaMarca(tenantId, brandId)}post/${postId}-instagram.jpg`;
}

/**
 * A chave do recorte de uma foto do carrossel do Instagram (PC7, parte 1): ao lado do recorte do post, com a posição da
 * foto. Só existe enquanto o Instagram busca a imagem.
 */
export function chaveDoRecorteDoItem(tenantId: string, brandId: string, postId: string, posicao: number): string {
  return `${prefixoDaMarca(tenantId, brandId)}post/${postId}-instagram-${posicao}.jpg`;
}

/**
 * A chave da miniatura da foto, ou da capa do vídeo (A6 · Z10): `{id}-mini.jpg`, ao lado do arquivo. A rotina de
 * limpeza apaga o arquivo e esta chave juntos.
 */
export function chaveDaMiniatura(chave: string): string {
  for (const final of ['.jpg', '.mp4', '.mov']) if (chave.endsWith(final)) return `${chave.slice(0, -final.length)}-mini.jpg`;
  return `${chave}-mini`;
}

/**
 * A chave da cópia com o símbolo de IA da mídia criada do zero (A7, W15g; D-A7-137): `{id}-ia.jpg` ou `{id}-ia.mp4`, ao
 * lado do original (que fica sem o símbolo). A rotina de limpeza apaga as duas juntas.
 */
export function chaveDoSimbolo(chave: string): string {
  for (const final of ['.jpg', '.mp4']) if (chave.endsWith(final)) return `${chave.slice(0, -final.length)}-ia${final}`;
  // A cópia do vídeo sai do serviço de montagem sempre em MP4 (o original pode ser MOV).
  if (chave.endsWith('.mov')) return `${chave.slice(0, -4)}-ia.mp4`;
  return `${chave}-ia`;
}

// ------------------------------------------------------------------ o vídeo (A6 · Z10, parte 1; D-A6-68)

/** A chave do vídeo no armazenamento: `video/{id}.mp4` ou `.mov`, ao lado das fotos da marca. */
export function chaveDoVideo(tenantId: string, brandId: string, id: string, tipo: 'video/mp4' | 'video/quicktime'): string {
  return `${prefixoDaMarca(tenantId, brandId)}video/${id}.${tipo === 'video/quicktime' ? 'mov' : 'mp4'}`;
}

/** Por que o vídeo não entrou: o `code` vai no problema (422), e o `detail` é o texto da tela (o do P37). */
export type MotivoDaRecusaDoVideo = 'formato' | 'grande' | 'nao_abre' | 'longo' | 'curto' | 'codec' | 'resolucao';
export const RECUSAS_DO_VIDEO: Record<MotivoDaRecusaDoVideo, { code: string; title: string; detail: string }> = {
  formato: { code: 'video-formato', title: 'Formato não aceito', detail: 'Vídeo só em MP4 ou MOV.' },
  grande: {
    code: 'video-grande-demais',
    title: 'Vídeo grande demais',
    detail: `Passa de ${V.maxBytes / (1024 * 1024)} MB, o máximo do Reels. Grave em 1080p (não em 4K) ou corte no celular.`,
  },
  nao_abre: { code: 'video-nao-abre', title: 'O arquivo não abre', detail: 'O arquivo não abre como vídeo.' },
  longo: {
    code: 'video-longo',
    title: 'Vídeo longo demais',
    detail: `Passa de ${V.maxDurationMs / 1000} segundos, o máximo para sair também como Reels na Página do Facebook. Corte no celular e envie de novo.`,
  },
  curto: { code: 'video-curto', title: 'Vídeo curto demais', detail: `Tem menos de ${V.minDurationMs / 1000} segundos, o mínimo do Reels.` },
  codec: {
    code: 'video-codec',
    title: 'Formato de vídeo não aceito',
    detail: 'O vídeo precisa estar em H.264 ou HEVC, com o som em AAC, como o celular grava. Envie o arquivo original do celular.',
  },
  resolucao: {
    code: 'video-resolucao',
    title: 'Resolução acima do 4K',
    detail: `Passa de 4K (${V.maxLongSide.toLocaleString('pt-BR')} px no lado maior). Grave em 4K ou menos e envie de novo.`,
  },
};

/** Os codecs de vídeo (H.264 e HEVC) e de áudio (AAC) que o Reels aceita. */
const CODECS_DE_VIDEO = new Set(['avc1', 'avc3', 'hvc1', 'hev1']);
const CODECS_DE_AUDIO = new Set(['mp4a']);

/**
 * Confere o vídeo pelo cabeçalho e pelo tamanho guardado: o tamanho, o codec, a duração e a resolução (até o 4K; a
 * redução para os 1.920 px do Reels é feita quando o vídeo vai à Meta, D-A6-68). O vídeo deitado entra (com aviso na
 * tela).
 */
export function conferirVideo(
  c: { duracaoMs: number; largura: number; altura: number; codec: string; temAudio: boolean; codecDoAudio: string | null },
  bytes: number,
): MotivoDaRecusaDoVideo | null {
  if (bytes > V.maxBytes) return 'grande';
  if (!Number.isInteger(c.largura) || !Number.isInteger(c.altura) || c.largura < 1 || c.altura < 1) return 'nao_abre';
  if (!CODECS_DE_VIDEO.has(c.codec) || (c.temAudio && !CODECS_DE_AUDIO.has(c.codecDoAudio ?? ''))) return 'codec';
  if (c.duracaoMs < V.minDurationMs) return 'curto';
  if (c.duracaoMs > V.maxDurationMs) return 'longo';
  if (Math.max(c.largura, c.altura) > V.maxLongSide) return 'resolucao';
  return null;
}

/**
 * As medidas com que o vídeo vai ao Reels (D-A6-68): o maior que 1.920 px no lado maior é reduzido na mesma proporção,
 * com cada lado em número par (o H.264 e o HEVC pedem); o que cabe fica como está. A lista mostra estas medidas, e a
 * parte 3 reduz o arquivo para elas antes de mandar à Meta.
 */
export function medidasNoReels(largura: number, altura: number): { largura: number; altura: number } {
  const maior = Math.max(largura, altura);
  if (maior <= V.reelsLongSide) return { largura, altura };
  const escala = V.reelsLongSide / maior;
  const par = (n: number) => Math.max(2, 2 * Math.round((n * escala) / 2));
  return { largura: par(largura), altura: par(altura) };
}

export function prefixoDaMarca(tenantId: string, brandId: string): string {
  return `${prefixoDaEmpresa(tenantId)}b/${brandId}/`;
}

export function prefixoDaEmpresa(tenantId: string): string {
  return `t/${tenantId}/`;
}
