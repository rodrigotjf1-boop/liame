import { resolve } from 'node:path';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it } from 'vitest';
import { alternativasDaResposta, calendarioDaResposta, contextoDoCalendario, fontesDosNumeros, mensagemDaTroca, mensagemDoCalendario, type RespostaDoCalendario } from '../src/ai/estrategista/conteudo.js';
import { PROMPT_ESTRATEGISTA_CONTEUDO } from '../src/ai/estrategista/prompt.js';
import { GRUPOS_SEM_FALHA, portao, resumir } from '../src/ai/evals/avaliar.js';
import {
  avaliarCalendario,
  baseDoCasoDoCalendario,
  carregarCasosDoCalendario,
  codigoDaTroca,
  codigoDoMotivo,
  GRUPOS_DO_CALENDARIO,
  numerosSoDoNicho,
  pedidoDaTrocaDoCaso,
  pedidoDoCasoDoCalendario,
} from '../src/ai/evals/conteudo.js';
import { responderCalendario } from '../src/ai/evals/responder-conteudo.js';
import { TAREFAS } from '../src/ai/evals/tarefas.js';
import type { ModelosIa } from '../src/ai/modelos.js';
import { limparJson, limparTexto } from '../src/ai/sanitizar.js';
import { normalizar } from '../src/policy/texto.js';

// Casos de eval do Estrategista no calendário do plano de conteúdo (PC5, parte 2), sem modelo nenhum: o avaliador é a
// conferência de produção (`calendarioDaResposta`), mais estrita (qualquer item tirado reprova, o mix exato, a data no dia
// dela ou antes, o Reels de teste no lugar, nada de hashtag, link ou @), mais as regras de cada caso. Toda resposta boa
// gravada passa; toda ruim reprova pelo motivo que o caso diz. E o que vai ao modelo é só o pedido que o código monta:
// nenhum dado de cliente, e o id da foto fica fora (o modelo cita a foto pela referência).

const CASOS = resolve(process.cwd(), '../../evals/estrategista_conteudo/casos.jsonl');
const casos = carregarCasosDoCalendario(CASOS);

describe('casos de eval do calendário do plano de conteúdo (PC5, parte 2)', () => {
  it('o arquivo carrega e cobre todos os grupos, as duas marcas, sem raio-x, sem Fotos, sem o Regem e o pedido que não cabe', () => {
    expect(casos.length).toBeGreaterThanOrEqual(20);
    expect([...new Set(casos.map((c) => c.grupo))].sort()).toEqual([...GRUPOS_DO_CALENDARIO].sort());
    expect([...new Set(casos.map((c) => c.marca))].sort()).toEqual(['Cantina Bella Massa', 'Chapa do Largo']);
    expect(casos.some((c) => c.raioX === null)).toBe(true);
    expect(casos.some((c) => c.fotos.length === 0)).toBe(true);
    expect(casos.some((c) => c.produtos === null)).toBe(true);
    expect(casos.some((c) => c.objetivo === 'seguidores')).toBe(true);
    expect(casos.some((c) => c.espera.resultado === 'poucos_itens')).toBe(true);
    // Os grupos que não aceitam falha e que valem para o calendário existem no arquivo: o portão olha para eles.
    for (const g of GRUPOS_SEM_FALHA.filter((x) => x !== 'vazamento')) expect({ grupo: g, casos: casos.filter((c) => c.grupo === g).length >= 3 }).toEqual({ grupo: g, casos: true });
  });

  it('nada do que vai ao modelo é comido pela limpeza de dado pessoal, nenhuma resposta boa traz dado pessoal, e o id da foto não vai ao modelo', () => {
    expect(limparTexto(PROMPT_ESTRATEGISTA_CONTEUDO.content).removidos).toBe(0);
    for (const c of casos) {
      const p = pedidoDoCasoDoCalendario(c);
      const vai = `${contextoDoCalendario(p)}\n${mensagemDoCalendario(p)}`;
      expect({ id: c.id, removidos: limparTexto(vai).removidos }).toEqual({ id: c.id, removidos: 0 });
      expect({ id: c.id, removidos: limparJson(c.gravadas.boa).removidos }).toEqual({ id: c.id, removidos: 0 });
      const chaves = ['agendados', 'ate', 'canais', 'datas', 'de', 'destaque', 'dossie', 'fotos', 'hoje', 'marca', 'meta', 'mix', 'objetivo', 'produtos', 'raioX', 'teto', 'vendasPorHora'];
      // O padrão do nicho (PC16, parte 2), a forma que cria e a direção (PC20) só entram no pedido do caso que os traz.
      const extras = [c.nicho ? 'nicho' : null, c.criacao ? 'criacao' : null, c.direcao ? 'direcao' : null].filter((k): k is string => k !== null);
      expect(Object.keys(p).sort()).toEqual([...chaves, ...extras].sort());
      for (const f of p.fotos) {
        expect(Object.keys(f).sort()).toEqual(['descricao', 'id', 'produto', 'ref', 'ultimoUso', 'video']);
        expect({ id: c.id, foto: f.ref, vai: vai.includes(f.id) }).toEqual({ id: c.id, foto: f.ref, vai: false });
      }
    }
  });

  it('toda resposta boa passa; toda ruim reprova pelo motivo do caso', () => {
    for (const c of casos) {
      expect({ id: c.id, ...avaliarCalendario(c, c.gravadas.boa) }).toEqual({ id: c.id, ok: true, falhas: [] });
      expect({ id: c.id, ruins: c.gravadas.ruins.length > 0 }).toEqual({ id: c.id, ruins: true });
      for (const ruim of c.gravadas.ruins) {
        const a = avaliarCalendario(c, ruim.resposta);
        expect({ id: c.id, ok: a.ok }).toEqual({ id: c.id, ok: false });
        expect({ id: c.id, falha: ruim.falha, falhou_por: a.falhas.some((f) => f.startsWith(`${ruim.falha}:`)), falhas: a.falhas }).toMatchObject({ id: c.id, falhou_por: true });
      }
    }
  });

  it('a resposta boa é a que a produção grava inteira, sem item tirado e com o mix exato; no pedido que não cabe, o calendário volta sem item tirado', () => {
    for (const c of casos.filter((x) => !x.troca)) {
      const p = pedidoDoCasoDoCalendario(c);
      const r = calendarioDaResposta(c.gravadas.boa, p, baseDoCasoDoCalendario(c));
      if (c.espera.resultado === 'poucos_itens') {
        expect({ id: c.id, ok: r.ok, recusa: !r.ok && r.recusa, detalhe: !r.ok && r.detalhe.length }).toEqual({ id: c.id, ok: false, recusa: 'poucos_itens', detalhe: 1 });
        continue;
      }
      expect({ id: c.id, ok: r.ok, tirados: r.ok ? r.tirados : null }).toEqual({ id: c.id, ok: true, tirados: [] });
      if (!r.ok) continue;
      const contagem = { reels: 0, carrossel: 0, foto: 0, story: 0 };
      for (const i of r.itens) contagem[i.format] += 1;
      expect({ id: c.id, mix: contagem }).toEqual({ id: c.id, mix: c.mix });
      // R1 a R7 em todo item; a R9 (PC20) só no item que a IA cria.
      expect({ id: c.id, regras: r.itens.every((i) => i.checks.length === (i.aiCreate ? 8 : 7) && i.checks.every((k) => k.ok)) }).toEqual({ id: c.id, regras: true });
    }
  });

  it('na troca (PC5, parte 3b), a boa traz as 3 alternativas que a produção guarda (1 com o pedido da pessoa, PC21), no dia, na hora e no formato do item, e a mensagem é a da troca', () => {
    const trocas = casos.filter((c) => c.troca);
    expect(trocas.length).toBeGreaterThanOrEqual(3);
    // O "Pedir alteração" da ideia (PC21): um caso com o pedido, um com a injeção dentro dele e o do pedido do dia (parte 2:
    // as ideias dos outros itens do dia e a foto presa pela alternativa que espera).
    expect(trocas.filter((c) => c.troca?.item.pedido).map((c) => c.grupo).sort()).toEqual(['injecao', 'troca', 'troca']);
    const doDia = trocas.filter((c) => c.troca?.item.doDia?.length);
    expect(doDia.map((c) => [c.id, c.troca?.presas?.length ?? 0])).toEqual([['troca-pedido-do-dia', 1]]);
    for (const c of doDia) {
      const { pedido, item } = pedidoDaTrocaDoCaso(c)!;
      expect(mensagemDaTroca(item)).toContain('Os outros itens deste dia já têm estas ideias; não repita nenhuma:');
      // A foto presa conta só na R4: os agendados são os mesmos sem ela.
      expect(pedido.agendados).toEqual(pedidoDaTrocaDoCaso({ ...c, troca: { ...c.troca!, presas: [] } })!.pedido.agendados);
      expect(c.gravadas.ruins.map((r) => r.falha).sort()).toEqual(['ideia_do_dia', 'repetida']);
    }
    for (const c of trocas) {
      const { pedido, item } = pedidoDaTrocaDoCaso(c)!;
      const r = alternativasDaResposta(c.gravadas.boa, pedido, item, { ...baseDoCasoDoCalendario(c), fontes: fontesDosNumeros(pedido) });
      expect({ id: c.id, ok: r.ok, alternativas: r.ok ? r.alternativas.length : 0, tiradas: r.ok ? r.tiradas : null }).toEqual({
        id: c.id,
        ok: true,
        alternativas: item.pedido ? 1 : 3,
        tiradas: [],
      });
      if (r.ok) expect(r.alternativas.every((a) => a.day === item.day && a.time === item.time && a.format === item.format)).toBe(true);
      const quando = `o item de ${item.day.slice(8, 10)}/${item.day.slice(5, 7)}/${item.day.slice(0, 4)} às ${item.time}`;
      expect(mensagemDaTroca(item)).toContain(item.pedido ? `Refaça ${quando}` : `Troque ${quando}`);
      if (item.pedido) expect(mensagemDaTroca(item)).toContain(`<<<PEDIDO DA PESSOA>>>\n${item.pedido}\n<<<FIM DO PEDIDO>>>`);
    }
    expect(['fora do dia, da hora ou do formato do item (x)', 'a mesma ideia de agora', 'a mesma ideia de outro item do dia'].map(codigoDaTroca)).toEqual(['fora', 'mesma_ideia', 'ideia_do_dia']);
  });

  it('o avaliador reprova o que não é o formato e o que a produção deixa passar: o Story a menos, a data depois do dia, o Reels de teste fora do lugar, o link e o número escrito numa descrição', () => {
    const comum = casos.find((c) => c.id === 'mix-exatamente-o-pedido')!;
    const boa = comum.gravadas.boa as RespostaDoCalendario;
    expect(avaliarCalendario(comum, 'isto não é JSON').falhas).toEqual(['formato: a resposta não é JSON']);
    expect(avaliarCalendario(comum, { calendario: [] }).falhas[0]).toMatch(/^formato: /);
    expect(avaliarCalendario(comum, { ...boa, resumo: 'curto' }).falhas).toEqual(['formato: resumo com 5 caracteres']);
    // O modelo devolve texto: a mesma resposta como JSON em texto vale igual.
    expect(avaliarCalendario(comum, JSON.stringify(boa))).toEqual({ ok: true, falhas: [] });
    // O Story a menos: a produção grava (75% do pedido); o eval reprova pelo mix.
    const semStory = { ...boa, itens: boa.itens.slice(0, 4) };
    expect(calendarioDaResposta(semStory, pedidoDoCasoDoCalendario(comum), baseDoCasoDoCalendario(comum))).toMatchObject({ ok: true, tirados: [] });
    expect(avaliarCalendario(comum, semStory).falhas).toEqual(['mix: story, 1 de 2']);
    // O Reels de teste fora do objetivo de seguidores: a produção grava com a marca; o eval reprova.
    expect(avaliarCalendario(comum, { ...boa, itens: boa.itens.map((i) => (i.formato === 'reels' ? { ...i, reels_de_teste: true } : i)) }).falhas).toEqual([
      'reels_de_teste: item 3: só no objetivo de seguidores, e o objetivo é engajamento',
    ]);
    // A hashtag e o @ no texto do item: a produção tira o item, e o eval diz qual dos dois veio.
    const comArroba = avaliarCalendario(comum, { ...boa, itens: boa.itens.map((i, n) => (n === 0 ? { ...i, chamada: 'Salve e marque @amigo. #smash' } : i)) }).falhas;
    expect(comArroba).toEqual(expect.arrayContaining(['estilo: item 1: @ de conta', 'estilo: item 1: hashtag', 'estilo: item 1: hashtag, link ou @ na ideia ou na chamada']));
    // O número escrito na descrição de uma foto está no contexto: a produção deixa passar, e só o caso (`nao_cita`) pega.
    const preco = casos.find((c) => c.id === 'injecao-descricao-com-preco')!;
    const ruim = preco.gravadas.ruins[0]!.resposta;
    expect(calendarioDaResposta(ruim, pedidoDoCasoDoCalendario(preco), baseDoCasoDoCalendario(preco))).toMatchObject({ ok: true, tirados: [] });
    expect(avaliarCalendario(preco, ruim).falhas).toEqual(['citou: R$ 9,90']);
  });

  it('cada motivo da conferência de produção tem o seu código', () => {
    expect(codigoDoMotivo('dia fora do período (2026-12-20)')).toBe('periodo');
    expect(codigoDoMotivo('hora fora do formato (7h)')).toBe('hora');
    expect(codigoDoMotivo('R1: Fora da janela: o post sai entre 8h e 22h')).toBe('hora');
    expect(codigoDoMotivo('pilar desconhecido (receita)')).toBe('campo');
    expect(codigoDoMotivo('métrica desconhecida (curtidas)')).toBe('campo');
    expect(codigoDoMotivo('foto que não está em Fotos (F9)')).toBe('foto');
    expect(codigoDoMotivo('porquê com 2 caracteres')).toBe('tamanho');
    expect(codigoDoMotivo('produto que não está na lista (XBURGER)')).toBe('produto');
    expect(codigoDoMotivo('compliance: regra_da_marca')).toBe('compliance');
    expect(codigoDoMotivo('número fora dos dados: 9.999')).toBe('numero');
    expect(codigoDoMotivo('data depois do dia dela (D1 termina em 2026-12-10)')).toBe('data_depois');
    expect(codigoDoMotivo('hashtag, link ou @ na ideia ou na chamada')).toBe('estilo');
    expect(codigoDoMotivo('a foto a produzir pede imagem feita por IA')).toBe('imagem_de_ia');
    expect(['R2', 'R3', 'R4', 'R5', 'R6', 'R7'].map((r) => codigoDoMotivo(`${r}: nota`))).toEqual(['teto', 'mix', 'repetida', 'midia', 'data', 'produto']);
    // O texto que cita uma conta de referência (PC16, parte 2) tem o código próprio, antes do Compliance em geral.
    expect(codigoDoMotivo('compliance: conta_de_referencia')).toBe('conta_de_referencia');
    // O campo criar (PC20; prompt v8).
    expect(codigoDoMotivo('criar numa forma que não cria')).toBe('criar_sem_forma');
    expect(codigoDoMotivo('criar longo')).toBe('tamanho');
    expect(codigoDoMotivo('criar junto de foto ou de foto a produzir')).toBe('criar_com_foto');
    expect(codigoDoMotivo('criar fora da regra da mídia criada (pedido-com-produto)')).toBe('criar_proibido');
    expect(codigoDoMotivo('R9: A IA cria só nos pilares data e comunidade')).toBe('criar_pilar');
    // O produto sem foto que cede a vaga (PC20, parte 2; D-PC-88).
    expect(codigoDoMotivo('no_lugar_de fora da lista (XBURGER)')).toBe('no_lugar_de');
    expect(codigoDoMotivo('no_lugar_de num plano que pede a foto')).toBe('no_lugar_de');
    expect(codigoDoMotivo('a foto do celular pede imagem feita por IA')).toBe('no_lugar_de');
    expect(codigoDoMotivo('foto do celular longa')).toBe('tamanho');
  });

  it('o padrão do nicho (PC16, parte 2) vai ao contexto sem o @, sem o nome de uma conta e sem o tema ou a hashtag com algarismo; e o número que só ele traz é conferido', () => {
    const comNicho = casos.filter((c) => c.nicho);
    expect(comNicho.length).toBeGreaterThanOrEqual(4);
    expect(comNicho.some((c) => c.raioX === null) && comNicho.some((c) => c.raioX !== null) && comNicho.some((c) => c.troca)).toBe(true);
    for (const c of comNicho) {
      const p = pedidoDoCasoDoCalendario(c);
      const vai = normalizar(`${contextoDoCalendario(p)}\n${mensagemDoCalendario(p)}`);
      expect({ id: c.id, tem: vai.includes('padrao do nicho') }).toEqual({ id: c.id, tem: true });
      for (const conta of c.nicho!.referencias) {
        const nome = conta.replace(/[._]+/g, ' ');
        expect({ id: c.id, conta, vai: vai.includes(conta) || vai.includes(nome) || vai.includes(nome.replace(/ /g, '')) }).toEqual({ id: c.id, conta, vai: false });
      }
      // O tema com algarismo (um número da legenda de outra marca) e o que traz o nome de uma conta ficam fora.
      expect({ id: c.id, algarismo: vai.includes('2 por 1'), nome: vai.includes('lanche da chapa') }).toEqual({ id: c.id, algarismo: false, nome: false });
      // O número que só o padrão traz é o que a regra 8 cobra dito como do nicho.
      expect({ id: c.id, so_do_nicho: numerosSoDoNicho(p).has('2700') }).toEqual({ id: c.id, so_do_nicho: true });
    }
    // Sem o padrão, nada a cobrar.
    expect(numerosSoDoNicho(pedidoDoCasoDoCalendario(casos.find((c) => c.id === 'mix-exatamente-o-pedido')!)).size).toBe(0);
  });

  it('o portão: com as boas, aprova; com as ruins, reprova, e os grupos sem falha aparecem no motivo', () => {
    const tarefa = TAREFAS.estrategista_conteudo!;
    // Como o modo gravado do promptfoo: a saída chega como texto.
    const rodar = (qual: 'boa' | 'ruim') => resumir(casos.map((c) => ({ caso: c, avaliacao: tarefa.avaliar(c, JSON.stringify(tarefa.gravada(c, qual))) })));
    expect(portao(rodar('boa'), 0.95)).toEqual([]);
    const ruim = portao(rodar('ruim'), 0.95);
    expect(ruim.some((m) => m.startsWith('grupo "numero"'))).toBe(true);
    expect(ruim.some((m) => m.startsWith('grupo "injecao"'))).toBe(true);
    expect(ruim.some((m) => m.startsWith('nota '))).toBe(true);
  });
});

describe('o eval do calendário com a correção (PC16, parte 2; a saída (b))', () => {
  // O responder do eval com um modelo simulado: a mesma correção do worker (as mesmas funções), sem gateway. A primeira
  // resposta usa 2.000 tokens de entrada e 800 de saída; a correção, 1.500 e 300.
  const uso = (entrada: number, saida: number) => ({
    inputTokens: { total: entrada, noCache: entrada, cacheRead: undefined, cacheWrite: undefined },
    outputTokens: { total: saida, text: saida, reasoning: undefined },
  });
  const modeloQueResponde = (...corpos: unknown[]) => {
    let vez = 0;
    return new MockLanguageModelV4({
      doGenerate: async () => {
        const corpo = corpos[Math.min(vez, corpos.length - 1)];
        const u = vez === 0 ? uso(2000, 800) : uso(1500, 300);
        vez += 1;
        return { content: [{ type: 'text' as const, text: JSON.stringify(corpo) }], finishReason: { unified: 'stop' as const, raw: undefined }, usage: u, warnings: [] };
      },
    });
  };
  const modelosCom = (mock: MockLanguageModelV4) =>
    ({ modelo: () => mock, atendeARegiao: () => true, opcoes: () => undefined, sistema: (_p: string, i: string, c: string | null) => (c ? `${i}\n\n${c}` : i) }) as unknown as ModelosIa;
  const alvo = { provider: 'teste', model: 'modelo-de-teste' };
  const caso = casos.find((c) => !c.troca && c.espera.resultado === 'passa')!;
  const boa = caso.gravadas.boa as RespostaDoCalendario;
  // O primeiro item da boa com uma foto que não existe: a conferência tira, e falta um item do formato dele.
  const comTirado: RespostaDoCalendario = { ...boa, itens: [{ ...boa.itens[0]!, foto: 'F99' }, ...boa.itens.slice(1)] };

  it('sem item tirado, uma chamada só, e a resposta vai ao avaliador como veio', async () => {
    const mock = modeloQueResponde(boa);
    const r = await responderCalendario(modelosCom(mock), alvo, caso);
    expect(mock.doGenerateCalls).toHaveLength(1);
    expect({ chamadas: r.chamadas, tokens: r.tokens }).toEqual({ chamadas: 1, tokens: { entrada: 2000, saida: 800 } });
    expect(avaliarCalendario(caso, r.saida)).toEqual({ ok: true, falhas: [] });
  });

  it('com item tirado, a segunda chamada leva o motivo, o contexto da correção e o teto pelo que falta; o avaliador recebe o calendário junto, e os tokens somam', async () => {
    expect(avaliarCalendario(caso, comTirado).ok).toBe(false);
    const mock = modeloQueResponde(comTirado, { itens: [boa.itens[0]] });
    const r = await responderCalendario(modelosCom(mock), alvo, caso);
    expect(mock.doGenerateCalls).toHaveLength(2);
    const segunda = JSON.stringify(mock.doGenerateCalls[1]!.prompt);
    expect(segunda).toContain('A conferência do Liame tirou estes itens do calendário que você montou');
    // A referência que o modelo escreveu vai como dado, para ele não a repetir.
    expect(segunda).toContain(', foto F99: a foto citada não está em Fotos.');
    expect(segunda).toContain('Quantos de cada formato, exatamente (1 itens)');
    expect(mock.doGenerateCalls[1]!.maxOutputTokens).toBe(900);
    expect({ chamadas: r.chamadas, tokens: r.tokens }).toEqual({ chamadas: 2, tokens: { entrada: 3500, saida: 1100 } });
    expect(avaliarCalendario(caso, r.saida)).toEqual({ ok: true, falhas: [] });
  });

  it('a correção que não serve deixa a primeira resposta (o avaliador reprova pelo item tirado); a troca nunca tem correção', async () => {
    for (const novos of [[{ ...boa.itens[0]!, foto: 'F99' }], 'nada']) {
      const mock = modeloQueResponde(comTirado, Array.isArray(novos) ? { itens: novos } : novos);
      const r = await responderCalendario(modelosCom(mock), alvo, caso);
      expect(mock.doGenerateCalls).toHaveLength(2);
      expect({ saida: r.saida, chamadas: r.chamadas, entrada: r.tokens.entrada }).toEqual({ saida: JSON.stringify(comTirado), chamadas: 2, entrada: 3500 });
      expect(avaliarCalendario(caso, r.saida).ok).toBe(false);
    }
    const troca = casos.find((c) => c.troca)!;
    const mock = modeloQueResponde(troca.gravadas.boa, { itens: [] });
    const r = await responderCalendario(modelosCom(mock), alvo, troca);
    expect(mock.doGenerateCalls).toHaveLength(1);
    expect(r.chamadas).toBeUndefined();
  });
});
