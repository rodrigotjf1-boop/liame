import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BrandVideoSegmentsResponse } from '@liame/contracts';
import type { Database } from '@liame/database';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DATABASE } from '../../src/database/database.module.js';
import { FlagService } from '../../src/flags/flag.service.js';
import { chaveDaMiniatura, chaveDoVideo } from '../../src/fotos/conferencia.js';
import { chaveDaVersaoDoInstagram } from '../../src/fotos/versao-do-instagram.js';
import { ARMAZEM_DE_IMAGENS, type ArmazemNaMemoria, chaveDaMiniaturaDoTrecho } from '../../src/imagens/armazem.js';
import { VideoQueNaoReduz } from '../../src/video/redutor.js';
import { lerTrechosDoVideo, type Trecho } from '../../src/video/trechos.js';
import { FotosLoop } from '../../src/worker/fotos-loop.js';
import { QualidadeDasFotosService } from '../../src/worker/qualidade-das-fotos.service.js';
import {
  ESPERAS_DOS_TRECHOS_MIN,
  HORAS_DE_ESPERA_DESLIGADA_DOS_TRECHOS,
  type LerTrechos,
  TENTATIVAS_ATE_DESISTIR_DOS_TRECHOS,
  TrechosDoVideo,
  type TrechosLidos,
} from '../../src/worker/trechos-do-video.js';
import { enableMfa, ownerQuery, resetIpRateLimits, signupAndLogin, startApi, type TestApi } from '../helpers/api.js';
import { fotoGerada } from '../helpers/fotos-geradas.js';
import { ligarFlagDaEmpresa } from '../helpers/meta-de-mentira.js';
import { gerarVideo } from '../helpers/videos-gerados.js';
import { hasDb } from './env.js';

// Os trechos de cada vídeo de Fotos (PC3, parte 4; `plano-conteudo.md` §6.1 e §12.7; migration 0184), contra o Postgres,
// com o armazenamento da memória (o da API). O que se prova aqui:
//   - a vez abre com o vídeo: a capa do envio põe a do vídeo na frente (a vez da análise); o vídeo que já estava, sem a vez
//     dos trechos (o de antes desta parte), ganha a vez atrás, pela rotina da biblioteca; a foto não ganha;
//   - o caminho inteiro, com o ffmpeg de verdade num vídeo gerado: os trechos gravados, a miniatura de cada um no
//     armazenamento e a rota com o "pronto", os tempos, o som, o movimento e o endereço de cada miniatura; o vídeo apagado
//     leva as miniaturas junto (a rotina de Fotos);
//   - a fila: a falha passageira espera 10 minutos, 1 hora e 4 horas e depois falha com `nao_leu`; o arquivo que não abre
//     falha na hora; a função desligada espera 6 horas e devolve a tentativa; a vez interrompida (a reserva vencida) para
//     de voltar com `nao_deu`; o vídeo apagado e o arquivo que sumiu; e o serviço que para devolve o vídeo à fila;
//   - a rota: desligada, lendo, falhou, a foto e o que não existe (404);
//   - as regras novas das tabelas (V119).

type Empresa = { cookie: string; tenantId: string; brandId: string };
type Fila = { segments_status: string | null; segments_next_at: Date | null; segments_attempts: number; segments_reason: string | null; priority: number; status: string };

/** O leitor de mentira: devolve os trechos dados (ou falha), e conta o que leu. */
class LeitorDeMentira {
  lidos: string[] = [];
  falha: Error | null = null;
  segurar: Promise<void> | null = null;
  resposta: TrechosLidos = {
    trechos: [
      { posicao: 1, inicioMs: 0, fimMs: 2100, comeca: 'inicio', nota: null, som: 'forte', forcaDb: -8.4, movimento: 82 },
      { posicao: 2, inicioMs: 2100, fimMs: 6000, comeca: 'cena', nota: 31.5, som: 'sem_som', forcaDb: -88, movimento: 12 },
    ] satisfies Trecho[],
    temAudio: true,
    miniaturas: [new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]), null],
  };
  readonly ler: LerTrechos = async (arquivo) => {
    this.lidos.push((await readFile(arquivo)).toString('utf8'));
    if (this.segurar) await this.segurar;
    if (this.falha) throw this.falha;
    return this.resposta;
  };
}

describe.skipIf(!hasDb)('os trechos de cada vídeo de Fotos (PC3, parte 4)', () => {
  let api: TestApi;
  let database: Database;
  let armazem: ArmazemNaMemoria;
  let leitor: LeitorDeMentira;
  let trechos: TrechosDoVideo;
  let biblioteca: QualidadeDasFotosService;
  let pasta = '';

  beforeAll(async () => {
    api = await startApi();
    await resetIpRateLimits();
    database = api.app.get(DATABASE);
    armazem = api.app.get(ARMAZEM_DE_IMAGENS) as ArmazemNaMemoria;
    leitor = new LeitorDeMentira();
    trechos = new TrechosDoVideo(database, armazem, api.app.get(FlagService), leitor.ler);
    biblioteca = new QualidadeDasFotosService(database, armazem, api.app.get(FlagService));
    pasta = await mkdtemp(join(tmpdir(), 'liame-trechos-db-'));
  }, 120_000);
  beforeEach(async () => {
    await resetIpRateLimits();
    armazem.falhar = {};
    leitor.lidos = [];
    leitor.falha = null;
    leitor.segurar = null;
  });
  afterAll(async () => {
    await api?.close();
    if (pasta) await rm(pasta, { recursive: true, force: true });
  });

  async function empresa(nome: string, ligada = true): Promise<Empresa> {
    const s = await signupAndLogin(api, undefined, nome);
    await enableMfa(api, s.cookie);
    const tenantId = s.me.active_organization_id as string;
    const brandId = (await ownerQuery<{ id: string }>(`select id from liame.brand where tenant_id = $1 limit 1`, [tenantId]))[0]!.id;
    await ligarFlagDaEmpresa(api, 'fotos', tenantId, true);
    await ligarFlagDaEmpresa(api, 'videos', tenantId, true);
    if (ligada) await ligarFlagDaEmpresa(api, 'plano_conteudo', tenantId, true);
    return { cookie: s.cookie, tenantId, brandId };
  }
  /** Um vídeo pronto em Fotos (o conteúdo de teste no armazenamento, ou o vídeo gerado dado). */
  async function video(e: Empresa, bytes?: Buffer): Promise<{ id: string; chave: string }> {
    const id = randomUUID();
    const chave = chaveDoVideo(e.tenantId, e.brandId, id, 'video/mp4');
    await armazem.gravar(chave, bytes ?? Buffer.from(`video-de-teste-${id}`));
    await ownerQuery(
      `insert into liame.brand_photo (id, tenant_id, brand_id, kind, status, object_key, sha256, bytes, width, height, duration_ms, media_type, has_audio)
       values ($1, $2, $3, 'video', 'pronta', $4, null, 1000, 360, 640, 8000, 'video/mp4', true)`,
      [id, e.tenantId, e.brandId, chave],
    );
    return { id, chave };
  }
  /** A capa do envio: põe o vídeo na fila da análise, na frente (a vez do envio). */
  async function capa(e: Empresa, id: string): Promise<void> {
    const r = await api.call('PUT', `/v1/brand-photos/${id}/cover`, { cookie: e.cookie, raw: { data: await fotoGerada('claro'), type: 'image/jpeg' } });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
  }
  const fila = async (id: string) =>
    (await ownerQuery<Fila>(`select segments_status, segments_next_at, segments_attempts, segments_reason, priority, status from liame.brand_photo_analysis where photo_id = $1`, [id]))[0];
  const vez = (e: Empresa, agora = new Date()) => trechos.vez({ tenantIds: [e.tenantId] }, agora);
  const rota = async (e: Empresa, id: string) => api.call('GET', `/v1/brand-photos/${id}/segments`, { cookie: e.cookie });
  const lidos = async (e: Empresa, id: string) => {
    const r = await rota(e, id);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return BrandVideoSegmentsResponse.parse(r.body);
  };

  it('a vez abre com o vídeo: o do envio na frente; o que já estava, atrás, pela rotina da biblioteca; a foto, não', async () => {
    const e = await empresa('Chapa Trechos Vez');
    // O vídeo que já estava, analisado antes desta parte (a análise lida, sem a vez dos trechos).
    const antigo = await video(e);
    await ownerQuery(
      `insert into liame.brand_photo_analysis (photo_id, tenant_id, brand_id, status, priority, phash, phash_blocks, layout, light_mean, light_high, analyzed_at)
       values ($1, $2, $3, 'lida', 0, '0000000000000000', '{1,2,3,4,5}', $4, 50, 80, now())`,
      [antigo.id, e.tenantId, e.brandId, '0'.repeat(96)],
    );
    // O vídeo novo: a capa do envio abre a vez dos dois, na frente.
    const novo = await video(e);
    await capa(e, novo.id);
    expect(await fila(novo.id)).toMatchObject({ segments_status: 'na_fila', segments_attempts: 0, priority: 0 });
    expect((await fila(antigo.id))!.segments_status).toBeNull();
    // A rotina da biblioteca abre a vez do antigo, atrás.
    expect(await biblioteca.abrir(200, new Date(), { tenantIds: [e.tenantId] })).toBe(1);
    expect(await fila(antigo.id)).toMatchObject({ segments_status: 'na_fila', priority: 1, status: 'lida' });
    expect(await biblioteca.abrir(200, new Date(), { tenantIds: [e.tenantId] })).toBe(0);
    // A capa nova não refaz os trechos já abertos (o vídeo é o mesmo).
    const antes = (await fila(novo.id))!.segments_next_at!.getTime();
    await capa(e, novo.id);
    expect((await fila(novo.id))!.segments_next_at!.getTime()).toBe(antes);
    // A foto não ganha a vez dos trechos.
    const foto = await api.call('POST', `/v1/brand-photos?brand_id=${e.brandId}`, { cookie: e.cookie, raw: { data: await fotoGerada('escuro'), type: 'image/jpeg' } });
    expect(foto.status, JSON.stringify(foto.body)).toBe(201);
    expect((await fila(foto.body.id as string))!.segments_status).toBeNull();
    // A ordem: o do envio primeiro, mesmo aberto depois.
    const agora = new Date(Date.now() + 60_000);
    expect((await vez(e, agora))!.foto).toBe(novo.id);
    expect((await vez(e, agora))!.foto).toBe(antigo.id);
    expect(await vez(e, agora)).toBeNull();
  }, 180_000);

  it('o caminho inteiro com o ffmpeg de verdade: os trechos, a miniatura de cada um, a rota e o vídeo apagado leva tudo', async () => {
    const e = await empresa('Chapa Trechos Caminho');
    const gerado = await gerarVideo(pasta, 'caminho', [
      { imagem: 'cor', cor: '#d32f2f', segundos: 2, som: 0.9 },
      { imagem: 'cor', cor: '#1565c0', segundos: 2, som: 0.05 },
      { imagem: 'cor', cor: '#f9a825', segundos: 2, som: 0 },
    ]);
    const v = await video(e, await readFile(gerado));
    await capa(e, v.id);
    expect((await lidos(e, v.id)).status).toBe('lendo');
    const deVerdade = new TrechosDoVideo(database, armazem, api.app.get(FlagService), (arquivo) => lerTrechosDoVideo(arquivo));
    const r = await deVerdade.vez({ tenantIds: [e.tenantId] }, new Date(Date.now() + 1000));
    expect(r).toMatchObject({ foto: v.id, situacao: 'lidos', trechos: 3 });
    expect(await fila(v.id)).toMatchObject({ segments_status: 'lidos', segments_next_at: null, segments_reason: null });
    const t = await lidos(e, v.id);
    expect(t).toMatchObject({ photo_id: v.id, status: 'pronto', reason: null, has_audio: true, scene_cuts: 2 });
    expect(t.took_ms).toBeGreaterThan(0);
    expect(t.items.map((x) => [x.position, x.starts_by, x.sound, x.motion])).toEqual([
      [1, 'inicio', 'forte', 0],
      [2, 'cena', 'medio', 0],
      [3, 'cena', 'sem_som', 0],
    ]);
    expect(Math.abs(t.items[1]!.start_ms - 2000)).toBeLessThanOrEqual(200);
    expect(t.items[2]!.end_ms).toBe(6000);
    expect(t.items[0]!.cut_score).toBeNull();
    expect(t.items[1]!.cut_score).toBeGreaterThan(10);
    expect(t.items[0]!.loudness_db).toBeCloseTo(-3.9, 0);
    for (const [i, x] of t.items.entries()) {
      expect(x.thumbnail_url).toContain(chaveDaMiniaturaDoTrecho(v.chave, i + 1));
      expect(armazem.objetos.get(chaveDaMiniaturaDoTrecho(v.chave, i + 1))!.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
    }
    // A cópia para o Instagram e a capa também saem; e a miniatura que uma vez interrompida deixou (a 9).
    await armazem.gravar(chaveDaVersaoDoInstagram(v.chave), Buffer.from('copia'));
    await armazem.gravar(chaveDaMiniaturaDoTrecho(v.chave, 9), Buffer.from('sobra'));
    const apagar = await api.call('DELETE', `/v1/brand-photos/${v.id}`, { cookie: e.cookie });
    expect(apagar.status, JSON.stringify(apagar.body)).toBe(204);
    expect(await new FotosLoop(database, armazem).executarLote(20, { tenantIds: [e.tenantId] })).toEqual([v.id]);
    expect([...armazem.objetos.keys()].filter((k) => k.includes(v.id))).toEqual([]);
    expect(await ownerQuery(`select 1 from liame.brand_photo_segment where photo_id = $1`, [v.id])).toEqual([]);
    expect(armazem.objetos.has(chaveDaMiniatura(v.chave))).toBe(false);
  }, 180_000);

  it('a fila: a falha passageira espera e depois falha; o que não abre falha na hora; desligada espera e devolve a tentativa', async () => {
    const e = await empresa('Chapa Trechos Fila');
    const v = await video(e);
    await capa(e, v.id);
    const inicio = new Date(Date.now() + 1000);
    // Desligada: espera 6 horas, sem ler, e a tentativa volta.
    await ligarFlagDaEmpresa(api, 'plano_conteudo', e.tenantId, false);
    expect(await vez(e, inicio)).toMatchObject({ situacao: 'desligado' });
    expect(leitor.lidos).toEqual([]);
    const desligada = (await fila(v.id))!;
    expect([desligada.segments_status, desligada.segments_attempts]).toEqual(['na_fila', 0]);
    expect(desligada.segments_next_at!.getTime()).toBe(inicio.getTime() + HORAS_DE_ESPERA_DESLIGADA_DOS_TRECHOS * 3_600_000);
    expect((await lidos(e, v.id)).status).toBe('desligada');
    await ligarFlagDaEmpresa(api, 'plano_conteudo', e.tenantId, true);

    // A falha passageira: 10 minutos, 1 hora e 4 horas, com o motivo; a rota segue "lendo"; na 4ª, falhou.
    leitor.falha = new Error('o ffmpeg caiu (de mentira)');
    let agora = new Date(inicio.getTime() + HORAS_DE_ESPERA_DESLIGADA_DOS_TRECHOS * 3_600_000);
    for (const minutos of ESPERAS_DOS_TRECHOS_MIN) {
      expect(await vez(e, agora)).toMatchObject({ situacao: 'esperando', motivo: 'nao_leu' });
      const f = (await fila(v.id))!;
      expect([f.segments_status, f.segments_reason]).toEqual(['na_fila', 'nao_leu']);
      expect(f.segments_next_at!.getTime()).toBe(agora.getTime() + minutos * 60_000);
      expect((await lidos(e, v.id)).status).toBe('lendo');
      agora = new Date(agora.getTime() + minutos * 60_000);
    }
    expect(await vez(e, agora)).toMatchObject({ situacao: 'falhou', motivo: 'nao_leu' });
    expect(await fila(v.id)).toMatchObject({ segments_status: 'falhou', segments_next_at: null, segments_reason: 'nao_leu' });
    expect(await lidos(e, v.id)).toMatchObject({ status: 'falhou', reason: 'nao_leu', items: [] });
    expect(await vez(e, new Date(agora.getTime() + 86_400_000))).toBeNull();
    expect(leitor.lidos).toHaveLength(ESPERAS_DOS_TRECHOS_MIN.length + 1);

    // O arquivo que o ffmpeg não abre: falhou na hora, sem esperar.
    const w = await video(e);
    await capa(e, w.id);
    leitor.falha = new VideoQueNaoReduz('o ffprobe não achou a imagem do vídeo');
    expect(await vez(e, new Date(Date.now() + 1000))).toMatchObject({ foto: w.id, situacao: 'falhou', motivo: 'nao_abre' });
    expect(await lidos(e, w.id)).toMatchObject({ status: 'falhou', reason: 'nao_abre' });

    // O arquivo que sumiu do armazenamento: falhou com `sem_arquivo`, sem chamar o ffmpeg.
    leitor.falha = null;
    const x = await video(e);
    await capa(e, x.id);
    await armazem.apagar([x.chave]);
    leitor.lidos = [];
    expect(await vez(e, new Date(Date.now() + 1000))).toMatchObject({ foto: x.id, situacao: 'falhou', motivo: 'sem_arquivo' });
    expect(leitor.lidos).toEqual([]);
  }, 180_000);

  it('a vez interrompida (a reserva vencida, sem marcar) para de voltar com `nao_deu`; o serviço que para devolve o vídeo', async () => {
    const e = await empresa('Chapa Trechos Parada');
    const v = await video(e);
    await capa(e, v.id);
    // O serviço vai parar no meio da leitura: o vídeo volta à fila agora, sem contar a tentativa.
    let soltar!: () => void;
    leitor.segurar = new Promise<void>((r) => {
      soltar = r;
    });
    const andamento = vez(e, new Date(Date.now() + 1000));
    while (!leitor.lidos.length) await new Promise((r) => setTimeout(r, 20));
    expect((await fila(v.id))!.segments_attempts).toBe(1);
    expect(await trechos.devolverAtual()).toBe(v.id);
    expect((await fila(v.id))!.segments_attempts).toBe(0);
    soltar();
    // A vez desta reserva não termina mais (o vídeo foi devolvido): os trechos não são gravados por ela.
    expect(await andamento).toMatchObject({ situacao: 'devolvido' });
    expect((await fila(v.id))!.segments_status).toBe('na_fila');

    // A reserva que vence sem marcar (o serviço caiu) conta a tentativa a cada volta; depois de 7, `nao_deu`.
    leitor.segurar = null;
    await ownerQuery(`update liame.brand_photo_analysis set segments_attempts = $2, segments_next_at = now() - interval '1 minute' where photo_id = $1`, [
      v.id,
      TENTATIVAS_ATE_DESISTIR_DOS_TRECHOS,
    ]);
    leitor.lidos = [];
    expect(await vez(e)).toMatchObject({ foto: v.id, situacao: 'falhou', motivo: 'nao_deu' });
    expect(leitor.lidos).toEqual([]);
    expect(await fila(v.id)).toMatchObject({ segments_status: 'falhou', segments_reason: 'nao_deu', segments_next_at: null });
    // Uma tentativa a menos ainda lê.
    const w = await video(e);
    await capa(e, w.id);
    await ownerQuery(`update liame.brand_photo_analysis set segments_attempts = $2, segments_next_at = now() - interval '1 minute' where photo_id = $1`, [
      w.id,
      TENTATIVAS_ATE_DESISTIR_DOS_TRECHOS - 1,
    ]);
    expect(await vez(e)).toMatchObject({ foto: w.id, situacao: 'lidos', trechos: 2 });
  }, 180_000);

  it('a rota: o vídeo de mentira lido (a miniatura que faltou fica nula), o apagado no meio, a foto e o que não existe', async () => {
    const e = await empresa('Chapa Trechos Rota');
    const v = await video(e);
    await capa(e, v.id);
    expect(await vez(e, new Date(Date.now() + 1000))).toMatchObject({ situacao: 'lidos', trechos: 2 });
    const t = await lidos(e, v.id);
    expect(t).toMatchObject({ status: 'pronto', has_audio: true, scene_cuts: 1 });
    expect(t.items.map((x) => [x.start_ms, x.end_ms, x.starts_by, x.cut_score, x.sound, x.loudness_db, x.motion, x.thumbnail_url === null])).toEqual([
      [0, 2100, 'inicio', null, 'forte', -8.4, 82, false],
      [2100, 6000, 'cena', 31.5, 'sem_som', -88, 12, true],
    ]);
    expect(armazem.objetos.has(chaveDaMiniaturaDoTrecho(v.chave, 2))).toBe(false);
    // O vídeo apagado enquanto era lido: nada é gravado, e a miniatura desta vez sai.
    const w = await video(e);
    await capa(e, w.id);
    let soltar!: () => void;
    leitor.segurar = new Promise<void>((r) => {
      soltar = r;
    });
    // A leitura DESTE vídeo (a do `v` já está na lista): esperar só "não vazia" deixava o DELETE correr contra a vez (ERR-285).
    const lidosAntes = leitor.lidos.length;
    const andamento = vez(e, new Date(Date.now() + 1000));
    while (leitor.lidos.length === lidosAntes) await new Promise((r) => setTimeout(r, 20));
    expect((await api.call('DELETE', `/v1/brand-photos/${w.id}`, { cookie: e.cookie })).status).toBe(204);
    soltar();
    expect(await andamento).toMatchObject({ foto: w.id, situacao: 'devolvido' });
    expect(armazem.objetos.has(chaveDaMiniaturaDoTrecho(w.chave, 1))).toBe(false);
    expect(await ownerQuery(`select 1 from liame.brand_photo_segment where photo_id = $1`, [w.id])).toEqual([]);
    // A foto não tem trechos; o que não existe, 404; o vídeo apagado também.
    const foto = await api.call('POST', `/v1/brand-photos?brand_id=${e.brandId}`, { cookie: e.cookie, raw: { data: await fotoGerada('claro'), type: 'image/jpeg' } });
    for (const id of [foto.body.id as string, randomUUID(), w.id]) {
      const r = await rota(e, id);
      expect([r.status, r.body.code]).toEqual([404, 'foto-nao-encontrada']);
    }
    // De outra empresa: 404 (a RLS).
    const outra = await empresa('Chapa Trechos Outra');
    expect((await rota(outra, v.id)).status).toBe(404);
  }, 180_000);

  it('as regras novas das tabelas (V119)', async () => {
    const e = await empresa('Chapa Trechos Regras');
    const v = await video(e);
    const restricao = async (comando: string, params: unknown[]) => {
      try {
        await ownerQuery(comando, params);
        return null;
      } catch (err) {
        return (err as { constraint?: string }).constraint ?? 'outro';
      }
    };
    const analise = (campos: string, valores: string) =>
      restricao(`insert into liame.brand_photo_analysis (photo_id, tenant_id, brand_id, status, ${campos}) values ($1, $2, $3, 'sem_capa', ${valores})`, [v.id, e.tenantId, e.brandId]);
    expect(await analise('segments_status', `'outra'`)).toBe('brand_photo_analysis_trechos');
    expect(await analise('segments_status', `'na_fila'`)).toBe('brand_photo_analysis_trechos_fila');
    expect(await analise('segments_status, segments_next_at', `'lidos', now()`)).toBe('brand_photo_analysis_trechos_fila');
    // O nulo da situação também não leva a próxima volta.
    expect(await analise('segments_next_at', `now()`)).toBe('brand_photo_analysis_trechos_fila');
    expect(await analise('segments_status, segments_reason', `'falhou', 'Com Espaço'`)).toBe('brand_photo_analysis_trechos_motivo');
    expect(await analise('segments_status', `'falhou'`)).toBe('brand_photo_analysis_trechos_falhou');
    expect(await analise('segments_status, segments_audio', `'lidos', true`)).toBe('brand_photo_analysis_trechos_lidos');
    expect(await analise('segments_status, segments_at', `'lidos', now()`)).toBe('brand_photo_analysis_trechos_lidos');
    expect(await analise('segments_attempts', `2000`)).toBe('brand_photo_analysis_trechos_numeros');
    expect(await analise('segments_took_ms', `-1`)).toBe('brand_photo_analysis_trechos_numeros');
    // O que passa: a lida com a hora e o som; a que falhou com o motivo; a na fila com a volta.
    expect(await analise('segments_status, segments_at, segments_audio', `'lidos', now(), false`)).toBeNull();
    await ownerQuery(`delete from liame.brand_photo_analysis where photo_id = $1`, [v.id]);

    const trecho = (valores: Record<string, string>) => {
      const c = { position: '1', start_ms: '0', end_ms: '2000', starts_by: `'inicio'`, cut_score: 'null', sound: `'forte'`, loudness_db: '-10', motion: '50', ...valores };
      return restricao(`insert into liame.brand_photo_segment (photo_id, tenant_id, brand_id, ${Object.keys(c).join(', ')}) values ($1, $2, $3, ${Object.values(c).join(', ')})`, [
        v.id,
        e.tenantId,
        e.brandId,
      ]);
    };
    expect(await trecho({ position: '0' })).toBe('brand_photo_segment_posicao');
    expect(await trecho({ position: '101' })).toBe('brand_photo_segment_posicao');
    expect(await trecho({ end_ms: '0' })).toBe('brand_photo_segment_tempos');
    expect(await trecho({ end_ms: '900001' })).toBe('brand_photo_segment_tempos');
    expect(await trecho({ starts_by: `'outro'` })).toBe('brand_photo_segment_comeco');
    expect(await trecho({ cut_score: '12' })).toBe('brand_photo_segment_primeiro');
    expect(await trecho({ starts_by: `'cena'`, start_ms: '1000', cut_score: 'null' })).toBe('brand_photo_segment_primeiro');
    expect(await trecho({ starts_by: `'cena'`, cut_score: '12' })).toBe('brand_photo_segment_primeiro');
    expect(await trecho({ starts_by: `'cena'`, start_ms: '1000', cut_score: '101' })).toBe('brand_photo_segment_nota');
    expect(await trecho({ sound: `'alto'` })).toBe('brand_photo_segment_som');
    expect(await trecho({ loudness_db: '3' })).toBe('brand_photo_segment_forca');
    expect(await trecho({ motion: '101' })).toBe('brand_photo_segment_movimento');
    // O que passa: o primeiro sem nota e sem a força (sem a faixa de som); o seguinte com a nota.
    expect(await trecho({ loudness_db: 'null', sound: `'sem_som'` })).toBeNull();
    expect(await trecho({ position: '2', starts_by: `'tamanho'`, start_ms: '2000', end_ms: '12000', cut_score: '0' })).toBeNull();
  }, 120_000);
});
