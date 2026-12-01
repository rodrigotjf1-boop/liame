import { type Database, withSystem } from '@liame/database';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { naTransacaoDaEmpresa } from '../ai/na-empresa.js';
import { destaqueDoPlano, horaDaEscolha, segundasDaEscolha } from '../conteudo/campanha-do-destaque.js';
import { escolherNaSegunda, lerPlanoDoDestaque, marcarFalhaDaEscolha, produtoDaOfertaDoPlano } from '../conteudo/campanha-do-destaque-leitura.js';
import { FUSO_DO_PLANO } from '../conteudo/ajuste-leitura.js';
import { ConteudoService, FLAG_DO_PLANO_DE_CONTEUDO } from '../conteudo/conteudo.service.js';
import { diaNoFuso, segundaDaSemana } from '../conteudo/pecas.js';
import { travarAVez } from '../conteudo/sugestoes-leitura.js';
import { currentTx } from '../context/request-context.js';
import { ligacaoEmVigor, ligarCupom, travarCupom } from '../coupons/vinculo.js';
import { DATABASE } from '../database/database.module.js';
import { FlagService } from '../flags/flag.service.js';
import { type JobScope, tenantFilter } from './outbox-publisher.js';

// A escolha da campanha do destaque (PC9, parte 3; `plano-conteudo.md` §8; D-PC-59 e D-PC-60; migration 0187). Fica na pasta
// do worker porque varre os planos em escopo de sistema (regra `liame-escopo-sistema`); a escolha de cada plano roda na
// transação da empresa (`conteudo/campanha-do-destaque-leitura.ts`), com as regras puras em `conteudo/campanha-do-destaque.ts`.
// Roda no mesmo laço do ajuste da semana (de 10 em 10 minutos): toda segunda às 9h, no fuso da loja, cada plano aprovado com
// destaque (ou com o objetivo "Divulgar um produto"), aprovado antes dessa hora, ainda sem a campanha escolhida e com a
// segunda dentro dele, escolhe o melhor post do destaque da semana anterior. O plano que já tem a escolha desta segunda, ou
// a escolhida, e a escolha que falhou e ainda espera a próxima vez ficam de fora na própria consulta (V106); a falha fora
// do previsto marca a tentativa e espera (15 minutos, 1 hora, 3 horas). Sem IA, sem a Meta e sem gasto.

export type VezDaEscolha = { planId: string; situacao: 'escolhido' | 'sem_acima' | 'ja_feita' | 'nada' | 'falhou' };

@Injectable()
export class CampanhaDoDestaqueRotina {
  private readonly logger = new Logger('campanha-do-destaque');

  constructor(
    @Inject(DATABASE) private readonly database: Database | null,
    private readonly flags: FlagService,
    private readonly conteudo: ConteudoService,
  ) {}

  /**
   * Uma volta: os planos cuja escolha desta segunda chegou, cada um na transação da empresa, e os cupons exclusivos criados
   * que ainda não estão ligados à campanha. Devolve quantas escolhas e ligações saíram.
   */
  async executar(planosPorPagina = 200, agora = new Date(), scope: JobScope = {}): Promise<number> {
    const decididas = (await this.escolher(planosPorPagina, agora, scope)).filter((v) => v.situacao === 'escolhido' || v.situacao === 'sem_acima').length;
    return decididas + (await this.ligarOsCupons(50, agora, scope));
  }

  /**
   * Liga o cupom exclusivo à campanha do destaque (D-PC-61), exclusivo dela, quando a campanha aparece na lista do Liame (a
   * leitura seguinte da Meta), como a rotina dos testes de criativo faz com o cupom do teste: os pedidos com o cupom passam a
   * contar para a campanha em Resultados e no resumo do plano. Sem escrita fora do Liame. A campanha removida ou arquivada
   * fica de fora na consulta; a ligação que falha fora do previsto vai para o fim da fila (a hora da linha), sem segurar as
   * outras (V106).
   */
  async ligarOsCupons(limite = 50, agora = new Date(), scope: JobScope = {}): Promise<number> {
    const database = this.database;
    if (!database) return 0;
    type Linha = { tenant_id: string; campanha_nova: string; cupom: string; campanha: string };
    const linhas = await withSystem(database.db, async (tx) =>
      (
        await tx.execute<Linha>(sql`
          select c.tenant_id, c.id as campanha_nova, c.coupon_id as cupom, k.id as campanha
            from liame.ad_campaign_new c
            join liame.campaign k on k.tenant_id = c.tenant_id and k.connected_account_id = c.ad_account_id and k.external_id = c.meta_campaign_id
                 and k.status not in ('removida', 'arquivada')
            join liame.coupon cp on cp.id = c.coupon_id and cp.removed_at is null
           where c.coupon_id is not null and c.coupon_deactivated_at is null and c.status = 'criada'
             and not exists (select 1 from liame.campaign_coupon l where l.coupon_id = c.coupon_id and (l.unlinked_at is null or l.unlinked_at > now()))
             ${tenantFilter(scope, sql`c.tenant_id`)}
           order by c.updated_at, c.id
           limit ${limite}`)
      ).rows,
    );
    let ligados = 0;
    for (const l of linhas) {
      try {
        await naTransacaoDaEmpresa(database, { tenantId: l.tenant_id, userId: null }, async () => {
          const tx = currentTx();
          const cupom = await travarCupom(tx, l.cupom);
          if (await ligacaoEmVigor(tx, l.cupom)) return;
          await ligarCupom(tx, { userId: null, cupom, body: { campaign_id: l.campanha, exclusive: true }, agora });
          ligados += 1;
        });
      } catch (err) {
        this.logger.warn(`o cupom ${l.cupom} da campanha nova ${l.campanha_nova} não foi ligado à campanha: ${err instanceof Error ? err.message : String(err)}`);
        try {
          await naTransacaoDaEmpresa(database, { tenantId: l.tenant_id, userId: null }, () =>
            currentTx().execute(sql`update liame.ad_campaign_new set updated_at = ${agora.toISOString()}::timestamptz where id = ${l.campanha_nova}`),
          );
        } catch {
          // A próxima volta tenta de novo; o log acima já diz o motivo.
        }
      }
    }
    return ligados;
  }

  async escolher(planosPorPagina = 200, agora = new Date(), scope: JobScope = {}): Promise<VezDaEscolha[]> {
    const database = this.database;
    if (!database) return [];
    const ref = sql`${agora.toISOString()}::timestamptz`;
    type Plano = { tenant_id: string; plan_id: string; brand_id: string; segunda: string };
    const vezes: VezDaEscolha[] = [];
    // Todas as páginas em cada volta, pelo cursor (como o ajuste da semana): o plano que volta "nada" sem marcar (a função
    // desligada na empresa, por exemplo) não segura os de trás (V84).
    let depoisDe: Plano | null = null;
    for (;;) {
      const cursor: Plano | null = depoisDe;
      const planos: Plano[] = await withSystem(database.db, async (tx): Promise<Plano[]> =>
        (
          await tx.execute<Plano>(sql`
            with planos as (
              select p.tenant_id, p.id, p.brand_id, p.approved_at, p.from_day, p.to_day, ${FUSO_DO_PLANO} as fuso
                from liame.content_plan p
               where p.status = 'aprovado' and p.approved_at is not null
                 and (p.highlight is not null or p.objective = 'produto')
                 ${cursor ? sql`and (p.tenant_id, p.id) > (${cursor.tenant_id}::uuid, ${cursor.plan_id}::uuid)` : sql``}
                 ${tenantFilter(scope, sql`p.tenant_id`)}
            ), segundas as (
              select x.*, date_trunc('week', ${ref} at time zone x.fuso) as segunda from planos x
            )
            select s.tenant_id, s.id as plan_id, s.brand_id, to_char(s.segunda, 'YYYY-MM-DD') as segunda
              from segundas s
             where ((s.segunda + interval '9 hours') at time zone s.fuso) <= ${ref}
               and s.approved_at < ((s.segunda + interval '9 hours') at time zone s.fuso)
               and s.to_day >= s.segunda::date
               and s.segunda::date > date_trunc('week', s.from_day)::date
               -- A escolhida (uma por plano) e a escolha desta segunda já feita, ou a que falhou e ainda espera, ficam de fora.
               and not exists (select 1 from liame.content_plan_highlight_choice c
                                where c.plan_id = s.id
                                  and (c.status = 'escolhido' or (c.week_start = s.segunda::date and (c.status <> 'falhou' or c.next_at > ${ref}))))
             order by s.tenant_id, s.id
             limit ${planosPorPagina}`)
        ).rows,
      );
      for (const p of planos) {
        try {
          vezes.push(await naTransacaoDaEmpresa(database, { tenantId: p.tenant_id, userId: null }, () => this.escolherDoPlano(p.plan_id, p.segunda, agora)));
        } catch (err) {
          // Um plano que falha não segura os outros: a tentativa fica marcada e espera (LIC-001, V106).
          this.logger.error(`campanha do destaque do plano ${p.plan_id}: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
          try {
            await naTransacaoDaEmpresa(database, { tenantId: p.tenant_id, userId: null }, () =>
              marcarFalhaDaEscolha({ id: p.plan_id, tenantId: p.tenant_id, brandId: p.brand_id }, p.segunda, agora),
            );
          } catch (err2) {
            this.logger.error(`campanha do destaque do plano ${p.plan_id}: não foi possível registrar a falha: ${err2 instanceof Error ? err2.message : String(err2)}`);
          }
          vezes.push({ planId: p.plan_id, situacao: 'falhou' });
        }
      }
      if (planos.length < planosPorPagina) return vezes;
      depoisDe = planos[planos.length - 1]!;
    }
  }

  /** A escolha da segunda de agora para um plano, na transação da empresa (o plano travado; a vez das sugestões também). */
  async escolherDoPlano(planId: string, segunda: string, agora: Date): Promise<VezDaEscolha> {
    const plano = await lerPlanoDoDestaque(planId, true);
    if (!plano || plano.status !== 'aprovado' || !plano.approvedAt) return { planId, situacao: 'nada' };
    if (!(await this.flags.isEnabled(FLAG_DO_PLANO_DE_CONTEUDO, this.flags.context({ tenantId: plano.tenantId, brandId: plano.brandId })))) return { planId, situacao: 'nada' };
    const destaque = destaqueDoPlano(plano);
    // A segunda tem de ser a de agora, dentro do plano, depois das 9h, com o plano aprovado antes dela (a consulta já
    // confere; aqui de novo, com o plano travado).
    if (!destaque || segundaDaSemana(diaNoFuso(agora, plano.fuso)) !== segunda || !segundasDaEscolha(plano).includes(segunda)) return { planId, situacao: 'nada' };
    const nove = horaDaEscolha(segunda, plano.fuso);
    if (agora.getTime() < nove.getTime() || plano.approvedAt.getTime() >= nove.getTime()) return { planId, situacao: 'nada' };
    // A vez das sugestões da marca: a escolhida abre uma sugestão, e as vagas não se cruzam com as pessoas.
    await travarAVez(plano.tenantId, plano.brandId, agora);
    const feita = await escolherNaSegunda(plano, destaque, await produtoDaOfertaDoPlano(this.conteudo, plano, destaque, agora), segunda, agora);
    if (feita.situacao === 'escolhido' || feita.situacao === 'sem_acima') this.logger.log(`plano ${planId}: campanha do destaque de ${segunda} ${feita.situacao === 'escolhido' ? 'escolhida' : 'sem post acima'}`);
    return { planId, situacao: feita.situacao };
  }
}
