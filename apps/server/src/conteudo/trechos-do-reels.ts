import { VIDEO_CUTS_LIMITS, VIDEO_MOMENTS_TITLE, VIDEO_TEMPLATE_RULES, type VideoCut } from '@liame/contracts';
import { conferirCortes, LIMITES_DOS_CORTES, type MotivoDaRecusaDosCortes, TOTAL_DOS_CORTES } from '../ai/social/cortes.js';
import { CHAMADA_DA_MONTAGEM, cortarNaPalavra } from './pecas.js';

// O Reels com os melhores trechos dos vídeos da marca, por código e sem IA (Z16 na peça da semana; PC12, parte 2;
// `plano-conteudo.md` §18.3, item 2). Os trechos de cada vídeo de Fotos já vêm lidos pelo serviço de montagem (PC3, parte 4;
// `liame.brand_photo_segment`, migration 0184): o começo e o fim pela troca de cena, a nota da troca (`cut_score`) e o
// som. Aqui o código escolhe os melhores, monta os cortes que somam a duração do modelo e põe as legendas (o produto, a
// marca e a chamada do item); a régua dos cortes (`conferirCortes`, a mesma do pedido da pessoa) confere tudo antes da
// fila. Nenhum quadro vai a fornecedor de modelo: a IA só entra no pedido dos cortes da tela (Política 7.18). Contas puras.

/** O pedido do vídeo com os trechos: o modelo "Os melhores momentos" do Liame, em pé, 15 s (como o das fotos), sem som. */
export const PEDIDO_DOS_TRECHOS = { template: 'momentos', format: '9x16', duration_s: 15 } as const;
/** Até quantos vídeos do produto entram (o modelo leva de 1 a 4). */
export const VIDEOS_NOS_TRECHOS = VIDEO_TEMPLATE_RULES.momentos.max;
/** O título que o modelo grava (ele não leva título nem chamada: cada corte leva a legenda dele). */
export const TITULO_DOS_TRECHOS = VIDEO_MOMENTS_TITLE;
/** A legenda de cada corte por código: no tamanho que o Social media escreve (a régua aceita até 40). */
const LEGENDA_MAXIMA = LIMITES_DOS_CORTES.legendaPedida;

/**
 * A nota do trecho, de 0 a 100: a troca de cena no começo dele (`cut_score`, a conta do `scdet`; nula no primeiro trecho,
 * que começa no começo do vídeo e vale 0) pesa 60%, e o som, 40% (forte 100, médio 66, baixo 33, sem som 0): o trecho que
 * começa numa troca forte e tem som (a chapa, o corte, o balcão) é o que mais acontece.
 */
export const PESOS_DA_NOTA = { cena: 0.6, som: 0.4 } as const;
export const PONTOS_DO_SOM: Readonly<Record<string, number>> = { forte: 100, medio: 66, baixo: 33, sem_som: 0 };

/** Um trecho lido de um vídeo (uma linha de `brand_photo_segment`). */
export type TrechoDoVideo = { posicao: number; inicioMs: number; fimMs: number; notaDaCena: number | null; som: string };
/** Um vídeo de Fotos com a duração e os trechos dele. */
export type VideoComTrechos = { id: string; duracaoMs: number; trechos: readonly TrechoDoVideo[] };
/** Um corte escolhido: o vídeo (a posição em `videos`, a partir de 0), o começo e o fim em milissegundos. */
export type TrechoEscolhido = { video: number; inicioMs: number; fimMs: number };
/** Os cortes escolhidos e os vídeos de onde saem (só os que deram corte), na ordem do vídeo montado. */
export type PlanoDosTrechos = { videos: string[]; trechos: TrechoEscolhido[]; totalMs: number };

/** A nota do trecho pelos pesos (`PESOS_DA_NOTA`). */
export function notaDoTrecho(t: Pick<TrechoDoVideo, 'notaDaCena' | 'som'>): number {
  return PESOS_DA_NOTA.cena * (t.notaDaCena ?? 0) + PESOS_DA_NOTA.som * (PONTOS_DO_SOM[t.som] ?? 0);
}

/** O passo do encurtamento do total: um décimo de segundo, como a régua arredonda os tempos da IA. */
const PASSO_MS = 100;

/**
 * Os melhores trechos para o vídeo de `duracaoS` segundos, de até 4 vídeos (os primeiros da lista, que tenham pelo menos 3
 * segundos): os trechos de pelo menos 1,5 s, da maior nota para a menor (empate: o vídeo que vem antes, depois o começo),
 * cada um cortado em até 8 s pelo meio dele (sem atravessar a troca de cena), até a soma chegar à duração ou dar 6 cortes.
 * Passando da duração, o corte mais longo encurta um décimo por vez (nunca abaixo de 1,5 s). Na ordem do vídeo montado:
 * os vídeos pela melhor nota de cada um e, dentro do vídeo, pelo tempo (a história que o próprio vídeo conta). Nulo quando
 * não dá 2 cortes nem 80% da duração (os trechos não bastam). Dois cortes nunca se cruzam: cada um fica dentro de um
 * trecho, e os trechos de um vídeo não se cruzam.
 */
export function escolherOsTrechos(videos: readonly VideoComTrechos[], duracaoS: number = PEDIDO_DOS_TRECHOS.duration_s): PlanoDosTrechos | null {
  const alvo = duracaoS * 1000;
  const minimo = LIMITES_DOS_CORTES.corteMinimoS * 1000;
  const maximo = LIMITES_DOS_CORTES.corteMaximoS * 1000;
  const usaveis = videos.filter((v) => v.duracaoMs >= VIDEO_CUTS_LIMITS.minVideoMs).slice(0, VIDEOS_NOS_TRECHOS);
  const candidatos = usaveis
    .flatMap((v, vi) =>
      v.trechos.map((t) => ({ vi, inicio: Math.max(0, t.inicioMs), fim: Math.min(t.fimMs, v.duracaoMs), nota: notaDoTrecho(t) })),
    )
    .filter((c) => c.fim - c.inicio >= minimo)
    .sort((a, b) => b.nota - a.nota || a.vi - b.vi || a.inicio - b.inicio);
  const escolhidos: Array<{ vi: number; inicio: number; fim: number; tamanho: number }> = [];
  let total = 0;
  for (const c of candidatos) {
    if (escolhidos.length >= LIMITES_DOS_CORTES.maximo || total >= alvo) break;
    const tamanho = Math.min(c.fim - c.inicio, maximo);
    escolhidos.push({ vi: c.vi, inicio: c.inicio, fim: c.fim, tamanho });
    total += tamanho;
  }
  if (escolhidos.length < LIMITES_DOS_CORTES.minimo || total < alvo * TOTAL_DOS_CORTES.minimoDaDuracao) return null;
  while (total > alvo) {
    let i = -1;
    for (const [k, e] of escolhidos.entries()) if (e.tamanho - PASSO_MS >= minimo && (i < 0 || e.tamanho > escolhidos[i]!.tamanho)) i = k;
    if (i < 0) break;
    const passo = Math.min(PASSO_MS, total - alvo);
    escolhidos[i]!.tamanho -= passo;
    total -= passo;
  }
  // A lista está na ordem da nota: o primeiro corte de cada vídeo dá a ordem dos vídeos.
  const ordem = [...new Set(escolhidos.map((e) => e.vi))];
  escolhidos.sort((a, b) => ordem.indexOf(a.vi) - ordem.indexOf(b.vi) || a.inicio - b.inicio);
  return {
    videos: ordem.map((vi) => usaveis[vi]!.id),
    trechos: escolhidos.map((e) => {
      const inicio = e.inicio + Math.floor((e.fim - e.inicio - e.tamanho) / 2);
      return { video: ordem.indexOf(e.vi), inicioMs: inicio, fimMs: inicio + e.tamanho };
    }),
    totalMs: total,
  };
}

/**
 * As legendas por código, na ordem em que são tentadas (a primeira que passa pela régua vai): o primeiro corte com o nome
 * do produto (o do Regem ou o de Fotos; sem ele, o nome da marca), o último com a chamada do item (quando cabe) ou a
 * padrão ("Peça o seu"), e os do meio alternando o nome da marca e o do produto. Tudo cortado na palavra, no tamanho que o
 * Social media escreve. Sem IA: os nomes são dados da marca e a chamada é a do item, que o calendário já conferiu.
 */
export function legendasDosTrechos(cortes: number, o: { produto: string | null; marca: string; chamada: string | null }): string[][] {
  const marca = cortarNaPalavra(o.marca, LEGENDA_MAXIMA);
  const produto = cortarNaPalavra(o.produto?.trim() ?? '', LEGENDA_MAXIMA);
  const chamada = o.chamada?.replace(/\s+/g, ' ').trim() ?? '';
  const chamadas = [...(chamada && Array.from(chamada).length <= LEGENDA_MAXIMA ? [chamada] : []), CHAMADA_DA_MONTAGEM];
  const comecos = [...new Set([produto, marca].filter((x) => x.length > 0))];
  const opcoes: string[][] = [];
  for (const comeco of comecos) {
    const outro = comeco === marca ? produto || marca : marca;
    for (const fim of chamadas) {
      const meio = Array.from({ length: Math.max(0, cortes - 2) }, (_, i) => (i % 2 === 0 ? outro : comeco));
      opcoes.push(cortes <= 1 ? [comeco] : [comeco, ...meio, fim]);
    }
  }
  return opcoes.filter((x, i) => opcoes.findIndex((y) => y.join('|') === x.join('|')) === i);
}

/** Por que o vídeo com os trechos não sai: os trechos não bastam, ou a régua recusou os cortes com todas as legendas. */
export type MotivoSemTrechos = 'poucos_trechos' | 'cortes_recusados';

/**
 * Os cortes do vídeo com os trechos, prontos para a fila: os melhores trechos (`escolherOsTrechos`) com a primeira série de
 * legendas (`legendasDosTrechos`) que passa pela régua dos cortes, com o autor `pessoa` (como o pedido de montagem e os
 * textos do vídeo montado com fotos: os nomes e a chamada não são números a conferir). O que vai à fila é o conferido.
 */
export function cortesDosTrechos(
  videos: readonly VideoComTrechos[],
  textos: { produto: string | null; marca: string; chamada: string | null },
  ofertas: readonly string[],
  daMarca: { fatos: string; proibidas: string[]; concorrentes: string[] },
): { ok: true; mediaIds: string[]; cortes: VideoCut[] } | { ok: false; motivo: MotivoSemTrechos; recusa: MotivoDaRecusaDosCortes | null } {
  const plano = escolherOsTrechos(videos);
  if (!plano) return { ok: false, motivo: 'poucos_trechos', recusa: null };
  const duracao = new Map(videos.map((v) => [v.id, v.duracaoMs]));
  let recusa: MotivoDaRecusaDosCortes | null = null;
  for (const legendas of legendasDosTrechos(plano.trechos.length, textos)) {
    const c = conferirCortes(
      plano.trechos.map((t, i) => ({ video: t.video, inicioMs: t.inicioMs, fimMs: t.fimMs, legenda: legendas[i] ?? '' })),
      { duracaoS: PEDIDO_DOS_TRECHOS.duration_s, ofertas, videos: plano.videos.map((id) => ({ duracaoMs: duracao.get(id) ?? 0 })) },
      daMarca,
      'pessoa',
    );
    if (c.ok) {
      return { ok: true, mediaIds: plano.videos, cortes: c.cortes.map((k) => ({ media_id: plano.videos[k.video]!, start_ms: k.inicioMs, end_ms: k.fimMs, caption: k.legenda })) };
    }
    recusa = c.motivo;
  }
  return { ok: false, motivo: 'cortes_recusados', recusa };
}
