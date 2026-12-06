import { randomUUID } from 'node:crypto';
import { BrandPhotoRequestsResponse, BrandPhotosResponse } from '@liame/contracts';
import type { Database } from '@liame/database';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { contextoDoCalendario, FOTOS_NO_PEDIDO, type PedidoDoCalendario } from '../../src/ai/estrategista/conteudo.js';
import { naTransacaoDaEmpresa } from '../../src/ai/na-empresa.js';
import { lerItensDoAjuste, lerPlanoParaOAjuste } from '../../src/conteudo/ajuste-leitura.js';
import { diaNoFuso, instanteLocal, midiaServe, midiaServeNoBanco, segundaDaSemana, somarDias } from '../../src/conteudo/pecas.js';
import { currentTx } from '../../src/context/request-context.js';
import { DATABASE } from '../../src/database/database.module.js';
import { fotosDeLadoNaEscolha, grupoDaFoto, postDoGrupo } from '../../src/fotos/biblioteca.js';
import { ARMAZEM_DE_IMAGENS, type ArmazemNaMemoria } from '../../src/imagens/armazem.js';
import { fotosLivresDaPeca } from '../../src/worker/pecas-da-semana.service.js';
import { fotosDoCalendario } from '../../src/worker/plano-de-conteudo.service.js';
import { enableMfa, ownerQuery, PASSWORD, resetIpRateLimits, signupAndLogin, startApi, TERMOS, type TestApi, tokenFrom, uniqueEmail } from '../helpers/api.js';
import { ligarFlagDaEmpresa } from '../helpers/meta-de-mentira.js';
import { fotoGuardada } from '../helpers/posts-semeados.js';
import { hasDb } from './env.js';

// PC3, parte 2 (`plano-conteudo.md` §6.1; D-PC-37, segunda metade, e D-PC-39; P48, estado 25): a escolha automática do
// plano sem a foto com aviso e sem a que foi mal, e "A produzir" em Fotos, contra o Postgres (sem migration nova). O que se
// prova aqui:
//   - a escolha: a foto escura, a tremida e a pequena (com a análise feita) e a que foi mal ficam de fora da lista do
//     Estrategista, da troca do ajuste do plano e da escolha das peças da semana; a marcada "está boa", a sem análise e a
//     quase igual entram; a conta "as fotos livres dão no máximo para N itens" sai da lista já filtrada; a gaveta de Fotos
//     diz o mesmo (`usage.left_out`); sem análise e sem medida, a lista e o contexto são os de antes, letra por letra;
//   - os pedidos: só os abertos (a foto ligada, a peça feita, o item que saiu, o plano encerrado e a hora que passou
//     ficam de fora; a foto ligada que foi apagada volta), com o prazo das peças (a véspera do lote; na semana da
//     aprovação, a véspera do item às 14h; o que a peça guardou), de quem vê Fotos e só da própria empresa;
//   - a ligação: a R4 recusa a foto que saiu ou está no calendário a menos de 21 dias, e a quase igual dela; a de outra
//     marca, a que não serve, a que acabou de entrar, o item que saiu, o plano encerrado, a peça feita, a hora que passou e
//     o pedido já atendido recusam; quem não muda Fotos e o plano não liga; a foto com aviso liga (a pessoa escolhe); de
//     novo devolve o mesmo; a peça volta para a fila, a semana olha de novo e a auditoria registra; o calendário recusa igual.
// As datas são ancoradas na segunda-feira da semana que vem (de 1 a 7 dias depois de hoje): o plano tem sempre 20 dias, em
// qualquer dia da semana e na virada do mês (V194, ERR-263).

const SP = 'America/Sao_Paulo';
const HOJE = diaNoFuso(new Date(), SP);
/** A segunda-feira da semana que vem. */
const SEG = somarDias(segundaDaSemana(HOJE), 7);
const dia = (n: number) => somarDias(SEG, n);
const as = (d: string, hora: string) => instanteLocal(d, hora, SP);

type Empresa = { cookie: string; tenantId: string; brandId: string; userId: string };
type Item = {
  day: string;
  time?: string;
  format?: 'foto' | 'carrossel' | 'reels' | 'story';
  foto?: string;
  produzir?: string;
  status?: string;
  peca?: string;
  pecaAte?: Date;
  produzida?: string;
};

describe.skipIf(!hasDb)('"A produzir" e a escolha do plano sem a foto com aviso (PC3, parte 2)', () => {
  let api: TestApi;
  let database: Database;
  let armazem: ArmazemNaMemoria;

  beforeAll(async () => {
    api = await startApi();
    await resetIpRateLimits();
    database = api.app.get(DATABASE);
    armazem = api.app.get(ARMAZEM_DE_IMAGENS) as ArmazemNaMemoria;
  }, 120_000);
  beforeEach(async () => {
    await resetIpRateLimits();
  });
  afterAll(async () => {
    await api?.close();
  });

  // ---------------------------------------------------------------- ajudantes

  async function empresa(nome: string): Promise<Empresa> {
    const s = await signupAndLogin(api, undefined, nome);
    await enableMfa(api, s.cookie);
    const tenantId = s.me.active_organization_id as string;
    const brandId = (await ownerQuery<{ id: string }>(`select id from liame.brand where tenant_id = $1 limit 1`, [tenantId]))[0]!.id;
    for (const flag of ['fotos', 'videos', 'plano_conteudo'] as const) await ligarFlagDaEmpresa(api, flag, tenantId, true);
    return { cookie: s.cookie, tenantId, brandId, userId: s.me.user.id as string };
  }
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
  /** Uma foto pronta de Fotos (com a largura dada: abaixo de 1.080 px é a pequena para o Instagram). */
  async function foto(e: Pick<Empresa, 'tenantId' | 'brandId'>, produto: string, largura = 1200): Promise<string> {
    const f = await fotoGuardada(e, armazem, { largura, altura: largura });
    await ownerQuery(`update liame.brand_photo set product = $2, description = $3 where id = $1`, [f.id, produto, `${produto} de perto`]);
    return f.id;
  }
  /** Um vídeo pronto de Fotos (a linha, como a conferência do vídeo deixa). */
  async function video(e: Empresa): Promise<string> {
    const id = randomUUID();
    await ownerQuery(
      `insert into liame.brand_photo (id, tenant_id, brand_id, kind, status, object_key, sha256, bytes, width, height, duration_ms, media_type, has_audio)
       values ($1, $2, $3, 'video', 'pronta', $4, null, 1000, 1080, 1920, 12000, 'video/mp4', true)`,
      [id, e.tenantId, e.brandId, `t/${e.tenantId}/b/${e.brandId}/video/${id}.mp4`],
    );
    return id;
  }
  /** A análise lida de uma foto, como o worker grava (a luz da parte mais clara, a nitidez, o grupo e a marca "está boa"). */
  async function analise(e: Pick<Empresa, 'tenantId' | 'brandId'>, fotoId: string, o: { clara?: number; nitidez?: number | null; grupo?: string; boa?: boolean } = {}): Promise<void> {
    await ownerQuery(
      `insert into liame.brand_photo_analysis (photo_id, tenant_id, brand_id, status, priority, phash, phash_blocks, layout, light_mean, light_high, sharpness, analyzed_at, similar_group, marked_ok_at)
       values ($1, $2, $3, 'lida', 1, '0000000000000000', '{1,2,3,4,5}', $4, 50, $5, $6, now(), $7, $8)`,
      [fotoId, e.tenantId, e.brandId, '0'.repeat(96), o.clara ?? 80, o.nitidez === undefined ? 0.8 : o.nitidez, o.grupo ?? null, o.boa ? new Date().toISOString() : null],
    );
  }
  /** O plano como a aprovação do calendário o deixa (ou encerrado), com o intervalo ancorado na segunda (20 dias). */
  async function plano(e: Empresa, o: { status?: string; aprovadoEm?: Date; de?: string; ate?: string } = {}): Promise<string> {
    const id = randomUUID();
    await ownerQuery(
      `insert into liame.content_plan (id, tenant_id, brand_id, status, from_day, to_day, objective, channels, mix, content_hash, approved_by, approved_at, created_by, summary)
       values ($1, $2, $3, $4, $5::date, $6::date, 'engajamento', '["instagram"]'::jsonb, '{"reels": 1, "carrossel": 0, "foto": 4, "story": 0}'::jsonb,
               $7, $8, $9::timestamptz, $8, 'Plano do teste.')`,
      [id, e.tenantId, e.brandId, o.status ?? 'aprovado', o.de ?? dia(-7), o.ate ?? dia(13), 'c'.repeat(64), e.userId, (o.aprovadoEm ?? as(dia(-30), '10:00')).toISOString()],
    );
    return id;
  }
  let posicao = 0;
  async function item(e: Empresa, planId: string, i: Item): Promise<string> {
    const id = randomUUID();
    const formato = i.format ?? 'foto';
    const produzir = i.produzir ? JSON.stringify({ what: i.produzir, format: formato === 'reels' ? 'video' : 'foto', due: somarDias(i.day, -6) }) : null;
    const acabou = i.peca === 'pronta' || i.peca === 'fora' || i.peca === 'falhou' || i.peca === 'barrada';
    await ownerQuery(
      `insert into liame.content_plan_item (id, tenant_id, plan_id, position, day, time_local, format, pillar, metric, photo_id, photo_to_produce, idea, why, status, checks,
                                            piece_status, piece_next_at, piece_done_at, produced_photo_id, produced_at)
       values ($1, $2, $3, $4, $5::date, $6::time, $7, 'produto', 'salvos', $8, $9::jsonb, $10, 'O trio é o 2º mais vendido e nunca apareceu.', $11, '[]'::jsonb,
               $12, $13::timestamptz, $14::timestamptz, $15, $16::timestamptz)`,
      [
        id,
        e.tenantId,
        planId,
        posicao++,
        i.day,
        i.time ?? '18:00',
        formato,
        i.foto ?? null,
        produzir,
        `A ideia do item ${posicao}`,
        i.status ?? 'aprovado',
        i.peca ?? null,
        i.pecaAte?.toISOString() ?? (i.peca === 'esperando' ? new Date().toISOString() : null),
        acabou ? new Date().toISOString() : null,
        i.produzida ?? null,
        i.produzida ? new Date().toISOString() : null,
      ],
    );
    return id;
  }
  /** A vez da semana aberta (a semana da aprovação, quando `primeira`), como a rotina das peças grava. */
  const semanaAberta = (e: Empresa, planId: string, semana: string, primeira: boolean) =>
    ownerQuery(
      `insert into liame.content_plan_week (id, tenant_id, plan_id, week_start, first_week, status, next_attempt_at) values ($1, $2, $3, $4::date, $5, 'preparando', now() + interval '1 hour')`,
      [randomUUID(), e.tenantId, planId, semana, primeira],
    );
  /** Um post da marca com a foto, publicado (ou agendado) no instante dado. */
  async function post(e: Empresa, fotoId: string, quando: Date, situacao: 'publicado' | 'aguardando' = 'publicado'): Promise<string> {
    const id = randomUUID();
    await ownerQuery(
      `insert into liame.social_post (id, tenant_id, brand_id, kind, format, media, photo_id, photo_sha256, publish_at) values ($1, $2, $3, 'post', 'post', 'foto', $4, $5, $6)`,
      [id, e.tenantId, e.brandId, fotoId, 'c'.repeat(64), quando.toISOString()],
    );
    await ownerQuery(
      `insert into liame.social_post_channel (id, tenant_id, post_id, channel, body, status, external_id, published_at) values ($1, $2, $3, 'instagram', 'Texto.', $4, $5, $6)`,
      [randomUUID(), e.tenantId, id, situacao, situacao === 'publicado' ? `1790${Date.now()}${posicao++}` : null, situacao === 'publicado' ? quando.toISOString() : null],
    );
    return id;
  }
  /** O post do plano que saiu com a foto e a medida final decidida (o "foi bem / foi mal"), num plano já encerrado. */
  async function postMedido(e: Empresa, fotoId: string, quando: Date, resultado: 'acima' | 'abaixo' | 'na_media'): Promise<void> {
    const antigo = await plano(e, { status: 'encerrado', de: somarDias(diaNoFuso(quando, SP), -2), ate: somarDias(diaNoFuso(quando, SP), 2) });
    const postId = await post(e, fotoId, quando);
    const itemId = await item(e, antigo, { day: diaNoFuso(quando, SP), foto: fotoId, peca: 'pronta' });
    await ownerQuery(`update liame.content_plan_item set post_id = $2 where id = $1`, [itemId, postId]);
    await ownerQuery(
      `insert into liame.content_plan_measure (id, tenant_id, plan_id, item_id, post_id, span, format, metric, due_at, deadline_at, status, result, value, baseline, diff_pct, measured_at)
       values ($1, $2, $3, $4, $5, '7d', 'foto', 'alcance', now() - interval '1 day', now(), 'feito', $6, 500, 1000, $7, now())`,
      [randomUUID(), e.tenantId, antigo, itemId, postId, resultado, resultado === 'abaixo' ? -50 : resultado === 'acima' ? 50 : 0],
    );
  }
  const naEmpresa = <T>(e: Empresa, fn: () => Promise<T>) => naTransacaoDaEmpresa(database, { tenantId: e.tenantId, userId: null }, fn);
  async function pedidos(e: Empresa, cookie = e.cookie): Promise<BrandPhotoRequestsResponse> {
    const r = await api.call('GET', `/v1/brand-photos/to-produce?brand_id=${e.brandId}`, { cookie });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return BrandPhotoRequestsResponse.parse(r.body);
  }
  const ligar = (itemId: string, fotoId: string, cookie: string) => api.call('POST', `/v1/brand-photos/to-produce/${itemId}/photo`, { cookie, body: { photo_id: fotoId } });
  /** O pedido-base do Estrategista para a conta do contexto (sem raio-x, sem produtos, sem datas). */
  const pedidoDoCalendario = (fotos: PedidoDoCalendario['fotos'], mix: PedidoDoCalendario['mix']): PedidoDoCalendario => ({
    marca: 'Brasa',
    dossie: null,
    hoje: HOJE,
    de: SEG,
    ate: dia(6),
    objetivo: 'engajamento',
    destaque: null,
    canais: ['instagram'],
    mix,
    teto: { feed: 1, stories: 3, feedGapMin: 180 },
    meta: null,
    agendados: [],
    raioX: null,
    vendasPorHora: null,
    produtos: null,
    datas: [],
    fotos,
  });

  // ---------------------------------------------------------------- a escolha automática (D-PC-37, segunda metade)

  it('a escolha automática deixa de fora a foto com aviso e a que foi mal; a marcada boa, a sem análise e a quase igual entram: no Estrategista, no ajuste, nas peças e na gaveta', async () => {
    const e = await empresa('Brasa Escolha do Plano');
    const escura = await foto(e, 'Trio escuro');
    await analise(e, escura, { clara: 22 });
    const tremida = await foto(e, 'Trio tremido');
    await analise(e, tremida, { nitidez: 0.31 });
    const pequena = await foto(e, 'Trio pequeno', 900);
    await analise(e, pequena);
    const marcadaBoa = await foto(e, 'Fachada à noite');
    await analise(e, marcadaBoa, { clara: 30, boa: true });
    const foiMal = await foto(e, 'Batata');
    await analise(e, foiMal);
    await postMedido(e, foiMal, as(somarDias(HOJE, -40), '19:00'), 'abaixo');
    const foiBem = await foto(e, 'Combo');
    await analise(e, foiBem);
    await postMedido(e, foiBem, as(somarDias(HOJE, -45), '19:00'), 'acima');
    // A sem análise (pequena: 800 px), a quase igual de outra (as duas no mesmo grupo, nenhuma saiu) e a boa.
    const semAnalise = await foto(e, 'Smash', 800);
    const quase1 = await foto(e, 'Milk-shake');
    const quase2 = await foto(e, 'Milk-shake');
    const grupo = quase1 < quase2 ? quase1 : quase2;
    await analise(e, quase1, { grupo });
    await analise(e, quase2, { grupo });
    const boa = await foto(e, 'Onion rings');
    await analise(e, boa);
    const entram = [marcadaBoa, foiBem, semAnalise, quase1, quase2, boa].sort();

    // A regra, uma só: os motivos de cada foto que fica de lado.
    const deLado = await naEmpresa(e, () => fotosDeLadoNaEscolha(currentTx(), e.brandId));
    expect(Object.fromEntries(deLado)).toEqual({ [escura]: ['aviso'], [tremida]: ['aviso'], [pequena]: ['aviso'], [foiMal]: ['foi_mal'] });

    // A gaveta de Fotos diz o mesmo; a sem análise mostra o aviso de pequena e o plano pode escolhê-la.
    const lista = await api.call('GET', `/v1/brand-photos?brand_id=${e.brandId}`, { cookie: e.cookie });
    expect(lista.status, JSON.stringify(lista.body)).toBe(200);
    const fotos = BrandPhotosResponse.parse(lista.body).items;
    const naGaveta = (id: string) => fotos.find((f) => f.id === id)!;
    expect(Object.fromEntries(fotos.map((f) => [f.id, f.usage!.left_out]))).toEqual({
      [escura]: ['aviso'],
      [tremida]: ['aviso'],
      [pequena]: ['aviso'],
      [foiMal]: ['foi_mal'],
      [marcadaBoa]: [],
      [foiBem]: [],
      [semAnalise]: [],
      [quase1]: [],
      [quase2]: [],
      [boa]: [],
    });
    expect(naGaveta(semAnalise).quality).toMatchObject({ status: 'analisando', warnings: ['pequena'] });
    expect(naGaveta(foiMal).usage!.verdict).toBe('mal');
    expect(naGaveta(foiBem).usage!.verdict).toBe('bem');

    // O Estrategista: só as que entram, e a conta das fotos livres sai da lista filtrada (o grupo conta uma vez).
    const doCalendario = await naEmpresa(e, () => fotosDoCalendario(currentTx(), e.brandId, SP));
    expect(doCalendario.map((f) => f.id).sort()).toEqual(entram);
    expect(doCalendario.map((f) => f.ref)).toEqual(['F1', 'F2', 'F3', 'F4', 'F5', 'F6']);
    const contexto = contextoDoCalendario(pedidoDoCalendario(doCalendario, { reels: 0, carrossel: 0, foto: 7, story: 0 }));
    expect(contexto).toContain('As fotos livres dão no máximo para 5 itens, e o pedido tem 7: pelo menos 2 itens vão com a foto nula e foto_a_produzir (o que fotografar).');
    for (const fora of [escura, tremida, pequena, foiMal]) expect(doCalendario.some((f) => f.id === fora)).toBe(false);

    // O ajuste do plano: a troca só oferece as que entram; o último uso continua de todas (a R4 dos itens de antes).
    const planId = await plano(e);
    const lido = await naEmpresa(e, async () => lerItensDoAjuste((await lerPlanoParaOAjuste(planId))!));
    expect(lido.fotos.map((f) => f.id).sort()).toEqual(entram);
    expect(lido.ctx.photosUsed.get(foiMal)).toBe(somarDias(HOJE, -40));

    // As peças da semana: a substituta e as fotos a mais do carrossel saem da mesma lista.
    const livres = await naEmpresa(e, () => fotosLivresDaPeca(currentTx(), { tenantId: e.tenantId, brandId: e.brandId, planId, fuso: SP }, { id: randomUUID(), day: dia(2) }, 'foto_produto', [], 60));
    expect(livres.map((f) => f.id).sort()).toEqual(entram);

    // "A foto está boa" traz a escura de volta à escolha; a que foi mal só volta quando sair de novo na média ou acima.
    expect((await api.call('POST', `/v1/brand-photos/${escura}/looks-good`, { cookie: e.cookie })).status).toBe(200);
    await postMedido(e, foiMal, as(somarDias(HOJE, -25), '19:00'), 'na_media');
    const depois = await naEmpresa(e, () => fotosDeLadoNaEscolha(currentTx(), e.brandId));
    expect(Object.fromEntries(depois)).toEqual({ [tremida]: ['aviso'], [pequena]: ['aviso'] });
    await ligarFlagDaEmpresa(api, 'plano_conteudo', e.tenantId, false);
  }, 180_000);

  it('sem análise e sem medida, a lista do Estrategista e o contexto são os de antes, letra por letra', async () => {
    const e = await empresa('Brasa Escolha Sem Análise');
    const ids = [await foto(e, 'Trio', 800), await foto(e, 'Batata'), await foto(e, 'Smash', 1080)];
    await post(e, ids[1]!, as(somarDias(HOJE, -3), '19:00'));
    // A consulta de antes da PC3, parte 2 (a do Estrategista até a parte 1), copiada aqui como a referência.
    const antes = await naEmpresa(e, async () =>
      (
        await currentTx().execute<{ id: string; kind: string; product: string | null; description: string; ultimo: string | null; grupo: string | null }>(sql`
          select f.id, f.kind, f.product, f.description, ${grupoDaFoto(sql`f.id`)} as grupo,
                 (select to_char(max(p.publish_at at time zone ${SP}), 'YYYY-MM-DD') from liame.social_post p
                   where ${postDoGrupo(sql`p`, sql`f.id`)}
                     and exists (select 1 from liame.social_post_channel c where c.post_id = p.id and c.status in ('aguardando', 'publicando', 'publicado'))) as ultimo
            from liame.brand_photo f
           where f.brand_id = ${e.brandId} and f.status = 'pronta' and f.removed_at is null
           order by ultimo nulls first, f.created_at desc, f.id
           limit ${FOTOS_NO_PEDIDO}`)
      ).rows.map((f, i) => ({ ref: `F${i + 1}`, id: f.id, video: f.kind === 'video', produto: f.product, descricao: f.description || null, ultimoUso: f.ultimo, grupo: f.grupo })),
    );
    const agora = await naEmpresa(e, () => fotosDoCalendario(currentTx(), e.brandId, SP));
    expect(agora).toEqual(antes);
    expect(agora).toHaveLength(3);
    const mix = { reels: 0, carrossel: 0, foto: 3, story: 0 };
    expect(contextoDoCalendario(pedidoDoCalendario(agora, mix))).toBe(contextoDoCalendario(pedidoDoCalendario(antes, mix)));
    await ligarFlagDaEmpresa(api, 'plano_conteudo', e.tenantId, false);
  }, 120_000);

  // ---------------------------------------------------------------- os pedidos (D-PC-39)

  it('os pedidos: só os abertos, com o prazo das peças; a foto ligada apagada volta; de quem vê Fotos; de outra empresa, nada; desligada, vazia', async () => {
    const e = await empresa('Brasa A Produzir');
    const daFoto = await foto(e, 'Trio');
    const ligada = await foto(e, 'Batata');
    const apagada = await foto(e, 'Smash');
    await ownerQuery(`update liame.brand_photo set removed_at = now() where id = $1`, [apagada]);
    // O plano aprovado há 30 dias: a semana que vem abriu como a da aprovação (o caso do teste); a seguinte, ainda não.
    const planId = await plano(e);
    await semanaAberta(e, planId, SEG, true);
    const espera = as(dia(3), '14:00');
    const i1 = await item(e, planId, { day: dia(2), produzir: 'O trio de cima, na bandeja', peca: 'esperando' });
    const i9 = await item(e, planId, { day: dia(4), produzir: 'A batata de perto', peca: 'esperando_foto', pecaAte: espera });
    const i6 = await item(e, planId, { day: dia(5), produzir: 'O smash cortado ao meio', produzida: apagada });
    const i2 = await item(e, planId, { day: dia(9), time: '19:00', format: 'reels', produzir: 'A chapa em ação' });
    // Os que não pedem: a foto de Fotos, a foto já ligada, a peça feita, o item tirado e a hora que passou.
    await item(e, planId, { day: dia(3), foto: daFoto });
    await item(e, planId, { day: dia(6), produzir: 'Já ligada', produzida: ligada });
    await item(e, planId, { day: dia(8), produzir: 'A peça usou outra', peca: 'pronta' });
    await item(e, planId, { day: dia(10), produzir: 'O item tirado', status: 'tirado' });
    await item(e, planId, { day: segundaDaSemana(HOJE), time: '00:00', produzir: 'A hora passou' });
    // O plano encerrado não pede.
    const encerrado = await plano(e, { status: 'encerrado' });
    await item(e, encerrado, { day: dia(11), produzir: 'Do plano encerrado' });

    const r = await pedidos(e);
    expect(r).toMatchObject({ brand_id: e.brandId, enabled: true, can_link: true });
    expect(r.items.map((p) => p.id)).toEqual([i1, i2, i9, i6]);
    const [p1, p2, p9, p6] = r.items;
    // Na semana da aprovação, a véspera do item às 14h; a peça que espera a foto guarda o prazo dela; a semana seguinte,
    // ainda fechada, vai até o começo do dia do lote (5 dias antes da segunda).
    expect(p1).toMatchObject({ plan_id: planId, what: 'O trio de cima, na bandeja', media: 'foto', due_at: as(dia(1), '14:00').toISOString(), piece_status: 'esperando' });
    expect(p1!.item).toEqual({ day: dia(2), time: '18:00', format: 'foto', idea: expect.any(String), why: 'O trio é o 2º mais vendido e nunca apareceu.' });
    expect(p9).toMatchObject({ due_at: espera.toISOString(), piece_status: 'esperando_foto' });
    expect(p6).toMatchObject({ due_at: as(dia(4), '14:00').toISOString(), piece_status: 'no_plano' });
    expect(p2).toMatchObject({ media: 'video', due_at: as(dia(2), '00:00').toISOString(), piece_status: 'no_plano' });
    expect(p2!.item).toMatchObject({ day: dia(9), time: '19:00', format: 'reels' });

    // Quem vê Fotos e não muda: vê, sem poder ligar. De outra empresa: a marca não existe para ela.
    const aprovadora = await membro(e, 'aprovador');
    const vista = await pedidos(e, aprovadora);
    expect(vista.can_link).toBe(false);
    expect(vista.items.map((p) => p.id)).toEqual([i1, i2, i9, i6]);
    const relatorios = await membro(e, 'so_relatorios');
    expect((await api.call('GET', `/v1/brand-photos/to-produce?brand_id=${e.brandId}`, { cookie: relatorios })).status).toBe(403);
    const outra = await empresa('Brasa Outra Empresa');
    const deFora = await api.call('GET', `/v1/brand-photos/to-produce?brand_id=${e.brandId}`, { cookie: outra.cookie });
    expect([deFora.status, deFora.body.code]).toEqual([404, 'nao-encontrado']);
    expect((await pedidos(outra)).items).toEqual([]);

    // A função desligada: a lista vem vazia (e a ligação recusa).
    await ligarFlagDaEmpresa(api, 'plano_conteudo', e.tenantId, false);
    expect(await pedidos(e)).toMatchObject({ enabled: false, items: [] });
    const desligada = await ligar(i1, daFoto, e.cookie);
    expect([desligada.status, desligada.body.code]).toEqual([409, 'funcao-desligada']);
    await ligarFlagDaEmpresa(api, 'plano_conteudo', outra.tenantId, false);
  }, 180_000);

  // ---------------------------------------------------------------- a ligação

  it('ligar a foto ao pedido: a R4 recusa a foto e a quase igual presas; as recusas com o motivo; a foto com aviso liga; de novo devolve o mesmo; a peça volta para a fila', async () => {
    const e = await empresa('Brasa Ligar ao Pedido');
    const planId = await plano(e);
    await semanaAberta(e, planId, SEG, true);
    const i1 = await item(e, planId, { day: dia(2), produzir: 'O trio de cima', peca: 'esperando_foto', pecaAte: as(dia(1), '14:00') });
    const reels = await item(e, planId, { day: dia(4), format: 'reels', produzir: 'A chapa em ação' });
    const tirado = await item(e, planId, { day: dia(5), produzir: 'O item tirado', status: 'tirado' });
    const feita = await item(e, planId, { day: dia(6), produzir: 'A peça saiu', peca: 'fora' });
    const passou = await item(e, planId, { day: segundaDaSemana(HOJE), time: '00:00', produzir: 'A hora passou' });
    const encerrado = await plano(e, { status: 'encerrado' });
    const doEncerrado = await item(e, encerrado, { day: dia(7), produzir: 'Do plano encerrado' });

    // A que saiu há 3 dias (o item é daqui a poucos dias: menos de 21), a quase igual dela, a que outro item do plano leva.
    const usada = await foto(e, 'Trio usado');
    await post(e, usada, as(somarDias(HOJE, -3), '19:00'));
    const quase = await foto(e, 'Trio usado');
    const grupo = usada < quase ? usada : quase;
    await analise(e, usada, { grupo });
    await analise(e, quase, { grupo });
    const noPlano = await foto(e, 'Batata do plano');
    await item(e, planId, { day: dia(8), foto: noPlano });
    // A escura (com aviso: o plano não escolhe sozinho, a pessoa pode), a que acabou de entrar e a de outra marca.
    const escura = await foto(e, 'Trio escuro');
    await analise(e, escura, { clara: 20 });
    const nova = await foto(e, 'Trio novo');
    await ownerQuery(
      `insert into liame.brand_photo_analysis (photo_id, tenant_id, brand_id, status, priority, next_at) values ($1, $2, $3, 'na_fila', 0, now())`,
      [nova, e.tenantId, e.brandId],
    );
    const outraMarca = randomUUID();
    await ownerQuery(`insert into liame.brand (id, tenant_id, name) values ($1, $2, 'Outra marca')`, [outraMarca, e.tenantId]);
    const daOutraMarca = await foto({ tenantId: e.tenantId, brandId: outraMarca }, 'Trio de outra marca');
    const outro = await foto(e, 'Outro trio');

    const recusa = async (itemId: string, fotoId: string, cookie = e.cookie) => {
      const r = await ligar(itemId, fotoId, cookie);
      return { status: r.status, code: r.body.code as string, detail: r.body.detail as string };
    };
    const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
    expect(await recusa(i1, usada)).toEqual({ status: 409, code: 'foto-descansando', detail: expect.stringContaining(`Esta foto saiu em ${ddmm(somarDias(HOJE, -3))}`) });
    expect(await recusa(i1, quase)).toEqual({ status: 409, code: 'foto-descansando', detail: expect.stringContaining(`Uma foto quase igual a esta saiu em ${ddmm(somarDias(HOJE, -3))}`) });
    expect(await recusa(i1, noPlano)).toEqual({ status: 409, code: 'foto-descansando', detail: expect.stringContaining(`Esta foto está no calendário em ${ddmm(dia(8))}`) });
    expect((await recusa(i1, nova)).code).toBe('foto-conferindo');
    expect(await recusa(i1, daOutraMarca)).toMatchObject({ status: 422, code: 'foto-fora-da-marca' });
    expect(await recusa(i1, randomUUID())).toMatchObject({ status: 422, code: 'foto-fora-da-marca' });
    expect(await recusa(reels, escura)).toMatchObject({ status: 422, code: 'foto-nao-serve' });
    expect(await recusa(tirado, escura)).toMatchObject({ status: 409, code: 'item-fora' });
    expect(await recusa(feita, escura)).toMatchObject({ status: 409, code: 'peca-ja-feita' });
    expect(await recusa(passou, escura)).toMatchObject({ status: 409, code: 'pedido-vencido' });
    expect(await recusa(doEncerrado, escura)).toMatchObject({ status: 409, code: 'plano-nao-aprovado' });
    expect(await recusa(randomUUID(), escura)).toMatchObject({ status: 404, code: 'pedido-nao-encontrado' });
    // Quem vê Fotos e não muda Fotos nem o plano: 403. De outra empresa: o pedido não existe para ela.
    const aprovadora = await membro(e, 'aprovador');
    expect((await recusa(i1, escura, aprovadora)).status).toBe(403);
    const outra = await empresa('Brasa Outra Ligação');
    expect(await recusa(i1, escura, outra.cookie)).toMatchObject({ status: 404, code: 'pedido-nao-encontrado' });
    // O calendário recusa igual: a mesma regra nos dois caminhos.
    const pelaAgenda = await api.call('POST', `/v1/content/plans/${planId}/items/${i1}/photo`, { cookie: e.cookie, body: { photo_id: usada } });
    expect([pelaAgenda.status, pelaAgenda.body.code]).toEqual([409, 'foto-descansando']);
    // Nada mudou no item com as recusas.
    const antes = (await ownerQuery<{ produced_photo_id: string | null; piece_status: string }>(`select produced_photo_id, piece_status from liame.content_plan_item where id = $1`, [i1]))[0]!;
    expect(antes).toEqual({ produced_photo_id: null, piece_status: 'esperando_foto' });

    // A escura liga (a pessoa escolhe): o pedido sai da lista, a peça volta para a fila e a semana olha de novo.
    const ok = await ligar(i1, escura, e.cookie);
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(BrandPhotoRequestsResponse.parse(ok.body).items.map((p) => p.id)).toEqual([reels]);
    const depois = (
      await ownerQuery<{ produced_photo_id: string; piece_status: string; piece_reason: string | null; produced_at: Date; updated_at: Date; espera_s: number }>(
        `select produced_photo_id, piece_status, piece_reason, produced_at, updated_at, extract(epoch from (piece_next_at - now()))::int as espera_s from liame.content_plan_item where id = $1`,
        [i1],
      )
    )[0]!;
    expect(depois).toMatchObject({ produced_photo_id: escura, piece_status: 'esperando', piece_reason: null });
    expect(depois.espera_s).toBeLessThanOrEqual(0);
    const semana = (await ownerQuery<{ espera_s: number }>(`select extract(epoch from (next_attempt_at - now()))::int as espera_s from liame.content_plan_week where plan_id = $1`, [planId]))[0]!;
    expect(semana.espera_s).toBeLessThanOrEqual(0);
    const auditoria = await ownerQuery<{ resource_type: string; resource_id: string; after: Record<string, unknown> }>(
      `select resource_type, resource_id, "after" from liame.audit_event where tenant_id = $1 and action = 'fotos.ligar_ao_pedido' order by chain_seq`,
      [e.tenantId],
    );
    expect(auditoria).toHaveLength(1);
    expect(auditoria[0]).toMatchObject({ resource_type: 'content_plan_item', resource_id: i1, after: { item_id: i1, plan_id: planId, photo_id: escura } });

    // De novo, a mesma foto: devolve o mesmo, sem gravar. Outra foto no mesmo pedido: já atendido.
    const deNovo = await ligar(i1, escura, e.cookie);
    expect(deNovo.status, JSON.stringify(deNovo.body)).toBe(200);
    const igual = (await ownerQuery<{ produced_at: Date; updated_at: Date }>(`select produced_at, updated_at from liame.content_plan_item where id = $1`, [i1]))[0]!;
    expect([igual.produced_at.getTime(), igual.updated_at.getTime()]).toEqual([depois.produced_at.getTime(), depois.updated_at.getTime()]);
    expect(await recusa(i1, outro)).toMatchObject({ status: 409, code: 'pedido-atendido' });
    await ligarFlagDaEmpresa(api, 'plano_conteudo', e.tenantId, false);
    await ligarFlagDaEmpresa(api, 'plano_conteudo', outra.tenantId, false);
  }, 180_000);

  it('`midiaServe` no banco é a mesma regra da do código, em todos os formatos e tipos, com e sem a montagem do Reels (V74; a R8, PC12)', async () => {
    const e = await empresa('Brasa Mídia que Serve');
    const formatos = ['foto', 'carrossel', 'reels', 'story', 'outro'];
    const tipos = ['foto_produto', 'video', 'outro', null];
    const casos = formatos.flatMap((f) => tipos.flatMap((t) => [false, true].map((m) => [f, t, m] as const)));
    const doBanco = await naEmpresa(e, async () => {
      const r: boolean[] = [];
      for (const [f, t, m] of casos) {
        const l = await currentTx().execute<{ serve: boolean }>(sql`select ${midiaServeNoBanco(sql`${f}::text`, sql`${t}::text`, m)} as serve`);
        r.push(l.rows[0]!.serve);
      }
      return r;
    });
    expect(doBanco).toEqual(casos.map(([f, t, m]) => midiaServe(f, t, m)));
    // A montagem muda só o Reels com foto.
    expect(casos.filter(([f, t, m]) => m && midiaServe(f, t, m) !== midiaServe(f, t))).toEqual([['reels', 'foto_produto', true]]);
    await ligarFlagDaEmpresa(api, 'plano_conteudo', e.tenantId, false);
  }, 120_000);
});
