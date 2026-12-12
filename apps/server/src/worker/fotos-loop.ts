import { type Database, withSystem } from '@liame/database';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { DATABASE } from '../database/database.module.js';
import { chaveDaMiniatura, chaveDoSimbolo } from '../fotos/conferencia.js';
import { chaveDaVersaoDoInstagram } from '../fotos/versao-do-instagram.js';
import { ARMAZEM_DE_IMAGENS, type ArmazemDeImagens, chavesDasMiniaturasDosTrechos } from '../imagens/armazem.js';
import { type JobScope, tenantFilter } from './outbox-publisher.js';

/** O envio que não terminou em 15 minutos é limpo: a linha `enviando` que ficou para trás (a rota caiu no meio). */
export const ENVIO_ABANDONADO_MIN = 15;
/**
 * A prévia da foto editada (F4): a pessoa compara antes de guardar, com mais tempo que um envio. Vale também para a
 * imagem criada pela IA (A7, W15d), guardada `enviando` até o Compliance da mídia criada conferir; o vídeo criado tem o
 * tempo do vídeo (os quadros esperam a vez no `liame-render`).
 */
export const PREVIA_DA_EDICAO_ABANDONADA_MIN = 60;
/**
 * O envio do vídeo (A6 · Z10) tem 2 horas: o arquivo de até 300 MB vai do navegador ao armazenamento, e numa conexão
 * lenta demora; o endereço de envio vale 10 minutos para começar, e o envio que começou termina depois disso.
 */
export const ENVIO_DO_VIDEO_ABANDONADO_MIN = 120;

function mensagem(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * A limpeza das fotos (A6, Z4; ADR-021, item 6): a foto apagada e o envio que não terminou. O arquivo (a foto e a
 * miniatura) sai do armazenamento primeiro e a linha depois; se o armazenamento falhar, a linha volta para o fim da
 * fila (pela data da última mudança, V106) e é tentada de novo na volta seguinte, sem segurar as outras.
 */
@Injectable()
export class FotosLoop {
  private readonly logger = new Logger('fotos');

  constructor(
    @Inject(DATABASE) private readonly database: Database | null,
    @Inject(ARMAZEM_DE_IMAGENS) private readonly armazem: ArmazemDeImagens,
  ) {}

  /** Um lote; devolve os ids das fotos que saíram de vez. */
  async executarLote(limite = 20, scope: JobScope = {}, agora: Date = new Date()): Promise<string[]> {
    if (!this.database || !this.armazem.disponivel) return [];
    const db = this.database.db;
    const abandonado = new Date(agora.getTime() - ENVIO_ABANDONADO_MIN * 60_000).toISOString();
    const videoAbandonado = new Date(agora.getTime() - ENVIO_DO_VIDEO_ABANDONADO_MIN * 60_000).toISOString();
    const previaAbandonada = new Date(agora.getTime() - PREVIA_DA_EDICAO_ABANDONADA_MIN * 60_000).toISOString();
    const devidas = await withSystem(db, (tx) =>
      tx.execute<{ id: string; object_key: string; kind: string }>(sql`
        select id, object_key, kind from liame.brand_photo
         where (removed_at is not null
                or (status = 'enviando' and created_at < case when kind = 'video' then ${videoAbandonado}::timestamptz when edited_at is not null or ai_created_at is not null then ${previaAbandonada}::timestamptz else ${abandonado}::timestamptz end))
           ${tenantFilter(scope, sql`tenant_id`)}
         order by updated_at, id
         limit ${limite}`),
    );
    const saiu: string[] = [];
    for (const f of devidas.rows) {
      try {
        // O vídeo leva junto a cópia para o Instagram (A6, Z10, parte 3b) e a miniatura de cada trecho (PC3, parte 4): todas
        // as chaves possíveis (a que não existe não é erro), também a que uma leitura interrompida deixou.
        // A mídia criada do zero leva junto a cópia com o símbolo de IA (A7, W15g).
        const chaves = [f.object_key, chaveDaMiniatura(f.object_key), chaveDoSimbolo(f.object_key)];
        if (f.kind === 'video') chaves.push(chaveDaVersaoDoInstagram(f.object_key), ...chavesDasMiniaturasDosTrechos(f.object_key));
        await this.armazem.apagar(chaves);
      } catch (err) {
        this.logger.warn(`foto ${f.id}: o armazenamento não apagou o arquivo; fica para a volta seguinte (${mensagem(err)})`);
        await withSystem(db, (tx) => tx.execute(sql`update liame.brand_photo set updated_at = ${agora.toISOString()} where id = ${f.id}`));
        continue;
      }
      // A condição de novo: o envio que terminou no meio do caminho não perde a linha.
      await withSystem(db, (tx) => tx.execute(sql`delete from liame.brand_photo where id = ${f.id} and (removed_at is not null or status = 'enviando')`));
      saiu.push(f.id);
    }
    return saiu;
  }
}
