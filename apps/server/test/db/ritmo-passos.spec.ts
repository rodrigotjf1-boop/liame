import { randomInt, randomUUID } from 'node:crypto';
import { BudgetMonthResponse, ClosedLoopAttentionResponse, RegionRhythmDetailResponse, RegionRhythmResponse, RegionRhythmStopResponse } from '@liame/contracts';
import type { Database } from '@liame/database';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ActionService } from '../../src/actions/action.service.js';
import { BudgetService } from '../../src/actions/budget.service.js';
import { naTransacaoDaEmpresa } from '../../src/ai/na-empresa.js';
import { currentStep, totpCode } from '../../src/auth/totp.js';
import { DATABASE } from '../../src/database/database.module.js';
import { GESTOR_DE_TRAFEGO } from '../../src/equipe/membros.js';
import { FlagService } from '../../src/flags/flag.service.js';
import { KillSwitchService } from '../../src/kill-switch/kill-switch.service.js';
import { RegiaoService } from '../../src/regiao/regiao.service.js';
import { AtencaoCicloService } from '../../src/results/atencao-ciclo.service.js';
import { diaDaSemana } from '../../src/regiao/ritmo-da-semana.js';
import { diasDepois } from '../../src/regiao/semana.js';
import { diaNoFuso } from '../../src/results/fora-do-normal.js';
import { ActionExecutor } from '../../src/worker/action-executor.js';
import { ConferenciaDoGasto } from '../../src/worker/conferencia-do-gasto.js';
import { avisosDoRitmoDasMarcas } from '../../src/campanhas/ritmo-avisos.js';
import { avisosParaGuardar } from '../../src/campanhas/ritmo-conferido.js';
import { momentoDoHorario } from '../../src/campanhas/ritmo-horario.js';
import { currentTx } from '../../src/context/request-context.js';
import { ConferenciaDoRitmo } from '../../src/worker/conferencia-do-ritmo.js';
import { RitmoDaSemanaService } from '../../src/worker/ritmo-da-semana.service.js';
import { ownerQuery, resetIpRateLimits, startApi, type TestApi } from '../helpers/api.js';
import { campanhaComRecomendacao, type EmpresaComMeta, empresaComMeta, ligarConectorNaMetaDeMentira, ligarFlagDaEmpresa, MetaDeMentira, objetoLido } from '../helpers/meta-de-mentira.js';
import { hasDb } from './env.js';

// Plano da região, R7, parte 1b-2 (D-RG-62 e D-RG-63), contra Postgres e a Meta de mentira: o passo de cada dia do ritmo
// da semana que uma pessoa aprovou. O executor confere o portão com o relógio de verdade, então os ritmos do teste são
// da semana de HOJE (ou da que acabou), e o dia seguinte só é provado até o pedido. O que se prova:
//   - o passo de hoje: o pedido do Gestor de tráfego nasce aprovado (a pessoa aprovou a semana), sem outro código do app,
//     com a ação própria da política e a reserva de quem aumenta; a verba muda na Meta; uma tentativa por dia;
//   - a pessoa não pede o passo direto, e o portão segura o que sai do aprovado, do dia ou da função;
//   - a campanha mexida por fora (a verba ou a pausa) sai do ritmo e fica como a pessoa deixou;
//   - parar o ritmo: sem o código do app; o passo na fila não sai, e a verba volta à de antes;
//   - o fim da semana: a volta em até 10% por dia, e o ritmo se encerra quando todas voltaram;
//   - a semana que continua de outra: a verba de hoje é a de antes do ritmo, e a segunda parte da verba de domingo;
//   - o que o ritmo NÃO liga: o pedido de verba comum de um funcionário de IA segue como sempre;
//   - o limite da empresa que não deixa a verba SUBIR tira a campanha do ritmo, e a volta é tentada todo dia até sair;
//   - o pedido de ontem que ficou na fila não gasta a tentativa de hoje;
//   - a conferência do gasto não trata o passo do ritmo como uma mudança só;
//   - o ritmo guardado, como a tela o lê (parte 1b-3): a situação, cada campanha com a verba em que ficou e os passos;
//   - os avisos do ritmo na Atenção (parte 1b-3c): a campanha que saiu, a que não voltou à verba de antes e a que gastou
//     mais do que a soma das verbas de cada dia.

const REAL = 1_000_000;
const HOJE = diaNoFuso(new Date(), 'America/Sao_Paulo');
/** A segunda-feira da semana de um dia. */
const segundaDe = (dia: string) => diasDepois(dia, -((diaDaSemana(dia) + 6) % 7));
const meioDiaDe = (dia: string) => new Date(`${dia}T15:00:00Z`);

type Empresa = EmpresaComMeta & { loja: string };
type Passo = { resource_id: string; dia: string; kind: string; status: string; target: string; expected: string; reason: string | null; action_id: string | null };

describe.skipIf(!hasDb)('o ritmo da semana: os passos do dia (R7, parte 1b-2)', () => {
  let api: TestApi;
  let database: Database;
  let executor: ActionExecutor;
  let novaRotina: () => RitmoDaSemanaService;
  const meta = new MetaDeMentira();
  const lojas: string[] = [];

  beforeAll(async () => {
    api = await startApi();
    await resetIpRateLimits();
    await meta.ligar();
    database = api.app.get(DATABASE);
    executor = new ActionExecutor(database, api.app.get(BudgetService), api.app.get(KillSwitchService), api.app.get(FlagService));
    ligarConectorNaMetaDeMentira(api, meta);
    novaRotina = () => new RitmoDaSemanaService(database, api.app.get(ActionService), api.app.get(FlagService), api.app.get(RegiaoService));
  }, 120_000);
  beforeEach(async () => {
    await resetIpRateLimits();
    meta.normalizar();
  });
  afterAll(async () => {
    // As lojas com município de mentira saem (ERR-232): a rotina das fontes da região lê todo município com loja.
    for (const loja of lojas) await ownerQuery(`delete from liame.unit where id = $1`, [loja]);
    await meta.desligar();
    await api?.close();
  });

  /** Liga ou desliga uma função para a empresa (o ajudante comum tem a lista fechada das outras). */
  async function ligar(chave: string, tenantId: string, valor: boolean): Promise<void> {
    await ownerQuery(`delete from liame.feature_flag_rule where flag_key = $1 and scope_type = 'tenant' and scope_id = $2`, [chave, tenantId]);
    if (valor) {
      await ownerQuery(
        `insert into liame.feature_flag_rule (id, flag_key, scope_type, scope_id, value, rollout_percent, created_by)
         values (gen_random_uuid(), $1, 'tenant', $2, 'true'::jsonb, null, 'testes')`,
        [chave, tenantId],
      );
    }
    api.app.get(FlagService).invalidate();
  }

  /** A empresa com uma conta de anúncios, uma loja no mapa, as funções ligadas e os limites definidos (o teto por campanha e o do mês). */
  async function cenario(nome: string): Promise<Empresa> {
    const e = await empresaComMeta(api, meta, nome);
    await ownerQuery(`update liame.connected_account set disconnected_at = now() where id = $1`, [e.contaSemToken]);
    const loja = randomUUID();
    lojas.push(loja);
    await ownerQuery(
      `insert into liame.unit (id, tenant_id, brand_id, name, address_postal_code, address_district, address_city, address_state, ibge_city_code, location_source, delivery_radius_km)
       values ($1, $2, $3, 'Loja do Ritmo', '20520054', 'Centro', 'Cidade do Ritmo', 'RJ', $4, 'cep', 3)`,
      [loja, e.tenantId, e.brandId, String(randomInt(9_100_000, 9_999_999))],
    );
    await ligarFlagDaEmpresa(api, 'meta_write', e.tenantId, true);
    await ligarFlagDaEmpresa(api, 'regiao', e.tenantId, true);
    await ligar('ritmo_da_semana', e.tenantId, true);
    const teto = await api.call('POST', '/v1/policies', { cookie: e.cookie, body: { brand_id: null, document: { rules: [{ type: 'max_value', action: 'orcamento.*', max_micros: 150 * REAL }] } } });
    expect(teto.status, JSON.stringify(teto.body)).toBe(201);
    expect((await api.call('PUT', '/v1/budget/policies', { cookie: e.cookie, body: { limit_micros: 1_000_000 * REAL } })).status).toBe(204);
    return { ...e, loja };
  }

  /** Um ritmo guardado como a rotina de domingo o guarda, já na situação pedida (o padrão: aprovado, na semana de hoje). */
  async function ritmo(
    e: Empresa,
    campanhas: Array<{ recurso: string; nome: string; base: number; dias: number[] }>,
    o: { inicio?: string; status?: 'pedido' | 'aprovado' | 'parado'; pesoDeDomingo?: number; horario?: { de: string; ate: string } } = {},
  ): Promise<string> {
    const id = randomUUID();
    const status = o.status ?? 'aprovado';
    const dias = Array.from({ length: 7 }, (_, i) => diasDepois(o.inicio ?? segundaDe(HOJE), i));
    const plano = {
      ritmo: id,
      marca: e.brandId,
      loja: { id: e.loja, nome: 'Loja do Ritmo' },
      semana: { de: dias[0], ate: dias[6] },
      fonte: 'loja',
      dias: dias.map((dia, i) => ({ dia, dia_da_semana: diaDaSemana(dia), peso: i === 6 ? (o.pesoDeDomingo ?? 1) : 1, porques: [] })),
      campanhas: campanhas.map((c) => ({ recurso: c.recurso, nome: c.nome, base_micros: c.base * REAL, dias_micros: c.dias.map((v) => Math.round(v * REAL)) })),
      fora: [],
      teto_micros: null,
      ...(o.horario ? { horario: o.horario } : {}),
      moeda: 'BRL',
    };
    await ownerQuery(
      `insert into liame.budget_rhythm (id, tenant_id, brand_id, unit_id, ad_account_id, week_start, week_end, status, source, plan, approved_at, stopped_at, stopped_by)
       values ($1, $2, $3, $4, $5, $6::date, $7::date, $8, 'loja', $9::jsonb,
               case when $8 <> 'pedido' then now() end, case when $8 = 'parado' then now() end, case when $8 = 'parado' then $10::uuid end)`,
      [id, e.tenantId, e.brandId, e.loja, e.conta, dias[0], dias[6], status, JSON.stringify(plano), e.userId],
    );
    return id;
  }
  const todosOsDias = (reais: number) => Array<number>(7).fill(reais);
  /** Um passo que o Liame já fez num dia (a história do ritmo): a verba que ele deixou. */
  const passoFeito = (e: Empresa, ritmoId: string, dia: string, recurso: string, valor: number, esperado: number) =>
    ownerQuery(
      `insert into liame.budget_rhythm_step (id, tenant_id, rhythm_id, day, resource_id, kind, target_micros, expected_micros, status) values (gen_random_uuid(), $1, $2, $3::date, $4, 'ritmo', $5, $6, 'feito')`,
      [e.tenantId, ritmoId, dia, recurso, Math.round(valor * REAL), Math.round(esperado * REAL)],
    );
  const politica = (e: Empresa, rules: unknown[]) => api.call('POST', '/v1/policies', { cookie: e.cookie, body: { brand_id: null, document: { rules } } });
  const tetoDoMes = (e: Empresa, reais: number) => api.call('PUT', '/v1/budget/policies', { cookie: e.cookie, body: { limit_micros: reais * REAL } });

  const passos = (ritmoId: string) =>
    ownerQuery<Passo>(
      `select resource_id, day::text as dia, kind, status, target_micros::text as target, expected_micros::text as expected, reason, action_id
         from liame.budget_rhythm_step where rhythm_id = $1 order by day, created_at, id`,
      [ritmoId],
    );
  const pedidosDe = (e: Empresa) =>
    ownerQuery<{ id: string; tool: string; action: string; status: string; status_reason: string | null; mode: string; actor_type: string; agent_key: string | null; requested_by: string; resource_id: string; value: string; atual: string; reservado: string }>(
      `select id, tool, action, status, status_reason, mode, actor_type, agent_key, requested_by, resource_id, value_micros::text as value, current_value_micros::text as atual, reserved_micros::text as reservado
         from liame.action_request where tenant_id = $1 order by created_at, id`,
      [e.tenantId],
    );
  /** As verbas que a Meta recebeu de verdade para o objeto (em centavos), na ordem. */
  const verbasNaMeta = (id: string) =>
    meta
      .escritasDe(id)
      .filter((c) => !c.validar)
      .map((c) => c.params.daily_budget);
  const executar = (e: Empresa) => executor.runCycle(20, { tenantIds: [e.tenantId] });
  const resumo = (r: Array<{ recurso: string | null; situacao: string }>) => r.map((x) => [x.recurso, x.situacao]);
  /** O ritmo guardado, como a tela o lê (o contrato inteiro, com objetos estritos). */
  async function guardado(e: Empresa, ritmoId: string) {
    const r = await api.call('GET', `/v1/region/rhythms/${ritmoId}`, { cookie: e.cookie });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return RegionRhythmDetailResponse.parse(r.body);
  }
  /** Cada campanha do ritmo guardado: o nome, a situação, a verba em que ficou e os passos (o dia, o tipo, a situação e a verba). */
  const campanhasDo = (d: RegionRhythmDetailResponse) => d.campaigns.map((c) => [c.name, c.state, c.left_micros, c.steps.map((x) => [x.day, x.kind, x.status, x.target_micros])]);

  it('o passo de hoje: o pedido nasce aprovado pelo ritmo, com a ação própria e a reserva de quem aumenta; a verba muda na Meta; uma tentativa por dia', async () => {
    const e = await cenario('Brasa Passo De Hoje');
    const a = await objetoLido(meta, e, 'campanha', { name: 'Combo sexta', daily_budget: '6000' });
    const b = await objetoLido(meta, e, 'campanha', { name: 'Smash em dobro', daily_budget: '4000' });
    const id = await ritmo(e, [
      { recurso: a.recurso, nome: 'Combo sexta', base: 60, dias: todosOsDias(66) },
      { recurso: b.recurso, nome: 'Smash em dobro', base: 40, dias: todosOsDias(36) },
    ]);
    const rotina = novaRotina();
    const volta = (agora = new Date()) => rotina.executarPassos(20, { tenantIds: [e.tenantId] }, agora);

    expect(resumo(await volta())).toEqual([
      [a.recurso, 'pedido'],
      [b.recurso, 'pedido'],
    ]);
    const pedidos = await pedidosDe(e);
    const comum = { tool: 'orcamento_do_ritmo', status: 'aprovada', mode: 'AUTO', actor_type: 'agent', agent_key: GESTOR_DE_TRAFEGO, requested_by: e.userId };
    expect(pedidos.find((p) => p.resource_id === a.recurso)).toMatchObject({ ...comum, action: 'orcamento.ritmo_aumentar', value: String(66 * REAL), atual: String(60 * REAL), reservado: String(6 * REAL) });
    expect(pedidos.find((p) => p.resource_id === b.recurso)).toMatchObject({ ...comum, action: 'orcamento.ritmo_reduzir', value: String(36 * REAL), atual: String(40 * REAL), reservado: '0' });
    // Nenhuma aprovação nova: a pessoa aprovou a semana, e o passo sai pelo ritmo.
    expect((await ownerQuery<{ n: string }>(`select count(*)::text as n from liame.approval where tenant_id = $1`, [e.tenantId]))[0]!.n).toBe('0');
    expect([verbasNaMeta(a.id), verbasNaMeta(b.id)]).toEqual([[], []]);

    await executar(e);
    expect([verbasNaMeta(a.id), verbasNaMeta(b.id)]).toEqual([['6600'], ['3600']]);
    // A volta seguinte fecha os passos e não pede de novo hoje.
    expect(await volta()).toEqual([]);
    expect(await passos(id)).toMatchObject([
      { resource_id: a.recurso, dia: HOJE, kind: 'ritmo', status: 'feito', target: String(66 * REAL), expected: String(60 * REAL), reason: null },
      { resource_id: b.recurso, dia: HOJE, kind: 'ritmo', status: 'feito', target: String(36 * REAL), expected: String(40 * REAL), reason: null },
    ]);
    expect(await pedidosDe(e)).toHaveLength(2);

    // O ritmo guardado, como a tela o lê: a situação, os 7 dias e cada campanha com a verba em que ficou e os passos.
    const detalhe = await guardado(e, id);
    expect(detalhe).toMatchObject({ id, brand_id: e.brandId, status: 'aprovado', source: 'loja', today: HOJE, week: { from: segundaDe(HOJE), to: diasDepois(segundaDe(HOJE), 6) }, unit: { id: e.loja, name: 'Loja do Ritmo' } });
    expect(detalhe).toMatchObject({ base_micros: 100 * REAL, base_week_micros: 700 * REAL, week_micros: 7 * 102 * REAL, ceiling_micros: null, stopped_at: null, stopped_by: null, out: [] });
    expect(detalhe.days.map((d) => [d.day, d.total_micros])).toEqual(Array.from({ length: 7 }, (_, i) => [diasDepois(segundaDe(HOJE), i), 102 * REAL]));
    expect(campanhasDo(detalhe)).toEqual([
      ['Combo sexta', 'no_ritmo', 66 * REAL, [[HOJE, 'ritmo', 'feito', 66 * REAL]]],
      ['Smash em dobro', 'no_ritmo', 36 * REAL, [[HOJE, 'ritmo', 'feito', 36 * REAL]]],
    ]);
    expect(detalhe.campaigns[0]!.steps[0]).toMatchObject({ expected_micros: 60 * REAL, reason: null, action_id: pedidos.find((p) => p.resource_id === a.recurso)!.id });
    // A janela dos anúncios (R7, parte 2; D-RG-104): o ritmo de antes dela não tem (ligados o dia todo); o pedido com a
    // janela a devolve como foi pedida, inclusive passando da meia-noite.
    expect(detalhe.ads_on ?? null).toBeNull();
    const comJanela = await ritmo(e, [{ recurso: a.recurso, nome: 'Combo sexta', base: 66, dias: todosOsDias(66) }], { inicio: diasDepois(segundaDe(HOJE), 7), status: 'pedido', horario: { de: '21:00', ate: '01:00' } });
    expect((await guardado(e, comJanela)).ads_on).toEqual({ from: '21:00', to: '01:00' });
    await ownerQuery(`delete from liame.budget_rhythm where id = $1`, [comJanela]);
    // A prévia da semana que vem cita o ritmo que está rodando nesta.
    const previa = RegionRhythmResponse.parse((await api.call('GET', `/v1/region/rhythm?brand_id=${e.brandId}&unit_id=${e.loja}`, { cookie: e.cookie })).body);
    expect([previa.running, previa.proposed]).toEqual([{ id, status: 'aprovado', week: { from: segundaDe(HOJE), to: diasDepois(segundaDe(HOJE), 6) }, action_id: null }, null]);

    // A Verba do mês: os passos do ritmo não entram na lista de mudanças (seriam dezenas por semana); ficam juntos, por
    // ritmo, com quantas mudanças de verba o Liame fez e em quantos objetos.
    const doMes = await api.call('GET', '/v1/budget/month', { cookie: e.cookie });
    expect(doMes.status, JSON.stringify(doMes.body)).toBe(200);
    const verbaDoMes = BudgetMonthResponse.parse(doMes.body);
    expect(verbaDoMes.changes).toEqual([]);
    expect(verbaDoMes.rhythms).toEqual([{ id, status: 'aprovado', week: { from: segundaDe(HOJE), to: diasDepois(segundaDe(HOJE), 6) }, action_id: null, steps: 2, objects: 2, check: null }]);
    // Com a conferência gravada (D-RG-75), a linha do ritmo traz a mais nova: ontem, com um aviso; hoje, a conta falhou e
    // a linha guardou os avisos de ontem (a rotina tenta de novo depois de uma hora).
    const ontem = diasDepois(HOJE, -1);
    const saiu = avisosParaGuardar([{ marca: e.brandId, conta: e.conta, campanha: null, aviso: { ritmo: id, acao: null, recurso: a.recurso, nome: 'Combo sexta', tipo: 'saiu', dia: ontem } }], ontem);
    const conferido = (dia: string, erro: string | null) =>
      ownerQuery(
        `insert into liame.budget_rhythm_check (id, tenant_id, rhythm_id, brand_id, checked_on, warnings, error) values (gen_random_uuid(), $1, $2, $3, $4::date, $5::jsonb, $6)`,
        [e.tenantId, id, e.brandId, dia, JSON.stringify(saiu), erro],
      );
    const conferenciaNaVerba = async () => BudgetMonthResponse.parse((await api.call('GET', '/v1/budget/month', { cookie: e.cookie })).body).rhythms?.map((r) => r.check);
    await conferido(ontem, null);
    expect(await conferenciaNaVerba()).toEqual([{ on: ontem, complete: true, warnings: ['ritmo_campanha_saiu'] }]);
    await conferido(HOJE, 'falha de propósito');
    expect(await conferenciaNaVerba()).toEqual([{ on: HOJE, complete: false, warnings: ['ritmo_campanha_saiu'] }]);
    await ownerQuery(`update liame.budget_rhythm_check set warnings = '[]'::jsonb, error = null where rhythm_id = $1 and checked_on = $2::date`, [id, HOJE]);
    expect(await conferenciaNaVerba()).toEqual([{ on: HOJE, complete: true, warnings: [] }]);
    await ownerQuery(`delete from liame.budget_rhythm_check where rhythm_id = $1`, [id]);

    // Uma pessoa não pede o passo direto: ele só sai pelo ritmo aprovado.
    const direto = await api.call('POST', '/v1/actions', {
      cookie: e.cookie,
      body: { tool: 'orcamento_do_ritmo', provider: 'meta_ads', account_id: e.conta, resource_id: a.recurso, params: { daily_budget_micros: 70 * REAL, expected_micros: 66 * REAL } },
    });
    expect([direto.status, direto.body.code], JSON.stringify(direto.body)).toEqual([422, 'acao-so-pelo-automatico']);

    // A conferência do gasto compara a semana com "a verba de antes e a de depois" de UMA mudança; o passo do ritmo muda
    // a verba todo dia, então ele não é conferido por ali (senão avisaria de gasto acima sem ter havido). A leitura do
    // dia seguinte chega: nada do ritmo é conferido.
    await ownerQuery(`update liame.action_request set updated_at = now() - interval '1 day' where tenant_id = $1`, [e.tenantId]);
    await ownerQuery(
      `insert into liame.sync_state (connected_account_id, dataset, tenant_id, expected_every_minutes, last_success_at) values ($1, 'metricas', $2, 1440, now())
       on conflict (connected_account_id, dataset) do update set last_success_at = excluded.last_success_at`,
      [e.conta, e.tenantId],
    );
    await ownerQuery(`update liame.campaign set last_seen_at = now() where connected_account_id = $1`, [e.conta]);
    const conferencia = new ConferenciaDoGasto(database);
    expect(await conferencia.executarLote(100, { tenantIds: [e.tenantId] })).toEqual([]);
    // A prova de que a conta e os objetos estavam prontos para a conferência: a mesma mudança, se fosse a de verba comum,
    // seria conferida.
    const deB = (await pedidosDe(e)).find((p) => p.resource_id === b.recurso)!;
    await ownerQuery(`update liame.action_request set tool = 'orcamento_ajustar' where id = $1`, [deB.id]);
    expect(await conferencia.executarLote(100, { tenantIds: [e.tenantId] })).toMatchObject([{ contaId: e.conta, conferidas: 1 }]);
    expect(await ownerQuery(`select action_request_id from liame.action_spend_check where tenant_id = $1`, [e.tenantId])).toEqual([{ action_request_id: deB.id }]);
  }, 120_000);

  it('o portão: fora do aprovado, do dia ou da função, o passo não é pedido; o que o ritmo não liga segue como sempre', async () => {
    const e = await cenario('Brasa Portão Do Ritmo');
    const a = await objetoLido(meta, e, 'campanha', { name: 'Combo sexta', daily_budget: '6000' });
    const id = await ritmo(e, [{ recurso: a.recurso, nome: 'Combo sexta', base: 60, dias: todosOsDias(63) }]);
    const actions = api.app.get(ActionService);
    const passo = async (dia: string, valor: number) => {
      await ownerQuery(`delete from liame.budget_rhythm_step where rhythm_id = $1`, [id]);
      await ownerQuery(
        `insert into liame.budget_rhythm_step (id, tenant_id, rhythm_id, day, resource_id, kind, target_micros, expected_micros, status) values (gen_random_uuid(), $1, $2, $3::date, $4, 'ritmo', $5, $6, 'pedido')`,
        [e.tenantId, id, dia, a.recurso, valor * REAL, 60 * REAL],
      );
      return naTransacaoDaEmpresa(database, { tenantId: e.tenantId, userId: null }, () =>
        actions.ajustarPeloRitmo(
          { tenantId: e.tenantId, agentKey: GESTOR_DE_TRAFEGO, agentLabel: 'Gestor de tráfego', emNomeDe: e.userId },
          { tool: 'orcamento_do_ritmo', brand_id: e.brandId, provider: 'meta_ads', account_id: e.conta, resource_id: a.recurso, params: { daily_budget_micros: valor * REAL, expected_micros: 60 * REAL } },
          { ritmo: id, dia, tipo: 'ritmo' },
        ),
      );
    };
    // Acima do que a pessoa aprovou para o dia (R$ 63,00).
    await expect(passo(HOJE, 66)).rejects.toMatchObject({ code: 'ritmo-segurado', detail: expect.stringContaining('acima_do_aprovado') });
    // O passo de ontem não sai hoje.
    await expect(passo(diasDepois(HOJE, -1), 63)).rejects.toMatchObject({ code: 'ritmo-segurado', detail: expect.stringContaining('fora_do_dia') });
    // A função desligada, e o ritmo parado.
    await ligar('ritmo_da_semana', e.tenantId, false);
    await expect(passo(HOJE, 63)).rejects.toMatchObject({ code: 'ritmo-segurado', detail: expect.stringContaining('funcao_desligada') });
    await ligar('ritmo_da_semana', e.tenantId, true);
    await ownerQuery(`update liame.budget_rhythm set status = 'parado', stopped_at = now() where id = $1`, [id]);
    await expect(passo(HOJE, 63)).rejects.toMatchObject({ code: 'ritmo-segurado', detail: expect.stringContaining('ritmo_parado') });
    await ownerQuery(`update liame.budget_rhythm set status = 'aprovado', stopped_at = null where id = $1`, [id]);
    // O teto por campanha escrito na forma antiga (só para `orcamento.aumentar`) não casa com a ação do passo no motor
    // da política: quem segura é o portão.
    expect((await politica(e, [{ type: 'max_value', action: 'orcamento.aumentar', max_micros: 62 * REAL }])).status).toBe(201);
    await expect(passo(HOJE, 63)).rejects.toMatchObject({ code: 'ritmo-segurado', detail: expect.stringContaining('acima_do_teto_por_campanha') });
    expect((await politica(e, [{ type: 'max_value', action: 'orcamento.*', max_micros: 150 * REAL }])).status).toBe(201);
    // Dentro do aprovado, entra.
    expect(await passo(HOJE, 63)).toMatch(/^[0-9a-f-]{36}$/);
    expect(await pedidosDe(e)).toMatchObject([{ tool: 'orcamento_do_ritmo', status: 'aprovada', action: 'orcamento.ritmo_aumentar' }]);
    // Mas este pedido não ficou ligado ao passo (o executor acha o passo pelo pedido; a rotina grava os dois juntos):
    // o executor não o deixa sair. Fecha, não fura.
    await executar(e);
    expect(await pedidosDe(e)).toMatchObject([{ tool: 'orcamento_do_ritmo', status: 'falhou', status_reason: 'ritmo da semana: passo_desconhecido' }]);
    expect(verbasNaMeta(a.id)).toEqual([]);

    // O que o ritmo NÃO liga (D-A7-11): com a função do ritmo ligada, o pedido de verba comum do funcionário de IA segue
    // como sempre. Sem o modo Aprovação definido para ele, o Action Service recusa.
    await ligar('modo_aprovacao', e.tenantId, true);
    const r = await campanhaComRecomendacao(meta, e, 'orcamento_aumentar', { dia: HOJE, nome: 'Verba comum' });
    const comum = () =>
      naTransacaoDaEmpresa(database, { tenantId: e.tenantId, userId: null }, () =>
        actions.pedirPeloFuncionario(
          { tenantId: e.tenantId, agentKey: GESTOR_DE_TRAFEGO, agentLabel: 'Gestor de tráfego', emNomeDe: e.userId },
          { tool: 'orcamento_ajustar', provider: 'meta_ads', account_id: e.conta, resource_id: r.recurso, params: { daily_budget_micros: 33 * REAL }, recommendation_id: r.recomendacao },
        ),
      );
    await expect(comum()).rejects.toMatchObject({ code: 'modo-nao-e-aprovacao' });
    expect((await pedidosDe(e)).filter((p) => p.tool === 'orcamento_ajustar')).toEqual([]);
  }, 120_000);

  it('a campanha mexida por fora (a verba ou a pausa) sai do ritmo e fica como a pessoa deixou', async () => {
    const e = await cenario('Brasa Mexida Por Fora');
    // Na Meta, alguém pôs R$ 70,00 onde o Liame esperava R$ 60,00; e pausou a outra.
    const mudada = await objetoLido(meta, e, 'campanha', { name: 'Verba mudada', daily_budget: '7000' });
    const pausada = await objetoLido(meta, e, 'campanha', { name: 'Pausada', daily_budget: '4000', status: 'PAUSED', effective_status: 'PAUSED' });
    const id = await ritmo(e, [
      { recurso: mudada.recurso, nome: 'Verba mudada', base: 60, dias: todosOsDias(66) },
      { recurso: pausada.recurso, nome: 'Pausada', base: 40, dias: todosOsDias(44) },
    ]);
    const rotina = novaRotina();
    const volta = () => rotina.executarPassos(20, { tenantIds: [e.tenantId] }, new Date());
    expect(resumo(await volta())).toEqual([
      [mudada.recurso, 'fora'],
      [pausada.recurso, 'fora'],
    ]);
    expect(await passos(id)).toMatchObject([
      { resource_id: mudada.recurso, status: 'fora', reason: 'a campanha não está como o Liame deixou', action_id: null },
      { resource_id: pausada.recurso, status: 'fora', reason: 'a campanha não está como o Liame deixou', action_id: null },
    ]);
    // Nenhum pedido, nenhuma escrita, e a volta seguinte não mexe mais nelas.
    expect(await pedidosDe(e)).toEqual([]);
    expect(await volta()).toEqual([]);
    expect([verbasNaMeta(mudada.id), verbasNaMeta(pausada.id)]).toEqual([[], []]);
    // Na tela: as duas fora do ritmo, com a verba de antes como a que o Liame deixou (ele não chegou a mexer).
    expect(campanhasDo(await guardado(e, id))).toEqual([
      ['Verba mudada', 'fora', 60 * REAL, [[HOJE, 'ritmo', 'fora', 66 * REAL]]],
      ['Pausada', 'fora', 40 * REAL, [[HOJE, 'ritmo', 'fora', 44 * REAL]]],
    ]);
  }, 120_000);

  it('parar o ritmo: sem o código do app; o passo na fila não sai, e a verba que já subiu volta à de antes', async () => {
    // (1) Parado com o passo ainda na fila: a Meta não é tocada.
    const e = await cenario('Brasa Ritmo Parado Na Fila');
    const a = await objetoLido(meta, e, 'campanha', { name: 'Combo sexta', daily_budget: '6000' });
    const id = await ritmo(e, [{ recurso: a.recurso, nome: 'Combo sexta', base: 60, dias: todosOsDias(66) }]);
    const rotina = novaRotina();
    const volta = (agora = new Date()) => rotina.executarPassos(20, { tenantIds: [e.tenantId] }, agora);
    expect(resumo(await volta())).toEqual([[a.recurso, 'pedido']]);
    const parar = await api.call('POST', `/v1/region/rhythm/${id}/stop`, { cookie: e.cookie });
    expect(parar.status, JSON.stringify(parar.body)).toBe(200);
    expect(RegionRhythmStopResponse.parse(parar.body)).toMatchObject({ id, status: 'parado', week: { from: segundaDe(HOJE) } });
    expect(await ownerQuery(`select status, stopped_by from liame.budget_rhythm where id = $1`, [id])).toEqual([{ status: 'parado', stopped_by: e.userId }]);
    const [auditoria] = await ownerQuery<{ action: string; after: unknown }>(`select action, "after" from liame.audit_event where resource_id = $1 order by chain_seq desc limit 1`, [id]);
    expect(auditoria).toMatchObject({ action: 'ritmo.parar', after: { status: 'parado' } });
    await executar(e);
    expect(verbasNaMeta(a.id)).toEqual([]);
    expect(await pedidosDe(e)).toMatchObject([{ status: 'falhou', status_reason: 'ritmo da semana: ritmo_parado' }]);
    // A volta seguinte fecha o passo como bloqueado; a verba nunca saiu da de antes, então não há o que devolver.
    expect(resumo(await volta())).toEqual([[a.recurso, 'igual']]);
    expect(await passos(id)).toMatchObject([
      { kind: 'ritmo', status: 'bloqueado', reason: 'ritmo da semana: ritmo_parado' },
      { kind: 'volta', status: 'igual', target: String(60 * REAL) },
    ]);
    expect(await volta()).toEqual([]);
    // Parar de novo, o ritmo que ainda espera a aprovação e o de outra empresa.
    expect([(await api.call('POST', `/v1/region/rhythm/${id}/stop`, { cookie: e.cookie })).body.code]).toEqual(['ritmo-nao-esta-rodando']);
    const pedido = await ritmo(e, [{ recurso: a.recurso, nome: 'Combo sexta', base: 60, dias: todosOsDias(66) }], { status: 'pedido', inicio: diasDepois(segundaDe(HOJE), 7) });
    const aindaPedido = await api.call('POST', `/v1/region/rhythm/${pedido}/stop`, { cookie: e.cookie });
    expect([aindaPedido.status, aindaPedido.body.code]).toEqual([409, 'ritmo-nao-esta-rodando']);

    // (2) Parado depois de a verba subir: o passo de volta devolve a de antes (R$ 44,00 → R$ 40,00 cabe nos 10%).
    const o = await cenario('Brasa Ritmo Parado Depois');
    const b = await objetoLido(meta, o, 'campanha', { name: 'Smash em dobro', daily_budget: '4000' });
    const doOutro = await ritmo(o, [{ recurso: b.recurso, nome: 'Smash em dobro', base: 40, dias: todosOsDias(44) }]);
    const outra = novaRotina();
    const voltaDoOutro = (agora = new Date()) => outra.executarPassos(20, { tenantIds: [o.tenantId] }, agora);
    // O ritmo de outra empresa não se para daqui, nem se lê.
    expect((await api.call('POST', `/v1/region/rhythm/${doOutro}/stop`, { cookie: e.cookie })).status).toBe(404);
    expect((await api.call('GET', `/v1/region/rhythms/${doOutro}`, { cookie: e.cookie })).status).toBe(404);
    expect(resumo(await voltaDoOutro())).toEqual([[b.recurso, 'pedido']]);
    await executar(o);
    expect(await voltaDoOutro()).toEqual([]);
    expect((await api.call('POST', `/v1/region/rhythm/${doOutro}/stop`, { cookie: o.cookie })).status).toBe(200);
    expect(resumo(await voltaDoOutro())).toEqual([[b.recurso, 'pedido']]);
    expect((await pedidosDe(o)).at(-1)).toMatchObject({ tool: 'orcamento_do_ritmo', action: 'orcamento.ritmo_reduzir', status: 'aprovada', value: String(40 * REAL), atual: String(44 * REAL) });
    await executar(o);
    expect(verbasNaMeta(b.id)).toEqual(['4400', '4000']);
    expect(await voltaDoOutro()).toEqual([]);
    expect(await passos(doOutro)).toMatchObject([
      { kind: 'ritmo', status: 'feito', target: String(44 * REAL), expected: String(40 * REAL) },
      { kind: 'volta', status: 'feito', target: String(40 * REAL), expected: String(44 * REAL) },
    ]);
    // No dia seguinte a verba já é a de antes: a rotina só registra, e depois não olha mais o ritmo.
    const amanha = meioDiaDe(diasDepois(HOJE, 1));
    expect(resumo(await voltaDoOutro(amanha))).toEqual([[b.recurso, 'igual']]);
    expect(await voltaDoOutro(meioDiaDe(diasDepois(HOJE, 2)))).toEqual([]);
  }, 180_000);

  it('o fim da semana: a verba volta à de antes em até 10% por dia, e o ritmo se encerra quando todas voltaram', async () => {
    const e = await cenario('Brasa Fim Da Semana');
    // A semana passada: o domingo terminou em R$ 72,00 numa (a de antes era R$ 60,00) e na de antes na outra.
    const a = await objetoLido(meta, e, 'campanha', { name: 'Combo sexta', daily_budget: '7200' });
    const b = await objetoLido(meta, e, 'campanha', { name: 'Smash em dobro', daily_budget: '4000' });
    const passada = diasDepois(segundaDe(HOJE), -7);
    const id = await ritmo(
      e,
      [
        { recurso: a.recurso, nome: 'Combo sexta', base: 60, dias: todosOsDias(72) },
        { recurso: b.recurso, nome: 'Smash em dobro', base: 40, dias: todosOsDias(40) },
      ],
      { inicio: passada },
    );
    await ownerQuery(
      `insert into liame.budget_rhythm_step (id, tenant_id, rhythm_id, day, resource_id, kind, target_micros, expected_micros, status) values (gen_random_uuid(), $1, $2, $3::date, $4, 'ritmo', $5, $6, 'feito')`,
      [e.tenantId, id, diasDepois(passada, 6), a.recurso, 72 * REAL, 66 * REAL],
    );
    const rotina = novaRotina();
    const volta = (agora = new Date()) => rotina.executarPassos(20, { tenantIds: [e.tenantId] }, agora);

    // Hoje: R$ 72,00 → R$ 64,80 (10% por mudança); a outra já está na de antes.
    expect(resumo(await volta())).toEqual([
      [a.recurso, 'pedido'],
      [b.recurso, 'igual'],
    ]);
    expect((await pedidosDe(e)).at(-1)).toMatchObject({ action: 'orcamento.ritmo_reduzir', value: String(64.8 * REAL), atual: String(72 * REAL), status: 'aprovada' });
    await executar(e);
    expect(verbasNaMeta(a.id)).toEqual(['6480']);
    expect((await ownerQuery(`select status from liame.budget_rhythm where id = $1`, [id]))[0]).toEqual({ status: 'aprovado' });

    // Amanhã: R$ 64,80 → R$ 60,00 (cabe nos 10%). O executor confere o dia com o relógio de verdade, então aqui o passo
    // só é provado até o pedido; o teste o dá por feito.
    const amanha = meioDiaDe(diasDepois(HOJE, 1));
    expect(resumo(await volta(amanha))).toEqual([[a.recurso, 'pedido']]);
    const deAmanha = (await passos(id)).at(-1)!;
    expect(deAmanha).toMatchObject({ dia: diasDepois(HOJE, 1), kind: 'volta', status: 'pedido', target: String(60 * REAL), expected: String(64.8 * REAL) });
    await ownerQuery(`update liame.budget_rhythm_step set status = 'feito' where rhythm_id = $1 and day = $2::date`, [id, diasDepois(HOJE, 1)]);

    // Depois de amanhã: todas voltaram, e o ritmo se encerra.
    const depois = meioDiaDe(diasDepois(HOJE, 2));
    expect(resumo(await volta(depois))).toEqual([
      [a.recurso, 'igual'],
      [null, 'encerrado'],
    ]);
    expect((await ownerQuery(`select status, version from liame.budget_rhythm where id = $1`, [id]))[0]).toEqual({ status: 'encerrado', version: 2 });
    expect(await volta(depois)).toEqual([]);
    // Na tela: encerrado, as duas de volta à verba de antes.
    const encerrado = await guardado(e, id);
    expect([encerrado.status, encerrado.campaigns.map((c) => [c.state, c.left_micros])]).toEqual(['encerrado', [['voltou', 60 * REAL], ['voltou', 40 * REAL]]]);
  }, 120_000);

  it('parar com a verba mais de 10% longe da de antes: a volta leva dois dias', async () => {
    const e = await cenario('Brasa Ritmo Parado Longe');
    // O ritmo já levou a verba a R$ 48,00; a de antes é R$ 40,00 (20% acima).
    const a = await objetoLido(meta, e, 'campanha', { name: 'Combo sexta', daily_budget: '4800' });
    const id = await ritmo(e, [{ recurso: a.recurso, nome: 'Combo sexta', base: 40, dias: todosOsDias(48) }]);
    await passoFeito(e, id, segundaDe(HOJE), a.recurso, 48, 44);
    const rotina = novaRotina();
    const volta = (agora = new Date()) => rotina.executarPassos(20, { tenantIds: [e.tenantId] }, agora);
    expect((await api.call('POST', `/v1/region/rhythm/${id}/stop`, { cookie: e.cookie })).status).toBe(200);
    // Hoje: R$ 48,00 → R$ 43,20 (os 10% da política valem para a volta).
    expect(resumo(await volta())).toEqual([[a.recurso, 'pedido']]);
    expect((await pedidosDe(e)).at(-1)).toMatchObject({ action: 'orcamento.ritmo_reduzir', status: 'aprovada', value: String(43.2 * REAL), atual: String(48 * REAL) });
    await executar(e);
    expect(verbasNaMeta(a.id)).toEqual(['4320']);
    expect(await volta()).toEqual([]);
    // Na tela: parado, por quem, e a campanha ainda voltando (em R$ 43,20; a de antes é R$ 40,00).
    const parado = await guardado(e, id);
    expect(parado).toMatchObject({ status: 'parado', stopped_by: { id: e.userId } });
    expect(parado.stopped_at).not.toBeNull();
    expect(parado.campaigns.map((c) => [c.state, c.left_micros, c.base_micros])).toEqual([['voltando', 43.2 * REAL, 40 * REAL]]);
    // Amanhã: R$ 43,20 → R$ 40,00, a de antes.
    expect(resumo(await volta(meioDiaDe(diasDepois(HOJE, 1))))).toEqual([[a.recurso, 'pedido']]);
    expect((await passos(id)).at(-1)).toMatchObject({ dia: diasDepois(HOJE, 1), kind: 'volta', status: 'pedido', target: String(40 * REAL), expected: String(43.2 * REAL) });
  }, 120_000);

  it('o limite da empresa que não deixa a verba subir tira a campanha do ritmo; a volta é tentada todo dia até sair', async () => {
    const e = await cenario('Brasa Limite Do Mês');
    // Uma na verba de antes, subindo; uma abaixo da de antes (R$ 54,00 de ontem; a de antes é R$ 60,00), subindo; e uma que desce.
    const sobe = await objetoLido(meta, e, 'campanha', { name: 'Sobe', daily_budget: '6000' });
    const abaixo = await objetoLido(meta, e, 'campanha', { name: 'Abaixo', daily_budget: '5400' });
    const desce = await objetoLido(meta, e, 'campanha', { name: 'Desce', daily_budget: '4000' });
    const id = await ritmo(e, [
      { recurso: sobe.recurso, nome: 'Sobe', base: 60, dias: todosOsDias(66) },
      { recurso: abaixo.recurso, nome: 'Abaixo', base: 60, dias: todosOsDias(57) },
      { recurso: desce.recurso, nome: 'Desce', base: 40, dias: todosOsDias(36) },
    ]);
    await passoFeito(e, id, diasDepois(HOJE, -1), abaixo.recurso, 54, 60);
    // O teto do mês apertado: nenhum aumento cabe.
    expect((await tetoDoMes(e, 1)).status).toBe(204);
    const rotina = novaRotina();
    const volta = (agora = new Date()) => rotina.executarPassos(20, { tenantIds: [e.tenantId] }, agora);

    // Hoje: as duas que subiriam saem do ritmo. A que está na verba de antes não tem o que devolver; a que está abaixo
    // tenta voltar (subir), e a volta também não cabe. A que desce segue no ritmo.
    expect(resumo(await volta())).toEqual([
      [sobe.recurso, 'bloqueado'],
      [sobe.recurso, 'igual'],
      [abaixo.recurso, 'bloqueado'],
      [abaixo.recurso, 'bloqueado'],
      [desce.recurso, 'pedido'],
    ]);
    const deHoje = (await passos(id)).filter((p) => p.dia === HOJE);
    expect(deHoje.filter((p) => p.resource_id === sobe.recurso)).toMatchObject([
      { kind: 'ritmo', status: 'bloqueado', reason: expect.stringMatching(/^orcamento-insuficiente: /) },
      { kind: 'volta', status: 'igual', reason: 'saiu do ritmo: a verba já é a de antes' },
    ]);
    expect(deHoje.filter((p) => p.resource_id === abaixo.recurso)).toMatchObject([
      { kind: 'ritmo', status: 'bloqueado', target: String(57 * REAL), expected: String(54 * REAL) },
      { kind: 'volta', status: 'bloqueado', target: String(59.4 * REAL), expected: String(54 * REAL), reason: expect.stringMatching(/^orcamento-insuficiente: /) },
    ]);
    await executar(e);
    expect([verbasNaMeta(sobe.id), verbasNaMeta(abaixo.id), verbasNaMeta(desce.id)]).toEqual([[], [], ['3600']]);
    expect(await volta()).toEqual([]);

    // Os dois dias seguintes. O caso roda em qualquer dia da semana: no sábado e no domingo, amanhã ou depois de amanhã
    // já são de outra semana, o ritmo acabou e a que desce também volta à verba de antes (assunto de outro caso). Por
    // isso a lista inteira só é conferida com o dia ainda dentro da semana do ritmo; o assunto deste caso (a volta da que
    // ficou abaixo, tentada todo dia até sair) é conferido sempre.
    const fimDaSemana = diasDepois(segundaDe(HOJE), 6);
    const daAbaixo = (lista: ReturnType<typeof resumo>) => lista.filter(([recurso]) => recurso === abaixo.recurso);
    // Amanhã: a que ficou abaixo tenta a volta de novo (e o mês ainda não deixa); a que saiu na verba de antes não volta
    // ao ritmo; a que desce já está na verba do dia.
    const amanha = diasDepois(HOJE, 1);
    const deAmanha = resumo(await volta(meioDiaDe(amanha)));
    if (amanha <= fimDaSemana) {
      expect(deAmanha).toEqual([
        [abaixo.recurso, 'bloqueado'],
        [desce.recurso, 'igual'],
      ]);
    }
    expect(daAbaixo(deAmanha).at(-1)).toEqual([abaixo.recurso, 'bloqueado']);
    // Depois de amanhã, com o mês folgado: a volta sai (R$ 54,00 → R$ 59,40).
    expect((await tetoDoMes(e, 1_000_000)).status).toBe(204);
    const depois = diasDepois(HOJE, 2);
    const deDepois = resumo(await volta(meioDiaDe(depois)));
    if (depois <= fimDaSemana) {
      expect(deDepois).toEqual([
        [abaixo.recurso, 'pedido'],
        [desce.recurso, 'igual'],
      ]);
    }
    expect(daAbaixo(deDepois).at(-1)).toEqual([abaixo.recurso, 'pedido']);
    expect((await passos(id)).filter((p) => p.resource_id === abaixo.recurso).at(-1)).toMatchObject({ kind: 'volta', status: 'pedido', target: String(59.4 * REAL), expected: String(54 * REAL) });
  }, 120_000);

  it('o pedido de ontem que ficou na fila não gasta a tentativa de hoje: o executor o encerra pelo dia, e o de hoje entra', async () => {
    const e = await cenario('Brasa Pedido De Ontem');
    // A semana passada terminou com a verba em R$ 72,00 (a de antes é R$ 60,00); o domingo dela pedia R$ 66,00.
    const a = await objetoLido(meta, e, 'campanha', { name: 'Combo sexta', daily_budget: '7200' });
    const passada = diasDepois(segundaDe(HOJE), -7);
    const id = await ritmo(e, [{ recurso: a.recurso, nome: 'Combo sexta', base: 60, dias: [72, 72, 72, 72, 72, 72, 66] }], { inicio: passada });
    await passoFeito(e, id, passada, a.recurso, 72, 66);
    const rotina = novaRotina();
    const volta = (agora = new Date()) => rotina.executarPassos(20, { tenantIds: [e.tenantId] }, agora);
    // Ontem a rotina pediu o passo (a verba do domingo, ou a volta), e o executor não chegou a rodar.
    expect(resumo(await volta(meioDiaDe(diasDepois(HOJE, -1))))).toEqual([[a.recurso, 'pedido']]);
    // Hoje, o pedido de ontem ainda está na fila para o mesmo objeto: o de hoje não entra, e nada fica guardado. Desde o
    // horário (R7, parte 2b), a rotina nem tenta: um pedido de cada vez em cada objeto (dois de ferramentas diferentes
    // não se barram pela fila, e o segundo encontraria a campanha mudada pelo primeiro).
    expect(resumo(await volta())).toEqual([]);
    expect((await passos(id)).filter((p) => p.dia === HOJE)).toEqual([]);
    // O executor encerra o de ontem pelo dia (o portão), sem tocar a Meta.
    await executar(e);
    expect(verbasNaMeta(a.id)).toEqual([]);
    expect(await pedidosDe(e)).toMatchObject([{ status: 'falhou', status_reason: 'ritmo da semana: fora_do_dia' }]);
    // A volta seguinte fecha o de ontem como bloqueado e pede o de hoje: R$ 72,00 → R$ 64,80.
    expect(resumo(await volta())).toEqual([[a.recurso, 'pedido']]);
    await executar(e);
    expect(verbasNaMeta(a.id)).toEqual(['6480']);
    expect(await volta()).toEqual([]);
    expect((await passos(id)).filter((p) => p.dia >= diasDepois(HOJE, -1))).toMatchObject([
      { dia: diasDepois(HOJE, -1), status: 'bloqueado', reason: 'ritmo da semana: fora_do_dia' },
      { dia: HOJE, kind: 'volta', status: 'feito', target: String(64.8 * REAL), expected: String(72 * REAL) },
    ]);
  }, 120_000);

  it('a Verba do mês e o relatório: a mudança de uma pessoa trocada por um passo do ritmo diz que foi o ritmo; o relatório conta semanas, não linhas', async () => {
    const e = await cenario('Brasa Verba Com Ritmo');
    const a = await objetoLido(meta, e, 'campanha', { name: 'Combo sexta', daily_budget: '6000' });
    // Uma pessoa muda a verba de R$ 60,00 para R$ 63,00, com o código do app.
    const p = await api.call('POST', '/v1/actions', { cookie: e.cookie, body: { tool: 'orcamento_ajustar', provider: 'meta_ads', account_id: e.conta, resource_id: a.recurso, params: { daily_budget_micros: 63 * REAL } } });
    expect([p.status, p.body.status], JSON.stringify(p.body)).toEqual([201, 'aguardando_aprovacao']);
    await ownerQuery(`update liame.app_user set totp_last_step = null where id = $1`, [e.userId]);
    await ownerQuery(`delete from liame.rate_limit where key = $1`, [`segundo-fator:${e.userId}`]);
    const aprovada = await api.call('POST', `/v1/actions/${p.body.id}/approve`, { cookie: e.cookie, body: { plan_hash: p.body.plan_hash, code: totpCode(e.secret, currentStep()) } });
    expect(aprovada.status, JSON.stringify(aprovada.body)).toBe(200);
    await executar(e);
    expect(verbasNaMeta(a.id)).toEqual(['6300']);
    // Depois, o ritmo (a verba de antes é a que a pessoa deixou) sobe para R$ 66,00.
    const id = await ritmo(e, [{ recurso: a.recurso, nome: 'Combo sexta', base: 63, dias: todosOsDias(66) }]);
    const rotina = novaRotina();
    const volta = () => rotina.executarPassos(20, { tenantIds: [e.tenantId] }, new Date());
    expect(resumo(await volta())).toEqual([[a.recurso, 'pedido']]);
    await executar(e);
    expect(await volta()).toEqual([]);
    expect(verbasNaMeta(a.id)).toEqual(['6300', '6600']);
    const doPasso = (await pedidosDe(e)).find((x) => x.tool === 'orcamento_do_ritmo')!;
    // Outro ritmo da mesma semana, parado, com um passo feito: duas linhas de ritmo, uma semana só.
    const b = await objetoLido(meta, e, 'campanha', { name: 'Smash em dobro', daily_budget: '4400' });
    const parado = await ritmo(e, [{ recurso: b.recurso, nome: 'Smash em dobro', base: 40, dias: todosOsDias(44) }], { status: 'parado' });
    await passoFeito(e, parado, HOJE, b.recurso, 44, 40);

    const doMes = BudgetMonthResponse.parse((await api.call('GET', '/v1/budget/month', { cookie: e.cookie })).body);
    // A lista traz só a mudança da pessoa, e diz que quem mudou depois foi o ritmo (o passo não está na lista).
    expect(doMes.changes.map((m) => [m.tool, m.action, m.superseded_by])).toEqual([['orcamento_ajustar', 'orcamento.aumentar', { action_id: doPasso.id, executed_at: expect.any(String), rhythm: true }]]);
    expect(doMes.rhythms?.map((r) => [r.id, r.status, r.steps, r.objects]).sort()).toEqual(
      [
        [id, 'aprovado', 1, 1],
        [parado, 'parado', 1, 1],
      ].sort(),
    );
    // O relatório do mês fechado: uma semana (as duas linhas são da mesma) e dois passos; a contagem de mudanças é só a da pessoa.
    const [ano, mes] = [Number(HOJE.slice(0, 4)), Number(HOJE.slice(5, 7))];
    const fim = new Date(Date.UTC(ano, mes, 0)).toISOString().slice(0, 10);
    const fechado = await naTransacaoDaEmpresa(database, { tenantId: e.tenantId, userId: null }, () => api.app.get(BudgetService).doMesFechado(e.tenantId, { from: `${HOJE.slice(0, 7)}-01`, to: fim }));
    expect(fechado.rhythm).toEqual({ weeks: 1, steps: 2 });
    expect(fechado.changes.map((m) => m.action)).toEqual(['orcamento.aumentar']);
  }, 120_000);

  it('a Atenção avisa: a campanha que saiu do ritmo, a que não voltou à verba de antes e a que gastou mais do que o ritmo permite', async () => {
    const e = await cenario('Brasa Avisos Do Ritmo');
    // A Atenção lê a conferência gravada pela rotina (D-RG-75): antes de cada leitura, a leitura de hoje da conta (que a
    // rotina espera, e que traz o gasto e a verba) e a volta da rotina, que refaz a linha do dia quando uma entrada mudou.
    const conferencia = new ConferenciaDoRitmo(database);
    const lerAvisos = async () => {
      await ownerQuery(
        `insert into liame.sync_state (connected_account_id, dataset, tenant_id, expected_every_minutes, last_success_at) values ($1, 'metricas', $2, 1440, now())
         on conflict (connected_account_id, dataset) do update set last_success_at = now()`,
        [e.conta, e.tenantId],
      );
      await conferencia.executarLote(50, { tenantIds: [e.tenantId] });
      const r = await api.call('GET', `/v1/results/attention?brand_id=${e.brandId}`, { cookie: e.cookie });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      return ClosedLoopAttentionResponse.parse(r.body).items.filter((i) => i.kind.startsWith('ritmo_'));
    };
    // Sem ritmo nenhum, nenhum aviso.
    expect(await lerAvisos()).toEqual([]);

    const gastou = await objetoLido(meta, e, 'campanha', { name: 'Gastou demais', daily_budget: '10000' });
    const parada = await objetoLido(meta, e, 'campanha', { name: 'Não voltou', daily_budget: '9000' });
    const mexida = await objetoLido(meta, e, 'campanha', { name: 'Mexida por fora', daily_budget: '7000' });
    const linhaDe = async (externo: string) => (await ownerQuery<{ id: string }>(`select id from liame.campaign where connected_account_id = $1 and external_id = $2`, [e.conta, externo]))[0]!.id;
    /** A verba da campanha como a leitura de hoje a mostra. */
    const verbaLida = (externo: string, reais: number) =>
      ownerQuery(`update liame.campaign set daily_budget_micros = $3, last_seen_at = now() where connected_account_id = $1 and external_id = $2`, [e.conta, externo, reais * REAL]);
    // A semana passada: uma campanha subiu no sábado e voltou no domingo (está na verba de antes); a outra desceu no
    // sábado e ficou lá (nenhum passo desde então). O dia de hoje não muda o resultado: o domingo passado está sempre
    // nos 7 dias conferidos, e o sábado passado nunca é ontem.
    const passada = diasDepois(segundaDe(HOJE), -7);
    const [sabado, domingo] = [diasDepois(passada, 5), diasDepois(passada, 6)];
    const antiga = await ritmo(
      e,
      [
        { recurso: gastou.recurso, nome: 'Gastou demais', base: 100, dias: todosOsDias(100) },
        { recurso: parada.recurso, nome: 'Não voltou', base: 100, dias: todosOsDias(100) },
      ],
      { inicio: passada },
    );
    await passoFeito(e, antiga, sabado, gastou.recurso, 110, 100);
    await passoFeito(e, antiga, domingo, gastou.recurso, 100, 110);
    await passoFeito(e, antiga, sabado, parada.recurso, 90, 100);
    await verbaLida(gastou.id, 100);
    await verbaLida(parada.id, 90);
    // O pedido do ritmo em Aprovações (um pedido qualquer da empresa serve de alvo para a ligação).
    const pedido = await api.call('POST', '/v1/actions', { cookie: e.cookie, body: { tool: 'campanha_pausar', provider: 'meta_ads', account_id: e.conta, resource_id: mexida.recurso, params: {} } });
    expect(pedido.status, JSON.stringify(pedido.body)).toBe(201);
    const pedidoDoRitmo = (pedido.body as { id: string }).id;
    await ownerQuery(`update liame.budget_rhythm set action_id = $2 where id = $1`, [antiga, pedidoDoRitmo]);
    // Esta semana: alguém mexeu por fora na terceira, hoje.
    const atual = await ritmo(e, [{ recurso: mexida.recurso, nome: 'Mexida por fora', base: 60, dias: todosOsDias(66) }]);
    await ownerQuery(
      `insert into liame.budget_rhythm_step (id, tenant_id, rhythm_id, day, resource_id, kind, target_micros, expected_micros, status, reason)
       values (gen_random_uuid(), $1, $2, $3::date, $4, 'ritmo', $5, $6, 'fora', 'a campanha não está como o Liame deixou')`,
      [e.tenantId, atual, HOJE, mexida.recurso, 66 * REAL, 60 * REAL],
    );
    // O gasto lido da Meta: no domingo passado (o último dia em que o ritmo conduziu a campanha), a primeira gastou
    // R$ 5.000,00, e os 7 dias dela iriam a pouco mais de R$ 700,00.
    const [conjunto, anuncio] = [randomUUID(), randomUUID()];
    await ownerQuery(
      `insert into liame.ad_group (id, tenant_id, connected_account_id, campaign_id, provider, external_id, name, status) values ($1, $2, $3, $4, 'meta_ads', $5, 'Conjunto', 'ativa')`,
      [conjunto, e.tenantId, e.conta, await linhaDe(gastou.id), `7${randomInt(1_000_000, 9_999_999)}`],
    );
    const externoDoAnuncio = `8${randomInt(1_000_000, 9_999_999)}`;
    await ownerQuery(`insert into liame.ad (id, tenant_id, connected_account_id, ad_group_id, provider, external_id, name, status) values ($1, $2, $3, $4, 'meta_ads', $5, 'Anúncio', 'ativa')`, [
      anuncio,
      e.tenantId,
      e.conta,
      conjunto,
      externoDoAnuncio,
    ]);
    const gastoEm = (dia: string, reais: number) =>
      ownerQuery(
        `insert into liame.metric_latest (connected_account_id, level, external_entity_id, metric_date, metric_name, attribution_window, tenant_id, brand_id, provider, entity_id, metric_value, currency, timezone, observed_at, changed_at)
         values ($1, 'ad', $2, $3::date, 'spend', '', $4, $5, 'meta_ads', $6, $7, 'BRL', 'America/Sao_Paulo', now(), now())
         on conflict (connected_account_id, level, external_entity_id, metric_date, metric_name, attribution_window) do update set metric_value = excluded.metric_value`,
        [e.conta, externoDoAnuncio, dia, e.tenantId, e.brandId, anuncio, reais],
      );
    await gastoEm(domingo, 5000);

    const itens = await lerAvisos();
    const resumido = itens.map((i) => ({ kind: i.kind, severity: i.severity, title: i.title, campaign_id: i.campaign_id, provider: i.provider, conta: i.connected_account_id, brand_id: i.brand_id, rhythm: i.rhythm }));
    const comum = { provider: 'meta_ads', conta: e.conta, brand_id: e.brandId };
    expect(resumido).toEqual([
      {
        ...comum,
        kind: 'ritmo_gasto_acima',
        severity: 'atencao',
        title: 'A campanha "Gastou demais" gastou mais do que o ritmo da semana permite',
        campaign_id: await linhaDe(gastou.id),
        rhythm: { id: antiga, action_id: pedidoDoRitmo },
      },
      { ...comum, kind: 'ritmo_sem_volta', severity: 'atencao', title: 'A campanha "Não voltou" ainda não voltou à verba de antes do ritmo', campaign_id: await linhaDe(parada.id), rhythm: { id: antiga, action_id: pedidoDoRitmo } },
      { ...comum, kind: 'ritmo_campanha_saiu', severity: 'info', title: 'A campanha "Mexida por fora" saiu do ritmo da semana', campaign_id: await linhaDe(mexida.id), rhythm: { id: atual, action_id: null } },
    ]);
    const frase = (kind: string) => itens.find((i) => i.kind === kind)!.detail.replaceAll(String.fromCharCode(160), ' ');
    expect(frase('ritmo_gasto_acima')).toContain(`De ${diasDepois(domingo, -6).slice(8, 10)}/${diasDepois(domingo, -6).slice(5, 7)} a ${domingo.slice(8, 10)}/${domingo.slice(5, 7)}, ela gastou R$ 5.000,00`);
    expect(frase('ritmo_sem_volta')).toContain('ela está com R$ 90,00 por dia; antes do ritmo eram R$ 100,00');
    // Cada aviso diz de quando é a conferência que o achou (D-RG-75): a da rotina, hoje.
    for (const kind of ['ritmo_gasto_acima', 'ritmo_sem_volta', 'ritmo_campanha_saiu']) expect(frase(kind)).toMatch(new RegExp(` Conferido em ${HOJE.slice(8, 10)}/${HOJE.slice(5, 7)}\\.$`));

    // Quem não vê os pedidos recebe o aviso com o ritmo, sem o pedido dele; a rotina (sem leitor) nem recebe o ritmo.
    const peloServico = (leitor: { userId: string; podePedir: boolean; vePedidos: boolean } | null) =>
      naTransacaoDaEmpresa(database, { tenantId: e.tenantId, userId: null }, () => api.app.get(AtencaoCicloService).atencao(e.brandId, new Date(), leitor));
    const semPedidos = (await peloServico({ userId: e.userId, podePedir: false, vePedidos: false })).items.filter((i) => i.kind.startsWith('ritmo_'));
    expect(semPedidos.map((i) => [i.kind, i.rhythm])).toEqual([
      ['ritmo_gasto_acima', { id: antiga, action_id: null }],
      ['ritmo_sem_volta', { id: antiga, action_id: null }],
      ['ritmo_campanha_saiu', { id: atual, action_id: null }],
    ]);
    expect((await peloServico(null)).items.filter((i) => i.kind.startsWith('ritmo_')).map((i) => [i.kind, i.rhythm, i.brand_id])).toEqual([
      ['ritmo_gasto_acima', undefined, e.brandId],
      ['ritmo_sem_volta', undefined, e.brandId],
      ['ritmo_campanha_saiu', undefined, e.brandId],
    ]);

    // O gasto de depois do último passo do ritmo não é dele: a pessoa pode ter aumentado a verba. Só o de domingo conta.
    await gastoEm(domingo, 100);
    await gastoEm(diasDepois(HOJE, -1) === domingo ? domingo : diasDepois(HOJE, -1), diasDepois(HOJE, -1) === domingo ? 100 : 5000);
    expect((await lerAvisos()).map((i) => i.kind)).toEqual(['ritmo_sem_volta', 'ritmo_campanha_saiu']);
    // Alguém acertou à mão a verba da que não tinha voltado: a leitura de hoje mostra outra verba, e o aviso sai.
    await verbaLida(parada.id, 100);
    expect((await lerAvisos()).map((i) => i.kind)).toEqual(['ritmo_campanha_saiu']);
    // De volta à verba que o Liame deixou, o aviso volta; com a volta andando (um passo hoje), sai de novo.
    await verbaLida(parada.id, 90);
    expect((await lerAvisos()).map((i) => i.kind)).toEqual(['ritmo_sem_volta', 'ritmo_campanha_saiu']);
    await ownerQuery(
      `insert into liame.budget_rhythm_step (id, tenant_id, rhythm_id, day, resource_id, kind, target_micros, expected_micros, status) values (gen_random_uuid(), $1, $2, $3::date, $4, 'volta', $5, $6, 'feito')`,
      [e.tenantId, antiga, HOJE, parada.recurso, 99 * REAL, 90 * REAL],
    );
    expect((await lerAvisos()).map((i) => i.kind)).toEqual(['ritmo_campanha_saiu']);

    // A rotina (D-RG-75): sem entrada nova, nada a refazer, e a linha do dia fica como estava.
    const linhaDoDia = async () =>
      (await ownerQuery<{ computed_at: string; n: number }>(`select computed_at::text, jsonb_array_length(warnings)::int as n from liame.budget_rhythm_check where rhythm_id = $1`, [atual]))[0];
    const antes = await linhaDoDia();
    expect(await conferencia.executarLote(50, { tenantIds: [e.tenantId] })).toEqual([]);
    expect(await linhaDoDia()).toEqual(antes);
    // Sem a leitura de hoje da conta, a rotina espera (não confere com o gasto de ontem), e a Atenção segue com a gravada.
    await ownerQuery(`update liame.sync_state set last_success_at = now() - interval '1 day' where connected_account_id = $1 and dataset = 'metricas'`, [e.conta]);
    await ownerQuery(`update liame.budget_rhythm set updated_at = now() where id = $1`, [atual]);
    expect(await conferencia.executarLote(50, { tenantIds: [e.tenantId] })).toEqual([]);
    const r = await api.call('GET', `/v1/results/attention?brand_id=${e.brandId}`, { cookie: e.cookie });
    expect(ClosedLoopAttentionResponse.parse(r.body).items.filter((i) => i.kind.startsWith('ritmo_')).map((i) => i.kind)).toEqual(['ritmo_campanha_saiu']);
  }, 120_000);

  it('a conferência do ritmo (D-RG-75): a marca que falha não trava a fila nem cala o aviso, cada marca na sua transação', async () => {
    const [a, b] = [await cenario('Brasa Conferencia A'), await cenario('Brasa Conferencia B')];
    const ritmos = new Map<string, string>();
    for (const e of [a, b]) {
      const mexida = await objetoLido(meta, e, 'campanha', { name: 'Mexida por fora', daily_budget: '7000' });
      const r = await ritmo(e, [{ recurso: mexida.recurso, nome: 'Mexida por fora', base: 60, dias: todosOsDias(66) }]);
      ritmos.set(e.brandId, r);
      await ownerQuery(
        `insert into liame.budget_rhythm_step (id, tenant_id, rhythm_id, day, resource_id, kind, target_micros, expected_micros, status, reason)
         values (gen_random_uuid(), $1, $2, $3::date, $4, 'ritmo', $5, $6, 'fora', 'a campanha não está como o Liame deixou')`,
        [e.tenantId, r, HOJE, mexida.recurso, 66 * REAL, 60 * REAL],
      );
      await ownerQuery(
        `insert into liame.sync_state (connected_account_id, dataset, tenant_id, expected_every_minutes, last_success_at) values ($1, 'metricas', $2, 1440, now())
         on conflict (connected_account_id, dataset) do update set last_success_at = now()`,
        [e.conta, e.tenantId],
      );
    }
    const linha = async (e: EmpresaComMeta) =>
      (await ownerQuery<{ error: string | null; n: number }>(`select error, jsonb_array_length(warnings)::int as n from liame.budget_rhythm_check where rhythm_id = $1 order by checked_on desc`, [ritmos.get(e.brandId)]))[0];
    const avisosDe = async (e: EmpresaComMeta & { cookie: string }) =>
      ClosedLoopAttentionResponse.parse((await api.call('GET', `/v1/results/attention?brand_id=${e.brandId}`, { cookie: e.cookie })).body).items.filter((i) => i.kind.startsWith('ritmo_')).map((i) => i.kind);
    const escopo = { tenantIds: [a.tenantId, b.tenantId] };
    const conferencia = new ConferenciaDoRitmo(database);
    conferencia.calcular = async (tx, marcas, instante) => {
      if (marcas.includes(a.brandId)) throw new Error('falha de propósito');
      return avisosDoRitmoDasMarcas(tx, marcas, instante);
    };

    // De um em um: a marca que falha fica com a tentativa marcada e não volta na frente; a outra é conferida na volta seguinte.
    await conferencia.executarLote(1, escopo);
    await conferencia.executarLote(1, escopo);
    expect([await linha(a), await linha(b)]).toEqual([
      { error: 'falha de propósito', n: 0 },
      { error: null, n: 1 },
    ]);
    // Nada a fazer: a que falhou espera uma hora, e a outra está em dia.
    expect(await conferencia.executarLote(50, escopo)).toEqual([]);
    expect(await avisosDe(b)).toEqual(['ritmo_campanha_saiu']);

    // A conta volta a dar certo (passada a hora): a linha é refeita, com o aviso.
    conferencia.calcular = avisosDoRitmoDasMarcas;
    await ownerQuery(`update liame.budget_rhythm_check set computed_at = computed_at - interval '2 hours' where rhythm_id = $1`, [ritmos.get(a.brandId)]);
    expect((await conferencia.executarLote(50, escopo)).map((r) => [r.marca, r.avisos])).toEqual([[a.brandId, 1]]);
    expect(await avisosDe(a)).toEqual(['ritmo_campanha_saiu']);
    // E falha de novo depois de uma leitura nova: a tentativa marcada guarda os avisos de antes, e o aviso não some.
    conferencia.calcular = async () => {
      throw new Error('falha de propósito');
    };
    await ownerQuery(`update liame.sync_state set last_success_at = now() where connected_account_id = $1 and dataset = 'metricas'`, [a.conta]);
    expect(await conferencia.executarLote(50, escopo)).toEqual([]);
    expect(await linha(a)).toEqual({ error: 'falha de propósito', n: 1 });
    expect(await avisosDe(a)).toEqual(['ritmo_campanha_saiu']);
    const hojeNaFrase = `${HOJE.slice(8, 10)}/${HOJE.slice(5, 7)}`;
    const detalheDe = async (e: EmpresaComMeta & { cookie: string }) =>
      ClosedLoopAttentionResponse.parse((await api.call('GET', `/v1/results/attention?brand_id=${e.brandId}`, { cookie: e.cookie })).body).items.find((i) => i.kind === 'ritmo_campanha_saiu')!.detail;
    expect(await detalheDe(a)).toMatch(new RegExp(` Conferido em ${hojeNaFrase}\\.$`));

    // A conferência que achou o aviso foi ontem, e a de hoje falhou: a linha nova de hoje leva os avisos de ontem, e o
    // aviso diz "Conferido em" ontem (o dia vai com o aviso copiado), e não o dia da linha (D-RG-75).
    const ontem = diasDepois(HOJE, -1);
    await ownerQuery(
      `update liame.budget_rhythm_check
          set checked_on = $2::date,
              warnings = (select coalesce(jsonb_agg(w || jsonb_build_object('conferido_em', $2::text)), '[]'::jsonb) from jsonb_array_elements(warnings) w)
        where rhythm_id = $1`,
      [ritmos.get(a.brandId), ontem],
    );
    expect(await conferencia.executarLote(50, escopo)).toEqual([]);
    expect(await ownerQuery(`select checked_on::text as dia, error from liame.budget_rhythm_check where rhythm_id = $1 order by checked_on`, [ritmos.get(a.brandId)])).toEqual([
      { dia: ontem, error: 'falha de propósito' },
      { dia: HOJE, error: 'falha de propósito' },
    ]);
    expect(await detalheDe(a)).toMatch(new RegExp(` Conferido em ${ontem.slice(8, 10)}/${ontem.slice(5, 7)}\\.$`));
  }, 120_000);

  it('a campanha de um teste de criativo que ainda roda fica fora do ritmo, com o motivo; terminado o teste, ela pode entrar (R8)', async () => {
    const e = await cenario('Brasa Ritmo E Teste');
    const normal = await objetoLido(meta, e, 'campanha', { name: 'Combo sexta', daily_budget: '6000' });
    await ownerQuery(`update liame.campaign set daily_budget_micros = $3 where tenant_id = $1 and external_id = $2`, [e.tenantId, normal.id, 60 * REAL]);
    // A campanha de teste: a verba mora nos dois conjuntos, a metade para cada criativo (D-RG-92).
    const [campanhaDoTeste, externa] = [randomUUID(), `9${Date.now()}`];
    await ownerQuery(`insert into liame.campaign (id, tenant_id, connected_account_id, provider, external_id, name, status) values ($1, $2, $3, 'meta_ads', $4, 'Teste · Combo sexta', 'ativa')`, [
      campanhaDoTeste,
      e.tenantId,
      e.conta,
      externa,
    ]);
    for (const [letra, n] of [['A', 1], ['B', 2]] as const) {
      await ownerQuery(
        `insert into liame.ad_group (id, tenant_id, connected_account_id, provider, external_id, name, status, daily_budget_micros, campaign_id) values ($1, $2, $3, 'meta_ads', $4, $5, 'ativa', $6, $7)`,
        [randomUUID(), e.tenantId, e.conta, `${externa}${n}`, `Criativo ${letra}`, 20 * REAL, campanhaDoTeste],
      );
    }
    const [pagina, teste] = [randomUUID(), randomUUID()];
    await ownerQuery(`insert into liame.connected_account (id, tenant_id, brand_id, provider, external_id, name, provider_attributes) values ($1, $2, $3, 'facebook_page', $4, 'Página', '{}'::jsonb)`, [
      pagina,
      e.tenantId,
      e.brandId,
      `10${Date.now()}`,
    ]);
    await ownerQuery(
      `insert into liame.campaign_test (id, tenant_id, brand_id, unit_id, ad_account_id, page_account_id, kind, status, name, daily_budget_micros, min_days, max_days, plan, meta_campaign_id, active, started_on)
       values ($1, $2, $3, $4, $5, $6, 'criativo', 'rodando', 'Combo sexta: a foto ou a outra', $7, 7, 28, '{}'::jsonb, $8, true, $9::date)`,
      [teste, e.tenantId, e.brandId, e.loja, e.conta, pagina, 40 * REAL, externa, HOJE],
    );
    const previa = async () => {
      const r = await api.call('GET', `/v1/region/rhythm?brand_id=${e.brandId}&unit_id=${e.loja}`, { cookie: e.cookie });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      return RegionRhythmResponse.parse(r.body);
    };
    // Com o teste rodando, os dois conjuntos ficam fora, com o motivo: mudar a verba de um lado estragaria a comparação.
    const comTeste = await previa();
    expect(comTeste.campaigns.map((c) => c.name)).toEqual(['Combo sexta']);
    expect(comTeste.out).toEqual([
      { name: 'Teste · Combo sexta · Criativo A', reason: 'teste_de_criativo' },
      { name: 'Teste · Combo sexta · Criativo B', reason: 'teste_de_criativo' },
    ]);
    // Terminado o teste, a campanha volta a ser uma campanha como as outras.
    await ownerQuery(`update liame.campaign_test set status = 'terminado', ended_on = $2::date where id = $1`, [teste, HOJE]);
    const depois = await previa();
    expect(depois.campaigns.map((c) => c.name)).toEqual(['Combo sexta', 'Teste · Combo sexta · Criativo A', 'Teste · Combo sexta · Criativo B']);
    expect(depois.out).toEqual([]);
  }, 120_000);

  it('a semana que continua de outra: a verba de hoje é a de antes do ritmo, e a segunda parte da verba de domingo', async () => {
    const e = await cenario('Brasa Semana Que Continua');
    const a = await objetoLido(meta, e, 'campanha', { name: 'Combo sexta', daily_budget: '7200' });
    // A leitura da conta já guardou a verba que o ritmo deixou (R$ 72,00), e não a de antes (R$ 60,00).
    await ownerQuery(`update liame.campaign set daily_budget_micros = $3 where tenant_id = $1 and external_id = $2`, [e.tenantId, a.id, 72 * REAL]);
    const id = await ritmo(e, [{ recurso: a.recurso, nome: 'Combo sexta', base: 60, dias: todosOsDias(72) }], { pesoDeDomingo: 1.2 });
    await ownerQuery(
      `insert into liame.budget_rhythm_step (id, tenant_id, rhythm_id, day, resource_id, kind, target_micros, expected_micros, status) values (gen_random_uuid(), $1, $2, $3::date, $4, 'ritmo', $5, $6, 'feito')`,
      [e.tenantId, id, HOJE, a.recurso, 72 * REAL, 66 * REAL],
    );
    const r = await api.call('GET', `/v1/region/rhythm?brand_id=${e.brandId}&unit_id=${e.loja}`, { cookie: e.cookie });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const previa = RegionRhythmResponse.parse(r.body);
    expect(previa.status).toBe('pronto');
    expect(previa.week?.from).toBe(diasDepois(segundaDe(HOJE), 7));
    const [campanha] = previa.campaigns;
    // A verba de hoje é a de antes do ritmo; a semana não gasta mais do que 7 dias dela.
    expect(campanha!.base_micros).toBe(60 * REAL);
    expect(campanha!.week_micros).toBeLessThanOrEqual(7 * 60 * REAL);
    // A segunda parte dos R$ 72,00 de domingo: no máximo 10% abaixo (R$ 64,80), e o peso dela não desce além do passo.
    expect(campanha!.days_micros[0]).toBeGreaterThanOrEqual(64.8 * REAL);
    expect(campanha!.days_micros[0]).toBeLessThanOrEqual(72 * REAL);
    expect(previa.days[0]!.weight).toBeGreaterThanOrEqual(1.086);
    // Sem o ritmo em curso (parado e já de volta), a verba de hoje volta a ser a que a conta mostra.
    await ownerQuery(`update liame.budget_rhythm set status = 'encerrado' where id = $1`, [id]);
    const semRitmo = RegionRhythmResponse.parse((await api.call('GET', `/v1/region/rhythm?brand_id=${e.brandId}&unit_id=${e.loja}`, { cookie: e.cookie })).body);
    expect(semRitmo.campaigns[0]!.base_micros).toBe(72 * REAL);
  }, 120_000);

  it('o horário (R7, parte 2b): fora da janela pausa, dentro liga, a verba muda com a campanha pausada pelo Liame, sem a função ela volta a ligar', async () => {
    const e = await cenario('Brasa Horario Do Ritmo');
    await ligar('ritmo_horario', e.tenantId, true);
    const a = await objetoLido(meta, e, 'campanha', { name: 'Combo noite', daily_budget: '6000' });
    // O executor confere o portão no relógio de verdade: as janelas saem da hora de agora na loja, e são escolhidas para
    // valer em qualquer dia e hora em que o teste rodar (V194): a de pausar começa daqui a 15 minutos (ainda não começou
    // hoje, e a última que acabou é a de ontem, ou a véspera da semana na segunda; nunca a do fim da semana), e a de
    // ligar começa agora (sempre a de hoje, mesmo perto da meia-noite). Das 23:45 em diante, "daqui a 15 minutos" já é
    // depois da meia-noite: a janela de hoje desse horário (00:00 a 00:14) já teria acabado, o pausar seria o de HOJE e o
    // passo 5, que grava o pausar de hoje, bateria no índice único (ERR-302; o CI das 23:52 de 10/12/2026, no #659). Aí a
    // de pausar começa às 23:59, que ainda não chegou. O único minuto em que não dá é o 23:59: aí o teste para, dizendo
    // por quê.
    const naLoja = () => {
      const d = new Date();
      return { dia: diaNoFuso(d, 'America/Sao_Paulo'), hora: new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d) };
    };
    const somar = (hora: string, min: number) => {
      const t = (((Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5)) + min) % 1440) + 1440) % 1440;
      return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
    };
    const agora1 = naLoja();
    const semana = { de: segundaDe(agora1.dia), ate: diasDepois(segundaDe(agora1.dia), 6) };
    if (agora1.hora >= '23:59') {
      console.warn('o teste do horário não roda às 23:59 (não sobra minuto de hoje para a janela de pausar começar depois de agora)');
      return;
    }
    const deDaFutura = agora1.hora >= '23:45' ? '23:59' : somar(agora1.hora, 15);
    const futura = { de: deDaFutura, ate: somar(deDaFutura, 60) };
    const id = await ritmo(e, [{ recurso: a.recurso, nome: 'Combo noite', base: 60, dias: todosOsDias(60) }], { inicio: semana.de, horario: futura });
    const rotina = novaRotina();
    const volta = () => rotina.executarPassos(20, { tenantIds: [e.tenantId] }, new Date());
    const situacoes = async () => (await passos(id)).filter((p) => ['ligar', 'pausar', 'soltar'].includes(p.kind)).map((p) => [p.dia, p.kind, p.status]);
    const naMeta = (campo: 'status' | 'daily_budget') =>
      meta
        .escritasDe(a.id)
        .filter((c) => !c.validar && c.params[campo])
        .map((c) => c.params[campo]);

    // 1. Fora da janela: a verba do dia já é a de hoje (só registra), e a campanha é pausada pelo pausar da janela que acabou.
    const fora = momentoDoHorario(agora1, semana, futura)!;
    expect(fora).toMatchObject({ status: 'pausado', tipo: 'pausar' });
    // O pausar de hoje tem de estar livre para o passo 5 (ERR-302).
    expect(fora.dia, 'o pausar da janela que acabou não pode ser o de hoje').not.toBe(agora1.dia);
    expect(resumo(await volta())).toEqual([
      [a.recurso, 'igual'],
      [a.recurso, 'pedido'],
    ]);
    expect((await pedidosDe(e)).map((p) => [p.tool, p.action, p.mode])).toEqual([['situacao_do_ritmo', 'horario.pausar', 'AUTO']]);
    await executar(e);
    expect(await volta()).toEqual([]);
    expect(naMeta('status')).toEqual(['PAUSED']);
    expect(await situacoes()).toEqual([[fora.dia, 'pausar', 'feito']]);

    // 2. A verba de um dia muda com a campanha pausada pelo próprio Liame: ela não sai do ritmo, e continua pausada.
    await ownerQuery(`delete from liame.budget_rhythm_step where rhythm_id = $1 and kind = 'ritmo'`, [id]);
    await ownerQuery(`update liame.budget_rhythm set plan = jsonb_set(plan, '{campanhas,0,dias_micros}', $2::jsonb) where id = $1`, [id, JSON.stringify(todosOsDias(66 * REAL))]);
    expect(resumo(await volta())).toEqual([[a.recurso, 'pedido']]);
    expect((await pedidosDe(e)).at(-1)).toMatchObject({ tool: 'orcamento_do_ritmo', action: 'orcamento.ritmo_aumentar', value: String(66 * REAL) });
    await executar(e);
    expect(await volta()).toEqual([]);
    expect([naMeta('daily_budget'), naMeta('status')]).toEqual([['6600'], ['PAUSED']]);

    // 3. O pedido da semana seguinte conta a campanha pausada pelo Liame como ativa (D-RG-64 fala das pausadas por uma pessoa).
    await ownerQuery(`update liame.campaign set status = 'pausada', daily_budget_micros = $3, last_seen_at = now() where connected_account_id = $1 and external_id = $2`, [e.conta, a.id, 66 * REAL]);
    const previa = RegionRhythmResponse.parse((await api.call('GET', `/v1/region/rhythm?brand_id=${e.brandId}&unit_id=${e.loja}`, { cookie: e.cookie })).body);
    // Ela entra como candidata (na lista do ritmo ou na das que ficaram fora pelas regras do dinheiro, que são outras).
    expect([...previa.campaigns.map((c) => c.name), ...previa.out.map((o) => o.name)], JSON.stringify({ status: previa.status, out: previa.out })).toContain('Combo noite');

    // 4. Dentro da janela: liga.
    const agora2 = naLoja();
    const atual = { de: agora2.hora, ate: somar(agora2.hora, 60) };
    await ownerQuery(`update liame.budget_rhythm set plan = jsonb_set(plan, '{horario}', $2::jsonb) where id = $1`, [id, JSON.stringify(atual)]);
    const dentro = momentoDoHorario(agora2, semana, atual)!;
    expect(dentro).toMatchObject({ status: 'ativo', tipo: 'ligar' });
    expect(resumo(await volta())).toEqual([[a.recurso, 'pedido']]);
    expect((await pedidosDe(e)).at(-1)).toMatchObject({ tool: 'situacao_do_ritmo', action: 'horario.ligar' });
    await executar(e);
    expect(await volta()).toEqual([]);
    expect(naMeta('status')).toEqual(['PAUSED', 'ACTIVE']);
    expect(await situacoes()).toEqual([
      [fora.dia, 'pausar', 'feito'],
      [dentro.dia, 'ligar', 'feito'],
    ].sort((x, y) => x[0]!.localeCompare(y[0]!)));

    // 5. Sem a função do horário, a campanha que o Liame deixou pausada volta a ficar ligada o dia todo (soltar), mesmo
    // com a função desligada. A situação de "pausada pelo Liame" vem de um pausar feito hoje, depois do ligar (o pausar de
    // hoje está livre: o da janela que ainda não começou é o de ontem, ou o da véspera da semana).
    await ownerQuery(
      `insert into liame.budget_rhythm_step (id, tenant_id, rhythm_id, day, resource_id, kind, target_micros, expected_micros, status) values (gen_random_uuid(), $1, $2, $3::date, $4, 'pausar', $5, $5, 'feito')`,
      [e.tenantId, id, naLoja().dia, a.recurso, 66 * REAL],
    );
    meta.objetos.get(a.id)!.status = 'PAUSED';
    await ligar('ritmo_horario', e.tenantId, false);
    expect(resumo(await volta())).toEqual([[a.recurso, 'pedido']]);
    expect((await pedidosDe(e)).at(-1)).toMatchObject({ tool: 'situacao_do_ritmo', action: 'horario.ligar' });
    await executar(e);
    expect(await volta()).toEqual([]);
    expect(naMeta('status')).toEqual(['PAUSED', 'ACTIVE', 'ACTIVE']);
    expect((await situacoes()).find((p) => p[1] === 'soltar')).toEqual([naLoja().dia, 'soltar', 'feito']);

    // 6. Pausada de novo e sem a escrita na Meta: o soltar fica bloqueado, e a Atenção avisa que ela está pausada pelo
    // horário sem o Liame conseguir ligar.
    await ownerQuery(`delete from liame.budget_rhythm_step where rhythm_id = $1 and kind = 'soltar'`, [id]);
    meta.objetos.get(a.id)!.status = 'PAUSED';
    await ligarFlagDaEmpresa(api, 'meta_write', e.tenantId, false);
    expect(resumo(await volta())).toEqual([[a.recurso, 'bloqueado']]);
    const avisosAgora = () => naTransacaoDaEmpresa(database, { tenantId: e.tenantId, userId: null }, () => avisosDoRitmoDasMarcas(currentTx(), [e.brandId], new Date().toISOString()));
    expect((await avisosAgora()).map((x) => [x.aviso.tipo, x.aviso.recurso])).toEqual([['pausada', a.recurso]]);

    // 7. A nova tentativa do ligar: com a escrita de volta, antes de 15 minutos nada; depois deles, o mesmo passo é reaberto,
    // a campanha liga e o aviso sai.
    await ligarFlagDaEmpresa(api, 'meta_write', e.tenantId, true);
    expect(await volta()).toEqual([]);
    await ownerQuery(`update liame.budget_rhythm_step set updated_at = now() - interval '16 minutes' where rhythm_id = $1 and kind = 'soltar'`, [id]);
    // O limite de 3 por hora no mesmo objeto (política v18) contaria o pausar, o ligar e o soltar deste teste, feitos em
    // segundos; na loja, o horário dá no máximo dois passos por dia: as ações de antes ficam de duas horas atrás.
    await ownerQuery(`update liame.action_request set updated_at = now() - interval '2 hours' where tenant_id = $1 and starts_with(action, 'horario.')`, [e.tenantId]);
    expect(resumo(await volta())).toEqual([[a.recurso, 'pedido']]);
    await executar(e);
    expect(await volta()).toEqual([]);
    expect(naMeta('status')).toEqual(['PAUSED', 'ACTIVE', 'ACTIVE', 'ACTIVE']);
    expect((await situacoes()).filter((p) => p[1] === 'soltar')).toEqual([[naLoja().dia, 'soltar', 'feito']]);
    expect(await avisosAgora()).toEqual([]);
  }, 120_000);
});
