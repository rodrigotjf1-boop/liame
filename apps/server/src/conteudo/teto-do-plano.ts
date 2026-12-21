import { CONTENT_PLAN_AI_SHARES, type ContentPlanAiShare, type ContentPlanForm, type ContentPlanMaterialCheck, custoDasFormas } from '@liame/contracts';
import { type SQL, sql } from 'drizzle-orm';

// O teto de custo do plano (D-PC-79; `plano-conteudo.md` §19.5; P51 v3, "O plano parou em 120% da estimativa"; migration
// 0207, parte 5). A estimativa é a que a pessoa viu ao pedir: a conta de `custoDasFormas` (a mesma da gaveta "Planejar
// conteúdo", V74), refeita no servidor sobre a conferência do material do pedido. O teto é 120% dela. Quando o gasto de IA
// do plano (`content_plan.ai_cost_usd_micros`, que já soma o calendário, os textos, as leituras e as peças) chega ao teto,
// as filas da criação e dos ajustes não começam peça nova: a peça que espera fica na fila, e o resto do plano já pode ser
// decidido. "Continuar" sobe o teto em US$ 0,30 (o botão do protótipo). O `ai_budget` da empresa e a franquia do DMS Graph
// continuam conferidos antes de cada chamada, como antes.

/** O teto sobre a estimativa: 120% dela (D-PC-79). */
export const TETO_SOBRE_A_ESTIMATIVA = 1.2;
/** Quanto o "Continuar" sobe o teto: US$ 0,30 (o protótipo P51 v3). */
export const MAIS_AO_CONTINUAR_USD_MICROS = 300_000n;

/** A estimativa e o teto do plano, em micros de dólar; nulo quando a conta dá zero (o plano sem peça não tem teto). */
export function tetoDoPedido(e: {
  conferencia: Pick<ContentPlanMaterialCheck, 'formats'>;
  nivel: ContentPlanForm;
  parte: number | null;
  ajustar: boolean;
  fonte: { source: 'chave' | 'graph' | null; video: unknown; cota?: { imagens: number; segundos: number } | null } | null;
  direcao: boolean;
}): { estimativa: bigint; teto: bigint } | null {
  const fonte = e.fonte?.source ?? null;
  const parte = (CONTENT_PLAN_AI_SHARES as readonly number[]).includes(e.parte ?? -1) ? (e.parte as ContentPlanAiShare) : 50;
  const contas = custoDasFormas({
    conferencia: e.conferencia,
    fonte,
    video: e.fonte?.video != null,
    restam: fonte === 'graph' && e.fonte?.cota ? e.fonte.cota : null,
    parte,
    ajustar: e.ajustar,
    direcao: e.direcao,
  });
  const usd = contas.formas[e.nivel].usd;
  if (!(usd > 0)) return null;
  const estimativa = BigInt(Math.round(usd * 1_000_000));
  const teto = BigInt(Math.ceil(usd * TETO_SOBRE_A_ESTIMATIVA * 1_000_000));
  return estimativa > 0n ? { estimativa, teto: teto < estimativa ? estimativa : teto } : null;
}

/**
 * O teto com o limite do pedido pelo Mister (P55; D-PC-99), conferido ANTES de gastar: a estimativa acima do limite devolve
 * `acima` (o plano não nasce); o teto nunca passa do limite; e o plano sem estimativa (a conta deu zero) leva o limite como
 * teto, para as filas pararem nele. Sem limite (o pedido pela tela), o teto de sempre. Em micros de dólar.
 */
export function tetoComLimite(custo: { estimativa: bigint; teto: bigint } | null, limite: bigint | null): { estimativa: bigint; teto: bigint } | null | 'acima' {
  if (limite === null) return custo;
  if (custo === null) return { estimativa: 1n, teto: limite };
  if (custo.estimativa > limite) return 'acima';
  return { estimativa: custo.estimativa, teto: custo.teto > limite ? limite : custo.teto };
}

/**
 * O plano chegou ao teto (a condição vai no `where` da reserva das filas, antes do `limit`, V84): só os planos com teto, e
 * o gasto igual ou acima dele. `p` é o alias de `liame.content_plan` na consulta.
 */
export const planoNoTeto = (p: SQL): SQL =>
  sql`(${p}.ai_cost_cap_usd_micros is not null and coalesce(${p}.ai_cost_usd_micros, 0) >= ${p}.ai_cost_cap_usd_micros)`;

/** O teto na resposta do plano (D-PC-79): a estimativa, o teto e se a criação parou nele; nulo nos planos sem teto. */
export function tetoParaResposta(l: { ai_cost_estimate_usd_micros: string | number | null; ai_cost_cap_usd_micros: string | number | null; ai_cost_usd_micros: string | number | null }) {
  if (l.ai_cost_estimate_usd_micros === null || l.ai_cost_cap_usd_micros === null) return null;
  const teto = BigInt(l.ai_cost_cap_usd_micros);
  const gasto = BigInt(l.ai_cost_usd_micros ?? 0);
  return {
    estimate_usd_micros: Number(l.ai_cost_estimate_usd_micros),
    cap_usd_micros: Number(teto),
    reached: gasto >= teto,
  };
}
