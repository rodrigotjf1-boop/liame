import type { CampaignHighlightCoupon, CampaignSuggestionWhy, HighlightCandidate } from '@liame/contracts';
import { uuidv7 } from '@liame/database';
import { sql } from 'drizzle-orm';
import { contaConectada } from '../connections/conectada.js';
import { currentTx } from '../context/request-context.js';
import { pedidosDosPosts } from '../results/post-do-pedido.js';
import {
  type CandidatoDoDestaque,
  type CupomDaLista,
  type CupomDoDestaque,
  cupomDoDestaque,
  type DestaqueDoPlano,
  destaqueDoPlano,
  escolherODestaque,
  itemDoDestaque,
  type LinhaDaEscolha,
  porqueDoDestaque,
} from './campanha-do-destaque.js';
import type { ConteudoService } from './conteudo.service.js';
import { numeroDaMetrica } from './medida.js';
import { semanasDoPlano, somarDias } from './pecas.js';
import { produtoDaLegenda, type RankingDeProdutos } from './sugestoes-de-campanha.js';
import { contaDoInstagram } from './sugestoes-leitura.js';

// A campanha do destaque no banco (PC9, parte 3; migration 0187): os posts do destaque de uma semana do plano (o item, o
// post que saiu, a medida de 48 horas da PC8, os pedidos pelo link e se já tem campanha), a escolha de cada segunda
// (`content_plan_highlight_choice`, uma por plano e segunda) e a sugestão que a escolhida abre (`content_campaign_suggestion`,
// tipo `destaque`, uma por plano). Tudo na transação da EMPRESA de quem chama (`currentTx()`), nunca outra por dentro
// (V175). Contas puras em `campanha-do-destaque.ts`.

/** O plano como a campanha do destaque lê. */
export type PlanoDoDestaque = {
  id: string;
  tenantId: string;
  brandId: string;
  unitId: string | null;
  status: string;
  approvedAt: Date | null;
  de: string;
  ate: string;
  objective: string;
  highlight: { kind: string; ref: string; label: string } | null;
  fuso: string;
};

export async function lerPlanoDoDestaque(planId: string, travar = false): Promise<PlanoDoDestaque | null> {
  const r = await currentTx().execute<{
    id: string;
    tenant_id: string;
    brand_id: string;
    unit_id: string | null;
    status: string;
    approved_at: Date | string | null;
    de: string;
    ate: string;
    objective: string;
    highlight: { kind: string; ref: string; label: string } | null;
    fuso: string | null;
  }>(sql`
    select p.id, p.tenant_id, p.brand_id, p.unit_id, p.status, p.approved_at, to_char(p.from_day, 'YYYY-MM-DD') as de, to_char(p.to_day, 'YYYY-MM-DD') as ate,
           p.objective, p.highlight,
           coalesce(u.timezone, (select x.timezone from liame.unit x where x.brand_id = p.brand_id order by x.created_at, x.id limit 1), 'America/Sao_Paulo') as fuso
      from liame.content_plan p
      left join liame.unit u on u.id = p.unit_id
     where p.id = ${planId}
     ${travar ? sql`for update of p` : sql``}`);
  const l = r.rows[0];
  if (!l) return null;
  return {
    id: l.id,
    tenantId: l.tenant_id,
    brandId: l.brand_id,
    unitId: l.unit_id,
    status: l.status,
    approvedAt: l.approved_at ? new Date(l.approved_at) : null,
    de: l.de,
    ate: l.ate,
    objective: l.objective,
    highlight: l.highlight,
    fuso: l.fuso ?? 'America/Sao_Paulo',
  };
}

/**
 * O produto que a oferta do destaque cita pelo nome (o ranking da PC4, lido como o plano lê: os números somados da loja,
 * com `vendas.ver` de sistema), para os posts do produto da oferta contarem como do destaque; nulo fora da oferta.
 */
export async function produtoDaOfertaDoPlano(conteudo: Pick<ConteudoService, 'produtos'>, plano: { tenantId: string; brandId: string }, destaque: DestaqueDoPlano, agora: Date): Promise<string | null> {
  if (destaque.kind !== 'oferta') return null;
  const produtos = await conteudo.produtos({ tenantId: plano.tenantId, userId: null, permissions: new Set(['vendas.ver']) }, plano.brandId, undefined, agora);
  return produtoDaLegenda(`${destaque.ref ?? ''} ${destaque.label ?? ''}`, produtos.ranking)?.code ?? null;
}

/** Os itens do destaque do plano (os ids, para o selo "Destaque" no calendário), pelo que cada item guarda. */
export async function itensDoDestaque(plano: PlanoDoDestaque, destaque: DestaqueDoPlano, produtoDaOferta: string | null): Promise<string[]> {
  const r = await currentTx().execute<{ id: string; pillar: string; product_code: string | null }>(sql`
    select id, pillar, product_code from liame.content_plan_item where plan_id = ${plano.id} and status in ('proposto', 'aprovado') order by day, time_local, id`);
  return r.rows.filter((i) => itemDoDestaque(i, destaque, produtoDaOferta)).map((i) => i.id);
}

type LinhaDoItem = {
  id: string;
  day: string;
  time: string;
  format: string;
  pillar: string;
  metric: string;
  idea: string;
  product_code: string | null;
  post_id: string | null;
  media_id: string | null;
  published_at: Date | string | null;
  instagram_kind: string | null;
  caption: string | null;
  m_status: string | null;
  m_result: string | null;
  m_value: string | null;
  m_baseline: string | null;
  m_diff: string | null;
};

/**
 * Os posts do destaque de uma semana do plano (de segunda a domingo), com o que a régua usa: o item, o post que saiu no
 * Instagram (o tipo pela leitura de "Do seu Instagram"), a medida de 48 horas, os pedidos confirmados pelo link e a receita
 * até `agora`, e se o post já tem campanha (pedida, criando ou criada) ou foi recusado pela Meta.
 */
export async function candidatosDaSemana(plano: PlanoDoDestaque, destaque: DestaqueDoPlano, produtoDaOferta: string | null, semana: string, agora: Date): Promise<CandidatoDoDestaque[]> {
  const tx = currentTx();
  const conta = await contaDoInstagram(plano.brandId);
  const itens = (
    await tx.execute<LinhaDoItem>(sql`
      select i.id, to_char(i.day, 'YYYY-MM-DD') as day, to_char(i.time_local, 'HH24:MI') as time, i.format, i.pillar, i.metric, i.idea, i.product_code, i.post_id,
             ch.external_id as media_id, ch.published_at, im.kind as instagram_kind, im.caption,
             m.status as m_status, m.result as m_result, m.value::text as m_value, m.baseline::text as m_baseline, m.diff_pct::text as m_diff
        from liame.content_plan_item i
        left join liame.social_post_channel ch on ch.post_id = i.post_id and ch.tenant_id = i.tenant_id and ch.channel = 'instagram'
                  and ch.status = 'publicado' and ch.published_at is not null and ch.external_id is not null
        left join liame.instagram_media im on im.connected_account_id = ${conta} and im.media_id = ch.external_id
        left join liame.content_plan_measure m on m.item_id = i.id and m.span = '48h'
       where i.plan_id = ${plano.id} and i.status = 'aprovado'
         and i.day between ${semana}::date and ${somarDias(semana, 6)}::date
       order by i.day, i.time_local, i.id`)
  ).rows.filter((i) => itemDoDestaque(i, destaque, produtoDaOferta));
  const comPost = itens.filter((i) => i.post_id && i.media_id);
  const pedidos = comPost.length ? await pedidosDosPosts(tx, plano.tenantId, [...new Set(comPost.map((i) => i.post_id!))], agora) : new Map();
  // Os posts que têm link rastreado (sem ele, os pedidos não contam: nulo, como a medida).
  const comLink = comPost.length
    ? new Set(
        (
          await tx.execute<{ post_id: string }>(sql`
            select distinct post_id from liame.tracking_link where kind = 'post' and post_id in ${[...new Set(comPost.map((i) => i.post_id!))]}`)
        ).rows.map((r) => r.post_id),
      )
    : new Set<string>();
  const ids = [...new Set(comPost.map((i) => i.media_id!))];
  const campanhas = ids.length
    ? (
        await tx.execute<{ instagram_media_id: string; recusado: boolean }>(sql`
          select c.instagram_media_id, c.boost_refused_at is not null as recusado
            from liame.ad_campaign_new c
            left join liame.action_request r on r.id = c.action_id and r.tenant_id = c.tenant_id
           where c.brand_id = ${plano.brandId} and c.instagram_media_id in ${ids}
             and (c.boost_refused_at is not null or c.status in ('criada', 'criando')
                  or (c.status = 'pedida' and not coalesce(r.status in ('cancelada', 'expirada', 'falhou'), false)))`)
      ).rows
    : [];
  const num = (v: string | null): number | null => (v === null ? null : Number(v));
  return itens.map((i) => {
    const p = i.post_id ? pedidos.get(i.post_id) : undefined;
    const temLink = !!i.post_id && comLink.has(i.post_id);
    return {
      item_id: i.id,
      format: i.format,
      day: i.day,
      time: i.time,
      idea: i.idea,
      metric: i.metric,
      media_id: i.media_id,
      instagram_kind: i.instagram_kind,
      published_at: i.published_at ? new Date(i.published_at).toISOString() : null,
      caption: i.caption,
      measure: i.m_status ? { status: i.m_status, result: i.m_result, value: num(i.m_value), baseline: num(i.m_baseline), diff_pct: num(i.m_diff) } : null,
      orders: temLink ? (p?.orders ?? 0) : null,
      revenue_micros: temLink ? Number(p?.revenue ?? 0n) : null,
      com_campanha: campanhas.some((c) => c.instagram_media_id === i.media_id && !c.recusado),
      recusado: campanhas.some((c) => c.instagram_media_id === i.media_id && c.recusado),
    };
  });
}

/** O candidato no formato do contrato (a régua da escolha, a gaveta "Como foi escolhido"). */
export function candidatoNoContrato(l: LinhaDaEscolha | (CandidatoDoDestaque & { verdict: string; position: number | null })): HighlightCandidate {
  return {
    item_id: l.item_id,
    format: l.format,
    day: l.day,
    time: l.time,
    idea: l.idea,
    metric: l.metric,
    media_id: l.media_id,
    instagram_kind: l.instagram_kind,
    published_at: l.published_at,
    measure_status: l.measure?.status ?? null,
    result: l.measure?.result ?? null,
    value: l.measure?.value ?? null,
    baseline: l.measure?.baseline ?? null,
    diff_pct: l.measure?.diff_pct ?? null,
    orders: l.orders,
    revenue_micros: l.revenue_micros,
    verdict: l.verdict,
    position: l.position,
  };
}

/** A posição da semana no plano (1ª, 2ª…), pela segunda dela. */
export const numeroDaSemana = (plano: { de: string; ate: string }, segunda: string): number => Math.max(1, semanasDoPlano(plano.de, plano.ate).indexOf(segunda) + 1);

export type EscolhaFeita = { situacao: 'escolhido' | 'sem_acima' | 'ja_feita' | 'nada'; sugestao: string | null; linhas: LinhaDaEscolha[] };

/**
 * A escolha da segunda `segunda` para o plano (D-PC-59 e D-PC-60), na transação da empresa, com o plano travado e a vez
 * das sugestões da marca travada (a mesma linha que as ações das pessoas travam: a vaga não se cruza). Uma por plano e
 * segunda (o índice único) e uma escolhida por plano: a segunda que já tem a escolha, ou o plano que já tem a escolhida,
 * não escolhe de novo. Com um post acima, a sugestão `destaque` abre na hora (entra sempre e não conta na semana, D-PC-53),
 * e a sugestão "Impulsionar o que foi bem" do mesmo post, se houver, vence (a mesma foto não vira duas campanhas).
 */
export async function escolherNaSegunda(
  plano: PlanoDoDestaque,
  destaque: DestaqueDoPlano,
  produtoDaOferta: string | null,
  segunda: string,
  agora: Date,
): Promise<EscolhaFeita> {
  const tx = currentTx();
  const ja = (
    await tx.execute<{ status: string; week_start: string }>(sql`
      select status, to_char(week_start, 'YYYY-MM-DD') as week_start from liame.content_plan_highlight_choice
       where plan_id = ${plano.id} and (week_start = ${segunda}::date or status = 'escolhido')`)
  ).rows;
  if (ja.some((c) => c.status === 'escolhido' || (c.week_start === segunda && c.status !== 'falhou'))) return { situacao: 'ja_feita', sugestao: null, linhas: [] };
  const postsDe = somarDias(segunda, -7);
  const candidatos = await candidatosDaSemana(plano, destaque, produtoDaOferta, postsDe, agora);
  const { escolhido, linhas } = escolherODestaque(candidatos, agora);
  const quando = sql`${agora.toISOString()}::timestamptz`;
  const candidatosJson = JSON.stringify(linhas.map(candidatoNoContrato));

  let sugestao: string | null = null;
  if (escolhido) {
    const { text, source } = porqueDoDestaque(escolhido, linhas, { destaque, semana: numeroDaSemana(plano, postsDe), numero: numeroDaMetrica });
    const why: CampaignSuggestionWhy = {
      text,
      source,
      read_at: null,
      value: escolhido.measure?.diff_pct ?? null,
      rank: null,
      pool: null,
      line_rank: null,
      line_value: null,
      orders: escolhido.orders,
      best: [],
      formats: [],
      products: [],
    };
    // A mesma foto não vira duas campanhas: a sugestão do post (na fila ou aberta) sai.
    await tx.execute(sql`
      update liame.content_campaign_suggestion set status = 'vencida', updated_at = ${quando}
       where brand_id = ${plano.brandId} and kind = 'post' and instagram_media_id = ${escolhido.media_id} and status in ('na_fila', 'aberta')`);
    const r = await tx.execute<{ id: string }>(sql`
      insert into liame.content_campaign_suggestion (id, tenant_id, brand_id, kind, reason, plan_id, instagram_media_id, instagram_kind, published_at, status, priority, score, why,
                                                     week_start, opened_at, expires_at, created_at, updated_at)
      values (${uuidv7()}, ${plano.tenantId}, ${plano.brandId}, 'destaque', ${destaque.kind}, ${plano.id}, ${escolhido.media_id}, ${escolhido.kind}, ${escolhido.published_at}::timestamptz,
              'aberta', 1, ${escolhido.orders ?? 0}, ${JSON.stringify(why)}::jsonb, ${segunda}::date, ${quando},
              ${escolhido.published_at}::timestamptz + interval '7 days', ${quando}, ${quando})
      on conflict (plan_id) where kind = 'destaque' do nothing
      returning id`);
    sugestao = r.rows[0]?.id ?? null;
    if (!sugestao) return { situacao: 'ja_feita', sugestao: null, linhas };
  }
  await tx.execute(sql`
    insert into liame.content_plan_highlight_choice (id, tenant_id, brand_id, plan_id, week_start, posts_from, status, candidates, chosen_item_id, chosen_media_id, suggestion_id,
                                                     attempts, last_error, next_at, decided_at, created_at, updated_at)
    values (${uuidv7()}, ${plano.tenantId}, ${plano.brandId}, ${plano.id}, ${segunda}::date, ${postsDe}::date, ${escolhido ? 'escolhido' : 'sem_acima'}, ${candidatosJson}::jsonb,
            ${escolhido?.item_id ?? null}, ${escolhido?.media_id ?? null}, ${sugestao}, 0, null, null, ${quando}, ${quando}, ${quando})
    on conflict (plan_id, week_start) do update
       set status = excluded.status, candidates = excluded.candidates, chosen_item_id = excluded.chosen_item_id, chosen_media_id = excluded.chosen_media_id,
           suggestion_id = excluded.suggestion_id, last_error = null, next_at = null, decided_at = excluded.decided_at, updated_at = excluded.updated_at
     where liame.content_plan_highlight_choice.status = 'falhou'`);
  return { situacao: escolhido ? 'escolhido' : 'sem_acima', sugestao, linhas };
}

/**
 * Os posts do Instagram que esperam a escolha do destaque (D-PC-59: "os posts do destaque daquela semana esperam a escolha"
 * e não viram "Impulsionar o que foi bem", para a mesma foto não virar duas campanhas): os dos itens do destaque dos planos
 * aprovados da marca que ainda não têm a campanha escolhida, e o post de toda campanha do destaque já sugerida.
 */
export async function postsQueEsperamODestaque(brandId: string, ranking: RankingDeProdutos | null): Promise<Set<string>> {
  const tx = currentTx();
  const planos = (
    await tx.execute<{ id: string; objective: string; highlight: { kind: string; ref: string; label: string } | null }>(sql`
      select p.id, p.objective, p.highlight from liame.content_plan p
       where p.brand_id = ${brandId} and p.status = 'aprovado' and (p.highlight is not null or p.objective = 'produto')
         and not exists (select 1 from liame.content_plan_highlight_choice c where c.plan_id = p.id and c.status = 'escolhido')`)
  ).rows;
  const seguros = new Set<string>();
  for (const p of planos) {
    const d = destaqueDoPlano(p);
    if (!d) continue;
    const produto = d.kind === 'oferta' ? (produtoDaLegenda(`${d.ref ?? ''} ${d.label ?? ''}`, ranking)?.code ?? null) : null;
    const itens = (
      await tx.execute<{ pillar: string; product_code: string | null; media_id: string }>(sql`
        select i.pillar, i.product_code, ch.external_id as media_id
          from liame.content_plan_item i
          join liame.social_post_channel ch on ch.post_id = i.post_id and ch.tenant_id = i.tenant_id and ch.channel = 'instagram' and ch.external_id is not null
         where i.plan_id = ${p.id} and i.status = 'aprovado'`)
    ).rows;
    for (const i of itens) if (itemDoDestaque(i, d, produto)) seguros.add(i.media_id);
  }
  const sugeridos = (
    await tx.execute<{ instagram_media_id: string }>(sql`
      select instagram_media_id from liame.content_campaign_suggestion where brand_id = ${brandId} and kind = 'destaque' and instagram_media_id is not null`)
  ).rows;
  for (const s of sugeridos) seguros.add(s.instagram_media_id);
  return seguros;
}

/**
 * O cupom exclusivo da campanha do destaque como sairia agora (D-PC-61), com o que o banco guarda: a conta do Regem da loja
 * (conectada; se a ligação cria cupom) e os cupons dela na lista do Liame. `escritaLigada`: a flag `regem_write` da empresa.
 */
export async function cupomDaCampanhaDoDestaque(e: {
  destaque: DestaqueDoPlano;
  planoId: string;
  unitId: string | null;
  escritaLigada: boolean;
  hoje: string;
}): Promise<CupomDoDestaque & { accountId: string | null; sourceValidUntil: string | null }> {
  const tx = currentTx();
  const conta = e.unitId
    ? (
        await tx.execute<{ id: string; pode_criar: boolean }>(sql`
          select a.id, coalesce(a.provider_attributes -> 'escopos' @> '["cupons.criar"]'::jsonb, false) as pode_criar
            from liame.connected_account a
           where a.unit_id = ${e.unitId} and a.provider = 'regem' and ${contaConectada('a')}
           order by a.connected_at desc, a.id limit 1`)
      ).rows[0]
    : undefined;
  const cupons = conta
    ? (
        await tx.execute<CupomDaLista & { valid_until: string | null }>(sql`
          select c.id, c.code, c.kind, c.percent::text as percent, c.value_micros::text as value_micros, c.max_discount_micros::text as max_discount_micros,
                 c.min_order_micros::text as min_order_micros, to_char(c.valid_until at time zone coalesce(u.timezone, 'America/Sao_Paulo'), 'YYYY-MM-DD') as valid_until,
                 c.active, c.conditions
            from liame.coupon c
            join liame.connected_account a on a.id = c.connected_account_id
            left join liame.unit u on u.id = a.unit_id
           where c.connected_account_id = ${conta.id} and c.removed_at is null`)
      ).rows
    : [];
  const feito = cupomDoDestaque({ destaque: e.destaque, planoId: e.planoId, loja: conta ? { podeCriar: conta.pode_criar } : null, escritaLigada: e.escritaLigada, cupons, hoje: e.hoje });
  const fonte = feito.source ? cupons.find((c) => c.id === feito.source!.coupon_id) : undefined;
  return { ...feito, accountId: conta?.id ?? null, sourceValidUntil: fonte?.valid_until ?? null };
}

/** O cupom no formato do contrato (a sugestão, o item do calendário). */
export function cupomNoContrato(c: CupomDoDestaque): CampaignHighlightCoupon {
  return { status: c.status, code: c.code, source_code: c.source?.code ?? null, discount: c.discount };
}

/** As esperas da falha fora do previsto da escolha, em minutos (a última se repete). */
export const ESPERAS_DA_ESCOLHA_MIN = [15, 60, 180] as const;

/**
 * A falha fora do previsto na escolha de uma segunda: a linha `falhou` (as tentativas e a próxima vez), para a rotina não
 * pegar a mesma de novo antes da hora (a condição do pulo está na consulta dela). Na transação da empresa, à parte da que
 * falhou.
 */
export async function marcarFalhaDaEscolha(plano: { id: string; tenantId: string; brandId: string }, segunda: string, agora: Date): Promise<void> {
  const tx = currentTx();
  const antes = (await tx.execute<{ attempts: number }>(sql`select attempts from liame.content_plan_highlight_choice where plan_id = ${plano.id} and week_start = ${segunda}::date for update`)).rows[0];
  const tentativa = Math.min(1000, Number(antes?.attempts ?? 0) + 1);
  const espera = ESPERAS_DA_ESCOLHA_MIN[Math.min(tentativa, ESPERAS_DA_ESCOLHA_MIN.length) - 1]!;
  const quando = sql`${agora.toISOString()}::timestamptz`;
  await tx.execute(sql`
    insert into liame.content_plan_highlight_choice (id, tenant_id, brand_id, plan_id, week_start, posts_from, status, attempts, last_error, next_at, created_at, updated_at)
    values (${uuidv7()}, ${plano.tenantId}, ${plano.brandId}, ${plano.id}, ${segunda}::date, ${somarDias(segunda, -7)}::date, 'falhou', 1, 'erro',
            ${quando} + make_interval(mins => ${espera}), ${quando}, ${quando})
    on conflict (plan_id, week_start) do update
       set attempts = ${tentativa}, last_error = 'erro', next_at = ${quando} + make_interval(mins => ${espera}), updated_at = ${quando}
     where liame.content_plan_highlight_choice.status = 'falhou'`);
}

/** As escolhas feitas do plano (a mais nova primeiro), como a tela mostra. */
export async function escolhasDoPlano(planId: string): Promise<
  Array<{ week_start: string; posts_from: string; status: string; candidates: HighlightCandidate[]; chosen_media_id: string | null; decided_at: string | null; suggestion_id: string | null }>
> {
  const r = await currentTx().execute<{
    week_start: string;
    posts_from: string;
    status: string;
    candidates: HighlightCandidate[];
    chosen_media_id: string | null;
    decided_at: Date | string | null;
    suggestion_id: string | null;
  }>(sql`
    select to_char(week_start, 'YYYY-MM-DD') as week_start, to_char(posts_from, 'YYYY-MM-DD') as posts_from, status, candidates, chosen_media_id, decided_at, suggestion_id
      from liame.content_plan_highlight_choice where plan_id = ${planId}
     order by week_start desc`);
  return r.rows.map((c) => ({ ...c, decided_at: c.decided_at ? new Date(c.decided_at).toISOString() : null }));
}
