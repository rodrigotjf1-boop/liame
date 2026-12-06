import type { Tx } from '@liame/database';
import { type SQL, sql } from 'drizzle-orm';
import type { FlagService } from '../flags/flag.service.js';
import { REGRAS_DE_TEXTO_VERSAO } from '../policy/texto.js';
import { contaQueFalta, type EstadoDoPost, midiaFora } from '../posts/post-plano.js';

// A IA cria com você, a parte do plano completo (plano de conteúdo, PC13; `docs/plano-conteudo.md` §18.7 e §18.10,
// D-PC-74 e D-PC-76; migration 0192). Tudo atrás da função `criacao_ia`, que nasce desligada: sem ela, nada muda.
//   - As peças junto do calendário: com o calendário `proposto`, a rotina das peças abre TODAS as semanas de uma vez
//     (`pecas-da-semana.service.ts`), com a mesma peça, a mesma ordem e as mesmas esperas da PC12; a "Foto a produzir" de
//     cada item vai até a véspera dele, às 14h (a semana aberta como a da aprovação, `first_week`).
//   - A aprovação única: "Aprovar e agendar N itens" (`POST /v1/content/plans/{id}/approve-and-schedule`), com a chave de
//     acesso ou o código do app pela mesma confirmação do lote, amarrada ao `plan_hash` de cada pedido.
//   - A conferência antes de publicar o post agendado por ela (`conferirAntesDePublicar`): o produto à venda (a R7), a mídia
//     em Fotos, a conta conectada e a versão das regras de texto. Falhou: o post não sai (o aviso de hoje do post que não
//     sai) e o motivo em código fica na peça.

/** A função (migration 0192): desligada até a distribuição ligar, por empresa. */
export const FLAG_DA_CRIACAO_IA = 'criacao_ia';

/** As situações do item que estão no calendário (o que o calendário aprovado chama de "aprovado" e o proposto, de "proposto" ou "trocado"). */
export const ITENS_NO_CALENDARIO = ['proposto', 'trocado', 'aprovado'] as const;

/**
 * A peça do item `i` (um `liame.content_plan_item`) já aprovada por uma pessoa: pelo "Aprovar e agendar"
 * (`piece_approved_at`) ou pelo pedido do post aprovado, saindo ou já executado (Aprovações, o lote da semana, a hora
 * mudada). É o que o ajuste da semana não muda com a função (PC13; a mesma conta na proposta e na aprovação do ajuste).
 */
export const pecaAprovadaNoBanco = (i: SQL): SQL => sql`(${i}.piece_approved_at is not null or exists (
  select 1 from liame.social_post sp join liame.action_request a on a.id = sp.action_id and a.tenant_id = sp.tenant_id
   where sp.id = ${i}.post_id and sp.tenant_id = ${i}.tenant_id and a.status in ('aprovada', 'executando', 'executada')))`;

/** A função ligada para a marca (na empresa de quem chama). */
export function criacaoLigada(flags: FlagService, quem: { tenantId: string | null; userId?: string | null }, brandId: string): Promise<boolean> {
  return flags.isEnabled(FLAG_DA_CRIACAO_IA, flags.context({ tenantId: quem.tenantId, userId: quem.userId ?? null, brandId }));
}

/**
 * Os itens da conferência antes de publicar, em código e na ordem do pedido (a peça guarda os que falharam em
 * `piece_check_failed`, e o primeiro em `piece_reason`; a migration 0192 aceita só estes).
 */
export const MOTIVOS_DA_CONFERENCIA = ['produto_fora_de_venda', 'midia_fora_de_fotos', 'conta_desconectada', 'regras_mudaram'] as const;
export type MotivoDaConferencia = (typeof MOTIVOS_DA_CONFERENCIA)[number];

export const PRODUTO_FORA_DE_VENDA = 'O produto deste post está pausado ou saiu do cardápio no Regem: o post não sai. Confira o produto e faça um post novo.';
export const REGRAS_MUDARAM = 'As regras de texto do Liame mudaram depois que esta peça foi feita: o post não sai. O texto precisa passar pela conferência de novo.';

/** O que a conferência lê da peça do plano: o produto citado e a versão das regras com que o texto foi conferido. */
export type PecaParaConferir = { produto: string | null; versaoDasRegras: number | null };

/** O resultado da conferência: o que falhou, em código e na ordem do pedido (vazio: pode sair), e a frase do primeiro. */
export type ConferenciaAntesDePublicar = { falhas: MotivoDaConferencia[]; frase: string | null };

/**
 * A conferência antes de publicar o post agendado pela aprovação única (§18.7). Os quatro itens, cada um conferido (a tela
 * mostra cada um, como o P51), na ordem do pedido: o produto à venda (a R7, com a mesma lista que a R7 lê; nula enquanto o
 * Liame não lê o cardápio do Regem, e então não barra, como a R7 de hoje), a mídia em Fotos e a conta conectada (as
 * conferências que todo post já tem na hora de sair, `midiaFora` e `contaQueFalta`, sem repetir a regra) e a versão das
 * regras de texto (a de agora, `REGRAS_DE_TEXTO_VERSAO`; o Story, sem texto, não tem versão). A frase do post é a do
 * primeiro que falhou. Função pura.
 */
export function conferirAntesDePublicar(
  estado: EstadoDoPost,
  peca: PecaParaConferir,
  produtosAVenda: ReadonlySet<string> | null,
  versaoDeAgora: number = REGRAS_DE_TEXTO_VERSAO,
): ConferenciaAntesDePublicar {
  const itens: Array<[MotivoDaConferencia, string | null]> = [
    ['produto_fora_de_venda', peca.produto !== null && produtosAVenda !== null && !produtosAVenda.has(peca.produto) ? PRODUTO_FORA_DE_VENDA : null],
    ['midia_fora_de_fotos', midiaFora(estado)],
    ['conta_desconectada', contaQueFalta(estado)],
    ['regras_mudaram', peca.versaoDasRegras !== null && peca.versaoDasRegras !== versaoDeAgora ? REGRAS_MUDARAM : null],
  ];
  const falharam = itens.filter((i): i is [MotivoDaConferencia, string] => i[1] !== null);
  return { falhas: falharam.map(([codigo]) => codigo), frase: falharam[0]?.[1] ?? null };
}

/**
 * A peça do plano agendada pela aprovação única de um post (`piece_approved_at`), na transação de quem chama; nula para
 * todo outro post (o de uma pessoa, o da pauta, a peça aprovada pelo lote da semana ou sozinha).
 */
export async function pecaAgendadaDoPost(tx: Tx, tenantId: string, postId: string): Promise<(PecaParaConferir & { id: string; marca: string }) | null> {
  const r = await tx.execute<{ id: string; product_code: string | null; piece_rules_version: number | null; brand_id: string }>(sql`
    select i.id, i.product_code, i.piece_rules_version, p.brand_id
      from liame.content_plan_item i
      join liame.content_plan p on p.id = i.plan_id and p.tenant_id = i.tenant_id
     where i.post_id = ${postId} and i.tenant_id = ${tenantId} and i.piece_approved_at is not null`);
  const l = r.rows[0];
  return l ? { id: l.id, marca: l.brand_id, produto: l.product_code, versaoDasRegras: l.piece_rules_version === null ? null : Number(l.piece_rules_version) } : null;
}
