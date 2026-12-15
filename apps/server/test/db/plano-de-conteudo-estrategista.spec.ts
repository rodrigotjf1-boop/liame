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
import {
  MENSAGEM_DA_IA_FORA,
  MENSAGEM_DA_TROCA_RECUSADA,
  MENSAGEM_DA_TROCA_VENCIDA,
  MENSAGEM_DAS_RECUSAS,
  MENSAGEM_DO_PRAZO,
  PlanoDeConteudoLoop,
  TENTATIVAS_DO_PLANO,
} from '../../src/worker/plano-de-conteudo-loop.js';
import { MENSAGEM_DA_RESPOSTA_CORTADA, PlanoDeConteudoEstrategista } from '../../src/worker/plano-de-conteudo.service.js';
import { enableMfa, ownerQuery, resetIpRateLimits, signupAndLogin, startApi, type TestApi } from '../helpers/api.js';
import { ligarIa, ModelosDeTeste, recusa, rotaCompartilhada, uso } from '../helpers/ia.js';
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
// O plano dos testes começa na próxima segunda: uma semana inteira é uma parte só (uma chamada), como antes da correção
// de 02/12/2026; os testes das partes pedem duas ou três semanas a partir dela.
const PRIMEIRA_SEGUNDA = [1, 2, 3, 4, 5, 6, 7].find((n) => new Date(`${depois(n)}T12:00:00Z`).getUTCDay() === 1)!;
const seg = (n: number) => depois(PRIMEIRA_SEGUNDA + n);
/** O período e o mix que o pedido de uma parte leva (o contexto e a mensagem que o código escreve, V184). */
const doPedido = (prompt: unknown) => {
  const texto = JSON.stringify(prompt);
  const p = /de (\d{2})\/(\d{2})\/(\d{4}) a (\d{2})\/(\d{2})\/(\d{4}), com o objetivo/.exec(texto);
  const m = /Quantos de cada formato, exatamente \(\d+ itens\): Reels (\d+), carrossel (\d+), foto (\d+), Stories (\d+)\./.exec(texto);
  if (!p || !m) throw new Error('o pedido não traz o período ou o mix');
  return { de: `${p[3]}-${p[2]}-${p[1]}`, ate: `${p[6]}-${p[5]}-${p[4]}`, mix: { reels: Number(m[1]), carrossel: Number(m[2]), foto: Number(m[3]), story: Number(m[4]) } };
};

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
  /** O ranking de produtos do Regem: nulo é a marca sem o Regem (o padrão); o teste do produto sem foto põe um. */
  let ranking: ContentProductsResponse['ranking'] = null;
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
    produtos: async (_q: unknown, brandId: string): Promise<ContentProductsResponse> =>
      ranking ? { brand_id: brandId, unit_id: null, availability: { status: 'disponivel' }, ranking, generated_at: AGORA.toISOString() } : { brand_id: brandId, unit_id: null, availability: { status: 'sem_regem' }, ranking: null, generated_at: AGORA.toISOString() },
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
      { dia: seg(0), hora: '18:30', formato: 'foto', pilar: 'produto', metrica: 'salvos', foto: 'F1', foto_a_produzir: null, ideia: 'O trio de perto, com uma pergunta no texto.', chamada: 'Salve para depois.', produto: null, data: null, porque: 'A foto do trio nunca saiu e o objetivo pede salvos.', reels_de_teste: false },
      { dia: seg(1), hora: '12:00', formato: 'story', pilar: 'comunidade', metrica: 'comentarios', foto: null, foto_a_produzir: 'A equipe no balcão, sorrindo', ideia: 'Quem prepara o seu pedido.', chamada: null, produto: null, data: null, porque: 'Stories puxam conversa no objetivo de engajamento.', reels_de_teste: false },
    ],
  });
  /**
   * O Estrategista de mentira das partes: lê no pedido o período e o mix da parte e devolve um calendário que passa nas
   * regras (os posts do feed às 18:30, um por dia; os Stories de manhã, até três por dia; tudo como "Foto a produzir").
   */
  const calendarioDaParte = (prompt: unknown) => {
    const { de, ate, mix } = doPedido(prompt);
    const dias: string[] = [];
    for (let d = de; d <= ate; d = diasAntes(d, -1)) dias.push(d);
    const feed = (['reels', 'carrossel', 'foto'] as const).flatMap((f) => Array.from({ length: mix[f] }, () => f));
    const item = (dia: string, hora: string, formato: string) => ({
      dia,
      hora,
      formato,
      pilar: 'bastidor',
      metrica: 'alcance',
      foto: null,
      foto_a_produzir: 'A equipe no balcão, sorrindo',
      ideia: 'Quem prepara o seu pedido, de perto.',
      chamada: null,
      produto: null,
      data: null,
      porque: 'O objetivo pede conversa com quem segue a marca.',
      reels_de_teste: false,
    });
    return {
      resumo: 'Bastidores da equipe e Stories para conversar.',
      itens: [
        ...feed.map((f, k) => item(dias[k % dias.length]!, '18:30', f)),
        ...Array.from({ length: mix.story }, (_, k) => item(dias[k % dias.length]!, `${String(9 + Math.floor(k / dias.length)).padStart(2, '0')}:15`, 'story')),
      ],
    };
  };
  /** Responde a cada parte pelo pedido dela; `cortar` decide quais voltam cortadas pelo limite de saída. */
  const responderPorParte = (o: { cortar?: (p: { de: string; ate: string }) => boolean; recusar?: (p: { de: string; ate: string }) => boolean } = {}) => {
    const mock = new MockLanguageModelV4({
      doGenerate: async ({ prompt }) => {
        const pedido = doPedido(prompt);
        if (o.cortar?.(pedido)) {
          return { content: [{ type: 'text' as const, text: '{"resumo": "Parte cortada", "itens": [{"dia": "' }], finishReason: { unified: 'length' as const, raw: 'max_tokens' }, usage: uso(2000, 4000), warnings: [] };
        }
        const corpo = o.recusar?.(pedido) ? { resumo: 'x', itens: [] } : calendarioDaParte(prompt);
        return { content: [{ type: 'text' as const, text: JSON.stringify(corpo) }], finishReason: { unified: 'stop' as const, raw: undefined }, usage: uso(2000, 800), warnings: [] };
      },
    });
    modelos.porChave.set(`${alvo.provider}/${alvo.model}`, mock);
    return mock;
  };
  const rodar = (d: Dono) => loop.executarLote(5, { tenantIds: [d.tenantId] }, AGORA);
  const pedir = async (d: Dono, o: Record<string, unknown> = {}) => {
    // Cada teste começa sem plano em andamento na marca (um por marca, D-PC-20), mesmo se o anterior parou no meio.
    await ownerQuery(`update liame.content_plan set status = 'cancelado' where brand_id = $1 and status in ('montando', 'proposto')`, [d.brandId]);
    const r = await api.call('POST', '/v1/content/plans', {
      cookie: d.cookie,
      body: { brand_id: d.brandId, from: seg(0), to: seg(6), objective: 'engajamento', channels: ['instagram'], mix: { reels: 0, carrossel: 0, foto: 1, story: 1 }, ...o },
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
    await ligarFlagDaEmpresa(api, 'stories', tenantId, true);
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
    for (const d of [comIa, porPartes]) if (d) await ligarFlagDaEmpresa(api, 'plano_conteudo', d.tenantId, false);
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
      [seg(0), '18:30', 'foto', foto],
      [seg(1), '12:00', 'story', null],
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
    expect(auditoria).toEqual([{ actor_type: 'agent', agent: 'estrategista', after: expect.objectContaining({ itens: 2, tirados: 0, partes: 1 }) }]);
    // O plano de uma semana é uma parte só: a mesma chamada de antes, gravada pronta.
    expect(await ownerQuery(`select position, half, status, left_out from liame.content_plan_part where plan_id = $1`, [id])).toEqual([{ position: 0, half: 0, status: 'pronta', left_out: 0 }]);

    // O proposto ainda se cancela (a aprovação é a parte 3).
    expect((await api.call('POST', `/v1/content/plans/${id}/cancel`, { cookie: comIa.cookie })).status).toBe(200);
  });

  it('as contas de referência (PC16, parte 1): o plano segue sem esperar a leitura delas, e o Estrategista não as recebe (o Pesquisador ainda não as usa)', async () => {
    const d = await novoDono('Plano com referencias', true);
    await ligarFlagDaEmpresa(api, 'criacao_ia', d.tenantId, true);
    try {
      const id = await pedir(d, { reference_accounts: ['@Burguer.Rei', 'smash_da_vila'] });
      const mock = responderPorParte();
      // As contas ainda na fila (a leitura delas não rodou): o plano é montado assim mesmo, na primeira vez.
      expect(await rodar(d)).toEqual([{ id, tenantId: d.tenantId, status: 'proposto' }]);
      expect(await ownerQuery(`select username, status from liame.content_plan_reference where plan_id = $1 order by position`, [id])).toEqual([
        { username: 'burguer.rei', status: 'na_fila' },
        { username: 'smash_da_vila', status: 'na_fila' },
      ]);
      const prompt = JSON.stringify(mock.doGenerateCalls.map((c) => c.prompt));
      expect(prompt).not.toContain('burguer.rei');
      expect(prompt).not.toContain('smash_da_vila');
      const detalhe = (await api.call('GET', `/v1/content/plans/${id}`, { cookie: d.cookie })).body;
      expect(detalhe.plan).toMatchObject({ status: 'proposto', reference_accounts: ['burguer.rei', 'smash_da_vila'] });
      expect(detalhe.niche).toMatchObject({ pattern: null, used_by_strategist: false });
    } finally {
      await ligarFlagDaEmpresa(api, 'criacao_ia', d.tenantId, false);
      await ligarFlagDaEmpresa(api, 'plano_conteudo', d.tenantId, false);
    }
  });

  it('a R8 (PC12, parte 1): o Reels com foto vale como montagem com o vídeo montado ligado (a marca no item); sem ele, vira o pedido de vídeo no calendário', async () => {
    const comReels = () => ({
      resumo: 'O trio num Reels e um Story com a equipe para criar conversa.',
      itens: [
        { ...calendario().itens[0]!, formato: 'reels', metrica: 'alcance', ideia: 'O trio montado na chapa.', porque: 'A foto do trio nunca saiu e o Reels leva alcance.' },
        calendario().itens[1]!,
      ],
    });
    const mix = { reels: 1, carrossel: 0, foto: 0, story: 1 };
    const itens = async (id: string) =>
      (await api.call('GET', `/v1/content/plans/${id}`, { cookie: comIa.cookie })).body.items as Array<{ format: string; photo_id: string | null; photo_to_produce: { what: string; format: string } | null; template: string | null }>;
    try {
      await ligarFlagDaEmpresa(api, 'video_montado', comIa.tenantId, true);
      const ligada = await pedir(comIa, { mix });
      responder(comReels());
      expect(await rodar(comIa)).toEqual([{ id: ligada, tenantId: comIa.tenantId, status: 'proposto' }]);
      expect((await itens(ligada)).map((i) => [i.format, i.photo_id, i.photo_to_produce, i.template])).toEqual([
        ['reels', foto, null, 'montagem'],
        ['story', null, expect.objectContaining({ format: 'foto' }), null],
      ]);
      expect((await api.call('POST', `/v1/content/plans/${ligada}/cancel`, { cookie: comIa.cookie })).status).toBe(200);

      await ligarFlagDaEmpresa(api, 'video_montado', comIa.tenantId, false);
      const desligada = await pedir(comIa, { mix });
      responder(comReels());
      expect(await rodar(comIa)).toEqual([{ id: desligada, tenantId: comIa.tenantId, status: 'proposto' }]);
      expect((await itens(desligada))[0]).toMatchObject({ format: 'reels', photo_id: null, template: null, photo_to_produce: { what: 'Vídeo para o Reels: O trio montado na chapa.', format: 'video' } });
      expect((await api.call('POST', `/v1/content/plans/${desligada}/cancel`, { cookie: comIa.cookie })).status).toBe(200);
    } finally {
      await ligarFlagDaEmpresa(api, 'video_montado', comIa.tenantId, false);
    }
  });

  it('o plano que cria (PC20; §19.2 e §19.3): o Estrategista recebe a forma e a direção, e o item com criar entra na fila da criação pelo plano', async () => {
    const CENA = 'Balcão de madeira vazio com luz quente de fim de tarde';
    const comCriar = () => ({ ...calendario(), itens: [calendario().itens[0]!, { ...calendario().itens[1]!, foto_a_produzir: null, criar: CENA }] });
    const id = await pedir(comIa);
    // A forma, a fonte e a direção como o pedido as grava (a rota com a fonte tem o teste dela; a conta, a 0207).
    await ownerQuery(
      `update liame.content_plan set ai_level = 'completar', ai_create_source = 'chave', ai_create_image_provider = 'google', direction = 'Mais conversa; prometer entrega grátis',
              direction_items = '[{"text": "Mais conversa com quem segue", "status": "segue", "who": "pessoa", "reason": null, "note": null}, {"text": "Prometer entrega grátis", "status": "nao_da", "who": "pessoa", "reason": "promessa", "note": null}]'::jsonb
        where id = $1`,
      [id],
    );
    const mock = responder(comCriar());
    expect(await rodar(comIa)).toEqual([{ id, tenantId: comIa.tenantId, status: 'proposto' }]);
    const prompt = enviado(mock);
    expect(prompt).toContain('Como criar as peças');
    expect(prompt).toContain('A IA cria só nestes formatos: foto do feed; Stories; carrossel');
    // Sem a escolha "Montar com o que tem", o produto sem foto espera a foto (D-PC-88).
    expect(prompt).toContain('sem ela, vai com foto_a_produzir (a pessoa vai mandar a foto).');
    // Só a direção que segue vai ao modelo, como dado.
    expect(prompt).toContain('- Mais conversa com quem segue');
    expect(prompt).not.toContain('Prometer entrega grátis');

    const linhas = await ownerQuery<Record<string, unknown>>(
      `select position, photo_to_produce->>'what' as produzir, ai_create_by, ai_create_status, ai_create_kind, ai_create_provider, ai_create_source,
              ai_create_options, ai_create_request, ai_create_requests, ai_create_next_at is not null as tem_vez
         from liame.content_plan_item where plan_id = $1 order by position`,
      [id],
    );
    expect(linhas).toEqual([
      expect.objectContaining({ position: 0, ai_create_by: null, ai_create_status: null, ai_create_request: null, ai_create_requests: 0 }),
      {
        position: 1,
        produzir: CENA,
        ai_create_by: 'plano',
        ai_create_status: 'na_fila',
        ai_create_kind: 'imagem',
        ai_create_provider: 'google',
        ai_create_source: 'chave',
        ai_create_options: { size: '1K', seconds: null },
        ai_create_request: CENA,
        ai_create_requests: 1,
        tem_vez: true,
      },
    ]);
    const item = (await api.call('GET', `/v1/content/plans/${id}`, { cookie: comIa.cookie })).body.items[1];
    expect(item.ai_create).toMatchObject({ status: 'na_fila', by: 'plano', request: CENA });
    expect(item.checks.map((c: { rule: string }) => c.rule)).toEqual(['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R9']);

    // A troca nunca cria: as alternativas vão sem a forma (o pedido da troca leva criacao nula).
    expect((await api.call('POST', `/v1/content/plans/${id}/cancel`, { cookie: comIa.cookie })).status).toBe(200);
  });

  it('o plano com o que tem (PC20, parte 2; D-PC-88 e D-PC-89): o produto sem foto cede a vaga, o item guarda o produto e a foto do celular, e a franquia do pedido limita a fila', async () => {
    const CENA = 'Balcão de madeira vazio com luz quente de fim de tarde';
    const MESA = 'Mesa de madeira clara perto da janela, com luz de fim de tarde';
    const CELULAR = 'O trio na bandeja, de cima, no balcão da loja';
    // O ranking com um produto, só neste teste (os outros seguem sem o Regem).
    ranking = {
      status: 'pronto', from: HOJE, to: HOJE, previous_from: HOJE, previous_to: HOJE, days: 28, minimum_orders: 10, orders: 120,
      products: [{ rank: 1, code: 'TRIO08', name: 'Trio 08', other_names: [], orders: 120, trend: 'subindo', highlights: ['vende_bem_nunca_apareceu'] }],
      products_total: 1, without_code: { orders: 0, revenue_micros: 0, names: [] },
    } as unknown as ContentProductsResponse['ranking'];
    try {
      const id = await pedir(comIa);
      // A forma 3 pelo DMS Graph, com o que tem, e a franquia lida no pedido: 1 imagem (a rota grava; aqui, como ela grava).
      await ownerQuery(
        `update liame.content_plan set ai_level = 'completar', ai_create_source = 'graph', ai_create_image_provider = 'google',
                material_choice = 'montar_com_o_que_tem', ai_create_quota = '{"images": 1, "seconds": 0}'::jsonb where id = $1`,
        [id],
      );
      const mock = responder({
        resumo: 'Uma conversa com quem pede à noite e uma pergunta para quem gosta do trio.',
        itens: [
          { ...calendario().itens[0]!, pilar: 'comunidade', metrica: 'comentarios', foto: null, criar: CENA, ideia: 'De que rua você pede?', porque: 'Stories puxam conversa no objetivo de engajamento.' },
          { ...calendario().itens[1]!, foto_a_produzir: null, criar: MESA, ideia: 'A pergunta escrita: doce ou salgado depois do lanche?', no_lugar_de: 'TRIO08', foto_do_celular: CELULAR },
        ],
      });
      expect(await rodar(comIa)).toEqual([{ id, tenantId: comIa.tenantId, status: 'proposto' }]);
      const prompt = enviado(mock);
      expect(prompt).toContain('nesse item no_lugar_de com o código do produto e foto_do_celular');
      // A franquia não vai ao modelo: quem limita a fila é o código (D-PC-89).
      expect(prompt).not.toContain('franquia');

      const linhas = await ownerQuery<Record<string, unknown>>(
        `select position, photo_to_produce->>'what' as produzir, ai_create_by, ai_create_status, ai_create_source, waiting_product_code, waiting_photo_request
           from liame.content_plan_item where plan_id = $1 order by position`,
        [id],
      );
      expect(linhas).toEqual([
        // O primeiro do período cabe na franquia: vai à fila pelo Graph.
        { position: 0, produzir: CENA, ai_create_by: 'plano', ai_create_status: 'na_fila', ai_create_source: 'graph', waiting_product_code: null, waiting_photo_request: null },
        // O segundo não cabe: segue com o pedido da cena (a forma de baixo) e guarda o produto e a foto do celular.
        { position: 1, produzir: MESA, ai_create_by: null, ai_create_status: null, ai_create_source: null, waiting_product_code: 'TRIO08', waiting_photo_request: CELULAR },
      ]);
      expect((await api.call('POST', `/v1/content/plans/${id}/cancel`, { cookie: comIa.cookie })).status).toBe(200);
    } finally {
      ranking = null;
    }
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
    const mock = responder({ resumo: 'Duas formas de mostrar o trio.', itens: [alternativa('O trio montado na bancada.'), alternativa('Quem monta o trio, de perto.'), { ...alternativa('Outro dia.'), dia: seg(2) }] });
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
    responder({ resumo: 'Duas formas de mostrar o trio.', itens: [{ ...alternativa('Outro dia.'), dia: seg(2) }] });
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

  // ---- a correção de 02/12/2026: o calendário por partes, semana a semana (o plano de 28 dias com 40 peças da Mister
  // Burgers foi cortado pelo limite de saída nas quatro tentativas). Uma empresa só destas, para contar o uso de IA dela.
  let porPartes: Dono | undefined;
  const donoDasPartes = async () => (porPartes ??= await novoDono('Plano por partes', true));
  const MIX_DE_3_SEMANAS = { reels: 3, carrossel: 3, foto: 0, story: 6 };
  const partesNoBanco = (id: string) =>
    ownerQuery<{ position: number; half: number; de: string; ate: string; status: string; itens: number | null; custo: string }>(
      `select position, half, to_char(from_day, 'YYYY-MM-DD') as de, to_char(to_day, 'YYYY-MM-DD') as ate, status, jsonb_array_length(items) as itens,
              ai_cost_usd_micros::text as custo
         from liame.content_plan_part where plan_id = $1 order by position, half`,
      [id],
    );
  const usosDesde = (tenantId: string, desde: string) =>
    ownerQuery<{ outcome: string; error_code: string | null; custo: number }>(
      `select outcome, error_code, cost_usd_micros::int as custo from liame.ai_usage where tenant_id = $1 and task = $2 and occurred_at >= $3 order by occurred_at, id`,
      [tenantId, TAREFA_ESTRATEGISTA_CONTEUDO, desde],
    );
  const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

  it('o plano de três semanas é montado por partes: uma chamada por semana, com o período e o mix dela; cada parte gravada; o resumo e o custo de todas', async () => {
    const d = await donoDasPartes();
    const id = await pedir(d, { to: seg(20), mix: MIX_DE_3_SEMANAS });
    const mock = responderPorParte();
    expect(await rodar(d)).toEqual([{ id, tenantId: d.tenantId, status: 'proposto' }]);
    // Uma chamada por semana, cada uma com a parte do mix dela (repartida pelas vagas, somando o pedido).
    const semana = { reels: 1, carrossel: 1, foto: 0, story: 2 };
    expect(mock.doGenerateCalls.map((c) => doPedido(c.prompt))).toEqual([
      { de: seg(0), ate: seg(6), mix: semana },
      { de: seg(7), ate: seg(13), mix: semana },
      { de: seg(14), ate: seg(20), mix: semana },
    ]);
    expect((await partesNoBanco(id)).map((x) => [x.position, x.half, x.de, x.ate, x.status, x.itens, Number(x.custo)])).toEqual([
      [0, 0, seg(0), seg(6), 'pronta', 4, 24_000],
      [1, 0, seg(7), seg(13), 'pronta', 4, 24_000],
      [2, 0, seg(14), seg(20), 'pronta', 4, 24_000],
    ]);
    const detalhe = (await api.call('GET', `/v1/content/plans/${id}`, { cookie: d.cookie })).body;
    expect(detalhe.items).toHaveLength(12);
    expect(detalhe.items.map((i: { position: number }) => i.position)).toEqual(Array.from({ length: 12 }, (_, k) => k));
    const frase = 'Bastidores da equipe e Stories para conversar.';
    expect(detalhe.plan.summary).toBe(`De ${ddmm(seg(0))} a ${ddmm(seg(6))}: ${frase} De ${ddmm(seg(7))} a ${ddmm(seg(13))}: ${frase} De ${ddmm(seg(14))} a ${ddmm(seg(20))}: ${frase}`);
    // O custo das três chamadas, somado uma vez só.
    expect(detalhe.plan.ai_cost_usd).toBeCloseTo(0.072, 6);
  });

  it('a parte recusada conta tentativa, e a volta seguinte continua dela: a parte pronta não volta ao modelo nem ao custo', async () => {
    const d = await donoDasPartes();
    const id = await pedir(d, { to: seg(20), mix: MIX_DE_3_SEMANAS });
    const primeira = responderPorParte({ recusar: (p) => p.de === seg(7) });
    expect(await rodar(d)).toEqual([{ id, tenantId: d.tenantId, status: 'recusado', motivo: 'formato' }]);
    expect(primeira.doGenerateCalls).toHaveLength(2);
    expect((await partesNoBanco(id)).map((x) => x.status)).toEqual(['pronta', 'esperando', 'esperando']);
    const uma = await noBanco(id);
    expect(uma).toMatchObject({ status: 'montando', attempts: 1, last_error: 'formato', error: null, espera_min: 15 });
    expect(Number(uma.custo)).toBe(48_000);

    await ownerQuery(`update liame.content_plan set next_attempt_at = null where id = $1`, [id]);
    const segunda = responderPorParte();
    expect(await rodar(d)).toEqual([{ id, tenantId: d.tenantId, status: 'proposto' }]);
    // Só as que faltavam: a primeira semana não volta ao modelo.
    expect(segunda.doGenerateCalls.map((c) => doPedido(c.prompt).de)).toEqual([seg(7), seg(14)]);
    expect(Number((await noBanco(id)).custo)).toBe(96_000);
    expect((await api.call('GET', `/v1/content/plans/${id}`, { cookie: d.cookie })).body.items).toHaveLength(12);
  });

  it('a semana cortada pelo limite de saída vira as duas metades (resposta_cortada no uso); a metade cortada encerra o plano com a mensagem e o custo', async () => {
    const d = await donoDasPartes();
    const mix = { reels: 2, carrossel: 1, foto: 0, story: 4 };
    const id = await pedir(d, { mix });
    const desde = new Date().toISOString();
    const mock = responderPorParte({ cortar: (p) => p.de === seg(0) && p.ate === seg(6) });
    expect(await rodar(d)).toEqual([{ id, tenantId: d.tenantId, status: 'proposto' }]);
    // O pedido cortado não se repete igual: a semana inteira uma vez, depois as duas metades.
    expect(mock.doGenerateCalls.map((c) => [doPedido(c.prompt).de, doPedido(c.prompt).ate])).toEqual([
      [seg(0), seg(6)],
      [seg(0), seg(3)],
      [seg(4), seg(6)],
    ]);
    expect((await partesNoBanco(id)).map((x) => [x.position, x.half, x.status, Number(x.custo)])).toEqual([
      [0, 0, 'dividida', 88_000],
      [0, 1, 'pronta', 24_000],
      [0, 2, 'pronta', 24_000],
    ]);
    expect((await usosDesde(d.tenantId, desde)).map((u) => [u.outcome, u.error_code, u.custo])).toEqual([
      ['erro', 'resposta_cortada', 88_000],
      ['ok', null, 24_000],
      ['ok', null, 24_000],
    ]);
    expect(Number((await noBanco(id)).custo)).toBe(136_000);
    expect((await api.call('GET', `/v1/content/plans/${id}`, { cookie: d.cookie })).body.items).toHaveLength(7);

    // A metade que também volta cortada não se divide de novo: o plano falha com o que a pessoa faz, e o custo fica.
    const outro = await pedir(d, { mix });
    responderPorParte({ cortar: () => true });
    expect(await rodar(d)).toEqual([{ id: outro, tenantId: d.tenantId, status: 'impossivel', motivo: 'resposta_cortada' }]);
    const fim = await noBanco(outro);
    expect(fim).toMatchObject({ status: 'falhou', last_error: 'resposta_cortada', error: MENSAGEM_DA_RESPOSTA_CORTADA, espera_min: null });
    expect(Number(fim.custo)).toBe(176_000);
    expect((await partesNoBanco(outro)).map((x) => [x.half, x.status])).toEqual([
      [0, 'dividida'],
      [1, 'esperando'],
      [2, 'esperando'],
    ]);
    expect(await rodar(d)).toEqual([]);
  });

  it('na quinta tentativa sem resposta do serviço de IA, a mensagem diz que foi uma falha passageira (não as regras)', async () => {
    const d = await donoDasPartes();
    const id = await pedir(d);
    modelos.porChave.set(`${alvo.provider}/${alvo.model}`, recusa(529));
    await ownerQuery(`update liame.content_plan set attempts = $2 where id = $1`, [id, TENTATIVAS_DO_PLANO - 1]);
    expect(await rodar(d)).toEqual([{ id, tenantId: d.tenantId, status: 'recusado', motivo: 'indisponivel' }]);
    expect(await noBanco(id)).toMatchObject({ status: 'falhou', last_error: 'indisponivel', error: MENSAGEM_DA_IA_FORA });
  });

  it('a correção (PC16, parte 2; a saída (b)): o item tirado volta pela segunda chamada, com o motivo; as duas contam no custo; sem a correção que serve, fica a primeira', async () => {
    const d = await donoDasPartes();
    const mix = { reels: 0, carrossel: 0, foto: 2, story: 1 };
    const foto = (dia: string, hora: string) => ({
      dia,
      hora,
      formato: 'foto',
      pilar: 'bastidor',
      metrica: 'alcance',
      foto: null,
      foto_a_produzir: 'A equipe no balcão, sorrindo',
      ideia: 'Quem prepara o seu pedido, de perto.',
      chamada: null,
      produto: null,
      data: null,
      porque: 'O objetivo pede conversa com quem segue a marca.',
      reels_de_teste: false,
    });
    // Duas fotos no mesmo dia: a conferência tira a segunda (o teto do feed é um por dia), e o calendário voltaria (2 de 3).
    const primeira = { resumo: 'Bastidores da equipe e Stories para conversar.', itens: [foto(seg(0), '10:00'), foto(seg(0), '18:30'), { ...foto(seg(1), '09:15'), formato: 'story' }] };
    const pelaCorrecao = (novos: unknown[]) => {
      const mock = new MockLanguageModelV4({
        doGenerate: async ({ prompt }) => {
          const corpo = JSON.stringify(prompt).includes('A conferência do Liame tirou') ? { itens: novos } : primeira;
          return { content: [{ type: 'text' as const, text: JSON.stringify(corpo) }], finishReason: { unified: 'stop' as const, raw: undefined }, usage: uso(2000, 800), warnings: [] };
        },
      });
      modelos.porChave.set(`${alvo.provider}/${alvo.model}`, mock);
      return mock;
    };

    const id = await pedir(d, { mix });
    const desde = new Date().toISOString();
    const mock = pelaCorrecao([foto(seg(2), '18:30')]);
    expect(await rodar(d)).toEqual([{ id, tenantId: d.tenantId, status: 'proposto' }]);
    expect(mock.doGenerateCalls).toHaveLength(2);
    const [antes, correcao] = mock.doGenerateCalls.map((c) => JSON.stringify(c.prompt));
    // A segunda: o mesmo prompt, o contexto com só o que falta e os que ficaram agendados, e o motivo de cada tirado.
    expect(correcao).toContain(JSON.stringify(PROMPT_ESTRATEGISTA_CONTEUDO.content.slice(0, 200)).slice(1, -1));
    expect(antes).toContain('Quantos de cada formato, exatamente (3 itens): Reels 0, carrossel 0, foto 2, Stories 1.');
    expect(correcao).toContain('Quantos de cada formato, exatamente (1 itens): Reels 0, carrossel 0, foto 1, Stories 0.');
    expect(correcao).toContain(`- ${seg(0)} (segunda) às 18:30, foto: o dia não tinha mais vaga no feed`);
    expect(correcao).not.toContain('Monte o calendário do plano de conteúdo');
    expect((await api.call('GET', `/v1/content/plans/${id}`, { cookie: d.cookie })).body.items.map((i: { day: string; time: string; format: string }) => [i.day, i.time, i.format])).toEqual([
      [seg(0), '10:00', 'foto'],
      [seg(1), '09:15', 'story'],
      [seg(2), '18:30', 'foto'],
    ]);
    // As duas chamadas no uso de IA e no custo da parte e do plano; nenhum item de fora no fim.
    expect((await usosDesde(d.tenantId, desde)).map((u) => [u.outcome, u.custo])).toEqual([
      ['ok', 24_000],
      ['ok', 24_000],
    ]);
    expect(await ownerQuery(`select status, left_out, ai_cost_usd_micros::int as custo from liame.content_plan_part where plan_id = $1`, [id])).toEqual([{ status: 'pronta', left_out: 0, custo: 48_000 }]);
    expect(Number((await noBanco(id)).custo)).toBe(48_000);

    // A correção que repete o problema (a foto de novo no dia sem vaga): fica a primeira resposta, que volta por poucos
    // itens, como antes da saída (b); as duas chamadas contam.
    const outro = await pedir(d, { mix });
    const repete = pelaCorrecao([foto(seg(0), '20:00')]);
    expect(await rodar(d)).toEqual([{ id: outro, tenantId: d.tenantId, status: 'recusado', motivo: 'poucos_itens' }]);
    expect(repete.doGenerateCalls).toHaveLength(2);
    expect(await noBanco(outro)).toMatchObject({ status: 'montando', attempts: 1, last_error: 'poucos_itens' });
    expect(Number((await noBanco(outro)).custo)).toBe(48_000);
  });

  it('as regras da tabela das partes (V119): cada uma recusa o caso de fora e aceita o certo', async () => {
    const planId = await pedir(comIa);
    const certo = {
      position: '1',
      half: '0',
      from_day: `'${seg(7)}'::date`,
      to_day: `'${seg(13)}'::date`,
      mix: `'{"reels": 1}'::jsonb`,
      status: "'esperando'",
      items: 'null',
      summary: 'null',
      left_out: '0',
      ai_cost_usd_micros: '0',
    };
    const inserir = (o: Partial<typeof certo>) => {
      const v = { ...certo, ...o };
      const colunas = Object.keys(v);
      return ownerQuery(
        `insert into liame.content_plan_part (id, tenant_id, plan_id, ${colunas.join(', ')}) values (gen_random_uuid(), $1, $2, ${colunas.map((k) => v[k as keyof typeof v]).join(', ')})`,
        [comIa.tenantId, planId],
      );
    };
    const recusa = async (o: Partial<typeof certo>, regra: string) => {
      await expect(inserir(o), regra).rejects.toMatchObject({ code: '23514', constraint: regra });
    };
    await recusa({ position: '10' }, 'content_plan_part_ordem');
    await recusa({ half: '3' }, 'content_plan_part_ordem');
    await recusa({ to_day: `'${seg(14)}'::date` }, 'content_plan_part_intervalo');
    await recusa({ to_day: `'${seg(6)}'::date` }, 'content_plan_part_intervalo');
    await recusa({ mix: `'[]'::jsonb` }, 'content_plan_part_mix');
    await recusa({ status: "'feita'" }, 'content_plan_part_situacao');
    // A pronta sem os itens e o resumo (o nulo no lugar errado), e a que espera com os itens.
    await recusa({ status: "'pronta'" }, 'content_plan_part_pronta');
    await recusa({ status: "'pronta'", items: `'[]'::jsonb` }, 'content_plan_part_pronta');
    await recusa({ items: `'[]'::jsonb`, summary: "'Uma semana.'" }, 'content_plan_part_pronta');
    await recusa({ status: "'pronta'", items: `'{}'::jsonb`, summary: "'Uma semana.'" }, 'content_plan_part_itens');
    await recusa({ status: "'pronta'", items: `'[]'::jsonb`, summary: "''" }, 'content_plan_part_resumo');
    await recusa({ left_out: '-1' }, 'content_plan_part_contas');
    await recusa({ ai_cost_usd_micros: '-1' }, 'content_plan_part_contas');
    // Os certos: a que espera, a pronta com os itens e o resumo e a dividida; uma por semana e metade.
    await inserir({});
    await expect(inserir({})).rejects.toMatchObject({ code: '23505', constraint: 'content_plan_part_vez' });
    await inserir({ half: '1', to_day: `'${seg(10)}'::date`, status: "'pronta'", items: `'[]'::jsonb`, summary: "'A primeira metade.'" });
    await inserir({ half: '2', from_day: `'${seg(11)}'::date`, status: "'dividida'" });
    await ownerQuery(`update liame.content_plan set status = 'cancelado' where id = $1`, [planId]);
  });
});
