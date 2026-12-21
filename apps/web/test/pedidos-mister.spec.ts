import { type ConnectionResponse, MISTER_PLAN_LIMITS, type MisterPlanRequest, type MisterPlanRequestsResponse } from '@liame/contracts';
import { createElement, createRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PedidosMister } from '@/components/contas/bloco-pedidos-mister';
import { CartaoAutorizacaoRegem } from '@/components/contas/cartao-autorizacao-regem';
import { DialogoDesligarPedidosMister, DialogoPedidosMister } from '@/components/contas/dialogo-pedidos-mister';
import { GavetaPedidosMister } from '@/components/contas/gaveta-pedidos-mister';
import {
  custoDigitado,
  custoParaEditar,
  desfechoDoPedido,
  FAIXA_DO_CUSTO,
  FAIXA_DO_MES,
  ligadoPor,
  mesDigitado,
  motivoDoPedido,
  notasDoPedido,
  pedidosPorMes,
  periodoDoPedido,
  seloDoPedido,
  situacaoDoBloco,
} from '@/components/contas/pedidos-mister-textos';
import { cartoesComPedidosDoMister } from '@/components/contas/textos';
import { AvisosProvider } from '@/components/ui/avisos';

// "Pedidos de plano pelo Mister" em Contas conectadas › Regem (P55, aprovado em 21/12/2026; D-PC-97 a D-PC-102): o bloco em
// cada situação (desligado, ligado, sem a permissão, com erro, sem a função), o que vê quem conecta as contas e quem só
// opera, os dois limites com a conferência de cada campo, a gaveta com o desfecho de cada pedido e em qual cartão ele
// aparece. Desenhado com dados prontos, sem rede; o servidor confere o papel de novo (`test/db/pedidos-pelo-mister.spec.ts`).

const NBSP = String.fromCharCode(160);
const MARCA = 'a0000000-0000-4000-8000-000000000001';
const uuid = (n: number) => `a0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const local = (d: number, h = 12, min = 0) => new Date(2026, 11, d, h, min).toISOString();
const AGORA = new Date(2026, 11, 21, 15, 30);
const semTags = (html: string) => html.replace(/<[^>]+>/g, ' ').replaceAll(NBSP, ' ').replace(/\s+/g, ' ').replace(/ ([.,;:?])/g, '$1');
const nada = () => {};

function pedido(o: Partial<MisterPlanRequest> = {}): MisterPlanRequest {
  return {
    id: uuid(10),
    from: '2027-02-11',
    to: '2027-03-10',
    posts: 12,
    status: 'pronto',
    reason: null,
    detail: null,
    notes: [],
    requested_by: 'Marina',
    requested_at: local(21, 10, 12),
    plan: { id: uuid(20), status: 'proposto', ai_cost_usd: 0.42, approved_at: null, approved_by: null },
    ...o,
  };
}
function dados(o: Partial<MisterPlanRequestsResponse> = {}): MisterPlanRequestsResponse {
  return {
    brand_id: MARCA,
    available: true,
    enabled: true,
    permission: 'liberada',
    cost_limit_usd_micros: 1_000_000,
    monthly_limit: 3,
    used_this_month: 1,
    enabled_by: 'Ana Souza',
    enabled_at: local(21, 9, 5),
    requests: [pedido()],
    requests_total: 1,
    ...o,
  };
}

type Carga = Parameters<typeof PedidosMister>[0]['carga'];
const bloco = (carga: Carga, o: Partial<Parameters<typeof PedidosMister>[0]> = {}) =>
  renderToStaticMarkup(
    createElement(AvisosProvider, {
      children: createElement(PedidosMister, { carga, agora: AGORA, podeConectar: true, aoLiberar: async () => true, aoTentar: async () => {}, aoMudar: nada, ...o }),
    }),
  );
const com = (d: Partial<MisterPlanRequestsResponse> = {}, o: Partial<Parameters<typeof PedidosMister>[0]> = {}) => bloco({ tipo: 'ok', dados: dados(d) }, o);
/** Os botões do bloco, na ordem. */
const botoes = (html: string) => [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => semTags(m[1]!).trim());

describe('o bloco em cada situação', () => {
  it('desligado: quem conecta as contas pode ligar; quem só opera lê com quem falar', () => {
    const html = com({ enabled: false, enabled_by: null, enabled_at: null, used_this_month: 0, requests: [], requests_total: 0 });
    expect(semTags(html)).toContain('Pedidos de plano pelo Mister');
    expect(html).toContain('<span class="st st--espera">Desligado</span>');
    expect(semTags(html)).toContain('A aprovação continua aqui.');
    expect(botoes(html)).toEqual(['Ligar']);
    expect(html).not.toContain('<dl');
    const soVe = com({ enabled: false, enabled_by: null, enabled_at: null, requests: [], requests_total: 0 }, { podeConectar: false });
    expect(botoes(soVe)).toEqual([]);
    expect(semTags(soVe)).toContain('Para ligar, desligar ou mudar os limites, fale com quem administra as contas conectadas.');
    // Desligado depois de já ter pedidos: a lista continua à mão.
    expect(botoes(com({ enabled: false }))).toEqual(['Ligar', 'Ver os pedidos (1)']);
  });

  it('ligado: a regra inteira, com os limites, quem ligou e os botões; quem só opera vê a regra e os pedidos', () => {
    const html = com();
    const texto = semTags(html);
    expect(html).toContain('<span class="st st--concluido">Ligado</span>');
    expect(texto).toContain('Quem pode pedir Só um presidente no Regem');
    expect(texto).toContain('US$ 1,00 de IA. Acima disso, o pedido é feito aqui no Liame.');
    expect(texto).toContain('Pedidos por mês Até 3 (1 já usado neste mês)');
    expect(texto).toContain('Ligado por Ana Souza');
    expect(botoes(html)).toEqual(['Ver os pedidos (1)', 'Mudar os limites', 'Desligar']);
    expect(botoes(com({}, { podeConectar: false }))).toEqual(['Ver os pedidos (1)']);
  });

  it('ligado sem a permissão: diz o que falta e leva ao Regem; sem a autorização por clique, só diz', () => {
    const html = com({ permission: 'falta', requests: [], requests_total: 0 });
    const texto = semTags(html);
    expect(html).toContain('<span class="st st--aguardando">Falta a permissão</span>');
    expect(texto).toContain('Falta liberar no Regem. Um presidente precisa marcar “Buscar os pedidos de plano que você faz ao Mister”. Até lá, nenhum pedido chega.');
    expect(botoes(html)).toEqual(['Liberar no Regem', 'Desligar', 'Mudar os limites']);
    expect(botoes(com({ permission: 'falta', requests: [], requests_total: 0 }, { aoLiberar: null }))).toEqual(['Desligar', 'Mudar os limites']);
    const soVe = com({ permission: 'falta', requests: [], requests_total: 0 }, { podeConectar: false });
    expect(botoes(soVe)).toEqual([]);
    expect(semTags(soVe)).toContain('Falta liberar no Regem.');
  });

  it('com erro: não diz que desligou, e dá para tentar de novo; sem a função, o bloco não existe', () => {
    const erro = bloco({ tipo: 'erro' });
    expect(erro).toContain('role="alert"');
    expect(semTags(erro)).toContain('Não deu para ler agora. Se estava ligado, continua ligado.');
    expect(botoes(erro)).toEqual(['Tentar de novo']);
    expect(com({ available: false })).not.toContain('Pedidos de plano pelo Mister');
    // A leitura rápida não pisca: o esqueleto só aparece depois da espera.
    expect(bloco({ tipo: 'carregando' })).not.toContain('Pedidos de plano pelo Mister');
  });
});

describe('os diálogos', () => {
  const reserva = createRef<HTMLElement>();
  const dialogo = (modo: 'ligar' | 'limites', vaiAoRegem = false, d = dados()) =>
    renderToStaticMarkup(createElement(DialogoPedidosMister, { modo, dados: d, vaiAoRegem, reserva, aoFechar: nada, aoSalvar: nada }));

  it('ligar: os dois limites de início, o que acontece com o plano e, sem a permissão, a ida ao Regem', () => {
    const html = dialogo('ligar', true);
    const texto = semTags(html);
    expect(texto).toContain('Ligar os pedidos pelo Mister');
    expect(texto).toContain('Nada é publicado sozinho.');
    expect(html).toContain('value="1,00"');
    expect(html).toContain('value="3"');
    expect(texto).toContain('Depois daqui, você vai ao Regem.');
    expect(botoes(html).slice(-2)).toEqual(['Cancelar', 'Ligar e ir ao Regem']);
    expect(botoes(dialogo('ligar')).at(-1)).toBe('Ligar');
    expect(semTags(dialogo('ligar'))).not.toContain('Depois daqui');
    // Cada campo tem o rótulo ligado e a dica anunciada.
    for (const m of html.matchAll(/<input[^>]* id="([^"]+)"[^>]*>/g)) {
      expect(html).toContain(`for="${m[1]}"`);
      expect(html).toContain(`aria-describedby="${m[1]}-dica"`);
      expect(html).toContain(`id="${m[1]}-dica"`);
    }
  });

  it('mudar os limites abre com o que está gravado; desligar diz o que quem pedir vai ouvir', () => {
    const html = dialogo('limites', false, dados({ cost_limit_usd_micros: 2_500_000, monthly_limit: 5 }));
    expect(html).toContain('value="2,50"');
    expect(html).toContain('value="5"');
    expect(botoes(html).at(-1)).toBe('Salvar os limites');
    const desligar = renderToStaticMarkup(createElement(DialogoDesligarPedidosMister, { marcaId: MARCA, reserva, aoFechar: nada, aoDesligar: nada }));
    expect(semTags(desligar)).toContain('Quem pedir o próximo plano ao Mister recebe a resposta de que os pedidos estão desligados no Liame. O plano que já foi pedido continua');
    expect(botoes(desligar).slice(-2)).toEqual(['Deixar ligado', 'Desligar']);
  });

  it('os limites digitados: a faixa do contrato, com vírgula ou ponto; o resto não passa', () => {
    // As faixas da tela são as do contrato (o servidor confere de novo).
    expect(FAIXA_DO_CUSTO).toEqual({ min: MISTER_PLAN_LIMITS.cost_usd_micros.min, max: MISTER_PLAN_LIMITS.cost_usd_micros.max });
    expect(FAIXA_DO_MES).toEqual({ min: MISTER_PLAN_LIMITS.per_month.min, max: MISTER_PLAN_LIMITS.per_month.max });
    expect(['1,00', '0,10', '20', '2.5'].map(custoDigitado)).toEqual([1_000_000, 100_000, 20_000_000, 2_500_000]);
    expect(['', '0,09', '20,01', 'um', '-1'].map(custoDigitado)).toEqual([null, null, null, null, null]);
    expect(['1', '10', ' 3 '].map(mesDigitado)).toEqual([1, 10, 3]);
    expect(['', '0', '11', '2,5', '1e1'].map(mesDigitado)).toEqual([null, null, null, null, null]);
    expect(custoParaEditar(1_000_000)).toBe('1,00');
  });
});

describe('os pedidos e o desfecho de cada um', () => {
  it('a gaveta: o período, quem pediu, o selo e a frase; e quantos ficaram de fora', () => {
    const requests = [
      pedido({ id: uuid(1), status: 'montando', plan: { id: uuid(21), status: 'montando', ai_cost_usd: 0, approved_at: null, approved_by: null } }),
      pedido({ id: uuid(2), notes: ['objetivo_do_plano_atual', 'sem_o_produto'] }),
      pedido({ id: uuid(3), plan: { id: uuid(22), status: 'aprovado', ai_cost_usd: 0.5, approved_at: local(20, 18, 40), approved_by: 'Ana' } }),
      pedido({ id: uuid(4), status: 'nao_deu', reason: 'limite_do_mes', detail: 'limite_do_mes', plan: null, posts: 1 }),
      pedido({ id: uuid(5), status: 'ja_havia', plan: null }),
      pedido({ id: uuid(6), status: 'vencido', plan: null }),
    ];
    const html = renderToStaticMarkup(createElement(GavetaPedidosMister, { dados: dados({ requests, requests_total: 8 }), agora: AGORA, reserva: createRef<HTMLElement>(), aoFechar: nada }));
    const texto = semTags(html);
    expect(texto).toContain('Pedidos pelo Mister (8)');
    expect(texto).toContain('De 11/02 a 10/03 · 12 postagens');
    expect(texto).toContain('1 postagem');
    expect(texto).toContain('Pedido por Marina');
    expect([...html.matchAll(/<span class="st st--(\w+)">([^<]+)<\/span>/g)].map((m) => [m[1], m[2]])).toEqual([
      ['info', 'Montando'],
      ['aguardando', 'Esperando aprovação'],
      ['concluido', 'Aprovado'],
      ['perigo', 'Não foi feito'],
      ['perigo', 'Não foi feito'],
      ['perigo', 'Não foi feito'],
    ]);
    expect(texto).toContain('O Estrategista está montando o calendário.');
    expect(texto).toContain('O objetivo ficou o do plano anterior.');
    expect(texto).toContain('Custo: US$ 0,50. Aprovado no Liame em');
    expect(texto).toContain('O limite de pedidos do mês já tinha sido usado.');
    expect(texto).toContain('Já havia um plano para esses dias.');
    expect(texto).toContain('Um pedido vencido não é feito depois.');
    expect(texto).toContain('Mais 2 pedidos, mais antigos, não aparecem aqui.');
  });

  it('o motivo mais fino vence; o código que a tela não conhece ainda vira uma frase, nunca o código cru', () => {
    expect(motivoDoPedido({ status: 'nao_deu', reason: 'outro', detail: 'sem_plano_anterior' })).toContain('ainda não teve um plano aprovado');
    expect(motivoDoPedido({ status: 'nao_deu', reason: 'limite_de_custo', detail: 'acima-do-limite-de-custo' })).toContain('aumentar o limite aqui');
    for (const detail of ['codigo_novo', 'toString', null]) {
      expect(motivoDoPedido({ status: 'nao_deu', reason: 'outro', detail })).toBe('O Liame não conseguiu fazer este pedido. Peça o plano pela Agenda.');
    }
    expect(seloDoPedido({ status: 'pronto', plan: null })).toEqual({ rotulo: 'Feito', tom: 'espera' });
    expect(desfechoDoPedido(pedido({ plan: null }))).toBe('O plano deste pedido não existe mais no Liame.');
    expect(notasDoPedido({ status: 'nao_deu', notes: ['comeca_hoje'] })).toEqual([]);
    expect(notasDoPedido({ status: 'pronto', notes: ['comeca_hoje', 'nota_nova'] })).toHaveLength(1);
    expect(periodoDoPedido({ from: '2027-01-04', to: '2027-01-04', posts: 1 })).toBe('De 04/01 a 04/01 · 1 postagem');
  });

  it('a regra em palavras: quantos já valeram e quem ligou, mesmo quando a pessoa já saiu', () => {
    expect(pedidosPorMes({ monthly_limit: 3, used_this_month: 0 })).toBe('Até 3');
    expect(pedidosPorMes({ monthly_limit: 3, used_this_month: 2 })).toBe('Até 3 (2 já usados neste mês)');
    expect(ligadoPor({ enabled_by: null, enabled_at: local(21, 9) }, AGORA)).toMatch(/^Alguém que já saiu do Liame, /);
    expect(situacaoDoBloco({ enabled: false, permission: 'liberada' })).toBe('desligado');
    // O que não é "liberada" (um valor novo do servidor) nunca aparece como ligado.
    expect(situacaoDoBloco({ enabled: true, permission: 'outra' })).toBe('permissao');
  });
});

describe('em qual cartão do Regem o bloco aparece', () => {
  const conexao = (o: Partial<ConnectionResponse>): ConnectionResponse => ({
    id: uuid(30),
    brand_id: MARCA,
    provider: 'regem',
    origin: 'oauth',
    status: 'ativa',
    error_code: null,
    authorized_by: 'Marina Silva',
    created_at: local(1),
    completed_at: local(1),
    refresh_expires_at: null,
    scopes: [],
    discovered: [],
    accounts: [],
    ...o,
  });

  it('um por marca: a primeira autorização ativa do Regem', () => {
    const lista = [
      conexao({ id: uuid(31), status: 'revogada' }),
      conexao({ id: uuid(32), provider: 'meta' }),
      conexao({ id: uuid(33) }),
      conexao({ id: uuid(34) }),
      conexao({ id: uuid(35), brand_id: uuid(2) }),
    ];
    expect([...cartoesComPedidosDoMister(lista)]).toEqual([uuid(33), uuid(35)]);
  });

  it('o cartão da autorização mostra o que recebeu, no fim; sem nada, continua como era', () => {
    const base = { conexao: conexao({}), podeConectar: true, aoEscolher: nada, aoConectar: null, aoRevogar: nada };
    const comBloco = renderToStaticMarkup(createElement(CartaoAutorizacaoRegem, { ...base, pedidos: createElement('section', { className: 'pm' }, 'Pedidos') }));
    expect(comBloco).toMatch(/<section class="pm">Pedidos<\/section><\/li>$/);
    expect(renderToStaticMarkup(createElement(CartaoAutorizacaoRegem, base))).not.toContain('class="pm"');
  });
});
