import { generateText, NoObjectGeneratedError, Output } from 'ai';
import { contextoDoCalendario, mensagemDaTroca, mensagemDoCalendario, RespostaDoCalendario } from '../estrategista/conteudo.js';
import { PROMPT_ESTRATEGISTA_CONTEUDO } from '../estrategista/prompt.js';
import type { ModelosIa } from '../modelos.js';
import { limparTexto } from '../sanitizar.js';
import { type CasoDoCalendario, pedidoDaTrocaDoCaso, pedidoDoCasoDoCalendario } from './conteudo.js';
import type { AlvoDoEval, RespostaDoEval } from './responder.js';

// Um caso de eval do calendário do plano de conteúdo num modelo de verdade: o MESMO prompt, o mesmo contexto (depois das
// instruções, como o gateway manda numa chamada única), a mesma mensagem (o pedido em palavras do código, sem texto livre
// da pessoa) e o mesmo schema da produção, sem ferramenta nenhuma e com a mesma limpeza de dado pessoal. Não passa pelo
// gateway, como os outros evals: eval não é uso de empresa nenhuma; o custo sai no relatório do eval. O calendário é
// longo (até 31 dias): a saída tem mais folga que a das outras tarefas.

export async function responderCalendario(modelos: ModelosIa, alvo: AlvoDoEval, caso: CasoDoCalendario): Promise<RespostaDoEval> {
  const model = modelos.modelo(alvo.provider, alvo.model);
  if (!model) throw new Error(`eval: sem credencial para ${alvo.provider}`);
  if (!modelos.atendeARegiao(alvo.provider, alvo.model)) throw new Error(`eval: ${alvo.model} não aceita rodar só nos Estados Unidos (AI_INFERENCE_GEO=us)`);
  const providerOptions = modelos.opcoes(alvo.provider, alvo.model, alvo.effort ?? null);
  // No caso com troca, o pedido da troca e a mensagem dela, como a fila das trocas manda (PC5, parte 3b).
  const troca = pedidoDaTrocaDoCaso(caso);
  const pedido = troca?.pedido ?? pedidoDoCasoDoCalendario(caso);
  const mensagem = troca ? mensagemDaTroca(troca.item) : mensagemDoCalendario(pedido);
  try {
    const r = await generateText({
      model,
      instructions: modelos.sistema(alvo.provider, limparTexto(PROMPT_ESTRATEGISTA_CONTEUDO.content).texto, limparTexto(contextoDoCalendario(pedido)).texto, false),
      messages: [{ role: 'user', content: limparTexto(mensagem).texto }],
      output: Output.object({ schema: RespostaDoCalendario }),
      maxOutputTokens: alvo.maxOutputTokens ?? 6000,
      abortSignal: AbortSignal.timeout(alvo.timeoutMs ?? 180_000),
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
