import { randomUUID } from 'node:crypto';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { type Database, runMigrations, withTenant } from '@liame/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { APP_CONFIG, type AppConfig } from '../../src/config.js';
import { gerarChave } from '../../src/connectors/dms/integracao-dms.js';
import { PERMISSOES_DA_ESCRITA } from '../../src/connectors/regem/acesso-da-loja.js';
import { problemasDoCorpo, ResumoMarketingRegem } from '../../src/connectors/regem/resumo-marketing.js';
import { AjusteDoPlanoService } from '../../src/conteudo/ajuste-do-plano.service.js';
import { CampanhasDoPlanoService } from '../../src/conteudo/campanhas-do-plano.service.js';
import { ConteudoService } from '../../src/conteudo/conteudo.service.js';
import { PlanoDeConteudoService } from '../../src/conteudo/plano-de-conteudo.service.js';
import { LeituraDoResumoMister } from '../../src/conteudo/resumo-mister-leitura.js';
import { SugestoesDeCampanhaService } from '../../src/conteudo/sugestoes-de-campanha.service.js';
import { DATABASE } from '../../src/database/database.module.js';
import { FlagService } from '../../src/flags/flag.service.js';
import { VaultService } from '../../src/vault/vault.service.js';
import { ResumoMisterRotina } from '../../src/worker/resumo-mister.service.js';
import { enableMfa, ownerQuery, resetIpRateLimits, signupAndLogin, startApi, type TestApi, uniqueEmail } from '../helpers/api.js';
import { ligarFlagDaEmpresa } from '../helpers/meta-de-mentira.js';
import { lojaComCardapio } from '../helpers/posts-semeados.js';
import { hasDb, OWNER_URL } from './env.js';

// O resumo do marketing para o Mister do Regem (plano de conteúdo, PC10; migration 0188), contra Postgres, um Regem e um DMS
// ID de mentira que seguem a PC11a do Regem (a rota `POST /integracao/marketing/resumo` só pela ligação, com a permissão
// `marketing.resumo.enviar` que a loja liberou E que o token do DMS ID tem; 403 `permissao-retirada` sem ela; o mais novo pela
// hora de geração vence; a mesma hora com o mesmo corpo responde igual; com outro corpo, 409 `resumo-em-conflito`; o corpo
// fora do formato, 422). O que se prova:
//   - com a função `resumo_mister` desligada, nada é gerado nem enviado;
//   - o resumo da semana nasce na segunda às 07:00 no fuso da loja (antes, não), uma vez só por loja e referência;
//   - o corpo segue o formato do Regem, com os números das telas do plano (o calendário, as campanhas, as datas), e os blocos
//     sem número na tela ficam de fora com o motivo;
//   - a fila: a falha passageira espera e conta a tentativa, "enviado" só com o 200; a repetição é idempotente; o 403 para a
//     loja até a credencial mudar; o 409 e o 422 viram recusa visível; o corpo fora do formato não sai.

const APLICATIVO = 'aplicativo-do-liame-de-teste-resumo';
/** O segredo do aplicativo no DMS ID de mentira (nome neutro, V123). */
const VALOR_DO_APLICATIVO = 'valor-do-aplicativo-de-teste-resumo-0123';
const ORIGEM = 'https://app.agencialiame.com';
const SP = 'America/Sao_Paulo';
/** Segunda, 30/11/2026, 07:30 em São Paulo. */
const AGORA = new Date('2026-11-30T10:30:00Z');
const mais = (min: number, de = AGORA) => new Date(de.getTime() + min * 60_000);
type Resposta = { status: number; corpo: unknown; problema?: boolean };
const problema = (status: number, tipo: string, detalhe = `recusado: ${tipo}`): Resposta => ({
  status,
  corpo: { type: `https://api.dmsregem.com/problemas/${tipo}`, title: tipo, status, detail: detalhe },
  problema: true,
});

describe.skipIf(!hasDb)('o resumo do marketing para o Mister do Regem (plano de conteúdo, PC10)', () => {
  let api: TestApi;
  let database: Database;
  let vault: VaultService;
  let config: AppConfig;
  let rotina: ResumoMisterRotina;
  let servidor: Server;
  let base = '';
  let e: { cookie: string; tenantId: string; brandId: string; userId: string };
  let loja: { unitId: string; contaId: string; externo: string };
  let planId = '';
  let ligacao = gerarChave('lg', 'regem');

  /** O Regem de mentira: as ligações, as permissões liberadas, os tokens do DMS ID, os resumos guardados e as falhas da vez. */
  const regem = {
    ligacoes: new Map<string, string>(),
    liberadas: new Map<string, string[]>(),
    tokens: new Map<string, string[]>(),
    guardados: new Map<string, { id: string; gerado_em: string; corpo: string; recebido_em: string }>(),
    recebidos: [] as Record<string, unknown>[],
    falhas: [] as Resposta[],
  };

  function marketing(cab: IncomingHttpHeaders, texto: string): Resposta {
    const permissoes = regem.tokens.get((cab.authorization ?? '').replace(/^Bearer /, ''));
    if (!permissoes) return problema(401, 'token-invalido');
    const loja = regem.ligacoes.get(String(cab['dms-ligacao'] ?? ''));
    if (!loja) return problema(401, 'ligacao-invalida');
    // Valem as permissões que a loja liberou E as do token; sem a do resumo, a recusa própria (PC11a, D-PC-48).
    if (!(regem.liberadas.get(loja) ?? []).filter((p) => permissoes.includes(p)).includes('marketing.resumo.enviar')) return problema(403, 'permissao-retirada');
    const corpo = JSON.parse(texto) as Record<string, unknown>;
    regem.recebidos.push(corpo);
    const falha = regem.falhas.shift();
    if (falha) return falha;
    if (!ResumoMarketingRegem.safeParse(corpo).success) return problema(422, 'formato-invalido', 'O resumo não segue o formato.');
    const chave = `${loja}|${String(corpo.tipo)}|${String(corpo.referencia)}`;
    const guardado = regem.guardados.get(chave);
    const resposta = (g: { id: string; gerado_em: string; recebido_em: string }, situacao: string): Resposta => ({
      status: 200,
      corpo: { id: g.id, tipo: corpo.tipo, referencia: corpo.referencia, gerado_em: g.gerado_em, recebido_em: g.recebido_em, situacao },
    });
    if (guardado) {
      if (guardado.gerado_em === corpo.gerado_em) return guardado.corpo === texto ? resposta(guardado, 'gravado') : problema(409, 'resumo-em-conflito', 'O Regem já tem este resumo com outro conteúdo.');
      if (Date.parse(guardado.gerado_em) > Date.parse(String(corpo.gerado_em))) return resposta(guardado, 'ignorado');
    }
    const novo = { id: guardado?.id ?? randomUUID(), gerado_em: String(corpo.gerado_em), corpo: texto, recebido_em: new Date().toISOString() };
    regem.guardados.set(chave, novo);
    return resposta(novo, 'gravado');
  }

  const linha = async (kind: string, reference?: string) =>
    (
      await ownerQuery<{ id: string; status: string; attempts: number; next_at: Date | null; last_error: string | null; error_detail: string | null; regem_id: string | null; body: Record<string, unknown>; missing: Record<string, string> }>(
        `select id, status, attempts, next_at, last_error, error_detail, regem_id, body, missing from liame.marketing_summary_dispatch
          where connected_account_id = $1 and kind = $2 ${reference ? 'and reference = $3' : ''} order by created_at`,
        reference ? [loja.contaId, kind, reference] : [loja.contaId, kind],
      )
    )[0];
  const linhas = async () => (await ownerQuery<{ n: number }>(`select count(*)::int as n from liame.marketing_summary_dispatch where connected_account_id = $1`, [loja.contaId]))[0]!.n;
  const vez = async () => (await ownerQuery<{ last_state: string | null; paused_at: Date | null }>(`select last_state, paused_at from liame.marketing_summary_turn where connected_account_id = $1`, [loja.contaId]))[0];
  /** A vez da loja já: a rotina olha de 15 em 15 minutos; o teste chama na hora que quer. */
  const rodar = async (quando: Date) => {
    await ownerQuery(`update liame.marketing_summary_turn set next_at = $2 where connected_account_id = $1`, [loja.contaId, quando.toISOString()]);
    return rotina.executarLote(5, { tenantIds: [e.tenantId] }, quando);
  };
  const enviar = (quando: Date) => rotina.enviarLote(10, { tenantIds: [e.tenantId] }, quando);
  /** A credencial da loja pelo clique (`regem_ligacao`), com as permissões que o presidente liberou. */
  const guardarCredencial = async (escopos: string[]) => {
    const credencial = JSON.stringify({ tipo: 'regem_ligacao', lojas: [{ loja_id: loja.externo, ligacao: ligacao.chave, prefixo: ligacao.prefixo, escopos }], obtido_em: AGORA.toISOString() });
    const segredo = await withTenant(database.db, e.tenantId, (tx) => vault.putSecret(tx, { tenantId: e.tenantId, purpose: 'oauth_regem', plaintext: credencial }));
    await ownerQuery(`update liame.connected_account set credential_secret_id = $2 where id = $1`, [loja.contaId, segredo]);
  };

  beforeAll(async () => {
    await runMigrations({ connectionString: OWNER_URL, dir: resolve(process.cwd(), '../../packages/database/migrations') });
    servidor = createServer((req, res) => {
      const partes: Buffer[] = [];
      req.on('data', (d: Buffer) => partes.push(d));
      req.on('end', () => {
        const texto = Buffer.concat(partes).toString('utf8');
        const url = new URL(req.url ?? '/', base);
        let r: Resposta;
        if (url.pathname === '/dmsid/oidc/token' && req.method === 'POST') {
          const token = `tok-${randomUUID()}`;
          regem.tokens.set(token, (new URLSearchParams(texto).get('scope') ?? '').split(' ').filter(Boolean));
          r = { status: 200, corpo: { access_token: token, token_type: 'Bearer', expires_in: 3600 } };
        } else if (url.pathname === '/regem/marketing/resumo' && req.method === 'POST') r = marketing(req.headers, texto);
        else r = problema(404, 'nao-encontrado');
        res.writeHead(r.status, { 'content-type': r.problema ? 'application/problem+json' : 'application/json' });
        res.end(JSON.stringify(r.corpo));
      });
    });
    await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok));
    base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
    api = await startApi();
    await resetIpRateLimits();
    database = api.app.get(DATABASE);
    vault = api.app.get(VaultService);
    const doApp: AppConfig = api.app.get(APP_CONFIG);
    config = { ...doApp, appUrl: ORIGEM, produtos: { ...doApp.produtos, regemApiUrl: `${base}/regem` }, dmsId: { emissor: `${base}/dmsid/oidc`, aplicativo: APLICATIVO, segredo: VALOR_DO_APLICATIVO } };
    const leitura = new LeituraDoResumoMister(api.app.get(PlanoDeConteudoService), api.app.get(AjusteDoPlanoService), api.app.get(CampanhasDoPlanoService), api.app.get(SugestoesDeCampanhaService));
    rotina = new ResumoMisterRotina(database, config, vault, api.app.get(FlagService), leitura, api.app.get(ConteudoService));

    const email = uniqueEmail('resumo-mister');
    const s = await signupAndLogin(api, email, 'Mister Burgers do resumo');
    await enableMfa(api, s.cookie);
    const tenantId = s.me.active_organization_id as string;
    const brandId = (await ownerQuery<{ id: string }>(`select id from liame.brand where tenant_id = $1 limit 1`, [tenantId]))[0]!.id;
    const userId = (await ownerQuery<{ id: string }>(`select id from liame.app_user where email = $1`, [email]))[0]!.id;
    e = { cookie: s.cookie, tenantId, brandId, userId };
    const l = await lojaComCardapio(e, 'Centro', null);
    await ownerQuery(`update liame.unit set timezone = $2 where id = $1`, [l.unitId, SP]);
    const externo = (await ownerQuery<{ external_id: string }>(`select external_id from liame.connected_account where id = $1`, [l.contaId]))[0]!.external_id;
    loja = { ...l, externo };
    regem.ligacoes.set(ligacao.chave, externo);
    regem.liberadas.set(externo, [...PERMISSOES_DA_ESCRITA, 'marketing.resumo.enviar']);
    await guardarCredencial([...PERMISSOES_DA_ESCRITA, 'atendimento.canais.ler', 'marketing.resumo.enviar']);
    // O plano aprovado de 23/11 a 13/12, com 3 itens na semana de 23 a 29/11 e 1 na seguinte.
    planId = randomUUID();
    await ownerQuery(
      `insert into liame.content_plan (id, tenant_id, brand_id, unit_id, status, from_day, to_day, objective, channels, mix, content_hash, approved_by, approved_at, created_by)
       values ($1, $2, $3, $4, 'aprovado', '2026-11-23', '2026-12-22', 'engajamento', '["instagram"]'::jsonb, '{"reels": 2, "carrossel": 2, "foto": 4, "story": 0}'::jsonb, $5, $6, '2026-11-20T12:00:00Z', $6)`,
      [planId, tenantId, brandId, l.unitId, 'a'.repeat(64), userId],
    );
    const itens: [string, string, string][] = [
      ['2026-11-23', '12:00', 'foto'],
      ['2026-11-25', '19:00', 'reels'],
      ['2026-11-27', '12:00', 'foto'],
      ['2026-12-01', '12:00', 'carrossel'],
    ];
    for (const [n, [dia, hora, formato]] of itens.entries()) {
      await ownerQuery(
        `insert into liame.content_plan_item (id, tenant_id, plan_id, position, day, time_local, format, pillar, metric, photo_to_produce, idea, why, status, checks)
         values ($1, $2, $3, $4, $5::date, $6::time, $7, 'produto', 'alcance', '{"what": "O TRIO 08 de perto", "format": "foto", "due": "2026-11-20"}'::jsonb,
                 'O TRIO 08 da casa', 'O produto do plano.', 'aprovado', '[]'::jsonb)`,
        [randomUUID(), tenantId, planId, n, dia, hora, formato],
      );
    }
    await ligarFlagDaEmpresa(api, 'plano_conteudo', tenantId, true);
    // O Instagram da marca e a Página, com o que a rotina da região grava: a série dos seguidores (1.000 no domingo antes
    // da semana, 1.021 no último dia dela, e dias de fora que não podem entrar) e, na última leitura, os toques no perfil
    // (Instagram) e as visitas à Página, que NÃO são as visitas ao perfil do Instagram e não podem ir no lugar delas. A
    // Página foi lida depois: sem o filtro do Instagram, a série dela (+400) viria primeiro.
    for (const [provider, nome, lidaEm] of [
      ['instagram', '@misterburgers', '2026-11-29T15:00:00Z'],
      ['facebook_page', 'Mister Burgers', '2026-11-29T16:00:00Z'],
    ] as const) {
      const conta = randomUUID();
      await ownerQuery(
        `insert into liame.connected_account (id, tenant_id, brand_id, provider, external_id, name, currency, timezone) values ($1, $2, $3, $4, $5, $6, null, null)`,
        [conta, tenantId, brandId, provider, String(Date.now()) + String(Math.floor(Math.random() * 1e6)).padStart(6, '0'), nome],
      );
      await ownerQuery(
        `insert into liame.social_audience (connected_account_id, tenant_id, brand_id, provider, day_from, day_to, followers, follows, unfollows, taps, page_views, read_at)
         values ($1, $2, $3, $4, '2026-11-01', '2026-11-28', 1021, null, null, $5::jsonb, $6, $7::timestamptz)`,
        [conta, tenantId, brandId, provider, provider === 'instagram' ? JSON.stringify({ como_chegar: 40, ligar: 30, mensagem: 20, outros: 10 }) : null, provider === 'instagram' ? null : 310, lidaEm],
      );
      const serie: [string, number][] =
        provider === 'instagram'
          ? [
              ['2026-11-21', 990],
              ['2026-11-22', 1000],
              ['2026-11-25', 1010],
              ['2026-11-29', 1021],
              ['2026-11-30', 1030],
            ]
          : [
              ['2026-11-22', 500],
              ['2026-11-29', 900],
            ];
      for (const [dia, seguidores] of serie) {
        await ownerQuery(`insert into liame.social_follower_daily (connected_account_id, tenant_id, brand_id, provider, day, followers) values ($1, $2, $3, $4, $5::date, $6)`, [
          conta,
          tenantId,
          brandId,
          provider,
          dia,
          seguidores,
        ]);
      }
    }
  }, 120_000);

  afterAll(async () => {
    await api?.close();
    await new Promise((ok) => servidor?.close(ok));
  });

  it('com a função resumo_mister desligada, nada é gerado nem enviado', async () => {
    expect(await rotina.abrir(500, AGORA, { tenantIds: [e.tenantId] })).toBe(1);
    const [v] = await rodar(AGORA);
    expect(v?.situacao).toBe('desligada');
    await enviar(AGORA);
    expect(await linhas()).toBe(0);
    expect(regem.recebidos).toHaveLength(0);
    expect((await vez())?.last_state).toBe('desligada');
  });

  it('o resumo da semana nasce na segunda às 07:00 no fuso da loja (antes, não), uma vez só', async () => {
    await ligarFlagDaEmpresa(api, 'resumo_mister', e.tenantId, true);
    // 06:30 em São Paulo (09:30 em UTC): nada devido.
    expect((await rodar(mais(-60)))[0]?.situacao).toBe('feito');
    expect(await linha('semana')).toBeUndefined();
    await rodar(AGORA);
    expect((await linha('semana', '2026-11-23'))?.status).toBe('pendente');
    await rodar(mais(1));
    expect((await ownerQuery<{ n: number }>(`select count(*)::int as n from liame.marketing_summary_dispatch where connected_account_id = $1 and kind = 'semana'`, [loja.contaId]))[0]!.n).toBe(1);
  }, 60_000);

  it('o corpo segue o formato do Regem, com os números das telas do plano; os blocos sem número ficam de fora com o motivo', async () => {
    const [r] = await enviar(AGORA);
    expect(r?.situacao).toBe('gravado');
    const corpo = regem.recebidos.at(-1)!;
    expect(problemasDoCorpo(corpo, ORIGEM)).toEqual([]);
    expect(corpo).toMatchObject({ formato: 1, tipo: 'semana', referencia: '2026-11-23', periodo: { de: '2026-11-23', ate: '2026-11-29' }, gerado_em: AGORA.toISOString() });
    const blocos = corpo.blocos as Record<string, Record<string, unknown>>;
    // A · o calendário da tela (`GET /v1/content/plans/{id}`): os itens da semana por formato.
    const detalhe = await api.call('GET', `/v1/content/plans/${planId}`, { cookie: e.cookie });
    expect(detalhe.status).toBe(200);
    const daSemana = (detalhe.body as { items: { day: string; format: string; status: string }[] }).items.filter((i) => i.day >= '2026-11-23' && i.day <= '2026-11-29' && i.status !== 'tirado');
    const plano = blocos.plano as { formatos: { formato: string; planejados: number; atrasados: number }[]; proximos_7_dias: unknown[]; link: string };
    expect(Object.fromEntries(plano.formatos.map((f) => [f.formato, f.planejados]))).toEqual(
      daSemana.reduce<Record<string, number>>((m, i) => ({ ...m, [i.format]: (m[i.format] ?? 0) + 1 }), {}),
    );
    // A hora passou e nenhuma peça saiu: os três atrasaram.
    expect(plano.formatos.reduce((s, f) => s + f.atrasados, 0)).toBe(3);
    expect(plano.proximos_7_dias).toEqual([{ dia: '2026-12-01', formato: 'carrossel', quantidade: 1 }]);
    expect(plano.link).toBe(`${ORIGEM}/agenda/plano?plano=${planId}`);
    // D · o cartão "As campanhas do plano" (`GET /v1/content/plans/{id}/campaigns`), em centavos.
    const cartao = (await api.call('GET', `/v1/content/plans/${planId}/campaigns`, { cookie: e.cookie })).body as { campaigns: { totals: { spend_micros: number; orders: number } } };
    expect(blocos.campanhas).toMatchObject({ verba_gasta_centavos: Math.round(cartao.campaigns.totals.spend_micros / 10_000), pedidos: cartao.campaigns.totals.orders, itens: [] });
    // G · as datas da tela (`GET /v1/content/dates`) dos próximos 14 dias.
    const datas = (await api.call('GET', `/v1/content/dates?brand_id=${e.brandId}&from=2026-11-30&to=2026-12-13`, { cookie: e.cookie })).body as { dates: { day: string; name: string }[] };
    expect((blocos.agenda as { itens: { data: string; nome: string }[] }).itens.filter((i) => i.data >= '2026-11-30').map((i) => [i.data, i.nome])).toEqual(
      [...datas.dates].sort((a, b) => a.day.localeCompare(b.day)).map((d) => [d.day, d.name]),
    );
    // C · nenhum post saiu: zero pedidos pelo link (zero de verdade, a conta de Resultados).
    expect(blocos.vendas).toEqual({ pedidos: 0, receita_centavos: 0, cupons_usados: 0, produto_destacado: null });
    // B · vai com o que existe: nenhum item medido; os seguidores ganhos do Instagram pela série da região (1.021 no dia 29
    // menos 1.000 no dia 22; a Página não entra); as visitas ao perfil nulas — nunca os toques (100) nem as visitas à
    // Página (310) no lugar — com o motivo na fila.
    expect(blocos.desempenho).toEqual({ formatos: [], seguidores_ganhos: 21, visitas_perfil: null, melhores: [], piores: [], comparacao: null });
    // E: o plano foi pedido sem meta; o bloco fica de fora, com o motivo na fila (com a meta, `test/db/meta-do-plano.spec.ts`).
    expect(blocos.objetivo).toBeUndefined();
    const l = (await linha('semana', '2026-11-23'))!;
    expect(l.missing).toMatchObject({ 'desempenho.visitas_perfil': 'metrica_de_visitas_descontinuada_pela_meta', objetivo: 'sem_meta_no_plano' });
    expect(Object.keys(l.missing).filter((k) => k === 'desempenho' || k === 'desempenho.seguidores_ganhos')).toEqual([]);
    expect([l.status, l.regem_id !== null, l.next_at]).toEqual(['gravado', true, null]);
    // Nunca o token nem a ligação no corpo.
    expect(JSON.stringify(corpo)).not.toContain(ligacao.chave);
  }, 60_000);

  it('a falha passageira espera e conta a tentativa; "enviado" só com o 200; a repetição é idempotente', async () => {
    // Terça, 07:30: a atualização do dia (de segunda até ontem).
    const terca = new Date('2026-12-01T10:30:00Z');
    await rodar(terca);
    expect((await linha('dia', '2026-11-30'))?.status).toBe('pendente');
    regem.falhas.push(problema(503, 'integracao-parada'));
    expect((await enviar(terca)).map((x) => x.situacao)).toEqual(['esperando']);
    let l = (await linha('dia', '2026-11-30'))!;
    expect([l.status, l.attempts, l.last_error, l.regem_id]).toEqual(['pendente', 1, 'transitorio', null]);
    expect(new Date(l.next_at!).toISOString()).toBe(mais(5, terca).toISOString());
    // Antes da hora, nada sai.
    expect(await enviar(mais(4, terca))).toEqual([]);
    expect((await enviar(mais(6, terca))).map((x) => x.situacao)).toEqual(['gravado']);
    l = (await linha('dia', '2026-11-30'))!;
    const primeiro = l.regem_id;
    expect(l.status).toBe('gravado');
    // A resposta se perdeu (a linha volta a pendente): o mesmo corpo de novo, a mesma resposta do Regem, nada em dobro.
    const guardadosAntes = regem.guardados.size;
    await ownerQuery(`update liame.marketing_summary_dispatch set status = 'pendente', next_at = $2, sent_at = null where id = $1`, [l.id, mais(7, terca).toISOString()]);
    expect((await enviar(mais(7, terca))).map((x) => x.situacao)).toEqual(['gravado']);
    expect((await linha('dia', '2026-11-30'))?.regem_id).toBe(primeiro);
    expect(regem.guardados.size).toBe(guardadosAntes);
    expect(regem.recebidos.at(-1)).toEqual(regem.recebidos.at(-2));
  }, 60_000);

  it('o 403 permissao-retirada para a loja, sem alarde, até a credencial mudar; depois o aviso sai', async () => {
    const t = new Date('2026-12-01T12:00:00Z');
    // A conta do Instagram da marca desconectada: o aviso abre na hora.
    const ig = randomUUID();
    await ownerQuery(
      `insert into liame.connected_account (id, tenant_id, brand_id, provider, external_id, name, currency, timezone, status)
       values ($1, $2, $3, 'instagram', $4, 'Instagram da marca', 'BRL', $5, 'desconectada')`,
      [ig, e.tenantId, e.brandId, `1789${Date.now()}`, SP],
    );
    regem.liberadas.set(loja.externo, [...PERMISSOES_DA_ESCRITA]);
    await rodar(t);
    const chave = `conta-desconectada:instagram:${ig}`;
    expect((await linha('aviso', chave))?.status).toBe('pendente');
    expect((await enviar(t)).map((x) => x.situacao)).toEqual(['sem_permissao']);
    expect((await linha('aviso', chave))?.last_error).toBe('permissao_retirada');
    expect((await vez())?.paused_at).not.toBeNull();
    // Parada: a vez seguinte não gera nem manda nada.
    const recebidos = regem.recebidos.length;
    expect((await rodar(mais(20, t)))[0]?.situacao).toBe('parada');
    expect(await enviar(mais(20, t))).toEqual([]);
    expect(regem.recebidos.length).toBe(recebidos);
    // O presidente libera de novo pelo clique: outra ligação, a credencial muda, e o aviso volta à fila e sai.
    ligacao = gerarChave('lg', 'regem');
    regem.ligacoes.set(ligacao.chave, loja.externo);
    regem.liberadas.set(loja.externo, [...PERMISSOES_DA_ESCRITA, 'marketing.resumo.enviar']);
    await guardarCredencial([...PERMISSOES_DA_ESCRITA, 'marketing.resumo.enviar']);
    expect((await rodar(mais(40, t)))[0]?.situacao).toBe('feito');
    expect((await enviar(mais(40, t))).map((x) => x.situacao)).toEqual(['gravado']);
    expect(regem.recebidos.at(-1)).toMatchObject({ tipo: 'aviso', referencia: chave, aviso: { tipo: 'conta_desconectada', situacao: 'aberto', conta: 'instagram', link: `${ORIGEM}/contas` } });
    // A conta volta: o aviso fecha pela mesma chave.
    await ownerQuery(`update liame.connected_account set status = 'ativa' where id = $1`, [ig]);
    await rodar(mais(60, t));
    expect((await enviar(mais(60, t))).map((x) => x.situacao)).toEqual(['gravado']);
    expect(regem.recebidos.at(-1)).toMatchObject({ tipo: 'aviso', referencia: chave, aviso: { situacao: 'fechado', ate: mais(60, t).toISOString() } });
  }, 60_000);

  it('o 409 e o 422 do Regem viram recusa visível para a distribuição, sem nova tentativa; o corpo fora do formato não sai', async () => {
    const quarta = new Date('2026-12-02T10:30:00Z');
    await rodar(quarta);
    regem.falhas.push(problema(409, 'resumo-em-conflito', 'O Regem já tem este resumo com outro conteúdo.'));
    expect((await enviar(quarta)).map((x) => x.situacao)).toEqual(['recusado']);
    const l = (await linha('dia', '2026-12-01'))!;
    expect([l.status, l.last_error, l.error_detail, l.next_at]).toEqual(['recusado', 'resumo-em-conflito', 'O Regem já tem este resumo com outro conteúdo.', null]);
    // O corpo que o Regem recusaria (um campo de cliente plantado) não sai: a conferência antes do envio o barra.
    const quinta = new Date('2026-12-03T10:30:00Z');
    await rodar(quinta);
    const d = (await linha('dia', '2026-12-02'))!;
    const torto = { ...d.body, blocos: { ...(d.body.blocos as object), vendas: { pedidos: 1, receita_centavos: 100, cupons_usados: 0, cliente: { telefone: '21999990000' } } } };
    await ownerQuery(`update liame.marketing_summary_dispatch set body = $2::jsonb where id = $1`, [d.id, JSON.stringify(torto)]);
    const antes = regem.recebidos.length;
    expect((await enviar(quinta)).map((x) => x.situacao)).toEqual(['recusado']);
    expect((await linha('dia', '2026-12-02'))?.last_error).toBe('corpo_fora_do_formato');
    expect(regem.recebidos.length).toBe(antes);
  }, 60_000);

  it('AG0, B5 e D-AG-19 · o plano acabando abre 14 dias antes com os dois prazos, fecha com o próximo pedido e volta como caso novo quando ele falha ou é recusado, uma vez por volta', async () => {
    // O plano vai até 22/12: o prazo é a meia-noite que abre 23/12 em São Paulo (o Regem escreve o último dia, 22/12, e
    // escolhe o dia e a hora de falar); o dia de decidir é 17/12 (a folga das peças).
    const C = `plano-acabando:${planId}`;
    const PRAZO = '2026-12-23T03:00:00.000Z';
    const DECIDIR = '2026-12-17';
    const doPlano = () =>
      regem.recebidos
        .filter((r) => r.tipo === 'aviso' && (r.referencia === C || String(r.referencia).startsWith(`${C}:`)))
        .map((r) => [r.referencia, (r.aviso as { situacao: string }).situacao]);
    const ultimoDe = (referencia: string) => regem.recebidos.filter((r) => r.referencia === referencia).at(-1);
    const volta = async (iso: string) => {
      await rodar(new Date(iso));
      await enviar(new Date(iso));
    };
    // O próximo plano pedido pela pessoa (montando, de 23 a 29/12).
    const pedirOProximo = async () => {
      const id = randomUUID();
      await ownerQuery(
        `insert into liame.content_plan (id, tenant_id, brand_id, unit_id, status, from_day, to_day, objective, channels, mix, created_by)
         values ($1, $2, $3, $4, 'montando', '2026-12-23', '2026-12-29', 'engajamento', '["instagram"]'::jsonb, '{"reels": 1, "carrossel": 1, "foto": 2, "story": 0}'::jsonb, $5)`,
        [id, e.tenantId, e.brandId, loja.unitId, e.userId],
      );
      return id;
    };
    // Segunda, 07/12, 23:50 em São Paulo: faltam 15 dias para o último, ainda não.
    await volta('2026-12-08T02:50:00Z');
    expect(doPlano()).toEqual([]);
    // Terça, 08/12, 00:05: faltam 14 dias e nenhum plano foi pedido depois deste — abre, com o instante do fim e o dia de decidir.
    await volta('2026-12-08T03:05:00Z');
    expect(doPlano()).toEqual([[C, 'aberto']]);
    expect(ultimoDe(C)).toMatchObject({ tipo: 'aviso', aviso: { tipo: 'plano_acabando', situacao: 'aberto', prazo: PRAZO, decidir_ate: DECIDIR, link: `${ORIGEM}/agenda/plano?plano=${planId}` } });
    // As leituras seguintes não mandam de novo.
    await volta('2026-12-08T13:00:00Z');
    await volta('2026-12-08T13:15:00Z');
    expect(doPlano()).toEqual([[C, 'aberto']]);
    // O próximo plano pedido: o aviso fecha.
    const primeiro = await pedirOProximo();
    await volta('2026-12-08T15:00:00Z');
    expect(doPlano()).toEqual([
      [C, 'aberto'],
      [C, 'fechado'],
    ]);
    // O pedido falhou: o aviso volta como caso novo (`:1`), porque o Regem não reabre a referência que fechou; uma vez só,
    // nas voltas seguintes nada sai de novo.
    await ownerQuery(`update liame.content_plan set status = 'falhou', error = 'O plano não ficou pronto.' where id = $1`, [primeiro]);
    await volta('2026-12-08T18:00:00Z');
    await volta('2026-12-08T18:15:00Z');
    await volta('2026-12-08T22:00:00Z');
    expect(doPlano()).toEqual([
      [C, 'aberto'],
      [C, 'fechado'],
      [`${C}:1`, 'aberto'],
    ]);
    expect(ultimoDe(`${C}:1`)).toMatchObject({ aviso: { tipo: 'plano_acabando', situacao: 'aberto', prazo: PRAZO, desde: '2026-12-08T18:00:00.000Z' } });
    // Pedido de novo (fecha) e recusado (volta como `:2`), uma vez.
    const segundo = await pedirOProximo();
    await volta('2026-12-09T13:00:00Z');
    await ownerQuery(`update liame.content_plan set status = 'recusado' where id = $1`, [segundo]);
    await volta('2026-12-09T14:00:00Z');
    await volta('2026-12-09T14:15:00Z');
    expect(doPlano()).toEqual([
      [C, 'aberto'],
      [C, 'fechado'],
      [`${C}:1`, 'aberto'],
      [`${C}:1`, 'fechado'],
      [`${C}:2`, 'aberto'],
    ]);
    // O plano acabou sem o próximo: o aviso fecha depois do prazo (o Regem, vendo o prazo vencido, fecha calado).
    await volta('2026-12-23T03:05:00Z');
    expect(doPlano().at(-1)).toEqual([`${C}:2`, 'fechado']);
    expect(ultimoDe(`${C}:2`)).toMatchObject({ aviso: { situacao: 'fechado', prazo: PRAZO, ate: '2026-12-23T03:05:00.000Z' } });
    // Na fila, uma linha por volta do caso, todas entregues.
    const fila = await ownerQuery<{ reference: string; notice_state: string; status: string }>(
      `select reference, notice_state, status from liame.marketing_summary_dispatch where connected_account_id = $1 and kind = 'aviso' and reference like $2 order by reference`,
      [loja.contaId, `${C}%`],
    );
    expect(fila.map((l) => [l.reference, l.notice_state, l.status])).toEqual([
      [C, 'fechado', 'gravado'],
      [`${C}:1`, 'fechado', 'gravado'],
      [`${C}:2`, 'fechado', 'gravado'],
    ]);
  }, 120_000);
});
