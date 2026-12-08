import { type Database, withContext, withSystem } from '@liame/database';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { ChavesDaEmpresa, conferirNoProvedor, DERRUBA_A_CHAVE, type FalhaDaChave, type LinhaDaChave, modelosDasRotas } from '../ai/chave-da-empresa.js';
import { DATABASE } from '../database/database.module.js';
import { VaultService } from '../vault/vault.service.js';
import { type JobScope, tenantFilter } from './outbox-publisher.js';

/** A chave conferida e sem uso há este tanto é conferida de novo (o Google bloqueia a chave parada; base §10.3). */
export const DIAS_SEM_USO = 30;
/** Quantas chaves a volta lê por vez (a página anda pela data e pelo id). */
const PAGINA = 100;

export type ReconferenciaDaRotina = { id: string; tenantId: string; resultado: 'conferida' | 'caiu' | 'sem_resposta' | 'sem_segredo' | 'desligada' };

/**
 * A reconferência diária (A7, W15e): a chave conferida que ficou 30 dias sem uso nem conferência passa pela mesma
 * conferência barata, sem gerar conteúdo. Passou: a data da conferência anda. Recusada ou sem crédito: a chave cai, com
 * a auditoria e o e-mail ao Dono (a mesma gravação condicional do gateway). O provedor fora do ar não muda nada: a
 * próxima volta tenta de novo. Com a função `chave_ia` desligada para a empresa, nada é chamado. O relógio vem de quem
 * chama (V34).
 */
@Injectable()
export class ReconferenciaDaChaveDeIaService {
  private readonly logger = new Logger('reconferencia-da-chave-de-ia');

  /** A conferência no provedor; o teste troca por uma simulada. */
  buscar: typeof fetch = (entrada, init) => fetch(entrada, init);

  constructor(
    @Inject(DATABASE) private readonly database: Database | null,
    private readonly chaves: ChavesDaEmpresa,
    private readonly cofre: VaultService,
  ) {}

  async executarLote(porVez = 20, scope: JobScope = {}, agora = new Date()): Promise<ReconferenciaDaRotina[]> {
    if (!this.database) return [];
    const db = this.database.db;
    const instante = sql`${agora.toISOString()}::timestamptz`;
    const feitos: ReconferenciaDaRotina[] = [];
    // A volta anda pela data e pelo id, página a página: a chave da empresa com a função desligada (que nada chama) e a que
    // falhou ficam para trás sem tirar a vez das outras (V106). Só a que chamou o provedor conta para o `porVez`.
    let depois: { em: string; id: string } | null = null;
    let chamadas = 0;
    while (chamadas < porVez) {
      const cursor: { em: string; id: string } | null = depois;
      const pagina: Array<LinhaDaChave & { em: string }> = await withSystem(db, async (tx) =>
        (
          await tx.execute<LinhaDaChave & { em: string }>(sql`
            select c.id, c.tenant_id, c.provider, c.secret_id, c.key_last4, c.status, c.monthly_limit_usd_micros::text as monthly_limit_usd_micros,
                   c.liame_fallback, c.verified_at, c.failed_at, c.last_failure_code, c.created_at, c.updated_at, c.verified_at::text as em
              from liame.ai_credential c
             where c.status = 'conferida' and c.verified_at < ${instante} - make_interval(days => ${DIAS_SEM_USO})
               and not exists (select 1 from liame.ai_usage u
                                where u.credential = 'empresa' and u.credential_id = c.id and u.model is not null
                                  and u.occurred_at >= ${instante} - make_interval(days => ${DIAS_SEM_USO}))
               ${cursor ? sql`and (c.verified_at, c.id) > (${cursor.em}::timestamptz, ${cursor.id}::uuid)` : sql``}
               ${tenantFilter(scope, sql`c.tenant_id`)}
             order by c.verified_at, c.id
             limit ${PAGINA}`)
        ).rows,
      );
      for (const c of pagina) {
        if (chamadas >= porVez) break;
        depois = { em: c.em, id: c.id };
        try {
          const r = await this.reconferir(c);
          if (r.resultado !== 'desligada' && r.resultado !== 'sem_segredo') chamadas += 1;
          feitos.push(r);
        } catch (err) {
          // Uma chave que falha não segura as outras; a próxima volta tenta de novo.
          chamadas += 1;
          this.logger.error(`reconferência da chave de IA ${c.id}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
      if (pagina.length < PAGINA) break;
    }
    return feitos;
  }

  private async reconferir(c: LinhaDaChave): Promise<ReconferenciaDaRotina> {
    const db = this.database!.db;
    const base = { id: c.id, tenantId: c.tenant_id };
    if (!(await this.chaves.ligada(c.tenant_id))) return { ...base, resultado: 'desligada' };
    const lido = await withContext(db, { tenantId: c.tenant_id, userId: null }, async (tx) => {
      const chave = c.secret_id ? await this.cofre.readSecret(tx, c.secret_id) : null;
      return { chave, modelos: c.provider === 'anthropic' ? await modelosDasRotas(tx, c.provider) : [] };
    });
    if (!lido.chave) {
      this.logger.error(`reconferência da chave de IA ${c.id}: o segredo não está no cofre`);
      return { ...base, resultado: 'sem_segredo' };
    }
    const r = await conferirNoProvedor(this.buscar, c.provider, lido.chave, lido.modelos);
    if (r.ok) {
      await withContext(db, { tenantId: c.tenant_id, userId: null }, (tx) =>
        tx.execute(sql`update liame.ai_credential set verified_at = clock_timestamp(), updated_at = clock_timestamp() where id = ${c.id} and status = 'conferida'`),
      );
      return { ...base, resultado: 'conferida' };
    }
    if (DERRUBA_A_CHAVE.has(r.tipo)) {
      await this.chaves.marcarQueda(c.tenant_id, c.id, c.provider, r as FalhaDaChave & { tipo: 'recusada' | 'sem_credito' }, 'worker');
      return { ...base, resultado: 'caiu' };
    }
    this.logger.warn(`reconferência da chave de IA ${c.id} (${c.provider}): o provedor não respondeu (${r.codigo})`);
    return { ...base, resultado: 'sem_resposta' };
  }
}
