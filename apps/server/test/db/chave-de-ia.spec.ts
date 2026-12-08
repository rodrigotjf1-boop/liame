import { randomBytes, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { type Database, runMigrations, withContext } from '@liame/database';
import { Logger } from '@nestjs/common';
import type { MockLanguageModelV4 } from 'ai/test';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChavesDaEmpresa, PROVEDORES_LIBERADOS } from '../../src/ai/chave-da-empresa.js';
import { ChaveDeIaService } from '../../src/ai/chave.service.js';
import { AiError, AiGateway, type GenerateRequest } from '../../src/ai/gateway.js';
import { currentStep, totpCode } from '../../src/auth/totp.js';
import { APP_CONFIG, type AppConfig } from '../../src/config.js';
import { CustoDasPecasService, custoDoPedido, problemaDoCusto } from '../../src/criativo/custo.service.js';
import { DATABASE } from '../../src/database/database.module.js';
import { FlagService } from '../../src/flags/flag.service.js';
import { KillSwitchService } from '../../src/kill-switch/kill-switch.service.js';
import { VaultService } from '../../src/vault/vault.service.js';
import { AvisosDaChaveDeIaService } from '../../src/worker/avisos-da-chave-de-ia.service.js';
import { ReconferenciaDaChaveDeIaService } from '../../src/worker/reconferencia-da-chave-de-ia.service.js';
import { type ApiResponse, codigoErrado, enableMfa, ownerQuery, PASSWORD, resetIpRateLimits, signupAndLogin, startApi, TERMOS, type TestApi, tokenFrom, uniqueEmail } from '../helpers/api.js';
import { ligarIa, ModelosDeTeste, modeloComPreco, recusa, responde, rotaAtiva } from '../helpers/ia.js';
import { ligarFlagDaEmpresa } from '../helpers/meta-de-mentira.js';
import { hasDb, OWNER_URL } from './env.js';

// A chave de IA da empresa (A7, W15; `docs/plano-a7.md` §3.1, D-A7-110 a D-A7-125; protótipo P52), com o banco e a API:
//   - as rotas: só o Dono informa, troca, confere, apaga e muda o teto, com a confirmação na hora ANTES de chamar o
//     provedor; quem vê Contas conectadas vê a situação sem os 4 últimos; a agência é recusada; a função `chave_ia`
//     desligada não mostra nada; o Google e a OpenAI ficam em avaliação; tudo vai à auditoria e ao e-mail do Dono;
//   - o gateway: o texto vai pela chave da empresa, fora da franquia, com o teto próprio (70% avisa, 100% para); a chave
//     que cai (402, 401) nunca passa calada para a do Liame, só pela reserva que o Dono ligou;
//   - as duas rotinas: os e-mails ao Dono e a reconferência da chave parada há 30 dias;
//   - a chave em lugar nenhum: nenhuma tabela, resposta, e-mail ou linha de log tem a chave (só os 4 últimos, e só onde
//     devem estar). Nenhum provedor de verdade é chamado: o `fetch` da conferência e o modelo são de mentira.

const REAL = 1_000_000;
const SUFIXOS = ['Kx7Q', 'Pz3M', 'Rv8N', 'Ty2H', 'Uw5J', 'Gd4B', 'Hf6C', 'Jm9D', 'Lq1E', 'Ns0F', 'Bc3K', 'Vy7W', 'Xe2R', 'Zo8S'];

type Pessoa = { cookie: string; email: string; userId: string; segredo: string };
type Empresa = Pessoa & { tenantId: string; nome: string };
type Pedido = { url: string; method: string; headers: Record<string, string>; body: string | null };

describe.skipIf(!hasDb)('a chave de IA da empresa (A7, W15)', () => {
  const RODADA = `chave_${randomBytes(4).toString('hex')}`;
  let api: TestApi;
  let database: Database;
  let config: AppConfig;
  let flags: FlagService;
  let switches: KillSwitchService;
  let chaves: ChavesDaEmpresa;
  let cofre: VaultService;
  let servico: ChaveDeIaService;
  let modelos: ModelosDeTeste;

  // Tudo o que pode vazar a chave, guardado para a conferência do fim.
  const chavesUsadas: string[] = [];
  const respostas: string[] = [];
  const linhasDoLog: string[] = [];

  // O provedor de mentira da conferência: anota cada pedido e responde o que o teste mandar.
  const pedidos: Pedido[] = [];
  let responder: (p: Pedido) => Response = () => new Response('{"input_tokens":8}', { status: 200 });
  const buscar: typeof fetch = async (entrada, init) => {
    const p: Pedido = { url: String(entrada), method: init?.method ?? 'GET', headers: Object.fromEntries(new Headers(init?.headers).entries()), body: typeof init?.body === 'string' ? init.body : null };
    pedidos.push(p);
    return responder(p);
  };
  const ok = () => new Response('{"input_tokens":8}', { status: 200 });
  const falha = (status: number, type: string) => () => new Response(JSON.stringify({ type: 'error', error: { type, message: 'mensagem do provedor' } }), { status });

  /** Uma chave nova da Anthropic, com um final que só ela tem. */
  function novaChave(): string {
    const fim = SUFIXOS[chavesUsadas.length % SUFIXOS.length]!;
    const k = `sk-ant-api03-${randomBytes(30).toString('base64url')}${fim}`;
    chavesUsadas.push(k);
    return k;
  }

  async function chamar(method: string, path: string, opts: { cookie?: string; body?: unknown } = {}): Promise<ApiResponse> {
    const r = await api.call(method, path, opts);
    respostas.push(JSON.stringify(r.body));
    return r;
  }

  async function empresa(nome = 'Pizzaria da Chave', ligada = true): Promise<Empresa> {
    const s = await signupAndLogin(api, undefined, nome);
    const { secret } = await enableMfa(api, s.cookie);
    const e = { cookie: s.cookie, email: s.email, userId: s.me.user.id as string, segredo: secret, tenantId: s.me.active_organization_id as string, nome };
    if (ligada) await ligarFlagDaEmpresa(api, 'chave_ia', e.tenantId, true);
    return e;
  }

  /** Um código do app que ainda não foi usado (o mesmo passo não vale duas vezes). */
  async function codigo(p: Pick<Pessoa, 'userId' | 'segredo'>): Promise<string> {
    await ownerQuery(`update liame.app_user set totp_last_step = null where id = $1`, [p.userId]);
    await ownerQuery(`delete from liame.rate_limit where key = $1`, [`segundo-fator:${p.userId}`]);
    return totpCode(p.segredo, currentStep());
  }

  const informar = async (e: Empresa, chave: string, extra: Record<string, unknown> = {}) =>
    chamar('POST', '/v1/ai/credentials', { cookie: e.cookie, body: { provider: 'anthropic', api_key: chave, monthly_limit_usd_micros: String(50 * REAL), code: await codigo(e), ...extra } });

  const linhas = (tenantId: string) =>
    ownerQuery<{ id: string; status: string; key_last4: string; secret_id: string | null; replaced_by: string | null; liame_fallback: boolean; last_failure_code: string | null; deleted_at: Date | null }>(
      `select id, status, key_last4, secret_id, replaced_by, liame_fallback, last_failure_code, deleted_at from liame.ai_credential where tenant_id = $1 order by created_at`,
      [tenantId],
    );
  const auditoria = (tenantId: string) =>
    ownerQuery<{ action: string; actor_type: string; origin: string; before: Record<string, unknown> | null; after: Record<string, unknown> | null }>(
      `select action, actor_type, origin, before, after from liame.audit_event where tenant_id = $1 and resource_type = 'ai_credential' order by occurred_at, chain_seq`,
      [tenantId],
    );
  const avisos = (tenantId: string) =>
    ownerQuery<{ kind: string; reason: string | null; status: string; user_id: string; event_key: string }>(
      `select kind, reason, status, user_id, event_key from liame.ai_credential_notice where tenant_id = $1 order by created_at, kind`,
      [tenantId],
    );
  const usos = (tenantId: string, task: string) =>
    ownerQuery<{ credential: string; credential_id: string | null; key_fallback: boolean; outcome: string; cost_usd_micros: number }>(
      `select credential, credential_id, key_fallback, outcome, cost_usd_micros::int from liame.ai_usage where tenant_id = $1 and task = $2 order by occurred_at, id`,
      [tenantId, task],
    );
  const anthropicDe = (r: ApiResponse) => (r.body.providers as Array<{ provider: string; available: boolean; credential: Record<string, unknown> | null }>).find((p) => p.provider === 'anthropic');

  /** O gateway com as chaves da API e os modelos de mentira; a regra global, para o modelo de teste da Anthropic rodar. */
  const gateway = () => {
    const c = { ...config, ai: { ...config.ai, inferenceGeo: 'global' as const } };
    return new AiGateway(database, c, flags, switches, modelos, chaves);
  };
  const pedido = (e: Empresa, task: string): GenerateRequest => ({
    tenantId: e.tenantId,
    userId: e.userId,
    workflow: 'resultados.explicar',
    task,
    promptVersion: 'explicar@1',
    instructions: 'Explique o resultado com os números recebidos.',
    messages: [{ role: 'user', content: 'Investimento R$ 1.250,00 · 38 pedidos · ROAS 2,6' }],
  });
  /** Uma tarefa nova da Anthropic: o simulado do Liame (`porChave`) e o da chave da empresa (`daEmpresa`). */
  async function tarefa(doLiame: MockLanguageModelV4, daEmpresa: MockLanguageModelV4) {
    const m = await modeloComPreco(modelos, RODADA, doLiame, false, 'anthropic');
    modelos.daEmpresa.set(`anthropic/${m.model}`, daEmpresa);
    return rotaAtiva(`${RODADA}_${randomBytes(3).toString('hex')}`, m);
  }
  const erroDe = async (p: Promise<unknown>) => p.then(() => null, (e: unknown) => e);
  const gastar = (tenantId: string, micros: number, credencialId: string | null = null) =>
    ownerQuery(
      `insert into liame.ai_usage (id, tenant_id, workflow, task, provider, model, served_by, cost_usd_micros, outcome, credential, credential_id)
       values (gen_random_uuid(), $1, 'teste.semente', 'teste_semente', 'anthropic', 'semente', 'principal', $2, 'ok', $3, $4)`,
      [tenantId, micros, credencialId ? 'empresa' : 'liame', credencialId],
    );

  beforeAll(async () => {
    await runMigrations({ connectionString: OWNER_URL, dir: resolve(process.cwd(), '../../packages/database/migrations') });
    api = await startApi();
    database = api.app.get(DATABASE);
    config = api.app.get(APP_CONFIG);
    flags = api.app.get(FlagService);
    switches = api.app.get(KillSwitchService);
    chaves = api.app.get(ChavesDaEmpresa);
    cofre = api.app.get(VaultService);
    servico = api.app.get(ChaveDeIaService);
    servico.buscar = buscar;
    // A regra global também nos modelos de teste: quem confere a região é o `ModelosIa` (com a regra dos EUA, o
    // modelo de teste da Anthropic não roda e o pedido acaba "fora da região" sem chamar ninguém).
    modelos = new ModelosDeTeste({ ...config, ai: { ...config.ai, inferenceGeo: 'global' } });
    // Cada linha de log do arquivo fica guardada para a conferência do fim (a chave nunca vai ao log).
    for (const nivel of ['log', 'warn', 'error', 'debug', 'verbose', 'fatal'] as const) {
      vi.spyOn(Logger.prototype, nivel).mockImplementation((...partes: unknown[]) => {
        linhasDoLog.push(partes.map((p) => (p instanceof Error ? `${p.message} ${p.stack}` : typeof p === 'string' ? p : JSON.stringify(p))).join(' '));
      });
    }
  });
  beforeEach(async () => {
    await resetIpRateLimits();
    responder = ok;
    pedidos.length = 0;
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    await ownerQuery(`delete from liame.ai_model_route where task like $1`, [`${RODADA}%`]);
    await ownerQuery(`delete from liame.ai_model_price where model like $1`, [`${RODADA}%`]);
    await api?.close();
  });

  it('a função `chave_ia` nasce desligada para todos, e só o Dono tem a permissão de cuidar da chave', async () => {
    const [flag] = await ownerQuery<{ default_value: boolean; is_write: boolean; regras: number }>(
      `select f.default_value, f.is_write, (select count(*)::int from liame.feature_flag_rule r where r.flag_key = f.key and r.created_by <> 'testes') as regras
         from liame.feature_flag f where f.key = 'chave_ia'`,
    );
    expect(flag).toEqual({ default_value: false, is_write: false, regras: 0 });
    const papeis = await ownerQuery<{ role_key: string }>(`select role_key from liame.role_permission where tenant_id is null and permission = 'ia_chave.gerenciar' order by 1`);
    expect(papeis.map((p) => p.role_key)).toEqual(['dono']);
  });

  it('desligada: a tela não mostra o cartão, e informar é recusado sem chamar o provedor', async () => {
    const e = await empresa('Pizzaria Desligada', false);
    const lista = await chamar('GET', '/v1/ai/credentials', { cookie: e.cookie });
    expect(lista.status).toBe(200);
    expect(lista.body).toMatchObject({ enabled: false, can_manage: true, providers: [] });
    expect(lista.body.month.timezone).toBe('America/Sao_Paulo');
    const r = await informar(e, novaChave());
    expect([r.status, r.body.code]).toEqual([409, 'funcao-desligada']);
    expect(pedidos).toEqual([]);
    expect(await linhas(e.tenantId)).toEqual([]);
  });

  it('informar: a confirmação vem antes de qualquer chamada; a chave é conferida no provedor e só os 4 últimos voltam, ao Dono', async () => {
    const e = await empresa('Mister Burgers da Chave');
    const chave = novaChave();
    // Sem a confirmação, e com o código errado, o provedor não é chamado (o Liame não confere chave de ninguém).
    const semCodigo = await chamar('POST', '/v1/ai/credentials', { cookie: e.cookie, body: { provider: 'anthropic', api_key: chave, monthly_limit_usd_micros: String(50 * REAL) } });
    expect([semCodigo.status, semCodigo.body.code]).toEqual([400, 'confirme-que-e-voce']);
    const errado = await chamar('POST', '/v1/ai/credentials', {
      cookie: e.cookie,
      body: { provider: 'anthropic', api_key: chave, monthly_limit_usd_micros: String(50 * REAL), code: codigoErrado(e.segredo) },
    });
    expect([errado.status, errado.body.code]).toEqual([401, 'codigo-invalido']);
    expect(pedidos).toEqual([]);

    const r = await informar(e, chave);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ enabled: true, can_manage: true });
    expect(r.body.providers.map((p: { provider: string; available: boolean; credential: unknown }) => [p.provider, p.available, p.credential === null])).toEqual([
      ['anthropic', true, false],
      ['google', false, true],
      ['openai', false, true],
    ]);
    expect(anthropicDe(r)!.credential).toMatchObject({
      provider: 'anthropic',
      status: 'conferida',
      key_last4: chave.slice(-4),
      failed_at: null,
      failure_code: null,
      monthly_limit_usd_micros: String(50 * REAL),
      spent_usd_micros: '0',
      band: 'livre',
      liame_fallback: false,
    });
    // A conferência: contar os tokens em cada modelo das rotas da Anthropic (ou listar um modelo), com a chave só no cabeçalho.
    expect(pedidos.length).toBeGreaterThan(0);
    for (const p of pedidos) {
      expect(p.url === 'https://api.anthropic.com/v1/messages/count_tokens' || p.url === 'https://api.anthropic.com/v1/models?limit=1').toBe(true);
      expect(p.headers['x-api-key']).toBe(chave);
    }
    // No banco: os 4 últimos, a situação e o segredo no cofre, cifrado, com o propósito da chave.
    const [linha] = await linhas(e.tenantId);
    expect(linha).toMatchObject({ status: 'conferida', key_last4: chave.slice(-4), liame_fallback: false });
    const [segredo] = await ownerQuery<{ purpose: string; tenant_id: string; revoked_at: Date | null }>(`select purpose, tenant_id, revoked_at from liame.secret where id = $1`, [linha!.secret_id]);
    expect(segredo).toEqual({ purpose: 'ia_chave_provedor', tenant_id: e.tenantId, revoked_at: null });
    const lido = await withContext(database.db, { tenantId: e.tenantId, userId: null }, (tx) => cofre.readSecret(tx, linha!.secret_id!));
    expect(lido).toBe(chave);
    // A auditoria e o e-mail ao Dono, na mesma gravação.
    expect(await auditoria(e.tenantId)).toEqual([
      {
        action: 'ia_chave.informar',
        actor_type: 'human',
        origin: 'api',
        before: null,
        after: { provider: 'anthropic', key_last4: chave.slice(-4), monthly_limit_usd_micros: String(50 * REAL), liame_fallback: false },
      },
    ]);
    expect((await avisos(e.tenantId)).map((a) => [a.kind, a.status, a.user_id])).toEqual([['informada', 'pendente', e.userId]]);
  });

  it('recusada ou sem crédito no provedor: 422 com o motivo, e nada é guardado; o provedor fora do ar: 503', async () => {
    const e = await empresa('Pizzaria Recusada');
    responder = falha(401, 'authentication_error');
    const recusada = await informar(e, novaChave());
    expect([recusada.status, recusada.body.code]).toEqual([422, 'chave-recusada']);
    expect(recusada.body.detail).toContain('authentication_error');
    responder = falha(402, 'billing_error');
    const semCredito = await informar(e, novaChave());
    expect([semCredito.status, semCredito.body.code]).toEqual([422, 'chave-sem-credito']);
    responder = falha(529, 'overloaded_error');
    const foraDoAr = await informar(e, novaChave());
    expect([foraDoAr.status, foraDoAr.body.code]).toEqual([503, 'provedor-fora-do-ar']);
    expect(await linhas(e.tenantId)).toEqual([]);
    expect(await ownerQuery(`select id from liame.secret where tenant_id = $1 and purpose = 'ia_chave_provedor'`, [e.tenantId])).toEqual([]);
    expect(await auditoria(e.tenantId)).toEqual([]);
  });

  it('o Google e a OpenAI ficam em avaliação; a reserva vale só no texto; o Google pede o faturamento ativo; a chave mal colada é recusada sem eco', async () => {
    const e = await empresa('Pizzaria em Avaliação');
    for (const provider of ['google', 'openai']) {
      const r = await informar(e, novaChave(), { provider });
      expect([provider, r.status, r.body.code]).toEqual([provider, 422, 'provedor-em-avaliacao']);
    }
    // Liberado só neste trecho do teste, para provar as recusas que valem quando o Google passar na avaliação (W15d).
    (PROVEDORES_LIBERADOS as Set<string>).add('google');
    try {
      const semAceite = await informar(e, novaChave(), { provider: 'google' });
      expect([semAceite.status, semAceite.body.code]).toEqual([422, 'aceite-do-nivel-pago']);
      const reserva = await informar(e, novaChave(), { provider: 'google', paid_tier_accepted: true, liame_fallback: true });
      expect([reserva.status, reserva.body.code]).toEqual([422, 'reserva-so-do-texto']);
    } finally {
      (PROVEDORES_LIBERADOS as Set<string>).delete('google');
    }
    const chave = novaChave();
    const colada = await chamar('POST', '/v1/ai/credentials', {
      cookie: e.cookie,
      body: { provider: 'anthropic', api_key: ` ${chave}`, monthly_limit_usd_micros: String(50 * REAL), code: await codigo(e) },
    });
    expect(colada.status).toBe(400);
    expect(colada.body.errors.map((x: { path: string }) => x.path)).toEqual(['api_key']);
    expect(JSON.stringify(colada.body)).not.toContain(chave.slice(13, 33));
    expect(pedidos).toEqual([]);
    expect(await linhas(e.tenantId)).toEqual([]);
  });

  it('quem não é Dono vê a situação sem os 4 últimos, e não informa, não confere, não apaga nem muda o teto', async () => {
    const e = await empresa('Pizzaria do Administrador');
    expect((await informar(e, novaChave())).status).toBe(200);
    const email = uniqueEmail('administrador');
    expect((await api.call('POST', '/v1/invitations', { cookie: e.cookie, body: { email, role: 'administrador', approve_limit_micros: REAL } })).status).toBe(201);
    const s = await api.call('POST', '/v1/invitations/signup', { body: { token: tokenFrom(api.mailer, email), name: 'Administrador', password: PASSWORD, terms_version: TERMOS } });
    await enableMfa(api, s.cookie!);
    const lista = await chamar('GET', '/v1/ai/credentials', { cookie: s.cookie! });
    expect(lista.status).toBe(200);
    expect(lista.body.can_manage).toBe(false);
    expect(anthropicDe(lista)!.credential).toMatchObject({ status: 'conferida', key_last4: null });
    for (const [method, path, body] of [
      ['POST', '/v1/ai/credentials', { provider: 'anthropic', api_key: novaChave(), monthly_limit_usd_micros: String(REAL), code: '123456' }],
      ['POST', '/v1/ai/credentials/anthropic/verify', undefined],
      ['POST', '/v1/ai/credentials/anthropic/remove', { code: '123456' }],
      ['PATCH', '/v1/ai/credentials/anthropic', { monthly_limit_usd_micros: String(REAL) }],
    ] as const) {
      const r = await chamar(method, path, { cookie: s.cookie!, body });
      expect([path, r.status, r.body.code]).toEqual([path, 403, 'sem-permissao']);
    }
    expect((await linhas(e.tenantId)).map((l) => l.status)).toEqual(['conferida']);
  });

  it('quem vem de uma agência não vê a chave da empresa, nem como Gestor', async () => {
    const e = await empresa('Pizzaria da Agência');
    expect((await informar(e, novaChave())).status).toBe(200);
    const d = await signupAndLogin(api, undefined, 'Empresa da dona da agência da chave');
    const aberta = await api.call('POST', '/v1/agencies', { cookie: d.cookie, body: { name: 'Agência da Chave' } });
    expect(aberta.status).toBe(201);
    const dona = { cookie: d.cookie, userId: d.me.user.id as string, segredo: (await enableMfa(api, d.cookie)).secret };
    const emailDoMembro = uniqueEmail('membro');
    expect((await api.call('POST', '/v1/agency/invitations', { cookie: dona.cookie, body: { email: emailDoMembro, role: 'agencia_membro' } })).status).toBe(201);
    const m = await api.call('POST', '/v1/invitations/signup', { body: { token: tokenFrom(api.mailer, emailDoMembro), name: 'Pessoa da agência', password: PASSWORD, terms_version: TERMOS } });
    const membro = { cookie: m.cookie!, userId: m.body.user.id as string };
    await enableMfa(api, membro.cookie);
    await ligarFlagDaEmpresa(api, 'parceiros', e.tenantId, true);
    const pedidoDaAgencia = await api.call('POST', '/v1/agency/requests', { cookie: dona.cookie, body: { owner_email: e.email, requested_role: 'gestor' } });
    expect(pedidoDaAgencia.status, JSON.stringify(pedidoDaAgencia.body)).toBe(201);
    const aceito = await api.call('POST', `/v1/partners/requests/${pedidoDaAgencia.body.id}/accept`, {
      cookie: e.cookie,
      body: { max_role: 'gestor', approve_limit_micros: 50 * REAL, code: await codigo(e) },
    });
    expect(aceito.status, JSON.stringify(aceito.body)).toBe(200);
    expect((await api.call('PUT', `/v1/agency/clients/${pedidoDaAgencia.body.id}/team`, { cookie: dona.cookie, body: { members: [{ user_id: membro.userId, role: 'gestor' }] } })).status).toBe(200);
    expect((await api.call('PUT', '/v1/me/active-organization', { cookie: membro.cookie, body: { organization_id: e.tenantId } })).status).toBe(200);
    const lista = await chamar('GET', '/v1/ai/credentials', { cookie: membro.cookie });
    expect([lista.status, lista.body.code]).toEqual([403, 'chave-so-da-empresa']);
    const informarPelaAgencia = await chamar('POST', '/v1/ai/credentials', { cookie: membro.cookie, body: { provider: 'anthropic', api_key: novaChave(), monthly_limit_usd_micros: String(REAL), code: '123456' } });
    expect([informarPelaAgencia.status, informarPelaAgencia.body.code]).toEqual([403, 'sem-permissao']);
  });

  it('trocar: a nova é conferida antes; a antiga sai do cofre na mesma gravação; a nova recusada não mexe na antiga', async () => {
    const e = await empresa('Pizzaria da Troca');
    const antiga = novaChave();
    expect((await informar(e, antiga)).status).toBe(200);
    responder = falha(401, 'authentication_error');
    expect((await informar(e, novaChave())).status).toBe(422);
    expect((await linhas(e.tenantId)).map((l) => [l.status, l.key_last4])).toEqual([['conferida', antiga.slice(-4)]]);

    responder = ok;
    const nova = novaChave();
    const r = await informar(e, nova);
    expect(r.status).toBe(200);
    expect(anthropicDe(r)!.credential).toMatchObject({ status: 'conferida', key_last4: nova.slice(-4) });
    const [velha, atual] = await linhas(e.tenantId);
    expect(velha).toMatchObject({ status: 'apagada', key_last4: antiga.slice(-4), replaced_by: atual!.id });
    expect(velha!.deleted_at).not.toBeNull();
    expect(atual).toMatchObject({ status: 'conferida', key_last4: nova.slice(-4) });
    const [revogado] = await ownerQuery<{ revogado: boolean }>(`select revoked_at is not null as revogado from liame.secret where id = $1`, [velha!.secret_id]);
    expect(revogado).toEqual({ revogado: true });
    expect(await withContext(database.db, { tenantId: e.tenantId, userId: null }, (tx) => cofre.readSecret(tx, velha!.secret_id!))).toBeNull();
    const eventos = await auditoria(e.tenantId);
    expect(eventos.map((a) => a.action)).toEqual(['ia_chave.informar', 'ia_chave.trocar']);
    expect(eventos[1]).toMatchObject({ before: { provider: 'anthropic', key_last4: antiga.slice(-4), status: 'conferida' }, after: { key_last4: nova.slice(-4) } });
    expect((await avisos(e.tenantId)).map((a) => a.kind)).toEqual(['informada', 'trocada']);
  });

  it('conferir de novo: passou anda a data; sem crédito derruba e avisa; fora do ar não muda nada (503); passou de novo, a chave volta', async () => {
    const e = await empresa('Pizzaria da Conferência');
    expect((await informar(e, novaChave())).status).toBe(200);
    const conferir = () => chamar('POST', '/v1/ai/credentials/anthropic/verify', { cookie: e.cookie });
    expect((await conferir()).status).toBe(200);
    responder = falha(402, 'billing_error');
    const caiu = await conferir();
    expect(caiu.status).toBe(200);
    expect(anthropicDe(caiu)!.credential).toMatchObject({ status: 'sem_credito', failure_code: 'billing_error' });
    responder = falha(529, 'overloaded_error');
    const fora = await conferir();
    expect([fora.status, fora.body.code]).toEqual([503, 'provedor-fora-do-ar']);
    expect((await linhas(e.tenantId))[0]).toMatchObject({ status: 'sem_credito', last_failure_code: 'billing_error' });
    responder = ok;
    const voltou = await conferir();
    expect(anthropicDe(voltou)!.credential).toMatchObject({ status: 'conferida', failure_code: null, failed_at: null });
    expect((await auditoria(e.tenantId)).map((a) => [a.action, a.after?.result ?? a.after?.status ?? null])).toEqual([
      ['ia_chave.informar', null],
      ['ia_chave.conferir', 'conferida'],
      ['ia_chave.conferir', 'sem_credito'],
      ['ia_chave.caiu', 'sem_credito'],
      ['ia_chave.conferir', 'fora_do_ar'],
      ['ia_chave.conferir', 'conferida'],
      ['ia_chave.voltou', 'conferida'],
    ]);
    expect((await avisos(e.tenantId)).map((a) => [a.kind, a.reason])).toEqual([
      ['informada', null],
      ['caiu', 'sem_credito'],
      ['voltou', null],
    ]);
  });

  it('mudar o teto e a reserva vai à auditoria com o antes e o depois; nada a mudar é 400; apagar pede a confirmação e tira o segredo do cofre', async () => {
    const e = await empresa('Pizzaria do Teto');
    expect((await informar(e, novaChave())).status).toBe(200);
    const mudar = (body: Record<string, unknown>) => chamar('PATCH', '/v1/ai/credentials/anthropic', { cookie: e.cookie, body });
    expect((await mudar({})).body.code).toBe('nada-a-mudar');
    expect(anthropicDe(await mudar({ monthly_limit_usd_micros: String(20 * REAL) }))!.credential).toMatchObject({ monthly_limit_usd_micros: String(20 * REAL) });
    expect(anthropicDe(await mudar({ liame_fallback: true }))!.credential).toMatchObject({ liame_fallback: true });
    const semCodigo = await chamar('POST', '/v1/ai/credentials/anthropic/remove', { cookie: e.cookie, body: {} });
    expect([semCodigo.status, semCodigo.body.code]).toEqual([400, 'confirme-que-e-voce']);
    const apagada = await chamar('POST', '/v1/ai/credentials/anthropic/remove', { cookie: e.cookie, body: { code: await codigo(e) } });
    expect(apagada.status).toBe(200);
    expect(anthropicDe(apagada)!.credential).toBeNull();
    const [linha] = await linhas(e.tenantId);
    expect(linha!.status).toBe('apagada');
    expect(await ownerQuery(`select id from liame.secret where id = $1 and revoked_at is null`, [linha!.secret_id])).toEqual([]);
    const outra = await chamar('POST', '/v1/ai/credentials/anthropic/remove', { cookie: e.cookie, body: { code: await codigo(e) } });
    expect([outra.status, outra.body.code]).toEqual([404, 'sem-chave']);
    expect((await auditoria(e.tenantId)).map((a) => [a.action, a.before, a.after])).toEqual([
      ['ia_chave.informar', null, expect.any(Object)],
      ['ia_chave.teto', { monthly_limit_usd_micros: String(50 * REAL) }, expect.objectContaining({ monthly_limit_usd_micros: String(20 * REAL) })],
      ['ia_chave.reserva_do_liame', { liame_fallback: false }, expect.objectContaining({ liame_fallback: true })],
      ['ia_chave.apagar', expect.objectContaining({ status: 'conferida' }), expect.objectContaining({ status: 'apagada' })],
    ]);
    expect((await avisos(e.tenantId)).map((a) => a.kind)).toEqual(['informada', 'apagada']);
  });

  it('pelo gateway, o texto vai pela chave da empresa, fora da franquia; a franquia cheia não para a chave, e a chave não conta na franquia', async () => {
    const e = await empresa('Pizzaria do Gateway');
    await ligarIa(flags, e.tenantId);
    const chave = novaChave();
    expect((await informar(e, chave)).status).toBe(200);
    const [linha] = await linhas(e.tenantId);
    const doLiame = responde('pela chave do Liame');
    const daEmpresa = responde('pela chave da empresa');
    const task = await tarefa(doLiame, daEmpresa);
    modelos.chavesRecebidas.length = 0;

    const r = await gateway().generate(pedido(e, task));
    expect([r.text, r.costUsdMicros]).toEqual(['pela chave da empresa', 14_000]);
    expect(modelos.chavesRecebidas).toEqual([chave]);
    expect(doLiame.doGenerateCalls).toHaveLength(0);
    expect(await usos(e.tenantId, task)).toEqual([{ credential: 'empresa', credential_id: linha!.id, key_fallback: false, outcome: 'ok', cost_usd_micros: 14_000 }]);

    // A franquia cheia (pela chave do Liame) não para o texto pela chave da empresa…
    await gastar(e.tenantId, 1_000_000 * REAL);
    expect((await gateway().generate(pedido(e, task))).text).toBe('pela chave da empresa');
    // …e, sem a função, o mesmo pedido vai pela do Liame e para no teto da franquia.
    await ligarFlagDaEmpresa(api, 'chave_ia', e.tenantId, false);
    const barrado = (await erroDe(gateway().generate(pedido(e, task)))) as AiError;
    expect([barrado.code, barrado.detalhe?.chaveDaEmpresa]).toEqual(['teto', undefined]);

    // O que foi pela chave da empresa não conta na franquia: outra empresa gasta US$ 50 mil pela chave dela e, sem a
    // função, segue dentro da franquia.
    const f = await empresa('Pizzaria da Franquia');
    await ligarIa(flags, f.tenantId);
    expect((await informar(f, novaChave(), { monthly_limit_usd_micros: String(100_000 * REAL) })).status).toBe(200);
    const [daF] = await linhas(f.tenantId);
    await gastar(f.tenantId, 50_000 * REAL, daF!.id);
    await ligarFlagDaEmpresa(api, 'chave_ia', f.tenantId, false);
    expect((await gateway().generate(pedido(f, task))).text).toBe('pela chave do Liame');
    expect((await usos(f.tenantId, task)).map((u) => [u.credential, u.key_fallback])).toEqual([['liame', false]]);
  });

  it('a chave que cai no uso (402, 401) para o texto e avisa o Dono; nada passa calado para a chave do Liame', async () => {
    for (const [status, motivo, codigoDaFalha] of [
      [402, 'sem_credito', 'http_402'],
      [401, 'recusada', 'http_401'],
    ] as const) {
      const e = await empresa(`Pizzaria que Caiu ${status}`);
      await ligarIa(flags, e.tenantId);
      expect((await informar(e, novaChave())).status).toBe(200);
      const doLiame = responde('pela chave do Liame');
      const daEmpresa = recusa(status);
      const task = await tarefa(doLiame, daEmpresa);
      const erro = (await erroDe(gateway().generate(pedido(e, task)))) as AiError;
      expect([erro.code, erro.detalhe?.chaveDaEmpresa]).toEqual(['indisponivel', motivo]);
      expect(doLiame.doGenerateCalls).toHaveLength(0);
      expect((await linhas(e.tenantId))[0]).toMatchObject({ status: motivo, last_failure_code: codigoDaFalha });
      expect((await auditoria(e.tenantId)).map((a) => [a.action, a.actor_type, a.origin])).toEqual([
        ['ia_chave.informar', 'human', 'api'],
        ['ia_chave.caiu', 'system', 'api'],
      ]);
      expect((await avisos(e.tenantId)).map((a) => [a.kind, a.reason])).toEqual([
        ['informada', null],
        ['caiu', motivo],
      ]);
      // O pedido seguinte para antes de chamar qualquer modelo.
      const depois = (await erroDe(gateway().generate(pedido(e, task)))) as AiError;
      expect([depois.code, depois.detalhe?.chaveDaEmpresa]).toEqual(['indisponivel', motivo]);
      expect([daEmpresa.doGenerateCalls.length, doLiame.doGenerateCalls.length]).toEqual([1, 0]);
      expect((await usos(e.tenantId, task)).map((u) => [u.credential, u.outcome])).toEqual([['empresa', 'erro']]);
    }
  });

  it('com a reserva que o Dono ligou, o texto segue pela chave do Liame, marcado como reserva', async () => {
    const e = await empresa('Pizzaria da Reserva');
    await ligarIa(flags, e.tenantId);
    expect((await informar(e, novaChave(), { liame_fallback: true })).status).toBe(200);
    const doLiame = responde('pela reserva do Liame');
    const daEmpresa = recusa(401);
    const task = await tarefa(doLiame, daEmpresa);
    expect((await gateway().generate(pedido(e, task))).text).toBe('pela reserva do Liame');
    expect((await gateway().generate(pedido(e, task))).text).toBe('pela reserva do Liame');
    expect([daEmpresa.doGenerateCalls.length, doLiame.doGenerateCalls.length]).toEqual([1, 2]);
    const [linha] = await linhas(e.tenantId);
    expect(linha!.status).toBe('recusada');
    expect((await usos(e.tenantId, task)).map((u) => [u.credential, u.credential_id === linha!.id, u.key_fallback, u.outcome])).toEqual([
      ['empresa', true, false, 'erro'],
      ['liame', false, true, 'ok'],
      ['liame', false, true, 'ok'],
    ]);
    expect((await avisos(e.tenantId)).map((a) => [a.kind, a.reason])).toEqual([
      ['informada', null],
      ['caiu', 'recusada'],
    ]);
  });

  it('o teto próprio do mês: 70% avisa uma vez, 100% avisa e para, sem passar para a chave do Liame', async () => {
    const e = await empresa('Pizzaria do Teto Próprio');
    await ligarIa(flags, e.tenantId);
    // US$ 0,02 por mês: cada pedido custa US$ 0,014 (70%).
    expect((await informar(e, novaChave(), { monthly_limit_usd_micros: '20000' })).status).toBe(200);
    const doLiame = responde('pela chave do Liame');
    const task = await tarefa(doLiame, responde('pela chave da empresa'));
    expect((await gateway().generate(pedido(e, task))).text).toBe('pela chave da empresa');
    expect((await avisos(e.tenantId)).map((a) => a.kind)).toEqual(['informada', 'teto_70']);
    expect((await gateway().generate(pedido(e, task))).text).toBe('pela chave da empresa');
    expect((await avisos(e.tenantId)).map((a) => a.kind)).toEqual(['informada', 'teto_70', 'teto_100']);
    const barrado = (await erroDe(gateway().generate(pedido(e, task)))) as AiError;
    expect([barrado.code, barrado.detalhe]).toEqual(['teto', { teto: 'mes', chaveDaEmpresa: 'teto' }]);
    expect(doLiame.doGenerateCalls).toHaveLength(0);
    const [linha] = await linhas(e.tenantId);
    expect((await usos(e.tenantId, task)).map((u) => [u.credential, u.credential_id === linha!.id, u.outcome])).toEqual([
      ['empresa', true, 'ok'],
      ['empresa', true, 'ok'],
      ['empresa', true, 'teto'],
    ]);
    const [mes] = await ownerQuery<{ mes: string }>(`select to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM') as mes`);
    expect((await avisos(e.tenantId)).filter((a) => a.kind.startsWith('teto')).map((a) => a.event_key)).toEqual([mes!.mes, mes!.mes]);
    // A tela mostra o gasto do mês e a faixa.
    const tela = await chamar('GET', '/v1/ai/credentials', { cookie: e.cookie });
    expect(anthropicDe(tela)!.credential).toMatchObject({ spent_usd_micros: '28000', band: 'bloqueado' });
  });

  it('o pedido do Criativo é conferido antes pela regra do gateway (W15c): pela chave, a franquia cheia não nega e o teto dela nega; caída, nega; com a reserva, volta à franquia', async () => {
    const e = await empresa('Pizzaria do Criativo');
    // A conferência que as rotas do Criativo usam e o gateway da API recebem a mesma ChavesDaEmpresa: a injeção é
    // opcional e, sem ela, a chave nunca entraria na conta (tudo voltaria calado à franquia e à chave do Liame).
    expect(api.app.get(CustoDasPecasService)).toHaveProperty('chaves', chaves);
    expect(api.app.get(AiGateway)).toHaveProperty('chaves', chaves);
    // Uma rota própria do teste (a do texto do Criativo os outros arquivos dividem): sem histórico, o pedido é estimado
    // pelo teto dela, US$ 0,20.
    const task = await tarefa(responde('pela chave do Liame'), responde('pela chave da empresa'));
    const padrao = { dailyLimitUsdMicros: config.ai.dailyLimitUsdMicros, monthlyLimitUsdMicros: config.ai.monthlyLimitUsdMicros };
    const marca = randomUUID();
    const custo = () => withContext(database.db, { tenantId: e.tenantId, userId: null }, (tx) => custoDoPedido(tx, { tenantId: e.tenantId, brandId: marca, agora: new Date(), tarefa: task, padrao, chaves }));

    // Sem chave: a franquia, como antes; cheia, o pedido não cabe.
    await gastar(e.tenantId, 1_000_000 * REAL);
    expect(await custo()).toMatchObject({ cabe: false, chave: null });
    // Pela chave da empresa (US$ 50 no mês): a franquia cheia não nega o pedido que a chave paga.
    expect((await informar(e, novaChave())).status).toBe(200);
    const [linha] = await linhas(e.tenantId);
    expect(await custo()).toMatchObject({ cabe: true, chave: { tipo: 'empresa', provedor: 'anthropic', limite: 50_000_000n, gastoMes: 0n, resta: 50_000_000n } });
    // O teto dela quase no fim: o pedido de até US$ 0,20 não cabe nos US$ 0,10 que restam.
    await gastar(e.tenantId, 50 * REAL - 100_000, linha!.id);
    const noTeto = await custo();
    expect(noTeto).toMatchObject({ cabe: false, chave: { tipo: 'empresa', resta: 100_000n } });
    expect(problemaDoCusto(noTeto)).toMatchObject({ code: 'limite-de-ia', title: 'O pedido não cabe no teto do mês da chave de IA da empresa' });
    // Caída, sem a reserva: nega com o motivo, sem passar para a franquia.
    await ownerQuery(`update liame.ai_credential set status = 'sem_credito', last_failure_code = 'http_402', failed_at = now() where id = $1`, [linha!.id]);
    const caida = await custo();
    expect(caida).toMatchObject({ cabe: false, chave: { tipo: 'caiu', provedor: 'anthropic', motivo: 'sem_credito' } });
    expect(problemaDoCusto(caida)).toMatchObject({ code: 'chave-de-ia-caiu', title: 'A chave de IA da empresa caiu' });
    // Com a reserva ligada, o pedido volta à franquia (cheia: não cabe, pelo limite dela).
    await ownerQuery(`update liame.ai_credential set liame_fallback = true where id = $1`, [linha!.id]);
    const pelaReserva = await custo();
    expect(pelaReserva).toMatchObject({ cabe: false, chave: null });
    expect(problemaDoCusto(pelaReserva)?.title).toMatch(/^O pedido não cabe no limite de uso de IA (de hoje|do mês)$/);
    // De volta conferida e sem gasto, e a função desligada: a chave não vale, e a franquia cheia decide.
    await ownerQuery(`update liame.ai_credential set status = 'conferida', last_failure_code = null, failed_at = null, liame_fallback = false where id = $1`, [linha!.id]);
    await ownerQuery(`delete from liame.ai_usage where tenant_id = $1 and credential = 'empresa'`, [e.tenantId]);
    expect(await custo()).toMatchObject({ cabe: true, chave: { tipo: 'empresa' } });
    await ligarFlagDaEmpresa(api, 'chave_ia', e.tenantId, false);
    expect(await custo()).toMatchObject({ cabe: false, chave: null });

    // E a franquia não conta o que foi pela chave: outra empresa gasta US$ 50 mil pela chave dela e, sem a função, o
    // pedido cabe na franquia, que segue vazia.
    const f = await empresa('Pizzaria do Criativo pela Franquia');
    expect((await informar(f, novaChave(), { monthly_limit_usd_micros: String(100_000 * REAL) })).status).toBe(200);
    const [daF] = await linhas(f.tenantId);
    await gastar(f.tenantId, 50_000 * REAL, daF!.id);
    await ligarFlagDaEmpresa(api, 'chave_ia', f.tenantId, false);
    const pelaFranquia = await withContext(database.db, { tenantId: f.tenantId, userId: null }, (tx) => custoDoPedido(tx, { tenantId: f.tenantId, brandId: marca, agora: new Date(), tarefa: task, padrao, chaves }));
    expect(pelaFranquia).toMatchObject({ cabe: true, chave: null, uso: { gastoDia: 0n, gastoMes: 0n } });
  });

  it('pela chave da empresa só vai o que é do provedor dela: o reserva de outro provedor não é chamado, nem pela chave nem pela franquia', async () => {
    const e = await empresa('Pizzaria do Outro Provedor');
    await ligarIa(flags, e.tenantId);
    expect((await informar(e, novaChave())).status).toBe(200);
    // A rota: o principal na Anthropic (pela chave, fora do ar) e o reserva em outro provedor.
    const principal = await modeloComPreco(modelos, RODADA, responde('pela chave do Liame'), false, 'anthropic');
    const foraDoAr = recusa(500);
    modelos.daEmpresa.set(`anthropic/${principal.model}`, foraDoAr);
    const outroPeloLiame = responde('o outro provedor pela chave do Liame');
    const outro = await modeloComPreco(modelos, RODADA, outroPeloLiame, false, 'teste');
    const outroPelaChave = responde('o outro provedor pela chave da empresa');
    modelos.daEmpresa.set(`teste/${outro.model}`, outroPelaChave);
    const task = await rotaAtiva(`${RODADA}_${randomBytes(3).toString('hex')}`, principal, { reserva: [outro] });

    const erro = (await erroDe(gateway().generate(pedido(e, task)))) as AiError;
    expect([erro.code, erro.detalhe?.chaveDaEmpresa]).toEqual(['indisponivel', undefined]);
    // O principal foi chamado pela chave (e respondeu 500); o reserva de outro provedor, por nenhuma das duas.
    expect([foraDoAr.doGenerateCalls.length, outroPelaChave.doGenerateCalls.length, outroPeloLiame.doGenerateCalls.length]).toEqual([1, 0, 0]);
    // O 500 não derruba a chave, e só a tentativa da Anthropic fica registrada, pela chave da empresa.
    const [linha] = await linhas(e.tenantId);
    expect(linha!.status).toBe('conferida');
    expect((await usos(e.tenantId, task)).map((u) => [u.credential, u.credential_id === linha!.id, u.outcome])).toEqual([['empresa', true, 'erro']]);
  });

  it('os e-mails ao Dono: um por evento, sem a chave nem os 4 últimos; quem deixou de ser Dono não recebe', async () => {
    const e = await empresa('Pizzaria dos Avisos');
    const chave = novaChave();
    expect((await informar(e, chave)).status).toBe(200);
    expect((await chamar('POST', '/v1/ai/credentials/anthropic/remove', { cookie: e.cookie, body: { code: await codigo(e) } })).status).toBe(200);
    const rotina = new AvisosDaChaveDeIaService(database, api.mailer, config);
    const feitos = await rotina.executarLote(50, { tenantIds: [e.tenantId] });
    expect(feitos.map((f) => [f.tipo, f.resultado])).toEqual([
      ['informada', 'enviado'],
      ['apagada', 'enviado'],
    ]);
    const emails = api.mailer.sent.filter((m) => m.to === e.email && m.subject.includes('chave de IA'));
    expect(emails.map((m) => m.subject)).toEqual(['A chave de IA da Pizzaria dos Avisos na Anthropic foi informada', 'A chave de IA da Pizzaria dos Avisos na Anthropic foi apagada']);
    for (const m of emails) {
      expect(m.text).not.toContain(chave);
      expect(m.text).not.toContain(chave.slice(-4));
      expect(m.text).toContain(`${config.appUrl}/contas#chave-de-ia`);
    }
    expect((await rotina.executarLote(50, { tenantIds: [e.tenantId] })).length).toBe(0);
    expect((await avisos(e.tenantId)).map((a) => a.status)).toEqual(['enviado', 'enviado']);

    // Quem perdeu o acesso (o e-mail deixou de estar confirmado) não recebe: a entrega fica `falhou`, sem nova tentativa.
    const s = await empresa('Pizzaria sem Dono');
    expect((await informar(s, novaChave())).status).toBe(200);
    await ownerQuery(`update liame.app_user set email_verified_at = null where id = $1`, [s.userId]);
    expect((await rotina.executarLote(50, { tenantIds: [s.tenantId] })).map((f) => f.resultado)).toEqual(['falhou']);
    expect(await ownerQuery(`select status, error, attempts from liame.ai_credential_notice where tenant_id = $1`, [s.tenantId])).toEqual([{ status: 'falhou', error: 'SemAcessoDeDono', attempts: 5 }]);
    expect((await rotina.executarLote(50, { tenantIds: [s.tenantId] })).length).toBe(0);
  });

  it('a reconferência da chave parada há 30 dias: passou, a data anda; recusada, cai com o aviso; a função desligada não tira a vez das outras', async () => {
    const rotina = new ReconferenciaDaChaveDeIaService(database, chaves, cofre);
    rotina.buscar = buscar;
    const parada = async (nome: string, dias: number) => {
      const e = await empresa(nome);
      expect((await informar(e, novaChave())).status).toBe(200);
      await ownerQuery(`update liame.ai_credential set verified_at = now() - make_interval(days => $2) where tenant_id = $1`, [e.tenantId, dias]);
      return e;
    };
    // A desligada é a mais antiga: com uma vez por volta, a outra é conferida assim mesmo (V106).
    const desligada = await parada('Pizzaria Parada Desligada', 40);
    await ligarFlagDaEmpresa(api, 'chave_ia', desligada.tenantId, false);
    const boa = await parada('Pizzaria Parada Boa', 35);
    const recente = await parada('Pizzaria Parada Recente', 10);
    const escopo = { tenantIds: [desligada.tenantId, boa.tenantId, recente.tenantId] };
    pedidos.length = 0;
    const primeira = await rotina.executarLote(1, escopo);
    expect(primeira.map((f) => [f.tenantId, f.resultado])).toEqual([
      [desligada.tenantId, 'desligada'],
      [boa.tenantId, 'conferida'],
    ]);
    expect(pedidos.every((p) => p.url.startsWith('https://api.anthropic.com/v1/'))).toBe(true);
    const [depois] = await ownerQuery<{ recente: boolean }>(`select verified_at > now() - interval '1 minute' as recente from liame.ai_credential where tenant_id = $1`, [boa.tenantId]);
    expect(depois).toEqual({ recente: true });

    const caiu = await parada('Pizzaria Parada Recusada', 45);
    responder = falha(401, 'authentication_error');
    const segunda = await rotina.executarLote(5, { tenantIds: [caiu.tenantId] });
    expect(segunda.map((f) => f.resultado)).toEqual(['caiu']);
    expect((await linhas(caiu.tenantId))[0]).toMatchObject({ status: 'recusada', last_failure_code: 'authentication_error' });
    expect((await auditoria(caiu.tenantId)).map((a) => [a.action, a.actor_type, a.origin])).toEqual([
      ['ia_chave.informar', 'human', 'api'],
      ['ia_chave.caiu', 'system', 'worker'],
    ]);
    expect((await avisos(caiu.tenantId)).map((a) => [a.kind, a.reason])).toEqual([
      ['informada', null],
      ['caiu', 'recusada'],
    ]);
  });

  it('a chave em lugar nenhum: nenhuma tabela, resposta, e-mail ou linha de log tem a chave', async () => {
    expect(chavesUsadas.length).toBeGreaterThan(10);
    const procurados = chavesUsadas.flatMap((k) => [k, k.slice(13, 33)]);
    // Toda tabela de todo esquema, linha inteira como texto (o dono do banco, em escopo de sistema: a RLS não esconde nada).
    const client = new pg.Client({ connectionString: OWNER_URL });
    await client.connect();
    const achadas: string[] = [];
    try {
      await client.query('begin');
      await client.query(`select set_config('app.scope', 'sistema', true)`);
      const tabelas = await client.query<{ s: string; t: string }>(
        `select table_schema as s, table_name as t from information_schema.tables
          where table_type = 'BASE TABLE' and table_schema not in ('pg_catalog', 'information_schema') order by 1, 2`,
      );
      expect(tabelas.rows.length).toBeGreaterThan(100);
      // Cada linha vira texto uma vez só (`like any`, com o `_` da chave escapado), e a busca para na primeira achada: o
      // banco de teste local acumula as rodadas, e a forma de antes (um texto por linha e por chave) passava de 60 s.
      const padroes = procurados.map((p) => `%${p.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_')}%`);
      for (const { s, t } of tabelas.rows) {
        const r = await client.query<{ achou: boolean }>(`select exists (select 1 from "${s}"."${t}" x where x::text like any ($1::text[])) as achou`, [padroes]);
        if (r.rows[0]!.achou) achadas.push(`${s}.${t}`);
      }
      await client.query('commit');
    } finally {
      await client.end();
    }
    expect(achadas).toEqual([]);
    const contem = (texto: string) => procurados.some((p) => texto.includes(p));
    expect(respostas.filter(contem)).toEqual([]);
    expect(linhasDoLog.length).toBeGreaterThan(0);
    expect(linhasDoLog.filter(contem)).toEqual([]);
    expect(api.mailer.sent.filter((m) => contem(`${m.subject}\n${m.text}`)).map((m) => m.subject)).toEqual([]);
    // Os 4 últimos só voltam ao Dono e ficam na linha da chave e na auditoria; nos e-mails da chave, nunca.
    const finais = chavesUsadas.map((k) => k.slice(-4));
    expect(api.mailer.sent.filter((m) => m.subject.includes('chave de IA') && finais.some((f) => m.text.includes(f))).map((m) => m.subject)).toEqual([]);
  }, 180_000);
});
