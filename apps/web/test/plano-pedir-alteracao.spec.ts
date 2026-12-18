import { CONTENT_CHANGE_REQUEST_MAX, CONTENT_MEDIA_REDO_LIMITS, type ContentPlan, type ContentPlanAlternative, type ContentPlanItem, FOTO_EDICAO_PEDIDO_MAX } from '@liame/contracts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  type Alteracao,
  ALTERACAO_MIDIA_MAX,
  ALTERACAO_TEXTO_MAX,
  avisoDaEscolhaDaAlteracao,
  conferirAlteracao,
  corpoDaAlteracao,
  destinoIndisponivel,
  erroDaAlteracao,
  erroDaEscolhaDaAlteracao,
  fraseDaAlteracao,
  frasePedidosDaAlteracao,
  guardaATentativa,
  midiaIndisponivel,
  pedidosDaAlteracao,
  tentativaDaAlteracao,
} from '@/components/plano-conteudo/alteracao-textos';
import { DialogoAlterar } from '@/components/plano-conteudo/dialogo-alterar';
import { GavetaDoItem } from '@/components/plano-conteudo/gaveta-do-item';
import { DICA_DO_REFAZER, type SituacaoDoGraph } from '@/components/plano-conteudo/ia-na-midia-textos';
import { VersoesDaAlteracao } from '@/components/plano-conteudo/versoes-da-alteracao';
import type { Problema } from '@/lib/api';

// "Pedir alteração" na tela (PC21, parte 1; P51 v3, aprovado pelo dono em 14/12/2026; §19.7): o corpo que vai (só os campos
// com texto), a conferência antes de mandar na ordem das recusas do servidor (V74), os pedidos usados (5 por item e 40 por
// plano, divididos com o "Refazer esta mídia"), por que um destino ou o pedido da imagem não valem, a chave da tentativa
// (V149), as recusas e os avisos; o diálogo, "A versão nova ao lado da anterior" e o botão da gaveta.

const id = (n: number) => `0190d2b0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const NBSP = String.fromCharCode(160);
const sem = (s: string) => s.replaceAll(NBSP, ' ');
const nada = () => {};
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
    from: '2026-12-07',
    to: '2026-12-13',
    objective: 'produto',
    highlight: null,
    channels: ['instagram'],
    mix: { reels: 0, carrossel: 0, foto: 2, story: 1 },
    daily_cap: { feed: 1, stories: 3, feed_gap_min: 180 },
    goal: null,
    material_choice: 'montar_e_pedir',
    mix_changes: [],
    summary: null,
    swaps_used: 0,
    ai_cost_usd: 0.03,
    error: null,
    requested_by: 'Rodrigo',
    approved_at: null,
    created_at: '2026-12-07T13:00:00.000Z',
    ai_level: 'ajustes',
    ai_media_requests_used: 3,
    ...extra,
  };
}

function item(extra: Partial<ContentPlanItem> = {}): ContentPlanItem {
  return {
    id: id(101),
    position: 1,
    day: '2026-12-08',
    time: '18:00',
    format: 'foto',
    pillar: 'produto',
    metric: 'envios',
    photo_id: id(951),
    photo_to_produce: null,
    template: null,
    idea: 'O smash no balcão',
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

const alternativa = (extra: Partial<ContentPlanAlternative> = {}): ContentPlanAlternative => ({
  pillar: 'produto',
  metric: 'envios',
  photo_id: id(951),
  photo_to_produce: null,
  idea: 'O smash saindo da chapa, de perto',
  cta: 'Peça pelo link da bio',
  product_code: null,
  date_ref: null,
  why: 'O vídeo da chapa teve 2x mais envios',
  trial_reel: false,
  checks: [],
  ...extra,
});

const alteracao = (extra: Partial<Alteracao> = {}): Alteracao => ({
  to: 'social',
  request: 'Mais curto, com uma pergunta no fim',
  state: 'nova',
  previous_text: 'O smash que você respeita. Peça já.',
  new_text: 'Smash na chapa agora. Qual é o seu?',
  ...extra,
});

const problema = (extra: Partial<Problema>): Problema => ({ status: 409, code: 'x', title: 'Recusado', ...extra });

/** Os alvos de `for`, `aria-describedby`, `aria-labelledby` e `aria-controls` que não existem na página (V101). */
function alvosQueFaltam(html: string): string[] {
  const ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]!));
  const alvos = [...html.matchAll(/ (?:for|aria-describedby|aria-labelledby|aria-controls)="([^"]+)"/g)].flatMap((m) => m[1]!.split(' '));
  return alvos.filter((a) => !ids.has(a));
}

describe('"Pedir alteração": o que a tela manda e confere', () => {
  it('o corpo leva só os campos com texto, sem espaços nas pontas; o destino só com o texto', () => {
    expect(corpoDaAlteracao({ texto: '  Mais curto ', para: 'social', midia: '' })).toEqual({ text: 'Mais curto', text_to: 'social' });
    expect(corpoDaAlteracao({ texto: '   ', para: 'social', midia: ' Fundo claro ' })).toEqual({ media: 'Fundo claro' });
    expect(corpoDaAlteracao({ texto: 'Mais curto', para: null, midia: 'Fundo claro' })).toEqual({ text: 'Mais curto', media: 'Fundo claro' });
  });

  it('a conferência na ordem do servidor: vazio, sem destino, o tamanho, a régua da foto e a ideia junto com a imagem', () => {
    expect(conferirAlteracao({ texto: ' ', para: 'social', midia: '  ' })).toEqual({ text: 'Escreva o que mudar em pelo menos um dos campos.' });
    expect(Object.keys(conferirAlteracao({ texto: 'Mais curto', para: null, midia: 'Escrever "promoção" na foto' }))).toEqual(['text_to']);
    expect(conferirAlteracao({ texto: 'a'.repeat(CONTENT_CHANGE_REQUEST_MAX + 1), para: 'social', midia: '' }).text).toMatch(/^O pedido tem até 300 letras/);
    expect(conferirAlteracao({ texto: '', para: null, midia: 'Escrever "promoção" na foto' }).media).toBeTruthy();
    expect(conferirAlteracao({ texto: '', para: null, midia: 'a'.repeat(FOTO_EDICAO_PEDIDO_MAX + 1) }).media).toMatch(/^O pedido tem até 200 letras/);
    expect(conferirAlteracao({ texto: 'Outra ideia, de chapa', para: 'estrategista', midia: 'Fundo claro' }).media).toMatch(/^A ideia nova pode trazer outra mídia/);
    expect(conferirAlteracao({ texto: 'Mais curto', para: 'social', midia: 'Foto mais quente, fundo de madeira' })).toEqual({});
    expect(conferirAlteracao({ texto: 'Outra ideia, de chapa', para: 'estrategista', midia: '' })).toEqual({});
    expect([ALTERACAO_TEXTO_MAX, ALTERACAO_MIDIA_MAX]).toEqual([300, 200]);
  });

  it('os pedidos usados: os do item (do contador, senão do trabalho da IA) e os do plano, e o limite que acabou', () => {
    expect(pedidosDaAlteracao(item(), plano())).toEqual({ item: 0, plano: 3, acabou: null });
    const doTrabalho = item({ ai_work: { status: 'feita', reason: null, explanation: null, steps: [], compliance: [], request: null, candidate_id: null, requests_used: 2 } });
    expect(pedidosDaAlteracao(doTrabalho, plano()).item).toBe(2);
    expect(pedidosDaAlteracao(item({ ai_requests_used: CONTENT_MEDIA_REDO_LIMITS.item }), plano()).acabou).toBe('Este item já usou os 5 pedidos para a IA: edite à mão ou troque o item.');
    expect(pedidosDaAlteracao(item(), plano({ ai_media_requests_used: CONTENT_MEDIA_REDO_LIMITS.plan })).acabou).toBe('O plano já usou os 40 pedidos para a IA: edite à mão ou troque o item.');
    expect(frasePedidosDaAlteracao({ item: 1, plano: 3 })).toBe('Neste item: 1 de 5 pedidos usados · No plano: 3 de 40. Os dois campos juntos contam como 1 pedido; trocar o item não conta.');
  });

  it('o destino que não vale: o Story e a peça que não chegou no Social media; o calendário aprovado e a troca em curso no Estrategista', () => {
    // Desde a PC19, o Story de foto leva o texto curto do Social media na imagem: a frase não diz mais "sem texto" (ERR-320).
    expect(destinoIndisponivel('social', item({ format: 'story' }), plano(), true)).toBe(
      'O Story não tem legenda para escrever de novo, e o texto curto na imagem do Story de foto não muda por este pedido.',
    );
    expect(destinoIndisponivel('social', item(), plano(), false)).toMatch(/^O texto do post chega com a peça/);
    expect(destinoIndisponivel('social', item(), plano({ status: 'aprovado' }), true)).toBeNull();
    expect(destinoIndisponivel('estrategista', item(), plano({ status: 'aprovado' }), true)).toMatch(/^A ideia muda só no calendário que espera a sua aprovação/);
    expect(destinoIndisponivel('estrategista', item({ alternatives_status: 'pedido' }), plano(), false)).toBe('O Estrategista já está montando as alternativas deste item.');
    expect(destinoIndisponivel('estrategista', item(), plano(), false)).toBeNull();
  });

  it('o pedido da imagem: sem mídia, o formato, o nível do item e a régua do "Refazer esta mídia"; os limites ficam na linha dos pedidos', () => {
    expect(midiaIndisponivel(item({ photo_id: null }), plano(), GRAPH_OK)).toMatch(/^Este item ainda não tem mídia/);
    expect(midiaIndisponivel(item({ format: 'carrossel' }), plano(), GRAPH_OK)).toMatch(/só na foto do feed e do Story/);
    expect(midiaIndisponivel(item({ ai_level: 'originais' }), plano(), GRAPH_OK)).toMatch(/ponha este item em "Ajustes com IA"/);
    expect(midiaIndisponivel(item(), plano({ ai_level: 'originais' }), GRAPH_OK)).toMatch(/ponha este item em "Ajustes com IA"/);
    const fazendo = item({ ai_work: { status: 'fazendo', reason: null, explanation: null, steps: [], compliance: [], request: null, candidate_id: null, requests_used: 1 } });
    expect(midiaIndisponivel(fazendo, plano(), GRAPH_OK)).toBe('A IA ainda está nesta foto. Espere o resultado para pedir de novo.');
    expect(midiaIndisponivel(item(), plano(), { ...GRAPH_OK, enabled: false })).toMatch(/ainda não está liberada/);
    expect(midiaIndisponivel(item({ ai_requests_used: 5 }), plano({ ai_media_requests_used: 40 }), GRAPH_OK)).toBeNull();
    expect(midiaIndisponivel(item(), plano(), GRAPH_OK)).toBeNull();
  });

  it('a chave da tentativa (V149): a mesma só no mesmo pedido do mesmo item depois de ficar sem resposta', () => {
    let n = 0;
    const nova = () => `k${++n}`;
    const corpo = corpoDaAlteracao({ texto: 'Mais curto', para: 'social', midia: '' });
    const primeira = tentativaDaAlteracao(null, id(101), corpo, nova);
    expect(primeira.key).toBe('k1');
    expect(tentativaDaAlteracao(primeira, id(101), { ...corpo }, nova).key).toBe('k1');
    expect(tentativaDaAlteracao(primeira, id(101), { ...corpo, text: 'Mais longo' }, nova).key).toBe('k2');
    expect(tentativaDaAlteracao(primeira, id(102), corpo, nova).key).toBe('k3');
    // Só a falha sem resposta (status 0) e a do servidor guardam a chave; o 2xx e o 4xx liberam.
    expect([0, 503, 409, 422].map((status) => guardaATentativa({ ok: false, problema: { status } }))).toEqual([true, true, false, false]);
    expect(guardaATentativa({ ok: true })).toBe(false);
  });

  it('a recusa: a de campo no campo, o plano que mudou lê de novo, as 409 no topo e o 5xx com o código de rastreio', () => {
    expect(erroDaAlteracao(problema({ status: 422, code: 'pedido-vazio', errors: [{ path: 'text', message: 'Escreva o pedido.' }] }))).toEqual({
      topo: null,
      campos: { text: 'Escreva o pedido.' },
      reler: false,
    });
    expect(erroDaAlteracao(problema({ status: 422, code: 'ideia-e-midia', errors: [{ path: 'media', message: 'Peça a imagem depois.' }] })).campos).toEqual({ media: 'Peça a imagem depois.' });
    expect(erroDaAlteracao(problema({ code: 'plano-mudou' }))).toMatchObject({ campos: {}, reler: true });
    expect(erroDaAlteracao(problema({ code: 'alteracao-esperando', detail: 'Fique com uma das versões antes.' }))).toEqual({ topo: 'Fique com uma das versões antes.', campos: {}, reler: true });
    expect(erroDaAlteracao(problema({ code: 'limite-de-pedidos', detail: 'Este item já usou os 5 pedidos.' })).reler).toBe(true);
    expect(erroDaAlteracao(problema({ status: 422, code: 'formato', detail: 'O corpo veio errado.' }))).toEqual({ topo: 'O corpo veio errado.', campos: {}, reler: false });
    expect(erroDaAlteracao(problema({ status: 503, code: 'indisponivel', title: 'Fora do ar', detail: 'Tente de novo.', trace_id: 'abc123' })).topo).toBe('Tente de novo. Código de rastreio: abc123');
    expect(erroDaEscolhaDaAlteracao(problema({ code: 'versao-chegando', detail: 'A versão nova ainda está sendo feita.' }))).toEqual({ texto: 'A versão nova ainda está sendo feita.', reler: true });
    expect(erroDaEscolhaDaAlteracao(problema({ status: 422, code: 'texto-barrado', errors: [{ path: 'text', message: 'O texto de antes não passa mais.' }] }))).toEqual({
      texto: 'O texto de antes não passa mais.',
      reler: true,
    });
  });

  it('os avisos de "Ficar com esta", pelo que o servidor fez em cada caso', () => {
    expect(avisoDaEscolhaDaAlteracao('new', 'estrategista', { changed: true, piece: 'refeita', unscheduled: false })).toBe(
      'A ideia nova entrou no item, no mesmo dia, hora e formato. A peça é feita de novo pelo Social media.',
    );
    expect(avisoDaEscolhaDaAlteracao('new', 'estrategista', { changed: true, piece: 'sem_peca', unscheduled: false })).toBe('A ideia nova entrou no item, no mesmo dia, hora e formato.');
    expect(avisoDaEscolhaDaAlteracao('previous', 'estrategista', { changed: false, piece: null, unscheduled: false })).toBe('A ideia de antes ficou no item.');
    expect(avisoDaEscolhaDaAlteracao('new', 'social', { changed: false, piece: null, unscheduled: false })).toBe('O texto novo ficou no post e o item foi aceito.');
    expect(avisoDaEscolhaDaAlteracao('previous', 'social', { changed: true, piece: 'com_o_seu_texto', unscheduled: true })).toMatch(
      /^O texto de antes voltou ao post\. Salvo e conferido de novo.*A peça é montada de novo com o seu texto, sem a IA\. O item saiu da agenda/,
    );
    expect(avisoDaEscolhaDaAlteracao('previous', 'social', { changed: false, piece: null, unscheduled: false })).toBe('O pedido foi fechado; o texto do post ficou como está.');
  });

  it('a situação da versão nova em palavras, para cada destino', () => {
    expect(fraseDaAlteracao(alteracao({ state: 'refazendo' }))).toMatch(/^O Social media está escrevendo o texto de novo/);
    expect(fraseDaAlteracao(alteracao({ to: 'estrategista', state: 'refazendo' }))).toMatch(/^O Estrategista está pensando na ideia nova/);
    expect(fraseDaAlteracao(alteracao({ state: 'falhou' }))).toMatch(/^A versão nova do texto não veio/);
    expect(fraseDaAlteracao(alteracao({ to: 'estrategista', state: 'falhou' }))).toMatch(/o pedido continua contado e a troca não\.$/);
    expect(fraseDaAlteracao(alteracao())).toBe('Fique com uma das duas; a outra não volta.');
  });
});

describe('o diálogo "Pedir alteração"', () => {
  const html = (extra: Partial<Parameters<typeof DialogoAlterar>[0]> = {}) =>
    sem(renderToStaticMarkup(createElement(DialogoAlterar, { item: item(), plano: plano(), pecaPronta: true, graph: GRAPH_OK, aoFechar: nada, aoPedir: async () => ({ ok: true as const }), ...extra })));

  it('os dois campos com o rótulo ligado, o contador, "Vai ao" com o custo de cada destino e a dica da imagem', () => {
    const h = html();
    expect(h).toContain('class="dialogo dialogo--largo p51-alterar"');
    expect(h).toContain('>Pedir alteração</h2>');
    expect(h).toContain('O que mudar no texto ou na ideia</label>');
    expect(h).toContain('O que mudar na imagem</label>');
    expect(h).toContain('maxLength="300"');
    expect(h).toContain('maxLength="200"');
    expect(h).toContain('0 de 300 letras');
    expect(h).toContain('0 de 200 letras');
    expect(h).toContain('<legend>Vai ao</legend>');
    expect(h).toContain('o texto do post · perto de US$ 0,01');
    expect(h).toContain('a ideia, no mesmo dia, hora e formato · cerca de US$ 0,03 (no máximo US$ 0,06)');
    // O primeiro destino que vale nasce marcado: com a peça pronta, o Social media.
    expect(h).toMatch(/-para-social" name="[^"]+" checked=""/);
    expect(h).not.toMatch(/-para-estrategista" name="[^"]+" checked=""/);
    expect(h).toContain(DICA_DO_REFAZER);
    expect(h).toContain('Neste item: 0 de 5 pedidos usados · No plano: 3 de 40.');
    expect(h).toContain('data-p51-al-pedir');
    expect(alvosQueFaltam(h)).toEqual([]);
  });

  it('o destino que não vale fica desligado com o porquê ligado; sem a peça pronta, nasce no Estrategista', () => {
    const h = html({ pecaPronta: false });
    expect(h).toMatch(/-para-social" disabled="" aria-describedby="[^"]+-para-social-m"/);
    expect(h).toContain('O texto do post chega com a peça');
    expect(h).toMatch(/-para-estrategista" name="[^"]+" checked=""/);
    expect(alvosQueFaltam(h)).toEqual([]);
    const aprovado = html({ plano: plano({ status: 'aprovado' }) });
    expect(aprovado).toMatch(/-para-estrategista" disabled=""/);
    expect(aprovado).toMatch(/-para-social" name="[^"]+" checked=""/);
  });

  it('sem mídia, o campo da imagem fica desligado com o porquê no lugar da dica', () => {
    const h = html({ item: item({ photo_id: null }) });
    expect(h).toMatch(/id="[^"]+-media"[^>]*disabled=""/);
    expect(h).toContain('Este item ainda não tem mídia');
    expect(h).not.toContain(DICA_DO_REFAZER);
  });

  it('os pedidos acabaram: os campos desligados, o botão diz que não vale e o porquê na linha dos pedidos', () => {
    const h = html({ item: item({ ai_requests_used: 5 }) });
    expect(h).toMatch(/id="[^"]+-text"[^>]*disabled=""/);
    expect(h).toMatch(/data-p51-al-pedir="true" aria-disabled="true"/);
    expect(h).toContain('Este item já usou os 5 pedidos para a IA: edite à mão ou troque o item.');
  });
});

describe('"A versão nova ao lado da anterior" e o botão da gaveta', () => {
  const versoes = (i: ContentPlanItem, extra: Partial<Parameters<typeof VersoesDaAlteracao>[0]> = {}) =>
    sem(renderToStaticMarkup(createElement(VersoesDaAlteracao, { item: i, podeDecidir: true, ocupado: null, algumIndo: false, erro: null, aoEscolher: nada, idTitulo: 'g1-alt', ...extra })));

  it('o texto do Social media: o pedido, a anterior e a nova lado a lado, cada uma com "Ficar com esta"', () => {
    const h = versoes(item({ change: alteracao() }));
    expect(h).toContain('data-p51-alteracao="nova"');
    expect(h).toContain('<h3 id="g1-alt">A versão nova ao lado da anterior</h3>');
    expect(h).toContain('O seu pedido ao Social media: “Mais curto, com uma pergunta no fim”.');
    expect(h).toContain('O smash que você respeita. Peça já.');
    expect(h).toContain('Smash na chapa agora. Qual é o seu?');
    expect(h).toContain('data-p51-al-ficar="previous"');
    expect(h).toContain('data-p51-al-ficar="new"');
  });

  it('a ideia do Estrategista: a do item e a nova com o CTA e o porquê', () => {
    const h = versoes(item({ change: alteracao({ to: 'estrategista', previous_text: null, new_text: null }), alternatives_status: 'pronto', alternatives: [alternativa()] }));
    expect(h).toContain('O seu pedido ao Estrategista');
    expect(h).toContain('>O smash no balcão</p>');
    expect(h).toContain('O smash saindo da chapa, de perto\nPeça pelo link da bio');
    expect(h).toContain('Por quê: O vídeo da chapa teve 2x mais envios');
  });

  it('refazendo e não veio: a frase e só "Ficar com a anterior"; quem não decide não vê botão; a escolha indo e a recusa', () => {
    const refazendo = versoes(item({ change: alteracao({ state: 'refazendo', new_text: null }) }));
    expect(refazendo).toContain('role="status"');
    expect(refazendo).toContain('Ficar com a anterior');
    expect(refazendo).not.toContain('data-p51-al-ficar="new"');
    expect(versoes(item({ change: alteracao({ state: 'falhou', new_text: null }) }))).toContain('A versão nova do texto não veio');
    expect(versoes(item({ change: alteracao() }), { podeDecidir: false })).not.toContain('data-p51-al-ficar');
    const indo = versoes(item({ change: alteracao() }), { ocupado: 'new', algumIndo: true });
    expect(indo).toMatch(/data-p51-al-ficar="new" disabled="" aria-busy="true">Guardando…/);
    expect(versoes(item({ change: alteracao() }), { erro: 'A versão nova ainda está sendo feita.' })).toContain('role="alert" tabindex="-1">A versão nova ainda está sendo feita.');
    expect(versoes(item())).toBe('');
  });

  const gaveta = (extra: Partial<Parameters<typeof GavetaDoItem>[0]> = {}) =>
    sem(
      renderToStaticMarkup(
        createElement(GavetaDoItem, {
          item: item(),
          plano: plano(),
          hoje: '2026-12-07',
          nomesDosProdutos: new Map(),
          podeMexer: true,
          podeAprovar: true,
          aoFechar: nada,
          aoTrocar: nada,
          aoTirar: nada,
          aoVoltar: nada,
          decide: true,
          podeDecidir: true,
          podeAceitar: true,
          aoAceitar: nada,
          aoPedirAlteracao: nada,
          ...extra,
        }),
      ),
    );

  it('a gaveta: "Pedir alteração" abre o diálogo; com o pedido em aberto, ele e o "Aceitar" somem e as versões aparecem', () => {
    const sem_ = gaveta();
    expect(sem_).toMatch(/data-p51-g-alterar="true" aria-haspopup="dialog" aria-expanded="false"/);
    expect(sem_).toContain('data-p51-g-aceitar');
    expect(gaveta({ alterando: true })).toMatch(/data-p51-g-alterar="true" aria-haspopup="dialog" aria-expanded="true"/);
    expect(gaveta({ podeDecidir: false })).not.toContain('data-p51-g-alterar');
    const aberto = gaveta({ item: item({ change: alteracao() }), alteracao: { ocupado: null, erro: null, aoEscolher: nada } });
    expect(aberto).not.toContain('data-p51-g-alterar');
    expect(aberto).not.toContain('data-p51-g-aceitar');
    expect(aberto).toContain('data-p51-alteracao="nova"');
    expect(alvosQueFaltam(aberto)).toEqual([]);
  });
});
