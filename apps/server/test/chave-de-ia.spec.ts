import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { AI_KEY_PROVIDERS, type AiKeyProvider, SaveAiCredentialRequest } from '@liame/contracts';
import { describe, expect, it } from 'vitest';
import { classificarFalha, conferirNoProvedor, finalDaChave, PROVEDORES_LIBERADOS, type TipoDaFalha } from '../src/ai/chave-da-empresa.js';
import { emailDaChave, type EntradaDoEmail } from '../src/ai/chave-email.js';

// A chave de IA da empresa (A7, W15; D-A7-110 a D-A7-124), sem banco: cada código de falha de cada provedor, simulado
// pelo corpo da documentação (base §10.3), a conferência mais barata com um `fetch` falso (nenhuma chamada de verdade),
// os e-mails ao Dono sem a chave e a lista fechada de quem soma o custo de IA (a franquia conta só a chave do Liame).

const CHAVE = 'sk-ant-api03-Segredo0Do0Teste0Que0Nunca0Sai0Daqui0Wq9Z';

type Caso = [AiKeyProvider, number | null, unknown, TipoDaFalha, string];
const json = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v));
const anthropic = (type: string, message = 'mensagem do provedor', details?: Record<string, unknown>) => ({ type: 'error', error: { type, message, ...(details ? { details } : {}) } });
const google = (code: number, status: string, message = 'mensagem do provedor', reason?: string) => ({
  error: { code, message, status, ...(reason ? { details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason, domain: 'googleapis.com' }] } : {}) },
});
const openai = (code: string | null, type: string, message = 'mensagem do provedor') => ({ error: { message, type, param: null, code } });

// Cada linha: o provedor, o status (nulo = a rede caiu), o corpo, a classificação e o código que fica gravado.
const CASOS: Caso[] = [
  // Anthropic (docs.claude.com, "Errors"; o 402 de cobrança e o limite de gasto da conta).
  ['anthropic', 401, anthropic('authentication_error', `invalid x-api-key ${CHAVE}`), 'recusada', 'authentication_error'],
  ['anthropic', 403, anthropic('permission_error'), 'recusada', 'permission_error'],
  ['anthropic', 402, anthropic('billing_error'), 'sem_credito', 'billing_error'],
  ['anthropic', 429, anthropic('rate_limit_error', 'limit', { error_code: 'enforced_spend_limit_reached' }), 'sem_credito', 'enforced_spend_limit_reached'],
  ['anthropic', 429, anthropic('rate_limit_error'), 'taxa', 'rate_limit_error'],
  ['anthropic', 400, anthropic('invalid_request_error', 'Your credit balance is too low to access the Anthropic API.'), 'sem_credito', 'limite_de_gasto'],
  ['anthropic', 400, anthropic('invalid_request_error', 'You have reached your specified API usage limits.'), 'sem_credito', 'limite_de_gasto'],
  ['anthropic', 400, anthropic('invalid_request_error', 'max_tokens: field required'), 'pedido', 'invalid_request_error'],
  ['anthropic', 404, anthropic('not_found_error'), 'pedido', 'not_found_error'],
  ['anthropic', 413, anthropic('request_too_large'), 'pedido', 'http_413'],
  ['anthropic', 500, anthropic('api_error'), 'fora_do_ar', 'api_error'],
  ['anthropic', 504, anthropic('timeout_error'), 'fora_do_ar', 'timeout_error'],
  ['anthropic', 529, anthropic('overloaded_error'), 'fora_do_ar', 'overloaded_error'],
  ['anthropic', 401, '<html>não é JSON</html>', 'recusada', 'http_401'],
  ['anthropic', 401, anthropic(`codigo_desconhecido_${CHAVE}`), 'recusada', 'http_401'],
  ['anthropic', null, null, 'fora_do_ar', 'rede'],
  // Google (ai.google.dev, "Troubleshooting"; o 400 da chave inválida e o do faturamento, a chave vazada).
  ['google', 400, google(400, 'INVALID_ARGUMENT', 'API key not valid. Please pass a valid API key.', 'API_KEY_INVALID'), 'recusada', 'api_key_invalid'],
  ['google', 400, google(400, 'FAILED_PRECONDITION', 'User location is not supported for the API use without a billing account linked.'), 'sem_credito', 'failed_precondition'],
  ['google', 400, google(400, 'INVALID_ARGUMENT', 'Request contains an invalid argument.'), 'pedido', 'invalid_argument'],
  ['google', 401, google(401, 'UNAUTHENTICATED'), 'recusada', 'unauthenticated'],
  ['google', 402, google(402, 'PAYMENT_REQUIRED'), 'sem_credito', 'payment_required'],
  ['google', 403, google(403, 'PERMISSION_DENIED', 'Your API key was reported as leaked. Please use another API key.'), 'recusada', 'chave_vazada'],
  ['google', 403, google(403, 'PERMISSION_DENIED', 'The caller does not have permission'), 'recusada', 'permission_denied'],
  ['google', 429, google(429, 'RESOURCE_EXHAUSTED'), 'taxa', 'resource_exhausted'],
  ['google', 500, google(500, 'INTERNAL'), 'fora_do_ar', 'http_500'],
  ['google', 503, google(503, 'UNAVAILABLE'), 'fora_do_ar', 'unavailable'],
  ['google', null, null, 'fora_do_ar', 'rede'],
  // OpenAI (platform.openai.com, "Error codes"; o 429 da cota e dos limites de gasto, o outro 429 é de taxa).
  ['openai', 401, openai('invalid_api_key', 'invalid_request_error', `Incorrect API key provided: ${CHAVE.slice(0, 8)}****${finalDaChave(CHAVE)}`), 'recusada', 'invalid_api_key'],
  ['openai', 403, openai('unsupported_country_region_territory', 'request_forbidden'), 'recusada', 'unsupported_country_region_territory'],
  ['openai', 429, openai('insufficient_quota', 'insufficient_quota', 'You exceeded your current quota'), 'sem_credito', 'insufficient_quota'],
  ['openai', 429, openai(null, 'insufficient_quota'), 'sem_credito', 'insufficient_quota'],
  ['openai', 429, openai('credit_balance_exhausted', 'insufficient_quota'), 'sem_credito', 'credit_balance_exhausted'],
  ['openai', 429, openai('project_spend_limit_exceeded', 'insufficient_quota'), 'sem_credito', 'project_spend_limit_exceeded'],
  ['openai', 429, openai('organization_spend_limit_exceeded', 'insufficient_quota'), 'sem_credito', 'organization_spend_limit_exceeded'],
  ['openai', 429, openai('rate_limit_exceeded', 'requests'), 'taxa', 'rate_limit_exceeded'],
  ['openai', 400, openai('invalid_value', 'invalid_request_error'), 'pedido', 'http_400'],
  ['openai', 500, openai(null, 'server_error'), 'fora_do_ar', 'http_500'],
  ['openai', 503, openai('slow_down', 'server_error'), 'fora_do_ar', 'slow_down'],
  ['openai', null, null, 'fora_do_ar', 'rede'],
];

describe('a chave de IA da empresa: as falhas de cada provedor (D-A7-114; base §10.3)', () => {
  it('cada código de cada provedor vira recusada, sem crédito, taxa, fora do ar ou erro do pedido', () => {
    const errados = CASOS.map(([p, status, corpo, tipo, codigo]) => ({ p, status, esperado: { tipo, codigo }, veio: classificarFalha(p, status, corpo === null ? null : json(corpo)) })).filter(
      (c) => c.veio.tipo !== c.esperado.tipo || c.veio.codigo !== c.esperado.codigo,
    );
    expect(errados).toEqual([]);
    // Os três provedores têm caso de cada tipo que derruba a chave e de fora do ar.
    for (const p of AI_KEY_PROVIDERS) {
      const tipos = new Set(CASOS.filter((c) => c[0] === p).map((c) => c[3]));
      expect([p, ...['recusada', 'sem_credito', 'taxa', 'fora_do_ar', 'pedido'].filter((t) => !tipos.has(t as TipoDaFalha))]).toEqual([p]);
    }
  });

  it('o código gravado nunca traz a mensagem do provedor (que pode repetir a chave): só um identificador que cabe na regra do banco', () => {
    for (const [p, status, corpo] of CASOS) {
      const { codigo } = classificarFalha(p, status, corpo === null ? null : json(corpo));
      // A mesma regra de `ai_credential.last_failure_code` (migration 0197).
      expect(codigo).toMatch(/^[a-z0-9_.]{2,60}$/);
      expect(codigo).not.toContain(finalDaChave(CHAVE).toLowerCase());
    }
  });
});

type Pedido = { url: string; method: string; headers: Record<string, string>; body: string | null; redirect: string | undefined; comPrazo: boolean };

/** O provedor de mentira: anota cada pedido e responde o que o teste mandar (nada sai da máquina). */
function provedor(responder: (p: Pedido) => Response | Promise<Response> = () => new Response('{"data":[]}', { status: 200 })) {
  const pedidos: Pedido[] = [];
  const buscar: typeof fetch = async (entrada, init) => {
    const h = new Headers(init?.headers);
    const p: Pedido = {
      url: String(entrada),
      method: init?.method ?? 'GET',
      headers: Object.fromEntries(h.entries()),
      body: typeof init?.body === 'string' ? init.body : null,
      redirect: init?.redirect,
      comPrazo: init?.signal instanceof AbortSignal,
    };
    pedidos.push(p);
    return responder(p);
  };
  return { pedidos, buscar };
}

describe('a chave de IA da empresa: a conferência mais barata (D-A7-118)', () => {
  it('na Anthropic, conta os tokens em cada modelo das rotas (grátis), com a chave só no cabeçalho, sem seguir redirecionamento', async () => {
    const { pedidos, buscar } = provedor(() => new Response('{"input_tokens":8}', { status: 200 }));
    expect(await conferirNoProvedor(buscar, 'anthropic', CHAVE, ['claude-a', 'claude-b'])).toEqual({ ok: true });
    expect(pedidos.map((p) => [p.method, p.url, JSON.parse(p.body ?? '{}').model])).toEqual([
      ['POST', 'https://api.anthropic.com/v1/messages/count_tokens', 'claude-a'],
      ['POST', 'https://api.anthropic.com/v1/messages/count_tokens', 'claude-b'],
    ]);
    for (const p of pedidos) {
      expect(p.headers['x-api-key']).toBe(CHAVE);
      expect(p.headers['anthropic-version']).toBe('2023-06-01');
      expect([p.redirect, p.comPrazo, p.url.includes(CHAVE), p.body?.includes(CHAVE)]).toEqual(['error', true, false, false]);
    }
  });

  it('na Anthropic sem rota do provedor, lista um modelo; o modelo fora do alcance da conta é recusa da chave e para ali', async () => {
    const sem = provedor();
    expect(await conferirNoProvedor(sem.buscar, 'anthropic', CHAVE, [])).toEqual({ ok: true });
    expect(sem.pedidos.map((p) => [p.method, p.url])).toEqual([['GET', 'https://api.anthropic.com/v1/models?limit=1']]);

    const fora = provedor((p) => (JSON.parse(p.body ?? '{}').model === 'claude-a' ? new Response(json(anthropic('not_found_error')), { status: 404 }) : new Response('{}', { status: 200 })));
    expect(await conferirNoProvedor(fora.buscar, 'anthropic', CHAVE, ['claude-a', 'claude-b'])).toEqual({ ok: false, tipo: 'recusada', codigo: 'not_found_error' });
    expect(fora.pedidos).toHaveLength(1);
  });

  it('no Google e na OpenAI, lista os modelos; a chave vai no cabeçalho, nunca no endereço', async () => {
    const g = provedor();
    expect(await conferirNoProvedor(g.buscar, 'google', CHAVE, ['ignorado'])).toEqual({ ok: true });
    expect(g.pedidos.map((p) => [p.method, p.url, p.headers['x-goog-api-key'], p.redirect])).toEqual([
      ['GET', 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', CHAVE, 'error'],
    ]);
    const o = provedor();
    expect(await conferirNoProvedor(o.buscar, 'openai', CHAVE, [])).toEqual({ ok: true });
    expect(o.pedidos.map((p) => [p.method, p.url, p.headers.authorization, p.redirect])).toEqual([['GET', 'https://api.openai.com/v1/models', `Bearer ${CHAVE}`, 'error']]);
    expect([...g.pedidos, ...o.pedidos].some((p) => p.url.includes(CHAVE))).toBe(false);
  });

  it('a falha volta classificada, e a rede que cai é fora do ar', async () => {
    const recusada = provedor(() => new Response(json(openai('invalid_api_key', 'invalid_request_error', `Incorrect API key provided: ${CHAVE}`)), { status: 401 }));
    expect(await conferirNoProvedor(recusada.buscar, 'openai', CHAVE, [])).toEqual({ ok: false, tipo: 'recusada', codigo: 'invalid_api_key' });
    const semCredito = provedor(() => new Response(json(anthropic('billing_error')), { status: 402 }));
    expect(await conferirNoProvedor(semCredito.buscar, 'anthropic', CHAVE, ['claude-a'])).toEqual({ ok: false, tipo: 'sem_credito', codigo: 'billing_error' });
    const caiu = provedor(() => {
      throw new TypeError('fetch failed');
    });
    expect(await conferirNoProvedor(caiu.buscar, 'google', CHAVE, [])).toEqual({ ok: false, tipo: 'fora_do_ar', codigo: 'rede' });
    const ocupado = provedor(() => new Response(json(anthropic('overloaded_error')), { status: 529 }));
    expect(await conferirNoProvedor(ocupado.buscar, 'anthropic', CHAVE, ['claude-a'])).toEqual({ ok: false, tipo: 'fora_do_ar', codigo: 'overloaded_error' });
  });
});

describe('a chave de IA da empresa: o contrato e os e-mails (D-A7-117, D-A7-120)', () => {
  it('só a Anthropic grava a chave; o Google e a OpenAI ficam em avaliação até os evals da W15d', () => {
    expect([...AI_KEY_PROVIDERS]).toEqual(['anthropic', 'google', 'openai']);
    expect([...PROVEDORES_LIBERADOS]).toEqual(['anthropic']);
    expect(finalDaChave(CHAVE)).toBe('Wq9Z');
  });

  it('a chave colada com sobra da cópia é recusada, e a recusa não repete o que veio', () => {
    const base = { provider: 'anthropic', monthly_limit_usd_micros: '50000000', code: '123456' };
    expect(SaveAiCredentialRequest.safeParse({ ...base, api_key: CHAVE }).success).toBe(true);
    for (const colada of [` ${CHAVE}`, `${CHAVE}\n`, `"${CHAVE}"`, `${CHAVE.slice(0, 20)} ${CHAVE.slice(20)}`, 'sk-curta']) {
      const r = SaveAiCredentialRequest.safeParse({ ...base, api_key: colada });
      expect(r.success).toBe(false);
      expect(JSON.stringify(r.error?.issues)).not.toContain(CHAVE.slice(12, 30));
    }
    // O teto: maior que zero e até US$ 100 mil por mês.
    expect(SaveAiCredentialRequest.safeParse({ ...base, api_key: CHAVE, monthly_limit_usd_micros: '0' }).success).toBe(false);
    expect(SaveAiCredentialRequest.safeParse({ ...base, api_key: CHAVE, monthly_limit_usd_micros: '100000000001' }).success).toBe(false);
    expect(SaveAiCredentialRequest.safeParse({ ...base, api_key: CHAVE, monthly_limit_usd_micros: '100000000000' }).success).toBe(true);
  });

  it('cada e-mail diz o que aconteceu e o que fazer, sem a chave e sem os 4 últimos caracteres', () => {
    const tipos: EntradaDoEmail['tipo'][] = ['informada', 'trocada', 'apagada', 'caiu', 'voltou', 'teto_70', 'teto_100'];
    const base: Omit<EntradaDoEmail, 'tipo'> = {
      provider: 'anthropic',
      nome: 'Juliana',
      empresa: 'Mister Burgers',
      quando: '07/12 às 09:12',
      motivo: null,
      reserva: false,
      teto: 'US$ 50,00',
      link: 'https://app.liame.test/contas#chave-de-ia',
    };
    const emails = [
      ...tipos.map((tipo) => emailDaChave({ ...base, tipo })),
      emailDaChave({ ...base, tipo: 'caiu', motivo: 'sem_credito', reserva: true }),
      emailDaChave({ ...base, tipo: 'caiu', motivo: 'recusada', reserva: false }),
    ];
    for (const e of emails) {
      const tudo = `${e.subject}\n${e.text}`;
      expect(tudo).not.toContain(CHAVE);
      expect(tudo).not.toContain(finalDaChave(CHAVE));
      expect(e.text).toContain('A chave não vai neste e-mail, nem os 4 últimos caracteres.');
      expect(e.text).toContain('Se não foi você, apague a chave no Liame e na Anthropic');
      expect(e.text).toContain(base.link);
    }
    expect(emails[7]!.text).toContain('ele segue pela chave do Liame');
    expect(emails[8]!.text).toContain('nada passou para a chave do Liame');
    expect(emails[3]!.subject).toBe('A chave de IA da Mister Burgers na Anthropic caiu');
  });
});

// A franquia do plano conta só o que foi pela chave do Liame (D-A7-115); o teto próprio, só o que foi pela chave da
// empresa. Toda soma do custo de IA diz por qual chave conta, ou entra aqui com o motivo de contar as duas.
const RAIZ_DO_SERVIDOR = resolve(process.cwd());
const QUEM_LE_O_USO: Record<string, { pelaChave: number; asDuas: number; motivo: string }> = {
  'src/ai/chave.service.ts': { pelaChave: 1, asDuas: 0, motivo: 'o gasto do mês pela chave da empresa, na tela da chave' },
  'src/ai/chave-da-empresa.ts': { pelaChave: 1, asDuas: 0, motivo: 'o teto próprio (só a da empresa), o mesmo no gateway e na conferência do Criativo (W15c)' },
  'src/ai/gateway.ts': { pelaChave: 2, asDuas: 0, motivo: 'a franquia (dia e mês, só a do Liame); o teto próprio vem de chave-da-empresa.ts' },
  'src/ai/midia-criada/gerador.ts': { pelaChave: 0, asDuas: 0, motivo: 'grava o uso da mídia criada (sem soma; o teto próprio vem de chave-da-empresa.ts) (W15d)' },
  'src/ai/uso.ts': { pelaChave: 2, asDuas: 0, motivo: 'a franquia do dia e do mês, para o limite de cada recurso' },
  'src/equipe/equipe.service.ts': { pelaChave: 2, asDuas: 1, motivo: 'o medidor da franquia em Sua equipe (só a do Liame); o custo de cada funcionário conta as duas' },
  'src/criativo/custo.service.ts': { pelaChave: 0, asDuas: 1, motivo: 'o limite do dia das peças por marca protege a conta, seja qual for a chave' },
  'src/equipe/modelos.service.ts': { pelaChave: 0, asDuas: 1, motivo: 'o custo por tarefa e modelo: o que cada funcionário custou, pelas duas chaves' },
  'src/conteudo/estilo.service.ts': { pelaChave: 0, asDuas: 1, motivo: 'a média do custo de uma leitura do estilo, para a estimativa' },
  'src/criativo/consultas.ts': { pelaChave: 0, asDuas: 0, motivo: 'o custo da chamada que escreveu a peça (uma linha)' },
  'src/ai/retorno.service.ts': { pelaChave: 0, asDuas: 0, motivo: 'confere a linha da resposta avaliada (sem custo)' },
  'src/equipe/atividade.ts': { pelaChave: 0, asDuas: 0, motivo: 'a atividade de cada funcionário (sem custo)' },
  'src/worker/reconferencia-da-chave-de-ia.service.ts': { pelaChave: 0, asDuas: 0, motivo: 'a chave sem uso há 30 dias (só a da empresa)' },
};

function arquivosDoServidor(pasta: string): string[] {
  return readdirSync(join(RAIZ_DO_SERVIDOR, pasta), { recursive: true, encoding: 'utf8' })
    .map((n) => `${pasta}/${n.replaceAll('\\', '/')}`)
    .filter((n) => n.endsWith('.ts'))
    .sort();
}

describe('a chave de IA da empresa: quem soma o custo de IA diz por qual chave (D-A7-115)', () => {
  it('a lista de quem lê `ai_usage` é fechada, e cada soma da franquia filtra a chave', () => {
    const achados: Record<string, { pelaChave: number; asDuas: number }> = {};
    for (const arq of arquivosDoServidor('src')) {
      const texto = readFileSync(join(RAIZ_DO_SERVIDOR, arq), 'utf8');
      if (!texto.includes('liame.ai_usage')) continue;
      const linhas = texto.split('\n');
      const conta = { pelaChave: 0, asDuas: 0 };
      linhas.forEach((linha, i) => {
        const somas = [...linha.matchAll(/(sum|avg)\((u\.)?cost_usd_micros\)/g)].length;
        // O filtro da chave vem até 4 linhas depois da soma (no `where` da mesma consulta).
        const pelaChave = /credential = '(liame|empresa)'/.test(linhas.slice(i, i + 5).join('\n'));
        if (pelaChave) conta.pelaChave += somas;
        else conta.asDuas += somas;
      });
      achados[arq] = conta;
    }
    const esperado = Object.fromEntries(Object.entries(QUEM_LE_O_USO).map(([arq, v]) => [arq, { pelaChave: v.pelaChave, asDuas: v.asDuas }]));
    expect(achados).toEqual(esperado);
  });
});
