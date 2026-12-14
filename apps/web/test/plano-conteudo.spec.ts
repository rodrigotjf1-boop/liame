import { CONTENT_PLAN_GOAL_METRICS, CONTENT_PLAN_GOAL_NO_PROPOSAL } from '@liame/contracts';
import type { ContentPlan, ContentPlanAlternative, ContentPlanDetailResponse, ContentPlanGoalProgress, ContentPlanGoalProposalResponse, ContentPlanItem, ContentPlansResponse } from '@liame/contracts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CalendarioConteudo } from '@/components/plano-conteudo/calendario-conteudo';
import { CartaoDoPlanoVista } from '@/components/plano-conteudo/cartao-do-plano';
import { DialogoPlanejar, dicaDoDestaque } from '@/components/plano-conteudo/dialogo-planejar';
import { GavetaDoItem } from '@/components/plano-conteudo/gaveta-do-item';
import { GavetaTrocar } from '@/components/plano-conteudo/gaveta-trocar';
import {
  alvoDaMeta,
  type CargaDaMeta,
  conferirMeta,
  dicaDaMeta,
  linhaDaMeta,
  METRICA_DO_OBJETIVO,
  metaNaLinha,
  numeroDaMeta,
  propostaDoObjetivo,
  UNIDADE_DA_META,
  unidadeDaMeta,
  valorDaProposta,
} from '@/components/plano-conteudo/meta-textos';
import {
  conferirPedido,
  contagemDosFormatos,
  corpoDoPedido,
  custoDeIa,
  dataEmPalavras,
  diasDoPeriodo,
  erroDaAcao,
  erroDoPedido,
  estadoDoCartao,
  fotoAProduzir,
  fraseDoProposto,
  inicioMinimo,
  linhaDoUltimo,
  midiaEmPalavras,
  mixDoPeriodo,
  mixEmPalavras,
  nomeDoModelo,
  ondeSai,
  pedidoInicial,
  periodoEmPalavras,
  produtoEmPalavras,
  resumoDasRegras,
  semanaInicial,
  semanasDoPlano,
  situacaoDoPlano,
  tetoEmPalavras,
  textoDoIntervalo,
  textoDoMix,
} from '@/components/plano-conteudo/textos';
import { temModos, tituloDa } from '@/components/shell/navegacao';
import type { Problema } from '@/lib/api';
import { ModoProvider } from '@/lib/modo';

// O plano de conteúdo na tela (mockups/prototipo-plano-conteudo.html, P47 aprovado em 28/11/2026; plano de conteúdo, PC5,
// parte 4; D-PC-19 a D-PC-23): o cartão na Agenda, a gaveta "Planejar conteúdo" e a página do calendário. O servidor decide;
// aqui, o que a tela escreve com as respostas, o corpo do pedido, cada recusa no campo certo, quem vê cada botão (V128) e
// os estados. As horas saem do relógio local (V113): o arquivo passa também com `TZ=UTC`.

const local = (a: number, m: number, d: number, h = 12, min = 0) => new Date(a, m - 1, d, h, min).toISOString();
const AGORA = new Date(2026, 10, 28, 10, 20);
const HOJE = '2026-11-28';
const MARCA = '0190d2b0-0000-7000-8000-000000000050';
const PLANO = '0190d2b0-0000-7000-8000-000000000070';
const NBSP = String.fromCharCode(160);
const sem = (s: string) => s.replaceAll(NBSP, ' ');

function plano(extra: Partial<ContentPlan> = {}): ContentPlan {
  return {
    id: PLANO,
    brand_id: MARCA,
    unit_id: null,
    status: 'proposto',
    from: '2026-11-30',
    to: '2026-12-27',
    objective: 'engajamento',
    highlight: { kind: 'produto', ref: '108', label: 'TRIO 08' },
    channels: ['instagram', 'pagina'],
    mix: { reels: 8, carrossel: 8, foto: 4, story: 20 },
    daily_cap: { feed: 1, stories: 3, feed_gap_min: 180 },
    goal: null,
    material_choice: 'montar_e_pedir',
    mix_changes: [],
    summary: 'Carrosséis e Reels para quem não segue, Stories de venda no almoço.',
    swaps_used: 3,
    ai_cost_usd: 0.11,
    error: null,
    requested_by: 'Rodrigo',
    approved_at: null,
    created_at: local(2026, 11, 28, 10, 21),
    ...extra,
  };
}

const OK = (rule: string, note = 'ok') => ({ rule, ok: true, note });
const CHECKS = [OK('R1', 'Hora dentro da janela (8h às 22h)'), OK('R2', 'Dentro do teto, da cota e das hashtags'), OK('R3', '1 de 8 do formato'), OK('R4', 'Foto livre (nada em menos de 21 dias)'), OK('R5', 'Com foto de Fotos'), OK('R6', 'Sem data citada'), OK('R7', 'Sem produto citado')];

function item(id: string, day: string, time: string, format: string, extra: Partial<ContentPlanItem> = {}): ContentPlanItem {
  return {
    id: `0190d2b0-0000-7000-8000-0000000001${id}`,
    position: 0,
    day,
    time,
    format,
    pillar: 'produto',
    metric: 'envios',
    photo_id: '0190d2b0-0000-7000-8000-000000000900',
    photo_to_produce: null,
    template: null,
    idea: `Ideia ${id}`,
    cta: 'Peça pelo link do perfil',
    link_url: null,
    product_code: null,
    date_ref: null,
    why: `Porque ${id}`,
    trial_reel: false,
    collaborators: null,
    status: 'proposto',
    checks: CHECKS,
    alternatives_status: null,
    alternatives: null,
    alternatives_error: null,
    ...extra,
  };
}

const ITENS: ContentPlanItem[] = [
  item('01', '2026-11-30', '18:00', 'carrossel', { product_code: '108', idea: 'Monte o seu TRIO' }),
  item('02', '2026-11-30', '19:30', 'story', { pillar: 'bastidor', metric: 'alcance', cta: null }),
  item('03', '2026-12-02', '18:00', 'foto', { photo_id: null, photo_to_produce: { what: 'Fachada à noite com o letreiro aceso', format: 'foto', due: '2026-12-01' } }),
  item('04', '2026-12-03', '18:00', 'reels', { status: 'trocado', trial_reel: true }),
  item('05', '2026-12-04', '18:30', 'carrossel', { status: 'tirado' }),
  item('06', '2026-12-25', '12:00', 'story', { date_ref: 'liame:2026-12-25:Natal', checks: [...CHECKS.slice(0, 6), { rule: 'R7', ok: true, note: 'O cardápio ainda não é lido: o Liame confere antes de publicar' }] }),
];
const HASH = 'a'.repeat(64);
const detalhe = (p: Partial<ContentPlan> = {}, itens = ITENS): ContentPlanDetailResponse => ({ plan: plano(p), items: itens, content_hash: HASH });
const lista = (planos: ContentPlan[], status = 'disponivel'): ContentPlansResponse => ({ brand_id: MARCA, availability: { status }, plans: planos, generated_at: AGORA.toISOString() });

const comModo = (modo: 'lite' | 'pro', filho: ReturnType<typeof createElement>) => sem(renderToStaticMarkup(createElement(ModoProvider, { inicial: modo, children: filho })));
const nada = () => {};
const calendario = (d: ContentPlanDetailResponse, extra: Partial<Parameters<typeof CalendarioConteudo>[0]> = {}, modo: 'lite' | 'pro' = 'lite') =>
  comModo(
    modo,
    createElement(CalendarioConteudo, {
      d,
      hoje: HOJE,
      agora: AGORA,
      podeOperar: true,
      podeAprovar: true,
      nomesDosProdutos: new Map([['108', 'TRIO 08']]),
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
const cartao = (r: ContentPlansResponse, podeOperar = true, podeAprovar = true) => {
  const estado = estadoDoCartao(r);
  if (estado.tipo === 'desligado') return '';
  return sem(renderToStaticMarkup(createElement(CartaoDoPlanoVista, { estado, podeOperar, podeAprovar, agora: AGORA })));
};
const problema = (status: number, code: string, detail: string, extra: Partial<Problema> = {}): Problema => ({ status, code, title: 'Recusado', detail, ...extra });

describe('as contas do pedido', () => {
  it('o período: os dias contando os dois, o começo de hoje em diante e depois do plano aprovado (D-PC-20)', () => {
    expect(diasDoPeriodo('2026-11-30', '2026-12-27')).toBe(28);
    expect(diasDoPeriodo('2026-11-30', '2026-11-30')).toBe(1);
    expect(diasDoPeriodo('2026-12-01', '2026-11-30')).toBe(0);
    expect(diasDoPeriodo('2026-02-30', '2026-03-02')).toBe(0);
    expect(diasDoPeriodo('', '2026-03-02')).toBe(0);
    expect(inicioMinimo(HOJE, null)).toBe(HOJE);
    expect(inicioMinimo(HOJE, { to: '2026-12-27' })).toBe('2026-12-28');
    // O aprovado que já passou (a rotina ainda não encerrou) não empurra o começo para trás de hoje.
    expect(inicioMinimo(HOJE, { to: '2026-11-20' })).toBe(HOJE);
    expect(periodoEmPalavras({ from: '2026-11-30', to: '2026-12-27' })).toBe('de seg 30/11 a dom 27/12 (28 dias)');
    expect(textoDoIntervalo({ inicio: '2026-11-30', fim: '2026-12-27' })).toBe('28 dias, de seg 30/11 a dom 27/12. Até 31 dias.');
    expect(textoDoIntervalo({ inicio: '2026-11-30', fim: '' })).toBe('Escolha o começo e o fim. De 1 a 31 dias.');
  });

  it('o pedido que a gaveta abre: 4 semanas a partir da próxima segunda, Engajamento, o Instagram e a Página', () => {
    const p = pedidoInicial(HOJE, null);
    expect(p).toMatchObject({ inicio: '2026-11-30', fim: '2026-12-27', objetivo: 'engajamento', destaque: 'nenhum', tetoFeed: 1, tetoStories: 3, canais: { pagina: true, threads: false, google: false } });
    expect(p.mix).toEqual({ reels: 2, carrossel: 2, foto: 1, story: 5 });
    // A meta começa vazia: a proposta do servidor preenche quando chega (D-PC-15).
    expect(p.meta).toBe('');
    // Numa segunda, a próxima segunda é a da semana seguinte; com um plano aprovado, o dia seguinte ao fim dele.
    expect(pedidoInicial('2026-11-30', null).inicio).toBe('2026-12-07');
    expect(pedidoInicial(HOJE, { to: '2026-12-27' }).inicio).toBe('2026-12-28');
  });

  it('"Pedir de novo" começa do pedido que falhou: o mix volta para "por semana" e o período anda para o primeiro dia possível', () => {
    const falhou = plano({ status: 'falhou', from: '2026-11-20', to: '2026-12-03', objective: 'produto', mix: { reels: 4, carrossel: 2, foto: 2, story: 12 }, channels: ['instagram', 'threads'], daily_cap: { feed: 2, stories: 4, feed_gap_min: 180 } });
    const p = pedidoInicial(HOJE, null, falhou);
    expect(p).toMatchObject({ inicio: HOJE, fim: '2026-12-11', objetivo: 'produto', destaque: 'produto', produto: '108', tetoFeed: 2, tetoStories: 4, canais: { pagina: false, threads: true, google: false } });
    expect(p.mix).toEqual({ reels: 2, carrossel: 1, foto: 1, story: 6 });
    const evento = pedidoInicial(HOJE, null, plano({ highlight: { kind: 'evento', ref: '2026-12-19', label: 'Natal na praça (sáb 19/12)' } }));
    expect(evento).toMatchObject({ destaque: 'evento', eventoNome: 'Natal na praça', eventoData: '2026-12-19' });
    // A meta do pedido de antes volta quando é a métrica do mesmo objetivo; a de outra métrica (ou nenhuma) fica vazia.
    expect(pedidoInicial(HOJE, null, plano({ goal: { metric: 'envios_e_salvos_por_mil', target: 3.6, base: null } })).meta).toBe('3.6');
    expect(pedidoInicial(HOJE, null, plano({ objective: 'marca', goal: { metric: 'envios_e_salvos_por_mil', target: 3.6, base: null } })).meta).toBe('');
    expect(p.meta).toBe('');
  });

  it('o mix vai ao servidor pelo período inteiro (a R3 conta o plano todo), arredondado', () => {
    expect(mixDoPeriodo({ reels: 2, carrossel: 2, foto: 1, story: 5 }, 28)).toEqual({ reels: 8, carrossel: 8, foto: 4, story: 20 });
    expect(mixDoPeriodo({ reels: 2, carrossel: 2, foto: 1, story: 5 }, 31)).toEqual({ reels: 9, carrossel: 9, foto: 4, story: 22 });
    expect(mixDoPeriodo({ reels: 7, carrossel: 0, foto: 0, story: 21 }, 31)).toEqual({ reels: 31, carrossel: 0, foto: 0, story: 93 });
    expect(textoDoMix({ mix: { reels: 2, carrossel: 2, foto: 1, story: 5 }, inicio: '2026-11-30', fim: '2026-12-27' })).toEqual({ feed: '5 posts no feed', stories: '5 Stories', periodo: '40 itens' });
    expect(textoDoMix({ mix: { reels: 1, carrossel: 0, foto: 0, story: 1 }, inicio: '', fim: '' })).toEqual({ feed: '1 post no feed', stories: '1 Story', periodo: null });
  });

  it('a conferência antes de pedir: começo, fim, mix dentro do teto, produto, oferta e evento', () => {
    const ok = { ...pedidoInicial(HOJE, null), meta: '3.6' };
    expect(conferirPedido(ok, { hoje: HOJE, vigente: null })).toEqual({});
    // A meta é obrigatória (P47): maior que zero e até 1.000.000 (a regra do servidor); a vírgula vale.
    expect(conferirPedido(pedidoInicial(HOJE, null), { hoje: HOJE, vigente: null })).toEqual({ meta: 'Diga a meta: um número maior que zero.' });
    expect(conferirPedido({ ...ok, meta: '0' }, { hoje: HOJE, vigente: null }).meta).toBe('Diga a meta: um número maior que zero.');
    expect(conferirPedido({ ...ok, meta: '-2' }, { hoje: HOJE, vigente: null }).meta).toBe('Diga a meta: um número maior que zero.');
    expect(conferirPedido({ ...ok, meta: 'abc' }, { hoje: HOJE, vigente: null }).meta).toBe('Diga a meta: um número maior que zero.');
    expect(conferirPedido({ ...ok, meta: '1000001' }, { hoje: HOJE, vigente: null }).meta).toBe('A meta vai até 1.000.000.');
    expect(conferirPedido({ ...ok, meta: '1000000' }, { hoje: HOJE, vigente: null })).toEqual({});
    expect(conferirPedido({ ...ok, meta: '3,6' }, { hoje: HOJE, vigente: null })).toEqual({});
    expect(conferirPedido({ ...ok, inicio: '2026-11-27' }, { hoje: HOJE, vigente: null }).inicio).toBe('O plano começa hoje ou depois.');
    expect(conferirPedido({ ...ok, inicio: HOJE, fim: '2026-12-27' }, { hoje: HOJE, vigente: { to: '2026-12-10' } }).inicio).toBe('Já há um plano até 10/12: o próximo começa em sex 11/12 ou depois.');
    expect(conferirPedido({ ...ok, fim: '2026-11-29' }, { hoje: HOJE, vigente: null }).fim).toBe('O último dia vem depois do primeiro.');
    expect(conferirPedido({ ...ok, fim: '2026-12-31' }, { hoje: HOJE, vigente: null }).fim).toBe('No máximo 31 dias: termine até qua 30/12.');
    expect(conferirPedido({ ...ok, fim: '' }, { hoje: HOJE, vigente: null }).fim).toBe('Escolha o último dia do plano.');
    expect(conferirPedido({ ...ok, mix: { reels: 0, carrossel: 0, foto: 0, story: 0 } }, { hoje: HOJE, vigente: null }).mix).toBe('Escolha pelo menos um formato.');
    expect(conferirPedido({ ...ok, mix: { reels: 4, carrossel: 3, foto: 1, story: 0 } }, { hoje: HOJE, vigente: null }).mix).toBe('São 8 posts no feed por semana, e o teto é 1 por dia (7 por semana). Tire algum ou suba o teto.');
    expect(conferirPedido({ ...ok, tetoStories: 0 }, { hoje: HOJE, vigente: null }).mix).toBe('O teto de Stories está em 0 por dia. Tire os Stories ou suba o teto.');
    expect(conferirPedido({ ...ok, fim: ok.inicio, mix: { reels: 1, carrossel: 0, foto: 0, story: 0 } }, { hoje: HOJE, vigente: null }).mix).toBe('Em 1 dia, o mix por semana não dá nenhum item. Suba algum formato ou aumente o período.');
    expect(conferirPedido({ ...ok, destaque: 'produto' }, { hoje: HOJE, vigente: null }).produto).toBe('Escolha o produto do cardápio.');
    expect(conferirPedido({ ...ok, objetivo: 'produto', destaque: 'produto' }, { hoje: HOJE, vigente: null }).produto).toBe('Escolha o produto a divulgar.');
    expect(conferirPedido({ ...ok, destaque: 'oferta' }, { hoje: HOJE, vigente: null }).oferta).toBe('Escolha a oferta.');
    expect(conferirPedido({ ...ok, destaque: 'evento', eventoNome: '  ' }, { hoje: HOJE, vigente: null }).evento).toBe('Diga o nome do evento.');
    expect(conferirPedido({ ...ok, destaque: 'evento', eventoNome: 'Natal', eventoData: '2027-01-05' }, { hoje: HOJE, vigente: null }).evento).toBe('O dia do evento cai dentro do período do plano.');
  });

  it('o corpo do pedido: o Instagram sempre, o destaque de cada tipo, o mix do período e o teto com 3 horas entre posts', () => {
    const c = { ...pedidoInicial(HOJE, null), destaque: 'produto' as const, produto: '108', canais: { pagina: true, threads: false, google: true }, meta: '3.6' };
    expect(corpoDoPedido(c, MARCA, [{ code: '108', name: 'TRIO 08' }])).toEqual({
      brand_id: MARCA,
      from: '2026-11-30',
      to: '2026-12-27',
      objective: 'engajamento',
      highlight: { kind: 'produto', ref: '108', label: 'TRIO 08' },
      channels: ['instagram', 'pagina', 'google'],
      mix: { reels: 8, carrossel: 8, foto: 4, story: 20 },
      daily_cap: { feed: 1, stories: 3, feed_gap_min: 180 },
      goal: { metric: 'envios_e_salvos_por_mil', target: 3.6 },
    });
    // A meta vai na métrica do objetivo (a mesma do servidor; outra, 422), com a vírgula lida como ponto; sem alvo, não vai.
    expect(corpoDoPedido({ ...c, objetivo: 'marca', meta: '1150' }, MARCA).goal).toEqual({ metric: 'alcance_medio_por_post', target: 1150 });
    expect(corpoDoPedido({ ...c, objetivo: 'seguidores', meta: '46' }, MARCA).goal).toEqual({ metric: 'seguidores_por_semana', target: 46 });
    expect(corpoDoPedido({ ...c, objetivo: 'produto', meta: '30' }, MARCA).goal).toEqual({ metric: 'pedidos_pelo_link', target: 30 });
    expect(corpoDoPedido({ ...c, objetivo: 'sugerir', meta: '3,6' }, MARCA).goal).toEqual({ metric: 'envios_e_salvos_por_mil', target: 3.6 });
    expect(corpoDoPedido({ ...c, meta: '' }, MARCA)).not.toHaveProperty('goal');
    expect(corpoDoPedido({ ...c, destaque: 'oferta', oferta: ' TRIO10: 10% no TRIO 08 ' }, MARCA).highlight).toEqual({ kind: 'oferta', ref: 'TRIO10: 10% no TRIO 08', label: 'TRIO10: 10% no TRIO 08' });
    expect(corpoDoPedido({ ...c, destaque: 'evento', eventoNome: 'Natal na loja', eventoData: '2026-12-24' }, MARCA).highlight).toEqual({ kind: 'evento', ref: '2026-12-24', label: 'Natal na loja (qui 24/12)' });
    expect(corpoDoPedido({ ...c, destaque: 'evento', eventoNome: 'Natal na loja', eventoData: '' }, MARCA).highlight).toEqual({ kind: 'evento', ref: 'Natal na loja', label: 'Natal na loja' });
    expect(corpoDoPedido({ ...c, destaque: 'nenhum', canais: { pagina: false, threads: false, google: false } }, MARCA)).toMatchObject({ highlight: null, channels: ['instagram'] });
  });

  it('cada recusa do servidor no campo certo; o que não é de campo fica no topo, com o código de rastreio no 5xx', () => {
    const corpo = { from: '2026-11-28', to: '2026-12-20' };
    expect(erroDoPedido(problema(422, 'periodo-invalido', 'O plano começa de hoje em diante.'), corpo, null)).toEqual({ campo: 'inicio', texto: 'O plano começa de hoje em diante.' });
    expect(erroDoPedido(problema(422, 'periodo-invalido', 'O plano vai de 1 a 31 dias.'), { from: '2026-11-30', to: '2027-01-05' }, null)).toEqual({ campo: 'fim', texto: 'O plano vai de 1 a 31 dias.' });
    expect(erroDoPedido(problema(422, 'canal-invalido', 'O plano sai sempre no Instagram.'), corpo, null).campo).toBe('canais');
    expect(erroDoPedido(problema(422, 'mix-vazio', 'O plano precisa de ao menos um post.'), corpo, null).campo).toBe('mix');
    expect(erroDoPedido(problema(422, 'stories-desligados', 'Os Stories estão desligados nesta conta: peça o plano sem Story.'), corpo, null)).toEqual({ campo: 'mix', texto: 'Os Stories estão desligados nesta conta: peça o plano sem Story.' });
    expect(erroDoPedido(problema(422, 'meta-fora-do-objetivo', 'A meta deste objetivo é em alcance médio por post. Escolha a meta de novo.'), corpo, null)).toEqual({ campo: 'meta', texto: 'A meta deste objetivo é em alcance médio por post. Escolha a meta de novo.' });
    expect(erroDoPedido(problema(422, 'meta-invalida', 'A meta tem de ser maior que zero.'), corpo, null)).toEqual({ campo: 'meta', texto: 'A meta tem de ser maior que zero.' });
    expect(erroDoPedido(problema(400, 'validacao', 'Pedido inválido', { errors: [{ path: 'goal.target', message: 'Maior que zero.' }] }), corpo, null)).toEqual({ campo: 'meta', texto: 'Maior que zero.' });
    expect(erroDoPedido(problema(409, 'plano-em-andamento', 'O plano atual vai até 10/12. O próximo começa no dia seguinte.'), corpo, { to: '2026-12-10' })).toEqual({ campo: 'inicio', texto: 'O plano atual vai até 10/12. O próximo começa no dia seguinte.' });
    expect(erroDoPedido(problema(409, 'plano-em-andamento', 'Há um plano montando ou esperando a sua aprovação.'), corpo, null).campo).toBeNull();
    expect(erroDoPedido(problema(409, 'funcao-desligada', 'O plano de conteúdo ainda não está ligado para esta empresa.'), corpo, null).campo).toBeNull();
    expect(erroDoPedido(problema(400, 'validacao', 'Pedido inválido', { errors: [{ path: 'mix.story', message: 'No máximo 93.' }] }), corpo, null)).toEqual({ campo: 'mix', texto: 'No máximo 93.' });
    expect(erroDoPedido(problema(400, 'validacao', 'Pedido inválido', { errors: [{ path: 'daily_cap.stories', message: 'No máximo 5.' }] }), corpo, null).campo).toBe('teto');
    expect(erroDoPedido(problema(500, 'erro-interno', 'Algo deu errado.', { trace_id: 'abc123' }), corpo, null)).toEqual({ campo: null, texto: 'Algo deu errado. Código de rastreio: abc123' });
  });

  it('o produto e a oferta que não estão para escolher dizem por quê', () => {
    expect(dicaDoDestaque(false, false, false)).toBe('O produto do cardápio e as ofertas aparecem para quem vê Minha marca.');
    expect(dicaDoDestaque(true, false, true)).toBe('Sem produtos para escolher: o ranking vem dos pedidos do Regem, em Resultados.');
    expect(dicaDoDestaque(true, true, false)).toBe('Sem ofertas para escolher: cadastre as ofertas em Minha marca.');
  });
});

describe('o cartão do plano na Agenda', () => {
  it('a situação pela lista: em andamento primeiro, depois o que falhou, depois o aprovado; desligado não aparece', () => {
    expect(estadoDoCartao(lista([], 'desligado_pela_liame'))).toEqual({ tipo: 'desligado' });
    expect(estadoDoCartao(lista([], 'outra_situacao'))).toEqual({ tipo: 'desligado' });
    expect(estadoDoCartao(lista([]))).toEqual({ tipo: 'sem-plano', ultimo: null });
    const aprovado = plano({ id: '0190d2b0-0000-7000-8000-000000000071', status: 'aprovado', approved_at: local(2026, 11, 20, 9) });
    const montando = plano({ status: 'montando', summary: null });
    expect(estadoDoCartao(lista([montando, aprovado]))).toMatchObject({ tipo: 'montando', vigente: { id: aprovado.id } });
    expect(estadoDoCartao(lista([plano({ status: 'falhou', error: 'Sem o Instagram.' }), aprovado]))).toMatchObject({ tipo: 'falhou', vigente: { id: aprovado.id } });
    expect(estadoDoCartao(lista([plano({ status: 'recusado' }), aprovado]))).toMatchObject({ tipo: 'aprovado', plano: { id: aprovado.id } });
    expect(estadoDoCartao(lista([plano({ status: 'cancelado' })]))).toMatchObject({ tipo: 'sem-plano' });
    expect(linhaDoUltimo(plano({ status: 'encerrado', from: '2026-11-02', to: '2026-11-29' }))).toBe('O último plano, de 02/11 a 29/11, terminou.');
    expect(linhaDoUltimo(plano({ status: 'recusado' }))).toBe('O último plano, de 30/11 a 27/12, foi recusado.');
    expect(linhaDoUltimo(null)).toBeNull();
  });

  it('sem plano: "Planejar conteúdo" só para quem cria post; quem não cria lê quem pede', () => {
    const html = cartao(lista([plano({ status: 'cancelado' })]));
    expect(html).toContain('Plano de conteúdo');
    expect(html).toContain('Peça um plano de uma semana a um mês');
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain('Planejar conteúdo</button>');
    expect(html).toContain('O último plano, de 30/11 a 27/12, foi cancelado.');
    const so = cartao(lista([]), false, false);
    expect(so).toContain('Quem cria os posts pede o plano de conteúdo');
    expect(so).not.toContain('<button');
  });

  it('montando: o período, quem pediu e "Cancelar o pedido" para quem cria post', () => {
    const html = cartao(lista([plano({ status: 'montando', summary: null })]));
    expect(html).toContain('O Estrategista está montando o plano');
    expect(html).toContain('Engajamento, de seg 30/11 a dom 27/12 (28 dias). Leva alguns minutos');
    expect(html).toContain('Pedido por Rodrigo, hoje, 10:21.');
    expect(html).toContain('Cancelar o pedido');
    expect(cartao(lista([plano({ status: 'montando' })]), false, true)).not.toContain('Cancelar o pedido');
  });

  it('esperando a aprovação: leva ao calendário, com a frase de quem decide (V128)', () => {
    const html = cartao(lista([plano()]));
    expect(html).toContain('O calendário está pronto e espera a sua aprovação');
    expect(html).toContain(`href="/agenda/plano?plano=${PLANO}"`);
    expect(html).toContain('Ver o calendário');
    expect(html).toContain('O que o Estrategista propõe:</b> Carrosséis e Reels');
    const naoAprova = cartao(lista([plano()]), true, false);
    expect(naoAprova).toContain('O calendário está pronto e espera a aprovação<');
    expect(naoAprova).toContain('Quem aprova os posts aprova o calendário.');
    expect(fraseDoProposto(true, true).texto).toBe('Confira item por item, troque ou tire o que quiser e aprove.');
    expect(fraseDoProposto(true, false).texto).toBe('Confira item por item e aprove.');
    expect(fraseDoProposto(false, false)).toEqual({ titulo: 'O calendário está pronto e espera a aprovação', texto: 'Confira item por item. Quem aprova os posts aprova o calendário.' });
  });

  it('aprovado: o período, quando foi aprovado, o calendário e "Planejar o próximo"', () => {
    const html = cartao(lista([plano({ status: 'aprovado', approved_at: local(2026, 11, 27, 21, 5) })]));
    expect(html).toContain('Plano de conteúdo · 30/11 a 27/12');
    expect(html).toContain('Aprovado</span>');
    expect(html).toContain('Aprovado ontem, 21:05.');
    expect(html).toContain('Ver o calendário');
    expect(html).toContain('Planejar o próximo');
    expect(cartao(lista([plano({ status: 'aprovado' })]), false, true)).not.toContain('Planejar o próximo');
  });

  it('falhou: o motivo do servidor, nada publicado, "Pedir de novo" e o plano aprovado que continua', () => {
    const aprovado = plano({ id: '0190d2b0-0000-7000-8000-000000000071', status: 'aprovado', from: '2026-11-02', to: '2026-12-06' });
    const html = cartao(lista([plano({ status: 'falhou', error: 'O Instagram da marca não está conectado.' }), aprovado]));
    expect(html).toContain('Não deu para montar o plano');
    expect(html).toContain('O Instagram da marca não está conectado. Nada foi publicado nem marcado.');
    expect(html).toContain('Pedir de novo');
    expect(html).toContain('O plano aprovado até 06/12 continua valendo.');
    expect(cartao(lista([plano({ status: 'falhou', error: null })]))).toContain('O Estrategista não conseguiu montar o calendário.');
  });
});

describe('o calendário em palavras', () => {
  it('as semanas a partir do primeiro dia, a semana de hoje e a última mais curta', () => {
    expect(semanasDoPlano({ from: '2026-11-30', to: '2026-12-27' }).map((s) => `${s.n}:${s.de}:${s.ate}`)).toEqual(['1:2026-11-30:2026-12-06', '2:2026-12-07:2026-12-13', '3:2026-12-14:2026-12-20', '4:2026-12-21:2026-12-27']);
    expect(semanasDoPlano({ from: '2026-12-01', to: '2026-12-10' }).map((s) => s.ate)).toEqual(['2026-12-07', '2026-12-10']);
    expect(semanaInicial({ from: '2026-11-30', to: '2026-12-27' }, HOJE)).toBe(1);
    expect(semanaInicial({ from: '2026-11-30', to: '2026-12-27' }, '2026-12-15')).toBe(3);
  });

  it('os formatos, o mix, o teto, a data, o produto, a mídia, onde sai e o custo', () => {
    expect(contagemDosFormatos(ITENS)).toBe('1 Reels de teste, 2 carrosséis, 1 foto e 2 Stories');
    expect(mixEmPalavras({ reels: 8, carrossel: 1, foto: 0, story: 20 })).toBe('8 Reels, 1 carrossel e 20 Stories');
    expect(tetoEmPalavras({ feed: 1, stories: 3, feed_gap_min: 180 })).toBe('1 post no feed e 3 Stories por dia, com 3 horas entre dois posts do feed');
    expect(tetoEmPalavras({ feed: 2, stories: 1, feed_gap_min: 90 })).toBe('2 posts no feed e 1 Story por dia, com 1,5 horas entre dois posts do feed');
    expect(dataEmPalavras('liame:2026-12-25:Natal')).toBe('Natal, sex 25/12 (calendário comercial)');
    expect(dataEmPalavras('pulso:2026-12-19:Natal na Praça Saens Peña')).toBe('Natal na Praça Saens Peña, sáb 19/12 (Pulso)');
    expect(dataEmPalavras('?D9')).toBeNull();
    expect(produtoEmPalavras('108', new Map([['108', 'TRIO 08']]))).toBe('TRIO 08 (código 108 no Regem)');
    expect(produtoEmPalavras('201', new Map())).toBe('Código 201 no Regem');
    expect(fotoAProduzir({ what: 'Fachada', format: 'video', due: '2026-11-27' }, HOJE)).toEqual({ oQue: 'Fachada', tipo: 'vídeo', prazo: 'até sex 27/11', venceu: true });
    expect(midiaEmPalavras(ITENS[2]!, HOJE)).toBe('Foto a produzir: Fachada à noite com o letreiro aceso (foto), prazo até ter 01/12');
    expect(midiaEmPalavras(ITENS[0]!, HOJE)).toBe('Foto ou vídeo de Fotos');
    // PC12, parte 1 (a R8): o Reels com fotos sai montado em vídeo, e o código do modelo não aparece na tela.
    expect(midiaEmPalavras({ ...ITENS[0]!, template: 'montagem' }, HOJE)).toBe('Fotos de Fotos, montadas em vídeo pelo Liame');
    expect(nomeDoModelo('montagem')).toBe('Vídeo montado com as fotos do produto');
    expect(ondeSai(ITENS[0]!, ['instagram', 'pagina', 'threads', 'google'])).toBe('Instagram, Página do Facebook, Threads e Perfil no Google');
    expect(ondeSai(ITENS[1]!, ['instagram', 'pagina', 'threads'])).toBe('Instagram e Página do Facebook');
    expect(ondeSai(ITENS[3]!, ['instagram', 'pagina'])).toBe('Instagram, só para quem não segue');
    expect(ondeSai({ ...ITENS[0]!, collaborators: ['@padaria'] }, ['instagram'])).toBe('Instagram · com @padaria');
    expect(sem(custoDeIa(0.11)!)).toBe('US$ 0,11');
    expect(sem(custoDeIa(0.004)!)).toBe('menos de US$ 0,01');
    expect(custoDeIa(null)).toBeNull();
    expect(situacaoDoPlano('proposto', false).rotulo).toBe('Espera a aprovação');
    expect(situacaoDoPlano('proposto', true)).toEqual({ rotulo: 'Espera a sua aprovação', classe: 'st--aguardando' });
  });

  it('as regras: só os itens que valem, quantos passaram e a nota que não é o "ok" padrão', () => {
    const r = resumoDasRegras(ITENS);
    expect(r.map((x) => `${x.regra}:${x.ok}/${x.total}`)).toEqual(['R1:5/5', 'R2:5/5', 'R3:5/5', 'R4:5/5', 'R5:5/5', 'R6:5/5', 'R7:5/5']);
    expect(r.find((x) => x.regra === 'R7')!.notas).toEqual(['O cardápio ainda não é lido: o Liame confere antes de publicar']);
    const falha = resumoDasRegras([item('09', '2026-12-10', '18:00', 'reels', { checks: [{ rule: 'R7', ok: false, note: 'O produto está pausado ou não existe no Regem' }] })]);
    expect(falha.find((x) => x.regra === 'R7')).toMatchObject({ ok: 0, total: 1, notas: ['O produto está pausado ou não existe no Regem'] });
  });

  it('a recusa de uma ação diz o que houve e se a página precisa ler de novo', () => {
    expect(erroDaAcao(problema(409, 'plano-mudou', 'O calendário mudou desde que você abriu.'))).toEqual({ texto: 'O calendário mudou desde que você abriu.', reler: true });
    expect(erroDaAcao(problema(409, 'trocas-esgotadas', 'Este plano já usou as 20 trocas.')).reler).toBe(true);
    expect(erroDaAcao({ status: 0, code: 'sem-conexao', title: 'Sem conexão', detail: 'Confira a internet.' })).toEqual({ texto: 'Confira a internet.', reler: false });
    expect(erroDaAcao(problema(503, 'indisponivel', 'Tente de novo.', { trace_id: 't1' })).texto).toBe('Tente de novo. Código de rastreio: t1');
  });
});

describe('a página do calendário', () => {
  it('no Lite: o cabeçalho, o resumo, as regras, a semana 1 e a aprovação com um clique', () => {
    const html = calendario(detalhe());
    expect(html).toContain('<h1 id="h-plano" tabindex="-1">Calendário de conteúdo</h1>');
    expect(html).toContain('Pedido por Rodrigo, hoje, 10:21.');
    expect(html).toContain('Espera a sua aprovação');
    expect(html).toContain('Engajamento · de seg 30/11 a dom 27/12 (28 dias) · Instagram e Página do Facebook · destaque: produto “TRIO 08”');
    // Os itens que valem (o tirado fica de fora), a "Foto a produzir", as trocas e o custo.
    expect(html).toContain('<span class="p47-num-v">5</span><span class="p47-num-o">1 Reels de teste, 1 carrossel, 1 foto e 2 Stories</span>');
    expect(html).toContain('3 <small>de 20</small>');
    expect(html).toContain('US$ 0,11');
    expect(html).toContain('O que o Estrategista propõe:</b> Carrosséis e Reels');
    // O pedido inteiro fica em "Ver o pedido" no Lite (o alvo existe sempre, escondido; V107).
    expect(html).toContain('<div id="p47-pedido" hidden="">');
    expect(html).toContain('aria-controls="p47-pedido"');
    expect(html).toContain('O que o sistema conferiu');
    expect(html).toContain('Confere nos 5');
    expect(html).not.toContain('R1 · ');
    // A semana 1: o tirado com "Voltar ao calendário", o trocado com o selo, o Reels de teste pelo nome.
    expect(html).toContain('Semana 1 · 30/11 a 06/12');
    expect(html).toContain('aria-pressed="true">Semana 1');
    expect(html).toContain('Tirado do plano');
    expect(html).toContain('Voltar ao calendário');
    expect(html).toContain('<span class="st st--info">Trocado</span>');
    expect(html).toContain('Reels de teste');
    expect(html).toContain('TRIO 08 (código 108 no Regem)');
    expect(html).not.toContain('Ideia 06');
    expect(html).toContain('Foto a produzir');
    expect(html).toContain('Prazo: <b>até ter 01/12</b>');
    expect(html).toContain('5 itens (1 tirado). Aprovar não publica nada nem gasta verba');
    expect(html).toContain('Aprovar o calendário</button>');
    expect(html).toContain('Recusar o calendário');
    expect(html).toContain('Cancelar o plano');
  });

  it('no Pro: o pedido aberto, os códigos das regras e os detalhes de cada item sem "Ver detalhes"', () => {
    const html = calendario(detalhe(), {}, 'pro');
    expect(html).toContain('<div id="p47-pedido">');
    expect(html).toContain('1 post no feed e 3 Stories por dia, com 3 horas entre dois posts do feed');
    expect(html).toContain('8 Reels, 8 carrosséis, 4 fotos e 20 Stories');
    expect(html).toContain('R7 · Produto');
    expect(html).not.toContain('Ver detalhes');
    expect(html).not.toContain('Ver o pedido');
  });

  it('a semana do Natal: a data com a fonte e o aviso do cardápio ainda não lido', () => {
    const html = calendario(detalhe(), { semana: 4 }, 'pro');
    expect(html).toContain('sexta, 25/12');
    expect(html).toContain('Natal, sex 25/12 (calendário comercial)');
    expect(html).toContain('O cardápio ainda não é lido: o Liame confere antes de publicar');
    expect(calendario(detalhe(), { semana: 2 })).toContain('Nenhum item nesta semana.');
  });

  it('quem não aprova não vê a aprovação e lê quem decide; quem só vê não troca nem tira (D-PC-19, V128)', () => {
    const cria = calendario(detalhe(), { podeAprovar: false });
    expect(cria).not.toContain('Aprovar o calendário</button>');
    expect(cria).toContain('Espera a aprovação');
    expect(cria).toContain('Você troca e tira itens, mas não aprova');
    expect(cria).toContain('Trocar');
    const so = calendario(detalhe(), { podeAprovar: false, podeOperar: false });
    expect(so).toContain('Você vê o plano, mas não muda nem aprova');
    expect(so).not.toContain('data-p47-trocar');
    expect(so).not.toContain('data-p47-tirar');
    expect(so).not.toContain('Cancelar o plano');
    const aprova = calendario(detalhe(), { podeOperar: false });
    expect(aprova).toContain('Aprovar o calendário</button>');
    expect(aprova).not.toContain('data-p47-trocar');
  });

  it('o calendário que mudou, o vazio, a recusa e a confirmação na linha', () => {
    expect(calendario(detalhe(), { mudou: true })).toContain('O calendário mudou desde que você abriu');
    const vazio = calendario(detalhe({}, ITENS.map((i) => ({ ...i, status: 'tirado' }))));
    expect(vazio).toContain('Todos os itens foram tirados.');
    expect(vazio).toMatch(/data-p47-aprovar="true"[^>]*disabled=""/);
    expect(calendario(detalhe(), { erroDoPlano: 'Só dá para aprovar o calendário que está esperando a sua aprovação.' })).toContain('role="alert">Só dá para aprovar');
    const confirma = calendario(detalhe(), { confirmando: 'recusar' });
    expect(confirma).toContain('Recusar este calendário? Outro plano pode ser pedido depois.');
    expect(confirma).not.toContain('data-p47-recusar');
  });

  it('as outras situações: montando, falhou, recusado, aprovado e encerrado, sem trocar nem aprovar', () => {
    const montando = calendario(detalhe({ status: 'montando', summary: null, ai_cost_usd: null }, []));
    expect(montando).toContain('O Estrategista está montando o calendário');
    expect(montando).toContain('Cancelar o plano');
    expect(montando).not.toContain('O calendário, semana a semana');
    const falhou = calendario(detalhe({ status: 'falhou', error: 'O Estrategista não respondeu a tempo.' }, []));
    expect(falhou).toContain('role="alert"');
    expect(falhou).toContain('O Estrategista não respondeu a tempo. Nada foi publicado nem marcado. Peça de novo na Agenda.');
    expect(falhou).toContain('href="/agenda"');
    const recusado = calendario(detalhe({ status: 'recusado' }));
    expect(recusado).toContain('O calendário foi recusado');
    expect(recusado).not.toContain('Aprovar o calendário</button>');
    expect(recusado).not.toContain('data-p47-trocar');
    const aprovado = calendario(detalhe({ status: 'aprovado', approved_at: local(2026, 11, 28, 10, 31) }, ITENS.map((i) => (i.status === 'tirado' ? i : { ...i, status: 'aprovado' }))));
    expect(aprovado).toContain('Aprovado hoje, 10:31.');
    expect(aprovado).toContain('st--concluido');
    expect(aprovado).not.toContain('Cancelar o plano');
    expect(aprovado).not.toContain('data-p47-trocar');
    expect(calendario(detalhe({ status: 'encerrado' }))).toContain('O período do plano passou.');
  });
});

describe('as gavetas', () => {
  const trocar = (i: ContentPlanItem, swaps = 3, extra: Partial<Parameters<typeof GavetaTrocar>[0]> = {}) =>
    sem(renderToStaticMarkup(createElement(GavetaTrocar, { item: i, plano: { swaps_used: swaps }, hoje: HOJE, ocupado: null, erro: null, aoFechar: nada, aoPedir: async () => {}, aoTrocar: async () => true, ...extra })));
  const alt = (n: number, extra: Partial<ContentPlanAlternative> = {}): ContentPlanAlternative => ({
    pillar: 'bastidor',
    metric: 'salvos',
    photo_id: null,
    photo_to_produce: null,
    idea: `Alternativa ${n}`,
    cta: null,
    product_code: null,
    date_ref: null,
    why: `Porque ${n}`,
    trial_reel: false,
    checks: CHECKS,
    ...extra,
  });

  it('trocar: sem pedido, o botão que busca e o contador; buscando; a falha com o motivo; as 3 para escolher', () => {
    const base = ITENS[0]!;
    const livre = trocar(base);
    expect(livre).toContain('Trocar o item de seg 30/11, 18:00');
    expect(livre).toContain('Hoje: Carrossel · Monte o seu TRIO');
    expect(livre).toContain('Buscar 3 alternativas');
    expect(livre).toContain('Trocas usadas neste plano: <b>3 de 20</b>');
    const buscando = trocar({ ...base, alternatives_status: 'pedido' });
    expect(buscando).toContain('role="status"');
    expect(buscando).toContain('O Estrategista está buscando 3 alternativas.');
    expect(buscando).not.toContain('Buscar 3 alternativas');
    const falhou = trocar({ ...base, alternatives_status: 'falhou', alternatives_error: 'Nenhuma alternativa passou nas regras.' });
    expect(falhou).toContain('Nenhuma alternativa passou nas regras. A troca não contou.');
    expect(falhou).toContain('Tentar de novo');
    const pronto = trocar({ ...base, alternatives_status: 'pronto', alternatives: [alt(1), alt(2, { photo_id: null, photo_to_produce: { what: 'O balcão', format: 'foto', due: '2026-11-29' } }), alt(3, { cta: 'Responda nos comentários' })] });
    expect(pronto).toContain('Alternativa 1');
    expect(pronto).toContain('Bastidor · Salvos por mil alcançados · Sem mídia escolhida');
    expect(pronto).toContain('Foto a produzir: O balcão (foto), prazo até dom 29/11');
    expect(pronto).toContain('Chamada: Responda nos comentários');
    expect(pronto.match(/type="radio"/g)).toHaveLength(3);
    expect(pronto).toContain('Trocar por esta');
    expect(pronto).toContain('Pedir outras 3');
    // Os rótulos ligados aos campos (V101): cada alternativa com o id dela.
    const ids = new Set([...pronto.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
    const fors = [...pronto.matchAll(/ for="([^"]+)"/g)].map((m) => m[1]!);
    expect(fors.filter((f) => f.endsWith('-alt-0') || f.endsWith('-alt-1') || f.endsWith('-alt-2'))).toHaveLength(3);
    expect(fors.filter((f) => !ids.has(f))).toEqual([]);
  });

  it('trocar com as 20 trocas usadas: nada de pedir de novo, e o aviso', () => {
    const esgotou = trocar({ ...ITENS[0]!, alternatives_status: 'falhou', alternatives_error: 'Sem resposta.' }, 20);
    expect(esgotou).toContain('As 20 trocas deste plano acabaram.');
    expect(esgotou).not.toContain('Tentar de novo');
    expect(trocar(ITENS[0]!, 3, { erro: 'Este plano já usou as 20 trocas.' })).toContain('role="alert" tabindex="-1">Este plano já usou as 20 trocas.');
  });

  it('o item na gaveta: a mídia, a ideia, o porquê, a chamada e cada regra com a nota do sistema', () => {
    const html = sem(
      renderToStaticMarkup(
        createElement(GavetaDoItem, { item: ITENS[2]!, plano: plano(), hoje: HOJE, nomesDosProdutos: new Map(), podeMexer: true, podeAprovar: false, aoFechar: nada, aoTrocar: nada, aoTirar: nada, aoVoltar: nada }),
      ),
    );
    expect(html).toContain('Foto · qua 02/12, 18:00');
    expect(html).toContain('No calendário proposto: espera a aprovação.');
    expect(html).toContain('Foto a produzir: Fachada à noite com o letreiro aceso (foto), prazo até ter 01/12');
    expect(html).toContain('Porque 03');
    expect(html).toContain('R4 · Repetição');
    expect(html).toContain('Foto livre (nada em menos de 21 dias)');
    expect(html).toContain('data-p47-g-tirar');
    const tirado = sem(renderToStaticMarkup(createElement(GavetaDoItem, { item: ITENS[4]!, plano: plano(), hoje: HOJE, nomesDosProdutos: new Map(), podeMexer: true, podeAprovar: true, aoFechar: nada, aoTrocar: nada, aoTirar: nada, aoVoltar: nada })));
    expect(tirado).toContain('Tirado do plano: não entra no calendário aprovado.');
    expect(tirado).toContain('data-p47-g-voltar');
  });

  it('o pedido: o período pelo seletor nativo, os objetivos, o mix com − e +, o teto e os canais, com os rótulos ligados', () => {
    const html = sem(renderToStaticMarkup(createElement(DialogoPlanejar, { brandId: MARCA, hoje: HOJE, vigente: null, base: null, podeVerMarca: false, aoFechar: nada, aoPedir: nada })));
    expect(html).toContain('Planejar conteúdo');
    expect(html.match(/type="date"/g)).toHaveLength(2);
    expect(html).toContain(`min="${HOJE}"`);
    expect(html).toContain('max="2026-12-30"');
    expect(html).toContain('aria-pressed="true">4 semanas');
    expect(html.match(/name="[^"]*-obj"/g)).toHaveLength(5);
    expect(html).toContain('Deixar o Liame sugerir');
    expect(html).toContain('aria-label="Menos um reels por semana"');
    expect(html).toContain('aria-label="Mais um story por semana"');
    expect(html).toContain('Por semana: <b>5 posts no feed</b> e <b>5 Stories</b>. No período (28 dias): <b>40 itens</b>.');
    expect(html).toContain('O produto do cardápio e as ofertas aparecem para quem vê Minha marca.');
    expect(html).toContain('Pedir o plano');
    // Cada rótulo aponta para um campo que existe (V101).
    const ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
    const fors = [...html.matchAll(/ for="([^"]+)"/g)].map((m) => m[1]);
    expect(fors.length).toBeGreaterThan(10);
    expect(fors.filter((f) => !ids.has(f))).toEqual([]);
    // A meta (P47; D-PC-15): o campo numérico com a unidade do objetivo como rótulo e a dica enquanto a proposta é lida.
    expect(html).toContain('<legend>A meta</legend>');
    const campoDaMeta = /<input [^>]*data-campo="meta"[^>]*>/.exec(html)?.[0] ?? '';
    for (const a of ['class="input mono"', 'type="number"', 'step="0.1"', 'min="0"', 'value=""']) expect(campoDaMeta).toContain(a);
    const idDaMeta = / id="([^"]+)"/.exec(campoDaMeta)?.[1] ?? 'sem-id';
    expect(campoDaMeta).toContain(`aria-describedby="${idDaMeta}-dica"`);
    expect(html).toContain(`<label for="${idDaMeta}">envios e salvos por mil alcançados</label>`);
    expect(html).toContain('aria-live="polite">Lendo as 4 últimas semanas da conta para propor a meta…</p>');
    const deNovo = sem(renderToStaticMarkup(createElement(DialogoPlanejar, { brandId: MARCA, hoje: HOJE, vigente: null, base: plano({ status: 'falhou', objective: 'marca', goal: { metric: 'alcance_medio_por_post', target: 1150, base: null } }), podeVerMarca: false, aoFechar: nada, aoPedir: nada })));
    const campoDeNovo = /<input [^>]*data-campo="meta"[^>]*>/.exec(deNovo)?.[0] ?? '';
    expect(campoDeNovo).toContain('step="10"');
    expect(campoDeNovo).toContain('value="1150"');
    expect(deNovo).toContain('de alcance médio por post</label>');
    const comPlano = sem(renderToStaticMarkup(createElement(DialogoPlanejar, { brandId: MARCA, hoje: HOJE, vigente: plano({ status: 'aprovado' }), base: null, podeVerMarca: false, aoFechar: nada, aoPedir: nada })));
    expect(comPlano).toContain('Já há um plano até dom 27/12');
    expect(comPlano).toContain('Um plano por vez: o próximo começa em seg 28/12.');
  });

  it('os Stories desligados nesta conta (D-PC-95, a PC17): a linha em 0 com o − e o + desligados, a frase do P51 e a conferência', () => {
    const html = sem(renderToStaticMarkup(createElement(DialogoPlanejar, { brandId: MARCA, hoje: HOJE, vigente: null, base: null, podeVerMarca: false, storiesLigados: false, aoFechar: nada, aoPedir: nada })));
    expect(html).toContain('<span>Os Stories estão desligados nesta conta</span>');
    for (const rotulo of ['Menos um story por semana', 'Mais um story por semana']) expect(new RegExp(`<button[^>]*aria-label="${rotulo}"[^>]*>`).exec(html)?.[0]).toContain('disabled');
    expect(new RegExp('<button[^>]*aria-label="Mais um reels por semana"[^>]*>').exec(html)?.[0]).not.toContain('disabled');
    expect(html).toContain('Por semana: <b>5 posts no feed</b> e <b>0 Stories</b>.');
    // O pedido abre sem Story, também o "Pedir de novo" de um plano que tinha; com a função, como antes.
    expect(pedidoInicial(HOJE, null, null, false).mix).toEqual({ reels: 2, carrossel: 2, foto: 1, story: 0 });
    expect(pedidoInicial(HOJE, null, plano({ status: 'falhou', mix: { reels: 4, carrossel: 2, foto: 2, story: 12 } }), false).mix.story).toBe(0);
    expect(pedidoInicial(HOJE, null, null, true).mix.story).toBe(5);
    // A conferência antes de pedir: Story acima de 0 sem a função é recusado no mix, com a frase do P51.
    const ok = { ...pedidoInicial(HOJE, null), meta: '3.6' };
    expect(conferirPedido(ok, { hoje: HOJE, vigente: null, storiesLigados: false }).mix).toBe('Os Stories estão desligados nesta conta: o plano sai sem Story.');
    expect(conferirPedido({ ...ok, mix: { ...ok.mix, story: 0 } }, { hoje: HOJE, vigente: null, storiesLigados: false }).mix).toBeUndefined();
    expect(conferirPedido(ok, { hoje: HOJE, vigente: null, storiesLigados: true }).mix).toBeUndefined();
  });
});

describe('a meta do plano (D-PC-15; P47)', () => {
  const BASE = { from: '2026-10-31', to: '2026-11-27' };
  const PROPOSTAS: ContentPlanGoalProposalResponse = {
    brand_id: MARCA,
    generated_at: AGORA.toISOString(),
    proposals: [
      { objective: 'marca', metric: 'alcance_medio_por_post', base: { value: 960, ...BASE }, target: 1150, reason: null },
      { objective: 'engajamento', metric: 'envios_e_salvos_por_mil', base: { value: 3, ...BASE }, target: 3.6, reason: null },
      { objective: 'seguidores', metric: 'seguidores_por_semana', base: null, target: null, reason: 'sem_serie_de_4_semanas' },
      { objective: 'produto', metric: 'pedidos_pelo_link', base: null, target: null, reason: 'sem_base_de_pedidos' },
      { objective: 'sugerir', metric: 'envios_e_salvos_por_mil', base: { value: 3, ...BASE }, target: 3.6, reason: null },
    ],
  };
  const pronta: CargaDaMeta = { estado: 'pronta', r: PROPOSTAS };
  const META = { metric: 'envios_e_salvos_por_mil', target: 3.6, base: { value: 3, ...BASE } };
  const progresso = (extra: Partial<ContentPlanGoalProgress> = {}): ContentPlanGoalProgress => ({ metric: 'envios_e_salvos_por_mil', target: 3.6, realized: 3.2, from: '2026-11-30', to: '2026-12-06', situation: 'abaixo', reason: null, ...extra });

  it('cada objetivo tem a métrica do contrato (a mesma do servidor), a unidade e o passo do P47', () => {
    for (const o of ['marca', 'engajamento', 'seguidores', 'produto', 'sugerir'] as const) expect(CONTENT_PLAN_GOAL_METRICS).toContain(METRICA_DO_OBJETIVO[o]);
    expect(Object.keys(UNIDADE_DA_META).sort()).toEqual([...CONTENT_PLAN_GOAL_METRICS].sort());
    expect(UNIDADE_DA_META.alcance_medio_por_post).toEqual({ unidade: 'de alcance médio por post', passo: 10 });
    expect(UNIDADE_DA_META.envios_e_salvos_por_mil).toEqual({ unidade: 'envios e salvos por mil alcançados', passo: 0.1 });
    expect(UNIDADE_DA_META.seguidores_por_semana).toEqual({ unidade: 'seguidores ganhos por semana', passo: 1 });
    expect(UNIDADE_DA_META.pedidos_pelo_link).toEqual({ unidade: 'pedidos pelo link dos posts no período', passo: 1 });
    expect(unidadeDaMeta('outra_coisa')).toBe('outra_coisa');
  });

  it('a proposta preenche o campo e a dica diz a fonte; sem proposta, o porquê, e a pessoa escreve', () => {
    expect(valorDaProposta(pronta, 'engajamento')).toBe('3.6');
    expect(valorDaProposta(pronta, 'marca')).toBe('1150');
    expect(valorDaProposta(pronta, 'seguidores')).toBe('');
    expect(valorDaProposta({ estado: 'lendo' }, 'engajamento')).toBe('');
    expect(valorDaProposta({ estado: 'erro', mensagem: 'Sem rede.' }, 'engajamento')).toBe('');
    expect(propostaDoObjetivo(pronta, 'produto')?.reason).toBe('sem_base_de_pedidos');
    expect(dicaDaMeta(pronta, 'engajamento')).toEqual({ texto: 'Proposta pelo sistema: a média das 4 últimas semanas da conta (3, de 31/10 a 27/11) mais 20%. Você pode mudar.', tentar: false });
    expect(dicaDaMeta(pronta, 'marca').texto).toBe('Proposta pelo sistema: a média das 4 últimas semanas da conta (960, de 31/10 a 27/11) mais 20%. Você pode mudar.');
    expect(dicaDaMeta(pronta, 'seguidores').texto).toBe('Ainda não há os seguidores do começo e do fim das 4 últimas semanas, e não dá para propor a meta. Escreva a sua.');
    expect(dicaDaMeta(pronta, 'produto').texto).toBe('Ainda não há uma base de pedidos pelo link para propor a meta. Escreva a sua: por exemplo, 1 pedido por dia do plano.');
    expect(dicaDaMeta({ estado: 'lendo' }, 'marca')).toEqual({ texto: 'Lendo as 4 últimas semanas da conta para propor a meta…', tentar: false });
    expect(dicaDaMeta({ estado: 'erro', mensagem: 'Sem rede.' }, 'marca')).toEqual({ texto: 'Não deu para propor a meta: Sem rede. Escreva a sua ou tente de novo.', tentar: true });
    // Cada motivo do contrato tem a frase dele (nenhum cai na frase genérica).
    const generica = 'Não deu para propor a meta deste objetivo. Escreva a sua.';
    for (const reason of CONTENT_PLAN_GOAL_NO_PROPOSAL) {
      const r = { ...PROPOSTAS, proposals: [{ objective: 'marca' as const, metric: 'alcance_medio_por_post' as const, base: null, target: null, reason }] };
      expect(dicaDaMeta({ estado: 'pronta', r }, 'marca').texto).not.toBe(generica);
    }
    expect(dicaDaMeta({ estado: 'pronta', r: { ...PROPOSTAS, proposals: [] } }, 'marca').texto).toBe(generica);
  });

  it('o número do campo: a vírgula vale, o vazio e o texto não são número', () => {
    expect(alvoDaMeta(' 3,6 ')).toBe(3.6);
    expect(alvoDaMeta('1150')).toBe(1150);
    expect(alvoDaMeta('')).toBeNull();
    expect(alvoDaMeta('três')).toBeNull();
    expect(conferirMeta('3.6')).toBeNull();
    expect(numeroDaMeta(1150)).toBe('1.150');
    expect(numeroDaMeta(3.6)).toBe('3,6');
    expect(numeroDaMeta(1234.5)).toBe('1.234,5');
  });

  it('a linha "Meta" do resumo: o alvo, a média de antes e o realizado do servidor (os pedidos contra o ritmo)', () => {
    expect(linhaDaMeta(META, undefined)).toEqual({ valor: '3,6', texto: 'envios e salvos por mil alcançados (média das 4 últimas semanas antes do pedido: 3)', realizado: null });
    expect(linhaDaMeta(META, progresso()).realizado).toBe('Até 06/12: 3,2, abaixo da meta.');
    expect(linhaDaMeta(META, progresso({ realized: 3.96, situation: 'acima' })).realizado).toBe('Até 06/12: 4, acima da meta.');
    expect(linhaDaMeta(META, progresso({ realized: 3.5, situation: 'no_caminho' })).realizado).toBe('Até 06/12: 3,5, no caminho da meta.');
    const pedidos = { metric: 'pedidos_pelo_link', target: 30, base: null };
    expect(linhaDaMeta(pedidos, progresso({ metric: 'pedidos_pelo_link', target: 30, realized: 8, situation: 'no_caminho' }))).toEqual({ valor: '30', texto: 'pedidos pelo link dos posts no período', realizado: 'Até 06/12: 8, no ritmo da meta.' });
    expect(linhaDaMeta(pedidos, progresso({ metric: 'pedidos_pelo_link', realized: 2, situation: 'abaixo' })).realizado).toBe('Até 06/12: 2, abaixo do ritmo da meta.');
    expect(linhaDaMeta(META, progresso({ realized: null, situation: null, to: null, reason: 'plano_sem_dia_completo' })).realizado).toBe('O realizado aparece depois do primeiro dia do plano.');
    expect(linhaDaMeta(META, progresso({ realized: null, situation: null, reason: 'sem_posts_com_numeros' })).realizado).toBe('Ainda sem post com números no período.');
    expect(linhaDaMeta(META, progresso({ realized: null, situation: null, reason: 'motivo_novo' })).realizado).toBe('O realizado ainda não tem conta.');
    expect(metaNaLinha(null)).toBe('');
    expect(metaNaLinha(META)).toBe(' Meta: 3,6 envios e salvos por mil alcançados.');
  });

  it('o resumo do calendário mostra a meta e o realizado; o cartão do aprovado, a meta; sem meta, nada muda', () => {
    const comMeta = calendario({ ...detalhe({ status: 'aprovado', approved_at: local(2026, 11, 28, 10, 31), goal: META }), goal_progress: progresso() });
    expect(comMeta).toContain('data-p47-meta');
    expect(comMeta).toContain('<span class="p47-num-o">Meta</span><span class="p47-num-v">3,6</span><span class="p47-num-o">envios e salvos por mil alcançados (média das 4 últimas semanas antes do pedido: 3)</span><span class="p47-num-o">Até 06/12: 3,2, abaixo da meta.</span></li>');
    const proposto = calendario(detalhe({ goal: META }));
    expect(proposto).toContain('data-p47-meta');
    expect(proposto).not.toContain('Até 06/12');
    expect(calendario(detalhe())).not.toContain('data-p47-meta');
    const aprovado = cartao(lista([plano({ status: 'aprovado', approved_at: local(2026, 11, 28, 10, 31), goal: META })]));
    expect(aprovado).toContain('Meta: 3,6 envios e salvos por mil alcançados.');
    expect(cartao(lista([plano({ status: 'aprovado', approved_at: local(2026, 11, 28, 10, 31) })]))).not.toContain('Meta:');
  });
});

describe('a subtela', () => {
  it('o calendário tem título na trilha e os modos Lite e Pro, com a permissão de ver a Agenda', () => {
    expect(tituloDa('/agenda/plano')).toBe('Agenda · Calendário de conteúdo');
    expect(temModos('/agenda/plano', (p) => p === 'campanhas.ver')).toBe(true);
    expect(temModos('/agenda/plano', () => false)).toBe(false);
    expect(temModos('/agenda', (p) => p === 'campanhas.ver')).toBe(false);
  });
});
