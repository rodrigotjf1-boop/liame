import type { BrandPhotoRequest } from '@liame/contracts';
import type { Tx } from '@liame/database';
import { sql } from 'drizzle-orm';
import { FUSO_DO_PLANO } from '../conteudo/ajuste-leitura.js';
import { aberturaDoLote, midiaServeNoBanco, PECA_ESPERA, prazoDaFotoDaPeca, segundaDaSemana } from '../conteudo/pecas.js';

// "A produzir" (plano de conteúdo, PC3, parte 2; `plano-conteudo.md` §6.1; D-PC-39; protótipo P48, estado 25): as fotos e
// os vídeos que o plano precisa e a biblioteca não tem. O pedido NASCE do plano (P47): é o item do calendário aprovado com a
// "Foto a produzir" (`content_plan_item.photo_to_produce`, migration 0172; D-PC-24) que ainda espera a mídia. Não há tabela
// própria: o pedido é o item, e a ligação da foto é a mesma do calendário (`PlanoDeConteudoService.ligarFoto`, que grava
// `produced_photo_id`). "Pedir esta foto" à mão (pela busca sem resultado) fica para a parte 5, com o SigLIP2.
//
// O pedido sai da lista (a lista mostra só os abertos, como o P48; o que aconteceu com cada um fica no calendário, em "Foto
// a produzir", com a situação da peça):
//   - quando a foto é ligada (a mídia ligada está pronta em Fotos e serve ao formato; apagada, o pedido volta);
//   - quando o item sai do plano ou o plano sai de `aprovado` (encerrado no fim, ou trocado pelo ajuste: o item que ganhou
//     uma foto de Fotos deixa de pedir);
//   - quando a peça da semana é feita sem ela (o prazo passou e o Social media usou outra de Fotos, ou o item saiu do lote):
//     a peça pronta não troca de foto, e a ligação recusaria (`peca-ja-feita`);
//   - quando a hora do item passa.
// Uma consulta por marca, com todos os filtros no `where` (nunca um laço por item); o prazo de cada um sai da mesma conta das
// peças (`prazoDaFotoDaPeca`): o começo do dia do lote (5 dias antes da semana) ou, na semana da aprovação, a véspera do
// item às 14h.

/** O teto da lista (um plano tem até 31 dias; com o próximo já aprovado, dois). */
export const PEDIDOS_NA_LISTA = 400;

type Linha = {
  id: string;
  plan_id: string;
  day: string;
  time: string;
  format: string;
  idea: string;
  why: string;
  photo_to_produce: { what: string; format: string; due: string };
  piece_status: string | null;
  piece_next_at: Date | string | null;
  approved_at: Date | string | null;
  first_week: boolean | null;
  fuso: string;
};

/**
 * Os pedidos abertos da marca, o prazo mais perto primeiro (na transação de quem chama). `montagem`: a função
 * `video_montado` ligada (a R8, PC12): a foto ligada a um Reels serve, e o pedido sai da lista, como na peça.
 */
export async function pedidosAProduzir(tx: Tx, brandId: string, agora: Date, montagem = false): Promise<BrandPhotoRequest[]> {
  const quando = sql`${agora.toISOString()}::timestamptz`;
  const linhas = (
    await tx.execute<Linha>(sql`
      select i.id, i.plan_id, to_char(i.day, 'YYYY-MM-DD') as day, to_char(i.time_local, 'HH24:MI') as time, i.format, i.idea, i.why,
             i.photo_to_produce, i.piece_status, i.piece_next_at, p.approved_at, w.first_week, ${FUSO_DO_PLANO} as fuso
        from liame.content_plan_item i
        join liame.content_plan p on p.id = i.plan_id
        left join liame.content_plan_week w on w.plan_id = i.plan_id and w.week_start = date_trunc('week', i.day)::date
       where p.brand_id = ${brandId}
         -- O calendário aprovado; e o proposto cujas semanas já abriram (PC13: só a função criacao_ia abre semana antes da aprovação).
         and ((p.status = 'aprovado' and i.status = 'aprovado') or (p.status = 'proposto' and i.status in ('proposto', 'trocado') and w.id is not null))
         and i.photo_to_produce is not null
         and (i.piece_status is null or i.piece_status in ${[...PECA_ESPERA]})
         and not exists (select 1 from liame.brand_photo f where f.id = i.photo_id and f.status = 'pronta' and f.removed_at is null
                            and ${midiaServeNoBanco(sql`i.format`, sql`f.kind`, montagem)})
         and not exists (select 1 from liame.brand_photo f where f.id = i.produced_photo_id and f.status = 'pronta' and f.removed_at is null
                            and ${midiaServeNoBanco(sql`i.format`, sql`f.kind`, montagem)})
         and ((i.day + i.time_local)::timestamp at time zone ${FUSO_DO_PLANO}) > ${quando}
       order by i.day, i.time_local, i.position, i.id
       limit ${PEDIDOS_NA_LISTA}`)
  ).rows;
  return linhas
    .map((l): BrandPhotoRequest => {
      const semana = segundaDaSemana(l.day);
      const aprovadoEm = l.approved_at ? new Date(l.approved_at) : null;
      // A semana da aprovação (o lote abriu na aprovação): a gravada na vez da semana; antes dela, pela mesma conta das peças.
      const primeira = l.first_week ?? (aprovadoEm ? aberturaDoLote(semana, aprovadoEm, l.fuso).primeira : false);
      // A peça que já espera a foto guarda o prazo dela (`piece_next_at`), como a rota das peças mostra.
      const prazo = l.piece_status === 'esperando_foto' && l.piece_next_at ? new Date(l.piece_next_at) : prazoDaFotoDaPeca(l.day, semana, primeira, l.fuso);
      return {
        id: l.id,
        plan_id: l.plan_id,
        what: l.photo_to_produce.what,
        media: l.photo_to_produce.format === 'video' ? 'video' : 'foto',
        due_at: prazo.toISOString(),
        item: { day: l.day, time: l.time, format: l.format, idea: l.idea, why: l.why },
        piece_status: l.piece_status ?? 'no_plano',
      };
    })
    .sort((a, b) => a.due_at.localeCompare(b.due_at) || a.item.day.localeCompare(b.item.day) || a.item.time.localeCompare(b.item.time));
}
