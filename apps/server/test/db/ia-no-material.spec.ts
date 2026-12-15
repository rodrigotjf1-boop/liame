import { createHash, randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import type { ContentPlanItem } from '@liame/contracts';
import { createDatabase, type Database, runMigrations, withSystem } from '@liame/database';
import { sql } from 'drizzle-orm';
import { MockLanguageModelV4 } from 'ai/test';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AiGateway } from '../../src/ai/gateway.js';
import { ModelosIa } from '../../src/ai/modelos.js';
import { loadConfig } from '../../src/config.js';
import { gerarChave } from '../../src/connectors/dms/integracao-dms.js';
import { esperaAIaNaMidia } from '../../src/conteudo/ia-na-midia.js';
import { diaNoFuso, somarDias } from '../../src/conteudo/pecas.js';
import { DmsGraphService } from '../../src/dms-graph/dms-graph.service.js';
import { FlagService } from '../../src/flags/flag.service.js';
import { ARMAZEM_DE_IMAGENS, type ArmazemNaMemoria } from '../../src/imagens/armazem.js';
import { MidiaComIaService } from '../../src/worker/midia-com-ia.service.js';
import { ownerQuery, resetIpRateLimits, startApi, type TestApi } from '../helpers/api.js';
import * as ia from '../helpers/ia.js';
import { ligarFlagDaEmpresa } from '../helpers/meta-de-mentira.js';
import { type EmpresaComCanais, empresaComCanais, fotoGuardada } from '../helpers/posts-semeados.js';
import { APP_URL, hasDb, OWNER_URL } from './env.js';

// A IA no material (plano de conteúdo, PC15, parte 2; §18.4, §18.5 e §18.6; D-PC-71 e D-PC-82; migration 0196), contra o
// Postgres, com o modelo de IA simulado e o DMS ID e o DMS Graph de mentira num servidor local (nenhum fornecedor é
// chamado e a franquia real não é gasta). O que se prova:
//   - o pedido do plano: sem o campo, "Só os originais"; "Ajustes com IA" só com a `criacao_ia` (409 no campo);
//   - a rotina: abre a vez do item no nível "Ajustes com IA" (o carrossel fica com a original, com o motivo), a receita, a
//     franquia lida ANTES da edição (acabou: nada vai ao Graph), a edição, o Compliance da imagem (barrou: a prévia sai e a
//     foto fica), a foto ajustada que toma o lugar da original no item sem peça, o custo no plano e a trilha; a receita
//     "manter" não chama o Graph; a função desligada não chama a IA; a peça espera a vez da IA;
//   - o nível do item, "Refazer esta mídia" e "Ficar com esta": as recusas antes de gastar, os limites, a mesma chave, a
//     versão nova ao lado, a escolha pela edição do item, e o "Aceitar todos" que deixa de fora o item que espera;
//   - "Voltar ao produto" (D-PC-88; PC20, parte 2): as recusas (sem o produto que espera, o prazo da véspera às 14h, o hash,
//     a criação no meio), o item que vira o produto pela edição, a criação do plano que sai da fila, a R9 que sai das
//     conferências e a vez da IA na foto do celular;
//   - o teto do custo (D-PC-79): a estimativa e o teto no pedido, a fila que não começa o ajuste no plano em 120% da
//     estimativa (e a peça que não espera por ele), e o "Continuar" que sobe o teto uma vez, com a trilha.

const SP = 'America/Sao_Paulo';
const HOJE = diaNoFuso(new Date(), SP);
const dia = (n: number) => somarDias(HOJE, n + 3);
const APLICATIVO = 'aplicativo-do-liame';
const VALOR_DO_APLICATIVO = 'valor-de-teste-do-aplicativo-liame';
const CODIGO = `gph_ac_${'c'.repeat(43)}`;
type Funcao = Parameters<typeof ligarFlagDaEmpresa>[1];
const CHAVES: readonly Funcao[] = ['plano_conteudo', 'ia', 'criacao_ia', 'fotos', 'dms_graph_fotos'];
const MIX = { reels: 1, carrossel: 2, foto: 6, story: 2 };

type Argumentos = Record<string, unknown>;
type LinhaDoItem = {
  photo_id: string | null;
  ai_level: string | null;
  ai_media_status: string | null;
  ai_media_reason: string | null;
  ai_media_explanation: string | null;
  ai_media_compliance: string[] | null;
  ai_media_candidate_id: string | null;
  ai_media_requests: number;
  ai_media_request: string | null;
  decision: string | null;
};

/** Um CNPJ montado na hora, com os dígitos certos: o repositório é público (nada com forma de documento real). */
function cnpjDeTeste(): string {
  const base = `${String(10_000_000 + Math.floor(Math.random() * 89_999_999))}0001`;
  const digito = (b: string): number => {
    let soma = 0;
    let peso = b.length - 7;
    for (const c of b) {
      soma += Number(c) * peso;
      peso = peso === 2 ? 9 : peso - 1;
    }
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  const d1 = digito(base);
  return `${base}${d1}${digito(`${base}${d1}`)}`;
}

describe.skipIf(!hasDb)('a IA no material (PC15, parte 2): o nível, a receita, a edição pelo Graph, o Compliance da imagem e "Refazer esta mídia"', () => {
  let api: TestApi;
  let database: Database;
  let armazem: ArmazemNaMemoria;
  let flags: FlagService;
  let modelos: ia.ModelosDeTeste;
  let rotina: MidiaComIaService;
  let servidor: Server;
  let base = '';
  const anterior: Record<string, string | undefined> = {};
  let edicoes: Argumentos[] = [];
  let franquia = { usados: 8, total: 30 };
  /** A recusa que o `editar_imagem` devolve nesta vez (`isError`, como o Graph manda); nula, a edição sai. */
  let recusaDaEdicao: unknown = null;
  /** O que o Criativo responde (a receita) e o que o Compliance responde (a conferência), nesta vez. */
  let receita: unknown;
  let conferencia: unknown;
  const AJUSTAR = { decisao: 'ajustar', passos: [{ ferramenta: 'editar_imagem', luz: true, fundo: true, enquadramento: 'original', pedido: '' }], explicacao: 'A foto estava escura: clareei e limpei o fundo.' };
  const PASSA = { produto: 'igual', mudanca_no_produto: '', pessoa: 'nenhuma', texto_novo: '', explicacao: 'O lanche é o mesmo; mudaram a luz e o fundo.' };

  const respostaDe = (corpo: () => unknown, entrada: number, saida: number) =>
    new MockLanguageModelV4({
      doGenerate: async () => ({
        content: [{ type: 'text' as const, text: JSON.stringify(corpo()) }],
        finishReason: { unified: 'stop' as const, raw: undefined },
        usage: ia.uso(entrada, saida),
        warnings: [],
      }),
    });
  const criativo = respostaDe(() => receita, 1500, 120);
  const compliance = respostaDe(() => conferencia, 2600, 80);

  beforeAll(async () => {
    await runMigrations({ connectionString: OWNER_URL, dir: resolve(process.cwd(), '../../packages/database/migrations') });
    servidor = createServer((req, res) => {
      const partes: Buffer[] = [];
      req.on('data', (c: Buffer) => partes.push(c));
      req.on('end', () => {
        const json = (status: number, corpo: unknown) => {
          res.writeHead(status, { 'content-type': 'application/json' });
          res.end(JSON.stringify(corpo));
        };
        const url = req.url ?? '';
        if (url === '/dmsid/oidc/token') return json(200, { access_token: 'token-do-dms-id', expires_in: 3600 });
        if (url === '/v1/dms-id/autorizacao/pedido') return json(201, { request_uri: `urn:ietf:params:oauth:request_uri:gph_${'n'.repeat(43)}`, expires_in: 600, authorization_endpoint: `${base}/autorizar` });
        if (url === '/v1/dms-id/autorizacao/token') {
          const ligacao = gerarChave('lg', 'graph').chave;
          return json(200, { ligacao, prefixo: ligacao.slice(0, 18), conta_id: 'conta-graph', conta_nome: 'Brasa no Graph', permissoes: ['imagens.editar'] });
        }
        if (url === '/v1/dms-id/ligacao') return json(200, { ok: true });
        if (url !== '/mcp') return json(404, { detail: 'rota inesperada' });
        const p = JSON.parse(Buffer.concat(partes).toString('utf8')) as { id: number; params: { name: string; arguments: Argumentos } };
        if (p.params.name === 'capacidades') {
          const dados = { franquias: { imagem: { mes: '2026-12', ...franquia } } };
          return json(200, { jsonrpc: '2.0', id: p.id, result: { content: [{ type: 'text', text: JSON.stringify(dados) }], structuredContent: dados } });
        }
        edicoes.push(p.params.arguments);
        if (recusaDaEdicao) return json(200, { jsonrpc: '2.0', id: p.id, result: { isError: true, content: [{ type: 'text', text: 'recusado' }], structuredContent: recusaDaEdicao } });
        // Cada chave dá uma imagem diferente, como o Google; a mesma chave, a mesma imagem.
        const h = createHash('sha256').update(String(p.params.arguments.chaveIdempotencia)).digest();
        sharp({ create: { width: 1536, height: 1536, channels: 3, background: { r: h[0]!, g: h[1]!, b: h[2]! } } })
          .jpeg({ quality: 80 })
          .toBuffer()
          .then((imagem) => {
            const dados = { tipoArquivo: 'imagem', mimeType: 'image/jpeg', imagemBase64: imagem.toString('base64'), franquia: { mes: '2026-12', usados: franquia.usados + 1, total: franquia.total } };
            json(200, { jsonrpc: '2.0', id: p.id, result: { content: [{ type: 'text', text: '{}' }], structuredContent: dados } });
          })
          .catch((err: unknown) => json(500, { detail: String(err) }));
      });
    });
    await new Promise<void>((pronto) => servidor.listen(0, '127.0.0.1', pronto));
    base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
    for (const [nome, valor] of [
      ['DMS_GRAPH_URL', base],
      ['DMS_ID_EMISSOR', `${base}/dmsid/oidc`],
      ['DMS_ID_APLICATIVO', APLICATIVO],
      ['DMS_ID_SEGREDO', VALOR_DO_APLICATIVO],
    ] as const) {
      anterior[nome] = process.env[nome];
      process.env[nome] = valor;
    }
    api = await startApi();
    await resetIpRateLimits();
    database = createDatabase({ connectionString: APP_URL, max: 6, applicationName: 'liame-test' });
    armazem = api.app.get(ARMAZEM_DE_IMAGENS) as ArmazemNaMemoria;
    flags = api.app.get(FlagService);
    modelos = new ia.ModelosDeTeste(loadConfig());
    api.app.get(ModelosIa).modelo = (provider, model) => modelos.modelo(provider, model);
    await ia.rotaCompartilhada(modelos, 'criativo_midia', criativo);
    await ia.rotaCompartilhada(modelos, 'compliance_imagem', compliance);
    rotina = new MidiaComIaService(database, armazem, api.app.get(AiGateway), flags, api.app.get(DmsGraphService));
  }, 120_000);

  beforeEach(async () => {
    await resetIpRateLimits();
    edicoes = [];
    franquia = { usados: 8, total: 30 };
    recusaDaEdicao = null;
    receita = AJUSTAR;
    conferencia = PASSA;
    criativo.doGenerateCalls.length = 0;
    compliance.doGenerateCalls.length = 0;
  });

  afterAll(async () => {
    await api?.close();
    await database?.close();
    await new Promise((pronto) => servidor?.close(pronto));
    for (const [nome, valor] of Object.entries(anterior)) {
      if (valor === undefined) delete process.env[nome];
      else process.env[nome] = valor;
    }
  });

  // ---------------------------------------------------------------- ajudantes

  async function empresa(nome: string, chaves: readonly Funcao[] = CHAVES): Promise<EmpresaComCanais> {
    const e = await empresaComCanais(api, nome);
    await ownerQuery(`update liame.organization set timezone = $2, cnpj = $3 where id = $1`, [e.tenantId, SP, cnpjDeTeste()]);
    for (const flag of chaves) await ligarFlagDaEmpresa(api, flag, e.tenantId, true);
    if (chaves.includes('dms_graph_fotos')) await conectar(e);
    return e;
  }

  async function conectar(e: EmpresaComCanais): Promise<void> {
    const r = await api.call('POST', '/v1/dms-graph/authorize', { cookie: e.cookie });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    // O `state` não fica guardado: o teste troca o resumo do pedido pelo de um valor que ele conhece.
    const estado = randomUUID().replace(/-/g, '').padEnd(43, 'a').slice(0, 43);
    await ownerQuery(
      `update liame.dms_graph_request set state_hash = $2
        where id = (select id from liame.dms_graph_request where tenant_id = $1 and used_at is null order by created_at desc limit 1)`,
      [e.tenantId, createHash('sha256').update(estado, 'utf8').digest('hex')],
    );
    const v = await api.call('POST', '/v1/dms-graph/callback', { cookie: e.cookie, body: { code: CODIGO, state: estado, iss: base } });
    expect(v.status, JSON.stringify(v.body)).toBe(200);
  }

  async function foto(e: EmpresaComCanais, produto: string): Promise<string> {
    const f = await fotoGuardada(e, armazem, { largura: 1080, altura: 1080 });
    await ownerQuery(`update liame.brand_photo set product = $2, description = 'A foto do produto' where id = $1`, [f.id, produto]);
    return f.id;
  }

  type ItemDoTeste = { day: string; format: 'foto' | 'carrossel' | 'reels' | 'story'; foto?: string };
  /** O calendário proposto, como o Estrategista grava, com o nível do plano. */
  async function proposto(e: EmpresaComCanais, itens: ItemDoTeste[], nivel: string | null = 'ajustes'): Promise<{ id: string; itens: string[] }> {
    const id = randomUUID();
    await ownerQuery(
      `insert into liame.content_plan (id, tenant_id, brand_id, status, from_day, to_day, objective, channels, mix, created_by, summary, ai_level)
       values ($1, $2, $3, 'proposto', $4::date, $5::date, 'engajamento', '["instagram", "pagina"]'::jsonb, $6::jsonb, $7, 'Plano do teste.', $8)`,
      [id, e.tenantId, e.brandId, dia(0), dia(13), JSON.stringify(MIX), e.userId, nivel],
    );
    const ids: string[] = [];
    for (const [n, i] of itens.entries()) {
      const itemId = randomUUID();
      ids.push(itemId);
      await ownerQuery(
        `insert into liame.content_plan_item (id, tenant_id, plan_id, position, day, time_local, format, pillar, metric, photo_id, idea, why, status, checks)
         values ($1, $2, $3, $4, $5::date, '18:00'::time, $6, 'produto', 'salvos', $7, $8, 'O objetivo pede salvos.', 'proposto', '[]'::jsonb)`,
        [itemId, e.tenantId, id, n, i.day, i.format, i.foto ?? null, `A ideia ${n}`],
      );
    }
    return { id, itens: ids };
  }

  const item = async (itemId: string) =>
    (
      await ownerQuery<LinhaDoItem>(
        `select photo_id, ai_level, ai_media_status, ai_media_reason, ai_media_explanation, ai_media_compliance, ai_media_candidate_id, ai_media_requests,
                ai_media_request, decision
           from liame.content_plan_item where id = $1`,
        [itemId],
      )
    )[0]!;
  const fotoDoBanco = async (id: string) =>
    (
      await ownerQuery<{ status: string; removed_at: Date | null; edited_from_id: string | null; edited_by: string | null; conferida: boolean; edit_confirmed_by: string | null }>(
        `select status, removed_at, edited_from_id, edited_by, edit_confirmed_at is not null as conferida, edit_confirmed_by from liame.brand_photo where id = $1`,
        [id],
      )
    )[0]!;
  const custo = async (planId: string) => Number((await ownerQuery<{ c: string | null }>(`select ai_cost_usd_micros::text as c from liame.content_plan where id = $1`, [planId]))[0]!.c ?? 0);
  const trilha = (e: EmpresaComCanais, acao: string) =>
    ownerQuery<{ after: Record<string, unknown>; actor_type: string; actor_label: string | null }>(`select "after", actor_type, actor_label from liame.audit_event where tenant_id = $1 and action = $2 order by chain_seq`, [
      e.tenantId,
      acao,
    ]);
  const escopo = (e: EmpresaComCanais) => ({ tenantIds: [e.tenantId] });
  const rodar = async (e: EmpresaComCanais) => {
    await rotina.abrir(200, escopo(e));
    return rotina.executarLote(10, escopo(e));
  };
  const caminho = (planId: string, resto: string) => `/v1/content/plans/${planId}/${resto}`;
  const enviar = (cookie: string, url: string, body?: unknown) => api.call('POST', url, body === undefined ? { cookie } : { cookie, body });
  const detalhe = async (e: EmpresaComCanais, planId: string) => {
    const r = await api.call('GET', `/v1/content/plans/${planId}`, { cookie: e.cookie });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body as { content_hash: string; plan: { ai_level?: string; ai_media_requests_used?: number }; items: ContentPlanItem[] };
  };

  // ---------------------------------------------------------------- o pedido do plano

  it('o pedido do plano: sem o campo, "Só os originais"; "Ajustes com IA" só com a função (409 no campo, nada salvo)', async () => {
    const e = await empresa('Brasa Nível Pedido', ['plano_conteudo', 'ia', 'stories']);
    await ownerQuery(`insert into liame.unit (id, tenant_id, brand_id, name) values (gen_random_uuid(), $1, $2, 'Loja Centro')`, [e.tenantId, e.brandId]);
    const corpo = (o: Record<string, unknown> = {}) => ({ brand_id: e.brandId, from: dia(0), to: dia(6), objective: 'engajamento', channels: ['instagram', 'pagina'], mix: { reels: 1, carrossel: 1, foto: 2, story: 2 }, ...o });
    const recusado = await enviar(e.cookie, '/v1/content/plans', corpo({ ai_level: 'ajustes' }));
    expect([recusado.status, recusado.body.code]).toEqual([409, 'funcao-desligada']);
    expect(recusado.body.errors).toEqual([expect.objectContaining({ path: 'ai_level' })]);
    expect(await ownerQuery(`select 1 from liame.content_plan where brand_id = $1`, [e.brandId])).toHaveLength(0);

    const semCampo = await enviar(e.cookie, '/v1/content/plans', corpo());
    expect(semCampo.status, JSON.stringify(semCampo.body)).toBe(201);
    expect(semCampo.body).toMatchObject({ ai_level: 'originais', ai_media_requests_used: 0 });
    // O teto do custo (D-PC-79): a estimativa da conta da gaveta, refeita no pedido, e o teto, 120% dela.
    const teto = semCampo.body.cost_cap as { estimate_usd_micros: number; cap_usd_micros: number; reached: boolean };
    expect(teto.reached).toBe(false);
    expect(teto.estimate_usd_micros).toBeGreaterThan(0);
    expect(teto.cap_usd_micros).toBeGreaterThanOrEqual(Math.floor(teto.estimate_usd_micros * 1.2));
    expect(teto.cap_usd_micros).toBeLessThanOrEqual(Math.ceil(teto.estimate_usd_micros * 1.2) + 1);
    expect((await ownerQuery<{ ai_level: string }>(`select ai_level from liame.content_plan where id = $1`, [semCampo.body.id]))[0]!.ai_level).toBe('originais');
    // O nível fora da lista é recusado pelo contrato.
    expect((await enviar(e.cookie, '/v1/content/plans', corpo({ ai_level: 'liberdade' }))).status).toBe(400);
  }, 120_000);

  // ---------------------------------------------------------------- a rotina

  it('a rotina: a receita, a franquia antes, a edição, o Compliance e a foto ajustada no item; o carrossel fica com a original; o custo e a trilha', async () => {
    const e = await empresa('Brasa Rotina Ajuste');
    const f = [await foto(e, 'Smash Clássico'), await foto(e, 'Batata Rústica')];
    const { id, itens } = await proposto(e, [
      { day: dia(1), format: 'foto', foto: f[0] },
      { day: dia(2), format: 'carrossel', foto: f[1] },
    ]);
    const feitos = await rodar(e);
    expect(feitos.map((x) => x.feito.status), JSON.stringify(feitos)).toEqual(['feita']);
    expect(criativo.doGenerateCalls).toHaveLength(1);
    expect(compliance.doGenerateCalls).toHaveLength(1);
    // O Graph recebeu a original, a proporção da receita e uma chave fixa do item.
    expect(edicoes).toHaveLength(1);
    expect(edicoes[0]).toMatchObject({ proporcao: 'original', tamanho: '2K', formato: 'jpeg' });

    const feito = await item(itens[0]!);
    expect(feito).toMatchObject({ ai_media_status: 'feita', ai_media_reason: null, ai_media_candidate_id: null, ai_media_explanation: AJUSTAR.explicacao });
    expect(feito.photo_id).not.toBe(f[0]);
    // Pronta com a conferência do Compliance gravada (a regra da 0164), sem pessoa: `edit_confirmed_by` nulo.
    expect(await fotoDoBanco(feito.photo_id!)).toMatchObject({ status: 'pronta', removed_at: null, edited_from_id: f[0], edited_by: null, conferida: true, edit_confirmed_by: null });
    // O carrossel não é ajustado nesta parte: fica com a original, com o motivo.
    expect(await item(itens[1]!)).toMatchObject({ photo_id: f[1], ai_media_status: 'original', ai_media_reason: 'formato' });
    // O custo das duas chamadas soma no plano; a trilha diz quem fez, sem o texto.
    expect(await custo(id)).toBeGreaterThan(0);
    const t = await trilha(e, 'conteudo.midia_ia_feita');
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ actor_type: 'agent', actor_label: 'Criativo', after: expect.objectContaining({ original: f[0], no_lugar: true, pedido: false }) });

    // O detalhe diz o trabalho da IA no item, e o item ajustado leva a marca de IA da parte 1.
    const d = await detalhe(e, id);
    const doItem = d.items.find((i) => i.id === itens[0])!;
    expect(doItem.ai_work).toMatchObject({ status: 'feita', steps: [{ tool: 'editar_imagem', options: { light: true, background: true, framing: 'original' }, prompt: null }], compliance: [], candidate_id: null });
    expect(doItem.ai_media).toBeTruthy();
    // De novo: nada a mais (a vez já fechou).
    expect(await rodar(e)).toEqual([]);
    expect(edicoes).toHaveLength(1);
  }, 120_000);

  it('a franquia lida antes do gasto: acabou, nada vai à IA nem ao Graph e a original fica; a receita "manter" também não chama o Graph', async () => {
    const e = await empresa('Brasa Rotina Franquia');
    const f = [await foto(e, 'Smash Clássico'), await foto(e, 'Milk-shake')];
    const primeiro = await proposto(e, [{ day: dia(1), format: 'foto', foto: f[0] }]);
    const { itens } = primeiro;
    franquia = { usados: 30, total: 30 };
    expect((await rodar(e)).map((x) => x.feito)).toEqual([{ status: 'original', motivo: 'franquia_acabou' }]);
    expect(edicoes).toHaveLength(0);
    // A conferência do Graph vem antes da receita: nenhuma chamada ao Criativo, nenhum custo de IA.
    expect(criativo.doGenerateCalls).toHaveLength(0);
    expect(await item(itens[0]!)).toMatchObject({ photo_id: f[0], ai_media_status: 'original', ai_media_reason: 'franquia_acabou' });

    // Um plano proposto por marca (`content_plan_um_por_marca`): o primeiro sai antes do segundo.
    await ownerQuery(`update liame.content_plan set status = 'cancelado' where id = $1`, [primeiro.id]);
    const outro = await proposto(e, [{ day: dia(2), format: 'story', foto: f[1] }]);
    receita = { decisao: 'manter', passos: [], explicacao: 'A foto já está boa para o Story.' };
    franquia = { usados: 8, total: 30 };
    expect((await rodar(e)).map((x) => x.feito.status)).toEqual(['mantida']);
    expect(edicoes).toHaveLength(0);
    expect(compliance.doGenerateCalls).toHaveLength(0);
    expect(await item(outro.itens[0]!)).toMatchObject({ photo_id: f[1], ai_media_status: 'mantida', ai_media_reason: 'ja_serve', ai_media_explanation: 'A foto já está boa para o Story.' });
  }, 120_000);

  it('a foto que o Google recusa (ERR-319): a vez fecha na primeira, com o motivo; a foto não vai de novo, nem outra receita é pedida', async () => {
    const e = await empresa('Brasa Rotina Recusada');
    const f = [await foto(e, 'Smash Clássico')];
    const { itens } = await proposto(e, [{ day: dia(1), format: 'foto', foto: f[0] }]);
    // O que o Graph devolve quando o Google não edita a foto (por exemplo, com pessoa reconhecível): `regra-invalida`.
    recusaDaEdicao = { situacao: 'recusado', codigo: 'regra-invalida', pode_repetir: false };
    // Antes da correção: `de_novo` com `graph_indisponivel`, e a vez voltava à fila 3 vezes (a receita e a foto de novo).
    expect((await rodar(e)).map((x) => x.feito)).toEqual([{ status: 'original', motivo: 'foto_recusada' }]);
    expect(edicoes).toHaveLength(1);
    expect(criativo.doGenerateCalls).toHaveLength(1);
    expect(await item(itens[0]!)).toMatchObject({ photo_id: f[0], ai_media_status: 'original', ai_media_reason: 'foto_recusada' });
    const [fila] = await ownerQuery<{ proxima: Date | null }>(`select ai_media_next_at as proxima from liame.content_plan_item where id = $1`, [itens[0]!]);
    expect(fila!.proxima).toBeNull();
  }, 120_000);

  it('o Compliance da imagem barra: a prévia sai de Fotos, a foto do item fica e o motivo fica no item', async () => {
    const e = await empresa('Brasa Rotina Barrada');
    const f = await foto(e, 'Smash Clássico');
    const { itens } = await proposto(e, [{ day: dia(1), format: 'foto', foto: f }]);
    conferencia = { produto: 'mudou', mudanca_no_produto: 'o lanche ganhou uma camada de queijo', pessoa: 'nenhuma', texto_novo: '', explicacao: 'O lanche mudou.' };
    expect((await rodar(e)).map((x) => x.feito)).toEqual([{ status: 'barrada', motivo: 'produto_mudou' }]);
    expect(await item(itens[0]!)).toMatchObject({ photo_id: f, ai_media_status: 'barrada', ai_media_reason: 'compliance', ai_media_compliance: ['produto_mudou'] });
    const previas = await ownerQuery<{ removed_at: Date | null; status: string }>(`select removed_at, status from liame.brand_photo where edited_from_id = $1`, [f]);
    expect(previas).toHaveLength(1);
    expect(previas[0]!.removed_at).not.toBeNull();
    expect(previas[0]!.status).toBe('enviando');
  }, 120_000);

  it('a função desligada não chama a IA (a original fica, com o motivo), e a peça espera a vez da IA na foto', async () => {
    const e = await empresa('Brasa Rotina Desligada');
    const f = [await foto(e, 'Smash Clássico'), await foto(e, 'Batata Rústica')];
    const { itens } = await proposto(e, [
      { day: dia(1), format: 'foto', foto: f[0] },
      { day: dia(2), format: 'foto', foto: f[1] },
    ]);
    // Antes da vez: os dois itens esperam a IA; o item no nível "Só os originais" não espera.
    await ownerQuery(`update liame.content_plan_item set ai_level = 'originais' where id = $1`, [itens[1]]);
    const esperando = async () =>
      (await ownerQuery<{ id: string; espera: boolean }>(
        `select id, (coalesce(ai_media_status in ('na_fila', 'fazendo'), false) or (ai_media_status is null and photo_id is not null and post_id is null
                 and coalesce(ai_level, (select pl.ai_level from liame.content_plan pl where pl.id = plan_id), 'originais') = 'ajustes')) as espera
           from liame.content_plan_item where id = any($1::uuid[]) order by position`,
        [itens],
      )).map((x) => x.espera);
    expect(await esperando()).toEqual([true, false]);
    await ligarFlagDaEmpresa(api, 'criacao_ia', e.tenantId, false);
    expect((await rodar(e)).map((x) => x.feito)).toEqual([{ status: 'original', motivo: 'funcao_desligada' }]);
    expect(criativo.doGenerateCalls).toHaveLength(0);
    expect(await esperando()).toEqual([false, false]);
  }, 120_000);

  // ---------------------------------------------------------------- o nível do item, refazer e escolher

  it('o nível do item: a função, o hash, o formato, a fila que abre e a que sai; o mesmo nível não muda nada', async () => {
    const e = await empresa('Brasa Nível Item');
    const f = [await foto(e, 'Smash Clássico'), await foto(e, 'Batata Rústica')];
    const { id, itens } = await proposto(
      e,
      [
        { day: dia(1), format: 'foto', foto: f[0] },
        { day: dia(2), format: 'carrossel', foto: f[1] },
      ],
      'originais',
    );
    const d = await detalhe(e, id);
    expect(d.plan.ai_level).toBe('originais');
    const nivel = (itemId: string, body: unknown) => enviar(e.cookie, caminho(id, `items/${itemId}/ai-level`), body);
    expect((await nivel(itens[0]!, { content_hash: 'a'.repeat(64), level: 'ajustes' })).body.code).toBe('plano-mudou');
    const fora = await nivel(itens[1]!, { content_hash: d.content_hash, level: 'ajustes' });
    expect([fora.status, fora.body.code]).toEqual([422, 'nivel-fora-do-formato']);
    // "Ajustes com IA": a vez abre na hora, e o hash do calendário não muda.
    const abriu = await nivel(itens[0]!, { content_hash: d.content_hash, level: 'ajustes' });
    expect(abriu.status, JSON.stringify(abriu.body)).toBe(200);
    expect(abriu.body.content_hash).toBe(d.content_hash);
    expect(await item(itens[0]!)).toMatchObject({ ai_level: 'ajustes', ai_media_status: 'na_fila' });
    expect((abriu.body.items as ContentPlanItem[]).find((i) => i.id === itens[0])).toMatchObject({ ai_level: 'ajustes', ai_work: { status: 'na_fila' } });
    // De novo o mesmo: nada muda (nem o hash é conferido).
    expect((await nivel(itens[0]!, { content_hash: 'b'.repeat(64), level: 'ajustes' })).status).toBe(200);
    // "Só os originais" tira da fila, com o motivo; a rotina não pega mais.
    expect((await nivel(itens[0]!, { content_hash: d.content_hash, level: 'originais' })).status).toBe(200);
    expect(await item(itens[0]!)).toMatchObject({ ai_level: 'originais', ai_media_status: 'original', ai_media_reason: 'nivel' });
    expect(await rotina.executarLote(10, escopo(e))).toEqual([]);
    // A função desligada: 409.
    await ligarFlagDaEmpresa(api, 'criacao_ia', e.tenantId, false);
    expect((await nivel(itens[0]!, { content_hash: d.content_hash, level: 'ajustes' })).body.code).toBe('funcao-desligada');
    const t = await trilha(e, 'plano_conteudo.nivel_do_item');
    expect(t.map((x) => x.after.fila)).toEqual(['abriu', undefined, 'saiu']);
  }, 120_000);

  it('"Refazer esta mídia": as recusas antes de gastar, a versão nova ao lado, "Ficar com esta" pela edição do item, os limites e a mesma chave', async () => {
    const e = await empresa('Brasa Refazer');
    const f = [await foto(e, 'Smash Clássico'), await foto(e, 'Batata Rústica')];
    const { id, itens } = await proposto(e, [
      { day: dia(1), format: 'foto', foto: f[0] },
      { day: dia(3), format: 'foto', foto: f[1] },
    ]);
    await rodar(e);
    const ajustada = (await item(itens[0]!)).photo_id!;
    expect(ajustada).not.toBe(f[0]);
    let d = await detalhe(e, id);
    const refazer = (body: Record<string, unknown>) => enviar(e.cookie, caminho(id, `items/${itens[0]}/media-redo`), { content_hash: d.content_hash, key: randomUUID(), ...body });

    // As recusas antes de gastar: nada muda e nada conta.
    expect((await refazer({ prompt: '   ' })).body.code).toBe('pedido-vazio');
    expect((await refazer({ prompt: 'Coloque mais queijo no lanche' })).body.code).toBe('pedido-muda-produto');
    expect((await refazer({ prompt: 'Escreva o preço na foto' })).body.code).toBe('pedido-texto-na-foto');
    expect((await refazer({ prompt: 'Ponha uma pessoa segurando' })).body.code).toBe('pedido-com-pessoa');
    expect(await item(itens[0]!)).toMatchObject({ ai_media_requests: 0, ai_media_status: 'feita' });

    // O pedido: vai à fila com o texto; a mesma chave não conta de novo; com outro texto, 409.
    const chave = randomUUID();
    const pedido = await refazer({ prompt: 'Fundo de madeira clara', key: chave });
    expect(pedido.status, JSON.stringify(pedido.body)).toBe(200);
    expect(pedido.body.plan).toMatchObject({ ai_media_requests_used: 1 });
    expect(await item(itens[0]!)).toMatchObject({ ai_media_status: 'na_fila', ai_media_request: 'Fundo de madeira clara', ai_media_requests: 1 });
    expect((await refazer({ prompt: 'Fundo de madeira clara', key: chave })).status).toBe(200);
    expect((await refazer({ prompt: 'Fundo de mármore', key: chave })).body.code).toBe('pedido-repetido');
    expect((await refazer({ prompt: 'Fundo de mármore' })).body.code).toBe('midia-em-andamento');
    expect((await item(itens[0]!)).ai_media_requests).toBe(1);
    // A trilha leva as contagens e o tamanho, nunca o texto.
    expect(JSON.stringify(await trilha(e, 'plano_conteudo.refazer_midia'))).not.toContain('madeira');

    // A rotina: a edição parte da ORIGINAL, com o pedido depois das regras fixas, e a versão nova chega ao lado.
    receita = { decisao: 'ajustar', passos: [{ ferramenta: 'editar_imagem', luz: false, fundo: true, enquadramento: 'original', pedido: 'Fundo de madeira clara' }], explicacao: 'Troquei o fundo por madeira clara.' };
    expect((await rotina.executarLote(10, escopo(e))).map((x) => x.feito.status)).toEqual(['feita']);
    const comNova = await item(itens[0]!);
    expect(comNova.photo_id).toBe(ajustada);
    expect(comNova.ai_media_candidate_id).toBeTruthy();
    expect(await fotoDoBanco(comNova.ai_media_candidate_id!)).toMatchObject({ status: 'pronta', edited_from_id: f[0] });
    expect(String(edicoes.at(-1)!.instrucao)).toContain('<<<Fundo de madeira clara');
    d = await detalhe(e, id);
    expect((await refazer({ prompt: 'Fundo de mármore' })).body.code).toBe('versao-esperando');

    // "Aceitar todos" deixa de fora o item com a versão nova esperando.
    await ownerQuery(`update liame.content_plan_item set piece_status = 'pronta', piece_done_at = now(), post_id = null where plan_id = $1`, [id]);

    // "Ficar com esta" (a anterior): a nova sai do item e fica em Fotos.
    const escolher = (keep: string) => enviar(e.cookie, caminho(id, `items/${itens[0]}/media-choice`), { content_hash: d.content_hash, keep });
    const anterior = await escolher('previous');
    expect(anterior.status, JSON.stringify(anterior.body)).toBe(200);
    expect(anterior.body).toMatchObject({ changed: false, piece: null, unscheduled: false });
    expect(await item(itens[0]!)).toMatchObject({ photo_id: ajustada, ai_media_candidate_id: null });
    expect((await escolher('new')).body.code).toBe('sem-versao-nova');

    // De novo, e agora "Ficar com esta" (a nova): a mesma edição do item (a decisão vira `editado`).
    d = await detalhe(e, id);
    expect((await refazer({ prompt: 'Luz de fim de tarde' })).status).toBe(200);
    receita = { decisao: 'ajustar', passos: [{ ferramenta: 'editar_imagem', luz: true, fundo: false, enquadramento: 'original', pedido: 'Luz de fim de tarde' }], explicacao: 'Deixei a luz mais quente.' };
    await rotina.executarLote(10, escopo(e));
    const nova = (await item(itens[0]!)).ai_media_candidate_id!;
    d = await detalhe(e, id);
    const ficou = await escolher('new');
    expect(ficou.status, JSON.stringify(ficou.body)).toBe(200);
    expect(ficou.body).toMatchObject({ changed: true });
    expect(await item(itens[0]!)).toMatchObject({ photo_id: nova, ai_media_candidate_id: null, decision: 'editado', ai_media_requests: 2 });

    // Os limites: 5 por item e 40 por plano, reservados na gravação.
    d = await detalhe(e, id);
    await ownerQuery(`update liame.content_plan_item set ai_media_requests = 5 where id = $1`, [itens[0]]);
    expect((await refazer({ prompt: 'Fundo liso' })).body.code).toBe('limite-de-pedidos');
    await ownerQuery(`update liame.content_plan set ai_media_requests = 40 where id = $1`, [id]);
    const outro = await enviar(e.cookie, caminho(id, `items/${itens[1]}/media-redo`), { content_hash: d.content_hash, key: randomUUID(), prompt: 'Fundo liso' });
    expect([outro.status, outro.body.code]).toEqual([409, 'limite-de-pedidos']);
    expect((await item(itens[1]!)).ai_media_requests).toBe(0);
  }, 180_000);

  it('"Voltar ao produto" (D-PC-88; PC20, parte 2): as recusas, o item que volta ao produto pela edição, a criação do plano que sai, a vez da IA na foto do celular e a trilha', async () => {
    const e = await empresa('Brasa Volta Produto');
    const celular = await foto(e, 'Milk-shake');
    const outra = await foto(e, 'Smash Clássico');
    const { id, itens } = await proposto(e, [
      { day: dia(1), format: 'foto' },
      { day: dia(3), format: 'foto', foto: outra },
      { day: HOJE, format: 'foto' },
    ]);
    // O item criado no lugar do produto sem foto, como o Estrategista grava (a criação do plano na fila, a R9 nas conferências).
    const PEDIDO = 'O milk-shake de 400 ml no copo, de frente, no balcão, com luz natural';
    for (const itemId of [itens[0], itens[2]]) {
      await ownerQuery(
        `update liame.content_plan_item
            set pillar = 'comunidade', idea = 'A pergunta da semana: o que você pede no sábado?', waiting_product_code = 'SHAKE03', waiting_photo_request = $2,
                ai_create_by = 'plano', ai_create_kind = 'imagem', ai_create_provider = 'google', ai_create_options = '{}'::jsonb, ai_create_source = 'graph',
                ai_create_status = 'na_fila', ai_create_next_at = now() + interval '1 hour',
                checks = '[{"rule": "R5", "ok": true, "note": "Foto a produzir"}, {"rule": "R9", "ok": true, "note": "Criada pela IA (data ou comunidade, sem produto)"}]'::jsonb
          where id = $1`,
        [itemId, PEDIDO],
      );
    }
    let d = await detalhe(e, id);
    expect(d.items.find((i) => i.id === itens[0])!.product_waiting).toEqual({ product_code: 'SHAKE03', photo_request: PEDIDO, due: dia(0) });
    expect(d.items.find((i) => i.id === itens[1])!.product_waiting).toBeUndefined();
    const voltar = (itemId: string, body: Record<string, unknown> = {}) =>
      enviar(e.cookie, caminho(id, `items/${itemId}/back-to-product`), { content_hash: d.content_hash, photo_id: celular, ...body });

    // As recusas: nada muda.
    expect((await voltar(itens[1]!)).body.code).toBe('sem-produto-esperando');
    expect((await voltar(itens[2]!)).body.code).toBe('prazo-da-foto');
    expect((await voltar(itens[0]!, { content_hash: 'a'.repeat(64) })).body.code).toBe('plano-mudou');
    await ownerQuery(`update liame.content_plan_item set ai_create_status = 'fazendo' where id = $1`, [itens[0]]);
    expect((await voltar(itens[0]!)).body.code).toBe('criacao-em-curso');
    await ownerQuery(`update liame.content_plan_item set ai_create_status = 'na_fila' where id = $1`, [itens[0]]);
    expect((await voltar(itens[0]!, { photo_id: 'nao-e-um-id' })).status).toBe(400);
    expect((await ownerQuery<{ pillar: string }>(`select pillar from liame.content_plan_item where id = $1`, [itens[0]]))[0]!.pillar).toBe('comunidade');

    // A volta: o item vira o produto pela edição, a criação do plano sai da fila e a IA ajusta a foto do celular.
    d = await detalhe(e, id);
    const r = await voltar(itens[0]!);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ changed: true, unscheduled: false });
    const depois = (
      await ownerQuery<Record<string, unknown>>(
        `select pillar, product_code, date_ref, idea, cta, why, waiting_product_code, waiting_photo_request, photo_id, decision, ai_level, ai_media_status,
                ai_create_status, ai_create_next_at, checks
           from liame.content_plan_item where id = $1`,
        [itens[0]],
      )
    )[0]!;
    expect(depois).toMatchObject({
      pillar: 'produto',
      product_code: 'SHAKE03',
      date_ref: null,
      cta: null,
      why: 'A foto do celular chegou, e o item voltou ao produto.',
      waiting_product_code: null,
      waiting_photo_request: null,
      photo_id: celular,
      decision: 'editado',
      ai_level: 'ajustes',
      ai_media_status: 'na_fila',
      ai_create_status: 'deixada',
      ai_create_next_at: null,
      checks: [{ rule: 'R5', ok: true, note: 'Foto a produzir' }],
    });
    expect(String(depois.idea)).toBe(`O produto, na foto do celular: ${PEDIDO}`);
    expect((r.body.detail.items as ContentPlanItem[]).find((i) => i.id === itens[0])!.product_waiting).toBeUndefined();
    // A rotina do ajuste pega a foto do celular (a criação do plano não volta à fila). O item foi editado pela pessoa (a
    // volta é a edição dela): a foto ajustada chega ao lado, para "Ficar com esta", e a do celular fica no item.
    expect((await rotina.executarLote(10, escopo(e))).map((x) => x.feito.status)).toEqual(['feita']);
    const ajustado = await item(itens[0]!);
    expect(ajustado.photo_id).toBe(celular);
    expect(ajustado.ai_media_candidate_id).toBeTruthy();
    expect(await fotoDoBanco(ajustado.ai_media_candidate_id!)).toMatchObject({ status: 'pronta', edited_from_id: celular });
    // De novo: o item não espera mais o produto.
    d = await detalhe(e, id);
    expect((await voltar(itens[0]!)).body.code).toBe('sem-produto-esperando');
    const t = await trilha(e, 'plano_conteudo.voltar_ao_produto');
    expect(t).toHaveLength(1);
    expect(t[0]!.after).toMatchObject({ item_id: itens[0], back_to_product: true, product_code: 'SHAKE03', photo_id: celular, creation_left: true });
  }, 180_000);

  it('a volta no item que mudou de formato pelo "Editar" é recusada, sem mudar nada (ERR-328)', async () => {
    const e = await empresa('Brasa Volta Formato');
    const celular = await foto(e, 'Milk-shake');
    const { id, itens } = await proposto(e, [{ day: dia(1), format: 'foto' }]);
    // O item que ficou no lugar do produto sem foto, depois editado para carrossel: a vaga do produto continua no item.
    await ownerQuery(
      `update liame.content_plan_item
          set pillar = 'comunidade', format = 'carrossel', waiting_product_code = 'SHAKE03', waiting_photo_request = 'O milk-shake de frente, no balcão'
        where id = $1`,
      [itens[0]],
    );
    const d = await detalhe(e, id);
    const r = await enviar(e.cookie, caminho(id, `items/${itens[0]}/back-to-product`), { content_hash: d.content_hash, photo_id: celular });
    expect([r.status, r.body.code]).toEqual([409, 'volta-fora-do-formato']);
    const linha = await ownerQuery<{ pillar: string; format: string; waiting_product_code: string | null; photo_id: string | null }>(
      `select pillar, format, waiting_product_code, photo_id from liame.content_plan_item where id = $1`,
      [itens[0]],
    );
    expect(linha[0]).toEqual({ pillar: 'comunidade', format: 'carrossel', waiting_product_code: 'SHAKE03', photo_id: null });
    expect(await trilha(e, 'plano_conteudo.voltar_ao_produto')).toHaveLength(0);
  }, 120_000);

  it('a troca por alternativa tira da fila a criação do plano que não começou; a que já começou segue e espera a pessoa (ERR-331)', async () => {
    const e = await empresa('Brasa Troca no Teto');
    const { id, itens } = await proposto(e, [
      { day: dia(1), format: 'foto' },
      { day: dia(2), format: 'foto' },
    ]);
    const ALTERNATIVA = {
      pillar: 'comunidade',
      metric: 'salvos',
      photo_id: null,
      photo_to_produce: null,
      idea: 'Quem monta o trio, de perto.',
      cta: null,
      product_code: null,
      date_ref: null,
      why: 'A troca do teste.',
      trial_reel: false,
      checks: [],
    };
    // As duas com a criação que o plano pôs (a cena do item de antes): a primeira ainda na fila, a segunda já criando.
    for (const [n, itemId] of itens.entries()) {
      await ownerQuery(
        `update liame.content_plan_item
            set pillar = 'comunidade', ai_create_by = 'plano', ai_create_kind = 'imagem', ai_create_provider = 'google', ai_create_options = '{}'::jsonb,
                ai_create_source = 'chave', ai_create_status = $2, ai_create_next_at = now() + interval '1 hour', ai_create_request = 'Luzes quentes na bancada',
                alternatives_status = 'pronto', alternatives = $3::jsonb
          where id = $1`,
        [itemId, n === 0 ? 'na_fila' : 'fazendo', JSON.stringify([ALTERNATIVA])],
      );
    }
    // O plano no teto do custo: a fila segura só a criação do plano que não começou (D-PC-79).
    await ownerQuery(`update liame.content_plan set ai_cost_estimate_usd_micros = 333000, ai_cost_cap_usd_micros = 400000, ai_cost_usd_micros = 400000 where id = $1`, [id]);
    for (const itemId of itens) {
      const r = await enviar(e.cookie, caminho(id, `items/${itemId}/swap`), { alternative: 0 });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
    }
    const depois = await ownerQuery<{ status: string; idea: string; ai_create_by: string | null; ai_create_status: string | null; ai_create_next_at: Date | null }>(
      `select status, idea, ai_create_by, ai_create_status, ai_create_next_at from liame.content_plan_item where plan_id = $1 order by position`,
      [id],
    );
    // A que não começou sai da fila, sem gasto: antes, ela ficava na fila sem a marca do plano e escapava do teto.
    expect(depois[0]).toEqual({ status: 'trocado', idea: ALTERNATIVA.idea, ai_create_by: null, ai_create_status: 'deixada', ai_create_next_at: null });
    // A que já começou segue (a reserva dela continua) e, pronta, espera a pessoa.
    expect(depois[1]).toMatchObject({ status: 'trocado', ai_create_by: null, ai_create_status: 'fazendo' });
    expect(depois[1]!.ai_create_next_at).not.toBeNull();
    // Nenhuma criação na fila deste plano ficou sem a marca do plano (a que a fila não seguraria no teto).
    const soltas = await ownerQuery<{ n: number }>(
      `select count(*)::int as n from liame.content_plan_item where plan_id = $1 and ai_create_status = 'na_fila' and ai_create_by is null`,
      [id],
    );
    expect(soltas[0]!.n).toBe(0);
  }, 120_000);

  it('o teto do custo (D-PC-79; PC20, parte 2): no plano em 120% da estimativa, o ajuste que não começou espera e não segura a peça; "Continuar" sobe o teto uma vez', async () => {
    const e = await empresa('Brasa Teto do Custo');
    const f = await foto(e, 'Smash Clássico');
    const { id, itens } = await proposto(e, [{ day: dia(1), format: 'foto', foto: f }]);
    await rotina.abrir(200, escopo(e));
    expect((await item(itens[0]!)).ai_media_status).toBe('na_fila');
    // O plano no teto: gastou US$ 0,40, o teto (a estimativa de US$ 0,333 mais 20%).
    await ownerQuery(`update liame.content_plan set ai_cost_estimate_usd_micros = 333000, ai_cost_cap_usd_micros = 400000, ai_cost_usd_micros = 400000 where id = $1`, [id]);
    expect((await detalhe(e, id)).plan).toMatchObject({ cost_cap: { estimate_usd_micros: 333000, cap_usd_micros: 400000, reached: true } });
    const espera = async () =>
      (await withSystem(database.db, (tx) => tx.execute<{ espera: boolean }>(sql`select ${esperaAIaNaMidia(sql`i`)} as espera from liame.content_plan_item i where i.id = ${itens[0]!}`))).rows[0]!
        .espera;
    // A fila não começa o ajuste (nada vai à IA), e a peça da semana não espera por ele.
    expect(await rotina.executarLote(10, escopo(e))).toEqual([]);
    expect(criativo.doGenerateCalls).toHaveLength(0);
    expect((await item(itens[0]!)).ai_media_status).toBe('na_fila');
    expect(await espera()).toBe(false);

    // "Continuar": o teto que a tela mostrou; o segundo toque não sobe de novo.
    const continuar = (teto: number) => enviar(e.cookie, caminho(id, 'raise-cost-cap'), { cap_usd_micros: teto });
    expect((await continuar(300000)).body.code).toBe('teto-mudou');
    expect((await enviar(e.cookie, caminho(id, 'raise-cost-cap'), { cap_usd_micros: '400000' })).status).toBe(400);
    const r = await continuar(400000);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.plan.cost_cap).toEqual({ estimate_usd_micros: 333000, cap_usd_micros: 700000, reached: false });
    expect((await continuar(400000)).body.code).toBe('teto-mudou');
    expect((await continuar(700000)).body.code).toBe('nao-parou');
    expect(await espera()).toBe(true);
    // A fila anda de novo.
    expect((await rotina.executarLote(10, escopo(e))).map((x) => x.feito.status)).toEqual(['feita']);
    const t = await trilha(e, 'plano_conteudo.continuar_criacao');
    expect(t).toHaveLength(1);
    expect(t[0]!.after).toMatchObject({ cap_before_usd_micros: 400000, cap_usd_micros: 700000, spent_usd_micros: 400000 });
  }, 180_000);

  it('o "Aceitar todos" deixa de fora o item que espera a IA ou a versão nova; o item com os originais não pede a IA', async () => {
    const e = await empresa('Brasa Aceitar Espera');
    const f = [await foto(e, 'Smash Clássico'), await foto(e, 'Batata Rústica'), await foto(e, 'Milk-shake')];
    const { id, itens } = await proposto(e, [
      { day: dia(1), format: 'foto', foto: f[0] },
      { day: dia(2), format: 'foto', foto: f[1] },
      { day: dia(3), format: 'foto', foto: f[2] },
    ]);
    // A peça pronta nos três, sem post de verdade: só o "Aceitar todos" importa aqui.
    const posts = await ownerQuery<{ id: string }>(
      `insert into liame.social_post (id, tenant_id, brand_id, photo_sha256, publish_at, created_by)
       select gen_random_uuid(), $1, $2, $3, now() + interval '3 days', $4 from generate_series(1, 3) returning id`,
      [e.tenantId, e.brandId, 'a'.repeat(64), e.userId],
    );
    for (const [n, itemId] of itens.entries()) await ownerQuery(`update liame.content_plan_item set piece_status = 'pronta', piece_done_at = now(), post_id = $2 where id = $1`, [itemId, posts[n]!.id]);
    await ownerQuery(`update liame.content_plan_item set ai_media_status = 'na_fila', ai_media_next_at = now() + interval '1 hour' where id = $1`, [itens[0]]);
    await ownerQuery(`update liame.content_plan_item set ai_media_status = 'feita', ai_media_candidate_id = $2 where id = $1`, [itens[1], f[2]]);
    await ownerQuery(`update liame.content_plan_item set ai_media_status = 'feita' where id = $1`, [itens[2]]);
    const r = await enviar(e.cookie, caminho(id, 'items/accept-all'));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.items).toEqual([itens[2]]);
  }, 120_000);
});
