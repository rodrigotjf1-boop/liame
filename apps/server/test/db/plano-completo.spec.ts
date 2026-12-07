import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { ApproveAndScheduleContentPlanResponse, ContentPlanPiecesResponse } from '@liame/contracts';
import { createDatabase, type Database, runMigrations } from '@liame/database';
import { MockLanguageModelV4 } from 'ai/test';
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
import { hashDoAjuste } from '../../src/conteudo/ajuste.js';
import { PRODUTO_FORA_DE_VENDA, REGRAS_MUDARAM } from '../../src/conteudo/criacao-ia.js';
import { diaNoFuso, instanteLocal, somarDias } from '../../src/conteudo/pecas.js';
import { currentTx } from '../../src/context/request-context.js';
import { FlagService } from '../../src/flags/flag.service.js';
import { ARMAZEM_DE_IMAGENS, type ArmazemNaMemoria } from '../../src/imagens/armazem.js';
import { KillSwitchService } from '../../src/kill-switch/kill-switch.service.js';
import { REGRAS_DE_TEXTO_VERSAO } from '../../src/policy/texto.js';
import { PostsService } from '../../src/posts/posts.service.js';
import { VaultService } from '../../src/vault/vault.service.js';
import { ActionExecutor } from '../../src/worker/action-executor.js';
import { PecasDaSemanaLoop } from '../../src/worker/pecas-da-semana-loop.js';
import { PecasDaSemanaService } from '../../src/worker/pecas-da-semana.service.js';
import { enableMfa, ownerQuery, PASSWORD, resetIpRateLimits, startApi, TERMOS, type TestApi, tokenFrom, uniqueEmail } from '../helpers/api.js';
import * as ia from '../helpers/ia.js';
import { ligarFlagDaEmpresa } from '../helpers/meta-de-mentira.js';
import { type EmpresaComCanais, empresaComCanais, fotoGuardada } from '../helpers/posts-semeados.js';
import { APP_URL, hasDb, OWNER_URL } from './env.js';

// PC13 (`plano-conteudo.md` §18.7 e §18.10; D-PC-74 e D-PC-76; migration 0192): o plano completo, contra o Postgres e com o
// modelo de IA simulado (nenhum fornecedor é chamado, a Meta não é chamada). Tudo atrás da função `criacao_ia`, que nasce
// desligada. O que se prova:
//   - a função desligada: tudo como hoje (o calendário proposto não abre semana, a rota da aprovação única dá 409, a peça
//     do calendário aprovado sem a versão das regras e com o prazo de sempre do pedido);
//   - as peças junto do calendário proposto: todas as semanas de uma vez, como a da aprovação, pela mesma vez e com as
//     mesmas esperas (a IA desligada, a função desligada depois, o limite de vídeos do dia), a "Foto a produzir" até a
//     véspera do item às 14h (também no "A produzir"), o pedido que espera até a hora do item e a versão das regras;
//   - o plano recusado ou cancelado e o item tirado: os pedidos saem de Aprovações, nada se aprova nem publica;
//   - a aprovação única: o código errado, o hash que mudou e o item que espera (409 com a lista), o sucesso (o calendário
//     aprovado, os pedidos agendados, a auditoria sem texto, o que ficou de fora), a repetição, o item aprovado depois,
//     outra empresa, a permissão, a função desligada e o corpo inválido;
//   - o ajuste da semana com a função: muda a peça feita e não aprovada (refeita, o pedido de antes sai) e pula a aprovada;
//   - a conferência antes de publicar: as quatro falhas, o caminho feliz, o post que não é da aprovação única e o executor;
//   - as regras novas da 0192 (V119).
// O relógio é fixo no dia da semana (V194): a quinta-feira que vem às 10h no fuso da loja, e a segunda depois dela.

const SP = 'America/Sao_Paulo';
const HOJE = diaNoFuso(new Date(), SP);
const diaDaSemana = new Date(`${HOJE}T12:00:00Z`).getUTCDay();
/** A quinta-feira que vem (de 1 a 7 dias depois de hoje): o dia em que as peças começam. */
const QUINTA = somarDias(HOJE, (4 - diaDaSemana + 7) % 7 || 7);
const AGORA = instanteLocal(QUINTA, '10:00', SP);
/** A segunda-feira depois da quinta, e as horas depois de AGORA. */
const SEG = somarDias(QUINTA, 4);
const dia = (n: number) => somarDias(SEG, n);
const as = (d: string, hora: string) => instanteLocal(d, hora, SP);
const depois = (minutos: number) => new Date(AGORA.getTime() + minutos * 60_000);

// A marca do teste não tem cardápio: sem o link do post, o "link da bio" seria barrado (`link_que_nao_existe`).
const IG = 'Bateu a fome? Sai quentinho da chapa. 🍔\nPassa aqui no Centro.';
const FB = 'Bateu a fome? Sai quentinho da chapa.\nPassa aqui no Centro.';
const CHAVES = ['plano_conteudo', 'ia', 'stories', 'videos', 'criacao_ia'] as const;
type Chave = (typeof CHAVES)[number];

/** Um fuso em que agora é `hora` no relógio (`Etc/GMT±N`), como no teste do carrossel (a janela das 8h às 22h). */
function fusoComAHora(hora: number): string {
  let diferenca = (hora - new Date().getUTCHours()) % 24;
  if (diferenca < 0) diferenca += 24;
  if (diferenca > 12) diferenca -= 24;
  return diferenca === 0 ? 'Etc/GMT' : `Etc/GMT${diferenca > 0 ? '-' : '+'}${Math.abs(diferenca)}`;
}

type Peca = {
  id: string;
  status: string;
  time: string;
  piece_status: string | null;
  piece_reason: string | null;
  post_id: string | null;
  piece_rules_version: number | null;
  piece_approved_at: Date | null;
  piece_checked_at: Date | null;
  piece_check_failed: string[] | null;
};

describe.skipIf(!hasDb)('o plano completo (PC13): as peças junto do calendário, a aprovação única e a conferência antes de publicar', () => {
  let api: TestApi;
  let database: Database;
  let armazem: ArmazemNaMemoria;
  let modelos: ia.ModelosDeTeste;
  let rota: { provider: string; model: string };
  let loop: PecasDaSemanaLoop;
  let executor: ActionExecutor;
  /** A lista de produtos à venda que a conferência lê (a R7): nula como hoje, ou a do teste. */
  let produtosAVenda: ReadonlySet<string> | null = null;

  const textos = [
    { canal: 'instagram', texto: IG },
    { canal: 'facebook', texto: FB },
  ];
  const simulado = new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: 'text' as const, text: JSON.stringify({ foto: 'F1', sem_foto: '', textos }) }],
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
    const servico = new PecasDaSemanaService(database, flags, api.app.get(AiGateway), api.app.get(PostsService));
    loop = new PecasDaSemanaLoop(database, servico);
    executor = new ActionExecutor(database, api.app.get(BudgetService), api.app.get(KillSwitchService), flags);
    // O conector do post com a lista da R7 do teste; a rede nunca é chamada (cada caso para antes dela).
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
  /** A empresa com o Instagram e a Página, Minha marca salva e as chaves dadas ligadas (por padrão, todas, com `criacao_ia`). */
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
  /** O calendário proposto, como o Estrategista grava (os itens `proposto`, sem aprovação nem hash). */
  async function proposto(e: EmpresaComCanais, itens: ItemDoTeste[]): Promise<{ id: string; itens: string[] }> {
    const id = randomUUID();
    await ownerQuery(
      `insert into liame.content_plan (id, tenant_id, brand_id, status, from_day, to_day, objective, channels, mix, created_by, summary)
       values ($1, $2, $3, 'proposto', $4::date, $5::date, 'engajamento', '["instagram", "pagina"]'::jsonb, '{"reels": 1, "carrossel": 1, "foto": 1, "story": 1}'::jsonb, $6, 'Plano do teste.')`,
      [id, e.tenantId, e.brandId, SEG, dia(13), e.userId],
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
  const COLUNAS_DA_PECA = `id, status, to_char(time_local, 'HH24:MI') as time, piece_status, piece_reason, post_id, piece_rules_version, piece_approved_at, piece_checked_at, piece_check_failed`;
  const pecas = (planId: string) => ownerQuery<Peca>(`select ${COLUNAS_DA_PECA} from liame.content_plan_item where plan_id = $1 order by day, time_local, position`, [planId]);
  const pecaDe = async (itemId: string) => (await ownerQuery<Peca>(`select ${COLUNAS_DA_PECA} from liame.content_plan_item where id = $1`, [itemId]))[0]!;
  const semanas = (planId: string) =>
    ownerQuery<{ week_start: string; first_week: boolean; status: string }>(
      `select to_char(week_start, 'YYYY-MM-DD') as week_start, first_week, status from liame.content_plan_week where plan_id = $1 order by week_start`,
      [planId],
    );
  const abrir = (e: EmpresaComCanais, agora: Date) => loop.abrir(200, agora, { tenantIds: [e.tenantId] });
  const rodar = (e: EmpresaComCanais, agora: Date) => loop.executarLote(10, { tenantIds: [e.tenantId] }, agora);
  /** O pedido da peça do item (pelo post dela). */
  const pedidoDoItem = async (itemId: string) =>
    (
      await ownerQuery<{ id: string; status: string; status_reason: string | null; plan_hash: string; expires_at: Date; next_attempt_at: Date | null }>(
        `select a.id, a.status, a.status_reason, a.plan_hash, a.expires_at, a.next_attempt_at
           from liame.content_plan_item i join liame.social_post p on p.id = i.post_id join liame.action_request a on a.id = p.action_id where i.id = $1`,
        [itemId],
      )
    )[0]!;
  const pedido = async (id: string) =>
    (await ownerQuery<{ status: string; status_reason: string | null; next_attempt_at: Date | null }>(`select status, status_reason, next_attempt_at from liame.action_request where id = $1`, [id]))[0]!;
  async function codigo(e: EmpresaComCanais): Promise<string> {
    await ownerQuery(`update liame.app_user set totp_last_step = null where id = $1`, [e.userId]);
    await ownerQuery(`delete from liame.rate_limit where key = $1`, [`segundo-fator:${e.userId}`]);
    return totpCode(e.secret, currentStep());
  }
  const lote = async (e: EmpresaComCanais, planId: string, semana: string) => {
    const r = await api.call('GET', `/v1/content/plans/${planId}/pieces?week=${semana}`, { cookie: e.cookie });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return ContentPlanPiecesResponse.parse(r.body);
  };
  const aprovarEAgendar = (cookie: string, planId: string, body: unknown) => api.call('POST', `/v1/content/plans/${planId}/approve-and-schedule`, { cookie, body });
  /** Aceitar os itens, um a um (PC14): o "Aprovar e agendar" só leva o item aceito ou editado. */
  async function aceitar(cookie: string, planId: string, itens: string[]): Promise<void> {
    for (const item of itens) {
      const r = await api.call('POST', `/v1/content/plans/${planId}/items/${item}/accept`, { cookie });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
    }
  }
  /** Os itens como a tela os manda: o id e o hash do pedido da peça. */
  const comHash = async (itens: string[]) => Promise.all(itens.map(async (item) => ({ item_id: item, plan_hash: (await pedidoDoItem(item)).plan_hash })));
  /** A conferência na hora de sair, como o executor a chama primeiro (só conferir, sem rede), na transação da empresa. */
  async function conferir(e: EmpresaComCanais, itemId: string) {
    const [l] = await ownerQuery<{ provider: string; account_id: string; resource_id: string; desired_state: Record<string, unknown>; before_version: number | null }>(
      `select a.provider, a.account_id, a.resource_id, a.desired_state, a.before_version
         from liame.content_plan_item i join liame.social_post p on p.id = i.post_id join liame.action_request a on a.id = p.action_id where i.id = $1`,
      [itemId],
    );
    return naTransacaoDaEmpresa(database, { tenantId: e.tenantId, userId: null }, () =>
      CONNECTORS[l!.provider]!.apply(currentTx(), { tenantId: e.tenantId, accountId: l!.account_id, resourceId: l!.resource_id }, l!.desired_state, l!.before_version ?? 0, { validateOnly: true }),
    );
  }

  // ---------------------------------------------------------------- a função desligada

  it('a função desligada: tudo como hoje (o proposto não abre, a rota dá 409, a peça do aprovado sem versão e com o prazo de sempre)', async () => {
    const e = await empresa('Brasa Plano Completo Desligado', ['plano_conteudo', 'ia', 'stories', 'videos']);
    const batata = await foto(e, 'Batata Rústica', 'A porção');
    const { id, itens } = await proposto(e, [
      { day: dia(1), format: 'foto', foto: batata },
      { day: dia(2), format: 'foto' },
    ]);
    // O calendário proposto não abre semana nem entra no "A produzir".
    expect(await abrir(e, AGORA)).toBe(0);
    expect(await semanas(id)).toEqual([]);
    expect((await pecas(id)).map((p) => p.piece_status)).toEqual([null, null]);
    const aProduzir = await api.call('GET', `/v1/brand-photos/to-produce?brand_id=${e.brandId}`, { cookie: e.cookie });
    expect(aProduzir.status).toBe(200);
    expect(aProduzir.body.items).toEqual([]);
    // A rota da aprovação única: 409, sem tocar em nada.
    const corpo = { items: [{ item_id: itens[0], plan_hash: 'a'.repeat(64) }], code: await codigo(e) };
    const r = await aprovarEAgendar(e.cookie, id, corpo);
    expect([r.status, r.body.code]).toEqual([409, 'funcao-desligada']);
    expect((await ownerQuery<{ status: string }>(`select status from liame.content_plan where id = $1`, [id]))[0]!.status).toBe('proposto');

    // Aprovado com o clique de hoje: a semana abre e a peça nasce como sempre, sem a versão das regras, com o prazo de
    // sempre do pedido (não espera até a hora do item) e fora da conferência antes de publicar.
    const detalhe = await api.call('GET', `/v1/content/plans/${id}`, { cookie: e.cookie });
    const aprovado = await api.call('POST', `/v1/content/plans/${id}/approve`, { cookie: e.cookie, body: { content_hash: detalhe.body.content_hash } });
    expect(aprovado.status, JSON.stringify(aprovado.body)).toBe(200);
    expect(await abrir(e, AGORA)).toBe(1);
    await rodar(e, AGORA);
    const [p0] = await pecas(id);
    expect(p0).toMatchObject({ piece_status: 'pronta', piece_rules_version: null, piece_approved_at: null });
    const doItem = await pedidoDoItem(itens[0]!);
    expect(doItem.status).toBe('aguardando_aprovacao');
    expect(new Date(doItem.expires_at).getTime()).toBeLessThan(as(dia(1), '18:00').getTime());
    expect((await lote(e, id, SEG)).weeks[0]!.pieces[0]).toMatchObject({ scheduled_at: null, pre_publish_check: null });
    expect((await aprovarEAgendar(e.cookie, id, corpo)).body.code).toBe('funcao-desligada');
    expect(await conferir(e, itens[0]!)).toMatchObject({ ok: true });
    expect((await pecaDe(itens[0]!)).piece_checked_at).toBeNull();
  }, 120_000);

  // ---------------------------------------------------------------- as peças junto do calendário

  it('as peças junto do calendário proposto: todas as semanas de uma vez, pela mesma vez, com as mesmas esperas, o prazo da véspera às 14h e o pedido até a hora do item', async () => {
    const e = await empresa('Brasa Plano Completo Peças', ['plano_conteudo', 'stories', 'videos', 'criacao_ia']);
    const batata = await foto(e, 'Batata Rústica', 'A porção');
    const smash = await foto(e, 'Smash Clássico', 'O smash de lado');
    const shake = await foto(e, 'Milk-shake', 'O shake');
    const combos = [await foto(e, 'Combo', 'A bandeja'), await foto(e, 'Combo', 'De cima'), await foto(e, 'Combo', 'Com refri')];
    const { id, itens } = await proposto(e, [
      { day: dia(1), format: 'foto', foto: batata },
      { day: dia(2), format: 'foto', idea: 'Os anéis de cebola' },
      { day: dia(3), time: '12:00', format: 'story', foto: shake },
      { day: dia(8), format: 'foto', foto: smash },
      { day: dia(9), format: 'reels', foto: combos[0], idea: 'O combo na bandeja' },
    ]);
    // O vídeo montado ligado, com os 10 vídeos de hoje já montados: o Reels espera a virada do dia (o limite de sempre).
    await ligarFlagDaEmpresa(api, 'video_montado', e.tenantId, true);
    for (let n = 0; n < 10; n += 1) {
      await ownerQuery(
        `insert into liame.video_montage (id, tenant_id, brand_id, template, format, duration_s, media_ids, title, cta, status, created_at)
         values ($1, $2, $3, 'destaque', '9x16', 10, $4::uuid[], 'Combo', 'Peça já', 'pronto', $5::timestamptz)`,
        [randomUUID(), e.tenantId, e.brandId, `{${combos[1]}}`, AGORA.toISOString()],
      );
    }

    // As duas semanas abrem de uma vez, como a da aprovação; uma vez só.
    expect(await abrir(e, AGORA)).toBe(2);
    expect(await abrir(e, AGORA)).toBe(0);
    expect(await semanas(id)).toEqual([
      { week_start: SEG, first_week: true, status: 'preparando' },
      { week_start: dia(7), first_week: true, status: 'preparando' },
    ]);
    expect((await pecas(id)).map((p) => p.piece_status)).toEqual(Array(5).fill('esperando'));

    // As esperas de sempre: sem a IA, cada semana espera sem chamar o modelo.
    expect((await rodar(e, AGORA)).map((v) => v.feito)).toEqual([
      { status: 'esperando', motivo: 'ia_desligada' },
      { status: 'esperando', motivo: 'ia_desligada' },
    ]);
    // A função desligada depois de a semana abrir: a semana do proposto espera, nada se perde.
    await ligarFlagDaEmpresa(api, 'ia', e.tenantId, true);
    await ligarFlagDaEmpresa(api, 'criacao_ia', e.tenantId, false);
    expect((await rodar(e, depois(61))).map((v) => v.feito)).toEqual([
      { status: 'esperando', motivo: 'criacao_ia_desligada' },
      { status: 'esperando', motivo: 'criacao_ia_desligada' },
    ]);
    expect(simulado.doGenerateCalls).toHaveLength(0);
    expect((await pecas(id)).map((p) => p.piece_status)).toEqual(Array(5).fill('esperando'));

    // Ligada de novo: a mesma vez faz as peças das duas semanas, na mesma ordem.
    await ligarFlagDaEmpresa(api, 'criacao_ia', e.tenantId, true);
    await rodar(e, depois(122));
    const [p0, p1, p2, p3, p4] = await pecas(id);
    expect([p0, p1, p2, p3, p4].map((p) => [p!.piece_status, p!.piece_reason])).toEqual([
      ['pronta', null],
      ['esperando_foto', 'foto_a_produzir'],
      ['pronta', null],
      ['pronta', null],
      ['esperando', 'limite_de_videos'],
    ]);
    // O modelo, só nos dois posts do feed (o Story sai sem texto).
    expect(simulado.doGenerateCalls).toHaveLength(2);
    // A versão das regras de texto com que a peça foi conferida; o Story, sem texto, sem versão.
    expect([p0!.piece_rules_version, p2!.piece_rules_version, p3!.piece_rules_version]).toEqual([REGRAS_DE_TEXTO_VERSAO, null, REGRAS_DE_TEXTO_VERSAO]);
    // O pedido espera a aprovação até a hora do item, e não só as 72 horas; nada sai sem aprovação.
    for (const [n, hora] of [
      [0, as(dia(1), '18:00')],
      [3, as(dia(8), '18:00')],
    ] as const) {
      const p = await pedidoDoItem(itens[n]!);
      expect(p.status).toBe('aguardando_aprovacao');
      expect(new Date(p.expires_at).toISOString()).toBe(hora.toISOString());
    }
    // A "Foto a produzir" vai até a véspera do item às 14h, também no "A produzir" da marca.
    const aProduzir = await api.call('GET', `/v1/brand-photos/to-produce?brand_id=${e.brandId}`, { cookie: e.cookie });
    expect(aProduzir.status, JSON.stringify(aProduzir.body)).toBe(200);
    expect(aProduzir.body.items.map((i: { id: string; due_at: string }) => [i.id, i.due_at])).toEqual([[itens[1], as(dia(1), '14:00').toISOString()]]);
    // As peças na rota do plano proposto, sem agendamento nem conferência ainda.
    const semana1 = (await lote(e, id, SEG)).weeks[0]!.pieces;
    expect(semana1.map((p) => [p.status, p.scheduled_at, p.pre_publish_check])).toEqual([
      ['pronta', null, null],
      ['esperando_foto', null, null],
      ['pronta', null, null],
    ]);
    await executor.runCycle(20, { tenantIds: [e.tenantId] });
    expect((await pedidoDoItem(itens[0]!)).status).toBe('aguardando_aprovacao');
    await ligarFlagDaEmpresa(api, 'video_montado', e.tenantId, false);
  }, 120_000);

  it('o plano recusado ou cancelado e o item tirado: os pedidos das peças saem de Aprovações e nada se aprova nem publica', async () => {
    const e = await empresa('Brasa Plano Completo Recusa');
    const batata = await foto(e, 'Batata Rústica', 'A porção');
    const smash = await foto(e, 'Smash Clássico', 'O smash');
    const shake = await foto(e, 'Milk-shake', 'O shake');
    const recusado = await proposto(e, [
      { day: dia(1), format: 'foto', foto: batata },
      { day: dia(2), format: 'foto', foto: smash },
      { day: dia(3), format: 'foto', foto: shake },
    ]);
    await abrir(e, AGORA);
    await rodar(e, AGORA);
    expect((await pecas(recusado.id)).map((p) => p.piece_status)).toEqual(['pronta', 'pronta', 'pronta']);

    // A peça do calendário que ainda espera a aprovação não se aprova sozinha (nem no lote): é pela aprovação única.
    const [a0, a1, a2] = [await pedidoDoItem(recusado.itens[0]!), await pedidoDoItem(recusado.itens[1]!), await pedidoDoItem(recusado.itens[2]!)];
    const sozinha = await api.call('POST', `/v1/actions/${a0.id}/approve`, { cookie: e.cookie, body: { plan_hash: a0.plan_hash, code: await codigo(e) } });
    expect([sozinha.status, sozinha.body.code]).toEqual([409, 'peca-fora-do-calendario']);
    const noLote = await api.call('POST', '/v1/actions/approve-batch', { cookie: e.cookie, body: { items: [{ id: a0.id, plan_hash: a0.plan_hash }], code: await codigo(e) } });
    expect(noLote.status).toBe(409);
    expect((await pedido(a0.id)).status).toBe('aguardando_aprovacao');

    // Tirar um item tira o pedido da peça dele; voltar refaz a peça (sem o post de antes).
    expect((await api.call('POST', `/v1/content/plans/${recusado.id}/items/${recusado.itens[2]}/remove`, { cookie: e.cookie })).status).toBe(200);
    expect(await pedido(a2.id)).toMatchObject({ status: 'cancelada', status_reason: expect.stringContaining('item_tirado') });
    expect((await api.call('POST', `/v1/content/plans/${recusado.id}/items/${recusado.itens[2]}/restore`, { cookie: e.cookie })).status).toBe(200);
    expect(await pecaDe(recusado.itens[2]!)).toMatchObject({ status: 'proposto', piece_status: 'esperando', post_id: null });

    // Recusar o calendário: na mesma transação, os pedidos que esperavam saem, as semanas (também a vazia, já pronta) se
    // descartam e a peça que esperava sai; a volta seguinte não faz nada; nada sai.
    expect((await api.call('POST', `/v1/content/plans/${recusado.id}/reject`, { cookie: e.cookie })).status).toBe(200);
    expect([(await pedido(a0.id)).status, (await pedido(a1.id)).status]).toEqual(['cancelada', 'cancelada']);
    expect((await pedido(a0.id)).status_reason).toContain('plano_recusado');
    expect(await semanas(recusado.id)).toEqual([
      { week_start: SEG, first_week: true, status: 'descartada' },
      { week_start: dia(7), first_week: true, status: 'descartada' },
    ]);
    expect(await pecaDe(recusado.itens[2]!)).toMatchObject({ piece_status: 'fora', piece_reason: 'plano_recusado' });
    const chamadas = simulado.doGenerateCalls.length;
    await rodar(e, depois(61));
    expect(simulado.doGenerateCalls.length).toBe(chamadas);
    expect((await semanas(recusado.id)).map((s) => s.status)).toEqual(['descartada', 'descartada']);
    await executor.runCycle(20, { tenantIds: [e.tenantId] });
    const canais = await ownerQuery<{ status: string }>(
      `select c.status from liame.social_post_channel c join liame.social_post p on p.id = c.post_id where p.tenant_id = $1`,
      [e.tenantId],
    );
    expect(canais.every((c) => c.status !== 'publicado' && c.status !== 'publicando')).toBe(true);
    const depoisDeRecusar = await aprovarEAgendar(e.cookie, recusado.id, { items: [{ item_id: recusado.itens[0], plan_hash: a0.plan_hash }], code: await codigo(e) });
    expect([depoisDeRecusar.status, depoisDeRecusar.body.code]).toEqual([409, 'plano-nao-aprovavel']);

    // Cancelar (o "apagar" do plano que ainda não foi aprovado): o mesmo.
    const cancelado = await proposto(e, [{ day: dia(4), format: 'foto', foto: batata }]);
    await abrir(e, depois(62));
    await rodar(e, depois(62));
    const c0 = await pedidoDoItem(cancelado.itens[0]!);
    expect(c0.status).toBe('aguardando_aprovacao');
    expect((await api.call('POST', `/v1/content/plans/${cancelado.id}/cancel`, { cookie: e.cookie })).status).toBe(200);
    expect(await pedido(c0.id)).toMatchObject({ status: 'cancelada', status_reason: expect.stringContaining('plano_cancelado') });
    expect((await semanas(cancelado.id)).map((s) => s.status)).toEqual(['descartada', 'descartada']);
  }, 120_000);

  // ---------------------------------------------------------------- a aprovação única

  it('"Aprovar e agendar N itens": o código, o hash e o item que espera; o sucesso com a auditoria e o que ficou de fora; a repetição; o item aprovado depois; outra empresa, a permissão, a função e o corpo', async () => {
    const e = await empresa('Brasa Plano Completo Aprova');
    const fotos = [await foto(e, 'Batata Rústica', 'A porção'), await foto(e, 'Smash Clássico', 'O smash'), await foto(e, 'Milk-shake', 'O shake'), await foto(e, 'Balcão', 'O balcão')];
    const { id, itens } = await proposto(e, [
      { day: dia(1), format: 'foto', foto: fotos[0] },
      { day: dia(2), format: 'foto', foto: fotos[1] },
      { day: dia(3), format: 'foto', idea: 'Os anéis de cebola' },
      { day: dia(4), format: 'foto', foto: fotos[2] },
      { day: dia(8), format: 'foto', foto: fotos[3] },
    ]);
    // O item tirado antes de abrir: fica de fora, contado.
    expect((await api.call('POST', `/v1/content/plans/${id}/items/${itens[3]}/remove`, { cookie: e.cookie })).status).toBe(200);
    await abrir(e, AGORA);
    await rodar(e, AGORA);
    expect((await pecas(id)).map((p) => p.piece_status)).toEqual(['pronta', 'pronta', 'esperando_foto', null, 'pronta']);
    const dois = await comHash([itens[0]!, itens[1]!]);
    const [p0, p1] = [await pedidoDoItem(itens[0]!), await pedidoDoItem(itens[1]!)];
    const nadaMudou = async () => {
      expect([(await pedido(p0.id)).status, (await pedido(p1.id)).status]).toEqual(['aguardando_aprovacao', 'aguardando_aprovacao']);
      expect((await ownerQuery<{ status: string }>(`select status from liame.content_plan where id = $1`, [id]))[0]!.status).toBe('proposto');
    };
    // Desde a PC14, só o item aceito ou editado entra (o sem decisão, na `decisao-do-item.spec.ts`).
    await aceitar(e.cookie, id, [itens[0]!, itens[1]!]);

    // O código errado: nada muda.
    const errado = await aprovarEAgendar(e.cookie, id, { items: dois, code: '000000' });
    expect([errado.status, errado.body.code]).toEqual([401, 'codigo-invalido']);
    await nadaMudou();
    // Sem o código nem a chave: pede a confirmação, sem mudar nada.
    expect((await aprovarEAgendar(e.cookie, id, { items: dois })).body.code).toBe('confirme-que-e-voce');
    await nadaMudou();
    // O hash que mudou e o item que espera o material: 409 com a lista, no caminho de cada item, e nada agendado.
    const cod = await codigo(e);
    const mudou = await aprovarEAgendar(e.cookie, id, { items: [dois[0], { item_id: itens[1], plan_hash: 'f'.repeat(64) }, { item_id: itens[2], plan_hash: 'e'.repeat(64) }], code: cod });
    expect([mudou.status, mudou.body.code]).toEqual([409, 'itens-recusados']);
    expect(mudou.body.errors).toEqual([
      { path: 'items.1', message: 'a peça mudou depois que você abriu: confira de novo' },
      { path: 'items.2', message: 'a peça ainda espera o material ou está sendo feita: aprove depois' },
    ]);
    const tirado = await aprovarEAgendar(e.cookie, id, { items: [dois[0], { item_id: itens[3], plan_hash: 'e'.repeat(64) }, { item_id: randomUUID(), plan_hash: 'e'.repeat(64) }], code: cod });
    expect(tirado.body.errors).toEqual([
      { path: 'items.1', message: 'o item saiu do calendário' },
      { path: 'items.2', message: 'item não encontrado neste plano' },
    ]);
    await nadaMudou();

    // O sucesso, com o MESMO código (as recusas não o gastaram): o calendário aprovado, as duas peças agendadas.
    const ok = await aprovarEAgendar(e.cookie, id, { items: dois, code: cod });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ApproveAndScheduleContentPlanResponse.parse(ok.body)).toEqual({
      plan_id: id,
      plan_status: 'aprovado',
      scheduled: [itens[0], itens[1]],
      already_scheduled: [],
      left_out: { waiting_material: 1, in_production: 0, ready_not_sent: 1, not_ready: 0, removed: 1 },
    });
    const plano = (await ownerQuery<{ status: string; approved_by: string; content_hash: string | null }>(`select status, approved_by, content_hash from liame.content_plan where id = $1`, [id]))[0]!;
    expect(plano).toMatchObject({ status: 'aprovado', approved_by: e.userId });
    expect(plano.content_hash).toMatch(/^[0-9a-f]{64}$/);
    expect((await pecas(id)).map((p) => p.status)).toEqual(['aprovado', 'aprovado', 'aprovado', 'tirado', 'aprovado']);
    const [d0, d1] = [await pedido(p0.id), await pedido(p1.id)];
    expect([d0.status, d1.status]).toEqual(['aprovada', 'aprovada']);
    expect(new Date(d0.next_attempt_at!).toISOString()).toBe(as(dia(1), '18:00').toISOString());
    expect((await pecas(id)).map((p) => p.piece_approved_at !== null)).toEqual([true, true, false, false, false]);
    expect(await ownerQuery(`select 1 from liame.approval where action_request_id in ($1, $2)`, [p0.id, p1.id])).toHaveLength(2);
    // Uma linha na auditoria: a contagem e os ids, sem o texto das peças.
    const trilha = await ownerQuery<{ after: Record<string, unknown> }>(
      `select "after" from liame.audit_event where tenant_id = $1 and action = 'plano_conteudo.aprovar_e_agendar' and resource_id = $2 order by chain_seq`,
      [e.tenantId, id],
    );
    expect(trilha).toHaveLength(1);
    expect(trilha[0]!.after).toMatchObject({ agendados: 2, itens: [itens[0], itens[1]], ja_agendados: 0, calendario_aprovado: true });
    expect(JSON.stringify(trilha[0]!.after)).not.toContain('Bateu a fome');
    // Agendada, sai só na hora marcada: o executor não publica antes.
    await executor.runCycle(20, { tenantIds: [e.tenantId] });
    expect((await pedido(p0.id)).status).toBe('aprovada');

    // A repetição com os mesmos itens: nada de novo, sem pedir o código.
    const repetida = await aprovarEAgendar(e.cookie, id, { items: dois });
    expect(repetida.status, JSON.stringify(repetida.body)).toBe(200);
    expect(repetida.body).toMatchObject({ scheduled: [], already_scheduled: [itens[0], itens[1]] });
    expect(await ownerQuery(`select 1 from liame.approval where action_request_id in ($1, $2)`, [p0.id, p1.id])).toHaveLength(2);

    // O item que esperava a foto, aprovado depois pela mesma rota.
    const anel = await foto(e, 'Anéis de cebola', 'Os anéis');
    const ligada = await api.call('POST', `/v1/brand-photos/to-produce/${itens[2]}/photo`, { cookie: e.cookie, body: { photo_id: anel } });
    expect(ligada.status, JSON.stringify(ligada.body)).toBe(200);
    await rodar(e, depois(30));
    expect((await pecaDe(itens[2]!)).piece_status).toBe('pronta');
    await aceitar(e.cookie, id, [itens[2]!]);
    const tarde =await aprovarEAgendar(e.cookie, id, { items: await comHash([itens[2]!]), code: await codigo(e) });
    expect(tarde.status, JSON.stringify(tarde.body)).toBe(200);
    expect(tarde.body).toMatchObject({ scheduled: [itens[2]], already_scheduled: [], left_out: { waiting_material: 0, ready_not_sent: 1, removed: 1 } });
    expect((await pedidoDoItem(itens[2]!)).status).toBe('aprovada');

    // Outra empresa não acha o plano; quem não aprova post não aprova o plano; a função desligada; o corpo inválido.
    const outra = await empresa('Brasa Plano Completo Outra');
    const deFora = await aprovarEAgendar(outra.cookie, id, { items: await comHash([itens[4]!]), code: await codigo(outra) });
    expect([deFora.status, deFora.body.code]).toEqual([404, 'nao-encontrado']);
    const relatorios = await membro(e, 'so_relatorios');
    expect((await aprovarEAgendar(relatorios, id, { items: await comHash([itens[4]!]), code: '123456' })).status).toBe(403);
    await ligarFlagDaEmpresa(api, 'criacao_ia', e.tenantId, false);
    expect((await aprovarEAgendar(e.cookie, id, { items: await comHash([itens[4]!]), code: await codigo(e) })).body.code).toBe('funcao-desligada');
    await ligarFlagDaEmpresa(api, 'criacao_ia', e.tenantId, true);
    const um = await comHash([itens[4]!]);
    for (const corpo of [
      { items: [] },
      { items: [{ item_id: 'x', plan_hash: 'a'.repeat(64) }] },
      { items: [{ item_id: itens[4], plan_hash: 'x' }] },
      { items: um, code: '12' },
      { items: um, code: '123456', extra: true },
      { items: [...um, ...um], code: '123456' },
    ]) {
      expect((await aprovarEAgendar(e.cookie, id, corpo)).status, JSON.stringify(corpo)).toBe(400);
    }
    expect((await pedidoDoItem(itens[4]!)).status).toBe('aguardando_aprovacao');
  }, 120_000);

  // ---------------------------------------------------------------- o ajuste da semana

  it('o ajuste da semana com a função: muda a peça feita e não aprovada (refeita, o pedido de antes sai), em qualquer semana, e pula a aprovada', async () => {
    const e = await empresa('Brasa Plano Completo Ajuste');
    const fotos = [await foto(e, 'Batata Rústica', 'A porção'), await foto(e, 'Smash Clássico', 'O smash'), await foto(e, 'Milk-shake', 'O shake')];
    const { id, itens } = await proposto(e, [
      { day: dia(1), format: 'foto', foto: fotos[0] },
      { day: dia(2), format: 'foto', foto: fotos[1] },
      { day: dia(8), format: 'foto', foto: fotos[2] },
    ]);
    // O mix com as três fotos (a R3 conta o plano inteiro): a mudança só fica de fora pelo que o teste quer provar.
    await ownerQuery(`update liame.content_plan set mix = '{"reels": 1, "carrossel": 1, "foto": 3, "story": 1}'::jsonb where id = $1`, [id]);
    await abrir(e, AGORA);
    await rodar(e, AGORA);
    const antes = [await pedidoDoItem(itens[0]!), await pedidoDoItem(itens[1]!), await pedidoDoItem(itens[2]!)];
    // Só o segundo agendado: o primeiro e o terceiro ficam com a peça pronta e não aprovada (o primeiro, aceito).
    await aceitar(e.cookie, id, [itens[0]!, itens[1]!]);
    expect((await aprovarEAgendar(e.cookie, id, { items: await comHash([itens[1]!]), code: await codigo(e) })).status).toBe(200);

    // O ajuste proposto, como a rotina gravaria: a hora de cada um dos três passa das 18h para as 12h. A R4 não conta a peça
    // ainda não aprovada do próprio item como um uso de antes da foto (sem isso, todo item com a peça feita ficaria de fora
    // por `regras`, a foto "repetida" com ela mesma no mesmo dia).
    const mudanca = (item: string, day: string) => ({
      item_id: item,
      day,
      rule: 'hora_que_rendeu' as const,
      kind: 'hora' as const,
      before: { time: '18:00' },
      after: { time: '12:00' },
      reason: 'A hora que rendeu mais ganha espaço.',
      outcome: null,
      skipped_reason: null,
    });
    const mudancas = [mudanca(itens[0]!, dia(1)), mudanca(itens[1]!, dia(2)), mudanca(itens[2]!, dia(8))];
    const mix = { reels: 1, carrossel: 1, foto: 1, story: 1 };
    const hash = hashDoAjuste(id, SEG, mudancas, mix);
    const planoAgora = (await ownerQuery<{ content_hash: string }>(`select content_hash from liame.content_plan where id = $1`, [id]))[0]!.content_hash;
    const ajuste = randomUUID();
    await ownerQuery(
      `insert into liame.content_plan_adjustment (id, tenant_id, plan_id, week_start, status, weeks, changes, rules, basis, mix_before, mix_after, content_hash, plan_hash_before, expires_at)
       values ($1, $2, $3, $4::date, 'proposto', '[]'::jsonb, $5::jsonb, '[]'::jsonb, '{"measured_items": 0, "formats": [], "bands": [], "winner": null}'::jsonb, $6::jsonb, $6::jsonb, $7, $8, $9)`,
      [ajuste, e.tenantId, id, SEG, JSON.stringify(mudancas), JSON.stringify(mix), hash, planoAgora, as(dia(7), '09:00').toISOString()],
    );
    const r = await api.call('POST', `/v1/content/plans/${id}/adjustments/${ajuste}/approve`, { cookie: e.cookie, body: { content_hash: hash } });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.changes.map((m: { item_id: string; outcome: string; skipped_reason: string | null }) => [m.item_id, m.outcome, m.skipped_reason])).toEqual([
      [itens[0], 'aplicada', null],
      [itens[1], 'pulada', 'peca_aprovada'],
      [itens[2], 'aplicada', null],
    ]);
    // O que mudou: a hora nova e a peça de novo na fila, sem o post de antes; o pedido de antes saiu de Aprovações.
    const [m0, m1, m2] = await pecas(id);
    expect([m0, m1, m2].map((p) => [p!.time, p!.piece_status, p!.post_id === null])).toEqual([
      ['12:00', 'esperando', true],
      ['18:00', 'pronta', false],
      ['12:00', 'esperando', true],
    ]);
    expect(await pedido(antes[0]!.id)).toMatchObject({ status: 'cancelada', status_reason: expect.stringContaining('item_ajustado') });
    // A peça refeita zera a decisão, como a troca (PC14, parte 2): o aceite era da peça de antes. A agendada, pulada, fica aceita.
    const decisoes = await ownerQuery<{ decision: string | null }>(`select decision from liame.content_plan_item where plan_id = $1 order by day, time_local, position`, [id]);
    expect(decisoes.map((d) => d.decision)).toEqual([null, 'aceito', null]);
    expect((await pedido(antes[1]!.id)).status).toBe('aprovada');
    expect((await pedido(antes[2]!.id)).status).toBe('cancelada');
    expect((await semanas(id)).map((s) => s.status)).toEqual(['preparando', 'preparando']);
    // Só as duas peças que mudaram voltam ao modelo, com a hora nova.
    simulado.doGenerateCalls.length = 0;
    await rodar(e, depois(180));
    expect(simulado.doGenerateCalls).toHaveLength(2);
    const refeita = await pecaDe(itens[0]!);
    expect(refeita.piece_status).toBe('pronta');
    const novo = (await ownerQuery<{ publish_at: Date }>(`select publish_at from liame.social_post where id = $1`, [refeita.post_id]))[0]!;
    expect(new Date(novo.publish_at).toISOString()).toBe(as(dia(1), '12:00').toISOString());
  }, 120_000);

  // ---------------------------------------------------------------- a conferência antes de publicar

  it('a conferência antes de publicar o post agendado pela aprovação única: as quatro falhas com o motivo na peça, o caminho feliz, o post de outro caminho e o executor', async () => {
    const e = await empresa('Brasa Plano Completo Confere');
    const fotos = [await foto(e, 'Batata Rústica', 'A porção'), await foto(e, 'Smash Clássico', 'O smash'), await foto(e, 'Milk-shake', 'O shake')];
    const { id, itens } = await proposto(e, [
      { day: dia(1), format: 'foto', foto: fotos[0] },
      { day: dia(2), format: 'foto', foto: fotos[1] },
      { day: dia(3), format: 'foto', foto: fotos[2] },
    ]);
    await abrir(e, AGORA);
    await rodar(e, AGORA);
    await aceitar(e.cookie, id, [itens[0]!, itens[1]!]);
    expect((await aprovarEAgendar(e.cookie, id, { items: await comHash([itens[0]!, itens[1]!]), code: await codigo(e) })).status).toBe(200);
    const alvo = itens[0]!;
    const naPeca = async () => {
      const p = await pecaDe(alvo);
      expect(p.piece_checked_at).not.toBeNull();
      return { primeiro: p.piece_reason, todos: p.piece_check_failed };
    };

    // O caminho feliz: as quatro conferências passam, e a peça guarda que passou (a lista vazia).
    expect(await conferir(e, alvo)).toMatchObject({ ok: true });
    expect(await naPeca()).toEqual({ primeiro: null, todos: [] });

    // 1. O produto que saiu de venda (a R7, com a lista do cardápio): não sai, com o motivo.
    await ownerQuery(`update liame.content_plan_item set product_code = 'SMASH2' where id = $1`, [alvo]);
    produtosAVenda = new Set(['TRIO08']);
    expect(await conferir(e, alvo)).toEqual({ ok: false, reason: 'recusado', mensagem: PRODUTO_FORA_DE_VENDA });
    expect(await naPeca()).toEqual({ primeiro: 'produto_fora_de_venda', todos: ['produto_fora_de_venda'] });
    produtosAVenda = new Set(['SMASH2']);
    expect(await conferir(e, alvo)).toMatchObject({ ok: true });
    // Sem a lista do cardápio (nula, como hoje), a R7 não barra.
    produtosAVenda = null;
    expect(await conferir(e, alvo)).toMatchObject({ ok: true });

    // 2. A mídia que saiu de Fotos.
    await ownerQuery(`update liame.brand_photo set removed_at = now() where id = $1`, [fotos[0]]);
    expect(await conferir(e, alvo)).toMatchObject({ ok: false, reason: 'recusado', mensagem: expect.stringContaining('foto deste post foi apagada') });
    expect(await naPeca()).toEqual({ primeiro: 'midia_fora_de_fotos', todos: ['midia_fora_de_fotos'] });
    await ownerQuery(`update liame.brand_photo set removed_at = null where id = $1`, [fotos[0]]);

    // 3. A conta desconectada (a Página).
    await ownerQuery(`update liame.connected_account set status = 'desconectada' where id = $1`, [e.pagina!.id]);
    expect(await conferir(e, alvo)).toMatchObject({ ok: false, reason: 'recusado', mensagem: expect.stringContaining('não está conectada à marca agora') });
    expect(await naPeca()).toEqual({ primeiro: 'conta_desconectada', todos: ['conta_desconectada'] });

    // 4. As regras de texto mudaram depois da peça (junto com a conta: as duas, na ordem, e a frase da primeira).
    await ownerQuery(`update liame.content_plan_item set piece_rules_version = $2 where id = $1`, [alvo, REGRAS_DE_TEXTO_VERSAO - 1]);
    expect(await conferir(e, alvo)).toMatchObject({ ok: false, mensagem: expect.stringContaining('não está conectada à marca agora') });
    expect(await naPeca()).toEqual({ primeiro: 'conta_desconectada', todos: ['conta_desconectada', 'regras_mudaram'] });
    await ownerQuery(`update liame.connected_account set status = 'ativa' where id = $1`, [e.pagina!.id]);
    expect(await conferir(e, alvo)).toEqual({ ok: false, reason: 'recusado', mensagem: REGRAS_MUDARAM });
    expect(await naPeca()).toEqual({ primeiro: 'regras_mudaram', todos: ['regras_mudaram'] });

    // O post de outro caminho (a peça aprovada sozinha, em Aprovações) segue só com a conferência de sempre.
    const outro = await pedidoDoItem(itens[2]!);
    const sozinha = await api.call('POST', `/v1/actions/${outro.id}/approve`, { cookie: e.cookie, body: { plan_hash: outro.plan_hash, code: await codigo(e) } });
    expect(sozinha.status, JSON.stringify(sozinha.body)).toBe(200);
    await ownerQuery(`update liame.content_plan_item set piece_rules_version = 1 where id = $1`, [itens[2]]);
    expect(await conferir(e, itens[2]!)).toMatchObject({ ok: true });
    expect((await pecaDe(itens[2]!)).piece_checked_at).toBeNull();

    // Pelo executor, na hora de sair: o pedido falha com a frase (o aviso de hoje do post que não sai) e a peça mostra o
    // motivo na rota das peças.
    const doAlvo = await pedidoDoItem(alvo);
    const umMinutoAtras = new Date(Date.now() - 60_000).toISOString();
    await ownerQuery(`update liame.organization set timezone = $2 where id = $1`, [e.tenantId, fusoComAHora(12)]);
    await ownerQuery(`update liame.social_post set publish_at = $2::timestamptz where id = (select post_id from liame.content_plan_item where id = $1)`, [alvo, umMinutoAtras]);
    await ownerQuery(`update liame.action_request set next_attempt_at = now() - interval '1 second', before_state = jsonb_set(before_state, '{hora}', to_jsonb($2::text)) where id = $1`, [doAlvo.id, umMinutoAtras]);
    await executor.executeBatch(20, { tenantIds: [e.tenantId] });
    expect(await pedido(doAlvo.id)).toMatchObject({ status: 'falhou', status_reason: REGRAS_MUDARAM });
    await ownerQuery(`update liame.organization set timezone = $2 where id = $1`, [e.tenantId, SP]);
    const naRota = (await lote(e, id, SEG)).weeks[0]!.pieces.find((p) => p.item_id === alvo)!;
    expect(naRota.pre_publish_check).toMatchObject({ failed: ['regras_mudaram'] });
    expect(naRota.scheduled_at).not.toBeNull();
  }, 120_000);

  // ---------------------------------------------------------------- as regras do banco

  it('as regras novas da 0192 (V119): a versão das regras, a conferência só da peça agendada e só os quatro motivos', async () => {
    const e = await empresa('Brasa Plano Completo Regras', ['plano_conteudo']);
    const { itens } = await proposto(e, [{ day: dia(1), format: 'foto' }]);
    const item = itens[0]!;
    const muda = (sets: string) => ownerQuery(`update liame.content_plan_item set ${sets} where id = $1 returning id`, [item]);
    await expect(muda('piece_rules_version = 0')).rejects.toMatchObject({ code: '23514', constraint: 'content_plan_item_peca_regras' });
    expect(await muda(`piece_rules_version = ${REGRAS_DE_TEXTO_VERSAO}`)).toHaveLength(1);
    // A conferência só na peça agendada, com a hora e a lista juntas, e só os quatro motivos.
    await expect(muda(`piece_checked_at = now(), piece_check_failed = '{}'`)).rejects.toMatchObject({ code: '23514', constraint: 'content_plan_item_peca_conferida' });
    expect(await muda(`piece_approved_at = now()`)).toHaveLength(1);
    await expect(muda(`piece_checked_at = now()`)).rejects.toMatchObject({ code: '23514', constraint: 'content_plan_item_peca_conferida' });
    await expect(muda(`piece_check_failed = '{}'`)).rejects.toMatchObject({ code: '23514', constraint: 'content_plan_item_peca_conferida' });
    await expect(muda(`piece_checked_at = now(), piece_check_failed = '{outro_motivo}'`)).rejects.toMatchObject({ code: '23514', constraint: 'content_plan_item_peca_conferida' });
    expect(await muda(`piece_checked_at = now(), piece_check_failed = '{}'`)).toHaveLength(1);
    expect(await muda(`piece_check_failed = '{produto_fora_de_venda,midia_fora_de_fotos,conta_desconectada,regras_mudaram}'`)).toHaveLength(1);
  });

  // ---------------------------------------------------------------- "Outro texto" na peça (P47; D-PC-23)

  it('"Outro texto": conta uma troca, refaz a peça pelo caminho de sempre (o mesmo prompt e o mesmo contexto) e recusa antes de mudar', async () => {
    const e = await empresa('Brasa Plano Completo Outro Texto');
    const batata = await foto(e, 'Batata Rústica', 'A porção');
    const shake = await foto(e, 'Milk-shake', 'O shake');
    const { id, itens } = await proposto(e, [
      { day: dia(1), format: 'foto', foto: batata },
      { day: dia(2), format: 'story', foto: shake },
      { day: dia(3), format: 'foto' },
    ]);
    await abrir(e, AGORA);
    await rodar(e, AGORA);
    const [foto0, story, semFoto] = itens as [string, string, string];
    expect((await pecaDe(foto0)).piece_status).toBe('pronta');
    const antes = await pedidoDoItem(foto0);
    expect(antes.status).toBe('aguardando_aprovacao');
    const outro = (item: string, cookie = e.cookie) => api.call('POST', `/v1/content/plans/${id}/items/${item}/other-text`, { cookie });
    const trocas = async () => (await ownerQuery<{ swaps_used: number }>(`select swaps_used from liame.content_plan where id = $1`, [id]))[0]!.swaps_used;

    // As recusas, sem mudar nada: o Story (sem texto), a peça que espera a foto, as trocas acabadas, a peça aprovada.
    const doStory = await outro(story);
    expect([doStory.status, doStory.body.code]).toEqual([409, 'peca-sem-texto']);
    expect((await outro(semFoto)).body.code).toBe('peca-nao-pronta');
    await ownerQuery(`update liame.content_plan set swaps_used = 20 where id = $1`, [id]);
    const esgotadas = await outro(foto0);
    expect([esgotadas.status, esgotadas.body.code]).toEqual([409, 'trocas-esgotadas']);
    await ownerQuery(`update liame.action_request set status = 'aprovada' where id = $1`, [antes.id]);
    await ownerQuery(`update liame.content_plan set swaps_used = 3 where id = $1`, [id]);
    expect((await outro(foto0)).body.code).toBe('peca-aprovada');
    await ownerQuery(`update liame.action_request set status = 'aguardando_aprovacao' where id = $1`, [antes.id]);
    expect(await trocas()).toBe(3);
    expect(await pecaDe(foto0)).toMatchObject({ piece_status: 'pronta', post_id: expect.any(String) });
    expect((await pedido(antes.id)).status).toBe('aguardando_aprovacao');

    // O caminho feliz: o texto escrito à mão e a decisão saem, a troca conta, o pedido de antes sai de Aprovações e a peça
    // volta à fila da semana; na volta seguinte, o Social media escreve de novo, com o mesmo prompt e o mesmo contexto.
    await ownerQuery(`update liame.content_plan_item set person_text = 'O meu texto.', decision = 'editado' where id = $1`, [foto0]);
    const chamadas = simulado.doGenerateCalls.length;
    const primeira = JSON.stringify(simulado.doGenerateCalls.find((c) => JSON.stringify(c.prompt).includes('A ideia 0'))?.prompt ?? null);
    const r = await outro(foto0);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.plan.swaps_used).toBe(4);
    expect(await pedido(antes.id)).toMatchObject({ status: 'cancelada', status_reason: expect.stringContaining('outro_texto') });
    expect(await pecaDe(foto0)).toMatchObject({ status: 'proposto', piece_status: 'esperando', post_id: null });
    expect((await ownerQuery<{ person_text: string | null; decision: string | null }>(`select person_text, decision from liame.content_plan_item where id = $1`, [foto0]))[0]).toEqual({ person_text: null, decision: null });
    const trilha = await ownerQuery<{ after: { item_id: string; swaps_used: number } }>(`select "after" from liame.audit_event where tenant_id = $1 and action = 'plano_conteudo.outro_texto' order by chain_seq`, [e.tenantId]);
    expect(trilha.map((t) => t.after)).toEqual([{ item_id: foto0, swaps_used: 4 }]);
    await rodar(e, depois(5));
    expect(simulado.doGenerateCalls.length).toBe(chamadas + 1);
    expect(primeira).not.toBe('null');
    expect(JSON.stringify(simulado.doGenerateCalls.at(-1)?.prompt)).toBe(primeira);
    expect((await pecaDe(foto0)).piece_status).toBe('pronta');
    const depoisDoOutro = await pedidoDoItem(foto0);
    expect(depoisDoOutro.id).not.toBe(antes.id);
    expect(depoisDoOutro.status).toBe('aguardando_aprovacao');

    // O item tirado e quem não cria post; nada mais contou.
    expect((await api.call('POST', `/v1/content/plans/${id}/items/${story}/remove`, { cookie: e.cookie })).status).toBe(200);
    expect((await outro(story)).body.code).toBe('item-fora');
    const relatorios = await membro(e, 'so_relatorios');
    expect((await outro(foto0, relatorios)).status).toBe(403);
    expect(await trocas()).toBe(4);
  }, 120_000);
});
