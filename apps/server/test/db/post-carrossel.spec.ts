import type { Database } from '@liame/database';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { planHashOf } from '../../src/actions/action.service.js';
import { BudgetService } from '../../src/actions/budget.service.js';
import { type DependenciasDoPost, postNaPaginaConnector, postNoInstagramConnector } from '../../src/actions/post-publicacao.js';
import { TOOLS } from '../../src/actions/tools.js';
import { currentStep, totpCode } from '../../src/auth/totp.js';
import { ClienteConector } from '../../src/connectors/cliente-http.js';
import { versaoRegistrada } from '../../src/connectors/tipos.js';
import { DATABASE } from '../../src/database/database.module.js';
import { FlagService } from '../../src/flags/flag.service.js';
import { ARMAZEM_DE_IMAGENS, type ArmazemNaMemoria } from '../../src/imagens/armazem.js';
import { KillSwitchService } from '../../src/kill-switch/kill-switch.service.js';
import { VaultService } from '../../src/vault/vault.service.js';
import { ActionExecutor } from '../../src/worker/action-executor.js';
import { ownerQuery, resetIpRateLimits, startApi, type TestApi } from '../helpers/api.js';
import { InstagramDeMentira, SEGREDO_DO_APP, TOKEN_DO_INSTAGRAM } from '../helpers/instagram-de-mentira.js';
import { ligarFlagDaEmpresa } from '../helpers/meta-de-mentira.js';
import { type EmpresaComCanais, empresaComCanais, fotoGuardada, videoGuardado } from '../helpers/posts-semeados.js';
import { hasDb } from './env.js';

// PC7, parte 1 (`plano-conteudo.md` §13; a migration 0175): o carrossel de 2 a 10 fotos no trilho do post, contra a Meta
// de mentira que segue as páginas oficiais lidas em 28/11/2026 (base §2.2: o carrossel do Instagram, as fotos sem post e o
// `feed` da Página). O que se prova:
//   - montar: só com a função `plano_conteudo`; as recusas (1 foto, 11 fotos, a foto de outra marca, a que não está
//     pronta, o vídeo, a repetida, a foto e o carrossel juntos, o Story, o pacote, o recorte do post e a capa), com o campo
//     da foto; a proporção pela primeira foto e o recorte só da foto fora dela; a resposta, o pedido e a auditoria com as
//     fotos; as regras do banco (os `check` da 0175, V119);
//   - a aprovação: o hash que ela assina cobre cada foto e o recorte; mudar a hora leva as fotos ao pedido novo; a foto
//     apagada depois do pedido segura o post sem chamar a rede;
//   - publicar nos dois canais: no Instagram, um contêiner por foto (recortada na proporção do carrossel), o do carrossel
//     com a legenda, a situação e uma publicação; na Página, as fotos inteiras sem post e o `feed` com as fotos na ordem;
//     a Agenda com as fotos; o limite do dia conta UMA publicação; tirar das redes tira o carrossel inteiro dos dois;
//   - a nova tentativa que não duplica: a resposta perdida da publicação no Instagram e do `feed` na Página, e o contêiner
//     do carrossel que ainda prepara;
//   - a falha de um canal: o carrossel que o Instagram recusa (pede um post novo) e a Página sem a tarefa de publicar, que
//     sai depois pelo "Tentar de novo", sem repetir o Instagram.

const LEGENDA = 'Três jeitos de pedir o smash na Casa Brasa. Arraste para o lado.';
const TEXTO_DA_PAGINA = 'Três jeitos de pedir o smash na Casa Brasa.';
const FUSO_DO_PEDIDO = 'America/Sao_Paulo';
const DOIS_CANAIS = [
  { channel: 'instagram', text: LEGENDA },
  { channel: 'facebook', text: TEXTO_DA_PAGINA },
];

/** `AAAA-MM-DD` de hoje mais `n` dias, em São Paulo. */
const diaEmSaoPaulo = (n: number): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: FUSO_DO_PEDIDO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() + n * 86_400_000));

/** Um fuso em que agora é `hora` no relógio (`Etc/GMT±N`), como no teste do post. */
function fusoComAHora(hora: number): string {
  let diferenca = (hora - new Date().getUTCHours()) % 24;
  if (diferenca < 0) diferenca += 24;
  if (diferenca > 12) diferenca -= 24;
  return diferenca === 0 ? 'Etc/GMT' : `Etc/GMT${diferenca > 0 ? '-' : '+'}${Math.abs(diferenca)}`;
}

/** A cor de um ponto da imagem (para ver qual parte da foto foi ao Instagram). */
async function corNoPonto(imagem: Buffer, x: number, y: number): Promise<{ r: number; g: number; b: number }> {
  const px = await sharp(imagem).extract({ left: x, top: y, width: 1, height: 1 }).raw().toBuffer();
  return { r: px[0]!, g: px[1]!, b: px[2]! };
}

describe.skipIf(!hasDb)('o carrossel no trilho (PC7, parte 1)', () => {
  let api: TestApi;
  let executor: ActionExecutor;
  let armazem: ArmazemNaMemoria;
  const ig = new InstagramDeMentira();

  beforeAll(async () => {
    api = await startApi();
    await resetIpRateLimits();
    await ig.ligar();
    const database: Database = api.app.get(DATABASE);
    executor = new ActionExecutor(database, api.app.get(BudgetService), api.app.get(KillSwitchService), api.app.get(FlagService));
    armazem = api.app.get(ARMAZEM_DE_IMAGENS);
    // A Meta busca cada foto pelo endereço que o Liame manda: no armazenamento dos testes, `memoria://imagens/<chave>`.
    ig.buscarImagem = (endereco) => {
      const m = /^memoria:\/\/imagens\/(.+)\?valido=\d+$/.exec(endereco);
      return m ? (armazem.objetos.get(m[1]!) ?? null) : null;
    };
    const vault = api.app.get(VaultService);
    const deps: DependenciasDoPost = {
      lerSegredo: (tx, id) => vault.readSecret(tx, id),
      cliente: () => new ClienteConector(database.db, { enderecos: { meta_ads: [ig.base] }, tentativas: 1, balde: { capacidade: 10_000, porSegundo: 1_000 } }),
      graphUrl: ig.base,
      appSecret: SEGREDO_DO_APP,
      versao: (capacidade) => versaoRegistrada(database.db, 'meta_ads', capacidade),
      armazem,
      esperaDoConteinerMs: 0,
    };
    postNoInstagramConnector.ligar(deps);
    postNaPaginaConnector.ligar(deps);  }, 120_000);
  beforeEach(async () => {
    await resetIpRateLimits();
    ig.normalizar();
  });
  afterAll(async () => {
    await ig.desligar();
    await api?.close();
  });

  /** A empresa com o Instagram e a Página ligados (a Página com as tarefas dadas) e, por padrão, o plano de conteúdo. */
  async function empresa(nome: string, o: { plano?: boolean; tarefas?: string[] } = {}): Promise<EmpresaComCanais> {
    const e = await empresaComCanais(api, nome, { pagina: true, instagram: true, token: TOKEN_DO_INSTAGRAM });
    ig.paginas.set(e.pagina!.externo, o.tarefas ?? ['CREATE_CONTENT', 'MODERATE']);
    if (o.plano ?? true) await ligarFlagDaEmpresa(api, 'plano_conteudo', e.tenantId, true);
    return e;
  }
  /** As três fotos do carrossel: em pé (2:3, decide o 4:5), deitada (4:3) e já em 4:5. */
  async function tresFotos(e: EmpresaComCanais) {
    return [
      await fotoGuardada(e, armazem, { largura: 1200, altura: 1800 }),
      await fotoGuardada(e, armazem, { largura: 1600, altura: 1200 }),
      await fotoGuardada(e, armazem, { largura: 1080, altura: 1350 }),
    ];
  }
  const pedidoDe = async (id: string) =>
    (
      await ownerQuery<{
        status: string;
        status_reason: string | null;
        plan_hash: string;
        before_state: Record<string, unknown>;
        before_version: number;
        brand_id: string;
        provider: string;
        account_id: string;
        resource_id: string;
        tool: string;
        params: Record<string, unknown>;
      }>(`select status, status_reason, plan_hash, before_state, before_version, brand_id, provider, account_id, resource_id, tool, params from liame.action_request where id = $1`, [id])
    )[0]!;
  const canalDe = async (post: string, canal: string) =>
    (
      await ownerQuery<{ status: string; container_id: string | null; external_id: string | null; permalink: string | null; error: string | null }>(
        `select status, container_id, external_id, permalink, error from liame.social_post_channel where post_id = $1 and channel = $2`,
        [post, canal],
      )
    )[0]!;
  const executar = (e: EmpresaComCanais) => executor.executeBatch(20, { tenantIds: [e.tenantId] });
  const passaAEspera = (pedido: string) => ownerQuery(`update liame.action_request set next_attempt_at = now() - interval '1 second' where id = $1`, [pedido]);
  const chamadasA = (fim: string, metodo = 'POST') => ig.chamadas.filter((c) => c.metodo === metodo && c.caminho.endsWith(fim));
  /** O código do app de agora (o mesmo passo pode já ter aprovado outra coisa no teste). */
  const codigo = async (e: EmpresaComCanais) => {
    await ownerQuery(`update liame.app_user set totp_last_step = null where id = $1`, [e.userId]);
    await ownerQuery(`delete from liame.rate_limit where key = $1`, [`segundo-fator:${e.userId}`]);
    return totpCode(e.secret, currentStep());
  };

  /** O novo carrossel pela API, como a tela, sem aprovar. */
  const novoCarrossel = (e: EmpresaComCanais, itens: Array<{ photo_id: string; crop_pos?: number }>, o: { canais?: Array<{ channel: string; text?: string }>; extra?: Record<string, unknown> } = {}) =>
    api.call('POST', '/v1/posts', {
      cookie: e.cookie,
      body: { brand_id: e.brandId, items: itens, publish_at: `${diaEmSaoPaulo(1)}T19:00:00-03:00`, channels: o.canais ?? DOIS_CANAIS, ...(o.extra ?? {}) },
    });

  /** O carrossel aprovado com o código do app e na hora de sair (agora são 12h no fuso da empresa). */
  async function carrosselAprovado(
    e: EmpresaComCanais,
    itens: Array<{ photo_id: string; crop_pos?: number }>,
    canais: Array<{ channel: string; text?: string }> = DOIS_CANAIS,
  ): Promise<{ post: string; pedido: string }> {
    await ownerQuery(`update liame.organization set timezone = $2 where id = $1`, [e.tenantId, FUSO_DO_PEDIDO]);
    const r = await novoCarrossel(e, itens, { canais });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const pedido = r.body.action_id as string;
    const aprovado = await api.call('POST', `/v1/actions/${pedido}/approve`, { cookie: e.cookie, body: { plan_hash: (await pedidoDe(pedido)).plan_hash, code: await codigo(e) } });
    expect(aprovado.status, JSON.stringify(aprovado.body)).toBe(200);
    const umMinutoAtras = new Date(Date.now() - 60_000).toISOString();
    await ownerQuery(`update liame.organization set timezone = $2 where id = $1`, [e.tenantId, fusoComAHora(12)]);
    await ownerQuery(`update liame.social_post set publish_at = $2::timestamptz where id = $1`, [r.body.id, umMinutoAtras]);
    await ownerQuery(`update liame.action_request set next_attempt_at = now() - interval '1 second', before_state = jsonb_set(before_state, '{hora}', to_jsonb($2::text)) where id = $1`, [
      pedido,
      umMinutoAtras,
    ]);
    return { post: r.body.id as string, pedido };
  }

  it('montar: só com a função; as recusas com o campo da foto; a proporção da primeira; as fotos na resposta, no pedido e na auditoria; as regras do banco', async () => {
    const e = await empresa('Brasa Carrossel Monta', { plano: false });
    const fotos = await tresFotos(e);
    const itens = fotos.map((f) => ({ photo_id: f.id }));
    const recusa = (r: { status: number; body: Record<string, unknown> }) => [r.status, r.body.code];
    expect(recusa(await novoCarrossel(e, itens))).toEqual([409, 'funcao-desligada']);
    await ligarFlagDaEmpresa(api, 'plano_conteudo', e.tenantId, true);

    // De 2 a 10 fotos (o contrato), com a frase do carrossel no campo.
    const uma = await novoCarrossel(e, itens.slice(0, 1));
    expect(recusa(uma)).toEqual([400, 'validacao']);
    expect(uma.body.errors).toEqual([{ path: 'items', message: 'O carrossel leva de 2 a 10 fotos' }]);
    const onze = await novoCarrossel(e, Array.from({ length: 11 }, (_, n) => itens[n % 3]!));
    expect(recusa(onze)).toEqual([400, 'validacao']);
    expect(onze.body.errors).toEqual([{ path: 'items', message: 'O carrossel leva de 2 a 10 fotos' }]);

    // A foto de outra marca, a que não está pronta, o vídeo e a repetida: o campo diz qual.
    const outra = await empresa('Brasa Carrossel Outra');
    const deFora = await fotoGuardada(outra, armazem, { largura: 1080, altura: 1080 });
    const r1 = await novoCarrossel(e, [itens[0]!, { photo_id: deFora.id }]);
    expect(recusa(r1)).toEqual([422, 'foto-fora-da-marca']);
    expect(r1.body.errors).toEqual([{ path: 'items.1.photo_id', message: expect.stringContaining('A foto 2 do carrossel') }]);
    const chegando = await fotoGuardada(e, armazem, { largura: 1080, altura: 1080 });
    await ownerQuery(`update liame.brand_photo set status = 'enviando' where id = $1`, [chegando.id]);
    expect(recusa(await novoCarrossel(e, [itens[0]!, itens[1]!, { photo_id: chegando.id }]))).toEqual([422, 'foto-fora-da-marca']);
    await ligarFlagDaEmpresa(api, 'videos', e.tenantId, true);
    const video = await videoGuardado(e, armazem, { duracaoMs: 18_000 });
    const r2 = await novoCarrossel(e, [itens[0]!, { photo_id: video.id }]);
    expect(recusa(r2)).toEqual([422, 'carrossel-so-de-fotos']);
    expect((r2.body.errors as Array<{ path: string }>)[0]!.path).toBe('items.1.photo_id');
    const r3 = await novoCarrossel(e, [itens[0]!, itens[1]!, itens[0]!]);
    expect(recusa(r3)).toEqual([422, 'foto-repetida']);
    expect((r3.body.errors as Array<{ path: string }>)[0]!.path).toBe('items.2.photo_id');

    // A foto e o carrossel juntos (ou nenhum), o Story, o pacote, o recorte do post e a capa.
    expect(recusa(await novoCarrossel(e, itens, { extra: { photo_id: fotos[0]!.id } }))).toEqual([422, 'foto-ou-carrossel']);
    const semFoto = await api.call('POST', '/v1/posts', {
      cookie: e.cookie,
      body: { brand_id: e.brandId, publish_at: `${diaEmSaoPaulo(1)}T19:00:00-03:00`, channels: DOIS_CANAIS },
    });
    expect(recusa(semFoto)).toEqual([422, 'foto-ou-carrossel']);
    expect(recusa(await novoCarrossel(e, itens, { extra: { format: 'story' }, canais: [{ channel: 'instagram' }] }))).toEqual([422, 'carrossel-sem-story']);
    expect(recusa(await novoCarrossel(e, itens, { canais: [...DOIS_CANAIS, { channel: 'tiktok', text: 'Smash' }] }))).toEqual([422, 'carrossel-sem-pacote']);
    expect(recusa(await novoCarrossel(e, itens, { extra: { crop_pos: 10 } }))).toEqual([422, 'recorte-por-foto']);
    expect(recusa(await novoCarrossel(e, itens, { extra: { cover_offset_ms: 1_000 } }))).toEqual([422, 'capa-so-no-video']);
    // O texto continua obrigatório, como no post.
    expect(recusa(await novoCarrossel(e, itens, { canais: [{ channel: 'instagram' }] }))).toEqual([422, 'texto-vazio']);

    // O carrossel: a primeira em pé decide o 4:5; a deitada vai recortada na posição escolhida; a que já está em 4:5, sem
    // recorte (o que veio é ignorado, como no post de foto que cabe).
    const r = await novoCarrossel(e, [{ photo_id: fotos[0]!.id, crop_pos: 0 }, { photo_id: fotos[1]!.id, crop_pos: 30 }, { photo_id: fotos[2]!.id, crop_pos: 90 }]);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body).toMatchObject({ kind: 'post', media: 'carrossel', carousel_aspect: '4:5', photo_id: fotos[0]!.id, crop_pos: null, status: 'esperando_aprovacao' });
    expect(r.body.items).toEqual([
      { position: 1, photo_id: fotos[0]!.id, crop_pos: 0 },
      { position: 2, photo_id: fotos[1]!.id, crop_pos: 30 },
      { position: 3, photo_id: fotos[2]!.id, crop_pos: null },
    ]);
    expect(r.body.format).toBeUndefined();
    const estado = (await pedidoDe(r.body.action_id)).before_state as { proporcao?: string; foto: { id: string }; itens?: unknown[] };
    expect(estado.proporcao).toBe('4:5');
    expect(estado.foto.id).toBe(fotos[0]!.id);
    expect(estado.itens).toEqual([
      { posicao: 1, foto: { id: fotos[0]!.id, sha256: fotos[0]!.sha256 }, recorte: 0 },
      { posicao: 2, foto: { id: fotos[1]!.id, sha256: fotos[1]!.sha256 }, recorte: 30 },
      { posicao: 3, foto: { id: fotos[2]!.id, sha256: fotos[2]!.sha256 }, recorte: null },
    ]);
    const [ev] = await ownerQuery<{ after: Record<string, unknown> }>(`select after from liame.audit_event where tenant_id = $1 and action = 'posts.criar' and resource_id = $2`, [e.tenantId, r.body.id]);
    expect(ev!.after).toMatchObject({ media: 'carrossel', carousel_aspect: '4:5', canais: ['instagram', 'facebook'] });
    expect((ev!.after.itens as unknown[]).length).toBe(3);

    // Só na Página: nada se recorta (as fotos vão inteiras); a primeira deitada decide o 1:1.
    const soPagina = await novoCarrossel(e, [{ photo_id: fotos[1]!.id, crop_pos: 20 }, { photo_id: fotos[0]!.id }], { canais: [{ channel: 'facebook', text: TEXTO_DA_PAGINA }] });
    expect(soPagina.status, JSON.stringify(soPagina.body)).toBe(201);
    expect(soPagina.body).toMatchObject({ carousel_aspect: '1:1' });
    expect((soPagina.body.items as Array<{ crop_pos: number | null }>).map((i) => i.crop_pos)).toEqual([null, null]);

    // O post de foto segue como antes: sem as chaves do carrossel, na resposta e no pedido.
    const post = await api.call('POST', '/v1/posts', {
      cookie: e.cookie,
      body: { brand_id: e.brandId, photo_id: fotos[2]!.id, publish_at: `${diaEmSaoPaulo(1)}T19:00:00-03:00`, channels: [{ channel: 'instagram', text: LEGENDA }] },
    });
    expect(post.status, JSON.stringify(post.body)).toBe(201);
    expect([post.body.media, post.body.items, post.body.carousel_aspect]).toEqual([undefined, undefined, undefined]);
    const doPost = (await pedidoDe(post.body.action_id)).before_state;
    expect(['itens', 'proporcao'].filter((k) => k in doPost)).toEqual([]);

    // As regras do banco (V119): cada `check` novo com o caso que passa (o carrossel acima) e o que não passa.
    const violada = async (sql: string, params: unknown[]): Promise<string | null> => {
      try {
        await ownerQuery(sql, params);
        return null;
      } catch (err) {
        return (err as { constraint?: string }).constraint ?? String(err);
      }
    };
    const item = `insert into liame.social_post_item (id, tenant_id, post_id, position, photo_id, photo_sha256, crop_pos, instagram_object_key) values (gen_random_uuid(), $1, $2, $3, null, $4, $5, $6)`;
    const sha = fotos[0]!.sha256;
    expect(await violada(item, [e.tenantId, r.body.id, 11, sha, null, null])).toBe('social_post_item_posicao');
    expect(await violada(item, [e.tenantId, r.body.id, 4, 'abc', null, null])).toBe('social_post_item_resumo');
    expect(await violada(item, [e.tenantId, r.body.id, 4, sha, 101, null])).toBe('social_post_item_recorte');
    expect(await violada(item, [e.tenantId, r.body.id, 4, sha, null, ''])).toBe('social_post_item_chave');
    expect(await violada(item, [e.tenantId, r.body.id, 1, sha, null, null])).toBe('social_post_item_ordem');
    expect(await violada(`update liame.social_post set carousel_aspect = '16:9' where id = $1`, [r.body.id])).toBe('social_post_carrossel_check');
    expect(await violada(`update liame.social_post set carousel_aspect = null where id = $1`, [r.body.id])).toBe('social_post_carrossel_check');
    expect(await violada(`update liame.social_post set carousel_aspect = '1:1' where id = $1`, [post.body.id])).toBe('social_post_carrossel_check');
    expect(await violada(`update liame.social_post set format = 'story' where id = $1`, [r.body.id])).toBe('social_post_carrossel_check');
    expect(await violada(`update liame.social_post set crop_pos = 50 where id = $1`, [r.body.id])).toBe('social_post_midia_check');
    // A mídia fora da lista fere as duas regras da mídia (a de cada valor e a dos campos de cada uma); o banco diz uma.
    expect(['social_post_media_check', 'social_post_midia_check']).toContain(await violada(`update liame.social_post set media = 'album' where id = $1`, [post.body.id]));
  }, 120_000);

  it('a aprovação: o hash cobre cada foto e o recorte; mudar a hora leva as fotos; a foto apagada depois segura o post sem chamar a rede', async () => {
    const e = await empresa('Brasa Carrossel Aprova');
    const fotos = await tresFotos(e);
    await ownerQuery(`update liame.organization set timezone = $2 where id = $1`, [e.tenantId, FUSO_DO_PEDIDO]);
    const r = await novoCarrossel(e, fotos.map((f) => ({ photo_id: f.id, crop_pos: 40 })));
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const pedido = await pedidoDe(r.body.action_id);
    // O hash do pedido é o do plano com as fotos; trocar o recorte ou o resumo de uma foto muda o hash.
    const entrada = { tool: pedido.tool, brand_id: pedido.brand_id, provider: pedido.provider, account_id: pedido.account_id, resource_id: pedido.resource_id, params: pedido.params };
    const hash = (estado: Record<string, unknown>) => planHashOf(entrada, TOOLS.post_publicar!.plan(estado, {}), pedido.before_version);
    expect(hash(pedido.before_state)).toBe(pedido.plan_hash);
    const itens = pedido.before_state.itens as Array<{ posicao: number; foto: { id: string; sha256: string }; recorte: number | null }>;
    const comOutroRecorte = { ...pedido.before_state, itens: itens.map((i) => (i.posicao === 2 ? { ...i, recorte: 41 } : i)) };
    const comOutraFoto = { ...pedido.before_state, itens: itens.map((i) => (i.posicao === 3 ? { ...i, foto: { ...i.foto, sha256: 'f'.repeat(64) } } : i)) };
    const emOutraOrdem = { ...pedido.before_state, itens: [itens[1]!, itens[0]!, itens[2]!].map((i, n) => ({ ...i, posicao: n + 1 })) };
    expect(new Set([pedido.plan_hash, hash(comOutroRecorte), hash(comOutraFoto), hash(emOutraOrdem)]).size).toBe(4);
    // A foto de um item que sumiu: o plano recusa.
    expect(() => TOOLS.post_publicar!.plan({ ...pedido.before_state, itens: itens.map((i) => (i.posicao === 2 ? { ...i, foto: null } : i)) }, {})).toThrow(/Uma das fotos deste carrossel/);

    // Aprovado com o código; mudar a hora faz o pedido novo com as mesmas fotos.
    const aprovado = await api.call('POST', `/v1/actions/${r.body.action_id}/approve`, { cookie: e.cookie, body: { plan_hash: pedido.plan_hash, code: await codigo(e) } });
    expect(aprovado.status, JSON.stringify(aprovado.body)).toBe(200);
    const mudou = await api.call('POST', `/v1/posts/${r.body.id}/reschedule`, { cookie: e.cookie, body: { publish_at: `${diaEmSaoPaulo(2)}T19:00:00-03:00`, code: await codigo(e) } });
    expect(mudou.status, JSON.stringify(mudou.body)).toBe(200);
    expect(mudou.body).toMatchObject({ status: 'agendado', media: 'carrossel' });
    const novo = await pedidoDe(mudou.body.action_id);
    expect(novo.before_state.itens).toEqual(itens);
    expect(novo.before_state.proporcao).toBe('4:5');

    // A foto 2 sai das Fotos antes da hora: o post não sai, e a rede não é chamada.
    await ownerQuery(`update liame.brand_photo set removed_at = now() where id = $1`, [fotos[1]!.id]);
    await ownerQuery(`update liame.organization set timezone = $2 where id = $1`, [e.tenantId, fusoComAHora(12)]);
    await ownerQuery(`update liame.action_request set next_attempt_at = now() - interval '1 second', before_state = jsonb_set(before_state, '{hora}', to_jsonb($2::text)) where id = $1`, [
      mudou.body.action_id,
      new Date(Date.now() - 60_000).toISOString(),
    ]);
    await ownerQuery(`update liame.social_post set publish_at = now() - interval '1 minute' where id = $1`, [r.body.id]);
    expect(await executar(e)).toBe(1);
    expect(await pedidoDe(mudou.body.action_id)).toMatchObject({
      status: 'falhou',
      status_reason: 'Uma das fotos deste carrossel foi apagada nas Fotos: o post não sai. Faça um post novo com as fotos de agora.',
    });
    expect(ig.chamadas).toEqual([]);
    expect([(await canalDe(r.body.id, 'instagram')).status, (await canalDe(r.body.id, 'facebook')).status]).toEqual(['aguardando', 'aguardando']);
  }, 120_000);

  it('publicar nos dois canais: os contêineres das fotos recortadas e o do carrossel; as fotos sem post e o feed; a cota conta uma; tirar das redes', async () => {
    const e = await empresa('Brasa Carrossel Publica');
    const ig1 = e.instagram!.externo;
    const pagina = e.pagina!.externo;
    const fotos = await tresFotos(e);
    // O limite do dia: com a cota cheia, o carrossel espera, sem criar contêiner nenhum.
    ig.cota = { usados: 50, total: 50 };
    const { post, pedido } = await carrosselAprovado(e, [{ photo_id: fotos[0]!.id, crop_pos: 0 }, { photo_id: fotos[1]!.id, crop_pos: 100 }, { photo_id: fotos[2]!.id }]);
    await executar(e);
    expect((await pedidoDe(pedido)).status).toBe('aprovada');
    expect([ig.contar('content_publishing_limit'), ig.contar('media', 'POST')]).toEqual([1, 0]);

    // Com UM lugar na cota, o carrossel inteiro sai: um carrossel é uma publicação.
    ig.normalizar();
    ig.cota = { usados: 49, total: 50 };
    await passaAEspera(pedido);
    await executar(e);
    expect(await pedidoDe(pedido)).toMatchObject({ status: 'executada', status_reason: null });

    // O Instagram: três contêineres de foto (sem legenda, `is_carousel_item`), o do carrossel com a legenda e os filhos na
    // ordem, a situação e uma publicação só.
    const criar = chamadasA(`/${ig1}/media`);
    expect(criar).toHaveLength(4);
    expect(criar.slice(0, 3).map((c) => Object.keys(c.corpo ?? {}).sort())).toEqual(Array(3).fill(['image_url', 'is_carousel_item']));
    expect(criar[3]!.corpo).toMatchObject({ media_type: 'CAROUSEL', caption: LEGENDA });
    const filhos = [...ig.conteineres.values()].filter((x) => x.tipo === 'ITEM' && x.ig === ig1).map((x) => x.id);
    expect(criar[3]!.corpo?.children).toBe(filhos.join(','));
    expect([ig.contar('media_publish'), ig.contar('content_publishing_limit')]).toEqual([1, 1]);
    const [publicado] = ig.postsDe(ig1);
    expect(publicado).toMatchObject({ caption: LEGENDA, media_type: 'CAROUSEL_ALBUM' });
    // Cada foto na proporção do carrossel (4:5): a em pé pelo topo (a faixa vermelha fica), a deitada pela direita, e a
    // que já estava em 4:5, inteira.
    const [a, b, c] = ig.imagensDoCarrossel(publicado!);
    expect(await Promise.all([a!, b!, c!].map(async (img) => { const m = await sharp(img).metadata(); return [m.width, m.height]; }))).toEqual([
      [1200, 1500],
      [960, 1200],
      [1080, 1350],
    ]);
    expect((await corNoPonto(a!, 600, 5)).r).toBeGreaterThan(180);
    expect(c!.equals(armazem.objetos.get(fotos[2]!.chave)!)).toBe(true);
    const igCanal = await canalDe(post, 'instagram');
    expect(igCanal).toMatchObject({ status: 'publicado', external_id: publicado!.id, permalink: publicado!.permalink, error: null });
    // Os recortes saíram do armazenamento, e as chaves também.
    expect([...armazem.objetos.keys()].filter((k) => k.includes(`/post/${post}`))).toEqual([]);
    const chaves = await ownerQuery<{ instagram_object_key: string | null }>(`select instagram_object_key from liame.social_post_item where post_id = $1`, [post]);
    expect(chaves.map((l) => l.instagram_object_key)).toEqual([null, null, null]);

    // A Página: as três fotos inteiras sem post e o feed com o texto e as fotos na ordem.
    const enviadas = chamadasA(`/${pagina}/photos`);
    expect(enviadas.map((x) => x.corpo?.published)).toEqual(['false', 'false', 'false']);
    const doFeed = chamadasA(`/${pagina}/feed`);
    expect(doFeed).toHaveLength(1);
    const semPost = ig.fotosSemPost.filter((f) => f.pagina === pagina).reverse();
    expect(doFeed[0]!.corpo).toEqual({ message: TEXTO_DA_PAGINA, attached_media: semPost.map((f) => ({ media_fbid: f.id })) });
    expect(semPost.map((f, n) => f.imagem!.equals(armazem.objetos.get(fotos[n]!.chave)!))).toEqual([true, true, true]);
    const [naPagina] = ig.carrosseisNaPagina(pagina);
    expect(await canalDe(post, 'facebook')).toMatchObject({ status: 'publicado', external_id: naPagina!.id, permalink: naPagina!.permalink_url, error: null });
    // Na primeira tentativa, nada a conferir: nenhuma leitura dos posts da Página.
    expect(chamadasA(`/${pagina}/posts`, 'GET')).toEqual([]);
    expect(ig.defeitos).toEqual([]);

    // A Agenda: publicado, com as fotos.
    const lido = await api.call('GET', `/v1/posts/${post}`, { cookie: e.cookie });
    expect(lido.body).toMatchObject({ status: 'publicado', media: 'carrossel', carousel_aspect: '4:5' });
    expect((lido.body.items as Array<{ photo_id: string }>).map((i) => i.photo_id)).toEqual(fotos.map((f) => f.id));

    // Tirar das redes: o carrossel inteiro sai do Instagram e da Página.
    const t = await api.call('POST', `/v1/posts/${post}/unpublish`, { cookie: e.cookie, body: { code: await codigo(e) } });
    expect(t.status, JSON.stringify(t.body)).toBe(200);
    await executar(e);
    expect((await pedidoDe(t.body.removal.action_id)).status).toBe('executada');
    expect([(await canalDe(post, 'instagram')).status, (await canalDe(post, 'facebook')).status]).toEqual(['apagado', 'apagado']);
    expect(ig.chamadas.filter((x) => x.metodo === 'DELETE').map((x) => x.caminho.split('/').at(-1))).toEqual([publicado!.id, naPagina!.id]);
    expect(ig.postsDe(ig1)).toEqual([]);
    expect(ig.carrosseisNaPagina(pagina)).toEqual([]);
  }, 120_000);

  it('a nova tentativa não duplica: a resposta perdida no Instagram e no feed, e o carrossel que ainda prepara', async () => {
    const e = await empresa('Brasa Carrossel Uma Vez');
    const ig1 = e.instagram!.externo;
    const pagina = e.pagina!.externo;
    const fotos = await tresFotos(e);
    const itens = fotos.slice(0, 2).map((f) => ({ photo_id: f.id }));

    // O Instagram publica, mas a resposta não chega: a volta seguinte acha o carrossel pela legenda e não publica de novo.
    const doIg = await carrosselAprovado(e, itens, [{ channel: 'instagram', text: LEGENDA }]);
    ig.perderARespostaDaPublicacao = true;
    await executar(e);
    expect((await pedidoDe(doIg.pedido)).status).toBe('aprovada');
    await passaAEspera(doIg.pedido);
    await executar(e);
    expect((await pedidoDe(doIg.pedido)).status).toBe('executada');
    expect(ig.postsDe(ig1)).toHaveLength(1);
    expect([ig.contar('media_publish'), chamadasA(`/${ig1}/media`).length]).toEqual([1, 3]);
    expect(await canalDe(doIg.post, 'instagram')).toMatchObject({ status: 'publicado', external_id: ig.postsDe(ig1)[0]!.id });

    // A Página publica o feed, mas a resposta não chega: a volta seguinte acha o post pelo texto e não publica de novo,
    // nem manda as fotos outra vez.
    ig.normalizar();
    const daPagina = await carrosselAprovado(e, itens, [{ channel: 'facebook', text: TEXTO_DA_PAGINA }]);
    ig.perderARespostaDoFeed = true;
    await executar(e);
    expect((await pedidoDe(daPagina.pedido)).status).toBe('aprovada');
    expect((await canalDe(daPagina.post, 'facebook')).status).toBe('publicando');
    await passaAEspera(daPagina.pedido);
    await executar(e);
    expect((await pedidoDe(daPagina.pedido)).status).toBe('executada');
    const naPagina = ig.carrosseisNaPagina(pagina);
    expect(naPagina).toHaveLength(1);
    expect([chamadasA(`/${pagina}/feed`).length, chamadasA(`/${pagina}/photos`).length, chamadasA(`/${pagina}/posts`, 'GET').length]).toEqual([1, 2, 1]);
    expect(await canalDe(daPagina.post, 'facebook')).toMatchObject({ status: 'publicado', external_id: naPagina[0]!.id, permalink: naPagina[0]!.permalink_url });

    // O carrossel que ainda prepara: o pedido espera um minuto e, na volta, publica o MESMO contêiner, sem fotos novas.
    ig.normalizar();
    ig.situacaoAoCriar = 'IN_PROGRESS';
    const prepara = await carrosselAprovado(e, [itens[1]!, itens[0]!], [{ channel: 'instagram', text: `${LEGENDA} De novo.` }]);
    await executar(e);
    expect((await pedidoDe(prepara.pedido)).status).toBe('aprovada');
    const conteiner = (await canalDe(prepara.post, 'instagram')).container_id!;
    expect(ig.conteineres.get(conteiner)).toMatchObject({ tipo: 'CAROUSEL', status: 'IN_PROGRESS' });
    ig.conteineres.get(conteiner)!.status = 'FINISHED';
    await passaAEspera(prepara.pedido);
    await executar(e);
    expect((await pedidoDe(prepara.pedido)).status).toBe('executada');
    expect(chamadasA(`/${ig1}/media`)).toHaveLength(3);
    expect(chamadasA(`/${ig1}/media_publish`).map((c) => c.corpo?.creation_id)).toEqual([conteiner]);
    expect(ig.postsDe(ig1)).toHaveLength(2);
    expect(ig.defeitos).toEqual([]);
  }, 120_000);

  it('ERR-206 (V179): dois carrosséis com o mesmo texto na Página; o segundo, criado antes de o primeiro sair, não toma o post do primeiro por seu', async () => {
    const e = await empresa('Brasa Carrossel Mesmo Texto');
    const pagina = e.pagina!.externo;
    const fotos = await tresFotos(e);
    // O segundo nasce primeiro e espera a hora dele; o primeiro sai antes, só na Página, com o mesmo texto.
    const segundo = await carrosselAprovado(e, fotos.slice(0, 2).map((f) => ({ photo_id: f.id })));
    await ownerQuery(`update liame.action_request set next_attempt_at = now() + interval '1 hour' where id = $1`, [segundo.pedido]);
    const primeiro = await carrosselAprovado(e, fotos.slice(1).map((f) => ({ photo_id: f.id })), [{ channel: 'facebook', text: TEXTO_DA_PAGINA }]);
    expect(await executar(e)).toBe(1);
    expect((await pedidoDe(primeiro.pedido)).status).toBe('executada');

    // A vez do segundo: a Página recusa o feed (a tentativa fica anotada), e o Instagram sai.
    ig.falhas.set('feed', [{ status: 400, corpo: { error: { message: 'Erro de teste', code: 100 } } }]);
    await passaAEspera(segundo.pedido);
    expect(await executar(e)).toBe(1);
    expect((await pedidoDe(segundo.pedido)).status).toBe('falhou');
    expect((await canalDe(segundo.post, 'facebook')).status).toBe('falhou');

    // "Tentar de novo": a conferência lê os posts da Página e acha o do primeiro, com o mesmo texto, depois da criação do
    // segundo; ele é de outro canal do Liame, então o segundo publica o dele.
    const tentou = await api.call('POST', `/v1/posts/${segundo.post}/retry`, { cookie: e.cookie });
    expect(tentou.status, JSON.stringify(tentou.body)).toBe(200);
    await executar(e);
    expect((await pedidoDe(tentou.body.action_id)).status).toBe('executada');
    expect(chamadasA(`/${pagina}/posts`, 'GET')).toHaveLength(1);
    expect(ig.carrosseisNaPagina(pagina)).toHaveLength(2);
    const [a, b] = [await canalDe(primeiro.post, 'facebook'), await canalDe(segundo.post, 'facebook')];
    expect(b.status).toBe('publicado');
    expect(b.external_id).not.toBe(a.external_id);
  }, 120_000);

  it('a falha de um canal: o carrossel recusado pelo Instagram pede um post novo; a Página sem a tarefa sai pelo "Tentar de novo", sem repetir o Instagram', async () => {
    const e = await empresa('Brasa Carrossel Falha', { tarefas: ['MODERATE'] });
    const ig1 = e.instagram!.externo;
    const pagina = e.pagina!.externo;
    const fotos = await tresFotos(e);
    const itens = fotos.map((f) => ({ photo_id: f.id }));

    // A Página sem a tarefa de publicar: o Instagram sai, a Página não, e o post fica "em parte".
    const { post, pedido } = await carrosselAprovado(e, itens);
    await executar(e);
    expect((await pedidoDe(pedido)).status).toBe('falhou');
    expect((await pedidoDe(pedido)).status_reason).toContain('O post saiu no Instagram.');
    const pg = await canalDe(post, 'facebook');
    expect(pg.status).toBe('falhou');
    expect(pg.error).toContain('A Meta não deixou o Liame publicar nesta Página');
    const lido = await api.call('GET', `/v1/posts/${post}`, { cookie: e.cookie });
    expect(lido.body.status).toBe('em_parte');
    const naAgenda = (lido.body.channels as Array<{ channel: string; retry_until: string | null }>).find((c) => c.channel === 'facebook')!;
    expect(naAgenda.retry_until).not.toBeNull();

    // Com a tarefa dada, "Tentar de novo" manda o mesmo carrossel só na Página.
    ig.paginas.set(pagina, ['CREATE_CONTENT', 'MODERATE']);
    const tentou = await api.call('POST', `/v1/posts/${post}/retry`, { cookie: e.cookie });
    expect(tentou.status, JSON.stringify(tentou.body)).toBe(200);
    await executar(e);
    expect((await pedidoDe(tentou.body.action_id)).status).toBe('executada');
    expect([(await canalDe(post, 'instagram')).status, (await canalDe(post, 'facebook')).status]).toEqual(['publicado', 'publicado']);
    expect(ig.postsDe(ig1)).toHaveLength(1);
    expect(ig.contar('media_publish')).toBe(1);
    expect(ig.carrosseisNaPagina(pagina)).toHaveLength(1);
    expect(ig.carrosseisNaPagina(pagina)[0]!.anexos).toHaveLength(3);

    // O Instagram recusa o carrossel (a situação ERROR): o canal não sai, e o motivo pede um post novo (sem "Tentar de
    // novo"); a Página sai.
    ig.normalizar();
    ig.situacaoAoCriar = 'ERROR';
    const recusado = await carrosselAprovado(e, itens.slice(1), [
      { channel: 'instagram', text: `${LEGENDA} Outra vez.` },
      { channel: 'facebook', text: `${TEXTO_DA_PAGINA} Outra vez.` },
    ]);
    await executar(e);
    expect((await pedidoDe(recusado.pedido)).status).toBe('falhou');
    const igCanal = await canalDe(recusado.post, 'instagram');
    expect(igCanal.status).toBe('falhou');
    expect(igCanal.error).toBe('O Instagram não aceitou uma das fotos deste carrossel. O post não saiu no Instagram. Faça um post novo com outras fotos.');
    expect((await canalDe(recusado.post, 'facebook')).status).toBe('publicado');
    const depois = await api.call('GET', `/v1/posts/${recusado.post}`, { cookie: e.cookie });
    expect((depois.body.channels as Array<{ retry_until: string | null }>).map((c) => c.retry_until)).toEqual([null, null]);
    expect((await api.call('POST', `/v1/posts/${recusado.post}/retry`, { cookie: e.cookie })).body.code).toBe('tentar-nao-adianta');
    expect(ig.defeitos).toEqual([]);
  }, 120_000);
});
