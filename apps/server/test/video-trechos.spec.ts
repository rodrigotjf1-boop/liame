import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BRAND_VIDEO_SEGMENTS } from '@liame/contracts';
import { RenderInternals } from '@remotion/renderer';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { medidasDoJpeg } from '../src/ai/imagens.js';
import { chaveDoVideo } from '../src/fotos/conferencia.js';
import { ArmazemNaMemoria, chaveDaMiniaturaDoTrecho, chavesDasMiniaturasDosTrechos, TRECHOS_DO_VIDEO_MAXIMOS } from '../src/imagens/armazem.js';
import { VideoQueNaoReduz } from '../src/video/redutor.js';
import {
  forcaEmDb,
  LeitorDeQuadros,
  LeitorDoSom,
  LIMIAR_DA_CENA,
  LIMIAR_DA_COR,
  lerTrechosDoVideo,
  type MedidasDoVideo,
  medidasDaAnalise,
  medidasDaMiniatura,
  medirVideo,
  MOVIMENTO_FORTE,
  notaDaCor,
  notaDaTroca,
  PONTA_DO_SOM_MS,
  SOM_FORTE_DB,
  SOM_MEDIO_DB,
  SOM_SILENCIO_DB,
  somPelaForca,
  TRECHO_MAXIMO_MS,
  TRECHOS_MAXIMOS,
  trechosDasMedidas,
} from '../src/video/trechos.js';
import { type CenaDoVideo, gerarVideo } from './helpers/videos-gerados.js';

// Os trechos de cada vídeo de Fotos (plano de conteúdo, PC3, parte 4; `plano-conteudo.md` §12.7): as contas de cada quadro
// e de cada janela de som, a regra dos trechos (os cortes, o curto que se junta, o longo que se divide, o teto, o som e o
// movimento) e o ffmpeg que vem com o Remotion lendo vídeos gerados (cores lisas e texturas, paradas e com a câmera
// andando, com e sem som): os trechos nos tempos certos, o som e o movimento certos, o vídeo de uma cena só, o sem som, o
// longo e o arquivo que não abre. O teste "a régua da cena" é a medida que escolheu o limiar (ele imprime os números).

const T = 'a8f3c3f8-6c2d-4f53-9d8c-6a1d2a0a4b10';
const B = '0c1b2a39-5d4e-4f60-8a71-b2c3d4e5f607';
const V = '7e6d5c4b-3a29-4180-9f7e-6d5c4b3a2918';

/** As medidas de um vídeo inventado: `n` quadros a 5 por segundo, com as notas e a mudança de cada um dados. */
function medidas(o: {
  n: number;
  cortes?: Record<number, number>;
  cores?: Record<number, number>;
  mudanca?: (k: number) => number;
  energias?: number[] | null;
  duracaoMs?: number;
}): MedidasDoVideo {
  const notas = Array.from({ length: o.n }, (_, k) => o.cortes?.[k] ?? 0);
  const notasDaCor = Array.from({ length: o.n }, (_, k) => o.cores?.[k] ?? 0);
  const mudancas = Array.from({ length: o.n }, (_, k) => (k === 0 ? 0 : (o.mudanca?.(k) ?? 0)));
  return { duracaoMs: o.duracaoMs ?? o.n * 200, fps: 5, notas, notasDaCor, mudancas, energias: o.energias === undefined ? null : o.energias };
}

describe('as contas de cada quadro e de cada janela de som', () => {
  it('a nota da troca é a do scdet: a menor entre a diferença e o quanto ela mudou; de 0 a 100', () => {
    expect(notaDaTroca(0, 40)).toBe(40);
    // A câmera que anda o tempo todo: a diferença é alta e constante, a nota fica baixa.
    expect(notaDaTroca(18, 20)).toBe(2);
    // Depois do pico, a diferença cai: a nota é a diferença (pequena).
    expect(notaDaTroca(40, 1)).toBe(1);
    expect(notaDaTroca(0, 250)).toBe(100);
  });

  it('os quadros em YUV 4:2:0 lidos em pedaços de qualquer tamanho: a diferença dos três planos e a parte da luz que mudou', () => {
    const l = new LeitorDeQuadros(4, 4);
    // 4 × 4 de luz + 2 × 2 de cada cor = 24 bytes por quadro.
    const q0 = new Uint8Array(24).fill(100);
    const q1 = new Uint8Array(24).fill(100);
    for (let i = 0; i < 8; i++) q1[i] = 200; // metade da luz muda 100 (acima do limiar de 10)
    for (let i = 8; i < 16; i++) q1[i] = 105; // a outra metade muda 5 (o ruído: não conta)
    const q2 = new Uint8Array(q1);
    const tudo = new Uint8Array([...q0, ...q1, ...q2]);
    for (const tamanho of [7, 5, 30]) for (let i = 0; i < tudo.length; i += tamanho) l.receber(tudo.subarray(i, i + tamanho));
    expect(l.quadros).toBe(9);
    // O par 0 → 1: a soma das diferenças é 8 × 100 + 8 × 5 = 840 em 24 bytes; sobre 256 e em %, a do scdet.
    const mafd = (840 * 100) / 24 / 256;
    expect(l.notas[1]).toBeCloseTo(mafd, 6);
    expect(l.mudancas[1]).toBe(0.5);
    // A cor: toda a luz trocou de faixa (100 → 200 e 100 → 105: de 8 em 8 níveis), as cores não; a média dos três planos.
    expect(l.notasDaCor[1]).toBeCloseTo(100 / 3, 6);
    // O par 1 → 2 (iguais): nada mudou.
    expect(l.notas[2]).toBe(0);
    expect(l.notasDaCor[2]).toBe(0);
    expect(l.mudancas[2]).toBe(0);
  });

  it('a nota da cor: o histograma igual dá 0; o de faixas sem nada em comum, 100', () => {
    const a = new Uint32Array(64);
    const b = new Uint32Array(64);
    a[3] = 16;
    a[40] = 4;
    a[60] = 4;
    expect(notaDaCor(a, a, 16, 4)).toBe(0);
    b[20] = 16;
    b[33] = 4;
    b[50] = 4;
    expect(notaDaCor(a, b, 16, 4)).toBe(100);
  });

  it('o WAV da saída padrão (o tamanho desconhecido, com o pedaço LIST antes): a energia de cada janela, em pedaços de qualquer tamanho', () => {
    const amostras = [16384, -16384, 16384, -16384, 0, 0, 0, 0, 32767, -32768];
    const dados = Buffer.alloc(amostras.length * 2);
    amostras.forEach((v, i) => dados.writeInt16LE(v, i * 2));
    const lista = Buffer.from('LIST\x04\x00\x00\x00INFO', 'latin1');
    const cab = Buffer.concat([Buffer.from('RIFF\xff\xff\xff\xffWAVEfmt ', 'latin1'), Buffer.from([16, 0, 0, 0, 1, 0, 1, 0, 0x80, 0x5d, 0, 0, 0, 0xbb, 0, 0, 2, 0, 16, 0]), lista, Buffer.from('data\xff\xff\xff\xff', 'latin1')]);
    const wav = Buffer.concat([cab, dados]);
    const s = new LeitorDoSom(4);
    for (let i = 0; i < wav.length; i += 3) s.receber(wav.subarray(i, i + 3));
    const e = s.terminar();
    expect(e).toHaveLength(3);
    expect(e[0]).toBeCloseTo(0.25, 6);
    expect(e[1]).toBe(0);
    expect(e[2]).toBeCloseTo(1, 3);
    expect(forcaEmDb(0.25)).toBe(-6);
    expect(forcaEmDb(0)).toBe(-120);
  });

  it('o som pela força: sem som abaixo de -60 dB (e sem a faixa), baixo até -40, médio até -23, forte a partir dele', () => {
    expect([SOM_SILENCIO_DB, SOM_MEDIO_DB, SOM_FORTE_DB]).toEqual([-60, -40, -23]);
    expect(somPelaForca(null)).toBe('sem_som');
    expect(somPelaForca(-60.1)).toBe('sem_som');
    expect(somPelaForca(-60)).toBe('baixo');
    expect(somPelaForca(-40.1)).toBe('baixo');
    expect(somPelaForca(-40)).toBe('medio');
    expect(somPelaForca(-23.1)).toBe('medio');
    expect(somPelaForca(-23)).toBe('forte');
    expect(somPelaForca(-3)).toBe('forte');
  });

  it('as medidas da cópia da análise (lado menor em 320, o menor não sobe) e da miniatura (lado maior em 240), sempre pares', () => {
    expect(medidasDaAnalise(1080, 1920)).toEqual({ largura: 320, altura: 568 });
    expect(medidasDaAnalise(3840, 2160)).toEqual({ largura: 568, altura: 320 });
    expect(medidasDaAnalise(240, 426)).toEqual({ largura: 240, altura: 426 });
    expect(medidasDaMiniatura(1080, 1920)).toEqual({ largura: 136, altura: 240 });
    expect(medidasDaMiniatura(1920, 1080)).toEqual({ largura: 240, altura: 136 });
    expect(medidasDaMiniatura(200, 100)).toEqual({ largura: 200, altura: 100 });
  });

  it('a chave da miniatura de cada trecho: ao lado do vídeo, de 1 a 100, e a guarda do armazenamento aceita só essas', async () => {
    expect(TRECHOS_DO_VIDEO_MAXIMOS).toBe(BRAND_VIDEO_SEGMENTS.max);
    expect(TRECHOS_MAXIMOS).toBe(BRAND_VIDEO_SEGMENTS.max);
    const video = chaveDoVideo(T, B, V, 'video/mp4');
    expect(chaveDaMiniaturaDoTrecho(video, 1)).toBe(`t/${T}/b/${B}/video/${V}-trecho-1.jpg`);
    expect(chaveDaMiniaturaDoTrecho(chaveDoVideo(T, B, V, 'video/quicktime'), 100)).toBe(`t/${T}/b/${B}/video/${V}-trecho-100.jpg`);
    expect(() => chaveDaMiniaturaDoTrecho(video, 0)).toThrow();
    expect(() => chaveDaMiniaturaDoTrecho(video, 101)).toThrow();
    expect(() => chaveDaMiniaturaDoTrecho(video, 1.5)).toThrow();
    expect(chavesDasMiniaturasDosTrechos(video)).toHaveLength(100);
    expect(chavesDasMiniaturasDosTrechos(video, 98)).toEqual([98, 99, 100].map((n) => chaveDaMiniaturaDoTrecho(video, n)));
    const m = new ArmazemNaMemoria();
    await m.gravar(chaveDaMiniaturaDoTrecho(video, 7), Buffer.from('x'));
    for (const fora of ['-trecho-0.jpg', '-trecho-01.jpg', '-trecho-101.jpg', '-trecho-7.png', '-trecho-.jpg', '-trechos-7.jpg']) {
      await expect(m.gravar(`t/${T}/b/${B}/video/${V}${fora}`, Buffer.from('x'))).rejects.toThrow('chave fora do formato');
    }
    // Só na pasta do vídeo: na das fotos, não.
    await expect(m.gravar(`t/${T}/b/${B}/foto_produto/${V}-trecho-1.jpg`, Buffer.from('x'))).rejects.toThrow('chave fora do formato');
  });
});

describe('a regra dos trechos', () => {
  it('os cortes nas trocas a partir do limiar, no meio dos dois quadros; abaixo do limiar, nada', () => {
    // 8 s a 5 quadros por segundo: as trocas entre os quadros 9 e 10 (1,9 s) e 24 e 25 (4,9 s); a de 4,9 abaixo do limiar.
    const t = trechosDasMedidas(medidas({ n: 40, cortes: { 10: 30, 25: LIMIAR_DA_CENA - 0.5, 30: LIMIAR_DA_CENA } }));
    expect(t.map((x) => [x.inicioMs, x.fimMs, x.comeca, x.nota])).toEqual([
      [0, 1900, 'inicio', null],
      [1900, 5900, 'cena', 30],
      [5900, 8000, 'cena', LIMIAR_DA_CENA],
    ]);
    expect(t.map((x) => x.posicao)).toEqual([1, 2, 3]);
  });

  it('a nota da cor também corta (a troca com a câmera andando); a nota do corte é a maior das duas', () => {
    const t = trechosDasMedidas(medidas({ n: 40, cortes: { 10: 3, 20: 12 }, cores: { 10: LIMIAR_DA_COR, 20: 5, 30: LIMIAR_DA_COR - 1 } }));
    expect(t.map((x) => [x.inicioMs, x.comeca, x.nota])).toEqual([
      [0, 'inicio', null],
      [1900, 'cena', LIMIAR_DA_COR],
      [3900, 'cena', 12],
    ]);
  });

  it('o trecho mais curto que 1 s se junta ao vizinho: sai o corte mais fraco em volta dele, o mais curto primeiro', () => {
    // Cortes em 1,9 s (40), 2,5 s (15) e 3,1 s (60): os trechos de 0,6 s saem; fica o de 3,1 s (o mais forte em volta).
    const t = trechosDasMedidas(medidas({ n: 40, cortes: { 10: 40, 13: 15, 16: 60 } }));
    expect(t.map((x) => [x.inicioMs, x.fimMs])).toEqual([
      [0, 1900],
      [1900, 3100],
      [3100, 8000],
    ]);
    // No começo do vídeo, o único corte em volta sai (0,3 s).
    expect(trechosDasMedidas(medidas({ n: 40, cortes: { 2: 90 } })).map((x) => [x.inicioMs, x.fimMs])).toEqual([[0, 8000]]);
    // Todo trecho fica com 1 s ou mais.
    const muitos = trechosDasMedidas(medidas({ n: 100, cortes: Object.fromEntries(Array.from({ length: 50 }, (_, i) => [i * 2 + 1, 20 + (i % 7)])) }));
    for (const x of muitos) expect(x.fimMs - x.inicioMs).toBeGreaterThanOrEqual(1000);
  });

  it('o trecho mais longo que 12 s se divide em partes iguais de até 10 s, cada corte puxado para a maior mudança a até 1 s', () => {
    // 26 s de uma cena só: 3 partes (pontos em 8,67 s e 17,33 s); uma mudança abaixo do limiar em 9,3 s puxa o primeiro.
    const t = trechosDasMedidas(medidas({ n: 130, cortes: { 47: 6 } }));
    expect(t.map((x) => [x.inicioMs, x.fimMs, x.comeca, x.nota])).toEqual([
      [0, 9300, 'inicio', null],
      [9300, 17300, 'tamanho', 6],
      [17300, 26000, 'tamanho', 0],
    ]);
    for (const x of t) expect(x.fimMs - x.inicioMs).toBeLessThanOrEqual(TRECHO_MAXIMO_MS);
    // O de 15 minutos parado: nenhum passa de 12 s, e cabe no teto.
    const longo = trechosDasMedidas(medidas({ n: 4500 }));
    expect(longo.length).toBe(90);
    for (const x of longo) expect(x.fimMs - x.inicioMs).toBeLessThanOrEqual(TRECHO_MAXIMO_MS);
  });

  it('com mais de 100 trechos, saem os cortes mais fracos', () => {
    // 15 minutos com troca a cada 1,4 s: 642 cortes; ficam os 99 mais fortes (100 trechos).
    const cortes = Object.fromEntries(Array.from({ length: 642 }, (_, i) => [(i + 1) * 7, 11 + ((i * 37) % 80)]));
    const t = trechosDasMedidas(medidas({ n: 4500, cortes }));
    expect(t).toHaveLength(TRECHOS_MAXIMOS);
    const notas = t.slice(1).map((x) => x.nota!);
    const ultimaQueFica = Object.values(cortes).sort((a, b) => b - a)[98]!;
    expect(Math.min(...notas)).toBe(ultimaQueFica);
  });

  it('o movimento é a parte da imagem que muda, na média dos pares dentro do trecho (sem o par do corte)', () => {
    const t = trechosDasMedidas(medidas({ n: 20, cortes: { 10: 50 }, mudanca: (k) => (k === 10 ? 1 : k < 10 ? 0.1 : 0.8) }));
    expect(t.map((x) => x.movimento)).toEqual([10, 80]);
    expect(t[1]!.movimento >= MOVIMENTO_FORTE).toBe(true);
  });

  it('o som: a força média das janelas de 100 ms dentro do trecho; sem a faixa, sem som e sem número', () => {
    // 4 s; a energia de 0,25 (-6 dB) até 1,9 s e 0,0001 (-40 dB) depois; o corte em 1,9 s.
    const energias = Array.from({ length: 40 }, (_, j) => (j < 19 ? 0.25 : 0.0001));
    const t = trechosDasMedidas(medidas({ n: 20, cortes: { 10: 50 }, energias }));
    expect(t.map((x) => [x.som, x.forcaDb])).toEqual([
      ['forte', -6],
      ['medio', -40],
    ]);
    // Uma janela forte no meio de um trecho baixo puxa a média (a energia, não os decibéis); as das pontas (0,2 s) não contam.
    const pico = trechosDasMedidas(medidas({ n: 20, energias: Array.from({ length: 40 }, (_, j) => (j === 5 ? 0.25 : j === 0 || j === 39 ? 1 : 0.0001)) }));
    expect(PONTA_DO_SOM_MS).toBe(200);
    expect(pico.map((x) => x.forcaDb)).toEqual([forcaEmDb((0.25 + 35 * 0.0001) / 36)]);
    const mudo = trechosDasMedidas(medidas({ n: 20, cortes: { 10: 50 } }));
    expect(mudo.map((x) => [x.som, x.forcaDb])).toEqual([
      ['sem_som', null],
      ['sem_som', null],
    ]);
  });

  it('o vídeo de uma cena só (até 12 s) é um trecho inteiro; sem duração nem quadros, nenhum', () => {
    expect(trechosDasMedidas(medidas({ n: 40 })).map((x) => [x.inicioMs, x.fimMs, x.comeca])).toEqual([[0, 8000, 'inicio']]);
    expect(trechosDasMedidas(medidas({ n: 0, duracaoMs: 0 }))).toEqual([]);
  });
});

// O binário de verdade (o do Remotion, o mesmo da imagem do `liame-render`), com os vídeos gerados.
const COR = (cor: string, segundos: number, som?: number): CenaDoVideo => ({ imagem: 'cor', cor, segundos, ...(som === undefined ? {} : { som }) });
const TEXTURA = (semente: number, cor: string, segundos: number, anda?: number): CenaDoVideo => ({ imagem: 'textura', cor, semente, segundos, ...(anda ? { anda } : {}) });

describe('o ffmpeg do Remotion lê os trechos de vídeos gerados', () => {
  let pasta = '';
  beforeAll(async () => {
    pasta = await mkdtemp(join(tmpdir(), 'liame-trechos-teste-'));
  });
  afterAll(async () => {
    if (pasta) await rm(pasta, { recursive: true, force: true });
  });

  it('a régua da cena: toda troca passa de um dos limiares; a câmera parada ou andando, de nenhum (a medida do §12.7)', async () => {
    // As trocas: cores de luz parecida (o vermelho e o azul), cores de luz diferente, a cor para a textura, texturas de
    // cores diferentes, texturas da mesma cor de fundo (o mesmo prato, outro lado), a câmera devagar para a rápida e a
    // câmera andando rápido para uma cor. Sem troca: a textura parada, andando devagar (30 px/s) e rápido (200 px/s).
    const cenas = [
      COR('#d32f2f', 2),
      COR('#1565c0', 2),
      COR('#f9a825', 2),
      TEXTURA(1, '#3a2a1e', 3),
      TEXTURA(2, '#e9dcc8', 3),
      TEXTURA(9, '#e9dcc8', 3),
      TEXTURA(3, '#2e7d32', 3, 30),
      TEXTURA(4, '#5d4037', 3, 200),
      COR('#2e7d32', 2),
    ];
    const video = await gerarVideo(pasta, 'regua', cenas);
    const { medidas: m } = await medirVideo(video);
    const trocas = cenas.slice(0, -1).map((_, i) => cenas.slice(0, i + 1).reduce((s, c) => s + c.segundos, 0));
    const perto = (k: number, s: number) => Math.abs(k / 5 - s) <= 0.3;
    const naTroca = trocas.map((s) => {
      const ks = m.notas.map((_, k) => k).filter((k) => perto(k, s));
      return { s, cena: Math.max(...ks.map((k) => m.notas[k]!)), cor: Math.max(...ks.map((k) => m.notasDaCor[k]!)) };
    });
    const fora = m.notas.map((_, k) => k).filter((k) => k > 0 && !trocas.some((s) => perto(k, s)));
    const maiorCena = Math.max(...fora.map((k) => m.notas[k]!));
    const maiorCor = Math.max(...fora.map((k) => m.notasDaCor[k]!));
    console.info(
      `régua da cena: nas trocas (scdet / cor) ${naTroca.map((t) => `${t.s} s: ${t.cena.toFixed(1)} / ${t.cor.toFixed(1)}`).join('; ')}; fora delas, a maior ${maiorCena.toFixed(2)} / ${maiorCor.toFixed(2)}; os limiares ${LIMIAR_DA_CENA} / ${LIMIAR_DA_COR}`,
    );
    for (const t of naTroca) expect(t.cena >= LIMIAR_DA_CENA || t.cor >= LIMIAR_DA_COR, `troca em ${t.s} s`).toBe(true);
    expect(maiorCena).toBeLessThan(LIMIAR_DA_CENA);
    expect(maiorCor).toBeLessThan(LIMIAR_DA_COR);
    // E a regra inteira acha os 9 trechos, cada começo a até 0,2 s da troca.
    const t = trechosDasMedidas(m);
    expect(t.map((x) => x.comeca)).toEqual(['inicio', ...trocas.map(() => 'cena')]);
    t.slice(1).forEach((x, i) => expect(Math.abs(x.inicioMs - trocas[i]! * 1000)).toBeLessThanOrEqual(200));
  }, 120_000);

  it('o caminho inteiro: cores trocando a cada 2 s, com o som forte, médio, baixo e sem som; a miniatura de cada trecho', async () => {
    const video = await gerarVideo(pasta, 'cores', [COR('#d32f2f', 2, 0.9), COR('#1565c0', 2, 0.05), COR('#f9a825', 2, 0.005), COR('#2e7d32', 2, 0)]);
    const r = await lerTrechosDoVideo(video);
    expect(r.temAudio).toBe(true);
    expect(r.trechos).toHaveLength(4);
    const esperados = [0, 2000, 4000, 6000, 8000];
    r.trechos.forEach((t, i) => {
      expect(Math.abs(t.inicioMs - esperados[i]!)).toBeLessThanOrEqual(200);
      expect(Math.abs(t.fimMs - esperados[i + 1]!)).toBeLessThanOrEqual(200);
    });
    expect(r.trechos.map((t) => t.comeca)).toEqual(['inicio', 'cena', 'cena', 'cena']);
    expect(r.trechos.map((t) => t.som)).toEqual(['forte', 'medio', 'baixo', 'sem_som']);
    // A força medida é a do seno (20 · log10(a / √2)): -3,9, -29,0 e -49,0 dB, com a borda do AAC.
    expect(r.trechos[0]!.forcaDb).toBeCloseTo(-3.9, 0);
    expect(Math.abs(r.trechos[1]!.forcaDb! - -29)).toBeLessThan(1);
    expect(Math.abs(r.trechos[2]!.forcaDb! - -49)).toBeLessThan(1.5);
    // A cor lisa parada não se mexe: "Calmo".
    expect(r.trechos.map((t) => t.movimento)).toEqual([0, 0, 0, 0]);
    // A miniatura de cada trecho: JPEG, em pé, com o lado maior em 240 px.
    expect(r.miniaturas).toHaveLength(4);
    for (const j of r.miniaturas) {
      expect(j).not.toBeNull();
      expect(medidasDoJpeg(j!)).toEqual({ largura: 136, altura: 240 });
    }
  }, 120_000);

  it('o mesmo vídeo sem a faixa de som: os mesmos trechos, todos sem som e sem número', async () => {
    const video = await gerarVideo(pasta, 'mudo', [COR('#d32f2f', 2), COR('#1565c0', 2), COR('#f9a825', 2)], { comSom: false });
    const r = await lerTrechosDoVideo(video);
    expect(r.temAudio).toBe(false);
    expect(r.trechos).toHaveLength(3);
    expect(r.trechos.map((t) => [t.som, t.forcaDb])).toEqual([
      ['sem_som', null],
      ['sem_som', null],
      ['sem_som', null],
    ]);
  }, 120_000);

  it('o movimento: a textura parada fica "Calmo"; a câmera andando rápido, "Mais movimento"', async () => {
    const video = await gerarVideo(pasta, 'movimento', [TEXTURA(5, '#3a2a1e', 3), TEXTURA(6, '#e9dcc8', 3, 200), TEXTURA(10, '#2e7d32', 3, 15)]);
    const r = await lerTrechosDoVideo(video);
    expect(r.trechos).toHaveLength(3);
    console.info(`movimento: parada ${r.trechos[0]!.movimento}, andando a 200 px/s ${r.trechos[1]!.movimento}, a 15 px/s ${r.trechos[2]!.movimento}`);
    expect(r.trechos[0]!.movimento).toBeLessThan(MOVIMENTO_FORTE);
    expect(r.trechos[1]!.movimento).toBeGreaterThanOrEqual(MOVIMENTO_FORTE);
  }, 120_000);

  it('o vídeo de uma cena só é um trecho; o longo de uma cena se divide em partes de até 12 s', async () => {
    const uma = await gerarVideo(pasta, 'uma-cena', [TEXTURA(7, '#3a2a1e', 5)]);
    const r1 = await lerTrechosDoVideo(uma);
    expect(r1.trechos.map((t) => [t.inicioMs, t.fimMs, t.comeca])).toEqual([[0, 5000, 'inicio']]);
    const longo = await gerarVideo(pasta, 'longo', [TEXTURA(8, '#3a2a1e', 26)], { fps: 5 });
    const r2 = await lerTrechosDoVideo(longo);
    expect(r2.trechos.map((t) => t.comeca)).toEqual(['inicio', 'tamanho', 'tamanho']);
    for (const t of r2.trechos) expect(t.fimMs - t.inicioMs).toBeLessThanOrEqual(TRECHO_MAXIMO_MS);
    expect(r2.trechos.at(-1)!.fimMs).toBe(26_000);
  }, 120_000);

  it('o gravado com a rotação do celular: os trechos e a miniatura em pé', async () => {
    const deitado = await gerarVideo(pasta, 'deitado', [COR('#d32f2f', 2), COR('#f9a825', 2)], { largura: 640, altura: 360 });
    const girado = join(pasta, 'girado.mp4');
    await RenderInternals.callFf({ bin: 'ffmpeg', args: ['-hide_banner', '-nostdin', '-v', 'error', '-y', '-display_rotation:v:0', '90', '-i', deitado, '-c', 'copy', girado], indent: false, logLevel: 'error', binariesDirectory: null, cancelSignal: undefined });
    const r = await lerTrechosDoVideo(girado);
    expect(r.trechos).toHaveLength(2);
    expect(medidasDoJpeg(r.miniaturas[0]!)).toEqual({ largura: 136, altura: 240 });
  }, 120_000);

  it('o que não é vídeo derruba a leitura (o ffprobe não acha a imagem; o arquivo que não abre)', async () => {
    const som = join(pasta, 'so-som.mp4');
    await RenderInternals.callFf({ bin: 'ffmpeg', args: ['-hide_banner', '-nostdin', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-c:a', 'aac', som], indent: false, logLevel: 'error', binariesDirectory: null, cancelSignal: undefined });
    await expect(lerTrechosDoVideo(som)).rejects.toBeInstanceOf(VideoQueNaoReduz);
    const lixo = join(pasta, 'lixo.mp4');
    await writeFile(lixo, Buffer.from('isto não é um vídeo'));
    await expect(lerTrechosDoVideo(lixo)).rejects.toBeInstanceOf(VideoQueNaoReduz);
  }, 120_000);
});
