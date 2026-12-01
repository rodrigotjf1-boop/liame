import { type Database, withSystem } from '@liame/database';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { naTransacaoDaEmpresa } from '../ai/na-empresa.js';
import { FalhaDaImagem } from '../conteudo/leitura-da-imagem.js';
import { currentTx } from '../context/request-context.js';
import { DATABASE } from '../database/database.module.js';
import { FlagService } from '../flags/flag.service.js';
import { analisarImagem, type FotoAnalisada } from '../fotos/analise-da-foto.js';
import { recalcularGrupos, VEZ_DA_BIBLIOTECA } from '../fotos/biblioteca.js';
import { chaveDaMiniatura } from '../fotos/conferencia.js';
import { carregarSharp } from '../fotos/processar.js';
import { FLAG_DA_BIBLIOTECA, listaDoPostgres, quaseIguais } from '../fotos/qualidade.js';
import { ARMAZEM_DE_IMAGENS, type ArmazemDeImagens, ArmazemIndisponivel, FalhaDoArmazem } from '../imagens/armazem.js';
import { naOrdemDaFila, vezNaFila } from './ordem-da-fila.js';
import { type JobScope, tenantFilter } from './outbox-publisher.js';

// A biblioteca de Fotos por código (plano de conteúdo, PC3, parte 1; §6.1 e §12.6; D-PC-37; migration 0181). Fica na
// pasta do worker porque reserva a fila em escopo de sistema (regra `liame-escopo-sistema`); as contas são puras
// (`fotos/qualidade.ts`), a análise de cada imagem está em `fotos/analise-da-foto.ts` e os grupos em `fotos/biblioteca.ts`.
// Duas partes:
//   - abrir a vez: cada foto e cada vídeo pronto de Fotos, nas marcas com a função `plano_conteudo` ligada, ganha a linha
//     da análise uma vez (as que já estavam na biblioteca, com a vez atrás das que acabam de entrar: o envio põe a dele na
//     frente); o vídeo que estava sem capa e já tem volta para a fila;
//   - a vez de cada mídia, em lotes curtos: lê a cópia guardada (a foto) ou a capa (o vídeo) do armazenamento, calcula e
//     descarta a imagem; guarda o resultado, procura as quase iguais da marca pelos pedaços do pHash (o índice do banco,
//     sem comparar todas com todas), grava os pares (sem mexer no "não é igual" da pessoa) e refaz os grupos da marca.
// Nada é publicado nem gasto; sem IA; nenhuma rede além do armazenamento do próprio Liame.

/** A mídia reservada volta para a fila depois disto se o worker cair no meio. */
const RESERVA = '15 minutes';
/** A função desligada: a mídia espera, sem ler. */
export const HORAS_DE_ESPERA_DESLIGADA = 6;
/** A espera de cada nova tentativa depois de uma falha passageira (em horas); na 5ª falha, a mídia sai com o motivo. */
export const ESPERAS_DA_FALHA_H = [1, 3, 6, 12] as const;
/** Quantas marcas a abertura da vez lê por página. */
const MARCAS_POR_PAGINA = 200;
/** Quantas candidatas a quase igual a conta confere (as que dividem um pedaço do pHash). */
const CANDIDATAS = 200;

export type VezDaAnalise = {
  foto: string;
  tenantId: string;
  situacao: 'lida' | 'falhou' | 'esperando' | 'desligado' | 'sem_capa' | 'ocupada' | 'erro';
  motivo?: string;
  quaseIguais?: number;
  ms?: number;
};

/** O que a rotina usa de fora (os testes trocam o sharp). */
export type DependenciasDaAnalise = { carregar: typeof carregarSharp };

type Preparada =
  | { situacao: 'ler'; chave: string; video: boolean; kind: string; brandId: string; tentativas: number }
  | { situacao: 'ocupada' | 'desligado' | 'falhou' | 'sem_capa'; motivo?: string };

@Injectable()
export class QualidadeDasFotosService {
  private readonly logger = new Logger('qualidade-das-fotos');
  dependencias: DependenciasDaAnalise = { carregar: carregarSharp };

  constructor(
    @Inject(DATABASE) private readonly database: Database | null,
    @Inject(ARMAZEM_DE_IMAGENS) private readonly armazem: ArmazemDeImagens,
    private readonly flags: FlagService,
  ) {}

  /**
   * Abre a vez das mídias de Fotos ainda sem a análise (e do vídeo sem capa que já tem; e a dos trechos do vídeo que ainda
   * não tem, PC3 parte 4), marca por marca, só nas marcas com a função `plano_conteudo` ligada. Em páginas, continuando de
   * onde a anterior parou.
   */
  async abrir(marcasPorPagina = MARCAS_POR_PAGINA, agora = new Date(), scope: JobScope = {}): Promise<number> {
    if (!this.database) return 0;
    const database = this.database;
    type Marca = { tenant_id: string; brand_id: string };
    let depoisDe: Marca | null = null;
    let abertas = 0;
    for (;;) {
      const cursor: Marca | null = depoisDe;
      const marcas: Marca[] = await withSystem(database.db, async (tx): Promise<Marca[]> =>
        (
          await tx.execute<Marca>(sql`
            select distinct f.tenant_id, f.brand_id
              from liame.brand_photo f
              left join liame.brand_photo_analysis a on a.photo_id = f.id
             where f.status = 'pronta' and f.removed_at is null
               and (a.photo_id is null or (a.status = 'sem_capa' and f.has_cover) or (f.kind = 'video' and a.segments_status is null))
               ${cursor ? sql`and (f.tenant_id, f.brand_id) > (${cursor.tenant_id}::uuid, ${cursor.brand_id}::uuid)` : sql``}
               ${tenantFilter(scope, sql`f.tenant_id`)}
             order by f.tenant_id, f.brand_id
             limit ${marcasPorPagina}`)
        ).rows,
      );
      for (const m of marcas) {
        try {
          if (!(await this.flags.isEnabled(FLAG_DA_BIBLIOTECA, this.flags.context({ tenantId: m.tenant_id, brandId: m.brand_id })))) continue;
          abertas += await naTransacaoDaEmpresa(database, { tenantId: m.tenant_id, userId: null }, () => this.abrirDaMarca(m.tenant_id, m.brand_id, agora));
        } catch (err) {
          // Uma marca que falha não segura as outras; a próxima volta tenta de novo.
          this.logger.error(`abrir a vez da análise das fotos da marca ${m.brand_id}: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
        }
      }
      if (marcas.length < marcasPorPagina) return abertas;
      depoisDe = marcas[marcas.length - 1]!;
    }
  }

  /** A vez das mídias da marca que já estavam na biblioteca: atrás das que acabam de entrar. */
  private async abrirDaMarca(tenantId: string, brandId: string, agora: Date): Promise<number> {
    const ref = sql`${agora.toISOString()}::timestamptz`;
    // O vídeo ganha também a vez dos trechos (PC3, parte 4), atrás dos que acabam de entrar.
    const novas = await currentTx().execute(sql`
      insert into liame.brand_photo_analysis (photo_id, tenant_id, brand_id, status, priority, next_at, segments_status, segments_next_at, created_at, updated_at)
      select f.id, f.tenant_id, f.brand_id, 'na_fila', ${VEZ_DA_BIBLIOTECA}, ${ref},
             case when f.kind = 'video' then 'na_fila' end, case when f.kind = 'video' then ${ref} end, ${ref}, ${ref}
        from liame.brand_photo f
       where f.tenant_id = ${tenantId} and f.brand_id = ${brandId} and f.status = 'pronta' and f.removed_at is null
         and not exists (select 1 from liame.brand_photo_analysis a where a.photo_id = f.id)
      on conflict (photo_id) do nothing`);
    // O vídeo analisado antes da parte 4 (sem a vez dos trechos): a vez abre atrás dos novos (a da qualidade, se ela ainda
    // espera, fica como está). A hora da análise (`updated_at`) não muda: o "ainda conferindo" da PC3 lê por ela.
    const semTrechos = await currentTx().execute(sql`
      update liame.brand_photo_analysis a
         set segments_status = 'na_fila', segments_next_at = ${ref}, segments_attempts = 0, segments_reason = null,
             priority = case when a.status = 'na_fila' then a.priority else ${VEZ_DA_BIBLIOTECA} end
        from liame.brand_photo f
       where f.id = a.photo_id and a.tenant_id = ${tenantId} and a.brand_id = ${brandId} and a.segments_status is null
         and f.kind = 'video' and f.status = 'pronta' and f.removed_at is null`);
    // O vídeo que esperava a capa e já tem: volta para a fila (o envio da capa já põe; esta volta pega o que escapou).
    const comCapa = await currentTx().execute(sql`
      update liame.brand_photo_analysis a set status = 'na_fila', priority = ${VEZ_DA_BIBLIOTECA}, next_at = ${ref}, reason = null, attempts = 0, updated_at = ${ref}
        from liame.brand_photo f
       where f.id = a.photo_id and a.tenant_id = ${tenantId} and a.brand_id = ${brandId} and a.status = 'sem_capa'
         and f.has_cover and f.status = 'pronta' and f.removed_at is null`);
    return (novas.rowCount ?? 0) + (comCapa.rowCount ?? 0) + (semTrechos.rowCount ?? 0);
  }

  /** Um lote curto: reserva as mídias devidas (a vez do envio primeiro; na mesma vez, a mais atrasada) e analisa cada uma, na ordem da fila. */
  async executarLote(limite = 10, scope: JobScope = {}, agora = new Date()): Promise<VezDaAnalise[]> {
    if (!this.database || !this.armazem.disponivel) return [];
    const database = this.database;
    const ref = sql`${agora.toISOString()}::timestamptz`;
    const reservadas = await withSystem(database.db, async (tx) =>
      (
        await tx.execute<{ id: string; tenant_id: string; reserva: Date | string; vez: string }>(sql`
          with devidas as materialized (
            select a.photo_id, a.priority::text || '|' || ${vezNaFila(sql`a.next_at`)} as vez
              from liame.brand_photo_analysis a
             where a.status = 'na_fila' and a.next_at <= ${ref} ${tenantFilter(scope, sql`a.tenant_id`)}
             order by a.priority, a.next_at, a.photo_id
             limit ${limite}
             for update of a skip locked
          )
          update liame.brand_photo_analysis a
             set next_at = ${ref} + ${RESERVA}::interval, attempts = least(a.attempts + 1, 1000), updated_at = ${ref}
            from devidas d
           where a.photo_id = d.photo_id
          returning a.photo_id as id, a.tenant_id, a.next_at as reserva, d.vez`)
      ).rows,
    );
    const vezes: VezDaAnalise[] = [];
    for (const l of naOrdemDaFila(reservadas)) {
      try {
        vezes.push(await this.analisar(database, l.tenant_id, l.id, new Date(l.reserva), agora));
      } catch (err) {
        // Falha fora do previsto (banco): a reserva vence e a mídia volta para a fila (LIC-001).
        this.logger.error(`análise da foto ${l.id}: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
        vezes.push({ foto: l.id, tenantId: l.tenant_id, situacao: 'erro' });
      }
    }
    if (vezes.length) this.diagnostico(vezes);
    return vezes;
  }

  /** A vez de uma mídia: prepara na transação da empresa, lê e calcula sem transação aberta, e grava numa curta. */
  private async analisar(database: Database, tenantId: string, foto: string, reserva: Date, agora: Date): Promise<VezDaAnalise> {
    const vez = (situacao: VezDaAnalise['situacao'], extra: Partial<VezDaAnalise> = {}): VezDaAnalise => ({ foto, tenantId, situacao, ...extra });
    const quem = { tenantId, userId: null };
    const preparada = await naTransacaoDaEmpresa(database, quem, () => this.preparar(tenantId, foto, reserva, agora));
    if (preparada.situacao !== 'ler') return vez(preparada.situacao, preparada.motivo ? { motivo: preparada.motivo } : {});

    const inicio = performance.now();
    let calculada: FotoAnalisada;
    try {
      const bytes = await this.armazem.ler(preparada.chave);
      calculada = await analisarImagem(bytes, !preparada.video, this.dependencias.carregar);
    } catch (err) {
      const ms = Math.round(performance.now() - inicio);
      // O arquivo que não está mais lá e a imagem que não abre saem com o motivo; o armazenamento que falhou tenta de novo.
      const definitiva = (err instanceof FalhaDaImagem && err.definitiva) || (err instanceof FalhaDoArmazem && err.semArquivo);
      const motivo = err instanceof FalhaDaImagem ? err.motivo : err instanceof FalhaDoArmazem && err.semArquivo ? 'sem_arquivo' : 'nao_leu';
      if (!(err instanceof FalhaDaImagem) && !(err instanceof FalhaDoArmazem) && !(err instanceof ArmazemIndisponivel)) {
        this.logger.warn(`foto ${foto}: a análise não terminou (${err instanceof Error ? err.message : String(err)})`);
      }
      const acabou = definitiva || preparada.tentativas > ESPERAS_DA_FALHA_H.length;
      await naTransacaoDaEmpresa(database, quem, () => (acabou ? this.falhou(foto, reserva, motivo, agora, ms) : this.esperar(foto, reserva, this.esperaDaFalha(preparada.tentativas, agora), agora, motivo)));
      return vez(acabou ? 'falhou' : 'esperando', { motivo, ms });
    }
    const ms = Math.round(performance.now() - inicio);
    // A gravação fica fora do `try` da leitura: a falha do banco não vira motivo da foto (a reserva vence e ela volta).
    return naTransacaoDaEmpresa(database, quem, async () => {
      const tx = currentTx();
      // Os grupos da marca se refazem um de cada vez (a linha da marca travada, sem segurar a chave estrangeira).
      await tx.execute(sql`select id from liame.brand where id = ${preparada.brandId} for no key update`);
      const gravou =
        (
          await tx.execute(sql`
            update liame.brand_photo_analysis
               set status = 'lida', next_at = null, reason = null, phash = ${calculada.phash}, phash_blocks = ${listaDoPostgres(calculada.pedacos)}::int[],
                   layout = ${calculada.layout}, light_mean = ${calculada.luzMedia}, light_high = ${calculada.luzClara}, sharpness = ${calculada.nitidez},
                   took_ms = ${ms}, analyzed_at = ${agora.toISOString()}::timestamptz, similar_group = null, updated_at = ${agora.toISOString()}::timestamptz
             where photo_id = ${foto} and status = 'na_fila' and next_at = ${reserva.toISOString()}::timestamptz`)
        ).rowCount ?? 0;
      // A mídia voltou para a fila no meio (a capa nova do vídeo): a análise nova vem na próxima volta.
      if (!gravou) return vez('ocupada');
      // As candidatas: as mídias lidas da marca, do mesmo tipo e em Fotos, que dividem um pedaço do pHash (o índice GIN).
      const candidatas = (
        await tx.execute<{ photo_id: string; phash: string; layout: string }>(sql`
          select a.photo_id, a.phash, a.layout
            from liame.brand_photo_analysis a
            join liame.brand_photo f on f.id = a.photo_id
           where a.brand_id = ${preparada.brandId} and a.photo_id <> ${foto} and a.status = 'lida'
             and a.phash_blocks && ${listaDoPostgres(calculada.pedacos)}::int[]
             and f.kind = ${preparada.kind} and f.status = 'pronta' and f.removed_at is null
           order by a.photo_id
           limit ${CANDIDATAS}`)
      ).rows;
      const pares = candidatas.flatMap((c) => {
        const d = quaseIguais({ phash: calculada.phash, layout: calculada.layout }, c);
        return d ? [{ outra: c.photo_id, ...d }] : [];
      });
      // Os pares desta mídia de antes saem (a capa nova do vídeo), menos os que a pessoa corrigiu: o "não é igual" fica.
      await tx.execute(sql`delete from liame.brand_photo_similar where (photo_id = ${foto} or other_id = ${foto}) and dismissed_at is null`);
      if (pares.length) {
        const valores = sql.join(
          pares.map((p) => {
            const [a, b] = foto < p.outra ? [foto, p.outra] : [p.outra, foto];
            return sql`(${a}::uuid, ${b}::uuid, ${tenantId}::uuid, ${preparada.brandId}::uuid, ${p.phash}, ${p.mapa}, ${agora.toISOString()}::timestamptz)`;
          }),
          sql`, `,
        );
        // O par que a pessoa já marcou "não é igual" fica como está: a marca dela vence (D-PC-36).
        await tx.execute(sql`
          insert into liame.brand_photo_similar (photo_id, other_id, tenant_id, brand_id, phash_distance, layout_distance, created_at)
          values ${valores}
          on conflict (photo_id, other_id) do nothing`);
      }
      await recalcularGrupos(tx, preparada.brandId, agora);
      return vez('lida', { ms, quaseIguais: pares.length });
    });
  }

  /** A linha travada, a função e a mídia: o que não dá para analisar sai daqui, sem ler nada do armazenamento. */
  private async preparar(tenantId: string, foto: string, reserva: Date, agora: Date): Promise<Preparada> {
    const tx = currentTx();
    const l = (
      await tx.execute<{ status: string; next_at: Date | string | null; attempts: number; brand_id: string; kind: string; foto_status: string; removed_at: Date | null; object_key: string; has_cover: boolean }>(sql`
        select a.status, a.next_at, a.attempts, a.brand_id, f.kind, f.status as foto_status, f.removed_at, f.object_key, f.has_cover
          from liame.brand_photo_analysis a
          join liame.brand_photo f on f.id = a.photo_id
         where a.photo_id = ${foto} and a.tenant_id = ${tenantId}
           for update of a`)
    ).rows[0];
    // Outra volta já pegou a mídia, ou ela voltou para a fila no meio (a capa nova do vídeo).
    if (!l || l.status !== 'na_fila' || !l.next_at || new Date(l.next_at).getTime() !== reserva.getTime()) return { situacao: 'ocupada' };
    if (!(await this.flags.isEnabled(FLAG_DA_BIBLIOTECA, this.flags.context({ tenantId, brandId: l.brand_id })))) {
      // A função desligada: a mídia espera, sem ler (V106: a volta fica marcada).
      await this.esperar(foto, reserva, new Date(agora.getTime() + HORAS_DE_ESPERA_DESLIGADA * 3_600_000), agora, null);
      return { situacao: 'desligado' };
    }
    // A foto apagada (a rotina de Fotos tira a linha logo depois, e a análise vai junto).
    if (l.removed_at || l.foto_status !== 'pronta') {
      await this.falhou(foto, reserva, 'sem_arquivo', agora, null);
      return { situacao: 'falhou', motivo: 'sem_arquivo' };
    }
    const video = l.kind === 'video';
    if (video && !l.has_cover) {
      // O vídeo sem a capa: a análise espera a capa (o envio dela põe o vídeo de volta na fila).
      await tx.execute(sql`
        update liame.brand_photo_analysis set status = 'sem_capa', next_at = null, reason = null, updated_at = ${agora.toISOString()}::timestamptz
         where photo_id = ${foto} and status = 'na_fila'`);
      return { situacao: 'sem_capa' };
    }
    return { situacao: 'ler', chave: video ? chaveDaMiniatura(l.object_key) : l.object_key, video, kind: l.kind, brandId: l.brand_id, tentativas: Number(l.attempts) };
  }

  private esperaDaFalha(tentativas: number, agora: Date): Date {
    const horas = ESPERAS_DA_FALHA_H[Math.min(Math.max(tentativas, 1), ESPERAS_DA_FALHA_H.length) - 1]!;
    return new Date(agora.getTime() + horas * 3_600_000);
  }

  private async esperar(foto: string, reserva: Date, ate: Date, agora: Date, motivo: string | null): Promise<void> {
    await currentTx().execute(sql`
      update liame.brand_photo_analysis set next_at = ${ate.toISOString()}::timestamptz, reason = ${motivo}, updated_at = ${agora.toISOString()}::timestamptz
       where photo_id = ${foto} and status = 'na_fila' and next_at = ${reserva.toISOString()}::timestamptz`);
  }

  private async falhou(foto: string, reserva: Date, motivo: string, agora: Date, ms: number | null): Promise<void> {
    await currentTx().execute(sql`
      update liame.brand_photo_analysis
         set status = 'falhou', next_at = null, reason = ${motivo}, took_ms = ${ms}, updated_at = ${agora.toISOString()}::timestamptz
       where photo_id = ${foto} and status = 'na_fila' and next_at = ${reserva.toISOString()}::timestamptz`);
  }

  /** O registro de diagnóstico de cada lote: quantas, o tempo (sem dado pessoal). */
  private diagnostico(vezes: readonly VezDaAnalise[]): void {
    const tempos = vezes.map((v) => v.ms).filter((t): t is number => t !== undefined).sort((a, b) => a - b);
    const lidas = vezes.filter((v) => v.situacao === 'lida').length;
    const falhas = vezes.filter((v) => v.situacao === 'falhou').length;
    const pares = vezes.reduce((s, v) => s + (v.quaseIguais ?? 0), 0);
    this.logger.log(
      `lote: ${vezes.length} mídias (${lidas} lidas, ${falhas} fora com o motivo, ${pares} pares de quase iguais)${tempos.length ? `; tempo mediano ${tempos[Math.floor(tempos.length / 2)]} ms, o maior ${tempos.at(-1)} ms` : ''}`,
    );
  }
}
