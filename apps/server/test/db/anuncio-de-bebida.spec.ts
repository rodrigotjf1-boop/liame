import { randomBytes, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { AdPieceListResponse, AdPieceOptionsResponse, AdPieceRequestListResponse, ApproveAdPiecesResponse, BrandAlcoholAdsResponse } from '@liame/contracts';
import { type Database, runMigrations } from '@liame/database';
import { MockLanguageModelV4 } from 'ai/test';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BudgetService } from '../../src/actions/budget.service.js';
import { campanhaNovaNaMetaConnector } from '../../src/actions/campanha-nova-na-meta.js';
import { bebidaDaCampanhaPelasFlags } from '../../src/actions/escrita-meta.provider.js';
import { PROMPT_CRIATIVO_BEBIDA, TAREFA_CRIATIVO_BEBIDA } from '../../src/ai/criativo/prompt-bebida.js';
import { AiGateway } from '../../src/ai/gateway.js';
import { ModelosIa } from '../../src/ai/modelos.js';
import { currentStep, totpCode } from '../../src/auth/totp.js';
import { chaveDaFotoComFaixa } from '../../src/campanhas/faixa-da-bebida.js';
import { APP_CONFIG } from '../../src/config.js';
import { ClienteConector } from '../../src/connectors/cliente-http.js';
import { versaoRegistrada } from '../../src/connectors/tipos.js';
import { DATABASE } from '../../src/database/database.module.js';
import { FlagService } from '../../src/flags/flag.service.js';
import { ARMAZEM_DE_IMAGENS, type ArmazemNaMemoria } from '../../src/imagens/armazem.js';
import { KillSwitchService } from '../../src/kill-switch/kill-switch.service.js';
import { ResultsService } from '../../src/results/results.service.js';
import { VaultService } from '../../src/vault/vault.service.js';
import { ActionExecutor } from '../../src/worker/action-executor.js';
import { CriativoLoop } from '../../src/worker/criativo-loop.js';
import { CriativoService } from '../../src/worker/criativo.service.js';
import { enableMfa, ownerQuery, resetIpRateLimits, signupAndLogin, startApi, type TestApi } from '../helpers/api.js';
import { ligarCriativo, ligarIa, ModelosDeTeste, responde, rotaCompartilhada, uso } from '../helpers/ia.js';
import { type EmpresaComMeta, empresaComMeta, ligarFlagDaEmpresa, MetaDeMentira, SEGREDO_DO_APP_DA_META } from '../helpers/meta-de-mentira.js';
import { fotoGuardada, lojaComCardapio, videoGuardado } from '../helpers/posts-semeados.js';
import { cenarioDaAgencia } from '../helpers/relatorio-da-agencia.js';
import { hasDb, OWNER_URL } from './env.js';

// O anúncio de bebida alcoólica (A4, X10, partes a e c; P53; D-A4-50 a D-A4-54; migration 0199), contra Postgres, o
// Criativo simulado e a Meta de mentira. O que se prova:
//   - Minha marca: a função da DMS vem antes de tudo; só o Dono liga, com a versão da declaração, as afirmações e o código
//     do app; o Administrador desliga e troca a frase, sem código; quem vem de uma agência só vê, mesmo como
//     Administrador; tudo na auditoria; a outra empresa não vê a marca;
//   - a peça: com o caminho fechado, a bebida barra como antes; aberto, a oferta de uma unidade vai pelo caminho dela (a
//     de mais de uma, e o WhatsApp, não), o Criativo escreve pelo prompt próprio, o botão é "Ver cardápio" e a versão
//     guarda a frase; editar pede o botão do cardápio e troca a frase numa versão nova; fechado no meio, o worker recusa
//     sem chamar o modelo, e aprovar recusa;
//   - a campanha nova: só foto, só o cardápio, a confirmação da peça de bebida e o caminho aberto agora; criada com 18+,
//     sem o público ampliado, só nos Feeds, "Saiba mais", o texto terminado na cláusula e a foto com a faixa numa cópia
//     (a de Fotos fica como estava); o caminho fechado depois do pedido não deixa nascer nem ativar.

const CARDAPIO = 'https://cardapio.exemplo.com.br/mister-centro';
const CHOPE = 'Chope Brahma 300 ml por R$ 9,90';
const DOIS_CHOPES = '2 chopes Brahma por R$ 18,00';
const COMBO = 'Combo sexta: smash, batata e refri por R$ 34,90';
const DOSSIE = {
  identity: { summary: 'Hamburgueria de bairro com chope gelado', audience: 'Quem mora ou trabalha no Centro', differentiator: 'Pão feito na casa todo dia', since: '2019' },
  voice: { traits: ['Direta'], rules: ['Frases curtas.'], do_example: 'O chope sai gelado da torneira.', dont_example: '' },
  products: { items: ['Smash Clássico R$ 29,90'] },
  offers: { items: [CHOPE, DOIS_CHOPES, COMBO] },
  forbidden: { items: [] },
  competitors: { items: [] },
  region: { area: 'Centro e Lapa', pickup: true },
};
/** A peça boa do caminho de bebida: uma unidade, só informa, cabe nos 104 da frase de padrão. O botão o código troca. */
const DA_BEBIDA = { titulo: 'Chope Brahma gelado', texto: 'Chope Brahma de 300 ml por R$ 9,90 no happy hour da casa.', botao: 'pedir_agora' };
const MODERACAO = 'BEBA COM MODERAÇÃO.';

describe.skipIf(!hasDb)('o anúncio de bebida alcoólica (A4 · X10, partes a e c)', () => {
  let api: TestApi;
  let flags: FlagService;
  let modelos: ModelosDeTeste;
  let alvo: { provider: string; model: string };
  let loop: CriativoLoop;
  let executor: ActionExecutor;
  let armazem: ArmazemNaMemoria;
  const meta = new MetaDeMentira();

  beforeAll(async () => {
    await runMigrations({ connectionString: OWNER_URL, dir: resolve(process.cwd(), '../../packages/database/migrations') });
    api = await startApi();
    await resetIpRateLimits();
    await meta.ligar();
    const database: Database = api.app.get(DATABASE);
    flags = api.app.get(FlagService);
    modelos = new ModelosDeTeste(api.app.get(APP_CONFIG));
    api.app.get(ModelosIa).modelo = (provider, model) => modelos.modelo(provider, model);
    loop = new CriativoLoop(database, flags, new CriativoService(database, api.app.get(AiGateway), api.app.get(ResultsService), flags));
    // A rota da tarefa da bebida só este arquivo usa: nome fixo, ninguém apaga (V76).
    alvo = await rotaCompartilhada(modelos, TAREFA_CRIATIVO_BEBIDA, new MockLanguageModelV4({ doGenerate: [] }));
    executor = new ActionExecutor(database, api.app.get(BudgetService), api.app.get(KillSwitchService), flags);
    armazem = api.app.get(ARMAZEM_DE_IMAGENS);
    const vault = api.app.get(VaultService);
    campanhaNovaNaMetaConnector.ligar({
      lerSegredo: (tx, id) => vault.readSecret(tx, id),
      cliente: () => new ClienteConector(database.db, { enderecos: { meta_ads: [`${meta.base}/graph`] }, tentativas: 1, balde: { capacidade: 10_000, porSegundo: 1_000 } }),
      graphUrl: `${meta.base}/graph`,
      appSecret: SEGREDO_DO_APP_DA_META,
      versao: (capacidade) => versaoRegistrada(database.db, 'meta_ads', capacidade),
      armazem,
      // O caminho da bebida como a subida liga (`escrita-meta.provider.ts`): a função e o ajuste lidos na hora.
      bebida: bebidaDaCampanhaPelasFlags(flags),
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

  /** A função `anuncio_bebida` da distribuição para UMA empresa (nasce desligada para todas). */
  async function funcaoDaBebida(tenantId: string, valor: boolean): Promise<void> {
    await ownerQuery(`delete from liame.feature_flag_rule where flag_key = 'anuncio_bebida' and scope_type = 'tenant' and scope_id = $1`, [tenantId]);
    if (valor) {
      await ownerQuery(
        `insert into liame.feature_flag_rule (id, flag_key, scope_type, scope_id, value, rollout_percent, created_by)
         values (gen_random_uuid(), 'anuncio_bebida', 'tenant', $1, 'true'::jsonb, null, 'testes')`,
        [tenantId],
      );
    }
    flags.invalidate();
  }

  /** O código do app de quem confirma, sem o passo já usado e sem a trava de tentativas de outro teste. */
  async function codigo(p: { userId: string; segredo: string }): Promise<string> {
    await ownerQuery(`update liame.app_user set totp_last_step = null where id = $1`, [p.userId]);
    await ownerQuery(`delete from liame.rate_limit where key = $1`, [`segundo-fator:${p.userId}`]);
    return totpCode(p.segredo, currentStep());
  }

  const ajuste = (cookie: string, brandId: string) => api.call('GET', `/v1/brand-alcohol-ads?brand_id=${brandId}`, { cookie });
  const ligar = (cookie: string, body: Record<string, unknown>) => api.call('POST', '/v1/brand-alcohol-ads/enable', { cookie, body });
  const desligar = (cookie: string, brandId: string) => api.call('POST', '/v1/brand-alcohol-ads/disable', { cookie, body: { brand_id: brandId } });
  const frase = (cookie: string, brandId: string, warning: string) => api.call('PUT', '/v1/brand-alcohol-ads/warning', { cookie, body: { brand_id: brandId, warning } });
  const codigoDe = (r: { status: number; body: Record<string, unknown> }) => [r.status, r.body.code];
  const auditoria = (tenantId: string, brandId: string) =>
    ownerQuery<{ action: string; before: Record<string, unknown> | null; after: Record<string, unknown> | null; reason: string | null }>(
      `select action, "before", "after", reason from liame.audit_event where chain_key = $1 and resource_id = $2 and action like 'marca.bebida%' order by chain_seq`,
      [tenantId, brandId],
    );

  it('Minha marca: a função primeiro; só o Dono liga, com a declaração e o código; o Administrador desliga e troca a frase; a agência só vê', async () => {
    const { e, admin, membro, linkId } = await cenarioDaAgencia(api, flags, 'Brasa da Bebida');
    const [dono] = await ownerQuery<{ name: string }>(`select name from liame.app_user where id = $1`, [e.userId]);

    // A função da DMS desligada: nada se liga, e a tela lê "ainda não disponível".
    const fechado = BrandAlcoholAdsResponse.parse((await ajuste(e.cookie, e.brandId)).body);
    expect(fechado).toMatchObject({ brand_id: e.brandId, available: false, enabled: false, warning: 'moderacao', declared_version: null, can_enable: false, can_disable: false, live_campaigns: 0 });
    expect(fechado.declaration.version).toBe(1);
    expect(fechado.declaration.items).toHaveLength(3);
    expect(fechado.declaration.items.join(' ')).toContain(e.marca);
    // As 6 frases do CONAR na ordem do P53, cada uma com o espaço do texto: os 125 do Feed menos a frase e a linha em branco.
    expect(fechado.warnings.map((w) => [w.key, w.body_max])).toEqual([
      ['moderacao', 104],
      ['adultos', 88],
      ['excesso', 87],
      ['exagero', 100],
      ['menos', 90],
      ['dirigir', 99],
    ]);
    expect(fechado.warnings[0]).toEqual({ key: 'moderacao', text: MODERACAO, body_max: 104 });
    expect(fechado.owner_name).toBe(dono!.name);
    expect(codigoDe(await ligar(e.cookie, { brand_id: e.brandId, declaration_version: 1, declaration_accepted: true, code: await codigo(e) }))).toEqual([409, 'bebida-indisponivel']);
    // Só a função da bebida não basta: o Criativo também.
    await funcaoDaBebida(e.tenantId, true);
    expect((await ajuste(e.cookie, e.brandId)).body.available).toBe(false);
    await ligarIa(flags, e.tenantId);
    await ligarCriativo(flags, e.tenantId);
    expect((await ajuste(e.cookie, e.brandId)).body).toMatchObject({ available: true, enabled: false, can_enable: true, can_disable: false });

    // Quem liga é só o Dono: o Administrador não; a agência nem chega (Minha marca de leitura para o Gestor dela).
    expect((await ajuste(admin.cookie, e.brandId)).body).toMatchObject({ available: true, can_enable: false, can_disable: false });
    expect(codigoDe(await ligar(admin.cookie, { brand_id: e.brandId, declaration_version: 1, declaration_accepted: true, code: await codigo(admin) }))).toEqual([403, 'so-o-dono']);
    const entrou = await api.call('PUT', '/v1/me/active-organization', { cookie: membro.cookie, body: { organization_id: e.tenantId } });
    expect(entrou.status, JSON.stringify(entrou.body)).toBe(200);
    expect((await ajuste(membro.cookie, e.brandId)).body).toMatchObject({ available: true, can_enable: false, can_disable: false, can_change_warning: false });
    expect(codigoDe(await ligar(membro.cookie, { brand_id: e.brandId, declaration_version: 1, declaration_accepted: true, code: await codigo(membro) }))).toEqual([403, 'sem-permissao']);

    // A declaração: a versão que a pessoa leu, as afirmações marcadas e quem confirma que é ela.
    expect(codigoDe(await ligar(e.cookie, { brand_id: e.brandId, declaration_version: 2, declaration_accepted: true, code: await codigo(e) }))).toEqual([409, 'declaracao-mudou']);
    const semAceite = await ligar(e.cookie, { brand_id: e.brandId, declaration_version: 1, declaration_accepted: false, code: await codigo(e) });
    expect([semAceite.status, semAceite.body.code, (semAceite.body.errors as { path: string }[] | undefined)?.[0]?.path]).toEqual([422, 'declaracao-sem-aceite', 'declaration_accepted']);
    expect(codigoDe(await ligar(e.cookie, { brand_id: e.brandId, declaration_version: 1, declaration_accepted: true }))).toEqual([400, 'confirme-que-e-voce']);
    expect((await ownerQuery(`select 1 from liame.brand_alcohol_ads where brand_id = $1 and enabled`, [e.brandId])).length).toBe(0);

    const ligado = await ligar(e.cookie, { brand_id: e.brandId, declaration_version: 1, declaration_accepted: true, code: await codigo(e) });
    expect(ligado.status, JSON.stringify(ligado.body)).toBe(200);
    expect(BrandAlcoholAdsResponse.parse(ligado.body)).toMatchObject({
      enabled: true,
      warning: 'moderacao',
      declared_version: 1,
      enabled_by_name: dono!.name,
      enabled_at: expect.any(String),
      confirmed_with: 'totp',
      can_enable: false,
      can_disable: true,
      can_change_warning: true,
    });
    const [linha] = await ownerQuery<Record<string, unknown>>(
      `select tenant_id, enabled, warning, declaration_version, enabled_by, confirmed_with, disabled_by from liame.brand_alcohol_ads where brand_id = $1`,
      [e.brandId],
    );
    expect(linha).toEqual({ tenant_id: e.tenantId, enabled: true, warning: 'moderacao', declaration_version: 1, enabled_by: e.userId, confirmed_with: 'totp', disabled_by: null });

    // A frase e desligar: o Administrador da empresa, sem código; quem vem da agência não, nem como Administrador.
    await ownerQuery(`update liame.partner_link set max_role = 'administrador' where id = $1`, [linkId]);
    await ownerQuery(`update liame.membership set role_key = 'administrador' where partner_link_id = $1 and user_id = $2`, [linkId, membro.userId]);
    expect(codigoDe(await frase(membro.cookie, e.brandId, 'dirigir'))).toEqual([403, 'so-dono-ou-administrador']);
    expect(codigoDe(await desligar(membro.cookie, e.brandId))).toEqual([403, 'so-dono-ou-administrador']);
    const trocada = await frase(admin.cookie, e.brandId, 'dirigir');
    expect([trocada.status, trocada.body.warning]).toEqual([200, 'dirigir']);
    const desligado = await desligar(admin.cookie, e.brandId);
    expect(desligado.status, JSON.stringify(desligado.body)).toBe(200);
    expect(desligado.body).toMatchObject({ enabled: false, warning: 'dirigir', disabled_by_name: 'Ana Lima', disabled_at: expect.any(String), can_disable: false, can_change_warning: false });
    // De novo: nada muda. Desligado, a frase não muda; ligar de novo pede o Dono e a declaração de agora.
    expect((await desligar(admin.cookie, e.brandId)).status).toBe(200);
    expect(codigoDe(await frase(admin.cookie, e.brandId, 'moderacao'))).toEqual([409, 'bebida-nao-ligada']);
    expect((await ajuste(e.cookie, e.brandId)).body).toMatchObject({ enabled: false, declared_version: 1, can_enable: true });

    expect((await auditoria(e.tenantId, e.brandId)).map((a) => [a.action, a.before, a.after, a.reason])).toEqual([
      ['marca.bebida_ligar', { enabled: false, warning: 'moderacao', declaration_version: null }, { enabled: true, warning: 'moderacao', declaration_version: 1, confirmed_with: 'totp' }, null],
      ['marca.bebida_frase', { warning: 'moderacao' }, { warning: 'dirigir' }, null],
      ['marca.bebida_desligar', { enabled: true, warning: 'dirigir', declaration_version: 1 }, { enabled: false, campanhas_no_ar: 0 }, null],
      ['marca.bebida_desligar', null, { enabled: false }, 'já estava desligado: nada mudou'],
    ]);

    // A outra empresa não vê a marca (a RLS).
    const outra = await signupAndLogin(api, undefined, 'Brasa Vizinha da Bebida');
    await enableMfa(api, outra.cookie);
    expect((await ajuste(outra.cookie, e.brandId)).status).toBe(404);
    expect((await desligar(outra.cookie, e.brandId)).status).toBe(404);
  }, 180_000);

  type Dono = { cookie: string; tenantId: string; userId: string; brandId: string; segredo: string };

  /** O Dono com a IA, o Criativo e Minha marca com as ofertas de bebida. */
  async function donoDasPecas(nome: string): Promise<Dono> {
    const s = await signupAndLogin(api, undefined, nome);
    const segredo = (await enableMfa(api, s.cookie)).secret;
    const tenantId = s.me.active_organization_id as string;
    const brandId = (await api.call('GET', '/v1/brands', { cookie: s.cookie })).body.items[0].id as string;
    await ligarIa(flags, tenantId);
    await ligarCriativo(flags, tenantId);
    const salvo = await api.call('PUT', '/v1/brand-dossier', { cookie: s.cookie, body: { brand_id: brandId, base_version: 0, content: DOSSIE } });
    if (salvo.status !== 200) throw new Error(`dossiê não salvo: ${salvo.status} ${JSON.stringify(salvo.body)}`);
    return { cookie: s.cookie, tenantId, userId: s.me.user.id as string, brandId, segredo };
  }

  const opcoes = async (d: Dono) => AdPieceOptionsResponse.parse((await api.call('GET', `/v1/ad-pieces/options?brand_id=${d.brandId}`, { cookie: d.cookie })).body);
  const pedirPeca = (d: Dono, body: Record<string, unknown> = {}) =>
    api.call('POST', '/v1/ad-pieces/requests', { cookie: d.cookie, body: { brand_id: d.brandId, offer: CHOPE, destination: 'cardapio', variations: 1, ...body } });
  const pedidos = async (d: Dono) => AdPieceRequestListResponse.parse((await api.call('GET', `/v1/ad-pieces/requests?brand_id=${d.brandId}`, { cookie: d.cookie })).body).items;
  const pecas = async (d: Dono) => AdPieceListResponse.parse((await api.call('GET', `/v1/ad-pieces?brand_id=${d.brandId}&status=decidir`, { cookie: d.cookie })).body).items;
  const rodarFila = (d: Dono) => loop.executarLote(10, { tenantIds: [d.tenantId] });
  const motivos = (r: { body: { errors?: Array<{ path: string; message: string }> } }) => (r.body.errors ?? []).map((x) => x.path);
  const ligarPeloDono = async (d: Dono) => {
    const r = await ligar(d.cookie, { brand_id: d.brandId, declaration_version: 1, declaration_accepted: true, code: await codigo(d) });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
  };

  it('a peça de bebida: fechado, barra como antes; aberto, o prompt próprio, "Ver cardápio" e a frase na versão; fechado no meio, nada sai', async () => {
    const d = await donoDasPecas('Brasa das Peças de Bebida');

    // O caminho fechado (a função desligada): a oferta com bebida barra como antes da X10.
    const antes = await opcoes(d);
    expect(antes.alcohol).toMatchObject({ available: false, enabled: false, warning: 'moderacao', warning_text: MODERACAO, body_max: 104 });
    // A bebida e a marca de cerveja, cada uma com o motivo, como antes da X10.
    expect(antes.offers.find((o) => o.text === CHOPE)).toMatchObject({
      problems: [
        { reason: 'bebida_alcoolica', excerpt: 'chope' },
        { reason: 'bebida_alcoolica', excerpt: 'brahma' },
      ],
      alcohol_words: ['chope', 'brahma'],
    });
    expect(antes.offers.find((o) => o.text === COMBO)).toMatchObject({ problems: [], alcohol_words: [] });
    const fechada = await pedirPeca(d);
    expect([fechada.status, motivos(fechada)]).toEqual([422, ['offer', 'offer']]);

    // Aberto (a função e o ajuste): a oferta de uma unidade passa; a de mais de uma e o WhatsApp não.
    await funcaoDaBebida(d.tenantId, true);
    await ligarPeloDono(d);
    const aberto = await opcoes(d);
    expect(aberto.alcohol).toMatchObject({ available: true, enabled: true, can_enable: true });
    expect(aberto.offers.find((o) => o.text === CHOPE)!.problems).toEqual([]);
    expect(aberto.offers.find((o) => o.text === DOIS_CHOPES)!.problems).toEqual([{ reason: 'oferta_de_unidades', excerpt: '2 chopes' }]);
    const unidades = await pedirPeca(d, { offer: DOIS_CHOPES });
    expect([unidades.status, motivos(unidades)]).toEqual([422, ['offer']]);
    const whatsapp = await pedirPeca(d, { destination: 'whatsapp' });
    expect([whatsapp.status, motivos(whatsapp)]).toEqual([422, ['destination']]);
    const pedida = await pedirPeca(d, { instruction: 'fale do happy hour' });
    expect(pedida.status, JSON.stringify(pedida.body)).toBe(202);
    const pedidoId = pedida.body.id as string;
    expect(pedida.body).toMatchObject({ offer: CHOPE, destination: 'cardapio', status: 'pendente', alcohol: true });
    expect((await ownerQuery<{ alcohol: boolean }>(`select alcohol from liame.ad_piece_request where id = $1`, [pedidoId]))[0]!.alcohol).toBe(true);
    const [pedirNaAuditoria] = await ownerQuery<{ after: Record<string, unknown> }>(
      `select "after" from liame.audit_event where chain_key = $1 and resource_id = $2 and action = 'peca.pedir'`,
      [d.tenantId, pedidoId],
    );
    expect(pedirNaAuditoria!.after).toMatchObject({ bebida: true, clausula: 'moderacao' });

    // O Criativo escreve pelo prompt da bebida; o código troca o botão e guarda a frase na versão.
    const mock = responde(JSON.stringify({ recusa: null, pecas: [DA_BEBIDA] }), uso(2000, 300));
    modelos.porChave.set(`${alvo.provider}/${alvo.model}`, mock);
    expect(await rodarFila(d)).toEqual([{ id: pedidoId, tenantId: d.tenantId, status: 'concluido' }]);
    expect(mock.doGenerateCalls).toHaveLength(1);
    const sistema = JSON.stringify(mock.doGenerateCalls[0]!.prompt.filter((m) => m.role === 'system'));
    expect(sistema).toContain(PROMPT_CRIATIVO_BEBIDA.content.split('\n')[0]);
    const [peca] = await pecas(d);
    expect(peca!.current).toMatchObject({
      version: 1,
      title: DA_BEBIDA.titulo,
      body: DA_BEBIDA.texto,
      button: 'ver_cardapio',
      warning: { key: 'moderacao', text: MODERACAO, full_body: `${DA_BEBIDA.texto}\n\n${MODERACAO}` },
    });
    expect(peca!.current.review.status).toBe('passou');
    expect(peca!.current.review.items.map((i) => [i.item, i.status])).toContainEqual(['bebida_alcoolica', 'passou']);
    const [versao] = await ownerQuery<{ warning: string; button: string }>(`select warning, button from liame.ad_piece_version where piece_id = $1`, [peca!.id]);
    expect(versao).toEqual({ warning: 'moderacao', button: 'ver_cardapio' });

    // Editar: o botão é sempre o do cardápio; outra frase (a escolha do Pro) vira uma versão nova, conferida de novo.
    const editar = (p: typeof peca, extra: Record<string, unknown>) =>
      api.call('PUT', `/v1/ad-pieces/${p!.id}`, { cookie: d.cookie, body: { base_version: p!.current.version, title: p!.current.title, body: p!.current.body, button: p!.current.button, ...extra } });
    expect(codigoDe(await editar(peca, { button: 'pedir_agora' }))).toEqual([422, 'botao-da-bebida']);
    const outraFrase = await editar(peca, { warning: 'dirigir' });
    expect(outraFrase.status, JSON.stringify(outraFrase.body)).toBe(200);
    const [editada] = await pecas(d);
    expect(editada!.current).toMatchObject({ version: 2, button: 'ver_cardapio', warning: { key: 'dirigir', text: 'SE FOR DIRIGIR NÃO BEBA.' } });

    // Fechado no meio (o Dono desliga): o pedido na fila é recusado sem chamar o modelo; editar e aprovar recusam.
    const outroPedido = await pedirPeca(d);
    expect(outroPedido.status, JSON.stringify(outroPedido.body)).toBe(202);
    expect((await desligar(d.cookie, d.brandId)).status).toBe(200);
    expect(await rodarFila(d)).toEqual([{ id: outroPedido.body.id, tenantId: d.tenantId, status: 'recusado', motivo: 'bebida_desligada' }]);
    expect(mock.doGenerateCalls).toHaveLength(1);
    expect((await pedidos(d)).find((p) => p.id === outroPedido.body.id)).toMatchObject({ status: 'recusado', reason: 'bebida_desligada' });
    expect(codigoDe(await editar(editada, { title: 'Chope Brahma da casa' }))).toEqual([409, 'bebida-desligada']);
    const aprovar = () => api.call('POST', `/v1/ad-pieces/${editada!.id}/approve`, { cookie: d.cookie, body: { content_hash: editada!.current.content_hash } });
    expect(codigoDe(await aprovar())).toEqual([409, 'bebida-desligada']);
    const varias = ApproveAdPiecesResponse.parse(
      (await api.call('POST', '/v1/ad-pieces/approve', { cookie: d.cookie, body: { brand_id: d.brandId, items: [{ id: editada!.id, content_hash: editada!.current.content_hash }] } })).body,
    );
    expect(varias.items.map((i) => [i.approved, i.reason])).toEqual([[false, 'bebida_desligada']]);
    // A função desligada pela DMS fecha do mesmo jeito; com as duas de novo, a peça é aprovada.
    await ligarPeloDono(d);
    await funcaoDaBebida(d.tenantId, false);
    expect(codigoDe(await aprovar())).toEqual([409, 'bebida-desligada']);
    await funcaoDaBebida(d.tenantId, true);
    const aprovada = await aprovar();
    expect([aprovada.status, aprovada.body.status]).toEqual([200, 'aprovada']);
  }, 180_000);

  type Cenario = EmpresaComMeta & { pagina: string; instagram: string; unitId: string; peca: string };

  /**
   * A empresa com a conta de anúncios, a Página e o Instagram, a loja com o cardápio e o ponto no endereço, uma peça de
   * bebida aprovada (com a frase de padrão na versão) e o caminho aberto: a função e o ajuste ligado pelo Dono.
   */
  async function cenarioDaCampanha(nome: string): Promise<Cenario> {
    const e = await empresaComMeta(api, meta, nome);
    await ownerQuery(`update liame.connected_account set disconnected_at = now() where id = $1`, [e.contaSemToken]);
    const [pagina, instagram] = [`10${randomBytes(6).readUIntBE(0, 6)}`, `1784${randomBytes(6).readUIntBE(0, 6)}`];
    await ownerQuery(
      `insert into liame.connected_account (id, tenant_id, brand_id, provider, external_id, name, provider_attributes)
       values ($1, $3, $4, 'facebook_page', $5, 'Mister Burgers', $7::jsonb), ($2, $3, $4, 'instagram', $6, '@misterburgers', '{}'::jsonb)`,
      [randomUUID(), randomUUID(), e.tenantId, e.brandId, pagina, instagram, JSON.stringify({ instagram_id: instagram })],
    );
    const { unitId } = await lojaComCardapio(e, 'Loja Centro', CARDAPIO);
    await ownerQuery(
      `update liame.unit set address_postal_code = '20040002', address_street = 'Rua da Assembleia', address_number = '10', address_district = 'Centro',
              address_city = 'Rio de Janeiro', address_state = 'RJ', ibge_city_code = '3304557', location_source = 'cep',
              latitude = -22.906847, longitude = -43.172897, location_precision = 'endereco'
        where id = $1`,
      [unitId],
    );
    const [pedidoDePeca, peca] = [randomUUID(), randomUUID()];
    await ownerQuery(
      `insert into liame.ad_piece_request (id, tenant_id, brand_id, offer, dossier_version, destination, variations, status, alcohol) values ($1, $2, $3, $4, 1, 'cardapio', 1, 'concluido', true)`,
      [pedidoDePeca, e.tenantId, e.brandId, CHOPE],
    );
    await ownerQuery(
      `insert into liame.ad_piece (id, tenant_id, brand_id, request_id, status, version, review_status, decided_by, decided_at) values ($1, $2, $3, $4, 'aprovada', 1, 'passou', $5, now())`,
      [peca, e.tenantId, e.brandId, pedidoDePeca, e.userId],
    );
    await ownerQuery(
      `insert into liame.ad_piece_version (id, tenant_id, piece_id, version, title, body, button, review, review_status, rules_version, content_hash, author, warning)
       values ($1, $2, $3, 1, $4, $5, 'ver_cardapio', '{}'::jsonb, 'passou', '{}'::jsonb, $6, 'criativo', 'moderacao')`,
      [randomUUID(), e.tenantId, peca, DA_BEBIDA.titulo, DA_BEBIDA.texto, randomBytes(32).toString('hex')],
    );
    await ligarFlagDaEmpresa(api, 'meta_write', e.tenantId, true);
    await ligarFlagDaEmpresa(api, 'campanha_nova', e.tenantId, true);
    await funcaoDaBebida(e.tenantId, true);
    await ownerQuery(
      `insert into liame.brand_alcohol_ads (brand_id, tenant_id, enabled, warning, declaration_version, enabled_by, enabled_at, confirmed_with)
       values ($1, $2, true, 'moderacao', 1, $3, now(), 'totp')`,
      [e.brandId, e.tenantId, e.userId],
    );
    return { ...e, pagina, instagram, unitId, peca };
  }

  const caminhoDaMarca = (e: Cenario, aberto: boolean) => ownerQuery(`update liame.brand_alcohol_ads set enabled = $2, updated_at = now() where brand_id = $1`, [e.brandId, aberto]);
  const pedirCampanha = (e: Cenario, extra: Record<string, unknown> = {}) =>
    api.call('POST', '/v1/new-campaigns', {
      cookie: e.cookie,
      body: { brand_id: e.brandId, piece_id: e.peca, unit_id: e.unitId, name: 'Chope · dezembro', objective: 'cardapio', radius_km: 5, daily_budget_micros: 30_000_000, media_confirmation: 'so_a_bebida_da_oferta', ...extra },
    });
  const pedidoDe = async (id: string) =>
    (await ownerQuery<{ status: string; status_reason: string | null; plan_hash: string; tool: string; before_state: Record<string, unknown> }>(
      `select status, status_reason, plan_hash, tool, before_state from liame.action_request where id = $1`,
      [id],
    ))[0]!;
  const linhaDe = async (id: string) =>
    (await ownerQuery<Record<string, string | null>>(`select status, error, media_confirmation, meta_campaign_id, meta_adset_id, meta_creative_id, meta_ad_id from liame.ad_campaign_new where id = $1`, [id]))[0]!;
  async function aprovarPedido(e: Cenario, pedido: string): Promise<void> {
    const r = await api.call('POST', `/v1/actions/${pedido}/approve`, { cookie: e.cookie, body: { plan_hash: (await pedidoDe(pedido)).plan_hash, code: await codigo({ userId: e.userId, segredo: e.secret }) } });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
  }
  const executar = (e: Cenario) => executor.executeBatch(20, { tenantIds: [e.tenantId] });
  const daCampanha = (id: string, aresta: string) => meta.criados.filter((c) => c.aresta === aresta && c.chave?.startsWith(`${id}:`));

  it('a campanha nova de bebida: só foto, cardápio e a confirmação dela; criada com 18+, os Feeds, "Saiba mais", a cláusula e a faixa numa cópia', async () => {
    const e = await cenarioDaCampanha('Brasa Campanha de Bebida');
    const foto = await fotoGuardada(e, armazem, { largura: 1080, altura: 1350 });
    const original = Buffer.from(armazem.objetos.get(foto.chave)!);
    const video = await videoGuardado(e, armazem, { capa: true });

    // O pedido: só foto, só o cardápio, a confirmação da peça de bebida, e o caminho aberto agora.
    expect(codigoDe(await pedirCampanha(e, { media_id: video.id }))).toEqual([422, 'bebida-so-foto']);
    expect(codigoDe(await pedirCampanha(e, { media_id: foto.id, objective: 'whatsapp' }))).toEqual([422, 'bebida-so-cardapio']);
    const semConfirmacao = await pedirCampanha(e, { media_id: foto.id, media_confirmation: 'sem_bebida' });
    expect([semConfirmacao.status, semConfirmacao.body.code, (semConfirmacao.body.errors as { path: string }[] | undefined)?.[0]?.path]).toEqual([422, 'midia-sem-confirmacao', 'media_confirmation']);
    expect(codigoDe(await pedirCampanha(e, { media_id: foto.id, media_confirmation: undefined }))).toEqual([422, 'midia-sem-confirmacao']);
    await caminhoDaMarca(e, false);
    expect(codigoDe(await pedirCampanha(e, { media_id: foto.id }))).toEqual([409, 'bebida-desligada']);
    await caminhoDaMarca(e, true);
    expect((await ownerQuery(`select 1 from liame.ad_campaign_new where piece_id = $1`, [e.peca])).length).toBe(0);

    const r = await pedirCampanha(e, { media_id: foto.id });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const id = r.body.id as string;
    expect((await linhaDe(id)).media_confirmation).toBe('so_a_bebida_da_oferta');
    const pedido = await pedidoDe(r.body.action_id as string);
    expect(pedido).toMatchObject({ status: 'aguardando_aprovacao', tool: 'campanha_criar' });
    expect(pedido.before_state).toMatchObject({ peca: { titulo: DA_BEBIDA.titulo, texto: DA_BEBIDA.texto, botao: 'ver_cardapio' }, bebida: { clausula: 'moderacao', confirmacao: 'so_a_bebida_da_oferta' } });
    const [pedirNaAuditoria] = await ownerQuery<{ after: Record<string, unknown> }>(
      `select "after" from liame.audit_event where chain_key = $1 and resource_id = $2 and action = 'campanha_nova.pedir'`,
      [e.tenantId, id],
    );
    expect(pedirNaAuditoria!.after).toMatchObject({
      media_confirmation: 'so_a_bebida_da_oferta',
      alcohol: {
        warning: 'moderacao',
        age_min: 18,
        advantage_audience: 0,
        placements: { publisher_platforms: ['facebook', 'instagram'], facebook_positions: ['feed'], instagram_positions: ['stream'] },
        button: 'LEARN_MORE',
      },
    });

    // Aprovada e executada: o que foi à Meta, lido dos próprios pedidos.
    await aprovarPedido(e, r.body.action_id as string);
    await executar(e);
    const criada = await linhaDe(id);
    expect([criada.status, criada.error]).toEqual(['criada', null]);
    const [conjunto] = daCampanha(id, 'adsets');
    expect(JSON.parse(conjunto!.params.targeting!)).toEqual({
      geo_locations: { custom_locations: [{ latitude: -22.906847, longitude: -43.172897, radius: 5, distance_unit: 'kilometer' }] },
      age_min: 18,
      targeting_automation: { advantage_audience: 0 },
      publisher_platforms: ['facebook', 'instagram'],
      facebook_positions: ['feed'],
      instagram_positions: ['stream'],
    });
    const [criativo] = daCampanha(id, 'adcreatives');
    const spec = JSON.parse(criativo!.params.object_story_spec!) as { link_data: { link: string; message: string; name: string; picture: string; call_to_action: { type: string; value: { link: string } } } };
    expect(spec.link_data).toMatchObject({ link: CARDAPIO, message: `${DA_BEBIDA.texto}\n\n${MODERACAO}`, name: DA_BEBIDA.titulo, call_to_action: { type: 'LEARN_MORE', value: { link: CARDAPIO } } });
    const melhorias = JSON.parse(criativo!.params.degrees_of_freedom_spec!) as { creative_features_spec: Record<string, { enroll_status: string }> };
    expect(new Set(Object.values(melhorias.creative_features_spec).map((m) => m.enroll_status))).toEqual(new Set(['OPT_OUT']));
    // A foto do anúncio é a cópia com a faixa, ao lado das fotos da marca; a de Fotos ficou como estava.
    const chaveDaCopia = chaveDaFotoComFaixa(e.tenantId, e.brandId, id);
    expect(spec.link_data.picture).toContain(chaveDaCopia);
    const copia = armazem.objetos.get(chaveDaCopia);
    expect(copia).toBeDefined();
    expect(copia!.equals(original)).toBe(false);
    expect(await sharp(copia!).metadata()).toMatchObject({ width: 1080, height: 1350 });
    expect(armazem.objetos.get(foto.chave)!.equals(original)).toBe(true);

    // Ativar com o caminho fechado: o pedido é recusado na hora; fechado entre o pedido e a execução, o conector
    // recusa e a campanha fica pausada.
    await ownerQuery(`update liame.app_user set totp_last_step = null where id = $1`, [e.userId]);
    expect((await api.call('PUT', '/v1/budget/limits', { cookie: e.cookie, body: { month_micros: 3_000_000_000, campaign_daily_micros: 50_000_000 } })).status).toBe(200);
    await caminhoDaMarca(e, false);
    expect(codigoDe(await api.call('POST', `/v1/new-campaigns/${id}/activate`, { cookie: e.cookie }))).toEqual([409, 'bebida-desligada']);
    await caminhoDaMarca(e, true);
    const ativar = await api.call('POST', `/v1/new-campaigns/${id}/activate`, { cookie: e.cookie });
    expect(ativar.status, JSON.stringify(ativar.body)).toBe(201);
    const ativacao = ativar.body.pending_action_id as string;
    await aprovarPedido(e, ativacao);
    await funcaoDaBebida(e.tenantId, false);
    await executar(e);
    const recusada = await pedidoDe(ativacao);
    expect(recusada.status).toBe('falhou');
    expect(recusada.status_reason).toContain('O anúncio de bebida foi desligado');
    expect(recusada.status_reason).toContain('A campanha continua pausada.');
    expect(meta.objetos.get(criada.meta_campaign_id!)?.status).toBe('PAUSED');
    await funcaoDaBebida(e.tenantId, true);

    // O caminho fechado depois do pedido de criar: a campanha não nasce, e nada vai à Meta.
    const outra = await pedirCampanha(e, { media_id: foto.id, name: 'Chope · fim de ano' });
    expect(outra.status, JSON.stringify(outra.body)).toBe(201);
    await caminhoDaMarca(e, false);
    await aprovarPedido(e, outra.body.action_id as string);
    await executar(e);
    const naoCriada = await linhaDe(outra.body.id as string);
    expect(naoCriada.status).toBe('nao_criada');
    expect(naoCriada.error).toContain('O anúncio de bebida foi desligado');
    expect(naoCriada.error).toContain('nada foi criado na Meta');
    expect(daCampanha(outra.body.id as string, 'campaigns')).toEqual([]);
    expect(armazem.objetos.has(chaveDaFotoComFaixa(e.tenantId, e.brandId, outra.body.id as string))).toBe(false);
    expect(meta.defeitos).toEqual([]);
  }, 180_000);
});
