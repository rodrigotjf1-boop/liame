import { MISTER_PLAN_LIMITS, type MisterPlanRequest, type MisterPlanRequestsResponse, type UpdateMisterPlanSettingsRequest } from '@liame/contracts';
import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { contaConectada } from '../connections/conectada.js';
import { ESCOPO_DO_PEDIDO_DE_PLANO } from '../connectors/regem/pedido-de-plano.js';
import { type AuthContext, auditDetail, currentTx } from '../context/request-context.js';
import { AppProblem } from '../errors/problems.js';
import { FlagService } from '../flags/flag.service.js';
import { FLAG_DO_PLANO_DE_CONTEUDO } from './conteudo.service.js';
import { diaNoFuso } from './pecas.js';
import { DIAS_DOS_PEDIDOS, dolares, LIMITE_DE_CUSTO_PADRAO, LIMITE_DO_MES_PADRAO, mesDoDia, postagensPedidas } from './pedido-pelo-mister.js';
import { FLAG_DO_RESUMO_MISTER } from './resumo-mister.js';

// Os pedidos de plano pelo Mister, na tela Contas conectadas › Regem (P55; §20 de `docs/plano-conteudo.md`; D-PC-97 a
// D-PC-102; migration 0210). Ver (quem vê as contas): a escolha da marca, os limites, quantos já valeram neste mês e os
// pedidos dos últimos 90 dias com o que aconteceu. Ligar, desligar e mudar os limites (quem conecta as contas): vale a
// partir do próximo pedido. Tudo na transação da requisição, com a auditoria da rota e o antes e o depois daqui. Quem busca
// os pedidos e responde ao Regem é a rotina do worker (`worker/pedidos-pelo-mister.service.ts`).

type Escolha = {
  enabled: boolean;
  enabled_at: Date | string | null;
  enabled_by_name: string | null;
  cost_limit_usd_micros: string;
  monthly_limit: number;
};
type LinhaDoPedido = {
  id: string;
  de: string;
  ate: string;
  status: string;
  reason: string | null;
  detail: string | null;
  notes: string[] | null;
  formats: { quantidade: number }[];
  requester_name: string;
  requested_at: Date | string;
  plano_id: string | null;
  plano_status: string | null;
  custo: string | null;
  approved_at: Date | string | null;
  approved_by_name: string | null;
  postagens: number | null;
  total: number;
};
type Marca = { fuso: string; conectada: boolean; liberada: boolean };

const iso = (d: Date | string | null): string | null => (d === null ? null : new Date(d).toISOString());

@Injectable()
export class PedidosPeloMisterService {
  constructor(private readonly flags: FlagService) {}

  /** A marca, o fuso dela (o da primeira loja) e a ligação com o Regem: conectada e com a permissão dos pedidos. */
  private async marca(brandId: string): Promise<Marca> {
    const m = (
      await currentTx().execute<Marca>(sql`
        select coalesce((select u.timezone from liame.unit u where u.brand_id = b.id order by u.created_at, u.id limit 1), 'America/Sao_Paulo') as fuso,
               exists (select 1 from liame.connected_account a where a.brand_id = b.id and a.provider = 'regem' and ${contaConectada('a')}) as conectada,
               exists (select 1 from liame.connected_account a
                        where a.brand_id = b.id and a.provider = 'regem' and ${contaConectada('a')}
                          and jsonb_typeof(a.provider_attributes -> 'escopos') = 'array'
                          and a.provider_attributes -> 'escopos' ? ${ESCOPO_DO_PEDIDO_DE_PLANO}) as liberada
          from liame.brand b
         where b.id = ${brandId} and b.archived_at is null`)
    ).rows[0];
    if (!m) throw new AppProblem(404, 'nao-encontrado', 'Não encontramos', 'Marca não encontrada nesta empresa.');
    return m;
  }

  /** As funções da distribuição que esta usa: o resumo ao Mister (a ligação com ele) e o plano de conteúdo. */
  private async funcoesLigadas(auth: AuthContext, brandId: string): Promise<boolean> {
    const ctx = this.flags.context({ tenantId: auth.tenantId!, brandId });
    return (await this.flags.isEnabled(FLAG_DO_RESUMO_MISTER, ctx)) && (await this.flags.isEnabled(FLAG_DO_PLANO_DE_CONTEUDO, ctx));
  }

  private async escolha(brandId: string, travar = false): Promise<Escolha> {
    const r = await currentTx().execute<Escolha>(sql`
      select s.enabled, s.enabled_at, (select u.name from liame.app_user u where u.id = s.enabled_by) as enabled_by_name,
             s.cost_limit_usd_micros::text as cost_limit_usd_micros, s.monthly_limit
        from liame.mister_plan_setting s
       where s.brand_id = ${brandId} ${travar ? sql`for update of s` : sql``}`);
    // Sem a linha, a marca nunca mexeu: desligada, com os limites de início.
    return r.rows[0] ?? { enabled: false, enabled_at: null, enabled_by_name: null, cost_limit_usd_micros: String(LIMITE_DE_CUSTO_PADRAO), monthly_limit: LIMITE_DO_MES_PADRAO };
  }

  async ler(auth: AuthContext, brandId: string, agora = new Date()): Promise<MisterPlanRequestsResponse> {
    const tx = currentTx();
    const m = await this.marca(brandId);
    const disponivel = m.conectada && (await this.funcoesLigadas(auth, brandId));
    const e = await this.escolha(brandId);
    const usados = Number(
      (
        await tx.execute<{ n: number }>(sql`
          select count(*)::int as n from liame.mister_plan_request
           where brand_id = ${brandId} and counted_month = ${mesDoDia(diaNoFuso(agora, m.fuso))}::date`)
      ).rows[0]!.n,
    );
    // O período e as postagens são os do plano que nasceu, depois de montado; antes disso, e sem plano, os do pedido.
    const linhas = (
      await tx.execute<LinhaDoPedido>(sql`
        select q.id, to_char(coalesce(p.from_day, q.period_from), 'YYYY-MM-DD') as de, to_char(coalesce(p.to_day, q.period_to), 'YYYY-MM-DD') as ate,
               q.status, q.reason, q.detail, q.notes, q.formats, q.requester_name, q.requested_at,
               p.id as plano_id, p.status as plano_status, p.ai_cost_usd_micros::text as custo, p.approved_at,
               (select u.name from liame.app_user u where u.id = p.approved_by) as approved_by_name,
               case when p.id is not null and p.status not in ('montando', 'falhou') then
                 (select count(*)::int from liame.content_plan_item i where i.plan_id = p.id and i.status in ('proposto', 'trocado', 'aprovado')) end as postagens,
               count(*) over ()::int as total
          from liame.mister_plan_request q
          left join liame.content_plan p on p.id = q.content_plan_id and p.tenant_id = q.tenant_id
         where q.brand_id = ${brandId} and q.requested_at > ${agora.toISOString()}::timestamptz - make_interval(days => ${DIAS_DOS_PEDIDOS})
         order by q.requested_at desc, q.id desc
         limit ${MISTER_PLAN_LIMITS.history_items}`)
    ).rows;
    return {
      brand_id: brandId,
      available: disponivel,
      enabled: e.enabled,
      permission: m.liberada ? 'liberada' : 'falta',
      cost_limit_usd_micros: Number(e.cost_limit_usd_micros),
      monthly_limit: Number(e.monthly_limit),
      used_this_month: usados,
      enabled_by: e.enabled ? e.enabled_by_name : null,
      enabled_at: e.enabled ? iso(e.enabled_at) : null,
      requests: linhas.map(paraResposta),
      requests_total: Number(linhas[0]?.total ?? 0),
    };
  }

  /** Ligar, desligar ou mudar os limites (D-PC-99): o que não veio continua como está, e vale do próximo pedido em diante. */
  async salvar(auth: AuthContext, body: UpdateMisterPlanSettingsRequest, agora = new Date()): Promise<MisterPlanRequestsResponse> {
    const m = await this.marca(body.brand_id);
    // Desligar sempre pode; ligar, só onde a função existe: a marca com a loja do Regem e as funções da Liame ligadas.
    if (body.enabled && !(m.conectada && (await this.funcoesLigadas(auth, body.brand_id)))) {
      throw new AppProblem(
        409,
        'funcao-desligada',
        'Ainda não dá para ligar',
        m.conectada ? 'Os pedidos de plano pelo Mister ainda não estão ligados para esta empresa.' : 'Conecte uma loja do Regem nesta marca antes de ligar os pedidos pelo Mister.',
      );
    }
    const tx = currentTx();
    const quando = agora.toISOString();
    // A linha nasce antes da trava: dois cliques ao mesmo tempo passam um de cada vez, e o antes da auditoria é o de verdade.
    await tx.execute(sql`
      insert into liame.mister_plan_setting (brand_id, tenant_id, created_at, updated_at) values (${body.brand_id}, ${auth.tenantId}, ${quando}::timestamptz, ${quando}::timestamptz)
      on conflict (brand_id) do nothing`);
    const antes = await this.escolha(body.brand_id, true);
    const custo = body.cost_limit_usd_micros ?? Number(antes.cost_limit_usd_micros);
    const porMes = body.monthly_limit ?? Number(antes.monthly_limit);
    // Quem ligou é quem responde pelos planos (o plano fica em nome dessa pessoa): mudar os limites não troca o nome.
    const ligouAgora = body.enabled && !antes.enabled;
    await tx.execute(sql`
      update liame.mister_plan_setting
         set enabled = ${body.enabled}, cost_limit_usd_micros = ${custo}, monthly_limit = ${porMes}, updated_by = ${auth.userId}, updated_at = ${quando}::timestamptz
             ${ligouAgora ? sql`, enabled_by = ${auth.userId}, enabled_at = ${quando}::timestamptz` : sql``}
       where brand_id = ${body.brand_id}`);
    const forma = (ligado: boolean, micros: number, mes: number) => ({ enabled: ligado, cost_limit_usd_micros: micros, monthly_limit: mes });
    auditDetail({
      resourceId: body.brand_id,
      before: forma(antes.enabled, Number(antes.cost_limit_usd_micros), Number(antes.monthly_limit)),
      after: forma(body.enabled, custo, porMes),
    });
    return this.ler(auth, body.brand_id, agora);
  }
}

function paraResposta(l: LinhaDoPedido): MisterPlanRequest {
  return {
    id: l.id,
    from: l.de,
    to: l.ate,
    posts: l.postagens ?? postagensPedidas(l.formats),
    status: l.status,
    reason: l.reason,
    detail: l.detail,
    notes: l.notes ?? [],
    requested_by: l.requester_name,
    requested_at: iso(l.requested_at)!,
    plan: l.plano_id
      ? { id: l.plano_id, status: l.plano_status!, ai_cost_usd: dolares(l.custo), approved_at: iso(l.approved_at), approved_by: l.approved_by_name }
      : null,
  };
}
