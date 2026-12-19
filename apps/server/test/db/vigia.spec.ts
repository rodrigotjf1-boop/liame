import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { createDatabase, type Database, runMigrations } from '@liame/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { HubDms } from '../../src/connectors/dms/hub.js';
import { LEITURA_DO_VIGIA, TIPO_NO_HUB, VigiaService } from '../../src/worker/vigia.service.js';
import { ownerQuery } from '../helpers/api.js';
import { APP_URL, hasDb, OWNER_URL } from './env.js';

// A2 · G8: a rotina diária do Vigia com o banco real e as páginas simuladas (nenhuma chamada sai para a
// internet): fonte nova vira base, trecho mudado vira registro e alerta, fonte que falha vira alerta,
// calendário de versões e avisos de descontinuação geram um alerta por etapa, sem repetir.

describe.skipIf(!hasDb)('vigia de integrações', () => {
  let database: Database;
  let vigia: VigiaService;
  const marca = randomUUID().slice(0, 8);
  const PROVIDER = `teste_vigia_${marca}`;
  const fonteBoa = { id: randomUUID(), url: `https://developers.google.com/teste-vigia/${marca}/changelog` };
  const fonteRuim = { id: randomUUID(), url: `https://developers.facebook.com/teste-vigia/${marca}/fora` };
  const fonteIdioma = { id: randomUUID(), url: `https://developers.facebook.com/teste-vigia/${marca}/idioma` };
  const inicio = new Date();
  let paginaBoa = '<h2>v1</h2><p>Primeira versão.</p><h2>Limites</h2><p>100 por hora.</p>';
  let paginaIdioma = '<html lang="en"><h2>Changelog</h2><p>v1 is out.</p></html>';
  // O que foi ao hub (B3): o cliente falso só anota.
  const noHub: { tipo: string; mensagem: string; lugar: string }[] = [];
  const hub = { erro: (e: { tipo: string; mensagem: string; lugar: string }) => noHub.push(e) } as unknown as HubDms;
  // As páginas das fontes da migration que um teste troca (a da Anthropic, no teste dos modelos).
  const paginas = new Map<string, string>();

  const buscar = async (url: string) => {
    if (url === fonteRuim.url) throw new Error('HTTP 503');
    if (url === fonteBoa.url) return paginaBoa;
    if (url === fonteIdioma.url) return paginaIdioma;
    // Fontes cadastradas pela migration: conteúdo fixo, sem rede.
    return paginas.get(url) ?? '<h2>Versões</h2><p>Sem mudança.</p>';
  };
  const alertas = (filtro: string, params: unknown[]) =>
    ownerQuery<{ kind: string; stage: string; api_version: string; message: string; due_date: string | null }>(
      `select kind, stage, api_version, message, due_date::text as due_date from liame.watch_alert where ${filtro} order by kind, stage`,
      params,
    );

  beforeAll(async () => {
    await runMigrations({ connectionString: OWNER_URL, dir: resolve(process.cwd(), '../../packages/database/migrations') });
    database = createDatabase({ connectionString: APP_URL, max: 2, applicationName: 'liame-test' });
    vigia = new VigiaService(database, hub);
    await ownerQuery(
      `insert into liame.watch_source (id, provider, kind, title, url)
       values ($1, $3, 'changelog', 'Teste: changelog', $2), ($4, $3, 'changelog', 'Teste: fora do ar', $5), ($6, $3, 'changelog', 'Teste: idioma', $7)`,
      [fonteBoa.id, fonteBoa.url, PROVIDER, fonteRuim.id, fonteRuim.url, fonteIdioma.id, fonteIdioma.url],
    );
    // O que o "Liame usa" deste provider de teste: a v1 (sem data de fim: não entra no calendário).
    await ownerQuery(
      `insert into liame.connector_capability (provider, capability, api_version, source_url, verified_at) values ($1, 'entities', 'v1', 'https://developers.google.com/teste-vigia', '2026-09-26')`,
      [PROVIDER],
    );
  });
  afterAll(async () => {
    await ownerQuery(`delete from liame.watch_source where provider = $1`, [PROVIDER]);
    // Alertas que a rotina criou durante o teste (inclusive das versões reais, a partir de avisos que outros testes gravam).
    await ownerQuery(`delete from liame.watch_alert where provider = $1 or created_at >= $2`, [PROVIDER, inicio.toISOString()]);
    await ownerQuery(`delete from liame.api_deprecation_notice where provider = $1`, [PROVIDER]);
    await ownerQuery(`delete from liame.connector_capability where provider = $1`, [PROVIDER]);
    await database?.close();
  });

  it('fonte nova vira base; trecho mudado vira registro com o texto novo e um alerta por dia', async () => {
    const r1 = await vigia.rodar(new Date('2026-09-26T06:10:00Z'), buscar);
    expect(r1.lidas).toBe(r1.fontes - 1);
    const [base] = await ownerQuery<{ sections: { titulo: string }[] }>(`select sections from liame.watch_snapshot where source_id = $1`, [fonteBoa.id]);
    expect(base!.sections.map((s) => s.titulo)).toEqual(['v1', 'Limites']);
    expect(await ownerQuery(`select 1 from liame.watch_change where source_id = $1`, [fonteBoa.id])).toHaveLength(0);

    paginaBoa = '<h2>v1</h2><p>Primeira versão.</p><h2>Limites</h2><p>60 por hora.</p><h2>v2</h2><p>Nova versão; a v1 termina em 01/12/2026.</p>';
    await vigia.rodar(new Date('2026-09-27T06:10:00Z'), buscar);
    const mudancas = await ownerQuery<{ section_title: string; change: string; excerpt: string }>(
      `select section_title, change, excerpt from liame.watch_change where source_id = $1 order by section_title`,
      [fonteBoa.id],
    );
    expect(mudancas).toEqual([
      { section_title: 'Limites', change: 'alterado', excerpt: '60 por hora.' },
      { section_title: 'v2', change: 'novo', excerpt: 'Nova versão; a v1 termina em 01/12/2026.' },
    ]);
    // os dois ficam no registro; só o que cita o que o Liame usa (a v1) vira alerta
    const mudou = await alertas(`kind = 'fonte_mudou' and api_version = $1`, [fonteBoa.id]);
    expect(mudou).toEqual([
      expect.objectContaining({
        stage: '2026-09-27',
        message: '1 trecho(s) que citam o que o Liame usa (v1) mudaram em "Teste: changelog": "v2". Revisar o impacto nos conectores.',
      }),
    ]);
    // e foi ao hub, uma vez, depois do commit
    expect(noHub.filter((e) => e.mensagem.includes('"Teste: changelog"'))).toEqual([
      { origem: 'rotina', tipo: TIPO_NO_HUB, mensagem: mudou[0]!.message, lugar: `vigia fonte_mudou ${PROVIDER}` },
    ]);
  });

  // Logo depois do primeiro: conta as rodadas dele (os testes seguintes rodam o Vigia outras vezes).
  it('fonte que falha 3 vezes seguidas vira alerta (um por dia)', async () => {
    // A primeira falha já aconteceu no teste anterior (2 rodadas): esta é a terceira.
    await vigia.rodar(new Date('2026-09-28T06:10:00Z'), buscar);
    await vigia.rodar(new Date('2026-09-28T07:10:00Z'), buscar);
    const [fonte] = await ownerQuery<{ failures: number; last_error: string }>(`select failures, last_error from liame.watch_source where id = $1`, [fonteRuim.id]);
    expect(fonte).toEqual({ failures: 4, last_error: 'HTTP 503' });
    expect(await alertas(`kind = 'fonte_falhou' and api_version = $1`, [fonteRuim.id])).toEqual([
      expect.objectContaining({ stage: '2026-09-28', message: 'O Vigia não conseguiu ler "Teste: fora do ar" 3 vezes seguidas (HTTP 503).' }),
    ]);
    // e o alerta da fonte também vai ao hub
    expect(noHub.filter((e) => e.lugar === `vigia fonte_falhou ${PROVIDER}`)).toHaveLength(1);
  });

  it('o trecho que não cita o que o Liame usa fica só no registro, sem alerta nem hub', async () => {
    const antes = noHub.length;
    paginaBoa = paginaBoa.replace('60 por hora.', '30 por hora.');
    await vigia.rodar(new Date('2026-09-29T06:10:00Z'), buscar);
    expect(await ownerQuery(`select 1 from liame.watch_change where source_id = $1 and section_title = 'Limites' and excerpt = '30 por hora.'`, [fonteBoa.id])).toHaveLength(1);
    expect(await alertas(`kind = 'fonte_mudou' and api_version = $1 and stage = '2026-09-29'`, [fonteBoa.id])).toEqual([]);
    expect(noHub.slice(antes).filter((e) => e.lugar === `vigia fonte_mudou ${PROVIDER}`)).toEqual([]);
  });

  it('a página em outro idioma não conclui nada: a base fica e conta como falha da fonte', async () => {
    await vigia.rodar(new Date('2026-09-29T06:10:00Z'), buscar);
    const [base] = await ownerQuery<{ content_hash: string; leitura: string }>(`select content_hash, leitura from liame.watch_snapshot where source_id = $1`, [fonteIdioma.id]);
    expect(base!.leitura).toBe(LEITURA_DO_VIGIA);

    // como a Meta respondia sem pedir o idioma: a mesma página, em chinês
    paginaIdioma = '<html lang="zh-Hans"><h2>更新日志</h2><p>v1 已发布。</p></html>';
    await vigia.rodar(new Date('2026-09-30T06:10:00Z'), buscar);
    const [fonte] = await ownerQuery<{ failures: number; last_error: string }>(`select failures, last_error from liame.watch_source where id = $1`, [fonteIdioma.id]);
    expect(fonte).toEqual({ failures: 1, last_error: 'a página veio em outro idioma (zh-Hans)' });
    const [depois] = await ownerQuery<{ content_hash: string }>(`select content_hash from liame.watch_snapshot where source_id = $1`, [fonteIdioma.id]);
    expect(depois!.content_hash).toBe(base!.content_hash);
    expect(await ownerQuery(`select 1 from liame.watch_change where source_id = $1`, [fonteIdioma.id])).toHaveLength(0);
  });

  it('a base de antes da leitura em inglês vira a base nova uma vez, sem registro nem alerta', async () => {
    paginaIdioma = '<html lang="en"><h2>Changelog</h2><p>v1 is out.</p></html>';
    // a base como as de produção antes da 0209: outros trechos (em português) e sem a marca
    await ownerQuery(`update liame.watch_snapshot set sections = '[{"titulo":"Registro de alterações","hash":"${'a'.repeat(64)}"}]'::jsonb, leitura = null where source_id = $1`, [fonteIdioma.id]);
    const antes = noHub.length;
    await vigia.rodar(new Date('2026-10-01T06:10:00Z'), buscar);
    expect(await ownerQuery(`select 1 from liame.watch_change where source_id = $1`, [fonteIdioma.id])).toHaveLength(0);
    expect(await alertas(`kind = 'fonte_mudou' and api_version = $1`, [fonteIdioma.id])).toEqual([]);
    const [base] = await ownerQuery<{ sections: { titulo: string }[]; leitura: string }>(`select sections, leitura from liame.watch_snapshot where source_id = $1`, [fonteIdioma.id]);
    expect(base).toEqual({ sections: [expect.objectContaining({ titulo: 'Changelog' })], leitura: LEITURA_DO_VIGIA });
    expect(noHub.slice(antes).filter((e) => e.lugar === `vigia fonte_mudou ${PROVIDER}`)).toEqual([]);

    // da próxima vez, já compara
    paginaIdioma = '<html lang="en"><h2>Changelog</h2><p>v1 is out; v1 ends soon.</p></html>';
    await vigia.rodar(new Date('2026-10-02T06:10:00Z'), buscar);
    expect(await alertas(`kind = 'fonte_mudou' and api_version = $1`, [fonteIdioma.id])).toEqual([expect.objectContaining({ stage: '2026-10-02' })]);
  });

  it('na Anthropic, o que o Liame usa são os modelos das rotas ativas', async () => {
    const [rota] = await ownerQuery<{ model: string }>(`select model from liame.ai_model_route where status = 'ativa' and provider = 'anthropic' order by model limit 1`);
    expect(rota).toBeDefined();
    const [fonte] = await ownerQuery<{ id: string; url: string }>(`select id, url from liame.watch_source where provider = 'anthropic' and active`);
    paginas.set(fonte!.url, '<html lang="en-US"><h2>Model status</h2><p>Nothing retired.</p></html>');
    await vigia.rodar(new Date('2026-10-03T06:10:00Z'), buscar);
    paginas.set(fonte!.url, `<html lang="en-US"><h2>Model status</h2><p>${rota!.model} retires on 2027-01-05.</p><h2>Other</h2><p>claude-2-1 retired.</p></html>`);
    await vigia.rodar(new Date('2026-10-04T06:10:00Z'), buscar);
    const [alerta] = await ownerQuery<{ message: string }>(`select message from liame.watch_alert where kind = 'fonte_mudou' and api_version = $1 and stage = '2026-10-04'`, [fonte!.id]);
    expect(alerta!.message).toContain(`(${rota!.model})`);
    expect(alerta!.message).toContain('"Model status"');
    expect(alerta!.message).not.toContain('"Other"');
  });

  it('calendário de versões: uma etapa por vez, sem repetir; aviso de descontinuação vira alerta', async () => {
    await ownerQuery(
      `insert into liame.connector_capability (provider, capability, api_version, source_url, verified_at, sunset_at)
       values ($1, 'accounts', 'v1', 'https://developers.google.com/teste-vigia', '2026-09-26', '2026-11-20')`,
      [PROVIDER],
    );
    await vigia.rodar(new Date('2026-09-26T06:10:00Z'), buscar);
    await vigia.rodar(new Date('2026-09-26T06:10:00Z'), buscar);
    expect(await alertas(`provider = $1 and kind like 'versao%'`, [PROVIDER])).toEqual([
      expect.objectContaining({ kind: 'versao_expirando', stage: '60d', api_version: 'v1', due_date: '2026-11-20', message: 'A versão v1 da API ' + PROVIDER + ' termina em 20/11/2026 (faltam 55 dias). Migrar o conector antes.' }),
    ]);
    await vigia.rodar(new Date('2026-11-21T06:10:00Z'), buscar);
    expect((await alertas(`provider = $1 and kind like 'versao%'`, [PROVIDER])).map((a) => `${a.kind}:${a.stage}`)).toEqual(['versao_expirada:d+1', 'versao_expirando:60d']);

    // Sunset visto numa resposta, mais cedo que o registro: vale a data mais cedo.
    await ownerQuery(
      `insert into liame.api_deprecation_notice (provider, endpoint, api_version, deprecation, sunset, link)
       values ($1, 'properties.get', 'v1', '2026-09-01T00:00:00.000Z', '2026-10-01T00:00:00.000Z', 'https://developers.google.com/teste-vigia/aviso')`,
      [PROVIDER],
    );
    await vigia.rodar(new Date('2026-09-26T06:10:00Z'), buscar);
    const agora = await alertas(`provider = $1`, [PROVIDER]);
    expect(agora.find((a) => a.kind === 'depreciacao_vista')).toMatchObject({ stage: 'properties_get', message: expect.stringContaining('descontinuado desde 2026-09-01; sai do ar em 2026-10-01') });
    expect(agora.find((a) => a.stage === '7d')).toMatchObject({ kind: 'versao_expirando', due_date: '2026-10-01' });
  });
});
