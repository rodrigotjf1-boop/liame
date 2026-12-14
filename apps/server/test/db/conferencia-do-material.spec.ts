import { randomUUID } from 'node:crypto';
import { ContentPlan, ContentPlanMaterialCheck } from '@liame/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { diaNoFuso, somarDias } from '../../src/conteudo/pecas.js';
import { ARMAZEM_DE_IMAGENS, type ArmazemNaMemoria } from '../../src/imagens/armazem.js';
import { enableMfa, ownerQuery, PASSWORD, resetIpRateLimits, signupAndLogin, startApi, TERMOS, type TestApi, tokenFrom, uniqueEmail } from '../helpers/api.js';
import { ligarFlagDaEmpresa } from '../helpers/meta-de-mentira.js';
import { type EmpresaComCanais, empresaComCanais, fotoGuardada, videoGuardado } from '../helpers/posts-semeados.js';
import { hasDb } from './env.js';

// A conferência do material antes do calendário (plano de conteúdo, PC12, parte 2; `plano-conteudo.md` §18.3; migration
// 0191), pela API e contra o Postgres. Por código, sem IA e sem custo: nenhum modelo é chamado. O que se prova aqui:
//   - a rota `POST /v1/content/plans/material-check`: a função `plano_conteudo` desligada (409), o corpo inválido (400), a
//     marca de outra empresa e a loja que não é da marca (404), o período e o mix vazio (422), quem não opera campanhas
//     (403); e que ela não grava nada (nem plano nem auditoria);
//   - a conta lida do banco: a foto sem produto e a da série menor vão como foto, as do mesmo produto viram carrossel, o
//     vídeo que vai inteiro é o Reels da marca, o vídeo que não vai inteiro mas tem trechos lidos é o Reels com os trechos,
//     a foto que saiu há 2 dias descansa (R4) e o que sobra falta, com o motivo; as funções desligadas; o Instagram à parte,
//     só o "pode" (o post já trazido e o Reels sem o arquivo não contam);
//   - o pedido do plano: `montar_e_pedir` (o padrão) igual ao de antes; `montar_com_o_que_tem` guarda o mix ajustado e o
//     "de → para", e sem material para nenhum post volta 422 `material-insuficiente`;
//   - as regras novas da tabela (V119): a escolha fora da lista e o "de → para" sem a escolha ou vazio.

const SP = 'America/Sao_Paulo';
const HOJE = diaNoFuso(new Date(), SP);
const ATE = somarDias(HOJE, 6);
const TRECHOS: Array<[number, number, number | null, string]> = [
  [0, 6000, null, 'forte'],
  [6000, 12_000, 80, 'forte'],
  [12_000, 24_000, 30, 'medio'],
];

describe.skipIf(!hasDb)('a conferência do material antes do calendário (PC12, parte 2)', () => {
  let api: TestApi;
  let armazem: ArmazemNaMemoria;

  beforeAll(async () => {
    api = await startApi();
    await resetIpRateLimits();
    armazem = api.app.get(ARMAZEM_DE_IMAGENS) as ArmazemNaMemoria;
  }, 120_000);
  beforeEach(async () => {
    await resetIpRateLimits();
  });
  afterAll(async () => {
    await api?.close();
  });

  const MIX = { reels: 1, carrossel: 1, foto: 2, story: 2 };
  const conferir = (e: Pick<EmpresaComCanais, 'cookie' | 'brandId'>, o: Record<string, unknown> = {}, cookie = e.cookie) =>
    api.call('POST', '/v1/content/plans/material-check', { cookie, body: { brand_id: e.brandId, from: HOJE, to: ATE, mix: MIX, ...o } });
  const pedir = (e: EmpresaComCanais, o: Record<string, unknown> = {}) =>
    api.call('POST', '/v1/content/plans', {
      cookie: e.cookie,
      body: { brand_id: e.brandId, from: HOJE, to: ATE, objective: 'engajamento', channels: ['instagram'], mix: MIX, ...o },
    });
  const contagens = async (e: EmpresaComCanais) =>
    (
      await ownerQuery<{ planos: string; auditoria: string }>(
        `select (select count(*) from liame.content_plan where tenant_id = $1) as planos, (select count(*) from liame.audit_event where tenant_id = $1) as auditoria`,
        [e.tenantId],
      )
    )[0]!;
  /** Outra pessoa na mesma empresa, com o nível dado (a Aprovadora não opera campanhas). */
  async function membro(e: EmpresaComCanais, role: string): Promise<string> {
    const email = uniqueEmail(role);
    const body: Record<string, unknown> = { email, role };
    if (['administrador', 'gestor', 'aprovador'].includes(role)) body.approve_limit_micros = 1_000_000;
    expect((await api.call('POST', '/v1/invitations', { cookie: e.cookie, body })).status).toBe(201);
    const s = await api.call('POST', '/v1/invitations/signup', { body: { token: tokenFrom(api.mailer, email), name: `Pessoa ${role}`, password: PASSWORD, terms_version: TERMOS } });
    if (!s.cookie) throw new Error(`convite não aceito: ${s.status} ${JSON.stringify(s.body)}`);
    await enableMfa(api, s.cookie);
    return s.cookie;
  }
  async function foto(e: EmpresaComCanais, produto: string | null, descricao: string): Promise<string> {
    const f = await fotoGuardada(e, armazem, { largura: 1080, altura: 1080 });
    await ownerQuery(`update liame.brand_photo set product = $2, description = $3 where id = $1`, [f.id, produto, descricao]);
    return f.id;
  }
  /** Um vídeo do produto; `inteiro: false` é o que não cabe no Instagram e cuja cópia não deu (4K, `nao_deu`). */
  async function video(e: EmpresaComCanais, produto: string, o: { inteiro: boolean; trechos?: typeof TRECHOS }): Promise<string> {
    const v = await videoGuardado(e, armazem, o.inteiro ? {} : { largura: 3840, altura: 2160, bytes: 90_000_000, copia: 'nao_deu' });
    await ownerQuery(`update liame.brand_photo set product = $2, description = $3 where id = $1`, [v.id, produto, `O ${produto} em vídeo`]);
    if (o.trechos) {
      await ownerQuery(
        `insert into liame.brand_photo_analysis (photo_id, tenant_id, brand_id, status, priority, next_at, segments_status, segments_at, segments_audio)
         values ($1, $2, $3, 'na_fila', 0, now(), 'lidos', now(), true)`,
        [v.id, e.tenantId, e.brandId],
      );
      for (const [n, [inicio, fim, nota, som]] of o.trechos.entries()) {
        await ownerQuery(
          `insert into liame.brand_photo_segment (photo_id, position, tenant_id, brand_id, start_ms, end_ms, starts_by, cut_score, sound, motion)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 50)`,
          [v.id, n + 1, e.tenantId, e.brandId, inicio, fim, inicio === 0 ? 'inicio' : 'cena', nota, som],
        );
      }
    }
    return v.id;
  }
  const formato = (r: ContentPlanMaterialCheck, f: string) => r.formats.find((x) => x.format === f)!;

  it('a rota: a função desligada, o corpo inválido, outra empresa, o período, quem não opera campanhas e nada gravado; a marca sem material e o pedido do plano', async () => {
    const e = await empresaComCanais(api, 'Brasa Conferida', { instagram: false });

    // A função `plano_conteudo` desligada: 409, como o pedido do plano.
    const desligada = await conferir(e);
    expect(desligada.status, JSON.stringify(desligada.body)).toBe(409);
    expect(JSON.stringify(desligada.body)).toContain('funcao-desligada');
    await ligarFlagDaEmpresa(api, 'plano_conteudo', e.tenantId, true);

    // O corpo inválido: 400 (o mix que falta, o campo a mais, o dia fora do formato).
    expect((await conferir(e, { mix: undefined })).status).toBe(400);
    expect((await conferir(e, { objective: 'engajamento' })).status).toBe(400);
    expect((await conferir(e, { from: '07/12/2026' })).status).toBe(400);
    // A marca de outra empresa e a loja que não é da marca: 404.
    const outra = await signupAndLogin(api, undefined, 'Outra Brasa');
    const daOutra = (await ownerQuery<{ id: string }>(`select id from liame.brand where tenant_id = $1 limit 1`, [outra.me.active_organization_id]))[0]!.id;
    expect((await conferir(e, { brand_id: daOutra })).status).toBe(404);
    expect((await conferir(e, { unit_id: randomUUID() })).status).toBe(404);
    // O período (de hoje em diante, até 31 dias) e o mix vazio: 422.
    expect((await conferir(e, { from: somarDias(HOJE, -1) })).status).toBe(422);
    expect((await conferir(e, { to: somarDias(HOJE, 31) })).status).toBe(422);
    expect((await conferir(e, { mix: { reels: 0, carrossel: 0, foto: 0, story: 0 } })).status).toBe(422);
    // Quem não opera campanhas (a Aprovadora): 403.
    const aprovadora = await membro(e, 'aprovador');
    expect((await conferir(e, {}, aprovadora)).status).toBe(403);

    // A marca sem material, com as funções de vídeo e Stories desligadas: tudo falta, com o motivo de cada formato.
    const antes = await contagens(e);
    const r = await conferir(e);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const c = ContentPlanMaterialCheck.parse(r.body);
    expect(c).toMatchObject({
      brand_id: e.brandId,
      from: HOJE,
      to: ATE,
      functions: { videos: false, stories: false, video_montado: false, video_momentos: false },
      totals: { requested: 6, with_material: 0, from_brand: 0, assembled: 0, ai_adjusted: 0, missing: 6 },
      material: { photos: 0, videos: 0, videos_with_segments: 0 },
      instagram: { status: 'desligado', photos: 0, carousels: 0, videos: 0 },
      adjusted_mix: { reels: 0, carrossel: 0, foto: 0, story: 0 },
    });
    expect(c.formats.map((f) => [f.format, f.requested, f.missing, f.reason, f.ai_adjusted])).toEqual([
      ['reels', 1, 1, 'videos_desligados', 0],
      ['carrossel', 1, 1, 'sem_material', 0],
      ['foto', 2, 2, 'sem_material', 0],
      ['story', 2, 2, 'stories_desligados', 0],
    ]);
    expect(c.mix_changes).toEqual([
      { format: 'reels', from: 1, to: 0 },
      { format: 'carrossel', from: 1, to: 0 },
      { format: 'foto', from: 2, to: 0 },
      { format: 'story', from: 2, to: 0 },
    ]);
    // A conferência não grava nada: nem plano nem auditoria (as recusas acima também não).
    expect(await contagens(e)).toEqual(antes);

    // O pedido do plano: com Story, só com os Stories ligados (D-PC-95, a PC17: sem a função é 422 `stories-desligados`,
    // sem gravar); a escolha fora da lista é 400; `montar_com_o_que_tem` sem material para nenhum post é 422, sem gravar;
    // `montar_e_pedir` (o padrão) é o de antes, com o mix pedido e sem "de → para".
    const semStories = await pedir(e);
    expect(semStories.status, JSON.stringify(semStories.body)).toBe(422);
    expect(JSON.stringify(semStories.body)).toContain('stories-desligados');
    expect((await contagens(e)).planos).toBe(antes.planos);
    await ligarFlagDaEmpresa(api, 'stories', e.tenantId, true);
    expect((await pedir(e, { material_choice: 'montar_depois' })).status).toBe(400);
    const sem = await pedir(e, { material_choice: 'montar_com_o_que_tem' });
    expect(sem.status, JSON.stringify(sem.body)).toBe(422);
    expect(JSON.stringify(sem.body)).toContain('material-insuficiente');
    expect((await contagens(e)).planos).toBe(antes.planos);
    const padrao = await pedir(e);
    expect(padrao.status, JSON.stringify(padrao.body)).toBe(201);
    expect(ContentPlan.parse(padrao.body)).toMatchObject({ status: 'montando', mix: MIX, material_choice: 'montar_e_pedir', mix_changes: [] });
    expect(
      await ownerQuery(`select material_choice, mix, mix_changes from liame.content_plan where id = $1`, [padrao.body.id]),
    ).toEqual([{ material_choice: 'montar_e_pedir', mix: MIX, mix_changes: null }]);
  });

  it('a conta pelo que a marca tem em Fotos: a foto, o carrossel, o vídeo inteiro, os trechos, a R4, as funções desligadas e o Instagram à parte; montar_com_o_que_tem guarda o mix ajustado e o "de → para"', async () => {
    const e = await empresaComCanais(api, 'Brasa com Material');
    for (const flag of ['plano_conteudo', 'fotos', 'videos', 'stories', 'video_montado', 'video_momentos'] as const) await ligarFlagDaEmpresa(api, flag, e.tenantId, true);

    // A mídia: a foto sem produto, a Batata (série de 1), o Smash (série de 4) e uma quinta do Smash que saiu há 2 dias
    // (trazida de um post do Instagram: a R4 a faz descansar o período inteiro); o vídeo do Smash que vai inteiro, o da
    // Costela que não vai inteiro mas tem os trechos lidos, e o da Picanha, que não vai inteiro e não tem trechos.
    await foto(e, null, 'O salão cheio');
    await foto(e, 'Batata Rústica', 'Na cestinha');
    for (const d of ['De lado', 'De cima', 'Cortado', 'Na bandeja']) await foto(e, 'Smash Clássico', d);
    const presa = await foto(e, 'Smash Clássico', 'Do Instagram');
    await video(e, 'Smash Clássico', { inteiro: true });
    await video(e, 'Costela', { inteiro: false, trechos: TRECHOS });
    await video(e, 'Picanha', { inteiro: false });
    const conta = e.instagram!.id;
    const pedido = randomUUID();
    await ownerQuery(
      `insert into liame.brand_photo_import (id, tenant_id, brand_id, connected_account_id, media_id, kind, published_at, status)
       values ($1, $2, $3, $4, '1006', 'foto', now() - interval '2 days', 'trazido')`,
      [pedido, e.tenantId, e.brandId, conta],
    );
    await ownerQuery(`insert into liame.brand_photo_import_item (import_id, item_id, tenant_id, brand_id, position, status, photo_id) values ($1, '1', $2, $3, 1, 'entrou', $4)`, [
      pedido,
      e.tenantId,
      e.brandId,
      presa,
    ]);
    // Os posts do Instagram lidos em "Do seu Instagram": duas fotos, um carrossel e um Reels que podem vir; o Reels sem o
    // arquivo (a música do Instagram) e o post que já entrou em Fotos não contam.
    for (const [id, kind, arquivo] of [
      ['1001', 'foto', false],
      ['1002', 'foto', false],
      ['1003', 'carrossel', false],
      ['1004', 'reels', true],
      ['1005', 'reels', false],
      ['1006', 'foto', false],
    ] as const) {
      await ownerQuery(
        `insert into liame.instagram_media (connected_account_id, tenant_id, brand_id, media_id, kind, has_file, published_at) values ($1, $2, $3, $4, $5, $6, now() - interval '3 days')`,
        [conta, e.tenantId, e.brandId, id, kind, arquivo],
      );
    }

    const antes = await contagens(e);
    const pedirMix = { reels: 3, carrossel: 2, foto: 2, story: 3 };
    const r = await conferir(e, { mix: pedirMix });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const c = ContentPlanMaterialCheck.parse(r.body);
    expect(c.functions).toEqual({ videos: true, stories: true, video_montado: true, video_momentos: true });
    // O Reels: o vídeo inteiro (da marca) e os trechos da Costela (montado); as fotos montadas não acham 3 do mesmo produto
    // livres (o carrossel levou as 4 do Smash), e o terceiro falta. A foto: a sem produto e a Batata. O carrossel: 2 com as
    // 4 do Smash. O Story: o vídeo já foi ao Reels e nenhuma foto sobrou.
    expect(c.formats).toEqual([
      {
        format: 'reels',
        requested: 3,
        from_brand: 1,
        assembled: 1,
        ai_adjusted: 0,
        missing: 1,
        reason: 'sem_material',
        sources: [
          { kind: 'video_inteiro', count: 1 },
          { kind: 'trechos_dos_videos', count: 1 },
        ],
      },
      { format: 'carrossel', requested: 2, from_brand: 0, assembled: 2, ai_adjusted: 0, missing: 0, reason: null, sources: [{ kind: 'carrossel_de_fotos', count: 2 }] },
      { format: 'foto', requested: 2, from_brand: 2, assembled: 0, ai_adjusted: 0, missing: 0, reason: null, sources: [{ kind: 'foto', count: 2 }] },
      { format: 'story', requested: 3, from_brand: 0, assembled: 0, ai_adjusted: 0, missing: 3, reason: 'sem_material', sources: [] },
    ]);
    expect(c.totals).toEqual({ requested: 10, with_material: 6, from_brand: 3, assembled: 3, ai_adjusted: 0, missing: 4 });
    // A quinta do Smash descansa (R4): não conta entre as fotos livres.
    expect(c.material).toEqual({ photos: 6, videos: 3, videos_with_segments: 1 });
    expect(c.instagram).toEqual({ status: 'disponivel', photos: 2, carousels: 1, videos: 1 });
    // O mix com o que tem: a vaga do Reels não acha formato do feed com material (o mix inteiro conferido de novo) e os
    // Stories só diminuem: reduz de 10 para 6.
    expect(c.adjusted_mix).toEqual({ reels: 2, carrossel: 2, foto: 2, story: 0 });
    expect(c.mix_changes).toEqual([
      { format: 'reels', from: 3, to: 2 },
      { format: 'story', from: 3, to: 0 },
    ]);
    expect(await contagens(e)).toEqual(antes);

    // Sem `video_momentos`, os trechos não entram: o Reels fica só com o vídeo inteiro.
    await ligarFlagDaEmpresa(api, 'video_momentos', e.tenantId, false);
    const semTrechos = ContentPlanMaterialCheck.parse((await conferir(e, { mix: pedirMix })).body);
    expect(semTrechos.functions.video_momentos).toBe(false);
    expect(formato(semTrechos, 'reels')).toMatchObject({ from_brand: 1, assembled: 0, missing: 2, sources: [{ kind: 'video_inteiro', count: 1 }] });
    // Sem a função `videos`: o Reels falta inteiro, com o motivo, e o Instagram fica desligado (trazer pede fotos e vídeos).
    await ligarFlagDaEmpresa(api, 'videos', e.tenantId, false);
    const semVideos = ContentPlanMaterialCheck.parse((await conferir(e, { mix: pedirMix })).body);
    expect(formato(semVideos, 'reels')).toMatchObject({ from_brand: 0, assembled: 0, missing: 3, reason: 'videos_desligados', sources: [] });
    expect(semVideos.instagram).toEqual({ status: 'desligado', photos: 0, carousels: 0, videos: 0 });
    await ligarFlagDaEmpresa(api, 'videos', e.tenantId, true);
    await ligarFlagDaEmpresa(api, 'video_momentos', e.tenantId, true);

    // O pedido com `montar_com_o_que_tem`: a vaga do terceiro Reels passa à foto (o mais pedido que ainda tem material,
    // com o carrossel ainda coberto), o total fica 6 e o plano guarda o mix ajustado e o "de → para".
    const pedidoMix = { reels: 3, carrossel: 1, foto: 2, story: 0 };
    const criado = await pedir(e, { mix: pedidoMix, material_choice: 'montar_com_o_que_tem' });
    expect(criado.status, JSON.stringify(criado.body)).toBe(201);
    const plano = ContentPlan.parse(criado.body);
    expect(plano).toMatchObject({
      status: 'montando',
      material_choice: 'montar_com_o_que_tem',
      mix: { reels: 2, carrossel: 1, foto: 3, story: 0 },
      mix_changes: [
        { format: 'reels', from: 3, to: 2 },
        { format: 'foto', from: 2, to: 3 },
      ],
    });
    expect(await ownerQuery(`select material_choice, mix, mix_changes from liame.content_plan where id = $1`, [plano.id])).toEqual([
      {
        material_choice: 'montar_com_o_que_tem',
        mix: { reels: 2, carrossel: 1, foto: 3, story: 0 },
        mix_changes: [
          { format: 'reels', from: 3, to: 2 },
          { format: 'foto', from: 2, to: 3 },
        ],
      },
    ]);
    // A lista dos planos devolve o mesmo.
    const lista = await api.call('GET', `/v1/content/plans?brand_id=${e.brandId}`, { cookie: e.cookie });
    expect(lista.body.plans[0]).toMatchObject({ id: plano.id, material_choice: 'montar_com_o_que_tem', mix_changes: plano.mix_changes });
  });

  it('as regras novas da tabela (V119): a escolha fora da lista, o "de → para" sem a escolha, vazio ou com mais de 4; o plano de antes fica com montar_e_pedir', async () => {
    const s = await signupAndLogin(api, undefined, 'Brasa das Regras');
    const tenantId = s.me.active_organization_id as string;
    const brandId = (await ownerQuery<{ id: string }>(`select id from liame.brand where tenant_id = $1 limit 1`, [tenantId]))[0]!.id;
    const inserir = (escolha: string | null, mudancas: unknown) =>
      ownerQuery(
        `insert into liame.content_plan (id, tenant_id, brand_id, status, from_day, to_day, objective, channels, mix, created_by ${escolha === null ? '' : ', material_choice'}, mix_changes)
         values ($1, $2, $3, 'montando', $4::date, $5::date, 'engajamento', '["instagram"]'::jsonb, $6::jsonb, $7 ${escolha === null ? '' : ', $9'}, $8::jsonb)`,
        [randomUUID(), tenantId, brandId, HOJE, ATE, JSON.stringify(MIX), s.me.user.id, mudancas === null ? null : JSON.stringify(mudancas), ...(escolha === null ? [] : [escolha])],
      );
    const um = [{ format: 'reels', from: 1, to: 0 }];
    await expect(inserir('montar_depois', null)).rejects.toMatchObject({ code: '23514', constraint: 'content_plan_escolha_do_material' });
    await expect(inserir('montar_e_pedir', um)).rejects.toMatchObject({ code: '23514', constraint: 'content_plan_mudancas_do_mix' });
    await expect(inserir('montar_com_o_que_tem', [])).rejects.toMatchObject({ code: '23514', constraint: 'content_plan_mudancas_do_mix' });
    await expect(inserir('montar_com_o_que_tem', { format: 'reels' })).rejects.toMatchObject({ code: '23514', constraint: 'content_plan_mudancas_do_mix' });
    await expect(inserir('montar_com_o_que_tem', [...um, ...um, ...um, ...um, ...um])).rejects.toMatchObject({ code: '23514', constraint: 'content_plan_mudancas_do_mix' });
    // O plano gravado sem a escolha (como os de antes da 0191): `montar_e_pedir`, sem "de → para".
    await inserir(null, null);
    expect(await ownerQuery(`select material_choice, mix_changes from liame.content_plan where brand_id = $1`, [brandId])).toEqual([{ material_choice: 'montar_e_pedir', mix_changes: null }]);
  });
});
