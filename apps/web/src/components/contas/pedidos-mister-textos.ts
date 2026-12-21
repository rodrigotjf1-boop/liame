import type { MisterPlanRequest, MisterPlanRequestsResponse } from '@liame/contracts';
import { usdDeMicros } from '@/components/equipe/textos';
import { dataCompleta, quandoComHora } from '@/lib/formato';
import { microsDoTeto } from './chave-de-ia-textos';

// Contas conectadas › Regem › "Pedidos de plano pelo Mister" (P55, aprovado em 21/12/2026; D-PC-97 a D-PC-102): os textos,
// as conferências dos dois limites e a frase de cada desfecho. Puro, sem React.

/** A permissão, com o nome que o presidente lê na página do Regem. */
export const PERMISSAO_NO_REGEM = 'Buscar os pedidos de plano que você faz ao Mister';
/** Os limites de `MISTER_PLAN_LIMITS` (`@liame/contracts`): o servidor confere de novo. */
export const FAIXA_DO_CUSTO = { min: 100_000, max: 20_000_000 } as const;
export const FAIXA_DO_MES = { min: 1, max: 10 } as const;

export type Tom = 'concluido' | 'aguardando' | 'espera' | 'perigo' | 'info';
export type Selo = { rotulo: string; tom: Tom };

export type SituacaoDoBloco = 'desligado' | 'ligado' | 'permissao';
export function situacaoDoBloco(d: Pick<MisterPlanRequestsResponse, 'enabled' | 'permission'>): SituacaoDoBloco {
  if (!d.enabled) return 'desligado';
  return d.permission === 'liberada' ? 'ligado' : 'permissao';
}
export const SELO_DO_BLOCO: Record<SituacaoDoBloco, Selo> = {
  desligado: { rotulo: 'Desligado', tom: 'espera' },
  ligado: { rotulo: 'Ligado', tom: 'concluido' },
  permissao: { rotulo: 'Falta a permissão', tom: 'aguardando' },
};

/** "Até 3 (1 já usado neste mês)". */
export function pedidosPorMes(d: Pick<MisterPlanRequestsResponse, 'monthly_limit' | 'used_this_month'>): string {
  const usados = d.used_this_month;
  return `Até ${d.monthly_limit}${usados > 0 ? ` (${usados} já ${usados === 1 ? 'usado' : 'usados'} neste mês)` : ''}`;
}

/** "Ana Souza, hoje, 10:12"; sem o nome (a pessoa saiu do Liame), só a data. */
export function ligadoPor(d: Pick<MisterPlanRequestsResponse, 'enabled_by' | 'enabled_at'>, agora: Date): string {
  const quando = d.enabled_at ? quandoComHora(d.enabled_at, agora) : null;
  return [d.enabled_by ?? 'Alguém que já saiu do Liame', quando].filter(Boolean).join(', ');
}

// ---------------------------------------------------------------- os dois limites

/** O limite gravado, como a pessoa edita ("1,00"). */
export const custoParaEditar = (micros: number): string => (micros / 1_000_000).toFixed(2).replace('.', ',');

/** O digitado em micros de dólar, dentro da faixa; nulo no que não serve. */
export function custoDigitado(v: string): number | null {
  const micros = microsDoTeto(v);
  if (micros === null || micros < BigInt(FAIXA_DO_CUSTO.min) || micros > BigInt(FAIXA_DO_CUSTO.max)) return null;
  return Number(micros);
}
export const ERRO_DO_CUSTO = 'Use um valor de 0,10 a 20,00.';

export function mesDigitado(v: string): number | null {
  const t = v.trim();
  if (!/^\d{1,3}$/.test(t)) return null;
  const n = Number(t);
  return n >= FAIXA_DO_MES.min && n <= FAIXA_DO_MES.max ? n : null;
}
export const ERRO_DO_MES = 'Use um número de 1 a 10.';

// ---------------------------------------------------------------- os pedidos

const ddmm = (dia: string): string => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;

/** "De 11/02 a 10/03 · 12 postagens". */
export function periodoDoPedido(p: Pick<MisterPlanRequest, 'from' | 'to' | 'posts'>): string {
  return `De ${ddmm(p.from)} a ${ddmm(p.to)} · ${p.posts} ${p.posts === 1 ? 'postagem' : 'postagens'}`;
}

export const pedidoPor = (p: Pick<MisterPlanRequest, 'requested_by' | 'requested_at'>, agora: Date): string => `Pedido por ${p.requested_by}, ${quandoComHora(p.requested_at, agora)}`;

/** O selo do pedido: o plano que nasceu, como está agora, ou por que não nasceu. */
export function seloDoPedido(p: Pick<MisterPlanRequest, 'status' | 'plan'>): Selo {
  if (p.status === 'recebido' || p.status === 'montando') return { rotulo: 'Montando', tom: 'info' };
  if (p.status !== 'pronto') return { rotulo: 'Não foi feito', tom: 'perigo' };
  switch (p.plan?.status) {
    case 'proposto':
      return { rotulo: 'Esperando aprovação', tom: 'aguardando' };
    case 'aprovado':
    case 'encerrado':
      return { rotulo: 'Aprovado', tom: 'concluido' };
    case 'recusado':
      return { rotulo: 'Recusado', tom: 'espera' };
    case 'cancelado':
      return { rotulo: 'Cancelado', tom: 'espera' };
    default:
      return { rotulo: 'Feito', tom: 'espera' };
  }
}

/** O motivo mais fino do Liame, com o que resolver; sem ele, o motivo que o Regem disse a quem pediu. */
const PELO_DETALHE: Record<string, string> = {
  'stories-desligados': 'Os Stories estão desligados nesta conta.',
  formato_fora_do_plano: 'O pedido tinha um formato que o plano de conteúdo não faz.',
  quantidade_alta: 'O pedido tinha postagens demais para um plano só.',
  periodo_passado: 'O período pedido já tinha acabado.',
  periodo_longo: 'O período pedido passa de 31 dias, o máximo de um plano.',
  sem_plano_anterior: 'Esta marca ainda não teve um plano aprovado. O primeiro é pedido na Agenda, e os próximos seguem a forma dele.',
  forma_do_plano_atual: 'O jeito de criar do plano atual não serve mais. Peça o próximo pela Agenda.',
  ia_desligada: 'O Estrategista está desligado ou pausado nesta marca.',
  sem_responsavel: 'Não há mais, no Liame, quem responda por este pedido. Ligue de novo os pedidos pelo Mister.',
  conta_suspensa: 'A conta desta marca está suspensa por uma mensalidade em aberto.',
  nao_deu_tempo: 'A montagem não terminou na hora que o pedido vale. O plano foi cancelado.',
  plano_cancelado: 'O plano foi cancelado antes de ficar pronto.',
  plano_recusado: 'O plano foi recusado.',
};
const PELO_MOTIVO: Record<string, string> = {
  limite_do_mes: 'O limite de pedidos do mês já tinha sido usado.',
  limite_de_custo: 'A estimativa passava do limite de IA por plano. Dá para pedir na Agenda, ou aumentar o limite aqui.',
  formato_desligado: 'O pedido tinha um formato que está desligado nesta conta.',
  conta_desconectada: 'O Instagram desta marca não estava conectado.',
  funcao_desligada: 'Os pedidos pelo Mister estavam desligados.',
  montagem_falhou: 'O Estrategista não conseguiu montar o calendário.',
};

export function motivoDoPedido(p: Pick<MisterPlanRequest, 'status' | 'reason' | 'detail'>): string {
  if (p.status === 'ja_havia') return 'Já havia um plano para esses dias.';
  if (p.status === 'vencido') return 'O pedido vale por 1 hora, e não deu tempo. Um pedido vencido não é feito depois.';
  const dele = p.detail && Object.hasOwn(PELO_DETALHE, p.detail) ? PELO_DETALHE[p.detail] : null;
  return dele ?? (p.reason && Object.hasOwn(PELO_MOTIVO, p.reason) ? PELO_MOTIVO[p.reason]! : 'O Liame não conseguiu fazer este pedido. Peça o plano pela Agenda.');
}

/** O que aconteceu, em uma frase: o custo e a aprovação do plano que nasceu, ou o motivo. */
export function desfechoDoPedido(p: MisterPlanRequest): string {
  if (p.status === 'recebido' || p.status === 'montando') return 'O Estrategista está montando o calendário.';
  if (p.status !== 'pronto') return motivoDoPedido(p);
  if (!p.plan) return 'O plano deste pedido não existe mais no Liame.';
  const custo = `Custo: ${usdDeMicros(BigInt(Math.round(p.plan.ai_cost_usd * 1_000_000)))}.`;
  return p.plan.approved_at ? `${custo} Aprovado no Liame em ${dataCompleta(p.plan.approved_at)}.` : custo;
}

const NOTAS: Record<string, string> = {
  objetivo_do_plano_atual: 'O objetivo ficou o do plano anterior.',
  sem_o_produto: 'O produto em destaque não foi achado nas vendas da marca, e o plano saiu sem ele.',
  comeca_hoje: 'O período pedido já tinha começado, e o plano começa no dia do pedido.',
};
/** O que do pedido não entrou no plano como veio; só no que virou plano. */
export function notasDoPedido(p: Pick<MisterPlanRequest, 'status' | 'notes'>): string[] {
  if (p.status !== 'pronto' && p.status !== 'montando') return [];
  return p.notes.flatMap((n) => (Object.hasOwn(NOTAS, n) ? [NOTAS[n]!] : []));
}
