import type { ContentPlan, ContentPlanItem, ContentPlanPiece, EditContentPlanItemResponse } from '@liame/contracts';
import { oQueMudou } from '@/components/fotos/edicao';
import type { Problema } from '@/lib/api';
import { avisoDaEdicao, erroDaEdicao } from './decisao-textos';
import { ajustadaPeloPlano, CUSTO_DA_FOTO_DO_PLANO } from './ia-na-midia-textos';
import { OBJETIVOS, custoDeIa, dataEmPalavras, ehObjetivo, formatoDoItem, itemVale, nomeDaMetrica, nomeDoObjetivo, produtoEmPalavras } from './textos';

// "Ver" e "Analisar" por código (PC15, parte 1; §18.6 do `plano-conteudo.md`; o P51): tudo sai dos campos que o item, a
// peça e o plano já guardam, sem IA e sem prompt novo. O que só o Estrategista daria (a fonte exata de cada número do porquê,
// a parte de cada objetivo quando houver mais de um) fica de fora, e a tela não inventa.

type ItemDaMidia = Pick<ContentPlanItem, 'ai_media'>;
type PecaDaMidia = Pick<ContentPlanPiece, 'post'>;

/**
 * A mídia de IA do item (`ajustada`; a lista pode crescer): a da foto do item ou, quando ela não é de IA, a do post da peça
 * (a capa do Reels, uma foto do carrossel, o vídeo montado com uma foto ajustada). Nula sem mídia de IA.
 */
export function midiaDeIaDoItem(item: ItemDaMidia, peca?: PecaDaMidia | null): string | null {
  return item.ai_media?.kind ?? peca?.post?.ai_media ?? null;
}

// ------------------------------------------------------------------ a origem do material

/** De onde vem a mídia de cada item (§18.6): da marca, montada pelo Liame, ajustada com IA, criada com IA ou a pedir. */
export type Origem = 'marca' | 'montado' | 'ajustado' | 'criado' | 'falta';
export const ORIGENS: readonly Origem[] = ['marca', 'montado', 'ajustado', 'criado', 'falta'];
export const ROTULO_DA_ORIGEM: Readonly<Record<Origem, string>> = {
  marca: 'Da marca',
  montado: 'Montado pelo Liame',
  ajustado: 'Ajustado com IA',
  criado: 'Criado com IA',
  falta: 'A pedir',
};
const PARTE_DA_ORIGEM: Readonly<Record<Origem, readonly [string, string]>> = {
  marca: ['da marca', 'da marca'],
  montado: ['montada pelo Liame', 'montadas pelo Liame'],
  ajustado: ['ajustada com IA', 'ajustadas com IA'],
  criado: ['criada com IA', 'criadas com IA'],
  falta: ['a pedir', 'a pedir'],
};
/** As notas da peça que dizem o vídeo montado pelo Liame (o vídeo com as fotos e o dos melhores trechos). */
const NOTAS_DE_MONTAGEM = new Set(['video_montado', 'video_trechos']);

/**
 * A origem do item, pelo código: a mídia de IA primeiro (o que a IA ajustou ou criou); a "Foto a produzir" que ainda não
 * chegou (e o item sem mídia) é "a pedir"; o carrossel, o Reels montado com fotos (`montagem`, a R8) e o vídeo montado da
 * peça são "montado pelo Liame"; o resto é a mídia da marca como está (o P51: o Story com uma foto também).
 */
export function origemDoItem(
  item: Pick<ContentPlanItem, 'ai_media' | 'photo_id' | 'photo_to_produce' | 'format' | 'template'> & Partial<Pick<ContentPlanItem, 'ai_create'>>,
  peca?: Pick<ContentPlanPiece, 'post' | 'produced_photo_id' | 'notes'> | null,
): Origem {
  // A mídia criada do zero que está no item (a do plano, que entrou sozinha, ou a do "Usar esta imagem"; PC20), antes da peça.
  if (item.photo_id && item.ai_create?.media_id === item.photo_id) return 'criado';
  const ia = midiaDeIaDoItem(item, peca);
  if (ia) return ia === 'criada' ? 'criado' : 'ajustado';
  const chegou = !!peca?.produced_photo_id;
  if ((item.photo_to_produce || !item.photo_id) && !chegou) return 'falta';
  if (item.format === 'carrossel' || item.template === 'montagem' || peca?.notes.some((n) => NOTAS_DE_MONTAGEM.has(n))) return 'montado';
  return 'marca';
}

export type ContaDaOrigem = Record<Origem, number>;
const zerada = (): ContaDaOrigem => ({ marca: 0, montado: 0, ajustado: 0, criado: 0, falta: 0 });

/** "3 da marca · 2 montadas pelo Liame · 1 ajustada com IA" (só as partes com item). */
export function partesDaOrigem(o: ContaDaOrigem): string {
  return ORIGENS.filter((k) => o[k] > 0)
    .map((k) => `${o[k]} ${PARTE_DA_ORIGEM[k][o[k] === 1 ? 0 : 1]}`)
    .join(' · ');
}

// ------------------------------------------------------------------ "O que o plano cobre"

export type Cobertura = {
  /** Os itens que vão sair (sem os tirados). */
  total: number;
  /** O objetivo do plano (hoje, um só) e como ele é medido; as métricas dos itens, contadas. */
  objetivo: { nome: string; mede: string | null; metricas: Array<{ nome: string; n: number }> };
  origem: ContaDaOrigem;
  formatos: Array<{ formato: string; nome: string; n: number; origem: ContaDaOrigem }>;
  produtos: Array<{ nome: string; n: number }>;
  semProduto: number;
  datas: Array<{ texto: string; n: number }>;
};

const ORDEM_DOS_FORMATOS = ['reels', 'carrossel', 'foto', 'story'];

function contarPor<T>(lista: readonly T[], chave: (x: T) => string | null): Map<string, number> {
  const m = new Map<string, number>();
  for (const x of lista) {
    const k = chave(x);
    if (k !== null) m.set(k, (m.get(k) ?? 0) + 1);
  }
  return m;
}

/** A ordem estável das contagens: a maior primeiro; no empate, pelo nome. */
const pelaContagem = (a: { nome: string; n: number }, b: { nome: string; n: number }): number => b.n - a.n || a.nome.localeCompare(b.nome, 'pt-BR');

/**
 * "O que o plano cobre" (§18.6, "Analisar"), contado pelo código a partir dos itens que vão sair: o objetivo (um só por
 * plano, hoje) com as métricas dos itens, a origem do material, os formatos (cada um com a origem), os produtos (o nome do
 * ranking, quando a tela o tem) e as datas (com a origem de cada uma).
 */
export function oQueOPlanoCobre(
  itens: readonly ContentPlanItem[],
  pecas: ReadonlyMap<string, ContentPlanPiece> | null,
  plano: Pick<ContentPlan, 'objective'>,
  nomes: ReadonlyMap<string, string>,
): Cobertura {
  const valem = itens.filter(itemVale);
  const origemDe = (i: ContentPlanItem): Origem => origemDoItem(i, pecas?.get(i.id) ?? null);
  const origem = zerada();
  for (const i of valem) origem[origemDe(i)] += 1;
  const metricas = [...contarPor(valem, (i) => nomeDaMetrica(i.metric))].map(([nome, n]) => ({ nome, n })).sort(pelaContagem);
  const formatosVistos = [...new Set(valem.map((i) => i.format))].sort((a, b) => {
    const x = ORDEM_DOS_FORMATOS.indexOf(a);
    const y = ORDEM_DOS_FORMATOS.indexOf(b);
    return (x < 0 ? 99 : x) - (y < 0 ? 99 : y) || a.localeCompare(b);
  });
  const formatos = formatosVistos.map((formato) => {
    const doFormato = valem.filter((i) => i.format === formato);
    const o = zerada();
    for (const i of doFormato) o[origemDe(i)] += 1;
    return { formato, nome: formatoDoItem({ format: formato, trial_reel: false }).nome, n: doFormato.length, origem: o };
  });
  const produtos = [...contarPor(valem, (i) => (i.product_code ? produtoEmPalavras(i.product_code, nomes) : null))].map(([nome, n]) => ({ nome, n })).sort(pelaContagem);
  // As datas na ordem do calendário: o dia vem no meio da referência (`origem:AAAA-MM-DD:nome`).
  const comData = valem.filter((i) => dataEmPalavras(i.date_ref) !== null).sort((a, b) => (a.date_ref!.split(':')[1] ?? '').localeCompare(b.date_ref!.split(':')[1] ?? ''));
  const datas = [...contarPor(comData, (i) => dataEmPalavras(i.date_ref))].map(([texto, n]) => ({ texto, n }));
  return {
    total: valem.length,
    objetivo: { nome: nomeDoObjetivo(plano.objective), mede: ehObjetivo(plano.objective) ? OBJETIVOS[plano.objective].mede : null, metricas },
    origem,
    formatos,
    produtos,
    semProduto: valem.filter((i) => !i.product_code).length,
    datas,
  };
}

// ------------------------------------------------------------------ a gaveta do item

/** A original saiu de Fotos (a mesma frase do servidor, `ORIGINAL_SAIU`). */
export const ORIGINAL_SAIU = 'A foto original saiu de Fotos: não dá para voltar a ela. O item continua com a foto ajustada com IA.';

/**
 * "O que foi feito" na mídia ajustada, em palavras simples: das opções gravadas da edição (luz, fundo, enquadramento) e do
 * pedido. Com a foto ajustada pela IA do plano (PC15, parte 2), quem conferiu foi o Compliance da imagem, não uma pessoa.
 */
export function oQueFoiFeito(m: NonNullable<ContentPlanItem['ai_media']>, peloPlano = false): string[] {
  const mudou = oQueMudou(m.options);
  const quem = peloPlano ? 'A IA do plano ajustou a foto' : 'A IA ajustou a foto';
  return [
    mudou === 'só o pedido escrito' ? `${quem} só pelo pedido escrito.` : `${quem}: ${mudou}.`,
    ...(m.prompt ? [`${peloPlano ? 'O pedido ao editor' : 'O pedido escrito'}: “${m.prompt}”.`] : []),
    peloPlano
      ? 'O Compliance da imagem conferiu o antes e o depois: o produto igual, nenhuma pessoa criada e nenhum texto novo.'
      : 'Quem ajustou conferiu, em Fotos, que o produto continua igual.',
  ];
}

/** O aviso depois do "Usar o original" (a mesma edição do "Editar"): a foto que voltou e o que aconteceu com a peça. */
export function avisoDoOriginal(r: Pick<EditContentPlanItemResponse, 'changed' | 'piece' | 'unscheduled'>): string {
  return r.changed ? `A foto original voltou ao item: o post sai sem a marca de IA. ${avisoDaEdicao(r)}` : avisoDaEdicao(r);
}

/**
 * A recusa do "Usar o original" em uma frase, na gaveta: o 422 da reconferência com o motivo de cada campo (a original que
 * saiu de Fotos, a R4…), o 409 `plano-mudou` (a página lê de novo) e o resto como no "Editar".
 */
export function erroDoUsarOriginal(p: Problema): { texto: string; reler: boolean } {
  if (p.code === 'plano-mudou') return { texto: 'O calendário mudou desde que você abriu: a página leu de novo. Confira o item e use o original de novo.', reler: true };
  const e = erroDaEdicao(p);
  const campos = Object.values(e.campos);
  return { texto: campos.length ? `${e.topo} ${campos.join(' ')}` : e.topo, reler: e.reler };
}

/** Onde está a original: em Fotos (dá para voltar a ela) ou fora (não dá). */
export function fraseDoOriginal(m: Pick<NonNullable<ContentPlanItem['ai_media']>, 'original_id'>): string {
  return m.original_id ? 'A foto original continua em Fotos: com ela, o post sai sem a marca de IA.' : ORIGINAL_SAIU;
}

/**
 * De onde vem o porquê do item (§18.6, "Por que este item?"): o Estrategista escreveu o porquê com o que o plano leu ao
 * montar, e o código conferiu cada número antes de o item entrar. O que o item diz, pelo código: o produto (as vendas do
 * Regem) e a data (com a origem dela). A fonte de cada número não fica guardada no item.
 */
export function fonteDoPorque(item: Pick<ContentPlanItem, 'product_code' | 'date_ref'>, nomes: ReadonlyMap<string, string>): string {
  const doItem: string[] = [];
  const produto = produtoEmPalavras(item.product_code, nomes);
  if (produto) doItem.push(`as vendas do Regem (${produto}, no ranking dos produtos das 4 semanas antes do plano)`);
  const data = dataEmPalavras(item.date_ref);
  if (data) doItem.push(`a data: ${data}`);
  const base = 'O Estrategista escreveu o porquê com o que o plano leu ao montar (o raio-x do Instagram, as vendas do Regem, as datas), e o código conferiu que cada número tem origem nesses dados.';
  return doItem.length ? `${base} Neste item: ${doItem.join('; ')}.` : base;
}

/** O objetivo do item: o do plano (um só, hoje) e a métrica que mede o item. */
export function objetivoDoItem(item: Pick<ContentPlanItem, 'metric'>, plano: Pick<ContentPlan, 'objective'>): string {
  return `${nomeDoObjetivo(plano.objective)} · medido por: ${nomeDaMetrica(item.metric).toLocaleLowerCase('pt-BR')}`;
}

/**
 * O custo do item (§18.6), só com o que está gravado: a mídia (de Fotos ou montada pelo código não chama a IA; a ajustada
 * já estava em Fotos e não se paga de novo; a criada do zero foi feita para este item, fora de Fotos, com o custo gravado
 * nele — PC20) e o texto (o Story de vídeo sai sem texto; o de foto leva o texto curto do Social media na imagem desde a
 * PC19; o Story que os Stories desligados tiraram não pediu nada; o texto da pessoa monta a peça sem a IA; o resto é do
 * Social media, cujo custo não fica guardado por item). "Sem custo de IA" só quando é verdade (ERR-320): no Story, só com a
 * peça em vídeo ou tirada pelos Stories desligados; com a mídia criada para o item, nunca.
 */
export function custoDoItem(
  item: Pick<ContentPlanItem, 'ai_media' | 'photo_id' | 'photo_to_produce' | 'format' | 'template' | 'text_by_person'> & Partial<Pick<ContentPlanItem, 'ai_work' | 'ai_create'>>,
  peca: Pick<ContentPlanPiece, 'post' | 'produced_photo_id' | 'notes' | 'reason'> | null,
  plano: Pick<ContentPlan, 'ai_cost_usd'>,
): { semIa: boolean; texto: string } {
  const origem = origemDoItem(item, peca);
  // A foto ajustada pela IA do plano (PC15, parte 2) gastou a franquia e a IA aqui: nunca "sem custo de IA".
  if (ajustadaPeloPlano(item)) {
    const doTexto =
      item.format === 'story'
        ? 'O texto curto na imagem do Story é escrito pela IA (o Social media).'
        : item.text_by_person
          ? 'O texto é o seu: a peça é montada com ele, sem chamar a IA.'
          : 'O texto da peça é escrito pela IA (o Social media).';
    return { semIa: false, texto: `${CUSTO_DA_FOTO_DO_PLANO} ${doTexto}` };
  }
  const criada = origem === 'criado';
  const midia = criada
    ? midiaCriadaParaOItem(item.ai_create ?? null)
    : origem === 'ajustado'
      ? 'A mídia já estava em Fotos, ajustada com IA: usá-la aqui não chama a IA de novo.'
      : origem === 'montado'
        ? 'A mídia é montada pelo código do Liame, sem IA.'
        : origem === 'falta'
          ? 'A mídia vem da loja, sem IA.'
          : 'A mídia é de Fotos, sem IA.';
  // O texto que não chama a IA: "sem custo de IA" só sem a mídia criada para o item, que gastou IA aqui.
  const textoSemIa = (doTexto: string) => (criada ? { semIa: false, texto: `${midia} ${doTexto}` } : { semIa: true, texto: `Sem custo de IA neste item. ${midia} ${doTexto}` });
  const doPlano = custoDeIa(plano.ai_cost_usd);
  const doCalendario = doPlano ? ` Montar o plano custou ${doPlano}, para o calendário inteiro.` : '';
  if (item.format === 'story') {
    // Os Stories desligados tiram o Story antes da mídia e do texto (D-PC-95): nada foi pedido à IA para a peça dele.
    if (peca?.reason === 'stories_desligados') return textoSemIa('O Story ficou fora das peças com os Stories desligados: o texto na imagem não foi pedido à IA.');
    if (peca?.post?.media === 'video') return textoSemIa('O Story de vídeo sai sem texto.');
    return { semIa: false, texto: `${midia} No Story de foto, o texto curto na imagem é escrito pela IA (o Social media); o custo de cada texto não fica guardado no item.${doCalendario}` };
  }
  if (item.text_by_person) return textoSemIa('O texto é o seu: a peça é montada com ele, sem chamar a IA.');
  return { semIa: false, texto: `${midia} O texto da peça é escrito pela IA (o Social media); o custo de cada texto não fica guardado no item.${doCalendario}` };
}

/**
 * A mídia criada do zero para o item (PC20; A7, W15d e W15g): fica fora de Fotos e foi paga aqui — pela chave de IA da
 * empresa ou pela franquia do DMS Graph, com o custo em dólar (o gerador pela chave, a receita e a conferência) gravado no
 * item e somado no plano (`CriarDoZeroService.somarCusto`).
 */
function midiaCriadaParaOItem(c: ContentPlanItem['ai_create'] | null): string {
  const pelo = !c ? '' : c.source === 'graph' ? ', pela franquia do DMS Graph' : ', pela chave de IA da empresa';
  const usd = c && c.cost_usd_micros > 0 ? custoDeIa(c.cost_usd_micros / 1_000_000) : null;
  return `A mídia foi criada com IA para este item${pelo}${usd ? `: a IA da criação custou ${usd}, que já está no custo do plano` : ''}.`;
}
