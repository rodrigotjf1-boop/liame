import type { ContentInstagramXray, ContentInstagramXrayResponse, ContentProduct, ContentProductsResponse } from '@liame/contracts';
import { inteiro, reaisDeMicros } from '@/lib/formato';

// Minha marca › Raio-x do Instagram (mockups/prototipo-raio-x-biblioteca.html, P48 aprovado em 28/11/2026; plano de
// conteúdo, PC1, parte 3; D-PC-30 e D-PC-35): os textos e as contas puras da página, sem React, para a tela e para os
// testes. Os números vêm prontos do servidor (`GET /v1/content/instagram-xray` e `GET /v1/content/products`); aqui, só o
// que a tela escreve com eles. As frases do protótipo traziam o exemplo escrito à mão: aqui elas saem dos números.

/** Um trecho de frase: texto comum ou em negrito (a frase do Lite destaca o número que importa). */
export type Trecho = string | { b: string };

/** O texto corrido dos trechos (o leitor de tela e os testes). */
export const textoDe = (trechos: readonly Trecho[]): string => trechos.map((t) => (typeof t === 'string' ? t : t.b)).join('');

const umaCasaFmt = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const ateUmaCasaFmt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

/** O alcance e as contagens: inteiro com ponto de milhar ("1.143"); a mediana de um número par de posts arredonda. */
export const alcance = (n: number): string => inteiro(Math.round(n));

/** Por mil alcançados, sempre com uma casa: "2,1". */
export const porMil = (n: number): string => umaCasaFmt.format(n);

/** "3,5×". */
export const vezes = (n: number): string => `${umaCasaFmt.format(n)}×`;

/** Uma casa só quando precisa: "4,3", "46". */
export const ateUmaCasa = (n: number): string => ateUmaCasaFmt.format(n);

/** A variação inteira com o sinal de menos tipográfico: "−50%", "+12%", "0%"; nula sem o valor de antes. */
export function variacaoInteira(agora: number | null, antes: number | null): string | null {
  if (agora === null || antes === null || antes <= 0) return null;
  const p = Math.round(((agora - antes) / antes) * 100);
  return p > 0 ? `+${inteiro(p)}%` : p < 0 ? `−${inteiro(-p)}%` : '0%';
}

/** A porcentagem de um produto que sobe ou cai, com o sinal: "+19%", "−29%". */
export const comSinal = (p: number): string => (p > 0 ? `+${inteiro(p)}%` : p < 0 ? `−${inteiro(-p)}%` : '0%');

const DIAS_CURTOS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const DIAS_LONGOS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const DIAS_NA_FRASE = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
/** A grade começa na segunda, como no protótipo (o servidor conta 0 = domingo). */
export const DIAS_DA_GRADE = [1, 2, 3, 4, 5, 6, 0] as const;
export const diaCurto = (d: number): string => DIAS_CURTOS[d] ?? String(d);
const masculino = (d: number) => d === 0 || d === 6;

const dd = (n: number) => String(n).padStart(2, '0');

/** O dia de um instante, no fuso de quem vê: "14/09" (com o ano quando não é o de agora). */
export function diaDoInstante(iso: string, agora: Date): string {
  const d = new Date(iso);
  const base = `${dd(d.getDate())}/${dd(d.getMonth() + 1)}`;
  return d.getFullYear() === agora.getFullYear() ? base : `${base}/${d.getFullYear()}`;
}

/** O dia "2026-11-02" como "02/11". */
export const diaEMes = (dia: string): string => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;

/** "qui 26/11, 19:40": o dia da semana, o dia e a hora em que o post saiu, no fuso de quem vê. */
export function quandoSaiu(iso: string, agora: Date): string {
  const d = new Date(iso);
  return `${diaCurto(d.getDay())} ${diaDoInstante(iso, agora)}, ${dd(d.getHours())}:${dd(d.getMinutes())}`;
}

/** "hoje às 07:22", "ontem às 07:22" ou "em 27/11 às 07:22": quando a leitura aconteceu. */
export function quandoFoiLido(iso: string, agora: Date): string {
  const d = new Date(iso);
  const hora = `${dd(d.getHours())}:${dd(d.getMinutes())}`;
  const dia = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dias = Math.round((dia(agora) - dia(d)) / 86_400_000);
  if (dias === 0) return `hoje às ${hora}`;
  if (dias === 1) return `ontem às ${hora}`;
  return `em ${diaDoInstante(iso, agora)} às ${hora}`;
}

/** "Lido hoje às 07:22", "Lido ontem às 07:22" ou "Lido em 27/11 às 07:22" (o frescor do cartão). */
export const lidoEm = (iso: string, agora: Date): string => `Lido ${quandoFoiLido(iso, agora)}`;

/** "às 07:20" (hoje), "amanhã às 07:20" ou "em 30/11 às 07:20": quando é a próxima leitura. */
export function proximaLeitura(iso: string, agora: Date): string {
  const d = new Date(iso);
  const hora = `${dd(d.getHours())}:${dd(d.getMinutes())}`;
  const dia = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dias = Math.round((dia(d) - dia(agora)) / 86_400_000);
  if (dias <= 0) return `às ${hora}`;
  if (dias === 1) return `amanhã às ${hora}`;
  return `em ${diaDoInstante(iso, agora)} às ${hora}`;
}

/** "07:20", a hora de um instante no fuso de quem vê. */
export function horaDoInstante(iso: string): string {
  const d = new Date(iso);
  return `${dd(d.getHours())}:${dd(d.getMinutes())}`;
}

// ---------------------------------------------------------------- os formatos

type NomeDoFormato = { nome: string; comArtigo: string; abre: string; plural: string; enviado: string };
const FORMATOS: Record<string, NomeDoFormato> = {
  reels: { nome: 'Reels', comArtigo: 'o Reels', abre: 'O Reels', plural: 'Reels', enviado: 'enviado' },
  carrossel: { nome: 'Carrossel', comArtigo: 'o carrossel', abre: 'O carrossel', plural: 'carrosséis', enviado: 'enviado' },
  foto: { nome: 'Foto', comArtigo: 'a foto', abre: 'A foto', plural: 'fotos', enviado: 'enviada' },
  video: { nome: 'Vídeo', comArtigo: 'o vídeo', abre: 'O vídeo', plural: 'vídeos', enviado: 'enviado' },
};
/** O nome do formato como a tela escreve; o formato que o contrato venha a ter fica com o código. */
export const formato = (kind: string): NomeDoFormato => FORMATOS[kind] ?? { nome: kind, comArtigo: kind, abre: kind, plural: kind, enviado: 'enviado' };

type Formato = ContentInstagramXray['formats'][number];

/** Os formatos do que mais postou ao que menos (como no protótipo: foto, carrossel, Reels). */
export const formatosPelaQuantidade = (fs: readonly Formato[]): Formato[] => [...fs].sort((a, b) => b.posts - a.posts);

/** O formato que mais alcança (pela mediana) e o mais usado entre os outros, para comparar; nulo sem os números. */
export function comparacaoDosFormatos(fs: readonly Formato[]): { melhor: Formato; base: Formato | null } | null {
  const comNumero = fs.filter((f) => f.reach_median !== null);
  if (!comNumero.length) return null;
  const melhor = [...comNumero].sort((a, b) => b.reach_median! - a.reach_median! || b.posts - a.posts)[0]!;
  const base = formatosPelaQuantidade(comNumero.filter((f) => f !== melhor && (f.reach_median ?? 0) > 0))[0] ?? null;
  return { melhor, base };
}

/** As semanas cobertas pela leitura (do post mais antigo ao mais novo), para dizer "só 4 em 11 semanas". */
export function semanasDaLeitura(c: ContentInstagramXray['coverage']): number | null {
  if (!c.oldest || !c.newest) return null;
  return Math.max(1, Math.round((Date.parse(c.newest) - Date.parse(c.oldest)) / (7 * 86_400_000)));
}

/** A frase dos formatos (Lite): "O Reels alcança 3,5× a foto (pela mediana) e é enviado 2,7× mais, mas foram só 4 em 11 semanas." */
export function fraseDosFormatos(x: ContentInstagramXray): Trecho[] | null {
  const c = comparacaoDosFormatos(x.formats);
  if (!c) return null;
  const m = formato(c.melhor.kind);
  if (!c.base) {
    return [`Só ${m.plural} nos `, { b: `${inteiro(x.coverage.posts)} posts` }, ': alcance mediano de ', { b: alcance(c.melhor.reach_median!) }, '.'];
  }
  const b = formato(c.base.kind);
  const razao = c.melhor.reach_median! / c.base.reach_median!;
  const t: Trecho[] = [`${m.abre.split(' ')[0]} `, { b: m.comArtigo.split(' ').slice(1).join(' ') }, ' alcança ', { b: vezes(razao) }, ` ${b.comArtigo} (pela mediana)`];
  const envM = c.melhor.shares_per_1000;
  const envB = c.base.shares_per_1000;
  if (envM !== null && envB !== null && envB > 0 && envM / envB >= 1.1) t.push(` e é ${m.enviado} `, { b: vezes(envM / envB) }, ' mais');
  if (c.melhor.test) {
    const semanas = semanasDaLeitura(x.coverage);
    t.push(`, mas ${c.melhor.posts === 1 ? 'foi só 1' : `foram só ${inteiro(c.melhor.posts)}`}${semanas ? ` em ${inteiro(semanas)} ${semanas === 1 ? 'semana' : 'semanas'}` : ''}`);
  }
  t.push('.');
  return t;
}

// ---------------------------------------------------------------- o "quando"

/** As faixas de hora do servidor (`FAIXAS_DE_HORA`, no fuso da loja), com o rótulo da grade e a frase. */
export const FAIXAS = [
  { id: 'madrugada', de: 0, ate: 6, rotulo: '0–6h', entre: 'entre 0h e 5h59', das: 'das 0h às 5h59' },
  { id: 'manha', de: 6, ate: 11, rotulo: '6–11h', entre: 'entre 6h e 10h59', das: 'das 6h às 10h59' },
  { id: 'almoco', de: 11, ate: 14, rotulo: '11–14h', entre: 'entre 11h e 13h59', das: 'das 11h às 13h59' },
  { id: 'tarde', de: 14, ate: 17, rotulo: '14–17h', entre: 'entre 14h e 16h59', das: 'das 14h às 16h59' },
  { id: 'fim_da_tarde', de: 17, ate: 20, rotulo: '17–20h', entre: 'entre 17h e 19h59', das: 'das 17h às 19h59' },
  { id: 'noite', de: 20, ate: 24, rotulo: '20–24h', entre: 'entre 20h e 23h59', das: 'das 20h às 23h59' },
] as const;
export type Faixa = (typeof FAIXAS)[number];

type Celula = ContentInstagramXray['when']['grid'][number];

/** Com menos disto, a célula diz "poucos" e não entra no "melhor" (o protótipo). */
export const POSTS_PARA_COMPARAR = 3;

/** A célula da grade (dia × faixa); nula sem post. */
export const celula = (grade: readonly Celula[], dia: number, faixa: string): Celula | null => grade.find((c) => c.weekday === dia && c.band === faixa) ?? null;

/** As faixas que a grade mostra: as seis do servidor e, se o contrato trouxer outra, ela no fim, com o código. */
export function faixasDaGrade(grade: readonly Celula[]): Array<{ id: string; rotulo: string; entre: string; das: string; de: number; ate: number }> {
  const extras = [...new Set(grade.map((c) => c.band))].filter((b) => !FAIXAS.some((f) => f.id === b));
  return [...FAIXAS, ...extras.map((id) => ({ id, rotulo: id, entre: id, das: id, de: -1, ate: -1 }))];
}

/** Os pedidos da loja em cada faixa (a soma das horas e a parte do total, inteira); nulo sem os pedidos por hora. */
export function pedidosPorFaixa(porHora: readonly number[] | null): Array<{ id: string; pedidos: number; parte: number }> | null {
  if (!porHora || porHora.length !== 24) return null;
  const total = porHora.reduce((t, n) => t + n, 0);
  if (total <= 0) return null;
  return FAIXAS.map((f) => {
    const pedidos = porHora.slice(f.de, f.ate).reduce((t, n) => t + n, 0);
    return { id: f.id, pedidos, parte: Math.round((pedidos / total) * 100) };
  });
}

/** A faixa em que a loja mais vende (no empate, a primeira). */
export function picoDePedidos(faixas: ReturnType<typeof pedidosPorFaixa>): Faixa | null {
  if (!faixas) return null;
  const max = Math.max(...faixas.map((f) => f.pedidos));
  return FAIXAS.find((f) => faixas.find((x) => x.id === f.id)?.pedidos === max) ?? null;
}

/** Os posts de cada faixa (somando os dias). */
export function postsPorFaixa(grade: readonly Celula[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const c of grade) m.set(c.band, (m.get(c.band) ?? 0) + c.posts);
  return m;
}

/** A célula de melhor alcance mediano entre as que têm 3 posts ou mais (no empate, a de mais posts). */
export function melhorCelula(grade: readonly Celula[]): Celula | null {
  return [...grade].filter((c) => c.posts >= POSTS_PARA_COMPARAR && c.reach_median !== null).sort((a, b) => b.reach_median! - a.reach_median! || b.posts - a.posts)[0] ?? null;
}

const faixaPeloId = (id: string) => FAIXAS.find((f) => f.id === id) ?? null;

/** "numa quarta-feira", "num sábado". */
const numDia = (d: number) => `${masculino(d) ? 'num' : 'numa'} ${DIAS_LONGOS[d]}`;
/** "na quarta-feira", "no sábado". */
const noDia = (d: number) => `${masculino(d) ? 'no' : 'na'} ${DIAS_LONGOS[d]}`;

/** "Nenhum saiu numa quarta-feira." ou "Nenhum saiu na terça-feira, na quarta-feira nem no sábado." */
export function fraseDosDiasSemPost(dias: readonly number[]): string | null {
  const ordem = DIAS_DA_GRADE.filter((d) => dias.includes(d));
  if (!ordem.length || ordem.length === 7) return null;
  if (ordem.length === 1) return `Nenhum saiu ${numDia(ordem[0]!)}.`;
  const nomes = ordem.map(noDia);
  return `Nenhum saiu ${nomes.slice(0, -1).join(', ')} nem ${nomes.at(-1)}.`;
}

/** O espaço entre os posts, pela mediana: "Um post a cada 2,5 dias, pela mediana." */
export function fraseDoEspaco(dias: number | null): string | null {
  if (dias === null) return null;
  if (dias < 1) return 'Mais de um post por dia, pela mediana do espaço entre eles.';
  if (dias === 1) return 'Um post por dia, pela mediana do espaço entre eles.';
  return `Um post a cada ${ateUmaCasa(dias)} dias, pela mediana do espaço entre eles.`;
}

/**
 * A frase do "quando" (Lite): "32 dos 50 posts saíram entre 17h e 19h59, antes do pico de pedidos (das 20h às 23h59).
 * Nenhum saiu numa quarta-feira. Um post a cada 1,5 dias, pela mediana do espaço entre eles."
 */
export function fraseDoQuando(x: ContentInstagramXray, porHora: readonly number[] | null): Trecho[] {
  const t: Trecho[] = [];
  const total = x.when.grid.reduce((s, c) => s + c.posts, 0);
  const porFaixa = postsPorFaixa(x.when.grid);
  const maisUsada = FAIXAS.map((f) => ({ f, n: porFaixa.get(f.id) ?? 0 })).sort((a, b) => b.n - a.n)[0];
  if (maisUsada && maisUsada.n > 0) {
    t.push({ b: `${inteiro(maisUsada.n)} dos ${inteiro(total)} posts` }, ` saíram ${maisUsada.f.entre}`);
    const pico = picoDePedidos(pedidosPorFaixa(porHora));
    if (pico) {
      const i = FAIXAS.indexOf(maisUsada.f);
      const j = FAIXAS.indexOf(pico);
      t.push(i === j ? `, no pico de pedidos da loja` : `, ${i < j ? 'antes' : 'depois'} do pico de pedidos (${pico.das})`);
    }
    t.push('. ');
  }
  const semPost = fraseDosDiasSemPost(x.when.weekdays_without_posts);
  if (semPost) t.push({ b: semPost }, ' ');
  const espaco = fraseDoEspaco(x.when.gap_days_median);
  if (espaco) t.push(espaco);
  return t.length && typeof t.at(-1) === 'string' ? [...t.slice(0, -1), (t.at(-1) as string).trimEnd()] : t;
}

/** O melhor dia e faixa em palavras: "sexta, das 17h às 19h59". */
export function melhorFaixaEmPalavras(c: Celula): string {
  const f = faixaPeloId(c.band);
  return `${DIAS_NA_FRASE[c.weekday] ?? c.weekday}, ${f ? f.das : c.band}`;
}

// ---------------------------------------------------------------- o que funcionou

type Post = ContentInstagramXray['best'][number];

/** "3 dos 5 melhores são fotos" ou "os 5 melhores são fotos"; o melhor e o que ele trouxe. */
export function fraseDosMelhores(melhores: readonly Post[]): Trecho[] | null {
  if (!melhores.length) return null;
  const n = melhores.length;
  const contagem = new Map<string, number>();
  for (const p of melhores) contagem.set(p.kind, (contagem.get(p.kind) ?? 0) + 1);
  const [kind, k] = [...contagem.entries()].sort((a, b) => b[1] - a[1])[0]!;
  const t: Trecho[] = ['O melhor trouxe ', { b: `${porMil(melhores[0]!.engagement_per_1000)} envios e salvos por mil alcançados` }, '. '];
  if (n === 1) t.push(`É ${formato(kind).comArtigo}.`);
  else if (k === n) t.push({ b: `Os ${n} melhores` }, ` são ${formato(kind).plural}.`);
  else t.push({ b: `${k} dos ${n} melhores` }, ` são ${formato(kind).plural}.`);
  return t;
}

/** "Os 5 piores não trouxeram nenhum envio nem salvo." ou "2 dos 5 piores…"; nula quando todos trouxeram algo. */
export function fraseDosPiores(piores: readonly Post[]): string | null {
  const zerados = piores.filter((p) => p.engagement_per_1000 === 0).length;
  if (!zerados) return null;
  if (zerados === piores.length) return piores.length === 1 ? 'O pior não trouxe nenhum envio nem salvo.' : `Os ${piores.length} piores não trouxeram nenhum envio nem salvo.`;
  return `${zerados} dos ${piores.length} piores não ${zerados === 1 ? 'trouxe' : 'trouxeram'} nenhum envio nem salvo.`;
}

/** O post em palavras: "Foto de qui 26/11, 19:40". */
export const nomeDoPost = (p: Pick<Post, 'kind' | 'published_at'>, agora: Date): string => `${formato(p.kind).nome} de ${quandoSaiu(p.published_at, agora)}`;

// ---------------------------------------------------------------- a cobertura, a tendência e as legendas

/** "Os 50 posts de 14/09 a 26/11, 48 com os números." */
export function coberturaEmPalavras(c: ContentInstagramXray['coverage'], agora: Date): string {
  const posts = c.posts === 1 ? '1 post' : `${inteiro(c.posts)} posts`;
  const periodo = c.oldest && c.newest ? (c.posts === 1 ? ` de ${diaDoInstante(c.oldest, agora)}` : ` de ${diaDoInstante(c.oldest, agora)} a ${diaDoInstante(c.newest, agora)}`) : '';
  const numeros = c.with_metrics === c.posts ? (c.posts === 1 ? ', com os números' : ', todos com os números') : `, ${inteiro(c.with_metrics)} com os números`;
  return `${c.posts === 1 ? 'O' : 'Os'} ${posts}${periodo}${numeros}`;
}

/** "1 post" / "16 posts". */
export const posts = (n: number): string => (n === 1 ? '1 post' : `${inteiro(n)} posts`);

/** O que o cartão de cada número de legenda diz embaixo: "23 dos 50 posts". A parte vem em porcentagem com uma casa. */
export function deQuantos(pct: number | null, total: number): string | null {
  if (pct === null || total <= 0) return null;
  return `${inteiro(Math.round((pct * total) / 100))} dos ${inteiro(total)} posts`;
}

/** O limite de hashtags do Instagram (5 por post, desde dezembro de 2025; base §20.3). */
export const LIMITE_DE_HASHTAGS = 5;

// ---------------------------------------------------------------- a linha do cartão de Minha marca

/**
 * Os três números do cartão de Minha marca (D-PC-30): o formato que mais alcança, a melhor faixa e a tendência do
 * alcance. "Reels alcança 3,5× a foto · melhor faixa: sexta, das 17h às 19h59 · alcance das últimas 4 semanas: −50%".
 */
export function linhaDoCartao(r: ContentInstagramXrayResponse, agora: Date): string | null {
  const s = r.availability.status;
  if (s === 'desligado_pela_liame') return null;
  if (s === 'sem_conta') return 'Conecte o Instagram para ver o raio-x: os formatos, as horas e o que funcionou.';
  if (s === 'duas_contas') return 'Há duas contas do Instagram ligadas a esta marca: deixe uma só em Contas conectadas para ver o raio-x.';
  const x = r.xray;
  if (!x || x.coverage.posts === 0) {
    if (r.reading?.situation === 'primeira_leitura') return 'Lendo o Instagram até 12 meses atrás…';
    if (r.reading?.situation === 'falhou') return 'Não deu para ler o Instagram agora. O Liame tenta de novo sozinho.';
    if (r.reading?.situation === 'sem_permissao') return 'A autorização da Meta não deixa ler o Instagram.';
    return 'Nenhum post no Instagram ainda.';
  }
  const partes: string[] = [];
  const c = comparacaoDosFormatos(x.formats);
  if (c?.base) partes.push(`${formato(c.melhor.kind).nome} alcança ${vezes(c.melhor.reach_median! / c.base.reach_median!)} ${formato(c.base.kind).comArtigo}`);
  else if (c) partes.push(`${formato(c.melhor.kind).nome}: alcance mediano de ${alcance(c.melhor.reach_median!)}`);
  const cel = melhorCelula(x.when.grid);
  if (cel) partes.push(`melhor faixa: ${melhorFaixaEmPalavras(cel)}`);
  const v = variacaoInteira(x.trend.last.reach_mean, x.trend.previous.reach_mean);
  if (v) partes.push(`alcance das últimas 4 semanas: ${v}`);
  if (!partes.length) return `${coberturaEmPalavras(x.coverage, agora)}. Os números aparecem quando a Meta mandar o alcance.`;
  return partes.join(' · ');
}

// ---------------------------------------------------------------- os produtos para o conteúdo

export type OrdemDosProdutos = 'pedidos' | 'receita';

/** Os produtos na ordem pedida (pedidos: a do servidor; receita: a maior primeiro, sem ponto flutuante). */
export function produtosNaOrdem(ps: readonly ContentProduct[], ordem: OrdemDosProdutos): ContentProduct[] {
  if (ordem === 'pedidos') return [...ps].sort((a, b) => a.rank - b.rank);
  return [...ps].sort((a, b) => {
    const d = BigInt(b.revenue_micros) - BigInt(a.revenue_micros);
    return d > 0n ? 1 : d < 0n ? -1 : a.rank - b.rank;
  });
}

/** Quantos o Lite mostra; o Pro (ou "Ver detalhes") mostra até 10, como o protótipo. */
export const PRODUTOS_NO_LITE = 5;
export const PRODUTOS_NO_PRO = 10;

const comDestaque = (ps: readonly ContentProduct[], d: string) => [...ps].filter((p) => p.highlights.includes(d)).sort((a, b) => a.rank - b.rank);

/** "A, B e C". */
function lista(itens: readonly Trecho[][]): Trecho[] {
  const t: Trecho[] = [];
  itens.forEach((it, i) => {
    if (i > 0) t.push(i === itens.length - 1 ? ' e ' : ', ');
    t.push(...it);
  });
  return t;
}

/** O destaque "Vende bem e nunca apareceu": "Trio Kids, o 2º mais vendido (429 pedidos), e Trio 01, o 3º (383): nenhum dos dois foi citado nas legendas dos 50 posts lidos e nenhum tem foto em Fotos." */
export function fraseNuncaApareceu(ps: readonly ContentProduct[], postsLidos: number | null): Trecho[] {
  const todos = comDestaque(ps, 'vende_bem_nunca_apareceu');
  if (!todos.length) return ['Nenhum: os mais vendidos já apareceram nas legendas dos posts.'];
  const itens = todos.slice(0, 3);
  const n = itens.length;
  const t: Trecho[] = [];
  itens.forEach((p, i) => {
    if (i > 0) t.push(i === n - 1 ? ', e ' : ', ');
    const subindo = p.trend === 'subindo' && p.trend_percent !== null ? `, subindo ${inteiro(p.trend_percent)}%` : '';
    t.push({ b: p.name }, `, o ${p.rank}º${i === 0 ? ' mais vendido' : ''} (${inteiro(p.orders)}${i === 0 ? (p.orders === 1 ? ' pedido' : ' pedidos') : ''}${subindo})`);
  });
  const onde = postsLidos ? `nas legendas dos ${inteiro(postsLidos)} posts lidos` : 'nas legendas dos posts lidos';
  t.push(`: ${n === 1 ? 'não foi citado' : n === 2 ? 'nenhum dos dois foi citado' : 'nenhum deles foi citado'} ${onde}`);
  const comFoto = itens.filter((p) => p.seen.photos > 0).length;
  if (comFoto === 0) t.push(n === 1 ? ' e não tem foto em Fotos' : ' e nenhum tem foto em Fotos');
  else t.push(n === 1 ? '; já tem foto em Fotos para usar' : `; ${comFoto} ${comFoto === 1 ? 'deles tem' : 'deles têm'} foto em Fotos para usar`);
  t.push('.');
  if (todos.length > n) t.push(` E mais ${inteiro(todos.length - n)}.`);
  return t;
}

/** O destaque "Subindo": "Tô com visita em casa, de 52 para 134 pedidos (+158%, a maior receita das 4 semanas)." */
export function fraseSubindo(ps: readonly ContentProduct[]): Trecho[] {
  const todos = comDestaque(ps, 'subindo');
  if (!todos.length) return ['Nenhum produto subindo contra as 4 semanas antes.'];
  const maiorReceita = produtosNaOrdem(ps, 'receita')[0]?.code;
  const t: Trecho[] = [];
  todos.slice(0, 3).forEach((p, i) => {
    if (i > 0) t.push('; ');
    const extra = [p.trend_percent !== null ? comSinal(p.trend_percent) : null, p.code === maiorReceita ? 'a maior receita das 4 semanas' : null].filter(Boolean).join(', ');
    t.push({ b: p.name }, `, de ${inteiro(p.previous.orders)} para ${inteiro(p.orders)} pedidos${extra ? ` (${extra})` : ''}`);
  });
  t.push('.');
  if (todos.length > 3) t.push(` E mais ${inteiro(todos.length - 3)}.`);
  return t;
}

/** O destaque "Margem boa, pouca venda"; `falta` quando ainda não dá (menos de 5 produtos com o custo). */
export function fraseMargemBoa(ps: readonly ContentProduct[]): { falta: boolean; trechos: Trecho[] } {
  const comCusto = ps.filter((p) => p.margin_percent !== null).length;
  if (comCusto < 5) {
    return {
      falta: true,
      trechos: ['Ainda não dá: o custo dos produtos não chega do Regem (ou chega zerado, e a margem sairia 100%). Aparece quando o custo estiver cadastrado lá.'],
    };
  }
  const todos = comDestaque(ps, 'margem_boa_pouca_venda');
  if (!todos.length) return { falta: false, trechos: ['Nenhum produto com a margem acima da do meio e os pedidos abaixo.'] };
  const t = lista(todos.slice(0, 3).map((p) => [{ b: p.name }, ` (margem de ${ateUmaCasa(p.margin_percent!)}%, ${inteiro(p.orders)} ${p.orders === 1 ? 'pedido' : 'pedidos'})`]));
  t.push(': candidatos a destaque ou promoção.');
  return { falta: false, trechos: t };
}

/** O produto no Instagram: "5 posts, o último em 26/11"; nulo quando nunca apareceu. */
export function noInstagram(p: ContentProduct, agora: Date): string | null {
  const n = p.seen.instagram_posts;
  if (n === 0) return null;
  return `${posts(n)}${p.seen.last_post_at ? `, o último em ${diaDoInstante(p.seen.last_post_at, agora)}` : ''}`;
}

/** A tendência de um produto em palavras para o leitor de tela. */
export const tendenciaEmPalavras = (trend: string): string => ({ subindo: 'subindo', caindo: 'caindo', estavel: 'estável', novo: 'novo' })[trend] ?? trend;

/** Os produtos citados nas legendas e os que vendem bem e nunca apareceram (a lista das legendas, no Pro). */
export function fraseDosProdutosCitados(ps: readonly ContentProduct[]): Trecho[] | null {
  const citados = [...ps].filter((p) => p.seen.instagram_posts > 0).sort((a, b) => b.seen.instagram_posts - a.seen.instagram_posts || a.rank - b.rank);
  const nunca = comDestaque(ps, 'vende_bem_nunca_apareceu').slice(0, 3);
  if (!citados.length && !nunca.length) return null;
  const t: Trecho[] = [{ b: 'Produtos citados: ' }];
  if (citados.length) t.push(citados.slice(0, 4).map((p, i) => `${p.name} em ${i === 0 ? posts(p.seen.instagram_posts) : inteiro(p.seen.instagram_posts)}`).join(', '), '.');
  else t.push('nenhum produto do ranking aparece nas legendas.');
  if (nunca.length) {
    const nomes = nunca.map((p) => p.name);
    const posicoes = nunca.map((p) => `o ${p.rank}º`);
    const juntar = (xs: string[]) => (xs.length === 1 ? xs[0]! : `${xs.slice(0, -1).join(', ')} e ${xs.at(-1)}`);
    t.push(` ${juntar(nomes)}, ${juntar(posicoes)} ${nunca.length === 1 ? 'mais vendido' : 'mais vendidos'}, em nenhum.`);
  }
  return t;
}

/** "Pedidos confirmados de 31/10 a 27/11, contra os 28 dias antes." */
export function periodoDosProdutos(r: NonNullable<ContentProductsResponse['ranking']>): string {
  return `Pedidos confirmados de ${diaEMes(r.from)} a ${diaEMes(r.to)}, contra os ${inteiro(r.days)} dias antes`;
}

/** A nota dos pedidos sem o código do produto do Regem (D-PC-35): fora do ranking, com a contagem. */
export function fraseSemCodigo(s: NonNullable<ContentProductsResponse['ranking']>['without_code']): Trecho[] {
  if (s.orders === 0) return ['Todos os itens das 4 semanas chegaram com o código do produto do Regem.'];
  const t: Trecho[] = [
    { b: `${s.orders === 1 ? '1 pedido' : `${inteiro(s.orders)} pedidos`} (${reaisDeMicros(s.revenue_micros, 0)}) ${s.orders === 1 ? 'chegou' : 'chegaram'} sem o código do produto do Regem` },
    ' nas 4 semanas. Ficam fora do ranking até o código do produto estar ligado no Regem.',
  ];
  if (s.names.length) t.push(` Os nomes que mais chegaram assim: ${s.names.slice(0, 5).join(', ')}.`);
  return t;
}
