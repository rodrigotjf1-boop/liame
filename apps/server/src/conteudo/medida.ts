import { FAIXAS_DE_HORA, type FaixaDeHora, faixaDaHora, MINIMO_POR_FORMATO, type RaioX } from './raio-x.js';

// A medida de cada item publicado do plano de conteúdo (PC8, parte 1; `plano-conteudo.md` §7.5; D-PC-27, aprovada com o
// protótipo P47): "Cada item é medido 48 horas e 7 dias depois, contra a métrica do objetivo dele e contra a conta no
// mesmo formato (a mediana do alcance e a média por mil alcançados do raio-x). 'Acima' com 20% ou mais, 'abaixo' com 20%
// ou menos, 'na média' no meio. O Story é lido antes de sumir (24 horas). Sem base no formato, o item mostra o número sem
// selo." Contas puras, sem banco e sem IA: o worker traz os números lidos da Meta, os pedidos pelo link e as publicações
// do raio-x; aqui saem o número da métrica, a base, o selo e a frase. Nunca se inventa número: sem ele, "sem número",
// com o motivo.

/** As janelas da medida: o Story antes de 24 horas; os outros formatos em 48 horas e em 7 dias. */
export const JANELAS = ['24h', '48h', '7d'] as const;
export type Janela = (typeof JANELAS)[number];

/**
 * Quando a medida de cada janela vence, em horas depois da publicação, e até quando a leitura dos números pode chegar. O
 * Story vence às 20 horas e espera até 23 (os números somem com ele, às 24); as outras esperam um dia a mais que a marca
 * (a rotina dos números lê de 24 em 24 horas, e a medida pede a leitura na hora da marca).
 */
export const HORAS_DA_JANELA: Readonly<Record<Janela, { vence: number; ate: number }>> = {
  '24h': { vence: 20, ate: 23 },
  '48h': { vence: 48, ate: 72 },
  '7d': { vence: 168, ate: 192 },
};

/** A diferença, em %, que separa "acima" e "abaixo" de "na média" (D-PC-27). */
export const DIFERENCA_DO_SELO = 20;
/** A medida que espera a leitura volta depois disto. */
export const MINUTOS_DE_ESPERA_DA_MEDIDA = 20;
/**
 * As esperas da medida que pede a leitura e ainda não a tem (PC8, arremate): 20 minutos, 1 hora e, depois, 3 horas de
 * cada vez. Com a Meta fora do ar (ou no limite), a leitura que a medida pede falha, e ela pedia de novo a cada 20
 * minutos até o prazo; a rotina dos números já tenta de novo em 1 hora por conta própria (`NOVA_TENTATIVA_MIN`).
 */
export const ESPERAS_DA_MEDIDA_MIN = [20, 60, 180] as const;

/**
 * Quando a medida que acabou de pedir a leitura volta (PC8, arremate): a espera cresce com o tempo desde a marca (20
 * minutos, 1 hora, 3 horas), sem passar do prazo da janela e sem deixar de pedir a leitura uma última vez antes dele, a
 * 20 minutos do prazo (o Story, às 22h40, antes de sumir às 24 horas). Pedida já nos últimos 40 minutos, esta é a última:
 * a medida volta no prazo, para medir ou ficar sem número. Entre um pedido e o seguinte, nunca menos de 20 minutos.
 */
export function voltaDaMedida(vence: Date, prazo: Date, agora: Date): Date {
  const minuto = 60_000;
  const ultimaChamada = prazo.getTime() - MINUTOS_DE_ESPERA_DA_MEDIDA * minuto;
  if (agora.getTime() >= ultimaChamada - MINUTOS_DE_ESPERA_DA_MEDIDA * minuto) return prazo;
  const passou = Math.max(0, agora.getTime() - vence.getTime());
  let acumulado = 0;
  let espera: number = ESPERAS_DA_MEDIDA_MIN[ESPERAS_DA_MEDIDA_MIN.length - 1]!;
  for (const e of ESPERAS_DA_MEDIDA_MIN) {
    if (passou < (acumulado + e) * minuto) {
      espera = e;
      break;
    }
    acumulado += e;
  }
  return new Date(Math.min(agora.getTime() + espera * minuto, ultimaChamada));
}
/** Com a função `plano_conteudo` desligada, a medida volta depois disto. */
export const HORAS_DE_ESPERA_DESLIGADA = 6;
/** Quantas medidas anteriores da marca fazem a base do Story e dos pedidos (as mais novas). */
export const MEDIDAS_DA_HISTORIA = 100;
/** Até quantos dias atrás vão as medidas anteriores que fazem a base. */
export const DIAS_DA_HISTORIA = 90;

export const FORMATOS_DO_PLANO = ['reels', 'carrossel', 'foto', 'story'] as const;
export type FormatoDoPlano = (typeof FORMATOS_DO_PLANO)[number];
export const METRICAS_DO_PLANO = ['alcance', 'envios', 'salvos', 'comentarios', 'seguidores', 'pedidos'] as const;
export type MetricaDoPlano = (typeof METRICAS_DO_PLANO)[number];
export type Selo = 'acima' | 'na_media' | 'abaixo';
export type Resultado = Selo | 'sem_media' | 'sem_numero';

/** As janelas que o formato tem (D-PC-27: o Story só antes de 24 horas). */
export function janelasDoFormato(formato: string): Janela[] {
  return formato === 'story' ? ['24h'] : ['48h', '7d'];
}

/** Os números de um item: os da Meta (pela rotina dos números) e os pedidos pelo link do post, quando há link. */
export type NumerosDaMedida = {
  reach: number | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  orders: number | null;
};

export const NUMEROS_VAZIOS: NumerosDaMedida = { reach: null, views: null, likes: null, comments: null, shares: null, saves: null, orders: null };

/** Inteiro não negativo, ou nulo (o que vem do jsonb da leitura). */
export const contagem = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : null);

const umaCasa = (n: number): number => Math.round(n * 10) / 10;
const porMil = (n: number, alcance: number): number => umaCasa((n * 1000) / alcance);

/** O campo dos números de cada métrica por mil alcançados. */
const CAMPO_DA_TAXA: Readonly<Record<'envios' | 'salvos' | 'comentarios', 'shares' | 'saves' | 'comments'>> = { envios: 'shares', salvos: 'saves', comentarios: 'comments' };

/**
 * O número da métrica do item: o alcance e os pedidos como vêm; os envios, os salvos e os comentários por mil alcançados
 * (como a Meta e o raio-x medem). Sem o número, o motivo: `sem_dados` (a Meta não deu), `sem_alcance` (alcance zero: por
 * mil não tem conta), `sem_link` (o post sem o link rastreado não tem pedido para contar) e `metrica_nao_lida` (os
 * seguidores ganhos por post: o Liame ainda não lê).
 */
export function valorDaMetrica(metrica: string, n: NumerosDaMedida): { valor: number } | { motivo: string } {
  switch (metrica) {
    case 'alcance':
      return n.reach === null ? { motivo: 'sem_dados' } : { valor: n.reach };
    case 'pedidos':
      return n.orders === null ? { motivo: 'sem_link' } : { valor: n.orders };
    case 'envios':
    case 'salvos':
    case 'comentarios': {
      const campo = n[CAMPO_DA_TAXA[metrica]];
      if (n.reach === null || campo === null) return { motivo: 'sem_dados' };
      if (n.reach === 0) return { motivo: 'sem_alcance' };
      return { valor: porMil(campo, n.reach) };
    }
    default:
      return { motivo: 'metrica_nao_lida' };
  }
}

/** A métrica precisa dos números da Meta (todas, menos os pedidos e os seguidores, que a Meta não dá por aqui). */
export const pedeANumerosDaMeta = (metrica: string): boolean => metrica === 'alcance' || ehTaxa(metrica);

/** A métrica é uma taxa por mil alcançados (os envios, os salvos ou os comentários). */
function ehTaxa(metrica: string): metrica is keyof typeof CAMPO_DA_TAXA {
  return Object.hasOwn(CAMPO_DA_TAXA, metrica);
}

/**
 * O selo e a diferença (D-PC-27): "acima" com 20% ou mais, "abaixo" com 20% ou mais para baixo, "na média" no meio. A
 * conta é feita sobre os números com uma casa (os que a pessoa vê), em inteiros, sem erro de arredondamento na fronteira.
 */
export function selo(valor: number, base: number): { selo: Selo; diferenca: number } {
  const v = Math.round(valor * 10);
  const b = Math.round(base * 10);
  const diferenca = umaCasa(((v - b) * 100) / b);
  // v ≥ 1,2·b e v ≤ 0,8·b, em inteiros (20% = 1/5).
  if (v * 5 >= b * 6) return { selo: 'acima', diferenca };
  if (v * 5 <= b * 4) return { selo: 'abaixo', diferenca };
  return { selo: 'na_media', diferenca };
}

/** A base da conta: o número e de quantas publicações ela saiu, ou por que não há base. */
export type Base = { base: number; publicacoes: number; fonte: 'raio_x' | 'historia' } | { motivo: string; publicacoes: number | null };

const mediana = (v: readonly number[]): number => {
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/** O formato do plano como o raio-x o chama (`foto`, `carrossel` e `reels`; o Story não tem raio-x). */
const FORMATO_DO_RAIO_X: Readonly<Record<string, string>> = { foto: 'foto', carrossel: 'carrossel', reels: 'reels' };

/**
 * A base do raio-x para o formato e a métrica (D-PC-27): a mediana do alcance, ou a média por mil alcançados dos envios,
 * dos salvos e dos comentários. `comNumeros` é quantas publicações do formato têm os números (o próprio item fica de
 * fora); com menos de 5, o formato não tem base (`poucos_posts_no_formato`, a mesma régua do teste no plano, R3).
 */
export function baseDoRaioX(x: RaioX | null, formato: string, metrica: string, comNumeros: number): Base {
  const kind = FORMATO_DO_RAIO_X[formato];
  if (!x || !kind) return { motivo: 'sem_raio_x', publicacoes: null };
  if (comNumeros < MINIMO_POR_FORMATO) return { motivo: 'poucos_posts_no_formato', publicacoes: comNumeros };
  const f = x.formats.find((y) => y.kind === kind);
  const valor =
    metrica === 'alcance'
      ? (f?.reach_median ?? null)
      : metrica === 'envios'
        ? (f?.shares_per_1000 ?? null)
        : metrica === 'salvos'
          ? (f?.saves_per_1000 ?? null)
          : metrica === 'comentarios'
            ? (f?.comments_per_1000 ?? null)
            : null;
  if (valor === null) return { motivo: 'sem_raio_x', publicacoes: comNumeros };
  if (valor === 0) return { motivo: 'media_zero', publicacoes: comNumeros };
  return { base: valor, publicacoes: comNumeros, fonte: 'raio_x' };
}

/**
 * A base pelas medidas anteriores da marca, no mesmo formato e na mesma janela (o Story, que o raio-x não tem, e os
 * pedidos pelo link, que ele não conta): a mediana do alcance, a média por mil alcançados (as somas, como o raio-x) e a
 * média dos pedidos. Com menos de 5 medidas que tenham o número, sem base (`poucos_medidos`).
 */
export function baseDaHistoria(anteriores: readonly NumerosDaMedida[], metrica: string): Base {
  if (metrica === 'alcance') {
    const alcances = anteriores.map((n) => n.reach).filter((r): r is number => r !== null);
    if (alcances.length < MINIMO_POR_FORMATO) return { motivo: 'poucos_medidos', publicacoes: alcances.length };
    const m = umaCasa(mediana(alcances));
    return m === 0 ? { motivo: 'media_zero', publicacoes: alcances.length } : { base: m, publicacoes: alcances.length, fonte: 'historia' };
  }
  if (metrica === 'pedidos') {
    const pedidos = anteriores.map((n) => n.orders).filter((r): r is number => r !== null);
    if (pedidos.length < MINIMO_POR_FORMATO) return { motivo: 'poucos_medidos', publicacoes: pedidos.length };
    const m = umaCasa(pedidos.reduce((t, x) => t + x, 0) / pedidos.length);
    return m === 0 ? { motivo: 'media_zero', publicacoes: pedidos.length } : { base: m, publicacoes: pedidos.length, fonte: 'historia' };
  }
  if (ehTaxa(metrica)) {
    const campo = CAMPO_DA_TAXA[metrica];
    const com = anteriores.filter((n) => n.reach !== null && n.reach > 0 && n[campo] !== null);
    if (com.length < MINIMO_POR_FORMATO) return { motivo: 'poucos_medidos', publicacoes: com.length };
    const alcance = com.reduce((t, n) => t + n.reach!, 0);
    const m = porMil(
      com.reduce((t, n) => t + n[campo]!, 0),
      alcance,
    );
    return m === 0 ? { motivo: 'media_zero', publicacoes: com.length } : { base: m, publicacoes: com.length, fonte: 'historia' };
  }
  return { motivo: 'metrica_nao_lida', publicacoes: null };
}

/** A base sai do raio-x (os três formatos do feed e as métricas que ele tem) ou das medidas anteriores (o resto). */
export const baseVemDoRaioX = (formato: string, metrica: string): boolean => formato !== 'story' && pedeANumerosDaMeta(metrica);

/** O que a medida grava: o selo com o número e a base, o número sem base, ou o motivo de não haver número. */
export type ContaDaMedida =
  | { resultado: Selo; valor: number; base: number; publicacoes: number; diferenca: number; motivo: null }
  | { resultado: 'sem_media'; valor: number; base: null; publicacoes: number | null; diferenca: null; motivo: string }
  | { resultado: 'sem_numero'; valor: null; base: null; publicacoes: null; diferenca: null; motivo: string };

/** A conta inteira da medida: o número da métrica e, com ele, a base e o selo. */
export function contaDaMedida(metrica: string, n: NumerosDaMedida, base: Base): ContaDaMedida {
  const v = valorDaMetrica(metrica, n);
  if ('motivo' in v) return { resultado: 'sem_numero', valor: null, base: null, publicacoes: null, diferenca: null, motivo: v.motivo };
  if ('motivo' in base) return { resultado: 'sem_media', valor: v.valor, base: null, publicacoes: base.publicacoes, diferenca: null, motivo: base.motivo };
  const s = selo(v.valor, base.base);
  return { resultado: s.selo, valor: v.valor, base: base.base, publicacoes: base.publicacoes, diferenca: s.diferenca, motivo: null };
}

/** Uma medida guardada, como o relatório e o ajuste leem. */
export type MedidaLida = {
  span: Janela;
  status: 'esperando' | 'feito';
  result: Resultado | null;
  value: number | null;
  baseline: number | null;
  baseline_posts: number | null;
  diff_pct: number | null;
  reason: string | null;
  due_at: string;
};

const ORDEM_DA_JANELA: Readonly<Record<Janela, number>> = { '7d': 0, '48h': 1, '24h': 2 };

/**
 * A medida que dá o veredito do item: a de 7 dias, se já foi feita; senão, a de 48 horas; no Story, a de antes de 24 horas.
 * Nula enquanto nenhuma foi feita (o item está "medindo").
 */
export function medidaFinal<T extends Pick<MedidaLida, 'span' | 'status'>>(medidas: readonly T[]): T | null {
  return [...medidas].filter((m) => m.status === 'feito').sort((a, b) => ORDEM_DA_JANELA[a.span] - ORDEM_DA_JANELA[b.span])[0] ?? null;
}

// ------------------------------------------------------------ as frases (o relatório da semana)

/** O nome de cada formato, no singular e no plural, e o plural com a preposição (V121: "dos Reels", "das fotos"). */
const NOME_DO_FORMATO: Readonly<Record<string, { um: string; plural: string; dosPlural: string; osPlural: string }>> = {
  reels: { um: 'Reels', plural: 'Reels', dosPlural: 'dos Reels', osPlural: 'os Reels' },
  carrossel: { um: 'carrossel', plural: 'carrosséis', dosPlural: 'dos carrosséis', osPlural: 'os carrosséis' },
  foto: { um: 'foto', plural: 'fotos', dosPlural: 'das fotos', osPlural: 'as fotos' },
  story: { um: 'Story', plural: 'Stories', dosPlural: 'dos Stories', osPlural: 'os Stories' },
};
const nomeDoFormato = (formato: string) =>
  Object.hasOwn(NOME_DO_FORMATO, formato) ? NOME_DO_FORMATO[formato]! : { um: formato, plural: formato, dosPlural: `de ${formato}`, osPlural: formato };
/** O plural do formato com o artigo: "os Reels", "as fotos" (V121). */
export const osDoFormato = (formato: string): string => nomeDoFormato(formato).osPlural;
export const formatoNoPlural = (formato: string): string => nomeDoFormato(formato).plural;
export const formatoNoSingular = (formato: string): string => nomeDoFormato(formato).um;
/** O plural do formato com a preposição: "dos Reels", "dos carrosséis", "das fotos", "dos Stories". */
export const doFormatoNoPlural = (formato: string): string => nomeDoFormato(formato).dosPlural;
/** Tantos do formato: "1 foto", "3 fotos", "1 Reels". */
export const quantosDoFormato = (formato: string, n: number): string => `${n} ${n === 1 ? formatoNoSingular(formato) : formatoNoPlural(formato)}`;

const NOME_DA_JANELA: Readonly<Record<Janela, string>> = { '24h': 'antes de 24 horas', '48h': 'em 48 horas', '7d': 'em 7 dias' };
export const janelaEmPalavras = (j: Janela): string => NOME_DA_JANELA[j];

/** O número da métrica com a unidade, em português ("2.940 alcançados", "4,6 envios por mil alcançados", "3 pedidos pelo link"). */
export function numeroDaMetrica(metrica: string, valor: number): string {
  const n = valor.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const um = valor === 1;
  switch (metrica) {
    case 'alcance':
      return `${n} ${um ? 'alcançado' : 'alcançados'}`;
    case 'envios':
      return `${n} ${um ? 'envio' : 'envios'} por mil alcançados`;
    case 'salvos':
      return `${n} ${um ? 'salvo' : 'salvos'} por mil alcançados`;
    case 'comentarios':
      return `${n} ${um ? 'comentário' : 'comentários'} por mil alcançados`;
    case 'pedidos':
      return `${n} ${um ? 'pedido' : 'pedidos'} pelo link`;
    default:
      return n;
  }
}

/** De onde veio a base, em palavras ("a mediana do alcance dos Reels da conta", "a média das fotos da conta"). */
function baseEmPalavras(metrica: string, formato: string, historia: boolean): string {
  const dos = doFormatoNoPlural(formato);
  if (historia) return metrica === 'alcance' ? `a mediana ${dos} medidos pelo Liame` : `a média ${dos} medidos pelo Liame`;
  return metrica === 'alcance' ? `a mediana do alcance ${dos} da conta` : `a média ${dos} da conta`;
}

/** Por que não há número, em palavras para a pessoa. */
export function motivoSemNumero(motivo: string): string {
  switch (motivo) {
    case 'sem_dados':
      return 'a Meta não deu os números deste post';
    case 'sem_permissao':
      return 'a autorização da Meta não permite ler os números deste post';
    case 'poucas_pessoas':
      return 'poucas pessoas viram o post, e a Meta não mostra os números nesse caso';
    case 'sem_conta':
      return 'a conta do Instagram não está mais conectada';
    case 'sem_leitura':
      return 'a leitura dos números não chegou a tempo';
    case 'sem_alcance':
      return 'o post não alcançou ninguém, e a taxa por mil alcançados não tem conta';
    case 'sem_link':
      return 'o post não tem o link rastreado, e os pedidos não têm como ser contados';
    case 'metrica_nao_lida':
      return 'o Liame ainda não lê os seguidores ganhos por post';
    case 'post_apagado':
      return 'o post saiu das redes';
    default:
      return 'o número não veio';
  }
}

/** Por que não há base, em palavras para a pessoa. */
export function motivoSemBase(motivo: string, formato: string, publicacoes: number | null): string {
  const quantos = publicacoes ?? 0;
  switch (motivo) {
    case 'poucos_posts_no_formato':
      return quantos === 0
        ? `a conta ainda não tem ${formatoNoPlural(formato)} com os números, e a base pede ${MINIMO_POR_FORMATO}`
        : `a conta tem ${quantosDoFormato(formato, quantos)} com os números, e a base pede ${MINIMO_POR_FORMATO}`;
    case 'poucos_medidos':
      return quantos === 0
        ? `o Liame ainda não tem medidas anteriores de ${formatoNoPlural(formato)}, e a base pede ${MINIMO_POR_FORMATO}`
        : `o Liame mediu ${quantosDoFormato(formato, quantos)} antes, e a base pede ${MINIMO_POR_FORMATO}`;
    case 'media_zero':
      return `a base ${doFormatoNoPlural(formato)} é zero`;
    default:
      return `o raio-x do Instagram ainda não tem a base ${doFormatoNoPlural(formato)}`;
  }
}

/** A medida em palavras, com o número e a régua que deu o selo (o relatório da semana; sem IA). */
export function fraseDaMedida(m: { metric: string; format: string; span: Janela; result: Resultado; value: number | null; baseline: number | null; baseline_posts: number | null; diff_pct: number | null; reason: string | null; historia: boolean }): string {
  const janela = janelaEmPalavras(m.span);
  if (m.result === 'sem_numero' || m.value === null) return `Sem número ${janela}: ${motivoSemNumero(m.reason ?? '')}.`;
  const numero = `${numeroDaMetrica(m.metric, m.value)} ${janela}`;
  if (m.result === 'sem_media' || m.baseline === null || m.diff_pct === null) return `${numero}, sem selo: ${motivoSemBase(m.reason ?? '', m.format, m.baseline_posts)}.`;
  const base = `${m.baseline.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} (${baseEmPalavras(m.metric, m.format, m.historia)})`;
  const diferenca = `${Math.abs(m.diff_pct).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
  if (m.result === 'acima') return `${numero}, contra ${base}: ${diferenca} acima. Acima com ${DIFERENCA_DO_SELO}% ou mais de diferença.`;
  if (m.result === 'abaixo') return `${numero}, contra ${base}: ${diferenca} abaixo. Abaixo com ${DIFERENCA_DO_SELO}% ou mais de diferença.`;
  const lado = m.diff_pct > 0 ? `${diferenca} acima` : m.diff_pct < 0 ? `${diferenca} abaixo` : 'igual';
  return `${numero}, contra ${base}: ${lado}. Na média com menos de ${DIFERENCA_DO_SELO}% de diferença.`;
}

// ------------------------------------------------------------ as faixas de hora (o ajuste da semana)

const NOME_DA_FAIXA: Readonly<Record<FaixaDeHora, string>> = {
  madrugada: 'da madrugada',
  manha: 'da manhã',
  almoco: 'do almoço',
  tarde: 'da tarde',
  fim_da_tarde: 'do fim da tarde',
  noite: 'da noite',
};
export const faixaEmPalavras = (f: FaixaDeHora): string => NOME_DA_FAIXA[f];
/** A faixa de hora de uma hora 'HH:MM' (as faixas do raio-x). */
export const faixaDoHorario = (hora: string): FaixaDeHora => faixaDaHora(Number(hora.slice(0, 2)));
export const ORDEM_DAS_FAIXAS: readonly FaixaDeHora[] = FAIXAS_DE_HORA.map((f) => f.id);
