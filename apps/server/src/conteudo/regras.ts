// As regras do plano de conteúdo que o código confere antes de qualquer item chegar à pessoa (plano de conteúdo, seção
// 7.3; PC5, parte 1). O Estrategista propõe; o código diz o que pode (D-PC-2). Contas puras, sem banco e sem IA: o
// serviço traz o contexto (a cota da Meta, o que já está agendado, as fotos usadas, os produtos à venda, as datas). Cada
// item sai com a lista das regras: `ok` ou a falha em palavras, e o `checks` dele vai para o banco como foi conferido.

/** Um item proposto (o que o Estrategista monta). */
export type ItemProposto = {
  day: string;
  time: string;
  format: 'reels' | 'carrossel' | 'foto' | 'story';
  pillar: 'produto' | 'bastidor' | 'prova' | 'oferta' | 'data' | 'comunidade';
  photoId: string | null;
  photoToProduce: boolean;
  productCode: string | null;
  dateRef: string | null;
  hashtags: number;
};

/** O que já existe e o que pode, na hora da conferência. */
export type ContextoDasRegras = {
  /** O intervalo do plano (AAAA-MM-DD). */
  from: string;
  to: string;
  /** A cota de publicações da Meta por 24 horas (o que sobra), conferida dia a dia; nula quando não se sabe. */
  quotaLeft: number | null;
  /** O teto por dia e o espaço mínimo entre posts do feed, em minutos (D-PC-21). */
  cap: { feed: number; stories: number; feedGapMin: number };
  /** Os posts do feed e os Stories já agendados ou publicados nos dias do plano (fora do plano). */
  scheduled: ReadonlyArray<{ day: string; time: string; format: 'feed' | 'story' }>;
  /**
   * O último dia em que cada foto saiu (no Instagram ou no Liame), pelo id da foto. Com as quase iguais (PC3, parte 1;
   * D-PC-37), é o último dia do grupo inteiro: quem monta o contexto já junta.
   */
  photosUsed: ReadonlyMap<string, string>;
  /**
   * O grupo das quase iguais de cada foto que tem (o id da foto → a chave do grupo): na R4, as fotos do mesmo grupo são a
   * mesma foto também dentro do plano (D-PC-37). Sem ela, cada foto é ela mesma.
   */
  photoGroup?: ReadonlyMap<string, string>;
  /** Os produtos à venda pelo código do Regem; nulo quando o Liame ainda não lê o cardápio (a R7 vira aviso). */
  productsForSale: ReadonlySet<string> | null;
  /** As datas que o plano pode citar (a chave de cada uma, do calendário do Liame e do Pulso). */
  datesAllowed: ReadonlySet<string>;
  /** Quantos de cada formato o plano pediu (D-PC-21). */
  mix: Readonly<Record<'reels' | 'carrossel' | 'foto' | 'story', number>>;
};

export type Regra = 'R1' | 'R2' | 'R3' | 'R4' | 'R5' | 'R6' | 'R7';
export type Conferencia = { rule: Regra; ok: boolean; note: string };

/** A janela do dia em que o post pode sair (a regra que já existe). */
export const HORA_MINIMA = 8;
export const HORA_MAXIMA = 22;
/** A mesma foto não volta antes disto (R4). */
export const DIAS_SEM_REPETIR_FOTO = 21;
/** Até 5 hashtags por post (R2; o Instagram limita a 5 desde dezembro de 2025). */
export const HASHTAGS_MAX = 5;

const minutos = (hora: string): number => {
  const [h, m] = hora.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

// ------------------------------------------------------------ R8 · Mídia do formato (PC12, parte 1; §18.5)

/**
 * A marca do item do calendário que leva foto num Reels (`content_plan_item.template`, "o modelo de montagem" da §7.2;
 * migration 0190): a peça dele sai como o vídeo montado com fotos (Z15), pedido pela peça da semana.
 */
export const MODELO_DA_MONTAGEM = 'montagem';

/** O item é o Reels com foto, que sai como o vídeo montado? O modelo de montagem dele, ou nulo nos outros. */
export const modeloDoItem = (formato: string, tipo: string | null | undefined): typeof MODELO_DA_MONTAGEM | null =>
  formato === 'reels' && tipo === 'foto_produto' ? MODELO_DA_MONTAGEM : null;

/** O texto numa linha só, sem os espaços repetidos. */
const numaLinha = (texto: string): string => texto.replace(/\s+/g, ' ').trim();

/** O texto numa linha, cortado até `max` letras sem partir a palavra (sem espaço antes do corte, corta no limite). */
export function cortarNaPalavra(texto: string, max: number): string {
  const t = numaLinha(texto);
  const letras = Array.from(t);
  if (letras.length <= max) return t;
  const corte = letras.slice(0, max + 1).join('');
  const espaco = corte.lastIndexOf(' ');
  return (espaco > 0 ? corte.slice(0, espaco) : letras.slice(0, max).join('')).trim();
}

/** Quantos dias de calendário de `a` até `b` (positivo quando `b` é depois). */
export function diasEntre(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
}

const doFeed = (f: ItemProposto['format']): boolean => f !== 'story';

/**
 * Confere os itens propostos, na ordem dada. Devolve, para cada item, a lista das regras. A cota e o teto contam também
 * o que o próprio plano já pôs antes, então a ordem importa: os itens vêm por dia e hora.
 */
export function conferirItens(itens: readonly ItemProposto[], ctx: ContextoDasRegras): Array<{ index: number; checks: Conferencia[]; ok: boolean }> {
  const porDia = new Map<string, { feed: number; stories: number; horasDoFeed: number[] }>();
  for (const s of ctx.scheduled) {
    const d = porDia.get(s.day) ?? { feed: 0, stories: 0, horasDoFeed: [] };
    if (s.format === 'feed') {
      d.feed += 1;
      d.horasDoFeed.push(minutos(s.time));
    } else d.stories += 1;
    porDia.set(s.day, d);
  }
  const fotosDoPlano = new Map<string, string>();
  const contagem: Record<ItemProposto['format'], number> = { reels: 0, carrossel: 0, foto: 0, story: 0 };

  return itens.map((item, index) => {
    const checks: Conferencia[] = [];
    const reg = (rule: Regra, ok: boolean, note: string) => checks.push({ rule, ok, note });

    // R1 · Hora: dentro da janela do dia.
    const h = minutos(item.time);
    reg('R1', h >= HORA_MINIMA * 60 && h <= HORA_MAXIMA * 60, h >= HORA_MINIMA * 60 && h <= HORA_MAXIMA * 60 ? 'Hora dentro da janela (8h às 22h)' : 'Fora da janela: o post sai entre 8h e 22h');

    // R2 · Limites: o teto do dia, o espaço entre posts do feed, a cota da Meta e as hashtags.
    const d = porDia.get(item.day) ?? { feed: 0, stories: 0, horasDoFeed: [] };
    const problemasR2: string[] = [];
    if (doFeed(item.format)) {
      if (d.feed >= ctx.cap.feed) problemasR2.push(`já há ${d.feed} post(s) do feed neste dia (o teto é ${ctx.cap.feed})`);
      const perto = d.horasDoFeed.find((outra) => Math.abs(outra - h) < ctx.cap.feedGapMin);
      if (perto !== undefined) problemasR2.push(`outro post do feed a menos de ${Math.round(ctx.cap.feedGapMin / 60)} h`);
    } else if (d.stories >= ctx.cap.stories) problemasR2.push(`já há ${d.stories} Story(s) neste dia (o teto é ${ctx.cap.stories})`);
    // A cota é por 24 horas: conta o que sai no mesmo dia (o agendado e o que o plano já pôs), nunca o plano inteiro.
    if (ctx.quotaLeft !== null && d.feed + d.stories >= ctx.quotaLeft) problemasR2.push('a cota da Meta de 24 horas acabou neste dia');
    if (item.hashtags > HASHTAGS_MAX) problemasR2.push(`${item.hashtags} hashtags (o máximo é ${HASHTAGS_MAX})`);
    reg('R2', problemasR2.length === 0, problemasR2.length ? `Fora dos limites: ${problemasR2.join('; ')}` : 'Dentro do teto, da cota e das hashtags');

    // R3 · Mix: o formato cabe no que o plano pediu.
    contagem[item.format] += 1;
    const pedido = ctx.mix[item.format] ?? 0;
    reg('R3', contagem[item.format] <= pedido, contagem[item.format] <= pedido ? `${contagem[item.format]} de ${pedido} do formato` : `Passou do mix: ${contagem[item.format]} de ${pedido} ${item.format}`);

    // R4 · Repetição: a mesma foto não volta em menos de 21 dias, nem duas vezes no plano. As quase iguais do mesmo grupo
    // são a mesma foto (D-PC-37): a chave do plano é o grupo.
    if (item.photoId) {
      const chave = ctx.photoGroup?.get(item.photoId) ?? item.photoId;
      const usada = ctx.photosUsed.get(item.photoId);
      const noPlano = fotosDoPlano.get(chave);
      const distancia = usada ? Math.abs(diasEntre(usada, item.day)) : null;
      const dentro = (distancia === null || distancia >= DIAS_SEM_REPETIR_FOTO) && (!noPlano || Math.abs(diasEntre(noPlano, item.day)) >= DIAS_SEM_REPETIR_FOTO);
      const mesma = ctx.photoGroup?.has(item.photoId) ? 'A mesma foto, ou uma quase igual,' : 'A mesma foto';
      reg('R4', dentro, dentro ? 'Foto livre (nada em menos de 21 dias)' : `${mesma} em menos de ${DIAS_SEM_REPETIR_FOTO} dias`);
      fotosDoPlano.set(chave, item.day);
    } else reg('R4', true, 'Sem foto escolhida (a produzir)');

    // R5 · Mídia real: foto de Fotos ou "Foto a produzir".
    const temMidia = item.photoId !== null || item.photoToProduce;
    reg('R5', temMidia, temMidia ? (item.photoId ? 'Com foto de Fotos' : 'Foto a produzir') : 'Sem mídia: escolha uma foto ou marque "Foto a produzir"');

    // R6 · Datas: só as das fontes.
    const dataOk = item.dateRef === null || ctx.datesAllowed.has(item.dateRef);
    reg('R6', dataOk, item.dateRef === null ? 'Sem data citada' : dataOk ? 'Data com fonte' : 'A data citada não está no calendário');

    // R7 · Produto: existe e está à venda.
    if (item.productCode === null) reg('R7', true, 'Sem produto citado');
    else if (ctx.productsForSale === null) reg('R7', true, 'O cardápio ainda não é lido: o Liame confere antes de publicar');
    else reg('R7', ctx.productsForSale.has(item.productCode), ctx.productsForSale.has(item.productCode) ? 'Produto à venda no Regem' : 'O produto está pausado ou não existe no Regem');

    // O item conta para os limites dos seguintes, mesmo com falha (a pessoa vê onde ele cai).
    if (doFeed(item.format)) {
      d.feed += 1;
      d.horasDoFeed.push(h);
    } else d.stories += 1;
    porDia.set(item.day, d);

    return { index, checks, ok: checks.every((c) => c.ok) };
  });
}
