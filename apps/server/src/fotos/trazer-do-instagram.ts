import { baseDoRaioX, contaDaMedida, HORAS_DA_JANELA, NUMEROS_VAZIOS, type NumerosDaMedida } from '../conteudo/medida.js';
import { type PublicacaoDoRaioX, raioX } from '../conteudo/raio-x.js';
import { diaNoFuso } from '../results/fora-do-normal.js';

// Trazer do Instagram para Fotos (plano de conteúdo, PC3, parte 3; `plano-conteudo.md` §6.1; D-PC-38, aprovada com o
// protótipo P48, estado `fotos-instagram`). Funções puras: o que se pede à Meta, a leitura dos itens do post, a situação
// de cada post na aba "Do seu Instagram" (a mesma régua para a tela, para "Trazer para Fotos" e para "Trazer todos os
// que dá") e o resultado do post de origem, que conta como o primeiro uso da foto trazida.
//
// A referência seguida é a do objeto de mídia do Instagram e a da aresta `children` (`developers.facebook.com/
// documentation/instagram-platform/reference/instagram-media` e `…/instagram-graph-api/reference/ig-media/children`,
// lidas em 30/11/2026, base §20.2): `media_url` é "the URL for the media" e falta no vídeo com áudio protegido ou
// licenciado (a música do Instagram), também no vídeo de dentro do carrossel ("Image media and carousel containers are
// not affected, though a carousel's video children can be"); a aresta `children` devolve os objetos de mídia do álbum e
// vem pela expansão de campos; o `permalink` não existe no item do álbum. Quanto tempo o `media_url` vale a página não diz
// ([NC]): o worker pede o post de novo na hora de baixar, nunca usa o endereço guardado pela leitura do dia.

/** A ação da auditoria do pedido (a rota) e a da foto que entra (o worker). */
export const ACAO_TRAZER_DO_INSTAGRAM = 'fotos.trazer_do_instagram';
export const ACAO_TRAZIDA_DO_INSTAGRAM = 'fotos.trazida_do_instagram';
export const RECURSO_DO_PEDIDO = 'brand_photo_import';

/**
 * Os campos pedidos à Meta na hora de trazer (`GET /{ig-media-id}`): o tipo, o arquivo, a capa do vídeo (`thumbnail_url`,
 * "only available on VIDEO media") e, no carrossel, cada item com os mesmos campos (PC12, parte 1: os vídeos também vêm).
 */
export const CAMPOS_DO_POST = 'id,media_type,media_product_type,media_url,thumbnail_url,children{id,media_type,media_url,thumbnail_url}';
/** O carrossel do Instagram tem até 20 itens (base §2.2). */
export const ITENS_DO_POST_MAX = 20;
/** A vez do "Trazer para Fotos" de um post (a pessoa espera na tela) e a do "Trazer todos os que dá" (atrás). */
export const VEZ_DE_UM = 0;
export const VEZ_DE_TODOS = 1;
/** As esperas das novas tentativas depois de uma falha passageira (a Meta, o download, o armazenamento), em minutos. */
export const ESPERAS_DA_FALHA_MIN = [5, 30, 120, 360] as const;
/** Com as funções desligadas, o pedido espera isto, sem chamar a Meta (a espera devolve a tentativa: não é falha). */
export const HORAS_DE_ESPERA_DESLIGADA = 6;
/**
 * Acima disto, o pedido sai com `nao_deu`: só chega aqui o que volta pela reserva vencida (uma falha fora do previsto a
 * cada vez), porque a falha prevista fecha o pedido depois da última espera de `ESPERAS_DA_FALHA_MIN` (V84).
 */
export const TENTATIVAS_ATE_DESISTIR = ESPERAS_DA_FALHA_MIN.length + 4;

/**
 * Um item do post: a foto (ou o vídeo) com o endereço do arquivo na Meta, quando veio, e a capa do vídeo (`capa`, o
 * `thumbnail_url`; nula na foto e quando não veio).
 */
export type ItemDoPost = { item_id: string; position: number; tipo: 'foto' | 'video'; url: string | null; capa: string | null };

/**
 * Por que o vídeo do Instagram não entra (PC12, parte 1; D-PC-38 e D-PC-69). Sem o `media_url` (o áudio protegido ou
 * licenciado, inclusive o da biblioteca do Instagram, ou o vídeo marcado por direito autoral, base §20.6, item A4), a Meta
 * não entrega o arquivo: `musica`, o motivo que a tela já explica. A recusa da conferência de Fotos vai com o prefixo
 * `video_` (o `grande` da foto quer dizer outra coisa).
 */
export const SEM_O_VIDEO = 'musica';
export const motivoDoVideo = (motivo: string): string => `video_${motivo}`.slice(0, 40);

const ID = /^[0-9]{1,40}$/;
const ENDERECO_MAX = 2000;

function endereco(v: unknown): string | null {
  if (typeof v !== 'string' || v.length === 0 || v.length > ENDERECO_MAX) return null;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && !u.username && !u.password ? v : null;
  } catch {
    return null;
  }
}

const idValido = (v: unknown): v is string => typeof v === 'string' && v.length <= 40 && ID.test(v);

function itemDe(m: Record<string, unknown>, posicao: number): ItemDoPost | null {
  if (!idValido(m.id)) return null;
  if (m.media_type === 'IMAGE') return { item_id: m.id, position: posicao, tipo: 'foto', url: endereco(m.media_url), capa: null };
  if (m.media_type === 'VIDEO') return { item_id: m.id, position: posicao, tipo: 'video', url: endereco(m.media_url), capa: endereco(m.thumbnail_url) };
  return null;
}

/**
 * Os itens do post na resposta de `GET /{ig-media-id}?fields=…` (`CAMPOS_DO_POST`): a foto ou o vídeo é um item só (o id
 * do próprio post); o carrossel, cada item dele, na ordem (até 20). Nulo quando a resposta não é um post que se lê (sem o
 * id certo, de outro post, de outro tipo, ou o carrossel sem itens).
 */
export function itensDoPost(resposta: unknown, mediaId: string): ItemDoPost[] | null {
  if (!resposta || typeof resposta !== 'object') return null;
  const m = resposta as Record<string, unknown>;
  if (m.id !== mediaId) return null;
  if (m.media_type !== 'CAROUSEL_ALBUM') {
    const um = itemDe(m, 1);
    return um ? [um] : null;
  }
  const filhos = (m.children as { data?: unknown } | null | undefined)?.data;
  if (!Array.isArray(filhos)) return null;
  const itens: ItemDoPost[] = [];
  const vistos = new Set<string>();
  for (const f of filhos) {
    if (itens.length >= ITENS_DO_POST_MAX) break;
    if (!f || typeof f !== 'object') continue;
    const item = itemDe(f as Record<string, unknown>, itens.length + 1);
    if (!item || vistos.has(item.item_id)) continue;
    vistos.add(item.item_id);
    itens.push(item);
  }
  return itens.length ? itens : null;
}

// ------------------------------------------------------------------ a situação de cada post na aba

/**
 * A situação de um post para trazer: `pode` (o botão "Trazer para Fotos"), `na_fila` (trazendo), `em_fotos` (ao menos um
 * item entrou e está em Fotos), `ja_esta` (o mesmo arquivo já estava em Fotos, ou o post saiu pelo próprio Liame com uma
 * foto de Fotos), `nao_da` (com o motivo) e `nao_veio` (a vez falhou: o motivo, e dá para pedir de novo).
 */
export type SituacaoParaTrazer = 'pode' | 'na_fila' | 'em_fotos' | 'ja_esta' | 'nao_da' | 'nao_veio';

/** O que a situação precisa saber do post e do pedido dele. */
export type PostParaTrazer = {
  kind: string;
  has_file: boolean;
  /** O pedido de trazer este post (nulo sem pedido). */
  pedido: { status: string; reason: string | null } | null;
  /** Quantos itens dele entraram e seguem em Fotos. */
  em_fotos: number;
  /** A foto de Fotos com o mesmo arquivo de um item (o `ja_esta` que segue em Fotos), ou nula. */
  ja_esta: string | null;
  /** A foto de Fotos com que o próprio Liame publicou este post (e que segue em Fotos), ou nula. */
  do_liame: string | null;
};

/**
 * A situação de um post (a mesma régua na tela, em "Trazer para Fotos" e em "Trazer todos os que dá"). Na ordem: o pedido
 * na fila; o que já está em Fotos (o que entrou; o mesmo arquivo; o post que o Liame publicou com uma foto de Fotos: a
 * foto é a mesma); o pedido que não deu ou falhou; o Reels e o vídeo sem o arquivo (a Meta não entrega o vídeo com áudio
 * protegido ou licenciado, ou marcado por direito autoral: `musica`); e, no resto, pode: a foto, o carrossel e, desde a
 * PC12 (parte 1; D-PC-69), o vídeo e o Reels com o arquivo, com a capa que a Meta manda (`thumbnail_url`). O post trazido
 * cujas fotos foram apagadas de Fotos volta a poder.
 */
export function situacaoParaTrazer(p: PostParaTrazer): { situacao: SituacaoParaTrazer; motivo: string | null; igualA: string | null } {
  if (p.pedido?.status === 'na_fila') return { situacao: 'na_fila', motivo: null, igualA: null };
  if (p.em_fotos > 0) return { situacao: 'em_fotos', motivo: null, igualA: null };
  if (p.ja_esta) return { situacao: 'ja_esta', motivo: null, igualA: p.ja_esta };
  if (p.do_liame) return { situacao: 'ja_esta', motivo: 'publicado_pelo_liame', igualA: p.do_liame };
  if (p.pedido?.status === 'nao_da') return { situacao: 'nao_da', motivo: p.pedido.reason, igualA: null };
  if (p.pedido?.status === 'falhou') return { situacao: 'nao_veio', motivo: p.pedido.reason, igualA: null };
  if ((p.kind === 'reels' || p.kind === 'video') && !p.has_file) return { situacao: 'nao_da', motivo: SEM_O_VIDEO, igualA: null };
  if (p.kind !== 'foto' && p.kind !== 'carrossel' && p.kind !== 'reels' && p.kind !== 'video') return { situacao: 'nao_da', motivo: 'tipo', igualA: null };
  return { situacao: 'pode', motivo: null, igualA: null };
}

/** O post entra em "Trazer todos os que dá": o que pode e o que não veio (dá para pedir de novo). */
export const daParaTrazer = (s: SituacaoParaTrazer | string): boolean => s === 'pode' || s === 'nao_veio';

// ------------------------------------------------------------------ o resultado do post de origem (o primeiro uso)

/** O resultado do post como a lista de usos de Fotos lê (o selo da medida do plano, D-PC-27). */
export type ResultadoDaOrigem = {
  result: 'acima' | 'na_media' | 'abaixo' | 'sem_media' | 'sem_numero' | 'esperando';
  reason: string | null;
  reach: number | null;
  baseline: number | null;
  /** Quando medir de novo (o post que ainda conta); nulo quando o resultado é o final. */
  proxima: Date | null;
};

const HORA_MS = 3_600_000;

/**
 * O resultado do post de origem, pela mesma conta da medida do plano de conteúdo (D-PC-27; `conteudo/medida.ts`): o
 * alcance do post contra a mediana do alcance da conta no mesmo formato, pelo raio-x das publicações do Instagram da
 * marca sem o próprio post; "acima" e "abaixo" com 20% ou mais; com menos de 5 publicações do formato com número, sem a
 * base. O post é o de um dono que publicou fora do Liame, sem o objetivo de um item do plano: a métrica é o alcance.
 * As janelas são as da medida, com a espera da leitura dos números: antes de 72 horas (a de 48 horas com o dia a mais da
 * leitura), "esperando"; até 192 horas (a de 7 dias), o resultado de agora e a medida de novo; depois, o final.
 */
export function resultadoDaOrigem(o: {
  mediaId: string;
  kind: string;
  publicadoEm: Date;
  publicacoes: readonly PublicacaoDoRaioX[];
  fuso: string;
  agora: Date;
}): ResultadoDaOrigem {
  const idade = o.agora.getTime() - o.publicadoEm.getTime();
  const primeira = o.publicadoEm.getTime() + HORAS_DA_JANELA['48h'].ate * HORA_MS;
  if (idade < HORAS_DA_JANELA['48h'].ate * HORA_MS) return { result: 'esperando', reason: null, reach: null, baseline: null, proxima: new Date(primeira) };
  const propria = o.publicacoes.find((p) => p.id === o.mediaId);
  const outras = o.publicacoes.filter((p) => p.id !== o.mediaId);
  const numeros: NumerosDaMedida =
    propria && propria.metrics_read_at
      ? { ...NUMEROS_VAZIOS, reach: propria.reach, views: propria.views, likes: propria.likes, comments: propria.comments, shares: propria.shares, saves: propria.saved }
      : NUMEROS_VAZIOS;
  const comNumeros = outras.filter((p) => p.kind === o.kind && p.metrics_read_at !== null && p.reach !== null).length;
  const base = numeros.reach === null ? { motivo: 'sem_raio_x', publicacoes: null } : baseDoRaioX(outras.length ? raioX(outras, o.fuso, diaNoFuso(o.agora, o.fuso), o.agora) : null, o.kind, 'alcance', comNumeros);
  const conta = contaDaMedida('alcance', numeros, base);
  const proxima = idade < HORAS_DA_JANELA['7d'].ate * HORA_MS ? new Date(o.publicadoEm.getTime() + HORAS_DA_JANELA['7d'].ate * HORA_MS) : null;
  return { result: conta.resultado, reason: conta.motivo, reach: conta.valor, baseline: conta.base, proxima };
}
