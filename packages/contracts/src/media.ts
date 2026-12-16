import { z } from 'zod';
import { ActionStatus } from './actions.js';

// Dados de mídia lidos das plataformas (A2, G7): frescor de cada conta e o último valor de cada métrica.
// Todo número sai com o frescor da fonte (A2-5). Listas que crescem vão como texto nas respostas (V23).

const Slug = z.string().regex(/^[a-z0-9_]+$/);
const Dia = z.iso.date();

export const MediaFreshnessQuery = z.strictObject({ brand_id: z.uuid().optional() });
export type MediaFreshnessQuery = z.infer<typeof MediaFreshnessQuery>;

export const DatasetFreshness = z.strictObject({
  /** `metricas` ou `entidades`. */
  dataset: Slug,
  /** `fresh`, `delayed`, `stale` ou `unknown` (nunca sincronizou). */
  freshness: Slug,
  last_success_at: z.string().nullable(),
  last_attempt_at: z.string().nullable(),
  /** Motivo curto da última falha, sem dado da plataforma. */
  last_error: z.string().nullable(),
  /** Próxima leitura prevista. */
  next_at: z.string().nullable(),
});
export type DatasetFreshness = z.infer<typeof DatasetFreshness>;

export const AccountFreshness = z.strictObject({
  connected_account_id: z.uuid(),
  brand_id: z.uuid(),
  provider: Slug,
  name: z.string(),
  status: Slug,
  status_reason: z.string().nullable(),
  datasets: z.array(DatasetFreshness),
});
export type AccountFreshness = z.infer<typeof AccountFreshness>;

export const MediaFreshnessResponse = z.strictObject({ items: z.array(AccountFreshness) });
export type MediaFreshnessResponse = z.infer<typeof MediaFreshnessResponse>;

export const MediaMetricsQuery = z.strictObject({
  from: Dia,
  to: Dia,
  brand_id: z.uuid().optional(),
  connected_account_id: z.uuid().optional(),
  level: z.enum(['account', 'campaign', 'ad_group', 'ad']).optional(),
  /** Um nome de métrica (ex.: `spend`); sem ele, todas. */
  metric: z.string().regex(/^[a-z0-9_.:]+$/).max(120).optional(),
  limit: z.coerce.number().int().min(1).max(5000).default(1000),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
});
export type MediaMetricsQuery = z.infer<typeof MediaMetricsQuery>;

export const MediaMetricPoint = z.strictObject({
  connected_account_id: z.uuid(),
  provider: Slug,
  level: Slug,
  external_entity_id: z.string(),
  entity_id: z.uuid().nullable(),
  metric_date: z.string(),
  metric_name: z.string(),
  /** Janela de atribuição declarada; vazio = métrica sem janela. */
  attribution_window: z.string(),
  /** Valor exato em texto (sem perder precisão). */
  value: z.string(),
  currency: z.string().nullable(),
  /** `ok`, `parcial` ou `estimado`. */
  quality: Slug,
  /** Última leitura e última vez que o número mudou. */
  observed_at: z.string(),
  changed_at: z.string(),
  /** Frescor da fonte deste número (`fresh`, `delayed`, `stale`, `unknown`). */
  freshness: Slug,
});
export type MediaMetricPoint = z.infer<typeof MediaMetricPoint>;

export const MediaMetricsResponse = z.strictObject({
  items: z.array(MediaMetricPoint),
  has_more: z.boolean(),
});
export type MediaMetricsResponse = z.infer<typeof MediaMetricsResponse>;

export const MediaAttentionQuery = z.strictObject({ brand_id: z.uuid().optional() });
export type MediaAttentionQuery = z.infer<typeof MediaAttentionQuery>;

/**
 * A recomendação por trás de uma sugestão da Atenção. `request` é o corpo de `POST /v1/actions` para pedir a mudança
 * (falta só o `recommendation_id`, que é o `id` daqui); vem nulo quando não dá para pedir por aqui: quem lê não
 * pode operar campanhas, a plataforma não é escrita pelo Liame, a escrita está desligada para a conta, ou a campanha
 * não tem verba diária própria para mudar.
 */
export const AttentionRecommendation = z.strictObject({
  id: z.uuid(),
  /** O nome da campanha na leitura mais recente: é o título da gaveta do pedido. */
  campaign_name: z.string(),
  request: z
    .strictObject({ tool: Slug, provider: Slug, account_id: z.string(), resource_id: z.string(), params: z.record(z.string(), z.unknown()) })
    .nullable(),
  /**
   * O pedido mais recente que nasceu desta recomendação, em qualquer situação; nulo se ninguém pediu (ou se quem lê não
   * vê os pedidos). `agent_key`: o funcionário de IA que pediu, no modo Aprovação (nulo no pedido de uma pessoa);
   * `requested_by`: quem pediu (no pedido do funcionário, a pessoa que o deixou pedir).
   */
  action: z.strictObject({ id: z.uuid(), status: ActionStatus, created_at: z.string(), agent_key: Slug.nullable(), requested_by: z.uuid() }).nullable(),
  /**
   * Só no modo Aprovação, quando o Gestor de tráfego tentou fazer o pedido desta recomendação e não conseguiu: o código
   * do problema (`plataforma-indisponivel`, `teto-nao-definido`, `acao-duplicada`…), o motivo em palavras e a hora da
   * tentativa. Ele não tenta de novo sozinho; a pessoa ainda pode pedir.
   */
  not_requested: z.strictObject({ code: z.string(), detail: z.string(), at: z.string() }).optional(),
});
export type AttentionRecommendation = z.infer<typeof AttentionRecommendation>;

export const AttentionItem = z.strictObject({
  /**
   * Mídia: `conta_desconectada`, `conta_sem_permissao`, `conta_com_erro`, `dado_atrasado`, `reconectar_em_breve`,
   * `gasto_fora_do_normal`, `campanha_parou` ou `versao_api`. Ciclo fechado (F9): os quatro primeiros com o
   * `provider` `regem`, e `vendas_nao_conectadas`, `plataforma_nao_informada`, `anuncio_sem_rastreio`,
   * `campanha_sem_cupom`, `vendas_nao_medidas`, `campanha_sem_pedido`, `cupom_sem_uso`, `margem_desconhecida`
   * ou `plataforma_x_caixa`. Fora do normal (A3, I6): `vendas_fora_do_normal`,
   * `gasto_da_campanha_fora_do_normal` e `custo_por_pedido_fora_do_normal`. A conferência do gasto de uma mudança do
   * Liame (A4, X4): `gasto_acima_da_verba`. O ritmo da semana (plano da região, R7), por campanha ou conjunto da Meta:
   * `ritmo_gasto_acima` (os 7 dias até ontem gastaram mais do que a soma da verba de cada dia, com a folga),
   * `ritmo_sem_volta` (o ritmo acabou ou foi parado e a verba ainda não voltou à de antes), `ritmo_campanha_saiu`
   * (alguém mexeu por fora e o Liame não muda mais a verba dela na semana) e, com o horário (R7, parte 2b),
   * `ritmo_pausada` (o Liame a pausou fora da janela dos pedidos e não conseguiu ligar de novo: ela está sem anúncios).
   * O teste de criativo (plano da região, R8),
   * um aviso por teste: `teste_com_vencedor` (um criativo venceu, e o outro continua gastando até alguém pedir a pausa
   * dele ou encerrar o teste), `teste_sem_vencedor` (o teste acabou no último dia, e os dois ficam como estão até
   * alguém encerrar o teste) e `teste_interrompido` (mexeram nele por fora, ou os cupons não saíram, e o Liame parou
   * de medir). Nenhum tem prazo com a campanha de teste no ar; sem ela, o interrompido sai em 14 dias. O teste de
   * região (R8, D-RG-102): `teste_regiao_com_resultado` (a medida gravou o resultado: a faixa do que o anúncio traz no
   * bairro, ou o motivo de não haver conta), só informação, por 14 dias depois da medida, sem `campaign_id`. A recomendação da sombra numa ação
   * que saiu de Sombra (A3, I13): `sugestao_pausar_campanha`, `sugestao_reduzir_verba` e `sugestao_aumentar_verba`.
   * As vendas informadas ao Google que pararam sem ninguém mandar parar (A5, Y1): `vendas_google_sem_permissao` e
   * `vendas_google_recusadas`, com a conta do Google Ads em `connected_account_id`. O Perfil da Empresa no Google (A6,
   * Z1), só para a marca com a função ligada: `perfil_lojas_por_ligar` (a autorização do Google alcança lojas do perfil
   * e a marca não ligou nenhuma) e `avaliacao_sem_resposta` (avaliações de 1 ou 2 estrelas feitas nos últimos 30 dias e
   * ainda sem resposta, com a loja em `connected_account_id`); `resposta_recusada` (Z2: as respostas a avaliações que
   * o Google recusou nos últimos 30 dias e que por isso não aparecem no perfil, com a loja em `connected_account_id`);
   * a loja do perfil que parou de ser lida usa `conta_desconectada`, `conta_sem_permissao` e `conta_com_erro`, com
   * `provider` nulo. O plano de conteúdo (PC8; D-PC-28), só para a marca com a função `plano_conteudo` ligada:
   * `plano_conteudo_no_fim` (o plano aprovado termina dentro do prazo do aviso, `DIAS_DO_AVISO_DO_FIM` no servidor, e não
   * há o próximo pedido) e, desde a parte 2,
   * `plano_conteudo_ajuste` (o ajuste da segunda-feira espera a decisão, até vencer), sem conta, campanha nem `provider`.
   */
  kind: Slug,
  /** `critica`, `atencao` ou `info`. */
  severity: Slug,
  title: z.string(),
  detail: z.string(),
  /** O que fazer, em uma frase. */
  action: z.string(),
  connected_account_id: z.uuid().nullable(),
  campaign_id: z.uuid().nullable(),
  provider: Slug.nullable(),
  /** A marca do aviso: é com ela que a tela pede a explicação (`POST /v1/ai/explain/attention`). Nula no aviso da empresa inteira (autorização vencendo, versão de API). */
  brand_id: z.uuid().nullable(),
  /**
   * Só nas sugestões do Gestor de tráfego, e só na leitura da tela (A4, X3): a recomendação de que o aviso fala, o
   * pedido que a pessoa pode fazer por ela e o pedido mais recente que já nasceu dela.
   */
  recommendation: AttentionRecommendation.optional(),
  /**
   * Só nos avisos do ritmo da semana, e só na leitura da tela (plano da região, R7): o ritmo de que o aviso fala e o
   * pedido dele em Aprovações, que é onde se acompanha e se para (nulo para quem não vê os pedidos).
   */
  rhythm: z.strictObject({ id: z.uuid(), action_id: z.uuid().nullable() }).optional(),
  /**
   * Só nos avisos do teste de criativo e do resultado do teste de região, e só na leitura da tela (plano da região, R8):
   * o teste de que o aviso fala e o pedido dele em Aprovações, que é onde se acompanha (no de criativo, também se pede a
   * pausa do criativo que perdeu e se encerra; nulo para quem não vê os pedidos).
   */
  test: z.strictObject({ id: z.uuid(), action_id: z.uuid().nullable() }).optional(),
  /**
   * Só no aviso do ajuste da semana do plano de conteúdo, e só na leitura da tela, para quem vê o plano (PC8, parte 2): o
   * plano e o ajuste de que o aviso fala. A página do ajuste fica na Agenda (`/agenda/plano/ajuste?plano=`).
   */
  content_plan: z.strictObject({ id: z.uuid(), adjustment_id: z.uuid() }).optional(),
});
export type AttentionItem = z.infer<typeof AttentionItem>;

export const MediaAttentionResponse = z.strictObject({
  /** Mais grave primeiro. */
  items: z.array(AttentionItem),
  generated_at: z.string(),
});
export type MediaAttentionResponse = z.infer<typeof MediaAttentionResponse>;
