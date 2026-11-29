import type { ContentBrandColor } from '@liame/contracts';
import { beforeAll, describe, expect, it } from 'vitest';
import { nomeDaCor } from '../src/conteudo/imagens.js';
import { calcularImagem } from '../src/conteudo/leitura-da-imagem.js';
import {
  contrastesDoModelo,
  identidadeProposta,
  type ImagemDaPublicacao,
  lugarDoTexto,
  modelosRepetidos,
  paletaDaMarca,
  raioXDasImagens,
  situacaoDasImagens,
  textoNaArte,
  textoNoMesmoLugar,
} from '../src/conteudo/raio-x-imagens.js';
import { arte, leitorDeMentira, type ModeloDeArte } from './helpers/artes-de-mentira.js';

// Plano de conteúdo, PC2, parte 1 (o raio-x das imagens; seção 5.2 e 5.4; D-PC-7 e D-PC-32; P48), sem banco: o que sai
// para a marca inteira, a partir de miniaturas geradas pelo sharp (só formas, sem fonte) e da leitura de texto de mentira
// (as caixas do texto de cada modelo). A paleta da marca, os modelos que se repetem (o mapa de cores e o lugar do texto;
// a mesma imagem de novo pelo pHash), o texto na arte contra o alcance da conta, a identidade proposta com o contraste
// conferido e a situação da leitura.

const ALCANCE: Record<ModeloDeArte, number> = { faixa: 470, foto: 560, cartaz: 401, promo: 520 };

async function lida(modelo: ModeloDeArte, variacao: number, dia: number, id = `${modelo}-${variacao}`): Promise<ImagemDaPublicacao> {
  const c = await calcularImagem(await arte(modelo, variacao), leitorDeMentira(() => modelo));
  return {
    id,
    permalink: `https://www.instagram.com/p/${id}/`,
    published_at: new Date(Date.UTC(2026, 10, 28 - dia, 21)).toISOString(),
    reach: ALCANCE[modelo] + variacao * 10,
    colors: c.colors,
    phash: c.phash,
    layout: c.layout,
    text_grid: c.text_grid,
    text_pct: c.text_pct,
    has_price: c.has_price,
  };
}

describe('o raio-x das imagens da marca', () => {
  let imagens: ImagemDaPublicacao[];

  beforeAll(async () => {
    const modelos: ModeloDeArte[] = ['faixa', 'foto', 'cartaz', 'promo'];
    const lista: Array<Promise<ImagemDaPublicacao>> = [];
    let dia = 0;
    for (const m of modelos) for (let v = 0; v < 4; v++) lista.push(lida(m, v, dia++));
    // A mesma arte da faixa de novo, semanas depois.
    lista.push(lida('faixa', 0, 30, 'faixa-0-de-novo'));
    imagens = await Promise.all(lista);
  }, 60_000);

  it('cada modelo de arte vira um grupo, com o lugar do texto, o preço, a mediana do alcance e a nota; a mesma imagem de novo, à parte', () => {
    const grupos = modelosRepetidos(imagens, 500);
    const modelo = (id: string) => grupos.find((g) => g.kind === 'modelo' && g.media_ids.includes(id));
    const faixa = modelo('faixa-1')!;
    expect(faixa).toMatchObject({ posts: 5, with_text: 5, with_price: 5, text_place: 'espalhado' });
    expect(faixa.media_ids.sort()).toEqual(['faixa-0', 'faixa-0-de-novo', 'faixa-1', 'faixa-2', 'faixa-3']);
    expect(faixa.description).toBe('Fundo preto, texto em mais de um lugar, com preço');
    expect(faixa.note).toBe('5 dos 5 com o preço escrito na arte. Alcance mediano de 480, abaixo da mediana da conta (500).');
    expect(modelo('foto-0')).toMatchObject({ posts: 4, with_text: 0, with_price: 0, text_place: 'sem_texto', description: 'Fundo preto, sem texto', reach_median: 575 });
    expect(modelo('cartaz-0')).toMatchObject({ posts: 4, text_place: 'so_texto', with_price: 0, description: 'Cartaz só de texto, fundo creme' });
    // A promoção tem a foto do lanche, como a foto sem texto: o lugar do texto separa as duas.
    expect(modelo('promo-0')).toMatchObject({ posts: 4, text_place: 'espalhado', with_price: 4 });
    expect(modelo('promo-0')!.media_ids.some((id) => id.startsWith('foto'))).toBe(false);
    const repetido = grupos.find((g) => g.kind === 'repetido')!;
    expect(repetido.media_ids.sort()).toEqual(['faixa-0', 'faixa-0-de-novo']);
    expect(repetido.note).toContain('A mesma imagem saiu 2 vezes.');
    expect(grupos.filter((g) => g.kind === 'repetido')).toHaveLength(1);
    // Os maiores primeiro, os exemplos com o endereço no Instagram.
    expect(grupos[0]!.posts).toBe(5);
    expect(faixa.examples[0]).toEqual({ id: faixa.media_ids[0], permalink: `https://www.instagram.com/p/${faixa.media_ids[0]}/` });
  });

  it('a paleta da marca: as cores que mais se repetem em todos os posts, com o nome, o peso e em quantos pesam', () => {
    const p = paletaDaMarca(imagens);
    expect(p.length).toBeGreaterThanOrEqual(4);
    expect(p.length).toBeLessThanOrEqual(6);
    expect(p[0]).toMatchObject({ name: 'preto' });
    // O fundo escuro das 13 fotos (e as letras escuras dos cartazes).
    expect(p[0]!.posts).toBeGreaterThanOrEqual(13);
    // O marrom do lanche pesa nas fotos de comida (o P48 também tem o "marrom tostado").
    expect(p.map((c) => c.name)).toEqual(expect.arrayContaining(['preto', 'creme', 'vermelho', 'marrom']));
    expect(p.map((c) => c.weight_pct)).toEqual([...p.map((c) => c.weight_pct)].sort((a, b) => b - a));
    for (const c of p) expect(c.hex).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('o texto na arte: com texto, mais de um terço, com preço, e o alcance de cada grupo contra a conta', () => {
    expect(textoNaArte(imagens, 500)).toEqual({
      with_text: 13,
      over_third: 4,
      with_price: 9,
      reach_median_with_text: 480,
      reach_median_without_text: 575,
      reach_median_with_price: 500,
      reach_median_account: 500,
    });
  });

  it('a identidade proposta: o fundo, a faixa, o destaque e o texto tirados da paleta, com o contraste de cada par que o modelo usa', () => {
    const x = raioXDasImagens(imagens, 500, true);
    const id = x.identity!;
    expect(id.status).toBe('proposta');
    expect(id.roles.background).toMatchObject({ name: 'preto', source: 'paleta' });
    expect(id.roles.band).toMatchObject({ name: 'vermelho', source: 'paleta' });
    expect(id.roles.highlight.source).toBe('paleta');
    expect(id.roles.text).toMatchObject({ name: 'creme', source: 'paleta' });
    expect(id.contrast.map((c) => c.pair)).toEqual(['texto_sobre_faixa', 'preco_sobre_destaque']);
    expect(id.contrast[0]).toMatchObject({ passes: true, warning: null });
    expect(id.contrast[0]!.ratio).toBeGreaterThanOrEqual(4.5);
    // O preço sobre o destaque: o código escolhe a tinta (o branco ou a escura) que passa.
    expect(id.contrast[1]).toMatchObject({ background: id.roles.highlight.hex, passes: true, warning: null });
    expect(id.contrast[1]!.used).toBe(id.contrast[1]!.foreground);
    expect(id.templates[0]).toBe('Fundo preto, texto em mais de um lugar, com preço');
    // Enquanto a leitura não terminou, a identidade não sai (P48, estado 7); o resto sai com o que já foi lido.
    const lendo = raioXDasImagens(imagens.slice(0, 6), 500, false);
    expect(lendo.identity).toBeNull();
    expect(lendo.posts).toBe(6);
  });
});

describe('o contraste de cada par (D-PC-32)', () => {
  it('a cor que não alcança 4,5:1 usa a tinta legível e avisa, sem barrar', () => {
    const [texto, preco] = contrastesDoModelo({ text: '#f2b233', band: '#c8232c', highlight: '#f2b233' });
    expect(texto).toMatchObject({ pair: 'texto_sobre_faixa', foreground: '#f2b233', background: '#c8232c', passes: false, used: '#ffffff' });
    expect(texto!.ratio).toBeLessThan(4.5);
    expect(texto!.used_ratio).toBeGreaterThanOrEqual(4.5);
    // A mostarda sobre o vermelho mede 2,998:1: com uma casa cortada para baixo, "2,9:1" (nunca "3:1").
    expect(texto!.warning).toBe('O texto (mostarda) sobre a faixa (vermelho) fica em 2,9:1, abaixo de 4,5:1: o modelo usa o branco (5,6:1).');
    expect(texto).toMatchObject({ ratio: 2.9, used_background: '#c8232c', ink: '#ffffff', ink_ratio: 5.6 });
    expect(preco).toMatchObject({ pair: 'preco_sobre_destaque', used: '#0b0d17', used_background: '#f2b233', passes: true, warning: null });
  });

  it('a cor de meio-tom que não deixa nenhum texto legível: o papel volta à cor do Liame, com o número medido (PC2, as cores nos modelos)', () => {
    // O cinza #777777: o branco mede 4,478:1 (cortado, 4,4:1, nunca "4,5:1") e a tinta escura 4,325:1. Nenhuma alcança.
    const [texto, preco] = contrastesDoModelo({ text: '#ffffff', band: '#777777', highlight: '#777777' });
    expect(texto).toMatchObject({
      pair: 'texto_sobre_faixa',
      foreground: '#ffffff',
      background: '#777777',
      ratio: 4.4,
      passes: false,
      used: '#0b0d17',
      used_background: '#ff6b6b',
      used_ratio: 6.9,
      ink: '#ffffff',
      ink_ratio: 4.4,
    });
    expect(texto!.warning).toBe(
      `A faixa (${nomeDaCor('#777777')}) não deixa nenhum texto legível: o branco, a tinta que mais contrasta, em 4,4:1, abaixo de 4,5:1. O vídeo usa a cor do Liame neste lugar (a faixa coral, com a tinta escura, 6,9:1).`,
    );
    expect(preco).toMatchObject({ ratio: 4.4, passes: false, used: '#0b0d17', used_background: '#ffc24b', used_ratio: 12, ink: '#ffffff', ink_ratio: 4.4 });
    expect(preco!.warning).toBe(
      `O destaque (${nomeDaCor('#777777')}) não deixa nenhum preço legível: o branco, a tinta que mais contrasta, fica em 4,4:1, abaixo de 4,5:1. O vídeo usa a cor do Liame neste lugar (a pílula âmbar, com a tinta escura, 12:1).`,
    );
    // Outro meio-tom, o laranja queimado #c8551a (o branco 4,40:1 e a tinta escura 4,40:1), com o texto da marca creme.
    const [laranja, precoLaranja] = contrastesDoModelo({ text: '#f4e9d8', band: '#c8551a', highlight: '#c8551a' });
    expect(laranja).toMatchObject({ passes: false, used_background: '#ff6b6b', used: '#0b0d17', ink_ratio: 4.4 });
    expect(laranja!.warning).toMatch(/^A faixa \(.+\) não deixa nenhum texto legível: o texto \(.+\) fica em \d,\d:1 e .+, a tinta que mais contrasta, em 4,4:1, abaixo de 4,5:1\. O vídeo usa a cor do Liame neste lugar \(a faixa coral, com a tinta escura, 6,9:1\)\.$/);
    expect(precoLaranja).toMatchObject({ passes: false, used_background: '#ffc24b' });
    // O cinza um pouco mais escuro (#767676, o branco a 4,54:1) passa: a regra decide pelo número cheio.
    expect(contrastesDoModelo({ text: '#ffffff', band: '#767676', highlight: '#767676' }).map((c) => [c.passes, c.used_background, c.used])).toEqual([
      [true, '#767676', '#ffffff'],
      [true, '#767676', '#ffffff'],
    ]);
  });

  it('a paleta do P48: o fundo carvão, a faixa vermelha, o destaque mostarda e o texto branco (o que mais contrasta com a faixa)', () => {
    const paleta: ContentBrandColor[] = [
      { hex: '#1c1a17', name: 'preto', weight_pct: 31, posts: 40 },
      { hex: '#c8232c', name: 'vermelho', weight_pct: 19, posts: 12 },
      { hex: '#f2b233', name: 'mostarda', weight_pct: 16, posts: 10 },
      { hex: '#f4e9d8', name: 'creme', weight_pct: 12, posts: 8 },
      { hex: '#8a4b22', name: 'marrom', weight_pct: 11, posts: 21 },
      { hex: '#ffffff', name: 'branco', weight_pct: 6, posts: 5 },
    ];
    const id = identidadeProposta(paleta, [])!;
    expect(Object.fromEntries(Object.entries(id.roles).map(([k, v]) => [k, v.hex]))).toEqual({ background: '#1c1a17', text: '#ffffff', highlight: '#f2b233', band: '#c8232c' });
    expect(id.contrast.map((c) => c.passes)).toEqual([true, true]);
  });

  it('a faixa clara demais para o texto da paleta: o modelo usa a tinta escura e avisa', () => {
    const paleta: ContentBrandColor[] = [
      { hex: '#f4e9d8', name: 'creme', weight_pct: 50, posts: 10 },
      { hex: '#e06010', name: 'laranja', weight_pct: 30, posts: 8 },
      { hex: '#f2b233', name: 'mostarda', weight_pct: 10, posts: 4 },
      { hex: '#ffffff', name: 'branco', weight_pct: 10, posts: 3 },
    ];
    const id = identidadeProposta(paleta, [])!;
    expect(id.roles.band.name).toBe('laranja');
    expect(id.roles.highlight.name).toBe('mostarda');
    expect(id.roles.text.name).toBe('branco');
    expect(id.contrast[0]).toMatchObject({ passes: false, used: '#0b0d17' });
    expect(id.contrast[0]!.used_ratio).toBeGreaterThanOrEqual(4.5);
    expect(id.contrast[0]!.warning).toContain('o modelo usa a tinta escura');
  });

  it('a paleta de uma cor só: a faixa e o destaque com as cores de hoje do Liame (`padrao`)', () => {
    const id = identidadeProposta([{ hex: '#1c1a17', name: 'preto', weight_pct: 100, posts: 5 }], [])!;
    expect(id.roles.band).toEqual({ hex: '#ff6b6b', name: 'vermelho', source: 'padrao', weight_pct: null });
    expect(id.roles.highlight).toMatchObject({ hex: '#ffc24b', source: 'padrao' });
    expect(id.roles.text).toMatchObject({ hex: '#1c1a17', source: 'paleta' });
    expect(identidadeProposta([], [])).toBeNull();
  });
});

describe('o lugar do texto', () => {
  const grade = (...linhas: string[]) => linhas.join('');
  const vazia = '0'.repeat(36);
  it('sem texto, em cima, embaixo, espalhado e só texto', () => {
    expect(lugarDoTexto([vazia, vazia], [0, 0])).toBe('sem_texto');
    const embaixo = grade('000000', '000000', '000000', '000000', '000000', '111000');
    expect(lugarDoTexto([embaixo, embaixo, vazia], [8, 8, 0])).toBe('embaixo');
    // Só o quadro da maioria conta: um post com texto em cima não muda o grupo.
    expect(lugarDoTexto([embaixo, embaixo, grade('111000', '000000', '000000', '000000', '000000', '000000')], [8, 8, 8])).toBe('embaixo');
    expect(lugarDoTexto([grade('111000', '000000', '000000', '000000', '000000', '111000')], [16])).toBe('espalhado');
    expect(lugarDoTexto([grade('111111', '111111', '111111', '000000', '000000', '000000')], [50])).toBe('so_texto');
  });

  it('o texto no mesmo lugar: as duas sem texto; os quadros em comum a partir de 30%; com e sem texto, não', () => {
    const a = grade('000000', '000000', '000000', '000000', '000000', '111100');
    const b = grade('000000', '000000', '000000', '000000', '000000', '011000');
    expect(textoNoMesmoLugar(vazia, vazia)).toBe(true);
    expect(textoNoMesmoLugar(a, b)).toBe(true);
    expect(textoNoMesmoLugar(a, vazia)).toBe(false);
    expect(textoNoMesmoLugar(a, grade('111100', '000000', '000000', '000000', '000000', '000000'))).toBe(false);
  });
});

describe('a situação da leitura das imagens', () => {
  const l = (status: string, extra: Partial<{ reason: string; read_at: string; took_ms: number; rss_mb: number }> = {}) => ({
    status,
    reason: extra.reason ?? null,
    read_at: extra.read_at ?? null,
    took_ms: extra.took_ms ?? null,
    rss_mb: extra.rss_mb ?? null,
  });

  it('sem publicações, na fila, lendo com quantas de quantas, pronta e falhou', () => {
    expect(situacaoDasImagens(0, []).situation).toBe('sem_publicacoes');
    expect(situacaoDasImagens(3, [])).toMatchObject({ situation: 'na_fila', posts: 3, read: 0, failed: 0, waiting: 3, read_at: null });
    expect(situacaoDasImagens(3, [l('lido', { read_at: '2026-11-29T10:00:00.000Z' }), l('na_fila')])).toMatchObject({ situation: 'lendo', read: 1, waiting: 2 });
    const pronta = situacaoDasImagens(4, [
      l('lido', { read_at: '2026-11-29T10:00:00.000Z', took_ms: 300, rss_mb: 180 }),
      l('lido', { read_at: '2026-11-29T11:00:00.000Z', took_ms: 500, rss_mb: 210 }),
      l('lido', { read_at: '2026-11-29T09:00:00.000Z', took_ms: 200, rss_mb: 190 }),
      l('falhou', { reason: 'grande_demais', took_ms: 40, rss_mb: 150 }),
    ]);
    expect(pronta).toEqual({
      situation: 'pronta',
      posts: 4,
      read: 3,
      failed: 1,
      waiting: 0,
      read_at: '2026-11-29T11:00:00.000Z',
      failures: [{ reason: 'grande_demais', posts: 1 }],
      took_ms_median: 250,
      took_ms_max: 500,
      memory_mb_max: 210,
    });
    expect(situacaoDasImagens(2, [l('falhou', { reason: 'fora_da_meta' }), l('falhou', { reason: 'fora_da_meta' })])).toMatchObject({
      situation: 'falhou',
      failures: [{ reason: 'fora_da_meta', posts: 2 }],
    });
  });
});
