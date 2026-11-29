import {
  type ContentBrandColor,
  type ContentColorContrast,
  type ContentImagesXray,
  type ContentImageTemplate,
  type ContentInstagramXrayImagesResponse,
  modelContrastPairs,
} from '@liame/contracts';
import {
  BRANCO,
  contraste,
  type CorDaImagem,
  croma,
  deltaE,
  distanciaDoMapa,
  distanciaDoPhash,
  GRADE_DO_TEXTO,
  hexParaLab,
  hexParaRgb,
  juntarCores,
  LIMIAR_DA_COR,
  nomeDaCor,
  rgbParaHex,
  TINTA,
  tintaLegivel,
  UM_TERCO,
} from './imagens.js';

// O que sai do raio-x das imagens, para a marca inteira (plano de conteúdo, PC2, parte 1; seção 5.2 e 5.4; D-PC-7 e
// D-PC-32; P48, estados 1, 2 e 7 e o bloco "As imagens"). Contas puras sobre o que o worker guardou de cada imagem:
// a paleta da marca, os modelos que se repetem, o texto na arte contra o alcance da conta, e a identidade proposta (só
// a proposta: ela vira a sugestão do sistema para a parte "Identidade visual" de Minha marca, que a pessoa confirma ou
// corrige, na parte 2, `marca/identidade-visual.ts`; D-PC-31). Sem IA; as frases saem do código, com os números.

/** A imagem lida de uma publicação, como o serviço lê do banco (com o alcance da publicação, quando a PC1 já leu). */
export type ImagemDaPublicacao = {
  id: string;
  permalink: string | null;
  published_at: string;
  /** O alcance da publicação; nulo sem os números. */
  reach: number | null;
  colors: CorDaImagem[];
  phash: string;
  layout: string;
  text_grid: string;
  text_pct: number;
  has_price: boolean;
};

/** A leitura de uma publicação (lida, falhou ou na fila), para a situação da marca. */
export type LeituraDaPublicacao = { status: string; reason: string | null; read_at: string | null; took_ms: number | null; rss_mb: number | null };

/** Quantas cores a paleta da marca mostra. */
export const CORES_DA_MARCA = 6;
/** A cor que pesa menos que isto (% médio da área) não entra na paleta da marca. */
export const PARTE_MINIMA_NA_MARCA = 1;
/** A cor conta "no post" quando pesa ao menos isto da área dele. */
export const PARTE_NO_POST = 0.05;
/** Dois posts são o mesmo modelo de arte com o mapa de cores até esta diferença média (ΔE76; a medida de 29/11/2026). */
export const LIMIAR_DO_MODELO = 8;
/**
 * A mesma imagem de novo: o pHash até esta distância e o mapa de cores até esta diferença (a mesma arte salva de novo
 * pelo Instagram fica perto de zero nas duas; outra foto do mesmo modelo passa disto em ao menos uma).
 */
export const LIMIAR_DO_REPETIDO_PHASH = 4;
export const LIMIAR_DO_REPETIDO_MAPA = 1.5;
/** O texto no mesmo lugar: os quadros com texto em comum (Jaccard) a partir disto. */
export const TEXTO_NO_MESMO_LUGAR = 0.3;
/** Um modelo se repete com 3 posts ou mais; a mesma imagem, com 2. */
export const MINIMO_DO_MODELO = 3;
export const MINIMO_DO_REPETIDO = 2;
/** Quantos grupos a resposta leva. */
export const GRUPOS_MAX = 10;
/** Um acento é uma cor viva o bastante (croma) e longe o bastante do fundo (ΔE76). */
const CROMA_DO_ACENTO = 25;
const LONGE_DO_FUNDO = 20;
/** As cores de hoje dos modelos do Liame (`packages/video-modelos`), que valem quando a paleta não tem a cor do papel. */
export const CORES_DE_HOJE = { background: TINTA, text: TINTA, highlight: '#ffc24b', band: '#ff6b6b' } as const;

const mediana = (v: readonly number[]): number | null => {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const umaCasa = (n: number): number => Math.round(n * 10) / 10;
const numero = (n: number): string => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(n);

/**
 * A situação da leitura das imagens da marca: `sem_publicacoes`, `na_fila` (nenhuma lida ainda), `lendo` (algumas
 * lidas, outras esperando), `pronta` (nenhuma esperando, ao menos uma lida) ou `falhou` (todas falharam). A publicação
 * ainda sem a linha da leitura (a vez abre de 10 em 10 minutos) conta como esperando.
 */
export function situacaoDasImagens(publicacoes: number, leituras: readonly LeituraDaPublicacao[]): NonNullable<ContentInstagramXrayImagesResponse['reading']> {
  const lidas = leituras.filter((l) => l.status === 'lido');
  const falhas = leituras.filter((l) => l.status === 'falhou');
  const esperando = Math.max(0, publicacoes - lidas.length - falhas.length);
  const situation =
    publicacoes === 0 ? 'sem_publicacoes' : esperando > 0 ? (lidas.length + falhas.length === 0 ? 'na_fila' : 'lendo') : lidas.length > 0 ? 'pronta' : 'falhou';
  const porMotivo = new Map<string, number>();
  for (const f of falhas) porMotivo.set(f.reason ?? 'sem_motivo', (porMotivo.get(f.reason ?? 'sem_motivo') ?? 0) + 1);
  const tempos = leituras.map((l) => l.took_ms).filter((t): t is number => t !== null);
  const memorias = leituras.map((l) => l.rss_mb).filter((m): m is number => m !== null);
  const datas = lidas.map((l) => l.read_at).filter((d): d is string => d !== null).sort();
  const med = mediana(tempos);
  return {
    situation,
    posts: publicacoes,
    read: lidas.length,
    failed: falhas.length,
    waiting: esperando,
    read_at: datas.at(-1) ?? null,
    failures: [...porMotivo.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 20).map(([reason, posts]) => ({ reason, posts })),
    took_ms_median: med === null ? null : Math.round(med),
    took_ms_max: tempos.length ? Math.max(...tempos) : null,
    memory_mb_max: memorias.length ? Math.max(...memorias) : null,
  };
}

type CorAgrupada = { hex: string; peso: number; posts: number };

/**
 * Junta as cores de várias imagens: cada imagem pesa o mesmo (as partes da área dela somam até 1), as cores parecidas
 * viram uma (ΔE76 abaixo do limiar), e cada grupo diz a parte média da área (% sobre as imagens) e em quantas pesa.
 */
function coresJuntas(imagens: ReadonlyArray<{ colors: CorDaImagem[] }>): CorAgrupada[] {
  if (!imagens.length) return [];
  // O peso entra como contagem inteira (milésimos da área), e cada entrada leva de que imagem veio.
  type Entrada = { r: number; g: number; b: number; n: number; imagem: number };
  const entradas: Entrada[] = [];
  imagens.forEach((im, i) => {
    for (const c of im.colors) {
      const rgb = hexParaRgb(c.hex);
      const n = Math.round(c.weight * 1000);
      if (!rgb || n <= 0) continue;
      entradas.push({ r: rgb[0] * n, g: rgb[1] * n, b: rgb[2] * n, n, imagem: i });
    }
  });
  const grupos = juntarCores(entradas, LIMIAR_DA_COR);
  // Em quantas imagens cada grupo pesa: a entrada vai ao grupo mais perto (a mesma régua da junção).
  const presencas = grupos.map(() => new Map<number, number>());
  for (const e of entradas) {
    const lab = hexParaLab(rgbParaHex(e.r / e.n, e.g / e.n, e.b / e.n));
    let melhor = 0;
    for (let g = 1; g < grupos.length; g++) if (deltaE(lab, grupos[g]!.lab) < deltaE(lab, grupos[melhor]!.lab)) melhor = g;
    const m = presencas[melhor]!;
    m.set(e.imagem, (m.get(e.imagem) ?? 0) + e.n / 1000);
  }
  return grupos.map((g, i) => ({
    hex: rgbParaHex(g.r / g.n, g.g / g.n, g.b / g.n),
    peso: (g.n / 1000 / imagens.length) * 100,
    posts: [...presencas[i]!.values()].filter((p) => p >= PARTE_NO_POST).length,
  }));
}

/** A paleta da marca: as cores que mais se repetem em todos os posts lidos, agrupadas, com o código, o nome e o peso. */
export function paletaDaMarca(imagens: ReadonlyArray<{ colors: CorDaImagem[] }>): ContentBrandColor[] {
  return coresJuntas(imagens)
    .filter((c) => c.peso >= PARTE_MINIMA_NA_MARCA)
    .slice(0, CORES_DA_MARCA)
    .map((c) => ({ hex: c.hex, name: nomeDaCor(c.hex), weight_pct: umaCasa(c.peso), posts: c.posts }));
}

const quadrosComTexto = (grade: string): number[] => [...grade].flatMap((c, i) => (c === '1' ? [i] : []));

/** O texto no mesmo lugar: as duas sem texto, ou os quadros com texto em comum a partir do limiar. */
export function textoNoMesmoLugar(a: string, b: string): boolean {
  const qa = new Set(quadrosComTexto(a));
  const qb = new Set(quadrosComTexto(b));
  if (qa.size === 0 || qb.size === 0) return qa.size === qb.size;
  const comum = [...qa].filter((q) => qb.has(q)).length;
  return comum / (qa.size + qb.size - comum) >= TEXTO_NO_MESMO_LUGAR;
}

/** Onde fica o texto de um grupo: a grade da maioria e a parte mediana da arte com texto. */
export function lugarDoTexto(grades: readonly string[], partes: readonly number[]): string {
  if ((mediana(partes) ?? 0) > UM_TERCO) return 'so_texto';
  const G = GRADE_DO_TEXTO;
  const zonas = new Set<string>();
  for (let q = 0; q < G * G; q++) {
    const com = grades.filter((g) => g[q] === '1').length;
    if (com * 2 < grades.length || com === 0) continue;
    const linha = Math.floor(q / G);
    zonas.add(linha < 2 ? 'em_cima' : linha < 4 ? 'no_meio' : 'embaixo');
  }
  if (zonas.size === 0) return 'sem_texto';
  return zonas.size === 1 ? [...zonas][0]! : 'espalhado';
}

const FRASE_DO_LUGAR: Record<string, string> = {
  sem_texto: 'sem texto',
  so_texto: 'só texto',
  em_cima: 'texto em cima',
  no_meio: 'texto no meio',
  embaixo: 'texto embaixo',
  espalhado: 'texto em mais de um lugar',
};

/** Os grupos de posts muito parecidos: os modelos que se repetem (o mapa de cores e o lugar do texto) e a mesma imagem de novo (o pHash). */
export function modelosRepetidos(imagens: readonly ImagemDaPublicacao[], alcanceDaConta: number | null): ContentImageTemplate[] {
  const ordenadas = [...imagens].sort((a, b) => b.published_at.localeCompare(a.published_at) || a.id.localeCompare(b.id));
  // Os modelos: cada post entra no primeiro grupo cujo primeiro post (o mais novo) tem o mapa de cores perto e o texto no
  // mesmo lugar; senão, abre um grupo.
  const modelos: ImagemDaPublicacao[][] = [];
  for (const im of ordenadas) {
    const grupo = modelos.find((g) => distanciaDoMapa(g[0]!.layout, im.layout) <= LIMIAR_DO_MODELO && textoNoMesmoLugar(g[0]!.text_grid, im.text_grid));
    if (grupo) grupo.push(im);
    else modelos.push([im]);
  }
  // A mesma imagem de novo: os pares com o pHash e o mapa de cores quase iguais, juntados (quem é igual a quem é igual).
  const pai = ordenadas.map((_, i) => i);
  const raiz = (i: number): number => (pai[i] === i ? i : (pai[i] = raiz(pai[i]!)));
  for (let i = 0; i < ordenadas.length; i++) {
    for (let j = i + 1; j < ordenadas.length; j++) {
      const a = ordenadas[i]!;
      const b = ordenadas[j]!;
      if (distanciaDoPhash(a.phash, b.phash) <= LIMIAR_DO_REPETIDO_PHASH && distanciaDoMapa(a.layout, b.layout) <= LIMIAR_DO_REPETIDO_MAPA) pai[raiz(j)] = raiz(i);
    }
  }
  const repetidos = new Map<number, ImagemDaPublicacao[]>();
  ordenadas.forEach((im, i) => repetidos.set(raiz(i), [...(repetidos.get(raiz(i)) ?? []), im]));

  const grupos = [
    ...modelos.filter((g) => g.length >= MINIMO_DO_MODELO).map((g) => grupoDe('modelo', g, alcanceDaConta)),
    ...[...repetidos.values()].filter((g) => g.length >= MINIMO_DO_REPETIDO).map((g) => grupoDe('repetido', g, alcanceDaConta)),
  ];
  return grupos.sort((a, b) => b.posts - a.posts || (a.kind === 'modelo' ? -1 : 1) - (b.kind === 'modelo' ? -1 : 1)).slice(0, GRUPOS_MAX);
}

/** O preço escrito na arte da maioria dos posts de um grupo (a metade conta). */
export const precoNaMaioria = (comPreco: number, posts: number): boolean => comPreco > 0 && comPreco * 2 >= posts;

function grupoDe(kind: 'modelo' | 'repetido', posts: readonly ImagemDaPublicacao[], alcanceDaConta: number | null): ContentImageTemplate {
  const comTexto = posts.filter((p) => p.text_grid.includes('1')).length;
  const comPreco = posts.filter((p) => p.has_price).length;
  const alcance = mediana(posts.map((p) => p.reach).filter((r): r is number => r !== null));
  const lugar = lugarDoTexto(
    posts.map((p) => p.text_grid),
    posts.map((p) => p.text_pct),
  );
  const cores = coresJuntas(posts).slice(0, 3).map((c) => c.hex);
  const fundo = cores[0] ? nomeDaCor(cores[0]) : null;
  const comPrecoNaMaioria = precoNaMaioria(comPreco, posts.length);
  const descricao =
    kind === 'repetido'
      ? `A mesma imagem de novo${fundo ? `, fundo ${fundo}` : ''}, ${FRASE_DO_LUGAR[lugar] ?? 'sem texto'}`
      : lugar === 'so_texto'
        ? `Cartaz só de texto${fundo ? `, fundo ${fundo}` : ''}${comPrecoNaMaioria ? ', com preço' : ''}`
        : `${fundo ? `Fundo ${fundo}` : 'Sem cor que domine'}, ${FRASE_DO_LUGAR[lugar] ?? 'sem texto'}${comPrecoNaMaioria ? ', com preço' : ''}`;
  const notas: string[] = [];
  if (kind === 'repetido') notas.push(`A mesma imagem saiu ${posts.length} vezes.`);
  if (comPreco > 0) notas.push(`${comPreco} dos ${posts.length} com o preço escrito na arte.`);
  if (alcance !== null && alcanceDaConta !== null) {
    const lado = alcance > alcanceDaConta ? 'acima da' : alcance < alcanceDaConta ? 'abaixo da' : 'igual à';
    notas.push(`Alcance mediano de ${numero(alcance)}, ${lado} mediana da conta (${numero(alcanceDaConta)}).`);
  }
  return {
    kind,
    posts: posts.length,
    media_ids: posts.slice(0, 300).map((p) => p.id),
    examples: posts.slice(0, 3).map((p) => ({ id: p.id, permalink: p.permalink })),
    reach_median: alcance === null ? null : umaCasa(alcance),
    with_text: comTexto,
    with_price: comPreco,
    text_place: lugar,
    colors: cores,
    description: descricao.slice(0, 200),
    note: notas.join(' ').slice(0, 300),
  };
}

/** O texto na arte: quantos têm texto, em quantos ele cobre mais de um terço, quantos têm preço, e o alcance de cada grupo contra a conta. */
export function textoNaArte(imagens: readonly ImagemDaPublicacao[], alcanceDaConta: number | null): ContentImagesXray['text_in_art'] {
  const comTexto = imagens.filter((p) => p.text_grid.includes('1'));
  const semTexto = imagens.filter((p) => !p.text_grid.includes('1'));
  const comPreco = imagens.filter((p) => p.has_price);
  const alcance = (ps: readonly ImagemDaPublicacao[]) => {
    const m = mediana(ps.map((p) => p.reach).filter((r): r is number => r !== null));
    return m === null ? null : umaCasa(m);
  };
  return {
    with_text: comTexto.length,
    over_third: imagens.filter((p) => p.text_pct > UM_TERCO).length,
    with_price: comPreco.length,
    reach_median_with_text: alcance(comTexto),
    reach_median_without_text: alcance(semTexto),
    reach_median_with_price: alcance(comPreco),
    reach_median_account: alcanceDaConta === null ? null : umaCasa(alcanceDaConta),
  };
}

const nomeDaTinta = (hex: string): string => (hex === BRANCO ? 'o branco' : 'a tinta escura');

/** O aviso do par em palavras, com os números como a resposta os leva (uma casa, cortada para baixo); nulo quando passa. */
function avisoDoPar(p: ContentColorContrast): string | null {
  if (p.passes) return null;
  const doLiame = p.used_background !== p.background;
  if (p.pair === 'texto_sobre_faixa') {
    if (!doLiame) {
      return `O texto (${nomeDaCor(p.foreground)}) sobre a faixa (${nomeDaCor(p.background)}) fica em ${numero(p.ratio)}:1, abaixo de 4,5:1: o modelo usa ${nomeDaTinta(p.used)} (${numero(p.used_ratio)}:1).`;
    }
    const doTexto = p.foreground !== p.ink ? `o texto (${nomeDaCor(p.foreground)}) fica em ${numero(p.ratio)}:1 e ` : '';
    return `A faixa (${nomeDaCor(p.background)}) não deixa nenhum texto legível: ${doTexto}${nomeDaTinta(p.ink)}, a tinta que mais contrasta, em ${numero(p.ink_ratio)}:1, abaixo de 4,5:1. O vídeo usa a cor do Liame neste lugar (a faixa coral, com a tinta escura, ${numero(p.used_ratio)}:1).`;
  }
  return `O destaque (${nomeDaCor(p.background)}) não deixa nenhum preço legível: ${nomeDaTinta(p.ink)}, a tinta que mais contrasta, fica em ${numero(p.ink_ratio)}:1, abaixo de 4,5:1. O vídeo usa a cor do Liame neste lugar (a pílula âmbar, com a tinta escura, ${numero(p.used_ratio)}:1).`;
}

/**
 * O contraste de cada par que o modelo usa (D-PC-32), pela regra única (`modelContrastPairs`, em `@liame/contracts`, a
 * mesma do vídeo e da tela): o texto sobre a faixa (a cor da marca, se passa de 4,5:1; senão, a tinta legível) e o preço
 * sobre o destaque (o código escolhe a tinta); quando nem a tinta legível alcança 4,5:1, aquele papel volta à cor de hoje
 * do Liame (`used_background`). Os números com uma casa, cortados para baixo. Nunca barra: avisa, com o número medido.
 */
export function contrastesDoModelo(cores: { text: string; band: string; highlight: string }): ContentColorContrast[] {
  return modelContrastPairs(cores).map((p) => ({ ...p, warning: avisoDoPar(p) }));
}

/** Os modelos que a marca já usa, na identidade proposta: os 3 maiores que se repetem (a mesma imagem de novo não conta). */
export function modelosDaIdentidade(modelos: readonly ContentImageTemplate[]): ContentImageTemplate[] {
  return modelos.filter((m) => m.kind === 'modelo').slice(0, 3);
}

type Papel = NonNullable<ContentImagesXray['identity']>['roles']['background'];
const daPaleta = (c: ContentBrandColor): Papel => ({ hex: c.hex, name: c.name, source: 'paleta', weight_pct: c.weight_pct });
const padrao = (hex: string): Papel => ({ hex, name: nomeDaCor(hex), source: 'padrao', weight_pct: null });

/**
 * A identidade proposta (só a proposta; D-PC-31 e D-PC-32), tirada da paleta: o fundo é a cor que mais pesa; os dois
 * acentos (cor viva, longe do fundo) de maior peso vezes o croma (o marrom do lanche pesa, mas é menos vivo que as cores
 * da arte) viram a faixa (o mais escuro, que segura o texto claro) e o destaque e o preço (o mais claro, o que salta);
 * com um acento só, ele é a faixa; o texto é a cor neutra da paleta que mais contrasta com a faixa. O papel sem cor na
 * paleta usa a cor de hoje do Liame (`padrao`).
 */
export function identidadeProposta(paleta: readonly ContentBrandColor[], modelos: readonly ContentImageTemplate[]): NonNullable<ContentImagesXray['identity']> | null {
  if (!paleta.length) return null;
  const lab = (c: ContentBrandColor) => hexParaLab(c.hex);
  const fundo = paleta[0]!;
  const acentos = paleta
    .filter((c) => c !== fundo && croma(lab(c)) >= CROMA_DO_ACENTO && deltaE(lab(c), lab(fundo)) >= LONGE_DO_FUNDO)
    .sort((a, b) => b.weight_pct * croma(lab(b)) - a.weight_pct * croma(lab(a)));
  const primeiro = acentos[0] ?? null;
  const segundo = primeiro ? (acentos.find((c) => c !== primeiro && deltaE(lab(c), lab(primeiro)) >= LONGE_DO_FUNDO) ?? null) : null;
  const [maisEscuro, maisClaro] = primeiro && segundo && lab(segundo)[0] < lab(primeiro)[0] ? [segundo, primeiro] : [primeiro, segundo];
  const faixa = maisEscuro ?? paleta.find((c) => c !== fundo && deltaE(lab(c), lab(fundo)) >= LONGE_DO_FUNDO) ?? null;
  const destaque = maisClaro;
  const hexDaFaixa = faixa?.hex ?? CORES_DE_HOJE.band;
  const neutras = paleta.filter((c) => c !== faixa && c !== destaque && croma(lab(c)) < CROMA_DO_ACENTO);
  const texto = [...neutras].sort((a, b) => contraste(b.hex, hexDaFaixa) - contraste(a.hex, hexDaFaixa))[0] ?? null;
  const roles = {
    background: daPaleta(fundo),
    text: texto ? daPaleta(texto) : padrao(tintaLegivel(hexDaFaixa)),
    highlight: destaque ? daPaleta(destaque) : padrao(CORES_DE_HOJE.highlight),
    band: faixa ? daPaleta(faixa) : padrao(CORES_DE_HOJE.band),
  };
  return {
    status: 'proposta',
    roles,
    contrast: contrastesDoModelo({ text: roles.text.hex, band: roles.band.hex, highlight: roles.highlight.hex }),
    templates: modelosDaIdentidade(modelos).map((m) => m.description),
  };
}

/** O raio-x das imagens da marca: a paleta, os modelos, o texto na arte e, com a leitura pronta, a identidade proposta. */
export function raioXDasImagens(imagens: readonly ImagemDaPublicacao[], alcanceDaConta: number | null, pronta: boolean): ContentImagesXray {
  const palette = paletaDaMarca(imagens);
  const templates = modelosRepetidos(imagens, alcanceDaConta);
  return {
    posts: imagens.length,
    palette,
    templates,
    text_in_art: textoNaArte(imagens, alcanceDaConta),
    identity: pronta ? identidadeProposta(palette, templates) : null,
  };
}
