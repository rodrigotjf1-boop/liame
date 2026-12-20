import type { Tx } from '@liame/database';
import { sql } from 'drizzle-orm';
import { DIAS_ANTES_DO_LOTE, somarDias } from './pecas.js';
import { diasEntre } from './regras.js';

// O aviso do fim do plano de conteúdo (PC8, parte 1; D-PC-28, aprovada com o protótipo P47, estado 26): "O aviso de
// 'plano acabando' sai 5 dias antes do último dia, sem o próximo pedido." As peças de cada semana ficam prontas 5 dias
// antes dela (D-PC-25): sem o próximo plano pedido até lá, a semana seguinte ao fim fica sem peças. O aviso sai na
// Atenção, da marca com a função `plano_conteudo` ligada, enquanto o plano aprovado termina em até 5 dias e nenhum plano
// que começa depois dele foi pedido (montando, proposto ou aprovado). Nada é gravado: ele nasce e some, a cada leitura,
// do plano guardado (pedir o próximo, ou o plano acabar, o tira). A conta e as frases são puras; a leitura fica no fim.

/**
 * O aviso sai a partir de tantos dias antes do último dia do plano (o prazo das peças, D-PC-25). É o ÚNICO lugar deste
 * número (AG0, B4): a Atenção e o calendário seguem esta conta, e nenhuma tela o escreve à mão (a tela do Liame mostra o texto
 * que o servidor manda). Mudar o prazo é trocar esta linha.
 */
export const DIAS_DO_AVISO_DO_FIM = DIAS_ANTES_DO_LOTE;

/**
 * O aviso ao Mister do Regem sai mais cedo (D-AG-19 do plano dos agentes da DMS): 14 dias antes do último dia, com o dia até
 * quando decidir. Com 5 dias não sobra folga para pensar; quem escolhe a hora de falar com cada pessoa é o Mister.
 */
export const DIAS_DO_AVISO_AO_MISTER = 14;

/** O último dia para pedir o próximo plano sem a semana seguinte ao fim ficar sem peças (a folga das fotos e dos vídeos, D-PC-25). */
export const decidirAte = (ate: string): string => somarDias(ate, -DIAS_ANTES_DO_LOTE);

export type TipoDoAvisoDoFim = 'plano_conteudo_no_fim';

const DIAS_DA_SEMANA = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'] as const;
const ddmm = (dia: string): string => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;

/** Quando o plano termina, em palavras ("hoje", "amanhã", "no domingo, 27/12", "na sexta-feira, 25/12"). */
function quandoTermina(ate: string, hoje: string): string {
  const dias = diasEntre(hoje, ate);
  if (dias === 0) return 'hoje';
  if (dias === 1) return 'amanhã';
  const nome = DIAS_DA_SEMANA[new Date(`${ate}T12:00:00Z`).getUTCDay()]!;
  return `${nome === 'sábado' || nome === 'domingo' ? 'no' : 'na'} ${nome}, ${ddmm(ate)}`;
}

/**
 * O aviso do fim, no formato da Atenção (o que houve, o motivo e o que fazer); nulo fora do prazo (antes, ou depois do
 * último dia). `ate` é o último dia do plano e `hoje`, o dia de hoje, no fuso da loja. `podeCriar`: quem lê cria post
 * (`campanhas.operar`, quem pede o plano) — só então o aviso manda tocar em "Planejar o próximo"; quem não cria (e a
 * leitura sem pessoa: a IA, a revisão da semana) lê que o pedido é de quem cria os posts, como na faixa do calendário
 * (V128; PC8, arremate). Sem o campo, vale o texto de quem cria (o detalhe do plano: a tela escolhe o texto).
 */
export function avisoDoFimDoPlano(p: { ate: string; hoje: string; podeCriar?: boolean | null }): {
  kind: TipoDoAvisoDoFim;
  severity: 'atencao';
  title: string;
  detail: string;
  action: string;
} | null {
  const dias = diasEntre(p.hoje, p.ate);
  if (dias < 0 || dias > DIAS_DO_AVISO_DO_FIM) return null;
  const cria = p.podeCriar === undefined || p.podeCriar === true;
  const semana = `As peças de cada semana ficam prontas até ${DIAS_ANTES_DO_LOTE} dias antes. Para a semana de ${ddmm(somarDias(p.ate, 1))} ter peças a tempo,`;
  return {
    kind: 'plano_conteudo_no_fim',
    severity: 'atencao',
    title: `O plano de conteúdo termina ${quandoTermina(p.ate, p.hoje)}, e não há o próximo`,
    detail: cria ? `${semana} peça o próximo plano hoje.` : `${semana} quem cria os posts pede o próximo plano.`,
    action: cria
      ? 'Na Agenda, toque em "Planejar o próximo" no cartão do plano de conteúdo.'
      : 'Quem cria os posts pede o próximo plano em "Planejar o próximo", no cartão do plano de conteúdo da Agenda.',
  };
}

/**
 * Os planos aprovados das marcas que terminam em até `dias` dias sem o próximo pedido (montando, proposto ou aprovado), do que
 * acaba antes para o que acaba depois. Uma consulta para todas as marcas, na transação de quem lê (RLS da empresa). Quem chama
 * confere a função.
 */
export async function planosSemOProximo(
  tx: Tx,
  marcas: readonly string[],
  instante: string,
  dias: number,
): Promise<Array<{ marca: string; plano: string; ate: string; hoje: string }>> {
  if (!marcas.length) return [];
  const r = await tx.execute<{ id: string; brand_id: string; ate: string; hoje: string }>(sql`
    with planos as (
      select p.id, p.brand_id, p.to_day,
             coalesce((select u.timezone from liame.unit u where u.id = p.unit_id),
                      (select u.timezone from liame.unit u where u.brand_id = p.brand_id order by u.created_at, u.id limit 1),
                      'America/Sao_Paulo') as fuso
        from liame.content_plan p
       where p.brand_id in ${marcas} and p.status = 'aprovado'
    )
    select x.id, x.brand_id, to_char(x.to_day, 'YYYY-MM-DD') as ate, to_char((${instante}::timestamptz at time zone x.fuso)::date, 'YYYY-MM-DD') as hoje
      from planos x
     where x.to_day between (${instante}::timestamptz at time zone x.fuso)::date and (${instante}::timestamptz at time zone x.fuso)::date + ${dias}::int
       and not exists (
         select 1 from liame.content_plan n
          where n.brand_id = x.brand_id and n.id <> x.id and n.status in ('montando', 'proposto', 'aprovado') and n.from_day > x.to_day)
     order by x.to_day, x.id
     limit 200`);
  return r.rows.map((l) => ({ marca: l.brand_id, plano: l.id, ate: l.ate, hoje: l.hoje }));
}

/**
 * Os planos no fim, com o aviso de cada um (a Atenção e o calendário: `DIAS_DO_AVISO_DO_FIM`). Quem confere a função é a Atenção.
 * `podeCriar`: o de `avisoDoFimDoPlano` (sem ele, o texto de quem cria).
 */
export async function planosNoFimDasMarcas(
  tx: Tx,
  marcas: readonly string[],
  instante: string,
  podeCriar?: boolean | null,
): Promise<Array<{ marca: string; plano: string; aviso: NonNullable<ReturnType<typeof avisoDoFimDoPlano>> }>> {
  return (await planosSemOProximo(tx, marcas, instante, DIAS_DO_AVISO_DO_FIM)).flatMap((p) => {
    const aviso = avisoDoFimDoPlano({ ate: p.ate, hoje: p.hoje, podeCriar });
    return aviso ? [{ marca: p.marca, plano: p.plano, aviso }] : [];
  });
}
