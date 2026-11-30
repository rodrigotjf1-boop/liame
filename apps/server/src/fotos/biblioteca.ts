import type { BrandPhotoQuality, BrandPhotoUsage, BrandPhotoUse } from '@liame/contracts';
import type { Tx } from '@liame/database';
import { type SQL, sql } from 'drizzle-orm';
import { medidaFinal } from '../conteudo/medida.js';
import { diaNoFuso } from '../results/fora-do-normal.js';
import { type AvisoDaQualidade, avisosDaQualidade, comoFoi, gruposDasQuaseIguais, voltaEm } from './qualidade.js';

// A biblioteca de Fotos por código, do lado do banco (plano de conteúdo, PC3, parte 1; §6.1; D-PC-37): o grupo das quase
// iguais (refeito a cada análise, a cada "não é igual" e a cada foto apagada), as fotos do grupo para a R4 (a SQL que o Estrategista, o ajuste
// do plano e as peças da semana usam) e, para a tela de Fotos, a qualidade e o uso de cada foto. Tudo na transação de
// quem chama; as contas são as de `qualidade.ts`.

/** As situações do canal que contam como uso do post (o que saiu e o que está para sair), como a R4 sempre contou. */
export const CANAL_QUE_CONTA = sql`('aguardando', 'publicando', 'publicado')`;

/**
 * As fotos do grupo de `foto` (ela e as quase iguais do grupo), para a R4 na SQL de quem chama: a foto do grupo que saiu
 * põe as outras para descansar (D-PC-37). Sem grupo, só ela.
 */
export function fotosDoGrupo(foto: SQL): SQL {
  return sql`(select ${foto} union select g.photo_id from liame.brand_photo_analysis g
               where g.similar_group = (select a.similar_group from liame.brand_photo_analysis a where a.photo_id = ${foto}))`;
}

/** O grupo de `foto` (o menor id do grupo), ou nulo sem quase igual: a coluna que a lista de fotos do plano leva. */
export function grupoDaFoto(foto: SQL): SQL {
  return sql`(select a.similar_group from liame.brand_photo_analysis a where a.photo_id = ${foto})`;
}

/** O post `p` usou a foto `foto` ou uma do grupo dela: como a foto do post ou como um item do carrossel. */
export function postDoGrupo(p: SQL, foto: SQL): SQL {
  return sql`(${p}.photo_id in ${fotosDoGrupo(foto)}
              or exists (select 1 from liame.social_post_item si where si.post_id = ${p}.id and si.photo_id in ${fotosDoGrupo(foto)}))`;
}

/**
 * Refaz os grupos das quase iguais da marca: os pares que a pessoa não marcou "não é igual", entre as fotos lidas que
 * estão em Fotos, juntados (`gruposDasQuaseIguais`); grava só o que mudou. Trava a linha da marca (`for no key update`:
 * não segura quem grava com a chave estrangeira dela) para dois refazeres da mesma marca não se cruzarem.
 */
export async function recalcularGrupos(tx: Tx, brandId: string, agora: Date): Promise<number> {
  await tx.execute(sql`select id from liame.brand where id = ${brandId} for no key update`);
  const pares = (
    await tx.execute<{ photo_id: string; other_id: string }>(sql`
      select s.photo_id, s.other_id
        from liame.brand_photo_similar s
        join liame.brand_photo_analysis a on a.photo_id = s.photo_id and a.status = 'lida'
        join liame.brand_photo_analysis b on b.photo_id = s.other_id and b.status = 'lida'
        join liame.brand_photo fa on fa.id = s.photo_id and fa.status = 'pronta' and fa.removed_at is null
        join liame.brand_photo fb on fb.id = s.other_id and fb.status = 'pronta' and fb.removed_at is null
       where s.brand_id = ${brandId} and s.dismissed_at is null`)
  ).rows.map((r) => [r.photo_id, r.other_id] as const);
  const grupos = [...gruposDasQuaseIguais(pares)];
  const quando = sql`${agora.toISOString()}::timestamptz`;
  let mudou = 0;
  if (grupos.length) {
    const valores = sql.join(
      grupos.map(([id, g]) => sql`(${id}::uuid, ${g}::uuid)`),
      sql`, `,
    );
    mudou += (
      await tx.execute(sql`
        update liame.brand_photo_analysis a set similar_group = v.g, updated_at = ${quando}
          from (values ${valores}) as v(id, g)
         where a.photo_id = v.id and a.brand_id = ${brandId} and a.status = 'lida' and a.similar_group is distinct from v.g`)
    ).rowCount ?? 0;
  }
  const comGrupo = grupos.map(([id]) => id);
  mudou += (
    await tx.execute(sql`
      update liame.brand_photo_analysis set similar_group = null, updated_at = ${quando}
       where brand_id = ${brandId} and similar_group is not null ${comGrupo.length ? sql`and photo_id not in ${comGrupo}` : sql``}`)
  ).rowCount ?? 0;
  return mudou;
}

/** A vez da mídia que acabou de entrar (a pessoa espera o aviso) e a das que já estavam na biblioteca (atrás das novas). */
export const VEZ_DO_ENVIO = 0;
export const VEZ_DA_BIBLIOTECA = 1;

/**
 * Põe a mídia na fila da análise (na transação de quem chama): a nova entra; a que já tinha a análise volta para a fila
 * sem o resultado de antes (a capa nova do vídeo), com a correção da pessoa guardada ("a foto está boa" e os "não é
 * igual" ficam). O envio e a capa usam a vez da frente.
 */
export async function porNaFilaDaAnalise(tx: Tx, foto: { id: string; tenantId: string; brandId: string }, vez: number, agora: Date): Promise<void> {
  const ref = sql`${agora.toISOString()}::timestamptz`;
  await tx.execute(sql`
    insert into liame.brand_photo_analysis (photo_id, tenant_id, brand_id, status, priority, next_at, created_at, updated_at)
    values (${foto.id}, ${foto.tenantId}, ${foto.brandId}, 'na_fila', ${vez}, ${ref}, ${ref}, ${ref})
    on conflict (photo_id) do update set
      status = 'na_fila', priority = excluded.priority, next_at = excluded.next_at, reason = null, attempts = 0,
      phash = null, phash_blocks = null, layout = null, light_mean = null, light_high = null, sharpness = null, took_ms = null,
      analyzed_at = null, similar_group = null, updated_at = excluded.updated_at`);
}

/** O fuso da marca: o da primeira loja dela (como o plano de conteúdo); sem loja, o de São Paulo. */
export async function fusoDaMarca(tx: Tx, brandId: string): Promise<string> {
  const r = await tx.execute<{ timezone: string | null }>(sql`select timezone from liame.unit where brand_id = ${brandId} order by created_at, id limit 1`);
  return r.rows[0]?.timezone ?? 'America/Sao_Paulo';
}

/** A foto como a tela de Fotos lê (o que a biblioteca precisa dela). */
export type FotoDaBiblioteca = { id: string; kind: string; width: number };

/** Quantos usos a foto mostra (os mais novos); o total vem junto. */
export const USOS_NA_FOTO = 12;
/** O teto dos posts da marca lidos para o uso (os mais novos). */
const POSTS_LIDOS = 2000;

type LinhaDaAnalise = {
  photo_id: string;
  status: string;
  light_mean: string | number | null;
  light_high: string | number | null;
  sharpness: string | number | null;
  similar_group: string | null;
  marked_ok_at: Date | string | null;
  marked_ok_by_name: string | null;
  analyzed_at: Date | string | null;
};

type LinhaDoPost = {
  id: string;
  format: string;
  media: string;
  photos: string[];
  channels: string[];
  saiu: boolean;
  publish_at: Date | string;
  published_at: Date | string | null;
  day: string;
};

const iso = (v: Date | string): string => (v instanceof Date ? v : new Date(v)).toISOString();
const numero = (v: string | number | null): number | null => (v === null ? null : Number(v));

const SITUACAO_DA_ANALISE: Record<string, string> = { na_fila: 'analisando', lida: 'pronta', falhou: 'falhou', sem_capa: 'sem_capa' };

/** O tipo do uso pelo post: o Story, o carrossel, o Reels (o vídeo no feed) ou o post de foto. */
function tipoDoUso(p: Pick<LinhaDoPost, 'format' | 'media'>): string {
  if (p.format === 'story') return 'story';
  if (p.media === 'carrossel') return 'carrossel';
  if (p.media === 'video') return 'reels';
  return 'post';
}

/**
 * A qualidade e o uso de cada foto da lista, para a tela (com a função `plano_conteudo` ligada). Uma leitura de cada
 * coisa para a lista inteira: a análise das fotos, os pares vivos, os grupos da marca, os posts da marca (até 2.000), as
 * medidas do plano desses posts e os vídeos montados. `hoje` no fuso da loja.
 */
export async function bibliotecaDasFotos(
  tx: Tx,
  brandId: string,
  fotos: readonly FotoDaBiblioteca[],
  agora: Date,
): Promise<{ hoje: string; porFoto: Map<string, { quality: BrandPhotoQuality; usage: BrandPhotoUsage }> }> {
  const fuso = await fusoDaMarca(tx, brandId);
  const hoje = diaNoFuso(agora, fuso);
  const porFoto = new Map<string, { quality: BrandPhotoQuality; usage: BrandPhotoUsage }>();
  if (!fotos.length) return { hoje, porFoto };
  const ids = fotos.map((f) => f.id);

  const analises = new Map(
    (
      await tx.execute<LinhaDaAnalise>(sql`
        select a.photo_id, a.status, a.light_mean, a.light_high, a.sharpness, a.similar_group, a.marked_ok_at, a.analyzed_at,
               (select u.name from liame.app_user u where u.id = a.marked_ok_by) as marked_ok_by_name
          from liame.brand_photo_analysis a
         where a.brand_id = ${brandId} and a.photo_id in ${ids}`)
    ).rows.map((l) => [l.photo_id, l]),
  );
  // Os pares vivos: as duas fotos em Fotos, sem o "não é igual".
  const pares = (
    await tx.execute<{ photo_id: string; other_id: string; phash_distance: number }>(sql`
      select s.photo_id, s.other_id, s.phash_distance
        from liame.brand_photo_similar s
        join liame.brand_photo fa on fa.id = s.photo_id and fa.status = 'pronta' and fa.removed_at is null
        join liame.brand_photo fb on fb.id = s.other_id and fb.status = 'pronta' and fb.removed_at is null
       where s.brand_id = ${brandId} and s.dismissed_at is null`)
  ).rows;
  const parecidas = new Map<string, Array<{ id: string; phash_distance: number }>>();
  for (const p of pares) {
    parecidas.set(p.photo_id, [...(parecidas.get(p.photo_id) ?? []), { id: p.other_id, phash_distance: Number(p.phash_distance) }]);
    parecidas.set(p.other_id, [...(parecidas.get(p.other_id) ?? []), { id: p.photo_id, phash_distance: Number(p.phash_distance) }]);
  }
  // Os grupos da marca (para a R4: a última vez do grupo inteiro, também das fotos fora da lista).
  const membros = new Map<string, string[]>();
  const grupoDe = new Map<string, string>();
  for (const g of (
    await tx.execute<{ photo_id: string; similar_group: string }>(sql`
      select photo_id, similar_group from liame.brand_photo_analysis where brand_id = ${brandId} and similar_group is not null`)
  ).rows) {
    grupoDe.set(g.photo_id, g.similar_group);
    membros.set(g.similar_group, [...(membros.get(g.similar_group) ?? []), g.photo_id]);
  }

  // Os posts da marca que usaram alguma foto (a do post ou um item do carrossel), o mais novo primeiro.
  const posts = (
    await tx.execute<LinhaDoPost>(sql`
      select p.id, p.format, p.media, p.publish_at,
             array_remove(array[p.photo_id::text] || coalesce((select array_agg(si.photo_id::text order by si.position) from liame.social_post_item si
                                                                where si.post_id = p.id and si.photo_id is not null), '{}'), null) as photos,
             (select coalesce(array_agg(distinct c.channel order by c.channel), '{}') from liame.social_post_channel c
               where c.post_id = p.id and c.status in ${CANAL_QUE_CONTA}) as channels,
             exists (select 1 from liame.social_post_channel c where c.post_id = p.id and c.status = 'publicado') as saiu,
             (select min(c.published_at) from liame.social_post_channel c where c.post_id = p.id and c.status = 'publicado') as published_at,
             to_char(p.publish_at at time zone ${fuso}, 'YYYY-MM-DD') as day
        from liame.social_post p
       where p.brand_id = ${brandId}
         and exists (select 1 from liame.social_post_channel c where c.post_id = p.id and c.status in ${CANAL_QUE_CONTA})
         and (p.photo_id is not null or exists (select 1 from liame.social_post_item si where si.post_id = p.id and si.photo_id is not null))
       order by p.publish_at desc, p.id desc
       limit ${POSTS_LIDOS}`)
  ).rows;
  // A medida do plano de cada post (PC8): a de 7 dias, se feita; senão, a de 48 horas; no Story, a de 24 horas.
  type MedidaDoPost = { span: '24h' | '48h' | '7d'; status: 'esperando' | 'feito'; result: string | null; reason: string | null };
  const medidas = new Map<string, MedidaDoPost[]>();
  const idsDosPosts = posts.map((p) => p.id);
  if (idsDosPosts.length) {
    for (const m of (
      await tx.execute<MedidaDoPost & { post_id: string }>(sql`
        select post_id, span, status, result, reason from liame.content_plan_measure where post_id in ${idsDosPosts}`)
    ).rows) {
      medidas.set(m.post_id, [...(medidas.get(m.post_id) ?? []), m]);
    }
  }
  const resultadoDo = (postId: string): { result: string | null; reason: string | null } => {
    const doPost = medidas.get(postId);
    if (!doPost?.length) return { result: null, reason: null };
    const final = medidaFinal(doPost);
    if (!final) return { result: 'esperando', reason: null };
    return { result: final.result, reason: final.result === 'sem_numero' || final.result === 'sem_media' ? final.reason : null };
  };
  const usosDaFoto = new Map<string, Array<BrandPhotoUse & { dia: string }>>();
  for (const p of posts) {
    const { result, reason } = resultadoDo(p.id);
    const uso: BrandPhotoUse & { dia: string } = {
      kind: tipoDoUso(p),
      channels: p.channels,
      status: p.saiu ? 'saiu' : 'agendado',
      at: iso(p.published_at ?? p.publish_at),
      result,
      result_reason: reason,
      post_id: p.id,
      montage_id: null,
      dia: p.day,
    };
    for (const foto of new Set(p.photos)) usosDaFoto.set(foto, [...(usosDaFoto.get(foto) ?? []), uso]);
  }
  // Os vídeos montados pelo Liame que usaram a foto (o uso fica na lista; a R4 conta só os posts).
  const montagens = (
    await tx.execute<{ id: string; created_at: Date | string; media: string[]; day: string }>(sql`
      select vm.id, vm.created_at, vm.media_ids::text[] as media, to_char(vm.created_at at time zone ${fuso}, 'YYYY-MM-DD') as day
        from liame.video_montage vm
       where vm.brand_id = ${brandId} and vm.status = 'pronto'
         and exists (select 1 from unnest(vm.media_ids) as u(id) where u.id in ${ids})`)
  ).rows;
  const montagensDaFoto = new Map<string, Array<BrandPhotoUse & { dia: string }>>();
  for (const m of montagens) {
    for (const foto of new Set(m.media)) {
      const uso = { kind: 'video_montado', channels: [], status: 'saiu', at: iso(m.created_at), result: null, result_reason: null, post_id: null, montage_id: m.id, dia: m.day };
      montagensDaFoto.set(foto, [...(montagensDaFoto.get(foto) ?? []), uso]);
    }
  }

  /** O último dia de uso em post de uma foto (a R4 conta o agendado também). */
  const ultimoDia = (foto: string): string | null => {
    const usos = usosDaFoto.get(foto);
    if (!usos?.length) return null;
    return usos.reduce((m, u) => (u.dia > m ? u.dia : m), usos[0]!.dia);
  };

  for (const f of fotos) {
    const a = analises.get(f.id) ?? null;
    const video = f.kind === 'video';
    const lida = a?.status === 'lida';
    const qualidade: AvisoDaQualidade[] = avisosDaQualidade({
      clara: lida ? numero(a.light_high) : null,
      nitidez: lida ? numero(a.sharpness) : null,
      largura: f.width,
      video,
    });
    const marcada = a?.marked_ok_at ?? null;
    const similares = (parecidas.get(f.id) ?? []).sort((x, y) => x.phash_distance - y.phash_distance || x.id.localeCompare(y.id));
    // A correção da pessoa vence (D-PC-36): a foto marcada "está boa" fica sem os avisos da qualidade.
    const avisos: string[] = [...(marcada ? [] : qualidade), ...(similares.length ? ['quase_igual'] : [])];
    const quality: BrandPhotoQuality = {
      status: SITUACAO_DA_ANALISE[a?.status ?? 'na_fila'] ?? 'analisando',
      light_mean: lida ? numero(a.light_mean) : null,
      light_high: lida ? numero(a.light_high) : null,
      sharpness: lida ? numero(a.sharpness) : null,
      warnings: avisos,
      marked_ok: marcada ? { at: iso(marcada), by: a?.marked_ok_by_name ?? null } : null,
      similar: similares,
      analyzed_at: a?.analyzed_at ? iso(a.analyzed_at) : null,
    };

    const usos = [...(usosDaFoto.get(f.id) ?? []), ...(montagensDaFoto.get(f.id) ?? [])].sort((x, y) => y.at.localeCompare(x.at));
    // O descanso: a última vez em post da foto ou de uma quase igual do grupo (a R4 com o grupo).
    const grupo = grupoDe.get(f.id);
    let ultimo = ultimoDia(f.id);
    let porCausaDe: string | null = null;
    for (const outra of grupo ? (membros.get(grupo) ?? []) : []) {
      if (outra === f.id) continue;
      const dia = ultimoDia(outra);
      if (dia && (!ultimo || dia > ultimo)) {
        ultimo = dia;
        porCausaDe = outra;
      }
    }
    const descansaAte = voltaEm(ultimo, hoje);
    const usage: BrandPhotoUsage = {
      items: usos.slice(0, USOS_NA_FOTO).map(({ dia: _dia, ...u }) => u),
      total: usos.length,
      verdict: comoFoi(usos.filter((u) => u.post_id).map((u) => ({ dia: u.dia, resultado: u.result }))),
      rests_until: descansaAte,
      rests_because_of: descansaAte ? porCausaDe : null,
    };
    porFoto.set(f.id, { quality, usage });
  }
  return { hoje, porFoto };
}
