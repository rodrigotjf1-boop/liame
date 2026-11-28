import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { runMigrations } from '@liame/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { diasAntes } from '../../src/regiao/demanda.js';
import { diaEmBrasilia } from '../../src/regiao/semana.js';
import { enableMfa, ownerQuery, resetIpRateLimits, signupAndLogin, startApi, type TestApi } from '../helpers/api.js';
import { ligarFlagDaEmpresa } from '../helpers/meta-de-mentira.js';
import { hasDb, OWNER_URL } from './env.js';

// Plano de conteúdo, PC1, parte 2 (seção 5.1), contra Postgres: a rota `GET /v1/content/instagram-xray` lê as
// publicações que a leitura de "Do seu Instagram" guarda e devolve o raio-x por código; sem a função, sem a conta e com
// duas contas, só a disponibilidade; os pedidos por hora só com o Regem ligado.

const HOJE = diaEmBrasilia(new Date());

describe.skipIf(!hasDb)('Plano de conteúdo: o raio-x do Instagram por código (PC1, parte 2)', () => {
  let api: TestApi;
  let cookie: string;
  let tenantId: string;
  let brandId: string;
  const contaIg = randomUUID();

  beforeAll(async () => {
    await runMigrations({ connectionString: OWNER_URL, dir: resolve(process.cwd(), '../../packages/database/migrations') });
    api = await startApi();
    await resetIpRateLimits();
    const s = await signupAndLogin(api, undefined, 'Raio-x do Instagram');
    cookie = s.cookie;
    await enableMfa(api, cookie);
    tenantId = s.me.active_organization_id as string;
    brandId = (await ownerQuery<{ id: string }>(`select id from liame.brand where tenant_id = $1 limit 1`, [tenantId]))[0]!.id;
    await ownerQuery(`insert into liame.unit (id, tenant_id, brand_id, name) values (gen_random_uuid(), $1, $2, 'Loja Tijuca')`, [tenantId, brandId]);
  }, 120_000);

  afterAll(async () => {
    await ligarFlagDaEmpresa(api, 'plano_conteudo', tenantId, false);
    await api?.close();
  });

  const raioX = () => api.call('GET', `/v1/content/instagram-xray?brand_id=${brandId}`, { cookie });

  it('desligada e sem a conta: só a disponibilidade; a marca de fora é 404', async () => {
    const r = await raioX();
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ availability: { status: 'desligado_pela_liame' }, reading: null, xray: null, sales_by_hour: null });
    await ligarFlagDaEmpresa(api, 'plano_conteudo', tenantId, true);
    expect((await raioX()).body).toMatchObject({ availability: { status: 'sem_conta' }, xray: null });
    expect((await api.call('GET', `/v1/content/instagram-xray?brand_id=${randomUUID()}`, { cookie })).status).toBe(404);
  });

  it('com a conta e as publicações guardadas: a leitura, os formatos, o quando, a tendência; os pedidos por hora com o Regem', async () => {
    await ligarFlagDaEmpresa(api, 'plano_conteudo', tenantId, true);
    await ownerQuery(
      `insert into liame.connected_account (id, tenant_id, brand_id, provider, external_id, name, currency, timezone) values ($1, $2, $3, 'instagram', $4, '@misterburgers', 'BRL', 'America/Sao_Paulo')`,
      [contaIg, tenantId, brandId, `ig-${randomUUID().slice(0, 8)}`],
    );
    await ownerQuery(
      `insert into liame.sync_state (connected_account_id, dataset, tenant_id, expected_every_minutes, last_success_at, cursor)
       values ($1, 'instagram_publicacoes', $2, 1440, now(), jsonb_build_object('proxima', '2030-01-01T00:00:00.000Z'))`,
      [contaIg, tenantId],
    );
    // 2 Reels e 6 fotos nas 4 semanas até ontem, às 18h (São Paulo); 1 foto sem os números ainda.
    const publicar = (id: string, kind: string, dia: string, alcance: number | null, envios: number) =>
      ownerQuery(
        `insert into liame.instagram_media (connected_account_id, tenant_id, brand_id, media_id, kind, caption, published_at, reach, views, likes, comments, saved, shares, metrics_read_at)
         values ($1, $2, $3, $4, $5, 'Peça pelo link #burger', $6::timestamptz, $7, $7, 1, 1, 0, $8, case when $7::bigint is null then null else now() end)`,
        [contaIg, tenantId, brandId, id, kind, `${dia}T18:00:00-03:00`, alcance, envios],
      );
    await publicar('r1', 'reels', diasAntes(HOJE, 3), 3000, 15);
    await publicar('r2', 'reels', diasAntes(HOJE, 10), 1000, 5);
    for (let i = 0; i < 6; i++) await publicar(`f${i}`, 'foto', diasAntes(HOJE, 4 + i), 500 + i * 100, 1);
    await publicar('f-nova', 'foto', diasAntes(HOJE, 2), null, 0);

    const r = await raioX();
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({
      availability: { status: 'disponivel' },
      reading: { situation: 'lido', next_at: '2030-01-01T00:00:00.000Z', metrics_permission: true },
      // Sem o Regem ligado: sem os pedidos por hora.
      sales_by_hour: null,
    });
    const x = r.body.xray;
    expect(x.coverage).toMatchObject({ posts: 9, with_metrics: 8, first_read_done: false });
    expect(x.formats.find((f: { kind: string }) => f.kind === 'reels')).toMatchObject({ posts: 2, test: true, reach_mean: 2000, reach_median: 2000, shares_per_1000: 5 });
    expect(x.formats.find((f: { kind: string }) => f.kind === 'foto')).toMatchObject({ posts: 7, test: false, reach_mean: 750, reach_median: 750 });
    // Todos às 18h no fuso da loja: só a faixa do fim da tarde.
    expect(new Set(x.when.grid.map((g: { band: string }) => g.band))).toEqual(new Set(['fim_da_tarde']));
    expect(x.trend.last).toMatchObject({ from: diasAntes(HOJE, 28), to: diasAntes(HOJE, 1), posts: 9 });
    expect(x.captions).toMatchObject({ with_call_pct: 100, top_hashtags: [{ tag: '#burger', posts: 9 }] });

    // Com o Regem e um pedido às 20h: os pedidos por hora.
    const contaRegem = randomUUID();
    await ownerQuery(
      `insert into liame.connected_account (id, tenant_id, brand_id, provider, external_id, name, currency, timezone) values ($1, $2, $3, 'regem', $4, 'Loja', 'BRL', 'America/Sao_Paulo')`,
      [contaRegem, tenantId, brandId, `loja-${randomUUID().slice(0, 8)}`],
    );
    await ownerQuery(
      `insert into liame.order_fact (id, tenant_id, brand_id, connected_account_id, provider, external_id, channel, channel_group, status, currency, timezone,
                                     revenue_micros, placed_at, confirmed_at, source_version, source_updated_at)
       values (gen_random_uuid(), $1, $2, $3, 'regem', $4, 'cardapio', 'cardapio', 'confirmado', 'BRL', 'America/Sao_Paulo', 30000000, $5::timestamptz, $5::timestamptz, 1, now())`,
      [tenantId, brandId, contaRegem, `p-${randomUUID().slice(0, 8)}`, `${diasAntes(HOJE, 3)}T20:15:00-03:00`],
    );
    const comRegem = await raioX();
    expect(comRegem.body.sales_by_hour).toHaveLength(24);
    expect(comRegem.body.sales_by_hour[20]).toBe(1);
    expect(comRegem.body.sales_by_hour.reduce((t: number, n: number) => t + n, 0)).toBe(1);
  });

  it('duas contas do Instagram na marca: a tela pede uma só', async () => {
    await ownerQuery(
      `insert into liame.connected_account (id, tenant_id, brand_id, provider, external_id, name, currency, timezone) values (gen_random_uuid(), $1, $2, 'instagram', $3, '@outra', 'BRL', 'America/Sao_Paulo')`,
      [tenantId, brandId, `ig-${randomUUID().slice(0, 8)}`],
    );
    expect((await raioX()).body).toMatchObject({ availability: { status: 'duas_contas' }, xray: null });
  });
});
