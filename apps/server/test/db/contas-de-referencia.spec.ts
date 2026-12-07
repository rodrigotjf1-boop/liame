import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { ContentPlanDetailResponse, ContentPlansResponse } from '@liame/contracts';
import { createDatabase, type Database, runMigrations, withTenant } from '@liame/database';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { APP_CONFIG, type AppConfig } from '../../src/config.js';
import { camposDaDescoberta, ERRO_DA_PROPRIA, ERRO_DO_FORMATO, ERRO_SEM_NOME, erroDoMaximo } from '../../src/conteudo/padrao-do-nicho.js';
import { DATABASE } from '../../src/database/database.module.js';
import { FlagService } from '../../src/flags/flag.service.js';
import { Mailer } from '../../src/mail/mailer.js';
import { diasAntes } from '../../src/regiao/demanda.js';
import { diaEmBrasilia } from '../../src/regiao/semana.js';
import { VaultService } from '../../src/vault/vault.service.js';
import { ContasDeReferenciaService } from '../../src/worker/contas-de-referencia.service.js';
import { LifecyclePurgeService } from '../../src/worker/lifecycle-purge.service.js';
import { ownerQuery, resetIpRateLimits, startApi, type TestApi } from '../helpers/api.js';
import { InstagramDeMentira, type PostDeReferencia, postDeReferencia, SEGREDO_DO_APP, TOKEN_DO_INSTAGRAM } from '../helpers/instagram-de-mentira.js';
import { ligarFlagDaEmpresa } from '../helpers/meta-de-mentira.js';
import { type EmpresaComCanais, empresaComCanais } from '../helpers/posts-semeados.js';
import { APP_URL, hasDb, OWNER_URL } from './env.js';

// A análise do nicho, parte 1 (PC16; `plano-conteudo.md` §18.3 e D-PC-68; migration 0194), contra o Postgres e um
// Instagram local (o Business Discovery pela referência lida em 06/12/2026; nenhuma chamada à Meta, à IA ou ao DMS Graph).
// O que se prova:
//   - o pedido: sem a função `criacao_ia`, as contas voltam 409 no campo e nada é salvo; com ela, cada recusa no campo
//     dela (o vazio, o fora do formato, a conta da própria marca, mais de 5; 422 e nada salvo); as repetidas somem; o plano
//     e a lista mostram as contas, e o detalhe, a situação de cada uma;
//   - a leitura no worker: a chamada só com os campos do padrão (nunca `media_url`, `thumbnail_url`, `children` nem
//     `permalink`), o token no cabeçalho; o padrão por conta e junto (formatos, semana, horas no fuso da marca com o banco
//     noutro fuso, medianas, curtidas só quando vêm, hashtags); a legenda não fica no banco;
//   - cada situação: não encontrada, sem permissão, sem a conta conectada, o limite (espera e lê depois), a falha passageira
//     (e a quinta), o código que a referência não traz (erro com o código); a função desligada depois; o plano cancelado;
//   - a RLS de outra empresa, a guarda de 90 dias e as regras do banco (V119).
// "O plano segue sem esperar a leitura" está no teste do Estrategista (`plano-de-conteudo-estrategista.spec.ts`).

const HOJE = diaEmBrasilia(new Date());
const depois = (n: number) => diasAntes(HOJE, -n);
const HORA_MS = 3_600_000;
const DIA_MS = 86_400_000;
const MARCA_DA_LEGENDA = 'LEGENDA-QUE-NAO-FICA-7Q';

type Linha = {
  id: string;
  position: number;
  username: string;
  status: string;
  last_error: string | null;
  meta_code: string | null;
  attempts: number;
  next_attempt_at: Date | null;
  followers_count: string | null;
  media_count: string | null;
  pattern: Record<string, unknown> | null;
  read_at: Date | null;
};

describe.skipIf(!hasDb)('as contas de referência do plano (PC16, parte 1)', () => {
  let api: TestApi;
  let servico: ContasDeReferenciaService;
  /** O banco do worker noutro fuso (UTC+14): as horas do padrão saem do fuso da marca, não do banco (V46). */
  let noutroFuso: Database;
  let e: EmpresaComCanais;
  let outra: EmpresaComCanais;
  const ig = new InstagramDeMentira();

  beforeAll(async () => {
    await runMigrations({ connectionString: OWNER_URL, dir: resolve(process.cwd(), '../../packages/database/migrations') });
    api = await startApi();
    await resetIpRateLimits();
    await ig.ligar();
    const config: AppConfig = api.app.get(APP_CONFIG);
    const url = new URL(APP_URL);
    url.searchParams.set('options', '-c timezone=Pacific/Kiritimati');
    noutroFuso = createDatabase({ connectionString: url.toString(), max: 4, applicationName: 'liame-test-fuso' });
    servico = new ContasDeReferenciaService(
      noutroFuso,
      { ...config, plataformas: { ...config.plataformas, metaGraphUrl: ig.base, metaAppSecret: SEGREDO_DO_APP } },
      api.app.get(VaultService),
      api.app.get(FlagService),
    );
    e = await empresaComCanais(api, 'Casa Brasa Referencias', { token: TOKEN_DO_INSTAGRAM });
    outra = await empresaComCanais(api, 'Outra Referencias', { token: TOKEN_DO_INSTAGRAM });
    for (const x of [e, outra]) await ligarFlagDaEmpresa(api, 'plano_conteudo', x.tenantId, true);
    // A loja da marca em Tóquio (UTC+9): o fuso das horas do padrão.
    await ownerQuery(`insert into liame.unit (id, tenant_id, brand_id, name, timezone) values (gen_random_uuid(), $1, $2, 'Loja Shibuya', 'Asia/Tokyo')`, [e.tenantId, e.brandId]);
  }, 120_000);
  beforeEach(async () => {
    await resetIpRateLimits();
    ig.normalizar();
    await ligarFlagDaEmpresa(api, 'criacao_ia', e.tenantId, true);
  });
  afterAll(async () => {
    for (const x of [e, outra]) {
      if (!x) continue;
      await ligarFlagDaEmpresa(api, 'criacao_ia', x.tenantId, false);
      await ligarFlagDaEmpresa(api, 'plano_conteudo', x.tenantId, false);
    }
    await noutroFuso?.close();
    await ig.desligar();
    await api?.close();
  });

  /** Pede o plano (cancelando o que estiver em andamento na marca, um por vez, D-PC-20). */
  const pedir = async (x: EmpresaComCanais, contas: unknown, cancelarAntes = true) => {
    if (cancelarAntes) await ownerQuery(`update liame.content_plan set status = 'cancelado' where brand_id = $1 and status in ('montando', 'proposto')`, [x.brandId]);
    return api.call('POST', '/v1/content/plans', {
      cookie: x.cookie,
      body: { brand_id: x.brandId, from: depois(1), to: depois(7), objective: 'engajamento', channels: ['instagram'], mix: { reels: 1, carrossel: 0, foto: 1, story: 0 }, reference_accounts: contas },
    });
  };
  const planosDa = async (x: EmpresaComCanais) => (await ownerQuery<{ n: string }>(`select count(*)::text as n from liame.content_plan where brand_id = $1`, [x.brandId]))[0]!.n;
  const linhas = (planoId: string) =>
    ownerQuery<Linha>(
      `select id, position, username, status, last_error, meta_code, attempts, next_attempt_at, followers_count::text, media_count::text, pattern, read_at
         from liame.content_plan_reference where plan_id = $1 order by position`,
      [planoId],
    );
  const detalhe = async (x: EmpresaComCanais, id: string): Promise<ContentPlanDetailResponse> => {
    const r = await api.call('GET', `/v1/content/plans/${id}`, { cookie: x.cookie });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return ContentPlanDetailResponse.parse(r.body);
  };
  /** A vez do worker, só desta empresa, no relógio dado (depois do pedido: a conta já é devida). */
  const ler = (x: EmpresaComCanais, agora = new Date(Date.now() + 1_000)) => servico.executarLote(10, { tenantIds: [x.tenantId] }, agora);
  const chamadasDaDescoberta = () => ig.chamadas.filter((c) => (c.params.fields ?? '').startsWith('business_discovery.'));
  /** Um post de referência num instante fixo (`dias` antes de `agora`, na hora UTC dada). */
  const post = (agora: Date, dias: number, horaUtc: number, o: Omit<PostDeReferencia, 'id' | 'timestamp' | 'media_url' | 'thumbnail_url' | 'permalink'>): PostDeReferencia => {
    const d = new Date(agora.getTime() - dias * DIA_MS);
    d.setUTCHours(horaUtc, 0, 0, 0);
    const p = postDeReferencia({ ...o, horas: 0 });
    return { ...p, timestamp: `${d.toISOString().slice(0, 19)}+0000` };
  };

  it('sem a função criacao_ia: as contas voltam 409 no campo e nada é salvo; sem contas (ou a lista vazia), o pedido segue', async () => {
    await ligarFlagDaEmpresa(api, 'criacao_ia', e.tenantId, false);
    const antes = await planosDa(e);
    const r = await pedir(e, ['burguer.rei']);
    expect(r.status, JSON.stringify(r.body)).toBe(409);
    expect(r.body).toMatchObject({ errors: [{ path: 'reference_accounts' }] });
    expect(JSON.stringify(r.body)).toContain('funcao-desligada');
    expect(await planosDa(e)).toBe(antes);
    // A lista vazia não é pedido de contas: o plano sai, sem nenhuma.
    const vazio = await pedir(e, []);
    expect(vazio.status, JSON.stringify(vazio.body)).toBe(201);
    expect(vazio.body).not.toHaveProperty('reference_accounts');
    expect(await linhas(vazio.body.id)).toEqual([]);
    // A lista dos planos diz a função (a gaveta da Agenda decide por ela).
    const lista = ContentPlansResponse.parse((await api.call('GET', `/v1/content/plans?brand_id=${e.brandId}`, { cookie: e.cookie })).body);
    expect(lista.creation_ai).toBe(false);
  });

  it('a conferência: o vazio, o fora do formato e a própria conta campo a campo; mais de 5; as repetidas somem; o plano, a lista e o detalhe', async () => {
    const antes = await planosDa(e);
    const recusado = await pedir(e, ['  ', 'concorrente-1', '@Casa Brasa', 'burguer.rei']);
    expect(recusado.status, JSON.stringify(recusado.body)).toBe(422);
    expect(recusado.body.errors).toEqual([
      { path: 'reference_accounts.0', message: ERRO_SEM_NOME },
      { path: 'reference_accounts.1', message: ERRO_DO_FORMATO },
      { path: 'reference_accounts.2', message: ERRO_DA_PROPRIA },
    ]);
    expect(JSON.stringify(recusado.body)).toContain('contas-de-referencia');
    const seis = await pedir(e, ['a1', 'a2', 'a3', 'a4', 'a5', 'a6']);
    expect(seis.status).toBe(422);
    expect(seis.body.errors).toEqual([{ path: 'reference_accounts', message: erroDoMaximo(6) }]);
    // Nada salvo nas recusas.
    expect(await planosDa(e)).toBe(antes);

    const r = await pedir(e, ['@Burguer.Rei', 'burguer.rei', ' @smash_da_vila ', 'BURGUER.REI']);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.reference_accounts).toEqual(['burguer.rei', 'smash_da_vila']);
    const guardadas = await linhas(r.body.id);
    expect(guardadas.map((l) => [l.position, l.username, l.status, l.attempts, l.pattern, l.read_at])).toEqual([
      [1, 'burguer.rei', 'na_fila', 0, null, null],
      [2, 'smash_da_vila', 'na_fila', 0, null, null],
    ]);
    const d = await detalhe(e, r.body.id);
    expect(d.plan.reference_accounts).toEqual(['burguer.rei', 'smash_da_vila']);
    expect(d.niche).toEqual({
      accounts: [
        { username: 'burguer.rei', status: 'na_fila', meta_code: null, followers_count: null, media_count: null, read_at: null, pattern: null },
        { username: 'smash_da_vila', status: 'na_fila', meta_code: null, followers_count: null, media_count: null, read_at: null, pattern: null },
      ],
      pattern: null,
      source: 'business_discovery',
      read_at: null,
      used_by_strategist: false,
    });
    // A lista: a função ligada e as contas do último pedido (o próximo começa delas).
    const lista = ContentPlansResponse.parse((await api.call('GET', `/v1/content/plans?brand_id=${e.brandId}`, { cookie: e.cookie })).body);
    expect(lista.creation_ai).toBe(true);
    expect(lista.plans[0]!.reference_accounts).toEqual(['burguer.rei', 'smash_da_vila']);
    // O corpo inválido pelo contrato (não é lista de texto) continua 400.
    expect((await pedir(e, 'burguer.rei')).status).toBe(400);
  });

  it('a leitura: só os campos do padrão, o token no cabeçalho; o padrão por conta e junto, no fuso da marca; a legenda não fica', async () => {
    expect((await noutroFuso.pool.query<{ fuso: string }>(`select current_setting('TimeZone') as fuso`)).rows[0]!.fuso).toBe('Pacific/Kiritimati');
    const agora = new Date(Date.now() + 1_000);
    // A conta A: 4 Reels às 21h UTC (6h em Tóquio), 3 carrosséis às 3h UTC (12h), 3 fotos às 11h UTC (20h) e uma foto velha.
    const legenda = (tags: string) => `${MARCA_DA_LEGENDA} Sai quentinho ${tags}`;
    ig.contaDeReferencia('burguer.rei', {
      seguidores: 12000,
      publicacoes: 340,
      posts: [
        post(agora, 1, 21, { media_type: 'VIDEO', media_product_type: 'REELS', comments_count: 10, view_count: 1000, like_count: 100, caption: legenda('#Smash #artesanal') }),
        post(agora, 5, 21, { media_type: 'VIDEO', media_product_type: 'REELS', comments_count: 20, view_count: 2000, like_count: null, caption: legenda('#smash #Artesanal') }),
        post(agora, 9, 21, { media_type: 'VIDEO', media_product_type: 'REELS', comments_count: 30, view_count: 3000, like_count: 300, caption: legenda('#smash #artesanal') }),
        post(agora, 13, 21, { media_type: 'VIDEO', media_product_type: 'REELS', comments_count: 40, view_count: 4000, like_count: null, caption: legenda('#smash #artesanal') }),
        post(agora, 2, 3, { media_type: 'CAROUSEL_ALBUM', media_product_type: 'FEED', comments_count: 5, like_count: 50, caption: legenda('#smash') }),
        post(agora, 20, 3, { media_type: 'CAROUSEL_ALBUM', media_product_type: 'FEED', comments_count: 7, like_count: 60, caption: legenda('#smash') }),
        post(agora, 40, 3, { media_type: 'CAROUSEL_ALBUM', media_product_type: 'FEED', comments_count: 9, like_count: 70, caption: legenda('#smash') }),
        post(agora, 3, 11, { media_type: 'IMAGE', media_product_type: 'FEED', comments_count: 1, like_count: null, caption: legenda('#delivery') }),
        post(agora, 30, 11, { media_type: 'IMAGE', media_product_type: 'FEED', comments_count: 3, like_count: null, caption: legenda('#delivery') }),
        post(agora, 80, 11, { media_type: 'IMAGE', media_product_type: 'FEED', comments_count: 5, like_count: null, caption: legenda('#delivery') }),
        post(agora, 100, 11, { media_type: 'IMAGE', media_product_type: 'FEED', comments_count: 999, caption: legenda('#velha') }),
      ],
    });
    // A conta B: 50 Reels, um a cada 8 horas (a página cheia cobre 17 dias), sem curtidas (escondidas).
    ig.contaDeReferencia('smash_da_vila', {
      seguidores: 800,
      publicacoes: 1200,
      posts: Array.from({ length: 60 }, (_, k) => ({
        ...postDeReferencia({ media_type: 'VIDEO', media_product_type: 'REELS', comments_count: 2, view_count: 500, like_count: null, caption: legenda('#Smash #vila'), horas: 0 }),
        timestamp: `${new Date(agora.getTime() - (k + 1) * 8 * HORA_MS).toISOString().slice(0, 19)}+0000`,
      })),
    });
    const r = await pedir(e, ['burguer.rei', 'smash_da_vila']);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const plano = r.body.id as string;

    const feitas = await ler(e, agora);
    expect(feitas.map((x) => x.status).sort()).toEqual(['lida', 'lida']);

    // A chamada: uma por conta, pela conta do Instagram da marca, só os campos do padrão.
    const chamadas = chamadasDaDescoberta();
    expect(chamadas.map((c) => [c.metodo, c.caminho.split('/').pop(), c.params.fields]).sort()).toEqual(
      [
        ['GET', e.instagram!.externo, camposDaDescoberta('burguer.rei')],
        ['GET', e.instagram!.externo, camposDaDescoberta('smash_da_vila')],
      ].sort(),
    );
    for (const c of chamadas) {
      const endereco = `${c.caminho}?${new URLSearchParams(c.params).toString()}`;
      for (const proibido of ['media_url', 'thumbnail_url', 'children', 'permalink']) expect(endereco).not.toContain(proibido);
      expect(c.cabecalhos?.authorization).toBe(`Bearer ${TOKEN_DO_INSTAGRAM}`);
    }
    expect(ig.defeitos).toEqual([]);

    const guardadas = await linhas(plano);
    expect(guardadas.map((l) => [l.username, l.status, l.attempts, l.followers_count, l.media_count, l.last_error, l.meta_code, l.next_attempt_at])).toEqual([
      ['burguer.rei', 'lida', 1, '12000', '340', null, null, null],
      ['smash_da_vila', 'lida', 1, '800', '1200', null, null, null],
    ]);
    expect(guardadas.map((l) => new Date(l.read_at!).toISOString())).toEqual([agora.toISOString(), agora.toISOString()]);
    // A legenda não fica no banco: nem na linha da conta, nem em "Do seu Instagram".
    const tudo = await ownerQuery<{ t: string }>(`select row_to_json(r)::text as t from liame.content_plan_reference r where plan_id = $1`, [plano]);
    for (const l of tudo) expect(l.t).not.toContain(MARCA_DA_LEGENDA);
    expect(await ownerQuery(`select 1 from liame.instagram_media where caption like $1`, [`%${MARCA_DA_LEGENDA}%`])).toEqual([]);

    const d = await detalhe(e, plano);
    const [a, b] = d.niche!.accounts;
    expect(a).toMatchObject({ username: 'burguer.rei', status: 'lida', followers_count: 12000, media_count: 340, read_at: agora.toISOString() });
    expect(a!.pattern).toEqual({
      posts: 10,
      window_days: 90,
      per_week: 0.8,
      formats: [
        { format: 'reels', posts: 4, share: 0.4, comments: { median: 25, posts: 4 }, views: { median: 2500, posts: 4 }, likes: { median: 200, posts: 2 } },
        { format: 'carrossel', posts: 3, share: 0.3, comments: { median: 7, posts: 3 }, views: { median: null, posts: 0 }, likes: { median: 60, posts: 3 } },
        { format: 'foto', posts: 3, share: 0.3, comments: { median: 3, posts: 3 }, views: { median: null, posts: 0 }, likes: { median: null, posts: 0 } },
      ],
      hours: [
        { from: 6, to: 8, posts: 4, share: 0.4 },
        { from: 12, to: 14, posts: 3, share: 0.3 },
        { from: 20, to: 22, posts: 3, share: 0.3 },
      ],
      hashtags: [
        { tag: 'smash', posts: 7 },
        { tag: 'artesanal', posts: 4 },
        { tag: 'delivery', posts: 3 },
      ],
      timezone: 'Asia/Tokyo',
    });
    expect(b!.pattern).toMatchObject({ posts: 50, window_days: 17, per_week: 20.6, formats: [{ format: 'reels', posts: 50, likes: { median: null, posts: 0 } }] });
    expect(d.niche).toMatchObject({ source: 'business_discovery', read_at: agora.toISOString(), used_by_strategist: false });
    expect(d.niche!.pattern).toMatchObject({ posts: 60, window_days: 90, per_week: 10.7 });
    expect(d.niche!.pattern!.formats[0]).toEqual({ format: 'reels', posts: 54, share: 0.9, comments: { median: 2, posts: 54 }, views: { median: 500, posts: 54 }, likes: { median: 200, posts: 2 } });
    expect(d.niche!.pattern!.hashtags.slice(0, 2)).toEqual([
      { tag: 'smash', posts: 57 },
      { tag: 'vila', posts: 50 },
    ]);

    // De novo: nada devido (a conta lida sai da fila).
    ig.normalizar();
    expect(await ler(e, new Date(agora.getTime() + DIA_MS))).toEqual([]);
    expect(chamadasDaDescoberta()).toEqual([]);
  });

  it('cada situação: não encontrada, o código que a referência não traz (erro), sem permissão, sem a conta conectada', async () => {
    ig.contaDeReferencia('idade.restrita', { idadeRestrita: true });
    const r = await pedir(e, ['idade.restrita', 'nao.existe']);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    await ler(e);
    expect((await linhas(r.body.id)).map((l) => [l.username, l.status, l.last_error, l.meta_code, l.next_attempt_at, l.pattern])).toEqual([
      ['idade.restrita', 'nao_encontrada', 'sem_retorno', null, null, null],
      ['nao.existe', 'erro', 'recusada', '110/2207013', null, null],
    ]);
    const d = await detalhe(e, r.body.id);
    expect(d.niche!.accounts.map((c) => [c.status, c.meta_code])).toEqual([
      ['nao_encontrada', null],
      ['erro', '110/2207013'],
    ]);
    expect(d.niche!.pattern).toBeNull();

    // Sem a permissão de ler outras contas (#10): sem_permissao, com o código; não volta à fila.
    ig.semPermissaoDeDescoberta = true;
    ig.contaDeReferencia('burguer.rei', { posts: [] });
    const semPermissao = await pedir(e, ['burguer.rei']);
    await ler(e);
    expect((await linhas(semPermissao.body.id)).map((l) => [l.status, l.last_error, l.meta_code, l.next_attempt_at])).toEqual([['sem_permissao', 'sem_permissao', '10', null]]);

    // Sem a conta do Instagram conectada (o segredo fora): sem_permissao, sem chamar a Meta.
    ig.normalizar();
    const [conta] = await ownerQuery<{ credential_secret_id: string }>(`select credential_secret_id from liame.connected_account where id = $1`, [e.instagram!.id]);
    await ownerQuery(`update liame.connected_account set credential_secret_id = null where id = $1`, [e.instagram!.id]);
    try {
      const semConta = await pedir(e, ['burguer.rei']);
      await ler(e);
      expect((await linhas(semConta.body.id)).map((l) => [l.status, l.last_error])).toEqual([['sem_permissao', 'sem_conta']]);
      expect(chamadasDaDescoberta()).toEqual([]);
    } finally {
      await ownerQuery(`update liame.connected_account set credential_secret_id = $2 where id = $1`, [e.instagram!.id, conta!.credential_secret_id]);
    }
  });

  it('o limite espera o que a Meta pede (no mínimo 1 hora) e lê depois; a falha passageira volta em 15 minutos e, na quinta, vira erro', async () => {
    ig.contaDeReferencia('burguer.rei', { posts: [] });
    const r = await pedir(e, ['burguer.rei']);
    const agora = new Date(Date.now() + 1_000);
    ig.falhas.set('business_discovery', [{ status: 400, corpo: { error: { message: '(#4) Application request limit reached', type: 'OAuthException', code: 4 } } }]);
    expect((await ler(e, agora)).map((x) => [x.status, x.codigo])).toEqual([['limite', '4']]);
    const [limite] = await linhas(r.body.id);
    expect([limite!.status, limite!.last_error, limite!.meta_code, limite!.attempts]).toEqual(['limite', 'limite', '4', 1]);
    expect(new Date(limite!.next_attempt_at!).getTime()).toBe(agora.getTime() + HORA_MS);
    // Antes da hora, nada; depois, lê (a conta sem posts: zero posts no padrão).
    expect(await ler(e, new Date(agora.getTime() + 30 * 60_000))).toEqual([]);
    expect((await ler(e, new Date(agora.getTime() + HORA_MS + 60_000))).map((x) => x.status)).toEqual(['lida']);
    expect((await detalhe(e, r.body.id)).niche!.accounts[0]!.pattern).toMatchObject({ posts: 0, formats: [], hashtags: [] });

    // A falha passageira (500): na fila de novo em 15 minutos, sem código.
    const passageira = await pedir(e, ['burguer.rei']);
    ig.falhas.set('business_discovery', [{ status: 500, corpo: { error: { message: 'An unexpected error has occurred', type: 'OAuthException', code: 2 } } }]);
    const vez = new Date(Date.now() + 1_000);
    expect((await ler(e, vez)).map((x) => x.status)).toEqual(['na_fila']);
    const [de] = await linhas(passageira.body.id);
    expect([de!.status, de!.last_error, de!.attempts]).toEqual(['na_fila', 'transitorio', 1]);
    expect(new Date(de!.next_attempt_at!).getTime()).toBe(vez.getTime() + 15 * 60_000);
    // A quinta seguida: erro (não insiste para sempre).
    await ownerQuery(`update liame.content_plan_reference set attempts = 4 where id = $1`, [de!.id]);
    ig.falhas.set('business_discovery', [{ status: 500, corpo: { error: { message: 'An unexpected error has occurred', type: 'OAuthException', code: 2 } } }]);
    expect((await ler(e, new Date(vez.getTime() + 16 * 60_000))).map((x) => x.status)).toEqual(['erro']);
    expect((await linhas(passageira.body.id)).map((l) => [l.status, l.last_error, l.next_attempt_at])).toEqual([['erro', 'transitorio', null]]);
  });

  it('a função desligada depois do pedido: espera 6 horas sem chamar a Meta; o plano cancelado não é lido', async () => {
    ig.contaDeReferencia('burguer.rei', { posts: [] });
    const r = await pedir(e, ['burguer.rei']);
    await ligarFlagDaEmpresa(api, 'criacao_ia', e.tenantId, false);
    const agora = new Date(Date.now() + 1_000);
    expect((await ler(e, agora)).map((x) => x.status)).toEqual(['desligada']);
    const [l] = await linhas(r.body.id);
    expect([l!.status, l!.last_error, l!.attempts]).toEqual(['na_fila', 'funcao_desligada', 0]);
    expect(new Date(l!.next_attempt_at!).getTime()).toBe(agora.getTime() + 6 * HORA_MS);
    expect(chamadasDaDescoberta()).toEqual([]);

    // O plano cancelado: a conta fica como estava, e nenhuma vez a pega.
    await ligarFlagDaEmpresa(api, 'criacao_ia', e.tenantId, true);
    const cancelado = await pedir(e, ['burguer.rei']);
    expect((await api.call('POST', `/v1/content/plans/${cancelado.body.id}/cancel`, { cookie: e.cookie })).status).toBe(200);
    expect(await ler(e, new Date(Date.now() + 7 * HORA_MS))).toEqual([]);
    expect((await linhas(cancelado.body.id)).map((x) => x.status)).toEqual(['na_fila']);
    expect(chamadasDaDescoberta()).toEqual([]);
  });

  it('duas vezes na mesma conta (a reserva venceu com a primeira ainda lendo): só uma grava, a outra não passa por cima', async () => {
    ig.contaDeReferencia('burguer.rei', { seguidores: 10, posts: [] });
    const r = await pedir(e, ['burguer.rei']);
    const [l] = await linhas(r.body.id);
    const deps = servico['dependencias'](noutroFuso.db);
    const agora = new Date(Date.now() + 1_000);
    // O cruzamento forçado: a primeira leitura já passou da reserva e espera a Meta; no meio dela, a segunda lê e grava
    // inteira. Quando a primeira volta, a conta não espera mais a leitura: ela não grava por cima (nem conta outra vez).
    let segunda: Awaited<ReturnType<typeof servico.ler>> | null = null;
    ig.antesDaDescoberta = async () => {
      segunda = await servico.ler(noutroFuso, deps, l!.id, e.tenantId, agora);
    };
    const primeira = await servico.ler(noutroFuso, deps, l!.id, e.tenantId, agora);
    expect([primeira.status, segunda!.status]).toEqual(['ignorada', 'lida']);
    expect(chamadasDaDescoberta()).toHaveLength(2);
    expect(ig.defeitos).toEqual([]);
    expect((await linhas(r.body.id)).map((x) => [x.status, x.attempts, x.followers_count])).toEqual([['lida', 1, '10']]);
    // E em paralelo, sem o gancho: uma só grava.
    const r2 = await pedir(e, ['burguer.rei']);
    const [l2] = await linhas(r2.body.id);
    const vezes = await Promise.all([servico.ler(noutroFuso, deps, l2!.id, e.tenantId, agora), servico.ler(noutroFuso, deps, l2!.id, e.tenantId, agora)]);
    expect(vezes.map((v) => v.status).sort()).toEqual(['ignorada', 'lida']);
    expect((await linhas(r2.body.id)).map((x) => [x.status, x.attempts])).toEqual([['lida', 1]]);
  });

  it('a RLS: outra empresa não vê, não muda e não cria contas deste plano; o detalhe dela dá 404', async () => {
    const r = await pedir(e, ['burguer.rei']);
    const [l] = await linhas(r.body.id);
    const db = noutroFuso.db;
    const vistas = await withTenant(db, outra.tenantId, (tx) => tx.execute(sql`select id from liame.content_plan_reference where id = ${l!.id}`));
    expect(vistas.rows).toEqual([]);
    const mudadas = await withTenant(db, outra.tenantId, (tx) => tx.execute(sql`update liame.content_plan_reference set status = 'erro' where id = ${l!.id} returning id`));
    expect(mudadas.rows).toEqual([]);
    await expect(
      withTenant(db, outra.tenantId, (tx) =>
        tx.execute(sql`insert into liame.content_plan_reference (id, tenant_id, plan_id, position, username) values (${randomUUID()}, ${e.tenantId}, ${r.body.id}, 2, 'intrusa')`),
      ),
    ).rejects.toMatchObject({ cause: expect.objectContaining({ code: '42501' }) });
    expect((await linhas(r.body.id)).map((x) => [x.username, x.status])).toEqual([['burguer.rei', 'na_fila']]);
    expect((await api.call('GET', `/v1/content/plans/${r.body.id}`, { cookie: outra.cookie })).status).toBe(404);
  });

  it('a guarda: 90 dias desde a leitura (ou desde o pedido, se não foi lida), pelo expurgo diário', async () => {
    const r = await pedir(e, ['velha.lida', 'velha.na.fila', 'nova.lida']);
    const [lida, fila, nova] = await linhas(r.body.id);
    const padrao = JSON.stringify({ versao: 1, posts: 0, janela_dias: 90, por_semana: 0, formatos: {}, horas: [], valores: {}, hashtags: [], fuso: 'UTC' });
    await ownerQuery(`update liame.content_plan_reference set status = 'lida', pattern = $2::jsonb, read_at = now() - interval '91 days' where id = $1`, [lida!.id, padrao]);
    await ownerQuery(`update liame.content_plan_reference set created_at = now() - interval '91 days' where id = $1`, [fila!.id]);
    await ownerQuery(`update liame.content_plan_reference set status = 'lida', pattern = $2::jsonb, read_at = now() - interval '10 days', created_at = now() - interval '200 days' where id = $1`, [nova!.id, padrao]);
    const purge = new LifecyclePurgeService(api.app.get(DATABASE), api.app.get(VaultService), api.app.get(Mailer));
    const contagem = await purge.purgeRetention({ tenantIds: [e.tenantId], userIds: [e.userId] });
    expect(contagem).toMatchObject({ conta_referencia: 2 });
    expect((await linhas(r.body.id)).map((x) => x.username)).toEqual(['nova.lida']);
  });

  it('as regras do banco (V119): cada uma recusa o caso de fora e aceita o certo', async () => {
    const r = await pedir(e, ['burguer.rei']);
    const plano = r.body.id as string;
    const tentar = async (campos: Record<string, unknown>): Promise<string | null> => {
      const base: Record<string, unknown> = { id: randomUUID(), tenant_id: e.tenantId, plan_id: plano, position: 2, username: 'outra.conta', ...campos };
      const nomes = Object.keys(base);
      try {
        await ownerQuery(
          `insert into liame.content_plan_reference (${nomes.join(', ')}) values (${nomes.map((n, i) => (n === 'pattern' ? `$${i + 1}::jsonb` : `$${i + 1}`)).join(', ')})`,
          nomes.map((n) => (n === 'pattern' && base[n] !== null ? JSON.stringify(base[n]) : base[n])),
        );
        await ownerQuery(`delete from liame.content_plan_reference where id = $1`, [base.id]);
        return null;
      } catch (err) {
        return (err as { constraint?: string; code?: string }).constraint ?? (err as { code?: string }).code ?? 'erro';
      }
    };
    expect(await tentar({})).toBeNull();
    expect(await tentar({ position: 0 })).toBe('content_plan_reference_posicao');
    expect(await tentar({ position: 6 })).toBe('content_plan_reference_posicao');
    expect(await tentar({ position: 1 })).toBe('content_plan_reference_ordem');
    expect(await tentar({ username: 'burguer.rei' })).toBe('content_plan_reference_conta');
    expect(await tentar({ username: 'Casa' })).toBe('content_plan_reference_nome');
    expect(await tentar({ username: 'a'.repeat(31) })).toBe('content_plan_reference_nome');
    expect(await tentar({ username: 'a'.repeat(30) })).toBeNull();
    expect(await tentar({ status: 'lendo' })).toBe('content_plan_reference_situacao');
    expect(await tentar({ last_error: 'Sem Conta' })).toBe('content_plan_reference_motivo');
    expect(await tentar({ last_error: 'sem_conta' })).toBeNull();
    expect(await tentar({ meta_code: 'abc' })).toBe('content_plan_reference_codigo');
    expect(await tentar({ meta_code: '110/2207013' })).toBeNull();
    expect(await tentar({ attempts: -1 })).toBe('content_plan_reference_tentativas');
    expect(await tentar({ followers_count: -1 })).toBe('content_plan_reference_numeros');
    // A lida tem o padrão e a hora; a não lida, não (o nulo no lugar errado também recusa).
    expect(await tentar({ status: 'lida' })).toBe('content_plan_reference_lida');
    expect(await tentar({ status: 'lida', pattern: { versao: 1 } })).toBe('content_plan_reference_lida');
    expect(await tentar({ status: 'lida', pattern: { versao: 1 }, read_at: new Date().toISOString() })).toBeNull();
    expect(await tentar({ status: 'erro', pattern: { versao: 1 }, read_at: new Date().toISOString() })).toBe('content_plan_reference_lida');
    expect(await tentar({ status: 'erro', pattern: { versao: 1 } })).toBeNull();
    expect(await tentar({ pattern: [1, 2] })).toBe('content_plan_reference_padrao');
  });
});
