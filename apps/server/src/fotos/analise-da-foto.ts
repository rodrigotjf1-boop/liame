import type SharpDoPacote from 'sharp';
import { FalhaDaImagem, impressaoDigital, PIXELS_DA_MINIATURA, reduzirParaAsContas } from '../conteudo/leitura-da-imagem.js';
import { carregarSharp } from './processar.js';
import { LARGURA_DA_ANALISE, luzDoCinza, nitidezDoCinza, pedacosDoPhash } from './qualidade.js';

// A análise de uma foto da biblioteca (plano de conteúdo, PC3, parte 1; §6.1 e §12.6): a cópia guardada da foto (ou a
// capa do vídeo) passa pelo sharp uma vez, no worker. A impressão digital sai pela mesma redução e pelas mesmas contas do
// raio-x das imagens da PC2 (`reduzirParaAsContas` e `impressaoDigital`), para a quase igual valer pela régua medida lá;
// a luz e a nitidez, na largura com que o Instagram mostra a foto, em cinza (`qualidade.ts`). A imagem fica só na
// memória desta conta.

type Sharp = typeof SharpDoPacote;

export type FotoAnalisada = {
  phash: string;
  /** O pHash em 5 pedaços, com o lugar de cada um (a procura das candidatas no banco). */
  pedacos: number[];
  layout: string;
  luzMedia: number;
  luzClara: number;
  /** Nula no vídeo (a capa é um quadro com o movimento) e na imagem sem bordas para medir. */
  nitidez: number | null;
};

/**
 * Analisa a imagem: `comNitidez` falso na capa do vídeo. Recusa com `FalhaDaImagem` o que não abre e o que passa do
 * teto de pixels (o motivo vai para a linha da análise).
 */
export async function analisarImagem(bytes: Buffer, comNitidez: boolean, carregar: () => Promise<Sharp> = carregarSharp): Promise<FotoAnalisada> {
  const sharp = await carregar();
  const reduzida = await reduzirParaAsContas(bytes, sharp);
  const { phash, layout } = await impressaoDigital(reduzida, sharp);
  let cinza: { data: Buffer; info: { width: number; height: number; channels: number } };
  try {
    cinza = await sharp(bytes, { failOn: 'error', limitInputPixels: PIXELS_DA_MINIATURA })
      .rotate()
      .resize({ width: LARGURA_DA_ANALISE, withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .greyscale()
      .raw()
      .toBuffer({ resolveWithObject: true });
  } catch {
    throw new FalhaDaImagem('nao_abre', true, 'o arquivo não abre como imagem');
  }
  const { width, height, channels } = cinza.info;
  const pixels = new Uint8Array(width * height);
  for (let i = 0; i < pixels.length; i++) pixels[i] = cinza.data[i * channels]!;
  const luz = luzDoCinza(pixels);
  const pedacos = phash ? pedacosDoPhash(phash) : null;
  if (!phash || !layout || !luz || !pedacos) throw new FalhaDaImagem('nao_abre', true, 'a imagem não deu as contas');
  return { phash, pedacos, layout, luzMedia: luz.media, luzClara: luz.clara, nitidez: comNitidez ? nitidezDoCinza(pixels, width, height) : null };
}
