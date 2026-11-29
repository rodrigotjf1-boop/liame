import type { ContentColorContrast } from './conteudo.js';

// O contraste dos modelos montados por código (plano de conteúdo, PC2; D-PC-32: o modelo nunca sai com texto ilegível),
// num lugar só. O servidor (a identidade proposta pelo raio-x, a confirmada e as cores que vão ao vídeo), o modelo do
// Remotion (`videoPalette`) e a tela (a gaveta da identidade, a prévia do modelo e a prévia do vídeo) usam estas funções,
// e por isso dizem e pintam a mesma coisa.
//
// A regra de cada papel com texto (a faixa e a pílula do preço): a cor da marca com a tinta pedida (o texto da marca
// sobre a faixa), se o par alcança 4,5:1; senão, a cor da marca com a tinta legível (o branco ou a tinta escura, a que
// contrastar mais); e, quando nem ela alcança 4,5:1 (as cores de meio-tom, perto do cinza #777777), o papel volta à cor
// de hoje do Liame (a faixa coral, a pílula âmbar), com a tinta escura. Só nesse papel: o resto segue com as cores da
// marca. A confirmação nunca é barrada por isso; a tela avisa com o número medido.

/** O branco e a tinta escura dos modelos do Liame: as duas tintas legíveis. */
export const MODEL_WHITE = '#ffffff';
export const MODEL_INK = '#0b0d17';
/** O contraste mínimo para texto (a regra de acessibilidade; D-PC-32). */
export const MODEL_MIN_CONTRAST = 4.5;
/** A cor de hoje do Liame em cada papel com texto (a mesma do modelo sem as cores da marca), com a tinta escura. */
export const MODEL_LIAME_ROLE = Object.freeze({ band: '#ff6b6b', highlight: '#ffc24b' });

const HEXA = '0123456789abcdef';

/** O `#rrggbb` (minúsculas ou maiúsculas) em RGB, conferido letra a letra, sem regex; fora do formato, o preto. */
function rgb(hex: string): [number, number, number] {
  if (typeof hex !== 'string' || hex.length !== 7 || hex[0] !== '#') return [0, 0, 0];
  const h = hex.toLowerCase();
  for (let i = 1; i < 7; i++) if (!HEXA.includes(h[i]!)) return [0, 0, 0];
  return [Number.parseInt(h.slice(1, 3), 16), Number.parseInt(h.slice(3, 5), 16), Number.parseInt(h.slice(5, 7), 16)];
}

const linear = (c: number): number => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

/** A luminância relativa (WCAG) de uma cor. */
export function modelLuminance(hex: string): number {
  const [r, g, b] = rgb(hex);
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/** O contraste entre duas cores, de 1 a 21 (WCAG), com o número cheio: é ele que decide se passa. */
export function modelContrast(a: string, b: string): number {
  const [x, y] = [modelLuminance(a), modelLuminance(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
}

/** A tinta legível sobre um fundo: o branco ou a tinta escura, a que contrastar mais. */
export function modelReadableInk(background: string): string {
  return modelContrast(MODEL_WHITE, background) >= modelContrast(MODEL_INK, background) ? MODEL_WHITE : MODEL_INK;
}

/**
 * O contraste para mostrar, com uma casa e cortado para baixo (4,48 vira 4,4, nunca 4,5): o número na tela não parece
 * passar quando não passa. Quem decide é sempre o número cheio (`modelContrast`).
 */
export function modelContrastOneDecimal(n: number): number {
  return Math.min(21, Math.max(1, Math.floor(n * 10 + 1e-9) / 10));
}

/**
 * O par que o modelo usa num papel com texto (`band`, a faixa; `highlight`, a pílula do preço): a cor e a tinta pedidas,
 * se alcançam 4,5:1; senão, a cor de hoje do Liame nesse papel, com a tinta escura (`liame`). A ÚNICA regra da volta à
 * cor do Liame: a lista do contraste (abaixo) e a paleta do vídeo (`videoPalette`) passam por aqui.
 */
export function modelLegibleOrLiame(role: 'band' | 'highlight', background: string, ink: string): { background: string; ink: string; liame: boolean } {
  if (modelContrast(ink, background) >= MODEL_MIN_CONTRAST) return { background, ink, liame: false };
  return { background: MODEL_LIAME_ROLE[role], ink: MODEL_INK, liame: true };
}

/**
 * O contraste de cada par que o modelo usa, como a identidade mostra e o vídeo pinta (D-PC-32): o texto sobre a faixa (o
 * texto da marca, se passa; senão, a tinta legível; e, se nem ela passa, a faixa do Liame) e o preço sobre o destaque (a
 * tinta legível; se ela não passa, a pílula do Liame). Os números com uma casa, cortados para baixo; `passes` e a decisão
 * pelo número cheio. Sem o aviso em palavras (`warning` nulo): o servidor escreve o dele com os nomes das cores, e a tela
 * escreve a linha dela pelos mesmos números.
 */
export function modelContrastPairs(colors: { text: string; band: string; highlight: string }): ContentColorContrast[] {
  const umaCasa = modelContrastOneDecimal;
  const texto = modelContrast(colors.text, colors.band);
  const textoPassa = texto >= MODEL_MIN_CONTRAST;
  const tintaDaFaixa = modelReadableInk(colors.band);
  const faixa = modelLegibleOrLiame('band', colors.band, textoPassa ? colors.text : tintaDaFaixa);
  const tintaDoPreco = modelReadableInk(colors.highlight);
  const preco = modelContrast(tintaDoPreco, colors.highlight);
  const pilula = modelLegibleOrLiame('highlight', colors.highlight, tintaDoPreco);
  return [
    {
      pair: 'texto_sobre_faixa',
      foreground: colors.text,
      background: colors.band,
      ratio: umaCasa(texto),
      passes: textoPassa,
      used: faixa.ink,
      used_background: faixa.background,
      used_ratio: umaCasa(modelContrast(faixa.ink, faixa.background)),
      ink: tintaDaFaixa,
      ink_ratio: umaCasa(modelContrast(tintaDaFaixa, colors.band)),
      warning: null,
    },
    {
      pair: 'preco_sobre_destaque',
      foreground: tintaDoPreco,
      background: colors.highlight,
      ratio: umaCasa(preco),
      passes: preco >= MODEL_MIN_CONTRAST,
      used: pilula.ink,
      used_background: pilula.background,
      used_ratio: umaCasa(modelContrast(pilula.ink, pilula.background)),
      ink: tintaDoPreco,
      ink_ratio: umaCasa(preco),
      warning: null,
    },
  ];
}
