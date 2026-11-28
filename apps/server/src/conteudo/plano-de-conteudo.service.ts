import {
  CONTENT_PLAN_MAX_DAYS,
  type ContentPlan,
  type ContentPlanDetailResponse,
  type ContentPlanItem,
  type ContentPlansResponse,
  type CreateContentPlanRequest,
} from '@liame/contracts';
import { uuidv7 } from '@liame/database';
import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { type AuthContext, currentTx } from '../context/request-context.js';
import { AppProblem } from '../errors/problems.js';
import { FlagService } from '../flags/flag.service.js';
import { diaNoFuso } from '../results/fora-do-normal.js';
import { FLAG_DO_PLANO_DE_CONTEUDO } from './conteudo.service.js';
import { diasEntre } from './regras.js';

// O plano de conteúdo (PC5, parte 1): o pedido do plano, a lista e o detalhe. Quem cria post pede (`campanhas.operar`,
// D-PC-19); um plano montando ou proposto por marca (D-PC-20), e o próximo começa depois do fim do aprovado. O calendário
// vem do Estrategista (parte 2); aqui o pedido nasce `montando`. Sob a função `plano_conteudo`.

const TETO_PADRAO = { feed: 1, stories: 3, feed_gap_min: 180 } as const;

type LinhaDoPlano = {
  id: string;
  brand_id: string;
  unit_id: string | null;
  status: string;
  from_day: string;
  to_day: string;
  objective: string;
  highlight: ContentPlan['highlight'];
  channels: string[];
  mix: ContentPlan['mix'];
  daily_cap: ContentPlan['daily_cap'];
  goal: ContentPlan['goal'];
  summary: string | null;
  ai_cost_usd_micros: string | number | null;
  error: string | null;
  requested_by: string | null;
  approved_at: Date | string | null;
  created_at: Date | string;
};

function problema(status: number, codigo: string, titulo: string, detalhe: string): AppProblem {
  return new AppProblem(status, codigo, titulo, detalhe);
}

const COLUNAS = sql`
  p.id, p.brand_id, p.unit_id, p.status, to_char(p.from_day, 'YYYY-MM-DD') as from_day, to_char(p.to_day, 'YYYY-MM-DD') as to_day,
  p.objective, p.highlight, p.channels, p.mix, p.daily_cap, p.goal, p.summary, p.ai_cost_usd_micros::text as ai_cost_usd_micros, p.error,
  u.name as requested_by, p.approved_at, p.created_at`;

function paraResposta(l: LinhaDoPlano): ContentPlan {
  return {
    id: l.id,
    brand_id: l.brand_id,
    unit_id: l.unit_id,
    status: l.status,
    from: l.from_day,
    to: l.to_day,
    objective: l.objective,
    highlight: l.highlight,
    channels: l.channels,
    mix: l.mix,
    daily_cap: { ...TETO_PADRAO, ...l.daily_cap },
    goal: l.goal,
    summary: l.summary,
    ai_cost_usd: l.ai_cost_usd_micros === null ? null : Number(l.ai_cost_usd_micros) / 1_000_000,
    error: l.error,
    requested_by: l.requested_by,
    approved_at: l.approved_at ? new Date(l.approved_at).toISOString() : null,
    created_at: new Date(l.created_at).toISOString(),
  };
}

@Injectable()
export class PlanoDeConteudoService {
  constructor(private readonly flags: FlagService) {}

  private async exigirLigada(auth: AuthContext, brandId: string): Promise<void> {
    const ligada = await this.flags.isEnabled(FLAG_DO_PLANO_DE_CONTEUDO, this.flags.context({ tenantId: auth.tenantId, userId: auth.userId, brandId }));
    if (!ligada) throw problema(409, 'funcao-desligada', 'Função desligada', 'O plano de conteúdo ainda não está ligado para esta empresa.');
  }

  private async marca(brandId: string): Promise<void> {
    const r = await currentTx().execute<{ id: string }>(sql`select id from liame.brand where id = ${brandId} and archived_at is null`);
    if (!r.rows[0]) throw problema(404, 'nao-encontrado', 'Não encontramos', 'Marca não encontrada nesta empresa.');
  }

  /** Cria o pedido do plano (`montando`). Um por marca montando ou proposto, e o aprovado só se o pedido começa depois dele. */
  async pedir(auth: AuthContext, body: CreateContentPlanRequest, agora = new Date()): Promise<ContentPlan> {
    const tx = currentTx();
    await this.marca(body.brand_id);
    await this.exigirLigada(auth, body.brand_id);
    const loja = (
      await tx.execute<{ id: string; timezone: string | null }>(sql`
        select id, timezone from liame.unit
         where brand_id = ${body.brand_id} ${body.unit_id ? sql`and id = ${body.unit_id}` : sql``}
         order by created_at, id limit 1`)
    ).rows[0];
    if (body.unit_id && !loja) throw problema(404, 'nao-encontrado', 'Não encontramos', 'Loja não encontrada nesta marca.');
    const hoje = diaNoFuso(agora, loja?.timezone ?? 'America/Sao_Paulo');
    if (body.from < hoje) throw problema(422, 'periodo-invalido', 'Período inválido', 'O plano começa de hoje em diante.');
    if (body.to < body.from || diasEntre(body.from, body.to) + 1 > CONTENT_PLAN_MAX_DAYS) {
      throw problema(422, 'periodo-invalido', 'Período inválido', `O plano vai de 1 a ${CONTENT_PLAN_MAX_DAYS} dias.`);
    }
    if (!body.channels.includes('instagram')) throw problema(422, 'canal-invalido', 'Escolha o Instagram', 'O plano sai sempre no Instagram; os outros canais são cópias.');
    if (body.mix.reels + body.mix.carrossel + body.mix.foto + body.mix.story === 0) {
      throw problema(422, 'mix-vazio', 'Escolha o que publicar', 'O plano precisa de ao menos um post, carrossel, Reels ou Story.');
    }
    const ocupada = await tx.execute<{ status: string; to_day: string }>(sql`
      select status, to_char(to_day, 'YYYY-MM-DD') as to_day from liame.content_plan
       where brand_id = ${body.brand_id}
         and (status in ('montando', 'proposto') or (status = 'aprovado' and to_day >= ${body.from}::date))
       limit 1
       for update`);
    if (ocupada.rows[0]) {
      const o = ocupada.rows[0];
      throw problema(
        409,
        'plano-em-andamento',
        'Já há um plano',
        o.status === 'aprovado' ? `O plano atual vai até ${o.to_day.split('-').reverse().join('/')}. O próximo começa no dia seguinte.` : 'Há um plano montando ou esperando a sua aprovação. Termine ou cancele esse antes de pedir outro.',
      );
    }
    const id = uuidv7();
    try {
      await tx.execute(sql`
        insert into liame.content_plan (id, tenant_id, brand_id, unit_id, status, from_day, to_day, objective, highlight, channels, mix, daily_cap, goal, created_by)
        values (${id}, ${auth.tenantId}, ${body.brand_id}, ${loja?.id ?? null}, 'montando', ${body.from}::date, ${body.to}::date, ${body.objective},
                ${body.highlight ? JSON.stringify(body.highlight) : null}::jsonb, ${JSON.stringify([...new Set(body.channels)])}::jsonb, ${JSON.stringify(body.mix)}::jsonb,
                ${JSON.stringify(body.daily_cap ?? TETO_PADRAO)}::jsonb, ${body.goal ? JSON.stringify(body.goal) : null}::jsonb, ${auth.userId})`);
    } catch (e) {
      if ((e as { code?: string }).code === '23505') throw problema(409, 'plano-em-andamento', 'Já há um plano', 'Há um plano montando ou esperando a sua aprovação.');
      throw e;
    }
    const criado = (await tx.execute<LinhaDoPlano>(sql`select ${COLUNAS} from liame.content_plan p left join liame.app_user u on u.id = p.created_by where p.id = ${id}`)).rows[0]!;
    return paraResposta(criado);
  }

  /** Os últimos planos da marca, do mais novo ao mais antigo. */
  async listar(auth: AuthContext, brandId: string, agora = new Date()): Promise<ContentPlansResponse> {
    await this.marca(brandId);
    const base = { brand_id: brandId, generated_at: agora.toISOString() };
    const ligada = await this.flags.isEnabled(FLAG_DO_PLANO_DE_CONTEUDO, this.flags.context({ tenantId: auth.tenantId, userId: auth.userId, brandId }));
    if (!ligada) return { ...base, availability: { status: 'desligado_pela_liame' }, plans: [] };
    const linhas = (
      await currentTx().execute<LinhaDoPlano>(sql`
        select ${COLUNAS} from liame.content_plan p left join liame.app_user u on u.id = p.created_by
         where p.brand_id = ${brandId} order by p.created_at desc, p.id limit 10`)
    ).rows;
    return { ...base, availability: { status: 'disponivel' }, plans: linhas.map(paraResposta) };
  }

  /** O plano com os itens do calendário, na ordem do dia e da hora. */
  async detalhe(_auth: AuthContext, id: string): Promise<ContentPlanDetailResponse> {
    const tx = currentTx();
    const plano = (await tx.execute<LinhaDoPlano>(sql`select ${COLUNAS} from liame.content_plan p left join liame.app_user u on u.id = p.created_by where p.id = ${id}`)).rows[0];
    if (!plano) throw problema(404, 'nao-encontrado', 'Não encontramos', 'Plano não encontrado nesta empresa.');
    const itens = (
      await tx.execute<Omit<ContentPlanItem, 'day' | 'time'> & { day: string; time: string }>(sql`
        select id, position, to_char(day, 'YYYY-MM-DD') as day, to_char(time_local, 'HH24:MI') as time, format, pillar, metric, photo_id, photo_to_produce,
               template, idea, cta, link_url, product_code, date_ref, why, trial_reel, collaborators, status, checks
          from liame.content_plan_item where plan_id = ${id} order by day, time_local, position limit 200`)
    ).rows;
    return { plan: paraResposta(plano), items: itens };
  }

  /** Cancela o plano que ainda monta ou espera a pessoa; o aprovado se encerra pelo lote (parte 3). */
  async cancelar(auth: AuthContext, id: string, agora = new Date()): Promise<ContentPlan> {
    const tx = currentTx();
    const atual = (await tx.execute<{ status: string; brand_id: string }>(sql`select status, brand_id from liame.content_plan where id = ${id} for update`)).rows[0];
    if (!atual) throw problema(404, 'nao-encontrado', 'Não encontramos', 'Plano não encontrado nesta empresa.');
    await this.exigirLigada(auth, atual.brand_id);
    if (!['montando', 'proposto'].includes(atual.status)) {
      throw problema(409, 'plano-nao-cancelavel', 'Não dá para cancelar', 'Só dá para cancelar um plano que ainda está montando ou esperando a sua aprovação.');
    }
    await tx.execute(sql`update liame.content_plan set status = 'cancelado', updated_at = ${agora.toISOString()}::timestamptz where id = ${id}`);
    return paraResposta(
      (await tx.execute<LinhaDoPlano>(sql`select ${COLUNAS} from liame.content_plan p left join liame.app_user u on u.id = p.created_by where p.id = ${id}`)).rows[0]!,
    );
  }
}
