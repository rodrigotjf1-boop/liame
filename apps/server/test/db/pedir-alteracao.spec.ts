import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import type { ContentDatesResponse, ContentInstagramXrayResponse, ContentPlanItem, ContentProductsResponse } from '@liame/contracts';
import { createDatabase, type Database, runMigrations } from '@liame/database';
import { MockLanguageModelV4 } from 'ai/test';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TAREFA_ESTRATEGISTA_CONTEUDO } from '../../src/ai/estrategista/conteudo.js';
import { AiGateway } from '../../src/ai/gateway.js';
import { ModelosIa } from '../../src/ai/modelos.js';
import { currentStep, totpCode } from '../../src/auth/totp.js';
import { naTransacaoDaEmpresa } from '../../src/ai/na-empresa.js';
import { loadConfig } from '../../src/config.js';
import { currentTx } from '../../src/context/request-context.js';
import type { ConteudoService } from '../../src/conteudo/conteudo.service.js';
import { diaNoFuso, instanteLocal, somarDias } from '../../src/conteudo/pecas.js';
import { FlagService } from '../../src/flags/flag.service.js';
import { ARMAZEM_DE_IMAGENS, type ArmazemNaMemoria } from '../../src/imagens/armazem.js';
import { PostsService } from '../../src/posts/posts.service.js';
import { MENSAGEM_DA_TROCA_RECUSADA, PlanoDeConteudoLoop } from '../../src/worker/plano-de-conteudo-loop.js';
import { fotosDoCalendario, PlanoDeConteudoEstrategista } from '../../src/worker/plano-de-conteudo.service.js';
import { PecasDaSemanaLoop } from '../../src/worker/pecas-da-semana-loop.js';
import { PecasDaSemanaService } from '../../src/worker/pecas-da-semana.service.js';
import { ownerQuery, resetIpRateLimits, startApi, type TestApi } from '../helpers/api.js';
import * as ia from '../helpers/ia.js';
import { ligarFlagDaEmpresa } from '../helpers/meta-de-mentira.js';
import { type EmpresaComCanais, empresaComCanais, fotoGuardada } from '../helpers/posts-semeados.js';
import { APP_URL, hasDb, OWNER_URL } from './env.js';

// PC21, parte 1 (`plano-conteudo.md` §19.7; D-PC-82 e D-PC-93; migration 0208): o "Pedir alteração" de um item, contra o
// Postgres e com os modelos simulados (nenhum fornecedor é chamado, a Meta não é chamada). O que se prova:
//   - as recusas antes de gastar e antes da primeira gravação (422 campo a campo, 409 de cada estado), sem contar pedido;
//   - a mesma chave que não conta de novo e a chave com outro pedido (V149); a trilha só com os tamanhos;
//   - a ideia ao Estrategista: UMA alternativa pela fila das trocas, com o pedido entre marcas, sem contar troca; o pedido
//     com a peça pronta (o post do próprio plano não ocupa o dia: ERR-315); "Ficar com esta" (a nova pela troca, a anterior
//     larga a ideia); a falha que não devolve troca nenhuma; "Aceitar", "Aceitar todos", "Trocar", "Outro texto" e "Editar"
//     esperando a escolha;
//   - o texto ao Social media: a peça sai de Aprovações e se refaz com o texto de antes e o pedido entre marcas; a versão
//     nova ao lado da anterior; "Ficar com esta" (a nova aceita o item, a anterior volta pelo "Editar"); o item agendado que
//     perde a aprovação; a ideia só no calendário proposto;
//   - a imagem ao Criativo, como o "Refazer esta mídia" (o nível, a fila, a chave); os limites de 5 e 40 divididos.
// PC21, parte 2 (D-PC-94, sem migration): o "Pedir alteração do dia" e o "Ficar com as novas (N)":
//   - as recusas antes de gastar e de gravar (422 no campo, 409 do plano que mudou, do dia que não cabe nos 40 e do dia sem
//     post para refazer); quem entra e quem fica de fora, com o motivo, na ordem da hora; o outro dia fica como está;
//   - o texto e a imagem: o post do feed aos dois, o Story só à imagem, 1 pedido por post; a mesma chave (V149);
//   - "Ficar com as novas" só com o que chegou inteiro: o post com o texto e a foto novos fica com a foto e com o texto como
//     o da pessoa, sem chamar a IA de novo;
//   - a ideia: uma troca por post, em sequência, cada uma vendo as ideias e as fotos novas dos outros do dia (sem ocupar a
//     vaga deles no teto do dia); "Ficar com as novas" troca todos sem gastar troca.
// O relógio das peças é o da PC13 (a quinta-feira que vem às 10h no fuso da loja); as rotas e a fila das trocas usam o
// relógio de verdade, e os dias do plano ficam todos depois dele.

const SP = 'America/Sao_Paulo';
const HOJE = diaNoFuso(new Date(), SP);
const diaDaSemana = new Date(`${HOJE}T12:00:00Z`).getUTCDay();
const QUINTA = somarDias(HOJE, (4 - diaDaSemana + 7) % 7 || 7);
const AGORA = instanteLocal(QUINTA, '10:00', SP);
const SEG = somarDias(QUINTA, 4);
const dia = (n: number) => somarDias(SEG, n);
const depois = (minutos: number) => new Date(AGORA.getTime() + minutos * 60_000);

const IG = 'Bateu a fome? Sai quentinho da chapa. 🍔\nPassa aqui no Centro.';
const FB = 'Bateu a fome? Sai quentinho da chapa.\nPassa aqui no Centro.';
const NOVO_IG = 'Smash na chapa, pão da casa. Pede pelo delivery hoje. 🍔';
const NOVO_FB = 'Smash na chapa, pão da casa. Pede pelo delivery hoje.';
const CHAVES = ['plano_conteudo', 'ia', 'stories', 'videos', 'criacao_ia', 'formas_e_direcao'] as const;
const MIX = { reels: 2, carrossel: 2, foto: 6, story: 2 };

type ItemDoBanco = {
  status: string;
  decision: string | null;
  idea: string;
  photo_id: string | null;
  piece_status: string | null;
  post_id: string | null;
  person_text: string | null;
  alternatives_status: string | null;
  change_request: string | null;
  change_to: string | null;
  change_previous_text: string | null;
  ai_media_status: string | null;
  ai_media_request: string | null;
  ai_media_requests: number;
};

describe.skipIf(!hasDb)('"Pedir alteração" de um item (PC21, parte 1): o texto ao Social media, a ideia ao Estrategista e a imagem ao Criativo', () => {
  let api: TestApi;
  let database: Database;
  let armazem: ArmazemNaMemoria;
  let modelos: ia.ModelosDeTeste;
  let rotaDoSocial: { provider: string; model: string };
  let rotaDoEstrategista: { provider: string; model: string };
  let pecasLoop: PecasDaSemanaLoop;
  let planoLoop: PlanoDeConteudoLoop;
  /** O que o Social media de mentira escreve agora (o teste troca para ver a versão nova chegar). */
  let textos = { ig: IG, fb: FB };

  const social = new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: 'text' as const, text: JSON.stringify({ foto: 'F1', sem_foto: '', textos: [{ canal: 'instagram', texto: textos.ig }, { canal: 'facebook', texto: textos.fb }] }) }],
      finishReason: { unified: 'stop' as const, raw: undefined },
      usage: ia.uso(1500, 200),
      warnings: [],
    }),
  });
  /** O Estrategista de mentira das trocas: devolve o corpo dado (2.000 tokens de entrada e 800 de saída). */
  const estrategista = (corpo: unknown) => {
    const mock = new MockLanguageModelV4({
      doGenerate: async () => ({ content: [{ type: 'text' as const, text: JSON.stringify(corpo) }], finishReason: { unified: 'stop' as const, raw: undefined }, usage: ia.uso(2000, 800), warnings: [] }),
    });
    modelos.porChave.set(`${rotaDoEstrategista.provider}/${rotaDoEstrategista.model}`, mock);
    return mock;
  };

  // O raio-x, o ranking e as datas de mentira (as rotas deles têm os testes próprios): o raio-x pronto, sem o Regem.
  const conteudo = {
    raioXDoInstagram: async (_q: unknown, brandId: string): Promise<ContentInstagramXrayResponse> => ({
      brand_id: brandId,
      availability: { status: 'disponivel' },
      reading: { situation: 'lido', read_at: new Date().toISOString(), next_at: null, metrics_permission: true },
      xray: {
        coverage: { posts: 30, with_metrics: 30, oldest: null, newest: null, first_read_done: true },
        formats: [{ kind: 'foto', posts: 30, test: false, reach_mean: 800, reach_median: 700, views_mean: null, shares_per_1000: 1, saves_per_1000: 2, comments_per_1000: 0.5 }],
        when: { grid: [], weekdays_without_posts: [], gap_days_median: null },
        best: [],
        worst: [],
        trend: { last: { from: HOJE, to: HOJE, posts: 0, reach_mean: null }, previous: { from: HOJE, to: HOJE, posts: 0, reach_mean: null }, still_counting: 0 },
        captions: { length_mean: null, with_question_pct: null, with_call_pct: null, hashtags_mean: null, top_hashtags: [] },
      },
      sales_by_hour: null,
      generated_at: new Date().toISOString(),
    }),
    produtos: async (_q: unknown, brandId: string): Promise<ContentProductsResponse> => ({ brand_id: brandId, unit_id: null, availability: { status: 'sem_regem' }, ranking: null, generated_at: new Date().toISOString() }),
    datas: async (_q: unknown, q: { brand_id: string; from?: string; to?: string }): Promise<ContentDatesResponse> => ({
      brand_id: q.brand_id,
      unit_id: null,
      availability: { status: 'disponivel' },
      from: q.from ?? HOJE,
      to: q.to ?? HOJE,
      municipality: null,
      pulse_status: 'desligado',
      dates: [],
      trends: [],
      generated_at: new Date().toISOString(),
    }),
  } as unknown as ConteudoService;

  beforeAll(async () => {
    await runMigrations({ connectionString: OWNER_URL, dir: resolve(process.cwd(), '../../packages/database/migrations') });
    api = await startApi();
    await resetIpRateLimits();
    database = createDatabase({ connectionString: APP_URL, max: 8, applicationName: 'liame-test' });
    const flags = api.app.get(FlagService);
    armazem = api.app.get(ARMAZEM_DE_IMAGENS);
    modelos = new ia.ModelosDeTeste(loadConfig());
    api.app.get(ModelosIa).modelo = (provider, model) => modelos.modelo(provider, model);
    rotaDoSocial = await ia.rotaCompartilhada(modelos, 'social_post', social);
    rotaDoEstrategista = await ia.rotaCompartilhada(modelos, TAREFA_ESTRATEGISTA_CONTEUDO, social);
    pecasLoop = new PecasDaSemanaLoop(database, new PecasDaSemanaService(database, flags, api.app.get(AiGateway), api.app.get(PostsService)));
    planoLoop = new PlanoDeConteudoLoop(database, flags, new PlanoDeConteudoEstrategista(database, api.app.get(AiGateway), flags, conteudo));
  }, 120_000);
  beforeEach(async () => {
    modelos.porChave.set(`${rotaDoSocial.provider}/${rotaDoSocial.model}`, social);
    social.doGenerateCalls.length = 0;
    textos = { ig: IG, fb: FB };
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
  async function empresa(nome: string): Promise<EmpresaComCanais> {
    const e = await empresaComCanais(api, nome);
    await ownerQuery(`update liame.organization set timezone = $2 where id = $1`, [e.tenantId, SP]);
    const salvo = await api.call('PUT', '/v1/brand-dossier', { cookie: e.cookie, body: { brand_id: e.brandId, base_version: 0, content: dossie } });
    expect(salvo.status, JSON.stringify(salvo.body)).toBe(200);
    for (const flag of CHAVES) await ligarFlagDaEmpresa(api, flag, e.tenantId, true);
    return e;
  }
  type ItemDoTeste = { day: string; format: 'foto' | 'story'; foto?: string; idea?: string; time?: string };
  /** O calendário proposto, como o Estrategista grava (às 18h, ou na hora dada). */
  async function proposto(e: EmpresaComCanais, itens: ItemDoTeste[]): Promise<{ id: string; itens: string[] }> {
    const id = randomUUID();
    await ownerQuery(
      `insert into liame.content_plan (id, tenant_id, brand_id, status, from_day, to_day, objective, channels, mix, created_by, summary)
       values ($1, $2, $3, 'proposto', $4::date, $5::date, 'engajamento', '["instagram", "pagina"]'::jsonb, $6::jsonb, $7, 'Plano do teste.')`,
      [id, e.tenantId, e.brandId, SEG, dia(13), JSON.stringify(MIX), e.userId],
    );
    const ids: string[] = [];
    for (const [n, i] of itens.entries()) {
      const itemId = randomUUID();
      ids.push(itemId);
      const produzir = i.foto ? null : JSON.stringify({ what: 'A foto do dia', format: 'foto', due: somarDias(i.day, -1) });
      await ownerQuery(
        `insert into liame.content_plan_item (id, tenant_id, plan_id, position, day, time_local, format, pillar, metric, photo_id, photo_to_produce, idea, why, status, checks)
         values ($1, $2, $3, $4, $5::date, $10::time, $6, 'produto', 'salvos', $7, $8::jsonb, $9, 'O objetivo pede salvos.', 'proposto', '[]'::jsonb)`,
        [itemId, e.tenantId, id, n, i.day, i.format, i.foto ?? null, produzir, i.idea ?? `A ideia ${n}`, i.time ?? '18:00'],
      );
    }
    return { id, itens: ids };
  }
  const item = async (itemId: string) =>
    (
      await ownerQuery<ItemDoBanco>(
        `select status, decision, idea, photo_id, piece_status, post_id, person_text, alternatives_status, change_request, change_to, change_previous_text,
                ai_media_status, ai_media_request, ai_media_requests
           from liame.content_plan_item where id = $1`,
        [itemId],
      )
    )[0]!;
  const doPlano = async (planId: string) =>
    (await ownerQuery<{ swaps_used: number; ai_media_requests: number; status: string }>(`select swaps_used, ai_media_requests, status from liame.content_plan where id = $1`, [planId]))[0]!;
  const abrir = (e: EmpresaComCanais, agora: Date) => pecasLoop.abrir(200, agora, { tenantIds: [e.tenantId] });
  const rodar = (e: EmpresaComCanais, agora: Date) => pecasLoop.executarLote(10, { tenantIds: [e.tenantId] }, agora);
  const trocas = (e: EmpresaComCanais) => planoLoop.executarTrocas(5, { tenantIds: [e.tenantId] });
  const acaoDoPost = async (postId: string) =>
    (await ownerQuery<{ id: string; status: string; status_reason: string | null; plan_hash: string }>(`select a.id, a.status, a.status_reason, a.plan_hash from liame.social_post p join liame.action_request a on a.id = p.action_id where p.id = $1`, [postId]))[0]!;
  const textoDoCanal = async (postId: string, canal: string) =>
    (await ownerQuery<{ body: string }>(`select body from liame.social_post_channel where post_id = $1 and channel = $2`, [postId, canal]))[0]?.body ?? null;
  const caminho = (planId: string, resto: string) => `/v1/content/plans/${planId}/${resto}`;
  const enviar = (cookie: string, url: string, body?: unknown) => api.call('POST', url, body === undefined ? { cookie } : { cookie, body });
  const detalhe = async (e: EmpresaComCanais, planId: string) => {
    const r = await api.call('GET', `/v1/content/plans/${planId}`, { cookie: e.cookie });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body as { content_hash: string; plan: { swaps_used: number; ai_media_requests_used?: number }; items: ContentPlanItem[] };
  };
  const doItem = (corpo: { items: ContentPlanItem[] }, itemId: string) => corpo.items.find((i) => i.id === itemId)!;
  const trilha = (e: EmpresaComCanais, acao: string) =>
    ownerQuery<{ after: Record<string, unknown> }>(`select "after" from liame.audit_event where tenant_id = $1 and action = $2 order by chain_seq`, [e.tenantId, `plano_conteudo.${acao}`]);
  async function codigo(e: EmpresaComCanais): Promise<string> {
    await ownerQuery(`update liame.app_user set totp_last_step = null where id = $1`, [e.userId]);
    await ownerQuery(`delete from liame.rate_limit where key = $1`, [`segundo-fator:${e.userId}`]);
    return totpCode(e.secret, currentStep());
  }
  /** A alternativa do Estrategista no dia, na hora e no formato do item (o que a troca confere); 18h e foto sem outra dada. */
  const alternativa = (dia: string, ideia: string, o: { hora?: string; formato?: string; foto?: string | null } = {}) => ({
    dia,
    hora: o.hora ?? '18:00',
    formato: o.formato ?? 'foto',
    pilar: 'bastidor',
    metrica: 'alcance',
    foto: o.foto ?? null,
    foto_a_produzir: 'O smash sendo montado na chapa, de perto',
    ideia,
    chamada: null,
    produto: null,
    data: null,
    porque: 'O objetivo pede conversa com quem segue a marca.',
    reels_de_teste: false,
  });

  // ---------------------------------------------------------------- as recusas e a ideia ao Estrategista

  it('as recusas antes de gastar; a ideia ao Estrategista: uma alternativa com o pedido entre marcas, sem troca; "Ficar com esta"; a falha não devolve troca', async () => {
    const e = await empresa('Brasa Alteração Ideia');
    const f = [await foto(e, 'Batata Rústica', 'A porção'), await foto(e, 'Smash Clássico', 'O smash'), await foto(e, 'Milk-shake', 'O shake')];
    const { id, itens } = await proposto(e, [
      { day: dia(1), format: 'foto', foto: f[0] },
      { day: dia(2), format: 'foto', foto: f[1] },
      { day: dia(3), format: 'story', foto: f[2] },
      { day: dia(4), format: 'foto', idea: 'Os anéis de cebola' },
    ]);
    await abrir(e, AGORA);
    await rodar(e, AGORA);
    expect((await Promise.all(itens.map(item))).map((i) => i.piece_status)).toEqual(['pronta', 'pronta', 'pronta', 'esperando_foto']);
    // A peça de um item deste plano não prende a foto na troca (ERR-315): sem o plano, a foto do item 1 fica presa no dia
    // dele pelo post da peça; com o plano (o que a troca usa), ela fica livre, e os outros itens a prendem pela troca.
    const usoNaTroca = async (plano?: string) =>
      (await naTransacaoDaEmpresa(database, { tenantId: e.tenantId, userId: null }, () => fotosDoCalendario(currentTx(), e.brandId, SP, plano))).find((x) => x.id === f[1])
        ?.ultimoUso ?? null;
    expect([await usoNaTroca(), await usoNaTroca(id)]).toEqual([dia(2), null]);
    let d = await detalhe(e, id);
    const pedir =(itemId: string, body: Record<string, unknown>) => enviar(e.cookie, caminho(id, `items/${itemId}/change`), { content_hash: d.content_hash, key: randomUUID(), ...body });
    const escolher = (itemId: string, keep: string) => enviar(e.cookie, caminho(id, `items/${itemId}/change-choice`), { content_hash: d.content_hash, keep });

    // ---- Sem a função `formas_e_direcao` (a Política 7.20 nova ainda não vale; §19.13), com a `criacao_ia` ligada: o pedido
    // do item e o do dia voltam 409 `funcao-desligada` antes de tudo, sem gravar nada e sem contar pedido.
    await ligarFlagDaEmpresa(api, 'formas_e_direcao', e.tenantId, false);
    const antesDaFuncao = await Promise.all(itens.map(item));
    const semAFuncao = [
      await pedir(itens[0]!, { text: 'Mais curto', text_to: 'social' }),
      await enviar(e.cookie, caminho(id, 'day-change'), { content_hash: d.content_hash, key: randomUUID(), day: dia(1), request: 'Mais curto', parts: { idea: false, text: true, media: false } }),
    ];
    expect(semAFuncao.map((r) => [r.status, r.body.code])).toEqual([
      [409, 'funcao-desligada'],
      [409, 'funcao-desligada'],
    ]);
    expect(await Promise.all(itens.map(item))).toEqual(antesDaFuncao);
    expect(await doPlano(id)).toMatchObject({ ai_media_requests: 0 });
    await ligarFlagDaEmpresa(api, 'formas_e_direcao', e.tenantId, true);

    // ---- As recusas: cada uma no campo dela, sem gravar nada e sem contar pedido.
    const recusas: Array<[string, Record<string, unknown>, number, string, string | null]> = [
      [itens[0]!, {}, 422, 'pedido-vazio', 'text'],
      [itens[0]!, { text: '   ', media: '  ' }, 422, 'pedido-vazio', 'text'],
      [itens[0]!, { text: 'Mais curto' }, 422, 'sem-destino', 'text_to'],
      [itens[0]!, { text_to: 'social', media: 'Fundo de madeira clara' }, 422, 'destino-sem-pedido', 'text'],
      [itens[0]!, { media: 'Escreva o preço na foto' }, 422, 'pedido-texto-na-foto', 'media'],
      [itens[0]!, { text: 'Outra ideia', text_to: 'estrategista', media: 'Fundo de madeira clara' }, 422, 'ideia-e-midia', 'media'],
      [itens[0]!, { media: 'Fundo de madeira clara' }, 409, 'nivel-sem-ia', null],
      [itens[2]!, { text: 'Mais curto', text_to: 'social' }, 409, 'peca-sem-texto', null],
      [itens[3]!, { text: 'Mais curto', text_to: 'social' }, 409, 'peca-nao-pronta', null],
      [itens[0]!, { content_hash: 'a'.repeat(64), text: 'Mais curto', text_to: 'social' }, 409, 'plano-mudou', null],
    ];
    for (const [itemId, body, status, code, path] of recusas) {
      const r = await pedir(itemId, body);
      expect([r.status, r.body.code], JSON.stringify(body)).toEqual([status, code]);
      if (path) expect(r.body.errors?.[0]?.path, code).toBe(path);
    }
    // O corpo fora do contrato: o campo a mais, o pedido longo demais e o destino que não existe.
    for (const body of [{ prompt: 'x' }, { text: 'x'.repeat(301), text_to: 'social' }, { text: 'Mais curto', text_to: 'criativo' }, { media: 'x'.repeat(201) }]) {
      expect((await pedir(itens[0]!, body)).status, JSON.stringify(body).slice(0, 60)).toBe(400);
    }
    expect(await doPlano(id)).toMatchObject({ ai_media_requests: 0, swaps_used: 0 });
    expect((await item(itens[0]!)).change_request).toBeNull();

    // ---- A ideia ao Estrategista (o item com a peça pronta): a decisão sai, a fila das trocas recebe o pedido.
    await ownerQuery(`update liame.content_plan set swaps_used = 3 where id = $1`, [id]);
    const PEDIDO = 'Mostre o smash sendo montado na chapa, <com a equipe>';
    const chave = randomUUID();
    const pedido = await pedir(itens[1]!, { text: `  ${PEDIDO}  `, text_to: 'estrategista', key: chave });
    expect(pedido.status, JSON.stringify(pedido.body)).toBe(200);
    expect(doItem(pedido.body, itens[1]!)).toMatchObject({
      decision: null,
      alternatives_status: 'pedido',
      ai_requests_used: 1,
      change: { to: 'estrategista', request: PEDIDO, state: 'refazendo', previous_text: null, new_text: null },
    });
    expect(pedido.body.plan).toMatchObject({ swaps_used: 3, ai_media_requests_used: 1 });
    // A mesma chave não conta de novo; com outro pedido, 409; outro pedido no mesmo item espera a escolha.
    expect((await pedir(itens[1]!, { text: PEDIDO, text_to: 'estrategista', key: chave })).status).toBe(200);
    expect((await pedir(itens[1]!, { text: 'Outra coisa', text_to: 'estrategista', key: chave })).body.code).toBe('pedido-repetido');
    expect((await pedir(itens[1]!, { text: 'Mais curto', text_to: 'social' })).body.code).toBe('alteracao-esperando');
    expect(await doPlano(id)).toMatchObject({ ai_media_requests: 1, swaps_used: 3 });
    expect(JSON.stringify(await trilha(e, 'pedir_alteracao'))).not.toContain('smash');
    expect((await trilha(e, 'pedir_alteracao'))[0]!.after).toMatchObject({ item_id: itens[1], text_to: 'estrategista', text_length: PEDIDO.length, media_length: 0, requests_used: 1, plan_requests_used: 1 });
    // Enquanto a ideia nova espera: aceitar, trocar, outro texto e editar esperam a escolha; "Aceitar todos" deixa o item de fora.
    d = await detalhe(e, id);
    expect((await enviar(e.cookie, caminho(id, `items/${itens[1]}/accept`))).body.code).toBe('alteracao-esperando');
    expect((await enviar(e.cookie, caminho(id, `items/${itens[1]}/other-text`))).body.code).toBe('alteracao-esperando');
    expect((await enviar(e.cookie, caminho(id, `items/${itens[1]}/edit`), { content_hash: d.content_hash, time: '12:00' })).body.code).toBe('alteracao-esperando');
    const todos = await enviar(e.cookie, caminho(id, 'items/accept-all'));
    expect(todos.body.items).toEqual([itens[0], itens[2]].sort());
    expect((await escolher(itens[1]!, 'new')).body.code).toBe('versao-chegando');

    // A fila: UMA alternativa, o pedido como dado entre as marcas (sem os sinais que fechariam a marca).
    const ideiaNova = 'O smash montado na chapa pela equipe, de perto.';
    const mock = estrategista({ resumo: 'O smash na chapa.', itens: [alternativa(dia(2), ideiaNova), alternativa(dia(2), 'Outra que não vem.')] });
    expect(await trocas(e)).toEqual([{ itemId: itens[1], tenantId: e.tenantId, status: 'pronto' }]);
    const enviado = JSON.stringify(mock.doGenerateCalls[0]?.prompt ?? []);
    expect(enviado).toContain('devolva 1 alternativa');
    expect(enviado).toContain('<<<PEDIDO DA PESSOA>>>\\nMostre o smash sendo montado na chapa, com a equipe\\n<<<FIM DO PEDIDO>>>');
    d = await detalhe(e, id);
    expect(doItem(d, itens[1]!)).toMatchObject({ alternatives_status: 'pronto', change: { to: 'estrategista', state: 'nova' } });
    expect(doItem(d, itens[1]!).alternatives).toHaveLength(1);

    // "Ficar com esta" (a nova): a troca pela ideia que chegou, a peça refeita, o item sem decisão e sem o pedido.
    const nova = await escolher(itens[1]!, 'new');
    expect(nova.status, JSON.stringify(nova.body)).toBe(200);
    expect(nova.body).toMatchObject({ changed: true, piece: 'refeita', unscheduled: false });
    expect(doItem(nova.body.detail, itens[1]!)).toMatchObject({ status: 'trocado', idea: ideiaNova, decision: null, alternatives_status: null });
    expect(doItem(nova.body.detail, itens[1]!).change).toBeUndefined();
    expect(await item(itens[1]!)).toMatchObject({ piece_status: 'esperando', change_request: null, change_to: null });
    expect((await doPlano(id)).swaps_used).toBe(3);

    // A falha: o Estrategista devolve a mesma ideia (nenhuma passa); a troca NÃO volta, o pedido fica gasto, a anterior fica.
    d = await detalhe(e, id);
    expect((await pedir(itens[0]!, { text: 'Uma ideia com a batata no balde', text_to: 'estrategista' })).status).toBe(200);
    estrategista({ resumo: 'A mesma ideia de antes.', itens: [alternativa(dia(1), 'A ideia 0')] });
    expect(await trocas(e)).toEqual([{ itemId: itens[0], tenantId: e.tenantId, status: 'recusado', motivo: 'poucos_itens' }]);
    d = await detalhe(e, id);
    expect(doItem(d, itens[0]!)).toMatchObject({ alternatives_status: 'falhou', alternatives_error: MENSAGEM_DA_TROCA_RECUSADA, change: { to: 'estrategista', state: 'falhou' } });
    expect(await doPlano(id)).toMatchObject({ swaps_used: 3, ai_media_requests: 2 });
    expect((await escolher(itens[0]!, 'new')).body.code).toBe('sem-versao-nova');
    const anterior = await escolher(itens[0]!, 'previous');
    expect(anterior.status, JSON.stringify(anterior.body)).toBe(200);
    expect(anterior.body).toMatchObject({ changed: false, piece: null });
    expect(doItem(anterior.body.detail, itens[0]!)).toMatchObject({ idea: 'A ideia 0', alternatives_status: null });
    expect(doItem(anterior.body.detail, itens[0]!).change).toBeUndefined();
    expect((await escolher(itens[0]!, 'previous')).body.code).toBe('sem-versao-nova');
  }, 180_000);

  // ---------------------------------------------------------------- o texto ao Social media

  it('o texto ao Social media: a peça sai de Aprovações e se refaz com o texto de antes e o pedido; "Ficar com esta" (nova e anterior); o agendado perde a aprovação', async () => {
    const e = await empresa('Brasa Alteração Texto');
    const f = [await foto(e, 'Batata Rústica', 'A porção'), await foto(e, 'Smash Clássico', 'O smash')];
    const { id, itens } = await proposto(e, [
      { day: dia(1), format: 'foto', foto: f[0] },
      { day: dia(2), format: 'foto', foto: f[1] },
    ]);
    await abrir(e, AGORA);
    await rodar(e, AGORA);
    let d = await detalhe(e, id);
    const pedir = (itemId: string, body: Record<string, unknown>) => enviar(e.cookie, caminho(id, `items/${itemId}/change`), { content_hash: d.content_hash, key: randomUUID(), ...body });
    const escolher = (itemId: string, keep: string) => enviar(e.cookie, caminho(id, `items/${itemId}/change-choice`), { content_hash: d.content_hash, keep });

    // ---- O pedido: a peça de antes sai de Aprovações (retirada), e o item espera a peça nova.
    const postDeAntes = (await item(itens[0]!)).post_id!;
    const PEDIDO = 'Mais curto e com a chamada para o delivery';
    const r = await pedir(itens[0]!, { text: PEDIDO, text_to: 'social' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(doItem(r.body, itens[0]!).change).toEqual({ to: 'social', request: PEDIDO, state: 'refazendo', previous_text: IG, new_text: null });
    expect(await acaoDoPost(postDeAntes)).toMatchObject({ status: 'cancelada', status_reason: expect.stringContaining('alteracao_pedida') });
    expect(await item(itens[0]!)).toMatchObject({ piece_status: 'esperando', change_previous_text: IG, decision: null });
    expect((await enviar(e.cookie, caminho(id, `items/${itens[0]}/accept`))).body.code).toBe('alteracao-esperando');

    // A peça nova: o Social media recebe o texto de antes e o pedido entre as marcas; a versão nova chega ao lado.
    textos = { ig: NOVO_IG, fb: NOVO_FB };
    await rodar(e, depois(30));
    const enviado = JSON.stringify(social.doGenerateCalls.at(-1)?.prompt ?? []);
    expect(enviado).toContain('<<<TEXTO DE ANTES>>>');
    expect(enviado).toContain('<<<PEDIDO DA PESSOA>>>');
    expect(enviado).toContain(PEDIDO);
    expect(enviado).toContain('Passa aqui no Centro.');
    d = await detalhe(e, id);
    expect(doItem(d, itens[0]!).change).toEqual({ to: 'social', request: PEDIDO, state: 'nova', previous_text: IG, new_text: NOVO_IG });
    // A versão nova se decide pela escolha: aceitar espera, e "Aceitar todos" deixa o item de fora.
    expect((await enviar(e.cookie, caminho(id, `items/${itens[0]}/accept`))).body.code).toBe('alteracao-esperando');
    expect((await enviar(e.cookie, caminho(id, 'items/accept-all'))).body.items).toEqual([itens[1]]);

    // "Ficar com esta" (a anterior): a mesma edição do "Editar" com o texto de antes (a decisão `editado`, a peça refeita
    // com o texto, sem chamar o modelo).
    const chamadas = social.doGenerateCalls.length;
    d = await detalhe(e, id);
    const anterior = await escolher(itens[0]!, 'previous');
    expect(anterior.status, JSON.stringify(anterior.body)).toBe(200);
    expect(anterior.body).toMatchObject({ changed: true, piece: 'com_o_seu_texto' });
    expect(doItem(anterior.body.detail, itens[0]!)).toMatchObject({ decision: 'editado' });
    expect(doItem(anterior.body.detail, itens[0]!).change).toBeUndefined();
    await rodar(e, depois(60));
    expect(social.doGenerateCalls.length).toBe(chamadas);
    expect(await textoDoCanal((await item(itens[0]!)).post_id!, 'instagram')).toBe(IG);

    // ---- O outro item, aprovado e agendado; o pedido do texto tira a aprovação, sem publicar.
    textos = { ig: IG, fb: FB };
    expect((await enviar(e.cookie, caminho(id, `items/${itens[1]}/accept`))).status).toBe(200);
    const ok = await enviar(e.cookie, caminho(id, 'approve-and-schedule'), {
      items: [{ item_id: itens[1], plan_hash: (await acaoDoPost((await item(itens[1]!)).post_id!)).plan_hash }],
      code: await codigo(e),
    });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body).toMatchObject({ plan_status: 'aprovado', scheduled: [itens[1]] });
    const agendado = (await item(itens[1]!)).post_id!;
    expect((await acaoDoPost(agendado)).status).toBe('aprovada');
    d = await detalhe(e, id);
    // No calendário aprovado, a ideia não muda mais.
    expect((await pedir(itens[0]!, { text: 'Outra ideia', text_to: 'estrategista' })).body.code).toBe('ideia-so-no-proposto');
    const desagendado = await pedir(itens[1]!, { text: 'Fale do pão feito na casa', text_to: 'social' });
    expect(desagendado.status, JSON.stringify(desagendado.body)).toBe(200);
    expect((await acaoDoPost(agendado)).status).toBe('cancelada');
    expect((await trilha(e, 'pedir_alteracao')).at(-1)!.after).toMatchObject({ unscheduled: true, text_to: 'social' });
    expect(await textoDoCanal(agendado, 'instagram')).toBe(IG);
    expect((await ownerQuery<{ status: string }>(`select status from liame.social_post_channel where post_id = $1 and channel = 'instagram'`, [agendado]))[0]!.status).toBe('cancelado');

    // "Ficar com esta" (a nova): o texto que chegou fica, e o item volta aceito.
    textos = { ig: NOVO_IG, fb: NOVO_FB };
    await rodar(e, depois(90));
    d = await detalhe(e, id);
    expect(doItem(d, itens[1]!).change).toMatchObject({ state: 'nova', new_text: NOVO_IG });
    const nova = await escolher(itens[1]!, 'new');
    expect(nova.status, JSON.stringify(nova.body)).toBe(200);
    expect(nova.body).toMatchObject({ changed: false, piece: null });
    expect(doItem(nova.body.detail, itens[1]!)).toMatchObject({ decision: 'aceito' });
    expect(doItem(nova.body.detail, itens[1]!).change).toBeUndefined();
    expect(await textoDoCanal((await item(itens[1]!)).post_id!, 'instagram')).toBe(NOVO_IG);
  }, 180_000);

  // ---------------------------------------------------------------- a imagem ao Criativo e os limites

  it('a imagem ao Criativo, como o "Refazer esta mídia": a fila com o pedido, a mesma chave, os dois campos juntos contam 1 e os limites de 5 e 40', async () => {
    const e = await empresa('Brasa Alteração Imagem');
    const f = [await foto(e, 'Batata Rústica', 'A porção'), await foto(e, 'Smash Clássico', 'O smash')];
    const { id, itens } = await proposto(e, [
      { day: dia(1), format: 'foto', foto: f[0] },
      { day: dia(2), format: 'foto', foto: f[1] },
    ]);
    await abrir(e, AGORA);
    await rodar(e, AGORA);
    await ownerQuery(`update liame.content_plan_item set ai_level = 'ajustes' where plan_id = $1`, [id]);
    let d = await detalhe(e, id);
    const pedir = (itemId: string, body: Record<string, unknown>) => enviar(e.cookie, caminho(id, `items/${itemId}/change`), { content_hash: d.content_hash, key: randomUUID(), ...body });

    // Só a imagem: vai à fila da IA na foto com o pedido; o item não guarda pedido de texto.
    const chave = randomUUID();
    const r = await pedir(itens[0]!, { media: '  Fundo de madeira clara ', key: chave });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(await item(itens[0]!)).toMatchObject({ ai_media_status: 'na_fila', ai_media_request: 'Fundo de madeira clara', ai_media_requests: 1, change_request: null, decision: null });
    expect(doItem(r.body, itens[0]!)).toMatchObject({ ai_requests_used: 1 });
    expect(doItem(r.body, itens[0]!).change).toBeUndefined();
    expect((await pedir(itens[0]!, { media: 'Fundo de madeira clara', key: chave })).status).toBe(200);
    expect((await pedir(itens[0]!, { media: 'Fundo de mármore', key: chave })).body.code).toBe('pedido-repetido');
    expect((await pedir(itens[0]!, { media: 'Fundo de mármore' })).body.code).toBe('midia-em-andamento');
    expect((await item(itens[0]!)).ai_media_requests).toBe(1);

    // O texto e a imagem juntos contam 1 pedido.
    const juntos = await pedir(itens[1]!, { text: 'Mais curto', text_to: 'social', media: 'Luz de fim de tarde' });
    expect(juntos.status, JSON.stringify(juntos.body)).toBe(200);
    expect(await item(itens[1]!)).toMatchObject({ ai_media_status: 'na_fila', ai_media_request: 'Luz de fim de tarde', ai_media_requests: 1, change_to: 'social', piece_status: 'esperando' });
    expect((await doPlano(id)).ai_media_requests).toBe(2);
    expect((await trilha(e, 'pedir_alteracao')).at(-1)!.after).toMatchObject({ text_length: 10, media_length: 19, requests_used: 1, plan_requests_used: 2 });

    // Os limites, divididos com o "Refazer esta mídia": 5 por item e 40 por plano, sem gravar nada.
    await ownerQuery(`update liame.content_plan_item set ai_media_status = 'feita', ai_media_next_at = null, ai_media_requests = 5 where id = $1`, [itens[0]]);
    d = await detalhe(e, id);
    expect((await pedir(itens[0]!, { text: 'Outra ideia', text_to: 'estrategista' })).body.code).toBe('limite-de-pedidos');
    expect((await item(itens[0]!)).change_request).toBeNull();
    await ownerQuery(`update liame.content_plan_item set ai_media_requests = 0 where id = $1`, [itens[0]]);
    await ownerQuery(`update liame.content_plan set ai_media_requests = 40 where id = $1`, [id]);
    const cheio = await pedir(itens[0]!, { text: 'Outra ideia', text_to: 'estrategista' });
    expect([cheio.status, cheio.body.code]).toEqual([409, 'limite-de-pedidos']);
    expect(await item(itens[0]!)).toMatchObject({ change_request: null, ai_media_requests: 0, alternatives_status: null });
  }, 180_000);

  // ---------------------------------------------------------------- o pedido do dia (PC21, parte 2)

  /** O texto que o modelo de mentira recebeu: as mensagens, juntas. */
  const textoDe = (prompt: unknown): string =>
    (prompt as Array<{ content: string | Array<{ type: string; text?: string }> }>)
      .map((m) => (typeof m.content === 'string' ? m.content : m.content.map((c) => c.text ?? '').join('\n')))
      .join('\n');

  it('o pedido do dia no texto e na imagem: as recusas sem gravar, quem entra e quem fica de fora com o motivo, a mesma chave e "Ficar com as novas" só com o que chegou inteiro', async () => {
    const e = await empresa('Brasa Pedido do Dia');
    const f = [
      await foto(e, 'Batata Rústica', 'A porção'),
      await foto(e, 'Smash Clássico', 'O smash'),
      await foto(e, 'Milk-shake', 'O shake'),
      await foto(e, 'Anéis de cebola', 'Os anéis'),
      await foto(e, 'Brownie', 'O brownie'),
      await foto(e, 'Combo', 'O combo'),
      await foto(e, 'Salada', 'A salada'),
    ];
    const D = dia(2);
    // O dia: o post do feed (o texto e a imagem), outro já nos 5 pedidos, o Story (só a imagem), o Story que espera o
    // material, o Story com a versão nova da foto esperando, o Story nos originais (nada a refazer) e o tirado; e um post de
    // outro dia, que fica como está. O teto do dia e o mix do plano cabem os dois do feed e os quatro Stories (R2 e R3).
    const { id, itens } = await proposto(e, [
      { day: D, time: '12:00', format: 'foto', foto: f[0] },
      { day: D, time: '16:00', format: 'foto', foto: f[1] },
      { day: D, time: '18:00', format: 'story', foto: f[2] },
      { day: D, time: '19:00', format: 'story' },
      { day: D, time: '20:00', format: 'story', foto: f[3] },
      { day: D, time: '21:00', format: 'story', foto: f[4] },
      { day: D, time: '22:00', format: 'story', foto: f[5] },
      { day: dia(3), time: '12:00', format: 'foto', foto: f[6] },
    ]);
    const [p0, p1, p2, p3, p4, p5, p6, outroDia] = itens as [string, string, string, string, string, string, string, string];
    await ownerQuery(
      `update liame.content_plan set daily_cap = '{"feed": 2, "stories": 4, "feed_gap_min": 180}'::jsonb, mix = '{"reels": 0, "carrossel": 0, "foto": 3, "story": 6}'::jsonb where id = $1`,
      [id],
    );
    await abrir(e, AGORA);
    await rodar(e, AGORA);
    expect((await item(p0)).piece_status).toBe('pronta');
    const candidata = await foto(e, 'Anéis de cebola', 'Os anéis de perto');
    await ownerQuery(`update liame.content_plan_item set ai_level = 'ajustes' where plan_id = $1 and id <> $2`, [id, p5]);
    await ownerQuery(`update liame.content_plan_item set ai_media_requests = 5 where id = $1`, [p1]);
    await ownerQuery(`update liame.content_plan_item set ai_media_status = 'feita', ai_media_candidate_id = $2 where id = $1`, [p4, candidata]);
    await ownerQuery(`update liame.content_plan_item set status = 'tirado' where id = $1`, [p6]);
    let d = await detalhe(e, id);
    const PEDIDO = 'Com luz de fim de tarde e mais calor';
    const TUDO = { idea: false, text: true, media: true };
    const pedirODia = (body: Record<string, unknown>) =>
      enviar(e.cookie, caminho(id, 'day-change'), { content_hash: d.content_hash, key: randomUUID(), day: D, request: PEDIDO, parts: TUDO, ...body });
    const ficarComAsNovas = (dia: string) => enviar(e.cookie, caminho(id, 'day-change-choice'), { content_hash: d.content_hash, day: dia });
    const doBanco = async () => (await Promise.all(itens.map(item))).map((i) => [i.change_request, i.ai_media_status, i.ai_media_requests]);
    const antes = await doBanco();

    // ---- As recusas: cada uma no campo dela, antes de gastar e sem gravar nada.
    const recusas: Array<[Record<string, unknown>, number, string, string | null]> = [
      [{ request: '   ' }, 422, 'pedido-vazio', 'request'],
      [{ parts: { idea: false, text: false, media: false } }, 422, 'sem-partes', 'parts'],
      [{ parts: { idea: true, text: true, media: false } }, 422, 'ideia-sozinha', 'parts'],
      [{ request: 'Luz de fim de tarde '.repeat(11) }, 422, 'pedido-longo-para-a-imagem', 'request'],
      [{ request: 'Escreva o preço na foto' }, 422, 'pedido-texto-na-foto', 'request'],
      [{ content_hash: 'a'.repeat(64) }, 409, 'plano-mudou', null],
    ];
    for (const [body, status, code, path] of recusas) {
      const r = await pedirODia(body);
      expect([r.status, r.body.code], JSON.stringify(body).slice(0, 80)).toEqual([status, code]);
      if (path) expect(r.body.errors?.[0]?.path, code).toBe(path);
    }
    // O corpo fora do contrato: o campo a mais (também nas partes), o pedido longo demais, o dia que não é data e a parte que falta.
    for (const body of [{ prompt: 'x' }, { parts: { ...TUDO, video: true } }, { request: 'x'.repeat(301) }, { day: 'amanhã' }, { parts: { text: true } }]) {
      expect((await pedirODia(body)).status, JSON.stringify(body).slice(0, 60)).toBe(400);
    }
    // O dia que não cabe nos pedidos do plano (entram dois posts, resta um): 409, sem gravar.
    await ownerQuery(`update liame.content_plan set ai_media_requests = 39 where id = $1`, [id]);
    const cheio = await pedirODia({});
    expect([cheio.status, cheio.body.code]).toEqual([409, 'limite-de-pedidos']);
    await ownerQuery(`update liame.content_plan set ai_media_requests = 0 where id = $1`, [id]);
    expect(await doBanco()).toEqual(antes);
    expect(await trilha(e, 'pedir_alteracao_do_dia')).toEqual([]);

    // ---- O pedido: o post do feed vai ao Social media e ao Criativo; o Story, só ao Criativo (não tem legenda); os outros ficam
    // de fora com o motivo, na ordem da hora; o post do outro dia fica como está.
    const postDeAntes = (await item(p0)).post_id!;
    const chave = randomUUID();
    const r = await pedirODia({ request: `  ${PEDIDO}  `, key: chave });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const feitos = [
      { item_id: p0, to: ['social', 'criativo'] },
      { item_id: p2, to: ['criativo'] },
    ];
    expect(r.body).toMatchObject({
      changed: true,
      items: feitos,
      left_out: [
        { item_id: p1, reason: 'limite_do_item' },
        { item_id: p3, reason: 'espera_material' },
        { item_id: p4, reason: 'alteracao_aberta' },
        { item_id: p5, reason: 'nada_a_refazer' },
        { item_id: p6, reason: 'recusado' },
      ],
      unscheduled: 0,
    });
    expect(await item(p0)).toMatchObject({
      change_to: 'social',
      change_request: PEDIDO,
      change_previous_text: IG,
      piece_status: 'esperando',
      decision: null,
      ai_media_status: 'na_fila',
      ai_media_request: PEDIDO,
      ai_media_requests: 1,
    });
    expect(await item(p2)).toMatchObject({ change_to: null, change_request: null, ai_media_status: 'na_fila', ai_media_request: PEDIDO, ai_media_requests: 1 });
    expect(await item(outroDia)).toMatchObject({ change_request: null, ai_media_status: null, ai_media_requests: 0 });
    expect(await acaoDoPost(postDeAntes)).toMatchObject({ status: 'cancelada', status_reason: expect.stringContaining('alteracao_pedida') });
    expect(doItem(r.body.detail, p0).change).toMatchObject({ to: 'social', request: PEDIDO, state: 'refazendo' });
    expect((await doPlano(id)).ai_media_requests).toBe(2);
    expect((await trilha(e, 'pedir_alteracao_do_dia'))[0]!.after).toMatchObject({
      day: D,
      changed: true,
      idea: false,
      text: true,
      media: true,
      items: 2,
      left_out: 5,
      request_length: PEDIDO.length,
      plan_requests_used: 2,
      unscheduled: 0,
    });
    expect(JSON.stringify(await trilha(e, 'pedir_alteracao_do_dia'))).not.toContain('calor');

    // A mesma chave não conta de novo (devolve o que a primeira fez); com outro pedido ou outras partes, 409.
    const deNovo = await pedirODia({ request: PEDIDO, key: chave });
    expect(deNovo.status, JSON.stringify(deNovo.body)).toBe(200);
    expect(deNovo.body).toMatchObject({ changed: false, items: feitos, left_out: [], unscheduled: 0 });
    expect((await pedirODia({ request: 'Com fundo de madeira clara', key: chave })).body.code).toBe('pedido-repetido');
    expect((await pedirODia({ key: chave, parts: { idea: false, text: true, media: false } })).body.code).toBe('pedido-repetido');
    expect((await doPlano(id)).ai_media_requests).toBe(2);
    // Outro pedido no mesmo dia agora: ninguém para refazer (os dois esperam a versão nova), 409.
    d = await detalhe(e, id);
    const nada = await pedirODia({ parts: { idea: false, text: true, media: false } });
    expect([nada.status, nada.body.code]).toEqual([409, 'nada-a-refazer']);

    // ---- "Ficar com as novas": o dia sem versão nova, 409. No dia, só o que chegou inteiro fica: a foto nova do Story que já
    // esperava (pela edição do "Editar"); o post do feed e o outro Story esperam a imagem (e a peça do post, a foto: PC15).
    expect((await ficarComAsNovas(dia(3))).body.code).toBe('sem-versao-nova');
    const primeira = await ficarComAsNovas(D);
    expect(primeira.status, JSON.stringify(primeira.body)).toBe(200);
    expect(primeira.body).toMatchObject({ kept: 1, unscheduled: 0 });
    expect(await item(p4)).toMatchObject({ photo_id: candidata, decision: 'editado' });
    expect(await item(p0)).toMatchObject({ change_to: 'social', ai_media_status: 'na_fila', photo_id: f[0], piece_status: 'esperando' });

    // As imagens novas chegam (o Criativo de mentira) e, com a foto pronta, a peça do post do feed se refaz: o Social media
    // recebe o texto de antes e o pedido entre as marcas, e o texto novo chega ao lado do de antes.
    const novas = [await foto(e, 'Batata Rústica', 'A porção na luz da tarde'), await foto(e, 'Milk-shake', 'O shake na luz da tarde')];
    for (const [itemId, nova] of [[p0, novas[0]], [p2, novas[1]]] as const) {
      await ownerQuery(`update liame.content_plan_item set ai_media_status = 'feita', ai_media_next_at = null, ai_media_candidate_id = $2 where id = $1`, [itemId, nova]);
    }
    textos = { ig: NOVO_IG, fb: NOVO_FB };
    const antesDoTexto = social.doGenerateCalls.length;
    await rodar(e, depois(30));
    const enviados = social.doGenerateCalls.slice(antesDoTexto).map((ch) => JSON.stringify(ch.prompt));
    expect(enviados.filter((t) => t.includes('<<<PEDIDO DA PESSOA>>>') && t.includes(PEDIDO)), String(enviados.length)).toHaveLength(1);
    d = await detalhe(e, id);
    expect(doItem(d, p0).change).toMatchObject({ state: 'nova', new_text: NOVO_IG });

    // O post do feed fica com a foto nova e com o texto novo como o da pessoa (a peça montada com ele, sem chamar a IA de
    // novo); o Story, com a foto nova.
    const chamadas = social.doGenerateCalls.length;
    const segunda = await ficarComAsNovas(D);
    expect(segunda.status, JSON.stringify(segunda.body)).toBe(200);
    expect(segunda.body).toMatchObject({ kept: 2, unscheduled: 0 });
    expect(await item(p0)).toMatchObject({ photo_id: novas[0], person_text: NOVO_IG, decision: 'editado', change_request: null, change_to: null });
    expect(await item(p2)).toMatchObject({ photo_id: novas[1], decision: 'editado' });
    expect(doItem(segunda.body.detail, p0).change).toBeUndefined();
    await rodar(e, depois(60));
    expect(social.doGenerateCalls.length).toBe(chamadas);
    expect(await textoDoCanal((await item(p0)).post_id!, 'instagram')).toBe(NOVO_IG);
    expect((await trilha(e, 'ficar_com_as_novas_do_dia')).map((t) => t.after)).toMatchObject([
      { day: D, kept: 1, unscheduled: 0 },
      { day: D, kept: 2, unscheduled: 0 },
    ]);
    d = await detalhe(e, id);
    expect((await ficarComAsNovas(D)).body.code).toBe('sem-versao-nova');
  }, 180_000);

  it('o pedido do dia na ideia: uma troca por post, em sequência, cada uma vendo as ideias e as fotos novas do dia; "Ficar com as novas" troca todos sem gastar troca', async () => {
    const e = await empresa('Brasa Pedido do Dia Ideia');
    const f = [
      await foto(e, 'Batata Rústica', 'A porção'),
      await foto(e, 'Smash Clássico', 'O smash'),
      await foto(e, 'Anéis de cebola', 'Os anéis'),
      await foto(e, 'Milk-shake', 'O shake'),
      await foto(e, 'Brownie', 'O brownie'),
    ];
    const D = dia(2);
    // O teto do dia de sempre (1 do feed e 3 Stories): as alternativas que esperam não ocupam vaga, só prendem a foto.
    const { id, itens } = await proposto(e, [
      { day: D, time: '12:00', format: 'foto', foto: f[0], idea: 'A batata rústica no balde' },
      { day: D, time: '18:00', format: 'story', foto: f[1], idea: 'O smash saindo da chapa' },
      { day: D, time: '20:00', format: 'story', foto: f[2], idea: 'Os anéis de cebola crocantes' },
      { day: D, time: '21:00', format: 'story', idea: 'O balcão antes de abrir' },
      { day: D, time: '22:00', format: 'story', foto: f[4], idea: 'O brownie que saiu do plano' },
    ]);
    const [a, b, c, semFoto, tirado] = itens as [string, string, string, string, string];
    await ownerQuery(`update liame.content_plan_item set status = 'tirado' where id = $1`, [tirado]);
    let d = await detalhe(e, id);
    const PEDIDO = 'Mostre a cozinha trabalhando no almoço';
    const r = await enviar(e.cookie, caminho(id, 'day-change'), { content_hash: d.content_hash, key: randomUUID(), day: D, request: PEDIDO, parts: { idea: true, text: false, media: false } });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({
      changed: true,
      items: [a, b, c].map((item_id) => ({ item_id, to: ['estrategista'] })),
      left_out: [
        { item_id: semFoto, reason: 'espera_material' },
        { item_id: tirado, reason: 'recusado' },
      ],
    });
    expect((await Promise.all([a, b, c].map(item))).map((i) => [i.alternatives_status, i.change_to, i.change_request, i.decision])).toEqual(
      Array.from({ length: 3 }, () => ['pedido', 'estrategista', PEDIDO, null]),
    );
    expect(await doPlano(id)).toMatchObject({ ai_media_requests: 3, swaps_used: 0 });

    // O Estrategista de mentira responde pela hora do item; a foto do shake, pela referência que a mensagem dá a ela.
    let shake = '';
    const respostas: Record<string, () => unknown[]> = {
      '12:00': () => [alternativa(D, 'O shake gelado no fim da tarde', { hora: '12:00', foto: shake })],
      // A foto do shake está presa pela ideia nova do item das 12h, e a ideia dele também: as duas primeiras saem.
      '18:00': () => [
        alternativa(D, 'O shake visto de cima', { hora: '18:00', formato: 'story', foto: shake }),
        alternativa(D, 'O shake gelado no fim da tarde', { hora: '18:00', formato: 'story' }),
        alternativa(D, 'A equipe montando os pedidos', { hora: '18:00', formato: 'story' }),
      ],
      '20:00': () => [alternativa(D, 'A equipe montando os pedidos', { hora: '20:00', formato: 'story' }), alternativa(D, 'O forno aceso de manhã', { hora: '20:00', formato: 'story' })],
    };
    const mock = new MockLanguageModelV4({
      doGenerate: async ({ prompt }) => {
        const texto = textoDe(prompt);
        shake = /- (F\d+) · foto · Milk-shake/.exec(texto)?.[1] ?? 'F99';
        const hora = /Refaça o item de .+? às (\d\d:\d\d)/.exec(texto)?.[1] ?? '';
        const itensDaResposta = respostas[hora]?.() ?? [];
        return {
          content: [{ type: 'text' as const, text: JSON.stringify({ resumo: 'A cozinha trabalhando no dia.', itens: itensDaResposta }) }],
          finishReason: { unified: 'stop' as const, raw: undefined },
          usage: ia.uso(2000, 800),
          warnings: [],
        };
      },
    });
    modelos.porChave.set(`${rotaDoEstrategista.provider}/${rotaDoEstrategista.model}`, mock);
    // A ordem da fila é a do pedido (a mesma hora nos três desempata pelo id): o teste a fixa pela hora do pedido.
    for (const [n, itemId] of [a, b, c].entries()) {
      await ownerQuery(`update liame.content_plan_item set alternatives_requested_at = now() - make_interval(mins => $2::int) where id = $1`, [itemId, 3 - n]);
    }
    expect(await trocas(e)).toEqual([a, b, c].map((itemId) => ({ itemId, tenantId: e.tenantId, status: 'pronto' })));
    const [doA, doB, doC] = mock.doGenerateCalls.map((ch) => textoDe(ch.prompt));
    const linhaDoShake = (t = '') => t.split('\n').find((l) => l.includes('· foto · Milk-shake')) ?? '';
    // O primeiro vê as ideias de agora dos outros do dia (o tirado fica de fora), e a foto do shake livre.
    expect(doA).toContain('Os outros itens deste dia já têm estas ideias; não repita nenhuma: "O smash saindo da chapa"; "Os anéis de cebola crocantes"; "O balcão antes de abrir".');
    expect(doA).not.toContain('O brownie que saiu do plano');
    expect(linhaDoShake(doA)).toContain('nunca saiu');
    // O segundo vê a ideia nova do primeiro, e a foto dela presa no dia; o terceiro, as dos dois.
    expect(doB).toContain('não repita nenhuma: "A batata rústica no balde"; "O shake gelado no fim da tarde"; "Os anéis de cebola crocantes"; "O balcão antes de abrir".');
    expect(linhaDoShake(doB)).toContain('vai sair em');
    expect(doC).toContain('"O smash saindo da chapa"; "A equipe montando os pedidos"');
    d = await detalhe(e, id);
    expect([a, b, c].map((itemId) => doItem(d, itemId).alternatives?.map((x) => x.idea))).toEqual([['O shake gelado no fim da tarde'], ['A equipe montando os pedidos'], ['O forno aceso de manhã']]);
    expect(doItem(d, a).alternatives?.[0]?.photo_id).toBe(f[3]);
    expect([a, b, c].map((itemId) => doItem(d, itemId).change?.state)).toEqual(['nova', 'nova', 'nova']);

    // "Ficar com as novas": as três trocas pela ideia que chegou, sem gastar troca; o que ficou de fora fica como está.
    const novas = await enviar(e.cookie, caminho(id, 'day-change-choice'), { content_hash: d.content_hash, day: D });
    expect(novas.status, JSON.stringify(novas.body)).toBe(200);
    expect(novas.body).toMatchObject({ kept: 3, unscheduled: 0 });
    expect([a, b, c].map((itemId) => doItem(novas.body.detail, itemId))).toMatchObject([
      { status: 'trocado', idea: 'O shake gelado no fim da tarde', photo_id: f[3], alternatives_status: null },
      { status: 'trocado', idea: 'A equipe montando os pedidos', alternatives_status: null },
      { status: 'trocado', idea: 'O forno aceso de manhã', alternatives_status: null },
    ]);
    expect([a, b, c].map((itemId) => doItem(novas.body.detail, itemId).change)).toEqual([undefined, undefined, undefined]);
    expect(await doPlano(id)).toMatchObject({ swaps_used: 0, ai_media_requests: 3 });
    expect(await item(semFoto)).toMatchObject({ idea: 'O balcão antes de abrir', change_request: null, alternatives_status: null });
    expect((await trilha(e, 'pedir_alteracao_do_dia'))[0]!.after).toMatchObject({ idea: true, text: false, media: false, items: 3, left_out: 2 });
  }, 180_000);
});
