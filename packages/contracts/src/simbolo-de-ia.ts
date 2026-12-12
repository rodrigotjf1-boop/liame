// O símbolo de IA da mídia criada do zero (A7, W15g; D-A7-127, do dono; D-A7-135 a D-A7-139; o P54 aprovado em
// 11/12/2026 com o símbolo em forma de CHIP). Um desenho só, para a imagem (o `sharp` no servidor), o vídeo (a composição do
// `liame-render`) e a tela (a prévia): um quadrado arredondado com as letras "IA" no meio e dois terminais de circuito em
// cada lado (uma linha curta que termina num ponto). Desenhado do zero, em caminhos (nada de fonte: o desenho sai igual no
// `sharp`, no Chrome do `liame-render` e no navegador). A ideia genérica de um chip de IA; nada copiado de imagem de banco.
//
// As cores são as da pílula medida no P54: o corpo escuro a 72% com o contorno branco a 65% e a letra branca (8,0:1 sobre
// o branco e 19,9:1 sobre o preto, pela mistura do corpo). Os terminais ficam FORA do corpo, sobre a mídia: o miolo escuro
// a 72% com o halo branco a 65% em volta, para não sumir nem no fundo claro (o miolo) nem no escuro (o halo).

/** O lado do desenho (o `viewBox`): os números do caminho são nesta grade. */
export const SIMBOLO_GRADE = 64;

/** As cores (gravadas na mídia; as mesmas nos dois temas): RGB e a opacidade. */
export const SIMBOLO_CORES = {
  corpo: { rgb: [12, 12, 16] as const, opacidade: 0.72 },
  contorno: { rgb: [255, 255, 255] as const, opacidade: 0.65 },
  letra: { rgb: [255, 255, 255] as const, opacidade: 1 },
} as const;

/** O corpo do chip: o quadrado arredondado. */
const CORPO = { x: 12, y: 12, lado: 40, raio: 8, traco: 2.5 } as const;
/** Os terminais: dois por lado, a 6 do centro; a linha vai do corpo até o ponto. */
const TERMINAIS = { posicoes: [26, 38], ponta: 6, centroDoPonto: 4.8, raio: 3, traco: 3.2, halo: 1.8 } as const;

/** Os pontos de medida do desenho, na grade: o meio do "I", o corpo sem letra, o miolo e o halo de um ponto de terminal. */
export const SIMBOLO_AMOSTRAS = {
  letra: { x: 23, y: 32 },
  corpo: { x: 16.5, y: 47 },
  terminal: { x: 26, y: 4.8 },
  halo: { x: 26 - TERMINAIS.raio - TERMINAIS.halo / 2, y: 4.8 },
} as const;

const css = (c: { rgb: readonly number[] }) => `rgb(${c.rgb.join(',')})`;

/** Os caminhos dos 8 terminais (as linhas) e os centros dos pontos, nos quatro lados. */
function terminais(): { linhas: string; pontos: Array<{ x: number; y: number }> } {
  const fim = CORPO.x + CORPO.lado;
  const longe = SIMBOLO_GRADE - TERMINAIS.ponta;
  const longeDoPonto = SIMBOLO_GRADE - TERMINAIS.centroDoPonto;
  const linhas: string[] = [];
  const pontos: Array<{ x: number; y: number }> = [];
  for (const p of TERMINAIS.posicoes) {
    linhas.push(`M${p} ${CORPO.y}V${TERMINAIS.ponta}`, `M${p} ${fim}V${longe}`, `M${CORPO.x} ${p}H${TERMINAIS.ponta}`, `M${fim} ${p}H${longe}`);
    pontos.push({ x: p, y: TERMINAIS.centroDoPonto }, { x: p, y: longeDoPonto }, { x: TERMINAIS.centroDoPonto, y: p }, { x: longeDoPonto, y: p });
  }
  return { linhas: linhas.join(''), pontos };
}

/** As letras "IA" em caminhos (o "A" com o vão pelo `evenodd`), com 18 de altura e o traço de 4,5 a 5. */
const LETRAS = 'M20.5 23H25.5V41H20.5Z' + 'M27.6 41L33.2 23H38L43.6 41H38.6L37.5 37.4H33.7L32.6 41Z' + 'M34.4 33.6H36.8L35.6 29.7Z';

/**
 * O SVG do símbolo, com `lado` pixels de lado (o desenho escala inteiro). Só caminhos e grupos com opacidade: o `librsvg`
 * do `sharp` e o Chrome desenham igual.
 */
export function svgDoSimbolo(lado: number): string {
  const t = terminais();
  const { corpo, contorno, letra } = SIMBOLO_CORES;
  const pontos = (r: number) => t.pontos.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="${r}"/>`).join('');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${lado}" height="${lado}" viewBox="0 0 ${SIMBOLO_GRADE} ${SIMBOLO_GRADE}">` +
    // O halo dos terminais (branco a 65%, como o contorno), inteiro num grupo: a sobreposição da linha com o ponto não escurece.
    `<g opacity="${contorno.opacidade}" fill="${css(contorno)}" stroke="${css(contorno)}" stroke-linecap="round">` +
    `<path d="${t.linhas}" fill="none" stroke-width="${TERMINAIS.traco + 2 * TERMINAIS.halo}"/>${pontos(TERMINAIS.raio + TERMINAIS.halo)}</g>` +
    // O miolo dos terminais (o escuro do corpo).
    `<g opacity="${corpo.opacidade}" fill="${css(corpo)}" stroke="${css(corpo)}" stroke-linecap="round">` +
    `<path d="${t.linhas}" fill="none" stroke-width="${TERMINAIS.traco}"/>${pontos(TERMINAIS.raio)}</g>` +
    // O corpo e o contorno.
    `<rect x="${CORPO.x}" y="${CORPO.y}" width="${CORPO.lado}" height="${CORPO.lado}" rx="${CORPO.raio}" fill="${css(corpo)}" fill-opacity="${corpo.opacidade}"/>` +
    `<rect x="${CORPO.x}" y="${CORPO.y}" width="${CORPO.lado}" height="${CORPO.lado}" rx="${CORPO.raio}" fill="none" stroke="${css(contorno)}" stroke-opacity="${contorno.opacidade}" stroke-width="${CORPO.traco}"/>` +
    // As letras.
    `<path d="${LETRAS}" fill="${css(letra)}" fill-rule="evenodd"/>` +
    `</svg>`
  );
}

/** O lado mínimo do símbolo, em pixels (D-A7-135: nunca menos de 40). */
export const SIMBOLO_LADO_MINIMO = 40;
/** O lado do símbolo: 5,9% da largura do quadro (64 px em 1080). */
export const SIMBOLO_FRACAO_DA_LARGURA = 0.059;

export type LugarDoSimbolo = { lado: number; esquerda: number; topo: number };

/**
 * Onde o símbolo fica no quadro (D-A7-135), em pixels inteiros: no canto inferior direito da área segura. No vertical (o
 * 9:16 do Reels e do Story), a 6% da direita e com a borda de baixo nos 35% da base (a página de anúncios do Reels pede os
 * 35% da base livres; a legenda e os botões ficam ali). No resto (o 1:1 do feed), a 4% da direita e da base.
 */
export function lugarDoSimbolo(largura: number, altura: number): LugarDoSimbolo {
  const lado = Math.max(SIMBOLO_LADO_MINIMO, Math.round(SIMBOLO_FRACAO_DA_LARGURA * largura));
  const vertical = altura / largura >= 1.5;
  const direita = Math.round((vertical ? 0.06 : 0.04) * largura);
  const base = Math.round((vertical ? 0.35 : 0.04) * altura);
  return { lado, esquerda: Math.max(0, largura - direita - lado), topo: Math.max(0, altura - base - lado) };
}

/** A luminância relativa (WCAG 2.x) de uma cor RGB de 0 a 255. */
export function luminancia(rgb: readonly number[]): number {
  const [r, g, b] = rgb.slice(0, 3).map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** O contraste entre duas cores (de 1 a 21). */
export function contraste(a: readonly number[], b: readonly number[]): number {
  const [x, y] = [luminancia(a), luminancia(b)].sort((m, n) => n - m);
  return (x! + 0.05) / (y! + 0.05);
}

/** A cor com opacidade sobre um fundo (a mistura que aparece). */
export function misturar(cor: readonly number[], opacidade: number, fundo: readonly number[]): number[] {
  return [0, 1, 2].map((i) => cor[i]! * opacidade + fundo[i]! * (1 - opacidade));
}
