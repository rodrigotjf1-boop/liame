import type { ContentPlanCampaign, ContentPlanPiece, ContentPlanWeek } from '@liame/contracts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Dia } from '@/components/agenda/agenda-tela';
import { anunciosDoDia, pecasSemPost, planoDaSemana, rotuloDaPeca, rotuloDoAnuncio, temAlgoNoDia } from '@/components/agenda/plano-na-agenda';
import type { DiaDaAgenda } from '@/components/agenda/textos';
import { situacaoDaPeca } from '@/components/plano-conteudo/pecas-textos';

// O plano de conteúdo na semana da Agenda (mockups/prototipo-plano-conteudo.html, P47: os itens do plano na semana, o
// cartão tracejado; mockups/prototipo-campanhas-do-plano.html, P50: a campanha do plano no dia dela). O plano que a semana
// mostra, as peças sem post (com a situação das Peças da semana, V74), as campanhas no ar em cada dia e o dia desenhado.
// Os dias são datas civis: o arquivo passa também com `TZ=UTC`.

const PLANO = '0190d2b0-0000-7000-8000-000000000070';
const id = (n: number) => `0190d2b0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const AGORA = new Date(2026, 10, 28, 21, 50);
const NBSP = String.fromCharCode(160);
const sem = (s: string) => s.replaceAll(NBSP, ' ');

function peca(n: number, day: string, time: string, format: string, extra: Partial<ContentPlanPiece> = {}): ContentPlanPiece {
  return {
    item_id: id(100 + n),
    day,
    time,
    format,
    idea: `Ideia ${n}`,
    status: 'no_plano',
    reason: null,
    notes: [],
    photo_due_at: null,
    produced_photo_id: null,
    post: null,
    request: null,
    scheduled_at: null,
    pre_publish_check: null,
    ...extra,
  };
}
const comPost = (n: number, day: string, time: string, format: string) =>
  peca(n, day, time, format, { status: 'pronta', post: { id: id(200 + n), media: 'foto', format: 'post', photo_id: null, publish_at: new Date(2026, 11, Number(day.slice(8)), 18).toISOString() }, request: { id: id(300 + n), status: 'aguardando_aprovacao', plan_hash: 'a'.repeat(64) } });

function semana(pecas: ContentPlanPiece[]): ContentPlanWeek {
  return { start: '2026-11-30', end: '2026-12-06', status: 'preparando', first: true, opens_at: new Date(2026, 10, 28, 10, 31).toISOString(), arrived_at: null, pieces: pecas };
}

function campanha(n: number, extra: Partial<ContentPlanCampaign> = {}): ContentPlanCampaign {
  return {
    id: id(400 + n),
    name: `Campanha ${n}`,
    origin_kind: 'post',
    origin_reason: 'engajamento',
    instagram_media_id: null,
    instagram_kind: null,
    published_at: null,
    objective: 'alcance',
    situation: 'no_ar',
    requested_at: new Date(2026, 11, 1, 9).toISOString(),
    starts_on: '2026-12-04',
    ends_on: '2026-12-06',
    daily_budget_micros: 20_000_000,
    spend_micros: 0,
    planned_micros: 60_000_000,
    orders: null,
    revenue_micros: null,
    cost_per_order_micros: null,
    return: null,
    coupon: null,
    in_rhythm: false,
    action_id: null,
    reach: null,
    ...extra,
  };
}

function dia(iso: string, extra: Partial<DiaDaAgenda> = {}): DiaDaAgenda {
  return { iso, curto: 'sex', longo: 'sexta, 04/12', num: iso.slice(8), hoje: false, passado: false, posts: [], pauta: null, datas: [], ...extra };
}

describe('o plano da semana', () => {
  const planos = [
    { id: id(1), status: 'encerrado', from: '2026-11-01', to: '2026-11-29' },
    { id: id(2), status: 'proposto', from: '2026-12-28', to: '2027-01-24' },
    { id: PLANO, status: 'aprovado', from: '2026-12-02', to: '2026-12-27' },
  ];
  it('o aprovado que cruza a semana, mesmo começando no meio dela; o proposto e o que acabou ficam de fora', () => {
    expect(planoDaSemana(planos, '2026-11-30')?.id).toBe(PLANO);
    expect(planoDaSemana(planos, '2026-12-21')?.id).toBe(PLANO);
    expect(planoDaSemana(planos, '2026-12-28')).toBeNull();
    expect(planoDaSemana(planos, '2026-11-23')).toBeNull();
    expect(planoDaSemana([{ ...planos[2]!, from: '2026-12-07' }], '2026-11-30')).toBeNull();
  });
});

describe('as peças sem post', () => {
  const w = semana([
    peca(3, '2026-12-02', '18:00', 'foto', { status: 'esperando_foto', reason: 'foto_a_produzir' }),
    comPost(1, '2026-11-30', '18:00', 'carrossel'),
    peca(5, '2026-12-04', '18:30', 'reels', { status: 'fora', reason: 'sem_video_que_sirva' }),
    peca(2, '2026-12-02', '12:00', 'story'),
    peca(4, '2026-12-03', '19:00', 'foto', { status: 'esperando' }),
  ]);
  it('por dia, na ordem da hora; a peça com post fica com o post; a situação é a das Peças da semana (V74)', () => {
    const porDia = pecasSemPost(PLANO, w, AGORA);
    expect([...porDia.keys()]).toEqual(['2026-12-02', '2026-12-03', '2026-12-04']);
    expect(porDia.get('2026-11-30')).toBeUndefined();
    const quarta = porDia.get('2026-12-02')!;
    expect(quarta.map((p) => [p.hora, p.formato, p.rotulo, p.icone])).toEqual([
      ['12:00', 'Story', 'No plano', 'calendar'],
      ['18:00', 'Foto', 'Espera a foto', 'camera'],
    ]);
    expect(porDia.get('2026-12-03')![0]).toMatchObject({ rotulo: 'Preparando', icone: 'clock', fim: false });
    expect(porDia.get('2026-12-04')![0]).toMatchObject({ rotulo: 'Fora do lote', icone: 'alert', fim: true, formato: 'Reels' });
    for (const p of w.pieces.filter((x) => !x.post)) {
      const naAgenda = [...porDia.values()].flat().find((x) => x.itemId === p.item_id)!;
      expect(naAgenda.rotulo).toBe(situacaoDaPeca(p, { podeAprovar: false, abre: w.opens_at, agora: AGORA, oQue: null }).rotulo);
    }
    expect(quarta[0]!.endereco).toBe(`/agenda/pecas?plano=${PLANO}&semana=2026-11-30#p47-peca-${id(102)}`);
    expect(rotuloDaPeca(quarta[1]!, 'quarta, 02/12')).toBe('quarta, 02/12, 18:00, Foto do plano de conteúdo: Ideia 3. Espera a foto.');
  });
});

describe('as campanhas do plano no dia', () => {
  it('do primeiro ao último dia no ar; sem fim, a no ar segue e a que terminou fica até hoje; a pedida e a cancelada não entram', () => {
    const lista = [
      campanha(1, { origin_kind: 'destaque', name: 'TRIO 08 no fim de semana' }),
      campanha(2, { situation: 'no_ar', starts_on: '2026-12-02', ends_on: null }),
      campanha(3, { situation: 'terminou', starts_on: '2026-11-30', ends_on: null }),
      campanha(4, { situation: 'pedida', starts_on: '2026-12-04' }),
      campanha(5, { situation: 'cancelada', starts_on: '2026-12-04' }),
      campanha(6, { situation: 'no_ar', starts_on: null }),
    ];
    const ids = (d: string) => anunciosDoDia(PLANO, lista, d, '2026-12-03').map((a) => a.id);
    expect(ids('2026-11-30')).toEqual([id(403)]);
    expect(ids('2026-12-03')).toEqual([id(402), id(403)]);
    expect(ids('2026-12-04')).toEqual([id(401), id(402)]);
    expect(ids('2026-12-07')).toEqual([id(402)]);
    const [destaque] = anunciosDoDia(PLANO, lista, '2026-12-05', '2026-12-03');
    expect(destaque).toMatchObject({ nome: 'TRIO 08 no fim de semana', destaque: true, situacao: 'No ar', endereco: `/agenda/plano?plano=${PLANO}#p50-camps` });
    expect(sem(destaque!.verba)).toBe('R$ 20 por dia');
    expect(sem(rotuloDoAnuncio(destaque!))).toBe('Anúncio no ar: TRIO 08 no fim de semana, a campanha do destaque, R$ 20 por dia.');
    expect(anunciosDoDia(PLANO, [campanha(7, { situation: 'pausada' })], '2026-12-05', '2026-12-03')[0]!.situacao).toBe('Pausada');
  });

  it('a peça sem post e o anúncio contam como algo no dia', () => {
    expect(temAlgoNoDia(0, [], [])).toBe(false);
    expect(temAlgoNoDia(0, undefined, [])).toBe(false);
    expect(temAlgoNoDia(1, [], [])).toBe(true);
    expect(temAlgoNoDia(0, [...pecasSemPost(PLANO, semana([peca(9, '2026-12-04', '18:00', 'foto')]), AGORA).values()].flat(), [])).toBe(true);
    expect(temAlgoNoDia(0, [], anunciosDoDia(PLANO, [campanha(1)], '2026-12-04', '2026-12-03'))).toBe(true);
  });
});

describe('o dia na Agenda', () => {
  const desenhar = (extra: Partial<Parameters<typeof Dia>[0]>) =>
    sem(renderToStaticMarkup(createElement(Dia, { dia: dia('2026-12-04'), fotos: new Map(), aoAbrir: () => {}, aoFazer: null, ...extra })));

  it('sem plano, como antes: o dia vazio diz "Nada marcado"', () => {
    const vazio = desenhar({});
    expect(vazio).toContain('Nada marcado.');
    expect(vazio).not.toContain('ag-post--plano');
  });

  it('a peça do plano tracejada, com o caminho para as Peças da semana; a campanha no ar; a lista vira "Itens"', () => {
    const doPlano = pecasSemPost(PLANO, semana([peca(5, '2026-12-04', '18:30', 'foto')]), AGORA).get('2026-12-04')!;
    const anuncios = anunciosDoDia(PLANO, [campanha(1, { origin_kind: 'destaque', name: 'TRIO 08 no fim de semana' })], '2026-12-04', '2026-12-03');
    const html = desenhar({ doPlano, anuncios });
    expect(html).not.toContain('Nada marcado.');
    expect(html).toContain('aria-label="Itens de sexta, 04/12"');
    expect(html).toContain(
      `<a class="ag-post ag-post--plano" aria-label="sexta, 04/12, 18:30, Foto do plano de conteúdo: Ideia 5. No plano." data-plano-item="${id(105)}" href="/agenda/pecas?plano=${PLANO}&amp;semana=2026-11-30#p47-peca-${id(105)}">`,
    );
    expect(html).toContain('<b>18:30</b><span class="ag-canais">Foto · Ideia 5</span>');
    expect(html).toContain(
      `<a class="ag-post ag-post--anuncio" aria-label="Anúncio no ar: TRIO 08 no fim de semana, a campanha do destaque, R$ 20 por dia." data-anuncio="${id(401)}" href="/agenda/plano?plano=${PLANO}#p50-camps">`,
    );
    expect(html).toContain('Campanha do destaque · R$ 20 por dia');
    expect(html).not.toMatch(/undefined|NaN|\[object Object\]/);
  });
});
