import { createHash, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join, resolve } from 'node:path';
import { BrandAiMarkResponse, DmsGraphSituation } from '@liame/contracts';
import { createDatabase, type Database, runMigrations } from '@liame/database';
import { MockLanguageModelV4 } from 'ai/test';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AiGateway } from '../../src/ai/gateway.js';
import { GeradorDeMidia, TAREFA_CRIAR_IMAGEM, TAREFA_CRIAR_IMAGEM_GRAPH, TAREFA_CRIAR_VIDEO, TAREFA_CRIAR_VIDEO_GRAPH } from '../../src/ai/midia-criada/gerador.js';
import { ModelosIa } from '../../src/ai/modelos.js';
import { loadConfig } from '../../src/config.js';
import { diaNoFuso, somarDias } from '../../src/conteudo/pecas.js';
import { DmsGraphService } from '../../src/dms-graph/dms-graph.service.js';
import { FlagService } from '../../src/flags/flag.service.js';
import { gerarChave } from '../../src/connectors/dms/integracao-dms.js';
import { chaveDoSimbolo } from '../../src/fotos/conferencia.js';
import { ARMAZEM_DE_IMAGENS, type ArmazemNaMemoria } from '../../src/imagens/armazem.js';
import type { Montador, PedidoDoSimbolo } from '../../src/video/montador.js';
import { CriarDoZeroService } from '../../src/worker/criar-do-zero.service.js';
import { QuadrosDaCriada } from '../../src/worker/quadros-da-criada.js';
import type { TirarQuadros } from '../../src/worker/quadros-dos-cortes.js';
import { ownerQuery, resetIpRateLimits, startApi, type TestApi } from '../helpers/api.js';
import * as ia from '../helpers/ia.js';
import { ligarFlagDaEmpresa } from '../helpers/meta-de-mentira.js';
import { type EmpresaComCanais, empresaComCanais } from '../helpers/posts-semeados.js';
import { videoDeMentira } from '../helpers/video-de-mentira.js';
import { APP_URL, hasDb, OWNER_URL } from './env.js';

// Criar a imagem e o vídeo do zero pela franquia do DMS Graph, e o símbolo de IA (A7, W15g; D-A7-126 a D-A7-141; P54,
// aprovado em 11/12/2026 com o símbolo do chip; migrations 0203 e 0204, o piloto que publica as rotas do Graph), contra o
// Postgres, com o DMS ID e o Graph de mentira num servidor local e o Criativo e o Compliance simulados (nenhum provedor é
// chamado, nada é gasto). O que se prova:
//   - o clique pede `imagens.criar` e `videos.criar` só com a criação ligada; a situação diz o que a ligação libera;
//   - a gaveta: a opção do Graph sem a chave da empresa, "Liberar" sem a permissão, "Em avaliação" com a rota do Graph em
//     rascunho, como fica quando o modelo do Graph muda (D-A7-134; criar recusado, nada gravado);
//   - a imagem: o Criativo uma vez, o `criar_imagem` com a chave de repetição e a proporção do formato, nada em dólar no
//     `ai_usage` do Graph, a mídia com a fonte e a cópia com o símbolo ao lado do original; tirar e pôr o símbolo não
//     chama o Graph; o padrão de Minha marca vale para a próxima;
//   - as recusas numa lista fechada: a franquia que acabou fica no item (sem nova tentativa); o Graph fora volta à fila e
//     a nova tentativa manda o MESMO pedido com a MESMA chave;
//   - o vídeo por tarefa: a tarefa gravada antes, a consulta a cada 15 s, o MP4 baixado na hora, os quadros, o Compliance
//     e a cópia com o símbolo pelo serviço de montagem; um vídeo por empresa; o prazo de 10 minutos.

type Empresa = EmpresaComCanais;
type Argumentos = Record<string, unknown>;
type Resposta = { dados?: unknown; recusa?: unknown };

const SP = 'America/Sao_Paulo';
const HOJE = diaNoFuso(new Date(), SP);
const dia = (n: number) => somarDias(HOJE, n + 3);
const APLICATIVO = 'aplicativo-do-liame';
const VALOR_DO_APLICATIVO = 'valor-de-teste-do-aplicativo-liame';
const CODIGO = `gph_ac_${'c'.repeat(43)}`;
const NB = 'gemini-nano-banana-2.1';
const OMNI = 'gemini-omni-1.2-flash';
const MIX = { reels: 1, carrossel: 1, foto: 4, story: 2 };
const FUNCOES = ['plano_conteudo', 'ia', 'criacao_ia', 'fotos', 'dms_graph_fotos'] as const;
const CRIAR = { decisao: 'criar', pedido: 'Mesa de madeira clara com galhos de pinheiro e luzes desfocadas ao fundo, foto realista.', explicacao: 'Um fundo de Natal com luzes douradas.' };
const LIMPA = { comida_ou_bebida: false, pessoa: false, texto: '', marca: '', explicacao: 'Madeira e luzes, sem comida, pessoa ou texto.' };

/** Um CNPJ montado na hora, com os dígitos certos (o repositório é público: nada com forma de documento real). */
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

describe.skipIf(!hasDb)('criar pela franquia do DMS Graph e o símbolo de IA (A7, W15g)', () => {
  let api: TestApi;
  let database: Database;
  let armazem: ArmazemNaMemoria;
  let rotina: CriarDoZeroService;
  let quadros: QuadrosDaCriada;
  let servidor: Server;
  let base = '';
  const anterior: Record<string, string | undefined> = {};

  // O DMS ID e o Graph de mentira: o que o clique pediu, as permissões que a ligação recebe e cada chamada às ferramentas.
  let pedidosDoClique: string[] = [];
  let permissoesDaLigacao: string[] = [];
  let chamadas: Array<{ nome: string; args: Argumentos }> = [];
  let criarImagem: (a: Argumentos) => Promise<Resposta>;
  let criarVideo: (a: Argumentos) => Promise<Resposta>;
  let consultar: (a: Argumentos) => Promise<Resposta>;
  let arquivo: Buffer = Buffer.alloc(0);
  const doGraph = (nome: string) => chamadas.filter((c) => c.nome === nome);

  /** Cada imagem sai de uma cor (a mesma imagem duas vezes na marca é recusada pelo índice das repetidas). */
  let cor = 0;
  const jpeg = (largura = 1024, altura = 1024): Promise<Buffer> => {
    cor += 1;
    return sharp({ create: { width: largura, height: altura, channels: 3, background: { r: (cor * 37) % 256, g: (cor * 91) % 256, b: (cor * 53) % 256 } } })
      .jpeg({ quality: 80 })
      .toBuffer();
  };
  const imagemBoa = async (): Promise<Resposta> => ({ dados: { tipoArquivo: 'imagem', mimeType: 'image/jpeg', imagemBase64: (await jpeg()).toString('base64'), franquia: { mes: '2026-12', usados: 3, total: 30 } } });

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
  const tirar: TirarQuadros = async (_arquivo, o) =>
    Promise.all(Array.from({ length: o.quantos }, async (_, n) => ({ tempoMs: n * 1000, jpeg: new Uint8Array(await jpeg(432, 768)) })));
  /** A cópia com o símbolo do serviço de montagem (o Remotion fica fora do teste): o pedido fica anotado. */
  const simbolos: PedidoDoSimbolo[] = [];
  const montador = {
    montar: async () => {
      throw new Error('não monta vídeo neste teste');
    },
    porOSimbolo: async (p: PedidoDoSimbolo, pasta: string) => {
      simbolos.push(p);
      const saida = join(pasta, 'com-simbolo.mp4');
      await writeFile(saida, Buffer.concat([arquivo, Buffer.from('com o simbolo')]));
      return saida;
    },
  } as unknown as Montador;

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
        const responder = async () => {
          // O DMS ID de mentira emite o token com o `scope` pedido (como o de verdade: só o que se pede vai no token).
          if (url === '/dmsid/oidc/token') {
            const escopo = new URLSearchParams(Buffer.concat(partes).toString('utf8')).get('scope') ?? '';
            return json(200, { access_token: `token-do-dms-id.${escopo.split(' ').filter(Boolean).join(',')}`, expires_in: 3600 });
          }
          if (url === '/v1/dms-id/autorizacao/pedido') {
            const corpo = Buffer.concat(partes).toString('utf8');
            pedidosDoClique.push(corpo);
            // Como o Graph de verdade (`clique.mjs`, `pedir`): o token tem de trazer TODAS as permissões do pedido; o que
            // falta volta em 403 `insufficient_scope`, todas de uma vez.
            const noToken = (req.headers.authorization ?? '').replace(/^Bearer token-do-dms-id\./, '').split(',');
            const faltam = String((JSON.parse(corpo) as { scope?: unknown }).scope ?? '')
              .split(' ')
              .filter((p) => p !== '' && !noToken.includes(p));
            if (faltam.length) {
              res.writeHead(403, { 'content-type': 'application/problem+json', 'www-authenticate': `Bearer error="insufficient_scope", scope="${faltam.join(' ')}"` });
              res.end(JSON.stringify({ type: 'permissao-faltando', title: 'Permissão faltando', status: 403 }));
              return;
            }
            return json(201, { request_uri: `urn:ietf:params:oauth:request_uri:gph_${'n'.repeat(43)}`, expires_in: 600, authorization_endpoint: `${base}/autorizar` });
          }
          if (url === '/v1/dms-id/autorizacao/token') {
            const ligacao = gerarChave('lg', 'graph').chave;
            return json(200, { ligacao, prefixo: ligacao.slice(0, 18), conta_id: 'conta-graph', conta_nome: 'Brasa no Graph', permissoes: permissoesDaLigacao });
          }
          if (url === '/v1/dms-id/ligacao') return json(200, { ok: true });
          if (url.startsWith('/v1/arquivos/')) {
            res.writeHead(200, { 'content-type': 'video/mp4', 'content-length': String(arquivo.length) });
            res.end(arquivo);
            return;
          }
          if (url === '/mcp') {
            const p = JSON.parse(Buffer.concat(partes).toString('utf8')) as { id: number; params: { name: string; arguments: Argumentos } };
            const nome = p.params.name;
            chamadas.push({ nome, args: p.params.arguments });
            const r: Resposta =
              nome === 'capacidades'
                ? { dados: { franquias: { imagem: { mes: '2026-12', usados: 2, total: 30 }, video_ia: { mes: '2026-12', usados: 0, total: 60 } } } }
                : nome === 'criar_imagem'
                  ? await criarImagem(p.params.arguments)
                  : nome === 'criar_video'
                    ? await criarVideo(p.params.arguments)
                    : nome === 'consultar_criacao'
                      ? await consultar(p.params.arguments)
                      : { recusa: { codigo: 'parametro-invalido' } };
            if (r.recusa) return json(200, { jsonrpc: '2.0', id: p.id, result: { isError: true, content: [{ type: 'text', text: 'recusado' }], structuredContent: r.recusa } });
            return json(200, { jsonrpc: '2.0', id: p.id, result: { content: [{ type: 'text', text: '{}' }], structuredContent: r.dados } });
          }
          return json(404, { detail: 'rota inesperada' });
        };
        responder().catch(() => json(500, { detail: 'erro no Graph de mentira' }));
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
    const modelos = new ia.ModelosDeTeste(loadConfig());
    api.app.get(ModelosIa).modelo = (provider, model) => modelos.modelo(provider, model);
    await ia.rotaCompartilhada(modelos, 'criativo_criar', criativo);
    await ia.rotaCompartilhada(modelos, 'compliance_criada', compliance);
    rotina = new CriarDoZeroService(database, armazem, api.app.get(AiGateway), api.app.get(FlagService), api.app.get(GeradorDeMidia), api.app.get(DmsGraphService));
    quadros = new QuadrosDaCriada(database, armazem, tirar, montador);
    await desativarAsRotas();
  }, 120_000);

  beforeEach(async () => {
    await resetIpRateLimits();
    pedidosDoClique = [];
    permissoesDaLigacao = ['imagens.editar', 'imagens.criar', 'videos.criar'];
    chamadas = [];
    criarImagem = imagemBoa;
    criarVideo = async () => ({ recusa: { codigo: 'parametro-invalido' } });
    consultar = async () => ({ dados: { situacao: 'processando' } });
    receita = CRIAR;
    conferencia = LIMPA;
    simbolos.length = 0;
    criativo.doGenerateCalls.length = 0;
    compliance.doGenerateCalls.length = 0;
  });

  afterAll(async () => {
    await limparAsRotas();
    await api?.close();
    await database?.close();
    await new Promise((pronto) => servidor?.close(pronto));
    for (const [nome, valor] of Object.entries(anterior)) {
      if (valor === undefined) delete process.env[nome];
      else process.env[nome] = valor;
    }
  });

  // ---------------------------------------------------------------- ajudantes

  /**
   * As rotas de teste do Graph saem, e a da distribuição (a versão 2 da 0204, ativa no banco novo) sai do caminho: a tarefa
   * fica sem rota valendo. As outras suítes não usam as tarefas do Graph.
   */
  async function limparAsRotas(): Promise<void> {
    await ownerQuery(`delete from liame.ai_model_route where task in ($1, $2) and created_by = 'testes'`, [TAREFA_CRIAR_IMAGEM_GRAPH, TAREFA_CRIAR_VIDEO_GRAPH]);
    for (const task of [TAREFA_CRIAR_IMAGEM_GRAPH, TAREFA_CRIAR_VIDEO_GRAPH]) await ia.aposentarRotaDaDistribuicao(task);
  }
  /** O Graph "Em avaliação": a rota de cada tarefa em rascunho, como fica quando o modelo do Graph muda (D-A7-134). */
  async function desativarAsRotas(): Promise<void> {
    await limparAsRotas();
    await ownerQuery(
      `insert into liame.ai_model_route (id, task, version, status, purpose, provider, model, effort, max_output_tokens, timeout_ms, max_cost_usd_micros, fallback, created_by, deployed_at)
       values (gen_random_uuid(), $1, 4, 'rascunho', 'imagem', 'dms_graph', $3, null, 8000, 75000, 1, '[]'::jsonb, 'testes', null),
              (gen_random_uuid(), $2, 4, 'rascunho', 'video', 'dms_graph', $4, null, 8000, 600000, 1, '[]'::jsonb, 'testes', null)`,
      [TAREFA_CRIAR_IMAGEM_GRAPH, TAREFA_CRIAR_VIDEO_GRAPH, NB, OMNI],
    );
  }
  /** As rotas do Graph valendo, como a 0204 as publica (finalidade `analise`, como na W15d). */
  async function ativarAsRotas(): Promise<void> {
    await limparAsRotas();
    await ownerQuery(
      `insert into liame.ai_model_route (id, task, version, status, purpose, provider, model, effort, max_output_tokens, timeout_ms, max_cost_usd_micros, fallback, created_by, deployed_at)
       values (gen_random_uuid(), $1, 3, 'ativa', 'analise', 'dms_graph', $3, null, 8000, 75000, 1, '[]'::jsonb, 'testes', now()),
              (gen_random_uuid(), $2, 3, 'ativa', 'analise', 'dms_graph', $4, null, 8000, 600000, 1, '[]'::jsonb, 'testes', now())`,
      [TAREFA_CRIAR_IMAGEM_GRAPH, TAREFA_CRIAR_VIDEO_GRAPH, NB, OMNI],
    );
  }

  async function empresa(nome: string, funcoes: readonly string[] = FUNCOES): Promise<Empresa> {
    const e = await empresaComCanais(api, nome);
    await ownerQuery(`update liame.organization set timezone = $2, cnpj = $3 where id = $1`, [e.tenantId, SP, cnpjDeTeste()]);
    for (const f of funcoes) await ligarFlagDaEmpresa(api, f as Parameters<typeof ligarFlagDaEmpresa>[1], e.tenantId, true);
    return e;
  }

  /** O clique inteiro: o pedido ao DMS ID, a volta com o código e a ligação com as permissões de `permissoesDaLigacao`. */
  async function conectar(e: Empresa): Promise<void> {
    const r = await api.call('POST', '/v1/dms-graph/authorize', { cookie: e.cookie });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const estado = randomUUID().replace(/-/g, '').padEnd(43, 'a').slice(0, 43);
    await ownerQuery(
      `update liame.dms_graph_request set state_hash = $2
        where id = (select id from liame.dms_graph_request where tenant_id = $1 and used_at is null order by created_at desc limit 1)`,
      [e.tenantId, createHash('sha256').update(estado, 'utf8').digest('hex')],
    );
    const v = await api.call('POST', '/v1/dms-graph/callback', { cookie: e.cookie, body: { code: CODIGO, state: estado, iss: base } });
    expect(v.status, JSON.stringify(v.body)).toBe(200);
  }

  type ItemDoTeste = { format: 'foto' | 'story' | 'reels' | 'carrossel' };
  async function proposto(e: Empresa, itens: ItemDoTeste[]): Promise<{ id: string; itens: string[] }> {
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
         values ($1, $2, $3, $4, $5::date, '18:00'::time, $6, 'data', 'alcance', null, $7::jsonb, null, $8, 'A data pede alcance.', 'proposto', '[]'::jsonb)`,
        [itemId, e.tenantId, id, n, dia(n + 1), i.format, JSON.stringify({ what: 'Um fundo para a data', format: i.format, due: dia(n) }), `A arte do Natal ${n}`],
      );
    }
    return { id, itens: ids };
  }

  type LinhaDoItem = {
    photo_id: string | null;
    ai_create_status: string | null;
    ai_create_reason: string | null;
    ai_create_media_id: string | null;
    ai_create_source: string | null;
    ai_create_prompt: string | null;
    ai_create_graph_task: string | null;
    ai_create_graph_at: Date | null;
    ai_create_cost_usd_micros: string;
  };
  const item = async (itemId: string) =>
    (
      await ownerQuery<LinhaDoItem>(
        `select photo_id, ai_create_status, ai_create_reason, ai_create_media_id, ai_create_source, ai_create_prompt, ai_create_graph_task::text as ai_create_graph_task,
                ai_create_graph_at, ai_create_cost_usd_micros::text as ai_create_cost_usd_micros
           from liame.content_plan_item where id = $1`,
        [itemId],
      )
    )[0]!;
  type LinhaDaMidia = { kind: string; status: string; object_key: string; ai_created_source: string; ai_created_provider: string; ai_created_model: string; ai_created_cost_usd_micros: string; ai_mark: boolean; ai_mark_key: string | null; ai_mark_bytes: string | null };
  const midia = async (id: string) =>
    (
      await ownerQuery<LinhaDaMidia>(
        `select kind, status, object_key, ai_created_source, ai_created_provider, ai_created_model, ai_created_cost_usd_micros::text as ai_created_cost_usd_micros,
                ai_mark, ai_mark_key, ai_mark_bytes::text as ai_mark_bytes
           from liame.brand_photo where id = $1`,
        [id],
      )
    )[0]!;
  const escopo = (e: Empresa) => ({ tenantIds: [e.tenantId] });
  const rodar = (e: Empresa, agora = new Date()) => rotina.executarLote(10, escopo(e), agora);
  const caminho = (planId: string, itemId: string, resto = '') => `/v1/content/plans/${planId}/items/${itemId}/media-create${resto}`;
  const hash = async (e: Empresa, planId: string) => {
    const r = await api.call('GET', `/v1/content/plans/${planId}`, { cookie: e.cookie });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return (r.body as { content_hash: string }).content_hash;
  };
  const opcoes = async (e: Empresa, planId: string, itemId: string) => {
    const r = await api.call('GET', caminho(planId, itemId), { cookie: e.cookie });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body as Record<string, unknown> & { options: unknown[]; graph: Record<string, unknown> | null; mark_default: boolean; preview?: Record<string, unknown> };
  };
  type Pedido = { kind?: 'imagem' | 'video'; source?: 'graph' | 'chave'; size?: '1K' | '2K' | null; seconds?: number | null; key?: string };
  const pedir = async (e: Empresa, planId: string, itemId: string, p: Pedido = {}) => {
    const video = (p.kind ?? 'imagem') === 'video';
    const corpo = {
      content_hash: await hash(e, planId),
      kind: p.kind ?? 'imagem',
      provider: 'google',
      source: p.source ?? 'graph',
      size: p.size === undefined ? (video ? null : '1K') : p.size,
      seconds: p.seconds === undefined ? (video ? 8 : null) : p.seconds,
      prompt: 'luzes douradas e galhos de pinheiro',
      key: p.key ?? randomUUID(),
    };
    return api.call('POST', caminho(planId, itemId), { cookie: e.cookie, body: corpo });
  };
  const simbolo = async (e: Empresa, planId: string, itemId: string, mark: boolean) =>
    api.call('PUT', caminho(planId, itemId, '/mark'), { cookie: e.cookie, body: { content_hash: await hash(e, planId), mark } });
  const usosDoGraph = (e: Empresa) =>
    ownerQuery<{ task: string }>(`select task from liame.ai_usage where tenant_id = $1 and task in ($2, $3, $4, $5)`, [e.tenantId, TAREFA_CRIAR_IMAGEM, TAREFA_CRIAR_VIDEO, TAREFA_CRIAR_IMAGEM_GRAPH, TAREFA_CRIAR_VIDEO_GRAPH]);

  // ---------------------------------------------------------------- o clique, a situação e a gaveta

  it('o clique pede a criação só com a função ligada; a situação diz o que a ligação libera; a gaveta mostra a opção do Graph', async () => {
    await desativarAsRotas();
    // Sem a criação ligada: o clique pede só a edição, e a situação não oferece criar.
    const sem = await empresa('Brasa Graph Sem Criacao', ['plano_conteudo', 'ia', 'fotos', 'dms_graph_fotos']);
    permissoesDaLigacao = ['imagens.editar'];
    await conectar(sem);
    expect(decodeURIComponent(pedidosDoClique[0]!)).not.toContain('imagens.criar');
    const s0 = DmsGraphSituation.parse((await api.call('GET', '/v1/dms-graph', { cookie: sem.cookie })).body);
    expect(s0.create).toMatchObject({ offered: false, image: false, video: false });

    // Com a criação ligada: o clique pede as duas permissões; a ligação sem elas mostra "Liberar".
    const e = await empresa('Brasa Graph Criar');
    const { id, itens } = await proposto(e, [{ format: 'foto' }, { format: 'reels' }]);
    // Sem conexão: a gaveta mostra a opção do Graph com o motivo (a chave da empresa não está ligada: nenhuma opção dela).
    let o = await opcoes(e, id, itens[0]!);
    expect(o).toMatchObject({ state: 'pronto', options: [], graph: { model: NB, available: false, reason: 'em_avaliacao', can_release: true }, mark_default: true });
    permissoesDaLigacao = ['imagens.editar'];
    await conectar(e);
    expect(pedidosDoClique.at(-1)).toContain('imagens.editar imagens.criar videos.criar');
    const s1 = DmsGraphSituation.parse((await api.call('GET', '/v1/dms-graph', { cookie: e.cookie })).body);
    expect(s1.create).toMatchObject({ offered: true, image: false, video: false, video_quota: { used: 0, total: 60 } });
    expect(s1.create?.resets_on).toMatch(/^\d{4}-\d{2}-01$/);
    await ativarAsRotas();
    o = await opcoes(e, id, itens[0]!);
    expect(o.graph).toEqual({ model: NB, available: false, reason: 'sem_permissao', can_release: true });
    expect((await pedir(e, id, itens[0]!)).body.code).toBe('graph-sem-permissao');

    // "Liberar criar imagem e vídeo": o clique de novo, com as permissões marcadas na página do Graph.
    permissoesDaLigacao = ['imagens.editar', 'imagens.criar', 'videos.criar'];
    await conectar(e);
    const s2 = DmsGraphSituation.parse((await api.call('GET', '/v1/dms-graph', { cookie: e.cookie })).body);
    expect(s2.create).toMatchObject({ offered: true, image: true, video: true });
    expect((await opcoes(e, id, itens[0]!)).graph).toEqual({ model: NB, available: true, reason: null, can_release: true });
    expect((await opcoes(e, id, itens[1]!)).graph).toEqual({ model: OMNI, available: true, reason: null, can_release: true });

    // Com a rota do Graph em rascunho (o modelo do Graph mudou): "Em avaliação", e criar é recusado sem gravar nada.
    await desativarAsRotas();
    expect((await opcoes(e, id, itens[0]!)).graph).toMatchObject({ available: false, reason: 'em_avaliacao' });
    const r = await pedir(e, id, itens[0]!);
    expect(r.status).toBe(409);
    expect(r.body.code).toBe('em-avaliacao');
    expect(await item(itens[0]!)).toMatchObject({ ai_create_status: null, ai_create_source: null });
    // Pela chave (que a empresa não ligou), a recusa é a da W15d.
    expect((await pedir(e, id, itens[0]!, { source: 'chave' })).body.code).toBe('chave-ia-desligada');
    expect(doGraph('criar_imagem')).toEqual([]);
  }, 120_000);

  // ---------------------------------------------------------------- a imagem

  it('a imagem pelo Graph: o Criativo, o criar_imagem com a chave e a proporção, nada em dólar do Graph, a fonte e o símbolo; tirar e pôr não chama o Graph', async () => {
    await ativarAsRotas();
    const e = await empresa('Brasa Graph Imagem');
    await conectar(e);
    const { id, itens } = await proposto(e, [{ format: 'story' }]);
    const r = await pedir(e, id, itens[0]!, { size: '2K' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(await item(itens[0]!)).toMatchObject({ ai_create_status: 'na_fila', ai_create_source: 'graph', ai_create_prompt: null });

    expect((await rodar(e)).map((f) => f.feito)).toEqual([{ status: 'feita' }]);
    // O Criativo uma vez; o pedido que foi ao Graph é o dele, com a proporção do Story e o tamanho pedido.
    expect(criativo.doGenerateCalls).toHaveLength(1);
    const [chamada] = doGraph('criar_imagem');
    expect(chamada!.args).toMatchObject({ proporcao: '9:16', tamanho: '2K' });
    expect(String(chamada!.args.descricao).startsWith(CRIAR.pedido)).toBe(true);
    expect(String(chamada!.args.chaveIdempotencia)).toMatch(/^dms_[0-9a-f]{48}$/);
    const l = await item(itens[0]!);
    expect(l).toMatchObject({ ai_create_status: 'feita', ai_create_reason: null, ai_create_source: 'graph', ai_create_prompt: String(chamada!.args.descricao) });
    // O Graph não entra em dólar: nenhum uso das tarefas do gerador; o custo do item é só o do Criativo e do Compliance.
    expect(await usosDoGraph(e)).toEqual([]);
    expect(compliance.doGenerateCalls).toHaveLength(1);

    // A mídia: a fonte, o modelo da rota, custo zero, o símbolo ligado (o padrão) e a cópia com ele AO LADO do original.
    const m = await midia(l.ai_create_media_id!);
    expect(m).toMatchObject({ kind: 'foto_produto', status: 'pronta', ai_created_source: 'graph', ai_created_provider: 'google', ai_created_model: NB, ai_created_cost_usd_micros: '0', ai_mark: true });
    expect(m.ai_mark_key).toBe(chaveDoSimbolo(m.object_key));
    const copia = armazem.objetos.get(m.ai_mark_key!)!;
    const original = armazem.objetos.get(m.object_key)!;
    expect(Number(m.ai_mark_bytes)).toBe(copia.length);
    expect(copia.equals(original)).toBe(false);
    expect((await sharp(copia).metadata()).width).toBe((await sharp(original).metadata()).width);
    // A prévia mostra a cópia que sai.
    const o = await opcoes(e, id, itens[0]!);
    expect(o.preview).toMatchObject({ media_id: l.ai_create_media_id, mark: true, source: 'graph' });

    // Tirar e pôr o símbolo: só troca qual cópia sai; o Graph não é chamado de novo.
    const antes = chamadas.length;
    const tirou = await simbolo(e, id, itens[0]!, false);
    expect(tirou.status, JSON.stringify(tirou.body)).toBe(200);
    expect((await midia(l.ai_create_media_id!)).ai_mark).toBe(false);
    expect((await opcoes(e, id, itens[0]!)).preview).toMatchObject({ mark: false });
    expect((await simbolo(e, id, itens[0]!, true)).status).toBe(200);
    expect((await midia(l.ai_create_media_id!)).ai_mark).toBe(true);
    expect(chamadas.length).toBe(antes);
    const trilha = await ownerQuery<{ after: Record<string, unknown> }>(`select "after" from liame.audit_event where tenant_id = $1 and action = 'plano_conteudo.simbolo_de_ia' order by chain_seq`, [e.tenantId]);
    expect(trilha.map((t) => t.after.mark)).toEqual([false, true]);

    // "Usar esta imagem": a mídia entra no item e não muda mais (V74; ERR-326): a gaveta só mostra o símbolo enquanto ela
    // espera a escolha, e o servidor recusa o mesmo.
    const usar = await api.call('POST', caminho(id, itens[0]!, '/choice'), { cookie: e.cookie, body: { content_hash: await hash(e, id), keep: 'new' } });
    expect(usar.status, JSON.stringify(usar.body)).toBe(200);
    const depois = await simbolo(e, id, itens[0]!, false);
    expect(depois.status, JSON.stringify(depois.body)).toBe(409);
    expect(depois.body.code).toBe('sem-midia-criada');
    expect((await midia(l.ai_create_media_id!)).ai_mark).toBe(true);
  }, 120_000);

  it('o carrossel que o plano pôs pelo Graph (ERR-318; D-PC-87): o fundo dos cartões vai em 1:1, não em pé, e entra sozinho no item', async () => {
    await ativarAsRotas();
    const e = await empresa('Brasa Graph Carrossel');
    await conectar(e);
    const { id, itens } = await proposto(e, [{ format: 'carrossel' }]);
    // A fila como o worker do plano grava pela fonte do Graph (`naFilaDaCriacao`).
    await ownerQuery(
      `update liame.content_plan_item
          set ai_create_by = 'plano', ai_create_status = 'na_fila', ai_create_kind = 'imagem', ai_create_provider = 'google', ai_create_source = 'graph',
              ai_create_options = '{"size": "1K", "seconds": null}'::jsonb, ai_create_request = 'Mesa de madeira com luzes douradas',
              ai_create_request_key = gen_random_uuid(), ai_create_requests = 1, ai_create_next_at = now()
        where plan_id = $1`,
      [id],
    );
    expect((await rodar(e)).map((f) => f.feito)).toEqual([{ status: 'feita' }]);
    const [chamada] = doGraph('criar_imagem');
    expect(chamada!.args).toMatchObject({ proporcao: '1:1', tamanho: '1K' });
    const l = await item(itens[0]!);
    expect(l).toMatchObject({ ai_create_status: 'usada', ai_create_reason: null, ai_create_source: 'graph', photo_id: l.ai_create_media_id });
    expect(l.photo_id).not.toBeNull();
    // O símbolo do fundo segue o padrão de Minha marca (Termos 6.7): a gaveta não o mostra no carrossel, e o servidor recusa
    // a troca, também com o fundo esperando a escolha, como no item mudado no meio (ERR-326).
    const marca = (await midia(l.ai_create_media_id!)).ai_mark;
    expect((await simbolo(e, id, itens[0]!, !marca)).body.code).toBe('sem-midia-criada');
    await ownerQuery(`update liame.content_plan_item set ai_create_status = 'feita', photo_id = null where id = $1`, [itens[0]!]);
    expect((await simbolo(e, id, itens[0]!, !marca)).body.code).toBe('sem-midia-criada');
    expect((await midia(l.ai_create_media_id!)).ai_mark).toBe(marca);
    // O carrossel não tem "Usar esta imagem" nem "Deixar de lado" (ERR-328): a escolha recusa nos dois sentidos, e o fundo
    // esperando fica guardado, sem entrar no item e sem sair do Liame.
    for (const keep of ['new', 'previous'] as const) {
      const r = await api.call('POST', caminho(id, itens[0]!, '/choice'), { cookie: e.cookie, body: { content_hash: await hash(e, id), keep } });
      expect([r.status, r.body.code], keep).toEqual([409, 'sem-midia-criada']);
    }
    expect(await item(itens[0]!)).toMatchObject({ ai_create_status: 'feita', photo_id: null, ai_create_media_id: l.ai_create_media_id });
    const [guardado] = await ownerQuery<{ removed_at: Date | null }>(`select removed_at from liame.brand_photo where id = $1`, [l.ai_create_media_id]);
    expect(guardado!.removed_at).toBeNull();
  }, 120_000);

  it('a porta da gaveta vale nas rotas (ERR-328): o item trocado por um produto e a criação desligada recusam o símbolo e a escolha, sem mudar nada', async () => {
    await ativarAsRotas();
    const e = await empresa('Brasa Graph Porta');
    await conectar(e);
    const { id, itens } = await proposto(e, [{ format: 'foto' }, { format: 'story' }]);
    for (const itemId of itens) expect((await pedir(e, id, itemId)).status).toBe(200);
    expect((await rodar(e)).map((f) => f.feito.status)).toEqual(['feita', 'feita']);
    const escolha = async (itemId: string, keep: 'new' | 'previous') =>
      api.call('POST', caminho(id, itemId, '/choice'), { cookie: e.cookie, body: { content_hash: await hash(e, id), keep } });
    const removida = async (midiaId: string) =>
      (await ownerQuery<{ removed_at: Date | null }>(`select removed_at from liame.brand_photo where id = $1`, [midiaId]))[0]!.removed_at;
    const recusas = async (itemId: string, mark: boolean) => [
      (await simbolo(e, id, itemId, mark)).body.code,
      (await escolha(itemId, 'new')).body.code,
      (await escolha(itemId, 'previous')).body.code,
    ];

    // O item trocado por um produto (L1: o produto vem da foto real): a mídia que esperava não serve mais ao item.
    const m0 = (await item(itens[0]!)).ai_create_media_id!;
    const marca0 = (await midia(m0)).ai_mark;
    await ownerQuery(`update liame.content_plan_item set product_code = 'SMASH1', pillar = 'produto', status = 'trocado' where id = $1`, [itens[0]!]);
    expect(await recusas(itens[0]!, !marca0)).toEqual(['sem-midia-criada', 'sem-midia-criada', 'sem-midia-criada']);
    expect(await item(itens[0]!)).toMatchObject({ ai_create_status: 'feita', photo_id: null, ai_create_media_id: m0 });
    expect((await midia(m0)).ai_mark).toBe(marca0);
    expect(await removida(m0)).toBeNull();

    // A criação desligada (sem a chave e com o Graph desligado): a gaveta mostra "desligada", e as rotas recusam o mesmo.
    await ligarFlagDaEmpresa(api, 'dms_graph_fotos', e.tenantId, false);
    expect(await opcoes(e, id, itens[1]!)).toMatchObject({ state: 'desligada', reason: 'chave_ia' });
    const m1 = (await item(itens[1]!)).ai_create_media_id!;
    const marca1 = (await midia(m1)).ai_mark;
    expect(await recusas(itens[1]!, !marca1)).toEqual(['sem-midia-criada', 'sem-midia-criada', 'sem-midia-criada']);
    expect(await item(itens[1]!)).toMatchObject({ ai_create_status: 'feita', photo_id: null, ai_create_media_id: m1 });
    expect((await midia(m1)).ai_mark).toBe(marca1);
    expect(await removida(m1)).toBeNull();
  }, 120_000);

  it('Minha marca: o padrão do símbolo vale para a próxima criação; outra empresa não lê nem muda', async () => {
    await ativarAsRotas();
    const e = await empresa('Brasa Graph Padrao');
    await conectar(e);
    const lido = await api.call('GET', `/v1/brands/ai-mark?brand_id=${e.brandId}`, { cookie: e.cookie });
    expect(lido.status, JSON.stringify(lido.body)).toBe(200);
    expect(BrandAiMarkResponse.parse(lido.body)).toEqual({ brand_id: e.brandId, enabled: true, can_edit: true, offered: true });
    const mudou = await api.call('PUT', '/v1/brands/ai-mark', { cookie: e.cookie, body: { brand_id: e.brandId, enabled: false } });
    expect(mudou.status, JSON.stringify(mudou.body)).toBe(200);
    expect(mudou.body).toMatchObject({ enabled: false });
    const { id, itens } = await proposto(e, [{ format: 'foto' }]);
    expect((await opcoes(e, id, itens[0]!)).mark_default).toBe(false);
    expect((await pedir(e, id, itens[0]!)).status).toBe(200);
    expect((await rodar(e)).map((f) => f.feito.status)).toEqual(['feita']);
    const m = await midia((await item(itens[0]!)).ai_create_media_id!);
    // Sem o símbolo por padrão, mas com a cópia guardada: pôr depois não cria de novo.
    expect(m).toMatchObject({ ai_mark: false });
    expect(m.ai_mark_key).not.toBeNull();
    const auditoria = await ownerQuery<{ after: Record<string, unknown> }>(`select "after" from liame.audit_event where tenant_id = $1 and action = 'marca.simbolo_de_ia'`, [e.tenantId]);
    expect(auditoria).toHaveLength(1);

    const outra = await empresa('Brasa Graph Padrao Outra', ['plano_conteudo']);
    // Sem a criação com IA ligada, o ajuste não vale para nada: a resposta diz, e a tela não mostra.
    const daOutra = await api.call('GET', `/v1/brands/ai-mark?brand_id=${outra.brandId}`, { cookie: outra.cookie });
    expect(daOutra.status, JSON.stringify(daOutra.body)).toBe(200);
    expect(daOutra.body).toMatchObject({ enabled: true, offered: false });
    expect((await api.call('GET', `/v1/brands/ai-mark?brand_id=${e.brandId}`, { cookie: outra.cookie })).status).toBe(404);
    expect((await api.call('PUT', '/v1/brands/ai-mark', { cookie: outra.cookie, body: { brand_id: e.brandId, enabled: true } })).status).toBe(404);
    expect((await ownerQuery<{ v: boolean }>(`select ai_mark_default as v from liame.brand where id = $1`, [e.brandId]))[0]!.v).toBe(false);
  }, 120_000);

  // ---------------------------------------------------------------- as recusas

  it('as recusas do Graph: a franquia que acabou fica no item sem nova tentativa; o Graph fora volta à fila com o MESMO pedido e a MESMA chave', async () => {
    await ativarAsRotas();
    const e = await empresa('Brasa Graph Recusas');
    await conectar(e);
    const { id, itens } = await proposto(e, [{ format: 'foto' }, { format: 'foto' }]);

    criarImagem = async () => ({ recusa: { codigo: 'limite-de-chamadas', limite: 'franquia_imagem', franquia: { usados: 30, total: 30 } } });
    expect((await pedir(e, id, itens[0]!)).status).toBe(200);
    expect((await rodar(e)).map((f) => f.feito)).toEqual([{ status: 'falhou', motivo: 'franquia_acabou' }]);
    expect(await item(itens[0]!)).toMatchObject({ ai_create_status: 'falhou', ai_create_reason: 'franquia_acabou', ai_create_media_id: null });
    expect(await rodar(e)).toEqual([]);
    expect(doGraph('criar_imagem')).toHaveLength(1);

    // O Graph fora do ar: volta à fila; a nova tentativa manda o mesmo pedido com a mesma chave (o Criativo não escreve de novo).
    criarImagem = async () => ({ recusa: { codigo: 'algo-que-o-liame-nao-conhece' } });
    expect((await pedir(e, id, itens[1]!)).status).toBe(200);
    expect((await rodar(e)).map((f) => f.feito)).toEqual([{ status: 'de_novo', motivo: 'graph_fora' }]);
    const l = await item(itens[1]!);
    expect(l).toMatchObject({ ai_create_status: 'na_fila', ai_create_reason: 'graph_fora' });
    criarImagem = imagemBoa;
    // A nova tentativa espera 10 minutos (a mesma espera da criação pela chave): antes disso, nada sai.
    expect(await rodar(e, new Date(Date.now() + 5 * 60_000))).toEqual([]);
    expect((await rodar(e, new Date(Date.now() + 11 * 60_000))).map((f) => f.feito)).toEqual([{ status: 'feita' }]);
    const [primeira, segunda] = doGraph('criar_imagem').slice(1);
    expect(segunda!.args.chaveIdempotencia).toBe(primeira!.args.chaveIdempotencia);
    expect(segunda!.args.descricao).toBe(primeira!.args.descricao);
    expect(criativo.doGenerateCalls).toHaveLength(2);
  }, 120_000);

  // ---------------------------------------------------------------- o vídeo

  it('o vídeo pelo Graph: a tarefa antes, a consulta a cada 15 s, o MP4 baixado, os quadros, o Compliance e a cópia com o símbolo', async () => {
    await ativarAsRotas();
    const e = await empresa('Brasa Graph Video');
    await conectar(e);
    const { id, itens } = await proposto(e, [{ format: 'reels' }, { format: 'reels' }]);
    const tarefa = randomUUID();
    arquivo = videoDeMentira({ segundos: 8, largura: 720, altura: 1280 });
    criarVideo = async () => ({ dados: { tarefa, situacao: 'processando' } });
    expect((await pedir(e, id, itens[0]!, { kind: 'video', seconds: 8 })).status).toBe(200);
    const t0 = new Date();
    expect((await rodar(e, t0)).map((f) => f.feito)).toEqual([{ status: 'esperando' }]);
    const [pediu] = doGraph('criar_video');
    expect(pediu!.args).toMatchObject({ duracaoSegundos: 8, proporcao: '9:16' });
    expect((await item(itens[0]!)).ai_create_graph_task).toBe(tarefa);

    // O outro vídeo da empresa espera a vez (sem chamar o Graph, sem contar tentativa).
    expect((await pedir(e, id, itens[1]!, { kind: 'video', seconds: 4 })).status).toBe(200);
    // Antes dos 15 s, o primeiro não é consultado; o segundo espera a vez.
    expect((await rodar(e, new Date(t0.getTime() + 10_000))).map((f) => f.feito)).toEqual([{ status: 'esperando', motivo: 'graph_em_uso' }]);
    expect(doGraph('criar_video')).toHaveLength(1);
    expect(doGraph('consultar_criacao')).toHaveLength(0);

    // Aos 16 s: processando, consulta de novo em 15 s.
    const r16 = await rodar(e, new Date(t0.getTime() + 16_000));
    expect(r16.find((f) => f.id === itens[0])!.feito).toEqual({ status: 'esperando' });
    expect(doGraph('consultar_criacao').map((c) => c.args)).toEqual([{ tarefa }]);

    // Aos 32 s: o "pronto" sem o tamanho do arquivo está fora do contrato; espera a próxima consulta, com o motivo no item.
    consultar = async () => ({ dados: { situacao: 'pronto', resultado: { link: `${base}/v1/arquivos/${tarefa}.mp4`, mimeType: 'video/mp4' } } });
    const r32 = await rodar(e, new Date(t0.getTime() + 32_000));
    expect(r32.find((f) => f.id === itens[0])!.feito).toEqual({ status: 'esperando', motivo: 'graph_fora' });
    expect(await item(itens[0]!)).toMatchObject({ ai_create_status: 'fazendo', ai_create_reason: 'graph_fora', ai_create_graph_task: tarefa, ai_create_media_id: null });
    expect(doGraph('consultar_criacao')).toHaveLength(2);

    // Pronto: o MP4 baixado na hora pela origem do Graph, guardado fora de Fotos; os quadros e a cópia com o símbolo.
    consultar = async () => ({ dados: { situacao: 'pronto', resultado: { link: `${base}/v1/arquivos/${tarefa}.mp4`, bytes: arquivo.length, mimeType: 'video/mp4' } } });
    const r48 = await rodar(e, new Date(t0.getTime() + 48_000));
    expect(r48.find((f) => f.id === itens[0])!.feito).toEqual({ status: 'quadros' });
    // Na ordem da fila (V127): o segundo (a vez aos 40 s) vai antes do primeiro (aos 47 s) e ainda acha o Graph em uso.
    // Na ordem trocada, ele pedia o vídeo nesta volta, e aos 80 s já o achava pronto (o CI do #670 e do #671).
    expect(r48.map((f) => f.id)).toEqual([itens[1], itens[0]]);
    expect(r48[0]!.feito).toEqual({ status: 'esperando', motivo: 'graph_em_uso' });
    const midiaId = (await item(itens[0]!)).ai_create_media_id!;
    expect(await midia(midiaId)).toMatchObject({ kind: 'video', status: 'enviando', ai_created_source: 'graph', ai_created_model: OMNI, ai_mark: true, ai_mark_key: null });
    expect(await quadros.vez(escopo(e))).toEqual({ id: itens[0], situacao: 'conferir', quadros: 6 });
    expect(simbolos).toHaveLength(1);
    expect(simbolos[0]).toMatchObject({ largura: 720, altura: 1280, duracaoMs: 8000 });
    const comSimbolo = await midia(midiaId);
    expect(comSimbolo.ai_mark_key).toBe(chaveDoSimbolo(comSimbolo.object_key));
    expect(armazem.objetos.get(comSimbolo.ai_mark_key!)?.toString('latin1').endsWith('com o simbolo')).toBe(true);
    expect((await rodar(e, new Date(t0.getTime() + 51_000))).map((f) => f.feito)).toEqual([{ status: 'feita' }]);
    expect(await midia(midiaId)).toMatchObject({ status: 'pronta', ai_mark: true });
    expect(await usosDoGraph(e)).toEqual([]);

    // O segundo vídeo agora pode pedir.
    criarVideo = async () => ({ dados: { tarefa: randomUUID(), situacao: 'processando' } });
    expect((await rodar(e, new Date(t0.getTime() + 80_000))).map((f) => f.feito)).toEqual([{ status: 'esperando' }]);
    expect(doGraph('criar_video')).toHaveLength(2);
    // Passados os 10 minutos da tarefa sem o vídeo: falha com o prazo.
    expect((await rodar(e, new Date(t0.getTime() + 80_000 + 11 * 60_000))).map((f) => f.feito)).toEqual([{ status: 'falhou', motivo: 'graph_prazo' }]);
    expect(await item(itens[1]!)).toMatchObject({ ai_create_status: 'falhou', ai_create_reason: 'graph_prazo' });
  }, 120_000);

  it('o vídeo sem a cópia com o símbolo (o serviço de montagem não fez): a mídia sai sem o símbolo, e pôr é recusado', async () => {
    await ativarAsRotas();
    const e = await empresa('Brasa Graph Video Sem Copia');
    await conectar(e);
    const { id, itens } = await proposto(e, [{ format: 'reels' }]);
    const tarefa = randomUUID();
    arquivo = videoDeMentira({ segundos: 4, largura: 720, altura: 1280 });
    criarVideo = async () => ({ dados: { tarefa, situacao: 'processando' } });
    consultar = async () => ({ dados: { situacao: 'pronto', resultado: { link: `${base}/v1/arquivos/${tarefa}.mp4`, bytes: arquivo.length, mimeType: 'video/mp4' } } });
    expect((await pedir(e, id, itens[0]!, { kind: 'video', seconds: 4 })).status).toBe(200);
    const t0 = new Date();
    await rodar(e, t0);
    expect((await rodar(e, new Date(t0.getTime() + 16_000))).map((f) => f.feito)).toEqual([{ status: 'quadros' }]);
    const semMontador = new QuadrosDaCriada(database, armazem, tirar);
    expect(await semMontador.vez(escopo(e))).toEqual({ id: itens[0], situacao: 'conferir', quadros: 6 });
    expect((await rodar(e, new Date(t0.getTime() + 30_000))).map((f) => f.feito)).toEqual([{ status: 'feita' }]);
    const midiaId = (await item(itens[0]!)).ai_create_media_id!;
    expect(await midia(midiaId)).toMatchObject({ status: 'pronta', ai_mark: false, ai_mark_key: null });
    const por = await simbolo(e, id, itens[0]!, true);
    expect(por.status).toBe(409);
    expect(por.body.code).toBe('simbolo-indisponivel');
    expect((await simbolo(e, id, itens[0]!, false)).status).toBe(200);
  }, 120_000);
});
