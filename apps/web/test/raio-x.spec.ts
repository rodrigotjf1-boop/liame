import type { ContentInstagramXray, ContentInstagramXrayResponse, ContentProduct, ContentProductsResponse } from '@liame/contracts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CartaoDoRaioXVista } from '@/components/raio-x/cartao-do-raio-x';
import { NumerosDaConta } from '@/components/raio-x/numeros-da-conta';
import { type CargaDosProdutos, ProdutosParaOConteudo } from '@/components/raio-x/produtos-para-o-conteudo';
import { RaioXConteudo } from '@/components/raio-x/raio-x-conteudo';
import {
  coberturaEmPalavras,
  comSinal,
  deQuantos,
  diaDoInstante,
  fraseDoEspaco,
  fraseDoQuando,
  fraseDosDiasSemPost,
  fraseDosFormatos,
  fraseDosMelhores,
  fraseDosPiores,
  fraseDosProdutosCitados,
  fraseMargemBoa,
  fraseNuncaApareceu,
  fraseSemCodigo,
  fraseSubindo,
  lidoEm,
  linhaDoCartao,
  melhorCelula,
  melhorFaixaEmPalavras,
  pedidosPorFaixa,
  periodoDosProdutos,
  picoDePedidos,
  produtosNaOrdem,
  proximaLeitura,
  quandoSaiu,
  textoDe,
  variacaoInteira,
} from '@/components/raio-x/textos';
import { temModos, tituloDa } from '@/components/shell/navegacao';
import { ModoProvider } from '@/lib/modo';

// Minha marca › Raio-x do Instagram (mockups/prototipo-raio-x-biblioteca.html, P48 aprovado em 28/11/2026; plano de
// conteúdo, PC1, parte 3; D-PC-30 e D-PC-35): os números vêm prontos do servidor; aqui, o que a página escreve com eles,
// cada estado, o Lite e o Pro, os destaques e o "sem código" dos produtos. As horas saem do relógio local (V113): o
// arquivo passa também com `TZ=UTC`.

const local = (a: number, m: number, d: number, h = 12, min = 0) => new Date(a, m - 1, d, h, min).toISOString();
const AGORA = new Date(2026, 10, 28, 10, 5);
const MARCA = '0190d2b0-0000-7000-8000-000000000050';
const sem = (s: string) => s.replace(/ /g, ' ');

// A conta da Mister Burgers no protótipo: 50 posts de 14/09 a 26/11, o "quando" da leitura de 27/11 nas faixas do servidor.
const RAIO_X: ContentInstagramXray = {
  coverage: { posts: 50, with_metrics: 50, oldest: local(2026, 9, 14, 18), newest: local(2026, 11, 26, 19, 40), first_read_done: true },
  formats: [
    { kind: 'reels', posts: 4, test: true, reach_mean: 3009, reach_median: 1813, views_mean: 4761, shares_per_1000: 5.7, saves_per_1000: 0.6, comments_per_1000: 0.3 },
    { kind: 'carrossel', posts: 7, test: false, reach_mean: 864, reach_median: 636, views_mean: 2333, shares_per_1000: 2.5, saves_per_1000: 0.6, comments_per_1000: 0.2 },
    { kind: 'foto', posts: 39, test: false, reach_mean: 814.3, reach_median: 518, views_mean: 1653, shares_per_1000: 2.1, saves_per_1000: 0.7, comments_per_1000: 0.4 },
  ],
  when: {
    grid: [
      { weekday: 1, band: 'almoco', posts: 1, reach_median: 564 },
      { weekday: 1, band: 'tarde', posts: 1, reach_median: 4902 },
      { weekday: 1, band: 'fim_da_tarde', posts: 7, reach_median: 414 },
      { weekday: 1, band: 'noite', posts: 2, reach_median: 502 },
      { weekday: 2, band: 'tarde', posts: 1, reach_median: 401 },
      { weekday: 2, band: 'fim_da_tarde', posts: 2, reach_median: 1002 },
      { weekday: 4, band: 'tarde', posts: 4, reach_median: 687 },
      { weekday: 4, band: 'fim_da_tarde', posts: 5, reach_median: 535 },
      { weekday: 4, band: 'noite', posts: 1, reach_median: 372 },
      { weekday: 5, band: 'tarde', posts: 3, reach_median: 605 },
      { weekday: 5, band: 'fim_da_tarde', posts: 5, reach_median: 987 },
      { weekday: 5, band: 'noite', posts: 1, reach_median: 542 },
      { weekday: 6, band: 'fim_da_tarde', posts: 7, reach_median: 489 },
      { weekday: 6, band: 'noite', posts: 1, reach_median: 474 },
      { weekday: 0, band: 'fim_da_tarde', posts: 6, reach_median: 754 },
      { weekday: 0, band: 'noite', posts: 3, reach_median: 689 },
    ],
    weekdays_without_posts: [3],
    gap_days_median: 1.5,
  },
  best: [
    { id: 'm1', kind: 'foto', permalink: 'https://www.instagram.com/p/AAA/', published_at: local(2026, 11, 6, 16, 35), reach: 910, engagement_per_1000: 17.6 },
    { id: 'm2', kind: 'reels', permalink: 'https://www.instagram.com/reel/BBB/', published_at: local(2026, 10, 16, 18), reach: 1998, engagement_per_1000: 16 },
    { id: 'm3', kind: 'foto', permalink: null, published_at: local(2026, 10, 18, 18), reach: 867, engagement_per_1000: 9.2 },
    { id: 'm4', kind: 'foto', permalink: 'javascript:alert(1)', published_at: local(2026, 10, 13, 18), reach: 1318, engagement_per_1000: 9.1 },
    { id: 'm5', kind: 'carrossel', permalink: null, published_at: local(2026, 9, 21, 18), reach: 736, engagement_per_1000: 5 },
  ],
  worst: [
    { id: 'w1', kind: 'foto', permalink: null, published_at: local(2026, 11, 15, 19), reach: 476, engagement_per_1000: 0 },
    { id: 'w2', kind: 'foto', permalink: null, published_at: local(2026, 11, 16, 18), reach: 317, engagement_per_1000: 0 },
    { id: 'w3', kind: 'foto', permalink: null, published_at: local(2026, 11, 23, 18, 46), reach: 232, engagement_per_1000: 0 },
    { id: 'w4', kind: 'foto', permalink: null, published_at: local(2026, 9, 15, 15, 1), reach: 401, engagement_per_1000: 0 },
    { id: 'w5', kind: 'foto', permalink: null, published_at: local(2026, 11, 15, 17), reach: 906, engagement_per_1000: 1.2 },
  ],
  trend: {
    last: { from: '2026-10-31', to: '2026-11-27', posts: 16, reach_mean: 571 },
    previous: { from: '2026-10-03', to: '2026-10-30', posts: 20, reach_mean: 1143 },
    still_counting: 1,
  },
  captions: { length_mean: 283.4, with_question_pct: 46, with_call_pct: 98, hashtags_mean: 4.3, top_hashtags: [{ tag: '#misterburgers', posts: 32 }, { tag: '#hamburguer', posts: 20 }] },
};

// Os pedidos por hora: 7% de madrugada, 14% no almoço, 6% à tarde, 14% no fim da tarde e 59% à noite (o pico).
const VENDAS = [5, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 4, 6, 4, 2, 2, 2, 3, 5, 6, 20, 20, 15, 4];

function resposta(extra: Partial<ContentInstagramXrayResponse> = {}): ContentInstagramXrayResponse {
  return {
    brand_id: MARCA,
    availability: { status: 'disponivel' },
    reading: { situation: 'lido', read_at: local(2026, 11, 28, 7, 22), next_at: local(2026, 11, 29, 7, 20), metrics_permission: true },
    xray: RAIO_X,
    sales_by_hour: VENDAS,
    generated_at: AGORA.toISOString(),
    ...extra,
  };
}

const vazio = (status: string): ContentInstagramXrayResponse => ({ ...resposta(), availability: { status }, reading: null, xray: null, sales_by_hour: null });

function produto(rank: number, code: string, name: string, orders: number, receita: number, antes: number, extra: Partial<ContentProduct> = {}): ContentProduct {
  const p = antes === 0 ? null : Math.round(((orders - antes) / antes) * 100);
  return {
    rank,
    code,
    name,
    other_names: [],
    orders,
    quantity: String(orders),
    revenue_micros: `${receita}000000`,
    previous: { orders: antes, quantity: String(antes), revenue_micros: '0' },
    trend: antes === 0 ? 'novo' : p! >= 15 ? 'subindo' : p! <= -15 ? 'caindo' : 'estavel',
    trend_percent: p,
    margin_micros: null,
    margin_percent: null,
    seen: { instagram_posts: 1, last_post_at: local(2026, 11, 10, 18), photos: 0 },
    highlights: [],
    ...extra,
  };
}

// O ranking da Mister Burgers no protótipo (4 semanas até 27/11 contra as 4 de antes), pelo código do produto do Regem.
const PRODUTOS: ContentProduct[] = [
  produto(1, 'fad6a3a3', 'Trio 08', 478, 16292, 669, {
    other_names: ['Burger 08 Trio - Burguer + Batata + Refri', 'Trio 08 - Burguer + Batata + Refri', 'TRIO 08'],
    seen: { instagram_posts: 1, last_post_at: local(2026, 11, 15, 19), photos: 2 },
  }),
  produto(2, 'e2850c10', 'Trio Kids', 429, 6950, 680, { seen: { instagram_posts: 0, last_post_at: null, photos: 0 }, highlights: ['vende_bem_nunca_apareceu'] }),
  produto(3, '963d549c', 'Trio 01 · carne dupla', 383, 12305, 322, { seen: { instagram_posts: 0, last_post_at: null, photos: 0 }, highlights: ['vende_bem_nunca_apareceu', 'subindo'] }),
  produto(4, 'ab4e13c2', 'Batata com cheddar e bacon (G)', 322, 11796, 194, { seen: { instagram_posts: 5, last_post_at: local(2026, 11, 26, 19, 40), photos: 3 }, highlights: ['subindo'] }),
  produto(5, '9a71854a', 'Trio 09', 321, 9061, 396),
  produto(6, '4efb1786', 'Batata frita (G)', 305, 4607, 472),
  produto(7, 'ef023996', 'Trio 16', 274, 8217, 238),
  produto(8, '0664c559', 'Numero 09 · triplo', 270, 5018, 292),
  produto(9, '49a0475e', 'Trio 07', 236, 7387, 0),
  produto(10, '38a93732', 'Tô com visita em casa', 134, 17742, 52, { highlights: ['subindo'] }),
  produto(11, '7c1e0b55', 'Suco natural', 20, 600, 18),
];

function ranking(extra: Partial<NonNullable<ContentProductsResponse['ranking']>> = {}): ContentProductsResponse {
  return {
    brand_id: MARCA,
    unit_id: null,
    availability: { status: 'disponivel' },
    ranking: {
      status: 'pronto',
      from: '2026-10-31',
      to: '2026-11-27',
      previous_from: '2026-10-03',
      previous_to: '2026-10-30',
      days: 28,
      minimum_orders: 20,
      orders: 1500,
      products: PRODUTOS,
      products_total: 12,
      without_code: { orders: 382, revenue_micros: '15263000000', names: ['Combo da casa', 'Refri lata'] },
      ...extra,
    },
    generated_at: AGORA.toISOString(),
  };
}

const PRONTOS: CargaDosProdutos = { tipo: 'ok', r: ranking() };

const comModo = (modo: 'lite' | 'pro', filho: ReturnType<typeof createElement>) => sem(renderToStaticMarkup(createElement(ModoProvider, { inicial: modo, children: filho })));
const numeros = (r: ContentInstagramXrayResponse, modo: 'lite' | 'pro' = 'lite') => comModo(modo, createElement(NumerosDaConta, { r, agora: AGORA, produtos: PRODUTOS }));
const produtos = (carga: CargaDosProdutos, modo: 'lite' | 'pro' = 'lite', podeConectar = true) =>
  comModo(modo, createElement(ProdutosParaOConteudo, { carga, postsLidos: 50, podeConectar, agora: AGORA, aoTentarDeNovo: () => {} }));
const pagina = (r: ContentInstagramXrayResponse, { carga = PRONTOS, podeConectar = true, modo = 'lite' as 'lite' | 'pro' } = {}) =>
  comModo(modo, createElement(RaioXConteudo, { r, produtos: carga, podeConectar, agora: AGORA, aoTentarProdutos: () => {} }));
const linhasDaTabela = (html: string, classe: string) => (html.split(`class="rx-tab ${classe}"`)[1]?.split('<tbody>')[1]?.split('</tbody>')[0]?.match(/<tr>/g) ?? []).length;

describe('os números como a página escreve', () => {
  it('a variação, o sinal, os dias e as horas no relógio de quem vê', () => {
    expect(variacaoInteira(571, 1143)).toBe('−50%');
    expect(variacaoInteira(1200, 1000)).toBe('+20%');
    expect(variacaoInteira(1000, 1000)).toBe('0%');
    expect([variacaoInteira(10, 0), variacaoInteira(null, 10), variacaoInteira(10, null)]).toEqual([null, null, null]);
    expect([comSinal(19), comSinal(-29), comSinal(0)]).toEqual(['+19%', '−29%', '0%']);
    expect(quandoSaiu(local(2026, 11, 26, 19, 40), AGORA)).toBe('qui 26/11, 19:40');
    expect(diaDoInstante(local(2025, 12, 30, 9), AGORA)).toBe('30/12/2025');
    expect(lidoEm(local(2026, 11, 28, 7, 22), AGORA)).toBe('Lido hoje às 07:22');
    expect(lidoEm(local(2026, 11, 27, 7, 22), AGORA)).toBe('Lido ontem às 07:22');
    expect(lidoEm(local(2026, 11, 20, 7, 22), AGORA)).toBe('Lido em 20/11 às 07:22');
    expect(proximaLeitura(local(2026, 11, 28, 11, 5), AGORA)).toBe('às 11:05');
    expect(proximaLeitura(local(2026, 11, 29, 7, 20), AGORA)).toBe('amanhã às 07:20');
    expect(proximaLeitura(local(2026, 12, 2, 7, 20), AGORA)).toBe('em 02/12 às 07:20');
  });

  it('os formatos: o que mais alcança contra o mais usado, pela mediana, e o teste com menos de 5 posts', () => {
    expect(textoDe(fraseDosFormatos(RAIO_X)!)).toBe('O Reels alcança 3,5× a foto (pela mediana) e é enviado 2,7× mais, mas foram só 4 em 10 semanas.');
    expect(fraseDosFormatos(RAIO_X)).toContainEqual({ b: '3,5×' });
    const soFotos = { ...RAIO_X, formats: [RAIO_X.formats[2]!] };
    expect(textoDe(fraseDosFormatos(soFotos)!)).toBe('Só fotos nos 50 posts: alcance mediano de 518.');
    const carrosselNaFrente = { ...RAIO_X, formats: [{ ...RAIO_X.formats[1]!, reach_median: 700, test: false }, RAIO_X.formats[2]!] };
    expect(textoDe(fraseDosFormatos(carrosselNaFrente)!)).toBe('O carrossel alcança 1,4× a foto (pela mediana) e é enviado 1,2× mais.');
    const fotoNaFrente = { ...RAIO_X, formats: [{ ...RAIO_X.formats[1]!, reach_median: 300 }, RAIO_X.formats[2]!] };
    expect(textoDe(fraseDosFormatos(fotoNaFrente)!)).toBe('A foto alcança 1,7× o carrossel (pela mediana).');
    expect(fraseDosFormatos({ ...RAIO_X, formats: RAIO_X.formats.map((f) => ({ ...f, reach_median: null })) })).toBeNull();
  });

  it('o "quando": a faixa mais usada antes do pico de pedidos, o dia sem post e o espaço entre os posts', () => {
    expect(textoDe(fraseDoQuando(RAIO_X, VENDAS))).toBe(
      '32 dos 50 posts saíram entre 17h e 19h59, antes do pico de pedidos (das 20h às 23h59). Nenhum saiu numa quarta-feira. Um post a cada 1,5 dias, pela mediana do espaço entre eles.',
    );
    expect(textoDe(fraseDoQuando(RAIO_X, null))).toBe('32 dos 50 posts saíram entre 17h e 19h59. Nenhum saiu numa quarta-feira. Um post a cada 1,5 dias, pela mediana do espaço entre eles.');
    const noPico = VENDAS.map((n, h) => (h >= 17 && h < 20 ? 90 : n));
    expect(textoDe(fraseDoQuando(RAIO_X, noPico))).toContain('entre 17h e 19h59, no pico de pedidos da loja.');
    expect(pedidosPorFaixa(VENDAS)?.map((f) => f.parte)).toEqual([7, 0, 14, 6, 14, 59]);
    expect(picoDePedidos(pedidosPorFaixa(VENDAS))?.id).toBe('noite');
    expect([pedidosPorFaixa(null), pedidosPorFaixa(Array(24).fill(0)), pedidosPorFaixa([1, 2])]).toEqual([null, null, null]);
    expect(fraseDosDiasSemPost([3])).toBe('Nenhum saiu numa quarta-feira.');
    expect(fraseDosDiasSemPost([6])).toBe('Nenhum saiu num sábado.');
    expect(fraseDosDiasSemPost([0, 2, 3])).toBe('Nenhum saiu na terça-feira, na quarta-feira nem no domingo.');
    expect(fraseDosDiasSemPost([])).toBeNull();
    expect([fraseDoEspaco(1.5), fraseDoEspaco(1), fraseDoEspaco(0.5), fraseDoEspaco(null)]).toEqual([
      'Um post a cada 1,5 dias, pela mediana do espaço entre eles.',
      'Um post por dia, pela mediana do espaço entre eles.',
      'Mais de um post por dia, pela mediana do espaço entre eles.',
      null,
    ]);
    // O melhor dia e faixa: só entre as células com 3 posts ou mais (a de 4.902 com 1 post fica de fora).
    const melhor = melhorCelula(RAIO_X.when.grid)!;
    expect([melhor.weekday, melhor.band, melhor.reach_median]).toEqual([5, 'fim_da_tarde', 987]);
    expect(melhorFaixaEmPalavras(melhor)).toBe('sexta, das 17h às 19h59');
    expect(melhorCelula(RAIO_X.when.grid.map((c) => ({ ...c, posts: 2 })))).toBeNull();
  });

  it('o que funcionou, a cobertura e a parte das legendas', () => {
    expect(textoDe(fraseDosMelhores(RAIO_X.best)!)).toBe('O melhor trouxe 17,6 envios e salvos por mil alcançados. 3 dos 5 melhores são fotos.');
    expect(textoDe(fraseDosMelhores(RAIO_X.best.slice(0, 1))!)).toBe('O melhor trouxe 17,6 envios e salvos por mil alcançados. É a foto.');
    expect(textoDe(fraseDosMelhores([RAIO_X.best[0]!, RAIO_X.best[2]!])!)).toContain('Os 2 melhores são fotos.');
    expect(fraseDosMelhores([])).toBeNull();
    expect(fraseDosPiores(RAIO_X.worst)).toBe('4 dos 5 piores não trouxeram nenhum envio nem salvo.');
    expect(fraseDosPiores(RAIO_X.worst.slice(0, 4))).toBe('Os 4 piores não trouxeram nenhum envio nem salvo.');
    expect(fraseDosPiores(RAIO_X.worst.slice(4))).toBeNull();
    expect(coberturaEmPalavras(RAIO_X.coverage, AGORA)).toBe('Os 50 posts de 14/09 a 26/11, todos com os números');
    expect(coberturaEmPalavras({ ...RAIO_X.coverage, with_metrics: 48 }, AGORA)).toBe('Os 50 posts de 14/09 a 26/11, 48 com os números');
    expect([deQuantos(46, 50), deQuantos(98, 50), deQuantos(null, 50)]).toEqual(['23 dos 50 posts', '49 dos 50 posts', null]);
  });
});

describe('Os números da conta: Lite e Pro', () => {
  it('no Lite, as frases, os formatos com média e mediana, o "quando" com os pedidos e os melhores; o resto em "Ver detalhes"', () => {
    const html = numeros(resposta());
    expect(html).toContain('Os números da conta <span class="st st--espera">Sem IA</span>');
    expect(html).toContain('Lido hoje às 07:22');
    expect(html).toContain('<b>Os 50 posts de 14/09 a 26/11, todos com os números.</b>');
    expect(html).toContain('A próxima leitura é amanhã às 07:20.');
    expect(html).toContain('O <b>Reels</b> alcança <b>3,5×</b> a foto (pela mediana)');
    expect(html).toContain('1.813 <small>de alcance mediano</small>');
    expect(html).toContain('<b>Reels</b> · 4 posts · média 3.009');
    expect(html).toContain('5,7 envios e 0,6 salvos por mil alcançados');
    expect(html).toContain('Só 4 posts: entra como teste');
    expect(html).toContain('<b>Foto</b> · 39 posts · média 814');
    expect(html).toContain('aria-label="Alcance mediano por formato"');
    // A grade dia × faixa, começando na segunda, com os pedidos da loja por cima e "poucos" com menos de 3 posts.
    expect(html).toContain('<caption class="sr-only">Posts por dia da semana e faixa de hora, com o alcance mediano, e a parte dos pedidos da loja em cada faixa</caption>');
    expect(html).toMatch(/<th scope="col">0–6h<\/th><th scope="col">6–11h<\/th>.*<th scope="col">20–24h<\/th>/);
    expect(html).toContain('<th scope="row">Pedidos</th>');
    expect(html).toContain('>59%</td>');
    expect(html.indexOf('<th scope="row">seg</th>')).toBeLessThan(html.indexOf('<th scope="row">dom</th>'));
    expect(html).toContain('<span aria-hidden="true">med. 987</span><span class="sr-only">5 posts, alcance mediano de 987</span>');
    expect(html).toContain('<span aria-hidden="true">poucos</span>');
    expect(html).toContain('<b>O melhor alcance mediano é na sexta, das 17h às 19h59:</b> 987 em 5 posts.');
    expect(html).toContain('<b>32 dos 50 posts</b> saíram entre 17h e 19h59, antes do pico de pedidos (das 20h às 23h59). <b>Nenhum saiu numa quarta-feira.</b>');
    expect(html).toContain('Os 5 que mais trouxeram');
    expect(html).toContain('<b>Foto de sex 06/11, 16:35</b>');
    expect(html).toContain('17,6 envios e salvos por mil');
    expect(html).toContain('href="https://www.instagram.com/p/AAA/" target="_blank" rel="noopener noreferrer"');
    // Só o endereço https vira link (o resto não abre nada).
    expect(html).not.toContain('javascript:');
    expect(html).toContain('aria-expanded="false" aria-controls="rx-numeros"');
    expect(html).toContain('Ver detalhes');
    // Fica no Pro: a tabela, os piores, a tendência e as legendas.
    expect(html).not.toContain('rx-tab--formatos');
    expect(html).not.toContain('que menos trouxeram');
    expect(html).not.toContain('>Tendência</h3>');
    expect(html).not.toContain('>Legenda</h3>');
    expect(html).not.toContain('NaN');
    expect(html).not.toContain('undefined');
  });

  it('no Pro, a tabela dos formatos, os piores, a tendência com "ainda contando" e as legendas com os produtos citados', () => {
    const html = numeros(resposta(), 'pro');
    expect(html).toContain('<caption class="sr-only">Os formatos dos posts lidos');
    expect(html).toContain('data-rot="Visualizações médias">4.761</td>');
    expect(html).toContain('data-rot="Comentários por mil">0,3</td>');
    expect(html).toContain('poucos posts: teste');
    expect(html).toContain('Os 5 que menos trouxeram');
    expect(html).toContain(' 4 dos 5 piores não trouxeram nenhum envio nem salvo.');
    expect(html).toContain('>Tendência</h3>');
    expect(html).toContain('Os números de 1 post ainda estão contando');
    expect(html).toContain('o das últimas 48 horas ainda pode subir');
    expect(html).toContain('16 <small>× 20</small>');
    expect(html).toContain('571 <small>× 1.143</small>');
    expect(html).toContain('−50% contra as 4 semanas de antes');
    expect(html).toContain('de 31/10 a 27/11 × de 03/10 a 30/10');
    expect(html).toContain('rx-barra rx-barra--foco rx-barra--contando');
    expect(html).toContain('Listrada: ainda contando (48 h)');
    expect(html).toContain('>Legenda</h3>');
    expect(html).toContain('283 <small>caracteres</small>');
    expect(html).toContain('23 dos 50 posts');
    expect(html).toContain('49 dos 50 posts · link, pedido ou delivery no texto');
    expect(html).toContain('Dentro do limite de 5 do Instagram (desde dez/2025)');
    expect(html).toContain('#misterburgers em 32 posts, #hamburguer em 20.');
    expect(html).toContain('<b>Produtos citados: </b>Batata com cheddar e bacon (G) em 5 posts');
    expect(html).toContain('Trio Kids e Trio 01 · carne dupla, o 2º e o 3º mais vendidos, em nenhum.');
    expect(html).toContain('As horas em que os seguidores estão no Instagram');
    expect(html).not.toContain('Ver detalhes');
    // Sem post ainda contando, nem a faixa nem a listra.
    const fechado = numeros(resposta({ xray: { ...RAIO_X, trend: { ...RAIO_X.trend, still_counting: 0 } } }), 'pro');
    expect(fechado).not.toContain('ainda estão contando');
    expect(fechado).not.toContain('rx-barra--contando');
  });

  it('sem os pedidos por hora (sem Resultados ou sem o Regem): a grade sem a linha dos pedidos e o porquê', () => {
    const html = numeros(resposta({ sales_by_hour: null }));
    expect(html).not.toContain('<th scope="row">Pedidos</th>');
    expect(html).toContain('Os pedidos da loja por faixa aparecem com o Regem ligado, para quem vê Resultados.');
    expect(html).toContain('<caption class="sr-only">Posts por dia da semana e faixa de hora, com o alcance mediano</caption>');
  });
});

describe('os estados da página', () => {
  it('desligada pela Liame: só o aviso, sem os produtos', () => {
    const html = pagina(vazio('desligado_pela_liame'));
    expect(html).toContain('O raio-x ainda não está liberado para a sua empresa');
    expect(html).not.toContain('Os produtos para o conteúdo');
  });

  it('sem Instagram e com duas contas: o caminho para Contas conectadas e os produtos embaixo', () => {
    const semConta = pagina(vazio('sem_conta'));
    expect(semConta).toContain('Conecte o Instagram para ver o raio-x');
    expect(semConta).toMatch(/<a class="btn btn--sm btn--primary" href="\/contas">.*Conectar o Instagram<\/a>/);
    expect(semConta).toContain('Os produtos para o conteúdo');
    const duas = pagina(vazio('duas_contas'));
    expect(duas).toContain('Há duas contas do Instagram ligadas a esta marca');
    expect(duas).toContain('Ir para Contas conectadas');
    // Uma situação que o contrato venha a ter não inventa motivo.
    expect(pagina(vazio('outra_coisa'))).toContain('O raio-x não está disponível agora');
  });

  it('a primeira leitura: lendo a lista e, depois, os números de cada post com o andamento', () => {
    const comecando = pagina(
      resposta({ reading: { situation: 'primeira_leitura', read_at: null, next_at: null, metrics_permission: true }, xray: { ...RAIO_X, coverage: { posts: 0, with_metrics: 0, oldest: null, newest: null, first_read_done: true } } }),
    );
    expect(comecando).toContain('Lendo o Instagram até 12 meses atrás…');
    expect(comecando).toContain('aria-busy="true"');
    expect(comecando).toContain('Lendo agora');
    expect(comecando).toContain('É a primeira leitura: até 12 meses ou 300 posts, o que vier primeiro.');
    expect(comecando).toMatch(/Os posts, até 12 meses ou 300<\/span><span class="st st--info">Lendo<\/span>/);
    expect(comecando).toContain('Na fila');
    expect(comecando).not.toContain('role="progressbar"');
    expect(comecando).not.toContain('aria-controls="rx-numeros"');
    const longa = pagina(resposta({ xray: { ...RAIO_X, coverage: { ...RAIO_X.coverage, posts: 132, with_metrics: 60, oldest: local(2025, 11, 29, 18), first_read_done: false } } }));
    expect(longa).toContain('role="progressbar" aria-labelledby="rx-numeros-lendo" aria-valuemin="0" aria-valuemax="132" aria-valuenow="60" aria-valuetext="60 de 132 posts com os números"');
    expect(longa).toContain('60 de 132 posts com os números, desde 29/11/2025.');
    expect(longa).toContain('A próxima leitura é amanhã às 07:20.');
    expect(longa).toMatch(/Os posts, até 12 meses ou 300: 132 posts \(29\/11\/2025 a 26\/11\)<\/span><span class="st st--concluido">Pronto<\/span>/);
    // Enquanto isso, os números do que já foi lido.
    expect(longa).toContain('A primeira leitura vai até 12 meses ou 300 posts, o que vier primeiro.');
    expect(longa).toContain('1.813 <small>de alcance mediano</small>');
  });

  it('a leitura que falhou: a faixa de perigo, a próxima tentativa e o vazio sem número inventado', () => {
    const html = pagina(
      resposta({
        reading: { situation: 'falhou', read_at: null, next_at: local(2026, 11, 28, 11, 5), metrics_permission: true },
        xray: { ...RAIO_X, coverage: { posts: 0, with_metrics: 0, oldest: null, newest: null, first_read_done: true } },
      }),
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain('Não deu para ler o Instagram agora');
    expect(html).toContain('O Liame tenta de novo sozinho às 11:05. O resto do Liame continua.');
    expect(html).toContain('Os números aparecem depois da primeira leitura');
    expect(html).toContain('Ainda sem leitura');
    expect(html).not.toContain('de alcance mediano');
  });

  it('sem a permissão de ler a lista e sem a dos números: a faixa, "Conectar de novo" e os números de antes', () => {
    const lista = pagina(resposta({ reading: { situation: 'sem_permissao', read_at: local(2026, 11, 27, 7, 22), next_at: null, metrics_permission: true } }));
    expect(lista).toContain('A autorização da Meta não deixa ler o Instagram');
    expect(lista).toContain('Os números abaixo são os da leitura de ontem às 07:22.');
    expect(lista).toContain('Números lidos ontem às 07:22 · a última leitura falhou');
    expect(lista).toContain('Conectar de novo');
    const semNumeros = pagina(
      resposta({
        reading: { situation: 'lido', read_at: local(2026, 11, 28, 7, 22), next_at: null, metrics_permission: false },
        xray: {
          ...RAIO_X,
          coverage: { ...RAIO_X.coverage, with_metrics: 0 },
          formats: RAIO_X.formats.map((f) => ({ ...f, reach_mean: null, reach_median: null, views_mean: null, shares_per_1000: null, saves_per_1000: null, comments_per_1000: null })),
          when: { ...RAIO_X.when, grid: RAIO_X.when.grid.map((c) => ({ ...c, reach_median: null })) },
          best: [],
          worst: [],
          trend: { ...RAIO_X.trend, last: { ...RAIO_X.trend.last, reach_mean: null }, previous: { ...RAIO_X.trend.previous, reach_mean: null }, still_counting: 0 },
        },
      }),
    );
    expect(semNumeros).toContain('A Meta não deixa ler os números dos posts');
    expect(semNumeros).toContain('O raio-x mostra o que dá sem eles: os formatos, as horas e as legendas.');
    expect(semNumeros).toMatch(/<a class="btn btn--sm" href="\/contas">.*Conectar de novo<\/a>/);
    expect(semNumeros).toContain('Os formatos aparecem com o alcance de cada post, quando a Meta mandar os números.');
    expect(semNumeros).toContain('<span class="rx-num-v">Sem número</span>');
    expect(semNumeros).toContain('Os 50 posts de 14/09 a 26/11, 0 com os números');
    expect(semNumeros).toContain('Ainda não há post com 100 alcançados ou mais fora das últimas 48 horas para comparar.');
    expect(semNumeros).not.toContain('aria-label="Alcance mediano por formato"');
    expect(semNumeros).not.toContain('O melhor alcance mediano');
    expect(semNumeros).not.toContain('NaN');
  });

  it('quem só vê (sem conectar contas): a faixa e nenhum botão para Contas conectadas', () => {
    const html = pagina(resposta({ reading: { situation: 'lido', read_at: local(2026, 11, 28, 7, 22), next_at: null, metrics_permission: false } }), {
      podeConectar: false,
      carga: { tipo: 'ok', r: { ...ranking(), availability: { status: 'sem_regem' }, ranking: null } },
    });
    expect(html).toContain('Você vê o raio-x, mas não muda');
    expect(html).toContain('A Meta não deixa ler os números dos posts');
    expect(html).toContain('Os produtos aparecem com o Regem ligado');
    expect(html).not.toContain('href="/contas"');
    expect(pagina(vazio('sem_conta'), { podeConectar: false })).not.toContain('href="/contas"');
    expect(pagina(resposta())).not.toContain('Você vê o raio-x, mas não muda');
  });
});

describe('Os produtos para o conteúdo', () => {
  it('os destaques: vende bem e nunca apareceu, subindo e margem boa com o que falta', () => {
    expect(textoDe(fraseNuncaApareceu(PRODUTOS, 50))).toBe(
      'Trio Kids, o 2º mais vendido (429 pedidos), e Trio 01 · carne dupla, o 3º (383, subindo 19%): nenhum dos dois foi citado nas legendas dos 50 posts lidos e nenhum tem foto em Fotos.',
    );
    const umComFoto = PRODUTOS.map((p) => (p.code === 'e2850c10' ? { ...p, seen: { ...p.seen, photos: 1 } } : p));
    expect(textoDe(fraseNuncaApareceu(umComFoto, null))).toContain('nas legendas dos posts lidos; 1 deles tem foto em Fotos para usar.');
    expect(textoDe(fraseNuncaApareceu(PRODUTOS.map((p) => ({ ...p, highlights: [] })), 50))).toBe('Nenhum: os mais vendidos já apareceram nas legendas dos posts.');
    expect(textoDe(fraseSubindo(PRODUTOS))).toBe(
      'Trio 01 · carne dupla, de 322 para 383 pedidos (+19%); Batata com cheddar e bacon (G), de 194 para 322 pedidos (+66%); Tô com visita em casa, de 52 para 134 pedidos (+158%, a maior receita das 4 semanas).',
    );
    expect(textoDe(fraseSubindo([]))).toBe('Nenhum produto subindo contra as 4 semanas antes.');
    const falta = fraseMargemBoa(PRODUTOS);
    expect(falta.falta).toBe(true);
    expect(textoDe(falta.trechos)).toContain('Ainda não dá: o custo dos produtos não chega do Regem');
    const comCusto = PRODUTOS.map((p, i) => ({ ...p, margin_percent: 40 + i, margin_micros: '1000000', highlights: i === 8 ? ['margem_boa_pouca_venda'] : p.highlights }));
    expect(fraseMargemBoa(comCusto)).toEqual({ falta: false, trechos: [{ b: 'Trio 07' }, ' (margem de 48%, 236 pedidos)', ': candidatos a destaque ou promoção.'] });
  });

  it('o "sem código" (D-PC-35): fora do ranking, com os pedidos, a receita e os nomes', () => {
    expect(sem(textoDe(fraseSemCodigo({ orders: 382, revenue_micros: '15263000000', names: ['Combo da casa', 'Refri lata'] })))).toBe(
      '382 pedidos (R$ 15.263) chegaram sem o código do produto do Regem nas 4 semanas. Ficam fora do ranking até o código do produto estar ligado no Regem. Os nomes que mais chegaram assim: Combo da casa, Refri lata.',
    );
    expect(sem(textoDe(fraseSemCodigo({ orders: 1, revenue_micros: '30000000', names: [] })))).toBe(
      '1 pedido (R$ 30) chegou sem o código do produto do Regem nas 4 semanas. Ficam fora do ranking até o código do produto estar ligado no Regem.',
    );
    expect(textoDe(fraseSemCodigo({ orders: 0, revenue_micros: '0', names: [] }))).toBe('Todos os itens das 4 semanas chegaram com o código do produto do Regem.');
  });

  it('a ordem pelos pedidos e pela receita, o período e os produtos citados', () => {
    expect(produtosNaOrdem(PRODUTOS, 'pedidos').map((p) => p.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(produtosNaOrdem(PRODUTOS, 'receita').slice(0, 3).map((p) => p.name)).toEqual(['Tô com visita em casa', 'Trio 08', 'Trio 01 · carne dupla']);
    expect(periodoDosProdutos(ranking().ranking!)).toBe('Pedidos confirmados de 31/10 a 27/11, contra os 28 dias antes');
    expect(textoDe(fraseDosProdutosCitados(PRODUTOS)!)).toBe(
      'Produtos citados: Batata com cheddar e bacon (G) em 5 posts, Trio 08 em 1, Trio 09 em 1, Batata frita (G) em 1. Trio Kids e Trio 01 · carne dupla, o 2º e o 3º mais vendidos, em nenhum.',
    );
  });

  it('no Lite, os destaques, a ordem e os 5 primeiros; no Pro, os 10, o código e o "sem código"', () => {
    const lite = produtos(PRONTOS);
    expect(lite).toContain('Os produtos para o conteúdo <span class="st st--espera">Sem IA</span>');
    expect(lite).toContain('Pedidos confirmados de 31/10 a 27/11, contra os 28 dias antes');
    expect(lite).toContain('Vende bem e nunca apareceu');
    expect(lite).toContain('<b>Trio Kids</b>, o 2º mais vendido (429 pedidos)');
    expect(lite).toContain('rx-destaque rx-destaque--falta');
    expect(lite).toContain('<button type="button" aria-pressed="true">Por pedidos</button><button type="button" aria-pressed="false">Por receita</button>');
    expect(linhasDaTabela(lite, 'rx-tab--produtos')).toBe(5);
    expect(lite).toContain('1. Trio 08');
    expect(lite).toContain('data-rot="Receita"><span>R$ 16.292</span>');
    expect(lite).toContain('<span class="st st--aguardando">Nunca apareceu</span>');
    expect(lite).toContain('5 posts, o último em 26/11');
    expect(lite).toContain('<span class="eixo-nota">sem custo no Regem</span>');
    expect(lite).toContain('−29%<span class="sr-only"> (caindo)</span>');
    expect(lite).toContain('“Nunca apareceu”</b> conta, por enquanto, só a legenda dos 50 posts lidos.');
    expect(lite).toContain('aria-expanded="false" aria-controls="rx-produtos"');
    expect(lite).not.toContain('Por que pelo produto do Regem');
    expect(lite).not.toContain('sem o código do produto do Regem');
    expect(lite).not.toContain('rx-cod');
    const pro = produtos(PRONTOS, 'pro');
    expect(linhasDaTabela(pro, 'rx-tab--produtos')).toBe(10);
    expect(pro).toContain('produto do Regem <span class="rx-cod">fad6a3a3</span> · 478 vendidos');
    expect(pro).toContain('<span class="st st--info">Novo</span>');
    expect(pro).toContain('Os 10 primeiros, de 12 produtos com venda nas 4 semanas.');
    expect(pro).toContain('Por que pelo produto do Regem');
    expect(pro).toContain('O <b>Trio 08</b> (478 pedidos) chegou com 4 nomes nas 4 semanas.');
    expect(pro).toContain('<span>Burger 08 Trio - Burguer + Batata + Refri</span>');
    expect(pro).toContain('<b>382 pedidos (R$ 15.263) chegaram sem o código do produto do Regem</b> nas 4 semanas.');
    expect(pro).not.toContain('Ver detalhes');
  });

  it('os estados do ranking: carregando, erro, sem Regem, sem permissão, sem pedidos e poucos pedidos', () => {
    expect(produtos({ tipo: 'carregando' })).toContain('Abrindo os produtos…');
    const erro = produtos({ tipo: 'erro', texto: 'Sem conexão.' });
    expect(erro).toContain('Não deu para abrir os produtos');
    expect(erro).toContain('Tentar de novo');
    expect(erro).toContain('Sem conexão. Nada foi perdido; o raio-x acima vale.');
    const semRegem = produtos({ tipo: 'ok', r: { ...ranking(), availability: { status: 'sem_regem' }, ranking: null } });
    expect(semRegem).toContain('Os produtos aparecem com o Regem ligado');
    expect(semRegem).toContain('href="/contas"');
    expect(produtos({ tipo: 'ok', r: { ...ranking(), availability: { status: 'sem_regem' }, ranking: null } }, 'lite', false)).not.toContain('href="/contas"');
    expect(produtos({ tipo: 'ok', r: { ...ranking(), availability: { status: 'sem_permissao' }, ranking: null } })).toContain('Os números de venda ficam para quem vê Resultados');
    expect(produtos({ tipo: 'ok', r: { ...ranking(), availability: { status: 'desligado_pela_liame' }, ranking: null } })).toBe('');
    const nenhum = produtos({ tipo: 'ok', r: ranking({ status: 'sem_pedidos', orders: 0, products: [], products_total: 0 }) });
    expect(nenhum).toContain('Nenhum pedido confirmado nas 4 semanas');
    expect(nenhum).toContain('De 31/10 a 27/11, o Regem não mandou pedido confirmado com o código do produto.');
    expect(nenhum).not.toContain('Ver detalhes');
    const poucos = produtos({ tipo: 'ok', r: ranking({ status: 'poucos_pedidos', orders: 12, products: PRODUTOS.slice(0, 2), products_total: 2 }) });
    expect(poucos).toContain('<b>Ainda são poucos pedidos para um ranking firme:</b> 12 nas 4 semanas, e o ranking firma a partir de 20.');
    expect(linhasDaTabela(poucos, 'rx-tab--produtos')).toBe(2);
  });
});

describe('o cartão em Minha marca e a subtela', () => {
  it('os três números (D-PC-30), o botão que abre a página e o cartão que some sem a função', () => {
    expect(linhaDoCartao(resposta(), AGORA)).toBe('Reels alcança 3,5× a foto · melhor faixa: sexta, das 17h às 19h59 · alcance das últimas 4 semanas: −50%');
    const html = renderToStaticMarkup(createElement(CartaoDoRaioXVista, { r: resposta(), brandId: MARCA, agora: AGORA }));
    expect(html).toContain('<h2 id="rx-mk-t">Raio-x do Instagram</h2><span class="st st--espera">Sem IA</span>');
    expect(html).toContain(`href="/marca/raio-x?marca=${MARCA}"`);
    expect(html).toContain('Abrir o raio-x');
    expect(renderToStaticMarkup(createElement(CartaoDoRaioXVista, { r: vazio('desligado_pela_liame'), brandId: MARCA, agora: AGORA }))).toBe('');
    expect(linhaDoCartao(vazio('sem_conta'), AGORA)).toBe('Conecte o Instagram para ver o raio-x: os formatos, as horas e o que funcionou.');
    expect(linhaDoCartao(vazio('duas_contas'), AGORA)).toContain('Há duas contas do Instagram');
    const comecando = resposta({ reading: { situation: 'primeira_leitura', read_at: null, next_at: null, metrics_permission: true }, xray: null });
    expect(linhaDoCartao(comecando, AGORA)).toBe('Lendo o Instagram até 12 meses atrás…');
    const soFotos = resposta({ xray: { ...RAIO_X, formats: [RAIO_X.formats[2]!], trend: { ...RAIO_X.trend, previous: { ...RAIO_X.trend.previous, reach_mean: null } } } });
    expect(linhaDoCartao(soFotos, AGORA)).toBe('Foto: alcance mediano de 518 · melhor faixa: sexta, das 17h às 19h59');
  });

  it('a subtela tem título na trilha e os modos Lite e Pro, com a permissão de ver Minha marca', () => {
    expect(tituloDa('/marca/raio-x')).toBe('Minha marca · Raio-x do Instagram');
    expect(temModos('/marca/raio-x', (p) => p === 'dossie.ver')).toBe(true);
    expect(temModos('/marca/raio-x', () => false)).toBe(false);
  });
});
