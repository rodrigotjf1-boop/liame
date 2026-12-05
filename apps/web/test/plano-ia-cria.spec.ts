import type { ContentPlan, ContentPlanDetailResponse, ContentPlanMaterialCheck, ContentPlanMaterialFormat } from '@liame/contracts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CalendarioConteudo } from '@/components/plano-conteudo/calendario-conteudo';
import { type CargaDaConferencia, ConferenciaDoMaterial } from '@/components/plano-conteudo/conferencia-do-material';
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
