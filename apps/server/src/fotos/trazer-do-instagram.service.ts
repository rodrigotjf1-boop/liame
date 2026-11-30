import { INSTAGRAM_MEDIA_LIMIT, type InstagramMediaResponse } from '@liame/contracts';
import { uuidv7 } from '@liame/database';
import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { contaConectada } from '../connections/conectada.js';
import { PROVEDOR_INSTAGRAM } from '../connectors/meta/publicacao.js';
import { type AuthContext, auditDetail, currentTx } from '../context/request-context.js';
import { AppProblem } from '../errors/problems.js';
import { FlagService } from '../flags/flag.service.js';
import { DoSeuInstagramService } from './do-seu-instagram.service.js';
import { marcaDaEmpresa, quemPede } from './fotos.service.js';
import { estadosParaTrazer, trazerLigado } from './para-trazer.js';
import { daParaTrazer, situacaoParaTrazer, VEZ_DE_TODOS, VEZ_DE_UM } from './trazer-do-instagram.js';

// Trazer do Instagram para Fotos, do lado da rota (plano de conteúdo, PC3, parte 3; D-PC-38; P48, estado
// `fotos-instagram`). Na transação da requisição: confere as funções, a conta e a situação de cada post e grava o pedido
// na fila do worker (a própria linha de `brand_photo_import`). "Trazer todos os que dá" é UM pedido e UMA gravação em
// conjunto; baixar e guardar é do worker (`worker/trazer-do-instagram.service.ts`), um post de cada vez. Nenhuma chamada à
// Meta acontece aqui.

type LinhaDoPost = { media_id: string; kind: string; permalink: string | null; published_at: Date | string };

const iso = (v: Date | string): string => (v instanceof Date ? v : new Date(v)).toISOString();

function desligada(): AppProblem {
  return new AppProblem(409, 'funcao-desligada', 'Função desligada', 'Trazer do Instagram para Fotos não está ligado para esta empresa.');
}

/** A recusa de "Trazer para Fotos" pela situação do post (a tela escreve o motivo pela situação que a lista traz). */
function recusa(situacao: string, motivo: string | null): AppProblem {
  if (situacao === 'em_fotos' || situacao === 'ja_esta') {
    return new AppProblem(409, 'ja-em-fotos', 'Já está em Fotos', 'Este post já está em Fotos e não entra de novo.');
  }
  const porque =
    motivo === 'musica'
      ? 'A Meta não entrega o arquivo do Reels com música do Instagram.'
      : motivo === 'video'
        ? 'Por enquanto, só as fotos vêm do Instagram para Fotos. Envie o vídeo original em "Enviados por vocês".'
        : 'Nenhum item deste post dá para trazer.';
  return new AppProblem(409, 'nao-da-para-trazer', 'Não dá para trazer', porque);
}

@Injectable()
export class TrazerDoInstagramService {
  constructor(
    private readonly flags: FlagService,
    private readonly doSeuInstagram: DoSeuInstagramService,
  ) {}

  /** A conta do Instagram da marca, conectada e uma só (como a leitura e o post: com duas contas, a tela pede uma só). */
  private async contaDaMarca(brandId: string): Promise<string> {
    const contas = (
      await currentTx().execute<{ id: string }>(sql`
        select a.id from liame.connected_account a
         where a.brand_id = ${brandId} and a.provider = ${PROVEDOR_INSTAGRAM} and ${contaConectada('a')}
         order by a.connected_at, a.id
         limit 2`)
    ).rows;
    if (contas.length === 0) throw new AppProblem(409, 'sem-instagram', 'Nenhum Instagram ligado', 'Ligue o Instagram da marca em Contas conectadas.');
    if (contas.length > 1) throw new AppProblem(409, 'duas-contas', 'Duas contas do Instagram', 'Deixe uma só conta do Instagram ligada a esta marca em Contas conectadas.');
    return contas[0]!.id;
  }

  /** A marca, as funções e a conta: o começo dos dois pedidos. */
  private async preparar(auth: AuthContext, brandId: string): Promise<{ tenantId: string; userId: string; contaId: string }> {
    const quem = quemPede(auth);
    await marcaDaEmpresa(brandId);
    if (!(await trazerLigado(this.flags, { tenantId: quem.tenantId, userId: quem.userId, brandId }))) throw desligada();
    return { ...quem, contaId: await this.contaDaMarca(brandId) };
  }

  /**
   * Põe os posts na fila do worker, numa gravação só: o post novo ganha o pedido; o que não veio (`falhou`) e o trazido
   * cujas fotos foram apagadas de Fotos voltam para a fila; o que já está na fila fica como está. Devolve quantos entraram.
   */
  private async porNaFila(quem: { tenantId: string; userId: string; contaId: string }, brandId: string, posts: readonly LinhaDoPost[], vez: number, agora: Date): Promise<number> {
    if (!posts.length) return 0;
    const ref = agora.toISOString();
    const linhas = posts.map((p) => ({ id: uuidv7(), media_id: p.media_id, kind: p.kind, permalink: p.permalink, published_at: iso(p.published_at) }));
    const r = await currentTx().execute<{ id: string }>(sql`
      insert into liame.brand_photo_import (id, tenant_id, brand_id, connected_account_id, media_id, kind, permalink, published_at, status, priority,
                                            next_at, attempts, requested_by, created_at, updated_at)
      select x.id, ${quem.tenantId}, ${brandId}, ${quem.contaId}, x.media_id, x.kind, x.permalink, x.published_at, 'na_fila', ${vez},
             ${ref}::timestamptz, 0, ${quem.userId}, ${ref}::timestamptz, ${ref}::timestamptz
        from jsonb_to_recordset(${JSON.stringify(linhas)}::jsonb) as x (id uuid, media_id text, kind text, permalink text, published_at timestamptz)
      on conflict (brand_id, media_id) do update set
        connected_account_id = excluded.connected_account_id, kind = excluded.kind, permalink = excluded.permalink,
        published_at = excluded.published_at, status = 'na_fila', reason = null, priority = excluded.priority, next_at = excluded.next_at,
        attempts = 0, requested_by = excluded.requested_by, updated_at = excluded.updated_at
        where liame.brand_photo_import.status <> 'na_fila'
      returning id`);
    return r.rows.length;
  }

  /** "Trazer para Fotos" de um post (na transação da rota). Devolve a aba como a tela lê. */
  async trazer(auth: AuthContext, brandId: string, mediaId: string, agora: Date = new Date()): Promise<InstagramMediaResponse> {
    const quem = await this.preparar(auth, brandId);
    const tx = currentTx();
    const post = (
      await tx.execute<LinhaDoPost>(sql`
        select media_id, kind, permalink, published_at from liame.instagram_media where connected_account_id = ${quem.contaId} and media_id = ${mediaId}`)
    ).rows[0];
    if (!post) throw new AppProblem(404, 'publicacao-nao-encontrada', 'Não encontramos', 'Este post não está mais na leitura do Instagram da marca.');
    const estado = (await estadosParaTrazer(tx, brandId, quem.contaId, [mediaId])).get(mediaId);
    const { situacao, motivo } = estado ? situacaoParaTrazer(estado) : { situacao: 'pode' as const, motivo: null };
    if (situacao !== 'na_fila' && !daParaTrazer(situacao)) throw recusa(situacao, motivo);
    const entrou = situacao === 'na_fila' ? 0 : await this.porNaFila(quem, brandId, [post], VEZ_DE_UM, agora);
    auditDetail({ after: { brand_id: brandId, media_id: mediaId, na_fila: entrou, ja_estava_na_fila: situacao === 'na_fila' } });
    return this.doSeuInstagram.ler(auth, brandId);
  }

  /**
   * "Trazer todos os que dá" (na transação da rota): os posts que a aba mostra (os 50 mais novos), pela mesma régua da
   * tela (`situacaoParaTrazer`), numa leitura e numa gravação. Devolve a aba como a tela lê.
   */
  async trazerTodos(auth: AuthContext, brandId: string, agora: Date = new Date()): Promise<InstagramMediaResponse> {
    const quem = await this.preparar(auth, brandId);
    const tx = currentTx();
    const posts = (
      await tx.execute<LinhaDoPost>(sql`
        select media_id, kind, permalink, published_at from liame.instagram_media
         where connected_account_id = ${quem.contaId}
         order by published_at desc, media_id
         limit ${INSTAGRAM_MEDIA_LIMIT}`)
    ).rows;
    const estados = await estadosParaTrazer(
      tx,
      brandId,
      quem.contaId,
      posts.map((p) => p.media_id),
    );
    const queDao = posts.filter((p) => {
      const e = estados.get(p.media_id);
      return e ? daParaTrazer(situacaoParaTrazer(e).situacao) : false;
    });
    const entraram = await this.porNaFila(quem, brandId, queDao, VEZ_DE_TODOS, agora);
    auditDetail({ after: { brand_id: brandId, posts: entraram } });
    return this.doSeuInstagram.ler(auth, brandId);
  }
}
