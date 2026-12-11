import { MODEL_INK, MODEL_MIN_CONTRAST, modelContrast } from '@liame/contracts';
import type SharpDoPacote from 'sharp';
import { prefixoDaMarca } from '../fotos/conferencia.js';
import { carregarSharp } from '../fotos/processar.js';
import { type ChaveDaClausula, CLAUSULAS } from '../policy/anuncio.js';

// A faixa da cláusula de advertência no pé da foto do anúncio de bebida (A4, X10, parte c; `plano-a4.md` §3.1, item 2;
// D-A4-51; P53, aprovado pelo dono em 07/12/2026). O código compõe a faixa numa CÓPIA da foto (a de Fotos fica como
// está): a frase da cláusula em caixa alta, a letra no papel da marca Liame sobre a tinta dela (#F4F2EC sobre #0B0D17, os
// tokens do P53, fixos porque fazem parte da imagem), centrada, com pelo menos 10% da altura da foto (o P53 usa 12%).
// O CONAR não fixa o tamanho na internet [NC]: os 10% vêm por analogia com o décimo da duração no vídeo.
//
// A letra é desenhada aqui, pixel a pixel, por uma fonte de bitmap própria (5 colunas por 7 linhas, mais o acento e a
// cauda do Ç): a imagem do servidor (bookworm-slim) não tem fonte instalada, e o texto em SVG sairia sem letra. Assim a
// faixa é a mesma em qualquer máquina, e o teste confere os pixels.

type Sharp = typeof SharpDoPacote;

/** O fundo da faixa: a tinta da marca Liame (a mesma tinta escura dos modelos, `MODEL_INK`). */
export const TINTA_DA_FAIXA = MODEL_INK;
/** A letra da faixa: o papel da marca Liame. */
export const PAPEL_DA_FAIXA = '#f4f2ec';
/** A faixa ocupa pelo menos 10% da altura da foto (D-A4-51); o desenho usa 12%, como o P53. */
export const PARTE_MINIMA_DA_FAIXA = 0.1;
export const PARTE_DA_FAIXA = 0.12;
/** Acima disto a faixa cobriria a foto: a foto baixa ou estreita demais não leva a faixa (a campanha não nasce). */
export const PARTE_MAXIMA_DA_FAIXA = 0.35;
/** A letra mede uns 3,1% da largura da foto (a do P53: 4,4% de corpo, em caixa alta). */
const LETRA_NA_LARGURA = 0.031;
/** A margem de cada lado (4% da largura) e a de cima e de baixo (1,6%), como o P53. */
const MARGEM_DOS_LADOS = 0.04;
const MARGEM_DE_CIMA = 0.016;
/** Cada ponto da fonte vira um quadrado de pelo menos 2 px. */
const ESCALA_MINIMA = 2;

/** O contraste da letra sobre a faixa (WCAG; a mesma conta dos modelos do Liame): 17,3:1. */
export const contrasteDaFaixa = (): number => modelContrast(PAPEL_DA_FAIXA, TINTA_DA_FAIXA);

/** A frase da faixa: a da cláusula, sem o ponto final (como o P53 mostra); a do texto do anúncio leva o ponto. */
export function textoDaFaixa(c: ChaveDaClausula): string {
  const frase = CLAUSULAS[c];
  return frase.endsWith('.') ? frase.slice(0, -1) : frase;
}

// ------------------------------------------------------------ a fonte de bitmap

/**
 * As letras, 7 linhas de 5 pontos (`#` aceso), na caixa alta. A célula de cada letra tem 12 linhas: 2 do acento, 1 de
 * folga, as 7 da letra e 2 da cauda (a do Ç e a da vírgula).
 */
const CORPO: Readonly<Record<string, readonly string[]>> = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.####'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['.###.', '..#..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  J: ['..###', '...#.', '...#.', '...#.', '...#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '#.#.#', '.#.#.'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  ',': ['..', '..', '..', '..', '..', '##', '##'],
  '.': ['..', '..', '..', '..', '..', '##', '##'],
  ' ': ['...', '...', '...', '...', '...', '...', '...'],
};

const AGUDO = ['...#.', '..#..'] as const;
const TIL = ['.##.#', '#..#.'] as const;

/** As letras com acento ou cauda das 6 frases (e as vizinhas): a letra de base, o acento por cima e a cauda por baixo. */
const MARCADAS: Readonly<Record<string, { base: string; acento?: readonly [string, string]; cauda?: readonly [string, string] }>> = {
  Á: { base: 'A', acento: AGUDO },
  É: { base: 'E', acento: AGUDO },
  Í: { base: 'I', acento: AGUDO },
  Ó: { base: 'O', acento: AGUDO },
  Ú: { base: 'U', acento: AGUDO },
  Ã: { base: 'A', acento: TIL },
  Õ: { base: 'O', acento: TIL },
  Ç: { base: 'C', cauda: ['..#..', '.##..'] },
  ',': { base: ',', cauda: ['.#', '#.'] },
};

/** As linhas da célula: acento (0–1), folga (2), letra (3–9), cauda (10–11). */
export const LINHAS_DA_CELULA = 12;
const INICIO_DO_CORPO = 3;
const INICIO_DA_CAUDA = 10;

/** A célula de um caractere (12 linhas da mesma largura), ou nula quando a fonte não tem o caractere. */
export function celulaDoCaractere(ch: string): string[] | null {
  const marcada = MARCADAS[ch];
  const corpo = CORPO[marcada?.base ?? ch];
  if (!corpo) return null;
  const largura = corpo[0]!.length;
  const vazia = '.'.repeat(largura);
  const celula = Array.from({ length: LINHAS_DA_CELULA }, () => vazia);
  for (const [i, l] of corpo.entries()) celula[INICIO_DO_CORPO + i] = l;
  for (const [i, l] of (marcada?.acento ?? []).entries()) celula[i] = l;
  for (const [i, l] of (marcada?.cauda ?? []).entries()) celula[INICIO_DA_CAUDA + i] = l;
  return celula;
}

/** A largura do texto, em pontos da fonte: as letras e um ponto de espaço entre elas. Nula com caractere fora da fonte. */
export function larguraEmPontos(texto: string): number | null {
  let total = 0;
  const caracteres = Array.from(texto);
  for (const ch of caracteres) {
    const c = celulaDoCaractere(ch);
    if (!c) return null;
    total += c[0]!.length;
  }
  return total + Math.max(0, caracteres.length - 1);
}

// ------------------------------------------------------------ o desenho (puro)

export interface DesenhoDaFaixa {
  /** A linha da foto onde a faixa começa, e a altura dela, em pixels. */
  topo: number;
  alturaDaFaixa: number;
  /** Quantos pixels tem cada ponto da fonte. */
  escala: number;
  /** As linhas do texto, com o canto de cima à esquerda da célula de cada uma, em pixels. */
  linhas: Array<{ texto: string; x: number; y: number }>;
}

/** As duas linhas mais parecidas no tamanho, cortando num espaço; nula quando a frase não tem espaço. */
function emDuasLinhas(texto: string): [string, string] | null {
  const palavras = texto.split(' ');
  let melhor: [string, string] | null = null;
  let maior = Number.POSITIVE_INFINITY;
  for (let i = 1; i < palavras.length; i++) {
    const par: [string, string] = [palavras.slice(0, i).join(' '), palavras.slice(i).join(' ')];
    const m = Math.max(larguraEmPontos(par[0]) ?? Number.POSITIVE_INFINITY, larguraEmPontos(par[1]) ?? Number.POSITIVE_INFINITY);
    if (m < maior) [melhor, maior] = [par, m];
  }
  return melhor;
}

/**
 * Onde a faixa e a frase entram numa foto de `largura` × `altura`: a letra de uns 3,1% da largura, numa linha ou em duas
 * (cortando num espaço), centrada; a faixa com 12% da altura, ou mais quando o texto pede, e nunca mais de 35%. Nula
 * quando a frase não cabe (a foto baixa ou estreita demais) ou tem caractere fora da fonte.
 */
export function desenhoDaFaixa(largura: number, altura: number, c: ChaveDaClausula): DesenhoDaFaixa | null {
  if (!Number.isInteger(largura) || !Number.isInteger(altura) || largura < 1 || altura < 1) return null;
  const texto = textoDaFaixa(c);
  const umaLinha = larguraEmPontos(texto);
  if (umaLinha === null) return null;
  const duas = emDuasLinhas(texto);
  const arranjos: string[][] = duas ? [[texto], duas] : [[texto]];
  const util = largura - 2 * Math.round(largura * MARGEM_DOS_LADOS);
  const margemDeCima = Math.round(largura * MARGEM_DE_CIMA);
  const alvo = Math.max(ESCALA_MINIMA, Math.round((largura * LETRA_NA_LARGURA) / 7));
  for (let escala = alvo; escala >= ESCALA_MINIMA; escala--) {
    for (const linhas of arranjos) {
      const larguras = linhas.map((l) => larguraEmPontos(l)!);
      if (Math.max(...larguras) * escala > util) continue;
      const alturaDoTexto = linhas.length * LINHAS_DA_CELULA * escala;
      const alturaDaFaixa = Math.max(Math.ceil(altura * PARTE_DA_FAIXA), alturaDoTexto + 2 * margemDeCima);
      if (alturaDaFaixa > altura * PARTE_MAXIMA_DA_FAIXA) continue;
      const topo = altura - alturaDaFaixa;
      const inicio = topo + Math.floor((alturaDaFaixa - alturaDoTexto) / 2);
      return {
        topo,
        alturaDaFaixa,
        escala,
        linhas: linhas.map((l, i) => ({ texto: l, x: Math.floor((largura - larguras[i]! * escala) / 2), y: inicio + i * LINHAS_DA_CELULA * escala })),
      };
    }
  }
  return null;
}

const corEmRgb = (hex: string): [number, number, number] => [Number.parseInt(hex.slice(1, 3), 16), Number.parseInt(hex.slice(3, 5), 16), Number.parseInt(hex.slice(5, 7), 16)];

/** Pinta a faixa e a frase nos pixels crus (RGB, linha a linha), no lugar. */
export function pintarFaixa(pixels: Buffer, largura: number, canais: number, d: DesenhoDaFaixa): void {
  if (canais < 3) throw new Error('a faixa pinta pixels em RGB');
  const altura = d.topo + d.alturaDaFaixa;
  const pintar = (x: number, y: number, [r, g, b]: [number, number, number]) => {
    const i = (y * largura + x) * canais;
    pixels[i] = r;
    pixels[i + 1] = g;
    pixels[i + 2] = b;
  };
  const tinta = corEmRgb(TINTA_DA_FAIXA);
  const papel = corEmRgb(PAPEL_DA_FAIXA);
  for (let y = d.topo; y < altura; y++) for (let x = 0; x < largura; x++) pintar(x, y, tinta);
  for (const linha of d.linhas) {
    let x0 = linha.x;
    for (const ch of Array.from(linha.texto)) {
      const celula = celulaDoCaractere(ch)!;
      for (const [l, fileira] of celula.entries()) {
        for (let col = 0; col < fileira.length; col++) {
          if (fileira[col] !== '#') continue;
          for (let dy = 0; dy < d.escala; dy++) for (let dx = 0; dx < d.escala; dx++) pintar(x0 + col * d.escala + dx, linha.y + l * d.escala + dy, papel);
        }
      }
      x0 += (celula[0]!.length + 1) * d.escala;
    }
  }
}

// ------------------------------------------------------------ a cópia da foto

/** A cópia da foto com a faixa, como foi gravada: os bytes (JPEG), as medidas e a parte da altura que a faixa ocupa. */
export interface FotoComFaixa {
  bytes: Buffer;
  largura: number;
  altura: number;
  /** A faixa em relação à altura da foto (0,12 no desenho de sempre; nunca abaixo de 0,10). */
  parte: number;
}

/**
 * A cópia da foto com a faixa: a foto de Fotos (já girada e em JPEG) aberta em RGB, a faixa pintada no pé e gravada de
 * novo em JPEG. Nula quando a foto não tem lugar para a faixa (`desenhoDaFaixa`). A original não muda.
 */
export async function fotoComFaixa(original: Buffer, c: ChaveDaClausula, carregar: () => Promise<Sharp> = carregarSharp): Promise<FotoComFaixa | null> {
  const sharp = await carregar();
  const { data, info } = await sharp(original, { failOn: 'error' }).rotate().toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const d = desenhoDaFaixa(info.width, info.height, c);
  if (!d) return null;
  pintarFaixa(data, info.width, info.channels, d);
  const bytes = await sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } })
    .jpeg({ quality: 90, mozjpeg: true })
    .toBuffer();
  return { bytes, largura: info.width, altura: info.height, parte: d.alturaDaFaixa / info.height };
}

/**
 * A chave da cópia com a faixa: ao lado das fotos da marca, em `anuncio/`, pelo id da campanha nova (sai junto quando a
 * marca ou a empresa é apagada). Fica guardada: é a prova do que foi à Meta. Em `anuncio/` o armazém só aceita
 * `{uuid}.jpg` (a cópia da miniatura do anúncio, A3 · I14, usa o id do criativo; o da campanha nova é outro UUID, nunca
 * o mesmo): com um sufixo no nome, a gravação recusava a chave e a campanha de bebida nunca nascia (ERR-300).
 */
export function chaveDaFotoComFaixa(tenantId: string, brandId: string, campanhaId: string): string {
  return `${prefixoDaMarca(tenantId, brandId)}anuncio/${campanhaId}.jpg`;
}

/** A faixa passa na conferência: pelo menos 10% da altura e o contraste de 4,5:1 ou mais (D-A4-51). */
export const faixaPassa = (parte: number, contraste: number): boolean => parte >= PARTE_MINIMA_DA_FAIXA && contraste >= MODEL_MIN_CONTRAST;
