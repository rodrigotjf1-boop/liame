import { createHash } from 'node:crypto';
import { type Database, type Tx, uuidv7, withSystem } from '@liame/database';
import type { ContentDatesResponse } from '@liame/contracts';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { naTransacaoDaEmpresa } from '../ai/na-empresa.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { contaConectada } from '../connections/conectada.js';
import type { CredencialGuardada } from '../connections/oauth.js';
import { ClienteConector, ErroConector } from '../connectors/cliente-http.js';
import { enderecosDasPlataformas } from '../connectors/enderecos.js';
import { type CredencialDaLoja, comAcessoDaLoja, credencialDaLoja, recusaDaLoja } from '../connectors/regem/acesso-da-loja.js';
import { enviarResumoAoRegem } from '../connectors/regem/conector-regem.js';
import { ESCOPO_DO_RESUMO, problemasDoCorpo, type ResumoMarketingRegem } from '../connectors/regem/resumo-marketing.js';
import { ConteudoService, FLAG_DO_PLANO_DE_CONTEUDO } from '../conteudo/conteudo.service.js';
import { diaNoFuso, somarDias } from '../conteudo/pecas.js';
import {
  type AvisoAberto,
  avisoNoRegem,
  corpoDoAviso,
  corpoDoResumo,
  FLAG_DO_RESUMO_MISTER,
  type Periodo,
  referenciaDoAviso,
  resumoDoAviso,
  resumoDoCorpo,
  resumosDevidos,
} from '../conteudo/resumo-mister.js';
import { type AlvoDoResumo, LeituraDoResumoMister, leitorDoResumo } from '../conteudo/resumo-mister-leitura.js';
import { currentTx } from '../context/request-context.js';
import { DATABASE } from '../database/database.module.js';
import { FlagService } from '../flags/flag.service.js';
import { VaultService } from '../vault/vault.service.js';
import { naOrdemDaFila, vezNaFila } from './ordem-da-fila.js';
import { type JobScope, tenantFilter } from './outbox-publisher.js';

// A rotina do resumo do marketing para o Mister do Regem (plano de conteúdo, PC10; migration 0188; D-PC-12, D-PC-42 a
// D-PC-49). Fica na pasta do worker porque abre e reserva as filas em escopo de sistema (regra `liame-escopo-sistema`); a
// conta de cada loja roda na transação da empresa dela, com as funções das telas (`conteudo/resumo-mister-leitura.ts`) e
// as regras puras em `conteudo/resumo-mister.ts`. Sem IA e sem gasto. Três partes:
//   - abrir a vez: cada loja do Regem conectada ganha a linha dela (a função é conferida na vez);
//   - a vez de cada loja, de 15 em 15 minutos: com as funções `resumo_mister` e `plano_conteudo` ligadas, a ligação da loja
//     com a permissão `marketing.resumo.enviar` e a loja sendo a de referência da marca (a primeira loja do Regem ligada:
//     uma marca com duas lojas não manda os números da marca duas vezes), gera o que está devido no fuso da loja (o resumo
//     da semana na segunda às 07:00; a atualização do dia, a partir das 07:00) e os avisos que abriram, mudaram ou fecharam;
//   - o envio: a fila durável na própria linha (`next_at`, SKIP LOCKED, a reserva de 10 minutos, as tentativas e a espera);
//     o corpo congelado vai como foi gerado (a repetição é idempotente no Regem), e a resposta do Regem é conferida e
//     gravada. "Enviado" só com o 200: `gravado` ou `ignorado` (o Regem já tem um mais novo). O 403 `permissao-retirada`
//     para a loja até a credencial mudar (o presidente liberou de novo) ou um dia depois, sem alarde; o 409 e o 422 são
//     defeito do Liame: `recusado`, com a frase do Regem, e o erro no log (a distribuição vê).

/** A loja reservada volta para a fila depois disto se o worker cair no meio. */
const RESERVA_DA_VEZ = '30 minutes';
/** O envio reservado volta para a fila depois disto. */
const RESERVA_DO_ENVIO = '10 minutes';
/** A volta de cada loja: os avisos vão "na hora" com esta folga. */
export const MINUTOS_ENTRE_AS_VOLTAS = 15;
/** Sem a função, sem a loja de referência ou sem a permissão: a loja volta depois disto, sem gerar nada. */
export const HORAS_DE_ESPERA_SEM_FUNCAO = 6;
export const HORAS_DE_ESPERA_SEM_PERMISSAO = 24;
/** O 403 do Regem: a loja fica parada até a credencial mudar ou este tempo passar (uma tentativa por dia, calada). */
export const HORAS_DA_PARADA = 24;
/** As esperas da falha passageira do envio, em minutos (a última se repete). */
export const ESPERAS_DO_ENVIO_MIN = [5, 15, 60, 180] as const;
/** A rota que ainda não existe no Regem (o 404): espera mais. */
export const HORAS_DE_ESPERA_SEM_ROTA = 6;
/** O que foi gerado há mais disto e não saiu vence (D-PC-46: o resumo da semana com mais de 8 dias é velho). */
export const DIAS_ATE_VENCER = 8;
/** As que acabaram há mais disto saem da fila (a limpeza da abertura). */
export const DIAS_NA_FILA = 90;

export type VezDoResumo = {
  contaId: string;
  tenantId: string;
  situacao: 'feito' | 'desligada' | 'sem_conta' | 'sem_permissao' | 'outra_loja_da_marca' | 'parada' | 'falhou';
  gerados?: number;
};

export type EnvioDoResumo = {
  id: string;
  situacao: 'gravado' | 'ignorado' | 'sem_permissao' | 'sem_acesso' | 'recusado' | 'vencido' | 'esperando' | 'desligada' | 'falhou';
};

type Reservada = { id: string; tenant_id: string; vez: string };

/** O resumo (sha256) da credencial da loja: muda quando o presidente libera de novo (outra ligação ou outras permissões). */
export function resumoDaCredencial(c: CredencialDaLoja): string {
  const segredo = c.via === 'ligacao' ? c.ligacao : c.token;
  return createHash('sha256').update(`${c.via}\n${segredo}\n${[...c.escopos].sort().join(' ')}`, 'utf8').digest('hex');
}

/** A credencial da loja no cofre (a mesma conta da leitura das vendas), na transação de quem chama; nula sem o segredo. */
export async function credencialNoCofre(
  tx: Tx,
  vault: VaultService,
  config: AppConfig,
  conta: { external_id: string; credential_secret_id: string | null; ligacao_secret_id: string | null },
): Promise<CredencialDaLoja | null> {
  const segredo = conta.credential_secret_id ? await vault.readSecret(tx, conta.credential_secret_id) : null;
  if (!segredo) return null;
  const ligacao = config.produtos.regemPelaLigacao && conta.ligacao_secret_id ? await vault.readSecret(tx, conta.ligacao_secret_id) : null;
  return credencialDaLoja(JSON.parse(segredo) as CredencialGuardada, conta.external_id, ligacao, config.produtos.regemPelaLigacao);
}

/** A espera da tentativa `n` (de 1 em diante) de uma falha passageira, em minutos. */
export const esperaDoEnvio = (n: number): number => ESPERAS_DO_ENVIO_MIN[Math.min(Math.max(n, 1), ESPERAS_DO_ENVIO_MIN.length) - 1]!;

type Decisao =
  | { seguir: false; situacao: VezDoResumo['situacao'] }
  | { seguir: true; alvo: AlvoDoResumo; fuso: string; hoje: string; semana: Periodo | null; dia: Periodo | null };

@Injectable()
export class ResumoMisterRotina {
  private readonly logger = new Logger('resumo-mister');

  constructor(
    @Inject(DATABASE) private readonly database: Database | null,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly vault: VaultService,
    private readonly flags: FlagService,
    private readonly leitura: LeituraDoResumoMister,
    private readonly conteudo: ConteudoService,
  ) {}

  // ---------------------------------------------------------------- abrir

  /** Abre a vez das lojas do Regem conectadas e ainda sem a linha, e limpa da fila o que acabou há mais de 90 dias. */
  async abrir(porPagina = 500, agora = new Date(), scope: JobScope = {}): Promise<number> {
    if (!this.database) return 0;
    const ref = sql`${agora.toISOString()}::timestamptz`;
    return withSystem(this.database.db, async (tx) => {
      const r = await tx.execute<{ connected_account_id: string }>(sql`
        insert into liame.marketing_summary_turn (connected_account_id, tenant_id, brand_id, next_at, created_at, updated_at)
        select a.id, a.tenant_id, a.brand_id, ${ref}, ${ref}, ${ref}
          from liame.connected_account a
          join liame.brand b on b.id = a.brand_id and b.archived_at is null
         where a.provider = 'regem' and a.brand_id is not null and ${contaConectada('a')}
           and not exists (select 1 from liame.marketing_summary_turn t where t.connected_account_id = a.id)
           ${tenantFilter(scope, sql`a.tenant_id`)}
         order by a.id
         limit ${porPagina}
        on conflict (connected_account_id) do nothing
        returning connected_account_id`);
      await tx.execute(sql`
        delete from liame.marketing_summary_dispatch d
         where d.id in (select x.id from liame.marketing_summary_dispatch x
                         where x.status <> 'pendente' and x.updated_at < ${ref} - make_interval(days => ${DIAS_NA_FILA})
                           ${tenantFilter(scope, sql`x.tenant_id`)}
                         order by x.updated_at limit 500)`);
      return r.rows.length;
    });
  }

  // ---------------------------------------------------------------- a vez de cada loja

  /** As lojas cuja vez chegou, a mais atrasada primeiro (SKIP LOCKED na própria linha, V35; a ordem pelo `vezNaFila`, V127). */
  async executarLote(limite = 5, scope: JobScope = {}, agora?: Date): Promise<VezDoResumo[]> {
    if (!this.database) return [];
    const database = this.database;
    const quando = agora ?? new Date();
    const ref = sql`${quando.toISOString()}::timestamptz`;
    const reservadas = await withSystem(database.db, async (tx) =>
      (
        await tx.execute<Reservada>(sql`
          with devidas as materialized (
            select t.connected_account_id, ${vezNaFila(sql`t.next_at`)} as vez
              from liame.marketing_summary_turn t
             where t.next_at <= ${ref} ${tenantFilter(scope, sql`t.tenant_id`)}
             order by t.next_at, t.connected_account_id
             limit ${limite}
             for update of t skip locked
          )
          update liame.marketing_summary_turn t
             set next_at = ${ref} + ${RESERVA_DA_VEZ}::interval, updated_at = ${ref}
            from devidas x
           where t.connected_account_id = x.connected_account_id
          returning t.connected_account_id as id, t.tenant_id, x.vez`)
      ).rows,
    );
    const vezes: VezDoResumo[] = [];
    for (const l of naOrdemDaFila(reservadas)) {
      try {
        vezes.push(await this.vez(l.tenant_id, l.id, quando));
      } catch (err) {
        // A falha fora do previsto não segura as outras lojas: conta a tentativa e espera mais (LIC-001, V106).
        this.logger.error(`resumo da loja ${l.id}: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
        try {
          await naTransacaoDaEmpresa(database, { tenantId: l.tenant_id, userId: null }, () => this.vezFalhou(l.id, quando));
        } catch (err2) {
          this.logger.error(`resumo da loja ${l.id}: não foi possível registrar a falha: ${err2 instanceof Error ? err2.message : String(err2)}`);
        }
        vezes.push({ contaId: l.id, tenantId: l.tenant_id, situacao: 'falhou' });
      }
    }
    return vezes;
  }

  /** A vez de uma loja: decide (na transação da empresa), lê as datas (a rota delas, com o Pulso) e gera a fila. */
  async vez(tenantId: string, contaId: string, agora: Date): Promise<VezDoResumo> {
    const database = this.database!;
    const quem = { tenantId, userId: null };
    const d = await naTransacaoDaEmpresa(database, quem, () => this.decidir(tenantId, contaId, agora));
    if (!d.seguir) return { contaId, tenantId, situacao: d.situacao };
    let datas: ContentDatesResponse | null = null;
    if (d.semana) {
      try {
        // A mesma rota da tela do plano: o banco numa transação dela (sem pessoa: a rotina), o Pulso depois, sem transação aberta.
        const quemLe = { tenantId, userId: null, permissions: leitorDoResumo(tenantId).permissions };
        datas = await this.conteudo.datas(quemLe, { brand_id: d.alvo.brandId, from: d.hoje, to: somarDias(d.hoje, 13) }, agora);
      } catch (err) {
        this.logger.warn(`resumo da loja ${contaId}: as datas não vieram (${err instanceof Error ? err.message : String(err)}); o bloco G fica de fora`);
      }
    }
    const gerados = await naTransacaoDaEmpresa(database, quem, () => this.gerar(d, datas, agora));
    return { contaId, tenantId, situacao: 'feito', gerados };
  }

  private async esperar(contaId: string, agora: Date, horas: number, situacao: VezDoResumo['situacao']): Promise<Decisao> {
    await currentTx().execute(sql`
      update liame.marketing_summary_turn
         set next_at = ${agora.toISOString()}::timestamptz + make_interval(mins => ${Math.round(horas * 60)}), attempts = 0, last_error = null,
             last_state = ${situacao}, checked_at = ${agora.toISOString()}::timestamptz, updated_at = ${agora.toISOString()}::timestamptz
       where connected_account_id = ${contaId}`);
    return { seguir: false, situacao };
  }

  private credencial(conta: { external_id: string; credential_secret_id: string | null; ligacao_secret_id: string | null }): Promise<CredencialDaLoja | null> {
    return credencialNoCofre(currentTx(), this.vault, this.config, conta);
  }

  /** A ligação da loja com a permissão do resumo (só pela ligação: o Regem não a dá ao `rgm_it_`). */
  private comPermissao(c: CredencialDaLoja | null): c is CredencialDaLoja & { via: 'ligacao' } {
    return c !== null && c.via === 'ligacao' && c.escopos.includes(ESCOPO_DO_RESUMO);
  }

  private async funcoesLigadas(tenantId: string, brandId: string): Promise<boolean> {
    const ctx = this.flags.context({ tenantId, brandId });
    return (await this.flags.isEnabled(FLAG_DO_RESUMO_MISTER, ctx)) && (await this.flags.isEnabled(FLAG_DO_PLANO_DE_CONTEUDO, ctx));
  }

  /** Decide a vez, com a linha travada: a loja, as funções, a loja de referência, a permissão, a parada e o que está devido. */
  private async decidir(tenantId: string, contaId: string, agora: Date): Promise<Decisao> {
    const tx = currentTx();
    const vez = (
      await tx.execute<{ paused_at: Date | string | null; paused_credential: string | null }>(sql`
        select paused_at, paused_credential from liame.marketing_summary_turn where connected_account_id = ${contaId} for update`)
    ).rows[0];
    if (!vez) return { seguir: false, situacao: 'sem_conta' };
    const conta = (
      await tx.execute<{ brand_id: string | null; external_id: string; credential_secret_id: string | null; ligacao_secret_id: string | null; conectada: boolean }>(sql`
        select a.brand_id, a.external_id, a.credential_secret_id, a.ligacao_secret_id, ${contaConectada('a')} as conectada
          from liame.connected_account a
          join liame.brand b on b.id = a.brand_id and b.archived_at is null
         where a.id = ${contaId} and a.provider = 'regem'`)
    ).rows[0];
    if (!conta?.brand_id || !conta.conectada) return this.esperar(contaId, agora, HORAS_DE_ESPERA_SEM_PERMISSAO, 'sem_conta');
    const brandId = conta.brand_id;
    if (!(await this.funcoesLigadas(tenantId, brandId))) return this.esperar(contaId, agora, HORAS_DE_ESPERA_SEM_FUNCAO, 'desligada');
    // A loja de referência da marca: a primeira loja do Regem conectada (os números do plano e do Instagram são da marca).
    const referencia = (
      await tx.execute<{ id: string }>(sql`
        select a.id from liame.connected_account a
         where a.brand_id = ${brandId} and a.provider = 'regem' and ${contaConectada('a')}
         order by a.created_at, a.id limit 1`)
    ).rows[0];
    if (referencia?.id !== contaId) return this.esperar(contaId, agora, HORAS_DE_ESPERA_SEM_PERMISSAO, 'outra_loja_da_marca');
    const credencial = await this.credencial(conta);
    if (!this.comPermissao(credencial)) return this.esperar(contaId, agora, HORAS_DE_ESPERA_SEM_PERMISSAO, 'sem_permissao');
    if (vez.paused_at) {
      const desde = new Date(vez.paused_at).getTime();
      const mudou = vez.paused_credential !== resumoDaCredencial(credencial);
      if (!mudou && desde > agora.getTime() - HORAS_DA_PARADA * 3_600_000) {
        return this.esperar(contaId, agora, Math.max(0.25, (desde + HORAS_DA_PARADA * 3_600_000 - agora.getTime()) / 3_600_000), 'parada');
      }
      // A permissão pode ter voltado: tira a parada e devolve à fila o que ficou parado por ela (o que ainda vale).
      await tx.execute(sql`update liame.marketing_summary_turn set paused_at = null, paused_credential = null where connected_account_id = ${contaId}`);
      await tx.execute(sql`
        update liame.marketing_summary_dispatch
           set status = 'pendente', next_at = ${agora.toISOString()}::timestamptz, attempts = 0, last_error = null, updated_at = ${agora.toISOString()}::timestamptz
         where connected_account_id = ${contaId} and status = 'sem_permissao'
           and generated_at > ${agora.toISOString()}::timestamptz - make_interval(days => ${DIAS_ATE_VENCER})`);
    }
    const fuso = await this.leitura.fusoDaMarca(brandId);
    const devidos = resumosDevidos(agora, fuso);
    const ja = (
      await tx.execute<{ kind: string; reference: string }>(sql`
        select kind, reference from liame.marketing_summary_dispatch
         where connected_account_id = ${contaId}
           and ((kind = 'semana' and reference = ${devidos.semana?.de ?? ''}) or (kind = 'dia' and reference = ${devidos.dia?.ate ?? ''}))`)
    ).rows;
    const feito = (kind: string, ref: string | undefined) => ja.some((x) => x.kind === kind && x.reference === ref);
    return {
      seguir: true,
      alvo: { tenantId, brandId, contaId, appUrl: this.config.appUrl },
      fuso,
      hoje: diaNoFuso(agora, fuso),
      semana: devidos.semana && !feito('semana', devidos.semana.de) ? devidos.semana : null,
      dia: devidos.dia && !feito('dia', devidos.dia.ate) ? devidos.dia : null,
    };
  }

  /** Gera o que está devido (o resumo da semana, o do dia) e os avisos que abriram, mudaram ou fecharam. */
  private async gerar(d: Extract<Decisao, { seguir: true }>, datas: ContentDatesResponse | null, agora: Date): Promise<number> {
    const tx = currentTx();
    const { alvo } = d;
    const quando = agora.toISOString();
    const guardados = (
      await tx.execute<{ reference: string; notice_state: string; notice_since: Date | string; notice_hash: string | null }>(sql`
        select reference, notice_state, notice_since, notice_hash from liame.marketing_summary_dispatch
         where connected_account_id = ${alvo.contaId} and kind = 'aviso' for update`)
    ).rows;
    const porChave = new Map(guardados.map((g) => [g.reference, g]));
    // B5 da AG0: o plano acabando que volta depois de fechado (o próximo plano recusado ou que falhou) vai com a referência do
    // episódio seguinte — o Regem não reabre a que já fechou. Os outros avisos: a própria chave.
    const referenciaDe = (a: AvisoAberto) => referenciaDoAviso(a, guardados);
    const desdeDe = (a: AvisoAberto) => {
      const g = porChave.get(referenciaDe(a));
      return g && g.notice_state === 'aberto' ? new Date(g.notice_since).toISOString() : quando;
    };
    let gerados = 0;
    let avisos: AvisoAberto[] | null = null;
    const inserir = async (tipo: 'semana' | 'dia', periodo: Periodo) => {
      const lido = await this.leitura.blocos(alvo, tipo, periodo, agora, tipo === 'semana' ? datas : null);
      avisos = lido.avisos;
      const corpo = corpoDoResumo(tipo, periodo, agora, { ...lido.blocos, avisos: { itens: lido.avisos.map((a) => avisoNoRegem(a, desdeDe(a), null)) } });
      const r = await tx.execute(sql`
        insert into liame.marketing_summary_dispatch (id, tenant_id, brand_id, connected_account_id, kind, reference, period_from, period_to, generated_at,
                                                      body, body_hash, missing, status, next_at, created_at, updated_at)
        values (${uuidv7()}, ${alvo.tenantId}, ${alvo.brandId}, ${alvo.contaId}, ${tipo}, ${corpo.referencia}, ${periodo.de}::date, ${periodo.ate}::date, ${quando}::timestamptz,
                ${JSON.stringify(corpo)}::jsonb, ${resumoDoCorpo(corpo)}, ${JSON.stringify(lido.faltam)}::jsonb, 'pendente', ${quando}::timestamptz, ${quando}::timestamptz, ${quando}::timestamptz)
        on conflict (connected_account_id, kind, reference) do nothing`);
      gerados += r.rowCount ?? 0;
    };
    if (d.semana) await inserir('semana', d.semana);
    if (d.dia) await inserir('dia', d.dia);

    // Os avisos na hora: o que abriu ou mudou vai aberto; o que estava aberto e sumiu vai fechado (a mesma chave).
    const abertos: AvisoAberto[] = avisos ?? (await this.leitura.avisos(alvo, agora));
    const vistos = new Set<string>();
    const gravarAviso = async (chave: string, corpo: ResumoMarketingRegem, estado: 'aberto' | 'fechado', desde: string, hash: string) => {
      await tx.execute(sql`
        insert into liame.marketing_summary_dispatch (id, tenant_id, brand_id, connected_account_id, kind, reference, generated_at, body, body_hash,
                                                      notice_state, notice_since, notice_hash, status, next_at, created_at, updated_at)
        values (${uuidv7()}, ${alvo.tenantId}, ${alvo.brandId}, ${alvo.contaId}, 'aviso', ${chave}, ${quando}::timestamptz, ${JSON.stringify(corpo)}::jsonb, ${resumoDoCorpo(corpo)},
                ${estado}, ${desde}::timestamptz, ${hash}, 'pendente', ${quando}::timestamptz, ${quando}::timestamptz, ${quando}::timestamptz)
        on conflict (connected_account_id, kind, reference) do update
           set generated_at = excluded.generated_at, body = excluded.body, body_hash = excluded.body_hash, notice_state = excluded.notice_state,
               notice_since = excluded.notice_since, notice_hash = excluded.notice_hash, status = 'pendente', attempts = 0, next_at = excluded.next_at,
               last_error = null, error_detail = null, updated_at = excluded.updated_at`);
      gerados++;
    };
    for (const a of abertos) {
      const referencia = referenciaDe(a);
      vistos.add(referencia);
      const g = porChave.get(referencia);
      const hash = resumoDoAviso(a);
      if (g && g.notice_state === 'aberto' && g.notice_hash === hash) continue;
      const desde = desdeDe(a);
      await gravarAviso(referencia, corpoDoAviso(referencia, agora, avisoNoRegem(a, desde, null)), 'aberto', desde, hash);
    }
    for (const g of guardados) {
      if (g.notice_state !== 'aberto' || vistos.has(g.reference)) continue;
      const anterior = (
        await tx.execute<{ aviso: ResumoMarketingRegem['aviso'] }>(sql`
          select body->'aviso' as aviso from liame.marketing_summary_dispatch where connected_account_id = ${alvo.contaId} and kind = 'aviso' and reference = ${g.reference}`)
      ).rows[0]?.aviso;
      if (!anterior) continue;
      const desde = new Date(g.notice_since).toISOString();
      const corpo = corpoDoAviso(g.reference, agora, { ...anterior, situacao: 'fechado', desde, ate: quando });
      await gravarAviso(g.reference, corpo, 'fechado', desde, g.notice_hash ?? resumoDoCorpo(anterior));
    }
    await tx.execute(sql`
      update liame.marketing_summary_turn
         set next_at = ${quando}::timestamptz + make_interval(mins => ${MINUTOS_ENTRE_AS_VOLTAS}), attempts = 0, last_error = null, last_state = 'feito',
             checked_at = ${quando}::timestamptz, updated_at = ${quando}::timestamptz
       where connected_account_id = ${alvo.contaId}`);
    return gerados;
  }

  /** A falha fora do previsto da vez: conta a tentativa e espera 15 minutos, 1 hora e, depois, 3 horas de cada vez. */
  private async vezFalhou(contaId: string, agora: Date): Promise<void> {
    const tx = currentTx();
    const atual = (await tx.execute<{ attempts: number }>(sql`select attempts from liame.marketing_summary_turn where connected_account_id = ${contaId} for update`)).rows[0];
    if (!atual) return;
    const tentativa = Math.min(1000, Number(atual.attempts) + 1);
    const espera = [15, 60, 180][Math.min(tentativa, 3) - 1]!;
    await tx.execute(sql`
      update liame.marketing_summary_turn
         set attempts = ${tentativa}, last_error = 'erro', last_state = 'falhou', next_at = ${agora.toISOString()}::timestamptz + make_interval(mins => ${espera}),
             updated_at = ${agora.toISOString()}::timestamptz
       where connected_account_id = ${contaId}`);
  }

  // ---------------------------------------------------------------- o envio

  /** Os envios cuja vez chegou (SKIP LOCKED na própria linha, a reserva de 10 minutos), cada um na transação da empresa. */
  async enviarLote(limite = 10, scope: JobScope = {}, agora?: Date): Promise<EnvioDoResumo[]> {
    if (!this.database) return [];
    const database = this.database;
    const quando = agora ?? new Date();
    const ref = sql`${quando.toISOString()}::timestamptz`;
    const reservados = await withSystem(database.db, async (tx) =>
      (
        await tx.execute<Reservada>(sql`
          with devidas as materialized (
            select d.id, ${vezNaFila(sql`d.next_at`)} as vez
              from liame.marketing_summary_dispatch d
             where d.status = 'pendente' and d.next_at <= ${ref} ${tenantFilter(scope, sql`d.tenant_id`)}
             order by d.next_at, d.id
             limit ${limite}
             for update of d skip locked
          )
          update liame.marketing_summary_dispatch d
             set next_at = ${ref} + ${RESERVA_DO_ENVIO}::interval, updated_at = ${ref}
            from devidas x
           where d.id = x.id
          returning d.id, d.tenant_id, x.vez`)
      ).rows,
    );
    const envios: EnvioDoResumo[] = [];
    for (const l of naOrdemDaFila(reservados)) {
      try {
        envios.push(await this.enviar(l.tenant_id, l.id, quando));
      } catch (err) {
        this.logger.error(`envio do resumo ${l.id}: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
        envios.push({ id: l.id, situacao: 'falhou' });
      }
    }
    return envios;
  }

  /**
   * Um envio: confere (na transação da empresa) a função, a validade, a loja, a permissão e o corpo; manda sem transação
   * aberta; grava a resposta só se o corpo da linha ainda é o que saiu (o aviso que mudou no meio volta para a fila com o
   * corpo novo).
   */
  async enviar(tenantId: string, id: string, agora: Date): Promise<EnvioDoResumo> {
    const database = this.database!;
    const quem = { tenantId, userId: null };
    const quando = agora.toISOString();
    type Preparado =
      | { pronto: false; resultado: EnvioDoResumo }
      | { pronto: true; corpo: ResumoMarketingRegem; hash: string; contaId: string; externo: string; credencial: CredencialDaLoja; tentativas: number };
    const preparado: Preparado = await naTransacaoDaEmpresa(database, quem, async () => {
      const tx = currentTx();
      const l = (
        await tx.execute<{
          brand_id: string;
          connected_account_id: string;
          body: ResumoMarketingRegem;
          body_hash: string;
          generated_at: Date | string;
          attempts: number;
          external_id: string;
          credential_secret_id: string | null;
          ligacao_secret_id: string | null;
          conectada: boolean;
        }>(sql`
          select d.brand_id, d.connected_account_id, d.body, d.body_hash, d.generated_at, d.attempts,
                 a.external_id, a.credential_secret_id, a.ligacao_secret_id, ${contaConectada('a')} as conectada
            from liame.marketing_summary_dispatch d
            join liame.connected_account a on a.id = d.connected_account_id
           where d.id = ${id} and d.status = 'pendente'
           for update of d`)
      ).rows[0];
      if (!l) return { pronto: false, resultado: { id, situacao: 'esperando' } };
      const final = async (situacao: 'sem_permissao' | 'sem_acesso' | 'recusado' | 'vencido', erro: string, frase: string | null = null): Promise<Preparado> => {
        await tx.execute(sql`
          update liame.marketing_summary_dispatch
             set status = ${situacao}, next_at = null, last_error = ${erro}, error_detail = ${frase}, updated_at = ${quando}::timestamptz
           where id = ${id}`);
        return { pronto: false, resultado: { id, situacao } };
      };
      if (new Date(l.generated_at).getTime() < agora.getTime() - DIAS_ATE_VENCER * 86_400_000) return final('vencido', 'velho_demais');
      if (!(await this.funcoesLigadas(tenantId, l.brand_id))) {
        // Nada sai com a função desligada: o envio espera, sem gastar tentativa.
        await tx.execute(sql`
          update liame.marketing_summary_dispatch
             set next_at = ${quando}::timestamptz + make_interval(hours => ${HORAS_DE_ESPERA_SEM_FUNCAO}), last_error = 'funcao_desligada', updated_at = ${quando}::timestamptz
           where id = ${id}`);
        return { pronto: false, resultado: { id, situacao: 'desligada' } };
      }
      if (!l.conectada) return final('sem_acesso', 'loja_desconectada');
      const credencial = await this.credencial(l);
      if (!credencial) return final('sem_acesso', 'sem_credencial');
      if (!this.comPermissao(credencial)) return final('sem_permissao', 'sem_a_permissao');
      // O corpo conferido pelo formato do Regem antes de sair: o que ele recusaria é defeito do Liame.
      const problemas = problemasDoCorpo(l.body, new URL(this.config.appUrl).origin);
      if (problemas.length) {
        this.logger.error(`resumo ${id}: o corpo não segue o formato do Regem (${problemas.join('; ')})`);
        return final('recusado', 'corpo_fora_do_formato', problemas.join('; ').slice(0, 500));
      }
      return { pronto: true, corpo: l.body, hash: l.body_hash, contaId: l.connected_account_id, externo: l.external_id, credencial, tentativas: Number(l.attempts) };
    });
    if (!preparado.pronto) return preparado.resultado;

    const ctx = {
      cliente: new ClienteConector(database.db, { enderecos: enderecosDasPlataformas(this.config.plataformas, this.config.produtos), tentativas: 1 }),
      apiUrl: this.config.produtos.regemApiUrl,
    };
    let resultado: { tipo: 'ok'; situacao: 'gravado' | 'ignorado'; regemId: string; recebido: string | null } | { tipo: 'erro'; err: unknown };
    try {
      const r = await comAcessoDaLoja(preparado.credencial, this.config, preparado.externo, [ESCOPO_DO_RESUMO], (a) => enviarResumoAoRegem(ctx, a, preparado.corpo));
      if (r.tipo !== preparado.corpo.tipo || r.referencia !== preparado.corpo.referencia) {
        resultado = { tipo: 'erro', err: new ErroConector('definitivo', 'regem', 'a resposta é de outro resumo', 200, null, 'resposta_de_outro_resumo') };
      } else {
        const recebido = Date.parse(r.recebido_em);
        resultado = { tipo: 'ok', situacao: r.situacao, regemId: r.id, recebido: Number.isFinite(recebido) ? new Date(recebido).toISOString() : null };
      }
    } catch (err) {
      resultado = { tipo: 'erro', err };
    }

    return naTransacaoDaEmpresa(database, quem, async () => {
      const tx = currentTx();
      // Só grava se a linha ainda é a do corpo que saiu (o aviso que mudou no meio segue pendente, com o corpo novo).
      const daLinha = sql`id = ${id} and status = 'pendente' and body_hash = ${preparado.hash}`;
      if (resultado.tipo === 'ok') {
        await tx.execute(sql`
          update liame.marketing_summary_dispatch
             set status = ${resultado.situacao}, next_at = null, sent_at = ${quando}::timestamptz, regem_id = ${resultado.regemId.slice(0, 100)},
                 regem_received_at = ${resultado.recebido}::timestamptz, last_error = null, error_detail = null, attempts = attempts + 1, updated_at = ${quando}::timestamptz
           where ${daLinha}`);
        return { id, situacao: resultado.situacao };
      }
      const err = resultado.err;
      if (!(err instanceof ErroConector)) throw err;
      const final = async (situacao: 'sem_permissao' | 'sem_acesso' | 'recusado', erro: string, frase: string | null): Promise<EnvioDoResumo> => {
        await tx.execute(sql`
          update liame.marketing_summary_dispatch
             set status = ${situacao}, next_at = null, last_error = ${erro}, error_detail = ${frase}, attempts = attempts + 1, updated_at = ${quando}::timestamptz
           where ${daLinha}`);
        return { id, situacao };
      };
      const codigo = (err.codigoProvider ?? '').toLowerCase();
      // O 403: a loja não liberou ou tirou a permissão (D-PC-48). Para a loja, sem alarde, até a credencial mudar.
      if (err.tipo === 'permissao') {
        this.logger.log(`resumo ${id}: o Regem recusou a permissão da loja (${codigo || err.status}); a loja fica parada até liberar de novo`);
        await tx.execute(sql`
          update liame.marketing_summary_turn
             set paused_at = ${quando}::timestamptz, paused_credential = ${resumoDaCredencial(preparado.credencial)}, last_state = 'parada', updated_at = ${quando}::timestamptz
           where connected_account_id = ${preparado.contaId}`);
        await tx.execute(sql`
          update liame.marketing_summary_dispatch
             set status = 'sem_permissao', next_at = null, last_error = 'permissao_retirada', updated_at = ${quando}::timestamptz
           where connected_account_id = ${preparado.contaId} and status = 'pendente' and id <> ${id}`);
        return final('sem_permissao', 'permissao_retirada', null);
      }
      // A ligação recusada é da loja (ERR-149: só `ligacao-invalida`); o token do DMS ID recusado é passageiro.
      if (err.tipo === 'autenticacao' && recusaDaLoja(preparado.credencial, err)) return final('sem_acesso', 'ligacao_recusada', null);
      // O 404: a rota ainda não está no Regem (a PC11a não subiu): espera mais, sem dar o envio por perdido.
      if (err.status === 404) {
        await tx.execute(sql`
          update liame.marketing_summary_dispatch
             set next_at = ${quando}::timestamptz + make_interval(hours => ${HORAS_DE_ESPERA_SEM_ROTA}), last_error = 'rota_ausente', attempts = attempts + 1, updated_at = ${quando}::timestamptz
           where ${daLinha}`);
        return { id, situacao: 'esperando' };
      }
      // A recusa do formato, do tamanho ou do conflito (409, 413, 422) é defeito do Liame: fica visível para a distribuição.
      if (err.tipo === 'definitivo') {
        this.logger.error(`resumo ${id}: o Regem recusou (${err.status ?? 'sem status'} ${codigo || 'sem código'}): ${err.message}`);
        const erro = /^[a-z][a-z_-]{1,59}$/.test(codigo) ? codigo : `http_${err.status ?? 'sem_status'}`;
        return final('recusado', erro, err.message.slice(0, 500) || null);
      }
      // A falha passageira (fora do ar, limite, disjuntor, o token do DMS ID): conta a tentativa e espera mais.
      const tentativa = Math.min(1000, preparado.tentativas + 1);
      const esperaMin = Math.max(esperaDoEnvio(tentativa), err.esperarMs ? Math.ceil(err.esperarMs / 60_000) : 0);
      this.logger.warn(`resumo ${id}: o Regem não recebeu agora (${err.tipo}${codigo ? `:${codigo}` : ''}); de novo em ${esperaMin} min`);
      await tx.execute(sql`
        update liame.marketing_summary_dispatch
           set next_at = ${quando}::timestamptz + make_interval(mins => ${esperaMin}), last_error = ${err.tipo === 'autenticacao' ? 'token_do_dms_id' : err.tipo},
               attempts = ${tentativa}, updated_at = ${quando}::timestamptz
         where ${daLinha}`);
      return { id, situacao: 'esperando' };
    });
  }
}
