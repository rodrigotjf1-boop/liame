import type { ContentPlan, ContentPlanDetailResponse, ContentPlanItem, ContentPlanMaterialCheck, ContentPlanMaterialFormat, ContentPlanPiece, ContentPlanWeek } from '@liame/contracts';
import { createElement, createRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AprovarEAgendar } from '@/components/plano-conteudo/aprovar-e-agendar';
import { CalendarioConteudo } from '@/components/plano-conteudo/calendario-conteudo';
import { type CargaDaConferencia, ConferenciaDoMaterial } from '@/components/plano-conteudo/conferencia-do-material';
import {
  aceitaveis,
  avisoDaEdicao,
  avisoDoAceitarTodos,
  camposDoItem,
  contaDaDecisao,
  corpoDaEdicao,
  corpoDaRecusa,
  erroDaEdicao,
  errosLocais,
  foraPelaDecisao,
  itensDecididos,
  linhaDoQueLeva,
  motivoDaRecusa,
  NOME_DO_MOTIVO,
  podeAceitar,
  podeDesfazerAceite,
  seloDaDecisao,
  separarHashtags,
} from '@/components/plano-conteudo/decisao-textos';
import { DialogoEditar } from '@/components/plano-conteudo/dialogo-editar';
import { GavetaDoItem } from '@/components/plano-conteudo/gaveta-do-item';
import { LotesDoPlano } from '@/components/plano-conteudo/lotes-do-plano';
import { PecasDaSemana } from '@/components/plano-conteudo/pecas-da-semana';
import {
  avisoDoParado,
  comAprovacaoUnica,
  conferenciaAntesDePublicar,
  corpoDeAgendar,
  deForaAntes,
  erroDeAgendar,
  fraseDaSemanaProposta,
  notasDaPeca,
  paradaNaConferencia,
  paradasDeHoje,
  pecasParaAgendar,
  pecasPorItem,
  produtoDoParado,
  resultadoDeAgendar,
  situacaoDaPeca,
  tituloDoParado,
  usaAprovacaoUnica,
} from '@/components/plano-conteudo/pecas-textos';
import {
  chaveDaConferencia,
  enderecoDoEnvio,
  escolhaDoMaterial,
  escolhaEmPalavras,
  faltaEmPorcento,
  faltaMaterial,
  fraseDoMaterial,
  linhaDoInstagram,
  linhaDoMixAjustado,
  marcaSemMaterial,
  motivoDaFalta,
  mudancasDoMix,
  nomeDoFormato,
  partesDoFormato,
  pedidoDaConferencia,
  saidaRecomendada,
  textoDaRecomendada,
  textoDaSaida,
} from '@/components/plano-conteudo/material-textos';
import { pedidoInicial } from '@/components/plano-conteudo/textos';
import type { Problema } from '@/lib/api';
import { ModoProvider } from '@/lib/modo';

// A IA cria com você na tela (mockups/prototipo-plano-cria-com-ia.html, P51 aprovado em 04/12/2026; plano de conteúdo,
// PC12, parte 2, e PC13): a conferência do material no pedido do plano (a linha, a divisão por formato, os posts do
// Instagram à parte, as três saídas e o `material_choice`), o "de → para" do mix no plano, a aprovação única e o item
// parado na conferência antes de publicar. O servidor decide; aqui, o que a tela escreve com as respostas.

const local = (a: number, m: number, d: number, h = 12, min = 0) => new Date(a, m - 1, d, h, min).toISOString();
const AGORA = new Date(2026, 10, 28, 10, 20);
const HOJE = '2026-11-28';
const MARCA = '0190d2b0-0000-7000-8000-000000000050';
const PLANO = '0190d2b0-0000-7000-8000-000000000070';
const NBSP = String.fromCharCode(160);
const sem = (s: string) => s.replaceAll(NBSP, ' ');
const nada = () => {};
const problema = (status: number, code: string, detail: string, extra: Partial<Problema> = {}): Problema => ({ status, code, title: 'Recusado', detail, ...extra });

function plano(extra: Partial<ContentPlan> = {}): ContentPlan {
  return {
    id: PLANO,
    brand_id: MARCA,
    unit_id: null,
    status: 'proposto',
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
    approved_at: null,
    created_at: local(2026, 11, 28, 10, 21),
    ...extra,
  };
}

function formato(format: string, requested: number, partes: Partial<ContentPlanMaterialFormat> = {}): ContentPlanMaterialFormat {
  return { format, requested, from_brand: 0, assembled: 0, ai_adjusted: 0, missing: 0, reason: null, sources: [], ...partes };
}

/** A conferência do P51: 40 peças, 31 com material (21 da marca, 6 montadas, 4 com IA), faltam 9. */
function conferencia(extra: Partial<ContentPlanMaterialCheck> = {}): ContentPlanMaterialCheck {
  return {
    brand_id: MARCA,
    from: '2026-11-30',
    to: '2026-12-27',
    functions: { videos: true, stories: true, video_montado: true, video_momentos: true },
    totals: { requested: 40, with_material: 31, from_brand: 21, assembled: 6, ai_adjusted: 4, missing: 9 },
    formats: [
      formato('reels', 8, { from_brand: 2, assembled: 3, missing: 3, reason: 'sem_material' }),
      formato('carrossel', 8, { assembled: 3, ai_adjusted: 4, missing: 1, reason: 'sem_material' }),
      formato('foto', 4, { from_brand: 4 }),
      formato('story', 20, { from_brand: 15, missing: 5, reason: 'sem_material' }),
    ],
    material: { photos: 18, videos: 4, videos_with_segments: 2 },
    instagram: { status: 'disponivel', photos: 3, carousels: 2, videos: 1 },
    adjusted_mix: { reels: 5, carrossel: 7, foto: 4, story: 15 },
    mix_changes: [
      { format: 'reels', from: 8, to: 5 },
      { format: 'carrossel', from: 8, to: 7 },
      { format: 'story', from: 20, to: 15 },
    ],
    checked_at: AGORA.toISOString(),
    ...extra,
  };
}
const totais = (requested: number, missing: number, partes: Partial<ContentPlanMaterialCheck['totals']> = {}) => ({
  totals: { requested, with_material: requested - missing, from_brand: requested - missing, assembled: 0, ai_adjusted: 0, missing, ...partes },
});

const conferir = (carga: CargaDaConferencia, saida: Parameters<typeof ConferenciaDoMaterial>[0]['saida'] = 'montar_e_pedir') =>
  sem(renderToStaticMarkup(createElement(ConferenciaDoMaterial, { ids: 'g', carga, saida, enviando: false, aoEscolher: nada, aoTentar: nada })));

describe('a conferência do material: a linha e a divisão por formato (PC12, parte 2)', () => {
  it('a linha do P51, com cada parte e o que falta', () => {
    expect(fraseDoMaterial(conferencia())).toBe('O material dá para 31 das 40 peças: 21 com o que você tem, 6 montadas pelo Liame, 4 ajustadas com IA. Faltam 9.');
    expect(fraseDoMaterial(totais(10, 0, { from_brand: 7, assembled: 3 }))).toBe('O material dá para 10 das 10 peças: 7 com o que você tem, 3 montadas pelo Liame. Não falta nada.');
    expect(fraseDoMaterial(totais(10, 1, { from_brand: 8, assembled: 1 }))).toBe('O material dá para 9 das 10 peças: 8 com o que você tem, 1 montada pelo Liame. Falta 1.');
    expect(fraseDoMaterial(totais(5, 5))).toBe('O material ainda não dá para nenhuma das 5 peças. Faltam 5.');
    expect(fraseDoMaterial(totais(1, 1))).toBe('O material ainda não dá para nenhuma peça do pedido. Falta 1.');
  });

  it('cada formato com o nome em palavras, as partes na ordem da barra e o motivo do que falta (o código fica fora)', () => {
    const [reels, carrossel] = conferencia().formats;
    expect(nomeDoFormato('reels')).toBe('Reels');
    expect(nomeDoFormato('carrossel')).toBe('Carrossel');
    expect(partesDoFormato(reels!).map((p) => p.rotulo)).toEqual(['2 da marca', '3 montadas', '3 faltam']);
    expect(partesDoFormato(carrossel!).map((p) => p.rotulo)).toEqual(['3 montadas', '4 ajustadas com IA', '1 falta']);
    expect(partesDoFormato(formato('foto', 1, { assembled: 1 })).map((p) => p.rotulo)).toEqual(['1 montada']);
    expect(motivoDaFalta('sem_material')).toBe('Falta foto ou vídeo de Fotos que sirva a este formato no período.');
    expect(motivoDaFalta('videos_desligados')).toBe('Os vídeos estão desligados para esta empresa: o Reels não sai sem eles.');
    expect(motivoDaFalta('stories_desligados')).toBe('Os Stories estão desligados para esta empresa.');
    expect(motivoDaFalta('codigo_novo')).toBeNull();
    expect(motivoDaFalta(null)).toBeNull();
  });

  it('os posts do Instagram que ainda podem vir para Fotos ficam à parte, só com a conta lida e algo para trazer', () => {
    expect(linhaDoInstagram(conferencia().instagram)).toBe('Do seu Instagram, ainda podem vir para Fotos: 3 fotos, 2 carrosséis e 1 vídeo. Eles não entram nesta conta até chegarem em Fotos (Fotos › Do seu Instagram).');
    expect(linhaDoInstagram({ status: 'disponivel', photos: 0, carousels: 0, videos: 1 })).toBe('Do seu Instagram, ainda pode vir para Fotos: 1 vídeo. Ele não entra nesta conta até chegar em Fotos (Fotos › Do seu Instagram).');
    expect(linhaDoInstagram({ status: 'disponivel', photos: 0, carousels: 0, videos: 0 })).toBeNull();
    expect(linhaDoInstagram({ status: 'sem_conta', photos: 0, carousels: 0, videos: 0 })).toBeNull();
    expect(linhaDoInstagram({ status: 'desligado', photos: 4, carousels: 0, videos: 0 })).toBeNull();
  });

  it('a marca sem nada em Fotos e a falta em %, com uma casa', () => {
    expect(marcaSemMaterial(conferencia())).toBe(false);
    expect(marcaSemMaterial(conferencia({ material: { photos: 0, videos: 0, videos_with_segments: 0 } }))).toBe(true);
    expect(faltaEmPorcento(conferencia())).toBe(22.5);
    expect(faltaEmPorcento(totais(0, 0))).toBe(0);
  });
});

describe('a conferência do material: as três saídas e o pedido (D-PC-70)', () => {
  it('a recomendada: com o que tem até 20% de falta; acima, montar e pedir; sem falta, nenhuma', () => {
    expect(saidaRecomendada(conferencia())).toBe('montar_e_pedir');
    expect(textoDaRecomendada(conferencia())).toBe('Faltam 9 de 40 (22,5%): acima de 20%, a recomendada é montar e pedir o material.');
    expect(saidaRecomendada(totais(40, 8))).toBe('montar_com_o_que_tem');
    expect(textoDaRecomendada(totais(40, 8))).toBe('Faltam 8 de 40 (20%): até 20%, a recomendada é montar com o que tem.');
    expect(textoDaRecomendada(totais(10, 1))).toBe('Falta 1 de 10 (10%): até 20%, a recomendada é montar com o que tem.');
    expect(saidaRecomendada(totais(40, 0))).toBeNull();
    expect(textoDaRecomendada(totais(40, 0))).toBeNull();
  });

  it('o texto de cada saída, com os números da conferência', () => {
    const c = conferencia();
    expect(textoDaSaida('montar_com_o_que_tem', c)).toBe('O mix se ajusta ao material, e o plano diz o que mudou: Reels 8 → 5, Carrossel 8 → 7, Story 20 → 15. O plano fica com 31 itens.');
    expect(textoDaSaida('montar_e_pedir', c)).toBe('Os 9 itens sem material ficam esperando a foto ou o vídeo até o prazo de cada um. Se o material não chegar, entra outra mídia que sirva; se nenhuma servir, o item sai.');
    expect(textoDaSaida('montar_e_pedir', { ...c, ...totais(10, 1) })).toBe('O item sem material fica esperando a foto ou o vídeo até o prazo dele. Se o material não chegar, entra outra mídia que sirva; se nenhuma servir, o item sai.');
    expect(textoDaSaida('mandar', c)).toBe('Abre o envio de Fotos em outra aba. A conferência roda de novo quando você voltar.');
    const nada = conferencia({ adjusted_mix: { reels: 0, carrossel: 0, foto: 0, story: 0 } });
    expect(textoDaSaida('montar_com_o_que_tem', nada)).toBe('Nenhum post do pedido tem material agora: com o que tem, o plano não sai. Mande o material ou monte e peça.');
  });

  it('o material_choice: com o que tem só com a conferência de agora na tela; o resto vai como montar e pedir (o padrão)', () => {
    expect(escolhaDoMaterial('montar_com_o_que_tem', true)).toBe('montar_com_o_que_tem');
    expect(escolhaDoMaterial('montar_com_o_que_tem', false)).toBe('montar_e_pedir');
    expect(escolhaDoMaterial('montar_e_pedir', true)).toBe('montar_e_pedir');
    expect(escolhaDoMaterial('mandar', true)).toBe('montar_e_pedir');
    expect(escolhaEmPalavras('montar_com_o_que_tem')).toBe('Montar com o que tem');
    expect(escolhaEmPalavras('montar_e_pedir')).toBe('Montar e pedir o material');
  });

  it('o corpo da conferência é o período e o mix do pedido; sem período ou mix fechados, não lê', () => {
    const c = pedidoInicial(HOJE, null, null);
    const p = pedidoDaConferencia(c, MARCA, { hoje: HOJE, vigente: null });
    expect(p).toEqual({ brand_id: MARCA, from: c.inicio, to: c.fim, mix: expect.any(Object) });
    expect(Object.keys(p!.mix).sort()).toEqual(['carrossel', 'foto', 'reels', 'story']);
    expect(chaveDaConferencia(p!)).toBe(`${c.inicio}|${c.fim}|${p!.mix.reels},${p!.mix.carrossel},${p!.mix.foto},${p!.mix.story}`);
    expect(pedidoDaConferencia({ ...c, fim: '' }, MARCA, { hoje: HOJE, vigente: null })).toBeNull();
    expect(pedidoDaConferencia({ ...c, mix: { reels: 0, carrossel: 0, foto: 0, story: 0 } }, MARCA, { hoje: HOJE, vigente: null })).toBeNull();
    expect(enderecoDoEnvio(MARCA)).toBe(`/fotos?marca=${MARCA}`);
  });

  it('a recusa por falta de material (422) se reconhece pelo código', () => {
    expect(faltaMaterial(problema(422, 'material-insuficiente', 'Nenhum post do pedido tem material.'))).toBe(true);
    expect(faltaMaterial(problema(422, 'periodo-invalido', 'Período inválido.'))).toBe(false);
  });
});

describe('a conferência do material na gaveta "Planejar conteúdo"', () => {
  it('parado, lendo e o erro com "Tentar de novo" (que não impede pedir o plano)', () => {
    expect(conferir({ tipo: 'parado' })).toContain('Escolha o período e o mix acima: a conferência do material aparece aqui.');
    const lendo = conferir({ tipo: 'lendo' });
    expect(lendo).toContain('role="status"');
    expect(lendo).toContain('O Liame está conferindo o material, por código, sem IA e sem custo…');
    const erro = conferir({ tipo: 'erro', problema: problema(503, 'fora-do-ar', 'O servidor não respondeu.') });
    expect(erro).toContain('Não deu para conferir o material agora. O servidor não respondeu.');
    expect(erro).toContain('O plano pode ser pedido assim mesmo');
    expect(erro).toContain('Tentar de novo');
    expect(erro).not.toContain('Como seguir');
  });

  it('com falta: a linha, a legenda, a barra de cada formato com o número escrito, o Instagram à parte e as três saídas com a recomendada', () => {
    const html = conferir({ tipo: 'ok', c: conferencia() });
    expect(html).toContain('A conferência do material');
    expect(html).toContain('O material dá para 31 das 40 peças: 21 com o que você tem, 6 montadas pelo Liame, 4 ajustadas com IA. Faltam 9.');
    expect(html).toContain('Esperando material');
    expect(html).toContain('role="img" aria-label="Reels: 2 da marca · 3 montadas · 3 faltam"');
    expect(html).toContain('2 da marca · 3 montadas · 3 faltam. Falta foto ou vídeo de Fotos que sirva a este formato no período.');
    expect(html).toContain('style="width:25%"');
    expect(html).toContain('Do seu Instagram, ainda podem vir para Fotos');
    expect(html).toContain('Como seguir');
    expect(html).toContain('Faltam 9 de 40 (22,5%): acima de 20%, a recomendada é montar e pedir o material.');
    expect(html.match(/type="radio"/g)).toHaveLength(3);
    expect(html).toMatch(/Montar e pedir o material <span class="p51-rec">Recomendada<\/span>/);
    expect(html.match(/p51-rec/g)).toHaveLength(1);
    expect(html).not.toContain('Com o que tem, o plano fica com');
    // Cada rótulo aponta para a opção dele (V101).
    const ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
    const fors = [...html.matchAll(/ for="([^"]+)"/g)].map((m) => m[1]);
    expect(fors).toHaveLength(3);
    expect(fors.filter((f) => !ids.has(f))).toEqual([]);
  });

  it('"Montar com o que tem" mostra o mix ajustado antes de pedir', () => {
    const html = conferir({ tipo: 'ok', c: conferencia() }, 'montar_com_o_que_tem');
    expect(html).toContain('Com o que tem, o plano fica com:</b> 5 Reels, 7 carrosséis, 4 fotos e 15 Stories.');
  });

  it('sem falta, sem "Como seguir"; a marca sem nada em Fotos diz o que fazer', () => {
    const tudo = conferencia({ ...totais(4, 0, { from_brand: 4 }), formats: [formato('foto', 4, { from_brand: 4 })], mix_changes: [], adjusted_mix: { reels: 0, carrossel: 0, foto: 4, story: 0 } });
    const html = conferir({ tipo: 'ok', c: tudo });
    expect(html).toContain('Não falta nada.');
    expect(html).not.toContain('Como seguir');
    const vazia = conferencia({ ...totais(8, 8), material: { photos: 0, videos: 0, videos_with_segments: 0 }, instagram: { status: 'sem_conta', photos: 0, carousels: 0, videos: 0 } });
    const semNada = conferir({ tipo: 'ok', c: vazia });
    expect(semNada).toContain('A marca ainda não tem fotos nem vídeos em Fotos que sirvam a este período.');
    expect(semNada).not.toContain('Do seu Instagram');
  });
});

describe('"O que o plano cobre": o mix ajustado ao material', () => {
  it('o "de → para" com os formatos em palavras', () => {
    const m = [
      { format: 'reels', from: 8, to: 5 },
      { format: 'carrossel', from: 4, to: 7 },
    ];
    expect(mudancasDoMix(m)).toBe('Reels 8 → 5, Carrossel 4 → 7');
    expect(linhaDoMixAjustado(m)).toBe('O plano mudou o mix para caber no material: Reels 8 → 5, Carrossel 4 → 7.');
    expect(linhaDoMixAjustado([])).toBeNull();
  });

  it('o resumo do plano traz a linha e a escolha do material no pedido; sem ajuste, nada muda', () => {
    const d = (p: Partial<ContentPlan>): ContentPlanDetailResponse => ({ plan: plano(p), items: [], content_hash: 'a'.repeat(64) });
    const tela = (p: Partial<ContentPlan>) =>
      sem(
        renderToStaticMarkup(
          createElement(ModoProvider, {
            inicial: 'pro',
            children: createElement(CalendarioConteudo, {
              d: d(p),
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
            }),
          }),
        ),
      );
    const ajustado = tela({ material_choice: 'montar_com_o_que_tem', mix_changes: [{ format: 'reels', from: 8, to: 5 }, { format: 'carrossel', from: 4, to: 7 }] });
    expect(ajustado).toContain('O plano mudou o mix para caber no material: Reels 8 → 5, Carrossel 4 → 7.');
    expect(ajustado).toContain('<dt>O material que falta</dt><dd>Montar com o que tem</dd>');
    const comoSempre = tela({});
    expect(comoSempre).not.toContain('O plano mudou o mix');
    expect(comoSempre).toContain('<dt>O material que falta</dt><dd>Montar e pedir o material</dd>');
  });
});

// ------------------------------------------------------------------ a aprovação única e a conferência antes de publicar (PC13)

const id = (n: number) => `0190d2b0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const HASH = (c: string) => c.repeat(64);
/** Terça, 01/12/2026, 10:00 (horário local: o arquivo passa também com `TZ=UTC`). */
const AGORA13 = new Date(2026, 11, 1, 10, 0);
const HOJE13 = '2026-12-01';
const PRODUTO = 'TRIO 08 (código 108 no Regem)';

function item(n: number, day: string, time: string, format: string, extra: Partial<ContentPlanItem> = {}): ContentPlanItem {
  return {
    id: id(100 + n),
    position: n,
    day,
    time,
    format,
    pillar: 'produto',
    metric: 'envios',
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
    status: 'proposto',
    checks: [],
    alternatives_status: null,
    alternatives: null,
    alternatives_error: null,
    ...extra,
  };
}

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
const pronta = (n: number, day: string, time: string, format: string, status = 'aguardando_aprovacao', extra: Partial<ContentPlanPiece> = {}) =>
  peca(n, day, time, format, {
    status: 'pronta',
    post: { id: id(200 + n), media: format === 'carrossel' ? 'carrossel' : 'foto', format: format === 'story' ? 'story' : 'post', photo_id: id(901), publish_at: local(2026, 12, Number(day.slice(8)), Number(time.slice(0, 2))) },
    request: { id: id(300 + n), status, plan_hash: HASH(String(n % 10)) },
    ...extra,
  });
const parada = (n: number, day: string, time: string, format: string, failed: string[]) =>
  pronta(n, day, time, format, 'aprovada', { scheduled_at: local(2026, 11, 30, 11), pre_publish_check: { checked_at: local(2026, 12, 1, 9, 55), failed } });

/** A semana 1 do P51: 2 prontas, 1 esperando material, 2 sendo feitas, 1 que já passou e 1 já agendada. */
const PECAS13 = [
  pronta(1, '2026-12-01', '18:00', 'reels'),
  pronta(2, '2026-12-02', '12:00', 'carrossel'),
  peca(3, '2026-12-03', '19:00', 'foto', { status: 'esperando_foto' }),
  peca(4, '2026-12-04', '18:00', 'story', { status: 'esperando' }),
  peca(5, '2026-12-05', '12:00', 'reels'),
  peca(6, '2026-11-30', '18:00', 'foto', { status: 'esperando_foto' }),
  pronta(7, '2026-12-01', '09:00', 'foto', 'aprovada', { scheduled_at: local(2026, 11, 30, 11) }),
];
const ITENS13 = PECAS13.map((p, i) => item(i + 1, p.day, p.time, p.format));

function semana13(extra: Partial<ContentPlanWeek> = {}, pieces = PECAS13): ContentPlanWeek {
  return { start: '2026-11-30', end: '2026-12-06', status: 'preparando', first: true, opens_at: null, arrived_at: null, pieces, ...extra };
}
const respostaDasPecas = (plan_status: string, weeks: ContentPlanWeek[]) => ({ plan_id: PLANO, plan_status, weeks, generated_at: AGORA13.toISOString() });

function alvosQueFaltam(html: string): string[] {
  const ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]!));
  const alvos = [...html.matchAll(/ (?:for|aria-describedby|aria-labelledby|aria-controls)="([^"]+)"/g)].flatMap((m) => m[1]!.split(' '));
  return alvos.filter((a) => !ids.has(a));
}

describe('a aprovação única: quando vale, o que vai e o corpo (PC13)', () => {
  it('a função se lê pelas peças: no proposto, só com peças; no aprovado, só com algo agendado pelo "Aprovar e agendar"', () => {
    expect(comAprovacaoUnica(respostaDasPecas('proposto', [semana13()]))).toBe(true);
    expect(comAprovacaoUnica(respostaDasPecas('proposto', [semana13({}, [])]))).toBe(false);
    expect(comAprovacaoUnica(respostaDasPecas('proposto', []))).toBe(false);
    expect(comAprovacaoUnica(respostaDasPecas('aprovado', [semana13()]))).toBe(true);
    expect(comAprovacaoUnica(respostaDasPecas('aprovado', [semana13({}, PECAS13.slice(0, 6))]))).toBe(false);
    expect(comAprovacaoUnica(respostaDasPecas('encerrado', [semana13()]))).toBe(false);
  });

  it('com o detalhe que diz a função (creation_ai, PC14), vale ele; sem o campo, as peças ou a função já vista no plano', () => {
    const base = { pelasPecas: false, vistaNestePlano: false };
    // O servidor diz: ligada vale mesmo sem peças (o calendário aprovado com um clique, sem nada agendado ainda) e
    // desligada vale mesmo com peças antigas de antes de desligar.
    expect(usaAprovacaoUnica({ ...base, funcao: true, status: 'aprovado' })).toBe(true);
    expect(usaAprovacaoUnica({ ...base, funcao: true, status: 'proposto' })).toBe(true);
    expect(usaAprovacaoUnica({ funcao: false, pelasPecas: true, vistaNestePlano: true, status: 'proposto' })).toBe(false);
    // Só no proposto e no aprovado.
    expect(usaAprovacaoUnica({ ...base, funcao: true, status: 'encerrado' })).toBe(false);
    expect(usaAprovacaoUnica({ ...base, funcao: true, status: 'recusado' })).toBe(false);
    // Sem o campo (o servidor de antes): como na PC13.
    expect(usaAprovacaoUnica({ ...base, funcao: undefined, pelasPecas: true, status: 'proposto' })).toBe(true);
    expect(usaAprovacaoUnica({ ...base, funcao: undefined, vistaNestePlano: true, status: 'aprovado' })).toBe(true);
    expect(usaAprovacaoUnica({ ...base, funcao: undefined, status: 'aprovado' })).toBe(false);
  });

  it('vão as peças prontas que esperam a aprovação, na ordem, cada uma com o plan_hash dela; a agendada e a semana descartada ficam de fora', () => {
    const descartada = semana13({ start: '2026-12-07', end: '2026-12-13', status: 'descartada' }, [pronta(8, '2026-12-08', '18:00', 'foto')]);
    const vao = pecasParaAgendar([semana13(), descartada]);
    expect(vao.map((p) => p.item_id)).toEqual([id(101), id(102)]);
    expect(corpoDeAgendar(vao, { code: '123456' })).toEqual({
      items: [
        { item_id: id(101), plan_hash: HASH('1') },
        { item_id: id(102), plan_hash: HASH('2') },
      ],
      code: '123456',
    });
    expect(pecasParaAgendar([semana13({}, [peca(4, '2026-12-04', '18:00', 'story', { status: 'esperando' })])])).toEqual([]);
  });

  it('antes de aprovar, o que fica de fora: esperando material e a peça sendo feita, só no que ainda vai sair', () => {
    expect(deForaAntes([semana13()], AGORA13)).toEqual(['1 esperando material', '2 com a peça sendo feita']);
    expect(deForaAntes([semana13({}, PECAS13.slice(0, 2))], AGORA13)).toEqual([]);
    expect(deForaAntes([semana13({ status: 'descartada' })], AGORA13)).toEqual([]);
  });

  it('depois de aprovar: quantos foram agendados e o que ficou de fora por motivo, com as frases do P51', () => {
    const vazio = { waiting_material: 0, in_production: 0, ready_not_sent: 0, not_ready: 0, removed: 0 };
    expect(resultadoDeAgendar({ scheduled: [id(101), id(102)], already_scheduled: [], left_out: { ...vazio, waiting_material: 1, in_production: 2, ready_not_sent: 1 } })).toEqual({
      titulo: '2 itens agendados',
      texto:
        'Cada um sai na hora marcada, depois da conferência de antes de publicar. Ainda esperam: 1 esperando material · 2 com a peça sendo feita · 1 que ficou pronta depois que você abriu a página; quando ficarem prontos, aparecem em "Aprovar e agendar".',
    });
    expect(resultadoDeAgendar({ scheduled: [id(101)], already_scheduled: [id(107)], left_out: { ...vazio, not_ready: 1, removed: 2 } })).toEqual({
      titulo: '1 item agendado',
      texto: 'Cada um sai na hora marcada, depois da conferência de antes de publicar. Um já estava agendado por uma aprovação anterior. Não saem: 1 que não ficou pronta · 2 tirados do calendário.',
    });
  });

  it('o que já estava agendado não é erro: nada é agendado de novo e o código não foi usado', () => {
    const vazio = { waiting_material: 0, in_production: 0, ready_not_sent: 0, not_ready: 0, removed: 0 };
    expect(resultadoDeAgendar({ scheduled: [], already_scheduled: [id(101), id(102)], left_out: vazio })).toEqual({
      titulo: 'Nada novo para agendar',
      texto: 'Os 2 itens já estavam agendados por uma aprovação anterior: nada foi agendado de novo, e o código não foi usado.',
    });
    expect(resultadoDeAgendar({ scheduled: [], already_scheduled: [id(101)], left_out: vazio }).texto).toBe('O item já estava agendado por uma aprovação anterior: nada foi agendado de novo, e o código não foi usado.');
  });

  it('409 itens-recusados: cada motivo no item certo (pela posição no corpo), nada agendado e a página lê de novo', () => {
    const enviadas = [PECAS13[0]!, PECAS13[1]!];
    const e = erroDeAgendar(
      problema(409, 'itens-recusados', '1 item não pode ser aprovado assim: nenhum foi agendado.', { errors: [{ path: 'items.1', message: 'a peça mudou depois que você abriu: confira de novo' }] }),
      enviadas,
    );
    expect(e.recusados).toEqual([{ itemId: id(102), texto: 'Carrossel de qua 02/12, 12:00: a peça mudou depois que você abriu: confira de novo.' }]);
    expect(e.texto).toBe('Nada foi agendado, e o código não foi usado: um item não pode ser aprovado assim. O motivo de cada um está na lista, e a página leu as peças de novo: confira e aprove de novo.');
    expect(e.reler).toBe(true);
    expect(e.noCodigo).toBe(false);
    const dois = erroDeAgendar(
      problema(409, 'itens-recusados', '2 itens…', {
        errors: [
          { path: 'items.0', message: 'a peça ainda espera o material ou está sendo feita: aprove depois.' },
          { path: 'items.1', message: 'as regras de texto mudaram' },
        ],
      }),
      enviadas,
    );
    expect(dois.recusados.map((r) => r.texto)).toEqual(['Reels de ter 01/12, 18:00: a peça ainda espera o material ou está sendo feita: aprove depois.', 'Carrossel de qua 02/12, 12:00: as regras de texto mudaram.']);
    expect(dois.texto).toContain('2 itens não podem ser aprovados assim');
  });

  it('o código errado volta ao campo; a função desligada e o plano que mudou de situação pedem ler de novo; o 500 traz o rastreio', () => {
    const codigo = erroDeAgendar(problema(403, 'codigo-invalido', 'Código inválido.'), []);
    expect(codigo).toEqual({ texto: 'Código incorreto ou já usado. Espere o próximo código do app e tente de novo.', noCodigo: true, reler: false, recusados: [] });
    const desligada = erroDeAgendar(problema(409, 'funcao-desligada', 'A criação com IA não está ligada para esta marca.'), []);
    expect(desligada.reler).toBe(true);
    expect(desligada.texto).toBe('A criação com IA não está ligada para esta marca.');
    expect(erroDeAgendar(problema(409, 'plano-nao-aprovavel', 'O plano não espera aprovação.'), []).reler).toBe(true);
    expect(erroDeAgendar(problema(500, 'erro-interno', 'Erro interno.', { trace_id: 'abc123' }), []).texto).toBe('Erro interno. Código de rastreio: abc123');
  });
});

describe('a conferência antes de publicar e as notas da peça (PC13)', () => {
  it('a peça parada: cada item da conferência, passou ou falhou, com o porquê', () => {
    const p = parada(1, HOJE13, '18:00', 'reels', ['produto_fora_de_venda', 'regras_mudaram']);
    expect(paradaNaConferencia(p)).toBe(true);
    expect(paradaNaConferencia(pronta(1, HOJE13, '18:00', 'reels', 'aprovada', { pre_publish_check: { checked_at: AGORA13.toISOString(), failed: [] } }))).toBe(false);
    expect(paradaNaConferencia(PECAS13[0]!)).toBe(false);
    expect(conferenciaAntesDePublicar(p, PRODUTO)).toEqual([
      { codigo: 'produto_fora_de_venda', rotulo: 'O produto está à venda (R7)', ok: false, nota: `O produto ${PRODUTO} está pausado ou saiu do cardápio no Regem (R7).` },
      { codigo: 'midia_fora_de_fotos', rotulo: 'A mídia continua em Fotos', ok: true, nota: null },
      { codigo: 'conta_desconectada', rotulo: 'A conta continua conectada', ok: true, nota: null },
      { codigo: 'regras_mudaram', rotulo: 'A versão das regras é a mesma da aprovação', ok: false, nota: 'As regras de texto do Liame mudaram depois que a peça foi feita, e o texto precisa passar pela conferência de novo.' },
    ]);
  });

  it('o aviso diz o que falhou, que o post não sai, que nada muda sozinho e o que fazer', () => {
    expect(avisoDoParado(parada(1, HOJE13, '18:00', 'reels', ['produto_fora_de_venda']), PRODUTO)).toBe(
      `Parou na conferência de antes de publicar: o produto ${PRODUTO} está pausado ou saiu do cardápio no Regem (R7). O post não sai, e nada muda sozinho: confira o produto no Regem e faça um post novo na Agenda, se ainda quiser este conteúdo.`,
    );
    expect(avisoDoParado(parada(1, HOJE13, '18:00', 'reels', ['midia_fora_de_fotos', 'conta_desconectada']))).toBe(
      'Parou na conferência de antes de publicar: a foto ou o vídeo do post saiu de Fotos e a conta de um canal do post não está conectada à marca. O post não sai, e nada muda sozinho: confira a mídia em Fotos, confira em Contas conectadas e faça um post novo na Agenda, se ainda quiser este conteúdo.',
    );
    expect(avisoDoParado(parada(1, HOJE13, '18:00', 'reels', ['codigo_novo']))).toBe(
      'Parou na conferência de antes de publicar: outro item da conferência falhou. O post não sai, e nada muda sozinho: faça um post novo na Agenda, se ainda quiser este conteúdo.',
    );
  });

  it('o produto do item parado: o nome que a conferência guardou (PC14), senão o da tela, senão o código guardado', () => {
    const comNome = { pre_publish_check: { checked_at: AGORA13.toISOString(), failed: ['produto_fora_de_venda'], product: { code: 'SMASH2', name: 'Smash Duplo' } } };
    const soCodigo = { pre_publish_check: { checked_at: AGORA13.toISOString(), failed: ['produto_fora_de_venda'], product: { code: 'XBACON', name: null } } };
    const semProduto = { pre_publish_check: { checked_at: AGORA13.toISOString(), failed: ['produto_fora_de_venda'] } };
    expect(produtoDoParado(comNome, null)).toBe('Smash Duplo (código SMASH2 no Regem)');
    // O ranking da tela pode ter só o código: o nome da conferência vence.
    expect(produtoDoParado(comNome, 'Código SMASH2 no Regem')).toBe('Smash Duplo (código SMASH2 no Regem)');
    expect(produtoDoParado(soCodigo, PRODUTO)).toBe(PRODUTO);
    expect(produtoDoParado(soCodigo, null)).toBe('Código XBACON no Regem');
    expect(produtoDoParado(semProduto, PRODUTO)).toBe(PRODUTO);
    expect(produtoDoParado(semProduto, null)).toBeNull();
    expect(produtoDoParado({ pre_publish_check: null }, null)).toBeNull();
    // O aviso e a lista usam o nome do servidor sem a tela saber o produto.
    expect(avisoDoParado(comNome)).toContain('o produto Smash Duplo (código SMASH2 no Regem) está pausado ou saiu do cardápio no Regem (R7)');
    expect(conferenciaAntesDePublicar(comNome)[0]!.nota).toBe('O produto Smash Duplo (código SMASH2 no Regem) está pausado ou saiu do cardápio no Regem (R7).');
  });

  it('o título da faixa e as paradas de hoje', () => {
    expect(tituloDoParado(parada(1, HOJE13, '18:00', 'reels', ['regras_mudaram']), undefined, HOJE13)).toBe('O Reels de hoje, 18:00, parou antes de publicar');
    expect(tituloDoParado(parada(2, '2026-12-02', '12:00', 'foto', ['regras_mudaram']), undefined, HOJE13)).toBe('A Foto de qua 02/12, 12:00, parou antes de publicar');
    const hoje = parada(1, HOJE13, '18:00', 'reels', ['regras_mudaram']);
    const ontem = parada(6, '2026-11-30', '18:00', 'foto', ['regras_mudaram']);
    expect(paradasDeHoje([semana13({}, [hoje, ontem, PECAS13[1]!])], HOJE13)).toEqual([hoje]);
  });

  it('a nota do vídeo montado: com os trechos dos vídeos do produto ou, sem eles, com as fotos', () => {
    expect(notasDaPeca({ status: 'pronta', notes: ['video_trechos', 'video_montado'] })).toEqual(['Vídeo montado com os melhores trechos dos vídeos do produto.']);
    expect(notasDaPeca({ status: 'pronta', notes: ['video_montado'] })).toEqual(['Vídeo montado com as fotos do produto.']);
    expect(notasDaPeca({ status: 'barrada', notes: ['video_montado'] })).toEqual([]);
  });

  it('a situação da peça agendada e da parada', () => {
    const ctx = { podeAprovar: true, abre: null, agora: AGORA13, oQue: null };
    expect(situacaoDaPeca(PECAS13[6]!, ctx)).toEqual({ rotulo: 'Agendada', classe: 'st--concluido', texto: 'Sai ter 01/12, às 09:00, depois da conferência de antes de publicar.', fim: false });
    expect(situacaoDaPeca(pronta(9, HOJE13, '20:00', 'foto', 'aprovada'), ctx).rotulo).toBe('Aprovada');
    expect(situacaoDaPeca(parada(1, HOJE13, '18:00', 'reels', ['conta_desconectada']), ctx)).toEqual({ rotulo: 'Parado na conferência', classe: 'st--perigo', texto: null, fim: false });
  });
});

describe('as telas da aprovação única (PC13)', () => {
  const bloco = (extra: Partial<Parameters<typeof AprovarEAgendar>[0]> = {}) =>
    sem(
      renderToStaticMarkup(
        createElement(AprovarEAgendar, {
          prontos: 2,
          fora: ['1 esperando material', '2 com a peça sendo feita'],
          recusados: [],
          temApp: true,
          temChave: false,
          campoCodigo: createRef<HTMLInputElement>(),
          aoAprovar: async () => ({ ok: true as const }),
          ...extra,
        }),
      ),
    );

  it('"Aprovar e agendar N itens": o texto do P51, o que fica de fora e a mesma confirmação do lote', () => {
    const html = bloco();
    expect(html).toContain('<h3 id="p51-apr-t" tabindex="-1">Aprovar e agendar 2 itens</h3>');
    expect(html).toContain('Antes de cada publicação, o código confere de novo: o produto à venda no Regem, a mídia em Fotos, a conta conectada e a versão das regras. Se algo falhar, o item para e avisa; nada muda sozinho.');
    expect(html).toContain('Ficam de fora e são aprovados depois, sozinhos ou juntos: 1 esperando material · 2 com a peça sendo feita.');
    expect(html).toContain('<label for="p51-apr-cod">Código do app</label>');
    expect(html).toContain('Os 6 números que o app autenticador mostra agora. Um código vale para todos os itens.');
    expect(html).toContain('Aprovar com o código');
    expect(html).not.toContain('Aprovar com a chave de acesso');
    expect(alvosQueFaltam(html)).toEqual([]);
    const comChave = bloco({ temChave: true, prontos: 1, fora: [] });
    expect(comChave).toContain('Aprovar e agendar 1 item</h3>');
    expect(comChave).toContain('Aprovar com a chave de acesso');
    expect(comChave).toContain('<label for="p51-apr-cod">Ou o código do app</label>');
    expect(comChave).not.toContain('Ficam de fora');
    const semNada = bloco({ temApp: false, temChave: false });
    expect(semNada).toContain('Para aprovar, ative o app autenticador ou crie uma chave de acesso em <a href="/seguranca">Segurança da conta</a>.');
  });

  it('os itens recusados na lista, com o motivo; sem nada pronto, o que espera e nenhuma confirmação', () => {
    const recusado = bloco({ recusados: [{ itemId: id(102), texto: 'Carrossel de qua 02/12, 12:00: a peça mudou depois que você abriu: confira de novo.' }] });
    expect(recusado).toContain('<ul class="p51-lista campo-erro" aria-label="Os itens que não foram agendados"><li>Carrossel de qua 02/12, 12:00: a peça mudou depois que você abriu: confira de novo.</li></ul>');
    const nada0 = bloco({ prontos: 0 });
    expect(nada0).toContain('<h3 id="p51-apr-t" tabindex="-1">Nada pronto para agendar agora</h3>');
    expect(nada0).toContain('Esperam: 1 esperando material · 2 com a peça sendo feita. Quando uma peça ficar pronta, o item aparece aqui.');
    expect(nada0).not.toContain('p51-apr-cod');
    expect(bloco({ prontos: 0, fora: [] })).toContain('Tudo o que ficou pronto já está agendado.');
  });

  const dDoPlano = (status: string, itens = ITENS13): ContentPlanDetailResponse => ({
    plan: plano({ status, approved_at: status === 'aprovado' ? local(2026, 11, 30, 11) : null }),
    items: status === 'aprovado' ? itens.map((i) => ({ ...i, status: 'aprovado' })) : itens,
    content_hash: 'a'.repeat(64),
  });
  const calendario = (d: ContentPlanDetailResponse, extra: Partial<Parameters<typeof CalendarioConteudo>[0]> = {}) =>
    sem(
      renderToStaticMarkup(
        createElement(ModoProvider, {
          inicial: 'pro',
          children: createElement(CalendarioConteudo, {
            d,
            hoje: HOJE13,
            agora: AGORA13,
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
        }),
      ),
    );
  const comUnica = (status: string, weeks: ContentPlanWeek[]) => ({
    pecas: { tipo: 'ok' as const, r: respostaDasPecas(status, weeks) },
    aprovacaoUnica: true,
    temApp: true,
    temChave: false,
    campoCodigo: createRef<HTMLInputElement>(),
    aoAgendar: async () => ({ ok: true as const }),
  });

  it('no calendário proposto com a função: "Aprovar e agendar" antes do "Aprovar o calendário", e as peças semana a semana', () => {
    const html = calendario(dDoPlano('proposto'), comUnica('proposto', [semana13()]));
    expect(html).toContain('Aprovar e agendar 2 itens</h3>');
    expect(html).toContain('Ficam de fora e são aprovados depois, sozinhos ou juntos: 1 esperando material · 2 com a peça sendo feita.');
    expect(html.indexOf('id="p51-aprovar"')).toBeLessThan(html.indexOf('<h3 id="p47-apr-t">Aprovar o calendário</h3>'));
    expect(html).toContain('Para aprovar também as peças prontas e agendá-las de uma vez, use &quot;Aprovar e agendar&quot;, logo acima.');
    expect(html).toContain('O Social media faz as peças de todas as semanas junto com o calendário.');
    expect(alvosQueFaltam(html)).toEqual([]);
    expect(html).not.toMatch(/undefined|NaN|\[object Object\]/);
    // Quem não aprova não vê o bloco.
    expect(calendario(dDoPlano('proposto'), { ...comUnica('proposto', [semana13()]), podeAprovar: false })).not.toContain('p51-aprovar');
  });

  it('depois de aprovar, a faixa do que foi agendado; a peça de hoje parada vira faixa com "Ver o item" e etiqueta no item', () => {
    const agendou = { titulo: '2 itens agendados', texto: 'Cada um sai na hora marcada, depois da conferência de antes de publicar.' };
    const parou = parada(1, HOJE13, '18:00', 'reels', ['produto_fora_de_venda']);
    const pecas = [parou, ...PECAS13.slice(1)];
    const itens = ITENS13.map((i, n) => (n === 0 ? { ...i, product_code: '108' } : i));
    const html = calendario(dDoPlano('aprovado', itens), { ...comUnica('aprovado', [semana13({}, pecas)]), agendou, nomesDosProdutos: new Map([['108', 'TRIO 08']]) });
    expect(html).toContain('2 itens agendados');
    expect(html).toContain('O Reels de hoje, 18:00, parou antes de publicar');
    expect(html).toContain(`Parou na conferência de antes de publicar: o produto ${PRODUTO} está pausado ou saiu do cardápio no Regem (R7).`);
    expect(html).toContain(`data-p51-ver-parado="${id(101)}"`);
    expect(html).toContain('Ver o item<span class="sr-only"> de ter 01/12, 18:00</span>');
    expect(html).toContain('<span class="st st--perigo">Parado na conferência</span>');
    expect(html).toContain(`class="p47-item p51-parado" id="p47-it-${id(101)}"`);
    expect(html).toContain('Aprovar e agendar 1 item</h3>');
  });

  it('sem a função criacao_ia, o calendário fica exatamente como hoje (proposto e aprovado, mesmo com as peças agendadas e paradas)', () => {
    const inertes = { aprovacaoUnica: false, agendou: null, recusados: [], temApp: true, temChave: true, campoCodigo: createRef<HTMLInputElement>(), aoAgendar: async () => ({ ok: true as const }) };
    const proposto = calendario(dDoPlano('proposto'));
    expect(calendario(dDoPlano('proposto'), inertes)).toBe(proposto);
    expect(proposto).not.toContain('p51-');
    expect(proposto).not.toContain('Aprovar e agendar');
    expect(proposto).not.toContain('As peças, semana a semana');
    const pecas = { tipo: 'ok' as const, r: respostaDasPecas('aprovado', [semana13({}, [parada(1, HOJE13, '18:00', 'reels', ['regras_mudaram']), ...PECAS13.slice(1)])]) };
    const aprovado = calendario(dDoPlano('aprovado'), { pecas });
    expect(calendario(dDoPlano('aprovado'), { pecas, ...inertes })).toBe(aprovado);
    expect(aprovado).not.toContain('p51-');
    expect(aprovado).not.toContain('parou antes de publicar');
    expect(aprovado).toContain('O Social media prepara as peças de cada semana, e o lote chega 5 dias antes dela');
    // O cartão dos lotes, sozinho, também.
    const lotes = (unica?: boolean) => sem(renderToStaticMarkup(createElement(LotesDoPlano, { plano: plano(), carga: pecas, podeAprovar: true, agora: AGORA13, aoTentar: nada, ...(unica === undefined ? {} : { aprovacaoUnica: unica }) })));
    expect(lotes(false)).toBe(lotes());
  });

  const paginaDasPecas = (situacaoDoPlano: string, pieces: ContentPlanPiece[]) =>
    sem(
      renderToStaticMarkup(
        createElement(PecasDaSemana, {
          plano: plano(),
          situacaoDoPlano,
          itens: new Map(ITENS13.map((i) => [i.id, i])),
          semana: semana13({}, pieces),
          numero: 1,
          posts: { tipo: 'ok', mapa: new Map() },
          fotos: new Map(),
          agora: AGORA13,
          podeAprovar: true,
          podeOperar: true,
          temApp: true,
          temChave: false,
          desmarcadas: new Set<string>(),
          ocupado: null,
          confirmandoTirar: null,
          confirmandoOutro: null,
          errosDasPecas: {},
          campoCodigo: createRef<HTMLInputElement>(),
          aoMarcar: nada,
          aoMarcarTodas: nada,
          aoAprovar: async () => ({ ok: true as const }),
          aoPerguntarTirar: nada,
          aoTirar: nada,
          aoDesistirTirar: nada,
          aoPerguntarOutro: nada,
          aoOutro: nada,
          aoDesistirOutro: nada,
          aoMarcarFoto: nada,
          aoTentarPosts: nada,
          aoFalharImagem: nada,
        }),
      ),
    );

  it('as peças da semana no proposto com a função: o caminho para "Aprovar e agendar", sem Aprovações e sem o lote', () => {
    const html = paginaDasPecas('proposto', PECAS13);
    expect(html).toContain('O calendário espera a aprovação');
    expect(html).toContain('As peças são aprovadas de uma vez em &quot;Aprovar e agendar&quot;, no calendário de conteúdo');
    expect(html).toContain(`href="/agenda/plano?plano=${PLANO}#p51-aprovar"`);
    expect(html).toContain('as prontas entram em &quot;Aprovar e agendar&quot;, no calendário de conteúdo.');
    expect(html).toContain('O Social media está fazendo as peças junto com o calendário proposto. Esta página lê de novo sozinha.');
    expect(html).not.toContain('a partir do calendário aprovado');
    expect(fraseDaSemanaProposta(semana13({ status: 'pronta', arrived_at: local(2026, 11, 30, 9) }, PECAS13.slice(0, 2)))).toBe('Feitas pelo Social media junto com o calendário proposto. Nada sai antes da aprovação.');
    expect(html).not.toContain('/aprovacoes?pedido=');
    expect(html).not.toContain('p47-lote-aprovar');
    expect(html).not.toContain('O calendário não está aprovado');
    // Sem peças no proposto (sem a função), a faixa de antes.
    expect(paginaDasPecas('proposto', [])).toContain('O calendário não está aprovado');
  });

  it('a peça parada na página das peças e na gaveta do item: o aviso e os quatro itens da conferência', () => {
    const parou = parada(1, HOJE13, '18:00', 'reels', ['midia_fora_de_fotos']);
    const html = paginaDasPecas('aprovado', [parou, ...PECAS13.slice(1)]);
    expect(html).toContain(`class="p47-peca p51-parado" id="p47-peca-${id(101)}"`);
    expect(html).toContain('Parado na conferência');
    expect(html).toContain('Parou na conferência de antes de publicar: a foto ou o vídeo do post saiu de Fotos.');
    expect(html).toContain('<h3 id="p51-conf-' + id(101) + '">A conferência de antes de publicar · ');
    expect(html).toContain('<li class="ok">');
    expect(html).toContain('A mídia continua em Fotos<span class="sr-only">: não passou</span>');
    expect(html).toContain('O produto está à venda (R7)<span class="sr-only">: passou</span>');
    expect(html).not.toContain('role="alert"><svg');
    expect(alvosQueFaltam(html)).toEqual([]);

    const gaveta = (p: ContentPlanPiece | null) =>
      sem(
        renderToStaticMarkup(
          createElement(GavetaDoItem, {
            item: { ...ITENS13[0]!, status: 'aprovado', product_code: '108' },
            plano: plano({ status: 'aprovado' }),
            hoje: HOJE13,
            nomesDosProdutos: new Map([['108', 'TRIO 08']]),
            podeMexer: false,
            podeAprovar: true,
            aoFechar: nada,
            aoTrocar: nada,
            aoTirar: nada,
            aoVoltar: nada,
            peca: p,
            agora: AGORA13,
          }),
        ),
      );
    const comParada = gaveta(parada(1, HOJE13, '18:00', 'reels', ['produto_fora_de_venda', 'conta_desconectada']));
    expect(comParada).toContain(`role="alert"`);
    expect(comParada).toContain(`o produto ${PRODUTO} está pausado ou saiu do cardápio no Regem (R7) e a conta de um canal do post não está conectada à marca.`);
    expect(comParada).toContain('A versão das regras é a mesma da aprovação<span class="sr-only">: passou</span>');
    expect(comParada).toContain('A conta continua conectada<span class="sr-only">: não passou</span><small>A conta de um canal do post não está conectada à marca.</small>');
    expect(alvosQueFaltam(comParada)).toEqual([]);
    expect(gaveta(PECAS13[0]!)).not.toContain('A conferência de antes de publicar');
    expect(gaveta(null)).not.toContain('A conferência de antes de publicar');
  });
});

// A decisão de cada item (P51; PC14, parte 2; só com a função `criacao_ia`, menos o motivo da recusa): o selo, aceitar e
// desfazer, "Aceitar todos", recusar com o motivo, "Editar" e o "Aprovar e agendar" que leva só os aceitos e os editados.

const MOTIVO = { reason: 'imagem_nao_ficou_boa', note: 'Saiu escura.' };
const TEXTO_DA_PECA = 'Bateu a fome?\n\n#smash #burger';

describe('a decisão de cada item: o que a tela escreve e manda (PC14, parte 2)', () => {
  it('o selo da decisão e o motivo da recusa, como a pessoa lê', () => {
    const base = ITENS13[0]!;
    expect(seloDaDecisao(base)).toEqual({ rotulo: 'Sem decisão', classe: 'st--aguardando' });
    expect(seloDaDecisao({ ...base, decision: 'aceito' })).toEqual({ rotulo: 'Aceito', classe: 'st--concluido' });
    expect(seloDaDecisao({ ...base, decision: 'editado' })).toEqual({ rotulo: 'Editado por você', classe: 'st--info' });
    expect(seloDaDecisao({ ...base, status: 'tirado', decision: null })).toEqual({ rotulo: 'Recusado', classe: 'st--espera' });
    expect(motivoDaRecusa({ status: 'tirado', removal: MOTIVO })).toBe('A imagem não ficou boa: “Saiu escura.”');
    expect(motivoDaRecusa({ status: 'tirado', removal: { reason: 'nao_combina_com_a_marca', note: null } })).toBe('Não combina com a marca');
    expect(motivoDaRecusa({ status: 'tirado', removal: { reason: null, note: ' Saiu escura. ' } })).toBe('“Saiu escura.”');
    // O código fora da lista não vira texto cru; o item de volta ao calendário não mostra motivo.
    expect(motivoDaRecusa({ status: 'tirado', removal: { reason: 'codigo_novo', note: null } })).toBeNull();
    expect(motivoDaRecusa({ status: 'proposto', removal: MOTIVO })).toBeNull();
    expect(motivoDaRecusa({ status: 'tirado', removal: null })).toBeNull();
    expect(Object.keys(NOME_DO_MOTIVO)).toHaveLength(5);
  });

  it('quem pode ser aceito e quem desfaz, com a régua do servidor; o "Aceitar todos" e o aviso dele', () => {
    const livre = ITENS13[0]!;
    const aceito = { ...livre, decision: 'aceito' };
    expect(podeAceitar(livre, PECAS13[0]!)).toBe(true);
    expect(podeAceitar(livre, PECAS13[2]!)).toBe(false); // esperando o material
    expect(podeAceitar(livre, PECAS13[4]!)).toBe(false); // a peça sendo feita
    expect(podeAceitar(livre, PECAS13[6]!)).toBe(false); // já agendada
    expect(podeAceitar(livre, null)).toBe(false);
    expect(podeAceitar(aceito, PECAS13[0]!)).toBe(false);
    expect(podeAceitar({ ...livre, status: 'tirado' }, PECAS13[0]!)).toBe(false);
    expect(podeDesfazerAceite(aceito, PECAS13[0]!)).toBe(true);
    expect(podeDesfazerAceite(aceito, PECAS13[6]!)).toBe(false); // agendado: 409 item-agendado
    expect(podeDesfazerAceite({ ...livre, decision: 'editado' }, PECAS13[0]!)).toBe(false); // 409 edicao-nao-desfaz
    expect(aceitaveis(ITENS13, pecasPorItem([semana13()]))).toEqual([id(101), id(102)]);
    expect(aceitaveis(ITENS13, null)).toEqual([]);
    expect(avisoDoAceitarTodos(2)).toEqual({ titulo: '2 itens aceitos.', texto: 'Os que esperam material ou alteração ficam de fora.' });
    expect(avisoDoAceitarTodos(1).titulo).toBe('1 item aceito.');
  });

  it('o "Aprovar e agendar" leva só os aceitos e os editados; o sem decisão e o recusado ficam de fora, contados', () => {
    const itens = ITENS13.map((i, n) => (n === 1 ? { ...i, decision: 'aceito' } : n === 2 ? { ...i, status: 'tirado', removal: MOTIVO } : i));
    const decididos = itensDecididos(itens);
    expect([...decididos]).toEqual([id(102)]);
    expect(pecasParaAgendar([semana13()], decididos).map((p) => p.item_id)).toEqual([id(102)]);
    // Sem a decisão (a função desligada), como antes.
    expect(pecasParaAgendar([semana13()]).map((p) => p.item_id)).toEqual([id(101), id(102)]);
    expect(contaDaDecisao(pecasParaAgendar([semana13()]), itens)).toEqual({ aceitos: 1, editados: 0, semDecisao: 1, recusados: 1 });
    expect(linhaDoQueLeva({ aceitos: 3, editados: 1 })).toBe('Leva 3 aceitos e 1 editado por você, com a peça pronta.');
    expect(linhaDoQueLeva({ aceitos: 1, editados: 0 })).toBe('Leva 1 aceito, com a peça pronta.');
    expect(linhaDoQueLeva({ aceitos: 0, editados: 2 })).toBe('Leva 2 editados por você, com a peça pronta.');
    expect(foraPelaDecisao({ semDecisao: 2, recusados: 1 })).toEqual(['2 sem decisão', '1 recusado, que não sai']);
    expect(foraPelaDecisao({ semDecisao: 0, recusados: 2 })).toEqual(['2 recusados, que não saem']);
    expect(foraPelaDecisao({ semDecisao: 0, recusados: 0 })).toEqual([]);
  });

  it('"Editar" manda só o que mudou, com o content_hash; nada mudou, nada vai', () => {
    const H = 'b'.repeat(64);
    expect(separarHashtags(TEXTO_DA_PECA)).toEqual({ base: 'Bateu a fome?', hashtags: '#smash #burger' });
    const base = camposDoItem(ITENS13[0]!, TEXTO_DA_PECA);
    expect(base).toEqual({ day: '2026-12-01', time: '18:00', format: 'reels', photoId: id(900), texto: 'Bateu a fome?', hashtags: '#smash #burger', capa: 'video', quadroSeg: '', capaFotoId: null });
    expect(corpoDaEdicao(base, base, H)).toBeNull();
    expect(corpoDaEdicao(base, { ...base, texto: ' Bateu a fome? ' }, H)).toBeNull();
    expect(corpoDaEdicao(base, { ...base, day: '2026-12-02', time: '19:30' }, H)).toEqual({ content_hash: H, day: '2026-12-02', time: '19:30' });
    expect(corpoDaEdicao(base, { ...base, format: 'carrossel', photoId: id(905) }, H)).toEqual({ content_hash: H, format: 'carrossel', photo_id: id(905) });
    // Só o texto: vai inteiro, com as hashtags de agora; só as hashtags: a lista; os dois: os dois.
    expect(corpoDaEdicao(base, { ...base, texto: 'Hoje tem smash.' }, H)).toEqual({ content_hash: H, text: 'Hoje tem smash.\n\n#smash #burger' });
    expect(corpoDaEdicao(base, { ...base, hashtags: '#smash' }, H)).toEqual({ content_hash: H, hashtags: ['#smash'] });
    expect(corpoDaEdicao(base, { ...base, texto: 'Hoje tem smash.', hashtags: '#smash' }, H)).toEqual({ content_hash: H, text: 'Hoje tem smash.', hashtags: ['#smash'] });
    // A capa do Reels: o quadro em milissegundos, a foto de Fotos, ou de volta à do vídeo (as duas nulas).
    expect(corpoDaEdicao(base, { ...base, capa: 'quadro', quadroSeg: '2,5' }, H)).toEqual({ content_hash: H, cover_offset_ms: 2500 });
    expect(corpoDaEdicao(base, { ...base, capa: 'foto', capaFotoId: id(906) }, H)).toEqual({ content_hash: H, cover_photo_id: id(906) });
    const comCapa = camposDoItem({ ...ITENS13[0]!, cover_photo_id: id(906) }, null);
    expect(comCapa.capa).toBe('foto');
    expect(corpoDaEdicao(comCapa, { ...comCapa, capa: 'video' }, H)).toEqual({ content_hash: H, cover_photo_id: null, cover_offset_ms: null });
    expect(camposDoItem({ ...ITENS13[0]!, cover_offset_ms: 1500 }, null)).toMatchObject({ capa: 'quadro', quadroSeg: '1.5' });
    // Fora do Reels, a capa não vai.
    const foto = camposDoItem(ITENS13[2]!, null);
    expect(corpoDaEdicao(foto, { ...foto, capa: 'quadro', quadroSeg: '3' }, H)).toBeNull();
  });

  it('o que a tela barra antes de mandar: a hashtag, as 5, as 2.200 letras e a capa', () => {
    const base = camposDoItem(ITENS13[0]!, TEXTO_DA_PECA);
    expect(errosLocais(base)).toEqual({});
    expect(errosLocais({ ...base, hashtags: 'smash' })).toEqual({ hashtags: 'Cada hashtag começa com # e não tem espaço.' });
    expect(errosLocais({ ...base, hashtags: '#a #b #c #d #e #f' })).toEqual({ hashtags: 'Até 5 hashtags (R2).' });
    expect(errosLocais({ ...base, texto: 'x'.repeat(2200) })).toEqual({ text: 'O texto vai até 2.200 letras.' });
    expect(errosLocais({ ...base, texto: 'x'.repeat(2184) })).toEqual({});
    expect(errosLocais({ ...base, capa: 'quadro', quadroSeg: '' })).toEqual({ cover_offset_ms: 'Diga o segundo do vídeo, de 0 a 900.' });
    expect(errosLocais({ ...base, capa: 'foto' })).toEqual({ cover_photo_id: 'Escolha a foto da capa.' });
    expect(errosLocais({ ...base, day: '', time: '' })).toEqual({ day: 'Escolha o dia.', time: 'Escolha a hora.' });
  });

  it('o aviso da edição salva e as recusas, campo a campo; a recusa com o motivo', () => {
    expect(avisoDaEdicao({ changed: false, piece: null, unscheduled: false })).toBe('Nada mudou: o item já estava assim.');
    expect(avisoDaEdicao({ changed: true, piece: 'com_o_seu_texto', unscheduled: true })).toBe(
      'Salvo e conferido de novo: R1 a R8 e a conferência do texto. O item ficou como editado por você. A peça é montada de novo com o seu texto, sem a IA. O item saiu da agenda e volta para "Aprovar e agendar".',
    );
    expect(avisoDaEdicao({ changed: true, piece: 'refeita', unscheduled: false })).toBe('Salvo e conferido de novo: R1 a R8 e a conferência do texto. O item ficou como editado por você. A peça é feita de novo pelo Social media.');
    const numero = 'O texto traz "R$ 9,90", um preço que não está no item nem em Minha marca. O preço vem do cardápio, em Minha marca (Produtos e Ofertas): escreva o valor de lá ou tire o número.';
    const barrada = erroDaEdicao(
      problema(422, 'edicao-barrada', 'A reconferência barrou 3 pontos; nada foi salvo.', {
        errors: [
          { path: 'text', message: numero },
          { path: 'time', message: 'Fora da janela de 8h a 22h (R1).' },
          { path: 'item', message: 'O plano já tem 3 posts neste dia (R2).' },
        ],
      }),
    );
    expect(barrada).toEqual({ topo: 'A reconferência barrou 3 pontos; nada foi salvo. O plano já tem 3 posts neste dia (R2).', campos: { text: numero, time: 'Fora da janela de 8h a 22h (R1).' }, reler: false });
    const mudou = erroDaEdicao(problema(409, 'plano-mudou', 'O calendário mudou.'));
    expect(mudou.reler).toBe(true);
    expect(mudou.topo).toContain('O que você escreveu continua aqui');
    expect(erroDaEdicao(problema(409, 'post-saindo', 'O post já foi.'))).toEqual({ topo: 'O post deste item já está saindo ou já saiu: a edição não muda mais nada. Nada foi salvo.', campos: {}, reler: true });
    expect(erroDaEdicao(problema(500, 'erro-interno', 'Algo falhou.', { trace_id: 'abc' })).topo).toBe('Algo falhou. Código de rastreio: abc');
    expect(corpoDaRecusa('', '   ')).toBeUndefined();
    expect(corpoDaRecusa('imagem_nao_ficou_boa', ' Saiu escura. ')).toEqual({ reason: 'imagem_nao_ficou_boa', note: 'Saiu escura.' });
    expect(corpoDaRecusa('codigo_novo', 'Outra coisa')).toEqual({ note: 'Outra coisa' });
    expect(corpoDaRecusa('', 'a'.repeat(400))!.note).toHaveLength(300);
  });
});

describe('as telas da decisão de cada item (PC14, parte 2)', () => {
  const dDoPlano = (status: string, itens = ITENS13, creation_ai?: boolean): ContentPlanDetailResponse => ({
    plan: plano({ status, approved_at: status === 'aprovado' ? local(2026, 11, 30, 11) : null }),
    items: status === 'aprovado' ? itens.map((i) => ({ ...i, status: i.status === 'tirado' ? 'tirado' : 'aprovado' })) : itens,
    content_hash: 'a'.repeat(64),
    ...(creation_ai === undefined ? {} : { creation_ai }),
  });
  const calendario = (d: ContentPlanDetailResponse, extra: Partial<Parameters<typeof CalendarioConteudo>[0]> = {}) =>
    sem(
      renderToStaticMarkup(
        createElement(ModoProvider, {
          inicial: 'pro',
          children: createElement(CalendarioConteudo, {
            d,
            hoje: HOJE13,
            agora: AGORA13,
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
        }),
      ),
    );
  const comUnica = (status: string) => ({
    pecas: { tipo: 'ok' as const, r: respostaDasPecas(status, [semana13()]) },
    aprovacaoUnica: true,
    temApp: true,
    temChave: false,
    campoCodigo: createRef<HTMLInputElement>(),
    aoAgendar: async () => ({ ok: true as const }),
  });
  const acoes = { aoAceitar: nada, aoDesfazerAceite: nada, aoAceitarTodos: nada };
  const ITENS = ITENS13.map((i, n) => (n === 1 ? { ...i, decision: 'aceito' } : n === 2 ? { ...i, status: 'tirado', removal: MOTIVO } : i));

  it('com a função: o selo em cada item, "Aceitar" só no pronto sem decisão, "Desfazer o aceite", "Recusar" e "Aceitar todos (N)"', () => {
    const html = calendario(dDoPlano('proposto', ITENS, true), { ...comUnica('proposto'), ...acoes });
    expect(html).toContain(`<span class="st st--aguardando" data-p51-decisao="${id(101)}"><span class="dot"></span>Sem decisão</span>`);
    expect(html).toContain(`<span class="st st--concluido" data-p51-decisao="${id(102)}"><span class="dot"></span>Aceito</span>`);
    expect(html).toContain(`data-p51-aceitar="${id(101)}"`);
    expect(html).not.toContain(`data-p51-aceitar="${id(102)}"`);
    expect(html).not.toContain(`data-p51-aceitar="${id(104)}"`); // a peça sendo feita
    expect(html).not.toContain(`data-p51-aceitar="${id(107)}"`); // já agendada
    expect(html).toContain(`data-p51-desfazer-aceite="${id(102)}"`);
    expect(html).toContain('Aceitar<span class="sr-only"> o item de 18:00</span>');
    expect(html).toMatch(new RegExp(`data-p47-tirar="${id(101)}" aria-haspopup="dialog"[^>]*>.*?Recusar<span class="sr-only"> o item de 18:00</span>`));
    expect(html).toContain('Ver e decidir<span class="sr-only"> o item de 18:00</span>');
    expect(html).toContain('data-p51-aceitar-todos');
    expect(html).toContain('Aceitar todos (1)</button>');
    // O recusado: o selo, o motivo e "Desfazer a recusa".
    expect(html).toContain(`<span class="st st--espera" data-p51-decisao="${id(103)}"><span class="dot"></span>Recusado</span>`);
    expect(html).toContain(`data-p51-motivo="${id(103)}"`);
    expect(html).toContain('<b>Motivo da recusa:</b> A imagem não ficou boa: “Saiu escura.”');
    expect(html).toContain('Desfazer a recusa<span class="sr-only"> o item de 19:00</span>');
    // "Aprovar e agendar" leva só o aceito; o sem decisão e o recusado ficam de fora, contados.
    expect(html).toContain('Aprovar e agendar 1 item</h3>');
    expect(html).toContain('Leva 1 aceito, com a peça pronta; confira as peças em “As peças, semana a semana”.');
    expect(html).toContain('Ficam de fora e são aprovados depois, sozinhos ou juntos: 1 esperando material · 2 com a peça sendo feita · 1 sem decisão · 1 recusado, que não sai.');
    expect(alvosQueFaltam(html)).toEqual([]);
    expect(html).not.toMatch(/undefined|NaN|\[object Object\]/);
  });

  it('nada aceito: o bloco diz para aceitar ou editar; a faixa do "Aceitar todos" traz o "Desfazer"', () => {
    const nenhum = calendario(dDoPlano('proposto', ITENS13, true), { ...comUnica('proposto'), ...acoes });
    expect(nenhum).toContain('Nada pronto para agendar agora</h3>');
    expect(nenhum).toContain('Esperam: 1 esperando material · 2 com a peça sendo feita · 2 sem decisão. Aceite ou edite os itens com a peça pronta: só eles entram aqui.');
    expect(nenhum).toContain('Aceitar todos (2)');
    const faixa = calendario(dDoPlano('proposto', ITENS, true), { ...comUnica('proposto'), ...acoes, desfazerAceites: { ...avisoDoAceitarTodos(2), aoDesfazer: nada } });
    expect(faixa).toContain('2 itens aceitos.');
    expect(faixa).toContain('Os que esperam material ou alteração ficam de fora.');
    expect(faixa).toMatch(/data-p51-desfazer-todos[^>]*>.*?Desfazer<\/button>/);
    // A ação que está indo: o botão espera a resposta, e os outros não mandam nada no meio.
    const indo = calendario(dDoPlano('proposto', ITENS, true), { ...comUnica('proposto'), ...acoes, ocupado: `aceitar:${id(101)}` });
    expect(indo).toMatch(new RegExp(`data-p51-aceitar="${id(101)}" disabled="" aria-busy="true">.*?Aceitando…`));
    expect(indo).toMatch(/data-p51-aceitar-todos="true" disabled=""/);
  });

  it('no calendário aprovado, aceitar ainda vale; trocar e recusar, não (o servidor só tira no proposto)', () => {
    const html = calendario(dDoPlano('aprovado', ITENS13, true), { ...comUnica('aprovado'), ...acoes });
    expect(html).toContain(`data-p51-aceitar="${id(101)}"`);
    expect(html).not.toContain('data-p47-tirar=');
    expect(html).not.toContain('data-p47-trocar=');
    // Quem só vê o plano não decide.
    const soVe = calendario(dDoPlano('proposto', ITENS13, true), { ...comUnica('proposto'), ...acoes, podeOperar: false });
    expect(soVe).toContain('data-p51-decisao=');
    expect(soVe).not.toContain('data-p51-aceitar');
  });

  it('sem a função, o calendário fica igual, mesmo com as props e as decisões gravadas; só o motivo da recusa é novo', () => {
    const base = calendario(dDoPlano('proposto'), comUnica('proposto'));
    const comDecisoes = ITENS13.map((i, n) => (n === 0 ? { ...i, decision: 'aceito' } : n === 1 ? { ...i, decision: 'editado', text_by_person: true } : i));
    const inertes = { ...acoes, desfazerAceites: { ...avisoDoAceitarTodos(2), aoDesfazer: nada } };
    expect(calendario(dDoPlano('proposto', comDecisoes), { ...comUnica('proposto'), ...inertes })).toBe(base);
    expect(calendario(dDoPlano('proposto', comDecisoes, false), { ...comUnica('proposto'), ...inertes })).toBe(base);
    for (const marca of ['data-p51-decisao', 'data-p51-aceitar', 'Aceitar todos', 'Ver e decidir', 'Desfazer a recusa', 'sem decisão']) expect(base).not.toContain(marca);
    expect(base).toContain('Aprovar e agendar 2 itens</h3>');
    // O motivo guardado aparece no item tirado mesmo sem a função, com "Voltar ao calendário" de sempre.
    const tirado = calendario(dDoPlano('proposto', ITENS13.map((i, n) => (n === 2 ? { ...i, status: 'tirado', removal: MOTIVO } : i))));
    expect(tirado).toContain('<span class="st st--espera">Tirado do plano</span>');
    expect(tirado).toContain('<b>Motivo da recusa:</b> A imagem não ficou boa: “Saiu escura.”');
    expect(tirado).toContain('Voltar ao calendário<span class="sr-only"> o item de 19:00</span>');
    expect(tirado).not.toContain('data-p51-decisao');
  });

  const gaveta = (extra: Partial<Parameters<typeof GavetaDoItem>[0]> = {}) =>
    sem(
      renderToStaticMarkup(
        createElement(GavetaDoItem, {
          item: ITENS13[0]!,
          plano: plano(),
          hoje: HOJE13,
          nomesDosProdutos: new Map(),
          podeMexer: true,
          podeAprovar: true,
          aoFechar: nada,
          aoTrocar: nada,
          aoTirar: nada,
          aoVoltar: nada,
          peca: PECAS13[0]!,
          agora: AGORA13,
          ...extra,
        }),
      ),
    );
  const recusar = async () => null;

  it('a gaveta: o selo, "Aceitar", "Editar" por cima e a parte "Recusar e tirar do plano" com os 5 motivos e o contador', () => {
    const decide = { decide: true, podeDecidir: true, podeAceitar: true, aoAceitar: nada, aoDesfazerAceite: nada, aoEditar: nada, aoRecusar: recusar };
    const html = gaveta({ ...decide, recusar: true });
    expect(html).toContain('data-p51-g-decisao="true"><span class="dot"></span>Sem decisão</span>');
    expect(html).toContain('data-p51-g-aceitar');
    expect(html).toMatch(/data-p51-g-editar="true" aria-haspopup="dialog" aria-expanded="false"/);
    expect(html).toMatch(/<h3 id="[^"]+-rec-t" tabindex="-1">Recusar e tirar do plano<\/h3>/);
    expect(html).toContain('O item sai do plano; dá para desfazer até aprovar. O motivo fica guardado no item.');
    expect(html).toContain('>Sem motivo</option>');
    for (const [codigo, nome] of Object.entries(NOME_DO_MOTIVO)) expect(html).toContain(`<option value="${codigo}">${nome}</option>`);
    expect(html).toContain('Conte mais (opcional, até 300 letras)');
    expect(html).toContain('maxLength="300"');
    expect(html).toContain('0 de 300 letras');
    expect(html).toContain('data-p51-confirma-recusa');
    expect(html).toMatch(/data-p47-g-tirar="true" aria-expanded="true" aria-controls="[^"]+-rec"/);
    expect(alvosQueFaltam(html)).toEqual([]);
    // Fechada, a parte da recusa não aparece, e "Recusar" diz que abre.
    const fechada = gaveta(decide);
    expect(fechada).not.toContain('data-p51-recusa');
    expect(fechada).toMatch(/data-p47-g-tirar="true" aria-expanded="false"[^>]*>.*?Recusar<\/button>/);
    // O aceito: "Desfazer o aceite" no lugar do "Aceitar"; o editado não desfaz.
    const aceito = gaveta({ ...decide, item: { ...ITENS13[0]!, decision: 'aceito' }, podeAceitar: false, podeDesfazer: true });
    expect(aceito).toContain('Aceito</span>');
    expect(aceito).toContain('data-p51-g-desfazer-aceite');
    expect(aceito).not.toContain('data-p51-g-aceitar');
    // O recusado: o motivo e "Desfazer a recusa"; sem "Editar".
    const recusado = gaveta({ ...decide, item: { ...ITENS13[0]!, status: 'tirado', removal: MOTIVO }, podeAceitar: false });
    expect(recusado).toContain('data-p51-g-motivo');
    expect(recusado).toContain('A imagem não ficou boa: “Saiu escura.”');
    expect(recusado).toMatch(/data-p47-g-voltar="true">.*?Desfazer a recusa<\/button>/);
    expect(recusado).not.toContain('data-p51-g-editar');
  });

  it('a gaveta sem a função: igual a antes; com a recusa ligada, "Tirar" abre o motivo (a exceção)', () => {
    const antes = gaveta();
    expect(gaveta({ decide: false, ocupado: null })).toBe(antes);
    expect(antes).not.toContain('p51-');
    expect(antes).toMatch(/data-p47-g-tirar="true">.*?Tirar<\/button>/);
    const comMotivo = gaveta({ aoRecusar: recusar });
    expect(comMotivo).toMatch(/data-p47-g-tirar="true" aria-expanded="false"[^>]*>.*?Tirar<\/button>/);
    expect(comMotivo).not.toContain('data-p51-g-decisao');
    expect(gaveta({ aoRecusar: recusar, recusar: true })).toContain('Recusar e tirar do plano');
  });

  const editar = (i: ContentPlanItem, p: ContentPlanPiece | null) =>
    sem(
      renderToStaticMarkup(
        createElement(DialogoEditar, { item: i, peca: p, plano: plano(), hash: 'a'.repeat(64), podeVerFotos: true, hoje: HOJE13, aoFechar: nada, aoSalvar: async () => ({ ok: true as const }) }),
      ),
    );

  it('o diálogo "Editar": os campos do P51, cada rótulo ligado, o contador de 2.200 e a capa só no Reels', () => {
    const html = editar(ITENS13[0]!, null);
    expect(html).toContain('class="dialogo dialogo--largo p51-editar"');
    expect(html).toContain('Editar · Reels de ter 01/12</h2>');
    expect(html).toMatch(/type="date" id="[^"]+-dia" min="2026-12-01" max="2026-12-27" value="2026-12-01"/);
    expect(html).toMatch(/type="time" id="([^"]+)-hora" aria-describedby="\1-hora-d" value="18:00"/);
    expect(html).toContain('Horário da loja, entre 8h e 22h (R1).');
    expect(html).toContain('<option value="reels" selected="">Reels</option>');
    expect(html).toContain('Escolher outra de Fotos');
    expect(html).toContain('0 de 2.200 letras. A peça ainda não foi feita: sem texto aqui, o Social media escreve.');
    expect(html).toContain('0 de até 5, separadas por espaço (R2).');
    expect(html).toContain('<legend>Capa do Reels</legend>');
    expect(html).toMatch(/type="radio" id="[^"]+-capa-video" name="[^"]+" checked=""/);
    expect(html).toContain('Salvar e conferir');
    // Fora da edição (P51, as diferenças): o objetivo, o link, o corte e a chamada na arte.
    for (const fora of ['Objetivo', 'Link', 'Chamada', 'Corte']) expect(html).not.toContain(`>${fora}`);
    expect(html).not.toContain('aria-invalid');
    expect(alvosQueFaltam(html)).toEqual([]);
    expect(editar(ITENS13[2]!, null)).not.toContain('Capa do Reels');
    expect(editar(ITENS13[0]!, PECAS13[0]!)).toContain('Abrindo o texto da peça…');
    const story = editar(ITENS13[3]!, null);
    expect(story).toContain('O Story não leva legenda. No Story de foto, o texto curto na imagem é escrito pelo Social media.');
    expect(story).toMatch(/<textarea class="input" id="[^"]+-texto" rows="6" disabled=""/);
  });
});
