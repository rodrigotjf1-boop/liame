import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BRAND_VIDEO_LIMITS } from '@liame/contracts';
import { type Database, withSystem } from '@liame/database';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { DATABASE } from '../database/database.module.js';
import { FlagService } from '../flags/flag.service.js';
import { FLAG_DA_BIBLIOTECA } from '../fotos/qualidade.js';
import { chaveDaVersaoDoInstagram } from '../fotos/versao-do-instagram.js';
import {
  ARMAZEM_DE_IMAGENS,
  type ArmazemDeImagens,
  chaveDaMiniaturaDoTrecho,
  chavesDasMiniaturasDosTrechos,
  FalhaDoArmazem,
  TRECHOS_DO_VIDEO_MAXIMOS,
} from '../imagens/armazem.js';
import { VideoQueNaoReduz } from '../video/redutor.js';
import type { Trecho } from '../video/trechos.js';
import { type JobScope, tenantFilter } from './outbox-publisher.js';

// Os trechos de cada vídeo de Fotos (plano de conteúdo, PC3, parte 4; §6.1 e §12.7; migration 0184), no serviço
// `liame-render`, ao lado da cópia para o Instagram e dos quadros dos cortes (o mesmo ffmpeg do Remotion; a API e o
// worker nunca o carregam). A fila é a própria linha da análise da PC3 (`brand_photo_analysis.segments_status` em
// `na_fila`, com a vez em `segments_next_at`), uma só para todas as marcas (por isso aqui, no escopo do sistema; V53).
// Um vídeo por vez, a vez do envio primeiro (`priority`, a mesma da análise) e o mais atrasado antes: reserva (`for update
// skip locked`, a vez adiada pela reserva e a tentativa contada), confere a função `plano_conteudo` e o vídeo, baixa (a
// cópia do Instagram, quando pronta: menor e já no BT.709), lê os trechos (`video/trechos.ts`), grava a miniatura de cada
// um no armazenamento e, numa transação curta, os trechos e a situação `lidos`. A falha passageira espera e tenta de novo
// (10 minutos, 1 hora, 4 horas) e depois fica `falhou` com `nao_leu`; o arquivo que não abre fica `falhou` com `nao_abre`
// na hora; a falha fora do previsto (o serviço caiu no meio: a reserva venceu) também para de voltar, com `nao_deu`,
// depois de 7 tentativas. A função desligada adia 6 horas e devolve a tentativa. A hora da análise da qualidade
// (`updated_at`, que o "ainda conferindo" da PC3 lê) não muda por aqui. Nada vai para fora; sem IA.

/** A reserva: o vídeo volta à fila depois disto se o serviço cair no meio (a leitura de 15 minutos de vídeo leva bem menos). */
const RESERVA = '30 minutes';
/** A espera de cada nova tentativa depois de uma falha passageira (em minutos); depois da última, `falhou` com `nao_leu`. */
export const ESPERAS_DOS_TRECHOS_MIN = [10, 60, 240] as const;
/** Mais tentativas que isto só acontecem com a reserva vencida (o serviço caiu no meio, sem marcar): para de voltar. */
export const TENTATIVAS_ATE_DESISTIR_DOS_TRECHOS = ESPERAS_DOS_TRECHOS_MIN.length + 4;
/** A função desligada: o vídeo espera, sem ler. */
export const HORAS_DE_ESPERA_DESLIGADA_DOS_TRECHOS = 6;

/** Os motivos do `falhou` (a tela traduz): o arquivo que não abre, o que saiu, a falha que repetiu e a vez que não terminou. */
export const MOTIVO_DOS_TRECHOS = { naoAbre: 'nao_abre', semArquivo: 'sem_arquivo', naoLeu: 'nao_leu', naoDeu: 'nao_deu' } as const;

/** O que a leitura de um vídeo no disco devolve: os trechos, se ele tem som e a miniatura de cada trecho (ou nula). */
export type TrechosLidos = { trechos: Trecho[]; temAudio: boolean; miniaturas: Array<Uint8Array | null> };
/** Quem lê os trechos de um vídeo no disco (`lerTrechosDoVideo`, com o ffmpeg do Remotion; nos testes, um de mentira). */
export const LER_TRECHOS = Symbol('LER_TRECHOS');
export type LerTrechos = (arquivo: string) => Promise<TrechosLidos>;

export type VezDosTrechos = {
  foto: string;
  situacao: 'lidos' | 'esperando' | 'falhou' | 'desligado' | 'ocupada' | 'devolvido';
  motivo?: string;
  trechos?: number;
  ms?: number;
};

type Reservado = { id: string; tenant_id: string; brand_id: string; tentativas: number; vez: string };
type LinhaDoVideo = { segments_status: string | null; vez: string | null; kind: string; status: string; removed_at: Date | string | null; object_key: string; instagram_status: string | null };

function mensagem(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

@Injectable()
export class TrechosDoVideo {
  private readonly logger = new Logger('trechos-do-video');
  /** O vídeo na vez agora (para devolver à fila se o serviço parar). */
  private atual: { id: string; vez: string } | null = null;

  constructor(
    @Inject(DATABASE) private readonly database: Database | null,
    @Inject(ARMAZEM_DE_IMAGENS) private readonly armazem: ArmazemDeImagens,
    private readonly flags: FlagService,
    @Inject(LER_TRECHOS) private readonly ler: LerTrechos,
  ) {}

  private db() {
    if (!this.database) throw new Error('sem banco: o serviço de montagem precisa do DATABASE_URL');
    return this.database.db;
  }

  /** Reserva o vídeo devido (a vez do envio primeiro; na mesma vez, o mais atrasado), de todas as marcas, e conta a tentativa. */
  private async reservar(scope: JobScope, agora: Date): Promise<Reservado | null> {
    const ref = sql`${agora.toISOString()}::timestamptz`;
    const r = await withSystem(this.db(), (tx) =>
      tx.execute<Reservado>(sql`
        with devida as materialized (
          select a.photo_id from liame.brand_photo_analysis a
           where a.segments_status = 'na_fila' and a.segments_next_at <= ${ref} ${tenantFilter(scope, sql`a.tenant_id`)}
           order by a.priority, a.segments_next_at, a.photo_id
           limit 1
           for update of a skip locked)
        update liame.brand_photo_analysis a
           set segments_next_at = ${ref} + ${RESERVA}::interval, segments_attempts = least(a.segments_attempts + 1, 1000)
          from devida d
         where a.photo_id = d.photo_id
        returning a.photo_id as id, a.tenant_id, a.brand_id, a.segments_attempts as tentativas, a.segments_next_at::text as vez`),
    );
    return r.rows[0] ?? null;
  }

  /** A condição de "ainda é a vez desta reserva": só ela termina, espera ou falha o vídeo. */
  private daVez(p: Reservado) {
    return sql`photo_id = ${p.id} and segments_status = 'na_fila' and segments_next_at = ${p.vez}::timestamptz`;
  }

  private async falhar(p: Reservado, motivo: string, ms: number | null): Promise<boolean> {
    const r = await withSystem(this.db(), (tx) =>
      tx.execute<{ photo_id: string }>(sql`
        update liame.brand_photo_analysis
           set segments_status = 'falhou', segments_next_at = null, segments_reason = ${motivo}, segments_took_ms = ${ms}
         where ${this.daVez(p)}
        returning photo_id`),
    );
    return Boolean(r.rows[0]);
  }

  private async esperar(p: Reservado, ate: Date, motivo: string | null, devolverTentativa: boolean): Promise<boolean> {
    const r = await withSystem(this.db(), (tx) =>
      tx.execute<{ photo_id: string }>(sql`
        update liame.brand_photo_analysis
           set segments_next_at = ${ate.toISOString()}::timestamptz, segments_reason = ${motivo},
               segments_attempts = ${devolverTentativa ? sql`greatest(segments_attempts - 1, 0)` : sql`segments_attempts`}
         where ${this.daVez(p)}
        returning photo_id`),
    );
    return Boolean(r.rows[0]);
  }

  private async apagar(id: string, chaves: string[]): Promise<void> {
    if (!chaves.length) return;
    await this.armazem.apagar(chaves).catch((err: unknown) => this.logger.warn(`vídeo ${id}: as miniaturas dos trechos não saíram do armazenamento (${mensagem(err)})`));
  }

  /**
   * Uma vez: reserva o vídeo devido e lê os trechos. Devolve como terminou, ou `null` com a fila vazia (ou sem o
   * armazenamento: nada sai da fila).
   */
  async vez(scope: JobScope = {}, agora: Date = new Date()): Promise<VezDosTrechos | null> {
    if (!this.armazem.disponivel) return null;
    const p = await this.reservar(scope, agora);
    if (!p) return null;
    this.atual = { id: p.id, vez: p.vez };
    const gravadas: string[] = [];
    let pasta: string | null = null;
    const inicio = performance.now();
    try {
      // Só a falha fora do previsto (a reserva vencida, sem marcar) traz o vídeo até aqui: para de voltar.
      if (p.tentativas > TENTATIVAS_ATE_DESISTIR_DOS_TRECHOS) {
        await this.falhar(p, MOTIVO_DOS_TRECHOS.naoDeu, null);
        this.logger.warn(`vídeo ${p.id}: os trechos não terminaram em ${TENTATIVAS_ATE_DESISTIR_DOS_TRECHOS} tentativas; falhou`);
        return { foto: p.id, situacao: 'falhou', motivo: MOTIVO_DOS_TRECHOS.naoDeu };
      }
      const l = (
        await withSystem(this.db(), (tx) =>
          tx.execute<LinhaDoVideo>(sql`
            select a.segments_status, a.segments_next_at::text as vez, f.kind, f.status, f.removed_at, f.object_key, f.instagram_status
              from liame.brand_photo_analysis a join liame.brand_photo f on f.id = a.photo_id
             where a.photo_id = ${p.id}`),
        )
      ).rows[0];
      if (!l || l.segments_status !== 'na_fila' || l.vez !== p.vez) return { foto: p.id, situacao: 'ocupada' };
      if (!(await this.flags.isEnabled(FLAG_DA_BIBLIOTECA, this.flags.context({ tenantId: p.tenant_id, brandId: p.brand_id })))) {
        // A função desligada: o vídeo espera, sem ler (V106: a volta fica marcada). A espera não é falha: a tentativa que
        // a reserva contou volta, senão um dia desligado gastaria as tentativas da falha passageira.
        await this.esperar(p, new Date(agora.getTime() + HORAS_DE_ESPERA_DESLIGADA_DOS_TRECHOS * 3_600_000), null, true);
        return { foto: p.id, situacao: 'desligado' };
      }
      if (l.removed_at || l.status !== 'pronta' || l.kind !== 'video') {
        // O vídeo apagado (a rotina de Fotos tira a linha logo depois, e a análise vai junto).
        await this.falhar(p, MOTIVO_DOS_TRECHOS.semArquivo, null);
        return { foto: p.id, situacao: 'falhou', motivo: MOTIVO_DOS_TRECHOS.semArquivo };
      }

      // A cópia para o Instagram, quando pronta, é menor (até 1.920 px) e já vem no BT.709: baixa e lê mais rápido.
      const chave = l.instagram_status === 'pronta' ? chaveDaVersaoDoInstagram(l.object_key) : l.object_key;
      pasta = await mkdtemp(join(tmpdir(), 'liame-trechos-'));
      const arquivo = join(pasta, chave.endsWith('.mov') ? 'video.mov' : 'video.mp4');
      await this.armazem.baixarParaArquivo(chave, arquivo, BRAND_VIDEO_LIMITS.maxBytes);
      const lidos = await this.ler(arquivo);
      if (!lidos.trechos.length) throw new VideoQueNaoReduz('o vídeo não deu nenhum trecho');
      for (const t of lidos.trechos) {
        const jpeg = lidos.miniaturas[t.posicao - 1];
        if (!jpeg) continue;
        const k = chaveDaMiniaturaDoTrecho(l.object_key, t.posicao);
        await this.armazem.gravar(k, Buffer.from(jpeg), 'image/jpeg');
        gravadas.push(k);
      }
      const ms = Math.round(performance.now() - inicio);

      const gravou = await withSystem(this.db(), async (tx) => {
        // Só esta vez termina, e só com o vídeo ainda em Fotos.
        const vivo = await tx.execute<{ id: string }>(sql`select id from liame.brand_photo where id = ${p.id} and removed_at is null and status = 'pronta' for share`);
        if (!vivo.rows[0]) return 'sem_video' as const;
        const r = await tx.execute<{ photo_id: string }>(sql`
          update liame.brand_photo_analysis
             set segments_status = 'lidos', segments_next_at = null, segments_reason = null, segments_took_ms = ${ms},
                 segments_at = ${agora.toISOString()}::timestamptz, segments_audio = ${lidos.temAudio}
           where ${this.daVez(p)}
          returning photo_id`);
        if (!r.rows[0]) return 'outra_vez' as const;
        await tx.execute(sql`delete from liame.brand_photo_segment where photo_id = ${p.id}`);
        const comMiniatura = new Set(gravadas);
        const valores = sql.join(
          lidos.trechos.map(
            (t) =>
              sql`(${p.id}::uuid, ${t.posicao}, ${p.tenant_id}::uuid, ${p.brand_id}::uuid, ${t.inicioMs}, ${t.fimMs}, ${t.comeca}, ${t.nota}, ${t.som}, ${t.forcaDb},
                   ${t.movimento}, ${comMiniatura.has(chaveDaMiniaturaDoTrecho(l.object_key, t.posicao))}, ${agora.toISOString()}::timestamptz)`,
          ),
          sql`, `,
        );
        await tx.execute(sql`
          insert into liame.brand_photo_segment (photo_id, position, tenant_id, brand_id, start_ms, end_ms, starts_by, cut_score, sound, loudness_db,
                                                 motion, has_thumbnail, created_at)
          values ${valores}`);
        return 'gravou' as const;
      });
      if (gravou === 'sem_video') {
        await this.apagar(p.id, gravadas);
        return { foto: p.id, situacao: 'devolvido' };
      }
      if (gravou === 'outra_vez') return { foto: p.id, situacao: 'devolvido' };
      // A tentativa anterior que caiu no meio pode ter deixado miniaturas de trechos que já não existem.
      if (p.tentativas > 1 && lidos.trechos.length < TRECHOS_DO_VIDEO_MAXIMOS) await this.apagar(p.id, chavesDasMiniaturasDosTrechos(l.object_key, lidos.trechos.length + 1));
      this.logger.log(`vídeo ${p.id}: ${lidos.trechos.length} trechos em ${ms} ms`);
      return { foto: p.id, situacao: 'lidos', trechos: lidos.trechos.length, ms };
    } catch (err) {
      const ms = Math.round(performance.now() - inicio);
      await this.apagar(p.id, gravadas);
      // O arquivo que o ffmpeg não abre e o que saiu do armazenamento ficam de fora na hora; o resto espera e tenta de novo.
      const definitiva = err instanceof VideoQueNaoReduz || (err instanceof FalhaDoArmazem && err.semArquivo);
      const motivo = err instanceof VideoQueNaoReduz ? MOTIVO_DOS_TRECHOS.naoAbre : err instanceof FalhaDoArmazem && err.semArquivo ? MOTIVO_DOS_TRECHOS.semArquivo : MOTIVO_DOS_TRECHOS.naoLeu;
      const acabou = definitiva || p.tentativas > ESPERAS_DOS_TRECHOS_MIN.length;
      // A causa no log (V6); a tela mostra só o motivo.
      const texto = `vídeo ${p.id}: os trechos falharam na tentativa ${p.tentativas} (${mensagem(err)})`;
      if (definitiva) this.logger.warn(texto);
      else this.logger.error(texto);
      try {
        if (acabou) await this.falhar(p, motivo, ms);
        else {
          const minutos = ESPERAS_DOS_TRECHOS_MIN[Math.min(Math.max(p.tentativas, 1), ESPERAS_DOS_TRECHOS_MIN.length) - 1]!;
          await this.esperar(p, new Date(agora.getTime() + minutos * 60_000), motivo, false);
        }
      } catch (e) {
        // A reserva vence e o vídeo volta sozinho (contando a tentativa).
        this.logger.error(`vídeo ${p.id}: não deu para marcar a falha dos trechos (${mensagem(e)})`);
      }
      return { foto: p.id, situacao: acabou ? 'falhou' : 'esperando', motivo, ms };
    } finally {
      this.atual = null;
      if (pasta) await rm(pasta, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  /** O serviço vai parar: o vídeo na vez volta à fila agora, sem contar a tentativa (o próximo serviço lê do começo). */
  async devolverAtual(): Promise<string | null> {
    const atual = this.atual;
    if (!atual || !this.database) return null;
    await withSystem(this.database.db, (tx) =>
      tx.execute(sql`
        update liame.brand_photo_analysis
           set segments_next_at = now(), segments_attempts = greatest(segments_attempts - 1, 0)
         where photo_id = ${atual.id} and segments_status = 'na_fila' and segments_next_at = ${atual.vez}::timestamptz`),
    );
    this.logger.log(`vídeo ${atual.id}: os trechos voltaram à fila (o serviço vai parar)`);
    return atual.id;
  }
}
