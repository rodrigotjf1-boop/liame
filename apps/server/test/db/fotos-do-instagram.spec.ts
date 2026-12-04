import { randomUUID } from 'node:crypto';
import { BrandPhotosResponse, InstagramMediaResponse } from '@liame/contracts';
import type { Database } from '@liame/database';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { naTransacaoDaEmpresa } from '../../src/ai/na-empresa.js';
import { APP_CONFIG, type AppConfig } from '../../src/config.js';
import { FalhaDaImagem } from '../../src/conteudo/leitura-da-imagem.js';
import { currentTx } from '../../src/context/request-context.js';
import { DATABASE } from '../../src/database/database.module.js';
import { FlagService } from '../../src/flags/flag.service.js';
import { fotosDeLadoNaEscolha, usoQuePrendeAFoto } from '../../src/fotos/biblioteca.js';
import { CAMPOS_DO_POST, TENTATIVAS_ATE_DESISTIR } from '../../src/fotos/trazer-do-instagram.js';
import { ARMAZEM_DE_IMAGENS, type ArmazemNaMemoria } from '../../src/imagens/armazem.js';
import { diaNoFuso } from '../../src/results/fora-do-normal.js';
import { VaultService } from '../../src/vault/vault.service.js';
import { DoSeuInstagramLoop } from '../../src/worker/do-seu-instagram-loop.js';
import { fotosLivresDaPeca } from '../../src/worker/pecas-da-semana.service.js';
import { fotosDoCalendario } from '../../src/worker/plano-de-conteudo.service.js';
import { TrazerDoInstagramRotina } from '../../src/worker/trazer-do-instagram.service.js';
import { enableMfa, ownerQuery, PASSWORD, resetIpRateLimits, startApi, TERMOS, type TestApi, tokenFrom, uniqueEmail } from '../helpers/api.js';
import { fotoGerada, reduzida } from '../helpers/fotos-geradas.js';
import { videoDeMentira } from '../helpers/video-de-mentira.js';
import { InstagramDeMentira, SEGREDO_DO_APP, TOKEN_DO_INSTAGRAM } from '../helpers/instagram-de-mentira.js';
import { ligarFlagDaEmpresa } from '../helpers/meta-de-mentira.js';
import { type EmpresaComCanais, empresaComCanais } from '../helpers/posts-semeados.js';
import { hasDb } from './env.js';

// Trazer do Instagram para Fotos (plano de conteúdo, PC3, parte 3; `plano-conteudo.md` §6.1; D-PC-38; P48, estado
// `fotos-instagram`; migration 0183), pela API e pela rotina do worker, contra o Postgres, o armazenamento da memória e um
// Instagram local (o simulador, com o post pedido sozinho e os itens do carrossel pela referência lida em 30/11/2026). As
// fotos são geradas pelo sharp (nada do Instagram de verdade nem de cliente). O que se prova aqui:
//   - a aba diz a situação de cada post e as contas; "Trazer todos os que dá" é um pedido só, e a rotina traz cada post: a
//     foto e o carrossel item por item (o vídeo do carrossel fica de fora), com a origem, quem pediu, a auditoria e a fila
//     da análise; o Reels com música do Instagram e o vídeo não dá; quem só vê não traz (403);
//   - o mesmo arquivo que já está em Fotos não entra de novo (o item fica "já está", com a foto); o mesmo post não é
//     trazido duas vezes; o post que o Liame publicou com uma foto de Fotos já está lá;
//   - o primeiro uso: a foto trazida de um post de 5 dias atrás fica presa pela R4 (a ligação, as peças, o Estrategista e a
//     tela), e a de um post que foi mal fica de lado na escolha automática;
//   - a fila: a Meta sem permissão, o post apagado, o download que falha uma vez, a foto pequena, o arquivo grande demais e
//     as funções desligadas; a foto apagada deixa o post ser trazido de novo; a medida de novo do post que ainda contava;
//   - as regras novas das tabelas (V119).

const SP = 'America/Sao_Paulo';
const DIA_MS = 86_400_000;
const HORA_MS = 3_600_000;
const somar = (dia: string, n: number) => new Date(Date.parse(`${dia}T12:00:00Z`) + n * DIA_MS).toISOString().slice(0, 10);
const metrica = (name: string, value: unknown) => ({ name, period: 'lifetime', values: [{ value }], title: name, description: name, id: `x/insights/${name}/lifetime` });
const numerosDoIg = (reach: number) => [metrica('views', reach * 2), metrica('reach', reach), metrica('likes', 1), metrica('comments', 1), metrica('saved', 1), metrica('shares', 1)];
const arquivoDe = (id: string) => `https://scontent.cdninstagram.com/v/${id}.jpg?oe=teste`;

type Empresa = EmpresaComCanais & { conta: string };
type Item = InstagramMediaResponse['items'][number];

describe.skipIf(!hasDb)('trazer do Instagram para Fotos (PC3, parte 3)', () => {
  let api: TestApi;
  let database: Database;
  let armazem: ArmazemNaMemoria;
  let loop: DoSeuInstagramLoop;
  let rotina: TrazerDoInstagramRotina;
  const ig = new InstagramDeMentira();
  /** Os arquivos que o "download" da Meta devolve, pelo endereço. */
  const arquivos = new Map<string, Buffer>();
  /** O endereço que falha uma vez (a falha passageira). */
  const falhaUmaVez = new Set<string>();
  const baixados: string[] = [];
  /** Os vídeos que o "download" da Meta devolve (PC12, parte 1), pelo endereço. */
  const videosDaMeta = new Map<string, Buffer>();
  const baixadosDeVideo: string[] = [];

  beforeAll(async () => {
    api = await startApi();
    await resetIpRateLimits();
    await ig.ligar();
    const config: AppConfig = api.app.get(APP_CONFIG);
    database = api.app.get(DATABASE);
    armazem = api.app.get(ARMAZEM_DE_IMAGENS) as ArmazemNaMemoria;
    const comIg: AppConfig = { ...config, plataformas: { ...config.plataformas, metaGraphUrl: ig.base, metaAppSecret: SEGREDO_DO_APP } };
    loop = new DoSeuInstagramLoop(database, comIg, api.app.get(VaultService), api.app.get(FlagService));
    rotina = new TrazerDoInstagramRotina(database, comIg, api.app.get(VaultService), api.app.get(FlagService), armazem);
    // O download só do endereço da Meta é o `baixadorDaMeta` (provado em `conteudo-raio-x-imagens.spec.ts`); aqui, os
    // arquivos gerados pelo endereço que o Instagram local devolve.
    rotina.dependencias = {
      ...rotina.dependencias,
      baixar: async (u) => {
        baixados.push(u);
        if (falhaUmaVez.delete(u)) throw new FalhaDaImagem('nao_baixou', false, 'a Meta respondeu 503');
        if (u.includes('grande')) throw new FalhaDaImagem('grande_demais', true, 'o arquivo passou do teto');
        const b = arquivos.get(u);
        if (!b) throw new FalhaDaImagem('nao_baixou', false, 'a Meta respondeu 404');
        return b;
      },
      // O vídeo (PC12, parte 1): o download só do endereço da Meta, com o teto e o tipo pelos bytes, é o
      // `baixadorDeVideoDaMeta` (provado em `conteudo-leitura-da-imagem.spec.ts`); aqui, os vídeos de mentira pelo endereço.
      baixarVideo: async (u) => {
        baixadosDeVideo.push(u);
        if (falhaUmaVez.delete(u)) throw new FalhaDaImagem('nao_baixou', false, 'a Meta respondeu 503');
        const b = videosDaMeta.get(u);
        if (!b) throw new FalhaDaImagem('nao_baixou', false, 'a Meta respondeu 404');
        return b;
      },
    };
  }, 120_000);
  beforeEach(async () => {
    await resetIpRateLimits();
    ig.normalizar();
    armazem.falhar = {};
    baixados.length = 0;
    baixadosDeVideo.length = 0;
  });
  afterAll(async () => {
    await ig.desligar();
    await api?.close();
  });

  async function empresa(nome: string, o: { biblioteca?: boolean } = {}): Promise<Empresa> {
    const e = await empresaComCanais(api, nome, { token: TOKEN_DO_INSTAGRAM, instagram: true });
    await ligarFlagDaEmpresa(api, 'fotos', e.tenantId, true);
    await ligarFlagDaEmpresa(api, 'videos', e.tenantId, true);
    if (o.biblioteca ?? true) await ligarFlagDaEmpresa(api, 'plano_conteudo', e.tenantId, true);
    return { ...e, conta: e.instagram!.externo };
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
  /** Um post de foto que a loja publicou, com o arquivo gerado e os números. */
  async function postDeFoto(e: Empresa, o: { horas: number; alcance?: number; arquivo?: Buffer; caption?: string }): Promise<string> {
    const id = ig.publicadoForaDoLiame(e.conta, { caption: o.caption ?? 'Smash da casa', horas: o.horas });
    arquivos.set(arquivoDe(id), o.arquivo ?? (await fotoGerada('claro')));
    if (o.alcance !== undefined) ig.numeros.set(id, numerosDoIg(o.alcance));
    return id;
  }
  const ler = (e: Empresa, agora = new Date()) => loop.executarLote(10, { tenantIds: [e.tenantId] }, agora);
  const trazer = (e: Empresa, agora = new Date()) => rotina.executarLote(10, { tenantIds: [e.tenantId] }, agora);
  async function aba(e: Empresa, cookie = e.cookie): Promise<InstagramMediaResponse> {
    const r = await api.call('GET', `/v1/brand-photos/instagram?brand_id=${e.brandId}`, { cookie });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return InstagramMediaResponse.parse(r.body);
  }
  const doPost = async (e: Empresa, id: string): Promise<Item> => (await aba(e)).items.find((i) => i.id === id)!;
  const pedirUm = (e: Empresa, id: string, cookie = e.cookie) => api.call('POST', `/v1/brand-photos/instagram/${id}/import`, { cookie, body: { brand_id: e.brandId } });
  const pedirTodos = (e: Empresa, cookie = e.cookie) => api.call('POST', '/v1/brand-photos/instagram/import-all', { cookie, body: { brand_id: e.brandId } });
  async function fotos(e: Empresa): Promise<BrandPhotosResponse> {
    const r = await api.call('GET', `/v1/brand-photos?brand_id=${e.brandId}`, { cookie: e.cookie });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return BrandPhotosResponse.parse(r.body);
  }
  const pedidos = (e: Empresa) =>
    ownerQuery<{ id: string; media_id: string; status: string; reason: string | null; priority: number; attempts: number; items: number | null; result: string | null; result_reach: string | null; result_baseline: string | null; result_due_at: Date | null; published_at: Date; next_at: Date | null; requested_by: string | null }>(
      `select id, media_id, status, reason, priority, attempts, items, result, result_reach, result_baseline, result_due_at, published_at, next_at, requested_by
         from liame.brand_photo_import where tenant_id = $1 order by created_at, id`,
      [e.tenantId],
    );
  const pedidoDe = async (e: Empresa, media: string) => (await pedidos(e)).find((p) => p.media_id === media)!;
  const itensDe = (pedido: string) =>
    ownerQuery<{ item_id: string; position: number; status: string; reason: string | null; photo_id: string | null }>(
      `select item_id, position, status, reason, photo_id from liame.brand_photo_import_item where import_id = $1 order by position`,
      [pedido],
    );
  const naEmpresa = <T>(e: Empresa, fn: () => Promise<T>) => naTransacaoDaEmpresa(database, { tenantId: e.tenantId, userId: null }, fn);

  it('o caminho inteiro: a aba, "Trazer todos os que dá", a foto e o carrossel item por item, a origem e a auditoria; o Reels com música (e o vídeo do carrossel sem o arquivo) não dá; quem só vê não traz', async () => {
    const e = await empresa('Casa Brasa Trazer');
    const foto = await postDeFoto(e, { horas: 200, alcance: 800 });
    const carrossel = ig.publicadoForaDoLiame(e.conta, {
      caption: 'O cardápio da semana',
      media_type: 'CAROUSEL_ALBUM',
      horas: 150,
      filhos: [
        { id: '1790000000000101', media_type: 'IMAGE' },
        // O vídeo do carrossel sem o arquivo (o áudio protegido): a Meta não manda o `media_url` (V125).
        { id: '1790000000000102', media_type: 'VIDEO', media_url: null },
        { id: '1790000000000103', media_type: 'IMAGE' },
      ],
    });
    arquivos.set(arquivoDe('1790000000000101'), await fotoGerada('escuro'));
    arquivos.set(arquivoDe('1790000000000103'), await fotoGerada('fachada'));
    const comMusica = ig.publicadoForaDoLiame(e.conta, { caption: 'Sexta é dia de combo', media_type: 'VIDEO', media_product_type: 'REELS', media_url: null, horas: 48 });
    await ler(e);

    // Antes: o que dá, o que não dá e as contas; quem só vê não tem o botão.
    const antes = await aba(e);
    expect(antes.bring).toEqual({ enabled: true, can_bring: true, available: 2, in_queue: 0, already: 0, not_possible: 1 });
    const situacao = (r: InstagramMediaResponse, id: string) => r.items.find((i) => i.id === id)!.bring;
    expect(situacao(antes, foto)).toEqual({ status: 'pode', reason: null, items: null, in_photos: 0, same_as: null });
    expect(situacao(antes, carrossel)).toMatchObject({ status: 'pode' });
    expect(situacao(antes, comMusica)).toMatchObject({ status: 'nao_da', reason: 'musica' });
    const aprovadora = await membro(e, 'aprovador');
    expect((await aba(e, aprovadora)).bring).toMatchObject({ enabled: true, can_bring: false });
    // Quem só vê não traz.
    for (const r of [await pedirTodos(e, aprovadora), await pedirUm(e, foto, aprovadora)]) expect(r.status, JSON.stringify(r.body)).toBe(403);
    // O que não dá recusa com o motivo; o post que não está na leitura, 404; o id fora do desenho, 400.
    expect((await pedirUm(e, comMusica)).body).toMatchObject({ code: 'nao-da-para-trazer' });
    expect((await pedirUm(e, '1799999999999999')).status).toBe(404);
    expect((await pedirUm(e, 'abc')).status).toBe(400);

    // "Trazer todos os que dá": um pedido, os dois posts na fila, a vez de "todos".
    const r = await pedirTodos(e);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const depois = InstagramMediaResponse.parse(r.body);
    expect(depois.bring).toMatchObject({ available: 0, in_queue: 2, not_possible: 1 });
    expect(situacao(depois, foto)!.status).toBe('na_fila');
    expect((await pedidos(e)).map((p) => [p.media_id, p.status, p.priority, p.requested_by])).toEqual(
      expect.arrayContaining([
        [foto, 'na_fila', 1, e.userId],
        [carrossel, 'na_fila', 1, e.userId],
      ]),
    );
    const auditoria = await ownerQuery<{ action: string; after: Record<string, unknown> }>(
      `select action, after from liame.audit_event where tenant_id = $1 and action = 'fotos.trazer_do_instagram'`,
      [e.tenantId],
    );
    expect(auditoria.map((a) => a.after)).toEqual([expect.objectContaining({ brand_id: e.brandId, posts: 2 })]);
    // De novo agora: o que está na fila fica (nenhum pedido novo).
    expect(InstagramMediaResponse.parse((await pedirTodos(e)).body).bring).toMatchObject({ in_queue: 2 });
    expect(await pedidos(e)).toHaveLength(2);

    // A rotina: o post pedido à Meta na hora, com os campos do Liame, o token no cabeçalho e a prova do segredo.
    const vezes = await trazer(e);
    expect(vezes.map((v) => [v.situacao, v.entraram, v.naoDa]).sort()).toEqual([
      ['trazido', 1, 0],
      ['trazido', 2, 1],
    ]);
    expect(ig.chamadas.filter((c) => c.params.fields === CAMPOS_DO_POST).map((c) => c.caminho.split('/').at(-1)).sort()).toEqual([carrossel, foto].sort());
    expect(ig.defeitos).toEqual([]);
    expect(baixados.sort()).toEqual([arquivoDe(foto), arquivoDe('1790000000000101'), arquivoDe('1790000000000103')].sort());
    expect((await itensDe((await pedidoDe(e, carrossel)).id)).map((i) => [i.item_id, i.position, i.status, i.reason, i.photo_id !== null])).toEqual([
      ['1790000000000101', 1, 'entrou', null, true],
      ['1790000000000102', 2, 'nao_da', 'musica', false],
      ['1790000000000103', 3, 'entrou', null, true],
    ]);

    // A aba: "Em Fotos", com os itens do carrossel.
    const fim = await aba(e);
    expect(situacao(fim, foto)).toEqual({ status: 'em_fotos', reason: null, items: 1, in_photos: 1, same_as: null });
    expect(situacao(fim, carrossel)).toEqual({ status: 'em_fotos', reason: null, items: 3, in_photos: 2, same_as: null });
    expect(fim.bring).toMatchObject({ available: 0, in_queue: 0, already: 2, not_possible: 1 });

    // Fotos: as três, como a enviada (a cópia, a miniatura, quem pediu), com a origem e o post como o primeiro uso.
    const lista = await fotos(e);
    expect(lista.items).toHaveLength(3);
    for (const f of lista.items) {
      expect(f.uploaded_by).toEqual({ id: e.userId, name: expect.any(String) });
      expect(f.origin).toMatchObject({ source: 'instagram' });
      expect(f.width).toBeLessThanOrEqual(2048);
      expect(f.usage!.items[0]).toMatchObject({ channels: ['instagram'], status: 'saiu', post_id: null, permalink: expect.stringContaining('instagram.com') });
    }
    const daFoto = lista.items.find((f) => f.origin!.media_id === foto)!;
    expect(daFoto.origin).toEqual({ source: 'instagram', media_id: foto, kind: 'foto', permalink: expect.any(String), published_at: expect.any(String), position: 1, items: 1 });
    expect(daFoto.usage!.items[0]!.kind).toBe('origem_post');
    const doCarrossel = lista.items.filter((f) => f.origin!.media_id === carrossel).map((f) => f.origin!.position);
    expect(doCarrossel.sort()).toEqual([1, 3]);
    expect(lista.items.find((f) => f.origin!.position === 3)!.usage!.items[0]!.kind).toBe('origem_carrossel');
    for (const f of lista.items) {
      expect(armazem.objetos.has(`t/${e.tenantId}/b/${e.brandId}/foto_produto/${f.id}.jpg`)).toBe(true);
    }
    // A auditoria de cada foto que entrou (o sistema, em nome de quem pediu) e a fila da análise (a vez de "todos").
    const entradas = await ownerQuery<{ actor_type: string; resource_id: string; after: Record<string, unknown> }>(
      `select actor_type, resource_id, after from liame.audit_event where tenant_id = $1 and action = 'fotos.trazida_do_instagram'`,
      [e.tenantId],
    );
    expect(entradas.map((a) => a.resource_id).sort()).toEqual(lista.items.map((f) => f.id).sort());
    expect(entradas.every((a) => a.actor_type === 'system' && a.after.requested_by === e.userId)).toBe(true);
    const analises = await ownerQuery<{ priority: number; status: string }>(`select priority, status from liame.brand_photo_analysis where tenant_id = $1`, [e.tenantId]);
    expect(analises).toEqual([
      { priority: 1, status: 'na_fila' },
      { priority: 1, status: 'na_fila' },
      { priority: 1, status: 'na_fila' },
    ]);
    // "Trazer para Fotos" de novo no que já está: 409.
    expect((await pedirUm(e, foto)).body).toMatchObject({ code: 'ja-em-fotos' });
  }, 120_000);

  it('os vídeos e os Reels da própria conta (PC12, parte 1; D-PC-69): com o arquivo, entram pelo caminho do vídeo de Fotos (a capa da Meta, a duração, a análise); sem o arquivo, ficam de fora com o motivo; o longo demais sai com o motivo da conferência; o mesmo vídeo não entra duas vezes', async () => {
    const e = await empresa('Casa Brasa Vídeos');
    const capaDe = (id: string) => `https://scontent.cdninstagram.com/v/${id}-capa.jpg?oe=teste`;
    const reels = ig.publicadoForaDoLiame(e.conta, { caption: 'Smash saindo da chapa', media_type: 'VIDEO', media_product_type: 'REELS', horas: 30 });
    videosDaMeta.set(arquivoDe(reels), videoDeMentira({ segundos: 15 }));
    arquivos.set(capaDe(reels), await fotoGerada('claro'));
    // Sem o arquivo (o áudio protegido ou licenciado, ou o direito autoral): a Meta não manda o `media_url` (base §20.6, A4).
    const comMusica = ig.publicadoForaDoLiame(e.conta, { caption: 'Sexta é dia de combo', media_type: 'VIDEO', media_product_type: 'REELS', media_url: null, horas: 48 });
    // O vídeo do feed de 2 minutos: passa dos 90 s de Fotos.
    const longo = ig.publicadoForaDoLiame(e.conta, { caption: 'A noite inteira na chapa', media_type: 'VIDEO', horas: 60 });
    videosDaMeta.set(arquivoDe(longo), videoDeMentira({ segundos: 120 }));
    // O mesmo arquivo do Reels, postado de novo: não entra duas vezes.
    const repetido = ig.publicadoForaDoLiame(e.conta, { caption: 'O smash de novo', media_type: 'VIDEO', media_product_type: 'REELS', horas: 20, thumbnail_url: null });
    videosDaMeta.set(arquivoDe(repetido), videoDeMentira({ segundos: 15 }));
    await ler(e);

    const situacao = (r: InstagramMediaResponse, id: string) => r.items.find((i) => i.id === id)!.bring;
    const antes = await aba(e);
    expect(situacao(antes, reels)).toMatchObject({ status: 'pode', reason: null });
    expect(situacao(antes, longo)).toMatchObject({ status: 'pode', reason: null });
    expect(situacao(antes, comMusica)).toMatchObject({ status: 'nao_da', reason: 'musica' });
    expect((await pedirUm(e, comMusica)).body).toMatchObject({ code: 'nao-da-para-trazer' });

    // "Trazer para Fotos" do Reels primeiro (a vez de "um"); depois os outros, por "Trazer todos os que dá".
    expect((await pedirUm(e, reels)).status).toBe(200);
    const [vez] = await trazer(e);
    expect(vez).toMatchObject({ situacao: 'trazido', entraram: 1, naoDa: 0 });
    expect(baixadosDeVideo).toEqual([arquivoDe(reels)]);
    // A capa é a da Meta, baixada pelo download das imagens (o teto da foto).
    expect(baixados).toEqual([capaDe(reels)]);
    expect(ig.chamadas.filter((c) => c.params.fields === CAMPOS_DO_POST).map((c) => c.caminho.split('/').at(-1))).toEqual([reels]);

    const lista = await fotos(e);
    expect(lista.items).toHaveLength(1);
    const video = lista.items[0]!;
    expect(video).toMatchObject({ kind: 'video', origin: { source: 'instagram', media_id: reels, kind: 'reels' }, uploaded_by: { id: e.userId } });
    expect(video.video).toMatchObject({ width: 1080, height: 1920, duration_ms: 15_000, media_type: 'video/mp4', has_audio: true, has_cover: true });
    const chave = `t/${e.tenantId}/b/${e.brandId}/video/${video.id}.mp4`;
    expect(armazem.objetos.has(chave)).toBe(true);
    expect([...armazem.objetos.keys()].filter((k) => k.includes(video.id))).toHaveLength(2);
    // A fila da análise da PC3 (a vez de "um": o do envio), a auditoria com o tipo e a duração.
    expect(await ownerQuery<{ photo_id: string; priority: number; status: string }>(`select photo_id, priority, status from liame.brand_photo_analysis where tenant_id = $1`, [e.tenantId])).toEqual([
      { photo_id: video.id, priority: 0, status: 'na_fila' },
    ]);
    const auditoria = await ownerQuery<{ after: Record<string, unknown> }>(`select after from liame.audit_event where tenant_id = $1 and action = 'fotos.trazida_do_instagram'`, [e.tenantId]);
    expect(auditoria.map((a) => a.after)).toEqual([expect.objectContaining({ kind: 'video', duration_ms: 15_000, has_cover: true, media_id: reels })]);

    // Os outros: o longo sai com o motivo da conferência de Fotos; o repetido fica "já está", com o vídeo que entrou.
    expect(InstagramMediaResponse.parse((await pedirTodos(e)).body).bring).toMatchObject({ in_queue: 2 });
    const vezes = await trazer(e);
    expect(vezes.map((v) => [v.situacao, v.motivo ?? null]).sort()).toEqual([
      ['nao_da', 'video_longo'],
      ['trazido', null],
    ]);
    expect((await itensDe((await pedidoDe(e, longo)).id)).map((i) => [i.status, i.reason])).toEqual([['nao_da', 'video_longo']]);
    expect((await itensDe((await pedidoDe(e, repetido)).id)).map((i) => [i.status, i.photo_id])).toEqual([['ja_esta', video.id]]);
    expect((await fotos(e)).items).toHaveLength(1);
    expect(situacao(await aba(e), longo)).toMatchObject({ status: 'nao_da', reason: 'video_longo' });
  }, 120_000);

  it('o mesmo arquivo não entra de novo (o item fica "já está", com a foto); o mesmo post não é trazido duas vezes; o post do Liame já está em Fotos', async () => {
    const e = await empresa('Casa Brasa Mesmo Arquivo');
    const arquivo = await fotoGerada('arte');
    const igual = await postDeFoto(e, { horas: 100, arquivo });
    const outro = await postDeFoto(e, { horas: 90, arquivo: await fotoGerada('claro') });
    const doLiame = await postDeFoto(e, { horas: 80 });
    await ler(e);
    // A foto que a pessoa já enviou, com o mesmo arquivo do post.
    const enviada = await api.call('POST', `/v1/brand-photos?brand_id=${e.brandId}`, { cookie: e.cookie, raw: { data: arquivo, type: 'image/jpeg' } });
    expect(enviada.status, JSON.stringify(enviada.body)).toBe(201);
    const enviadaId = (enviada.body as { id: string }).id;
    await ownerQuery(`update liame.brand_photo set description = 'Arte da promoção' where id = $1`, [enviadaId]);
    // O post que o próprio Liame publicou com outra foto de Fotos (o canal do Instagram publicado com o id dele).
    const daLiame = await api.call('POST', `/v1/brand-photos?brand_id=${e.brandId}`, { cookie: e.cookie, raw: { data: await fotoGerada('escuro'), type: 'image/jpeg' } });
    const daLiameId = (daLiame.body as { id: string }).id;
    const post = randomUUID();
    await ownerQuery(
      `insert into liame.social_post (id, tenant_id, brand_id, kind, format, media, photo_id, photo_sha256, publish_at) values ($1, $2, $3, 'post', 'post', 'foto', $4, $5, now() - interval '80 hours')`,
      [post, e.tenantId, e.brandId, daLiameId, 'c'.repeat(64)],
    );
    await ownerQuery(`insert into liame.social_post_channel (id, tenant_id, post_id, channel, body, status, external_id, published_at) values ($1, $2, $3, 'instagram', 'Texto.', 'publicado', $4, now())`, [
      randomUUID(),
      e.tenantId,
      post,
      doLiame,
    ]);
    expect((await doPost(e, doLiame)).bring).toMatchObject({ status: 'ja_esta', reason: 'publicado_pelo_liame', same_as: { id: daLiameId } });
    expect((await pedirUm(e, doLiame)).body).toMatchObject({ code: 'ja-em-fotos' });

    // Um por um: o pedido de novo, ainda na fila, devolve o mesmo (um pedido só por post).
    expect((await pedirUm(e, igual)).status).toBe(200);
    expect((await pedirUm(e, igual)).status).toBe(200);
    expect((await pedidos(e)).filter((p) => p.media_id === igual)).toHaveLength(1);
    expect((await pedidoDe(e, igual)).priority).toBe(0);
    expect((await pedirUm(e, outro)).status).toBe(200);
    const antes = (await fotos(e)).items.length;
    await trazer(e);
    // O mesmo arquivo: o item "já está", com a foto que já estava; nenhuma foto nova dele.
    expect((await itensDe((await pedidoDe(e, igual)).id)).map((i) => [i.status, i.photo_id])).toEqual([['ja_esta', enviadaId]]);
    expect((await fotos(e)).items).toHaveLength(antes + 1);
    expect((await doPost(e, igual)).bring).toEqual({ status: 'ja_esta', reason: null, items: 1, in_photos: 0, same_as: { id: enviadaId, product: null, description: 'Arte da promoção' } });
    expect((await pedirUm(e, igual)).body).toMatchObject({ code: 'ja-em-fotos' });
    // A foto "um por um" entra na frente da fila da análise.
    const daOutro = (await itensDe((await pedidoDe(e, outro)).id))[0]!.photo_id!;
    expect((await ownerQuery<{ priority: number }>(`select priority from liame.brand_photo_analysis where photo_id = $1`, [daOutro]))[0]!.priority).toBe(0);

    // O banco: o mesmo post duas vezes na marca, não; a mesma foto como origem de dois itens, não.
    const pedido = (await pedidoDe(e, outro)).id;
    await expect(
      ownerQuery(
        `insert into liame.brand_photo_import (id, tenant_id, brand_id, media_id, kind, published_at, status, next_at) values ($1, $2, $3, $4, 'foto', now(), 'na_fila', now())`,
        [randomUUID(), e.tenantId, e.brandId, outro],
      ),
    ).rejects.toMatchObject({ constraint: 'brand_photo_import_post' });
    await expect(
      ownerQuery(`insert into liame.brand_photo_import_item (import_id, item_id, tenant_id, brand_id, position, status, photo_id) values ($1, '1', $2, $3, 2, 'entrou', $4)`, [
        pedido,
        e.tenantId,
        e.brandId,
        daOutro,
      ]),
    ).rejects.toMatchObject({ constraint: 'brand_photo_import_item_origem' });
  }, 120_000);

  it('o primeiro uso: a foto de um post de 5 dias atrás fica presa pela R4 (a ligação, as peças, o Estrategista e a tela), e a de um post que foi mal fica de lado', async () => {
    const e = await empresa('Casa Brasa Primeiro Uso');
    const agora = new Date();
    const hoje = diaNoFuso(agora, SP);
    // A conta: cinco fotos com o alcance de 1.000 (a mediana da conta), a que foi mal (300) e a da média (1.000), as duas há 5 dias.
    const daConta = await fotoGerada('fachada');
    for (let i = 0; i < 5; i++) await postDeFoto(e, { horas: 300 + i * 24, alcance: 1000, arquivo: daConta });
    const foiMal = await postDeFoto(e, { horas: 120, alcance: 300, arquivo: await fotoGerada('escuro') });
    const naMedia = await postDeFoto(e, { horas: 121, alcance: 1000, arquivo: await fotoGerada('claro') });
    await ler(e, agora);
    expect((await pedirUm(e, foiMal)).status).toBe(200);
    expect((await pedirUm(e, naMedia)).status).toBe(200);
    // O relógio da vez é o de depois do pedido (a fila só pega o devido).
    await trazer(e);

    // O resultado do post, medido pela conta da medida do plano, e a medida final aos 7 dias e um.
    const mal = await pedidoDe(e, foiMal);
    expect(mal).toMatchObject({ status: 'trazido', result: 'abaixo', result_reach: '300', result_baseline: '1000.0' });
    expect(new Date(mal.result_due_at!).getTime()).toBe(new Date(mal.published_at).getTime() + 192 * HORA_MS);
    expect(await pedidoDe(e, naMedia)).toMatchObject({ result: 'na_media' });
    const fotoMal = (await itensDe(mal.id))[0]!.photo_id!;
    const fotoMedia = (await itensDe((await pedidoDe(e, naMedia)).id))[0]!.photo_id!;
    const diaDoPost = diaNoFuso(new Date(mal.published_at), SP);
    const diaDoOutro = diaNoFuso(new Date((await pedidoDe(e, naMedia)).published_at), SP);

    // A tela: o primeiro uso na lista, "foi mal", fora da escolha do plano e o descanso dos 21 dias.
    const lista = await fotos(e);
    const naTela = lista.items.find((f) => f.id === fotoMal)!;
    expect(naTela.usage).toMatchObject({ total: 1, verdict: 'mal', left_out: ['foi_mal'], rests_until: somar(diaDoPost, 21) });
    expect(naTela.usage!.items[0]).toMatchObject({ kind: 'origem_post', result: 'abaixo', status: 'saiu' });
    expect(lista.items.find((f) => f.id === fotoMedia)!.usage).toMatchObject({ verdict: null, left_out: [], rests_until: somar(diaDoOutro, 21) });

    // A escolha automática: a que foi mal fica de lado; a da média, não (só a R4).
    const deLado = await naEmpresa(e, () => fotosDeLadoNaEscolha(currentTx(), e.brandId));
    expect(deLado.get(fotoMal)).toEqual(['foi_mal']);
    expect(deLado.has(fotoMedia)).toBe(false);

    // A R4 no dia de um item a 3 dias de hoje: a ligação recusa (o uso que prende é a origem), as peças não escolhem, e o
    // Estrategista recebe o dia do post como o último uso.
    const dia = somar(hoje, 3);
    const alvo = { tenantId: e.tenantId, brandId: e.brandId, planId: randomUUID(), itemId: randomUUID(), dia, fuso: SP };
    expect(await naEmpresa(e, () => usoQuePrendeAFoto(currentTx(), alvo, fotoMedia))).toEqual({ onde: 'origem', dia: diaDoOutro, foto: fotoMedia });
    const livres = await naEmpresa(e, () => fotosLivresDaPeca(currentTx(), alvo, { id: alvo.itemId, day: dia }, 'foto_produto', [], 50));
    expect(livres.map((f) => f.id)).not.toContain(fotoMedia);
    // Depois dos 21 dias, ela volta (a janela da R4 é a do dia do item).
    const longe = somar(diaDoOutro, 25);
    const depois = await naEmpresa(e, () => fotosLivresDaPeca(currentTx(), alvo, { id: alvo.itemId, day: longe }, 'foto_produto', [], 50));
    expect(depois.map((f) => f.id)).toContain(fotoMedia);
    const calendario = await naEmpresa(e, () => fotosDoCalendario(currentTx(), e.brandId, SP));
    expect(calendario.find((f) => f.id === fotoMedia)).toMatchObject({ ultimoUso: diaDoOutro });
    expect(calendario.find((f) => f.id === fotoMal)).toBeUndefined();
  }, 120_000);

  it('a fila: a Meta sem permissão, o post apagado, o download que falha uma vez, a foto pequena, o arquivo grande demais e as funções desligadas', async () => {
    const e = await empresa('Casa Brasa Fila Do Instagram');
    const semPermissao = await postDeFoto(e, { horas: 90 });
    const apagado = await postDeFoto(e, { horas: 91 });
    const passageira = await postDeFoto(e, { horas: 92 });
    const pequena = await postDeFoto(e, { horas: 93, arquivo: await reduzida(await fotoGerada('claro'), 500) });
    const grande = ig.publicadoForaDoLiame(e.conta, { caption: 'Grande', horas: 94, media_url: 'https://scontent.cdninstagram.com/v/grande.jpg?oe=teste' });
    await ler(e);
    const situacoes = async () => new Map((await pedidos(e)).map((p) => [p.media_id, `${p.status}${p.reason ? `:${p.reason}` : ''}`]));

    // 1ª volta: o post apagado no Instagram (a Meta não acha: sai com o motivo), o download que falha uma vez (volta para a
    // fila em 5 minutos), a foto pequena e o arquivo grande demais (o item não dá, com o motivo).
    for (const id of [apagado, passageira, pequena, grande]) expect((await pedirUm(e, id)).status).toBe(200);
    ig.posts.splice(
      ig.posts.findIndex((p) => p.id === apagado),
      1,
    );
    falhaUmaVez.add(arquivoDe(passageira));
    const agora = new Date();
    await trazer(e, agora);
    const primeira = await situacoes();
    expect(primeira.get(apagado)).toBe('falhou:nao_achou');
    expect(primeira.get(passageira)).toBe('na_fila:nao_baixou');
    expect(primeira.get(pequena)).toBe('nao_da:pequena');
    expect(primeira.get(grande)).toBe('nao_da:grande_demais');
    expect(new Date((await pedidoDe(e, passageira)).next_at!).getTime()).toBe(agora.getTime() + 5 * 60_000);
    expect((await doPost(e, apagado)).bring).toMatchObject({ status: 'nao_veio', reason: 'nao_achou' });
    expect((await doPost(e, pequena)).bring).toMatchObject({ status: 'nao_da', reason: 'pequena' });
    expect((await doPost(e, grande)).bring).toMatchObject({ status: 'nao_da', reason: 'grande_demais' });
    expect((await pedirUm(e, pequena)).body).toMatchObject({ code: 'nao-da-para-trazer' });

    // 2ª volta, na hora da espera: a passageira entra.
    const depois = new Date(agora.getTime() + 6 * 60_000);
    await trazer(e, depois);
    expect((await situacoes()).get(passageira)).toBe('trazido');

    // A Meta sem a permissão: o pedido sai com o motivo, e a pessoa pode pedir de novo.
    expect((await pedirUm(e, semPermissao)).status).toBe(200);
    ig.falhas.set('objeto', [{ status: 403, corpo: { error: { message: '(#10) Application does not have permission for this action', type: 'OAuthException', code: 10, fbtrace_id: 't' } } }]);
    const terceira = new Date(Date.now() + 60_000);
    await trazer(e, terceira);
    expect((await situacoes()).get(semPermissao)).toBe('falhou:sem_permissao');
    expect((await doPost(e, semPermissao)).bring).toMatchObject({ status: 'nao_veio', reason: 'sem_permissao' });
    expect((await pedirUm(e, semPermissao)).status).toBe(200);
    expect(await pedidoDe(e, semPermissao)).toMatchObject({ status: 'na_fila', reason: null, attempts: 0 });

    // As funções desligadas: o pedido espera 6 horas, sem chamar a Meta; a aba não oferece e a rota recusa.
    await ligarFlagDaEmpresa(api, 'plano_conteudo', e.tenantId, false);
    ig.chamadas.length = 0;
    const desligada = new Date(Date.now() + 60_000);
    expect((await trazer(e, desligada)).map((v) => v.situacao)).toEqual(['desligado']);
    expect(ig.chamadas).toHaveLength(0);
    expect(new Date((await pedidoDe(e, semPermissao)).next_at!).getTime()).toBe(desligada.getTime() + 6 * HORA_MS);
    // A espera com as funções desligadas não gasta tentativa: um dia desligado não fecha o pedido na 1ª falha passageira.
    expect((await pedidoDe(e, semPermissao)).attempts).toBe(0);
    const semFuncao = await aba(e);
    expect(semFuncao.bring).toMatchObject({ enabled: false });
    expect(semFuncao.items.every((i) => i.bring === null)).toBe(true);
    expect((await pedirTodos(e)).body).toMatchObject({ code: 'funcao-desligada' });

    // O pedido que só volta pela reserva vencida (uma falha fora do previsto a cada vez) para de voltar: acima de
    // TENTATIVAS_ATE_DESISTIR, sai com `nao_deu`, sem chamar a Meta (V84).
    await ligarFlagDaEmpresa(api, 'plano_conteudo', e.tenantId, true);
    const preso = new Date(desligada.getTime() + 7 * HORA_MS);
    await ownerQuery(`update liame.brand_photo_import set attempts = $1, next_at = $2 where tenant_id = $3 and media_id = $4`, [
      TENTATIVAS_ATE_DESISTIR,
      new Date(preso.getTime() - 60_000).toISOString(),
      e.tenantId,
      semPermissao,
    ]);
    ig.chamadas.length = 0;
    expect((await trazer(e, preso)).map((v) => `${v.situacao}:${v.motivo ?? ''}`)).toEqual(['falhou:nao_deu']);
    expect(ig.chamadas).toHaveLength(0);
    expect((await situacoes()).get(semPermissao)).toBe('falhou:nao_deu');
  }, 120_000);

  it('a foto apagada deixa o post ser trazido de novo; o post que ainda conta mede de novo aos 72 horas', async () => {
    const e = await empresa('Casa Brasa Trazer De Novo');
    const agora = new Date();
    const daConta = await fotoGerada('fachada');
    for (let i = 0; i < 5; i++) await postDeFoto(e, { horas: 300 + i * 24, alcance: 1000, arquivo: daConta });
    const novo = await postDeFoto(e, { horas: 30, alcance: 1500, arquivo: await fotoGerada('claro') });
    await ler(e, agora);
    expect((await pedirUm(e, novo)).status).toBe(200);
    await trazer(e);
    const p = await pedidoDe(e, novo);
    expect(p).toMatchObject({ status: 'trazido', result: 'esperando' });
    expect(new Date(p.result_due_at!).getTime()).toBe(new Date(p.published_at).getTime() + 72 * HORA_MS);
    expect((await fotos(e)).items.find((f) => f.origin?.media_id === novo)!.usage!.items[0]).toMatchObject({ result: 'esperando' });

    // A medida de novo, depois das 72 horas (a leitura do dia trouxe os números de agora).
    const em3dias = new Date(new Date(p.published_at).getTime() + 80 * HORA_MS);
    expect(await rotina.medirLote(20, { tenantIds: [e.tenantId] }, new Date(agora.getTime() + HORA_MS))).toBe(0);
    expect(await rotina.medirLote(20, { tenantIds: [e.tenantId] }, em3dias)).toBe(1);
    const medido = await pedidoDe(e, novo);
    expect(medido).toMatchObject({ result: 'acima', result_reach: '1500' });
    expect(new Date(medido.result_due_at!).getTime()).toBe(new Date(p.published_at).getTime() + 192 * HORA_MS);

    // Apagada de Fotos, a foto sai da conta do post: ele volta a poder, e é trazido de novo (outra foto).
    const foto = (await itensDe(p.id))[0]!.photo_id!;
    expect((await api.call('DELETE', `/v1/brand-photos/${foto}`, { cookie: e.cookie })).status).toBe(204);
    expect((await doPost(e, novo)).bring).toMatchObject({ status: 'pode', in_photos: 0 });
    expect((await pedirUm(e, novo)).status).toBe(200);
    // O relógio da vez seguinte, depois do pedido de agora (a fila só pega o devido).
    await trazer(e, new Date(Date.now() + 60_000));
    const nova = (await itensDe(p.id))[0]!.photo_id!;
    expect(nova).not.toBe(foto);
    expect((await doPost(e, novo)).bring).toMatchObject({ status: 'em_fotos', in_photos: 1 });
  }, 120_000);

  it('o banco recusa o que está fora do desenho (V119)', async () => {
    const e = await empresa('Casa Brasa Regras Trazer', { biblioteca: false });
    let n = 0;
    const pedido = (o: Record<string, unknown>) => {
      n += 1;
      const l = { id: randomUUID(), media_id: `1${Date.now()}${String(n).padStart(3, '0')}`, kind: 'foto', status: 'na_fila', next_at: new Date().toISOString(), reason: null, priority: 0, items: null, result: null, result_due_at: null, ...o };
      return ownerQuery(
        `insert into liame.brand_photo_import (id, tenant_id, brand_id, media_id, kind, published_at, status, next_at, reason, priority, items, result, result_due_at)
         values ($1, $2, $3, $4, $5, now(), $6, $7, $8, $9, $10, $11, $12)`,
        [l.id, e.tenantId, e.brandId, l.media_id, l.kind, l.status, l.next_at, l.reason, l.priority, l.items, l.result, l.result_due_at],
      );
    };
    const recusa = async (o: Record<string, unknown>, regra: string) => expect(pedido(o)).rejects.toMatchObject({ constraint: regra });
    await pedido({});
    await recusa({ media_id: 'abc' }, 'brand_photo_import_id_do_post');
    await recusa({ kind: 'story' }, 'brand_photo_import_tipo');
    await recusa({ status: 'pronto', next_at: null }, 'brand_photo_import_situacao');
    await recusa({ next_at: null }, 'brand_photo_import_fila');
    await recusa({ status: 'trazido' }, 'brand_photo_import_fila');
    await recusa({ status: 'falhou', next_at: null }, 'brand_photo_import_sem_motivo');
    await recusa({ status: 'nao_da', next_at: null, reason: 'Pequena!' }, 'brand_photo_import_motivo');
    await recusa({ priority: 2 }, 'brand_photo_import_vez');
    await recusa({ items: 21 }, 'brand_photo_import_itens');
    await recusa({ result: 'otimo' }, 'brand_photo_import_resultado');
    await recusa({ result_due_at: new Date().toISOString() }, 'brand_photo_import_proxima_medida');
    await pedido({ status: 'trazido', next_at: null, items: 20, result: 'abaixo', result_due_at: new Date().toISOString() });
    await pedido({ status: 'falhou', next_at: null, reason: 'sem_permissao' });
    const umPedido = randomUUID();
    await pedido({ id: umPedido });
    const item = (o: Record<string, unknown>) => {
      const l = { item_id: `2${Date.now()}`, position: 1, status: 'entrou', reason: null, ...o };
      return ownerQuery(`insert into liame.brand_photo_import_item (import_id, item_id, tenant_id, brand_id, position, status, reason) values ($1, $2, $3, $4, $5, $6, $7)`, [
        umPedido,
        l.item_id,
        e.tenantId,
        e.brandId,
        l.position,
        l.status,
        l.reason,
      ]);
    };
    await expect(item({ item_id: 'x1' })).rejects.toMatchObject({ constraint: 'brand_photo_import_item_id' });
    await expect(item({ position: 0 })).rejects.toMatchObject({ constraint: 'brand_photo_import_item_posicao' });
    await expect(item({ position: 21 })).rejects.toMatchObject({ constraint: 'brand_photo_import_item_posicao' });
    await expect(item({ status: 'pronta' })).rejects.toMatchObject({ constraint: 'brand_photo_import_item_situacao' });
    await expect(item({ status: 'nao_da' })).rejects.toMatchObject({ constraint: 'brand_photo_import_item_sem_motivo' });
    await expect(item({ status: 'nao_da', reason: 'Vídeo' })).rejects.toMatchObject({ constraint: 'brand_photo_import_item_motivo' });
    await item({ status: 'nao_da', reason: 'video', item_id: '31' });
    await item({ status: 'ja_esta', item_id: '32' });
    // Sem a biblioteca (a função `plano_conteudo`), a aba não oferece trazer e as rotas recusam.
    expect((await pedirTodos(e)).body).toMatchObject({ code: 'funcao-desligada' });
    expect((await aba(e)).bring).toMatchObject({ enabled: false });
  }, 120_000);
});
