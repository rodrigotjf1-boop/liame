import type { Tx } from '@liame/database';
import { sql } from 'drizzle-orm';
import { contaConectada } from '../connections/conectada.js';
import { somarDias } from './pecas.js';

// Os seguidores ganhos pela conta do Instagram da marca num período (o bloco B do resumo do Mister, PC10, e a meta de
// seguidores do plano, D-PC-15). A única leitura de seguidores que o Liame tem é a série diária da rotina `regiao-publico`
// (`social_follower_daily`: o `followers_count` do nó, uma leitura por dia, no fuso da loja, guardada por 400 dias); o
// raio-x não lê seguidores. A conta é a do Instagram conectado da marca (a primeira, como o retrato de Sua região).
//
// A regra: os ganhos de `de` a `ate` são a leitura do último dia do período menos a do dia anterior ao período (uma semana
// de leituras, de um dia para o mesmo dia). Falta a leitura de um dos dois dias (a função da região desligada, a conta sem
// leitura naquele dia, a série que ainda não chega lá): nulo, nunca a leitura de outro dia no lugar (D-PC-15: o número com
// a fonte, ou nada). Pode dar negativo (perdeu seguidores).

/** Um dia da série: o dia no fuso da loja e os seguidores lidos naquele dia. */
export type DiaDaSerie = { day: string; followers: number };

/** Os seguidores lidos no dia exato; nulo sem a leitura daquele dia. */
export function seguidoresNoDia(serie: readonly DiaDaSerie[], dia: string): number | null {
  const d = serie.find((x) => x.day === dia);
  return d ? d.followers : null;
}

/** Os seguidores ganhos de `de` a `ate` (inclusive): a leitura de `ate` menos a de `de − 1`; nulo se faltar uma das duas. */
export function seguidoresGanhos(serie: readonly DiaDaSerie[], de: string, ate: string): number | null {
  const fim = seguidoresNoDia(serie, ate);
  const inicio = seguidoresNoDia(serie, somarDias(de, -1));
  return fim === null || inicio === null ? null : fim - inicio;
}

/**
 * A série do Instagram conectado da marca entre `de − 1` e `ate`, na transação da empresa (a RLS confere o `tenant_id`).
 * Sem Instagram conectado ou sem leitura, lista vazia.
 */
export async function serieDosSeguidores(tx: Tx, brandId: string, de: string, ate: string): Promise<DiaDaSerie[]> {
  const r = await tx.execute<{ day: string; followers: string }>(sql`
    select f.day::text as day, f.followers::text as followers
      from liame.social_follower_daily f
     where f.connected_account_id = (
             select a.id from liame.connected_account a
               left join liame.social_audience p on p.connected_account_id = a.id
              where a.brand_id = ${brandId} and a.provider = 'instagram' and ${contaConectada('a')}
              order by p.read_at desc nulls last, a.created_at, a.id limit 1)
       and f.day >= ${somarDias(de, -1)}::date and f.day <= ${ate}::date
     order by f.day`);
  return r.rows.map((x) => ({ day: x.day, followers: Number(x.followers) }));
}
