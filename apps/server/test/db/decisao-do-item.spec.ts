import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { ContentPlanPiecesResponse, type ContentPlanItem } from '@liame/contracts';
import { createDatabase, type Database, runMigrations, withTenant } from '@liame/database';
import { MockLanguageModelV4 } from 'ai/test';
import { type SQL, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BudgetService } from '../../src/actions/budget.service.js';
import { CONNECTORS } from '../../src/actions/connectors.js';
import { type DependenciasDoPost, postNaPaginaConnector, postNoInstagramConnector } from '../../src/actions/post-publicacao.js';
import { AiGateway } from '../../src/ai/gateway.js';
import { ModelosIa } from '../../src/ai/modelos.js';
import { naTransacaoDaEmpresa } from '../../src/ai/na-empresa.js';
import { currentStep, totpCode } from '../../src/auth/totp.js';
import { loadConfig } from '../../src/config.js';
import { ClienteConector } from '../../src/connectors/cliente-http.js';
import { versaoRegistrada } from '../../src/connectors/tipos.js';
import { diaNoFuso, instanteLocal, somarDias } from '../../src/conteudo/pecas.js';
import { MOTIVO_SEM_DECISAO } from '../../src/conteudo/plano-de-conteudo.service.js';
import { currentTx } from '../../src/context/request-context.js';
import { FlagService } from '../../src/flags/flag.service.js';
import { postDoGrupo, postQueConta } from '../../src/fotos/biblioteca.js';
import { ARMAZEM_DE_IMAGENS, type ArmazemNaMemoria } from '../../src/imagens/armazem.js';
import { KillSwitchService } from '../../src/kill-switch/kill-switch.service.js';
import { PostsService } from '../../src/posts/posts.service.js';
import { VaultService } from '../../src/vault/vault.service.js';
import { ActionExecutor } from '../../src/worker/action-executor.js';
import { PecasDaSemanaLoop } from '../../src/worker/pecas-da-semana-loop.js';
import { PecasDaSemanaService } from '../../src/worker/pecas-da-semana.service.js';
import { enableMfa, ownerQuery, PASSWORD, resetIpRateLimits, startApi, TERMOS, type TestApi, tokenFrom, uniqueEmail } from '../helpers/api.js';
import * as ia from '../helpers/ia.js';
import { ligarFlagDaEmpresa } from '../helpers/meta-de-mentira.js';
import { type EmpresaComCanais, empresaComCanais, fotoGuardada, lojaComCardapio, videoGuardado } from '../helpers/posts-semeados.js';
import { APP_URL, hasDb, OWNER_URL } from './env.js';

// PC14, parte 1 (`plano-conteudo.md` §18.6 e §18.7; migration 0193): a decisão de cada item do plano, contra o Postgres e
// com o modelo de IA simulado (nenhum fornecedor é chamado, a Meta não é chamada). O que se prova:
//   - a função `criacao_ia` desligada: as rotas novas dão 409 e o motivo da recusa vale assim mesmo;
//   - aceitar e desfazer (um e vários), "Aceitar todos" numa instrução (só a peça pronta e sem decisão), a troca que volta o
//     item para sem decisão, o hash que o aceite não muda, outra empresa, a permissão e o estado errado;
//   - o "Aprovar e agendar" só com o item aceito ou editado (o sem decisão volta no 409 com o motivo);
//   - recusar com o motivo (o código, o texto aparado, a trilha sem o texto, o voltar que devolve a decisão de antes);
//   - a edição: cada conferência barrando sem salvar nada (422 campo a campo), o caminho feliz de cada grupo, a peça com o
//     texto da pessoa sem chamar o modelo, o item agendado que perde a aprovação sem publicar, a Meta que já recebeu, a
//     corrida de duas edições e a repetição;
//   - o produto com o nome das vendas na conferência antes de publicar; as regras novas da 0193;
//   - o post encerrado em Aprovações que deixa de prender a foto e a hora (ERR-280), e o plano da R4 com essa regra, no custo
//     da condição de antes (ERR-282).
// O relógio das peças é o da PC13 (a quinta-feira que vem às 10h no fuso da loja); as rotas usam o relógio de verdade, e os
// dias do plano ficam todos depois dele.

const SP = 'America/Sao_Paulo';
const HOJE = diaNoFuso(new Date(), SP);
const diaDaSemana = new Date(`${HOJE}T12:00:00Z`).getUTCDay();
const QUINTA = somarDias(HOJE, (4 - diaDaSemana + 7) % 7 || 7);
const AGORA = instanteLocal(QUINTA, '10:00', SP);
const SEG = somarDias(QUINTA, 4);
const dia = (n: number) => somarDias(SEG, n);
const as = (d: string, hora: string) => instanteLocal(d, hora, SP);
const depois = (minutos: number) => new Date(AGORA.getTime() + minutos * 60_000);

const IG = 'Bateu a fome? Sai quentinho da chapa. 🍔\nPassa aqui no Centro.';
const FB = 'Bateu a fome? Sai quentinho da chapa.\nPassa aqui no Centro.';
const CHAVES = ['plano_conteudo', 'ia', 'stories', 'videos', 'criacao_ia'] as const;
type Chave = (typeof CHAVES)[number];
/** O mix com folga: a R3 conta o plano inteiro, e a edição só fica de fora pelo que o teste quer provar. */
const MIX = { reels: 2, carrossel: 2, foto: 6, story: 2 };

type Linha = {
  status: string;
  decision: string | null;
  decision_before: string | null;
  removal_reason: string | null;
  removal_note: string | null;
  person_text: string | null;
  cover_photo_id: string | null;
  cover_offset_ms: number | null;
  day: string;
  time: string;
  format: string;
  photo_id: string | null;
  piece_status: string | null;
  post_id: string | null;
  piece_approved_at: Date | null;
};

describe.skipIf(!hasDb)('a decisão de cada item (PC14): aceitar, "Aceitar todos", recusar com o motivo e editar à mão', () => {
  let api: TestApi;
  let database: Database;
  let armazem: ArmazemNaMemoria;
  let modelos: ia.ModelosDeTeste;
  let rota: { provider: string; model: string };
  let loop: PecasDaSemanaLoop;
  let executor: ActionExecutor;
  let produtosAVenda: ReadonlySet<string> | null = null;

  const simulado = new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify({
            foto: 'F1',
            sem_foto: '',
            textos: [
              { canal: 'instagram', texto: IG },
              { canal: 'facebook', texto: FB },
            ],
          }),
        },
      ],
      finishReason: { unified: 'stop' as const, raw: undefined },
      usage: ia.uso(1500, 200),
      warnings: [],
    }),
  });

  beforeAll(async () => {
    await runMigrations({ connectionString: OWNER_URL, dir: resolve(process.cwd(), '../../packages/database/migrations') });
    api = await startApi();
    await resetIpRateLimits();
    database = createDatabase({ connectionString: APP_URL, max: 8, applicationName: 'liame-test' });
    const flags = api.app.get(FlagService);
    armazem = api.app.get(ARMAZEM_DE_IMAGENS);
    modelos = new ia.ModelosDeTeste(loadConfig());
    api.app.get(ModelosIa).modelo = (provider, model) => modelos.modelo(provider, model);
    rota = await ia.rotaCompartilhada(modelos, 'social_post', simulado);
    loop = new PecasDaSemanaLoop(database, new PecasDaSemanaService(database, flags, api.app.get(AiGateway), api.app.get(PostsService)));
    executor = new ActionExecutor(database, api.app.get(BudgetService), api.app.get(KillSwitchService), flags);
    const vault = api.app.get(VaultService);
    const deps: DependenciasDoPost = {
      lerSegredo: (tx, id) => vault.readSecret(tx, id),
      cliente: () => new ClienteConector(database.db, { enderecos: { meta_ads: ['http://127.0.0.1:9'] }, tentativas: 1, balde: { capacidade: 10, porSegundo: 1 } }),
      graphUrl: 'http://127.0.0.1:9',
      appSecret: null,
      versao: (capacidade) => versaoRegistrada(database.db, 'meta_ads', capacidade),
      armazem,
      produtosAVenda: async () => produtosAVenda,
    };
    postNoInstagramConnector.ligar(deps);
    postNaPaginaConnector.ligar(deps);
  }, 120_000);
  beforeEach(async () => {
    modelos.porChave.set(`${rota.provider}/${rota.model}`, simulado);
    simulado.doGenerateCalls.length = 0;
    produtosAVenda = null;
    await resetIpRateLimits();
  });
  afterAll(async () => {
    await api?.close();
    await database?.close();
  });

  // ---------------------------------------------------------------- ajudantes
  const dossie = {
    identity: { summary: 'Hamburgueria de bairro com smash feito na chapa', audience: 'Quem mora ou trabalha no Centro', differentiator: 'Pão feito na casa todo dia', since: '2019' },
    voice: { traits: ['Direta'], rules: ['Frases curtas.'], do_example: 'Bateu a fome? O smash sai da chapa rapidinho.', dont_example: '' },
    products: { items: ['Smash Clássico R$ 29,90'] },
    offers: { items: [] },
    forbidden: { items: [] },
    competitors: { items: [] },
    region: { area: 'Centro e Lapa', pickup: true },
  };
  async function foto(e: EmpresaComCanais, produto: string, descricao = ''): Promise<string> {
    const f = await fotoGuardada(e, armazem, { largura: 1080, altura: 1080 });
    await ownerQuery(`update liame.brand_photo set product = $2, description = $3 where id = $1`, [f.id, produto, descricao]);
    return f.id;
  }
  async function empresa(nome: string, chaves: readonly Chave[] = CHAVES): Promise<EmpresaComCanais> {
    const e = await empresaComCanais(api, nome);
    await ownerQuery(`update liame.organization set timezone = $2 where id = $1`, [e.tenantId, SP]);
    const salvo = await api.call('PUT', '/v1/brand-dossier', { cookie: e.cookie, body: { brand_id: e.brandId, base_version: 0, content: dossie } });
    expect(salvo.status, JSON.stringify(salvo.body)).toBe(200);
    for (const flag of chaves) await ligarFlagDaEmpresa(api, flag, e.tenantId, true);
    return e;
  }
  async function membro(e: EmpresaComCanais, role: string): Promise<string> {
    const email = uniqueEmail(role);
    expect((await api.call('POST', '/v1/invitations', { cookie: e.cookie, body: { email, role } })).status).toBe(201);
    const s = await api.call('POST', '/v1/invitations/signup', { body: { token: tokenFrom(api.mailer, email), name: `Pessoa ${role}`, password: PASSWORD, terms_version: TERMOS } });
    if (!s.cookie) throw new Error(`convite não aceito: ${s.status} ${JSON.stringify(s.body)}`);
    await enableMfa(api, s.cookie);
    return s.cookie;
  }
  type ItemDoTeste = { day: string; time?: string; format: 'foto' | 'carrossel' | 'reels' | 'story'; foto?: string; idea?: string };
  /** O calendário proposto, como o Estrategista grava; `de`: o primeiro dia (por padrão, a segunda depois da quinta). */
  async function proposto(e: EmpresaComCanais, itens: ItemDoTeste[], de = SEG): Promise<{ id: string; itens: string[] }> {
    const id = randomUUID();
    await ownerQuery(
      `insert into liame.content_plan (id, tenant_id, brand_id, status, from_day, to_day, objective, channels, mix, created_by, summary)
       values ($1, $2, $3, 'proposto', $4::date, $5::date, 'engajamento', '["instagram", "pagina"]'::jsonb, $6::jsonb, $7, 'Plano do teste.')`,
      [id, e.tenantId, e.brandId, de, dia(13), JSON.stringify(MIX), e.userId],
    );
    const ids: string[] = [];
    for (const [n, i] of itens.entries()) {
      const itemId = randomUUID();
      ids.push(itemId);
      const produzir = i.foto ? null : JSON.stringify({ what: 'A foto do dia', format: i.format === 'reels' ? 'video' : 'foto', due: somarDias(i.day, -1) });
      await ownerQuery(
        `insert into liame.content_plan_item (id, tenant_id, plan_id, position, day, time_local, format, pillar, metric, photo_id, photo_to_produce, idea, why, status, checks)
         values ($1, $2, $3, $4, $5::date, $6::time, $7, 'produto', 'salvos', $8, $9::jsonb, $10, 'O objetivo pede salvos.', 'proposto', '[]'::jsonb)`,
        [itemId, e.tenantId, id, n, i.day, i.time ?? '18:00', i.format, i.foto ?? null, produzir, i.idea ?? `A ideia ${n}`],
      );
    }
    return { id, itens: ids };
  }
  const linha = async (itemId: string) =>
    (
      await ownerQuery<Linha>(
        `select status, decision, decision_before, removal_reason, removal_note, person_text, cover_photo_id, cover_offset_ms, to_char(day, 'YYYY-MM-DD') as day,
                to_char(time_local, 'HH24:MI') as time, format, photo_id, piece_status, post_id, piece_approved_at
           from liame.content_plan_item where id = $1`,
        [itemId],
      )
    )[0]!;
  const pecas = async (planId: string) => (await ownerQuery<{ piece_status: string | null }>(`select piece_status from liame.content_plan_item where plan_id = $1 order by day, time_local, position`, [planId])).map((p) => p.piece_status);
  const abrir = (e: EmpresaComCanais, agora: Date) => loop.abrir(200, agora, { tenantIds: [e.tenantId] });
  const rodar = (e: EmpresaComCanais, agora: Date) => loop.executarLote(10, { tenantIds: [e.tenantId] }, agora);
  const pedidoDoItem = async (itemId: string) =>
    (
      await ownerQuery<{ id: string; status: string; status_reason: string | null; plan_hash: string; post_id: string }>(
        `select a.id, a.status, a.status_reason, a.plan_hash, p.id as post_id
           from liame.content_plan_item i join liame.social_post p on p.id = i.post_id join liame.action_request a on a.id = p.action_id where i.id = $1`,
        [itemId],
      )
    )[0]!;
  const pedido = async (id: string) => (await ownerQuery<{ status: string; status_reason: string | null }>(`select status, status_reason from liame.action_request where id = $1`, [id]))[0]!;
  async function codigo(e: EmpresaComCanais): Promise<string> {
    await ownerQuery(`update liame.app_user set totp_last_step = null where id = $1`, [e.userId]);
    await ownerQuery(`delete from liame.rate_limit where key = $1`, [`segundo-fator:${e.userId}`]);
    return totpCode(e.secret, currentStep());
  }
  const caminho = (planId: string, resto: string) => `/v1/content/plans/${planId}/${resto}`;
  const enviar = (cookie: string, url: string, body?: unknown) => api.call('POST', url, body === undefined ? { cookie } : { cookie, body });
  const detalhe = async (e: EmpresaComCanais, planId: string) => {
    const r = await api.call('GET', `/v1/content/plans/${planId}`, { cookie: e.cookie });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body as { content_hash: string; creation_ai?: boolean; items: ContentPlanItem[] };
  };
  const doItem = (corpo: { items: ContentPlanItem[] }, itemId: string) => corpo.items.find((i) => i.id === itemId)!;
  const editar = (cookie: string, planId: string, itemId: string, body: unknown) => enviar(cookie, caminho(planId, `items/${itemId}/edit`), body);
  const aprovarEAgendar = (cookie: string, planId: string, body: unknown) => enviar(cookie, caminho(planId, 'approve-and-schedule'), body);
  const comHash = async (itens: string[]) => Promise.all(itens.map(async (item) => ({ item_id: item, plan_hash: (await pedidoDoItem(item)).plan_hash })));
  async function aceitar(cookie: string, planId: string, itens: string[]): Promise<void> {
    for (const item of itens) {
      const r = await enviar(cookie, caminho(planId, `items/${item}/accept`));
      expect(r.status, JSON.stringify(r.body)).toBe(200);
    }
  }
  const trilha = (e: EmpresaComCanais, acao: string) =>
    ownerQuery<{ after: Record<string, unknown> }>(`select "after" from liame.audit_event where tenant_id = $1 and action = $2 order by chain_seq`, [e.tenantId, `plano_conteudo.${acao}`]);
  const textoDosCanais = async (postId: string) =>
    (await ownerQuery<{ channel: string; body: string }>(`select channel, body from liame.social_post_channel where post_id = $1 order by channel`, [postId])).map((c) => [c.channel, c.body]);

  // ---------------------------------------------------------------- a função desligada

  it('a função desligada: as rotas novas dão 409 sem mudar nada, e o motivo da recusa vale assim mesmo', async () => {
    const e = await empresa('Brasa Decisão Desligada', ['plano_conteudo', 'ia', 'stories', 'videos']);
    const { id, itens } = await proposto(e, [
      { day: dia(1), format: 'foto', foto: await foto(e, 'Batata Rústica', 'A porção') },
      { day: dia(2), format: 'foto', foto: await foto(e, 'Smash Clássico', 'O smash') },
    ]);
    const d = await detalhe(e, id);
    expect(d.creation_ai).toBe(false);
    for (const [resto, body] of [
      [`items/${itens[0]}/accept`, undefined],
      [`items/${itens[0]}/unaccept`, undefined],
      ['items/accept-all', undefined],
      ['items/unaccept', { item_ids: [itens[0]] }],
      [`items/${itens[0]}/edit`, { content_hash: d.content_hash, time: '12:00' }],
    ] as const) {
      const r = await enviar(e.cookie, caminho(id, resto), body);
      expect([r.status, r.body.code], resto).toEqual([409, 'funcao-desligada']);
    }
    expect(await linha(itens[0]!)).toMatchObject({ decision: null, time: '18:00' });

    // Tirar com o motivo, com a função desligada: o código e o texto aparado ficam no item; voltar apaga os dois.
    const tirado = await enviar(e.cookie, caminho(id, `items/${itens[1]}/remove`), { reason: 'nao_quero_este_produto_agora', note: '  Acabou o pão.  ' });
    expect(tirado.status, JSON.stringify(tirado.body)).toBe(200);
    expect(doItem(tirado.body, itens[1]!)).toMatchObject({ status: 'tirado', decision: null, removal: { reason: 'nao_quero_este_produto_agora', note: 'Acabou o pão.' } });
    const voltou = await enviar(e.cookie, caminho(id, `items/${itens[1]}/restore`));
    expect(voltou.status).toBe(200);
    expect(doItem(voltou.body, itens[1]!)).toMatchObject({ status: 'proposto', decision: null, removal: null });
    expect(await linha(itens[1]!)).toMatchObject({ removal_reason: null, removal_note: null, decision_before: null });
  }, 120_000);

  // ---------------------------------------------------------------- aceitar e desfazer

  it('aceitar e desfazer (um e vários), "Aceitar todos" numa instrução, a troca que volta para sem decisão; o hash, outra empresa, a permissão e o estado', async () => {
    const e = await empresa('Brasa Decisão Aceitar');
    const f = [await foto(e, 'Batata Rústica', 'A porção'), await foto(e, 'Smash Clássico', 'O smash'), await foto(e, 'Milk-shake', 'O shake'), await foto(e, 'Balcão', 'O balcão')];
    const { id, itens } = await proposto(e, [
      { day: dia(1), format: 'foto', foto: f[0] },
      { day: dia(2), format: 'foto', foto: f[1] },
      { day: dia(3), format: 'foto', idea: 'Os anéis de cebola' },
      { day: dia(4), format: 'foto', foto: f[2] },
    ]);
    await abrir(e, AGORA);
    await rodar(e, AGORA);
    expect(await pecas(id)).toEqual(['pronta', 'pronta', 'esperando_foto', 'pronta']);
    const antes = await detalhe(e, id);
    expect(antes.creation_ai).toBe(true);
    expect(antes.items.map((i) => i.decision)).toEqual([null, null, null, null]);

    // A peça que espera o material não se aceita.
    const espera = await enviar(e.cookie, caminho(id, `items/${itens[2]}/accept`));
    expect([espera.status, espera.body.code]).toEqual([409, 'peca-nao-pronta']);
    // Aceitar: a decisão no detalhe, sem mudar o hash do calendário; de novo, fica como está.
    const aceito = await enviar(e.cookie, caminho(id, `items/${itens[0]}/accept`));
    expect(aceito.status, JSON.stringify(aceito.body)).toBe(200);
    expect(doItem(aceito.body, itens[0]!).decision).toBe('aceito');
    expect(aceito.body.content_hash).toBe(antes.content_hash);
    expect((await enviar(e.cookie, caminho(id, `items/${itens[0]}/accept`))).status).toBe(200);
    expect((await linha(itens[0]!)).decision).toBe('aceito');
    // Desfazer: volta para sem decisão; desfazer o sem decisão não muda nada.
    const desfeito = await enviar(e.cookie, caminho(id, `items/${itens[0]}/unaccept`));
    expect(doItem(desfeito.body, itens[0]!).decision).toBeNull();
    expect((await enviar(e.cookie, caminho(id, `items/${itens[1]}/unaccept`))).status).toBe(200);

    // "Aceitar todos": os três com a peça pronta, de uma vez; o que espera o material fica de fora; de novo, nenhum.
    const todos = await enviar(e.cookie, caminho(id, 'items/accept-all'));
    expect(todos.status, JSON.stringify(todos.body)).toBe(200);
    expect(todos.body.items).toEqual([itens[0], itens[1], itens[3]].sort());
    expect(todos.body.detail.items.map((i: ContentPlanItem) => i.decision)).toEqual(['aceito', 'aceito', null, 'aceito']);
    expect((await trilha(e, 'aceitar_todos'))[0]!.after).toMatchObject({ aceitos: 3, itens: [itens[0], itens[1], itens[3]].sort() });
    expect((await enviar(e.cookie, caminho(id, 'items/accept-all'))).body.items).toEqual([]);
    // Desfazer vários (os ids do "Aceitar todos"): só os aceitos deste plano; o repetido e o vazio, 400.
    expect((await enviar(e.cookie, caminho(id, 'items/unaccept'), { item_ids: [itens[0], itens[0]] })).body.code).toBe('lote-repetido');
    expect((await enviar(e.cookie, caminho(id, 'items/unaccept'), { item_ids: [] })).status).toBe(400);
    const varios = await enviar(e.cookie, caminho(id, 'items/unaccept'), { item_ids: [itens[0], itens[1], itens[2], randomUUID()] });
    expect(varios.status, JSON.stringify(varios.body)).toBe(200);
    expect(varios.body.items).toEqual([itens[0], itens[1]].sort());
    expect(varios.body.detail.items.map((i: ContentPlanItem) => i.decision)).toEqual([null, null, null, 'aceito']);

    // Trocar volta o item para sem decisão: a pessoa vê a peça nova antes de aceitar.
    const alternativa = { pillar: 'produto', metric: 'salvos', photo_id: f[3], photo_to_produce: null, idea: 'O balcão de manhã', cta: null, product_code: null, date_ref: null, why: 'Outro ângulo.', trial_reel: false, checks: [] };
    await ownerQuery(`update liame.content_plan_item set alternatives_status = 'pronto', alternatives = $2::jsonb, alternatives_requested_at = now() where id = $1`, [itens[3], JSON.stringify([alternativa])]);
    const trocado = await enviar(e.cookie, caminho(id, `items/${itens[3]}/swap`), { alternative: 0 });
    expect(trocado.status, JSON.stringify(trocado.body)).toBe(200);
    expect(doItem(trocado.body, itens[3]!)).toMatchObject({ status: 'trocado', decision: null });

    // Outra empresa não acha o plano; quem só vê relatórios não decide; o item tirado e o plano recusado.
    const outra = await empresa('Brasa Decisão Outra');
    for (const resto of [`items/${itens[0]}/accept`, 'items/accept-all']) {
      const r = await enviar(outra.cookie, caminho(id, resto));
      expect([r.status, r.body.code], resto).toEqual([404, 'nao-encontrado']);
    }
    const relatorios = await membro(e, 'so_relatorios');
    for (const [resto, body] of [
      [`items/${itens[0]}/accept`, undefined],
      [`items/${itens[0]}/unaccept`, undefined],
      ['items/accept-all', undefined],
      ['items/unaccept', { item_ids: [itens[0]] }],
      [`items/${itens[0]}/edit`, { content_hash: antes.content_hash, time: '12:00' }],
    ] as const) {
      expect((await enviar(relatorios, caminho(id, resto), body)).status, resto).toBe(403);
    }
    expect((await enviar(e.cookie, caminho(id, `items/${itens[0]}/remove`))).status).toBe(200);
    const fora = await enviar(e.cookie, caminho(id, `items/${itens[0]}/accept`));
    expect([fora.status, fora.body.code]).toEqual([409, 'item-fora']);
    expect((await enviar(e.cookie, caminho(id, 'reject'))).status).toBe(200);
    const recusado = await enviar(e.cookie, caminho(id, `items/${itens[1]}/accept`));
    expect([recusado.status, recusado.body.code]).toEqual([409, 'plano-nao-editavel']);
  }, 120_000);

  // ---------------------------------------------------------------- o "Aprovar e agendar" com a decisão

  it('"Aprovar e agendar" só leva o aceito e o editado: o sem decisão volta no 409 com o motivo; o agendado e o editado não desfazem', async () => {
    const e = await empresa('Brasa Decisão Aprovar');
    const f = [await foto(e, 'Batata Rústica', 'A porção'), await foto(e, 'Smash Clássico', 'O smash'), await foto(e, 'Milk-shake', 'O shake')];
    const { id, itens } = await proposto(e, [
      { day: dia(1), format: 'foto', foto: f[0] },
      { day: dia(2), format: 'foto', foto: f[1] },
      { day: dia(3), format: 'foto', foto: f[2] },
    ]);
    await abrir(e, AGORA);
    await rodar(e, AGORA);
    await aceitar(e.cookie, id, [itens[0]!]);

    // O sem decisão: 409 com o motivo no caminho dele, nada agendado, o calendário continua proposto.
    const semDecisao = await aprovarEAgendar(e.cookie, id, { items: await comHash([itens[0]!, itens[1]!]), code: await codigo(e) });
    expect([semDecisao.status, semDecisao.body.code]).toEqual([409, 'itens-recusados']);
    expect(semDecisao.body.errors).toEqual([{ path: 'items.1', message: MOTIVO_SEM_DECISAO }]);
    expect((await pedidoDoItem(itens[0]!)).status).toBe('aguardando_aprovacao');
    expect((await ownerQuery<{ status: string }>(`select status from liame.content_plan where id = $1`, [id]))[0]!.status).toBe('proposto');

    // O editado entra: a hora do segundo muda (a peça é refeita) e, pronta de novo, os dois se agendam.
    const editado = await editar(e.cookie, id, itens[1]!, { content_hash: (await detalhe(e, id)).content_hash, time: '12:00' });
    expect(editado.status, JSON.stringify(editado.body)).toBe(200);
    expect(editado.body).toMatchObject({ changed: true, piece: 'refeita', unscheduled: false });
    expect(doItem(editado.body.detail, itens[1]!).decision).toBe('editado');
    await rodar(e, depois(30));
    const ok = await aprovarEAgendar(e.cookie, id, { items: await comHash([itens[0]!, itens[1]!]), code: await codigo(e) });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body).toMatchObject({ plan_status: 'aprovado', scheduled: [itens[0], itens[1]] });

    // O agendado não desfaz o aceite (nem no desfazer de vários); o editado não volta pelo "Desfazer".
    const agendado = await enviar(e.cookie, caminho(id, `items/${itens[0]}/unaccept`));
    expect([agendado.status, agendado.body.code]).toEqual([409, 'item-agendado']);
    expect((await enviar(e.cookie, caminho(id, 'items/unaccept'), { item_ids: [itens[0]] })).body.items).toEqual([]);
    const edicao = await enviar(e.cookie, caminho(id, `items/${itens[1]}/unaccept`));
    expect([edicao.status, edicao.body.code]).toEqual([409, 'edicao-nao-desfaz']);
    // No calendário aprovado, "Aceitar todos" pega só o que ainda não foi agendado.
    expect((await enviar(e.cookie, caminho(id, 'items/accept-all'))).body.items).toEqual([itens[2]]);
  }, 120_000);

  // ---------------------------------------------------------------- recusar com o motivo

  it('recusar com o motivo: o código e o texto aparado, a trilha sem o texto, o voltar (o aceito sem decisão, o editado editado) e o corpo inválido', async () => {
    const e = await empresa('Brasa Decisão Motivo');
    const f = [await foto(e, 'Batata Rústica', 'A porção'), await foto(e, 'Smash Clássico', 'O smash'), await foto(e, 'Milk-shake', 'O shake')];
    const { id, itens } = await proposto(e, [
      { day: dia(1), format: 'foto', foto: f[0] },
      { day: dia(2), format: 'foto', foto: f[1] },
      { day: dia(3), format: 'foto', foto: f[2] },
    ]);
    await abrir(e, AGORA);
    await rodar(e, AGORA);
    await aceitar(e.cookie, id, [itens[0]!]);
    const p0 = await pedidoDoItem(itens[0]!);

    const tirado = await enviar(e.cookie, caminho(id, `items/${itens[0]}/remove`), { reason: 'imagem_nao_ficou_boa', note: '  A foto saiu escura.  ' });
    expect(tirado.status, JSON.stringify(tirado.body)).toBe(200);
    expect(doItem(tirado.body, itens[0]!)).toMatchObject({ status: 'tirado', decision: null, removal: { reason: 'imagem_nao_ficou_boa', note: 'A foto saiu escura.' } });
    expect(await linha(itens[0]!)).toMatchObject({ decision_before: 'aceito', removal_note: 'A foto saiu escura.' });
    expect(await pedido(p0.id)).toMatchObject({ status: 'cancelada', status_reason: expect.stringContaining('item_tirado') });
    // O post da peça tirada não sai mais: os canais deixam de esperar (ERR-278).
    expect((await textoDosCanais(p0.post_id)).length).toBe(2);
    expect(await ownerQuery<{ status: string }>(`select distinct status from liame.social_post_channel where post_id = $1`, [p0.post_id])).toEqual([{ status: 'cancelado' }]);
    // Na trilha, o código e se houve texto; nunca o texto.
    const t = (await trilha(e, 'tirar_item')).at(-1)!.after;
    expect(t).toMatchObject({ removal_reason: 'imagem_nao_ficou_boa', removal_note: true });
    expect(JSON.stringify(t)).not.toContain('escura');

    // Voltar apaga o motivo e refaz a peça: o aceite valia para a peça que saiu, então o item volta sem decisão (PC14, parte 2).
    const voltou = await enviar(e.cookie, caminho(id, `items/${itens[0]}/restore`));
    expect(doItem(voltou.body, itens[0]!)).toMatchObject({ status: 'proposto', decision: null, removal: null });
    expect(await linha(itens[0]!)).toMatchObject({ decision_before: null, removal_reason: null, removal_note: null, piece_status: 'esperando', post_id: null });

    // O editado volta editado: a peça é montada de novo com o texto da pessoa, que fica no item.
    const escrito = 'Bateu a fome? O smash sai quentinho da chapa.';
    const editado = await editar(e.cookie, id, itens[1]!, { content_hash: (await detalhe(e, id)).content_hash, text: escrito });
    expect(editado.status, JSON.stringify(editado.body)).toBe(200);
    // Sem corpo, como sempre; só o texto, sem o código; o texto vazio vale como sem texto.
    const semCorpo = await enviar(e.cookie, caminho(id, `items/${itens[1]}/remove`));
    expect(doItem(semCorpo.body, itens[1]!)).toMatchObject({ status: 'tirado', removal: null });
    expect(await linha(itens[1]!)).toMatchObject({ decision: null, decision_before: 'editado' });
    const voltouEditado = await enviar(e.cookie, caminho(id, `items/${itens[1]}/restore`));
    expect(doItem(voltouEditado.body, itens[1]!)).toMatchObject({ status: 'proposto', decision: 'editado', text_by_person: true });
    expect(await linha(itens[1]!)).toMatchObject({ decision: 'editado', decision_before: null, person_text: escrito, piece_status: 'esperando' });
    await enviar(e.cookie, caminho(id, `items/${itens[1]}/remove`));
    const soTexto = await enviar(e.cookie, caminho(id, `items/${itens[2]}/remove`), { note: 'Prefiro outro dia.' });
    expect(doItem(soTexto.body, itens[2]!).removal).toEqual({ reason: null, note: 'Prefiro outro dia.' });
    await enviar(e.cookie, caminho(id, `items/${itens[2]}/restore`));
    const vazio = await enviar(e.cookie, caminho(id, `items/${itens[2]}/remove`), { reason: 'outro_motivo', note: '   ' });
    expect(doItem(vazio.body, itens[2]!).removal).toEqual({ reason: 'outro_motivo', note: null });
    await enviar(e.cookie, caminho(id, `items/${itens[2]}/restore`));

    // O corpo inválido: 400, e o item continua no calendário.
    for (const corpo of [{ note: 'a'.repeat(301) }, { reason: 'feio' }, { reason: 'outro_motivo', extra: 1 }, { note: 7 }]) {
      expect((await enviar(e.cookie, caminho(id, `items/${itens[2]}/remove`), corpo)).status, JSON.stringify(corpo)).toBe(400);
    }
    expect((await linha(itens[2]!)).status).toBe('proposto');
    // 300 letras com acento cabem.
    expect((await enviar(e.cookie, caminho(id, `items/${itens[2]}/remove`), { reason: 'outro_motivo', note: 'é'.repeat(300) })).status).toBe(200);
  }, 120_000);

  // ---------------------------------------------------------------- a edição barrada

  it('editar: cada conferência barra sem salvar nada (422 campo a campo); o hash que mudou e o corpo inválido', async () => {
    const e = await empresa('Brasa Decisão Barra');
    const f = [await foto(e, 'Batata Rústica', 'A porção'), await foto(e, 'Smash Clássico', 'O smash'), await foto(e, 'Milk-shake', 'O shake'), await foto(e, 'Balcão', 'O balcão')];
    const { id, itens } = await proposto(e, [
      { day: dia(1), format: 'foto', foto: f[0] },
      { day: dia(2), format: 'foto', foto: f[1] },
      { day: dia(3), format: 'foto', foto: f[2] },
    ]);
    await abrir(e, AGORA);
    await rodar(e, AGORA);
    const h = (await detalhe(e, id)).content_hash;
    const alvo = itens[0]!;
    const antes = await linha(alvo);
    const p0 = await pedidoDoItem(alvo);
    const barrou = async (body: Record<string, unknown>, campos: string[]) => {
      const r = await editar(e.cookie, id, alvo, { content_hash: h, ...body });
      expect([r.status, r.body.code], JSON.stringify(r.body)).toEqual([422, 'edicao-barrada']);
      expect(r.body.detail).toContain('nada foi salvo');
      expect(r.body.errors.map((x: { path: string }) => x.path), JSON.stringify(r.body.errors)).toEqual(expect.arrayContaining(campos));
      expect(await linha(alvo)).toEqual(antes);
      expect((await pedido(p0.id)).status).toBe('aguardando_aprovacao');
      return r.body.errors as Array<{ path: string; message: string }>;
    };
    // O dia fora do período do plano.
    await barrou({ day: somarDias(SEG, -1) }, ['day']);
    await barrou({ day: dia(14) }, ['day']);
    // R1: fora da janela; R2: a menos de 3 horas de outro post do feed.
    expect((await barrou({ time: '23:00' }, ['time'])).some((x) => x.message.startsWith('R1'))).toBe(true);
    expect((await barrou({ day: dia(2), time: '19:00' }, ['time'])).some((x) => x.message.startsWith('R2'))).toBe(true);
    // R4: a foto do item do dia seguinte; a mídia que não é desta marca.
    expect((await barrou({ photo_id: f[1] }, ['photo_id'])).some((x) => x.message.startsWith('R4'))).toBe(true);
    await barrou({ photo_id: randomUUID() }, ['photo_id']);
    // R8: o Reels pede um vídeo; o Story com a função desligada; o Story não leva texto.
    expect((await barrou({ format: 'reels' }, ['format'])).some((x) => x.message.includes('R8'))).toBe(true);
    await ligarFlagDaEmpresa(api, 'stories', e.tenantId, false);
    await barrou({ format: 'story' }, ['format']);
    await ligarFlagDaEmpresa(api, 'stories', e.tenantId, true);
    await barrou({ format: 'story', text: 'Bateu a fome?' }, ['format']);
    // O texto: hashtags demais, o endereço escrito, o valor que não está no item.
    await barrou({ text: 'Smash na chapa #a #b #c #d #e #f' }, ['hashtags']);
    expect((await barrou({ text: 'Peça em www.exemplo.com.br' }, ['text']))[0]!.message).toContain('as regras do post');
    // O número barrado diz qual é e de onde o preço vem, uma vez só (as duas regras que o pegam viram uma frase; PC14, parte 2).
    const preco = (await barrou({ text: 'Só hoje por R$ 9,90.' }, ['text'])).map((x) => x.message);
    expect(preco.filter((m) => m.includes('9,90'))).toEqual([
      'O texto traz "R$ 9,90", um preço que não está no item nem em Minha marca. O preço vem do cardápio, em Minha marca (Produtos e Ofertas): escreva o valor de lá ou tire o número.',
    ]);
    expect(preco.join(' ')).not.toMatch(/valor_fora|numero_fora/);
    // A capa fora do Reels; várias recusas de uma vez, campo a campo.
    await barrou({ cover_photo_id: f[3] }, ['cover_photo_id']);
    await barrou({ day: dia(14), text: 'Peça em www.exemplo.com.br', cover_offset_ms: 1000 }, ['day', 'text', 'cover_offset_ms']);

    // O hash que mudou: 409, nada salvo.
    const mudou = await editar(e.cookie, id, alvo, { content_hash: 'f'.repeat(64), time: '12:00' });
    expect([mudou.status, mudou.body.code]).toEqual([409, 'plano-mudou']);
    expect(await linha(alvo)).toEqual(antes);
    // O corpo inválido: 400.
    for (const corpo of [
      { time: '12:00' },
      { content_hash: h, time: '25:00' },
      { content_hash: h, hashtags: ['smash'] },
      { content_hash: h, hashtags: ['#a', '#b', '#c', '#d', '#e', '#f'] },
      { content_hash: h, format: 'video' },
      { content_hash: h, text: '   ' },
      { content_hash: h, text: 'a'.repeat(2201) },
      { content_hash: h, cover_offset_ms: -1 },
      { content_hash: h, extra: true },
    ]) {
      expect((await editar(e.cookie, id, alvo, corpo)).status, JSON.stringify(corpo)).toBe(400);
    }
    expect(await linha(alvo)).toEqual(antes);

    // A hora que já passou (o plano que começou ontem; um calendário proposto por marca: o de cima sai antes).
    await ownerQuery(`update liame.content_plan set status = 'recusado' where id = $1`, [id]);
    const ontem = somarDias(HOJE, -1);
    const passado = await proposto(e, [{ day: dia(5), format: 'foto', foto: f[3] }], ontem);
    const r = await editar(e.cookie, passado.id, passado.itens[0]!, { content_hash: (await detalhe(e, passado.id)).content_hash, day: ontem, time: '12:00' });
    expect([r.status, r.body.code]).toEqual([422, 'edicao-barrada']);
    expect(r.body.errors).toEqual(expect.arrayContaining([{ path: 'day', message: 'A hora já passou: escolha um dia e uma hora depois de agora.' }]));
  }, 120_000);

  it('o post de uma pessoa recusado, cancelado, vencido ou que falhou em Aprovações não prende a foto (R4) nem a hora (R2) do plano (ERR-280)', async () => {
    const e = await empresa('Brasa Decisão Post Encerrado');
    const f = [await foto(e, 'Batata Rústica', 'A porção'), await foto(e, 'Smash Clássico', 'O smash'), await foto(e, 'Balcão', 'O balcão')];
    const { id, itens } = await proposto(e, [
      { day: dia(1), format: 'foto', foto: f[0] },
      { day: dia(4), format: 'foto', foto: f[1] },
    ]);
    await abrir(e, AGORA);
    await rodar(e, AGORA);
    const alvo = itens[0]!;
    // O post de uma pessoa, fora do plano: a foto do balcão, no dia 2 ao meio-dia (o pedido espera em Aprovações).
    const daPessoa = async (): Promise<string> => {
      const r = await api.call('POST', '/v1/posts', {
        cookie: e.cookie,
        body: { brand_id: e.brandId, photo_id: f[2], publish_at: as(dia(2), '12:00').toISOString(), channels: [{ channel: 'instagram', text: 'O balcão de sempre.' }] },
      });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      return (await ownerQuery<{ action_id: string }>(`select action_id from liame.social_post where id = $1`, [r.body.id]))[0]!.action_id;
    };
    // O item vai para o dia 2, uma hora depois do post, com a mesma foto.
    const levar = async () => editar(e.cookie, id, alvo, { content_hash: (await detalhe(e, id)).content_hash, day: dia(2), time: '13:00', photo_id: f[2] });
    const canais = async (acao: string) =>
      (await ownerQuery<{ status: string }>(`select distinct c.status from liame.social_post_channel c join liame.social_post p on p.id = c.post_id where p.action_id = $1`, [acao])).map(
        (c) => c.status,
      );
    const encerrar: Array<[string, (acao: string) => Promise<void>]> = [
      [
        'recusado',
        async (acao) => {
          const [p] = await ownerQuery<{ plan_hash: string }>(`select plan_hash from liame.action_request where id = $1`, [acao]);
          const r = await api.call('POST', `/v1/actions/${acao}/reject`, { cookie: e.cookie, body: { plan_hash: p!.plan_hash, reason: 'Não quero este post' } });
          expect(r.status, JSON.stringify(r.body)).toBe(200);
        },
      ],
      [
        'cancelado',
        async (acao) => {
          const r = await api.call('POST', `/v1/actions/${acao}/cancel`, { cookie: e.cookie });
          expect(r.status, JSON.stringify(r.body)).toBe(200);
        },
      ],
      [
        'vencido',
        async (acao) => {
          await ownerQuery(`update liame.action_request set status = 'expirada' where id = $1`, [acao]);
        },
      ],
      [
        'falhou',
        async (acao) => {
          await ownerQuery(`update liame.action_request set status = 'falhou' where id = $1`, [acao]);
        },
      ],
    ];
    for (const [nome, fim] of encerrar) {
      const acao = await daPessoa();
      // Enquanto o pedido pode sair, o post conta: a foto descansa (R4) e o dia já tem o post do feed (R2).
      const presa = await levar();
      expect([nome, presa.status], JSON.stringify(presa.body)).toEqual([nome, 422]);
      const frases = (presa.body.errors as Array<{ path: string; message: string }>).map((x) => `${x.path} ${x.message}`);
      expect(frases.some((x) => x.startsWith('photo_id R4')), frases.join(' | ')).toBe(true);
      expect(frases.some((x) => x.startsWith('time R2')), frases.join(' | ')).toBe(true);
      // Encerrado em Aprovações, o canal fica `aguardando` (nada o muda), mas o post não sai mais: deixa de contar.
      await fim(acao);
      expect(await canais(acao)).toEqual(['aguardando']);
      const livre = await levar();
      expect([nome, livre.status], JSON.stringify(livre.body)).toEqual([nome, 200]);
      // De volta ao dia, à hora e à foto de antes, para a próxima situação.
      const volta = await editar(e.cookie, id, alvo, { content_hash: (await detalhe(e, id)).content_hash, day: dia(1), time: '18:00', photo_id: f[0] });
      expect([nome, volta.status], JSON.stringify(volta.body)).toEqual([nome, 200]);
    }
  }, 180_000);

  it('a regra do ERR-280 não muda o formato da R4 (ERR-282): o canal que conta vira junção, no custo da condição de antes', async () => {
    // A R4 de uma foto (a 1ª parte de `ultimoUsoDaR4`, uma vez por foto da marca no pedido do calendário), com `postQueConta`
    // e com a condição de antes da ERR-280 (só o canal e a situação), pelo papel da aplicação (a RLS ligada). Com o pedido em
    // Aprovações dentro do `exists` do canal, o Postgres deixava de trocá-lo por uma junção: o post × o canal ficava só no
    // filtro de um laço que lê os canais inteiros a cada post (160 vezes o custo; o CI do #645 passou dos 30 minutos).
    const e = await empresa('Brasa Decisão Plano da R4');
    const foto = sql`${randomUUID()}::uuid`;
    const deAntes = sql`exists (select 1 from liame.social_post_channel c where c.post_id = p.id and c.status in ('aguardando', 'publicando', 'publicado'))`;
    const plano = (conta: SQL) =>
      withTenant(database.db, e.tenantId, async (tx) => {
        const r = await tx.execute<{ 'QUERY PLAN': Array<{ Plan: { 'Total Cost': number } }> }>(
          sql`explain (format json) select max(p.publish_at) from liame.social_post p where ${postDoGrupo(sql`p`, foto)} and ${conta}`,
        );
        return { custo: r.rows[0]!['QUERY PLAN'][0]!.Plan['Total Cost'], texto: JSON.stringify(r.rows) };
      });
    const agora = await plano(postQueConta(sql`p`));
    const antes = await plano(deAntes);
    expect(agora.texto).not.toMatch(/"Join Filter":"[^"]*\.id = c\.post_id/);
    expect(agora.custo / antes.custo, `${agora.custo} contra ${antes.custo}`).toBeLessThan(2);
  });

  // ---------------------------------------------------------------- a edição que vale

  it('editar: o caminho feliz de cada grupo (texto e hashtags, dia e hora, mídia, formato) e a peça com o texto da pessoa sem chamar o modelo', async () => {
    const e = await empresa('Brasa Decisão Edita');
    const f = [await foto(e, 'Batata Rústica', 'A porção'), await foto(e, 'Smash Clássico', 'O smash'), await foto(e, 'Milk-shake', 'O shake'), await foto(e, 'Combo', 'A bandeja'), await foto(e, 'Balcão', 'O balcão')];
    const { id, itens } = await proposto(e, [
      { day: dia(1), format: 'foto', foto: f[0] },
      { day: dia(2), format: 'foto', foto: f[1] },
      { day: dia(3), format: 'foto', foto: f[2] },
      { day: dia(4), format: 'foto', foto: f[4] },
    ]);
    await abrir(e, AGORA);
    await rodar(e, AGORA);
    const pedidos = [await pedidoDoItem(itens[0]!), await pedidoDoItem(itens[1]!), await pedidoDoItem(itens[2]!), await pedidoDoItem(itens[3]!)];
    const h0 = (await detalhe(e, id)).content_hash;

    // O texto e as hashtags: a peça vai com o texto da pessoa; o hash do calendário muda.
    const texto = await editar(e.cookie, id, itens[0]!, { content_hash: h0, text: 'Bateu a fome? O smash sai quentinho da chapa.', hashtags: ['#smash', '#centro'] });
    expect(texto.status, JSON.stringify(texto.body)).toBe(200);
    expect(texto.body).toMatchObject({ changed: true, piece: 'com_o_seu_texto', unscheduled: false });
    expect(doItem(texto.body.detail, itens[0]!)).toMatchObject({ decision: 'editado', text_by_person: true });
    expect(texto.body.detail.content_hash).not.toBe(h0);
    const escrito = 'Bateu a fome? O smash sai quentinho da chapa.\n\n#smash #centro';
    expect(await linha(itens[0]!)).toMatchObject({ person_text: escrito, piece_status: 'esperando', post_id: null });
    expect(await pedido(pedidos[0]!.id)).toMatchObject({ status: 'cancelada', status_reason: expect.stringContaining('item_editado') });
    // Na trilha, os campos; nunca o texto.
    const t = (await trilha(e, 'editar_item')).at(-1)!.after;
    expect(t).toMatchObject({ changed: true, campos: ['texto'], decision: 'editado', piece: 'com_o_seu_texto' });
    expect(JSON.stringify(t)).not.toContain('quentinho');
    // A repetição do mesmo pedido (com o hash de antes): nada muda.
    const repetida = await editar(e.cookie, id, itens[0]!, { content_hash: h0, text: 'Bateu a fome? O smash sai quentinho da chapa.', hashtags: ['#smash', '#centro'] });
    expect(repetida.status, JSON.stringify(repetida.body)).toBe(200);
    expect(repetida.body).toMatchObject({ changed: false, piece: null, unscheduled: false });
    // Só as hashtags, depois: trocam as do fim, o texto fica.
    const tags = await editar(e.cookie, id, itens[0]!, { content_hash: (await detalhe(e, id)).content_hash, hashtags: ['#smash'] });
    expect(tags.status, JSON.stringify(tags.body)).toBe(200);
    expect((await linha(itens[0]!)).person_text).toBe('Bateu a fome? O smash sai quentinho da chapa.\n\n#smash');

    // O dia e a hora; a mídia; o formato (o Story, sem texto): cada um com a peça refeita.
    const quando = await editar(e.cookie, id, itens[1]!, { content_hash: (await detalhe(e, id)).content_hash, day: dia(9), time: '12:00' });
    expect(quando.status, JSON.stringify(quando.body)).toBe(200);
    expect(quando.body).toMatchObject({ changed: true, piece: 'refeita' });
    const midia = await editar(e.cookie, id, itens[2]!, { content_hash: (await detalhe(e, id)).content_hash, photo_id: f[3] });
    expect(midia.status, JSON.stringify(midia.body)).toBe(200);
    const story = await editar(e.cookie, id, itens[3]!, { content_hash: (await detalhe(e, id)).content_hash, format: 'story' });
    expect(story.status, JSON.stringify(story.body)).toBe(200);
    expect((await ownerQuery<{ mix: Record<string, number> }>(`select mix from liame.content_plan where id = $1`, [id]))[0]!.mix).toEqual({ ...MIX, foto: MIX.foto - 1, story: MIX.story + 1 });
    for (const p of pedidos.slice(1)) expect((await pedido(p.id)).status).toBe('cancelada');

    // As peças de novo: o modelo só nas duas que não têm o texto da pessoa (o Story sai sem texto).
    simulado.doGenerateCalls.length = 0;
    await rodar(e, depois(30));
    expect(simulado.doGenerateCalls).toHaveLength(2);
    expect(await pecas(id)).toEqual(['pronta', 'pronta', 'pronta', 'pronta']);
    const comTexto = await pedidoDoItem(itens[0]!);
    expect(await textoDosCanais(comTexto.post_id)).toEqual([
      ['facebook', 'Bateu a fome? O smash sai quentinho da chapa.\n\n#smash'],
      ['instagram', 'Bateu a fome? O smash sai quentinho da chapa.\n\n#smash'],
    ]);
    const movido = await pedidoDoItem(itens[1]!);
    const post = (await ownerQuery<{ publish_at: Date; photo_id: string }>(`select publish_at, photo_id from liame.social_post where id = $1`, [movido.post_id]))[0]!;
    expect(new Date(post.publish_at).toISOString()).toBe(as(dia(9), '12:00').toISOString());
    const comFotoNova = await pedidoDoItem(itens[2]!);
    expect((await ownerQuery<{ photo_id: string }>(`select photo_id from liame.social_post where id = $1`, [comFotoNova.post_id]))[0]!.photo_id).toBe(f[3]);
    expect((await ownerQuery<{ format: string }>(`select format from liame.social_post where id = (select post_id from liame.content_plan_item where id = $1)`, [itens[3]]))[0]!.format).toBe('story');

    // A segunda edição que volta o item para o dia e a hora de antes: o post de antes (que saiu de Aprovações) não prende
    // a foto nem a hora.
    const deVolta = await editar(e.cookie, id, itens[1]!, { content_hash: (await detalhe(e, id)).content_hash, day: dia(2), time: '18:00' });
    expect(deVolta.status, JSON.stringify(deVolta.body)).toBe(200);
  }, 120_000);

  it('editar a capa do Reels: o quadro do vídeo ou uma foto, uma só, até 8 MB e dentro do vídeo', async () => {
    const e = await empresa('Brasa Decisão Capa');
    const video = await videoGuardado(e, armazem, { duracaoMs: 20_000 });
    const capa = await foto(e, 'Combo', 'A bandeja');
    const pesada = await foto(e, 'Combo', 'De cima');
    await ownerQuery(`update liame.brand_photo set bytes = 9000000 where id = $1`, [pesada]);
    // A mídia criada com IA fica fora de Fotos: a capa sai só de Fotos, também pela API (ERR-329).
    const criada = await foto(e, 'Combo', 'Criada pela IA');
    await ownerQuery(
      `update liame.brand_photo
          set ai_created_at = now(), ai_created_provider = 'google', ai_created_model = 'gemini-nano-banana-3', ai_created_prompt = 'Fundo de madeira clara',
              ai_created_cost_usd_micros = 0, ai_created_confirmed_at = now(), ai_created_source = 'chave', ai_mark = false
        where id = $1`,
      [criada],
    );
    // Sem abrir a semana: o item ainda não tem peça (a edição só muda o item).
    const { id, itens } = await proposto(e, [{ day: dia(1), format: 'reels', foto: video.id }]);
    const editarCapa = async (body: Record<string, unknown>) => editar(e.cookie, id, itens[0]!, { content_hash: (await detalhe(e, id)).content_hash, ...body });

    const quadro = await editarCapa({ cover_offset_ms: 5000 });
    expect(quadro.status, JSON.stringify(quadro.body)).toBe(200);
    expect(quadro.body).toMatchObject({ changed: true, piece: 'sem_peca' });
    expect(await linha(itens[0]!)).toMatchObject({ cover_offset_ms: 5000, cover_photo_id: null, decision: 'editado' });
    const daFoto = await editarCapa({ cover_photo_id: capa });
    expect(daFoto.status, JSON.stringify(daFoto.body)).toBe(200);
    expect(await linha(itens[0]!)).toMatchObject({ cover_offset_ms: null, cover_photo_id: capa });
    for (const [body, campo] of [
      [{ cover_offset_ms: 25_000 }, 'cover_offset_ms'],
      [{ cover_photo_id: video.id }, 'cover_photo_id'],
      [{ cover_photo_id: pesada }, 'cover_photo_id'],
      [{ cover_photo_id: criada }, 'cover_photo_id'],
      [{ cover_photo_id: capa, cover_offset_ms: 1000 }, 'cover_offset_ms'],
    ] as const) {
      const r = await editarCapa(body);
      expect([r.status, r.body.errors?.[0]?.path], JSON.stringify(r.body)).toEqual([422, campo]);
    }
    expect(await linha(itens[0]!)).toMatchObject({ cover_offset_ms: null, cover_photo_id: capa });
    // Sem capa: volta à do próprio vídeo.
    expect((await editarCapa({ cover_photo_id: null })).status).toBe(200);
    expect(await linha(itens[0]!)).toMatchObject({ cover_offset_ms: null, cover_photo_id: null });
  }, 120_000);

  // ---------------------------------------------------------------- o item agendado, a corrida e a repetição

  it('editar o item agendado: perde a aprovação sem publicar; a Meta que já recebeu dá 409; a corrida de duas edições e a repetição', async () => {
    const e = await empresa('Brasa Decisão Agendado');
    const f = [await foto(e, 'Batata Rústica', 'A porção'), await foto(e, 'Smash Clássico', 'O smash'), await foto(e, 'Milk-shake', 'O shake')];
    const { id, itens } = await proposto(e, [
      { day: dia(1), format: 'foto', foto: f[0] },
      { day: dia(2), format: 'foto', foto: f[1] },
      { day: dia(3), format: 'foto', foto: f[2] },
    ]);
    await abrir(e, AGORA);
    await rodar(e, AGORA);
    await aceitar(e.cookie, id, [itens[0]!, itens[1]!]);
    expect((await aprovarEAgendar(e.cookie, id, { items: await comHash([itens[0]!, itens[1]!]), code: await codigo(e) })).status).toBe(200);
    const p0 = await pedidoDoItem(itens[0]!);
    expect(p0.status).toBe('aprovada');

    // O agendado editado: o pedido aprovado é cancelado (como o "Cancelar" de Aprovações), a peça volta a ser feita.
    const r = await editar(e.cookie, id, itens[0]!, { content_hash: (await detalhe(e, id)).content_hash, time: '12:00' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ changed: true, piece: 'refeita', unscheduled: true });
    expect(await pedido(p0.id)).toMatchObject({ status: 'cancelada', status_reason: expect.stringContaining('editado') });
    expect(await linha(itens[0]!)).toMatchObject({ status: 'aprovado', decision: 'editado', piece_status: 'esperando', post_id: null, piece_approved_at: null, time: '12:00' });
    expect((await trilha(e, 'editar_item')).at(-1)!.after).toMatchObject({ unscheduled: true, cancelled_action_id: p0.id, campos: ['time'] });
    // Nada sai: o executor não publica o post de antes.
    await executor.runCycle(20, { tenantIds: [e.tenantId] });
    expect((await pedido(p0.id)).status).toBe('cancelada');
    const canais = await ownerQuery<{ status: string }>(`select status from liame.social_post_channel where post_id = $1`, [p0.post_id]);
    // O post de antes não sai: os canais ficam cancelados, e ele deixa de prender a foto e a hora (ERR-278).
    expect(canais.map((c) => c.status)).toEqual(['cancelado', 'cancelado']);
    // A peça nova, pronta, se agenda de novo (o editado entra).
    await rodar(e, depois(30));
    const novo = await aprovarEAgendar(e.cookie, id, { items: await comHash([itens[0]!]), code: await codigo(e) });
    expect(novo.status, JSON.stringify(novo.body)).toBe(200);
    expect(novo.body.scheduled).toEqual([itens[0]]);

    // A Meta que já recebeu o post: 409 `post-saindo` e nada muda.
    const p1 = await pedidoDoItem(itens[1]!);
    await ownerQuery(`update liame.action_request set status = 'executando' where id = $1`, [p1.id]);
    const saindo = await editar(e.cookie, id, itens[1]!, { content_hash: (await detalhe(e, id)).content_hash, time: '12:00' });
    expect([saindo.status, saindo.body.code]).toEqual([409, 'post-saindo']);
    expect(await linha(itens[1]!)).toMatchObject({ time: '18:00', decision: 'aceito' });
    await ownerQuery(`update liame.action_request set status = 'aprovada' where id = $1`, [p1.id]);

    // A corrida: duas edições com o mesmo hash, ao mesmo tempo: uma vale, a outra volta 409 e não muda nada.
    const h = (await detalhe(e, id)).content_hash;
    const [x, y] = await Promise.all([editar(e.cookie, id, itens[2]!, { content_hash: h, time: '12:00' }), editar(e.cookie, id, itens[2]!, { content_hash: h, time: '14:00' })]);
    expect([x.status, y.status].sort()).toEqual([200, 409]);
    const perdeu = x.status === 409 ? x : y;
    expect(perdeu.body.code).toBe('plano-mudou');
    const valeu = x.status === 200 ? '12:00' : '14:00';
    expect((await linha(itens[2]!)).time).toBe(valeu);
    // A repetição de quem ganhou (com o hash de antes): nada muda, e a trilha diz que não mudou.
    const repetida = await editar(e.cookie, id, itens[2]!, { content_hash: h, time: valeu });
    expect(repetida.status, JSON.stringify(repetida.body)).toBe(200);
    expect(repetida.body).toMatchObject({ changed: false, piece: null });
    expect((await trilha(e, 'editar_item')).at(-1)!.after).toMatchObject({ item_id: itens[2], changed: false });
  }, 120_000);

  // ---------------------------------------------------------------- o produto na conferência antes de publicar

  it('a conferência antes de publicar guarda o produto, com o nome das vendas quando há', async () => {
    const e = await empresa('Brasa Decisão Produto');
    const loja = await lojaComCardapio(e, 'Loja Centro', null);
    const venda = randomUUID();
    await ownerQuery(
      `insert into liame.order_fact (id, tenant_id, brand_id, unit_id, connected_account_id, provider, external_id, channel, channel_group, status, currency, timezone,
                                     revenue_micros, placed_at, confirmed_at, source_version, source_updated_at)
       values ($1, $2, $3, $4, $5, 'regem', $6, 'cardapio', 'cardapio', 'confirmado', 'BRL', 'America/Sao_Paulo', 39900000, now() - interval '2 days', now() - interval '2 days', 1, now())`,
      [venda, e.tenantId, e.brandId, loja.unitId, loja.contaId, `p-${venda.slice(0, 12)}`],
    );
    await ownerQuery(
      `insert into liame.order_item_fact (id, tenant_id, order_id, external_id, product_external_id, name, quantity, revenue_micros, cost_micros)
       values (gen_random_uuid(), $1, $2, 'i-1', 'SMASH2', ' Smash Duplo ', 1, 39900000, null)`,
      [e.tenantId, venda],
    );
    const { id, itens } = await proposto(e, [{ day: dia(1), format: 'foto', foto: await foto(e, 'Smash Duplo', 'O smash') }]);
    await abrir(e, AGORA);
    await rodar(e, AGORA);
    await aceitar(e.cookie, id, [itens[0]!]);
    expect((await aprovarEAgendar(e.cookie, id, { items: await comHash([itens[0]!]), code: await codigo(e) })).status).toBe(200);
    const conferir = async () => {
      const [l] = await ownerQuery<{ provider: string; account_id: string; resource_id: string; desired_state: Record<string, unknown>; before_version: number | null }>(
        `select a.provider, a.account_id, a.resource_id, a.desired_state, a.before_version
           from liame.content_plan_item i join liame.social_post p on p.id = i.post_id join liame.action_request a on a.id = p.action_id where i.id = $1`,
        [itens[0]],
      );
      return naTransacaoDaEmpresa(database, { tenantId: e.tenantId, userId: null }, () =>
        CONNECTORS[l!.provider]!.apply(currentTx(), { tenantId: e.tenantId, accountId: l!.account_id, resourceId: l!.resource_id }, l!.desired_state, l!.before_version ?? 0, { validateOnly: true }),
      );
    };
    const naRota = async () => {
      const r = await api.call('GET', `/v1/content/plans/${id}/pieces?week=${SEG}`, { cookie: e.cookie });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      return ContentPlanPiecesResponse.parse(r.body).weeks[0]!.pieces.find((p) => p.item_id === itens[0])!.pre_publish_check;
    };
    // O caminho feliz: sem produto na conferência.
    expect(await conferir()).toMatchObject({ ok: true });
    expect((await naRota())?.product ?? null).toBeNull();
    // O produto que saiu de venda: o código e o nome das vendas (aparado).
    await ownerQuery(`update liame.content_plan_item set product_code = 'SMASH2' where id = $1`, [itens[0]]);
    produtosAVenda = new Set(['TRIO08']);
    expect(await conferir()).toMatchObject({ ok: false });
    expect(await naRota()).toMatchObject({ failed: ['produto_fora_de_venda'], product: { code: 'SMASH2', name: 'Smash Duplo' } });
    // O produto sem venda nos últimos 90 dias: só o código.
    await ownerQuery(`update liame.content_plan_item set product_code = 'XBACON' where id = $1`, [itens[0]]);
    expect(await conferir()).toMatchObject({ ok: false });
    expect(await naRota()).toMatchObject({ product: { code: 'XBACON', name: null } });
  }, 120_000);

  // ---------------------------------------------------------------- PC15, parte 1: a mídia que a IA mexeu e "Usar o original"

  it('PC15: o item e a peça dizem a mídia ajustada pela IA; "Usar o original" pela edição (a original apagada recusa sem salvar); com a original, sem a marca', async () => {
    const e = await empresa('Brasa Decisão Original');
    const original = await foto(e, 'Smash Clássico', 'O smash');
    const outra = await foto(e, 'Batata Rústica', 'A porção');
    const editada = await foto(e, 'Smash Clássico', 'O smash com mais luz');
    const opcoes = { light: true, background: false, framing: '1:1' };
    await ownerQuery(
      `update liame.brand_photo set kind = 'foto_produto', edited_at = now(), edited_from_id = $2, edit_options = $3::jsonb, edit_prompt = 'Mais luz no balcão',
              edit_confirmed_at = now() where id = $1`,
      [editada, original, JSON.stringify(opcoes)],
    );
    const { id, itens } = await proposto(e, [
      { day: dia(1), format: 'foto', foto: editada },
      { day: dia(3), format: 'foto', foto: outra },
    ]);
    const [alvo, semIa] = [itens[0]!, itens[1]!];

    // O detalhe: o item com a ajustada diz o que foi feito e a original; o outro, sem a chave. O hash não conta a chave.
    const d0 = await detalhe(e, id);
    expect(doItem(d0, alvo).ai_media).toEqual({ kind: 'ajustada', photo_id: editada, original_id: original, options: opcoes, prompt: 'Mais luz no balcão' });
    expect('ai_media' in doItem(d0, semIa)).toBe(false);

    // A peça: o post com a ajustada leva a marca, na peça e na Agenda; o outro, não.
    await abrir(e, AGORA);
    await rodar(e, AGORA);
    const daPeca = async (itemId: string) => {
      const r = await api.call('GET', `/v1/content/plans/${id}/pieces`, { cookie: e.cookie });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      return ContentPlanPiecesResponse.parse(r.body).weeks.flatMap((w) => w.pieces).find((p) => p.item_id === itemId)!;
    };
    expect((await daPeca(alvo)).post).toMatchObject({ photo_id: editada, ai_media: 'ajustada' });
    expect('ai_media' in (await daPeca(semIa)).post!).toBe(false);
    const postAntes = (await pedidoDoItem(alvo)).post_id;
    expect((await api.call('GET', `/v1/posts/${postAntes}`, { cookie: e.cookie })).body.ai_media).toBe('ajustada');

    // A original saiu de Fotos: "Usar o original" recusa com o motivo, e nada muda (o item segue com a ajustada).
    await ownerQuery(`update liame.brand_photo set removed_at = now() where id = $1`, [original]);
    expect(doItem(await detalhe(e, id), alvo).ai_media).toMatchObject({ original_id: null });
    const antes = await linha(alvo);
    const barrada = await editar(e.cookie, id, alvo, { content_hash: (await detalhe(e, id)).content_hash, photo_id: original });
    expect([barrada.status, barrada.body.code]).toEqual([422, 'edicao-barrada']);
    expect(barrada.body.errors).toEqual([{ path: 'photo_id', message: 'A foto original saiu de Fotos: não dá para voltar a ela. O item continua com a foto ajustada com IA.' }]);
    expect(await linha(alvo)).toEqual(antes);
    // Outra foto que não está em Fotos segue com a frase de sempre.
    await ownerQuery(`update liame.brand_photo set removed_at = now() where id = $1`, [outra]);
    const fora = await editar(e.cookie, id, semIa, { content_hash: (await detalhe(e, id)).content_hash, photo_id: outra, time: '19:00' });
    expect(fora.body.errors).toEqual(expect.arrayContaining([{ path: 'photo_id', message: 'A mídia não está em Fotos desta marca (ou ainda não terminou de chegar).' }]));
    await ownerQuery(`update liame.brand_photo set removed_at = null where id in ($1, $2)`, [original, outra]);

    // "Usar o original" com a original em Fotos: a edição comum (decisão "editado"), a peça refeita com a original, sem a marca.
    const usou = await editar(e.cookie, id, alvo, { content_hash: (await detalhe(e, id)).content_hash, photo_id: original });
    expect(usou.status, JSON.stringify(usou.body)).toBe(200);
    expect(usou.body).toMatchObject({ changed: true, piece: 'refeita' });
    const depoisDeUsar = doItem(usou.body.detail, alvo);
    expect(depoisDeUsar).toMatchObject({ decision: 'editado', photo_id: original });
    expect('ai_media' in depoisDeUsar).toBe(false);
    expect((await trilha(e, 'editar_item')).at(-1)!.after).toMatchObject({ changed: true, campos: ['photo'], decision: 'editado' });
    await rodar(e, depois(30));
    const peca = await daPeca(alvo);
    expect(peca.post).toMatchObject({ photo_id: original });
    expect('ai_media' in peca.post!).toBe(false);
    expect((await api.call('GET', `/v1/posts/${peca.post!.id}`, { cookie: e.cookie })).body.ai_media).toBeUndefined();
  }, 120_000);

  // ---------------------------------------------------------------- as regras do banco

  it('as regras novas da 0193: a decisão, o motivo só no item tirado, o texto da pessoa e a capa', async () => {
    const e = await empresa('Brasa Decisão Regras', ['plano_conteudo']);
    const capa = await foto(e, 'Combo', 'A bandeja');
    const { itens } = await proposto(e, [{ day: dia(1), format: 'reels' }]);
    const muda = (sets: string) => ownerQuery(`update liame.content_plan_item set ${sets} where id = $1 returning id`, [itens[0]]);
    const recusa = (sets: string, regra: string) => expect(muda(sets)).rejects.toMatchObject({ code: '23514', constraint: regra });
    await recusa(`decision = 'recusado'`, 'content_plan_item_decisao');
    expect(await muda(`decision = 'aceito'`)).toHaveLength(1);
    expect(await muda(`decision = 'editado'`)).toHaveLength(1);
    // O motivo e a decisão de antes só no item tirado; os 5 códigos; o texto de 1 a 300 letras.
    await recusa(`removal_reason = 'outro_motivo'`, 'content_plan_item_recusa');
    await recusa(`decision_before = 'aceito'`, 'content_plan_item_recusa');
    await recusa(`status = 'tirado', removal_reason = 'feio'`, 'content_plan_item_recusa');
    await recusa(`status = 'tirado', removal_note = ''`, 'content_plan_item_recusa');
    await recusa(`status = 'tirado', removal_note = repeat('a', 301)`, 'content_plan_item_recusa');
    await recusa(`status = 'tirado', decision_before = 'recusado'`, 'content_plan_item_decisao');
    expect(await muda(`status = 'tirado', decision = null, removal_reason = 'outro_motivo', removal_note = repeat('é', 300), decision_before = 'aceito'`)).toHaveLength(1);
    await recusa(`status = 'proposto'`, 'content_plan_item_recusa');
    expect(await muda(`status = 'proposto', removal_reason = null, removal_note = null, decision_before = null`)).toHaveLength(1);
    // O texto da pessoa: de 1 a 2.200 letras (o emoji conta 1).
    await recusa(`person_text = ''`, 'content_plan_item_texto_da_pessoa');
    await recusa(`person_text = repeat('a', 2201)`, 'content_plan_item_texto_da_pessoa');
    expect(await muda(`person_text = repeat('🍔', 2200)`)).toHaveLength(1);
    // A capa: até 15 minutos e uma só.
    await recusa(`cover_offset_ms = -1`, 'content_plan_item_capa');
    await recusa(`cover_offset_ms = 900001`, 'content_plan_item_capa');
    await recusa(`cover_offset_ms = 1000, cover_photo_id = '${capa}'`, 'content_plan_item_capa');
    expect(await muda(`cover_offset_ms = 0`)).toHaveLength(1);
    expect(await muda(`cover_offset_ms = null, cover_photo_id = '${capa}'`)).toHaveLength(1);
    // A capa apagada de Fotos sai do item.
    await ownerQuery(`delete from liame.brand_photo where id = $1`, [capa]);
    expect((await linha(itens[0]!)).cover_photo_id).toBeNull();
  });
});
