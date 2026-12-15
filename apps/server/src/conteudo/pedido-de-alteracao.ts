import { CONTENT_CHANGE_TARGETS, type ContentPlanItem } from '@liame/contracts';
import { sql } from 'drizzle-orm';

// O pedido de alteração de um item na resposta do plano (PC21, parte 1; `docs/plano-conteudo.md` §19.7; migration 0208):
// a quem foi, o pedido da pessoa e a situação da versão nova, tirada do que já existe (as alternativas, no Estrategista; a
// peça, no Social media). No Social media, o texto de antes (guardado com o pedido) e o texto novo do post da peça pronta.

/** As colunas do pedido de alteração, na consulta dos itens (`liame.content_plan_item i`). */
export const COLUNAS_DA_ALTERACAO = sql`i.change_request, i.change_to, i.change_previous_text, i.piece_status as change_piece_status,
  case when i.change_to = 'social' and i.piece_status = 'pronta' then
    (select c.body from liame.social_post_channel c where c.post_id = i.post_id and c.tenant_id = i.tenant_id
      order by (c.channel = 'instagram') desc, c.channel limit 1)
  end as change_new_text`;

export type LinhaDaAlteracao = {
  change_request: string | null;
  change_to: string | null;
  change_previous_text: string | null;
  change_piece_status: string | null;
  change_new_text: string | null;
  alternatives_status: string | null;
};

type Alteracao = NonNullable<ContentPlanItem['change']>;

/** A peça ainda sendo feita (a fila da semana): a versão nova do texto está a caminho. */
const PECA_A_CAMINHO = new Set(['esperando', 'esperando_foto']);

/** A situação da versão nova: no Estrategista, pelas alternativas; no Social media, pela peça (a barrada, a fora e a que falhou não trazem). */
export function situacaoDaAlteracao(para: Alteracao['to'], l: Pick<LinhaDaAlteracao, 'alternatives_status' | 'change_piece_status' | 'change_new_text'>): Alteracao['state'] {
  if (para === 'estrategista') return l.alternatives_status === 'pronto' ? 'nova' : l.alternatives_status === 'pedido' ? 'refazendo' : 'falhou';
  if (l.change_piece_status === 'pronta' && l.change_new_text) return 'nova';
  return l.change_piece_status !== null && PECA_A_CAMINHO.has(l.change_piece_status) ? 'refazendo' : 'falhou';
}

/** Tira as colunas do pedido da linha e devolve o pedido em aberto (ausente sem ele). `alternatives_status` fica na linha. */
export function camposDaAlteracao<T extends LinhaDaAlteracao>(linha: T): { resto: Omit<T, Exclude<keyof LinhaDaAlteracao, 'alternatives_status'>>; change: Alteracao | null } {
  const { change_request, change_to, change_previous_text, change_piece_status, change_new_text, ...resto } = linha;
  const para = (CONTENT_CHANGE_TARGETS as readonly string[]).includes(change_to ?? '') ? (change_to as Alteracao['to']) : null;
  if (!change_request || !para) return { resto, change: null };
  const state = situacaoDaAlteracao(para, { alternatives_status: linha.alternatives_status, change_piece_status, change_new_text });
  return {
    resto,
    change: {
      to: para,
      request: change_request,
      state,
      previous_text: para === 'social' ? change_previous_text : null,
      new_text: para === 'social' && state === 'nova' ? change_new_text : null,
    },
  };
}
