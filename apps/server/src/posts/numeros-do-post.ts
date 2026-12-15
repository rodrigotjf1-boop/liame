// Os números de cada post nas redes (A6, Z7, parte c; D-A6-16 e as decisões técnicas D-A6-50 a D-A6-52): o alcance, as
// visualizações e as interações de cada canal publicado, lidos da Meta como apoio (o resultado do post é o pedido pelo
// link dele). Funções puras: as métricas que se pedem a cada rede, a leitura da resposta e a próxima leitura. A conta
// segue as páginas oficiais conferidas em 29/10/2026 (base de conhecimento §2.2).

/** Os números de um canal, com o nome do Liame; nulo o que a rede não dá (o Instagram não tem cliques; a Página, salvos). */
export type NumerosDoPost = {
  /** As vezes em que o post foi visto (Instagram `views`; Página `post_media_view`). */
  views: number | null;
  /** As pessoas (contas) diferentes que viram, estimado pela rede (Instagram `reach`; Página `post_total_media_view_unique`). */
  reach: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  clicks: number | null;
  /** As reações da Página, somadas por tipo (curtir, amei, uau…). */
  reactions: number | null;
  /**
   * As respostas ao Story (PC19; §19.8 e D-PC-95): só o Story tem (`replies`), e é o "comentário" dele na medida do plano.
   * Lidas numa chamada à parte (`METRICA_DAS_RESPOSTAS_DO_STORY`); ausentes quando a Meta não deu o número.
   */
  replies?: number;
};

/** As métricas do post do feed (e do Reels) no Instagram (`GET /{ig-media-id}/insights`). */
export const METRICAS_DO_INSTAGRAM = ['views', 'reach', 'likes', 'comments', 'saved', 'shares'] as const;
/**
 * As métricas do Story no Instagram (PC8, parte 2; ERR-257). A referência de Media Insights da v27.0, conferida em
 * 29/11/2026 (base §2.2), lista `likes`, `comments` e `saved` só para FEED e REELS; o Story tem `views`, `reach` e `shares`
 * (e `replies`, lida à parte desde a PC19, e `navigation`, que o Liame não guarda). A página não diz o que a Meta responde
 * quando se pede uma métrica que o tipo da mídia não tem [NC]: no pior caso (V125), a chamada inteira é recusada e o Story
 * fica sem número nenhum. Por isso o Story pede só o que ele tem.
 */
export const METRICAS_DO_STORY = ['views', 'reach', 'shares'] as const;
/**
 * As respostas ao Story (PC19; §19.8 e D-PC-95), pedidas SOZINHAS: a referência de Media Insights (base §2.2) diz que a
 * métrica do Story com valor abaixo de 5 volta o código 10 ("Not enough viewers") — pedida com as outras, poucas respostas
 * levariam junto o alcance e as vezes vistas. A recusa desta chamada não muda a leitura do Story.
 */
export const METRICA_DAS_RESPOSTAS_DO_STORY = 'replies';

/** As métricas que se pedem à mídia do Instagram, pelo formato do post: o Story tem a lista dele. */
export const metricasDoInstagram = (formato: string | null): readonly string[] => (formato === 'story' ? METRICAS_DO_STORY : METRICAS_DO_INSTAGRAM);
/** As métricas do post da Página (`GET /{page-post-id}/insights`). */
export const METRICAS_DA_PAGINA = ['post_media_view', 'post_total_media_view_unique', 'post_clicks', 'post_reactions_by_type_total'] as const;

/** Por quantos dias depois de sair o post é lido (depois disso, fica o último número lido). */
export const DIAS_DE_LEITURA = 30;
/** De quanto em quanto tempo o post é lido de novo: a Página atualiza uma vez por dia, e o Instagram atrasa até 48 horas. */
export const INTERVALO_DE_LEITURA_H = 24;
/** A primeira leitura, depois de o post sair. */
export const PRIMEIRA_LEITURA_MIN = 60;
/** A próxima tentativa depois de uma falha passageira (a rede fora do ar, o limite de chamadas). */
export const NOVA_TENTATIVA_MIN = 60;

const HORA_MS = 3_600_000;
const DIA_MS = 24 * HORA_MS;

/** Inteiro não negativo, ou nulo. */
const inteiro = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : null);

/**
 * O valor de uma métrica da resposta (`data[]`, cada uma com `name` e `values[0].value` ou `total_value.value`): o
 * número; o objeto por tipo (as reações da Página) vira a soma dos números dele.
 */
function valorDe(item: Record<string, unknown>): number | null {
  const valores = Array.isArray(item.values) ? (item.values as Array<Record<string, unknown> | null>) : [];
  const total = item.total_value && typeof item.total_value === 'object' ? (item.total_value as Record<string, unknown>).value : undefined;
  const v = valores[0]?.value ?? total;
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    const partes = Object.values(v as Record<string, unknown>).map(inteiro).filter((n): n is number => n !== null);
    return partes.length ? partes.reduce((a, b) => a + b, 0) : null;
  }
  return inteiro(v);
}

/** As métricas da resposta, pelo nome; vazia quando a rede ainda não tem o dado (ela manda lista vazia, não zero). */
function metricas(resposta: unknown): Map<string, number | null> {
  const data = (resposta as { data?: unknown } | null)?.data;
  const m = new Map<string, number | null>();
  if (!Array.isArray(data)) return m;
  for (const item of data as Array<Record<string, unknown> | null>) {
    if (item && typeof item.name === 'string') m.set(item.name, valorDe(item));
  }
  return m;
}

const vazio = (): NumerosDoPost => ({ views: null, reach: null, likes: null, comments: null, shares: null, saves: null, clicks: null, reactions: null });
const temAlgum = (n: NumerosDoPost) => Object.values(n).some((v) => v !== null);

/** Os números do post do Instagram; nulo quando a resposta não tem nenhum (o dado ainda não chegou). */
export function numerosDoInstagram(resposta: unknown): NumerosDoPost | null {
  const m = metricas(resposta);
  const n = { ...vazio(), views: m.get('views') ?? null, reach: m.get('reach') ?? null, likes: m.get('likes') ?? null, comments: m.get('comments') ?? null, shares: m.get('shares') ?? null, saves: m.get('saved') ?? null };
  return temAlgum(n) ? n : null;
}

/** As respostas ao Story na resposta da chamada à parte (PC19); nulo sem o número. */
export function respostasDoStory(resposta: unknown): number | null {
  return metricas(resposta).get(METRICA_DAS_RESPOSTAS_DO_STORY) ?? null;
}

/** Os números do post da Página; nulo quando a resposta não tem nenhum (a Página com menos de 100 curtidas não tem). */
export function numerosDaPagina(resposta: unknown): NumerosDoPost | null {
  const m = metricas(resposta);
  const n = { ...vazio(), views: m.get('post_media_view') ?? null, reach: m.get('post_total_media_view_unique') ?? null, clicks: m.get('post_clicks') ?? null, reactions: m.get('post_reactions_by_type_total') ?? null };
  return temAlgum(n) ? n : null;
}

/**
 * Os números como ficam guardados no canal (`social_post_channel.metrics`), com a hora em que ESTES números foram lidos
 * (`lidos_em`; PC8, parte 2; ERR-256). A leitura que volta vazia não apaga o que havia, mas a hora da conferência
 * (`metrics_read_at`) anda: sem a hora dos próprios números, quem mede numa marca (a medida do plano) tomava o número de
 * antes da marca como se fosse de depois.
 */
export function numerosParaGuardar(n: NumerosDoPost, lidosEm: Date): NumerosDoPost & { lidos_em: string } {
  return { ...n, lidos_em: lidosEm.toISOString() };
}

/**
 * A hora em que os números guardados foram lidos (`lidos_em`); nula quando eles vieram de antes deste campo existir (quem
 * mede usa, então, a hora da conferência, como antes).
 */
export function horaDosNumeros(guardados: Record<string, unknown> | null): Date | null {
  return instanteGuardado(guardados?.lidos_em);
}

/** Os campos de número de `NumerosDoPost` (o que não é número, como as horas guardadas junto, fica de fora). */
const CAMPOS_DE_NUMERO = ['views', 'reach', 'likes', 'comments', 'shares', 'saves', 'clicks', 'reactions', 'replies'] as const;

/** Os números guardados têm algum número (e não só as horas e as marcas que andam junto). */
export function temNumeros(guardados: Record<string, unknown> | null): boolean {
  return !!guardados && CAMPOS_DE_NUMERO.some((k) => typeof guardados[k] === 'number');
}

/**
 * A hora dos números guardados para quem mede numa marca: `lidos_em`; sem ele, a hora da conferência, só se há número
 * guardado (o canal lido antes do campo existir, ERR-256). Só a marca de poucas pessoas, sem número, não tem hora.
 */
export function horaDosNumerosOuDaConferencia(guardados: Record<string, unknown> | null, conferidoEm: Date | string | null): Date | null {
  const lidos = horaDosNumeros(guardados);
  if (lidos) return lidos;
  return temNumeros(guardados) && conferidoEm !== null ? new Date(conferidoEm) : null;
}

/**
 * A marca, guardada junto dos números, da conferência em que a Meta não deu os números porque poucas pessoas viram o
 * post (o código 10 "Not enough viewers", do Story; PC8, arremate). A tabela só aceita `lido`, `sem_dados`,
 * `sem_permissao` e `sem_conta` na situação (migration 0092): a situação fica `sem_dados`, e a marca diz o porquê, sem
 * migration. O número lido depois apaga a marca (os números novos trocam o objeto inteiro).
 */
export function marcaDePoucasPessoas(em: Date): { poucas_pessoas_em: string } {
  return { poucas_pessoas_em: em.toISOString() };
}

/**
 * A última conferência (`metrics_read_at`) foi a de poucas pessoas: a marca é dela (a mesma hora, ou depois). A
 * conferência que veio depois, vazia ou com número, tira a razão da marca.
 */
export function poucasPessoasNaUltimaConferencia(guardados: Record<string, unknown> | null, conferidoEm: Date | string | null): boolean {
  const marca = instanteGuardado(guardados?.poucas_pessoas_em);
  if (!marca || conferidoEm === null) return false;
  const conferido = new Date(conferidoEm);
  return !Number.isNaN(conferido.getTime()) && marca.getTime() >= conferido.getTime();
}

/** O instante guardado como texto ISO; nulo quando não é um. */
function instanteGuardado(v: unknown): Date | null {
  if (typeof v !== 'string') return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * A próxima leitura do canal: a cada 24 horas, até 30 dias depois de o post sair; depois, nenhuma (nulo). O Story não tem
 * fila: ele sai do ar em 24 horas, e a leitura dele é a que a medida do plano pede antes de ele sumir (PC8; ERR-321). Depois
 * dela, nenhuma: a de 24 horas depois cairia no Story que já sumiu.
 */
export function proximaLeitura(publicadoEm: Date, agora: Date, formato: string | null = null): Date | null {
  if (formato === 'story') return null;
  const fim = publicadoEm.getTime() + DIAS_DE_LEITURA * DIA_MS;
  if (agora.getTime() >= fim) return null;
  return new Date(Math.min(agora.getTime() + INTERVALO_DE_LEITURA_H * HORA_MS, fim));
}
