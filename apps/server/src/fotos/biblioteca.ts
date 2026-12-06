import type { BrandPhotoQuality, BrandPhotoUsage, BrandPhotoUse } from '@liame/contracts';
import type { Tx } from '@liame/database';
import { type SQL, sql } from 'drizzle-orm';
import { medidaFinal } from '../conteudo/medida.js';
import { diaNoFuso } from '../results/fora-do-normal.js';
import { type AvisoDaQualidade, avisosDaQualidade, comoFoi, gruposDasQuaseIguais, type MotivoDeLado, motivosDeLado, voltaEm } from './qualidade.js';

// A biblioteca de Fotos por código, do lado do banco (plano de conteúdo, PC3, parte 1; §6.1; D-PC-37): o grupo das quase
// iguais (refeito a cada análise, a cada "não é igual" e a cada foto apagada), as fotos do grupo para a R4 (a SQL que o Estrategista, o ajuste
// do plano e as peças da semana usam) e, para a tela de Fotos, a qualidade e o uso de cada foto. Na parte 2, as fotos que a
// escolha automática do plano deixa de lado (`fotosDeLadoNaEscolha`) e o que prende uma foto pela R4 no dia de um item
// (`usoQuePrendeAFoto`, para a ligação de "A produzir"). Tudo na transação de quem chama; as contas são as de `qualidade.ts`.
// Na parte 3 (D-PC-38), a foto trazida do Instagram tem o post de onde veio como o PRIMEIRO USO: a data dele e o resultado
// dele contam em todo lugar que lê o uso (a R4 do Estrategista, do ajuste, das peças e da ligação; o "foi bem / foi mal";
// a lista de usos e o descanso da tela), pelas mesmas consultas (`ultimoUsoDaR4`, `origemNaJanelaDaR4`, `origensDaMarca`).

/**
 * O canal `c` do post `p` conta como uso do post (o que saiu e o que está para sair), na R4 e na R2: o canal `publicando` ou
 * `publicado`, e o `aguardando` só enquanto o pedido do post em Aprovações ainda pode sair. O pedido recusado ou cancelado
 * (`cancelada`), o que venceu (`expirada`) e o que falhou (`falhou`) terminaram: o canal que ficou `aguardando` não sai mais
 * e não prende a foto nem a hora (ERR-280; a mesma regra de `situacaoDoPost`, lida na hora, que vale também para os posts
 * que já estão no banco). O post sem pedido conta, como antes.
 */
export function canalQueConta(c: SQL, p: SQL): SQL {
  return sql`(${c}.status in ('publicando', 'publicado') or (${c}.status = 'aguardando' and not ${pedidoDoPostTerminou(p)}))`;
}

/** O pedido do post `p` em Aprovações terminou sem sair: recusado ou cancelado, vencido ou que falhou (ERR-280). */
function pedidoDoPostTerminou(p: SQL): SQL {
  return sql`exists (select 1 from liame.action_request a where a.id = ${p}.action_id and a.tenant_id = ${p}.tenant_id
                      and a.status in ('cancelada', 'expirada', 'falhou'))`;
}

/**
 * O post `p` tem algum canal que conta como uso (`canalQueConta`): a condição única da R4 e da R2. A mesma conta de
 * `canalQueConta`, escrita para o Postgres trocar o `exists` do canal por uma junção (ERR-282): o `exists` fica só com o
 * canal e a situação (como antes da ERR-280), e o pedido terminado vem à parte, só nos posts que passaram. Com o pedido
 * dentro do `exists` (olhando o post de fora), o plano virou um laço post × canal inteiro a cada foto da R4 — 160 vezes o
 * custo, o Estrategista de 3,9 s para 58 s no CI. Igual a `canalQueConta`: um canal `publicando`/`publicado` conta sempre;
 * sem ele, o `aguardando` conta enquanto o pedido não terminou.
 */
export function postQueConta(p: SQL): SQL {
  return sql`(exists (select 1 from liame.social_post_channel c where c.post_id = ${p}.id and c.status in ('aguardando', 'publicando', 'publicado'))
      and (${p}.action_id is null or not ${pedidoDoPostTerminou(p)}
           or exists (select 1 from liame.social_post_channel c2 where c2.post_id = ${p}.id and c2.status in ('publicando', 'publicado'))))`;
}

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

/**
 * O post `p` usou a foto `foto` ou uma do grupo dela: como a foto do post, como um item do carrossel ou dentro do vídeo
 * montado com fotos que o post leva (o Reels montado da peça, PC12: as fotos do vídeo saíram com ele; V197).
 */
export function postDoGrupo(p: SQL, foto: SQL): SQL {
  return sql`(${p}.photo_id in ${fotosDoGrupo(foto)}
              or exists (select 1 from liame.social_post_item si where si.post_id = ${p}.id and si.photo_id in ${fotosDoGrupo(foto)})
              or exists (select 1 from liame.video_montage vm where vm.photo_id = ${p}.photo_id
                            and exists (select 1 from unnest(vm.media_ids) as m(id) where m.id in ${fotosDoGrupo(foto)})))`;
}

/**
 * As fotos de `foto` (ou do grupo dela) que o vídeo montado de outro item do mesmo plano pediu e que ainda não saiu (na
 * fila, montando ou pronto, antes de o post existir): a R4 da peça não as escolhe de novo na janela (PC12; V197).
 */
export function montagemDoPlanoNaJanela(planId: string, itemId: string, foto: SQL, dia: string): SQL {
  return sql`exists (select 1 from liame.video_montage vm join liame.content_plan_item o on o.id = vm.plan_item_id
                      where o.plan_id = ${planId} and o.id <> ${itemId} and vm.status <> 'nao_deu'
                        and ${itemNaJanelaDaR4(sql`o`, dia)}
                        and exists (select 1 from unnest(vm.media_ids) as m(id) where m.id in ${fotosDoGrupo(foto)}))`;
}

/**
 * A janela da R4 em volta do dia de um item do plano, no fuso da loja: o post `sp` que sai (ou saiu) de 20 dias antes a 20
 * dias depois do dia (os 21 dias de `DIAS_SEM_REPETIR_FOTO`, para os dois lados). A mesma janela na escolha das peças da
 * semana (`fotosLivresDaPeca`) e na ligação da foto a um pedido de "A produzir" (`usoQuePrendeAFoto`).
 */
export function postNaJanelaDaR4(sp: SQL, dia: string, fuso: string): SQL {
  return naJanelaDaR4(sql`${sp}.publish_at`, dia, fuso);
}

/** O instante dentro da janela da R4 em volta do dia de um item (de 20 dias antes a 20 dias depois, no fuso da loja). */
function naJanelaDaR4(instante: SQL, dia: string, fuso: string): SQL {
  return sql`${instante} >= ((${dia}::date - 20)::timestamp at time zone ${fuso}) and ${instante} < ((${dia}::date + 21)::timestamp at time zone ${fuso})`;
}

/**
 * A foto `foto` (ou uma do grupo dela) veio de um post do Instagram (D-PC-38) e o post de origem cumpre `onde` (sobre o
 * pedido `i`): o post de origem conta como um uso da foto. A origem é o item que entrou (`it.status = 'entrou'`).
 */
function origemDoGrupo(foto: SQL, onde: SQL): SQL {
  return sql`exists (select 1 from liame.brand_photo_import_item it join liame.brand_photo_import i on i.id = it.import_id
                      where it.status = 'entrou' and it.photo_id in ${fotosDoGrupo(foto)} and ${onde})`;
}

/** A foto (ou a quase igual dela) veio de um post do Instagram publicado dentro da janela da R4 do dia (D-PC-38). */
export function origemNaJanelaDaR4(foto: SQL, dia: string, fuso: string): SQL {
  return origemDoGrupo(foto, naJanelaDaR4(sql`i.published_at`, dia, fuso));
}

/**
 * O último dia (no fuso da loja, `AAAA-MM-DD`) em que a foto `foto` ou uma do grupo dela foi usada, como a R4 conta: o
 * post da marca que saiu ou está para sair (a foto do post ou um item do carrossel) e o post do Instagram de onde ela foi
 * trazida (o primeiro uso, D-PC-38). Nulo quando nunca. A consulta única do Estrategista do calendário e do ajuste do plano
 * (ERR-264: uma régua só para todos os que contam o uso). `contaOPost` (opcional) é a condição sobre o post `p` para ele
 * contar: o ajuste com a função `criacao_ia` (PC13) deixa de fora a peça ainda não aprovada do próprio plano, que é o uso
 * do item (contado pelo item, como o `scheduled`), e não um uso de antes.
 */
export function ultimoUsoDaR4(foto: SQL, fuso: string, contaOPost?: (p: SQL) => SQL): SQL {
  return sql`(select to_char(max(u.quando at time zone ${fuso}), 'YYYY-MM-DD') from (
      select p.publish_at as quando from liame.social_post p
       where ${postDoGrupo(sql`p`, foto)}
         and ${postQueConta(sql`p`)}
         ${contaOPost ? sql`and ${contaOPost(sql`p`)}` : sql``}
      union all
      select i.published_at from liame.brand_photo_import_item it join liame.brand_photo_import i on i.id = it.import_id
       where it.status = 'entrou' and it.photo_id in ${fotosDoGrupo(foto)}) u)`;
}

/** A origem de uma foto trazida do Instagram, como o uso dela lê (D-PC-38). */
export type OrigemDaFoto = {
  photo_id: string;
  kind: string;
  permalink: string | null;
  published_at: Date | string;
  day: string;
  result: string | null;
  result_reason: string | null;
};

/** O teto das origens lidas de uma marca (a aba traz até 50 posts por vez; o carrossel, até 20 fotos cada). */
const ORIGENS_LIDAS = 5000;

/** As origens das fotos da marca trazidas do Instagram (D-PC-38), com o dia no fuso da loja (na transação de quem chama). */
export async function origensDaMarca(tx: Tx, brandId: string, fuso: string): Promise<OrigemDaFoto[]> {
  return (
    await tx.execute<OrigemDaFoto>(sql`
      select it.photo_id, i.kind, i.permalink, i.published_at, to_char(i.published_at at time zone ${fuso}, 'YYYY-MM-DD') as day, i.result, i.result_reason
        from liame.brand_photo_import_item it
        join liame.brand_photo_import i on i.id = it.import_id
       where it.brand_id = ${brandId} and it.status = 'entrou' and it.photo_id is not null
       order by i.published_at desc, it.photo_id
       limit ${ORIGENS_LIDAS}`)
  ).rows;
}

/** A mesma janela para outro item do calendário (`o`): o dia dele de 20 dias antes a 20 dias depois. */
export function itemNaJanelaDaR4(o: SQL, dia: string): SQL {
  return sql`${o}.day between ${dia}::date - 20 and ${dia}::date + 20`;
}

/**
 * O que prende a foto pela R4 no dia do item: o post (ou o outro item do plano, ou o post do Instagram de onde a foto foi
 * trazida, `origem`), o dia dele e a foto do grupo que ele usou.
 */
export type UsoQuePrende = { onde: 'post' | 'item' | 'origem'; dia: string; foto: string };

/**
 * A foto (ou a quase igual dela) está presa pela R4 no dia do item? Devolve o uso mais perto do dia (um post da marca que
 * saiu ou está para sair, ou outro item aprovado do mesmo plano, dentro da janela) ou nulo quando ela está livre. As
 * mesmas condições de `fotosLivresDaPeca` (a escolha das peças), para a ligação de "A produzir" recusar o que a escolha
 * automática deixaria de fora. Na transação de quem chama. `semOPost`: o post da peça do próprio item, que o passo de quem
 * chama refaz (a edição do item, PC14): ele não conta como uso, senão a foto do item reprova a R4 contra si mesma (ERR-277).
 */
export async function usoQuePrendeAFoto(
  tx: Tx,
  alvo: { tenantId: string; brandId: string; planId: string; itemId: string; dia: string; fuso: string; semOPost?: string | null },
  fotoId: string,
): Promise<UsoQuePrende | null> {
  const foto = sql`${fotoId}::uuid`;
  const semOPost = alvo.semOPost ? sql`and sp.id <> ${alvo.semOPost}::uuid` : sql``;
  const r = await tx.execute<UsoQuePrende>(sql`
    select x.onde, x.dia, x.foto from (
      select 'post' as onde, to_char(sp.publish_at at time zone ${alvo.fuso}, 'YYYY-MM-DD') as dia,
             case when sp.photo_id in ${fotosDoGrupo(foto)} then sp.photo_id
                  else coalesce(
                    (select si.photo_id from liame.social_post_item si where si.post_id = sp.id and si.photo_id in ${fotosDoGrupo(foto)} order by si.position limit 1),
                    (select m.id from liame.video_montage vm, unnest(vm.media_ids) with ordinality as m(id, n)
                      where vm.photo_id = sp.photo_id and m.id in ${fotosDoGrupo(foto)} order by m.n limit 1)) end as foto
        from liame.social_post sp
       where sp.tenant_id = ${alvo.tenantId} and sp.brand_id = ${alvo.brandId} ${semOPost}
         and ${postDoGrupo(sql`sp`, foto)}
         and ${postNaJanelaDaR4(sql`sp`, alvo.dia, alvo.fuso)}
         and ${postQueConta(sql`sp`)}
      union all
      select 'item' as onde, to_char(o.day, 'YYYY-MM-DD') as dia,
             case when o.photo_id in ${fotosDoGrupo(foto)} then o.photo_id else o.produced_photo_id end as foto
        from liame.content_plan_item o
       where o.plan_id = ${alvo.planId} and o.id <> ${alvo.itemId} and o.status in ('proposto', 'trocado', 'aprovado') and o.piece_status is distinct from 'fora'
         and (o.photo_id in ${fotosDoGrupo(foto)} or o.produced_photo_id in ${fotosDoGrupo(foto)})
         and ${itemNaJanelaDaR4(sql`o`, alvo.dia)}
      union all
      -- O vídeo montado do Reels de outro item do plano, que pediu a foto e ainda não saiu (PC12).
      select 'item' as onde, to_char(o.day, 'YYYY-MM-DD') as dia, m.id as foto
        from liame.video_montage vm
        join liame.content_plan_item o on o.id = vm.plan_item_id
        cross join lateral unnest(vm.media_ids) as m(id)
       where o.plan_id = ${alvo.planId} and o.id <> ${alvo.itemId} and vm.status <> 'nao_deu'
         and m.id in ${fotosDoGrupo(foto)}
         and ${itemNaJanelaDaR4(sql`o`, alvo.dia)}
      union all
      -- O post do Instagram de onde a foto (ou a quase igual dela) foi trazida: o primeiro uso (D-PC-38).
      select 'origem' as onde, to_char(i.published_at at time zone ${alvo.fuso}, 'YYYY-MM-DD') as dia, it.photo_id as foto
        from liame.brand_photo_import_item it
        join liame.brand_photo_import i on i.id = it.import_id
       where i.tenant_id = ${alvo.tenantId} and i.brand_id = ${alvo.brandId} and it.status = 'entrou'
         and it.photo_id in ${fotosDoGrupo(foto)}
         and ${naJanelaDaR4(sql`i.published_at`, alvo.dia, alvo.fuso)}
    ) x
    order by abs(x.dia::date - ${alvo.dia}::date), x.dia, x.onde
    limit 1`);
  return r.rows[0] ?? null;
}

/**
 * As fotos da marca que a escolha automática do plano de conteúdo deixa de lado (D-PC-37, segunda metade; §6.1), com os
 * motivos (`motivosDeLado`): o aviso da qualidade em aberto, com a análise feita, e a que foi mal. O Estrategista do
 * calendário, a troca de foto do ajuste do plano e a escolha das peças da semana tiram estas da lista que oferecem; a
 * tela de Fotos diz o mesmo na gaveta (`usage.left_out`). Duas leituras da marca inteira, na transação de quem chama: as
 * análises lidas sem a marca "está boa" e as medidas do plano dos posts com foto (nunca uma leitura por foto).
 */
export async function fotosDeLadoNaEscolha(tx: Tx, brandId: string): Promise<Map<string, MotivoDeLado[]>> {
  const deLado = new Map<string, MotivoDeLado[]>();
  const lidas = (
    await tx.execute<{ photo_id: string; light_high: string | number | null; sharpness: string | number | null; kind: string; width: number }>(sql`
      select a.photo_id, a.light_high, a.sharpness, f.kind, f.width
        from liame.brand_photo_analysis a
        join liame.brand_photo f on f.id = a.photo_id and f.status = 'pronta' and f.removed_at is null
       where a.brand_id = ${brandId} and a.status = 'lida' and a.marked_ok_at is null`)
  ).rows;
  for (const l of lidas) {
    const avisos = avisosDaQualidade({ clara: numero(l.light_high), nitidez: numero(l.sharpness), largura: l.width, video: l.kind === 'video' });
    const motivos = motivosDeLado({ analisada: true, avisos, marcadaBoa: false, veredito: null });
    if (motivos.length) deLado.set(l.photo_id, motivos);
  }
  for (const [foto, veredito] of await veredictosDasFotos(tx, brandId)) {
    const motivos = motivosDeLado({ analisada: false, avisos: [], marcadaBoa: false, veredito });
    if (motivos.length) deLado.set(foto, [...(deLado.get(foto) ?? []), ...motivos]);
  }
  return deLado;
}

/** O teto das linhas de medida lidas para o "foi bem / foi mal" (cada post do plano tem até 3 medidas). */
const MEDIDAS_LIDAS = 20_000;

/**
 * "Foi bem / foi mal" de cada foto da marca que saiu num post medido do plano (a mesma regra da tela: `medidaFinal` de cada
 * post, e `comoFoi` sobre os posts da foto, o mais novo primeiro). A foto do post e os itens do carrossel contam.
 */
async function veredictosDasFotos(tx: Tx, brandId: string): Promise<Map<string, 'bem' | 'mal'>> {
  const fuso = await fusoDaMarca(tx, brandId);
  const linhas = (
    await tx.execute<{ photo_id: string; post_id: string; at: Date | string; day: string; span: '24h' | '48h' | '7d'; status: 'esperando' | 'feito'; result: string | null }>(sql`
      select ph.photo_id, p.id as post_id, coalesce((select min(c.published_at) from liame.social_post_channel c where c.post_id = p.id and c.status = 'publicado'), p.publish_at) as at,
             to_char(p.publish_at at time zone ${fuso}, 'YYYY-MM-DD') as day, m.span, m.status, m.result
        from liame.content_plan_measure m
        join liame.social_post p on p.id = m.post_id and p.brand_id = ${brandId}
        cross join lateral (select p.photo_id as photo_id union select si.photo_id from liame.social_post_item si where si.post_id = p.id) ph
       where ph.photo_id is not null
         and ${postQueConta(sql`p`)}
       limit ${MEDIDAS_LIDAS}`)
  ).rows;
  // As medidas de cada post de cada foto; o resultado do post é o da medida final (a de 7 dias, se feita; senão, a de 48 horas).
  const porFoto = new Map<string, Map<string, { at: string; dia: string; medidas: Array<{ span: '24h' | '48h' | '7d'; status: 'esperando' | 'feito'; result: string | null }> }>>();
  for (const l of linhas) {
    const posts = porFoto.get(l.photo_id) ?? new Map();
    const post = posts.get(l.post_id) ?? { at: iso(l.at), dia: l.day, medidas: [] };
    post.medidas.push({ span: l.span, status: l.status, result: l.result });
    posts.set(l.post_id, post);
    porFoto.set(l.photo_id, posts);
  }
  const usosPorFoto = new Map<string, Array<{ at: string; dia: string; resultado: string | null }>>();
  for (const [foto, posts] of porFoto) {
    usosPorFoto.set(
      foto,
      [...posts.values()].map((p) => ({ at: p.at, dia: p.dia, resultado: medidaFinal(p.medidas)?.result ?? null })),
    );
  }
  // O post do Instagram de onde a foto foi trazida é o primeiro uso dela, com o resultado dele (D-PC-38).
  for (const o of await origensDaMarca(tx, brandId, fuso)) {
    usosPorFoto.set(o.photo_id, [...(usosPorFoto.get(o.photo_id) ?? []), { at: iso(o.published_at), dia: o.day, resultado: o.result }]);
  }
  const vereditos = new Map<string, 'bem' | 'mal'>();
  for (const [foto, usos] of usosPorFoto) {
    const v = comoFoi([...usos].sort((a, b) => b.at.localeCompare(a.at)).map((u) => ({ dia: u.dia, resultado: u.resultado })));
    if (v) vereditos.set(foto, v);
  }
  return vereditos;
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
 * Por quanto tempo a ligação de "A produzir" espera a conferência da mídia que acabou de entrar (a análise da vez do envio
 * leva segundos). Passado o prazo, a ligação segue sem ela (a R4 da própria foto continua valendo; só a quase igual ainda
 * não é conhecida): com a rotina da análise parada, a recusa "tente de novo em alguns segundos" não pode durar para sempre.
 */
export const MINUTOS_CONFERINDO = 10;

/** A mídia ainda está na primeira conferência da entrada (na fila, na vez do envio, sem tentativa), dentro do prazo? */
export function aindaConferindo(
  a: { status: string | null; priority: number | null; attempts: number | null; updatedAt: Date | string | null },
  agora: Date,
): boolean {
  if (a.status !== 'na_fila' || a.priority !== VEZ_DO_ENVIO || a.attempts !== 0 || a.updatedAt === null) return false;
  return agora.getTime() - new Date(a.updatedAt).getTime() < MINUTOS_CONFERINDO * 60_000;
}

/**
 * Põe a mídia na fila da análise (na transação de quem chama): a nova entra; a que já tinha a análise volta para a fila
 * sem o resultado de antes (a capa nova do vídeo), com a correção da pessoa guardada ("a foto está boa" e os "não é
 * igual" ficam). O envio e a capa usam a vez da frente.
 * O vídeo ganha também a vez dos trechos (PC3, parte 4), com a mesma vez da análise; a capa nova não refaz os trechos (o
 * vídeo é o mesmo): só abre a vez de quem ainda não tinha.
 */
export async function porNaFilaDaAnalise(tx: Tx, foto: { id: string; tenantId: string; brandId: string }, vez: number, agora: Date): Promise<void> {
  const ref = sql`${agora.toISOString()}::timestamptz`;
  await tx.execute(sql`
    insert into liame.brand_photo_analysis (photo_id, tenant_id, brand_id, status, priority, next_at, segments_status, segments_next_at, created_at, updated_at)
    select ${foto.id}, ${foto.tenantId}, ${foto.brandId}, 'na_fila', ${vez}, ${ref},
           case when f.kind = 'video' then 'na_fila' end, case when f.kind = 'video' then ${ref} end, ${ref}, ${ref}
      from liame.brand_photo f where f.id = ${foto.id}
    on conflict (photo_id) do update set
      status = 'na_fila', priority = excluded.priority, next_at = excluded.next_at, reason = null, attempts = 0,
      phash = null, phash_blocks = null, layout = null, light_mean = null, light_high = null, sharpness = null, took_ms = null,
      analyzed_at = null, similar_group = null, updated_at = excluded.updated_at,
      segments_status = coalesce(brand_photo_analysis.segments_status, excluded.segments_status),
      segments_next_at = case when brand_photo_analysis.segments_status is null then excluded.segments_next_at else brand_photo_analysis.segments_next_at end`);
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
               where c.post_id = p.id and ${canalQueConta(sql`c`, sql`p`)}) as channels,
             exists (select 1 from liame.social_post_channel c where c.post_id = p.id and c.status = 'publicado') as saiu,
             (select min(c.published_at) from liame.social_post_channel c where c.post_id = p.id and c.status = 'publicado') as published_at,
             to_char(p.publish_at at time zone ${fuso}, 'YYYY-MM-DD') as day
        from liame.social_post p
       where p.brand_id = ${brandId}
         and ${postQueConta(sql`p`)}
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
  // O post do Instagram de onde a foto foi trazida (D-PC-38): o primeiro uso, com o resultado dele, na lista, na R4 (o
  // descanso, também o da quase igual do grupo) e no "foi bem / foi mal".
  for (const o of await origensDaMarca(tx, brandId, fuso)) {
    const uso: BrandPhotoUse & { dia: string } = {
      kind: o.kind === 'carrossel' ? 'origem_carrossel' : 'origem_post',
      channels: ['instagram'],
      status: 'saiu',
      at: iso(o.published_at),
      result: o.result,
      result_reason: o.result === 'sem_numero' || o.result === 'sem_media' ? o.result_reason : null,
      post_id: null,
      montage_id: null,
      permalink: o.permalink,
      dia: o.day,
    };
    usosDaFoto.set(o.photo_id, [...(usosDaFoto.get(o.photo_id) ?? []), uso]);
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
    // Os posts (os do Liame e o de origem, D-PC-38) dão o veredito; o vídeo montado não tem medida.
    const veredito = comoFoi(usos.filter((u) => u.kind !== 'video_montado').map((u) => ({ dia: u.dia, resultado: u.result })));
    const usage: BrandPhotoUsage = {
      items: usos.slice(0, USOS_NA_FOTO).map(({ dia: _dia, ...u }) => u),
      total: usos.length,
      verdict: veredito,
      rests_until: descansaAte,
      rests_because_of: descansaAte ? porCausaDe : null,
      // A escolha automática do plano (PC3, parte 2): a mesma regra de `fotosDeLadoNaEscolha`, com o que esta leitura já tem.
      left_out: motivosDeLado({ analisada: lida, avisos: qualidade, marcadaBoa: Boolean(marcada), veredito }),
    };
    porFoto.set(f.id, { quality, usage });
  }
  return { hoje, porFoto };
}
