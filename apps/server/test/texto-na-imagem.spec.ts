import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { lugarDoSimbolo, STORY_COM_TEXTO_EM_PE } from '@liame/contracts';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { imagemComSimbolo } from '../src/ai/midia-criada/simbolo.js';
import { caminhoDaLetra, lerLetra } from '../src/conteudo/letra-dos-modelos.js';
import { POPPINS_700_WOFF2_BASE64 } from '../src/conteudo/letra-poppins-700.js';
import {
  blocoDeTexto,
  caracteresSemDesenho,
  cartaoComTexto,
  foraDoStory,
  larguraDoTexto,
  letraDosModelos,
  STORY,
  storyComTexto,
  TextoForaDaImagem,
  TOPO_DA_FAIXA_COM_SIMBOLO,
  topoDaFaixaComSimbolo,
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

/** Conta os pixels de uma faixa de linhas (e, se dadas, só destas colunas) perto de uma cor (cada canal a até 40). */
async function contarCor(jpeg: Buffer, cor: string, linhaDe: number, linhaAte: number, colunaDe = 0, colunaAte = Infinity): Promise<number> {
  const { data, info } = await sharp(jpeg).raw().toBuffer({ resolveWithObject: true });
  const alvo = [1, 3, 5].map((i) => parseInt(cor.slice(i, i + 2), 16));
  let n = 0;
  for (let y = linhaDe; y < linhaAte; y++) {
    for (let x = colunaDe; x < Math.min(colunaAte, info.width); x++) {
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

  it('a fronteira de em pé é a constante comum com a prévia da tela (ERR-322): 1,6 cobre a tela; um pouco menos, não', async () => {
    expect(STORY_COM_TEXTO_EM_PE).toBe(1.6);
    expect((await storyComTexto(await fotoVerde(1000, 1600), 'Qual smash você pede hoje?', PALETA)).jeito).toBe('tela_cheia');
    expect((await storyComTexto(await fotoVerde(1000, 1590), 'Qual smash você pede hoje?', PALETA)).jeito).toBe('cartao');
  });

  it('na foto que cobre a tela com o símbolo de IA, a faixa fica abaixo dele, numa letra menor se preciso (ERR-325)', async () => {
    // O símbolo no 1080×1920 (D-A7-135): o pé em y 1248; a faixa começa pelo menos 8 px abaixo.
    const s = lugarDoSimbolo(STORY.largura, STORY.altura);
    expect([s.topo, s.lado, TOPO_DA_FAIXA_COM_SIMBOLO]).toEqual([1184, 64, 1256]);
    const foto = await fotoVerde(1080, 1920);
    const texto = 'Mande para um amigo que ama hambúrguer';
    // Sem o símbolo, as 3 linhas na letra grande sobem até a altura do símbolo (o caso do ERR-325).
    const sem = await storyComTexto(foto, texto, PALETA);
    expect(sem.jeito).toBe('tela_cheia');
    expect(await contarCor(sem.bytes, PALETA.faixa, s.topo, s.topo + s.lado)).toBeGreaterThan(10_000);
    // Com o símbolo, nada da faixa acima do topo permitido, e o texto inteiro numa letra menor.
    const com = await storyComTexto(foto, texto, PALETA, { comSimbolo: true });
    if (SAIDA) writeFileSync(join(SAIDA, 'story-com-simbolo.jpg'), com.bytes);
    expect(com.jeito).toBe('tela_cheia');
    expect(com.tamanho).toBeLessThan(sem.tamanho);
    expect(await contarCor(com.bytes, PALETA.faixa, STORY.livreEmCima, TOPO_DA_FAIXA_COM_SIMBOLO)).toBe(0);
    expect(await contarCor(com.bytes, PALETA.faixa, TOPO_DA_FAIXA_COM_SIMBOLO, STORY.altura - STORY.livreEmBaixo)).toBeGreaterThan(100_000);
    // O texto curto, em 2 linhas, continua na letra 76; a foto que não cobre a tela fica acima da faixa, com o símbolo nela.
    expect((await storyComTexto(foto, 'Qual smash você pede hoje?', PALETA, { comSimbolo: true })).tamanho).toBe(76);
    expect((await storyComTexto(await fotoVerde(1080, 1080), texto, PALETA, { comSimbolo: true })).tamanho).toBe(sem.tamanho);
    // Todo texto que a conferência aceita (até 80 letras, 3 linhas) cabe abaixo do símbolo: nunca "não cabe" na publicação.
    for (const t of ['Qual é o seu preferido? Responda aqui no Direct', 'Você já provou o smash duplo com cheddar? Conta aqui qual é o seu preferido!']) {
      expect(t.length).toBeLessThanOrEqual(80);
      expect(foraDoStory(t)).toBeNull();
      const r = await storyComTexto(foto, t, PALETA, { comSimbolo: true });
      expect(await contarCor(r.bytes, PALETA.faixa, STORY.livreEmCima, TOPO_DA_FAIXA_COM_SIMBOLO), t).toBe(0);
    }
  });

  it('na base mais alta que 9:16, a faixa desce com o pé do símbolo medido na própria foto, e o texto aceito continua cabendo (ERR-325)', async () => {
    // O pé do símbolo na tela depende da foto: o `cover` corta, no meio, o que sobra da altura. No 1080×1920, o pé em 1248
    // (o topo 1256); no 1080×2100, o corte de 90 px em cima leva o pé a 1275 (o topo 1283); na mídia do Graph (768×1376),
    // o pé em 1250 (o topo 1258); na base de 1080×3000, o teto: a faixa de 3 linhas na letra 44 (221 px) ainda cabe.
    expect(topoDaFaixaComSimbolo(1080, 1920)).toBe(TOPO_DA_FAIXA_COM_SIMBOLO);
    expect(topoDaFaixaComSimbolo(1080, 2100)).toBe(1283);
    expect(topoDaFaixaComSimbolo(768, 1376)).toBe(1258);
    expect(topoDaFaixaComSimbolo(1000, 1600)).toBe(TOPO_DA_FAIXA_COM_SIMBOLO);
    expect(topoDaFaixaComSimbolo(1080, 3000)).toBe(STORY.altura - STORY.livreEmBaixo - 221);
    // O caso do achado: a cópia com o chip de uma base 1080×2100, como a publicação a recebe. O chip na tela: a escala 1 e
    // o corte de 90 px em cima. Antes, a faixa parava no topo fixo do 1080×1920: o texto longo, em 3 linhas na letra 58,
    // subia a faixa até 1264 e cobria o pé do chip.
    const copia = await imagemComSimbolo(await fotoVerde(1080, 2100));
    const chip = { x: copia.esquerda, y: copia.topo - 90, lado: copia.lado };
    expect(chip).toEqual({ x: 951, y: 1211, lado: 64 });
    const longo = 'Você já provou o smash duplo com cheddar? Conta aqui qual é o seu preferido!';
    const r = await storyComTexto(copia.bytes, longo, PALETA, { comSimbolo: true });
    if (SAIDA) writeFileSync(join(SAIDA, 'story-com-simbolo-base-alta.jpg'), r.bytes);
    expect(r.jeito).toBe('tela_cheia');
    expect(await contarCor(r.bytes, PALETA.faixa, chip.y, chip.y + chip.lado, chip.x, chip.x + chip.lado)).toBe(0);
    expect(await contarCor(r.bytes, PALETA.faixa, STORY.livreEmCima, 1283)).toBe(0);
    expect(await contarCor(r.bytes, PALETA.faixa, 1283, STORY.altura - STORY.livreEmBaixo)).toBeGreaterThan(50_000);
    // As 3 linhas foram para uma letra menor que a 58 (a que subia a faixa até o chip).
    expect([r.linhas, r.tamanho < 58]).toEqual([3, true]);
    // O chip continua à vista: o escuro do corpo dele (12, 12, 16 a 72% sobre o verde).
    expect(await contarCor(r.bytes, '#09410c', chip.y, chip.y + chip.lado, chip.x, chip.x + chip.lado)).toBeGreaterThan(500);
    // Todo texto que a conferência aceita cabe abaixo do símbolo em cada medida em pé: o teto deixa a faixa de 3 linhas na
    // menor letra, e o texto aceito cabe nela (a conferência e o desenho não discordam, V74).
    const textos = ['Qual smash você pede hoje?', 'Mande para um amigo que ama hambúrguer', longo];
    for (const [largura, altura] of [[1080, 1920], [1080, 2100], [768, 1376], [1000, 1600], [1080, 3000]] as const) {
      const foto = await imagemComSimbolo(await fotoVerde(largura, altura));
      const topo = topoDaFaixaComSimbolo(largura, altura);
      for (const t of textos) {
        expect(foraDoStory(t), t).toBeNull();
        const s = await storyComTexto(foto.bytes, t, PALETA, { comSimbolo: true });
        expect(s.jeito).toBe('tela_cheia');
        expect(await contarCor(s.bytes, PALETA.faixa, STORY.livreEmCima, topo), `${largura}×${altura} · ${t}`).toBe(0);
      }
    }
  }, 60_000);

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
