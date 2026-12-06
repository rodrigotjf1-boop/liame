import { CONTENT_PLAN_HASHTAGS_MAX, CONTENT_PLAN_TEXT_MAX } from '@liame/contracts';
import { caracteres, HASHTAG } from '../ai/social/post.js';
import type { FieldError } from '../errors/problems.js';
import type { Conferencia } from './regras.js';

// A edição à mão de um item do plano (PC14, parte 1; `docs/plano-conteudo.md` §18.6): as contas puras da edição, sem
// banco e sem IA. O serviço (`decisao-do-item.service.ts`) lê o item e o contexto, e grava só quando nada barra.

/** As decisões do item (migration 0193): sem decisão é nulo; o recusado é o item tirado. */
export const DECISOES_DO_ITEM = ['aceito', 'editado'] as const;
export type DecisaoDoItem = (typeof DECISOES_DO_ITEM)[number];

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
