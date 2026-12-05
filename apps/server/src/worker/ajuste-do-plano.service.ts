import { type Database, uuidv7, withSystem } from '@liame/database';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { naTransacaoDaEmpresa } from '../ai/na-empresa.js';
import { HORA_DO_AJUSTE, hashDoAjuste, proporAjuste, SEMANAS_DA_HORA, segundaSeguinte } from '../conteudo/ajuste.js';
import { FUSO_DO_PLANO, lerItensDoAjuste, lerPlanoParaOAjuste, medidasDaMarca } from '../conteudo/ajuste-leitura.js';
import { FLAG_DO_PLANO_DE_CONTEUDO } from '../conteudo/conteudo.service.js';
import { criacaoLigada } from '../conteudo/criacao-ia.js';
import { diaNoFuso, FLAG_DO_VIDEO_MONTADO, instanteLocal, segundaDaSemana, somarDias } from '../conteudo/pecas.js';
import { currentTx } from '../context/request-context.js';
import { DATABASE } from '../database/database.module.js';
import { FlagService } from '../flags/flag.service.js';
import { type JobScope, tenantFilter } from './outbox-publisher.js';

// O ajuste da semana do plano de conteúdo (PC8, parte 1; `plano-conteudo.md` §7.5; D-PC-28; migration 0177). Fica na
// pasta do worker porque varre e expira em escopo de sistema (regra `liame-escopo-sistema`); as regras são puras
// (`conteudo/ajuste.ts`). De 10 em 10 minutos:
//   - expira o ajuste proposto que ninguém respondeu até a segunda seguinte às 9h, ou cujo plano saiu de `aprovado` (o
//     plano segue como está);
//   - toda segunda às 9h, no fuso da loja, para cada plano aprovado (com a função `plano_conteudo` ligada) antes dessa
//     hora e que ainda não acabou, propõe o ajuste da semana: as regras do "o que mudar" sobre as medidas da marca e as
//     mudanças nos itens das semanas cujo lote ainda não abriu. Um por plano e segunda (o índice único); sem mudança, fica
//     o registro `sem_mudanca`, com a nota de cada regra (a vez não volta: V106).
// Nada é publicado nem gasto; o ajuste só muda o plano com a aprovação de uma pessoa (a rota).

export type VezDoAjuste = { planId: string; situacao: 'proposto' | 'sem_mudanca' | 'nada' };

@Injectable()
export class AjusteDoPlanoRotina {
  private readonly logger = new Logger('ajuste-do-plano');

  constructor(
    @Inject(DATABASE) private readonly database: Database | null,
    private readonly flags: FlagService,
  ) {}

  /** Uma volta: expira os vencidos e propõe o ajuste dos planos cuja segunda às 9h chegou. Devolve quantos nasceram. */
  async executar(planosPorPagina = 200, agora = new Date(), scope: JobScope = {}): Promise<number> {
    if (!this.database) return 0;
    await this.expirar(agora, scope);
    return (await this.propor(planosPorPagina, agora, scope)).filter((v) => v.situacao !== 'nada').length;
  }

  /** Expira o ajuste proposto vencido (a segunda seguinte às 9h) ou cujo plano saiu de `aprovado`. */
  async expirar(agora = new Date(), scope: JobScope = {}): Promise<number> {
    if (!this.database) return 0;
    const ref = sql`${agora.toISOString()}::timestamptz`;
    return withSystem(this.database.db, async (tx) => {
      const r = await tx.execute<{ id: string }>(sql`
        update liame.content_plan_adjustment a
           set status = 'expirado', updated_at = ${ref}
          from liame.content_plan p
         where p.id = a.plan_id and a.status = 'proposto' and (a.expires_at <= ${ref} or p.status <> 'aprovado') ${tenantFilter(scope, sql`a.tenant_id`)}
        returning a.id`);
      return r.rows.length;
    });
  }

  /**
   * Os planos aprovados cuja segunda às 9h (no fuso da loja) chegou, aprovados antes dela, que ainda não acabaram e não
   * têm o ajuste desta segunda, em páginas; cada um na transação da empresa.
   */
  async propor(planosPorPagina = 200, agora = new Date(), scope: JobScope = {}): Promise<VezDoAjuste[]> {
    const database = this.database;
    if (!database) return [];
    const ref = sql`${agora.toISOString()}::timestamptz`;
    type Plano = { tenant_id: string; plan_id: string };
    const vezes: VezDoAjuste[] = [];
    let depoisDe: Plano | null = null;
    for (;;) {
      const cursor: Plano | null = depoisDe;
      const planos: Plano[] = await withSystem(database.db, async (tx): Promise<Plano[]> =>
        (
          await tx.execute<Plano>(sql`
            with planos as (
              select p.tenant_id, p.id, p.approved_at, p.to_day, ${FUSO_DO_PLANO} as fuso
                from liame.content_plan p
               where p.status = 'aprovado' and p.approved_at is not null
                 ${cursor ? sql`and (p.tenant_id, p.id) > (${cursor.tenant_id}::uuid, ${cursor.plan_id}::uuid)` : sql``}
                 ${tenantFilter(scope, sql`p.tenant_id`)}
            ), segundas as (
              select x.*, date_trunc('week', ${ref} at time zone x.fuso) as segunda from planos x
            )
            select s.tenant_id, s.id as plan_id
              from segundas s
             where ((s.segunda + interval '9 hours') at time zone s.fuso) <= ${ref}
               and s.approved_at < ((s.segunda + interval '9 hours') at time zone s.fuso)
               and s.to_day >= s.segunda::date
               and not exists (select 1 from liame.content_plan_adjustment a where a.plan_id = s.id and a.week_start = s.segunda::date)
             order by s.tenant_id, s.id
             limit ${planosPorPagina}`)
        ).rows,
      );
      for (const p of planos) {
        try {
          vezes.push(await naTransacaoDaEmpresa(database, { tenantId: p.tenant_id, userId: null }, () => this.proporDoPlano(p.plan_id, agora)));
        } catch (err) {
          // Um plano que falha não segura os outros; a próxima volta tenta de novo (LIC-001).
          this.logger.error(`ajuste do plano ${p.plan_id}: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
        }
      }
      if (planos.length < planosPorPagina) return vezes;
      depoisDe = planos[planos.length - 1]!;
    }
  }

  /** O ajuste da segunda de agora para um plano, na transação da empresa (o plano travado: a aprovação não cruza). */
  private async proporDoPlano(planId: string, agora: Date): Promise<VezDoAjuste> {
    const tx = currentTx();
    const plano = await lerPlanoParaOAjuste(planId, true);
    if (!plano || plano.status !== 'aprovado' || !plano.approvedAt) return { planId, situacao: 'nada' };
    if (!(await this.flags.isEnabled(FLAG_DO_PLANO_DE_CONTEUDO, this.flags.context({ tenantId: plano.tenantId, brandId: plano.brandId })))) return { planId, situacao: 'nada' };
    const hoje = diaNoFuso(agora, plano.fuso);
    const semana = segundaDaSemana(hoje);
    const nove = instanteLocal(semana, HORA_DO_AJUSTE, plano.fuso);
    if (agora.getTime() < nove.getTime() || plano.approvedAt.getTime() >= nove.getTime() || plano.ate < semana) return { planId, situacao: 'nada' };
    const ja = await tx.execute<{ id: string }>(sql`select id from liame.content_plan_adjustment where plan_id = ${planId} and week_start = ${semana}::date`);
    if (ja.rows.length) return { planId, situacao: 'nada' };

    // A função `criacao_ia` (PC13): as peças nasceram com o calendário, então o ajuste muda também o item com a peça feita e
    // ainda não aprovada (refeita na aprovação do ajuste); o item com a peça aprovada fica como está.
    const refazerPecas = await criacaoLigada(this.flags, { tenantId: plano.tenantId }, plano.brandId);
    const lido = await lerItensDoAjuste(plano, { refazerPecas });
    const medidas = await medidasDaMarca(plano.brandId, somarDias(semana, -7 * SEMANAS_DA_HORA), somarDias(semana, -1));
    // A R8 (PC12): com o vídeo montado ligado, a foto serve ao Reels (a regra da peça e do calendário).
    const montagem = await this.flags.isEnabled(FLAG_DO_VIDEO_MONTADO, this.flags.context({ tenantId: plano.tenantId, brandId: plano.brandId }));
    const proposta = proporAjuste({ semana, hoje, plano: { de: plano.de, ate: plano.ate, mix: plano.mix }, ...lido, medidas, montagem, refazerPecas });
    const situacao = proposta.mudancas.length ? 'proposto' : 'sem_mudanca';
    const quando = agora.toISOString();
    // O proposto anterior (de uma segunda que ficou para trás) vence antes do novo: um esperando a pessoa por plano.
    await tx.execute(sql`update liame.content_plan_adjustment set status = 'expirado', updated_at = ${quando}::timestamptz where plan_id = ${planId} and status = 'proposto'`);
    const r = await tx.execute<{ id: string }>(sql`
      insert into liame.content_plan_adjustment (id, tenant_id, plan_id, week_start, status, weeks, changes, rules, basis, mix_before, mix_after, content_hash,
                                                 plan_hash_before, expires_at, created_at, updated_at)
      values (${uuidv7()}, ${plano.tenantId}, ${planId}, ${semana}::date, ${situacao}, ${JSON.stringify(proposta.semanas)}::jsonb, ${JSON.stringify(proposta.mudancas)}::jsonb,
              ${JSON.stringify(proposta.regras)}::jsonb, ${JSON.stringify(proposta.base)}::jsonb, ${JSON.stringify(plano.mix)}::jsonb, ${JSON.stringify(proposta.mixDepois)}::jsonb,
              ${hashDoAjuste(planId, semana, proposta.mudancas, proposta.mixDepois)}, ${plano.contentHash},
              ${instanteLocal(segundaSeguinte(semana), HORA_DO_AJUSTE, plano.fuso).toISOString()}::timestamptz, ${quando}::timestamptz, ${quando}::timestamptz)
      on conflict (plan_id, week_start) do nothing
      returning id`);
    if (!r.rows.length) return { planId, situacao: 'nada' };
    this.logger.log(`plano ${planId}: ajuste da semana de ${semana} ${situacao === 'proposto' ? `proposto com ${proposta.mudancas.length} mudança(s)` : 'sem mudança'}`);
    return { planId, situacao };
  }
}
