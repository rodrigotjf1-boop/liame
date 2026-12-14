import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { runMigrations } from '@liame/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { diasAntes } from '../../src/regiao/demanda.js';
import { diaEmBrasilia } from '../../src/regiao/semana.js';
import { enableMfa, ownerQuery, resetIpRateLimits, signupAndLogin, startApi, type TestApi } from '../helpers/api.js';
import { ligarFlagDaEmpresa } from '../helpers/meta-de-mentira.js';
import { hasDb, OWNER_URL } from './env.js';

// Plano de conteúdo, PC5, parte 1 (migration 0172), contra Postgres: pedir, ver e cancelar um plano, com a função
// `plano_conteudo`; um plano montando ou proposto por marca (D-PC-20), o aprovado só se o novo começa depois dele; o
// intervalo de 1 a 31 dias de hoje em diante (D-PC-4); o Instagram sempre entre os canais e ao menos um formato.

const HOJE = diaEmBrasilia(new Date());
const depois = (n: number) => diasAntes(HOJE, -n);

describe.skipIf(!hasDb)('Plano de conteúdo: pedir, ver e cancelar (PC5, parte 1)', () => {
  let api: TestApi;
  let cookie: string;
  let tenantId: string;
  let brandId: string;

  beforeAll(async () => {
    await runMigrations({ connectionString: OWNER_URL, dir: resolve(process.cwd(), '../../packages/database/migrations') });
    api = await startApi();
    await resetIpRateLimits();
    const s = await signupAndLogin(api, undefined, 'Plano de conteudo');
    cookie = s.cookie;
    await enableMfa(api, cookie);
    tenantId = s.me.active_organization_id as string;
    brandId = (await ownerQuery<{ id: string }>(`select id from liame.brand where tenant_id = $1 limit 1`, [tenantId]))[0]!.id;
    await ownerQuery(`insert into liame.unit (id, tenant_id, brand_id, name) values (gen_random_uuid(), $1, $2, 'Loja Tijuca')`, [tenantId, brandId]);
  }, 120_000);

  afterAll(async () => {
    await ligarFlagDaEmpresa(api, 'plano_conteudo', tenantId, false);
    await ligarFlagDaEmpresa(api, 'stories', tenantId, false);
    await api?.close();
  });

  const pedido = (o: Record<string, unknown> = {}) => ({
    brand_id: brandId,
    from: HOJE,
    to: depois(6),
    objective: 'engajamento',
    channels: ['instagram', 'pagina'],
    mix: { reels: 1, carrossel: 1, foto: 2, story: 4 },
    ...o,
  });
  const pedir = (o: Record<string, unknown> = {}) => api.call('POST', '/v1/content/plans', { cookie, body: pedido(o) });
  const listar = () => api.call('GET', `/v1/content/plans?brand_id=${brandId}`, { cookie });

  it('com a função desligada, pedir volta 409 e a lista diz desligado', async () => {
    const r = await pedir();
    expect(r.status, JSON.stringify(r.body)).toBe(409);
    expect((await listar()).body).toMatchObject({ availability: { status: 'desligado_pela_liame' }, plans: [] });
  });

  it('pede, vê, recusa o segundo, cancela e pede de novo; os pedidos inválidos', async () => {
    await ligarFlagDaEmpresa(api, 'plano_conteudo', tenantId, true);
    await ligarFlagDaEmpresa(api, 'stories', tenantId, true);
    const criado = await pedir({ highlight: { kind: 'produto', ref: 'trio-08', label: 'TRIO 08' } });
    expect(criado.status, JSON.stringify(criado.body)).toBe(201);
    expect(criado.body).toMatchObject({
      status: 'montando',
      from: HOJE,
      to: depois(6),
      objective: 'engajamento',
      channels: ['instagram', 'pagina'],
      mix: { reels: 1, carrossel: 1, foto: 2, story: 4 },
      daily_cap: { feed: 1, stories: 3, feed_gap_min: 180 },
      highlight: { kind: 'produto', ref: 'trio-08', label: 'TRIO 08' },
      ai_cost_usd: null,
    });
    const id = criado.body.id as string;

    // Um plano por marca: o segundo é 409.
    const segundo = await pedir();
    expect(segundo.status).toBe(409);
    expect(segundo.body.type ?? segundo.body.code ?? JSON.stringify(segundo.body)).toContain('plano-em-andamento');

    expect((await listar()).body.plans.map((p: { id: string }) => p.id)).toEqual([id]);
    const detalhe = await api.call('GET', `/v1/content/plans/${id}`, { cookie });
    expect(detalhe.body).toMatchObject({ plan: { id, status: 'montando' }, items: [] });
    expect((await api.call('GET', `/v1/content/plans/${randomUUID()}`, { cookie })).status).toBe(404);

    const cancelado = await api.call('POST', `/v1/content/plans/${id}/cancel`, { cookie });
    expect(cancelado.status, JSON.stringify(cancelado.body)).toBe(200);
    expect(cancelado.body.status).toBe('cancelado');
    // Cancelado não se cancela de novo.
    expect((await api.call('POST', `/v1/content/plans/${id}/cancel`, { cookie })).status).toBe(409);

    // Inválidos.
    expect((await pedir({ from: diasAntes(HOJE, 1) })).status).toBe(422);
    expect((await pedir({ to: depois(31) })).status).toBe(422);
    expect((await pedir({ to: diasAntes(HOJE, 1) })).status).toBe(422);
    expect((await pedir({ mix: { reels: 0, carrossel: 0, foto: 0, story: 0 } })).status).toBe(422);
    expect((await pedir({ channels: ['pagina'] })).status).toBe(422);
    expect((await pedir({ objective: 'vender' })).status).toBe(400);

    // O aprovado que cobre o intervalo impede o próximo; o seguinte começa no dia depois dele.
    const aprovado = await pedir({ to: depois(3) });
    expect(aprovado.status).toBe(201);
    await ownerQuery(
      `update liame.content_plan set status = 'aprovado', approved_at = now(), content_hash = $2 where id = $1`,
      [aprovado.body.id, 'a'.repeat(64)],
    );
    expect((await pedir({ from: depois(3), to: depois(9) })).status).toBe(409);
    expect((await pedir({ from: depois(4), to: depois(9) })).status).toBe(201);
  });

  it('com os Stories desligados (D-PC-95, a PC17): o pedido com Story é 422 stories-desligados; sem Story segue; a lista e o detalhe dizem', async () => {
    const umPlano = (await listar()).body.plans[0] as { id: string };
    expect((await listar()).body).toMatchObject({ stories_enabled: true });
    await ligarFlagDaEmpresa(api, 'stories', tenantId, false);
    const recusado = await pedir({ from: depois(10), to: depois(16) });
    expect(recusado.status, JSON.stringify(recusado.body)).toBe(422);
    expect(recusado.body.type ?? recusado.body.code ?? JSON.stringify(recusado.body)).toContain('stories-desligados');
    // Sem Story, o pedido passa da conferência dos Stories e para na regra de um plano por vez (o da parte de cima).
    const semStory = await pedir({ from: depois(10), to: depois(16), mix: { reels: 1, carrossel: 1, foto: 2, story: 0 } });
    expect(semStory.body.type ?? semStory.body.code ?? JSON.stringify(semStory.body)).toContain('plano-em-andamento');
    expect((await listar()).body).toMatchObject({ availability: { status: 'disponivel' }, stories_enabled: false });
    expect((await api.call('GET', `/v1/content/plans/${umPlano.id}`, { cookie })).body).toMatchObject({ stories_enabled: false });
  });
});
