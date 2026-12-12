import { appendFileSync } from 'node:fs';
import { contrasteDoSimbolo as contraste, lugarDoSimbolo, SIMBOLO_AMOSTRAS, SIMBOLO_GRADE, svgDoSimbolo } from '@liame/contracts';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { imagemComSimbolo } from '../src/ai/midia-criada/simbolo.js';
import { chaveDoSimbolo } from '../src/fotos/conferencia.js';
import { ArmazemNaMemoria } from '../src/imagens/armazem.js';

// O símbolo de IA em forma de chip (A7, W15g; D-A7-135 a D-A7-138; o P54 aprovado em 11/12/2026 com o chip): o desenho é do
// Liame (caminhos, sem fonte, sem nada de fora), o lugar no quadro segue a área segura de cada formato, e a cópia com o
// símbolo é MEDIDA nos bytes do JPEG que sai: o lugar, o lado, o que fica fora dele intacto e o contraste da letra com o
// corpo, do corpo com o fundo claro e do contorno com o fundo escuro (o chip escuro some no preto sem o contorno claro).

type Rgb = [number, number, number];
const BRANCO: Rgb = [255, 255, 255];
const PRETO: Rgb = [0, 0, 0];

async function quadro(largura: number, altura: number, fundo: Rgb): Promise<Buffer> {
  return sharp({ create: { width: largura, height: altura, channels: 3, background: { r: fundo[0], g: fundo[1], b: fundo[2] } } }).jpeg({ quality: 92 }).toBuffer();
}

/** Os pixels da imagem que saiu (RGB), lidos dos bytes do JPEG. */
async function pixels(jpeg: Buffer): Promise<{ largura: number; altura: number; em: (x: number, y: number) => Rgb }> {
  const { data, info } = await sharp(jpeg).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return {
    largura: info.width,
    altura: info.height,
    em: (x, y) => {
      const i = (Math.round(y) * info.width + Math.round(x)) * info.channels;
      return [data[i]!, data[i + 1]!, data[i + 2]!];
    },
  };
}

const perto = (a: Rgb, b: Rgb, folga: number) => a.every((v, i) => Math.abs(v - b[i]!) <= folga);
const claridade = (c: Rgb) => c[0] + c[1] + c[2];

/** O pixel mais claro de uma área da grade do desenho (o halo e o contorno são finos: o JPEG espalha um pouco). */
function maisClaro(em: (x: number, y: number) => Rgb, lugar: { lado: number; esquerda: number; topo: number }, x0: number, x1: number, y0: number, y1: number): Rgb {
  const s = lugar.lado / SIMBOLO_GRADE;
  let melhor: Rgb = [0, 0, 0];
  for (let y = Math.floor(lugar.topo + y0 * s); y <= Math.ceil(lugar.topo + y1 * s); y += 1) {
    for (let x = Math.floor(lugar.esquerda + x0 * s); x <= Math.ceil(lugar.esquerda + x1 * s); x += 1) {
      const c = em(x, y);
      if (claridade(c) > claridade(melhor)) melhor = c;
    }
  }
  return melhor;
}

describe('o símbolo de IA (chip)', () => {
  it('o desenho é do Liame: caminhos e círculos, as letras sem fonte, dois terminais por lado, nada de fora', () => {
    const svg = svgDoSimbolo(64);
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">')).toBe(true);
    expect(svg).not.toMatch(/<text|<image|href=|url\(|font/);
    // 8 pontos de terminal (2 por lado), cada um com o halo e o miolo.
    expect(svg.match(/<circle /g)?.length).toBe(16);
    expect(svgDoSimbolo(40)).toContain('width="40" height="40"');
  });

  it('o lugar no quadro: no 9:16, a 6% da direita e com a borda de baixo nos 35% da base; no 1:1, a 4%; nunca menor que 40', () => {
    expect(lugarDoSimbolo(1080, 1920)).toEqual({ lado: 64, esquerda: 1080 - 65 - 64, topo: 1920 - 672 - 64 });
    expect(lugarDoSimbolo(1080, 1080)).toEqual({ lado: 64, esquerda: 1080 - 43 - 64, topo: 1080 - 43 - 64 });
    expect(lugarDoSimbolo(720, 1280)).toEqual({ lado: 42, esquerda: 720 - 43 - 42, topo: 1280 - 448 - 42 });
    expect(lugarDoSimbolo(600, 600).lado).toBe(40);
    // A borda de baixo nunca entra na faixa dos 35% da base no vertical (a legenda e os botões da rede).
    for (const [l, a] of [[1080, 1920], [720, 1280], [1440, 2560]] as const) {
      const g = lugarDoSimbolo(l, a);
      expect(g.topo + g.lado).toBeLessThanOrEqual(Math.round(a * 0.65));
    }
  });

  it.each([
    ['9:16 no fundo branco', 1080, 1920, BRANCO],
    ['9:16 no fundo preto', 1080, 1920, PRETO],
    ['1:1 no fundo branco', 1080, 1080, BRANCO],
    ['1:1 no fundo preto', 1080, 1080, PRETO],
  ] as const)('a cópia com o símbolo, medida nos bytes (%s)', async (_nome, largura, altura, fundo) => {
    const original = await quadro(largura, altura, [...fundo] as Rgb);
    const r = await imagemComSimbolo(original);
    // O JPEG que sai tem o tamanho do original e o símbolo no lugar do formato.
    expect(r.bytes.subarray(0, 3).toString('hex')).toBe('ffd8ff');
    const lugar = lugarDoSimbolo(largura, altura);
    expect({ lado: r.lado, esquerda: r.esquerda, topo: r.topo, largura: r.largura, altura: r.altura }).toEqual({ ...lugar, largura, altura });
    const p = await pixels(r.bytes);
    expect([p.largura, p.altura]).toEqual([largura, altura]);
    const s = lugar.lado / SIMBOLO_GRADE;
    const naGrade = (g: { x: number; y: number }): Rgb => p.em(lugar.esquerda + g.x * s, lugar.topo + g.y * s);

    // Fora do símbolo, a imagem fica como estava (à esquerda, acima, abaixo e longe dele).
    for (const [x, y] of [
      [lugar.esquerda - 4, lugar.topo + lugar.lado / 2],
      [lugar.esquerda + lugar.lado / 2, lugar.topo - 4],
      [lugar.esquerda + lugar.lado / 2, lugar.topo + lugar.lado + 3],
      [largura / 2, altura / 2],
      [10, 10],
    ] as const) {
      expect(perto(p.em(x, y), [...fundo] as Rgb, 8), `fora do símbolo em ${x},${y}: ${p.em(x, y)}`).toBe(true);
    }

    const letra = naGrade(SIMBOLO_AMOSTRAS.letra);
    const corpo = naGrade(SIMBOLO_AMOSTRAS.corpo);
    const contorno = maisClaro(p.em, lugar, 11, 13, 30, 34);
    const terminal = naGrade(SIMBOLO_AMOSTRAS.terminal);
    const halo = maisClaro(p.em, lugar, 22, 24.5, 7, 11);
    const medidas = {
      letra_corpo: contraste(letra, corpo),
      corpo_fundo: contraste(corpo, [...fundo]),
      contorno_fundo: contraste(contorno, [...fundo]),
      terminal_fundo: contraste(terminal, [...fundo]),
      halo_fundo: contraste(halo, [...fundo]),
    };
    // As medidas vão para um arquivo quando pedido (o relatório da entrega cita os números medidos).
    const arquivo = process.env.LIAME_MEDIDAS_DO_SIMBOLO;
    if (arquivo) {
      const numeros = Object.fromEntries(Object.entries(medidas).map(([k, v]) => [k, Number(v.toFixed(2))]));
      appendFileSync(arquivo, `${JSON.stringify({ caso: _nome, lugar, letra, corpo, contorno, terminal, halo, medidas: numeros })}\n`);
    }

    // A letra sobre o corpo: no claro, como a pílula do P54 (8,03:1); no escuro, 19,93:1. O JPEG tira um pouco.
    expect(medidas.letra_corpo).toBeGreaterThanOrEqual(fundo === BRANCO ? 7 : 15);
    if (fundo === BRANCO) {
      // No claro, o corpo escuro e o miolo dos terminais aparecem (no mínimo 4,5:1, o texto do WCAG).
      expect(medidas.corpo_fundo).toBeGreaterThanOrEqual(4.5);
      expect(medidas.terminal_fundo).toBeGreaterThanOrEqual(4.5);
    } else {
      // No escuro, o corpo some (por isso o contorno e o halo claros): eles aparecem, no mínimo 3:1 (o de objeto do WCAG).
      expect(medidas.contorno_fundo).toBeGreaterThanOrEqual(3);
      expect(medidas.halo_fundo).toBeGreaterThanOrEqual(3);
    }
  });

  it('a cópia fica ao lado do original, com a chave que o armazenamento aceita (V181)', async () => {
    const E = '0194a1b2-0000-7000-8000-000000000001';
    const M = '0194a1b2-0000-7000-8000-000000000002';
    const ID = '0194a1b2-0000-7000-8000-000000000003';
    const foto = `t/${E}/b/${M}/foto_produto/${ID}.jpg`;
    expect(chaveDoSimbolo(foto)).toBe(`t/${E}/b/${M}/foto_produto/${ID}-ia.jpg`);
    expect(chaveDoSimbolo(`t/${E}/b/${M}/video/${ID}.mp4`)).toBe(`t/${E}/b/${M}/video/${ID}-ia.mp4`);
    expect(chaveDoSimbolo(`t/${E}/b/${M}/video/${ID}.mov`)).toBe(`t/${E}/b/${M}/video/${ID}-ia.mp4`);
    const armazem = new ArmazemNaMemoria();
    await armazem.gravar(chaveDoSimbolo(foto), Buffer.from('a'));
    await armazem.gravar(chaveDoSimbolo(`t/${E}/b/${M}/video/${ID}.mov`), Buffer.from('a'), 'video/mp4');
    // Outro final não passa (o armazenamento recusa a chave fora da lista).
    await expect(armazem.gravar(`t/${E}/b/${M}/foto_produto/${ID}-ib.jpg`, Buffer.from('a'))).rejects.toThrow();
  });

  it('a imagem sem medida não ganha símbolo', async () => {
    await expect(imagemComSimbolo(Buffer.from('não é imagem'))).rejects.toThrow();
  });
});
