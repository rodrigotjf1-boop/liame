import { describe, expect, it } from 'vitest';
import {
  aindaContando,
  naJanela,
  ordemDoCardapio,
  type PostDaRegua,
  porqueDoCardapio,
  porqueDoPost,
  type ProdutoDoRanking,
  produtoDaLegenda,
  propostaDaSugestao,
  quantasAbrem,
  type RankingDeProdutos,
  reguaDoPost,
} from '../src/conteudo/sugestoes-de-campanha.js';

// PC9, parte 2: as regras puras das sugestões de campanha (P50, D-PC-53 a D-PC-58 e D-PC-62), sem banco. Cada regra tem o
// caso que passa e o que não passa: os 20% melhores dos últimos 50 lidos, os 3 pedidos, a janela de 24 horas a 7 dias, o
// tipo que vira campanha, a campanha que já existe, a recusa da Meta, as vagas e a proposta.

const AGORA = new Date('2026-12-01T15:00:00Z');
const horasAntes = (h: number): string => new Date(AGORA.getTime() - h * 3_600_000).toISOString();
let seq = 0;
const post = (o: Partial<PostDaRegua> & { horas: number; valor?: number; alcance?: number }): PostDaRegua => {
  seq += 1;
  const alcance = o.alcance ?? 1000;
  // O valor por mil: os envios (e nenhum salvo) que dão a taxa pedida.
  const envios = Math.round(((o.valor ?? 1) * alcance) / 1000);
  return {
    id: o.id ?? `1790000${String(seq).padStart(4, '0')}`,
    kind: o.kind ?? 'foto',
    caption: o.caption ?? '',
    published_at: horasAntes(o.horas),
    reach: alcance,
    shares: envios,
    saved: 0,
    metrics_read_at: 'metrics_read_at' in o ? (o.metrics_read_at ?? null) : horasAntes(1),
  };
};
/** 30 posts antigos (de 8 a 37 dias), de 1 a 10 por mil, para a régua ter base. */
const antigos = (): PostDaRegua[] => Array.from({ length: 30 }, (_, i) => post({ horas: 24 * (8 + i), valor: 1 + (i % 10) }));
const regua = (posts: PostDaRegua[], o: { pedidos?: Record<string, number>; comCampanha?: string[]; recusados?: string[] } = {}) =>
  reguaDoPost({ posts, pedidos: new Map(Object.entries(o.pedidos ?? {})), comCampanha: new Set(o.comCampanha), recusados: new Set(o.recusados), agora: AGORA });

describe('a régua do post que foi bem (D-PC-57 e D-PC-58)', () => {
  it('os 20% melhores dos últimos 50 lidos: a linha é a posição ceil(20%) e o post acima dela passa; abaixo, não', () => {
    const bom = post({ id: '1791', horas: 30, valor: 20 });
    const fraco = post({ id: '1792', horas: 30, valor: 2 });
    const r = regua([...antigos(), bom, fraco]);
    // 32 lidos: a linha é o 7º (ceil de 6,4).
    expect(r.pool).toBe(32);
    expect(r.lineRank).toBe(7);
    expect(r.candidatos.map((c) => c.id)).toEqual(['1791']);
    expect(r.candidatos[0]).toMatchObject({ reason: 'engajamento', priority: 2, rank: 1, value: 20, orders: 0 });
    expect(r.best[0]).toMatchObject({ id: '1791', value: 20 });
  });

  it('só os últimos 50 lidos entram na conta (o mais velho fica de fora) e o post sem os números não é lido', () => {
    const muitos = Array.from({ length: 55 }, (_, i) => post({ horas: 24 * (8 + i), valor: 5 }));
    const semNumeros = post({ id: '1793', horas: 30, valor: 50, metrics_read_at: null });
    const r = regua([...muitos, semNumeros]);
    expect(r.pool).toBe(50);
    expect(r.lineRank).toBe(10);
    expect(r.candidatos).toEqual([]);
  });

  it('a posição só conta com 100 alcançados ou mais; com menos de 5 lidos, a régua dos 20% não vale', () => {
    const pequeno = post({ id: '1794', horas: 30, valor: 200, alcance: 50 });
    expect(regua([...antigos(), pequeno]).candidatos).toEqual([]);
    const poucos = [post({ horas: 200, valor: 1 }), post({ horas: 300, valor: 1 }), post({ id: '1795', horas: 30, valor: 30 })];
    const r = regua(poucos);
    expect(r.lineRank).toBeNull();
    expect(r.candidatos).toEqual([]);
  });

  it('3 pedidos pelo link bastam, mesmo abaixo da linha; 2, não; o que trouxe pedidos vem antes na fila', () => {
    const tres = post({ id: '1796', horas: 50, valor: 1 });
    const dois = post({ id: '1797', horas: 50, valor: 1 });
    const bom = post({ id: '1798', horas: 30, valor: 20 });
    const r = regua([...antigos(), tres, dois, bom], { pedidos: { '1796': 3, '1797': 2 } });
    expect(r.candidatos.map((c) => [c.id, c.reason])).toEqual([
      ['1796', 'pedidos'],
      ['1798', 'engajamento'],
    ]);
    expect(r.candidatos[0]).toMatchObject({ priority: 1, score: 3, orders: 3 });
  });

  it('a janela: de 24 horas a 7 dias depois de publicado; "ainda contando" até 48 horas', () => {
    const novo = post({ id: '1801', horas: 23, valor: 20 });
    const naBorda = post({ id: '1802', horas: 24, valor: 20 });
    const seteDias = post({ id: '1803', horas: 168, valor: 20 });
    const passou = post({ id: '1804', horas: 169, valor: 20 });
    const r = regua([...antigos(), novo, naBorda, seteDias, passou]);
    expect(r.candidatos.map((c) => c.id).sort()).toEqual(['1802', '1803']);
    expect(naJanela(horasAntes(23.9), AGORA)).toBe(false);
    expect(naJanela(horasAntes(168.1), AGORA)).toBe(false);
    expect(aindaContando(horasAntes(47), AGORA)).toBe(true);
    expect(aindaContando(horasAntes(48), AGORA)).toBe(false);
    expect(r.candidatos.find((c) => c.id === '1802')!.expires_at).toBe(new Date(Date.parse(horasAntes(24)) + 7 * 86_400_000).toISOString());
  });

  it('só o Reels, a foto e o carrossel; sem campanha pedida ou criada; e o que a Meta recusou não volta', () => {
    const video = post({ id: '1805', horas: 30, valor: 20, kind: 'video' });
    const comCampanha = post({ id: '1806', horas: 30, valor: 19, kind: 'reels' });
    const recusado = post({ id: '1807', horas: 30, valor: 18, kind: 'carrossel' });
    const carrossel = post({ id: '1808', horas: 30, valor: 17, kind: 'carrossel' });
    const r = regua([...antigos(), video, comCampanha, recusado, carrossel], { comCampanha: ['1806'], recusados: ['1807'] });
    expect(r.candidatos.map((c) => [c.id, c.kind])).toEqual([['1808', 'carrossel']]);
  });
});

const produto = (o: Partial<ProdutoDoRanking> & { code: string; rank: number; highlights: string[] }): ProdutoDoRanking => ({
  name: `Produto ${o.code}`,
  other_names: [],
  orders: 100,
  quantity: '120',
  revenue_micros: '1000000',
  previous: { orders: 80, quantity: '90', revenue_micros: '800000' },
  trend: 'estavel',
  trend_percent: null,
  margin_micros: null,
  margin_percent: null,
  seen: { instagram_posts: 0, last_post_at: null, photos: 0 },
  ...o,
});
const ranking = (products: ProdutoDoRanking[], status = 'pronto'): RankingDeProdutos => ({
  status,
  from: '2026-11-03',
  to: '2026-11-30',
  previous_from: '2026-10-06',
  previous_to: '2026-11-02',
  days: 28,
  minimum_orders: 20,
  orders: 500,
  products,
  products_total: products.length,
  without_code: { orders: 0, revenue_micros: '0', names: [] },
});

describe('a sugestão pelo cardápio (D-PC-62)', () => {
  it('a ordem do ranking: vende bem e nunca apareceu, margem boa e pouca venda, subindo; no mesmo porquê, a posição; um produto uma vez', () => {
    const r = ranking([
      produto({ code: 'sub', rank: 1, highlights: ['subindo'] }),
      produto({ code: 'nunca3', rank: 3, highlights: ['vende_bem_nunca_apareceu', 'subindo'] }),
      produto({ code: 'nunca2', rank: 2, highlights: ['vende_bem_nunca_apareceu'] }),
      produto({ code: 'margem', rank: 9, highlights: ['margem_boa_pouca_venda'] }),
      produto({ code: 'sem', rank: 4, highlights: [] }),
    ]);
    expect(ordemDoCardapio(r, new Set()).map((c) => [c.code, c.reason])).toEqual([
      ['nunca2', 'vende_bem_nunca_apareceu'],
      ['nunca3', 'vende_bem_nunca_apareceu'],
      ['margem', 'margem_boa_pouca_venda'],
      ['sub', 'subindo'],
    ]);
    // O produto de um post que já está numa sugestão fica de fora; com o ranking sem pedidos suficientes, nada.
    expect(ordemDoCardapio(r, new Set(['nunca2'])).map((c) => c.code)).toEqual(['nunca3', 'margem', 'sub']);
    expect(ordemDoCardapio(ranking(r.products, 'poucos_pedidos'), new Set())).toEqual([]);
  });

  it('o produto da legenda do post (pelo nome do ranking, como palavras inteiras) e o porquê do cardápio com os números', () => {
    const r = ranking([produto({ code: 'ab4e13c2', rank: 4, name: 'Batata com cheddar e bacon (G)', highlights: ['subindo'], trend: 'subindo', quantity: '322', previous: { orders: 150, quantity: '194', revenue_micros: '1' } })]);
    expect(produtoDaLegenda('É cheddar derretendo: a batata com cheddar e bacon chegou!', r)?.code).toBe('ab4e13c2');
    expect(produtoDaLegenda('Sextou com a galera', r)).toBeNull();
    const kids = produto({ code: 'e2850c10', rank: 2, name: 'Trio Kids', highlights: ['vende_bem_nunca_apareceu'], quantity: '429' });
    expect(porqueDoCardapio({ reason: 'vende_bem_nunca_apareceu', produto: kids }, r).text).toBe(
      'É o 2º mais vendido (429 nas 4 semanas até 30/11) e nunca apareceu no Instagram. Não há foto nem vídeo dele em Fotos. O anúncio sai de um post que já foi bem: primeiro o post; com o post medido, a campanha.',
    );
  });

  it('o porquê do post, com o número, a posição, a média do formato e o produto que sobe no caixa', () => {
    const r = ranking([produto({ code: 'ab4e13c2', rank: 4, name: 'Batata com cheddar e bacon (G)', highlights: ['subindo'], trend: 'subindo', quantity: '322', previous: { orders: 150, quantity: '194', revenue_micros: '1' } })]);
    const p = porqueDoPost(
      { reason: 'engajamento', value: 18.8, rank: 1, orders: 0, kind: 'foto' },
      { pool: 50, lineRank: 10, formats: [{ kind: 'foto', posts: 39, value: 2.8 }] },
      r.products[0]!,
      r,
      '2026-11-27T10:22:00Z',
      'America/Sao_Paulo',
    );
    expect(p.text).toBe(
      'Teve 18,8 envios e salvos por mil alcançados, o melhor dos seus 50 posts lidos (as fotos têm 2,8 em média). Os 20% melhores vão até o 10º. Batata com cheddar e bacon (G) também sobe no caixa: 322 vendidos nas 4 semanas até 30/11, contra 194 nas 4 de antes.',
    );
    expect(p.source).toBe('Leitura do Instagram de sex 27/11, 07:22; o cardápio do Regem, pelo código do produto (ab4e13c2).');
  });
});

describe('as vagas (D-PC-53): no máximo 2 abertas e 3 novas por semana', () => {
  it('abre o menor entre as vagas abertas e as da semana', () => {
    expect(quantasAbrem(0, 0)).toBe(2);
    expect(quantasAbrem(1, 1)).toBe(1);
    expect(quantasAbrem(2, 2)).toBe(0);
    expect(quantasAbrem(0, 2)).toBe(1);
    expect(quantasAbrem(0, 3)).toBe(0);
    expect(quantasAbrem(1, 3)).toBe(0);
    expect(quantasAbrem(3, 0)).toBe(0);
  });
});

describe('a proposta (D-PC-55 e D-PC-56)', () => {
  const base = {
    reason: 'engajamento' as const,
    planObjective: 'engajamento',
    planMetric: null,
    hoje: '2026-11-28',
    mes: { teto: 5_500_000_000, sobra: 412_000_000, diasQueFaltam: 3, periodo: '2026-11' },
    tetoPorCampanha: 80_000_000,
    topo: { teto: 1_375_000_000, usado: 0, dias: 3 },
    loja: { id: '00000000-0000-4000-8000-000000000001', raioDeEntrega: 4, cardapio: true },
  };

  it('R$ 6 por dia, por 5 dias; o objetivo pelo do plano; o raio de 5 km fora de pedidos', () => {
    expect(propostaDaSugestao(base)).toMatchObject({
      objective: 'alcance',
      objective_reason: 'plano',
      daily_budget_micros: 6_000_000,
      days: 5,
      total_micros: 30_000_000,
      end_date: '2026-12-03',
      radius_km: 5,
      radius_source: 'padrao',
      budget: { status: 'cabe', remaining_micros: 412_000_000, days_left: 3 },
    });
    expect(propostaDaSugestao({ ...base, planObjective: 'marca' }).objective).toBe('alcance');
    expect(propostaDaSugestao({ ...base, planObjective: 'seguidores' }).objective).toBe('seguidores');
    expect(propostaDaSugestao({ ...base, planObjective: 'sugerir', planMetric: 'seguidores' }).objective).toBe('seguidores');
    expect(propostaDaSugestao({ ...base, planObjective: 'sugerir', planMetric: 'envios' }).objective).toBe('alcance');
    expect(propostaDaSugestao({ ...base, planObjective: null })).toMatchObject({ objective: 'alcance', objective_reason: 'sem_plano' });
  });

  it('o post que trouxe pedidos e o plano de produto vão como pedidos, no raio de entrega; sem cardápio, WhatsApp', () => {
    expect(propostaDaSugestao({ ...base, reason: 'pedidos' })).toMatchObject({ objective: 'cardapio', objective_reason: 'trouxe_pedidos', radius_km: 4, radius_source: 'entrega' });
    expect(propostaDaSugestao({ ...base, planObjective: 'produto' })).toMatchObject({ objective: 'cardapio', radius_km: 4 });
    expect(propostaDaSugestao({ ...base, reason: 'pedidos', loja: { ...base.loja, cardapio: false } })).toMatchObject({ objective: 'whatsapp', objective_reason: 'sem_cardapio', radius_km: 5 });
  });

  it('alcance e seguidores dentro dos 25% do teto: sem espaço, vai como pedidos e diz por quê', () => {
    const cheio = { ...base, topo: { teto: 1_375_000_000, usado: 1_360_000_000, dias: 3 } };
    expect(propostaDaSugestao(cheio)).toMatchObject({ objective: 'cardapio', objective_reason: 'sem_espaco_no_topo' });
  });

  it('a verba baixa para o que sobra no mês (em reais inteiros); abaixo de R$ 1 por dia, acabou; sem teto, sem conta; e o teto por campanha', () => {
    expect(propostaDaSugestao({ ...base, mes: { ...base.mes, sobra: 14_000_000 } })).toMatchObject({ daily_budget_micros: 4_000_000, total_micros: 20_000_000, budget: { status: 'baixou' } });
    expect(propostaDaSugestao({ ...base, mes: { ...base.mes, sobra: 2_000_000 } })).toMatchObject({ daily_budget_micros: 6_000_000, budget: { status: 'acabou' } });
    expect(propostaDaSugestao({ ...base, mes: { ...base.mes, sobra: -50_000_000 } }).budget.status).toBe('acabou');
    expect(propostaDaSugestao({ ...base, mes: { teto: null, sobra: null, diasQueFaltam: 3, periodo: '2026-11' } })).toMatchObject({ daily_budget_micros: 6_000_000, budget: { status: 'sem_teto' } });
    expect(propostaDaSugestao({ ...base, tetoPorCampanha: 5_500_000 })).toMatchObject({ daily_budget_micros: 5_000_000, budget: { status: 'cabe' } });
  });
});
