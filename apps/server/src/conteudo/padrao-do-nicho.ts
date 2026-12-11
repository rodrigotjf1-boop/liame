import { CONTENT_PLAN_REFERENCE_MAX, type ContentPlanNichePattern, INSTAGRAM_HANDLE_MAX } from '@liame/contracts';
import { type NichoDoPedido, nichoParaOModelo } from '../ai/estrategista/conteudo.js';
import { juntarTemas, type TemasGuardados, temasDoBanco } from '../ai/pesquisador/legendas.js';
import type { ErroConector } from '../connectors/cliente-http.js';
import { horaDoInstagram } from '../connectors/meta/publicacao.js';
import type { FieldError } from '../errors/problems.js';
import { tipoDaPublicacao } from '../fotos/do-seu-instagram.js';
import { diaNoFuso } from '../results/fora-do-normal.js';

// A análise do nicho, parte 1 (PC16; `docs/plano-conteudo.md` §18.3 "A análise do nicho" e D-PC-68; migration 0194): as
// contas de referência do pedido do plano e o padrão delas, calculado pelo código, sem IA. Funções puras:
//   - as contas do pedido: o "@" e os espaços fora, em minúsculas, no formato do nome do Instagram, sem as repetidas, sem a
//     conta da própria marca e até 5 (`conferirContas`), cada recusa com o motivo no campo;
//   - a chamada do Business Discovery (`camposDaDescoberta`): só os campos que o padrão usa, NUNCA a imagem nem o vídeo de
//     outra pessoa (`media_url`, `thumbnail_url`, `children`, `permalink`), uma página de até 50 posts por conta;
//   - a leitura da resposta (`lerDescoberta`): a legenda serve só para as hashtags, ali mesmo, e não sai daqui; à parte, as
//     legendas do período vão ao Pesquisador para os temas (`legendasDoPeriodo`, PC16, parte 2), só na memória da vez;
//   - o padrão de uma conta e das contas juntas (`padraoDaConta`, `juntarPadroes`, `padraoParaResposta`): a parte de cada
//     formato, os posts por semana, as faixas de 2 horas no fuso da marca, as medianas de comentários, visualizações e
//     curtidas por formato (curtidas só quando a Meta manda) e as hashtags mais usadas, dos últimos 90 dias;
//   - o padrão que vai ao Estrategista (`nichoDasContas`, PC16, parte 2): o das contas marcadas no começo do plano, com os
//     temas delas, pelo filtro do que pode ir ao modelo (`nichoParaOModelo`);
//   - a situação da conta pela recusa da Meta (`situacaoDoErro`).
// Fontes (lidas em 06/12/2026, v27.0, base §20.6 item 3): a referência `ig-user/business_discovery` e o guia "Business
// Discovery" do Instagram API with Facebook Login. A página não traz os códigos de erro: o que não está lá cai em `erro`
// com o código guardado [confirmar].

/** O máximo de contas de referência num pedido. */
export const MAXIMO_DE_CONTAS = CONTENT_PLAN_REFERENCE_MAX;
/** Os dias que o padrão olha para trás. */
export const JANELA_DO_NICHO_DIAS = 90;
/** Os posts mais novos de cada conta, numa chamada só (uma página, sem seguir o cursor) [confirmar o máximo por página]. */
export const MIDIAS_DA_LEITURA = 50;
/** De onde vêm os números do padrão (o contrato devolve este código em `source`). */
export const FONTE_DO_NICHO = 'business_discovery';
/** As hashtags guardadas por conta (a tela mostra as 10 mais usadas das contas juntas). */
const HASHTAGS_GUARDADAS = 30;
const HASHTAGS_NA_RESPOSTA = 10;
/** O tamanho máximo de uma legenda do Instagram: o que passar disso não é lido. */
const LEGENDA_MAX = 2_200;
const HASHTAG_MAX = 100;
const DIA_MS = 86_400_000;

/**
 * Os campos de cada post: o formato (`media_type` e `media_product_type`), a data, os comentários, as visualizações, as
 * curtidas (quando a Meta manda) e a legenda (só para as hashtags). Nunca `media_url`, `thumbnail_url`, `children` nem
 * `permalink`: as imagens e os vídeos são de outra pessoa e nunca entram no plano nem em Fotos (D-PC-68).
 */
export const CAMPOS_DO_POST = ['media_type', 'media_product_type', 'timestamp', 'comments_count', 'like_count', 'view_count', 'caption'] as const;
/** Os campos da conta: o @, os seguidores e o número de posts (os "Public" da referência). */
export const CAMPOS_DA_CONTA = ['username', 'followers_count', 'media_count'] as const;

/** O `fields` da chamada `GET /{ig-user-id}` para uma conta de referência (o nome já conferido por `nomeValido`). */
export function camposDaDescoberta(conta: string): string {
  return `business_discovery.username(${conta}){${CAMPOS_DA_CONTA.join(',')},media.limit(${MIDIAS_DA_LEITURA}){${CAMPOS_DO_POST.join(',')}}}`;
}

// ------------------------------------------------------------------ as contas do pedido

/** Letras minúsculas, números, ponto e sublinhado: as letras de um nome do Instagram (conferidas uma a uma, V48). */
function letraDoNome(c: string): boolean {
  return (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c === '.' || c === '_';
}

/** O @ como a pessoa escreveu, normalizado: sem espaços, sem o "@" da frente e em minúsculas. */
export function normalizarConta(bruta: string): string {
  let sem = '';
  for (const c of bruta) {
    if (c.trim() === '') continue;
    sem += c;
  }
  while (sem.startsWith('@')) sem = sem.slice(1);
  return sem.toLowerCase();
}

/** O nome no formato do Instagram: de 1 a 30 letras, números, pontos e sublinhados. */
export function nomeValido(nome: string): boolean {
  if (nome.length < 1 || nome.length > INSTAGRAM_HANDLE_MAX) return false;
  for (const c of nome) if (!letraDoNome(c)) return false;
  return true;
}

export const ERRO_SEM_NOME = 'Escreva o @ da conta.';
export const ERRO_DO_FORMATO = 'Use o @ da conta do Instagram, sem espaços: letras, números, ponto e sublinhado, até 30.';
export const ERRO_DA_PROPRIA = 'Esta é a conta da própria marca: os números dela já entram no plano. Indique uma conta de outra marca.';
export const erroDoMaximo = (n: number): string => `Até ${MAXIMO_DE_CONTAS} contas de referência: tire ${n - MAXIMO_DE_CONTAS === 1 ? '1 conta' : `${n - MAXIMO_DE_CONTAS} contas`}.`;

/**
 * As contas do pedido, conferidas: normalizadas, sem as repetidas (a segunda vez some calada; a tela já avisa) e na ordem
 * do pedido. Cada recusa vai no campo dela (`reference_accounts.<posição no pedido>`): o nome vazio, fora do formato ou
 * da própria marca (`proprias`, os @ das contas do Instagram da marca, já normalizados); mais de 5 depois de tirar as
 * repetidas, no campo inteiro. Sem erros, `contas` é o que se grava.
 */
export function conferirContas(brutas: readonly string[], proprias: ReadonlySet<string>): { contas: string[]; erros: FieldError[] } {
  const erros: FieldError[] = [];
  const contas: string[] = [];
  brutas.forEach((bruta, i) => {
    const nome = normalizarConta(bruta);
    const path = `reference_accounts.${i}`;
    if (nome === '') erros.push({ path, message: ERRO_SEM_NOME });
    else if (!nomeValido(nome)) erros.push({ path, message: ERRO_DO_FORMATO });
    else if (proprias.has(nome)) erros.push({ path, message: ERRO_DA_PROPRIA });
    else if (!contas.includes(nome)) contas.push(nome);
  });
  if (contas.length > MAXIMO_DE_CONTAS) erros.push({ path: 'reference_accounts', message: erroDoMaximo(contas.length) });
  return { contas, erros };
}

// ------------------------------------------------------------------ a leitura

export type FormatoDoNicho = 'reels' | 'carrossel' | 'foto' | 'video';
const FORMATOS_DO_NICHO: readonly FormatoDoNicho[] = ['reels', 'carrossel', 'foto', 'video'];

/** Um post da conta de referência, como o padrão o usa: sem a legenda, sem o id, sem o endereço. */
export type PostDoNicho = {
  formato: FormatoDoNicho;
  /** A data do post, em milissegundos. */
  quando: number;
  comentarios: number | null;
  visualizacoes: number | null;
  curtidas: number | null;
  /** As hashtags da legenda, sem o "#", em minúsculas, uma vez cada. */
  hashtags: string[];
};

export type ContaLida = {
  usuario: string | null;
  seguidores: number | null;
  publicacoes: number | null;
  posts: PostDoNicho[];
  /** Quantos itens a Meta devolveu na página (os que não servem ao padrão também). */
  recebidos: number;
  /** O post mais antigo da página (milissegundos); nulo sem nenhum com data. */
  maisAntigo: number | null;
};

const objeto = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** Um número inteiro e não negativo da Meta (até o maior inteiro exato); o resto vira nulo. */
function inteiro(v: unknown): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > Number.MAX_SAFE_INTEGER) return null;
  return Math.trunc(v);
}

/** Letra, número ou sublinhado (qualquer alfabeto): o que continua uma hashtag. Uma letra por vez, numa regex ancorada. */
function letraDaHashtag(c: string): boolean {
  return /^[\p{L}\p{N}_]$/u.test(c);
}

/** As hashtags de uma legenda, sem o "#", em minúsculas, uma vez cada; a legenda acima de 2.200 letras é cortada antes. */
export function hashtagsDaLegenda(legenda: string): string[] {
  const letras = Array.from(legenda.slice(0, LEGENDA_MAX));
  const achadas: string[] = [];
  for (let i = 0; i < letras.length; i++) {
    if (letras[i] !== '#') continue;
    let tag = '';
    let j = i + 1;
    while (j < letras.length && letraDaHashtag(letras[j]!) && tag.length < HASHTAG_MAX) tag += letras[j++]!;
    i = j - 1;
    const minuscula = tag.toLowerCase();
    if (minuscula !== '' && !achadas.includes(minuscula)) achadas.push(minuscula);
  }
  return achadas;
}

/**
 * A resposta do Business Discovery: nula quando não traz `business_discovery` (a Meta não devolve a conta, como a com
 * restrição de idade, pela referência). A legenda de cada post só dá as hashtags; o post sem formato conhecido (o Story,
 * o anúncio) ou sem data fica de fora do padrão.
 */
export function lerDescoberta(corpo: unknown): ContaLida | null {
  const bruto = objeto(corpo).business_discovery;
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return null;
  const conta = objeto(bruto);
  const dados = objeto(conta.media).data;
  const lista = Array.isArray(dados) ? dados : [];
  const posts: PostDoNicho[] = [];
  let maisAntigo: number | null = null;
  for (const item of lista) {
    const p = objeto(item);
    const quando = horaDoInstagram(p.timestamp);
    if (!Number.isNaN(quando)) maisAntigo = maisAntigo === null ? quando : Math.min(maisAntigo, quando);
    const formato = tipoDaPublicacao(p.media_type, p.media_product_type);
    if (!formato || Number.isNaN(quando)) continue;
    posts.push({
      formato,
      quando,
      comentarios: inteiro(p.comments_count),
      visualizacoes: inteiro(p.view_count),
      curtidas: inteiro(p.like_count),
      hashtags: typeof p.caption === 'string' ? hashtagsDaLegenda(p.caption) : [],
    });
  }
  return {
    usuario: typeof conta.username === 'string' ? conta.username.slice(0, 100) : null,
    seguidores: inteiro(conta.followers_count),
    publicacoes: inteiro(conta.media_count),
    posts,
    recebidos: lista.length,
    maisAntigo,
  };
}

/**
 * As legendas dos posts que o padrão conta (o formato conhecido, com data, nos últimos 90 dias até `agora`), na ordem da
 * Meta (as mais novas primeiro), para o Pesquisador tirar os temas (PC16, parte 2). Ficam só na memória da vez da conta: o
 * padrão não as vê (`lerDescoberta`), e quem chama não grava, não loga nem põe numa fila (`worker/contas-de-referencia.
 * service.ts`). A legenda acima de 2.200 letras é cortada; o post sem legenda fica de fora.
 */
export function legendasDoPeriodo(corpo: unknown, agora: Date): string[] {
  const bruto = objeto(corpo).business_discovery;
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return [];
  const dados = objeto(objeto(bruto).media).data;
  const lista = Array.isArray(dados) ? dados.slice(0, MIDIAS_DA_LEITURA) : [];
  const fim = agora.getTime();
  const inicio = fim - JANELA_DO_NICHO_DIAS * DIA_MS;
  const legendas: string[] = [];
  for (const item of lista) {
    const p = objeto(item);
    const quando = horaDoInstagram(p.timestamp);
    if (Number.isNaN(quando) || quando <= inicio || quando > fim) continue;
    if (!tipoDaPublicacao(p.media_type, p.media_product_type) || typeof p.caption !== 'string') continue;
    legendas.push(Array.from(p.caption).slice(0, LEGENDA_MAX).join(''));
  }
  return legendas;
}

// ------------------------------------------------------------------ o padrão

type ValoresDoFormato = { comentarios: number[]; visualizacoes: number[]; curtidas: number[] };

/**
 * O padrão como fica no banco (`content_plan_reference.pattern`): as contagens e os números de cada post do período (sem
 * o post: sem legenda, id, data nem endereço), para juntar as contas depois. `horas`: quantos posts em cada hora do dia,
 * no fuso da marca.
 */
export type PadraoGuardado = {
  versao: 1;
  posts: number;
  janela_dias: number;
  por_semana: number;
  formatos: Record<FormatoDoNicho, number>;
  horas: number[];
  valores: Record<FormatoDoNicho, ValoresDoFormato>;
  hashtags: Array<[string, number]>;
  fuso: string;
};

const umaCasa = (n: number): number => Math.round(n * 10) / 10;
const duasCasas = (n: number): number => Math.round(n * 100) / 100;

/** A hora do dia (0 a 23) de um instante no fuso. */
function horaNoFuso(quando: number, fuso: string): number {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: fuso, hour: '2-digit', hourCycle: 'h23' }).format(new Date(quando))) % 24;
}

const valoresVazios = (): Record<FormatoDoNicho, ValoresDoFormato> => ({
  reels: { comentarios: [], visualizacoes: [], curtidas: [] },
  carrossel: { comentarios: [], visualizacoes: [], curtidas: [] },
  foto: { comentarios: [], visualizacoes: [], curtidas: [] },
  video: { comentarios: [], visualizacoes: [], curtidas: [] },
});

/** As hashtags mais usadas primeiro; no empate, em ordem de letra (a mesma resposta para o mesmo dado). */
function maisUsadas(contagem: Map<string, number>, quantas: number): Array<[string, number]> {
  return [...contagem.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).slice(0, quantas);
}

/**
 * O padrão de uma conta: os posts dos últimos 90 dias até `agora`. O período é 90 dias, ou menos quando a página veio
 * cheia (50 posts) e o mais antigo dela é mais novo que 90 dias: aí só se sabe dos dias que os 50 cobrem. As horas no
 * fuso da marca.
 */
export function padraoDaConta(lida: ContaLida, agora: Date, fuso: string): PadraoGuardado {
  const fim = agora.getTime();
  const inicio = fim - JANELA_DO_NICHO_DIAS * DIA_MS;
  const doPeriodo = lida.posts.filter((p) => p.quando > inicio && p.quando <= fim);
  const cheia = lida.recebidos >= MIDIAS_DA_LEITURA && lida.maisAntigo !== null && lida.maisAntigo > inicio;
  const janela = cheia ? Math.min(JANELA_DO_NICHO_DIAS, Math.max(1, Math.ceil((fim - lida.maisAntigo!) / DIA_MS))) : JANELA_DO_NICHO_DIAS;
  const formatos: Record<FormatoDoNicho, number> = { reels: 0, carrossel: 0, foto: 0, video: 0 };
  const horas = Array.from({ length: 24 }, () => 0);
  const valores = valoresVazios();
  const contagem = new Map<string, number>();
  for (const p of doPeriodo) {
    formatos[p.formato] += 1;
    horas[horaNoFuso(p.quando, fuso)]! += 1;
    if (p.comentarios !== null) valores[p.formato].comentarios.push(p.comentarios);
    if (p.visualizacoes !== null) valores[p.formato].visualizacoes.push(p.visualizacoes);
    if (p.curtidas !== null) valores[p.formato].curtidas.push(p.curtidas);
    for (const h of p.hashtags) contagem.set(h, (contagem.get(h) ?? 0) + 1);
  }
  return {
    versao: 1,
    posts: doPeriodo.length,
    janela_dias: janela,
    por_semana: umaCasa((doPeriodo.length * 7) / janela),
    formatos,
    horas,
    valores,
    hashtags: maisUsadas(contagem, HASHTAGS_GUARDADAS),
    fuso,
  };
}

/**
 * As contas lidas, juntas: as contagens e os números somados, o período mais longo, os posts por semana pela média das
 * contas (o ritmo de uma conta do nicho, não o do nicho somado) e as hashtags somadas. Nulo sem nenhuma.
 */
export function juntarPadroes(lista: readonly PadraoGuardado[]): PadraoGuardado | null {
  if (lista.length === 0) return null;
  if (lista.length === 1) return lista[0]!;
  const formatos: Record<FormatoDoNicho, number> = { reels: 0, carrossel: 0, foto: 0, video: 0 };
  const horas = Array.from({ length: 24 }, () => 0);
  const valores = valoresVazios();
  const contagem = new Map<string, number>();
  for (const g of lista) {
    for (const f of FORMATOS_DO_NICHO) {
      formatos[f] += g.formatos[f] ?? 0;
      const v = g.valores[f];
      if (!v) continue;
      valores[f].comentarios.push(...v.comentarios);
      valores[f].visualizacoes.push(...v.visualizacoes);
      valores[f].curtidas.push(...v.curtidas);
    }
    g.horas.forEach((n, h) => {
      if (h < 24) horas[h]! += n;
    });
    for (const [tag, n] of g.hashtags) contagem.set(tag, (contagem.get(tag) ?? 0) + n);
  }
  return {
    versao: 1,
    posts: lista.reduce((s, g) => s + g.posts, 0),
    janela_dias: Math.max(...lista.map((g) => g.janela_dias)),
    por_semana: umaCasa(lista.reduce((s, g) => s + g.por_semana, 0) / lista.length),
    formatos,
    horas,
    valores,
    hashtags: maisUsadas(contagem, HASHTAGS_GUARDADAS),
    fuso: lista[0]!.fuso,
  };
}

/** A mediana (uma casa decimal) e quantos números entraram; sem números, nula (nunca zero inventado). */
export function mediana(numeros: readonly number[]): { median: number | null; posts: number } {
  if (numeros.length === 0) return { median: null, posts: 0 };
  const o = [...numeros].sort((a, b) => a - b);
  const meio = Math.floor(o.length / 2);
  const m = o.length % 2 === 1 ? o[meio]! : (o[meio - 1]! + o[meio]!) / 2;
  return { median: umaCasa(m), posts: o.length };
}

/** As faixas de 2 horas com mais posts (de 0–2 a 22–24), até 3; no empate, a mais cedo. */
function faixasDeHora(horas: readonly number[], total: number): ContentPlanNichePattern['hours'] {
  const faixas = Array.from({ length: 12 }, (_, k) => ({ from: k * 2, to: k * 2 + 2, posts: (horas[k * 2] ?? 0) + (horas[k * 2 + 1] ?? 0) }));
  return faixas
    .filter((f) => f.posts > 0)
    .sort((a, b) => b.posts - a.posts || a.from - b.from)
    .slice(0, 3)
    .map((f) => ({ ...f, share: total > 0 ? duasCasas(f.posts / total) : 0 }));
}

/** O padrão como o contrato o devolve: os formatos do maior para o menor, as faixas de hora e as 10 hashtags. */
export function padraoParaResposta(g: PadraoGuardado): ContentPlanNichePattern {
  const formatos = FORMATOS_DO_NICHO.filter((f) => (g.formatos[f] ?? 0) > 0)
    .sort((a, b) => g.formatos[b] - g.formatos[a] || FORMATOS_DO_NICHO.indexOf(a) - FORMATOS_DO_NICHO.indexOf(b))
    .map((f) => ({
      format: f,
      posts: g.formatos[f],
      share: g.posts > 0 ? duasCasas(g.formatos[f] / g.posts) : 0,
      comments: mediana(g.valores[f]?.comentarios ?? []),
      views: mediana(g.valores[f]?.visualizacoes ?? []),
      likes: mediana(g.valores[f]?.curtidas ?? []),
    }));
  return {
    posts: g.posts,
    window_days: g.janela_dias,
    per_week: g.por_semana,
    formats: formatos,
    hours: faixasDeHora(g.horas, g.posts),
    hashtags: g.hashtags.slice(0, HASHTAGS_NA_RESPOSTA).map(([tag, posts]) => ({ tag, posts })),
    timezone: g.fuso,
  };
}

// ------------------------------------------------------------------ o padrão no calendário (PC16, parte 2)

/** Uma conta de referência como o Estrategista a lê: o padrão e os temas guardados, e o instante da leitura. */
export type ContaDoNicho = { username: string; pattern: PadraoGuardado | null; themes: unknown; read_at: Date | string | null };

/**
 * O padrão do nicho do pedido do calendário: o das contas usadas (as marcadas no começo do plano), juntas (`juntarPadroes`),
 * com os temas delas (`juntarTemas`) e o dia da leitura mais recente no fuso da loja, pelo filtro do que pode ir ao modelo
 * (`nichoParaOModelo`, contra os @ de `todas` as contas do plano). Só conta a conta com post no período (a mesma régua da
 * marca no começo do plano). Nulo sem conta usada com padrão, ou sem post no período.
 */
export function nichoDasContas(usadas: readonly ContaDoNicho[], todas: readonly string[], fuso: string): NichoDoPedido | null {
  const comPadrao = usadas.filter((c) => c.pattern !== null && c.read_at !== null && c.pattern.posts > 0);
  const junto = juntarPadroes(comPadrao.map((c) => c.pattern!));
  if (!junto) return null;
  const ultima = Math.max(...comPadrao.map((c) => new Date(c.read_at!).getTime()));
  const temas = juntarTemas(comPadrao.map((c) => temasDoBanco(c.themes)).filter((t): t is TemasGuardados => t !== null));
  return nichoParaOModelo({ contas: comPadrao.length, lidoEm: diaNoFuso(new Date(ultima), fuso), padrao: padraoParaResposta(junto), temas }, todas);
}

// ------------------------------------------------------------------ a recusa da Meta

/** O que fazer com a conta depois da recusa: a situação nova, ou `de_novo` (continua na fila para outra tentativa). */
export type DepoisDaRecusa = { situacao: 'sem_permissao' | 'limite' | 'erro' | 'de_novo'; codigo: string | null; esperaMs: number };

const UMA_HORA_MS = 3_600_000;
/** A espera depois da falha passageira (rede, 5xx, o disjuntor aberto). */
export const ESPERA_PASSAGEIRA_MS = 15 * 60_000;

/** Só dígitos, de 1 a `maximo` (o código e o subcódigo da Meta). */
function soDigitos(v: string, maximo: number): boolean {
  if (v.length < 1 || v.length > maximo) return false;
  for (const c of v) if (c < '0' || c > '9') return false;
  return true;
}

/** O código da Meta para o log e a tela: `110` ou `110/2207013`; nulo quando não veio número. */
export function codigoDaMeta(err: Pick<ErroConector, 'codigoProvider' | 'subcodigo'>): string | null {
  const c = err.codigoProvider;
  if (!c || !soDigitos(c, 10)) return null;
  const s = err.subcodigo;
  return s && soDigitos(s, 12) ? `${c}/${s}` : c;
}

/**
 * A recusa da Meta, pelo tipo que o cliente HTTP já dá (`classificar`): o limite espera (o que a Meta pediu, no mínimo 1
 * hora) e tenta de novo; a autorização e a permissão viram `sem_permissao` (reconectar a Meta); a falha passageira tenta de
 * novo em 15 minutos; o resto vira `erro` com o código. A referência do Business Discovery não diz o código da conta que
 * não existe ou não é profissional [confirmar]: cai em `erro`, com o código guardado.
 */
export function situacaoDoErro(err: Pick<ErroConector, 'tipo' | 'esperarMs' | 'codigoProvider' | 'subcodigo'>): DepoisDaRecusa {
  const codigo = codigoDaMeta(err);
  switch (err.tipo) {
    case 'limite':
      return { situacao: 'limite', codigo, esperaMs: Math.max(err.esperarMs ?? 0, UMA_HORA_MS) };
    case 'autenticacao':
    case 'permissao':
      return { situacao: 'sem_permissao', codigo, esperaMs: 0 };
    case 'transitorio':
    case 'circuito_aberto':
      return { situacao: 'de_novo', codigo, esperaMs: ESPERA_PASSAGEIRA_MS };
    default:
      return { situacao: 'erro', codigo, esperaMs: 0 };
  }
}
