import type { ActionStatus, AttentionRecommendation, ClosedLoopAttentionResponse } from '@liame/contracts';
import { uuidv7 } from '@liame/database';
import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { nomeDaPlataforma, textoDoGastoAcima, verbaDaLeitura } from '../actions/conferencia-do-gasto.js';
import { textoDoAvisoDoRitmo } from '../campanhas/ritmo-avisos.js';
import { avisosGravadosDoRitmo } from '../campanhas/ritmo-conferido.js';
import { avisosDoTesteDasMarcas, textoDoAvisoDoTeste } from '../campanhas/teste-avisos.js';
import { avisosDoTesteDeRegiaoDasMarcas, textoDoAvisoDoTesteDeRegiao } from '../campanhas/teste-regiao-avisos.js';
import { CONNECTORS } from '../actions/connectors.js';
import { MODELO_PADRAO } from '../attribution/motor.js';
import { ESCOPO_DATA_MANAGER } from '../connectors/google-ads/data-manager.js';
import { type AuthContext, auditDetail, currentTx } from '../context/request-context.js';
import { FLAG_CONVERSOES_GOOGLE, type TipoDaFalha } from '../conversoes/conversoes-google.js';
import { estaRecusando, JANELA_DAS_RECUSAS_DIAS } from '../conversoes/recusando.js';
import { AppProblem } from '../errors/problems.js';
import { FlagService } from '../flags/flag.service.js';
import { KillSwitchService } from '../kill-switch/kill-switch.service.js';
import { LinksService } from '../links/links.service.js';
import { custoConhecido } from '../orders/custo.js';
import type { LoadedPolicy } from '../policy/engine.js';
import { carregarPoliticas } from '../policy/policy.service.js';
import { modoDaAcao, mostraNaAtencao } from '../sombra/autonomia.js';
import { ajustesQueEsperamDasMarcas, avisoDoAjuste } from '../conteudo/ajuste-na-atencao.js';
import { FLAG_DO_PLANO_DE_CONTEUDO } from '../conteudo/conteudo.service.js';
import { planosNoFimDasMarcas } from '../conteudo/fim-do-plano.js';
import { pedidoDaRecomendacao } from '../sombra/pedido.js';
import type { AcaoSombra } from '../sombra/regras.js';
import {
  avisoAnunciosSemRastreio,
  avisoCampanhaSemPedido,
  avisoCampanhasSemCupom,
  avisoCupomSemUso,
  avisoMargemDesconhecida,
  avisoPlataformaCaixa,
  avisoPlataformaNaoInformada,
  avisoSemRegem,
  avisosDaFonte,
  avisoVendasAoGoogleRecusadas,
  avisoVendasAoGoogleSemPermissao,
  avisoVendasNaoMedidas,
  type ItemCiclo,
  LIMIARES,
  ordenarCiclo,
  plataformaIntegrada,
  reais,
} from './atencao-ciclo.js';
import { avisoCustoPorPedido, avisoGastoDaCampanha, avisoVendasForaDoNormal, DIAS_DA_SERIE, diaNoFuso, lidaHoje, menosDias, type VendasDoDia } from './fora-do-normal.js';
import { avisoDaSugestao, type SugestaoDaSombra } from './sugestoes-da-sombra.js';

// Atenção do ciclo fechado (A2.5, F9): calculada na hora, na transação da requisição e sob a RLS da empresa,
// em poucas consultas de conjunto para todas as marcas pedidas (só a conferência do rastreio é por marca, e só
// para a marca com loja no cardápio do Regem). As regras e os textos são funções puras (`atencao-ciclo.ts` e,
// para o que saiu do normal, `fora-do-normal.ts`).

const FUSO_PADRAO = 'America/Sao_Paulo';
/** Os provedores que gastam dinheiro de mídia de verdade: só as mudanças neles têm o gasto conferido (X4). */
const PROVEDORES_QUE_GASTAM = Object.values(CONNECTORS)
  .filter((c) => c.requiresSpendLimits)
  .map((c) => c.provider);

type LinhaLoja = {
  id: string;
  brand_id: string;
  name: string;
  status: string;
  status_reason: string | null;
  timezone: string | null;
  unit_id: string | null;
  unit_name: string | null;
  order_platform: string | null;
  escopos: string[] | null;
  pedidos_lidos_em: Date | string | null;
};

/**
 * Quem lê a Atenção pela tela (A4, X3): a tela da Atenção e o Resumo (PC8, arremate). Com ele, cada sugestão do Gestor de
 * tráfego leva a recomendação por trás dela: como pedir a mudança e o pedido que já nasceu dela, conforme o que a pessoa
 * pode; e os avisos do ritmo, do teste e do ajuste do plano levam o caminho de cada um. Sem ele (a revisão da semana, a
 * leitura da IA), os avisos vão só com o texto.
 */
export interface LeitorDaAtencao {
  userId: string;
  /**
   * Pode pedir ação em campanha (`campanhas.operar`): só então a resposta diz como pedir. É também quem cria post e pede o
   * plano de conteúdo: só para ele o aviso do fim do plano manda tocar em "Planejar o próximo" (PC8, arremate).
   */
  podePedir: boolean;
  /** Vê os pedidos de ação (`campanhas.ver`). */
  vePedidos: boolean;
  /**
   * Aprova post (`acoes.aprovar`): decide o ajuste da semana do plano de conteúdo (PC8, parte 2). Só então o aviso dele diz
   * "a sua decisão" (V128).
   */
  podeAprovar?: boolean;
}

/**
 * Quem lê a Atenção, pelas permissões da sessão: a mesma régua na rota da Atenção e no Resumo (PC8, arremate), para que
 * os caminhos dos avisos e as frases de "quem decide" sigam a pessoa nas duas telas.
 */
export function leitorDaAtencao(auth: AuthContext): LeitorDaAtencao {
  return {
    userId: auth.userId,
    podePedir: auth.permissions.has('campanhas.operar'),
    vePedidos: auth.permissions.has('campanhas.ver'),
    // Quem aprova post decide o ajuste da semana do plano de conteúdo (PC8, parte 2): o aviso dele diz "a sua decisão".
    podeAprovar: auth.permissions.has('acoes.aprovar'),
  };
}

@Injectable()
export class AtencaoCicloService {
  constructor(
    private readonly links: LinksService,
    private readonly flags: FlagService,
    private readonly switches: KillSwitchService,
  ) {}

  /**
   * "Agora não" (A4, X8): a pessoa viu a recomendação do Gestor de tráfego e não quis a mudança. Fica o registro de
   * quem dispensou (`human_override`, a tabela que a sombra já previa para isso), e a recomendação sai da Atenção e do
   * Resumo; no modo Aprovação, ele não faz o pedido dela. A recomendação continua aberta para a sombra comparar depois
   * o que teria acontecido. Dispensar de novo não grava outra vez. Com um pedido dela em andamento, não há o que
   * dispensar: quem decide é a aprovação.
   */
  async dispensar(auth: AuthContext, id: string): Promise<void> {
    const tx = currentTx();
    if (!auth.tenantId) throw new AppProblem(403, 'sem-empresa-ativa', 'Escolha uma empresa', 'Selecione uma empresa com acesso ativo.');
    // A linha da recomendação fica travada: dois cliques juntos não gravam duas vezes, e o pedido que nasce ao mesmo tempo espera.
    const r = await tx.execute<{ status: string; tool: string; ja: boolean; pedido: string | null }>(sql`
      select d.status, d.tool,
             exists (select 1 from liame.human_override o where o.shadow_decision_id = d.id) as ja,
             (select r.id from liame.action_request r
               where r.shadow_decision_id = d.id and r.tenant_id = d.tenant_id and r.status in ('aguardando_aprovacao', 'aprovada', 'executando')
               order by r.created_at desc limit 1) as pedido
        from liame.shadow_decision d
       where d.id = ${id} and d.tenant_id = ${auth.tenantId}
         for update of d`);
    const rec = r.rows[0];
    if (!rec) throw new AppProblem(404, 'nao-encontrado', 'Não encontramos', 'Recomendação não encontrada nesta empresa.');
    if (rec.ja) return;
    if (rec.status !== 'aberta') throw new AppProblem(409, 'recomendacao-encerrada', 'Esta recomendação já foi encerrada', 'A recomendação não está mais em aberto: atualize a tela.');
    if (rec.pedido) {
      throw new AppProblem(409, 'recomendacao-ja-pedida', 'Esta mudança já foi pedida', 'Já há um pedido desta recomendação em andamento. Para não seguir com ele, recuse ou cancele o pedido em Aprovações.');
    }
    await tx.execute(sql`
      insert into liame.human_override (id, tenant_id, shadow_decision_id, user_id, recommended_action, executed_action, reason_code)
      values (${uuidv7()}, ${auth.tenantId}, ${id}, ${auth.userId}, ${rec.tool}, null, 'agora_nao')`);
    auditDetail({ resourceId: id, after: { dismissed: true, tool: rec.tool, reason_code: 'agora_nao' } });
  }

  async atencao(brandId: string | undefined, agora = new Date(), leitor: LeitorDaAtencao | null = null): Promise<ClosedLoopAttentionResponse> {
    const tx = currentTx();
    const linhasDasMarcas = (
      await tx.execute<{ id: string; tenant_id: string }>(sql`
        select id, tenant_id from liame.brand where archived_at is null ${brandId ? sql`and id = ${brandId}` : sql``} order by created_at, id`)
    ).rows;
    const marcas = linhasDasMarcas.map((m) => m.id);
    if (brandId && !marcas.length) throw new AppProblem(404, 'nao-encontrado', 'Não encontramos', 'Marca não encontrada nesta empresa.');
    if (!marcas.length) return { items: [], generated_at: agora.toISOString() };
    // A janela dos avisos de campanha são os últimos 7 dias COMPLETOS, os mesmos da explicação (I4): o gasto
    // de cada dia fechado da conta de anúncio e os pedidos do começo desse primeiro dia (no fuso da loja) até
    // agora. O pedido de hoje já conta: um uso do cupom hoje desfaz o aviso.
    const instante = agora.toISOString();
    /** Limite que o índice de `confirmed_at` usa; o corte exato, por dia, vem na condição seguinte de cada consulta. */
    const desdeAmplo = new Date(agora.getTime() - (LIMIARES.dias + 2) * 86_400_000).toISOString();

    // 1. As lojas do Regem (com a leitura dos pedidos e a plataforma informada) e as marcas com conta de anúncio.
    const lojas = await tx.execute<LinhaLoja>(sql`
      select a.id, a.brand_id, a.name, a.status, a.status_reason, a.timezone, a.unit_id, u.name as unit_name, u.order_platform,
             array(select jsonb_array_elements_text(case when jsonb_typeof(a.provider_attributes -> 'escopos') = 'array' then a.provider_attributes -> 'escopos' else '[]'::jsonb end)) as escopos,
             s.last_success_at as pedidos_lidos_em
        from liame.connected_account a
        left join liame.unit u on u.id = a.unit_id
        left join liame.sync_state s on s.connected_account_id = a.id and s.dataset = 'pedidos'
       where a.provider = 'regem' and a.disconnected_at is null and a.brand_id in ${marcas}
       order by u.name nulls last, a.name, a.id`);
    const comMidia = new Set(
      (
        await tx.execute<{ brand_id: string }>(sql`
          select distinct brand_id from liame.connected_account
           where provider in ('meta_ads', 'google_ads') and disconnected_at is null and brand_id in ${marcas}`)
      ).rows.map((l) => l.brand_id),
    );

    // 2. Campanhas ativas, com o gasto e o que a plataforma informa nos 7 dias completos (no dia da conta de anúncio).
    const campanhas = await tx.execute<{ id: string; name: string; provider: string; brand_id: string; conta: string; gasto: string; valor: string }>(sql`
      with metricas as (
        select coalesce(g.campaign_id, cd.id) as campaign_id, ml.metric_name, sum(ml.metric_value) as total
          from liame.metric_latest ml
          join liame.connected_account a on a.id = ml.connected_account_id
          left join liame.ad ad on ml.level = 'ad' and ad.id = ml.entity_id
          left join liame.ad_group g on g.id = ad.ad_group_id
          left join liame.campaign cd on ml.level = 'campaign' and cd.id = ml.entity_id
         where a.brand_id in ${marcas} and a.provider in ('meta_ads', 'google_ads') and a.disconnected_at is null
           and ((a.provider = 'meta_ads' and ml.level = 'ad') or (a.provider = 'google_ads' and ml.level = 'campaign'))
           and ((ml.metric_name = 'spend' and ml.attribution_window = '')
             or (a.provider = 'meta_ads' and ml.attribution_window = '7d_click' and ml.metric_name = 'purchase_value')
             or (a.provider = 'google_ads' and ml.attribution_window = 'padrao' and ml.metric_name = 'conversions_value'))
           and ml.metric_date >= (${instante}::timestamptz at time zone coalesce(a.timezone, ${FUSO_PADRAO}))::date - ${LIMIARES.dias}::int
           and ml.metric_date < (${instante}::timestamptz at time zone coalesce(a.timezone, ${FUSO_PADRAO}))::date
         group by 1, 2
      )
      select c.id, c.name, c.provider, a.brand_id, a.id as conta,
             coalesce(round((select m.total from metricas m where m.campaign_id = c.id and m.metric_name = 'spend') * 1000000), 0)::bigint::text as gasto,
             coalesce(round((select sum(m.total) from metricas m where m.campaign_id = c.id and m.metric_name <> 'spend') * 1000000), 0)::bigint::text as valor
        from liame.campaign c join liame.connected_account a on a.id = c.connected_account_id
       where a.brand_id in ${marcas} and a.provider in ('meta_ads', 'google_ads') and a.disconnected_at is null
         and (c.status = 'ativa' or exists (select 1 from metricas m where m.campaign_id = c.id))
       order by c.name, c.id`);
    const ativas = await tx.execute<{ id: string }>(sql`
      select c.id from liame.campaign c join liame.connected_account a on a.id = c.connected_account_id
       where a.brand_id in ${marcas} and a.provider in ('meta_ads', 'google_ads') and a.disconnected_at is null and c.status = 'ativa'`);
    const campanhaAtiva = new Set(ativas.rows.map((c) => c.id));

    // 3. Cupons exclusivos em vigor, com os pedidos confirmados da janela com o código.
    const cupons = await tx.execute<{ code: string; campaign_id: string; linked_at: Date | string; brand_id: string; usos: number }>(sql`
      select cp.code, cc.campaign_id, cc.linked_at, a.brand_id,
             (select count(*)::int from liame.order_fact o
               where o.tenant_id = cp.tenant_id and o.coupon_code = cp.code and o.connected_account_id = cp.connected_account_id
                 and o.status = 'confirmado' and o.confirmed_at >= ${desdeAmplo}::timestamptz
                 and (o.confirmed_at at time zone coalesce(a.timezone, ${FUSO_PADRAO}))::date
                     >= (${instante}::timestamptz at time zone coalesce(a.timezone, ${FUSO_PADRAO}))::date - ${LIMIARES.dias}::int) as usos
        from liame.campaign_coupon cc
        join liame.coupon cp on cp.id = cc.coupon_id
        join liame.connected_account a on a.id = cp.connected_account_id
       where cc.exclusive and cc.linked_at <= now() and (cc.unlinked_at is null or cc.unlinked_at > now())
         and cp.removed_at is null and a.disconnected_at is null and a.brand_id in ${marcas}
       order by cc.linked_at, cc.id`);

    // 4. O que o caixa confirmou e ficou com campanha na janela, e quanto disso tem margem desconhecida.
    const caixa = await tx.execute<{ brand_id: string; campaign_id: string | null; provider: string | null; n: number; receita: string; sem_margem: string }>(sql`
      with pedidos as (
        select o.id, o.brand_id, o.revenue_micros - o.refunded_micros as liquido
          from liame.order_fact o
          join liame.connected_account a on a.id = o.connected_account_id
         where o.brand_id in ${marcas} and o.status = 'confirmado' and o.confirmed_at >= ${desdeAmplo}::timestamptz
           and (o.confirmed_at at time zone coalesce(a.timezone, ${FUSO_PADRAO}))::date
               >= (${instante}::timestamptz at time zone coalesce(a.timezone, ${FUSO_PADRAO}))::date - ${LIMIARES.dias}::int
      ),
      custos as (
        select i.order_id, bool_and(${custoConhecido('i')}) as conhecido, count(*) as n
          from liame.order_item_fact i join pedidos p on p.id = i.order_id
         where i.removed_at is null
         group by 1
      )
      select p.brand_id, r.campaign_id, r.provider, count(*)::int as n, sum(p.liquido)::text as receita,
             coalesce(sum(p.liquido) filter (where not (coalesce(c.conhecido, false) and coalesce(c.n, 0) > 0)), 0)::text as sem_margem
        from pedidos p
        join liame.attribution_result r on r.order_id = p.id and r.model_id = ${MODELO_PADRAO} and r.counted
        left join custos c on c.order_id = p.id
       group by 1, 2, 3`);

    // 5. Fora do normal (A3, I6): a série dos últimos dias de cada loja e de cada campanha, para comparar
    //    ontem com o mesmo dia das semanas anteriores, e os pedidos das 4 semanas antes da janela.
    const inicioDaSerie = new Date(agora.getTime() - DIAS_DA_SERIE * 86_400_000).toISOString();
    const vendasPorDia = await tx.execute<{ loja: string; dia: string; pedidos: number; receita: string }>(sql`
      select o.connected_account_id as loja,
             (coalesce(o.billed_at, o.confirmed_at) at time zone coalesce(a.timezone, ${FUSO_PADRAO}))::date::text as dia,
             count(*)::int as pedidos, sum(o.revenue_micros - o.refunded_micros)::text as receita
        from liame.order_fact o
        join liame.connected_account a on a.id = o.connected_account_id
       where o.brand_id in ${marcas} and o.status = 'confirmado' and a.provider = 'regem' and a.disconnected_at is null
         and coalesce(o.billed_at, o.confirmed_at) >= ${inicioDaSerie}::timestamptz
       group by 1, 2`);
    const serieDaLoja = new Map<string, Map<string, VendasDoDia>>();
    for (const l of vendasPorDia.rows) {
      const serie = serieDaLoja.get(l.loja) ?? new Map<string, VendasDoDia>();
      serie.set(l.dia, { pedidos: Number(l.pedidos), receitaMicros: BigInt(l.receita) });
      serieDaLoja.set(l.loja, serie);
    }
    const gastoPorDia = await tx.execute<{ campaign_id: string | null; dia: string; gasto: string }>(sql`
      select coalesce(g.campaign_id, cd.id) as campaign_id, ml.metric_date::text as dia, round(sum(ml.metric_value) * 1000000)::bigint::text as gasto
        from liame.metric_latest ml
        join liame.connected_account a on a.id = ml.connected_account_id
        left join liame.ad ad on ml.level = 'ad' and ad.id = ml.entity_id
        left join liame.ad_group g on g.id = ad.ad_group_id
        left join liame.campaign cd on ml.level = 'campaign' and cd.id = ml.entity_id
       where a.brand_id in ${marcas} and a.provider in ('meta_ads', 'google_ads') and a.disconnected_at is null
         and ((a.provider = 'meta_ads' and ml.level = 'ad') or (a.provider = 'google_ads' and ml.level = 'campaign'))
         and ml.metric_name = 'spend' and ml.attribution_window = ''
         and ml.metric_date >= (${agora.toISOString()}::timestamptz at time zone coalesce(a.timezone, ${FUSO_PADRAO}))::date - ${DIAS_DA_SERIE}::int
       group by 1, 2`);
    const serieDaCampanha = new Map<string, Map<string, bigint>>();
    for (const l of gastoPorDia.rows) {
      if (!l.campaign_id) continue;
      const serie = serieDaCampanha.get(l.campaign_id) ?? new Map<string, bigint>();
      serie.set(l.dia, BigInt(l.gasto));
      serieDaCampanha.set(l.campaign_id, serie);
    }
    const contasDeAnuncio = new Map(
      (
        await tx.execute<{ id: string; fuso: string; lidas_em: Date | string | null }>(sql`
          select a.id, coalesce(a.timezone, ${FUSO_PADRAO}) as fuso, s.last_success_at as lidas_em
            from liame.connected_account a
            left join liame.sync_state s on s.connected_account_id = a.id and s.dataset = 'metricas'
           where a.brand_id in ${marcas} and a.provider in ('meta_ads', 'google_ads') and a.disconnected_at is null`)
      ).rows.map((c) => [c.id, c]),
    );
    const pedidosDaHistoria = new Map(
      (
        await tx.execute<{ campaign_id: string; n: number }>(sql`
          select r.campaign_id, count(*)::int as n
            from liame.order_fact o
            join liame.connected_account a on a.id = o.connected_account_id
            join liame.attribution_result r on r.order_id = o.id and r.model_id = ${MODELO_PADRAO} and r.counted
           where o.brand_id in ${marcas} and o.status = 'confirmado' and r.campaign_id is not null
             and o.confirmed_at >= ${new Date(agora.getTime() - (LIMIARES.dias + 30) * 86_400_000).toISOString()}::timestamptz
             and (o.confirmed_at at time zone coalesce(a.timezone, ${FUSO_PADRAO}))::date
                 >= (${instante}::timestamptz at time zone coalesce(a.timezone, ${FUSO_PADRAO}))::date - ${LIMIARES.dias + 28}::int
             and (o.confirmed_at at time zone coalesce(a.timezone, ${FUSO_PADRAO}))::date
                 < (${instante}::timestamptz at time zone coalesce(a.timezone, ${FUSO_PADRAO}))::date - ${LIMIARES.dias}::int
           group by 1`)
      ).rows.map((l) => [l.campaign_id, Number(l.n)]),
    );
    const primeiroDia = <T>(serie: Map<string, T> | undefined) => (serie?.size ? [...serie.keys()].sort()[0]! : null);

    // 6. Sugerir (A3, I13): as recomendações em aberto da sombra (dos últimos 7 dias, sem a pessoa ter mexido na
    //    campanha ainda), com as políticas das marcas que têm alguma, para saber se a ação saiu de Sombra.
    //    Para a tela (X3), vêm junto o que o pedido da recomendação precisa (o id da campanha na plataforma, a verba
    //    diária de agora e a moeda da conta) e o pedido mais recente que já nasceu dela.
    const sugestoes = await tx.execute<{
      id: string;
      brand_id: string;
      tool: AcaoSombra;
      campaign_id: string;
      connected_account_id: string;
      provider: string;
      params: { percent?: number | null };
      state_snapshot: SugestaoDaSombra['retrato'];
      campanha_externa: string;
      verba_de_agora: string | null;
      moeda: string | null;
      campanha_nome: string;
      pedido_id: string | null;
      pedido_status: ActionStatus | null;
      pedido_em: Date | string | null;
      pedido_do_funcionario: string | null;
      pedido_de: string | null;
      tentou_em: Date | string | null;
      nao_pediu: string | null;
      nao_pediu_motivo: string | null;
    }>(sql`
      select d.id, d.brand_id, d.tool, d.campaign_id, d.connected_account_id, d.provider, d.params, d.state_snapshot,
             c.external_id as campanha_externa, c.name as campanha_nome, c.daily_budget_micros::text as verba_de_agora, a.currency as moeda,
             p.id as pedido_id, p.status as pedido_status, p.created_at as pedido_em, p.agent_key as pedido_do_funcionario, p.requested_by as pedido_de,
             d.request_attempted_at as tentou_em, d.request_error as nao_pediu, d.request_error_detail as nao_pediu_motivo
        from liame.shadow_decision d
        join liame.connected_account a on a.id = d.connected_account_id and a.disconnected_at is null
        join liame.campaign c on c.id = d.campaign_id and c.status = 'ativa'
        left join lateral (
          select r.id, r.status, r.created_at, r.agent_key, r.requested_by from liame.action_request r
           where r.shadow_decision_id = d.id and r.tenant_id = d.tenant_id
           order by r.created_at desc, r.id desc limit 1
        ) p on true
       where d.brand_id in ${marcas} and d.status = 'aberta' and d.human_action is null
         and d.decided_on >= (${instante}::timestamptz at time zone coalesce(a.timezone, ${FUSO_PADRAO}))::date - ${LIMIARES.dias - 1}::int
         -- "Agora não": a recomendação que alguém dispensou sai da lista (X8).
         and not exists (select 1 from liame.human_override o where o.shadow_decision_id = d.id)
       order by d.decided_on desc, d.id`);
    // 7. O gasto conferido (A4, X4; D-A4-24): as mudanças que o Liame executou, que continuam valendo, e cuja
    //    conferência mais recente (de hoje ou de ontem) diz que o objeto gastou mais do que a verba permite.
    const gastoAcima = PROVEDORES_QUE_GASTAM.length
      ? await tx.execute<{
          brand_id: string;
          conta: string;
          provider: string;
          resource_id: string;
          before_state: { tipo?: string; nome?: string } | null;
          desired_state: { status?: string; daily_budget_micros?: number | null } | null;
          dia: string;
          window_from: string;
          window_to: string;
          spend_micros: string;
          allowed_micros: string;
          campaign_id: string | null;
        }>(sql`
          select r.brand_id, a.id as conta, r.provider, r.resource_id, r.before_state, r.desired_state,
                 (r.updated_at at time zone coalesce(a.timezone, ${FUSO_PADRAO}))::date::text as dia,
                 k.window_from::text as window_from, k.window_to::text as window_to, k.spend_micros::text as spend_micros, k.allowed_micros::text as allowed_micros,
                 case split_part(r.resource_id, ':', 1)
                   when 'campanha' then (select c.id from liame.campaign c where c.connected_account_id = a.id and c.external_id = split_part(r.resource_id, ':', 2))
                   when 'conjunto' then (select g.campaign_id from liame.ad_group g where g.connected_account_id = a.id and g.external_id = split_part(r.resource_id, ':', 2))
                   else (select g.campaign_id from liame.ad ad join liame.ad_group g on g.id = ad.ad_group_id
                          where ad.connected_account_id = a.id and ad.external_id = split_part(r.resource_id, ':', 2))
                 end as campaign_id
            from liame.action_request r
            join liame.connected_account a on a.id::text = r.account_id and a.disconnected_at is null
            join lateral (select * from liame.action_spend_check k where k.action_request_id = r.id order by k.checked_on desc limit 1) k on true
           where r.brand_id in ${marcas} and r.status = 'executada' and r.provider in ${PROVEDORES_QUE_GASTAM}
             and k.status = 'acima' and k.allowed_micros is not null
             and k.checked_on >= (${instante}::timestamptz at time zone coalesce(a.timezone, ${FUSO_PADRAO}))::date - 1
             and not exists (
               select 1 from liame.action_request s
                where s.tenant_id = r.tenant_id and s.provider = r.provider and s.account_id = r.account_id and s.resource_id = r.resource_id
                  and s.status = 'executada' and (s.updated_at, s.id) > (r.updated_at, r.id)
                  and exists (select 1 from liame.action_execution x
                               where x.action_request_id = s.id and x.status = 'executada' and coalesce((x.result_state->>'sem_escrita')::boolean, false) = false))
           order by k.checked_on desc, r.id`)
      : { rows: [] };

    // O ritmo da semana (plano da região, R7; D-RG-73): a campanha que saiu do ritmo, a que ainda não voltou à verba de
    // antes e a que gastou mais do que a soma das verbas de cada dia. Lidos da conferência gravada pela rotina do worker
    // depois da leitura da manhã (D-RG-75; `worker/conferencia-do-ritmo.ts`), a de hoje ou a de ontem; sem conferência
    // nenhuma nas marcas, é uma consulta só.
    const doRitmo = await avisosGravadosDoRitmo(tx, marcas, instante);

    // O teste de criativo (plano da região, R8; D-RG-80): o teste que terminou, com ou sem vencedor, e o que foi
    // interrompido. Calculado agora, do teste guardado e da leitura da Meta; sem teste nenhum nas marcas, é uma consulta só.
    const doTeste = await avisosDoTesteDasMarcas(tx, marcas, instante);

    // O resultado do teste de região (plano da região, R8; D-RG-102): o teste terminado que a medida já mediu, por 14 dias
    // depois da medida. Do resultado guardado; sem teste medido nas marcas, é uma consulta só.
    const doTesteDeRegiao = await avisosDoTesteDeRegiaoDasMarcas(tx, marcas, instante);

    // O plano de conteúdo que termina em até 5 dias sem o próximo pedido (PC8, parte 1; D-PC-28): do plano guardado, só
    // na marca com a função `plano_conteudo` ligada; sem plano no fim, é uma consulta só.
    const noFim: Array<{ marca: string; aviso: ItemCiclo }> = [];
    const planoLigado = new Map<string, boolean>();
    const ligadoNaMarca = async (marca: string): Promise<boolean> => {
      const ja = planoLigado.get(marca);
      if (ja !== undefined) return ja;
      const ligada = await this.flags.isEnabled(FLAG_DO_PLANO_DE_CONTEUDO, this.flags.context({ tenantId: linhasDasMarcas.find((m) => m.id === marca)?.tenant_id ?? null, brandId: marca }));
      planoLigado.set(marca, ligada);
      return ligada;
    };
    // Quem pede o próximo plano é quem cria post (`campanhas.operar`, o mesmo `podePedir`): só para ele o aviso manda tocar
    // em "Planejar o próximo"; os outros, e a leitura sem pessoa, leem que o pedido é de quem cria os posts (V128; PC8,
    // arremate).
    for (const p of await planosNoFimDasMarcas(tx, marcas, instante, leitor ? leitor.podePedir === true : null)) {
      if (await ligadoNaMarca(p.marca)) noFim.push({ marca: p.marca, aviso: { ...p.aviso, connected_account_id: null, campaign_id: null, provider: null } });
    }
    // O ajuste da semana que espera a decisão (PC8, parte 2; D-PC-28): do ajuste guardado, só na marca com a função ligada;
    // sem ajuste esperando nas marcas, é uma consulta só. Na leitura da tela, quem vê o plano recebe o caminho da página.
    const ajustes: Array<{ marca: string; aviso: ItemCiclo; plano: { id: string; adjustment_id: string } }> = [];
    for (const a of await ajustesQueEsperamDasMarcas(tx, marcas, instante)) {
      if (!(await ligadoNaMarca(a.marca))) continue;
      const texto = avisoDoAjuste({ mudancas: a.mudancas, semanas: a.semanas, expira: a.expira, fuso: a.fuso, podeDecidir: leitor ? leitor.podeAprovar === true : null });
      ajustes.push({ marca: a.marca, aviso: { ...texto, connected_account_id: null, campaign_id: null, provider: null }, plano: { id: a.plano, adjustment_id: a.ajuste } });
    }

    const politicasDaMarca = new Map<string, LoadedPolicy[]>();
    for (const m of linhasDasMarcas) {
      if (sugestoes.rows.some((s) => s.brand_id === m.id)) politicasDaMarca.set(m.id, (await carregarPoliticas(tx, m.tenant_id, m.id)).policies);
    }

    const itens: ItemCiclo[] = [];
    // A marca de cada aviso: é com ela que a tela pede a explicação (I4). Os avisos saem das regras sem
    // marca; aqui cada um fica com a da volta em que nasceu.
    const marcaDoAviso = new Map<ItemCiclo, string>();
    // A recomendação por trás de cada sugestão, só na leitura da tela (X3).
    const recomendacaoDoAviso = new Map<ItemCiclo, AttentionRecommendation>();
    // O ritmo de que o aviso fala e o pedido dele em Aprovações, só na leitura da tela (R7).
    const ritmoDoAviso = new Map<ItemCiclo, { id: string; action_id: string | null }>();
    // O teste de que o aviso fala e o pedido dele em Aprovações, só na leitura da tela (R8).
    const testeDoAviso = new Map<ItemCiclo, { id: string; action_id: string | null }>();
    // O plano e o ajuste de que o aviso fala, só na leitura da tela e para quem vê o plano (PC8, parte 2).
    const planoDoAviso = new Map<ItemCiclo, { id: string; adjustment_id: string }>();
    const empresaDaMarca = new Map(linhasDasMarcas.map((m) => [m.id, m.tenant_id]));
    /** A escrita na plataforma está ligada para esta conta? (A flag do conector, como no pedido.) Uma conta por vez na memória. */
    const escritaLigada = new Map<string, boolean>();
    const podeEscrever = async (marca: string, provider: string, conta: string): Promise<boolean> => {
      const flag = CONNECTORS[provider]?.writeFlag;
      if (!flag || !leitor) return false;
      const ja = escritaLigada.get(conta);
      if (ja !== undefined) return ja;
      const ligada = await this.flags.isEnabled(flag, this.flags.context({ tenantId: empresaDaMarca.get(marca) ?? null, userId: leitor.userId, brandId: marca, accountId: conta }));
      escritaLigada.set(conta, ligada);
      return ligada;
    };
    // As vendas informadas ao Google (A5 · Y1; protótipo P14, parte B): as contas do Google Ads com a conversão escolhida
    // e o envio valendo (o que uma pessoa parou não gera aviso), com a permissão da autorização, a última falha da
    // passagem e as respostas do Google nos últimos dias. Uma consulta para todas as marcas.
    const vendasAoGoogle = await tx.execute<{ conta: string; brand_id: string; nome: string; autorizada: boolean; falha: TipoDaFalha | null; recusadas: number; respondidas: number }>(sql`
      select d.connected_account_id as conta, d.brand_id, a.name as nome,
             coalesce(${ESCOPO_DATA_MANAGER} = any(c.scopes), false) as autorizada, d.last_error_kind as falha,
             coalesce(n.recusadas, 0)::int as recusadas, coalesce(n.respondidas, 0)::int as respondidas
        from liame.conversion_destination d
        join liame.connected_account a on a.id = d.connected_account_id and a.provider = 'google_ads' and a.disconnected_at is null
        left join liame.oauth_connection c on c.id = a.connection_id
        left join lateral (
          select count(*) filter (where x.status = 'recusado') as recusadas, count(*) as respondidas
            from liame.conversion_upload x
           where x.connected_account_id = d.connected_account_id and x.status in ('aceito', 'recusado')
             and x.updated_at >= ${instante}::timestamptz - make_interval(days => ${JANELA_DAS_RECUSAS_DIAS})) n on true
       where d.brand_id in ${marcas} and d.stopped_at is null
       order by lower(a.name), a.id
       limit 200`);
    for (const marca of marcas) {
      const inicio = itens.length;
      try {
        // Sugerir (I13): a recomendação da sombra cuja ação, nesta conta, saiu de Sombra. Nada é executado.
        for (const s of sugestoes.rows) {
          if (s.brand_id !== marca) continue;
          const percent = s.params.percent ?? null;
          const verba = s.state_snapshot.campanha?.verba_diaria_micros;
          const atual = verba ? Number(verba) : null;
          const nova = atual !== null && percent ? Math.round((atual * (100 + (s.tool === 'orcamento_aumentar' ? percent : -percent))) / 100) : null;
          const alvo = { tool: s.tool, brandId: marca, provider: s.provider, accountId: s.connected_account_id, valorAtualMicros: atual, valorMicros: nova };
          if (!mostraNaAtencao(modoDaAcao(politicasDaMarca.get(marca) ?? [], alvo).mode)) continue;
          const aviso = avisoDaSugestao({ tool: s.tool, campaignId: s.campaign_id, connectedAccountId: s.connected_account_id, provider: s.provider, percent, retrato: s.state_snapshot });
          if (!aviso) continue;
          itens.push(aviso);
          if (!leitor) continue;
          // Como pedir: só para quem pode operar campanhas, na plataforma que o Liame escreve e com a escrita ligada
          // para a conta. A verba do pedido sai da que a campanha tem agora (o trilho confere de novo na plataforma).
          const pedido =
            leitor.podePedir && (await podeEscrever(marca, s.provider, s.connected_account_id))
              ? pedidoDaRecomendacao({
                  tool: s.tool,
                  provider: s.provider,
                  campanhaExterna: s.campanha_externa,
                  verbaDiariaMicros: s.verba_de_agora === null ? null : BigInt(s.verba_de_agora),
                  percent,
                  moeda: s.moeda,
                })
              : null;
          recomendacaoDoAviso.set(aviso, {
            id: s.id,
            campaign_name: s.campanha_nome,
            request: pedido ? { ...pedido, provider: s.provider, account_id: s.connected_account_id } : null,
            action:
              leitor.vePedidos && s.pedido_id && s.pedido_status && s.pedido_em && s.pedido_de
                ? { id: s.pedido_id, status: s.pedido_status, created_at: new Date(s.pedido_em).toISOString(), agent_key: s.pedido_do_funcionario, requested_by: s.pedido_de }
                : null,
            // Modo Aprovação: ele tentou pedir e não conseguiu. Fica o motivo, e a pessoa ainda pode pedir.
            ...(s.nao_pediu && s.nao_pediu_motivo && s.tentou_em
              ? { not_requested: { code: s.nao_pediu, detail: s.nao_pediu_motivo, at: new Date(s.tentou_em).toISOString() } }
              : {}),
          });
        }

        // O gasto conferido (X4): a mudança do Liame que gastou mais do que a verba permite na semana conferida.
        for (const g of gastoAcima.rows) {
          if (g.brand_id !== marca) continue;
          const texto = textoDoGastoAcima(
            {
              tipo: g.before_state?.tipo ?? g.resource_id.split(':')[0] ?? 'anuncio',
              nome: g.before_state?.nome || g.resource_id,
              executadaEm: g.dia,
              depois: { status: g.desired_state?.status ?? 'ativo', verbaDiaria: verbaDaLeitura(g.desired_state?.daily_budget_micros) },
              janela: { de: g.window_from, ate: g.window_to },
              gasto: BigInt(g.spend_micros),
              permitido: BigInt(g.allowed_micros),
            },
            reais,
            nomeDaPlataforma(g.provider),
          );
          itens.push({ kind: 'gasto_acima_da_verba', severity: 'atencao', ...texto, connected_account_id: g.conta, campaign_id: g.campaign_id, provider: g.provider });
        }

        // O ritmo da semana (R7): um aviso por campanha, com o caminho para o ritmo em Aprovações (para quem vê os pedidos).
        for (const r of doRitmo) {
          if (r.marca !== marca) continue;
          const item: ItemCiclo = { ...textoDoAvisoDoRitmo(r.aviso, reais, r.conferidoEm ?? null), connected_account_id: r.conta, campaign_id: r.campanha, provider: 'meta_ads' };
          itens.push(item);
          if (leitor) ritmoDoAviso.set(item, { id: r.aviso.ritmo, action_id: leitor.vePedidos ? r.aviso.acao : null });
        }

        // O teste de criativo (R8): um aviso por teste, com o caminho para o teste em Aprovações (para quem vê os pedidos).
        for (const t of doTeste) {
          if (t.marca !== marca) continue;
          const item: ItemCiclo = { ...textoDoAvisoDoTeste(t.aviso), connected_account_id: t.conta, campaign_id: t.campanha, provider: 'meta_ads' };
          itens.push(item);
          if (leitor) testeDoAviso.set(item, { id: t.aviso.teste, action_id: leitor.vePedidos ? t.aviso.acao : null });
        }

        // O resultado do teste de região (R8): um aviso por teste, com o caminho para o teste em Aprovações (para quem vê os pedidos).
        for (const t of doTesteDeRegiao) {
          if (t.marca !== marca) continue;
          const item: ItemCiclo = { ...textoDoAvisoDoTesteDeRegiao(t.aviso), connected_account_id: t.conta, campaign_id: null, provider: 'meta_ads' };
          itens.push(item);
          if (leitor) testeDoAviso.set(item, { id: t.aviso.teste, action_id: leitor.vePedidos ? t.aviso.acao : null });
        }

        // O ajuste da semana que espera a decisão (PC8, parte 2) e o plano de conteúdo que termina em até 5 dias sem o
        // próximo (PC8, parte 1; D-PC-28).
        for (const a of ajustes) {
          if (a.marca !== marca) continue;
          itens.push(a.aviso);
          if (leitor?.vePedidos) planoDoAviso.set(a.aviso, a.plano);
        }
        for (const p of noFim) if (p.marca === marca) itens.push(p.aviso);

        // O envio das vendas ao Google parou sem ninguém mandar parar: falta a permissão, ou o Google está recusando.
        // Só com a função ligada para a marca; com a equipe parada, o aviso é o da parada.
        const queInformam = vendasAoGoogle.rows.filter((v) => v.brand_id === marca);
        const empresa = empresaDaMarca.get(marca) ?? null;
        if (queInformam.length && empresa && (await this.flags.isEnabled(FLAG_CONVERSOES_GOOGLE, this.flags.context({ tenantId: empresa, userId: leitor?.userId ?? null, brandId: marca })))) {
          for (const v of queInformam) {
            const semPermissao = !v.autorizada || v.falha === 'permissao';
            const recusando = estaRecusando(v.recusadas, v.respondidas);
            if (!semPermissao && !recusando) continue;
            if (await this.switches.check(tx, { tenantId: empresa, provider: 'google_ads', brandId: marca, accountId: v.conta })) continue;
            const conta = { id: v.conta, nome: v.nome };
            itens.push(semPermissao ? avisoVendasAoGoogleSemPermissao(conta, v.autorizada) : avisoVendasAoGoogleRecusadas(conta, v.recusadas, v.respondidas, JANELA_DAS_RECUSAS_DIAS));
          }
        }

        const lojasDaMarca = lojas.rows.filter((l) => l.brand_id === marca);
        const campanhasDaMarca = campanhas.rows.filter((c) => c.brand_id === marca);
        if (!lojasDaMarca.length) {
          if (comMidia.has(marca) && !itens.some((i) => i.kind === 'vendas_nao_conectadas')) itens.push(avisoSemRegem());
          continue;
        }

        // Fonte das vendas e como cada loja mede.
        const plataformas = new Set<string>();
        for (const l of lojasDaMarca) {
          const loja = { id: l.id, nome: l.unit_name ?? l.name };
          itens.push(...avisosDaFonte({ ...loja, status: l.status, statusReason: l.status_reason, fuso: l.timezone, pedidosLidosEm: l.pedidos_lidos_em }, agora));
          // Vendas de ontem fora do normal: só com os pedidos lidos hoje (dado velho não gera aviso).
          const fusoDaLoja = l.timezone ?? FUSO_PADRAO;
          if (l.status === 'ativa' && l.pedidos_lidos_em && lidaHoje(l.pedidos_lidos_em, agora, fusoDaLoja)) {
            const serie = serieDaLoja.get(l.id) ?? new Map<string, VendasDoDia>();
            const aviso = avisoVendasForaDoNormal({ ...loja, fuso: fusoDaLoja, lidoEm: l.pedidos_lidos_em, desde: primeiroDia(serie), porDia: serie }, menosDias(diaNoFuso(agora, fusoDaLoja), 1));
            if (aviso) itens.push(aviso);
          }
          if (!comMidia.has(marca)) continue;
          if (!l.order_platform) itens.push(avisoPlataformaNaoInformada(loja));
          else if (l.order_platform === 'regem' || plataformaIntegrada(l.order_platform)) plataformas.add(l.order_platform);
          else itens.push(avisoVendasNaoMedidas(loja, l.order_platform));
        }
        if (!comMidia.has(marca)) continue;

        const cuponsDaMarca = cupons.rows.filter((c) => c.brand_id === marca);
        const comCupom = new Set(cuponsDaMarca.map((c) => c.campaign_id));
        const pedidosDaCampanha = new Map<string, number>();
        for (const c of caixa.rows) if (c.brand_id === marca && c.campaign_id) pedidosDaCampanha.set(c.campaign_id, (pedidosDaCampanha.get(c.campaign_id) ?? 0) + Number(c.n));

        // Loja no cardápio do Regem: os anúncios ativos precisam dos parâmetros; a campanha medida pelo clique
        // que gastou e não vendeu vira aviso.
        if (plataformas.has('regem')) {
          const rastreio = await this.links.rastreioPorCampanha(marca, agora);
          const comAnuncioSemRastreio = [...rastreio.campanhas.values()].filter((c) => c.semRastreio > 0).length;
          const aviso = avisoAnunciosSemRastreio(rastreio.resumo.without_tracking, comAnuncioSemRastreio);
          if (aviso) itens.push(aviso);
          for (const c of campanhasDaMarca) {
            if (!campanhaAtiva.has(c.id)) continue;
            const semPedido = avisoCampanhaSemPedido({
              id: c.id,
              name: c.name,
              provider: c.provider,
              connectedAccountId: c.conta,
              gastoMicros: BigInt(c.gasto),
              pedidos: pedidosDaCampanha.get(c.id) ?? 0,
              anunciosComRastreio: rastreio.campanhas.get(c.id)?.comRastreio ?? 0,
              temCupomExclusivo: comCupom.has(c.id),
            });
            if (semPedido) itens.push(semPedido);
          }
        }
        // Loja em plataforma de pedidos integrada: cada campanha ativa precisa de um cupom exclusivo.
        const integrada = [...plataformas].find(plataformaIntegrada);
        if (integrada) {
          const semCupom = campanhasDaMarca.filter((c) => campanhaAtiva.has(c.id) && !comCupom.has(c.id)).length;
          const aviso = avisoCampanhasSemCupom(semCupom, integrada);
          if (aviso) itens.push(aviso);
        }

        // Cupom exclusivo sem uso, com a campanha gastando.
        for (const cupom of cuponsDaMarca) {
          const campanha = campanhasDaMarca.find((c) => c.id === cupom.campaign_id);
          if (!campanha) continue;
          const aviso = avisoCupomSemUso(
            { code: cupom.code, campaignId: campanha.id, campaignName: campanha.name, provider: campanha.provider, connectedAccountId: campanha.conta, ligadoEm: cupom.linked_at, usos: Number(cupom.usos), gastoMicros: BigInt(campanha.gasto) },
            agora,
          );
          if (aviso) itens.push(aviso);
        }

        // Fora do normal por campanha (I6): o gasto de ontem e o custo por pedido, só com a plataforma lida hoje.
        for (const c of campanhasDaMarca) {
          const contaDeAnuncio = contasDeAnuncio.get(c.conta);
          if (!campanhaAtiva.has(c.id) || !contaDeAnuncio || !contaDeAnuncio.lidas_em || !lidaHoje(contaDeAnuncio.lidas_em, agora, contaDeAnuncio.fuso)) continue;
          const serie = serieDaCampanha.get(c.id) ?? new Map<string, bigint>();
          const hoje = diaNoFuso(agora, contaDeAnuncio.fuso);
          const base = { id: c.id, name: c.name, provider: c.provider, connectedAccountId: c.conta };
          const gasto = avisoGastoDaCampanha({ ...base, fuso: contaDeAnuncio.fuso, lidoEm: contaDeAnuncio.lidas_em, desde: primeiroDia(serie), gastoPorDia: serie }, menosDias(hoje, 1));
          if (gasto) itens.push(gasto);
          // As 4 semanas antes dos últimos 7 dias completos (de 8 a 35 dias atrás).
          let gastoDaHistoria = 0n;
          for (let d = LIMIARES.dias + 1; d <= LIMIARES.dias + 28; d++) gastoDaHistoria += serie.get(menosDias(hoje, d)) ?? 0n;
          const custo = avisoCustoPorPedido({
            ...base,
            semana: { gastoMicros: BigInt(c.gasto), pedidos: pedidosDaCampanha.get(c.id) ?? 0 },
            historia: { gastoMicros: gastoDaHistoria, pedidos: pedidosDaHistoria.get(c.id) ?? 0 },
          });
          if (custo) itens.push(custo);
        }

        // Margem desconhecida na receita atribuída e plataforma × caixa, por plataforma de anúncio.
        const caixaDaMarca = caixa.rows.filter((c) => c.brand_id === marca);
        const receita = caixaDaMarca.reduce((s, c) => s + BigInt(c.receita), 0n);
        const semMargem = caixaDaMarca.reduce((s, c) => s + BigInt(c.sem_margem), 0n);
        const liberaCusto = lojasDaMarca.some((l) => (l.escopos ?? []).includes('custos.ler'));
        const margem = avisoMargemDesconhecida(receita, semMargem, liberaCusto);
        if (margem) itens.push(margem);
        for (const provider of ['meta_ads', 'google_ads']) {
          const informado = campanhasDaMarca.filter((c) => c.provider === provider).reduce((s, c) => s + BigInt(c.valor), 0n);
          const confirmado = caixaDaMarca.filter((c) => c.provider === provider).reduce((s, c) => s + BigInt(c.receita), 0n);
          const aviso = avisoPlataformaCaixa(provider, informado, confirmado);
          if (aviso) itens.push(aviso);
        }
      } finally {
        for (let k = inicio; k < itens.length; k++) marcaDoAviso.set(itens[k]!, marca);
      }
    }
    return {
      items: ordenarCiclo(itens).map((i) => {
        const recomendacao = recomendacaoDoAviso.get(i);
        const ritmo = ritmoDoAviso.get(i);
        const teste = testeDoAviso.get(i);
        const plano = planoDoAviso.get(i);
        return {
          ...i,
          brand_id: marcaDoAviso.get(i) ?? null,
          ...(recomendacao ? { recommendation: recomendacao } : {}),
          ...(ritmo ? { rhythm: ritmo } : {}),
          ...(teste ? { test: teste } : {}),
          ...(plano ? { content_plan: plano } : {}),
        };
      }),
      generated_at: agora.toISOString(),
    };
  }
}
