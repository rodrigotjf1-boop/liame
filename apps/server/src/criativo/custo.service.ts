import type { AdPieceAiUsage, AiKeyProvider } from '@liame/contracts';
import type { Tx } from '@liame/database';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { ChavesDaEmpresa, gastoDaChaveNoMes, lerLinhaDaChave, NOME_DO_PROVEDOR, qualChave } from '../ai/chave-da-empresa.js';
import { TAREFA_CRIATIVO_TEXTO, WORKFLOW_DO_CRIATIVO } from '../ai/criativo/prompt.js';
import { type LimitesPadraoDeIa, type UsoDeIa, usoDeIaDaEmpresa } from '../ai/uso.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { currentTx } from '../context/request-context.js';
import { AppProblem } from '../errors/problems.js';

// O custo das peças do Criativo à vista (A4, X6; `plano-a4.md` D-A4-32, proposta; protótipo P10, aguardando aprovação):
// antes de pedir, quanto do limite de uso de IA a empresa já usou e a estimativa de um pedido; o pedido que não cabe no
// que resta é negado na hora (o gateway só barra depois de o limite estourar). Tudo em micros de dólar, que é como o
// custo é medido e limitado; quem mostra em reais é a tela, com a cotação de referência.
//
// A estimativa não é chute: é a média do que os pedidos da própria empresa custaram. Sem histórico, vale o teto de
// custo da rota de modelo da tarefa, que é o máximo que um pedido deve custar. O custo de um pedido de texto quase não
// muda com a quantidade de peças: a maior parte é a leitura das instruções e de Minha marca.
//
// Com a chave de IA da empresa (A7, W15c; D-A7-115), a conferência segue a regra do gateway (`qualChave`): o pedido que
// vai pela chave dela não conta na franquia e cabe no teto do mês dela; a chave caída sem a reserva nega o pedido.

/** Quantos pedidos atendidos entram na média, e de quantos dias para cá. */
const AMOSTRA = 20;
const DIAS_DA_AMOSTRA = 30;
/** Com menos pedidos que isto a média ainda não diz nada: vale o teto da rota. */
const AMOSTRA_MINIMA = 3;

export interface EstimativaDoPedido {
  usdMicros: bigint;
  /** `historico`: a média dos pedidos atendidos da empresa; `teto_da_rota`: o máximo que um pedido deve custar. */
  base: 'historico' | 'teto_da_rota';
  /** Quantos pedidos entraram na média (zero no teto da rota). */
  amostra: number;
}

export interface CustoDasPecas {
  uso: UsoDeIa;
  /** O que as peças desta marca custaram hoje. */
  pecasHoje: bigint;
  /** Nula quando a tarefa não tem rota de modelo ativa (sem ela, o Criativo não trabalha). */
  estimativa: EstimativaDoPedido | null;
  /** O pedido cabe no que resta do limite (ou no teto da chave da empresa)? Sem estimativa, basta sobrar alguma coisa. */
  cabe: boolean;
  /** A chave de IA da empresa, quando o pedido vai por ela ou ela caiu sem a reserva (W15c). Nula: vale a franquia. */
  chave: ChaveDoPedido | null;
}

/** A estimativa de um pedido: a média do histórico quando ele basta; senão, o teto da rota; sem rota, nada. */
export function estimativaDoPedido(historico: { media: bigint | null; amostra: number }, tetoDaRota: bigint | null): EstimativaDoPedido | null {
  if (historico.media !== null && historico.amostra >= AMOSTRA_MINIMA) return { usdMicros: historico.media, base: 'historico', amostra: historico.amostra };
  return tetoDaRota === null ? null : { usdMicros: tetoDaRota, base: 'teto_da_rota', amostra: 0 };
}

/** O custo no formato do contrato. */
export function respostaDoCusto(c: CustoDasPecas): AdPieceAiUsage {
  return {
    band: c.uso.situacao,
    day: { spent_usd_micros: c.uso.gastoDia.toString(), ceiling_usd_micros: c.uso.tetoDia.toString() },
    month: { spent_usd_micros: c.uso.gastoMes.toString(), ceiling_usd_micros: c.uso.tetoMes.toString() },
    remaining_usd_micros: c.uso.resta.toString(),
    binding: c.uso.aperta,
    pieces_today_usd_micros: c.pecasHoje.toString(),
    request_estimate: c.estimativa ? { usd_micros: c.estimativa.usdMicros.toString(), basis: c.estimativa.base, sample: c.estimativa.amostra } : null,
    fits: c.cabe,
  };
}

/** US$ com duas casas, para a mensagem do erro (a tela mostra em reais, com a cotação). */
const emDolar = (micros: bigint): string => `US$ ${(Number(micros) / 1_000_000).toFixed(2).replace('.', ',')}`;

/**
 * A chave de IA da empresa no pedido (A7, W15c; D-A7-115), pela mesma regra do gateway (`qualChave`). Nula quando o pedido
 * vai pela chave do Liame (sem chave, a função desligada ou a reserva ligada com a chave caída): aí vale a franquia.
 */
export type ChaveDoPedido =
  | { tipo: 'empresa'; provedor: AiKeyProvider; limite: bigint; gastoMes: bigint; resta: bigint }
  | { tipo: 'caiu'; provedor: AiKeyProvider; motivo: 'recusada' | 'sem_credito' };

/**
 * O custo de um pedido do Criativo e se ele cabe (X6, D-A4-32; W15c). `tarefa` é a do texto do Criativo; o teste passa
 * uma rota própria, para não mexer na rota da tarefa que os outros arquivos de teste dividem.
 */
export async function custoDoPedido(
  tx: Tx,
  a: { tenantId: string; brandId: string; agora: Date; tarefa: string; padrao: LimitesPadraoDeIa; chaves: ChavesDaEmpresa | null },
): Promise<CustoDasPecas> {
  const uso = await usoDeIaDaEmpresa(tx, a.tenantId, a.padrao, a.agora);
  const desde = new Date(a.agora.getTime() - DIAS_DA_AMOSTRA * 86_400_000).toISOString();
  // O histórico é o da empresa (todas as marcas): o pedido custa pelo tamanho das instruções e do dossiê, e a média
  // de poucos pedidos de uma marca só diria menos. Só a chamada que entregou resposta entra (V88).
  const l = (
    await tx.execute<{ pecas_hoje: string; media: string | null; amostra: number; teto_da_rota: string | null; provedor_da_rota: string | null }>(sql`
      with ultimos as (
        select u.cost_usd_micros as custo
          from liame.ai_usage u
         where u.tenant_id = ${a.tenantId} and u.workflow = ${WORKFLOW_DO_CRIATIVO} and u.answered and u.occurred_at >= ${desde}::timestamptz
         order by u.occurred_at desc
         limit ${AMOSTRA})
      select (select coalesce(sum(u.cost_usd_micros), 0)::text from liame.ai_usage u
               where u.tenant_id = ${a.tenantId} and u.brand_id = ${a.brandId} and u.workflow = ${WORKFLOW_DO_CRIATIVO}
                 and u.occurred_at >= ${uso.inicioDoDia}::timestamptz) as pecas_hoje,
             (select round(avg(custo))::bigint::text from ultimos) as media,
             (select count(*)::int from ultimos) as amostra,
             (select r.max_cost_usd_micros::text from liame.ai_model_route r where r.task = ${a.tarefa} and r.status = 'ativa') as teto_da_rota,
             (select r.provider from liame.ai_model_route r where r.task = ${a.tarefa} and r.status = 'ativa') as provedor_da_rota`)
  ).rows[0]!;
  const estimativa = estimativaDoPedido({ media: l.media === null ? null : BigInt(l.media), amostra: Number(l.amostra) }, l.teto_da_rota === null ? null : BigInt(l.teto_da_rota));
  // Pela chave da empresa, a franquia não conta e vale o teto próprio do mês; a chave caída sem a reserva nega o pedido
  // na hora, como o gateway negaria depois (W15c; antes, a franquia cheia negava o pedido que a chave pagaria).
  const chave = await chaveDoPedido(tx, a.chaves, a.tenantId, l.provedor_da_rota);
  const resta = chave?.tipo === 'empresa' ? chave.resta : uso.resta;
  const cabe = chave?.tipo === 'caiu' ? false : estimativa ? estimativa.usdMicros <= resta : resta > 0n;
  return { uso, pecasHoje: BigInt(l.pecas_hoje), estimativa, cabe, chave };
}

async function chaveDoPedido(tx: Tx, chaves: ChavesDaEmpresa | null, tenantId: string, provedor: string | null): Promise<ChaveDoPedido | null> {
  if (!chaves || !provedor) return null;
  const ligada = await chaves.ligada(tenantId);
  if (!ligada) return null;
  const linha = await lerLinhaDaChave(tx, tenantId, provedor);
  // O segredo não é decifrado aqui: a linha conferida com o segredo no cofre basta para saber por qual chave o pedido vai.
  const qual = qualChave(ligada, linha, Boolean(linha?.secret_id));
  if (!linha || qual === 'liame' || qual === 'reserva') return null;
  if (qual === 'caiu') return { tipo: 'caiu', provedor: linha.provider, motivo: linha.status === 'sem_credito' ? 'sem_credito' : 'recusada' };
  const { gasto } = await gastoDaChaveNoMes(tx, tenantId, linha.id);
  const limite = BigInt(linha.monthly_limit_usd_micros);
  return { tipo: 'empresa', provedor: linha.provider, limite, gastoMes: gasto, resta: limite > gasto ? limite - gasto : 0n };
}

/** O 409 do pedido que não cabe (D-A4-32), com o limite que segurou: a franquia, o teto da chave da empresa ou a chave caída. */
export function problemaDoCusto(c: CustoDasPecas): AppProblem | null {
  if (c.cabe) return null;
  const custaE = (resta: bigint) => (c.estimativa ? `O pedido custa ${c.estimativa.base === 'historico' ? 'cerca de' : 'até'} ${emDolar(c.estimativa.usdMicros)}, e restam ${emDolar(resta)}.` : 'Não resta nada do limite.');
  const jaExistem = 'Dá para aprovar, editar e recusar as peças que já existem.';
  if (c.chave?.tipo === 'caiu') {
    const nome = NOME_DO_PROVEDOR[c.chave.provedor];
    const motivo = c.chave.motivo === 'sem_credito' ? `A conta da empresa na ${nome} ficou sem crédito` : `A ${nome} recusou a chave da empresa`;
    return new AppProblem(
      409,
      'chave-de-ia-caiu',
      'A chave de IA da empresa caiu',
      `${motivo}, e o que é da ${nome} parou. ${jaExistem} Pedir peça nova volta quando o Dono resolver a chave em Contas conectadas.`,
    );
  }
  if (c.chave?.tipo === 'empresa') {
    return new AppProblem(
      409,
      'limite-de-ia',
      'O pedido não cabe no teto do mês da chave de IA da empresa',
      `${custaE(c.chave.resta)} ${jaExistem} Pedir peça nova volta no mês que vem, ou quando o Dono aumentar o teto da chave em Contas conectadas.`,
    );
  }
  const limite = c.uso.aperta === 'mes' ? 'do mês' : 'de hoje';
  return new AppProblem(
    409,
    'limite-de-ia',
    `O pedido não cabe no limite de uso de IA ${limite}`,
    `${custaE(c.uso.resta)} ${jaExistem} Pedir peça nova volta ${c.uso.aperta === 'mes' ? 'no mês que vem' : 'amanhã'}, ou quando o limite da empresa for revisto.`,
  );
}

@Injectable()
export class CustoDasPecasService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    // A chave de IA da empresa (W15c). Sem ela (testes que montam o serviço à mão), tudo vai pela franquia.
    @Optional() private readonly chaves?: ChavesDaEmpresa,
  ) {}

  /** O uso de IA da empresa agora, o que as peças da marca custaram hoje, a estimativa de um pedido de texto e a chave. */
  ler(tenantId: string, brandId: string, agora: Date): Promise<CustoDasPecas> {
    const padrao = { dailyLimitUsdMicros: this.config.ai.dailyLimitUsdMicros, monthlyLimitUsdMicros: this.config.ai.monthlyLimitUsdMicros };
    return custoDoPedido(currentTx(), { tenantId, brandId, agora, tarefa: TAREFA_CRIATIVO_TEXTO, padrao, chaves: this.chaves ?? null });
  }

  /** Nega na hora o pedido à IA que não cabe no que resta do limite (D-A4-32), ou no teto da chave da empresa (W15c). */
  async exigirQueCaiba(tenantId: string, brandId: string, agora: Date): Promise<void> {
    const p = problemaDoCusto(await this.ler(tenantId, brandId, agora));
    if (p) throw p;
  }
}
