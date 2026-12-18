import { CONTENT_PLAN_HASHTAGS_MAX, CONTENT_PLAN_TEXT_MAX } from '@liame/contracts';
import { caracteres, HASHTAG } from '../ai/social/post.js';
import type { FieldError } from '../errors/problems.js';
import type { Conferencia } from './regras.js';

// A edição à mão de um item do plano (PC14, parte 1; `docs/plano-conteudo.md` §18.6): as contas puras da edição, sem
// banco e sem IA. O serviço (`decisao-do-item.service.ts`) lê o item e o contexto, e grava só quando nada barra.

/** As decisões do item (migration 0193): sem decisão é nulo; o recusado é o item tirado. */
export const DECISOES_DO_ITEM = ['aceito', 'editado'] as const;
export type DecisaoDoItem = (typeof DECISOES_DO_ITEM)[number];

/**
 * O Story e o texto (ERR-320): a Meta não publica legenda no Story, e, desde a PC19, o Story de foto do plano leva o texto
 * curto que o Social media escreve e o Liame põe na imagem. Nem a edição nem o pedido de outro texto o mudam. As frases
 * dizem isso, no lugar do "o Story sai sem texto" de antes da PC19; a tela usa as mesmas (`alteracao-textos.ts`).
 */
export const STORY_SEM_LEGENDA = 'O Story não tem legenda para escrever de novo, e o texto curto na imagem do Story de foto não muda por este pedido.';
export const STORY_SEM_O_TEXTO_DA_PESSOA =
  'O Story não leva o seu texto: a Meta não publica legenda no Story, e o texto curto na imagem do Story de foto é escrito pelo Social media. Escolha outro formato.';

/** O texto sem as hashtags (as palavras com `#`), com os espaços do fim aparados: a base para trocar as hashtags. */
export function semAsHashtags(texto: string): string {
  return texto
    .replace(HASHTAG, '')
    .split('\n')
    .map((l) => l.replace(/[ \t]+/g, ' ').trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** O texto com as hashtags no fim, numa linha só, depois de uma linha em branco (sem hashtags, o texto como está). */
export function comAsHashtags(base: string, hashtags: readonly string[]): string {
  const limpo = base.trim();
  if (!hashtags.length) return limpo;
  return limpo ? `${limpo}\n\n${hashtags.join(' ')}` : hashtags.join(' ');
}

/** Quantas hashtags o texto tem (a R2 e a conferência do post contam pela mesma regra). */
export const hashtagsNoTexto = (texto: string): number => texto.match(HASHTAG)?.length ?? 0;

/**
 * O texto do post depois da edição: o texto novo (como a pessoa escreveu) ou o de agora; com a lista de hashtags, as do
 * texto dão lugar às da lista (no fim). Nulo quando a edição não mexe no texto. Sem texto de agora (a peça ainda não foi
 * feita) e só com as hashtags, a recusa no campo `hashtags`. Função pura e estável: repetir a mesma edição dá o mesmo texto.
 */
export function textoDaEdicao(atual: string | null, pedido: { text?: string; hashtags?: readonly string[] }): { texto: string | null; erro: FieldError | null } {
  if (pedido.text === undefined && pedido.hashtags === undefined) return { texto: null, erro: null };
  const base = pedido.text ?? atual;
  if (base === null) return { texto: null, erro: { path: 'hashtags', message: 'A peça ainda não tem texto: escreva o texto junto com as hashtags.' } };
  return { texto: pedido.hashtags === undefined ? base.trim() : comAsHashtags(semAsHashtags(base), pedido.hashtags), erro: null };
}

/** O tamanho e as hashtags do texto do post (o limite do Instagram e a R2): as recusas, campo a campo. */
export function limitesDoTexto(texto: string): FieldError[] {
  const erros: FieldError[] = [];
  const n = caracteres(texto);
  if (n > CONTENT_PLAN_TEXT_MAX) erros.push({ path: 'text', message: `O texto passa de ${CONTENT_PLAN_TEXT_MAX.toLocaleString('pt-BR')} letras (tem ${n.toLocaleString('pt-BR')}).` });
  const tags = hashtagsNoTexto(texto);
  if (tags > CONTENT_PLAN_HASHTAGS_MAX) erros.push({ path: 'hashtags', message: `${tags} hashtags: o máximo é ${CONTENT_PLAN_HASHTAGS_MAX} (R2).` });
  return erros;
}

/** Uma parte da conferência do texto do post (`conferirTextoDoPost`), como a edição lê: a situação e os achados. */
export type ParteDoTextoConferida = { item: string; situacao: string; achados: ReadonlyArray<{ tipo: string; trecho: string }> };

const ehDigito = (c: string | undefined): boolean => c !== undefined && c >= '0' && c <= '9';

/**
 * O número barrado como ele aparece no texto: com o "R$" antes, o "%" ou o "por cento" depois, ou o "reais" depois, e
 * o tipo (preço, percentual ou um número qualquer). Procura o trecho inteiro (sem dígito colado dos lados, para o "9,90"
 * não casar dentro de "19,90"); sem o sinal em volta, o valor comercial é um preço ("9,90") e o resto, um número.
 */
export function numeroComoFoiEscrito(texto: string, trecho: string, valorComercial: boolean): { escrito: string; tipo: 'preco' | 'percentual' | 'numero' } {
  for (let i = texto.indexOf(trecho); i >= 0 && trecho; i = texto.indexOf(trecho, i + 1)) {
    const fim = i + trecho.length;
    if (ehDigito(texto[i - 1]) || ehDigito(texto[fim])) continue;
    const antes = texto.slice(Math.max(0, i - 4), i).trimEnd().toUpperCase();
    const depois = texto.slice(fim, fim + 12).trimStart().toLowerCase();
    if (antes.endsWith('R$')) return { escrito: `R$ ${trecho}`, tipo: 'preco' };
    if (depois.startsWith('%')) return { escrito: `${trecho}%`, tipo: 'percentual' };
    if (depois.startsWith('por cento')) return { escrito: `${trecho} por cento`, tipo: 'percentual' };
    if (depois.startsWith('reais')) return { escrito: `${trecho} reais`, tipo: 'preco' };
    if (depois.startsWith('real') && !/^real[a-zà-ÿ]/.test(depois)) return { escrito: `${trecho} real`, tipo: 'preco' };
  }
  return { escrito: trecho, tipo: valorComercial ? 'preco' : 'numero' };
}

/** A frase do número barrado (PC14, parte 2): qual número e de onde ele tem de vir. A barreira fica: um preço errado publicado é pior. */
export function fraseDoNumeroBarrado(texto: string, trecho: string, valorComercial: boolean): string {
  const n = numeroComoFoiEscrito(texto, trecho, valorComercial);
  if (n.tipo === 'preco') {
    return `O texto traz "${n.escrito}", um preço que não está no item nem em Minha marca. O preço vem do cardápio, em Minha marca (Produtos e Ofertas): escreva o valor de lá ou tire o número.`;
  }
  if (n.tipo === 'percentual') {
    return `O texto traz "${n.escrito}", um desconto que não está no item nem em Minha marca. O desconto vem das ofertas em vigor, em Minha marca (Ofertas): escreva o de lá ou tire o número.`;
  }
  return `O texto traz "${n.escrito}", um número que não está no item, no dia nem em Minha marca: tire o número ou escreva o que está lá.`;
}

/**
 * As recusas da conferência do texto do post na edição, de todos os canais juntos: cada número barrado uma vez só, com a
 * frase dele (o valor comercial fora da oferta, `valor_fora`, e o número fora das fontes, `numero_fora`, são o mesmo
 * número visto por duas regras), e cada outra parte que barrou com o nome dela e os tipos do que achou. Tudo no campo
 * `text`. `nomes` é o nome de cada parte na frase.
 */
export function recusasDoTexto(texto: string, conferencias: ReadonlyArray<ReadonlyArray<ParteDoTextoConferida>>, nomes: Readonly<Record<string, string>>): FieldError[] {
  const numeros = new Map<string, boolean>();
  const partes = new Set<string>();
  for (const itens of conferencias) {
    for (const parte of itens) {
      if (parte.situacao !== 'barrou') continue;
      const outros: string[] = [];
      let numero = false;
      for (const a of parte.achados) {
        if (a.tipo === 'valor_fora' || a.tipo === 'numero_fora') {
          numeros.set(a.trecho, a.tipo === 'valor_fora' || (numeros.get(a.trecho) ?? false));
          numero = true;
        } else outros.push(a.tipo);
      }
      const nome = nomes[parte.item] ?? parte.item;
      // A parte que barrou sem achado nenhum (ou só com outros tipos) nunca some da recusa: a barreira fica.
      if (outros.length) partes.add(`${nome} (${[...new Set(outros)].join(', ')})`);
      else if (!numero) partes.add(nome);
    }
  }
  return [
    ...[...numeros].map(([trecho, valor]): FieldError => ({ path: 'text', message: fraseDoNumeroBarrado(texto, trecho, valor) })),
    ...[...partes].map((b): FieldError => ({ path: 'text', message: `A conferência do texto barrou: ${b}.` })),
  ];
}

/**
 * O campo da edição de cada regra do calendário (R1 a R7, `regras.ts`): a hora (R1), o dia e a hora (R2: o teto do dia e o
 * espaço entre posts do feed), o formato (R3: o mix), a mídia (R4 e R5), o dia (R6: a data citada) e o produto (R7).
 */
const CAMPO_DA_REGRA: Record<string, string> = { R1: 'time', R2: 'time', R3: 'format', R4: 'photo_id', R5: 'photo_id', R6: 'day', R7: 'product_code' };

/**
 * As recusas das regras do calendário para o item editado: as que falham nele (sem a R4, que a edição confere com a mídia
 * nova pela regra da foto escolhida pela pessoa, sem contar a peça do próprio item) e as dos outros itens que passavam e
 * deixam de passar por causa da edição (a hora nova a menos de 3 horas de outro post do feed, por exemplo).
 */
export function recusasDasRegras(doItem: readonly Conferencia[], outrosQueQuebraram: number): FieldError[] {
  const erros: FieldError[] = doItem.filter((c) => !c.ok && c.rule !== 'R4').map((c) => ({ path: CAMPO_DA_REGRA[c.rule] ?? 'item', message: `${c.rule}: ${c.note}` }));
  if (outrosQueQuebraram > 0) erros.push({ path: 'time', message: `Com a mudança, ${outrosQueQuebraram === 1 ? 'outro item deixa' : `${outrosQueQuebraram} itens deixam`} de passar nas regras do calendário.` });
  return erros;
}
