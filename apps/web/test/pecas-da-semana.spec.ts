import type { BrandPhoto, ContentPlan, ContentPlanItem, ContentPlanPiece, ContentPlanWeek, PostChannelResponse, PostResponse } from '@liame/contracts';
import { createElement, createRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CalendarioConteudo } from '@/components/plano-conteudo/calendario-conteudo';
import { GavetaFotoQueChegou } from '@/components/plano-conteudo/foto-que-chegou';
import { LotesDoPlano } from '@/components/plano-conteudo/lotes-do-plano';
import { PecasDaSemana } from '@/components/plano-conteudo/pecas-da-semana';
import {
  avisoDoOutroTexto,
  barradaPor,
  corpoDoLote,
  diasDaSemana,
  enderecoDasPecas,
  erroDaFoto,
  erroDoLote,
  erroDoOutroTexto,
  fotoDoItem,
  fraseDoOutroTexto,
  fotoServe,
  fotosQueServem,
  fraseDaSemana,
  juntarSemanas,
  motivoDaPeca,
  notasDaPeca,
  numeroDaSemana,
  pecaAprovavel,
  pecaComOutroTexto,
  pecasDoLote,
  prazoDaFoto,
  semanaPreparando,
  semanasDasPecas,
  situacaoDaPeca,
  situacaoDoLote,
} from '@/components/plano-conteudo/pecas-textos';
import { temModos, tituloDa } from '@/components/shell/navegacao';
import type { Problema } from '@/lib/api';
import { ModoProvider } from '@/lib/modo';

// As peças da semana na tela (mockups/prototipo-plano-conteudo.html, P47 estados 18 e 19, aprovado em 28/11/2026; plano de
// conteúdo, PC6, parte 2; D-PC-3, D-PC-22, D-PC-24 e D-PC-25): a situação do lote e de cada peça, o corpo do
// `approve-batch`, cada recusa na peça certa, "Marcar a foto que chegou", quem vê cada botão (V128) e os estados. O
// servidor decide; aqui, o que a tela escreve com as respostas. As horas saem do relógio local (V113): o arquivo passa
// também com `TZ=UTC`.

const local = (a: number, m: number, d: number, h = 12, min = 0) => new Date(a, m - 1, d, h, min).toISOString();
const AGORA = new Date(2026, 10, 28, 21, 50);
const HOJE = '2026-11-28';
const MARCA = '0190d2b0-0000-7000-8000-000000000050';
const PLANO = '0190d2b0-0000-7000-8000-000000000070';
const id = (n: number) => `0190d2b0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const HASH = (c: string) => c.repeat(64);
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
    status: 'aprovado',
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

const FACHADA = 'Fachada à noite com o letreiro aceso';
const ITENS = [
  item(1, '2026-11-30', '18:00', 'carrossel', { idea: 'Monte o seu TRIO' }),
  item(2, '2026-11-30', '19:30', 'story'),
  item(3, '2026-12-02', '18:00', 'foto', { photo_id: null, photo_to_produce: { what: FACHADA, format: 'foto', due: '2026-11-29' } }),
  item(4, '2026-12-03', '18:00', 'reels', { photo_id: null, photo_to_produce: { what: 'Batata de perto', format: 'video', due: '2026-11-29' } }),
  item(5, '2026-12-04', '18:30', 'foto'),
  item(6, '2026-12-05', '12:00', 'foto', { photo_id: null, photo_to_produce: { what: 'O balcão cheio', format: 'foto', due: '2026-11-29' } }),
  item(7, '2026-12-06', '17:30', 'foto'),
];
const PECAS = [
  pronta(1, '2026-11-30', '18:00', 'carrossel', 'aguardando_aprovacao', { idea: 'Monte o seu TRIO' }),
  pronta(2, '2026-11-30', '19:30', 'story'),
  peca(3, '2026-12-02', '18:00', 'foto', { status: 'esperando_foto', reason: 'foto_a_produzir', photo_due_at: local(2026, 11, 29, 14, 0) }),
  peca(4, '2026-12-03', '18:00', 'reels', { status: 'fora', reason: 'sem_video_que_sirva' }),
  peca(5, '2026-12-04', '18:30', 'foto', { status: 'barrada', reason: 'conferencia', notes: ['regras_da_marca'] }),
  pronta(6, '2026-12-05', '12:00', 'foto', 'aprovada', { notes: ['outra_foto'] }),
  pronta(7, '2026-12-06', '17:30', 'foto', 'cancelada'),
];
function semana(extra: Partial<ContentPlanWeek> = {}, pecas = PECAS): ContentPlanWeek {
  return { start: '2026-11-30', end: '2026-12-06', status: 'preparando', first: true, opens_at: local(2026, 11, 28, 10, 31), arrived_at: local(2026, 11, 28, 21, 40), pieces: pecas, ...extra };
}

function foto(n: number, extra: Partial<BrandPhoto> = {}): BrandPhoto {
  return {
    id: id(900 + n),
    brand_id: MARCA,
    product: `Produto ${n}`,
    description: '',
    width: 1080,
    height: 1350,
    bytes: 400_000,
    orientation: 'vertical',
    narrow_for_instagram: false,
    instagram_crop: 'nenhum',
    uploaded_at: local(2026, 11, 20, 9),
    uploaded_by: null,
    url: `https://imagens.exemplo/f${n}.jpg`,
    thumbnail_url: `https://imagens.exemplo/f${n}-mini.jpg`,
    urls_expire_at: local(2026, 11, 28, 22),
    kind: 'foto_produto',
    ...extra,
  } as BrandPhoto;
}
const F0 = foto(0);
const F1 = foto(1);
const VIDEO = foto(2, { kind: 'video', product: 'Batata' });
const FOTOS = new Map([F0, F1, VIDEO].map((f) => [f.id, f]));

function canal(c: 'instagram' | 'facebook', texto: string): PostChannelResponse {
  return {
    channel: c,
    account_id: id(c === 'instagram' ? 61 : 62),
    account_name: c === 'instagram' ? '@misterburgers' : 'Mister Burgers',
    text: texto,
    status: 'aguardando',
    permalink: null,
    error: null,
    published_at: null,
    removed_at: null,
    metrics: null,
    metrics_status: null,
    metrics_read_at: null,
    retry_until: null,
  };
}
function post(n: number, extra: Partial<PostResponse> = {}): PostResponse {
  return {
    id: id(200 + n),
    brand_id: MARCA,
    kind: 'post',
    photo_id: F1.id,
    crop_pos: null,
    publish_at: local(2026, 11, 30, 18),
    action_id: id(300 + n),
    status: 'esperando_aprovacao',
    created_at: local(2026, 11, 28, 21, 40),
    channels: [canal('instagram', `Texto do Instagram ${n}. Peça pelo link da bio.`), canal('facebook', `Texto da Página ${n}.`)],
    removal: null,
    link: null,
    ...extra,
  };
}
const POSTS = new Map<string, PostResponse>([
  [id(201), post(1, { media: 'carrossel', carousel_aspect: '4:5', items: [{ position: 1, photo_id: F1.id, crop_pos: null }, { position: 2, photo_id: F0.id, crop_pos: null }] })],
  [id(202), post(2, { format: 'story', channels: [canal('instagram', '')] })],
  [id(206), post(6, { status: 'agendado' })],
  [id(207), post(7, { status: 'recusado' })],
]);

type PropsDaPagina = Parameters<typeof PecasDaSemana>[0];
const pagina = (extra: Partial<PropsDaPagina> = {}) =>
  sem(
    renderToStaticMarkup(
      createElement(PecasDaSemana, {
        plano: plano(),
        situacaoDoPlano: 'aprovado',
        itens: new Map(ITENS.map((i) => [i.id, i])),
        semana: semana(),
        numero: 1,
        posts: { tipo: 'ok', mapa: POSTS },
        fotos: FOTOS,
        agora: AGORA,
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
        ...extra,
      }),
    ),
  );
const conta = (html: string, trecho: string) => html.split(trecho).length - 1;
/** Os rótulos e as descrições que apontam para um id que não está no desenho (V101). */
function alvosQueFaltam(html: string): string[] {
  const ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]!));
  const alvos = [...html.matchAll(/ (?:for|aria-describedby|aria-labelledby|aria-controls)="([^"]+)"/g)].flatMap((m) => m[1]!.split(' '));
  return alvos.filter((a) => !ids.has(a));
}

describe('as semanas e as horas', () => {
  it('as semanas de segunda a domingo, como o servidor: o número, os dias no plano e o endereço', () => {
    const p = plano({ from: '2026-12-03', to: '2026-12-31' });
    expect(semanasDasPecas(p)).toEqual(['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28']);
    expect(numeroDaSemana(p, '2026-12-07')).toBe(2);
    expect(numeroDaSemana(p, '2026-12-08')).toBe(0);
    expect(diasDaSemana(p, '2026-11-30').texto).toBe('03/12 a 06/12');
    expect(diasDaSemana(p, '2026-12-28').texto).toBe('28/12 a 31/12');
    expect(diasDaSemana(plano(), '2026-11-30').texto).toBe('30/11 a 06/12');
    expect(semanasDasPecas(plano())).toHaveLength(4);
    expect(enderecoDasPecas(PLANO, '2026-11-30')).toBe(`/agenda/pecas?plano=${PLANO}&semana=2026-11-30`);
  });

  it('o prazo da "Foto a produzir": o começo do dia do lote é o fim da véspera; na semana da aprovação, a véspera do item às 14h (D-PC-24)', () => {
    expect(prazoDaFoto(local(2026, 11, 25, 0, 0))).toBe('ter 24/11, até 23:59');
    expect(prazoDaFoto(local(2026, 11, 29, 14, 0))).toBe('dom 29/11, até 14:00');
  });
});

describe('a peça em palavras', () => {
  const ctx = { podeAprovar: true, abre: local(2026, 12, 2, 0, 0), agora: AGORA, oQue: FACHADA };

  it('antes de a semana abrir, preparando, esperando a foto (com o prazo) e o vídeo do Reels', () => {
    expect(situacaoDaPeca(peca(9, '2026-12-08', '18:00', 'foto'), ctx)).toEqual({ rotulo: 'No plano', classe: 'st--espera', texto: 'A peça chega com o lote, quarta, 02/12, às 00:00.', fim: false });
    expect(situacaoDaPeca(peca(9, '2026-12-08', '18:00', 'foto', { status: 'esperando', reason: 'ia_desligada' }), ctx).texto).toBe('O Social media está preparando esta peça. A IA está desligada ou no limite agora: a peça espera.');
    expect(situacaoDaPeca(PECAS[2]!, ctx)).toEqual({
      rotulo: 'Espera a foto',
      classe: 'st--aguardando',
      texto: `Falta a foto: ${FACHADA}, prazo dom 29/11, até 14:00. A peça entra sozinha no lote quando ela chegar.`,
      fim: false,
    });
    const reels = situacaoDaPeca(peca(4, '2026-12-03', '18:00', 'reels', { status: 'esperando_foto', photo_due_at: local(2026, 11, 29, 14, 0) }), { ...ctx, oQue: 'Batata de perto' });
    expect(reels.rotulo).toBe('Espera o vídeo');
    expect(reels.texto).toBe('Falta o vídeo: Batata de perto, prazo dom 29/11, até 14:00. A peça entra sozinha no lote quando ele chegar.');
  });

  it('pronta, pela situação do pedido em Aprovações; quem não aprova lê "espera a aprovação" (V128)', () => {
    expect(situacaoDaPeca(PECAS[0]!, ctx)).toMatchObject({ rotulo: 'Espera a sua aprovação', classe: 'st--aguardando', texto: 'Sai seg 30/11, às 18:00, uma vez só, depois de aprovada.' });
    expect(situacaoDaPeca(PECAS[0]!, { ...ctx, podeAprovar: false }).rotulo).toBe('Espera a aprovação');
    expect(situacaoDaPeca(PECAS[5]!, ctx)).toMatchObject({ rotulo: 'Aprovada', classe: 'st--concluido', texto: 'Sai sáb 05/12, às 12:00.', fim: false });
    expect(situacaoDaPeca(PECAS[6]!, ctx)).toMatchObject({ rotulo: 'Tirada: não sai', fim: true });
    expect(situacaoDaPeca(pronta(8, '2026-12-01', '18:00', 'foto', 'executada'), ctx).rotulo).toBe('Saiu');
    expect(situacaoDaPeca(pronta(8, '2026-12-01', '18:00', 'foto', 'executando'), ctx).rotulo).toBe('Publicando');
    expect(situacaoDaPeca(pronta(8, '2026-12-01', '18:00', 'foto', 'expirada'), ctx)).toMatchObject({ rotulo: 'Não saiu', texto: 'Ninguém aprovou até a hora.', fim: true });
    expect(situacaoDaPeca(pronta(8, '2026-12-01', '18:00', 'foto', 'falhou'), ctx)).toMatchObject({ rotulo: 'Não saiu', fim: true });
  });

  it('fora, barrada e falhou, com o motivo em palavras (o código fica fora da tela)', () => {
    expect(situacaoDaPeca(PECAS[3]!, ctx)).toMatchObject({ rotulo: 'Fora do lote', texto: 'O vídeo a produzir não chegou no prazo, e nenhum vídeo de Fotos serve ao item.', fim: true });
    expect(situacaoDaPeca(PECAS[4]!, ctx)).toMatchObject({ rotulo: 'Barrada', classe: 'st--perigo', texto: 'A conferência barrou o texto: dizia o que Minha marca pede para nunca dizer. A peça não sai.' });
    expect(situacaoDaPeca(peca(8, '2026-12-01', '18:00', 'foto', { status: 'falhou', reason: 'ia_fora_do_ar' }), ctx).texto).toBe('A IA não respondeu depois de 3 tentativas. O item não sai.');
    expect(situacaoDaPeca(peca(8, '2026-12-01', '18:00', 'foto', { status: 'fora', reason: 'motivo_novo' }), ctx).texto).toBe('O item saiu do lote e não sai.');
    expect(barradaPor(['politica_da_empresa', 'numeros'])).toBe('A conferência barrou o texto: a política da empresa não deixa o Social media pedir este post e trazia um número que não está no item nem em Minha marca. A peça não sai.');
    expect(barradaPor([])).toBe('A conferência barrou o texto. A peça não sai.');
    expect(motivoDaPeca('hora_passou')).toBe('A hora do item passou antes de a peça ficar pronta.');
    expect(motivoDaPeca(null)).toBeNull();
    expect(motivoDaPeca('outro')).toBeNull();
    // PC12, parte 1: o Reels montado com fotos (a espera, o limite do dia e a montagem que não deu) tem a frase própria.
    expect(['video_montando', 'limite_de_videos', 'montagem_nao_deu'].map(motivoDaPeca)).toEqual([
      'O Liame está montando o vídeo do Reels com as fotos do produto.',
      'O limite de vídeos montados de hoje acabou: o vídeo do Reels é montado amanhã.',
      'Não deu para montar o vídeo do Reels com as fotos, e nenhum vídeo de Fotos serve ao item.',
    ]);
  });

  it('o que mudou na peça: a outra foto e o carrossel que virou foto (na barrada, as notas são o que barrou)', () => {
    expect(notasDaPeca(PECAS[5]!)).toEqual(['A foto a produzir não chegou no prazo: a peça usa outra de Fotos.']);
    expect(notasDaPeca(pronta(8, '2026-12-01', '18:00', 'carrossel', 'aguardando_aprovacao', { notes: ['virou_foto'] }))).toEqual(['Faltaram fotos do mesmo produto em Fotos: o carrossel saiu como foto.']);
    expect(notasDaPeca(PECAS[4]!)).toEqual([]);
    // O Story sem o texto na imagem (PC19): a conferência barrou ou a IA não respondeu; sai só com a foto.
    expect(notasDaPeca(pronta(9, '2026-12-01', '12:00', 'story', 'aguardando_aprovacao', { notes: ['story_sem_texto'] }))).toEqual([
      'O texto na imagem ficou de fora (a conferência barrou ou a IA não respondeu): o Story sai só com a foto.',
    ]);
  });
});

describe('o lote', () => {
  const ctx = { podeAprovar: true, agora: AGORA };

  it('chegou, com as peças que esperam a aprovação e a foto que falta; quem não aprova lê "a aprovação" (V128)', () => {
    expect(situacaoDoLote(semana(), ctx)).toEqual({ rotulo: 'Chegou', classe: 'st--aguardando', linhas: ['Chegou hoje, às 21:40', '2 peças esperam a sua aprovação', '1 espera a foto'], esperam: 2, chegou: true });
    expect(situacaoDoLote(semana(), { ...ctx, podeAprovar: false }).linhas[1]).toBe('2 peças esperam a aprovação');
  });

  it('esperando (a abrir), preparando, aprovado, nada sai, descartado e a semana sem itens', () => {
    expect(situacaoDoLote(semana({ status: 'a_abrir', arrived_at: null, opens_at: local(2026, 12, 2, 0, 0) }, [peca(9, '2026-12-08', '18:00', 'foto')]), ctx)).toMatchObject({ rotulo: 'Esperando', linhas: ['O lote chega quarta, 02/12, às 00:00'] });
    const preparando = situacaoDoLote(semana({ arrived_at: null }, [peca(1, '2026-11-30', '18:00', 'foto', { status: 'esperando' }), PECAS[1]!]), ctx);
    expect(preparando).toMatchObject({ rotulo: 'Preparando', classe: 'st--info', chegou: false });
    expect(preparando.linhas).toEqual(['O Social media está preparando 1 peça', '1 peça já espera a sua aprovação']);
    expect(situacaoDoLote(semana({ status: 'pronta' }, [PECAS[5]!, pronta(8, '2026-12-01', '18:00', 'foto', 'executada')]), ctx)).toMatchObject({ rotulo: 'Aprovado', classe: 'st--concluido', linhas: ['2 peças aprovadas'] });
    expect(situacaoDoLote(semana({ status: 'pronta' }, [PECAS[3]!, PECAS[6]!]), ctx)).toMatchObject({ rotulo: 'Nada sai', linhas: ['Chegou hoje, às 21:40', 'Nenhuma peça desta semana vai sair'] });
    expect(situacaoDoLote(semana({ status: 'descartada' }), ctx)).toMatchObject({ rotulo: 'Descartado', esperam: 0 });
    expect(situacaoDoLote(semana({}, []), ctx).rotulo).toBe('Sem itens');
  });

  it('a frase do topo e quando a página lê de novo (só com peça sendo preparada; V135)', () => {
    expect(fraseDaSemana(semana(), AGORA)).toBe('Preparadas pelo Social media a partir do calendário aprovado. O lote chegou hoje, às 21:40. A semana começava em menos de 5 dias quando o calendário foi aprovado: o lote veio em até 24 horas.');
    expect(fraseDaSemana(semana({ status: 'a_abrir', first: false, arrived_at: null, opens_at: local(2026, 12, 2, 0, 0) }), AGORA)).toBe('O lote desta semana chega quarta, 02/12, às 00:00, 5 dias antes dela. Até lá, cada item fica no plano.');
    expect(fraseDaSemana(semana({ arrived_at: null, first: false }), AGORA)).toBe('O Social media está preparando as peças a partir do calendário aprovado. Esta página lê de novo sozinha.');
    expect(semanaPreparando(semana())).toBe(false);
    expect(semanaPreparando(semana({ arrived_at: null }))).toBe(true);
    expect(semanaPreparando(semana({}, [peca(1, '2026-11-30', '18:00', 'foto', { status: 'esperando' })]))).toBe(true);
    expect(semanaPreparando(semana({ status: 'descartada', arrived_at: null }))).toBe(false);
  });

  it('o corpo do approve-batch: as marcadas que entram, na ordem, cada uma com o hash do pedido, e a prova', () => {
    expect(PECAS.filter(pecaAprovavel).map((p) => p.item_id)).toEqual([id(101), id(102)]);
    expect(pecaAprovavel(pronta(8, '2026-12-01', '18:00', 'foto', 'aguardando_aprovacao', { request: { id: id(308), status: 'aguardando_aprovacao', plan_hash: null } }))).toBe(false);
    const todas = pecasDoLote(semana(), new Set());
    expect(corpoDoLote(todas, { code: '123456' })).toEqual({ items: [{ id: id(301), plan_hash: HASH('1') }, { id: id(302), plan_hash: HASH('2') }], code: '123456' });
    const sem2 = pecasDoLote(semana(), new Set([id(102)]));
    const passkey = { challenge_id: id(5), response: { id: 'x' } };
    expect(corpoDoLote(sem2, { passkey })).toEqual({ items: [{ id: id(301), plan_hash: HASH('1') }], passkey });
    // A peça sem a prévia na tela não entra (a pessoa aprova o que viu).
    expect(pecasDoLote(semana(), new Set(), (p) => p.item_id !== id(101)).map((p) => p.item_id)).toEqual([id(102)]);
  });

  it('o lote recusado volta a cada peça pelo caminho items.<posição>; o código errado vai ao campo; o 5xx leva o rastreio', () => {
    const enviadas = pecasDoLote(semana(), new Set());
    const e = erroDoLote(problema(409, 'lote-recusado', 'Um pedido do lote não pode ser aprovado assim', { errors: [{ path: 'items.1', message: 'não espera mais aprovação' }] }), enviadas);
    expect(e.porPeca).toEqual({ [id(102)]: 'Não entrou no lote: não espera mais aprovação.' });
    expect(e.texto).toBe('Nenhuma peça foi aprovada: uma peça não pode entrar no lote, e o código não foi usado. O motivo está em cada uma: desmarque e aprove de novo.');
    expect(e).toMatchObject({ noCodigo: false, reler: true });
    const duas = erroDoLote(problema(409, 'lote-recusado', 'x', { errors: [{ path: 'items.0', message: 'o pedido mudou depois que você abriu: confira o plano novo' }, { path: 'items.1', message: 'precisa também do dono: aprove este pedido sozinho' }] }), enviadas);
    expect(duas.texto).toContain('2 peças não podem entrar no lote');
    expect(duas.porPeca[id(101)]).toBe('Não entrou no lote: o pedido mudou depois que você abriu: confira o plano novo.');
    expect(erroDoLote(problema(401, 'codigo-invalido', 'Confira o código'), enviadas)).toMatchObject({ noCodigo: true, texto: 'Código incorreto ou já usado. Espere o próximo código do app e tente de novo.', porPeca: {} });
    expect(erroDoLote(problema(500, 'erro-interno', 'Erro do Liame.', { trace_id: 'abc123' }), enviadas).texto).toBe('Erro do Liame. Código de rastreio: abc123');
  });
});

describe('a foto que chegou', () => {
  it('a mídia que serve a cada formato, como o servidor: o Reels pede vídeo; a foto e o carrossel, foto; o Story, os dois', () => {
    expect(fotoServe('reels', VIDEO)).toBe(true);
    expect(fotoServe('reels', F1)).toBe(false);
    expect(fotoServe('foto', VIDEO)).toBe(false);
    expect(fotoServe('carrossel', { kind: undefined })).toBe(true);
    expect(fotoServe('story', VIDEO)).toBe(true);
    expect(fotoServe('foto', { kind: 'outro' })).toBe(false);
    expect(fotosQueServem([F0, VIDEO, F1], 'foto').map((f) => f.id)).toEqual([F0.id, F1.id]);
  });

  it('a "Foto a produzir" pela peça: falta (com o prazo de agora), chegou, outra foto, o item que saiu e a peça pronta', () => {
    expect(fotoDoItem(PECAS[2]!)).toEqual({ estado: 'falta', prazo: 'dom 29/11, até 14:00', podeMarcar: true });
    expect(fotoDoItem(peca(3, '2026-12-02', '18:00', 'foto', { status: 'esperando', produced_photo_id: F1.id }))).toEqual({ estado: 'chegou', texto: 'Chegou em Fotos e está ligada ao item.' });
    expect(fotoDoItem(PECAS[5]!)).toMatchObject({ estado: 'outra', texto: 'Não chegou no prazo: a peça usa outra de Fotos.' });
    expect(fotoDoItem(peca(3, '2026-12-02', '18:00', 'foto', { status: 'fora', reason: 'sem_foto_que_sirva' }))).toEqual({
      estado: 'saiu',
      texto: 'A foto a produzir não chegou no prazo, e nenhuma foto de Fotos serve ao item. O item saiu do lote.',
    });
    expect(fotoDoItem(pronta(3, '2026-12-02', '18:00', 'foto'))).toMatchObject({ estado: 'pronta' });
  });

  it('a recusa diz o que houve e se a página lê de novo; a semana devolvida entra no lugar da mesma', () => {
    expect(erroDaFoto(problema(409, 'peca-ja-feita', 'A peça já ficou pronta.'))).toEqual({ texto: 'A peça já ficou pronta.', reler: true });
    expect(erroDaFoto(problema(422, 'foto-nao-serve', 'O Reels pede um vídeo.'))).toEqual({ texto: 'O Reels pede um vídeo.', reler: false });
    const w2 = semana({ start: '2026-12-07', end: '2026-12-13', pieces: [] });
    const nova = semana({ status: 'pronta' });
    expect(juntarSemanas([semana(), w2], [nova]).map((w) => w.status)).toEqual(['pronta', 'preparando']);
  });
});

describe('a página das peças', () => {
  it('quem aprova: o cabeçalho, as peças com a prévia, as marcas ligadas aos rótulos e a aprovação com o código (V101)', () => {
    const html = pagina();
    expect(html).toContain('<h1 id="h-pecas" tabindex="-1">Peças da semana 1 · 30/11 a 06/12</h1>');
    expect(html).toContain('O lote chegou hoje, às 21:40.');
    expect(html).toContain('<span class="dot"></span>Espera a sua aprovação');
    expect(html).toContain('href="#p47-lote-aprovar">Ir para a aprovação</a>');
    expect(html).toContain('7 peças');
    expect(html).toContain('Chegou hoje, às 21:40 · 2 peças esperam a sua aprovação · 1 espera a foto. Cada peça com a prévia de cada canal, como sai: marque as que vão no lote.');
    // As duas que esperam a aprovação: a marca no lote (com o rótulo ligado), "Ver em Aprovações" e "Tirar".
    expect(html).toContain(`<label class="p47-peca-marca" for="p47-marca-${id(101)}"><input type="checkbox" id="p47-marca-${id(101)}" checked=""/>`);
    expect(conta(html, 'class="p47-peca-marca"')).toBe(2);
    expect(conta(html, 'data-p47-peca-tirar=')).toBe(2);
    expect(html).toContain(`href="/aprovacoes?pedido=${id(301)}"`);
    expect(html).toContain('No lote<span class="sr-only"> a peça de seg 30/11, 18:00</span>');
    // A prévia: o texto de cada canal e o carrossel com a contagem.
    expect(html).toContain('Texto do Instagram 1. Peça pelo link da bio.');
    expect(html).toContain('1/2');
    // Cada situação.
    expect(html).toContain(`Falta a foto: ${FACHADA}, prazo dom 29/11, até 14:00. A peça entra sozinha no lote quando ela chegar.`);
    expect(html).toContain(`data-p47-foto="${id(103)}"`);
    expect(html).toContain('Marcar a foto que chegou');
    expect(html).toContain('Fora do lote');
    expect(html).toContain('A conferência barrou o texto: dizia o que Minha marca pede para nunca dizer. A peça não sai.');
    expect(html).toContain('Sai sáb 05/12, às 12:00.');
    expect(html).toContain('A foto a produzir não chegou no prazo: a peça usa outra de Fotos.');
    expect(html).toContain('Tirada: não sai');
    expect(conta(html, 'p47-peca p47-peca--fim')).toBe(3);
    // A aprovação do lote.
    expect(html).toContain('<h3 id="p47-lote-apr-t">Aprovar 2 peças da semana 1</h3>');
    expect(html).toContain('Cada peça sai na hora marcada dela, uma vez só. A que espera a foto chega depois, sozinha. O que não for aprovado até a hora não sai.');
    expect(html).toContain('<label for="p47-lote-cod">Código do app</label>');
    expect(html).toContain('Aprovar com o código');
    expect(html).not.toContain('Aprovar com a chave de acesso');
    expect(alvosQueFaltam(html)).toEqual([]);
    expect(html).not.toMatch(/undefined|NaN|\[object Object\]/);
  });

  it('com a chave de acesso ela vem primeiro; sem app e sem chave, o caminho para Segurança da conta; a desmarcada continua esperando', () => {
    const comChave = pagina({ temChave: true });
    expect(comChave).toContain('Aprovar com a chave de acesso');
    expect(comChave).toContain('<label for="p47-lote-cod">Ou o código do app</label>');
    const semNada = pagina({ temApp: false, temChave: false });
    expect(semNada).toContain('Para aprovar, ative o app autenticador ou crie uma chave de acesso em <a href="/seguranca">Segurança da conta</a>.');
    expect(semNada).not.toContain('p47-lote-cod');
    const uma = pagina({ desmarcadas: new Set([id(102)]) });
    expect(uma).toContain('Aprovar 1 peça da semana 1');
    expect(uma).toContain('A desmarcada continua esperando, aqui e em Aprovações.');
    expect(uma).toContain(`id="p47-marca-${id(102)}"/>`);
    expect(uma).toContain('>Marcar todas</button>');
    const nenhuma = pagina({ desmarcadas: new Set([id(101), id(102)]) });
    expect(nenhuma).toContain('Nenhuma peça marcada');
    expect(nenhuma).toContain('Marque as peças que vão no lote.');
    expect(pagina()).toContain('Desmarcar todas');
  });

  it('tirar com a confirmação na linha; a recusa de uma peça fica nela, ligada à marca e ao "Tirar"', () => {
    const confirma = pagina({ confirmandoTirar: id(101) });
    expect(confirma).toContain('Tirar esta peça? Ela não sai, e o pedido dela sai de Aprovações.');
    expect(confirma).toContain('Tirar a peça');
    expect(conta(confirma, 'data-p47-peca-tirar=')).toBe(1);
    const comErro = pagina({ errosDasPecas: { [id(102)]: 'Não entrou no lote: não espera mais aprovação.' } });
    expect(comErro).toContain(`<p class="campo-erro" id="p47-peca-erro-${id(102)}" role="alert">Não entrou no lote: não espera mais aprovação.</p>`);
    expect(conta(comErro, `aria-describedby="p47-peca-erro-${id(102)}"`)).toBe(2);
    expect(alvosQueFaltam(comErro)).toEqual([]);
  });

  it('quem não aprova lê quem decide; quem só vê não marca a foto (D-PC-19, V128)', () => {
    const cria = pagina({ podeAprovar: false });
    expect(cria).toContain('Você vê as peças, mas não aprova');
    expect(cria).toContain('Quem aprova os posts aprova o lote, com a chave de acesso ou o código do app. Você marca a foto que chegou para a &quot;Foto a produzir&quot;.');
    expect(cria).toContain('<span class="dot"></span>Espera a aprovação');
    expect(cria).not.toContain('p47-peca-marca');
    expect(cria).not.toContain('data-p47-peca-tirar');
    expect(cria).not.toContain('p47-lote-aprovar"');
    expect(cria).toContain('Marcar a foto que chegou');
    const ve = pagina({ podeAprovar: false, podeOperar: false });
    expect(ve).not.toContain('Marcar a foto que chegou');
    expect(ve).not.toContain('Você marca a foto');
  });

  it('o plano que saiu de aprovado, as peças sendo preparadas, a prévia lendo e a que não abriu', () => {
    const fim = pagina({ situacaoDoPlano: 'encerrado' });
    expect(fim).toContain('O plano terminou');
    expect(fim).toContain('As peças ficam aqui para consulta. Nenhuma é aprovada nem tirada por aqui.');
    expect(fim).not.toContain('p47-peca-marca');
    expect(fim).not.toContain('Marcar a foto que chegou');
    expect(pagina({ semana: semana({ arrived_at: null }) })).toContain('O Social media está preparando as peças');
    const lendo = pagina({ posts: { tipo: 'carregando' } });
    // As duas que esperam e a aprovada mostram a prévia; a tirada, não.
    expect(conta(lendo, 'Abrindo a prévia…')).toBe(3);
    expect(lendo).not.toContain('p47-lote-aprovar"');
    const falhou = pagina({ posts: { tipo: 'erro', problema: problema(500, 'erro', 'Não conseguimos agora.') } });
    expect(falhou).toContain('Não deu para abrir a prévia das peças');
    expect(falhou).toContain('Sem a prévia, as peças não entram no lote.');
    expect(falhou).toContain('Tentar de novo');
    expect(falhou).not.toContain('p47-peca-marca');
    const semPost = pagina({ posts: { tipo: 'ok', mapa: new Map([...POSTS].filter(([k]) => k !== id(201))) } });
    expect(semPost).toContain('A prévia desta peça não veio com a semana da Agenda.');
    expect(conta(semPost, 'class="p47-peca-marca"')).toBe(1);
  });

  it('a semana que ainda não abriu e a semana sem itens', () => {
    const aAbrir = pagina({ numero: 2, semana: semana({ start: '2026-12-07', end: '2026-12-13', status: 'a_abrir', first: false, arrived_at: null, opens_at: local(2026, 12, 2, 0, 0) }, [peca(9, '2026-12-08', '18:00', 'foto')]) });
    expect(aAbrir).toContain('Peças da semana 2 · 07/12 a 13/12');
    expect(aAbrir).toContain('O lote desta semana chega quarta, 02/12, às 00:00, 5 dias antes dela.');
    expect(aAbrir).toContain('No plano');
    expect(aAbrir).not.toContain('Ir para a aprovação');
    expect(pagina({ semana: semana({}, []) })).toContain('Nenhum item do calendário nesta semana.');
  });
});

describe('"Outro texto" na peça (P47; D-PC-23)', () => {
  it('a mesma regra do servidor: a peça pronta que espera a aprovação, fora do Story, com troca sobrando', () => {
    const daFoto = pronta(5, '2026-12-04', '18:30', 'foto');
    expect(pecaComOutroTexto(daFoto, 0)).toBe(true);
    expect(pecaComOutroTexto(daFoto, 19)).toBe(true);
    expect(pecaComOutroTexto(daFoto, 20)).toBe(false);
    expect(pecaComOutroTexto(pronta(2, '2026-11-30', '19:30', 'story'), 0)).toBe(false);
    expect(pecaComOutroTexto(pronta(6, '2026-12-05', '12:00', 'foto', 'aprovada'), 0)).toBe(false);
    expect(pecaComOutroTexto(peca(5, '2026-12-04', '18:30', 'foto', { status: 'esperando' }), 0)).toBe(false);
  });

  it('a confirmação diz que o texto de agora sai e quantas trocas já foram; o aviso, as de depois; a recusa e quando ler de novo', () => {
    expect(fraseDoOutroTexto(3)).toBe(
      'Pedir outro texto ao Social media? O texto de agora sai, também o que foi editado à mão, e a peça volta para a aprovação quando o novo ficar pronto. Conta como uma troca deste plano (usadas: 3 de 20).',
    );
    expect(avisoDoOutroTexto(4)).toBe('Outro texto pedido. A peça volta para a aprovação quando o Social media terminar. Trocas usadas neste plano: 4 de 20.');
    for (const code of ['peca-aprovada', 'peca-nao-pronta', 'peca-sem-texto', 'trocas-esgotadas', 'item-fora', 'plano-nao-editavel']) {
      expect(erroDoOutroTexto(problema(409, code, 'Mudou.'))).toEqual({ texto: 'Mudou.', reler: true });
    }
    expect(erroDoOutroTexto(problema(500, 'erro', 'Não conseguimos agora.', { trace_id: 'abc123' }))).toEqual({ texto: 'Não conseguimos agora. Código de rastreio: abc123', reler: false });
    expect(erroDoOutroTexto(problema(403, 'sem-permissao', 'Sem permissão.')).reler).toBe(false);
  });

  it('o botão só na peça que aceita, para quem cria post, no aprovado e no que espera a aprovação única; a confirmação na linha e a recusa na peça', () => {
    const html = pagina();
    // Das quatro prontas: o carrossel que espera a aprovação; o Story, a aprovada e a tirada, não.
    expect(conta(html, 'data-p47-peca-outro=')).toBe(1);
    expect(html).toContain(`data-p47-peca-outro="${id(101)}"`);
    expect(html).toContain('Outro texto<span class="sr-only"> a peça de seg 30/11, 18:00</span>');
    // Quem cria post e não aprova também pede; quem só vê, não; o plano que saiu de aprovado, não; as trocas acabadas, não.
    expect(conta(pagina({ podeAprovar: false }), 'data-p47-peca-outro=')).toBe(1);
    expect(pagina({ podeOperar: false })).not.toContain('data-p47-peca-outro');
    expect(pagina({ situacaoDoPlano: 'encerrado' })).not.toContain('data-p47-peca-outro');
    expect(pagina({ plano: plano({ swaps_used: 20 }) })).not.toContain('data-p47-peca-outro');
    expect(conta(pagina({ situacaoDoPlano: 'proposto' }), 'data-p47-peca-outro=')).toBe(1);
    // A confirmação na linha, com as trocas usadas; o botão sai do lugar dela.
    const confirma = pagina({ plano: plano({ swaps_used: 3 }), confirmandoOutro: id(101) });
    expect(confirma).toContain('Conta como uma troca deste plano (usadas: 3 de 20).');
    expect(confirma).toContain('>Pedir outro texto</button>');
    expect(confirma).toContain('>Manter este</button>');
    expect(confirma).not.toContain('data-p47-peca-outro');
    expect(pagina({ confirmandoOutro: id(101), ocupado: `outro:${id(101)}` })).toContain('aria-busy="true">Pedindo…</button>');
    // A recusa fica na peça, ligada ao botão.
    const comErro = pagina({ errosDasPecas: { [id(101)]: 'A peça aprovada não muda por aqui.' } });
    expect(comErro).toContain(`data-p47-peca-outro="${id(101)}" aria-describedby="p47-peca-erro-${id(101)}"`);
    expect(alvosQueFaltam(comErro)).toEqual([]);
    expect(html).not.toMatch(/undefined|NaN|\[object Object\]/);
  });
});

describe('o calendário aprovado', () => {
  const detalhe = { plan: plano(), items: ITENS, content_hash: HASH('a') };
  const pecas = { tipo: 'ok' as const, r: { plan_id: PLANO, plan_status: 'aprovado', weeks: [semana(), semana({ start: '2026-12-07', end: '2026-12-13', status: 'a_abrir', first: false, arrived_at: null, opens_at: local(2026, 12, 2, 0, 0) }, [peca(9, '2026-12-08', '18:00', 'foto')])], generated_at: AGORA.toISOString() } };
  const calendario = (extra: Partial<Parameters<typeof CalendarioConteudo>[0]> = {}) =>
    sem(
      renderToStaticMarkup(
        createElement(ModoProvider, {
          inicial: 'lite',
          children: createElement(CalendarioConteudo, {
            d: detalhe,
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
            pecas,
            aoTentarPecas: nada,
            marcandoFoto: null,
            aoMarcarFoto: nada,
            ...extra,
          }),
        }),
      ),
    );

  it('cada semana com a situação do lote e o caminho para as peças', () => {
    const html = calendario();
    expect(html).toContain('As peças, semana a semana');
    expect(html).toContain('<b>Semana 1 · 30/11 a 06/12</b><span class="st st--aguardando">Chegou</span>');
    expect(html).toContain('Chegou hoje, às 21:40 · 2 peças esperam a sua aprovação · 1 espera a foto.');
    expect(html).toContain(`class="btn btn--sm btn--primary" data-p47-lote="2026-11-30" href="/agenda/pecas?plano=${PLANO}&amp;semana=2026-11-30"`);
    expect(html).not.toContain('<div class="p47-prod-acoes"></div>');
    expect(html).toContain('<b>Semana 2 · 07/12 a 13/12</b><span class="st st--espera">Esperando</span>');
    expect(html).toContain('O lote chega quarta, 02/12, às 00:00.');
    expect(html).toContain('Ver as peças<span class="sr-only"> da semana 2</span>');
  });

  it('"Foto a produzir" pela peça: falta com o prazo de agora e "Marcar a foto que chegou", o vídeo que saiu e a outra foto', () => {
    const html = calendario();
    expect(html).toContain('Quando ela chegar em Fotos, marque aqui: a peça entra no lote sozinha.');
    expect(html).toContain('Prazo: <b>dom 29/11, até 14:00</b>');
    expect(html).toContain(`data-p47-foto="${id(103)}"`);
    expect(html).toContain('Marcar a foto que chegou<span class="sr-only"> para o item de qua 02/12, 18:00</span>');
    expect(html).toContain('O vídeo a produzir não chegou no prazo, e nenhum vídeo de Fotos serve ao item. O item saiu do lote.');
    expect(html).toContain('Não chegou no prazo: a peça usa outra de Fotos.');
    expect(conta(html, 'data-p47-foto=')).toBe(1);
    const chegou = calendario({ pecas: { ...pecas, r: { ...pecas.r, weeks: [semana({}, PECAS.map((p) => (p.item_id === id(103) ? { ...p, status: 'esperando', produced_photo_id: F1.id } : p)))] } } });
    expect(chegou).toContain(`<span class="st st--concluido" tabindex="-1" data-p47-chegou="${id(103)}"><span class="dot"></span>Chegou</span>`);
    expect(chegou).not.toContain(`data-p47-foto="${id(103)}"`);
  });

  it('a "Foto a produzir" que falta leva ao pedido em Fotos › A produzir, para quem vê Fotos (PC3, parte 2)', () => {
    const html = calendario({ podeVerFotos: true });
    expect(html).toContain(`<a class="p47-link" data-p47-a-produzir="${id(103)}" href="/fotos?marca=${MARCA}&amp;aba=produzir&amp;pedido=${id(103)}">Ver em Fotos › A produzir`);
    // Só na que falta: a que saiu do lote e a que usou outra de Fotos não têm mais pedido.
    expect(conta(html, 'data-p47-a-produzir=')).toBe(1);
    expect(calendario()).not.toContain('data-p47-a-produzir=');
    const proposto = calendario({ podeVerFotos: true, d: { ...detalhe, plan: plano({ status: 'proposto', approved_at: null }) }, pecas: null });
    expect(proposto).not.toContain('data-p47-a-produzir=');
  });

  it('quem não cria post não marca a foto; o calendário que espera a aprovação não tem os lotes; a leitura que falhou', () => {
    expect(calendario({ podeOperar: false })).not.toContain('data-p47-foto=');
    const proposto = calendario({ d: { ...detalhe, plan: plano({ status: 'proposto', approved_at: null }) }, pecas: null });
    expect(proposto).not.toContain('As peças, semana a semana');
    expect(proposto).not.toContain('data-p47-foto=');
    expect(calendario({ pecas: { tipo: 'carregando' } })).toContain('Lendo as peças…');
    const erro = calendario({ pecas: { tipo: 'erro', problema: problema(500, 'erro', 'Não conseguimos agora.') } });
    expect(erro).toContain('Não deu para ler as peças');
    expect(erro).toContain('Tentar de novo');
  });

  it('os lotes sozinhos: quem não aprova lê "a aprovação" e o botão não vem destacado', () => {
    const html = sem(renderToStaticMarkup(createElement(LotesDoPlano, { plano: plano(), carga: pecas, podeAprovar: false, agora: AGORA, aoTentar: nada })));
    expect(html).toContain('2 peças esperam a aprovação');
    expect(html).not.toContain('btn--primary');
  });
});

describe('a gaveta da foto que chegou', () => {
  const gaveta = (i: ContentPlanItem, fotos: Parameters<typeof GavetaFotoQueChegou>[0]['fotos'], extra: Partial<Parameters<typeof GavetaFotoQueChegou>[0]> = {}) =>
    sem(renderToStaticMarkup(createElement(GavetaFotoQueChegou, { item: i, fotos, ocupado: false, erro: null, aoFechar: () => false, aoTentar: nada, aoMarcar: async () => true, ...extra })));

  it('só as fotos que servem ao item, com o nome de cada uma e o grupo com o rótulo; o Reels só com os vídeos', () => {
    const html = gaveta(ITENS[2]!, { tipo: 'ok', fotos: [F0, VIDEO, F1], ligadas: true });
    expect(html).toContain('Marcar a foto que chegou');
    expect(html).toContain(`Para Foto de qua 02/12, 18:00: ${FACHADA}`);
    expect(conta(html, 'data-p47-foto-op=')).toBe(2);
    expect(html).not.toContain(`data-p47-foto-op="${VIDEO.id}"`);
    expect(html).toContain('aria-label="Produto 0"');
    expect(html).toContain('Marcar esta foto');
    expect(alvosQueFaltam(html)).toEqual([]);
    const reels = gaveta(ITENS[3]!, { tipo: 'ok', fotos: [F0, VIDEO, F1], ligadas: true });
    expect(reels).toContain('Marcar o vídeo que chegou');
    expect(conta(reels, 'data-p47-foto-op=')).toBe(1);
    expect(reels).toContain('Marcar este vídeo');
  });

  it('abrindo, sem permissão, a leitura que falhou, as Fotos desligadas, nenhuma que sirva e a recusa do servidor', () => {
    expect(gaveta(ITENS[2]!, { tipo: 'carregando' })).toContain('Abrindo as Fotos…');
    expect(gaveta(ITENS[2]!, { tipo: 'sem-permissao' })).toContain('Escolher a foto pede ver as Fotos');
    const erro = gaveta(ITENS[2]!, { tipo: 'erro', problema: problema(500, 'erro', 'Não conseguimos agora.') });
    expect(erro).toContain('As Fotos não abriram agora.');
    expect(erro).toContain('Tentar de novo');
    expect(gaveta(ITENS[2]!, { tipo: 'ok', fotos: [], ligadas: false })).toContain('As Fotos não estão ligadas para esta empresa');
    const vazio = gaveta(ITENS[3]!, { tipo: 'ok', fotos: [F0], ligadas: true });
    expect(vazio).toContain('Nenhum vídeo pronto em Fotos serve a este Reels. Envie o vídeo em Fotos e volte aqui.');
    expect(vazio).toContain('href="/fotos"');
    expect(vazio).not.toContain('Marcar este vídeo');
    expect(gaveta(ITENS[2]!, { tipo: 'ok', fotos: [F0], ligadas: true }, { erro: 'A foto não está nas Fotos desta marca.' })).toContain('role="alert" tabindex="-1">A foto não está nas Fotos desta marca.</p>');
  });
});

describe('a subtela', () => {
  it('as peças têm título na trilha e não têm Lite e Pro', () => {
    expect(tituloDa('/agenda/pecas')).toBe('Agenda · Peças da semana');
    expect(temModos('/agenda/pecas', () => true)).toBe(false);
  });
});
