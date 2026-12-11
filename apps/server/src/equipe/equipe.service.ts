import type {
  MonthlyReportTeam,
  PauseTeamMemberRequest,
  ResumeTeamMemberRequest,
  TeamActivityQuery,
  TeamActivityResponse,
  TeamMember,
  TeamResponse,
  TeamShadowDecision,
  TeamShadowQuery,
  TeamShadowResponse,
} from '@liame/contracts';
import { type Tx, uuidv7 } from '@liame/database';
import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { ativoPeloPlano } from '../ai/registro/ativacao.js';
import { ESPERA_PELO_TETO, FLAG_DA_RESPOSTA, FLAG_DAS_SUGESTOES } from '../avaliacoes/sugestoes.js';
import { PROVEDOR_PERFIL_GOOGLE } from '../connectors/google-business/perfil-google.js';
import { motivoSemDadoPessoal } from '../ai/sanitizar.js';
import { situacaoDoTeto } from '../ai/teto.js';
import { ultimaCotacao } from '../cambio/cotacao.js';
import { tetoDoDia, tetoDoMes } from '../cobranca/franquia.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { contaConectada } from '../connections/conectada.js';
import { marcaDoCriativo } from '../criativo/base.js';
import { CustoDasPecasService } from '../criativo/custo.service.js';
import { type AuthContext, auditDetail, currentTx } from '../context/request-context.js';
import { AppProblem } from '../errors/problems.js';
import { FlagService } from '../flags/flag.service.js';
import { KillSwitchService } from '../kill-switch/kill-switch.service.js';
import { acordarLeiturasDaMarca } from '../marca/leituras-na-fila.js';
import { diaNoFuso, somarDias } from '../cobranca/vida.js';
import { FLAG_DOS_POSTS } from '../connectors/meta/publicacao.js';
import { ehNadaNovo, itensDaPauta } from '../posts/pauta.js';
import { CANAIS_DA_META, PROVEDOR_DO_CANAL } from '../posts/post-plano.js';
import { FLAG_DOS_POSTS_SUGERIDOS } from '../posts/sugestoes-de-post.js';
import { REGRAS_VERSAO } from '../sombra/regras.js';
import { atividadeDoMembro, DIAS_DA_ATIVIDADE } from './atividade.js';
import { PREFIXO_RECUSA } from '../actions/action.service.js';
import { CRIATIVO_DA_EQUIPE, CRM_DA_EQUIPE, EQUIPE, ehMembro, type Membro, MEMBROS, SOCIAL_DA_EQUIPE } from './membros.js';
import {
  agoraDoCrm,
  agoraDoSocial,
  type ContagensDoMes,
  type FilaDoSocial,
  NUMEROS_DE_AGORA,
  numerosDoMembro,
  type PostsAgora,
  type PropostaEmAndamento,
  situacaoDoMembro,
} from './numeros.js';

// Sua equipe (A3, I13b; protótipo P7, aprovado em 03/10/2026). Na requisição, sob a RLS da empresa: quem
// trabalha para a marca, a situação de cada um, o custo de IA e o que fez no mês. A empresa desliga e liga um membro
// nesta marca (`agent_pause`); parar a equipe inteira é a parada da empresa (`/v1/kill-switches`). O histórico de
// cada um ("O que fez") e a lista da sombra do Gestor de tráfego são lidos do que já está guardado.

type Pausa = { agent_key: string; paused_by: string | null; name: string | null; paused_at: Date | string; reason: string | null };

/** Quem vê a equipe: a sessão da rota ou, na conversa com a LIA, a pessoa que pergunta (a leitura `equipe_trabalho`). */
export type QuemVeAEquipe = Pick<AuthContext, 'tenantId' | 'userId' | 'permissions'>;

const iso = (v: Date | string) => new Date(v).toISOString();
const quem = (id: string | null, nome: string | null) => (id ? { id, name: nome ?? 'Pessoa removida' } : null);

@Injectable()
export class EquipeService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly flags: FlagService,
    private readonly switches: KillSwitchService,
    private readonly custoDasPecas: CustoDasPecasService,
  ) {}

  async ver(auth: QuemVeAEquipe, brandId: string, agora = new Date()): Promise<TeamResponse> {
    const tenantId = this.empresa(auth);
    await this.exigirMarca(brandId);
    const tx = currentTx();
    const instante = agora.toISOString();

    // O mês e o teto, no fuso da empresa (os mesmos do AI Gateway).
    const org = (
      await tx.execute<{ fuso: string; de: string; ate: string; inicio: Date | string; inicio_do_dia: Date | string; teto_dia: string; teto_mes: string }>(sql`
        select o.timezone as fuso,
               date_trunc('month', ${instante}::timestamptz at time zone o.timezone)::date::text as de,
               (date_trunc('month', ${instante}::timestamptz at time zone o.timezone) + interval '1 month - 1 day')::date::text as ate,
               (date_trunc('month', ${instante}::timestamptz at time zone o.timezone) at time zone o.timezone) as inicio,
               (date_trunc('day', ${instante}::timestamptz at time zone o.timezone) at time zone o.timezone) as inicio_do_dia,
               ${tetoDoDia(this.config.ai.dailyLimitUsdMicros)} as teto_dia,
               ${tetoDoMes(this.config.ai.monthlyLimitUsdMicros)} as teto_mes
          from liame.organization o left join liame.ai_budget b on b.tenant_id = o.id
         where o.id = ${tenantId}`)
    ).rows[0];
    if (!org) throw new Error('equipe: empresa não encontrada no contexto');
    const inicio = iso(org.inicio);
    const { gasto, usos, n, propostas, contagens } = await this.contagensDoMes(tx, {
      tenantId,
      brandId,
      inicio,
      fim: null,
      de: org.de,
      ate: org.ate,
      instante,
      inicioDoDia: iso(org.inicio_do_dia),
    });
    const escrevendo = (
      await tx.execute<{ offer: string; variations: number; piece_id: string | null; requested_by: string | null; name: string | null; created_at: Date | string }>(sql`
        select r.offer, r.variations, r.piece_id, r.requested_by, u.name, r.created_at
          from liame.ad_piece_request r left join liame.app_user u on u.id = r.requested_by
         where r.brand_id = ${brandId} and r.status in ('pendente', 'gerando')
         order by (r.piece_id is null) desc, r.created_at
         limit 1`)
    ).rows[0];

    // As chaves: a da empresa (pausas), a da distribuição (plano e flags) e a parada.
    const pausas = new Map(
      (
        await tx.execute<Pausa>(sql`
          select p.agent_key, p.paused_by, u.name, p.paused_at, p.reason
            from liame.agent_pause p left join liame.app_user u on u.id = p.paused_by
           where p.brand_id = ${brandId} and p.resumed_at is null`)
      ).rows.map((p) => [p.agent_key, p]),
    );
    const contexto = this.flags.context({ tenantId, userId: auth.userId, brandId });
    const [ia, sombra, criativo] = [await this.flags.isEnabled('ia', contexto), await this.flags.isEnabled('sombra', contexto), await this.flags.isEnabled('criativo', contexto)];
    // O CRM e mensageria só propõe com a flag dele e as duas do envio de mensagens: sem uma delas, ainda não está ligado.
    const crm = (await this.flags.isEnabled('crm', contexto)) && (await this.flags.isEnabled('mensageria', contexto)) && (await this.flags.isEnabled('whatsapp_campaign', contexto));
    // O Social media trabalha por um dos dois caminhos, cada um com as chaves da distribuição que a rotina dele confere:
    // as respostas (a função das sugestões e a resposta pelo Liame) e os posts (a função dos posts e a publicação pelo
    // Liame). Sem nenhum dos dois, ainda não está ligado.
    const respostasLigadas = (await this.flags.isEnabled(FLAG_DAS_SUGESTOES, contexto)) && (await this.flags.isEnabled(FLAG_DA_RESPOSTA, contexto));
    const postsLigados = (await this.flags.isEnabled(FLAG_DOS_POSTS_SUGERIDOS, contexto)) && (await this.flags.isEnabled(FLAG_DOS_POSTS, contexto));
    const social = respostasLigadas || postsLigados;
    const trava = await this.switches.check(tx, { tenantId, provider: 'ai', brandId });
    const parada = trava
      ? (
          await tx.execute<{
            id: string;
            level: string;
            reason: string;
            activated_at: Date | string;
            tenant_id: string | null;
            activated_by: string | null;
            name: string | null;
            subscription_id: string | null;
            no_paid_subscription: boolean;
          }>(sql`
            select k.id, k.level, k.reason, k.activated_at, k.tenant_id, k.activated_by, u.name, k.subscription_id, k.no_paid_subscription
              from liame.kill_switch k left join liame.app_user u on u.id = k.activated_by
             where k.id = ${trava.id}`)
        ).rows[0]
      : undefined;

    const membros: TeamMember[] = [];
    for (const key of MEMBROS) {
      const def = EQUIPE[key];
      const peloPlano = def.funcionario
        ? await ativoPeloPlano(tx, { tenantId, brandId, agentKey: def.funcionario.key, ativoPorPadrao: def.funcionario.ativoPorPadrao })
        : true;
      const pausa = pausas.get(key);
      const doMembro = def.fluxos.map((f) => usos.get(f)).filter((u) => u !== undefined);
      const status = situacaoDoMembro(def, { pausado: pausa !== undefined, peloPlano, ia, sombra, criativo, crm, social, parada: parada !== undefined });
      const doCriativo = key === CRIATIVO_DA_EQUIPE;
      // O CRM e mensageria: o que ele tem em andamento e o que o segura agora, numa regra só (`agoraDoCrm`).
      const doCrm = key === CRM_DA_EQUIPE ? agoraDoCrm({ ativo: status === 'ativo', ...(await this.oQueFaltaAoCrm(status === 'ativo', brandId, org.fuso, agora)), emAndamento: propostas, veAsCampanhas: auth.permissions.has('campanhas.ver') }) : null;
      // O Social media: os dias da pauta e as avaliações na fila dele e o que o segura agora, numa regra só (`agoraDoSocial`).
      const doSocial =
        key === SOCIAL_DA_EQUIPE && status === 'ativo'
          ? agoraDoSocial({ ativo: true, respostas: respostasLigadas, ...(await this.oQueSeguraOSocial(tenantId, brandId, postsLigados, org.fuso, agora)) })
          : null;
      membros.push({
        key,
        kind: def.kind,
        status,
        working_now:
          (key === 'estrategista' && Number(n.preparando_agora) > 0) ||
          (key === 'pesquisador' && Number(n.lendo_agora) > 0) ||
          (doCriativo && escrevendo !== undefined) ||
          doCrm?.workingNow === true ||
          doSocial?.workingNow === true,
        // O que o Criativo está escrevendo: a oferta só para quem vê as campanhas (é quem vê a tela de Criativos).
        ...(doCriativo
          ? {
              in_progress: escrevendo
                ? {
                    subject: escrevendo.piece_id === null && auth.permissions.has('campanhas.ver') ? escrevendo.offer : null,
                    count: escrevendo.piece_id === null ? Number(escrevendo.variations) : null,
                    by: quem(escrevendo.requested_by, escrevendo.name),
                    since: iso(escrevendo.created_at),
                  }
                : null,
              blocked_by: status === 'ativo' ? await this.oQueSeguraOCriativo(tenantId, brandId, org.fuso, agora) : null,
            }
          : {}),
        // O CRM e mensageria: a proposta em andamento e, ligado e sem ter como seguir, o que falta.
        ...(doCrm ? { in_progress: doCrm.inProgress, blocked_by: doCrm.blockedBy } : {}),
        // O Social media: a fila e, ligado e sem ter como seguir, o que falta. Desligado ou parado, nada se diz. Os
        // trabalhos ligados dizem à tela de que ele fala (os posts, as respostas ou os dois).
        ...(key === SOCIAL_DA_EQUIPE
          ? {
              in_progress: doSocial?.inProgress ?? null,
              blocked_by: doSocial?.blockedBy ?? null,
              works_on: [...(postsLigados ? ['posts'] : []), ...(respostasLigadas ? ['respostas'] : [])],
            }
          : {}),
        can_pause: def.desligavel,
        paused: pausa ? { by: quem(pausa.paused_by, pausa.name), at: iso(pausa.paused_at), reason: pausa.reason } : null,
        cost: { usd_micros: doMembro.reduce((s, u) => s + BigInt(u.custo), 0n).toString(), calls: doMembro.reduce((s, u) => s + Number(u.chamadas), 0) },
        stats: numerosDoMembro(def, contagens),
      });
    }

    const teto = { gastoDia: BigInt(gasto.dia), gastoMes: BigInt(gasto.mes), tetoDia: BigInt(org.teto_dia), tetoMes: BigInt(org.teto_mes) };
    return {
      brand_id: brandId,
      month: { from: org.de, to: org.ate, timezone: org.fuso },
      ai: { enabled: ia, spent_usd_micros: gasto.mes, ceiling_usd_micros: org.teto_mes, band: situacaoDoTeto(teto) },
      // O custo e o teto seguem em dólar; a cotação é só para a tela mostrar o valor aproximado em reais (D-A3-14).
      usd_brl: await ultimaCotacao(tx),
      stop: parada
        ? {
            id: parada.id,
            level: parada.level,
            by_company: parada.tenant_id !== null,
            since: iso(parada.activated_at),
            reason: parada.reason,
            // Quem acionou a parada da distribuição não aparece para a empresa.
            by: parada.tenant_id !== null ? quem(parada.activated_by, parada.name) : null,
            // A parada da cobrança (A7, W3) sai sozinha quando a mensalidade é paga: a tela não oferece "retomar". A da marca
            // sem assinatura paga (W3, parte 4c), também: sai com o primeiro pagamento.
            by_billing: parada.subscription_id !== null || parada.no_paid_subscription,
          }
        : null,
      members: membros,
      can_manage: auth.permissions.has('agentes.gerenciar'),
      can_stop: auth.permissions.has('parada.acionar'),
      generated_at: agora.toISOString(),
    };
  }

  /**
   * O que a equipe fez num mês fechado, para o relatório do mês (D-A3-22): os números do mês de cada funcionário que
   * trabalhou (sem os de agora) e a IA da empresa no mês contra o teto do mês, como Sua equipe mostrava no fim dele. O mês
   * corre no fuso da empresa, como na tela. Roda na transação da empresa: a rotina do relatório lê como ela.
   */
  async doMesFechado(tenantId: string, brandId: string, mes: { from: string; to: string }): Promise<MonthlyReportTeam> {
    const tx = currentTx();
    const org = (
      await tx.execute<{ inicio: Date | string; fim: Date | string; teto_mes: string }>(sql`
        select (${mes.from}::date::timestamp at time zone o.timezone) as inicio,
               ((${mes.to}::date + 1)::timestamp at time zone o.timezone) as fim,
               ${tetoDoMes(this.config.ai.monthlyLimitUsdMicros)} as teto_mes
          from liame.organization o left join liame.ai_budget b on b.tenant_id = o.id
         where o.id = ${tenantId}`)
    ).rows[0];
    if (!org) throw new Error('equipe: empresa não encontrada no contexto');
    const fim = iso(org.fim);
    // O que é de agora fica de fora; o instante e o começo do dia vão no fim do mês só para as consultas seguirem válidas.
    const { gasto, contagens } = await this.contagensDoMes(tx, { tenantId, brandId, inicio: iso(org.inicio), fim, de: mes.from, ate: mes.to, instante: fim, inicioDoDia: fim });
    const members = MEMBROS.flatMap((key) => {
      const stats = numerosDoMembro(EQUIPE[key], contagens).filter((st) => !NUMEROS_DE_AGORA.has(st.key));
      return stats.some((st) => st.value !== '0') ? [{ key, stats }] : [];
    });
    return { members, ai: { spent_usd_micros: gasto.mes, ceiling_usd_micros: org.teto_mes }, usd_brl: await ultimaCotacao(tx) };
  }

  /**
   * As contagens do mês da marca, do começo do mês até `fim` (exclusivo; nulo, sem fim: a tela, no mês que corre): o uso
   * de IA e o retorno das pessoas, o que a conferência recusou e o que cada funcionário fez. As de agora (o que espera a
   * decisão, o de hoje) também vêm; o mês fechado as tira (`NUMEROS_DE_AGORA`). O gasto contra o teto conta só a chave do
   * Liame (a franquia; W15b, D-A7-115); o custo de cada funcionário conta as duas chaves.
   */
  private async contagensDoMes(
    tx: Tx,
    e: { tenantId: string; brandId: string; inicio: string; fim: string | null; de: string; ate: string; instante: string; inicioDoDia: string },
  ) {
    const { tenantId, brandId, inicio, fim, de, ate, instante, inicioDoDia } = e;
    const gasto = (
      await tx.execute<{ dia: string; mes: string }>(sql`
        select coalesce(sum(cost_usd_micros) filter (where occurred_at >= ${inicioDoDia}::timestamptz), 0)::text as dia,
               coalesce(sum(cost_usd_micros), 0)::text as mes
          from liame.ai_usage
         where tenant_id = ${tenantId} and credential = 'liame'
           and occurred_at >= ${inicio}::timestamptz and (${fim}::timestamptz is null or occurred_at < ${fim}::timestamptz)`)
    ).rows[0]!;

    // O uso de IA da marca no mês, por fluxo, e o retorno das pessoas. Uma resposta com leituras faz várias chamadas
    // ao modelo: o custo e as chamadas contam todas; a resposta é a chamada que a entregou (`answered`), e a que a
    // conferência recusou não chegou à pessoa.
    const usos = new Map(
      (
        await tx.execute<{ workflow: string; custo: string; chamadas: number; respostas: number; entregues: number }>(sql`
          select u.workflow, coalesce(sum(u.cost_usd_micros), 0)::text as custo,
                 (count(*) filter (where u.model is not null))::int as chamadas,
                 (count(*) filter (where u.answered))::int as respostas,
                 (count(*) filter (where u.answered and not exists (select 1 from liame.ai_refusal r where r.usage_id = u.id)))::int as entregues
            from liame.ai_usage u
           where u.tenant_id = ${tenantId} and u.brand_id = ${brandId} and u.occurred_at >= ${inicio}::timestamptz and (${fim}::timestamptz is null or u.occurred_at < ${fim}::timestamptz)
           group by u.workflow`)
      ).rows.map((u) => [u.workflow, u]),
    );
    const retornos = (
      await tx.execute<{ workflow: string; fez_sentido: number; discordo: number }>(sql`
        select u.workflow, (count(*) filter (where f.verdict = 'fez_sentido'))::int as fez_sentido, (count(*) filter (where f.verdict = 'discordo'))::int as discordo
          from liame.ai_feedback f join liame.ai_usage u on u.id = f.usage_id
         where u.tenant_id = ${tenantId} and u.brand_id = ${brandId} and u.occurred_at >= ${inicio}::timestamptz and (${fim}::timestamptz is null or u.occurred_at < ${fim}::timestamptz)
         group by u.workflow`)
    ).rows;

    // O que a conferência recusou no mês, por funcionário que escreveu (D-A3-15): sem o texto, só a contagem.
    const recusas = (
      await tx.execute<{ member: string; do_compliance: number; outras: number }>(sql`
        select member,
               coalesce(sum(items) filter (where kind in ('compliance', 'revisor')), 0)::int as do_compliance,
               coalesce(sum(items) filter (where kind not in ('compliance', 'revisor')), 0)::int as outras
          from liame.ai_refusal
         where tenant_id = ${tenantId} and brand_id = ${brandId} and created_at >= ${inicio}::timestamptz and (${fim}::timestamptz is null or created_at < ${fim}::timestamptz)
         group by member`)
    ).rows;

    // O que cada um fez no mês (e o que está em andamento agora).
    const n = (
      await tx.execute<Record<string, number | string>>(sql`
        select
          (select count(*) from liame.demand where brand_id = ${brandId} and opened_by_agent = 'lia' and created_at >= ${inicio}::timestamptz and (${fim}::timestamptz is null or created_at < ${fim}::timestamptz))::int as demandas_da_lia,
          (select count(*) from liame.weekly_review where brand_id = ${brandId} and generated_at >= ${inicio}::timestamptz and (${fim}::timestamptz is null or generated_at < ${fim}::timestamptz))::int as revisoes,
          (select count(*) from liame.weekly_review where brand_id = ${brandId} and generated_at >= ${inicio}::timestamptz and (${fim}::timestamptz is null or generated_at < ${fim}::timestamptz) and reading_source = 'lia')::int as revisoes_com_ia,
          (select count(*) from liame.plan where brand_id = ${brandId} and created_at >= ${inicio}::timestamptz and (${fim}::timestamptz is null or created_at < ${fim}::timestamptz) and status = 'aprovado')::int as planos_aprovados,
          (select count(*) from liame.plan where brand_id = ${brandId} and created_at >= ${inicio}::timestamptz and (${fim}::timestamptz is null or created_at < ${fim}::timestamptz) and status = 'recusado')::int as planos_recusados,
          (select count(*) from liame.plan where brand_id = ${brandId} and status = 'pendente' and expires_at > ${instante}::timestamptz)::int as planos_esperando,
          (select count(*) from liame.demand where brand_id = ${brandId} and assignee_agent = 'estrategista' and status in ('aberta', 'em_andamento'))::int as em_preparo,
          (select count(*) from liame.demand where brand_id = ${brandId} and assignee_agent = 'estrategista' and status = 'em_andamento')::int as preparando_agora,
          (select count(*) from liame.research_request where brand_id = ${brandId} and status = 'concluida' and finished_at >= ${inicio}::timestamptz and (${fim}::timestamptz is null or finished_at < ${fim}::timestamptz))::int as paginas_lidas,
          (select count(*) from liame.research_request where brand_id = ${brandId} and status = 'recusada' and finished_at >= ${inicio}::timestamptz and (${fim}::timestamptz is null or finished_at < ${fim}::timestamptz))::int as paginas_recusadas,
          (select count(*) from liame.research_request where brand_id = ${brandId} and status = 'lendo')::int as lendo_agora,
          (select count(*) from liame.brand_dossier_suggestion where brand_id = ${brandId} and source = 'pesquisador' and created_at >= ${inicio}::timestamptz and (${fim}::timestamptz is null or created_at < ${fim}::timestamptz))::int as sugestoes,
          (select count(*) from liame.shadow_decision where brand_id = ${brandId} and decided_on between ${de}::date and ${ate}::date)::int as recomendacoes,
          (select count(*) from liame.shadow_decision where brand_id = ${brandId} and decided_on between ${de}::date and ${ate}::date and status = 'avaliada' and regret_label <> 'sem_dado')::int as comparaveis,
          (select count(*) from liame.shadow_decision where brand_id = ${brandId} and decided_on between ${de}::date and ${ate}::date and status = 'avaliada' and regret_label <> 'sem_dado'
              and agreement in ('igual', 'mesma_direcao'))::int as mesma_direcao,
          (select coalesce(sum(action_regret_micros), 0) from liame.shadow_decision
            where brand_id = ${brandId} and decided_on between ${de}::date and ${ate}::date and status = 'avaliada' and regret_label <> 'sem_dado')::text as arrependimento`)
    ).rows[0]!;
    // O trabalho do Criativo (A4, X6): os pedidos e as peças do mês, as de hoje, o que espera a pessoa agora e o pedido
    // que está na fila ou sendo escrito (um lote por marca de cada vez; a outra versão de uma peça também conta).
    const pecas = (
      await tx.execute<Record<string, number>>(sql`
        select
          (select count(*) from liame.ad_piece_request where brand_id = ${brandId} and piece_id is null and status = 'concluido' and finished_at >= ${inicio}::timestamptz and (${fim}::timestamptz is null or finished_at < ${fim}::timestamptz))::int as pedidos,
          (select count(*) from liame.ad_piece_request where brand_id = ${brandId} and piece_id is not null and status = 'concluido' and finished_at >= ${inicio}::timestamptz and (${fim}::timestamptz is null or finished_at < ${fim}::timestamptz))::int as refeitas,
          (select count(*) from liame.ad_piece where brand_id = ${brandId} and created_at >= ${inicio}::timestamptz and (${fim}::timestamptz is null or created_at < ${fim}::timestamptz))::int as escritas,
          (select count(*) from liame.ad_piece where brand_id = ${brandId} and created_at >= ${inicio}::timestamptz and (${fim}::timestamptz is null or created_at < ${fim}::timestamptz) and status = 'aprovada')::int as aprovadas,
          (select count(*) from liame.ad_piece where brand_id = ${brandId} and created_at >= ${inicio}::timestamptz and (${fim}::timestamptz is null or created_at < ${fim}::timestamptz) and status = 'recusada')::int as recusadas,
          (select count(*) from liame.ad_piece where brand_id = ${brandId} and created_at >= ${inicioDoDia}::timestamptz)::int as hoje,
          (select count(*) from liame.ad_piece where brand_id = ${brandId} and status = 'decidir' and review_status <> 'barrou')::int as esperando,
          (select count(*) from liame.ad_piece where brand_id = ${brandId} and status = 'decidir' and review_status = 'barrou')::int as barradas`)
    ).rows[0]!;
    // O trabalho do CRM e mensageria (A5, Y6): os pedidos de envio que ele montou no mês, o que as pessoas decidiram
    // deles, os que esperam agora e o que os cupons das mensagens do mês trouxeram no caixa (a mesma conta da tela
    // Mensagens: pedidos confirmados da loja do cupom, com o código dele, desde a hora em que o cupom nasceu).
    const doCrm = sql`from liame.message_request m join liame.action_request r on r.id = m.action_request_id where m.brand_id = ${brandId} and m.agent_key = ${CRM_DA_EQUIPE}`;
    const mensagens = (
      await tx.execute<Record<string, number | string>>(sql`
        select
          (select count(*) ${doCrm} and m.created_at >= ${inicio}::timestamptz and (${fim}::timestamptz is null or m.created_at < ${fim}::timestamptz))::int as propostas,
          (select count(*) ${doCrm} and m.created_at >= ${inicio}::timestamptz and (${fim}::timestamptz is null or m.created_at < ${fim}::timestamptz) and r.status = 'executada')::int as enviadas,
          (select count(*) ${doCrm} and m.created_at >= ${inicio}::timestamptz and (${fim}::timestamptz is null or m.created_at < ${fim}::timestamptz) and r.status = 'cancelada' and r.status_reason like ${`${PREFIXO_RECUSA}%`})::int as recusadas,
          (select count(*) ${doCrm} and r.status = 'aguardando_aprovacao' and r.expires_at > ${instante}::timestamptz)::int as esperando,
          (select count(o.id) from liame.message_request m
             join liame.order_fact o on o.tenant_id = m.tenant_id and o.connected_account_id = m.coupon_account_id and o.coupon_code = m.coupon_code
                                    and o.status = 'confirmado' and o.confirmed_at >= m.coupon_created_at and (${fim}::timestamptz is null or o.confirmed_at < ${fim}::timestamptz)
            where m.brand_id = ${brandId} and m.agent_key = ${CRM_DA_EQUIPE} and m.created_at >= ${inicio}::timestamptz and (${fim}::timestamptz is null or m.created_at < ${fim}::timestamptz) and m.coupon_created_at is not null)::int as pedidos_com_cupom,
          (select coalesce(sum(o.revenue_micros - o.refunded_micros), 0) from liame.message_request m
             join liame.order_fact o on o.tenant_id = m.tenant_id and o.connected_account_id = m.coupon_account_id and o.coupon_code = m.coupon_code
                                    and o.status = 'confirmado' and o.confirmed_at >= m.coupon_created_at and (${fim}::timestamptz is null or o.confirmed_at < ${fim}::timestamptz)
            where m.brand_id = ${brandId} and m.agent_key = ${CRM_DA_EQUIPE} and m.created_at >= ${inicio}::timestamptz and (${fim}::timestamptz is null or m.created_at < ${fim}::timestamptz) and m.coupon_created_at is not null)::text as caixa_com_cupom`)
    ).rows[0]!;
    // O trabalho do Social media (A6, Z6): os pedidos de resposta que ele montou no mês, o que as pessoas decidiram
    // deles, os que esperam agora e as avaliações em que a conferência barrou todas as sugestões (a vez `barrada`).
    const doSocial = sql`from liame.action_request r where r.brand_id = ${brandId} and r.agent_key = ${SOCIAL_DA_EQUIPE} and r.tool = 'avaliacao_responder'`;
    const respostas = (
      await tx.execute<Record<string, number>>(sql`
        select
          (select count(*) ${doSocial} and r.created_at >= ${inicio}::timestamptz and (${fim}::timestamptz is null or r.created_at < ${fim}::timestamptz))::int as propostas,
          (select count(*) ${doSocial} and r.created_at >= ${inicio}::timestamptz and (${fim}::timestamptz is null or r.created_at < ${fim}::timestamptz) and r.status = 'executada')::int as aprovadas,
          (select count(*) ${doSocial} and r.created_at >= ${inicio}::timestamptz and (${fim}::timestamptz is null or r.created_at < ${fim}::timestamptz) and r.status = 'cancelada' and r.status_reason like ${`${PREFIXO_RECUSA}%`})::int as recusadas,
          (select count(*) ${doSocial} and r.status = 'aguardando_aprovacao' and r.expires_at > ${instante}::timestamptz)::int as esperando,
          (select count(*) from liame.review_suggestion s
            where s.brand_id = ${brandId} and s.status = 'barrada' and s.finished_at >= ${inicio}::timestamptz and (${fim}::timestamptz is null or s.finished_at < ${fim}::timestamptz))::int as barradas`)
    ).rows[0]!;
    // Os posts dele (A6, Z6, os posts; D-A6-60): os pedidos de post que ele montou no mês, os que saíram em pelo menos uma
    // rede (o canal com `published_at`, mesmo que depois apagado), os recusados, os que esperam agora e os dias em que a
    // conferência barrou o post (a vez `barrada`).
    const doPost = sql`from liame.action_request r where r.brand_id = ${brandId} and r.agent_key = ${SOCIAL_DA_EQUIPE} and r.tool = 'post_publicar'`;
    const doMes = sql`r.created_at >= ${inicio}::timestamptz and (${fim}::timestamptz is null or r.created_at < ${fim}::timestamptz)`;
    const posts = (
      await tx.execute<Record<string, number>>(sql`
        select
          (select count(*) ${doPost} and ${doMes})::int as propostos,
          (select count(*) ${doPost} and ${doMes}
              and exists (select 1 from liame.social_post p join liame.social_post_channel c on c.post_id = p.id
                           where p.action_id = r.id and c.published_at is not null))::int as publicados,
          (select count(*) ${doPost} and ${doMes} and r.status = 'cancelada' and r.status_reason like ${`${PREFIXO_RECUSA}%`})::int as recusados,
          (select count(*) ${doPost} and r.status = 'aguardando_aprovacao' and r.expires_at > ${instante}::timestamptz)::int as esperando,
          (select count(*) from liame.post_suggestion s
            where s.brand_id = ${brandId} and s.status = 'barrada' and s.finished_at >= ${inicio}::timestamptz and (${fim}::timestamptz is null or s.finished_at < ${fim}::timestamptz))::int as barrados`)
    ).rows[0]!;
    // As propostas dele que ainda estão no caminho (a fila `message_proposal`, migration 0062): a que ele prepara e o
    // rascunho que espera o modelo. Uma por motivo de cada vez; a que está em preparo vem primeiro.
    const propostas: PropostaEmAndamento[] = (
      await tx.execute<{ status: 'preparando' | 'rascunho'; motive: string; offer: string | null; name: string | null; people: number; template_status: string | null; created_at: Date | string; drafted_at: Date | string | null }>(sql`
        select status, motive, offer, name, people, template_status, created_at, drafted_at
          from liame.message_proposal
         where brand_id = ${brandId} and agent_key = ${CRM_DA_EQUIPE} and status in ('preparando', 'rascunho')
         order by (status = 'preparando') desc, created_at, id`)
    ).rows.map((p) => ({
      situacao: p.status,
      motivo: p.motive,
      oferta: p.offer,
      nome: p.name,
      pessoas: Number(p.people),
      situacaoDoModelo: p.template_status,
      abertaEm: iso(p.created_at),
      rascunhoEm: p.drafted_at ? iso(p.drafted_at) : null,
    }));
    const contagens: ContagensDoMes = {
      respostasPorFluxo: new Map([...usos.values()].map((u) => [u.workflow, Number(u.respostas)])),
      entreguesPorFluxo: new Map([...usos.values()].map((u) => [u.workflow, Number(u.entregues)])),
      retornoPorFluxo: new Map(retornos.map((r) => [r.workflow, { fezSentido: Number(r.fez_sentido), discordo: Number(r.discordo) }])),
      demandasDaLia: Number(n.demandas_da_lia),
      revisoes: Number(n.revisoes),
      revisoesComLeituraDaIa: Number(n.revisoes_com_ia),
      planosAprovados: Number(n.planos_aprovados),
      planosRecusados: Number(n.planos_recusados),
      planosEsperando: Number(n.planos_esperando),
      emPreparo: Number(n.em_preparo),
      paginasLidas: Number(n.paginas_lidas),
      paginasRecusadas: Number(n.paginas_recusadas),
      sugestoesDoPesquisador: Number(n.sugestoes),
      recomendacoes: Number(n.recomendacoes),
      comparaveis: Number(n.comparaveis),
      mesmaDirecao: Number(n.mesma_direcao),
      arrependimentoMicros: BigInt(n.arrependimento as string),
      recusasPorMembro: new Map(recusas.map((r) => [r.member, { doCompliance: Number(r.do_compliance), outras: Number(r.outras) }])),
      pecas: {
        pedidos: Number(pecas.pedidos),
        escritas: Number(pecas.escritas),
        aprovadas: Number(pecas.aprovadas),
        recusadas: Number(pecas.recusadas),
        refeitas: Number(pecas.refeitas),
        hoje: Number(pecas.hoje),
        esperando: Number(pecas.esperando),
        barradas: Number(pecas.barradas),
      },
      mensagens: {
        propostas: Number(mensagens.propostas),
        enviadas: Number(mensagens.enviadas),
        recusadas: Number(mensagens.recusadas),
        esperando: Number(mensagens.esperando),
        rascunhos: propostas.filter((p) => p.situacao === 'rascunho').length,
        pedidosComCupom: Number(mensagens.pedidos_com_cupom),
        caixaComCupomMicros: BigInt(mensagens.caixa_com_cupom as string),
      },
      respostas: {
        propostas: Number(respostas.propostas),
        aprovadas: Number(respostas.aprovadas),
        recusadas: Number(respostas.recusadas),
        esperando: Number(respostas.esperando),
        barradas: Number(respostas.barradas),
      },
      posts: {
        propostos: Number(posts.propostos),
        publicados: Number(posts.publicados),
        recusados: Number(posts.recusados),
        esperando: Number(posts.esperando),
        barrados: Number(posts.barrados),
      },
    };
    return { gasto, usos, n, propostas, contagens };
  }

  /**
   * Por que o Criativo, ligado, não pode escrever agora: Minha marca sem oferta (ele não inventa oferta nem preço), ou
   * um pedido novo não cabe no que resta do limite de uso de IA (as mesmas conferências do pedido, em `PecasService`).
   */
  private async oQueSeguraOCriativo(tenantId: string, brandId: string, fuso: string, agora: Date): Promise<string | null> {
    const marca = await marcaDoCriativo(brandId, fuso, agora);
    if (!marca || !marca.conteudo.offers.items.length) return 'sem_oferta';
    const custo = await this.custoDasPecas.ler(tenantId, brandId, agora);
    if (custo.cabe) return null;
    // Pela chave da empresa (W15c), o que segura é o teto do mês dela; a chave caída aparece na faixa da queda.
    if (custo.chave?.tipo === 'caiu') return null;
    if (custo.chave?.tipo === 'empresa') return 'limite_de_ia_do_mes';
    return custo.uso.aperta === 'mes' ? 'limite_de_ia_do_mes' : 'limite_de_ia_do_dia';
  }

  /**
   * O que falta ao CRM e mensageria para propor: nenhuma conta do RegemCast conectada nesta marca (é ele que envia e
   * guarda os contatos), o desconto do cupom das mensagens que ninguém definiu (toda mensagem leva um cupom, e a rotina
   * não propõe sem ele) ou Minha marca sem oferta (a promoção parte de uma oferta de lá). Só é lido para quem está
   * ligado; o que pesa mais, e o que a proposta em andamento muda, é decidido em `agoraDoCrm`.
   */
  private async oQueFaltaAoCrm(
    ativo: boolean,
    brandId: string,
    fuso: string,
    agora: Date,
  ): Promise<{ semRegemcast: boolean; semDesconto: boolean; semOferta: boolean }> {
    if (!ativo) return { semRegemcast: false, semDesconto: false, semOferta: false };
    // Sem uma conta do RegemCast conectada (a que o RegemCast recusou não serve; achado A2 do Hub DMS), o CRM não trabalha.
    const conta = await currentTx().execute(sql`select 1 from liame.connected_account a where a.brand_id = ${brandId} and a.provider = 'regemcast' and ${contaConectada('a')} limit 1`);
    if (!conta.rows[0]) return { semRegemcast: true, semDesconto: false, semOferta: false };
    const desconto = await currentTx().execute(sql`select 1 from liame.message_discount where brand_id = ${brandId}`);
    const marca = await marcaDoCriativo(brandId, fuso, agora);
    return { semRegemcast: false, semDesconto: !desconto.rows[0], semOferta: !marca || !marca.conteudo.offers.items.length };
  }

  /**
   * O que o Social media, ligado, tem e o que o segura: nenhuma loja do Perfil no Google conectada nesta marca (sem ela
   * não há avaliação para responder; a conta que o Google recusou não serve) e a fila dele, as vezes que esperam as
   * sugestões, com o teto de IA da empresa quando é ele que as segura (o porquê que a vez guarda, como a tela Avaliações
   * lê). Com os posts ligados, também o que segura os posts: nenhum Instagram nem Página conectados à marca, nenhuma foto
   * pronta nas Fotos, nenhum item da pauta aprovada daqui em diante (no fuso da empresa) e os dias da pauta na fila dele,
   * com o teto de IA quando é ele que os segura. O que pesa mais é decidido em `agoraDoSocial`.
   */
  private async oQueSeguraOSocial(
    tenantId: string,
    brandId: string,
    postsLigados: boolean,
    fuso: string,
    agora: Date,
  ): Promise<{ semPerfil: boolean; fila: FilaDoSocial; posts: PostsAgora | null }> {
    const tx = currentTx();
    const posts = postsLigados ? await this.oQueSeguraOsPosts(tenantId, brandId, fuso, agora) : null;
    const loja = await tx.execute(sql`select 1 from liame.connected_account a where a.brand_id = ${brandId} and a.provider = ${PROVEDOR_PERFIL_GOOGLE} and ${contaConectada('a')} limit 1`);
    const fila = (
      await tx.execute<{ avaliacoes: number; desde: Date | string | null; motivos: string[] | null }>(sql`
        select count(*)::int as avaliacoes, min(s.created_at) as desde, array_agg(distinct s.reason) filter (where s.reason is not null) as motivos
          from liame.review_suggestion s
         where s.brand_id = ${brandId} and s.status = 'esperando'`)
    ).rows[0];
    const tetos = new Set((fila?.motivos ?? []).map((m) => ESPERA_PELO_TETO.get(m)));
    return {
      semPerfil: !loja.rows[0],
      fila: {
        avaliacoes: Number(fila?.avaliacoes ?? 0),
        desde: fila?.desde ? iso(fila.desde) : null,
        teto: tetos.has('limite_mes') ? 'mes' : tetos.has('limite_dia') ? 'dia' : null,
      },
      posts,
    };
  }

  /**
   * O que segura os posts do Social media agora (P21): as mesmas condições que a rotina confere antes de chamar o modelo
   * (os canais conectados à marca e as Fotos prontas; `worker/posts-sugeridos.service.ts`), a pauta aprovada daqui em
   * diante (de hoje a duas semanas, no fuso da empresa: a rotina abre amanhã e depois) e a fila dos dias, com o teto de IA
   * quando é ele que a segura (o porquê que a vez guarda, pelo mesmo código das respostas).
   */
  private async oQueSeguraOsPosts(tenantId: string, brandId: string, fuso: string, agora: Date): Promise<PostsAgora> {
    const tx = currentTx();
    const rede = await tx.execute(sql`
      select 1 from liame.connected_account a
       where a.brand_id = ${brandId} and a.provider in ${CANAIS_DA_META.map((c) => PROVEDOR_DO_CANAL[c])} and ${contaConectada('a')} limit 1`);
    const foto = await tx.execute(
      sql`select 1 from liame.brand_photo f where f.brand_id = ${brandId} and f.status = 'pronta' and f.removed_at is null and f.kind = 'foto_produto' limit 1`,
    );
    const hoje = diaNoFuso(agora, fuso);
    const pauta = await itensDaPauta(tx, tenantId, brandId, hoje, somarDias(hoje, 14));
    const fila = (
      await tx.execute<{ dias: number; desde: Date | string | null; motivos: string[] | null }>(sql`
        select count(*)::int as dias, min(s.created_at) as desde, array_agg(distinct s.reason) filter (where s.reason is not null) as motivos
          from liame.post_suggestion s
         where s.brand_id = ${brandId} and s.status = 'esperando'`)
    ).rows[0];
    const tetos = new Set((fila?.motivos ?? []).map((m) => ESPERA_PELO_TETO.get(m)));
    return {
      semRede: !rede.rows[0],
      semFotos: !foto.rows[0],
      semPauta: !pauta.some((i) => !ehNadaNovo(i.item)),
      fila: {
        dias: Number(fila?.dias ?? 0),
        desde: fila?.desde ? iso(fila.desde) : null,
        teto: tetos.has('limite_mes') ? 'mes' : tetos.has('limite_dia') ? 'dia' : null,
      },
    };
  }

  /** "O que fez": os acontecimentos do membro nesta marca nos últimos 90 dias, do mais novo para o mais antigo. */
  async atividade(auth: QuemVeAEquipe, key: string, query: TeamActivityQuery, agora = new Date()): Promise<TeamActivityResponse> {
    const tenantId = this.empresa(auth);
    if (!ehMembro(key)) throw new AppProblem(404, 'nao-encontrado', 'Não encontramos', 'Este funcionário não faz parte da equipe.');
    await this.exigirMarca(query.brand_id);
    const desde = new Date(agora.getTime() - DIAS_DA_ATIVIDADE * 86_400_000).toISOString();
    const { items, hasMore } = await atividadeDoMembro(
      currentTx(),
      key,
      {
        tenantId,
        brandId: query.brand_id,
        userId: auth.userId,
        desde,
        podePlanos: auth.permissions.has('planos.ver'),
        podeDossie: auth.permissions.has('dossie.ver'),
        podePecas: auth.permissions.has('campanhas.ver'),
      },
      query.limit,
    );
    return { brand_id: query.brand_id, member: key, since: desde, items, has_more: hasMore, generated_at: agora.toISOString() };
  }

  /** A sombra do Gestor de tráfego nesta marca: o que ele teria feito, o que a pessoa fez e o resultado da comparação. */
  async sombra(auth: AuthContext, query: TeamShadowQuery, agora = new Date()): Promise<TeamShadowResponse> {
    const tenantId = this.empresa(auth);
    await this.exigirMarca(query.brand_id);
    const tx = currentTx();
    const linhas = (
      await tx.execute<{
        id: string;
        decided_on: string;
        campaign_id: string;
        campaign_name: string;
        provider: string;
        tool: string;
        percent: number | string | null;
        confidence_pct: string;
        status: string;
        evaluate_on: string;
        human_action: string | null;
        human_action_on: string | null;
        agreement: string | null;
        regret_label: string | null;
        regret_micros: string | null;
        connected_account_id: string;
        pedido_id: string | null;
        pedido_status: NonNullable<TeamShadowDecision['request']>['status'] | null;
        pedido_em: Date | string | null;
        pedido_do_funcionario: string | null;
        tentou_em: Date | string | null;
        nao_pediu: string | null;
        nao_pediu_motivo: string | null;
      }>(sql`
        select d.id, d.decided_on::text as decided_on, d.campaign_id, c.name as campaign_name, d.provider, d.tool,
               (d.params->>'percent')::numeric::integer as percent, to_char(d.confidence * 100, 'FM990.0') as confidence_pct, d.status,
               d.evaluate_on::text as evaluate_on, d.human_action, d.human_action_on::text as human_action_on, d.agreement, d.regret_label,
               d.action_regret_micros::text as regret_micros, d.connected_account_id,
               p.id as pedido_id, p.status as pedido_status, p.created_at as pedido_em, p.agent_key as pedido_do_funcionario,
               d.request_attempted_at as tentou_em, d.request_error as nao_pediu, d.request_error_detail as nao_pediu_motivo
          from liame.shadow_decision d join liame.campaign c on c.id = d.campaign_id
          -- O pedido mais recente que nasceu da recomendação (o da pessoa, pelo "Pedir esta mudança", ou o dele, no modo Aprovação).
          left join lateral (
            select r.id, r.status, r.created_at, r.agent_key from liame.action_request r
             where r.shadow_decision_id = d.id and r.tenant_id = d.tenant_id
             order by r.created_at desc, r.id desc limit 1
          ) p on true
         where d.tenant_id = ${tenantId} and d.brand_id = ${query.brand_id}
         order by d.decided_on desc, d.id desc
         limit ${query.limit + 1}`)
    ).rows;
    const vez = (
      await tx.execute<{ last_run_on: string | null; last_status: string | null; last_attempt_at: Date | string | null }>(sql`
        select last_run_on::text as last_run_on, last_status, last_attempt_at
          from liame.shadow_state where tenant_id = ${tenantId} and brand_id = ${query.brand_id}`)
    ).rows[0];
    const items: TeamShadowDecision[] = linhas.slice(0, query.limit).map((d) => ({
      id: d.id,
      decided_on: d.decided_on,
      campaign: { id: d.campaign_id, name: d.campaign_name, provider: d.provider },
      tool: d.tool,
      percent: d.percent === null ? null : Number(d.percent),
      confidence_pct: d.confidence_pct,
      status: d.status,
      evaluate_on: d.evaluate_on,
      human_action: d.human_action,
      human_action_on: d.human_action_on,
      agreement: d.agreement,
      regret_label: d.regret_label,
      regret_micros: d.regret_micros,
      connected_account_id: d.connected_account_id,
      // A rota já exige `campanhas.ver`, que é quem vê os pedidos de ação. O motivo de não ter pedido é o mesmo que a Atenção mostra.
      request: d.pedido_id && d.pedido_status && d.pedido_em ? { id: d.pedido_id, status: d.pedido_status, created_at: iso(d.pedido_em), agent_key: d.pedido_do_funcionario } : null,
      ...(d.nao_pediu && d.nao_pediu_motivo && d.tentou_em ? { not_requested: { code: d.nao_pediu, detail: d.nao_pediu_motivo, at: iso(d.tentou_em) } } : {}),
    }));
    return {
      brand_id: query.brand_id,
      rule_version: REGRAS_VERSAO,
      last_run: vez ? { on: vez.last_run_on, status: vez.last_status, at: vez.last_attempt_at ? iso(vez.last_attempt_at) : null } : null,
      items,
      has_more: linhas.length > query.limit,
      generated_at: agora.toISOString(),
    };
  }

  /** A empresa desliga o membro nesta marca: ele para de trabalhar e de custar; o histórico fica. O Compliance não desliga. */
  async desligar(auth: AuthContext, key: string, body: PauseTeamMemberRequest): Promise<TeamResponse> {
    const tenantId = this.empresa(auth);
    const membro = this.membroDesligavel(key);
    await this.exigirMarca(body.brand_id);
    const id = uuidv7();
    const motivo = body.reason ? motivoSemDadoPessoal(body.reason) : null;
    const r = await currentTx().execute(sql`
      insert into liame.agent_pause (id, tenant_id, brand_id, agent_key, paused_by, reason)
      values (${id}, ${tenantId}, ${body.brand_id}, ${membro}, ${auth.userId}, ${motivo})
      on conflict do nothing`);
    if (!r.rowCount) throw new AppProblem(409, 'ja-desligado', 'Já está desligado', 'Este funcionário já está desligado nesta marca.');
    auditDetail({ resourceId: id, after: { agent_key: membro, brand_id: body.brand_id, com_motivo: motivo !== null } });
    return this.ver(auth, body.brand_id);
  }

  /** A empresa liga de novo o membro nesta marca. */
  async ligar(auth: AuthContext, key: string, body: ResumeTeamMemberRequest): Promise<TeamResponse> {
    this.empresa(auth);
    const membro = this.membroDesligavel(key);
    await this.exigirMarca(body.brand_id);
    const r = await currentTx().execute<{ id: string }>(sql`
      update liame.agent_pause set resumed_at = now(), resumed_by = ${auth.userId}
       where brand_id = ${body.brand_id} and agent_key = ${membro} and resumed_at is null
       returning id`);
    const id = r.rows[0]?.id;
    if (!id) throw new AppProblem(409, 'ja-ligado', 'Já está ligado', 'Este funcionário não está desligado nesta marca.');
    // O Pesquisador ligado de novo: as leituras que esperavam por ele voltam para a fila na hora (P25).
    const leituras = membro === 'pesquisador' ? await acordarLeiturasDaMarca(currentTx(), body.brand_id) : 0;
    auditDetail({ resourceId: id, after: { agent_key: membro, brand_id: body.brand_id, ...(leituras ? { leituras_de_volta: leituras } : {}) } });
    return this.ver(auth, body.brand_id);
  }

  private membroDesligavel(key: string): Membro {
    if (!ehMembro(key)) throw new AppProblem(404, 'nao-encontrado', 'Não encontramos', 'Este funcionário não faz parte da equipe.');
    if (!EQUIPE[key].desligavel) {
      throw new AppProblem(422, 'nao-desliga', 'Este funcionário não desliga', 'Sem o Compliance, nenhum texto de IA aparece. Para parar tudo, use a parada da empresa.');
    }
    return key;
  }

  private async exigirMarca(brandId: string): Promise<void> {
    const b = await currentTx().execute(sql`select 1 from liame.brand where id = ${brandId} and archived_at is null`);
    if (!b.rows[0]) throw new AppProblem(404, 'nao-encontrado', 'Não encontramos', 'Marca não encontrada nesta empresa.');
  }

  private empresa(auth: QuemVeAEquipe): string {
    if (!auth.tenantId) throw new AppProblem(403, 'sem-empresa-ativa', 'Escolha uma empresa', 'Selecione uma empresa com acesso ativo.');
    return auth.tenantId;
  }
}
