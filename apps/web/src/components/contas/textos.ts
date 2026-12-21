import {
  type AccountFreshness,
  type ConnectedAccountResponse,
  type ConnectionResponse,
  type DiscoveredAccount,
  GOOGLE_ADS_SCOPE,
  GOOGLE_ANALYTICS_SCOPE,
  META_INSTAGRAM_COMMENTS_SCOPES,
  META_INSTAGRAM_MESSAGES_SCOPES,
  META_INSTAGRAM_PUBLISH_SCOPE,
  META_PAGE_COMMENTS_SCOPES,
  META_PAGE_MESSAGES_SCOPES,
  META_PAGE_PUBLISH_SCOPE,
} from '@liame/contracts';
import { dataCompleta, dia, diasAte, quandoComHora } from '@/lib/formato';
import { ESCOPO_DE_INFORMAR_VENDAS } from './vendas-google';

// Regras e frases de "Contas conectadas" (mockups/prototipo-contas.html). Funções puras: o "agora" entra
// como parâmetro (LIC-006). A API manda listas que crescem como texto (V23): valor desconhecido tem saída.

export type Autorizador = 'meta' | 'google' | 'regem' | 'regemcast';

const PLATAFORMAS: Record<string, { nome: string; classe: string }> = {
  meta_ads: { nome: 'Meta Ads', classe: 'meta' },
  google_ads: { nome: 'Google Ads', classe: 'google' },
  ga4: { nome: 'GA4', classe: 'ga4' },
  meta: { nome: 'Meta', classe: 'meta' },
  google: { nome: 'Google', classe: 'google' },
  // Produtos DMS (A2.5, protótipo P2): a loja do Regem e o número do RegemCast.
  regem: { nome: 'Regem', classe: 'regem' },
  regemcast: { nome: 'RegemCast', classe: 'regemcast' },
  // A6 · P17, parte B: a loja do Perfil da Empresa no Google (vem pela autorização do Google).
  google_business: { nome: 'Perfil no Google', classe: 'perfil' },
  // A6 · P18, parte B: o site do Search Console (também vem pela autorização do Google).
  search_console: { nome: 'Search Console', classe: 'sc' },
  // A6 · P19, parte B: a Página do Facebook e o Instagram onde o post sai (vêm pela autorização da Meta).
  facebook_page: { nome: 'Página do Facebook', classe: 'fb' },
  instagram: { nome: 'Instagram', classe: 'ig' },
};

/** Nome e cor da plataforma (conta ou autorização). */
export function plataforma(provider: string | null): { nome: string; classe: string } {
  return (provider && PLATAFORMAS[provider]) || { nome: provider ?? 'Plataforma', classe: '' };
}

/**
 * Quem autoriza a conta: a Meta (Meta Ads, a Página e o Instagram numa autorização só), o Google (Google Ads, GA4, a loja
 * do perfil e o site do Search Console numa autorização só), o Regem (as lojas) ou o RegemCast (a conta de mensagens).
 */
export function autorizadorDa(provider: string | null): Autorizador | null {
  if (provider === 'meta_ads' || provider === 'meta' || provider === 'facebook_page' || provider === 'instagram') return 'meta';
  if (provider === 'google_ads' || provider === 'ga4' || provider === 'google' || provider === 'google_business' || provider === 'search_console') return 'google';
  if (provider === 'regem') return 'regem';
  if (provider === 'regemcast') return 'regemcast';
  return null;
}

/** "A Meta" / "O Google" (ou em minúscula, no meio da frase). */
export function artigo(a: Autorizador | null, maiuscula = true): string {
  const t = a === 'meta' ? 'a Meta' : a === 'google' ? 'o Google' : a === 'regem' ? 'o Regem' : a === 'regemcast' ? 'o RegemCast' : 'a plataforma';
  return maiuscula ? t[0]!.toUpperCase() + t.slice(1) : t;
}

/** "na Meta" / "no Google" / "no Regem" / "no RegemCast". */
export function naPlataforma(a: Autorizador | null): string {
  return a === 'meta' ? 'na Meta' : a === 'google' ? 'no Google' : a === 'regem' ? 'no Regem' : a === 'regemcast' ? 'no RegemCast' : 'na plataforma';
}

/** "da Meta" / "do Google" / "do Regem" / "do RegemCast". */
export function daPlataforma(a: Autorizador | null): string {
  return a === 'meta' ? 'da Meta' : a === 'google' ? 'do Google' : a === 'regem' ? 'do Regem' : a === 'regemcast' ? 'do RegemCast' : 'da plataforma';
}

/** Só endereço http(s) absoluto: a URL vem da nossa API, mas nada de `javascript:` por engano. */
export function enderecoSeguro(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

/** O que o Liame muda numa plataforma de anúncio com a escrita ligada (A4 · X8 e A5 · Y3), sempre depois da aprovação. */
const MUDA_COM_APROVACAO = 'só com a aprovação de uma pessoa, muda a verba diária, pausa e retoma';

/**
 * A linha do botão do Google no diálogo de conectar: o que a autorização (uma só, para o Google Ads e o Analytics)
 * deixa o Liame fazer. `mudaAnuncios`: as plataformas com a escrita ligada (`ads_write` da lista de conexões).
 * `comPerfil`: o perfil da empresa no Google ligado para a empresa (P17, parte B): a mesma autorização vale para os três.
 * `comSearchConsole`: o Search Console ligado (P18, parte B): mais um na mesma autorização.
 */
export function descricaoDoGoogle(informaVendas: boolean, mudaAnuncios: readonly string[] = [], comPerfil = false, comSearchConsole = false): string {
  const muda = mudaAnuncios.includes('google_ads');
  const quantos = 2 + (comPerfil ? 1 : 0) + (comSearchConsole ? 1 : 0);
  const comeco = `Uma autorização só para os ${quantos === 4 ? 'quatro' : quantos === 3 ? 'três' : 'dois'}.`;
  if (muda && informaVendas) return `${comeco} Leitura, a permissão de informar as vendas confirmadas e, no Google Ads, as mudanças que você aprovar.`;
  if (muda) return `${comeco} Leitura e, no Google Ads, as mudanças que você aprovar.`;
  if (informaVendas) return `${comeco} Leitura, e a permissão de informar as vendas confirmadas.`;
  return quantos > 2 ? `${comeco} O Liame só lê.` : `${comeco} Somente leitura.`;
}

/**
 * O que o cartão de uma autorização do Google diz das duas permissões de sempre, pelo que o Google CONCEDEU (`scopes`).
 * Na tela de permissões do Google a pessoa desmarca o que não quer: a autorização só do perfil ou só do Search Console
 * não tem o Google Ads nem o Analytics (ERR-158). Sem nenhuma permissão guardada (autorização antiga), a frase de sempre.
 */
export function sobreAAutorizacaoDoGoogle(scopes: readonly string[]): string {
  const ads = scopes.includes(GOOGLE_ADS_SCOPE);
  const analytics = scopes.includes(GOOGLE_ANALYTICS_SCOPE);
  if (!scopes.length || (ads && analytics)) return 'Google Ads e Google Analytics numa autorização só, sem prazo de validade.';
  if (ads) return 'Google Ads, sem prazo de validade. Não inclui o Google Analytics.';
  if (analytics) return 'Google Analytics, sem prazo de validade. Não inclui o Google Ads.';
  return 'Sem prazo de validade. Não inclui o Google Ads nem o Google Analytics.';
}

/** O título do botão do Google no diálogo de conectar. */
export function tituloDoGoogle(comPerfil: boolean, comSearchConsole = false): string {
  if (comPerfil && comSearchConsole) return 'Google Ads, Google Analytics, Perfil da empresa e Search Console';
  if (comSearchConsole) return 'Google Ads, Google Analytics e Search Console';
  return comPerfil ? 'Google Ads, Google Analytics e Perfil da empresa' : 'Google Ads e Google Analytics';
}

/**
 * O que a pessoa lê antes de ir autorizar: o que o Liame faz em cada plataforma com a autorização que ela vai dar.
 * `informaVendas`: a marca tem "vendas informadas ao Google" ligado, e a autorização do Google pede essa permissão.
 * `mudaAnuncios`: as plataformas em que mudar campanhas está ligado para a empresa; sem nenhuma, o Liame só lê.
 */
export function notaDeConectar(comRegem: boolean, informaVendas: boolean, mudaAnuncios: readonly string[] = [], comPosts = false): string {
  const ida = 'Você vai para a página da plataforma, confirma lá e volta para cá.';
  const regem = comRegem ? ' No Regem, a única escrita possível é o cupom de campanha, sempre com aprovação.' : '';
  const [naMeta, noGoogle] = [mudaAnuncios.includes('meta_ads'), mudaAnuncios.includes('google_ads')];
  // Com os posts ligados (P19, parte B): na Meta, o Liame também publica, só o post que uma pessoa aprova.
  if (comPosts && !naMeta && !noGoogle && !informaVendas) {
    return `${ida} Na Meta, o Liame lê os anúncios e só publica o post que uma pessoa aprova; no Google, só lê.${regem}`;
  }
  if (naMeta || noGoogle || comPosts) {
    // Com a escrita ligada em alguma plataforma, a nota diz o que o Liame faz em cada uma, e o que nunca faz.
    const posts = comPosts ? ' Publica só o post que uma pessoa aprova.' : '';
    const meta = naMeta ? `Na Meta, o Liame lê e, ${MUDA_COM_APROVACAO} campanhas, conjuntos e anúncios.${posts}` : `Na Meta, o Liame ${comPosts ? 'lê os anúncios e só publica o post que uma pessoa aprova' : 'só lê'}.`;
    const vendas = informaVendas ? ', informa as vendas confirmadas no caixa (para a conversão que você escolher)' : '';
    const google = noGoogle
      ? `No Google, lê${vendas} e, ${MUDA_COM_APROVACAO} campanhas.`
      : informaVendas
        ? 'No Google, lê e informa as vendas confirmadas no caixa, para a conversão que você escolher.'
        : 'No Google, o Liame só lê.';
    return `${ida} ${meta} ${google} Não cria nem apaga campanha, e nada muda sem essa aprovação.${regem}`;
  }
  if (informaVendas) {
    return `${ida} Na Meta, o Liame só lê. No Google, lê e informa as vendas confirmadas no caixa, para a conversão que você escolher. Não cria, não muda e não gasta nada.${regem}`;
  }
  return comRegem ? `${ida} Na Meta e no Google, o Liame só lê: não cria, não muda e não gasta nada.${regem}` : `${ida} O Liame só lê: não cria, não muda e não gasta nada.`;
}

/** Id como a plataforma mostra: o Google Ads usa 444-555-6667. */
export function idDaConta(provider: string, externalId: string): string {
  if (provider === 'google_ads' && /^\d{10}$/.test(externalId)) return `${externalId.slice(0, 3)}-${externalId.slice(3, 6)}-${externalId.slice(6)}`;
  return externalId;
}

// ------------------------------------------------------------------ volta da autorização

export type ErroDaVolta = 'autorizacao_invalida' | 'autorizacao_expirada' | 'recusada_na_plataforma' | 'outro';
export type Volta = { conexao: string | null; erro: ErroDaVolta | null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ERROS: ErroDaVolta[] = ['autorizacao_invalida', 'autorizacao_expirada', 'recusada_na_plataforma'];

/** Lê `?conexao=<id>` e `?erro=<código>` da volta do OAuth; id fora do formato é ignorado. */
export function lerVolta(params: { get(nome: string): string | null }): Volta {
  const id = params.get('conexao');
  const erro = params.get('erro');
  return {
    conexao: id && UUID.test(id) ? id.toLowerCase() : null,
    erro: erro ? (ERROS.includes(erro as ErroDaVolta) ? (erro as ErroDaVolta) : 'outro') : null,
  };
}

/** Conexão ainda sendo conferida pelo worker (troca do código e descoberta das contas). */
export function emConferencia(c: Pick<ConnectionResponse, 'status'>): boolean {
  return c.status === 'recebida' || c.status === 'processando';
}

/** Contas descobertas que ainda não estão ligadas a nenhuma marca da empresa. */
export function naoLigadas(c: Pick<ConnectionResponse, 'discovered'>): DiscoveredAccount[] {
  return c.discovered.filter((d) => !d.linked);
}

/** Conta já ligada na empresa (de `GET /v1/connections`), para saber se a autorização nova a reconecta. */
export type ContaExistente = Pick<ConnectedAccountResponse, 'provider' | 'external_id' | 'status' | 'connection_id' | 'disconnected_at'> & {
  /** Quando vence a autorização que hoje lê esta conta (Google em fase de teste); ausente ou nulo = não vence. */
  vence_em?: string | null;
  /** A autorização que hoje lê esta conta inclui a permissão de informar vendas ao Google; ausente = não se sabe. */
  informa_vendas?: boolean;
  /** Meta: a autorização que hoje lê esta conta foi pela configuração de escrita (gerenciar anúncios); ausente = não se sabe. */
  escreve?: boolean;
  /**
   * A Página ou o Instagram: a autorização que hoje o alcança tem a permissão de publicar nele (P19, parte B); ausente =
   * não se sabe (a autorização sem as permissões lidas, ERR-179).
   */
  publica?: boolean;
  /**
   * A Página ou o Instagram: a autorização que hoje o alcança tem as permissões dos comentários dele (A6, Z11); ausente
   * = não se sabe.
   */
  comenta?: boolean;
  /**
   * A Página ou o Instagram: a autorização que hoje o alcança tem as permissões das mensagens dele (o Messenger e o
   * Direct; A6, Z12 e Z14); ausente = não se sabe.
   */
  mensagens?: boolean;
};

/** A permissão de publicar no canal, pela autorização; nula quando a autorização não diz (permissões não lidas). */
function publicaPelaAutorizacao(provider: string, scopes: readonly string[] | undefined): boolean | null {
  if (!scopes?.length || (provider !== 'facebook_page' && provider !== 'instagram')) return null;
  return scopes.includes(provider === 'facebook_page' ? META_PAGE_PUBLISH_SCOPE : META_INSTAGRAM_PUBLISH_SCOPE);
}

/**
 * As permissões dos comentários do canal (A6, Z11; D-A6-91), pela autorização: no Instagram, ler, responder e ocultar;
 * na Página, ler e responder e ocultar (as duas). Nula quando a autorização não diz (permissões não lidas).
 */
export function comentaPelaAutorizacao(provider: string, scopes: readonly string[] | undefined): boolean | null {
  if (!scopes?.length || (provider !== 'facebook_page' && provider !== 'instagram')) return null;
  return (provider === 'facebook_page' ? META_PAGE_COMMENTS_SCOPES : META_INSTAGRAM_COMMENTS_SCOPES).every((s) => scopes.includes(s));
}

/**
 * As permissões das mensagens do canal (A6, Z12 e Z14), pela autorização: no Instagram, o Direct; na Página, o Messenger.
 * Nula quando a autorização não diz (permissões não lidas).
 */
export function mensagensPelaAutorizacao(provider: string, scopes: readonly string[] | undefined): boolean | null {
  if (!scopes?.length || (provider !== 'facebook_page' && provider !== 'instagram')) return null;
  return (provider === 'facebook_page' ? META_PAGE_MESSAGES_SCOPES : META_INSTAGRAM_MESSAGES_SCOPES).every((s) => scopes.includes(s));
}

/** Meta: a autorização foi pela configuração do login que também pede para gerenciar anúncios (`requested_access`). */
export function autorizaEscrita(c: Partial<Pick<ConnectionResponse, 'provider' | 'requested_access'>>): boolean {
  return c.provider === 'meta' && c.requested_access === 'escrita';
}

/**
 * As contas já ligadas, cada uma com o vencimento, a permissão de informar vendas e, na Meta, a escrita da autorização
 * que a lê hoje e, na Página e no Instagram, a permissão de publicar nele. A resposta de antes de 16/10/2026 não traz
 * `requested_access`: aí a escrita fica sem se saber. `escritaNaMeta`: mudar campanhas na Meta está ligado para a empresa
 * (`ads_write`); desligado, a escrita fica sem se saber, e a autorização de escrita não oferece a conta só por ela (a
 * empresa com os posts também autoriza pela de escrita, D-A6-63, e o Liame não muda campanha dela).
 */
export function contasExistentes(
  conexoes: (Pick<ConnectionResponse, 'accounts' | 'refresh_expires_at'> & Partial<Pick<ConnectionResponse, 'scopes' | 'provider' | 'requested_access'>>)[],
  { escritaNaMeta = true }: { escritaNaMeta?: boolean } = {},
): ContaExistente[] {
  return conexoes.flatMap((c) =>
    c.accounts.map((a) => {
      const publica = publicaPelaAutorizacao(a.provider, c.scopes);
      const comenta = comentaPelaAutorizacao(a.provider, c.scopes);
      const mensagens = mensagensPelaAutorizacao(a.provider, c.scopes);
      return {
        ...a,
        vence_em: c.refresh_expires_at ?? null,
        ...(c.scopes ? { informa_vendas: c.scopes.includes(ESCOPO_DE_INFORMAR_VENDAS) } : {}),
        ...(c.provider === 'meta' && c.requested_access !== undefined && escritaNaMeta ? { escreve: autorizaEscrita(c) } : {}),
        ...(publica !== null ? { publica } : {}),
        ...(comenta !== null ? { comenta } : {}),
        ...(mensagens !== null ? { mensagens } : {}),
      };
    }),
  );
}

/**
 * `renovar`: a autorização de hoje vence antes; `permissao`: esta inclui informar vendas ao Google e a de hoje não;
 * `escrita`: esta é a de escrita da Meta e a de hoje é a de leitura (ERR-138); `token`: a conta do RegemCast passa para o
 * token novo que a distribuição registrou; `publicar`: a Página ou o Instagram que a autorização de hoje não deixa mais
 * publicar, e esta deixa (P19, parte B; V50); `comentarios`: a Página ou o Instagram que a autorização de hoje não deixa
 * ler e responder os comentários, e esta deixa (A6, Z11; V50, ERR-178); `mensagens`: o mesmo com o Direct e o Messenger
 * (A6, Z12 e Z14; ERR-178, reincidência de 13/11/2026).
 */
export type Escolhivel = {
  conta: DiscoveredAccount;
  reconectar: boolean;
  renovar?: boolean;
  permissao?: boolean;
  escrita?: boolean;
  token?: boolean;
  publicar?: boolean;
  comentarios?: boolean;
  mensagens?: boolean;
};

/**
 * O que a pessoa pode ligar com esta autorização: as contas novas e as que estão ligadas por outra
 * autorização que a plataforma recusou ("Desconectada"): ligar de novo passa a conta para a credencial
 * nova (a API faz isso quando a marca é a mesma). Também as que são lidas por outra autorização que VENCE
 * antes desta (Google em fase de teste): é assim que "conectar de novo antes" renova a leitura sem ela
 * parar (ERR-052). E as contas do Google lidas por outra autorização SEM a permissão de informar vendas, quando esta
 * a inclui: é assim que "autorizar o Google de novo" faz a conta poder informar (A5, Y1; no servidor, a autorização
 * nova assume a conta). Na Meta, o mesmo com a escrita: a conta lida pela autorização de leitura entra na escolha da
 * autorização de escrita, e é assim que "conectar a Meta de novo" deixa o Liame mudar verba, pausar e retomar
 * (ERR-138). As outras já ligadas ficam travadas.
 */
export function escolhiveis(
  c: Pick<ConnectionResponse, 'id' | 'discovered'> & Partial<Pick<ConnectionResponse, 'refresh_expires_at' | 'scopes' | 'provider' | 'requested_access'>>,
  existentes: ContaExistente[],
): Escolhivel[] {
  const ganhamPermissao = new Set(
    c.scopes?.includes(ESCOPO_DE_INFORMAR_VENDAS)
      ? existentes
          .filter((e) => e.disconnected_at === null && e.connection_id !== c.id && (e.provider === 'google_ads' || e.provider === 'ga4') && e.informa_vendas === false)
          .map((e) => `${e.provider}:${e.external_id}`)
      : [],
  );
  const ganhamEscrita = new Set(
    autorizaEscrita(c)
      ? existentes
          .filter((e) => e.disconnected_at === null && e.connection_id !== c.id && e.provider === 'meta_ads' && e.escreve === false)
          .map((e) => `${e.provider}:${e.external_id}`)
      : [],
  );
  // A Página e o Instagram ligados por uma autorização que não deixa mais publicar neles, quando esta deixa: ligar aqui
  // passa o canal para esta autorização, e os posts voltam a sair nele (P19, parte B; V50).
  const ganhamPublicar = new Set(
    existentes
      .filter((e) => e.disconnected_at === null && e.connection_id !== c.id && e.publica === false && publicaPelaAutorizacao(e.provider, c.scopes) === true)
      .map((e) => `${e.provider}:${e.external_id}`),
  );
  // O mesmo com os comentários (A6, Z11): a Página e o Instagram ligados por uma autorização sem as permissões deles,
  // quando esta as tem. Ligar aqui passa o canal para esta autorização, e a leitura e as respostas usam a credencial nova
  // (sem isso, a autorização nova chegava com "0 contas", como na ERR-178).
  const ganhamComentarios = new Set(
    existentes
      .filter((e) => e.disconnected_at === null && e.connection_id !== c.id && e.comenta === false && comentaPelaAutorizacao(e.provider, c.scopes) === true)
      .map((e) => `${e.provider}:${e.external_id}`),
  );
  // O mesmo com as mensagens (A6, Z12 e Z14): o Direct e o Messenger leem e respondem com a credencial da autorização a que
  // a conta está ligada. Sem isso, a autorização nova com as permissões delas ficava parada em "aguardando escolha", sem
  // "Escolher contas" (ERR-178, reincidência de 13/11/2026).
  const ganhamMensagens = new Set(
    existentes
      .filter((e) => e.disconnected_at === null && e.connection_id !== c.id && e.mensagens === false && mensagensPelaAutorizacao(e.provider, c.scopes) === true)
      .map((e) => `${e.provider}:${e.external_id}`),
  );
  const fimDesta = c.refresh_expires_at ? new Date(c.refresh_expires_at).getTime() : Number.POSITIVE_INFINITY;
  const renovaveis = new Set(
    existentes
      .filter((e) => e.disconnected_at === null && e.connection_id !== c.id && !!e.vence_em && new Date(e.vence_em).getTime() < fimDesta)
      .map((e) => `${e.provider}:${e.external_id}`),
  );
  const recusadas = new Set(
    existentes
      .filter((e) => e.disconnected_at === null && e.status === 'desconectada' && e.connection_id !== c.id)
      .map((e) => `${e.provider}:${e.external_id}`),
  );
  // Loja do Regem ligada por OUTRA autorização: esta troca o token dela (o antigo parou de valer no Regem
  // quando o novo nasceu), então ela entra de novo na escolha, como reconexão. A conta do RegemCast também: o token
  // novo vem da distribuição (outras permissões, como as da rotina do CRM), e ligar aqui passa a conta para ele; a
  // autorização antiga, sem conta, é encerrada e o token dela revogado no RegemCast (`ligarContas`). Achado ao varrer
  // os casos do ERR-138.
  const trocaDeToken = new Set(
    existentes
      .filter((e) => e.disconnected_at === null && (e.provider === 'regem' || e.provider === 'regemcast') && e.connection_id !== c.id)
      .map((e) => `${e.provider}:${e.external_id}`),
  );
  return c.discovered.flatMap((d): Escolhivel[] => {
    // A Página ou o Instagram que esta autorização não deixa publicar (a permissão foi tirada na Meta) fica fora: ligar
    // por ela não faria o post sair (P19, parte B). A permissão que não se sabe não tira nada.
    if (publicaPelaAutorizacao(d.provider, c.scopes) === false) return [];
    if (!d.linked) return [{ conta: d, reconectar: false }];
    const k = `${d.provider}:${d.external_id}`;
    if (d.provider === 'regemcast' && trocaDeToken.has(k)) return [{ conta: d, reconectar: true, token: true }];
    if (recusadas.has(k) || trocaDeToken.has(k)) return [{ conta: d, reconectar: true }];
    if (renovaveis.has(k)) return [{ conta: d, reconectar: true, renovar: true, ...(ganhamPermissao.has(k) ? { permissao: true } : {}) }];
    if (ganhamEscrita.has(k)) return [{ conta: d, reconectar: true, escrita: true }];
    // O canal que ganha publicar, os comentários ou as mensagens: cada ganho marcado (a troca vale para todos de uma vez).
    const publicar = ganhamPublicar.has(k);
    const comentarios = ganhamComentarios.has(k);
    const mensagens = ganhamMensagens.has(k);
    if (publicar || comentarios || mensagens) {
      return [{ conta: d, reconectar: true, ...(publicar ? { publicar: true } : {}), ...(comentarios ? { comentarios: true } : {}), ...(mensagens ? { mensagens: true } : {}) }];
    }
    return ganhamPermissao.has(k) ? [{ conta: d, reconectar: true, permissao: true }] : [];
  });
}

export type Faixa =
  | { tipo: 'escolher'; titulo: string; texto: string; botao?: string }
  | { tipo: 'conferindo'; titulo: string; texto: string }
  | { tipo: 'demorando'; titulo: string; texto: string }
  | { tipo: 'erro'; titulo: string; texto: string; autorizador: Autorizador | null };

/** Texto da falha de uma conexão pelo código que a API guarda (`error_code`) ou devolve na volta. */
export function erroDaConexao(codigo: string | null, a: Autorizador | null): { titulo: string; texto: string } {
  switch (codigo) {
    case 'recusada_na_plataforma':
      return { titulo: `${artigo(a)} não autorizou a conexão.`, texto: 'A autorização foi recusada ou fechada antes do fim. Nada foi ligado.' };
    case 'autorizacao_expirada':
      return { titulo: 'A autorização demorou demais.', texto: `A volta ${daPlataforma(a)} chegou depois de 10 minutos. Nada foi ligado: conecte de novo.` };
    case 'autorizacao_invalida':
      return { titulo: 'Não reconhecemos essa autorização.', texto: 'O link de volta já foi usado, é de outra pessoa ou venceu. Nada foi ligado: conecte de novo.' };
    case 'troca_recusada':
    case 'credencial_recusada':
      return { titulo: `${artigo(a)} recusou a autorização.`, texto: 'A plataforma não aceitou a autorização. Nada foi ligado: conecte de novo.' };
    case 'sem_permissao':
      return {
        titulo: `Faltou permissão ${naPlataforma(a)}.`,
        texto: a === 'regem' ? 'A autorização não deu acesso às lojas. Conecte de novo.' : 'A autorização não deu acesso às contas. Conecte de novo e aceite as permissões pedidas.',
      };
    case 'plataforma_indisponivel':
      return { titulo: `${artigo(a)} não respondeu.`, texto: 'Tentamos algumas vezes e a plataforma não respondeu. Tente de novo em instantes.' };
    case 'emissor_invalido':
      // A volta da autorização por clique trouxe outro emissor (RFC 9207): descartada antes da troca.
      return { titulo: `A volta não veio ${daPlataforma(a)}.`, texto: 'Por segurança, a autorização foi descartada antes de valer. Nada foi ligado: conecte de novo.' };
    default:
      return { titulo: 'Não deu para concluir a conexão.', texto: 'Algo falhou ao buscar as contas. Tente de novo; se continuar, fale com o suporte.' };
  }
}

/**
 * A faixa do topo depois da volta da plataforma (protótipo: escolher, conferindo, recusada), a partir
 * dos parâmetros da URL e da conexão lida da API (nula enquanto não chegou ou se não existe).
 */
export function faixaDaVolta(
  volta: Volta,
  conexao: ConnectionResponse | null,
  marca: string,
  { esgotou = false, existentes = [] }: { esgotou?: boolean; existentes?: ContaExistente[] } = {},
): Faixa | null {
  const a = conexao ? autorizadorDa(conexao.provider) : null;
  if (volta.erro) {
    const codigo = volta.erro === 'outro' ? null : volta.erro;
    return { tipo: 'erro', autorizador: a, ...erroDaConexao(codigo, a) };
  }
  if (!conexao) return null;
  if (conexao.status === 'expirada') return { tipo: 'erro', autorizador: a, ...erroDaConexao('autorizacao_expirada', a) };
  if (conexao.status === 'erro') return { tipo: 'erro', autorizador: a, ...erroDaConexao(conexao.error_code, a) };
  if (emConferencia(conexao)) {
    if (esgotou) {
      return {
        tipo: 'demorando',
        titulo: `Ainda conferindo a autorização com ${artigo(a, false)}.`,
        texto: `Está levando mais que o normal. As ${a === 'regem' ? 'lojas' : 'contas'} aparecem aqui assim que a conferência terminar.`,
      };
    }
    return {
      tipo: 'conferindo',
      titulo: `Conferindo a autorização com ${artigo(a, false)}…`,
      texto: `Estamos buscando as ${a === 'regem' ? 'lojas' : 'contas'} que você liberou. Leva alguns segundos; pode continuar usando o Liame.`,
    };
  }
  if (escolhiveis(conexao, existentes).length && (conexao.status === 'aguardando_escolha' || conexao.status === 'ativa')) {
    // Só a troca para a autorização de escrita da Meta (ERR-138): a conta já é lida; falta confirmar que ela passa.
    const opcoes = escolhiveis(conexao, existentes);
    if (opcoes.every((o) => o.escrita)) {
      const uma = opcoes.length === 1;
      return {
        tipo: 'escolher',
        titulo: 'A Meta autorizou o Liame a mudar os anúncios.',
        texto: `Confirme ${uma ? 'a conta' : 'as contas'} para o Liame passar a usar esta autorização. Ele muda a verba diária, pausa e retoma campanhas só com a aprovação de uma pessoa. A leitura segue sem parar.`,
      };
    }
    // Só a Página e o Instagram que voltam a poder publicar (P19, parte B): falta confirmar que eles passam.
    if (opcoes.every((o) => o.publicar)) {
      return {
        tipo: 'escolher',
        titulo: 'A Meta autorizou o Liame a publicar de novo.',
        texto: `Confirme ${opcoes.length === 1 ? (opcoes[0]!.conta.provider === 'instagram' ? 'o Instagram' : 'a Página') : 'a Página e o Instagram'} para os posts aprovados da marca voltarem a sair ${opcoes.length === 1 ? (opcoes[0]!.conta.provider === 'instagram' ? 'nele' : 'nela') : 'neles'}.`,
      };
    }
    // Só a Página e o Instagram que ganham os comentários (A6, Z11) ou as mensagens (Z12 e Z14): falta confirmar que eles
    // passam a esta autorização.
    if (opcoes.every((o) => o.comentarios || o.mensagens)) {
      const uma = opcoes.length === 1;
      const canal = uma ? (opcoes[0]!.conta.provider === 'instagram' ? 'o Instagram' : 'a Página') : 'a Página e o Instagram';
      const conversas = uma ? (opcoes[0]!.conta.provider === 'instagram' ? 'o Direct' : 'o Messenger') : 'o Direct e o Messenger';
      const comentarios = opcoes.some((o) => o.comentarios);
      const mensagens = opcoes.some((o) => o.mensagens);
      if (!mensagens) {
        return {
          tipo: 'escolher',
          titulo: 'A Meta autorizou o Liame a ler e responder os comentários.',
          texto: `Confirme ${canal} para a leitura e as respostas dos comentários passarem a usar esta autorização.`,
        };
      }
      return {
        tipo: 'escolher',
        titulo: comentarios ? 'A Meta autorizou o Liame a ler e responder os comentários e as mensagens.' : 'A Meta autorizou o Liame a ler e responder as mensagens.',
        texto: comentarios
          ? `Confirme ${canal} para os comentários e ${conversas} passarem a usar esta autorização.`
          : `Confirme ${canal} para ${conversas} ${uma ? 'passar' : 'passarem'} a usar esta autorização.`,
      };
    }
    if (a === 'regem') {
      const n = escolhiveis(conexao, existentes).length;
      return {
        tipo: 'escolher',
        titulo: `O Regem autorizou ${n === 1 ? '1 loja' : `${n} lojas`}.`,
        texto: `${n === 1 ? 'Ligue a loja' : 'Ligue cada uma'} a uma loja do Liame. A primeira leitura traz os pedidos dos últimos 90 dias.`,
        botao: 'Ligar lojas',
      };
    }
    // A loja do perfil (P17, parte B) e o site do Search Console (P18, parte B) contam à parte: "Encontramos 4 contas e
    // 2 lojas do perfil", "Encontramos 4 contas e 2 sites no Search Console".
    // A Página e o Instagram (P19, parte B) também: "Encontramos 2 contas, 2 Páginas e 1 Instagram".
    const lojas = conexao.discovered.filter((d) => d.provider === 'google_business').length;
    const sites = conexao.discovered.filter((d) => d.provider === 'search_console').length;
    const paginas = conexao.discovered.filter((d) => d.provider === 'facebook_page').length;
    const instagrams = conexao.discovered.filter((d) => d.provider === 'instagram').length;
    const total = conexao.discovered.length - lojas - sites - paginas - instagrams;
    const outras = lojas + sites + paginas + instagrams;
    const partes = [
      total || !outras ? `${total} ${total === 1 ? 'conta' : 'contas'}` : '',
      lojas ? `${lojas} ${lojas === 1 ? 'loja do perfil' : 'lojas do perfil'}` : '',
      sites ? `${sites} ${sites === 1 ? 'site' : 'sites'} no Search Console` : '',
      paginas ? `${paginas} ${paginas === 1 ? 'Página' : 'Páginas'}` : '',
      instagrams ? `${instagrams} Instagram` : '',
    ].filter(Boolean);
    const posts = paginas || instagrams ? ': os posts aprovados da marca saem na Página e no Instagram que você ligar' : '';
    return {
      tipo: 'escolher',
      titulo: `${artigo(a)} autorizou. Encontramos ${listaEmPalavras(partes)}.`,
      texto: `${resumoDaDescoberta(conexao.discovered)}. Escolha quais ligar à marca ${marca}${posts}.`,
    };
  }
  return null;
}

/** "2 do Google Ads e 2 propriedades do GA4" / "3 contas de anúncio da Meta" / "…e 2 lojas do perfil da empresa". */
export function resumoDaDescoberta(d: DiscoveredAccount[]): string {
  const n = (p: string) => d.filter((x) => x.provider === p).length;
  const partes: string[] = [];
  const meta = n('meta_ads');
  const ads = n('google_ads');
  const ga4 = n('ga4');
  const lojas = n('google_business');
  const sites = n('search_console');
  const paginas = n('facebook_page');
  const instagrams = n('instagram');
  if (meta) partes.push(`${meta} ${meta === 1 ? 'conta de anúncio' : 'contas de anúncio'}${paginas || instagrams ? '' : ' da Meta'}`);
  if (ads) partes.push(`${ads} do Google Ads`);
  if (ga4) partes.push(`${ga4} ${ga4 === 1 ? 'propriedade' : 'propriedades'} do GA4`);
  if (lojas) partes.push(`${lojas} ${lojas === 1 ? 'loja' : 'lojas'} do perfil da empresa`);
  if (sites) partes.push(`${sites} ${sites === 1 ? 'site' : 'sites'} do Search Console`);
  if (paginas) partes.push(`${paginas} ${paginas === 1 ? 'Página' : 'Páginas'} do Facebook`);
  if (instagrams) partes.push(`${instagrams} Instagram`);
  const outras = d.length - meta - ads - ga4 - lojas - sites - paginas - instagrams;
  if (outras) partes.push(`${outras} de outra plataforma`);
  if (!partes.length) return 'Nenhuma conta';
  return listaEmPalavras(partes);
}

/** "a", "a e b", "a, b e c". */
export function listaEmPalavras(partes: string[]): string {
  return partes.length <= 1 ? (partes[0] ?? '') : `${partes.slice(0, -1).join(', ')} e ${partes.at(-1)}`;
}

const TITULO_DO_GRUPO: Record<string, string> = {
  meta_ads: 'Meta Ads',
  google_ads: 'Google Ads',
  ga4: 'Google Analytics (GA4)',
  regem: 'Lojas do Regem',
  regemcast: 'RegemCast',
  google_business: 'Perfil da empresa no Google',
  search_console: 'Sites no Search Console',
  facebook_page: 'Páginas do Facebook',
  instagram: 'Instagram',
};

/**
 * As descobertas agrupadas por plataforma, na ordem Meta, a Página e o Instagram (P19, parte B), Google Ads, GA4, as lojas
 * do perfil e os sites do Search Console.
 */
export function gruposDaEscolha(d: DiscoveredAccount[]): { provider: string; titulo: string; contas: DiscoveredAccount[] }[] {
  const ordem = ['meta_ads', 'facebook_page', 'instagram', 'google_ads', 'ga4', 'google_business', 'search_console'];
  const provedores = [...new Set(d.map((x) => x.provider))].sort((x, y) => {
    const ix = ordem.indexOf(x);
    const iy = ordem.indexOf(y);
    return (ix < 0 ? 99 : ix) - (iy < 0 ? 99 : iy) || x.localeCompare(y);
  });
  return provedores.map((p) => ({
    provider: p,
    titulo: TITULO_DO_GRUPO[p] ?? p,
    contas: d.filter((x) => x.provider === p).sort((x, y) => x.name.localeCompare(y.name, 'pt-BR')),
  }));
}

/**
 * Rótulo do botão da escolha: "Ligar 2 contas" ou, sem nenhuma marcada, "Escolha ao menos uma". `lojas`: das marcadas,
 * quantas são lojas do perfil ("Ligar 2 contas e 1 loja", P17 parte B); `sites`, quantas são sites do Search Console
 * ("Ligar 2 contas e 1 site", "Ligar 2 contas, 1 loja e 1 site", P18 parte B); `paginas` e `instagrams`, as Páginas e os
 * Instagram ("Ligar 1 Página e 1 Instagram", P19 parte B).
 */
export function botaoLigar(n: number, lojas = 0, sites = 0, paginas = 0, instagrams = 0): string {
  if (!n) return 'Escolha ao menos uma';
  const contas = n - lojas - sites - paginas - instagrams;
  const partes = [
    contas ? `${contas} ${contas === 1 ? 'conta' : 'contas'}` : '',
    lojas ? `${lojas} ${lojas === 1 ? 'loja' : 'lojas'}` : '',
    sites ? `${sites} ${sites === 1 ? 'site' : 'sites'}` : '',
    paginas ? `${paginas} ${paginas === 1 ? 'Página' : 'Páginas'}` : '',
    instagrams ? `${instagrams} Instagram` : '',
  ].filter(Boolean);
  return `Ligar ${listaEmPalavras(partes)}`;
}

// ------------------------------------------------------------------ contas ligadas

export type Tom = 'ok' | 'atencao' | 'perigo' | 'espera' | 'lendo';
export type SituacaoConta = {
  rotulo: string;
  tom: Tom;
  motivo: string | null;
  /** Entra no filtro "Precisam de você" (a pessoa precisa agir). */
  precisaDeVoce: boolean;
  /** A plataforma recusou: a ação da linha é conectar de novo. */
  reconectar: boolean;
  ultimaLeituraEm: string | null;
};

/** Situação da conta como a tabela mostra: status da conta primeiro, depois o frescor dos números. */
export function situacaoDaConta(c: AccountFreshness): SituacaoConta {
  const metricas = c.datasets.find((x) => x.dataset === 'metricas') ?? c.datasets[0] ?? null;
  const ultimaLeituraEm = metricas?.last_success_at ?? null;
  if (c.status === 'desconectada') {
    return { rotulo: 'Desconectada', tom: 'perigo', motivo: c.status_reason ?? 'A plataforma recusou a autorização.', precisaDeVoce: true, reconectar: true, ultimaLeituraEm };
  }
  if (c.status === 'sem_permissao') {
    return { rotulo: 'Sem permissão', tom: 'atencao', motivo: c.status_reason ?? 'Falta permissão de leitura na plataforma.', precisaDeVoce: true, reconectar: false, ultimaLeituraEm };
  }
  if (c.status === 'erro') {
    return { rotulo: 'Leitura falhando', tom: 'atencao', motivo: c.status_reason ?? 'A última leitura falhou; tentamos de novo sozinhos.', precisaDeVoce: false, reconectar: false, ultimaLeituraEm };
  }
  switch (metricas?.freshness) {
    case 'fresh':
      return { rotulo: 'Em dia', tom: 'ok', motivo: null, precisaDeVoce: false, reconectar: false, ultimaLeituraEm };
    case 'delayed':
    case 'stale':
      return { rotulo: 'Atrasado', tom: 'atencao', motivo: null, precisaDeVoce: false, reconectar: false, ultimaLeituraEm };
    default:
      return { rotulo: 'Primeira leitura', tom: 'espera', motivo: 'A primeira leitura (90 dias) leva alguns minutos.', precisaDeVoce: false, reconectar: false, ultimaLeituraEm };
  }
}

/** "hoje, 06:12", "ontem, 06:20", "há 2 dias", a data, ou "nunca". */
export function ultimaLeitura(iso: string | null, agora: Date): string {
  if (!iso) return 'nunca';
  const dias = -diasAte(iso, agora);
  if (dias <= 1) return quandoComHora(iso, agora);
  if (dias < 30) return `há ${dias} dias`;
  return dia(iso, agora);
}

/**
 * Autorizações que a tela lista: as que valem (com contas ligadas ou esperando a escolha) e as que
 * falharam depois de já ter valido. Tentativa que nunca chegou a valer aparece só na faixa da volta.
 */
export function autorizacoesVisiveis(conexoes: ConnectionResponse[]): ConnectionResponse[] {
  return conexoes.filter((c) => {
    if (c.status === 'revogada' || c.status === 'expirada' || c.status === 'aguardando_autorizacao') return false;
    if (c.status === 'ativa' || c.status === 'aguardando_escolha') return true;
    return c.completed_at !== null || c.accounts.some((a) => a.disconnected_at === null);
  });
}

/** Primeiro nome de quem autorizou ("Autorizada por Rodrigo"), ou nulo quando a API não devolve o nome. */
export function quemAutorizou(c: Pick<ConnectionResponse, 'authorized_by'>): string | null {
  return c.authorized_by?.trim().split(/\s+/)[0] || null;
}

/** Contas ligadas (ainda não desligadas) de uma autorização. */
export function contasDaAutorizacao(c: ConnectionResponse): number {
  return c.accounts.filter((a) => a.disconnected_at === null).length;
}

/** "Vence em 29/09/2026 (app do Google em fase de teste)…", ou nulo quando a autorização não vence. */
export function vencimentoDaAutorizacao(c: Pick<ConnectionResponse, 'refresh_expires_at'>, agora: Date): { venceu: boolean; texto: string } | null {
  if (!c.refresh_expires_at) return null;
  const venceu = new Date(c.refresh_expires_at).getTime() <= agora.getTime();
  const data = dataCompleta(c.refresh_expires_at);
  return venceu
    ? { venceu, texto: `Venceu em ${data} (app do Google em fase de teste). Conecte de novo para a leitura voltar.` }
    : { venceu, texto: `Vence em ${data} (app do Google em fase de teste). Conecte de novo antes para a leitura não parar.` };
}

// ------------------------------------------------------------------ lojas do Regem (protótipo P2, aprovado em 29/09/2026)

/** O que o Liame pede ao Regem, na ordem do protótipo. `financeiro`: só sai com permissão financeira; `escrita`: fica desligado no Liame. */
const ESCOPOS_REGEM: { cod: string; rotulo: string; texto: string; financeiro?: boolean; escrita?: boolean }[] = [
  { cod: 'pedidos.ler', rotulo: 'Pedidos', texto: 'Pedidos confirmados e cancelados, com itens, canal, cupom usado e a origem do clique.' },
  { cod: 'custos.ler', rotulo: 'Custo dos itens', texto: 'Custo de cada item, para calcular a margem. Sem ele, a margem fica desconhecida, nunca zero.', financeiro: true },
  { cod: 'clientes.anonimizacao.ler', rotulo: 'Aviso de cliente anonimizado', texto: 'Quando o Regem anonimiza um cliente, o Liame apaga o identificador dele.' },
  { cod: 'cupons.ler', rotulo: 'Cupons', texto: 'Cupons da loja, com regra e validade.' },
  { cod: 'cupons.uso.ler', rotulo: 'Usos dos cupons', texto: 'Em qual pedido cada cupom foi usado, quando e com que valor.' },
  { cod: 'cupons.criar', rotulo: 'Criar cupom de campanha', texto: 'Criar e desativar cupom pelo Liame, sempre com aprovação. Fica desligado até a sua empresa ligar.', escrita: true },
];
/** Liberados que o protótipo não lista: aparecem só quando a loja libera. */
const ESCOPOS_EXTRAS: Record<string, { rotulo: string; texto: string }> = {
  'clientes.telefone.ler': {
    rotulo: 'Telefone do cliente, pseudonimizado',
    texto: 'O telefone vira um identificador pseudonimizado na chegada e não fica guardado; liga a conversa do anúncio ao pedido.',
  },
  // A6, Z12 (D-A6-107; Regem #907): o Direct do Liame desliga sozinho na conta que a Central do Regem atende.
  'atendimento.canais.ler': {
    rotulo: 'Canais da Central de atendimento',
    texto: 'Quais contas do Instagram e páginas do Facebook a Central do Regem atende, para o Liame não responder o Direct que o Regem já responde. Sem mensagens nem dados de cliente.',
  },
  // Plano de conteúdo, PC10 (D-PC-40 e D-PC-41; Regem PC11a): grava no Regem, opcional e desligada na página de lá; o texto
  // é o que o presidente lê no Regem.
  'marketing.resumo.enviar': {
    rotulo: 'Resumo do marketing para o Mister',
    texto: 'Mandar ao Regem o resumo do marketing: os números do plano de conteúdo, das postagens e das campanhas, as sugestões e os avisos. Sem dado de cliente.',
  },
  // P55 (D-PC-97 e D-PC-98): o pedido do próximo plano, feito por um presidente ao Mister; opcional e desligada lá.
  'marketing.plano.atender': {
    rotulo: 'Pedidos de plano pelo Mister',
    texto:
      'Buscar os pedidos de plano que um presidente faz ao Mister (o período, os formatos, o objetivo, o produto em destaque e o nome de quem pediu) e dizer se deu certo. Sem a conversa e sem dado de cliente.',
  },
};

export type EscopoDaLoja = { cod: string; rotulo: string; texto: string; estado: 'liberado' | 'nao_liberado' | 'desligado' };

/** A loja não libera o custo dos itens (sem ele, a margem fica desconhecida). */
export function semCusto(scopes: string[]): boolean {
  return !scopes.includes('custos.ler');
}

/**
 * A origem de uma autorização do Regem para os textos da tela: `clique` = a autorização por clique (Hub DMS, F3, parte
 * C), em que cada loja tem a própria ligação e o custo é uma opção que nasce desligada; senão, a origem da conexão
 * (`oauth`, a autorização de 01/10; `distribuicao`, o token emitido pela distribuição).
 */
export function origemDoRegem(c: Pick<ConnectionResponse, 'origin' | 'authorization_flow'>): string {
  return c.authorization_flow === 'clique' ? 'clique' : c.origin;
}

/**
 * Por que o custo não veio: o token da distribuição saiu sem ele; quem autorizou não tinha permissão financeira; ou, na
 * autorização por clique, ele não foi ligado (nasce desligado, e só quem vê valores em R$ no Regem pode ligar).
 */
export function motivoSemCusto(origem: string): string {
  if (origem === 'distribuicao') return 'O token desta loja foi emitido sem o custo dos itens.';
  if (origem === 'clique') return 'O custo dos itens não foi liberado nesta autorização. Para liberar, um presidente que vê valores em R$ no Regem autoriza de novo.';
  return 'Quem autorizou não tem permissão financeira no Regem. Para liberar, um presidente autoriza de novo.';
}

/** "O que o Liame recebe": cada escopo do protótipo com a situação dele, mais os liberados fora da lista. */
export function escoposDoRegem(scopes: string[], origem: string, escritaLigada = false): EscopoDaLoja[] {
  const lista: EscopoDaLoja[] = ESCOPOS_REGEM.map((e) => {
    if (!scopes.includes(e.cod)) return { cod: e.cod, rotulo: e.rotulo, texto: e.financeiro ? motivoSemCusto(origem) : e.texto, estado: 'nao_liberado' };
    // A escrita (criar cupom) só vale quando a empresa a tem ligada no Liame; a loja já ter liberado não basta.
    if (e.escrita && escritaLigada) return { cod: e.cod, rotulo: e.rotulo, texto: 'Criar cupom de campanha pelo Liame, sempre com aprovação de alguém da sua empresa.', estado: 'liberado' };
    return { cod: e.cod, rotulo: e.rotulo, texto: e.texto, estado: e.escrita ? 'desligado' : 'liberado' };
  });
  const conhecidos = new Set(ESCOPOS_REGEM.map((e) => e.cod));
  for (const cod of scopes) {
    if (conhecidos.has(cod)) continue;
    const extra = ESCOPOS_EXTRAS[cod];
    lista.push({ cod, rotulo: extra?.rotulo ?? cod, texto: extra?.texto ?? 'Liberado pela loja no Regem.', estado: 'liberado' });
  }
  return lista;
}

/** Os pedidos chegam a cada 15 minutos: atraso só depois de 2 horas sem leitura (o mesmo limite da Atenção, F9). */
const PEDIDOS_ATRASADOS_MS = 2 * 3_600_000;

/** Situação da loja do Regem na tabela: a conexão primeiro, depois a leitura dos pedidos e o que a loja libera. */
export function situacaoDaLoja(c: AccountFreshness, loja: { scopes: string[]; origem: string }, agora: Date): SituacaoConta {
  const pedidos = c.datasets.find((x) => x.dataset === 'pedidos') ?? null;
  const ultimaLeituraEm = pedidos?.last_success_at ?? null;
  if (c.status === 'desconectada') {
    return { rotulo: 'Desconectada', tom: 'perigo', motivo: c.status_reason ?? 'A autorização foi revogada no Regem — conecte de novo.', precisaDeVoce: true, reconectar: true, ultimaLeituraEm };
  }
  if (c.status === 'sem_permissao') {
    return { rotulo: 'Sem permissão', tom: 'atencao', motivo: c.status_reason ?? 'A loja não liberou a leitura dos pedidos.', precisaDeVoce: true, reconectar: false, ultimaLeituraEm };
  }
  if (c.status === 'erro') {
    return { rotulo: 'Leitura falhando', tom: 'atencao', motivo: c.status_reason ?? 'A última leitura falhou; tentamos de novo sozinhos.', precisaDeVoce: false, reconectar: false, ultimaLeituraEm };
  }
  if (!ultimaLeituraEm) {
    return { rotulo: 'Primeira leitura', tom: 'lendo', motivo: 'Trazendo os pedidos dos últimos 90 dias. Leva alguns minutos.', precisaDeVoce: false, reconectar: false, ultimaLeituraEm };
  }
  if (agora.getTime() - new Date(ultimaLeituraEm).getTime() > PEDIDOS_ATRASADOS_MS) {
    return { rotulo: 'Pedidos atrasados', tom: 'atencao', motivo: null, precisaDeVoce: false, reconectar: false, ultimaLeituraEm };
  }
  if (semCusto(loja.scopes)) {
    const motivo =
      loja.origem === 'distribuicao'
        ? 'O token desta loja foi emitido sem o custo dos itens: a margem desta loja fica desconhecida.'
        : loja.origem === 'clique'
          ? 'O custo dos itens não foi liberado nesta autorização: a margem desta loja fica desconhecida.'
          : 'Quem autorizou não tem permissão financeira no Regem: a margem desta loja fica desconhecida.';
    return { rotulo: 'Sem custos', tom: 'atencao', motivo, precisaDeVoce: true, reconectar: false, ultimaLeituraEm };
  }
  return { rotulo: 'Pedidos em dia', tom: 'ok', motivo: null, precisaDeVoce: false, reconectar: false, ultimaLeituraEm };
}

/**
 * "Loja no Liame: Centro · token próprio da loja" (a linha de baixo do nome, na tabela). Na autorização por clique
 * (`origem` = `clique`), cada loja tem a própria ligação, não um token.
 */
export function subDaLoja(unitName: string | null, origem = 'oauth'): string {
  const credencial = origem === 'clique' ? 'ligação própria da loja' : 'token próprio da loja';
  return unitName ? `Loja no Liame: ${unitName} · ${credencial}` : `Sem loja no Liame · ${credencial}`;
}

/** `botao`: o que a faixa oferece quando dá para conectar o Regem ("Conectar o Regem de novo", "Autorizar de novo"). */
export type FaixaDoRegem = { tipo: 'perigo' | 'atencao'; titulo: string; texto: string; botao: string };

/** A faixa do topo para as lojas do Regem: a revogada primeiro; depois, a que não libera o custo. */
export function faixaDoRegem(lojas: { nome: string; desconectada: boolean; semCusto: boolean; origem: string }[]): FaixaDoRegem | null {
  const fora = lojas.find((l) => l.desconectada);
  if (fora) {
    return {
      tipo: 'perigo',
      titulo: 'A autorização foi revogada no Regem — conecte de novo',
      texto: `Os pedidos da ${fora.nome} pararam de chegar. Até conectar de novo, os Resultados mostram o caixa só até a última leitura.`,
      botao: 'Conectar o Regem de novo',
    };
  }
  const sem = lojas.find((l) => l.semCusto);
  if (!sem) return null;
  const porque =
    sem.origem === 'distribuicao'
      ? 'O token da loja foi emitido sem o custo dos itens.'
      : sem.origem === 'clique'
        ? 'O custo dos itens não foi liberado nesta autorização.'
        : 'Quem autorizou não tem permissão financeira no Regem.';
  const comoLiberar =
    sem.origem === 'distribuicao' ? '' : sem.origem === 'clique' ? ' Para liberar, um presidente que vê valores em R$ no Regem autoriza de novo.' : ' Para liberar, um presidente autoriza de novo.';
  return {
    tipo: 'atencao',
    titulo: 'O Regem liberou os pedidos, mas não o custo dos itens',
    texto: `${porque} Sem o custo, a margem fica desconhecida e os Resultados não dizem se deu lucro.${comoLiberar}`,
    botao: 'Autorizar de novo',
  };
}

/** A autorização do Regem foi revogada do lado de lá: todas as lojas dela estão desconectadas (ou a conexão falhou). */
export function regemRevogado(c: ConnectionResponse): boolean {
  const lojas = c.accounts.filter((a) => a.disconnected_at === null);
  return c.status === 'erro' || (lojas.length > 0 && lojas.every((a) => a.status === 'desconectada'));
}

// ------------------------------------------------------------------ conectar o Regem e ligar as lojas (P2, parte 2)

/**
 * "O que o Liame pede" no diálogo de conectar: o que vai sempre e o que o presidente decide na página do
 * Regem (o custo, que exige permissão financeira lá, e o cupom de campanha). Na autorização por clique (Hub DMS, F3,
 * parte C), o Liame pede também o telefone do cliente no pedido: um dado pessoal, que o presidente liga ou não. Os canais
 * que a Central do Regem atende (A6, Z12, D-A6-107) vão sempre, pelos dois caminhos (o Regem os dá ao Liame sempre). Pelo
 * clique, também o resumo do marketing para o Mister (plano de conteúdo, PC10; D-PC-40) e os pedidos de plano feitos a ele
 * (P55; D-PC-97): as duas gravam no Regem (o resumo e a resposta ao pedido), são opcionais e nascem desligadas na página de
 * lá (só pela ligação da loja: a autorização antiga não as pede).
 */
export function pedidosAoRegem(porClique = false): { cod: string; rotulo: string; texto: string; opcional: boolean; nota: string | null }[] {
  const canais = ESCOPOS_EXTRAS['atendimento.canais.ler']!;
  const pedidos = [
    ...ESCOPOS_REGEM.map((e) => ({
      cod: e.cod,
      rotulo: e.rotulo,
      texto: e.texto,
      opcional: Boolean(e.financeiro || e.escrita),
      nota: e.financeiro ? 'só com permissão financeira' : e.escrita ? 'com aprovação' : null,
    })),
    { cod: 'atendimento.canais.ler', rotulo: canais.rotulo, texto: canais.texto, opcional: false, nota: null },
  ];
  if (!porClique) return pedidos;
  const telefone = ESCOPOS_EXTRAS['clientes.telefone.ler']!;
  const resumo = ESCOPOS_EXTRAS['marketing.resumo.enviar']!;
  const pedidosDePlano = ESCOPOS_EXTRAS['marketing.plano.atender']!;
  return [
    ...pedidos,
    { cod: 'clientes.telefone.ler', rotulo: telefone.rotulo, texto: telefone.texto, opcional: true, nota: 'dado pessoal' },
    { cod: 'marketing.resumo.enviar', rotulo: resumo.rotulo, texto: resumo.texto, opcional: true, nota: 'envia ao Regem' },
    { cod: 'marketing.plano.atender', rotulo: pedidosDePlano.rotulo, texto: pedidosDePlano.texto, opcional: true, nota: 'responde ao Regem' },
  ];
}

/**
 * Em qual cartão do Regem entra o bloco "Pedidos de plano pelo Mister" (P55): a escolha é da marca, e uma marca pode ter mais
 * de uma autorização. Um cartão só por marca: o primeiro que não foi revogado.
 */
export function cartoesComPedidosDoMister(autorizacoes: readonly ConnectionResponse[]): ReadonlySet<string> {
  const marcas = new Set<string>();
  const cartoes = new Set<string>();
  for (const c of autorizacoes) {
    if (c.provider !== 'regem' || c.status !== 'ativa' || marcas.has(c.brand_id)) continue;
    marcas.add(c.brand_id);
    cartoes.add(c.id);
  }
  return cartoes;
}

/** O que a autorização pelo Regem nunca entrega (a página de lá diz o mesmo). */
export const NUNCA_VEM_DO_REGEM = [
  'Nome, telefone, e-mail e endereço de cliente.',
  'Equipe, escala, ponto, estoque e caixa da loja.',
  'Senha ou acesso à sua conta do Regem.',
];

/** As etiquetas do que a loja libera, no diálogo de ligar as lojas: liberado, desligado no Liame ou não liberado. */
export function chipsDoRegem(scopes: string[], origem: string, escritaLigada = false): { cod: string; texto: string; classe: string }[] {
  return escoposDoRegem(scopes, origem, escritaLigada).map((e) => ({
    cod: e.cod,
    texto: e.estado === 'nao_liberado' ? `${e.rotulo}: não liberado` : e.estado === 'desligado' ? `${e.rotulo} · desligado no Liame` : e.rotulo,
    classe: e.estado === 'nao_liberado' ? 'st--aguardando' : e.estado === 'desligado' ? 'st--espera' : 'st--concluido',
  }));
}

/**
 * A loja do Regem já ligada ao Liame por outra autorização, no diálogo de ligar as lojas: ela só troca de credencial
 * (pela autorização por clique, passa para a ligação dela) e continua na loja do Liame em que estava.
 */
export function lojaJaLigada(origem: string): string {
  return origem === 'clique'
    ? 'Já ligada ao Liame: passa para a ligação desta autorização e continua na loja em que está.'
    : 'Já ligada ao Liame: só troca o token e continua na loja em que está.';
}

/** A loja do Liame que já vem escolhida para uma loja do Regem: a de mesmo nome; sem ela, "Criar loja no Liame" (vazio). */
export function lojaSugerida(nomeNoRegem: string, lojas: { id: string; name: string }[]): string {
  const chave = (s: string) => s.trim().toLowerCase();
  return lojas.find((u) => chave(u.name) === chave(nomeNoRegem))?.id ?? '';
}

/** As lojas do Regem que apontam para a MESMA loja do Liame ("criar loja", vazio, nunca repete). */
export function lojasRepetidas(escolha: Record<string, string>): Set<string> {
  const porLoja = new Map<string, string[]>();
  for (const [doRegem, doLiame] of Object.entries(escolha)) {
    if (!doLiame) continue;
    porLoja.set(doLiame, [...(porLoja.get(doLiame) ?? []), doRegem]);
  }
  return new Set([...porLoja.values()].filter((l) => l.length > 1).flat());
}
