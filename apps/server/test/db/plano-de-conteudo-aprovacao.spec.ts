import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { ContentPlanDetailResponse } from '@liame/contracts';
import { runMigrations } from '@liame/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DATABASE } from '../../src/database/database.module.js';
import { FlagService } from '../../src/flags/flag.service.js';
import { diasAntes } from '../../src/regiao/demanda.js';
import { diaEmBrasilia } from '../../src/regiao/semana.js';
import { PlanoDeConteudoLoop } from '../../src/worker/plano-de-conteudo-loop.js';
import type { PlanoDeConteudoEstrategista } from '../../src/worker/plano-de-conteudo.service.js';
import { enableMfa, ownerQuery, resetIpRateLimits, signupAndLogin, startApi, type TestApi } from '../helpers/api.js';
import { ligarFlagDaEmpresa } from '../helpers/meta-de-mentira.js';
import { hasDb, OWNER_URL } from './env.js';

// Plano de conteúdo, PC5, parte 3 (sem migration), contra Postgres: o calendário proposto se aprova com um clique, com o
// hash do que a pessoa viu (D-PC-22); tirar e voltar um item muda o hash e se desfaz até aprovar (D-PC-23); o calendário
// que mudou depois de aberto não se aprova; o aprovado não muda mais; recusar libera o próximo; e a fila encerra o
// aprovado e o proposto cujo último dia passou.

const HOJE = diaEmBrasilia(new Date());
const depois = (n: number) => diasAntes(HOJE, -n);

describe.skipIf(!hasDb)('Plano de conteúdo: aprovar, recusar, tirar e voltar item (PC5, parte 3)', () => {
  let api: TestApi;
  let cookie: string;
  let tenantId: string;
  let brandId: string;

  beforeAll(async () => {
    await runMigrations({ connectionString: OWNER_URL, dir: resolve(process.cwd(), '../../packages/database/migrations') });
    api = await startApi();
    await resetIpRateLimits();
    const s = await signupAndLogin(api, undefined, 'Aprovar plano');
    cookie = s.cookie;
    await enableMfa(api, cookie);
    tenantId = s.me.active_organization_id as string;
    brandId = (await ownerQuery<{ id: string }>(`select id from liame.brand where tenant_id = $1 limit 1`, [tenantId]))[0]!.id;
    await ligarFlagDaEmpresa(api, 'plano_conteudo', tenantId, true);
    await ligarFlagDaEmpresa(api, 'stories', tenantId, true);
  }, 120_000);

  afterAll(async () => {
    await ligarFlagDaEmpresa(api, 'plano_conteudo', tenantId, false);
    await ligarFlagDaEmpresa(api, 'stories', tenantId, false);
    await api?.close();
  });

  /** Um plano proposto com três itens, como o Estrategista grava (parte 2). */
  async function proposto(): Promise<{ id: string; itens: string[] }> {
    // Um plano por vez na marca (D-PC-20): o que está em andamento sai, e o aprovado que ainda cobre o período se encerra.
    await ownerQuery(
      `update liame.content_plan set status = case when status = 'aprovado' then 'encerrado' else 'cancelado' end
        where brand_id = $1 and (status in ('montando', 'proposto') or (status = 'aprovado' and to_day >= $2::date))`,
      [brandId, depois(1)],
    );
    const r = await api.call('POST', '/v1/content/plans', {
      cookie,
      body: { brand_id: brandId, from: depois(1), to: depois(7), objective: 'engajamento', channels: ['instagram'], mix: { reels: 0, carrossel: 1, foto: 1, story: 1 } },
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const id = r.body.id as string;
    const itens = [randomUUID(), randomUUID(), randomUUID()];
    const produzir = JSON.stringify({ what: 'O trio de perto', format: 'foto', due: depois(1) });
    for (const [n, item] of itens.entries()) {
      await ownerQuery(
        `insert into liame.content_plan_item (id, tenant_id, plan_id, position, day, time_local, format, pillar, metric, photo_to_produce, idea, why, checks)
         values ($1, $2, $3, $4, $5::date, '18:30', $6, 'produto', 'salvos', $7::jsonb, 'O trio de perto.', 'O objetivo pede salvos.', '[]'::jsonb)`,
        [item, tenantId, id, n, depois(n + 1), ['foto', 'carrossel', 'story'][n], produzir],
      );
    }
    await ownerQuery(`update liame.content_plan set status = 'proposto', summary = 'Três itens para a semana.' where id = $1`, [id]);
    return { id, itens };
  }
  const ver = async (id: string) => {
    const r = await api.call('GET', `/v1/content/plans/${id}`, { cookie });
    expect(r.status).toBe(200);
    return ContentPlanDetailResponse.parse(r.body);
  };

  it('tira e volta um item (o hash muda e volta), recusa o calendário que mudou depois de aberto e aprova o que a pessoa viu', async () => {
    const { id, itens } = await proposto();
    const aberto = await ver(id);
    expect(aberto.content_hash).toMatch(/^[0-9a-f]{64}$/);

    // Tirar muda o hash; voltar desfaz.
    const tirado = await api.call('POST', `/v1/content/plans/${id}/items/${itens[1]}/remove`, { cookie });
    expect(tirado.status, JSON.stringify(tirado.body)).toBe(200);
    expect(tirado.body.items.find((i: { id: string }) => i.id === itens[1]).status).toBe('tirado');
    expect(tirado.body.content_hash).not.toBe(aberto.content_hash);
    expect((await api.call('POST', `/v1/content/plans/${id}/items/${itens[1]}/remove`, { cookie })).status).toBe(409);
    const devolvido = await api.call('POST', `/v1/content/plans/${id}/items/${itens[1]}/restore`, { cookie });
    expect(devolvido.status).toBe(200);
    expect(devolvido.body.content_hash).toBe(aberto.content_hash);
    expect((await api.call('POST', `/v1/content/plans/${id}/items/${randomUUID()}/remove`, { cookie })).status).toBe(404);

    // O calendário mudou depois de aberto: o hash velho não aprova.
    const semUm = await api.call('POST', `/v1/content/plans/${id}/items/${itens[2]}/remove`, { cookie });
    const aprovarVelho = await api.call('POST', `/v1/content/plans/${id}/approve`, { cookie, body: { content_hash: aberto.content_hash } });
    expect(aprovarVelho.status).toBe(409);
    expect(aprovarVelho.body.code).toBe('plano-mudou');

    // Com o hash do que está na tela, aprova: os que valem passam a aprovado, o tirado fica tirado.
    const aprovado = await api.call('POST', `/v1/content/plans/${id}/approve`, { cookie, body: { content_hash: semUm.body.content_hash } });
    expect(aprovado.status, JSON.stringify(aprovado.body)).toBe(200);
    expect(aprovado.body.plan).toMatchObject({ status: 'aprovado' });
    expect(aprovado.body.plan.approved_at).not.toBeNull();
    expect(aprovado.body.items.map((i: { status: string }) => i.status)).toEqual(['aprovado', 'aprovado', 'tirado']);
    expect((await ownerQuery<{ content_hash: string }>(`select content_hash from liame.content_plan where id = $1`, [id]))[0]!.content_hash).toBe(semUm.body.content_hash);
    const auditoria = await ownerQuery<{ action: string }>(`select action from liame.audit_event where tenant_id = $1 and resource_id = $2 order by occurred_at, id`, [tenantId, id]);
    expect(auditoria.map((a) => a.action)).toEqual(expect.arrayContaining(['plano_conteudo.tirar_item', 'plano_conteudo.voltar_item', 'plano_conteudo.aprovar']));

    // O aprovado não muda mais nem se cancela.
    expect((await api.call('POST', `/v1/content/plans/${id}/approve`, { cookie, body: { content_hash: semUm.body.content_hash } })).status).toBe(409);
    expect((await api.call('POST', `/v1/content/plans/${id}/items/${itens[2]}/restore`, { cookie })).status).toBe(409);
    expect((await api.call('POST', `/v1/content/plans/${id}/reject`, { cookie })).status).toBe(409);
    expect((await api.call('POST', `/v1/content/plans/${id}/cancel`, { cookie })).status).toBe(409);
    // Pedido fora do formato.
    expect((await api.call('POST', `/v1/content/plans/${id}/approve`, { cookie, body: { content_hash: 'x' } })).status).toBe(400);
  });

  it('a foto de Fotos apagada de vez não trava: o item fica sem foto, e a rotina das peças troca ou tira o item (ERR da 0172)', async () => {
    const { id, itens } = await proposto();
    const foto = randomUUID();
    await ownerQuery(
      `insert into liame.brand_photo (id, tenant_id, brand_id, status, object_key, sha256, bytes, width, height, product, description)
       values ($1, $2, $3, 'pronta', $4, $5, 1000, 800, 800, 'Trio', 'O trio de perto')`,
      [foto, tenantId, brandId, `t/${tenantId}/b/${brandId}/foto_produto/${foto}.jpg`, 'c'.repeat(64)],
    );
    // O item usa a foto de Fotos, sem "Foto a produzir".
    await ownerQuery(`update liame.content_plan_item set photo_id = $2, photo_to_produce = null where id = $1`, [itens[0], foto]);
    // A rotina de Fotos apaga a foto de vez (o escopo de sistema): o `on delete set null` não pode esbarrar numa regra.
    await ownerQuery(`delete from liame.brand_photo where id = $1`, [foto]);
    const item = (await ownerQuery<{ photo_id: string | null; photo_to_produce: unknown }>(`select photo_id, photo_to_produce from liame.content_plan_item where id = $1`, [itens[0]]))[0]!;
    expect(item).toEqual({ photo_id: null, photo_to_produce: null });
    expect((await ver(id)).items[0]!.photo_id).toBeNull();
  });

  it('o calendário vazio não se aprova; recusar libera o próximo pedido', async () => {
    const { id, itens } = await proposto();
    let ultimo = '';
    for (const item of itens) ultimo = (await api.call('POST', `/v1/content/plans/${id}/items/${item}/remove`, { cookie })).body.content_hash;
    const vazio = await api.call('POST', `/v1/content/plans/${id}/approve`, { cookie, body: { content_hash: ultimo } });
    expect(vazio.status).toBe(409);
    expect(vazio.body.code).toBe('plano-vazio');
    const recusado = await api.call('POST', `/v1/content/plans/${id}/reject`, { cookie });
    expect(recusado.status, JSON.stringify(recusado.body)).toBe(200);
    expect(recusado.body.status).toBe('recusado');
    // Com o recusado, outro plano pode ser pedido para o mesmo período.
    const outro = await api.call('POST', '/v1/content/plans', {
      cookie,
      body: { brand_id: brandId, from: depois(1), to: depois(7), objective: 'marca', channels: ['instagram'], mix: { reels: 1, carrossel: 0, foto: 0, story: 0 } },
    });
    expect(outro.status, JSON.stringify(outro.body)).toBe(201);
  });

  it('a fila encerra o aprovado e o proposto cujo último dia passou', async () => {
    const { id } = await proposto();
    const aprovado = await proposto();
    const hash = (await ver(aprovado.id)).content_hash;
    expect((await api.call('POST', `/v1/content/plans/${aprovado.id}/approve`, { cookie, body: { content_hash: hash } })).status).toBe(200);
    // O aprovado passa para o passado (senão ele impede o próximo, D-PC-20); o proposto anterior foi cancelado pelo
    // `proposto()` seguinte (um por marca); um terceiro fica proposto e também vai para o passado.
    const noPassado = (ids: string[]) =>
      ownerQuery(`update liame.content_plan set from_day = $2::date, to_day = $3::date where id = any($1::uuid[])`, [ids, diasAntes(HOJE, 9), diasAntes(HOJE, 2)]);
    await noPassado([aprovado.id]);
    const parado = await proposto();
    await noPassado([parado.id]);
    const flags = api.app.get(FlagService);
    // Sem plano montando, a fila não chama o Estrategista: o de mentira não é usado.
    const loop = new PlanoDeConteudoLoop(api.app.get(DATABASE), flags, {} as PlanoDeConteudoEstrategista);
    expect(await loop.executarLote(5, { tenantIds: [tenantId] })).toEqual([]);
    const situacoes = await ownerQuery<{ id: string; status: string }>(`select id, status from liame.content_plan where id = any($1::uuid[])`, [[id, aprovado.id, parado.id]]);
    expect(Object.fromEntries(situacoes.map((s) => [s.id, s.status]))).toEqual({ [id]: 'cancelado', [aprovado.id]: 'encerrado', [parado.id]: 'encerrado' });
  });
});
