import type { Tx } from '@liame/database';
import { type SQL, sql } from 'drizzle-orm';
import { funcionarioAtivo } from '../ai/registro/ativacao.js';
import { caracteres } from '../ai/social/post.js';
import { ITEM_NO_PEDIDO } from '../ai/social/post-contexto.js';
import { SOCIAL } from '../ai/social/prompt.js';
import { FLAG_DOS_POSTS } from '../connectors/meta/publicacao.js';
import type { FlagService } from '../flags/flag.service.js';
import { normalizar } from '../policy/texto.js';
import { FLAG_DO_VIDEO_MONTADO } from '../video/video-montado.service.js';
import { FLAG_DO_PLANO_DE_CONTEUDO } from './conteudo.service.js';
import { cortarNaPalavra, MODELO_DA_MONTAGEM, modeloDoItem } from './regras.js';

// As peças da semana (PC6, parte 1; `plano-conteudo.md` §7.4 e §13; D-PC-3, D-PC-22, D-PC-24 e D-PC-25). O Social media
// prepara a peça de cada item do calendário aprovado pelo caminho dos posts dele (o mesmo prompt, o mesmo contexto e a
// mesma conferência); as peças de cada semana vão a Aprovações num lote. Aqui ficam as contas puras da semana, do prazo da
// "Foto a produzir", da mídia que serve a cada formato e do item como vai ao Social media, e o que desliga as peças.
//
// A semana vai de segunda a domingo, no fuso da loja do plano. O dia do lote é 5 dias antes da semana (D-PC-25), e o
// prazo da "Foto a produzir" é a véspera do lote (D-PC-24: até o fim do sexto dia antes da semana), como o Estrategista
// escreve no item (`prazoDaFoto` de `ai/estrategista/conteudo.ts`). A semana em que esse prazo já chegou quando o
// calendário é aprovado (a que começa em menos de 5 dias, em geral a primeira do plano) abre o lote na aprovação, para ele
// chegar em até 24 horas, e a foto vai até a véspera do item, às 14h.

/** O lote chega a Aprovações este tanto de dias antes da semana (D-PC-25). */
export const DIAS_ANTES_DO_LOTE = 5;
/** Na semana que abre na aprovação, a "Foto a produzir" vai até a véspera do item, nesta hora (D-PC-24). */
export const HORA_DO_PRAZO_NA_PRIMEIRA = '14:00';
/** Quantas peças a rotina prepara numa volta de uma semana: as outras ficam para a volta seguinte, logo depois. */
export const PECAS_POR_VOLTA = 6;
/** Tentativas antes de desistir de uma peça (a IA fora do ar, a resposta fora do formato, o post que não deu para criar). */
export const TENTATIVAS_DA_PECA = 3;
/** Com a função, a IA ou o Social media desligados, sem rede ou sem Minha marca: a vez volta depois disto. */
export const MINUTOS_DE_ESPERA_DA_PECA = 60;
/** O carrossel da peça: a foto do item e as de Fotos do mesmo produto, de 2 a 5 (`plano-conteudo.md` §13, PC6). */
export const FOTOS_NO_CARROSSEL_DA_PECA = { min: 2, max: 5 } as const;
/** O recorte do Instagram quando a foto não cabe nele: o centro, como o Liame faz sem a pessoa mexer (D-A6-21). */
export const RECORTE_DA_PECA = 50;

export const SITUACOES_DA_PECA = ['esperando', 'esperando_foto', 'pronta', 'barrada', 'fora', 'falhou'] as const;
export type SituacaoDaPeca = (typeof SITUACOES_DA_PECA)[number];
/** As situações em que a peça acabou: ela não volta para a fila. */
export const PECA_ACABOU: readonly SituacaoDaPeca[] = ['pronta', 'barrada', 'fora', 'falhou'];
/** As situações em que a peça ainda vai ser preparada. */
export const PECA_ESPERA: readonly SituacaoDaPeca[] = ['esperando', 'esperando_foto'];

export type FormatoDaPeca = 'foto' | 'carrossel' | 'reels' | 'story';
/** O tipo da mídia nas Fotos: a foto de produto ou o vídeo. */
export type TipoDaMidia = 'foto_produto' | 'video';

const DIA_MS = 86_400_000;
const meioDia = (dia: string): number => Date.parse(`${dia}T12:00:00Z`);

/** O dia tantos dias depois (antes, com `n` negativo): conta de calendário, sem fuso. */
export function somarDias(dia: string, n: number): string {
  return new Date(meioDia(dia) + n * DIA_MS).toISOString().slice(0, 10);
}

/** A segunda-feira da semana do dia (a semana vai de segunda a domingo). */
export function segundaDaSemana(dia: string): string {
  return somarDias(dia, -((new Date(meioDia(dia)).getUTCDay() + 6) % 7));
}

/** As segundas-feiras das semanas que o intervalo do plano toca, em ordem (de 1 a 6 semanas em até 31 dias). */
export function semanasDoPlano(de: string, ate: string): string[] {
  const semanas: string[] = [];
  for (let s = segundaDaSemana(de); s <= ate; s = somarDias(s, 7)) semanas.push(s);
  return semanas;
}

/** O primeiro e o último dia do plano dentro da semana. */
export function diasDaSemanaNoPlano(semana: string, plano: { de: string; ate: string }): { de: string; ate: string } {
  const fim = somarDias(semana, 6);
  return { de: semana > plano.de ? semana : plano.de, ate: fim < plano.ate ? fim : plano.ate };
}

/** O dia do lote da semana: 5 dias antes da segunda (D-PC-25). */
export const diaDoLote = (semana: string): string => somarDias(semana, -DIAS_ANTES_DO_LOTE);
/** A véspera do lote: o último dia para a "Foto a produzir" chegar (D-PC-24). */
export const vesperaDoLote = (semana: string): string => somarDias(semana, -DIAS_ANTES_DO_LOTE - 1);

const doisDigitos = (s: string): number | null => (s.length === 2 && [...s].every((c) => c >= '0' && c <= '9') ? Number(s) : null);

/** O deslocamento do fuso em minutos num instante ("GMT-03:00" → -180; "GMT" → 0). Lido por posição, sem expressão regular. */
function deslocamentoMin(instante: Date, fuso: string): number {
  const parte = new Intl.DateTimeFormat('en-US', { timeZone: fuso, timeZoneName: 'longOffset' }).formatToParts(instante).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT';
  if (parte.length !== 9 || !parte.startsWith('GMT') || parte.charAt(6) !== ':') return 0;
  const sinal = parte.charAt(3) === '-' ? -1 : parte.charAt(3) === '+' ? 1 : 0;
  const horas = doisDigitos(parte.slice(4, 6));
  const minutos = doisDigitos(parte.slice(7, 9));
  return sinal && horas !== null && minutos !== null ? sinal * (horas * 60 + minutos) : 0;
}

/** O instante do dia e da hora ('HH:MM') no fuso (duas leituras do deslocamento, para a virada de horário de verão). */
export function instanteLocal(dia: string, hora: string, fuso: string): Date {
  const comoUtc = Date.parse(`${dia}T${hora}:00Z`);
  const primeiro = comoUtc - deslocamentoMin(new Date(comoUtc), fuso) * 60_000;
  return new Date(comoUtc - deslocamentoMin(new Date(primeiro), fuso) * 60_000);
}

/** O dia do calendário (AAAA-MM-DD) de um instante, no fuso. */
export function diaNoFuso(instante: Date, fuso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instante);
}

/**
 * Quando o lote da semana abre (D-PC-25). Se no dia em que o calendário foi aprovado o prazo da foto já tinha chegado (a
 * véspera do lote ou depois: a semana começa em menos de 5 dias), a semana é "da aprovação": o lote abre na aprovação,
 * para chegar em até 24 horas. Nas outras, abre no começo do dia do lote, no fuso da loja.
 */
export function aberturaDoLote(semana: string, aprovadoEm: Date, fuso: string): { primeira: boolean; abre: Date } {
  const primeira = diaNoFuso(aprovadoEm, fuso) >= vesperaDoLote(semana);
  return { primeira, abre: primeira ? aprovadoEm : instanteLocal(diaDoLote(semana), '00:00', fuso) };
}

/**
 * O prazo da "Foto a produzir" de um item (D-PC-24): o fim da véspera do lote (o começo do dia do lote) ou, na semana da
 * aprovação, a véspera do item às 14h.
 */
export function prazoDaFotoDaPeca(diaDoItem: string, semana: string, primeira: boolean, fuso: string): Date {
  return primeira ? instanteLocal(somarDias(diaDoItem, -1), HORA_DO_PRAZO_NA_PRIMEIRA, fuso) : instanteLocal(diaDoLote(semana), '00:00', fuso);
}

/**
 * A mídia de Fotos serve ao formato? A foto e o carrossel levam foto; o Reels, vídeo; o Story, uma foto ou um vídeo (o
 * vídeo com a função `videos`, que o caminho do post confere). A R8 (`plano-conteudo.md` §18.5; PC12, parte 1): o Reels
 * com foto serve quando a montagem é possível (`montagem`: a função `video_montado` ligada), porque a peça dele vira o
 * vídeo montado com fotos (Z15); sem a montagem, o Reels só aceita vídeo.
 */
export function midiaServe(formato: string, tipo: string | null | undefined, montagem = false): boolean {
  if (tipo !== 'foto_produto' && tipo !== 'video') return false;
  if (formato === 'reels') return tipo === 'video' || montagem;
  if (formato === 'story') return true;
  return tipo === 'foto_produto';
}

/**
 * `midiaServe` no banco, para o filtro ir no `where` (os pedidos de "A produzir", PC3, parte 2): a mesma regra, com o
 * formato do item e o tipo da mídia como expressões SQL e a montagem lida antes pelo código. O tipo nulo (a mídia que não
 * está pronta) não serve. O teste confere as duas versões em todos os formatos, tipos e com e sem a montagem (V74).
 */
export function midiaServeNoBanco(formato: SQL, tipo: SQL, montagem = false): SQL {
  return sql`coalesce((${tipo}) in ('foto_produto', 'video') and ((${formato}) = 'story' or ((${formato}) = 'reels') = ((${tipo}) = 'video')
                      or ((${formato}) = 'reels' and ${montagem}::boolean)), false)`;
}

// ------------------------------------------------------------ o Reels montado com fotos (R8; PC12, parte 1)

/** A função do vídeo montado pelo Liame (Z15, `FLAG_DO_VIDEO_MONTADO`): sem ela, o Reels com foto não serve (a R8). */
export { FLAG_DO_VIDEO_MONTADO };
export { cortarNaPalavra, MODELO_DA_MONTAGEM, modeloDoItem };
/** Quantas fotos o vídeo montado do Reels leva: a foto do item primeiro e as do mesmo produto, livres pela R4. */
export const FOTOS_NA_MONTAGEM = { min: 3, max: 8 } as const;
/** O pedido do vídeo montado: o modelo do Liame que leva várias fotos ("Combo", sem a linha do preço), em pé, 15 s. */
export const PEDIDO_DA_MONTAGEM = { template: 'combo', format: '9x16', duration_s: 15 } as const;
/** A chamada do vídeo quando a do item não cabe nas 30 letras do modelo. */
export const CHAMADA_DA_MONTAGEM = 'Peça o seu';
/** Enquanto o vídeo é montado, a peça olha de novo depois disto (sem gastar tentativa). */
export const MINUTOS_DE_ESPERA_DA_MONTAGEM = 5;

/**
 * `modeloDoItem` no banco, para a gravação que muda o formato ou a mídia do item (a troca, o ajuste): o formato e a mídia
 * como vão ficar, em expressões SQL (a mesma regra; V74).
 */
export function modeloDoItemNoBanco(formato: SQL, foto: SQL): SQL {
  return sql`case when (${formato}) = 'reels' and exists (select 1 from liame.brand_photo f where f.id = (${foto}) and f.kind = 'foto_produto')
                  then ${MODELO_DA_MONTAGEM} else null end`;
}

/**
 * Os textos que o vídeo montado pode levar, na ordem em que são tentados (o primeiro que passa pelo Compliance vai): o
 * título é o produto (o nome do Regem ou o de Fotos), ou o nome da marca; a chamada é a do item, quando cabe nas 30 letras
 * do modelo, ou a padrão. Tudo por código, sem IA.
 */
export function textosDaMontagem(o: { produto: string | null; marca: string; chamada: string | null }): Array<{ title: string; cta: string }> {
  const titulo = cortarNaPalavra(o.produto?.trim() || o.marca, 40) || cortarNaPalavra(o.marca, 40);
  const chamada = o.chamada?.replace(/\s+/g, ' ').trim() ?? '';
  const opcoes = [
    ...(chamada && Array.from(chamada).length <= 30 ? [{ title: titulo, cta: chamada }] : []),
    { title: titulo, cta: CHAMADA_DA_MONTAGEM },
    { title: cortarNaPalavra(o.marca, 40), cta: CHAMADA_DA_MONTAGEM },
  ];
  return opcoes.filter((x, i) => x.title && opcoes.findIndex((y) => y.title === x.title && y.cta === x.cta) === i);
}

/** O tipo da mídia que o formato pede às Fotos quando a do item não serve (o Story procura foto). */
export const tipoQueOFormatoPede = (formato: string): TipoDaMidia => (formato === 'reels' ? 'video' : 'foto_produto');

/** O motivo do item que sai sem mídia que sirva, pelo formato. */
export const semMidiaQueSirva = (formato: string): string => (formato === 'reels' ? 'sem_video_que_sirva' : 'sem_foto_que_sirva');

/** O nome da data ligada ao item, com o dia (`origem:AAAA-MM-DD:nome` → "Dia do Hambúrguer (28/05)"); nulo sem fonte. */
export function nomeDaData(dateRef: string | null): string | null {
  if (!dateRef || dateRef.startsWith('?')) return null;
  const primeiro = dateRef.indexOf(':');
  const segundo = primeiro < 0 ? -1 : dateRef.indexOf(':', primeiro + 1);
  if (segundo < 0) return null;
  const dia = dateRef.slice(primeiro + 1, segundo);
  const nome = dateRef.slice(segundo + 1).trim();
  if (!nome) return null;
  return dia.length === 10 ? `${nome} (${dia.slice(8, 10)}/${dia.slice(5, 7)})` : nome;
}

/** O item do plano como vai ao Social media, no lugar do item da pauta (o mesmo prompt `social.post`). */
export interface ItemParaOSocial {
  ideia: string;
  chamada: string | null;
  pilar: string;
  /** O nome do produto no Regem (pelo código do item), quando o Liame o conhece. */
  produto: string | null;
  /** A data ligada, com o dia (`nomeDaData`). */
  data: string | null;
}

const umaLinha = (t: string): string => t.replace(/\s+/g, ' ').trim();

/**
 * O texto do "item da pauta" da peça: a ideia, a chamada, o pilar, o produto e a data, numa linha, até o teto que a
 * mensagem do Social media aceita (`ITEM_NO_PEDIDO`). A ideia vem primeiro e é o último corte: os complementos entram
 * inteiros enquanto cabem. É também a fonte da conferência (o que o texto pode afirmar: o número, a oferta, o "grátis").
 */
export function itemParaOSocial(i: ItemParaOSocial): string {
  const ideia = umaLinha(i.ideia);
  const extras = [i.chamada ? `Chamada: ${umaLinha(i.chamada)}` : null, `Pilar: ${i.pilar}`, i.produto ? `Produto: ${umaLinha(i.produto)}` : null, i.data ? `Data: ${umaLinha(i.data)}` : null].filter(
    (x): x is string => x !== null,
  );
  let texto = ideia;
  for (const extra of extras) {
    const com = `${texto} · ${extra}`;
    if (caracteres(com) <= ITEM_NO_PEDIDO) texto = com;
  }
  return caracteres(texto) <= ITEM_NO_PEDIDO ? texto : Array.from(texto).slice(0, ITEM_NO_PEDIDO).join('');
}

/** O produto escrito em Fotos, para comparar: sem acento, sem caixa e sem espaço repetido. */
const produtoComparavel = (p: string | null | undefined): string => normalizar(p ?? '').trim();

/** Duas fotos são do mesmo produto quando o produto escrito em Fotos é o mesmo (o carrossel da peça). */
export function mesmoProduto(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = produtoComparavel(a);
  return x.length > 0 && x === produtoComparavel(b);
}

/**
 * O produto da foto combina com o nome do produto do item (o Story que troca de foto sem o Social media): um contém o
 * outro, sem acento e sem caixa. Sem um dos dois, não combina.
 */
export function produtoCombina(nomeDoProduto: string | null | undefined, produtoDaFoto: string | null | undefined): boolean {
  const n = produtoComparavel(nomeDoProduto);
  const f = produtoComparavel(produtoDaFoto);
  return n.length > 0 && f.length > 0 && (n.includes(f) || f.includes(n));
}

/**
 * O que desliga as peças desta marca agora, como código, na ordem em que as chaves são conferidas: a função do plano de
 * conteúdo, a IA, a publicação pelo Liame e o Social media na marca. Nulo quando tudo está ligado. Na transação da empresa.
 */
export async function oQueDesligaAsPecas(tx: Tx, flags: FlagService, alvo: { tenantId: string; brandId: string }): Promise<string | null> {
  const contexto = flags.context({ tenantId: alvo.tenantId, brandId: alvo.brandId });
  const chaves: ReadonlyArray<readonly [string, string]> = [
    [FLAG_DO_PLANO_DE_CONTEUDO, 'funcao_desligada'],
    ['ia', 'ia_desligada'],
    [FLAG_DOS_POSTS, 'posts_desligados'],
  ];
  for (const [flag, motivo] of chaves) if (!(await flags.isEnabled(flag, contexto))) return motivo;
  if (!(await funcionarioAtivo(tx, { tenantId: alvo.tenantId, brandId: alvo.brandId, agentKey: SOCIAL.key, ativoPorPadrao: SOCIAL.ativoPorPadrao }))) return 'funcionario_desligado';
  return null;
}

/**
 * O nome do produto pelo código do Regem, como as vendas o escrevem (o pedido confirmado mais novo dos últimos 90 dias da
 * marca); nulo sem venda com o código. A peça usa o nome no pedido ao Social media, e as peças do plano o mostram na falha
 * do produto fora de venda da conferência antes de publicar (PC14). Na transação de quem chama.
 */
export async function nomeDoProdutoNoBanco(tx: Tx, brandId: string, codigo: string, agora: Date): Promise<string | null> {
  const r = await tx.execute<{ name: string }>(sql`
    select i.name from liame.order_item_fact i join liame.order_fact o on o.id = i.order_id
     where o.brand_id = ${brandId} and i.product_external_id = ${codigo} and i.removed_at is null
       and o.confirmed_at >= ${agora.toISOString()}::timestamptz - interval '90 days'
     order by o.confirmed_at desc
     limit 1`);
  return r.rows[0]?.name?.trim() || null;
}

/** Os nomes de vários produtos de uma vez (a mesma regra de `nomeDoProdutoNoBanco`), numa consulta; o código sem venda fica fora. */
export async function nomesDosProdutosNoBanco(tx: Tx, brandId: string, codigos: readonly string[], agora: Date): Promise<Map<string, string>> {
  const unicos = [...new Set(codigos)];
  if (!unicos.length) return new Map();
  const r = await tx.execute<{ code: string; name: string }>(sql`
    select distinct on (i.product_external_id) i.product_external_id as code, i.name from liame.order_item_fact i join liame.order_fact o on o.id = i.order_id
     where o.brand_id = ${brandId} and i.product_external_id in ${unicos} and i.removed_at is null
       and o.confirmed_at >= ${agora.toISOString()}::timestamptz - interval '90 days'
     order by i.product_external_id, o.confirmed_at desc`);
  return new Map(r.rows.filter((l) => l.name?.trim()).map((l) => [l.code, l.name.trim()]));
}
