import {
  CONTENT_MEDIA_REDO_LIMITS,
  type ContentPlan,
  type ContentPlanItem,
  type ContentPlanPiece,
  conferirPedidoDoDia,
  destinoNoPedidoDoDia,
  FOTO_EDICAO_PEDIDO_MAX,
  prontoParaFicarComAsNovas,
} from '@liame/contracts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  avisoDoFicarDoDia,
  avisoDoPedidoDoDia,
  conferirODia,
  contaDoDia,
  corpoDoDia,
  custoDoDia,
  diasComNovas,
  erroDoFicarDoDia,
  erroDoPedidoDoDia,
  fraseDosDeFora,
  limitesDoDia,
  novasDoDia,
  PARTES_DE_INICIO,
  podePedirODia,
  type PostDoDia,
  postDoPedidoDoDia,
  quemRefaz,
  tetoDoPedidoDoDia,
  versoesDoItem,
} from '@/components/plano-conteudo/alteracao-do-dia-textos';
import { tentativaDaAlteracao } from '@/components/plano-conteudo/alteracao-textos';
import { DialogoAlterarDia } from '@/components/plano-conteudo/dialogo-alterar-dia';
import { GavetaDoItem } from '@/components/plano-conteudo/gaveta-do-item';
import type { SituacaoDoGraph } from '@/components/plano-conteudo/ia-na-midia-textos';
import type { Problema } from '@/lib/api';

// "Pedir alteração do dia" na tela (PC21, parte 2; P51 v3, aprovado pelo dono em 14/12/2026; §19.7; D-PC-94): o post lido do
// item e da peça como o servidor lê as colunas (V74), quem entra e quem fica de fora pela régua do contrato, o dia que pode
// receber o pedido, o teto do pedido com a imagem marcada, o corpo e a chave da tentativa (V149), o custo e os limites, os
// avisos e as recusas, o "Ficar com as novas (N)" (a régua do contrato, com 2 ou mais por dia), o diálogo e a parte "O dia"
// da gaveta.

const id = (n: number) => `0190d2b0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const NBSP = String.fromCharCode(160);
const sem = (s: string) => s.replaceAll(NBSP, ' ');
const nada = () => {};
const DIA = '2026-12-24';
const GRAPH_OK: SituacaoDoGraph = {
  enabled: true,
  link: { account_name: 'Mister Burgers', connected_at: '2026-12-01T12:00:00.000Z', connected_by: 'Rodrigo', permissions: ['editar_imagem'], last_used_at: null },
  quota: { used: 8, total: 30 },
};

function plano(extra: Partial<ContentPlan> = {}): ContentPlan {
  return {
    id: id(70),
    brand_id: id(50),
    unit_id: null,
    status: 'proposto',
    from: '2026-12-21',
    to: '2026-12-27',
    objective: 'produto',
    highlight: null,
    channels: ['instagram'],
    mix: { reels: 0, carrossel: 0, foto: 2, story: 3 },
    daily_cap: { feed: 2, stories: 3, feed_gap_min: 180 },
    goal: null,
    material_choice: 'montar_e_pedir',
    mix_changes: [],
    summary: null,
    swaps_used: 0,
    ai_cost_usd: 0.03,
    error: null,
    requested_by: 'Rodrigo',
    approved_at: null,
    created_at: '2026-12-20T13:00:00.000Z',
    ai_level: 'ajustes',
    ai_media_requests_used: 3,
    ...extra,
  };
}

function item(n: number, extra: Partial<ContentPlanItem> = {}): ContentPlanItem {
  return {
    id: id(100 + n),
    position: n,
    day: DIA,
    time: '18:00',
    format: 'foto',
    pillar: 'produto',
    metric: 'envios',
    photo_id: id(900 + n),
    photo_to_produce: null,
    template: null,
    idea: `A ideia ${n}`,
    cta: null,
    link_url: null,
    product_code: null,
    date_ref: null,
    why: 'Teve 18,8 envios por mil alcançados',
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

function peca(i: ContentPlanItem, extra: Partial<ContentPlanPiece> = {}): ContentPlanPiece {
  return {
    item_id: i.id,
    day: i.day,
    time: i.time,
    format: i.format,
    idea: i.idea,
    status: 'pronta',
    reason: null,
    notes: [],
    photo_due_at: null,
    produced_photo_id: null,
    post: { id: id(800), media: 'foto', format: 'post', photo_id: i.photo_id, publish_at: `${i.day}T21:00:00.000Z` },
    request: { id: id(700), status: 'aguardando_aprovacao', plan_hash: null },
    scheduled_at: null,
    pre_publish_check: null,
    ...extra,
  };
}

const post = (i: ContentPlanItem, p: ContentPlanPiece | null = peca(i), pl: ContentPlan = plano()): PostDoDia => ({ item: i, post: postDoPedidoDoDia(i, p, pl) });
const problema = (extra: Partial<Problema>): Problema => ({ status: 409, code: 'x', title: 'Recusado', ...extra });

/** Os alvos de `for`, `aria-describedby`, `aria-labelledby` e `aria-controls` que não existem na página (V101). */
function alvosQueFaltam(html: string): string[] {
  const ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]!));
  const alvos = [...html.matchAll(/ (?:for|aria-describedby|aria-labelledby|aria-controls)="([^"]+)"/g)].flatMap((m) => m[1]!.split(' '));
  return alvos.filter((a) => !ids.has(a));
}

describe('"Pedir alteração do dia": o post como o servidor lê e quem entra', () => {
  it('o post do item e da peça: cada campo da régua do servidor', () => {
    const base = postDoPedidoDoDia(item(1), peca(item(1)), plano());
    expect(base).toEqual({ tirado: false, saindo: false, criando: false, semMidia: false, alteracaoAberta: false, pedidosUsados: 0, textoRefazivel: true, midiaRefazivel: true });
    expect(postDoPedidoDoDia(item(1, { status: 'tirado' }), null, plano()).tirado).toBe(true);
    // Saindo: o pedido de publicar executando ou executado; o aprovado (agendado) ainda pode ser refeito.
    for (const [s, v] of [['executando', true], ['executada', true], ['aprovada', false]] as const) {
      expect(postDoPedidoDoDia(item(1), peca(item(1), { request: { id: id(700), status: s, plan_hash: null } }), plano()).saindo).toBe(v);
    }
    const criando = item(1, {
      ai_create: { status: 'fazendo', reason: null, kind: 'imagem', provider: 'openai', model: null, size: null, seconds: null, request: null, media_id: null, cost_usd_micros: 0, explanation: null, compliance: [], requests_used: 1 },
    });
    expect(postDoPedidoDoDia(criando, null, plano()).criando).toBe(true);
    // Sem mídia: nem a foto do item nem a que chegou para a "Foto a produzir".
    expect(postDoPedidoDoDia(item(1, { photo_id: null }), null, plano()).semMidia).toBe(true);
    expect(postDoPedidoDoDia(item(1, { photo_id: null }), peca(item(1), { produced_photo_id: id(990) }), plano()).semMidia).toBe(false);
    // A alteração aberta: o pedido, a troca pedida ou esperando a escolha, a IA na foto e a versão nova da foto.
    const work = (status: string, candidate_id: string | null = null) => ({ ai_work: { status, reason: null, explanation: null, steps: [], compliance: [], request: null, candidate_id, requests_used: 2 } });
    expect(postDoPedidoDoDia(item(1, { change: { to: 'social', request: 'x', state: 'falhou', previous_text: null, new_text: null } }), null, plano()).alteracaoAberta).toBe(true);
    expect(postDoPedidoDoDia(item(1, { alternatives_status: 'pedido' }), null, plano()).alteracaoAberta).toBe(true);
    expect(postDoPedidoDoDia(item(1, { alternatives_status: 'pronto' }), null, plano()).alteracaoAberta).toBe(true);
    expect(postDoPedidoDoDia(item(1, { alternatives_status: 'falhou' }), null, plano()).alteracaoAberta).toBe(false);
    expect(postDoPedidoDoDia(item(1, work('na_fila')), null, plano()).alteracaoAberta).toBe(true);
    expect(postDoPedidoDoDia(item(1, work('feita', id(991))), null, plano()).alteracaoAberta).toBe(true);
    expect(postDoPedidoDoDia(item(1, work('feita')), null, plano()).alteracaoAberta).toBe(false);
    // Os pedidos usados: o contador do item, senão o do trabalho da IA.
    expect(postDoPedidoDoDia(item(1, { ai_requests_used: 4 }), null, plano()).pedidosUsados).toBe(4);
    expect(postDoPedidoDoDia(item(1, work('feita')), null, plano()).pedidosUsados).toBe(2);
    // O texto: fora do Story, com a peça pronta e o post; sem a peça lida, não entra.
    expect(postDoPedidoDoDia(item(1, { format: 'story' }), peca(item(1)), plano()).textoRefazivel).toBe(false);
    expect(postDoPedidoDoDia(item(1), peca(item(1), { status: 'esperando' }), plano()).textoRefazivel).toBe(false);
    expect(postDoPedidoDoDia(item(1), null, plano()).textoRefazivel).toBe(false);
    // A imagem: o nível "Ajustes com IA" (o do item vence o do plano), o formato com ajuste e a foto.
    expect(postDoPedidoDoDia(item(1, { ai_level: 'originais' }), null, plano()).midiaRefazivel).toBe(false);
    expect(postDoPedidoDoDia(item(1, { ai_level: 'ajustes' }), null, plano({ ai_level: 'originais' })).midiaRefazivel).toBe(true);
    expect(postDoPedidoDoDia(item(1, { format: 'reels' }), null, plano()).midiaRefazivel).toBe(false);
    expect(postDoPedidoDoDia(item(1, { photo_id: null }), null, plano()).midiaRefazivel).toBe(false);
  });

  it('quem entra e quem fica de fora, na ordem da hora, pela régua do contrato; a ideia vai sozinha', () => {
    const a = item(1, { time: '12:00' });
    const b = item(2, { time: '18:00', format: 'story' });
    const c = item(3, { time: '20:00', photo_id: null });
    const t = item(4, { time: '09:00', status: 'tirado' });
    const posts = [post(c), post(b), post(a), post(t)];
    const conta = contaDoDia(posts, PARTES_DE_INICIO);
    expect(conta.entram.map((x) => [x.item.time, x.to])).toEqual([
      ['12:00', ['social', 'criativo']],
      ['18:00', ['criativo']],
    ]);
    expect(conta.fora.map((x) => [x.item.time, x.reason])).toEqual([
      ['09:00', 'recusado'],
      ['20:00', 'espera_material'],
    ]);
    // A mesma decisão da função do contrato, post a post (V74).
    for (const p of posts) {
      const d = destinoNoPedidoDoDia(p.post, PARTES_DE_INICIO);
      expect(conta.entram.some((x) => x.item.id === p.item.id)).toBe(d.ok);
    }
    expect(contaDoDia(posts, { idea: true, text: false, media: false }).entram.map((x) => x.to)).toEqual([['estrategista'], ['estrategista']]);
    expect(contaDoDia([post(b)], { idea: false, text: true, media: false }).fora.map((x) => x.reason)).toEqual(['nada_a_refazer']);
  });

  it('o dia pode receber o pedido: um post com o texto ou a imagem, ou com a ideia no proposto; nunca com o plano nos 40', () => {
    const soIdeia = post(item(1, { ai_level: 'originais' }), peca(item(1), { status: 'esperando' }));
    expect(podePedirODia([soIdeia], plano())).toBe(true);
    expect(podePedirODia([soIdeia], plano({ status: 'aprovado' }))).toBe(false);
    expect(podePedirODia([post(item(1))], plano({ status: 'aprovado' }))).toBe(true);
    expect(podePedirODia([post(item(1))], plano({ ai_media_requests_used: CONTENT_MEDIA_REDO_LIMITS.plan }))).toBe(false);
    expect(podePedirODia([post(item(1, { status: 'tirado' }))], plano())).toBe(false);
    expect(podePedirODia([], plano())).toBe(false);
  });
});

describe('"Pedir alteração do dia": o que a tela manda e confere', () => {
  it('o teto do pedido: 200 letras com a imagem marcada, 300 sem; a conferência é a do contrato, no campo dela', () => {
    expect(tetoDoPedidoDoDia(PARTES_DE_INICIO)).toBe(FOTO_EDICAO_PEDIDO_MAX);
    expect(tetoDoPedidoDoDia({ idea: false, text: true, media: false })).toBe(300);
    expect(conferirODia('  ', PARTES_DE_INICIO)).toEqual({ request: conferirPedidoDoDia('', PARTES_DE_INICIO)!.frase });
    expect(Object.keys(conferirODia('Mais caloroso', { idea: false, text: false, media: false }))).toEqual(['parts']);
    expect(Object.keys(conferirODia('Mais caloroso', { idea: true, text: true, media: false }))).toEqual(['parts']);
    expect(Object.keys(conferirODia('x'.repeat(201), PARTES_DE_INICIO))).toEqual(['request']);
    expect(conferirODia('x'.repeat(201), { idea: false, text: true, media: false })).toEqual({});
    expect(conferirODia('Mais luz e fundo de madeira clara', PARTES_DE_INICIO)).toEqual({});
  });

  it('o corpo sem espaços nas pontas e a chave da tentativa pelo dia (V149)', () => {
    const corpo = corpoDoDia(DIA, '  O dia mais caloroso  ', PARTES_DE_INICIO);
    expect(corpo).toEqual({ day: DIA, request: 'O dia mais caloroso', parts: { idea: false, text: true, media: true } });
    let n = 0;
    const nova = () => `k${++n}`;
    const t1 = tentativaDaAlteracao(null, `dia:${DIA}`, corpo, nova);
    expect(tentativaDaAlteracao(t1, `dia:${DIA}`, corpoDoDia(DIA, 'O dia mais caloroso', PARTES_DE_INICIO), nova).key).toBe(t1.key);
    expect(tentativaDaAlteracao(t1, `dia:${DIA}`, corpoDoDia(DIA, 'O dia mais caloroso', { idea: false, text: true, media: false }), nova).key).not.toBe(t1.key);
    expect(tentativaDaAlteracao(t1, 'dia:2026-12-25', corpoDoDia('2026-12-25', 'O dia mais caloroso', PARTES_DE_INICIO), nova).key).not.toBe(t1.key);
  });

  it('quem refaz, os de fora em palavras, o custo antes e os limites', () => {
    expect(quemRefaz(['social', 'criativo'])).toBe('O Social media refaz o texto e o Criativo, a imagem');
    expect(quemRefaz(['estrategista'])).toBe('O Estrategista refaz a ideia');
    const fora = [
      { item: item(1, { time: '19:00', format: 'story' }), reason: 'nada_a_refazer' as const },
      { item: item(2, { time: '21:00' }), reason: 'limite_do_item' as const },
    ];
    // O Story não tem legenda; o texto curto na imagem do Story de foto (PC19) não é "texto do post" (ERR-320).
    expect(fraseDosDeFora(fora, { idea: false, text: true, media: false })).toBe('Ficam de fora: o Story das 19:00 (o Story não tem legenda); a foto das 21:00 (chegou aos 5 pedidos).');
    expect(fraseDosDeFora([fora[0]!], PARTES_DE_INICIO)).toBe('Fica de fora: o Story das 19:00 (o Story não tem legenda, e a imagem muda só em "Ajustes com IA").');
    expect(fraseDosDeFora([], PARTES_DE_INICIO)).toBeNull();
    const dois = [
      { item: item(1), to: ['social', 'criativo'] as Array<'social' | 'criativo'> },
      { item: item(2), to: ['social', 'criativo'] as Array<'social' | 'criativo'> },
    ];
    expect(custoDoDia(dois, DIA)).toBe('refazer os 2 posts de 24/12 custa perto de US$ 0,05 de IA e 2 imagens da franquia do DMS Graph.');
    expect(custoDoDia([{ item: item(1), to: ['estrategista'] }], DIA)).toBe('refazer o post de 24/12 custa cerca de US$ 0,03 (no máximo US$ 0,06) de IA, sem usar a franquia.');
    expect(custoDoDia([], DIA)).toMatch(/^nada/);
    expect(limitesDoDia(2, plano())).toEqual({
      frase: 'Conta 1 pedido para cada post refeito: no plano, 3 de 40 usados; em cada post, até 5. Cada um ganha a versão nova ao lado da anterior.',
      naoCabe: null,
    });
    expect(limitesDoDia(2, plano({ ai_media_requests_used: 39 })).naoCabe).toBe('Restam 1 pedidos no plano, e o dia tem 2 posts para refazer: peça a alteração de cada post na gaveta dele.');
  });

  it('os avisos do pedido e do "Ficar com as novas", pelo que o servidor fez', () => {
    expect(avisoDoPedidoDoDia({ changed: false, items: [], left_out: [], unscheduled: 0 }, DIA)).toBe('O pedido do dia 24/12 já tinha sido mandado: as versões novas chegam ao lado das anteriores.');
    expect(
      avisoDoPedidoDoDia(
        {
          changed: true,
          items: [
            { item_id: id(1), to: ['social', 'criativo'] },
            { item_id: id(2), to: ['criativo'] },
          ],
          left_out: [{ item_id: id(3), reason: 'espera_material' }],
          unscheduled: 1,
        },
        DIA,
      ),
    ).toBe(
      'Pedido do dia mandado: o Social media e o Criativo refazem os 2 posts de 24/12. As versões novas chegam ao lado das anteriores. 1 post ficou de fora. 1 post saiu da agenda e volta para "Aprovar e agendar".',
    );
    expect(avisoDoPedidoDoDia({ changed: true, items: [{ item_id: id(1), to: ['estrategista'] }], left_out: [], unscheduled: 0 }, DIA)).toBe(
      'Pedido do dia mandado: o Estrategista refaz o post de 24/12. As versões novas chegam ao lado das anteriores.',
    );
    expect(avisoDoFicarDoDia({ kept: 3, unscheduled: 0 }, DIA)).toBe('Ficaram as 3 versões novas dos posts de 24/12.');
    expect(avisoDoFicarDoDia({ kept: 1, unscheduled: 1 }, DIA)).toBe('Ficou a versão nova do post de 24/12. 1 post saiu da agenda e volta para "Aprovar e agendar".');
  });

  it('as recusas: a de campo no campo, o plano que mudou e as 409 leem de novo, o 5xx com o código de rastreio', () => {
    expect(erroDoPedidoDoDia(problema({ status: 422, code: 'pedido-longo-para-a-imagem', errors: [{ path: 'request', message: 'Encurte.' }] }))).toEqual({ topo: null, campos: { request: 'Encurte.' }, reler: false });
    expect(erroDoPedidoDoDia(problema({ status: 422, code: 'sem-partes', errors: [{ path: 'parts', message: 'Marque.' }] })).campos).toEqual({ parts: 'Marque.' });
    expect(erroDoPedidoDoDia(problema({ code: 'plano-mudou' })).reler).toBe(true);
    for (const code of ['nada-a-refazer', 'limite-de-pedidos', 'pedido-repetido', 'ideia-so-no-proposto']) {
      expect(erroDoPedidoDoDia(problema({ code, detail: `O motivo ${code}.` }))).toEqual({ topo: `O motivo ${code}.`, campos: {}, reler: true });
    }
    expect(erroDoPedidoDoDia(problema({ status: 500, code: 'erro', detail: 'Falhou.', trace_id: 'abc' })).topo).toBe('Falhou. Código de rastreio: abc');
    expect(erroDoFicarDoDia(problema({ code: 'versao-barrada', detail: 'A versão das 18:00 não passou.' }))).toEqual({ texto: 'A versão das 18:00 não passou.', reler: true });
  });

  it('"Ficar com as novas (N)": a régua do contrato por item, sem o tirado, e só os dias com 2 ou mais', () => {
    const nova = { to: 'social' as const, request: 'x', state: 'nova' as const, previous_text: 'a', new_text: 'b' };
    const chegando = { ...nova, state: 'refazendo' as const };
    const fotoNova = { ai_work: { status: 'feita', reason: null, explanation: null, steps: [], compliance: [], request: null, candidate_id: id(990), requests_used: 1 } };
    const fotoFazendo = { ai_work: { ...fotoNova.ai_work, status: 'fazendo', candidate_id: null } };
    expect(versoesDoItem(item(1, { change: nova }))).toEqual({ textoNovo: true, textoChegando: false, fotoNova: false, fotoChegando: false });
    expect(prontoParaFicarComAsNovas(versoesDoItem(item(1, { change: nova, ...fotoFazendo })))).toBe(false);
    const items = [
      item(1, { change: nova }),
      item(2, fotoNova),
      item(3, { change: chegando }),
      item(4, { change: nova, status: 'tirado' }),
      item(5, { day: '2026-12-25', change: nova }),
    ];
    expect(novasDoDia(items, DIA)).toBe(2);
    expect(novasDoDia(items, '2026-12-25')).toBe(1);
    expect(diasComNovas(items)).toEqual([{ dia: DIA, n: 2 }]);
  });
});

describe('o diálogo do dia e a parte "O dia" da gaveta', () => {
  const dialogo = (extra: Partial<Parameters<typeof DialogoAlterarDia>[0]> = {}) =>
    sem(
      renderToStaticMarkup(
        createElement(DialogoAlterarDia, {
          dia: DIA,
          posts: [post(item(1, { time: '12:00', ai_requests_used: 2 })), post(item(2, { time: '18:00', format: 'story' })), post(item(3, { time: '20:00', photo_id: null }))],
          plano: plano(),
          graph: GRAPH_OK,
          aoFechar: nada,
          aoPedir: async () => ({ ok: true as const }),
          ...extra,
        }),
      ),
    );

  it('os posts que serão refeitos com quem refaz e os pedidos usados, os de fora, o campo, as caixas, o custo e os limites', () => {
    const h = dialogo();
    expect(h).toContain('Pedir alteração do dia');
    expect(h).toContain('Os 2 posts que serão refeitos juntos');
    expect(h).toContain('12:00 · Foto: A ideia 1');
    expect(h).toContain('O Social media refaz o texto e o Criativo, a imagem.');
    expect(h).toContain('2 de 5 pedidos usados neste post');
    expect(h).toContain('Fica de fora: a foto das 20:00 (espera o material).');
    expect(h).toContain('0 de 200 letras (com a imagem marcada)');
    expect(h).toMatch(/<label class="check" for="[^"]+-p-text"><input type="checkbox" id="[^"]+-p-text" checked=""/);
    expect(h).toMatch(/id="[^"]+-p-idea"(?![^>]*checked)/);
    expect(h).toContain('refazer os 2 posts de 24/12 custa perto de US$ 0,04 de IA e 2 imagens da franquia do DMS Graph.');
    expect(h).toContain('no plano, 3 de 40 usados');
    expect(h).not.toContain('aria-disabled="true"');
    expect(alvosQueFaltam(h)).toEqual([]);
  });

  it('no calendário aprovado a ideia fica desligada com o porquê; o dia que não cabe no plano desliga o pedido', () => {
    const aprovado = dialogo({ plano: plano({ status: 'aprovado' }) });
    expect(aprovado).toMatch(/id="[^"]+-p-idea" disabled=""/);
    expect(aprovado).toContain('A ideia muda só no calendário que espera a sua aprovação.');
    expect(aprovado).toContain('O post agendado sai da agenda enquanto o texto é refeito');
    expect(alvosQueFaltam(aprovado)).toEqual([]);
    const cheio = dialogo({ plano: plano({ ai_media_requests_used: 39 }) });
    expect(cheio).toContain('Restam 1 pedidos no plano, e o dia tem 2 posts para refazer');
    expect(cheio).toContain('aria-disabled="true"');
    const semGraph = dialogo({ graph: { enabled: true, link: null, quota: null } });
    expect(semGraph).toContain('O DMS Graph não está conectado');
  });

  const gaveta = (extra: Partial<Parameters<typeof GavetaDoItem>[0]> = {}) =>
    sem(
      renderToStaticMarkup(
        createElement(GavetaDoItem, {
          item: item(1),
          plano: plano(),
          hoje: '2026-12-20',
          nomesDosProdutos: new Map(),
          podeMexer: true,
          podeAprovar: true,
          aoFechar: nada,
          aoTrocar: nada,
          aoTirar: nada,
          aoVoltar: nada,
          decide: true,
          podeDecidir: true,
          doDia: { podePedir: true, pedindo: false, aoPedir: nada, novas: 0, ficando: false, erro: null, aoFicar: nada },
          ...extra,
        }),
      ),
    );

  it('a gaveta: "Pedir alteração do dia todo" quando cabe; "Ficar com as novas (N)" com 2 ou mais; quem não decide não vê', () => {
    const h = gaveta();
    expect(h).toContain('O dia 24/12');
    expect(h).toMatch(/data-p51-g-dia-pedir="true" aria-haspopup="dialog" aria-expanded="false"/);
    expect(h).not.toContain('data-p51-g-ficar-dia');
    const novas = gaveta({ doDia: { podePedir: false, pedindo: false, aoPedir: nada, novas: 3, ficando: false, erro: 'A versão das 18:00 não passou.', aoFicar: nada } });
    expect(novas).toContain('Ficar com as novas (3)');
    expect(novas).toContain('A versão das 18:00 não passou.');
    expect(novas).not.toContain('data-p51-g-dia-pedir');
    expect(gaveta({ doDia: { podePedir: false, pedindo: false, aoPedir: nada, novas: 1, ficando: false, erro: null, aoFicar: nada } })).not.toContain('data-p51-g-dia');
    expect(gaveta({ podeDecidir: false })).not.toContain('data-p51-g-dia');
    expect(alvosQueFaltam(novas)).toEqual([]);
  });
});
