import { type Database, type Tx, uuidv7, withSystem, withTenant } from '@liame/database';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { ActionRow } from '../actions/action.service.js';
import { BudgetService } from '../actions/budget.service.js';
import { recursoDoComentario } from '../actions/comentario-na-rede.js';
import { type ApplyResult, CONNECTORS, flagsDeEscrita } from '../actions/connectors.js';
import { type DecisaoJaTomada, saiPorDecisaoJaTomada, TOOLS } from '../actions/tools.js';
import { writeAudit } from '../audit/audit.js';
import { conversaDoRecurso, FERRAMENTA_DO_DIRECT_AUTOMATICO } from '../actions/direct-plano.js';
import { oQueSeguraOPassoDoRitmo } from '../campanhas/ritmo-portao.js';
import { oQueSeguraOCupomDoTeste } from '../campanhas/teste-portao.js';
import { oQueSeguraOAutomatico } from '../comentarios/automatico.js';
import { oQueSeguraODirectAutomatico } from '../direct/automatico.js';
import { ErroConector } from '../connectors/cliente-http.js';
import { CONTEINER_EM_PREPARO, COTA_DE_POSTS, VIDEO_EM_PREPARO } from '../connectors/meta/publicacao.js';
import { DATABASE } from '../database/database.module.js';
import { emitEvent } from '../events/outbox.js';
import { FlagService } from '../flags/flag.service.js';
import { KillSwitchService } from '../kill-switch/kill-switch.service.js';
import { inSpan } from '../observability/trace.js';
import { advance } from '../workflow/workflow.js';
import { type JobScope, tenantFilter } from './outbox-publisher.js';

/** Execução travada por mais que isto (worker caiu no meio) volta para a fila. */
const STUCK_MINUTES = 10;

/** Quantas vezes a execução espera a plataforma (limite de uso, fora do ar) antes de encerrar a ação. */
export const MAX_ADIAMENTOS = 6;
const ESPERA_MINIMA_MS = 60_000;
const ESPERA_MAXIMA_MS = 2 * 3_600_000;

/** O que a plataforma manda esperar: limite de uso, falha passageira e o disjuntor aberto. O resto é recusa ou defeito. */
const ADIA = new Set(['limite', 'transitorio', 'circuito_aberto']);
const NOME_DO_PROVEDOR: Record<string, string> = {
  meta_ads: 'a Meta',
  google_ads: 'o Google',
  regem: 'o Regem',
  regemcast: 'o RegemCast',
  google_business: 'o Google',
  // O post da marca (A6, Z5b): o provedor do pedido é o da conta do primeiro canal.
  instagram: 'o Instagram',
  facebook_page: 'a Meta',
};
/** No Google, o limite de uso é do projeto do Liame, para todas as empresas juntas (Google Ads e Perfil da Empresa). */
const LIMITE_DO_PROJETO = new Set(['google_ads', 'google_business']);

/**
 * Quanto esperar até a próxima tentativa: o que a plataforma pediu, ou 1 minuto dobrando a cada vez; no máximo 2 horas.
 * Nunca menos que o recuo da vez, para a ação não bater de novo em seguida.
 */
export function esperaDoAdiamento(esperarMs: number | null, tentativa: number): number {
  const recuo = ESPERA_MINIMA_MS * 2 ** Math.max(0, tentativa - 1);
  return Math.min(ESPERA_MAXIMA_MS, Math.max(esperarMs && esperarMs > 0 ? esperarMs : 0, recuo));
}

/** Por que a execução esperou, em palavras (sem o texto da plataforma: ele pode trazer o que não é para a tela). */
function motivoDoAdiamento(err: ErroConector): string {
  // O post do Instagram (A6, Z5b): o contêiner que ainda prepara a foto e o limite de posts do dia não são "limite de uso".
  if (err.codigoProvider === CONTEINER_EM_PREPARO) return 'o Instagram ainda prepara a foto do post';
  if (err.codigoProvider === VIDEO_EM_PREPARO) return 'a Meta ainda prepara o vídeo do post';
  if (err.codigoProvider === COTA_DE_POSTS) return 'o Instagram chegou ao limite de posts pela API nas últimas 24 horas';
  const quem = NOME_DO_PROVEDOR[err.provider] ?? 'a plataforma';
  // No Google o limite de operações é do projeto, para todas as contas juntas (não há limite por conta de anúncios).
  if (err.tipo === 'limite') return `${quem} pediu para esperar (${LIMITE_DO_PROJETO.has(err.provider) ? 'limite de uso do Google' : 'limite de uso da conta'})`;
  if (err.tipo === 'circuito_aberto') return `${quem} falhou várias vezes seguidas`;
  return `${quem} não respondeu`;
}

type Outcome =
  | { status: 'executada' | 'falhou' | 'estado_mudou' | 'bloqueada'; reason: string | null; result?: Record<string, unknown>; version?: number }
  /**
   * A plataforma mandou esperar: nada foi dado como feito, e a ação volta para a fila com a hora da próxima tentativa.
   * `fixa`: a espera é a que o connector pediu, sem dobrar e sem contar tentativa (o vídeo que a Meta prepara, A6, Z10;
   * D-A6-69: quem encerra, em 5 minutos, é o connector).
   */
  | { status: 'adiada'; reason: string; esperarMs: number | null; fixa?: boolean; result?: undefined; version?: undefined };

/** O connector não aplicou: alguém mexeu no recurso desde o pedido, ou o provedor recusou de vez. */
function recusa(r: Exclude<ApplyResult, { ok: true }>): Outcome {
  if (r.reason === 'recusado') return { status: 'falhou', reason: r.mensagem };
  return { status: 'estado_mudou', reason: 'o recurso mudou desde o pedido; nada foi sobrescrito', result: r.current.state };
}

/**
 * Action Service, lado da execução (ADR-007): pega as ações aprovadas (SKIP LOCKED) e, na hora de
 * executar, confere tudo de novo: trava, flag de escrita, aprovação válida para o plano atual e o
 * estado no provedor. Se o estado mudou desde o pedido, alguém mexeu: não sobrescreve.
 */
@Injectable()
export class ActionExecutor {
  private readonly logger = new Logger('acoes');

  constructor(
    @Inject(DATABASE) private readonly database: Database | null,
    private readonly budget: BudgetService,
    private readonly switches: KillSwitchService,
    private readonly flags: FlagService,
  ) {}

  private get db() {
    if (!this.database) throw new Error('acoes: sem banco');
    return this.database.db;
  }

  /** Um ciclo: devolve à fila as travadas, expira as vencidas e executa um lote. */
  async runCycle(limit = 20, scope: JobScope = {}): Promise<number> {
    if (!this.database) return 0;
    await this.requeueStuck(scope);
    await this.expirePending(scope);
    return this.executeBatch(limit, scope);
  }

  async executeBatch(limit = 20, scope: JobScope = {}): Promise<number> {
    const claimed = await withSystem(this.db, async (tx) => {
      // A ação que a plataforma mandou esperar só volta quando chega a hora dela.
      const r = await tx.execute<{ id: string; tenant_id: string; trace_context: string | null; tool: string; provider: string }>(sql`
        select id, tenant_id, trace_context, tool, provider from liame.action_request
         where status = 'aprovada' and (next_attempt_at is null or next_attempt_at <= now()) ${tenantFilter(scope, sql`tenant_id`)}
         order by updated_at limit ${limit}
         for update skip locked`);
      if (r.rows.length) {
        await tx.execute(sql`update liame.action_request set status = 'executando', updated_at = now() where id in ${r.rows.map((x) => x.id)}`);
      }
      return r.rows;
    });
    for (const c of claimed) {
      try {
        // O span continua o trace da requisição que pediu a ação (API → worker → connector).
        await inSpan('acao.executar', { 'liame.action_id': c.id, 'liame.tool': c.tool, 'liame.provider': c.provider }, () => this.executeOne(c.tenant_id, c.id), c.trace_context);
      } catch (err) {
        // Erro inesperado: a ação volta para 'aprovada' pelo requeue depois do prazo; o motivo fica no log.
        this.logger.error(`ação ${c.id} falhou ao executar: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    return claimed.length;
  }

  /** Executa uma ação sob o contexto da empresa dela (RLS), numa transação só com o registro. */
  private async executeOne(tenantId: string, id: string): Promise<void> {
    await withTenant(this.db, tenantId, async (tx) => {
      const r = await tx.execute<ActionRow>(sql`select * from liame.action_request where id = ${id} and status = 'executando' for update`);
      const row = r.rows[0];
      if (!row) return;
      // A ferramenta com hora própria (o post: só das 8h às 22h no fuso da empresa, D-A6-33) não sai fora dela, nem
      // depois de um adiamento que passou da janela: volta para a fila com a hora em que pode sair, sem contar tentativa.
      const espera = await this.horaDaFerramenta(tx, tenantId, row);
      if (espera && espera.getTime() > Date.now()) {
        await this.esperarAHora(tx, row, espera);
        return;
      }
      const startedAt = new Date().toISOString();
      const approval = await this.validApproval(tx, row);
      let outcome = await this.run(tx, row, approval);
      // A espera fixa (o vídeo que a Meta prepara) não conta tentativa: quem encerra é o connector.
      const tentativas = Number(row.attempts ?? 0) + (outcome.status === 'adiada' && outcome.fixa ? 0 : 1);
      // Esperou vezes demais: a ação se encerra e a reserva volta ao envelope. Pode ter sobrado uma tentativa sem
      // resposta, então quem pediu confere na plataforma antes de pedir de novo.
      if (outcome.status === 'adiada' && !outcome.fixa && tentativas >= MAX_ADIAMENTOS) {
        outcome = {
          status: 'falhou',
          reason: `${outcome.reason}; depois de ${MAX_ADIAMENTOS} tentativas, a ação foi encerrada. Confira o objeto na plataforma e peça de novo, se ainda fizer sentido.`,
        };
      }

      await tx.execute(sql`
        insert into liame.action_execution (id, tenant_id, action_request_id, plan_hash, expected_state, expected_version, observed_state,
                                            desired_state, result_state, provider_version, status, error, started_at)
        values (${uuidv7()}, ${tenantId}, ${id}, ${row.plan_hash}, ${JSON.stringify(row.before_state)}::jsonb, ${row.before_version},
                ${outcome.status === 'estado_mudou' ? JSON.stringify(outcome.result ?? null) : null}::jsonb,
                ${JSON.stringify(row.desired_state)}::jsonb,
                ${outcome.status === 'executada' ? JSON.stringify(outcome.result ?? null) : null}::jsonb,
                ${outcome.version ?? null}, ${outcome.status}, ${outcome.reason}, ${startedAt})`);

      if (outcome.status === 'adiada') {
        const espera = outcome.fixa ? (outcome.esperarMs ?? ESPERA_MINIMA_MS) : esperaDoAdiamento(outcome.esperarMs, tentativas);
        await this.adiar(tx, row, approval, outcome.reason, espera, tentativas);
        return;
      }

      const ok = outcome.status === 'executada';
      await tx.execute(sql`
        update liame.action_request set status = ${ok ? 'executada' : 'falhou'}, status_reason = ${outcome.reason}, next_attempt_at = null, updated_at = now()
         where id = ${id}`);
      if (ok) {
        await this.budget.executed(tx, { tenantId, brandId: row.brand_id, actionId: id, amountMicros: Number(row.reserved_micros) });
      } else {
        await this.budget.release(tx, tenantId, id);
      }
      await advance(tx, {
        tenantId,
        kind: 'acao',
        subjectId: id,
        steps: [{ name: 'execucao', status: ok ? 'concluido' : 'falhou', output: { status: outcome.status, reason: outcome.reason } }],
        run: ok ? 'concluido' : 'falhou',
      });
      await emitEvent(tx, {
        tenantId,
        type: ok ? 'liame.action.executed' : 'liame.action.failed',
        subject: id,
        data: { action_id: id, status: outcome.status, reason: outcome.reason },
      });
      // Quem executou foi o sistema, em nome da aprovação registrada (ADR-017: o ator real fica na aprovação).
      await writeAudit(tx, {
        tenantId,
        actorType: 'system',
        actorId: null,
        actorLabel: 'Liame (execução)',
        action: ok ? 'acao.executar' : 'acao.falhar',
        resourceType: 'action_request',
        resourceId: id,
        before: row.before_state,
        after: ok ? (outcome.result ?? null) : { status: outcome.status, reason: outcome.reason },
        approvalId: approval,
        tool: row.tool,
        origin: 'worker',
      });
    });
  }

  /** As checagens da hora e a escrita no provedor. */
  private async run(tx: Tx, row: ActionRow, approvalId: string | null): Promise<Outcome> {
    const alvo = { tenantId: row.tenant_id, provider: row.provider, brandId: row.brand_id, accountId: row.account_id, tool: row.tool };
    // A trava de outra ferramenta que também para esta (A6, Z5d: a do `post_publicar` para a nova tentativa do post).
    const tambem = TOOLS[row.tool]?.travaTambem;
    const stop = (await this.switches.check(tx, alvo)) ?? (tambem ? await this.switches.check(tx, { ...alvo, tool: tambem }) : null);
    if (stop) return { status: 'bloqueada', reason: `trava ativa (${stop.level}): ${stop.reason}` };
    // A decisão já tomada (a resposta automática, A6, Z11, parte 2e-1; o passo do ritmo da semana, plano da região, R7):
    // o portão dela de novo, agora. Desligar o atendimento, tirar o tipo, parar o ritmo ou desligar a função segura na
    // hora o que está na fila.
    const ferramenta = TOOLS[row.tool];
    if (saiPorDecisaoJaTomada(ferramenta)) {
      const portao = this.portaoDaDecisao[ferramenta.decisaoJaTomada];
      const segura = await portao.segura(tx, row);
      if (segura) return { status: 'bloqueada', reason: `${portao.rotulo}: ${segura}` };
    }
    if (!approvalId && !(await this.autoApproved(row))) return { status: 'bloqueada', reason: 'sem aprovação válida para o plano atual' };
    const connector = CONNECTORS[row.provider];
    if (!connector) return { status: 'falhou', reason: `provedor ${row.provider} sem connector` };
    // As flags do conector para o recurso, todas ligadas (A6, Z5: o post no Perfil no Google pede a dos posts e a do Perfil).
    for (const flag of flagsDeEscrita(connector, row.resource_id)) {
      const on = await this.flags.isEnabled(flag, this.flags.context({ tenantId: row.tenant_id, brandId: row.brand_id, accountId: row.account_id }));
      if (!on) return { status: 'bloqueada', reason: `escrita em ${row.provider} desligada` };
    }
    // A flag da ferramenta, além da do conector (A6, Z11: responder e ocultar comentários).
    const daFerramenta = TOOLS[row.tool]?.flag;
    if (daFerramenta) {
      const on = await this.flags.isEnabled(daFerramenta, this.flags.context({ tenantId: row.tenant_id, brandId: row.brand_id, accountId: row.account_id }));
      if (!on) return { status: 'bloqueada', reason: `${row.tool} desligada` };
    }
    const ref = { tenantId: row.tenant_id, accountId: row.account_id, resourceId: row.resource_id };
    const expected = row.before_version ?? 0;
    // Primeiro valida (quando o provedor oferece), depois aplica.
    const attrs = { 'liame.provider': row.provider, 'liame.tool': row.tool };
    try {
      const quem = { requestedBy: row.requested_by, tool: row.tool, actorType: row.actor_type };
      const check = await inSpan('conector.validar', attrs, () => connector.apply(tx, ref, row.desired_state, expected, { validateOnly: true, ...quem }));
      if (!check.ok) return recusa(check);
      const applied = await inSpan('conector.aplicar', attrs, () => connector.apply(tx, ref, row.desired_state, expected, quem));
      if (!applied.ok) return recusa(applied);
      return { status: 'executada', reason: null, result: applied.state, version: applied.version };
    } catch (err) {
      // A plataforma mandou esperar (limite de uso) ou não respondeu: a ação é adiada, em vez de insistir (A4-3).
      // O erro vem do cliente HTTP, fora do banco: a transação segue boa para gravar a espera.
      if (err instanceof ErroConector && ADIA.has(err.tipo)) {
        return { status: 'adiada', reason: motivoDoAdiamento(err), esperarMs: err.esperarMs, ...(err.codigoProvider === VIDEO_EM_PREPARO ? { fixa: true } : {}) };
      }
      throw err;
    }
  }

  /** A hora em que a ferramenta pode executar agora (`executeAt`), no fuso da empresa; nula = a qualquer hora. */
  private async horaDaFerramenta(tx: Tx, tenantId: string, row: ActionRow): Promise<Date | null> {
    const tool = TOOLS[row.tool];
    if (!tool?.executeAt) return null;
    const r = await tx.execute<{ timezone: string | null }>(sql`select timezone from liame.organization where id = ${tenantId}`);
    return tool.executeAt(row.before_state ?? {}, new Date(), r.rows[0]?.timezone ?? 'America/Sao_Paulo');
  }

  /** Fora da hora da ferramenta: a ação volta para a fila, aprovada, para a hora em que pode sair (não é tentativa). */
  private async esperarAHora(tx: Tx, row: ActionRow, quando: Date): Promise<void> {
    const motivo = 'espera a hora em que pode sair';
    await tx.execute(sql`
      update liame.action_request
         set status = 'aprovada', status_reason = ${motivo}, next_attempt_at = ${quando.toISOString()}::timestamptz, updated_at = now()
       where id = ${row.id}`);
    await writeAudit(tx, {
      tenantId: row.tenant_id,
      actorType: 'system',
      actorId: null,
      actorLabel: 'Liame (execução)',
      action: 'acao.esperar_hora',
      resourceType: 'action_request',
      resourceId: row.id,
      after: { motivo, ate: quando.toISOString() },
      approvalId: null,
      tool: row.tool,
      origin: 'worker',
    });
    this.logger.log(`ação ${row.id} espera a hora da ferramenta (${quando.toISOString()})`);
  }

  /** A ação volta para a fila, aprovada, com a hora da próxima tentativa; a reserva do envelope fica. */
  private async adiar(tx: Tx, row: ActionRow, approvalId: string | null, motivo: string, esperaMs: number, tentativas: number): Promise<void> {
    const segundos = Math.ceil(esperaMs / 1000);
    await tx.execute(sql`
      update liame.action_request
         set status = 'aprovada', status_reason = ${motivo}, attempts = ${tentativas},
             next_attempt_at = now() + make_interval(secs => ${segundos}), updated_at = now()
       where id = ${row.id}`);
    await advance(tx, {
      tenantId: row.tenant_id,
      kind: 'acao',
      subjectId: row.id,
      steps: [{ name: 'execucao', status: 'aguardando', output: { adiada: true, motivo, tentativa: tentativas } }],
      run: 'em_andamento',
    });
    await writeAudit(tx, {
      tenantId: row.tenant_id,
      actorType: 'system',
      actorId: null,
      actorLabel: 'Liame (execução)',
      action: 'acao.adiar',
      resourceType: 'action_request',
      resourceId: row.id,
      after: { motivo, tentativa: tentativas, espera_segundos: segundos },
      approvalId,
      tool: row.tool,
      origin: 'worker',
    });
    this.logger.warn(`ação ${row.id} adiada por ${segundos} s (tentativa ${tentativas} de ${MAX_ADIAMENTOS}): ${motivo}`);
  }

  /** Aprovação suficiente para o hash atual do plano, ou nula. */
  private async validApproval(tx: Tx, row: ActionRow): Promise<string | null> {
    const r = await tx.execute<{ id: string }>(sql`
      select id from liame.approval
       where action_request_id = ${row.id} and plan_hash = ${row.plan_hash} and sufficient
       order by created_at desc limit 1`);
    return r.rows[0]?.id ?? null;
  }

  /**
   * Aprovada pela política (autonomia) e o autopilot continua ligado agora; ou a ação que uma pessoa pediu e que a
   * ferramenta deixa direta (`directByPerson`: pausar um envio de mensagem), que não depende do autopilot.
   */
  /**
   * O portão de cada decisão já tomada (`decisaoJaTomada`), conferido de novo logo antes de executar, e o começo do
   * motivo que fica no pedido quando ele segura. O `Record` obriga o portão de cada decisão: a decisão nova sem portão
   * não compila, e o pedido da rotina nunca executa só pelo `autoApproved`, sem portão nenhum.
   */
  private readonly portaoDaDecisao: Record<DecisaoJaTomada, { rotulo: string; segura: (tx: Tx, row: ActionRow) => Promise<string | null> }> = {
    atendimento_automatico: { rotulo: 'atendimento automático', segura: (tx, row) => this.portaoDoAutomatico(tx, row) },
    ritmo_da_semana: { rotulo: 'ritmo da semana', segura: (tx, row) => this.portaoDoRitmo(tx, row) },
    teste: { rotulo: 'teste de criativo', segura: (tx, row) => this.portaoDoTeste(tx, row) },
  };

  /**
   * O portão do atendimento automático na hora de publicar (A6, Z11, parte 2e-1): o mesmo da criação do pedido. Nulo
   * quando vale; senão, o porquê. Só o pedido do funcionário de IA, de um comentário de uma marca, passa.
   */
  private async portaoDoAutomatico(tx: Tx, row: ActionRow): Promise<string | null> {
    // O Direct (A6, Z12, parte 5a): o portão da conversa de agora, o mesmo do pedido.
    if (row.tool === FERRAMENTA_DO_DIRECT_AUTOMATICO) {
      const conversationId = row.resource_id ? conversaDoRecurso(row.resource_id) : null;
      if (row.actor_type !== 'agent' || !row.brand_id || !conversationId || !row.account_id) return 'fora_do_automatico';
      const portao = await oQueSeguraODirectAutomatico(tx, this.flags, { tenantId: row.tenant_id, brandId: row.brand_id, connectedAccountId: row.account_id, conversationId }, new Date());
      return 'segura' in portao ? portao.segura : null;
    }
    const prefixo = recursoDoComentario('');
    const commentId = row.resource_id?.startsWith(prefixo) ? row.resource_id.slice(prefixo.length) : null;
    if (row.actor_type !== 'agent' || !row.brand_id || !commentId || !row.account_id) return 'fora_do_automatico';
    return oQueSeguraOAutomatico(tx, this.flags, { tenantId: row.tenant_id, brandId: row.brand_id, connectedAccountId: row.account_id, commentId });
  }

  /**
   * O portão do cupom do teste de criativo na hora de criar (plano da região, R8): o mesmo do pedido, pelo que o pedido
   * guardou (o teste, a letra, o código e a regra). Nulo quando vale; senão, o porquê. Só o pedido do funcionário de IA passa.
   */
  private async portaoDoTeste(tx: Tx, row: ActionRow): Promise<string | null> {
    const desejado = (row.desired_state ?? {}) as { codigo?: unknown; regra?: unknown; teste?: { id?: unknown; letra?: unknown } };
    const { id, letra } = desejado.teste ?? {};
    if (row.actor_type !== 'agent' || !row.brand_id || !row.account_id || typeof desejado.codigo !== 'string' || typeof id !== 'string' || (letra !== 'A' && letra !== 'B')) return 'fora_do_teste';
    return oQueSeguraOCupomDoTeste(tx, this.flags, { tenantId: row.tenant_id, brandId: row.brand_id, accountId: row.account_id, codigo: desejado.codigo, regra: desejado.regra, teste: id, letra });
  }

  /**
   * O portão do passo do ritmo da semana na hora de mudar a verba (R7, parte 1b-2): o mesmo do pedido, pelo passo que
   * este pedido executa. Nulo quando vale; senão, o porquê. Só o pedido do funcionário de IA passa.
   */
  private async portaoDoRitmo(tx: Tx, row: ActionRow): Promise<string | null> {
    const valor = (row.desired_state as { daily_budget_micros?: unknown } | null)?.daily_budget_micros;
    if (row.actor_type !== 'agent' || !row.brand_id || !row.account_id || !row.resource_id || typeof valor !== 'number') return 'fora_do_ritmo';
    return oQueSeguraOPassoDoRitmo(
      tx,
      this.flags,
      { tenantId: row.tenant_id, brandId: row.brand_id, accountId: row.account_id, resourceId: row.resource_id, valorMicros: valor, passo: { acao: row.id } },
      new Date(),
    );
  }

  private async autoApproved(row: ActionRow): Promise<boolean> {
    // A aprovação é no destino (Hub DMS F5, parte D; F5-9): a flag da ferramenta é conferida logo depois, em `run`.
    if (TOOLS[row.tool]?.aprovacaoNoDestino) return true;
    if (row.mode !== 'LIMITED_AUTO' && row.mode !== 'AUTO') return false;
    if (row.actor_type === 'human' && TOOLS[row.tool]?.directByPerson) return true;
    // A resposta automática e o passo do ritmo da semana: o portão foi conferido logo antes, em `run` (e na criação);
    // não dependem do `autopilot`.
    if (row.actor_type === 'agent' && saiPorDecisaoJaTomada(TOOLS[row.tool])) return true;
    return this.flags.isEnabled('autopilot', this.flags.context({ tenantId: row.tenant_id, brandId: row.brand_id }));
  }

  /** Pedido que ninguém aprovou no prazo expira e devolve a reserva. */
  async expirePending(scope: JobScope = {}): Promise<number> {
    const expired = await withSystem(this.db, (tx) =>
      tx.execute<{ id: string; tenant_id: string }>(sql`
        update liame.action_request set status = 'expirada', status_reason = 'ninguém aprovou no prazo', updated_at = now()
         where status = 'aguardando_aprovacao' and expires_at <= now() ${tenantFilter(scope, sql`tenant_id`)}
         returning id, tenant_id`),
    );
    for (const e of expired.rows) {
      await withTenant(this.db, e.tenant_id, async (tx) => {
        await this.budget.release(tx, e.tenant_id, e.id);
        await advance(tx, { tenantId: e.tenant_id, kind: 'acao', subjectId: e.id, steps: [{ name: 'aprovacao', status: 'falhou', output: { motivo: 'expirou' } }], run: 'falhou' });
        await writeAudit(tx, {
          tenantId: e.tenant_id,
          actorType: 'system',
          actorId: null,
          actorLabel: 'Liame (prazo)',
          action: 'acao.expirar',
          resourceType: 'action_request',
          resourceId: e.id,
          origin: 'worker',
        });
      });
    }
    return expired.rows.length;
  }

  /** Execução que ficou travada (worker caiu antes do commit) volta para a fila. */
  async requeueStuck(scope: JobScope = {}): Promise<number> {
    const r = await withSystem(this.db, (tx) =>
      tx.execute(sql`
        update liame.action_request set status = 'aprovada', updated_at = now()
         where status = 'executando' and updated_at < now() - make_interval(mins => ${STUCK_MINUTES}) ${tenantFilter(scope, sql`tenant_id`)}`),
    );
    return r.rowCount ?? 0;
  }
}
