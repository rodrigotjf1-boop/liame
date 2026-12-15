import { CONTENT_MEDIA_REDO_LIMITS, type ContentPlan, type ContentPlanItem, FOTO_EDICAO_PEDIDO_MAX } from '@liame/contracts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DialogoPlanejar } from '@/components/plano-conteudo/dialogo-planejar';
import { IaNaMidiaDoItem } from '@/components/plano-conteudo/ia-na-midia-do-item';
import {
  ajustadaPeloPlano,
  conferirPedidoDaMidia,
  custoDosAjustes,
  ERRO_SEM_NIVEL,
  erroDaIaNaMidia,
  erroDoNivel,
  nivelDoPlano,
  nivelQueVale,
  fotoCriadaPelaIa,
  opcoesDoNivel,
  pedidosUsados,
  podeRefazer,
  receitaEmPalavras,
  type SituacaoDoGraph,
  situacaoDaIa,
} from '@/components/plano-conteudo/ia-na-midia-textos';
import { custoDoItem, oQueFoiFeito } from '@/components/plano-conteudo/ver-e-analisar';
import type { Problema } from '@/lib/api';

// A IA no material na tela (PC15, parte 2; o P51; D-PC-71 e D-PC-82): a pergunta do pedido do plano (nenhuma resposta
// marcada, "Ajustes com IA" recomendada, o custo com a franquia do DMS Graph), o nível que vale no item, a situação do
// trabalho da IA, "Refazer esta mídia" (a mesma régua do servidor no pedido, e o porquê de cada botão desligado), as
// recusas do servidor (no campo ou na parte) e "Ver e analisar" com a foto ajustada pela IA do plano.

const id = (n: number) => `0190d2b0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const MARCA = id(50);
const NBSP = String.fromCharCode(160);
const sem = (s: string) => s.replaceAll(NBSP, ' ');
const nada = () => {};
const LIGACAO = { account_name: 'Mister Burgers', connected_at: '2026-12-01T12:00:00.000Z', connected_by: 'Rodrigo', permissions: ['editar_imagem'], last_used_at: null };
const GRAPH_OK: SituacaoDoGraph = { enabled: true, link: LIGACAO, quota: { used: 8, total: 30 } };

function plano(extra: Partial<ContentPlan> = {}): ContentPlan {
  return {
    id: id(70),
    brand_id: MARCA,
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

type Trabalho = NonNullable<ContentPlanItem['ai_work']>;
const trabalho = (extra: Partial<Trabalho> = {}): Trabalho => ({
  status: 'feita',
  reason: null,
  explanation: 'A foto estava escura e o fundo tinha caixas.',
  steps: [{ tool: 'editar_imagem', options: { light: true, background: true, framing: 'original' }, prompt: 'Fundo liso, sem caixas' }],
  compliance: [],
  request: null,
  candidate_id: null,
  requests_used: 1,
  ...extra,
});

const problema = (extra: Partial<Problema>): Problema => ({ status: 409, code: 'x', title: 'Recusado', ...extra });

describe('a pergunta do pedido do plano: "Como a IA pode usar o seu material?"', () => {
  it('as duas respostas, só "Ajustes com IA" recomendada, com o custo e a franquia de agora (dividida com o Regem)', () => {
    const [originais, ajustes] = opcoesDoNivel(GRAPH_OK);
    expect(originais).toMatchObject({ valor: 'originais', rotulo: 'Só os originais', recomendada: false, custo: 'Sem custo de mídia: roda no servidor do Liame.' });
    expect(ajustes).toMatchObject({ valor: 'ajustes', rotulo: 'Ajustes com IA', recomendada: true });
    expect(ajustes!.custo).toBe(
      'Perto de R$ 0,30 por foto editada, da franquia de imagem do DMS Graph (8 de 30 usadas neste mês, dividida com o Regem), e cerca de US$ 0,014 da receita do Criativo e da conferência do Compliance (o medido na avaliação).',
    );
  });

  it('o custo diz por que a IA não vai editar: o Graph não liberado, não conectado, a franquia que acabou; sem a leitura, sem a contagem', () => {
    expect(custoDosAjustes({ enabled: false, link: null, quota: null })).toMatch(/^A edição de foto pelo DMS Graph ainda não está liberada/);
    expect(custoDosAjustes({ enabled: true, link: null, quota: null })).toMatch(/^O DMS Graph não está conectado: conecte em Contas conectadas/);
    expect(custoDosAjustes({ ...GRAPH_OK!, quota: { used: 30, total: 30 } })).toMatch(/^A franquia de imagem do mês acabou \(30 de 30, dividida com o Regem\)/);
    expect(custoDosAjustes(null)).toContain('(dividida com o Regem)');
    expect(custoDosAjustes(null)).not.toMatch(/\d+ de \d+/);
  });

  it('a gaveta: sem a função, sem a pergunta; com ela, os dois rádios sem nenhum marcado, os rótulos ligados e o custo descrito, depois da meta', () => {
    const base = { brandId: MARCA, hoje: '2026-12-07', vigente: null, base: null, podeVerMarca: false, aoFechar: nada, aoPedir: nada };
    expect(sem(renderToStaticMarkup(createElement(DialogoPlanejar, base)))).not.toContain('Como a IA pode usar o seu material?');
    // O "Pedir de novo" de um plano com "Ajustes com IA" também começa sem nada marcado: o nível que mexe na mídia nunca
    // começa sozinho.
    const html = sem(renderToStaticMarkup(createElement(DialogoPlanejar, { ...base, criacaoIa: true, base: plano({ status: 'falhou' }) })));
    expect(html).toContain('<legend>Como a IA pode usar o seu material?</legend>');
    const radios = [...html.matchAll(/<input type="radio" id="([^"]+-nivel-[a-z]+)"([^>]*)\/>/g)].map((r) => ({ id: r[1]!, atributos: r[2]! }));
    expect(radios.map((r) => /value="([^"]+)"/.exec(r.atributos)?.[1])).toEqual(['originais', 'ajustes']);
    expect(new Set(radios.map((r) => /name="([^"]+)"/.exec(r.atributos)?.[1])).size).toBe(1);
    for (const r of radios) {
      expect(r.atributos).not.toContain('checked');
      expect(html).toContain(`<label class="opcao" for="${r.id}">`);
      expect(r.atributos).toContain(`aria-describedby="${r.id}-custo `);
      expect(html).toContain(`id="${r.id}-custo"`);
    }
    expect(html.match(/Recomendada/g)).toHaveLength(1);
    expect(html.indexOf('Recomendada')).toBeGreaterThan(html.indexOf('value="ajustes"'));
    expect(html.indexOf('Como a IA pode usar')).toBeGreaterThan(html.indexOf('<legend>A meta</legend>'));
    expect(html.indexOf('Como a IA pode usar')).toBeLessThan(html.indexOf('Contas de referência'));
    expect(html).toContain('data-campo="nivel"');
  });

  it('a recusa do servidor no nível volta ao campo; as outras, não', () => {
    const frase = 'Os ajustes com IA ainda não estão ligados para esta empresa. Peça o plano com "Só os originais".';
    expect(erroDoNivel(problema({ code: 'funcao-desligada', errors: [{ path: 'ai_level', message: frase }] }))).toBe(frase);
    expect(erroDoNivel(problema({ code: 'funcao-desligada', errors: [{ path: 'reference_accounts', message: 'x' }] }))).toBeNull();
    expect(erroDoNivel(problema({ code: 'plano-montando' }))).toBeNull();
    expect(ERRO_SEM_NIVEL).toBe('Escolha como a IA pode usar o seu material.');
  });
});

describe('o nível que vale e o que a IA fez', () => {
  it('o do item, senão o do plano, senão "Só os originais" (a mesma régua do servidor)', () => {
    expect(nivelQueVale({ ai_level: 'originais' }, { ai_level: 'ajustes' })).toBe('originais');
    expect(nivelQueVale({ ai_level: null }, { ai_level: 'ajustes' })).toBe('ajustes');
    expect(nivelQueVale({}, {})).toBe('originais');
    expect(nivelQueVale({ ai_level: 'liberdade' }, { ai_level: 'outro' })).toBe('originais');
  });

  it('as formas que criam (PC20): a 5 ajusta os originais; a 3 e a 4 só com "Ajustar também os originais"; a foto criada nunca passa pelos ajustes', () => {
    expect(nivelDoPlano({ ai_level: 'tudo_ia', ai_adjust_originals: false })).toBe('ajustes');
    expect(nivelDoPlano({ ai_level: 'completar', ai_adjust_originals: true })).toBe('ajustes');
    expect(nivelDoPlano({ ai_level: 'misturar', ai_adjust_originals: true })).toBe('ajustes');
    expect(nivelDoPlano({ ai_level: 'completar', ai_adjust_originals: false })).toBe('originais');
    expect(nivelDoPlano({ ai_level: 'misturar' })).toBe('originais');
    expect(nivelQueVale({ ai_level: null }, { ai_level: 'misturar', ai_adjust_originals: true })).toBe('ajustes');
    expect(nivelQueVale({ ai_level: 'originais' }, { ai_level: 'tudo_ia' })).toBe('originais');
    const criada = { photo_id: 'a', ai_create: { media_id: 'a' } } as Parameters<typeof fotoCriadaPelaIa>[0];
    expect(fotoCriadaPelaIa(criada)).toBe(true);
    expect(fotoCriadaPelaIa({ ...criada, photo_id: 'b' })).toBe(false);
    expect(fotoCriadaPelaIa({ ...criada, photo_id: null })).toBe(false);
    expect(fotoCriadaPelaIa({ photo_id: 'a' })).toBe(false);
  });

  it('cada situação com o rótulo, a cor e se ainda vai mudar sozinha; o motivo que o servidor gravou, em palavras', () => {
    expect(situacaoDaIa(trabalho({ status: 'na_fila' }))).toMatchObject({ rotulo: 'Na fila da IA', classe: 'st--espera', emCurso: true });
    expect(situacaoDaIa(trabalho({ status: 'na_fila', reason: 'graph_indisponivel' })).frase).toContain('Da última vez, o DMS Graph não respondeu; a IA tenta de novo');
    expect(situacaoDaIa(trabalho({ status: 'fazendo' }))).toMatchObject({ classe: 'st--trabalhando', emCurso: true });
    expect(situacaoDaIa(trabalho())).toMatchObject({ rotulo: 'Ajustada com IA', classe: 'st--ia', emCurso: false, frase: 'A foto ajustada entrou no item, e a original continua em Fotos.' });
    expect(situacaoDaIa(trabalho({ candidate_id: id(990) })).frase).toBe('A versão nova chegou ao lado da atual: fique com uma das duas.');
    expect(situacaoDaIa(trabalho({ status: 'mantida', reason: 'ja_serve' })).frase).toBe('O Criativo viu que a foto já serve ao formato: a IA não mexeu nela.');
    expect(situacaoDaIa(trabalho({ status: 'barrada', compliance: ['produto_mudou', 'texto_na_arte'] }))).toMatchObject({
      classe: 'st--perigo',
      frase: 'O Compliance da imagem barrou o ajuste: o produto mudou e apareceu texto novo na foto. A foto de antes ficou no item, e o ajuste não entrou em Fotos.',
    });
    expect(situacaoDaIa(trabalho({ status: 'original', reason: 'franquia_acabou' })).frase).toBe('A foto ficou como estava: a franquia de imagem do mês acabou.');
    // O motivo que a tela não conhece vira uma frase neutra, nunca some.
    expect(situacaoDaIa(trabalho({ status: 'original', reason: 'motivo_novo' })).frase).toBe('A foto ficou como estava: por um motivo do sistema.');
  });

  it('a receita: no Lite em palavras, no Pro com a ferramenta; o pedido ao editor entre aspas', () => {
    const w = trabalho();
    expect(receitaEmPalavras(w, false)[0]).toMatch(/^Ajustar .+\. O pedido ao editor: “Fundo liso, sem caixas”\.$/);
    expect(receitaEmPalavras(w, true)[0]).toMatch(/^editar_imagem \(DMS Graph\): .+\. O pedido ao editor: “Fundo liso, sem caixas”\.$/);
  });
});

describe('"Refazer esta mídia"', () => {
  it('o porquê de não poder, na ordem do servidor; nada impede, nulo', () => {
    const p = plano();
    expect(podeRefazer(item({ photo_id: null }), p, GRAPH_OK)).toBe('Este item ainda não tem foto de Fotos para a IA ajustar.');
    expect(podeRefazer(item({ ai_work: trabalho({ status: 'fazendo' }) }), p, GRAPH_OK)).toMatch(/^A IA ainda está nesta foto/);
    expect(podeRefazer(item({ ai_work: trabalho({ candidate_id: id(990) }) }), p, GRAPH_OK)).toBe('Fique com uma das duas versões desta foto antes de pedir outra.');
    expect(podeRefazer(item({ ai_work: trabalho({ requests_used: CONTENT_MEDIA_REDO_LIMITS.item }) }), p, GRAPH_OK)).toBe('Este item já usou os 5 pedidos para a IA.');
    expect(podeRefazer(item(), plano({ ai_media_requests_used: CONTENT_MEDIA_REDO_LIMITS.plan }), GRAPH_OK)).toBe('O plano já usou os 40 pedidos para a IA.');
    expect(podeRefazer(item(), p, { enabled: false, link: null, quota: null })).toMatch(/ainda não está liberada/);
    expect(podeRefazer(item(), p, { enabled: true, link: null, quota: null })).toBe('Conecte o DMS Graph em Contas conectadas para a IA refazer a foto.');
    expect(podeRefazer(item(), p, { ...GRAPH_OK!, quota: { used: 30, total: 30 } })).toMatch(/^A franquia de imagem do mês acabou/);
    expect(podeRefazer(item(), p, GRAPH_OK)).toBeNull();
    // Sem a leitura do Graph, a tela não desliga o botão por ele: o servidor confere antes de gastar.
    expect(podeRefazer(item(), p, null)).toBeNull();
    expect(pedidosUsados(item({ ai_work: trabalho({ requests_used: 2 }) }), p)).toBe('Pedidos para a IA: 2 de 5 neste item e 3 de 40 no plano.');
  });

  it('o pedido passa pela mesma régua do servidor: vazio, o que fala de texto ou de pessoa, e o tamanho', () => {
    expect(conferirPedidoDaMidia('   ')).toMatch(/^Escreva o que mudar na foto/);
    expect(conferirPedidoDaMidia('Foto mais quente, fundo de madeira')).toBeNull();
    expect(conferirPedidoDaMidia('Escrever "promoção" na foto')).not.toBeNull();
    expect(conferirPedidoDaMidia('Pôr uma pessoa segurando o lanche')).not.toBeNull();
    expect(conferirPedidoDaMidia('a'.repeat(FOTO_EDICAO_PEDIDO_MAX + 1))).not.toBeNull();
  });

  it('a recusa do servidor: a do pedido no campo, o plano que mudou lê de novo, o 5xx com o código de rastreio', () => {
    // No campo, a frase do campo, mesmo quando o resumo do problema é outro.
    expect(
      erroDaIaNaMidia(problema({ status: 422, code: 'pedido-texto-na-foto', detail: 'O pedido não passou na conferência.', errors: [{ path: 'prompt', message: 'O pedido fala de texto na foto.' }] })),
    ).toEqual({ texto: 'O pedido fala de texto na foto.', noCampo: true, reler: false });
    // A recusa sem o campo do pedido fica na parte, com o resumo.
    expect(erroDaIaNaMidia(problema({ status: 422, code: 'nivel-fora-do-formato', detail: 'O carrossel fica com os originais.' }))).toEqual({
      texto: 'O carrossel fica com os originais.',
      noCampo: false,
      reler: false,
    });
    expect(erroDaIaNaMidia(problema({ code: 'plano-mudou' }))).toMatchObject({ noCampo: false, reler: true });
    expect(erroDaIaNaMidia(problema({ code: 'limite-de-pedidos', detail: 'Este item já usou os 5 pedidos.' }))).toEqual({ texto: 'Este item já usou os 5 pedidos.', noCampo: false, reler: true });
    expect(erroDaIaNaMidia(problema({ status: 503, code: 'indisponivel', title: 'Fora do ar', detail: 'Tente de novo.', trace_id: 'abc123' })).texto).toBe('Tente de novo. Código de rastreio: abc123');
  });
});

describe('a parte "A IA nesta foto" na gaveta do item', () => {
  const props = {
    plano: plano(),
    graph: GRAPH_OK,
    podeDecidir: true,
    podeVerFotos: true,
    pro: false,
    ocupado: null,
    algumIndo: false,
    erro: null,
    aoMudarNivel: nada,
    aoRefazer: async () => true,
    aoEscolher: nada,
    idBase: 'g1-ia',
  };
  const html = (extra: Partial<Parameters<typeof IaNaMidiaDoItem>[0]>) => sem(renderToStaticMarkup(createElement(IaNaMidiaDoItem, { ...props, item: item(), ...extra })));

  it('carrossel e Reels: só a nota, e só com o plano em "Ajustes com IA"', () => {
    expect(html({ item: item({ format: 'carrossel' }) })).toContain('Os ajustes com IA valem, por enquanto, só na foto do feed e do Story');
    expect(html({ item: item({ format: 'reels' }), plano: plano({ ai_level: 'originais' }) })).toBe('');
  });

  it('o nível do item em botões com aria-pressed e a dica ligada; quem não decide vê só o nível', () => {
    const h = html({});
    expect(h).toContain('<h3 id="g1-ia-t">A IA nesta foto</h3>');
    expect(h).toContain('<div class="seg" role="group" aria-labelledby="g1-ia-nivel">');
    expect(h).toMatch(/data-p51-nivel-item="originais" aria-pressed="false" aria-describedby="g1-ia-nivel-dica"/);
    expect(h).toMatch(/data-p51-nivel-item="ajustes" aria-pressed="true"/);
    expect(h).toContain('id="g1-ia-nivel-dica">O plano está em &quot;Ajustes com IA&quot;.');
    expect(html({ podeDecidir: false })).not.toContain('data-p51-nivel-item');
  });

  it('o pedido: rótulo ligado, 200 letras, o contador e a dica descritos; o botão desligado diz o porquê', () => {
    const h = html({});
    expect(h).toContain('<label for="g1-ia-pedido">Pedido para a IA nesta mídia</label>');
    expect(h).toContain(`maxLength="${FOTO_EDICAO_PEDIDO_MAX}"`);
    expect(h).toContain('aria-describedby="g1-ia-pedido-n g1-ia-pedido-dica"');
    expect(h).toContain('0 de 200 letras');
    expect(h).toMatch(/data-p51-refazer-midia="true"[^>]*>/);
    expect(h).not.toMatch(/data-p51-refazer-midia="true"[^>]*disabled/);
    const semGraph = html({ graph: { enabled: true, link: null, quota: null } });
    expect(semGraph).toContain('id="g1-ia-pedido-porque"');
    expect(semGraph).toMatch(/data-p51-refazer-midia="true"[^>]*disabled=""[^>]*aria-describedby="g1-ia-pedido-porque"/);
    // No nível "Só o original", sem foto ou para quem só vê: sem o pedido.
    expect(html({ item: item({ ai_level: 'originais' }) })).not.toContain('Pedido para a IA nesta mídia');
    expect(html({ item: item({ photo_id: null }) })).not.toContain('Pedido para a IA nesta mídia');
    expect(html({ podeDecidir: false })).not.toContain('Pedido para a IA nesta mídia');
  });

  it('o que a IA fez: a situação (status enquanto em curso), a explicação do Criativo e a receita em lista', () => {
    const feita = html({ item: item({ ai_work: trabalho() }) });
    expect(feita).toContain('data-p51-ia-situacao="feita"');
    expect(feita).toContain('<b>O Criativo:</b> A foto estava escura e o fundo tinha caixas.');
    expect(feita).toContain('<h4>A receita do Criativo</h4><ol class="p51-receita">');
    expect(feita).not.toContain('role="status"');
    expect(html({ item: item({ ai_work: trabalho({ status: 'fazendo', steps: [], explanation: null }) }) })).toContain('<p class="p51-ia-linha" role="status">');
  });

  it('a versão nova ao lado da atual, com "Ficar com esta" nas duas; quem não vê Fotos escolhe sem a imagem', () => {
    const h = html({ item: item({ ai_work: trabalho({ candidate_id: id(990), request: 'Fundo de madeira' }) }) });
    expect(h).toContain('A versão nova ao lado da atual');
    expect(h).toContain('O seu pedido: “Fundo de madeira”.');
    expect(h).toContain('data-p51-ficar="previous"');
    expect(h).toContain('data-p51-ficar="new"');
    expect(html({ podeVerFotos: false, item: item({ ai_work: trabalho({ candidate_id: id(990) }) }) })).toContain('As fotos não podem ser mostradas aqui: você não vê as Fotos da marca.');
  });

  it('a recusa da parte fica na parte, com o foco possível; a do pedido fica no campo', () => {
    const daParte = html({ erro: { texto: 'O calendário mudou.', noCampo: false } });
    expect(daParte).toContain('<p class="campo-erro" role="alert" tabindex="-1">O calendário mudou.</p>');
    const doCampo = html({ erro: { texto: 'O pedido fala de texto na foto.', noCampo: true } });
    expect(doCampo).toContain('aria-invalid="true"');
    expect(doCampo).toContain('id="g1-ia-pedido-erro" role="alert">O pedido fala de texto na foto.</p>');
    expect(doCampo).toContain('aria-describedby="g1-ia-pedido-n g1-ia-pedido-dica g1-ia-pedido-erro"');
  });
});

describe('"Ver e analisar" com a foto ajustada pela IA do plano', () => {
  const media: NonNullable<ContentPlanItem['ai_media']> = { kind: 'ajustada', photo_id: id(901), original_id: id(900), options: { light: true, background: true, framing: 'original' }, prompt: 'Fundo liso, sem caixas' };

  it('a foto ajustada pela rotina é reconhecida pela receita; a editada em Fotos, não', () => {
    expect(ajustadaPeloPlano({ ai_media: media, ai_work: trabalho() })).toBe(true);
    expect(ajustadaPeloPlano({ ai_media: { ...media, prompt: 'Outro pedido' }, ai_work: trabalho() })).toBe(false);
    expect(ajustadaPeloPlano({ ai_media: media, ai_work: trabalho({ candidate_id: id(990) }) })).toBe(false);
    expect(ajustadaPeloPlano({ ai_media: media, ai_work: null })).toBe(false);
  });

  it('o que foi feito diz o Compliance da imagem; o custo é o da franquia com a receita e a conferência', () => {
    const feito = oQueFoiFeito(media, true).join(' ');
    expect(feito).toContain('A IA do plano ajustou a foto');
    expect(feito).toContain('O Compliance da imagem conferiu o antes e o depois');
    const custo = custoDoItem(item({ ai_media: media, ai_work: trabalho() }), null, plano());
    expect(custo.semIa).toBe(false);
    expect(custo.texto).toContain('A foto foi ajustada pela IA do plano');
  });
});
