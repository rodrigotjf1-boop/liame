import type { AiCredential, AiCredentialsResponse, AiKeyProvider, TeamMember, TeamResponse } from '@liame/contracts';
import { createElement, createRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { type AcoesDaChave, CartaoChaveDeIa } from '@/components/contas/cartao-chave-de-ia';
import {
  avisoDaConferencia,
  chaveLimpa,
  erroDaChave,
  erroDoTeto,
  FRASE_DA_CONFIRMACAO,
  FRASE_DO_FORMATO,
  faixasDaQueda,
  faixasDoTeto,
  microsDoTeto,
  situacaoDa,
  tetoParaEditar,
} from '@/components/contas/chave-de-ia-textos';
import { DialogoApagarChave, oQueMudaAoApagar } from '@/components/contas/dialogo-apagar-chave';
import { DialogoTetoDaChave } from '@/components/contas/dialogo-teto-da-chave';
import { GavetaChaveDeIa } from '@/components/contas/gaveta-chave-de-ia';
import { EquipeConteudo } from '@/components/equipe/equipe-conteudo';
import type { Modo } from '@/lib/modo';

// A chave de IA da empresa nas telas (A7, W15f; P52 aprovado em 07/12/2026, com as duas mudanças aceitas em 08/12: a
// confirmação conferida antes de a chave ir ao provedor e o formato da chave). As regras do que a pessoa digita, as faixas
// da chave que caiu e do teto, o cartão para o Dono e para quem só vê a situação, a gaveta "Informar a chave", apagar, o
// teto e o uso pelas duas chaves em Sua equipe. Desenhado com dados prontos, sem rede.

const AGORA = new Date('2026-12-07T13:40:00Z');
const NBSP = String.fromCharCode(160);
const uuid = (n: number) => `a0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
// O `\s` do JavaScript inclui o espaço não separável (U+00A0) do formato de moeda: no texto que passa por aqui, "US$ 4,30"
// tem espaço comum (o NBSP fica só no que se confere direto da função).
const semTags = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const nada = () => {};
const AMBOS = { temApp: true, temChave: true };

function chave(over: Partial<AiCredential> = {}): AiCredential {
  return {
    id: uuid(10),
    provider: 'anthropic',
    status: 'conferida',
    key_last4: '7Qx2',
    verified_at: '2026-12-07T13:42:00.000Z',
    failed_at: null,
    failure_code: null,
    monthly_limit_usd_micros: '50000000',
    spent_usd_micros: '4300000',
    band: 'livre',
    liame_fallback: false,
    created_at: '2026-12-03T19:20:00.000Z',
    ...over,
  };
}

function lista(over: Partial<Record<AiKeyProvider, AiCredential | null>> = {}, extra: Partial<AiCredentialsResponse> = {}): AiCredentialsResponse {
  const k = (p: AiKeyProvider) => (p in over ? (over[p] ?? null) : null);
  return {
    enabled: true,
    can_manage: true,
    month: { from: '2026-12-01', to: '2026-12-31', timezone: 'America/Sao_Paulo' },
    providers: [
      { provider: 'anthropic', available: true, credential: k('anthropic') },
      { provider: 'google', available: false, credential: k('google') },
      { provider: 'openai', available: false, credential: k('openai') },
    ],
    ...extra,
  };
}

const acoes = (over: Partial<AcoesDaChave> = {}): AcoesDaChave => ({
  ocupado: null,
  reservaPedida: false,
  aoInformar: nada,
  aoTrocar: nada,
  aoApagar: nada,
  aoTeto: nada,
  aoConferir: nada,
  aoPedirReserva: nada,
  aoMudarReserva: nada,
  ...over,
});

const cartao = (dados: AiCredentialsResponse, modo: Modo = 'lite', over: Partial<AcoesDaChave> = {}) =>
  renderToStaticMarkup(createElement(CartaoChaveDeIa, { dados, modo, agora: AGORA, acoes: acoes(over) }));

const gaveta = (modo: 'informar' | 'trocar', dados: AiCredentialsResponse, provedor: AiKeyProvider = 'anthropic', confirmar = AMBOS) =>
  renderToStaticMarkup(createElement(GavetaChaveDeIa, { modo, provedor, lista: dados, reserva: createRef<HTMLElement>(), aoSalvar: nada, aoFechar: nada, confirmar }));

describe('o que a pessoa digita', () => {
  it('a chave: as mesmas regras do contrato, sem repetir o que veio', () => {
    expect(erroDaChave('')).toBe('Cole a chave da API.');
    expect(erroDaChave('   ')).toBe('Cole a chave da API.');
    expect(erroDaChave('sk-ant-curta')).toBe('A chave parece curta demais. Copie a chave inteira no provedor.');
    expect(erroDaChave(`sk-ant-${'a'.repeat(300)}`)).toBe('A chave parece longa demais. Copie só a chave.');
    const comEspaco = 'sk-ant-api03 abcdefghijklmnopqrstu';
    const erro = erroDaChave(comEspaco);
    expect(erro).toBe('A chave tem só letras, números, hífen e sublinhado, sem espaço. Copie só a chave.');
    expect(erro).not.toContain('abcdefgh');
    expect(erroDaChave('"sk-ant-api03-abcdefghijklmnop"')).not.toBeNull();
    // As pontas da cópia (espaço e quebra de linha) saem; o meio, não.
    expect(erroDaChave('  sk-ant-api03-abcdefghij_KLMNOP-7Qx2\n')).toBeNull();
    expect(chaveLimpa('  sk-ant-api03-abcdefghij_KLMNOP-7Qx2\n')).toBe('sk-ant-api03-abcdefghij_KLMNOP-7Qx2');
    expect(erroDaChave('a'.repeat(20))).toBeNull();
    expect(erroDaChave('a'.repeat(300))).toBeNull();
  });

  it('o teto em dólar vira micros sem ponto flutuante; a vírgula é a casa decimal, o ponto é o milhar', () => {
    expect(microsDoTeto('50')).toBe(50_000_000n);
    expect(microsDoTeto('49,90')).toBe(49_900_000n);
    expect(microsDoTeto('0,1')).toBe(100_000n);
    expect(microsDoTeto('50.5')).toBe(50_500_000n);
    expect(microsDoTeto('1.000')).toBe(1_000_000_000n);
    expect(microsDoTeto('1.000,50')).toBe(1_000_500_000n);
    expect(microsDoTeto('US$ 30')).toBe(30_000_000n);
    expect(microsDoTeto('abc')).toBeNull();
    expect(microsDoTeto('1,2,3')).toBeNull();
    expect(microsDoTeto('10,999')).toBeNull();
    expect(microsDoTeto('1.00.0')).toBeNull();
    expect(microsDoTeto('-5')).toBeNull();
  });

  it('o teto: obrigatório, maior que zero e até US$ 100.000; o gravado volta como a pessoa edita', () => {
    expect(erroDoTeto('')).toBe('Escolha o teto da sua chave: ele segura o gasto pela conta da empresa.');
    expect(erroDoTeto('0')).toBe('O teto precisa ser maior que zero, em dólar.');
    expect(erroDoTeto('0,00')).toBe('O teto precisa ser maior que zero, em dólar.');
    expect(erroDoTeto('cinquenta')).toBe('Escreva o teto em dólar, só com números. Ex.: 50 ou 49,90.');
    expect(erroDoTeto('100.000')).toBeNull();
    expect(erroDoTeto('100.000,01')).toBe(`O teto vai até US$${NBSP}100.000,00 por mês.`);
    expect(tetoParaEditar('50000000')).toBe('50');
    expect(tetoParaEditar('49900000')).toBe('49,90');
  });
});

describe('a situação e as faixas', () => {
  it('o selo de cada linha', () => {
    expect(situacaoDa({ provider: 'anthropic', available: true, credential: null }).rotulo).toBe('Sem chave');
    expect(situacaoDa({ provider: 'google', available: false, credential: null }).rotulo).toBe('Em avaliação');
    expect(situacaoDa({ provider: 'anthropic', available: true, credential: chave() }).rotulo).toBe('Conferida');
    expect(situacaoDa({ provider: 'anthropic', available: true, credential: chave({ status: 'sem_credito' }) }).rotulo).toBe('Caiu: sem crédito');
    expect(situacaoDa({ provider: 'anthropic', available: true, credential: chave({ status: 'recusada' }) }).rotulo).toBe('Caiu: recusada');
  });

  it('a chave que caiu: o Dono vê o motivo e o que fazer; nada passa calado para a chave do Liame', () => {
    const sem = lista({ anthropic: chave({ status: 'sem_credito', failed_at: '2026-12-07T12:12:00.000Z', failure_code: 'billing_error' }) });
    const [f] = faixasDaQueda(sem, 'contas', AGORA);
    expect(f?.tipo).toBe('perigo');
    expect(f?.titulo).toBe('A sua chave na Anthropic caiu: a conta está sem crédito');
    expect(f?.texto).toContain('nada passou para a chave do Liame');
    expect(f?.texto).toContain('"Tentar de novo agora"');
    expect(f?.texto).not.toContain('Contas conectadas ›');
    // Em Sua equipe, a faixa diz onde resolver.
    expect(faixasDaQueda(sem, 'equipe', AGORA)[0]?.texto).toContain('em Contas conectadas › Chave de IA da empresa');
    const recusada = lista({ anthropic: chave({ status: 'recusada', failed_at: '2026-12-07T12:12:00.000Z' }) });
    expect(faixasDaQueda(recusada, 'contas', AGORA)[0]?.titulo).toBe('A sua chave na Anthropic caiu: o provedor recusou a chave');
    // Com a reserva ligada, o texto segue pela chave do Liame, e a faixa diz isso.
    const comReserva = lista({ anthropic: chave({ status: 'sem_credito', liame_fallback: true }) });
    expect(faixasDaQueda(comReserva, 'equipe', AGORA)[0]).toMatchObject({ tipo: 'atencao', titulo: 'A sua chave na Anthropic caiu, e o texto está indo pela chave do Liame' });
  });

  it('quem não cuida da chave sabe só que a IA espera e quem resolve, sem o motivo', () => {
    const gestor = lista({ anthropic: chave({ status: 'sem_credito', key_last4: null }) }, { can_manage: false });
    const [f] = faixasDaQueda(gestor, 'equipe', AGORA);
    expect(f?.titulo).toBe('A IA está esperando: a chave de IA da empresa caiu');
    expect(f?.texto).toContain('Quem cuida da chave é o Dono da empresa');
    expect(`${f?.titulo} ${f?.texto}`).not.toContain('crédito');
    // Desligada para a empresa, ou sem queda: nenhuma faixa.
    expect(faixasDaQueda({ ...gestor, enabled: false }, 'equipe', AGORA)).toEqual([]);
    expect(faixasDaQueda(lista({ anthropic: chave() }), 'equipe', AGORA)).toEqual([]);
  });

  it('o teto da chave: 70% avisa, 80% vai ao econômico, 100% para; só o Dono vê', () => {
    expect(faixasDoTeto(lista({ anthropic: chave() }))).toEqual([]);
    const setenta = faixasDoTeto(lista({ anthropic: chave({ band: 'alerta', spent_usd_micros: '36100000' }) }));
    expect(setenta[0]).toMatchObject({ tipo: 'atencao', titulo: 'O uso pela sua chave na Anthropic passou de 70% do teto que você definiu' });
    expect(setenta[0]?.texto).toBe(`US$${NBSP}36,10 de US$${NBSP}50,00 em dezembro, estimado. Com 80%, a IA passa ao modelo econômico; com 100%, o que vai pela sua chave para até o mês virar.`);
    expect(faixasDoTeto(lista({ anthropic: chave({ band: 'economico', spent_usd_micros: '41000000' }) }))[0]?.titulo).toContain('passou de 80%');
    const teto = faixasDoTeto(lista({ anthropic: chave({ band: 'bloqueado', spent_usd_micros: '50000000' }) }));
    expect(teto[0]).toMatchObject({ tipo: 'perigo', titulo: 'A sua chave na Anthropic chegou ao teto que você definiu' });
    expect(teto[0]?.texto).toContain('Nada passou para a chave do Liame');
    expect(faixasDoTeto(lista({ anthropic: chave({ band: 'bloqueado' }) }, { can_manage: false }))).toEqual([]);
  });

  it('depois de conferir de novo: o que voltou da API, em palavras de gente', () => {
    expect(avisoDaConferencia('anthropic', lista({ anthropic: chave() }))).toEqual({ tipo: 'ok', texto: 'Conferida de novo agora. A chave voltou a valer; conferir não gera conteúdo.' });
    expect(avisoDaConferencia('anthropic', lista({ anthropic: chave({ status: 'sem_credito' }) })).texto).toContain('A Anthropic disse que a conta da empresa está sem crédito');
    expect(avisoDaConferencia('anthropic', lista({ anthropic: chave({ status: 'recusada' }) })).texto).toContain('A Anthropic recusou a chave');
    expect(avisoDaConferencia('anthropic', lista()).tipo).toBe('erro');
  });
});

describe('o cartão em Contas conectadas', () => {
  it('sem chave: o Dono informa a da Anthropic; o Google e a OpenAI em avaliação, com o botão desligado', () => {
    const html = cartao(lista());
    const t = semTags(html);
    expect(t).toContain('Chave de IA da empresa');
    expect(t).toContain('Só o Dono');
    expect(t).toContain('Sem a chave da empresa, o texto da IA vai pela chave do Liame, dentro da franquia do plano.');
    expect(t).toContain('Em avaliação');
    expect(t).toContain('Libera depois da avaliação');
    expect((html.match(/aria-haspopup="dialog"/g) ?? []).length).toBe(1);
    expect(html).toContain('disabled=""');
  });

  it('conferida, para o Dono: os 4 últimos, o teto, a reserva desligada e as ações; os detalhes do Pro', () => {
    const lite = semTags(cartao(lista({ anthropic: chave() })));
    expect(lite).toContain('termina em 7Qx2');
    expect(lite).toContain('US$ 50,00 por mês');
    expect(lite).toContain('A IA espera e você recebe um aviso; nada passa para a chave do Liame.');
    expect(lite).toContain('Conferir de novo');
    expect(lite).toContain('Trocar');
    expect(lite).toContain('Apagar');
    expect(lite).toContain('Ver detalhes');
    expect(lite).toContain('Com a sua chave, o Liame usa os mesmos modelos que avaliou.');
    const pro = cartao(lista({ anthropic: chave() }), 'pro');
    expect(semTags(pro)).not.toContain('Ver detalhes');
    expect(pro).toContain('<code>ia_chave.conferir</code>');
    // A reserva pedida: a confirmação na linha antes de ligar.
    const pedida = semTags(cartao(lista({ anthropic: chave() }), 'lite', { reservaPedida: true }));
    expect(pedida).toContain('Ligar a reserva');
    expect(pedida).toContain('Deixar desligada');
    expect(semTags(cartao(lista({ anthropic: chave({ liame_fallback: true }) })))).toContain('Desligar');
  });

  it('sem crédito: "Tentar de novo agora" e a explicação de que conferir não prova o crédito; recusada: "Conferir de novo"', () => {
    const sem = semTags(cartao(lista({ anthropic: chave({ status: 'sem_credito', failed_at: '2026-12-07T12:12:00.000Z', failure_code: 'billing_error' }) })));
    expect(sem).toContain('Caiu: sem crédito');
    expect(sem).toContain('Tentar de novo agora');
    expect(sem).toContain('Conferir a chave não prova o crédito');
    expect(sem).toContain('a conta da empresa está sem crédito');
    const rec = semTags(cartao(lista({ anthropic: chave({ status: 'recusada', failed_at: '2026-12-07T12:12:00.000Z', failure_code: 'http_401' }) })));
    expect(rec).toContain('Caiu: recusada');
    expect(rec).toContain('Conferir de novo');
    expect(rec).not.toContain('Tentar de novo agora');
    // Conferindo: o botão espera e todos os outros também.
    const conferindo = cartao(lista({ anthropic: chave() }), 'lite', { ocupado: 'conferir-anthropic' });
    expect(semTags(conferindo)).toContain('Conferindo…');
    expect(conferindo).toContain('aria-busy="true"');
  });

  it('quem não é Dono vê só a situação: sem os 4 últimos, sem o teto e sem as ações', () => {
    const html = cartao(lista({ anthropic: chave({ key_last4: null }) }, { can_manage: false }));
    const t = semTags(html);
    expect(t).toContain('Só a situação');
    expect(t).toContain('Quem cuida da chave de IA é o Dono da empresa.');
    expect(t).toContain('A chave e os 4 últimos caracteres não aparecem para você.');
    expect(t).not.toContain('termina em');
    expect(t).not.toContain('Teto da chave');
    expect(t).not.toContain('Trocar');
    expect(t).not.toContain('Apagar');
    expect(t).not.toContain('Informar a chave');
    expect(t).not.toContain('Ver detalhes');
  });
});

describe('a gaveta "Informar a chave"', () => {
  it('a chave num campo de senha que o navegador não guarda, sem valor no HTML; o teto obrigatório; a reserva desligada', () => {
    const html = gaveta('informar', lista());
    const campo = html.match(/<input[^>]*type="password"[^>]*>/)?.[0] ?? '';
    // O React 19 escreve o nome da propriedade no HTML (`autoComplete`, `spellCheck`), como nos outros testes da tela.
    expect(campo).toContain('autoComplete="new-password"');
    expect(campo).toContain('spellCheck="false"');
    expect(campo).not.toContain('value=');
    const t = semTags(html);
    expect(t).toContain('Informar a chave de IA');
    expect(t).toContain('Onde pegar a chave');
    expect(t).toContain('Teto da sua chave por mês, em dólar');
    expect(t).toContain(FRASE_DO_FORMATO);
    expect(t).toContain('Se a minha chave cair, usar a do Liame');
    const reserva = html.match(/<input type="checkbox"[^>]*>/)?.[0] ?? '';
    expect(reserva).not.toContain('checked');
    // O Google e a OpenAI aparecem, mas não recebem a chave (em avaliação).
    expect(t).toContain('em avaliação: libera depois da avaliação dos modelos');
    expect((html.match(/type="radio"[^>]*disabled=""/g) ?? []).length).toBe(2);
    // Como no P52: a opção que não dá leva só o rádio desligado, sem o `opcao--nao` de Pessoas, que esmaecia o porquê
    // abaixo do AA (ERR-298).
    expect(html).not.toContain('opcao--nao');
    // Sem o aceite do Google na Anthropic.
    expect(t).not.toContain('faturamento ativo no Google');
  });

  it('o que muda diz o mesmo que a Política 7.21 e os Termos 6.6: a conta da empresa, o contrato dela, a fatura e a franquia', () => {
    const t = semTags(gaveta('informar', lista()));
    expect(t).toContain('o texto da IA (escrever, conversar, analisar e enxergar as fotos) passa a ir pela conta da empresa na Anthropic');
    expect(t).toContain('pelas regras do contrato da empresa com esse fornecedor');
    expect(t).toContain('o Liame continua tirando antes o dado pessoal que o modelo não precisa');
    expect(t).toContain('A fatura é da Anthropic, e esse uso não conta na franquia do plano.');
    expect(t).toContain('nada passa para a chave do Liame sem a sua escolha');
    expect(t).toContain('Fica no cofre do Liame. Depois de guardada, ninguém a vê de novo, nem você: só os 4 últimos caracteres.');
  });

  it('a confirmação vem antes do provedor e o código vale uma vez (mudança aceita no P52)', () => {
    const t = semTags(gaveta('informar', lista()));
    expect(t).toContain(FRASE_DA_CONFIRMACAO);
    expect(t).toContain('só depois manda a chave ao provedor');
    expect(t).toContain('digite o próximo código do app');
    expect(t).toContain('Conferir e guardar com a chave de acesso');
    expect(t).toContain('Ou o código do app');
    expect(t).toContain('Conferir com o código');
    // Só o app: o código, sem a chave de acesso; nenhum dos dois: o caminho para Segurança da conta.
    const soApp = semTags(gaveta('informar', lista(), 'anthropic', { temApp: true, temChave: false }));
    expect(soApp).toContain('Código do app autenticador');
    expect(soApp).not.toContain('Conferir e guardar com a chave de acesso');
    expect(semTags(gaveta('informar', lista(), 'anthropic', { temApp: false, temChave: false }))).toContain('ative o app autenticador ou crie uma chave de acesso');
  });

  it('o Google pede o aceite do nível pago (D-A7-122), também ao trocar', () => {
    const liberado = lista({}, {});
    liberado.providers[1] = { provider: 'google', available: true, credential: null };
    const t = semTags(gaveta('informar', liberado, 'google'));
    expect(t).toContain('A chave é de um projeto com faturamento ativo no Google (o nível pago).');
    expect(t).not.toContain('Se a minha chave cair, usar a do Liame');
    liberado.providers[1] = { provider: 'google', available: true, credential: chave({ provider: 'google', key_last4: 'pQ7c' }) };
    expect(semTags(gaveta('trocar', liberado, 'google'))).toContain('faturamento ativo no Google');
  });

  it('trocar: sem o provedor, o teto e a reserva (ficam como estão); a de agora segue se a nova falhar', () => {
    const t = semTags(gaveta('trocar', lista({ anthropic: chave() })));
    expect(t).toContain('Trocar a chave da Anthropic');
    expect(t).toContain('A chave nova');
    expect(t).toContain('Só depois a que termina em 7Qx2 sai do cofre do Liame; se a nova falhar, a de agora continua. O teto e a reserva ficam como estão.');
    expect(t).not.toContain('Teto da sua chave por mês');
    expect(t).not.toContain('Provedor');
  });
});

describe('apagar e o teto', () => {
  it('apagar diz o que para, o que volta e que a chave continua viva no provedor; "Manter a chave" desiste', () => {
    const dados = lista({ anthropic: chave({ liame_fallback: true }) });
    const t = semTags(
      renderToStaticMarkup(
        createElement(DialogoApagarChave, { provedor: 'anthropic', lista: dados, reserva: createRef<HTMLElement>(), aoApagar: nada, aoFechar: nada, confirmar: AMBOS }),
      ),
    );
    expect(t).toContain('Apagar a chave da Anthropic?');
    expect(t).toContain('A chave que termina em 7Qx2 sai do cofre do Liame na hora.');
    expect(t).toContain('O texto da IA volta a ir pela chave do Liame, dentro da franquia do plano.');
    expect(t).toContain('A reserva do Liame deixa de valer');
    expect(t).toContain('Ela continua viva na Anthropic. Depois, apague lá também.');
    expect(t).toContain('Manter a chave');
    expect(t).toContain('Apagar com a chave');
    expect(oQueMudaAoApagar('google', lista({ google: chave({ provider: 'google' }) }))).toEqual([
      'Criar vídeo do zero para.',
      'A imagem do zero deixa de ir pela conta no Google.',
      'Sem outra chave de imagem, a imagem sem produto volta ao DMS Graph, na franquia.',
    ]);
  });

  it('o teto abre com o gravado e diz o gasto do mês, estimado', () => {
    const t = renderToStaticMarkup(
      createElement(DialogoTetoDaChave, { provedor: 'anthropic', lista: lista({ anthropic: chave() }), reserva: createRef<HTMLElement>(), aoSalvar: nada, aoFechar: nada }),
    );
    expect(t).toContain('value="50"');
    expect(semTags(t)).toContain('Em dezembro, até agora: US$ 4,30 pela sua chave (estimado).');
    expect(semTags(t)).toContain('Salvar o teto');
  });
});

describe('o uso pelas duas chaves em Sua equipe', () => {
  const membro = (key: string): TeamMember => ({
    key,
    kind: ['relatorios', 'compliance', 'trafego'].includes(key) ? 'regra' : 'ia',
    status: key === 'trafego' ? 'sombra' : 'ativo',
    working_now: false,
    can_pause: key !== 'compliance',
    paused: null,
    cost: { usd_micros: '0', calls: 0 },
    stats: [],
  });
  const equipe = (): TeamResponse => ({
    brand_id: uuid(1),
    month: { from: '2026-12-01', to: '2026-12-31', timezone: 'America/Sao_Paulo' },
    ai: { enabled: true, spent_usd_micros: '1850000', ceiling_usd_micros: '10000000', band: 'livre' },
    usd_brl: null,
    stop: null,
    members: ['lia', 'analista', 'relatorios', 'compliance', 'estrategista', 'pesquisador', 'trafego'].map(membro),
    can_manage: true,
    can_stop: true,
    generated_at: AGORA.toISOString(),
  });
  const tela = (chaves: AiCredentialsResponse | null) =>
    renderToStaticMarkup(
      createElement(EquipeConteudo, {
        t: equipe(),
        autonomia: null,
        sombra: null,
        historicos: {},
        escolhido: 'lia',
        mostraDetalhe: false,
        modo: 'lite',
        agora: AGORA,
        nomeDaMarca: 'Mister Burgers',
        topo: { ocupado: null, parando: false, aoPedirParada: nada, aoParar: nada, aoRetomar: nada },
        membro: { ocupado: null, desligando: null, aoPedirDesligar: nada, aoDesligar: nada, aoLigar: nada, aoIrParaPro: nada, aoRecarregarHistorico: nada },
        prontidao: { ocupado: null, recusando: null, aoAprovar: nada, aoPedirRecusa: nada, aoRecusar: nada, aoVoltarParaSombra: nada, linha: null, voltando: null, aoEscolherLinha: nada, aoPedirVolta: nada },
        quem: { souDono: true, podePedir: true },
        chaves,
        aoEscolher: nada,
        aoVoltar: nada,
      }),
    );

  it('sem a função (ou sem acesso), a tela fica como antes', () => {
    expect(semTags(tela(null))).not.toContain('Uso de IA em dezembro');
    expect(semTags(tela({ ...lista(), enabled: false, providers: [] }))).not.toContain('Uso de IA em dezembro');
  });

  it('os dois medidores: a franquia pela chave do Liame e a sua chave contra o teto dela, estimado', () => {
    const t = semTags(tela(lista({ anthropic: chave() })));
    expect(t).toContain('Uso de IA em dezembro');
    expect(t).toContain('Pela chave do Liame · a franquia do plano');
    expect(t).toContain('US$ 1,85 de US$ 10,00');
    expect(t).toContain('O que vai pela sua chave não conta aqui.');
    expect(t).toContain('Pela sua chave na Anthropic · termina em 7Qx2');
    expect(t).toContain('US$ 4,30 de US$ 50,00, estimado');
    expect(t).toContain('a fatura é da Anthropic');
    expect(t).toContain('Mudar o teto em Contas conectadas');
    // Sem chave própria: quem informa é o Dono.
    expect(semTags(tela(lista()))).toContain('A empresa não tem chave própria. Quem informa é o Dono, em Contas conectadas.');
  });

  it('a chave que caiu e o teto entram nas faixas do topo, com o caminho para resolver (só o Dono tem o botão)', () => {
    const dono = semTags(tela(lista({ anthropic: chave({ status: 'sem_credito', failed_at: '2026-12-07T12:12:00.000Z' }) })));
    expect(dono).toContain('A sua chave na Anthropic caiu: a conta está sem crédito');
    expect(dono).toContain('Resolver em Contas conectadas');
    const gestor = semTags(tela(lista({ anthropic: chave({ status: 'sem_credito', key_last4: null }) }, { can_manage: false })));
    expect(gestor).toContain('A IA está esperando: a chave de IA da empresa caiu');
    expect(gestor).not.toContain('Resolver em Contas conectadas');
    expect(gestor).not.toContain('termina em');
    const noTeto = semTags(tela(lista({ anthropic: chave({ band: 'bloqueado', spent_usd_micros: '50000000' }) })));
    expect(noTeto).toContain('A sua chave na Anthropic chegou ao teto que você definiu');
  });
});
