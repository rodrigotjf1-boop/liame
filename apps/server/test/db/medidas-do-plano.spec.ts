import { randomUUID } from 'node:crypto';
import { ContentPlanReportResponse } from '@liame/contracts';
import type { Database } from '@liame/database';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { diaNoFuso, instanteLocal, somarDias } from '../../src/conteudo/pecas.js';
import { DATABASE } from '../../src/database/database.module.js';
import { FlagService } from '../../src/flags/flag.service.js';
import { MedidasDoPlanoService } from '../../src/worker/medidas-do-plano.service.js';
import { ownerQuery, resetIpRateLimits, startApi, type TestApi } from '../helpers/api.js';
import { ligarFlagDaEmpresa } from '../helpers/meta-de-mentira.js';
import { type EmpresaComCanais, empresaComCanais } from '../helpers/posts-semeados.js';
import { hasDb } from './env.js';

// PC8, parte 1 (`plano-conteudo.md` §7.5; D-PC-27; migration 0177): a medida de cada item publicado do plano de conteúdo,
// contra o Postgres e sem a Meta (os números são os que a rotina dos posts grava no canal; aqui, gravados à mão). O que se
// prova aqui:
//   - a vez de cada janela abre uma vez só: 48 horas e 7 dias, e o Story só antes de 24 horas;
//   - na marca, sem a leitura depois dela, a medida pede a leitura à rotina dos números (`metrics_next_at` = agora) e
//     espera 20 minutos; com a leitura, mede contra a conta no mesmo formato (o raio-x das publicações do Instagram, sem o
//     próprio post): acima (a mediana do alcance dos Reels), na média (em 7 dias) e abaixo (os envios por mil das fotos);
//   - o Story lido antes de 24 horas, sem a base das medidas anteriores (o número sem selo), e o que não foi lido até o
//     prazo fica sem número;
//   - sem número com o motivo: os seguidores (o Liame não lê), sem permissão, o post apagado, os pedidos sem o link; com
//     o link e sem pedido, zero pedidos, sem base;
//   - a função desligada: a medida espera, sem medir;
//   - o relatório da semana (`GET /v1/content/plans/{id}/report`): o que funcionou, na média, o que não funcionou, sem
//     selo e medindo, cada item com a frase do número e da régua; a semana fora do plano é 404;
//   - as regras novas da tabela (V119).
// O relógio é fixo no dia da semana (V194): a segunda-feira que vem, no fuso da loja.

const SP = 'America/Sao_Paulo';
const HOJE = diaNoFuso(new Date(), SP);
const SEG = somarDias(HOJE, (8 - new Date(`${HOJE}T12:00:00Z`).getUTCDay()) % 7 || 7);
const dia = (n: number) => somarDias(SEG, n);
const as = (d: string, hora: string) => instanteLocal(d, hora, SP);
const HORA_MS = 3_600_000;
const mais = (t: Date, horas: number, minutos = 0) => new Date(t.getTime() + horas * HORA_MS + minutos * 60_000);

type Medida = {
  span: string;
  status: string;
  result: string | null;
  reason: string | null;
  value: number | null;
  baseline: number | null;
  baseline_posts: number | null;
  diff_pct: number | null;
  numbers: Record<string, number | null> | null;
  next_at: Date | null;
  read_at: Date | null;
};

describe.skipIf(!hasDb)('a medida de cada item do plano de conteúdo (PC8, parte 1)', () => {
  let api: TestApi;
  let database: Database;
  let servico: MedidasDoPlanoService;
  let e: EmpresaComCanais;
  let planId: string;
  let posicao = 0;

  beforeAll(async () => {
    api = await startApi();
    await resetIpRateLimits();
    database = api.app.get(DATABASE);
    servico = new MedidasDoPlanoService(database, api.app.get(FlagService));
    e = await empresaComCanais(api, 'Brasa Medidas do Plano');
    await ligarFlagDaEmpresa(api, 'plano_conteudo', e.tenantId, true);
    // O raio-x da conta: 6 Reels (a mediana do alcance é 1.500; 60 envios em 9.000 alcançados), 6 fotos (2 envios por mil)
    // e 3 carrosséis (menos de 5: sem base), lidos pela leitura de "Do seu Instagram".
    const publicar = (id: string, kind: string, alcance: number, envios: number) =>
      ownerQuery(
        `insert into liame.instagram_media (connected_account_id, tenant_id, brand_id, media_id, kind, caption, published_at, reach, views, likes, comments, saved, shares, metrics_read_at)
         values ($1, $2, $3, $4, $5, 'Peça pelo link', $6::timestamptz, $7, $7, 1, 1, 1, $8, now())`,
        [e.instagram!.id, e.tenantId, e.brandId, id, kind, as(somarDias(SEG, -10), '18:00').toISOString(), alcance, envios],
      );
    for (const [k, alcance] of [1000, 1200, 1400, 1600, 1800, 2000].entries()) await publicar(`r-${k}-${randomUUID().slice(0, 8)}`, 'reels', alcance, 10);
    for (let k = 0; k < 6; k++) await publicar(`f-${k}-${randomUUID().slice(0, 8)}`, 'foto', 1000, 2);
    for (let k = 0; k < 3; k++) await publicar(`c-${k}-${randomUUID().slice(0, 8)}`, 'carrossel', 800, 4);
    planId = randomUUID();
    await ownerQuery(
      `insert into liame.content_plan (id, tenant_id, brand_id, status, from_day, to_day, objective, channels, mix, content_hash, approved_by, approved_at, created_by, summary)
       values ($1, $2, $3, 'aprovado', $4::date, $5::date, 'engajamento', '["instagram"]'::jsonb, '{"reels": 6, "carrossel": 1, "foto": 4, "story": 3}'::jsonb,
               $6, $7, $8::timestamptz, $7, 'Plano do teste.')`,
      [planId, e.tenantId, e.brandId, SEG, dia(13), 'c'.repeat(64), e.userId, as(somarDias(SEG, -3), '10:00').toISOString()],
    );
  }, 120_000);
  beforeEach(async () => {
    await resetIpRateLimits();
  });
  afterAll(async () => {
    await ligarFlagDaEmpresa(api, 'plano_conteudo', e.tenantId, false);
    await api?.close();
  });

  /** Um item aprovado cuja peça saiu no Instagram na hora dada, com a primeira leitura dos números uma hora depois. */
  async function publicado(o: { day: string; time: string; format: string; metric: string; canal?: string }): Promise<{ item: string; post: string; canal: string; saiu: Date }> {
    const item = randomUUID();
    const post = randomUUID();
    const canal = randomUUID();
    const saiu = as(o.day, o.time);
    await ownerQuery(`insert into liame.social_post (id, tenant_id, brand_id, kind, format, photo_sha256, publish_at) values ($1, $2, $3, 'post', $4, $5, $6)`, [
      post,
      e.tenantId,
      e.brandId,
      o.format === 'story' ? 'story' : 'post',
      'c'.repeat(64),
      saiu.toISOString(),
    ]);
    await ownerQuery(
      `insert into liame.social_post_channel (id, tenant_id, post_id, channel, connected_account_id, body, status, external_id, published_at, metrics, metrics_status, metrics_read_at, metrics_next_at)
       values ($1, $2, $3, 'instagram', $4, 'Texto.', $5, $6, $7, '{"reach": 100}'::jsonb, 'lido', $8, $9)`,
      [canal, e.tenantId, post, e.instagram!.id, o.canal ?? 'publicado', `1790${randomUUID().replace(/\D/g, '').slice(0, 13)}`, saiu.toISOString(), mais(saiu, 1).toISOString(), mais(saiu, 25).toISOString()],
    );
    await ownerQuery(
      `insert into liame.content_plan_item (id, tenant_id, plan_id, position, day, time_local, format, pillar, metric, idea, why, status, checks, piece_status, piece_done_at, post_id)
       values ($1, $2, $3, $4, $5::date, $6::time, $7, 'produto', $8, 'O smash da casa, de perto', 'O objetivo pede alcance.', 'aprovado', '[]'::jsonb, 'pronta', $9, $10)`,
      [item, e.tenantId, planId, posicao++, o.day, o.time, o.format, o.metric, saiu.toISOString(), post],
    );
    return { item, post, canal, saiu };
  }
  /** A leitura dos números que a rotina dos posts gravaria no canal. */
  const lido = (canal: string, numeros: Record<string, number>, quando: Date, situacao = 'lido') =>
    ownerQuery(`update liame.social_post_channel set metrics = $2::jsonb, metrics_status = $3, metrics_read_at = $4 where id = $1`, [canal, JSON.stringify(numeros), situacao, quando.toISOString()]);
  const medidas = (item: string) =>
    ownerQuery<Medida>(
      `select span, status, result, reason, value::float8 as value, baseline::float8 as baseline, baseline_posts, diff_pct::float8 as diff_pct, numbers, next_at, read_at
         from liame.content_plan_measure where item_id = $1 order by due_at`,
      [item],
    );
  const abrir = (agora: Date) => servico.abrir(200, agora, { tenantIds: [e.tenantId] });
  const medir = (agora: Date) => servico.executarLote(20, { tenantIds: [e.tenantId] }, agora);

  it('48 horas e 7 dias: na marca, pede a leitura e espera; com ela, acima da mediana dos Reels; em 7 dias, na média; uma vez só', async () => {
    const a = await publicado({ day: dia(1), time: '18:00', format: 'reels', metric: 'alcance' });
    expect(await abrir(mais(a.saiu, 1))).toBe(1 + 1);
    expect(await abrir(mais(a.saiu, 1))).toBe(0);
    expect((await medidas(a.item)).map((m) => [m.span, m.status])).toEqual([
      ['48h', 'esperando'],
      ['7d', 'esperando'],
    ]);
    // Antes da marca, nada é devido. A rotina dos números leu às 25 horas e marcou a próxima para as 49.
    expect(await medir(mais(a.saiu, 47))).toEqual([]);
    await lido(a.canal, { reach: 800 }, mais(a.saiu, 25));
    await ownerQuery(`update liame.social_post_channel set metrics_next_at = $2 where id = $1`, [a.canal, mais(a.saiu, 49).toISOString()]);

    // Na marca: a última leitura é de antes dela (25 horas). A medida pede a leitura agora e volta em 20 minutos.
    const marca = mais(a.saiu, 48, 1);
    expect(await medir(marca)).toMatchObject([{ situacao: 'esperando' }]);
    const canal = (await ownerQuery<{ metrics_next_at: Date }>(`select metrics_next_at from liame.social_post_channel where id = $1`, [a.canal]))[0]!;
    expect(new Date(canal.metrics_next_at).toISOString()).toBe(marca.toISOString());
    expect(new Date((await medidas(a.item))[0]!.next_at!).toISOString()).toBe(mais(marca, 0, 20).toISOString());

    // A rotina dos números lê: 1.900 alcançados contra a mediana de 1.500 dos Reels da conta (sem o próprio post) = 26,7% acima.
    await lido(a.canal, { reach: 1900, views: 2500, likes: 50, comments: 3, shares: 19, saves: 7 }, mais(a.saiu, 48, 5));
    expect(await medir(mais(a.saiu, 48, 22))).toMatchObject([{ situacao: 'feito', resultado: 'acima' }]);
    const [m48] = await medidas(a.item);
    expect(m48).toMatchObject({ status: 'feito', result: 'acima', reason: null, value: 1900, baseline: 1500, baseline_posts: 6, diff_pct: 26.7, next_at: null });
    expect(m48!.numbers).toEqual({ reach: 1900, views: 2500, likes: 50, comments: 3, shares: 19, saves: 7, orders: null });
    expect(new Date(m48!.read_at!).toISOString()).toBe(mais(a.saiu, 48, 5).toISOString());

    // Em 7 dias, a leitura já é de depois da marca: mede na hora. 1.600 contra 1.500 = 6,7% acima: na média.
    await lido(a.canal, { reach: 1600, views: 2100, likes: 60, comments: 4, shares: 20, saves: 9 }, mais(a.saiu, 168, 2));
    expect(await medir(mais(a.saiu, 168, 3))).toMatchObject([{ situacao: 'feito', resultado: 'na_media' }]);
    expect((await medidas(a.item))[1]).toMatchObject({ span: '7d', result: 'na_media', value: 1600, baseline: 1500, diff_pct: 6.7 });
    // Medida feita não volta à fila.
    expect(await medir(mais(a.saiu, 200))).toEqual([]);
  });

  it('abaixo pela média por mil das fotos; o Story lido antes de 24 horas, sem base (o número sem selo); o não lido fica sem número', async () => {
    const b = await publicado({ day: dia(2), time: '18:00', format: 'foto', metric: 'envios' });
    const c = await publicado({ day: dia(3), time: '12:00', format: 'story', metric: 'alcance' });
    const d = await publicado({ day: dia(3), time: '15:00', format: 'story', metric: 'alcance' });
    expect(await abrir(mais(b.saiu, 1))).toBe(2 + 1 + 1);
    // O Story só tem a medida antes de 24 horas.
    expect((await medidas(c.item)).map((m) => m.span)).toEqual(['24h']);

    // O Story vence às 20 horas: pede a leitura (antes de sumir) e espera; lido às 20h10, mede: sem medidas anteriores, sem selo.
    expect(await medir(mais(c.saiu, 20, 1))).toMatchObject([{ situacao: 'esperando' }]);
    await lido(c.canal, { reach: 300, views: 420 }, mais(c.saiu, 20, 10));
    expect(await medir(mais(c.saiu, 20, 21))).toMatchObject([{ situacao: 'feito', resultado: 'sem_media' }]);
    expect((await medidas(c.item))[0]).toMatchObject({ span: '24h', result: 'sem_media', reason: 'poucos_medidos', value: 300, baseline: null, baseline_posts: 0, diff_pct: null });

    // O outro Story nunca foi lido depois da marca: até as 23 horas espera; depois, sem número (a leitura não chegou).
    expect(await medir(mais(d.saiu, 21))).toMatchObject([{ situacao: 'esperando' }]);
    expect((await medidas(d.item))[0]).toMatchObject({ status: 'esperando' });
    expect(await medir(mais(d.saiu, 23, 1))).toMatchObject([{ situacao: 'feito', resultado: 'sem_numero' }]);
    expect((await medidas(d.item))[0]).toMatchObject({ status: 'feito', result: 'sem_numero', reason: 'sem_leitura', value: null });

    // A foto: 1 envio em 1.000 alcançados (1 por mil) contra 2 por mil das fotos da conta = 50% abaixo.
    await lido(b.canal, { reach: 1000, shares: 1, saves: 0, comments: 0 }, mais(b.saiu, 49));
    expect(await medir(mais(b.saiu, 49, 1))).toMatchObject([{ situacao: 'feito', resultado: 'abaixo' }]);
    expect((await medidas(b.item))[0]).toMatchObject({ result: 'abaixo', value: 1, baseline: 2, diff_pct: -50 });
  });

  it('sem número, com o motivo: os seguidores, sem permissão, o post apagado e os pedidos sem o link; com o link e sem pedido, zero', async () => {
    const seguidores = await publicado({ day: dia(4), time: '18:00', format: 'reels', metric: 'seguidores' });
    const semPermissao = await publicado({ day: dia(4), time: '19:00', format: 'reels', metric: 'alcance' });
    const apagado = await publicado({ day: dia(4), time: '20:00', format: 'reels', metric: 'alcance', canal: 'apagado' });
    const semLink = await publicado({ day: dia(4), time: '21:00', format: 'foto', metric: 'pedidos' });
    const comLink = await publicado({ day: dia(4), time: '21:30', format: 'foto', metric: 'pedidos' });
    await ownerQuery(
      `insert into liame.tracking_link (id, tenant_id, brand_id, code, name, provider, kind, post_id, destination_url, utm_source, utm_medium, utm_campaign)
       values ($1, $2, $3, $4, 'Post', 'instagram', 'post', $5, 'https://cardapio.exemplo.com.br/loja', 'instagram', 'social', 'post')`,
      [randomUUID(), e.tenantId, e.brandId, `M${randomUUID().replace(/-/g, '').slice(0, 15)}`, comLink.post],
    );
    await lido(semPermissao.canal, { reach: 900 }, mais(semPermissao.saiu, 49), 'sem_permissao');
    await abrir(mais(seguidores.saiu, 1));
    expect(await medir(mais(comLink.saiu, 48, 1))).toHaveLength(5);
    const primeira = async (item: string) => (await medidas(item))[0]!;
    expect(await primeira(seguidores.item)).toMatchObject({ result: 'sem_numero', reason: 'metrica_nao_lida', value: null });
    expect(await primeira(semPermissao.item)).toMatchObject({ result: 'sem_numero', reason: 'sem_permissao' });
    expect(await primeira(apagado.item)).toMatchObject({ result: 'sem_numero', reason: 'post_apagado' });
    // Os pedidos não esperam a Meta: sem o link rastreado, não há o que contar.
    expect(await primeira(semLink.item)).toMatchObject({ result: 'sem_numero', reason: 'sem_link' });
    // Com o link, os pedidos até a marca (nenhum): o número é zero, e sem medidas anteriores não há base.
    expect(await primeira(comLink.item)).toMatchObject({ result: 'sem_media', reason: 'poucos_medidos', value: 0 });
    expect((await primeira(comLink.item)).numbers).toMatchObject({ orders: 0 });
  });

  it('com a função desligada, a medida espera sem medir; ligada de novo, mede', async () => {
    const f = await publicado({ day: dia(5), time: '18:00', format: 'reels', metric: 'alcance' });
    await abrir(mais(f.saiu, 1));
    await lido(f.canal, { reach: 1500 }, mais(f.saiu, 49));
    await ligarFlagDaEmpresa(api, 'plano_conteudo', e.tenantId, false);
    try {
      expect(await medir(mais(f.saiu, 49, 1))).toMatchObject([{ situacao: 'desligado' }]);
      const [m] = await medidas(f.item);
      expect(m).toMatchObject({ status: 'esperando', result: null });
      expect(new Date(m!.next_at!).toISOString()).toBe(mais(f.saiu, 55, 1).toISOString());
    } finally {
      await ligarFlagDaEmpresa(api, 'plano_conteudo', e.tenantId, true);
    }
    await medir(mais(f.saiu, 55, 2));
    expect((await medidas(f.item))[0]).toMatchObject({ result: 'na_media', value: 1500, diff_pct: 0 });
  });

  it('o relatório da semana: o que funcionou e o que não funcionou, cada item com o número e a régua; a semana fora do plano é 404', async () => {
    const espera = await publicado({ day: dia(6), time: '18:00', format: 'carrossel', metric: 'alcance' });
    await abrir(mais(espera.saiu, 1));
    const r = await api.call('GET', `/v1/content/plans/${planId}/report?week=${SEG}`, { cookie: e.cookie });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const rel = ContentPlanReportResponse.parse(r.body);
    expect(rel).toMatchObject({ plan_id: planId, plan_status: 'aprovado', threshold_pct: 20 });
    expect(rel.weeks).toHaveLength(1);
    const s = rel.weeks[0]!;
    expect(s).toMatchObject({ start: SEG, end: dia(6) });
    // O Reels de 48 h acima e 7 dias na média: o veredito é o de 7 dias.
    const reels = s.average.find((x) => x.format === 'reels' && x.metric === 'alcance' && x.verdict_span === '7d')!;
    expect(reels.explanation).toBe('1.600 alcançados em 7 dias, contra 1.500 (a mediana do alcance dos Reels da conta): 6,7% acima. Na média com menos de 20% de diferença.');
    expect(reels.measures.map((m) => [m.span, m.result])).toEqual([
      ['48h', 'acima'],
      ['7d', 'na_media'],
    ]);
    expect(s.did_not_work.map((x) => x.explanation)).toContain(
      '1 envio por mil alcançados em 48 horas, contra 2 (a média das fotos da conta): 50% abaixo. Abaixo com 20% ou mais de diferença.',
    );
    expect(s.without_seal.map((x) => x.explanation)).toEqual(
      expect.arrayContaining([
        '300 alcançados antes de 24 horas, sem selo: o Liame ainda não tem medidas anteriores de Stories, e a base pede 5.',
        'Sem número antes de 24 horas: a leitura dos números não chegou a tempo.',
        'Sem número em 48 horas: o Liame ainda não lê os seguidores ganhos por post.',
        'Sem número em 48 horas: o post não tem o link rastreado, e os pedidos não têm como ser contados.',
      ]),
    );
    // O carrossel que acabou de sair está medindo, com a hora da medida de 48 horas no fuso da loja.
    const medindo = s.waiting.find((x) => x.item_id === espera.item)!;
    expect(medindo).toMatchObject({ verdict: 'esperando', verdict_span: null });
    const marca = mais(espera.saiu, 48);
    expect(medindo.explanation).toBe(`Medindo: a medida em 48 horas sai em ${diaNoFuso(marca, SP).slice(8, 10)}/${diaNoFuso(marca, SP).slice(5, 7)} às 18:00.`);
    expect(s.published).toBe(s.worked.length + s.average.length + s.did_not_work.length + s.without_seal.length + s.waiting.length);
    // Sem a semana, todas as do plano; a semana fora do plano é 404.
    const todas = await api.call('GET', `/v1/content/plans/${planId}/report`, { cookie: e.cookie });
    expect(ContentPlanReportResponse.parse(todas.body).weeks.map((w) => w.start)).toEqual([SEG, dia(7)]);
    expect((await api.call('GET', `/v1/content/plans/${planId}/report?week=${dia(14)}`, { cookie: e.cookie })).status).toBe(404);
    expect((await api.call('GET', `/v1/content/plans/${randomUUID()}/report`, { cookie: e.cookie })).status).toBe(404);
  });

  it('as regras da tabela da medida (V119): cada uma recusa o caso de fora e aceita o certo', async () => {
    const x = await publicado({ day: dia(8), time: '18:00', format: 'foto', metric: 'alcance' });
    const certo = {
      span: "'48h'",
      format: "'foto'",
      metric: "'alcance'",
      due_at: "now()",
      deadline_at: "now() + interval '1 day'",
      status: "'feito'",
      next_at: 'null',
      result: "'acima'",
      reason: 'null',
      value: '10',
      baseline: '5',
      diff_pct: '100',
      numbers: 'null',
      baseline_posts: '6',
      attempts: '0',
      measured_at: 'now()',
    };
    const inserir = (o: Partial<typeof certo>) => {
      const v = { ...certo, ...o };
      const colunas = Object.keys(v);
      return ownerQuery(
        `insert into liame.content_plan_measure (id, tenant_id, plan_id, item_id, ${colunas.join(', ')})
         values (gen_random_uuid(), $1, $2, $3, ${colunas.map((k) => v[k as keyof typeof v]).join(', ')})`,
        [e.tenantId, planId, x.item],
      );
    };
    const recusa = async (o: Partial<typeof certo>, regra: string) => {
      await expect(inserir(o), regra).rejects.toMatchObject({ code: '23514', constraint: regra });
    };
    await recusa({ span: "'1h'" }, 'content_plan_measure_janela');
    await recusa({ format: "'video'" }, 'content_plan_measure_formato');
    await recusa({ metric: "'curtidas'" }, 'content_plan_measure_metrica');
    await recusa({ span: "'24h'" }, 'content_plan_measure_story');
    await recusa({ deadline_at: "now() - interval '1 day'" }, 'content_plan_measure_prazo');
    await recusa({ status: "'parado'" }, 'content_plan_measure_situacao');
    // A coluna nula no lugar errado (V119): o selo sem o número.
    await recusa({ value: 'null' }, 'content_plan_measure_selo');
    await recusa({ result: "'otimo'" }, 'content_plan_measure_resultado');
    await recusa({ result: "'sem_numero'", value: 'null', baseline: 'null', diff_pct: 'null', reason: "'Sem Dados'" }, 'content_plan_measure_motivo');
    await recusa({ next_at: 'now()' }, 'content_plan_measure_fim');
    await recusa({ measured_at: 'null' }, 'content_plan_measure_fim');
    await recusa({ status: "'esperando'", result: 'null', value: 'null', baseline: 'null', diff_pct: 'null', measured_at: 'null', next_at: 'null' }, 'content_plan_measure_fim');
    await recusa({ baseline: 'null' }, 'content_plan_measure_selo');
    await recusa({ result: "'sem_numero'", reason: "'sem_dados'", baseline: 'null', diff_pct: 'null' }, 'content_plan_measure_selo');
    await recusa({ result: "'sem_media'", baseline: 'null', diff_pct: 'null' }, 'content_plan_measure_selo');
    await recusa({ numbers: "'[]'::jsonb" }, 'content_plan_measure_numeros');
    await recusa({ baseline_posts: '-1' }, 'content_plan_measure_base');
    await recusa({ attempts: '1001' }, 'content_plan_measure_tentativas');
    // Os certos: o selo, o sem selo com o motivo, o sem número e o que espera; o mesmo item e janela não entram duas vezes.
    await inserir({});
    await expect(inserir({})).rejects.toMatchObject({ code: '23505', constraint: 'content_plan_measure_vez' });
    await inserir({ span: "'7d'", result: "'sem_media'", baseline: 'null', diff_pct: 'null', reason: "'poucos_medidos'" });
    await ownerQuery(`delete from liame.content_plan_measure where item_id = $1`, [x.item]);
    await inserir({ result: "'sem_numero'", value: 'null', baseline: 'null', diff_pct: 'null', reason: "'sem_dados'" });
    await inserir({ span: "'7d'", status: "'esperando'", next_at: 'now()', result: 'null', value: 'null', baseline: 'null', diff_pct: 'null', measured_at: 'null' });
  });
});
