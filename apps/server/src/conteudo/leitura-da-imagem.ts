import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type SharpDoPacote from 'sharp';
import type Tesseract from 'tesseract.js';
import { ResponseTooLargeError, safeGet, UnsafeUrlError } from '../events/safe-http.js';
import { medidasOrientadas, tipoPeloConteudo } from '../fotos/conferencia.js';
import { carregarSharp } from '../fotos/processar.js';
import { enderecoDaMeta } from '../media/miniaturas.js';
import { type CorDaImagem, juntarLeituras, LADO_DO_PHASH, type LinhaLida, mapaDeCores, paletaDosPixels, phashDoCinza, QUADROS_DO_MAPA, textoDaArte } from './imagens.js';

// A leitura de uma miniatura do raio-x das imagens (plano de conteúdo, PC2, parte 1; `plano-conteudo.md` §5.2 e §12).
// Baixa só do endereço da Meta, pela proteção de SSRF do Liame (`safeGet`: o endereço resolvido conferido na hora da
// conexão, sem seguir redirecionamento, o tamanho contado enquanto chega e cortado no teto), confere o tipo pelos bytes,
// reduz pelo sharp a 640 px e calcula: a paleta, o pHash, o mapa de cores e o texto na arte pela leitura de texto
// (o Tesseract em WebAssembly, `tesseract.js`, com o português que vem no pacote; nada da internet na hora). A imagem e o
// texto lido ficam só na memória desta leitura: quem chama guarda o resultado.

type Sharp = typeof SharpDoPacote;

/** O teto do arquivo baixado: a Meta serve a foto em até 1.440 px (algumas centenas de KB); acima disto, sai com o motivo. */
export const BYTES_DA_MINIATURA = 4 * 1024 * 1024;
/** O teto de pixels que o sharp abre (o arquivo pequeno com medidas enormes não passa). */
export const PIXELS_DA_MINIATURA = 4096 * 4096;
/** O tempo máximo do download. */
export const TEMPO_DO_DOWNLOAD_MS = 15_000;
/** O tempo máximo da leitura de texto de uma imagem (na medida de 29/11/2026, 0,1 s numa de 640 px). */
export const TEMPO_DA_LEITURA_MS = 20_000;
/** O lado maior da imagem que as contas leem (a miniatura de 320 a 640 px da medida). */
export const LADO_DA_LEITURA = 640;
/** O lado maior da imagem da paleta. */
const LADO_DA_PALETA = 48;

/** Por que a imagem não foi lida; a `definitiva` sai da fila (volta só se a mídia mudar), a outra tenta de novo. */
export type MotivoDaFalha = 'fora_da_meta' | 'grande_demais' | 'nao_abre' | 'tempo_esgotado' | 'nao_baixou';

export class FalhaDaImagem extends Error {
  constructor(
    readonly motivo: MotivoDaFalha,
    readonly definitiva: boolean,
    detalhe: string,
  ) {
    super(`${motivo}: ${detalhe}`);
  }
}

/** Baixa a miniatura de um endereço; a de produção é `baixadorDaMeta`, e os testes trocam. */
export type Baixar = (url: string) => Promise<Buffer>;

/** O tempo máximo do download do vídeo do Instagram (até o teto do vídeo de Fotos, 300 MB). */
export const TEMPO_DO_DOWNLOAD_DO_VIDEO_MS = 180_000;

/**
 * O download do vídeo da própria conta do Instagram (PC12, parte 1; D-PC-69): só do domínio da Meta em HTTPS, pelo
 * `safeGet` (nunca a rede interna, sem redirecionamento, o tempo e o tamanho conferidos enquanto chega, cortado em
 * `bytesMax`), e o tipo pelos primeiros bytes (o MP4 e o MOV começam pela caixa `ftyp`). A conferência do vídeo (a duração,
 * as medidas, o codec) é a de Fotos, depois.
 */
export function baixadorDeVideoDaMeta(opcoes: { get?: typeof safeGet; tempoMs?: number; bytesMax: number }): Baixar {
  const get = opcoes.get ?? safeGet;
  return async (url) => {
    if (!enderecoDaMeta(url)) throw new FalhaDaImagem('fora_da_meta', true, 'o endereço não é da Meta');
    let r: Awaited<ReturnType<typeof safeGet>>;
    try {
      r = await get(url, {
        allowPrivateNetwork: false,
        timeoutMs: opcoes.tempoMs ?? TEMPO_DO_DOWNLOAD_DO_VIDEO_MS,
        maxBytes: opcoes.bytesMax,
        maxRedirects: 0,
        userAgent: 'Liame/1.0 (+https://agencialiame.com)',
        accept: 'video/mp4, video/quicktime',
      });
    } catch (err) {
      if (err instanceof ResponseTooLargeError) throw new FalhaDaImagem('grande_demais', true, 'o vídeo passou do teto');
      if (err instanceof UnsafeUrlError) throw new FalhaDaImagem('fora_da_meta', true, err.message);
      throw new FalhaDaImagem('nao_baixou', false, err instanceof Error ? err.message : String(err));
    }
    if (r.status !== 200) throw new FalhaDaImagem('nao_baixou', false, `a Meta respondeu ${r.status}`);
    if (r.body.length < 12 || r.body.toString('latin1', 4, 8) !== 'ftyp') throw new FalhaDaImagem('nao_abre', true, 'o arquivo não é MP4 nem MOV');
    return r.body;
  };
}

/**
 * O download da Meta: só do domínio da Meta em HTTPS (`enderecoDaMeta`), pelo `safeGet` (nunca a rede interna, sem
 * redirecionamento, com o tempo e o tamanho conferidos enquanto chega), e o tipo pelos primeiros bytes (JPEG, PNG ou WebP).
 */
export function baixadorDaMeta(opcoes: { get?: typeof safeGet; tempoMs?: number; bytesMax?: number } = {}): Baixar {
  const get = opcoes.get ?? safeGet;
  return async (url) => {
    if (!enderecoDaMeta(url)) throw new FalhaDaImagem('fora_da_meta', true, 'o endereço não é da Meta');
    let r: Awaited<ReturnType<typeof safeGet>>;
    try {
      r = await get(url, {
        allowPrivateNetwork: false,
        timeoutMs: opcoes.tempoMs ?? TEMPO_DO_DOWNLOAD_MS,
        maxBytes: opcoes.bytesMax ?? BYTES_DA_MINIATURA,
        maxRedirects: 0,
        userAgent: 'Liame/1.0 (+https://agencialiame.com)',
        accept: 'image/jpeg, image/png, image/webp',
      });
    } catch (err) {
      if (err instanceof ResponseTooLargeError) throw new FalhaDaImagem('grande_demais', true, 'o arquivo passou do teto');
      // A rede interna ou o redirecionamento: o endereço não é o arquivo da Meta.
      if (err instanceof UnsafeUrlError) throw new FalhaDaImagem('fora_da_meta', true, err.message);
      throw new FalhaDaImagem('nao_baixou', false, err instanceof Error ? err.message : String(err));
    }
    if (r.status !== 200) throw new FalhaDaImagem('nao_baixou', false, `a Meta respondeu ${r.status}`);
    const tipo = tipoPeloConteudo(r.body);
    if (tipo !== 'jpeg' && tipo !== 'png' && tipo !== 'webp') throw new FalhaDaImagem('nao_abre', true, 'o arquivo não é JPEG, PNG nem WebP');
    return r.body;
  };
}

/** A leitura de texto de uma imagem: as linhas com as palavras, a confiança e a caixa de cada uma. */
export interface LeitorDeTexto {
  ler(imagem: Buffer): Promise<LinhaLida[]>;
  /** Solta o que a leitura segura (o processo do Tesseract): no fim de cada lote e depois de um tempo esgotado. */
  encerrar(): Promise<void>;
}

/** A pasta do português do Tesseract (o `best_int`, o modelo só LSTM do tessdata), dentro do pacote: nada da internet. */
export function pastaDoPortugues(): string {
  return join(dirname(createRequire(import.meta.url).resolve('@tesseract.js-data/por/package.json')), '4.0.0_best_int');
}

/** As linhas da página que o Tesseract devolve, com as palavras (o texto fica só na memória). */
export function linhasDoTesseract(pagina: Pick<Tesseract.Page, 'blocks'>): LinhaLida[] {
  const linhas: LinhaLida[] = [];
  for (const bloco of pagina.blocks ?? []) {
    for (const paragrafo of bloco.paragraphs ?? []) {
      for (const linha of paragrafo.lines ?? []) {
        linhas.push({ palavras: (linha.words ?? []).map((w) => ({ texto: w.text ?? '', confianca: w.confidence ?? 0, caixa: { x0: w.bbox.x0, y0: w.bbox.y0, x1: w.bbox.x1, y1: w.bbox.y1 } })) });
      }
    }
  }
  return linhas;
}

/**
 * O Tesseract em WebAssembly, num processo de fundo próprio (`worker_threads`), aberto na primeira imagem do lote e
 * fechado no fim dele. Cada leitura tem o prazo: passou, o processo de fundo é encerrado (a leitura em curso para) e a
 * imagem sai com `tempo_esgotado`; a próxima abre outro. O carregamento é preguiçoso, como o do sharp (V2: pacote
 * CommonJS lido pelo servidor ESM).
 */
export class LeitorTesseract implements LeitorDeTexto {
  private aberto: Promise<Tesseract.Worker> | null = null;

  constructor(
    private readonly prazoMs = TEMPO_DA_LEITURA_MS,
    private readonly importar: () => Promise<unknown> = () => import('tesseract.js'),
  ) {}

  private abrir(): Promise<Tesseract.Worker> {
    this.aberto ??= (async () => {
      const m = (await this.importar()) as { default?: typeof Tesseract } & typeof Tesseract;
      const t = m.default ?? m;
      // OEM 1: só o LSTM (o modelo `best_int`). Sem cache em disco: o arquivo do idioma é lido do pacote a cada abertura.
      return t.createWorker('por', 1, { langPath: pastaDoPortugues(), cacheMethod: 'none', gzip: true, logger: () => undefined, errorHandler: () => undefined });
    })();
    // A abertura que falha não fica guardada: a próxima imagem tenta de novo.
    this.aberto.catch(() => {
      this.aberto = null;
    });
    return this.aberto;
  }

  async ler(imagem: Buffer): Promise<LinhaLida[]> {
    const worker = await this.abrir();
    const leitura = worker.recognize(imagem, {}, { blocks: true, text: false });
    // A leitura que perde o prazo ainda pode rejeitar depois (o processo encerrado): a rejeição não pode ficar solta.
    leitura.catch(() => undefined);
    let relogio: NodeJS.Timeout | undefined;
    const prazo = new Promise<never>((_, rejeitar) => {
      relogio = setTimeout(() => rejeitar(new FalhaDaImagem('tempo_esgotado', true, `a leitura de texto passou de ${this.prazoMs} ms`)), this.prazoMs);
    });
    try {
      const r = await Promise.race([leitura, prazo]);
      return linhasDoTesseract(r.data);
    } catch (err) {
      // O prazo que passou ou o processo de fundo que quebrou: encerra, e a próxima imagem abre outro.
      await this.encerrar();
      throw err;
    } finally {
      clearTimeout(relogio);
    }
  }

  async encerrar(): Promise<void> {
    const aberto = this.aberto;
    this.aberto = null;
    if (!aberto) return;
    try {
      await (await aberto).terminate();
    } catch {
      // O processo que não abriu, ou já parou: não há o que encerrar.
    }
  }
}

/** O que a leitura de uma imagem calcula (a imagem e o texto lido não saem daqui); a largura e a altura são as da miniatura baixada. */
export type ImagemCalculada = {
  colors: CorDaImagem[];
  phash: string;
  layout: string;
  text_grid: string;
  text_pct: number;
  text_lines: number;
  has_price: boolean;
  width: number;
  height: number;
  ocr_ms: number;
};

/** Os pixels crus de uma saída do sharp, num canal só (o cinza) ou em RGB, seja quantos canais vierem. */
function canais(dados: Buffer, n: number, quantos: 1 | 3): Uint8Array {
  if (n === quantos) return new Uint8Array(dados.buffer, dados.byteOffset, dados.length);
  const pixels = Math.floor(dados.length / n);
  const saida = new Uint8Array(pixels * quantos);
  for (let i = 0; i < pixels; i++) for (let c = 0; c < quantos; c++) saida[i * quantos + c] = dados[i * n + Math.min(c, n - 1)]!;
  return saida;
}

/** A imagem reduzida para as contas (a de 640 px no lado maior, sobre fundo branco) e as medidas do arquivo, na orientação da câmera. */
export type ImagemReduzida = { data: Buffer; info: { width: number; height: number }; original: { largura: number; altura: number } };

/**
 * Abre a imagem pelo sharp (com o teto de pixels; o que não abre sai com `nao_abre`, o grande demais com
 * `grande_demais`) e reduz a 640 px no lado maior sobre fundo branco. A biblioteca de Fotos (PC3, parte 1) usa a mesma
 * redução, para a impressão digital de uma foto valer contra a de outra pela régua medida aqui (§12.5).
 */
export async function reduzirParaAsContas(bytes: Buffer, sharp: Sharp): Promise<ImagemReduzida> {
  try {
    const original = medidasOrientadas(await sharp(bytes).metadata());
    if (original.largura < 1 || original.altura < 1 || original.largura > 20_000 || original.altura > 20_000) throw new Error('medidas fora do esperado');
    const reduzida = await sharp(bytes, { failOn: 'error', limitInputPixels: PIXELS_DA_MINIATURA })
      .rotate()
      .resize({ width: LADO_DA_LEITURA, height: LADO_DA_LEITURA, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .png()
      .toBuffer({ resolveWithObject: true });
    return { data: reduzida.data, info: reduzida.info, original };
  } catch (err) {
    const mensagem = err instanceof Error ? err.message : String(err);
    if (mensagem.includes('pixel limit')) throw new FalhaDaImagem('grande_demais', true, 'a imagem passa do teto de pixels');
    throw new FalhaDaImagem('nao_abre', true, 'o arquivo não abre como imagem');
  }
}

/** A impressão digital da imagem reduzida: o pHash (o cinza de 32 × 32) e o mapa de cores (4 × 4); nulos sem os pixels. */
export async function impressaoDigital(reduzida: Pick<ImagemReduzida, 'data'>, sharp: Sharp): Promise<{ phash: string | null; layout: string | null }> {
  const [cinza, mapa] = await Promise.all([
    sharp(reduzida.data).removeAlpha().greyscale().resize(LADO_DO_PHASH, LADO_DO_PHASH, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true }),
    sharp(reduzida.data).removeAlpha().resize(4, 4, { fit: 'fill', kernel: 'cubic' }).raw().toBuffer({ resolveWithObject: true }),
  ]);
  return {
    phash: phashDoCinza(canais(cinza.data, cinza.info.channels, 1)),
    layout: mapaDeCores(canais(mapa.data, mapa.info.channels, 3).subarray(0, QUADROS_DO_MAPA * 3)),
  };
}

/**
 * Calcula a imagem: abre e reduz (`reduzirParaAsContas`) e tira a paleta, o pHash, o mapa de cores e o texto na arte.
 */
export async function calcularImagem(bytes: Buffer, leitor: LeitorDeTexto, carregar: () => Promise<Sharp> = carregarSharp): Promise<ImagemCalculada> {
  const sharp = await carregar();
  const reduzida = await reduzirParaAsContas(bytes, sharp);
  const original = reduzida.original;
  const [paleta, digital] = await Promise.all([
    sharp(reduzida.data).resize(LADO_DA_PALETA, LADO_DA_PALETA, { fit: 'inside' }).removeAlpha().raw().toBuffer({ resolveWithObject: true }),
    impressaoDigital(reduzida, sharp),
  ]);
  // A leitura de texto em duas passadas (a medida de 29/11/2026): a imagem como é acha a letra clara sobre a cor (a
  // faixa); a invertida em cinza, a letra escura sobre o fundo claro (o preço no selo), que a primeira perde.
  const invertida = await sharp(reduzida.data).greyscale().negate({ alpha: false }).png().toBuffer();
  const inicio = performance.now();
  const linhas = juntarLeituras(await leitor.ler(reduzida.data), await leitor.ler(invertida));
  const ocrMs = Math.round(performance.now() - inicio);
  const { phash, layout } = digital;
  const colors = paletaDosPixels(canais(paleta.data, paleta.info.channels, 3));
  if (!phash || !layout || !colors.length) throw new FalhaDaImagem('nao_abre', true, 'a imagem não deu as contas');
  const texto = textoDaArte(linhas, reduzida.info.width, reduzida.info.height);
  return {
    colors,
    phash,
    layout,
    text_grid: texto.grade,
    text_pct: texto.parte,
    text_lines: texto.linhas,
    has_price: texto.preco,
    width: original.largura,
    height: original.altura,
    ocr_ms: ocrMs,
  };
}
