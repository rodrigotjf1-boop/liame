import { randomBytes, randomUUID } from 'node:crypto';
import { CampaignSuggestionsResponse, NewCampaignResponse } from '@liame/contracts';
import { type Database, withTenant } from '@liame/database';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BudgetService } from '../../src/actions/budget.service.js';
import { campanhaNovaNaMetaConnector } from '../../src/actions/campanha-nova-na-meta.js';
import { atribuirPedidos } from '../../src/attribution/motor.js';
import { gravarToques } from '../../src/attribution/toque-store.js';
import { currentStep, totpCode } from '../../src/auth/totp.js';
import { publicoNoRaio } from '../../src/campanhas/publico-no-raio.js';
import { ClienteConector } from '../../src/connectors/cliente-http.js';
import { versaoRegistrada } from '../../src/connectors/tipos.js';
import { ConteudoService } from '../../src/conteudo/conteudo.service.js';
import { DATABASE } from '../../src/database/database.module.js';
import { FlagService } from '../../src/flags/flag.service.js';
import { ARMAZEM_DE_IMAGENS } from '../../src/imagens/armazem.js';
import { KillSwitchService } from '../../src/kill-switch/kill-switch.service.js';
import { centavosParaMicros, gravarPedidos, type PedidoLido } from '../../src/orders/order-store.js';
import { VaultService } from '../../src/vault/vault.service.js';
import { ActionExecutor } from '../../src/worker/action-executor.js';
import { SugestoesDeCampanhaRotina } from '../../src/worker/sugestoes-de-campanha.service.js';
import { ownerQuery, resetIpRateLimits, startApi, type TestApi } from '../helpers/api.js';
import { type EmpresaComMeta, empresaComMeta, ligarFlagDaEmpresa, MetaDeMentira, SEGREDO_DO_APP_DA_META } from '../helpers/meta-de-mentira.js';
import { lojaComCardapio } from '../helpers/posts-semeados.js';
import { hasDb } from './env.js';

// PC9, parte 2: as sugestões de campanha do plano de conteúdo (P50; D-PC-52 a D-PC-58, D-PC-62, D-PC-63 e D-PC-65;
// migration 0186), contra Postgres, com a Meta de mentira só na criação da campanha. O que se prova:
//   - a rotina: a régua do post (os 20% melhores dos últimos 50 lidos ou 3 pedidos pelo link; de 24 horas a 7 dias; o
//     Reels, a foto e o carrossel; sem campanha; sem a recusa da Meta) e o ranking do cardápio; a fila e as vagas; uma por
//     post (a rotina que roda duas vezes não sugere em dobro); a falha conta a tentativa e espera; desligada, espera;
//   - "Agora não" e "Desfazer": a vaga chama a próxima; o limite de 3 por semana; a última volta para a fila; duas pessoas;
//   - "Usar a sugestão": confere de novo, a origem e o porquê congelados no pedido e na campanha, Aprovações mostra; a Meta
//     que não deixa o post virar anúncio marca a campanha, e a sugestão não volta;
//   - quem vê e quem usa (D-PC-63); a função desligada e a marca sem a conta de anúncios;
//   - as regras do banco (V119).

const AGORA = new Date();
const CARDAPIO = 'https://cardapio.exemplo.com.br/mister-centro';
const horasAntes = (h: number, de = AGORA): string => new Date(de.getTime() - h * 3_600_000).toISOString();
const depois = (h: number): Date => new Date(AGORA.getTime() + h * 3_600_000);

describe.skipIf(!hasDb)('as sugestões de campanha do plano (PC9, parte 2)', () => {
  let api: TestApi;
  let database: Database;
  let rotina: SugestoesDeCampanhaRotina;
  let executor: ActionExecutor;
  const meta = new MetaDeMentira();

  beforeAll(async () => {
    api = await startApi();
    await resetIpRateLimits();
    await meta.ligar();
    database = api.app.get(DATABASE);
    rotina = new SugestoesDeCampanhaRotina(database, api.app.get(FlagService), api.app.get(ConteudoService));
    executor = new ActionExecutor(database, api.app.get(BudgetService), api.app.get(KillSwitchService), api.app.get(FlagService));
    const vault = api.app.get(VaultService);
    campanhaNovaNaMetaConnector.ligar({
      lerSegredo: (tx, id) => vault.readSecret(tx, id),
      cliente: () => new ClienteConector(database.db, { enderecos: { meta_ads: [`${meta.base}/graph`] }, tentativas: 1, balde: { capacidade: 10_000, porSegundo: 1_000 } }),
      graphUrl: `${meta.base}/graph`,
      appSecret: SEGREDO_DO_APP_DA_META,
      versao: (capacidade) => versaoRegistrada(database.db, 'meta_ads', capacidade),
      armazem: api.app.get(ARMAZEM_DE_IMAGENS),
    });
    // A estimativa de público do pedido vai à Meta de mentira (que não a conhece: o pedido segue sem estimativa), nunca à de
    // verdade.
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
  });
  afterAll(async () => {
    await meta.desligar();
    await api?.close();
  });

  type Cenario = EmpresaComMeta & { instagram: string; contaIg: string; unitId: string; regem: string };

  /** A empresa com a conta de anúncios, a Página e o Instagram, a loja com o cardápio no endereço e as funções ligadas. */
  async function cenario(nome: string): Promise<Cenario> {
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
              latitude = -22.906847, longitude = -43.172897, location_precision = 'endereco', timezone = 'America/Sao_Paulo'
        where id = $1`,
      [unitId],
    );
    for (const f of ['meta_write', 'campanha_nova', 'plano_conteudo'] as const) await ligarFlagDaEmpresa(api, f, e.tenantId, true);
    return { ...e, instagram, contaIg, unitId, regem: contaId };
  }

  /** Um post na leitura de "Do seu Instagram", com os números (o alcance e os envios; os salvos, zero) lidos há 1 hora. */
  async function post(e: Cenario, o: { kind?: string; horas: number; alcance?: number; envios?: number; legenda?: string }): Promise<string> {
    const id = `179${randomBytes(6).readUIntBE(0, 6)}`;
    await ownerQuery(
      `insert into liame.instagram_media (connected_account_id, tenant_id, brand_id, media_id, kind, caption, permalink, thumbnail_url, has_file, published_at,
                                          reach, shares, saved, likes, comments, metrics_read_at)
       values ($1, $2, $3, $4, $5, $6, $7, 'https://scontent.exemplo/capa.jpg', false, $8, $9, $10, 0, 12, 1, $11)`,
      [e.contaIg, e.tenantId, e.brandId, id, o.kind ?? 'foto', o.legenda ?? 'Sextou na loja.', `https://www.instagram.com/p/${id}/`, horasAntes(o.horas), o.alcance ?? 1000, o.envios ?? 1, horasAntes(1)],
    );
    return id;
  }
  /** 30 posts antigos (de 8 a 37 dias), de 1 a 10 envios por mil alcançados: a base da régua. */
  async function antigos(e: Cenario): Promise<void> {
    for (let i = 0; i < 30; i++) await post(e, { horas: 24 * (8 + i), envios: 1 + (i % 10), legenda: i === 0 ? 'O TRIO 08 voltou.' : 'Sextou na loja.' });
  }

  /** Pedidos confirmados pelo link de um post do Instagram que saiu pelo Liame: o post da Agenda, o link e os cliques. */
  async function pedidosPeloLink(e: Cenario, mediaId: string, n: number, publicadoHa: number): Promise<void> {
    const postId = randomUUID();
    const codigo = `LK${randomBytes(6).toString('hex').toUpperCase()}`;
    await ownerQuery(`insert into liame.social_post (id, tenant_id, brand_id, kind, photo_sha256, publish_at) values ($1, $2, $3, 'post', $4, $5)`, [
      postId,
      e.tenantId,
      e.brandId,
      'a'.repeat(64),
      horasAntes(publicadoHa),
    ]);
    await ownerQuery(
      `insert into liame.social_post_channel (id, tenant_id, post_id, channel, body, status, external_id, published_at) values ($1, $2, $3, 'instagram', 'Sextou.', 'publicado', $4, $5)`,
      [randomUUID(), e.tenantId, postId, mediaId, horasAntes(publicadoHa)],
    );
    await ownerQuery(
      `insert into liame.tracking_link (id, tenant_id, brand_id, unit_id, code, name, provider, kind, post_id, destination_url, utm_source, utm_medium, utm_campaign)
       values ($1, $2, $3, $4, $5, 'Post', 'instagram', 'post', $6, $7, 'instagram', 'social', 'post')`,
      [randomUUID(), e.tenantId, e.brandId, e.unitId, codigo, postId, CARDAPIO],
    );
    const ids = Array.from({ length: n }, () => `pl${randomBytes(5).toString('hex')}`);
    await withTenant(database.db, e.tenantId, async (tx) => {
      const r = await gravarPedidos(
        tx,
        { tenantId: e.tenantId, brandId: e.brandId, unitId: e.unitId, connectedAccountId: e.regem, provider: 'regem' },
        ids.map((x, i) => pedido(x, horasAntes(publicadoHa - 2 - i), [{ codigo: 'trio8', nome: 'TRIO 08' }])),
      );
      await gravarToques(
        tx,
        { tenantId: e.tenantId, brandId: e.brandId, connectedAccountId: e.regem },
        ids.map((x, i) => ({ externalId: `t${x}`, kind: 'clique' as const, occurredAt: horasAntes(publicadoHa - 1 - i), orderExternalId: x, linkCode: codigo })),
      );
      await atribuirPedidos(tx, { tenantId: e.tenantId, orderIds: r.alterados.map((a) => a.id), gatilho: 'pedidos' });
    });
  }
  /** Pedidos do caixa com os produtos do cardápio (o ranking da PC4): cada um com os itens dados. */
  async function vendas(e: Cenario, n: number, itens: Array<{ codigo: string; nome: string }>): Promise<void> {
    await withTenant(database.db, e.tenantId, (tx) =>
      gravarPedidos(
        tx,
        { tenantId: e.tenantId, brandId: e.brandId, unitId: e.unitId, connectedAccountId: e.regem, provider: 'regem' },
        Array.from({ length: n }, (_, i) => pedido(`v${randomBytes(5).toString('hex')}`, horasAntes(48 + i * 6), itens)),
      ),
    );
  }
  const pedido = (externalId: string, confirmado: string, itens: Array<{ codigo: string; nome: string }>): PedidoLido => ({
    externalId,
    channel: 'cardapio',
    channelGroup: 'cardapio',
    status: 'confirmado',
    currency: 'BRL',
    timezone: 'America/Sao_Paulo',
    revenueMicros: BigInt(itens.length) * 30_000_000n,
    discountMicros: 0n,
    refundedMicros: 0n,
    couponCode: null,
    customer: null,
    isNewCustomer: null,
    placedAt: confirmado,
    confirmedAt: confirmado,
    cancelledAt: null,
    version: 1n,
    sourceUpdatedAt: confirmado,
    items: itens.map((it, i) => ({ externalId: `i${i}`, productExternalId: it.codigo, name: it.nome, quantity: '1', revenueMicros: centavosParaMicros(3000), costMicros: null })),
  });

  const rodar = async (e: Cenario, agora = AGORA) => {
    await rotina.abrir(500, agora, { tenantIds: [e.tenantId] });
    return rotina.executarLote(20, { tenantIds: [e.tenantId] }, agora);
  };
  /** A rotina de novo (a vez da marca volta já). */
  const rodarDeNovo = async (e: Cenario, agora = AGORA) => {
    await ownerQuery(`update liame.content_campaign_suggestion_turn set next_at = $2 where brand_id = $1`, [e.brandId, agora.toISOString()]);
    return rotina.executarLote(20, { tenantIds: [e.tenantId] }, agora);
  };
  const sugestoes = async (e: Cenario) =>
    ownerQuery<{ id: string; kind: string; reason: string; status: string; instagram_media_id: string | null; product_code: string | null; week_start: string | null; why: Record<string, unknown> }>(
      `select id, kind, reason, status, instagram_media_id, product_code, week_start::text, why from liame.content_campaign_suggestion where brand_id = $1 order by created_at, id`,
      [e.brandId],
    );
  const deQuem = async (e: Cenario, media: string) => (await sugestoes(e)).find((s) => s.instagram_media_id === media)!;
  const ler = async (e: Cenario) => {
    const r = await api.call('GET', `/v1/content/campaign-suggestions?brand_id=${e.brandId}`, { cookie: e.cookie });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return CampaignSuggestionsResponse.parse(r.body);
  };
  const dispensar = (e: Cenario, id: string) => api.call('POST', `/v1/content/campaign-suggestions/${id}/dismiss`, { cookie: e.cookie });
  const desfazer = (e: Cenario, id: string) => api.call('POST', `/v1/content/campaign-suggestions/${id}/restore`, { cookie: e.cookie });
  const pedir = (e: Cenario, media: string, extra: Record<string, unknown> = {}) =>
    api.call('POST', '/v1/new-campaigns', {
      cookie: e.cookie,
      body: { brand_id: e.brandId, instagram_media_id: media, unit_id: e.unitId, name: 'Foto · impulsionar', objective: 'alcance', radius_km: 5, daily_budget_micros: 6_000_000, media_confirmation: 'sem_bebida', ...extra },
    });
  const pedidoDe = async (id: string) =>
    (await ownerQuery<{ status: string; plan_hash: string; before_state: Record<string, unknown> }>(`select status, plan_hash, before_state from liame.action_request where id = $1`, [id]))[0]!;
  async function aprovar(e: Cenario, pedido: string): Promise<void> {
    await ownerQuery(`update liame.app_user set totp_last_step = null where id = $1`, [e.userId]);
    await ownerQuery(`delete from liame.rate_limit where key = $1`, [`segundo-fator:${e.userId}`]);
    const r = await api.call('POST', `/v1/actions/${pedido}/approve`, { cookie: e.cookie, body: { plan_hash: (await pedidoDe(pedido)).plan_hash, code: totpCode(e.secret, currentStep()) } });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
  }

  it('a rotina: a régua do post (20% ou 3 pedidos, a janela, o tipo, sem campanha), o cardápio na fila, as vagas e uma por post', async () => {
    const e = await cenario('Sugestões · a régua');
    await antigos(e);
    // A: a foto de 30 horas, 20 por mil (o 2º dos lidos). B: o carrossel de 3 dias, 1 por mil, com 3 pedidos pelo link.
    const a = await post(e, { horas: 30, alcance: 500, envios: 10, legenda: 'A batata da casa.' });
    const b = await post(e, { kind: 'carrossel', horas: 72, envios: 1 });
    await pedidosPeloLink(e, b, 3, 70);
    // Ficam de fora: o Reels que já tem campanha pedida, o vídeo do feed, a foto de 10 horas, a de 8 dias (o 1º dos lidos)
    // e o Reels com 2 pedidos e 2 por mil.
    const comCampanha = await post(e, { kind: 'reels', horas: 50, envios: 19 });
    const video = await post(e, { kind: 'video', horas: 50, envios: 18 });
    const nova = await post(e, { horas: 10, envios: 17 });
    await post(e, { horas: 200, envios: 25 });
    const doisPedidos = await post(e, { kind: 'reels', horas: 60, envios: 2 });
    await pedidosPeloLink(e, doisPedidos, 2, 58);
    meta.reels.set(comCampanha, true);
    expect((await pedir(e, comCampanha, { name: 'Reels · já pedido' })).status).toBe(201);
    // O cardápio: o Trio Kids vende em todos os pedidos e nunca apareceu; o TRIO 08 apareceu numa legenda.
    await vendas(e, 24, [
      { codigo: 'kids', nome: 'Trio Kids' },
      { codigo: 'trio8', nome: 'TRIO 08' },
    ]);

    const vez = await rodar(e);
    expect(vez).toMatchObject([{ brandId: e.brandId, situacao: 'feito', entraram: 3, abriram: 2 }]);
    const s = await sugestoes(e);
    expect(s.map((x) => [x.instagram_media_id ?? x.product_code, x.kind, x.reason, x.status]).sort()).toEqual(
      [
        [a, 'post', 'engajamento', 'aberta'],
        [b, 'post', 'pedidos', 'aberta'],
        ['kids', 'cardapio', 'vende_bem_nunca_apareceu', 'na_fila'],
      ].sort(),
    );
    for (const x of [video, nova, doisPedidos, comCampanha]) expect(s.some((y) => y.instagram_media_id === x)).toBe(false);

    const lido = await ler(e);
    expect(lido.availability.status).toBe('disponivel');
    expect(lido.can_use).toBe(true);
    // A ordem: o post que trouxe pedidos, depois o melhor por envios e salvos.
    expect(lido.items.map((i) => [i.post?.id, i.reason])).toEqual([
      [b, 'pedidos'],
      [a, 'engajamento'],
    ]);
    const [deB, deA] = lido.items;
    expect(deA).toMatchObject({ kind: 'post', counting: true, product: null, post: { id: a, kind: 'foto', caption: 'A batata da casa.' } });
    expect(deA!.why).toMatchObject({ value: 20, rank: 2, pool: 37, line_rank: 8, orders: 0 });
    expect(deA!.why.text).toMatch(/^Teve 20,0 envios e salvos por mil alcançados, o 2º dos seus 37 posts lidos \(as fotos têm .+ em média\)\. Os 20% melhores vão até o 8º\.$/);
    expect(deA!.why.best[0]).toMatchObject({ value: 25 });
    // Sem plano e sem teto do mês: alcance no raio de 5 km, R$ 6 por dia, por 5 dias.
    expect(deA!.proposal).toMatchObject({ objective: 'alcance', objective_reason: 'sem_plano', daily_budget_micros: 6_000_000, days: 5, total_micros: 30_000_000, radius_km: 5, radius_source: 'padrao', unit_id: e.unitId, budget: { status: 'sem_teto' } });
    expect(deB).toMatchObject({ counting: false, why: { orders: 3 } });
    expect(deB!.why.text.startsWith('Trouxe 3 pedidos confirmados pelo link do post, no caixa do Regem (a régua pede 3).')).toBe(true);
    expect(deB!.proposal).toMatchObject({ objective: 'cardapio', objective_reason: 'trouxe_pedidos' });
    expect(lido.slots).toMatchObject({ open: 2, open_max: 2, week: 2, week_max: 3, waiting: { kind: 'cardapio', label: 'Trio Kids' } });
    expect(lido.checked_at).not.toBeNull();
    expect(lido.meta_refused).toBeNull();

    // A rotina que roda de novo não sugere em dobro (uma por post e uma por produto).
    expect(await rodarDeNovo(e, depois(3))).toMatchObject([{ situacao: 'feito', entraram: 0, abriram: 0 }]);
    expect(await sugestoes(e)).toHaveLength(3);
  }, 120_000);

  it('"Agora não" e "Desfazer" (D-PC-54) e as vagas (D-PC-53): a próxima entra; 3 por semana; a última volta para a fila; duas pessoas', async () => {
    const e = await cenario('Sugestões · as vagas');
    await antigos(e);
    const [p20, p19, p18, p17] = [await post(e, { horas: 30, envios: 20 }), await post(e, { horas: 40, envios: 19 }), await post(e, { horas: 50, envios: 18 }), await post(e, { horas: 60, envios: 17 })];
    await rodar(e);
    const id = async (m: string) => (await deQuem(e, m)).id;
    expect((await ler(e)).items.map((i) => i.post?.id)).toEqual([p20, p19]);

    // "Agora não": a vaga chama a próxima (a 3ª da semana).
    let r = await dispensar(e, await id(p20));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    let c = CampaignSuggestionsResponse.parse(r.body);
    expect(c.items.map((i) => i.post?.id)).toEqual([p19, p18]);
    expect(c.slots).toMatchObject({ open: 2, week: 3 });
    expect((await deQuem(e, p20)).status).toBe('dispensada');

    // Duas pessoas no mesmo "Agora não": uma passa, a outra recebe 409 (a vez da marca e a sugestão travadas).
    const alvo = await id(p19);
    const duas = await Promise.all([dispensar(e, alvo), dispensar(e, alvo)]);
    expect(duas.map((x) => x.status).sort()).toEqual([200, 409]);
    expect(duas.find((x) => x.status === 409)!.body).toMatchObject({ code: 'sugestao-fechada' });
    // O limite da semana: 3 de 3; o Reels de 60 horas espera a vez.
    c = await ler(e);
    expect(c.items.map((i) => i.post?.id)).toEqual([p18]);
    expect(c.slots).toMatchObject({ open: 1, week: 3, waiting: { kind: 'post' } });
    expect(c.slots.waiting!.label.startsWith('a foto de ')).toBe(true);
    expect((await deQuem(e, p17)).status).toBe('na_fila');

    // "Desfazer": a sugestão volta; com 3 abertas, a última que entrou volta para a fila, com a vaga da semana.
    r = await desfazer(e, await id(p19));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(CampaignSuggestionsResponse.parse(r.body).items.map((i) => i.post?.id).sort()).toEqual([p18, p19].sort());
    r = await desfazer(e, await id(p20));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    c = CampaignSuggestionsResponse.parse(r.body);
    expect(c.items.map((i) => i.post?.id).sort()).toEqual([p19, p20].sort());
    expect(c.slots).toMatchObject({ open: 2, week: 2 });
    expect(await deQuem(e, p18)).toMatchObject({ status: 'na_fila', week_start: null });
    expect((await desfazer(e, await id(p20))).body).toMatchObject({ code: 'sugestao-nao-dispensada' });

    // A semana seguinte (as vagas desta passam para a semana de antes): o "Agora não" chama a próxima de novo.
    await ownerQuery(`update liame.content_campaign_suggestion set week_start = week_start - 7 where brand_id = $1 and week_start is not null`, [e.brandId]);
    c = CampaignSuggestionsResponse.parse((await dispensar(e, await id(p20))).body);
    expect(c.items.map((i) => i.post?.id).sort()).toEqual([p18, p19].sort());
    expect(c.slots).toMatchObject({ open: 2, week: 1 });
    // O post dispensado não volta (D-PC-54), mesmo passando na régua.
    await rodarDeNovo(e, depois(3));
    expect((await deQuem(e, p20)).status).toBe('dispensada');
  }, 120_000);

  it('"Usar a sugestão" (D-PC-57 e D-PC-65): confere de novo; a origem e o porquê congelados no pedido, na campanha e em Aprovações; a vaga chama a próxima', async () => {
    const e = await cenario('Sugestões · usar');
    await antigos(e);
    const [p1, p2, p3] = [await post(e, { horas: 30, envios: 20 }), await post(e, { horas: 40, envios: 19 }), await post(e, { horas: 50, envios: 18 })];
    await rodar(e);
    const s1 = (await deQuem(e, p1)).id;
    const s2 = (await deQuem(e, p2)).id;
    for (const p of [p1, p2, p3]) meta.reels.set(p, true);

    // A sugestão de outro post, ou que não existe: recusa sem criar nada.
    expect((await pedir(e, p2, { suggestion_id: s1 })).body).toMatchObject({ code: 'sugestao-de-outro-post' });
    expect((await pedir(e, p1, { suggestion_id: randomUUID() })).body).toMatchObject({ code: 'sugestao-nao-encontrada' });

    const r = await pedir(e, p1, { suggestion_id: s1 });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const c = NewCampaignResponse.parse(r.body);
    const porque = (await deQuem(e, p1)).why;
    expect(c.origin).toMatchObject({ suggestion_id: s1, suggestion_kind: 'post', reason: 'engajamento', why: porque.text, value: 20, current_value: 20 });
    expect(c.origin!.used_by).toBeTruthy();
    // No pedido de Aprovações, no estado que a pessoa aprova (e no hash dele), e na campanha.
    expect((await pedidoDe(c.action_id!)).before_state).toMatchObject({ origem: { sugestao: s1, tipo: 'post', motivo: 'engajamento', porque: porque.text } });
    const [linha] = await ownerQuery<{ suggestion_id: string; origin: Record<string, unknown> }>(`select suggestion_id, origin from liame.ad_campaign_new where id = $1`, [c.id]);
    expect(linha).toMatchObject({ suggestion_id: s1, origin: { suggestion_id: s1, why: porque.text } });
    const lista = await api.call('GET', '/v1/actions', { cookie: e.cookie });
    const doPedido = (lista.body.items as Array<{ id: string; from_plan_suggestion?: boolean }>).find((a) => a.id === c.action_id)!;
    expect(doPedido.from_plan_suggestion).toBe(true);
    expect((lista.body.items as Array<{ from_plan_suggestion?: boolean }>).filter((a) => a.from_plan_suggestion).length).toBe(1);
    // A sugestão usada sai; a vaga chama a próxima.
    expect((await deQuem(e, p1)).status).toBe('usada');
    expect((await ler(e)).items.map((i) => i.post?.id).sort()).toEqual([p2, p3].sort());
    // Usada não se usa de novo.
    expect((await pedir(e, p1, { suggestion_id: s1 })).body).toMatchObject({ code: 'sugestao-fechada' });

    // Congelada: o número do post muda, a rotina roda de novo e o porquê guardado na sugestão muda; a origem da campanha
    // fica como estava, e o número de agora aparece ao lado.
    await ownerQuery(`update liame.instagram_media set shares = 2, metrics_read_at = now() where media_id = $1`, [p1]);
    await rodarDeNovo(e, depois(3));
    await ownerQuery(`update liame.content_campaign_suggestion set why = jsonb_set(why, '{text}', '"Um porquê de agora."'::jsonb) where id = $1`, [s1]);
    const agora = NewCampaignResponse.parse((await api.call('GET', `/v1/new-campaigns/${c.id}`, { cookie: e.cookie })).body);
    expect(agora.origin).toMatchObject({ why: porque.text, value: 20, current_value: 2 });
    await aprovar(e, c.action_id!);

    // Confere de novo: o post que caiu da régua (sem envios agora) não vira pedido.
    await ownerQuery(`update liame.instagram_media set shares = 0 where media_id = $1`, [p2]);
    expect((await pedir(e, p2, { suggestion_id: s2 })).body).toMatchObject({ code: 'sugestao-nao-passa' });
    expect(await ownerQuery(`select 1 from liame.ad_campaign_new where instagram_media_id = $1`, [p2])).toHaveLength(0);
  }, 120_000);

  it('a bebida alcoólica na legenda (D-A4-59): a rotina não sugere o post; a sugestão aberta cuja legenda mudou mostra por quê e não vira pedido', async () => {
    const e = await cenario('Sugestões · bebida');
    await antigos(e);
    const comChope = await post(e, { horas: 30, envios: 20, legenda: 'Smash e CHOPE gelado na sexta.' });
    const semBebida = await post(e, { horas: 40, envios: 19, legenda: 'Smash duplo na chapa.' });
    await rodar(e);
    expect((await sugestoes(e)).some((x) => x.instagram_media_id === comChope)).toBe(false);
    const sugestao = await deQuem(e, semBebida);
    expect(sugestao.status).toBe('aberta');
    expect((await ler(e)).items.find((i) => i.post?.id === semBebida)?.post?.ad_block).toBeNull();

    // A legenda mudou no Instagram depois que a sugestão abriu: a lista diz por quê, e "Usar a sugestão" não vira pedido.
    await ownerQuery(`update liame.instagram_media set caption = $2 where media_id = $1`, [semBebida, 'Smash duplo e uma caipirinha.']);
    expect((await ler(e)).items.find((i) => i.post?.id === semBebida)?.post?.ad_block).toEqual({ reason: 'legenda_com_bebida', words: ['caipirinha'], units: [], rules_version: 2 });
    meta.reels.set(semBebida, true);
    const r = await pedir(e, semBebida, { suggestion_id: sugestao.id });
    expect([r.status, r.body.code, (r.body.errors as Array<{ path: string }> | undefined)?.[0]?.path]).toEqual([422, 'legenda-com-bebida', 'instagram_media_id']);
    expect(await ownerQuery(`select 1 from liame.ad_campaign_new where instagram_media_id = $1`, [semBebida])).toHaveLength(0);
    expect((await deQuem(e, semBebida)).status).toBe('aberta');
  }, 120_000);

  it('a Meta que não deixa o post virar anúncio: a campanha fica marcada, o cartão mostra, e a sugestão não volta', async () => {
    const e = await cenario('Sugestões · a Meta não deixa');
    await antigos(e);
    const p = await post(e, { horas: 30, envios: 20 });
    await rodar(e);
    const s = (await deQuem(e, p)).id;
    meta.reels.set(p, false);
    const r = await pedir(e, p, { suggestion_id: s });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const c = NewCampaignResponse.parse(r.body);
    await aprovar(e, c.action_id!);
    await executor.executeBatch(20, { tenantIds: [e.tenantId] });
    const [linha] = await ownerQuery<{ status: string; boost_refused_at: Date | null }>(`select status, boost_refused_at from liame.ad_campaign_new where id = $1`, [c.id]);
    expect(linha!.status).toBe('nao_criada');
    expect(linha!.boost_refused_at).not.toBeNull();
    const lido = await ler(e);
    expect(lido.meta_refused).toMatchObject({ suggestion_id: s, post: { id: p } });
    expect(lido.items).toEqual([]);
    await rodarDeNovo(e, depois(3));
    expect(await sugestoes(e)).toMatchObject([{ id: s, status: 'usada' }]);
    // A regra do banco: só a campanha de post não criada leva a marca.
    await expect(ownerQuery(`update liame.ad_campaign_new set status = 'criada' where id = $1`, [c.id])).rejects.toMatchObject({ code: '23514', constraint: 'ad_campaign_new_meta_recusou' });
  }, 120_000);

  it('quem vê e quem usa (D-PC-63); a função desligada; a marca sem a conta de anúncios', async () => {
    const e = await cenario('Sugestões · quem vê');
    await antigos(e);
    const p = await post(e, { horas: 30, envios: 20 });
    await rodar(e);
    const s = (await deQuem(e, p)).id;
    const permissoes = (lista: string[]) =>
      ownerQuery(`insert into liame.role_permission (tenant_id, role_key, permission) select $1, 'dono', x from unnest($2::text[]) as x`, [e.tenantId, lista]);
    try {
      // Só vê: o cartão, sem os botões; dispensar e usar, 403.
      await permissoes(['empresa.ver', 'marcas.ver', 'campanhas.ver']);
      const lido = await ler(e);
      expect(lido.can_use).toBe(false);
      expect(lido.items).toHaveLength(1);
      expect((await dispensar(e, s)).status).toBe(403);
      expect((await pedir(e, p, { suggestion_id: s })).status).toBe(403);
      // Sem ver as campanhas: nada.
      await ownerQuery(`delete from liame.role_permission where tenant_id = $1`, [e.tenantId]);
      await permissoes(['empresa.ver', 'marcas.ver']);
      expect((await api.call('GET', `/v1/content/campaign-suggestions?brand_id=${e.brandId}`, { cookie: e.cookie })).status).toBe(403);
    } finally {
      await ownerQuery(`delete from liame.role_permission where tenant_id = $1`, [e.tenantId]);
    }
    expect((await ler(e)).can_use).toBe(true);

    // A função desligada: o cartão diz, sem a lista; dispensar, 409; a rotina espera 6 horas sem gravar.
    await ligarFlagDaEmpresa(api, 'plano_conteudo', e.tenantId, false);
    try {
      expect(await ler(e)).toMatchObject({ availability: { status: 'desligado_pela_liame' }, items: [] });
      expect((await dispensar(e, s)).body).toMatchObject({ code: 'funcao-desligada' });
      expect((await pedir(e, p, { suggestion_id: s })).body).toMatchObject({ code: 'funcao-desligada' });
      expect(await rodarDeNovo(e, depois(3))).toMatchObject([{ situacao: 'desligada' }]);
      const [vez] = await ownerQuery<{ next_at: Date }>(`select next_at from liame.content_campaign_suggestion_turn where brand_id = $1`, [e.brandId]);
      expect(new Date(vez!.next_at).toISOString()).toBe(depois(9).toISOString());
    } finally {
      await ligarFlagDaEmpresa(api, 'plano_conteudo', e.tenantId, true);
    }
    // Sem a conta de anúncios da Meta: o cartão pede a conta.
    await ownerQuery(`update liame.connected_account set disconnected_at = now() where id = $1`, [e.conta]);
    expect(await ler(e)).toMatchObject({ availability: { status: 'sem_conta_de_anuncios' }, items: [] });
  }, 120_000);

  it('a rotina que falha conta a tentativa e espera (15 minutos, 1 hora, 3 horas); a que dá certo zera', async () => {
    const e = await cenario('Sugestões · a falha');
    await antigos(e);
    await post(e, { horas: 30, envios: 20 });
    const conteudo = api.app.get(ConteudoService);
    const espiao = vi.spyOn(conteudo, 'produtos').mockRejectedValue(new Error('o ranking falhou no teste'));
    try {
      expect(await rodar(e)).toMatchObject([{ situacao: 'falhou' }]);
      let [vez] = await ownerQuery<{ attempts: number; last_error: string | null; next_at: Date }>(`select attempts, last_error, next_at from liame.content_campaign_suggestion_turn where brand_id = $1`, [e.brandId]);
      expect(vez).toMatchObject({ attempts: 1, last_error: 'erro' });
      expect(new Date(vez!.next_at).toISOString()).toBe(new Date(AGORA.getTime() + 15 * 60_000).toISOString());
      // Nada foi gravado pela metade (a transação da marca desfez).
      expect(await sugestoes(e)).toHaveLength(0);
      expect(await rodarDeNovo(e)).toMatchObject([{ situacao: 'falhou' }]);
      [vez] = await ownerQuery(`select attempts, last_error, next_at from liame.content_campaign_suggestion_turn where brand_id = $1`, [e.brandId]);
      expect(vez).toMatchObject({ attempts: 2 });
      expect(new Date(vez!.next_at).toISOString()).toBe(new Date(AGORA.getTime() + 60 * 60_000).toISOString());
    } finally {
      espiao.mockRestore();
    }
    expect(await rodarDeNovo(e)).toMatchObject([{ situacao: 'feito', abriram: 1 }]);
    const [vez] = await ownerQuery<{ attempts: number; last_error: string | null }>(`select attempts, last_error from liame.content_campaign_suggestion_turn where brand_id = $1`, [e.brandId]);
    expect(vez).toMatchObject({ attempts: 0, last_error: null });
  }, 120_000);

  it('as regras do banco (V119): o porquê de cada tipo, a vaga, a volta, uma por post e a origem da campanha', async () => {
    const e = await cenario('Sugestões · as regras');
    await antigos(e);
    const p = await post(e, { horas: 30, envios: 20 });
    await rodar(e);
    const s = await deQuem(e, p);
    const regra = (constraint: string) => ({ code: '23514', constraint });
    await expect(ownerQuery(`update liame.content_campaign_suggestion set reason = 'subindo' where id = $1`, [s.id])).rejects.toMatchObject(regra('content_campaign_suggestion_porque'));
    await expect(ownerQuery(`update liame.content_campaign_suggestion set week_start = null where id = $1`, [s.id])).rejects.toMatchObject(regra('content_campaign_suggestion_vaga'));
    await expect(ownerQuery(`update liame.content_campaign_suggestion set status = 'dispensada' where id = $1`, [s.id])).rejects.toMatchObject(regra('content_campaign_suggestion_decisao'));
    await expect(ownerQuery(`update liame.content_campaign_suggestion set returns_at = now() where id = $1`, [s.id])).rejects.toMatchObject(regra('content_campaign_suggestion_volta'));
    await expect(ownerQuery(`update liame.content_campaign_suggestion set instagram_kind = 'video' where id = $1`, [s.id])).rejects.toMatchObject(regra('content_campaign_suggestion_do_post'));
    await expect(ownerQuery(`update liame.content_campaign_suggestion set product_code = 'x' where id = $1`, [s.id])).rejects.toMatchObject(regra('content_campaign_suggestion_do_post'));
    // O que passa: a aberta com a semana; dispensada com a hora.
    await ownerQuery(`update liame.content_campaign_suggestion set status = 'dispensada', decided_at = now() where id = $1`, [s.id]);
    // Uma por post da marca.
    await expect(
      ownerQuery(
        `insert into liame.content_campaign_suggestion (id, tenant_id, brand_id, kind, reason, instagram_media_id, instagram_kind, published_at, expires_at, status, priority, score, why)
         values ($1, $2, $3, 'post', 'engajamento', $4, 'foto', now(), now() + interval '1 day', 'na_fila', 2, 1, '{}'::jsonb)`,
        [randomUUID(), e.tenantId, e.brandId, p],
      ),
    ).rejects.toMatchObject({ code: '23505' });
    // A origem da campanha: com a sugestão, a origem; a origem é um objeto.
    meta.reels.set(p, true);
    const r = await pedir(e, p);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    await expect(ownerQuery(`update liame.ad_campaign_new set suggestion_id = $2 where id = $1`, [r.body.id, s.id])).rejects.toMatchObject(regra('ad_campaign_new_origem_da_sugestao'));
    await expect(ownerQuery(`update liame.ad_campaign_new set origin = '[]'::jsonb where id = $1`, [r.body.id])).rejects.toMatchObject(regra('ad_campaign_new_origem_da_sugestao'));
    await expect(ownerQuery(`update liame.ad_campaign_new set boost_refused_at = now() where id = $1`, [r.body.id])).rejects.toMatchObject(regra('ad_campaign_new_meta_recusou'));
    // O pedido de sempre fica sem a origem no estado (o hash dos pedidos de antes não muda).
    expect(Object.keys((await pedidoDe(r.body.action_id as string)).before_state)).not.toContain('origem');
  }, 120_000);
});
