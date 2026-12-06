import type {
  ApproveContentPlanAdjustmentRequest,
  ContentPlanAdjustment,
  ContentPlanAdjustmentsResponse,
  ContentPlanMeasure,
  ContentPlanReportEntry,
  ContentPlanReportResponse,
  ContentPlanReportWeek,
} from '@liame/contracts';
import { Injectable } from '@nestjs/common';
import { type SQL, sql } from 'drizzle-orm';
import { type AuthContext, auditDetail, currentTx } from '../context/request-context.js';
import { AppProblem } from '../errors/problems.js';
import { FlagService } from '../flags/flag.service.js';
import { type BaseDoAjuste, type MudancaDoAjuste, type Mix, mixDepois, mudancasQueValem, type NotaDaRegra } from './ajuste.js';
import { lerItensDoAjuste, lerPlanoParaOAjuste } from './ajuste-leitura.js';
import { FLAG_DO_PLANO_DE_CONTEUDO } from './conteudo.service.js';
import { criacaoLigada, pecaAprovadaNoBanco } from './criacao-ia.js';
import { baseVemDoRaioX, DIFERENCA_DO_SELO, fraseDaMedida, HORAS_DA_JANELA, type Janela, janelaEmPalavras, janelasDoFormato, medidaFinal, type Resultado } from './medida.js';
import { diaNoFuso, modeloDoItemNoBanco, semanasDoPlano, somarDias } from './pecas.js';
import { PlanoDeConteudoService } from './plano-de-conteudo.service.js';

// Medir e ajustar o plano de conteúdo, nas rotas (PC8, parte 1; `plano-conteudo.md` §7.5; D-PC-27 e D-PC-28): o
// relatório da semana (o que funcionou e o que não funcionou, com o número e a régua de cada item, só código), os ajustes
// propostos pela rotina de segunda-feira e a decisão sobre o ajuste com um clique, como o calendário (D-PC-22): aprovar
// (com o hash do que a pessoa viu) aplica as mudanças nos itens das semanas cujo lote ainda não abriu e recalcula o hash
// do calendário aprovado; recusar deixa o plano como está. Quem vê o plano lê; quem aprova post decide (D-PC-19).

function problema(status: number, codigo: string, titulo: string, detalhe: string): AppProblem {
  return new AppProblem(status, codigo, titulo, detalhe);
}

const instante = (x: Date | string | null): string | null => (x ? new Date(x).toISOString() : null);
const ORDEM_DAS_JANELAS: Readonly<Record<string, number>> = { '24h': 0, '48h': 1, '7d': 2 };

/** A hora de um instante no fuso ("18:30"). */
function horaNoFuso(quando: Date, fuso: string): string {
  return new Intl.DateTimeFormat('pt-BR', { timeZone: fuso, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(quando);
}

type LinhaDaMedida = {
  item_id: string;
  span: Janela;
  status: 'esperando' | 'feito';
  format: string;
  metric: string;
  due_at: Date | string;
  result: Resultado | null;
  value: number | null;
  baseline: number | null;
  baseline_posts: number | null;
  diff_pct: number | null;
  reason: string | null;
  numbers: ContentPlanMeasure['numbers'];
  read_at: Date | string | null;
  measured_at: Date | string | null;
};

type LinhaDoAjuste = {
  id: string;
  plan_id: string;
  week_start: string;
  status: string;
  weeks: string[];
  changes: MudancaDoAjuste[];
  rules: NotaDaRegra[];
  basis: BaseDoAjuste;
  mix_before: Mix;
  mix_after: Mix;
  content_hash: string;
  plan_hash_before: string | null;
  plan_hash_after: string | null;
  expires_at: Date | string;
  decided_by: string | null;
  decided_at: Date | string | null;
  created_at: Date | string;
};

const COLUNAS_DO_AJUSTE = sql`
  a.id, a.plan_id, to_char(a.week_start, 'YYYY-MM-DD') as week_start, a.status, a.weeks, a.changes, a.rules, a.basis, a.mix_before, a.mix_after,
  a.content_hash, a.plan_hash_before, a.plan_hash_after, a.expires_at, u.name as decided_by, a.decided_at, a.created_at`;

function ajusteParaResposta(a: LinhaDoAjuste): ContentPlanAdjustment {
  return {
    id: a.id,
    plan_id: a.plan_id,
    week_start: a.week_start,
    status: a.status,
    weeks: a.weeks,
    changes: a.changes,
    rules: a.rules,
    basis: a.basis,
    mix_before: a.mix_before,
    mix_after: a.mix_after,
    content_hash: a.content_hash,
    plan_hash_after: a.plan_hash_after,
    expires_at: instante(a.expires_at)!,
    decided_by: a.decided_by,
    decided_at: instante(a.decided_at),
    created_at: instante(a.created_at)!,
  };
}

@Injectable()
export class AjusteDoPlanoService {
  constructor(
    private readonly flags: FlagService,
    private readonly planos: PlanoDeConteudoService,
  ) {}

  // ---------------------------------------------------------------- o relatório da semana

  /**
   * O que funcionou e o que não funcionou em cada semana do plano (ou só na semana pedida, a segunda-feira dela), só
   * código: cada item aprovado que saiu no Instagram com o veredito (a medida de 7 dias, se feita; senão, a de 48 horas; no
   * Story, a de antes de 24 horas), a frase com o número, a base e a régua do selo (D-PC-27), e as medidas.
   */
  async relatorio(_auth: AuthContext, id: string, semana?: string, agora = new Date()): Promise<ContentPlanReportResponse> {
    const tx = currentTx();
    const plano = (
      await tx.execute<{ status: string; from_day: string; to_day: string; fuso: string }>(sql`
        select p.status, to_char(p.from_day, 'YYYY-MM-DD') as from_day, to_char(p.to_day, 'YYYY-MM-DD') as to_day,
               coalesce((select u.timezone from liame.unit u where u.id = p.unit_id),
                        (select u.timezone from liame.unit u where u.brand_id = p.brand_id order by u.created_at, u.id limit 1),
                        'America/Sao_Paulo') as fuso
          from liame.content_plan p where p.id = ${id}`)
    ).rows[0];
    if (!plano) throw problema(404, 'nao-encontrado', 'Não encontramos', 'Plano não encontrado nesta empresa.');
    const todas = semanasDoPlano(plano.from_day, plano.to_day);
    if (semana !== undefined && !todas.includes(semana)) throw problema(404, 'semana-fora-do-plano', 'Semana fora do plano', 'Escolha a segunda-feira de uma semana do plano.');
    const semanas = semana === undefined ? todas : [semana];
    const itens = (
      await tx.execute<{ id: string; day: string; time: string; format: string; pillar: string; metric: string; idea: string; post_id: string | null; published_at: Date | string | null }>(sql`
        select i.id, to_char(i.day, 'YYYY-MM-DD') as day, to_char(i.time_local, 'HH24:MI') as time, i.format, i.pillar, i.metric, i.idea, i.post_id,
               (select ch.published_at from liame.social_post_channel ch where ch.post_id = i.post_id and ch.channel = 'instagram' and ch.published_at is not null limit 1) as published_at
          from liame.content_plan_item i
         where i.plan_id = ${id} and i.status = 'aprovado'
         order by i.day, i.time_local, i.position, i.id
         limit 200`)
    ).rows;
    const medidas = (
      await tx.execute<LinhaDaMedida>(sql`
        select item_id, span, status, format, metric, due_at, result, value::float8 as value, baseline::float8 as baseline, baseline_posts,
               diff_pct::float8 as diff_pct, reason, numbers, read_at, measured_at
          from liame.content_plan_measure where plan_id = ${id}
         limit 600`)
    ).rows;
    const porItem = new Map<string, LinhaDaMedida[]>();
    for (const m of medidas) porItem.set(m.item_id, [...(porItem.get(m.item_id) ?? []), m]);

    const weeks: ContentPlanReportWeek[] = semanas.map((s) => {
      const fim = somarDias(s, 6);
      const daSemana = itens.filter((i) => i.day >= s && i.day <= fim);
      const semana: ContentPlanReportWeek = { start: s, end: fim, items: daSemana.length, published: 0, worked: [], average: [], did_not_work: [], without_seal: [], waiting: [] };
      for (const i of daSemana) {
        const doItem = (porItem.get(i.id) ?? []).sort((a, b) => ORDEM_DAS_JANELAS[a.span]! - ORDEM_DAS_JANELAS[b.span]!);
        if (!i.published_at && !doItem.length) continue;
        semana.published += 1;
        const final = medidaFinal(doItem);
        const base = { item_id: i.id, day: i.day, time: i.time, format: i.format, pillar: i.pillar, metric: i.metric, idea: i.idea, post_id: i.post_id, measures: doItem.map(paraMedida) };
        if (!final || final.result === null) {
          const proxima = doItem.find((m) => m.status === 'esperando');
          const janela: Janela = proxima?.span ?? janelasDoFormato(i.format)[0]!;
          const vence = proxima ? new Date(proxima.due_at) : i.published_at ? new Date(new Date(i.published_at).getTime() + HORAS_DA_JANELA[janela].vence * 3_600_000) : null;
          const quando = vence ? `${diaNoFuso(vence, plano.fuso).slice(8, 10)}/${diaNoFuso(vence, plano.fuso).slice(5, 7)} às ${horaNoFuso(vence, plano.fuso)}` : 'em breve';
          const entrada: ContentPlanReportEntry = { ...base, verdict: 'esperando', verdict_span: null, explanation: `Medindo: a medida ${janelaEmPalavras(janela)} sai ${vence ? `em ${quando}` : quando}.` };
          semana.waiting.push(entrada);
          continue;
        }
        const entrada: ContentPlanReportEntry = {
          ...base,
          verdict: final.result,
          verdict_span: final.span,
          explanation: fraseDaMedida({ ...final, metric: final.metric, format: final.format, result: final.result, historia: !baseVemDoRaioX(final.format, final.metric) }),
        };
        if (final.result === 'acima') semana.worked.push(entrada);
        else if (final.result === 'na_media') semana.average.push(entrada);
        else if (final.result === 'abaixo') semana.did_not_work.push(entrada);
        else semana.without_seal.push(entrada);
      }
      return semana;
    });
    return { plan_id: id, plan_status: plano.status, threshold_pct: DIFERENCA_DO_SELO, weeks, generated_at: agora.toISOString() };
  }

  // ---------------------------------------------------------------- os ajustes da semana

  /** Os últimos ajustes do plano, do mais novo ao mais antigo (até 10), com as mudanças, as regras e os números. */
  async ajustes(_auth: AuthContext, id: string, agora = new Date()): Promise<ContentPlanAdjustmentsResponse> {
    const tx = currentTx();
    const plano = (await tx.execute<{ id: string }>(sql`select id from liame.content_plan where id = ${id}`)).rows[0];
    if (!plano) throw problema(404, 'nao-encontrado', 'Não encontramos', 'Plano não encontrado nesta empresa.');
    const linhas = (
      await tx.execute<LinhaDoAjuste>(sql`
        select ${COLUNAS_DO_AJUSTE} from liame.content_plan_adjustment a left join liame.app_user u on u.id = a.decided_by
         where a.plan_id = ${id} order by a.week_start desc, a.id limit 10`)
    ).rows;
    return { plan_id: id, adjustments: linhas.map(ajusteParaResposta), generated_at: agora.toISOString() };
  }

  /** O plano travado para decidir o ajuste, com a função conferida; 404 fora da empresa. */
  private async planoTravado(auth: AuthContext, id: string) {
    const plano = await lerPlanoParaOAjuste(id, true);
    if (!plano) throw problema(404, 'nao-encontrado', 'Não encontramos', 'Plano não encontrado nesta empresa.');
    const ligada = await this.flags.isEnabled(FLAG_DO_PLANO_DE_CONTEUDO, this.flags.context({ tenantId: auth.tenantId, userId: auth.userId, brandId: plano.brandId }));
    if (!ligada) throw problema(409, 'funcao-desligada', 'Função desligada', 'O plano de conteúdo ainda não está ligado para esta empresa.');
    return plano;
  }

  /** O ajuste do plano, travado para decidir; 404 quando não é deste plano. */
  private async ajusteTravado(planId: string, ajusteId: string): Promise<LinhaDoAjuste> {
    const a = (
      await currentTx().execute<LinhaDoAjuste>(sql`
        select ${COLUNAS_DO_AJUSTE} from liame.content_plan_adjustment a left join liame.app_user u on u.id = a.decided_by
         where a.id = ${ajusteId} and a.plan_id = ${planId}
           for update of a`)
    ).rows[0];
    if (!a) throw problema(404, 'nao-encontrado', 'Não encontramos', 'Ajuste não encontrado neste plano.');
    return a;
  }

  private async ajusteLido(id: string): Promise<ContentPlanAdjustment> {
    const a = (
      await currentTx().execute<LinhaDoAjuste>(sql`select ${COLUNAS_DO_AJUSTE} from liame.content_plan_adjustment a left join liame.app_user u on u.id = a.decided_by where a.id = ${id}`)
    ).rows[0]!;
    return ajusteParaResposta(a);
  }

  /**
   * Aprova o ajuste com um clique (D-PC-28, como o calendário, D-PC-22): não publica nada nem gasta verba. A tela manda o
   * hash do ajuste que a pessoa viu. As mudanças entram nos itens das semanas cujo lote ainda não abriu; a que não vale
   * mais (o item mudou, a semana abriu depois da proposta, ou ela não cabe mais nas regras R1 a R7) fica de fora, com o
   * motivo. O mix acompanha as trocas de formato, e o hash do calendário aprovado é recalculado e registrado.
   */
  async aprovar(auth: AuthContext, planId: string, ajusteId: string, body: ApproveContentPlanAdjustmentRequest, agora = new Date()): Promise<ContentPlanAdjustment> {
    const tx = currentTx();
    const plano = await this.planoTravado(auth, planId);
    if (plano.status !== 'aprovado') throw problema(409, 'plano-nao-aprovado', 'O calendário não está aprovado', 'O ajuste vale só para o calendário aprovado.');
    const a = await this.ajusteTravado(planId, ajusteId);
    if (a.status !== 'proposto') throw problema(409, 'ajuste-nao-aprovavel', 'Não dá para aprovar', 'Só dá para aprovar o ajuste que está esperando a sua decisão.');
    if (new Date(a.expires_at).getTime() <= agora.getTime()) {
      throw problema(409, 'ajuste-expirado', 'O ajuste venceu', 'Este ajuste valia até a segunda-feira seguinte, às 9h: o plano seguiu como estava. Confira o ajuste novo.');
    }
    // O hash do ajuste que a pessoa viu e o do calendário de quando ele nasceu: não são segredos, comparar direto não vaza nada.
    // nosemgrep: ajinabraham.njsscan.crypto.timing_attack_node.node_timing_attack
    if (body.content_hash !== a.content_hash) throw problema(409, 'ajuste-mudou', 'O ajuste mudou', 'O ajuste mudou desde que você abriu. Confira de novo e aprove.');
    // nosemgrep: ajinabraham.njsscan.crypto.timing_attack_node.node_timing_attack
    if (plano.contentHash !== a.plan_hash_before) throw problema(409, 'plano-mudou', 'O calendário mudou', 'O calendário mudou depois deste ajuste. Confira o calendário de novo.');

    // A função `criacao_ia` (PC13): o ajuste muda também o item com a peça feita e ainda não aprovada, e a peça é refeita.
    const refazerPecas = await criacaoLigada(this.flags, auth, plano.brandId);
    const lido = await lerItensDoAjuste(plano, { refazerPecas });
    const hoje = diaNoFuso(agora, plano.fuso);
    const { aplicadas, puladas, conferencias } = mudancasQueValem(a.changes, {
      semana: a.week_start,
      hoje,
      plano: { de: plano.de, ate: plano.ate, mix: plano.mix },
      ...lido,
      refazerPecas,
    });
    const quando = agora.toISOString();
    const efetivas: MudancaDoAjuste[] = [];
    const fora = new Map(puladas.map((p) => [p.mudanca, p.motivo]));
    for (const m of aplicadas) {
      const sets = camposParaGravar(m, conferencias.get(m.item_id) ?? null);
      // Com a função, a peça é refeita (abaixo): a decisão de antes valia para a peça que sai, então o item volta sem decisão,
      // como na troca (PC14, parte 2), e a pessoa aceita ou edita a peça nova antes do "Aprovar e agendar".
      if (refazerPecas) sets.push(sql`decision = null`);
      // Gravação condicional: a semana que abre ao mesmo tempo marca a peça e tira o item do ajuste (V24). Com a função,
      // a peça aprovada ao mesmo tempo tira o item do ajuste (`peca_aprovada`).
      const r = await tx.execute<{ id: string }>(sql`
        update liame.content_plan_item set ${sql.join([...sets, sql`updated_at = ${quando}::timestamptz`], sql`, `)}
         where id = ${m.item_id} and plan_id = ${planId} and status = 'aprovado'
           and ${refazerPecas ? sql`not ${pecaAprovadaNoBanco(sql`content_plan_item`)}` : sql`piece_status is null`}
        returning id`);
      if (!r.rows.length) {
        fora.set(m, refazerPecas ? 'peca_aprovada' : 'semana_abriu');
        continue;
      }
      efetivas.push(m);
      // Só a peça do item que mudou volta a ser feita (D-PC-74): o pedido dela sai de Aprovações e a vez da semana volta.
      if (refazerPecas) {
        await this.planos.retirarPecas(auth, planId, m.item_id, 'item_ajustado');
        await this.planos.refazerPecaDoItem(auth, planId, m.item_id, agora);
      }
    }
    const mix = mixDepois(plano.mix, efetivas);
    if (efetivas.some((m) => m.kind === 'formato')) {
      await tx.execute(sql`update liame.content_plan set mix = ${JSON.stringify(mix)}::jsonb, updated_at = ${quando}::timestamptz where id = ${planId}`);
    }
    // O hash do calendário aprovado, recalculado do que ficou (o mesmo do detalhe), e registrado no plano e no ajuste.
    const novoHash = (await this.planos.detalhe(auth, planId)).content_hash;
    await tx.execute(sql`update liame.content_plan set content_hash = ${novoHash}, updated_at = ${quando}::timestamptz where id = ${planId}`);
    const mudancas = a.changes.map((m): MudancaDoAjuste => {
      const motivo = fora.get(m) ?? null;
      return { ...m, outcome: motivo ? 'pulada' : efetivas.includes(m) ? 'aplicada' : 'pulada', skipped_reason: motivo };
    });
    await tx.execute(sql`
      update liame.content_plan_adjustment
         set status = 'aprovado', changes = ${JSON.stringify(mudancas)}::jsonb, mix_after = ${JSON.stringify(mix)}::jsonb, plan_hash_after = ${novoHash},
             decided_by = ${auth.userId}, decided_at = ${quando}::timestamptz, updated_at = ${quando}::timestamptz
       where id = ${ajusteId}`);
    auditDetail({
      before: { content_hash: plano.contentHash, mix: plano.mix },
      after: { adjustment_id: ajusteId, content_hash: novoHash, mix, aplicadas: efetivas.length, puladas: mudancas.length - efetivas.length },
    });
    return this.ajusteLido(ajusteId);
  }

  /** Recusa o ajuste: o plano segue como está (D-PC-28). Só o ajuste que espera a decisão. */
  async recusar(auth: AuthContext, planId: string, ajusteId: string, agora = new Date()): Promise<ContentPlanAdjustment> {
    await this.planoTravado(auth, planId);
    const a = await this.ajusteTravado(planId, ajusteId);
    if (a.status !== 'proposto') throw problema(409, 'ajuste-nao-recusavel', 'Não dá para recusar', 'Só dá para recusar o ajuste que está esperando a sua decisão.');
    const quando = agora.toISOString();
    await currentTx().execute(sql`
      update liame.content_plan_adjustment set status = 'recusado', decided_by = ${auth.userId}, decided_at = ${quando}::timestamptz, updated_at = ${quando}::timestamptz
       where id = ${ajusteId}`);
    auditDetail({ after: { adjustment_id: ajusteId, status: 'recusado' } });
    return this.ajusteLido(ajusteId);
  }
}

/** A medida como a API devolve. */
function paraMedida(m: LinhaDaMedida): ContentPlanMeasure {
  return {
    span: m.span,
    status: m.status,
    due_at: instante(m.due_at)!,
    metric: m.metric,
    value: m.value === null ? null : Number(m.value),
    baseline: m.baseline === null ? null : Number(m.baseline),
    baseline_posts: m.baseline_posts,
    diff_pct: m.diff_pct === null ? null : Number(m.diff_pct),
    result: m.result,
    reason: m.reason,
    numbers: m.numbers,
    read_at: instante(m.read_at),
    measured_at: instante(m.measured_at),
  };
}

/** As colunas do item que a mudança grava (só os campos que ela muda), e as conferências R1 a R7 de agora. */
function camposParaGravar(m: MudancaDoAjuste, checks: unknown): SQL[] {
  const a = m.after;
  const sets: SQL[] = [];
  if (a.format !== undefined) sets.push(sql`format = ${a.format}`);
  if (a.time !== undefined) sets.push(sql`time_local = ${a.time}::time`);
  if (a.pillar !== undefined) sets.push(sql`pillar = ${a.pillar}`);
  if (a.product_code !== undefined) sets.push(sql`product_code = ${a.product_code}`);
  if (a.idea !== undefined) sets.push(sql`idea = ${a.idea}`);
  if (a.cta !== undefined) sets.push(sql`cta = ${a.cta}`);
  if (a.photo_id !== undefined) sets.push(sql`photo_id = ${a.photo_id}`);
  if (a.photo_to_produce !== undefined) sets.push(sql`photo_to_produce = ${a.photo_to_produce ? JSON.stringify(a.photo_to_produce) : null}::jsonb`);
  if (a.date_ref !== undefined) sets.push(sql`date_ref = ${a.date_ref}`);
  if (a.why !== undefined) sets.push(sql`why = ${a.why}`);
  // A R8: o formato ou a mídia que mudam refazem a marca do Reels montado com fotos, com o formato e a mídia que vão ficar.
  if (a.format !== undefined || a.photo_id !== undefined) {
    sets.push(sql`template = ${modeloDoItemNoBanco(a.format !== undefined ? sql`${a.format}::text` : sql`format`, a.photo_id !== undefined ? sql`${a.photo_id}::uuid` : sql`photo_id`)}`);
  }
  if (checks) sets.push(sql`checks = ${JSON.stringify(checks)}::jsonb`);
  return sets;
}
