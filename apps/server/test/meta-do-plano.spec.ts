import { describe, expect, it } from 'vitest';
import {
  aoPasso,
  type DadosDaMeta,
  janelaDaBase,
  METRICA_DO_OBJETIVO,
  progressoDaMeta,
  propostaDaMeta,
  situacaoDaMeta,
} from '../src/conteudo/meta-do-plano.js';
import { type PublicacaoDoRaioX, raioX } from '../src/conteudo/raio-x.js';

// A meta do plano de conteúdo por código (D-PC-15; P47): a proposta pela média das 4 semanas completas até ontem da conta
// mais 20%, ao passo do campo, e o realizado do plano até ontem pela MESMA conta (V74). Os exemplos do P47: 960 → 1150 de
// alcance médio por post, 3,0 → 3,6 envios e salvos por mil alcançados, 38 → 46 seguidores ganhos por semana.

const FUSO = 'America/Sao_Paulo';
const AGORA = new Date('2026-11-28T15:00:00.000Z');
const HOJE = '2026-11-28';
let seq = 0;
const post = (o: Partial<PublicacaoDoRaioX> & Pick<PublicacaoDoRaioX, 'published_at'>): PublicacaoDoRaioX => ({
  id: `m${++seq}`,
  kind: 'foto',
  caption: '',
  permalink: null,
  reach: 1000,
  views: 2000,
  likes: 10,
  comments: 1,
  saved: 0,
  shares: 0,
  metrics_read_at: '2026-11-28T06:00:00.000Z',
  ...o,
});
const dados = (o: Partial<DadosDaMeta> = {}): DadosDaMeta => ({ publicacoes: [], semPublicacoes: null, maisAntiga: '2026-09-01T21:00:00.000Z', serie: [], pedidos: null, ...o });

// A base de "Força da marca": 4 posts com números nas 4 semanas (31/10 a 27/11 no fuso da loja), média 960. Nas bordas, as
// horas que mudam de dia entre o UTC e São Paulo; de fora, hoje, o dia antes da janela e o post sem números.
const daMarca = [
  post({ published_at: '2026-10-31T03:30:00.000Z', reach: 1000 }), // 31/10, 00:30 em São Paulo: dentro
  post({ published_at: '2026-11-05T21:00:00.000Z', reach: 800 }),
  post({ published_at: '2026-11-20T21:00:00.000Z', kind: 'reels', reach: 1040 }),
  post({ published_at: '2026-11-28T02:30:00.000Z', reach: 1000 }), // 27/11, 23:30 em São Paulo: dentro
  post({ published_at: '2026-10-31T02:30:00.000Z', reach: 100 }), // 30/10, 23:30 em São Paulo: fora
  post({ published_at: '2026-11-28T15:00:00.000Z', reach: 5000 }), // hoje: fora
  post({ published_at: '2026-11-10T21:00:00.000Z', reach: null, metrics_read_at: null }), // sem números: fora da média
];
// A base de Engajamento: 9 envios e salvos em 3.000 alcançados = 3,0 por mil (sobre as somas, não a média das razões).
const doEngajamento = [
  post({ published_at: '2026-11-03T21:00:00.000Z', reach: 1000, shares: 2, saved: 1 }),
  post({ published_at: '2026-11-17T21:00:00.000Z', reach: 2000, shares: 4, saved: 2 }),
  post({ published_at: '2026-11-28T15:00:00.000Z', reach: 1000, shares: 50, saved: 50 }), // hoje: fora
];
// A série dos seguidores: 1.000 no dia antes da janela (30/10) e 1.152 no último dia dela (27/11): 152 em 28 dias = 38 por semana.
const daSerie = [
  { day: '2026-10-30', followers: 1000 },
  { day: '2026-11-15', followers: 9999 }, // no meio: não entra na conta
  { day: '2026-11-27', followers: 1152 },
];

describe('a meta proposta pelo código (D-PC-15)', () => {
  it('a janela da base é a da tendência do raio-x (as 4 semanas completas até ontem), e a média de "Força da marca" é a dela (V74)', () => {
    const r = raioX(daMarca, FUSO, HOJE, AGORA);
    expect(janelaDaBase(HOJE)).toEqual({ de: r.trend.last.from, ate: r.trend.last.to });
    const p = propostaDaMeta('marca', dados({ publicacoes: daMarca }), FUSO, HOJE);
    expect(p.base?.value).toBe(r.trend.last.reach_mean);
    // 960 + 20% = 1.152, ao passo de 10: 1.150 (o exemplo do P47).
    expect(p).toEqual({ metric: 'alcance_medio_por_post', base: { value: 960, from: '2026-10-31', to: '2026-11-27' }, target: 1150, reason: null });
  });

  it('Engajamento e "Deixar o Liame sugerir": os envios e os salvos por mil, 3,0 → 3,6 (sem o erro do ponto flutuante)', () => {
    const d = dados({ publicacoes: doEngajamento });
    const esperado = { metric: 'envios_e_salvos_por_mil', base: { value: 3, from: '2026-10-31', to: '2026-11-27' }, target: 3.6, reason: null };
    expect(propostaDaMeta('engajamento', d, FUSO, HOJE)).toEqual(esperado);
    expect(propostaDaMeta('sugerir', d, FUSO, HOJE)).toEqual(esperado);
  });

  it('Seguidores: os ganhos por semana pela série no dia exato, 38 → 46; sem uma das pontas, nenhuma proposta', () => {
    expect(propostaDaMeta('seguidores', dados({ serie: daSerie }), FUSO, HOJE)).toEqual({
      metric: 'seguidores_por_semana',
      base: { value: 38, from: '2026-10-31', to: '2026-11-27' },
      target: 46,
      reason: null,
    });
    // A leitura de outro dia nunca entra no lugar da que falta.
    const semAPonta = daSerie.map((s) => (s.day === '2026-10-30' ? { ...s, day: '2026-10-31' } : s));
    expect(propostaDaMeta('seguidores', dados({ serie: semAPonta }), FUSO, HOJE)).toMatchObject({ target: null, base: null, reason: 'sem_serie_de_4_semanas' });
    // Perdeu seguidores: os 20% a mais não fazem sentido.
    const caiu = [
      { day: '2026-10-30', followers: 1152 },
      { day: '2026-11-27', followers: 1000 },
    ];
    expect(propostaDaMeta('seguidores', dados({ serie: caiu }), FUSO, HOJE)).toMatchObject({ target: null, reason: 'sem_crescimento' });
  });

  it('Divulgar um produto: sem a base dos pedidos, o código não propõe (a pessoa escreve)', () => {
    expect(propostaDaMeta('produto', dados({ publicacoes: daMarca, serie: daSerie }), FUSO, HOJE)).toEqual({ metric: 'pedidos_pelo_link', base: null, target: null, reason: 'sem_base_de_pedidos' });
  });

  it('sem as 4 semanas de dado, nenhuma proposta, com o motivo', () => {
    // Sem o Instagram, ou com dois (a regra do raio-x), também para os seguidores.
    for (const obj of ['marca', 'engajamento', 'seguidores'] as const) {
      expect(propostaDaMeta(obj, dados({ publicacoes: null, semPublicacoes: 'sem_instagram', serie: daSerie }), FUSO, HOJE).reason).toBe('sem_instagram');
      expect(propostaDaMeta(obj, dados({ publicacoes: null, semPublicacoes: 'duas_contas', serie: daSerie }), FUSO, HOJE).reason).toBe('duas_contas');
    }
    // A conta começou a publicar dentro da janela (no fuso da loja): menos de 4 semanas.
    expect(propostaDaMeta('marca', dados({ publicacoes: daMarca, maisAntiga: '2026-11-01T03:30:00.000Z' }), FUSO, HOJE).reason).toBe('menos_de_4_semanas');
    expect(propostaDaMeta('marca', dados({ publicacoes: daMarca, maisAntiga: null }), FUSO, HOJE).reason).toBe('menos_de_4_semanas');
    // 30/10 às 23:30 em São Paulo (31/10 no UTC): antes da janela, serve.
    expect(propostaDaMeta('marca', dados({ publicacoes: daMarca, maisAntiga: '2026-10-31T02:30:00.000Z' }), FUSO, HOJE).target).toBe(1150);
    // Nenhum post com números nas 4 semanas; a média zero.
    expect(propostaDaMeta('marca', dados({ publicacoes: [post({ published_at: '2026-11-28T15:00:00.000Z' })] }), FUSO, HOJE).reason).toBe('sem_posts_nas_4_semanas');
    expect(propostaDaMeta('engajamento', dados({ publicacoes: [post({ published_at: '2026-11-03T21:00:00.000Z', reach: 0 })] }), FUSO, HOJE).reason).toBe('sem_posts_nas_4_semanas');
    expect(propostaDaMeta('engajamento', dados({ publicacoes: [post({ published_at: '2026-11-03T21:00:00.000Z', reach: 1000 })] }), FUSO, HOJE).reason).toBe('sem_crescimento');
  });

  it('a métrica de cada objetivo e o passo do campo', () => {
    expect(METRICA_DO_OBJETIVO).toEqual({
      marca: 'alcance_medio_por_post',
      engajamento: 'envios_e_salvos_por_mil',
      seguidores: 'seguidores_por_semana',
      produto: 'pedidos_pelo_link',
      sugerir: 'envios_e_salvos_por_mil',
    });
    expect(aoPasso(3 * 1.2, 0.1)).toBe(3.6);
    expect(aoPasso(1155, 10)).toBe(1160);
    expect(aoPasso(45.6, 1)).toBe(46);
  });
});

describe('o realizado da meta (D-PC-15): a mesma conta, do primeiro dia do plano até ontem', () => {
  const plano = { from: '2026-11-20', to: '2026-12-17' };

  it('a situação: 10% acima ou mais, acima; 10% abaixo ou mais, abaixo; no meio, no caminho', () => {
    expect(situacaoDaMeta('envios_e_salvos_por_mil', 3.6, 3.3, 8, 28)).toBe('no_caminho');
    expect(situacaoDaMeta('envios_e_salvos_por_mil', 3.6, 3.24, 8, 28)).toBe('abaixo');
    expect(situacaoDaMeta('envios_e_salvos_por_mil', 3.6, 3.96, 8, 28)).toBe('acima');
    // Os pedidos somam no período: 30 em 30 dias, com 10 dias passados, esperam-se 10.
    expect(situacaoDaMeta('pedidos_pelo_link', 30, 10, 10, 30)).toBe('no_caminho');
    expect(situacaoDaMeta('pedidos_pelo_link', 30, 9, 10, 30)).toBe('abaixo');
    expect(situacaoDaMeta('pedidos_pelo_link', 30, 11, 10, 30)).toBe('acima');
  });

  it('Força da marca até ontem: os posts do plano no fuso da loja, com a situação', () => {
    const ps = [
      post({ published_at: '2026-11-20T03:30:00.000Z', reach: 5000 }), // 20/11, 00:30 em São Paulo: dentro
      post({ published_at: '2026-11-22T21:00:00.000Z', reach: 1300 }),
      post({ published_at: '2026-11-19T21:00:00.000Z', reach: 1 }), // antes do plano
      post({ published_at: '2026-11-28T15:00:00.000Z', reach: 1 }), // hoje
    ];
    expect(progressoDaMeta({ metric: 'alcance_medio_por_post', target: 1150 }, plano, dados({ publicacoes: ps }), FUSO, HOJE)).toEqual({
      metric: 'alcance_medio_por_post',
      target: 1150,
      realized: 3150,
      from: '2026-11-20',
      to: '2026-11-27',
      situation: 'acima',
      reason: null,
    });
  });

  it('o plano encerrado conta até o fim; antes do primeiro dia completo, nenhum número', () => {
    const fim = progressoDaMeta({ metric: 'seguidores_por_semana', target: 46 }, { from: '2026-11-01', to: '2026-11-14' }, dados({ serie: [
      { day: '2026-10-31', followers: 1000 },
      { day: '2026-11-14', followers: 1080 },
      { day: '2026-11-27', followers: 5000 },
    ] }), FUSO, HOJE);
    // 80 em 14 dias = 40 por semana: 13% abaixo de 46.
    expect(fim).toMatchObject({ realized: 40, to: '2026-11-14', situation: 'abaixo', reason: null });
    expect(progressoDaMeta({ metric: 'alcance_medio_por_post', target: 1150 }, { from: HOJE, to: '2026-12-20' }, dados(), FUSO, HOJE)).toEqual({
      metric: 'alcance_medio_por_post',
      target: 1150,
      realized: null,
      from: HOJE,
      to: null,
      situation: null,
      reason: 'plano_sem_dia_completo',
    });
  });

  it('os pedidos pelo link: o número que a leitura contou, contra a parte da meta dos dias que passaram', () => {
    // De 20/11 a 27/11 são 8 de 28 dias: a parte da meta de 28 é 8; 8 pedidos ficam no caminho, 9 já passam dos 10% (sem
    // o Instagram, os pedidos contam do mesmo jeito).
    expect(progressoDaMeta({ metric: 'pedidos_pelo_link', target: 28 }, plano, dados({ pedidos: 8, semPublicacoes: 'sem_instagram' }), FUSO, HOJE)).toMatchObject({
      realized: 8,
      situation: 'no_caminho',
    });
    expect(progressoDaMeta({ metric: 'pedidos_pelo_link', target: 28 }, plano, dados({ pedidos: 9 }), FUSO, HOJE).situation).toBe('acima');
    expect(progressoDaMeta({ metric: 'pedidos_pelo_link', target: 28 }, plano, dados({ pedidos: null }), FUSO, HOJE)).toMatchObject({ realized: null, reason: 'sem_pedidos' });
  });

  it('sem número, o motivo: sem o Instagram, sem posts com números, sem a série, a métrica de antes da meta por código', () => {
    const meta = (metric: string) => ({ metric, target: 10 });
    expect(progressoDaMeta(meta('envios_e_salvos_por_mil'), plano, dados({ publicacoes: null, semPublicacoes: 'duas_contas' }), FUSO, HOJE).reason).toBe('duas_contas');
    expect(progressoDaMeta(meta('envios_e_salvos_por_mil'), plano, dados(), FUSO, HOJE).reason).toBe('sem_posts_com_numeros');
    expect(progressoDaMeta(meta('seguidores_por_semana'), plano, dados(), FUSO, HOJE).reason).toBe('sem_a_serie_dos_seguidores');
    expect(progressoDaMeta(meta('seguidores'), plano, dados(), FUSO, HOJE)).toMatchObject({ realized: null, situation: null, reason: 'metrica_sem_conta' });
  });
});
