import { createHash } from 'node:crypto';
import { TAREFA_PESQUISADOR_LEGENDAS } from './pesquisador/prompt.js';

// As tarefas cujo conteúdo não fica guardado (PC16, parte 2; Política 7.3 e 7.22). O registro de 30 dias de cada chamada
// (`ai_exchange`, para investigar erro e abuso) guarda o pedido e a resposta, já sem dado pessoal. Nestas tarefas o que vai
// ao modelo é conteúdo de outra pessoa, lido só para tirar um resumo (as legendas públicas das contas de referência do plano
// de conteúdo): o registro fica só com o tamanho e o sha256 do pedido e da resposta, no molde das imagens (`paraGuardar`,
// `ai/imagens.ts`). A linha de uso (`ai_usage`: a tarefa, o modelo, os tokens e o custo) continua igual; o log e o span do
// gateway já não levam conteúdo de tarefa nenhuma. Lista fechada: tarefa nova aqui só com a Política dizendo o porquê.

export const TAREFAS_SEM_CONTEUDO_GUARDADO: ReadonlySet<string> = new Set([TAREFA_PESQUISADOR_LEGENDAS]);

/** O que fica no lugar do conteúdo: o tamanho do JSON (em caracteres) e o sha256 dele, nunca o texto. */
export type ResumoDoConteudo = { guardado: false; tamanho: number; sha256: string };

export function resumoDoConteudo(valor: unknown): ResumoDoConteudo {
  const json = JSON.stringify(valor) ?? 'null';
  return { guardado: false, tamanho: json.length, sha256: createHash('sha256').update(json).digest('hex') };
}

/** O pedido e a resposta como vão para `ai_exchange`: nas tarefas da lista, só o resumo de cada um. */
export function trocaParaGuardar(tarefa: string, troca: { pedido: unknown; resposta: unknown }): { pedido: unknown; resposta: unknown } {
  if (!TAREFAS_SEM_CONTEUDO_GUARDADO.has(tarefa)) return troca;
  return { pedido: resumoDoConteudo(troca.pedido), resposta: troca.resposta === null ? null : resumoDoConteudo(troca.resposta) };
}
