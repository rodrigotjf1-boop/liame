import { randomBytes, randomUUID } from 'node:crypto';
import { CampaignSuggestionsResponse, ContentPlanCampaignsResponse, NewCampaignResponse } from '@liame/contracts';
import type { Database } from '@liame/database';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { naTransacaoDaEmpresa } from '../../src/ai/na-empresa.js';
import { marcarFalhaDaEscolha } from '../../src/conteudo/campanha-do-destaque-leitura.js';
import { BudgetService } from '../../src/actions/budget.service.js';
import { campanhaNovaNaMetaConnector } from '../../src/actions/campanha-nova-na-meta.js';
import { cupomDaCampanhaPeloRegem } from '../../src/actions/escrita-meta.provider.js';
import { currentStep, totpCode } from '../../src/auth/totp.js';
import { publicoNoRaio } from '../../src/campanhas/publico-no-raio.js';
import { ClienteConector } from '../../src/connectors/cliente-http.js';
import { versaoRegistrada } from '../../src/connectors/tipos.js';
import { codigoDoCupomDoDestaque } from '../../src/conteudo/campanha-do-destaque.js';
import { ConteudoService } from '../../src/conteudo/conteudo.service.js';
import { diaNoFuso, instanteLocal, segundaDaSemana, somarDias } from '../../src/conteudo/pecas.js';
import { DATABASE } from '../../src/database/database.module.js';
import { FlagService } from '../../src/flags/flag.service.js';
import { ARMAZEM_DE_IMAGENS } from '../../src/imagens/armazem.js';
import { KillSwitchService } from '../../src/kill-switch/kill-switch.service.js';
import { VaultService } from '../../src/vault/vault.service.js';
import { ActionExecutor } from '../../src/worker/action-executor.js';
import { CampanhaDoDestaqueRotina } from '../../src/worker/campanha-do-destaque.service.js';
import { SugestoesDeCampanhaRotina } from '../../src/worker/sugestoes-de-campanha.service.js';
import { ownerQuery, resetIpRateLimits, startApi, type TestApi } from '../helpers/api.js';
import { type EmpresaComMeta, empresaComMeta, ligarFlagDaEmpresa, MetaDeMentira, SEGREDO_DO_APP_DA_META } from '../helpers/meta-de-mentira.js';
import { lojaComCardapio } from '../helpers/posts-semeados.js';
import { hasDb } from './env.js';

// PC9, parte 3: a campanha do destaque, o cupom exclusivo e as campanhas do plano (P50; D-PC-53, D-PC-59, D-PC-60,
// D-PC-61, D-PC-63 e D-PC-64; migration 0187), contra Postgres, com a Meta de mentira dos testes e um Regem de mentira só
// na criação e na desativação do cupom (a conferência da loja é a de verdade: a conta conectada, "Criar cupons" e a escrita
// no Regem). O que se prova:
//   - a escolha de segunda às 9h (antes, nada; depois, uma por plano e segunda): o post do destaque acima da conta vira a
//     sugestão `destaque`, que entra sempre e não conta na semana; o post que espera a escolha não vira "Impulsionar o que foi
//     bem"; sem post acima, a escolha passa para a semana seguinte; a falha marca e espera;
//   - o cupom exclusivo só na aprovação, criado no Regem antes de a campanha nascer na Meta, uma vez só; o Regem que recusa
//     (nada é criado na Meta) e a Meta que recusa depois (o cupom é desativado); sem "Criar cupons", o link rastreado;
//   - o cupom ligado à campanha quando ela aparece na lista do Liame, e as campanhas do plano com os números;
//   - as regras do banco (V119).
// O relógio é fixo no dia da semana (V194): a segunda que vem, às 9h30 no fuso da loja; a semana dos posts é a de hoje.

const SP = 'America/Sao_Paulo';
const CARDAPIO = 'https://cardapio.exemplo.com.br/mister-centro';
const HOJE = diaNoFuso(new Date(), SP);
const W1 = segundaDaSemana(HOJE);
const M = somarDias(W1, 7);
const AGORA = instanteLocal(M, '09:30', SP);
const ANTES_DAS_NOVE = instanteLocal(M, '08:50', SP);

describe.skipIf(!hasDb)('a campanha do destaque, o cupom exclusivo e as campanhas do plano (PC9, parte 3)', () => {
  let api: TestApi;
  let database: Database;
  let flags: FlagService;
  let escolha: CampanhaDoDestaqueRotina;
  let sugestoesRotina: SugestoesDeCampanhaRotina;
  let executor: ActionExecutor;
  const meta = new MetaDeMentira();

  // ---- o Regem de mentira (só a criação e a desativação do cupom; a conferência é a de verdade)
  type ChamadaAoRegem = { tipo: 'criar' | 'desativar'; chave: string; codigo: string | null; criadosNaMetaAntes: number };
  const chamadasAoRegem: ChamadaAoRegem[] = [];
  const cuponsPorChave = new Map<string, string>();
  let regemRecusa: string | null = null;

  beforeAll(async () => {
    api = await startApi();
    await resetIpRateLimits();
    await meta.ligar();
    database = api.app.get(DATABASE);
    flags = api.app.get(FlagService);
    escolha = new CampanhaDoDestaqueRotina(database, flags, api.app.get(ConteudoService));
    sugestoesRotina = new SugestoesDeCampanhaRotina(database, flags, api.app.get(ConteudoService));
    executor = new ActionExecutor(database, api.app.get(BudgetService), api.app.get(KillSwitchService), flags);
    const vault = api.app.get(VaultService);
    const real = cupomDaCampanhaPeloRegem(flags);
    campanhaNovaNaMetaConnector.ligar({
      lerSegredo: (tx, id) => vault.readSecret(tx, id),
      cliente: () => new ClienteConector(database.db, { enderecos: { meta_ads: [`${meta.base}/graph`] }, tentativas: 1, balde: { capacidade: 10_000, porSegundo: 1_000 } }),
      graphUrl: `${meta.base}/graph`,
      appSecret: SEGREDO_DO_APP_DA_META,
      versao: (capacidade) => versaoRegistrada(database.db, 'meta_ads', capacidade),
      armazem: api.app.get(ARMAZEM_DE_IMAGENS),
      cupom: {
        conferir: real.conferir,
        // A criação no Regem, de mentira: a mesma loja e a mesma regra devolvem o mesmo cupom (a chave de idempotência), e
        // o cupom entra na lista do Liame como a leitura do Regem o guardaria.
        criar: async (tx, alvo) => {
          const chave = JSON.stringify([alvo.lojaId, alvo.regra]);
          chamadasAoRegem.push({ tipo: 'criar', chave, codigo: alvo.regra.codigo, criadosNaMetaAntes: meta.criados.length });
          if (regemRecusa) return { ok: false, mensagem: regemRecusa };
          const ja = cuponsPorChave.get(chave);
          if (ja) return { ok: true, cupomId: ja };
          const id = randomUUID();
          await tx.execute(sql`
            insert into liame.coupon (id, tenant_id, brand_id, connected_account_id, external_id, code, kind, percent, active, source_version, source_updated_at)
            select ${id}, a.tenant_id, a.brand_id, a.id, ${`cp-${id.slice(0, 8)}`}, ${alvo.regra.codigo}, ${alvo.regra.tipo}, ${alvo.regra.percentual ?? null}::numeric, true, 1, now()
              from liame.connected_account a where a.id = ${alvo.lojaId}`);
          cuponsPorChave.set(chave, id);
          return { ok: true, cupomId: id };
        },
        desativar: async (tx, alvo) => {
          chamadasAoRegem.push({ tipo: 'desativar', chave: alvo.cupomId, codigo: null, criadosNaMetaAntes: meta.criados.length });
          await tx.execute(sql`update liame.coupon set active = false where id = ${alvo.cupomId}`);
          return { ok: true };
        },
      },
    });
    publicoNoRaio.ligar({
      lerSegredo: (tx, id) => vault.readSecret(tx, id),
      cliente: () => new ClienteConector(database.db, { enderecos: { meta_ads: [`${meta.base}/graph`] }, tentativas: 1, balde: { capacidade: 10_000, porSegundo: 1_000 } }),
      graphUrl: `${meta.base}/graph`,
      appSecret: SEGREDO_DO_APP_DA_META,
      versao: (capacidade) => versaoRegistrada(database.db, 'meta_ads', capacidade),
    });
  }, 120_000);
  beforeEach(async () => {
    await resetIpRateLimits();
    meta.normalizar();
    regemRecusa = null;
  });
  afterAll(async () => {
    await meta.desligar();
    await api?.close();
  });

  type Cenario = EmpresaComMeta & { contaIg: string; unitId: string; regem: string; planId: string; itens: Record<string, { item: string; media: string }> };

  async function flagDoRegem(tenantId: string, valor: boolean): Promise<void> {
    await ownerQuery(`delete from liame.feature_flag_rule where flag_key = 'regem_write' and scope_type = 'tenant' and scope_id = $1`, [tenantId]);
    if (valor) {
      await ownerQuery(
        `insert into liame.feature_flag_rule (id, flag_key, scope_type, scope_id, value, rollout_percent, created_by) values (gen_random_uuid(), 'regem_write', 'tenant', $1, 'true'::jsonb, null, 'testes')`,
        [tenantId],
      );
    }
    flags.invalidate();
  }

  /**
   * A empresa com a conta de anúncios, a Página e o Instagram; a loja com o cardápio do Regem no endereço, que cria cupom
   * (ou não), com o cupom TRIO10 (10%, teto de R$ 15, mínimo de R$ 40, um por cliente); e o plano aprovado, com a oferta
   * TRIO10 como destaque, que começa na segunda desta semana.
   */
  async function cenario(nome: string, o: { criaCupom?: boolean } = {}): Promise<Cenario> {
    const e = await empresaComMeta(api, meta, nome);
    await ownerQuery(`update liame.connected_account set disconnected_at = now() where id = $1`, [e.contaSemToken]);
    const [pagina, instagram, contaIg] = [`10${randomBytes(6).readUIntBE(0, 6)}`, `1784${randomBytes(6).readUIntBE(0, 6)}`, randomUUID()];
    await ownerQuery(
      `insert into liame.connected_account (id, tenant_id, brand_id, provider, external_id, name, provider_attributes)
       values ($1, $3, $4, 'facebook_page', $5, 'Mister Burgers', $7::jsonb), ($2, $3, $4, 'instagram', $6, '@misterburgers', '{}'::jsonb)`,
      [randomUUID(), contaIg, e.tenantId, e.brandId, pagina, instagram, JSON.stringify({ instagram_id: instagram })],
    );
    const { unitId, contaId } = await lojaComCardapio(e, 'Loja Centro', CARDAPIO);
    await ownerQuery(
      `update liame.unit set address_postal_code = '20040002', address_street = 'Rua da Assembleia', address_number = '10', address_district = 'Centro',
              address_city = 'Rio de Janeiro', address_state = 'RJ', ibge_city_code = '3304557', location_source = 'cep',
              latitude = -22.906847, longitude = -43.172897, location_precision = 'endereco', timezone = $2, delivery_radius_km = 4
        where id = $1`,
      [unitId, SP],
    );
    await ownerQuery(`update liame.connected_account set provider_attributes = provider_attributes || $2::jsonb where id = $1`, [
      contaId,
      JSON.stringify({ escopos: o.criaCupom === false ? ['pedidos.ler', 'cupons.ler'] : ['pedidos.ler', 'cupons.ler', 'cupons.criar'] }),
    ]);
    await ownerQuery(
      `insert into liame.coupon (id, tenant_id, brand_id, connected_account_id, external_id, code, kind, percent, max_discount_micros, min_order_micros, valid_until, active,
                                 conditions, source_version, source_updated_at)
       values ($1, $2, $3, $4, $5, 'TRIO10', 'percentual', 10, 15000000, 40000000, $6, true, '{"max_por_cliente": 1}'::jsonb, 1, now())`,
      [randomUUID(), e.tenantId, e.brandId, contaId, `cp-trio10-${randomUUID().slice(0, 6)}`, `${somarDias(W1, 60)}T23:59:59-03:00`],
    );
    for (const f of ['meta_write', 'campanha_nova', 'plano_conteudo'] as const) await ligarFlagDaEmpresa(api, f, e.tenantId, true);
    await flagDoRegem(e.tenantId, true);
    const planId = randomUUID();
    await ownerQuery(
      `insert into liame.content_plan (id, tenant_id, brand_id, unit_id, status, from_day, to_day, objective, highlight, channels, mix, content_hash, approved_by, approved_at, created_by)
       values ($1, $2, $3, $4, 'aprovado', $5::date, $6::date, 'engajamento', $7::jsonb, '["instagram"]'::jsonb, '{"reels": 4, "carrossel": 4, "foto": 4, "story": 8}'::jsonb,
               $8, $9, $10, $9)`,
      [
        planId,
        e.tenantId,
        e.brandId,
        unitId,
        W1,
        somarDias(W1, 27),
        JSON.stringify({ kind: 'oferta', ref: 'TRIO10: 10% no TRIO 08 pelo cardápio', label: 'TRIO10' }),
        'a'.repeat(64),
        e.userId,
        instanteLocal(somarDias(W1, -2), '10:00', SP).toISOString(),
      ],
    );
    return { ...e, contaIg, unitId, regem: contaId, planId, itens: {} };
  }

  /**
   * Um item do plano que saiu no Instagram (a peça pronta, o post da Agenda publicado e o post na leitura de "Do seu
   * Instagram"), com a medida de 48 horas (o selo e a diferença; nula: a medida ainda espera).
   */
  async function itemQueSaiu(
    e: Cenario,
    nome: string,
    o: { dia: number; hora: string; format: 'reels' | 'carrossel' | 'foto' | 'story'; pillar?: string; result: 'acima' | 'na_media' | null; diff?: number },
  ): Promise<string> {
    const [item, post, media] = [randomUUID(), randomUUID(), `179${randomBytes(6).readUIntBE(0, 6)}`];
    const day = somarDias(W1, o.dia);
    const quando = instanteLocal(day, o.hora, SP).toISOString();
    await ownerQuery(`insert into liame.social_post (id, tenant_id, brand_id, kind, photo_sha256, publish_at) values ($1, $2, $3, 'post', $4, $5)`, [
      post,
      e.tenantId,
      e.brandId,
      'a'.repeat(64),
      quando,
    ]);
    await ownerQuery(
      `insert into liame.social_post_channel (id, tenant_id, post_id, channel, body, status, external_id, published_at) values ($1, $2, $3, 'instagram', 'TRIO10.', 'publicado', $4, $5)`,
      [randomUUID(), e.tenantId, post, media, quando],
    );
    if (o.format !== 'story') {
      await ownerQuery(
        `insert into liame.instagram_media (connected_account_id, tenant_id, brand_id, media_id, kind, caption, permalink, thumbnail_url, has_file, published_at, reach, shares, saved, likes, comments, metrics_read_at)
         values ($1, $2, $3, $4, $5, 'TRIO10: 10% no TRIO 08.', $6, 'https://scontent.exemplo/capa.jpg', false, $7, 2940, 3, 1, 12, 1, now())`,
        [e.contaIg, e.tenantId, e.brandId, media, o.format, `https://www.instagram.com/p/${media}/`, quando],
      );
    }
    await ownerQuery(
      `insert into liame.content_plan_item (id, tenant_id, plan_id, position, day, time_local, format, pillar, metric, photo_to_produce, idea, why, status, checks, piece_status, piece_done_at, post_id)
       values ($1, $2, $3, $4, $5::date, $6::time, $7, $8, 'alcance', '{"what": "o TRIO 08", "format": "foto", "due": "2026-01-01"}'::jsonb, $9, 'O destaque do plano.', 'aprovado', '[]'::jsonb,
               'pronta', now(), $10)`,
      [item, e.tenantId, e.planId, Object.keys(e.itens).length + 1, day, o.hora, o.format, o.pillar ?? 'oferta', `O ${nome} do TRIO10`, post],
    );
    if (o.result !== null || o.format !== 'story') {
      const feito = o.result !== null;
      await ownerQuery(
        `insert into liame.content_plan_measure (id, tenant_id, plan_id, item_id, post_id, span, format, metric, due_at, deadline_at, status, next_at, result, value, baseline, diff_pct,
                                                 baseline_posts, measured_at)
         values (gen_random_uuid(), $1, $2, $3, $4, $5, $6, 'alcance', $7::timestamptz + interval '48 hours', $7::timestamptz + interval '72 hours', $8,
                 case when $8 = 'esperando' then $7::timestamptz + interval '48 hours' end, $9, $10, $11, $12, 6, $13)`,
        [
          e.tenantId,
          e.planId,
          item,
          post,
          o.format === 'story' ? '24h' : '48h',
          o.format,
          quando,
          feito ? 'feito' : 'esperando',
          o.result,
          feito ? 2940 : null,
          feito ? 1813 : null,
          feito ? (o.diff ?? 62) : null,
          feito ? new Date().toISOString() : null,
        ],
      );
    }
    e.itens[nome] = { item, media };
    return media;
  }

  const lerCampanhas = async (e: Cenario) => {
    const r = await api.call('GET', `/v1/content/plans/${e.planId}/campaigns`, { cookie: e.cookie });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return ContentPlanCampaignsResponse.parse(r.body);
  };
  const lerSugestoes = async (e: Cenario) => {
    const r = await api.call('GET', `/v1/content/campaign-suggestions?brand_id=${e.brandId}`, { cookie: e.cookie });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return CampaignSuggestionsResponse.parse(r.body);
  };
  const escolher = (e: Cenario, agora = AGORA) => escolha.escolher(50, agora, { tenantIds: [e.tenantId] });
  const pedir = (e: Cenario, media: string, sugestao: string, extra: Record<string, unknown> = {}) =>
    api.call('POST', '/v1/new-campaigns', {
      cookie: e.cookie,
      body: {
        brand_id: e.brandId,
        instagram_media_id: media,
        unit_id: e.unitId,
        name: 'TRIO10 · campanha do destaque',
        objective: 'cardapio',
        radius_km: 4,
        daily_budget_micros: 6_000_000,
        end_date: somarDias(diaNoFuso(new Date(), SP), 5),
        suggestion_id: sugestao,
        media_confirmation: 'sem_bebida',
        ...extra,
      },
    });
  async function aprovar(e: Cenario, pedido: string): Promise<void> {
    await ownerQuery(`update liame.app_user set totp_last_step = null where id = $1`, [e.userId]);
    await ownerQuery(`delete from liame.rate_limit where key = $1`, [`segundo-fator:${e.userId}`]);
    const [p] = await ownerQuery<{ plan_hash: string }>(`select plan_hash from liame.action_request where id = $1`, [pedido]);
    const r = await api.call('POST', `/v1/actions/${pedido}/approve`, { cookie: e.cookie, body: { plan_hash: p!.plan_hash, code: totpCode(e.secret, currentStep()) } });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
  }
  const destaqueAberto = async (e: Cenario) => (await lerSugestoes(e)).items.find((i) => i.kind === 'destaque')!;

  it('a escolha de segunda às 9h: o melhor post do destaque acima da conta vira a sugestão, que entra sempre e não conta na semana; uma por plano', async () => {
    const e = await cenario('Destaque · a escolha');
    await itemQueSaiu(e, 'carrossel', { dia: 0, hora: '18:00', format: 'carrossel', result: 'acima', diff: 48 });
    await itemQueSaiu(e, 'story', { dia: 1, hora: '12:00', format: 'story', result: null });
    const reels = await itemQueSaiu(e, 'reels', { dia: 1, hora: '18:00', format: 'reels', result: 'acima', diff: 62 });
    await itemQueSaiu(e, 'media', { dia: 2, hora: '18:00', format: 'foto', result: 'na_media', diff: 10 });

    // Antes das 9h: nada.
    expect(await escolher(e, ANTES_DAS_NOVE)).toEqual([]);
    // Às 9h30: a escolha (empate sem pedidos pelo link: a maior diferença, o Reels).
    expect(await escolher(e)).toEqual([{ planId: e.planId, situacao: 'escolhido' }]);
    const [c] = await ownerQuery<{ status: string; chosen_media_id: string; candidates: Array<{ verdict: string; format: string }> }>(
      `select status, chosen_media_id, candidates from liame.content_plan_highlight_choice where plan_id = $1`,
      [e.planId],
    );
    expect(c).toMatchObject({ status: 'escolhido', chosen_media_id: reels });
    expect(c!.candidates.map((x) => `${x.format}:${x.verdict}`)).toEqual(['carrossel:entra', 'story:story', 'reels:escolhido', 'foto:na_media']);
    // De novo, na mesma segunda e na seguinte: não escolhe outra (uma por plano).
    expect(await escolher(e)).toEqual([]);
    expect(await escolher(e, instanteLocal(somarDias(M, 7), '09:30', SP))).toEqual([]);

    // A sugestão do destaque: aberta, com o plano, o cupom exclusivo (o mesmo desconto do TRIO10) e a proposta de pedidos.
    const lido = await lerSugestoes(e);
    const s = lido.items.find((i) => i.kind === 'destaque')!;
    expect(s).toMatchObject({ reason: 'oferta', post: { id: reels }, proposal: { objective: 'cardapio', objective_reason: 'destaque_oferta' } });
    expect(s.highlight).toMatchObject({ plan_id: e.planId, kind: 'oferta', label: 'TRIO10', posts_from: W1 });
    expect(s.highlight!.coupon).toEqual({
      status: 'exclusivo',
      code: codigoDoCupomDoDestaque(e.planId),
      source_code: 'TRIO10',
      discount: { kind: 'percentual', percent: '10.00', value_micros: null, max_discount_micros: 15_000_000, min_order_micros: 40_000_000, max_per_customer: 1 },
    });
    // Entra sempre e não conta na semana (D-PC-53): 1 aberta de 2, 0 de 3 nesta semana. A leitura conta a semana de agora
    // (W1) e a escolha é da segunda seguinte (M): a sugestão vai para a semana da leitura, senão o "0" não provaria nada.
    await ownerQuery(`update liame.content_campaign_suggestion set week_start = $2 where id = $1`, [s.id, W1]);
    expect((await lerSugestoes(e)).slots).toMatchObject({ open: 1, week: 0 });
    await ownerQuery(`update liame.content_campaign_suggestion set week_start = $2 where id = $1`, [s.id, M]);
    // Com a escrita no Regem desligada para a empresa, o cupom não sai (o link rastreado), e a sugestão diz por quê.
    await flagDoRegem(e.tenantId, false);
    expect((await destaqueAberto(e)).highlight!.coupon).toMatchObject({ status: 'escrita_desligada', code: null });
    await flagDoRegem(e.tenantId, true);

    // A campanha do destaque no calendário.
    const cal = await lerCampanhas(e);
    expect(cal.highlight).toMatchObject({ kind: 'oferta', status: 'escolhido', suggestion: { id: s.id, status: 'aberta' }, coupon: { status: 'exclusivo' } });
    expect(cal.highlight!.item_ids).toHaveLength(4);
    expect(cal.highlight!.choices[0]).toMatchObject({ status: 'escolhido', chosen_media_id: reels });
  }, 120_000);

  it('os posts do destaque esperam a escolha: não viram "Impulsionar o que foi bem" antes de segunda', async () => {
    const e = await cenario('Destaque · esperam a escolha');
    // 30 posts antigos para a régua dos 20% ter base, e o Reels do destaque, muito acima deles.
    for (let i = 0; i < 30; i++) {
      await ownerQuery(
        `insert into liame.instagram_media (connected_account_id, tenant_id, brand_id, media_id, kind, caption, permalink, has_file, published_at, reach, shares, saved, likes, comments, metrics_read_at)
         values ($1, $2, $3, $4, 'foto', 'Sextou.', null, false, now() - make_interval(days => $5), 1000, $6, 0, 1, 0, now())`,
        [e.contaIg, e.tenantId, e.brandId, `178${randomBytes(6).readUIntBE(0, 6)}`, 8 + i, 1 + (i % 10)],
      );
    }
    const reels = await itemQueSaiu(e, 'reels', { dia: 1, hora: '18:00', format: 'reels', result: null });
    await ownerQuery(`update liame.instagram_media set published_at = now() - interval '30 hours', reach = 1000, shares = 50 where media_id = $1`, [reels]);
    await sugestoesRotina.abrir(500, new Date(), { tenantIds: [e.tenantId] });
    await sugestoesRotina.executarLote(20, { tenantIds: [e.tenantId] }, new Date());
    const doReels = await ownerQuery(`select 1 from liame.content_campaign_suggestion where brand_id = $1 and instagram_media_id = $2`, [e.brandId, reels]);
    expect(doReels).toHaveLength(0);
  }, 120_000);

  it('sem post acima da conta: sem campanha nesta semana, e a escolha passa para a semana seguinte', async () => {
    const e = await cenario('Destaque · sem acima');
    await itemQueSaiu(e, 'carrossel', { dia: 0, hora: '18:00', format: 'carrossel', result: 'na_media', diff: 10 });
    await itemQueSaiu(e, 'reels', { dia: 1, hora: '18:00', format: 'reels', result: 'na_media', diff: 13 });
    expect(await escolher(e)).toEqual([{ planId: e.planId, situacao: 'sem_acima' }]);
    const cal = await lerCampanhas(e);
    expect(cal.highlight).toMatchObject({ status: 'sem_acima', next_choice: somarDias(M, 7), next_posts_from: M, suggestion: null });
    expect(cal.highlight!.choices[0]).toMatchObject({ status: 'sem_acima', posts_from: W1, chosen_media_id: null });
    expect(await ownerQuery(`select 1 from liame.content_campaign_suggestion where plan_id = $1`, [e.planId])).toHaveLength(0);
    // A faixa do cartão nesta semana (a semana de agora é a da escolha, M): só aparece na segunda da escolha.
    expect(await escolher(e)).toEqual([]);
  }, 120_000);

  it('a legenda que cita bebida alcoólica (D-A4-59): o post não é o escolhido, mesmo o melhor, e a escolha diz por quê', async () => {
    const e = await cenario('Destaque · bebida');
    const carrossel = await itemQueSaiu(e, 'carrossel', { dia: 0, hora: '18:00', format: 'carrossel', result: 'acima', diff: 48 });
    const reels = await itemQueSaiu(e, 'reels', { dia: 1, hora: '18:00', format: 'reels', result: 'acima', diff: 62 });
    await ownerQuery(`update liame.instagram_media set caption = $2 where media_id = $1`, [reels, 'TRIO10: 10% no TRIO 08 com um chopp.']);
    expect(await escolher(e)).toEqual([{ planId: e.planId, situacao: 'escolhido' }]);
    const [c] = await ownerQuery<{ status: string; chosen_media_id: string; candidates: Array<{ verdict: string; format: string }> }>(
      `select status, chosen_media_id, candidates from liame.content_plan_highlight_choice where plan_id = $1`,
      [e.planId],
    );
    expect(c).toMatchObject({ status: 'escolhido', chosen_media_id: carrossel });
    expect(c!.candidates.map((x) => `${x.format}:${x.verdict}`)).toEqual(['carrossel:escolhido', 'reels:legenda_com_bebida']);
    expect((await lerSugestoes(e)).items.find((i) => i.kind === 'destaque')).toMatchObject({ post: { id: carrossel, ad_block: null } });
    expect((await lerCampanhas(e)).highlight!.choices[0]).toMatchObject({ status: 'escolhido', chosen_media_id: carrossel });
  }, 120_000);

  it('a falha fora do previsto marca a tentativa e espera: a rotina não pega a mesma escolha antes da hora', async () => {
    const e = await cenario('Destaque · a falha');
    await itemQueSaiu(e, 'reels', { dia: 1, hora: '18:00', format: 'reels', result: 'acima' });
    // A falha registrada pela rotina (o que ela faz quando a escolha estoura): a tentativa e a próxima vez, 15 minutos e,
    // na segunda, 1 hora depois.
    const plano = { id: e.planId, tenantId: e.tenantId, brandId: e.brandId };
    await naTransacaoDaEmpresa(database, { tenantId: e.tenantId, userId: null }, () => marcarFalhaDaEscolha(plano, M, AGORA));
    await naTransacaoDaEmpresa(database, { tenantId: e.tenantId, userId: null }, () => marcarFalhaDaEscolha(plano, M, AGORA));
    const [f] = await ownerQuery<{ status: string; attempts: number; next_at: Date }>(`select status, attempts, next_at from liame.content_plan_highlight_choice where plan_id = $1`, [e.planId]);
    expect(f).toMatchObject({ status: 'falhou', attempts: 2 });
    expect(new Date(f!.next_at).getTime()).toBe(AGORA.getTime() + 60 * 60_000);
    // Antes da hora, a rotina não pega; depois, escolhe, e a linha deixa de esperar.
    expect(await escolher(e, new Date(AGORA.getTime() + 30 * 60_000))).toEqual([]);
    expect(await escolher(e, new Date(AGORA.getTime() + 61 * 60_000))).toEqual([{ planId: e.planId, situacao: 'escolhido' }]);
    const [c] = await ownerQuery<{ status: string; next_at: string | null }>(`select status, next_at from liame.content_plan_highlight_choice where plan_id = $1`, [e.planId]);
    expect(c).toMatchObject({ status: 'escolhido', next_at: null });
  }, 120_000);

  it('a rotina percorre todas as páginas: o plano da frente que volta "nada" sem marcar (a função desligada) não segura o de trás (V84)', async () => {
    const a = await cenario('Destaque · página 1');
    const b = await cenario('Destaque · página 2');
    // A consulta ordena pela empresa (o uuid compara como o texto em minúsculas): o da frente fica com a função desligada.
    const [frente, tras] = a.tenantId < b.tenantId ? [a, b] : [b, a];
    for (const e of [frente, tras]) await itemQueSaiu(e, 'reels', { dia: 1, hora: '18:00', format: 'reels', result: 'acima', diff: 62 });
    await ligarFlagDaEmpresa(api, 'plano_conteudo', frente.tenantId, false);
    // Uma página de um plano: o da frente volta "nada" (nada marcado) e o de trás é escolhido na mesma volta.
    expect(await escolha.escolher(1, AGORA, { tenantIds: [frente.tenantId, tras.tenantId] })).toEqual([
      { planId: frente.planId, situacao: 'nada' },
      { planId: tras.planId, situacao: 'escolhido' },
    ]);
  }, 120_000);

  it('o cupom exclusivo: no pedido sem nascer; criado no Regem só na aprovação, antes da campanha na Meta, uma vez só; ligado à campanha; e as campanhas do plano', async () => {
    const e = await cenario('Destaque · o cupom');
    const reels = await itemQueSaiu(e, 'reels', { dia: 1, hora: '18:00', format: 'reels', result: 'acima' });
    meta.reels.set(reels, true);
    await escolher(e);
    const s = await destaqueAberto(e);
    const antes = chamadasAoRegem.length;

    // O pedido: o cupom vai junto (a regra e o link com o cupom), mas não nasce no Regem.
    const r = await pedir(e, reels, s.id);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const c = NewCampaignResponse.parse(r.body);
    const codigo = codigoDoCupomDoDestaque(e.planId);
    expect(c.coupon).toMatchObject({ code: codigo, kind: 'percentual', percent: '10.00', max_discount_micros: 15_000_000, min_order_micros: 40_000_000, max_per_customer: 1, source_code: 'TRIO10', status: 'a_criar' });
    expect(c.link).toBe(`${CARDAPIO}?cupom=${codigo}`);
    const [pedido] = await ownerQuery<{ before_state: { cupom?: { codigo: string } } }>(`select before_state from liame.action_request where id = $1`, [c.action_id]);
    expect(pedido!.before_state.cupom?.codigo).toBe(codigo);
    expect(chamadasAoRegem.length).toBe(antes);

    // A aprovação: o cupom nasce no Regem antes de qualquer objeto na Meta; depois, a campanha.
    await aprovar(e, c.action_id!);
    await executor.executeBatch(20, { tenantIds: [e.tenantId] });
    const criacoes = chamadasAoRegem.slice(antes).filter((x) => x.tipo === 'criar');
    expect(criacoes).toHaveLength(1);
    expect(criacoes[0]!.criadosNaMetaAntes).toBe(meta.criados.length - 4);
    const [linha] = await ownerQuery<{ status: string; coupon_id: string | null; coupon_created_at: Date | null; meta_campaign_id: string | null }>(
      `select status, coupon_id, coupon_created_at, meta_campaign_id from liame.ad_campaign_new where id = $1`,
      [c.id],
    );
    expect(linha).toMatchObject({ status: 'criada' });
    expect(linha!.coupon_id).not.toBeNull();
    // A mesma aprovação de novo (o executor que volta): nada de outro cupom.
    await executor.executeBatch(20, { tenantIds: [e.tenantId] });
    expect(chamadasAoRegem.slice(antes).filter((x) => x.tipo === 'criar')).toHaveLength(1);
    expect(NewCampaignResponse.parse((await api.call('GET', `/v1/new-campaigns/${c.id}`, { cookie: e.cookie })).body).coupon?.status).toBe('criado');

    // A campanha aparece na lista do Liame (a leitura da Meta): a rotina liga o cupom a ela, exclusivo.
    const campanha = randomUUID();
    await ownerQuery(`insert into liame.campaign (id, tenant_id, connected_account_id, provider, external_id, name, status) values ($1, $2, $3, 'meta_ads', $4, 'TRIO10', 'ativa')`, [
      campanha,
      e.tenantId,
      e.conta,
      linha!.meta_campaign_id,
    ]);
    expect(await escolha.ligarOsCupons(20, new Date(), { tenantIds: [e.tenantId] })).toBe(1);
    const [lig] = await ownerQuery<{ campaign_id: string; exclusive: boolean }>(`select campaign_id, exclusive from liame.campaign_coupon where coupon_id = $1`, [linha!.coupon_id]);
    expect(lig).toEqual({ campaign_id: campanha, exclusive: true });
    expect(await escolha.ligarOsCupons(20, new Date(), { tenantIds: [e.tenantId] })).toBe(0);

    // As campanhas do plano: a ativada entra, com o cupom e a situação.
    expect((await lerCampanhas(e)).campaigns.count).toBe(0);
    await ownerQuery(`update liame.ad_campaign_new set active = true, activated_at = now() where id = $1`, [c.id]);
    const resumo = (await lerCampanhas(e)).campaigns;
    expect(resumo.count).toBe(1);
    expect(resumo.items![0]).toMatchObject({ id: c.id, origin_kind: 'destaque', objective: 'cardapio', situation: 'no_ar', orders: 0, coupon: { code: codigo, status: 'criado', uses: 0 } });
    expect(resumo.totals).toMatchObject({ orders: 0, orders_campaigns: 1 });
    // Sem a leitura do alcance, nulo.
    expect(resumo.items![0]!.reach).toBeNull();

    // O alcance e a frequência (P50): o alcance de 30 dias mais recente da campanha (a leitura de Resultados) e as
    // impressões dos anúncios dela na mesma janela; a impressão de fora da janela não conta, nem o alcance mais antigo.
    await ownerQuery(`update liame.ad_campaign_new set activated_at = now() - interval '5 days' where id = $1`, [c.id]);
    const grupo = randomUUID();
    const anuncio = randomUUID();
    await ownerQuery(`insert into liame.ad_group (id, tenant_id, connected_account_id, campaign_id, provider, external_id, name, status) values ($1, $2, $3, $4, 'meta_ads', 'g-trio', 'Raio', 'ativa')`, [grupo, e.tenantId, e.conta, campanha]);
    await ownerQuery(`insert into liame.ad (id, tenant_id, connected_account_id, ad_group_id, provider, external_id, name, status) values ($1, $2, $3, $4, 'meta_ads', 'a-trio', 'TRIO', 'ativa')`, [anuncio, e.tenantId, e.conta, grupo]);
    const ontem = somarDias(diaNoFuso(new Date(), SP), -1);
    const ponto = (nivel: string, externo: string, entidade: string, dia: string, nome: string, valor: number) =>
      ownerQuery(
        `insert into liame.metric_latest (connected_account_id, level, external_entity_id, metric_date, metric_name, attribution_window, tenant_id, brand_id, provider, entity_id, metric_value, currency, observed_at, changed_at)
         values ($1, $2, $3, $4, $5, '', $6, $7, 'meta_ads', $8, $9, 'BRL', now(), now())`,
        [e.conta, nivel, externo, dia, nome, e.tenantId, e.brandId, entidade, valor],
      );
    await ponto('campaign', linha!.meta_campaign_id!, campanha, ontem, 'reach_30d', 400);
    await ponto('campaign', linha!.meta_campaign_id!, campanha, somarDias(ontem, -1), 'reach_30d', 350);
    await ponto('ad', 'a-trio', anuncio, ontem, 'impressions', 300);
    await ponto('ad', 'a-trio', anuncio, somarDias(ontem, -3), 'impressions', 500);
    await ponto('ad', 'a-trio', anuncio, somarDias(ontem, -29), 'impressions', 2);
    await ponto('ad', 'a-trio', anuncio, somarDias(ontem, -30), 'impressions', 9999);
    expect((await lerCampanhas(e)).campaigns.items![0]!.reach).toEqual({ people: 400, impressions: 802, frequency: '2.01', to: ontem });
    // A campanha que começou antes da janela de 30 dias: o alcance lido não é o dela inteira; nulo.
    await ownerQuery(`update liame.ad_campaign_new set activated_at = now() - interval '40 days' where id = $1`, [c.id]);
    expect((await lerCampanhas(e)).campaigns.items![0]!.reach).toBeNull();
  }, 180_000);

  it('o Regem que recusa o cupom: nada é criado na Meta; a Meta que recusa depois do cupom: o cupom é desativado', async () => {
    const e = await cenario('Destaque · as recusas');
    const reels = await itemQueSaiu(e, 'reels', { dia: 1, hora: '18:00', format: 'reels', result: 'acima' });
    meta.reels.set(reels, true);
    await escolher(e);
    const s = await destaqueAberto(e);
    const criadosAntes = meta.criados.length;

    regemRecusa = 'Já existe um cupom com este código no Regem. Escolha outro código.';
    const c1 = NewCampaignResponse.parse((await pedir(e, reels, s.id)).body);
    await aprovar(e, c1.action_id!);
    await executor.executeBatch(20, { tenantIds: [e.tenantId] });
    const [l1] = await ownerQuery<{ status: string; error: string; coupon_created_at: Date | null }>(`select status, error, coupon_created_at from liame.ad_campaign_new where id = $1`, [c1.id]);
    expect(l1).toMatchObject({ status: 'nao_criada', coupon_created_at: null });
    expect(l1!.error).toContain('Nada foi criado na Meta');
    expect(meta.criados.length).toBe(criadosAntes);

  }, 180_000);

  it('a Meta que recusa depois de o cupom nascer: a campanha não nasce, e o cupom é desativado no Regem', async () => {
    const e = await cenario('Destaque · a Meta recusa');
    const reels = await itemQueSaiu(e, 'reels', { dia: 1, hora: '18:00', format: 'reels', result: 'acima' });
    meta.reels.set(reels, true);
    await escolher(e);
    const s = await destaqueAberto(e);
    meta.falhasDaCriacao.push({ aresta: 'adcreatives', status: 400, corpo: meta.erro(100, 'Invalid parameter', { error_subcode: 1885183, error_user_msg: 'O criativo não é aceito.' }) });
    const r2 = await pedir(e, reels, s.id);
    expect(r2.status, JSON.stringify(r2.body)).toBe(201);
    const c2 = NewCampaignResponse.parse(r2.body);
    await aprovar(e, c2.action_id!);
    await executor.executeBatch(20, { tenantIds: [e.tenantId] });
    const [l2] = await ownerQuery<{ status: string; error: string; coupon_deactivated_at: Date | null; coupon_id: string }>(
      `select status, error, coupon_deactivated_at, coupon_id from liame.ad_campaign_new where id = $1`,
      [c2.id],
    );
    expect(l2!.status).toBe('nao_criada');
    expect(l2!.coupon_deactivated_at).not.toBeNull();
    expect(l2!.error).toContain('foi desativado');
    expect(chamadasAoRegem.filter((x) => x.tipo === 'desativar' && x.chave === l2!.coupon_id)).toHaveLength(1);
    expect(NewCampaignResponse.parse((await api.call('GET', `/v1/new-campaigns/${c2.id}`, { cookie: e.cookie })).body).coupon?.status).toBe('desativado');
  }, 180_000);

  it('sem "Criar cupons" na ligação com o Regem: sem cupom, a campanha vai com o link rastreado, e a sugestão diz por quê', async () => {
    const e = await cenario('Destaque · sem cupons.criar', { criaCupom: false });
    const reels = await itemQueSaiu(e, 'reels', { dia: 1, hora: '18:00', format: 'reels', result: 'acima' });
    await escolher(e);
    const s = await destaqueAberto(e);
    expect(s.highlight!.coupon).toMatchObject({ status: 'sem_cupons_criar', code: null, source_code: 'TRIO10' });
    const c = NewCampaignResponse.parse((await pedir(e, reels, s.id)).body);
    expect(c.coupon).toBeNull();
    expect(c.link).toBe(CARDAPIO);
  }, 120_000);

  it('as regras do banco (V119): o destaque com o plano, uma por plano; a escolha por segunda; o cupom da campanha', async () => {
    const e = await cenario('Destaque · regras');
    const reels = await itemQueSaiu(e, 'reels', { dia: 1, hora: '18:00', format: 'reels', result: 'acima' });
    await escolher(e);
    const s = (await ownerQuery<{ id: string }>(`select id from liame.content_campaign_suggestion where plan_id = $1`, [e.planId]))[0]!;
    const sug = (extra: string) =>
      ownerQuery(
        `insert into liame.content_campaign_suggestion (id, tenant_id, brand_id, kind, reason, instagram_media_id, instagram_kind, published_at, expires_at, status, priority, score, why ${extra ? ', plan_id' : ''})
         values (gen_random_uuid(), $1, $2, $3, $4, $5, 'reels', now(), now() + interval '7 days', 'na_fila', 1, 0, '{}'::jsonb ${extra ? ', $6' : ''})`,
        extra ? [e.tenantId, e.brandId, 'destaque', 'oferta', `177${randomBytes(5).readUIntBE(0, 5)}`, e.planId] : [e.tenantId, e.brandId, 'destaque', 'oferta', `177${randomBytes(5).readUIntBE(0, 5)}`],
      );
    // O destaque sem o plano; o segundo destaque do mesmo plano.
    await expect(sug('')).rejects.toMatchObject({ code: '23514', constraint: 'content_campaign_suggestion_do_plano' });
    await expect(sug('plano')).rejects.toMatchObject({ code: '23505', constraint: 'uq_content_campaign_suggestion_destaque' });
    await expect(ownerQuery(`update liame.content_campaign_suggestion set reason = 'pedidos' where id = $1`, [s.id])).rejects.toMatchObject({ code: '23514', constraint: 'content_campaign_suggestion_porque' });
    // A escolha: uma por plano e segunda; a escolhida com o post; a sem acima sem post; a segunda e a semana dos posts.
    const escolhaDe = (status: string, semana: string, postsDe: string, media: string | null, decidida: boolean) =>
      ownerQuery(
        `insert into liame.content_plan_highlight_choice (id, tenant_id, brand_id, plan_id, week_start, posts_from, status, chosen_media_id, decided_at, attempts, next_at)
         values (gen_random_uuid(), $1, $2, $3, $4::date, $5::date, $6, $7, $8, 0, null)`,
        [e.tenantId, e.brandId, e.planId, semana, postsDe, status, media, decidida ? new Date().toISOString() : null],
      );
    await expect(escolhaDe('sem_acima', M, W1, null, true)).rejects.toMatchObject({ code: '23505' });
    await expect(escolhaDe('escolhido', somarDias(M, 7), M, reels, true)).rejects.toMatchObject({ code: '23505', constraint: 'uq_content_plan_highlight_choice_escolhido' });
    await expect(escolhaDe('sem_acima', somarDias(M, 7), M, reels, true)).rejects.toMatchObject({ code: '23514', constraint: 'content_plan_highlight_choice_sem_acima' });
    await expect(escolhaDe('sem_acima', somarDias(M, 7), W1, null, true)).rejects.toMatchObject({ code: '23514', constraint: 'content_plan_highlight_choice_segunda' });
    await expect(escolhaDe('falhou', somarDias(M, 7), M, null, false)).rejects.toMatchObject({ code: '23514', constraint: 'content_plan_highlight_choice_falhou' });
    await escolhaDe('sem_acima', somarDias(M, 7), M, null, true);
    // O cupom da campanha: criado só com a regra pedida; desativado só depois de criado; um cupom por campanha.
    meta.reels.set(reels, true);
    const c = NewCampaignResponse.parse((await pedir(e, reels, s.id)).body);
    await expect(ownerQuery(`update liame.ad_campaign_new set coupon_deactivated_at = now() where id = $1`, [c.id])).rejects.toMatchObject({ code: '23514', constraint: 'ad_campaign_new_cupom' });
    await expect(ownerQuery(`update liame.ad_campaign_new set coupon = '[]'::jsonb where id = $1`, [c.id])).rejects.toMatchObject({ code: '23514', constraint: 'ad_campaign_new_cupom' });
    await expect(ownerQuery(`update liame.ad_campaign_new set coupon = null, coupon_created_at = now() where id = $1`, [c.id])).rejects.toMatchObject({ code: '23514', constraint: 'ad_campaign_new_cupom' });
  }, 120_000);
});
