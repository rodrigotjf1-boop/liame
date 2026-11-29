import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import type { ContentDatesResponse, ContentInstagramXrayResponse, ContentProductsResponse } from '@liame/contracts';
import { type Database, runMigrations } from '@liame/database';
import { MockLanguageModelV4 } from 'ai/test';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TAREFA_ESTRATEGISTA_CONTEUDO } from '../../src/ai/estrategista/conteudo.js';
import { PROMPT_ESTRATEGISTA_CONTEUDO } from '../../src/ai/estrategista/prompt.js';
import { AiGateway } from '../../src/ai/gateway.js';
import { ModelosIa } from '../../src/ai/modelos.js';
import { APP_CONFIG } from '../../src/config.js';
import type { ConteudoService } from '../../src/conteudo/conteudo.service.js';
import { DATABASE } from '../../src/database/database.module.js';
import { FlagService } from '../../src/flags/flag.service.js';
import { diasAntes } from '../../src/regiao/demanda.js';
import { diaEmBrasilia } from '../../src/regiao/semana.js';
import { MENSAGEM_DA_TROCA_RECUSADA, MENSAGEM_DA_TROCA_VENCIDA, MENSAGEM_DAS_RECUSAS, MENSAGEM_DO_PRAZO, PlanoDeConteudoLoop, TENTATIVAS_DO_PLANO } from '../../src/worker/plano-de-conteudo-loop.js';
import { PlanoDeConteudoEstrategista } from '../../src/worker/plano-de-conteudo.service.js';
import { enableMfa, ownerQuery, resetIpRateLimits, signupAndLogin, startApi, type TestApi } from '../helpers/api.js';
import { ligarIa, ModelosDeTeste, rotaCompartilhada, uso } from '../helpers/ia.js';
import { ligarFlagDaEmpresa } from '../helpers/meta-de-mentira.js';
import { hasDb, OWNER_URL } from './env.js';

// O Estrategista monta o calendário do plano de conteúdo (PC5, parte 2), contra Postgres, com o modelo simulado: a fila
// reserva o plano `montando`, chama o modelo só com a flag `ia`, confere o calendário e grava os itens (o plano passa a
// `proposto`, com o resumo, o custo e a auditoria do agente); o calendário recusado conta tentativa e, na quinta, o plano
// falha com o motivo; sem IA ou sem a primeira leitura do Instagram, volta sem contar; sem o Instagram, falha de vez; e o
// plano parado em `montando` depois do primeiro dia falha. O raio-x, o ranking e as datas vêm de um serviço de mentira
// (as rotas deles têm os testes próprios).

const AGORA = new Date();
const HOJE = diaEmBrasilia(AGORA);
const depois = (n: number) => diasAntes(HOJE, -n);

type Dono = { cookie: string; tenantId: string; userId: string; brandId: string };

describe.skipIf(!hasDb)('Plano de conteúdo: o Estrategista monta o calendário (PC5, parte 2)', () => {
  let api: TestApi;
  let database: Database;
  let flags: FlagService;
  let modelos: ModelosDeTeste;
  let alvo: { provider: string; model: string };
  let loop: PlanoDeConteudoLoop;
  let comIa: Dono;
  let foto: string;

  // O que o serviço de conteúdo devolve; cada teste muda o que precisa.
  let raio: ContentInstagramXrayResponse;
  const xrayPronto = (brandId: string): ContentInstagramXrayResponse => ({
    brand_id: brandId,
    availability: { status: 'disponivel' },
    reading: { situation: 'lido', read_at: AGORA.toISOString(), next_at: null, metrics_permission: true },
    xray: {
      coverage: { posts: 30, with_metrics: 30, oldest: null, newest: null, first_read_done: true },
      formats: [{ kind: 'foto', posts: 30, test: false, reach_mean: 800, reach_median: 700, views_mean: null, shares_per_1000: 1, saves_per_1000: 2, comments_per_1000: 0.5 }],
      when: { grid: [], weekdays_without_posts: [], gap_days_median: null },
      best: [],
      worst: [],
      trend: { last: { from: HOJE, to: HOJE, posts: 0, reach_mean: null }, previous: { from: HOJE, to: HOJE, posts: 0, reach_mean: null }, still_counting: 0 },
      captions: { length_mean: null, with_question_pct: null, with_call_pct: null, hashtags_mean: null, top_hashtags: [] },
    },
    sales_by_hour: null,
    generated_at: AGORA.toISOString(),
  });
  const conteudo = {
    raioXDoInstagram: async () => raio,
    produtos: async (_q: unknown, brandId: string): Promise<ContentProductsResponse> => ({ brand_id: brandId, unit_id: null, availability: { status: 'sem_regem' }, ranking: null, generated_at: AGORA.toISOString() }),
    datas: async (_q: unknown, q: { brand_id: string; from?: string; to?: string }): Promise<ContentDatesResponse> => ({
      brand_id: q.brand_id,
      unit_id: null,
      availability: { status: 'disponivel' },
      from: q.from ?? HOJE,
      to: q.to ?? HOJE,
      municipality: null,
      pulse_status: 'desligado',
      dates: [],
      trends: [],
      generated_at: AGORA.toISOString(),
    }),
  } as unknown as ConteudoService;

  /** O modelo simulado que responde sempre o corpo dado (2.000 tokens de entrada e 800 de saída). */
  const modeloQueResponde = (corpo: unknown) =>
    new MockLanguageModelV4({
      doGenerate: async () => ({ content: [{ type: 'text' as const, text: JSON.stringify(corpo) }], finishReason: { unified: 'stop' as const, raw: undefined }, usage: uso(2000, 800), warnings: [] }),
    });
  const responder = (corpo: unknown) => {
    const mock = modeloQueResponde(corpo);
    modelos.porChave.set(`${alvo.provider}/${alvo.model}`, mock);
    return mock;
  };
  const enviado = (mock: MockLanguageModelV4) => JSON.stringify(mock.doGenerateCalls[0]?.prompt ?? []);
  const calendario = () => ({
    resumo: 'Uma foto do trio no começo e um Story com a equipe para criar conversa.',
    itens: [
      { dia: depois(1), hora: '18:30', formato: 'foto', pilar: 'produto', metrica: 'salvos', foto: 'F1', foto_a_produzir: null, ideia: 'O trio de perto, com uma pergunta no texto.', chamada: 'Salve para depois.', produto: null, data: null, porque: 'A foto do trio nunca saiu e o objetivo pede salvos.', reels_de_teste: false },
      { dia: depois(2), hora: '12:00', formato: 'story', pilar: 'comunidade', metrica: 'comentarios', foto: null, foto_a_produzir: 'A equipe no balcão, sorrindo', ideia: 'Quem prepara o seu pedido.', chamada: null, produto: null, data: null, porque: 'Stories puxam conversa no objetivo de engajamento.', reels_de_teste: false },
    ],
  });
  const rodar = (d: Dono) => loop.executarLote(5, { tenantIds: [d.tenantId] }, AGORA);
  const pedir = async (d: Dono, o: Record<string, unknown> = {}) => {
    // Cada teste começa sem plano em andamento na marca (um por marca, D-PC-20), mesmo se o anterior parou no meio.
    await ownerQuery(`update liame.content_plan set status = 'cancelado' where brand_id = $1 and status in ('montando', 'proposto')`, [d.brandId]);
    const r = await api.call('POST', '/v1/content/plans', {
      cookie: d.cookie,
      body: { brand_id: d.brandId, from: depois(1), to: depois(7), objective: 'engajamento', channels: ['instagram'], mix: { reels: 0, carrossel: 0, foto: 1, story: 1 }, ...o },
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body.id as string;
  };
  const noBanco = async (id: string) =>
    (await ownerQuery<{ status: string; attempts: number; last_error: string | null; error: string | null; custo: string | null; espera_min: number | null }>(
      `select status, attempts, last_error, error, ai_cost_usd_micros::text as custo, round(extract(epoch from (next_attempt_at - $2::timestamptz)) / 60)::int as espera_min
         from liame.content_plan where id = $1`,
      [id, AGORA.toISOString()],
    ))[0]!;
  const novoDono = async (nome: string, ia: boolean): Promise<Dono> => {
    const s = await signupAndLogin(api, undefined, nome);
    await enableMfa(api, s.cookie);
    const tenantId = s.me.active_organization_id as string;
    const brandId = (await ownerQuery<{ id: string }>(`select id from liame.brand where tenant_id = $1 limit 1`, [tenantId]))[0]!.id;
    await ligarFlagDaEmpresa(api, 'plano_conteudo', tenantId, true);
    if (ia) await ligarIa(flags, tenantId);
    return { cookie: s.cookie, tenantId, userId: s.me.user.id as string, brandId };
  };

  beforeAll(async () => {
    await runMigrations({ connectionString: OWNER_URL, dir: resolve(process.cwd(), '../../packages/database/migrations') });
    api = await startApi();
    await resetIpRateLimits();
    database = api.app.get(DATABASE);
    flags = api.app.get(FlagService);
    modelos = new ModelosDeTeste(api.app.get(APP_CONFIG));
    api.app.get(ModelosIa).modelo = (provider, model) => modelos.modelo(provider, model);
    loop = new PlanoDeConteudoLoop(database, flags, new PlanoDeConteudoEstrategista(database, api.app.get(AiGateway), flags, conteudo));
    alvo = await rotaCompartilhada(modelos, TAREFA_ESTRATEGISTA_CONTEUDO, modeloQueResponde(calendario()));
    comIa = await novoDono('Plano com IA', true);
    raio = xrayPronto(comIa.brandId);
    foto = randomUUID();
    await ownerQuery(
      `insert into liame.brand_photo (id, tenant_id, brand_id, status, object_key, sha256, bytes, width, height, product, description)
       values ($1, $2, $3, 'pronta', $4, $5, 1000, 800, 800, 'Trio', 'O trio de perto')`,
      [foto, comIa.tenantId, comIa.brandId, `t/${comIa.tenantId}/b/${comIa.brandId}/foto_produto/${foto}.jpg`, 'b'.repeat(64)],
    );
  }, 120_000);

  afterAll(async () => {
    for (const d of [comIa]) if (d) await ligarFlagDaEmpresa(api, 'plano_conteudo', d.tenantId, false);
    await api?.close();
  });

  it('monta o calendário: o plano passa a proposto com os itens, o resumo, o custo de quem pediu e a auditoria do agente', async () => {
    const id = await pedir(comIa);
    const mock = responder(calendario());
    expect(await rodar(comIa)).toEqual([{ id, tenantId: comIa.tenantId, status: 'proposto' }]);

    // O Estrategista recebeu o período, o mix, a foto com a referência e a mensagem sem texto livre.
    const prompt = enviado(mock);
    expect(prompt).toContain('Quantos de cada formato, exatamente (2 itens)');
    expect(prompt).toContain('F1 · foto · Trio');
    expect(prompt).toContain('Monte o calendário do plano de conteúdo');

    const detalhe = await api.call('GET', `/v1/content/plans/${id}`, { cookie: comIa.cookie });
    expect(detalhe.status).toBe(200);
    expect(detalhe.body.plan).toMatchObject({ status: 'proposto', summary: calendario().resumo, error: null });
    expect(detalhe.body.plan.ai_cost_usd).toBeGreaterThan(0);
    expect(detalhe.body.items.map((i: { day: string; time: string; format: string; photo_id: string | null }) => [i.day, i.time, i.format, i.photo_id])).toEqual([
      [depois(1), '18:30', 'foto', foto],
      [depois(2), '12:00', 'story', null],
    ]);
    expect(detalhe.body.items[1].photo_to_produce).toMatchObject({ what: 'A equipe no balcão, sorrindo', format: 'foto' });
    expect(detalhe.body.items[0].checks.map((c: { rule: string }) => c.rule)).toEqual(['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7']);

    const usos = await ownerQuery<{ workflow: string; user_id: string | null; prompt_version: string }>(
      `select workflow, user_id, prompt_version from liame.ai_usage where tenant_id = $1 and task = $2`,
      [comIa.tenantId, TAREFA_ESTRATEGISTA_CONTEUDO],
    );
    expect(usos).toEqual([{ workflow: 'estrategista.conteudo', user_id: comIa.userId, prompt_version: `estrategista.conteudo@${PROMPT_ESTRATEGISTA_CONTEUDO.version}` }]);
    const auditoria = await ownerQuery<{ actor_type: string; agent: string; after: Record<string, unknown> }>(
      `select actor_type, agent, after from liame.audit_event where tenant_id = $1 and action = 'plano_conteudo.propor'`,
      [comIa.tenantId],
    );
    expect(auditoria).toEqual([{ actor_type: 'agent', agent: 'estrategista', after: expect.objectContaining({ itens: 2, tirados: 0 }) }]);

    // O proposto ainda se cancela (a aprovação é a parte 3).
    expect((await api.call('POST', `/v1/content/plans/${id}/cancel`, { cookie: comIa.cookie })).status).toBe(200);
  });

  it('o calendário recusado conta tentativa com espera; na quinta, o plano falha com o motivo e o custo somado', async () => {
    const id = await pedir(comIa);
    responder({ resumo: 'x', itens: [] });
    expect(await rodar(comIa)).toEqual([{ id, tenantId: comIa.tenantId, status: 'recusado', motivo: 'formato' }]);
    const uma = await noBanco(id);
    expect(uma).toMatchObject({ status: 'montando', attempts: 1, last_error: 'formato', error: null, espera_min: 15 });
    expect(Number(uma.custo)).toBeGreaterThan(0);

    await ownerQuery(`update liame.content_plan set attempts = $2, next_attempt_at = null where id = $1`, [id, TENTATIVAS_DO_PLANO - 1]);
    expect(await rodar(comIa)).toEqual([{ id, tenantId: comIa.tenantId, status: 'recusado', motivo: 'formato' }]);
    const fim = await noBanco(id);
    expect(fim).toMatchObject({ status: 'falhou', attempts: TENTATIVAS_DO_PLANO, error: MENSAGEM_DAS_RECUSAS, espera_min: null });
    expect(Number(fim.custo)).toBeGreaterThan(Number(uma.custo));
    // A fila não pega mais o que falhou.
    expect(await rodar(comIa)).toEqual([]);
  });

  it('sem a primeira leitura do Instagram, o plano espera sem contar; sem o Instagram, falha de vez com o que fazer', async () => {
    const id = await pedir(comIa);
    raio = { ...xrayPronto(comIa.brandId), xray: { ...xrayPronto(comIa.brandId).xray!, coverage: { posts: 3, with_metrics: 0, oldest: null, newest: null, first_read_done: false } } };
    expect(await rodar(comIa)).toEqual([{ id, tenantId: comIa.tenantId, status: 'espera', motivo: 'primeira_leitura' }]);
    expect(await noBanco(id)).toMatchObject({ status: 'montando', attempts: 0, last_error: 'primeira_leitura', espera_min: 60 });

    await ownerQuery(`update liame.content_plan set next_attempt_at = null where id = $1`, [id]);
    raio = { ...xrayPronto(comIa.brandId), availability: { status: 'sem_conta' }, reading: null, xray: null };
    expect(await rodar(comIa)).toEqual([{ id, tenantId: comIa.tenantId, status: 'impossivel', motivo: 'sem_instagram' }]);
    expect(await noBanco(id)).toMatchObject({ status: 'falhou', error: 'Conecte o Instagram da marca em Contas conectadas para o Liame montar o plano.' });
    raio = xrayPronto(comIa.brandId);
  });

  it('sem a flag ia, o plano volta para a fila sem chamar o modelo e sem contar tentativa', async () => {
    const semIa = await novoDono('Plano sem IA', false);
    try {
      const id = await pedir(semIa);
      expect(await rodar(semIa)).toEqual([{ id, tenantId: semIa.tenantId, status: 'sem_ia', motivo: 'ia_desligada' }]);
      expect(await noBanco(id)).toMatchObject({ status: 'montando', attempts: 0, last_error: 'ia_desligada', espera_min: 60 });
    } finally {
      await ligarFlagDaEmpresa(api, 'plano_conteudo', semIa.tenantId, false);
    }
  });

  it('o plano que ficou montando até o primeiro dia passar falha com o motivo', async () => {
    const id = await pedir(comIa);
    await ownerQuery(`update liame.content_plan set from_day = $2::date, to_day = $3::date, next_attempt_at = now() + interval '1 hour' where id = $1`, [id, diasAntes(HOJE, 2), depois(3)]);
    expect(await rodar(comIa)).toEqual([]);
    expect(await noBanco(id)).toMatchObject({ status: 'falhou', last_error: 'prazo', error: MENSAGEM_DO_PRAZO });
  });

  it('troca um item (PC5, parte 3b): pede 3 alternativas, a fila confere, a pessoa escolhe; o teto de 20; a falha e o pedido vencido devolvem a troca', async () => {
    const id = await pedir(comIa);
    responder(calendario());
    expect(await rodar(comIa)).toEqual([{ id, tenantId: comIa.tenantId, status: 'proposto' }]);
    const antes = (await api.call('GET', `/v1/content/plans/${id}`, { cookie: comIa.cookie })).body;
    const foto = antes.items[0];
    // O relógio de agora: o pedido da rota grava a hora real, depois do relógio fixo do arquivo.
    const trocas = () => loop.executarTrocas(5, { tenantIds: [comIa.tenantId] });
    const alternativa = (ideia: string) => ({ ...calendario().itens[0], foto: null, foto_a_produzir: 'O trio visto de cima', ideia, porque: 'Outra forma de mostrar o trio.' });

    // Pedir: o item espera; a fila monta e confere as alternativas.
    const pedido = await api.call('POST', `/v1/content/plans/${id}/items/${foto.id}/alternatives`, { cookie: comIa.cookie });
    expect(pedido.status, JSON.stringify(pedido.body)).toBe(200);
    expect(pedido.body.plan.swaps_used).toBe(1);
    expect(pedido.body.items[0].alternatives_status).toBe('pedido');
    expect((await api.call('POST', `/v1/content/plans/${id}/items/${foto.id}/alternatives`, { cookie: comIa.cookie })).status).toBe(409);
    const mock = responder({ resumo: 'Duas formas de mostrar o trio.', itens: [alternativa('O trio montado na bancada.'), alternativa('Quem monta o trio, de perto.'), { ...alternativa('Outro dia.'), dia: depois(3) }] });
    expect(await trocas()).toEqual([{ itemId: foto.id, tenantId: comIa.tenantId, status: 'pronto' }]);
    expect(enviado(mock)).toContain('Troque o item de');
    const pronto = (await api.call('GET', `/v1/content/plans/${id}`, { cookie: comIa.cookie })).body;
    expect(pronto.items[0].alternatives_status).toBe('pronto');
    expect(pronto.items[0].alternatives.map((a: { idea: string }) => a.idea)).toEqual(['O trio montado na bancada.', 'Quem monta o trio, de perto.']);

    // Trocar: o dia, a hora e o formato ficam; o resto vem da alternativa; o hash muda.
    const trocado = await api.call('POST', `/v1/content/plans/${id}/items/${foto.id}/swap`, { cookie: comIa.cookie, body: { alternative: 1 } });
    expect(trocado.status, JSON.stringify(trocado.body)).toBe(200);
    expect(trocado.body.items[0]).toMatchObject({ status: 'trocado', idea: 'Quem monta o trio, de perto.', day: foto.day, time: foto.time, format: 'foto', photo_id: null, alternatives_status: null, alternatives: null });
    expect(trocado.body.content_hash).not.toBe(antes.content_hash);
    expect((await api.call('POST', `/v1/content/plans/${id}/items/${foto.id}/swap`, { cookie: comIa.cookie, body: { alternative: 0 } })).status).toBe(409);
    expect((await api.call('POST', `/v1/content/plans/${id}/items/${foto.id}/swap`, { cookie: comIa.cookie, body: { alternative: 5 } })).status).toBe(400);

    // A falha devolve a troca, com o motivo.
    await api.call('POST', `/v1/content/plans/${id}/items/${foto.id}/alternatives`, { cookie: comIa.cookie });
    responder({ resumo: 'Duas formas de mostrar o trio.', itens: [{ ...alternativa('Outro dia.'), dia: depois(3) }] });
    expect(await trocas()).toEqual([{ itemId: foto.id, tenantId: comIa.tenantId, status: 'recusado', motivo: 'poucos_itens' }]);
    const falhou = (await api.call('GET', `/v1/content/plans/${id}`, { cookie: comIa.cookie })).body;
    expect(falhou.items[0]).toMatchObject({ alternatives_status: 'falhou', alternatives_error: MENSAGEM_DA_TROCA_RECUSADA });
    expect(falhou.plan.swaps_used).toBe(1);

    // O pedido que espera há mais de uma hora vence e devolve a troca.
    await api.call('POST', `/v1/content/plans/${id}/items/${foto.id}/alternatives`, { cookie: comIa.cookie });
    await ownerQuery(`update liame.content_plan_item set updated_at = now() - interval '2 hours', alternatives_requested_at = now() + interval '1 hour' where id = $1`, [foto.id]);
    expect(await trocas()).toEqual([]);
    const vencido = (await api.call('GET', `/v1/content/plans/${id}`, { cookie: comIa.cookie })).body;
    expect(vencido.items[0]).toMatchObject({ alternatives_status: 'falhou', alternatives_error: MENSAGEM_DA_TROCA_VENCIDA });
    expect(vencido.plan.swaps_used).toBe(1);

    // O teto de 20 trocas por plano.
    await ownerQuery(`update liame.content_plan set swaps_used = 20 where id = $1`, [id]);
    const esgotado = await api.call('POST', `/v1/content/plans/${id}/items/${foto.id}/alternatives`, { cookie: comIa.cookie });
    expect(esgotado.status).toBe(409);
    expect(esgotado.body.code).toBe('trocas-esgotadas');
  });
});
