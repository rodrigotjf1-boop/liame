import type { PostMetrics, PostResponse } from '@liame/contracts';
import type { Tx } from '@liame/database';
import { type SQL, sql } from 'drizzle-orm';
import { naoTerminouDePreparar, pedeUmPostNovo } from '../actions/post-publicacao.js';
import { linkComRastreio } from '../links/construtor.js';
import { MIDIA_AJUSTADA, MIDIA_CRIADA, postComMidiaCriada, postComMidiaDeIa } from './midia-de-ia.js';
import { pedidosDosPosts } from '../results/post-do-pedido.js';
import { poucasPessoasNaUltimaConferencia, temNumeros } from './numeros-do-post.js';
import { novaTentativa, recursoDoPost, situacaoDoApagar, situacaoDoPacote, situacaoDoPost } from './post-plano.js';

// A leitura dos posts como as telas os veem (a Agenda e o pedido em Aprovações, A6, Z5c): o post, os canais com a conta
// e a situação de cada um, e a situação do post pelo pedido. Fica à parte do serviço dos posts porque o serviço das
// ações também a usa (o serviço dos posts depende dele: a leitura não pode depender de volta).

type LinhaDoPost = {
  id: string;
  brand_id: string;
  kind: string;
  photo_id: string | null;
  crop_pos: number | null;
  /** `foto` ou `video` (A6, Z10), ou `carrossel` (PC7). */
  media: string;
  /** `post` ou `story` (A6, Z13). */
  format: string;
  /** O texto na imagem do Story de foto e as cores da faixa (PC19); os dois nulos juntos (a migration 0206 confere). */
  story_text: string | null;
  story_colors: { fundo: string; faixa: string; faixa_tinta: string } | null;
  /** No carrossel (PC7, parte 1), a proporção de todas as fotos no Instagram. */
  carousel_aspect: string | null;
  cover_photo_id: string | null;
  cover_offset_ms: number | null;
  publish_at: Date;
  action_id: string | null;
  created_at: Date;
  pedido_status: string | null;
  pedido_motivo: string | null;
  link_destino: string | null;
  link_origem: string | null;
  link_meio: string | null;
  link_campanha: string | null;
  link_codigo: string | null;
  /** A mídia que a IA mexeu (PC15, parte 1): a mesma regra da publicação. */
  midia_de_ia: boolean | null;
  midia_criada: boolean | null;
};
type LinhaDoCanal = {
  post_id: string;
  channel: string;
  connected_account_id: string | null;
  account_name: string | null;
  body: string;
  status: string;
  permalink: string | null;
  error: string | null;
  published_at: Date | null;
  attempted_at: Date | null;
  removed_at: Date | null;
  metrics: Record<string, unknown> | null;
  metrics_status: string | null;
  metrics_read_at: Date | null;
};
/** O pedido de apagar das redes mais novo de cada post (A6, Z5d, parte 6). */
type LinhaDoApagar = { resource_id: string; id: string; status: string; status_reason: string | null; created_at: Date; quem: string | null };
/** Uma foto do carrossel (PC7, parte 1). */
type LinhaDoItem = { post_id: string; position: number; photo_id: string | null; crop_pos: number | null };

const iso = (d: Date | string) => new Date(d).toISOString();
const isoOuNulo = (d: Date | string | null) => (d ? iso(d) : null);

/** Um número guardado: inteiro não negativo, ou nulo (o que veio fora do formato não passa para a tela). */
const numeroGuardado = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null);

/**
 * Os números do canal como o contrato os mostra (A6, Z7, parte c); nulo antes da primeira leitura e quando só há a marca
 * de poucas pessoas, sem número (PC8, arremate).
 */
function numerosDoCanal(m: Record<string, unknown> | null): PostMetrics | null {
  if (!m || !temNumeros(m)) return null;
  return {
    views: numeroGuardado(m.views),
    reach: numeroGuardado(m.reach),
    likes: numeroGuardado(m.likes),
    comments: numeroGuardado(m.comments),
    shares: numeroGuardado(m.shares),
    saves: numeroGuardado(m.saves),
    clicks: numeroGuardado(m.clicks),
    reactions: numeroGuardado(m.reactions),
  };
}

/** O fuso da empresa (o da Agenda e o da janela das 8h às 22h); São Paulo quando ela não tem um. */
export async function fusoDaEmpresa(tx: Tx, tenantId: string): Promise<string> {
  const r = await tx.execute<{ timezone: string | null }>(sql`select timezone from liame.organization where id = ${tenantId}`);
  return r.rows[0]?.timezone ?? 'America/Sao_Paulo';
}

/**
 * O post deste pedido já começou a sair em algum canal (ERR-207)? O canal `publicando` com o pedido ainda aprovado é a
 * Meta preparando o vídeo ou o contêiner entre uma conferência e outra: ela já recebeu o post, e na Página publica sozinha
 * o vídeo que recebeu. Cancelar aí diria "não saiu" sobre um post que pode sair.
 */
export async function postComCanalSaindo(tx: Tx, tenantId: string, pedido: string): Promise<boolean> {
  const r = await tx.execute(sql`
    select 1 from liame.social_post p
      join liame.social_post_channel ch on ch.post_id = p.id and ch.tenant_id = p.tenant_id
     where p.tenant_id = ${tenantId} and p.action_id = ${pedido} and ch.status = 'publicando'
     limit 1`);
  return r.rows.length > 0;
}

/**
 * Os posts da empresa que casam com o filtro (sobre `liame.social_post p`), com os canais, numa consulta para os posts e
 * uma para os canais. `prefixoDaRecusa`: o começo do motivo do pedido recusado (do serviço das ações), que separa
 * "recusado" de "cancelado". `agora`: a hora em que se lê (até quando dá para "Tentar de novo" num canal, A6, Z5d).
 */
export async function lerPosts(tx: Tx, tenantId: string, filtro: SQL, prefixoDaRecusa: string, agora: Date = new Date()): Promise<PostResponse[]> {
  const p = await tx.execute<LinhaDoPost>(sql`
    select p.id, p.brand_id, p.kind, p.photo_id, p.crop_pos, p.media, p.format, p.story_text, p.story_colors, p.carousel_aspect, p.cover_photo_id, p.cover_offset_ms, p.publish_at, p.action_id, p.created_at,
           r.status as pedido_status, r.status_reason as pedido_motivo,
           tl.destination_url as link_destino, tl.utm_source as link_origem, tl.utm_medium as link_meio, tl.utm_campaign as link_campanha, tl.code as link_codigo,
           ${postComMidiaDeIa(sql`p`)} as midia_de_ia, ${postComMidiaCriada(sql`p`)} as midia_criada
      from liame.social_post p
      left join liame.action_request r on r.id = p.action_id and r.tenant_id = p.tenant_id
      left join liame.tracking_link tl on tl.post_id = p.id and tl.tenant_id = p.tenant_id and tl.kind = 'post'
     where p.tenant_id = ${tenantId} and ${filtro}
     order by p.publish_at, p.id
     limit 500`);
  if (p.rows.length === 0) return [];
  const c = await tx.execute<LinhaDoCanal>(sql`
    select ch.post_id, ch.channel, ch.connected_account_id, a.name as account_name, ch.body, ch.status, ch.permalink, ch.error, ch.published_at,
           ch.attempted_at, ch.removed_at, ch.metrics, ch.metrics_status, ch.metrics_read_at
      from liame.social_post_channel ch
      left join liame.connected_account a on a.id = ch.connected_account_id
     where ch.tenant_id = ${tenantId} and ch.post_id in ${p.rows.map((x) => x.id)}
     order by ch.post_id, array_position(array['instagram', 'facebook', 'google']::text[], ch.channel), ch.channel`);
  const canaisDo = new Map<string, LinhaDoCanal[]>();
  for (const l of c.rows) canaisDo.set(l.post_id, [...(canaisDo.get(l.post_id) ?? []), l]);
  // O pedido de apagar das redes mais novo de cada post do Liame (A6, Z5d, parte 6; D-A6-57), com o nome de quem pediu.
  const doLiame = p.rows.filter((x) => x.kind === 'post').map((x) => recursoDoPost(x.id));
  const apagar = new Map<string, LinhaDoApagar>();
  if (doLiame.length) {
    const a = await tx.execute<LinhaDoApagar>(sql`
      select distinct on (r.resource_id) r.resource_id, r.id, r.status, r.status_reason, r.created_at, u.name as quem
        from liame.action_request r
        left join liame.app_user u on u.id = r.requested_by
       where r.tenant_id = ${tenantId} and r.tool = 'post_apagar' and r.resource_id in ${doLiame}
       order by r.resource_id, r.created_at desc, r.id desc`);
    for (const l of a.rows) apagar.set(l.resource_id, l);
  }
  // As fotos de cada carrossel (PC7, parte 1), na ordem: uma consulta para todos.
  const carrosseis = p.rows.filter((x) => x.media === 'carrossel').map((x) => x.id);
  const itensDo = new Map<string, LinhaDoItem[]>();
  if (carrosseis.length) {
    const i = await tx.execute<LinhaDoItem>(sql`
      select post_id, position, photo_id, crop_pos from liame.social_post_item
       where tenant_id = ${tenantId} and post_id in ${carrosseis}
       order by post_id, position`);
    for (const l of i.rows) itensDo.set(l.post_id, [...(itensDo.get(l.post_id) ?? []), l]);
  }
  // O que cada post com link trouxe pelo link dele (P33, D-A6-53): uma consulta para todos.
  const comLink = p.rows.filter((x) => x.link_codigo).map((x) => x.id);
  const pedidos = await pedidosDosPosts(tx, tenantId, comLink);
  return p.rows.map((l): PostResponse => {
    const canais = canaisDo.get(l.id) ?? [];
    const situacoes = canais.map((x) => x.status);
    const pedidoDeApagar = l.kind === 'post' ? apagar.get(recursoDoPost(l.id)) : undefined;
    // "Tentar de novo" (A6, Z5d; D-A6-54): em qual canal, e até quando; o pacote não tem.
    const tentativa =
      l.kind === 'post'
        ? novaTentativa(
            l.pedido_status,
            canais.map((x) => ({
              canal: x.channel,
              situacao: x.status,
              publicadoEm: x.published_at ? new Date(x.published_at) : null,
              pedePostNovo: pedeUmPostNovo(x.error),
              semPreparo: naoTerminouDePreparar(x.error),
              tentadoEm: x.attempted_at ? new Date(x.attempted_at) : null,
            })),
            agora,
          )
        : null;
    return {
      id: l.id,
      brand_id: l.brand_id,
      kind: l.kind,
      photo_id: l.photo_id,
      crop_pos: l.crop_pos,
      // O post com vídeo (A6, Z10) diz o que leva e a capa escolhida; o de foto segue como antes, sem as chaves.
      ...(l.media === 'video' ? { media: 'video', cover_photo_id: l.cover_photo_id, cover_offset_ms: l.cover_offset_ms } : {}),
      // O Story (A6, Z13) diz o formato; o post segue como antes, sem a chave.
      ...(l.format === 'story' ? { format: 'story' } : {}),
      // O texto na imagem do Story (PC19): a Agenda e Aprovações mostram a faixa como vai sair; sem texto, sem as chaves.
      ...(l.format === 'story' && l.story_text && l.story_colors
        ? { story_text: l.story_text, story_colors: { fundo: l.story_colors.fundo, faixa: l.story_colors.faixa, faixa_tinta: l.story_colors.faixa_tinta } }
        : {}),
      // O carrossel (PC7, parte 1) diz o que leva, a proporção e as fotos na ordem; o post de foto segue sem as chaves.
      ...(l.media === 'carrossel'
        ? {
            media: 'carrossel',
            ...(l.carousel_aspect ? { carousel_aspect: l.carousel_aspect } : {}),
            items: (itensDo.get(l.id) ?? []).map((x) => ({ position: x.position, photo_id: x.photo_id, crop_pos: x.crop_pos })),
          }
        : {}),
      publish_at: iso(l.publish_at),
      action_id: l.action_id,
      // O pacote não tem pedido: a situação é a dos canais dele (A6, Z8).
      status:
        l.kind === 'pacote'
          ? situacaoDoPacote(situacoes)
          : situacaoDoPost(l.pedido_status ? { status: l.pedido_status, status_reason: l.pedido_motivo } : null, situacoes, prefixoDaRecusa),
      created_at: iso(l.created_at),
      channels: canais.map((x) => ({
        channel: x.channel,
        account_id: x.connected_account_id,
        account_name: x.account_name,
        text: x.body,
        status: x.status,
        permalink: x.permalink,
        error: x.error,
        published_at: isoOuNulo(x.published_at),
        removed_at: isoOuNulo(x.removed_at),
        metrics: numerosDoCanal(x.metrics),
        // O Story visto por poucas pessoas fica `sem_dados` na tabela, com a marca nos números (PC8, arremate): a tela
        // recebe `poucas_pessoas` enquanto a última conferência for essa, e não pede para conectar de novo.
        metrics_status: poucasPessoasNaUltimaConferencia(x.metrics, x.metrics_read_at) ? 'poucas_pessoas' : x.metrics_status,
        metrics_read_at: isoOuNulo(x.metrics_read_at),
        retry_until: tentativa?.ok && tentativa.canais.includes(x.channel) ? tentativa.ate.toISOString() : null,
      })),
      removal: pedidoDeApagar
        ? {
            action_id: pedidoDeApagar.id,
            status: situacaoDoApagar(pedidoDeApagar.status, situacoes),
            // O porquê só do pedido que terminou sem apagar tudo (o que continua no ar diz onde e por quê).
            reason: pedidoDeApagar.status === 'falhou' ? pedidoDeApagar.status_reason : null,
            requested_by_name: pedidoDeApagar.quem,
            requested_at: iso(pedidoDeApagar.created_at),
          }
        : null,
      // O link do post (A6, Z7; D-A6-46), montado como na criação (o mesmo endereço que está no fim do texto da Página).
      link:
        l.link_destino && l.link_origem && l.link_meio && l.link_codigo
          ? linkComRastreio(l.link_destino, { utmSource: l.link_origem, utmMedium: l.link_meio, utmCampaign: l.link_campanha, codigo: l.link_codigo })
          : null,
      // O que o post trouxe pelo link (P33): zero quando ainda não trouxe nada; nulo sem link.
      link_orders: l.link_codigo
        ? (() => {
            const x = pedidos.get(l.id);
            return { orders: x?.orders ?? 0, revenue_micros: (x?.revenue ?? 0n).toString(), with_ad_orders: x?.comAnuncio ?? 0 };
          })()
        : null,
      // A mídia que a IA mexeu (PC15, parte 1): o selo e a frase de que sai marcado como IA no Instagram; sem ela, sem a chave.
      ...(l.midia_de_ia ? { ai_media: l.midia_criada ? MIDIA_CRIADA : MIDIA_AJUSTADA } : {}),
    };
  });
}
