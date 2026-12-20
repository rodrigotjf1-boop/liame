import { describe, expect, it } from 'vitest';
import {
  conferenciaDoAjuste,
  type EntradaDoAjuste,
  hashDoAjuste,
  type ItemDoAjuste,
  type MedidaDoAjuste,
  mixDepois,
  mudancasQueValem,
  proporAjuste,
  semanasQueMudam,
} from '../src/conteudo/ajuste.js';
import { avisoDoAjuste, prazoDoAjusteEmPalavras } from '../src/conteudo/ajuste-na-atencao.js';
import { avisoDoFimDoPlano, decidirAte, DIAS_DO_AVISO_AO_MISTER, DIAS_DO_AVISO_DO_FIM } from '../src/conteudo/fim-do-plano.js';

// PC8, parte 1 (`plano-conteudo.md` §7.5; D-PC-28, aprovada com o protótipo P47), sem banco: o ajuste da semana, em datas
// fixas (V194: 21/12/2026 é segunda-feira). As três regras do "o que mudar", cada uma com o número: o formato do feed
// abaixo da conta em cada uma das 3 últimas semanas perde metade do que falta para o formato que rendeu mais; a faixa de
// hora que rendeu mais ganha metade dos itens da que rendeu menos; o tema que foi bem volta com outra foto do mesmo
// produto (ou uma foto a produzir). Só nas semanas cujo lote ainda não abriu; cada mudança passa pelas regras R1 a R7 sobre
// o plano inteiro (a que faz outro item reprovar fica de fora); o mix acompanha; o hash do ajuste; o que ainda vale na
// aprovação; e o aviso do fim do plano, 5 dias antes do último dia.

const SEGUNDA = '2026-12-21';

const item = (id: string, day: string, time: string, format: ItemDoAjuste['format'], o: Partial<ItemDoAjuste> = {}): ItemDoAjuste => ({
  id,
  day,
  time,
  format,
  pillar: 'produto',
  metric: 'alcance',
  photoId: null,
  photoKind: null,
  photoToProduce: null,
  idea: `A ideia do item ${id}`,
  cta: null,
  productCode: null,
  dateRef: null,
  why: 'O objetivo pede alcance.',
  trialReel: false,
  pieceStatus: null,
  ...o,
});
const comVideo = (id: string): Partial<ItemDoAjuste> => ({ photoId: id, photoKind: 'video' });
const comFoto = (id: string): Partial<ItemDoAjuste> => ({ photoId: id, photoKind: 'foto_produto' });
const aProduzir = (format: string, due: string): Partial<ItemDoAjuste> => ({ photoToProduce: { what: 'A foto do dia', format, due } });

const medida = (itemId: string, day: string, time: string, format: string, diffPct: number, o: Partial<MedidaDoAjuste> = {}): MedidaDoAjuste => ({
  itemId,
  day,
  time,
  format,
  pillar: 'produto',
  productCode: null,
  idea: `A ideia medida ${itemId}`,
  cta: null,
  photoId: null,
  photoProduct: null,
  metric: 'alcance',
  result: diffPct >= 20 ? 'acima' : diffPct <= -20 ? 'abaixo' : 'na_media',
  diffPct,
  value: 1000,
  baseline: 1000,
  ...o,
});

/** Os itens do plano: duas semanas com o lote aberto (14/12 e 21/12) e duas que ainda podem mudar (28/12 e 04/01). */
const ITENS: ItemDoAjuste[] = [
  item('i1', '2026-12-22', '18:00', 'reels', { ...comVideo('v0'), pieceStatus: 'pronta' }),
  item('i2', '2026-12-23', '20:00', 'reels', { ...aProduzir('video', '2026-12-15'), pieceStatus: 'esperando' }),
  item('i3', '2026-12-29', '18:00', 'reels', comVideo('v1')),
  item('i4', '2026-12-30', '20:00', 'reels', aProduzir('video', '2026-12-22')),
  item('i5', '2026-12-31', '20:00', 'carrossel', comFoto('f1')),
  item('i6', '2027-01-01', '20:00', 'foto', comFoto('f2')),
  item('i7', '2027-01-05', '18:00', 'reels', comVideo('v2')),
  item('i8', '2027-01-06', '20:00', 'foto', comFoto('f3')),
  item('i9', '2027-01-07', '12:00', 'story', comFoto('f4')),
  item('i10', '2027-01-08', '18:00', 'reels', aProduzir('video', '2026-12-29')),
];

/** As medidas das 3 semanas antes da segunda: os Reels abaixo nas três (às 20h), os carrosséis e a foto bem (às 12h). */
const MEDIDAS: MedidaDoAjuste[] = [
  medida('m1', '2026-12-01', '20:00', 'reels', -30),
  medida('m2', '2026-12-02', '12:00', 'foto', 5),
  medida('m3', '2026-12-08', '20:00', 'reels', -25),
  medida('m4', '2026-12-09', '12:00', 'carrossel', 15),
  medida('m5', '2026-12-15', '20:00', 'reels', -40),
  medida('m6', '2026-12-16', '12:00', 'carrossel', 30, { idea: 'Monte o seu TRIO', productCode: 'TRIO08', photoId: 'f-trio', photoProduct: 'Trio 08', metric: 'envios', value: 4.6, baseline: 3.5 }),
];

const entrada = (o: Partial<EntradaDoAjuste> = {}): EntradaDoAjuste => ({
  semana: SEGUNDA,
  hoje: SEGUNDA,
  plano: { de: '2026-12-14', ate: '2027-01-10', mix: { reels: 6, carrossel: 1, foto: 2, story: 1 } },
  itens: ITENS,
  semanasAbertas: new Set(['2026-12-14', '2026-12-21']),
  medidas: MEDIDAS,
  fotos: [
    { id: 'f-trio2', kind: 'foto_produto', product: 'Trio 08' },
    { id: 'v-trio', kind: 'video', product: 'trio  08' },
    { id: 'f-outra', kind: 'foto_produto', product: 'Batata' },
  ],
  ctx: {
    from: '2026-12-14',
    to: '2027-01-10',
    quotaLeft: null,
    cap: { feed: 1, stories: 3, feedGapMin: 180 },
    scheduled: [],
    photosUsed: new Map(),
    productsForSale: null,
    datesAllowed: new Set(),
  },
  ...o,
});

describe('o ajuste da semana: as três regras (D-PC-28)', () => {
  it('só nas semanas cujo lote ainda não abriu: cada regra puxa mudanças concretas, com o número, e o mix acompanha', () => {
    const p = proporAjuste(entrada());
    expect(p.semanas).toEqual(['2026-12-28', '2027-01-04']);
    expect(p.mudancas.map((m) => [m.item_id, m.rule, m.before, m.after])).toEqual([
      // O tema que foi bem (o carrossel de 16/12, 30% acima) volta no primeiro item que pode mudar, com o vídeo do mesmo produto.
      [
        'i3',
        'tema_que_foi_bem',
        { pillar: 'produto', product_code: null, idea: 'A ideia do item i3', cta: null, photo_id: 'v1', photo_to_produce: null, date_ref: null, why: 'O objetivo pede alcance.' },
        expect.objectContaining({ pillar: 'produto', product_code: 'TRIO08', idea: 'Monte o seu TRIO', photo_id: 'v-trio', photo_to_produce: null, date_ref: null }),
      ],
      // Os Reels abaixo da conta nas 3 semanas: metade dos que podem virar carrossel (i4 e i10, a foto a produzir) vira (1).
      ['i4', 'formato_abaixo', { format: 'reels', photo_to_produce: { what: 'A foto do dia', format: 'video', due: '2026-12-22' } }, { format: 'carrossel', photo_to_produce: { what: 'A foto do dia', format: 'foto', due: '2026-12-22' } }],
      // A hora que rendeu mais (12h, o almoço) ganha metade dos itens das 20h que podem mudar (3 → 2).
      ['i5', 'hora_que_rendeu', { time: '20:00' }, { time: '12:00' }],
      ['i6', 'hora_que_rendeu', { time: '20:00' }, { time: '12:00' }],
    ]);
    // Os itens das semanas com o lote aberto não mudam, mesmo sendo Reels das 20h (i2).
    expect(p.mudancas.some((m) => m.item_id === 'i1' || m.item_id === 'i2')).toBe(false);
    expect(p.mixDepois).toEqual({ reels: 5, carrossel: 2, foto: 2, story: 1 });
    const porRegra = Object.fromEntries(p.regras.map((r) => [r.rule, r]));
    expect(porRegra.formato_abaixo).toEqual({
      rule: 'formato_abaixo',
      changes: 1,
      note: 'Os Reels ficaram abaixo da média da conta nas 3 últimas semanas (30% abaixo, 25% abaixo e 40% abaixo): 1 de 2 que faltam vira carrossel.',
    });
    expect(porRegra.hora_que_rendeu).toEqual({
      rule: 'hora_que_rendeu',
      changes: 2,
      note: 'Os itens do almoço renderam mais (16,7% acima) que os da noite (31,7% abaixo): 2 de 3 itens da noite passam para as 12:00.',
    });
    expect(porRegra.tema_que_foi_bem).toEqual({ rule: 'tema_que_foi_bem', changes: 1, note: 'O tema de 16/12 ("Monte o seu TRIO") volta em 29/12, com outra foto de Fotos.' });
    // Cada mudança diz a regra que a puxou, com os números.
    expect(p.mudancas.find((m) => m.item_id === 'i4')!.reason).toBe(
      'Os Reels ficaram abaixo da média da conta nas 3 últimas semanas (30% abaixo, 25% abaixo e 40% abaixo); os carrosséis ficaram 22,5% acima. O formato abaixo da conta perde espaço.',
    );
    expect(p.mudancas.find((m) => m.item_id === 'i3')!.reason).toBe('O tema de 16/12 ("Monte o seu TRIO") ficou 30% acima da média da conta em envios por mil alcançados. O tema que foi bem volta com outra foto.');
    expect(p.base).toMatchObject({
      measured_items: 6,
      bands: [
        { band: 'almoco', items: 3, diff_pct: 16.7 },
        { band: 'noite', items: 3, diff_pct: -31.7 },
      ],
      winner: { item_id: 'm6', day: '2026-12-16', metric: 'envios', value: 4.6, baseline: 3.5, diff_pct: 30 },
    });
    expect(p.base.formats.find((f) => f.format === 'reels')).toEqual({
      format: 'reels',
      weeks: [
        { start: '2026-11-30', items: 1, diff_pct: -30 },
        { start: '2026-12-07', items: 1, diff_pct: -25 },
        { start: '2026-12-14', items: 1, diff_pct: -40 },
      ],
      below_3_weeks: true,
    });
  });

  it('o formato: com menos de 3 semanas medidas ainda não se aplica; com uma semana fora da faixa, nenhum formato perde espaço', () => {
    const duas = proporAjuste(entrada({ medidas: MEDIDAS.filter((m) => m.day >= '2026-12-07') }));
    expect(duas.regras[0]).toEqual({ rule: 'formato_abaixo', changes: 0, note: 'Ainda não se aplica: só 2 semanas medidas das 3 que a regra olha.' });
    expect(duas.mudancas.some((m) => m.rule === 'formato_abaixo')).toBe(false);
    const umaNaMedia = proporAjuste(entrada({ medidas: MEDIDAS.map((m) => (m.itemId === 'm3' ? { ...m, diffPct: -10, result: 'na_media' as const } : m)) }));
    expect(umaNaMedia.regras[0]!.note).toBe('Nenhum formato do feed ficou abaixo da média da conta em cada uma das 3 últimas semanas.');
    // Sem o Reels que pode virar carrossel (só vídeos), a regra diz por quê.
    const soVideos = proporAjuste(entrada({ itens: ITENS.filter((i) => i.id !== 'i4' && i.id !== 'i10') }));
    expect(soVideos.regras[0]!.note).toBe(
      'Os Reels ficaram abaixo da média da conta nas 3 últimas semanas (30% abaixo, 25% abaixo e 40% abaixo), mas as semanas que ainda podem mudar não têm Reels que possam virar carrosséis.',
    );
  });

  it('a hora: com menos de 2 faixas medidas ainda não se aplica; faixas perto (menos de 20 pontos) não mudam nada', () => {
    const umaFaixa = proporAjuste(entrada({ medidas: MEDIDAS.filter((m) => m.time === '20:00') }));
    expect(umaFaixa.regras[1]).toEqual({ rule: 'hora_que_rendeu', changes: 0, note: 'Ainda não se aplica: a regra pede 2 faixas de hora com pelo menos 2 itens do feed medidos cada, nas 4 últimas semanas.' });
    const perto = proporAjuste(entrada({ medidas: MEDIDAS.map((m) => ({ ...m, diffPct: m.time === '12:00' ? 10 : 0, result: 'na_media' as const })) }));
    expect(perto.regras[1]!.note).toBe('As faixas de hora ficaram perto: os itens do almoço ficaram 10% acima e os da noite, na média (menos de 20 pontos de diferença).');
    expect(perto.mudancas.some((m) => m.rule === 'hora_que_rendeu')).toBe(false);
  });

  it('o tema: sem item acima nas 2 últimas semanas nada volta; sem outra foto do produto, volta com uma foto a produzir', () => {
    const semAcima = proporAjuste(entrada({ medidas: MEDIDAS.map((m) => (m.itemId === 'm6' ? { ...m, diffPct: 10, result: 'na_media' as const } : m)) }));
    expect(semAcima.regras[2]).toEqual({ rule: 'tema_que_foi_bem', changes: 0, note: 'Nenhum item do feed ficou acima da média da conta nas 2 últimas semanas.' });
    const semFoto = proporAjuste(entrada({ fotos: [{ id: 'f-outra', kind: 'foto_produto', product: 'Batata' }] }));
    const tema = semFoto.mudancas.find((m) => m.rule === 'tema_que_foi_bem')!;
    expect(tema.after).toMatchObject({ photo_id: null, photo_to_produce: { what: 'Outra foto de Trio 08', format: 'video', due: '2026-12-22' } });
    expect(semFoto.regras[2]!.note).toBe('O tema de 16/12 ("Monte o seu TRIO") volta em 29/12, com uma foto a produzir.');
    // O tema que já volta no plano (a mesma ideia num item que vem) não volta de novo.
    const jaVolta = proporAjuste(entrada({ itens: ITENS.map((i) => (i.id === 'i8' ? { ...i, idea: 'Monte o seu TRIO' } : i)) }));
    expect(jaVolta.regras[2]!.note).toBe('O tema que foi melhor já volta no plano.');
  });

  it('com todas as semanas que faltam já abertas, nada muda, e cada regra diz por quê', () => {
    const p = proporAjuste(entrada({ semanasAbertas: new Set(['2026-12-14', '2026-12-21', '2026-12-28', '2027-01-04']) }));
    expect(p.semanas).toEqual([]);
    expect(p.mudancas).toEqual([]);
    expect(p.regras.map((r) => r.note)).toEqual(Array(3).fill('Não há semana do plano que ainda possa mudar: os lotes das que faltam já abriram.'));
    expect(p.mixDepois).toEqual({ reels: 6, carrossel: 1, foto: 2, story: 1 });
  });

  it('cada mudança passa pelas regras R1 a R7 no plano inteiro: a hora que cai a menos de 3 horas de outro post fica de fora', () => {
    // Um post do feed agendado fora do plano às 13h de 31/12: o carrossel daquele dia não cabe no teto do dia (R2), então
    // não muda de hora; vai o seguinte das 20h (i8).
    const p = proporAjuste(entrada({ ctx: { ...entrada().ctx, scheduled: [{ day: '2026-12-31', time: '13:00', format: 'feed' }] } }));
    expect(p.mudancas.filter((m) => m.rule === 'hora_que_rendeu').map((m) => m.item_id)).toEqual(['i6', 'i8']);
    // A conferência sozinha: a mudança que tira o mix do lugar reprova o item (R3), sem mexer no que já passou.
    const conf = conferenciaDoAjuste(ITENS, entrada().ctx, { reels: 6, carrossel: 1, foto: 2, story: 1 });
    const fora = conf.tentar({ item_id: 'i7', day: '2027-01-05', rule: 'hora_que_rendeu', kind: 'hora', before: { time: '18:00' }, after: { time: '23:00' }, reason: 'x', outcome: null, skipped_reason: null });
    expect(fora).toEqual({ ok: false, motivos: ['R1: Fora da janela: o post sai entre 8h e 22h'] });
    expect(conf.aceitas()).toEqual([]);
  });

  it('a R8 (PC12, parte 1): com a montagem possível, a foto serve ao Reels: o tema volta com a foto do produto num Reels, e a foto pode virar Reels', () => {
    // O tema que foi bem: sem a montagem, o Reels do i3 recebe o vídeo do produto; com ela, a primeira foto do produto.
    expect(proporAjuste(entrada()).mudancas.find((m) => m.item_id === 'i3')!.after.photo_id).toBe('v-trio');
    expect(proporAjuste(entrada({ montagem: true })).mudancas.find((m) => m.item_id === 'i3')!.after.photo_id).toBe('f-trio2');
    // O formato: as fotos abaixo da conta nas 3 semanas e os Reels acima. Sem a montagem, nenhuma foto vira Reels; com ela,
    // metade das que podem mudar vira, com a foto (o vídeo montado sai na peça).
    const medidas = [
      medida('n1', '2026-12-01', '20:00', 'foto', -30),
      medida('n2', '2026-12-02', '12:00', 'reels', 30),
      medida('n3', '2026-12-08', '20:00', 'foto', -25),
      medida('n4', '2026-12-09', '12:00', 'reels', 25),
      medida('n5', '2026-12-15', '20:00', 'foto', -40),
      medida('n6', '2026-12-16', '12:00', 'reels', 35),
    ];
    const itens = [item('j1', '2026-12-29', '18:00', 'foto', comFoto('g1')), item('j2', '2027-01-05', '18:00', 'foto', comFoto('g2'))];
    const base = { itens, medidas, plano: { de: '2026-12-14', ate: '2027-01-10', mix: { reels: 0, carrossel: 0, foto: 2, story: 0 } } };
    expect(proporAjuste(entrada(base)).mudancas.filter((m) => m.rule === 'formato_abaixo')).toEqual([]);
    expect(
      proporAjuste(entrada({ ...base, montagem: true }))
        .mudancas.filter((m) => m.rule === 'formato_abaixo')
        .map((m) => [m.item_id, m.after]),
    ).toEqual([['j1', { format: 'reels' }]]);
  });
});

describe('o hash, o mix e a aprovação', () => {
  it('o hash do ajuste é o mesmo para as mesmas mudanças e muda com qualquer uma; o mix anda com as trocas de formato', () => {
    const p = proporAjuste(entrada());
    const h = hashDoAjuste('plano-1', SEGUNDA, p.mudancas, p.mixDepois);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(hashDoAjuste('plano-1', SEGUNDA, proporAjuste(entrada()).mudancas, p.mixDepois)).toBe(h);
    expect(hashDoAjuste('plano-1', SEGUNDA, p.mudancas.slice(1), p.mixDepois)).not.toBe(h);
    expect(hashDoAjuste('plano-2', SEGUNDA, p.mudancas, p.mixDepois)).not.toBe(h);
    expect(mixDepois({ reels: 0, carrossel: 31, foto: 2, story: 1 }, [{ ...p.mudancas.find((m) => m.kind === 'formato')! }])).toEqual({ reels: 0, carrossel: 31, foto: 2, story: 1 });
  });

  it('na aprovação: o item que mudou, a semana que abriu e a peça que começou ficam de fora, com o motivo; o resto vale', () => {
    const p = proporAjuste(entrada());
    const depois = ITENS.map((i) => (i.id === 'i5' ? { ...i, time: '19:00' } : i.id === 'i3' ? { ...i, pieceStatus: 'esperando' } : i));
    const r = mudancasQueValem(p.mudancas, { ...entrada(), itens: depois });
    expect(r.aplicadas.map((m) => m.item_id)).toEqual(['i4', 'i6']);
    expect(r.puladas.map((x) => [x.mudanca.item_id, x.motivo])).toEqual([
      ['i3', 'semana_abriu'],
      ['i5', 'item_mudou'],
    ]);
    expect(r.conferencias.get('i4')!.every((c) => c.ok)).toBe(true);
    // A semana de 28/12 abriu depois da proposta: as mudanças dela ficam de fora; as de 04/01, não havia.
    const abriu = mudancasQueValem(p.mudancas, { ...entrada(), semanasAbertas: new Set(['2026-12-14', '2026-12-21', '2026-12-28']) });
    expect(abriu.aplicadas).toEqual([]);
    expect(new Set(abriu.puladas.map((x) => x.motivo))).toEqual(new Set(['semana_abriu']));
    expect(semanasQueMudam({ ...entrada(), semanasAbertas: new Set(['2026-12-28']) })).toEqual(['2026-12-21', '2027-01-04']);
  });
});

describe('o ajuste com a função `criacao_ia` (PC13; D-PC-74): o que segura é a peça aprovada, não o lote aberto', () => {
  it('as semanas com o lote aberto entram; o item com a peça feita e não aprovada muda; o aprovado não; sem a função, tudo como hoje', () => {
    // Sem a função (o padrão): as semanas abertas ficam de fora, como no primeiro teste.
    expect(semanasQueMudam(entrada())).toEqual(['2026-12-28', '2027-01-04']);
    expect(semanasQueMudam(entrada({ refazerPecas: false }))).toEqual(['2026-12-28', '2027-01-04']);
    // Com ela, todas a partir da segunda do ajuste.
    expect(semanasQueMudam(entrada({ refazerPecas: true }))).toEqual(['2026-12-21', '2026-12-28', '2027-01-04']);
    // O i1 (Reels das 18h, peça pronta, 22/12) e o i2 (Reels das 20h, peça esperando, 23/12) passam a poder mudar; o i3,
    // com a peça aprovada (o post agendado), fica como está mesmo sendo o primeiro do tema.
    const itens = ITENS.map((i) => (i.id === 'i3' ? { ...i, pieceStatus: 'pronta', pecaAprovada: true } : i));
    const p = proporAjuste(entrada({ itens, refazerPecas: true }));
    expect(p.semanas).toEqual(['2026-12-21', '2026-12-28', '2027-01-04']);
    const mudam = p.mudancas.map((m) => m.item_id);
    expect(mudam).toContain('i2');
    expect(mudam).not.toContain('i3');
    // A mesma entrada sem a função: o i1 e o i2 (semana aberta) e o i3 (peça começada) não mudam.
    const hoje = proporAjuste(entrada({ itens }));
    expect(hoje.mudancas.some((m) => ['i1', 'i2', 'i3'].includes(m.item_id))).toBe(false);
    // O dia de hoje e os que já passaram continuam fora, com ou sem a função.
    const noDia = proporAjuste(entrada({ itens, refazerPecas: true, hoje: '2026-12-23' }));
    expect(noDia.mudancas.some((m) => m.item_id === 'i1' || m.item_id === 'i2')).toBe(false);
  });

  it('na aprovação: a peça aprovada depois da proposta tira o item com `peca_aprovada`; a peça feita depois, não', () => {
    const p = proporAjuste(entrada({ refazerPecas: true }));
    const alvo = p.mudancas[0]!.item_id;
    const aprovada = ITENS.map((i) => (i.id === alvo ? { ...i, pieceStatus: 'pronta', pecaAprovada: true } : i));
    const r = mudancasQueValem(p.mudancas, { ...entrada({ refazerPecas: true }), itens: aprovada });
    expect(r.puladas.map((x) => [x.mudanca.item_id, x.motivo])).toEqual([[alvo, 'peca_aprovada']]);
    // A peça só feita (não aprovada) depois da proposta não segura o item: a mudança vale, e a peça é refeita.
    const feita = ITENS.map((i) => (i.id === alvo ? { ...i, pieceStatus: 'pronta' } : i));
    expect(mudancasQueValem(p.mudancas, { ...entrada({ refazerPecas: true }), itens: feita }).puladas).toEqual([]);
    // Sem a função, a mesma peça feita tira o item com `semana_abriu`, como hoje.
    const semFuncao = mudancasQueValem(p.mudancas, { ...entrada(), itens: feita });
    expect(semFuncao.puladas.find((x) => x.mudanca.item_id === alvo)?.motivo).toBe('semana_abriu');
  });
});

describe('o aviso do fim do plano (D-PC-28)', () => {
  it('sai de 5 dias antes até o último dia, com o dia em palavras; antes e depois, nada', () => {
    expect(avisoDoFimDoPlano({ ate: '2026-12-27', hoje: '2026-12-21' })).toBeNull();
    expect(avisoDoFimDoPlano({ ate: '2026-12-27', hoje: '2026-12-22' })).toEqual({
      kind: 'plano_conteudo_no_fim',
      severity: 'atencao',
      title: 'O plano de conteúdo termina no domingo, 27/12, e não há o próximo',
      detail: 'As peças de cada semana ficam prontas até 5 dias antes. Para a semana de 28/12 ter peças a tempo, peça o próximo plano hoje.',
      action: 'Na Agenda, toque em "Planejar o próximo" no cartão do plano de conteúdo.',
    });
    expect(avisoDoFimDoPlano({ ate: '2026-12-25', hoje: '2026-12-22' })!.title).toBe('O plano de conteúdo termina na sexta-feira, 25/12, e não há o próximo');
    expect(avisoDoFimDoPlano({ ate: '2026-12-27', hoje: '2026-12-26' })!.title).toBe('O plano de conteúdo termina amanhã, e não há o próximo');
    expect(avisoDoFimDoPlano({ ate: '2026-12-27', hoje: '2026-12-27' })!.title).toBe('O plano de conteúdo termina hoje, e não há o próximo');
    expect(avisoDoFimDoPlano({ ate: '2026-12-27', hoje: '2026-12-28' })).toBeNull();
  });

  it('o aviso ao Mister do Regem (D-AG-19): 14 dias antes, e o dia de decidir é a folga das peças; o da Atenção segue com 5', () => {
    expect([DIAS_DO_AVISO_AO_MISTER, DIAS_DO_AVISO_DO_FIM]).toEqual([14, 5]);
    expect(decidirAte('2026-12-27')).toBe('2026-12-22');
    expect(decidirAte('2027-01-03')).toBe('2026-12-29');
  });

  it('quem não cria post (e a leitura sem pessoa) lê que o pedido é de quem cria os posts, como na faixa do calendário (V128; PC8, arremate)', () => {
    const deQuemCria = avisoDoFimDoPlano({ ate: '2026-12-27', hoje: '2026-12-22', podeCriar: true })!;
    expect(deQuemCria).toEqual(avisoDoFimDoPlano({ ate: '2026-12-27', hoje: '2026-12-22' }));
    expect(deQuemCria.action).toBe('Na Agenda, toque em "Planejar o próximo" no cartão do plano de conteúdo.');
    for (const podeCriar of [false, null]) {
      const aviso = avisoDoFimDoPlano({ ate: '2026-12-27', hoje: '2026-12-22', podeCriar })!;
      expect(aviso).toEqual({
        kind: 'plano_conteudo_no_fim',
        severity: 'atencao',
        title: 'O plano de conteúdo termina no domingo, 27/12, e não há o próximo',
        detail: 'As peças de cada semana ficam prontas até 5 dias antes. Para a semana de 28/12 ter peças a tempo, quem cria os posts pede o próximo plano.',
        action: 'Quem cria os posts pede o próximo plano em "Planejar o próximo", no cartão do plano de conteúdo da Agenda.',
      });
      expect(aviso.action).not.toContain('toque');
      expect(aviso.detail).not.toContain('peça o próximo');
    }
    expect(avisoDoFimDoPlano({ ate: '2026-12-27', hoje: '2026-12-21', podeCriar: false })).toBeNull();
  });
});

describe('o ajuste que espera a decisão, na Atenção (PC8, parte 2; D-PC-28)', () => {
  // A segunda seguinte às 9h, no fuso da loja (21/12/2026 é segunda-feira).
  const vence = new Date('2026-12-21T12:00:00Z');
  it('quem aprova post lê "a sua decisão"; quem não aprova e a leitura sem pessoa, a frase de quem não decide (V128)', () => {
    expect(avisoDoAjuste({ mudancas: 5, semanas: ['2026-12-14', '2026-12-21'], expira: vence, fuso: 'America/Sao_Paulo', podeDecidir: true })).toEqual({
      kind: 'plano_conteudo_ajuste',
      severity: 'atencao',
      title: 'O ajuste da semana do plano de conteúdo espera a sua decisão',
      detail: '5 mudanças nas semanas de 14/12 e 21/12, pelas regras do "o que mudar", com os números da conta. Sem resposta até segunda-feira, 21/12, às 09:00, o plano segue como está.',
      action: 'Abra o ajuste na Agenda, confira cada mudança e aprove ou recuse com um clique: nada é publicado nem gasto.',
    });
    for (const podeDecidir of [false, null]) {
      const a = avisoDoAjuste({ mudancas: 1, semanas: ['2026-12-28'], expira: vence, fuso: 'America/Sao_Paulo', podeDecidir });
      expect(a.title).toBe('O ajuste da semana do plano de conteúdo espera uma decisão');
      expect(a.detail).toBe('1 mudança na semana de 28/12, pelas regras do "o que mudar", com os números da conta. Sem resposta até segunda-feira, 21/12, às 09:00, o plano segue como está.');
      expect(a.action).toBe('Quem aprova os posts decide o ajuste; as mudanças ficam na página do ajuste, na Agenda.');
    }
  });

  it('o prazo em palavras sai no fuso da loja (o mesmo instante, em outro fuso, é outra hora)', () => {
    expect(prazoDoAjusteEmPalavras(vence, 'America/Sao_Paulo')).toBe('segunda-feira, 21/12, às 09:00');
    expect(prazoDoAjusteEmPalavras(vence, 'America/Manaus')).toBe('segunda-feira, 21/12, às 08:00');
    expect(prazoDoAjusteEmPalavras(new Date('2026-12-21T02:30:00Z'), 'America/Sao_Paulo')).toBe('domingo, 20/12, às 23:30');
  });
});
