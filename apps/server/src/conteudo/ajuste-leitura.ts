import { type SQL, sql } from 'drizzle-orm';
import { currentTx } from '../context/request-context.js';
import { fotosDeLadoNaEscolha, grupoDaFoto, postQueConta, ultimoUsoDaR4 } from '../fotos/biblioteca.js';
import type { FotoAProduzir, FotoDoAjuste, ItemDoAjuste, MedidaDoAjuste, Mix } from './ajuste.js';
import { pecaAprovadaNoBanco } from './criacao-ia.js';
import type { Selo } from './medida.js';
import type { ContextoDasRegras } from './regras.js';

// O que o ajuste da semana lê do banco (PC8, parte 1; D-PC-28), na transação da empresa (`currentTx()`): o plano, os itens
// aprovados, as semanas cujo lote já abriu, as Fotos com o último uso, o que já está agendado fora do plano e as medidas
// finais da marca. Serve à rotina que propõe (worker) e à aprovação (rota), para as duas conferirem igual.

/** O fuso da loja do plano (a do plano, ou a primeira da marca), como o resto do plano de conteúdo lê. */
export const FUSO_DO_PLANO = sql`coalesce(
  (select u.timezone from liame.unit u where u.id = p.unit_id),
  (select u.timezone from liame.unit u where u.brand_id = p.brand_id order by u.created_at, u.id limit 1),
  'America/Sao_Paulo')`;

/** Quantos itens e quantas Fotos o ajuste lê, no máximo (o plano tem até 31 dias). */
const ITENS_LIDOS = 200;
const FOTOS_LIDAS = 200;

export type PlanoParaOAjuste = {
  id: string;
  tenantId: string;
  brandId: string;
  status: string;
  de: string;
  ate: string;
  mix: Mix;
  cap: { feed: number; stories: number; feedGapMin: number };
  contentHash: string | null;
  approvedAt: Date | null;
  fuso: string;
};

/** O plano, travado para mudar quando `travar` (a aprovação do ajuste e a rotina que o propõe não se cruzam). */
export async function lerPlanoParaOAjuste(planId: string, travar = false): Promise<PlanoParaOAjuste | null> {
  const l = (
    await currentTx().execute<{
      id: string;
      tenant_id: string;
      brand_id: string;
      status: string;
      de: string;
      ate: string;
      mix: Mix;
      daily_cap: { feed?: number; stories?: number; feed_gap_min?: number };
      content_hash: string | null;
      approved_at: Date | string | null;
      fuso: string;
    }>(sql`
      select p.id, p.tenant_id, p.brand_id, p.status, to_char(p.from_day, 'YYYY-MM-DD') as de, to_char(p.to_day, 'YYYY-MM-DD') as ate, p.mix, p.daily_cap,
             p.content_hash, p.approved_at, ${FUSO_DO_PLANO} as fuso
        from liame.content_plan p where p.id = ${planId}
       ${travar ? sql`for update of p` : sql``}`)
  ).rows[0];
  if (!l) return null;
  return {
    id: l.id,
    tenantId: l.tenant_id,
    brandId: l.brand_id,
    status: l.status,
    de: l.de,
    ate: l.ate,
    mix: { reels: l.mix.reels ?? 0, carrossel: l.mix.carrossel ?? 0, foto: l.mix.foto ?? 0, story: l.mix.story ?? 0 },
    cap: { feed: l.daily_cap.feed ?? 1, stories: l.daily_cap.stories ?? 3, feedGapMin: l.daily_cap.feed_gap_min ?? 180 },
    contentHash: l.content_hash,
    approvedAt: l.approved_at ? new Date(l.approved_at) : null,
    fuso: l.fuso,
  };
}

export type LidoParaOAjuste = {
  itens: ItemDoAjuste[];
  semanasAbertas: Set<string>;
  fotos: FotoDoAjuste[];
  ctx: Omit<ContextoDasRegras, 'mix'>;
};

/**
 * Os itens aprovados do plano, as semanas cujo lote abriu, as Fotos prontas (as que nunca saíram primeiro, com o último
 * uso) e o contexto das regras R1 a R7: o que já está agendado ou publicado nos dias do plano fora dele (as peças do
 * próprio plano ficam de fora: elas são os itens), o último uso de cada foto e as datas que os itens já citam. Com a função
 * `criacao_ia` (`refazerPecas`, PC13), o último uso também deixa de fora a peça ainda não aprovada do próprio plano: ela é o
 * uso do item (que a R4 do plano conta pelo item) e, sem isso, todo item com a peça feita reprovaria a R4 contra si mesmo.
 * `situacoes`: as situações dos itens lidos (o ajuste, só `aprovado`; a edição do item no calendário proposto, PC14, os
 * `proposto` e `trocado`).
 */
export async function lerItensDoAjuste(plano: PlanoParaOAjuste, opcoes: { refazerPecas?: boolean; situacoes?: readonly string[] } = {}): Promise<LidoParaOAjuste> {
  const situacoes = opcoes.situacoes?.length ? opcoes.situacoes : ['aprovado'];
  const tx = currentTx();
  const itens = (
    await tx.execute<{
      id: string;
      day: string;
      time: string;
      format: ItemDoAjuste['format'];
      pillar: string;
      metric: string;
      photo_id: string | null;
      photo_kind: string | null;
      photo_to_produce: FotoAProduzir | null;
      idea: string;
      cta: string | null;
      product_code: string | null;
      date_ref: string | null;
      why: string;
      trial_reel: boolean;
      piece_status: string | null;
      peca_aprovada: boolean;
    }>(sql`
      select i.id, to_char(i.day, 'YYYY-MM-DD') as day, to_char(i.time_local, 'HH24:MI') as time, i.format, i.pillar, i.metric, i.photo_id,
             (select f.kind from liame.brand_photo f where f.id = i.photo_id and f.status = 'pronta' and f.removed_at is null) as photo_kind,
             i.photo_to_produce, i.idea, i.cta, i.product_code, i.date_ref, i.why, i.trial_reel, i.piece_status,
             ${pecaAprovadaNoBanco(sql`i`)} as peca_aprovada
        from liame.content_plan_item i
       where i.plan_id = ${plano.id} and i.status in ${situacoes}
       order by i.day, i.time_local, i.position, i.id
       limit ${ITENS_LIDOS}`)
  ).rows.map(
    (i): ItemDoAjuste => ({
      id: i.id,
      day: i.day,
      time: i.time,
      format: i.format,
      pillar: i.pillar,
      metric: i.metric,
      photoId: i.photo_id,
      photoKind: i.photo_kind,
      photoToProduce: i.photo_to_produce,
      idea: i.idea,
      cta: i.cta,
      productCode: i.product_code,
      dateRef: i.date_ref,
      why: i.why,
      trialReel: i.trial_reel,
      pieceStatus: i.piece_status,
      pecaAprovada: i.peca_aprovada,
    }),
  );
  const semanasAbertas = new Set(
    (await tx.execute<{ week_start: string }>(sql`select to_char(week_start, 'YYYY-MM-DD') as week_start from liame.content_plan_week where plan_id = ${plano.id}`)).rows.map(
      (w) => w.week_start,
    ),
  );
  const fuso = plano.fuso;
  const agendados = (
    await tx.execute<{ day: string; time: string; format: string }>(sql`
      select to_char(p.publish_at at time zone ${fuso}, 'YYYY-MM-DD') as day, to_char(p.publish_at at time zone ${fuso}, 'HH24:MI') as time, p.format
        from liame.social_post p
       where p.brand_id = ${plano.brandId}
         and p.publish_at >= (${plano.de}::date)::timestamp at time zone ${fuso}
         and p.publish_at < (${plano.ate}::date + 1)::timestamp at time zone ${fuso}
         and ${postQueConta(sql`p`)}
         and not exists (select 1 from liame.content_plan_item i where i.post_id = p.id and i.plan_id = ${plano.id})
       order by p.publish_at
       limit 200`)
  ).rows.map((a) => ({ day: a.day, time: a.time, format: a.format === 'story' ? ('story' as const) : ('feed' as const) }));
  // O último uso como a R4 do calendário conta (PC3, parte 1; D-PC-37): a foto do post ou um item do carrossel, dela ou de
  // uma quase igual do grupo, e o post do Instagram de onde ela foi trazida (o primeiro uso, PC3, parte 3; D-PC-38), pela
  // mesma consulta do Estrategista (`ultimoUsoDaR4`); e o grupo, para a R4 dentro do plano.
  const semAPecaAberta = opcoes.refazerPecas
    ? (p: SQL) => sql`not exists (select 1 from liame.content_plan_item pi where pi.post_id = ${p}.id and pi.plan_id = ${plano.id} and not ${pecaAprovadaNoBanco(sql`pi`)})`
    : undefined;
  const fotos = (
    await tx.execute<{ id: string; kind: string; product: string | null; ultimo: string | null; grupo: string | null; criada: boolean }>(sql`
      select f.id, f.kind, f.product, ${grupoDaFoto(sql`f.id`)} as grupo, ${ultimoUsoDaR4(sql`f.id`, fuso, semAPecaAberta)} as ultimo, f.ai_created_at is not null as criada
        from liame.brand_photo f
       where f.brand_id = ${plano.brandId} and f.status = 'pronta' and f.removed_at is null
       order by ultimo nulls first, f.created_at desc, f.id
       limit ${FOTOS_LIDAS}`)
  ).rows;
  // As fotos que o ajuste oferece na troca ("o tema que foi bem volta com outra foto") são escolha automática: sem as que o
  // plano deixa de lado (PC3, parte 2; D-PC-37, segunda metade: o aviso da qualidade em aberto e a que foi mal). O último
  // uso e o grupo continuam de todas (a R4 dos itens que já levam uma delas, escolhida antes do aviso ou pela pessoa).
  const deLado = await fotosDeLadoNaEscolha(tx, plano.brandId);
  return {
    itens,
    semanasAbertas,
    // A mídia criada pela IA (A7, W15d) só entra no item pela pessoa ("Usar esta imagem"): nunca na troca automática.
    fotos: fotos.filter((f) => !deLado.has(f.id) && !f.criada).map((f) => ({ id: f.id, kind: f.kind, product: f.product })),
    ctx: {
      from: plano.de,
      to: plano.ate,
      quotaLeft: null,
      cap: plano.cap,
      scheduled: agendados,
      photosUsed: new Map(fotos.filter((f) => f.ultimo).map((f) => [f.id, f.ultimo!])),
      photoGroup: new Map(fotos.filter((f) => f.grupo).map((f) => [f.id, f.grupo!])),
      // O cardápio do Regem não é lido aqui, como no calendário (R7 vira aviso); as datas são as que os itens já citam.
      productsForSale: null,
      datesAllowed: new Set(itens.map((i) => i.dateRef).filter((d): d is string => d !== null)),
    },
  };
}

/**
 * As medidas finais dos itens da marca com dia entre `de` e `ate` (de qualquer plano), com o selo: por item, a de 7 dias
 * se ela tem selo; senão, a de 48 horas (o Story, a de antes de 24 horas). A foto é a do post que saiu (a peça pode ter
 * trocado a do item), com o produto escrito em Fotos.
 */
export async function medidasDaMarca(brandId: string, de: string, ate: string): Promise<MedidaDoAjuste[]> {
  const r = await currentTx().execute<{
    item_id: string;
    day: string;
    time: string;
    format: string;
    pillar: string;
    product_code: string | null;
    idea: string;
    cta: string | null;
    photo_id: string | null;
    photo_product: string | null;
    metric: string;
    result: Selo;
    diff_pct: number;
    value: number;
    baseline: number;
  }>(sql`
    select distinct on (m.item_id) m.item_id, to_char(i.day, 'YYYY-MM-DD') as day, to_char(i.time_local, 'HH24:MI') as time, m.format, i.pillar, i.product_code,
           i.idea, i.cta, f.foto as photo_id, (select b.product from liame.brand_photo b where b.id = f.foto) as photo_product,
           m.metric, m.result, m.diff_pct::float8 as diff_pct, m.value::float8 as value, m.baseline::float8 as baseline
      from liame.content_plan_measure m
      join liame.content_plan p on p.id = m.plan_id
      join liame.content_plan_item i on i.id = m.item_id
      cross join lateral (select coalesce((select sp.photo_id from liame.social_post sp where sp.id = m.post_id), i.produced_photo_id, i.photo_id) as foto) f
     where p.brand_id = ${brandId} and m.status = 'feito' and m.result in ('acima', 'na_media', 'abaixo')
       and i.day between ${de}::date and ${ate}::date
     order by m.item_id, case m.span when '7d' then 0 when '48h' then 1 else 2 end
     limit 500`);
  return r.rows.map((m) => ({
    itemId: m.item_id,
    day: m.day,
    time: m.time,
    format: m.format,
    pillar: m.pillar,
    productCode: m.product_code,
    idea: m.idea,
    cta: m.cta,
    photoId: m.photo_id,
    photoProduct: m.photo_product,
    metric: m.metric,
    result: m.result,
    diffPct: Number(m.diff_pct),
    value: Number(m.value),
    baseline: Number(m.baseline),
  }));
}
