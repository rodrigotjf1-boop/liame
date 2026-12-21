import {
  CONTENT_PLAN_CHANNELS,
  CONTENT_PLAN_FORMS_THAT_CREATE,
  type ContentPlanForm,
  CreateContentPlanRequest,
} from '@liame/contracts';
import { type Database, type Tx, uuidv7, withSystem } from '@liame/database';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { ESTRATEGISTA } from '../ai/estrategista/prompt.js';
import { naTransacaoDaEmpresa } from '../ai/na-empresa.js';
import { funcionarioAtivo } from '../ai/registro/ativacao.js';
import { activeTraceId, writeAudit } from '../audit/audit.js';
import { FLAG_COBRANCA } from '../cobranca/assinatura.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { contaConectada } from '../connections/conectada.js';
import { ClienteConector, ErroConector } from '../connectors/cliente-http.js';
import { enderecosDasPlataformas } from '../connectors/enderecos.js';
import { PROVEDOR_INSTAGRAM } from '../connectors/meta/publicacao.js';
import { comAcessoDaLoja, type CredencialDaLoja, recusaDaLoja } from '../connectors/regem/acesso-da-loja.js';
import { pedidoDePlanoNoRegem, pedidosDePlanoNoRegem, responderPedidoDePlanoNoRegem } from '../connectors/regem/conector-regem.js';
import {
  ESCOPO_DO_PEDIDO_DE_PLANO,
  type PedidoDePlanoRegem,
  problemasDaRespostaDoPedido,
  type RespostaDoPedidoRegem,
  SITUACOES_ACABADAS_NO_REGEM,
  TIPO_DO_AVISO_DO_PEDIDO,
} from '../connectors/regem/pedido-de-plano.js';
import { ConteudoService, FLAG_DO_PLANO_DE_CONTEUDO } from '../conteudo/conteudo.service.js';
import { CriarMidiaDoItemService } from '../conteudo/criar-midia.service.js';
import type { FonteDaCriacao } from '../conteudo/criar-do-zero.js';
import { diaNoFuso } from '../conteudo/pecas.js';
import {
  DIAS_DOS_PEDIDOS,
  esperaDaResposta,
  mesDoDia,
  mixDoPedido,
  type NaoDeu,
  naoDeuPeloProblema,
  nomeParaMostrar,
  type NotaDoPedido,
  objetivoDoPedido,
  periodoDoPedido,
  produtoDoPedido,
  respostaJaHavia,
  respostaNaoDeu,
  respostaPronto,
  umaLinha,
} from '../conteudo/pedido-pelo-mister.js';
import { PlanoDeConteudoService, TETO_PADRAO } from '../conteudo/plano-de-conteudo.service.js';
import { FLAG_DO_RESUMO_MISTER, linksDoLiame } from '../conteudo/resumo-mister.js';
import { type AuthContext, currentTx } from '../context/request-context.js';
import { DATABASE } from '../database/database.module.js';
import { AppProblem } from '../errors/problems.js';
import { FlagService } from '../flags/flag.service.js';
import { VaultService } from '../vault/vault.service.js';
import type { InboxRow } from './inbox-processor.js';
import { naOrdemDaFila, vezNaFila } from './ordem-da-fila.js';
import { type JobScope, tenantFilter } from './outbox-publisher.js';
import { credencialNoCofre, resumoDaCredencial } from './resumo-mister.service.js';
import { eventoDoRegem, lojaDoEvento } from './vendas-loop.js';

// O pedido do próximo plano que sai da conversa com o Mister do Regem (P55; §20 de `docs/plano-conteudo.md`; D-PC-97 a
// D-PC-102; migration 0210). Fica na pasta do worker porque abre e reserva as filas em escopo de sistema (regra
// `liame-escopo-sistema`); a conta de cada loja e de cada pedido roda na transação da empresa. As regras puras estão em
// `conteudo/pedido-pelo-mister.ts`. O caminho:
//   1. o aviso do Regem (`marketing.plano.pedido`) é SÓ gatilho: põe a loja na vez. Repetido, não faz nada duas vezes;
//   2. a vez de cada loja (na hora do aviso e, de reserva, a cada 10 minutos: o pedido vence em 1 hora): lê a lista dos
//      pedidos abertos e busca os que ainda não tem. UM pedido do Regem é UMA linha (o índice único);
//   3. o pedido vira plano pelo MESMO serviço da tela (`PlanoDeConteudoService.pedir`), "montando", na forma do plano atual
//      da marca, com a escolha da marca travada: o limite do mês e o de custo valem para dois pedidos ao mesmo tempo, e
//      são conferidos antes de qualquer chamada de IA. O plano e o pedido gravam juntos: a queda no meio não deixa plano
//      órfão, e a volta continua de onde parou. O plano espera a aprovação de sempre: nada publica sozinho;
//   4. a montagem é do Estrategista, como em todo plano; aqui se acompanha até o desfecho;
//   5. a resposta fica congelada e vai ao Regem por uma fila durável até ele confirmar ou o prazo do pedido acabar.
// O nome de quem pediu só se guarda e se mostra: não vai ao Estrategista nem a log.

/** A loja ou o pedido reservado volta para a fila depois disto, se o worker cair no meio. */
const RESERVA = '10 minutes';
/** A leitura de reserva da lista de pedidos (o aviso que se perdeu): cabem seis dentro da hora do pedido. */
export const MINUTOS_ENTRE_AS_LEITURAS = 10;
/** As funções da distribuição desligadas: a loja volta depois disto, sem falar com o Regem. */
export const HORAS_DE_ESPERA_SEM_FUNCAO = 6;
/** Sem a permissão na ligação (ou sem a ligação): só a conferência no cofre, sem falar com o Regem. */
export const MINUTOS_DE_ESPERA_SEM_PERMISSAO = 60;
/** O 403 do Regem: a loja fica parada até a credencial mudar, um aviso chegar ou este tempo passar. */
export const HORAS_DA_PARADA = 24;
/** As rotas ainda não estão no Regem (404 na lista). */
const HORAS_DE_ESPERA_SEM_ROTA = 6;
/** As esperas da leitura que falhou, em minutos (a última se repete). */
const ESPERAS_DA_LEITURA_MIN = [1, 2, 5, 10] as const;
/** De quanto em quanto tempo se olha a montagem. */
const SEGUNDOS_DO_ACOMPANHAMENTO = 30;
/** Montando a tão pouco do prazo do pedido, o plano é cancelado e a resposta sai: o pedido vencido não é feito depois. */
export const MINUTOS_DE_FOLGA = 5;

export type VezDaLoja = {
  contaId: string;
  tenantId: string;
  situacao: 'feito' | 'desligada' | 'sem_conta' | 'sem_permissao' | 'sem_acesso' | 'parada' | 'rota_ausente' | 'esperando' | 'falhou';
  /** Quantos pedidos novos entraram. */
  novos?: number;
};
export type VoltaDoPedido = { id: string; situacao: string; resposta: string | null };

type Reservada = { id: string; tenant_id: string; vez: string };
type DecisaoDaLoja =
  | { seguir: false; situacao: VezDaLoja['situacao'] }
  | { seguir: true; tenantId: string; brandId: string; contaId: string; externo: string; credencial: CredencialDaLoja; aviso: string | null };

type LinhaDoPedido = {
  id: string;
  brand_id: string;
  connected_account_id: string;
  request_id: string;
  period_from: string;
  period_to: string;
  formats: { formato: string; quantidade: number }[];
  objective: string | null;
  highlight_name: string | null;
  requester_name: string;
  expires_at: Date | string;
  status: string;
  content_plan_id: string | null;
  attempts: number;
  answer: RespostaDoPedidoRegem | null;
  answer_status: string | null;
};
type PlanoAtual = {
  unit_id: string | null;
  objective: string;
  channels: string[];
  daily_cap: Record<string, number> | null;
  material_choice: string;
  ai_level: string | null;
  ai_share: number | null;
  ai_adjust_originals: boolean;
  contas: string[] | null;
};

/**
 * O aviso do Regem no worker: o do pedido de plano põe a loja na vez da leitura; todo outro segue como sempre (a leitura
 * das vendas, `eventoDoRegem`). O aviso não traz o pedido: só diz que há um para buscar.
 */
export async function avisoDoRegem(tx: Tx, evento: InboxRow): Promise<void> {
  if (tipoDoAviso(evento.body) !== TIPO_DO_AVISO_DO_PEDIDO) return eventoDoRegem(tx, evento);
  if (!evento.connection_id) return;
  const loja = lojaDoEvento(evento.body);
  await tx.execute(sql`
    insert into liame.mister_plan_turn (connected_account_id, tenant_id, brand_id, next_at, notified_at)
    select a.id, a.tenant_id, a.brand_id, now(), clock_timestamp()
      from liame.connected_account a
      join liame.brand b on b.id = a.brand_id and b.archived_at is null
     where a.connection_id = ${evento.connection_id} and a.provider = 'regem' and ${contaConectada('a')}
       ${loja ? sql`and a.external_id = ${loja}` : sql``}
    on conflict (connected_account_id) do update
       set next_at = excluded.next_at, notified_at = excluded.notified_at, paused_at = null, paused_credential = null, attempts = 0, updated_at = now()`);
}

/** O `tipo` do corpo do aviso; nulo no que não é JSON ou não tem tipo. */
export function tipoDoAviso(corpo: string): string | null {
  try {
    const tipo = (JSON.parse(corpo) as { tipo?: unknown } | null)?.tipo;
    return typeof tipo === 'string' && tipo.length <= 100 ? tipo : null;
  } catch {
    return null;
  }
}

@Injectable()
export class PedidosPeloMisterRotina {
  private readonly logger = new Logger('pedidos-pelo-mister');

  constructor(
    @Inject(DATABASE) private readonly database: Database | null,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly vault: VaultService,
    private readonly flags: FlagService,
    private readonly planos: PlanoDeConteudoService,
    private readonly criacoes: CriarMidiaDoItemService,
    private readonly conteudo: ConteudoService,
  ) {}

  private naEmpresa<T>(tenantId: string, fn: () => Promise<T>): Promise<T> {
    return naTransacaoDaEmpresa(this.database!, { tenantId, userId: null }, fn);
  }

  private contexto() {
    return {
      cliente: new ClienteConector(this.database!.db, { enderecos: enderecosDasPlataformas(this.config.plataformas, this.config.produtos), tentativas: 1 }),
      apiUrl: this.config.produtos.regemApiUrl,
    };
  }

  private async funcoesLigadas(tenantId: string, brandId: string): Promise<boolean> {
    const ctx = this.flags.context({ tenantId, brandId });
    return (await this.flags.isEnabled(FLAG_DO_RESUMO_MISTER, ctx)) && (await this.flags.isEnabled(FLAG_DO_PLANO_DE_CONTEUDO, ctx));
  }

  // ---------------------------------------------------------------- abrir

  /** Abre a vez das lojas do Regem conectadas e ainda sem a linha, e tira os pedidos que acabaram há mais de 90 dias. */
  async abrir(porPagina = 500, agora = new Date(), scope: JobScope = {}): Promise<number> {
    if (!this.database) return 0;
    const ref = sql`${agora.toISOString()}::timestamptz`;
    return withSystem(this.database.db, async (tx) => {
      const r = await tx.execute<{ connected_account_id: string }>(sql`
        insert into liame.mister_plan_turn (connected_account_id, tenant_id, brand_id, next_at, created_at, updated_at)
        select a.id, a.tenant_id, a.brand_id, ${ref}, ${ref}, ${ref}
          from liame.connected_account a
          join liame.brand b on b.id = a.brand_id and b.archived_at is null
         where a.provider = 'regem' and ${contaConectada('a')}
           and not exists (select 1 from liame.mister_plan_turn t where t.connected_account_id = a.id)
           ${tenantFilter(scope, sql`a.tenant_id`)}
         order by a.id
         limit ${porPagina}
        on conflict (connected_account_id) do nothing
        returning connected_account_id`);
      await tx.execute(sql`
        delete from liame.mister_plan_request d
         where d.id in (select x.id from liame.mister_plan_request x
                         where x.next_at is null and x.updated_at < ${ref} - make_interval(days => ${DIAS_DOS_PEDIDOS})
                           ${tenantFilter(scope, sql`x.tenant_id`)}
                         order by x.updated_at limit 500)`);
      return r.rows.length;
    });
  }

  // ---------------------------------------------------------------- a vez de cada loja: ler os pedidos

  /** As lojas cuja vez chegou, a mais atrasada primeiro (SKIP LOCKED na própria linha). */
  async executarLote(limite = 5, scope: JobScope = {}, agora?: Date): Promise<VezDaLoja[]> {
    if (!this.database) return [];
    const quando = agora ?? new Date();
    const ref = sql`${quando.toISOString()}::timestamptz`;
    const reservadas = await withSystem(this.database.db, async (tx) =>
      (
        await tx.execute<Reservada>(sql`
          with devidas as materialized (
            select t.connected_account_id, ${vezNaFila(sql`t.next_at`)} as vez
              from liame.mister_plan_turn t
             where t.next_at <= ${ref} ${tenantFilter(scope, sql`t.tenant_id`)}
             order by t.next_at, t.connected_account_id
             limit ${limite}
             for update of t skip locked
          )
          update liame.mister_plan_turn t
             set next_at = ${ref} + ${RESERVA}::interval, updated_at = ${ref}
            from devidas x
           where t.connected_account_id = x.connected_account_id
          returning t.connected_account_id as id, t.tenant_id, x.vez`)
      ).rows,
    );
    const vezes: VezDaLoja[] = [];
    for (const l of naOrdemDaFila(reservadas)) {
      try {
        vezes.push(await this.vez(l.tenant_id, l.id, quando));
      } catch (err) {
        // A falha fora do previsto não segura as outras lojas: conta a tentativa e espera (LIC-001).
        this.logger.error(`pedidos da loja ${l.id}: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
        await this.registrarFalha(`a loja ${l.id}`, l.tenant_id, () => this.leituraFalhou(l.id, null, 'erro', null, quando));
        vezes.push({ contaId: l.id, tenantId: l.tenant_id, situacao: 'falhou' });
      }
    }
    return vezes;
  }

  private async registrarFalha(oque: string, tenantId: string, fn: () => Promise<unknown>): Promise<void> {
    try {
      await this.naEmpresa(tenantId, fn);
    } catch (err) {
      this.logger.error(`${oque}: não foi possível registrar a falha: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /** A vez de uma loja: decide na transação da empresa, fala com o Regem sem transação aberta e grava os pedidos novos. */
  async vez(tenantId: string, contaId: string, agora: Date): Promise<VezDaLoja> {
    const d = await this.naEmpresa(tenantId, () => this.decidir(tenantId, contaId, agora));
    if (!d.seguir) return { contaId, tenantId, situacao: d.situacao };
    const ctx = this.contexto();
    let novos = 0;
    try {
      const lista = await comAcessoDaLoja(d.credencial, this.config, d.externo, [ESCOPO_DO_PEDIDO_DE_PLANO], (a) => pedidosDePlanoNoRegem(ctx, a));
      const abertos = [...new Set(lista.pedidos.filter((p) => !SITUACOES_ACABADAS_NO_REGEM.includes(p.situacao)).map((p) => p.id))];
      const faltam = abertos.length ? await this.naEmpresa(tenantId, () => this.semLinha(abertos)) : [];
      for (const id of faltam) {
        const pedido = await this.buscar(ctx, d, id);
        if (pedido && (await this.naEmpresa(tenantId, () => this.guardar(d, pedido, agora)))) novos++;
      }
    } catch (err) {
      if (!(err instanceof ErroConector)) throw err;
      const situacao = await this.naEmpresa(tenantId, () => this.recusaDaLeitura(d, err, agora));
      return { contaId, tenantId, situacao, novos };
    }
    await this.naEmpresa(tenantId, () => this.fecharAVez(contaId, d.aviso, MINUTOS_ENTRE_AS_LEITURAS, 'feito', agora));
    return { contaId, tenantId, situacao: 'feito', novos };
  }

  /** Fecha a vez: a próxima leitura em `minutos`, ou já, se um aviso chegou enquanto esta corria. */
  private async fecharAVez(contaId: string, aviso: string | null, minutos: number, situacao: VezDaLoja['situacao'], agora: Date): Promise<void> {
    const quando = agora.toISOString();
    await currentTx().execute(sql`
      update liame.mister_plan_turn
         set next_at = case when notified_at::text is not distinct from ${aviso}::text then ${quando}::timestamptz + make_interval(mins => ${Math.round(minutos)}) else ${quando}::timestamptz end,
             attempts = 0, last_error = null, last_state = ${situacao}, checked_at = ${quando}::timestamptz, updated_at = ${quando}::timestamptz
       where connected_account_id = ${contaId}`);
  }

  private async decidir(tenantId: string, contaId: string, agora: Date): Promise<DecisaoDaLoja> {
    const tx = currentTx();
    const vez = (
      await tx.execute<{ paused_at: Date | string | null; paused_credential: string | null; aviso: string | null }>(sql`
        select paused_at, paused_credential, notified_at::text as aviso from liame.mister_plan_turn where connected_account_id = ${contaId} for update`)
    ).rows[0];
    if (!vez) return { seguir: false, situacao: 'sem_conta' };
    const esperar = async (minutos: number, situacao: VezDaLoja['situacao']): Promise<DecisaoDaLoja> => {
      await this.fecharAVez(contaId, vez.aviso, minutos, situacao, agora);
      return { seguir: false, situacao };
    };
    const conta = (
      await tx.execute<{ brand_id: string; external_id: string; credential_secret_id: string | null; ligacao_secret_id: string | null; conectada: boolean }>(sql`
        select a.brand_id, a.external_id, a.credential_secret_id, a.ligacao_secret_id, ${contaConectada('a')} as conectada
          from liame.connected_account a
          join liame.brand b on b.id = a.brand_id and b.archived_at is null
         where a.id = ${contaId} and a.provider = 'regem'`)
    ).rows[0];
    if (!conta?.conectada) return esperar(MINUTOS_DE_ESPERA_SEM_PERMISSAO, 'sem_conta');
    if (!(await this.funcoesLigadas(tenantId, conta.brand_id))) return esperar(HORAS_DE_ESPERA_SEM_FUNCAO * 60, 'desligada');
    // Só pela ligação da loja (o Regem não dá esta permissão ao `rgm_it_`) e só com ela liberada. A marca que não ligou a
    // função também é lida: quem pedir recebe "está desligado no Liame", em vez de esperar uma hora sem resposta.
    const credencial = await credencialNoCofre(tx, this.vault, this.config, conta);
    if (!comPermissao(credencial)) return esperar(MINUTOS_DE_ESPERA_SEM_PERMISSAO, 'sem_permissao');
    if (vez.paused_at) {
      const ate = new Date(vez.paused_at).getTime() + HORAS_DA_PARADA * 3_600_000;
      if (vez.paused_credential === resumoDaCredencial(credencial) && ate > agora.getTime()) {
        return esperar(Math.max(1, Math.ceil((ate - agora.getTime()) / 60_000)), 'parada');
      }
      await tx.execute(sql`update liame.mister_plan_turn set paused_at = null, paused_credential = null where connected_account_id = ${contaId}`);
    }
    // A permissão pode ter voltado: a resposta que parou por ela, e ainda está no prazo, volta para a fila.
    await tx.execute(sql`
      update liame.mister_plan_request
         set answer_status = 'pendente', next_at = ${agora.toISOString()}::timestamptz, attempts = 0, last_error = null, updated_at = ${agora.toISOString()}::timestamptz
       where connected_account_id = ${contaId} and answer_status = 'sem_permissao' and expires_at > ${agora.toISOString()}::timestamptz`);
    return { seguir: true, tenantId, brandId: conta.brand_id, contaId, externo: conta.external_id, credencial, aviso: vez.aviso };
  }

  /** Os pedidos da lista que ainda não têm linha nesta empresa. */
  private async semLinha(ids: string[]): Promise<string[]> {
    const r = await currentTx().execute<{ request_id: string }>(sql`select request_id from liame.mister_plan_request where request_id in ${ids}`);
    const tem = new Set(r.rows.map((l) => l.request_id));
    return ids.filter((id) => !tem.has(id));
  }

  /** Busca um pedido; o que não existe mais ou já venceu no Regem fica de fora, sem segurar os outros. */
  private async buscar(ctx: ReturnType<PedidosPeloMisterRotina['contexto']>, d: Extract<DecisaoDaLoja, { seguir: true }>, id: string): Promise<PedidoDePlanoRegem | null> {
    try {
      return await comAcessoDaLoja(d.credencial, this.config, d.externo, [ESCOPO_DO_PEDIDO_DE_PLANO], (a) => pedidoDePlanoNoRegem(ctx, a, id));
    } catch (err) {
      if (!(err instanceof ErroConector) || err.tipo !== 'definitivo') throw err;
      // 404 e 410: respondido, vencido ou de outra loja. O resto é resposta fora do contrato: defeito, no log.
      if (err.status === 404 || err.status === 410) this.logger.log(`pedido de plano ${id}: não está mais aberto no Regem (${err.status})`);
      else this.logger.error(`pedido de plano ${id}: ${err.message}`);
      return null;
    }
  }

  /** Guarda o pedido, UMA vez por id do Regem: a lista lida duas vezes, ou por dois workers, dá a mesma linha. */
  private async guardar(d: Extract<DecisaoDaLoja, { seguir: true }>, p: PedidoDePlanoRegem, agora: Date): Promise<boolean> {
    if (p.loja_id !== d.externo) {
      this.logger.error(`pedido de plano ${p.id}: o Regem mandou o pedido de outra loja; não foi guardado`);
      return false;
    }
    const vence = new Date(p.vence_em);
    if (SITUACOES_ACABADAS_NO_REGEM.includes(p.situacao) || vence.getTime() <= agora.getTime()) return false;
    const quando = agora.toISOString();
    const r = await currentTx().execute(sql`
      insert into liame.mister_plan_request (id, tenant_id, brand_id, connected_account_id, request_id, period_from, period_to, formats, objective, highlight_name,
                                             requester_name, requested_at, expires_at, status, next_at, created_at, updated_at)
      values (${uuidv7()}, ${d.tenantId}, ${d.brandId}, ${d.contaId}, ${p.id}, ${p.periodo.inicio}::date, ${p.periodo.fim}::date,
              ${JSON.stringify(p.formatos.map((f) => ({ formato: f.formato, quantidade: f.quantidade })))}::jsonb, ${p.objetivo}, ${umaLinha(p.produto_destaque, 80)},
              ${nomeParaMostrar(p.pedido_por.nome)}, ${new Date(p.pedido_em).toISOString()}::timestamptz, ${vence.toISOString()}::timestamptz,
              'recebido', ${quando}::timestamptz, ${quando}::timestamptz, ${quando}::timestamptz)
      on conflict (request_id) do nothing`);
    return (r.rowCount ?? 0) > 0;
  }

  /** O Regem recusou a leitura, ou não respondeu: a espera de cada caso. */
  private async recusaDaLeitura(d: Extract<DecisaoDaLoja, { seguir: true }>, err: ErroConector, agora: Date): Promise<VezDaLoja['situacao']> {
    if (err.tipo === 'permissao') {
      this.logger.log(`loja ${d.contaId}: o Regem recusou a permissão dos pedidos de plano; a leitura fica parada até liberar de novo`);
      await this.fecharAVez(d.contaId, d.aviso, HORAS_DA_PARADA * 60, 'parada', agora);
      await this.parar(d.contaId, d.credencial, agora);
      return 'parada';
    }
    if (err.tipo === 'autenticacao' && recusaDaLoja(d.credencial, err)) {
      await this.fecharAVez(d.contaId, d.aviso, MINUTOS_DE_ESPERA_SEM_PERMISSAO, 'sem_acesso', agora);
      return 'sem_acesso';
    }
    if (err.status === 404) {
      await this.fecharAVez(d.contaId, d.aviso, HORAS_DE_ESPERA_SEM_ROTA * 60, 'rota_ausente', agora);
      return 'rota_ausente';
    }
    if (err.tipo === 'definitivo') this.logger.error(`loja ${d.contaId}: a lista de pedidos de plano não veio (${err.status ?? 'sem status'}): ${err.message}`);
    else this.logger.warn(`loja ${d.contaId}: o Regem não respondeu agora (${err.tipo}); a lista de pedidos de plano volta para a fila`);
    await this.leituraFalhou(d.contaId, d.aviso, err.tipo === 'autenticacao' ? 'token_do_dms_id' : err.tipo, err.esperarMs, agora);
    return 'esperando';
  }

  private async parar(contaId: string, credencial: CredencialDaLoja, agora: Date): Promise<void> {
    await currentTx().execute(sql`
      update liame.mister_plan_turn
         set paused_at = ${agora.toISOString()}::timestamptz, paused_credential = ${resumoDaCredencial(credencial)}, last_state = 'parada', updated_at = ${agora.toISOString()}::timestamptz
       where connected_account_id = ${contaId}`);
  }

  private async leituraFalhou(contaId: string, aviso: string | null, erro: string, esperarMs: number | null, agora: Date): Promise<void> {
    const tx = currentTx();
    const atual = (await tx.execute<{ attempts: number }>(sql`select attempts from liame.mister_plan_turn where connected_account_id = ${contaId} for update`)).rows[0];
    if (!atual) return;
    const tentativa = Math.min(1000, Number(atual.attempts) + 1);
    const espera = Math.max(ESPERAS_DA_LEITURA_MIN[Math.min(tentativa, ESPERAS_DA_LEITURA_MIN.length) - 1]!, esperarMs ? Math.ceil(esperarMs / 60_000) : 0);
    await this.fecharAVez(contaId, aviso, espera, 'esperando', agora);
    await tx.execute(sql`update liame.mister_plan_turn set attempts = ${tentativa}, last_error = ${erro} where connected_account_id = ${contaId}`);
  }

  // ---------------------------------------------------------------- cada pedido: criar, acompanhar e responder

  /** Os pedidos cuja vez chegou (criar o plano, olhar a montagem ou responder), o mais atrasado primeiro. */
  async cuidarLote(limite = 10, scope: JobScope = {}, agora?: Date): Promise<VoltaDoPedido[]> {
    if (!this.database) return [];
    const quando = agora ?? new Date();
    const ref = sql`${quando.toISOString()}::timestamptz`;
    const reservados = await withSystem(this.database.db, async (tx) =>
      (
        await tx.execute<Reservada>(sql`
          with devidos as materialized (
            select q.id, ${vezNaFila(sql`q.next_at`)} as vez
              from liame.mister_plan_request q
             where q.next_at <= ${ref} ${tenantFilter(scope, sql`q.tenant_id`)}
             order by q.next_at, q.id
             limit ${limite}
             for update of q skip locked
          )
          update liame.mister_plan_request q
             set next_at = ${ref} + ${RESERVA}::interval, updated_at = ${ref}
            from devidos x
           where q.id = x.id
          returning q.id, q.tenant_id, x.vez`)
      ).rows,
    );
    const voltas: VoltaDoPedido[] = [];
    for (const l of naOrdemDaFila(reservados)) {
      try {
        voltas.push(await this.cuidar(l.tenant_id, l.id, quando));
      } catch (err) {
        this.logger.error(`pedido de plano ${l.id}: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
        await this.registrarFalha(`pedido de plano ${l.id}`, l.tenant_id, () => this.pedidoFalhou(l.id, quando));
        voltas.push({ id: l.id, situacao: 'falhou', resposta: null });
      }
    }
    return voltas;
  }

  /** Um pedido, do passo em que ele está até o que precisa esperar. */
  async cuidar(tenantId: string, id: string, agora: Date): Promise<VoltaDoPedido> {
    for (let passo = 0; passo < 4; passo++) {
      const l = await this.naEmpresa(tenantId, () => this.ler(id, false));
      if (!l) return { id, situacao: 'sem_linha', resposta: null };
      const segue =
        l.status === 'recebido' ? await this.criar(tenantId, id, agora) : l.status === 'montando' ? await this.naEmpresa(tenantId, () => this.acompanhar(tenantId, id, agora)) : false;
      if (!segue) {
        if (l.answer_status === 'pendente') await this.responder(tenantId, id, agora);
        break;
      }
    }
    const fim = await this.naEmpresa(tenantId, () => this.ler(id, false));
    return { id, situacao: fim?.status ?? 'sem_linha', resposta: fim?.answer_status ?? null };
  }

  private async ler(id: string, travar: boolean): Promise<LinhaDoPedido | null> {
    const r = await currentTx().execute<LinhaDoPedido>(sql`
      select id, brand_id, connected_account_id, request_id, to_char(period_from, 'YYYY-MM-DD') as period_from, to_char(period_to, 'YYYY-MM-DD') as period_to,
             formats, objective, highlight_name, requester_name, expires_at, status, content_plan_id, attempts, answer, answer_status
        from liame.mister_plan_request where id = ${id} ${travar ? sql`for update` : sql``}`);
    return r.rows[0] ?? null;
  }

  /** O desfecho com a resposta congelada: a fila do envio começa agora. */
  private async desfecho(id: string, d: { status: 'pronto' | 'ja_havia'; resposta: RespostaDoPedidoRegem } | NaoDeu, agora: Date): Promise<true> {
    const naoDeu = 'motivo' in d;
    const resposta = naoDeu ? respostaNaoDeu(d.motivo) : d.resposta;
    await currentTx().execute(sql`
      update liame.mister_plan_request
         set status = ${naoDeu ? 'nao_deu' : d.status}, reason = ${naoDeu ? d.motivo : null}, detail = ${naoDeu ? d.detalhe : null}, answer = ${JSON.stringify(resposta)}::jsonb,
             answer_status = 'pendente', next_at = ${agora.toISOString()}::timestamptz, attempts = 0, last_error = null, updated_at = ${agora.toISOString()}::timestamptz
       where id = ${id} and status in ('recebido', 'montando')`);
    return true;
  }

  /** O pedido que venceu sem virar plano: não é feito depois, e não há o que responder. */
  private async venceu(id: string, agora: Date): Promise<false> {
    await currentTx().execute(sql`
      update liame.mister_plan_request set status = 'vencido', next_at = null, updated_at = ${agora.toISOString()}::timestamptz
       where id = ${id} and status in ('recebido', 'montando')`);
    return false;
  }

  private async voltarEm(id: string, segundos: number, erro: string | null, agora: Date): Promise<false> {
    await currentTx().execute(sql`
      update liame.mister_plan_request
         set next_at = greatest(${agora.toISOString()}::timestamptz + interval '1 second', least(${agora.toISOString()}::timestamptz + make_interval(secs => ${segundos}), expires_at)),
             last_error = ${erro}, updated_at = ${agora.toISOString()}::timestamptz
       where id = ${id} and next_at is not null`);
    return false;
  }

  /** A falha fora do previsto: volta em 1, 5 e 10 minutos; uma hora depois do prazo, desiste. */
  private async pedidoFalhou(id: string, agora: Date): Promise<void> {
    const l = await this.ler(id, true);
    if (!l) return;
    const tentativa = Math.min(1000, Number(l.attempts) + 1);
    const quando = agora.toISOString();
    if (new Date(l.expires_at).getTime() + 3_600_000 < agora.getTime()) {
      if (l.answer_status === 'pendente') await currentTx().execute(sql`update liame.mister_plan_request set answer_status = 'vencida', next_at = null, last_error = 'erro', updated_at = ${quando}::timestamptz where id = ${id}`);
      else await this.venceu(id, agora);
      return;
    }
    await currentTx().execute(sql`
      update liame.mister_plan_request
         set attempts = ${tentativa}, last_error = 'erro', next_at = ${quando}::timestamptz + make_interval(mins => ${[1, 5, 10][Math.min(tentativa, 3) - 1]!}), updated_at = ${quando}::timestamptz
       where id = ${id} and next_at is not null`);
  }

  /**
   * O pedido vira plano. Primeiro, o que dá para dizer sem gravar (e a fonte da criação, que pode falar com o DMS Graph, sem
   * trava aberta); depois, numa transação só, a escolha da marca travada, as conferências, o plano e o pedido. A recusa do
   * serviço do plano desfaz a transação inteira e vira o motivo. Verdadeiro = há o próximo passo agora.
   */
  private async criar(tenantId: string, id: string, agora: Date): Promise<boolean> {
    const antes = await this.naEmpresa(tenantId, () => this.antesDeCriar(tenantId, id, agora));
    if (!antes.seguir) return antes.segue;
    let fonte: FonteDaCriacao | null = null;
    if ((CONTENT_PLAN_FORMS_THAT_CREATE as readonly string[]).includes(antes.nivel)) {
      const lida = await this.naEmpresa(tenantId, () => this.criacoes.fonteDaCriacao(antes.auth, antes.brandId));
      const cota = lida.source === 'graph' ? await this.naEmpresa(tenantId, () => this.criacoes.franquiaDoGraph(antes.auth)) : null;
      fonte = { ...lida, cota };
    }
    let semContas = false;
    for (let volta = 0; ; volta++) {
      try {
        return await this.naEmpresa(tenantId, () => this.criarOPlano(antes.auth, id, fonte, semContas, agora));
      } catch (err) {
        if (!(err instanceof AppProblem)) throw err;
        // As contas de referência do plano atual podem não servir mais: o plano nasce sem elas.
        if (err.code === 'contas-de-referencia' && !semContas) semContas = true;
        // Alguém pediu um plano pela tela neste instante: a volta seguinte o acha e responde "já havia".
        else if (err.code !== 'plano-em-andamento' || volta >= 2) return this.naEmpresa(tenantId, () => this.desfecho(id, naoDeuPeloProblema(err.code), agora));
      }
    }
  }

  private async antesDeCriar(
    tenantId: string,
    id: string,
    agora: Date,
  ): Promise<{ seguir: false; segue: boolean } | { seguir: true; auth: AuthContext; brandId: string; nivel: string }> {
    const tx = currentTx();
    const l = await this.ler(id, true);
    // Outro worker já cuidou dele: a volta relê.
    if (!l || l.status !== 'recebido') return { seguir: false, segue: l !== null };
    if (new Date(l.expires_at).getTime() <= agora.getTime()) return { seguir: false, segue: await this.venceu(id, agora) };
    // Nada nasce nem sai com as funções da distribuição desligadas: o pedido espera, até o prazo dele.
    if (!(await this.funcoesLigadas(tenantId, l.brand_id))) return { seguir: false, segue: await this.voltarEm(id, 600, 'funcao_da_liame', agora) };
    const escolha = (
      await tx.execute<{ enabled: boolean; enabled_by: string | null }>(sql`select enabled, enabled_by from liame.mister_plan_setting where brand_id = ${l.brand_id}`)
    ).rows[0];
    if (!escolha?.enabled) return { seguir: false, segue: await this.desfecho(id, { motivo: 'funcao_desligada', detalhe: 'desligado' }, agora) };
    if (await this.contaSuspensa(tenantId, l.brand_id)) return { seguir: false, segue: await this.desfecho(id, { motivo: 'outro', detalhe: 'conta_suspensa' }, agora) };
    // O plano fica em nome de quem ligou a função, se ainda está na empresa; senão, do dono.
    const quem = (
      await tx.execute<{ user_id: string }>(sql`
        select m.user_id from liame.membership m
         where m.tenant_id = ${tenantId} and m.revoked_at is null and (m.expires_at is null or m.expires_at > now())
           and (m.user_id = ${escolha.enabled_by}::uuid or m.role_key = 'dono')
         order by (m.user_id = ${escolha.enabled_by}::uuid) desc nulls last
         limit 1`)
    ).rows[0];
    if (!quem) return { seguir: false, segue: await this.desfecho(id, { motivo: 'outro', detalhe: 'sem_responsavel' }, agora) };
    return { seguir: true, auth: emNomeDe(tenantId, quem.user_id), brandId: l.brand_id, nivel: (await this.planoAtual(l.brand_id))?.ai_level ?? 'originais' };
  }

  /** A empresa em encerramento, ou a marca suspensa por falta de pagamento: na tela ninguém pediria um plano (D-A7-40). */
  private async contaSuspensa(tenantId: string, brandId: string): Promise<boolean> {
    const c = (
      await currentTx().execute<{ encerrando: boolean; suspensa: boolean }>(sql`
        select not exists (select 1 from liame.organization o where o.id = ${tenantId} and o.status = 'ativa') as encerrando,
               exists (select 1 from liame.subscription s where s.brand_id = ${brandId} and s.status = 'suspensa') as suspensa`)
    ).rows[0]!;
    return c.encerrando || (c.suspensa && (await this.flags.isEnabled(FLAG_COBRANCA, this.flags.context({ tenantId, brandId }))));
  }

  /** O plano atual da marca (o último aprovado ou encerrado): a forma de criar do próximo é a dele (D-PC-98). */
  private async planoAtual(brandId: string): Promise<PlanoAtual | null> {
    const r = await currentTx().execute<PlanoAtual>(sql`
      select (select u.id from liame.unit u where u.id = p.unit_id and u.brand_id = p.brand_id) as unit_id,
             p.objective, p.channels, p.daily_cap, p.material_choice, p.ai_level, p.ai_share, p.ai_adjust_originals,
             (select jsonb_agg(r.username order by r.position) from liame.content_plan_reference r where r.plan_id = p.id and r.tenant_id = p.tenant_id) as contas
        from liame.content_plan p
       where p.brand_id = ${brandId} and p.status in ('aprovado', 'encerrado')
       order by p.to_day desc, p.created_at desc, p.id
       limit 1`);
    return r.rows[0] ?? null;
  }

  private async temInstagram(brandId: string): Promise<boolean> {
    const r = await currentTx().execute(sql`
      select 1 from liame.connected_account a where a.brand_id = ${brandId} and a.provider = ${PROVEDOR_INSTAGRAM} and ${contaConectada('a')} limit 1`);
    return r.rows.length > 0;
  }

  private async criarOPlano(auth: AuthContext, id: string, fonte: FonteDaCriacao | null, semContas: boolean, agora: Date): Promise<boolean> {
    const tx = currentTx();
    const tenantId = auth.tenantId!;
    const l = await this.ler(id, true);
    if (!l || l.status !== 'recebido') return l !== null;
    // A escolha da marca travada: dois pedidos ao mesmo tempo passam por aqui um de cada vez, então o limite do mês vale
    // para os dois, e quem desliga no meio espera ou é visto.
    const escolha = (
      await tx.execute<{ enabled: boolean; cost_limit_usd_micros: string; monthly_limit: number }>(sql`
        select enabled, cost_limit_usd_micros::text as cost_limit_usd_micros, monthly_limit from liame.mister_plan_setting where brand_id = ${l.brand_id} for update`)
    ).rows[0];
    if (!escolha?.enabled) return this.desfecho(id, { motivo: 'funcao_desligada', detalhe: 'desligado' }, agora);

    const fuso = await this.fusoDaMarca(l.brand_id);
    const hoje = diaNoFuso(agora, fuso);
    const inicio = l.period_from < hoje ? hoje : l.period_from;
    const link = linksDoLiame(this.config.appUrl);
    // Um plano por vez (D-PC-20): o que monta, o que espera a aprovação ou o aprovado que ainda cobre o começo do pedido.
    const ocupado = (
      await tx.execute<{ id: string; de: string; ate: string; pedido_por: string | null; pedido_em: Date | string }>(sql`
        select p.id, to_char(p.from_day, 'YYYY-MM-DD') as de, to_char(p.to_day, 'YYYY-MM-DD') as ate,
               coalesce(q.requester_name, u.name) as pedido_por, coalesce(q.requested_at, p.created_at) as pedido_em
          from liame.content_plan p
          left join liame.app_user u on u.id = p.created_by
          left join liame.mister_plan_request q on q.content_plan_id = p.id and q.tenant_id = p.tenant_id
         where p.brand_id = ${l.brand_id} and (p.status in ('montando', 'proposto') or (p.status = 'aprovado' and p.to_day >= ${inicio}::date))
         order by (p.status = 'aprovado'), p.from_day desc, p.id
         limit 1`)
    ).rows[0];
    if (ocupado) {
      const resposta = respostaJaHavia(
        { de: ocupado.de, ate: ocupado.ate, pedidoPor: ocupado.pedido_por, pedidoEm: new Date(ocupado.pedido_em).toISOString() },
        { link: link(`/agenda/plano?plano=${ocupado.id}`) },
      );
      return this.desfecho(id, { status: 'ja_havia', resposta }, agora);
    }
    if (!(await this.temInstagram(l.brand_id))) return this.desfecho(id, { motivo: 'conta_desconectada', detalhe: 'sem_instagram' }, agora);
    const comIa =
      (await this.flags.isEnabled('ia', this.flags.context({ tenantId, brandId: l.brand_id }))) &&
      (await funcionarioAtivo(tx, { tenantId, brandId: l.brand_id, agentKey: ESTRATEGISTA.key, ativoPorPadrao: ESTRATEGISTA.ativoPorPadrao }));
    if (!comIa) return this.desfecho(id, { motivo: 'outro', detalhe: 'ia_desligada' }, agora);
    const atual = await this.planoAtual(l.brand_id);
    if (!atual) return this.desfecho(id, { motivo: 'outro', detalhe: 'sem_plano_anterior' }, agora);

    // O limite do mês (D-PC-99), no fuso da marca: contam os pedidos que viraram plano. A trava acima segura a conta.
    const mes = mesDoDia(hoje);
    const usados = Number(
      (await tx.execute<{ n: number }>(sql`select count(*)::int as n from liame.mister_plan_request where brand_id = ${l.brand_id} and counted_month = ${mes}::date`)).rows[0]!.n,
    );
    if (usados >= Number(escolha.monthly_limit)) return this.desfecho(id, { motivo: 'limite_do_mes', detalhe: 'limite_do_mes' }, agora);

    const mix = mixDoPedido(l.formats);
    if ('motivo' in mix) return this.desfecho(id, mix, agora);
    const periodo = periodoDoPedido({ de: l.period_from, ate: l.period_to, hoje });
    if ('motivo' in periodo) return this.desfecho(id, periodo, agora);
    const objetivo = objetivoDoPedido(l.objective, atual.objective);
    const produtos = l.highlight_name === null ? [] : ((await this.conteudo.produtos(auth, l.brand_id, undefined, agora)).ranking?.products ?? []);
    const produto = produtoDoPedido(l.highlight_name, produtos);
    const nivel = (atual.ai_level ?? 'originais') as ContentPlanForm;
    const pedido = CreateContentPlanRequest.safeParse({
      brand_id: l.brand_id,
      ...(atual.unit_id ? { unit_id: atual.unit_id } : {}),
      from: periodo.de,
      to: periodo.ate,
      objective: objetivo.objetivo,
      highlight: produto.destaque,
      channels: CONTENT_PLAN_CHANNELS.filter((c) => c === 'instagram' || (atual.channels ?? []).includes(c)),
      mix: mix.mix,
      daily_cap: { ...TETO_PADRAO, ...atual.daily_cap },
      material_choice: atual.material_choice,
      ai_level: nivel,
      ...(nivel === 'misturar' && atual.ai_share !== null ? { ai_share: Number(atual.ai_share) } : {}),
      ...((nivel === 'completar' || nivel === 'misturar') && atual.ai_adjust_originals ? { ai_adjust_originals: true } : {}),
      ...(!semContas && atual.contas?.length && (await this.planos.criacao(auth, l.brand_id)) ? { reference_accounts: atual.contas } : {}),
    });
    if (!pedido.success) {
      this.logger.error(`pedido de plano ${id}: a forma do plano atual não cabe num pedido novo (${pedido.error.issues.map((i) => i.path.join('.')).join(', ')})`);
      return this.desfecho(id, { motivo: 'outro', detalhe: 'forma_do_plano_atual' }, agora);
    }
    const limite = BigInt(escolha.cost_limit_usd_micros);
    const plano = await this.planos.pedir(auth, pedido.data, agora, fonte, limite);

    const notas: NotaDoPedido[] = [objetivo.nota, produto.nota, periodo.comecaHoje ? ('comeca_hoje' as const) : null].filter((n) => n !== null);
    await tx.execute(sql`
      update liame.mister_plan_request
         set status = 'montando', content_plan_id = ${plano.id}, counted_month = ${mes}::date, notes = ${JSON.stringify(notas)}::jsonb, attempts = 0, last_error = null,
             next_at = ${agora.toISOString()}::timestamptz + make_interval(secs => ${SEGUNDOS_DO_ACOMPANHAMENTO}), updated_at = ${agora.toISOString()}::timestamptz
       where id = ${id}`);
    // Os dois nomes na auditoria (o protótipo P55): quem pediu no Regem e a pessoa do Liame em nome de quem o plano fica.
    await this.auditar(tenantId, 'plano_conteudo.pedir', plano.id, {
      by_mister: true,
      requester_name: l.requester_name,
      on_behalf_of: auth.userId,
      from: plano.from,
      to: plano.to,
      cost_limit_usd_micros: Number(limite),
      month_used: usados + 1,
    });
    return false;
  }

  private auditar(tenantId: string, action: string, planoId: string, after: Record<string, unknown>): Promise<string> {
    return writeAudit(currentTx(), {
      tenantId,
      actorType: 'system',
      actorId: null,
      actorLabel: 'Mister (Regem)',
      action,
      resourceType: 'content_plan',
      resourceId: planoId,
      after,
      traceId: activeTraceId(),
      origin: 'worker',
    });
  }

  /** O fuso da marca: o da primeira loja dela (a mesma conta das peças e do relatório do plano). */
  private async fusoDaMarca(brandId: string): Promise<string> {
    const r = await currentTx().execute<{ timezone: string | null }>(sql`
      select timezone from liame.unit where brand_id = ${brandId} order by created_at, id limit 1`);
    return r.rows[0]?.timezone ?? 'America/Sao_Paulo';
  }

  /** Olha a montagem: o calendário pronto, a que falhou, o plano que alguém cancelou, ou o prazo acabando. */
  private async acompanhar(tenantId: string, id: string, agora: Date): Promise<boolean> {
    const tx = currentTx();
    const l = await this.ler(id, true);
    if (!l || l.status !== 'montando') return l !== null;
    const p = l.content_plan_id
      ? (
          await tx.execute<{ status: string; de: string; ate: string; custo: string | null; created_by: string | null }>(sql`
            select status, to_char(from_day, 'YYYY-MM-DD') as de, to_char(to_day, 'YYYY-MM-DD') as ate, ai_cost_usd_micros::text as custo, created_by
              from liame.content_plan where id = ${l.content_plan_id} for update`)
        ).rows[0]
      : undefined;
    if (!p) return this.desfecho(id, { motivo: 'outro', detalhe: 'plano_apagado' }, agora);
    if (p.status === 'montando') {
      const falta = new Date(l.expires_at).getTime() - agora.getTime() - MINUTOS_DE_FOLGA * 60_000;
      if (falta > 0) return this.voltarEm(id, Math.min(SEGUNDOS_DO_ACOMPANHAMENTO, Math.ceil(falta / 1000)), null, agora);
      // O prazo acabando com a montagem no meio: o plano é cancelado, como a pessoa faria na tela, e a resposta ainda chega.
      if (!(await this.funcoesLigadas(tenantId, l.brand_id))) return this.venceu(id, agora);
      await this.planos.cancelar(emNomeDe(tenantId, p.created_by ?? ''), l.content_plan_id!, agora);
      await this.auditar(tenantId, 'plano_conteudo.cancelar', l.content_plan_id!, { by_mister: true, reason: 'nao_deu_tempo' });
      return this.desfecho(id, { motivo: 'montagem_falhou', detalhe: 'nao_deu_tempo' }, agora);
    }
    if (p.status === 'falhou') {
      return this.desfecho(id, (await this.temInstagram(l.brand_id)) ? { motivo: 'montagem_falhou', detalhe: 'montagem_falhou' } : { motivo: 'conta_desconectada', detalhe: 'sem_instagram' }, agora);
    }
    if (p.status === 'cancelado' || p.status === 'recusado') return this.desfecho(id, { motivo: 'outro', detalhe: `plano_${p.status}` }, agora);
    const itens = (
      await tx.execute<{ postagens: number; fotos: number }>(sql`
        select count(*)::int as postagens,
               count(*) filter (where i.photo_to_produce is not null and i.photo_id is null and i.produced_photo_id is null)::int as fotos
          from liame.content_plan_item i
         where i.plan_id = ${l.content_plan_id} and i.status in ('proposto', 'trocado', 'aprovado')`)
    ).rows[0]!;
    const resposta = respostaPronto(
      { id: l.content_plan_id!, de: p.de, ate: p.ate, postagens: itens.postagens, custoMicros: p.custo, fotosFaltando: itens.fotos },
      { hoje: diaNoFuso(agora, await this.fusoDaMarca(l.brand_id)), link: linksDoLiame(this.config.appUrl)(`/agenda/plano?plano=${l.content_plan_id}`) },
    );
    return this.desfecho(id, { status: 'pronto', resposta }, agora);
  }

  /**
   * A resposta ao Regem: confere na transação da empresa, manda sem transação aberta e grava o que o Regem disse. "Entregue"
   * só com o 200 conferido. A falha passageira espera e repete até o prazo do pedido; a recusa que não muda encerra.
   */
  private async responder(tenantId: string, id: string, agora: Date): Promise<void> {
    type Preparado = { corpo: RespostaDoPedidoRegem; pedido: string; contaId: string; externo: string; credencial: CredencialDaLoja; tentativas: number };
    const quando = agora.toISOString();
    const gravar = async (situacao: 'entregue' | 'vencida' | 'recusada' | 'sem_permissao' | 'sem_acesso', erro: string | null): Promise<void> => {
      await currentTx().execute(sql`
        update liame.mister_plan_request
           set answer_status = ${situacao}, answered_at = ${situacao === 'entregue' ? quando : null}::timestamptz, next_at = null, last_error = ${erro},
               attempts = least(1000, attempts + 1), updated_at = ${quando}::timestamptz
         where id = ${id} and answer_status = 'pendente'`);
    };
    const preparado = await this.naEmpresa(tenantId, async (): Promise<Preparado | null> => {
      const tx = currentTx();
      const l = await this.ler(id, true);
      if (!l || l.answer_status !== 'pendente' || !l.answer) return null;
      const parar = async (situacao: Parameters<typeof gravar>[0], erro: string): Promise<null> => {
        await gravar(situacao, erro);
        return null;
      };
      if (new Date(l.expires_at).getTime() <= agora.getTime()) return parar('vencida', 'pedido-vencido');
      if (!(await this.funcoesLigadas(tenantId, l.brand_id))) {
        await this.voltarEm(id, 600, 'funcao_da_liame', agora);
        return null;
      }
      const conta = (
        await tx.execute<{ external_id: string; credential_secret_id: string | null; ligacao_secret_id: string | null; conectada: boolean }>(sql`
          select a.external_id, a.credential_secret_id, a.ligacao_secret_id, ${contaConectada('a')} as conectada
            from liame.connected_account a where a.id = ${l.connected_account_id}`)
      ).rows[0];
      if (!conta?.conectada) return parar('sem_acesso', 'loja_desconectada');
      const credencial = await credencialNoCofre(tx, this.vault, this.config, conta);
      if (!credencial) return parar('sem_acesso', 'sem_credencial');
      if (!comPermissao(credencial)) return parar('sem_permissao', 'sem_a_permissao');
      // O que o Regem recusaria não sai: é defeito do Liame, e fica no log para a distribuição (só os nomes dos campos).
      const problemas = problemasDaRespostaDoPedido(l.answer, new URL(this.config.appUrl).origin);
      if (problemas.length) {
        this.logger.error(`pedido de plano ${id}: a resposta não segue o formato do Regem (${problemas.join('; ')})`);
        return parar('recusada', 'corpo_fora_do_formato');
      }
      return { corpo: l.answer, pedido: l.request_id, contaId: l.connected_account_id, externo: conta.external_id, credencial, tentativas: Number(l.attempts) };
    });
    if (!preparado) return;

    let erro: unknown = null;
    try {
      const ctx = this.contexto();
      const r = await comAcessoDaLoja(preparado.credencial, this.config, preparado.externo, [ESCOPO_DO_PEDIDO_DE_PLANO], (a) =>
        responderPedidoDePlanoNoRegem(ctx, a, preparado.pedido, preparado.corpo),
      );
      if (r.id !== preparado.pedido || r.situacao !== preparado.corpo.situacao) erro = new ErroConector('definitivo', 'regem', 'a resposta é de outro pedido', 200, null, 'resposta-de-outro-pedido');
    } catch (err) {
      erro = err;
    }
    if (erro !== null && !(erro instanceof ErroConector)) throw erro;
    await this.naEmpresa(tenantId, async () => {
      if (erro === null) return gravar('entregue', null);
      const err = erro as ErroConector;
      const codigo = (err.codigoProvider ?? '').toLowerCase();
      if (err.tipo === 'permissao') {
        this.logger.log(`pedido de plano ${id}: o Regem recusou a permissão da loja; a resposta espera a permissão voltar`);
        await this.parar(preparado.contaId, preparado.credencial, agora);
        return gravar('sem_permissao', 'permissao_retirada');
      }
      if (err.tipo === 'autenticacao' && recusaDaLoja(preparado.credencial, err)) return gravar('sem_acesso', 'ligacao_recusada');
      // O prazo acabou no relógio do Regem: ele já disse a quem pediu que não deu tempo.
      if (err.status === 410 || codigo === 'pedido-vencido') return gravar('vencida', 'pedido-vencido');
      // Outra resposta já valeu, o pedido não existe, ou o formato: repetir não muda. O 404 sem o código do pedido é a rota.
      if (err.tipo === 'definitivo' && !(err.status === 404 && codigo !== 'pedido-nao-encontrado')) {
        const nome = /^[a-z][a-z0-9_-]{1,59}$/.test(codigo) ? codigo : `http_${err.status ?? 'sem_status'}`;
        this.logger.error(`pedido de plano ${id}: o Regem recusou a resposta (${err.status ?? 'sem status'} ${nome})`);
        return gravar('recusada', nome);
      }
      const tentativa = Math.min(1000, preparado.tentativas + 1);
      const esperaMin = Math.max(esperaDaResposta(tentativa), err.esperarMs ? Math.ceil(err.esperarMs / 60_000) : 0);
      this.logger.warn(`pedido de plano ${id}: o Regem não recebeu a resposta agora (${err.tipo}${codigo ? `:${codigo}` : ''}); de novo em ${esperaMin} min`);
      await currentTx().execute(sql`update liame.mister_plan_request set attempts = ${tentativa} where id = ${id} and answer_status = 'pendente'`);
      await this.voltarEm(id, esperaMin * 60, err.tipo === 'autenticacao' ? 'token_do_dms_id' : err.tipo, agora);
    });
  }
}

/** A ligação da loja com a permissão dos pedidos de plano (só pela ligação: o Regem não a dá ao `rgm_it_`). */
function comPermissao(c: CredencialDaLoja | null): c is CredencialDaLoja & { via: 'ligacao' } {
  return c !== null && c.via === 'ligacao' && c.escopos.includes(ESCOPO_DO_PEDIDO_DE_PLANO);
}

/** A rotina age em nome de quem ligou a função: só as permissões de pedir o plano, sem sessão nem confirmação. */
function emNomeDe(tenantId: string, userId: string): AuthContext {
  return {
    userId,
    sessionId: '',
    email: '',
    name: 'Liame (pedido pelo Mister)',
    tenantId,
    roleKey: null,
    permissions: new Set(['campanhas.ver', 'campanhas.operar', 'vendas.ver', 'fotos.ver']),
    tenantStatus: 'ativa',
    suspendedBrands: new Set(),
    allBrandsSuspended: false,
    partner: null,
    mfaVerifiedAt: null,
    mfaConfigured: false,
    mfaMethod: null,
  };
}
