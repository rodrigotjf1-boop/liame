import { type Database, withSystem } from '@liame/database';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { DATABASE } from '../database/database.module.js';
import { naOrdemDaFila, vezNaFila } from './ordem-da-fila.js';
import { type JobScope, tenantFilter } from './outbox-publisher.js';
import { PecasDaSemanaService, type VezDaSemana } from './pecas-da-semana.service.js';

/** A semana reservada volta para a fila depois disto se o worker cair no meio (as peças de uma volta cabem com folga). */
const RESERVA = '30 minutes';

export type VezDaSemanaNaFila = { id: string; tenantId: string; feito: VezDaSemana };

/** A semana reservada, com a posição dela na fila: o lote é tratado nessa ordem (ERR-135). */
type Reservada = { id: string; tenant_id: string; vez: string };

/**
 * A fila das peças da semana (PC6, parte 1; migration 0176): as semanas que preparam e cuja volta chegou, de qualquer
 * empresa, a mais atrasada primeiro. Quem abre a vez de cada semana é a própria rotina (`abrir`), com a função
 * `plano_conteudo` ligada para a marca. Reserva com SKIP LOCKED na mesma linha que a reserva altera (V35), empurrando
 * `next_attempt_at` (se o worker cair no meio, a semana volta sozinha), e pede ao serviço que trate cada uma, na ordem da
 * fila (V127). Toda volta deixa rastro: as peças que acabaram, a próxima volta ou a espera (V106).
 */
@Injectable()
export class PecasDaSemanaLoop {
  private readonly logger = new Logger('pecas-da-semana');

  constructor(
    @Inject(DATABASE) private readonly database: Database | null,
    private readonly pecas: PecasDaSemanaService,
  ) {}

  /** Abre a vez das semanas cujo lote chegou a hora (D-PC-25). */
  async abrir(planosPorPagina = 200, agora?: Date, scope: JobScope = {}): Promise<number> {
    if (!this.database) return 0;
    return this.pecas.abrirSemanas(planosPorPagina, agora ?? new Date(), scope);
  }

  async executarLote(limite = 2, scope: JobScope = {}, agora?: Date): Promise<VezDaSemanaNaFila[]> {
    if (!this.database) return [];
    const quando = agora ?? new Date();
    const ref = sql`${quando.toISOString()}::timestamptz`;
    const reservadas = await withSystem(this.database.db, async (tx) =>
      (
        await tx.execute<Reservada>(sql`
          with devidas as materialized (
            select w.id, ${vezNaFila(sql`w.next_attempt_at`)} as vez
              from liame.content_plan_week w
             where w.status = 'preparando' and w.next_attempt_at <= ${ref}
               ${tenantFilter(scope, sql`w.tenant_id`)}
             order by w.next_attempt_at, w.id
             limit ${limite}
             for update of w skip locked
          )
          update liame.content_plan_week w
             set next_attempt_at = ${ref} + ${RESERVA}::interval, updated_at = ${ref}
            from devidas x
           where w.id = x.id
          returning w.id, w.tenant_id, x.vez`)
      ).rows,
    );

    const vezes: VezDaSemanaNaFila[] = [];
    for (const l of naOrdemDaFila(reservadas)) {
      const alvo = { tenantId: l.tenant_id, id: l.id };
      let feito: VezDaSemana;
      try {
        feito = await this.pecas.prepararSemana(alvo, quando);
      } catch (err) {
        // Falha fora do previsto: a semana volta mais tarde; se nem isso gravar, a reserva vence e ela volta (LIC-001).
        this.logger.error(`semana ${l.id}: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
        try {
          await this.pecas.semanaFalhou(alvo, quando);
        } catch (err2) {
          this.logger.error(`semana ${l.id}: não foi possível registrar a falha: ${err2 instanceof Error ? err2.message : String(err2)}`);
        }
        feito = { status: 'esperando', motivo: 'erro' };
      }
      vezes.push({ id: l.id, tenantId: l.tenant_id, feito });
    }
    return vezes;
  }
}
