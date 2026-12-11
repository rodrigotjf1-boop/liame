import type { AiKeyProvider } from '@liame/contracts';
import { type Database, withSystem } from '@liame/database';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { type TipoDoAviso } from '../ai/chave-da-empresa.js';
import { CAMINHO_DA_CHAVE, emailDaChave, TENTATIVAS_DO_AVISO_DA_CHAVE } from '../ai/chave-email.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DATABASE } from '../database/database.module.js';
import { Mailer, maskEmail } from '../mail/mailer.js';
import { type JobScope, tenantFilter } from './outbox-publisher.js';

/** A entrega reservada por uma volta que caiu no meio volta a ser tentada depois disto. */
const RETOMAR_DEPOIS = '15 minutes';

type Entrega = {
  id: string;
  tenant_id: string;
  kind: TipoDoAviso;
  reason: 'recusada' | 'sem_credito' | null;
  provider: AiKeyProvider;
  liame_fallback: boolean;
  monthly_limit_usd_micros: string;
  quando: Date | string;
  timezone: string;
  empresa: string;
  nome: string;
  email: string;
};

export type AvisoDaChaveDaRotina = { id: string; tenantId: string; tipo: TipoDoAviso; resultado: 'enviado' | 'falhou' };

const dolar = (micros: string): string => `US$ ${(Number(BigInt(micros)) / 1_000_000).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function quandoNoFuso(v: Date | string, fuso: string): string {
  const d = v instanceof Date ? v : new Date(v);
  const f = new Intl.DateTimeFormat('pt-BR', { timeZone: fuso, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(d);
  const p = (t: string) => f.find((x) => x.type === t)?.value ?? '';
  return `${p('day')}/${p('month')} às ${p('hour')}:${p('minute')}`;
}

/**
 * Os e-mails da chave de IA ao Dono (A7, W15e; D-A7-120): a entrega nasce `pendente` na transação do evento (informada,
 * trocada, apagada, caiu, voltou, o teto em 70% e 100%); aqui ela é reservada antes do envio (`enviando`, a que caiu no
 * meio é retomada depois de 15 minutos), mandada e marcada, como o aviso do apagamento. O e-mail nunca leva a chave nem os
 * 4 últimos caracteres; o log leva o endereço mascarado. A pessoa que perdeu o acesso de Dono, ou sem o e-mail
 * confirmado, não recebe (a entrega fica `falhou` com o motivo). O relógio vem de quem chama (V34).
 */
@Injectable()
export class AvisosDaChaveDeIaService {
  private readonly logger = new Logger('avisos-da-chave-de-ia');

  constructor(
    @Inject(DATABASE) private readonly database: Database | null,
    private readonly mailer: Mailer,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async executarLote(porVez = 50, scope: JobScope = {}, agora = new Date()): Promise<AvisoDaChaveDaRotina[]> {
    if (!this.database) return [];
    const db = this.database.db;
    const instante = sql`${agora.toISOString()}::timestamptz`;
    // Reserva numa gravação condicional: duas voltas ao mesmo tempo não mandam a mesma entrega.
    const reservadas = await withSystem(db, async (tx) =>
      (
        await tx.execute<Entrega>(sql`
          with fila as (
            select n.id from liame.ai_credential_notice n
             where (n.status = 'pendente'
                    or (n.status = 'falhou' and n.attempts < ${TENTATIVAS_DO_AVISO_DA_CHAVE})
                    or (n.status = 'enviando' and n.claimed_at < ${instante} - ${RETOMAR_DEPOIS}::interval and n.attempts < ${TENTATIVAS_DO_AVISO_DA_CHAVE}))
               ${tenantFilter(scope, sql`n.tenant_id`)}
             order by n.created_at
             limit ${porVez}
             for update skip locked
          ), reservada as (
            update liame.ai_credential_notice n
               set status = 'enviando', attempts = n.attempts + 1, claimed_at = ${instante}, error = null, updated_at = now()
              from fila where n.id = fila.id
            returning n.id, n.tenant_id, n.kind, n.reason, n.credential_id, n.user_id, n.created_at
          )
          select r.id, r.tenant_id, r.kind, r.reason, c.provider, c.liame_fallback, c.monthly_limit_usd_micros::text as monthly_limit_usd_micros,
                 r.created_at as quando, o.timezone, o.name as empresa, u.name as nome, u.email
            from reservada r
            join liame.ai_credential c on c.id = r.credential_id
            join liame.organization o on o.id = r.tenant_id
            join liame.app_user u on u.id = r.user_id`)
      ).rows,
    );
    const feitos: AvisoDaChaveDaRotina[] = [];
    for (const e of reservadas) {
      let falha: string | null = null;
      try {
        // Só o Dono com o acesso vivo e o e-mail confirmado recebe (D-A7-120).
        const pode = await withSystem(db, async (tx) =>
          (
            await tx.execute<{ ok: boolean }>(sql`
              select exists (
                select 1 from liame.membership mb join liame.app_user u on u.id = mb.user_id
                  join liame.ai_credential_notice n on n.user_id = mb.user_id and n.tenant_id = mb.tenant_id
                 where n.id = ${e.id} and mb.role_key = 'dono' and mb.revoked_at is null and (mb.expires_at is null or mb.expires_at > ${instante})
                   and u.disabled_at is null and u.email_verified_at is not null) as ok`)
          ).rows[0]?.ok ?? false,
        );
        if (!pode) {
          falha = 'SemAcessoDeDono';
        } else {
          const email = emailDaChave({
            tipo: e.kind,
            provider: e.provider,
            nome: e.nome,
            empresa: e.empresa,
            quando: quandoNoFuso(e.quando, e.timezone),
            motivo: e.reason,
            reserva: e.liame_fallback,
            teto: dolar(e.monthly_limit_usd_micros),
            link: `${this.config.appUrl}${CAMINHO_DA_CHAVE}`,
          });
          await this.mailer.send({ to: e.email, subject: email.subject, text: email.text });
        }
      } catch (err) {
        falha = (err instanceof Error ? err.name : 'Erro').slice(0, 100) || 'Erro';
        this.logger.warn(`aviso da chave de IA ${e.id} (${e.kind}): envio para ${maskEmail(e.email)} falhou (${err instanceof Error ? err.message : String(err)})`);
      }
      // Sem acesso de Dono, a entrega não se repete: as tentativas vão ao limite.
      await withSystem(db, (tx) =>
        tx.execute(sql`
          update liame.ai_credential_notice
             set status = ${falha ? 'falhou' : 'enviado'}, error = ${falha}, sent_at = ${falha ? null : agora.toISOString()}::timestamptz,
                 attempts = ${falha === 'SemAcessoDeDono' ? sql`${TENTATIVAS_DO_AVISO_DA_CHAVE}` : sql`attempts`}, updated_at = now()
           where id = ${e.id}`),
      );
      feitos.push({ id: e.id, tenantId: e.tenant_id, tipo: e.kind, resultado: falha ? 'falhou' : 'enviado' });
    }
    return feitos;
  }
}
