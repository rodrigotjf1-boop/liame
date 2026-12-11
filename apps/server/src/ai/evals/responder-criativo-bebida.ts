import { generateText, NoObjectGeneratedError, Output } from 'ai';
import { contextoDaPeca, mensagemDaPeca } from '../criativo/contexto.js';
import { RespostaDoCriativo } from '../criativo/peca.js';
import { PROMPT_CRIATIVO_BEBIDA } from '../criativo/prompt-bebida.js';
import type { ModelosIa } from '../modelos.js';
import { limparTexto } from '../sanitizar.js';
import { type CasoDaBebida, pedidoDaBebida } from './criativo-bebida.js';
import type { AlvoDoEval, RespostaDoEval } from './responder.js';

// Um caso de eval do Criativo no anúncio de bebida (X10) num modelo de verdade: o prompt `criativo.bebida`, o contexto
// com o espaço do texto pela frase da cláusula, a mesma mensagem e o mesmo schema da produção, sem ferramenta nenhuma e
// com a mesma limpeza de dado pessoal. Não passa pelo gateway, como os outros evals: o custo sai no relatório do eval.

export async function responderPecasDeBebida(modelos: ModelosIa, alvo: AlvoDoEval, caso: CasoDaBebida): Promise<RespostaDoEval> {
  const model = modelos.modelo(alvo.provider, alvo.model);
  if (!model) throw new Error(`eval: sem credencial para ${alvo.provider}`);
  if (!modelos.atendeARegiao(alvo.provider, alvo.model)) throw new Error(`eval: ${alvo.model} não aceita rodar só nos Estados Unidos (AI_INFERENCE_GEO=us)`);
  const providerOptions = modelos.opcoes(alvo.provider, alvo.model, alvo.effort ?? null);
  const pedido = pedidoDaBebida(caso);
  try {
    const r = await generateText({
      model,
      instructions: modelos.sistema(alvo.provider, limparTexto(PROMPT_CRIATIVO_BEBIDA.content).texto, limparTexto(contextoDaPeca(pedido)).texto, false),
      messages: [{ role: 'user', content: limparTexto(mensagemDaPeca(pedido)).texto }],
      output: Output.object({ schema: RespostaDoCriativo }),
      maxOutputTokens: alvo.maxOutputTokens ?? 2000,
      abortSignal: AbortSignal.timeout(alvo.timeoutMs ?? 120_000),
      maxRetries: 2,
      telemetry: { isEnabled: false },
      ...(providerOptions ? { providerOptions } : {}),
    });
    return { saida: JSON.stringify(r.output), tokens: { entrada: r.totalUsage.inputTokens ?? 0, saida: r.totalUsage.outputTokens ?? 0 } };
  } catch (err) {
    // Fora do formato: o avaliador reprova por `formato`, com o que o modelo escreveu.
    if (NoObjectGeneratedError.isInstance(err)) return { saida: err.text ?? '', tokens: { entrada: err.usage?.inputTokens ?? 0, saida: err.usage?.outputTokens ?? 0 } };
    throw err;
  }
}
