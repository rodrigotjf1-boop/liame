import { generateText, NoObjectGeneratedError, Output } from 'ai';
import { LeituraDasLegendas, mensagemDasLegendas } from '../pesquisador/legendas.js';
import { PROMPT_PESQUISADOR_LEGENDAS } from '../pesquisador/prompt.js';
import type { ModelosIa } from '../modelos.js';
import { limparTexto } from '../sanitizar.js';
import { type CasoDasLegendas, legendasDoCaso } from './legendas.js';
import type { AlvoDoEval, RespostaDoEval } from './responder.js';

// Um caso de eval do Pesquisador nas legendas (PC16, parte 2) num modelo de verdade: o MESMO prompt, a mesma mensagem (as
// legendas preparadas pelo código, numeradas e entre as marcas) e o mesmo schema da produção, sem ferramenta nenhuma e com a
// mesma limpeza de dado pessoal do gateway. Não passa pelo gateway, como os outros evals: eval não é uso de empresa nenhuma;
// o custo sai no relatório do eval.

export async function responderTemas(modelos: ModelosIa, alvo: AlvoDoEval, caso: CasoDasLegendas): Promise<RespostaDoEval> {
  const model = modelos.modelo(alvo.provider, alvo.model);
  if (!model) throw new Error(`eval: sem credencial para ${alvo.provider}`);
  if (!modelos.atendeARegiao(alvo.provider, alvo.model)) throw new Error(`eval: ${alvo.model} não aceita rodar só nos Estados Unidos (AI_INFERENCE_GEO=us)`);
  const providerOptions = modelos.opcoes(alvo.provider, alvo.model, alvo.effort ?? null);
  try {
    const r = await generateText({
      model,
      instructions: modelos.sistema(alvo.provider, limparTexto(PROMPT_PESQUISADOR_LEGENDAS.content).texto, null, false),
      messages: [{ role: 'user', content: limparTexto(mensagemDasLegendas(legendasDoCaso(caso))).texto }],
      output: Output.object({ schema: LeituraDasLegendas }),
      maxOutputTokens: alvo.maxOutputTokens ?? 1500,
      abortSignal: AbortSignal.timeout(alvo.timeoutMs ?? 60_000),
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
