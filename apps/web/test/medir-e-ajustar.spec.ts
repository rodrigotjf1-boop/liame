import type { AttentionItem, ContentPlan, ContentPlanAdjustment, ContentPlanAdjustmentChange, ContentPlanDetailResponse, ContentPlanItem, ContentPlanMeasure, ContentPlanReportEntry, ContentPlanReportResponse } from '@liame/contracts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ItemAviso } from '@/components/atencao/item-aviso';
import { destinoDoAjusteDoPlano } from '@/components/atencao/textos';
import { AjusteDoPlano, type CargaDoRelatorio } from '@/components/plano-conteudo/ajuste-do-plano';
import {
  ajusteDaPagina,
  ajusteQueEspera,
  camposDaMudanca,
  enderecoDoAjuste,
  erroDoAjuste,
  linhaDoAnterior,
  mixDoAjuste,
  motivoDeFora,
  mudancaNaTela,
  numerosDoAjuste,
  regrasDoAjuste,
  resumoDaDecisao,
  semanaMedida,
  semanasEmPalavras,
  semanasQueNaoMudam,
  situacaoDoAjuste,
  tituloDoAjuste,
} from '@/components/plano-conteudo/ajuste-textos';
import { CalendarioConteudo } from '@/components/plano-conteudo/calendario-conteudo';
import { GavetaDoItem } from '@/components/plano-conteudo/gaveta-do-item';
import { ResultadoDoItem } from '@/components/plano-conteudo/resultado-do-item';
import {
  janelasDoResultado,
  medidaDoVeredito,
  motivoSemBase,
  motivoSemNumero,
  numeroNaTabela,
  origemDaBase,
  periodosDaMedida,
  reguaDoResultado,
  resultadosPorItem,
  seloDoResultado,
  tabelaDoResultado,
} from '@/components/plano-conteudo/resultado-textos';
import { temModos, tituloDa } from '@/components/shell/navegacao';
import type { Problema } from '@/lib/api';
import { ModoProvider } from '@/lib/modo';

// Medir e ajustar o plano de conteúdo na tela (mockups/prototipo-plano-conteudo.html, P47 estados 23 a 26 e 28, aprovado em
// 28/11/2026; plano de conteúdo, PC8, parte 2; D-PC-22, D-PC-27 e D-PC-28): o selo e a tabela do resultado de cada item, a
// página do ajuste da semana (o que a semana mostrou, as regras com a nota, as mudanças com o antes e o depois, as semanas
// que não mudam, o mix, o prazo, a decisão com um clique e os anteriores), as faixas do calendário (o ajuste que espera e o
// fim do plano) e o caminho da Atenção. O servidor decide; aqui, o que a tela escreve com as respostas. As horas saem do
// relógio local (V113): o arquivo passa também com `TZ=UTC`.

const local = (a: number, m: number, d: number, h = 12, min = 0) => new Date(a, m - 1, d, h, min).toISOString();
/** Hoje, como no P47 (estado 25): segunda, 07/12/2026, 09:30. */
const AGORA = new Date(2026, 11, 7, 9, 30);
const HOJE = '2026-12-07';
const MARCA = '0190d2b0-0000-7000-8000-000000000050';
const PLANO = '0190d2b0-0000-7000-8000-000000000070';
const id = (n: number) => `0190d2b0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const NBSP = String.fromCharCode(160);
const sem = (s: string) => s.replaceAll(NBSP, ' ');
const nada = () => {};
const problema = (status: number, code: string, detail: string, extra: Partial<Problema> = {}): Problema => ({ status, code, title: 'Recusado', detail, ...extra });

function plano(extra: Partial<ContentPlan> = {}): ContentPlan {
  return {
    id: PLANO,
    brand_id: MARCA,
    unit_id: null,
    status: 'aprovado',
    from: '2026-11-30',
    to: '2026-12-27',
    objective: 'engajamento',
    highlight: null,
    channels: ['instagram', 'pagina'],
    mix: { reels: 8, carrossel: 8, foto: 4, story: 20 },
    daily_cap: { feed: 1, stories: 3, feed_gap_min: 180 },
    goal: null,
    material_choice: 'montar_e_pedir',
    mix_changes: [],
    summary: null,
    swaps_used: 0,
    ai_cost_usd: 0.11,
    error: null,
    requested_by: 'Rodrigo',
    approved_at: local(2026, 11, 28, 10, 31),
    created_at: local(2026, 11, 28, 10, 21),
    ...extra,
  };
}

function item(n: number, day: string, time: string, format: string, extra: Partial<ContentPlanItem> = {}): ContentPlanItem {
  return {
    id: id(100 + n),
    position: n,
    day,
    time,
    format,
    pillar: 'produto',
    metric: 'alcance',
    photo_id: id(900),
    photo_to_produce: null,
    template: null,
    idea: `Ideia ${n}`,
    cta: null,
    link_url: null,
    product_code: null,
    date_ref: null,
    why: `Porque ${n}`,
    trial_reel: false,
    collaborators: null,
    status: 'aprovado',
    checks: [],
    alternatives_status: null,
    alternatives: null,
    alternatives_error: null,
    ...extra,
  };
}

const ITENS = [
  item(1, '2026-11-30', '18:00', 'carrossel', { metric: 'envios', idea: 'Monte o seu TRIO' }),
  item(2, '2026-12-01', '18:00', 'reels', { idea: 'TRIO 08 na chapa' }),
  item(3, '2026-12-02', '20:00', 'story', { idea: 'Quarta tem hambúrguer?' }),
  item(4, '2026-12-03', '18:00', 'foto', { metric: 'pedidos' }),
  item(5, '2026-12-06', '18:00', 'reels'),
  item(6, '2026-12-15', '18:00', 'reels', { idea: 'De volta à chapa' }),
  item(7, '2026-12-16', '20:00', 'carrossel', { idea: 'Os molhos' }),
  item(8, '2026-12-21', '18:00', 'foto', { idea: 'Natal na loja', cta: 'Veja o horário' }),
];
const detalhe = (p: Partial<ContentPlan> = {}, extra: Partial<ContentPlanDetailResponse> = {}): ContentPlanDetailResponse => ({ plan: plano(p), items: ITENS, content_hash: 'a'.repeat(64), ...extra });

function medida(span: string, extra: Partial<ContentPlanMeasure> = {}): ContentPlanMeasure {
  return {
    span,
    status: 'feito',
    due_at: local(2026, 12, 3, 18),
    metric: 'alcance',
    value: 2940,
    baseline: 1813,
    baseline_posts: 6,
    diff_pct: 62.2,
    result: 'acima',
    reason: null,
    numbers: { reach: 2940, views: 4100, likes: 120, comments: 11, shares: 31, saves: 5, orders: null },
    read_at: local(2026, 12, 3, 18, 5),
    measured_at: local(2026, 12, 3, 18, 22),
    ...extra,
  };
}

function entrada(n: number, extra: Partial<ContentPlanReportEntry> = {}): ContentPlanReportEntry {
  const i = ITENS[n - 1]!;
  return {
    item_id: i.id,
    day: i.day,
    time: i.time,
    format: i.format,
    pillar: i.pillar,
    metric: i.metric,
    idea: i.idea,
    post_id: id(200 + n),
    verdict: 'acima',
    verdict_span: '48h',
    explanation: '2.940 alcançados em 48 horas, contra 1.813 (a mediana do alcance dos Reels da conta): 62,2% acima. Acima com 20% ou mais de diferença.',
    measures: [medida('48h'), medida('7d', { status: 'esperando', due_at: local(2026, 12, 8, 18), value: null, baseline: null, baseline_posts: null, diff_pct: null, result: null, numbers: null, read_at: null, measured_at: null })],
    ...extra,
  };
}

const REELS = entrada(2);
const CARROSSEL = entrada(1, {
  verdict: 'na_media',
  verdict_span: '7d',
  explanation: '3 envios por mil alcançados em 7 dias, contra 3,1 (a média dos carrosséis da conta): 3,2% abaixo. Na média com menos de 20% de diferença.',
  measures: [
    medida('48h', { metric: 'envios', value: 4.6, baseline: 3.1, diff_pct: 48.4, result: 'acima' }),
    medida('7d', { metric: 'envios', value: 3, baseline: 3.1, diff_pct: -3.2, result: 'na_media', due_at: local(2026, 12, 7, 18) }),
  ],
});
const STORY = entrada(3, {
  verdict: 'sem_media',
  verdict_span: '24h',
  explanation: '212 alcançados antes de 24 horas, sem selo: o Liame mediu 3 Stories antes, e a base pede 5.',
  measures: [medida('24h', { value: 212, baseline: null, diff_pct: null, baseline_posts: 3, result: 'sem_media', reason: 'poucos_medidos', numbers: { reach: 212, views: 300, likes: null, comments: null, shares: 1, saves: null, orders: null } })],
});
const PEDIDOS = entrada(4, {
  verdict: 'sem_numero',
  explanation: 'Sem número em 48 horas: o post não tem o link rastreado, e os pedidos não têm como ser contados.',
  measures: [medida('48h', { metric: 'pedidos', value: null, baseline: null, diff_pct: null, baseline_posts: null, result: 'sem_numero', reason: 'sem_link', numbers: null, read_at: null })],
});
const MEDINDO = entrada(5, {
  verdict: 'esperando',
  verdict_span: null,
  explanation: 'Medindo: a medida em 48 horas sai em 08/12 às 18:00.',
  measures: [medida('48h', { status: 'esperando', due_at: local(2026, 12, 8, 18), value: null, baseline: null, baseline_posts: null, diff_pct: null, result: null, numbers: null, read_at: null, measured_at: null })],
});
const ABAIXO = entrada(7, { verdict: 'abaixo', explanation: '1 envio por mil alcançados em 48 horas, contra 2 (a média dos carrosséis da conta): 50% abaixo. Abaixo com 20% ou mais de diferença.' });

const RELATORIO: ContentPlanReportResponse = {
  plan_id: PLANO,
  plan_status: 'aprovado',
  threshold_pct: 20,
  weeks: [
    { start: '2026-11-30', end: '2026-12-06', items: 5, published: 5, worked: [REELS], average: [CARROSSEL], did_not_work: [], without_seal: [STORY, PEDIDOS], waiting: [MEDINDO] },
    { start: '2026-12-07', end: '2026-12-13', items: 0, published: 0, worked: [], average: [], did_not_work: [], without_seal: [], waiting: [] },
  ],
  generated_at: AGORA.toISOString(),
};

const HORA: ContentPlanAdjustmentChange = {
  item_id: id(107),
  day: '2026-12-16',
  rule: 'hora_que_rendeu',
  kind: 'hora',
  before: { time: '20:00' },
  after: { time: '12:00' },
  reason: 'Os itens do feed do almoço ficaram 35% acima da média da conta nas 4 últimas semanas, e os da noite, 22% abaixo. A hora que rendeu mais ganha espaço.',
  outcome: null,
  skipped_reason: null,
};
const TEMA: ContentPlanAdjustmentChange = {
  item_id: id(108),
  day: '2026-12-21',
  rule: 'tema_que_foi_bem',
  kind: 'tema',
  before: { pillar: 'data', product_code: null, idea: 'Natal na loja', cta: 'Veja o horário', photo_id: id(900), photo_to_produce: null, date_ref: null, why: 'Antes.' },
  after: { pillar: 'produto', product_code: '108', idea: 'TRIO 08 na chapa', cta: null, photo_id: null, photo_to_produce: { what: 'Outra foto de TRIO 08', format: 'foto', due: '2026-12-15' }, date_ref: null, why: 'O tema foi bem.' },
  reason: 'O tema de 01/12 ("TRIO 08 na chapa") ficou 62,2% acima da média da conta em alcance. O tema que foi bem volta com outra foto.',
  outcome: null,
  skipped_reason: null,
};

function ajuste(extra: Partial<ContentPlanAdjustment> = {}): ContentPlanAdjustment {
  return {
    id: id(500),
    plan_id: PLANO,
    week_start: '2026-12-07',
    status: 'proposto',
    weeks: ['2026-12-14', '2026-12-21'],
    changes: [HORA, TEMA],
    rules: [
      { rule: 'tema_que_foi_bem', changes: 1, note: 'O tema de 01/12 ("TRIO 08 na chapa") volta em 21/12, com uma foto a produzir.' },
      { rule: 'formato_abaixo', changes: 0, note: 'Ainda não se aplica: só 1 semana medida das 3 que a regra olha.' },
      { rule: 'hora_que_rendeu', changes: 1, note: 'Os itens do almoço renderam mais (35% acima) que os da noite (22% abaixo): 1 de 2 itens da noite passam para as 12:00.' },
    ],
    basis: {
      measured_items: 7,
      formats: [{ format: 'reels', weeks: [{ start: '2026-11-16', items: 0, diff_pct: null }, { start: '2026-11-23', items: 0, diff_pct: null }, { start: '2026-11-30', items: 2, diff_pct: 40.5 }], below_3_weeks: false }],
      bands: [
        { band: 'almoco', items: 2, diff_pct: 35 },
        { band: 'noite', items: 3, diff_pct: -22 },
      ],
      winner: { item_id: id(102), day: '2026-12-01', metric: 'alcance', value: 2940, baseline: 1813, diff_pct: 62.2 },
    },
    mix_before: { reels: 8, carrossel: 8, foto: 4, story: 20 },
    mix_after: { reels: 8, carrossel: 8, foto: 4, story: 20 },
    content_hash: 'c'.repeat(64),
    plan_hash_after: null,
    expires_at: local(2026, 12, 14, 9),
    decided_by: null,
    decided_at: null,
    created_at: local(2026, 12, 7, 9),
    ...extra,
  };
}

const comModo = (modo: 'lite' | 'pro', filho: ReturnType<typeof createElement>) => sem(renderToStaticMarkup(createElement(ModoProvider, { inicial: modo, children: filho })));
/** Os rótulos e as descrições que apontam para um id que não está no desenho (V101). */
function alvosQueFaltam(html: string): string[] {
  const ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]!));
  const alvos = [...html.matchAll(/ (?:for|aria-describedby|aria-labelledby|aria-controls)="([^"]+)"/g)].flatMap((m) => m[1]!.split(' '));
  return alvos.filter((a) => !ids.has(a));
}
const idsRepetidos = (html: string): string[] => {
  const todos = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]!);
  return todos.filter((x, i) => todos.indexOf(x) !== i);
};

// ------------------------------------------------------------------ o resultado de cada item

describe('o resultado de cada item (P47, estados 23 e 24; D-PC-27)', () => {
  it('o selo pelo veredito do servidor; sem selo, o motivo em palavras; o veredito desconhecido vira o texto dele (V23)', () => {
    expect(seloDoResultado(REELS)).toEqual({ rotulo: 'Acima da conta', classe: 'p47-selo--acima', icone: 'trend-up', motivo: null });
    expect(seloDoResultado(CARROSSEL)).toMatchObject({ rotulo: 'Na média da conta', classe: 'p47-selo--media', icone: 'minus' });
    expect(seloDoResultado(ABAIXO)).toMatchObject({ rotulo: 'Abaixo da conta', classe: 'p47-selo--abaixo', icone: 'trend-down' });
    expect(seloDoResultado(MEDINDO)).toMatchObject({ rotulo: 'Medindo', classe: 'p47-selo--medindo', icone: 'clock', motivo: null });
    expect(seloDoResultado(STORY)).toEqual({ rotulo: 'Sem a base', classe: 'p47-selo--sem', icone: 'info', motivo: 'O Liame mediu 3 Stories antes, e a base pede 5.' });
    expect(seloDoResultado(PEDIDOS)).toEqual({ rotulo: 'Sem número', classe: 'p47-selo--sem', icone: 'info', motivo: 'O post não tem o link rastreado, e os pedidos não têm como ser contados.' });
    expect(seloDoResultado({ ...REELS, verdict: 'novo_veredito' })).toMatchObject({ rotulo: 'novo_veredito', classe: 'p47-selo--sem' });
    expect(medidaDoVeredito(CARROSSEL)?.span).toBe('7d');
    expect(medidaDoVeredito(MEDINDO)).toBeNull();
  });

  it('cada motivo do servidor em palavras (sem número e sem a base), com o singular e o plural do formato', () => {
    expect(['sem_dados', 'sem_permissao', 'poucas_pessoas', 'sem_conta', 'sem_leitura', 'sem_alcance', 'sem_link', 'metrica_nao_lida', 'post_apagado', 'outro'].map(motivoSemNumero)).toEqual([
      'A Meta não deu os números deste post.',
      'A autorização da Meta não permite ler os números deste post.',
      // O Story visto por poucas pessoas (PC8, arremate; ERR-260): o motivo próprio, sem falar de autorização.
      'Poucas pessoas viram o post, e a Meta não mostra os números nesse caso.',
      'A conta do Instagram não está mais conectada.',
      'A leitura dos números não chegou a tempo.',
      'O post não alcançou ninguém, e a taxa por mil alcançados não tem conta.',
      'O post não tem o link rastreado, e os pedidos não têm como ser contados.',
      'O Liame ainda não lê os seguidores ganhos por post.',
      'O post saiu das redes.',
      'O número não veio.',
    ]);
    expect(motivoSemBase('poucos_posts_no_formato', 'foto', 1)).toBe('A conta tem 1 foto com os números, e a base pede 5.');
    expect(motivoSemBase('poucos_posts_no_formato', 'carrossel', 0)).toBe('A conta ainda não tem carrosséis com os números, e a base pede 5.');
    expect(motivoSemBase('poucos_medidos', 'story', 0)).toBe('O Liame ainda não tem medidas anteriores de Stories, e a base pede 5.');
    expect(motivoSemBase('media_zero', 'reels', 6)).toBe('A base dos Reels é zero.');
    expect(motivoSemBase('sem_raio_x', 'foto', null)).toBe('O raio-x do Instagram ainda não tem a base das fotos.');
  });

  it('o resultado de cada item, de todas as listas de todas as semanas', () => {
    const m = resultadosPorItem(RELATORIO);
    expect([...m.keys()].sort()).toEqual([id(101), id(102), id(103), id(104), id(105)]);
    expect(m.get(id(105))?.verdict).toBe('esperando');
  });

  it('a tabela: a métrica do item (48 horas, 7 dias, a conta e o selo) e os números lidos; a janela que mede diz quando sai', () => {
    const t = tabelaDoResultado(REELS, AGORA);
    expect(t.janelas.map((j) => j.rotulo)).toEqual(['48 horas', '7 dias']);
    expect(t.linhas[0]).toEqual({ metrica: 'Alcance', valores: ['2.940', 'sai amanhã, às 18:00'], conta: '1.813 (a mediana dos Reels da conta)', selo: seloDoResultado(REELS) });
    // O alcance não se repete nos números lidos; o que nenhuma janela leu não aparece.
    expect(t.linhas.slice(1).map((l) => [l.metrica, ...l.valores, l.conta, l.selo])).toEqual([
      ['Vezes vistas', '4.100', '—', '—', null],
      ['Curtidas', '120', '—', '—', null],
      ['Comentários', '11', '—', '—', null],
      ['Envios', '31', '—', '—', null],
      ['Salvos', '5', '—', '—', null],
    ]);
    // A taxa por mil com uma casa; a conta da medida do veredito (a de 7 dias).
    const c = tabelaDoResultado(CARROSSEL, AGORA);
    expect(c.linhas[0]).toMatchObject({ metrica: 'Envios por mil alcançados', valores: ['4,6', '3,0'], conta: '3,1 (a média dos carrosséis da conta)' });
    // O Story: só antes de 24 horas, sem a base (a das medidas anteriores).
    const s = tabelaDoResultado(STORY, AGORA);
    expect(s.janelas.map((j) => j.rotulo)).toEqual(['24 horas']);
    expect(s.linhas[0]).toMatchObject({ metrica: 'Alcance', valores: ['212'], conta: 'Sem a base' });
    expect(s.linhas.map((l) => l.metrica)).toEqual(['Alcance', 'Vezes vistas', 'Envios']);
    // Sem número: a célula diz, e os pedidos não se repetem nos números lidos.
    const p = tabelaDoResultado(PEDIDOS, AGORA);
    expect(p.linhas).toHaveLength(1);
    expect(p.linhas[0]).toMatchObject({ metrica: 'Pedidos pelo link do perfil e pelo cupom', valores: ['Sem número', '—'], conta: '—' });
    expect(numeroNaTabela('alcance', 12345.6)).toBe('12.346');
    expect(numeroNaTabela('comentarios', 2)).toBe('2,0');
    expect(janelasDoResultado('story')).toEqual([{ span: '24h', rotulo: '24 horas' }]);
  });

  it('a origem da base e a régua do selo (o código da decisão só no Pro); os números com o período', () => {
    expect(origemDaBase('alcance', 'reels')).toBe('a mediana dos Reels da conta');
    expect(origemDaBase('salvos', 'foto')).toBe('a média das fotos da conta');
    expect(origemDaBase('alcance', 'story')).toBe('a mediana dos Stories medidos pelo Liame');
    expect(origemDaBase('pedidos', 'carrossel')).toBe('a média dos carrosséis medidos pelo Liame');
    expect(reguaDoResultado('reels', 20, false)).toBe('Medido 48 horas e 7 dias depois, contra a métrica do objetivo e contra a conta no mesmo formato. Acima: 20% ou mais; abaixo: 20% ou menos.');
    expect(reguaDoResultado('story', 20, true)).toBe('Medido antes de 24 horas, quando o Story ainda está no ar, contra a métrica do objetivo e contra a conta no mesmo formato. Acima: 20% ou mais; abaixo: 20% ou menos. (D-PC-27)');
    expect(periodosDaMedida(REELS, AGORA)).toEqual([
      { janela: '48 horas', texto: 'os números lidos na Meta quinta, 03/12, às 18:05 · medido quinta, 03/12, às 18:22 · a base saiu de 6 Reels · +62,2% contra a base' },
      { janela: '7 dias', texto: 'a medida sai amanhã, às 18:00' },
    ]);
  });

  it('a gaveta desenhada: a tabela com o cabeçalho de cada coluna, os rótulos de cada célula (os cartões do estreito), a frase e a régua', () => {
    const html = comModo('lite', createElement(ResultadoDoItem, { resultado: REELS, limite: 20, agora: AGORA }));
    expect(html).toContain('<h3 id=');
    expect(html).toContain('O resultado</h3>');
    expect(html).toContain('<caption class="sr-only">O resultado do item</caption>');
    expect(html).toContain('<th scope="col">48 horas</th><th scope="col">7 dias</th><th scope="col">A conta</th><th scope="col">Situação</th>');
    expect(html).toContain('<th scope="row">Alcance</th><td data-rot="48 horas" class="p47-res-num">2.940</td><td data-rot="7 dias" class="p47-res-num">sai amanhã, às 18:00</td><td data-rot="A conta">1.813 (a mediana dos Reels da conta)</td>');
    expect(html).toContain('<span class="p47-selo p47-selo--acima">');
    // Os números lidos não têm conta nem selo: as células vazias somem nos cartões do estreito.
    expect(html).toContain('<th scope="row">Vezes vistas</th><td data-rot="48 horas" class="p47-res-num">4.100</td><td data-rot="7 dias" class="p47-res-num">—</td><td data-rot="A conta" class="p47-res-sem">—</td><td data-rot="Situação" class="p47-res-sem">—</td>');
    expect(html).toContain(REELS.explanation);
    expect(html).not.toContain('(D-PC-27)');
    // No Lite, o período fica em "Ver o período", ligado ao bloco escondido (V101).
    expect(html).toContain('Ver o período');
    expect(html).toContain('hidden=""');
    expect(alvosQueFaltam(html)).toEqual([]);
    const pro = comModo('pro', createElement(ResultadoDoItem, { resultado: STORY, limite: 20, agora: AGORA }));
    expect(pro).toContain('<th scope="col">24 horas</th><th scope="col">A conta</th>');
    expect(pro).not.toContain('48 horas</th>');
    expect(pro).toContain('(D-PC-27)');
    expect(pro).toContain('Os números com o período');
    expect(pro).not.toContain('Ver o período');
    // Sem selo, o motivo em palavras abaixo da tabela.
    expect(pro).toContain('O Liame mediu 3 Stories antes, e a base pede 5.');
  });

  it('a gaveta do item que saiu: "O resultado" antes do porquê; sem o resultado, a gaveta de sempre', () => {
    const gaveta = (resultado: Parameters<typeof GavetaDoItem>[0]['resultado']) =>
      comModo(
        'lite',
        createElement(GavetaDoItem, { item: ITENS[1]!, plano: plano(), hoje: HOJE, nomesDosProdutos: new Map(), podeMexer: false, podeAprovar: true, aoFechar: nada, aoTrocar: nada, aoTirar: nada, aoVoltar: nada, resultado }),
      );
    const com = gaveta({ entrada: REELS, limite: 20, agora: AGORA });
    expect(com).toContain('O resultado</h3>');
    expect(com.indexOf('O resultado</h3>')).toBeLessThan(com.indexOf('Por quê:'));
    expect(alvosQueFaltam(com)).toEqual([]);
    expect(idsRepetidos(com)).toEqual([]);
    expect(gaveta(null)).not.toContain('O resultado');
  });
});

// ------------------------------------------------------------------ o calendário aprovado

const calendario = (d: ContentPlanDetailResponse, extra: Partial<Parameters<typeof CalendarioConteudo>[0]> = {}, modo: 'lite' | 'pro' = 'lite') =>
  comModo(
    modo,
    createElement(CalendarioConteudo, {
      d,
      hoje: HOJE,
      agora: AGORA,
      podeOperar: true,
      podeAprovar: true,
      nomesDosProdutos: new Map(),
      semana: 1,
      ocupado: null,
      mudou: false,
      erroDoPlano: null,
      confirmando: null,
      aberto: null,
      trocando: null,
      aoSemana: nada,
      aoAbrir: nada,
      aoTrocar: nada,
      aoTirar: nada,
      aoVoltar: nada,
      aoAprovar: nada,
      aoPerguntar: nada,
      aoConfirmar: nada,
      aoDesistir: nada,
      ...extra,
    }),
  );
const FIM = { ends_on: '2026-12-27', next_day: '2026-12-28', title: 'O plano de conteúdo termina no domingo, 27/12, e não há o próximo', detail: 'As peças de cada semana ficam prontas até 5 dias antes. Para a semana de 28/12 ter peças a tempo, peça o próximo plano hoje.' };
// O texto de quem não cria post vem do servidor também (o detalhe do plano é de quem lê; AG0, B4: a tela não escreve o número).
const FIM_DE_QUEM_VE = { ...FIM, detail: 'As peças de cada semana ficam prontas até 5 dias antes. Para a semana de 28/12 ter peças a tempo, quem cria os posts pede o próximo plano.' };

describe('o calendário aprovado (P47, estados 23, 25 e 26)', () => {
  it('cada item que saiu leva o selo e a frase do número; sem selo, o motivo; o que não saiu, nada', () => {
    const html = calendario(detalhe(), { resultados: resultadosPorItem(RELATORIO) });
    expect(html).toContain('<span class="p47-selo p47-selo--acima">');
    expect(html).toContain('Acima da conta</span>');
    expect(html).toContain(`<span>${REELS.explanation}</span>`);
    expect(html).toContain('Na média da conta</span>');
    expect(html).toContain('<span>Sem a base: O Liame mediu 3 Stories antes, e a base pede 5.</span>');
    expect(html).toContain('<span>Sem número: O post não tem o link rastreado, e os pedidos não têm como ser contados.</span>');
    expect(html).toContain('Medindo</span>');
    expect(html.split('class="p47-selo ').length - 1).toBe(5);
    // Sem o relatório (a leitura falhou ou ainda vem), o calendário segue sem os selos.
    expect(calendario(detalhe())).not.toContain('p47-selo');
  });

  it('a faixa do ajuste que espera: quem aprova lê "a sua decisão" e o caminho em destaque; quem só vê, quem decide (V128)', () => {
    const espera = ajuste();
    const html = calendario(detalhe(), { ajustes: { espera, ultimo: espera } });
    expect(html).toContain('O ajuste da semana espera a sua decisão');
    expect(html).toContain('2 mudanças nas semanas 3 e 4, pelas regras do &quot;o que mudar&quot;. Sem resposta até segunda, 14/12, às 09:00, o plano segue como está.');
    expect(html).toContain(`class="btn btn--sm btn--primary" data-p47-ver-ajuste="true" href="/agenda/plano/ajuste?plano=${PLANO}">Ver o ajuste</a>`);
    // Com o ajuste esperando, a linha do último não aparece (seria o mesmo).
    expect(html).not.toContain('Ver os ajustes');
    const leitor = calendario(detalhe(), { podeAprovar: false, podeOperar: false, ajustes: { espera, ultimo: espera } });
    expect(leitor).toContain('O ajuste da semana espera a decisão de quem aprova os posts');
    expect(leitor).toContain(`class="btn btn--sm" data-p47-ver-ajuste="true" href="/agenda/plano/ajuste?plano=${PLANO}"`);
    // Uma semana só: "na semana 4".
    expect(calendario(detalhe(), { ajustes: { espera: ajuste({ weeks: ['2026-12-21'], changes: [TEMA] }), ultimo: null } })).toContain('1 mudança na semana 4, pelas regras');
    // O calendário que ainda espera a aprovação não tem faixa de ajuste.
    expect(calendario(detalhe({ status: 'proposto' }), { ajustes: { espera, ultimo: espera } })).not.toContain('O ajuste da semana');
  });

  it('sem ajuste esperando, a linha do último, com o caminho para os ajustes', () => {
    const decidido = ajuste({ status: 'aprovado', decided_by: 'Rodrigo', decided_at: local(2026, 12, 7, 9, 12), changes: [{ ...HORA, outcome: 'aplicada' }, { ...TEMA, outcome: 'pulada', skipped_reason: 'regras' }] });
    const html = calendario(detalhe(), { ajustes: { espera: null, ultimo: decidido } });
    expect(html).toContain('Ajuste de segunda, 07/12. Aprovado por Rodrigo, hoje, às 09:12: 1 mudança entrou, 1 ficou de fora.');
    expect(html).toContain(`data-p47-ver-ajuste="true" href="/agenda/plano/ajuste?plano=${PLANO}">Ver os ajustes</a>`);
    expect(calendario(detalhe(), { ajustes: { espera: null, ultimo: null } })).not.toContain('data-p47-ver-ajuste');
  });

  it('a faixa do fim do plano (o aviso que o detalhe traz): quem cria post planeja as próximas semanas; quem não cria lê quem pede (V128)', () => {
    const html = calendario(detalhe({}, { end_notice: FIM }), { aoPlanejarProximo: nada });
    expect(html).toContain('O plano de conteúdo termina no domingo, 27/12, e não há o próximo');
    expect(html).toContain('peça o próximo plano hoje.');
    expect(html).toContain('aria-haspopup="dialog" aria-expanded="false" data-p47-planejar-proximo="true"');
    expect(html).toContain('Planejar as próximas semanas</button>');
    expect(calendario(detalhe({}, { end_notice: FIM }), { aoPlanejarProximo: nada, planejando: true })).toContain('aria-expanded="true" data-p47-planejar-proximo="true"');
    const leitor = calendario(detalhe({}, { end_notice: FIM_DE_QUEM_VE }), { podeOperar: false, aoPlanejarProximo: undefined });
    expect(leitor).toContain('Para a semana de 28/12 ter peças a tempo, quem cria os posts pede o próximo plano.');
    expect(leitor).not.toContain('Planejar as próximas semanas');
    // A tela mostra o texto que o servidor mandou, sem número escrito à mão: outro prazo no texto, o mesmo na faixa.
    const outroPrazo = { ...FIM_DE_QUEM_VE, detail: 'As peças de cada semana ficam prontas até 14 dias antes. Para a semana de 28/12 ter peças a tempo, quem cria os posts pede o próximo plano.' };
    const comOutro = calendario(detalhe({}, { end_notice: outroPrazo }), { podeOperar: false, aoPlanejarProximo: undefined });
    expect(comOutro).toContain('ficam prontas até 14 dias antes.');
    expect(comOutro).not.toContain('até 5 dias antes');
    // Sem o aviso (fora dos 5 dias, com o próximo pedido), nada; o plano encerrado também não.
    expect(calendario(detalhe({}, { end_notice: null }), { aoPlanejarProximo: nada })).not.toContain('Planejar as próximas semanas');
    expect(calendario(detalhe({ status: 'encerrado' }, { end_notice: FIM }), { aoPlanejarProximo: nada })).not.toContain('não há o próximo');
  });
});

// ------------------------------------------------------------------ o ajuste da semana

describe('o ajuste da semana em palavras (P47, estado 25; D-PC-28)', () => {
  it('qual ajuste a página mostra: o que espera e ainda vale; sem ele, o mais novo; os outros vão aos anteriores', () => {
    const espera = ajuste();
    const velho = ajuste({ id: id(501), week_start: '2026-11-30', status: 'sem_mudanca', changes: [] });
    expect(ajusteQueEspera([espera, velho], AGORA)).toBe(espera);
    // O vencido (a rotina ainda não olhou) não espera mais.
    expect(ajusteQueEspera([ajuste({ expires_at: local(2026, 12, 7, 9) })], AGORA)).toBeNull();
    expect(ajusteDaPagina([espera, velho], AGORA)).toEqual({ atual: espera, anteriores: [velho] });
    expect(ajusteDaPagina([velho], AGORA)).toEqual({ atual: velho, anteriores: [] });
    expect(ajusteDaPagina([], AGORA)).toEqual({ atual: null, anteriores: [] });
  });

  it('a situação de cada ajuste; quem não aprova lê "Espera a decisão" (V128); o proposto vencido, "Venceu"', () => {
    const s = (status: string, podeAprovar = true, expira = local(2026, 12, 14, 9)) => situacaoDoAjuste({ status, expires_at: expira }, { podeAprovar, agora: AGORA });
    expect(s('proposto')).toEqual({ rotulo: 'Espera a sua decisão', classe: 'st--aguardando' });
    expect(s('proposto', false)).toEqual({ rotulo: 'Espera a decisão', classe: 'st--aguardando' });
    expect(s('proposto', true, local(2026, 12, 7, 9))).toEqual({ rotulo: 'Venceu', classe: 'st--espera' });
    expect(s('aprovado')).toEqual({ rotulo: 'Aprovado', classe: 'st--concluido' });
    expect(s('recusado').rotulo).toBe('Recusado');
    expect(s('expirado').rotulo).toBe('Venceu sem resposta');
    expect(s('sem_mudanca').rotulo).toBe('Sem mudança');
    expect(s('outra').rotulo).toBe('outra');
  });

  it('o título pelas semanas que mudam; a semana medida; o endereço da página', () => {
    expect(semanasEmPalavras(plano(), ['2026-12-14', '2026-12-21'])).toBe('semanas 3 e 4');
    expect(semanasEmPalavras(plano(), ['2026-12-21'])).toBe('semana 4');
    expect(semanasEmPalavras(plano(), [])).toBe('');
    expect(tituloDoAjuste(plano(), ajuste())).toBe('Ajuste do plano · semanas 3 e 4');
    expect(tituloDoAjuste(plano(), ajuste({ weeks: [] }))).toBe('Ajuste do plano · segunda, 07/12');
    expect(semanaMedida(plano(), ajuste())).toBe('2026-11-30');
    expect(semanaMedida(plano(), ajuste({ week_start: '2026-11-30' }))).toBeNull();
    expect(enderecoDoAjuste(PLANO)).toBe(`/agenda/plano/ajuste?plano=${PLANO}`);
  });

  it('as regras na ordem da seção 7.5, com a nota de cada uma', () => {
    expect(regrasDoAjuste(ajuste()).map((r) => [r.regra, r.nome, r.mudancas])).toEqual([
      ['formato_abaixo', 'O formato abaixo da conta por 3 semanas perde espaço', 0],
      ['hora_que_rendeu', 'A hora que rendeu mais ganha espaço', 1],
      ['tema_que_foi_bem', 'O tema que foi bem volta com outra foto', 1],
    ]);
    expect(regrasDoAjuste(ajuste())[0]!.nota).toBe('Ainda não se aplica: só 1 semana medida das 3 que a regra olha.');
  });

  it('cada mudança: o que muda numa frase, o dia, a hora, a regra e o antes e o depois de cada campo', () => {
    const itens = new Map(ITENS.map((i) => [i.id, i]));
    const h = mudancaNaTela(HORA, itens.get(HORA.item_id));
    expect(h).toEqual({
      titulo: 'O carrossel de qua 16/12, 20:00 passa para as 12:00',
      onde: 'qua 16/12, 20:00',
      regra: 'A hora que rendeu mais ganha espaço',
      porque: HORA.reason,
      campos: [{ campo: 'Hora', antes: '20:00', depois: '12:00' }],
      resultado: null,
    });
    const t = mudancaNaTela(TEMA, itens.get(TEMA.item_id));
    expect(t.titulo).toBe('A foto de seg 21/12, 18:00 muda de tema: “TRIO 08 na chapa”');
    expect(t.campos).toEqual([
      { campo: 'Ideia', antes: 'Natal na loja', depois: 'TRIO 08 na chapa' },
      { campo: 'Pilar', antes: 'Data', depois: 'Produto' },
      { campo: 'Chamada', antes: 'Veja o horário', depois: 'sem chamada' },
      { campo: 'Produto', antes: 'nenhum', depois: 'código 108 no Regem' },
      { campo: 'Mídia', antes: 'Uma foto ou um vídeo de Fotos', depois: 'Foto a produzir: Outra foto de TRIO 08' },
    ]);
    // O formato: "vira carrossel".
    const formato: ContentPlanAdjustmentChange = { ...HORA, item_id: id(106), day: '2026-12-15', rule: 'formato_abaixo', kind: 'formato', before: { format: 'reels' }, after: { format: 'carrossel' } };
    expect(mudancaNaTela(formato, itens.get(id(106))).titulo).toBe('O Reels de ter 15/12, 18:00 vira carrossel');
    expect(camposDaMudanca(formato)).toEqual([{ campo: 'Formato', antes: 'Reels', depois: 'carrossel' }]);
    // O Reels de teste diz o nome dele; sem o item (saiu do plano), pelo formato da mudança.
    expect(mudancaNaTela(formato, { ...itens.get(id(106))!, trial_reel: true }).titulo).toBe('O Reels de teste de ter 15/12, 18:00 vira carrossel');
    expect(mudancaNaTela(HORA, undefined).titulo).toBe('O item de qua 16/12, 20:00 passa para as 12:00');
  });

  it('depois da aprovação: "Entrou" ou "Ficou de fora" com o motivo em palavras', () => {
    expect(mudancaNaTela({ ...HORA, outcome: 'aplicada' }, ITENS[6]).resultado).toEqual({ rotulo: 'Entrou', classe: 'st--concluido', motivo: null });
    expect(mudancaNaTela({ ...HORA, outcome: 'pulada', skipped_reason: 'semana_abriu' }, ITENS[6]).resultado).toEqual({
      rotulo: 'Ficou de fora',
      classe: 'st--espera',
      motivo: 'O lote da semana abriu antes da aprovação: as peças já estavam sendo preparadas.',
    });
    expect(motivoDeFora('item_mudou')).toBe('O item mudou depois da proposta: a mudança não valia mais.');
    expect(motivoDeFora('regras')).toBe('A mudança não cabia mais nas regras do plano (R1 a R7).');
    expect(motivoDeFora('outro')).toBe('A mudança não valia mais na hora da aprovação.');
    expect(motivoDeFora(null)).toBeNull();
    expect(resumoDaDecisao({ changes: [{ ...HORA, outcome: 'aplicada' }, { ...TEMA, outcome: 'pulada', skipped_reason: 'regras' }] })).toEqual({ entraram: 1, fora: 1 });
  });

  it('as semanas que não mudam e por quê; o mix antes e depois; os números que decidiram, com o período', () => {
    expect(semanasQueNaoMudam(plano(), ajuste())).toEqual([
      { semana: '2026-11-30', rotulo: 'Semana 1 · 30/11 a 06/12', porque: 'Já tinha começado ou passado quando o ajuste saiu.' },
      { semana: '2026-12-07', rotulo: 'Semana 2 · 07/12 a 13/12', porque: 'O lote dela já tinha aberto: as peças já estavam sendo preparadas e não mudam por aqui.' },
    ]);
    expect(mixDoAjuste(ajuste())).toEqual({ antes: '8 Reels, 8 carrosséis, 4 fotos e 20 Stories', depois: '8 Reels, 8 carrosséis, 4 fotos e 20 Stories', muda: false });
    expect(mixDoAjuste(ajuste({ mix_after: { reels: 7, carrossel: 9, foto: 4, story: 20 } }))).toMatchObject({ depois: '7 Reels, 9 carrosséis, 4 fotos e 20 Stories', muda: true });
    expect(numerosDoAjuste(ajuste())).toEqual([
      '7 itens medidos da marca nas semanas que as regras olham.',
      'Reels contra a média da conta · semana de 16/11: sem medida; semana de 23/11: sem medida; semana de 30/11: +40,5% em 2.',
      'Os itens do almoço: 2 medidos, +35% contra a média da conta, nas 4 últimas semanas.',
      'Os itens da noite: 3 medidos, -22% contra a média da conta, nas 4 últimas semanas.',
      'O tema que foi melhor: o item de 01/12, 2.940 contra 1.813 da conta (+62,2%).',
    ]);
  });

  it('cada recusa da decisão em palavras, e quando a página lê de novo', () => {
    expect(erroDoAjuste(problema(409, 'ajuste-mudou', 'x'))).toEqual({ texto: 'O ajuste mudou desde que você abriu. A página já mostra o de agora: confira de novo antes de decidir.', reler: true, mudou: true });
    expect(erroDoAjuste(problema(409, 'ajuste-expirado', 'x'))).toEqual({ texto: 'Este ajuste venceu na segunda-feira, às 9h: o plano seguiu como estava. Nada mudou.', reler: true, mudou: false });
    expect(erroDoAjuste(problema(409, 'ajuste-nao-aprovavel', 'x')).texto).toBe('Este ajuste já foi decidido ou venceu. A página mostra a situação de agora.');
    expect(erroDoAjuste(problema(409, 'ajuste-nao-recusavel', 'x')).reler).toBe(true);
    expect(erroDoAjuste(problema(409, 'plano-nao-aprovado', 'x')).texto).toBe('O calendário não está mais aprovado: o ajuste não vale para ele. Nada mudou.');
    expect(erroDoAjuste(problema(409, 'plano-mudou', 'x')).texto).toBe('O calendário mudou depois deste ajuste: ele não vale mais. Nada mudou; confira o calendário de agora.');
    expect(erroDoAjuste(problema(409, 'funcao-desligada', 'x'))).toMatchObject({ reler: false, mudou: false });
    expect(erroDoAjuste(problema(404, 'nao-encontrado', 'x')).reler).toBe(true);
    expect(erroDoAjuste(problema(500, 'erro-interno', 'Falhou.', { trace_id: 'abc123' })).texto).toBe('Falhou. Código de rastreio: abc123');
    expect(erroDoAjuste(problema(403, 'sem-permissao', 'Sem permissão.'))).toEqual({ texto: 'Sem permissão.', reler: false, mudou: false });
  });

  it('a linha de cada ajuste anterior', () => {
    expect(linhaDoAnterior(ajuste({ status: 'recusado', decided_by: 'Ana', decided_at: local(2026, 12, 1, 10) }), AGORA)).toEqual({
      titulo: 'Ajuste de segunda, 07/12',
      texto: 'Recusado por Ana, terça, 01/12, às 10:00: o plano seguiu como estava.',
      situacao: { rotulo: 'Recusado', classe: 'st--espera' },
    });
    expect(linhaDoAnterior(ajuste({ status: 'expirado', expires_at: local(2026, 12, 7, 9) }), AGORA).texto).toBe('Ninguém decidiu até hoje, às 09:00: o plano seguiu como estava.');
    expect(linhaDoAnterior(ajuste({ status: 'sem_mudanca', changes: [] }), AGORA).texto).toBe('Nenhuma regra pediu mudança nesta semana.');
    // O proposto: o que ainda vale diz até quando; o vencido (a rotina ainda não olhou), como o expirado.
    expect(linhaDoAnterior(ajuste(), AGORA).texto).toBe('2 mudanças, esperando a decisão até segunda, 14/12, às 09:00.');
    expect(linhaDoAnterior(ajuste({ expires_at: local(2026, 12, 7, 9) }), AGORA)).toMatchObject({ texto: 'Ninguém decidiu até hoje, às 09:00: o plano seguiu como estava.', situacao: { rotulo: 'Venceu' } });
    expect(linhaDoAnterior(ajuste({ status: 'aprovado', changes: [{ ...HORA, outcome: 'aplicada' }, { ...TEMA, outcome: 'aplicada' }] }), AGORA).texto).toBe('Aprovado: 2 mudanças entraram.');
  });
});

const pagina = (o: { ajustes?: ContentPlanAdjustment[]; relatorio?: CargaDoRelatorio; podeAprovar?: boolean; modo?: 'lite' | 'pro'; d?: ContentPlanDetailResponse } & Partial<Parameters<typeof AjusteDoPlano>[0]> = {}) =>
  comModo(
    o.modo ?? 'lite',
    createElement(AjusteDoPlano, {
      d: o.d ?? detalhe(),
      ajustes: o.ajustes ?? [ajuste()],
      relatorio: o.relatorio ?? { tipo: 'ok', r: RELATORIO },
      agora: AGORA,
      podeAprovar: o.podeAprovar ?? true,
      ocupado: o.ocupado ?? null,
      confirmandoRecusa: o.confirmandoRecusa ?? false,
      erro: o.erro ?? null,
      mudou: o.mudou ?? false,
      aoAprovar: nada,
      aoPerguntarRecusa: nada,
      aoRecusar: nada,
      aoDesistirRecusa: nada,
      aoTentarRelatorio: nada,
    }),
  );

describe('a página do ajuste desenhada (P47, estados 25 e 28)', () => {
  it('quem aprova post: o título, a situação, o que a semana mostrou, as regras, as mudanças, o mix, o prazo e a decisão com um clique', () => {
    const html = pagina();
    expect(html).toContain('Ajuste do plano · semanas 3 e 4</h1>');
    expect(html).toContain('O que a semana 1 mostrou e o que muda daqui para a frente');
    expect(html).toContain('<span class="dot"></span>Espera a sua decisão</span>');
    // O que funcionou, com o número; o que não funcionou (nenhum); os outros, contados.
    expect(html).toContain('O que a semana 1 mostrou</h2>');
    expect(html).toContain('<li class="ok"><b>Reels · TRIO 08 na chapa</b>');
    expect(html).toContain('Nenhum item abaixo da conta.');
    expect(html).toContain('Dos 5 itens que saíram, na média da conta: 1, sem selo: 2, medindo: 1.');
    // As regras com a nota de cada uma; o código só no Pro.
    expect(html).toContain('<b>O formato abaixo da conta por 3 semanas perde espaço</b><small>Ainda não se aplica: só 1 semana medida das 3 que a regra olha.</small>');
    expect(html).toContain('<span class="st st--espera">Ainda não se aplica</span>');
    expect(html).toContain('<span class="st st--aguardando">1 mudança</span>');
    expect(html).not.toContain('formato_abaixo · ');
    expect(html).toContain('Ver os números');
    // As mudanças: o que muda, o dia, a hora, a regra e o antes e o depois.
    expect(html).toContain('<b>O carrossel de qua 16/12, 20:00 passa para as 12:00</b>');
    expect(html).toContain('<small>qua 16/12, 20:00 · regra: A hora que rendeu mais ganha espaço</small>');
    expect(html).toContain('<dt>Hora</dt><dd><span class="sr-only">Antes: </span><span class="p47-antes">20:00</span>');
    expect(html).toContain('<span class="sr-only">. Depois: </span><span class="p47-depois">12:00</span>');
    // As semanas que não mudam, o mix e até quando vale.
    expect(html).toContain('<b>Semana 2 · 07/12 a 13/12</b><small>O lote dela já tinha aberto');
    expect(html).toContain('<dt>O mix</dt><dd>Fica como está: 8 Reels, 8 carrosséis, 4 fotos e 20 Stories</dd>');
    expect(html).toContain('<dt>Vale até</dt><dd>segunda, 14/12, às 09:00. Sem resposta, o plano segue como foi aprovado.</dd>');
    // A decisão: aprovar com um clique (sem chave nem código) e recusar.
    expect(html).toContain('Aprovar troca 2 itens das semanas 3 e 4; o resto do plano fica como está. Não publica nem gasta');
    expect(html).toContain('data-p47-aprovar-ajuste="true"');
    expect(html).toContain('Aprovar o ajuste</button>');
    expect(html).toContain('data-p47-recusar-ajuste="true">Recusar o ajuste</button>');
    expect(html).not.toContain('Código do app');
    expect(alvosQueFaltam(html)).toEqual([]);
    expect(idsRepetidos(html)).toEqual([]);
  });

  it('no Pro: as regras com o código e os números que decidiram, com o período, já abertos', () => {
    const html = pagina({ modo: 'pro' });
    expect(html).toContain('<b>formato_abaixo · O formato abaixo da conta por 3 semanas perde espaço</b>');
    expect(html).toContain('Os números que decidiram, com o período');
    expect(html).toContain('Os itens do almoço: 2 medidos, +35% contra a média da conta, nas 4 últimas semanas.');
    expect(html).not.toContain('Ver os números');
    expect(html).not.toContain('id="p47-aj-numeros" hidden');
  });

  it('quem só vê: lê quem decide, sem os botões (D-PC-19, V128)', () => {
    const html = pagina({ podeAprovar: false });
    expect(html).toContain('Você vê o ajuste, mas não decide');
    expect(html).toContain('<span class="dot"></span>Espera a decisão</span>');
    expect(html).not.toContain('Aprovar o ajuste');
    expect(html).not.toContain('Recusar o ajuste');
  });

  it('a recusa na linha, o ocupado, o erro com o foco e o ajuste que mudou', () => {
    expect(pagina({ confirmandoRecusa: true })).toContain('Recusar o ajuste? O plano segue como está.');
    expect(pagina({ ocupado: 'aprovar' })).toContain('Aprovando…');
    const erro = pagina({ erro: 'Este ajuste venceu na segunda-feira, às 9h: o plano seguiu como estava. Nada mudou.' });
    expect(erro).toContain('<p class="campo-erro" role="alert" tabindex="-1" data-p47-ajuste-erro="true">Este ajuste venceu');
    expect(pagina({ mudou: true })).toContain('O ajuste mudou desde que você abriu');
  });

  it('depois de aprovado: "Entrou" e "Ficou de fora" com o motivo, a faixa de quem decidiu e o mix depois', () => {
    const aprovado = ajuste({
      status: 'aprovado',
      decided_by: 'Rodrigo',
      decided_at: local(2026, 12, 7, 9, 12),
      plan_hash_after: 'd'.repeat(64),
      changes: [
        { ...HORA, outcome: 'aplicada' },
        { ...TEMA, outcome: 'pulada', skipped_reason: 'semana_abriu' },
      ],
      mix_after: { reels: 8, carrossel: 8, foto: 4, story: 20 },
    });
    const html = pagina({ ajustes: [aprovado] });
    expect(html).toContain('O ajuste foi aprovado');
    expect(html).toContain('Por Rodrigo, hoje, às 09:12. 1 mudança entrou no calendário; 1 ficou de fora, com o motivo em cada uma.');
    expect(html).toContain('<span class="st st--concluido">Entrou</span>');
    expect(html).toContain('<span class="st st--espera">Ficou de fora</span>');
    expect(html).toContain('O lote da semana abriu antes da aprovação: as peças já estavam sendo preparadas.');
    expect(html).not.toContain('Aprovar o ajuste');
    expect(html).not.toContain('Vale até');
  });

  it('o vencido, o recusado, o sem mudança, o plano encerrado e os anteriores', () => {
    const vencido = pagina({ ajustes: [ajuste({ expires_at: local(2026, 12, 7, 9) })] });
    expect(vencido).toContain('O prazo deste ajuste passou');
    expect(vencido).toContain('<span class="dot"></span>Venceu</span>');
    expect(vencido).not.toContain('Aprovar o ajuste');
    expect(pagina({ ajustes: [ajuste({ status: 'recusado', decided_by: 'Ana', decided_at: local(2026, 12, 7, 9, 5) })] })).toContain('Por Ana, hoje, às 09:05. O plano seguiu como estava.');
    const semMudanca = pagina({ ajustes: [ajuste({ status: 'sem_mudanca', changes: [] })] });
    expect(semMudanca).toContain('Nenhuma mudança nesta semana');
    expect(semMudanca).toContain('Nenhuma mudança: as regras não pediram nada nesta semana.');
    const encerrado = pagina({ d: detalhe({ status: 'encerrado' }) });
    expect(encerrado).toContain('O calendário não está aprovado');
    expect(encerrado).not.toContain('Aprovar o ajuste');
    const comAnteriores = pagina({ ajustes: [ajuste(), ajuste({ id: id(501), week_start: '2026-11-30', status: 'sem_mudanca', changes: [], created_at: local(2026, 11, 30, 9) })] });
    expect(comAnteriores).toContain('Os ajustes anteriores</h2>');
    expect(comAnteriores).toContain('<b>Ajuste de segunda, 30/11</b><span class="st st--espera">Sem mudança</span>');
  });

  it('sem ajuste nenhum, o vazio; o resultado da semana lendo, com erro (só a parte dele, com "Tentar de novo") e sem semana medida', () => {
    const vazio = pagina({ ajustes: [] });
    expect(vazio).toContain('Ainda não saiu nenhum ajuste para este plano');
    expect(vazio).toContain('O ajuste da semana sai toda segunda-feira, às 9h');
    expect(pagina({ relatorio: { tipo: 'carregando' } })).toContain('Lendo o resultado da semana…');
    const erro = pagina({ relatorio: { tipo: 'erro', problema: problema(503, 'fora-do-ar', 'O servidor está fora do ar.') } });
    expect(erro).toContain('Não deu para ler o resultado da semana');
    expect(erro).toContain('Tentar de novo');
    expect(erro).toContain('Ajuste do plano · semanas 3 e 4');
    expect(erro).toContain('O carrossel de qua 16/12, 20:00 passa para as 12:00');
    expect(pagina({ ajustes: [ajuste({ week_start: '2026-11-30', weeks: ['2026-12-14'] })] })).toContain('Este ajuste saiu antes de uma semana inteira do plano ser medida');
  });
});

// ------------------------------------------------------------------ a Atenção e a subtela

describe('o aviso do ajuste na Atenção e a subtela', () => {
  const aviso = (extra: Partial<AttentionItem> = {}): AttentionItem => ({
    kind: 'plano_conteudo_ajuste',
    severity: 'atencao',
    title: 'O ajuste da semana do plano de conteúdo espera a sua decisão',
    detail: '2 mudanças nas semanas de 14/12 e 21/12, pelas regras do "o que mudar", com os números da conta. Sem resposta até segunda-feira, 14/12, às 09:00, o plano segue como está.',
    action: 'Abra o ajuste na Agenda, confira cada mudança e aprove ou recuse com um clique: nada é publicado nem gasto.',
    connected_account_id: null,
    campaign_id: null,
    provider: null,
    brand_id: MARCA,
    content_plan: { id: PLANO, adjustment_id: id(500) },
    ...extra,
  });

  it('o aviso leva à página do ajuste, na Agenda; sem o caminho (quem não vê o plano) ou de outro tipo, não', () => {
    expect(destinoDoAjusteDoPlano(aviso())).toEqual({ href: `/agenda/plano/ajuste?plano=${PLANO}`, rotulo: 'Abrir o ajuste na Agenda', curto: 'Ver o ajuste' });
    expect(destinoDoAjusteDoPlano(aviso({ content_plan: undefined }))).toBeNull();
    expect(destinoDoAjusteDoPlano(aviso({ kind: 'plano_conteudo_no_fim' }))).toBeNull();
    const html = sem(renderToStaticMarkup(createElement(ItemAviso, { item: aviso(), podeVerContas: true, podeConectar: true, podeVerVendas: true, aoReconectar: nada })));
    expect(html).toContain(`<a class="btn btn--sm btn--primary" href="/agenda/plano/ajuste?plano=${PLANO}">Abrir o ajuste na Agenda</a>`);
    expect(html).toContain('O ajuste da semana do plano de conteúdo espera a sua decisão');
    const semCaminho = sem(renderToStaticMarkup(createElement(ItemAviso, { item: aviso({ content_plan: undefined }), podeVerContas: true, podeConectar: true, podeVerVendas: true, aoReconectar: nada })));
    expect(semCaminho).not.toContain('/agenda/plano/ajuste');
  });

  it('a página do ajuste tem título na trilha e Lite e Pro, como o calendário', () => {
    expect(tituloDa('/agenda/plano/ajuste')).toBe('Agenda · Ajuste do plano');
    expect(temModos('/agenda/plano/ajuste', () => true)).toBe(true);
    expect(tituloDa('/agenda/plano')).toBe('Agenda · Calendário de conteúdo');
  });
});
