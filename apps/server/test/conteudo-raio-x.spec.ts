import { describe, expect, it } from 'vitest';
import { diaEHoraNoFuso, faixaDaHora, hashtags, type PublicacaoDoRaioX, raioX, temChamada } from '../src/conteudo/raio-x.js';

// Plano de conteúdo, PC1, parte 2 (seção 5.1): o raio-x do Instagram por código, contas puras. Os números da Mister
// Burgers do §1.2 (o Reels com cerca de 3,7 vezes o alcance da foto, 32 de 50 posts às 17–19h, nenhum numa quarta) são o
// desenho; aqui vão contas pequenas que se conferem à mão.

const FUSO = 'America/Sao_Paulo';
const AGORA = new Date('2026-11-28T15:00:00.000Z');
const HOJE = '2026-11-28';
let seq = 0;
const post = (o: Partial<PublicacaoDoRaioX> & Pick<PublicacaoDoRaioX, 'kind' | 'published_at'>): PublicacaoDoRaioX => ({
  id: `m${++seq}`,
  caption: '',
  permalink: null,
  reach: 1000,
  views: 2000,
  likes: 10,
  comments: 1,
  saved: 1,
  shares: 2,
  metrics_read_at: '2026-11-28T06:00:00.000Z',
  ...o,
});

describe('o raio-x do Instagram por código (PC1, parte 2)', () => {
  it('o dia, a hora e a faixa no fuso da loja; as hashtags; a chamada para a ação sem acento', () => {
    // 21:30 UTC é 18:30 em São Paulo, numa sexta (27/11/2026).
    expect(diaEHoraNoFuso('2026-11-27T21:30:00.000Z', FUSO)).toEqual({ dia: 5, hora: 18, data: '2026-11-27' });
    expect(faixaDaHora(18)).toBe('fim_da_tarde');
    expect(faixaDaHora(12)).toBe('almoco');
    expect(faixaDaHora(2)).toBe('madrugada');
    expect(hashtags('Trio #Burger #burger #SmashDuplo e #trio_08')).toEqual(['#burger', '#smashduplo', '#trio_08']);
    expect(temChamada('Peça já pelo link da bio')).toBe(true);
    expect(temChamada('Bom dia, Tijuca')).toBe(false);
  });

  it('os formatos com a média e a mediana; o formato com menos de 5 posts é teste; envios e salvos por mil', () => {
    const ps = [
      post({ kind: 'reels', published_at: '2026-11-20T21:00:00.000Z', reach: 3000, shares: 15, saved: 3 }),
      post({ kind: 'reels', published_at: '2026-11-13T21:00:00.000Z', reach: 1000, shares: 5, saved: 1 }),
      ...Array.from({ length: 6 }, (_, i) => post({ kind: 'foto', published_at: `2026-11-${String(10 + i).padStart(2, '0')}T21:00:00.000Z`, reach: 500 + i * 100, shares: 1, saved: 0 })),
      // Sem números ainda: entra na contagem do formato, fora das médias.
      post({ kind: 'foto', published_at: '2026-11-27T21:00:00.000Z', reach: null, metrics_read_at: null }),
    ];
    const r = raioX(ps, FUSO, HOJE, AGORA);
    const reels = r.formats.find((f) => f.kind === 'reels')!;
    // Média (3000 + 1000) / 2 = 2000; mediana 2000; envios 20 em 4.000 alcançados = 5 por mil; salvos 4 = 1 por mil.
    expect(reels).toMatchObject({ posts: 2, test: true, reach_mean: 2000, reach_median: 2000, shares_per_1000: 5, saves_per_1000: 1 });
    const foto = r.formats.find((f) => f.kind === 'foto')!;
    // 7 fotos (uma sem números): média dos 6 alcances 500..1000 = 750; mediana (700 + 800) / 2 = 750.
    expect(foto).toMatchObject({ posts: 7, test: false, reach_mean: 750, reach_median: 750 });
    expect(r.coverage).toMatchObject({ posts: 9, with_metrics: 8, first_read_done: false, oldest: '2026-11-10T21:00:00.000Z', newest: '2026-11-27T21:00:00.000Z' });
  });

  it('o "quando": a grade no fuso, os dias sem post e o espaço mediano entre posts', () => {
    const ps = [
      post({ kind: 'foto', published_at: '2026-11-20T21:00:00.000Z' }), // sexta, 18h
      post({ kind: 'foto', published_at: '2026-11-21T21:30:00.000Z' }), // sábado, 18h30
      post({ kind: 'foto', published_at: '2026-11-23T15:00:00.000Z' }), // segunda, 12h
    ];
    const r = raioX(ps, FUSO, HOJE, AGORA);
    expect(r.when.grid).toEqual([
      { weekday: 1, band: 'almoco', posts: 1, reach_median: 1000 },
      { weekday: 5, band: 'fim_da_tarde', posts: 1, reach_median: 1000 },
      { weekday: 6, band: 'fim_da_tarde', posts: 1, reach_median: 1000 },
    ]);
    expect(r.when.weekdays_without_posts).toEqual([0, 2, 3, 4]);
    // Espaços: 1,02 dia e 1,73 dia: a mediana é a média dos dois, 1,4 (uma casa).
    expect(r.when.gap_days_median).toBe(1.4);
  });

  it('os melhores e os piores: envios e salvos por mil, só com 100 alcançados e fora das 48 horas; sem repetir', () => {
    const ps = Array.from({ length: 12 }, (_, i) => post({ kind: 'foto', published_at: `2026-11-${String(1 + i).padStart(2, '0')}T21:00:00.000Z`, reach: 1000, shares: i, saved: 0 }));
    ps.push(post({ kind: 'reels', published_at: '2026-11-27T20:00:00.000Z', reach: 5000, shares: 500, saved: 0 })); // contando: fora
    ps.push(post({ kind: 'foto', published_at: '2026-11-15T21:00:00.000Z', reach: 50, shares: 40, saved: 0 })); // alcance pequeno: fora
    const r = raioX(ps, FUSO, HOJE, AGORA);
    expect(r.best.map((p) => p.engagement_per_1000)).toEqual([11, 10, 9, 8, 7]);
    expect(r.worst.map((p) => p.engagement_per_1000)).toEqual([0, 1, 2, 3, 4]);
    expect(r.trend.still_counting).toBe(1);
    // Com 5 ou menos no ranking, não há "piores" (seriam os mesmos dos melhores).
    expect(raioX(ps.slice(0, 4), FUSO, HOJE, AGORA).worst).toEqual([]);
  });

  it('a tendência: as 4 semanas completas até ontem contra as 4 antes; as legendas', () => {
    const ps = [
      post({ kind: 'foto', published_at: '2026-11-20T21:00:00.000Z', reach: 800, caption: 'Peça pelo link da bio! #burger #trio' }),
      post({ kind: 'foto', published_at: '2026-11-10T21:00:00.000Z', reach: 600, caption: 'Qual o seu preferido? #burger' }),
      post({ kind: 'foto', published_at: '2026-10-20T21:00:00.000Z', reach: 1000, caption: 'Bom dia' }),
      // Hoje: fora das duas janelas.
      post({ kind: 'foto', published_at: '2026-11-28T13:00:00.000Z', reach: 10, caption: '' }),
    ];
    const r = raioX(ps, FUSO, HOJE, AGORA);
    expect(r.trend.last).toEqual({ from: '2026-10-31', to: '2026-11-27', posts: 2, reach_mean: 700 });
    expect(r.trend.previous).toEqual({ from: '2026-10-03', to: '2026-10-30', posts: 1, reach_mean: 1000 });
    expect(r.captions).toMatchObject({ with_question_pct: 25, with_call_pct: 25, hashtags_mean: 0.8, top_hashtags: [{ tag: '#burger', posts: 2 }, { tag: '#trio', posts: 1 }] });
  });
});
