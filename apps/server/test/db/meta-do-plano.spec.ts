import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { type Database, runMigrations, withTenant } from '@liame/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { naTransacaoDaEmpresa } from '../../src/ai/na-empresa.js';
import { atribuirPedidos } from '../../src/attribution/motor.js';
import { gravarToques } from '../../src/attribution/toque-store.js';
import { AjusteDoPlanoService } from '../../src/conteudo/ajuste-do-plano.service.js';
import { CampanhasDoPlanoService } from '../../src/conteudo/campanhas-do-plano.service.js';
import { ConteudoService } from '../../src/conteudo/conteudo.service.js';
import { PlanoDeConteudoService } from '../../src/conteudo/plano-de-conteudo.service.js';
import { LeituraDoResumoMister, leitorDoResumo } from '../../src/conteudo/resumo-mister-leitura.js';
import { SugestoesDeCampanhaService } from '../../src/conteudo/sugestoes-de-campanha.service.js';
import type { AuthContext } from '../../src/context/request-context.js';
import { DATABASE } from '../../src/database/database.module.js';
import { centavosParaMicros, gravarPedidos, type PedidoLido } from '../../src/orders/order-store.js';
import { enableMfa, ownerQuery, resetIpRateLimits, signupAndLogin, startApi, type TestApi, uniqueEmail } from '../helpers/api.js';
import { ligarFlagDaEmpresa } from '../helpers/meta-de-mentira.js';
import { hasDb, OWNER_URL } from './env.js';

// A meta do plano de conteúdo por código (D-PC-15; P47) e o bloco E do resumo do Mister (PC10), contra Postgres: a proposta
// (`GET /v1/content/plans/goal-proposal`) pela média das 4 semanas completas até ontem do Instagram conectado, no fuso da
// loja, mais 20% — a média de "Força da marca" é a da tendência do raio-x da tela (V74); o pedido recusa a métrica de outro
// objetivo antes de gravar e guarda a base; o detalhe do plano aprovado ou encerrado traz o realizado até ontem; os pedidos
// pelo link contam só os posts do plano que saíram (a regra do bloco C); o bloco E leva o número do detalhe.

const SP = 'America/Sao_Paulo';
/** Sábado, 28/11/2026, 12:00 em São Paulo: a janela da base vai de 31/10 a 27/11. */
const AGORA = new Date('2026-11-28T15:00:00Z');
const MIX = { reels: 1, carrossel: 1, foto: 1, story: 1 };

describe.skipIf(!hasDb)('a meta do plano por código (D-PC-15) e o bloco E do resumo do Mister', () => {
  let api: TestApi;
  let database: Database;
  let planos: PlanoDeConteudoService;
  let e: { cookie: string; tenantId: string; brandId: string; userId: string; unitId: string };
  let auth: AuthContext;

  const naEmpresa = <T>(fn: () => Promise<T>) => naTransacaoDaEmpresa(database, { tenantId: e.tenantId, userId: e.userId }, fn);
  const proposta = (agora = AGORA) => naEmpresa(() => planos.propostaDaMeta(auth, e.brandId, agora));
  const daRota = () => api.call('GET', `/v1/content/plans/goal-proposal?brand_id=${e.brandId}`, { cookie: e.cookie });
  const quantosPlanos = async () => (await ownerQuery<{ n: number }>(`select count(*)::int as n from liame.content_plan where brand_id = $1`, [e.brandId]))[0]!.n;

  /** Um plano direto no banco (aprovado: com a hora e o hash), com a meta guardada como o pedido guarda. */
  async function plano(o: { objective: string; from: string; to: string; status?: string; goal?: Record<string, unknown> | null }): Promise<string> {
    const id = randomUUID();
    const status = o.status ?? 'aprovado';
    await ownerQuery(
      `insert into liame.content_plan (id, tenant_id, brand_id, unit_id, status, from_day, to_day, objective, channels, mix, goal, content_hash, approved_by, approved_at, created_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8, '["instagram"]'::jsonb, $9::jsonb, $10::jsonb, $11, $12, $13, $12)`,
      [
        id,
        e.tenantId,
        e.brandId,
        e.unitId,
        status,
        o.from,
        o.to,
        o.objective,
        JSON.stringify(MIX),
        o.goal ? JSON.stringify(o.goal) : null,
        status === 'aprovado' || status === 'encerrado' ? 'a'.repeat(64) : null,
        e.userId,
        status === 'aprovado' || status === 'encerrado' ? '2026-11-15T12:00:00Z' : null,
      ],
    );
    return id;
  }

  beforeAll(async () => {
    await runMigrations({ connectionString: OWNER_URL, dir: resolve(process.cwd(), '../../packages/database/migrations') });
    api = await startApi();
    await resetIpRateLimits();
    database = api.app.get(DATABASE);
    planos = api.app.get(PlanoDeConteudoService);
    const email = uniqueEmail('meta-do-plano');
    const s = await signupAndLogin(api, email, 'Mister Burgers da meta');
    await enableMfa(api, s.cookie);
    const tenantId = s.me.active_organization_id as string;
    const brandId = (await ownerQuery<{ id: string }>(`select id from liame.brand where tenant_id = $1 limit 1`, [tenantId]))[0]!.id;
    const userId = (await ownerQuery<{ id: string }>(`select id from liame.app_user where email = $1`, [email]))[0]!.id;
    const unitId = randomUUID();
    await ownerQuery(`insert into liame.unit (id, tenant_id, brand_id, name, timezone) values ($1, $2, $3, 'Loja Tijuca', $4)`, [unitId, tenantId, brandId, SP]);
    e = { cookie: s.cookie, tenantId, brandId, userId, unitId };
    auth = { ...leitorDoResumo(tenantId), userId, permissions: new Set(['campanhas.ver', 'campanhas.operar', 'vendas.ver']) };
  }, 120_000);

  afterAll(async () => {
    await api?.close();
  });

  it('com a função desligada, a proposta é 409; ligada e sem o Instagram, nenhuma proposta, com o motivo, na ordem dos objetivos', async () => {
    const desligada = await daRota();
    expect(desligada.status).toBe(409);
    expect(JSON.stringify(desligada.body)).toContain('funcao-desligada');
    await ligarFlagDaEmpresa(api, 'plano_conteudo', e.tenantId, true);
    await ligarFlagDaEmpresa(api, 'stories', e.tenantId, true);
    const r = await daRota();
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.proposals).toEqual([
      { objective: 'marca', metric: 'alcance_medio_por_post', base: null, target: null, reason: 'sem_instagram' },
      { objective: 'engajamento', metric: 'envios_e_salvos_por_mil', base: null, target: null, reason: 'sem_instagram' },
      { objective: 'seguidores', metric: 'seguidores_por_semana', base: null, target: null, reason: 'sem_instagram' },
      { objective: 'produto', metric: 'pedidos_pelo_link', base: null, target: null, reason: 'sem_base_de_pedidos' },
      { objective: 'sugerir', metric: 'envios_e_salvos_por_mil', base: null, target: null, reason: 'sem_instagram' },
    ]);
    // Nada foi gravado.
    expect(await quantosPlanos()).toBe(0);
  });

  it('com o Instagram: a média das 4 semanas no fuso da loja mais 20%; a de "Força da marca" é a do raio-x da tela (V74)', async () => {
    const conta = randomUUID();
    await ownerQuery(
      `insert into liame.connected_account (id, tenant_id, brand_id, provider, external_id, name, currency, timezone) values ($1, $2, $3, 'instagram', $4, '@misterburgers', 'BRL', $5)`,
      [conta, e.tenantId, e.brandId, `ig-${randomUUID().slice(0, 8)}`, SP],
    );
    // Dentro da janela, nas bordas do fuso (00:30 de 31/10 e 23:30 de 27/11 em São Paulo), 4 posts com alcance médio 960
    // e 11 envios e salvos em 3.840 alcançados (2,9 por mil); fora, 23:30 de 30/10 (o mais antigo) e hoje.
    const posts: [string, number, number, number][] = [
      ['2026-10-31T03:30:00Z', 1000, 1, 1],
      ['2026-11-05T21:00:00Z', 800, 1, 0],
      ['2026-11-20T21:00:00Z', 1040, 4, 2],
      ['2026-11-28T02:30:00Z', 1000, 1, 1],
      ['2026-10-31T02:30:00Z', 100, 0, 0],
      ['2026-11-28T15:00:00Z', 5000, 50, 50],
    ];
    for (const [n, [quando, alcance, envios, salvos]] of posts.entries()) {
      await ownerQuery(
        `insert into liame.instagram_media (connected_account_id, tenant_id, brand_id, media_id, kind, caption, published_at, reach, views, likes, comments, saved, shares, metrics_read_at)
         values ($1, $2, $3, $4, 'foto', 'Peça pelo link', $5::timestamptz, $6, $6, 1, 1, $7, $8, now())`,
        [conta, e.tenantId, e.brandId, `meta-${n}`, quando, alcance, salvos, envios],
      );
    }
    // A série dos seguidores: 1.000 no dia antes da janela e 1.152 no último dia dela (38 por semana).
    for (const [dia, seguidores] of [
      ['2026-10-30', 1000],
      ['2026-11-15', 1100],
      ['2026-11-27', 1152],
    ] as const) {
      await ownerQuery(`insert into liame.social_follower_daily (connected_account_id, tenant_id, brand_id, provider, day, followers) values ($1, $2, $3, 'instagram', $4::date, $5)`, [
        conta,
        e.tenantId,
        e.brandId,
        dia,
        seguidores,
      ]);
    }
    const p = await proposta();
    const de = (o: string) => p.proposals.find((x) => x.objective === o);
    const base = (value: number) => ({ value, from: '2026-10-31', to: '2026-11-27' });
    expect(de('marca')).toEqual({ objective: 'marca', metric: 'alcance_medio_por_post', base: base(960), target: 1150, reason: null });
    expect(de('engajamento')).toEqual({ objective: 'engajamento', metric: 'envios_e_salvos_por_mil', base: base(2.9), target: 3.5, reason: null });
    expect(de('sugerir')).toMatchObject({ metric: 'envios_e_salvos_por_mil', base: base(2.9), target: 3.5 });
    expect(de('seguidores')).toEqual({ objective: 'seguidores', metric: 'seguidores_por_semana', base: base(38), target: 46, reason: null });
    expect(de('produto')).toMatchObject({ target: null, reason: 'sem_base_de_pedidos' });
    // A tela do raio-x (Agenda › Conteúdo) no mesmo instante: a mesma janela e a mesma média.
    const raio = await naEmpresa(() => api.app.get(ConteudoService).raioXDoInstagram({ tenantId: e.tenantId, userId: e.userId, permissions: new Set() }, e.brandId, AGORA));
    expect(raio.xray?.trend.last).toMatchObject({ from: '2026-10-31', to: '2026-11-27', reach_mean: de('marca')!.base!.value });
  });

  it('o pedido recusa a métrica de outro objetivo antes de gravar (422 no campo) e guarda o alvo com a base; a meta zero é 400', async () => {
    const corpo = { brand_id: e.brandId, from: '2026-11-30', to: '2026-12-27', objective: 'seguidores' as const, channels: ['instagram' as const], mix: MIX };
    await expect(naEmpresa(() => planos.pedir(auth, { ...corpo, goal: { metric: 'envios_e_salvos_por_mil', target: 3.5 } }, AGORA))).rejects.toMatchObject({
      code: 'meta-fora-do-objetivo',
      errors: [{ path: 'goal.metric' }],
    });
    expect(await quantosPlanos()).toBe(0);
    const criado = await naEmpresa(() => planos.pedir(auth, { ...corpo, goal: { metric: 'seguidores_por_semana', target: 50 } }, AGORA));
    const base = { value: 38, from: '2026-10-31', to: '2026-11-27' };
    expect(criado.goal).toEqual({ metric: 'seguidores_por_semana', target: 50, base });
    expect((await ownerQuery<{ goal: unknown }>(`select goal from liame.content_plan where id = $1`, [criado.id]))[0]!.goal).toEqual({ metric: 'seguidores_por_semana', target: 50, base });
    await ownerQuery(`update liame.content_plan set status = 'cancelado' where id = $1`, [criado.id]);
    // A régua no serviço (o contrato aceita o que aceitava antes, sem quebra — V97): o alvo maior que zero e a métrica do
    // objetivo; as duas recusas no campo, 422, antes de gravar.
    // A rota usa o relógio de verdade e recusa antes o plano que começaria num dia que já passou: a semana é sempre a que vem.
    const emDias = (n: number) => new Date(Date.now() + n * 86_400_000).toLocaleDateString('en-CA', { timeZone: SP });
    const comeca = emDias(7);
    const pedir = (goal: unknown) => api.call('POST', '/v1/content/plans', { cookie: e.cookie, body: { ...corpo, from: comeca, to: emDias(13), goal } });
    const zero = await pedir({ metric: 'seguidores_por_semana', target: 0 });
    expect([zero.status, (zero.body as { code?: string }).code]).toEqual([422, 'meta-invalida']);
    const outra = await pedir({ metric: 'seguidores', target: 50 });
    expect([outra.status, (outra.body as { code?: string }).code]).toEqual([422, 'meta-fora-do-objetivo']);
    expect((await ownerQuery<{ n: number }>(`select count(*)::int as n from liame.content_plan where brand_id = $1 and from_day = $2`, [e.brandId, comeca]))[0]!.n).toBe(0);
  });

  it('o detalhe do plano aprovado ou encerrado traz o realizado até ontem; sem meta, ou montando, não traz', async () => {
    const id = await plano({ objective: 'marca', from: '2026-11-20', to: '2026-12-17', goal: { metric: 'alcance_medio_por_post', target: 1150, base: { value: 960, from: '2026-10-31', to: '2026-11-27' } } });
    const d = await naEmpresa(() => planos.detalhe(auth, id, AGORA));
    // De 20/11 a 27/11 no fuso da loja: 1.040 e 1.000 (o de hoje não entra) = 1.020, 11% abaixo de 1.150.
    expect(d.goal_progress).toEqual({ metric: 'alcance_medio_por_post', target: 1150, realized: 1020, from: '2026-11-20', to: '2026-11-27', situation: 'abaixo', reason: null });
    expect(d.plan.goal).toEqual({ metric: 'alcance_medio_por_post', target: 1150, base: { value: 960, from: '2026-10-31', to: '2026-11-27' } });
    // A rota devolve o realizado (no relógio de agora).
    const r = await api.call('GET', `/v1/content/plans/${id}`, { cookie: e.cookie });
    expect(r.status).toBe(200);
    expect(r.body.goal_progress).toMatchObject({ metric: 'alcance_medio_por_post', target: 1150, from: '2026-11-20' });
    // Encerrado: conta até o fim do plano.
    await ownerQuery(`update liame.content_plan set status = 'encerrado' where id = $1`, [id]);
    const depois = await naEmpresa(() => planos.detalhe(auth, id, new Date('2026-12-20T15:00:00Z')));
    expect(depois.goal_progress).toMatchObject({ to: '2026-12-17', realized: 2346.7, situation: 'acima' });
    // O pedido de antes da meta por código (sem a base) sai com a base nula; o plano sem meta e o montando, sem o realizado.
    const antigo = await plano({ objective: 'seguidores', from: '2026-11-01', to: '2026-11-14', status: 'encerrado', goal: { metric: 'seguidores', target: 300 } });
    const a = await naEmpresa(() => planos.detalhe(auth, antigo, AGORA));
    expect(a.plan.goal).toEqual({ metric: 'seguidores', target: 300, base: null });
    expect(a.goal_progress).toMatchObject({ realized: null, situation: null, reason: 'metrica_sem_conta' });
    const semMeta = await plano({ objective: 'marca', from: '2026-10-01', to: '2026-10-10', status: 'encerrado' });
    expect('goal_progress' in (await naEmpresa(() => planos.detalhe(auth, semMeta, AGORA)))).toBe(false);
    const montando = await plano({ objective: 'marca', from: '2026-12-20', to: '2026-12-27', status: 'montando', goal: { metric: 'alcance_medio_por_post', target: 1150, base: null } });
    expect('goal_progress' in (await naEmpresa(() => planos.detalhe(auth, montando, AGORA)))).toBe(false);
    await ownerQuery(`update liame.content_plan set status = 'cancelado' where id = $1`, [montando]);
    await ownerQuery(`update liame.content_plan set status = 'aprovado' where id = $1`, [id]);
  });

  it('o bloco E do resumo do Mister leva o realizado do detalhe (V74); o plano sem meta fica de fora com o motivo', async () => {
    const leitura = new LeituraDoResumoMister(planos, api.app.get(AjusteDoPlanoService), api.app.get(CampanhasDoPlanoService), api.app.get(SugestoesDeCampanhaService));
    const segunda = new Date('2026-11-30T10:30:00Z');
    const id = (await ownerQuery<{ id: string }>(`select id from liame.content_plan where brand_id = $1 and status = 'aprovado'`, [e.brandId]))[0]!.id;
    const alvo = { tenantId: e.tenantId, brandId: e.brandId, contaId: randomUUID(), appUrl: 'https://app.agencialiame.com' };
    const r = await naEmpresa(() => leitura.blocos(alvo, 'semana', { de: '2026-11-23', ate: '2026-11-29' }, segunda, null));
    const d = await naEmpresa(() => planos.detalhe(auth, id, segunda));
    expect(d.goal_progress?.realized).toBe(2346.7);
    expect(r.blocos.objetivo).toEqual({ metrica: 'alcance_medio_por_post', meta: 1150, realizado: d.goal_progress!.realized, situacao: d.goal_progress!.situation });
    expect(r.faltam.objetivo).toBeUndefined();
    // Sem a meta no plano: o bloco não vai, com o motivo.
    await ownerQuery(`update liame.content_plan set goal = null where id = $1`, [id]);
    const sem = await naEmpresa(() => leitura.blocos(alvo, 'semana', { de: '2026-11-23', ate: '2026-11-29' }, segunda, null));
    expect(sem.blocos.objetivo).toBeUndefined();
    expect(sem.faltam.objetivo).toBe('sem_meta_no_plano');
    await ownerQuery(`update liame.content_plan set status = 'encerrado' where id = $1`, [id]);
  }, 60_000);

  it('os pedidos pelo link: só os posts do plano que saíram (item aprovado, ação executada), até o fim de ontem no fuso da loja', async () => {
    const lojaRegem = randomUUID();
    await ownerQuery(
      `insert into liame.connected_account (id, tenant_id, brand_id, unit_id, provider, external_id, name, currency, timezone) values ($1, $2, $3, $4, 'regem', $5, 'Loja Tijuca (Regem)', 'BRL', $6)`,
      [lojaRegem, e.tenantId, e.brandId, e.unitId, randomUUID(), SP],
    );
    // 30 dias, de 16/11 a 15/12; hoje, 28/11: contam 16/11 a 27/11 (12 dias).
    const id = await plano({ objective: 'produto', from: '2026-11-16', to: '2026-12-15', goal: { metric: 'pedidos_pelo_link', target: 30, base: null } });
    const itens: { dia: string; item: string; acao: string; codigo: string }[] = [
      { dia: '2026-11-18', item: 'aprovado', acao: 'executada', codigo: 'LKMETA01' },
      { dia: '2026-11-19', item: 'aprovado', acao: 'aguardando_aprovacao', codigo: 'LKMETA02' },
      { dia: '2026-11-20', item: 'tirado', acao: 'executada', codigo: 'LKMETA03' },
    ];
    for (const [n, i] of itens.entries()) {
      const acao = randomUUID();
      const post = randomUUID();
      await ownerQuery(
        `insert into liame.action_request (id, tenant_id, brand_id, tool, action, provider, account_id, resource_id, params, risk_level, budget_impact,
                                           before_state, desired_state, plan_hash, action_fingerprint, mode, policy_decision, status, requested_by, expires_at)
         values ($1, $2, $3, 'post_publicar', 'post.publicar', 'instagram', 'ig', 'post:1', '{}'::jsonb, 'R1', 'none',
                 '{}'::jsonb, '{}'::jsonb, $4, $4, 'APPROVAL', '{}'::jsonb, $5, $6, now() + interval '3 days')`,
        [acao, e.tenantId, e.brandId, `meta-${acao}`, i.acao, e.userId],
      );
      await ownerQuery(`insert into liame.social_post (id, tenant_id, brand_id, kind, photo_sha256, publish_at, action_id) values ($1, $2, $3, 'post', $4, $5, $6)`, [
        post,
        e.tenantId,
        e.brandId,
        'a'.repeat(64),
        `${i.dia}T21:00:00Z`,
        acao,
      ]);
      await ownerQuery(
        `insert into liame.tracking_link (id, tenant_id, brand_id, unit_id, code, name, provider, kind, post_id, destination_url, utm_source, utm_medium, utm_campaign)
         values ($1, $2, $3, $4, $5, 'Post', 'instagram', 'post', $6, 'https://cardapio.exemplo.com.br/loja', 'instagram', 'social', 'post')`,
        [randomUUID(), e.tenantId, e.brandId, e.unitId, i.codigo, post],
      );
      await ownerQuery(
        `insert into liame.content_plan_item (id, tenant_id, plan_id, position, day, time_local, format, pillar, metric, photo_to_produce, idea, why, status, checks, post_id,
                                              piece_status, piece_done_at)
         values ($1, $2, $3, $4, $5::date, '18:00'::time, 'foto', 'produto', 'pedidos', '{"what": "O TRIO 08", "format": "foto", "due": "2026-11-15"}'::jsonb,
                 'O TRIO 08 da casa', 'O produto do plano.', $6, '[]'::jsonb, $7, 'pronta', '2026-11-15T12:00:00Z')`,
        [randomUUID(), e.tenantId, id, n, i.dia, i.item, post],
      );
    }
    const pedido = (externalId: string, confirmedAt: string): PedidoLido => ({
      externalId,
      channel: 'cardapio',
      channelGroup: 'cardapio',
      status: 'confirmado',
      currency: 'BRL',
      timezone: SP,
      revenueMicros: BigInt(centavosParaMicros(3000)),
      discountMicros: 0n,
      refundedMicros: 0n,
      couponCode: null,
      customer: null,
      isNewCustomer: null,
      placedAt: null,
      confirmedAt,
      cancelledAt: null,
      version: 1n,
      sourceUpdatedAt: confirmedAt,
      items: [{ externalId: 'a', name: 'TRIO 08', quantity: '1', revenueMicros: centavosParaMicros(3000), costMicros: centavosParaMicros(1000) }],
    });
    // Contam o1 e o2 (o post que saiu); o3 é do post que não saiu, o4 do item tirado, o5 de hoje (depois de ontem).
    const pedidos: [string, string, string][] = [
      ['o1', '2026-11-18T23:00:00Z', 'LKMETA01'],
      ['o2', '2026-11-21T23:00:00Z', 'LKMETA01'],
      ['o3', '2026-11-20T23:00:00Z', 'LKMETA02'],
      ['o4', '2026-11-21T23:30:00Z', 'LKMETA03'],
      ['o5', '2026-11-28T14:00:00Z', 'LKMETA01'],
    ];
    await withTenant(database.db, e.tenantId, async (tx) => {
      const r = await gravarPedidos(
        tx,
        { tenantId: e.tenantId, brandId: e.brandId, unitId: e.unitId, connectedAccountId: lojaRegem, provider: 'regem' },
        pedidos.map(([x, quando]) => pedido(x, quando)),
      );
      await gravarToques(
        tx,
        { tenantId: e.tenantId, brandId: e.brandId, connectedAccountId: lojaRegem },
        pedidos.map(([x, quando, codigo]) => ({ externalId: `t-${x}`, kind: 'clique' as const, occurredAt: new Date(Date.parse(quando) - 30 * 60_000).toISOString(), orderExternalId: x, linkCode: codigo })),
      );
      await atribuirPedidos(tx, { tenantId: e.tenantId, orderIds: r.alterados.map((a) => a.id), gatilho: 'pedidos' });
    });
    const d = await naEmpresa(() => planos.detalhe(auth, id, AGORA));
    // 2 pedidos; a parte da meta dos 12 dias é 12: abaixo.
    expect(d.goal_progress).toEqual({ metric: 'pedidos_pelo_link', target: 30, realized: 2, from: '2026-11-16', to: '2026-11-27', situation: 'abaixo', reason: null });
  }, 60_000);
});
