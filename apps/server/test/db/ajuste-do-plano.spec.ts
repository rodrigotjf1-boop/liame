import { randomBytes, randomUUID } from 'node:crypto';
import { ContentPlanAdjustment, ContentPlanAdjustmentsResponse, ContentPlanDetailResponse } from '@liame/contracts';
import type { Database } from '@liame/database';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hashDoAjuste } from '../../src/conteudo/ajuste.js';
import { diaNoFuso, instanteLocal, somarDias } from '../../src/conteudo/pecas.js';
import { DATABASE } from '../../src/database/database.module.js';
import { FlagService } from '../../src/flags/flag.service.js';
import { chaveDoVideo } from '../../src/fotos/conferencia.js';
import { AjusteDoPlanoRotina } from '../../src/worker/ajuste-do-plano.service.js';
import { enableMfa, ownerQuery, resetIpRateLimits, signupAndLogin, startApi, type TestApi } from '../helpers/api.js';
import { ligarFlagDaEmpresa } from '../helpers/meta-de-mentira.js';
import { hasDb } from './env.js';

// PC8, parte 1 (`plano-conteudo.md` §7.5; D-PC-28; migration 0177): o ajuste da semana do plano de conteúdo e o aviso
// do fim, contra o Postgres (sem IA, sem a Meta). O que se prova aqui:
//   - o ajuste nasce na segunda às 9h, no fuso da loja (antes, não), uma vez só, com as três regras do "o que mudar" sobre
//     as medidas da marca (de um plano anterior): o formato abaixo por 3 semanas perde espaço, a hora que rendeu mais
//     ganha espaço e o tema que foi bem volta com outra foto do mesmo produto; só nas semanas cujo lote ainda não abriu (o
//     item da semana aberta não muda);
//   - aprovar com um clique: o hash do ajuste confere (o outro é 409), as mudanças entram nos itens, a da semana que abriu
//     depois da proposta fica de fora, o mix acompanha, o hash do calendário aprovado é recalculado e registrado, e a
//     auditoria registra; o aprovado não se aprova de novo;
//   - sem mudança: o registro `sem_mudanca`, com a nota de cada regra; recusar deixa o plano como está; o calendário que
//     mudou depois do ajuste (409 `plano-mudou`); o ajuste vencido (409 `ajuste-expirado`) e a rotina que expira o vencido
//     e o do plano que saiu de `aprovado`;
//   - o aviso do fim do plano na Atenção, 5 dias antes do último dia, sem o próximo pedido e com a função ligada;
//   - as regras novas da tabela (V119).
// O relógio é fixo no dia da semana (V194): a segunda-feira a 3 semanas da que vem, no fuso da loja (as medidas do plano
// anterior ficam nas 3 semanas antes dela).

const SP = 'America/Sao_Paulo';
const HOJE = diaNoFuso(new Date(), SP);
const PROXIMA = somarDias(HOJE, (8 - new Date(`${HOJE}T12:00:00Z`).getUTCDay()) % 7 || 7);
/** A segunda do ajuste. */
const M = somarDias(PROXIMA, 21);
const dia = (n: number) => somarDias(M, n);
const as = (d: string, hora: string) => instanteLocal(d, hora, SP);

type Item = { id: string; day: string; time: string; format: string; pillar: string; idea: string; product_code: string | null; photo_id: string | null; photo_to_produce: { format: string } | null; checks: unknown[] };

describe.skipIf(!hasDb)('o ajuste da semana do plano de conteúdo e o aviso do fim (PC8, parte 1)', () => {
  let api: TestApi;
  let database: Database;
  let rotina: AjusteDoPlanoRotina;
  let cookie: string;
  let tenantId: string;
  let brandId: string;
  let planId: string;
  const ids: Record<string, string> = {};
  const fotos: Record<string, string> = {};

  beforeAll(async () => {
    api = await startApi();
    await resetIpRateLimits();
    database = api.app.get(DATABASE);
    rotina = new AjusteDoPlanoRotina(database, api.app.get(FlagService));
    const s = await signupAndLogin(api, undefined, 'Brasa Ajuste do Plano');
    cookie = s.cookie;
    await enableMfa(api, cookie);
    tenantId = s.me.active_organization_id as string;
    brandId = (await ownerQuery<{ id: string }>(`select id from liame.brand where tenant_id = $1 limit 1`, [tenantId]))[0]!.id;
    await ligarFlagDaEmpresa(api, 'plano_conteudo', tenantId, true);
  }, 120_000);
  beforeEach(async () => {
    await resetIpRateLimits();
  });
  afterAll(async () => {
    await ligarFlagDaEmpresa(api, 'plano_conteudo', tenantId, false);
    await api?.close();
  });

  /** Uma foto (ou vídeo) pronta nas Fotos da marca, com o produto escrito. */
  async function midia(nome: string, kind: 'foto_produto' | 'video', produto: string | null = null): Promise<string> {
    const id = randomUUID();
    if (kind === 'video') {
      await ownerQuery(
        `insert into liame.brand_photo (id, tenant_id, brand_id, kind, status, object_key, sha256, bytes, width, height, duration_ms, media_type, has_audio, product)
         values ($1, $2, $3, 'video', 'pronta', $4, null, 1000, 1080, 1920, 24000, 'video/mp4', true, $5)`,
        [id, tenantId, brandId, chaveDoVideo(tenantId, brandId, id, 'video/mp4'), produto],
      );
    } else {
      await ownerQuery(
        `insert into liame.brand_photo (id, tenant_id, brand_id, status, object_key, sha256, bytes, width, height, product, description)
         values ($1, $2, $3, 'pronta', $4, $5, 1000, 800, 800, $6, '')`,
        [id, tenantId, brandId, `t/${tenantId}/b/${brandId}/foto_produto/${id}.jpg`, randomBytes(32).toString('hex'), produto],
      );
    }
    fotos[nome] = id;
    return id;
  }
  /** Um item do plano, aprovado. */
  async function item(
    plano: string,
    nome: string,
    o: { day: string; time: string; format: string; foto?: string; produzir?: boolean; idea?: string; product?: string; piece?: string; metric?: string },
  ): Promise<string> {
    const id = randomUUID();
    ids[nome] = id;
    const produzir = o.produzir ? JSON.stringify({ what: 'A foto do dia', format: o.format === 'reels' ? 'video' : 'foto', due: somarDias(o.day, -6) }) : null;
    await ownerQuery(
      `insert into liame.content_plan_item (id, tenant_id, plan_id, position, day, time_local, format, pillar, metric, photo_id, photo_to_produce, idea, why, product_code,
                                            status, checks, piece_status, piece_done_at)
       values ($1, $2, $3, $4, $5::date, $6::time, $7, 'produto', $8, $9, $10::jsonb, $11, 'O objetivo pede alcance.', $12, 'aprovado', '[]'::jsonb, $13, $14)`,
      [
        id,
        tenantId,
        plano,
        Object.keys(ids).length,
        o.day,
        o.time,
        o.format,
        o.metric ?? 'alcance',
        o.foto ?? null,
        produzir,
        o.idea ?? `A ideia do item ${nome}`,
        o.product ?? null,
        o.piece ?? null,
        o.piece === 'pronta' ? new Date().toISOString() : null,
      ],
    );
    return id;
  }
  /** A medida final (7 dias) de um item do plano anterior, com o selo. */
  const medida = (plano: string, itemId: string, format: string, diff: number, metric = 'alcance') =>
    ownerQuery(
      `insert into liame.content_plan_measure (id, tenant_id, plan_id, item_id, span, format, metric, due_at, deadline_at, status, result, value, baseline, diff_pct, baseline_posts, measured_at)
       values (gen_random_uuid(), $1, $2, $3, '7d', $4, $5, now(), now() + interval '1 day', 'feito', $6, $7, 1000, $8, 6, now())`,
      [tenantId, plano, itemId, format, metric, diff >= 20 ? 'acima' : diff <= -20 ? 'abaixo' : 'na_media', 1000 + diff * 10, diff],
    );
  const itens = async (): Promise<Record<string, Item>> =>
    Object.fromEntries(
      (
        await ownerQuery<Item & { id: string }>(
          `select id, to_char(day, 'YYYY-MM-DD') as day, to_char(time_local, 'HH24:MI') as time, format, pillar, idea, product_code, photo_id, photo_to_produce, checks
             from liame.content_plan_item where plan_id = $1`,
          [planId],
        )
      ).map((i) => [Object.entries(ids).find(([, v]) => v === i.id)?.[0] ?? i.id, i]),
    );
  const ajustes = async () => {
    const r = await api.call('GET', `/v1/content/plans/${planId}/adjustments`, { cookie });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return ContentPlanAdjustmentsResponse.parse(r.body).adjustments;
  };
  const executar = (agora: Date) => rotina.executar(200, agora, { tenantIds: [tenantId] });

  it('nasce na segunda às 9h, uma vez só, com as três regras sobre as medidas da marca; a semana com o lote aberto não muda', async () => {
    // O plano anterior, encerrado, com as medidas das 3 semanas antes da segunda: os Reels abaixo da conta em cada uma
    // (às 20h), os carrosséis e a foto bem (às 12h), e o carrossel de "Monte o seu TRIO" 30% acima.
    const anterior = randomUUID();
    await ownerQuery(
      `insert into liame.content_plan (id, tenant_id, brand_id, status, from_day, to_day, objective, channels, mix, created_by)
       values ($1, $2, $3, 'encerrado', $4::date, $5::date, 'engajamento', '["instagram"]'::jsonb, '{"reels": 3, "carrossel": 2, "foto": 1, "story": 0}'::jsonb, null)`,
      [anterior, tenantId, brandId, dia(-21), dia(-1)],
    );
    const trio = await midia('trio', 'foto_produto', 'Trio 08');
    const passadas: Array<[string, number, string, string, number, Partial<{ idea: string; product: string; foto: string; metric: string }>]> = [
      ['m1', -20, '20:00', 'reels', -30, {}],
      ['m2', -19, '12:00', 'foto', 5, {}],
      ['m3', -13, '20:00', 'reels', -25, {}],
      ['m4', -12, '12:00', 'carrossel', 15, {}],
      ['m5', -6, '20:00', 'reels', -40, {}],
      ['m6', -5, '12:00', 'carrossel', 30, { idea: 'Monte o seu TRIO', product: 'TRIO08', foto: trio, metric: 'envios' }],
    ];
    for (const [nome, d, time, format, diff, o] of passadas) {
      const id = await item(anterior, nome, { day: dia(d), time, format, ...o });
      await medida(anterior, id, format, diff, o.metric);
    }

    // O plano de agora, aprovado antes da segunda: as semanas de -7 e 0 com o lote aberto; as de +7 e +14 ainda não.
    planId = randomUUID();
    await ownerQuery(
      `insert into liame.content_plan (id, tenant_id, brand_id, status, from_day, to_day, objective, channels, mix, content_hash, approved_by, approved_at, created_by, summary)
       values ($1, $2, $3, 'aprovado', $4::date, $5::date, 'engajamento', '["instagram"]'::jsonb, '{"reels": 6, "carrossel": 1, "foto": 2, "story": 1}'::jsonb,
               $6, null, $7, null, 'Plano do teste.')`,
      [planId, tenantId, brandId, dia(-7), dia(20), 'a'.repeat(64), as(dia(-10), '10:00').toISOString()],
    );
    for (const semana of [dia(-7), dia(0)]) {
      await ownerQuery(
        `insert into liame.content_plan_week (id, tenant_id, plan_id, week_start, status, next_attempt_at) values (gen_random_uuid(), $1, $2, $3::date, 'preparando', now())`,
        [tenantId, planId, semana],
      );
    }
    await item(planId, 'i1', { day: dia(1), time: '18:00', format: 'reels', foto: await midia('v0', 'video'), piece: 'pronta' });
    await item(planId, 'i2', { day: dia(2), time: '20:00', format: 'reels', produzir: true, piece: 'esperando' });
    await item(planId, 'i3', { day: dia(8), time: '18:00', format: 'reels', foto: await midia('v1', 'video') });
    await item(planId, 'i4', { day: dia(9), time: '20:00', format: 'reels', produzir: true });
    await item(planId, 'i5', { day: dia(10), time: '20:00', format: 'carrossel', foto: await midia('f1', 'foto_produto') });
    await item(planId, 'i6', { day: dia(15), time: '20:00', format: 'foto', foto: await midia('f2', 'foto_produto') });
    await item(planId, 'i7', { day: dia(16), time: '18:00', format: 'reels', foto: await midia('v2', 'video') });
    await item(planId, 'i8', { day: dia(17), time: '20:00', format: 'foto', foto: await midia('f3', 'foto_produto') });
    await item(planId, 'i9', { day: dia(18), time: '12:00', format: 'story', foto: await midia('f4', 'foto_produto') });
    await item(planId, 'i10', { day: dia(19), time: '18:00', format: 'reels', produzir: true });
    await midia('v-trio', 'video', 'trio  08');
    await midia('outra', 'foto_produto', 'Batata');

    // Antes das 9h da segunda, nada; às 9h, o ajuste nasce; de novo, nada (um por plano e segunda).
    expect(await executar(as(M, '08:59'))).toBe(0);
    expect(await ajustes()).toEqual([]);
    expect(await executar(as(M, '09:01'))).toBe(1);
    expect(await executar(as(M, '09:12'))).toBe(0);
    const [a] = await ajustes();
    expect(a).toMatchObject({ week_start: M, status: 'proposto', weeks: [dia(7), dia(14)], plan_hash_after: null, decided_by: null, decided_at: null });
    expect(new Date(a!.expires_at).toISOString()).toBe(as(dia(7), '09:00').toISOString());
    expect(a!.mix_before).toEqual({ reels: 6, carrossel: 1, foto: 2, story: 1 });
    expect(a!.mix_after).toEqual({ reels: 5, carrossel: 2, foto: 2, story: 1 });
    expect(a!.changes.map((c) => [c.item_id, c.rule, c.outcome])).toEqual([
      [ids.i3, 'tema_que_foi_bem', null],
      [ids.i4, 'formato_abaixo', null],
      [ids.i5, 'hora_que_rendeu', null],
      [ids.i6, 'hora_que_rendeu', null],
    ]);
    expect(a!.changes[0]!.after).toMatchObject({ idea: 'Monte o seu TRIO', product_code: 'TRIO08', photo_id: fotos['v-trio'], photo_to_produce: null });
    expect(a!.changes[1]).toMatchObject({ before: { format: 'reels' }, after: { format: 'carrossel', photo_to_produce: { format: 'foto' } } });
    expect(a!.changes[2]).toMatchObject({ before: { time: '20:00' }, after: { time: '12:00' } });
    expect(a!.rules.map((r) => [r.rule, r.changes])).toEqual([
      ['formato_abaixo', 1],
      ['hora_que_rendeu', 2],
      ['tema_que_foi_bem', 1],
    ]);
    expect(a!.basis).toMatchObject({ measured_items: 6, winner: { item_id: ids.m6, metric: 'envios', diff_pct: 30 } });
    // O hash do ajuste é o do que a pessoa vê; o do calendário de quando nasceu fica guardado.
    expect(a!.content_hash).toBe(hashDoAjuste(planId, M, a!.changes as Parameters<typeof hashDoAjuste>[2], a!.mix_after));
    expect((await ownerQuery<{ plan_hash_before: string }>(`select plan_hash_before from liame.content_plan_adjustment where id = $1`, [a!.id]))[0]!.plan_hash_before).toBe('a'.repeat(64));
    // Nada muda no plano antes da aprovação; o item da semana aberta (o Reels das 20h de quarta) não está nas mudanças.
    expect((await itens()).i4).toMatchObject({ format: 'reels' });
    expect(a!.changes.some((c) => c.item_id === ids.i2 || c.item_id === ids.i1)).toBe(false);
  });

  it('aprovar com um clique: o hash confere, as mudanças entram, a da semana que abriu fica de fora, o mix e o hash do calendário mudam', async () => {
    const [a] = await ajustes();
    const errado = await api.call('POST', `/v1/content/plans/${planId}/adjustments/${a!.id}/approve`, { cookie, body: { content_hash: 'b'.repeat(64) } });
    expect(errado.status).toBe(409);
    expect(errado.body.code).toBe('ajuste-mudou');
    expect((await api.call('POST', `/v1/content/plans/${planId}/adjustments/${a!.id}/approve`, { cookie, body: { content_hash: 'x' } })).status).toBe(400);
    expect((await api.call('POST', `/v1/content/plans/${planId}/adjustments/${randomUUID()}/approve`, { cookie, body: { content_hash: a!.content_hash } })).status).toBe(404);

    // Depois da proposta, o lote da semana de +14 abriu: a mudança do item dela (i6) fica de fora.
    await ownerQuery(`insert into liame.content_plan_week (id, tenant_id, plan_id, week_start, status, next_attempt_at) values (gen_random_uuid(), $1, $2, $3::date, 'preparando', now())`, [
      tenantId,
      planId,
      dia(14),
    ]);
    const r = await api.call('POST', `/v1/content/plans/${planId}/adjustments/${a!.id}/approve`, { cookie, body: { content_hash: a!.content_hash } });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const aprovado = ContentPlanAdjustment.parse(r.body);
    expect(aprovado).toMatchObject({ status: 'aprovado', decided_by: 'Pessoa de Teste', mix_after: { reels: 5, carrossel: 2, foto: 2, story: 1 } });
    expect(aprovado.changes.map((c) => [c.item_id, c.outcome, c.skipped_reason])).toEqual([
      [ids.i3, 'aplicada', null],
      [ids.i4, 'aplicada', null],
      [ids.i5, 'aplicada', null],
      [ids.i6, 'pulada', 'semana_abriu'],
    ]);
    const depois = await itens();
    expect(depois.i3).toMatchObject({ idea: 'Monte o seu TRIO', product_code: 'TRIO08', photo_id: fotos['v-trio'], format: 'reels', time: '18:00' });
    expect(depois.i4).toMatchObject({ format: 'carrossel', photo_to_produce: { format: 'foto' } });
    expect(depois.i5).toMatchObject({ time: '12:00' });
    expect(depois.i6).toMatchObject({ time: '20:00' });
    expect(depois.i2).toMatchObject({ format: 'reels', time: '20:00' });
    // As conferências R1 a R7 de agora vão para o item que mudou.
    expect((depois.i4!.checks as Array<{ rule: string; ok: boolean }>).map((c) => [c.rule, c.ok])).toEqual(['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7'].map((x) => [x, true]));
    // O hash do calendário aprovado é recalculado (o mesmo do detalhe) e registrado no plano e no ajuste; o mix acompanha.
    const detalhe = ContentPlanDetailResponse.parse((await api.call('GET', `/v1/content/plans/${planId}`, { cookie })).body);
    expect(aprovado.plan_hash_after).toBe(detalhe.content_hash);
    expect(detalhe.content_hash).not.toBe('a'.repeat(64));
    const plano = (await ownerQuery<{ content_hash: string; mix: Record<string, number> }>(`select content_hash, mix from liame.content_plan where id = $1`, [planId]))[0]!;
    expect(plano).toEqual({ content_hash: detalhe.content_hash, mix: { reels: 5, carrossel: 2, foto: 2, story: 1 } });
    const auditoria = await ownerQuery<{ action: string }>(`select action from liame.audit_event where tenant_id = $1 and resource_id = $2 order by occurred_at, id`, [tenantId, planId]);
    expect(auditoria.map((x) => x.action)).toContain('plano_conteudo.aprovar_ajuste');
    // O aprovado não se aprova nem se recusa de novo.
    expect((await api.call('POST', `/v1/content/plans/${planId}/adjustments/${a!.id}/approve`, { cookie, body: { content_hash: a!.content_hash } })).body.code).toBe('ajuste-nao-aprovavel');
    expect((await api.call('POST', `/v1/content/plans/${planId}/adjustments/${a!.id}/reject`, { cookie })).body.code).toBe('ajuste-nao-recusavel');
  });

  it('na segunda seguinte, com os lotes que faltam abertos: o registro `sem_mudanca`, com a nota de cada regra', async () => {
    // O lote da semana de +7 abriu na quarta (5 dias antes dela): nenhuma semana do plano pode mudar mais.
    await ownerQuery(`insert into liame.content_plan_week (id, tenant_id, plan_id, week_start, status, next_attempt_at) values (gen_random_uuid(), $1, $2, $3::date, 'preparando', now())`, [
      tenantId,
      planId,
      dia(7),
    ]);
    expect(await executar(as(dia(7), '09:01'))).toBe(1);
    const [novo] = await ajustes();
    expect(novo).toMatchObject({ week_start: dia(7), status: 'sem_mudanca', changes: [], weeks: [], mix_after: { reels: 5, carrossel: 2, foto: 2, story: 1 } });
    expect(novo!.rules.map((r) => [r.rule, r.changes, r.note])).toEqual(
      ['formato_abaixo', 'hora_que_rendeu', 'tema_que_foi_bem'].map((x) => [x, 0, 'Não há semana do plano que ainda possa mudar: os lotes das que faltam já abriram.']),
    );
    expect((await api.call('POST', `/v1/content/plans/${planId}/adjustments/${novo!.id}/approve`, { cookie, body: { content_hash: novo!.content_hash } })).body.code).toBe('ajuste-nao-aprovavel');
  });

  /** Um ajuste proposto gravado como a rotina gravaria: uma mudança de hora no item i8. */
  async function proposto(semana: string, o: { planHash?: string; vence?: Date } = {}): Promise<{ id: string; hash: string }> {
    const id = randomUUID();
    const mudancas = [{ item_id: ids.i8!, day: dia(17), rule: 'hora_que_rendeu' as const, kind: 'hora' as const, before: { time: '20:00' }, after: { time: '12:00' }, reason: 'A hora que rendeu mais ganha espaço.', outcome: null, skipped_reason: null }];
    const mix = { reels: 5, carrossel: 2, foto: 2, story: 1 };
    const hash = hashDoAjuste(planId, semana, mudancas, mix);
    const planoAgora = (await ownerQuery<{ content_hash: string }>(`select content_hash from liame.content_plan where id = $1`, [planId]))[0]!.content_hash;
    await ownerQuery(
      `insert into liame.content_plan_adjustment (id, tenant_id, plan_id, week_start, status, weeks, changes, rules, basis, mix_before, mix_after, content_hash, plan_hash_before, expires_at)
       values ($1, $2, $3, $4::date, 'proposto', '[]'::jsonb, $5::jsonb, '[]'::jsonb, '{"measured_items": 0, "formats": [], "bands": [], "winner": null}'::jsonb, $6::jsonb, $6::jsonb, $7, $8, $9)`,
      [id, tenantId, planId, semana, JSON.stringify(mudancas), JSON.stringify(mix), hash, o.planHash ?? planoAgora, (o.vence ?? as(somarDias(semana, 7), '09:00')).toISOString()],
    );
    return { id, hash };
  }

  it('recusar deixa o plano como está; o calendário que mudou depois do ajuste não se aprova', async () => {
    const p = await proposto(dia(14), { planHash: 'b'.repeat(64) });
    const mudou = await api.call('POST', `/v1/content/plans/${planId}/adjustments/${p.id}/approve`, { cookie, body: { content_hash: p.hash } });
    expect(mudou.status).toBe(409);
    expect(mudou.body.code).toBe('plano-mudou');
    const r = await api.call('POST', `/v1/content/plans/${planId}/adjustments/${p.id}/reject`, { cookie });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(ContentPlanAdjustment.parse(r.body)).toMatchObject({ status: 'recusado', decided_by: 'Pessoa de Teste' });
    expect((await itens()).i8).toMatchObject({ time: '20:00' });
    const auditoria = await ownerQuery<{ action: string }>(`select action from liame.audit_event where tenant_id = $1 and resource_id = $2`, [tenantId, planId]);
    expect(auditoria.map((x) => x.action)).toContain('plano_conteudo.recusar_ajuste');
  });

  it('o vencido não se aprova; a rotina expira o vencido e o do plano que saiu de aprovado; sem resposta, o plano segue', async () => {
    // O prazo já passou (a segunda seguinte às 9h), mas a rotina ainda não olhou: a aprovação recusa.
    const vencido = await proposto(dia(21), { vence: new Date(Date.now() - 60_000) });
    const r = await api.call('POST', `/v1/content/plans/${planId}/adjustments/${vencido.id}/approve`, { cookie, body: { content_hash: vencido.hash } });
    expect(r.status).toBe(409);
    expect(r.body.code).toBe('ajuste-expirado');
    expect(await rotina.expirar(new Date(), { tenantIds: [tenantId] })).toBe(1);
    const situacao = async (id: string) => (await ownerQuery<{ status: string }>(`select status from liame.content_plan_adjustment where id = $1`, [id]))[0]!.status;
    expect(await situacao(vencido.id)).toBe('expirado');
    expect((await itens()).i8).toMatchObject({ time: '20:00' });
    // O plano que sai de aprovado (encerrado): o proposto dele vence na volta seguinte, mesmo dentro do prazo.
    const outro = await proposto(dia(28));
    expect(await rotina.expirar(as(dia(28), '08:00'), { tenantIds: [tenantId] })).toBe(0);
    await ownerQuery(`update liame.content_plan set status = 'encerrado' where id = $1`, [planId]);
    expect(await rotina.expirar(as(dia(28), '08:00'), { tenantIds: [tenantId] })).toBe(1);
    expect(await situacao(outro.id)).toBe('expirado');
    await ownerQuery(`update liame.content_plan set status = 'aprovado' where id = $1`, [planId]);
  });

  it('as regras da tabela do ajuste (V119): cada uma recusa o caso de fora e aceita o certo', async () => {
    const certo = {
      week_start: `'${dia(35)}'::date`,
      status: "'aprovado'",
      weeks: "'[]'::jsonb",
      changes: `'[{"item_id": "x"}]'::jsonb`,
      rules: "'[]'::jsonb",
      basis: "'{}'::jsonb",
      mix_before: "'{}'::jsonb",
      mix_after: "'{}'::jsonb",
      content_hash: `'${'c'.repeat(64)}'`,
      plan_hash_before: 'null',
      plan_hash_after: `'${'d'.repeat(64)}'`,
      expires_at: 'now()',
      decided_at: 'now()',
    };
    const inserir = (o: Partial<typeof certo>) => {
      const v = { ...certo, ...o };
      const colunas = Object.keys(v);
      return ownerQuery(
        `insert into liame.content_plan_adjustment (id, tenant_id, plan_id, ${colunas.join(', ')}) values (gen_random_uuid(), $1, $2, ${colunas.map((k) => v[k as keyof typeof v]).join(', ')})`,
        [tenantId, planId],
      );
    };
    const recusa = async (o: Partial<typeof certo>, regra: string) => {
      await expect(inserir(o), regra).rejects.toMatchObject({ code: '23514', constraint: regra });
    };
    await recusa({ week_start: `'${dia(36)}'::date` }, 'content_plan_adjustment_segunda');
    await recusa({ status: "'pendente'", decided_at: 'null' }, 'content_plan_adjustment_situacao');
    await recusa({ weeks: "'{}'::jsonb" }, 'content_plan_adjustment_semanas');
    await recusa({ weeks: `'${JSON.stringify(Array.from({ length: 7 }, (_, k) => dia(7 * k)))}'::jsonb` }, 'content_plan_adjustment_semanas');
    await recusa({ changes: "'{}'::jsonb" }, 'content_plan_adjustment_mudancas');
    await recusa({ changes: "'[]'::jsonb" }, 'content_plan_adjustment_com_mudanca');
    await recusa({ status: "'sem_mudanca'", decided_at: 'null' }, 'content_plan_adjustment_com_mudanca');
    await recusa({ rules: "'{}'::jsonb" }, 'content_plan_adjustment_regras');
    await recusa({ basis: "'[]'::jsonb" }, 'content_plan_adjustment_base');
    await recusa({ mix_after: "'[]'::jsonb" }, 'content_plan_adjustment_mix');
    await recusa({ content_hash: "'x'" }, 'content_plan_adjustment_hash');
    await recusa({ plan_hash_before: "'y'" }, 'content_plan_adjustment_hash');
    await recusa({ decided_at: 'null' }, 'content_plan_adjustment_decisao');
    await recusa({ status: "'expirado'" }, 'content_plan_adjustment_decisao');
    await recusa({ plan_hash_after: 'null' }, 'content_plan_adjustment_aprovado');
    // Os certos: o aprovado com a decisão e o hash recalculado, e o sem mudança sem decisão; um por plano e segunda.
    await inserir({});
    await expect(inserir({})).rejects.toMatchObject({ code: '23505', constraint: 'content_plan_adjustment_semana' });
    await inserir({ week_start: `'${dia(42)}'::date`, status: "'sem_mudanca'", changes: "'[]'::jsonb", decided_at: 'null', plan_hash_after: 'null' });
    // Um proposto por plano (o índice parcial).
    await inserir({ week_start: `'${dia(49)}'::date`, status: "'proposto'", decided_at: 'null', plan_hash_after: 'null' });
    await expect(inserir({ week_start: `'${dia(56)}'::date`, status: "'proposto'", decided_at: 'null', plan_hash_after: 'null' })).rejects.toMatchObject({
      code: '23505',
      constraint: 'uq_content_plan_adjustment_proposto',
    });
    await ownerQuery(`update liame.content_plan_adjustment set status = 'expirado' where plan_id = $1 and status = 'proposto'`, [planId]);
  });

  it('o aviso do fim do plano na Atenção: 5 dias antes do último dia, sem o próximo pedido e com a função ligada', async () => {
    // Outra empresa: a Atenção olha o relógio de agora, e o plano dela termina perto de hoje.
    const s = await signupAndLogin(api, undefined, 'Brasa Fim do Plano');
    await enableMfa(api, s.cookie);
    const empresa = s.me.active_organization_id as string;
    const marca = (await ownerQuery<{ id: string }>(`select id from liame.brand where tenant_id = $1 limit 1`, [empresa]))[0]!.id;
    await ligarFlagDaEmpresa(api, 'plano_conteudo', empresa, true);
    const hoje = diaNoFuso(new Date(), SP);
    const plano = randomUUID();
    await ownerQuery(
      `insert into liame.content_plan (id, tenant_id, brand_id, status, from_day, to_day, objective, channels, mix, content_hash, approved_at)
       values ($1, $2, $3, 'aprovado', $4::date, $5::date, 'marca', '["instagram"]'::jsonb, '{"reels": 1, "carrossel": 0, "foto": 0, "story": 0}'::jsonb, $6, now())`,
      [plano, empresa, marca, somarDias(hoje, -10), somarDias(hoje, 6), 'e'.repeat(64)],
    );
    const avisos = async () => {
      const r = await api.call('GET', `/v1/results/attention?brand_id=${marca}`, { cookie: s.cookie });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      return (r.body.items as Array<{ kind: string; severity: string; title: string; detail: string; action: string; brand_id: string }>).filter((i) => i.kind === 'plano_conteudo_no_fim');
    };
    // O detalhe do plano devolve o mesmo aviso (PC8, parte 2): a tela do calendário não refaz a conta.
    const doDetalhe = async () => {
      const r = await api.call('GET', `/v1/content/plans/${plano}`, { cookie: s.cookie });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      return ContentPlanDetailResponse.parse(r.body).end_notice;
    };
    try {
      // A 6 dias do fim, ainda não.
      expect(await avisos()).toEqual([]);
      expect(await doDetalhe()).toBeNull();
      // A 3 dias do fim, sem o próximo: o aviso, com o dia em palavras.
      await ownerQuery(`update liame.content_plan set to_day = $2::date where id = $1`, [plano, somarDias(hoje, 3)]);
      const [aviso] = await avisos();
      const fim = somarDias(hoje, 3);
      expect(aviso).toMatchObject({ severity: 'atencao', brand_id: marca, action: 'Na Agenda, toque em "Planejar o próximo" no cartão do plano de conteúdo.' });
      expect(aviso!.title).toContain(`${fim.slice(8, 10)}/${fim.slice(5, 7)}, e não há o próximo`);
      expect(aviso!.detail).toContain(`Para a semana de ${somarDias(fim, 1).slice(8, 10)}/${somarDias(fim, 1).slice(5, 7)} ter peças a tempo`);
      expect(await doDetalhe()).toEqual({ ends_on: fim, next_day: somarDias(fim, 1), title: aviso!.title, detail: aviso!.detail });
      // Quem não cria post (sem `campanhas.operar`) lê que o pedido é de quem cria os posts, como na faixa do calendário
      // (V128; PC8, arremate): nada de "toque em Planejar o próximo", que não aparece para ele. O detalhe do plano traz o
      // MESMO texto de quem lê (AG0, B4: a tela mostra o que vem e não escreve o número de dias à mão).
      await ownerQuery(`insert into liame.role_permission (tenant_id, role_key, permission) select $1, 'dono', p from unnest(array['empresa.ver', 'marcas.ver', 'vendas.ver', 'campanhas.ver']) as p`, [empresa]);
      try {
        const [deQuemVe] = await avisos();
        expect(deQuemVe).toMatchObject({
          title: aviso!.title,
          detail: `As peças de cada semana ficam prontas até 5 dias antes. Para a semana de ${somarDias(fim, 1).slice(8, 10)}/${somarDias(fim, 1).slice(5, 7)} ter peças a tempo, quem cria os posts pede o próximo plano.`,
          action: 'Quem cria os posts pede o próximo plano em "Planejar o próximo", no cartão do plano de conteúdo da Agenda.',
        });
        expect(await doDetalhe()).toEqual({ ends_on: fim, next_day: somarDias(fim, 1), title: aviso!.title, detail: deQuemVe!.detail });
      } finally {
        await ownerQuery(`delete from liame.role_permission where tenant_id = $1`, [empresa]);
      }
      expect((await avisos())[0]!.action).toBe('Na Agenda, toque em "Planejar o próximo" no cartão do plano de conteúdo.');
      // Com a função desligada, não.
      await ligarFlagDaEmpresa(api, 'plano_conteudo', empresa, false);
      expect(await avisos()).toEqual([]);
      expect(await doDetalhe()).toBeNull();
      await ligarFlagDaEmpresa(api, 'plano_conteudo', empresa, true);
      // Com o próximo plano pedido (montando), o aviso some; o detalhe do plano que não está aprovado não tem o aviso.
      const proximo = randomUUID();
      await ownerQuery(
        `insert into liame.content_plan (id, tenant_id, brand_id, status, from_day, to_day, objective, channels, mix)
         values ($5, $1, $2, 'montando', $3::date, $4::date, 'marca', '["instagram"]'::jsonb, '{"reels": 1, "carrossel": 0, "foto": 0, "story": 0}'::jsonb)`,
        [empresa, marca, somarDias(hoje, 4), somarDias(hoje, 10), proximo],
      );
      expect(await avisos()).toEqual([]);
      expect(await doDetalhe()).toBeNull();
      const montando = await api.call('GET', `/v1/content/plans/${proximo}`, { cookie: s.cookie });
      expect(montando.status, JSON.stringify(montando.body)).toBe(200);
      expect('end_notice' in montando.body).toBe(false);
    } finally {
      await ligarFlagDaEmpresa(api, 'plano_conteudo', empresa, false);
    }
  }, 120_000);

  it('o ajuste que espera a decisão na Atenção (PC8, parte 2): com o caminho da página, até vencer, decidir ou o plano sair de aprovado', async () => {
    // Outra empresa: a Atenção olha o relógio de agora.
    const s = await signupAndLogin(api, undefined, 'Brasa Ajuste na Atenção');
    await enableMfa(api, s.cookie);
    const empresa = s.me.active_organization_id as string;
    const marca = (await ownerQuery<{ id: string }>(`select id from liame.brand where tenant_id = $1 limit 1`, [empresa]))[0]!.id;
    await ligarFlagDaEmpresa(api, 'plano_conteudo', empresa, true);
    const hoje = diaNoFuso(new Date(), SP);
    const segunda = somarDias(hoje, (8 - new Date(`${hoje}T12:00:00Z`).getUTCDay()) % 7 || 7);
    const plano = randomUUID();
    await ownerQuery(
      `insert into liame.content_plan (id, tenant_id, brand_id, status, from_day, to_day, objective, channels, mix, content_hash, approved_at)
       values ($1, $2, $3, 'aprovado', $4::date, $5::date, 'marca', '["instagram"]'::jsonb, '{"reels": 1, "carrossel": 0, "foto": 0, "story": 0}'::jsonb, $6, now())`,
      // O início pela segunda, não por hoje: de `hoje − 7` a `segunda + 20` dava 31 a 34 dias de segunda a quinta e o banco
      // recusa mais de 30 (`content_plan_intervalo`; ERR-263). Assim são sempre 30, e o início fica antes de hoje.
      [plano, empresa, marca, somarDias(segunda, -10), somarDias(segunda, 20), 'e'.repeat(64)],
    );
    const ajuste = randomUUID();
    const vence = as(segunda, '09:00');
    const mudanca = (n: number) => ({ item_id: randomUUID(), day: somarDias(segunda, 7 + n), rule: 'hora_que_rendeu', kind: 'hora', before: { time: '20:00' }, after: { time: '12:00' }, reason: 'A hora.', outcome: null, skipped_reason: null });
    await ownerQuery(
      `insert into liame.content_plan_adjustment (id, tenant_id, plan_id, week_start, status, weeks, changes, rules, basis, mix_before, mix_after, content_hash, plan_hash_before, expires_at)
       values ($1, $2, $3, $4::date, 'proposto', $5::jsonb, $6::jsonb, '[]'::jsonb, '{"measured_items": 0, "formats": [], "bands": [], "winner": null}'::jsonb, '{}'::jsonb, '{}'::jsonb, $7, $8, $9)`,
      [ajuste, empresa, plano, somarDias(segunda, -7), JSON.stringify([somarDias(segunda, 7), somarDias(segunda, 14)]), JSON.stringify([mudanca(0), mudanca(1)]), 'f'.repeat(64), 'e'.repeat(64), vence.toISOString()],
    );
    type Aviso = { kind: string; severity: string; title: string; detail: string; action: string; brand_id: string; content_plan?: { id: string; adjustment_id: string } };
    const avisos = async () => {
      const r = await api.call('GET', `/v1/results/attention?brand_id=${marca}`, { cookie: s.cookie });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      return (r.body.items as Aviso[]).filter((i) => i.kind === 'plano_conteudo_ajuste');
    };
    const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
    try {
      // O dono (aprova post): "a sua decisão", as mudanças, as semanas, o prazo em palavras e o caminho da página.
      const [aviso] = await avisos();
      expect(aviso).toEqual({
        kind: 'plano_conteudo_ajuste',
        severity: 'atencao',
        title: 'O ajuste da semana do plano de conteúdo espera a sua decisão',
        detail: `2 mudanças nas semanas de ${ddmm(somarDias(segunda, 7))} e ${ddmm(somarDias(segunda, 14))}, pelas regras do "o que mudar", com os números da conta. Sem resposta até segunda-feira, ${ddmm(segunda)}, às 09:00, o plano segue como está.`,
        action: 'Abra o ajuste na Agenda, confira cada mudança e aprove ou recuse com um clique: nada é publicado nem gasto.',
        connected_account_id: null,
        campaign_id: null,
        provider: null,
        brand_id: marca,
        content_plan: { id: plano, adjustment_id: ajuste },
      });
      // O Resumo ("Precisa de você") lê a Atenção por quem lê, como a tela da Atenção (PC8, arremate): o mesmo aviso, com o
      // caminho da página do ajuste e "a sua decisão" para quem aprova post.
      const doResumo = async () => {
        const r = await api.call('GET', `/v1/summary?brand_id=${marca}`, { cookie: s.cookie });
        expect(r.status, JSON.stringify(r.body)).toBe(200);
        return (r.body.needs_you.items as Aviso[]).filter((i) => i.kind === 'plano_conteudo_ajuste');
      };
      expect(await doResumo()).toEqual([aviso]);
      // Quem só vê as vendas (sem ver o plano nem aprovar post): o aviso sem o caminho, com "espera uma decisão" (V128).
      await ownerQuery(`insert into liame.role_permission (tenant_id, role_key, permission) select $1, 'dono', p from unnest(array['empresa.ver', 'marcas.ver', 'vendas.ver']) as p`, [empresa]);
      try {
        const [semCaminho] = await doResumo();
        expect(semCaminho).toMatchObject({ title: 'O ajuste da semana do plano de conteúdo espera uma decisão', action: 'Quem aprova os posts decide o ajuste; as mudanças ficam na página do ajuste, na Agenda.' });
        expect(semCaminho!.content_plan).toBeUndefined();
      } finally {
        await ownerQuery(`delete from liame.role_permission where tenant_id = $1`, [empresa]);
      }
      // Com a função desligada, não.
      await ligarFlagDaEmpresa(api, 'plano_conteudo', empresa, false);
      expect(await avisos()).toEqual([]);
      await ligarFlagDaEmpresa(api, 'plano_conteudo', empresa, true);
      // O plano fora de `aprovado`, não; de volta, sim.
      await ownerQuery(`update liame.content_plan set status = 'encerrado' where id = $1`, [plano]);
      expect(await avisos()).toEqual([]);
      await ownerQuery(`update liame.content_plan set status = 'aprovado' where id = $1`, [plano]);
      expect(await avisos()).toHaveLength(1);
      // Vencido (a rotina ainda não olhou), não.
      await ownerQuery(`update liame.content_plan_adjustment set expires_at = now() - interval '1 minute' where id = $1`, [ajuste]);
      expect(await avisos()).toEqual([]);
      await ownerQuery(`update liame.content_plan_adjustment set expires_at = $2 where id = $1`, [ajuste, vence.toISOString()]);
      // Recusado, some.
      const r = await api.call('POST', `/v1/content/plans/${plano}/adjustments/${ajuste}/reject`, { cookie: s.cookie });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(await avisos()).toEqual([]);
    } finally {
      await ligarFlagDaEmpresa(api, 'plano_conteudo', empresa, false);
    }
  }, 120_000);
});
