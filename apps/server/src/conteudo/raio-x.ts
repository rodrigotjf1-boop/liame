// O raio-x do Instagram da marca por código (plano de conteúdo, PC1, parte 2; seção 5.1; D-PC-6 e D-PC-30). Contas
// puras, sem banco e sem IA: o serviço traz as publicações guardadas pela leitura de "Do seu Instagram" (até 300 ou 12
// meses com a função `plano_conteudo`) e as horas em que a loja vende; aqui saem os números que o plano usa e que a
// página Minha marca › Raio-x do Instagram mostra (P48). A média e a mediana andam juntas: um post que estoura não
// decide sozinho. Os envios, os salvos e os comentários vão por mil alcançados, como a própria Meta mede.

/** Uma publicação guardada, como o serviço lê do banco. */
export type PublicacaoDoRaioX = {
  id: string;
  kind: 'reels' | 'foto' | 'carrossel' | 'video';
  caption: string;
  permalink: string | null;
  published_at: string;
  reach: number | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  saved: number | null;
  shares: number | null;
  metrics_read_at: string | null;
};

/** As faixas de hora do "quando" (no fuso da loja). */
export const FAIXAS_DE_HORA = [
  { id: 'madrugada', de: 0, ate: 5 },
  { id: 'manha', de: 6, ate: 10 },
  { id: 'almoco', de: 11, ate: 13 },
  { id: 'tarde', de: 14, ate: 16 },
  { id: 'fim_da_tarde', de: 17, ate: 19 },
  { id: 'noite', de: 20, ate: 23 },
] as const;
export type FaixaDeHora = (typeof FAIXAS_DE_HORA)[number]['id'];

/** Abaixo disto, o formato entra como teste no plano (R3): o número ainda não diz nada. */
export const MINIMO_POR_FORMATO = 5;
/** O post com menos de 48 horas ainda está contando (os números do Instagram atrasam até 48 horas). */
export const HORAS_CONTANDO = 48;
/** O melhor e o pior só entre os que alcançaram pelo menos isto (por mil alcançados num alcance pequeno é ruído). */
export const ALCANCE_MINIMO_DO_RANKING = 100;
/** Quantos melhores e piores. */
export const MELHORES_E_PIORES = 5;

const mediana = (v: readonly number[]): number | null => {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const media = (v: readonly number[]): number | null => (v.length ? v.reduce((t, n) => t + n, 0) / v.length : null);
const umaCasa = (n: number | null): number | null => (n === null ? null : Math.round(n * 10) / 10);
const porMil = (n: number, alcance: number): number => (alcance > 0 ? (n * 1000) / alcance : 0);

/** O dia da semana (0 = domingo) e a hora de um instante, no fuso dado. */
export function diaEHoraNoFuso(instante: string, fuso: string): { dia: number; hora: number; data: string } {
  const partes = new Intl.DateTimeFormat('en-CA', { timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', weekday: 'short', hourCycle: 'h23' }).formatToParts(new Date(instante));
  const p = (t: string) => partes.find((x) => x.type === t)?.value ?? '';
  const dias = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return { dia: dias.indexOf(p('weekday')), hora: Number(p('hour')), data: `${p('year')}-${p('month')}-${p('day')}` };
}

export function faixaDaHora(hora: number): FaixaDeHora {
  return (FAIXAS_DE_HORA.find((f) => hora >= f.de && hora <= f.ate) ?? FAIXAS_DE_HORA[0]).id;
}

/** As publicações com os números lidos que saíram de `de` a `ate` (dias no fuso da loja, inclusive). */
function comNumerosNaJanela(publicacoes: readonly PublicacaoDoRaioX[], fuso: string, de: string, ate: string): PublicacaoDoRaioX[] {
  return publicacoes.filter((p) => {
    if (!p.metrics_read_at || p.reach === null) return false;
    const dia = diaEHoraNoFuso(p.published_at, fuso).data;
    return dia >= de && dia <= ate;
  });
}

/**
 * O alcance médio por post de `de` a `ate` (uma casa), dos posts com os números; nulo sem nenhum. É a conta da tendência
 * do raio-x (as 4 semanas completas até ontem) e da meta de "Força da marca" do plano (D-PC-15, `meta-do-plano.ts`).
 */
export function alcanceMedioNaJanela(publicacoes: readonly PublicacaoDoRaioX[], fuso: string, de: string, ate: string): number | null {
  return umaCasa(media(comNumerosNaJanela(publicacoes, fuso, de, ate).map((p) => p.reach!)));
}

/**
 * Os envios e os salvos por mil alcançados de `de` a `ate` (uma casa), sobre as somas dos posts com os números (como os
 * formatos do raio-x e o ranking do engajamento); nulo sem alcance. A meta de "Engajamento" do plano (D-PC-15).
 */
export function enviosESalvosPorMilNaJanela(publicacoes: readonly PublicacaoDoRaioX[], fuso: string, de: string, ate: string): number | null {
  const ps = comNumerosNaJanela(publicacoes, fuso, de, ate);
  const alcance = ps.reduce((t, p) => t + (p.reach ?? 0), 0);
  if (alcance <= 0) return null;
  return umaCasa(porMil(ps.reduce((t, p) => t + (p.shares ?? 0) + (p.saved ?? 0), 0), alcance));
}

/** As hashtags de uma legenda, em minúsculas e sem repetir. */
export function hashtags(legenda: string): string[] {
  return [...new Set((legenda.match(/#[\p{L}\p{N}_]+/gu) ?? []).map((h) => h.toLowerCase()))];
}

/** As palavras que chamam para a ação (pedir, comprar, link, cupom), sem acento. */
const CHAMADAS = /\b(peca|pede|pedir|peça|compre|garanta|chama|chame|link|bio|cardapio|cupom|delivery|ifood|whatsapp|encomende|reserve|aproveite)\b/iu;

export function temChamada(legenda: string): boolean {
  return CHAMADAS.test(legenda.normalize('NFD').replace(/[̀-ͯ]/g, ''));
}

export interface RaioX {
  /** A cobertura da leitura: quantas publicações, desde quando, quantas com os números e se a primeira leitura terminou. */
  coverage: { posts: number; with_metrics: number; oldest: string | null; newest: string | null; first_read_done: boolean };
  formats: Array<{
    kind: string;
    posts: number;
    /** Menos de 5 posts: entra como teste no plano (R3). */
    test: boolean;
    reach_mean: number | null;
    reach_median: number | null;
    views_mean: number | null;
    shares_per_1000: number | null;
    saves_per_1000: number | null;
    comments_per_1000: number | null;
  }>;
  when: {
    /** A grade dia da semana × faixa de hora: os posts e a mediana do alcance de cada célula. */
    grid: Array<{ weekday: number; band: string; posts: number; reach_median: number | null }>;
    /** Os dias da semana sem nenhum post no período. */
    weekdays_without_posts: number[];
    /** A mediana do espaço entre dois posts seguidos, em dias (uma casa). */
    gap_days_median: number | null;
  };
  best: Array<{ id: string; kind: string; permalink: string | null; published_at: string; reach: number; engagement_per_1000: number }>;
  worst: Array<{ id: string; kind: string; permalink: string | null; published_at: string; reach: number; engagement_per_1000: number }>;
  trend: {
    /** As 4 semanas completas até ontem contra as 4 antes: os posts e a média do alcance. */
    last: { from: string; to: string; posts: number; reach_mean: number | null };
    previous: { from: string; to: string; posts: number; reach_mean: number | null };
    /** Posts das últimas 48 horas: os números ainda estão contando. */
    still_counting: number;
  };
  captions: { length_mean: number | null; with_question_pct: number | null; with_call_pct: number | null; hashtags_mean: number | null; top_hashtags: Array<{ tag: string; posts: number }> };
}

/** O dia `n` dias antes de `dia` (AAAA-MM-DD), conta de calendário. */
function diasAntes(dia: string, n: number): string {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

/** Uma publicação no ranking do engajamento: os envios e os salvos por mil alcançados (uma casa). */
export type NoRanking = { id: string; kind: string; permalink: string | null; published_at: string; reach: number; engagement_per_1000: number };

/**
 * O ranking dos posts pelo engajamento (os envios e os salvos por mil alcançados), do maior para o menor: só os que têm
 * os números, que alcançaram pelo menos 100 pessoas e que já passaram das 48 horas em que os números ainda contam. É a
 * régua dos 5 melhores e dos 5 piores do raio-x e da escolha das miniaturas que a IA lê (PC2, parte 4).
 */
export function rankingDoEngajamento(publicacoes: readonly PublicacaoDoRaioX[], agora: Date): NoRanking[] {
  const engajamento = (p: PublicacaoDoRaioX) => porMil((p.shares ?? 0) + (p.saved ?? 0), p.reach ?? 0);
  return publicacoes
    .filter((p) => p.metrics_read_at && p.reach !== null && p.reach >= ALCANCE_MINIMO_DO_RANKING && agora.getTime() - Date.parse(p.published_at) >= HORAS_CONTANDO * 3_600_000)
    .map((p) => ({ id: p.id, kind: p.kind, permalink: p.permalink, published_at: p.published_at, reach: p.reach ?? 0, engagement_per_1000: umaCasa(engajamento(p)) ?? 0 }))
    .sort((a, b) => b.engagement_per_1000 - a.engagement_per_1000 || b.reach - a.reach || a.id.localeCompare(b.id));
}

/** O raio-x a partir das publicações guardadas, no fuso da loja e no dia de hoje (AAAA-MM-DD). */
export function raioX(publicacoes: readonly PublicacaoDoRaioX[], fuso: string, hoje: string, agora: Date): RaioX {
  const comNumeros = publicacoes.filter((p) => p.metrics_read_at && p.reach !== null);
  const datas = publicacoes.map((p) => p.published_at).sort();

  const formatos = (['reels', 'carrossel', 'foto', 'video'] as const)
    .map((kind) => {
      const ps = comNumeros.filter((p) => p.kind === kind);
      const todos = publicacoes.filter((p) => p.kind === kind).length;
      const alcances = ps.map((p) => p.reach ?? 0);
      const somaAlcance = alcances.reduce((t, n) => t + n, 0);
      const soma = (campo: 'shares' | 'saved' | 'comments') => ps.reduce((t, p) => t + (p[campo] ?? 0), 0);
      return {
        kind,
        posts: todos,
        test: todos < MINIMO_POR_FORMATO,
        reach_mean: umaCasa(media(alcances)),
        reach_median: umaCasa(mediana(alcances)),
        views_mean: umaCasa(media(ps.map((p) => p.views ?? 0))),
        shares_per_1000: somaAlcance > 0 ? umaCasa(porMil(soma('shares'), somaAlcance)) : null,
        saves_per_1000: somaAlcance > 0 ? umaCasa(porMil(soma('saved'), somaAlcance)) : null,
        comments_per_1000: somaAlcance > 0 ? umaCasa(porMil(soma('comments'), somaAlcance)) : null,
      };
    })
    .filter((f) => f.posts > 0);

  const noFuso = publicacoes.map((p) => ({ p, ...diaEHoraNoFuso(p.published_at, fuso) }));
  const grade: RaioX['when']['grid'] = [];
  for (let dia = 0; dia < 7; dia++) {
    for (const f of FAIXAS_DE_HORA) {
      const ps = noFuso.filter((x) => x.dia === dia && faixaDaHora(x.hora) === f.id);
      if (!ps.length) continue;
      const alcances = ps.filter((x) => x.p.metrics_read_at && x.p.reach !== null).map((x) => x.p.reach!);
      grade.push({ weekday: dia, band: f.id, posts: ps.length, reach_median: umaCasa(mediana(alcances)) });
    }
  }
  const diasComPost = new Set(noFuso.map((x) => x.dia));
  const ordenadas = [...publicacoes].sort((a, b) => a.published_at.localeCompare(b.published_at));
  const espacos = ordenadas.slice(1).map((p, i) => (Date.parse(p.published_at) - Date.parse(ordenadas[i]!.published_at)) / 86_400_000);

  const noRanking = rankingDoEngajamento(publicacoes, agora);
  const melhores = noRanking.slice(0, MELHORES_E_PIORES);
  const piores = noRanking.length > MELHORES_E_PIORES ? [...noRanking].reverse().slice(0, MELHORES_E_PIORES).filter((p) => !melhores.some((m) => m.id === p.id)) : [];

  const ate = diasAntes(hoje, 1);
  const de = diasAntes(hoje, 28);
  const ateAntes = diasAntes(de, 1);
  const deAntes = diasAntes(de, 28);
  const naJanela = (a: string, b: string) => noFuso.filter((x) => x.data >= a && x.data <= b).map((x) => x.p);
  // A média do alcance pela mesma conta da meta de "Força da marca" do plano (V74).
  const janela = (a: string, b: string) => ({ from: a, to: b, posts: naJanela(a, b).length, reach_mean: alcanceMedioNaJanela(publicacoes, fuso, a, b) });

  const legendas = publicacoes.map((p) => p.caption);
  const comLegenda = legendas.filter((l) => l.trim().length > 0);
  const contagemDeTags = new Map<string, number>();
  for (const l of legendas) for (const h of hashtags(l)) contagemDeTags.set(h, (contagemDeTags.get(h) ?? 0) + 1);
  const pct = (n: number) => (publicacoes.length ? umaCasa((n * 100) / publicacoes.length) : null);

  return {
    coverage: {
      posts: publicacoes.length,
      with_metrics: comNumeros.length,
      oldest: datas[0] ?? null,
      newest: datas.at(-1) ?? null,
      first_read_done: publicacoes.every((p) => p.metrics_read_at !== null),
    },
    formats: formatos,
    when: {
      grid: grade,
      weekdays_without_posts: [0, 1, 2, 3, 4, 5, 6].filter((d) => !diasComPost.has(d)),
      gap_days_median: umaCasa(mediana(espacos)),
    },
    best: melhores,
    worst: piores,
    trend: {
      last: janela(de, ate),
      previous: janela(deAntes, ateAntes),
      still_counting: publicacoes.filter((p) => agora.getTime() - Date.parse(p.published_at) < HORAS_CONTANDO * 3_600_000).length,
    },
    captions: {
      length_mean: umaCasa(media(comLegenda.map((l) => [...l].length))),
      with_question_pct: pct(legendas.filter((l) => l.includes('?')).length),
      with_call_pct: pct(legendas.filter(temChamada).length),
      hashtags_mean: umaCasa(media(legendas.map((l) => hashtags(l).length))),
      top_hashtags: [...contagemDeTags.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, 10)
        .map(([tag, posts]) => ({ tag, posts })),
    },
  };
}
