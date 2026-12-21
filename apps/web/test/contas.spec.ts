import type { AccountFreshness, ConnectedAccountResponse, ConnectionResponse, DiscoveredAccount } from '@liame/contracts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CartaoAutorizacao } from '@/components/contas/cartao-autorizacao';
import { CartaoAutorizacaoRegem } from '@/components/contas/cartao-autorizacao-regem';
import { DialogoConectar } from '@/components/contas/dialogo-conectar';
import { DialogoConectarRegem } from '@/components/contas/dialogo-conectar-regem';
import { DialogoLojasRegem } from '@/components/contas/dialogo-lojas-regem';
import { DialogoRevogar } from '@/components/contas/dialogo-revogar';
import {
  autorizacoesVisiveis,
  autorizadorDa,
  artigo,
  botaoLigar,
  chipsDoRegem,
  daPlataforma,
  enderecoSeguro,
  erroDaConexao,
  escolhiveis,
  escoposDoRegem,
  faixaDaVolta,
  faixaDoRegem,
  contasExistentes,
  lojaSugerida,
  lojasRepetidas,
  naPlataforma,
  lojaJaLigada,
  origemDoRegem,
  pedidosAoRegem,
  gruposDaEscolha,
  idDaConta,
  lerVolta,
  plataforma,
  quemAutorizou,
  regemRevogado,
  resumoDaDescoberta,
  situacaoDaConta,
  situacaoDaLoja,
  subDaLoja,
  ultimaLeitura,
  vencimentoDaAutorizacao,
} from '@/components/contas/textos';

// Regras puras de "Contas conectadas": volta do OAuth, frescor, descobertas e autorizações.
// Datas fixas no fuso local, nunca o relógio real (LIC-006, ERR-023).

const agora = new Date(2026, 8, 27, 9, 30, 0); // 27/09/2026 09:30
const local = (d: number, h: number, m = 0) => new Date(2026, 8, d, h, m).toISOString();
const ID = '01a0e1a1-ea5a-7822-a16c-376c2c942655';
const params = (q: string) => new URLSearchParams(q);

const descoberta = (provider: string, external_id: string, name: string, linked = false): DiscoveredAccount => ({
  provider,
  external_id,
  name,
  currency: 'BRL',
  timezone: 'America/Sao_Paulo',
  linked,
  via: null,
});

const conexao = (extra: Partial<ConnectionResponse> = {}): ConnectionResponse => ({
  id: ID,
  brand_id: '01a0e1a1-ea64-71ed-8775-f13002fd25f0',
  provider: 'google',
  origin: 'oauth',
  status: 'aguardando_escolha',
  error_code: null,
  authorized_by: null,
  created_at: local(27, 9, 0),
  completed_at: null,
  refresh_expires_at: null,
  scopes: [],
  discovered: [],
  accounts: [],
  ...extra,
});

describe('volta da autorização', () => {
  it('lê a conexão e o erro da URL; id fora do formato e erro desconhecido não passam como estão', () => {
    expect(lerVolta(params(`conexao=${ID}`))).toEqual({ conexao: ID, erro: null });
    expect(lerVolta(params(`conexao=${ID.toUpperCase()}&erro=recusada_na_plataforma`))).toEqual({ conexao: ID, erro: 'recusada_na_plataforma' });
    expect(lerVolta(params('erro=autorizacao_expirada'))).toEqual({ conexao: null, erro: 'autorizacao_expirada' });
    expect(lerVolta(params('conexao=../../v1/me&erro=<script>'))).toEqual({ conexao: null, erro: 'outro' });
    expect(lerVolta(params(''))).toEqual({ conexao: null, erro: null });
  });

  it('faixa de cada situação, com o artigo certo da plataforma', () => {
    const volta = { conexao: ID, erro: null };
    const d = [descoberta('google_ads', '4445556667', 'Casa Brasa Google', true), descoberta('google_ads', '5556667778', 'Loja 2'), descoberta('ga4', '333444555', 'Site'), descoberta('ga4', '999888777', 'Cardápio')];
    expect(faixaDaVolta(volta, conexao({ discovered: d }), 'Casa Brasa')).toEqual({
      tipo: 'escolher',
      titulo: 'O Google autorizou. Encontramos 4 contas.',
      texto: '2 do Google Ads e 2 propriedades do GA4. Escolha quais ligar à marca Casa Brasa.',
    });
    expect(faixaDaVolta(volta, conexao({ provider: 'meta', status: 'recebida' }), 'Casa Brasa')?.titulo).toBe('Conferindo a autorização com a Meta…');
    expect(faixaDaVolta(volta, conexao({ provider: 'meta', status: 'processando' }), 'X', { esgotou: true })?.tipo).toBe('demorando');
    expect(faixaDaVolta({ conexao: ID, erro: 'recusada_na_plataforma' }, conexao({ provider: 'meta', status: 'erro' }), 'X')).toMatchObject({
      tipo: 'erro',
      titulo: 'A Meta não autorizou a conexão.',
    });
    expect(faixaDaVolta({ conexao: null, erro: 'autorizacao_expirada' }, null, 'X')?.titulo).toBe('A autorização demorou demais.');
    expect(faixaDaVolta(volta, conexao({ status: 'erro', error_code: 'sem_permissao' }), 'X')?.titulo).toBe('Faltou permissão no Google.');
    expect(faixaDaVolta(volta, conexao({ status: 'expirada' }), 'X')?.tipo).toBe('erro');
    // Tudo já ligado e nada para reconectar: sem faixa.
    expect(faixaDaVolta(volta, conexao({ status: 'ativa', discovered: [d[0]!] }), 'X')).toBeNull();
    expect(faixaDaVolta(volta, null, 'X')).toBeNull();
  });

  it('reconectar: a conta desconectada por outra autorização volta a ser escolhível; as outras ligadas não', () => {
    const d = [descoberta('meta_ads', 'act_2233445566', 'Loja 2', true), descoberta('meta_ads', 'act_1234567890', 'Casa Brasa', true)];
    const existentes = [
      { provider: 'meta_ads', external_id: 'act_2233445566', status: 'desconectada', connection_id: 'outra', disconnected_at: null },
      { provider: 'meta_ads', external_id: 'act_1234567890', status: 'ativa', connection_id: 'outra', disconnected_at: null },
    ];
    expect(escolhiveis(conexao({ provider: 'meta', discovered: d }), existentes)).toEqual([{ conta: d[0], reconectar: true }]);
    expect(faixaDaVolta({ conexao: ID, erro: null }, conexao({ provider: 'meta', discovered: d }), 'Casa Brasa', { existentes })?.tipo).toBe('escolher');
    // A conta já é desta autorização: nada a reconectar.
    expect(escolhiveis(conexao({ discovered: d }), [{ ...existentes[0]!, connection_id: ID }])).toEqual([]);
  });

  it('escrita da Meta: a conta lida pela autorização de leitura entra na escolha da autorização de escrita (ERR-138)', () => {
    const d = [descoberta('meta_ads', 'act_1847866112423247', 'CA - Mister Burguer', true)];
    const conta = { provider: 'meta_ads', external_id: 'act_1847866112423247', status: 'ativa', connection_id: 'leitura', disconnected_at: null } as ConnectionResponse['accounts'][number];
    // A Meta não devolve os escopos: o que diz se a autorização é de escrita é `requested_access`.
    const leitura = conexao({ id: 'leitura', provider: 'meta', status: 'ativa', scopes: [], requested_access: null, accounts: [conta] });
    const existentes = contasExistentes([leitura]);
    expect(existentes.map((e) => e.escreve)).toEqual([false]);
    // Na produção, em 15/10/2026: a de escrita esperando a escolha, com a conta "já ligada" e 0 contas.
    const escrita = conexao({ provider: 'meta', status: 'aguardando_escolha', scopes: [], requested_access: 'escrita', discovered: d });
    expect(escolhiveis(escrita, existentes)).toEqual([{ conta: d[0], reconectar: true, escrita: true }]);
    const faixa = faixaDaVolta({ conexao: ID, erro: null }, escrita, 'Mister Burgers', { existentes });
    expect(faixa).toMatchObject({ tipo: 'escolher', titulo: 'A Meta autorizou o Liame a mudar os anúncios.' });
    expect(faixa?.texto).toContain('só com a aprovação de uma pessoa');
    // Uma de leitura nova (ou a antiga sem o campo) não assume a conta: fica travada, como antes.
    expect(escolhiveis({ ...escrita, requested_access: 'leitura' }, existentes)).toEqual([]);
    expect(escolhiveis({ ...escrita, requested_access: undefined }, existentes)).toEqual([]);
    // A conta já lida por outra de escrita não muda; e a resposta de antes do campo não sabe, então não oferece.
    expect(escolhiveis(escrita, contasExistentes([{ ...leitura, requested_access: 'escrita' }]))).toEqual([]);
    expect(escolhiveis(escrita, contasExistentes([{ ...leitura, requested_access: undefined }]))).toEqual([]);
    // O Google não tem a escrita por autorização: o campo da Meta não vale para ele.
    const google = conexao({ provider: 'google', requested_access: 'escrita', discovered: [descoberta('google_ads', '7984811811', 'Mister', true)] });
    const doGoogle = contasExistentes([{ ...leitura, provider: 'google', accounts: [{ ...conta, provider: 'google_ads', external_id: '7984811811' }] }]);
    expect(escolhiveis(google, doGoogle)).toEqual([]);
    // Conta já desligada não conta.
    expect(escolhiveis(escrita, existentes.map((e) => ({ ...e, disconnected_at: local(27, 8) })))).toEqual([]);
  });

  it('RegemCast: o token novo da distribuição para a mesma conta entra na escolha como troca de token (varredura do ERR-138)', () => {
    const d = [descoberta('regemcast', '3b8e2a1c-9d4f-4e6a-8c2b-1f7d5e9a3c64', 'MISTER BURGERS', true)];
    const conta = { provider: 'regemcast', external_id: d[0]!.external_id, status: 'ativa', connection_id: 'token-antigo', disconnected_at: null } as ConnectionResponse['accounts'][number];
    const existentes = contasExistentes([conexao({ id: 'token-antigo', provider: 'regemcast', origin: 'distribuicao', status: 'ativa', accounts: [conta] })]);
    const nova = conexao({ provider: 'regemcast', origin: 'distribuicao', discovered: d });
    expect(escolhiveis(nova, existentes)).toEqual([{ conta: d[0], reconectar: true, token: true }]);
    // A própria autorização do token de hoje não troca nada.
    expect(escolhiveis({ ...nova, id: 'token-antigo' }, existentes)).toEqual([]);
  });

  it('renovar (Google em fase de teste): a conta lida por uma autorização que vence ANTES desta entra na escolha (ERR-052)', () => {
    const d = [descoberta('google_ads', '7984811811', 'Mister', true), descoberta('ga4', '333444555', 'Site', true)];
    const antiga = conexao({ id: 'antiga', status: 'ativa', refresh_expires_at: local(29, 9), accounts: [] });
    // As contas ligadas saem da lista de conexões já com o vencimento da autorização que as lê.
    const contas = [
      { provider: 'google_ads', external_id: '7984811811', status: 'ativa', connection_id: 'antiga', disconnected_at: null },
      { provider: 'ga4', external_id: '333444555', status: 'ativa', connection_id: 'antiga', disconnected_at: null },
    ] as ConnectionResponse['accounts'];
    const existentes = contasExistentes([{ ...antiga, accounts: contas }]);
    expect(existentes.map((e) => e.vence_em)).toEqual([local(29, 9), local(29, 9)]);

    // A nova vence depois (ou não vence): as duas contas viram escolhíveis, como renovação.
    const nova = conexao({ discovered: d, refresh_expires_at: new Date(2026, 9, 4, 9).toISOString() });
    expect(escolhiveis(nova, existentes)).toEqual([
      { conta: d[0], reconectar: true, renovar: true },
      { conta: d[1], reconectar: true, renovar: true },
    ]);
    expect(escolhiveis(conexao({ discovered: d, refresh_expires_at: null }), existentes).map((o) => o.renovar)).toEqual([true, true]);
    expect(faixaDaVolta({ conexao: ID, erro: null }, nova, 'Mister Burgers', { existentes })?.tipo).toBe('escolher');

    // A nova vence ANTES da que já lê (ou a que lê não vence, como na Meta): fica travada, como sempre.
    expect(escolhiveis(conexao({ discovered: d, refresh_expires_at: local(28, 9) }), existentes)).toEqual([]);
    expect(escolhiveis(nova, existentes.map((e) => ({ ...e, vence_em: null })))).toEqual([]);
    // A própria autorização que vence não "renova" as contas dela.
    expect(escolhiveis({ ...nova, id: 'antiga' }, existentes)).toEqual([]);
    // Conta já desligada não conta.
    expect(escolhiveis(nova, existentes.map((e) => ({ ...e, disconnected_at: local(27, 8) })))).toEqual([]);
  });

  it('descobertas agrupadas na ordem Meta, Google Ads, GA4, e o botão de ligar', () => {
    const grupos = gruposDaEscolha([descoberta('ga4', '1', 'Site'), descoberta('google_ads', '2', 'B'), descoberta('google_ads', '3', 'A'), descoberta('meta_ads', 'act_4', 'M')]);
    expect(grupos.map((g) => [g.titulo, g.contas.map((c) => c.name)])).toEqual([
      ['Meta Ads', ['M']],
      ['Google Ads', ['A', 'B']],
      ['Google Analytics (GA4)', ['Site']],
    ]);
    expect(resumoDaDescoberta([descoberta('meta_ads', 'act_1', 'a')])).toBe('1 conta de anúncio da Meta');
    expect(resumoDaDescoberta([descoberta('meta_ads', 'act_1', 'a'), descoberta('meta_ads', 'act_2', 'b'), descoberta('ga4', '3', 'c')])).toBe(
      '2 contas de anúncio da Meta e 1 propriedade do GA4',
    );
    expect(botaoLigar(0)).toBe('Escolha ao menos uma');
    expect(botaoLigar(1)).toBe('Ligar 1 conta');
    expect(botaoLigar(2)).toBe('Ligar 2 contas');
  });
});

describe('contas ligadas', () => {
  const conta = (extra: Partial<AccountFreshness>, freshness = 'fresh', ultima: string | null = local(27, 6, 12)): AccountFreshness => ({
    connected_account_id: ID,
    brand_id: ID,
    provider: 'meta_ads',
    name: 'Casa Brasa',
    status: 'ativa',
    status_reason: null,
    datasets: [{ dataset: 'metricas', freshness, last_success_at: ultima, last_attempt_at: ultima, last_error: null, next_at: null }],
    ...extra,
  });

  it('situação: status da conta primeiro, depois o frescor', () => {
    expect(situacaoDaConta(conta({}))).toMatchObject({ rotulo: 'Em dia', tom: 'ok', precisaDeVoce: false });
    expect(situacaoDaConta(conta({}, 'delayed'))).toMatchObject({ rotulo: 'Atrasado', tom: 'atencao', precisaDeVoce: false });
    expect(situacaoDaConta(conta({}, 'stale')).rotulo).toBe('Atrasado');
    expect(situacaoDaConta(conta({ status: 'desconectada', status_reason: 'A Meta recusou a autorização.' }))).toMatchObject({
      rotulo: 'Desconectada',
      motivo: 'A Meta recusou a autorização.',
      precisaDeVoce: true,
      reconectar: true,
    });
    expect(situacaoDaConta(conta({ status: 'sem_permissao' }, 'unknown', null))).toMatchObject({ rotulo: 'Sem permissão', precisaDeVoce: true, reconectar: false });
    expect(situacaoDaConta(conta({ status: 'erro' })).precisaDeVoce).toBe(false);
    expect(situacaoDaConta(conta({ datasets: [] })).rotulo).toBe('Primeira leitura');
  });

  it('última leitura como no protótipo', () => {
    expect(ultimaLeitura(local(27, 6, 12), agora)).toBe('hoje, 06:12');
    expect(ultimaLeitura(local(26, 6, 20), agora)).toBe('ontem, 06:20');
    expect(ultimaLeitura(local(25, 6, 14), agora)).toBe('há 2 dias');
    expect(ultimaLeitura(new Date(2026, 7, 1, 10).toISOString(), agora)).toBe('01/08');
    expect(ultimaLeitura(null, agora)).toBe('nunca');
  });

  it('id como a plataforma mostra', () => {
    expect(idDaConta('google_ads', '4445556667')).toBe('444-555-6667');
    expect(idDaConta('meta_ads', 'act_1234567890')).toBe('act_1234567890');
    expect(idDaConta('ga4', '333444555')).toBe('333444555');
  });
});

describe('autorizações', () => {
  it('lista as que valem e as que falharam depois de valer; tentativa que não chegou a valer fica de fora', () => {
    const conta = { id: ID, brand_id: ID, connection_id: ID, provider: 'meta_ads', external_id: 'act_1', name: 'a', currency: null, timezone: null, status: 'ativa', status_reason: null, unit_id: null, unit_name: null, scopes: [], connected_at: local(20, 8), disconnected_at: null };
    const lista = [
      conexao({ id: 'a', status: 'ativa' }),
      conexao({ id: 'b', status: 'aguardando_escolha' }),
      conexao({ id: 'c', status: 'recebida' }),
      conexao({ id: 'd', status: 'recebida', completed_at: local(20, 8) }),
      conexao({ id: 'e', status: 'erro', accounts: [conta] }),
      conexao({ id: 'f', status: 'erro' }),
      conexao({ id: 'g', status: 'revogada', completed_at: local(20, 8) }),
    ];
    expect(autorizacoesVisiveis(lista).map((c) => c.id)).toEqual(['a', 'b', 'd', 'e']);
  });

  it('Google em modo de teste: quando vence', () => {
    expect(vencimentoDaAutorizacao({ refresh_expires_at: null }, agora)).toBeNull();
    const vence = new Date(2026, 8, 29, 10, 40).toISOString();
    expect(vencimentoDaAutorizacao({ refresh_expires_at: vence }, agora)).toEqual({
      venceu: false,
      texto: 'Vence em 29/09/2026 (app do Google em fase de teste). Conecte de novo antes para a leitura não parar.',
    });
    expect(vencimentoDaAutorizacao({ refresh_expires_at: local(26, 10) }, agora)?.venceu).toBe(true);
  });
});

describe('quem autorizou', () => {
  it('primeiro nome, como no cartão do protótipo; sem nome (pessoa sem vínculo visível), nada', () => {
    expect(quemAutorizou({ authorized_by: 'Rodrigo de Oliveira' })).toBe('Rodrigo');
    expect(quemAutorizou({ authorized_by: '  Ana  ' })).toBe('Ana');
    expect(quemAutorizou({ authorized_by: null })).toBeNull();
    expect(quemAutorizou({ authorized_by: '   ' })).toBeNull();
  });
});

// Lojas do Regem (protótipo P2, aprovado em 29/09/2026): a leitura dos pedidos, o que a loja libera e a autorização.
describe('lojas do Regem', () => {
  const COMPLETO = ['pedidos.ler', 'custos.ler', 'clientes.anonimizacao.ler', 'cupons.ler', 'cupons.uso.ler'];
  const SEM_CUSTO = COMPLETO.filter((e) => e !== 'custos.ler');
  const loja = (extra: Partial<AccountFreshness> = {}, pedidosEm: string | null = local(27, 9, 20)): AccountFreshness => ({
    connected_account_id: ID,
    brand_id: ID,
    provider: 'regem',
    name: 'Mister Burguer Steakhouse',
    status: 'ativa',
    status_reason: null,
    datasets: [
      { dataset: 'cupons', freshness: 'fresh', last_success_at: local(27, 9, 20), last_attempt_at: local(27, 9, 20), last_error: null, next_at: null },
      { dataset: 'pedidos', freshness: 'fresh', last_success_at: pedidosEm, last_attempt_at: pedidosEm, last_error: null, next_at: null },
    ],
    ...extra,
  });
  const contaRegem = (extra: Partial<ConnectedAccountResponse> = {}): ConnectedAccountResponse => ({
    id: ID,
    brand_id: ID,
    connection_id: ID,
    provider: 'regem',
    external_id: 'loja-1',
    name: 'Mister Burguer Steakhouse',
    currency: 'BRL',
    timezone: 'America/Sao_Paulo',
    status: 'ativa',
    status_reason: null,
    unit_id: ID,
    unit_name: 'Mister Burguer Steakhouse',
    scopes: SEM_CUSTO,
    connected_at: local(20, 8),
    disconnected_at: null,
    ...extra,
  });

  it('situação da loja: pedidos em dia, primeira leitura, atrasados só depois de 2 horas, sem custos e desconectada', () => {
    const completa = { scopes: COMPLETO, origem: 'oauth' };
    expect(situacaoDaLoja(loja(), completa, agora)).toMatchObject({ rotulo: 'Pedidos em dia', tom: 'ok', precisaDeVoce: false, ultimaLeituraEm: local(27, 9, 20) });
    expect(situacaoDaLoja(loja({}, null), completa, agora)).toMatchObject({ rotulo: 'Primeira leitura', tom: 'lendo', motivo: 'Trazendo os pedidos dos últimos 90 dias. Leva alguns minutos.' });
    // 09:30 menos 1h59 ainda está em dia; 2h01, atrasado.
    expect(situacaoDaLoja(loja({}, local(27, 7, 31)), completa, agora).rotulo).toBe('Pedidos em dia');
    expect(situacaoDaLoja(loja({}, local(27, 7, 29)), completa, agora)).toMatchObject({ rotulo: 'Pedidos atrasados', tom: 'atencao' });
    expect(situacaoDaLoja(loja(), { scopes: SEM_CUSTO, origem: 'oauth' }, agora)).toMatchObject({
      rotulo: 'Sem custos',
      tom: 'atencao',
      precisaDeVoce: true,
      motivo: 'Quem autorizou não tem permissão financeira no Regem: a margem desta loja fica desconhecida.',
    });
    expect(situacaoDaLoja(loja(), { scopes: SEM_CUSTO, origem: 'distribuicao' }, agora).motivo).toBe('O token desta loja foi emitido sem o custo dos itens: a margem desta loja fica desconhecida.');
    expect(situacaoDaLoja(loja({ status: 'desconectada' }), completa, agora)).toMatchObject({
      rotulo: 'Desconectada',
      tom: 'perigo',
      precisaDeVoce: true,
      reconectar: true,
      motivo: 'A autorização foi revogada no Regem — conecte de novo.',
    });
    expect(subDaLoja('Centro')).toBe('Loja no Liame: Centro · token próprio da loja');
    expect(subDaLoja(null)).toBe('Sem loja no Liame · token próprio da loja');
    expect(plataforma('regem')).toEqual({ nome: 'Regem', classe: 'regem' });
  });

  it('o que o Liame recebe: liberado, não liberado (com o porquê do custo) e o cupom desligado no Liame', () => {
    const lista = escoposDoRegem([...SEM_CUSTO, 'cupons.criar', 'clientes.telefone.ler'], 'distribuicao');
    expect(lista.map((e) => [e.cod, e.estado])).toEqual([
      ['pedidos.ler', 'liberado'],
      ['custos.ler', 'nao_liberado'],
      ['clientes.anonimizacao.ler', 'liberado'],
      ['cupons.ler', 'liberado'],
      ['cupons.uso.ler', 'liberado'],
      ['cupons.criar', 'desligado'],
      ['clientes.telefone.ler', 'liberado'],
    ]);
    expect(lista[1]!.texto).toBe('O token desta loja foi emitido sem o custo dos itens.');
    expect(escoposDoRegem(SEM_CUSTO, 'oauth')[1]!.texto).toContain('permissão financeira no Regem');
    expect(lista[6]!.rotulo).toBe('Telefone do cliente, pseudonimizado');
    expect(escoposDoRegem(['escopo.novo'], 'oauth').at(-1)).toMatchObject({ cod: 'escopo.novo', rotulo: 'escopo.novo', estado: 'liberado' });
  });

  it('faixa do topo: a revogada vem antes da sem custo; tudo certo, nenhuma', () => {
    const l = { nome: 'Loja Centro', desconectada: false, semCusto: false, origem: 'oauth' };
    expect(faixaDoRegem([l])).toBeNull();
    expect(faixaDoRegem([{ ...l, semCusto: true }])).toEqual({
      tipo: 'atencao',
      titulo: 'O Regem liberou os pedidos, mas não o custo dos itens',
      texto: 'Quem autorizou não tem permissão financeira no Regem. Sem o custo, a margem fica desconhecida e os Resultados não dizem se deu lucro. Para liberar, um presidente autoriza de novo.',
      botao: 'Autorizar de novo',
    });
    expect(faixaDoRegem([{ ...l, semCusto: true, origem: 'distribuicao' }])!.texto).toBe(
      'O token da loja foi emitido sem o custo dos itens. Sem o custo, a margem fica desconhecida e os Resultados não dizem se deu lucro.',
    );
    expect(faixaDoRegem([{ ...l, semCusto: true }, { ...l, nome: 'Loja Barra', desconectada: true }])).toMatchObject({
      tipo: 'perigo',
      titulo: 'A autorização foi revogada no Regem — conecte de novo',
      botao: 'Conectar o Regem de novo',
      texto: 'Os pedidos da Loja Barra pararam de chegar. Até conectar de novo, os Resultados mostram o caixa só até a última leitura.',
    });
  });

  it('cartão da autorização: quem autorizou e quantas lojas, o aviso de sem custo, a lista do que o Liame recebe e a revogada', () => {
    const cartao = (c: ConnectionResponse, podeConectar = true, aoConectar: (() => void) | null = null) =>
      renderToStaticMarkup(createElement(CartaoAutorizacaoRegem, { conexao: c, podeConectar, aoEscolher: null, aoConectar, aoRevogar: () => {} }));
    const daDistribuicao = cartao(conexao({ provider: 'regem', origin: 'distribuicao', status: 'ativa', completed_at: local(30, 9), scopes: SEM_CUSTO, accounts: [contaRegem()] }));
    expect(daDistribuicao).toContain('<b>Autorizada em 30/09/2026</b>');
    expect(daDistribuicao).toContain('pela distribuição DMS · 1 loja');
    expect(daDistribuicao).toContain('Um token para cada loja, guardado cifrado no Liame e só em hash no Regem.');
    expect(daDistribuicao).toContain('Sem o custo dos itens: o token desta loja foi emitido sem ele.');
    expect(daDistribuicao).toContain('O que o Liame recebe');
    expect(daDistribuicao).toContain('aria-expanded="false"');
    expect(daDistribuicao).toContain('<code>custos.ler</code><span class="st st--aguardando">Não liberado</span>');
    expect(daDistribuicao).toContain('<code>pedidos.ler</code><span class="st st--concluido">Liberado</span>');
    expect(daDistribuicao).toContain('aria-label="Revogar a autorização do Regem de 30/09/2026"');

    const peloPresidente = cartao(
      conexao({ provider: 'regem', status: 'ativa', authorized_by: 'Rodrigo Silva', completed_at: local(29, 10), scopes: [...COMPLETO, 'cupons.criar'], accounts: [contaRegem({ scopes: COMPLETO }), contaRegem({ id: 'b', external_id: 'loja-2' })] }),
    );
    expect(peloPresidente).toContain('<b>Autorizada por Rodrigo</b>');
    expect(peloPresidente).toContain('presidente no Regem · em 29/09/2026 · 2 lojas');
    expect(peloPresidente).not.toContain('Sem o custo dos itens');
    expect(peloPresidente).toContain('Liberado · desligado no Liame');

    const revogada = conexao({ provider: 'regem', status: 'ativa', scopes: SEM_CUSTO, accounts: [contaRegem({ status: 'desconectada' })] });
    expect(regemRevogado(revogada)).toBe(true);
    expect(regemRevogado(conexao({ provider: 'regem', status: 'ativa', accounts: [contaRegem(), contaRegem({ status: 'desconectada' })] }))).toBe(false);
    const html = cartao(revogada);
    expect(html).toContain('Revogada no Regem. A leitura dos pedidos parou; conecte de novo para voltar.');
    expect(html).not.toContain('Sem o custo dos itens');
    // Quem só vê não revoga, mas pode abrir a lista do que o Liame recebe.
    const soLeitura = cartao(revogada, false);
    expect(soLeitura).not.toContain('Revogar');
    expect(soLeitura).toContain('O que o Liame recebe');
  });
});

// Conectar o Regem e ligar as lojas (protótipo P2, parte 2): a volta do Regem, a troca de token e os diálogos.
describe('conectar o Regem e ligar as lojas', () => {
  const descoberta = (externalId: string, name: string, linked = false): DiscoveredAccount => ({ provider: 'regem', external_id: externalId, name, currency: 'BRL', timezone: 'America/Sao_Paulo', linked, via: null });
  const doRegem = (extra: Partial<ConnectionResponse> = {}) =>
    conexao({ provider: 'regem', status: 'aguardando_escolha', completed_at: local(27, 9), scopes: ['pedidos.ler', 'clientes.anonimizacao.ler', 'cupons.ler', 'cupons.uso.ler'], ...extra });
  const semElemento = { current: null };

  it('o Regem entra nos textos: artigo, "no Regem", "do Regem" e os erros da volta', () => {
    expect(artigo('regem')).toBe('O Regem');
    expect(naPlataforma('regem')).toBe('no Regem');
    expect(daPlataforma('regem')).toBe('do Regem');
    expect([naPlataforma('meta'), naPlataforma('google'), naPlataforma(null)]).toEqual(['na Meta', 'no Google', 'na plataforma']);
    expect(erroDaConexao('recusada_na_plataforma', 'regem').titulo).toBe('O Regem não autorizou a conexão.');
    expect(erroDaConexao('autorizacao_expirada', 'regem').texto).toBe('A volta do Regem chegou depois de 10 minutos. Nada foi ligado: conecte de novo.');
    expect(erroDaConexao('sem_permissao', 'regem')).toEqual({ titulo: 'Faltou permissão no Regem.', texto: 'A autorização não deu acesso às lojas. Conecte de novo.' });
    // Meta e Google ficam como eram.
    expect(erroDaConexao('autorizacao_expirada', 'google').texto).toBe('A volta do Google chegou depois de 10 minutos. Nada foi ligado: conecte de novo.');
    expect(erroDaConexao('sem_permissao', 'meta').titulo).toBe('Faltou permissão na Meta.');
    expect(enderecoSeguro('https://app.dmsregem.com/integracoes/autorizar?cliente=liame')).toBe('https://app.dmsregem.com/integracoes/autorizar?cliente=liame');
    expect(enderecoSeguro('javascript:alert(1)')).toBeNull();
  });

  // Hub DMS, B1: a autorização do RegemCast usava o cartão da Meta e do Google, que dizia "da Meta" e "na Meta", e o
  // "Conectar de novo" abria o diálogo da Meta e do Google, que não conecta o RegemCast (beco sem saída).
  it('o RegemCast entra nos textos: autorizador, artigo, "no RegemCast", "do RegemCast" e a volta de outro emissor', () => {
    expect(autorizadorDa('regemcast')).toBe('regemcast');
    expect(artigo('regemcast')).toBe('O RegemCast');
    expect(naPlataforma('regemcast')).toBe('no RegemCast');
    expect(daPlataforma('regemcast')).toBe('do RegemCast');
    expect(erroDaConexao('emissor_invalido', 'regemcast')).toEqual({
      titulo: 'A volta não veio do RegemCast.',
      texto: 'Por segurança, a autorização foi descartada antes de valer. Nada foi ligado: conecte de novo.',
    });
  });

  it('o cartão da autorização do RegemCast fala do RegemCast, nunca da Meta; "Conectar de novo" só quando leva à autorização por clique', () => {
    const base = { agora: new Date(local(28, 10, 0)), podeConectar: true, procurando: false, aoEscolher: null, aoProcurar: () => {}, aoRevogar: () => {} };
    const porClique = conexao({ provider: 'regemcast', origin: 'oauth', status: 'ativa', completed_at: local(27, 9, 5) });
    const ativa = renderToStaticMarkup(createElement(CartaoAutorizacao, { ...base, conexao: porClique, aoReconectar: null }));
    expect(ativa).toContain('Autorizada pelo dono da conta no RegemCast, sem prazo de validade.');
    expect(ativa).toContain('autorização do RegemCast de');
    expect(ativa).not.toContain('Meta');
    const daDistribuicao = renderToStaticMarkup(createElement(CartaoAutorizacao, { ...base, conexao: { ...porClique, origin: 'distribuicao' }, aoReconectar: null }));
    expect(daDistribuicao).toContain('Ligada pela DMS, com o token da conta, sem prazo de validade.');

    const falhou = { ...porClique, status: 'erro', error_code: 'credencial_recusada' };
    const semClique = renderToStaticMarkup(createElement(CartaoAutorizacao, { ...base, conexao: falhou, aoReconectar: null }));
    expect(semClique).not.toContain('Conectar de novo');
    expect(semClique).toContain('A conexão com o RegemCast é feita pela DMS: fale com o suporte para ligar de novo.');
    const comClique = renderToStaticMarkup(createElement(CartaoAutorizacao, { ...base, conexao: falhou, aoReconectar: () => {} }));
    expect(comClique).toContain('Conectar de novo');
    expect(comClique).not.toContain('fale com o suporte');
    const procurando = renderToStaticMarkup(createElement(CartaoAutorizacao, { ...base, conexao: porClique, procurando: true, aoReconectar: null }));
    expect(procurando).toContain('Procurando as contas no RegemCast…');
  });

  it('diálogo de conectar: a opção do RegemCast só aparece quando a API diz que dá (autorização por clique)', () => {
    const marcas = [{ id: ID, name: 'Mister Burgers', archived_at: null, purge_after: null }];
    const base = { marcas, marcaInicial: null, reserva: semElemento, aoFechar: () => {}, aoIr: () => {} };
    expect(renderToStaticMarkup(createElement(DialogoConectar, base))).not.toContain('RegemCast');
    const com = renderToStaticMarkup(createElement(DialogoConectar, { ...base, comRegemcast: true }));
    expect(com).toContain('<b>RegemCast · mensagens no WhatsApp</b>');
    expect(com).toContain('O dono da conta confirma com a senha no RegemCast.');
  });

  it('a volta do Regem: conferindo fala em lojas; depois, "O Regem autorizou N lojas" com o botão "Ligar lojas"', () => {
    const conferindo = faixaDaVolta({ conexao: ID, erro: null }, doRegem({ status: 'processando' }), 'Mister Burgers');
    expect(conferindo).toMatchObject({ tipo: 'conferindo', titulo: 'Conferindo a autorização com o Regem…' });
    expect(conferindo!.texto).toContain('as lojas que você liberou');
    const duas = doRegem({ discovered: [descoberta('loja-1', 'Loja Centro'), descoberta('loja-2', 'Loja Barra')] });
    expect(faixaDaVolta({ conexao: ID, erro: null }, duas, 'Mister Burgers')).toEqual({
      tipo: 'escolher',
      titulo: 'O Regem autorizou 2 lojas.',
      texto: 'Ligue cada uma a uma loja do Liame. A primeira leitura traz os pedidos dos últimos 90 dias.',
      botao: 'Ligar lojas',
    });
    const uma = doRegem({ discovered: [descoberta('loja-1', 'Loja Centro')] });
    expect(faixaDaVolta({ conexao: ID, erro: null }, uma, 'Mister Burgers')).toMatchObject({ titulo: 'O Regem autorizou 1 loja.', texto: expect.stringContaining('Ligue a loja a uma loja do Liame.') });
  });

  it('loja já ligada por OUTRA autorização entra na escolha como troca de token; pela mesma, não', () => {
    const c = doRegem({ id: 'nova', discovered: [descoberta('loja-1', 'Loja Centro', true), descoberta('loja-2', 'Loja Barra')] });
    const ligada = (connectionId: string, status = 'ativa') => ({ provider: 'regem', external_id: 'loja-1', status, connection_id: connectionId, disconnected_at: null });
    expect(escolhiveis(c, [ligada('antiga')]).map((o) => [o.conta.external_id, o.reconectar])).toEqual([
      ['loja-1', true],
      ['loja-2', false],
    ]);
    expect(escolhiveis(c, [ligada('nova')]).map((o) => o.conta.external_id)).toEqual(['loja-2']);
    // Conta de anúncio ativa em outra autorização continua travada (só a do Regem troca de token).
    const meta = conexao({ id: 'nova', discovered: [{ provider: 'meta_ads', external_id: 'act_1', name: 'Conta', currency: 'BRL', timezone: null, linked: true, via: null }] });
    expect(escolhiveis(meta, [{ provider: 'meta_ads', external_id: 'act_1', status: 'ativa', connection_id: 'antiga', disconnected_at: null }])).toEqual([]);
  });

  it('o que o Liame pede, as etiquetas do que a loja libera, a loja sugerida e a loja repetida', () => {
    expect(pedidosAoRegem().map((e) => [e.cod, e.opcional, e.nota])).toEqual([
      ['pedidos.ler', false, null],
      ['custos.ler', true, 'só com permissão financeira'],
      ['clientes.anonimizacao.ler', false, null],
      ['cupons.ler', false, null],
      ['cupons.uso.ler', false, null],
      ['cupons.criar', true, 'com aprovação'],
      ['atendimento.canais.ler', false, null],
    ]);
    expect(chipsDoRegem(['pedidos.ler', 'clientes.anonimizacao.ler', 'cupons.ler', 'cupons.uso.ler', 'cupons.criar'], 'oauth').map((c) => [c.texto, c.classe])).toEqual([
      ['Pedidos', 'st--concluido'],
      ['Custo dos itens: não liberado', 'st--aguardando'],
      ['Aviso de cliente anonimizado', 'st--concluido'],
      ['Cupons', 'st--concluido'],
      ['Usos dos cupons', 'st--concluido'],
      ['Criar cupom de campanha · desligado no Liame', 'st--espera'],
    ]);
    // Com a criação de cupom ligada para a empresa, a permissão que a loja liberou passa a valer.
    const comEscrita = chipsDoRegem(['pedidos.ler', 'cupons.criar'], 'oauth', true).find((c) => c.cod === 'cupons.criar');
    expect(comEscrita).toMatchObject({ texto: 'Criar cupom de campanha', classe: 'st--concluido' });
    expect(escoposDoRegem(['cupons.criar'], 'oauth', true).find((e) => e.cod === 'cupons.criar')).toMatchObject({ estado: 'liberado', texto: 'Criar cupom de campanha pelo Liame, sempre com aprovação de alguém da sua empresa.' });
    // Ligada para a empresa, mas a loja não liberou: continua "não liberado".
    expect(chipsDoRegem(['pedidos.ler'], 'oauth', true).find((c) => c.cod === 'cupons.criar')).toMatchObject({ texto: 'Criar cupom de campanha: não liberado', classe: 'st--aguardando' });
    const lojas = [
      { id: 'u1', name: 'Loja Centro' },
      { id: 'u2', name: 'Barra' },
    ];
    expect(lojaSugerida(' loja centro ', lojas)).toBe('u1');
    expect(lojaSugerida('Loja Barra', lojas)).toBe(''); // sem a de mesmo nome: "Criar loja no Liame"
    expect([...lojasRepetidas({ a: 'u1', b: 'u1', c: 'u2', d: '', e: '' })].sort()).toEqual(['a', 'b']);
    expect(lojasRepetidas({ a: 'u1', b: 'u2', c: '' }).size).toBe(0);
  });

  it('diálogo de conectar: a opção do Regem só aparece quando dá para conectar; o diálogo do Regem diz o que pede e o que nunca vem', () => {
    const marcas = [{ id: ID, name: 'Mister Burgers', archived_at: null, purge_after: null }];
    const base = { marcas, marcaInicial: null, reserva: semElemento, aoFechar: () => {}, aoIr: () => {} };
    const sem = renderToStaticMarkup(createElement(DialogoConectar, base));
    expect(sem).not.toContain('Regem · vendas da loja');
    expect(sem).toContain('O Liame só lê: não cria, não muda e não gasta nada.');
    const com = renderToStaticMarkup(createElement(DialogoConectar, { ...base, aoRegem: () => {} }));
    expect(com).toContain('<b>Regem · vendas da loja</b>');
    expect(com).toContain('No Regem, a única escrita possível é o cupom de campanha, sempre com aprovação.');

    const regem = renderToStaticMarkup(createElement(DialogoConectarRegem, base));
    expect(regem).toContain('Conectar o Regem</h2>');
    expect(regem).toContain('Você vai ao Regem escolher as lojas; o Liame recebe só o que estiver marcado.');
    expect(regem).toContain('<b>Entre no Regem</b> com o perfil de presidente.');
    expect(regem).toContain('<code>custos.ler</code><span class="st st--espera">só com permissão financeira</span>');
    expect(regem).toContain('Nome, telefone, e-mail e endereço de cliente.');
    expect(regem).toContain('Nenhuma senha ou token passa por você');
    expect(regem).toContain('Ir para o Regem');
    expect(regem).not.toContain('<select'); // uma marca só: não pergunta
    const duasMarcas = renderToStaticMarkup(createElement(DialogoConectarRegem, { ...base, marcas: [...marcas, { ...marcas[0]!, id: 'outra', name: 'Outra' }] }));
    expect(duasMarcas).toContain('<select');
  });

  it('cartão da autorização revogada oferece "Conectar de novo" só quando dá para conectar o Regem', () => {
    const revogada = conexao({ provider: 'regem', status: 'erro', scopes: [], accounts: [] });
    const render = (aoConectar: (() => void) | null, podeConectar = true) =>
      renderToStaticMarkup(createElement(CartaoAutorizacaoRegem, { conexao: revogada, podeConectar, aoEscolher: null, aoConectar, aoRevogar: () => {} }));
    expect(render(() => {})).toContain('Conectar de novo');
    expect(render(null)).not.toContain('Conectar de novo');
    expect(render(() => {}, false)).not.toContain('Conectar de novo');
    const ativa = conexao({ provider: 'regem', status: 'ativa', scopes: ['pedidos.ler', 'custos.ler'], accounts: [] });
    expect(renderToStaticMarkup(createElement(CartaoAutorizacaoRegem, { conexao: ativa, podeConectar: true, aoEscolher: null, aoConectar: () => {}, aoRevogar: () => {} }))).not.toContain('Conectar de novo');
  });
});

// Hub DMS (F3, parte C, PR 4): a autorização por clique do Regem. Cada loja tem a própria ligação (não um token), o
// presidente confirma com a senha do Regem, e o custo é uma opção que nasce desligada: os textos dizem isso, e a
// autorização de 01/10 e a da distribuição seguem com os textos de sempre.
describe('a autorização por clique do Regem', () => {
  const SEM_CUSTO = ['pedidos.ler', 'clientes.anonimizacao.ler', 'cupons.ler', 'cupons.uso.ler'];
  const semElemento = { current: null };
  const porClique = (extra: Partial<ConnectionResponse> = {}) =>
    conexao({ provider: 'regem', origin: 'oauth', authorization_flow: 'clique', status: 'ativa', authorized_by: 'Rodrigo Silva', completed_at: local(27, 9), scopes: SEM_CUSTO, ...extra });

  it('a origem dos textos: `clique` só na autorização por clique; a de 01/10 e a da distribuição seguem como estão', () => {
    expect(origemDoRegem(porClique())).toBe('clique');
    expect(origemDoRegem(conexao({ provider: 'regem', authorization_flow: null }))).toBe('oauth');
    expect(origemDoRegem(conexao({ provider: 'regem', origin: 'distribuicao' }))).toBe('distribuicao');
  });

  it('a linha de baixo, a situação sem custo, o porquê do custo e a faixa falam da ligação e da opção desligada', () => {
    expect(subDaLoja('Centro', 'clique')).toBe('Loja no Liame: Centro · ligação própria da loja');
    expect(subDaLoja(null, 'clique')).toBe('Sem loja no Liame · ligação própria da loja');
    expect(subDaLoja('Centro', 'oauth')).toBe('Loja no Liame: Centro · token próprio da loja');
    const loja: AccountFreshness = {
      connected_account_id: ID,
      brand_id: ID,
      provider: 'regem',
      name: 'Loja Centro',
      status: 'ativa',
      status_reason: null,
      datasets: [{ dataset: 'pedidos', freshness: 'fresh', last_success_at: local(27, 9, 20), last_attempt_at: local(27, 9, 20), last_error: null, next_at: null }],
    };
    expect(situacaoDaLoja(loja, { scopes: SEM_CUSTO, origem: 'clique' }, agora).motivo).toBe('O custo dos itens não foi liberado nesta autorização: a margem desta loja fica desconhecida.');
    expect(escoposDoRegem(SEM_CUSTO, 'clique')[1]).toMatchObject({
      cod: 'custos.ler',
      estado: 'nao_liberado',
      texto: 'O custo dos itens não foi liberado nesta autorização. Para liberar, um presidente que vê valores em R$ no Regem autoriza de novo.',
    });
    expect(faixaDoRegem([{ nome: 'Loja Centro', desconectada: false, semCusto: true, origem: 'clique' }])!.texto).toBe(
      'O custo dos itens não foi liberado nesta autorização. Sem o custo, a margem fica desconhecida e os Resultados não dizem se deu lucro. Para liberar, um presidente que vê valores em R$ no Regem autoriza de novo.',
    );
  });

  it('o cartão: uma ligação por loja, autorizada com a senha de um presidente, e o porquê do custo', () => {
    const html = renderToStaticMarkup(createElement(CartaoAutorizacaoRegem, { conexao: porClique({ accounts: [] }), podeConectar: true, aoEscolher: null, aoConectar: null, aoRevogar: () => {} }));
    expect(html).toContain('Uma ligação para cada loja, autorizada com a senha de um presidente no Regem, guardada cifrada no Liame e só em hash no Regem.');
    expect(html).not.toContain('Um token para cada loja');
    expect(html).toContain('Sem o custo dos itens: ele não foi liberado nesta autorização (nasce desligado no Regem).');
    expect(html).toContain('O custo dos itens não foi liberado nesta autorização.');
  });

  it('o diálogo de conectar pelo clique: confirmar com a senha, o telefone como dado pessoal e a ligação na nota; sem o clique, como sempre', () => {
    const marcas = [{ id: ID, name: 'Mister Burgers', archived_at: null, purge_after: null }];
    const base = { marcas, marcaInicial: null, reserva: semElemento, aoFechar: () => {}, aoIr: () => {} };
    const clique = renderToStaticMarkup(createElement(DialogoConectarRegem, { ...base, porClique: true }));
    expect(clique).toContain('<b>Escolha as lojas</b>, decida o que é opcional e confirme com a sua senha do Regem.');
    expect(clique).toContain('<code>clientes.telefone.ler</code><span class="st st--espera">dado pessoal</span>');
    expect(clique).toContain('A sua senha fica no Regem: o Regem entrega o acesso direto ao Liame, com uma ligação para cada loja.');
    expect(clique).not.toContain('com um token para cada loja');
    const sempre = renderToStaticMarkup(createElement(DialogoConectarRegem, base));
    expect(sempre).toContain('<b>Escolha as lojas</b> e confira o que cada uma libera.');
    expect(sempre).not.toContain('clientes.telefone.ler');
    expect(sempre).toContain('Nenhuma senha ou token passa por você: o Regem entrega o acesso direto ao Liame, com um token para cada loja.');
    expect(pedidosAoRegem(true).at(-3)).toMatchObject({ cod: 'clientes.telefone.ler', opcional: true, nota: 'dado pessoal' });
    expect(pedidosAoRegem().map((p) => p.cod)).not.toContain('clientes.telefone.ler');
    // O resumo do marketing para o Mister (PC10; D-PC-40): só pelo clique, opcional, com o texto que o presidente lê no Regem.
    expect(pedidosAoRegem(true).at(-2)).toMatchObject({ cod: 'marketing.resumo.enviar', rotulo: 'Resumo do marketing para o Mister', opcional: true, nota: 'envia ao Regem' });
    expect(clique).toContain('<code>marketing.resumo.enviar</code><span class="st st--espera">envia ao Regem</span>');
    expect(pedidosAoRegem().map((p) => p.cod)).not.toContain('marketing.resumo.enviar');
    expect(sempre).not.toContain('marketing.resumo.enviar');
    // Os pedidos de plano pelo Mister (P55; D-PC-97): também só pelo clique e opcional; o Liame responde ao pedido.
    expect(pedidosAoRegem(true).at(-1)).toMatchObject({ cod: 'marketing.plano.atender', rotulo: 'Pedidos de plano pelo Mister', opcional: true, nota: 'responde ao Regem' });
    expect(clique).toContain('<code>marketing.plano.atender</code><span class="st st--espera">responde ao Regem</span>');
    expect(pedidosAoRegem().map((p) => p.cod)).not.toContain('marketing.plano.atender');
    expect(sempre).not.toContain('marketing.plano.atender');
  });

  it('revogar a autorização e ligar a loja já ligada falam da ligação, não do token', () => {
    const revogar = (c: ConnectionResponse) => renderToStaticMarkup(createElement(DialogoRevogar, { conexao: c, reserva: semElemento, aoFechar: () => {}, aoRevogar: () => {} }));
    expect(revogar(porClique())).toContain('No Regem, a ligação de cada loja é revogada na hora, dos dois lados.');
    expect(revogar(conexao({ provider: 'regem', status: 'ativa' }))).toContain('No Regem, o token de cada loja é revogado na hora, dos dois lados.');
    expect(lojaJaLigada('clique')).toBe('Já ligada ao Liame: passa para a ligação desta autorização e continua na loja em que está.');
    expect(lojaJaLigada('oauth')).toBe('Já ligada ao Liame: só troca o token e continua na loja em que está.');
    // As etiquetas do que a loja libera, no diálogo de ligar as lojas, com o porquê do custo da autorização por clique.
    const nova = porClique({ id: 'nova', status: 'aguardando_escolha', discovered: [descoberta('regem', 'loja-1', 'Loja Centro')] });
    const ligar = renderToStaticMarkup(createElement(DialogoLojasRegem, { conexao: nova, existentes: [], reserva: semElemento, aoFechar: () => {}, aoLigar: () => {} }));
    expect(ligar).toContain('Ligar as lojas do Regem');
    expect(chipsDoRegem(SEM_CUSTO, origemDoRegem(nova)).find((c) => c.cod === 'custos.ler')?.texto).toBe('Custo dos itens: não liberado');
  });
});
