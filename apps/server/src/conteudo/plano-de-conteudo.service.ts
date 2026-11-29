import {
  type ApproveContentPlanRequest,
  type ContentPlanAlternative,
  CONTENT_PLAN_MAX_DAYS,
  type ContentPlan,
  type ContentPlanDetailResponse,
  type ContentPlanItem,
  type ContentPlansResponse,
  type CreateContentPlanRequest,
  type SwapContentPlanItemRequest,
} from '@liame/contracts';
import { uuidv7 } from '@liame/database';
import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { TROCAS_POR_PLANO } from '../ai/estrategista/conteudo.js';
import { canonicalJson, sha256 } from '../audit/audit.js';
import { type AuthContext, currentTx } from '../context/request-context.js';
import { AppProblem } from '../errors/problems.js';
import { FlagService } from '../flags/flag.service.js';
import { diaNoFuso } from '../results/fora-do-normal.js';
import { FLAG_DO_PLANO_DE_CONTEUDO } from './conteudo.service.js';
import { diasEntre } from './regras.js';

// O plano de conteúdo (PC5, partes 1 e 3): o pedido do plano, a lista, o detalhe, a aprovação do calendário com um clique
// e o tirar e voltar de cada item. Quem cria post pede e mexe nos itens (`campanhas.operar`, D-PC-19); quem aprova post
// aprova o calendário (`acoes.aprovar`). Um plano montando ou proposto por marca (D-PC-20), e o próximo começa depois do
// fim do aprovado. O calendário vem do Estrategista (parte 2); aqui o pedido nasce `montando`. Sob a função `plano_conteudo`.

const TETO_PADRAO = { feed: 1, stories: 3, feed_gap_min: 180 } as const;
/** Os itens que valem no calendário: os que a pessoa não tirou. */
const ITENS_QUE_VALEM = new Set(['proposto', 'trocado', 'aprovado']);
/** O que a aprovação assina de cada item: tudo o que a pessoa vê, sem a situação nem as conferências. */
const CAMPOS_DO_HASH = ['id', 'day', 'time', 'format', 'pillar', 'metric', 'photo_id', 'photo_to_produce', 'idea', 'cta', 'product_code', 'date_ref', 'why', 'trial_reel'] as const;

/** O hash dos itens que valem, em JSON canônico e na ordem do calendário: o que a pessoa viu e aprovou (D-PC-22). */
export function hashDosItens(itens: readonly ContentPlanItem[]): string {
  const valem = itens.filter((i) => ITENS_QUE_VALEM.has(i.status)).map((i) => Object.fromEntries(CAMPOS_DO_HASH.map((c) => [c, i[c] ?? null])));
  return sha256(canonicalJson(valem));
}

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
  swaps_used: number;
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
  p.objective, p.highlight, p.channels, p.mix, p.daily_cap, p.goal, p.summary, p.swaps_used, p.ai_cost_usd_micros::text as ai_cost_usd_micros, p.error,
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
    swaps_used: l.swaps_used,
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

  /** Os itens do calendário, na ordem do dia e da hora (os tirados também, com a situação). */
  private async itensDoPlano(id: string): Promise<ContentPlanItem[]> {
    return (
      await currentTx().execute<ContentPlanItem>(sql`
        select id, position, to_char(day, 'YYYY-MM-DD') as day, to_char(time_local, 'HH24:MI') as time, format, pillar, metric, photo_id, photo_to_produce,
               template, idea, cta, link_url, product_code, date_ref, why, trial_reel, collaborators, status, checks,
               alternatives_status, alternatives, alternatives_error
          from liame.content_plan_item where plan_id = ${id} order by day, time_local, position limit 200`)
    ).rows;
  }

  /** O plano com os itens do calendário, na ordem do dia e da hora, e o hash dos que valem (a aprovação o confere). */
  async detalhe(_auth: AuthContext, id: string): Promise<ContentPlanDetailResponse> {
    const tx = currentTx();
    const plano = (await tx.execute<LinhaDoPlano>(sql`select ${COLUNAS} from liame.content_plan p left join liame.app_user u on u.id = p.created_by where p.id = ${id}`)).rows[0];
    if (!plano) throw problema(404, 'nao-encontrado', 'Não encontramos', 'Plano não encontrado nesta empresa.');
    const itens = await this.itensDoPlano(id);
    return { plan: paraResposta(plano), items: itens, content_hash: hashDosItens(itens) };
  }

  /** O plano travado para mudar, com a função conferida; 404 fora da empresa. */
  private async travado(auth: AuthContext, id: string): Promise<{ status: string; brand_id: string }> {
    const atual = (await currentTx().execute<{ status: string; brand_id: string }>(sql`select status, brand_id from liame.content_plan where id = ${id} for update`)).rows[0];
    if (!atual) throw problema(404, 'nao-encontrado', 'Não encontramos', 'Plano não encontrado nesta empresa.');
    await this.exigirLigada(auth, atual.brand_id);
    return atual;
  }

  /**
   * Aprova o calendário com um clique (D-PC-22: não publica nada nem gasta verba). A tela manda o hash do que a pessoa
   * viu (`content_hash` do detalhe): se o calendário mudou depois, volta 409 `plano-mudou`. Os itens que valem passam a
   * `aprovado`; as peças de cada semana ainda vão a Aprovações num lote com o código do app (D-PC-25, PC6).
   */
  async aprovar(auth: AuthContext, id: string, body: ApproveContentPlanRequest, agora = new Date()): Promise<ContentPlanDetailResponse> {
    const tx = currentTx();
    const atual = await this.travado(auth, id);
    if (atual.status !== 'proposto') throw problema(409, 'plano-nao-aprovavel', 'Não dá para aprovar', 'Só dá para aprovar o calendário que está esperando a sua aprovação.');
    const itens = await this.itensDoPlano(id);
    if (!itens.some((i) => ITENS_QUE_VALEM.has(i.status))) throw problema(409, 'plano-vazio', 'Calendário vazio', 'Todos os itens foram tirados. Volte algum ou peça outro plano.');
    const hash = hashDosItens(itens);
    // O hash do calendário que a pessoa viu, não um segredo: comparar direto não vaza nada.
    // nosemgrep: ajinabraham.njsscan.crypto.timing_attack_node.node_timing_attack
    if (hash !== body.content_hash) throw problema(409, 'plano-mudou', 'O calendário mudou', 'O calendário mudou desde que você abriu. Confira de novo e aprove.');
    const quando = agora.toISOString();
    await tx.execute(sql`
      update liame.content_plan_item
         set status = 'aprovado', alternatives_status = null, alternatives = null, alternatives_error = null, alternatives_requested_at = null, updated_at = ${quando}::timestamptz
       where plan_id = ${id} and status in ('proposto', 'trocado')`);
    await tx.execute(sql`
      update liame.content_plan
         set status = 'aprovado', approved_by = ${auth.userId}, approved_at = ${quando}::timestamptz, content_hash = ${hash}, updated_at = ${quando}::timestamptz
       where id = ${id}`);
    return this.detalhe(auth, id);
  }

  /** A pessoa recusa o calendário (quer outro): o plano sai do caminho e outro pode ser pedido. */
  async recusar(auth: AuthContext, id: string, agora = new Date()): Promise<ContentPlan> {
    const tx = currentTx();
    const atual = await this.travado(auth, id);
    if (atual.status !== 'proposto') throw problema(409, 'plano-nao-recusavel', 'Não dá para recusar', 'Só dá para recusar o calendário que está esperando a sua aprovação.');
    await tx.execute(sql`update liame.content_plan set status = 'recusado', updated_at = ${agora.toISOString()}::timestamptz where id = ${id}`);
    return paraResposta((await tx.execute<LinhaDoPlano>(sql`select ${COLUNAS} from liame.content_plan p left join liame.app_user u on u.id = p.created_by where p.id = ${id}`)).rows[0]!);
  }

  /**
   * Tira um item do calendário ou o volta (D-PC-23: tirar não tem limite e se desfaz até aprovar). Só no calendário que
   * espera a aprovação. O hash muda: quem abriu antes precisa conferir de novo para aprovar.
   */
  async mudarItem(auth: AuthContext, id: string, itemId: string, acao: 'tirar' | 'voltar', agora = new Date()): Promise<ContentPlanDetailResponse> {
    const tx = currentTx();
    const atual = await this.travado(auth, id);
    if (atual.status !== 'proposto') throw problema(409, 'plano-nao-editavel', 'Não dá para mudar', 'Só dá para tirar ou voltar item no calendário que está esperando a sua aprovação.');
    const item = (await tx.execute<{ status: string }>(sql`select status from liame.content_plan_item where id = ${itemId} and plan_id = ${id} for update`)).rows[0];
    if (!item) throw problema(404, 'nao-encontrado', 'Não encontramos', 'Item não encontrado neste plano.');
    const pode = acao === 'tirar' ? item.status === 'proposto' || item.status === 'trocado' : item.status === 'tirado';
    if (!pode) {
      throw problema(409, 'item-sem-mudanca', acao === 'tirar' ? 'O item já saiu' : 'O item já está no calendário', acao === 'tirar' ? 'Este item já foi tirado do calendário.' : 'Este item já está no calendário.');
    }
    const quando = agora.toISOString();
    await tx.execute(sql`update liame.content_plan_item set status = ${acao === 'tirar' ? 'tirado' : 'proposto'}, updated_at = ${quando}::timestamptz where id = ${itemId} and plan_id = ${id}`);
    await tx.execute(sql`update liame.content_plan set updated_at = ${quando}::timestamptz where id = ${id}`);
    return this.detalhe(auth, id);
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

  /**
   * Pede ao Estrategista 3 alternativas para um item (D-PC-23): até 20 por plano, só no calendário que espera a
   * aprovação. A fila do worker monta e confere as alternativas; o detalhe mostra `alternatives_status` até ficarem prontas.
   */
  async pedirAlternativas(auth: AuthContext, id: string, itemId: string, agora = new Date()): Promise<ContentPlanDetailResponse> {
    const tx = currentTx();
    const atual = await this.travado(auth, id);
    if (atual.status !== 'proposto') throw problema(409, 'plano-nao-editavel', 'Não dá para mudar', 'Só dá para trocar item no calendário que está esperando a sua aprovação.');
    const plano = (await tx.execute<{ swaps_used: number }>(sql`select swaps_used from liame.content_plan where id = ${id}`)).rows[0]!;
    if (plano.swaps_used >= TROCAS_POR_PLANO) throw problema(409, 'trocas-esgotadas', 'As trocas acabaram', `Este plano já usou as ${TROCAS_POR_PLANO} trocas. Tire o item ou peça outro plano.`);
    const item = (await tx.execute<{ status: string; alternatives_status: string | null }>(sql`select status, alternatives_status from liame.content_plan_item where id = ${itemId} and plan_id = ${id} for update`)).rows[0];
    if (!item) throw problema(404, 'nao-encontrado', 'Não encontramos', 'Item não encontrado neste plano.');
    if (item.status !== 'proposto' && item.status !== 'trocado') throw problema(409, 'item-fora', 'O item saiu', 'Volte o item ao calendário antes de trocar.');
    if (item.alternatives_status === 'pedido') throw problema(409, 'alternativas-em-andamento', 'Já estamos buscando', 'O Estrategista já está montando as alternativas deste item.');
    const quando = agora.toISOString();
    await tx.execute(sql`
      update liame.content_plan_item
         set alternatives_status = 'pedido', alternatives = null, alternatives_error = null, alternatives_requested_at = ${quando}::timestamptz, updated_at = ${quando}::timestamptz
       where id = ${itemId} and plan_id = ${id}`);
    await tx.execute(sql`update liame.content_plan set swaps_used = swaps_used + 1, updated_at = ${quando}::timestamptz where id = ${id}`);
    return this.detalhe(auth, id);
  }

  /** Troca o item pela alternativa escolhida: o dia, a hora e o formato ficam; o resto vem da alternativa (já conferida). */
  async trocar(auth: AuthContext, id: string, itemId: string, body: SwapContentPlanItemRequest, agora = new Date()): Promise<ContentPlanDetailResponse> {
    const tx = currentTx();
    const atual = await this.travado(auth, id);
    if (atual.status !== 'proposto') throw problema(409, 'plano-nao-editavel', 'Não dá para mudar', 'Só dá para trocar item no calendário que está esperando a sua aprovação.');
    const item = (await tx.execute<{ status: string; alternatives_status: string | null; alternatives: ContentPlanAlternative[] | null }>(sql`
      select status, alternatives_status, alternatives from liame.content_plan_item where id = ${itemId} and plan_id = ${id} for update`)).rows[0];
    if (!item) throw problema(404, 'nao-encontrado', 'Não encontramos', 'Item não encontrado neste plano.');
    const escolhida = item.alternatives_status === 'pronto' && (item.status === 'proposto' || item.status === 'trocado') ? item.alternatives?.[body.alternative] : undefined;
    if (!escolhida) throw problema(409, 'alternativa-indisponivel', 'Alternativa indisponível', 'Esta alternativa não está mais disponível. Abra o item de novo.');
    const quando = agora.toISOString();
    await tx.execute(sql`
      update liame.content_plan_item
         set pillar = ${escolhida.pillar}, metric = ${escolhida.metric}, photo_id = ${escolhida.photo_id}, photo_to_produce = ${escolhida.photo_to_produce ? JSON.stringify(escolhida.photo_to_produce) : null}::jsonb,
             idea = ${escolhida.idea}, cta = ${escolhida.cta}, product_code = ${escolhida.product_code}, date_ref = ${escolhida.date_ref}, why = ${escolhida.why},
             trial_reel = ${escolhida.trial_reel}, checks = ${JSON.stringify(escolhida.checks)}::jsonb, status = 'trocado',
             alternatives_status = null, alternatives = null, alternatives_error = null, alternatives_requested_at = null, updated_at = ${quando}::timestamptz
       where id = ${itemId} and plan_id = ${id}`);
    await tx.execute(sql`update liame.content_plan set updated_at = ${quando}::timestamptz where id = ${id}`);
    return this.detalhe(auth, id);
  }
}
