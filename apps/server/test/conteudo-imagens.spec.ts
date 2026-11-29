import { describe, expect, it } from 'vitest';
import {
  contraste,
  deltaE,
  distanciaDoMapa,
  distanciaDoPhash,
  hexParaLab,
  hexParaRgb,
  juntarCores,
  juntarLeituras,
  type LinhaLida,
  mapaDeCores,
  nomeDaCor,
  paletaDosPixels,
  palavraValida,
  phashDoCinza,
  temPreco,
  textoDaArte,
  tintaLegivel,
} from '../src/conteudo/imagens.js';

// Plano de conteúdo, PC2, parte 1 (o raio-x das imagens; seção 5.2; D-PC-7), sem banco e sem rede: as contas de cada
// imagem sobre os pixels e sobre o que a leitura de texto devolve. A paleta (as cores juntadas em Lab, com a parte da
// área), o pHash e o mapa de cores (a impressão digital), a grade do texto na arte, o preço escrito pelo padrão do Real,
// o nome da cor e o contraste.

/** Pixels RGB: cada cor com a quantidade, com um ruído pequeno e fixo (como a compressão de uma foto). */
function pixels(cores: Array<[string, number]>): Uint8Array {
  const saida: number[] = [];
  let k = 0;
  for (const [hex, n] of cores) {
    const rgb = hexParaRgb(hex)!;
    for (let i = 0; i < n; i++, k++) {
      const ruido = (k % 5) - 2;
      saida.push(...rgb.map((v) => Math.max(0, Math.min(255, v + ruido))));
    }
  }
  return Uint8Array.from(saida);
}

const palavra = (texto: string, x0: number, y0: number, x1: number, y1: number, confianca = 90) => ({ texto, confianca, caixa: { x0, y0, x1, y1 } });

describe('a paleta de uma imagem', () => {
  it('as cores juntadas, as maiores primeiro, com a parte da área', () => {
    const p = paletaDosPixels(pixels([['#1c1a17', 600], ['#c8232c', 300], ['#f2b233', 95], ['#2e7d32', 5]]));
    // O verde com 0,5% da área fica de fora (menos de 1%).
    expect(p.map((c) => c.weight)).toEqual([0.6, 0.3, 0.095]);
    expect(deltaE(hexParaLab(p[0]!.hex), hexParaLab('#1c1a17'))).toBeLessThan(3);
    expect(deltaE(hexParaLab(p[1]!.hex), hexParaLab('#c8232c'))).toBeLessThan(3);
    expect(deltaE(hexParaLab(p[2]!.hex), hexParaLab('#f2b233'))).toBeLessThan(3);
  });

  it('no máximo 6 cores; nenhuma sem pixel', () => {
    const muitas = pixels(['#000000', '#ffffff', '#ff0000', '#00ff00', '#0000ff', '#ffff00', '#00ffff', '#ff00ff'].map((h) => [h, 100] as [string, number]));
    expect(paletaDosPixels(muitas)).toHaveLength(6);
    expect(paletaDosPixels(new Uint8Array(0))).toEqual([]);
  });

  it('as cores parecidas (ΔE abaixo de 15) viram uma; as distantes, não', () => {
    const parecidas = juntarCores([
      { r: 200 * 10, g: 35 * 10, b: 44 * 10, n: 10 },
      { r: 205 * 5, g: 40 * 5, b: 48 * 5, n: 5 },
      { r: 242 * 3, g: 178 * 3, b: 51 * 3, n: 3 },
    ]);
    expect(parecidas.map((g) => g.n)).toEqual([15, 3]);
  });
});

describe('a impressão digital', () => {
  const cinza = (f: (x: number, y: number) => number) => Uint8Array.from({ length: 32 * 32 }, (_, i) => f(i % 32, Math.floor(i / 32)));
  const degrade = cinza((x, y) => (x * 4 + y * 3) % 256);

  it('o pHash: a mesma imagem dá o mesmo; a invertida fica longe; o que não é pHash vale 64', () => {
    const a = phashDoCinza(degrade)!;
    expect(a).toMatch(/^[0-9a-f]{16}$/);
    expect(distanciaDoPhash(a, phashDoCinza(degrade)!)).toBe(0);
    const invertida = phashDoCinza(cinza((x, y) => 255 - ((x * 4 + y * 3) % 256)))!;
    expect(distanciaDoPhash(a, invertida)).toBeGreaterThanOrEqual(32);
    expect(phashDoCinza(new Uint8Array(10))).toBeNull();
    expect(distanciaDoPhash(a, 'xyz')).toBe(64);
  });

  it('o mapa de cores: 16 quadros em 96 letras; o mesmo dá zero, o claro contra o escuro fica longe', () => {
    const escuro = mapaDeCores(pixels([['#1c1a17', 16]]))!;
    const claro = mapaDeCores(pixels([['#f4e9d8', 16]]))!;
    expect(escuro).toMatch(/^[0-9a-f]{96}$/);
    expect(distanciaDoMapa(escuro, escuro)).toBe(0);
    expect(distanciaDoMapa(escuro, claro)).toBeGreaterThan(60);
    expect(mapaDeCores(new Uint8Array(15))).toBeNull();
    expect(distanciaDoMapa(escuro, 'zz')).toBe(100);
  });
});

describe('o texto na arte', () => {
  it('a grade 6 × 6: o texto embaixo e o selo no alto à direita; a parte da arte e as linhas', () => {
    // A arte de 600 × 600: cada quadro tem 100 × 100.
    const linhas: LinhaLida[] = [
      { palavras: [palavra('Trio', 20, 520, 140, 580), palavra('08', 150, 520, 230, 580)] },
      { palavras: [palavra('R$', 420, 20, 480, 70), palavra('34,90', 490, 20, 590, 70)] },
    ];
    const t = textoDaArte(linhas, 600, 600);
    expect(t.grade).toBe(['000011', '000000', '000000', '000000', '000000', '111000'].join(''));
    expect(t.parte).toBe(13.9);
    expect(t.linhas).toBe(2);
    expect(t.preco).toBe(true);
  });

  it('a palavra com pouca confiança e o risco que a leitura acha na textura não contam', () => {
    expect(palavraValida(palavra('|', 0, 0, 10, 10))).toBe(false);
    expect(palavraValida(palavra('—', 0, 0, 10, 10))).toBe(false);
    expect(palavraValida(palavra('Promoção', 0, 0, 10, 10, 59))).toBe(false);
    expect(palavraValida(palavra('Promoção', 0, 0, 10, 10, 60))).toBe(true);
    const t = textoDaArte([{ palavras: [palavra('|', 0, 0, 600, 600), palavra('R$ 34,90', 0, 0, 600, 600, 30)] }], 600, 600);
    expect(t).toEqual({ grade: '0'.repeat(36), parte: 0, linhas: 0, preco: false });
  });

  it('as duas passadas da leitura: a palavra lida nas duas conta uma vez; a que só a segunda achou (o preço no selo) entra', () => {
    const primeira: LinhaLida[] = [{ palavras: [palavra('Trio', 20, 520, 140, 580), palavra('08', 150, 520, 230, 580)] }];
    const segunda: LinhaLida[] = [
      { palavras: [palavra('Trio', 22, 522, 141, 579), palavra('08', 151, 521, 229, 580)] },
      { palavras: [palavra('R$', 420, 20, 480, 70), palavra('34,90', 490, 20, 590, 70)] },
    ];
    const juntas = juntarLeituras(primeira, segunda);
    expect(juntas.map((l) => l.palavras.map((p) => p.texto))).toEqual([['Trio', '08'], ['R$', '34,90']]);
    expect(textoDaArte(juntas, 600, 600)).toMatchObject({ linhas: 2, preco: true });
    // A palavra de pouca confiança da primeira não esconde a boa da segunda.
    const fraca: LinhaLida[] = [{ palavras: [palavra('R$', 420, 20, 480, 70, 20)] }];
    expect(juntarLeituras(fraca, segunda.slice(1)).flatMap((l) => l.palavras.map((p) => p.texto))).toEqual(['R$', 'R$', '34,90']);
  });

  it('o cartaz: o texto cobre mais de um terço da arte', () => {
    const linhas = [100, 200, 300, 400].map((y) => ({ palavras: [palavra('FERIADO', 20, y, 580, y + 60)] }));
    expect(textoDaArte(linhas, 600, 600).parte).toBeGreaterThan(100 / 3);
  });

  it('o preço pelo padrão do Real: com o cifrão, com o S que a leitura troca, e com os centavos', () => {
    const l = (...textos: string[]): LinhaLida[] => [{ palavras: textos.map((t, i) => palavra(t, i * 10, 0, i * 10 + 9, 9)) }];
    expect(temPreco(l('R$', '34,90'))).toBe(true);
    expect(temPreco(l('R$34'))).toBe(true);
    expect(temPreco(l('SÓ', 'HOJE', 'RS', '15'))).toBe(true);
    expect(temPreco(l('por', '19,90'))).toBe(true);
    expect(temPreco(l('Abrimos', 'às', '18h'))).toBe(false);
    expect(temPreco(l('Trio', '08'))).toBe(false);
    expect(temPreco(l('1,5', 'kg'))).toBe(false);
    // O preço em palavras de pouca confiança não conta.
    expect(temPreco([{ palavras: [palavra('R$', 0, 0, 9, 9, 40), palavra('34,90', 10, 0, 19, 9, 40)] }])).toBe(false);
  });
});

describe('as cores em palavras e o contraste', () => {
  it('o nome da cor', () => {
    expect(
      Object.fromEntries(['#1c1a17', '#c8232c', '#f2b233', '#ffffff', '#f4e9d8', '#8a4b22', '#2e7d32', '#1565c0', '#808080'].map((h) => [h, nomeDaCor(h)])),
    ).toEqual({
      '#1c1a17': 'preto',
      '#c8232c': 'vermelho',
      '#f2b233': 'mostarda',
      '#ffffff': 'branco',
      '#f4e9d8': 'creme',
      '#8a4b22': 'marrom',
      '#2e7d32': 'verde',
      '#1565c0': 'azul',
      '#808080': 'cinza',
    });
  });

  it('o contraste (WCAG) e a tinta legível', () => {
    expect(contraste('#ffffff', '#000000')).toBeCloseTo(21, 5);
    expect(contraste('#ffffff', '#c8232c')).toBeCloseTo(5.63, 1);
    expect(contraste('#f2b233', '#c8232c')).toBeLessThan(4.5);
    expect(tintaLegivel('#c8232c')).toBe('#ffffff');
    expect(tintaLegivel('#f2b233')).toBe('#0b0d17');
  });
});
