import { type SQL, sql } from 'drizzle-orm';

// A mídia que a IA mexeu num post (PC15, parte 1; L3 e D-PC-77 do `plano-conteudo.md` §18; base §20.6): o post com ela sai
// com `is_ai_generated=true` no contêiner do Instagram, e as telas mostram o selo antes de aprovar. Uma regra só, em SQL,
// para a publicação (`lerEstadoDoPost`), a Agenda e Aprovações (`lerPosts`) e as peças do plano: o que a tela diz é o que
// sai (V74).
//
// Derivada da mídia, nunca estado novo: a foto editada pelo DMS Graph é uma linha NOVA em `brand_photo` (migration 0164)
// com `edited_at`, que não muda depois de gravado; a foto do post é presa no pedido pelo resumo do arquivo. O hash da
// aprovação não muda e as aprovações pendentes continuam valendo. A marca é `edited_at`, não `edited_from_id`: a original
// apagada deixa o `edited_from_id` nulo (`on delete set null`), e a foto continua editada.

/** O que a IA fez com a mídia do post: `ajustada` (a foto editada pelo DMS Graph). */
export const MIDIA_AJUSTADA = 'ajustada';
/** O que a IA fez com a mídia do post: `criada` (a imagem ou o vídeo criado do zero pela chave da empresa, A7 · W15d). */
export const MIDIA_CRIADA = 'criada';

/**
 * A mídia do post (`p`) que cumpre a `marca` (sobre `ia_f`, a linha de `brand_photo`): a foto do post ou do Story, a capa
 * do Reels, qualquer foto do carrossel (o campo vai só no contêiner dele) ou uma das fotos de dentro do vídeo montado pelo
 * Liame (Z15: `video_montage.media_ids`). Cada parte é um `exists` pela chave, sem olhar dois níveis acima (ERR-282).
 */
function midiaDoPostCom(p: SQL, marca: SQL): SQL<boolean> {
  return sql<boolean>`(
    exists (select 1 from liame.brand_photo ia_f
             where ia_f.id in (${p}.photo_id, ${p}.cover_photo_id) and ia_f.tenant_id = ${p}.tenant_id and ${marca})
    or exists (select 1 from liame.social_post_item ia_i join liame.brand_photo ia_f on ia_f.id = ia_i.photo_id
                where ia_i.post_id = ${p}.id and ia_i.tenant_id = ${p}.tenant_id and ia_f.tenant_id = ia_i.tenant_id and ${marca})
    or exists (select 1 from liame.brand_photo ia_v
                 join liame.video_montage ia_m on ia_m.id = ia_v.montage_id and ia_m.tenant_id = ia_v.tenant_id
                 join liame.brand_photo ia_f on ia_f.id = any(ia_m.media_ids) and ia_f.tenant_id = ia_m.tenant_id
                where ia_v.id = ${p}.photo_id and ia_v.tenant_id = ${p}.tenant_id and ${marca})
  )`;
}

/**
 * O post (`p`, o apelido de `liame.social_post` na consulta) tem mídia que a IA mexeu: a foto editada pelo DMS Graph
 * (`edited_at`) ou a mídia criada do zero (`ai_created_at`, A7 · W15d) em qualquer parte dele (`midiaDoPostCom`). É o que
 * a publicação lê para o `is_ai_generated` (L3).
 */
export function postComMidiaDeIa(p: SQL): SQL<boolean> {
  return midiaDoPostCom(p, sql`(ia_f.edited_at is not null or ia_f.ai_created_at is not null)`);
}

/** O post tem mídia criada do zero pela IA (A7, W15d): o selo diz "Criado com IA" (a criada vence a ajustada). */
export function postComMidiaCriada(p: SQL): SQL<boolean> {
  return midiaDoPostCom(p, sql`ia_f.ai_created_at is not null`);
}

/**
 * A mídia do item do plano que a IA mexeu (PC15, parte 1; o `ai_media` do item, 18.6): a foto do item, ou a que chegou para
 * a "Foto a produzir", quando é uma foto editada pelo DMS Graph. Em JSON, como o contrato: o tipo, a foto, a original (só
 * pronta e não apagada: é para onde "Usar o original" volta), as opções da edição e o pedido escrito. Nulo sem mídia de IA.
 * `i`: o apelido de `liame.content_plan_item`.
 */
export function midiaDeIaDoItem(i: SQL): SQL {
  return sql`(
    select json_build_object('kind', ${MIDIA_AJUSTADA}::text, 'photo_id', ia_f.id,
                             'original_id', case when ia_o.status = 'pronta' and ia_o.removed_at is null then ia_o.id end,
                             'options', ia_f.edit_options, 'prompt', ia_f.edit_prompt)
      from liame.brand_photo ia_f
      left join liame.brand_photo ia_o on ia_o.id = ia_f.edited_from_id and ia_o.tenant_id = ia_f.tenant_id
     where ia_f.id = coalesce(${i}.photo_id, ${i}.produced_photo_id) and ia_f.tenant_id = ${i}.tenant_id
       and ia_f.edited_at is not null and ia_f.edit_options is not null
  )`;
}
