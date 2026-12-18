import type { ContentPlanItem, EditContentPlanItemResponse } from '@liame/contracts';
import type { Problema } from '@/lib/api';
import { avisoDaEdicao } from './decisao-textos';
import { diaLongo } from './textos';
import { erroDoUsarOriginal } from './ver-e-analisar';

// O produto sem foto (D-PC-88; PC20, parte 2; protótipo P51 v3, "A foto do produto (opcional)"): no plano "Montar com o que
// tem", a vaga do produto sem foto livre virou um post sem produto, criado pela IA, e o item guarda o produto e o que
// fotografar dele (`product_waiting`). Com uma foto do celular até a véspera do item, às 14h, "Voltar ao produto"
// (`POST /v1/content/plans/{id}/items/{itemId}/back-to-product`) devolve o item ao produto, e a IA ajusta a foto em volta
// dele. Funções puras: as frases da gaveta, o aviso depois da volta e a recusa do servidor.

export type ProdutoQueEspera = NonNullable<ContentPlanItem['product_waiting']>;

/** O prazo da foto do celular em palavras: "quarta, 16/12, às 14:00" (a véspera do item, que o servidor devolve). */
export const prazoDaFoto = (p: ProdutoQueEspera): string => `${diaLongo(p.due)}, às 14:00`;

/**
 * O prazo já passou? Pelo dia de hoje na loja: o dia do prazo ainda vale (depois das 14h, o servidor recusa com o motivo,
 * `prazo-da-foto`); o dia seguinte, não.
 */
export const prazoPassou = (p: ProdutoQueEspera, hoje: string): boolean => hoje > p.due;

/** A frase da parte, antes de a foto chegar: o que a IA fez no lugar do produto e o que a foto do celular faz. */
export function fraseDoProdutoQueEspera(nomeDoProduto: string, p: ProdutoQueEspera): string {
  return `No lugar de "${nomeDoProduto}", a IA criou um post sem produto: ela não cria o produto (L1). Com uma foto do celular até ${prazoDaFoto(p)}, o item volta ao produto, e a IA faz o fundo, a luz e o cenário em volta. Sem a foto, o post sem produto sai como está.`;
}

/** O que a volta faz, ao lado do botão: a IA em volta da foto, sem mexer no produto, e o custo da foto (a frase dos ajustes). */
export const fraseDaVolta = (custo: string): string =>
  `Volte ao produto: o item vira o post do produto com a foto escolhida, e a IA faz o fundo, a luz e o cenário em volta, sem mexer nele (L1). ${custo} A peça nova chega como proposta.`;

/** O prazo passou: a parte só informa. */
export const PRAZO_VENCIDO = 'O prazo da foto do celular passou: o post sem produto sai como está.';

/**
 * O item mudou de formato pelo "Editar" (carrossel, Reels): a volta vale só na foto do feed e no Story, e a parte só
 * informa — a mesma regra e a mesma frase da recusa `volta-fora-do-formato` do servidor (ERR-328).
 */
export const VOLTA_FORA_DO_FORMATO = 'A volta ao produto vale só na foto do feed e no Story. Neste formato, troque a mídia pelo "Editar" do item.';

/** O aviso depois da volta, com o que aconteceu com a peça e com a agenda (a mesma edição do "Editar"). */
export function avisoDaVolta(r: Pick<EditContentPlanItemResponse, 'changed' | 'piece' | 'unscheduled'>): string {
  return `O item voltou ao produto com a foto do celular: a IA faz o cenário em volta dela em alguns minutos. ${avisoDaEdicao(r)}`;
}

/**
 * A recusa da volta em uma frase, na parte da gaveta: o produto que não espera mais, o prazo, a criação no meio e o
 * calendário que mudou (a página lê de novo); o 422 da reconferência, com o motivo de cada campo, como no "Usar o original".
 */
export function erroDaVolta(p: Problema): { texto: string; reler: boolean } {
  if (p.code === 'sem-produto-esperando') return { texto: 'Este item não espera mais o produto: a página leu de novo.', reler: true };
  if (p.code === 'prazo-da-foto') return { texto: PRAZO_VENCIDO, reler: true };
  if (p.code === 'criacao-em-curso') return { texto: 'A IA está criando a mídia deste item agora. Espere ela chegar e volte ao produto.', reler: true };
  if (p.code === 'plano-mudou') return { texto: 'O calendário mudou desde que você abriu: a página leu de novo. Confira o item e volte ao produto de novo.', reler: true };
  if (p.code === 'volta-fora-do-formato') return { texto: VOLTA_FORA_DO_FORMATO, reler: true };
  return erroDoUsarOriginal(p);
}
