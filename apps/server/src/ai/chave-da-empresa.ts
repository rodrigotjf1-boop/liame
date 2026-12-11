import type { AiKeyProvider } from '@liame/contracts';
import { type Database, type Tx, uuidv7, withContext } from '@liame/database';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { activeTraceId, writeAudit } from '../audit/audit.js';
import { DATABASE } from '../database/database.module.js';
import { FlagService } from '../flags/flag.service.js';
import { VaultService } from '../vault/vault.service.js';

// A chave de IA da empresa (A7, W15; `docs/plano-a7.md` §3.1, D-A7-112 a D-A7-124): o catálogo dos provedores, a
// conferência mais barata de cada um, a classificação das falhas pelo HTTP e depois pelo código (base §10.3) e a leitura
// da chave viva para o AI Gateway. A chave decifrada só existe em memória, no pedido ao provedor: nunca no log, na
// auditoria, no e-mail, no prompt ou numa resposta da API.

/** A função `chave_ia`, por empresa, da distribuição; nasce desligada (D-A7-124). */
export const FLAG_CHAVE_IA = 'chave_ia';
/** O propósito da chave no cofre (D-A7-117): a cifra fica amarrada à empresa e a ele. */
export const PROPOSITO_DA_CHAVE = 'ia_chave_provedor';
/**
 * Os provedores em que a chave sempre pode ser gravada (a Anthropic, o texto). O Google e a OpenAI ficam "Em avaliação"
 * até os evals da W15d (D-A7-123, D-A7-124): saem dela quando uma rota ATIVA de imagem ou de vídeo os usa
 * (`provedoresLiberados`); a migration 0202 os põe só em rascunho.
 */
export const PROVEDORES_LIBERADOS: ReadonlySet<AiKeyProvider> = new Set<AiKeyProvider>(['anthropic']);

const ehProvedor = (p: string): p is AiKeyProvider => p === 'anthropic' || p === 'google' || p === 'openai';

/**
 * Os provedores liberados agora: os de sempre e os que uma rota ativa de criação de imagem ou de vídeo usa (a principal
 * ou a outra opção). A rota só fica ativa depois que o modelo passa no eval da tarefa (W15d): é ela que tira o Google e a
 * OpenAI de "Em avaliação", na tela e na gravação da chave, sem regra à parte.
 */
export async function provedoresLiberados(tx: Tx): Promise<Set<AiKeyProvider>> {
  const r = await tx.execute<{ provider: string }>(sql`
    select distinct p.provider from liame.ai_model_route r
      cross join lateral (select r.provider union select f->>'provider' from jsonb_array_elements(r.fallback) f) p(provider)
     where r.status = 'ativa' and r.purpose in ('imagem', 'video') and p.provider is not null`);
  return new Set<AiKeyProvider>([...PROVEDORES_LIBERADOS, ...r.rows.map((l) => l.provider).filter(ehProvedor)]);
}

/** O nome do provedor na tela, no e-mail e no motivo da recusa. */
export const NOME_DO_PROVEDOR: Record<AiKeyProvider, string> = { anthropic: 'Anthropic', google: 'Google', openai: 'OpenAI' };

/** A chave decifrada mora em memória por pouco tempo; a linha da chave é relida a cada pedido (troca e queda valem na hora). */
const CACHE_MS = 5 * 60_000;
/** A conferência no provedor não segura a tela: 10 segundos por chamada. */
const PRAZO_DA_CONFERENCIA_MS = 10_000;

/**
 * Como uma falha do provedor conta para o Liame (D-A7-114): `recusada` (a chave não vale: 401, 403, vencida, vazada, o
 * modelo fora do alcance da conta), `sem_credito` (402, cota, o limite de gasto da conta da empresa), `taxa` (limite de
 * taxa: espera e tenta de novo), `fora_do_ar` (5xx, rede, tempo) e `pedido` (outro 4xx: erro do pedido, não da chave).
 */
export type TipoDaFalha = 'recusada' | 'sem_credito' | 'taxa' | 'fora_do_ar' | 'pedido';
export type FalhaDaChave = { tipo: TipoDaFalha; codigo: string };
/** As falhas que derrubam a chave (gravam a queda e avisam o Dono). */
export const DERRUBA_A_CHAVE: ReadonlySet<TipoDaFalha> = new Set<TipoDaFalha>(['recusada', 'sem_credito']);

/** Os códigos do corpo que o Liame conhece, por provedor (base §10.3). Código fora da lista não sai: fica o `http_<status>`. */
const CODIGOS: Record<AiKeyProvider, ReadonlySet<string>> = {
  anthropic: new Set(['invalid_request_error', 'authentication_error', 'billing_error', 'permission_error', 'not_found_error', 'rate_limit_error', 'api_error', 'timeout_error', 'overloaded_error', 'enforced_spend_limit_reached']),
  // Os da Interactions API (a imagem e o vídeo, W15d; `error.code` em snake_case, relidos em 11/12/2026) vêm depois dos de
  // sempre (`error.details[].reason` e `error.status`).
  google: new Set([
    'invalid_argument',
    'failed_precondition',
    'permission_denied',
    'resource_exhausted',
    'unavailable',
    'unauthenticated',
    'api_key_invalid',
    'authentication',
    'payment_required',
    'rate_limit_exceeded',
    'quota_exceeded',
    'too_many_requests',
    'free_tier_verification_required',
    'chave_vazada',
    'invalid_request',
    'parameter_unknown',
    'not_found',
    'model_not_found',
    'api_error',
    'service_unavailable',
    'deadline_exceeded',
  ]),
  openai: new Set(['invalid_api_key', 'insufficient_quota', 'credit_balance_exhausted', 'organization_spend_limit_exceeded', 'project_spend_limit_exceeded', 'api_key_spend_limit_exceeded', 'organization_usage_limit_exceeded', 'rate_limit_exceeded', 'slow_down', 'server_is_overloaded', 'unsupported_country_region_territory', 'moderation_blocked']),
};
const COBRANCA_DA_OPENAI = new Set(['insufficient_quota', 'credit_balance_exhausted', 'organization_spend_limit_exceeded', 'project_spend_limit_exceeded', 'api_key_spend_limit_exceeded', 'organization_usage_limit_exceeded']);

/** Lê o corpo de erro do provedor como JSON, sem nunca devolver o texto dele. */
function corpoJson(corpo: string | null): Record<string, unknown> | null {
  if (!corpo) return null;
  try {
    const v = JSON.parse(corpo) as unknown;
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
const texto = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const objeto = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** Os códigos que o corpo traz (em minúsculas), na ordem em que contam; a mensagem fica só para reconhecer o caso. */
function lerCorpo(provider: AiKeyProvider, corpo: string | null): { codigos: string[]; mensagem: string } {
  const j = corpoJson(corpo);
  const erro = objeto(j?.error);
  const codigos: string[] = [];
  const pegar = (v: unknown) => {
    const t = texto(v)?.toLowerCase();
    if (t) codigos.push(t);
  };
  if (provider === 'anthropic') {
    pegar(objeto(erro?.details)?.error_code);
    pegar(erro?.type);
  } else if (provider === 'google') {
    for (const d of Array.isArray(erro?.details) ? erro.details : []) pegar(objeto(d)?.reason);
    pegar(erro?.status);
    // A Interactions API manda o código em texto (`permission_denied`); a API de antes, o número do HTTP (fica de fora).
    pegar(erro?.code);
  } else {
    pegar(erro?.code);
    pegar(erro?.type);
  }
  return { codigos, mensagem: texto(erro?.message) ?? '' };
}

/**
 * A falha pelo HTTP e depois pelo código (base §10.3; D-A7-114). O código que volta é só um identificador conhecido
 * (`billing_error`, `insufficient_quota`…) ou `http_<status>`, nunca a mensagem do provedor. Sem status (rede, tempo):
 * fora do ar.
 */
export function classificarFalha(provider: AiKeyProvider, status: number | null, corpo: string | null): FalhaDaChave {
  if (status === null) return { tipo: 'fora_do_ar', codigo: 'rede' };
  const { codigos, mensagem } = lerCorpo(provider, corpo);
  const conhecido = codigos.find((c) => CODIGOS[provider].has(c));
  const codigo = (c: string | undefined) => c ?? conhecido ?? `http_${status}`;
  if (status >= 500) return { tipo: 'fora_do_ar', codigo: codigo(undefined) };
  if (provider === 'anthropic') {
    if (status === 401 || status === 403) return { tipo: 'recusada', codigo: codigo(undefined) };
    if (status === 402) return { tipo: 'sem_credito', codigo: codigo(undefined) };
    if (status === 429) return codigos.includes('enforced_spend_limit_reached') ? { tipo: 'sem_credito', codigo: 'enforced_spend_limit_reached' } : { tipo: 'taxa', codigo: codigo(undefined) };
    // O 400 do limite de gasto que a própria conta pôs (e o do saldo que acabou) é sem crédito; o resto é erro do pedido.
    if (status === 400 && /spend limit|usage limit|credit balance/i.test(mensagem)) return { tipo: 'sem_credito', codigo: 'limite_de_gasto' };
    if (status === 404) return { tipo: 'pedido', codigo: codigo(undefined) };
    return { tipo: 'pedido', codigo: codigo(undefined) };
  }
  if (provider === 'google') {
    if (status === 401) return { tipo: 'recusada', codigo: codigo(undefined) };
    if (status === 402) return { tipo: 'sem_credito', codigo: codigo(undefined) };
    if (status === 403) return { tipo: 'recusada', codigo: /leaked/i.test(mensagem) ? 'chave_vazada' : codigo(undefined) };
    if (status === 429) return { tipo: 'taxa', codigo: codigo(undefined) };
    // A chave que não vale volta como 400 `API_KEY_INVALID`; o faturamento desligado, 400 `FAILED_PRECONDITION`.
    if (status === 400 && (codigos.includes('api_key_invalid') || /api key not valid/i.test(mensagem))) return { tipo: 'recusada', codigo: 'api_key_invalid' };
    if (status === 400 && codigos.includes('failed_precondition')) return { tipo: 'sem_credito', codigo: 'failed_precondition' };
    return { tipo: 'pedido', codigo: codigo(undefined) };
  }
  if (status === 401 || status === 403) return { tipo: 'recusada', codigo: codigo(undefined) };
  if (status === 429) {
    const cobranca = codigos.find((c) => COBRANCA_DA_OPENAI.has(c));
    return cobranca ? { tipo: 'sem_credito', codigo: cobranca } : { tipo: 'taxa', codigo: codigo(undefined) };
  }
  return { tipo: 'pedido', codigo: codigo(undefined) };
}

/** O resultado da conferência: passou, ou a falha classificada. */
export type Conferencia = { ok: true } | ({ ok: false } & FalhaDaChave);

const ENDERECO = {
  anthropic: 'https://api.anthropic.com/v1',
  google: 'https://generativelanguage.googleapis.com/v1beta',
  openai: 'https://api.openai.com/v1',
} as const;

/**
 * A conferência mais barata, sem gerar conteúdo (D-A7-118). Na Anthropic, contar os tokens de um texto curto em cada
 * modelo da rota (grátis pela documentação; prova a chave e o acesso a cada modelo); sem modelo na rota, listar os
 * modelos. No Google e na OpenAI, listar os modelos. O endereço é fixo e a chamada não segue redirecionamento: a chave não
 * vai a outro lugar. A chave só entra no cabeçalho; nada daqui vai para o log.
 */
export async function conferirNoProvedor(buscar: typeof fetch, provider: AiKeyProvider, chave: string, modelos: readonly string[]): Promise<Conferencia> {
  const pedir = async (caminho: string, init: RequestInit): Promise<Conferencia> => {
    let r: Response;
    try {
      r = await buscar(`${ENDERECO[provider]}${caminho}`, { ...init, redirect: 'error', signal: AbortSignal.timeout(PRAZO_DA_CONFERENCIA_MS) });
    } catch {
      return { ok: false, tipo: 'fora_do_ar', codigo: 'rede' };
    }
    if (r.ok) {
      await r.body?.cancel().catch(() => undefined);
      return { ok: true };
    }
    const corpo = await r.text().catch(() => null);
    return { ok: false, ...classificarFalha(provider, r.status, corpo) };
  };
  if (provider === 'anthropic') {
    const cabecalhos = { 'x-api-key': chave, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' };
    if (modelos.length === 0) return pedir('/models?limit=1', { method: 'GET', headers: cabecalhos });
    for (const model of modelos) {
      const r = await pedir('/messages/count_tokens', { method: 'POST', headers: cabecalhos, body: JSON.stringify({ model, messages: [{ role: 'user', content: 'ok' }] }) });
      // O modelo fora do alcance da conta (404, 403) é recusa da chave para o Liame: ela não serve à rota (D-A7-123).
      if (!r.ok) return r.tipo === 'pedido' ? { ok: false, tipo: 'recusada', codigo: r.codigo } : r;
    }
    return { ok: true };
  }
  if (provider === 'google') return pedir('/models?pageSize=1', { method: 'GET', headers: { 'x-goog-api-key': chave } });
  return pedir('/models', { method: 'GET', headers: { authorization: `Bearer ${chave}` } });
}

/**
 * Os modelos que a conferência da Anthropic testa: os das rotas ativas daquele provedor, com a reserva e o econômico de
 * cada uma (D-A7-118, D-A7-123). A tela e a reconferência diária usam a mesma lista.
 */
export async function modelosDasRotas(tx: Tx, provider: AiKeyProvider): Promise<string[]> {
  const r = await tx.execute<{ model: string }>(sql`
    select distinct m.model from (
      select provider, model from liame.ai_model_route where status = 'ativa'
      union all
      select economy_provider, economy_model from liame.ai_model_route where status = 'ativa' and economy_model is not null
      union all
      select f->>'provider', f->>'model' from liame.ai_model_route r, jsonb_array_elements(r.fallback) f where r.status = 'ativa'
    ) m where m.provider = ${provider} and m.model is not null
    order by m.model`);
  return r.rows.map((l) => l.model);
}

/** Os 4 últimos caracteres, o único pedaço da chave que fica fora do cofre (D-A7-117). */
export const finalDaChave = (chave: string): string => chave.slice(-4);

/** A linha da chave como o gateway e as rotas a leem (sem o segredo). */
export type LinhaDaChave = {
  id: string;
  tenant_id: string;
  provider: AiKeyProvider;
  secret_id: string | null;
  key_last4: string;
  status: 'conferida' | 'recusada' | 'sem_credito';
  monthly_limit_usd_micros: string;
  liame_fallback: boolean;
  verified_at: Date | string;
  failed_at: Date | string | null;
  last_failure_code: string | null;
  created_at: Date | string;
  updated_at: Date | string;
};

/** A chave viva da empresa, pronta para o gateway: a linha e a chave decifrada (só em memória). */
export type ChaveViva = { linha: LinhaDaChave; chave: string | null };

/** A linha da chave da empresa no provedor (a viva: a apagada não conta), sem decifrar nada. Nula sem chave. */
export async function lerLinhaDaChave(tx: Tx, tenantId: string, provider: string): Promise<LinhaDaChave | null> {
  const linha = (
    await tx.execute<LinhaDaChave>(sql`
      select id, tenant_id, provider, secret_id, key_last4, status, monthly_limit_usd_micros::text as monthly_limit_usd_micros,
             liame_fallback, verified_at, failed_at, last_failure_code, created_at, updated_at
        from liame.ai_credential
       where tenant_id = ${tenantId} and provider = ${provider} and status <> 'apagada'`)
  ).rows[0];
  return linha ?? null;
}

/**
 * Por qual chave um pedido vai (W15b; D-A7-113 e D-A7-114). É a regra do gateway e também a da conferência antes do
 * pedido do Criativo (W15c), para as duas nunca discordarem: `empresa` com a chave conferida (e o segredo no cofre);
 * `reserva` quando ela caiu e o Dono ligou "Usar a do Liame se a minha cair" (a franquia volta a valer); `caiu` sem a
 * reserva (o pedido para, nunca passa calado para a chave do Liame); `liame` sem chave no provedor ou com a função
 * `chave_ia` desligada.
 */
export type QualChave = 'liame' | 'empresa' | 'reserva' | 'caiu';
export function qualChave(ligada: boolean, linha: Pick<LinhaDaChave, 'status' | 'liame_fallback'> | null, temSegredo: boolean): QualChave {
  if (!ligada || !linha) return 'liame';
  if (linha.status === 'conferida' && temSegredo) return 'empresa';
  return linha.status !== 'conferida' && linha.liame_fallback ? 'reserva' : 'caiu';
}

/** O gasto do mês pela chave da empresa, no fuso da empresa: a soma do teto próprio (D-A7-115), e o mês (`AAAA-MM`). */
export async function gastoDaChaveNoMes(tx: Tx, tenantId: string, credencialId: string): Promise<{ gasto: bigint; mes: string }> {
  const t = (
    await tx.execute<{ gasto: string; mes: string }>(sql`
      select (select coalesce(sum(u.cost_usd_micros), 0)::text from liame.ai_usage u
               where u.credential = 'empresa' and u.credential_id = ${credencialId}
                 and u.occurred_at >= date_trunc('month', now() at time zone o.timezone) at time zone o.timezone) as gasto,
             to_char(now() at time zone o.timezone, 'YYYY-MM') as mes
        from liame.organization o
       where o.id = ${tenantId}`)
  ).rows[0];
  if (!t) throw new Error('ia: empresa não encontrada no contexto');
  return { gasto: BigInt(t.gasto), mes: t.mes };
}

export type TipoDoAviso = 'informada' | 'trocada' | 'apagada' | 'caiu' | 'voltou' | 'teto_70' | 'teto_100';

/** Grava as entregas de um aviso ao Dono (W15e), na transação do evento; o worker as manda. Uma por pessoa e evento. */
export async function gravarAviso(tx: Tx, a: { tenantId: string; credencialId: string; tipo: TipoDoAviso; evento: string; motivo?: 'recusada' | 'sem_credito' | null }): Promise<number> {
  // Quem recebe: os Donos com o acesso vivo (D-A7-120). O endereço o worker lê na hora de mandar.
  const donos = (
    await tx.execute<{ user_id: string }>(sql`
      select mb.user_id from liame.membership mb
       where mb.tenant_id = ${a.tenantId} and mb.role_key = 'dono' and mb.revoked_at is null and (mb.expires_at is null or mb.expires_at > now())
       order by mb.user_id`)
  ).rows;
  let n = 0;
  for (const d of donos) {
    const r = await tx.execute(sql`
      insert into liame.ai_credential_notice (id, tenant_id, credential_id, kind, event_key, reason, user_id)
      values (${uuidv7()}, ${a.tenantId}, ${a.credencialId}, ${a.tipo}, ${a.evento}, ${a.motivo ?? null}, ${d.user_id})
      on conflict (credential_id, kind, event_key, user_id) do nothing`);
    n += r.rowCount ?? 0;
  }
  return n;
}

/**
 * A chave da empresa para o gateway, com a chave decifrada em memória por até 5 minutos. A linha é relida a cada pedido:
 * a troca, a queda e a apagada valem na hora (o cache só evita decifrar de novo a mesma versão da linha).
 */
@Injectable()
export class ChavesDaEmpresa {
  private readonly logger = new Logger('chave-ia');
  private readonly cache = new Map<string, { id: string; versao: string; chave: string; ate: number }>();

  constructor(
    @Inject(DATABASE) private readonly database: Database | null,
    private readonly flags: FlagService,
    private readonly cofre: VaultService,
  ) {}

  /** A função `chave_ia` ligada para a empresa. */
  ligada(tenantId: string): Promise<boolean> {
    return this.flags.isEnabled(FLAG_CHAVE_IA, this.flags.context({ tenantId }));
  }

  /**
   * A chave viva da empresa no provedor, lida na transação do gateway. Nula sem chave. A conferida vem com a chave
   * decifrada; a que caiu vem sem ela (o gateway decide pela reserva).
   */
  async daEmpresa(tx: Tx, tenantId: string, provider: string): Promise<ChaveViva | null> {
    const linha = await lerLinhaDaChave(tx, tenantId, provider);
    if (!linha) return null;
    if (linha.status !== 'conferida' || !linha.secret_id) return { linha, chave: null };
    const chaveDoCache = `${tenantId}:${provider}`;
    const versao = new Date(linha.updated_at).toISOString();
    const guardada = this.cache.get(chaveDoCache);
    if (guardada && guardada.id === linha.id && guardada.versao === versao && guardada.ate > Date.now()) return { linha, chave: guardada.chave };
    const chave = await this.cofre.readSecret(tx, linha.secret_id);
    if (!chave) {
      // O segredo sumiu do cofre com a chave viva: não chama nada com ela, e o log diz só o id.
      this.logger.error(`chave de IA ${linha.id}: o segredo não está no cofre`);
      this.cache.delete(chaveDoCache);
      return { linha, chave: null };
    }
    this.cache.set(chaveDoCache, { id: linha.id, versao, chave, ate: Date.now() + CACHE_MS });
    return { linha, chave };
  }

  /** Tira a chave decifrada da memória (troca, apagada, queda). */
  esquecer(tenantId: string, provider: string): void {
    this.cache.delete(`${tenantId}:${provider}`);
  }

  /**
   * A chave caiu no uso (D-A7-114): grava a queda só se ela ainda estava conferida (gravação condicional: dois pedidos que
   * caem juntos avisam uma vez), com o e-mail ao Dono e a auditoria na mesma transação. Devolve se foi esta chamada que
   * derrubou.
   */
  async marcarQueda(tenantId: string, credencialId: string, provider: string, falha: FalhaDaChave & { tipo: 'recusada' | 'sem_credito' }, origem: 'api' | 'worker'): Promise<boolean> {
    if (!this.database) return false;
    this.esquecer(tenantId, provider);
    return withContext(this.database.db, { tenantId, userId: null }, async (tx) => {
      const r = await tx.execute<{ id: string; key_last4: string; failed_at: Date | string }>(sql`
        update liame.ai_credential set status = ${falha.tipo}, last_failure_code = ${falha.codigo}, failed_at = clock_timestamp(), updated_at = clock_timestamp()
         where id = ${credencialId} and status = 'conferida'
         returning id, key_last4, failed_at`);
      const linha = r.rows[0];
      if (!linha) return false;
      await gravarAviso(tx, { tenantId, credencialId, tipo: 'caiu', evento: new Date(linha.failed_at).toISOString(), motivo: falha.tipo });
      await writeAudit(tx, {
        tenantId,
        actorType: 'system',
        actorId: null,
        actorLabel: 'Liame (uso da chave de IA)',
        action: 'ia_chave.caiu',
        resourceType: 'ai_credential',
        resourceId: credencialId,
        before: { status: 'conferida' },
        after: { provider, key_last4: linha.key_last4, status: falha.tipo, failure_code: falha.codigo },
        traceId: activeTraceId(),
        origin: origem,
      });
      this.logger.warn(`chave de IA ${credencialId} (${provider}) caiu: ${falha.tipo} (${falha.codigo})`);
      return true;
    });
  }

  /** O teto próprio cruzou 70% ou chegou a 100% no mês: o aviso ao Dono, uma vez por mês e faixa. */
  async avisarTeto(tenantId: string, credencialId: string, faixa: 'teto_70' | 'teto_100', mes: string): Promise<void> {
    if (!this.database) return;
    await withContext(this.database.db, { tenantId, userId: null }, (tx) => gravarAviso(tx, { tenantId, credencialId, tipo: faixa, evento: mes }));
  }
}
