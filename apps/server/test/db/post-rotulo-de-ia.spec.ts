import { randomUUID } from 'node:crypto';
import type { Database } from '@liame/database';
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

// PC15, parte 1 (`plano-conteudo.md` §18, L3 e D-PC-77; base §20.6): o post cuja mídia a IA mexeu (a foto editada pelo DMS
// Graph, uma linha nova em `brand_photo` com `edited_at`, migration 0164) sai com `is_ai_generated=true` no contêiner do
// Instagram, contra a Meta de mentira que segue a referência de `/{ig-user-id}/media` (v27.0) e o changelog de 22/06/2026
// (no carrossel, só no contêiner dele: o item que leva o campo é recusado). O que se prova:
//   - o post de foto: a ajustada leva o campo; a foto como a loja enviou, não; a Página não leva nada novo; a Agenda diz
//     `ai_media`; o estado que a aprovação assina é o mesmo de antes (sem chave nova: o hash não muda);
//   - o carrossel com UMA foto ajustada: o campo só no contêiner do carrossel, nunca nos itens;
//   - o Story com a foto ajustada, o Reels com a capa ajustada e o vídeo montado com uma foto ajustada dentro;
//   - a nova tentativa (o contêiner que venceu antes de publicar) manda o mesmo campo no contêiner novo;
//   - a mídia criada do zero com o símbolo de IA (A7, W15g; migration 0203): a cópia com o símbolo sai no Instagram, presa
//     na hora do post; sem o símbolo, o original; o `is_ai_generated` fica nos dois.

const LEGENDA = 'O smash saindo da chapa na Casa Brasa. Peça pelo link da bio.';
const NA_PAGINA = 'O smash saindo da chapa, agora, na Casa Brasa.';
const FUSO_DO_PEDIDO = 'America/Sao_Paulo';
const OPCOES = { light: true, background: true, framing: 'original' };

/** `AAAA-MM-DD` de hoje mais `n` dias, em São Paulo. */
const diaEmSaoPaulo = (n: number): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: FUSO_DO_PEDIDO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() + n * 86_400_000));

/** Um fuso em que agora é `hora` no relógio (`Etc/GMT±N`), como nos testes do post. */
function fusoComAHora(hora: number): string {
  let diferenca = (hora - new Date().getUTCHours()) % 24;
  if (diferenca < 0) diferenca += 24;
  if (diferenca > 12) diferenca -= 24;
  return diferenca === 0 ? 'Etc/GMT' : `Etc/GMT${diferenca > 0 ? '-' : '+'}${Math.abs(diferenca)}`;
}

describe.skipIf(!hasDb)('a marca de IA na publicação (PC15, parte 1)', () => {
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
    ig.buscarImagem = (endereco) => {
      const m = /^memoria:\/\/imagens\/(.+)\?valido=\d+$/.exec(endereco);
      return m ? (armazem.objetos.get(m[1]!) ?? null) : null;
    };
    const vault = api.app.get(VaultService);
    const deps: DependenciasDoPost = {
      lerSegredo: (tx, id) => vault.readSecret(tx, id),
      cliente: () => new ClienteConector(database.db, { enderecos: { meta_ads: [ig.base, ig.rupload] }, tentativas: 1, balde: { capacidade: 10_000, porSegundo: 1_000 } }),
      graphUrl: ig.base,
      ruploadUrl: ig.rupload,
      appSecret: SEGREDO_DO_APP,
      versao: (capacidade) => versaoRegistrada(database.db, 'meta_ads', capacidade),
      armazem,
      esperaDoConteinerMs: 0,
    };
    postNoInstagramConnector.ligar(deps);
    postNaPaginaConnector.ligar(deps);
  }, 120_000);
  beforeEach(async () => {
    await resetIpRateLimits();
    ig.normalizar();
  });
  afterAll(async () => {
    await ig.desligar();
    await api?.close();
  });

  /** A empresa com o Instagram e a Página (com a tarefa de publicar), o carrossel, os vídeos e os Stories. */
  async function empresa(nome: string): Promise<EmpresaComCanais> {
    const e = await empresaComCanais(api, nome, { pagina: true, instagram: true, token: TOKEN_DO_INSTAGRAM });
    ig.paginas.set(e.pagina!.externo, ['CREATE_CONTENT', 'MODERATE']);
    for (const flag of ['plano_conteudo', 'videos', 'stories'] as const) await ligarFlagDaEmpresa(api, flag, e.tenantId, true);
    return e;
  }
  /** A foto editada pelo DMS Graph a partir de `original`, como o Graph a guarda depois da conferência: uma linha nova, pronta. */
  async function ajustada(e: EmpresaComCanais, original: string, medidas = { largura: 1080, altura: 1080 }) {
    const f = await fotoGuardada(e, armazem, medidas);
    await ownerQuery(
      `update liame.brand_photo set kind = 'foto_produto', edited_at = now(), edited_from_id = $2, edit_options = $3::jsonb, edit_prompt = 'Mais luz no balcão',
              edit_confirmed_at = now() where id = $1`,
      [f.id, original, JSON.stringify(OPCOES)],
    );
    return f;
  }
  const pedidoDe = async (id: string) =>
    (
      await ownerQuery<{ status: string; plan_hash: string; before_state: Record<string, unknown>; before_version: number; brand_id: string; provider: string; account_id: string; resource_id: string; tool: string; params: Record<string, unknown> }>(
        `select status, plan_hash, before_state, before_version, brand_id, provider, account_id, resource_id, tool, params from liame.action_request where id = $1`,
        [id],
      )
    )[0]!;
  const canalDe = async (post: string, canal = 'instagram') =>
    (await ownerQuery<{ status: string; container_id: string | null }>(`select status, container_id from liame.social_post_channel where post_id = $1 and channel = $2`, [post, canal]))[0]!;
  const executar = (e: EmpresaComCanais) => executor.executeBatch(20, { tenantIds: [e.tenantId] });
  const passaAEspera = (pedido: string) => ownerQuery(`update liame.action_request set next_attempt_at = now() - interval '1 second' where id = $1`, [pedido]);
  const criar = (e: EmpresaComCanais) => ig.chamadas.filter((c) => c.metodo === 'POST' && c.caminho.endsWith(`/${e.instagram!.externo}/media`));

  /** O post pela API, como a tela, aprovado com o código do app e na hora de sair (agora são 12h no fuso da empresa). */
  async function aprovado(e: EmpresaComCanais, corpo: Record<string, unknown>): Promise<{ post: string; pedido: string; assinado: Awaited<ReturnType<typeof pedidoDe>> }> {
    await ownerQuery(`update liame.organization set timezone = $2 where id = $1`, [e.tenantId, FUSO_DO_PEDIDO]);
    const r = await api.call('POST', '/v1/posts', { cookie: e.cookie, body: { brand_id: e.brandId, publish_at: `${diaEmSaoPaulo(1)}T19:00:00-03:00`, ...corpo } });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const pedido = r.body.action_id as string;
    // O pedido como a aprovação o assina, antes de o teste mudar a hora do estado para sair agora.
    const assinado = await pedidoDe(pedido);
    await ownerQuery(`update liame.app_user set totp_last_step = null where id = $1`, [e.userId]);
    await ownerQuery(`delete from liame.rate_limit where key = $1`, [`segundo-fator:${e.userId}`]);
    const ok = await api.call('POST', `/v1/actions/${pedido}/approve`, { cookie: e.cookie, body: { plan_hash: assinado.plan_hash, code: totpCode(e.secret, currentStep()) } });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    const umMinutoAtras = new Date(Date.now() - 60_000).toISOString();
    await ownerQuery(`update liame.organization set timezone = $2 where id = $1`, [e.tenantId, fusoComAHora(12)]);
    await ownerQuery(`update liame.social_post set publish_at = $2::timestamptz where id = $1`, [r.body.id, umMinutoAtras]);
    await ownerQuery(`update liame.action_request set next_attempt_at = now() - interval '1 second', before_state = jsonb_set(before_state, '{hora}', to_jsonb($2::text)) where id = $1`, [
      pedido,
      umMinutoAtras,
    ]);
    return { post: r.body.id as string, pedido, assinado };
  }
  const lido = async (e: EmpresaComCanais, post: string) => (await api.call('GET', `/v1/posts/${post}`, { cookie: e.cookie })).body as Record<string, unknown>;

  it('o post de foto: a ajustada leva is_ai_generated, a da loja não; a Página não leva nada novo; a Agenda diz; o estado da aprovação é o de antes', async () => {
    const e = await empresa('Brasa Rotulo Foto');
    const original = await fotoGuardada(e, armazem, { largura: 1080, altura: 1080 });
    const editada = await ajustada(e, original.id);

    const comIa = await aprovado(e, {
      photo_id: editada.id,
      channels: [
        { channel: 'instagram', text: LEGENDA },
        { channel: 'facebook', text: NA_PAGINA },
      ],
    });
    // Antes de sair, a Agenda e Aprovações já dizem: o post leva a mídia ajustada.
    expect((await lido(e, comIa.post)).ai_media).toBe('ajustada');
    // O estado que a aprovação assina não ganhou chave: o hash é o mesmo de um post sem a edição.
    const p = comIa.assinado;
    expect(Object.keys(p.before_state).sort()).toEqual(['canais', 'foto', 'hora', 'hora_local', 'post', 'recorte']);
    const entrada = { tool: p.tool, brand_id: p.brand_id, provider: p.provider, account_id: p.account_id, resource_id: p.resource_id, params: p.params };
    expect(planHashOf(entrada, TOOLS.post_publicar!.plan(p.before_state, {}), p.before_version)).toBe(p.plan_hash);

    await executar(e);
    expect((await pedidoDe(comIa.pedido)).status).toBe('executada');
    const [doIg] = criar(e);
    expect(doIg!.corpo).toMatchObject({ caption: LEGENDA, is_ai_generated: 'true' });
    expect(Object.keys(doIg!.corpo ?? {}).sort()).toEqual(['caption', 'image_url', 'is_ai_generated']);
    // A Página do Facebook: nada novo (o campo equivalente está [confirmar]).
    const naPagina = ig.chamadas.filter((c) => c.metodo === 'POST' && c.caminho.endsWith(`/${e.pagina!.externo}/photos`));
    expect(naPagina).toHaveLength(1);
    expect(JSON.stringify(naPagina[0]!.corpo)).not.toContain('ai_generated');

    // A foto como a loja enviou: sem o campo, e a Agenda sem a chave.
    ig.normalizar();
    const daLoja = await aprovado(e, { photo_id: original.id, channels: [{ channel: 'instagram', text: `${LEGENDA} De novo.` }] });
    expect((await lido(e, daLoja.post)).ai_media).toBeUndefined();
    await executar(e);
    expect((await pedidoDe(daLoja.pedido)).status).toBe('executada');
    expect(Object.keys(criar(e)[0]!.corpo ?? {}).sort()).toEqual(['caption', 'image_url']);

    // A original apagada depois: a ajustada continua ajustada (a marca é o `edited_at`, não a original).
    await ownerQuery(`delete from liame.brand_photo where id = $1`, [original.id]);
    expect((await ownerQuery<{ edited_from_id: string | null }>(`select edited_from_id from liame.brand_photo where id = $1`, [editada.id]))[0]!.edited_from_id).toBeNull();
    expect((await lido(e, comIa.post)).ai_media).toBe('ajustada');
    expect(ig.defeitos).toEqual([]);
  }, 120_000);

  it('a mídia criada do zero pela IA (A7, W15d): o post sai com is_ai_generated e a Agenda diz "criada"', async () => {
    const e = await empresa('Brasa Rotulo Criada');
    const f = await fotoGuardada(e, armazem, { largura: 1080, altura: 1080 });
    // Como o worker a guarda depois da conferência do Compliance (`brand_photo_criada_conferida_check`, migration 0202).
    await ownerQuery(
      `update liame.brand_photo set ai_created_at = now(), ai_created_source = 'chave', ai_mark = false, ai_created_provider = 'google', ai_created_model = 'gemini-nano-banana-3',
              ai_created_prompt = 'Mesa de madeira com luzes douradas ao fundo, foto realista.', ai_created_cost_usd_micros = 36030,
              ai_created_confirmed_at = now() where id = $1`,
      [f.id],
    );
    const p = await aprovado(e, { photo_id: f.id, channels: [{ channel: 'instagram', text: LEGENDA }] });
    expect((await lido(e, p.post)).ai_media).toBe('criada');
    await executar(e);
    expect((await pedidoDe(p.pedido)).status).toBe('executada');
    const [doIg] = criar(e);
    expect(doIg!.corpo).toMatchObject({ caption: LEGENDA, is_ai_generated: 'true' });
    expect(Object.keys(doIg!.corpo ?? {}).sort()).toEqual(['caption', 'image_url', 'is_ai_generated']);
    expect(ig.defeitos).toEqual([]);
  }, 120_000);

  it('a mídia criada do zero com o símbolo de IA (A7, W15g): o Instagram recebe a cópia com o símbolo; sem ele, o original; o rótulo fica nos dois', async () => {
    const e = await empresa('Brasa Rotulo Simbolo');
    /** A mídia criada pelo Graph, guardada como o worker a guarda: a cópia com o símbolo ao lado do original, e `ai_mark`. */
    const criada = async (comSimbolo: boolean) => {
      const f = await fotoGuardada(e, armazem, { largura: 1080, altura: 1080 });
      const copia = f.chave.replace(/\.jpg$/, '-ia.jpg');
      const bytes = Buffer.concat([armazem.objetos.get(f.chave)!]);
      await armazem.gravar(copia, bytes);
      await ownerQuery(
        `update liame.brand_photo set ai_created_at = now(), ai_created_source = 'graph', ai_created_provider = 'google', ai_created_model = 'gemini-nano-banana-2.1',
                ai_created_prompt = 'Mesa de madeira com luzes douradas ao fundo, foto realista.', ai_created_cost_usd_micros = 0, ai_created_confirmed_at = now(),
                ai_mark = $2, ai_mark_key = $3, ai_mark_bytes = $4 where id = $1`,
        [f.id, comSimbolo, copia, bytes.length],
      );
      return { ...f, copia };
    };
    const com = await criada(true);
    const sem = await criada(false);

    const p1 = await aprovado(e, { photo_id: com.id, channels: [{ channel: 'instagram', text: LEGENDA }] });
    // O estado que a aprovação assina diz que sai a cópia com o símbolo (a chave só existe com ele).
    expect(p1.assinado.before_state.simbolo).toBe(true);
    expect((await ownerQuery<{ ai_mark: boolean | null }>(`select ai_mark from liame.social_post where id = $1`, [p1.post]))[0]!.ai_mark).toBe(true);
    // Mudar o símbolo na mídia depois do post não muda o que sai (preso na hora do post).
    await ownerQuery(`update liame.brand_photo set ai_mark = false where id = $1`, [com.id]);
    await executar(e);
    expect((await pedidoDe(p1.pedido)).status).toBe('executada');
    const [primeiro] = criar(e);
    expect(primeiro!.corpo).toMatchObject({ caption: LEGENDA, is_ai_generated: 'true' });
    expect(String(primeiro!.corpo?.image_url)).toContain(`/${com.copia}?`);

    const p2 = await aprovado(e, { photo_id: sem.id, channels: [{ channel: 'instagram', text: LEGENDA }] });
    expect(p2.assinado.before_state.simbolo).toBeUndefined();
    expect((await ownerQuery<{ ai_mark: boolean | null }>(`select ai_mark from liame.social_post where id = $1`, [p2.post]))[0]!.ai_mark).toBe(false);
    await executar(e);
    expect((await pedidoDe(p2.pedido)).status).toBe('executada');
    const segundo = criar(e)[1]!;
    expect(segundo.corpo).toMatchObject({ caption: LEGENDA, is_ai_generated: 'true' });
    expect(String(segundo.corpo?.image_url)).toContain(`/${sem.chave}?`);
    expect(String(segundo.corpo?.image_url)).not.toContain('-ia.jpg');
    expect(ig.defeitos).toEqual([]);
  }, 120_000);

  it('o carrossel com uma foto ajustada: is_ai_generated só no contêiner do carrossel, nunca nos itens', async () => {
    const e = await empresa('Brasa Rotulo Carrossel');
    const a = await fotoGuardada(e, armazem, { largura: 1080, altura: 1080 });
    const b = await fotoGuardada(e, armazem, { largura: 1080, altura: 1080 });
    const c = await ajustada(e, b.id);
    const { post, pedido } = await aprovado(e, { items: [{ photo_id: a.id }, { photo_id: c.id }, { photo_id: b.id }], channels: [{ channel: 'instagram', text: LEGENDA }] });
    expect((await lido(e, post)).ai_media).toBe('ajustada');
    await executar(e);
    expect((await pedidoDe(pedido)).status).toBe('executada');
    const chamadas = criar(e);
    expect(chamadas).toHaveLength(4);
    // Os três itens, como antes: só a imagem e a marca de item (a Meta recusaria o item com o campo).
    expect(chamadas.slice(0, 3).map((x) => Object.keys(x.corpo ?? {}).sort())).toEqual(Array(3).fill(['image_url', 'is_carousel_item']));
    expect(chamadas[3]!.corpo).toMatchObject({ media_type: 'CAROUSEL', caption: LEGENDA, is_ai_generated: 'true' });
    expect(ig.postsDe(e.instagram!.externo)).toHaveLength(1);

    // O carrossel sem foto ajustada: sem o campo no contêiner dele.
    ig.normalizar();
    const sem = await aprovado(e, { items: [{ photo_id: a.id }, { photo_id: b.id }], channels: [{ channel: 'instagram', text: `${LEGENDA} De novo.` }] });
    expect((await lido(e, sem.post)).ai_media).toBeUndefined();
    await executar(e);
    expect((await pedidoDe(sem.pedido)).status).toBe('executada');
    expect(criar(e).at(-1)!.corpo?.is_ai_generated).toBeUndefined();
    expect(ig.defeitos).toEqual([]);
  }, 120_000);

  it('o Story com a foto ajustada, o Reels com a capa ajustada e o vídeo montado com uma foto ajustada dentro', async () => {
    const e = await empresa('Brasa Rotulo Story Reels');
    const original = await fotoGuardada(e, armazem, { largura: 1080, altura: 1920 });
    const editada = await ajustada(e, original.id, { largura: 1080, altura: 1920 });

    // O Story: a referência não diz se vale [confirmar]; vai também (a recomendada da L3).
    const story = await aprovado(e, { format: 'story', photo_id: editada.id, channels: [{ channel: 'instagram' }] });
    await executar(e);
    expect((await pedidoDe(story.pedido)).status).toBe('executada');
    expect(criar(e)[0]!.corpo).toEqual({ media_type: 'STORIES', image_url: expect.any(String), is_ai_generated: 'true' });

    // O Reels com a foto ajustada como capa.
    ig.normalizar();
    const video = await videoGuardado(e, armazem);
    const reels = await aprovado(e, { photo_id: video.id, cover_photo_id: editada.id, channels: [{ channel: 'instagram', text: LEGENDA }] });
    expect((await lido(e, reels.post)).ai_media).toBe('ajustada');
    await executar(e);
    expect((await pedidoDe(reels.pedido)).status).toBe('executada');
    expect(criar(e)[0]!.corpo).toMatchObject({ media_type: 'REELS', cover_url: expect.any(String), is_ai_generated: 'true' });

    // O mesmo vídeo com a capa dele: sem o campo.
    ig.normalizar();
    const semCapa = await aprovado(e, { photo_id: video.id, channels: [{ channel: 'instagram', text: `${LEGENDA} Sem capa.` }] });
    await executar(e);
    expect((await pedidoDe(semCapa.pedido)).status).toBe('executada');
    expect(criar(e)[0]!.corpo?.is_ai_generated).toBeUndefined();

    // O vídeo montado pelo Liame com uma foto ajustada entre as de dentro (o que está gravado em `video_montage.media_ids`;
    // hoje a montagem recusa a ajustada, e a regra vale se um dia aceitar).
    ig.normalizar();
    const montado = await videoGuardado(e, armazem);
    const montagem = randomUUID();
    await ownerQuery(
      `insert into liame.video_montage (id, tenant_id, brand_id, template, format, duration_s, media_ids, title, cta, status, progress, photo_id)
       values ($1, $2, $3, 'combo', '9x16', 15, $4::uuid[], 'O smash', 'Peça já', 'pronto', 100, $5)`,
      [montagem, e.tenantId, e.brandId, `{${original.id},${editada.id}}`, montado.id],
    );
    await ownerQuery(`update liame.brand_photo set montage_id = $2 where id = $1`, [montado.id, montagem]);
    const doMontado = await aprovado(e, { photo_id: montado.id, channels: [{ channel: 'instagram', text: `${LEGENDA} Montado.` }] });
    expect((await lido(e, doMontado.post)).ai_media).toBe('ajustada');
    await executar(e);
    expect((await pedidoDe(doMontado.pedido)).status).toBe('executada');
    expect(criar(e)[0]!.corpo).toMatchObject({ media_type: 'REELS', is_ai_generated: 'true' });
    expect(ig.defeitos).toEqual([]);
  }, 120_000);

  it('a nova tentativa: o contêiner que venceu antes de publicar é refeito com o mesmo is_ai_generated', async () => {
    const e = await empresa('Brasa Rotulo De Novo');
    const original = await fotoGuardada(e, armazem, { largura: 1080, altura: 1080 });
    const editada = await ajustada(e, original.id);
    ig.situacaoAoCriar = 'IN_PROGRESS';
    const { post, pedido } = await aprovado(e, { photo_id: editada.id, channels: [{ channel: 'instagram', text: LEGENDA }] });
    await executar(e);
    expect((await pedidoDe(pedido)).status).toBe('aprovada');
    const primeiro = (await canalDe(post)).container_id!;
    expect(ig.conteineres.get(primeiro)).toMatchObject({ status: 'IN_PROGRESS' });
    // O contêiner venceu (24 horas): a volta seguinte cria outro, com o mesmo corpo.
    ig.conteineres.get(primeiro)!.status = 'EXPIRED';
    ig.situacaoAoCriar = 'FINISHED';
    await passaAEspera(pedido);
    await executar(e);
    expect((await pedidoDe(pedido)).status).toBe('executada');
    const chamadas = criar(e);
    expect(chamadas).toHaveLength(2);
    expect(chamadas.map((c) => c.corpo?.is_ai_generated)).toEqual(['true', 'true']);
    expect((await canalDe(post)).container_id).not.toBe(primeiro);
    expect(ig.postsDe(e.instagram!.externo)).toHaveLength(1);
    expect(ig.defeitos).toEqual([]);
  }, 120_000);
});
