import { type Database, withSystem } from '@liame/database';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { type SQL, sql } from 'drizzle-orm';
import { DATABASE } from '../database/database.module.js';
import { FlagService } from '../flags/flag.service.js';
import { type JobScope, tenantFilter } from './outbox-publisher.js';
import { type AlvoDaTroca, type ItemDoPlanoDeConteudo, PlanoDeConteudoEstrategista, type ResultadoDaTrocaNoWorker, type ResultadoDoPlanoDeConteudo } from './plano-de-conteudo.service.js';

// A fila do plano de conteúdo (PC5, parte 2): reserva os planos `montando` com SKIP LOCKED na mesma linha que a reserva
// altera (V35), o que espera há mais tempo primeiro, e chama o Estrategista só na empresa com a flag `ia` ligada. Sem
// IA, sem rota ou sem o raio-x pronto, o plano volta para a fila sem contar tentativa; o calendário recusado conta, com
// espera crescente; na quinta, o plano falha com o motivo para a pessoa. A rotina também encerra o plano que ficou
// montando até o primeiro dia dele passar (nada fica parado para sempre). A geração está em `PlanoDeConteudoEstrategista`,
// parte por parte (a semana): a tentativa seguinte continua da parte que falhou, sem refazer as prontas.

/** O plano reservado volta para a fila depois disto se o worker cair no meio. */
const RESERVA = '30 minutes';
/** Depois de tantas recusas, o Estrategista desiste e o plano falha. */
export const TENTATIVAS_DO_PLANO = 5;
/** Quando volta o plano que não foi atendido por um motivo que não é falha do Estrategista. */
const VOLTA: Record<string, string> = {
  ia_desligada: '1 hour',
  desligada: '1 hour',
  travada: '1 hour',
  funcao_desligada: '6 hours',
  funcionario_desligado: '6 hours',
  'sem-rota': '6 hours',
  teto: '6 hours',
  primeira_leitura: '1 hour',
  'limite-usuario': '1 minute',
};

export const MENSAGEM_DAS_RECUSAS = 'O Estrategista não conseguiu montar um calendário que passe nas regras do Liame. Peça o plano de novo, com outro mix ou outro período.';
/** A última tentativa ficou sem resposta (o serviço de IA fora do ar, ou uma falha nossa no meio): o pedido não tem culpa. */
export const MENSAGEM_DA_IA_FORA = 'O Estrategista ficou sem resposta nas tentativas, por uma falha passageira. Peça o plano de novo daqui a algumas horas; o mesmo pedido pode ser usado.';
export const MENSAGEM_DO_PRAZO = 'O período do plano começou antes de o calendário ficar pronto. Peça o plano de novo, com outro período.';

/** A frase do plano que falhou na última tentativa, pelo motivo dela: a recusa das regras e a falta de resposta dizem coisas diferentes. */
export const mensagemDaUltimaTentativa = (motivo: string): string => (motivo === 'indisponivel' || motivo === 'erro' ? MENSAGEM_DA_IA_FORA : MENSAGEM_DAS_RECUSAS);

export type VezDoPlano = { id: string; tenantId: string; status: ResultadoDoPlanoDeConteudo['status'] | 'falhou'; motivo?: string };

export const MENSAGEM_DA_TROCA_RECUSADA = 'O Estrategista não achou alternativas que passem nas regras do Liame. Peça de novo.';
export const MENSAGEM_DA_TROCA_VENCIDA = 'O Estrategista não respondeu a tempo. Peça as alternativas de novo.';
export const MENSAGEM_DA_TROCA_SEM_IA = 'A inteligência artificial está desligada nesta empresa.';

export type VezDaTroca = { itemId: string; tenantId: string; status: ResultadoDaTrocaNoWorker['status'] | 'falhou'; motivo?: string };

@Injectable()
export class PlanoDeConteudoLoop {
  private readonly logger = new Logger('plano-de-conteudo');

  constructor(
    @Inject(DATABASE) private readonly database: Database | null,
    private readonly flags: FlagService,
    private readonly estrategista: PlanoDeConteudoEstrategista,
  ) {}

  async executarLote(limite = 2, scope: JobScope = {}, agora?: Date): Promise<VezDoPlano[]> {
    if (!this.database) return [];
    const ref = agora ? sql`${agora.toISOString()}::timestamptz` : sql`now()`;
    await this.encerrarOsParados(ref, scope);
    const reservados = await withSystem(this.database.db, async (tx) => {
      const r = await tx.execute<{ id: string; tenant_id: string; brand_id: string }>(sql`
        with devidos as materialized (
          select p.id
            from liame.content_plan p
           where p.status = 'montando' and p.attempts < ${TENTATIVAS_DO_PLANO}
             and (p.next_attempt_at is null or p.next_attempt_at <= ${ref})
             ${tenantFilter(scope, sql`p.tenant_id`)}
           order by coalesce(p.next_attempt_at, p.created_at), p.id
           limit ${limite}
           for update of p skip locked
        )
        update liame.content_plan p
           set next_attempt_at = ${ref} + ${RESERVA}::interval
          from devidos x
         where p.id = x.id
        returning p.id, p.tenant_id, p.brand_id`);
      return r.rows.map((p): ItemDoPlanoDeConteudo => ({ id: p.id, tenantId: p.tenant_id, brandId: p.brand_id }));
    });

    const vezes: VezDoPlano[] = [];
    for (const item of reservados) {
      const vez = { id: item.id, tenantId: item.tenantId };
      try {
        if (!(await this.flags.isEnabled('ia', this.flags.context({ tenantId: item.tenantId, brandId: item.brandId })))) {
          await this.devolver(item, 'ia_desligada', ref);
          vezes.push({ ...vez, status: 'sem_ia', motivo: 'ia_desligada' });
          continue;
        }
        const r = await this.estrategista.gerar(item, agora);
        if (r.status === 'sem_ia') await this.devolver(item, r.motivo, r.voltaEm ? sql`greatest(${ref}, ${r.voltaEm.toISOString()}::timestamptz)` : ref);
        else if (r.status === 'espera') await this.devolver(item, r.motivo, ref);
        else if (r.status === 'recusado') await this.falhou(item, r.motivo, ref, r.custo);
        else if (r.status === 'impossivel') await this.impossivel(item, r.motivo, r.mensagem, r.custo ?? 0);
        else if (r.status === 'proposto') this.logger.log(`plano ${item.id}: ${r.itens} itens propostos (${r.tirados} fora das regras)`);
        vezes.push({ ...vez, status: r.status, ...('motivo' in r ? { motivo: r.motivo } : {}) });
      } catch (err) {
        // Falha fora do previsto: conta como tentativa; se nem isso gravar, a reserva vence e o plano volta (LIC-001).
        this.logger.error(`plano ${item.id}: ${err instanceof Error ? err.message : String(err)}`);
        try {
          await this.falhou(item, 'erro', ref, 0);
        } catch (err2) {
          this.logger.error(`plano ${item.id}: não foi possível registrar a falha: ${err2 instanceof Error ? err2.message : String(err2)}`);
        }
        vezes.push({ ...vez, status: 'falhou' });
      }
    }
    return vezes;
  }

  /** O plano volta para a fila sem contar tentativa (IA desligada, sem rota, teto, a primeira leitura do Instagram). */
  private async devolver(item: ItemDoPlanoDeConteudo, motivo: string, base: SQL): Promise<void> {
    const volta = sql`${base} + ${VOLTA[motivo] ?? '1 hour'}::interval`;
    await withSystem(this.database!.db, (tx) =>
      tx.execute(sql`
        update liame.content_plan set next_attempt_at = ${volta}, last_error = ${motivo}, updated_at = now()
         where id = ${item.id} and tenant_id = ${item.tenantId} and status = 'montando'`),
    );
  }

  /**
   * Uma tentativa que falhou: espera 15 minutos × 2^tentativas, até um dia, com o custo da chamada somado ao do plano
   * (D-PC-29). Na última, o plano falha com a mensagem para a pessoa, pelo motivo da última (`mensagemDaUltimaTentativa`).
   * Na instrução, `attempts` à direita é o de antes.
   */
  private async falhou(item: ItemDoPlanoDeConteudo, motivo: string, ref: SQL, custo: number): Promise<void> {
    await withSystem(this.database!.db, (tx) =>
      tx.execute(sql`
        update liame.content_plan
           set attempts = attempts + 1, last_error = ${motivo.slice(0, 200)},
               ai_cost_usd_micros = case when ${custo}::bigint > 0 then coalesce(ai_cost_usd_micros, 0) + ${custo}::bigint else ai_cost_usd_micros end,
               next_attempt_at = case when attempts + 1 >= ${TENTATIVAS_DO_PLANO} then null
                                      else ${ref} + (least(15 * power(2, attempts), 1440) || ' minutes')::interval end,
               status = case when attempts + 1 >= ${TENTATIVAS_DO_PLANO} then 'falhou' else status end,
               error = case when attempts + 1 >= ${TENTATIVAS_DO_PLANO} then ${mensagemDaUltimaTentativa(motivo)} else error end,
               updated_at = now()
         where id = ${item.id} and tenant_id = ${item.tenantId} and status = 'montando'`),
    );
  }

  /**
   * O plano não pode ser montado (sem o Instagram, duas contas, a metade de uma semana cortada pelo limite de saída):
   * falha de vez, com o que a pessoa faz e o custo da chamada que falhou somado ao do plano (D-PC-29).
   */
  private async impossivel(item: ItemDoPlanoDeConteudo, motivo: string, mensagem: string, custo = 0): Promise<void> {
    await withSystem(this.database!.db, (tx) =>
      tx.execute(sql`
        update liame.content_plan
           set status = 'falhou', error = ${mensagem}, last_error = ${motivo}, next_attempt_at = null, updated_at = now(),
               ai_cost_usd_micros = case when ${custo}::bigint > 0 then coalesce(ai_cost_usd_micros, 0) + ${custo}::bigint else ai_cost_usd_micros end
         where id = ${item.id} and tenant_id = ${item.tenantId} and status = 'montando'`),
    );
  }

  /**
   * O plano que ainda está montando quando o primeiro dia dele já passou (no fuso da loja do plano, ou da primeira loja
   * da marca) falha com a mensagem: o calendário pronto já não cobriria o período. Uma instrução, para todos.
   */
  private async encerrarOsParados(ref: SQL, scope: JobScope): Promise<void> {
    const r = await withSystem(this.database!.db, (tx) =>
      tx.execute<{ id: string }>(sql`
        update liame.content_plan p
           set status = 'falhou', error = ${MENSAGEM_DO_PRAZO}, last_error = 'prazo', next_attempt_at = null, updated_at = now()
         where p.status = 'montando'
           ${tenantFilter(scope, sql`p.tenant_id`)}
           and p.from_day < (${ref} at time zone coalesce(
                 (select u.timezone from liame.unit u where u.id = p.unit_id),
                 (select u.timezone from liame.unit u where u.brand_id = p.brand_id order by u.created_at, u.id limit 1),
                 'America/Sao_Paulo'))::date
        returning p.id`),
    );
    if (r.rows.length) this.logger.warn(`${r.rows.length} plano(s) de conteúdo parados em montando depois do primeiro dia falharam`);
    // O aprovado e o proposto cujo último dia já passou se encerram (PC5, parte 3): o intervalo acabou, e o próximo plano
    // pode começar (D-PC-20). O proposto sem resposta não publica nada: nada sai sem aprovação.
    const fim = await withSystem(this.database!.db, (tx) =>
      tx.execute<{ id: string }>(sql`
        update liame.content_plan p
           set status = 'encerrado', next_attempt_at = null, updated_at = now()
         where p.status in ('aprovado', 'proposto')
           ${tenantFilter(scope, sql`p.tenant_id`)}
           and p.to_day < (${ref} at time zone coalesce(
                 (select u.timezone from liame.unit u where u.id = p.unit_id),
                 (select u.timezone from liame.unit u where u.brand_id = p.brand_id order by u.created_at, u.id limit 1),
                 'America/Sao_Paulo'))::date
        returning p.id`),
    );
    if (fim.rows.length) this.logger.log(`${fim.rows.length} plano(s) de conteúdo encerrados depois do último dia`);
  }

  /**
   * A fila das trocas (PC5, parte 3b): os itens com alternativas pedidas, a cada 5 segundos (a pessoa está esperando).
   * Reserva com SKIP LOCKED na linha que a reserva altera; sem IA ou sem rota, o pedido volta em 5 minutos; o pedido que
   * espera há mais de uma hora, ou que o Estrategista não conseguiu atender, falha com o motivo e a troca volta para o
   * plano (a pessoa pede de novo sem gastar uma das 20).
   */
  async executarTrocas(limite = 3, scope: JobScope = {}, agora?: Date): Promise<VezDaTroca[]> {
    if (!this.database) return [];
    const ref = agora ? sql`${agora.toISOString()}::timestamptz` : sql`now()`;
    await this.trocasVencidas(ref, scope);
    const reservados = await withSystem(this.database.db, async (tx) => {
      const r = await tx.execute<{ id: string; plan_id: string; tenant_id: string; brand_id: string; ordem: number }>(sql`
        with devidos as materialized (
          select i.id, extract(epoch from i.alternatives_requested_at)::float8 as ordem
            from liame.content_plan_item i
           where i.alternatives_status = 'pedido' and i.alternatives_requested_at <= ${ref}
             ${tenantFilter(scope, sql`i.tenant_id`)}
             -- Um item do dia por vez (PC21, parte 2): o outro do mesmo dia que outra rodada já pegou (a vez dele andou para
             -- depois de agora) segura este, para a troca ver a ideia e a foto novas dele. Os do mesmo lote vão em sequência.
             and not exists (select 1 from liame.content_plan_item s
                              where s.plan_id = i.plan_id and s.tenant_id = i.tenant_id and s.day = i.day and s.id <> i.id
                                and s.alternatives_status = 'pedido' and s.alternatives_requested_at > ${ref})
           order by i.alternatives_requested_at, i.id
           limit ${limite}
           for update of i skip locked
        )
        update liame.content_plan_item i
           set alternatives_requested_at = ${ref} + interval '5 minutes'
          from devidos x, liame.content_plan p
         where i.id = x.id and p.id = i.plan_id
        returning i.id, i.plan_id, i.tenant_id, p.brand_id, x.ordem`);
      // O retorno do update não tem ordem: a vez de antes decide (os do mesmo dia, em sequência, na ordem em que foram pedidos).
      const naOrdem = [...r.rows].sort((a, b) => Number(a.ordem) - Number(b.ordem) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      return naOrdem.map((i): AlvoDaTroca => ({ itemId: i.id, planId: i.plan_id, tenantId: i.tenant_id, brandId: i.brand_id }));
    });
    const vezes: VezDaTroca[] = [];
    for (const alvo of reservados) {
      const vez = { itemId: alvo.itemId, tenantId: alvo.tenantId };
      try {
        if (!(await this.flags.isEnabled('ia', this.flags.context({ tenantId: alvo.tenantId, brandId: alvo.brandId })))) {
          await this.trocaFalhou(alvo, MENSAGEM_DA_TROCA_SEM_IA);
          vezes.push({ ...vez, status: 'sem_ia', motivo: 'ia_desligada' });
          continue;
        }
        const r = await this.estrategista.alternativas(alvo, agora);
        if (r.status === 'recusado') await this.trocaFalhou(alvo, MENSAGEM_DA_TROCA_RECUSADA, r.custo);
        else if (r.status === 'impossivel') await this.trocaFalhou(alvo, r.mensagem);
        else if (r.status === 'descartado') await this.trocaDescartada(alvo);
        // Sem IA, sem rota ou esperando um dado: a reserva de 5 minutos já faz o pedido voltar; depois de uma hora, vence.
        vezes.push({ ...vez, status: r.status, ...('motivo' in r ? { motivo: r.motivo } : {}) });
      } catch (err) {
        this.logger.error(`troca ${alvo.itemId}: ${err instanceof Error ? err.message : String(err)}`);
        try {
          await this.trocaFalhou(alvo, MENSAGEM_DA_TROCA_RECUSADA);
        } catch (err2) {
          this.logger.error(`troca ${alvo.itemId}: não foi possível registrar a falha: ${err2 instanceof Error ? err2.message : String(err2)}`);
        }
        vezes.push({ ...vez, status: 'falhou' });
      }
    }
    return vezes;
  }

  /**
   * A troca falhou: o item guarda o motivo e a troca volta para o plano; o custo da chamada soma ao do plano (D-PC-29).
   * O pedido de alteração ao Estrategista (PC21) não contou troca — contou um pedido, que fica gasto como o da mídia
   * que não deu —, então a falha dele não devolve troca nenhuma.
   */
  private async trocaFalhou(alvo: AlvoDaTroca, mensagem: string, custo = 0): Promise<void> {
    await withSystem(this.database!.db, async (tx) => {
      const r = await tx.execute<{ change_to: string | null }>(sql`
        update liame.content_plan_item set alternatives_status = 'falhou', alternatives = null, alternatives_error = ${mensagem}, alternatives_requested_at = null, updated_at = now()
         where id = ${alvo.itemId} and tenant_id = ${alvo.tenantId} and alternatives_status = 'pedido'
        returning change_to`);
      if (!r.rows.length) return;
      const devolveTroca = r.rows[0]!.change_to !== 'estrategista';
      await tx.execute(sql`
        update liame.content_plan
           set swaps_used = case when ${devolveTroca}::boolean then greatest(swaps_used - 1, 0) else swaps_used end,
               ai_cost_usd_micros = case when ${custo}::bigint > 0 then coalesce(ai_cost_usd_micros, 0) + ${custo}::bigint else ai_cost_usd_micros end
         where id = ${alvo.planId} and tenant_id = ${alvo.tenantId}`);
    });
  }

  /** O item não espera mais (o plano foi aprovado, recusado ou cancelado, ou o item saiu): limpa o pedido. */
  private async trocaDescartada(alvo: AlvoDaTroca): Promise<void> {
    await withSystem(this.database!.db, (tx) =>
      tx.execute(sql`
        update liame.content_plan_item set alternatives_status = null, alternatives_requested_at = null
         where id = ${alvo.itemId} and tenant_id = ${alvo.tenantId} and alternatives_status = 'pedido'`),
    );
  }

  /** O pedido de alternativas que espera há mais de uma hora (sem IA, sem rota) falha, e a troca volta para o plano. */
  private async trocasVencidas(ref: SQL, scope: JobScope): Promise<void> {
    const vencidos = await withSystem(this.database!.db, (tx) =>
      tx.execute<{ id: string; plan_id: string; tenant_id: string }>(sql`
        select i.id, i.plan_id, i.tenant_id from liame.content_plan_item i
         where i.alternatives_status = 'pedido' and i.updated_at < ${ref} - interval '1 hour'
           ${tenantFilter(scope, sql`i.tenant_id`)}
         limit 50`),
    );
    for (const v of vencidos.rows) await this.trocaFalhou({ itemId: v.id, planId: v.plan_id, tenantId: v.tenant_id, brandId: '' }, MENSAGEM_DA_TROCA_VENCIDA);
  }
}
