import { type Database, withSystem } from '@liame/database';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { naTransacaoDaEmpresa } from '../ai/na-empresa.js';
import { FLAG_DO_PLANO_DE_CONTEUDO } from '../conteudo/conteudo.service.js';
import { type Baixar, baixadorDaMeta, calcularImagem, FalhaDaImagem, type LeitorDeTexto, LeitorTesseract } from '../conteudo/leitura-da-imagem.js';
import { currentTx } from '../context/request-context.js';
import { DATABASE } from '../database/database.module.js';
import { FlagService } from '../flags/flag.service.js';
import { carregarSharp } from '../fotos/processar.js';
import { enderecoDaMeta } from '../media/miniaturas.js';
import { naOrdemDaFila, vezNaFila } from './ordem-da-fila.js';
import { type JobScope, tenantFilter } from './outbox-publisher.js';

// O raio-x das imagens (plano de conteúdo, PC2, parte 1; `plano-conteudo.md` §5.2 e §12; D-PC-7; migration 0178). Fica na
// pasta do worker porque reserva a fila em escopo de sistema (regra `liame-escopo-sistema`); as contas são puras
// (`conteudo/imagens.ts` e `conteudo/raio-x-imagens.ts`) e a leitura de cada miniatura está em
// `conteudo/leitura-da-imagem.ts`. Duas partes:
//   - abrir a vez: cada publicação que a leitura de "Do seu Instagram" guarda, nas marcas com a função `plano_conteudo`
//     ligada, ganha uma linha na fila (uma por publicação, a chave dela); a que já foi lida volta à fila só se a mídia
//     mudou (o caminho da miniatura no endereço da Meta, sem a assinatura, é outro);
//   - a vez de cada imagem, em lotes curtos: baixa a miniatura só do endereço da Meta (a proteção de SSRF e o teto de
//     tamanho), calcula e descarta a imagem; guarda só o resultado e a medida (o tempo e a memória do processo). A que
//     passa do teto (o tamanho, os pixels, o tempo da leitura de texto) sai com o motivo, sem segurar a fila; a falha
//     passageira (a Meta não respondeu) tenta de novo mais tarde, até 5 vezes.
// Nada é publicado nem gasto; sem IA; a Meta não é chamada daqui (só o arquivo da miniatura, no endereço que a leitura
// do Instagram trouxe).

/** A imagem reservada volta para a fila depois disto se o worker cair no meio. */
const RESERVA = '15 minutes';
/** A função desligada: a imagem espera, sem ler. */
export const HORAS_DE_ESPERA_DESLIGADA = 6;
/** A espera de cada nova tentativa depois de uma falha passageira (em horas); na 5ª falha, a imagem sai com o motivo. */
export const ESPERAS_DA_FALHA_H = [1, 3, 6, 12] as const;
/** Quantas marcas a abertura da vez lê por página. */
const MARCAS_POR_PAGINA = 200;

/**
 * A mídia da publicação: o caminho da miniatura no endereço da Meta, sem o servidor (a Meta serve a mesma mídia por mais
 * de um) e sem a assinatura (que muda a cada leitura). Vazio sem miniatura. A publicação é a `m`.
 */
const ORIGEM_DA_MIDIA = sql`coalesce(regexp_replace(split_part(m.thumbnail_url, '?', 1), '^https://[^/]*', ''), '')`;

export type VezDaImagem = {
  conta: string;
  media: string;
  tenantId: string;
  situacao: 'lido' | 'falhou' | 'esperando' | 'desligado' | 'ocupada' | 'erro';
  motivo?: string;
  ms?: number;
  mb?: number;
};

/** O que a rotina usa de fora (os testes trocam o download, a leitura de texto, o sharp e a medida da memória). */
export type DependenciasDasImagens = {
  baixar: Baixar;
  leitor: () => LeitorDeTexto;
  carregar: typeof carregarSharp;
  memoriaMb: () => number;
};

type Preparada =
  | { situacao: 'ler'; url: string; fonte: string; tentativas: number }
  | { situacao: 'ocupada' | 'desligado' | 'falhou'; motivo?: string };

@Injectable()
export class ImagensDoRaioXService {
  private readonly logger = new Logger('imagens-do-raio-x');
  dependencias: DependenciasDasImagens = {
    baixar: baixadorDaMeta(),
    leitor: () => new LeitorTesseract(),
    carregar: carregarSharp,
    memoriaMb: () => Math.round(process.memoryUsage().rss / 1_048_576),
  };

  constructor(
    @Inject(DATABASE) private readonly database: Database | null,
    private readonly flags: FlagService,
  ) {}

  /**
   * Abre a vez das publicações ainda sem a leitura da imagem (ou com a mídia mudada), marca por marca, só nas marcas com
   * a função `plano_conteudo` ligada. Em páginas, continuando de onde a anterior parou, até acabar (com um `limit` só, as
   * mesmas primeiras marcas seriam escolhidas toda vez, e as outras nunca).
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
            select distinct m.tenant_id, m.brand_id
              from liame.instagram_media m
             where not exists (
                     select 1 from liame.instagram_media_image i
                      where i.connected_account_id = m.connected_account_id and i.media_id = m.media_id and i.source = ${ORIGEM_DA_MIDIA})
               ${cursor ? sql`and (m.tenant_id, m.brand_id) > (${cursor.tenant_id}::uuid, ${cursor.brand_id}::uuid)` : sql``}
               ${tenantFilter(scope, sql`m.tenant_id`)}
             order by m.tenant_id, m.brand_id
             limit ${marcasPorPagina}`)
        ).rows,
      );
      for (const m of marcas) {
        try {
          if (!(await this.flags.isEnabled(FLAG_DO_PLANO_DE_CONTEUDO, this.flags.context({ tenantId: m.tenant_id, brandId: m.brand_id })))) continue;
          abertas += await naTransacaoDaEmpresa(database, { tenantId: m.tenant_id, userId: null }, () => this.abrirDaMarca(m.tenant_id, m.brand_id, agora));
        } catch (err) {
          // Uma marca que falha não segura as outras; a próxima volta tenta de novo.
          this.logger.error(`abrir a vez das imagens da marca ${m.brand_id}: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
        }
      }
      if (marcas.length < marcasPorPagina) return abertas;
      depoisDe = marcas[marcas.length - 1]!;
    }
  }

  /** A vez de cada publicação da marca: a nova entra na fila; a lida com a mídia mudada volta para ela, sem o resultado de antes. */
  private async abrirDaMarca(tenantId: string, brandId: string, agora: Date): Promise<number> {
    const ref = sql`${agora.toISOString()}::timestamptz`;
    const r = await currentTx().execute<{ media_id: string }>(sql`
      insert into liame.instagram_media_image (connected_account_id, media_id, tenant_id, brand_id, source, status, next_at, attempts, created_at, updated_at)
      select m.connected_account_id, m.media_id, m.tenant_id, m.brand_id, ${ORIGEM_DA_MIDIA}, 'na_fila', ${ref}, 0, ${ref}, ${ref}
        from liame.instagram_media m
       where m.tenant_id = ${tenantId} and m.brand_id = ${brandId}
         and not exists (
               select 1 from liame.instagram_media_image i
                where i.connected_account_id = m.connected_account_id and i.media_id = m.media_id and i.source = ${ORIGEM_DA_MIDIA})
      on conflict (connected_account_id, media_id) do update set
        source = excluded.source, status = 'na_fila', reason = null, next_at = excluded.next_at, attempts = 0,
        colors = null, phash = null, layout = null, text_grid = null, text_pct = null, text_lines = null, has_price = null,
        width = null, height = null, bytes = null, took_ms = null, ocr_ms = null, rss_mb = null, read_at = null, updated_at = excluded.updated_at
      returning media_id`);
    return r.rows.length;
  }

  /** Um lote curto: reserva as imagens devidas (a mais atrasada primeiro, de qualquer empresa) e lê cada uma, na ordem da fila. */
  async executarLote(limite = 5, scope: JobScope = {}, agora = new Date()): Promise<VezDaImagem[]> {
    if (!this.database) return [];
    const database = this.database;
    const ref = sql`${agora.toISOString()}::timestamptz`;
    const reservadas = await withSystem(database.db, async (tx) =>
      (
        await tx.execute<{ conta: string; media: string; tenant_id: string; vez: string }>(sql`
          with devidas as materialized (
            select i.connected_account_id, i.media_id, ${vezNaFila(sql`i.next_at`)} as vez
              from liame.instagram_media_image i
             where i.status = 'na_fila' and i.next_at <= ${ref} ${tenantFilter(scope, sql`i.tenant_id`)}
             order by i.next_at, i.connected_account_id, i.media_id
             limit ${limite}
             for update of i skip locked
          )
          update liame.instagram_media_image i
             set next_at = ${ref} + ${RESERVA}::interval, attempts = least(i.attempts + 1, 1000), updated_at = ${ref}
            from devidas d
           where i.connected_account_id = d.connected_account_id and i.media_id = d.media_id
          returning i.connected_account_id as conta, i.media_id as media, i.tenant_id, d.vez`)
      ).rows,
    );
    if (!reservadas.length) return [];
    const vezes: VezDaImagem[] = [];
    // Um leitor de texto por lote: aberto na primeira imagem, fechado no fim (o processo do Tesseract não fica parado).
    let leitor: LeitorDeTexto | null = null;
    try {
      for (const l of naOrdemDaFila(reservadas.map((r) => ({ ...r, id: `${r.conta}|${r.media}` })))) {
        try {
          leitor ??= this.dependencias.leitor();
          vezes.push(await this.ler(database, l.tenant_id, l.conta, l.media, leitor, agora));
        } catch (err) {
          // Falha fora do previsto (banco): a reserva vence e a imagem volta para a fila (LIC-001).
          this.logger.error(`imagem ${l.media}: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
          vezes.push({ conta: l.conta, media: l.media, tenantId: l.tenant_id, situacao: 'erro' });
        }
      }
    } finally {
      await leitor?.encerrar();
    }
    this.diagnostico(vezes);
    return vezes;
  }

  /** A vez de uma imagem: prepara na transação da empresa, baixa e calcula sem transação aberta, e grava numa curta. */
  private async ler(database: Database, tenantId: string, conta: string, media: string, leitor: LeitorDeTexto, agora: Date): Promise<VezDaImagem> {
    const vez = (situacao: VezDaImagem['situacao'], extra: Partial<VezDaImagem> = {}): VezDaImagem => ({ conta, media, tenantId, situacao, ...extra });
    const quem = { tenantId, userId: null };
    const preparada = await naTransacaoDaEmpresa(database, quem, () => this.preparar(tenantId, conta, media, agora));
    if (preparada.situacao !== 'ler') return vez(preparada.situacao, preparada.motivo ? { motivo: preparada.motivo } : {});

    const inicio = performance.now();
    let bytes: Buffer;
    let calculada: Awaited<ReturnType<typeof calcularImagem>>;
    try {
      bytes = await this.dependencias.baixar(preparada.url);
      calculada = await calcularImagem(bytes, leitor, this.dependencias.carregar);
    } catch (err) {
      const ms = Math.round(performance.now() - inicio);
      const mb = this.dependencias.memoriaMb();
      const falha = err instanceof FalhaDaImagem ? err : null;
      if (!falha) this.logger.warn(`imagem ${media}: a leitura não terminou (${err instanceof Error ? err.message : String(err)})`);
      const motivo = falha?.motivo ?? 'nao_leu';
      const definitiva = falha?.definitiva === true || preparada.tentativas > ESPERAS_DA_FALHA_H.length;
      await naTransacaoDaEmpresa(database, quem, () =>
        definitiva ? this.falhou(conta, media, motivo, agora, { ms, mb }) : this.esperar(conta, media, this.esperaDaFalha(preparada.tentativas, agora), agora, motivo),
      );
      return vez(definitiva ? 'falhou' : 'esperando', { motivo, ms, mb });
    }
    const ms = Math.round(performance.now() - inicio);
    const mb = this.dependencias.memoriaMb();
    // A gravação fica fora do `try` da leitura: a falha do banco não vira motivo da imagem (a reserva vence e ela volta).
    const gravou = await naTransacaoDaEmpresa(database, quem, async () =>
      (
        await currentTx().execute(sql`
          update liame.instagram_media_image
             set status = 'lido', next_at = null, reason = null, colors = ${JSON.stringify(calculada.colors)}::jsonb, phash = ${calculada.phash},
                 layout = ${calculada.layout}, text_grid = ${calculada.text_grid}, text_pct = ${calculada.text_pct}, text_lines = ${calculada.text_lines},
                 has_price = ${calculada.has_price}, width = ${calculada.width}, height = ${calculada.height}, bytes = ${bytes.length},
                 took_ms = ${ms}, ocr_ms = ${calculada.ocr_ms}, rss_mb = ${mb}, read_at = ${agora.toISOString()}::timestamptz,
                 updated_at = ${agora.toISOString()}::timestamptz
           where connected_account_id = ${conta} and media_id = ${media} and status = 'na_fila' and source = ${preparada.fonte}`)
      ).rowCount,
    );
    // A mídia mudou no meio (a abertura da vez trocou a fonte): a leitura nova vem na próxima volta.
    return gravou ? vez('lido', { ms, mb }) : vez('ocupada');
  }

  /** A linha travada, a função e o endereço: o que não dá para ler sai daqui, sem baixar nada. */
  private async preparar(tenantId: string, conta: string, media: string, agora: Date): Promise<Preparada> {
    const tx = currentTx();
    const l = (
      await tx.execute<{ status: string; source: string; attempts: number; brand_id: string; thumbnail_url: string | null; fonte: string }>(sql`
        select i.status, i.source, i.attempts, i.brand_id, m.thumbnail_url, ${ORIGEM_DA_MIDIA} as fonte
          from liame.instagram_media_image i
          join liame.instagram_media m on m.connected_account_id = i.connected_account_id and m.media_id = i.media_id
         where i.connected_account_id = ${conta} and i.media_id = ${media} and i.tenant_id = ${tenantId}
           for update of i`)
    ).rows[0];
    if (!l || l.status !== 'na_fila') return { situacao: 'ocupada' };
    if (!(await this.flags.isEnabled(FLAG_DO_PLANO_DE_CONTEUDO, this.flags.context({ tenantId, brandId: l.brand_id })))) {
      // A função desligada: a imagem espera, sem ler (V106: a volta fica marcada).
      await this.esperar(conta, media, new Date(agora.getTime() + HORAS_DE_ESPERA_DESLIGADA * 3_600_000), agora, null);
      return { situacao: 'desligado' };
    }
    // A mídia mudou desde que a vez abriu: a leitura é da mídia de agora.
    if (l.fonte !== l.source) {
      await tx.execute(sql`
        update liame.instagram_media_image set source = ${l.fonte}, updated_at = ${agora.toISOString()}::timestamptz
         where connected_account_id = ${conta} and media_id = ${media}`);
    }
    if (!l.thumbnail_url) {
      await this.falhou(conta, media, 'sem_miniatura', agora);
      return { situacao: 'falhou', motivo: 'sem_miniatura' };
    }
    // Só o endereço da Meta: o resto sai sem nenhum pedido feito.
    if (!enderecoDaMeta(l.thumbnail_url)) {
      await this.falhou(conta, media, 'fora_da_meta', agora);
      return { situacao: 'falhou', motivo: 'fora_da_meta' };
    }
    return { situacao: 'ler', url: l.thumbnail_url, fonte: l.fonte, tentativas: Number(l.attempts) };
  }

  private esperaDaFalha(tentativas: number, agora: Date): Date {
    const horas = ESPERAS_DA_FALHA_H[Math.min(Math.max(tentativas, 1), ESPERAS_DA_FALHA_H.length) - 1]!;
    return new Date(agora.getTime() + horas * 3_600_000);
  }

  private async esperar(conta: string, media: string, ate: Date, agora: Date, motivo: string | null): Promise<void> {
    await currentTx().execute(sql`
      update liame.instagram_media_image set next_at = ${ate.toISOString()}::timestamptz, reason = ${motivo}, updated_at = ${agora.toISOString()}::timestamptz
       where connected_account_id = ${conta} and media_id = ${media} and status = 'na_fila'`);
  }

  private async falhou(conta: string, media: string, motivo: string, agora: Date, medida: { ms?: number; mb?: number } = {}): Promise<void> {
    await currentTx().execute(sql`
      update liame.instagram_media_image
         set status = 'falhou', next_at = null, reason = ${motivo}, took_ms = ${medida.ms ?? null}, rss_mb = ${medida.mb ?? null},
             updated_at = ${agora.toISOString()}::timestamptz
       where connected_account_id = ${conta} and media_id = ${media} and status = 'na_fila'`);
  }

  /** O registro de diagnóstico de cada lote: quantas, o tempo e a memória do processo (sem dado pessoal). */
  private diagnostico(vezes: readonly VezDaImagem[]): void {
    const tempos = vezes.map((v) => v.ms).filter((t): t is number => t !== undefined).sort((a, b) => a - b);
    if (!tempos.length) return;
    const lidas = vezes.filter((v) => v.situacao === 'lido').length;
    const falhas = vezes.filter((v) => v.situacao === 'falhou').length;
    const memoria = Math.max(...vezes.map((v) => v.mb ?? 0));
    this.logger.log(
      `lote: ${vezes.length} imagens (${lidas} lidas, ${falhas} fora com o motivo); tempo mediano ${tempos[Math.floor(tempos.length / 2)]} ms, o maior ${tempos.at(-1)} ms; memória do processo até ${memoria} MB`,
    );
  }
}
