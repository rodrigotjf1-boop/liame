import { randomUUID } from 'node:crypto';
import { ContentPlanPiecesResponse } from '@liame/contracts';
import { createDatabase, type Database } from '@liame/database';
import { MockLanguageModelV4 } from 'ai/test';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BudgetService } from '../../src/actions/budget.service.js';
import { AiGateway } from '../../src/ai/gateway.js';
import { ModelosIa } from '../../src/ai/modelos.js';
import { naTransacaoDaEmpresa } from '../../src/ai/na-empresa.js';
import { currentStep, totpCode } from '../../src/auth/totp.js';
import { loadConfig } from '../../src/config.js';
import { diaNoFuso, instanteLocal, somarDias } from '../../src/conteudo/pecas.js';
import { currentTx } from '../../src/context/request-context.js';
import { FlagService } from '../../src/flags/flag.service.js';
import { ultimoUsoDaR4, usoQuePrendeAFoto } from '../../src/fotos/biblioteca.js';
import { ARMAZEM_DE_IMAGENS, type ArmazemNaMemoria } from '../../src/imagens/armazem.js';
import { KillSwitchService } from '../../src/kill-switch/kill-switch.service.js';
import { PostsService } from '../../src/posts/posts.service.js';
import { ActionExecutor } from '../../src/worker/action-executor.js';
import { PecasDaSemanaLoop } from '../../src/worker/pecas-da-semana-loop.js';
import { PecasDaSemanaService } from '../../src/worker/pecas-da-semana.service.js';
import { ownerQuery, resetIpRateLimits, startApi, type TestApi } from '../helpers/api.js';
import * as ia from '../helpers/ia.js';
import { ligarFlagDaEmpresa } from '../helpers/meta-de-mentira.js';
import { type EmpresaComCanais, empresaComCanais, fotoGuardada, videoGuardado } from '../helpers/posts-semeados.js';
import { APP_URL, hasDb } from './env.js';

// PC6, parte 1 (`plano-conteudo.md` §7.4 e §13; D-PC-3, D-PC-22, D-PC-24 e D-PC-25; migration 0176): as peças da semana,
// contra o Postgres e com o modelo de IA simulado (nenhum fornecedor é chamado, a Meta não é chamada). O que se prova aqui:
//   - a semana que começa em menos de 5 dias abre na aprovação (o lote em até 24 horas) e a seguinte só no dia do lote
//     (5 dias antes); uma vez só;
//   - cada peça vira o post na Agenda e o pedido em Aprovações, feito pelo Social media em nome de quem aprovou o
//     calendário, com o mesmo prompt dos posts dele (a tarefa `social_post`); o custo vai ao plano;
//   - a foto: o post de foto; o carrossel com as fotos do mesmo produto, e o que vira foto sem elas; o Story sem o modelo;
//   - a "Foto a produzir": espera até a véspera do item às 14h (na semana da aprovação) e entra sozinha quando chega; a que
//     não chega vira outra de Fotos (R4); a que não tem outra sai, com o motivo; na semana seguinte, o prazo é a véspera do
//     lote, e a troca acontece quando o lote abre;
//   - o lote aprovado de uma vez com o código do app (tudo ou nada: o post que não é peça barra o lote inteiro, sem gastar
//     o código), a peça tirada (o pedido recusado) e nada publicado sem aprovação;
//   - sem a IA, a semana espera sem chamar o modelo; as regras novas das tabelas (V119) e o post apagado (V185).
// O relógio é fixo no dia da semana (V194): a quinta-feira que vem às 10h no fuso da loja, e a segunda depois dela.

const SP = 'America/Sao_Paulo';
const HOJE = diaNoFuso(new Date(), SP);
const diaDaSemana = new Date(`${HOJE}T12:00:00Z`).getUTCDay();
/** A quinta-feira que vem (de 1 a 7 dias depois de hoje): o dia em que o calendário é aprovado. */
const QUINTA = somarDias(HOJE, (4 - diaDaSemana + 7) % 7 || 7);
const AGORA = instanteLocal(QUINTA, '10:00', SP);
/** A segunda-feira depois da quinta: a semana dela começa em 4 dias (abre na aprovação). */
const SEG = somarDias(QUINTA, 4);
const dia = (n: number) => somarDias(SEG, n);
const as = (d: string, hora: string) => instanteLocal(d, hora, SP);

// A marca do teste não tem cardápio: sem o link do post, o "link da bio" seria barrado (`link_que_nao_existe`).
const IG = 'Bateu a fome? Sai quentinho da chapa. 🍔\nPassa aqui no Centro.';
const FB = 'Bateu a fome? Sai quentinho da chapa.\nPassa aqui no Centro.';
const CHAVES = ['plano_conteudo', 'ia', 'stories', 'videos'] as const;

type Peca = { id: string; format: string; piece_status: string | null; piece_reason: string | null; piece_notes: string[] | null; post_id: string | null; produced_photo_id: string | null };

describe.skipIf(!hasDb)('as peças da semana (PC6, parte 1)', () => {
  let api: TestApi;
  let database: Database;
  let flags: FlagService;
  let armazem: ArmazemNaMemoria;
  let modelos: ia.ModelosDeTeste;
  let rota: { provider: string; model: string };
  let servico: PecasDaSemanaService;
  let loop: PecasDaSemanaLoop;
  let executor: ActionExecutor;

  /** O que o modelo simulado escreve, pelo pedido que recebeu (a mensagem e o contexto, como texto). */
  let responder: (pedido: string) => unknown = () => ({});
  const simulado = new MockLanguageModelV4({
    doGenerate: async (opcoes) => ({
      content: [{ type: 'text' as const, text: JSON.stringify(responder(JSON.stringify(opcoes.prompt))) }],
      finishReason: { unified: 'stop' as const, raw: undefined },
      usage: ia.uso(1500, 200),
      warnings: [],
    }),
  });
  /** A referência que o contexto deu à foto do produto (F1, F2…), pela linha do contexto que o sistema escreve (V184). */
  const refDo = (pedido: string, produto: string): string | null => {
    const marca = `produto \\"${produto}\\"`;
    const i = pedido.indexOf(marca);
    if (i < 0) return null;
    const antes = pedido.slice(0, i);
    const f = antes.lastIndexOf('- F');
    return f < 0 ? null : antes.slice(f + 2, antes.indexOf(':', f));
  };
  const textos = [
    { canal: 'instagram', texto: IG },
    { canal: 'facebook', texto: FB },
  ];
  const aPrimeira = () => ({ foto: 'F1', sem_foto: '', textos });
  /** O texto do Story (PC19): outro modelo simulado, na rota da tarefa dele, para as contagens do Social não misturarem. */
  const TEXTO_DO_STORY = 'O combo da casa te espera hoje.';
  let textoDoStory: () => unknown = () => ({ texto: TEXTO_DO_STORY });
  const doStory = new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: 'text' as const, text: JSON.stringify(textoDoStory()) }],
      finishReason: { unified: 'stop' as const, raw: undefined },
      usage: ia.uso(900, 30),
      warnings: [],
    }),
  });
  let rotaDoStory: { provider: string; model: string };
  /** Os textos dos cartões do carrossel criado (PC20, parte 3): outro modelo simulado, na rota da tarefa dele. */
  const CARTOES = ['O smash da casa, de perto', '1. Pão feito na casa todo dia', '2. Feito na chapa', 'Salve para o próximo lanche'];
  let textoDosCartoes: (pedido: string) => unknown = () => ({ cartoes: CARTOES });
  const doCartoes = new MockLanguageModelV4({
    doGenerate: async (opcoes) => ({
      content: [{ type: 'text' as const, text: JSON.stringify(textoDosCartoes(JSON.stringify(opcoes.prompt))) }],
      finishReason: { unified: 'stop' as const, raw: undefined },
      usage: ia.uso(2400, 110),
      warnings: [],
    }),
  });
  let rotaDosCartoes: { provider: string; model: string };

  beforeAll(async () => {
    api = await startApi();
    await resetIpRateLimits();
    database = createDatabase({ connectionString: APP_URL, max: 8, applicationName: 'liame-test' });
    flags = api.app.get(FlagService);
    armazem = api.app.get(ARMAZEM_DE_IMAGENS);
    // O modelo de IA é o simulado: nenhum fornecedor é chamado. A rota da tarefa tem nome fixo e ninguém apaga (V76).
    modelos = new ia.ModelosDeTeste(loadConfig());
    api.app.get(ModelosIa).modelo = (provider, model) => modelos.modelo(provider, model);
    rota = await ia.rotaCompartilhada(modelos, 'social_post', simulado);
    rotaDoStory = await ia.rotaCompartilhada(modelos, 'social_story', doStory);
    rotaDosCartoes = await ia.rotaCompartilhada(modelos, 'social_cartoes', doCartoes);
    servico = new PecasDaSemanaService(database, flags, api.app.get(AiGateway), api.app.get(PostsService));
    loop = new PecasDaSemanaLoop(database, servico);
    executor = new ActionExecutor(database, api.app.get(BudgetService), api.app.get(KillSwitchService), flags);
  }, 120_000);
  beforeEach(async () => {
    responder = aPrimeira;
    modelos.porChave.set(`${rota.provider}/${rota.model}`, simulado);
    modelos.porChave.set(`${rotaDoStory.provider}/${rotaDoStory.model}`, doStory);
    modelos.porChave.set(`${rotaDosCartoes.provider}/${rotaDosCartoes.model}`, doCartoes);
    simulado.doGenerateCalls.length = 0;
    doStory.doGenerateCalls.length = 0;
    doCartoes.doGenerateCalls.length = 0;
    textoDoStory = () => ({ texto: TEXTO_DO_STORY });
    textoDosCartoes = () => ({ cartoes: CARTOES });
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
  /** Uma foto pronta, com o produto e a descrição que a empresa escreveu. */
  async function foto(e: EmpresaComCanais, produto: string, descricao = ''): Promise<string> {
    const f = await fotoGuardada(e, armazem, { largura: 1080, altura: 1080 });
    await ownerQuery(`update liame.brand_photo set product = $2, description = $3 where id = $1`, [f.id, produto, descricao]);
    return f.id;
  }
  /** A empresa com o Instagram e a Página, Minha marca salva e as chaves das peças ligadas. */
  async function empresa(nome: string, chaves: ReadonlyArray<(typeof CHAVES)[number]> = CHAVES): Promise<EmpresaComCanais> {
    const e = await empresaComCanais(api, nome);
    await ownerQuery(`update liame.organization set timezone = $2 where id = $1`, [e.tenantId, SP]);
    const salvo = await api.call('PUT', '/v1/brand-dossier', { cookie: e.cookie, body: { brand_id: e.brandId, base_version: 0, content: dossie } });
    expect(salvo.status, JSON.stringify(salvo.body)).toBe(200);
    for (const flag of chaves) await ligarFlagDaEmpresa(api, flag, e.tenantId, true);
    return e;
  }
  type ItemDoTeste = { day: string; time?: string; format: 'foto' | 'carrossel' | 'reels' | 'story'; foto?: string; idea?: string };
  /** O plano aprovado como a aprovação do calendário o deixa (PC5, parte 3a), com os itens aprovados. */
  async function plano(e: EmpresaComCanais, itens: ItemDoTeste[], o: { de?: string; ate?: string; aprovadoEm?: Date } = {}): Promise<{ id: string; itens: string[] }> {
    const id = randomUUID();
    await ownerQuery(
      `insert into liame.content_plan (id, tenant_id, brand_id, status, from_day, to_day, objective, channels, mix, content_hash, approved_by, approved_at, created_by, summary)
       values ($1, $2, $3, 'aprovado', $4::date, $5::date, 'engajamento', '["instagram", "pagina"]'::jsonb, '{"reels": 1, "carrossel": 1, "foto": 1, "story": 1}'::jsonb,
               $6, $7, $8::timestamptz, $7, 'Plano do teste.')`,
      [id, e.tenantId, e.brandId, o.de ?? SEG, o.ate ?? dia(13), 'c'.repeat(64), e.userId, (o.aprovadoEm ?? new Date(AGORA.getTime() - 60_000)).toISOString()],
    );
    const ids: string[] = [];
    for (const [n, i] of itens.entries()) {
      const itemId = randomUUID();
      ids.push(itemId);
      const produzir = i.foto ? null : JSON.stringify({ what: 'A foto do dia', format: i.format === 'reels' ? 'video' : 'foto', due: somarDias(i.day, -1) });
      await ownerQuery(
        `insert into liame.content_plan_item (id, tenant_id, plan_id, position, day, time_local, format, pillar, metric, photo_id, photo_to_produce, idea, why, status, checks)
         values ($1, $2, $3, $4, $5::date, $6::time, $7, 'produto', 'salvos', $8, $9::jsonb, $10, 'O objetivo pede salvos.', 'aprovado', '[]'::jsonb)`,
        [itemId, e.tenantId, id, n, i.day, i.time ?? '18:00', i.format, i.foto ?? null, produzir, i.idea ?? 'O smash da casa, de perto'],
      );
    }
    return { id, itens: ids };
  }
  const pecas = (planId: string) =>
    ownerQuery<Peca>(
      `select id, format, piece_status, piece_reason, piece_notes, post_id, produced_photo_id from liame.content_plan_item where plan_id = $1 order by day, time_local, position`,
      [planId],
    );
  const semanas = (planId: string) =>
    ownerQuery<{ week_start: string; first_week: boolean; status: string; ready_at: Date | null }>(
      `select to_char(week_start, 'YYYY-MM-DD') as week_start, first_week, status, ready_at from liame.content_plan_week where plan_id = $1 order by week_start`,
      [planId],
    );
  const abrir = (e: EmpresaComCanais, agora: Date) => loop.abrir(200, agora, { tenantIds: [e.tenantId] });
  const rodar = (e: EmpresaComCanais, agora: Date) => loop.executarLote(10, { tenantIds: [e.tenantId] }, agora);
  const pedido = async (id: string) =>
    (await ownerQuery<{ tool: string; status: string; actor_type: string; agent_key: string | null; requested_by: string; plan_hash: string; next_attempt_at: Date | null }>(
      `select tool, status, actor_type, agent_key, requested_by, plan_hash, next_attempt_at from liame.action_request where id = $1`,
      [id],
    ))[0]!;
  const postDa = async (postId: string) =>
    (await ownerQuery<{ media: string; format: string; photo_id: string; publish_at: Date; action_id: string }>(`select media, format, photo_id, publish_at, action_id from liame.social_post where id = $1`, [postId]))[0]!;
  async function codigo(e: EmpresaComCanais): Promise<string> {
    await ownerQuery(`update liame.app_user set totp_last_step = null where id = $1`, [e.userId]);
    await ownerQuery(`delete from liame.rate_limit where key = $1`, [`segundo-fator:${e.userId}`]);
    return totpCode(e.secret, currentStep());
  }
  const lote = async (e: EmpresaComCanais, planId: string, semana?: string) => {
    const r = await api.call('GET', `/v1/content/plans/${planId}/pieces${semana ? `?week=${semana}` : ''}`, { cookie: e.cookie });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return ContentPlanPiecesResponse.parse(r.body);
  };

  // ---------------------------------------------------------------- a semana e as peças

  it('a semana que começa em menos de 5 dias abre na aprovação e o lote chega: a foto, o carrossel com as fotos do produto, o que vira foto e o Story com o texto na imagem; a seguinte abre no dia do lote', async () => {
    const e = await empresa('Brasa Peças da Semana');
    const batata = await foto(e, 'Batata Rústica', 'Porção de batata com páprica');
    const smash = await foto(e, 'Smash Clássico', 'O smash de lado');
    const smash2 = await foto(e, 'smash  clássico', 'O smash de cima');
    const smash3 = await foto(e, 'Smash Clássico', 'O smash cortado');
    const shake = await foto(e, 'Milk-shake', 'O milk-shake de morango');
    const combo = await foto(e, 'Combo', 'O combo na bandeja');
    // A única que nenhum item da primeira semana usa: a que a R4 deixa para a segunda.
    const balcao = await foto(e, 'Balcão', 'O balcão no fim do dia');
    const { id, itens } = await plano(e, [
      { day: dia(1), format: 'foto', foto: batata, idea: 'A batata rústica da casa' },
      { day: dia(2), format: 'carrossel', foto: smash, idea: 'O smash por todos os lados' },
      { day: dia(3), format: 'carrossel', foto: shake, idea: 'O milk-shake de morango' },
      { day: dia(4), time: '12:00', format: 'story', foto: combo },
      // A semana seguinte: a "Foto a produzir" que não chega até a véspera do lote.
      { day: dia(8), format: 'foto', idea: 'O balcão no fim do dia' },
    ]);

    // Na aprovação (quinta, 10h), só a semana que começa na segunda abre; a seguinte espera o dia do lote. Uma vez só.
    expect(await abrir(e, AGORA)).toBe(1);
    expect(await abrir(e, AGORA)).toBe(0);
    expect(await semanas(id)).toMatchObject([{ week_start: SEG, first_week: true, status: 'preparando', ready_at: null }]);
    expect((await pecas(id)).map((p) => p.piece_status)).toEqual(['esperando', 'esperando', 'esperando', 'esperando', null]);

    // A vez da semana: cada peça vira o post e o pedido; o Story, com o texto na imagem pelo modelo dele (PC19).
    const [vez] = await rodar(e, AGORA);
    expect(vez!.feito).toMatchObject({ status: 'preparada', chegou: true, acabou: true });
    expect(simulado.doGenerateCalls).toHaveLength(3);
    expect(doStory.doGenerateCalls).toHaveLength(1);
    const [p1, p2, p3, p4, p5] = await pecas(id);
    expect([p1, p2, p3, p4].map((p) => [p!.piece_status, p!.piece_notes])).toEqual([
      ['pronta', null],
      ['pronta', null],
      ['pronta', ['virou_foto']],
      ['pronta', null],
    ]);
    expect(p5).toMatchObject({ piece_status: null, post_id: null });

    // A foto: o post de foto, às 18h do dia no fuso da loja, e o pedido do Social media em nome de quem aprovou.
    const post1 = await postDa(p1!.post_id!);
    expect(post1).toMatchObject({ media: 'foto', format: 'post', photo_id: batata });
    expect(new Date(post1.publish_at).toISOString()).toBe(as(dia(1), '18:00').toISOString());
    expect(await pedido(post1.action_id)).toMatchObject({ tool: 'post_publicar', status: 'aguardando_aprovacao', actor_type: 'agent', agent_key: 'social', requested_by: e.userId });
    const canais = await ownerQuery<{ channel: string; body: string; status: string }>(`select channel, body, status from liame.social_post_channel where post_id = $1 order by channel desc`, [p1!.post_id]);
    expect(canais).toEqual([
      { channel: 'instagram', body: IG, status: 'aguardando' },
      { channel: 'facebook', body: FB, status: 'aguardando' },
    ]);
    // O carrossel: a foto do item primeiro e as outras do mesmo produto (o produto escrito de outro jeito também conta).
    expect(await postDa(p2!.post_id!)).toMatchObject({ media: 'carrossel', photo_id: smash });
    const doCarrossel = await ownerQuery<{ photo_id: string }>(`select photo_id from liame.social_post_item where post_id = $1 order by position`, [p2!.post_id]);
    expect(doCarrossel[0]!.photo_id).toBe(smash);
    expect(doCarrossel.map((f) => f.photo_id).sort()).toEqual([smash, smash2, smash3].sort());
    // O carrossel sem outra foto do produto saiu como foto, com o motivo anotado.
    expect(await postDa(p3!.post_id!)).toMatchObject({ media: 'foto', photo_id: shake });
    // O Story: a foto do item, sem legenda; o texto vai na imagem, com as cores da marca (PC19; D-PC-95).
    expect(await postDa(p4!.post_id!)).toMatchObject({ format: 'story', photo_id: combo });
    expect((await ownerQuery<{ body: string }>(`select body from liame.social_post_channel where post_id = $1`, [p4!.post_id])).map((c) => c.body)).toEqual(['', '']);
    const [naImagem] = await ownerQuery<{ story_text: string | null; story_colors: Record<string, string> | null }>(`select story_text, story_colors from liame.social_post where id = $1`, [p4!.post_id]);
    expect(naImagem!.story_text).toBe(TEXTO_DO_STORY);
    expect(Object.keys(naImagem!.story_colors ?? {}).sort()).toEqual(['faixa', 'faixa_tinta', 'fundo']);
    for (const cor of Object.values(naImagem!.story_colors ?? {})) expect(cor).toMatch(/^#[0-9a-f]{6}$/);
    // Ao modelo do Story: a foto pelo produto e a descrição, nunca o arquivo.
    const aoStory = JSON.stringify(doStory.doGenerateCalls[0]!.prompt);
    expect(aoStory).toContain('produto \\"Combo\\"; descrição \\"O combo na bandeja\\"');
    expect(aoStory).not.toContain(combo);

    // Ao modelo: o item do plano no lugar do item da pauta, e só a foto do item (pelo produto e a descrição, nunca o arquivo).
    const vai = JSON.stringify(simulado.doGenerateCalls[0]!.prompt);
    expect(vai).toContain('A batata rústica da casa · Pilar: produto');
    expect(vai).toContain('produto \\"Batata Rústica\\"');
    expect(vai).not.toContain('Milk-shake');
    expect(vai).not.toContain(batata);
    // O custo das chamadas vai ao plano (D-PC-29), e a trilha diz que o lote chegou, só com as contagens.
    const [custo] = await ownerQuery<{ ai_cost_usd_micros: string | null }>(`select ai_cost_usd_micros::text from liame.content_plan where id = $1`, [id]);
    expect(Number(custo!.ai_cost_usd_micros)).toBeGreaterThan(0);
    expect(await semanas(id)).toMatchObject([{ week_start: SEG, status: 'pronta' }]);
    const [chegou] = await ownerQuery<{ after: Record<string, unknown> }>(`select "after" from liame.audit_event where tenant_id = $1 and action = 'plano_conteudo.lote_chegou'`, [e.tenantId]);
    expect(chegou!.after).toMatchObject({ semana: SEG, prontas: 4, fora: 0, esperando_foto: 0 });
    const prontas = await ownerQuery<{ resource_id: string }>(`select resource_id from liame.audit_event where tenant_id = $1 and action = 'plano_conteudo.peca_pronta' order by chain_seq`, [e.tenantId]);
    expect(prontas.map((a) => a.resource_id)).toEqual(itens.slice(0, 4));

    // O lote pela rota: a semana da aprovação, quando chegou, e cada peça com o pedido e o hash que vai no lote.
    const r = await lote(e, id, SEG);
    expect(r.weeks).toHaveLength(1);
    expect(r.weeks[0]).toMatchObject({ start: SEG, end: dia(6), status: 'pronta', first: true, opens_at: new Date(AGORA.getTime() - 60_000).toISOString() });
    expect(r.weeks[0]!.arrived_at).not.toBeNull();
    expect(r.weeks[0]!.pieces.map((p) => [p.status, p.request?.status, p.post?.media])).toEqual([
      ['pronta', 'aguardando_aprovacao', 'foto'],
      ['pronta', 'aguardando_aprovacao', 'carrossel'],
      ['pronta', 'aguardando_aprovacao', 'foto'],
      ['pronta', 'aguardando_aprovacao', 'foto'],
    ]);
    expect(r.weeks[0]!.pieces[2]!.notes).toEqual(['virou_foto']);
    // Sem a semana, todas as do plano: a seguinte ainda a abrir, com o lote no começo do dia dele (5 dias antes).
    const todas = await lote(e, id);
    expect(todas.weeks.map((w) => [w.start, w.status, w.first])).toEqual([
      [SEG, 'pronta', true],
      [dia(7), 'a_abrir', false],
    ]);
    expect(todas.weeks[1]!.opens_at).toBe(as(dia(2), '00:00').toISOString());
    expect(todas.weeks[1]!.pieces[0]).toMatchObject({ status: 'no_plano', photo_due_at: as(dia(2), '00:00').toISOString() });
    expect((await api.call('GET', `/v1/content/plans/${id}/pieces?week=${dia(1)}`, { cookie: e.cookie })).status).toBe(404);

    // No dia do lote da semana seguinte, ela abre; a "Foto a produzir" não chegou até a véspera: o Social media usa
    // outra de Fotos, livre pela R4 (as que já estão nos posts da primeira semana não servem).
    simulado.doGenerateCalls.length = 0;
    const diaDoLote = as(dia(2), '00:05');
    expect(await abrir(e, diaDoLote)).toBe(1);
    expect((await semanas(id)).map((w) => [w.week_start, w.first_week])).toEqual([
      [SEG, true],
      [dia(7), false],
    ]);
    responder = (p) => ({ foto: refDo(p, 'Balcão'), sem_foto: '', textos });
    await rodar(e, diaDoLote);
    expect(simulado.doGenerateCalls).toHaveLength(1);
    const doModelo = JSON.stringify(simulado.doGenerateCalls[0]!.prompt);
    expect(doModelo).toContain('produto \\"Balcão\\"');
    for (const usada of ['Batata Rústica', 'Milk-shake', 'Combo']) expect(doModelo).not.toContain(`produto \\"${usada}\\"`);
    const depois = (await pecas(id))[4]!;
    expect(depois).toMatchObject({ piece_status: 'pronta', piece_notes: ['outra_foto'] });
    expect(await postDa(depois.post_id!)).toMatchObject({ media: 'foto', photo_id: balcao });
  }, 120_000);

  it('o texto do Story que a conferência barra (PC19): o Story sai só com a foto, com o motivo anotado, e a recusa conta em Sua equipe sem o texto', async () => {
    const e = await empresa('Brasa Story Barrado');
    const combo = await foto(e, 'Combo', 'O combo na bandeja');
    const { id } = await plano(e, [{ day: dia(4), time: '12:00', format: 'story', foto: combo }]);
    textoDoStory = () => ({ texto: 'O combo da casa #combo' });
    await abrir(e, AGORA);
    await rodar(e, AGORA);
    expect(doStory.doGenerateCalls).toHaveLength(1);
    const [p] = await pecas(id);
    expect([p!.piece_status, p!.piece_notes]).toEqual(['pronta', ['story_sem_texto']]);
    expect(await postDa(p!.post_id!)).toMatchObject({ format: 'story', photo_id: combo });
    const [naImagem] = await ownerQuery<{ story_text: string | null; story_colors: unknown }>(`select story_text, story_colors from liame.social_post where id = $1`, [p!.post_id]);
    expect(naImagem).toEqual({ story_text: null, story_colors: null });
    const recusas = await ownerQuery<{ workflow: string; kind: string; rules: string[] }>(`select workflow, kind, rules from liame.ai_refusal where tenant_id = $1`, [e.tenantId]);
    expect(recusas).toEqual([{ workflow: 'social.story', kind: 'compliance', rules: ['hashtag'] }]);
  }, 120_000);

  it('o carrossel criado (PC20, parte 3; D-PC-87): os cartões escritos pela Social media e postos pelo código no fundo da IA, guardados fora de Fotos e na gaveta; sem eles, a foto do fundo com o motivo', async () => {
    const e = await empresa('Brasa Carrossel Criado');
    // O serviço com o armazém (o do worker): sem ele, o carrossel criado sai como a foto do fundo, como antes.
    const comArmazem = new PecasDaSemanaLoop(database, new PecasDaSemanaService(database, flags, api.app.get(AiGateway), api.app.get(PostsService), armazem));
    // Os fundos criados pela IA, como a criação do plano os deixa no item: prontos, conferidos e com o símbolo de IA.
    const criada = `update liame.brand_photo set ai_created_at = now(), ai_created_provider = 'google', ai_created_model = 'modelo-de-teste', ai_created_prompt = $2,
                           ai_created_cost_usd_micros = 0, ai_created_source = 'graph', ai_created_confirmed_at = now(), ai_mark = true, ai_mark_key = object_key, ai_mark_bytes = bytes
                     where id = $1`;
    const fundo = await fotoGuardada(e, armazem, { largura: 1080, altura: 1350 });
    await ownerQuery(criada, [fundo.id, 'Fundo com pontos nas cores da marca, sem produto e sem pessoas']);
    const outro = await fotoGuardada(e, armazem, { largura: 1080, altura: 1350 });
    await ownerQuery(criada, [outro.id, 'Outro fundo nas cores da marca']);
    const { id, itens } = await plano(e, [
      { day: dia(1), format: 'carrossel', foto: fundo.id, idea: 'O smash da casa, de perto' },
      { day: dia(2), format: 'carrossel', foto: outro.id, idea: 'A turma do hambúrguer' },
    ]);
    // O segundo recebe dois cartões só: a conferência barra (de 3 a 6).
    textoDosCartoes = (p) => (p.includes('A turma do hambúrguer') ? { cartoes: ['A turma do hambúrguer', 'Comente a sua'] } : { cartoes: CARTOES });
    await abrir(e, AGORA);
    await comArmazem.executarLote(10, { tenantIds: [e.tenantId] }, AGORA);
    expect(simulado.doGenerateCalls).toHaveLength(2);
    expect(doCartoes.doGenerateCalls).toHaveLength(2);
    const [p1, p2] = await pecas(id);

    // O primeiro: o carrossel com os 4 cartões, na ordem, cada um uma mídia criada (fora de Fotos), pronta, em 4:5, com a
    // origem do fundo e o símbolo desenhado (a cópia "com o símbolo" é o próprio arquivo), e os arquivos no armazém.
    expect([p1!.piece_status, p1!.piece_notes]).toEqual(['pronta', null]);
    expect(await postDa(p1!.post_id!)).toMatchObject({ media: 'carrossel' });
    const cartoes = await ownerQuery<{ photo_id: string; object_key: string; width: number; height: number; status: string; prompt: string; ai_mark: boolean; simbolo: boolean; criada: boolean }>(
      `select i.photo_id, f.object_key, f.width, f.height, f.status, f.ai_created_prompt as prompt, f.ai_mark, f.ai_mark_key = f.object_key as simbolo, f.ai_created_at is not null as criada
         from liame.social_post_item i join liame.brand_photo f on f.id = i.photo_id where i.post_id = $1 order by i.position`,
      [p1!.post_id],
    );
    expect(cartoes).toHaveLength(4);
    expect(new Set(cartoes.map((c) => c.photo_id)).size).toBe(4);
    expect(cartoes.map((c) => c.photo_id)).not.toContain(fundo.id);
    for (const c of cartoes) {
      expect(c).toMatchObject({ width: 1080, height: 1350, status: 'pronta', prompt: 'Fundo com pontos nas cores da marca, sem produto e sem pessoas', ai_mark: true, simbolo: true, criada: true });
      expect((await armazem.ler(c.object_key)).length).toBeGreaterThan(0);
    }
    // O post nasce com o símbolo, como o post da mídia criada (D-A7-137).
    expect((await ownerQuery<{ ai_mark: boolean | null }>(`select ai_mark from liame.social_post where id = $1`, [p1!.post_id]))[0]!.ai_mark).toBe(true);
    // Ao modelo dos cartões: o item e a cena pedida ao fundo, nunca o arquivo.
    const aosCartoes = doCartoes.doGenerateCalls.map((c) => JSON.stringify(c.prompt)).find((p) => p.includes('O smash da casa, de perto'))!;
    expect(aosCartoes).toContain('Fundo com pontos nas cores da marca');
    expect(aosCartoes).not.toContain(fundo.id);
    // A gaveta: os textos na peça, só na que tem os cartões; a trilha, só a contagem.
    const r = await lote(e, id, SEG);
    expect(r.weeks[0]!.pieces.map((p) => p.cards)).toEqual([CARTOES, undefined]);
    const [pronta] = await ownerQuery<{ after: Record<string, unknown> }>(`select "after" from liame.audit_event where tenant_id = $1 and action = 'plano_conteudo.peca_pronta' and resource_id = $2`, [e.tenantId, itens[0]]);
    expect(pronta!.after).toMatchObject({ formato: 'carrossel', cartoes: 4 });
    expect(JSON.stringify(pronta!.after)).not.toContain('Pão feito na casa');

    // O segundo: a conferência barrou os cartões; o carrossel sai como a foto do fundo, com o motivo, e a recusa conta em
    // Sua equipe, sem o texto.
    expect([p2!.piece_status, p2!.piece_notes]).toEqual(['pronta', ['carrossel_sem_cartoes', 'virou_foto']]);
    expect(await postDa(p2!.post_id!)).toMatchObject({ media: 'foto', photo_id: outro.id });
    const recusas = await ownerQuery<{ workflow: string; kind: string; rules: string[] }>(`select workflow, kind, rules from liame.ai_refusal where tenant_id = $1`, [e.tenantId]);
    expect(recusas).toEqual([{ workflow: 'social.cartoes', kind: 'poucos', rules: [] }]);
  }, 120_000);

  it('o lote aprovado de uma vez (tudo ou nada, sem gastar o código), a peça tirada e nada publicado sem aprovação; sem a IA, a semana espera sem chamar o modelo', async () => {
    const e = await empresa(
      'Brasa Lote',
      CHAVES.filter((c) => c !== 'ia'),
    );
    const batata = await foto(e, 'Batata Rústica');
    const smash = await foto(e, 'Smash Clássico');
    const { id } = await plano(e, [
      { day: dia(1), format: 'foto', foto: batata },
      { day: dia(2), format: 'foto', foto: smash },
    ]);
    await abrir(e, AGORA);
    // Sem a IA: a semana espera uma hora, sem chamar o modelo e sem contar nada.
    expect((await rodar(e, AGORA)).map((v) => v.feito)).toEqual([{ status: 'esperando', motivo: 'ia_desligada' }]);
    expect(simulado.doGenerateCalls).toHaveLength(0);
    expect((await pecas(id)).map((p) => p.piece_status)).toEqual(['esperando', 'esperando']);
    await ligarFlagDaEmpresa(api, 'ia', e.tenantId, true);
    expect(await rodar(e, new Date(AGORA.getTime() + 30 * 60_000))).toEqual([]);
    // No teto de gasto de IA da empresa: a primeira peça espera sem chamar o modelo, e a outra devida espera junto, até a
    // mesma hora (a semana não volta a cada minuto pedindo à toa).
    await ownerQuery(`insert into liame.ai_budget (tenant_id, daily_usd_micros, monthly_usd_micros, set_by, reason) values ($1, 100000, 1000000, 'testes', 'teste do teto das peças')`, [e.tenantId]);
    await ownerQuery(
      `insert into liame.ai_usage (id, tenant_id, workflow, task, provider, model, served_by, cost_usd_micros, outcome)
       values (gen_random_uuid(), $1, 'teste.semente', 'teste_semente', 'teste', 'semente', 'principal', 100000, 'ok')`,
      [e.tenantId],
    );
    await rodar(e, new Date(AGORA.getTime() + 61 * 60_000));
    expect(simulado.doGenerateCalls).toHaveLength(0);
    const noTeto = await ownerQuery<{ piece_status: string; piece_reason: string; piece_attempts: number; piece_next_at: Date }>(
      `select piece_status, piece_reason, piece_attempts, piece_next_at from liame.content_plan_item where plan_id = $1 order by day`,
      [id],
    );
    expect(noTeto.map((p) => [p.piece_status, p.piece_reason, p.piece_attempts])).toEqual([
      ['esperando', 'ia_teto_dia', 0],
      ['esperando', 'ia_teto_dia', 0],
    ]);
    expect(new Date(noTeto[1]!.piece_next_at).getTime()).toBe(new Date(noTeto[0]!.piece_next_at).getTime());
    await ownerQuery(`delete from liame.ai_budget where tenant_id = $1`, [e.tenantId]);
    await rodar(e, new Date(AGORA.getTime() + 3 * 3_600_000));
    const [a, b] = (await lote(e, id, SEG)).weeks[0]!.pieces;
    expect([a!.status, b!.status]).toEqual(['pronta', 'pronta']);

    // Nada sai sem aprovação: o executor não pega o pedido que espera.
    await executor.runCycle(20, { tenantIds: [e.tenantId] });
    expect((await pedido(a!.request!.id)).status).toBe('aguardando_aprovacao');

    // Tudo ou nada: o post de uma pessoa não é peça, e o lote inteiro volta, sem aprovar nenhum e sem gastar o código.
    const daPessoa = await api.call('POST', '/v1/posts', {
      cookie: e.cookie,
      body: { brand_id: e.brandId, photo_id: batata, publish_at: as(dia(5), '12:00').toISOString(), channels: [{ channel: 'instagram', text: 'O combo da semana.' }] },
    });
    expect(daPessoa.status, JSON.stringify(daPessoa.body)).toBe(201);
    const [doPost] = await ownerQuery<{ action_id: string }>(`select action_id from liame.social_post where id = $1`, [daPessoa.body.id]);
    const deUmaPessoa = { id: doPost!.action_id, plan_hash: (await pedido(doPost!.action_id)).plan_hash };
    const cod = await codigo(e);
    const misturado = await api.call('POST', '/v1/actions/approve-batch', {
      cookie: e.cookie,
      body: { items: [{ id: a!.request!.id, plan_hash: a!.request!.plan_hash }, { id: b!.request!.id, plan_hash: b!.request!.plan_hash }, deUmaPessoa], code: cod },
    });
    expect(misturado.status, JSON.stringify(misturado.body)).toBe(409);
    expect(misturado.body).toMatchObject({ code: 'lote-recusado', errors: [{ path: 'items.2', message: 'no lote, só o post que é peça de um plano de conteúdo aprovado' }] });
    expect([(await pedido(a!.request!.id)).status, (await pedido(b!.request!.id)).status]).toEqual(['aguardando_aprovacao', 'aguardando_aprovacao']);

    // Tirar uma peça é recusar o pedido dela (o caminho de sempre); depois ela não entra mais no lote.
    const tirada = await api.call('POST', `/v1/actions/${b!.request!.id}/reject`, { cookie: e.cookie, body: { plan_hash: b!.request!.plan_hash, reason: 'Não quero esta peça' } });
    expect(tirada.status, JSON.stringify(tirada.body)).toBe(200);
    const comATirada = await api.call('POST', '/v1/actions/approve-batch', {
      cookie: e.cookie,
      body: { items: [{ id: a!.request!.id, plan_hash: a!.request!.plan_hash }, { id: b!.request!.id, plan_hash: b!.request!.plan_hash }], code: cod },
    });
    expect(comATirada.status).toBe(409);
    expect(comATirada.body.errors).toEqual([{ path: 'items.1', message: 'não espera mais aprovação' }]);

    // O lote com a peça que sobrou, com o MESMO código (as recusas não o gastaram): aprovada, e espera a hora dela.
    const aprovado = await api.call('POST', '/v1/actions/approve-batch', { cookie: e.cookie, body: { items: [{ id: a!.request!.id, plan_hash: a!.request!.plan_hash }], code: cod } });
    expect(aprovado.status, JSON.stringify(aprovado.body)).toBe(200);
    const depois = await pedido(a!.request!.id);
    expect(depois.status).toBe('aprovada');
    expect(new Date(depois.next_attempt_at!).toISOString()).toBe(as(dia(1), '18:00').toISOString());
    // Aprovada, sai só na hora marcada: o executor não publica antes.
    await executor.runCycle(20, { tenantIds: [e.tenantId] });
    expect((await pedido(a!.request!.id)).status).toBe('aprovada');
    expect((await ownerQuery<{ status: string }>(`select status from liame.social_post_channel where post_id = $1`, [a!.post!.id])).map((c) => c.status)).toEqual(['aguardando', 'aguardando']);
    // No lote, a aprovada e a tirada (o pedido recusado).
    expect((await lote(e, id, SEG)).weeks[0]!.pieces.map((p) => p.request?.status)).toEqual(['aprovada', 'cancelada']);
  }, 120_000);

  it('a "Foto a produzir" na semana da aprovação: espera até a véspera do item às 14h e entra sozinha quando chega; a que não chega vira outra; a que não tem outra sai', async () => {
    const e = await empresa('Brasa Foto a Produzir');
    const batata = await foto(e, 'Batata Rústica', 'Porção de batata com páprica');
    const smash = await foto(e, 'Smash Clássico', 'O smash de lado');
    await foto(e, 'Refrigerante', 'A lata gelada');
    const { id, itens } = await plano(e, [
      { day: dia(1), format: 'foto', idea: 'Os anéis de cebola da casa' },
      { day: dia(2), format: 'foto', idea: 'A batata que acompanha tudo' },
      { day: dia(3), format: 'reels', idea: 'A chapa em ação' },
      { day: dia(4), format: 'foto', idea: 'A pizza da casa' },
      { day: dia(5), format: 'foto', foto: smash, idea: 'O smash de lado' },
    ]);
    await abrir(e, AGORA);
    await rodar(e, AGORA);
    // As quatro esperam a foto, cada uma até a véspera dela às 14h; a do item com foto já está pronta.
    expect((await pecas(id)).map((p) => [p.piece_status, p.piece_reason])).toEqual([
      ['esperando_foto', 'foto_a_produzir'],
      ['esperando_foto', 'foto_a_produzir'],
      ['esperando_foto', 'video_a_produzir'],
      ['esperando_foto', 'foto_a_produzir'],
      ['pronta', null],
    ]);
    expect(simulado.doGenerateCalls).toHaveLength(1);
    const aberto = (await lote(e, id, SEG)).weeks[0]!;
    expect(aberto.pieces[0]!.photo_due_at).toBe(as(SEG, '14:00').toISOString());
    expect(aberto.pieces[2]!.photo_due_at).toBe(as(dia(2), '14:00').toISOString());
    // O lote chegou: nada mais sendo preparado, fora o que espera a foto.
    expect(aberto.arrived_at).not.toBeNull();
    expect(aberto.status).toBe('preparando');

    // A foto chega e é marcada no item (a PC3 ligará sozinha): a peça volta para a fila e entra sozinha.
    const aneis = await foto(e, 'Anéis de cebola', 'Os anéis dourados');
    const marcada = await api.call('POST', `/v1/content/plans/${id}/items/${itens[0]}/photo`, { cookie: e.cookie, body: { photo_id: aneis } });
    expect(marcada.status, JSON.stringify(marcada.body)).toBe(200);
    expect(ContentPlanPiecesResponse.parse(marcada.body).weeks[0]!.pieces[0]).toMatchObject({ status: 'esperando', produced_photo_id: aneis });
    // As recusas da rota: o item que já tem a foto, a mídia que não serve (o Reels pede vídeo), a de outra marca.
    const comFoto = await api.call('POST', `/v1/content/plans/${id}/items/${itens[4]}/photo`, { cookie: e.cookie, body: { photo_id: aneis } });
    expect([comFoto.status, comFoto.body.code]).toEqual([409, 'item-com-foto']);
    const naoServe = await api.call('POST', `/v1/content/plans/${id}/items/${itens[2]}/photo`, { cookie: e.cookie, body: { photo_id: batata } });
    expect([naoServe.status, naoServe.body.code]).toEqual([422, 'foto-nao-serve']);
    const deFora = await api.call('POST', `/v1/content/plans/${id}/items/${itens[1]}/photo`, { cookie: e.cookie, body: { photo_id: randomUUID() } });
    expect([deFora.status, deFora.body.code]).toEqual([422, 'foto-fora-da-marca']);
    simulado.doGenerateCalls.length = 0;
    await rodar(e, new Date(AGORA.getTime() + 60_000));
    const [p1] = await pecas(id);
    expect(p1).toMatchObject({ piece_status: 'pronta', piece_notes: null, produced_photo_id: aneis });
    expect(await postDa(p1!.post_id!)).toMatchObject({ photo_id: aneis });
    expect(simulado.doGenerateCalls).toHaveLength(1);
    const deNovo = await api.call('POST', `/v1/content/plans/${id}/items/${itens[0]}/photo`, { cookie: e.cookie, body: { photo_id: aneis } });
    expect([deNovo.status, deNovo.body.code]).toEqual([409, 'peca-ja-feita']);

    // A que não chega até a véspera às 14h: o Social media escolhe outra de Fotos que sirva (as do mesmo produto primeiro).
    responder = (p) => ({ foto: refDo(p, 'Batata Rústica'), sem_foto: '', textos });
    await rodar(e, as(dia(1), '14:01'));
    const p2 = (await pecas(id))[1]!;
    expect(p2).toMatchObject({ piece_status: 'pronta', piece_notes: ['outra_foto'] });
    expect(await postDa(p2.post_id!)).toMatchObject({ photo_id: batata });

    // As que não têm outra: o Reels sem vídeo em Fotos sai sem chamar o modelo; a foto que o Social media diz que nenhuma
    // serve também sai, com o motivo. A semana acaba.
    responder = (p) => (p.includes('A pizza da casa') ? { foto: null, sem_foto: 'Nenhuma das Fotos mostra pizza.', textos: [] } : aPrimeira());
    simulado.doGenerateCalls.length = 0;
    await rodar(e, as(dia(3), '14:01'));
    const [, , p3, p4] = await pecas(id);
    expect([p3, p4].map((p) => [p!.piece_status, p!.piece_reason, p!.post_id])).toEqual([
      ['fora', 'sem_video_que_sirva', null],
      ['fora', 'sem_foto_que_sirva', null],
    ]);
    expect(simulado.doGenerateCalls).toHaveLength(1);
    // A pizza: as fotos já usadas a menos de 21 dias (a batata, os anéis e o smash do item de sábado) não foram ao modelo;
    // só a que está livre pela R4.
    const vai = JSON.stringify(simulado.doGenerateCalls[0]!.prompt);
    expect(vai).toContain('A pizza da casa');
    expect(vai).toContain('produto \\"Refrigerante\\"');
    for (const usada of ['Batata Rústica', 'Anéis de cebola', 'Smash Clássico']) expect(vai).not.toContain(`produto \\"${usada}\\"`);
    expect(await semanas(id)).toMatchObject([{ week_start: SEG, status: 'pronta' }]);
    const fora = await ownerQuery<{ after: Record<string, unknown> }>(`select "after" from liame.audit_event where tenant_id = $1 and action = 'plano_conteudo.peca_fora' order by chain_seq`, [e.tenantId]);
    expect(fora.map((f) => f.after.reason)).toEqual(['sem_video_que_sirva', 'sem_foto_que_sirva']);
  }, 120_000);

  it('as quase iguais descansam juntas (PC3, parte 1; D-PC-37): a do grupo da foto que saiu não é a substituta nem entra no carrossel', async () => {
    const e = await empresa('Brasa Quase Iguais');
    const smash = await foto(e, 'Smash Clássico', 'O smash de lado');
    const copia = await foto(e, 'Smash Clássico', 'O smash de lado, salvo de novo pelo WhatsApp');
    const batata = await foto(e, 'Batata Rústica', 'Porção de batata com páprica');
    // O grupo como a rotina da análise grava (a rotina e a conta estão em `test/db/qualidade-das-fotos.spec.ts`).
    const grupo = smash < copia ? smash : copia;
    for (const id of [smash, copia]) {
      await ownerQuery(
        `insert into liame.brand_photo_analysis (photo_id, tenant_id, brand_id, status, priority, phash, phash_blocks, layout, light_mean, light_high, sharpness, analyzed_at, similar_group)
         values ($1, $2, $3, 'lida', 0, '0f0f0f0f0f0f0f0f', '{1,8193,16385,24577,32769}', $4, 50, 80, 0.8, now(), $5)`,
        [id, e.tenantId, e.brandId, 'a'.repeat(96), grupo],
      );
    }
    await ownerQuery(
      `insert into liame.brand_photo_similar (photo_id, other_id, tenant_id, brand_id, phash_distance, layout_distance) values ($1, $2, $3, $4, 2, 0.5)`,
      [grupo, grupo === smash ? copia : smash, e.tenantId, e.brandId],
    );
    const { id } = await plano(e, [
      { day: dia(0), format: 'carrossel', foto: smash, idea: 'O smash em várias fotos' },
      { day: dia(3), format: 'foto', idea: 'O smash de novo' },
    ]);
    await abrir(e, AGORA);
    await rodar(e, AGORA);
    // O carrossel do smash: a cópia é do mesmo produto, mas é quase igual a ele: não entra, e o carrossel vira foto.
    const [p1, p2] = await pecas(id);
    expect(p1).toMatchObject({ piece_status: 'pronta', piece_notes: ['virou_foto'] });
    expect(await postDa(p1!.post_id!)).toMatchObject({ media: 'foto', photo_id: smash });
    expect(p2).toMatchObject({ piece_status: 'esperando_foto' });
    // A foto que não chegou até a véspera às 14h: a substituta não é a cópia (o smash saiu a menos de 21 dias e ela
    // descansa junto); só a batata vai ao Social media.
    simulado.doGenerateCalls.length = 0;
    await rodar(e, as(dia(2), '14:01'));
    const vai = JSON.stringify(simulado.doGenerateCalls[0]!.prompt);
    expect(vai).toContain('produto \\"Batata Rústica\\"');
    expect(vai).not.toContain('salvo de novo');
    const depois = (await pecas(id))[1]!;
    expect(depois).toMatchObject({ piece_status: 'pronta', piece_notes: ['outra_foto'] });
    expect(await postDa(depois.post_id!)).toMatchObject({ photo_id: batata });
  }, 120_000);

  it('V119 e V185: as regras da vez de cada semana e da peça de cada item; o post apagado não trava o item', async () => {
    const e = await empresa('Brasa Regras das Peças', []);
    const batata = await foto(e, 'Batata Rústica');
    const { id, itens } = await plano(e, [{ day: dia(1), format: 'foto', foto: batata }]);
    const semana = (c: { week?: string; status?: string; reason?: string | null; attempts?: number; finished?: boolean }) =>
      ownerQuery(
        `insert into liame.content_plan_week (id, tenant_id, plan_id, week_start, status, reason, attempts, finished_at)
         values (gen_random_uuid(), $1, $2, $3::date, $4, $5, $6, case when $7::boolean then now() end) returning id`,
        [e.tenantId, id, c.week ?? SEG, c.status ?? 'preparando', c.reason ?? null, c.attempts ?? 0, c.finished ?? false],
      );
    // O que passa: a que prepara, sem fim; a pronta, com o fim.
    expect(await semana({})).toHaveLength(1);
    await expect(semana({})).rejects.toMatchObject({ code: '23505', constraint: 'content_plan_week_semana' });
    expect(await semana({ week: dia(7), status: 'pronta', finished: true })).toHaveLength(1);
    // O que não passa, cada uma pela restrição dela.
    await expect(semana({ week: dia(15) })).rejects.toMatchObject({ code: '23514', constraint: 'content_plan_week_segunda' });
    await expect(semana({ week: dia(14), status: 'lida', finished: true })).rejects.toMatchObject({ code: '23514', constraint: 'content_plan_week_situacao' });
    await expect(semana({ week: dia(14), reason: 'Sem Canal' })).rejects.toMatchObject({ code: '23514', constraint: 'content_plan_week_motivo' });
    await expect(semana({ week: dia(14), attempts: -1 })).rejects.toMatchObject({ code: '23514', constraint: 'content_plan_week_tentativas' });
    await expect(semana({ week: dia(14), finished: true })).rejects.toMatchObject({ code: '23514', constraint: 'content_plan_week_fim' });
    await expect(semana({ week: dia(14), status: 'descartada' })).rejects.toMatchObject({ code: '23514', constraint: 'content_plan_week_fim' });

    const item = itens[0]!;
    const mudar = (set: string, params: unknown[] = []) => ownerQuery(`update liame.content_plan_item set ${set} where id = $1 returning id`, [item, ...params]);
    // O que passa: esperando sem fim; pronta com fim; as notas em código; a foto que chegou com a hora.
    expect(await mudar(`piece_status = 'esperando', piece_reason = 'foto_a_produzir', piece_attempts = 2`)).toHaveLength(1);
    expect(await mudar(`piece_status = 'pronta', piece_done_at = now(), piece_notes = '{outra_foto,virou_foto}'`)).toHaveLength(1);
    expect(await mudar(`produced_photo_id = $2, produced_at = now()`, [batata])).toHaveLength(1);
    await expect(mudar(`piece_status = 'lida', piece_done_at = null`)).rejects.toMatchObject({ code: '23514', constraint: 'content_plan_item_peca_situacao' });
    await expect(mudar(`piece_reason = 'Outra Foto'`)).rejects.toMatchObject({ code: '23514', constraint: 'content_plan_item_peca_motivo' });
    await expect(mudar(`piece_notes = '{Outra}'`)).rejects.toMatchObject({ code: '23514', constraint: 'content_plan_item_peca_notas' });
    await expect(mudar(`piece_attempts = 21`)).rejects.toMatchObject({ code: '23514', constraint: 'content_plan_item_peca_tentativas' });
    await expect(mudar(`piece_done_at = null`)).rejects.toMatchObject({ code: '23514', constraint: 'content_plan_item_peca_fim' });
    await expect(mudar(`piece_status = 'esperando'`)).rejects.toMatchObject({ code: '23514', constraint: 'content_plan_item_peca_fim' });
    await expect(mudar(`piece_status = null`)).rejects.toMatchObject({ code: '23514', constraint: 'content_plan_item_peca_fim' });
    await expect(mudar(`produced_at = null`)).rejects.toMatchObject({ code: '23514', constraint: 'content_plan_item_foto_produzida' });

    // O post é só da peça pronta, um item por post; apagar o post (o caminho do expurgo) deixa o item válido (V185).
    await ligarFlagDaEmpresa(api, 'social_write', e.tenantId, true);
    const post = await api.call('POST', '/v1/posts', {
      cookie: e.cookie,
      body: { brand_id: e.brandId, photo_id: batata, publish_at: as(dia(5), '12:00').toISOString(), channels: [{ channel: 'instagram', text: 'A batata da semana.' }] },
    });
    expect(post.status, JSON.stringify(post.body)).toBe(201);
    expect(await mudar(`post_id = $2`, [post.body.id])).toHaveLength(1);
    await expect(mudar(`piece_status = 'esperando', piece_done_at = null`)).rejects.toMatchObject({ code: '23514', constraint: 'content_plan_item_peca_post' });
    const outro = (await plano(e, [{ day: dia(2), format: 'foto', foto: batata }])).itens[0]!;
    await expect(
      ownerQuery(`update liame.content_plan_item set piece_status = 'pronta', piece_done_at = now(), post_id = $2 where id = $1`, [outro, post.body.id]),
    ).rejects.toMatchObject({ code: '23505', constraint: 'uq_content_plan_item_post' });
    await ownerQuery(`delete from liame.social_post where id = $1`, [post.body.id]);
    expect((await ownerQuery<{ piece_status: string; post_id: string | null }>(`select piece_status, post_id from liame.content_plan_item where id = $1`, [item]))[0]).toEqual({
      piece_status: 'pronta',
      post_id: null,
    });
  }, 120_000);

  // ---------------------------------------------------------------- a R8 e o Reels montado com fotos (PC12, parte 1)

  type Montagem = { id: string; plan_item_id: string; template: string; format: string; duration_s: number; media_ids: string[]; title: string; price_line: string | null; cta: string; status: string; requested_by: string };
  const montagens = (e: EmpresaComCanais) =>
    ownerQuery<Montagem>(
      `select id, plan_item_id, template, format, duration_s, media_ids, title, price_line, cta, status, requested_by from liame.video_montage where tenant_id = $1 and plan_item_id is not null order by created_at, id`,
      [e.tenantId],
    );
  const tentativas = async (planId: string) => (await ownerQuery<{ n: number }>(`select piece_attempts as n from liame.content_plan_item where plan_id = $1 order by day, time_local, position`, [planId])).map((l) => l.n);
  /** O último dia de uso da foto pela R4 (`ultimoUsoDaR4`, a consulta do Estrategista e do ajuste). */
  const ultimoUso = (e: EmpresaComCanais, fotoId: string) =>
    naTransacaoDaEmpresa(database, { tenantId: e.tenantId, userId: null }, async () => (await currentTx().execute<{ dia: string | null }>(sql`select ${ultimoUsoDaR4(sql`${fotoId}::uuid`, SP)} as dia`)).rows[0]!.dia);

  it('o Reels com foto (a R8): com o vídeo montado ligado, a peça pede o vídeo com 3 a 8 fotos do produto, espera sem gastar tentativa e sai com o vídeo; a montagem que não deu sai com o motivo; com menos de 3 fotos, segue como hoje', async () => {
    const e = await empresa('Brasa Reels Montado');
    await ligarFlagDaEmpresa(api, 'video_montado', e.tenantId, true);
    const smash = await foto(e, 'Smash Clássico', 'O smash de lado');
    const smashes = [await foto(e, 'Smash Clássico', 'O smash de cima'), await foto(e, 'smash clássico', 'O smash cortado'), await foto(e, 'Smash Clássico', 'O smash na bandeja')];
    const batata = await foto(e, 'Batata Rústica', 'A porção');
    await foto(e, 'Batata Rústica', 'A porção de cima');
    const shake = await foto(e, 'Milk-shake', 'O shake');
    const shakes = [await foto(e, 'Milk-shake', 'O shake de cima'), await foto(e, 'Milk-shake', 'O shake com canudo')];
    const outroSmash = await foto(e, 'Smash Clássico', 'O smash no balcão');
    const { id, itens } = await plano(e, [
      { day: dia(1), format: 'reels', foto: smash, idea: 'O smash da chapa ao prato' },
      // Só duas fotos da batata: a montagem não é pedida, e o Reels segue como hoje (espera o vídeo até o prazo).
      { day: dia(2), format: 'reels', foto: batata, idea: 'A batata saindo do óleo' },
      { day: dia(3), format: 'reels', foto: shake, idea: 'O milk-shake sendo batido' },
      // Outro Reels do smash: as fotos que o vídeo do primeiro pediu descansam (R4), e sobra só a dele: segue como hoje.
      { day: dia(4), format: 'reels', foto: outroSmash, idea: 'O smash no balcão' },
    ]);
    await abrir(e, AGORA);
    await rodar(e, AGORA);
    // A primeira volta: o vídeo pedido à fila do vídeo montado para o smash e o shake, sem chamar o modelo nem gastar tentativa.
    expect((await pecas(id)).map((p) => [p.piece_status, p.piece_reason])).toEqual([
      ['esperando', 'video_montando'],
      ['esperando_foto', 'video_a_produzir'],
      ['esperando', 'video_montando'],
      ['esperando_foto', 'video_a_produzir'],
    ]);
    expect(await tentativas(id)).toEqual([0, 0, 0, 0]);
    expect(simulado.doGenerateCalls).toHaveLength(0);
    const [m1, m3] = await montagens(e);
    // O modelo "Combo" do Liame, em pé, 15 s, sem a linha do preço; a foto do item primeiro, e as do mesmo produto (4 e 3).
    expect(m1).toMatchObject({ plan_item_id: itens[0], template: 'combo', format: '9x16', duration_s: 15, title: 'Smash Clássico', price_line: null, cta: 'Peça o seu', status: 'na_fila', requested_by: e.userId });
    expect(m1!.media_ids[0]).toBe(smash);
    expect([...m1!.media_ids].sort()).toEqual([smash, ...smashes].sort());
    expect(m3).toMatchObject({ plan_item_id: itens[2], title: 'Milk-shake' });
    expect([...m3!.media_ids].sort()).toEqual([shake, ...shakes].sort());
    const pedidoDoVideo = await ownerQuery<{ after: Record<string, unknown> }>(
      `select "after" from liame.audit_event where tenant_id = $1 and action = 'plano_conteudo.video_montado_pedido' order by chain_seq`,
      [e.tenantId],
    );
    expect(pedidoDoVideo.map((a) => [a.after.montage_id, a.after.fotos])).toEqual([
      [m1!.id, 4],
      [m3!.id, 3],
    ]);
    // A R4 enquanto o vídeo não saiu: as fotos pedidas pela montagem de outro item ficam presas na janela.
    const presaNaFila = await naTransacaoDaEmpresa(database, { tenantId: e.tenantId, userId: null }, () =>
      usoQuePrendeAFoto(currentTx(), { tenantId: e.tenantId, brandId: e.brandId, planId: id, itemId: itens[1]!, dia: dia(2), fuso: SP }, shakes[0]!),
    );
    expect(presaNaFila).toEqual({ onde: 'item', dia: dia(3), foto: shakes[0] });
    // Antes de o vídeo sair num post, a foto do vídeo ainda não tem uso na R4 dos posts.
    expect(await ultimoUso(e, smashes[1]!)).toBeNull();

    // Na fila: a peça espera de novo, sem gastar tentativa, e o pedido é um só por item.
    await rodar(e, new Date(AGORA.getTime() + 6 * 60_000));
    expect((await pecas(id)).map((p) => p.piece_reason)).toEqual(['video_montando', 'video_a_produzir', 'video_montando', 'video_a_produzir']);
    expect(await tentativas(id)).toEqual([0, 0, 0, 0]);
    expect(await montagens(e)).toHaveLength(2);

    // O vídeo do smash fica pronto (o serviço de montagem põe o vídeo em Fotos); o do shake não deu.
    const video = await videoGuardado(e, armazem, { duracaoMs: 15_000 });
    await ownerQuery(`update liame.brand_photo set montage_id = $2 where id = $1`, [video.id, m1!.id]);
    await ownerQuery(`update liame.video_montage set status = 'pronto', progress = 100, photo_id = $2, started_at = now(), finished_at = now() where id = $1`, [m1!.id, video.id]);
    await ownerQuery(`update liame.video_montage set status = 'nao_deu', error = 'Não deu para montar este vídeo.', started_at = now(), finished_at = now() where id = $1`, [m3!.id]);
    await rodar(e, new Date(AGORA.getTime() + 12 * 60_000));
    const [p1, p2, p3] = await pecas(id);
    // O Reels sai com o vídeo montado, pelo Social media (o vídeo vai com o produto e a descrição da foto do item).
    expect(p1).toMatchObject({ piece_status: 'pronta', piece_notes: ['video_montado'] });
    expect(await postDa(p1!.post_id!)).toMatchObject({ photo_id: video.id });
    expect(simulado.doGenerateCalls).toHaveLength(1);
    expect(JSON.stringify(simulado.doGenerateCalls[0]!.prompt)).toContain('Smash Clássico');
    // A montagem que não deu: o caminho do "sem vídeo que sirva", sem esperar o prazo (o vídeo montado do smash já saiu num post).
    expect([p2!.piece_status, p3!.piece_status, p3!.piece_reason]).toEqual(['esperando_foto', 'fora', 'montagem_nao_deu']);
    // A R4 depois do post (a régua única do Estrategista, do ajuste e das peças, V197): as fotos do vídeo montado saíram com ele.
    expect(await ultimoUso(e, smashes[1]!)).toBe(dia(1));
    expect(await ultimoUso(e, batata)).toBeNull();
    await ligarFlagDaEmpresa(api, 'video_montado', e.tenantId, false);
  }, 120_000);

  it('o Reels com foto sem o vídeo montado segue como hoje, sem pedir nada; com ele, o limite do dia da marca faz a peça esperar a virada do dia sem gastar tentativa; as regras novas (V119)', async () => {
    const e = await empresa('Brasa Reels Sem Montagem');
    const fotos = [await foto(e, 'Smash Clássico', 'De lado'), await foto(e, 'Smash Clássico', 'De cima'), await foto(e, 'Smash Clássico', 'Cortado'), await foto(e, 'Smash Clássico', 'Na bandeja')];
    const outras = [await foto(e, 'Combo', 'A bandeja'), await foto(e, 'Combo', 'De cima'), await foto(e, 'Combo', 'Com refri')];
    const um = await plano(e, [{ day: dia(1), format: 'reels', foto: fotos[0], idea: 'O smash da chapa ao prato' }]);
    await abrir(e, AGORA);
    await rodar(e, AGORA);
    // Sem a função, o Reels com foto espera o vídeo até o prazo, como hoje, e nenhum vídeo é pedido.
    expect((await pecas(um.id)).map((p) => [p.piece_status, p.piece_reason])).toEqual([['esperando_foto', 'video_a_produzir']]);
    expect(await montagens(e)).toEqual([]);

    // Com a função e os 10 vídeos de hoje já montados: a peça espera a virada do dia (no fuso da empresa), sem gastar tentativa.
    await ligarFlagDaEmpresa(api, 'video_montado', e.tenantId, true);
    for (let n = 0; n < 10; n += 1) {
      await ownerQuery(
        `insert into liame.video_montage (id, tenant_id, brand_id, template, format, duration_s, media_ids, title, cta, status, created_at)
         values ($1, $2, $3, 'destaque', '9x16', 10, $4::uuid[], 'Smash', 'Peça já', 'pronto', $5::timestamptz)`,
        [randomUUID(), e.tenantId, e.brandId, `{${fotos[1]}}`, AGORA.toISOString()],
      );
    }
    const dois = await plano(e, [{ day: dia(2), format: 'reels', foto: outras[0], idea: 'O combo na bandeja' }]);
    await abrir(e, AGORA);
    await rodar(e, AGORA);
    const [p] = await ownerQuery<{ piece_status: string; piece_reason: string; piece_attempts: number; piece_next_at: Date }>(
      `select piece_status, piece_reason, piece_attempts, piece_next_at from liame.content_plan_item where plan_id = $1`,
      [dois.id],
    );
    expect([p!.piece_status, p!.piece_reason, p!.piece_attempts]).toEqual(['esperando', 'limite_de_videos', 0]);
    expect(new Date(p!.piece_next_at).toISOString()).toBe(instanteLocal(somarDias(QUINTA, 1), '00:00', SP).toISOString());
    expect(await montagens(e)).toEqual([]);

    // As regras novas da 0190: o modelo do item pelo formato do código; de 1 a 8 fotos no pedido; um pedido por item.
    const item = um.itens[0]!;
    await expect(ownerQuery(`update liame.content_plan_item set template = 'Montagem' where id = $1`, [item])).rejects.toMatchObject({ code: '23514', constraint: 'content_plan_item_modelo' });
    expect(await ownerQuery(`update liame.content_plan_item set template = 'montagem' where id = $1 returning id`, [item])).toHaveLength(1);
    const pedido = (n: number, planItem: string | null) =>
      ownerQuery(
        `insert into liame.video_montage (id, tenant_id, brand_id, template, format, duration_s, media_ids, title, cta, status, plan_item_id)
         values ($1, $2, $3, 'combo', '9x16', 15, $4::uuid[], 'Smash', 'Peça já', 'pronto', $5) returning id`,
        [randomUUID(), e.tenantId, e.brandId, `{${Array.from({ length: n }, () => fotos[1]).join(',')}}`, planItem],
      );
    await expect(pedido(9, null)).rejects.toMatchObject({ code: '23514', constraint: 'video_montage_midias' });
    await expect(pedido(0, null)).rejects.toMatchObject({ code: '23514', constraint: 'video_montage_midias' });
    expect(await pedido(8, item)).toHaveLength(1);
    await expect(pedido(3, item)).rejects.toMatchObject({ code: '23505', constraint: 'video_montage_do_item' });
    await ligarFlagDaEmpresa(api, 'video_montado', e.tenantId, false);
  }, 120_000);

  // ---------------------------------------------------------------- PC12, parte 2: o Reels com os melhores trechos (Z16)
  type ComCortes = Montagem & { cuts: Array<{ media_id: string; start_ms: number; end_ms: number; caption: string }> | null };
  const comCortes = (e: EmpresaComCanais) =>
    ownerQuery<ComCortes>(
      `select id, plan_item_id, template, format, duration_s, media_ids, title, price_line, cta, cuts, status, requested_by from liame.video_montage
        where tenant_id = $1 and plan_item_id is not null order by created_at, id`,
      [e.tenantId],
    );
  /** Um vídeo do produto com os trechos lidos (PC3, parte 4; migration 0184): [começo, fim, nota da troca, som]. */
  async function videoComTrechos(e: EmpresaComCanais, produto: string, trechos: Array<[number, number, number | null, string]>, duracaoMs = 24_000): Promise<string> {
    const v = await videoGuardado(e, armazem, { duracaoMs });
    await ownerQuery(`update liame.brand_photo set product = $2, description = $3 where id = $1`, [v.id, produto, `O ${produto} em vídeo`]);
    await ownerQuery(
      `insert into liame.brand_photo_analysis (photo_id, tenant_id, brand_id, status, priority, next_at, segments_status, segments_at, segments_audio)
       values ($1, $2, $3, 'na_fila', 0, now(), 'lidos', now(), true)`,
      [v.id, e.tenantId, e.brandId],
    );
    for (const [n, [inicio, fim, nota, som]] of trechos.entries()) {
      await ownerQuery(
        `insert into liame.brand_photo_segment (photo_id, position, tenant_id, brand_id, start_ms, end_ms, starts_by, cut_score, sound, motion)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 50)`,
        [v.id, n + 1, e.tenantId, e.brandId, inicio, fim, inicio === 0 ? 'inicio' : 'cena', inicio === 0 ? null : nota, som],
      );
    }
    return v.id;
  }
  /** Os trechos que dão o Reels: o primeiro, sem nota; o melhor no meio (nota 80, som forte); o último, mais fraco. */
  const BONS: Array<[number, number, number | null, string]> = [
    [0, 6000, null, 'forte'],
    [6000, 12_000, 80, 'forte'],
    [12_000, 24_000, 30, 'medio'],
  ];

  it('o Reels com foto e os trechos (PC12, parte 2): com video_momentos, os melhores trechos dos vídeos do produto vêm antes das fotos montadas; sem trechos que bastem, as fotos; a chamada que a régua recusa vira "Peça o seu"; o vídeo de origem descansa (R4); pronto, sai com video_montado e video_trechos; não deu, volta ao vídeo livre sem pedir outro', async () => {
    const e = await empresa('Brasa Trechos');
    await ligarFlagDaEmpresa(api, 'video_montado', e.tenantId, true);
    await ligarFlagDaEmpresa(api, 'video_momentos', e.tenantId, true);
    const marca = (await ownerQuery<{ name: string }>(`select name from liame.brand where id = $1`, [e.brandId]))[0]!.name;
    // O smash: 4 fotos (a montagem com fotos seria possível) e 2 vídeos com trechos que bastam.
    const smash = await foto(e, 'Smash Clássico', 'O smash de lado');
    for (const d of ['De cima', 'Cortado', 'Na bandeja']) await foto(e, 'Smash Clássico', d);
    const v1 = await videoComTrechos(e, 'Smash Clássico', BONS);
    const v2 = await videoComTrechos(e, 'Smash Clássico', [
      [0, 10_000, null, 'baixo'],
      [10_000, 24_000, 90, 'sem_som'],
    ]);
    // A batata: o vídeo dela tem um trecho só (não dá 2 cortes): a montagem sai com as fotos.
    const batata = await foto(e, 'Batata Rústica', 'A porção');
    for (const d of ['De cima', 'Com páprica', 'No cone']) await foto(e, 'Batata Rústica', d);
    await videoComTrechos(e, 'Batata Rústica', [[0, 24_000, null, 'forte']]);
    // O shake: o vídeo com bons trechos está no calendário de outro item a menos de 21 dias (R4): as fotos montam.
    const shake = await foto(e, 'Milk-shake', 'O shake');
    for (const d of ['De cima', 'Com canudo', 'Na mesa']) await foto(e, 'Milk-shake', d);
    const videoDoShake = await videoComTrechos(e, 'Milk-shake', BONS);
    // A costela: um vídeo só, com dois trechos bons; a chamada do item tem um preço que não é oferta (a régua recusa).
    const costela = await foto(e, 'Costela', 'A costela no prato');
    const videoDaCostela = await videoComTrechos(
      e,
      'Costela',
      [
        [0, 5000, null, 'forte'],
        [5000, 12_000, 70, 'forte'],
        [12_000, 20_000, 60, 'medio'],
      ],
      20_000,
    );
    const { id, itens } = await plano(e, [
      { day: dia(1), format: 'reels', foto: smash, idea: 'O smash da chapa ao prato' },
      { day: dia(2), format: 'reels', foto: batata, idea: 'A batata saindo do óleo' },
      { day: dia(3), format: 'reels', foto: shake, idea: 'O milk-shake sendo batido' },
      { day: dia(4), format: 'reels', foto: costela, idea: 'A costela desfiando' },
      // Na segunda semana (ainda não abre): o Story com o vídeo do shake prende o vídeo para o Reels do dia 3.
      { day: dia(8), format: 'story', foto: videoDoShake, idea: 'O shake no Story' },
    ]);
    await ownerQuery(`update liame.content_plan_item set cta = 'Hoje por R$ 9,90' where id = $1`, [itens[3]]);
    await abrir(e, AGORA);
    await rodar(e, AGORA);
    expect((await pecas(id)).slice(0, 4).map((p) => [p.piece_status, p.piece_reason])).toEqual([
      ['esperando', 'video_montando'],
      ['esperando', 'video_montando'],
      ['esperando', 'video_montando'],
      ['esperando', 'video_montando'],
    ]);
    expect(await tentativas(id)).toEqual([0, 0, 0, 0, 0]);
    expect(simulado.doGenerateCalls).toHaveLength(0);
    const [mSmash, mBatata, mShake, mCostela] = await comCortes(e);
    // O smash pelos trechos, por código: os 3 melhores (o do meio do vídeo 1, o fim do vídeo 2 e o fim do vídeo 1), cada um
    // com 5 s pelo meio do trecho, somando os 15 s; na ordem do vídeo de melhor nota e, dentro dele, do tempo.
    expect(mSmash).toMatchObject({ plan_item_id: itens[0], template: 'momentos', format: '9x16', duration_s: 15, title: 'Os melhores momentos', price_line: null, cta: '', status: 'na_fila', requested_by: e.userId });
    expect(mSmash!.media_ids).toEqual([v1, v2]);
    expect(mSmash!.cuts).toEqual([
      { media_id: v1, start_ms: 6500, end_ms: 11_500, caption: 'Smash Clássico' },
      { media_id: v1, start_ms: 15_500, end_ms: 20_500, caption: marca },
      { media_id: v2, start_ms: 14_500, end_ms: 19_500, caption: 'Peça o seu' },
    ]);
    // A batata (um trecho só) e o shake (o vídeo preso pela R4) pelas fotos, como a parte 1.
    expect(mBatata).toMatchObject({ plan_item_id: itens[1], template: 'combo', cuts: null, title: 'Batata Rústica' });
    expect(mBatata!.media_ids[0]).toBe(batata);
    expect(mShake).toMatchObject({ plan_item_id: itens[2], template: 'combo', cuts: null });
    expect(mShake!.media_ids).not.toContain(videoDoShake);
    // A costela: a chamada com o preço (sem oferta) foi recusada pela régua dos cortes; vai a padrão.
    expect(mCostela).toMatchObject({ plan_item_id: itens[3], template: 'momentos', media_ids: [videoDaCostela] });
    expect(mCostela!.cuts).toEqual([
      { media_id: videoDaCostela, start_ms: 5000, end_ms: 12_000, caption: 'Costela' },
      { media_id: videoDaCostela, start_ms: 12_000, end_ms: 20_000, caption: 'Peça o seu' },
    ]);
    const auditoria = await ownerQuery<{ after: Record<string, unknown> }>(
      `select "after" from liame.audit_event where tenant_id = $1 and action = 'plano_conteudo.video_montado_pedido' order by chain_seq`,
      [e.tenantId],
    );
    expect(auditoria.map((a) => [a.after.montage_id, a.after.template, a.after.videos ?? null, a.after.cortes ?? null, a.after.fotos ?? null])).toEqual([
      [mSmash!.id, 'momentos', 2, 3, null],
      [mBatata!.id, 'combo', null, null, 4],
      [mShake!.id, 'combo', null, null, 4],
      [mCostela!.id, 'momentos', 1, 2, null],
    ]);
    // Enquanto o vídeo não sai, os vídeos de origem ficam presos para os outros itens (V197).
    const presoNaFila = await naTransacaoDaEmpresa(database, { tenantId: e.tenantId, userId: null }, () =>
      usoQuePrendeAFoto(currentTx(), { tenantId: e.tenantId, brandId: e.brandId, planId: id, itemId: itens[1]!, dia: dia(2), fuso: SP }, v2),
    );
    expect(presoNaFila).toEqual({ onde: 'item', dia: dia(1), foto: v2 });

    // O vídeo do smash fica pronto; o da costela não deu.
    const video = await videoGuardado(e, armazem, { duracaoMs: 15_000 });
    await ownerQuery(`update liame.brand_photo set montage_id = $2 where id = $1`, [video.id, mSmash!.id]);
    await ownerQuery(`update liame.video_montage set status = 'pronto', progress = 100, photo_id = $2, started_at = now(), finished_at = now() where id = $1`, [mSmash!.id, video.id]);
    await ownerQuery(`update liame.video_montage set status = 'nao_deu', error = 'Não deu para montar este vídeo.', started_at = now(), finished_at = now() where id = $1`, [mCostela!.id]);
    await rodar(e, new Date(AGORA.getTime() + 12 * 60_000));
    const [p1, , , p4] = await pecas(id);
    // O Reels sai com o vídeo dos trechos, pelo Social media (com o produto e a descrição do primeiro vídeo de origem).
    expect(p1).toMatchObject({ piece_status: 'pronta', piece_notes: ['video_montado', 'video_trechos'] });
    expect(await postDa(p1!.post_id!)).toMatchObject({ photo_id: video.id });
    expect(JSON.stringify(simulado.doGenerateCalls[0]!.prompt)).toContain('Smash Clássico');
    // A R4 depois do post: os vídeos de origem saíram com ele.
    expect(await ultimoUso(e, v1)).toBe(dia(1));
    expect(await ultimoUso(e, v2)).toBe(dia(1));
    // A costela: o pedido que não deu solta o vídeo dela, que serve inteiro (o caminho de antes); nenhum pedido novo.
    expect(p4).toMatchObject({ piece_status: 'pronta' });
    expect(p4!.piece_notes).toContain('outra_foto');
    expect(p4!.piece_notes).not.toContain('video_trechos');
    expect((await comCortes(e)).filter((m) => m.plan_item_id === itens[3])).toHaveLength(1);
    await ligarFlagDaEmpresa(api, 'video_momentos', e.tenantId, false);
    await ligarFlagDaEmpresa(api, 'video_montado', e.tenantId, false);
  }, 180_000);

  it('sem video_momentos, os vídeos com trechos não entram: o Reels com foto monta com as fotos (a parte 1)', async () => {
    const e = await empresa('Brasa Sem Trechos');
    await ligarFlagDaEmpresa(api, 'video_montado', e.tenantId, true);
    const smash = await foto(e, 'Smash Clássico', 'O smash de lado');
    for (const d of ['De cima', 'Cortado', 'Na bandeja']) await foto(e, 'Smash Clássico', d);
    const v1 = await videoComTrechos(e, 'Smash Clássico', BONS);
    const { itens } = await plano(e, [{ day: dia(1), format: 'reels', foto: smash, idea: 'O smash da chapa ao prato' }]);
    await abrir(e, AGORA);
    await rodar(e, AGORA);
    const [m] = await comCortes(e);
    expect(m).toMatchObject({ plan_item_id: itens[0], template: 'combo', cuts: null });
    expect(m!.media_ids).not.toContain(v1);
    await ligarFlagDaEmpresa(api, 'video_montado', e.tenantId, false);
  }, 120_000);

  it('o "A produzir" de Reels cujo prazo passou sem vídeo livre: monta com as fotos do produto do item, antes de o item sair; sem elas, sai', async () => {
    const e = await empresa('Brasa Produzir Vencido');
    await ligarFlagDaEmpresa(api, 'video_montado', e.tenantId, true);
    await ligarFlagDaEmpresa(api, 'video_momentos', e.tenantId, true);
    // O nome do produto do item vem dos pedidos do Regem pelo código (como a peça lê).
    const conta = randomUUID();
    await ownerQuery(
      `insert into liame.connected_account (id, tenant_id, brand_id, provider, external_id, name, currency, timezone) values ($1, $2, $3, 'regem', $4, 'Loja', 'BRL', 'America/Sao_Paulo')`,
      [conta, e.tenantId, e.brandId, `loja-${randomUUID().slice(0, 8)}`],
    );
    for (const [codigo, nome] of [
      ['costela-01', 'Costela da Casa'],
      ['picanha-01', 'Picanha'],
    ]) {
      const pedidoRegem = randomUUID();
      await ownerQuery(
        `insert into liame.order_fact (id, tenant_id, brand_id, connected_account_id, provider, external_id, channel, channel_group, status, currency, timezone,
                                       revenue_micros, placed_at, confirmed_at, source_version, source_updated_at)
         values ($1, $2, $3, $4, 'regem', $5, 'cardapio', 'cardapio', 'confirmado', 'BRL', 'America/Sao_Paulo', 35000000, now() - interval '2 days', now() - interval '2 days', 1, now())`,
        [pedidoRegem, e.tenantId, e.brandId, conta, `p-${pedidoRegem.slice(0, 8)}`],
      );
      await ownerQuery(
        `insert into liame.order_item_fact (id, tenant_id, order_id, external_id, product_external_id, name, quantity, revenue_micros) values (gen_random_uuid(), $1, $2, 'i1', $3, $4, 1, 35000000)`,
        [e.tenantId, pedidoRegem, codigo, nome],
      );
    }
    const costelas = [await foto(e, 'Costela da Casa', 'No prato'), await foto(e, 'Costela da Casa', 'Desfiando'), await foto(e, 'Costela da Casa', 'Na tábua')];
    const { id, itens } = await plano(e, [
      { day: dia(2), format: 'reels', idea: 'A costela desfiando' },
      { day: dia(3), format: 'reels', idea: 'A picanha na brasa' },
    ]);
    await ownerQuery(`update liame.content_plan_item set product_code = 'costela-01' where id = $1`, [itens[0]]);
    await ownerQuery(`update liame.content_plan_item set product_code = 'picanha-01' where id = $1`, [itens[1]]);
    await abrir(e, AGORA);
    await rodar(e, AGORA);
    expect((await pecas(id)).map((p) => [p.piece_status, p.piece_reason])).toEqual([
      ['esperando_foto', 'video_a_produzir'],
      ['esperando_foto', 'video_a_produzir'],
    ]);
    expect(await comCortes(e)).toEqual([]);
    // O prazo passou (a véspera às 14h) sem vídeo nenhum em Fotos: a costela monta com as fotos dela; a picanha, sem foto, sai.
    await rodar(e, as(dia(2), '14:01'));
    expect((await pecas(id)).map((p) => [p.piece_status, p.piece_reason])).toEqual([
      ['esperando', 'video_montando'],
      ['fora', 'sem_video_que_sirva'],
    ]);
    const [m] = await comCortes(e);
    expect(m).toMatchObject({ plan_item_id: itens[0], template: 'combo', title: 'Costela da Casa', cuts: null });
    expect([...m!.media_ids].sort()).toEqual([...costelas].sort());
    await ligarFlagDaEmpresa(api, 'video_momentos', e.tenantId, false);
    await ligarFlagDaEmpresa(api, 'video_montado', e.tenantId, false);
  }, 120_000);
});
