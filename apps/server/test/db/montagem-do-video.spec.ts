import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { resolve } from 'node:path';
import type { VideoRenderProps } from '@liame/contracts';
import { type Database, runMigrations } from '@liame/database';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DATABASE } from '../../src/database/database.module.js';
import { FlagService } from '../../src/flags/flag.service.js';
import { chaveDaMiniatura } from '../../src/fotos/conferencia.js';
import { carregarSharp } from '../../src/fotos/processar.js';
import { ARMAZEM_DE_IMAGENS, type ArmazemNaMemoria } from '../../src/imagens/armazem.js';
import { LacoDaMontagem, RenderModule } from '../../src/render/render.module.js';
import { MONTADOR, type Montador, type VideoMontadoNoDisco } from '../../src/video/montador.js';
import { FotosLoop } from '../../src/worker/fotos-loop.js';
import { MOTIVO, MontagemDoVideo } from '../../src/worker/montagem-do-video.js';
import { enableMfa, ownerQuery, resetIpRateLimits, signupAndLogin, startApi, type TestApi } from '../helpers/api.js';
import { ligarFlagDaEmpresa } from '../helpers/meta-de-mentira.js';
import { fotoGuardada, videoGuardado } from '../helpers/posts-semeados.js';
import { hasDb, OWNER_URL } from './env.js';

// O serviço de montagem do vídeo (A6 · Z15, parte 2b; D-A6-139 a D-A6-141), com um montador de mentira (sem o Chrome;
// a montagem de verdade tem a fumaça no job `imagem` do CI): a fila de todas as marcas, na ordem de chegada; o pronto em
// Fotos (`montage_id`, o MP4 e a capa no armazenamento, a auditoria) e que não entra de novo numa montagem; o que falha,
// a foto que saiu antes, o pedido parado no meio, o devolvido à fila quando o serviço para; e o vídeo montado apagado em
// Fotos, que a rotina tira sem travar (0145). E as cores da marca (plano de conteúdo, PC2): o modelo recebe as da
// identidade confirmada, as mesmas que a lista manda para a prévia, só com a função `plano_conteudo` ligada na hora de
// montar; sem a identidade ou com a função desligada, nenhuma (as de hoje do Liame), e a identidade fica no dossiê.

type Empresa = { cookie: string; tenantId: string; brandId: string; userId: string };

const DOSSIE = {
  identity: { summary: 'Hamburgueria de bairro com smash feito na chapa', audience: 'Quem mora ou trabalha no Centro', differentiator: 'Pão feito na casa todo dia', since: '2019' },
  voice: { traits: ['Direta'], rules: ['Frases curtas.'], do_example: 'Bateu a fome? O smash sai da chapa rapidinho.', dont_example: '' },
  products: { items: ['Smash Clássico R$ 29,90'] },
  offers: { items: ['Combo sexta: smash, batata e refri por R$ 39,90'] },
  forbidden: { items: [] },
  region: { area: 'Centro e Lapa', pickup: true },
};

class MontadorDeMentira implements Montador {
  pedidos: VideoRenderProps[] = [];
  falhar = false;
  segurar: Promise<void> | null = null;

  async montar(props: VideoRenderProps, pasta: string, aoAndar: (a: number) => void): Promise<VideoMontadoNoDisco> {
    this.pedidos.push(props);
    aoAndar(0.5);
    if (this.segurar) await this.segurar;
    if (this.falhar) throw new Error('o Chrome caiu (de mentira)');
    const arquivo = join(pasta, 'video.mp4');
    await writeFile(arquivo, Buffer.from('mp4 de mentira'));
    const sharp = await carregarSharp();
    const capa = await sharp({ create: { width: 1080, height: 1920, channels: 3, background: '#5a2e14' } }).jpeg().toBuffer();
    return { arquivo, capa, largura: 1080, altura: 1920, duracaoMs: props.duration_s * 1000, temAudio: false };
  }
}

describe.skipIf(!hasDb)('o serviço de montagem do vídeo (Z15, parte 2b)', () => {
  let api: TestApi;
  let armazem: ArmazemNaMemoria;
  let montador: MontadorDeMentira;
  let montagem: MontagemDoVideo;
  let fotosLoop: FotosLoop;

  beforeAll(async () => {
    await runMigrations({ connectionString: OWNER_URL, dir: resolve(process.cwd(), '../../packages/database/migrations') });
    api = await startApi();
    armazem = api.app.get(ARMAZEM_DE_IMAGENS) as ArmazemNaMemoria;
    const database = api.app.get(DATABASE) as Database;
    montador = new MontadorDeMentira();
    montagem = new MontagemDoVideo(database, armazem, montador, api.app.get(FlagService));
    fotosLoop = new FotosLoop(database, armazem);
  }, 120_000);
  beforeEach(async () => {
    await resetIpRateLimits();
    montador.pedidos = [];
    montador.falhar = false;
    montador.segurar = null;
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
    await ligarFlagDaEmpresa(api, 'videos', tenantId, true);
    await ligarFlagDaEmpresa(api, 'video_montado', tenantId, true);
    const salvo = await api.call('PUT', '/v1/brand-dossier', { cookie: s.cookie, body: { brand_id: brandId, base_version: 0, content: DOSSIE } });
    if (salvo.status !== 200) throw new Error(`dossiê não salvo: ${salvo.status} ${JSON.stringify(salvo.body)}`);
    return { cookie: s.cookie, tenantId, brandId, userId: s.me.user.id as string };
  }
  async function pedir(e: Empresa, fotos: string[], extra: Record<string, unknown> = {}): Promise<string> {
    const r = await api.call('POST', '/v1/video-montages', {
      cookie: e.cookie,
      body: { brand_id: e.brandId, template: 'destaque', format: '9x16', duration_s: 6, media_ids: fotos, title: 'Smash duplo na chapa', price_line: 'R$ 39,90', cta: 'Peça pelo link da bio', ...extra },
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body.id as string;
  }
  const obter = async (e: Empresa, id: string) => (await api.call('GET', `/v1/video-montages/${id}`, { cookie: e.cookie })).body;
  const escopo = (...e: Empresa[]) => ({ tenantIds: e.map((x) => x.tenantId) });

  it('a fila de todas as marcas, na ordem de chegada; o pronto entra em Fotos e não entra de novo numa montagem', async () => {
    const a = await empresa('Brasa Montagem A');
    const b = await empresa('Brasa Montagem B');
    const fa = await fotoGuardada(a, armazem, { largura: 1080, altura: 1080 });
    const fb = await fotoGuardada(b, armazem, { largura: 1080, altura: 1350 });
    const a1 = await pedir(a, [fa.id]);
    const b1 = await pedir(b, [fb.id], { format: '4x5' });
    const a2 = await pedir(a, [fa.id], { duration_s: 10 });

    const vezes = [await montagem.vez(escopo(a, b)), await montagem.vez(escopo(a, b)), await montagem.vez(escopo(a, b)), await montagem.vez(escopo(a, b))];
    expect(vezes).toEqual([{ id: a1, situacao: 'pronto' }, { id: b1, situacao: 'pronto' }, { id: a2, situacao: 'pronto' }, null]);
    // O modelo recebe o pedido como foi conferido, com o endereço de leitura da foto.
    expect(montador.pedidos[1]).toMatchObject({ template: 'destaque', format: '4x5', duration_s: 6, title: 'Smash duplo na chapa', price_line: 'R$ 39,90', logo_url: null, sound: 'sem' });
    expect(montador.pedidos[1]!.media).toEqual([{ url: expect.any(String), kind: 'foto' }]);

    const pronto = await obter(a, a1);
    expect(pronto).toMatchObject({ status: 'pronto', progress: 100, error: null, queue_ahead: null, photo_id: expect.any(String) });
    const [linha] = await ownerQuery<{ kind: string; status: string; montage_id: string; uploaded_by: string; width: number; height: number; duration_ms: number; has_cover: boolean; media_type: string; object_key: string }>(
      `select kind, status, montage_id, uploaded_by, width, height, duration_ms, has_cover, media_type, object_key from liame.brand_photo where id = $1`,
      [pronto.photo_id],
    );
    expect(linha).toMatchObject({ kind: 'video', status: 'pronta', montage_id: a1, uploaded_by: a.userId, width: 1080, height: 1920, duration_ms: 6000, has_cover: true, media_type: 'video/mp4' });
    expect(armazem.tipos.get(linha!.object_key)).toBe('video/mp4');
    expect(armazem.objetos.has(chaveDaMiniatura(linha!.object_key))).toBe(true);
    // Em Fotos, como vídeo da marca; e a auditoria do sistema.
    const fotos = await api.call('GET', `/v1/brand-photos?brand_id=${a.brandId}`, { cookie: a.cookie });
    expect(fotos.body.items.map((i: { id: string }) => i.id)).toContain(pronto.photo_id);
    // A lista de Fotos diz de qual pedido o vídeo saiu (a etiqueta "Montado pelo Liame", parte 4); a foto da loja, nulo.
    const naLista = (id: string) => fotos.body.items.find((i: { id: string }) => i.id === id) as { montage_id: string | null };
    expect([naLista(pronto.photo_id as string).montage_id, naLista(fa.id).montage_id]).toEqual([a1, null]);
    const [auditoria] = await ownerQuery<{ n: number }>(
      `select count(*)::int as n from liame.audit_event where tenant_id = $1 and action = 'video_montado.pronto' and resource_id = $2 and actor_type = 'system'`,
      [a.tenantId, a1],
    );
    expect(auditoria!.n).toBe(1);
    // O vídeo montado não entra de novo numa montagem.
    const deNovo = await api.call('POST', '/v1/video-montages', {
      cookie: a.cookie,
      body: { brand_id: a.brandId, template: 'novidade', format: '9x16', duration_s: 6, media_ids: [pronto.photo_id], title: 'Chegou', cta: 'Vem provar' },
    });
    expect(deNovo.body.code).toBe('midia-montada');
  }, 120_000);

  it('o que não deu: a montagem que falha, a foto que saiu antes e a logo que saiu, sem nada em Fotos', async () => {
    const e = await empresa('Brasa Montagem Falha');
    const f = await fotoGuardada(e, armazem, { largura: 1080, altura: 1080 });
    const antes = armazem.objetos.size;

    montador.falhar = true;
    const falhou = await pedir(e, [f.id]);
    expect(await montagem.vez(escopo(e))).toEqual({ id: falhou, situacao: 'nao_deu' });
    expect(await obter(e, falhou)).toMatchObject({ status: 'nao_deu', error: MOTIVO.falhou, photo_id: null });
    montador.falhar = false;

    // A logo pedida que saiu de Minha marca antes da montagem.
    await ownerQuery(`update liame.brand set logo_id = gen_random_uuid(), logo_width = 512, logo_height = 512, logo_updated_at = now() where id = $1`, [e.brandId]);
    const comLogo = await pedir(e, [f.id], { with_logo: true });
    await ownerQuery(`update liame.brand set logo_id = null, logo_width = null, logo_height = null, logo_updated_at = null where id = $1`, [e.brandId]);
    expect(await montagem.vez(escopo(e))).toEqual({ id: comLogo, situacao: 'nao_deu' });
    expect((await obter(e, comLogo)).error).toBe(MOTIVO.logo);

    // A foto apagada em Fotos depois do pedido.
    const saiu = await pedir(e, [f.id]);
    expect((await api.call('DELETE', `/v1/brand-photos/${f.id}`, { cookie: e.cookie })).status).toBe(204);
    expect(await montagem.vez(escopo(e))).toEqual({ id: saiu, situacao: 'nao_deu' });
    expect((await obter(e, saiu)).error).toBe(MOTIVO.foto);

    // O montador só foi chamado na que falhou; nada entrou em Fotos nem no armazenamento.
    expect(montador.pedidos).toHaveLength(1);
    const [n] = await ownerQuery<{ n: number }>(`select count(*)::int as n from liame.brand_photo where brand_id = $1 and montage_id is not null`, [e.brandId]);
    expect(n!.n).toBe(0);
    expect(armazem.objetos.size).toBe(antes);
  }, 120_000);

  it('o parado no meio não deu; o devolvido à fila quando o serviço para é montado do começo', async () => {
    const e = await empresa('Brasa Montagem Parada');
    const f = await fotoGuardada(e, armazem, { largura: 1080, altura: 1080 });

    const parado = await pedir(e, [f.id]);
    await ownerQuery(`update liame.video_montage set status = 'montando', started_at = now() - interval '20 minutes', updated_at = now() - interval '11 minutes' where id = $1`, [parado]);
    const recente = await pedir(e, [f.id]);
    await ownerQuery(`update liame.video_montage set status = 'montando', started_at = now(), updated_at = now() where id = $1`, [recente]);
    expect(await montagem.soltarParados(escopo(e))).toEqual([parado]);
    expect((await obter(e, parado)).error).toBe(MOTIVO.parou);
    expect((await obter(e, recente)).status).toBe('montando');
    await ownerQuery(`update liame.video_montage set status = 'nao_deu', error = 'fora do teste' where id = $1`, [recente]);

    // O serviço vai parar no meio da montagem: o pedido volta à fila, e o que a montagem terminar depois é descartado.
    const devolvido = await pedir(e, [f.id]);
    let soltar: () => void = () => {};
    montador.segurar = new Promise((r) => {
      soltar = r;
    });
    const emCurso = montagem.vez(escopo(e));
    await expect.poll(async () => (await obter(e, devolvido)).status).toBe('montando');
    expect(await montagem.devolverAtual()).toBe(devolvido);
    expect(await obter(e, devolvido)).toMatchObject({ status: 'na_fila', progress: 0, started_at: null });
    soltar();
    expect(await emCurso).toEqual({ id: devolvido, situacao: 'devolvido' });
    const [n] = await ownerQuery<{ n: number }>(`select count(*)::int as n from liame.brand_photo where montage_id = $1`, [devolvido]);
    expect(n!.n).toBe(0);
    // O próximo serviço monta do começo.
    montador.segurar = null;
    expect(await montagem.vez(escopo(e))).toEqual({ id: devolvido, situacao: 'pronto' });
  }, 120_000);

  it('o vídeo montado apagado em Fotos: a rotina tira a linha e o pedido fica pronto, sem o vídeo (0145)', async () => {
    const e = await empresa('Brasa Montagem Apagada');
    const f = await fotoGuardada(e, armazem, { largura: 1080, altura: 1080 });
    const id = await pedir(e, [f.id]);
    expect(await montagem.vez(escopo(e))).toEqual({ id, situacao: 'pronto' });
    const video = (await obter(e, id)).photo_id as string;
    expect((await api.call('DELETE', `/v1/brand-photos/${video}`, { cookie: e.cookie })).status).toBe(204);
    expect(await fotosLoop.executarLote(20, escopo(e))).toEqual([video]);
    expect(await obter(e, id)).toMatchObject({ status: 'pronto', photo_id: null });
  }, 120_000);

  it('os melhores momentos (Z16): o modelo recebe os cortes pela posição do vídeo; o vídeo de um corte que saiu antes não deu', async () => {
    const e = await empresa('Brasa Montagem Momentos');
    await ligarFlagDaEmpresa(api, 'video_momentos', e.tenantId, true);
    const v1 = await videoGuardado(e, armazem, { duracaoMs: 12_000 });
    const v2 = await videoGuardado(e, armazem, { duracaoMs: 9_000 });
    // 4,5 s + 4 s = 8,5 s, dentro do vídeo de 10 s; o primeiro corte é do segundo vídeo.
    const momentos = {
      template: 'momentos',
      duration_s: 10,
      title: undefined,
      price_line: undefined,
      cta: undefined,
      cuts: [
        { media_id: v2.id, start_ms: 1_000, end_ms: 5_500, caption: 'O queijo derretendo' },
        { media_id: v1.id, start_ms: 0, end_ms: 4_000, caption: 'A chapa no ponto' },
      ],
    };
    const id = await pedir(e, [v1.id, v2.id], momentos);
    expect(await montagem.vez(escopo(e))).toEqual({ id, situacao: 'pronto' });
    expect(montador.pedidos[0]).toMatchObject({
      template: 'momentos',
      duration_s: 10,
      title: 'Os melhores momentos',
      price_line: null,
      cta: '',
      cuts: [
        { media: 1, start_ms: 1_000, end_ms: 5_500, caption: 'O queijo derretendo' },
        { media: 0, start_ms: 0, end_ms: 4_000, caption: 'A chapa no ponto' },
      ],
    });
    expect(montador.pedidos[0]!.media).toEqual([
      { url: expect.any(String), kind: 'video' },
      { url: expect.any(String), kind: 'video' },
    ]);

    // O vídeo de um corte apagado em Fotos depois do pedido: não deu, sem chamar o montador.
    const saiu = await pedir(e, [v1.id, v2.id], momentos);
    expect((await api.call('DELETE', `/v1/brand-photos/${v2.id}`, { cookie: e.cookie })).status).toBe(204);
    expect(await montagem.vez(escopo(e))).toEqual({ id: saiu, situacao: 'nao_deu' });
    expect((await obter(e, saiu)).error).toBe(MOTIVO.foto);
    expect(montador.pedidos).toHaveLength(1);
  }, 120_000);

  it('as cores da marca (PC2): com a identidade confirmada e a função ligada, o modelo recebe as da lista; sem ela ou com a função desligada, as de hoje', async () => {
    const e = await empresa('Brasa Montagem Cores');
    const f = await fotoGuardada(e, armazem, { largura: 1080, altura: 1080 });
    const lista = async () => {
      const r = await api.call('GET', `/v1/video-montages?brand_id=${e.brandId}`, { cookie: e.cookie });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      return r.body as { colors: unknown };
    };
    const ultimo = () => montador.pedidos.at(-1)!;
    const auditoriaDoPronto = async (id: string) =>
      (
        await ownerQuery<{ after: { colors: unknown } }>(`select after from liame.audit_event where tenant_id = $1 and action = 'video_montado.pronto' and resource_id = $2`, [
          e.tenantId,
          id,
        ])
      )[0]!.after.colors;
    try {
      // Com a função ligada e sem a identidade confirmada: nenhuma cor, na lista (a prévia) e no pedido do modelo.
      await ligarFlagDaEmpresa(api, 'plano_conteudo', e.tenantId, true);
      expect((await lista()).colors).toBeNull();
      const semIdentidade = await pedir(e, [f.id]);
      expect(await montagem.vez(escopo(e))).toEqual({ id: semIdentidade, situacao: 'pronto' });
      expect(ultimo()).not.toHaveProperty('colors');
      expect(await auditoriaDoPronto(semIdentidade)).toBeNull();

      // A identidade confirmada: a faixa amarela com o texto branco (1,4:1, não alcança: a tinta escura no lugar) e o
      // destaque azul (o branco alcança). A lista e o modelo recebem as mesmas cores, com a tinta que a identidade mandou.
      const conf = await api.call('PUT', '/v1/brand-dossier/visual-identity', {
        cookie: e.cookie,
        body: { brand_id: e.brandId, base_version: 1, identity: { colors: { background: '#F4E9D8', text: '#ffffff', highlight: '#1f4fbf', band: '#ffd54f' } } },
      });
      expect(conf.status, JSON.stringify(conf.body)).toBe(200);
      expect(conf.body.used_by_models).toBe(true);
      const esperadas = { background: '#f4e9d8', band: '#ffd54f', band_text: '#0b0d17', highlight: '#1f4fbf', highlight_text: '#ffffff' };
      expect((await lista()).colors).toEqual(esperadas);
      const comIdentidade = await pedir(e, [f.id]);
      expect(await montagem.vez(escopo(e))).toEqual({ id: comIdentidade, situacao: 'pronto' });
      expect(ultimo().colors).toEqual(esperadas);
      // A auditoria do pronto guarda as cores com que o vídeo saiu (o pedido não as guarda).
      expect(await auditoriaDoPronto(comIdentidade)).toEqual(esperadas);

      // Pedido com a função ligada e montado depois que ela desligou: a montagem confere na hora e sai com as de hoje.
      const antesDeDesligar = await pedir(e, [f.id]);
      await ligarFlagDaEmpresa(api, 'plano_conteudo', e.tenantId, false);
      expect((await lista()).colors).toBeNull();
      expect(await montagem.vez(escopo(e))).toEqual({ id: antesDeDesligar, situacao: 'pronto' });
      expect(ultimo()).not.toHaveProperty('colors');
      // A identidade fica guardada no dossiê, e a tela sabe que os vídeos não a usam agora.
      const identidade = await api.call('GET', `/v1/brand-dossier/visual-identity?brand_id=${e.brandId}`, { cookie: e.cookie });
      expect(identidade.body).toMatchObject({ confirmed: { colors: { band: { hex: '#ffd54f' } } }, used_by_models: false });

      // Ligada de novo: as cores voltam sem confirmar outra vez.
      await ligarFlagDaEmpresa(api, 'plano_conteudo', e.tenantId, true);
      expect((await lista()).colors).toEqual(esperadas);

      // As cores de meio-tom em que nenhuma tinta se lê (D-PC-32): o cinza #777777 na faixa e o laranja queimado #c8551a
      // no destaque. A confirmação não é barrada; a lista (a prévia) e o pedido do modelo levam a cor de hoje do Liame
      // nesses dois papéis, com a tinta escura, e o fundo da marca fica.
      const meio = await api.call('PUT', '/v1/brand-dossier/visual-identity', {
        cookie: e.cookie,
        body: { brand_id: e.brandId, base_version: 2, identity: { colors: { background: '#f4e9d8', text: '#ffffff', highlight: '#c8551a', band: '#777777' } } },
      });
      expect(meio.status, JSON.stringify(meio.body)).toBe(200);
      expect(meio.body.confirmed.contrast.map((c: { background: string; used_background: string; ink_ratio: number }) => [c.background, c.used_background, c.ink_ratio])).toEqual([
        ['#777777', '#ff6b6b', 4.4],
        ['#c8551a', '#ffc24b', 4.4],
      ]);
      const doLiame = { background: '#f4e9d8', band: '#ff6b6b', band_text: '#0b0d17', highlight: '#ffc24b', highlight_text: '#0b0d17' };
      expect((await lista()).colors).toEqual(doLiame);
      const meioTom = await pedir(e, [f.id]);
      expect(await montagem.vez(escopo(e))).toEqual({ id: meioTom, situacao: 'pronto' });
      expect(ultimo().colors).toEqual(doLiame);
    } finally {
      await ligarFlagDaEmpresa(api, 'plano_conteudo', e.tenantId, false);
    }
  }, 120_000);

  it('o módulo do serviço resolve as dependências (com o montador de mentira no lugar do Remotion)', async () => {
    const m = await Test.createTestingModule({ imports: [RenderModule] }).overrideProvider(MONTADOR).useValue(new MontadorDeMentira()).overrideProvider(LacoDaMontagem).useValue({}).compile();
    expect(m.get(MontagemDoVideo)).toBeInstanceOf(MontagemDoVideo);
    // As funções sem a configuração inteira da API (o serviço só tem as variáveis da fila): só o ambiente do processo.
    expect(m.get(FlagService).context({ tenantId: null }).environment).toMatch(/^(development|test|production)$/);
    await m.close();
  }, 60_000);
});
