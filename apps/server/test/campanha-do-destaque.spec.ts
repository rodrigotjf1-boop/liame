import { describe, expect, it } from 'vitest';
import { planoDaCampanhaNova } from '../src/campanhas/campanha-nova-plano.js';
import {
  type CandidatoDoDestaque,
  codigoDoCupomDoDestaque,
  cupomDaOferta,
  type CupomDaLista,
  cupomDoDestaque,
  descontoCopiado,
  destaqueDoPlano,
  escolherODestaque,
  itemDoDestaque,
  linkComOCupom,
  regraDoCupomExclusivo,
  segundasDaEscolha,
  situacaoDaCampanhaDoDestaque,
} from '../src/conteudo/campanha-do-destaque.js';
import { alcanceDaCampanha, resumoDasCampanhas, situacaoDaCampanhaDoPlano } from '../src/conteudo/campanhas-do-plano.service.js';
import { type PostDaRegua, propostaDaSugestao, reguaDoPost } from '../src/conteudo/sugestoes-de-campanha.js';

// PC9, parte 3: as regras puras da campanha do destaque, do cupom exclusivo e do resumo das campanhas do plano (P50;
// D-PC-53, D-PC-59, D-PC-60, D-PC-61, D-PC-63 e D-PC-64), sem banco. Cada regra tem o caso que passa e o que não passa.

const AGORA = new Date('2026-12-07T12:30:00Z'); // seg 07/12, 09:30 em São Paulo (a escolha saiu às 9h)
const PLANO = { de: '2026-11-30', ate: '2026-12-27' };
const OFERTA = destaqueDoPlano({ objective: 'engajamento', highlight: { kind: 'oferta', ref: 'TRIO10: 10% no TRIO 08 pelo cardápio, até 31/12', label: 'TRIO10' } })!;

let seq = 0;
function cand(o: Partial<CandidatoDoDestaque> & { result?: string | null; diff?: number | null }): CandidatoDoDestaque {
  seq += 1;
  return {
    item_id: o.item_id ?? `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`,
    format: o.format ?? 'reels',
    day: o.day ?? '2026-12-01',
    time: o.time ?? '18:00',
    idea: o.idea ?? 'Do pedido à mesa',
    metric: o.metric ?? 'alcance',
    media_id: 'media_id' in o ? (o.media_id ?? null) : `1790${seq}`,
    instagram_kind: 'instagram_kind' in o ? (o.instagram_kind ?? null) : (o.format ?? 'reels'),
    published_at: 'published_at' in o ? (o.published_at ?? null) : '2026-12-01T21:00:00Z',
    measure:
      'measure' in o
        ? (o.measure ?? null)
        : { status: o.result === undefined || o.result !== null ? 'feito' : 'esperando', result: o.result === undefined ? 'acima' : o.result, value: 2940, baseline: 1813, diff_pct: o.diff === undefined ? 62 : o.diff },
    orders: 'orders' in o ? (o.orders ?? null) : 0,
    revenue_micros: o.revenue_micros ?? 0,
    com_campanha: o.com_campanha ?? false,
    recusado: o.recusado ?? false,
    caption: o.caption ?? 'Do pedido à mesa, o smash da casa.',
  };
}

describe('a campanha do destaque: quando ela vale (D-PC-59)', () => {
  it('com destaque (produto, oferta ou evento) ou "Divulgar um produto"; sem isso, nenhuma', () => {
    expect(destaqueDoPlano({ objective: 'engajamento', highlight: { kind: 'produto', ref: 'e2850c10', label: 'Trio Kids' } })?.kind).toBe('produto');
    expect(destaqueDoPlano({ objective: 'engajamento', highlight: { kind: 'evento', ref: '2026-12-12', label: 'Aniversário' } })?.kind).toBe('evento');
    expect(OFERTA.kind).toBe('oferta');
    expect(destaqueDoPlano({ objective: 'produto', highlight: null })?.kind).toBe('objetivo');
    expect(destaqueDoPlano({ objective: 'engajamento', highlight: null })).toBeNull();
  });

  it('os posts do destaque: o produto pelo código, a oferta pelo pilar e pelo produto que ela cita, o evento pelo pilar da data', () => {
    const produto = destaqueDoPlano({ objective: 'engajamento', highlight: { kind: 'produto', ref: 'e2850c10', label: 'Trio Kids' } })!;
    expect(itemDoDestaque({ pillar: 'produto', product_code: 'e2850c10' }, produto, null)).toBe(true);
    expect(itemDoDestaque({ pillar: 'produto', product_code: 'outro' }, produto, null)).toBe(false);
    expect(itemDoDestaque({ pillar: 'oferta', product_code: null }, OFERTA, null)).toBe(true);
    expect(itemDoDestaque({ pillar: 'produto', product_code: 'trio08' }, OFERTA, 'trio08')).toBe(true);
    expect(itemDoDestaque({ pillar: 'produto', product_code: 'trio08' }, OFERTA, null)).toBe(false);
    expect(itemDoDestaque({ pillar: 'data', product_code: null }, { kind: 'evento', ref: '2026-12-12', label: 'Aniversário' }, null)).toBe(true);
    expect(itemDoDestaque({ pillar: 'produto', product_code: 'x' }, { kind: 'objetivo', ref: null, label: null }, null)).toBe(true);
    expect(itemDoDestaque({ pillar: 'bastidor', product_code: null }, { kind: 'objetivo', ref: null, label: null }, null)).toBe(false);
  });

  it('as segundas da escolha: depois de cada semana do plano, enquanto a segunda está dentro dele', () => {
    expect(segundasDaEscolha(PLANO)).toEqual(['2026-12-07', '2026-12-14', '2026-12-21']);
    // O plano de uma semana só não tem segunda de escolha dentro dele.
    expect(segundasDaEscolha({ de: '2026-11-30', ate: '2026-12-06' })).toEqual([]);
  });

  it('a situação: a escolher; sem post acima passa para a semana seguinte; sem nenhuma segunda, o plano termina sem a campanha; uma por plano', () => {
    expect(situacaoDaCampanhaDoDestaque(PLANO, [])).toEqual({ situacao: 'a_escolher', proxima: '2026-12-07' });
    expect(situacaoDaCampanhaDoDestaque(PLANO, [{ week_start: '2026-12-07', status: 'sem_acima' }])).toEqual({ situacao: 'sem_acima', proxima: '2026-12-14' });
    expect(
      situacaoDaCampanhaDoDestaque(PLANO, [
        { week_start: '2026-12-07', status: 'sem_acima' },
        { week_start: '2026-12-14', status: 'sem_acima' },
        { week_start: '2026-12-21', status: 'sem_acima' },
      ]),
    ).toEqual({ situacao: 'sem_campanha', proxima: null });
    expect(situacaoDaCampanhaDoDestaque(PLANO, [{ week_start: '2026-12-07', status: 'escolhido' }])).toEqual({ situacao: 'escolhido', proxima: null });
    // A que falhou tenta de novo: a segunda segue a próxima.
    expect(situacaoDaCampanhaDoDestaque(PLANO, [{ week_start: '2026-12-07', status: 'falhou' }]).proxima).toBe('2026-12-07');
  });
});

describe('como o melhor post é escolhido (D-PC-60)', () => {
  it('só os "Acima da conta" na medida de 48 horas: o da média não entra', () => {
    const media = cand({ result: 'na_media', diff: 13, orders: 5 });
    const acima = cand({ result: 'acima', diff: 48, orders: 0 });
    const { escolhido, linhas } = escolherODestaque([media, acima], AGORA);
    expect(escolhido?.item_id).toBe(acima.item_id);
    expect(linhas.find((l) => l.item_id === media.item_id)?.verdict).toBe('na_media');
  });

  it('o Story não entra, mesmo acima e com mais pedidos', () => {
    const story = cand({ format: 'story', instagram_kind: 'story', result: 'acima', orders: 10 });
    const reels = cand({ result: 'acima', orders: 4 });
    const { escolhido, linhas } = escolherODestaque([story, reels], AGORA);
    expect(escolhido?.item_id).toBe(reels.item_id);
    expect(linhas.find((l) => l.item_id === story.item_id)?.verdict).toBe('story');
  });

  it('o tipo que não vira campanha (o vídeo do feed) não entra', () => {
    const video = cand({ format: 'reels', instagram_kind: 'video', result: 'acima', orders: 9 });
    expect(escolherODestaque([video], AGORA).linhas[0]!.verdict).toBe('nao_vira_anuncio');
    expect(escolherODestaque([video], AGORA).escolhido).toBeNull();
  });

  it('a legenda que cita bebida alcoólica não entra, mesmo acima e com mais pedidos (D-A4-59); a sem legenda entra', () => {
    const chope = cand({ result: 'acima', orders: 10, caption: 'Smash e CHOPE gelado na sexta!' });
    const reels = cand({ result: 'acima', orders: 2 });
    const semLegenda = cand({ result: 'acima', orders: 1, caption: null });
    const { escolhido, linhas } = escolherODestaque([chope, reels, semLegenda], AGORA);
    expect(escolhido?.item_id).toBe(reels.item_id);
    expect(linhas.find((l) => l.item_id === chope.item_id)?.verdict).toBe('legenda_com_bebida');
    expect(linhas.find((l) => l.item_id === semLegenda.item_id)).toMatchObject({ verdict: 'entra', position: 2 });
  });

  it('empate: mais pedidos confirmados ganha, mesmo com a diferença menor', () => {
    const carrossel = cand({ format: 'carrossel', instagram_kind: 'carrossel', result: 'acima', diff: 48, orders: 0, day: '2026-11-30' });
    const reels = cand({ result: 'acima', diff: 30, orders: 4 });
    const { escolhido, linhas } = escolherODestaque([carrossel, reels], AGORA);
    expect(escolhido?.item_id).toBe(reels.item_id);
    expect(linhas.find((l) => l.item_id === carrossel.item_id)).toMatchObject({ verdict: 'entra', position: 2 });
  });

  it('empate nos pedidos: a maior diferença contra a conta', () => {
    const a = cand({ result: 'acima', diff: 25, orders: 2 });
    const b = cand({ result: 'acima', diff: 62, orders: 2 });
    expect(escolherODestaque([a, b], AGORA).escolhido?.item_id).toBe(b.item_id);
  });

  it('nenhum acima: sem campanha naquela semana', () => {
    const { escolhido, linhas } = escolherODestaque([cand({ result: 'na_media', diff: 10 }), cand({ result: 'abaixo', diff: -30 })], AGORA);
    expect(escolhido).toBeNull();
    expect(linhas.map((l) => l.verdict)).toEqual(['na_media', 'abaixo']);
  });

  it('a medida que ainda não saiu, o post que não saiu, o que já tem campanha, o recusado e o que passou da janela não entram', () => {
    const linhas = escolherODestaque(
      [
        cand({ result: null }),
        cand({ media_id: null, published_at: null, measure: null }),
        cand({ result: 'acima', com_campanha: true }),
        cand({ result: 'acima', recusado: true }),
        cand({ result: 'acima', published_at: '2026-11-30T10:00:00Z' }),
      ],
      AGORA,
    ).linhas;
    expect(linhas.map((l) => l.verdict)).toEqual(['medindo', 'nao_saiu', 'com_campanha', 'meta_recusou', 'fora_da_janela']);
  });
});

const TRIO10: CupomDaLista = {
  id: '11111111-1111-4111-8111-111111111111',
  code: 'TRIO10',
  kind: 'percentual',
  percent: '10.00',
  value_micros: null,
  max_discount_micros: '15000000',
  min_order_micros: '40000000',
  valid_until: '2026-12-31',
  active: true,
  conditions: { max_por_cliente: 1, somente_novos: false, min_dias_sem_compra: null },
};

describe('o cupom exclusivo (D-PC-61)', () => {
  const base = { destaque: OFERTA, planoId: '22222222-2222-4222-8222-222222222222', loja: { podeCriar: true }, escritaLigada: true, cupons: [TRIO10], hoje: '2026-12-07' };

  it('o desconto da oferta é o do cupom do Regem que ela cita pelo código (um só, ativo e valendo hoje)', () => {
    expect(cupomDaOferta('TRIO10: 10% no TRIO 08', [TRIO10], '2026-12-07')?.code).toBe('TRIO10');
    expect(cupomDaOferta('10% no TRIO 08', [TRIO10], '2026-12-07')).toBeNull();
    expect(cupomDaOferta('TRIO10', [{ ...TRIO10, active: false }], '2026-12-07')).toBeNull();
    expect(cupomDaOferta('TRIO10', [{ ...TRIO10, valid_until: '2026-12-06' }], '2026-12-07')).toBeNull();
    expect(cupomDaOferta('TRIO10 ou COMBO5', [TRIO10, { ...TRIO10, id: '3', code: 'COMBO5' }], '2026-12-07')).toBeNull();
  });

  it('exclusivo: o código só da campanha e o MESMO desconto do cupom da oferta (nunca um novo)', () => {
    const c = cupomDoDestaque(base);
    expect(c.status).toBe('exclusivo');
    expect(c.code).toBe(codigoDoCupomDoDestaque(base.planoId));
    expect(c.code).toMatch(/^LIAME[0-9A-Z]{5}$/);
    expect(c.discount).toEqual({ kind: 'percentual', percent: '10.00', value_micros: null, max_discount_micros: 15_000_000, min_order_micros: 40_000_000, max_per_customer: 1 });
    const regra = regraDoCupomExclusivo({ code: c.code!, discount: c.discount!, sourceCode: 'TRIO10', sourceValidUntil: '2026-12-31' }, '2026-12-07', '2026-12-12');
    expect(regra).toEqual({
      codigo: c.code,
      nome: 'Campanha do destaque · TRIO10',
      tipo: 'percentual',
      percentual: '10.00',
      teto_desconto_centavos: 1500,
      pedido_minimo_centavos: 4000,
      valido_de: '2026-12-07',
      valido_ate: '2026-12-12',
      condicoes: { max_por_cliente: 1 },
    });
    // O cupom não passa do fim do cupom da oferta: depois dele, seria um desconto que a loja não dá.
    expect(regraDoCupomExclusivo({ code: c.code!, discount: c.discount!, sourceCode: 'TRIO10', sourceValidUntil: '2026-12-10' }, '2026-12-07', '2026-12-12').valido_ate).toBe('2026-12-10');
  });

  it('sem a ligação que cria cupom (cupons.criar), sem a escrita no Regem ou sem a loja no Regem: sem cupom, o link rastreado', () => {
    expect(cupomDoDestaque({ ...base, loja: { podeCriar: false } })).toMatchObject({ status: 'sem_cupons_criar', code: null });
    expect(cupomDoDestaque({ ...base, escritaLigada: false })).toMatchObject({ status: 'escrita_desligada', code: null });
    expect(cupomDoDestaque({ ...base, loja: null })).toMatchObject({ status: 'sem_regem', code: null });
  });

  it('o destaque de produto, de evento ou "Divulgar um produto" não tem cupom; a oferta sem cupom citado, nem o que não se copia', () => {
    expect(cupomDoDestaque({ ...base, destaque: { kind: 'produto', ref: 'trio08', label: 'TRIO 08' } }).status).toBe('sem_oferta');
    expect(cupomDoDestaque({ ...base, destaque: { kind: 'evento', ref: '2026-12-12', label: 'TRIO10 no aniversário' } }).status).toBe('sem_oferta');
    expect(cupomDoDestaque({ ...base, cupons: [] }).status).toBe('sem_cupom_da_oferta');
    expect(cupomDoDestaque({ ...base, cupons: [{ ...TRIO10, conditions: { somente_novos: true } }] }).status).toBe('cupom_da_oferta_nao_copia');
    expect(cupomDoDestaque({ ...base, cupons: [{ ...TRIO10, kind: 'outro' }] }).status).toBe('cupom_da_oferta_nao_copia');
    expect(descontoCopiado({ ...TRIO10, max_discount_micros: '1500001' })).toBeNull();
  });

  it('o cupom vai no link do cardápio do anúncio, e o plano da ferramenta recusa o pedido em que ele não está', () => {
    expect(linkComOCupom('https://app.dmsregem.com/c/abc', 'LIAMEX1Y2Z')).toBe('https://app.dmsregem.com/c/abc?cupom=LIAMEX1Y2Z');
    const regra = regraDoCupomExclusivo({ code: 'LIAMEX1Y2Z', discount: descontoCopiado(TRIO10)!, sourceCode: 'TRIO10', sourceValidUntil: null }, '2026-12-07', '2026-12-12');
    const estado = {
      campanha: '33333333-3333-4333-8333-333333333333',
      marca: '44444444-4444-4444-8444-444444444444',
      nome: 'TRIO10 · campanha do destaque',
      objetivo: 'cardapio',
      peca: null,
      midia: { id: '17900001', tipo: 'reels', legenda: '' },
      pagina: { id: '10', nome: 'Mister' },
      instagram: { id: '1784', nome: '@mister' },
      loja: { id: '55555555-5555-4555-8555-555555555555', nome: 'Centro', latitude: -22.9, longitude: -43.1 },
      raio_km: 4,
      verba_diaria_micros: 6_000_000,
      moeda: 'BRL',
      fim: '2026-12-12',
      fuso: 'America/Sao_Paulo',
      link: 'https://app.dmsregem.com/c/abc?cupom=LIAMEX1Y2Z',
      situacao: 'pedida',
      ativa: false,
      cupom: { codigo: 'LIAMEX1Y2Z', regra, loja: '66666666-6666-4666-8666-666666666666', origem: 'TRIO10' },
    };
    expect(planoDaCampanhaNova(estado).ok).toBe(true);
    expect(planoDaCampanhaNova({ ...estado, link: 'https://app.dmsregem.com/c/abc' }).ok).toBe(false);
  });
});

describe('a campanha do destaque nas sugestões', () => {
  it('a proposta: o destaque de oferta e de produto vai como pedidos; o de evento, pelo objetivo do plano', () => {
    const base = {
      planObjective: 'engajamento',
      planMetric: null,
      hoje: '2026-12-07',
      mes: { teto: null, sobra: null, diasQueFaltam: 25, periodo: '2026-12' },
      tetoPorCampanha: null,
      topo: null,
      loja: { id: '55555555-5555-4555-8555-555555555555', raioDeEntrega: 4, cardapio: true },
    };
    expect(propostaDaSugestao({ ...base, reason: 'destaque', destaque: 'oferta' })).toMatchObject({ objective: 'cardapio', objective_reason: 'destaque_oferta', radius_km: 4 });
    expect(propostaDaSugestao({ ...base, reason: 'destaque', destaque: 'produto' }).objective).toBe('cardapio');
    expect(propostaDaSugestao({ ...base, reason: 'destaque', destaque: 'evento' })).toMatchObject({ objective: 'alcance', objective_reason: 'plano' });
  });

  it('os posts do destaque que esperam a escolha não viram "Impulsionar o que foi bem"', () => {
    const agora = new Date('2026-12-03T15:00:00Z');
    const posts: PostDaRegua[] = Array.from({ length: 30 }, (_, i) => ({
      id: `1780${i}`,
      kind: 'foto',
      caption: '',
      published_at: new Date(agora.getTime() - (8 + i) * 86_400_000).toISOString(),
      reach: 1000,
      shares: 1 + (i % 10),
      saved: 0,
      metrics_read_at: agora.toISOString(),
    }));
    posts.push({ id: '17990001', kind: 'reels', caption: '', published_at: new Date(agora.getTime() - 50 * 3_600_000).toISOString(), reach: 1000, shares: 40, saved: 0, metrics_read_at: agora.toISOString() });
    const e = { posts, pedidos: new Map<string, number>(), comCampanha: new Set<string>(), recusados: new Set<string>(), agora };
    expect(reguaDoPost(e).candidatos.map((c) => c.id)).toContain('17990001');
    expect(reguaDoPost({ ...e, esperandoODestaque: new Set(['17990001']) }).candidatos.map((c) => c.id)).not.toContain('17990001');
  });

  it('o post com bebida alcoólica na legenda não vira "Impulsionar o que foi bem" (D-A4-59); o mesmo post sem ela vira', () => {
    const agora = new Date('2026-12-03T15:00:00Z');
    const posts: PostDaRegua[] = Array.from({ length: 30 }, (_, i) => ({
      id: `1781${i}`,
      kind: 'foto',
      caption: '',
      published_at: new Date(agora.getTime() - (8 + i) * 86_400_000).toISOString(),
      reach: 1000,
      shares: 1 + (i % 10),
      saved: 0,
      metrics_read_at: agora.toISOString(),
    }));
    const bem = { id: '17990002', kind: 'reels', published_at: new Date(agora.getTime() - 50 * 3_600_000).toISOString(), reach: 1000, shares: 40, saved: 0, metrics_read_at: agora.toISOString() };
    const e = { pedidos: new Map<string, number>(), comCampanha: new Set<string>(), recusados: new Set<string>(), agora };
    expect(reguaDoPost({ ...e, posts: [...posts, { ...bem, caption: 'Smash duplo saindo da chapa.' }] }).candidatos.map((c) => c.id)).toContain('17990002');
    expect(reguaDoPost({ ...e, posts: [...posts, { ...bem, caption: 'Smash duplo e uma Heineken bem gelada.' }] }).candidatos.map((c) => c.id)).not.toContain('17990002');
  });
});

describe('as campanhas no resumo do plano (D-PC-63 e D-PC-64)', () => {
  const campanha = (o: { objective: string; spend: number; orders: number | null; revenue: number | null; planned: number }) => ({
    id: '77777777-7777-4777-8777-777777777777',
    name: 'x',
    origin_kind: 'post',
    origin_reason: 'engajamento',
    instagram_media_id: null,
    instagram_kind: null,
    published_at: null,
    objective: o.objective,
    situation: 'no_ar',
    requested_at: '2026-12-01T10:00:00Z',
    starts_on: '2026-12-01',
    ends_on: '2026-12-05',
    daily_budget_micros: 6_000_000,
    spend_micros: o.spend,
    planned_micros: o.planned,
    orders: o.orders,
    revenue_micros: o.revenue,
    cost_per_order_micros: null,
    return: null,
    coupon: null,
    in_rhythm: false,
    action_id: null,
    reach: null,
  });
  const itens = [
    campanha({ objective: 'alcance', spend: 29_400_000, orders: null, revenue: null, planned: 30_000_000 }),
    campanha({ objective: 'cardapio', spend: 17_100_000, orders: 4, revenue: 166_400_000, planned: 30_000_000 }),
  ];

  it('quem vê as campanhas vê os números: a verba, os pedidos e a receita só das campanhas de pedidos, o custo por pedido e o retorno', () => {
    const r = resumoDasCampanhas(itens, true);
    expect(r.count).toBe(2);
    expect(r.totals).toEqual({
      spend_micros: 46_500_000,
      planned_micros: 60_000_000,
      orders: 4,
      revenue_micros: 166_400_000,
      orders_campaigns: 1,
      orders_spend_micros: 17_100_000,
      cost_per_order_micros: 4_275_000,
      return: '9.73',
    });
    expect(r.items).toHaveLength(2);
  });

  it('sem campanhas.ver, o resumo mostra só quantas campanhas', () => {
    expect(resumoDasCampanhas(itens, false)).toEqual({ count: 2, totals: null, items: null });
  });

  it('a situação da campanha: no ar, pausada, terminou (o fim passou) ou o que a campanha nova diz', () => {
    expect(situacaoDaCampanhaDoPlano({ status: 'criada', active: true, end_date: '2026-12-12' }, '2026-12-10')).toBe('no_ar');
    expect(situacaoDaCampanhaDoPlano({ status: 'criada', active: false, end_date: '2026-12-12' }, '2026-12-10')).toBe('pausada');
    expect(situacaoDaCampanhaDoPlano({ status: 'criada', active: true, end_date: '2026-12-05' }, '2026-12-10')).toBe('terminou');
    expect(situacaoDaCampanhaDoPlano({ status: 'nao_criada', active: false, end_date: null }, '2026-12-10')).toBe('nao_criada');
  });

  it('o alcance e a frequência (P50): só quando a campanha começou dentro da janela de 30 dias do alcance lido', () => {
    const lido = { ate: '2026-12-11', pessoas: 400, impressoes: 589 };
    expect(alcanceDaCampanha('2026-12-01', lido)).toEqual({ people: 400, impressions: 589, frequency: '1.47', to: '2026-12-11' });
    // A janela é [ate − 29, ate]: o primeiro dia dela entra; o dia antes, não (o alcance não seria o da campanha inteira).
    expect(alcanceDaCampanha('2026-11-12', lido)).not.toBeNull();
    expect(alcanceDaCampanha('2026-11-11', lido)).toBeNull();
    expect(alcanceDaCampanha('2026-12-11', lido)).not.toBeNull();
    // A campanha que começou depois do último alcance lido: aquele alcance não é dela.
    expect(alcanceDaCampanha('2026-12-12', lido)).toBeNull();
    // Sem pessoas alcançadas, nada a mostrar; sem impressões lidas, a frequência zero.
    expect(alcanceDaCampanha('2026-12-01', { ...lido, pessoas: 0 })).toBeNull();
    expect(alcanceDaCampanha('2026-12-01', { ...lido, impressoes: 0 })).toEqual({ people: 400, impressions: 0, frequency: '0.00', to: '2026-12-11' });
    expect(alcanceDaCampanha('2026-12-01', undefined)).toBeNull();
  });
});
