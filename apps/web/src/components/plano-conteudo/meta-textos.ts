import type { CONTENT_PLAN_GOAL_METRICS, ContentPlan, ContentPlanGoalProgress, ContentPlanGoalProposal, ContentPlanGoalProposalResponse } from '@liame/contracts';
import { ddmm } from '@/components/agenda/textos';
import type { Objetivo } from './textos';

// A meta do plano na tela (D-PC-15; P47, "A meta" na gaveta e "Meta" no resumo). Quem conta é o servidor
// (`GET /v1/content/plans/goal-proposal` propõe; `goal_progress` do detalhe traz o realizado, o mesmo número que o bloco E do
// resumo do Mister leva, V74): aqui as frases, a conferência do campo e o corpo. Funções puras.

export type MetricaDaMeta = (typeof CONTENT_PLAN_GOAL_METRICS)[number];

/** A métrica da meta de cada objetivo: a mesma do servidor (`meta-do-plano.ts`); outra, ele recusa com 422. */
export const METRICA_DO_OBJETIVO: Readonly<Record<Objetivo, MetricaDaMeta>> = {
  marca: 'alcance_medio_por_post',
  engajamento: 'envios_e_salvos_por_mil',
  seguidores: 'seguidores_por_semana',
  produto: 'pedidos_pelo_link',
  sugerir: 'envios_e_salvos_por_mil',
};

/** A unidade que o campo mostra ao lado do número e o passo do campo (os do P47; os pedidos contam só o link dos posts do plano). */
export const UNIDADE_DA_META: Readonly<Record<MetricaDaMeta, { unidade: string; passo: number }>> = {
  alcance_medio_por_post: { unidade: 'de alcance médio por post', passo: 10 },
  envios_e_salvos_por_mil: { unidade: 'envios e salvos por mil alcançados', passo: 0.1 },
  seguidores_por_semana: { unidade: 'seguidores ganhos por semana', passo: 1 },
  pedidos_pelo_link: { unidade: 'pedidos pelo link dos posts no período', passo: 1 },
};

/** O maior alvo que o servidor aceita. */
export const META_MAXIMA = 1_000_000;

const ehMetrica = (v: string): v is MetricaDaMeta => v in UNIDADE_DA_META;

/** "3,6", "1.150", "38,5": até uma casa, no jeito do Brasil. */
export const numeroDaMeta = (n: number): string => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/** A unidade de uma métrica guardada (a de um plano antigo, que a tela não conhece, aparece como veio). */
export const unidadeDaMeta = (metrica: string): string => (ehMetrica(metrica) ? UNIDADE_DA_META[metrica].unidade : metrica);

/** A leitura da proposta na gaveta. */
export type CargaDaMeta = { estado: 'lendo' } | { estado: 'erro'; mensagem: string } | { estado: 'pronta'; r: ContentPlanGoalProposalResponse };

/** A proposta do objetivo escolhido (uma por objetivo, na resposta). */
export function propostaDoObjetivo(carga: CargaDaMeta, objetivo: Objetivo): ContentPlanGoalProposal | null {
  return carga.estado === 'pronta' ? (carga.r.proposals.find((p) => p.objective === objetivo) ?? null) : null;
}

/** O que o campo recebe da proposta: o alvo como o campo numérico lê ("3.6"); vazio sem proposta. */
export function valorDaProposta(carga: CargaDaMeta, objetivo: Objetivo): string {
  const p = propostaDoObjetivo(carga, objetivo);
  return p?.target !== null && p?.target !== undefined && p.target > 0 ? String(p.target) : '';
}

const SEM_PROPOSTA: Record<string, string> = {
  sem_instagram: 'Sem o Instagram conectado, não dá para propor a meta. Escreva a sua.',
  duas_contas: 'A marca tem duas contas do Instagram conectadas, e não dá para propor a meta por uma delas. Escreva a sua.',
  menos_de_4_semanas: 'A conta ainda não tem 4 semanas de posts, e não dá para propor a meta. Escreva a sua.',
  sem_posts_nas_4_semanas: 'Nenhum post com números nas 4 últimas semanas, e não dá para propor a meta. Escreva a sua.',
  sem_serie_de_4_semanas: 'Ainda não há os seguidores do começo e do fim das 4 últimas semanas, e não dá para propor a meta. Escreva a sua.',
  sem_crescimento: 'A média das 4 últimas semanas ficou em zero, e os 20% a mais não dariam uma meta. Escreva a sua.',
  sem_base_de_pedidos: 'Ainda não há uma base de pedidos pelo link para propor a meta. Escreva a sua: por exemplo, 1 pedido por dia do plano.',
};

/**
 * A dica do campo (com a fonte, D-PC-15): a média das 4 últimas semanas da conta e o período dela, mais 20%; sem a
 * proposta, o porquê, e a pessoa escreve. `tentar`: a leitura falhou e "Tentar de novo" aparece.
 */
export function dicaDaMeta(carga: CargaDaMeta, objetivo: Objetivo): { texto: string; tentar: boolean } {
  if (carga.estado === 'lendo') return { texto: 'Lendo as 4 últimas semanas da conta para propor a meta…', tentar: false };
  if (carga.estado === 'erro') return { texto: `Não deu para propor a meta: ${carga.mensagem} Escreva a sua ou tente de novo.`, tentar: true };
  const p = propostaDoObjetivo(carga, objetivo);
  if (p && p.target !== null && p.base) {
    return {
      texto: `Proposta pelo sistema: a média das 4 últimas semanas da conta (${numeroDaMeta(p.base.value)}, de ${ddmm(p.base.from)} a ${ddmm(p.base.to)}) mais 20%. Você pode mudar.`,
      tentar: false,
    };
  }
  return { texto: (p?.reason && SEM_PROPOSTA[p.reason]) || 'Não deu para propor a meta deste objetivo. Escreva a sua.', tentar: false };
}

/** O alvo escrito como número ("3,6" e "3.6" valem); nulo quando não é número. */
export function alvoDaMeta(meta: string): number | null {
  const t = meta.trim().replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** O que falta no campo da meta (a regra do servidor: maior que zero e até 1.000.000); nulo quando está certo. */
export function conferirMeta(meta: string): string | null {
  const n = alvoDaMeta(meta);
  if (n === null || n <= 0) return 'Diga a meta: um número maior que zero.';
  if (n > META_MAXIMA) return `A meta vai até ${META_MAXIMA.toLocaleString('pt-BR')}.`;
  return null;
}

/** A meta do corpo do pedido: a métrica do objetivo e o alvo; nula sem um alvo válido. */
export function metaDoPedido(objetivo: Objetivo, meta: string): { metric: MetricaDaMeta; target: number } | null {
  const n = alvoDaMeta(meta);
  return n !== null && !conferirMeta(meta) ? { metric: METRICA_DO_OBJETIVO[objetivo], target: n } : null;
}

/** A meta do "Pedir de novo": o alvo do pedido de antes, quando é a métrica do mesmo objetivo; senão, vazio (a proposta preenche). */
export function metaDoPedidoDeAntes(base: Pick<ContentPlan, 'goal'> | null, objetivo: Objetivo): string {
  const g = base?.goal;
  return g && g.metric === METRICA_DO_OBJETIVO[objetivo] && g.target > 0 ? String(g.target) : '';
}

const SITUACAO: Record<string, string> = { no_caminho: 'no caminho da meta', abaixo: 'abaixo da meta', acima: 'acima da meta' };
const SITUACAO_DOS_PEDIDOS: Record<string, string> = { no_caminho: 'no ritmo da meta', abaixo: 'abaixo do ritmo da meta', acima: 'acima do ritmo da meta' };

const SEM_REALIZADO: Record<string, string> = {
  plano_sem_dia_completo: 'o realizado aparece depois do primeiro dia do plano',
  sem_instagram: 'sem o Instagram conectado, o realizado não tem conta',
  duas_contas: 'com duas contas do Instagram conectadas, o realizado não tem conta',
  sem_posts_com_numeros: 'ainda sem post com números no período',
  sem_a_serie_dos_seguidores: 'ainda sem os seguidores do começo do plano e de ontem',
  sem_pedidos: 'ainda sem a conta dos pedidos',
  metrica_sem_conta: 'esta meta não tem conta no sistema',
};

/** A situação do realizado em palavras ("abaixo da meta"; nos pedidos, que somam no período, contra o ritmo da meta). */
export function situacaoEmPalavras(metrica: string, situacao: string): string {
  return (metrica === 'pedidos_pelo_link' ? SITUACAO_DOS_PEDIDOS : SITUACAO)[situacao] ?? situacao;
}

/**
 * A linha "Meta" do resumo do plano (P47): o alvo, a unidade e a média das 4 semanas antes do pedido (a fonte); com o plano
 * aprovado ou encerrado, o realizado até ontem e a situação, ou por que ainda não tem.
 */
export function linhaDaMeta(goal: NonNullable<ContentPlan['goal']>, progresso: ContentPlanGoalProgress | null | undefined): { valor: string; texto: string; realizado: string | null } {
  const base = goal.base ? ` (média das 4 últimas semanas antes do pedido: ${numeroDaMeta(goal.base.value)})` : '';
  let realizado: string | null = null;
  if (progresso) {
    if (progresso.realized !== null && progresso.situation && progresso.to) {
      realizado = `Até ${ddmm(progresso.to)}: ${numeroDaMeta(progresso.realized)}, ${situacaoEmPalavras(progresso.metric, progresso.situation)}.`;
    } else {
      const motivo = (progresso.reason && SEM_REALIZADO[progresso.reason]) || 'o realizado ainda não tem conta';
      realizado = `${motivo.charAt(0).toUpperCase()}${motivo.slice(1)}.`;
    }
  }
  return { valor: numeroDaMeta(goal.target), texto: `${unidadeDaMeta(goal.metric)}${base}`, realizado };
}

/** A meta na linha do cartão do plano aprovado (P47): "Meta: 3,6 envios e salvos por mil alcançados." */
export const metaNaLinha = (goal: ContentPlan['goal']): string => (goal ? ` Meta: ${numeroDaMeta(goal.target)} ${unidadeDaMeta(goal.metric)}.` : '');
