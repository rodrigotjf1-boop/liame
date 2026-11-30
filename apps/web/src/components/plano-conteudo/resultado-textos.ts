import type { ContentPlanMeasure, ContentPlanReportEntry, ContentPlanReportResponse } from '@liame/contracts';
import type { NomeIcone } from '@/components/ui/icone';
import { inteiro } from '@/lib/formato';
import { quandoDoInstante } from './pecas-textos';
import { nomeDaMetrica } from './textos';

// O resultado de cada item do plano na tela (mockups/prototipo-plano-conteudo.html, P47 estados 23 e 24, aprovado em
// 28/11/2026; plano de conteúdo, PC8, parte 2; D-PC-27). Funções puras: o que `GET /v1/content/plans/{id}/report` manda
// vira o selo de cada item do calendário e a tabela da gaveta (a métrica, 48 horas, 7 dias, a conta e a situação; o Story
// com a medida de antes de 24 horas). O servidor decide o selo, o número e a base (só código, nenhuma IA); aqui só se
// escreve o que ele respondeu, com o motivo em palavras quando não há selo.

// ------------------------------------------------------------------ o selo

export type SeloDoResultado = {
  rotulo: string;
  /** A classe do selo (`p47-selo--acima` …): o selo diz pelo texto e pelo ícone, nunca só pela cor. */
  classe: string;
  icone: NomeIcone;
  /** Por que não há selo, em palavras (o "sem número" e o "sem a base"); nulo nos outros. */
  motivo: string | null;
};

const SELOS: Record<string, Omit<SeloDoResultado, 'motivo'>> = {
  acima: { rotulo: 'Acima da conta', classe: 'p47-selo--acima', icone: 'trend-up' },
  na_media: { rotulo: 'Na média da conta', classe: 'p47-selo--media', icone: 'minus' },
  abaixo: { rotulo: 'Abaixo da conta', classe: 'p47-selo--abaixo', icone: 'trend-down' },
  esperando: { rotulo: 'Medindo', classe: 'p47-selo--medindo', icone: 'clock' },
  sem_media: { rotulo: 'Sem a base', classe: 'p47-selo--sem', icone: 'info' },
  sem_numero: { rotulo: 'Sem número', classe: 'p47-selo--sem', icone: 'info' },
};

/** O nome de cada formato no plural (para o motivo da base que falta: "a conta tem 3 Reels…"). */
const FORMATO: Record<string, { um: string; plural: string; dosPlural: string }> = {
  reels: { um: 'Reels', plural: 'Reels', dosPlural: 'dos Reels' },
  carrossel: { um: 'carrossel', plural: 'carrosséis', dosPlural: 'dos carrosséis' },
  foto: { um: 'foto', plural: 'fotos', dosPlural: 'das fotos' },
  story: { um: 'Story', plural: 'Stories', dosPlural: 'dos Stories' },
};
const doFormato = (f: string) => FORMATO[f] ?? { um: f, plural: f, dosPlural: `de ${f}` };
const quantos = (f: string, n: number): string => `${n} ${n === 1 ? doFormato(f).um : doFormato(f).plural}`;

/** Por que não há número, em palavras (as mesmas do servidor, `motivoSemNumero`). */
export function motivoSemNumero(motivo: string | null): string {
  switch (motivo) {
    case 'sem_dados':
      return 'A Meta não deu os números deste post.';
    case 'sem_permissao':
      return 'A autorização da Meta não permite ler os números deste post.';
    case 'poucas_pessoas':
      return 'Poucas pessoas viram o post, e a Meta não mostra os números nesse caso.';
    case 'sem_conta':
      return 'A conta do Instagram não está mais conectada.';
    case 'sem_leitura':
      return 'A leitura dos números não chegou a tempo.';
    case 'sem_alcance':
      return 'O post não alcançou ninguém, e a taxa por mil alcançados não tem conta.';
    case 'sem_link':
      return 'O post não tem o link rastreado, e os pedidos não têm como ser contados.';
    case 'metrica_nao_lida':
      return 'O Liame ainda não lê os seguidores ganhos por post.';
    case 'post_apagado':
      return 'O post saiu das redes.';
    default:
      return 'O número não veio.';
  }
}

/** Por que não há base, em palavras (as mesmas do servidor, `motivoSemBase`; a base pede 5 publicações). */
export function motivoSemBase(motivo: string | null, formato: string, publicacoes: number | null): string {
  const n = publicacoes ?? 0;
  switch (motivo) {
    case 'poucos_posts_no_formato':
      return n === 0 ? `A conta ainda não tem ${doFormato(formato).plural} com os números, e a base pede 5.` : `A conta tem ${quantos(formato, n)} com os números, e a base pede 5.`;
    case 'poucos_medidos':
      return n === 0 ? `O Liame ainda não tem medidas anteriores de ${doFormato(formato).plural}, e a base pede 5.` : `O Liame mediu ${quantos(formato, n)} antes, e a base pede 5.`;
    case 'media_zero':
      return `A base ${doFormato(formato).dosPlural} é zero.`;
    default:
      return `O raio-x do Instagram ainda não tem a base ${doFormato(formato).dosPlural}.`;
  }
}

/** A medida que deu o veredito (a do `verdict_span`); nula enquanto mede. */
export function medidaDoVeredito(e: Pick<ContentPlanReportEntry, 'verdict_span' | 'measures'>): ContentPlanMeasure | null {
  return e.verdict_span ? (e.measures.find((m) => m.span === e.verdict_span) ?? null) : null;
}

/** O selo do item, pelo veredito do servidor; o veredito que a tela não conhece vira o texto dele, sem cor (V23). */
export function seloDoResultado(e: Pick<ContentPlanReportEntry, 'verdict' | 'verdict_span' | 'measures' | 'format'>): SeloDoResultado {
  const base = SELOS[e.verdict] ?? { rotulo: e.verdict, classe: 'p47-selo--sem', icone: 'info' as NomeIcone };
  const m = medidaDoVeredito(e);
  if (e.verdict === 'sem_numero') return { ...base, motivo: motivoSemNumero(m?.reason ?? null) };
  if (e.verdict === 'sem_media') return { ...base, motivo: motivoSemBase(m?.reason ?? null, e.format, m?.baseline_posts ?? null) };
  return { ...base, motivo: null };
}

/**
 * O selo pelo veredito e pelo motivo só (o uso de uma foto em Fotos, PC3, parte 1): o mesmo selo do item; sem a base,
 * o motivo em palavras curtas (a foto não traz o formato nem a contagem da base).
 */
export function seloPeloVeredito(veredito: string, motivo: string | null): SeloDoResultado {
  const base = SELOS[veredito] ?? { rotulo: veredito, classe: 'p47-selo--sem', icone: 'info' as NomeIcone };
  if (veredito === 'sem_numero') return { ...base, motivo: motivoSemNumero(motivo) };
  if (veredito === 'sem_media') return { ...base, motivo: 'O raio-x do Instagram ainda não tem a base deste formato.' };
  return { ...base, motivo: null };
}

/** O resultado de cada item, pelo id: de todas as listas de todas as semanas do relatório. */
export function resultadosPorItem(r: Pick<ContentPlanReportResponse, 'weeks'>): Map<string, ContentPlanReportEntry> {
  const m = new Map<string, ContentPlanReportEntry>();
  for (const w of r.weeks) for (const e of [...w.worked, ...w.average, ...w.did_not_work, ...w.without_seal, ...w.waiting]) m.set(e.item_id, e);
  return m;
}

// ------------------------------------------------------------------ a tabela da gaveta

/** As janelas do formato: o Story só antes de 24 horas (ele some com 24); os outros, 48 horas e 7 dias. */
export function janelasDoResultado(formato: string): Array<{ span: string; rotulo: string }> {
  return formato === 'story' ? [{ span: '24h', rotulo: '24 horas' }] : [
    { span: '48h', rotulo: '48 horas' },
    { span: '7d', rotulo: '7 dias' },
  ];
}

const ehTaxa = (metrica: string): boolean => metrica === 'envios' || metrica === 'salvos' || metrica === 'comentarios';
const umaCasa = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const ateUmaCasa = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

/** O número da métrica como a tabela mostra: o alcance e os pedidos inteiros; as taxas por mil com uma casa. */
export function numeroNaTabela(metrica: string, valor: number): string {
  return ehTaxa(metrica) ? umaCasa.format(valor) : inteiro(Math.round(valor));
}

/** De onde vem a base, em palavras (como o servidor: o raio-x da conta ou as medidas anteriores do Liame). */
export function origemDaBase(metrica: string, formato: string): string {
  const historia = formato === 'story' || !(metrica === 'alcance' || ehTaxa(metrica));
  const dos = doFormato(formato).dosPlural;
  if (historia) return metrica === 'alcance' ? `a mediana ${dos} medidos pelo Liame` : `a média ${dos} medidos pelo Liame`;
  return metrica === 'alcance' ? `a mediana ${dos} da conta` : `a média ${dos} da conta`;
}

export type LinhaDoResultado = {
  metrica: string;
  /** Um valor por janela, na ordem de `janelasDoResultado`. */
  valores: string[];
  conta: string;
  /** O selo da linha (só a da métrica do item); nulo nas linhas dos números lidos. */
  selo: SeloDoResultado | null;
};

/** Os números lidos que a tabela mostra (as contagens), na ordem, com o nome em palavras. */
const NUMEROS_LIDOS: ReadonlyArray<[keyof NonNullable<ContentPlanMeasure['numbers']>, string, string | null]> = [
  ['reach', 'Alcance', 'alcance'],
  ['views', 'Vezes vistas', null],
  ['likes', 'Curtidas', null],
  ['comments', 'Comentários', null],
  ['shares', 'Envios', null],
  ['saves', 'Salvos', null],
  ['orders', 'Pedidos pelo link', 'pedidos'],
];

/**
 * A tabela do resultado (P47, estado 24): a métrica do item (o número de cada janela, a conta e o selo) e, embaixo, os
 * números lidos em cada janela (sem conta nem selo: a régua é a da métrica do item). Janela que ainda mede diz quando sai.
 */
export function tabelaDoResultado(e: ContentPlanReportEntry, agora: Date): { janelas: Array<{ span: string; rotulo: string }>; linhas: LinhaDoResultado[] } {
  const janelas = janelasDoResultado(e.format);
  const daJanela = (span: string) => e.measures.find((m) => m.span === span) ?? null;
  const valorDa = (m: ContentPlanMeasure | null): string => {
    if (!m) return '—';
    if (m.status === 'esperando') return `sai ${quandoDoInstante(m.due_at, agora)}`;
    if (m.value === null) return 'Sem número';
    return numeroNaTabela(e.metric, m.value);
  };
  const final = medidaDoVeredito(e);
  const conta =
    final && final.baseline !== null ? `${ateUmaCasa.format(final.baseline)} (${origemDaBase(e.metric, e.format)})` : final && final.result === 'sem_media' ? 'Sem a base' : '—';
  const linhas: LinhaDoResultado[] = [{ metrica: nomeDaMetrica(e.metric), valores: janelas.map((j) => valorDa(daJanela(j.span))), conta, selo: seloDoResultado(e) }];
  for (const [campo, nome, metricaIgual] of NUMEROS_LIDOS) {
    if (metricaIgual === e.metric) continue;
    const valores = janelas.map((j) => daJanela(j.span)?.numbers?.[campo] ?? null);
    if (valores.every((v) => v === null)) continue;
    linhas.push({ metrica: nome, valores: valores.map((v) => (v === null ? '—' : inteiro(v))), conta: '—', selo: null });
  }
  return { janelas, linhas };
}

/** A régua do resultado (D-PC-27), na frase de cima da tabela; o código da decisão só no Pro. */
export function reguaDoResultado(formato: string, limite: number, pro: boolean): string {
  const quando = formato === 'story' ? 'Medido antes de 24 horas, quando o Story ainda está no ar' : 'Medido 48 horas e 7 dias depois';
  return `${quando}, contra a métrica do objetivo e contra a conta no mesmo formato. Acima: ${limite}% ou mais; abaixo: ${limite}% ou menos.${pro ? ' (D-PC-27)' : ''}`;
}

/** Os números de cada medida com o período (o Pro, P47 estado 28): quando a medida venceu, quando os números foram lidos e de quantas publicações saiu a base. */
export function periodosDaMedida(e: Pick<ContentPlanReportEntry, 'format' | 'measures'>, agora: Date): Array<{ janela: string; texto: string }> {
  return janelasDoResultado(e.format).flatMap((j) => {
    const m = e.measures.find((x) => x.span === j.span);
    if (!m) return [];
    if (m.status === 'esperando') return [{ janela: j.rotulo, texto: `a medida sai ${quandoDoInstante(m.due_at, agora)}` }];
    const partes: string[] = [];
    if (m.read_at) partes.push(`os números lidos na Meta ${quandoDoInstante(m.read_at, agora)}`);
    if (m.measured_at) partes.push(`medido ${quandoDoInstante(m.measured_at, agora)}`);
    if (m.baseline_posts !== null) partes.push(`a base saiu de ${quantos(e.format, m.baseline_posts)}`);
    if (m.diff_pct !== null) partes.push(`${m.diff_pct > 0 ? '+' : ''}${ateUmaCasa.format(m.diff_pct)}% contra a base`);
    return [{ janela: j.rotulo, texto: partes.join(' · ') || 'sem detalhes guardados' }];
  });
}
