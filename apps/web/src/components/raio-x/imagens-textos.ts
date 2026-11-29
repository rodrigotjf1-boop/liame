import {
  type BrandDossierSuggestionItem,
  type ContentBrandColor,
  type ContentColorContrast,
  type ContentImageTemplate,
  type ContentInstagramXrayImagesResponse,
  MODEL_INK,
  MODEL_MIN_CONTRAST,
  MODEL_WHITE,
  modelContrast,
  modelContrastOneDecimal,
  modelContrastPairs,
  modelLuminance,
  modelReadableInk,
  VISUAL_IDENTITY_LIMITS,
  type VisualIdentity,
  type VisualIdentityResponse,
  type VisualIdentityTemplate,
  type VisualIdentityView,
} from '@liame/contracts';
import type { Problema } from '@/lib/api';
import { inteiro } from '@/lib/formato';
import { alcance, posts, quandoFoiLido, type Trecho } from './textos';

// O raio-x das imagens e a identidade visual na tela (mockups/prototipo-raio-x-biblioteca.html, P48 aprovado em
// 28/11/2026, estados 1, 2, 7, 11, 12 e 14; plano de conteúdo, PC2, parte 3; D-PC-31 e D-PC-32): os textos e as contas
// puras, sem React, para a tela e para os testes. Os números vêm prontos do servidor (`GET /v1/content/instagram-xray/images`
// e `GET /v1/brand-dossier/visual-identity`); aqui, só o que a tela escreve com eles e a conferência do contraste na hora,
// enquanto a pessoa escolhe as cores na gaveta. A conta do contraste é a MESMA do servidor e do vídeo, a do pacote de
// contratos (`modelContrastPairs`: a luminância da WCAG, o branco e a tinta escura, 4,5:1, uma casa cortada para baixo,
// e a cor do Liame no papel em que nenhuma tinta se lê); depois de confirmar, vale a resposta dele.

// ---------------------------------------------------------------- as cores e o contraste (a régua única)

/** O branco e a tinta escura dos modelos do Liame: as duas tintas legíveis. */
export const BRANCO = MODEL_WHITE;
export const TINTA = MODEL_INK;
/** O contraste mínimo para texto (D-PC-32). */
export const CONTRASTE_MINIMO = MODEL_MIN_CONTRAST;
/** A luminância relativa (WCAG), o contraste (de 1 a 21, o número cheio) e a tinta legível sobre um fundo. */
export const luminancia = modelLuminance;
export const contraste = modelContrast;
export const tintaLegivel = modelReadableInk;
/** As cores de hoje dos modelos de vídeo e de carrossel do Liame (`packages/video-modelos`), as que saem sem identidade. */
export const CORES_DE_HOJE: VisualIdentity['colors'] = { background: TINTA, text: TINTA, highlight: '#ffc24b', band: '#ff6b6b' };

const HEXA = '0123456789abcdef';

/**
 * O código de uma cor como a pessoa escreve ("#C8232C", "c8232c", com espaço em volta) no formato guardado (`#c8232c`), ou
 * nulo quando não é um código de 6 dígitos. Conferido letra a letra, sem expressão regular (V48).
 */
export function codigoDaCor(texto: string): string | null {
  const t = texto.trim().toLowerCase();
  const s = t.startsWith('#') ? t.slice(1) : t;
  if (s.length !== 6) return null;
  for (const c of s) if (!HEXA.includes(c)) return null;
  return `#${s}`;
}

/**
 * O contraste de cada par que o modelo usa (D-PC-32), pela regra única (`modelContrastPairs`, a mesma do servidor e do
 * vídeo): o texto sobre a faixa (a cor escolhida, se passa de 4,5:1; senão, a tinta legível) e o preço sobre o destaque
 * (o código escolhe a tinta); quando nem a tinta legível alcança, aquele papel volta à cor de hoje do Liame
 * (`used_background`). Nunca barra: avisa. O aviso em palavras sai de `linhasDoContraste`.
 */
export function contrastesDasCores(cores: Pick<VisualIdentity['colors'], 'text' | 'band' | 'highlight'>): ContentColorContrast[] {
  return modelContrastPairs(cores);
}

const ateUmaCasa = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
/** "5,6:1", "2,9:1": o contraste com uma casa, cortada para baixo como o servidor escreve (4,48 sai "4,4:1", nunca "4,5:1"). */
export const razao = (n: number): string => `${ateUmaCasa.format(modelContrastOneDecimal(n))}:1`;
/** "o branco" ou "a tinta escura" (o código também, se vier outra). */
export const nomeDaTinta = (hex: string): string => (hex === BRANCO ? 'o branco' : hex === TINTA ? 'a tinta escura' : hex);

/** O nome de uma cor pelo código, quando a tela sabe (a paleta e as cores com nome do servidor); senão, "outra cor". */
export type NomesDasCores = ReadonlyMap<string, string>;
export const nomeDaCor = (hex: string, nomes: NomesDasCores): string => nomes.get(hex) ?? 'outra cor';
/** "mostarda (#f2b233)" ou "outra cor (#123456)". */
export const corComNome = (hex: string, nomes: NomesDasCores): string => `${nomeDaCor(hex, nomes)} (${hex})`;

/** Os nomes que a tela conhece: os da paleta das imagens e os das cores que o servidor mandou com nome. */
export function nomesDasCores(paleta: readonly ContentBrandColor[], vistas: ReadonlyArray<VisualIdentityView | null | undefined>): Map<string, string> {
  const m = new Map<string, string>();
  for (const v of vistas) if (v) for (const c of Object.values(v.colors)) m.set(c.hex, c.name);
  for (const c of paleta) m.set(c.hex, c.name);
  return m;
}

/** Uma linha da lista do contraste: passa (ok) ou não (ruim), com o número. */
export type LinhaDoContraste = { ok: boolean; texto: string };

/**
 * As linhas do contraste como a tela escreve, a partir dos números (os do servidor no cartão; os da conta acima na
 * gaveta): o texto sobre a faixa, com a tinta que o modelo vai usar quando a cor escolhida não alcança 4,5:1, e o preço
 * sobre o destaque, com a tinta que o código escolhe. Quando nem a tinta que mais contrasta alcança 4,5:1 (o papel com
 * `used_background` diferente da cor da marca), a linha diz que a cor não deixa texto legível e que o vídeo usa a cor do
 * Liame naquele lugar, com os números medidos.
 */
export function linhasDoContraste(pares: readonly ContentColorContrast[], nomes: NomesDasCores): LinhaDoContraste[] {
  const out: LinhaDoContraste[] = [];
  for (const p of pares) {
    const doLiame = p.used_background !== p.background;
    if (p.pair === 'texto_sobre_faixa') {
      const doTexto = p.foreground !== p.ink ? `o texto (${corComNome(p.foreground, nomes)}) fica em ${razao(p.ratio)} e ` : '';
      out.push(
        p.passes
          ? { ok: true, texto: `Texto sobre a faixa: ${razao(p.ratio)}, passa de 4,5:1.` }
          : doLiame
            ? {
                ok: false,
                texto: `A faixa (${corComNome(p.background, nomes)}) não deixa nenhum texto legível: ${doTexto}${nomeDaTinta(p.ink)}, a tinta que mais contrasta, em ${razao(p.ink_ratio)}, abaixo de 4,5:1. O vídeo usa a cor do Liame neste lugar: a faixa coral, com a tinta escura (${razao(p.used_ratio)}).`,
              }
            : {
                ok: false,
                texto: `Texto (${corComNome(p.foreground, nomes)}) sobre a faixa (${corComNome(p.background, nomes)}): ${razao(p.ratio)}, abaixo de 4,5:1. O modelo vai usar ${nomeDaTinta(p.used)} no lugar (${razao(p.used_ratio)}).`,
              },
      );
    } else if (p.pair === 'preco_sobre_destaque') {
      out.push(
        p.passes
          ? { ok: true, texto: `Preço sobre o destaque: ${nomeDaTinta(p.used)}, ${razao(p.used_ratio)} (o código escolhe a tinta).` }
          : doLiame
            ? {
                ok: false,
                texto: `O destaque (${corComNome(p.background, nomes)}) não deixa nenhum preço legível: ${nomeDaTinta(p.ink)}, a tinta que mais contrasta, fica em ${razao(p.ink_ratio)}, abaixo de 4,5:1. O vídeo usa a cor do Liame neste lugar: a pílula âmbar, com a tinta escura (${razao(p.used_ratio)}).`,
              }
            : { ok: false, texto: `Preço sobre o destaque (${corComNome(p.background, nomes)}): ${razao(p.used_ratio)} com ${nomeDaTinta(p.used)}, abaixo de 4,5:1 mesmo com a tinta que mais contrasta.` },
      );
    } else {
      // Um par novo que o contrato venha a ter: o número, sem inventar o nome (V23).
      out.push({ ok: p.passes, texto: `${p.pair}: ${razao(p.used_ratio)}${p.passes ? '' : ', abaixo de 4,5:1'}.` });
    }
  }
  return out;
}

/**
 * As cores que a prévia do modelo pinta, pela regra única: o fundo, a faixa e o destaque como escolhidos (ou a cor de hoje
 * do Liame no papel em que nenhuma tinta se lê, como o vídeo), e as tintas legíveis medidas.
 */
export function coresDaPrevia(cores: VisualIdentity['colors']): {
  fundo: string;
  faixa: string;
  texto: string;
  destaque: string;
  tintaDoPreco: string;
  faixaDoLiame: boolean;
  destaqueDoLiame: boolean;
} {
  const [texto, preco] = contrastesDasCores(cores);
  return {
    fundo: cores.background,
    faixa: texto!.used_background,
    texto: texto!.used,
    destaque: preco!.used_background,
    tintaDoPreco: preco!.used,
    faixaDoLiame: texto!.used_background !== texto!.background,
    destaqueDoLiame: preco!.used_background !== preco!.background,
  };
}

// ---------------------------------------------------------------- os papéis e os modelos em palavras

export type Papel = keyof VisualIdentity['colors'];
/** Os papéis, na ordem da tela e dos itens da proposta (as posições 0 a 3). */
export const PAPEIS: readonly Papel[] = ['background', 'text', 'highlight', 'band'];

export const PAPEL: Record<Papel, { nome: string; para: string; doPapel: string }> = {
  background: { nome: 'Fundo', para: 'a mais usada atrás do produto e nas artes', doPapel: 'do fundo' },
  text: { nome: 'Texto', para: 'a das letras sobre a faixa', doPapel: 'do texto' },
  highlight: { nome: 'Destaque e preço', para: 'a do preço e dos selos', doPapel: 'do destaque e do preço' },
  band: { nome: 'Faixa', para: 'a da faixa com o nome do produto', doPapel: 'da faixa' },
};

const LUGAR: Record<string, string> = {
  sem_texto: 'sem texto',
  so_texto: 'só texto',
  em_cima: 'texto em cima',
  no_meio: 'texto no meio',
  embaixo: 'texto embaixo',
  espalhado: 'texto espalhado',
};
/** Onde fica o texto num modelo, em palavras (o lugar novo que o contrato venha a ter fica como veio, V23). */
export const lugarDoTexto = (slug: string): string => LUGAR[slug] ?? slug;

/** O mesmo modelo, pelo que o raio-x viu nele (a descrição, o lugar do texto e o preço), como o servidor compara. */
const comparavel = (t: string): string => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
export const mesmoModelo = (a: Pick<VisualIdentityTemplate, 'description' | 'text_place' | 'with_price'>, b: Pick<VisualIdentityTemplate, 'description' | 'text_place' | 'with_price'>): boolean =>
  comparavel(a.description) === comparavel(b.description) && a.text_place === b.text_place && a.with_price === b.with_price;

/** O preço escrito na arte da maioria dos posts de um grupo (a metade conta), como o servidor (`precoNaMaioria`). */
export const precoNaMaioria = (comPreco: number, total: number): boolean => comPreco > 0 && comPreco * 2 >= total;

/** Um modelo do raio-x como modelo da marca: o nome de começo é a descrição (cortada em 80), como a proposta do servidor. */
export function modeloDoRaioX(m: ContentImageTemplate): VisualIdentityTemplate {
  const max = VISUAL_IDENTITY_LIMITS.templateName;
  return { name: m.description.length > max ? `${m.description.slice(0, max - 1)}…` : m.description, description: m.description, text_place: m.text_place, with_price: precoNaMaioria(m.with_price, m.posts) };
}

// ---------------------------------------------------------------- a leitura das imagens em palavras

const MOTIVO: Record<string, [string, string]> = {
  sem_miniatura: ['sem miniatura', 'sem miniatura'],
  fora_da_meta: ['fora do endereço da Meta', 'fora do endereço da Meta'],
  grande_demais: ['grande demais', 'grandes demais'],
  nao_abre: ['não abre', 'não abrem'],
  tempo_esgotado: ['passou do tempo', 'passaram do tempo'],
  nao_baixou: ['não baixou', 'não baixaram'],
  nao_leu: ['não deu para ler', 'não deu para ler'],
};
/** "3 grandes demais", "1 sem miniatura": cada motivo com quantas; o motivo novo que o contrato venha a ter fica com o código. */
export function motivoDaFalha(reason: string, n: number): string {
  const m = MOTIVO[reason];
  return `${inteiro(n)} ${m ? m[n === 1 ? 0 : 1] : reason === 'sem_motivo' ? 'sem motivo anotado' : `(${reason})`}`;
}
/** "3 grandes demais e 1 sem miniatura". */
export function falhasEmPalavras(failures: ReadonlyArray<{ reason: string; posts: number }>): string {
  return juntar(failures.map((f) => motivoDaFalha(f.reason, f.posts)));
}

export function juntar(itens: readonly string[]): string {
  if (itens.length <= 1) return itens[0] ?? '';
  return `${itens.slice(0, -1).join(', ')} e ${itens.at(-1)}`;
}

/** "Lidas hoje às 07:40": o frescor do cartão das imagens (a última imagem lida). */
export const lidasEm = (iso: string, agora: Date): string => `Lidas ${quandoFoiLido(iso, agora)}`;

/** "0,2 s" (uma casa até 10 s) ou "12 s". */
export function segundos(ms: number): string {
  const s = ms / 1000;
  return s < 10 ? `${ateUmaCasa.format(Math.round(s * 10) / 10)} s` : `${inteiro(Math.round(s))} s`;
}

/** A cor com o artigo, para a frase ("o preto", "a mostarda"). */
const comArtigo = (nome: string): string => `${nome === 'mostarda' ? 'a' : 'o'} ${nome}`;

/** "As cores que mais aparecem são o preto, o vermelho e a mostarda." (as três primeiras da paleta, sem repetir o nome). */
export function fraseDasCores(paleta: readonly ContentBrandColor[]): Trecho[] | null {
  const nomes = [...new Set(paleta.map((c) => c.name))].slice(0, 3);
  if (!nomes.length) return null;
  const trechos: Trecho[] = [nomes.length === 1 ? 'A cor que mais aparece é ' : 'As cores que mais aparecem são '];
  nomes.forEach((n, i) => {
    if (i > 0) trechos.push(i === nomes.length - 1 ? ' e ' : ', ');
    trechos.push({ b: comArtigo(n) });
  });
  trechos.push('.');
  return trechos;
}

/** O modelo que mais se repete, com quantos dos posts lidos; sem modelo, a mesma imagem de novo, ou o "nenhum". */
export function fraseDosModelos(templates: readonly ContentImageTemplate[], lidos: number): Trecho[] {
  const modelo = templates.find((t) => t.kind === 'modelo');
  if (modelo) return ['O modelo que mais se repete está em ', { b: `${inteiro(modelo.posts)} dos ${posts(lidos)}` }, `: “${modelo.description}”.`];
  const repetido = templates.find((t) => t.kind === 'repetido');
  if (repetido) return ['Nenhum modelo se repete. ', { b: `A mesma imagem saiu ${inteiro(repetido.posts)} vezes` }, '.'];
  return ['Nenhum modelo se repete nos posts lidos: cada post tem um jeito.'];
}

/** "21 posts · alcance mediano 560" ou "3 posts · sem os números de alcance". */
export const linhaDoModelo = (m: Pick<ContentImageTemplate, 'posts' | 'reach_median'>): string =>
  `${posts(m.posts)} · ${m.reach_median === null ? 'sem os números de alcance' : `alcance mediano ${alcance(m.reach_median)}`}`;

/** A situação da leitura das imagens que a tela entende (a nova que o contrato venha a ter cai em "outra"). */
export type SituacaoDasImagens = 'na_fila' | 'lendo' | 'pronta' | 'falhou' | 'sem_publicacoes' | 'outra';
export function situacaoDasImagens(r: ContentInstagramXrayImagesResponse): SituacaoDasImagens | null {
  if (r.availability.status !== 'disponivel' || !r.reading) return null;
  const s = r.reading.situation;
  return s === 'na_fila' || s === 'lendo' || s === 'pronta' || s === 'falhou' || s === 'sem_publicacoes' ? s : 'outra';
}
/** A leitura ainda anda (a tela relê de tempos em tempos e a identidade proposta ainda não sai). */
export const leituraAndando = (r: ContentInstagramXrayImagesResponse | null): boolean => {
  const s = r ? situacaoDasImagens(r) : null;
  return s === 'na_fila' || s === 'lendo';
};

// ---------------------------------------------------------------- a identidade visual

/** A identidade como se guarda (o que vai no `PUT`), a partir da vista que o servidor mandou. */
export function identidadeDaVista(v: VisualIdentityView): VisualIdentity {
  return {
    colors: { background: v.colors.background.hex, text: v.colors.text.hex, highlight: v.colors.highlight.hex, band: v.colors.band.hex },
    templates: v.templates.map((m) => ({ ...m })),
    notes: v.notes,
  };
}

/**
 * A mesma identidade, campo a campo (nunca pelo texto do JSON, V69): as cores, os modelos na ordem (o nome e o que o raio-x
 * viu) e as observações. Nula só é igual a nula.
 */
export function mesmaIdentidade(a: VisualIdentity | null, b: VisualIdentity | null): boolean {
  if (!a || !b) return a === b;
  return (
    PAPEIS.every((p) => a.colors[p] === b.colors[p]) &&
    a.templates.length === b.templates.length &&
    a.templates.every((m, i) => m.name === b.templates[i]!.name && mesmoModelo(m, b.templates[i]!)) &&
    a.notes === b.notes
  );
}

/** "Rodrigo hoje às 10:12" (ou "uma pessoa que saiu da empresa"), para a nota de quem confirmou. */
export function quemConfirmou(c: NonNullable<VisualIdentityResponse['confirmed_in']>, agora: Date): string {
  return `${c.created_by?.name ?? 'uma pessoa que saiu da empresa'} ${quandoFoiLido(c.created_at, agora)}`;
}

/** De onde veio a cor de um papel na proposta: o "porquê" do item e, quando troca, a cor confirmada de antes. */
export function origemDoPapel(itens: readonly BrandDossierSuggestionItem[], papel: Papel): { de: string; antes: string | null } | null {
  const i = PAPEIS.indexOf(papel);
  const item = itens[i];
  if (!item) return null;
  const prefixo = `${PAPEL[papel].nome}: `;
  const antes = item.op === 'trocar' && item.before ? (item.before.startsWith(prefixo) ? item.before.slice(prefixo.length) : item.before) : null;
  return { de: item.why, antes };
}

// ---------------------------------------------------------------- o rascunho da gaveta "Corrigir a identidade"

/** Um modelo na gaveta: os que a identidade já tem e os do raio-x que ainda não estão nela, cada um com a sua chave. */
export type ModeloNaGaveta = VisualIdentityTemplate & {
  chave: string;
  marcado: boolean;
  /** Quantos posts e a mediana do alcance, quando o modelo veio do raio-x de agora. */
  posts: number | null;
  reach_median: number | null;
};

export type Rascunho = {
  cores: VisualIdentity['colors'];
  /** O que está escrito em cada campo de código (pode estar pela metade enquanto a pessoa digita). */
  codigos: Record<Papel, string>;
  modelos: ModeloNaGaveta[];
  notas: string;
};

/** O rascunho de partida: a identidade aberta e, depois dos modelos dela, os modelos do raio-x que faltam (desmarcados). */
export function rascunhoDe(inicial: VisualIdentity, doRaioX: readonly ContentImageTemplate[]): Rascunho {
  const doRaio = doRaioX.filter((t) => t.kind === 'modelo');
  const atuais: ModeloNaGaveta[] = inicial.templates.map((m, i) => {
    const visto = doRaio.find((t) => mesmoModelo(m, modeloDoRaioX(t)));
    return { ...m, chave: `m${i}`, marcado: true, posts: visto?.posts ?? null, reach_median: visto?.reach_median ?? null };
  });
  const novos: ModeloNaGaveta[] = doRaio
    .filter((t) => !inicial.templates.some((m) => mesmoModelo(m, modeloDoRaioX(t))))
    .map((t, i) => ({ ...modeloDoRaioX(t), chave: `r${i}`, marcado: false, posts: t.posts, reach_median: t.reach_median }));
  return { cores: { ...inicial.colors }, codigos: { ...inicial.colors }, modelos: [...atuais, ...novos], notas: inicial.notes };
}

/** A identidade que a gaveta manda: as cores, os modelos marcados (na ordem da lista, com o nome aparado) e as observações. */
export function identidadeDoRascunho(r: Rascunho): VisualIdentity {
  return {
    colors: { ...r.cores },
    templates: r.modelos.filter((m) => m.marcado).map((m) => ({ name: m.name.trim(), description: m.description, text_place: m.text_place, with_price: m.with_price })),
    notes: r.notas.trim(),
  };
}

/** O campo de cada erro: `cor-<papel>`, `modelo-<chave>`, `modelos` ou `notas`. */
export type ErrosDaGaveta = Record<string, string>;

/**
 * O que a gaveta recusa antes de mandar (o servidor confere de novo): o código de cor fora do formato, o modelo sem nome,
 * com nome longo ou repetido (o servidor tiraria o repetido calado), mais de 5 modelos e as observações longas. O
 * contraste NUNCA impede: só avisa (D-PC-32).
 */
export function errosDoRascunho(r: Rascunho): ErrosDaGaveta {
  const e: ErrosDaGaveta = {};
  for (const p of PAPEIS) if (codigoDaCor(r.codigos[p]) === null) e[`cor-${p}`] = 'Use o código de 6 dígitos, como #c8232c.';
  const marcados = r.modelos.filter((m) => m.marcado);
  if (marcados.length > VISUAL_IDENTITY_LIMITS.templates) e.modelos = `Marque até ${VISUAL_IDENTITY_LIMITS.templates} modelos.`;
  const vistos = new Set<string>();
  for (const m of marcados) {
    const nome = m.name.trim();
    if (!nome) e[`modelo-${m.chave}`] = 'Dê um nome ao modelo.';
    else if (nome.length > VISUAL_IDENTITY_LIMITS.templateName) e[`modelo-${m.chave}`] = `O nome vai até ${VISUAL_IDENTITY_LIMITS.templateName} letras.`;
    else if (vistos.has(comparavel(nome))) e[`modelo-${m.chave}`] = 'Já há um modelo com este nome.';
    vistos.add(comparavel(nome));
  }
  if (r.notas.trim().length > VISUAL_IDENTITY_LIMITS.notes) e.notas = `As observações vão até ${VISUAL_IDENTITY_LIMITS.notes} caracteres.`;
  return e;
}

/**
 * Os erros de campo que o servidor devolveu (400), no campo da gaveta: `identity.notes` nas observações e
 * `identity.templates[i]…` no modelo marcado de posição `i` (a ordem em que a gaveta mandou). O resto fica de fora (a
 * mensagem geral cuida dele).
 */
export function errosDoServidor(problema: Problema, r: Rascunho): ErrosDaGaveta {
  const e: ErrosDaGaveta = {};
  const marcados = r.modelos.filter((m) => m.marcado);
  for (const x of problema.errors ?? []) {
    if (x.path === 'identity.notes') e.notas = x.message;
    else if (x.path.startsWith('identity.templates[')) {
      const i = Number.parseInt(x.path.slice('identity.templates['.length), 10);
      const m = Number.isInteger(i) ? marcados[i] : undefined;
      if (m) e[`modelo-${m.chave}`] = x.message;
    }
  }
  return e;
}

/** O que a tela faz com cada recusa da confirmação (409, 422): o texto e se precisa ler a identidade de novo. */
export type RecusaDaIdentidade = { tipo: 'versao' | 'decidida' | 'desligada' | 'outra'; texto: string };
export function recusaDaIdentidade(p: Problema, mensagem: string): RecusaDaIdentidade {
  if (p.status === 409 && p.code === 'versao-mudou') return { tipo: 'versao', texto: mensagem };
  if (p.status === 409 && p.code === 'sugestao-decidida') {
    return { tipo: 'decidida', texto: 'A proposta já foi decidida por outra pessoa ou trocada pelo raio-x das imagens. A tela mostra a de agora.' };
  }
  if (p.status === 422 && p.code === 'sugestao-de-outra-parte') return { tipo: 'decidida', texto: 'A proposta não é mais desta marca ou desta parte. A tela mostra a de agora.' };
  if (p.status === 409 && p.code === 'funcao-desligada') return { tipo: 'desligada', texto: 'O plano de conteúdo foi desligado para esta empresa: a identidade não pode ser confirmada agora. O que já estava confirmado continua.' };
  return { tipo: 'outra', texto: mensagem };
}

/** Quantos caracteres das observações já foram usados ("120 de 600"). */
export const contagemDasNotas = (notas: string): string => `${inteiro(notas.length)} de ${inteiro(VISUAL_IDENTITY_LIMITS.notes)}`;
