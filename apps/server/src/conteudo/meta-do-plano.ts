import { CONTENT_PLAN_GOAL_METRICS, type CONTENT_PLAN_GOAL_NO_PROPOSAL, type CONTENT_PLAN_GOAL_SITUATIONS, type ContentPlanGoalProgress } from '@liame/contracts';
import type { Tx } from '@liame/database';
import { sql } from 'drizzle-orm';
import { contaConectada } from '../connections/conectada.js';
import { PROVEDOR_INSTAGRAM } from '../connectors/meta/publicacao.js';
import { pedidosDosPosts } from '../results/post-do-pedido.js';
import { instanteLocal, somarDias } from './pecas.js';
import { diasEntre } from './regras.js';
import { alcanceMedioNaJanela, diaEHoraNoFuso, enviosESalvosPorMilNaJanela, type PublicacaoDoRaioX } from './raio-x.js';
import { type DiaDaSerie, seguidoresGanhos, serieDosSeguidores } from './seguidores-da-conta.js';

// A meta do plano de conteúdo (D-PC-15; P47) por código, sem IA: a métrica de cada objetivo, a proposta pela média das 4
// semanas completas até ontem da conta (mais 20%, arredondada ao passo do campo) e o realizado do plano até ontem, com a
// MESMA conta (V74). O realizado é o que a tela do plano mostra e o que o bloco E do resumo do Mister leva.
//
// As contas:
//   - Força da marca: o alcance médio por post (a média da tendência do raio-x, `alcanceMedioNaJanela`);
//   - Engajamento e "Deixar o Liame sugerir": os envios e os salvos por mil alcançados, sobre as somas;
//   - Seguidores: os seguidores ganhos por semana, pela série da região (`seguidores-da-conta.ts`);
//   - Divulgar um produto: os pedidos pelo link dos posts do plano (a conta do bloco C, `pedidosDosPosts`). Não há a base
//     das 4 semanas: o código não propõe, e a pessoa escreve.
// Um objetivo por plano hoje; com a §18.2 (até 3), cada objetivo terá a sua meta pela mesma função.

export type MetricaDaMeta = (typeof CONTENT_PLAN_GOAL_METRICS)[number];
export type SemProposta = (typeof CONTENT_PLAN_GOAL_NO_PROPOSAL)[number];
export type SituacaoDaMeta = (typeof CONTENT_PLAN_GOAL_SITUATIONS)[number];

/** A métrica de cada objetivo (P47: "Deixar o Liame sugerir" propõe a de Engajamento). */
export const METRICA_DO_OBJETIVO: Readonly<Record<string, MetricaDaMeta>> = {
  marca: 'alcance_medio_por_post',
  engajamento: 'envios_e_salvos_por_mil',
  seguidores: 'seguidores_por_semana',
  produto: 'pedidos_pelo_link',
  sugerir: 'envios_e_salvos_por_mil',
};
/** A métrica em palavras: a unidade do campo da meta (P47) e a frase da recusa `meta-fora-do-objetivo`. */
export const NOME_DA_METRICA: Readonly<Record<MetricaDaMeta, string>> = {
  alcance_medio_por_post: 'alcance médio por post',
  envios_e_salvos_por_mil: 'envios e salvos por mil alcançados',
  seguidores_por_semana: 'seguidores ganhos por semana',
  pedidos_pelo_link: 'pedidos pelo link no período',
};
/** A proposta: a média das 4 semanas mais 20% (P47: "a média das 4 últimas semanas da conta mais 20%"). */
export const AUMENTO_DA_META = 0.2;
/** As 4 semanas completas até ontem (as do raio-x). */
export const DIAS_DA_BASE = 28;
/** O passo do campo da meta (P47): a proposta sai arredondada a ele. */
export const PASSO_DA_META: Readonly<Record<MetricaDaMeta, number>> = { alcance_medio_por_post: 10, envios_e_salvos_por_mil: 0.1, seguidores_por_semana: 1, pedidos_pelo_link: 1 };
/** "No caminho": o realizado a menos de 10% da meta, para cima ou para baixo. */
export const FAIXA_DO_CAMINHO = 0.1;

export const ehMetricaDaMeta = (v: string): v is MetricaDaMeta => (CONTENT_PLAN_GOAL_METRICS as readonly string[]).includes(v);

/** O que a conta da meta lê: as publicações do Instagram (as do raio-x), a série dos seguidores e os pedidos pelo link. */
export type DadosDaMeta = {
  /** As publicações do Instagram conectado da marca; nulas sem a conta ou com duas (o motivo em `semPublicacoes`). */
  publicacoes: readonly PublicacaoDoRaioX[] | null;
  semPublicacoes: 'sem_instagram' | 'duas_contas' | null;
  /** A publicação mais antiga guardada (instante ISO); nula sem nenhuma. */
  maisAntiga: string | null;
  serie: readonly DiaDaSerie[];
  /** Os pedidos pelo link dos posts do plano no período (só no realizado); nulo fora dele. */
  pedidos: number | null;
};

const umaCasa = (n: number): number => Math.round(n * 10) / 10;

/** Arredonda ao passo do campo (sem o erro do ponto flutuante: 3,6 e não 3,6000000000000005). */
export function aoPasso(n: number, passo: number): number {
  const casas = passo < 1 ? Math.max(0, Math.ceil(-Math.log10(passo))) : 0;
  const f = 10 ** casas;
  return Math.round(Math.round(n / passo) * passo * f) / f;
}

/** O número da métrica de `de` a `ate` (dias no fuso da loja, inclusive); nulo sem o dado. */
export function medidaDaMeta(metrica: MetricaDaMeta, d: DadosDaMeta, fuso: string, de: string, ate: string): number | null {
  switch (metrica) {
    case 'alcance_medio_por_post':
      return d.publicacoes ? alcanceMedioNaJanela(d.publicacoes, fuso, de, ate) : null;
    case 'envios_e_salvos_por_mil':
      return d.publicacoes ? enviosESalvosPorMilNaJanela(d.publicacoes, fuso, de, ate) : null;
    case 'seguidores_por_semana': {
      const ganhos = seguidoresGanhos(d.serie, de, ate);
      return ganhos === null ? null : umaCasa((ganhos * 7) / (diasEntre(de, ate) + 1));
    }
    case 'pedidos_pelo_link':
      return d.pedidos;
  }
}

/** A janela da base: as 4 semanas completas até ontem. */
export function janelaDaBase(hoje: string): { de: string; ate: string } {
  return { de: somarDias(hoje, -DIAS_DA_BASE), ate: somarDias(hoje, -1) };
}

export type PropostaDaMeta = { metric: MetricaDaMeta; base: { value: number; from: string; to: string } | null; target: number | null; reason: SemProposta | null };

/**
 * A proposta da meta de um objetivo (D-PC-15): a média das 4 semanas completas até ontem mais 20%, ao passo do campo.
 * Sem as 4 semanas de dado, nenhuma proposta, com o motivo (a pessoa escreve a meta).
 */
export function propostaDaMeta(objetivo: string, d: DadosDaMeta, fuso: string, hoje: string): PropostaDaMeta {
  const metric = METRICA_DO_OBJETIVO[objetivo] ?? 'envios_e_salvos_por_mil';
  const { de, ate } = janelaDaBase(hoje);
  const sem = (reason: SemProposta): PropostaDaMeta => ({ metric, base: null, target: null, reason });
  if (metric === 'pedidos_pelo_link') return sem('sem_base_de_pedidos');
  // A regra do raio-x: sem o Instagram conectado, ou com dois, o código não escolhe a conta (os seguidores também).
  if (d.semPublicacoes) return sem(d.semPublicacoes);
  // As 4 semanas de dado: a conta já publicava antes da janela (a leitura guarda até 12 meses).
  if (metric !== 'seguidores_por_semana' && (!d.maisAntiga || diaEHoraNoFuso(d.maisAntiga, fuso).data > de)) return sem('menos_de_4_semanas');
  const valor = medidaDaMeta(metric, d, fuso, de, ate);
  if (valor === null) return sem(metric === 'seguidores_por_semana' ? 'sem_serie_de_4_semanas' : 'sem_posts_nas_4_semanas');
  if (valor <= 0) return sem('sem_crescimento');
  return { metric, base: { value: valor, from: de, to: ate }, target: aoPasso(valor * (1 + AUMENTO_DA_META), PASSO_DA_META[metric]), reason: null };
}

/**
 * A situação do realizado contra a meta: 10% acima ou mais, `acima`; 10% abaixo ou mais, `abaixo`; no meio, `no_caminho`.
 * Os pedidos somam no período: comparados com a parte da meta dos dias que passaram.
 */
export function situacaoDaMeta(metrica: MetricaDaMeta, alvo: number, realizado: number, diasPassados: number, diasDoPlano: number): SituacaoDaMeta {
  const esperado = metrica === 'pedidos_pelo_link' ? (alvo * diasPassados) / Math.max(diasDoPlano, 1) : alvo;
  if (esperado <= 0) return realizado > 0 ? 'acima' : realizado < 0 ? 'abaixo' : 'no_caminho';
  // A diferença em fração da meta, sem o erro do ponto flutuante na borda (3,96 contra 3,6 é 10%, não 9,99…%).
  const diferenca = Math.round(((realizado - esperado) / esperado) * 1e6) / 1e6;
  if (diferenca >= FAIXA_DO_CAMINHO) return 'acima';
  if (diferenca <= -FAIXA_DO_CAMINHO) return 'abaixo';
  return 'no_caminho';
}

/** O realizado da meta do plano até ontem (ou até o fim), com a situação; sem número, o motivo. */
export function progressoDaMeta(
  meta: { metric: string; target: number },
  plano: { from: string; to: string },
  d: DadosDaMeta,
  fuso: string,
  hoje: string,
): ContentPlanGoalProgress {
  const ontem = somarDias(hoje, -1);
  const ate = plano.to < ontem ? plano.to : ontem;
  const base = { metric: meta.metric, target: meta.target, from: plano.from };
  const sem = (reason: string, to: string | null = ate): ContentPlanGoalProgress => ({ ...base, realized: null, to, situation: null, reason });
  if (ate < plano.from) return sem('plano_sem_dia_completo', null);
  if (!ehMetricaDaMeta(meta.metric)) return sem('metrica_sem_conta');
  if (meta.metric !== 'pedidos_pelo_link' && d.semPublicacoes) return sem(d.semPublicacoes);
  const realizado = medidaDaMeta(meta.metric, d, fuso, plano.from, ate);
  if (realizado === null) return sem(meta.metric === 'seguidores_por_semana' ? 'sem_a_serie_dos_seguidores' : meta.metric === 'pedidos_pelo_link' ? 'sem_pedidos' : 'sem_posts_com_numeros');
  const situacao = situacaoDaMeta(meta.metric, meta.target, realizado, diasEntre(plano.from, ate) + 1, diasEntre(plano.from, plano.to) + 1);
  return { ...base, realized: realizado, to: ate, situation: situacao, reason: null };
}

// ---------------------------------------------------------------- a leitura

/**
 * O que a conta da meta lê, na transação da empresa: as publicações do Instagram conectado da marca de `de` a `ate` (com
 * um dia de folga para o fuso; a regra do raio-x: uma conta só, com duas o raio-x não escolhe), a mais antiga guardada e
 * a série dos seguidores. `pedidos`: os pedidos pelo link dos posts do plano, que quem chama conta pela regra do bloco C
 * (`pedidosDoPlano`); nulo fora do realizado.
 */
export async function dadosDaMeta(tx: Tx, brandId: string, de: string, ate: string, pedidos: number | null = null): Promise<DadosDaMeta> {
  const contas = (
    await tx.execute<{ id: string }>(sql`
      select a.id from liame.connected_account a
       where a.brand_id = ${brandId} and a.provider = ${PROVEDOR_INSTAGRAM} and ${contaConectada('a')}
       order by a.connected_at, a.id limit 2`)
  ).rows;
  const serie = await serieDosSeguidores(tx, brandId, de, ate);
  if (contas.length !== 1) return { publicacoes: null, semPublicacoes: contas.length ? 'duas_contas' : 'sem_instagram', maisAntiga: null, serie, pedidos };
  const conta = contas[0]!.id;
  const linhas = (
    await tx.execute<PublicacaoDoRaioX & { published_at: string | Date; metrics_read_at: string | Date | null; reach: string | number | null; shares: string | number | null; saved: string | number | null }>(sql`
      select media_id as id, kind, caption, permalink, published_at, reach, views, likes, comments, saved, shares, metrics_read_at
        from liame.instagram_media
       where connected_account_id = ${conta}
         and published_at >= (${somarDias(de, -1)}::date)::timestamptz and published_at < (${somarDias(ate, 2)}::date)::timestamptz
       order by published_at desc
       limit 500`)
  ).rows;
  const numero = (v: string | number | null): number | null => (v === null ? null : Number(v));
  const publicacoes = linhas.map((p) => ({
    ...p,
    published_at: new Date(p.published_at).toISOString(),
    metrics_read_at: p.metrics_read_at ? new Date(p.metrics_read_at).toISOString() : null,
    reach: numero(p.reach),
    views: numero(p.views),
    likes: numero(p.likes),
    comments: numero(p.comments),
    saved: numero(p.saved),
    shares: numero(p.shares),
  }));
  const antiga = (await tx.execute<{ antiga: Date | string | null }>(sql`select min(published_at) as antiga from liame.instagram_media where connected_account_id = ${conta}`)).rows[0]?.antiga ?? null;
  return { publicacoes, semPublicacoes: null, maisAntiga: antiga ? new Date(antiga).toISOString() : null, serie, pedidos };
}

/**
 * Os pedidos pelo link dos posts do plano que saíram de `de` a `ate` (a regra do bloco C do resumo: o item que vale, o post
 * publicado pela ação executada), confirmados até o fim de `ate` no fuso da loja (ou até agora), pela conta de Resultados
 * (`pedidosDosPosts`).
 */
export async function pedidosDoPlano(tx: Tx, tenantId: string, planId: string, de: string, ate: string, fuso: string, agora: Date): Promise<number> {
  const posts = (
    await tx.execute<{ id: string }>(sql`
      select distinct p.id from liame.content_plan_item i
        join liame.social_post p on p.id = i.post_id and p.tenant_id = i.tenant_id
        join liame.action_request a on a.id = p.action_id
       where i.plan_id = ${planId} and i.status = 'aprovado' and a.status = 'executada' and i.day >= ${de}::date and i.day <= ${ate}::date`)
  ).rows.map((r) => r.id);
  const fim = instanteLocal(somarDias(ate, 1), '00:00', fuso);
  const mapa = await pedidosDosPosts(tx, tenantId, posts, fim.getTime() < agora.getTime() ? fim : agora);
  let pedidos = 0;
  for (const v of mapa.values()) pedidos += v.orders;
  return pedidos;
}
