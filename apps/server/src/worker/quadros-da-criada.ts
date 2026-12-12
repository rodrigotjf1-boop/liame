import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Database, withSystem } from '@liame/database';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { MIDIA_MAX_BYTES } from '../ai/midia-criada/provedores.js';
import { QUADROS_DA_CRIADA } from '../ai/revisor/criada.js';
import { DATABASE } from '../database/database.module.js';
import { chaveDoSimbolo } from '../fotos/conferencia.js';
import { ARMAZEM_DE_IMAGENS, type ArmazemDeImagens, chaveDoQuadroDaCriada } from '../imagens/armazem.js';
import { type JobScope, tenantFilter } from './outbox-publisher.js';
import { MONTADOR, type Montador } from '../video/montador.js';
import { TIRAR_QUADROS, type TirarQuadros } from './quadros-dos-cortes.js';

// Os quadros do vídeo criado pela IA (A7, W15d), no serviço `liame-render` (o único com o ffmpeg), entre o gerador e o
// Compliance da mídia criada: o item do plano em `quadros` é a fila. Um por vez, o mais antigo primeiro: pega (`for update
// skip locked`, `tirando`, a vez em `ai_create_next_at` e a tentativa contada; o pego há mais de 10 minutos sem terminar volta
// a ser pego, até a 3ª tentativa), baixa o vídeo guardado (ainda `enviando`, fora de Fotos), tira 6 quadros espalhados do
// começo ao fim, grava cada JPEG no armazenamento e devolve o item ao worker (`conferir`, com `ai_create_frames`), que manda
// os quadros ao Compliance e os apaga. Sem quadro nenhum, ou parado na 3ª tentativa: `falhou`, e o vídeo sai. Nada vai para
// fora por aqui.

/** O item que ficou na vez sem terminar por este tempo foi abandonado (o serviço caiu no meio). */
export const QUADROS_DA_CRIADA_PARADOS_MIN = 10;
/** Quantas vezes o serviço tenta tirar os quadros de um vídeo criado antes de desistir. */
export const TENTATIVAS_DOS_QUADROS_DA_CRIADA = 3;

type Pedido = {
  id: string;
  tenant_id: string;
  brand_id: string;
  media_id: string;
  object_key: string;
  duration_ms: number;
  width: number | null;
  height: number | null;
  has_audio: boolean | null;
  attempts: number;
  /** A marca desta vez (o texto exato de `ai_create_next_at`): só ela termina o item. */
  vez: string;
};

export type VezDosQuadrosDaCriada = { id: string; situacao: 'conferir' | 'falhou' | 'de_novo' | 'devolvido'; quadros: number };

function mensagem(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** As chaves de todos os quadros que um item pode ter (para apagar o que uma vez interrompida deixou para trás). */
export function chavesDosQuadrosDaCriada(p: Pick<Pedido, 'id' | 'tenant_id' | 'brand_id'>): string[] {
  return Array.from({ length: QUADROS_DA_CRIADA }, (_, n) => chaveDoQuadroDaCriada(p.tenant_id, p.brand_id, p.id, n));
}

@Injectable()
export class QuadrosDaCriada {
  private readonly logger = new Logger('quadros-da-criada');
  /** O item na vez agora (para devolver à fila se o serviço parar). */
  private atual: { id: string; vez: string } | null = null;

  constructor(
    @Inject(DATABASE) private readonly database: Database | null,
    @Inject(ARMAZEM_DE_IMAGENS) private readonly armazem: ArmazemDeImagens,
    @Inject(TIRAR_QUADROS) private readonly tirar: TirarQuadros,
    @Optional() @Inject(MONTADOR) private readonly montador?: Montador,
  ) {}

  private db() {
    if (!this.database) throw new Error('sem banco: o serviço de montagem precisa do DATABASE_URL');
    return this.database.db;
  }

  private async apagar(id: string, chaves: string[]): Promise<void> {
    if (!chaves.length) return;
    await this.armazem.apagar(chaves).catch((err: unknown) => this.logger.warn(`item ${id}: os quadros do vídeo criado não saíram do armazenamento (${mensagem(err)})`));
  }

  /** O item desta vez falhou com o código (só se ainda for desta vez); o vídeo criado sai junto. */
  private async falhou(p: Pick<Pedido, 'id' | 'media_id'>, codigo: string, vez: string | null): Promise<boolean> {
    const r = await withSystem(this.db(), async (tx) => {
      const l = await tx.execute<{ id: string }>(sql`
        update liame.content_plan_item
           set ai_create_status = 'falhou', ai_create_reason = ${codigo}, ai_create_next_at = null, ai_create_frames = 0, updated_at = now()
         where id = ${p.id} and ai_create_status = 'tirando' ${vez === null ? sql`` : sql`and ai_create_next_at = ${vez}::timestamptz`}
        returning id`);
      if (l.rows.length) {
        await tx.execute(sql`
          update liame.brand_photo set removed_at = now(), updated_at = now()
           where id = ${p.media_id} and status = 'enviando' and ai_created_at is not null and removed_at is null`);
      }
      return l;
    });
    return Boolean(r.rows[0]);
  }

  /**
   * Os itens parados na 3ª tentativa (sem terminar por 10 minutos): falhou, com `quadros_parados`, e os quadros que ficaram
   * saem. O item que espera os quadros de um vídeo que saiu (a rotina `fotos` tirou o envio abandonado): falhou, com
   * `midia_saiu`.
   */
  async soltarParados(scope: JobScope = {}, agora: Date = new Date()): Promise<string[]> {
    const semVideo = await withSystem(this.db(), (tx) =>
      tx.execute<{ id: string }>(sql`
        update liame.content_plan_item i
           set ai_create_status = 'falhou', ai_create_reason = 'midia_saiu', ai_create_next_at = null, ai_create_frames = 0, updated_at = now()
         where i.ai_create_status in ('quadros', 'tirando')
           and not exists (select 1 from liame.brand_photo f where f.id = i.ai_create_media_id and f.tenant_id = i.tenant_id and f.removed_at is null)
               ${tenantFilter(scope, sql`i.tenant_id`)}
        returning i.id`),
    );
    for (const l of semVideo.rows) this.logger.warn(`item ${l.id}: o vídeo criado saiu antes dos quadros; falhou`);
    const r = await withSystem(this.db(), (tx) =>
      tx.execute<{ id: string; tenant_id: string; brand_id: string; media_id: string }>(sql`
        select i.id, i.tenant_id, p.brand_id, i.ai_create_media_id as media_id from liame.content_plan_item i
          join liame.content_plan p on p.id = i.plan_id and p.tenant_id = i.tenant_id
         where i.ai_create_status = 'tirando' and i.ai_create_attempts >= ${TENTATIVAS_DOS_QUADROS_DA_CRIADA} and i.ai_create_next_at < ${agora.toISOString()}::timestamptz
               ${tenantFilter(scope, sql`i.tenant_id`)}
         limit 50`),
    );
    const soltos: string[] = [];
    for (const l of r.rows) {
      if (!(await this.falhou({ id: l.id, media_id: l.media_id }, 'quadros_parados', null))) continue;
      this.logger.warn(`item ${l.id}: os quadros do vídeo criado pararam na ${TENTATIVAS_DOS_QUADROS_DA_CRIADA}ª tentativa; falhou`);
      await this.apagar(l.id, chavesDosQuadrosDaCriada(l));
      soltos.push(l.id);
    }
    return [...semVideo.rows.map((l) => l.id), ...soltos];
  }

  /** Pega o mais antigo da fila (ou o abandonado há 10 minutos), de todas as marcas, conta a tentativa e marca a vez. */
  private async pegar(scope: JobScope, agora: Date): Promise<Pedido | null> {
    const quando = agora.toISOString();
    const r = await withSystem(this.db(), (tx) =>
      tx.execute<Pedido>(sql`
        with proximo as (
          select i.id from liame.content_plan_item i
           where (i.ai_create_status = 'quadros' or (i.ai_create_status = 'tirando' and i.ai_create_next_at < ${quando}::timestamptz))
             and i.ai_create_next_at is not null and i.ai_create_attempts < ${TENTATIVAS_DOS_QUADROS_DA_CRIADA}
             -- O vídeo que saiu não entra na vez (senão o primeiro da fila segurava os outros); o soltarParados fecha o item.
             and exists (select 1 from liame.brand_photo f where f.id = i.ai_create_media_id and f.tenant_id = i.tenant_id and f.removed_at is null)
                 ${tenantFilter(scope, sql`i.tenant_id`)}
           order by i.ai_create_next_at, i.id
           limit 1
           for update of i skip locked)
        update liame.content_plan_item c
           set ai_create_status = 'tirando', ai_create_attempts = c.ai_create_attempts + 1,
               ai_create_next_at = clock_timestamp() + ${`${QUADROS_DA_CRIADA_PARADOS_MIN} minutes`}::interval, updated_at = now()
          from proximo, liame.content_plan p, liame.brand_photo f
         where c.id = proximo.id and p.id = c.plan_id and p.tenant_id = c.tenant_id and f.id = c.ai_create_media_id and f.tenant_id = c.tenant_id
        returning c.id, c.tenant_id, p.brand_id, f.id as media_id, f.object_key, coalesce(f.duration_ms, 0) as duration_ms, f.width, f.height, f.has_audio, c.ai_create_attempts as attempts,
                  c.ai_create_next_at::text as vez`),
    );
    return r.rows[0] ?? null;
  }

  /** A vez desta tentativa não terminou: o item volta à fila agora (ou falha, na última tentativa). */
  private async deNovo(p: Pedido): Promise<VezDosQuadrosDaCriada['situacao']> {
    if (p.attempts >= TENTATIVAS_DOS_QUADROS_DA_CRIADA) return (await this.falhou(p, 'quadros_parados', p.vez)) ? 'falhou' : 'devolvido';
    const r = await withSystem(this.db(), (tx) =>
      tx.execute<{ id: string }>(sql`
        update liame.content_plan_item set ai_create_status = 'quadros', ai_create_next_at = now(), updated_at = now()
         where id = ${p.id} and ai_create_status = 'tirando' and ai_create_next_at = ${p.vez}::timestamptz
        returning id`),
    );
    return r.rows[0] ? 'de_novo' : 'devolvido';
  }

  /**
   * Uma vez: pega o item mais antigo da fila e tira os quadros do vídeo criado. Devolve como terminou, ou `null` com a fila
   * vazia. Se o item foi devolvido à fila ou dado como parado no meio, os quadros desta vez saem do armazenamento.
   */
  async vez(scope: JobScope = {}, agora: Date = new Date()): Promise<VezDosQuadrosDaCriada | null> {
    if (!this.armazem.disponivel) return null;
    const p = await this.pegar(scope, agora);
    if (!p) return null;
    this.atual = { id: p.id, vez: p.vez };
    const gravadas: string[] = [];
    let pasta: string | null = null;
    try {
      if (p.attempts > 1) await this.apagar(p.id, chavesDosQuadrosDaCriada(p));
      if (!(p.duration_ms > 0)) {
        return { id: p.id, situacao: (await this.falhou(p, 'sem_quadros', p.vez)) ? 'falhou' : 'devolvido', quadros: 0 };
      }
      pasta = await mkdtemp(join(tmpdir(), 'liame-criada-'));
      const arquivo = join(pasta, 'video.mp4');
      await this.armazem.baixarParaArquivo(p.object_key, arquivo, MIDIA_MAX_BYTES.video);
      const quadros = (await this.tirar(arquivo, { quantos: QUADROS_DA_CRIADA, duracaoMs: p.duration_ms })).slice(0, QUADROS_DA_CRIADA);
      for (const [n, q] of quadros.entries()) {
        const chave = chaveDoQuadroDaCriada(p.tenant_id, p.brand_id, p.id, n);
        await this.armazem.gravar(chave, Buffer.from(q.jpeg), 'image/jpeg');
        gravadas.push(chave);
      }
      if (!gravadas.length) {
        this.logger.warn(`item ${p.id}: nenhum quadro saiu do vídeo criado`);
        return { id: p.id, situacao: (await this.falhou(p, 'sem_quadros', p.vez)) ? 'falhou' : 'devolvido', quadros: 0 };
      }
      // A cópia com o símbolo de IA (A7, W15g; D-A7-137), ao lado do original. A que não sai não derruba a mídia: ela fica
      // sem o símbolo (o worker deixa `ai_mark` falso sem a cópia), e o motivo fica no log.
      await this.porOSimbolo(p, pasta);
      // Só esta vez termina; a tentativa zera para o worker contar as dele.
      const r = await withSystem(this.db(), (tx) =>
        tx.execute<{ id: string }>(sql`
          update liame.content_plan_item
             set ai_create_status = 'conferir', ai_create_frames = ${gravadas.length}, ai_create_attempts = 0, ai_create_next_at = now(), updated_at = now()
           where id = ${p.id} and ai_create_status = 'tirando' and ai_create_next_at = ${p.vez}::timestamptz
          returning id`),
      );
      if (!r.rows[0]) {
        await this.apagar(p.id, gravadas);
        return { id: p.id, situacao: 'devolvido', quadros: 0 };
      }
      return { id: p.id, situacao: 'conferir', quadros: gravadas.length };
    } catch (err) {
      this.logger.error(`item ${p.id}: os quadros do vídeo criado falharam (${mensagem(err)})`);
      await this.apagar(p.id, gravadas);
      const situacao = await this.deNovo(p).catch((e: unknown) => {
        this.logger.error(`item ${p.id}: não deu para devolver à fila (${mensagem(e)})`);
        return 'devolvido' as const;
      });
      return { id: p.id, situacao, quadros: 0 };
    } finally {
      this.atual = null;
      if (pasta) await rm(pasta, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  /**
   * Monta a cópia do vídeo com o símbolo (a composição `simbolo` do `liame-render`), grava ao lado do original e anota a
   * chave e o tamanho na mídia. Sem o montador (ou sem as medidas), não monta; a falha fica no log.
   */
  private async porOSimbolo(p: Pedido, pasta: string): Promise<boolean> {
    if (!this.montador?.porOSimbolo || !p.width || !p.height || !(p.duration_ms > 0)) return false;
    try {
      const url = await this.armazem.enderecoDeLeitura(p.object_key, 15 * 60);
      const arquivo = await this.montador.porOSimbolo({ videoUrl: url, largura: p.width, altura: p.height, duracaoMs: p.duration_ms, comAudio: p.has_audio === true }, pasta);
      const tamanho = (await stat(arquivo)).size;
      if (tamanho <= 0 || tamanho > MIDIA_MAX_BYTES.video) throw new Error(`a cópia com o símbolo saiu com ${tamanho} bytes`);
      const chave = chaveDoSimbolo(p.object_key);
      await this.armazem.gravar(chave, await readFile(arquivo), 'video/mp4');
      await withSystem(this.db(), (tx) =>
        tx.execute(sql`
          update liame.brand_photo set ai_mark_key = ${chave}, ai_mark_bytes = ${tamanho}, updated_at = now()
           where id = ${p.media_id} and status = 'enviando' and ai_created_at is not null and removed_at is null`),
      );
      return true;
    } catch (err) {
      this.logger.warn(`item ${p.id}: a cópia com o símbolo de IA não saiu; a mídia segue sem ele (${mensagem(err)})`);
      return false;
    }
  }

  /** O serviço vai parar: o item na vez volta à fila agora (o próximo serviço tira os quadros do começo). */
  async devolverAtual(): Promise<string | null> {
    const atual = this.atual;
    if (!atual || !this.database) return null;
    await withSystem(this.database.db, (tx) =>
      tx.execute(sql`
        update liame.content_plan_item set ai_create_status = 'quadros', ai_create_next_at = now(), updated_at = now()
         where id = ${atual.id} and ai_create_status = 'tirando' and ai_create_next_at = ${atual.vez}::timestamptz`),
    );
    this.logger.log(`item ${atual.id}: devolvido à fila (o serviço vai parar)`);
    return atual.id;
  }
}
