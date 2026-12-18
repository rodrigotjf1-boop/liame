import type { BrandPhoto, ContentPlan, ContentPlanDetailResponse, ContentPlanItem, ContentPlanPiece, ContentPlanWeek, PostChannelResponse, PostResponse } from '@liame/contracts';
import { createElement, createRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MarcadoComoIa, SeloDeIa } from '@/components/agenda/marca-de-ia';
import { FOTO_EDITADA_NO_INSTAGRAM, fraseDaMarcaDeIa, nomeDaMidiaDeIa } from '@/components/agenda/marca-de-ia-textos';
import { AprovarEAgendar } from '@/components/plano-conteudo/aprovar-e-agendar';
import { CalendarioConteudo } from '@/components/plano-conteudo/calendario-conteudo';
import { GavetaDoItem } from '@/components/plano-conteudo/gaveta-do-item';
import { PecaDaSemana } from '@/components/plano-conteudo/peca-da-semana';
import { PreviaDoItem } from '@/components/plano-conteudo/previa-do-item';
import { custoDeIa } from '@/components/plano-conteudo/textos';
import {
  avisoDoOriginal,
  custoDoItem,
  erroDoUsarOriginal,
  fonteDoPorque,
  fraseDoOriginal,
  midiaDeIaDoItem,
  objetivoDoItem,
  ORIGINAL_SAIU,
  oQueFoiFeito,
  oQueOPlanoCobre,
  origemDoItem,
  partesDaOrigem,
} from '@/components/plano-conteudo/ver-e-analisar';
import type { Problema } from '@/lib/api';
import { ModoProvider } from '@/lib/modo';

// A PC15, parte 1, na tela (§18.6 e L3 do `plano-conteudo.md`; o P51 aprovado em 04/12/2026): a marca de IA (o selo e
// "Marcado como IA no Instagram") no item do calendário, na gaveta, na peça, no "Aprovar e agendar" e em Aprovações (o
// teste de Aprovações fica em `carrossel-na-tela.spec.ts`); "Usar o original" pela edição; e "Ver" e "Analisar" por código
// (a prévia, o original ao lado, o que foi feito, "Por que este item?", o objetivo, o custo e "O que o plano cobre"). O
// servidor diz a mídia de IA (`ai_media`); aqui, o que a tela escreve com ela.

const id = (n: number) => `0190d2b0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const local = (a: number, m: number, d: number, h = 12, min = 0) => new Date(a, m - 1, d, h, min).toISOString();
const AGORA = new Date(2026, 11, 1, 10, 0);
const HOJE = '2026-12-01';
const MARCA = id(50);
const NBSP = String.fromCharCode(160);
const sem = (s: string) => s.replaceAll(NBSP, ' ');
const texto = (html: string) => sem(html.replace(/<[^>]+>/g, ''));
const nada = () => {};

function plano(extra: Partial<ContentPlan> = {}): ContentPlan {
  return {
    id: id(70),
    brand_id: MARCA,
    unit_id: null,
    status: 'proposto',
    from: '2026-11-30',
    to: '2026-12-27',
    objective: 'produto',
    highlight: null,
    channels: ['instagram', 'pagina'],
    mix: { reels: 2, carrossel: 2, foto: 2, story: 2 },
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

const AJUSTADA = id(901);
const ORIGINAL = id(900);
const IA: NonNullable<ContentPlanItem['ai_media']> = { kind: 'ajustada', photo_id: AJUSTADA, original_id: ORIGINAL, options: { light: true, background: false, framing: '1:1' }, prompt: 'Mais luz no balcão' };

function item(n: number, format: string, extra: Partial<ContentPlanItem> = {}): ContentPlanItem {
  return {
    id: id(100 + n),
    position: n,
    day: '2026-12-01',
    time: '18:00',
    format,
    pillar: 'produto',
    metric: 'envios',
    photo_id: id(950 + n),
    photo_to_produce: null,
    template: null,
    idea: `Ideia ${n}`,
    cta: null,
    link_url: null,
    product_code: null,
    date_ref: null,
    why: `Teve 18,8 envios por mil alcançados (${n})`,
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

function peca(n: number, format: string, extra: Partial<ContentPlanPiece> = {}): ContentPlanPiece {
  return {
    item_id: id(100 + n),
    day: '2026-12-01',
    time: '18:00',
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
const postDaPeca = (n: number, format: string, ai?: string): NonNullable<ContentPlanPiece['post']> => ({
  id: id(200 + n),
  media: format === 'carrossel' ? 'carrossel' : format === 'reels' ? 'video' : 'foto',
  format: format === 'story' ? 'story' : 'post',
  photo_id: AJUSTADA,
  publish_at: local(2026, 12, 1, 18),
  ...(ai ? { ai_media: ai } : {}),
});

function foto(fid: string, o: Partial<BrandPhoto> = {}): BrandPhoto {
  return {
    id: fid,
    brand_id: MARCA,
    product: 'TRIO 08',
    description: '',
    width: 1080,
    height: 1080,
    bytes: 400_000,
    orientation: 'quadrada',
    narrow_for_instagram: false,
    instagram_crop: 'nenhum',
    uploaded_at: local(2026, 11, 1, 9),
    uploaded_by: null,
    url: `https://imagens.exemplo/${fid}.jpg`,
    thumbnail_url: `https://imagens.exemplo/${fid}-mini.jpg`,
    urls_expire_at: local(2026, 12, 1, 11),
    ...o,
  } as BrandPhoto;
}

function canal(c: 'instagram' | 'facebook'): PostChannelResponse {
  return {
    channel: c,
    account_id: id(c === 'instagram' ? 61 : 62),
    account_name: c === 'instagram' ? '@misterburgers' : 'Mister Burgers',
    text: 'O TRIO 08 do jeito da casa. Peça pelo link da bio.',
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

function post(extra: Partial<PostResponse> = {}): PostResponse {
  return {
    id: id(201),
    brand_id: MARCA,
    kind: 'post',
    media: 'foto',
    photo_id: AJUSTADA,
    crop_pos: null,
    publish_at: local(2026, 12, 1, 18),
    action_id: id(500),
    status: 'esperando_aprovacao',
    created_at: local(2026, 12, 1, 9),
    channels: [canal('instagram')],
    removal: null,
    link: null,
    ai_media: 'ajustada',
    ...extra,
  } as PostResponse;
}

function alvosQueFaltam(html: string): string[] {
  const ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]!));
  const alvos = [...html.matchAll(/ (?:for|aria-describedby|aria-labelledby|aria-controls)="([^"]+)"/g)].flatMap((m) => m[1]!.split(' '));
  return alvos.filter((a) => !ids.has(a));
}

const problema = (status: number, code: string, detail: string, extra: Partial<Problema> = {}): Problema => ({ status, code, title: 'Recusado', detail, ...extra });

describe('a marca de IA: o nome e a frase (L3, D-PC-77)', () => {
  it('o selo pelo que o servidor diz; a frase do carrossel e a do conteúdo só ajustado; a Página sem marca', () => {
    expect(nomeDaMidiaDeIa('ajustada')).toBe('Ajustado com IA');
    expect(nomeDaMidiaDeIa('criada')).toBe('Criado com IA');
    // A lista do servidor pode crescer: o que a tela não conhece ainda é de IA.
    expect(nomeDaMidiaDeIa('outra_coisa')).toBe('Feito com IA');
    expect(fraseDaMarcaDeIa({ midia: 'ajustada', carrossel: false })).toBe(
      'O post sai com a marca de IA da Meta. No conteúdo só ajustado, a Meta mostra o “AI info” no menu do post, não em cima dele. Desde 02/12/2026, o conteúdo de IA realista sem a marca sai das recomendações. Na Página do Facebook, o Liame não manda a marca: lá, quem marca é a detecção da Meta.',
    );
    const car = fraseDaMarcaDeIa({ midia: 'criada', carrossel: true });
    expect(car).toContain('O post sai com a marca de IA da Meta, que no carrossel vale para o post inteiro.');
    expect(car).not.toContain('AI info');
    expect(FOTO_EDITADA_NO_INSTAGRAM).toContain('sai marcado como IA');
    const selo = renderToStaticMarkup(createElement(SeloDeIa, { midia: 'ajustada' }));
    expect(selo).toMatch(/^<span class="st st--ia" data-ia-selo="ajustada"><svg[^>]*>.*<\/svg>Ajustado com IA<\/span>$/);
    const frase = texto(renderToStaticMarkup(createElement(MarcadoComoIa, { midia: 'ajustada' })));
    expect(frase.startsWith('Marcado como IA no Instagram. O post sai com a marca de IA da Meta.')).toBe(true);
  });

  it('a mídia de IA do item: a da foto do item primeiro; sem ela, a do post da peça (capa, carrossel, vídeo montado)', () => {
    expect(midiaDeIaDoItem(item(1, 'foto', { ai_media: IA }), null)).toBe('ajustada');
    expect(midiaDeIaDoItem(item(1, 'reels'), peca(1, 'reels', { post: postDaPeca(1, 'reels', 'ajustada') }))).toBe('ajustada');
    expect(midiaDeIaDoItem(item(1, 'foto'), peca(1, 'foto', { post: postDaPeca(1, 'foto') }))).toBeNull();
    expect(midiaDeIaDoItem(item(1, 'foto'), null)).toBeNull();
  });
});

describe('a origem do material e "O que o plano cobre" (§18.6, por código)', () => {
  it('cada item numa origem: IA, a pedir, montado e da marca', () => {
    expect(origemDoItem(item(1, 'foto', { ai_media: IA }))).toBe('ajustado');
    expect(origemDoItem(item(1, 'foto', { ai_media: { ...IA, kind: 'criada' } }))).toBe('criado');
    // A criada pelo plano (PC20) entrou sozinha no item: a foto do item é a mídia da criação.
    const criada = { media_id: id(777) } as NonNullable<ContentPlanItem['ai_create']>;
    expect(origemDoItem(item(1, 'story', { photo_id: id(777), ai_create: criada }))).toBe('criado');
    expect(origemDoItem(item(1, 'story', { photo_id: id(951), ai_create: criada }))).toBe('marca');
    const produzir = { what: 'O TRIO 08 na bandeja', format: 'foto', due: '2026-12-03' } as NonNullable<ContentPlanItem['photo_to_produce']>;
    expect(origemDoItem(item(1, 'foto', { photo_id: null, photo_to_produce: produzir }))).toBe('falta');
    // A foto que chegou deixa de faltar.
    expect(origemDoItem(item(1, 'foto', { photo_id: null, photo_to_produce: produzir }), peca(1, 'foto', { produced_photo_id: id(960) }))).toBe('marca');
    expect(origemDoItem(item(1, 'carrossel'))).toBe('montado');
    expect(origemDoItem(item(1, 'reels', { template: 'montagem' }))).toBe('montado');
    expect(origemDoItem(item(1, 'reels'), peca(1, 'reels', { notes: ['video_trechos'] }))).toBe('montado');
    expect(origemDoItem(item(1, 'reels'))).toBe('marca');
    expect(origemDoItem(item(1, 'story'))).toBe('marca');
    expect(partesDaOrigem({ marca: 3, montado: 1, ajustado: 2, criado: 0, falta: 1 })).toBe('3 da marca · 1 montada pelo Liame · 2 ajustadas com IA · 1 a pedir');
  });

  it('conta os itens que vão sair: objetivo e métricas, origem, formatos, produtos (com o nome) e datas na ordem', () => {
    const itens = [
      item(1, 'reels', { product_code: '108', metric: 'pedidos' }),
      item(2, 'carrossel', { product_code: '108' }),
      item(3, 'foto', { ai_media: IA, product_code: '201', date_ref: 'liame:2026-12-25:Natal' }),
      item(4, 'story', { date_ref: 'pulso:2026-12-05:Dia de pagamento' }),
      item(5, 'foto', { status: 'tirado', product_code: '999' }),
    ];
    const c = oQueOPlanoCobre(itens, null, { objective: 'produto' }, new Map([['108', 'TRIO 08']]));
    expect(c.total).toBe(4);
    expect(c.objetivo).toEqual({
      nome: 'Divulgar um produto',
      mede: 'pedidos e receita pelo link e pelo cupom, no caixa do Regem',
      metricas: [
        { nome: 'Envios por mil alcançados', n: 3 },
        { nome: 'Pedidos pelo link do perfil e pelo cupom', n: 1 },
      ],
    });
    expect(c.origem).toEqual({ marca: 2, montado: 1, ajustado: 1, criado: 0, falta: 0 });
    expect(c.formatos.map((f) => [f.nome, f.n, partesDaOrigem(f.origem)])).toEqual([
      ['Reels', 1, '1 da marca'],
      ['Carrossel', 1, '1 montada pelo Liame'],
      ['Foto', 1, '1 ajustada com IA'],
      ['Story', 1, '1 da marca'],
    ]);
    expect(c.produtos).toEqual([
      { nome: 'TRIO 08 (código 108 no Regem)', n: 2 },
      { nome: 'Código 201 no Regem', n: 1 },
    ]);
    expect(c.semProduto).toBe(1);
    expect(c.datas.map((d) => sem(d.texto))).toEqual(['Dia de pagamento, sáb 05/12 (Pulso)', 'Natal, sex 25/12 (calendário comercial)']);
  });
});

describe('a gaveta do item: o que foi feito, o porquê, o objetivo e o custo', () => {
  it('o que foi feito em palavras simples e onde está a original', () => {
    expect(oQueFoiFeito(IA)).toEqual(['A IA ajustou a foto: luz e enquadramento 1:1.', 'O pedido escrito: “Mais luz no balcão”.', 'Quem ajustou conferiu, em Fotos, que o produto continua igual.']);
    expect(oQueFoiFeito({ ...IA, options: { light: false, background: false, framing: 'original' }, prompt: 'Fundo de madeira' })[0]).toBe('A IA ajustou a foto só pelo pedido escrito.');
    expect(fraseDoOriginal(IA)).toBe('A foto original continua em Fotos: com ela, o post sai sem a marca de IA.');
    expect(fraseDoOriginal({ original_id: null })).toBe(ORIGINAL_SAIU);
  });

  it('o porquê com a fonte pelo código, o objetivo do plano e o custo só com o que está gravado', () => {
    const base = 'O Estrategista escreveu o porquê com o que o plano leu ao montar (o raio-x do Instagram, as vendas do Regem, as datas), e o código conferiu que cada número tem origem nesses dados.';
    expect(fonteDoPorque(item(1, 'foto'), new Map())).toBe(base);
    expect(sem(fonteDoPorque(item(1, 'foto', { product_code: '108', date_ref: 'liame:2026-12-25:Natal' }), new Map([['108', 'TRIO 08']])))).toBe(
      `${base} Neste item: as vendas do Regem (TRIO 08 (código 108 no Regem), no ranking dos produtos das 4 semanas antes do plano); a data: Natal, sex 25/12 (calendário comercial).`,
    );
    expect(objetivoDoItem(item(1, 'foto'), { objective: 'produto' })).toBe('Divulgar um produto · medido por: envios por mil alcançados');
    // "Sem custo de IA" só quando é verdade: o Story de vídeo e o texto da pessoa. O Story de foto leva o texto curto do
    // Social media na imagem desde a PC19 (ERR-320): antes da peça pronta não se sabe se ele é de foto, e não se promete nada.
    const story = custoDoItem(item(1, 'story'), null, { ai_cost_usd: 0.11 });
    expect(story.semIa).toBe(false);
    expect(sem(story.texto)).toBe(
      `A mídia é de Fotos, sem IA. No Story de foto, o texto curto na imagem é escrito pela IA (o Social media); o custo de cada texto não fica guardado no item. Montar o plano custou ${sem(custoDeIa(0.11)!)}, para o calendário inteiro.`,
    );
    expect(custoDoItem(item(1, 'story'), peca(1, 'story', { status: 'pronta', post: postDaPeca(1, 'story') }), { ai_cost_usd: null }).semIa).toBe(false);
    expect(custoDoItem(item(1, 'story'), peca(1, 'story', { status: 'pronta', post: { ...postDaPeca(1, 'story'), media: 'video' } }), { ai_cost_usd: 0.11 })).toEqual({
      semIa: true,
      texto: 'Sem custo de IA neste item. A mídia é de Fotos, sem IA. O Story de vídeo sai sem texto.',
    });
    // O Story que os Stories desligados tiraram (D-PC-95) não pediu nada à IA: aí, "sem custo" é verdade.
    expect(custoDoItem(item(1, 'story'), peca(1, 'story', { status: 'fora', reason: 'stories_desligados' }), { ai_cost_usd: 0.11 })).toEqual({
      semIa: true,
      texto: 'Sem custo de IA neste item. A mídia é de Fotos, sem IA. O Story ficou fora das peças com os Stories desligados: o texto na imagem não foi pedido à IA.',
    });
    // A mídia criada do zero para o item (PC20) gastou IA aqui e não veio de Fotos: nunca "sem custo", nem com o texto da
    // pessoa (ERR-320); o custo é o gravado no item, e a fonte, a dele.
    const criada = { media_id: id(777), cost_usd_micros: 50_000, source: 'chave' } as NonNullable<ContentPlanItem['ai_create']>;
    const comCriada = custoDoItem(item(1, 'foto', { photo_id: id(777), ai_create: criada, text_by_person: true }), null, { ai_cost_usd: 0.11 });
    expect(comCriada.semIa).toBe(false);
    expect(sem(comCriada.texto)).toBe(
      `A mídia foi criada com IA para este item, pela chave de IA da empresa: a IA da criação custou ${sem(custoDeIa(0.05)!)}, que já está no custo do plano. O texto é o seu: a peça é montada com ele, sem chamar a IA.`,
    );
    expect(custoDoItem(item(1, 'foto', { photo_id: id(777), ai_create: { ...criada, source: 'graph', cost_usd_micros: 0 } }), null, { ai_cost_usd: null })).toEqual({
      semIa: false,
      texto: 'A mídia foi criada com IA para este item, pela franquia do DMS Graph. O texto da peça é escrito pela IA (o Social media); o custo de cada texto não fica guardado no item.',
    });
    expect(custoDoItem(item(1, 'foto', { text_by_person: true, ai_media: IA }), null, { ai_cost_usd: 0.11 })).toEqual({
      semIa: true,
      texto: 'Sem custo de IA neste item. A mídia já estava em Fotos, ajustada com IA: usá-la aqui não chama a IA de novo. O texto é o seu: a peça é montada com ele, sem chamar a IA.',
    });
    const comIa = custoDoItem(item(1, 'carrossel'), null, { ai_cost_usd: 0.11 });
    expect(comIa.semIa).toBe(false);
    expect(sem(comIa.texto)).toBe(
      `A mídia é montada pelo código do Liame, sem IA. O texto da peça é escrito pela IA (o Social media); o custo de cada texto não fica guardado no item. Montar o plano custou ${sem(custoDeIa(0.11)!)}, para o calendário inteiro.`,
    );
    expect(custoDoItem(item(1, 'foto'), null, { ai_cost_usd: null }).texto).toBe('A mídia é de Fotos, sem IA. O texto da peça é escrito pela IA (o Social media); o custo de cada texto não fica guardado no item.');
  });

  it('"Usar o original": a recusa em uma frase e o aviso do que aconteceu', () => {
    const saiu = problema(422, 'edicao-barrada', 'A reconferência barrou 1 ponto; nada foi salvo.', { errors: [{ path: 'photo_id', message: ORIGINAL_SAIU }] });
    expect(erroDoUsarOriginal(saiu)).toEqual({ texto: `A reconferência barrou 1 ponto; nada foi salvo. ${ORIGINAL_SAIU}`, reler: false });
    expect(erroDoUsarOriginal(problema(409, 'plano-mudou', 'O plano mudou.'))).toEqual({
      texto: 'O calendário mudou desde que você abriu: a página leu de novo. Confira o item e use o original de novo.',
      reler: true,
    });
    expect(avisoDoOriginal({ changed: true, piece: 'refeita', unscheduled: false })).toBe(
      'A foto original voltou ao item: o post sai sem a marca de IA. Salvo e conferido de novo: R1 a R8 e a conferência do texto. O item ficou como editado por você. A peça é feita de novo pelo Social media.',
    );
    expect(avisoDoOriginal({ changed: false, piece: null, unscheduled: false })).toBe('Nada mudou: o item já estava assim.');
  });
});

describe('as telas: o selo, "Usar o original", "Ver" e "Analisar"', () => {
  const gaveta = (extra: Partial<Parameters<typeof GavetaDoItem>[0]> = {}) =>
    sem(
      renderToStaticMarkup(
        createElement(GavetaDoItem, {
          item: item(1, 'foto', { ai_media: IA }),
          plano: plano(),
          hoje: HOJE,
          nomesDosProdutos: new Map(),
          podeMexer: true,
          podeAprovar: true,
          aoFechar: nada,
          aoTrocar: nada,
          aoTirar: nada,
          aoVoltar: nada,
          peca: null,
          agora: AGORA,
          ...extra,
        }),
      ),
    );
  const decide = { decide: true, podeDecidir: true, aoEditar: nada, aoUsarOriginal: nada, podeVerFotos: true };

  it('sem a função: o selo e "Marcado como IA no Instagram" (a marca vale sempre); nada de "Ver" nem de "Usar o original"', () => {
    const html = gaveta();
    expect(html).toContain('data-ia-selo="ajustada"');
    expect(texto(html)).toContain('Marcado como IA no Instagram. O post sai com a marca de IA da Meta.');
    for (const fora of ['data-p51-g-original', 'data-p51-previa', 'data-p51-g-feito', 'data-p51-g-porque', 'data-p51-g-custo']) expect(html).not.toContain(fora);
    expect(texto(html)).toContain('Por quê: Teve 18,8 envios');
    // O item sem mídia de IA fica como antes; o tirado não leva o selo.
    const semIa = gaveta({ item: item(1, 'foto') });
    expect(semIa).not.toContain('data-ia-selo');
    expect(semIa).not.toContain('Marcado como IA');
    expect(gaveta({ item: item(1, 'foto', { ai_media: IA, status: 'tirado' }) })).not.toContain('data-ia-selo');
    // A mídia de IA do post da peça (a capa do Reels) também marca.
    expect(gaveta({ item: item(1, 'reels'), peca: peca(1, 'reels', { post: postDaPeca(1, 'reels', 'ajustada') }) })).toContain('data-ia-selo="ajustada"');
  });

  it('com a função: "Como vai sair", o que foi feito, "Por que este item?", o objetivo, o custo e "Usar o original"', () => {
    const html = gaveta(decide);
    expect(html).toMatch(/<h3 id="[^"]+-pv">Como vai sair<\/h3><p class="lite-frase">A prévia aparece quando a peça do item ficar pronta: o texto é escrito com ela.<\/p>/);
    expect(html).toContain('<li>A IA ajustou a foto: luz e enquadramento 1:1.</li><li>O pedido escrito: “Mais luz no balcão”.</li>');
    expect(html).toContain('A foto original continua em Fotos: com ela, o post sai sem a marca de IA.');
    expect(texto(html)).toContain('Por que este item? Teve 18,8 envios por mil alcançados (1)O Estrategista escreveu o porquê');
    expect(html).toContain('<dt>Objetivo</dt><dd>Divulgar um produto · medido por: envios por mil alcançados</dd>');
    expect(texto(html)).toContain('Custo: A mídia já estava em Fotos, ajustada com IA');
    expect(html).toMatch(/<button class="btn" type="button" data-p51-g-original="true" aria-describedby="([^"]+)-original"><svg[^>]*>.*?<\/svg>Usar o original<\/button>/);
    expect(alvosQueFaltam(html)).toEqual([]);
    // Com a peça pronta, a prévia abre pelo post da peça.
    expect(gaveta({ ...decide, peca: peca(1, 'foto', { status: 'pronta', post: postDaPeca(1, 'foto', 'ajustada') }) })).toContain('Abrindo a prévia…');
    // A original fora de Fotos: o botão desligado, com o motivo ligado a ele.
    const saiu = gaveta({ ...decide, item: item(1, 'foto', { ai_media: { ...IA, original_id: null } }) });
    expect(saiu).toMatch(/data-p51-g-original="true" disabled="" aria-describedby="[^"]+-original"/);
    expect(saiu).toContain(ORIGINAL_SAIU);
    expect(alvosQueFaltam(saiu)).toEqual([]);
    // A recusa do servidor fica na gaveta; o que está indo segura o botão.
    expect(gaveta({ ...decide, erroDoOriginal: `A reconferência barrou 1 ponto; nada foi salvo. ${ORIGINAL_SAIU}` })).toContain(`<p class="campo-erro" role="alert">A reconferência barrou 1 ponto; nada foi salvo. ${ORIGINAL_SAIU}</p>`);
    expect(gaveta({ ...decide, ocupado: 'original' })).toMatch(/aria-busy="true"><svg[^>]*>.*?<\/svg>Voltando ao original…<\/button>/);
    // Sem a mídia de IA, nada de "Usar o original" nem de "O que foi feito"; quem só vê não decide.
    const semIa = gaveta({ ...decide, item: item(1, 'foto') });
    expect(semIa).not.toContain('data-p51-g-original');
    expect(semIa).not.toContain('data-p51-g-feito');
    expect(semIa).toContain('data-p51-g-custo');
    expect(gaveta({ ...decide, podeDecidir: false })).not.toContain('data-p51-g-original');
  });

  it('"Como vai sair": a prévia do post, o original ao lado sem o texto, a leitura que falhou e quem não vê as Fotos', () => {
    const fotos = new Map([
      [AJUSTADA, foto(AJUSTADA)],
      [ORIGINAL, foto(ORIGINAL)],
    ]);
    const previa = (p: Parameters<typeof PreviaDoItem>[0]) => sem(renderToStaticMarkup(createElement(PreviaDoItem, p)));
    const aoLado = previa({ item: { ai_media: IA }, post: { tipo: 'ok', post: post() }, fotos, idTitulo: 't' });
    expect(aoLado).toContain('<h3 id="t">Como vai sair, com o original ao lado</h3>');
    expect(aoLado).toContain('<h4>O original</h4>');
    expect(aoLado).toContain(`src="https://imagens.exemplo/${ORIGINAL}.jpg"`);
    expect(aoLado).toContain(`src="https://imagens.exemplo/${AJUSTADA}.jpg"`);
    // O texto do post aparece uma vez só: o original mostra só a mídia.
    expect(aoLado.split('O TRIO 08 do jeito da casa.').length - 1).toBe(1);
    // A original fora da lista (apagada): só "Como vai sair".
    const semOriginal = previa({ item: { ai_media: IA }, post: { tipo: 'ok', post: post() }, fotos: new Map([[AJUSTADA, foto(AJUSTADA)]]), idTitulo: 't' });
    expect(semOriginal).toContain('<h3 id="t">Como vai sair</h3>');
    expect(semOriginal).not.toContain('O original');
    expect(previa({ item: { ai_media: null }, post: { tipo: 'erro' }, fotos: null, idTitulo: 't', aoTentarDeNovo: nada })).toContain('A prévia não abriu agora; o item não mudou. <button class="btn btn--sm" type="button">Tentar de novo</button>');
    expect(previa({ item: { ai_media: IA }, post: { tipo: 'ok', post: post() }, fotos: null, idTitulo: 't' })).toContain('A mídia não pode ser mostrada aqui: as Fotos da marca não foram lidas.');
    expect(previa({ item: { ai_media: IA }, post: { tipo: 'ok', post: post() }, fotos: 'carregando', idTitulo: 't' })).toContain('Abrindo a mídia de Fotos…');
  });

  it('o item do calendário leva o selo (do item ou do post da peça) e "O que o plano cobre" aparece só com a função', () => {
    const itens = [item(1, 'foto', { ai_media: IA, day: '2026-12-01' }), item(2, 'reels', { day: '2026-12-02', time: '19:00' }), item(3, 'story', { day: '2026-12-03' })];
    const semana: ContentPlanWeek = {
      start: '2026-11-30',
      end: '2026-12-06',
      status: 'preparando',
      first: true,
      opens_at: null,
      arrived_at: null,
      pieces: [peca(1, 'foto'), peca(2, 'reels', { day: '2026-12-02', time: '19:00', status: 'pronta', post: postDaPeca(2, 'reels', 'ajustada') }), peca(3, 'story', { day: '2026-12-03' })],
    };
    const d = (creation_ai: boolean): ContentPlanDetailResponse => ({ plan: plano(), items: itens, content_hash: 'a'.repeat(64), creation_ai });
    const calendario = (creation_ai: boolean) =>
      sem(
        renderToStaticMarkup(
          createElement(ModoProvider, {
            inicial: 'pro',
            children: createElement(CalendarioConteudo, {
              d: d(creation_ai),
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
              pecas: { tipo: 'ok', r: { plan_id: id(70), plan_status: 'proposto', weeks: [semana], generated_at: AGORA.toISOString() } },
              aprovacaoUnica: true,
            }),
          }),
        ),
      );
    const sem_ = calendario(false);
    // O selo vale com a função ligada ou não: o item 1 (a foto ajustada) e o item 2 (o post da peça com a capa ajustada).
    expect(sem_.match(/data-ia-selo="ajustada"/g)?.length).toBe(2);
    expect(sem_).not.toContain('data-p51-cobre');
    const com = calendario(true);
    expect(com).toContain('data-p51-cobre');
    expect(texto(com)).toContain('O que o plano cobreOs 3 itens que vão sair (sem os recusados), contados pelo código.');
    expect(texto(com)).toContain('Divulgar um produto: os 3 itens. Medido por pedidos e receita pelo link e pelo cupom, no caixa do Regem.');
    expect(texto(com)).toContain('1 da marca · 2 ajustadas com IA');
    expect(texto(com)).toContain('Nenhum item cita uma data.');
    expect(alvosQueFaltam(com)).toEqual([]);
  });

  it('"Aprovar e agendar" diz quantos saem marcados como IA; a peça da semana leva o selo e a frase', () => {
    const agendar = (comIa: number) =>
      sem(
        renderToStaticMarkup(
          createElement(AprovarEAgendar, {
            prontos: 3,
            fora: [],
            recusados: [],
            temApp: true,
            temChave: false,
            campoCodigo: createRef<HTMLInputElement>(),
            aoAprovar: async () => ({ ok: true as const }),
            comIa,
          }),
        ),
      );
    expect(texto(agendar(1))).toContain('Marcado como IA no Instagram: 1 de 3, os que a IA ajustou (no carrossel, a marca vale para o post inteiro).');
    expect(agendar(0)).not.toContain('data-ia-agendar');
    const pecaDaSemana = (p: PostResponse | null) =>
      sem(
        renderToStaticMarkup(
          createElement(PecaDaSemana, {
            peca: peca(1, 'foto', { status: 'pronta', post: postDaPeca(1, 'foto', p?.ai_media ?? undefined) }),
            item: item(1, 'foto'),
            post: p,
            fotos: new Map([[AJUSTADA, foto(AJUSTADA)]]),
            agora: AGORA,
            abre: null,
            podeAprovar: true,
            podeOperar: true,
            marcada: false,
            tirando: false,
            bloqueado: false,
            confirmandoTirar: false,
            erro: null,
            aoMarcar: nada,
            aoPerguntarTirar: nada,
            aoTirar: nada,
            aoDesistirTirar: nada,
            aoMarcarFoto: nada,
            aoFalharImagem: nada,
          }),
        ),
      );
    const comIa = pecaDaSemana(post());
    expect(comIa).toContain('data-ia-selo="ajustada"');
    expect(texto(comIa)).toContain('Marcado como IA no Instagram.');
    const semIa = pecaDaSemana(post({ ai_media: undefined }));
    expect(semIa).not.toContain('data-ia-selo');
  });
});
