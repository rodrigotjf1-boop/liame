// O raio-x das imagens, imagem por imagem (plano de conteúdo, PC2, parte 1; `plano-conteudo.md` §5.2 e §12; D-PC-7).
// Contas puras sobre os pixels que o sharp entrega e sobre o que a leitura de texto devolve: a paleta de cada imagem, a
// impressão digital (o pHash e o mapa de cores), onde há texto na arte e se há preço escrito. Sem banco, sem rede e sem
// IA. A medida que escolheu cada conta está no §12 do plano (29/11/2026): a paleta e o pHash escritos sobre o sharp, sem
// biblioteca a mais; o mapa de cores separa os modelos de arte melhor que o pHash sozinho (que fica para a mesma imagem
// de novo).

export type Lab = readonly [number, number, number];
/** Uma cor da imagem: o código e a parte da área (de 0 a 1). */
export type CorDaImagem = { hex: string; weight: number };

const linear = (c: number): number => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);

/** sRGB (0 a 255) em CIE Lab (D65). */
export function rgbParaLab(r: number, g: number, b: number): Lab {
  const R = linear(r);
  const G = linear(g);
  const B = linear(b);
  const x = (0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / 0.95047;
  const y = 0.2126729 * R + 0.7151522 * G + 0.072175 * B;
  const z = (0.0193339 * R + 0.119192 * G + 0.9503041 * B) / 1.08883;
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

const doisDigitos = (v: number): string => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');

export function rgbParaHex(r: number, g: number, b: number): string {
  return `#${doisDigitos(r)}${doisDigitos(g)}${doisDigitos(b)}`;
}

const HEXA = '0123456789abcdef';

/** O código `#rrggbb` (minúsculas ou maiúsculas) em RGB; nulo fora do formato. Conferido letra a letra, sem regex. */
export function hexParaRgb(hex: string): [number, number, number] | null {
  if (typeof hex !== 'string' || hex.length !== 7 || hex[0] !== '#') return null;
  const minusculo = hex.toLowerCase();
  for (let i = 1; i < 7; i++) if (!HEXA.includes(minusculo[i]!)) return null;
  return [parseInt(minusculo.slice(1, 3), 16), parseInt(minusculo.slice(3, 5), 16), parseInt(minusculo.slice(5, 7), 16)];
}

export function hexParaLab(hex: string): Lab {
  const rgb = hexParaRgb(hex) ?? [0, 0, 0];
  return rgbParaLab(rgb[0], rgb[1], rgb[2]);
}

/** A diferença entre duas cores (ΔE76, a distância em Lab). */
export function deltaE(a: Lab, b: Lab): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** O croma (o quanto a cor é viva) em Lab. */
export function croma(l: Lab): number {
  return Math.hypot(l[1], l[2]);
}

/** Duas cores com diferença abaixo disto são a mesma cor na paleta (ΔE76; a medida de 29/11/2026). */
export const LIMIAR_DA_COR = 15;
/** Quantas cores cada imagem guarda. */
export const CORES_POR_IMAGEM = 6;
/** A cor com menos que isto da área não entra na paleta da imagem. */
export const PARTE_MINIMA_DA_COR = 0.01;

type Grupo = { r: number; g: number; b: number; n: number; lab: Lab };

/**
 * Junta cores parecidas: cada entrada (a soma do RGB e o peso), da mais pesada para a mais leve, entra no grupo mais
 * perto abaixo do limiar, ou abre um grupo. O grupo recalcula a cor média a cada entrada. A mesma conta serve a cada
 * imagem (as caixas de pixels) e à marca (as cores de todas as imagens).
 */
export function juntarCores(entradas: ReadonlyArray<{ r: number; g: number; b: number; n: number }>, limiar = LIMIAR_DA_COR): Grupo[] {
  const grupos: Grupo[] = [];
  const ordenadas = [...entradas].filter((e) => e.n > 0).sort((a, b) => b.n - a.n);
  for (const e of ordenadas) {
    const lab = rgbParaLab(e.r / e.n, e.g / e.n, e.b / e.n);
    let melhor: Grupo | null = null;
    let menor = limiar;
    for (const g of grupos) {
      const d = deltaE(lab, g.lab);
      if (d < menor) {
        menor = d;
        melhor = g;
      }
    }
    if (melhor) {
      melhor.r += e.r;
      melhor.g += e.g;
      melhor.b += e.b;
      melhor.n += e.n;
      melhor.lab = rgbParaLab(melhor.r / melhor.n, melhor.g / melhor.n, melhor.b / melhor.n);
    } else {
      grupos.push({ r: e.r, g: e.g, b: e.b, n: e.n, lab });
    }
  }
  return grupos.sort((a, b) => b.n - a.n);
}

const tresCasas = (n: number): number => Math.round(n * 1000) / 1000;

/**
 * A paleta de uma imagem, pelos pixels RGB (3 canais por pixel; o sharp entrega a imagem reduzida a 48 px no lado
 * maior): as cores em caixas de 5 bits por canal, juntadas em Lab, as maiores primeiro, com a parte da área.
 */
export function paletaDosPixels(rgb: Uint8Array, maximo = CORES_POR_IMAGEM): CorDaImagem[] {
  const n = Math.floor(rgb.length / 3);
  if (n === 0) return [];
  const caixas = new Map<number, { r: number; g: number; b: number; n: number }>();
  for (let i = 0; i < n; i++) {
    const r = rgb[i * 3]!;
    const g = rgb[i * 3 + 1]!;
    const b = rgb[i * 3 + 2]!;
    const chave = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const c = caixas.get(chave);
    if (c) {
      c.r += r;
      c.g += g;
      c.b += b;
      c.n += 1;
    } else {
      caixas.set(chave, { r, g, b, n: 1 });
    }
  }
  return juntarCores([...caixas.values()])
    .map((g) => ({ hex: rgbParaHex(g.r / g.n, g.g / g.n, g.b / g.n), weight: tresCasas(g.n / n) }))
    .filter((c) => c.weight >= PARTE_MINIMA_DA_COR)
    .slice(0, maximo);
}

// ---------------------------------------------------------------- a impressão digital

/** O lado da imagem em cinza que o pHash lê (32 × 32). */
export const LADO_DO_PHASH = 32;
const COSSENOS = Array.from({ length: 8 }, (_, u) => Array.from({ length: LADO_DO_PHASH }, (_, x) => Math.cos(((2 * x + 1) * u * Math.PI) / (2 * LADO_DO_PHASH))));

/**
 * O pHash (64 bits, em 16 letras hexadecimais): a DCT da imagem em cinza 32 × 32, o bloco 8 × 8 das frequências baixas,
 * cada coeficiente acima da mediana dos 63 sem o da média vira 1. Nulo sem os 1.024 pixels.
 */
export function phashDoCinza(cinza: Uint8Array): string | null {
  const N = LADO_DO_PHASH;
  if (cinza.length !== N * N) return null;
  const coef: number[] = [];
  for (let u = 0; u < 8; u++) {
    for (let v = 0; v < 8; v++) {
      let s = 0;
      for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) s += cinza[y * N + x]! * COSSENOS[u]![x]! * COSSENOS[v]![y]!;
      coef.push(s);
    }
  }
  const mediana = [...coef.slice(1)].sort((a, b) => a - b)[31]!;
  let bits = 0n;
  for (const c of coef) bits = (bits << 1n) | (c > mediana ? 1n : 0n);
  return bits.toString(16).padStart(16, '0');
}

/** Quantos bits diferem entre dois pHash (0 = a mesma imagem; 64 = o oposto). O que não é pHash vale 64. */
export function distanciaDoPhash(a: string, b: string): number {
  if (!ehHex(a, 16) || !ehHex(b, 16)) return 64;
  let x = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let n = 0;
  while (x > 0n) {
    n += Number(x & 1n);
    x >>= 1n;
  }
  return n;
}

function ehHex(v: string, tamanho: number): boolean {
  if (typeof v !== 'string' || v.length !== tamanho) return false;
  for (const letra of v) if (!HEXA.includes(letra)) return false;
  return true;
}

/** Os quadros do mapa de cores (4 × 4). */
export const QUADROS_DO_MAPA = 16;

/**
 * O mapa de cores: a imagem em 4 × 4 quadros (o sharp reduz), a cor média de cada um em Lab, guardada em 3 bytes por
 * quadro (L × 2,55; a + 128; b + 128), 96 letras hexadecimais. Nulo sem os 16 quadros em RGB.
 */
export function mapaDeCores(rgb: Uint8Array): string | null {
  if (rgb.length !== QUADROS_DO_MAPA * 3) return null;
  let saida = '';
  for (let i = 0; i < QUADROS_DO_MAPA; i++) {
    const [l, a, b] = rgbParaLab(rgb[i * 3]!, rgb[i * 3 + 1]!, rgb[i * 3 + 2]!);
    saida += doisDigitos(l * 2.55) + doisDigitos(a + 128) + doisDigitos(b + 128);
  }
  return saida;
}

function quadrosDoMapa(mapa: string): Lab[] | null {
  if (!ehHex(mapa, QUADROS_DO_MAPA * 6)) return null;
  const quadros: Lab[] = [];
  for (let i = 0; i < QUADROS_DO_MAPA; i++) {
    const p = (k: number) => parseInt(mapa.slice(i * 6 + k * 2, i * 6 + k * 2 + 2), 16);
    quadros.push([p(0) / 2.55, p(1) - 128, p(2) - 128]);
  }
  return quadros;
}

/** A diferença média entre dois mapas de cores (ΔE76 por quadro); o que não é mapa vale 100. */
export function distanciaDoMapa(a: string, b: string): number {
  const qa = quadrosDoMapa(a);
  const qb = quadrosDoMapa(b);
  if (!qa || !qb) return 100;
  let soma = 0;
  for (let i = 0; i < QUADROS_DO_MAPA; i++) soma += deltaE(qa[i]!, qb[i]!);
  return soma / QUADROS_DO_MAPA;
}

// ---------------------------------------------------------------- o texto na arte

export type CaixaDoTexto = { x0: number; y0: number; x1: number; y1: number };
/** Uma palavra que a leitura de texto achou: o texto (só em memória), a confiança (0 a 100) e a caixa em pixels. */
export type PalavraLida = { texto: string; confianca: number; caixa: CaixaDoTexto };
export type LinhaLida = { palavras: PalavraLida[] };

/** Abaixo disto, a palavra é ruído (a leitura acha "|" e "—" na textura da foto). */
export const CONFIANCA_MINIMA = 60;
/** A grade de onde fica o texto: 6 × 6 quadros. */
export const GRADE_DO_TEXTO = 6;
/** O quadro conta como "com texto" quando as palavras cobrem ao menos isto dele. */
export const COBERTURA_DO_QUADRO = 0.08;
/** Mais que isto da arte com texto: o texto cobre mais de um terço (o cartaz). */
export const UM_TERCO = 100 / 3;
/** O teto do texto de uma linha que a procura do preço lê (o resto da linha não interessa). */
const LINHA_MAX = 300;

const ALFANUMERICO = /[\p{L}\p{N}]/u;

/** A palavra vale: confiança mínima e ao menos uma letra ou um algarismo. */
export function palavraValida(p: PalavraLida): boolean {
  const texto = typeof p.texto === 'string' ? p.texto.trim().slice(0, 100) : '';
  return Number.isFinite(p.confianca) && p.confianca >= CONFIANCA_MINIMA && ALFANUMERICO.test(texto);
}

// O preço em reais escrito na arte: "R$ 34,90", "R$34", "RS 15" (a leitura troca o cifrão pelo S) ou "34,90".
const PRECO_COM_SIMBOLO = /R\s?[$S]\s?\d{1,4}/;
const PRECO_COM_CENTAVOS = /(?:^|\s)\d{1,4},\d{2}(?:$|\s)/;

/** Há preço escrito nas linhas lidas (o padrão do Real), linha por linha. */
export function temPreco(linhas: readonly LinhaLida[]): boolean {
  for (const l of linhas) {
    const texto = l.palavras
      .filter(palavraValida)
      .map((p) => p.texto.trim())
      .join(' ')
      .slice(0, LINHA_MAX);
    if (PRECO_COM_SIMBOLO.test(texto) || PRECO_COM_CENTAVOS.test(texto)) return true;
  }
  return false;
}

const areaDa = (c: CaixaDoTexto): number => Math.max(0, c.x1 - c.x0) * Math.max(0, c.y1 - c.y0);

/** A parte da caixa menor que a outra cobre (0 a 1): a mesma palavra lida nas duas passadas se cobre quase toda. */
function sobreposicao(a: CaixaDoTexto, b: CaixaDoTexto): number {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  if (w <= 0 || h <= 0) return 0;
  const menor = Math.min(areaDa(a), areaDa(b));
  return menor > 0 ? (w * h) / menor : 0;
}

/**
 * Junta as duas passadas da leitura de texto (a imagem como é, que acha a letra clara sobre a cor, e a invertida em
 * cinza, que acha a letra escura sobre o fundo claro, como o preço no selo): a palavra da segunda que cai em cima de uma
 * da primeira é a mesma e fica de fora; o resto entra como linha.
 */
export function juntarLeituras(primeira: readonly LinhaLida[], segunda: readonly LinhaLida[]): LinhaLida[] {
  const vistas = primeira.flatMap((l) => l.palavras.filter(palavraValida).map((p) => p.caixa));
  const juntas: LinhaLida[] = primeira.map((l) => ({ palavras: [...l.palavras] }));
  for (const l of segunda) {
    const novas = l.palavras.filter((p) => !vistas.some((c) => sobreposicao(c, p.caixa) >= 0.5));
    if (novas.length) juntas.push({ palavras: novas });
  }
  return juntas;
}

export type TextoDaArte = {
  /** A grade 6 × 6, linha por linha (1 = há texto no quadro). */
  grade: string;
  /** A parte da arte com texto (% dos quadros, uma casa). */
  parte: number;
  /** Quantas linhas com ao menos uma palavra válida. */
  linhas: number;
  preco: boolean;
};

/** Onde fica o texto, quanto da arte ele cobre e se há preço, pelas palavras válidas na imagem de `largura` × `altura`. */
export function textoDaArte(linhas: readonly LinhaLida[], largura: number, altura: number): TextoDaArte {
  const G = GRADE_DO_TEXTO;
  const cobertura = new Array<number>(G * G).fill(0);
  const lq = largura / G;
  const aq = altura / G;
  let comTexto = 0;
  for (const l of linhas) {
    const validas = l.palavras.filter(palavraValida);
    if (validas.length) comTexto += 1;
    for (const p of validas) {
      const x0 = Math.max(0, Math.min(largura, p.caixa.x0));
      const x1 = Math.max(0, Math.min(largura, p.caixa.x1));
      const y0 = Math.max(0, Math.min(altura, p.caixa.y0));
      const y1 = Math.max(0, Math.min(altura, p.caixa.y1));
      if (x1 <= x0 || y1 <= y0) continue;
      for (let linha = Math.floor(y0 / aq); linha <= Math.min(G - 1, Math.floor((y1 - 1e-9) / aq)); linha++) {
        for (let coluna = Math.floor(x0 / lq); coluna <= Math.min(G - 1, Math.floor((x1 - 1e-9) / lq)); coluna++) {
          const w = Math.min(x1, (coluna + 1) * lq) - Math.max(x0, coluna * lq);
          const h = Math.min(y1, (linha + 1) * aq) - Math.max(y0, linha * aq);
          if (w > 0 && h > 0) cobertura[linha * G + coluna]! += (w * h) / (lq * aq);
        }
      }
    }
  }
  const grade = cobertura.map((c) => (c >= COBERTURA_DO_QUADRO ? '1' : '0')).join('');
  const quadros = [...grade].filter((c) => c === '1').length;
  return { grade, parte: Math.round(((quadros * 100) / (G * G)) * 10) / 10, linhas: comTexto, preco: temPreco(linhas) };
}

// ---------------------------------------------------------------- as cores em palavras e o contraste

/**
 * O nome da cor em palavras, pelo Lab (para a tela e as frases; o código é a fonte): os neutros pela claridade, o resto
 * pelo ângulo da cor.
 */
export function nomeDaCor(hex: string): string {
  const lab = hexParaLab(hex);
  const [l, a, b] = lab;
  const c = croma(lab);
  if (c < 12) {
    if (l < 22) return 'preto';
    if (l > 80 && b > 4) return 'creme';
    if (l > 92) return 'branco';
    return l < 45 ? 'cinza escuro' : 'cinza';
  }
  const angulo = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  if (angulo < 50 || angulo >= 345) return l >= 70 ? 'rosa' : l < 30 ? 'vinho' : 'vermelho';
  if (angulo < 85) {
    if (l < 50) return 'marrom';
    return angulo < 70 ? 'laranja' : 'mostarda';
  }
  if (angulo < 115) return l < 50 ? 'marrom' : 'amarelo';
  if (angulo < 180) return 'verde';
  if (angulo < 315) return 'azul';
  return l >= 60 ? 'rosa' : 'roxo';
}

/** O branco e a tinta escura dos modelos do Liame (`packages/video-modelos`), as duas tintas legíveis. */
export const BRANCO = '#ffffff';
export const TINTA = '#0b0d17';
/** O contraste mínimo para texto (a regra de acessibilidade; D-PC-32). */
export const CONTRASTE_MINIMO = 4.5;

/** A luminância relativa (WCAG) de uma cor. */
export function luminancia(hex: string): number {
  const rgb = hexParaRgb(hex) ?? [0, 0, 0];
  return 0.2126 * linear(rgb[0]) + 0.7152 * linear(rgb[1]) + 0.0722 * linear(rgb[2]);
}

/** O contraste entre duas cores (de 1 a 21; WCAG). */
export function contraste(a: string, b: string): number {
  const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
}

/** A tinta legível sobre um fundo: o branco ou a tinta escura, a que contrastar mais. */
export function tintaLegivel(fundo: string): string {
  return contraste(BRANCO, fundo) >= contraste(TINTA, fundo) ? BRANCO : TINTA;
}
