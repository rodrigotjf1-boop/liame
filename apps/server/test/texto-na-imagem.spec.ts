import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { caminhoDaLetra, lerLetra } from '../src/conteudo/letra-dos-modelos.js';
import { POPPINS_700_WOFF2_BASE64 } from '../src/conteudo/letra-poppins-700.js';
import {
  blocoDeTexto,
  caracteresSemDesenho,
  cartaoComTexto,
  larguraDoTexto,
  letraDosModelos,
  STORY,
  storyComTexto,
  TextoForaDaImagem,
} from '../src/conteudo/texto-na-imagem.js';

// O texto na imagem (PC19, `docs/plano-conteudo.md` §19.8): a Poppins dos modelos lida do woff2 e desenhada como
// contorno, e o Story e o cartão do carrossel montados pelo código. Sem banco. Com a variável TEXTO_NA_IMAGEM_SAIDA (uma
// pasta), o teste grava as imagens para olhar.

const ARQUIVO = join(__dirname, '../../../packages/video-modelos/public/fontes/poppins-700.woff2');
const PALETA = { fundo: '#0B0D17', faixa: '#FFC24B', faixaTinta: '#0B0D17' };
const SAIDA = process.env.TEXTO_NA_IMAGEM_SAIDA;

/** Uma foto de uma cor só (verde), para separar a foto da faixa e do fundo pela cor. */
async function fotoVerde(largura: number, altura: number): Promise<Buffer> {
  return sharp({ create: { width: largura, height: altura, channels: 3, background: '#00C800' } }).jpeg().toBuffer();
}

/** Conta os pixels de uma faixa de linhas perto de uma cor (cada canal a até 40). */
async function contarCor(jpeg: Buffer, cor: string, linhaDe: number, linhaAte: number): Promise<number> {
  const { data, info } = await sharp(jpeg).raw().toBuffer({ resolveWithObject: true });
  const alvo = [1, 3, 5].map((i) => parseInt(cor.slice(i, i + 2), 16));
  let n = 0;
  for (let y = linhaDe; y < linhaAte; y++) {
    for (let x = 0; x < info.width; x++) {
      const p = (y * info.width + x) * info.channels;
      if (Math.abs(data[p]! - alvo[0]!) < 40 && Math.abs(data[p + 1]! - alvo[1]!) < 40 && Math.abs(data[p + 2]! - alvo[2]!) < 40) n++;
    }
  }
  return n;
}

describe('a letra dos modelos (o woff2 da Poppins)', () => {
  it('o base64 embutido é o mesmo arquivo dos modelos do vídeo', () => {
    expect(Buffer.from(POPPINS_700_WOFF2_BASE64, 'base64').equals(readFileSync(ARQUIVO))).toBe(true);
  });

  it('lê as medidas e desenha as letras do português, simples e compostas', () => {
    const l = lerLetra(readFileSync(ARQUIVO));
    expect(l.unidades).toBe(1000);
    expect(l.ascendente).toBeGreaterThan(0);
    expect(l.descendente).toBeLessThan(0);
    const o = l.desenho('o')!;
    expect(o.contornos).toHaveLength(2); // a volta de fora e o buraco
    expect(o.avanco).toBeGreaterThan(400);
    for (const c of 'áàâãéêíóôõúçÁÉÇ?!,.') {
      const d = l.desenho(c);
      expect(d, c).not.toBeNull();
      expect(d!.contornos.length, c).toBeGreaterThan(0);
    }
    // O "é" é o "e" com o acento: um contorno a mais, acima da altura do "e".
    const e = l.desenho('e')!;
    const eAgudo = l.desenho('é')!;
    expect(eAgudo.contornos.length).toBe(e.contornos.length + 1);
    const topo = (d: typeof e): number => Math.max(...d.contornos.flat().map((p) => p.y));
    expect(topo(eAgudo)).toBeGreaterThan(topo(e) + 100);
    expect(l.desenho(' ')!.contornos).toHaveLength(0);
    expect(l.desenho('😀')).toBeNull();
  });

  it('o caminho de uma letra fecha cada contorno e fica na escala pedida', () => {
    const l = letraDosModelos();
    const d = caminhoDaLetra(l.desenho('o')!, 10, 100, 0.05);
    expect(d.match(/M/g)).toHaveLength(2);
    expect(d.match(/Z/g)).toHaveLength(2);
    const numeros = d.match(/-?\d+(\.\d+)?/g)!.map(Number);
    expect(Math.max(...numeros)).toBeLessThan(140);
    expect(Math.min(...numeros)).toBeGreaterThan(-1);
  });
});

describe('o bloco de texto', () => {
  it('quebra pelas palavras no maior tamanho que cabe e diz o que a letra não desenha', () => {
    const b = blocoDeTexto('Qual é o seu preferido? Responda aqui no Direct', 856, [76, 64, 52], 3)!;
    expect(b.tamanho).toBe(76);
    expect(b.linhas.length).toBeGreaterThan(1);
    for (const linha of b.linhas) expect(larguraDoTexto(linha, b.tamanho)).toBeLessThanOrEqual(856);
    expect(b.linhas.join(' ')).toBe('Qual é o seu preferido? Responda aqui no Direct');
    expect(blocoDeTexto('Supercalifragilisticoexpialidocioso', 300, [76, 44], 3)).toBeNull();
    expect(caracteresSemDesenho('Oi 😀 tudo bem? 😀')).toEqual(['😀']);
    expect(caracteresSemDesenho('Mande para um amigo!')).toEqual([]);
  });
});

describe('o Story e o cartão com o texto', () => {
  it('a foto quadrada fica inteira na área livre, e a faixa logo acima dos 20% de baixo', async () => {
    const r = await storyComTexto(await fotoVerde(1080, 1080), 'Qual é o seu preferido? Responda aqui', PALETA);
    if (SAIDA) writeFileSync(join(SAIDA, 'story-cartao.jpg'), r.bytes);
    const meta = await sharp(r.bytes).metadata();
    expect([meta.width, meta.height, meta.format]).toEqual([1080, 1920, 'jpeg']);
    expect(r.jeito).toBe('cartao');
    // Nada da faixa nem da foto nas áreas de cima e de baixo, que o Instagram cobre.
    expect(await contarCor(r.bytes, PALETA.faixa, 0, STORY.livreEmCima)).toBe(0);
    expect(await contarCor(r.bytes, PALETA.faixa, STORY.altura - STORY.livreEmBaixo, STORY.altura)).toBe(0);
    expect(await contarCor(r.bytes, '#00C800', 0, STORY.livreEmCima)).toBe(0);
    expect(await contarCor(r.bytes, '#00C800', STORY.altura - STORY.livreEmBaixo, STORY.altura)).toBe(0);
    // A faixa existe, com as letras na tinta dentro dela.
    const faixa = await contarCor(r.bytes, PALETA.faixa, STORY.livreEmCima, STORY.altura - STORY.livreEmBaixo);
    expect(faixa).toBeGreaterThan(100_000);
    expect(await contarCor(r.bytes, '#00C800', STORY.livreEmCima, STORY.altura - STORY.livreEmBaixo)).toBeGreaterThan(500_000);
  });

  it('a foto em pé cobre a tela, e a faixa segue no mesmo lugar', async () => {
    const r = await storyComTexto(await fotoVerde(1080, 1920), 'Mande para um amigo que ama hambúrguer', PALETA);
    if (SAIDA) writeFileSync(join(SAIDA, 'story-tela-cheia.jpg'), r.bytes);
    expect(r.jeito).toBe('tela_cheia');
    expect(await contarCor(r.bytes, '#00C800', 0, STORY.livreEmCima)).toBeGreaterThan(200_000);
    expect(await contarCor(r.bytes, PALETA.faixa, STORY.altura - STORY.livreEmBaixo, STORY.altura)).toBe(0);
  });

  it('o texto com emoji, vazio ou que não cabe não vira imagem (quem chama segue sem ele)', async () => {
    const foto = await fotoVerde(800, 800);
    await expect(storyComTexto(foto, 'Bom dia 😀', PALETA)).rejects.toMatchObject({ motivo: 'letra_sem_caractere', caracteres: ['😀'] });
    await expect(storyComTexto(foto, '   ', PALETA)).rejects.toBeInstanceOf(TextoForaDaImagem);
    await expect(storyComTexto(foto, 'palavra '.repeat(40), PALETA)).rejects.toMatchObject({ motivo: 'nao_cabe' });
  });

  it('o cartão do carrossel cobre o 4:5 com o fundo e põe o texto no meio', async () => {
    const r = await cartaoComTexto(await fotoVerde(1024, 1024), 'Você sabia? O pão é assado todo dia, antes de a loja abrir', PALETA);
    if (SAIDA) writeFileSync(join(SAIDA, 'cartao.jpg'), r.bytes);
    const meta = await sharp(r.bytes).metadata();
    expect([meta.width, meta.height]).toEqual([1080, 1350]);
    expect(await contarCor(r.bytes, PALETA.faixa, 500, 850)).toBeGreaterThan(50_000);
    expect(await contarCor(r.bytes, PALETA.faixa, 0, 300)).toBe(0);
  });
});
