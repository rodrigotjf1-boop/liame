import type { ContentPlanCampaign, ContentPlanCampaignsResponse, ContentPlanCampaignsSummary, ContentPlanHighlightCampaign, HighlightCandidate } from '@liame/contracts';
import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { regemCupomConnector } from '../actions/regem-cupom.js';
import { CupomDaCampanhaNova, OBJETIVOS_DO_TOPO, type ObjetivoDaCampanhaNova } from '../campanhas/campanha-nova-plano.js';
import { type AuthContext, currentTx } from '../context/request-context.js';
import { AppProblem } from '../errors/problems.js';
import { FlagService } from '../flags/flag.service.js';
import { razao, ResultsService } from '../results/results.service.js';
import { destaqueDoPlano, escolherODestaque, horaDaEscolha, situacaoDaCampanhaDoDestaque } from './campanha-do-destaque.js';
import {
  candidatoNoContrato,
  candidatosDaSemana,
  cupomDaCampanhaDoDestaque,
  cupomNoContrato,
  escolhasDoPlano,
  itensDoDestaque,
  lerPlanoDoDestaque,
  type PlanoDoDestaque,
  produtoDaOfertaDoPlano,
} from './campanha-do-destaque-leitura.js';
import { ConteudoService, FLAG_DO_PLANO_DE_CONTEUDO } from './conteudo.service.js';
import { diaNoFuso, segundaDaSemana, somarDias } from './pecas.js';
import { SugestoesDeCampanhaService } from './sugestoes-de-campanha.service.js';

// As campanhas do plano de conteúdo (PC9, parte 3; P50, D-PC-59, D-PC-60, D-PC-63 e D-PC-64): a campanha do destaque no
// calendário (a situação, a próxima escolha, os posts que concorrem, as escolhas feitas com a régua e o cupom exclusivo
// como sairia agora) e as campanhas que nasceram das sugestões do plano, com os números que o Liame já guarda: a verba
// gasta (a leitura da Meta, a mesma de Resultados), os pedidos confirmados e a receita no caixa do Regem (o modelo de
// atribuição de Resultados: pelo link e pelo cupom exclusivo), os usos do cupom (a leitura do Regem) e o ritmo da semana.
// Só leitura, sem IA e sem chamar a Meta. Quem vê as campanhas (`campanhas.ver`) vê os números; sem ela, só quantas
// (D-PC-63).

type LinhaDaCampanha = {
  id: string;
  name: string;
  origin: { suggestion_kind?: string; reason?: string; used_at?: string } | null;
  instagram_media_id: string | null;
  instagram_media_kind: string | null;
  published_at: Date | string | null;
  objective: ObjetivoDaCampanhaNova;
  status: string;
  active: boolean;
  activated_at: Date | string;
  created_at: Date | string;
  end_date: string | null;
  daily_budget_micros: string;
  campaign_id: string | null;
  meta_campaign_id: string | null;
  meta_adset_id: string | null;
  coupon: unknown;
  coupon_created_at: Date | string | null;
  coupon_deactivated_at: Date | string | null;
  coupon_uses: number | null;
  action_id: string | null;
};

const DIA_MS = 86_400_000;
const diasEntre = (de: string, ate: string): number => Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / DIA_MS);

/** O alcance de 30 dias lido da Meta para uma campanha (P23) e as impressões dos anúncios dela na mesma janela. */
export type AlcanceLido = { ate: string; pessoas: number; impressoes: number };

/** A janela do alcance de 30 dias: do 29º dia antes de `ate` até `ate` (os 30 dias completos até a véspera da leitura). */
export const DIAS_DO_ALCANCE = 30;

/**
 * O alcance e a frequência da campanha (P50), por conta pura: só quando a campanha começou dentro da janela de 30 dias da
 * leitura (aí o alcance de 30 dias é o da campanha inteira até `ate`; o de antes não se soma) e com alguém alcançado. A
 * frequência é a das impressões sobre o alcance, com duas casas (a régua de `razao`).
 */
export function alcanceDaCampanha(inicio: string, lido: AlcanceLido | undefined): ContentPlanCampaign['reach'] {
  if (!lido || lido.pessoas <= 0) return null;
  if (inicio < somarDias(lido.ate, -(DIAS_DO_ALCANCE - 1)) || inicio > lido.ate) return null;
  return { people: lido.pessoas, impressions: lido.impressoes, frequency: razao(BigInt(lido.impressoes), BigInt(lido.pessoas)), to: lido.ate };
}

/** A situação da campanha no cartão: no ar, pausada, terminou (o fim passou), ou o que a campanha nova diz. */
export function situacaoDaCampanhaDoPlano(c: { status: string; active: boolean; end_date: string | null }, hoje: string): string {
  if (c.status !== 'criada') return c.status;
  if (c.end_date && c.end_date < hoje) return 'terminou';
  return c.active ? 'no_ar' : 'pausada';
}

/**
 * O resumo das campanhas do plano (D-PC-64), por conta pura: quantas e, para quem vê as campanhas, a verba gasta e a
 * planejada, os pedidos e a receita só das campanhas de pedidos (alcance e seguidores ficam sem pedido atribuído, D-RG-52),
 * o custo por pedido e o retorno no caixa (a receita sobre a verba das campanhas de pedidos). Sem `campanhas.ver`, só
 * quantas (D-PC-63).
 */
export function resumoDasCampanhas(items: readonly ContentPlanCampaign[], podeVerNumeros: boolean): Pick<ContentPlanCampaignsSummary, 'count' | 'totals' | 'items'> {
  if (!podeVerNumeros) return { count: items.length, totals: null, items: null };
  const dePedidos = items.filter((c) => c.orders !== null);
  const pedidos = dePedidos.reduce((t, c) => t + (c.orders ?? 0), 0);
  const gastoDosPedidos = dePedidos.reduce((t, c) => t + c.spend_micros, 0);
  const receita = dePedidos.reduce((t, c) => t + (c.revenue_micros ?? 0), 0);
  return {
    count: items.length,
    totals: {
      spend_micros: items.reduce((t, c) => t + c.spend_micros, 0),
      planned_micros: items.reduce((t, c) => t + (c.planned_micros ?? 0), 0),
      orders: pedidos,
      revenue_micros: receita,
      orders_campaigns: dePedidos.length,
      orders_spend_micros: gastoDosPedidos,
      cost_per_order_micros: pedidos > 0 && gastoDosPedidos > 0 ? Math.floor(gastoDosPedidos / pedidos) : null,
      return: razao(BigInt(receita), BigInt(gastoDosPedidos)),
    },
    items: [...items],
  };
}

@Injectable()
export class CampanhasDoPlanoService {
  constructor(
    private readonly flags: FlagService,
    private readonly conteudo: ConteudoService,
    private readonly sugestoes: SugestoesDeCampanhaService,
    private readonly results: ResultsService,
  ) {}

  async ler(auth: AuthContext, planId: string, agora = new Date()): Promise<ContentPlanCampaignsResponse> {
    if (!auth.tenantId) throw new AppProblem(403, 'sem-empresa-ativa', 'Escolha uma empresa', 'Selecione uma empresa com acesso ativo.');
    const plano = await lerPlanoDoDestaque(planId);
    if (!plano) throw new AppProblem(404, 'nao-encontrado', 'Não encontramos', 'Este plano não está nesta empresa.');
    const ligada = await this.flags.isEnabled(FLAG_DO_PLANO_DE_CONTEUDO, this.flags.context({ tenantId: auth.tenantId, userId: auth.userId, brandId: plano.brandId }));
    const highlight = ligada && (plano.status === 'aprovado' || plano.status === 'encerrado') ? await this.campanhaDoDestaque(auth, plano, agora) : null;
    return {
      plan_id: plano.id,
      generated_at: agora.toISOString(),
      timezone: plano.fuso,
      availability: { status: ligada ? 'disponivel' : 'desligado_pela_liame' },
      highlight,
      campaigns: await this.campanhas(plano, auth.permissions.has('campanhas.ver'), agora),
    };
  }

  /** A campanha do destaque do plano (D-PC-59 e D-PC-60): nula sem destaque e sem o objetivo "Divulgar um produto". */
  private async campanhaDoDestaque(auth: AuthContext, plano: PlanoDoDestaque, agora: Date): Promise<ContentPlanHighlightCampaign | null> {
    const destaque = destaqueDoPlano(plano);
    if (!destaque) return null;
    const tx = currentTx();
    const escolhas = (await escolhasDoPlano(plano.id)).filter((e) => e.status !== 'falhou');
    const { situacao, proxima } = situacaoDaCampanhaDoDestaque(plano, escolhas);
    const produto = await produtoDaOfertaDoPlano(this.conteudo, plano, destaque, agora);
    // Os posts que concorrem na próxima escolha: os do destaque da semana anterior a ela, com a régua de agora.
    const upcoming: HighlightCandidate[] =
      situacao === 'a_escolher' || situacao === 'sem_acima'
        ? escolherODestaque(await candidatosDaSemana(plano, destaque, produto, somarDias(proxima!, -7), agora), agora).linhas.map(candidatoNoContrato)
        : [];
    const sugestao = (
      await tx.execute<{ id: string; status: string; expires_at: Date | string | null }>(sql`
        select id, status, expires_at from liame.content_campaign_suggestion where plan_id = ${plano.id} and kind = 'destaque'`)
    ).rows[0];
    const proposta = (await this.sugestoes.contextoDaProposta(plano.tenantId, plano.brandId, plano.fuso, agora))('destaque', destaque.kind);
    const cupom = await cupomDaCampanhaDoDestaque({
      destaque,
      planoId: plano.id,
      unitId: proposta.unit_id,
      escritaLigada: await this.flags.isEnabled(regemCupomConnector.writeFlag, this.flags.context({ tenantId: plano.tenantId, userId: auth.userId, brandId: plano.brandId })),
      hoje: diaNoFuso(agora, plano.fuso),
    });
    return {
      kind: destaque.kind,
      label: destaque.label,
      status: situacao,
      next_choice: proxima,
      next_choice_at: proxima ? horaDaEscolha(proxima, plano.fuso).toISOString() : null,
      next_posts_from: proxima ? somarDias(proxima, -7) : null,
      item_ids: await itensDoDestaque(plano, destaque, produto),
      upcoming,
      choices: escolhas.map((e) => ({
        week_start: e.week_start,
        posts_from: e.posts_from,
        posts_to: somarDias(e.posts_from, 6),
        status: e.status,
        decided_at: e.decided_at ?? agora.toISOString(),
        candidates: e.candidates,
        chosen_media_id: e.chosen_media_id,
      })),
      suggestion: sugestao ? { id: sugestao.id, status: sugestao.status, expires_at: sugestao.expires_at ? new Date(sugestao.expires_at).toISOString() : null } : null,
      proposal: proposta,
      coupon: cupomNoContrato(cupom),
    };
  }

  /**
   * As campanhas que nasceram das sugestões do plano (D-PC-64): a do destaque do plano e as de "Impulsionar o que foi bem"
   * pedidas dentro do período dele, depois de ativadas na Meta ("quando uma sugestão vira campanha e é ativada, ela
   * aparece aqui"). Os números saem do que o Liame já guarda; nada é lido da Meta agora.
   */
  private async campanhas(plano: PlanoDoDestaque, podeVerNumeros: boolean, agora: Date): Promise<ContentPlanCampaignsSummary> {
    const tx = currentTx();
    const hoje = diaNoFuso(agora, plano.fuso);
    const linhas = (
      await tx.execute<LinhaDaCampanha>(sql`
        select c.id, c.name, c.origin, c.instagram_media_id, c.instagram_media_kind, im.published_at, c.objective, c.status, c.active, c.activated_at, c.created_at,
               c.end_date::text as end_date, c.daily_budget_micros::text as daily_budget_micros, k.id as campaign_id, c.meta_campaign_id, c.meta_adset_id,
               c.coupon, c.coupon_created_at, c.coupon_deactivated_at, cp.uses_count as coupon_uses, c.action_id
          from liame.ad_campaign_new c
          left join liame.content_campaign_suggestion s on s.id = c.suggestion_id
          left join liame.campaign k on k.tenant_id = c.tenant_id and k.connected_account_id = c.ad_account_id and k.external_id = c.meta_campaign_id
          left join liame.coupon cp on cp.id = c.coupon_id
          left join lateral (
            select x.published_at from liame.instagram_media x
             where c.instagram_media_id is not null and x.tenant_id = c.tenant_id and x.brand_id = c.brand_id and x.media_id = c.instagram_media_id
             order by x.read_at desc limit 1) im on true
         where c.brand_id = ${plano.brandId} and c.origin is not null and c.activated_at is not null
           and (s.plan_id = ${plano.id}
                or (coalesce(s.kind, c.origin->>'suggestion_kind') = 'post'
                    and ((c.origin->>'used_at')::timestamptz at time zone ${plano.fuso})::date between ${plano.de}::date and ${plano.ate}::date))
         order by c.activated_at, c.id`)
    ).rows;
    const vazio = (): ContentPlanCampaignsSummary => ({ ...resumoDasCampanhas([], podeVerNumeros), rhythm: null, period: null });
    if (!linhas.length) return vazio();

    // A verba e o caixa: o ciclo fechado de Resultados, do primeiro dia de campanha até hoje, no fuso da loja.
    const de = linhas.map((l) => diaNoFuso(new Date(l.activated_at), plano.fuso)).sort()[0]!;
    const ciclo = podeVerNumeros ? await this.results.closedLoop({ brand_id: plano.brandId, from: de <= hoje ? de : hoje, to: hoje }, agora) : null;
    const porCampanha = new Map((ciclo?.campaigns ?? []).map((c) => [c.campaign_id, c]));
    const ritmo = await this.ritmoDaSemana(plano, hoje);
    const alcances = podeVerNumeros ? await this.alcanceLido(plano.brandId, linhas.flatMap((l) => (l.campaign_id ? [l.campaign_id] : []))) : new Map<string, AlcanceLido>();

    const items: ContentPlanCampaign[] = linhas.map((l) => {
      const r = l.campaign_id ? porCampanha.get(l.campaign_id) : undefined;
      const inicio = diaNoFuso(new Date(l.activated_at), plano.fuso);
      const diaria = Number(l.daily_budget_micros);
      // Alcance e seguidores não têm pedido atribuído (D-RG-52).
      const semPedido = OBJETIVOS_DO_TOPO.includes(l.objective);
      const gasto = Number(r?.platform.spend_micros ?? 0);
      const pedidos = semPedido ? null : (r?.confirmed.orders ?? 0);
      const receita = semPedido ? null : Number(r?.confirmed.revenue_micros ?? 0);
      const cupom = l.coupon ? CupomDaCampanhaNova.safeParse(l.coupon) : null;
      return {
        id: l.id,
        name: l.name,
        origin_kind: l.origin?.suggestion_kind ?? 'post',
        origin_reason: l.origin?.reason ?? 'engajamento',
        instagram_media_id: l.instagram_media_id,
        instagram_kind: l.instagram_media_kind,
        published_at: l.published_at ? new Date(l.published_at).toISOString() : null,
        objective: l.objective,
        situation: situacaoDaCampanhaDoPlano(l, hoje),
        requested_at: l.origin?.used_at ?? new Date(l.created_at).toISOString(),
        starts_on: inicio,
        ends_on: l.end_date,
        daily_budget_micros: diaria,
        spend_micros: gasto,
        planned_micros: l.end_date ? diaria * Math.max(1, diasEntre(inicio, l.end_date) + 1) : null,
        orders: pedidos,
        revenue_micros: receita,
        cost_per_order_micros: pedidos && gasto > 0 ? Math.floor(gasto / pedidos) : null,
        return: receita === null ? null : razao(BigInt(receita), BigInt(gasto)),
        coupon: cupom?.success
          ? { code: cupom.data.code, status: l.coupon_deactivated_at ? 'desativado' : l.coupon_created_at ? 'criado' : 'a_criar', uses: l.coupon_uses === null ? null : Number(l.coupon_uses) }
          : null,
        in_rhythm: ritmo.recursos.has(`campanha:${l.meta_campaign_id}`) || ritmo.recursos.has(`conjunto:${l.meta_adset_id}`),
        action_id: l.action_id,
        reach: alcanceDaCampanha(inicio, l.campaign_id ? alcances.get(l.campaign_id) : undefined),
      };
    });
    const resumo = resumoDasCampanhas(items, podeVerNumeros);
    return {
      ...resumo,
      rhythm: podeVerNumeros && ritmo.semana ? { week_from: ritmo.semana, in_rhythm: items.filter((c) => c.in_rhythm).length, warnings: ritmo.avisos, checked_on: ritmo.conferidoEm } : null,
      period: podeVerNumeros ? { from: de <= hoje ? de : hoje, to: hoje } : null,
    };
  }

  /**
   * O alcance de 30 dias mais recente de cada campanha (a leitura da Meta de Resultados, P23: `reach_30d` por campanha, com
   * `metric_date` = o último dia da janela) e as impressões dos anúncios dela na mesma janela (a leitura diária por
   * anúncio, que sobe para a campanha pelo grupo, como em Resultados). Só as contas da Meta da marca; nada é lido da Meta agora.
   */
  private async alcanceLido(brandId: string, campanhas: readonly string[]): Promise<Map<string, AlcanceLido>> {
    if (!campanhas.length) return new Map();
    const linhas = (
      await currentTx().execute<{ campaign_id: string; ate: string; pessoas: string; impressoes: string | null }>(sql`
        with contas as (
          select id from liame.connected_account where brand_id = ${brandId} and provider = 'meta_ads'
        ),
        alcance as (
          select distinct on (ml.entity_id) ml.entity_id as campaign_id, ml.metric_date, ml.metric_value
            from liame.metric_latest ml
            join contas c on c.id = ml.connected_account_id
           where ml.level = 'campaign' and ml.metric_name = 'reach_30d' and ml.attribution_window = ''
             and ml.entity_id = any(${`{${campanhas.join(',')}}`}::uuid[])
           order by ml.entity_id, ml.metric_date desc
        )
        select a.campaign_id, to_char(a.metric_date, 'YYYY-MM-DD') as ate, round(a.metric_value)::text as pessoas,
               (select round(sum(m.metric_value))::text
                  from liame.ad_group g
                  join liame.ad an on an.ad_group_id = g.id
                  join liame.metric_latest m on m.level = 'ad' and m.entity_id = an.id and m.connected_account_id = an.connected_account_id
                 where g.campaign_id = a.campaign_id and m.metric_name = 'impressions' and m.attribution_window = ''
                   and m.metric_date between a.metric_date - ${DIAS_DO_ALCANCE - 1}::int and a.metric_date) as impressoes
          from alcance a`)
    ).rows;
    return new Map(linhas.map((l) => [l.campaign_id, { ate: l.ate, pessoas: Number(l.pessoas), impressoes: Number(l.impressoes ?? 0) }]));
  }

  /** O ritmo da semana aprovado da marca (R7), nesta semana: as campanhas e os conjuntos dele e os avisos da última conferência. */
  private async ritmoDaSemana(plano: PlanoDoDestaque, hoje: string): Promise<{ semana: string | null; recursos: Set<string>; avisos: number; conferidoEm: string | null }> {
    const semana = segundaDaSemana(hoje);
    const r = (
      await currentTx().execute<{ plan: { campanhas?: Array<{ recurso?: string }> }; avisos: number | null; conferido: string | null }>(sql`
        select r.plan,
               (select jsonb_array_length(k.warnings) from liame.budget_rhythm_check k where k.rhythm_id = r.id order by k.checked_on desc limit 1) as avisos,
               (select to_char(k.checked_on, 'YYYY-MM-DD') from liame.budget_rhythm_check k where k.rhythm_id = r.id order by k.checked_on desc limit 1) as conferido
          from liame.budget_rhythm r
         where r.brand_id = ${plano.brandId} and r.week_start = ${semana}::date and r.status = 'aprovado'
         order by r.created_at desc limit 1`)
    ).rows[0];
    if (!r) return { semana: null, recursos: new Set(), avisos: 0, conferidoEm: null };
    return { semana, recursos: new Set((r.plan.campanhas ?? []).flatMap((c) => (c.recurso ? [c.recurso] : []))), avisos: Number(r.avisos ?? 0), conferidoEm: r.conferido };
  }
}
