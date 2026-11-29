import type { Tx } from '@liame/database';
import { sql } from 'drizzle-orm';

// O ajuste da semana na Atenção (PC8, parte 2; D-PC-28). O P47 dizia "o ajuste chega a Aprovações como um pedido novo";
// a PC5 e a PC6 deixaram o calendário e as peças na Agenda, e o ajuste segue a Agenda: a página dele fica em
// `/agenda/plano/ajuste?plano=`, e o aviso na Atenção é o caminho até ela, como o aviso do fim do plano
// (`fim-do-plano.ts`). Nada é gravado: o aviso nasce e some a cada leitura, do ajuste guardado (`proposto`, dentro do
// prazo, com o calendário aprovado); decidir, vencer ou o plano sair de `aprovado` o tira. A conta e as frases são puras;
// a leitura fica no fim.

export type TipoDoAvisoDoAjuste = 'plano_conteudo_ajuste';

const DIAS_DA_SEMANA = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'] as const;
const ddmm = (dia: string): string => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
const juntar = (partes: readonly string[]): string => (partes.length <= 1 ? (partes[0] ?? '') : `${partes.slice(0, -1).join(', ')} e ${partes.at(-1)}`);

/** O instante no fuso, como dia (`AAAA-MM-DD`) e hora (`HH:MM`). */
function noFuso(quando: Date, fuso: string): { dia: string; hora: string } {
  const partes = new Intl.DateTimeFormat('en-CA', { timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(quando);
  const p = (t: string) => partes.find((x) => x.type === t)?.value ?? '';
  return { dia: `${p('year')}-${p('month')}-${p('day')}`, hora: `${p('hour')}:${p('minute')}` };
}

/** Até quando o ajuste vale, em palavras, no fuso da loja: "segunda-feira, 14/12, às 09:00". */
export function prazoDoAjusteEmPalavras(expira: Date, fuso: string): string {
  const l = noFuso(expira, fuso);
  const nome = DIAS_DA_SEMANA[new Date(`${l.dia}T12:00:00Z`).getUTCDay()]!;
  return `${nome}, ${ddmm(l.dia)}, às ${l.hora}`;
}

/**
 * O aviso do ajuste que espera a decisão, no formato da Atenção (o que houve, o motivo e o que fazer). `podeDecidir`: quem
 * lê aprova post (`acoes.aprovar`, quem decide o ajuste) — só então a frase diz "a sua decisão" (V128); nulo quando não se
 * sabe quem lê (a leitura da IA, o Resumo).
 */
export function avisoDoAjuste(p: { mudancas: number; semanas: readonly string[]; expira: Date; fuso: string; podeDecidir: boolean | null }): {
  kind: TipoDoAvisoDoAjuste;
  severity: 'atencao';
  title: string;
  detail: string;
  action: string;
} {
  const quantas = p.mudancas === 1 ? '1 mudança' : `${p.mudancas} mudanças`;
  const onde = p.semanas.length === 0 ? 'no plano' : p.semanas.length === 1 ? `na semana de ${ddmm(p.semanas[0]!)}` : `nas semanas de ${juntar(p.semanas.map(ddmm))}`;
  return {
    kind: 'plano_conteudo_ajuste',
    severity: 'atencao',
    title: p.podeDecidir ? 'O ajuste da semana do plano de conteúdo espera a sua decisão' : 'O ajuste da semana do plano de conteúdo espera uma decisão',
    detail: `${quantas} ${onde}, pelas regras do "o que mudar", com os números da conta. Sem resposta até ${prazoDoAjusteEmPalavras(p.expira, p.fuso)}, o plano segue como está.`,
    action: p.podeDecidir
      ? 'Abra o ajuste na Agenda, confira cada mudança e aprove ou recuse com um clique: nada é publicado nem gasto.'
      : 'Quem aprova os posts decide o ajuste; as mudanças ficam na página do ajuste, na Agenda.',
  };
}

/**
 * Os ajustes que esperam a decisão nas marcas: `proposto`, dentro do prazo e com o calendário aprovado (a rotina expira o
 * vencido a cada 10 minutos; aqui o vencido já não aparece). Uma consulta para todas as marcas, na transação de quem lê
 * (RLS da empresa). Quem confere a função é a Atenção.
 */
export async function ajustesQueEsperamDasMarcas(
  tx: Tx,
  marcas: readonly string[],
  instante: string,
): Promise<Array<{ marca: string; plano: string; ajuste: string; mudancas: number; semanas: string[]; expira: Date; fuso: string }>> {
  if (!marcas.length) return [];
  const r = await tx.execute<{ id: string; plan_id: string; brand_id: string; weeks: string[]; mudancas: number; expires_at: Date | string; fuso: string }>(sql`
    select a.id, a.plan_id, p.brand_id, a.weeks, jsonb_array_length(a.changes)::int as mudancas, a.expires_at,
           coalesce((select u.timezone from liame.unit u where u.id = p.unit_id),
                    (select u.timezone from liame.unit u where u.brand_id = p.brand_id order by u.created_at, u.id limit 1),
                    'America/Sao_Paulo') as fuso
      from liame.content_plan_adjustment a
      join liame.content_plan p on p.id = a.plan_id
     where p.brand_id in ${marcas} and p.status = 'aprovado' and a.status = 'proposto' and a.expires_at > ${instante}::timestamptz
     order by a.expires_at, a.id
     limit 200`);
  return r.rows.map((l) => ({
    marca: l.brand_id,
    plano: l.plan_id,
    ajuste: l.id,
    mudancas: Number(l.mudancas),
    semanas: Array.isArray(l.weeks) ? l.weeks.filter((s): s is string => typeof s === 'string') : [],
    expira: new Date(l.expires_at),
    fuso: l.fuso,
  }));
}
