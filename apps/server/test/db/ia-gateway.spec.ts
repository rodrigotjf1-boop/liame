import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { type Database, runMigrations, withContext } from '@liame/database';
import { trace } from '@opentelemetry/api';
import { BasicTracerProvider, InMemorySpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace-base';
import { MockLanguageModelV4 } from 'ai/test';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { AiError, AiGateway, ENTRADA_MAXIMA, type FerramentaIa, type GenerateRequest, SAIDA_DA_FERRAMENTA_MAXIMA } from '../../src/ai/gateway.js';
import { ModelosIa } from '../../src/ai/modelos.js';
import { FerramentasDeLeitura } from '../../src/ai/registro/leituras.js';
import { APP_CONFIG, type AppConfig } from '../../src/config.js';
import { HOSTS_DO_VIGIA } from '../../src/connectors/vigia-trechos.js';
import { DATABASE } from '../../src/database/database.module.js';
import { FlagService } from '../../src/flags/flag.service.js';
import { KillSwitchService } from '../../src/kill-switch/kill-switch.service.js';
import { Mailer } from '../../src/mail/mailer.js';
import { VaultService } from '../../src/vault/vault.service.js';
import { LifecyclePurgeService } from '../../src/worker/lifecycle-purge.service.js';
import { enableMfa, ownerQuery, resetIpRateLimits, signupAndLogin, startApi, type TestApi } from '../helpers/api.js';
import { ligarIa, ModelosDeTeste, modeloComPreco, recusa, type RefDeModelo, responde, rotaAtiva, rotaCompartilhada, uso } from '../helpers/ia.js';
import { hasDb, OWNER_URL } from './env.js';

// Os spans do gateway caem aqui: o teste confere que só levam dado técnico (A3-3).
const spans = new InMemorySpanExporter();
trace.setGlobalTracerProvider(new BasicTracerProvider({ spanProcessors: [new SimpleSpanProcessor(spans)] }));

describe.skipIf(!hasDb)('AI Gateway: custo, teto, limpeza de dado pessoal e funcionamento sem IA (A3, I1)', () => {
  const RODADA = `teste_${randomBytes(4).toString('hex')}`;
  let api: TestApi;
  let database: Database;
  let config: AppConfig;
  let flags: FlagService;
  let switches: KillSwitchService;
  let modelos: ModelosDeTeste;

  type Dono = { cookie: string; tenantId: string; userId: string };

  /** Empresa nova com a flag `ia` ligada (ela nasce desligada para todos). */
  async function dono(company = 'Pizzaria da IA', ligada = true): Promise<Dono> {
    const s = await signupAndLogin(api, undefined, company);
    await enableMfa(api, s.cookie);
    const d = { cookie: s.cookie, tenantId: s.me.active_organization_id as string, userId: s.me.user.id as string };
    if (ligada) await ligarIa(flags, d.tenantId);
    return d;
  }

  const modelo = (mock: MockLanguageModelV4, barato = false, provider = 'teste') => modeloComPreco(modelos, RODADA, mock, barato, provider);
  /** Rota ativa só deste teste (o banco é compartilhado: a tarefa é única por rodada). */
  const rota = (principal: RefDeModelo, extra: Parameters<typeof rotaAtiva>[2] = {}) => rotaAtiva(`${RODADA}_${randomBytes(3).toString('hex')}`, principal, extra);

  /** Gateway com a configuração de IA do teste (os modelos simulados são os mesmos). */
  const gateway = (ai: Partial<AppConfig['ai']> = {}) => {
    const c = { ...config, ai: { ...config.ai, ...ai } };
    return new AiGateway(database, c, flags, switches, new ModelosDeTeste(c, modelos.porChave));
  };
  const pedido = (d: Dono, task: string, extra: Partial<GenerateRequest> = {}): GenerateRequest => ({
    tenantId: d.tenantId,
    userId: d.userId,
    workflow: 'resultados.explicar',
    task,
    promptVersion: 'explicar@1',
    instructions: 'Explique o resultado com os números recebidos.',
    messages: [{ role: 'user', content: 'Investimento R$ 1.250,00 · 38 pedidos · ROAS 2,6' }],
    ...extra,
  });
  const usos = (tenantId: string, task: string) =>
    ownerQuery<Record<string, any>>(
      `select id, user_id, workflow, route_version, prompt_version, provider, model, served_by, inference_geo, input_tokens::int, cache_read_tokens::int,
              cache_write_tokens::int, output_tokens::int, cost_usd_micros::int, outcome, error_code, pii_removed, trace_id, answered
         from liame.ai_usage where tenant_id = $1 and task = $2 order by occurred_at, id`,
      [tenantId, task],
    );
  /** Gasto já registrado, para chegar perto do teto sem dezenas de chamadas. */
  const gastar = (tenantId: string, micros: number) =>
    ownerQuery(
      `insert into liame.ai_usage (id, tenant_id, workflow, task, provider, model, served_by, cost_usd_micros, outcome)
       values (gen_random_uuid(), $1, 'teste.semente', 'teste_semente', 'teste', 'semente', 'principal', $2, 'ok')`,
      [tenantId, micros],
    );
  const falha = async (p: Promise<unknown>) => p.then(() => null, (e: unknown) => (e instanceof AiError ? e.code : `outro erro: ${String(e)}`));
  /** O erro inteiro, para conferir o detalhe que a tela usa (qual teto, quando o limite libera). */
  const erro = async (p: Promise<unknown>) => p.then(() => null, (e: unknown) => e);

  beforeAll(async () => {
    await runMigrations({ connectionString: OWNER_URL, dir: resolve(process.cwd(), '../../packages/database/migrations') });
    api = await startApi();
    database = api.app.get(DATABASE);
    config = api.app.get(APP_CONFIG);
    flags = api.app.get(FlagService);
    switches = api.app.get(KillSwitchService);
    modelos = new ModelosDeTeste(config);
  });
  beforeEach(resetIpRateLimits);
  afterAll(async () => {
    await ownerQuery(`delete from liame.ai_model_route where task like $1`, [`${RODADA}%`]);
    await ownerQuery(`delete from liame.ai_model_price where model like $1`, [`${RODADA}%`]);
    await api?.close();
  });

  it('a API sobe com o gateway registrado, e sem chave do fornecedor nenhum modelo existe', () => {
    expect(api.app.get(AiGateway)).toBeInstanceOf(AiGateway);
    expect(new ModelosIa({ ...config, ai: { ...config.ai, anthropicApiKey: null } }).modelo('anthropic', 'qualquer')).toBeNull();
    expect(api.app.get(ModelosIa).modelo('outro_fornecedor', 'qualquer')).toBeNull();
  });

  it('a flag `ia` nasce desligada, e a aposentadoria de modelos do fornecedor está entre as fontes do Vigia', async () => {
    const [flag] = await ownerQuery<{ default_value: boolean; is_write: boolean }>(`select default_value, is_write from liame.feature_flag where key = 'ia'`);
    expect(flag).toEqual({ default_value: false, is_write: false });
    const fontes = await ownerQuery<{ url: string; active: boolean }>(`select url, active from liame.watch_source where provider = 'anthropic'`);
    expect(fontes).toEqual([{ url: 'https://platform.claude.com/docs/en/about-claude/model-deprecations', active: true }]);
    expect(fontes.every((f) => HOSTS_DO_VIGIA.has(new URL(f.url).hostname))).toBe(true);
  });

  it('A3-2: toda chamada gera `ai_usage` com o custo da tabela de preços, contando o cache', async () => {
    const d = await dono();
    const m = await modelo(responde('O custo por pedido subiu porque o investimento cresceu e os pedidos não.', uso(1000, 500, 2000, 300)));
    const task = await rota(m);
    const r = await gateway().generate(pedido(d, task));
    expect(r).toMatchObject({ text: 'O custo por pedido subiu porque o investimento cresceu e os pedidos não.', servedBy: 'principal', provider: 'teste', model: m.model, routeVersion: 3, costUsdMicros: 15_900, finishReason: 'stop' });

    const [linha, ...outras] = await usos(d.tenantId, task);
    expect(outras).toEqual([]);
    expect(linha).toMatchObject({
      id: r.usageId,
      user_id: d.userId,
      workflow: 'resultados.explicar',
      route_version: 3,
      prompt_version: 'explicar@1',
      provider: 'teste',
      model: m.model,
      served_by: 'principal',
      inference_geo: null,
      input_tokens: 1000,
      cache_read_tokens: 2000,
      cache_write_tokens: 300,
      output_tokens: 500,
      cost_usd_micros: 15_900,
      outcome: 'ok',
      error_code: null,
      pii_removed: 0,
      // A chamada única de um pedido atendido é a que respondeu (migration 0042).
      answered: true,
    });
    // O limite de saída e o prazo da rota chegam ao modelo; a tentativa extra do SDK é uma só.
    expect(m.mock.doGenerateCalls[0]).toMatchObject({ maxOutputTokens: 4000 });
    expect(m.mock.doGenerateCalls[0]!.abortSignal).toBeInstanceOf(AbortSignal);
  });

  it('A3-2: na Anthropic, rodar nos Estados Unidos entra no pedido e no custo (10% a mais); o esforço vem da rota', async () => {
    const d = await dono();
    // O modelo e o preço são os da tabela publicada (migration 0028): US$ 4 e US$ 20 por milhão.
    const mock = responde('ok');
    modelos.porChave.set('anthropic/claude-opus-5-5', mock);
    const task = await rota({ provider: 'anthropic', model: 'claude-opus-5-5' }, { effort: 'low' });

    const us = await gateway({ inferenceGeo: 'us' }).generate(pedido(d, task));
    expect(us.costUsdMicros).toBe(15_400);
    expect(mock.doGenerateCalls[0]!.providerOptions).toEqual({ anthropic: { inferenceGeo: 'us', effort: 'low' } });

    const global = await gateway({ inferenceGeo: 'global' }).generate(pedido(d, task));
    expect(global.costUsdMicros).toBe(14_000);
    expect(mock.doGenerateCalls[1]!.providerOptions).toEqual({ anthropic: { effort: 'low' } });
    expect((await usos(d.tenantId, task)).map((u) => [u.inference_geo, u.cost_usd_micros])).toEqual([['us', 15_400], ['global', 14_000]]);
    modelos.porChave.delete('anthropic/claude-opus-5-5');
  });

  it('A3-2: o modelo que não aceita rodar só nos Estados Unidos (Haiku 4.5) não é chamado enquanto essa for a regra; com a regra global, vai sem a opção e sem os 10%', async () => {
    const d = await dono();
    // Os preços são os da tabela publicada (migration 0028): o Haiku a US$ 1 e US$ 5 por milhão; o Opus a US$ 4 e US$ 20.
    const haiku = responde('do haiku');
    const opus = responde('da reserva');
    modelos.porChave.set('anthropic/claude-haiku-4-5-20251001', haiku);
    modelos.porChave.set('anthropic/claude-opus-5-5', opus);
    const task = await rota({ provider: 'anthropic', model: 'claude-haiku-4-5-20251001' }, { reserva: [{ provider: 'anthropic', model: 'claude-opus-5-5' }] });

    // Só nos Estados Unidos: o Haiku rodaria em qualquer região, então fica de fora (sem chamada e sem custo) e a reserva atende.
    const us = await gateway({ inferenceGeo: 'us' }).generate(pedido(d, task));
    expect(us.text).toBe('da reserva');
    expect(haiku.doGenerateCalls).toHaveLength(0);
    expect(opus.doGenerateCalls[0]!.providerOptions).toEqual({ anthropic: { inferenceGeo: 'us' } });

    // Global: o Haiku atende, sem a opção no pedido (ela devolveria 400) e sem os 10% no custo.
    const global = await gateway({ inferenceGeo: 'global' }).generate(pedido(d, task));
    expect(global.text).toBe('do haiku');
    expect(haiku.doGenerateCalls[0]!.providerOptions).toBeUndefined();
    expect(global.costUsdMicros).toBe(3_500);

    expect((await usos(d.tenantId, task)).map((u) => [u.model, u.served_by, u.inference_geo, u.outcome, u.error_code, u.cost_usd_micros])).toEqual([
      ['claude-haiku-4-5-20251001', 'principal', null, 'erro', 'fora_da_regiao', 0],
      ['claude-opus-5-5', 'reserva', 'us', 'ok', null, 15_400],
      ['claude-haiku-4-5-20251001', 'principal', 'global', 'ok', null, 3_500],
    ]);
    modelos.porChave.delete('anthropic/claude-haiku-4-5-20251001');
    modelos.porChave.delete('anthropic/claude-opus-5-5');
  });

  it('A3-3: dado pessoal sai antes do envio e não fica no banco, na resposta nem no span', async () => {
    const d = await dono();
    const m = await modelo(responde('Ligue para (21) 98888-7777 e confirme com maria@cliente.com.'));
    const task = await rota(m);
    spans.reset();
    const r = await gateway().generate(
      pedido(d, task, {
        instructions: 'Responda como analista. Dúvidas: suporte@agencia.com.br',
        messages: [
          { role: 'user', content: 'A cliente Ana (ana.souza@gmail.com, 21 99876-5432, CPF 123.456.789-09, CEP 20040-020) reclamou do cupom PIZZA10.' },
          { role: 'assistant', content: 'Entendi.' },
          { role: 'user', content: 'E o pedido de +55 (11) 91234-5678?' },
        ],
      }),
    );
    const PESSOAIS = ['ana.souza@gmail.com', '99876-5432', '123.456.789-09', '20040-020', '91234-5678', 'suporte@agencia.com.br', '98888-7777', 'maria@cliente.com'];
    const semDado = (texto: string) => PESSOAIS.filter((p) => texto.includes(p));

    // O que o modelo recebeu.
    const enviado = JSON.stringify(m.mock.doGenerateCalls[0]!.prompt);
    expect(semDado(enviado)).toEqual([]);
    expect(enviado).toContain('PIZZA10');
    expect(enviado).toContain('[email]');
    // O que voltou para quem chamou.
    expect(r.text).toBe('Ligue para [telefone] e confirme com [email].');
    // O que ficou guardado (30 dias) e a contagem do que saiu.
    const [guardado] = await ownerQuery<{ request: unknown; response: unknown }>(`select request, response from liame.ai_exchange where usage_id = $1`, [r.usageId]);
    expect(semDado(JSON.stringify(guardado))).toEqual([]);
    expect(guardado!.response).toEqual({ text: 'Ligue para [telefone] e confirme com [email].' });
    expect((await usos(d.tenantId, task))[0]).toMatchObject({ pii_removed: 6 });
    // O span: só dado técnico, nunca o conteúdo.
    const span = spans.getFinishedSpans().find((s) => s.name === `chat ${m.model}`)!;
    expect(span.attributes).toMatchObject({ 'gen_ai.operation.name': 'chat', 'gen_ai.provider.name': 'teste', 'gen_ai.request.model': m.model, 'gen_ai.usage.input_tokens': 1000, 'gen_ai.usage.output_tokens': 500, 'liame.ai.task': task });
    const noSpan = JSON.stringify([span.attributes, span.events, span.status]);
    expect(semDado(noSpan)).toEqual([]);
    expect(noSpan).not.toContain('PIZZA10');
    expect((await usos(d.tenantId, task))[0]!.trace_id).toBe(span.spanContext().traceId);
  });

  it('A3-6: com a flag desligada nada é chamado nem gravado; sem rota ativa, também não', async () => {
    const desligada = await dono('Sem IA', false);
    const m = await modelo(responde('não deveria responder'));
    const task = await rota(m);
    expect(await falha(gateway().generate(pedido(desligada, task)))).toBe('desligada');

    const ligada = await dono();
    expect(await falha(gateway().generate(pedido(ligada, `${RODADA}_sem_rota`)))).toBe('sem-rota');
    await ownerQuery(`insert into liame.ai_model_route (id, task, version, status, purpose, provider, model, max_output_tokens, max_cost_usd_micros, created_by)
                      values (gen_random_uuid(), $1, 1, 'rascunho', 'analise', 'teste', $2, 1000, 1000, 'testes')`, [`${RODADA}_rascunho`, m.model]);
    expect(await falha(gateway().generate(pedido(ligada, `${RODADA}_rascunho`)))).toBe('sem-rota');

    // Entrada grande demais não chega ao modelo: um pedido só não pode passar do teto do dia.
    const enorme = pedido(ligada, task, { messages: [{ role: 'user', content: 'x'.repeat(ENTRADA_MAXIMA) }] });
    expect(await falha(gateway().generate(enorme))).toBe('entrada-grande');

    expect(m.mock.doGenerateCalls).toHaveLength(0);
    const [n] = await ownerQuery<{ n: string }>(`select count(*)::text as n from liame.ai_usage where tenant_id = any($1::uuid[])`, [[desligada.tenantId, ligada.tenantId]]);
    expect(n!.n).toBe('0');
  });

  it('A3-9: a parada trava a IA (a da empresa e a do provider `ai`, da distribuição) e, desligada, libera', async () => {
    const d = await dono();
    const m = await modelo(responde('ok'));
    const task = await rota(m);
    const conferida = vi.spyOn(switches, 'check');
    const on = await api.call('POST', '/v1/kill-switches', { cookie: d.cookie, body: { level: 'tenant', reason: 'gasto estranho' } });
    expect(on.status).toBe(201);
    expect(await falha(gateway().generate(pedido(d, task)))).toBe('travada');
    expect(m.mock.doGenerateCalls).toHaveLength(0);
    // O alvo conferido é o provider `ai`: a trava da distribuição para o fornecedor inteiro pega por aqui.
    expect(conferida).toHaveBeenLastCalledWith(expect.anything(), { tenantId: d.tenantId, provider: 'ai', brandId: null });
    conferida.mockRestore();

    expect((await api.call('DELETE', `/v1/kill-switches/${on.body.id}`, { cookie: d.cookie })).status).toBe(204);
    expect((await gateway().generate(pedido(d, task))).text).toBe('ok');
  });

  it('D-A3-3: perto do teto vai para o modelo econômico; no teto, barra e registra; outra empresa não é afetada', async () => {
    const [a, b] = [await dono('Empresa A'), await dono('Empresa B')];
    const principal = await modelo(responde('resposta do principal'));
    const economico = await modelo(responde('resposta do econômico'), true);
    const task = await rota(principal, { economico });
    // Teto de A: US$ 0,10 por dia (o padrão da configuração vale para B).
    await ownerQuery(`insert into liame.ai_budget (tenant_id, daily_usd_micros, monthly_usd_micros, set_by, reason) values ($1, 100000, 1000000, 'testes', 'teste do teto')`, [a.tenantId]);

    await gastar(a.tenantId, 66_000);
    // 66% → modelo principal (US$ 0,014) → 80%.
    expect(await gateway().generate(pedido(a, task))).toMatchObject({ servedBy: 'principal', costUsdMicros: 14_000 });
    // 80% → econômico (US$ 0,0035) → 83,5%.
    expect(await gateway().generate(pedido(a, task))).toMatchObject({ servedBy: 'economico', model: economico.model, text: 'resposta do econômico', costUsdMicros: 3_500 });
    await gastar(a.tenantId, 16_500);
    // 100% → nada é chamado; fica o registro do pedido barrado, sem modelo e sem custo. O erro diz qual teto barrou.
    expect(await erro(gateway().generate(pedido(a, task)))).toMatchObject({ code: 'teto', detalhe: { teto: 'dia' } });
    expect(principal.mock.doGenerateCalls).toHaveLength(1);
    expect(economico.mock.doGenerateCalls).toHaveLength(1);
    expect((await usos(a.tenantId, task)).map((u) => [u.outcome, u.served_by, u.model === null, u.cost_usd_micros])).toEqual([
      ['ok', 'principal', false, 14_000],
      ['ok', 'economico', false, 3_500],
      ['teto', null, true, 0],
    ]);

    // O gasto de A não conta para B.
    expect(await gateway().generate(pedido(b, task))).toMatchObject({ servedBy: 'principal' });
    // Rota sem modelo econômico: perto do teto segue no principal, até barrar.
    const semEconomico = await rota(principal);
    await ownerQuery(`update liame.ai_budget set daily_usd_micros = 120000 where tenant_id = $1`, [a.tenantId]);
    expect(await gateway().generate(pedido(a, semEconomico))).toMatchObject({ servedBy: 'principal' });
    // Com o do mês também cheio, é ele que a tela mostra (a IA volta no mês que vem, não amanhã).
    await ownerQuery(`update liame.ai_budget set daily_usd_micros = 100000, monthly_usd_micros = 100000 where tenant_id = $1`, [a.tenantId]);
    expect(await erro(gateway().generate(pedido(a, semEconomico)))).toMatchObject({ code: 'teto', detalhe: { teto: 'mes' } });
  });

  it('limite por pessoa: passou das chamadas da hora, barra só ela; a rotina do sistema segue', async () => {
    const d = await dono();
    const m = await modelo(responde('ok'));
    const task = await rota(m);
    const g = gateway({ userHourlyCalls: 2 });
    await g.generate(pedido(d, task));
    await g.generate(pedido(d, task));
    const barrado = (await erro(g.generate(pedido(d, task)))) as AiError;
    expect(barrado).toMatchObject({ code: 'limite-usuario' });
    // O erro diz quando a pessoa volta a ser atendida: uma hora depois da chamada que completou a conta.
    const [primeira] = await ownerQuery<{ em: Date }>(`select occurred_at as em from liame.ai_usage where tenant_id = $1 and task = $2 and model is not null order by occurred_at limit 1`, [d.tenantId, task]);
    expect(barrado.detalhe.voltaEm?.getTime()).toBe(new Date(primeira!.em).getTime() + 3_600_000);
    expect(m.mock.doGenerateCalls).toHaveLength(2);
    expect((await usos(d.tenantId, task)).map((u) => u.outcome)).toEqual(['ok', 'ok', 'limite_usuario']);
    expect((await g.generate(pedido(d, task, { userId: null }))).text).toBe('ok');
  });

  it('A3-6: o principal falha e a reserva DA ROTA responde; sem ninguém, indisponível, com tudo registrado', async () => {
    const d = await dono();
    const principal = await modelo(recusa(400));
    const reserva = await modelo(responde('resposta da reserva'));
    const task = await rota(principal, { reserva: [reserva] });
    const r = await gateway().generate(pedido(d, task));
    expect(r).toMatchObject({ servedBy: 'reserva', model: reserva.model, text: 'resposta da reserva', costUsdMicros: 14_000 });
    // Quem respondeu foi a reserva: a tentativa que falhou fica registrada, sem ser a resposta.
    expect((await usos(d.tenantId, task)).map((u) => [u.model, u.served_by, u.outcome, u.error_code, u.cost_usd_micros, u.answered])).toEqual([
      [principal.model, 'principal', 'erro', 'http_400', 0, false],
      [reserva.model, 'reserva', 'ok', null, 14_000, true],
    ]);

    // Fornecedor fora do ar, sem credencial e sem preço: quem chama recebe um só erro e cai no caminho sem IA.
    const semPreco = `${RODADA}_sem_preco`;
    modelos.porChave.set(`teste/${semPreco}`, responde('não pode rodar: não há como medir o custo'));
    const fora = await rota(principal, { reserva: [{ provider: 'teste', model: `${RODADA}_sem_credencial` }, { provider: 'teste', model: semPreco }] });
    expect(await falha(gateway().generate(pedido(d, fora)))).toBe('indisponivel');
    const linhas = await usos(d.tenantId, fora);
    expect(linhas.map((u) => [u.outcome, u.error_code, u.cost_usd_micros])).toEqual([['erro', 'http_400', 0], ['erro', 'sem_credencial', 0], ['erro', 'sem_preco', 0]]);
    expect(linhas.some((u) => u.answered)).toBe(false);
    expect(modelos.porChave.get(`teste/${semPreco}`)!.doGenerateCalls).toHaveLength(0);
    const [guardado] = await ownerQuery<{ response: unknown; request: { messages: unknown[] } }>(`select request, response from liame.ai_exchange where usage_id = $1`, [linhas[2]!.id]);
    expect(guardado).toMatchObject({ response: null, request: { messages: [{ role: 'user' }] } });
  });

  it('o prazo da rota corta a chamada que não volta', async () => {
    const d = await dono();
    const lento = await modelo(
      new MockLanguageModelV4({
        doGenerate: ({ abortSignal }) => new Promise((_, reject) => abortSignal!.addEventListener('abort', () => reject(abortSignal!.reason), { once: true })),
      }),
    );
    const task = await rota(lento, { timeoutMs: 1000 });
    const inicio = Date.now();
    expect(await falha(gateway().generate(pedido(d, task)))).toBe('indisponivel');
    expect(Date.now() - inicio).toBeLessThan(10_000);
    expect((await usos(d.tenantId, task)).map((u) => [u.outcome, u.error_code])).toEqual([['erro', 'tempo_esgotado']]);
  });

  it('resposta estruturada: devolve o objeto no formato pedido; fora do formato é falha, e o que foi gerado é cobrado', async () => {
    const d = await dono();
    const Explicacao = z.object({ motivos: z.array(z.string()).min(1), risco: z.enum(['baixo', 'medio', 'alto']) });
    const certo = await modelo(responde(JSON.stringify({ motivos: ['investimento subiu 20%', 'fale com ze@loja.com'], risco: 'medio' })));
    const task = await rota(certo);
    const r = await gateway().structured({ ...pedido(d, task), schema: Explicacao });
    expect(r.object).toEqual({ motivos: ['investimento subiu 20%', 'fale com [email]'], risco: 'medio' });
    const [guardado] = await ownerQuery<{ response: unknown }>(`select response from liame.ai_exchange where usage_id = $1`, [r.usageId]);
    expect(guardado!.response).toEqual({ object: { motivos: ['investimento subiu 20%', 'fale com [email]'], risco: 'medio' } });

    const errado = await modelo(responde(JSON.stringify({ risco: 'gigante' })));
    const outra = await rota(errado);
    const invalida = await erro(gateway().structured({ ...pedido(d, outra), schema: Explicacao }));
    // Fora do formato não é a resposta cortada: o detalhe não a marca, e o custo do que foi gerado vai junto.
    expect(invalida).toMatchObject({ code: 'indisponivel', detalhe: { custoUsdMicros: 14_000 } });
    expect((invalida as AiError).detalhe.cortada).toBeUndefined();
    expect((await usos(d.tenantId, outra)).map((u) => [u.outcome, u.error_code, u.cost_usd_micros])).toEqual([['erro', 'resposta_invalida', 14_000]]);
  });

  it('a resposta cortada pelo limite de saída (o motivo de parada, não o formato): resposta_cortada no uso, e o erro marcado com o custo', async () => {
    const d = await dono();
    const Plano = z.object({ resumo: z.string(), itens: z.array(z.object({ dia: z.string() })) });
    // O fornecedor parou no limite de saída (`max_tokens` na Anthropic): o JSON ficou aberto no meio do item.
    const cortado = await modelo(
      new MockLanguageModelV4({
        doGenerate: async () => ({
          content: [{ type: 'text' as const, text: '{"resumo": "Quatro semanas de posts", "itens": [{"dia": "2026-12-04"}, {"dia": "2026-12-0' }],
          finishReason: { unified: 'length' as const, raw: 'max_tokens' },
          usage: uso(1000, 4000),
          warnings: [],
        }),
      }),
    );
    const task = await rota(cortado);
    const e = await erro(gateway().structured({ ...pedido(d, task), schema: Plano }));
    // Para quem não olha o detalhe, continua o `indisponivel` de sempre; quem pode pedir menos sabe que foi o corte.
    expect(e).toMatchObject({ code: 'indisponivel', detalhe: { cortada: true, custoUsdMicros: 84_000 } });
    expect((await usos(d.tenantId, task)).map((u) => [u.outcome, u.error_code, u.output_tokens, u.cost_usd_micros, u.answered])).toEqual([['erro', 'resposta_cortada', 4000, 84_000, false]]);
  });

  it('isolamento: outra empresa não vê o uso nem o conteúdo; a aplicação não altera o uso nem define o próprio teto', async () => {
    const [a, b] = [await dono('Empresa A'), await dono('Empresa B')];
    const m = await modelo(responde('ok'));
    const task = await rota(m);
    const r = await gateway().generate(pedido(a, task));
    const ver = (quem: Dono, tabela: 'ai_usage' | 'ai_exchange') =>
      withContext(database.db, { tenantId: quem.tenantId, userId: quem.userId }, async (tx) => Number((await tx.execute<{ n: string }>(sql`select count(*)::text as n from ${sql.raw(`liame.${tabela}`)}`)).rows[0]!.n));
    expect([await ver(a, 'ai_usage'), await ver(a, 'ai_exchange')]).toEqual([1, 1]);
    expect([await ver(b, 'ai_usage'), await ver(b, 'ai_exchange')]).toEqual([0, 0]);

    const comoA = <T>(fn: Parameters<typeof withContext<T>>[2]) => withContext(database.db, { tenantId: a.tenantId, userId: a.userId }, fn);
    await expect(comoA((tx) => tx.execute(sql`update liame.ai_usage set cost_usd_micros = 0 where id = ${r.usageId}`))).rejects.toMatchObject({ cause: expect.objectContaining({ code: '42501' }) });
    await expect(comoA((tx) => tx.execute(sql`delete from liame.ai_usage where id = ${r.usageId}`))).rejects.toMatchObject({ cause: expect.objectContaining({ code: '42501' }) });
    await expect(
      comoA((tx) => tx.execute(sql`insert into liame.ai_budget (tenant_id, daily_usd_micros, monthly_usd_micros, set_by) values (${a.tenantId}, 999999999, 999999999, 'a propria empresa')`)),
    ).rejects.toMatchObject({ cause: expect.objectContaining({ code: '42501' }) });
    // O conteúdo só sai pelo expurgo (escopo de sistema): a empresa não apaga o que serve para investigar abuso.
    expect((await comoA((tx) => tx.execute(sql`delete from liame.ai_exchange where usage_id = ${r.usageId} returning usage_id`))).rows).toEqual([]);
  });

  // ------------------------------------------------------------------ laço com ferramentas (I2)

  const rodada = (content: Array<{ type: 'text'; text: string } | { type: 'tool-call'; toolCallId: string; toolName: string; input: string }>) => ({
    content,
    finishReason: { unified: content.some((c) => c.type === 'tool-call') ? ('tool-calls' as const) : ('stop' as const), raw: undefined },
    usage: uso(1000, 500),
    warnings: [],
  });
  const pede = (toolName: string, input: unknown = {}, toolCallId = `chamada-${randomBytes(3).toString('hex')}`) => rodada([{ type: 'tool-call', toolCallId, toolName, input: JSON.stringify(input) }]);
  const diz = (text: string) => rodada([{ type: 'text', text }]);
  const roteiro = (...passos: Array<ReturnType<typeof rodada>>) => new MockLanguageModelV4({ doGenerate: passos });
  const ferramentaDeTeste = (executar: FerramentaIa['executar'], name = 'ler_teste'): FerramentaIa => ({ name, description: 'Lê um dado de teste.', input: z.strictObject({ marca: z.string().optional() }), executar });

  it('A3-4: o modelo pede uma leitura, o código executa com a permissão e a empresa da pessoa, e cada rodada é registrada', async () => {
    const [a, b] = [await dono('Empresa A'), await dono('Empresa B')];
    const marcaA = (await api.call('GET', '/v1/brands', { cookie: a.cookie })).body.items[0].id as string;
    await ownerQuery(
      `insert into liame.connected_account (id, tenant_id, brand_id, provider, external_id, name, currency, timezone)
       values (gen_random_uuid(), $1, $2, 'meta_ads', 'act_' || $3, 'Conta da Pizzaria A', 'BRL', 'America/Sao_Paulo')`,
      [a.tenantId, marcaA, Math.floor(Math.random() * 1e9).toString()],
    );
    const leituras = api.app.get(FerramentasDeLeitura);
    const m = await modelo(roteiro(pede('fontes_frescor', { brand_id: marcaA }), diz('A conta da Meta nunca foi lida.'), pede('fontes_frescor', { brand_id: marcaA }), diz('Não há contas.')));
    const task = await rota(m);

    // A pessoa tem `contas.ver` e não tem `campanhas.ver`: só a leitura das contas é oferecida ao modelo.
    const ferramentas = leituras.paraPedido({ tenantId: a.tenantId, userId: a.userId, permissions: new Set(['contas.ver']) });
    expect(ferramentas.map((f) => f.name)).toEqual(['fontes_frescor']);
    const r = await gateway().agent({ ...pedido(a, task), ferramentas });
    expect(r).toMatchObject({ text: 'A conta da Meta nunca foi lida.', rodadas: 2, ferramentas: [{ name: 'fontes_frescor', ok: true }], costUsdMicros: 28_000, finishReason: 'stop' });
    expect(m.mock.doGenerateCalls[0]!.tools?.map((t) => t.name)).toEqual(['fontes_frescor']);
    // A segunda rodada recebeu o resultado da ferramenta, com a conta DA EMPRESA A.
    const segunda = JSON.stringify(m.mock.doGenerateCalls[1]!.prompt);
    expect(segunda).toContain('Conta da Pizzaria A');
    expect(segunda).toContain('nunca leu');
    const linhas = await ownerQuery<{ id: string; tool_calls: number; tool_failures: number; cost_usd_micros: number; answered: boolean }>(
      `select id, tool_calls, tool_failures, cost_usd_micros::int, answered from liame.ai_usage where tenant_id = $1 and task = $2 order by occurred_at, id`,
      [a.tenantId, task],
    );
    // Duas chamadas, uma resposta: a rodada da leitura custa e fica registrada; quem respondeu foi a segunda.
    expect(linhas.map((l) => [l.tool_calls, l.tool_failures, l.cost_usd_micros, l.answered])).toEqual([[1, 0, 14_000, false], [0, 0, 14_000, true]]);
    expect(linhas[1]!.id).toBe(r.usageId);
    const [guardado] = await ownerQuery<{ response: unknown }>(`select response from liame.ai_exchange where usage_id = $1`, [r.usageId]);
    expect(guardado!.response).toEqual({ text: 'A conta da Meta nunca foi lida.', tools: [{ name: 'fontes_frescor', ok: true }] });

    // A empresa B pede a marca da A: o banco não entrega, e nada da A chega ao modelo.
    const deB = leituras.paraPedido({ tenantId: b.tenantId, userId: b.userId, permissions: new Set(['contas.ver', 'campanhas.ver']) });
    expect(deB.map((f) => f.name)).toEqual(['fontes_frescor', 'atencao_avisos', 'midia_entrega']);
    await gateway().agent({ ...pedido(b, task), ferramentas: deB });
    const paraB = JSON.stringify(m.mock.doGenerateCalls[3]!.prompt);
    expect(paraB).not.toContain('Conta da Pizzaria A');
    expect(paraB).toContain('"contas":[]');
  });

  it('ferramenta que falha vira um aviso curto para o modelo, a saída volta sem dado pessoal, e o laço segue', async () => {
    const d = await dono();
    const m = await modelo(
      roteiro(pede('ler_teste'), rodada([{ type: 'tool-call', toolCallId: 'c2', toolName: 'quebra', input: '{}' }, { type: 'tool-call', toolCallId: 'c3', toolName: 'recusa', input: '{}' }]), pede('gigante'), diz('Pronto.')),
    );
    const task = await rota(m);
    const r = await gateway().agent({
      ...pedido(d, task),
      ferramentas: [
        ferramentaDeTeste(async () => ({ ok: true, valor: { contato: 'fale com dono@loja.com', pedidos: '38 pedidos' } })),
        ferramentaDeTeste(async () => {
          throw new Error('erro interno com detalhe que o modelo não precisa ver');
        }, 'quebra'),
        ferramentaDeTeste(async () => ({ ok: false, erro: 'Marca não encontrada nesta empresa.' }), 'recusa'),
        // Saída maior que o máximo: não volta ao modelo (ela seria entrada paga da rodada seguinte).
        ferramentaDeTeste(async () => ({ ok: true, valor: { linhas: 'linha repetida '.repeat(SAIDA_DA_FERRAMENTA_MAXIMA / 10) } }), 'gigante'),
      ],
    });
    expect(r).toMatchObject({
      text: 'Pronto.',
      rodadas: 4,
      ferramentas: [{ name: 'ler_teste', ok: true }, { name: 'quebra', ok: false }, { name: 'recusa', ok: false }, { name: 'gigante', ok: false }],
    });
    const quarta = JSON.stringify(m.mock.doGenerateCalls[3]!.prompt);
    expect(quarta).toContain('O resultado é grande demais');
    expect(quarta).not.toContain('linha repetida linha repetida');
    const [segunda, terceira] = [JSON.stringify(m.mock.doGenerateCalls[1]!.prompt), JSON.stringify(m.mock.doGenerateCalls[2]!.prompt)];
    expect(segunda).toContain('fale com [email]');
    expect(segunda).toContain('38 pedidos');
    expect(terceira).toContain('Não foi possível ler agora.');
    expect(terceira).toContain('Marca não encontrada nesta empresa.');
    expect(terceira).not.toContain('erro interno');
    expect((await ownerQuery<{ c: number; f: number }>(`select tool_calls as c, tool_failures as f from liame.ai_usage where tenant_id = $1 and task = $2 order by occurred_at, id`, [d.tenantId, task])).map((l) => [l.c, l.f])).toEqual([[1, 0], [2, 2], [1, 1], [0, 0]]);
  });

  it('cache de prompt: no laço da Anthropic as instruções levam o ponto de cache, o contexto vai depois, e o lido e o escrito entram no custo; na chamada única, nada de cache', async () => {
    const d = await dono();
    // O Sonnet 5.5 da tabela publicada (migration 0028, com a leitura do cache da 0083), por milhão: US$ 2 de entrada,
    // US$ 10 de saída, US$ 0,10 de cache lido (0,05× a entrada, desde 28/10/2026) e US$ 2,50 de cache escrito (5 minutos).
    const passo = (content: ReturnType<typeof rodada>['content'], usage: ReturnType<typeof uso>) => ({ ...rodada(content), usage });
    const mock = new MockLanguageModelV4({
      doGenerate: [
        // 1ª rodada: escreve o começo do pedido no cache e pede a leitura.
        passo([{ type: 'tool-call', toolCallId: 'c1', toolName: 'ler_teste', input: '{}' }], uso(4, 60, 0, 9000)),
        // 2ª rodada: relê o começo e escreve só o que entrou depois (a chamada da ferramenta e o resultado).
        passo([{ type: 'text', text: 'Foram 38 pedidos.' }], uso(2, 60, 9000, 300)),
        // A chamada única, sem ferramenta.
        passo([{ type: 'text', text: 'ok' }], uso(1000, 500)),
      ],
    });
    modelos.porChave.set('anthropic/claude-sonnet-5-5', mock);
    const task = await rota({ provider: 'anthropic', model: 'claude-sonnet-5-5' }, { effort: 'low' });
    const comContexto = { instructions: 'INSTRUÇÕES DA TAREFA', context: 'Hoje é 04/10/2026. Marca: Pizzaria da IA.' };

    const r = await gateway({ inferenceGeo: 'us' }).agent({
      ...pedido(d, task, comContexto),
      ferramentas: [ferramentaDeTeste(async () => ({ ok: true, valor: { pedidos: '38' } }))],
    });
    expect(r).toMatchObject({ text: 'Foram 38 pedidos.', rodadas: 2, costUsdMicros: 27_899 });
    const PONTO = { anthropic: { cacheControl: { type: 'ephemeral' } } };
    for (const chamada of mock.doGenerateCalls.slice(0, 2)) {
      // O ponto automático, no fim do pedido, anda com a conversa: a rodada seguinte relê o que esta escreveu.
      expect(chamada.providerOptions).toEqual({ anthropic: { inferenceGeo: 'us', effort: 'low', cacheControl: { type: 'ephemeral' } } });
      // As instruções com o ponto de cache; o contexto do pedido, depois dele.
      expect(chamada.prompt.filter((p) => p.role === 'system')).toEqual([
        { role: 'system', content: 'INSTRUÇÕES DA TAREFA', providerOptions: PONTO },
        { role: 'system', content: 'Hoje é 04/10/2026. Marca: Pizzaria da IA.' },
      ]);
    }
    // O custo conta o cache: escrever sai a 1,25× a entrada e ler, a 0,05× (o Sonnet 5.5 desde 28/10/2026; antes,
    // 0,1×, e a 2ª rodada dava 3.470). As mesmas duas rodadas sem cache dariam 41.594.
    expect((await usos(d.tenantId, task)).map((u) => [u.input_tokens, u.cache_read_tokens, u.cache_write_tokens, u.cost_usd_micros])).toEqual([
      [4, 0, 9000, 25_419],
      [2, 9000, 300, 2_480],
    ]);
    const [guardado] = await ownerQuery<{ request: { instructions: string; context: string } }>(`select request from liame.ai_exchange where usage_id = $1`, [r.usageId]);
    expect(guardado!.request).toMatchObject(comContexto);

    // Na chamada única não há rodada seguinte para reler: sem a opção, e as instruções e o contexto vão num texto só.
    await gateway({ inferenceGeo: 'us' }).generate(pedido(d, task, comContexto));
    const unica = mock.doGenerateCalls[2]!;
    expect(unica.providerOptions).toEqual({ anthropic: { inferenceGeo: 'us', effort: 'low' } });
    expect(unica.prompt.filter((p) => p.role === 'system')).toEqual([{ role: 'system', content: 'INSTRUÇÕES DA TAREFA\n\nHoje é 04/10/2026. Marca: Pizzaria da IA.' }]);
    modelos.porChave.delete('anthropic/claude-sonnet-5-5');
  });

  it('A3-9: o laço para no limite de rodadas e no teto da empresa, com tudo registrado', async () => {
    const d = await dono();
    const insistente = () => roteiro(...Array.from({ length: 8 }, () => pede('ler_teste')));
    const ferramentas = [ferramentaDeTeste(async () => ({ ok: true, valor: { ok: true } }))];

    const m = await modelo(insistente());
    const task = await rota(m, { maxCost: 1_000_000 });
    expect(await falha(gateway().agent({ ...pedido(d, task), ferramentas, maxRodadas: 3 }))).toBe('indisponivel');
    expect(m.mock.doGenerateCalls).toHaveLength(3);
    const linhas = await usos(d.tenantId, task);
    // As três rodadas foram atendidas, e nenhuma respondeu: o laço parou antes da resposta.
    expect(linhas.map((u) => [u.outcome, u.answered])).toEqual([['ok', false], ['ok', false], ['ok', false]]);
    const [guardado] = await ownerQuery<{ response: { stopped: string; tools: unknown[] } }>(`select response from liame.ai_exchange where usage_id = $1`, [linhas[2]!.id]);
    expect(guardado!.response).toMatchObject({ stopped: 'rodadas' });
    expect(guardado!.response.tools).toHaveLength(3);

    // Teto de US$ 0,06 no dia: o que este pedido já gastou conta a cada rodada (3 × US$ 0,014 já gastos + 2 rodadas).
    await ownerQuery(`insert into liame.ai_budget (tenant_id, daily_usd_micros, monthly_usd_micros, set_by) values ($1, 60000, 1000000, 'testes')`, [d.tenantId]);
    const outro = await modelo(insistente());
    const outra = await rota(outro, { maxCost: 1_000_000 });
    expect(await falha(gateway().agent({ ...pedido(d, outra), ferramentas }))).toBe('teto');
    expect(outro.mock.doGenerateCalls).toHaveLength(2);

    // Teto de custo da própria rota (US$ 0,02 por pedido): para na rodada em que passa dele.
    const [e, cara] = [await dono(), await modelo(insistente())];
    const curta = await rota(cara, { maxCost: 20_000 });
    expect(await falha(gateway().agent({ ...pedido(e, curta), ferramentas }))).toBe('indisponivel');
    expect(cara.mock.doGenerateCalls).toHaveLength(2);
  });

  it('I10: com ferramentas e schema, a resposta final vem no formato; cada ferramenta avisa o começo e o fim; "Parar" impede a rodada seguinte', async () => {
    const d = await dono();
    const Formato = z.strictObject({ blocos: z.array(z.string()) });
    const m = await modelo(roteiro(pede('ler_teste', {}, 'c1'), diz(JSON.stringify({ blocos: ['Pronto: 38 pedidos.'] }))));
    const task = await rota(m);
    const passos: unknown[] = [];
    const r = await gateway().agent({
      ...pedido(d, task),
      schema: Formato,
      ferramentas: [ferramentaDeTeste(async () => ({ ok: true, valor: { pedidos: '38 pedidos' } }))],
      aoUsarFerramenta: (p) => {
        passos.push(p);
        // Erro em quem escuta os passos não derruba o laço.
        throw new Error('a tela caiu');
      },
    });
    expect(r).toMatchObject({ object: { blocos: ['Pronto: 38 pedidos.'] }, text: '', rodadas: 2, ferramentas: [{ name: 'ler_teste', ok: true }] });
    expect(passos).toEqual([
      { id: 'c1', nome: 'ler_teste', input: {}, fase: 'inicio' },
      { id: 'c1', nome: 'ler_teste', input: {}, fase: 'fim', ok: true },
    ]);
    const [guardado] = await ownerQuery<{ response: unknown }>(`select response from liame.ai_exchange where usage_id = $1`, [r.usageId]);
    expect(guardado!.response).toEqual({ object: { blocos: ['Pronto: 38 pedidos.'] }, tools: [{ name: 'ler_teste', ok: true }] });

    // Parou antes de começar: nada é chamado nem registrado.
    const parado = new AbortController();
    parado.abort();
    const antes = (await usos(d.tenantId, task)).length;
    expect(await falha(gateway().agent({ ...pedido(d, task), ferramentas: [], parar: parado.signal }))).toBe('parada');
    expect(await usos(d.tenantId, task)).toHaveLength(antes);

    // Parou durante a primeira rodada: a ferramenta pedida não roda, a rodada seguinte não começa e o uso fica registrado.
    const meio = new AbortController();
    const rodou = vi.fn(async () => ({ ok: true as const, valor: { ok: true } }));
    const insistente = await modelo(
      new MockLanguageModelV4({
        doGenerate: async () => {
          meio.abort();
          return pede('ler_teste', {}, 'c2');
        },
      }),
    );
    const outra = await rota(insistente);
    expect(await falha(gateway().agent({ ...pedido(d, outra), ferramentas: [ferramentaDeTeste(rodou)], parar: meio.signal }))).toBe('parada');
    expect(rodou).not.toHaveBeenCalled();
    expect(insistente.mock.doGenerateCalls).toHaveLength(1);
    const linhas = await usos(d.tenantId, outra);
    expect(linhas.map((u) => u.outcome)).toEqual(['ok']);
    const [parada] = await ownerQuery<{ response: { stopped: string } }>(`select response from liame.ai_exchange where usage_id = $1`, [linhas[0]!.id]);
    expect(parada!.response).toMatchObject({ stopped: 'pessoa' });
  });

  it('o conteúdo sai em 30 dias e fica só o registro técnico do uso', async () => {
    const d = await dono();
    const m = await modelo(responde('ok'));
    const task = await rota(m);
    const g = gateway();
    const [antigo, recente] = [await g.generate(pedido(d, task)), await g.generate(pedido(d, task))];
    await ownerQuery(`update liame.ai_exchange set created_at = now() - interval '31 days' where usage_id = $1`, [antigo.usageId]);

    const purge = new LifecyclePurgeService(database, api.app.get(VaultService), api.app.get(Mailer));
    expect(await purge.purgeRetention({ tenantIds: [d.tenantId], userIds: [d.userId] })).toMatchObject({ conteudo_ia: 1 });
    const sobrou = await ownerQuery<{ usage_id: string }>(`select usage_id from liame.ai_exchange where tenant_id = $1`, [d.tenantId]);
    expect(sobrou.map((x) => x.usage_id)).toEqual([recente.usageId]);
    expect(await usos(d.tenantId, task)).toHaveLength(2);
  });

  it('D-A6-82: a imagem só vai na tarefa da lista, como imagem JPEG, e não fica guardada; fora da lista ou acima do teto, nada é chamado', async () => {
    const d = await dono();
    const m = await modelo(responde('ok'));
    // Um JPEG de 768 × 432 (o SOI e o SOF0 com as medidas): o gateway lê as medidas do próprio arquivo.
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0xb0, 0x03, 0x00, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9]);
    const comImagens = (task: string, n = 1): GenerateRequest =>
      pedido(d, task, {
        messages: [{ role: 'user', content: [{ tipo: 'texto', texto: 'Escolha os cortes de 21 99876-5432.' }, ...Array.from({ length: n }, () => ({ tipo: 'imagem' as const, jpeg }))] }],
      });
    // A tarefa fora da lista: recusada antes de qualquer chamada.
    const outra = await rota(m);
    await expect(gateway().generate(comImagens(outra))).rejects.toMatchObject({ code: 'entrada-grande' });
    expect(m.mock.doGenerateCalls).toHaveLength(0);
    // A tarefa da lista: a imagem chega ao modelo como JPEG, e o texto ao lado dela passa pela limpeza.
    // A rota da tarefa da lista é compartilhada com a spec dos cortes (`rotaCompartilhada`): o mesmo nome de modelo, e
    // nenhum arquivo aposenta a do outro (no CI os arquivos rodam juntos); aqui o nome aponta para o simulado deste caso.
    const task = 'social_cortes';
    await rotaCompartilhada(modelos, task, m.mock);
    const r = await gateway().generate(comImagens(task));
    const enviado = JSON.stringify(m.mock.doGenerateCalls[0]!.prompt);
    expect(enviado).toContain('image/jpeg');
    expect(enviado).toContain('Escolha os cortes de [telefone].');
    // O que fica guardado (30 dias): só os bytes e o resumo da imagem, nunca ela.
    const [guardado] = await ownerQuery<{ request: unknown }>(`select request from liame.ai_exchange where usage_id = $1`, [r.usageId]);
    const texto = JSON.stringify(guardado!.request);
    expect(texto).toContain(`"bytes":${jpeg.byteLength}`);
    // O custo é o do uso que o fornecedor devolve (o modelo simulado diz 1.000 tokens de entrada), sem reserva antes.
    expect((await usos(d.tenantId, task)).at(-1)).toMatchObject({ input_tokens: 1000, outcome: 'ok' });
    expect(texto).toMatch(/"sha256":"[0-9a-f]{64}"/);
    expect(texto).not.toContain('"0":255');
    // Acima de 16 imagens, ou o que não é JPEG: recusado antes de chamar.
    const chamadas = m.mock.doGenerateCalls.length;
    await expect(gateway().generate(comImagens(task, 17))).rejects.toMatchObject({ code: 'entrada-grande' });
    await expect(
      gateway().generate(pedido(d, task, { messages: [{ role: 'user', content: [{ tipo: 'imagem', jpeg: Uint8Array.from([0x89, 0x50, 0x4e, 0x47]) }] }] })),
    ).rejects.toMatchObject({ code: 'entrada-grande' });
    expect(m.mock.doGenerateCalls).toHaveLength(chamadas);
  });
});
