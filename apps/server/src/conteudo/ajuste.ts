import { prazoDaFoto } from '../ai/estrategista/conteudo.js';
import { canonicalJson, sha256 } from '../audit/audit.js';
import { DIFERENCA_DO_SELO, faixaDoHorario, faixaEmPalavras, formatoNoPlural, formatoNoSingular, ORDEM_DAS_FAIXAS, osDoFormato, type Selo } from './medida.js';
import { mesmoProduto, midiaServe, segundaDaSemana, semanasDoPlano, somarDias } from './pecas.js';
import type { FaixaDeHora } from './raio-x.js';
import { type Conferencia, type ContextoDasRegras, conferirItens, type ItemProposto } from './regras.js';

// O ajuste da semana do plano de conteúdo (PC8, parte 1; `plano-conteudo.md` §7.5; D-PC-28, aprovada com o protótipo
// P47). Toda segunda às 9h, no fuso da loja, o código aplica as regras do "o que mudar" sobre as medidas da marca (D-PC-27)
// e propõe mudanças concretas no resto do plano, só nas semanas cujo lote ainda não abriu (o lote aberto já tem as peças
// feitas: mexer nele desfaria o que a pessoa vai aprovar):
//   - `formato_abaixo`: o formato do feed que ficou abaixo da média da conta (20% ou mais) em cada uma das 3 últimas
//     semanas perde espaço: metade dos itens dele que faltam (arredondando para cima) vira o formato do feed que rendeu
//     mais nessas semanas, quando a mídia do item serve a ele;
//   - `hora_que_rendeu`: a faixa de hora que rendeu mais nas 4 últimas semanas ganha espaço: metade dos itens que faltam
//     na faixa que rendeu menos passa para o horário mais usado na melhor, quando a diferença é de 20 pontos ou mais;
//   - `tema_que_foi_bem`: o item do feed que ficou mais acima da média nas 2 últimas semanas volta, com outra foto (do
//     mesmo produto em Fotos, livre pela R4) ou uma "Foto a produzir", no primeiro item que ainda pode mudar.
// Cada mudança diz a regra que a puxou, com os números, e passa pelas regras R1 a R7 (`conferirItens`) sobre o plano
// inteiro: a que reprova o item, ou faz reprovar outro que passava, fica de fora. O Story fica fora das três regras (o
// papel dele é outro: o link do perfil e o cupom, §4.5). Contas puras, sem banco e sem IA; nada publica nem gasta: a
// pessoa aprova com um clique, e o que já foi aprovado só muda com outra aprovação.
// Com a função `criacao_ia` (PC13; D-PC-74), as peças do calendário inteiro nascem com ele: o lote aberto deixa de segurar o
// ajuste, e o que segura é a peça APROVADA (o post agendado). O item com a peça feita e ainda não aprovada muda, e só a peça
// dele é refeita (o pedido sai de Aprovações; `PlanoDeConteudoService.refazerPecaDoItem`).

export const REGRAS_DO_AJUSTE = ['formato_abaixo', 'hora_que_rendeu', 'tema_que_foi_bem'] as const;
export type RegraDoAjuste = (typeof REGRAS_DO_AJUSTE)[number];
export const FORMATOS_DO_FEED = ['reels', 'carrossel', 'foto'] as const;
export type FormatoDoFeed = (typeof FORMATOS_DO_FEED)[number];
export type Mix = Record<'reels' | 'carrossel' | 'foto' | 'story', number>;

/** As semanas que a regra do formato olha, antes da segunda do ajuste. */
export const SEMANAS_DO_FORMATO = 3;
/** As semanas que a regra da hora olha. */
export const SEMANAS_DA_HORA = 4;
/** As semanas em que se procura o tema que foi bem. */
export const SEMANAS_DO_TEMA = 2;
/** Itens medidos que uma faixa de hora precisa para entrar na conta. */
export const ITENS_POR_FAIXA = 2;
/** Quantas fotos de Fotos se tentam, pela R4, antes da "Foto a produzir" no tema que volta. */
export const FOTOS_DO_TEMA = 3;
/** O teto de cada formato no mix (o do pedido do plano). */
const TETO_DO_MIX: Readonly<Mix> = { reels: 31, carrossel: 31, foto: 31, story: 93 };
/** O ajuste vence na segunda seguinte, nesta hora (a do próximo ajuste). */
export const HORA_DO_AJUSTE = '09:00';

export type FotoAProduzir = { what: string; format: string; due: string };

/** Um item aprovado do plano, como o ajuste lê. */
export type ItemDoAjuste = {
  id: string;
  day: string;
  time: string;
  format: 'reels' | 'carrossel' | 'foto' | 'story';
  pillar: string;
  metric: string;
  photoId: string | null;
  /** O tipo da mídia de Fotos do item, pronta e não apagada (`foto_produto` ou `video`); nulo sem ela. */
  photoKind: string | null;
  photoToProduce: FotoAProduzir | null;
  idea: string;
  cta: string | null;
  productCode: string | null;
  dateRef: string | null;
  why: string;
  trialReel: boolean;
  /** A peça do item (PC6): nula enquanto a semana dele não abriu. */
  pieceStatus: string | null;
  /**
   * A peça do item já foi aprovada por uma pessoa (PC13): o post agendado, saindo ou publicado, pelo "Aprovar e agendar"
   * ou por Aprovações. Só conta com a função `criacao_ia` (`EntradaDoAjuste.refazerPecas`): é o que o ajuste não muda.
   */
  pecaAprovada?: boolean;
};

/** A medida final de um item da marca (a de 7 dias, ou a de 48 horas) com o selo, como o ajuste lê. */
export type MedidaDoAjuste = {
  itemId: string;
  day: string;
  time: string;
  format: string;
  pillar: string;
  productCode: string | null;
  idea: string;
  cta: string | null;
  photoId: string | null;
  /** O produto escrito em Fotos na foto do item (para achar outra do mesmo produto). */
  photoProduct: string | null;
  metric: string;
  result: Selo;
  diffPct: number;
  value: number;
  baseline: number;
};

/** Uma foto pronta de Fotos, na ordem em que o ajuste a oferece (as que nunca saíram primeiro). */
export type FotoDoAjuste = { id: string; kind: string; product: string | null };

export type EntradaDoAjuste = {
  /** A segunda-feira do ajuste e o dia de hoje, no fuso da loja. */
  semana: string;
  hoje: string;
  plano: { de: string; ate: string; mix: Mix };
  /** Os itens aprovados do plano, de todas as semanas. */
  itens: readonly ItemDoAjuste[];
  /** As segundas-feiras das semanas do plano cujo lote já abriu (PC6). */
  semanasAbertas: ReadonlySet<string>;
  /** As medidas finais dos itens da marca nas 4 semanas antes da segunda do ajuste (de qualquer plano). */
  medidas: readonly MedidaDoAjuste[];
  fotos: readonly FotoDoAjuste[];
  /** O contexto das regras R1 a R7 (o mix vem do plano e muda com o ajuste). */
  ctx: Omit<ContextoDasRegras, 'mix'>;
  /** A montagem do Reels é possível (a R8; a função `video_montado`)? Com ela, a foto serve ao Reels, como na peça. */
  montagem?: boolean;
  /**
   * A função `criacao_ia` (PC13; D-PC-74): as peças do calendário inteiro nascem com ele, então o lote aberto não segura
   * mais o ajuste. Com ela, o ajuste muda também o item cuja peça já foi feita e ainda não foi aprovada (a peça é refeita
   * depois, só a dele), em todas as semanas a partir da segunda do ajuste; o item com a peça aprovada fica como está.
   */
  refazerPecas?: boolean;
};

/** O que muda num item (só os campos que mudam; os nomes são os da API). */
export type CamposDoItem = {
  format?: string;
  time?: string;
  pillar?: string;
  product_code?: string | null;
  idea?: string;
  cta?: string | null;
  photo_id?: string | null;
  photo_to_produce?: FotoAProduzir | null;
  date_ref?: string | null;
  why?: string;
};

export type MudancaDoAjuste = {
  item_id: string;
  day: string;
  rule: RegraDoAjuste;
  kind: 'formato' | 'hora' | 'tema';
  before: CamposDoItem;
  after: CamposDoItem;
  /** A frase da regra, com os números (do código). */
  reason: string;
  /** Depois da decisão: `aplicada` ou `pulada` (com o motivo); nulo enquanto espera. */
  outcome: 'aplicada' | 'pulada' | null;
  skipped_reason: string | null;
};

export type NotaDaRegra = { rule: RegraDoAjuste; changes: number; note: string };

export type BaseDoAjuste = {
  measured_items: number;
  formats: Array<{ format: string; weeks: Array<{ start: string; items: number; diff_pct: number | null }>; below_3_weeks: boolean }>;
  bands: Array<{ band: string; items: number; diff_pct: number }>;
  winner: { item_id: string; day: string; metric: string; value: number; baseline: number; diff_pct: number } | null;
};

export type PropostaDoAjuste = {
  /** As segundas-feiras das semanas que o ajuste pode mudar. */
  semanas: string[];
  mudancas: MudancaDoAjuste[];
  regras: NotaDaRegra[];
  base: BaseDoAjuste;
  mixDepois: Mix;
};

const umaCasa = (n: number): number => Math.round(n * 10) / 10;
const media = (v: readonly number[]): number => v.reduce((t, n) => t + n, 0) / v.length;
const ddmm = (dia: string): string => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
const porDiaEHora = (a: { day: string; time: string; id?: string }, b: { day: string; time: string; id?: string }): number =>
  a.day.localeCompare(b.day) || a.time.localeCompare(b.time) || (a.id ?? '').localeCompare(b.id ?? '');
const doFeed = (formato: string): formato is FormatoDoFeed => (FORMATOS_DO_FEED as readonly string[]).includes(formato);
const nomeDoFormato = (f: string): string => formatoNoPlural(f);
/** A diferença em palavras ("12% acima", "35% abaixo", "na média"). */
export function diferencaEmPalavras(d: number): string {
  const n = `${Math.abs(umaCasa(d)).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
  return d > 0 ? `${n} acima` : d < 0 ? `${n} abaixo` : 'na média';
}
const curto = (t: string, max: number): string => {
  const limpo = t.replace(/\s+/g, ' ').trim();
  return Array.from(limpo).length <= max ? limpo : `${Array.from(limpo).slice(0, max - 1).join('')}…`;
};
const juntar = (partes: readonly string[]): string => (partes.length <= 1 ? (partes[0] ?? '') : `${partes.slice(0, -1).join(', ')} e ${partes.at(-1)}`);
const maiuscula = (t: string): string => (t ? `${t.charAt(0).toUpperCase()}${t.slice(1)}` : t);

/**
 * As semanas que o ajuste pode mudar: as do plano, a partir da segunda do ajuste, cujo lote ainda não abriu. Com a função
 * `criacao_ia` (`refazerPecas`), todas a partir da segunda do ajuste: o lote aberto não segura mais (o item é que diz).
 */
export function semanasQueMudam(e: Pick<EntradaDoAjuste, 'semana' | 'plano' | 'semanasAbertas' | 'refazerPecas'>): string[] {
  return semanasDoPlano(e.plano.de, e.plano.ate).filter((s) => s >= e.semana && (e.refazerPecas === true || !e.semanasAbertas.has(s)));
}

/**
 * O item ainda pode mudar: a semana dele não abriu, a peça não começou e o dia é depois de hoje. Com a função
 * `criacao_ia` (`refazerPecas`): a peça ainda não foi aprovada (feita ou não, ela é refeita) e o dia é depois de hoje.
 */
function podeMudar(i: ItemDoAjuste, semanas: ReadonlySet<string>, e: Pick<EntradaDoAjuste, 'hoje' | 'refazerPecas'>): boolean {
  if (i.day <= e.hoje || !semanas.has(segundaDaSemana(i.day))) return false;
  return e.refazerPecas === true ? i.pecaAprovada !== true : i.pieceStatus === null;
}

/** O mix depois das mudanças de formato: cada uma tira um do formato de antes e põe um no de depois (D-PC-21). */
export function mixDepois(mix: Mix, mudancas: readonly MudancaDoAjuste[]): Mix {
  let novo: Mix = { ...mix };
  for (const m of mudancas) {
    if (m.kind !== 'formato' || !m.before.format || !m.after.format) continue;
    novo = mixComOFormato(novo, m.before.format as keyof Mix, m.after.format as keyof Mix);
  }
  return novo;
}

/** O mix com um item que troca de formato (o ajuste e a edição do item, PC14): um a menos no de antes, um a mais no de depois. */
export function mixComOFormato(mix: Mix, de: keyof Mix, para: keyof Mix): Mix {
  if (de === para) return { ...mix };
  return { ...mix, [de]: Math.max(0, mix[de] - 1), [para]: Math.min(TETO_DO_MIX[para], mix[para] + 1) };
}

/** O item com a mudança aplicada (só os campos que ela muda). */
export function itemComAMudanca(i: ItemDoAjuste, m: MudancaDoAjuste | undefined, kindDaFoto?: string | null): ItemDoAjuste {
  if (!m) return i;
  const a = m.after;
  return {
    ...i,
    ...(a.format !== undefined ? { format: a.format as ItemDoAjuste['format'] } : {}),
    ...(a.time !== undefined ? { time: a.time } : {}),
    ...(a.pillar !== undefined ? { pillar: a.pillar } : {}),
    ...(a.product_code !== undefined ? { productCode: a.product_code } : {}),
    ...(a.idea !== undefined ? { idea: a.idea } : {}),
    ...(a.cta !== undefined ? { cta: a.cta } : {}),
    ...(a.photo_id !== undefined ? { photoId: a.photo_id, photoKind: a.photo_id === null ? null : (kindDaFoto ?? i.photoKind) } : {}),
    ...(a.photo_to_produce !== undefined ? { photoToProduce: a.photo_to_produce } : {}),
    ...(a.date_ref !== undefined ? { dateRef: a.date_ref } : {}),
    ...(a.why !== undefined ? { why: a.why } : {}),
  };
}

const paraProposto = (i: ItemDoAjuste): ItemProposto => ({
  day: i.day,
  time: i.time,
  format: i.format,
  pillar: i.pillar as ItemProposto['pillar'],
  photoId: i.photoId,
  photoToProduce: i.photoToProduce !== null,
  productCode: i.productCode,
  dateRef: i.dateRef,
  hashtags: 0,
});

/**
 * A conferência das mudanças pelas regras R1 a R7, uma por vez, sobre o plano inteiro: a mudança entra se o item dela
 * passa em todas e nenhum outro item que passava deixa de passar (a hora nova não pode cair a menos de 3 horas de outro
 * post do feed, por exemplo). O mix acompanha as mudanças de formato (R3).
 */
export function conferenciaDoAjuste(itens: readonly ItemDoAjuste[], ctx: Omit<ContextoDasRegras, 'mix'>, mix: Mix) {
  let aceitas: MudancaDoAjuste[] = [];
  const rodar = (lista: readonly MudancaDoAjuste[]): Map<string, { ok: boolean; checks: Conferencia[] }> => {
    const porItem = new Map(lista.map((m) => [m.item_id, m]));
    const atuais = itens.map((i) => itemComAMudanca(i, porItem.get(i.id))).sort(porDiaEHora);
    const r = conferirItens(atuais.map(paraProposto), { ...ctx, mix: mixDepois(mix, lista) });
    return new Map(atuais.map((i, k) => [i.id, { ok: r[k]!.ok, checks: r[k]!.checks }]));
  };
  let atual = rodar([]);
  return {
    tentar(m: MudancaDoAjuste): { ok: true } | { ok: false; motivos: string[] } {
      const proxima = rodar([...aceitas, m]);
      const alvo = proxima.get(m.item_id);
      const quebrou = [...atual.entries()].filter(([id, c]) => id !== m.item_id && c.ok && !proxima.get(id)?.ok).map(([id]) => id);
      if (!alvo?.ok || quebrou.length) {
        const motivos = (alvo?.checks ?? []).filter((c) => !c.ok).map((c) => `${c.rule}: ${c.note}`);
        return { ok: false, motivos: quebrou.length ? [...motivos, `outro item deixaria de passar nas regras (${quebrou.length})`] : motivos };
      }
      aceitas = [...aceitas, m];
      atual = proxima;
      return { ok: true };
    },
    aceitas: (): MudancaDoAjuste[] => aceitas,
    /** Como cada item fica com as mudanças aceitas (as conferências de agora). */
    situacao: (): Map<string, { ok: boolean; checks: Conferencia[] }> => atual,
  };
}

type Conferidor = ReturnType<typeof conferenciaDoAjuste>;

/**
 * A mídia do item serve ao formato novo? A foto de Fotos, pelo tipo (a R8: a foto serve ao Reels com a montagem
 * possível, e o item vira o Reels montado); a "Foto a produzir" vira a do formato novo.
 */
function midiaAceita(i: ItemDoAjuste, formato: string, montagem: boolean): boolean {
  if (i.photoId !== null) return i.photoKind !== null && midiaServe(formato, i.photoKind, montagem);
  return i.photoToProduce !== null;
}

const tipoDoFormato = (formato: string): string => (formato === 'reels' ? 'video' : 'foto');

// ------------------------------------------------------------ regra 1: o formato abaixo da conta perde espaço

function regraDoFormato(e: EntradaDoAjuste, semanas: ReadonlySet<string>, conf: Conferidor, usados: Set<string>, base: BaseDoAjuste): { mudancas: MudancaDoAjuste[]; nota: string } {
  const olhadas = Array.from({ length: SEMANAS_DO_FORMATO }, (_, k) => somarDias(e.semana, -7 * (SEMANAS_DO_FORMATO - k)));
  const medidas = e.medidas.filter((m) => doFeed(m.format) && olhadas.includes(segundaDaSemana(m.day)));
  const comMedida = olhadas.filter((s) => medidas.some((m) => segundaDaSemana(m.day) === s)).length;
  const formatos = FORMATOS_DO_FEED.map((f) => {
    const doFormato = medidas.filter((m) => m.format === f);
    const weeks = olhadas.map((s) => {
      const ms = doFormato.filter((m) => segundaDaSemana(m.day) === s);
      return { start: s, items: ms.length, diff_pct: ms.length ? umaCasa(media(ms.map((m) => m.diffPct))) : null };
    });
    return {
      format: f,
      weeks,
      below_3_weeks: weeks.every((w) => w.diff_pct !== null && w.diff_pct <= -DIFERENCA_DO_SELO),
      media: doFormato.length ? umaCasa(media(doFormato.map((m) => m.diffPct))) : null,
    };
  });
  base.formats = formatos.map(({ format, weeks, below_3_weeks }) => ({ format, weeks, below_3_weeks }));
  if (comMedida < SEMANAS_DO_FORMATO) {
    const quantas = comMedida === 0 ? 'nenhuma semana medida' : comMedida === 1 ? 'só 1 semana medida' : `só ${comMedida} semanas medidas`;
    return { mudancas: [], nota: `Ainda não se aplica: ${quantas} das ${SEMANAS_DO_FORMATO} que a regra olha.` };
  }
  const abaixo = formatos.filter((f) => f.below_3_weeks);
  if (!abaixo.length) return { mudancas: [], nota: `Nenhum formato do feed ficou abaixo da média da conta em cada uma das ${SEMANAS_DO_FORMATO} últimas semanas.` };
  const mudancas: MudancaDoAjuste[] = [];
  const notas: string[] = [];
  for (const f of abaixo) {
    const semanasDele = juntar(f.weeks.map((w) => diferencaEmPalavras(w.diff_pct!)));
    const ficaram = `${maiuscula(osDoFormato(f.format))} ficaram abaixo da média da conta nas ${SEMANAS_DO_FORMATO} últimas semanas (${semanasDele})`;
    const destino = formatos
      .filter((g) => g.format !== f.format && !g.below_3_weeks && g.media !== null && g.media > -DIFERENCA_DO_SELO)
      .sort((a, b) => b.media! - a.media! || FORMATOS_DO_FEED.indexOf(a.format) - FORMATOS_DO_FEED.indexOf(b.format))[0];
    if (!destino) {
      notas.push(`${ficaram}, mas nenhum outro formato do feed tem medida acima disso para receber o espaço.`);
      continue;
    }
    const candidatos = e.itens.filter((i) => i.format === f.format && !usados.has(i.id) && podeMudar(i, semanas, e) && midiaAceita(i, destino.format, e.montagem ?? false)).sort(porDiaEHora);
    if (!candidatos.length) {
      notas.push(`${ficaram}, mas as semanas que ainda podem mudar não têm ${nomeDoFormato(f.format)} que possam virar ${nomeDoFormato(destino.format)}.`);
      continue;
    }
    const alvo = Math.ceil(candidatos.length / 2);
    const reason = `${ficaram}; ${osDoFormato(destino.format)} ficaram ${diferencaEmPalavras(destino.media!)}. O formato abaixo da conta perde espaço.`;
    let feitas = 0;
    for (const c of candidatos) {
      if (feitas >= alvo) break;
      const m: MudancaDoAjuste = {
        item_id: c.id,
        day: c.day,
        rule: 'formato_abaixo',
        kind: 'formato',
        before: { format: c.format, ...(c.photoToProduce ? { photo_to_produce: c.photoToProduce } : {}) },
        after: { format: destino.format, ...(c.photoToProduce ? { photo_to_produce: { ...c.photoToProduce, format: tipoDoFormato(destino.format) } } : {}) },
        reason,
        outcome: null,
        skipped_reason: null,
      };
      if (conf.tentar(m).ok) {
        feitas += 1;
        usados.add(c.id);
        mudancas.push(m);
      }
    }
    notas.push(
      feitas
        ? `${ficaram}: ${feitas} de ${candidatos.length} que faltam ${feitas === 1 ? 'vira' : 'viram'} ${formatoNoSingularDoDestino(destino.format, feitas)}.`
        : `${ficaram}, mas nenhuma troca para ${nomeDoFormato(destino.format)} cabe nas regras do plano (R1 a R7).`,
    );
  }
  return { mudancas, nota: notas.join(' ') };
}

const formatoNoSingularDoDestino = (formato: string, n: number): string => (n === 1 ? formatoNoSingular(formato) : nomeDoFormato(formato));

// ------------------------------------------------------------ regra 2: a hora que rendeu mais ganha espaço

function regraDaHora(e: EntradaDoAjuste, semanas: ReadonlySet<string>, conf: Conferidor, usados: Set<string>, base: BaseDoAjuste): { mudancas: MudancaDoAjuste[]; nota: string } {
  const de = somarDias(e.semana, -7 * SEMANAS_DA_HORA);
  const ate = somarDias(e.semana, -1);
  const medidas = e.medidas.filter((m) => doFeed(m.format) && m.day >= de && m.day <= ate);
  const faixas = ORDEM_DAS_FAIXAS.map((band) => {
    const ms = medidas.filter((m) => faixaDoHorario(m.time) === band);
    return { band, items: ms.length, diff_pct: ms.length ? umaCasa(media(ms.map((m) => m.diffPct))) : 0, ms };
  }).filter((f) => f.items > 0);
  base.bands = faixas.map(({ band, items, diff_pct }) => ({ band, items, diff_pct }));
  const contam = faixas.filter((f) => f.items >= ITENS_POR_FAIXA);
  if (contam.length < 2) {
    return { mudancas: [], nota: `Ainda não se aplica: a regra pede 2 faixas de hora com pelo menos ${ITENS_POR_FAIXA} itens do feed medidos cada, nas ${SEMANAS_DA_HORA} últimas semanas.` };
  }
  const melhor = [...contam].sort((a, b) => b.diff_pct - a.diff_pct || ORDEM_DAS_FAIXAS.indexOf(a.band) - ORDEM_DAS_FAIXAS.indexOf(b.band))[0]!;
  const pior = [...contam].sort((a, b) => a.diff_pct - b.diff_pct || ORDEM_DAS_FAIXAS.indexOf(a.band) - ORDEM_DAS_FAIXAS.indexOf(b.band))[0]!;
  const nomeMelhor = faixaEmPalavras(melhor.band as FaixaDeHora);
  const nomePior = faixaEmPalavras(pior.band as FaixaDeHora);
  if (melhor.diff_pct - pior.diff_pct < DIFERENCA_DO_SELO) {
    return {
      mudancas: [],
      nota: `As faixas de hora ficaram perto: os itens ${nomeMelhor} ficaram ${diferencaEmPalavras(melhor.diff_pct)} e os ${nomePior}, ${diferencaEmPalavras(pior.diff_pct)} (menos de ${DIFERENCA_DO_SELO} pontos de diferença).`,
    };
  }
  // O horário mais usado entre os itens medidos da melhor faixa (no empate, o mais cedo).
  const vezes = new Map<string, number>();
  for (const m of melhor.ms) vezes.set(m.time, (vezes.get(m.time) ?? 0) + 1);
  const horario = [...vezes.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]![0];
  const candidatos = e.itens
    .filter((i) => doFeed(i.format) && !usados.has(i.id) && podeMudar(i, semanas, e) && faixaDoHorario(i.time) === pior.band && i.time !== horario)
    .sort(porDiaEHora);
  if (!candidatos.length) {
    return { mudancas: [], nota: `Os itens ${nomeMelhor} renderam mais, mas as semanas que ainda podem mudar não têm item do feed ${nomePior}.` };
  }
  const alvo = Math.ceil(candidatos.length / 2);
  const reason = `Os itens do feed ${nomeMelhor} ficaram ${diferencaEmPalavras(melhor.diff_pct)} da média da conta nas ${SEMANAS_DA_HORA} últimas semanas, e os ${nomePior}, ${diferencaEmPalavras(pior.diff_pct)}. A hora que rendeu mais ganha espaço.`;
  const mudancas: MudancaDoAjuste[] = [];
  for (const c of candidatos) {
    if (mudancas.length >= alvo) break;
    const m: MudancaDoAjuste = { item_id: c.id, day: c.day, rule: 'hora_que_rendeu', kind: 'hora', before: { time: c.time }, after: { time: horario }, reason, outcome: null, skipped_reason: null };
    if (conf.tentar(m).ok) {
      usados.add(c.id);
      mudancas.push(m);
    }
  }
  return {
    mudancas,
    nota: mudancas.length
      ? `Os itens ${nomeMelhor} renderam mais (${diferencaEmPalavras(melhor.diff_pct)}) que os ${nomePior} (${diferencaEmPalavras(pior.diff_pct)}): ${mudancas.length} de ${candidatos.length} itens ${nomePior} passam para as ${horario}.`
      : `Os itens ${nomeMelhor} renderam mais, mas nenhuma mudança para as ${horario} cabe nas regras do plano (R1 a R7).`,
  };
}

// ------------------------------------------------------------ regra 3: o tema que foi bem volta com outra foto

const NOME_DA_METRICA: Readonly<Record<string, string>> = {
  alcance: 'alcance',
  envios: 'envios por mil alcançados',
  salvos: 'salvos por mil alcançados',
  comentarios: 'comentários por mil alcançados',
  pedidos: 'pedidos pelo link',
  seguidores: 'seguidores',
};

function regraDoTema(e: EntradaDoAjuste, semanas: ReadonlySet<string>, conf: Conferidor, usados: Set<string>, base: BaseDoAjuste): { mudancas: MudancaDoAjuste[]; nota: string } {
  const de = somarDias(e.semana, -7 * SEMANAS_DO_TEMA);
  const ate = somarDias(e.semana, -1);
  const acima = e.medidas
    .filter((m) => doFeed(m.format) && m.result === 'acima' && m.day >= de && m.day <= ate)
    .sort((a, b) => b.diffPct - a.diffPct || b.day.localeCompare(a.day) || a.itemId.localeCompare(b.itemId));
  if (!acima.length) return { mudancas: [], nota: `Nenhum item do feed ficou acima da média da conta nas ${SEMANAS_DO_TEMA} últimas semanas.` };
  // O tema que já volta no plano (a mesma ideia num item que ainda vem) não volta de novo.
  const vem = new Set(e.itens.filter((i) => i.day > e.hoje).map((i) => i.idea));
  const v = acima.find((m) => !vem.has(m.idea));
  if (!v) return { mudancas: [], nota: 'O tema que foi melhor já volta no plano.' };
  base.winner = { item_id: v.itemId, day: v.day, metric: v.metric, value: v.value, baseline: v.baseline, diff_pct: v.diffPct };
  const candidatos = e.itens.filter((i) => doFeed(i.format) && !usados.has(i.id) && podeMudar(i, semanas, e) && i.idea !== v.idea).sort(porDiaEHora);
  const tema = `O tema de ${ddmm(v.day)} ("${curto(v.idea, 80)}")`;
  if (!candidatos.length) return { mudancas: [], nota: `${tema} foi bem, mas as semanas que ainda podem mudar não têm item do feed para recebê-lo.` };
  const reason = `${tema} ficou ${diferencaEmPalavras(v.diffPct)} da média da conta em ${NOME_DA_METRICA[v.metric] ?? v.metric}. O tema que foi bem volta com outra foto.`;
  for (const c of candidatos) {
    const fotos = v.photoProduct
      ? e.fotos.filter((f) => f.id !== v.photoId && midiaServe(c.format, f.kind, e.montagem ?? false) && mesmoProduto(f.product, v.photoProduct)).slice(0, FOTOS_DO_TEMA)
      : [];
    const antes: CamposDoItem = {
      pillar: c.pillar,
      product_code: c.productCode,
      idea: c.idea,
      cta: c.cta,
      photo_id: c.photoId,
      photo_to_produce: c.photoToProduce,
      date_ref: c.dateRef,
      why: c.why,
    };
    const depois = (fotoId: string | null): CamposDoItem => ({
      pillar: v.pillar,
      product_code: v.productCode,
      idea: v.idea,
      cta: v.cta,
      photo_id: fotoId,
      photo_to_produce: fotoId
        ? null
        : { what: curto(`Outra foto ${v.photoProduct ? `de ${v.photoProduct}` : `para "${v.idea}"`}`, 200), format: tipoDoFormato(c.format), due: prazoDaFoto(c.day, e.hoje) },
      // A data de antes não volta (ela já passou).
      date_ref: null,
      why: curto(reason, 600),
    });
    const opcoes: Array<{ m: MudancaDoAjuste; foto: string | null }> = [...fotos.map((f) => f.id), null].map((foto) => ({
      foto,
      m: { item_id: c.id, day: c.day, rule: 'tema_que_foi_bem', kind: 'tema', before: antes, after: depois(foto), reason, outcome: null, skipped_reason: null },
    }));
    for (const o of opcoes) {
      if (!conf.tentar(o.m).ok) continue;
      usados.add(c.id);
      return { mudancas: [o.m], nota: `${tema} volta em ${ddmm(c.day)}, ${o.foto ? 'com outra foto de Fotos' : 'com uma foto a produzir'}.` };
    }
  }
  return { mudancas: [], nota: `${tema} foi bem, mas nenhuma volta dele cabe nas regras do plano (R1 a R7).` };
}

/**
 * O ajuste da semana: as três regras, na ordem (o formato, a hora, o tema), cada item mudado no máximo uma vez, e cada
 * mudança conferida pelas regras R1 a R7 sobre o plano inteiro. Sem mudança nenhuma, a proposta volta vazia (o ajuste
 * fica `sem_mudanca`, com a nota de cada regra).
 */
export function proporAjuste(e: EntradaDoAjuste): PropostaDoAjuste {
  const semanas = semanasQueMudam(e);
  const abertas = new Set(semanas);
  const conf = conferenciaDoAjuste(e.itens, e.ctx, e.plano.mix);
  const usados = new Set<string>();
  const base: BaseDoAjuste = { measured_items: e.medidas.length, formats: [], bands: [], winner: null };
  const regras: NotaDaRegra[] = [];
  const mudancas: MudancaDoAjuste[] = [];
  if (!semanas.length) {
    return {
      semanas,
      mudancas,
      regras: REGRAS_DO_AJUSTE.map((rule) => ({ rule, changes: 0, note: 'Não há semana do plano que ainda possa mudar: os lotes das que faltam já abriram.' })),
      base,
      mixDepois: { ...e.plano.mix },
    };
  }
  for (const [rule, regra] of [
    ['formato_abaixo', regraDoFormato],
    ['hora_que_rendeu', regraDaHora],
    ['tema_que_foi_bem', regraDoTema],
  ] as const) {
    const r = regra(e, abertas, conf, usados, base);
    mudancas.push(...r.mudancas);
    regras.push({ rule, changes: r.mudancas.length, note: r.nota });
  }
  mudancas.sort((a, b) => a.day.localeCompare(b.day) || a.item_id.localeCompare(b.item_id));
  return { semanas, mudancas, regras, base, mixDepois: mixDepois(e.plano.mix, mudancas) };
}

/** O hash do que a pessoa vê e aprova: o plano, a semana, as mudanças (o antes e o depois) e o mix depois. */
export function hashDoAjuste(planId: string, semana: string, mudancas: readonly MudancaDoAjuste[], mix: Mix): string {
  return sha256(
    canonicalJson({
      plan_id: planId,
      week_start: semana,
      changes: mudancas.map((m) => ({ item_id: m.item_id, rule: m.rule, kind: m.kind, before: m.before, after: m.after })),
      mix_after: mix,
    }),
  );
}

/** O ajuste vence na segunda seguinte, às 9h (a hora do próximo ajuste, D-PC-28). */
export const segundaSeguinte = (semana: string): string => somarDias(semana, 7);

/**
 * Na aprovação: as mudanças que ainda valem e as que ficam de fora, com o motivo. A mudança fica de fora quando o item
 * não está mais como estava (`item_mudou`), quando a semana dele abriu ou a peça começou depois da proposta
 * (`semana_abriu`) ou quando ela não cabe mais nas regras R1 a R7 com o plano de agora (`regras`). Com a função
 * `criacao_ia` (`refazerPecas`), o item cuja peça foi aprovada depois da proposta fica de fora com `peca_aprovada`.
 */
export function mudancasQueValem(
  mudancas: readonly MudancaDoAjuste[],
  e: Pick<EntradaDoAjuste, 'semana' | 'hoje' | 'plano' | 'itens' | 'semanasAbertas' | 'ctx' | 'refazerPecas'>,
): { aplicadas: MudancaDoAjuste[]; puladas: Array<{ mudanca: MudancaDoAjuste; motivo: string }>; conferencias: Map<string, Conferencia[]> } {
  const semanas = new Set(semanasQueMudam(e));
  const porId = new Map(e.itens.map((i) => [i.id, i]));
  const conf = conferenciaDoAjuste(e.itens, e.ctx, e.plano.mix);
  const aplicadas: MudancaDoAjuste[] = [];
  const puladas: Array<{ mudanca: MudancaDoAjuste; motivo: string }> = [];
  for (const m of mudancas) {
    const i = porId.get(m.item_id);
    if (!i || !igualAoAntes(i, m.before)) {
      puladas.push({ mudanca: m, motivo: 'item_mudou' });
      continue;
    }
    if (!podeMudar(i, semanas, e)) {
      puladas.push({ mudanca: m, motivo: e.refazerPecas === true && i.pecaAprovada === true ? 'peca_aprovada' : 'semana_abriu' });
      continue;
    }
    if (!conf.tentar(m).ok) {
      puladas.push({ mudanca: m, motivo: 'regras' });
      continue;
    }
    aplicadas.push(m);
  }
  // As conferências R1 a R7 de agora dos itens que mudam: vão para o item, como as do calendário.
  const situacao = conf.situacao();
  const conferencias = new Map(aplicadas.map((m) => [m.item_id, situacao.get(m.item_id)?.checks ?? []]));
  return { aplicadas, puladas, conferencias };
}

/** O item está como estava quando o ajuste foi proposto (os campos de antes da mudança). */
function igualAoAntes(i: ItemDoAjuste, antes: CamposDoItem): boolean {
  const agora: Record<string, unknown> = {
    format: i.format,
    time: i.time,
    pillar: i.pillar,
    product_code: i.productCode,
    idea: i.idea,
    cta: i.cta,
    photo_id: i.photoId,
    photo_to_produce: i.photoToProduce,
    date_ref: i.dateRef,
    why: i.why,
  };
  return Object.entries(antes).every(([k, v]) => canonicalJson(agora[k] ?? null) === canonicalJson(v ?? null));
}
