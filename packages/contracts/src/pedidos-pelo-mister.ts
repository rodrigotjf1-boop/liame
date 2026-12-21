import { z } from 'zod';

// O pedido do próximo plano pelo Mister (P55; `docs/plano-conteudo.md` §20; D-PC-97 a D-PC-102, aprovadas em 21/12/2026):
// um presidente da loja pede "um igual" pelo WhatsApp do Mister do Regem, e o Liame monta. Aqui está o que a tela Contas
// conectadas lê e muda, marca por marca: ligado ou não (nasce desligado), os dois limites e os últimos pedidos com o que
// aconteceu com cada um. Quem pede é do Regem; o Liame só mostra o nome.

/** Os limites que quem administra as contas muda (D-PC-99): o de início e a faixa de cada um. */
export const MISTER_PLAN_LIMITS = {
  /** O limite de IA de um plano pedido pelo Mister, em micros de dólar: US$ 1,00 de início, de US$ 0,10 a US$ 20,00. */
  cost_usd_micros: { default: 1_000_000, min: 100_000, max: 20_000_000 },
  /** Quantos pedidos viram plano por mês, por marca: 3 de início, de 1 a 10. */
  per_month: { default: 3, min: 1, max: 10 },
  /** Os pedidos que a tela mostra: os dos últimos 90 dias. */
  history_days: 90,
  /** Quantos deles a resposta traz, do mais novo ao mais antigo (`requests_total` diz quantos são). */
  history_items: 100,
} as const;

const Codigo = z.string().regex(/^[a-z][a-z0-9_-]*$/).max(60);
const Dia = z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/);
const LimiteDeCusto = z.int().min(MISTER_PLAN_LIMITS.cost_usd_micros.min).max(MISTER_PLAN_LIMITS.cost_usd_micros.max);
const LimiteDoMes = z.int().min(MISTER_PLAN_LIMITS.per_month.min).max(MISTER_PLAN_LIMITS.per_month.max);

export const MisterPlanRequestsQuery = z.strictObject({ brand_id: z.uuid() });
export type MisterPlanRequestsQuery = z.infer<typeof MisterPlanRequestsQuery>;

/** Um pedido feito pelo Mister e o que aconteceu com ele. */
export const MisterPlanRequest = z.strictObject({
  id: z.uuid(),
  /** O período pedido, ou o do plano que nasceu (o pedido que começava no passado começa hoje). */
  from: Dia,
  to: Dia,
  /** Quantas postagens: as pedidas, ou as do plano depois de montado. */
  posts: z.int().min(0),
  /**
   * `recebido` e `montando` (o Liame ainda trabalha nele), `pronto` (o plano nasceu), `nao_deu` (com `reason`), `ja_havia`
   * (já existe um plano para o período) ou `vencido` (não deu tempo: não é feito depois).
   */
  status: Codigo,
  /** Só no `nao_deu`: o motivo que o Regem disse a quem pediu (`limite_do_mes`, `limite_de_custo`, `funcao_desligada`…). */
  reason: Codigo.nullable(),
  /** Só no `nao_deu`: o motivo mais fino, para a tela dizer o que resolver (`sem_plano_anterior`, `periodo_longo`…). */
  detail: Codigo.nullable(),
  /** O que do pedido não entrou no plano como veio: `objetivo_do_plano_atual`, `sem_o_produto` ou `comeca_hoje`. */
  notes: z.array(Codigo).max(10),
  /** O nome de quem pediu no Regem: só para mostrar. */
  requested_by: z.string().max(60),
  requested_at: z.iso.datetime(),
  /** O plano que nasceu do pedido, como está agora; nulo sem ele. */
  plan: z
    .strictObject({
      id: z.uuid(),
      status: Codigo,
      /** Quanto a IA custou até agora, em dólar. */
      ai_cost_usd: z.number().min(0),
      approved_at: z.iso.datetime().nullable(),
      approved_by: z.string().max(200).nullable(),
    })
    .nullable(),
});
export type MisterPlanRequest = z.infer<typeof MisterPlanRequest>;

export const MisterPlanRequestsResponse = z.strictObject({
  brand_id: z.uuid(),
  /** As funções da distribuição estão ligadas e a marca tem uma loja do Regem conectada. Falso: a tela não mostra o bloco. */
  available: z.boolean(),
  /** A escolha da marca: nasce desligada. */
  enabled: z.boolean(),
  /**
   * A permissão "Buscar os pedidos de plano" na ligação com o Regem: `liberada` (em ao menos uma loja) ou `falta` (um
   * presidente libera no Regem, e até lá nenhum pedido chega).
   */
  permission: Codigo,
  cost_limit_usd_micros: LimiteDeCusto,
  monthly_limit: LimiteDoMes,
  /** Quantos pedidos já viraram plano neste mês, no fuso da marca. */
  used_this_month: z.int().min(0),
  enabled_by: z.string().max(200).nullable(),
  enabled_at: z.iso.datetime().nullable(),
  requests: z.array(MisterPlanRequest).max(MISTER_PLAN_LIMITS.history_items),
  requests_total: z.int().min(0),
});
export type MisterPlanRequestsResponse = z.infer<typeof MisterPlanRequestsResponse>;

/** Ligar, desligar ou mudar os limites. O limite que não vem continua como está. */
export const UpdateMisterPlanSettingsRequest = z.strictObject({
  brand_id: z.uuid(),
  enabled: z.boolean(),
  cost_limit_usd_micros: LimiteDeCusto.optional(),
  monthly_limit: LimiteDoMes.optional(),
});
export type UpdateMisterPlanSettingsRequest = z.infer<typeof UpdateMisterPlanSettingsRequest>;
