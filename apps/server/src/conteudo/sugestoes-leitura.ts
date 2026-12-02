import type { CampaignSuggestionWhy } from '@liame/contracts';
import { uuidv7 } from '@liame/database';
import { sql } from 'drizzle-orm';
import { contaConectada } from '../connections/conectada.js';
import { PROVEDOR_INSTAGRAM } from '../connectors/meta/publicacao.js';
import { currentTx } from '../context/request-context.js';
import { pedidosDosPosts } from '../results/post-do-pedido.js';
import { diaNoFuso, segundaDaSemana } from './pecas.js';
import {
  type RankingDeProdutos,
  type CandidatoDoCardapio,
  type CandidatoDoPost,
  ordemDoCardapio,
  PRIORIDADE,
  type PostDaRegua,
  porqueDoCardapio,
  porqueDoPost,
  produtoDaLegenda,
  quantasAbrem,
  type ReguaDoPost,
  reguaDoPost,
} from './sugestoes-de-campanha.js';

// As sugestões de campanha no banco (PC9, parte 2; migration 0186): a leitura da régua do post (os posts que a leitura de
// "Do seu Instagram" guarda, os pedidos pelo link de cada um, as campanhas que já existem), a gravação do que passou e as
// vagas. Tudo na transação da EMPRESA de quem chama (`currentTx()`: a rotina abre uma por marca, a rota usa a da
// requisição), nunca outra transação por dentro (V175). Contas puras em `sugestoes-de-campanha.ts`.

/** Quantas publicações a régua lê (as mais novas; a leitura do Instagram guarda até 300 com a função do plano). */
const PUBLICACOES_DA_REGUA = 400;
/** As situações do pedido que encerram sem criar (a campanha "pedida" com o pedido assim não conta como campanha). */
const ENCERRADOS = sql`('cancelada', 'expirada', 'falhou')`;
/** O produto dispensado volta depois disto (D-PC-54). */
const DIAS_DA_VOLTA = 28;

/** A conta do Instagram da marca, conectada: uma só (com nenhuma ou duas, a régua não tem de onde ler). */
export async function contaDoInstagram(brandId: string): Promise<string | null> {
  const contas = (
    await currentTx().execute<{ id: string }>(sql`
      select a.id from liame.connected_account a
       where a.brand_id = ${brandId} and a.provider = ${PROVEDOR_INSTAGRAM} and ${contaConectada('a')}
       order by a.connected_at, a.id limit 2`)
  ).rows;
  return contas.length === 1 ? contas[0]!.id : null;
}

/** O fuso da marca (o da primeira loja; as lojas de uma marca ficam no mesmo fuso). */
export async function fusoDaMarca(brandId: string): Promise<string> {
  return (
    (await currentTx().execute<{ timezone: string | null }>(sql`select timezone from liame.unit where brand_id = ${brandId} order by created_at, id limit 1`)).rows[0]
      ?.timezone ?? 'America/Sao_Paulo'
  );
}

export type LidoDaRegua = { regua: ReguaDoPost; posts: Map<string, PostDaRegua> };

/**
 * A régua do post da marca, com o que o banco guarda: os posts da conta do Instagram, os pedidos pelo link de cada post do
 * Instagram que saiu pelo Liame (o post da Agenda ligado ao id do Instagram), os posts com uma campanha pedida, criando ou
 * criada (a pedida cujo pedido se encerrou em Aprovações não conta) e os que a Meta recusou.
 */
export async function lerRegua(tenantId: string, brandId: string, conta: string, agora: Date, esperandoODestaque?: ReadonlySet<string>): Promise<LidoDaRegua> {
  const tx = currentTx();
  const linhas = (
    await tx.execute<{
      id: string;
      kind: string;
      caption: string;
      published_at: Date | string;
      reach: string | number | null;
      shares: string | number | null;
      saved: string | number | null;
      metrics_read_at: Date | string | null;
    }>(sql`
      select media_id as id, kind, caption, published_at, reach, shares, saved, metrics_read_at
        from liame.instagram_media
       where connected_account_id = ${conta}
       order by published_at desc, media_id
       limit ${PUBLICACOES_DA_REGUA}`)
  ).rows;
  const posts: PostDaRegua[] = linhas.map((p) => ({
    id: p.id,
    kind: p.kind,
    caption: p.caption,
    published_at: new Date(p.published_at).toISOString(),
    reach: p.reach === null ? null : Number(p.reach),
    shares: p.shares === null ? null : Number(p.shares),
    saved: p.saved === null ? null : Number(p.saved),
    metrics_read_at: p.metrics_read_at ? new Date(p.metrics_read_at).toISOString() : null,
  }));
  // Os pedidos pelo link: só dos posts da janela (os candidatos), pelo post da Agenda que saiu com o id do Instagram.
  const daJanela = posts.filter((p) => agora.getTime() - Date.parse(p.published_at) <= 8 * 86_400_000).map((p) => p.id);
  const pedidos = new Map<string, number>();
  if (daJanela.length) {
    const ligados = (
      await tx.execute<{ post_id: string; media_id: string }>(sql`
        select c.post_id, c.external_id as media_id from liame.social_post_channel c
          join liame.social_post p on p.id = c.post_id
         where p.brand_id = ${brandId} and c.channel = 'instagram' and c.external_id in ${daJanela}`)
    ).rows;
    if (ligados.length) {
      const porPost = await pedidosDosPosts(tx, tenantId, [...new Set(ligados.map((l) => l.post_id))], agora);
      for (const l of ligados) pedidos.set(l.media_id, (pedidos.get(l.media_id) ?? 0) + (porPost.get(l.post_id)?.orders ?? 0));
    }
  }
  const campanhas = (
    await tx.execute<{ instagram_media_id: string; recusado: boolean }>(sql`
      select c.instagram_media_id, c.boost_refused_at is not null as recusado
        from liame.ad_campaign_new c
        left join liame.action_request r on r.id = c.action_id and r.tenant_id = c.tenant_id
       where c.brand_id = ${brandId} and c.instagram_media_id is not null
         and (c.boost_refused_at is not null
              or c.status = 'criada' or c.status = 'criando'
              or (c.status = 'pedida' and not coalesce(r.status in ${ENCERRADOS}, false)))`)
  ).rows;
  const comCampanha = new Set(campanhas.filter((c) => !c.recusado).map((c) => c.instagram_media_id));
  const recusados = new Set(campanhas.filter((c) => c.recusado).map((c) => c.instagram_media_id));
  return { regua: reguaDoPost({ posts, pedidos, comCampanha, recusados, agora, ...(esperandoODestaque ? { esperandoODestaque } : {}) }), posts: new Map(posts.map((p) => [p.id, p])) };
}

/** O porquê guardado do post (o formato do contrato), com os números e a data da leitura. */
export function porqueGuardadoDoPost(c: CandidatoDoPost, lido: LidoDaRegua, ranking: RankingDeProdutos | null, fuso: string): CampaignSuggestionWhy {
  const post = lido.posts.get(c.id);
  const produto = post ? produtoDaLegenda(post.caption, ranking) : null;
  const leitura = post?.metrics_read_at ?? null;
  const { text, source } = porqueDoPost(c, lido.regua, produto, ranking, leitura, fuso);
  return {
    text,
    source,
    read_at: leitura,
    value: c.value,
    rank: c.rank,
    pool: lido.regua.pool,
    line_rank: lido.regua.lineRank,
    line_value: lido.regua.lineValue,
    orders: c.orders,
    best: lido.regua.best,
    formats: lido.regua.formats,
    products: [],
  };
}

/** O porquê guardado do produto (o formato do contrato): a frase e os produtos com destaque, na ordem da sugestão. */
export function porqueGuardadoDoCardapio(c: CandidatoDoCardapio, todos: readonly CandidatoDoCardapio[], ranking: RankingDeProdutos): CampaignSuggestionWhy {
  const { text, source } = porqueDoCardapio(c, ranking);
  return {
    text,
    source,
    read_at: null,
    value: null,
    rank: c.produto.rank,
    pool: ranking.products_total,
    line_rank: null,
    line_value: null,
    orders: c.produto.orders,
    best: [],
    formats: [],
    products: todos.slice(0, 8).map((x) => ({
      code: x.code,
      name: x.name,
      rank: x.produto.rank,
      quantity: x.produto.quantity,
      previous_quantity: x.produto.previous.quantity,
      highlight: x.reason,
      instagram_posts: x.produto.seen.instagram_posts,
    })),
  };
}

/**
 * Grava o que a régua e o ranking trouxeram: o que não passa mais (ou passou da janela) vence; o que passa entra na fila
 * (ou atualiza o porquê, se já está na fila ou aberto; volta à fila se tinha vencido e passa de novo); o produto dispensado
 * há 28 dias volta se tiver o mesmo porquê. Uma sugestão por post e uma por produto (os índices únicos). Devolve quantas
 * entraram na fila agora.
 */
export async function gravarCandidatos(
  e: { tenantId: string; brandId: string; agora: Date; fuso: string },
  lido: LidoDaRegua,
  ranking: RankingDeProdutos | null,
): Promise<number> {
  const tx = currentTx();
  const quando = sql`${e.agora.toISOString()}::timestamptz`;
  const postsQuePassam = lido.regua.candidatos;
  const idsDosPosts = postsQuePassam.map((c) => c.id);
  // O produto de um post que já está na fila ou aberto entra no porquê dele, sem repetir pelo cardápio (D-PC-62).
  const produtosNosPosts = new Set(
    postsQuePassam.flatMap((c) => {
      const p = lido.posts.get(c.id);
      const produto = p ? produtoDaLegenda(p.caption, ranking) : null;
      return produto ? [produto.code] : [];
    }),
  );
  const cardapio = ordemDoCardapio(ranking, produtosNosPosts);
  const codigos = cardapio.map((c) => c.code);

  // O que não passa mais: o post fora da janela ou da régua, o produto fora do ranking (ou já num post). Vence.
  await tx.execute(sql`
    update liame.content_campaign_suggestion
       set status = 'vencida', updated_at = ${quando}
     where brand_id = ${e.brandId} and status in ('na_fila', 'aberta')
       and ((kind = 'post' and (expires_at <= ${quando} ${idsDosPosts.length ? sql`or instagram_media_id not in ${idsDosPosts}` : sql`or true`}))
         or (kind = 'cardapio' ${codigos.length ? sql`and product_code not in ${codigos}` : sql``})
         -- A campanha do destaque (PC9, parte 3) não depende da régua: vence só com a janela do post.
         or (kind = 'destaque' and expires_at <= ${quando}))`);

  let entraram = 0;
  for (const c of postsQuePassam) {
    const why = porqueGuardadoDoPost(c, lido, ranking, e.fuso);
    const r = await tx.execute<{ novo: boolean }>(sql`
      insert into liame.content_campaign_suggestion (id, tenant_id, brand_id, kind, reason, instagram_media_id, instagram_kind, published_at, status, priority, score, why,
                                                     expires_at, created_at, updated_at)
      values (${uuidv7()}, ${e.tenantId}, ${e.brandId}, 'post', ${c.reason}, ${c.id}, ${c.kind}, ${c.published_at}::timestamptz, 'na_fila', ${c.priority}, ${c.score},
              ${JSON.stringify(why)}::jsonb, ${c.expires_at}::timestamptz, ${quando}, ${quando})
      on conflict (brand_id, instagram_media_id) where kind = 'post' do update
         set reason = excluded.reason, priority = excluded.priority, score = excluded.score, why = excluded.why, updated_at = excluded.updated_at,
             status = case when liame.content_campaign_suggestion.status = 'vencida' then 'na_fila' else liame.content_campaign_suggestion.status end,
             week_start = case when liame.content_campaign_suggestion.status = 'vencida' then null else liame.content_campaign_suggestion.week_start end,
             opened_at = case when liame.content_campaign_suggestion.status = 'vencida' then null else liame.content_campaign_suggestion.opened_at end
       where liame.content_campaign_suggestion.status in ('na_fila', 'aberta', 'vencida')
      returning (xmax = 0) as novo`);
    if (r.rows[0]?.novo) entraram += 1;
  }
  if (ranking) {
    for (const c of cardapio) {
      const why = porqueGuardadoDoCardapio(c, cardapio, ranking);
      const r = await tx.execute<{ novo: boolean }>(sql`
        insert into liame.content_campaign_suggestion (id, tenant_id, brand_id, kind, reason, product_code, product_name, status, priority, score, why, created_at, updated_at)
        values (${uuidv7()}, ${e.tenantId}, ${e.brandId}, 'cardapio', ${c.reason}, ${c.code}, ${c.name.slice(0, 300) || c.code}, 'na_fila', ${PRIORIDADE.cardapio}, ${c.score},
                ${JSON.stringify(why)}::jsonb, ${quando}, ${quando})
        on conflict (brand_id, product_code) where kind = 'cardapio' do update
           set reason = excluded.reason, score = excluded.score, why = excluded.why, product_name = excluded.product_name, updated_at = excluded.updated_at,
               status = case when liame.content_campaign_suggestion.status in ('vencida', 'dispensada') then 'na_fila' else liame.content_campaign_suggestion.status end,
               week_start = case when liame.content_campaign_suggestion.status in ('vencida', 'dispensada') then null else liame.content_campaign_suggestion.week_start end,
               opened_at = case when liame.content_campaign_suggestion.status in ('vencida', 'dispensada') then null else liame.content_campaign_suggestion.opened_at end,
               decided_at = case when liame.content_campaign_suggestion.status = 'dispensada' then null else liame.content_campaign_suggestion.decided_at end,
               decided_by = case when liame.content_campaign_suggestion.status = 'dispensada' then null else liame.content_campaign_suggestion.decided_by end,
               returns_at = null
         -- O dispensado só volta depois dos 28 dias e com o mesmo porquê (D-PC-54).
         where liame.content_campaign_suggestion.status in ('na_fila', 'aberta', 'vencida')
            or (liame.content_campaign_suggestion.status = 'dispensada' and liame.content_campaign_suggestion.returns_at <= ${quando}
                and liame.content_campaign_suggestion.reason = excluded.reason)
        returning (xmax = 0) as novo`);
      if (r.rows[0]?.novo) entraram += 1;
    }
  }
  return entraram;
}

/** A segunda-feira desta semana (no fuso da loja). */
export const segundaDeAgora = (agora: Date, fuso: string): string => segundaDaSemana(diaNoFuso(agora, fuso));

/**
 * As contas das vagas (D-PC-53): as abertas (a do destaque conta, como no P50) e as novas desta semana (a do destaque não
 * conta na semana: entra sempre, veio com o calendário aprovado). Uma regra só, para a rotina, as ações e o cartão.
 */
export const CONTAS_DAS_VAGAS = (semana: string) =>
  sql`count(*) filter (where status = 'aberta')::int as abertas, count(*) filter (where week_start = ${semana}::date and kind <> 'destaque')::int as da_semana`;

/**
 * Enche as vagas (D-PC-53): com menos de 2 abertas e menos de 3 abertas nesta semana (de segunda a domingo, no fuso da
 * loja), as primeiras da fila abrem, na ordem: o post que trouxe pedidos, o melhor por envios e salvos, o cardápio. O post
 * que passou da janela não abre. Quem chama segura a vez da marca (`travarAVez`): duas pessoas não abrem a mesma vaga.
 * Devolve os ids que abriram.
 */
export async function encherVagas(brandId: string, fuso: string, agora: Date): Promise<string[]> {
  const tx = currentTx();
  const quando = sql`${agora.toISOString()}::timestamptz`;
  const semana = segundaDeAgora(agora, fuso);
  const c = (await tx.execute<{ abertas: number; da_semana: number }>(sql`select ${CONTAS_DAS_VAGAS(semana)} from liame.content_campaign_suggestion where brand_id = ${brandId}`)).rows[0] ?? {
    abertas: 0,
    da_semana: 0,
  };
  const n = quantasAbrem(c.abertas, c.da_semana);
  if (n <= 0) return [];
  const r = await tx.execute<{ id: string }>(sql`
    update liame.content_campaign_suggestion s
       set status = 'aberta', week_start = ${semana}::date, opened_at = ${quando}, updated_at = ${quando}
     where s.id in (select x.id from liame.content_campaign_suggestion x
                     where x.brand_id = ${brandId} and x.status = 'na_fila' and (x.expires_at is null or x.expires_at > ${quando})
                     order by x.priority, x.score desc, x.created_at, x.id
                     limit ${n})
    returning s.id`);
  return r.rows.map((x) => x.id);
}

/**
 * Trava a vez da marca (a linha de `content_campaign_suggestion_turn`), criando-a se faltar: a rotina e as ações das
 * pessoas (dispensar, desfazer, usar) passam por ela, uma de cada vez, e as vagas não se cruzam.
 */
export async function travarAVez(tenantId: string, brandId: string, agora: Date): Promise<{ checked_at: Date | string | null }> {
  const tx = currentTx();
  await tx.execute(sql`
    insert into liame.content_campaign_suggestion_turn (brand_id, tenant_id, next_at, created_at, updated_at)
    values (${brandId}, ${tenantId}, ${agora.toISOString()}::timestamptz, ${agora.toISOString()}::timestamptz, ${agora.toISOString()}::timestamptz)
    on conflict (brand_id) do nothing`);
  return (await tx.execute<{ checked_at: Date | string | null }>(sql`select checked_at from liame.content_campaign_suggestion_turn where brand_id = ${brandId} for update`)).rows[0]!;
}

/** Os dias da volta do produto dispensado (D-PC-54), para a gravação da dispensa. */
export const DIAS_DA_VOLTA_DO_PRODUTO = DIAS_DA_VOLTA;
