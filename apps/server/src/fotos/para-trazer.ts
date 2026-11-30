import type { Tx } from '@liame/database';
import { sql } from 'drizzle-orm';
import type { FlagService } from '../flags/flag.service.js';
import { FLAG_FOTOS, FLAG_VIDEOS } from './fotos.service.js';
import { FLAG_DA_BIBLIOTECA } from './qualidade.js';
import type { PostParaTrazer } from './trazer-do-instagram.js';

// Trazer do Instagram para Fotos (plano de conteúdo, PC3, parte 3; D-PC-38): o que a leitura da aba "Do seu Instagram",
// a rota de trazer e o worker dividem: as funções que trazer pede e o estado de cada post no banco (na transação de quem
// chama). A régua da situação de cada post é a de `trazer-do-instagram.ts` (`situacaoParaTrazer`).

/**
 * As três funções que trazer pede: `fotos` e `videos` (a aba "Do seu Instagram" vem com os vídeos) e `plano_conteudo` (a
 * biblioteca da PC3). A rota, a leitura da aba e o worker conferem as mesmas.
 */
export async function trazerLigado(flags: FlagService, contexto: { tenantId: string; userId?: string | null; brandId: string }): Promise<boolean> {
  const c = flags.context({ tenantId: contexto.tenantId, userId: contexto.userId ?? undefined, brandId: contexto.brandId });
  for (const f of [FLAG_FOTOS, FLAG_VIDEOS, FLAG_DA_BIBLIOTECA]) if (!(await flags.isEnabled(f, c))) return false;
  return true;
}

/** A foto de Fotos a que um post corresponde, com o que a tela usa para escrever o nome dela (`nomeDaFoto`). */
export type FotoIgual = { id: string; product: string | null; description: string };

/** O post com o que a situação precisa, quantos itens ele tem (depois de lido) e as fotos que a situação cita. */
export type EstadoDoPost = PostParaTrazer & { media_id: string; itens: number | null; fotos: Map<string, FotoIgual> };

type LinhaDoEstado = {
  media_id: string;
  kind: string;
  has_file: boolean;
  pedido_status: string | null;
  pedido_reason: string | null;
  itens: number | null;
  em_fotos: number | string;
  ja_esta: string | null;
  ja_esta_product: string | null;
  ja_esta_description: string | null;
  do_liame: string | null;
  do_liame_product: string | null;
  do_liame_description: string | null;
};

/** A foto está em Fotos (pronta e não apagada), pelo apelido da tabela. */
const viva = (f: 'f' | 'g') => sql.raw(`${f}.status = 'pronta' and ${f}.removed_at is null`);

/**
 * O estado de cada post da conta para trazer (na transação de quem chama), numa leitura só: o pedido de trazer dele, os
 * itens que entraram e seguem em Fotos, a foto que já estava (o mesmo arquivo) e a foto com que o próprio Liame publicou o
 * post (o canal do Instagram publicado com o id dele): é a mesma foto, que já está em Fotos. `posts`: os ids da conta.
 */
export async function estadosParaTrazer(tx: Tx, brandId: string, contaId: string, posts: readonly string[]): Promise<Map<string, EstadoDoPost>> {
  const estados = new Map<string, EstadoDoPost>();
  if (!posts.length) return estados;
  const linhas = (
    await tx.execute<LinhaDoEstado>(sql`
      select m.media_id, m.kind, m.has_file, i.status as pedido_status, i.reason as pedido_reason, i.items as itens,
             coalesce(x.em_fotos, 0) as em_fotos,
             x.ja_esta, je.product as ja_esta_product, je.description as ja_esta_description,
             l.foto as do_liame, dl.product as do_liame_product, dl.description as do_liame_description
        from liame.instagram_media m
        left join liame.brand_photo_import i on i.brand_id = ${brandId} and i.media_id = m.media_id
        left join lateral (
          select count(*) filter (where it.status = 'entrou' and f.id is not null) as em_fotos,
                 (array_agg(it.photo_id order by it.position) filter (where it.status = 'ja_esta' and f.id is not null))[1] as ja_esta
            from liame.brand_photo_import_item it
            left join liame.brand_photo f on f.id = it.photo_id and ${viva('f')}
           where it.import_id = i.id
        ) x on true
        left join liame.brand_photo je on je.id = x.ja_esta
        left join lateral (
          select g.id as foto
            from liame.social_post_channel c
            join liame.social_post p on p.id = c.post_id and p.brand_id = ${brandId}
            cross join lateral (select p.photo_id as photo_id, 0 as pos
                                union all select si.photo_id, si.position from liame.social_post_item si where si.post_id = p.id) ph
            join liame.brand_photo g on g.id = ph.photo_id and g.brand_id = ${brandId} and ${viva('g')}
           where c.channel = 'instagram' and c.status = 'publicado' and c.external_id = m.media_id
           order by ph.pos, p.publish_at desc, g.id
           limit 1
        ) l on true
        left join liame.brand_photo dl on dl.id = l.foto
       where m.connected_account_id = ${contaId} and m.media_id in ${posts}`)
  ).rows;
  for (const l of linhas) {
    const fotos = new Map<string, FotoIgual>();
    if (l.ja_esta) fotos.set(l.ja_esta, { id: l.ja_esta, product: l.ja_esta_product, description: l.ja_esta_description ?? '' });
    if (l.do_liame) fotos.set(l.do_liame, { id: l.do_liame, product: l.do_liame_product, description: l.do_liame_description ?? '' });
    estados.set(l.media_id, {
      media_id: l.media_id,
      kind: l.kind,
      has_file: l.has_file,
      pedido: l.pedido_status ? { status: l.pedido_status, reason: l.pedido_reason } : null,
      em_fotos: Number(l.em_fotos),
      ja_esta: l.ja_esta,
      do_liame: l.do_liame,
      itens: l.itens === null ? null : Number(l.itens),
      fotos,
    });
  }
  return estados;
}
