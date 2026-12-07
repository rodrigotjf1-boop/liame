import type { ClienteConector } from '../connectors/cliente-http.js';
import { ErroConector } from '../connectors/cliente-http.js';
import { soDigitos } from '../connectors/validacao.js';

// O post no Perfil da Empresa no Google, o terceiro canal do post (A6, Z5; P19, aprovado pelo dono em 21/10/2026;
// D-A6-16 e D-A6-20 a D-A6-24). Só a parte que fala com o Google (o pedido, a lista e o apagar, e a leitura do que ele
// devolve, sem confiar em nada); quem decide quando chamar, grava o canal e confere "já saiu?" é o conector do post
// (`post-publicacao.ts`), pelo mesmo trilho do Instagram e da Página.
//
// Reconferido em 07/12/2026 nas páginas oficiais (base de conhecimento §2.2; `developers.google.com/my-business/content/
// posts-data` e a referência v4 de `accounts.locations.localPosts`):
//   - criar: `POST https://mybusiness.googleapis.com/v4/{parent=accounts/*/locations/*}/localPosts`, com `languageCode`,
//     `summary`, `topicType` (obrigatório: `STANDARD`), `media` (só o `sourceUrl`: "sourceUrl is the only supported data
//     field for a LocalPost MediaItem"; `mediaFormat: PHOTO`) e o `callToAction` (`actionType: ORDER`, "This post wants a
//     user to order something", com a `url`); volta o `LocalPost` criado, com `name`
//     (`accounts/{a}/locations/{l}/localPosts/{p}`), `state` (`LIVE`, `PROCESSING`, `SCHEDULED`, `RECURRING` ou
//     `REJECTED`, "rejected due to content policy violation") e `searchUrl` ("The link to the local post in Google search");
//   - listar: `GET …/localPosts`, `pageSize` de 1 a 100 (20 por padrão), com `localPosts` e `nextPageToken`;
//   - apagar: `DELETE …/localPosts/{p}`, corpo vazio na volta; "Returns NOT_FOUND if the local post does not exist";
//   - escopo `business.manage`. A referência não escreve o limite do `summary`, o máximo da foto nem a cota de posts [NC].
// O Google busca a foto pelo endereço (o assinado de 5 minutos, como no Instagram e na Página, D-A6-10).

const PROVIDER = 'google_business';
/** A chave de cota do Perfil é a do projeto, para todas as empresas (como nas avaliações, Z1). */
const CHAVE_DA_COTA = 'projeto';

/** O que o post no Perfil precisa do resto do app; ligado na subida (API e worker), junto com o da Meta. */
export type DependenciasDoPerfil = {
  /** O acesso do Google a partir da autorização guardada da loja (o mesmo das avaliações). */
  acesso: (refreshToken: string) => Promise<string>;
  /** O cliente HTTP do Perfil, com o balde do projeto e uma tentativa por chamada: quem tenta de novo é o trilho. */
  cliente: () => ClienteConector;
  /** O endereço da My Business API v4 (o oficial em produção). */
  base: string;
  /** A versão registrada da capacidade `local_posts` (`v4`). */
  versao: () => Promise<string>;
};

/** A loja do Perfil, como vai para o caminho do endereço: `accounts/123/locations/456`, conferido parte a parte. */
export function lojaNoCaminho(conta: string | null, loja: string): string {
  const [pc, idc, ...rc] = (conta ?? '').split('/');
  const [pl, idl, ...rl] = loja.split('/');
  if (pc !== 'accounts' || rc.length || !soDigitos(idc, 30) || pl !== 'locations' || rl.length || !soDigitos(idl, 30)) {
    throw new ErroConector('definitivo', PROVIDER, 'loja do Perfil no Google inválida');
  }
  return `accounts/${idc}/locations/${idl}`;
}

// As conferências de formato são letra a letra, sem regex: o que chega do Google é o primeiro parâmetro das funções, e o
// Semgrep do CI (`regex_dos`) barra a regex sobre ele mesmo quando ela é segura (V48, ERR-049).

/** Só letras, números, `_` e `-`, de 1 a `max` (o id do post no fim do nome). */
function ehIdDoPost(valor: string | undefined, max: number): valor is string {
  if (typeof valor !== 'string' || valor.length === 0 || valor.length > max) return false;
  for (const c of valor) if (!((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c === '_' || c === '-')) return false;
  return true;
}

/** O nome do post no Google: `accounts/{n}/locations/{n}/localPosts/{id}`, conferido parte a parte. */
function ehNomeDoPost(nome: string): boolean {
  const p = nome.split('/');
  return p.length === 6 && p[0] === 'accounts' && soDigitos(p[1], 30) && p[2] === 'locations' && soDigitos(p[3], 30) && p[4] === 'localPosts' && ehIdDoPost(p[5], 200);
}

/** A situação do post (`LIVE`, `PROCESSING`, `REJECTED`…): só maiúsculas e `_`, de 1 a 40. */
function ehSituacao(valor: string): boolean {
  if (valor.length === 0 || valor.length > 40) return false;
  for (const c of valor) if (!((c >= 'A' && c <= 'Z') || c === '_')) return false;
  return true;
}

/** O post da loja como o Liame o usa: o nome no Google, a situação e o endereço na busca. */
export type PostDoPerfil = { nome: string; situacao: string | null; endereco: string | null; texto: string | null; criadoEm: Date | null };

/** Lê um `LocalPost` sem confiar em nada: sem o `name` no formato da loja, nulo. */
export function postDoPerfil(corpo: unknown, loja: string): PostDoPerfil | null {
  const o = (corpo && typeof corpo === 'object' ? corpo : {}) as { name?: unknown; state?: unknown; searchUrl?: unknown; summary?: unknown; createTime?: unknown };
  const nome = typeof o.name === 'string' ? o.name : '';
  if (!ehNomeDoPost(nome) || !nome.startsWith(`${loja}/localPosts/`)) return null;
  const situacao = typeof o.state === 'string' && ehSituacao(o.state) ? o.state : null;
  // O endereço na busca, só `https` de um domínio do Google (como o da Página, só do Facebook) e no tamanho da coluna
  // (500): a tela o abre num botão. O que não serve fica de fora, e o post continua publicado.
  let endereco: string | null = null;
  if (typeof o.searchUrl === 'string' && o.searchUrl.length <= 500) {
    try {
      const u = new URL(o.searchUrl);
      if (u.protocol === 'https:' && (u.hostname === 'google.com' || u.hostname.endsWith('.google.com')) && u.toString().length <= 500) endereco = u.toString();
    } catch {
      endereco = null;
    }
  }
  const criado = typeof o.createTime === 'string' ? new Date(o.createTime) : null;
  return {
    nome,
    situacao,
    endereco,
    texto: typeof o.summary === 'string' ? o.summary : null,
    criadoEm: criado && !Number.isNaN(criado.getTime()) ? criado : null,
  };
}

/**
 * "Já saiu?" (V179; ERR-206): entre os posts da loja, o desta tentativa é o que tem o mesmo texto, nasceu depois da
 * criação do post no Liame e ainda não foi guardado por outro post (o de outro dia com o mesmo texto não é este). Nulo:
 * não saiu.
 */
export function postJaNoPerfil(corpo: unknown, loja: string, texto: string, desde: Date, deOutros: ReadonlySet<string>): PostDoPerfil | null {
  const lista = (corpo as { localPosts?: unknown } | null)?.localPosts;
  if (!Array.isArray(lista)) return null;
  for (const item of lista) {
    const p = postDoPerfil(item, loja);
    if (!p || deOutros.has(p.nome) || p.texto !== texto) continue;
    // Sem a hora de criação, não dá para dizer que é desta tentativa: não conta.
    if (!p.criadoEm || p.criadoEm.getTime() < desde.getTime()) continue;
    return p;
  }
  return null;
}

/**
 * O corpo do post (base §2.2, 07/12/2026): o texto, a foto pelo endereço e, com o link do post, o botão "Pedir online"
 * (`ORDER`, D-A6-16). Sem link, sem botão. O idioma é o português do Brasil.
 */
export function corpoDoPostNoPerfil(texto: string, foto: string, botao: string | null): Record<string, unknown> {
  return {
    languageCode: 'pt-BR',
    summary: texto,
    topicType: 'STANDARD',
    media: [{ mediaFormat: 'PHOTO', sourceUrl: foto }],
    ...(botao ? { callToAction: { actionType: 'ORDER', url: botao } } : {}),
  };
}

/** Quantos posts recentes da loja a conferência de "já saiu" lê (o desta tentativa é dos mais novos). */
const RECENTES = 25;

async function pedir<T>(deps: DependenciasDoPerfil, accessToken: string, p: { metodo: 'GET' | 'POST' | 'DELETE'; caminho: string; endpoint: string; corpo?: unknown }): Promise<T | null> {
  const versao = await deps.versao();
  const r = await deps.cliente().requisitar<T | null>({
    provider: PROVIDER,
    conta: CHAVE_DA_COTA,
    url: `${deps.base}/${versao}/${p.caminho}`,
    metodo: p.metodo,
    endpoint: p.endpoint,
    apiVersion: versao,
    cabecalhos: { authorization: `Bearer ${accessToken}` },
    ...(p.corpo ? { corpo: p.corpo } : {}),
  });
  return r.corpo;
}

/** Publica o post na loja e devolve o que o Google gravou; nulo quando a resposta não traz o post da loja. */
export async function publicarNoPerfil(deps: DependenciasDoPerfil, accessToken: string, loja: string, corpo: Record<string, unknown>): Promise<PostDoPerfil | null> {
  const r = await pedir<unknown>(deps, accessToken, { metodo: 'POST', caminho: `${loja}/localPosts`, endpoint: 'localPosts.create', corpo });
  return postDoPerfil(r, loja);
}

/** Os posts recentes da loja, para a conferência de "já saiu". */
export function postsRecentesDoPerfil(deps: DependenciasDoPerfil, accessToken: string, loja: string): Promise<unknown> {
  return pedir<unknown>(deps, accessToken, { metodo: 'GET', caminho: `${loja}/localPosts?pageSize=${RECENTES}`, endpoint: 'localPosts.list' });
}

/**
 * Apaga o post da loja. O que já não existe ("Returns NOT_FOUND if the local post does not exist") conta como apagado,
 * como a resposta à avaliação que já não existe (Z2): devolve `false` nesse caso, `true` quando o Google apagou agora.
 */
export async function apagarNoPerfil(deps: DependenciasDoPerfil, accessToken: string, nome: string): Promise<boolean> {
  if (!ehNomeDoPost(nome)) throw new ErroConector('definitivo', PROVIDER, 'post do Perfil no Google inválido');
  try {
    await pedir<unknown>(deps, accessToken, { metodo: 'DELETE', caminho: nome, endpoint: 'localPosts.delete' });
    return true;
  } catch (err) {
    if (err instanceof ErroConector && err.status === 404) return false;
    throw err;
  }
}
