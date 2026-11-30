import { randomUUID } from 'node:crypto';
import { BrandPhoto, BrandPhotosResponse } from '@liame/contracts';
import type { Database } from '@liame/database';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { naTransacaoDaEmpresa } from '../../src/ai/na-empresa.js';
import { currentTx } from '../../src/context/request-context.js';
import { DATABASE } from '../../src/database/database.module.js';
import { FlagService } from '../../src/flags/flag.service.js';
import { postDoGrupo } from '../../src/fotos/biblioteca.js';
import { chaveDaMiniatura, chaveDoVideo } from '../../src/fotos/conferencia.js';
import { ARMAZEM_DE_IMAGENS, type ArmazemNaMemoria } from '../../src/imagens/armazem.js';
import { diaNoFuso } from '../../src/results/fora-do-normal.js';
import { QualidadeDasFotosService } from '../../src/worker/qualidade-das-fotos.service.js';
import { enableMfa, ownerQuery, PASSWORD, resetIpRateLimits, signupAndLogin, startApi, TERMOS, type TestApi, tokenFrom, uniqueEmail } from '../helpers/api.js';
import { fotoGerada, pelaWhatsApp } from '../helpers/fotos-geradas.js';
import { ligarFlagDaEmpresa } from '../helpers/meta-de-mentira.js';
import { hasDb } from './env.js';

// A biblioteca de Fotos por código (PC3, parte 1; `plano-conteudo.md` §6.1 e §12.6; D-PC-36 e D-PC-37; migration 0181),
// contra o Postgres e com o armazenamento da memória (o mesmo da API), com as fotos geradas pelo sharp (nada do Instagram
// nem de cliente). O que se prova aqui:
//   - com a função `plano_conteudo` desligada, nada abre, a lista não traz os campos novos e as correções recusam (409);
//   - ligada, as fotos que já estavam na biblioteca ganham a vez atrás da foto que acaba de entrar (a do envio vai na
//     frente), e a análise grava a luz e a nitidez: a escura e a tremida avisam, a boa não;
//   - "a foto está boa" (só quem muda Fotos; só com aviso) tira os avisos da qualidade, e a análise de novo não os traz;
//   - a mesma foto pelo WhatsApp vira par e grupo; "não é igual" tira o aviso das duas e o grupo, e não volta; a foto
//     diferente não vira par;
//   - a fila: o armazenamento que falha tenta de novo, o arquivo que sumiu sai com o motivo, o vídeo sem capa espera a capa
//     (e a capa o põe de volta, na frente), a função desligada espera 6 horas;
//   - o uso: o post, o carrossel, o Story agendado e o vídeo montado, com o selo da medida do plano, "foi bem / foi mal" e o
//     descanso dos 21 dias com a quase igual do grupo (e a SQL da R4 que o Estrategista e as peças usam);
//   - as regras novas das tabelas (V119).

type Empresa = { cookie: string; tenantId: string; brandId: string; userId: string };
type Analise = {
  photo_id: string;
  status: string;
  priority: number;
  reason: string | null;
  next_at: Date | null;
  light_high: string | null;
  sharpness: string | null;
  similar_group: string | null;
  marked_ok_at: Date | null;
};

const SP = 'America/Sao_Paulo';
const DIA_MS = 86_400_000;
const somar = (dia: string, n: number) => new Date(Date.parse(`${dia}T12:00:00Z`) + n * DIA_MS).toISOString().slice(0, 10);

describe.skipIf(!hasDb)('a biblioteca de Fotos por código: a análise, o quase igual, as correções e o uso (PC3, parte 1)', () => {
  let api: TestApi;
  let database: Database;
  let armazem: ArmazemNaMemoria;
  let servico: QualidadeDasFotosService;

  beforeAll(async () => {
    api = await startApi();
    await resetIpRateLimits();
    database = api.app.get(DATABASE);
    armazem = api.app.get(ARMAZEM_DE_IMAGENS) as ArmazemNaMemoria;
    servico = new QualidadeDasFotosService(database, armazem, api.app.get(FlagService));
  }, 120_000);
  beforeEach(async () => {
    await resetIpRateLimits();
    armazem.falhar = {};
  });
  afterAll(async () => {
    await api?.close();
  });

  async function empresa(nome: string): Promise<Empresa> {
    const s = await signupAndLogin(api, undefined, nome);
    await enableMfa(api, s.cookie);
    const tenantId = s.me.active_organization_id as string;
    const brandId = (await ownerQuery<{ id: string }>(`select id from liame.brand where tenant_id = $1 limit 1`, [tenantId]))[0]!.id;
    await ligarFlagDaEmpresa(api, 'fotos', tenantId, true);
    return { cookie: s.cookie, tenantId, brandId, userId: s.me.user.id as string };
  }
  /** Outra pessoa na mesma empresa, com o nível dado (a Aprovadora vê Fotos e não muda). */
  async function membro(e: Empresa, role: string): Promise<string> {
    const email = uniqueEmail(role);
    const body: Record<string, unknown> = { email, role };
    if (['administrador', 'gestor', 'aprovador'].includes(role)) body.approve_limit_micros = 1_000_000;
    expect((await api.call('POST', '/v1/invitations', { cookie: e.cookie, body })).status).toBe(201);
    const s = await api.call('POST', '/v1/invitations/signup', { body: { token: tokenFrom(api.mailer, email), name: `Pessoa ${role}`, password: PASSWORD, terms_version: TERMOS } });
    if (!s.cookie) throw new Error(`convite não aceito: ${s.status} ${JSON.stringify(s.body)}`);
    await enableMfa(api, s.cookie);
    return s.cookie;
  }
  async function enviar(e: Empresa, bytes: Buffer): Promise<BrandPhoto> {
    const r = await api.call('POST', `/v1/brand-photos?brand_id=${e.brandId}`, { cookie: e.cookie, raw: { data: bytes, type: 'image/jpeg' } });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return BrandPhoto.parse(r.body);
  }
  async function lista(e: Empresa): Promise<BrandPhotosResponse> {
    const r = await api.call('GET', `/v1/brand-photos?brand_id=${e.brandId}`, { cookie: e.cookie });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return BrandPhotosResponse.parse(r.body);
  }
  const daLista = async (e: Empresa, id: string) => (await lista(e)).items.find((f) => f.id === id)!;
  const analises = (e: Empresa) =>
    ownerQuery<Analise>(
      `select photo_id, status, priority, reason, next_at, light_high, sharpness, similar_group, marked_ok_at
         from liame.brand_photo_analysis where tenant_id = $1 order by created_at, photo_id`,
      [e.tenantId],
    );
  const analiseDe = async (e: Empresa, id: string) => (await analises(e)).find((a) => a.photo_id === id);
  const abrir = (e: Empresa, agora = new Date()) => servico.abrir(200, agora, { tenantIds: [e.tenantId] });
  const rodar = (e: Empresa, limite = 10, agora = new Date()) => servico.executarLote(limite, { tenantIds: [e.tenantId] }, agora);
  /** A mídia de volta à fila, como a capa nova do vídeo põe (`porNaFilaDaAnalise`): sem o resultado, com a correção da pessoa. */
  const deNovoNaFila = (id: string) =>
    ownerQuery(
      `update liame.brand_photo_analysis
          set status = 'na_fila', next_at = now() - interval '1 second', reason = null, attempts = 0, phash = null, phash_blocks = null, layout = null,
              light_mean = null, light_high = null, sharpness = null, took_ms = null, analyzed_at = null, similar_group = null
        where photo_id = $1`,
      [id],
    );
  const corrigir = (e: Empresa, id: string, rota: 'looks-good' | 'not-similar', corpo?: Record<string, unknown>, cookie = e.cookie) =>
    api.call('POST', `/v1/brand-photos/${id}/${rota}`, { cookie, ...(corpo ? { body: corpo } : {}) });

  it('desligada: nada abre, a lista não traz a análise e as correções recusam (409)', async () => {
    const e = await empresa('Brasa Biblioteca Desligada');
    const f = await enviar(e, await fotoGerada('escuro', { pontos: -3 }));
    expect(f).not.toHaveProperty('quality');
    expect(await abrir(e)).toBe(0);
    expect(await analises(e)).toEqual([]);
    const l = await lista(e);
    expect(l.quality_enabled).toBe(false);
    expect(l.today).toBeUndefined();
    expect(l.items[0]).not.toHaveProperty('quality');
    expect(l.items[0]).not.toHaveProperty('usage');
    const boa = await corrigir(e, f.id, 'looks-good');
    expect([boa.status, boa.body.code]).toEqual([409, 'funcao-desligada']);
    const igual = await corrigir(e, f.id, 'not-similar', { other_id: randomUUID() });
    expect([igual.status, igual.body.code]).toEqual([409, 'funcao-desligada']);
  }, 120_000);

  it('ligada: as antigas entram atrás da nova; a análise avisa a escura e a tremida; "a foto está boa" tira o aviso e não volta', async () => {
    const e = await empresa('Brasa Biblioteca Qualidade');
    // As que já estavam na biblioteca antes de a função ligar.
    const boa = await enviar(e, await fotoGerada('escuro'));
    const escura = await enviar(e, await fotoGerada('escuro', { pontos: -3 }));
    const tremida = await enviar(e, await fotoGerada('fachada', { tremido: 17 }));
    await ligarFlagDaEmpresa(api, 'plano_conteudo', e.tenantId, true);
    expect(await abrir(e)).toBe(3);
    expect(await abrir(e)).toBe(0);
    expect((await analises(e)).map((a) => [a.status, a.priority])).toEqual([
      ['na_fila', 1],
      ['na_fila', 1],
      ['na_fila', 1],
    ]);
    // A que entra agora vai na frente (a vez do envio), e a resposta já diz "analisando".
    const nova = await enviar(e, await fotoGerada('claro'));
    expect(nova.quality).toMatchObject({ status: 'analisando', warnings: [], similar: [] });
    expect(nova.usage).toMatchObject({ items: [], total: 0, verdict: null, rests_until: null });
    expect((await analiseDe(e, nova.id))!.priority).toBe(0);
    const primeira = await rodar(e, 1);
    expect(primeira.map((v) => [v.foto, v.situacao])).toEqual([[nova.id, 'lida']]);
    expect((await rodar(e)).map((v) => v.situacao)).toEqual(['lida', 'lida', 'lida']);
    expect(await rodar(e)).toEqual([]);

    const l = await lista(e);
    expect(l.quality_enabled).toBe(true);
    expect(l.today).toBe(diaNoFuso(new Date(), SP));
    const de = (id: string) => l.items.find((f) => f.id === id)!.quality!;
    expect(de(boa.id)).toMatchObject({ status: 'pronta', warnings: [], marked_ok: null });
    expect(de(nova.id)).toMatchObject({ status: 'pronta', warnings: [] });
    expect(de(escura.id).warnings).toEqual(['escura']);
    expect(de(escura.id).light_high!).toBeLessThan(40);
    expect(de(tremida.id).warnings).toEqual(['tremida']);
    expect(de(tremida.id).sharpness!).toBeLessThan(0.55);
    expect(de(boa.id).sharpness!).toBeGreaterThan(0.55);

    // "A foto está boa": quem só vê não marca (403); na foto sem aviso, 409; na escura, sai o aviso, com quem marcou.
    const aprovadora = await membro(e, 'aprovador');
    expect((await corrigir(e, escura.id, 'looks-good', undefined, aprovadora)).status).toBe(403);
    const semAviso = await corrigir(e, boa.id, 'looks-good');
    expect([semAviso.status, semAviso.body.code]).toEqual([409, 'sem-aviso']);
    const marcada = await corrigir(e, escura.id, 'looks-good');
    expect(marcada.status, JSON.stringify(marcada.body)).toBe(200);
    expect(BrandPhoto.parse(marcada.body).quality).toMatchObject({ warnings: [], marked_ok: { by: expect.any(String) } });
    expect((await corrigir(e, escura.id, 'looks-good')).status).toBe(200);
    // A análise de novo (a capa nova, no vídeo) não traz o aviso de volta: a correção da pessoa vence.
    await deNovoNaFila(escura.id);
    expect((await rodar(e)).map((v) => v.situacao)).toEqual(['lida']);
    expect((await daLista(e, escura.id)).quality).toMatchObject({ warnings: [], marked_ok: { at: expect.any(String) } });
    const auditoria = await ownerQuery<{ action: string; resource_id: string }>(
      `select action, resource_id from liame.audit_event where tenant_id = $1 and action = 'fotos.foto_boa' order by chain_seq`,
      [e.tenantId],
    );
    expect(auditoria.map((a) => a.resource_id)).toEqual([escura.id, escura.id]);
    await ligarFlagDaEmpresa(api, 'plano_conteudo', e.tenantId, false);
  }, 240_000);

  it('a mesma foto pelo WhatsApp vira par e grupo; "não é igual" tira o aviso das duas e o grupo, e não volta; a diferente não', async () => {
    const e = await empresa('Brasa Biblioteca Quase Iguais');
    await ligarFlagDaEmpresa(api, 'plano_conteudo', e.tenantId, true);
    const original = await enviar(e, await fotoGerada('escuro'));
    const copia = await enviar(e, await pelaWhatsApp(await fotoGerada('escuro')));
    const outra = await enviar(e, await fotoGerada('outro_lanche'));
    const v = await rodar(e);
    expect(v.map((x) => x.situacao)).toEqual(['lida', 'lida', 'lida']);
    // A primeira não tinha com quem comparar; a cópia achou a original; a outra, nenhuma.
    expect(v.map((x) => x.quaseIguais)).toEqual([0, 1, 0]);
    const grupo = original.id < copia.id ? original.id : copia.id;
    expect((await analiseDe(e, original.id))!.similar_group).toBe(grupo);
    expect((await analiseDe(e, copia.id))!.similar_group).toBe(grupo);
    expect((await analiseDe(e, outra.id))!.similar_group).toBeNull();
    const q = (await daLista(e, original.id)).quality!;
    expect(q.warnings).toEqual(['quase_igual']);
    expect(q.similar).toHaveLength(1);
    expect(q.similar[0]!.id).toBe(copia.id);
    expect(q.similar[0]!.phash_distance).toBeLessThanOrEqual(4);
    expect((await daLista(e, copia.id)).quality!.similar.map((s) => s.id)).toEqual([original.id]);
    expect((await daLista(e, outra.id)).quality!.warnings).toEqual([]);

    // O par que não existe: 404; quem só vê: 403.
    const semPar = await corrigir(e, original.id, 'not-similar', { other_id: outra.id });
    expect([semPar.status, semPar.body.code]).toEqual([404, 'par-nao-encontrado']);
    const aprovadora = await membro(e, 'aprovador');
    expect((await corrigir(e, copia.id, 'not-similar', { other_id: original.id }, aprovadora)).status).toBe(403);
    // "Não é igual": o aviso sai das duas, o grupo também; marcar de novo devolve a mesma foto.
    const r = await corrigir(e, copia.id, 'not-similar', { other_id: original.id });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    // A cópia do WhatsApp tem 640 px de largura: o aviso de pequena fica (é outro aviso, o da qualidade).
    expect(BrandPhoto.parse(r.body).quality).toMatchObject({ warnings: ['pequena'], similar: [] });
    expect((await corrigir(e, original.id, 'not-similar', { other_id: copia.id })).status).toBe(200);
    expect((await daLista(e, original.id)).quality!.warnings).toEqual([]);
    expect((await analises(e)).every((a) => a.similar_group === null)).toBe(true);
    // A análise de novo não refaz o par: a correção da pessoa vence (D-PC-36).
    await deNovoNaFila(copia.id);
    expect((await rodar(e)).map((x) => [x.situacao, x.quaseIguais])).toEqual([['lida', 1]]);
    expect((await daLista(e, copia.id)).quality!.warnings).toEqual(['pequena']);
    expect((await analiseDe(e, copia.id))!.similar_group).toBeNull();
    const par = await ownerQuery<{ dismissed_at: Date | null; dismissed_by: string | null }>(`select dismissed_at, dismissed_by from liame.brand_photo_similar where tenant_id = $1`, [e.tenantId]);
    expect(par).toHaveLength(1);
    expect(par[0]!.dismissed_by).toBe(e.userId);
    // Apagar a foto tira o par junto (a chave estrangeira, quando a rotina de Fotos apaga a linha).
    expect((await api.call('DELETE', `/v1/brand-photos/${outra.id}`, { cookie: e.cookie })).status).toBe(204);
    await ligarFlagDaEmpresa(api, 'plano_conteudo', e.tenantId, false);
  }, 240_000);

  it('a fila: o armazenamento que falha tenta de novo, o arquivo que sumiu sai com o motivo, o vídeo espera a capa, desligada espera 6 horas', async () => {
    const e = await empresa('Brasa Biblioteca Fila');
    await ligarFlagDaEmpresa(api, 'plano_conteudo', e.tenantId, true);
    await ligarFlagDaEmpresa(api, 'videos', e.tenantId, true);
    const f = await enviar(e, await fotoGerada('claro'));
    const agora = new Date();
    // O armazenamento que falha: a foto espera 1 hora, com o motivo, e volta.
    armazem.falhar = { ler: true };
    expect((await rodar(e, 10, agora)).map((v) => [v.situacao, v.motivo])).toEqual([['esperando', 'nao_leu']]);
    const esperando = (await analiseDe(e, f.id))!;
    expect([esperando.status, esperando.reason]).toEqual(['na_fila', 'nao_leu']);
    expect(esperando.next_at!.getTime()).toBe(agora.getTime() + 3_600_000);
    armazem.falhar = {};
    expect((await rodar(e, 10, new Date(agora.getTime() + 3_600_000))).map((v) => v.situacao)).toEqual(['lida']);

    // O arquivo que sumiu do armazenamento: sai com o motivo, sem tentar de novo.
    const objeto = (await ownerQuery<{ object_key: string }>(`select object_key from liame.brand_photo where id = $1`, [f.id]))[0]!.object_key;
    await armazem.apagar([objeto]);
    await deNovoNaFila(f.id);
    expect((await rodar(e)).map((v) => [v.situacao, v.motivo])).toEqual([['falhou', 'sem_arquivo']]);

    // O vídeo sem capa espera a capa; a capa põe o vídeo de volta na fila, na frente; a análise é a da capa, só com a luz.
    const video = randomUUID();
    await ownerQuery(
      `insert into liame.brand_photo (id, tenant_id, brand_id, kind, status, object_key, sha256, bytes, width, height, duration_ms, media_type, has_audio)
       values ($1, $2, $3, 'video', 'pronta', $4, null, 1000, 720, 1280, 12000, 'video/mp4', true)`,
      [video, e.tenantId, e.brandId, chaveDoVideo(e.tenantId, e.brandId, video, 'video/mp4')],
    );
    expect(await abrir(e)).toBe(1);
    expect((await rodar(e)).map((v) => v.situacao)).toEqual(['sem_capa']);
    expect((await analiseDe(e, video))).toMatchObject({ status: 'sem_capa', next_at: null });
    expect(await abrir(e)).toBe(0);
    const capa = await api.call('PUT', `/v1/brand-photos/${video}/cover`, { cookie: e.cookie, raw: { data: await fotoGerada('escuro', { pontos: -3 }), type: 'image/jpeg' } });
    expect(capa.status, JSON.stringify(capa.body)).toBe(200);
    expect(armazem.objetos.has(chaveDaMiniatura(chaveDoVideo(e.tenantId, e.brandId, video, 'video/mp4')))).toBe(true);
    expect((await analiseDe(e, video))).toMatchObject({ status: 'na_fila', priority: 0 });
    expect((await rodar(e)).map((v) => v.situacao)).toEqual(['lida']);
    const doVideo = (await daLista(e, video)).quality!;
    // O vídeo de 720 px não avisa o tamanho, a nitidez não é medida; a capa escura avisa a luz.
    expect(doVideo).toMatchObject({ status: 'pronta', warnings: ['escura'], sharpness: null });

    // A função desligada depois de abrir: a mídia espera 6 horas, sem ler.
    await deNovoNaFila(video);
    await ligarFlagDaEmpresa(api, 'plano_conteudo', e.tenantId, false);
    const depois = new Date();
    expect((await rodar(e, 10, depois)).map((v) => v.situacao)).toEqual(['desligado']);
    expect((await analiseDe(e, video))!.next_at!.getTime()).toBe(depois.getTime() + 6 * 3_600_000);
  }, 240_000);

  it('o uso: o post, o carrossel, o Story agendado e o vídeo montado, o selo do plano, "foi bem / foi mal" e o descanso com a quase igual', async () => {
    const e = await empresa('Brasa Biblioteca Uso');
    await ligarFlagDaEmpresa(api, 'plano_conteudo', e.tenantId, true);
    const a = await enviar(e, await fotoGerada('escuro'));
    const copia = await enviar(e, await pelaWhatsApp(await fotoGerada('escuro')));
    const b = await enviar(e, await fotoGerada('claro'));
    const c = await enviar(e, await fotoGerada('fachada'));
    await rodar(e);
    const hoje = diaNoFuso(new Date(), SP);
    const agora = Date.now();
    // O plano com os itens medidos (o intervalo ancorado em hoje: sempre 29 dias, em qualquer dia da semana; ERR-263).
    const plano = randomUUID();
    await ownerQuery(
      `insert into liame.content_plan (id, tenant_id, brand_id, status, from_day, to_day, objective, channels, mix, content_hash, approved_by, approved_at, created_by, summary)
       values ($1, $2, $3, 'aprovado', $4::date, $5::date, 'engajamento', '["instagram"]'::jsonb, '{"reels": 0, "carrossel": 1, "foto": 1, "story": 1}'::jsonb,
               $6, $7, now() - interval '30 days', $7, 'Plano do teste.')`,
      [plano, e.tenantId, e.brandId, somar(hoje, -25), somar(hoje, 3), 'c'.repeat(64), e.userId],
    );
    let posicao = 0;
    async function post(o: { foto: string; itens?: string[]; formato: 'post' | 'story'; media: 'foto' | 'carrossel'; quando: Date; canais: Array<[string, string]>; medida?: { span: string; result: string } }): Promise<string> {
      const id = randomUUID();
      await ownerQuery(
        `insert into liame.social_post (id, tenant_id, brand_id, kind, format, media, photo_id, photo_sha256, carousel_aspect, publish_at)
         values ($1, $2, $3, 'post', $4, $5, $6, $7, $8, $9)`,
        [id, e.tenantId, e.brandId, o.formato, o.media, o.foto, 'c'.repeat(64), o.media === 'carrossel' ? '4:5' : null, o.quando.toISOString()],
      );
      for (const [i, foto] of (o.itens ?? []).entries()) {
        await ownerQuery(`insert into liame.social_post_item (id, tenant_id, post_id, position, photo_id, photo_sha256) values ($1, $2, $3, $4, $5, $6)`, [
          randomUUID(),
          e.tenantId,
          id,
          i + 1,
          foto,
          'c'.repeat(64),
        ]);
      }
      for (const [canal, situacao] of o.canais) {
        await ownerQuery(
          `insert into liame.social_post_channel (id, tenant_id, post_id, channel, body, status, external_id, published_at) values ($1, $2, $3, $4, 'Texto.', $5, $6, $7)`,
          [randomUUID(), e.tenantId, id, canal, situacao, situacao === 'publicado' ? `1790${Date.now()}${posicao}` : null, situacao === 'publicado' ? o.quando.toISOString() : null],
        );
      }
      if (o.medida) {
        const item = randomUUID();
        const formato = o.formato === 'story' ? 'story' : o.media;
        await ownerQuery(
          `insert into liame.content_plan_item (id, tenant_id, plan_id, position, day, time_local, format, pillar, metric, idea, why, status, checks, piece_status, piece_done_at, post_id)
           values ($1, $2, $3, $4, $5::date, '18:00'::time, $6, 'produto', 'alcance', 'O smash da casa', 'O objetivo pede alcance.', 'aprovado', '[]'::jsonb, 'pronta', now(), $7)`,
          [item, e.tenantId, plano, posicao++, diaNoFuso(o.quando, SP), formato, id],
        );
        const decidido = o.medida.result === 'acima' || o.medida.result === 'abaixo' || o.medida.result === 'na_media';
        await ownerQuery(
          `insert into liame.content_plan_measure (id, tenant_id, plan_id, item_id, post_id, span, format, metric, due_at, deadline_at, status, result, reason, value, baseline, diff_pct, measured_at)
           values ($1, $2, $3, $4, $5, $6, $7, 'alcance', now() - interval '1 day', now(), 'feito', $8, $9, $10, $11, $12, now())`,
          [randomUUID(), e.tenantId, plano, item, id, o.medida.span, formato, o.medida.result, decidido ? null : 'sem_dados', decidido ? 1500 : null, decidido ? 1000 : null, decidido ? 50 : null],
        );
      }
      return id;
    }
    const daqui = (dias: number) => new Date(agora + dias * DIA_MS);
    const p1 = await post({ foto: a.id, formato: 'post', media: 'foto', quando: daqui(-5), canais: [['instagram', 'publicado']], medida: { span: '7d', result: 'acima' } });
    const p2 = await post({ foto: b.id, itens: [b.id, c.id], formato: 'post', media: 'carrossel', quando: daqui(-30), canais: [['instagram', 'publicado'], ['facebook', 'publicado']], medida: { span: '48h', result: 'abaixo' } });
    const p3 = await post({ foto: c.id, formato: 'story', media: 'foto', quando: daqui(3), canais: [['instagram', 'aguardando']] });
    // O vídeo montado com a foto B (o vídeo pronto é uma linha de Fotos).
    const videoPronto = randomUUID();
    await ownerQuery(
      `insert into liame.brand_photo (id, tenant_id, brand_id, kind, status, object_key, sha256, bytes, width, height, duration_ms, media_type, has_audio)
       values ($1, $2, $3, 'video', 'pronta', $4, null, 1000, 1080, 1920, 10000, 'video/mp4', false)`,
      [videoPronto, e.tenantId, e.brandId, chaveDoVideo(e.tenantId, e.brandId, videoPronto, 'video/mp4')],
    );
    const montagem = randomUUID();
    await ownerQuery(
      `insert into liame.video_montage (id, tenant_id, brand_id, template, format, duration_s, media_ids, title, cta, status, photo_id)
       values ($1, $2, $3, 'destaque', '9x16', 10, $4::uuid[], 'A batata', 'Peça já', 'pronto', $5)`,
      [montagem, e.tenantId, e.brandId, `{${b.id}}`, videoPronto],
    );

    const l = await lista(e);
    const uso = (id: string) => l.items.find((f) => f.id === id)!.usage!;
    const diaDo = (d: Date) => diaNoFuso(d, SP);
    // A: o post de 5 dias atrás, acima da conta: foi bem; descansa 21 dias.
    expect(uso(a.id)).toMatchObject({ total: 1, verdict: 'bem', rests_until: somar(diaDo(daqui(-5)), 21), rests_because_of: null });
    expect(uso(a.id).items).toEqual([
      { kind: 'post', channels: ['instagram'], status: 'saiu', at: daqui(-5).toISOString(), result: 'acima', result_reason: null, post_id: p1, montage_id: null },
    ]);
    // A cópia (a quase igual de A) nunca saiu, e descansa junto, por causa de A. Ela é a do WhatsApp (640 px): pequena, com
    // a análise feita, a escolha automática do plano a deixa de lado (PC3, parte 2); a quase igual sozinha não deixaria.
    expect(uso(copia.id)).toEqual({ items: [], total: 0, verdict: null, rests_until: somar(diaDo(daqui(-5)), 21), rests_because_of: a.id, left_out: ['aviso'] });
    // B e C foram mal (a última medida decidida abaixo da conta): o plano não as escolhe sozinho; A foi bem.
    expect([a, b, c].map((f) => uso(f.id).left_out)).toEqual([[], ['foi_mal'], ['foi_mal']]);
    // B: o carrossel de 30 dias atrás, abaixo da conta (foi mal), e o vídeo montado; já pode voltar.
    expect(uso(b.id)).toMatchObject({ total: 2, verdict: 'mal', rests_until: null });
    expect(uso(b.id).items.map((u) => [u.kind, u.channels, u.status, u.result, u.post_id, u.montage_id])).toEqual([
      ['video_montado', [], 'saiu', null, null, montagem],
      ['carrossel', ['facebook', 'instagram'], 'saiu', 'abaixo', p2, null],
    ]);
    // C: o Story agendado para daqui a 3 dias (sem medida: sem número) e o item do carrossel; descansa a partir do Story.
    expect(uso(c.id)).toMatchObject({ total: 2, verdict: 'mal', rests_until: somar(diaDo(daqui(3)), 21) });
    expect(uso(c.id).items.map((u) => [u.kind, u.status, u.result])).toEqual([
      ['story', 'agendado', null],
      ['carrossel', 'saiu', 'abaixo'],
    ]);

    // A SQL da R4 que o Estrategista, o ajuste e as peças usam: o post de A conta para a cópia (o grupo), e o carrossel
    // conta para C (o item).
    const ultimo = (foto: string) =>
      naTransacaoDaEmpresa(database, { tenantId: e.tenantId, userId: null }, async () => {
        const r = await currentTx().execute<{ ultimo: Date | null }>(sql`
          select max(p.publish_at) as ultimo from liame.social_post p where ${postDoGrupo(sql`p`, sql`${foto}::uuid`)}`);
        return r.rows[0]?.ultimo ? new Date(r.rows[0].ultimo).toISOString() : null;
      });
    expect(await ultimo(copia.id)).toBe(daqui(-5).toISOString());
    expect(await ultimo(c.id)).toBe(daqui(3).toISOString());
    expect(p3).toBeTruthy();
    // "Não é igual": a cópia deixa de descansar junto com A, e a SQL da R4 também deixa de juntar.
    expect((await corrigir(e, copia.id, 'not-similar', { other_id: a.id })).status).toBe(200);
    expect((await daLista(e, copia.id)).usage).toMatchObject({ rests_until: null, rests_because_of: null });
    expect(await ultimo(copia.id)).toBeNull();
    await ligarFlagDaEmpresa(api, 'plano_conteudo', e.tenantId, false);
  }, 240_000);

  it('V119: as regras novas das tabelas', async () => {
    const e = await empresa('Brasa Biblioteca Regras');
    const f1 = await enviar(e, await fotoGerada('claro'));
    const f2 = await enviar(e, await fotoGerada('fachada'));
    const restricao = async (comando: string, params: unknown[]) => {
      try {
        await ownerQuery(comando, params);
        return null;
      } catch (err) {
        return (err as { constraint?: string }).constraint ?? 'outro';
      }
    };
    const inserir = (campos: string, valores: string, params: unknown[] = []) =>
      restricao(`insert into liame.brand_photo_analysis (photo_id, tenant_id, brand_id, ${campos}) values ($1, $2, $3, ${valores})`, [f1.id, e.tenantId, e.brandId, ...params]);
    // A fila só na que espera; a lida com o resultado inteiro; o resultado e o grupo só na lida; os formatos.
    expect(await inserir('status', `'na_fila'`)).toBe('brand_photo_analysis_fila');
    expect(await inserir('status, next_at', `'lida', now()`)).toBe('brand_photo_analysis_fila');
    expect(await inserir('status', `'lida'`)).toBe('brand_photo_analysis_lida');
    expect(await inserir('status, reason', `'falhou', null`)).toBe('brand_photo_analysis_falhou');
    expect(await inserir('status, phash', `'sem_capa', '0000000000000000'`)).toBe('brand_photo_analysis_resultado');
    expect(await inserir('status, similar_group', `'sem_capa', $1`)).toBe('brand_photo_analysis_resultado');
    expect(await inserir('status', `'outra'`)).toBe('brand_photo_analysis_situacao');
    expect(await inserir('status, priority', `'sem_capa', 2`)).toBe('brand_photo_analysis_vez');
    expect(await inserir('status, reason', `'falhou', 'Com Espaço'`)).toBe('brand_photo_analysis_motivo');
    const lida = (extra: Record<string, string>) => {
      const c = { phash: `'0000000000000000'`, phash_blocks: `'{1,2,3,4,5}'`, layout: `'${'0'.repeat(96)}'`, light_mean: '50', light_high: '80', analyzed_at: 'now()', ...extra };
      return inserir(`status, ${Object.keys(c).join(', ')}`, `'lida', ${Object.values(c).join(', ')}`);
    };
    expect(await lida({ phash: `'XYZ'` })).toBe('brand_photo_analysis_phash');
    expect(await lida({ phash_blocks: `'{1,2,3}'` })).toBe('brand_photo_analysis_pedacos');
    expect(await lida({ layout: `'abc'` })).toBe('brand_photo_analysis_mapa');
    expect(await lida({ light_high: '120' })).toBe('brand_photo_analysis_medidas');
    expect(await lida({ sharpness: '1.5' })).toBe('brand_photo_analysis_medidas');
    expect(await inserir('status, marked_ok_by', `'sem_capa', (select id from liame.app_user limit 1)`)).toBe('brand_photo_analysis_boa');
    expect(await inserir('status, attempts', `'sem_capa', 5000`)).toBe('brand_photo_analysis_tentativas');
    // O que passa: a lida inteira, com a nitidez nula (o vídeo); a que falhou com o motivo; a sem capa.
    expect(await lida({})).toBeNull();
    await ownerQuery(`delete from liame.brand_photo_analysis where photo_id = $1`, [f1.id]);
    // Os pares: a menor chave primeiro, as distâncias, quem marcou só com a marca.
    const [menor, maior] = f1.id < f2.id ? [f1.id, f2.id] : [f2.id, f1.id];
    const par = (a: string, b: string, extra = '', valores = '') =>
      restricao(`insert into liame.brand_photo_similar (photo_id, other_id, tenant_id, brand_id, phash_distance, layout_distance${extra}) values ($1, $2, $3, $4, 2, 0.5${valores})`, [a, b, e.tenantId, e.brandId]);
    expect(await par(maior, menor)).toBe('brand_photo_similar_ordem');
    expect(await par(menor, maior, ', dismissed_by', ', (select id from liame.app_user limit 1)')).toBe('brand_photo_similar_correcao');
    expect(await restricao(`insert into liame.brand_photo_similar (photo_id, other_id, tenant_id, brand_id, phash_distance, layout_distance) values ($1, $2, $3, $4, 65, 0.5)`, [menor, maior, e.tenantId, e.brandId])).toBe(
      'brand_photo_similar_distancias',
    );
    expect(await par(menor, maior)).toBeNull();
  }, 120_000);
});
