import {
  type BrandDossierSuggestionItem,
  type ContentImagesXray,
  type ContentImageTemplate,
  VISUAL_IDENTITY_LIMITS,
  VISUAL_TEMPLATE_TEXT_PLACES,
  type VisualIdentity,
  type VisualIdentityView,
} from '@liame/contracts';
import { limparTexto } from '../ai/sanitizar.js';
import { nomeDaCor } from '../conteudo/imagens.js';
import { contrastesDoModelo, modelosDaIdentidade, precoNaMaioria } from '../conteudo/raio-x-imagens.js';
import type { FieldError } from '../errors/problems.js';

// A identidade visual da marca (plano de conteúdo, PC2, parte 2; seção 5.4; D-PC-31 e D-PC-32; P48, estados 11 e 12):
// uma parte a mais de Minha marca, com as cores por papel, os modelos que a marca usa e as observações de estilo. O
// raio-x das imagens propõe (a sugestão do sistema); a pessoa confirma como veio ou corrige. Aqui ficam as regras puras:
// a proposta tirada do raio-x e as frases de onde veio cada cor, a comparação entre identidades, arrumar e recusar o que
// a pessoa mandou, o que mudou de uma versão para a outra, a identidade como a tela mostra (com o contraste de cada par
// medido) e as cores que os modelos de vídeo e de carrossel usam. A identidade não entra no texto dos funcionários de IA:
// ela serve aos modelos montados por código.

/** O rótulo da parte nas frases do que mudou. */
export const ROTULO_DA_IDENTIDADE = 'Identidade visual';

type Papel = keyof VisualIdentity['colors'];
/** Os papéis, na ordem da tela e dos itens da sugestão (as posições 0 a 3; os modelos vêm depois). */
export const PAPEIS: readonly Papel[] = ['background', 'text', 'highlight', 'band'];
const NOME_DO_PAPEL: Record<Papel, string> = { background: 'Fundo', text: 'Texto', highlight: 'Destaque e preço', band: 'Faixa' };

/** Para comparar nomes: sem acento, minúsculas e espaços simples (como o resto do dossiê). */
const comparavel = (t: string): string => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
const cortar = (t: string, max: number): string => (t.length > max ? `${t.slice(0, max - 1)}…` : t);
const pct = (n: number): string => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(n);
const comNome = (hex: string): string => `${hex} (${nomeDaCor(hex)})`;

/** O mesmo modelo, pelo que o raio-x viu nele (a descrição, o lugar do texto e o preço); o nome que a pessoa deu não conta. */
const mesmoModelo = (a: VisualIdentity['templates'][number], b: VisualIdentity['templates'][number]): boolean =>
  comparavel(a.description) === comparavel(b.description) && a.text_place === b.text_place && a.with_price === b.with_price;

const mesmasCores = (a: VisualIdentity, b: VisualIdentity): boolean => PAPEIS.every((p) => a.colors[p] === b.colors[p]);

/**
 * A mesma proposta: as quatro cores e os mesmos modelos (em qualquer ordem), sem olhar o nome dos modelos nem as
 * observações. É a régua para refazer a sugestão (o raio-x mudou?) e para não propor de novo o que a pessoa já decidiu.
 */
export function mesmaProposta(a: VisualIdentity, b: VisualIdentity): boolean {
  return mesmasCores(a, b) && a.templates.length === b.templates.length && a.templates.every((m) => b.templates.some((n) => mesmoModelo(m, n)));
}

/** A mesma identidade, inteira: as cores, os modelos na ordem (com o nome) e as observações. "Confirmou como veio." */
export function mesmaIdentidade(a: VisualIdentity, b: VisualIdentity): boolean {
  return (
    mesmasCores(a, b) &&
    a.templates.length === b.templates.length &&
    a.templates.every((m, i) => mesmoModelo(m, b.templates[i]!) && comparavel(m.name) === comparavel(b.templates[i]!.name)) &&
    a.notes === b.notes
  );
}

/**
 * A mesma proposta, contando as observações quando a proposta as traz (a descrição do estilo com IA, PC2, parte 4): a
 * proposta sem observações (a do código) compara como `mesmaProposta`, e a que traz as da IA só é a mesma com as mesmas
 * observações. Assim a descrição nova (a releitura dos 30 dias) volta como proposta mesmo com as cores já confirmadas, e
 * as observações que a pessoa escreveu sozinha não fazem a proposta do código voltar.
 */
export function mesmaPropostaComObservacoes(proposta: VisualIdentity, outra: VisualIdentity): boolean {
  return mesmaProposta(proposta, outra) && (proposta.notes === '' || comparavel(proposta.notes) === comparavel(outra.notes));
}

/**
 * A proposta do raio-x das imagens como identidade: as cores de cada papel e os modelos da marca, com o nome de começo, e
 * as observações de estilo que a descrição com IA escreveu (PC2, parte 4; vazias sem ela: o código não escreve observação).
 */
export function propostaDoRaioX(identidade: NonNullable<ContentImagesXray['identity']>, modelos: readonly ContentImageTemplate[], observacoes = ''): VisualIdentity {
  return {
    colors: { background: identidade.roles.background.hex, text: identidade.roles.text.hex, highlight: identidade.roles.highlight.hex, band: identidade.roles.band.hex },
    templates: modelosDaIdentidade(modelos).map((m) => ({
      name: cortar(m.description, VISUAL_IDENTITY_LIMITS.templateName),
      description: m.description,
      text_place: m.text_place,
      with_price: precoNaMaioria(m.with_price, m.posts),
    })),
    notes: cortar(observacoes.trim(), VISUAL_IDENTITY_LIMITS.notes),
  };
}

/** De onde vieram as observações da proposta (a descrição com IA): o texto, o dia e quantas miniaturas, para o porquê do item. */
export type EstiloDaProposta = { notas: string; descritaEm: string | null; miniaturas: number };

/**
 * Os itens da sugestão (o que a tela mostra de onde veio cada coisa e o que fica na história): as quatro cores, nas
 * posições 0 a 3, um por modelo, na ordem da proposta, e, com a descrição com IA, as observações no fim. Com a identidade
 * confirmada, a cor (ou as observações) diferente vira "trocar" (com a confirmada em `before`); a igual, e tudo sem
 * confirmação, "incluir".
 */
export function itensDaProposta(
  identidade: NonNullable<ContentImagesXray['identity']>,
  modelos: readonly ContentImageTemplate[],
  confirmada: VisualIdentity | null,
  estilo: EstiloDaProposta | null = null,
): BrandDossierSuggestionItem[] {
  const cores = PAPEIS.map((p): BrandDossierSuggestionItem => {
    const papel = identidade.roles[p];
    const why =
      papel.source === 'paleta' && papel.weight_pct !== null
        ? p === 'background'
          ? `a cor que mais pesa nas imagens (${pct(papel.weight_pct)}% da área)`
          : `da paleta das imagens (${pct(papel.weight_pct)}% da área)`
        : 'a cor de hoje dos modelos do Liame: a paleta das imagens não tem uma que sirva';
    const antes = confirmada?.colors[p];
    const text = `${NOME_DO_PAPEL[p]}: ${comNome(papel.hex)}`;
    return antes && antes !== papel.hex ? { op: 'trocar', text, before: `${NOME_DO_PAPEL[p]}: ${comNome(antes)}`, why } : { op: 'incluir', text, before: null, why };
  });
  const daMarca = modelosDaIdentidade(modelos).map(
    (m): BrandDossierSuggestionItem => ({
      op: 'incluir',
      text: cortar(`Modelo: ${m.description}`, 160),
      before: null,
      why: cortar(`${m.posts} posts parecidos nas imagens. ${m.note}`.trim(), 240),
    }),
  );
  // As observações da descrição com IA, no fim (só quando ela existe): "trocar" quando a confirmada tem outras.
  const notas = estilo?.notas.trim() ? cortar(estilo.notas.trim(), VISUAL_IDENTITY_LIMITS.notes) : '';
  if (!estilo || !notas) return [...cores, ...daMarca];
  const quando = estilo.descritaEm ? ` de ${diaDe(estilo.descritaEm)}` : '';
  const why = cortar(`a descrição do estilo pela IA${quando}, a partir de ${estilo.miniaturas} miniaturas dos posts; os números são os do raio-x`, 240);
  const text = cortar(`Observações de estilo: ${notas}`, 160);
  const antes = confirmada?.notes.trim() ?? '';
  const observacoes: BrandDossierSuggestionItem =
    antes && comparavel(antes) !== comparavel(notas) ? { op: 'trocar', text, before: cortar(`Observações de estilo: ${antes}`, 160), why } : { op: 'incluir', text, before: null, why };
  return [...cores, ...daMarca, observacoes];
}

/** O dia (DD/MM/AAAA) de um instante, em UTC: o porquê do item fala do dia, não da hora. */
const diaDe = (instante: string): string => `${instante.slice(8, 10)}/${instante.slice(5, 7)}/${instante.slice(0, 4)}`;

/**
 * As posições dos itens da proposta que a pessoa manteve (a cor igual; o modelo que continua, mesmo com outro nome; e as
 * observações da IA, quando a proposta as traz e a confirmada ficou com elas).
 */
export function itensMantidos(proposta: VisualIdentity, confirmada: VisualIdentity): number[] {
  const cores = PAPEIS.flatMap((p, i) => (proposta.colors[p] === confirmada.colors[p] ? [i] : []));
  const modelos = proposta.templates.flatMap((m, i) => (confirmada.templates.some((n) => mesmoModelo(m, n)) ? [PAPEIS.length + i] : []));
  const notas = proposta.notes && comparavel(proposta.notes) === comparavel(confirmada.notes) ? [PAPEIS.length + proposta.templates.length] : [];
  return [...cores, ...modelos, ...notas];
}

/** Os modelos sem nome repetido (sem olhar acento nem maiúscula), na ordem em que a pessoa deixou. */
export function arrumarIdentidade(v: VisualIdentity): VisualIdentity {
  const vistos = new Set<string>();
  const templates = v.templates.filter((m) => {
    const k = comparavel(m.name);
    if (vistos.has(k)) return false;
    vistos.add(k);
    return true;
  });
  return { colors: { ...v.colors }, templates, notes: v.notes };
}

/**
 * O que impede confirmar, com o campo de cada um (vazio = pode): o lugar do texto fora da lista do raio-x e o dado pessoal
 * (telefone, e-mail, documento ou CEP) no nome, na descrição dos modelos ou nas observações, como no resto do dossiê. O
 * contraste NUNCA impede (D-PC-32): ele só avisa.
 */
export function recusasDaIdentidade(v: VisualIdentity, caminho = 'identity'): FieldError[] {
  const out: FieldError[] = [];
  const lugares: readonly string[] = VISUAL_TEMPLATE_TEXT_PLACES;
  const pessoal = (path: string, t: string) => {
    if (t && limparTexto(t).removidos > 0) out.push({ path, message: 'Tire o dado pessoal (telefone, e-mail, documento ou CEP): Minha marca não guarda dado de cliente.' });
  };
  v.templates.forEach((m, i) => {
    if (!lugares.includes(m.text_place)) {
      out.push({ path: `${caminho}.templates[${i}].text_place`, message: 'Onde fica o texto: sem texto, só texto, em cima, no meio, embaixo ou espalhado.' });
    }
    pessoal(`${caminho}.templates[${i}].name`, m.name);
    pessoal(`${caminho}.templates[${i}].description`, m.description);
  });
  pessoal(`${caminho}.notes`, v.notes);
  return out;
}

/** A identidade como a tela mostra: as cores com o nome, os modelos, as observações e o contraste de cada par (D-PC-32). */
export function vistaDaIdentidade(v: VisualIdentity): VisualIdentityView {
  const cor = (hex: string) => ({ hex, name: nomeDaCor(hex) });
  return {
    colors: { background: cor(v.colors.background), text: cor(v.colors.text), highlight: cor(v.colors.highlight), band: cor(v.colors.band) },
    templates: v.templates,
    notes: v.notes,
    contrast: contrastesDoModelo({ text: v.colors.text, band: v.colors.band, highlight: v.colors.highlight }),
  };
}

/** O que mudou na identidade de uma versão para a outra, em frases curtas ("Identidade visual: faixa #c8232c → #b01e2a"). */
export function mudancasDaIdentidade(antes: VisualIdentity | null, depois: VisualIdentity | null): string[] {
  if (!antes && !depois) return [];
  if (!antes) return [`${ROTULO_DA_IDENTIDADE}: confirmada`];
  if (!depois) return [`${ROTULO_DA_IDENTIDADE}: sem confirmação (os modelos voltam às cores de hoje do Liame)`];
  const out: string[] = [];
  for (const p of PAPEIS) {
    if (antes.colors[p] !== depois.colors[p]) out.push(`${ROTULO_DA_IDENTIDADE}: ${NOME_DO_PAPEL[p].toLowerCase()} ${antes.colors[p]} → ${depois.colors[p]}`);
  }
  const nomesAntes = new Set(antes.templates.map((m) => comparavel(m.name)));
  const nomesDepois = new Set(depois.templates.map((m) => comparavel(m.name)));
  for (const m of depois.templates) if (!nomesAntes.has(comparavel(m.name))) out.push(`${ROTULO_DA_IDENTIDADE}: + ${m.name}`);
  for (const m of antes.templates) if (!nomesDepois.has(comparavel(m.name))) out.push(`${ROTULO_DA_IDENTIDADE}: − ${m.name}`);
  if (comparavel(antes.notes) !== comparavel(depois.notes)) out.push(`${ROTULO_DA_IDENTIDADE}: as observações de estilo`);
  return out;
}

/** As cores que os modelos de vídeo e de carrossel usam, tiradas da identidade confirmada. */
export type CoresDosModelos = {
  /** O fundo (atrás do produto e nas artes). */
  fundo: string;
  /** A faixa com o nome do produto: a da marca, ou a coral do Liame quando nenhuma tinta se lê sobre ela. */
  faixa: string;
  /** As letras sobre a faixa: a cor da marca, se passa de 4,5:1; senão, a tinta legível (o branco ou a tinta escura). */
  textoDaFaixa: string;
  /** O destaque (o preço e os selos): o da marca, ou o âmbar do Liame quando nenhuma tinta se lê sobre ele. */
  destaque: string;
  /** O preço sobre o destaque: a tinta legível, que o código escolhe (o branco ou a tinta escura, a que contrastar mais). */
  textoDoDestaque: string;
  /** Os avisos do contraste, com o número medido (vazio quando os dois pares passam). */
  avisos: string[];
};

/**
 * As cores para os modelos (D-PC-11 e D-PC-32): as confirmadas, com a tinta legível no par que não alcança 4,5:1, e a
 * cor de hoje do Liame no papel (a faixa ou o destaque) em que nem a tinta legível alcança: o modelo nunca sai com texto
 * ilegível. A regra é a de `contrastesDoModelo` (a mesma do vídeo e da tela). Sem identidade confirmada, nada: o modelo
 * segue com as cores de hoje do Liame.
 */
export function coresParaOsModelos(v: VisualIdentity | null | undefined): CoresDosModelos | null {
  if (!v) return null;
  const [texto, preco] = contrastesDoModelo({ text: v.colors.text, band: v.colors.band, highlight: v.colors.highlight });
  return {
    fundo: v.colors.background,
    faixa: texto!.used_background,
    textoDaFaixa: texto!.used,
    destaque: preco!.used_background,
    textoDoDestaque: preco!.used,
    avisos: [texto!.warning, preco!.warning].filter((a): a is string => a !== null),
  };
}
