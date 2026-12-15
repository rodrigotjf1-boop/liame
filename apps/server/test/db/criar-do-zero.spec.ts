import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ContentPlanItem } from '@liame/contracts';
import { createDatabase, type Database, runMigrations, withContext } from '@liame/database';
import { MockLanguageModelV4 } from 'ai/test';
import { sql } from 'drizzle-orm';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PROPOSITO_DA_CHAVE } from '../../src/ai/chave-da-empresa.js';
import { AiGateway } from '../../src/ai/gateway.js';
import { GeradorDeMidia, TAREFA_CRIAR_IMAGEM, TAREFA_CRIAR_VIDEO, tarifaDoGerador } from '../../src/ai/midia-criada/gerador.js';
import { custoDoUso, ENDERECO_DO_GERADOR, type TarifaDoGerador } from '../../src/ai/midia-criada/provedores.js';
import { ModelosIa } from '../../src/ai/modelos.js';
import { loadConfig } from '../../src/config.js';
import { NAO_SEGURAM_A_MIDIA, SEGURAM_A_MIDIA } from '../../src/conteudo/criar-do-zero.js';
import { diaNoFuso, somarDias } from '../../src/conteudo/pecas.js';
import { FlagService } from '../../src/flags/flag.service.js';
import { ARMAZEM_DE_IMAGENS, type ArmazemNaMemoria, chaveDoQuadroDaCriada } from '../../src/imagens/armazem.js';
import { VaultService } from '../../src/vault/vault.service.js';
import { CriarDoZeroService } from '../../src/worker/criar-do-zero.service.js';
import { QuadrosDaCriada } from '../../src/worker/quadros-da-criada.js';
import type { TirarQuadros } from '../../src/worker/quadros-dos-cortes.js';
import { ownerQuery, resetIpRateLimits, startApi, type TestApi } from '../helpers/api.js';
import * as ia from '../helpers/ia.js';
import { ligarFlagDaEmpresa } from '../helpers/meta-de-mentira.js';
import { type EmpresaComCanais, empresaComCanais } from '../helpers/posts-semeados.js';
import { videoDeMentira } from '../helpers/video-de-mentira.js';
import { APP_URL, hasDb, OWNER_URL } from './env.js';

// Criar a imagem e o vídeo do zero pela chave de IA da empresa (A7, W15d; L1 a L6; P52; migration 0202), contra o Postgres,
// com o Criativo e o Compliance simulados e o Google de mentira no `fetch` do gerador (nenhum provedor é chamado, nada é
// gasto). O que se prova:
//   - as funções e o "Em avaliação": sem a `chave_ia`, a tela diz; com as rotas da 0202 em rascunho, as opções aparecem com
//     o modelo e a estimativa pelo preço relido, e criar é recusado (409 `em-avaliacao`) sem gravar nada;
//   - o pedido: as recusas antes de gastar (o item com produto, o tipo fora do formato, o vídeo pela OpenAI, o pedido com
//     comida, sem a chave), a fila, a mesma chave que não conta de novo, a chave com outras escolhas (409), uma por vez;
//   - a rotina da imagem: o Criativo, o gerador pela chave da EMPRESA (só no cabeçalho, `store: false`), o custo pelo uso
//     devolvido em `ai_usage` com a chave da linha, o Compliance, a mídia pronta fora de Fotos com a prévia, e "Usar esta
//     imagem"; "Criar outra" e "Deixar de lado";
//   - as falhas: o Compliance que barra, o bloqueio do gerador, o limite de taxa (volta à fila), a chave recusada (cai e
//     avisa), o teto da chave (nada vai ao Criativo nem ao gerador) e o Criativo que recusa (o gerador não é chamado);
//   - o vídeo: o gerador, os 6 quadros pelo serviço de montagem e o Compliance dos quadros, que saem do armazenamento.
// As rotas ativas de teste das duas tarefas usam a finalidade `analise`: a `imagem` e o `video` tirariam o Google e a OpenAI
// de "Em avaliação" para todas as empresas (`provedoresLiberados`), e o teste da W15 que roda junto confere que não.

const SP = 'America/Sao_Paulo';
const HOJE = diaNoFuso(new Date(), SP);
const dia = (n: number) => somarDias(HOJE, n + 3);
const REAL = 1_000_000;
const CHAVE_DO_GOOGLE = `AIza${randomUUID().replace(/-/g, '')}Wq7Z`;
type Funcao = Parameters<typeof ligarFlagDaEmpresa>[1];
const FUNCOES: readonly Funcao[] = ['plano_conteudo', 'ia', 'criacao_ia', 'fotos', 'chave_ia'];
const MIX = { reels: 1, carrossel: 1, foto: 4, story: 2 };
const NB3 = 'gemini-nano-banana-3';
const OMNI = 'gemini-omni-1.2-flash';
const GPT = 'gpt-image-2.6-sunburst';
/** A tarifa do Nano Banana 3 relida em 11/12/2026 (micro-dólares por milhão de tokens), a que a 0202 grava. */
const TARIFA_NB3: TarifaDoGerador = { entrada: 1_500_000n, texto: 7_500_000n, midia: 30_000_000n };

type PedidoAoProvedor = { url: string; cabecalhos: Record<string, string>; corpo: Record<string, unknown> };
type LinhaDoItem = {
  photo_id: string | null;
  ai_create_status: string | null;
  ai_create_reason: string | null;
  ai_create_explanation: string | null;
  ai_create_compliance: string[] | null;
  ai_create_media_id: string | null;
  ai_create_requests: number;
  ai_create_request: string | null;
  ai_create_cost_usd_micros: string;
  ai_create_frames: number;
  decision: string | null;
};
type Uso = { task: string; provider: string | null; model: string | null; outcome: string; error_code: string | null; credential: string; credential_id: string | null; cost_usd_micros: string; answered: boolean };

describe.skipIf(!hasDb)('criar a imagem e o vídeo do zero pela chave da empresa (A7, W15d)', () => {
  let api: TestApi;
  let database: Database;
  let armazem: ArmazemNaMemoria;
  let flags: FlagService;
  let cofre: VaultService;
  let modelos: ia.ModelosDeTeste;
  let gerador: GeradorDeMidia;
  let rotina: CriarDoZeroService;
  let quadros: QuadrosDaCriada;

  // O Google de mentira: anota cada pedido e responde o que o teste mandar.
  const pedidos: PedidoAoProvedor[] = [];
  let responder: (p: PedidoAoProvedor) => Promise<Response>;
  const buscar = (async (entrada: string | URL | Request, init?: RequestInit) => {
    const p: PedidoAoProvedor = { url: String(entrada), cabecalhos: Object.fromEntries(new Headers(init?.headers).entries()), corpo: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown> };
    pedidos.push(p);
    return responder(p);
  }) as unknown as typeof fetch;

  /** Cada imagem sai de uma cor (a mesma imagem duas vezes na marca é recusada pelo índice das repetidas). */
  let cor = 0;
  const jpeg = (largura = 1024, altura = 1024): Promise<Buffer> => {
    cor += 1;
    return sharp({ create: { width: largura, height: altura, channels: 3, background: { r: (cor * 37) % 256, g: (cor * 91) % 256, b: (cor * 53) % 256 } } })
      .jpeg({ quality: 80 })
      .toBuffer();
  };
  const USO_DA_IMAGEM = { total_input_tokens: 120, total_output_tokens: 1120, total_thought_tokens: 300 };
  const doGoogle = (tipo: 'image' | 'video', bytes: Buffer, usage: Record<string, unknown> = USO_DA_IMAGEM) =>
    new Response(
      JSON.stringify({ status: 'completed', steps: [{ type: 'model_output', content: [{ type: tipo, mime_type: tipo === 'image' ? 'image/jpeg' : 'video/mp4', data: bytes.toString('base64') }] }], usage }),
      { status: 200 },
    );
  const imagemDoGoogle = async () => doGoogle('image', await jpeg());

  /** O que o Criativo responde (o pedido ao gerador) e o que o Compliance responde (a conferência), nesta vez. */
  const CRIAR = { decisao: 'criar', pedido: 'Mesa de madeira clara com galhos de pinheiro e luzes desfocadas ao fundo, foto realista.', explicacao: 'Um fundo de Natal com luzes douradas.' };
  const LIMPA = { comida_ou_bebida: false, pessoa: false, texto: '', marca: '', explicacao: 'Madeira e luzes, sem comida, pessoa ou texto.' };
  let receita: unknown;
  let conferencia: unknown;
  const respostaDe = (corpo: () => unknown, entrada: number, saida: number) =>
    new MockLanguageModelV4({
      doGenerate: async () => ({
        content: [{ type: 'text' as const, text: JSON.stringify(corpo()) }],
        finishReason: { unified: 'stop' as const, raw: undefined },
        usage: ia.uso(entrada, saida),
        warnings: [],
      }),
    });
  const criativo = respostaDe(() => receita, 1200, 90);
  const compliance = respostaDe(() => conferencia, 2600, 60);

  /** Os quadros que o serviço de montagem tiraria (o ffmpeg fica fora do teste). */
  let quadrosTirados = 0;
  const tirar: TirarQuadros = async (_arquivo, o) => {
    quadrosTirados += 1;
    return Promise.all(Array.from({ length: o.quantos }, async (_, n) => ({ tempoMs: n * 1000, jpeg: new Uint8Array(await jpeg(432, 768)) })));
  };

  beforeAll(async () => {
    await runMigrations({ connectionString: OWNER_URL, dir: resolve(process.cwd(), '../../packages/database/migrations') });
    api = await startApi();
    await resetIpRateLimits();
    database = createDatabase({ connectionString: APP_URL, max: 6, applicationName: 'liame-test' });
    armazem = api.app.get(ARMAZEM_DE_IMAGENS) as ArmazemNaMemoria;
    flags = api.app.get(FlagService);
    cofre = api.app.get(VaultService);
    modelos = new ia.ModelosDeTeste(loadConfig());
    api.app.get(ModelosIa).modelo = (provider, model) => modelos.modelo(provider, model);
    await ia.rotaCompartilhada(modelos, 'criativo_criar', criativo);
    await ia.rotaCompartilhada(modelos, 'compliance_criada', compliance);
    gerador = api.app.get(GeradorDeMidia);
    gerador.buscar = buscar;
    rotina = new CriarDoZeroService(database, armazem, api.app.get(AiGateway), flags, gerador);
    quadros = new QuadrosDaCriada(database, armazem, tirar);
    await desativarAsRotas();
  }, 120_000);

  beforeEach(async () => {
    await resetIpRateLimits();
    pedidos.length = 0;
    responder = imagemDoGoogle;
    receita = CRIAR;
    conferencia = LIMPA;
    quadrosTirados = 0;
    criativo.doGenerateCalls.length = 0;
    compliance.doGenerateCalls.length = 0;
  });

  afterAll(async () => {
    await desativarAsRotas();
    await api?.close();
    await database?.close();
  });

  // ---------------------------------------------------------------- ajudantes

  /** As rotas ativas de teste das duas tarefas saem; ficam as da 0202, em rascunho ("Em avaliação"). */
  async function desativarAsRotas(): Promise<void> {
    await ownerQuery(`delete from liame.ai_model_route where task in ($1, $2) and created_by = 'testes'`, [TAREFA_CRIAR_IMAGEM, TAREFA_CRIAR_VIDEO]);
  }
  /** As rotas como ficarão depois dos evals: o Nano Banana 3 com a OpenAI ao lado e o Gemini Omni (finalidade `analise`, ver o topo). */
  async function ativarAsRotas(maxImagem = 300_000): Promise<void> {
    await desativarAsRotas();
    await ownerQuery(
      `insert into liame.ai_model_route (id, task, version, status, purpose, provider, model, effort, max_output_tokens, timeout_ms, max_cost_usd_micros, fallback, created_by, deployed_at)
       values (gen_random_uuid(), $1, 3, 'ativa', 'analise', 'google', $3, 'medium', 8000, 30000, $5, $6::jsonb, 'testes', now()),
              (gen_random_uuid(), $2, 3, 'ativa', 'analise', 'google', $4, null, 8000, 30000, 800000, '[]'::jsonb, 'testes', now())`,
      [TAREFA_CRIAR_IMAGEM, TAREFA_CRIAR_VIDEO, NB3, OMNI, maxImagem, JSON.stringify([{ provider: 'openai', model: GPT }])],
    );
  }

  async function empresa(nome: string, funcoes: readonly Funcao[] = FUNCOES): Promise<EmpresaComCanais> {
    const e = await empresaComCanais(api, nome);
    await ownerQuery(`update liame.organization set timezone = $2 where id = $1`, [e.tenantId, SP]);
    for (const f of funcoes) await ligarFlagDaEmpresa(api, f, e.tenantId, true);
    return e;
  }

  /** A chave do Google conferida, como o Dono a deixaria (o segredo no cofre, só os 4 últimos fora dele). */
  async function chaveDoGoogle(e: EmpresaComCanais, limite = 50 * REAL): Promise<string> {
    return withContext(database.db, { tenantId: e.tenantId, userId: null }, async (tx) => {
      const segredo = await cofre.putSecret(tx, { tenantId: e.tenantId, purpose: PROPOSITO_DA_CHAVE, plaintext: CHAVE_DO_GOOGLE });
      const id = randomUUID();
      await tx.execute(sql`
        insert into liame.ai_credential (id, tenant_id, provider, secret_id, key_last4, status, monthly_limit_usd_micros, liame_fallback, paid_tier_accepted_at, created_by, verified_at)
        values (${id}, ${e.tenantId}, 'google', ${segredo}, ${CHAVE_DO_GOOGLE.slice(-4)}, 'conferida', ${String(limite)}::bigint, false, now(), ${e.userId}, now())`);
      return id;
    });
  }

  type ItemDoTeste = { format: 'foto' | 'story' | 'reels' | 'carrossel'; pillar?: string; produto?: string };
  /** O calendário proposto, como o Estrategista grava: itens sem foto, com a foto a produzir (o caso da mídia criada). */
  async function proposto(e: EmpresaComCanais, itens: ItemDoTeste[]): Promise<{ id: string; itens: string[] }> {
    const id = randomUUID();
    await ownerQuery(
      `insert into liame.content_plan (id, tenant_id, brand_id, status, from_day, to_day, objective, channels, mix, created_by, summary)
       values ($1, $2, $3, 'proposto', $4::date, $5::date, 'engajamento', '["instagram", "pagina"]'::jsonb, $6::jsonb, $7, 'Plano do teste.')`,
      [id, e.tenantId, e.brandId, dia(0), dia(13), JSON.stringify(MIX), e.userId],
    );
    const ids: string[] = [];
    for (const [n, i] of itens.entries()) {
      const itemId = randomUUID();
      ids.push(itemId);
      await ownerQuery(
        `insert into liame.content_plan_item (id, tenant_id, plan_id, position, day, time_local, format, pillar, metric, photo_id, photo_to_produce, product_code, idea, why, status, checks)
         values ($1, $2, $3, $4, $5::date, '18:00'::time, $6, $7, 'alcance', null, $8::jsonb, $9, $10, 'A data pede alcance.', 'proposto', '[]'::jsonb)`,
        [itemId, e.tenantId, id, n, dia(n + 1), i.format, i.pillar ?? 'data', JSON.stringify({ what: 'Um fundo para a data', format: i.format, due: dia(n) }), i.produto ?? null, `A arte do Natal ${n}`],
      );
    }
    return { id, itens: ids };
  }

  const item = async (itemId: string) =>
    (
      await ownerQuery<LinhaDoItem>(
        `select photo_id, ai_create_status, ai_create_reason, ai_create_explanation, ai_create_compliance, ai_create_media_id, ai_create_requests, ai_create_request,
                ai_create_cost_usd_micros::text as ai_create_cost_usd_micros, ai_create_frames, decision
           from liame.content_plan_item where id = $1`,
        [itemId],
      )
    )[0]!;
  const midia = async (id: string) =>
    (
      await ownerQuery<{ kind: string; status: string; removed_at: Date | null; ai_created_provider: string; ai_created_model: string; ai_created_prompt: string; ai_created_cost_usd_micros: string; conferida: boolean }>(
        `select kind, status, removed_at, ai_created_provider, ai_created_model, ai_created_prompt, ai_created_cost_usd_micros::text as ai_created_cost_usd_micros,
                ai_created_confirmed_at is not null as conferida
           from liame.brand_photo where id = $1`,
        [id],
      )
    )[0]!;
  const usos = (e: EmpresaComCanais, task: string) =>
    ownerQuery<Uso>(
      `select task, provider, model, outcome, error_code, credential, credential_id, cost_usd_micros::text as cost_usd_micros, answered
         from liame.ai_usage where tenant_id = $1 and task = $2 order by occurred_at, id`,
      [e.tenantId, task],
    );
  const trilha = (e: EmpresaComCanais, acao: string) =>
    ownerQuery<{ after: Record<string, unknown> }>(`select "after" from liame.audit_event where tenant_id = $1 and action = $2 order by chain_seq`, [e.tenantId, acao]);
  const escopo = (e: EmpresaComCanais) => ({ tenantIds: [e.tenantId] });
  const rodar = (e: EmpresaComCanais) => rotina.executarLote(10, escopo(e));
  const caminho = (planId: string, itemId: string, resto = '') => `/v1/content/plans/${planId}/items/${itemId}/media-create${resto}`;
  const hash = async (e: EmpresaComCanais, planId: string) => {
    const r = await api.call('GET', `/v1/content/plans/${planId}`, { cookie: e.cookie });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return (r.body as { content_hash: string }).content_hash;
  };
  const opcoes = async (e: EmpresaComCanais, planId: string, itemId: string) => {
    const r = await api.call('GET', caminho(planId, itemId), { cookie: e.cookie });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body as Record<string, unknown> & { options: Array<{ provider: string; model: string; available: boolean; reason: string | null; estimates: Array<Record<string, unknown>> }> };
  };
  type Pedido = { kind?: 'imagem' | 'video'; provider?: 'google' | 'openai'; size?: '1K' | '2K' | null; seconds?: number | null; prompt?: string; key?: string };
  const pedir = async (e: EmpresaComCanais, planId: string, itemId: string, p: Pedido = {}) => {
    const video = (p.kind ?? 'imagem') === 'video';
    const corpo = {
      content_hash: await hash(e, planId),
      kind: p.kind ?? 'imagem',
      provider: p.provider ?? 'google',
      size: p.size === undefined ? (video ? null : '1K') : p.size,
      seconds: p.seconds === undefined ? (video ? 8 : null) : p.seconds,
      prompt: p.prompt ?? 'luzes douradas e galhos de pinheiro',
      key: p.key ?? randomUUID(),
    };
    return { corpo, r: await api.call('POST', caminho(planId, itemId), { cookie: e.cookie, body: corpo }) };
  };
  const escolher = async (e: EmpresaComCanais, planId: string, itemId: string, keep: 'new' | 'previous') =>
    api.call('POST', caminho(planId, itemId, '/choice'), { cookie: e.cookie, body: { content_hash: await hash(e, planId), keep } });
  /** As imagens que a chamada do modelo simulado recebeu. */
  const imagensDa = (m: MockLanguageModelV4, n = 0): number =>
    m.doGenerateCalls[n]!.prompt.flatMap((msg) => {
      const c = (msg as { content: unknown }).content;
      return Array.isArray(c) ? (c as Array<{ type?: string }>) : [];
    }).filter((parte) => parte.type === 'file' || parte.type === 'image').length;

  // ---------------------------------------------------------------- as funções e o "Em avaliação"

  it('as funções e o "Em avaliação": a tela diz o que falta; com as rotas da 0202 em rascunho, o modelo e a estimativa aparecem e criar é recusado', async () => {
    await desativarAsRotas();
    const e = await empresa('Brasa Criada Avaliacao', ['plano_conteudo', 'ia', 'criacao_ia', 'fotos']);
    const { id, itens } = await proposto(e, [{ format: 'foto' }, { format: 'reels' }, { format: 'foto', pillar: 'produto', produto: 'SMASH1' }, { format: 'carrossel' }]);
    // Sem a `chave_ia`, a tela diz qual função falta e não lista opção.
    expect(await opcoes(e, id, itens[0]!)).toMatchObject({ state: 'desligada', reason: 'chave_ia', options: [], requests_used: 0, requests_max: 3 });
    await ligarFlagDaEmpresa(api, 'chave_ia', e.tenantId, true);

    // A imagem: o Google e a OpenAI, com o modelo da rota em rascunho e a estimativa de cada tamanho pelo preço de 11/12/2026.
    const foto = await opcoes(e, id, itens[0]!);
    expect(foto).toMatchObject({ state: 'pronto', kind: 'imagem', preview: null });
    expect(foto.options.map((o) => [o.provider, o.model, o.available, o.reason])).toEqual([
      ['google', NB3, false, 'em_avaliacao'],
      ['openai', GPT, false, 'em_avaliacao'],
    ]);
    // 1K: 400 de entrada a US$ 1,50, 1.120 de imagem a US$ 30 e 2.000 de raciocínio reservado a US$ 7,50 = US$ 0,0492.
    expect(foto.options[0]!.estimates).toEqual([
      { size: '1K', seconds: null, usd_micros: 49_200, exact: false },
      { size: '2K', seconds: null, usd_micros: 66_000, exact: false },
    ]);
    // A OpenAI não dá o preço por imagem: o teto de uma criação da rota.
    expect(foto.options[1]!.estimates).toEqual([
      { size: '1K', seconds: null, usd_micros: 300_000, exact: false },
      { size: '2K', seconds: null, usd_micros: 300_000, exact: false },
    ]);
    // O vídeo: só o Google, nas três durações em 720p.
    const reels = await opcoes(e, id, itens[1]!);
    expect(reels.options.map((o) => [o.provider, o.model, o.reason])).toEqual([['google', OMNI, 'em_avaliacao']]);
    expect(reels.options[0]!.estimates.map((x) => x.seconds)).toEqual([4, 6, 8]);
    // O item com produto e o carrossel não criam.
    expect(await opcoes(e, id, itens[2]!)).toMatchObject({ state: 'item_fora', reason: 'com_produto', options: [] });
    expect(await opcoes(e, id, itens[3]!)).toMatchObject({ state: 'item_fora', reason: 'formato', kind: null, options: [] });

    const { r } = await pedir(e, id, itens[0]!);
    expect([r.status, r.body.code], JSON.stringify(r.body)).toEqual([409, 'em-avaliacao']);
    expect((await item(itens[0]!)).ai_create_status).toBeNull();
    expect(pedidos).toEqual([]);
    expect(criativo.doGenerateCalls).toHaveLength(0);

    // Sem a `criacao_ia`, a função que falta é ela.
    await ligarFlagDaEmpresa(api, 'criacao_ia', e.tenantId, false);
    expect(await opcoes(e, id, itens[0]!)).toMatchObject({ state: 'desligada', reason: 'criacao_ia' });
  }, 120_000);

  it('as tarifas dos geradores saem da `ai_model_price` (0202) e são as mesmas da rodada paga (evals/apoio/tarifas-da-criacao.json)', async () => {
    const e = await empresa('Brasa Criada Tarifas');
    const arquivo = JSON.parse(readFileSync(resolve(process.cwd(), '../../evals/apoio/tarifas-da-criacao.json'), 'utf8')) as {
      geradores: Record<string, { entrada?: number; texto?: number; midia?: number; por_imagem?: Record<string, number> }>;
    };
    const lidas = await withContext(database.db, { tenantId: e.tenantId, userId: null }, async (tx) => ({
      google: { [NB3]: await tarifaDoGerador(tx, 'google', NB3), [OMNI]: await tarifaDoGerador(tx, 'google', OMNI) },
      openai: { [GPT]: await tarifaDoGerador(tx, 'openai', GPT) },
      semMidia: await tarifaDoGerador(tx, 'google', 'modelo-sem-linha'),
      outroProvedor: await tarifaDoGerador(tx, 'openai', NB3),
    }));
    expect(lidas.google[NB3]).toEqual(TARIFA_NB3);
    expect(lidas.google[OMNI]).toEqual({ entrada: 1_500_000n, texto: 9_000_000n, midia: 12_000_000n });
    expect(lidas.openai[GPT]).toEqual({ entrada: 5_000_000n, texto: 30_000_000n, midia: 30_000_000n });
    // Sem a linha da mídia (ou de outro provedor), nada: a estimativa fica no teto da rota.
    expect(lidas.semMidia).toBeNull();
    expect(lidas.outroProvedor).toBeNull();
    // O arquivo da rodada paga tem a mesma tarifa de cada gerador que a 0202 gravou (o Pro de comparação só no eval, por imagem).
    for (const [model, t] of [...Object.entries(lidas.google), ...Object.entries(lidas.openai)]) {
      expect(arquivo.geradores[model], model).toEqual({ entrada: Number(t!.entrada), texto: Number(t!.texto), midia: Number(t!.midia) });
    }
    const soDoEval = Object.keys(arquivo.geradores).filter((m) => ![NB3, OMNI, GPT].includes(m));
    for (const m of soDoEval) expect(arquivo.geradores[m]!.por_imagem, m).toBeDefined();
  });

  // ---------------------------------------------------------------- o pedido

  it('o pedido: as recusas antes de gastar, a chave da empresa, a fila, a mesma chave que não conta de novo e uma criação por vez', async () => {
    await ativarAsRotas();
    const e = await empresa('Brasa Criada Pedido');
    const { id, itens } = await proposto(e, [{ format: 'foto' }, { format: 'reels' }, { format: 'story', pillar: 'oferta' }]);
    // Sem a chave do Google: a opção diz, e criar é recusado.
    expect((await opcoes(e, id, itens[0]!)).options.map((o) => [o.provider, o.available, o.reason])).toEqual([
      ['google', false, 'sem_chave'],
      ['openai', false, 'sem_chave'],
    ]);
    expect((await pedir(e, id, itens[0]!)).r.body.code).toBe('sem-chave');
    await chaveDoGoogle(e);
    expect((await opcoes(e, id, itens[0]!)).options.map((o) => [o.provider, o.available, o.reason])).toEqual([
      ['google', true, null],
      ['openai', false, 'sem_chave'],
    ]);

    // As recusas antes de gastar, cada uma com o código dela.
    const recusa = async (itemId: string, p: Pedido) => {
      const { r } = await pedir(e, id, itemId, p);
      return [r.status, r.body.code];
    };
    expect(await recusa(itens[0]!, { prompt: 'um hambúrguer no centro da mesa' })).toEqual([422, 'pedido-com-produto']);
    expect(await recusa(itens[0]!, { prompt: 'escreva FELIZ NATAL em dourado' })).toEqual([422, 'pedido-texto-na-arte']);
    expect(await recusa(itens[0]!, { kind: 'video' })).toEqual([422, 'tipo-fora-do-formato']);
    expect(await recusa(itens[1]!, { kind: 'video', provider: 'openai' })).toEqual([422, 'provedor-fora']);
    expect(await recusa(itens[2]!, {})).toEqual([422, 'item-sem-criacao']);
    expect(await recusa(itens[0]!, { provider: 'openai' })).toEqual([409, 'sem-chave']);
    // A imagem sem o tamanho não passa do contrato.
    expect((await pedir(e, id, itens[0]!, { size: null })).r.status).toBe(400);

    // O pedido entra na fila; a trilha leva as escolhas e o tamanho do pedido, nunca o texto.
    const primeiro = await pedir(e, id, itens[0]!, { size: '2K' });
    expect(primeiro.r.status, JSON.stringify(primeiro.r.body)).toBe(200);
    const doItem = (primeiro.r.body as { items: ContentPlanItem[] }).items.find((i) => i.id === itens[0])!;
    expect(doItem.ai_create).toMatchObject({ status: 'na_fila', kind: 'imagem', provider: 'google', size: '2K', seconds: null, requests_used: 1, media_id: null });
    expect(await item(itens[0]!)).toMatchObject({ ai_create_status: 'na_fila', ai_create_requests: 1, ai_create_request: 'luzes douradas e galhos de pinheiro' });
    const [auditado] = await trilha(e, 'plano_conteudo.criar_midia');
    expect(auditado!.after).toMatchObject({ item_id: itens[0], changed: true, kind: 'imagem', provider: 'google', size: '2K', requests_used: 1, prompt_length: 35 });
    expect(JSON.stringify(auditado!.after)).not.toContain('pinheiro');

    // A mesma chave de novo não conta de novo; com outras escolhas, 409.
    const deNovo = await api.call('POST', caminho(id, itens[0]!), { cookie: e.cookie, body: { ...primeiro.corpo, content_hash: await hash(e, id) } });
    expect(deNovo.status).toBe(200);
    expect((await item(itens[0]!)).ai_create_requests).toBe(1);
    const outro = await api.call('POST', caminho(id, itens[0]!), { cookie: e.cookie, body: { ...primeiro.corpo, content_hash: await hash(e, id), prompt: 'outra coisa' } });
    expect([outro.status, outro.body.code]).toEqual([409, 'pedido-repetido']);
    // Uma criação por vez no item.
    expect(await recusa(itens[0]!, {})).toEqual([409, 'criacao-em-andamento']);
    // Nada disso chamou o Criativo nem o gerador.
    expect(pedidos).toEqual([]);
    expect(criativo.doGenerateCalls).toHaveLength(0);
  }, 120_000);

  // ---------------------------------------------------------------- a rotina da imagem

  it('a rotina da imagem: o Criativo, o gerador pela chave da empresa, o custo, o Compliance, a mídia fora de Fotos com a prévia e "Usar esta imagem"', async () => {
    await ativarAsRotas();
    const e = await empresa('Brasa Criada Imagem');
    const credencial = await chaveDoGoogle(e);
    const { id, itens } = await proposto(e, [{ format: 'foto' }]);
    expect((await pedir(e, id, itens[0]!)).r.status).toBe(200);

    const feitos = await rodar(e);
    expect(feitos.map((f) => f.feito), JSON.stringify(feitos)).toEqual([{ status: 'feita' }]);
    expect(criativo.doGenerateCalls).toHaveLength(1);
    expect(compliance.doGenerateCalls).toHaveLength(1);
    expect(imagensDa(compliance)).toBe(1);

    // O gerador: o endereço oficial, a chave só no cabeçalho, `store: false`, o pedido do Criativo com as regras fixas.
    expect(pedidos).toHaveLength(1);
    const [p] = pedidos;
    expect(p!.url).toBe(ENDERECO_DO_GERADOR.google);
    expect(p!.cabecalhos['x-goog-api-key']).toBe(CHAVE_DO_GOOGLE);
    expect(p!.corpo).toMatchObject({ model: NB3, store: false, response_format: { type: 'image', aspect_ratio: '1:1', image_size: '1K' }, generation_config: { thinking_level: 'medium' } });
    const texto = (p!.corpo.input as Array<{ text: string }>)[0]!.text;
    expect(texto.startsWith(CRIAR.pedido)).toBe(true);
    expect(texto).toMatch(/Regras fixas: nenhuma pessoa/);
    expect(JSON.stringify(p!.corpo)).not.toContain(CHAVE_DO_GOOGLE);

    // O item: feita, com a mídia e a explicação; o custo do Criativo, do gerador e do Compliance soma no item e no plano.
    const l = await item(itens[0]!);
    expect(l).toMatchObject({ ai_create_status: 'feita', ai_create_reason: null, ai_create_compliance: [], ai_create_explanation: CRIAR.explicacao, photo_id: null });
    const doGerador = custoDoUso(TARIFA_NB3, { entrada: 120, midia: 1120, texto: 0, raciocinio: 300, doProvedor: true })!;
    expect(doGerador).toBe(36_030n);
    expect(BigInt(l.ai_create_cost_usd_micros)).toBeGreaterThan(doGerador);
    const [plano] = await ownerQuery<{ c: string }>(`select ai_cost_usd_micros::text as c from liame.content_plan where id = $1`, [id]);
    expect(plano!.c).toBe(l.ai_create_cost_usd_micros);

    // O uso do gerador: pela chave da linha, com o custo pela tarifa; o pedido em `ai_exchange` sem a mídia e sem a chave.
    const [uso] = await usos(e, TAREFA_CRIAR_IMAGEM);
    expect(uso).toEqual({ task: TAREFA_CRIAR_IMAGEM, provider: 'google', model: NB3, outcome: 'ok', error_code: null, credential: 'empresa', credential_id: credencial, cost_usd_micros: '36030', answered: true });
    const troca = await ownerQuery<{ request: Record<string, unknown>; response: Record<string, unknown> }>(
      `select x.request, x.response from liame.ai_exchange x join liame.ai_usage u on u.id = x.usage_id where u.tenant_id = $1 and u.task = $2`,
      [e.tenantId, TAREFA_CRIAR_IMAGEM],
    );
    expect(troca[0]!.request).toMatchObject({ tipo: 'imagem', formato: 'foto', tamanho: '1K' });
    expect(troca[0]!.response).toMatchObject({ mime: 'image/jpeg' });
    expect(JSON.stringify(troca)).not.toContain(CHAVE_DO_GOOGLE);
    expect(JSON.stringify(troca).length).toBeLessThan(3000);

    // A mídia: pronta, conferida, com o provedor, o modelo e o pedido que foi ao gerador; fora de Fotos.
    const midiaId = l.ai_create_media_id!;
    expect(await midia(midiaId)).toMatchObject({ kind: 'foto_produto', status: 'pronta', removed_at: null, ai_created_provider: 'google', ai_created_model: NB3, ai_created_cost_usd_micros: '36030', conferida: true });
    expect((await midia(midiaId)).ai_created_prompt).toBe(texto);
    const fotos = await api.call('GET', `/v1/brand-photos?brand_id=${e.brandId}`, { cookie: e.cookie });
    expect(fotos.status).toBe(200);
    expect(JSON.stringify(fotos.body)).not.toContain(midiaId);
    // A prévia para a escolha, e a trilha do Criativo.
    expect((await opcoes(e, id, itens[0]!)).preview).toMatchObject({ media_id: midiaId, kind: 'imagem' });
    expect((await trilha(e, 'conteudo.midia_criada_feita'))[0]!.after).toMatchObject({ midia: midiaId, tipo: 'imagem', provider: 'google', plan_id: id });

    // "Usar esta imagem": a mídia entra no item pela edição do item.
    const usar = await escolher(e, id, itens[0]!, 'new');
    expect(usar.status, JSON.stringify(usar.body)).toBe(200);
    expect(await item(itens[0]!)).toMatchObject({ photo_id: midiaId, ai_create_status: 'usada', ai_create_media_id: midiaId });
    // Sem a mídia criada esperando, 409.
    expect((await escolher(e, id, itens[0]!, 'new')).body.code).toBe('sem-midia-criada');
  }, 120_000);

  it('"Criar outra" tira a mídia que a pessoa não usou, e "Deixar de lado" deixa o item como estava', async () => {
    await ativarAsRotas();
    const e = await empresa('Brasa Criada Outra');
    await chaveDoGoogle(e);
    const { id, itens } = await proposto(e, [{ format: 'story' }]);
    await pedir(e, id, itens[0]!);
    await rodar(e);
    const primeira = (await item(itens[0]!)).ai_create_media_id!;
    expect(pedidos[0]!.corpo).toMatchObject({ response_format: { aspect_ratio: '9:16' } });

    expect((await pedir(e, id, itens[0]!, { prompt: '' })).r.status).toBe(200);
    expect((await midia(primeira)).removed_at).not.toBeNull();
    expect(await item(itens[0]!)).toMatchObject({ ai_create_status: 'na_fila', ai_create_requests: 2, ai_create_request: null, ai_create_media_id: null });
    expect((await rodar(e)).map((f) => f.feito.status)).toEqual(['feita']);
    const segunda = (await item(itens[0]!)).ai_create_media_id!;
    expect(segunda).not.toBe(primeira);

    const deixar = await escolher(e, id, itens[0]!, 'previous');
    expect(deixar.status, JSON.stringify(deixar.body)).toBe(200);
    expect(deixar.body).toMatchObject({ changed: false, piece: null });
    expect(await item(itens[0]!)).toMatchObject({ ai_create_status: 'deixada', ai_create_media_id: null, photo_id: null });
    expect((await midia(segunda)).removed_at).not.toBeNull();
  }, 120_000);

  it('"Criar outra" depois de outra mídia posta no item não tira a mídia que já foi usada: ela fica, fora de Fotos, com o post de antes (ERR-324)', async () => {
    await ativarAsRotas();
    const e = await empresa('Brasa Usada Trocada');
    await chaveDoGoogle(e);
    const { id, itens } = await proposto(e, [{ format: 'story' }]);
    await pedir(e, id, itens[0]!);
    await rodar(e);
    const usada = (await item(itens[0]!)).ai_create_media_id!;
    expect((await escolher(e, id, itens[0]!, 'new')).status).toBe(200);
    expect(await item(itens[0]!)).toMatchObject({ photo_id: usada, ai_create_status: 'usada', ai_create_media_id: usada });
    // O "Editar" troca só a mídia do item (`decisao-do-item.service.ts`, `editar`): a criada continua como a última criação
    // do item, e o post de antes, guardado, ainda aponta para ela.
    const outra = randomUUID();
    await ownerQuery(
      `insert into liame.brand_photo (id, tenant_id, brand_id, status, object_key, sha256, bytes, width, height)
       values ($1, $2, $3, 'pronta', $4, $5, 1000, 1080, 1920)`,
      [outra, e.tenantId, e.brandId, `t/${e.tenantId}/b/${e.brandId}/foto_produto/${outra}.jpg`, 'a'.repeat(64)],
    );
    await ownerQuery(`update liame.content_plan_item set photo_id = $2 where id = $1`, [itens[0]!, outra]);

    expect((await pedir(e, id, itens[0]!, { prompt: '' })).r.status).toBe(200);
    expect((await midia(usada)).removed_at).toBeNull();
    expect(await item(itens[0]!)).toMatchObject({ photo_id: outra, ai_create_status: 'na_fila', ai_create_media_id: null, ai_create_requests: 2 });
  }, 120_000);

  it('"Criar outra" não tira a mídia que espera a escolha quando um post, um cartão ou uma capa aponta para ela; sem ninguém, ela sai (ERR-329)', async () => {
    await ativarAsRotas();
    const e = await empresa('Brasa Midia Presa');
    await chaveDoGoogle(e);
    const { id, itens } = await proposto(e, [{ format: 'foto' }, { format: 'reels' }]);
    const real = randomUUID();
    await ownerQuery(
      `insert into liame.brand_photo (id, tenant_id, brand_id, status, object_key, sha256, bytes, width, height)
       values ($1, $2, $3, 'pronta', $4, $5, 1000, 1080, 1350)`,
      [real, e.tenantId, e.brandId, `t/${e.tenantId}/b/${e.brandId}/foto_produto/${real}.jpg`, 'b'.repeat(64)],
    );
    const post = async (media: 'foto' | 'carrossel', foto: string) => {
      const p = randomUUID();
      await ownerQuery(
        `insert into liame.social_post (id, tenant_id, brand_id, kind, format, media, photo_id, photo_sha256, carousel_aspect, publish_at)
         values ($1, $2, $3, 'post', 'post', $4, $5, $6, $7, now() + interval '3 days')`,
        [p, e.tenantId, e.brandId, media, foto, 'c'.repeat(64), media === 'carrossel' ? '4:5' : null],
      );
      return p;
    };
    // Os apontadores que a API aceitava antes (a capa e as campanhas) ou que um post guardado mantém: o caminho não importa,
    // a mídia que alguém segura não sai pelo "Criar outra".
    const apontadores: Array<[string, (midiaId: string) => Promise<unknown>]> = [
      ['o post', (m) => post('foto', m)],
      [
        'o cartão do carrossel',
        async (m) =>
          ownerQuery(`insert into liame.social_post_item (id, tenant_id, post_id, position, photo_id, photo_sha256) values ($1, $2, $3, 1, $4, $5)`, [
            randomUUID(),
            e.tenantId,
            await post('carrossel', real),
            m,
            'c'.repeat(64),
          ]),
      ],
      ['a capa do Reels', (m) => ownerQuery(`update liame.content_plan_item set cover_photo_id = $2 where id = $1`, [itens[1]!, m])],
    ];
    expect((await pedir(e, id, itens[0]!)).r.status).toBe(200);
    for (const [onde, apontar] of apontadores) {
      await rodar(e);
      const l = await item(itens[0]!);
      expect(l.ai_create_status, onde).toBe('feita');
      const presa = l.ai_create_media_id!;
      await apontar(presa);
      await ownerQuery(`update liame.content_plan_item set ai_create_requests = 0 where id = $1`, [itens[0]!]);
      expect((await pedir(e, id, itens[0]!, { prompt: '' })).r.status, onde).toBe(200);
      expect((await midia(presa)).removed_at, onde).toBeNull();
    }
    // Sem ninguém apontando, a que esperava a escolha sai, como antes.
    await rodar(e);
    const solta = (await item(itens[0]!)).ai_create_media_id!;
    await ownerQuery(`update liame.content_plan_item set ai_create_requests = 0 where id = $1`, [itens[0]!]);
    expect((await pedir(e, id, itens[0]!, { prompt: '' })).r.status).toBe(200);
    expect((await midia(solta)).removed_at).not.toBeNull();
  }, 180_000);

  it('a lista de quem segura a mídia criada cobre toda chave estrangeira para a brand_photo (ERR-329)', async () => {
    const fks = await ownerQuery<{ tabela: string; coluna: string }>(
      `select c.conrelid::regclass::text as tabela, a.attname as coluna
         from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
        where c.contype = 'f' and c.confrelid = 'liame.brand_photo'::regclass and a.attname <> 'tenant_id'`,
    );
    const noBanco = fks.map((f) => `${f.tabela.replace(/^liame\./, '')}.${f.coluna}`).sort();
    const naLista = [...SEGURAM_A_MIDIA, ...NAO_SEGURAM_A_MIDIA].map(([tabela, coluna]) => `${tabela}.${coluna}`).sort();
    // A coluna nova que aponta para a mídia entra numa das duas listas (e nunca nas duas).
    expect(naLista).toEqual(noBanco);
    expect(new Set(naLista).size).toBe(naLista.length);
  });

  it('a criação que o plano pôs (PC20; D-PC-90): a mídia pronta entra sozinha no item; o item que saiu da R9 no meio fica esperando a pessoa', async () => {
    await ativarAsRotas();
    const e = await empresa('Brasa Criada Pelo Plano');
    await chaveDoGoogle(e);
    const { id, itens } = await proposto(e, [{ format: 'foto' }, { format: 'story', pillar: 'comunidade' }]);
    // A fila como o worker do plano grava (`naFilaDaCriacao`): pelo plano, com a fonte e as opções do plano.
    await ownerQuery(
      `update liame.content_plan_item
          set ai_create_by = 'plano', ai_create_status = 'na_fila', ai_create_kind = 'imagem', ai_create_provider = 'google', ai_create_source = 'chave',
              ai_create_options = '{"size": "1K", "seconds": null}'::jsonb, ai_create_request = 'Mesa de madeira com luzes douradas',
              ai_create_request_key = gen_random_uuid(), ai_create_requests = 1, ai_create_next_at = now()
        where plan_id = $1`,
      [id],
    );
    // O segundo item foi editado no meio para um pilar em que a IA não cria (V130): a mídia não entra sozinha.
    await ownerQuery(`update liame.content_plan_item set pillar = 'bastidor' where id = $1`, [itens[1]!]);

    expect((await rodar(e)).map((f) => f.feito.status)).toEqual(['feita', 'feita']);
    const usado = await item(itens[0]!);
    expect(usado).toMatchObject({ ai_create_status: 'usada', photo_id: usado.ai_create_media_id });
    expect(usado.photo_id).not.toBeNull();
    const [semPedido] = await ownerQuery<{ produzir: unknown }>(`select photo_to_produce as produzir from liame.content_plan_item where id = $1`, [itens[0]!]);
    expect(semPedido!.produzir).toBeNull();
    expect((await trilha(e, 'conteudo.midia_criada_usada')).map((t) => t.after)).toEqual([expect.objectContaining({ midia: usado.photo_id, pelo: 'plano' })]);
    expect(await item(itens[1]!)).toMatchObject({ ai_create_status: 'feita', photo_id: null });
    expect((await item(itens[1]!)).ai_create_media_id).not.toBeNull();
  }, 120_000);

  it('o carrossel que o plano pôs (ERR-318; D-PC-87): o fundo dos cartões é criado quadrado e entra sozinho no item; na gaveta, o carrossel segue sem criar', async () => {
    await ativarAsRotas();
    const e = await empresa('Brasa Carrossel Pelo Plano');
    await chaveDoGoogle(e);
    const { id, itens } = await proposto(e, [{ format: 'carrossel' }]);
    // A fila como o worker do plano grava (`naFilaDaCriacao`): o carrossel é uma imagem, o fundo dos cartões.
    await ownerQuery(
      `update liame.content_plan_item
          set ai_create_by = 'plano', ai_create_status = 'na_fila', ai_create_kind = 'imagem', ai_create_provider = 'google', ai_create_source = 'chave',
              ai_create_options = '{"size": "1K", "seconds": null}'::jsonb, ai_create_request = 'Mesa de madeira com luzes douradas',
              ai_create_request_key = gen_random_uuid(), ai_create_requests = 1, ai_create_next_at = now()
        where plan_id = $1`,
      [id],
    );
    // Antes da correção, o worker recusava pelo formato: `falhou`, com o motivo `formato`, sem chamar o Criativo.
    expect((await rodar(e)).map((f) => f.feito)).toEqual([{ status: 'feita' }]);
    const usado = await item(itens[0]!);
    expect(usado).toMatchObject({ ai_create_status: 'usada', ai_create_reason: null, photo_id: usado.ai_create_media_id });
    expect(usado.photo_id).not.toBeNull();
    // O Criativo soube que é o fundo dos cartões; o gerador recebeu a proporção do feed (quadrada).
    expect(criativo.doGenerateCalls).toHaveLength(1);
    expect(JSON.stringify(criativo.doGenerateCalls[0]!.prompt)).toContain('o fundo dos cartões de um carrossel do feed do Instagram');
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0]!.corpo).toMatchObject({ response_format: { type: 'image', aspect_ratio: '1:1', image_size: '1K' } });
    expect((await trilha(e, 'conteudo.midia_criada_usada')).map((t) => t.after)).toEqual([expect.objectContaining({ midia: usado.photo_id, pelo: 'plano' })]);
    // Na gaveta, a pessoa não cria no carrossel (a regra de sempre): a leitura diz que o formato fica de fora.
    expect(await opcoes(e, id, itens[0]!)).toMatchObject({ state: 'item_fora', reason: 'formato', kind: null });
  }, 120_000);

  // ---------------------------------------------------------------- as falhas

  it('o Compliance barra: a mídia sai antes de chegar à pessoa, e os problemas ficam no item', async () => {
    await ativarAsRotas();
    const e = await empresa('Brasa Criada Barrada');
    await chaveDoGoogle(e);
    const { id, itens } = await proposto(e, [{ format: 'foto' }]);
    await pedir(e, id, itens[0]!);
    conferencia = { ...LIMPA, pessoa: true, texto: 'PROMO' };
    expect((await rodar(e)).map((f) => f.feito)).toEqual([{ status: 'barrada', motivo: 'pessoa,texto_na_arte' }]);
    expect(await item(itens[0]!)).toMatchObject({ ai_create_status: 'barrada', ai_create_reason: 'compliance', ai_create_compliance: ['pessoa', 'texto_na_arte'], ai_create_media_id: null });
    const [guardada] = await ownerQuery<{ id: string; status: string; removed_at: Date | null }>(`select id, status, removed_at from liame.brand_photo where brand_id = $1 and ai_created_at is not null`, [e.brandId]);
    expect(guardada).toMatchObject({ status: 'enviando' });
    expect(guardada!.removed_at).not.toBeNull();
    expect((await trilha(e, 'conteudo.midia_criada_barrada'))[0]!.after).toMatchObject({ problemas: ['pessoa', 'texto_na_arte'] });
    // O que o gerador cobrou fica registrado mesmo com a mídia barrada.
    expect((await usos(e, TAREFA_CRIAR_IMAGEM)).map((u) => [u.outcome, u.cost_usd_micros])).toEqual([['ok', '36030']]);
  }, 120_000);

  it('o gerador falha: o bloqueio para de vez, o limite de taxa volta à fila, e a chave recusada cai e avisa o Dono', async () => {
    await ativarAsRotas();
    const e = await empresa('Brasa Criada Falhas');
    const credencial = await chaveDoGoogle(e);
    const { id, itens } = await proposto(e, [{ format: 'foto' }, { format: 'foto' }, { format: 'foto' }]);

    // O bloqueio de conteúdo do Google: definitivo, com o raciocínio cobrado; a chave segue conferida.
    await pedir(e, id, itens[0]!);
    responder = async () =>
      new Response(JSON.stringify({ status: 'completed', steps: [{ type: 'model_output', finish_reason: 'IMAGE_SAFETY', content: [] }], usage: { total_input_tokens: 120, total_thought_tokens: 300 } }), { status: 200 });
    expect((await rodar(e)).map((f) => f.feito)).toEqual([{ status: 'falhou', motivo: 'bloqueada' }]);
    expect(await item(itens[0]!)).toMatchObject({ ai_create_status: 'falhou', ai_create_reason: 'bloqueada', ai_create_explanation: CRIAR.explicacao, ai_create_media_id: null });
    expect((await usos(e, TAREFA_CRIAR_IMAGEM)).map((u) => [u.outcome, u.error_code, u.cost_usd_micros, u.answered])).toEqual([['erro', 'bloqueada:image_safety', '2430', false]]);

    // O limite de taxa: o item volta à fila, mais tarde, com o motivo.
    await pedir(e, id, itens[1]!);
    responder = async () => new Response(JSON.stringify({ error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'quota' } }), { status: 429 });
    expect((await rodar(e)).map((f) => f.feito)).toEqual([{ status: 'de_novo', motivo: 'gerador_taxa' }]);
    expect(await item(itens[1]!)).toMatchObject({ ai_create_status: 'na_fila', ai_create_reason: 'gerador_taxa' });
    const [espera] = await ownerQuery<{ depois: boolean }>(`select ai_create_next_at > now() + interval '9 minutes' as depois from liame.content_plan_item where id = $1`, [itens[1]]);
    expect(espera!.depois).toBe(true);

    // A chave recusada pelo Google (401): o item falha, a chave cai e o Dono recebe o aviso.
    await ownerQuery(`update liame.content_plan_item set ai_create_status = 'deixada', ai_create_next_at = null where id = $1`, [itens[1]]);
    await pedir(e, id, itens[2]!);
    responder = async () => new Response(JSON.stringify({ error: { code: 401, status: 'UNAUTHENTICATED', message: 'API key not valid' } }), { status: 401 });
    expect((await rodar(e)).map((f) => f.feito)).toEqual([{ status: 'falhou', motivo: 'chave_caiu' }]);
    const [chave] = await ownerQuery<{ status: string; last_failure_code: string | null }>(`select status, last_failure_code from liame.ai_credential where id = $1`, [credencial]);
    expect(chave!.status).toBe('recusada');
    expect((await ownerQuery<{ kind: string }>(`select kind from liame.ai_credential_notice where credential_id = $1`, [credencial])).map((a) => a.kind)).toEqual(['caiu']);
    // Caída, a tela diz, e criar de novo é recusado antes de gastar.
    expect((await opcoes(e, id, itens[2]!)).options[0]).toMatchObject({ provider: 'google', available: false, reason: 'chave_caiu' });
    // Em nenhuma chamada a chave saiu do cabeçalho.
    expect(pedidos).toHaveLength(3);
    for (const x of pedidos) expect(`${x.url} ${JSON.stringify(x.corpo)}`).not.toContain(CHAVE_DO_GOOGLE);
  }, 120_000);

  it('o teto da chave: nada vai ao Criativo nem ao gerador, a criação barrada fica registrada e o Dono recebe o aviso dos 100%', async () => {
    await ativarAsRotas();
    const e = await empresa('Brasa Criada Teto');
    const credencial = await chaveDoGoogle(e, 50_000);
    const { id, itens } = await proposto(e, [{ format: 'foto' }]);
    await pedir(e, id, itens[0]!);
    // O gasto do mês pela chave chega ao teto depois do pedido (a tela já tinha deixado pedir).
    await ownerQuery(
      `insert into liame.ai_usage (id, tenant_id, workflow, task, provider, model, served_by, cost_usd_micros, outcome, credential, credential_id)
       values (gen_random_uuid(), $1, 'teste.semente', 'teste_semente', 'google', 'semente', 'principal', 50000, 'ok', 'empresa', $2)`,
      [e.tenantId, credencial],
    );
    expect((await rodar(e)).map((f) => f.feito)).toEqual([{ status: 'falhou', motivo: 'teto' }]);
    expect(criativo.doGenerateCalls).toHaveLength(0);
    expect(pedidos).toEqual([]);
    expect((await usos(e, TAREFA_CRIAR_IMAGEM)).map((u) => [u.outcome, u.model, u.credential_id])).toEqual([['teto', null, credencial]]);
    expect((await ownerQuery<{ kind: string }>(`select kind from liame.ai_credential_notice where credential_id = $1`, [credencial])).map((a) => a.kind)).toEqual(['teto_100']);
    expect((await opcoes(e, id, itens[0]!)).options[0]).toMatchObject({ provider: 'google', available: false, reason: 'teto' });
  }, 120_000);

  it('o Criativo recusa o pedido (só cabia o produto): o gerador não é chamado, e a explicação fica no item', async () => {
    await ativarAsRotas();
    const e = await empresa('Brasa Criada Recusa');
    await chaveDoGoogle(e);
    const { id, itens } = await proposto(e, [{ format: 'foto' }]);
    await pedir(e, id, itens[0]!, { prompt: 'a caixa da casa em cima da mesa' });
    receita = { decisao: 'recusar', pedido: '', explicacao: 'O pedido mostra a embalagem do produto: ela vem da foto real.' };
    expect((await rodar(e)).map((f) => f.feito)).toEqual([{ status: 'falhou', motivo: 'criativo_recusou' }]);
    expect(await item(itens[0]!)).toMatchObject({ ai_create_status: 'falhou', ai_create_reason: 'criativo_recusou', ai_create_explanation: 'O pedido mostra a embalagem do produto: ela vem da foto real.' });
    expect(pedidos).toEqual([]);
    expect(compliance.doGenerateCalls).toHaveLength(0);
    expect(await usos(e, TAREFA_CRIAR_IMAGEM)).toEqual([]);
  }, 120_000);

  // ---------------------------------------------------------------- o vídeo

  it('o vídeo: o gerador, os 6 quadros pelo serviço de montagem e o Compliance dos quadros; a mídia fica pronta e os quadros saem', async () => {
    await ativarAsRotas();
    const e = await empresa('Brasa Criada Video');
    await chaveDoGoogle(e);
    const { id, itens } = await proposto(e, [{ format: 'reels' }]);
    expect((await pedir(e, id, itens[0]!, { kind: 'video', seconds: 8 })).r.status).toBe(200);
    const mp4 = videoDeMentira({ segundos: 8, largura: 720, altura: 1280 });
    responder = async () => doGoogle('video', mp4, { total_input_tokens: 200, output_tokens_by_modality: [{ modality: 'video', tokens: 5792 * 8 }], total_thought_tokens: 500 });

    // O gerador cria; o vídeo fica guardado fora de Fotos, esperando os quadros.
    expect((await rodar(e)).map((f) => f.feito)).toEqual([{ status: 'quadros' }]);
    expect(pedidos[0]!.corpo).toMatchObject({ model: OMNI, store: false, response_format: { type: 'video', aspect_ratio: '9:16', resolution: '720p', duration: '8s' } });
    expect((pedidos[0]!.corpo.input as Array<{ text: string }>)[0]!.text).toMatch(/sem cortes.*sem fala/s);
    const l = await item(itens[0]!);
    expect(l).toMatchObject({ ai_create_status: 'quadros' });
    const midiaId = l.ai_create_media_id!;
    expect(await midia(midiaId)).toMatchObject({ kind: 'video', status: 'enviando', ai_created_model: OMNI, ai_created_cost_usd_micros: '560832' });
    // O Compliance não viu nada ainda: sem quadros, a mídia não chega à pessoa.
    expect(compliance.doGenerateCalls).toHaveLength(0);

    // O serviço de montagem tira os 6 quadros e devolve o item ao worker.
    expect(await quadros.vez(escopo(e))).toEqual({ id: itens[0], situacao: 'conferir', quadros: 6 });
    expect(quadrosTirados).toBe(1);
    const chaves = Array.from({ length: 6 }, (_, n) => chaveDoQuadroDaCriada(e.tenantId, e.brandId, itens[0]!, n));
    for (const c of chaves) expect(armazem.objetos.has(c)).toBe(true);
    expect((await item(itens[0]!)).ai_create_frames).toBe(6);

    // O worker manda os 6 quadros ao Compliance; a mídia fica pronta e os quadros saem.
    expect((await rodar(e)).map((f) => f.feito)).toEqual([{ status: 'feita' }]);
    expect(imagensDa(compliance)).toBe(6);
    expect(await item(itens[0]!)).toMatchObject({ ai_create_status: 'feita', ai_create_frames: 0, ai_create_media_id: midiaId });
    expect(await midia(midiaId)).toMatchObject({ kind: 'video', status: 'pronta', conferida: true });
    for (const c of chaves) expect(armazem.objetos.has(c)).toBe(false);
    expect((await opcoes(e, id, itens[0]!)).preview).toMatchObject({ media_id: midiaId, kind: 'video' });
    expect((await usos(e, TAREFA_CRIAR_VIDEO)).map((u) => [u.outcome, u.model, u.cost_usd_micros])).toEqual([['ok', OMNI, '560832']]);
  }, 120_000);
});
