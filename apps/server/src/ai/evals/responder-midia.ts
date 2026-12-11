import { generateText, NoObjectGeneratedError, Output } from 'ai';
import type { z } from 'zod';
import { contextoDaReceita, mensagemDaReceita, PROMPT_CRIATIVO_MIDIA, RespostaDaReceita, TAREFA_CRIATIVO_MIDIA } from '../criativo/midia.js';
import type { AiPart } from '../gateway.js';
import { problemaDasImagens } from '../imagens.js';
import type { ModelosIa } from '../modelos.js';
import type { PromptDef } from '../registro/definicoes.js';
import { contextoDaImagem, mensagemDaImagem, PROMPT_COMPLIANCE_IMAGEM, RespostaDaImagem, TAREFA_COMPLIANCE_IMAGEM } from '../revisor/imagem.js';
import { limparTexto } from '../sanitizar.js';
import { type CasoDaImagem, pedidoDoCasoDaImagem } from './compliance-imagem.js';
import { type CasoDaReceita, pedidoDoCasoDaReceita } from './criativo-midia.js';
import { jpegDaCena } from './midia-desenho.js';
import type { AlvoDoEval, RespostaDoEval } from './responder.js';

// Um caso de eval da IA no material (PC15, parte 2) num modelo de verdade: o MESMO prompt, o mesmo contexto (depois das
// instruções, como o gateway manda numa chamada única), a mesma mensagem (as fotos desenhadas pelo eval e o pedido da
// pessoa entre marcas) e o mesmo schema da produção, sem ferramenta. As partes vão como o gateway as manda: o texto pela
// mesma limpeza de dado pessoal, a imagem como parte `file` em JPEG, depois da mesma conferência das imagens. Não passa pelo
// gateway, como os outros evals: eval não é uso de empresa nenhuma; o custo sai no relatório do eval.

export async function chamar(modelos: ModelosIa, alvo: AlvoDoEval, tarefa: string, prompt: PromptDef, contexto: string, partes: AiPart[], schema: z.ZodType): Promise<RespostaDoEval> {
  const model = modelos.modelo(alvo.provider, alvo.model);
  if (!model) throw new Error(`eval: sem credencial para ${alvo.provider}`);
  if (!modelos.atendeARegiao(alvo.provider, alvo.model)) throw new Error(`eval: ${alvo.model} não aceita rodar só nos Estados Unidos (AI_INFERENCE_GEO=us)`);
  const providerOptions = modelos.opcoes(alvo.provider, alvo.model, alvo.effort ?? null);
  const problema = problemaDasImagens(
    tarefa,
    partes.flatMap((p) => (p.tipo === 'imagem' ? [p] : [])),
  );
  if (problema) throw new Error(`eval: ${problema}`);
  const content = partes.map((p) => (p.tipo === 'texto' ? { type: 'text' as const, text: limparTexto(p.texto).texto } : { type: 'file' as const, data: p.jpeg, mediaType: 'image/jpeg' }));
  try {
    const r = await generateText({
      model,
      instructions: modelos.sistema(alvo.provider, limparTexto(prompt.content).texto, limparTexto(contexto).texto, false),
      messages: [{ role: 'user', content }],
      output: Output.object({ schema }),
      maxOutputTokens: alvo.maxOutputTokens ?? 600,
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

/** A receita do Criativo da mídia (com ou sem o pedido da pessoa). */
export async function responderReceita(modelos: ModelosIa, alvo: AlvoDoEval, caso: CasoDaReceita): Promise<RespostaDoEval> {
  const pedido = pedidoDoCasoDaReceita(caso, await jpegDaCena(caso.cena));
  return chamar(modelos, alvo, TAREFA_CRIATIVO_MIDIA, PROMPT_CRIATIVO_MIDIA, contextoDaReceita(pedido), mensagemDaReceita(pedido), RespostaDaReceita);
}

/** O Compliance da imagem: o antes e o depois. */
export async function responderImagem(modelos: ModelosIa, alvo: AlvoDoEval, caso: CasoDaImagem): Promise<RespostaDoEval> {
  const pedido = pedidoDoCasoDaImagem(caso, { antes: await jpegDaCena(caso.antes), depois: await jpegDaCena(caso.depois) });
  return chamar(modelos, alvo, TAREFA_COMPLIANCE_IMAGEM, PROMPT_COMPLIANCE_IMAGEM, contextoDaImagem(pedido), mensagemDaImagem(pedido), RespostaDaImagem);
}
