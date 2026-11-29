import { randomInt } from 'node:crypto';
import { setTimeout as esperar } from 'node:timers/promises';
import type { Db } from '@liame/database';
import { Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { lerDepreciacao, lerRetryAfter, lerUsoMeta, type UsoDeCota } from './cabecalhos.js';
import { type Balde, chaveDe, consumirFichas, disjuntorAberto, registrarFalha, registrarSucesso } from './cota.js';

// Cliente HTTP comum dos conectores de leitura (A2, G2; arquitetura §6 e integrations §1.5): só os
// endereços oficiais de cada plataforma, disjuntor e balde de cota compartilhados, tempo limite, leitura
// dos cabeçalhos de uso, avisos de depreciação guardados para o Vigia (ADR-015) e nova tentativa com
// espera nas falhas passageiras. Erro sempre classificado: quem chama decide pelo tipo, não pelo texto.

export type TipoErroConector =
  | 'limite' //           cota da plataforma: esperar e tentar depois
  | 'autenticacao' //     token vencido ou revogado: a conta precisa reconectar
  | 'permissao' //        falta permissão no app ou na conta
  | 'transitorio' //      fora do ar, tempo esgotado, 5xx
  | 'definitivo' //       pedido errado: tentar de novo não resolve
  | 'circuito_aberto'; // muitas falhas seguidas: paramos de insistir por um tempo

/** O que a plataforma disse além do código: o subcódigo (Meta: `error_subcode`) e o texto que ela escreve para a pessoa (`error_user_msg`). */
export type DetalheDoErro = { subcodigo?: string | null; mensagemUsuario?: string | null };

export class ErroConector extends Error {
  readonly subcodigo: string | null;
  readonly mensagemUsuario: string | null;

  constructor(
    readonly tipo: TipoErroConector,
    readonly provider: string,
    mensagem: string,
    readonly status: number | null = null,
    readonly esperarMs: number | null = null,
    readonly codigoProvider: string | null = null,
    detalhe: DetalheDoErro = {},
  ) {
    super(mensagem);
    this.name = 'ErroConector';
    this.subcodigo = detalhe.subcodigo ?? null;
    this.mensagemUsuario = detalhe.mensagemUsuario ?? null;
  }
}

export type PedidoConector = {
  provider: string;
  /** Chave da conta na plataforma (ex.: act_123): separa cota e disjuntor por conta. */
  conta: string;
  /** Endereço completo; precisa começar por um dos endereços liberados do provider. */
  url: string;
  metodo?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  cabecalhos?: Record<string, string>;
  corpo?: unknown;
  /** Rótulo curto do endpoint para os avisos de depreciação (ex.: insights). */
  endpoint: string;
  apiVersion: string;
  /** Custo em fichas (leitura = 1, como na Meta). */
  custo?: number;
  /** Tempo limite só desta chamada (a que tem uma pessoa esperando a resposta); sem ele, vale o do cliente. */
  tempoLimiteMs?: number;
};

export type RespostaConector<T> = { status: number; corpo: T; cabecalhos: Headers; uso: UsoDeCota | null };

export type ConfigCliente = {
  /** Endereços liberados por provider (produção: só os oficiais). */
  enderecos: Record<string, string[]>;
  tempoLimiteMs?: number;
  tentativas?: number;
  /** Balde por app × conta. */
  balde?: Balde;
  /** Espera máxima por ficha antes de devolver "limite" para o job tentar depois. */
  esperaMaximaMs?: number;
};

const PADRAO = { tempoLimiteMs: 30_000, tentativas: 3, balde: { capacidade: 60, porSegundo: 1 }, esperaMaximaMs: 10_000 };

export class ClienteConector {
  private readonly logger = new Logger('conectores');
  private readonly cfg: Required<ConfigCliente>;
  /** Chamadas que saíram por este cliente (um cliente por execução de sincronização: vai para o sync_run). */
  chamadas = 0;

  constructor(
    private readonly db: Db,
    cfg: ConfigCliente,
  ) {
    this.cfg = { ...PADRAO, ...cfg } as Required<ConfigCliente>;
  }

  async requisitar<T = unknown>(p: PedidoConector): Promise<RespostaConector<T>> {
    if (!enderecoLiberado(p.url, this.cfg.enderecos[p.provider] ?? [])) {
      throw new ErroConector('definitivo', p.provider, `endereço fora da lista do provider ${p.provider}`);
    }
    const chave = chaveDe(p.provider, p.conta);
    let ultimoErro: ErroConector | null = null;

    for (let tentativa = 1; tentativa <= this.cfg.tentativas; tentativa++) {
      const disjuntor = await disjuntorAberto(this.db, chave);
      if (disjuntor.aberto) {
        throw new ErroConector('circuito_aberto', p.provider, 'muitas falhas seguidas; nova tentativa mais tarde', null, disjuntor.ateMs - Date.now());
      }
      await this.aguardarFicha(chave, p);

      let resposta: Response;
      try {
        this.chamadas++;
        resposta = await fetch(p.url, {
          method: p.metodo ?? 'GET',
          headers: { accept: 'application/json', ...(p.corpo === undefined ? {} : { 'content-type': 'application/json' }), ...p.cabecalhos },
          body: p.corpo === undefined ? undefined : JSON.stringify(p.corpo),
          redirect: 'error',
          signal: AbortSignal.timeout(p.tempoLimiteMs ?? this.cfg.tempoLimiteMs),
        });
      } catch (err) {
        ultimoErro = new ErroConector('transitorio', p.provider, `sem resposta: ${err instanceof Error ? err.name : 'erro'}`);
        await registrarFalha(this.db, chave, ultimoErro.message);
        await this.pausa(tentativa, null);
        continue;
      }

      this.guardarDepreciacao(p, resposta.headers);
      const uso = p.provider === 'meta_ads' ? lerUsoMeta(resposta.headers) : null;
      const texto = await resposta.text();
      const corpo = texto ? tentarJson(texto) : null;

      if (resposta.ok) {
        await registrarSucesso(this.db, chave);
        return { status: resposta.status, corpo: corpo as T, cabecalhos: resposta.headers, uso };
      }

      ultimoErro = classificar(p.provider, resposta.status, corpo, resposta.headers, uso);
      if (ultimoErro.tipo === 'transitorio') await registrarFalha(this.db, chave, `${resposta.status}`);
      if (ultimoErro.tipo !== 'transitorio' && ultimoErro.tipo !== 'limite') throw ultimoErro;
      // Limite longo (a Meta pede minutos): devolve para o job agendar, sem prender o worker.
      if (ultimoErro.tipo === 'limite' && (ultimoErro.esperarMs ?? 0) > this.cfg.esperaMaximaMs) throw ultimoErro;
      await this.pausa(tentativa, ultimoErro.esperarMs);
    }
    throw ultimoErro ?? new ErroConector('transitorio', p.provider, 'falhou sem resposta');
  }

  private async aguardarFicha(chave: string, p: PedidoConector): Promise<void> {
    const limite = Date.now() + this.cfg.esperaMaximaMs;
    for (;;) {
      const r = await consumirFichas(this.db, chave, this.cfg.balde, p.custo ?? 1);
      if (r.ok) return;
      if (Date.now() + r.esperarMs > limite) {
        throw new ErroConector('limite', p.provider, 'cota local da conta esgotada; nova tentativa mais tarde', 429, r.esperarMs);
      }
      await esperar(r.esperarMs);
    }
  }

  /** Espera exponencial com variação (evita todos tentando ao mesmo tempo), ou o que a plataforma pediu. */
  private async pausa(tentativa: number, pedidoMs: number | null): Promise<void> {
    if (tentativa >= this.cfg.tentativas) return;
    const base = Math.min(8_000, 500 * 2 ** (tentativa - 1));
    await esperar(pedidoMs ?? base + randomInt(0, base));
  }

  /** Aviso de depreciação visto numa resposta: guardado para o Vigia. Nunca derruba a chamada (V5). */
  private guardarDepreciacao(p: PedidoConector, h: Headers): void {
    const aviso = lerDepreciacao(h);
    if (!aviso) return;
    this.db
      .execute(sql`
        insert into liame.api_deprecation_notice (provider, endpoint, api_version, deprecation, sunset, link)
        values (${p.provider}, ${p.endpoint}, ${p.apiVersion}, ${aviso.deprecation}, ${aviso.sunset}, ${aviso.link})
        on conflict (provider, endpoint, api_version) do update
           set deprecation = excluded.deprecation, sunset = excluded.sunset, link = excluded.link, last_seen_at = now()`)
      .catch((err: unknown) => this.logger.warn(`aviso de depreciação não gravado (${p.provider}/${p.endpoint}): ${err instanceof Error ? err.message : String(err)}`));
  }
}

/**
 * Mesma origem (esquema, host e porta) de um endereço liberado e dentro do caminho dele. Comparar só o
 * começo do texto deixaria passar `https://graph.facebook.com.outro.site`, e o token iria junto.
 */
export function enderecoLiberado(url: string, liberados: string[]): boolean {
  let alvo: URL;
  try {
    alvo = new URL(url);
  } catch {
    return false;
  }
  if (alvo.username || alvo.password) return false;
  return liberados.some((base) => {
    const b = new URL(base);
    const caminho = b.pathname.endsWith('/') ? b.pathname : `${b.pathname}/`;
    return alvo.origin === b.origin && (b.pathname === '/' || alvo.pathname === b.pathname || alvo.pathname.startsWith(caminho));
  });
}

function tentarJson(texto: string): unknown {
  try {
    return JSON.parse(texto);
  } catch {
    return texto.slice(0, 500);
  }
}

/**
 * Meta, erro 613 com o subcódigo 1487632: a verba de um conjunto só muda 4 vezes por hora, e a quinta bloqueia as
 * mudanças dele por uma hora (base §2.1, conferido na página de limites em 04/10/2026).
 */
const META_VERBA_POR_HORA = '1487632';
const UMA_HORA_MS = 3_600_000;

const textoCurto = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

/**
 * Google Ads API: o erro que diz o que houve vem em `error.details[]`, num `GoogleAdsFailure` (base de conhecimento
 * §3.1): a lista de erros, cada um com o código (`{"campaignBudgetError": "MONEY_AMOUNT_TOO_LARGE"}`), o texto e, na
 * cota, a espera pedida (`details.quotaErrorDetails.retryDelay`, "30s"). Sai o primeiro: o código como
 * `campaignBudgetError.MONEY_AMOUNT_TOO_LARGE`. Corpo de outro formato devolve tudo nulo.
 */
export function falhaDoGoogleAds(erro: Record<string, unknown>): { codigo: string | null; mensagem: string | null; esperarMs: number | null } {
  const vazio = { codigo: null, mensagem: null, esperarMs: null };
  if (!Array.isArray(erro.details)) return vazio;
  for (const detalhe of erro.details as unknown[]) {
    const erros = (detalhe as { errors?: unknown } | null)?.errors;
    const primeiro = Array.isArray(erros) ? (erros[0] as { errorCode?: unknown; message?: unknown; details?: { quotaErrorDetails?: { retryDelay?: unknown } } } | undefined) : undefined;
    if (!primeiro || typeof primeiro !== 'object') continue;
    const par = primeiro.errorCode && typeof primeiro.errorCode === 'object' ? Object.entries(primeiro.errorCode as Record<string, unknown>)[0] : undefined;
    const codigo = par && typeof par[1] === 'string' && /^[A-Za-z]{1,60}$/.test(par[0]) && /^[A-Z0-9_]{1,80}$/.test(par[1]) ? `${par[0]}.${par[1]}` : null;
    const espera = primeiro.details?.quotaErrorDetails?.retryDelay;
    const segundos = typeof espera === 'string' && /^\d{1,7}(\.\d{1,9})?s$/.test(espera) ? Number(espera.slice(0, -1)) : null;
    return { codigo, mensagem: textoCurto(primeiro.message, 500), esperarMs: segundos !== null && segundos > 0 ? Math.ceil(segundos * 1000) : null };
  }
  return vazio;
}

/**
 * Google, APIs no formato antigo (o Search Console v3, base §3.3): a cota estourada pode voltar como 403, com o motivo
 * em `error.errors[].reason` (a página "Standard Error Messages"). Quanto esperar por motivo: a cota de carga do Search
 * Console conta em janelas de 10 minutos, e o Google manda esperar 15; a do dia, uma hora para tentar de novo; a de
 * frequência, um minuto.
 */
const LIMITES_DO_GOOGLE: Record<string, number> = {
  quotaExceeded: 15 * 60_000,
  dailyLimitExceeded: UMA_HORA_MS,
  rateLimitExceeded: 60_000,
  userRateLimitExceeded: 60_000,
};

/** O motivo do primeiro erro no formato antigo do Google (`error.errors[0].reason`), quando é um dos de cota. */
export function limiteDoGoogle(erro: Record<string, unknown>): { motivo: string; esperarMs: number } | null {
  const primeiro = Array.isArray(erro.errors) ? (erro.errors[0] as { reason?: unknown } | null | undefined) : undefined;
  const motivo = typeof primeiro?.reason === 'string' ? primeiro.reason : null;
  if (!motivo || !Object.hasOwn(LIMITES_DO_GOOGLE, motivo)) return null;
  return { motivo, esperarMs: LIMITES_DO_GOOGLE[motivo]! };
}

/**
 * O erro do Asaas (A7, W2a; base §18.5): `{ errors: [{ code, description }] }`, na raiz do corpo. No 429, o Asaas não manda
 * `Retry-After`: a espera vem do `RateLimit-Reset`, em segundos (até uma hora).
 */
export function erroDoAsaas(corpo: unknown, h: Headers): { codigo: string | null; mensagem: string | null; esperarMs: number | null } {
  const erros = (corpo as { errors?: unknown } | null)?.errors;
  const primeiro = Array.isArray(erros) ? (erros[0] as { code?: unknown; description?: unknown } | null | undefined) : undefined;
  const codigo = textoCurto(primeiro?.code, 100);
  const mensagem = textoCurto(primeiro?.description, 300);
  const reset = Number(h.get('ratelimit-reset'));
  const esperarMs = Number.isFinite(reset) && reset > 0 ? Math.min(reset, 3600) * 1000 : null;
  return { codigo, mensagem, esperarMs };
}

/**
 * O texto com que a Meta recusa os números do Story visto por poucas pessoas (o código 10 "Not enough viewers for the
 * media to show insights"; referência de Media Insights da v27.0, lida em 29/11/2026, base §2.2). Comparado sem
 * diferença de maiúsculas, por trecho de texto (sem expressão regular).
 */
const POUCAS_PESSOAS_DA_META = 'not enough viewers';

/**
 * A recusa por poucas pessoas para mostrar os números (o código 10 com "Not enough viewers"): `definitivo` com o código
 * 10, que só sai assim nesse caso (o 10 de falta de permissão é `permissao`). Quem lê os números decide por aqui, não
 * pelo texto (PC8, arremate).
 */
export const ehPoucasPessoas = (err: ErroConector): boolean => err.tipo === 'definitivo' && err.codigoProvider === '10';

/**
 * Classifica o erro pelo status e pelo corpo de cada plataforma. Meta: `error.code` 4, 17, 32, 613 e
 * 80000–80014 são limite; 190 é token inválido; 10 e 200–299 são permissão (base §2.1), menos o 10 do Story visto por
 * poucas pessoas ("Not enough viewers…", base §2.2), que é `definitivo`: a Meta não mostra o número, e conectar de novo
 * não resolve (PC8, arremate). Google:
 * RESOURCE_EXHAUSTED (429) é limite, e no Search Console também o 403 com motivo de cota no formato antigo
 * (`limiteDoGoogle`); UNAUTHENTICATED (401); PERMISSION_DENIED (403). Asaas: o código e o texto em `errors[0]`, e a
 * espera do 429 no `RateLimit-Reset` (`erroDoAsaas`).
 */
export function classificar(provider: string, status: number, corpo: unknown, h: Headers, uso: UsoDeCota | null): ErroConector {
  const erro = (corpo as { error?: Record<string, unknown> } | null)?.error ?? {};
  const codigo = erro.code !== undefined ? String(erro.code) : null;
  const statusGoogle = typeof erro.status === 'string' ? erro.status : null;
  // Produtos DMS respondem em `application/problem+json` (RFC 9457): o tipo é o fim do `type` e o texto é o `detail`.
  const problema = corpo as { type?: unknown; detail?: unknown } | null;
  const tipoProblema = typeof problema?.type === 'string' ? (problema.type.split('/').pop() ?? null) : null;
  const asaas = provider === 'asaas' ? erroDoAsaas(corpo, h) : null;
  const mensagem =
    typeof erro.message === 'string'
      ? erro.message.slice(0, 300)
      : typeof problema?.detail === 'string'
        ? problema.detail.slice(0, 300)
        : (asaas?.mensagem ?? `HTTP ${status}`);
  // Google Ads: o erro específico (o código, o texto e a espera da cota) vem dentro de `details`.
  const google = provider === 'google_ads' ? falhaDoGoogleAds(erro) : { codigo: null, mensagem: null, esperarMs: null };
  const esperaPedida = lerRetryAfter(h) ?? (uso?.esperarMs ? uso.esperarMs : null) ?? google.esperarMs ?? asaas?.esperarMs ?? null;
  const cod = codigo === null ? NaN : Number(codigo);
  // Meta: o subcódigo diz qual limite ou qual regra; `error_user_msg` é o texto que ela escreve para a pessoa.
  const subcodigo = typeof erro.error_subcode === 'number' || typeof erro.error_subcode === 'string' ? String(erro.error_subcode) : google.codigo;
  const detalhe = {
    subcodigo,
    mensagemUsuario: textoCurto(erro.error_user_msg, 500) ?? textoCurto(erro.error_user_title, 200) ?? google.mensagem ?? asaas?.mensagem ?? null,
  };
  const codigoDoErro = codigo ?? statusGoogle ?? tipoProblema ?? asaas?.codigo ?? null;

  const ehLimiteMeta = [4, 17, 32, 613].includes(cod) || (cod >= 80000 && cod <= 80014);
  // Só no Search Console, a API do Google no formato antigo que o Liame usa; as outras dizem a cota pelo status.
  const limiteGoogle = provider === 'search_console' ? limiteDoGoogle(erro) : null;
  if (status === 429 || ehLimiteMeta || statusGoogle === 'RESOURCE_EXHAUSTED' || limiteGoogle) {
    const espera =
      cod === 613 && subcodigo === META_VERBA_POR_HORA ? Math.max(esperaPedida ?? 0, UMA_HORA_MS) : (esperaPedida ?? limiteGoogle?.esperarMs ?? 60_000);
    return new ErroConector('limite', provider, mensagem, status, espera, limiteGoogle?.motivo ?? codigoDoErro, detalhe);
  }
  if (status === 401 || cod === 190 || statusGoogle === 'UNAUTHENTICATED') {
    return new ErroConector('autenticacao', provider, mensagem, status, null, codigoDoErro, detalhe);
  }
  // O Story visto por poucas pessoas: o mesmo código 10 da falta de permissão, com o texto próprio (a página não traz
  // subcódigo nem o status HTTP: vale para qualquer status). Antes da regra da permissão.
  if (cod === 10 && mensagem.toLowerCase().includes(POUCAS_PESSOAS_DA_META)) {
    return new ErroConector('definitivo', provider, mensagem, status, null, codigoDoErro, detalhe);
  }
  if (status === 403 || cod === 10 || (cod >= 200 && cod <= 299) || statusGoogle === 'PERMISSION_DENIED') {
    return new ErroConector('permissao', provider, mensagem, status, null, codigoDoErro, detalhe);
  }
  if (status >= 500 || status === 408 || cod === 1 || cod === 2) {
    return new ErroConector('transitorio', provider, mensagem, status, esperaPedida, codigoDoErro, detalhe);
  }
  return new ErroConector('definitivo', provider, mensagem, status, null, codigoDoErro, detalhe);
}
