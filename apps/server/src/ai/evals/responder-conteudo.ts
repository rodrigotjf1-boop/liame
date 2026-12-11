import { generateText, NoObjectGeneratedError, Output } from 'ai';
import {
  calendarioCorrigido,
  calendarioDaResposta,
  contextoDoCalendario,
  correcaoDoCalendario,
  mensagemDaTroca,
  mensagemDoCalendario,
  type PedidoDoCalendario,
  RespostaDaCorrecao,
  RespostaDoCalendario,
  tetoDeSaidaDaCorrecao,
} from '../estrategista/conteudo.js';
import { PROMPT_ESTRATEGISTA_CONTEUDO } from '../estrategista/prompt.js';
import type { ModelosIa } from '../modelos.js';
import { limparTexto } from '../sanitizar.js';
import { baseDoCasoDoCalendario, type CasoDoCalendario, pedidoDaTrocaDoCaso, pedidoDoCasoDoCalendario } from './conteudo.js';
import type { AlvoDoEval, RespostaDoEval } from './responder.js';

// Um caso de eval do calendário do plano de conteúdo num modelo de verdade: o MESMO prompt, o mesmo contexto (depois das
// instruções, como o gateway manda numa chamada única), a mesma mensagem (o pedido em palavras do código, sem texto livre
// da pessoa) e o mesmo schema da produção, sem ferramenta nenhuma e com a mesma limpeza de dado pessoal. Não passa pelo
// gateway, como os outros evals: eval não é uso de empresa nenhuma; o custo sai no relatório do eval. O calendário é
// longo (até 31 dias): a saída tem mais folga que a das outras tarefas.
// A correção (PC16, parte 2; a saída (b)) vale aqui como na produção: quando a conferência tira item e falta item para o
// mix, a segunda chamada, com as mesmas funções do worker, pede só os que faltam; o avaliador recebe o calendário junto
// quando ele vale, e os tokens das duas chamadas somam. Na troca, nenhuma correção (a produção não tem).

type Tokens = RespostaDoEval['tokens'];

const tokensDe = (u: { inputTokens?: number; outputTokens?: number } | undefined): Tokens => ({ entrada: u?.inputTokens ?? 0, saida: u?.outputTokens ?? 0 });

export async function responderCalendario(modelos: ModelosIa, alvo: AlvoDoEval, caso: CasoDoCalendario): Promise<RespostaDoEval> {
  const model = modelos.modelo(alvo.provider, alvo.model);
  if (!model) throw new Error(`eval: sem credencial para ${alvo.provider}`);
  if (!modelos.atendeARegiao(alvo.provider, alvo.model)) throw new Error(`eval: ${alvo.model} não aceita rodar só nos Estados Unidos (AI_INFERENCE_GEO=us)`);
  const providerOptions = modelos.opcoes(alvo.provider, alvo.model, alvo.effort ?? null);
  const instrucoes = (p: PedidoDoCalendario) =>
    modelos.sistema(alvo.provider, limparTexto(PROMPT_ESTRATEGISTA_CONTEUDO.content).texto, limparTexto(contextoDoCalendario(p)).texto, false);
  const comum = () => ({
    model,
    abortSignal: AbortSignal.timeout(alvo.timeoutMs ?? 180_000),
    maxRetries: 2,
    telemetry: { isEnabled: false },
    ...(providerOptions ? { providerOptions } : {}),
  });
  // No caso com troca, o pedido da troca e a mensagem dela, como a fila das trocas manda (PC5, parte 3b).
  const troca = pedidoDaTrocaDoCaso(caso);
  const pedido = troca?.pedido ?? pedidoDoCasoDoCalendario(caso);
  const mensagem = troca ? mensagemDaTroca(troca.item) : mensagemDoCalendario(pedido);
  let objeto: unknown;
  let tokens: Tokens;
  try {
    const r = await generateText({
      ...comum(),
      instructions: instrucoes(pedido),
      messages: [{ role: 'user', content: limparTexto(mensagem).texto }],
      output: Output.object({ schema: RespostaDoCalendario }),
      maxOutputTokens: alvo.maxOutputTokens ?? 6000,
    });
    objeto = r.output;
    tokens = tokensDe(r.totalUsage);
  } catch (err) {
    // Fora do formato: o avaliador reprova por `formato`, com o que o modelo escreveu.
    if (NoObjectGeneratedError.isInstance(err)) return { saida: err.text ?? '', tokens: tokensDe(err.usage) };
    throw err;
  }
  if (troca) return { saida: JSON.stringify(objeto), tokens };

  const base = baseDoCasoDoCalendario(caso);
  const correcao = correcaoDoCalendario(objeto, pedido, base);
  if (!correcao) return { saida: JSON.stringify(objeto), tokens, chamadas: 1 };
  let bruto: unknown;
  let daCorrecao: Tokens;
  try {
    const r = await generateText({
      ...comum(),
      instructions: instrucoes(correcao.pedido),
      messages: [{ role: 'user', content: limparTexto(correcao.mensagem).texto }],
      output: Output.object({ schema: RespostaDaCorrecao }),
      maxOutputTokens: tetoDeSaidaDaCorrecao(correcao.faltam),
    });
    bruto = r.output;
    daCorrecao = tokensDe(r.totalUsage);
  } catch (err) {
    // A correção fora do formato não junta nada: fica a primeira resposta, como na produção.
    if (!NoObjectGeneratedError.isInstance(err)) throw err;
    bruto = err.text ?? '';
    daCorrecao = tokensDe(err.usage);
  }
  const c = calendarioCorrigido(calendarioDaResposta(objeto, pedido, base), correcao, bruto, pedido, base);
  return {
    saida: JSON.stringify(c.resposta ?? objeto),
    tokens: { entrada: tokens.entrada + daCorrecao.entrada, saida: tokens.saida + daCorrecao.saida },
    chamadas: 2,
  };
}
