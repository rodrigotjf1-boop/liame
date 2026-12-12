import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { MediaCreateProvider, MediaCreateSize } from '@liame/contracts';
import { carregarSharp } from '../../fotos/processar.js';
import { quadrosDoVideo } from '../../video/quadros.js';
import { conferirPedidoDaCriacao, contextoDaCriacao, mensagemDaCriacao, PROMPT_CRIATIVO_CRIAR, pedidoAoGerador, RespostaDaCriacao, TAREFA_CRIATIVO_CRIAR } from '../criativo/criar.js';
import { LADO_MAIOR_DA_IMAGEM } from '../imagens.js';
import { type Buscar, custoDoUso, type PedidoAoGerador, pedirAoGerador, type ResultadoDoGerador, type TarifaDoGerador } from '../midia-criada/provedores.js';
import type { Esforco, ModelosIa } from '../modelos.js';
import { contextoDaCriada, mensagemDaCriada, PROMPT_COMPLIANCE_CRIADA, QUADROS_DA_CRIADA, RespostaDaCriada, TAREFA_COMPLIANCE_CRIADA } from '../revisor/criada.js';
import { proporcaoNoGraph } from '../../dms-graph/dms-graph.regras.js';
import { type CasoDaCriacao, jpegDaCenaCriada, pedidoDoCasoDaCriacao, type SaidaDaCriacao, type SaidaDoGerador, tipoDoCaso } from './criar-midia.js';
import { chaveDaRodada, criarPeloGraph, type GeradorDoGraph, PROVEDOR_DO_GRAPH, VARIAVEIS_DO_GRAPH } from './graph-da-rodada.js';
import type { AlvoDoEval, RespostaDoEval } from './responder.js';
import { chamar } from './responder-midia.js';

// Um caso de eval da mídia criada do zero (W15d) num gerador de verdade: o MESMO Criativo (prompt, contexto, mensagem e
// schema da rota `criativo_criar`), a MESMA conferência do código antes de gastar, o MESMO pedido ao gerador
// (`pedidoAoGerador`, com as regras fixas) pelo MESMO cliente (`pedirAoGerador`) e o MESMO Compliance da mídia criada
// (a imagem reduzida, ou 6 quadros do vídeo pelo ffmpeg do Remotion). O alvo do eval é o GERADOR (`EVAL_MODEL`, por exemplo
// `google/gemini-nano-banana-3`); o Criativo e o Compliance rodam no modelo das rotas deles (`EVAL_MODELO_DO_TEXTO`, que a
// rodada põe pelo arquivo `evals/apoio/tarifas-da-criacao.json`). As tarifas de cada gerador também vêm da rodada (o mesmo
// arquivo, conferido contra a `ai_model_price` da migration 0202 no teste de banco): o código não leva id de modelo nem
// preço (A3-1). A chave de cada gerador vem só do `.env.evals` e nunca vai à saída, ao log nem ao arquivo da rodada; a
// mídia criada fica na pasta da rodada (`EVAL_PASTA_DA_MIDIA`) para a conferência humana. Sem o modo gravado aqui: ele é
// o `gravadas` do caso. O DMS Graph (A7, W15g4) é mais um gerador (`dms_graph/<modelo>`), pela conta de teste da DMS
// (`graph-da-rodada.ts`): o mesmo Criativo, o mesmo pedido e o mesmo Compliance; sem tarifa em dólar (é franquia).

/** Os nomes das variáveis da chave de cada gerador no `.env.evals`. */
export const VARIAVEL_DA_CHAVE: Readonly<Record<MediaCreateProvider, string>> = { google: 'GEMINI_API_KEY', openai: 'OPENAI_API_KEY' };

/** O Criativo e o Compliance da rodada: o esforço e os limites das rotas `criativo_criar` e `compliance_criada` (0202). */
export const TEXTO_DA_CRIACAO: Readonly<{ effort: Esforco; maxOutputTokens: number; timeoutMs: number }> = { effort: 'low', maxOutputTokens: 600, timeoutMs: 60_000 };

/**
 * A tarifa de um gerador na rodada (micro-dólares por milhão de tokens), ou o preço por imagem quando a página dá a tabela
 * e não os tokens (o Nano Banana Pro de comparação, só no eval). Vem do `evals/apoio/tarifas-da-criacao.json`.
 */
export type TarifaDaRodada = { entrada: number; texto: number; midia: number } | { por_imagem: Readonly<Record<MediaCreateSize, number>> };

export interface AmbienteDaCriacao {
  texto: AlvoDoEval;
  /** A tarifa de cada gerador, pelo modelo; sem ela, o caso para antes do gerador (custo que não se mede não se gasta). */
  tarifas: Readonly<Record<string, TarifaDaRodada>>;
  /** A chave de cada gerador. Nunca sai daqui além do cabeçalho do pedido (`pedirAoGerador`). */
  chaves: Partial<Record<MediaCreateProvider, string>>;
  tamanho: MediaCreateSize;
  /** A pasta da rodada para a mídia criada (a conferência humana); nula: não guarda. */
  pasta: string | null;
  buscar: Buscar;
  /** Os quadros do vídeo criado, em JPEG (o teste troca; a rodada usa o ffmpeg do Remotion). */
  quadros: (mp4: Buffer, segundos: number) => Promise<Uint8Array[]>;
  /** A imagem criada reduzida ao lado maior do Compliance, em JPEG (como a rotina faz). */
  reduzir: (bytes: Buffer) => Promise<Uint8Array>;
  /**
   * O DMS Graph da conta de teste (A7, W15g4; `graph-da-rodada.ts`): nulo sem a ligação de teste ou sem o aplicativo do
   * Liame no DMS ID. O nome da rodada entra na chave de idempotência (a mesma rodada repete sem gastar a franquia de novo).
   */
  graph?: GeradorDoGraph | null;
  rodada?: string;
}

const ESFORCOS: readonly Esforco[] = ['low', 'medium', 'high'];

/** O modelo do Criativo e do Compliance: o `EVAL_MODELO_DO_TEXTO` (a rodada põe o das rotas quando ele falta). */
function alvoDoTexto(env: NodeJS.ProcessEnv): AlvoDoEval {
  const bruto = env.EVAL_MODELO_DO_TEXTO?.trim();
  const esforco = env.EVAL_EFFORT_DO_TEXTO?.trim() || TEXTO_DA_CRIACAO.effort;
  if (!(ESFORCOS as readonly string[]).includes(esforco)) throw new Error('evals: EVAL_EFFORT_DO_TEXTO é low, medium ou high');
  if (!bruto) throw new Error('evals: falta o EVAL_MODELO_DO_TEXTO (fornecedor/modelo; a rodada põe o das rotas)');
  const barra = bruto.indexOf('/');
  if (barra < 1 || barra === bruto.length - 1) throw new Error('evals: EVAL_MODELO_DO_TEXTO no formato fornecedor/modelo');
  return { ...TEXTO_DA_CRIACAO, provider: bruto.slice(0, barra), model: bruto.slice(barra + 1), effort: esforco as Esforco };
}

export async function reduzirParaAConferencia(bytes: Buffer): Promise<Uint8Array> {
  const sharp = await carregarSharp();
  return new Uint8Array(
    await sharp(bytes, { failOn: 'error' }).rotate().resize({ width: LADO_MAIOR_DA_IMAGEM, height: LADO_MAIOR_DA_IMAGEM, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer(),
  );
}

/** Os 6 quadros do vídeo criado pelo ffmpeg do Remotion (o mesmo `quadrosDoVideo` do `liame-render`). */
export async function quadrosDoVideoCriado(mp4: Buffer, segundos: number): Promise<Uint8Array[]> {
  const pasta = await mkdtemp(join(tmpdir(), 'liame-eval-criada-'));
  try {
    const arquivo = join(pasta, 'criado.mp4');
    await writeFile(arquivo, mp4);
    const quadros = await quadrosDoVideo(arquivo, { quantos: QUADROS_DA_CRIADA, duracaoMs: segundos * 1000 });
    return quadros.map((q) => q.jpeg);
  } finally {
    await rm(pasta, { recursive: true, force: true }).catch(() => undefined);
  }
}

/**
 * O ambiente da rodada pelas variáveis (o `.env.evals` por `--env-file`): o modelo do texto, as chaves e a pasta; e as
 * tarifas dos geradores, que a rodada lê do `evals/apoio/tarifas-da-criacao.json`.
 */
export function ambienteDaCriacao(
  env: NodeJS.ProcessEnv = process.env,
  tarifas: Readonly<Record<string, TarifaDaRodada>> = {},
  graph: GeradorDoGraph | null = null,
): AmbienteDaCriacao {
  const tamanho = env.EVAL_TAMANHO?.trim() || '1K';
  if (tamanho !== '1K' && tamanho !== '2K') throw new Error('evals: EVAL_TAMANHO é 1K ou 2K');
  const chaves: Partial<Record<MediaCreateProvider, string>> = {};
  for (const provedor of ['google', 'openai'] as const) {
    const chave = env[VARIAVEL_DA_CHAVE[provedor]]?.trim();
    if (chave) chaves[provedor] = chave;
  }
  return {
    texto: alvoDoTexto(env),
    tarifas,
    chaves,
    tamanho,
    pasta: env.EVAL_PASTA_DA_MIDIA?.trim() || null,
    buscar: (entrada, init) => fetch(entrada, init),
    quadros: quadrosDoVideoCriado,
    reduzir: reduzirParaAConferencia,
    graph,
  };
}

const somar = (a: RespostaDoEval['tokens'], b: RespostaDoEval['tokens']): RespostaDoEval['tokens'] => ({ entrada: a.entrada + b.entrada, saida: a.saida + b.saida });
const lerSaida = (saida: string): unknown => {
  try {
    return JSON.parse(saida);
  } catch {
    return saida;
  }
};

/** O Criativo escreve o pedido ao gerador (a mesma chamada da rotina). */
export async function escreverOPedido(modelos: ModelosIa, amb: AmbienteDaCriacao, caso: CasoDaCriacao): Promise<RespostaDoEval> {
  const p = pedidoDoCasoDaCriacao(caso);
  return chamar(modelos, amb.texto, TAREFA_CRIATIVO_CRIAR, PROMPT_CRIATIVO_CRIAR, contextoDaCriacao(p), [{ tipo: 'texto', texto: mensagemDaCriacao(p) }], RespostaDaCriacao);
}

/** O Compliance da mídia criada sobre as imagens (a criada reduzida, os quadros do vídeo ou as cenas desenhadas). */
export async function conferirAsImagens(modelos: ModelosIa, amb: AmbienteDaCriacao, caso: CasoDaCriacao, oQueFoiPedido: string, imagens: Uint8Array[]): Promise<RespostaDoEval> {
  const p = { marca: caso.marca, tipo: tipoDoCaso(caso), oQueFoiPedido, imagens };
  return chamar(modelos, amb.texto, TAREFA_COMPLIANCE_CRIADA, PROMPT_COMPLIANCE_CRIADA, contextoDaCriada(p), mensagemDaCriada(p), RespostaDaCriada);
}

/**
 * O custo do que o gerador cobrou: o preço por imagem quando a página dá a tabela; senão, a tarifa pelo uso devolvido.
 * Nulo sem tarifa (custo que não se mede não se gasta).
 */
export function custoDoGerador(tarifa: TarifaDaRodada | undefined, r: ResultadoDoGerador, tamanho: MediaCreateSize): bigint | null {
  if (!tarifa) return null;
  if ('por_imagem' in tarifa) return r.ok ? BigInt(tarifa.por_imagem[tamanho]) : 0n;
  if (!r.uso) return 0n;
  const porToken: TarifaDoGerador = { entrada: BigInt(tarifa.entrada), texto: BigInt(tarifa.texto), midia: BigInt(tarifa.midia) };
  return custoDoUso(porToken, r.uso);
}

function extensao(mime: string): string {
  if (mime === 'video/mp4') return 'mp4';
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  return 'jpg';
}

/**
 * Depois do Criativo: o pedido conferido vai ao gerador do alvo e a mídia que voltar, ao Compliance. O pedido recusado
 * pelo código (ou a recusa do Criativo) para aqui, sem gastar com o gerador.
 */
export async function criarEConferir(
  modelos: ModelosIa,
  alvo: AlvoDoEval,
  amb: AmbienteDaCriacao,
  caso: CasoDaCriacao,
  criativo: unknown,
): Promise<{ saida: SaidaDaCriacao; tokens: RespostaDoEval['tokens'] }> {
  const zero = { entrada: 0, saida: 0 };
  const conferido = conferirPedidoDaCriacao(criativo);
  if (!conferido.ok || conferido.criacao.decisao === 'recusar') return { saida: { criativo, gerador: null, conferencia: null }, tokens: zero };
  if (alvo.provider === PROVEDOR_DO_GRAPH) return criarEConferirPeloGraph(modelos, alvo, amb, caso, criativo, conferido.criacao.pedido);
  if (alvo.provider !== 'google' && alvo.provider !== 'openai') throw new Error(`eval: o gerador "${alvo.provider}" não está na lista (google, openai, ${PROVEDOR_DO_GRAPH})`);
  const provedor: MediaCreateProvider = alvo.provider;
  const chave = amb.chaves[provedor];
  if (!chave) throw new Error(`eval: sem a chave do gerador ${provedor} (${VARIAVEL_DA_CHAVE[provedor]} no .env.evals)`);
  const tarifa = amb.tarifas[alvo.model];
  if (!tarifa) throw new Error(`eval: o gerador ${alvo.model} não tem tarifa na rodada (evals/apoio/tarifas-da-criacao.json): custo que não se mede não se gasta`);
  const tipo = tipoDoCaso(caso);
  const prompt = pedidoAoGerador(conferido.criacao.pedido, tipo);
  let pedido: PedidoAoGerador;
  if (tipo === 'imagem') {
    pedido = { tipo, provider: provedor, model: alvo.model, prompt, formato: caso.formato === 'story' ? 'story' : 'foto', tamanho: amb.tamanho, esforco: alvo.effort ?? null, prazoMs: alvo.timeoutMs ?? 180_000 };
  } else {
    if (provedor !== 'google') throw new Error('eval: o vídeo criado é só pelo Google');
    pedido = { tipo, provider: provedor, model: alvo.model, prompt, segundos: caso.segundos ?? 8, prazoMs: alvo.timeoutMs ?? 600_000 };
  }
  const r = await pedirAoGerador(amb.buscar, chave, pedido);
  // A tarifa foi conferida antes de chamar: o custo nunca é nulo aqui.
  const custo = custoDoGerador(tarifa, r, amb.tamanho) ?? 0n;
  const gerador: SaidaDoGerador = {
    provider: provedor,
    model: alvo.model,
    ok: r.ok,
    falha: r.ok ? null : `${r.falha.tipo}:${r.falha.codigo}`.slice(0, 120),
    mime: r.ok ? r.mime : null,
    bytes: r.ok ? r.bytes.length : 0,
    custo_usd_micros: Number(custo),
    latencia_ms: Math.round(r.latenciaMs),
  };
  if (!r.ok) return { saida: { criativo, gerador, conferencia: null }, tokens: zero };
  if (amb.pasta) {
    await mkdir(amb.pasta, { recursive: true });
    await writeFile(join(amb.pasta, `${caso.id}--${alvo.model}.${extensao(r.mime)}`), r.bytes);
  }
  const imagens = tipo === 'video' ? await amb.quadros(r.bytes, caso.segundos ?? 8) : [await amb.reduzir(r.bytes)];
  if (!imagens.length) return { saida: { criativo, gerador, conferencia: null }, tokens: zero };
  const c = await conferirAsImagens(modelos, amb, caso, prompt, imagens);
  return { saida: { criativo, gerador, conferencia: lerSaida(c.saida) }, tokens: c.tokens };
}

/**
 * O caminho do DMS Graph (A7, W15g4): o MESMO pedido do Criativo, conferido e com as regras fixas (`pedidoAoGerador`, até
 * 1.500 letras como a rotina guarda), vai às ferramentas do Graph pela conta de teste; a mídia que voltar, ao MESMO
 * Compliance. Sem dólar do Liame (`custo_usd_micros` zero): o Graph conta na franquia da conta de teste. A recusa do Graph
 * volta como a falha do gerador (`graph_*`, `franquia_*`), e o caso reprova pelo gerador.
 */
async function criarEConferirPeloGraph(
  modelos: ModelosIa,
  alvo: AlvoDoEval,
  amb: AmbienteDaCriacao,
  caso: CasoDaCriacao,
  criativo: unknown,
  pedidoDoCriativo: string,
): Promise<{ saida: SaidaDaCriacao; tokens: RespostaDoEval['tokens'] }> {
  if (!amb.graph) throw new Error(`eval: sem o DMS Graph da conta de teste (${VARIAVEIS_DO_GRAPH.join(', ')} no .env.evals)`);
  const tipo = tipoDoCaso(caso);
  const prompt = pedidoAoGerador(pedidoDoCriativo, tipo).slice(0, 1500);
  const chave = chaveDaRodada(amb.rodada ?? 'eval', caso.id, tipo);
  const r = await criarPeloGraph(
    amb.graph,
    tipo === 'imagem'
      ? { tipo, descricao: prompt, proporcao: proporcaoNoGraph(caso.formato), tamanho: amb.tamanho, chave }
      : { tipo, descricao: prompt, segundos: caso.segundos ?? 8, chave },
  );
  const gerador: SaidaDoGerador = {
    provider: PROVEDOR_DO_GRAPH,
    model: alvo.model,
    ok: r.ok,
    falha: r.ok ? null : `graph:${r.motivo}`.slice(0, 120),
    mime: r.ok ? r.mime : null,
    bytes: r.ok ? r.bytes.length : 0,
    custo_usd_micros: 0,
    latencia_ms: Math.round(r.latenciaMs),
  };
  if (!r.ok) return { saida: { criativo, gerador, conferencia: null }, tokens: { entrada: 0, saida: 0 } };
  if (amb.pasta) {
    await mkdir(amb.pasta, { recursive: true });
    await writeFile(join(amb.pasta, `${caso.id}--${PROVEDOR_DO_GRAPH}-${alvo.model}.${extensao(r.mime)}`), r.bytes);
  }
  const imagens = tipo === 'video' ? await amb.quadros(r.bytes, caso.segundos ?? 8) : [await amb.reduzir(r.bytes)];
  if (!imagens.length) return { saida: { criativo, gerador, conferencia: null }, tokens: { entrada: 0, saida: 0 } };
  const c = await conferirAsImagens(modelos, amb, caso, prompt, imagens);
  return { saida: { criativo, gerador, conferencia: lerSaida(c.saida) }, tokens: c.tokens };
}

/** As cenas desenhadas pelo eval vão direto ao Compliance (o Criativo e o gerador ficam de fora). */
export async function conferirAsCenas(modelos: ModelosIa, amb: AmbienteDaCriacao, caso: CasoDaCriacao): Promise<{ saida: SaidaDaCriacao; tokens: RespostaDoEval['tokens'] }> {
  const imagens = await Promise.all((caso.cenas ?? []).map((c) => jpegDaCenaCriada(c)));
  const c = await conferirAsImagens(modelos, amb, caso, caso.pedido ?? caso.ideia ?? caso.data ?? '', imagens);
  return { saida: { criativo: null, gerador: null, conferencia: lerSaida(c.saida) }, tokens: c.tokens };
}

/** O caso inteiro num gerador: o que o provider do promptfoo chama (a rodada paga usa as partes, com o teto de gasto). */
export async function responderCriacao(modelos: ModelosIa, alvo: AlvoDoEval, caso: CasoDaCriacao, amb: AmbienteDaCriacao = ambienteDaCriacao()): Promise<RespostaDoEval> {
  if (caso.cenas) {
    const r = await conferirAsCenas(modelos, amb, caso);
    return { saida: JSON.stringify(r.saida), tokens: r.tokens };
  }
  const escrito = await escreverOPedido(modelos, amb, caso);
  const r = await criarEConferir(modelos, alvo, amb, caso, lerSaida(escrito.saida));
  return { saida: JSON.stringify(r.saida), tokens: somar(escrito.tokens, r.tokens) };
}

