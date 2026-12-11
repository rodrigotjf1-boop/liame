import { randomBytes, randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { ClosedLoopAttentionResponse } from '@liame/contracts';
import { type Database, withTenant } from '@liame/database';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ActionService } from '../../src/actions/action.service.js';
import { BudgetService } from '../../src/actions/budget.service.js';
import { testeDeCriativoNaMetaConnector } from '../../src/actions/teste-de-criativo-na-meta.js';
import { MODELO_PADRAO } from '../../src/attribution/motor.js';
import { currentStep, totpCode } from '../../src/auth/totp.js';
import { publicoNoRaio } from '../../src/campanhas/publico-no-raio.js';
import { consultaDaEntrega } from '../../src/campanhas/teste-medida.js';
import { ClienteConector } from '../../src/connectors/cliente-http.js';
import { versaoRegistrada } from '../../src/connectors/tipos.js';
import { DATABASE } from '../../src/database/database.module.js';
import { FlagService } from '../../src/flags/flag.service.js';
import { ARMAZEM_DE_IMAGENS, type ArmazemNaMemoria } from '../../src/imagens/armazem.js';
import { KillSwitchService } from '../../src/kill-switch/kill-switch.service.js';
import { VaultService } from '../../src/vault/vault.service.js';
import { ActionExecutor } from '../../src/worker/action-executor.js';
import { TestesDeCriativoRotina } from '../../src/worker/testes-de-criativo.service.js';
import { ownerQuery, resetIpRateLimits, startApi, type TestApi } from '../helpers/api.js';
import { type EmpresaComMeta, empresaComMeta, ligarConectorNaMetaDeMentira, ligarFlagDaEmpresa, MetaDeMentira, SEGREDO_DO_APP_DA_META } from '../helpers/meta-de-mentira.js';
import { fotoGuardada, lojaComCardapio } from '../helpers/posts-semeados.js';
import { hasDb } from './env.js';

// Plano da região, R8: o teste de criativo na Meta (protótipo aprovado em 13/11/2026; D-RG-76 a D-RG-80; migration 0157),
// contra Postgres e a Meta de mentira. O que se prova:
//   - pedir: só com a função; as duas peças aprovadas, a metade exata da verba, o teto, a loja com o Regem que liberou
//     criar cupom e os códigos livres; o texto de cada anúncio com a linha do cupom; o pedido espera o código do app em
//     Aprovações; um teste vivo por marca;
//   - criar: uma campanha "Teste · …", dois conjuntos com a metade da verba cada, dois criativos e dois anúncios, cada
//     um validado antes, com a chave de idempotência do passo, tudo pausado; o teste fica `criando` até os cupons;
//   - ativar: só com o teste pronto; com o código e os limites; os cinco objetos em ativo, o anúncio antes da campanha;
//   - encerrar: sem o código, a campanha de teste pausa e o teste fica encerrado;
//   - a medida (D-RG-79 e D-RG-91): a olhada só ao fim de cada semana inteira e só com a leitura do caixa em dia; os
//     pedidos de cada criativo pelo cupom e pelo anúncio, uma vez cada; o vencedor termina o teste; mexido por fora,
//     o teste é interrompido;
//   - a Atenção (D-RG-80 e D-RG-94): o aviso do criativo que venceu, com o caminho para o teste em Aprovações, que sai
//     quando o conjunto do que perdeu aparece pausado e quando o teste é encerrado, e NÃO sai pelo prazo (a campanha de
//     teste segue gastando); e o aviso do teste interrompido, com o motivo, que também fica enquanto ela está no ar;
//   - pausar o criativo que perdeu (D-RG-80): o pedido de sempre (`conjunto_pausar`) para o conjunto dele, na conta do
//     teste; recusado sem vencedor, com a campanha de teste pausada e quando já há um pedido igual em aberto.

const CARDAPIO = 'https://cardapio.exemplo.com.br/mister-centro';
const OFERTA = 'Combo sexta: smash, batata e refri por R$ 34,90';
const DOSSIE = {
  identity: { summary: 'Hamburgueria de bairro com smash feito na chapa', audience: 'Quem mora ou trabalha no Centro', differentiator: 'Pão feito na casa todo dia', since: '2019' },
  voice: { traits: ['Direta'], rules: ['Frases curtas.'], do_example: 'Bateu a fome? O smash sai da chapa rapidinho.', dont_example: '' },
  products: { items: ['Smash Clássico R$ 29,90'] },
  offers: { items: [OFERTA] },
  forbidden: { items: [{ text: 'gourmet', why: 'não combina com a casa' }] },
  region: { area: 'Centro e Lapa', pickup: true },
};

/** A estimativa de público da Meta, numa Graph de mentira só deste arquivo: sempre uma faixa grande. */
class EstimativaDeMentira {
  private servidor: Server | null = null;
  base = '';
  async ligar(): Promise<void> {
    this.servidor = createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ data: { users_lower_bound: 50_000, users_upper_bound: 60_000, estimate_ready: true } }));
    });
    await new Promise<void>((ok) => this.servidor!.listen(0, '127.0.0.1', ok));
    this.base = `http://127.0.0.1:${(this.servidor.address() as AddressInfo).port}`;
  }
  async desligar(): Promise<void> {
    await new Promise<void>((ok) => (this.servidor ? this.servidor.close(() => ok()) : ok()));
  }
}

describe.skipIf(!hasDb)('o teste de criativo na Meta (plano da região, R8)', () => {
  let api: TestApi;
  let executor: ActionExecutor;
  let armazem: ArmazemNaMemoria;
  const meta = new MetaDeMentira();
  const estimativa = new EstimativaDeMentira();

  beforeAll(async () => {
    api = await startApi();
    await resetIpRateLimits();
    await meta.ligar();
    await estimativa.ligar();
    const database: Database = api.app.get(DATABASE);
    executor = new ActionExecutor(database, api.app.get(BudgetService), api.app.get(KillSwitchService), api.app.get(FlagService));
    armazem = api.app.get(ARMAZEM_DE_IMAGENS);
    const vault = api.app.get(VaultService);
    // O conector de anúncios de sempre: o pedido de pausar o criativo que perdeu (`conjunto_pausar`) lê o conjunto na Meta.
    ligarConectorNaMetaDeMentira(api, meta);
    testeDeCriativoNaMetaConnector.ligar({
      lerSegredo: (tx, id) => vault.readSecret(tx, id),
      cliente: () => new ClienteConector(database.db, { enderecos: { meta_ads: [`${meta.base}/graph`] }, tentativas: 1, balde: { capacidade: 10_000, porSegundo: 1_000 } }),
      graphUrl: `${meta.base}/graph`,
      appSecret: SEGREDO_DO_APP_DA_META,
      versao: (capacidade) => versaoRegistrada(database.db, 'meta_ads', capacidade),
      armazem,
    });
    publicoNoRaio.ligar({
      lerSegredo: (tx, id) => vault.readSecret(tx, id),
      cliente: () => new ClienteConector(database.db, { enderecos: { meta_ads: [`${estimativa.base}/graph`] }, tentativas: 1, balde: { capacidade: 10_000, porSegundo: 1_000 } }),
      graphUrl: `${estimativa.base}/graph`,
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
    await estimativa.desligar();
    await api?.close();
  });

  type Cenario = EmpresaComMeta & { pagina: string; unitId: string; regem: string; pecas: [string, string] };

  /** Liga uma função para a empresa (as duas deste arquivo ainda não estão na lista do ajudante comum). */
  async function ligarFuncao(chave: 'teste_de_criativo' | 'regem_write', tenantId: string): Promise<void> {
    await ownerQuery(`delete from liame.feature_flag_rule where flag_key = $1 and scope_type = 'tenant' and scope_id = $2`, [chave, tenantId]);
    await ownerQuery(
      `insert into liame.feature_flag_rule (id, flag_key, scope_type, scope_id, value, rollout_percent, created_by)
       values (gen_random_uuid(), $1, 'tenant', $2, 'true'::jsonb, null, 'testes')`,
      [chave, tenantId],
    );
    api.app.get(FlagService).invalidate();
  }

  async function pecaAprovada(e: EmpresaComMeta, titulo: string, texto: string, botao = 'pedir_agora'): Promise<string> {
    const [pedidoDePeca, peca] = [randomUUID(), randomUUID()];
    await ownerQuery(
      `insert into liame.ad_piece_request (id, tenant_id, brand_id, offer, dossier_version, destination, variations, status) values ($1, $2, $3, $4, 1, 'cardapio', 1, 'concluido')`,
      [pedidoDePeca, e.tenantId, e.brandId, OFERTA],
    );
    await ownerQuery(
      `insert into liame.ad_piece (id, tenant_id, brand_id, request_id, status, version, review_status, decided_by, decided_at) values ($1, $2, $3, $4, 'aprovada', 1, 'passou', $5, now())`,
      [peca, e.tenantId, e.brandId, pedidoDePeca, e.userId],
    );
    await ownerQuery(
      `insert into liame.ad_piece_version (id, tenant_id, piece_id, version, title, body, button, review, review_status, rules_version, content_hash, author)
       values ($1, $2, $3, 1, $4, $5, $6, '{}'::jsonb, 'passou', '{}'::jsonb, $7, 'criativo')`,
      [randomUUID(), e.tenantId, peca, titulo, texto, botao, randomBytes(32).toString('hex')],
    );
    return peca;
  }

  /** A empresa com a conta de anúncios e a Página, a loja com o cardápio, o ponto no endereço e o Regem que cria cupom, o dossiê e duas peças aprovadas. */
  async function cenario(nome: string, o: { ligada?: boolean } = {}): Promise<Cenario> {
    const e = await empresaComMeta(api, meta, nome);
    await ownerQuery(`update liame.connected_account set disconnected_at = now() where id = $1`, [e.contaSemToken]);
    const pagina = `10${randomBytes(6).readUIntBE(0, 6)}`;
    await ownerQuery(
      `insert into liame.connected_account (id, tenant_id, brand_id, provider, external_id, name, provider_attributes) values ($1, $2, $3, 'facebook_page', $4, 'Mister Burgers', '{}'::jsonb)`,
      [randomUUID(), e.tenantId, e.brandId, pagina],
    );
    const { unitId, contaId: regem } = await lojaComCardapio(e, 'Loja Centro', CARDAPIO);
    await ownerQuery(`update liame.connected_account set provider_attributes = provider_attributes || '{"escopos": ["cupons.criar"]}'::jsonb where id = $1`, [regem]);
    await ownerQuery(
      `update liame.unit set address_postal_code = '20040002', address_street = 'Rua da Assembleia', address_number = '10', address_district = 'Centro',
              address_city = 'Rio de Janeiro', address_state = 'RJ', ibge_city_code = '3304557', location_source = 'cep',
              latitude = -22.906847, longitude = -43.172897, location_precision = 'endereco'
        where id = $1`,
      [unitId],
    );
    const dossie = await api.call('PUT', '/v1/brand-dossier', { cookie: e.cookie, body: { brand_id: e.brandId, base_version: 0, content: DOSSIE } });
    expect(dossie.status, JSON.stringify(dossie.body)).toBe(200);
    const pecas: [string, string] = [
      await pecaAprovada(e, 'Sexta é dia de combo', 'Smash, batata e refri por R$ 34,90. Peça pelo cardápio.'),
      await pecaAprovada(e, 'Combo sexta por R$ 34,90', 'Smash na chapa, batata e refri por R$ 34,90. É só pedir pelo cardápio.', 'ver_cardapio'),
    ];
    await ligarFlagDaEmpresa(api, 'meta_write', e.tenantId, true);
    await ligarFuncao('regem_write', e.tenantId);
    if (o.ligada ?? true) await ligarFuncao('teste_de_criativo', e.tenantId);
    return { ...e, pagina, unitId, regem, pecas };
  }

  const pedir = (e: Cenario, midias: [string, string], extra: Record<string, unknown> = {}) =>
    api.call('POST', '/v1/creative-tests', {
      cookie: e.cookie,
      body: {
        brand_id: e.brandId,
        unit_id: e.unitId,
        name: 'Combo sexta: a foto ou a outra',
        arms: [
          { piece_id: e.pecas[0], media_id: midias[0], coupon_code: 'SEXTAFOTO' },
          { piece_id: e.pecas[1], media_id: midias[1], coupon_code: 'SEXTAOUTRA' },
        ],
        discount: { kind: 'percentual', percent: 10 },
        radius_km: 3,
        daily_budget_micros: 40_000_000,
        media_confirmation: 'sem_bebida',
        ...extra,
      },
    });
  const pedidoDe = async (id: string) =>
    (await ownerQuery<{ status: string; status_reason: string | null; plan_hash: string; tool: string; mode: string; before_state: Record<string, unknown> }>(
      `select status, status_reason, plan_hash, tool, mode, before_state from liame.action_request where id = $1`,
      [id],
    ))[0]!;
  const testeDe = async (id: string) =>
    (await ownerQuery<{ status: string; active: boolean; error: string | null; meta_campaign_id: string | null; started_on: string | null; stopped_at: Date | null; stopped_by: string | null }>(
      `select status, active, error, meta_campaign_id, started_on::text as started_on, stopped_at, stopped_by from liame.campaign_test where id = $1`,
      [id],
    ))[0]!;
  const bracosDe = (id: string) =>
    ownerQuery<{ letter: string; meta_adset_id: string | null; meta_creative_id: string | null; meta_ad_id: string | null; coupon_status: string }>(
      `select letter, meta_adset_id, meta_creative_id, meta_ad_id, coupon_status from liame.campaign_test_arm where test_id = $1 order by letter`,
      [id],
    );
  async function aprovar(e: Cenario, pedido: string): Promise<void> {
    await ownerQuery(`update liame.app_user set totp_last_step = null where id = $1`, [e.userId]);
    await ownerQuery(`delete from liame.rate_limit where key = $1`, [`segundo-fator:${e.userId}`]);
    const r = await api.call('POST', `/v1/actions/${pedido}/approve`, { cookie: e.cookie, body: { plan_hash: (await pedidoDe(pedido)).plan_hash, code: totpCode(e.secret, currentStep()) } });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
  }
  const executar = (e: Cenario) => executor.executeBatch(20, { tenantIds: [e.tenantId] });
  const doTeste = (id: string, aresta: string) => meta.criados.filter((c) => c.aresta === aresta && c.chave?.startsWith(`teste:${id}:`));
  const limites = async (e: Cenario, campanha: number) => {
    await ownerQuery(`update liame.app_user set totp_last_step = null where id = $1`, [e.userId]);
    const t = await api.call('PUT', '/v1/budget/limits', { cookie: e.cookie, body: { month_micros: 3_000_000_000, campaign_daily_micros: campanha } });
    expect(t.status, JSON.stringify(t.body)).toBe(200);
  };

  it('pedir: só com a função; as peças, a metade da verba, o teto, o Regem e os códigos; o texto com o cupom; um teste vivo por marca', async () => {
    const e = await cenario('Brasa Teste Pede', { ligada: false });
    const fotos: [string, string] = [(await fotoGuardada(e, armazem, { largura: 1080, altura: 1350 })).id, (await fotoGuardada(e, armazem, { largura: 1080, altura: 1080 })).id];
    const codigo = async (r: { status: number; body: Record<string, unknown> }) => [r.status, r.body.code];
    expect(await codigo(await pedir(e, fotos))).toEqual([409, 'funcao-desligada']);
    await ligarFuncao('teste_de_criativo', e.tenantId);

    // O contrato: os dois códigos iguais, os dois criativos iguais e a verba abaixo do mínimo nem chegam à regra.
    expect((await pedir(e, fotos, { arms: [{ piece_id: e.pecas[0], media_id: fotos[0], coupon_code: 'IGUAL1' }, { piece_id: e.pecas[1], media_id: fotos[1], coupon_code: 'IGUAL1' }] })).status).toBe(400);
    expect((await pedir(e, fotos, { arms: [{ piece_id: e.pecas[0], media_id: fotos[0], coupon_code: 'SEXTAFOTO' }, { piece_id: e.pecas[0], media_id: fotos[0], coupon_code: 'SEXTAOUTRA' }] })).status).toBe(400);
    expect((await pedir(e, fotos, { daily_budget_micros: 19_000_000 })).status).toBe(400);

    await ownerQuery(`update liame.ad_piece set status = 'decidir' where id = $1`, [e.pecas[1]]);
    expect(await codigo(await pedir(e, fotos))).toEqual([422, 'peca-nao-aprovada']);
    await ownerQuery(`update liame.ad_piece set status = 'aprovada' where id = $1`, [e.pecas[1]]);
    // A peça de bebida alcoólica (X10; D-A4-54) não entra no teste nesta fase: 422 no campo da peça do criativo.
    await ownerQuery(`update liame.ad_piece_version set warning = 'moderacao' where piece_id = $1`, [e.pecas[1]]);
    const deBebida = await pedir(e, fotos);
    expect([deBebida.status, deBebida.body.code, deBebida.body.detail, (deBebida.body.errors as Array<{ path: string }> | undefined)?.[0]?.path]).toEqual([
      422,
      'peca-de-bebida',
      'A peça do criativo B é de bebida alcoólica, e o teste de criativo não aceita a peça de bebida nesta fase. Anuncie a bebida pela campanha nova, que vai só para maiores de 18, com a cláusula.',
      'arms.1.piece_id',
    ]);
    await ownerQuery(`update liame.ad_piece_version set warning = null where piece_id = $1`, [e.pecas[1]]);
    expect(await codigo(await pedir(e, [fotos[0], randomUUID()]))).toEqual([422, 'midia-fora-das-fotos']);
    // Sem a confirmação de que a foto ou o vídeo de cada criativo não mostra bebida alcoólica (D-A4-59): recusado, com o
    // motivo, e nada criado; o valor fora da lista não passa do contrato.
    const semConfirmacao = await pedir(e, fotos, { media_confirmation: undefined });
    expect([semConfirmacao.status, semConfirmacao.body.code, semConfirmacao.body.detail, (semConfirmacao.body.errors as Array<{ path: string }> | undefined)?.[0]?.path]).toEqual([
      422,
      'midia-sem-confirmacao',
      'Confirme o que a foto ou o vídeo de cada criativo mostra. Se algum mostra bebida, escolha outra foto ou outro vídeo.',
      'media_confirmation',
    ]);
    expect((await pedir(e, fotos, { media_confirmation: 'com_bebida' })).status).toBe(400);
    expect(await ownerQuery(`select 1 from liame.campaign_test where tenant_id = $1`, [e.tenantId])).toHaveLength(0);
    // R$ 40,01 por dia: a metade não fecha em centavos.
    expect(await codigo(await pedir(e, fotos, { daily_budget_micros: 40_010_000 }))).toEqual([422, 'verba-invalida']);
    // O teto por campanha vale para a verba do teste INTEIRO.
    await limites(e, 30_000_000);
    expect(await codigo(await pedir(e, fotos))).toEqual([422, 'acima-do-teto']);
    await limites(e, 50_000_000);
    // A loja que não liberou criar cupom no Regem, e o código que já existe nela.
    await ownerQuery(`update liame.connected_account set provider_attributes = provider_attributes - 'escopos' where id = $1`, [e.regem]);
    expect(await codigo(await pedir(e, fotos))).toEqual([409, 'regem-sem-cupom']);
    await ownerQuery(`update liame.connected_account set provider_attributes = provider_attributes || '{"escopos": ["cupons.criar"]}'::jsonb where id = $1`, [e.regem]);
    await ownerQuery(
      `insert into liame.coupon (id, tenant_id, brand_id, connected_account_id, external_id, code, kind, percent, active, source_version, source_updated_at)
       values ($1, $2, $3, $4, $5, 'SEXTAOUTRA', 'percentual', 10, true, 1, now())`,
      [randomUUID(), e.tenantId, e.brandId, e.regem, randomUUID()],
    );
    expect(await codigo(await pedir(e, fotos))).toEqual([422, 'cupom-em-uso']);
    await ownerQuery(`delete from liame.coupon where connected_account_id = $1`, [e.regem]);

    const r = await pedir(e, fotos);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body).toMatchObject({ status: 'pedido', active: false, daily_budget_micros: 40_000_000, radius_km: 3, min_days: 7, max_days: 28, link: CARDAPIO, meta: { campaign_id: null } });
    expect(r.body.discount).toMatchObject({ kind: 'percentual', percent: 10, value_cents: null, min_order_cents: 0 });
    const [a, b] = r.body.arms as Array<Record<string, unknown>>;
    expect(a).toMatchObject({ letter: 'A', piece_id: e.pecas[0], coupon_code: 'SEXTAFOTO', coupon_status: 'a_criar' });
    expect(a!.ad_text).toBe('Smash, batata e refri por R$ 34,90. Peça pelo cardápio.\n\nCupom SEXTAFOTO: 10% de desconto.');
    expect(b).toMatchObject({ letter: 'B', piece_id: e.pecas[1], coupon_code: 'SEXTAOUTRA' });
    expect(b!.ad_text).toBe('Smash na chapa, batata e refri por R$ 34,90. É só pedir pelo cardápio.\n\nCupom SEXTAOUTRA: 10% de desconto.');
    const pedido = await pedidoDe(r.body.action_id as string);
    expect(pedido).toMatchObject({ status: 'aguardando_aprovacao', tool: 'teste_de_criativo_criar' });
    expect(pedido.before_state).toMatchObject({ nome: 'Combo sexta: a foto ou a outra', objetivo: 'cardapio', verba_diaria_micros: 40_000_000, raio_km: 3, situacao: 'pedido', ativa: false, pagina: { id: e.pagina } });
    // A confirmação das mídias (D-A4-59) fica na auditoria do pedido.
    const [auditoria] = await ownerQuery<{ after: Record<string, unknown> }>(
      `select "after" from liame.audit_event where chain_key = $1 and resource_id = $2 and action = 'teste_de_criativo.pedir'`,
      [e.tenantId, r.body.id],
    );
    expect(auditoria!.after.media_confirmation).toBe('sem_bebida');
    // Nada vai à Meta antes da aprovação, e a marca só tem um teste vivo por vez.
    expect(doTeste(r.body.id as string, 'campaigns')).toEqual([]);
    expect(await codigo(await pedir(e, fotos))).toEqual([409, 'teste-em-andamento']);
    // Recusado em Aprovações, a marca fica livre para outro teste.
    await ownerQuery(`update liame.action_request set status = 'cancelada' where id = $1`, [r.body.action_id]);
    expect((await pedir(e, fotos)).status).toBe(201);
    expect((await api.call('GET', `/v1/creative-tests/${r.body.id}`, { cookie: e.cookie })).body.status).toBe('cancelado');
  }, 120_000);

  it('as opções da gaveta (D-RG-96): a função, o cupom da loja na ordem do pedido e o teste vivo da marca', async () => {
    const e = await cenario('Brasa Teste Opcoes', { ligada: false });
    type Opcoes = { enabled: boolean; live: unknown; units: Array<{ unit_id: string; coupons: string }> };
    const ler = async () => {
      const r = await api.call('GET', `/v1/creative-tests/options?brand_id=${e.brandId}`, { cookie: e.cookie });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      return r.body as Opcoes;
    };
    const doCupom = async () => (await ler()).units.find((u) => u.unit_id === e.unitId)?.coupons;
    expect(await ler()).toMatchObject({ enabled: false, live: null });
    expect(await doCupom()).toBe('pronto');
    await ligarFuncao('teste_de_criativo', e.tenantId);
    expect((await ler()).enabled).toBe(true);
    // A mesma ordem do pedido: o Regem ligado, a permissão de criar cupom, a escrita da empresa.
    await ownerQuery(`update liame.feature_flag_rule set value = 'false'::jsonb where flag_key = 'regem_write' and scope_type = 'tenant' and scope_id = $1`, [e.tenantId]);
    api.app.get(FlagService).invalidate();
    expect(await doCupom()).toBe('escrita_desligada');
    await ownerQuery(`update liame.connected_account set provider_attributes = provider_attributes - 'escopos' where id = $1`, [e.regem]);
    expect(await doCupom()).toBe('sem_permissao');
    await ownerQuery(`update liame.connected_account set disconnected_at = now() where id = $1`, [e.regem]);
    expect(await doCupom()).toBe('sem_regem');
    await ownerQuery(`update liame.connected_account set disconnected_at = null, provider_attributes = provider_attributes || '{"escopos": ["cupons.criar"]}'::jsonb where id = $1`, [e.regem]);
    await ligarFuncao('regem_write', e.tenantId);
    expect(await doCupom()).toBe('pronto');
    // O teste vivo da marca aparece; a gaveta diz e não deixa pedir outro.
    const fotos: [string, string] = [(await fotoGuardada(e, armazem, { largura: 1080, altura: 1350 })).id, (await fotoGuardada(e, armazem, { largura: 1080, altura: 1080 })).id];
    const r = await pedir(e, fotos);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect((await ler()).live).toEqual({ id: r.body.id, kind: 'criativo', name: 'Combo sexta: a foto ou a outra', status: 'pedido' });
  }, 120_000);

  it('criar, ativar e encerrar: uma campanha com dois conjuntos de metade da verba, tudo pausado; ativar com o código; encerrar sem ele', async () => {
    const e = await cenario('Brasa Teste Cria');
    const fotos: [string, string] = [(await fotoGuardada(e, armazem, { largura: 1080, altura: 1350 })).id, (await fotoGuardada(e, armazem, { largura: 1080, altura: 1080 })).id];
    await limites(e, 50_000_000);
    const r = await pedir(e, fotos);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const id = r.body.id as string;
    await aprovar(e, r.body.action_id as string);
    await executar(e);
    expect((await pedidoDe(r.body.action_id as string)).status).toBe('executada');

    // Na Meta: uma campanha, e para cada criativo o conjunto, o criativo e o anúncio, com a chave de idempotência do passo.
    const [campanha] = doTeste(id, 'campaigns');
    expect(campanha).toMatchObject({ chave: `teste:${id}:campanha`, params: { name: 'Teste · Combo sexta: a foto ou a outra', status: 'PAUSED' } });
    // A verba mora em cada CONJUNTO, e não na campanha: com orçamento na campanha, a Meta deslocaria a verba para o
    // conjunto que ela preferisse, e o teste deixaria de ser meio a meio.
    expect(campanha!.params.daily_budget).toBeUndefined();
    expect(campanha!.params.lifetime_budget).toBeUndefined();
    expect(campanha!.params.is_adset_budget_sharing_enabled).toBe('false');
    const conjuntos = doTeste(id, 'adsets');
    expect(conjuntos.map((c) => [c.chave, c.params.daily_budget, c.params.campaign_id, c.params.status])).toEqual([
      [`teste:${id}:conjunto:A`, '2000', campanha!.id, 'PAUSED'],
      [`teste:${id}:conjunto:B`, '2000', campanha!.id, 'PAUSED'],
    ]);
    // O mesmo público nos dois: só o criativo muda.
    expect(conjuntos[0]!.params.targeting).toBe(conjuntos[1]!.params.targeting);
    const criativos = doTeste(id, 'adcreatives');
    expect(criativos.map((c) => c.chave)).toEqual([`teste:${id}:criativo:A`, `teste:${id}:criativo:B`]);
    expect(criativos[0]!.params.object_story_spec).toContain('Cupom SEXTAFOTO: 10% de desconto.');
    expect(criativos[1]!.params.object_story_spec).toContain('Cupom SEXTAOUTRA: 10% de desconto.');
    const anuncios = doTeste(id, 'ads');
    expect(anuncios.map((c) => [c.chave, c.params.adset_id, c.params.status])).toEqual([
      [`teste:${id}:anuncio:A`, conjuntos[0]!.id, 'PAUSED'],
      [`teste:${id}:anuncio:B`, conjuntos[1]!.id, 'PAUSED'],
    ]);
    // O teste fica `criando` (faltam os cupons, que são do Regem), com o que existe na Meta guardado.
    expect(await testeDe(id)).toMatchObject({ status: 'criando', active: false, meta_campaign_id: campanha!.id, error: null });
    expect((await bracosDe(id)).map((b) => [b.letter, b.meta_adset_id, b.meta_ad_id])).toEqual([
      ['A', conjuntos[0]!.id, anuncios[0]!.id],
      ['B', conjuntos[1]!.id, anuncios[1]!.id],
    ]);

    // Ativar só com o teste pronto: a campanha de teste e os DOIS cupons.
    expect((await api.call('POST', `/v1/creative-tests/${id}/activate`, { cookie: e.cookie })).body.code).toBe('teste-nao-esta-pronto');
    // Os cupons criados (a rotina dos testes, que vem depois): o teste fica pronto.
    await ownerQuery(`update liame.campaign_test_arm set coupon_status = 'criado' where test_id = $1`, [id]);
    await ownerQuery(`update liame.campaign_test set status = 'pronto' where id = $1`, [id]);
    // O teto por campanha de agora vale para a verba do teste inteiro: baixado depois do pedido de criar, segura o ativar.
    await limites(e, 30_000_000);
    expect((await api.call('POST', `/v1/creative-tests/${id}/activate`, { cookie: e.cookie })).body.code).toBe('acima-do-teto');
    await limites(e, 50_000_000);
    const pedido = await api.call('POST', `/v1/creative-tests/${id}/activate`, { cookie: e.cookie });
    expect(pedido.status, JSON.stringify(pedido.body)).toBe(201);
    const ativacao = pedido.body.pending_action_id as string;
    expect(await pedidoDe(ativacao)).toMatchObject({ status: 'aguardando_aprovacao', tool: 'teste_de_criativo_ativar' });
    expect((await api.call('POST', `/v1/creative-tests/${id}/activate`, { cookie: e.cookie })).body.code).toBe('ja-pedido');
    await aprovar(e, ativacao);
    const antes = meta.chamadas.length;
    await executar(e);
    expect((await pedidoDe(ativacao)).status).toBe('executada');
    const ids = [anuncios[0]!.id, anuncios[1]!.id, conjuntos[0]!.id, conjuntos[1]!.id, campanha!.id];
    expect(ids.map((i) => meta.objetos.get(i)?.status)).toEqual(['ACTIVE', 'ACTIVE', 'ACTIVE', 'ACTIVE', 'ACTIVE']);
    // Lê os cinco, valida os cinco e escreve: os anúncios primeiro e a campanha por último.
    const feitas = meta.chamadas.slice(antes).map((c) => `${c.metodo === 'GET' ? 'ler' : c.validar ? 'validar' : 'escrever'}:${ids.indexOf(c.id)}`);
    expect(feitas).toEqual([0, 1, 2, 3, 4].map((i) => `ler:${i}`).concat([0, 1, 2, 3, 4].map((i) => `validar:${i}`), [0, 1, 2, 3, 4].map((i) => `escrever:${i}`)));
    const rodando = await testeDe(id);
    expect(rodando).toMatchObject({ status: 'rodando', active: true });
    // O primeiro dia inteiro é o dia seguinte, no fuso da loja.
    const amanha = new Date(Date.now() + 24 * 3_600_000);
    expect(rodando.started_on).toBe(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(amanha));

    // Encerrar: sem o código do app, e mesmo com a função desligada no meio do teste (pausar só diminui o gasto; D-RG-95).
    // A campanha de teste pausa (os filhos herdam) e o teste fica encerrado.
    await ownerQuery(`update liame.feature_flag_rule set value = 'false'::jsonb where flag_key = 'teste_de_criativo' and scope_type = 'tenant' and scope_id = $1`, [e.tenantId]);
    api.app.get(FlagService).invalidate();
    const fim = await api.call('POST', `/v1/creative-tests/${id}/stop`, { cookie: e.cookie });
    expect(fim.status, JSON.stringify(fim.body)).toBe(201);
    const pausa = (await ownerQuery<{ id: string; status: string; mode: string }>(`select id, status, mode from liame.action_request where tool = 'teste_de_criativo_pausar' and resource_id = $1`, [`teste_de_criativo:${id}`]))[0]!;
    expect(pausa.status).toBe('aprovada');
    const antesDaPausa = meta.chamadas.length;
    await executar(e);
    expect((await pedidoDe(pausa.id)).status).toBe('executada');
    expect(meta.objetos.get(campanha!.id)?.status).toBe('PAUSED');
    // Pausar mexe só na campanha (ler, validar e escrever): ela para tudo de uma vez, e os conjuntos e os anúncios herdam.
    expect(meta.chamadas.slice(antesDaPausa).map((c) => `${c.metodo === 'GET' ? 'ler' : c.validar ? 'validar' : 'escrever'}:${c.id === campanha!.id ? 'campanha' : 'outro'}`)).toEqual([
      'ler:campanha',
      'validar:campanha',
      'escrever:campanha',
    ]);
    const encerrado = await testeDe(id);
    expect(encerrado).toMatchObject({ status: 'encerrado', active: false, stopped_by: e.userId });
    await ligarFuncao('teste_de_criativo', e.tenantId);
    expect(encerrado.stopped_at).not.toBeNull();
    // Encerrar de novo devolve como está.
    expect((await api.call('POST', `/v1/creative-tests/${id}/stop`, { cookie: e.cookie })).body.status).toBe('encerrado');
  }, 180_000);
  it('a medida: a olhada só ao fim da semana e com o caixa em dia; os pedidos pelo cupom e pelo anúncio; o vencedor termina o teste; mexido por fora, interrompe', async () => {
    const e = await cenario('Brasa Teste Mede');
    const fotos: [string, string] = [(await fotoGuardada(e, armazem, { largura: 1080, altura: 1350 })).id, (await fotoGuardada(e, armazem, { largura: 1080, altura: 1080 })).id];
    await limites(e, 50_000_000);
    const r = await pedir(e, fotos);
    const id = r.body.id as string;
    await aprovar(e, r.body.action_id as string);
    await executar(e);
    await ownerQuery(`update liame.campaign_test_arm set coupon_status = 'criado' where test_id = $1`, [id]);
    await ownerQuery(`update liame.campaign_test set status = 'pronto' where id = $1`, [id]);
    const ativacao = (await api.call('POST', `/v1/creative-tests/${id}/activate`, { cookie: e.cookie })).body.pending_action_id as string;
    await aprovar(e, ativacao);
    await executar(e);
    expect((await testeDe(id)).status).toBe('rodando');

    const rotina = new TestesDeCriativoRotina(api.app.get(DATABASE), api.app.get(ActionService), api.app.get(FlagService));
    const FUSO = 'America/Sao_Paulo';
    const diaDeHoje = new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const menos = (dias: number) => new Date(Date.parse(`${diaDeHoje}T12:00:00Z`) - dias * 86_400_000).toISOString().slice(0, 10);
    const volta = async () => (await rotina.executarLote(10, { tenantIds: [e.tenantId] })).map((x) => [x.situacao, x.motivo]);
    const comecou = (diasAtras: number) => ownerQuery(`update liame.campaign_test set started_on = $2::date where id = $1`, [id, menos(diasAtras)]);
    const ler = async () => (await api.call('GET', `/v1/creative-tests/${id}`, { cookie: e.cookie })).body as Record<string, unknown>;
    let seq = 0;
    /** Um pedido confirmado na loja do teste, ao meio-dia de `dia` (no fuso da loja), com o cupom dado. */
    const pedido = async (dia: string, cupom: string | null, o: { status?: string } = {}) => {
      const pid = randomUUID();
      seq += 1;
      await ownerQuery(
        `insert into liame.order_fact (id, tenant_id, brand_id, unit_id, connected_account_id, provider, external_id, channel, channel_group, status, currency, timezone, revenue_micros,
                                       coupon_code, confirmed_at, cancelled_at, source_version, source_updated_at)
         values ($1, $2, $3, $4, $5, 'regem', $6, 'cardapio', 'cardapio', $7, 'BRL', $8, 42000000, $9, ($10::date + time '12:00') at time zone $8,
                 case when $7 = 'cancelado' then now() else null end, 1, now())`,
        [pid, e.tenantId, e.brandId, e.unitId, e.regem, `pedido-${seq}-${pid.slice(0, 8)}`, o.status ?? 'confirmado', FUSO, cupom, dia],
      );
      return pid;
    };
    const varios = async (n: number, dia: string, cupom: string | null) => {
      for (let i = 0; i < n; i++) await pedido(dia, cupom);
    };

    // Dia 5 do teste: a primeira semana ainda não fechou, e o Liame não olha.
    await comecou(4);
    expect(await volta()).toEqual([['esperando', 'antes_da_primeira_olhada']]);
    expect((await ler()).result).toBeNull();

    // O teste começou há 8 dias: a olhada é a do dia 7, com os pedidos do dia 1 ao dia 7. Sem a leitura do caixa em dia, espera.
    await comecou(8);
    const [dia1, dia7, dia8] = [menos(8), menos(2), menos(1)];
    await varios(11, dia1, 'SEXTAFOTO');
    await varios(6, dia7, 'SEXTAOUTRA');
    await pedido(dia7, 'SEXTAFOTO', { status: 'cancelado' });
    await pedido(dia7, 'OUTROCUPOM');
    await pedido(dia8, 'SEXTAOUTRA'); // depois da olhada: só conta na próxima
    // Um pedido sem cupom que a atribuição liga ao anúncio do criativo B (o clique que chegou pelo cardápio).
    const bracoB = (await bracosDe(id))[1]!;
    const [campanhaNaLista, anuncioB, pedidoPeloLink] = [randomUUID(), randomUUID(), await pedido(dia7, null)];
    const linha = await testeDe(id);
    await ownerQuery(`insert into liame.campaign (id, tenant_id, connected_account_id, provider, external_id, name, status) values ($1, $2, $3, 'meta_ads', $4, 'Teste', 'ativa')`, [campanhaNaLista, e.tenantId, e.conta, linha.meta_campaign_id]);
    await ownerQuery(`insert into liame.ad (id, tenant_id, connected_account_id, provider, external_id, name, status) values ($1, $2, $3, 'meta_ads', $4, 'Anúncio B', 'ativa')`, [anuncioB, e.tenantId, e.conta, bracoB.meta_ad_id]);
    await ownerQuery(
      `insert into liame.attribution_result (order_id, model_id, tenant_id, brand_id, status, provider, campaign_id, ad_id, evidence, confidence, window_days, counted)
       values ($1, $2, $3, $4, 'atribuido', 'meta_ads', $5, $6, 'clique', 'alta', 7, true)`,
      [pedidoPeloLink, MODELO_PADRAO, e.tenantId, e.brandId, campanhaNaLista, anuncioB],
    );
    // O gasto e os cliques no link de cada anúncio, pela leitura da Meta (pelo id do anúncio na Meta, na conta do teste):
    // os do período entram; o de depois da olhada, não. O anúncio do A nem está na lista do Liame, e os números dele vêm.
    const bracoA = (await bracosDe(id))[0]!;
    const metrica = (anuncio: string, dia: string, nome: string, valor: string) =>
      ownerQuery(
        `insert into liame.metric_latest (connected_account_id, level, external_entity_id, metric_date, metric_name, attribution_window, tenant_id, brand_id, provider, metric_value, currency, observed_at, changed_at)
         values ($1, 'ad', $2, $3::date, $4, '', $5, $6, 'meta_ads', $7::numeric, 'BRL', now(), now())`,
        [e.conta, anuncio, dia, nome, e.tenantId, e.brandId, valor],
      );
    await metrica(bracoA.meta_ad_id!, dia1, 'spend', '20.000000');
    await metrica(bracoA.meta_ad_id!, dia7, 'spend', '19.500000');
    await metrica(bracoA.meta_ad_id!, dia7, 'link_clicks', '31');
    await metrica(bracoA.meta_ad_id!, dia8, 'spend', '20.000000');
    await metrica(bracoB.meta_ad_id!, dia7, 'spend', '20.000000');
    await metrica(bracoB.meta_ad_id!, dia7, 'link_clicks', '24');
    expect(await volta()).toEqual([['esperando', 'leitura_dos_pedidos_atrasada']]);
    await ownerQuery(
      `insert into liame.sync_state (connected_account_id, dataset, tenant_id, expected_every_minutes, last_success_at) values ($1, 'pedidos', $2, 60, now())
       on conflict (connected_account_id, dataset) do update set last_success_at = now()`,
      [e.regem, e.tenantId],
    );

    // A olhada do dia 7: 11 pedidos do A (o cancelado e o de outro cupom ficam fora) contra 7 do B (6 pelo cupom e 1 pelo anúncio).
    expect(await volta()).toEqual([['olhado', null]]);
    const depois7 = (await ler()).result as { looks: Array<Record<string, number>>; verdict: string; winner: string | null; arms: Array<Record<string, unknown>> };
    expect(depois7.looks).toHaveLength(1);
    expect(depois7.looks[0]).toMatchObject({ day: 7, orders_a: 11, orders_b: 7 });
    expect(depois7.looks[0]!.chance).toBeGreaterThan(0.4);
    expect([depois7.verdict, depois7.winner]).toEqual(['ainda_nao', null]);
    expect(depois7.arms).toEqual([
      { letter: 'A', orders: 11, revenue_micros: 11 * 42_000_000, spend_micros: 39_500_000, link_clicks: 31 },
      { letter: 'B', orders: 7, revenue_micros: 7 * 42_000_000, spend_micros: 20_000_000, link_clicks: 24 },
    ]);
    // A leitura das métricas vai pelo índice da chave (a conta de anúncios na frente): a tabela guarda as métricas de
    // todas as empresas. Com a varredura inteira desligada, o plano só usa o índice se a consulta couber nele.
    const plano = await withTenant(api.app.get(DATABASE).db, e.tenantId, async (tx) => {
      await tx.execute(sql`set local enable_seqscan = off`);
      const r = await tx.execute<Record<string, unknown>>(sql`explain (format json) ${consultaDaEntrega({ teste: id, tenantId: e.tenantId, de: dia1, ate: dia7, fuso: FUSO })}`);
      return JSON.stringify(r.rows);
    });
    expect(plano).toContain('metric_latest_pkey');
    expect(plano).toMatch(/"Index Cond":"[^"]*connected_account_id = [^"]*external_entity_id = /);
    expect(plano).not.toMatch(/"Node Type":"Seq Scan"[^}]*"Relation Name":"metric_latest"/);
    // A olhada guardada não é refeita: um pedido que chegue agora com data da primeira semana não muda o dia 7.
    await pedido(dia1, 'SEXTAOUTRA');
    expect(await volta()).toEqual([['esperando', 'olhada_feita']]);
    expect(((await ler()).result as typeof depois7).looks[0]).toMatchObject({ day: 7, orders_a: 11, orders_b: 7 });

    // Dia 15: a olhada do dia 14 soma tudo do dia 1 ao 14. O A abre distância (45 contra 9) e vence: o teste termina.
    await ownerQuery(`update liame.order_fact set confirmed_at = confirmed_at - interval '7 days' where tenant_id = $1`, [e.tenantId]);
    await comecou(15);
    await varios(34, menos(3), 'SEXTAFOTO');
    expect(await volta()).toEqual([['terminado', null]]);
    const fim = await ler();
    expect(fim).toMatchObject({ status: 'terminado', active: true, ended_on: menos(2) });
    const resultado = fim.result as typeof depois7;
    expect(resultado.looks.map((l) => [l.day, l.orders_a, l.orders_b])).toEqual([
      [7, 11, 7],
      [14, 45, 9],
    ]);
    expect([resultado.verdict, resultado.winner]).toEqual(['venceu', 'A']);
    expect(resultado.looks[1]!.chance).toBeLessThan(0.0182);
    // Terminado, a rotina não olha mais; a campanha segue como está (o Liame avisa e não mexe sozinho), e o teste aparece na lista da marca.
    expect(await volta()).toEqual([]);
    const lista = await api.call('GET', `/v1/creative-tests?brand_id=${e.brandId}`, { cookie: e.cookie });
    expect(lista.status, JSON.stringify(lista.body)).toBe(200);
    expect((lista.body.items as Array<{ id: string; status: string }>).map((t) => [t.id, t.status])).toEqual([[id, 'terminado']]);

    // A Atenção avisa (D-RG-80): o criativo A venceu, e a campanha de teste continua no ar com os dois. O aviso leva ao
    // pedido do teste em Aprovações; o Liame não mexe sozinho.
    const avisos = async () => {
      const lido = await api.call('GET', `/v1/results/attention?brand_id=${e.brandId}`, { cookie: e.cookie });
      expect(lido.status, JSON.stringify(lido.body)).toBe(200);
      return ClosedLoopAttentionResponse.parse(lido.body).items.filter((i) => i.kind.startsWith('teste_'));
    };
    expect(await avisos()).toEqual([
      {
        kind: 'teste_com_vencedor',
        severity: 'atencao',
        title: `O criativo A venceu o teste "${fim.name as string}"`,
        detail: expect.stringContaining('Em 14 dias, o criativo A trouxe 45 pedidos no caixa e o criativo B, 9 pedidos, com a mesma verba.'),
        action: 'Veja o teste em Aprovações: de lá você pede para pausar o criativo B, ou encerra o teste.',
        connected_account_id: e.conta,
        campaign_id: campanhaNaLista,
        provider: 'meta_ads',
        brand_id: e.brandId,
        test: { id, action_id: r.body.action_id },
      },
    ]);
    // O conjunto do criativo que perdeu aparece pausado na leitura da Meta: não há mais o que decidir, e o aviso sai.
    const conjuntoDoB = (status: string) =>
      ownerQuery(
        `insert into liame.ad_group (id, tenant_id, connected_account_id, provider, external_id, name, status, daily_budget_micros, last_seen_at)
         values ($1, $2, $3, 'meta_ads', $4, 'Conjunto B', $5, 20000000, now())
         on conflict (connected_account_id, external_id) do update set status = excluded.status`,
        [randomUUID(), e.tenantId, e.conta, bracoB.meta_adset_id, status],
      );
    await conjuntoDoB('pausada');
    expect(await avisos()).toEqual([]);
    await conjuntoDoB('ativa');
    expect((await avisos()).map((i) => i.kind)).toEqual(['teste_com_vencedor']);
    // "Pedir: pausar o criativo que perdeu" (D-RG-80): o pedido de sempre (`conjunto_pausar`) para o conjunto do B, na
    // conta de anúncios do teste; a resposta do teste traz o pedido. O pedido igual em aberto é recusado pelo trilho.
    const pausa = await api.call('POST', `/v1/creative-tests/${id}/pause-loser`, { cookie: e.cookie });
    expect(pausa.status, JSON.stringify(pausa.body)).toBe(201);
    const pedidosDaPausa = await ownerQuery<{ id: string; status: string; account_id: string }>(
      `select id, status, account_id from liame.action_request where tenant_id = $1 and tool = 'conjunto_pausar' and resource_id = $2`,
      [e.tenantId, `conjunto:${bracoB.meta_adset_id}`],
    );
    expect(pedidosDaPausa).toHaveLength(1);
    expect(pedidosDaPausa[0]!.account_id).toBe(e.conta);
    expect(pausa.body.loser_pause).toEqual({ action_id: pedidosDaPausa[0]!.id, status: pedidosDaPausa[0]!.status });
    expect(((await ler()) as { loser_pause: unknown }).loser_pause).toEqual(pausa.body.loser_pause);
    const deNovo = await api.call('POST', `/v1/creative-tests/${id}/pause-loser`, { cookie: e.cookie });
    expect(deNovo.status, JSON.stringify(deNovo.body)).toBe(409);
    // Vinte dias depois do fim, o aviso continua: o prazo de 14 dias não cala o aviso de uma campanha que segue gastando.
    await ownerQuery(`update liame.campaign_test set started_on = started_on - 20, ended_on = ended_on - 20 where id = $1`, [id]);
    expect((await avisos()).map((i) => i.kind)).toEqual(['teste_com_vencedor']);
    // Quem tira o aviso é a pessoa: depois do fim, "Encerrar o teste" não mexe na Meta (D-RG-95, "sem mudar nada"): o
    // teste fica encerrado, a campanha de teste segue no ar como está, o resultado fica guardado, e o aviso sai.
    const pausasAntes = (await ownerQuery(`select 1 from liame.action_request where tenant_id = $1 and tool = 'teste_de_criativo_pausar'`, [e.tenantId])).length;
    const encerrar = await api.call('POST', `/v1/creative-tests/${id}/stop`, { cookie: e.cookie });
    expect(encerrar.status, JSON.stringify(encerrar.body)).toBe(201);
    expect(encerrar.body).toMatchObject({ status: 'encerrado', active: true, ended_on: menos(22), result: { verdict: 'venceu', winner: 'A' } });
    expect((await ownerQuery(`select 1 from liame.action_request where tenant_id = $1 and tool = 'teste_de_criativo_pausar'`, [e.tenantId])).length).toBe(pausasAntes);
    expect(await avisos()).toEqual([]);
    // Encerrado, o teste não pede mais a pausa do criativo que perdeu: a campanha é como as outras, e se pede em Resultados.
    const encerrado = await api.call('POST', `/v1/creative-tests/${id}/pause-loser`, { cookie: e.cookie });
    expect([encerrado.status, encerrado.body.code]).toEqual([409, 'teste-encerrado']);
  }, 180_000);

  it('o teste mexido por fora: um conjunto pausado na Meta, lido depois do começo, interrompe o teste com o motivo', async () => {
    const e = await cenario('Brasa Teste Mexido');
    const fotos: [string, string] = [(await fotoGuardada(e, armazem, { largura: 1080, altura: 1350 })).id, (await fotoGuardada(e, armazem, { largura: 1080, altura: 1080 })).id];
    await limites(e, 50_000_000);
    const r = await pedir(e, fotos);
    const id = r.body.id as string;
    await aprovar(e, r.body.action_id as string);
    await executar(e);
    await ownerQuery(`update liame.campaign_test_arm set coupon_status = 'criado' where test_id = $1`, [id]);
    await ownerQuery(`update liame.campaign_test set status = 'pronto' where id = $1`, [id]);
    await aprovar(e, (await api.call('POST', `/v1/creative-tests/${id}/activate`, { cookie: e.cookie })).body.pending_action_id as string);
    await executar(e);
    await ownerQuery(`update liame.campaign_test set started_on = current_date - 3 where id = $1`, [id]);
    const rotina = new TestesDeCriativoRotina(api.app.get(DATABASE), api.app.get(ActionService), api.app.get(FlagService));
    const volta = async () => (await rotina.executarLote(10, { tenantIds: [e.tenantId] })).map((x) => x.situacao);
    const [a, b] = await bracosDe(id);
    const conjunto = (externo: string, status: string, verba: number, visto: string) =>
      ownerQuery(
        `insert into liame.ad_group (id, tenant_id, connected_account_id, provider, external_id, name, status, daily_budget_micros, last_seen_at)
         values ($1, $2, $3, 'meta_ads', $4, 'Conjunto', $5, $6, now() - $7::interval)
         on conflict (connected_account_id, external_id) do update set status = excluded.status, daily_budget_micros = excluded.daily_budget_micros, last_seen_at = excluded.last_seen_at`,
        [randomUUID(), e.tenantId, e.conta, externo, status, verba, visto],
      );
    // A leitura de ANTES de o teste começar ainda mostra o conjunto pausado, como ele nasceu: não é "mexido por fora".
    await conjunto(a!.meta_adset_id!, 'pausada', 20_000_000, '10 days');
    await conjunto(b!.meta_adset_id!, 'ativa', 20_000_000, '1 hour');
    expect(await volta()).toEqual(['esperando']);
    // A verba de um lado mudada fora do Liame, lida depois do começo: a comparação não vale mais.
    await conjunto(b!.meta_adset_id!, 'ativa', 35_000_000, '1 hour');
    expect(await volta()).toEqual(['interrompido']);
    const t = (await api.call('GET', `/v1/creative-tests/${id}`, { cookie: e.cookie })).body as { status: string; reason: string };
    expect(t.status).toBe('interrompido');
    expect(t.reason).toContain('A verba do conjunto do criativo B foi mudada fora do Liame.');
    expect(await volta()).toEqual([]);
    // Sem vencedor, não há criativo que perdeu: o pedido de pausar é recusado.
    const semVencedor = await api.call('POST', `/v1/creative-tests/${id}/pause-loser`, { cookie: e.cookie });
    expect([semVencedor.status, semVencedor.body.code]).toEqual([409, 'teste-sem-vencedor']);
    // A Atenção avisa que o teste foi interrompido, com o motivo. A campanha de teste segue no ar: o Liame não mexe sozinho.
    const lido = await api.call('GET', `/v1/results/attention?brand_id=${e.brandId}`, { cookie: e.cookie });
    expect(lido.status, JSON.stringify(lido.body)).toBe(200);
    const avisos = ClosedLoopAttentionResponse.parse(lido.body).items.filter((i) => i.kind.startsWith('teste_'));
    expect(avisos).toMatchObject([{ kind: 'teste_interrompido', severity: 'atencao', connected_account_id: e.conta, campaign_id: null, test: { id, action_id: r.body.action_id } }]);
    expect(avisos[0]!.detail).toBe(`${t.reason} A campanha de teste continua no ar na Meta, e o Liame não mexe nela sozinho.`);
    // Vinte dias depois de interrompido, com a campanha de teste ainda no ar, o aviso continua: ela segue gastando.
    await ownerQuery(`update liame.campaign_test set updated_at = now() - interval '20 days' where id = $1`, [id]);
    const depois = await api.call('GET', `/v1/results/attention?brand_id=${e.brandId}`, { cookie: e.cookie });
    expect(ClosedLoopAttentionResponse.parse(depois.body).items.filter((i) => i.kind.startsWith('teste_')).map((i) => i.kind)).toEqual(['teste_interrompido']);
  }, 180_000);
});
