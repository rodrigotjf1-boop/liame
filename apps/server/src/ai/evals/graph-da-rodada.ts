import type { MediaCreateSize } from '@liame/contracts';
import type { AppConfig } from '../../config.js';
import { clienteDoDmsIdDoProcesso } from '../../connectors/dms/dms-id.js';
import { ClienteMcp, montarChaveIdempotencia } from '../../connectors/dms/integracao-dms.js';
import {
  baixarVideoDoGraph,
  CONSULTA_DO_VIDEO_MS,
  FERRAMENTA_CONSULTAR_CRIACAO,
  FERRAMENTA_CRIAR_IMAGEM,
  FERRAMENTA_CRIAR_VIDEO,
  falhaDaCriacao,
  imagemDoGraph,
  lerTarefaDoGraph,
  PERMISSAO_CRIAR_IMAGEM,
  PERMISSAO_CRIAR_VIDEO,
  PRAZO_DO_VIDEO_MS,
  tarefaDoPedido,
} from '../../dms-graph/dms-graph.regras.js';

// O gerador do DMS Graph na rodada paga dos evals da mídia criada do zero (A7, W15g4): as MESMAS ferramentas do contrato
// 1.9.0 que a rotina chama (`criar_imagem`, `criar_video` e `consultar_criacao`), pelas MESMAS regras (a imagem em base64
// com o teto, o número da tarefa, a consulta a cada 15 s com o prazo de 10 minutos, o MP4 só da origem do Graph, sem
// redirecionamento, até 16 MB, e as recusas pela lista fechada da W15g), na conta de TESTE da DMS no Graph: a ligação dela
// vem do `.env.evals` (`DMS_GRAPH_LIGACAO_DE_TESTE`, que o dono põe) e o aplicativo do Liame no DMS ID, das mesmas variáveis
// do servidor (`DMS_ID_EMISSOR`, `DMS_ID_APLICATIVO`, `DMS_ID_SEGREDO`). Nada daqui gasta dólar do Liame: o Graph conta na
// franquia da conta de teste (1 imagem por criação; os segundos do vídeo). A ligação nunca vai à saída, ao log nem ao
// arquivo da rodada.

/** O nome da variável da ligação da conta de teste da DMS no Graph, no `.env.evals`. */
export const VARIAVEL_DA_LIGACAO_DE_TESTE = 'DMS_GRAPH_LIGACAO_DE_TESTE';
/** As variáveis que o Graph pede na rodada, além da do texto (só os nomes aparecem na tela). */
export const VARIAVEIS_DO_GRAPH: readonly string[] = ['DMS_ID_EMISSOR', 'DMS_ID_APLICATIVO', 'DMS_ID_SEGREDO', VARIAVEL_DA_LIGACAO_DE_TESTE];
/** O fornecedor do gerador na rodada (o mesmo das rotas `criar_imagem_graph` e `criar_video_graph` da migration 0203). */
export const PROVEDOR_DO_GRAPH = 'dms_graph';

/** A porta do Graph (o `ClienteMcp`; o teste troca por uma de mentira). */
export interface PortaDoGraph {
  chamar<T = unknown>(ferramenta: string, argumentos?: Readonly<Record<string, unknown>>, o?: { leitura?: boolean }): Promise<T>;
}

export interface GeradorDoGraph {
  /** A porta da imagem (o token com `imagens.criar`) e a do vídeo (`videos.criar`). */
  imagem: PortaDoGraph;
  video: PortaDoGraph;
  baixar: (link: string) => Promise<Buffer | null>;
  esperar: (ms: number) => Promise<void>;
  relogio: () => number;
}

export type PedidoAoGraph =
  | { tipo: 'imagem'; descricao: string; proporcao: '1:1' | '9:16'; tamanho: MediaCreateSize; chave: string }
  | { tipo: 'video'; descricao: string; segundos: number; chave: string };

export type ResultadoDoGraph =
  | { ok: true; bytes: Buffer; mime: 'image/png' | 'image/jpeg' | 'image/webp' | 'video/mp4'; latenciaMs: number }
  | { ok: false; motivo: string; latenciaMs: number };

/** A chave de idempotência da rodada: a mesma rodada, caso e tipo repetem o mesmo pedido sem gastar de novo (24 h no Graph). */
export const chaveDaRodada = (rodada: string, caso: string, tipo: 'imagem' | 'video'): string => montarChaveIdempotencia('liame-eval-graph', rodada, caso, tipo);

/** O tipo da imagem pelos bytes (o `criar_imagem` devolve PNG, JPEG ou WebP). */
export function mimeDaImagem(b: Buffer): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/**
 * O gerador do Graph pelas variáveis: nulo quando falta o aplicativo do Liame no DMS ID ou a ligação de teste (a rodada
 * diz o nome do que falta e não chama nada). A porta e a origem saem do `DMS_GRAPH_URL` do servidor (o padrão do config).
 */
export function geradorDoGraph(config: Pick<AppConfig, 'dmsId' | 'produtos'>, env: NodeJS.ProcessEnv = process.env): GeradorDoGraph | null {
  const ligacao = env[VARIAVEL_DA_LIGACAO_DE_TESTE]?.trim();
  if (!config.dmsId || !ligacao) return null;
  const origem = new URL(config.produtos.dmsGraphUrl).origin;
  const porta = `${origem}/mcp`;
  // Só à origem do Graph e sem seguir redirecionamento: o token e a ligação não vão a outro endereço.
  const buscar: typeof fetch = (entrada, init) => {
    const url = typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
    if (new URL(url).origin !== origem) return Promise.reject(new Error('endereço fora do DMS Graph'));
    return fetch(url, { ...init, redirect: 'error' });
  };
  const dmsId = clienteDoDmsIdDoProcesso(config.dmsId);
  const cliente = (permissao: string, prazoMs: number) =>
    new ClienteMcp({ endereco: porta, recurso: porta, permissoes: [permissao], dmsId, ligacao, cliente: { nome: 'liame-evals', versao: 'rodada' }, buscar, tentativas: 1, tempoLimiteMs: prazoMs });
  return {
    imagem: cliente(PERMISSAO_CRIAR_IMAGEM, 75_000),
    video: cliente(PERMISSAO_CRIAR_VIDEO, 16_000),
    baixar: (link) => baixarVideoDoGraph(buscar, link),
    esperar: (ms) => new Promise((r) => setTimeout(r, ms)),
    relogio: () => Date.now(),
  };
}

/**
 * Cria pelo Graph como a rotina cria: a imagem volta na hora; o vídeo vai por tarefa, consultada a cada 15 s até o prazo
 * de 10 minutos, e o MP4 vem pelo link. Toda recusa volta com o motivo da lista fechada (`graph_*`, `franquia_*`).
 */
export async function criarPeloGraph(g: GeradorDoGraph, p: PedidoAoGraph): Promise<ResultadoDoGraph> {
  const inicio = g.relogio();
  const fim = (r: { ok: true; bytes: Buffer; mime: 'image/png' | 'image/jpeg' | 'image/webp' | 'video/mp4' } | { ok: false; motivo: string }): ResultadoDoGraph => ({ ...r, latenciaMs: Math.max(0, g.relogio() - inicio) });
  if (p.tipo === 'imagem') {
    let r: unknown;
    try {
      r = await g.imagem.chamar(FERRAMENTA_CRIAR_IMAGEM, { descricao: p.descricao.slice(0, 4000), proporcao: p.proporcao, tamanho: p.tamanho, chaveIdempotencia: p.chave });
    } catch (e) {
      return fim({ ok: false, motivo: falhaDaCriacao(e).motivo });
    }
    const bytes = imagemDoGraph(r);
    const mime = bytes ? mimeDaImagem(bytes) : null;
    return bytes && mime ? fim({ ok: true, bytes, mime }) : fim({ ok: false, motivo: 'graph_recusou' });
  }
  let tarefa: string | null;
  try {
    tarefa = tarefaDoPedido(await g.video.chamar(FERRAMENTA_CRIAR_VIDEO, { descricao: p.descricao.slice(0, 2000), duracaoSegundos: p.segundos, proporcao: '9:16', chaveIdempotencia: p.chave }));
  } catch (e) {
    return fim({ ok: false, motivo: falhaDaCriacao(e, p.segundos).motivo });
  }
  if (!tarefa) return fim({ ok: false, motivo: 'graph_fora' });
  for (;;) {
    if (g.relogio() - inicio >= PRAZO_DO_VIDEO_MS) return fim({ ok: false, motivo: 'graph_prazo' });
    await g.esperar(CONSULTA_DO_VIDEO_MS);
    let t: ReturnType<typeof lerTarefaDoGraph>;
    try {
      t = lerTarefaDoGraph(await g.video.chamar(FERRAMENTA_CONSULTAR_CRIACAO, { tarefa }, { leitura: true }));
    } catch (e) {
      const f = falhaDaCriacao(e);
      if (f.definitivo) return fim({ ok: false, motivo: f.motivo });
      continue;
    }
    // Como a rotina: processando e a resposta fora do contrato esperam a próxima consulta, até o prazo.
    if (t.situacao === 'processando' || t.situacao === 'torta') continue;
    if (t.situacao === 'erro') return fim({ ok: false, motivo: t.motivo });
    const bytes = await g.baixar(t.link);
    return bytes ? fim({ ok: true, bytes, mime: 'video/mp4' }) : fim({ ok: false, motivo: 'graph_video_recusado' });
  }
}
