import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { ContentInstagramXrayImagesResponse } from '@liame/contracts';
import { type Database, runMigrations } from '@liame/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FalhaDaImagem } from '../../src/conteudo/leitura-da-imagem.js';
import { DATABASE } from '../../src/database/database.module.js';
import { FlagService } from '../../src/flags/flag.service.js';
import { ImagensDoRaioXService } from '../../src/worker/imagens-do-raio-x.service.js';
import { enableMfa, ownerQuery, resetIpRateLimits, signupAndLogin, startApi, type TestApi } from '../helpers/api.js';
import { arte, leitorDeMentira, type ModeloDeArte } from '../helpers/artes-de-mentira.js';
import { ligarFlagDaEmpresa } from '../helpers/meta-de-mentira.js';
import { hasDb, OWNER_URL } from './env.js';

// Plano de conteúdo, PC2, parte 1 (o raio-x das imagens; seção 5.2 e 5.4; D-PC-7 e D-PC-32; migration 0178), contra
// Postgres e sem a Meta: o download é de mentira (as artes geradas pelo sharp, sem nada do Instagram) e a leitura de
// texto também (as caixas do texto de cada modelo). O que se prova aqui:
//   - com a função `plano_conteudo` desligada, a vez não abre e a rota diz o motivo;
//   - ligada, cada publicação ganha a vez uma vez só (abrir de novo não abre nada) e a rota diz "na fila";
//   - o lote lê cada imagem uma vez (o download uma vez por publicação), guarda só o resultado e a medida (o tempo, a
//     memória e o tamanho), e a rota dá a paleta, os modelos, o texto na arte e a identidade proposta;
//   - a mídia que mudou (outro caminho) volta para a fila; a assinatura que mudou, não;
//   - o teto: o arquivo grande demais, a leitura que passou do tempo, a imagem que não abre, o endereço que não é da
//     Meta (sem pedido nenhum) e a publicação sem miniatura saem com o motivo, sem segurar as outras do lote;
//   - a falha passageira tenta de novo mais tarde e, na quinta, sai com o motivo;
//   - a função desligada depois de abrir: a imagem espera 6 horas, sem ler;
//   - a leitura sai com a publicação (a chave estrangeira); e as regras novas da tabela (V119).

const META = 'https://scontent-gru2-1.cdninstagram.com';
const url = (caminho: string, assinatura = 'oh=00_A&oe=6750') => `${META}/v/t51.29350-15/${caminho}.jpg?${assinatura}`;
const HORA_MS = 3_600_000;

type Linha = {
  media_id: string;
  status: string;
  reason: string | null;
  next_at: Date | null;
  attempts: number;
  source: string;
  phash: string | null;
  has_price: boolean | null;
  text_grid: string | null;
  took_ms: number | null;
  ocr_ms: number | null;
  rss_mb: number | null;
  bytes: number | null;
  width: number | null;
};

describe.skipIf(!hasDb)('o raio-x das imagens: a rotina e a rota (PC2, parte 1)', () => {
  let api: TestApi;
  let database: Database;
  let servico: ImagensDoRaioXService;
  let cookie: string;
  let tenantId: string;
  let brandId: string;
  const contaIg = randomUUID();
  const scope = () => ({ tenantIds: [tenantId] });
  // O download de mentira: o caminho diz o modelo e a variação; anota o modelo para a leitura de texto de mentira.
  let atual: ModeloDeArte = 'foto';
  const baixados: string[] = [];
  const falhasDoDownload = new Map<string, () => Error>();
  const artes = new Map<string, Buffer>();
  const baixar = async (endereco: string): Promise<Buffer> => {
    const caminho = new URL(endereco).pathname;
    baixados.push(caminho);
    const falha = falhasDoDownload.get(caminho);
    if (falha) throw falha();
    const [modelo, variacao] = caminho.split('/').at(-1)!.replace('.jpg', '').split('-') as [ModeloDeArte, string];
    atual = modelo;
    if (modelo === ('quebrada' as ModeloDeArte)) return Buffer.from([0xff, 0xd8, 0xff, 0x00, 0x01, 0x02]);
    const chave = `${modelo}-${variacao}`;
    if (!artes.has(chave)) artes.set(chave, await arte(modelo, Number(variacao)));
    return artes.get(chave)!;
  };
  let leitor = leitorDeMentira(() => atual);
  const rota = async () => {
    const r = await api.call('GET', `/v1/content/instagram-xray/images?brand_id=${brandId}`, { cookie });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(ContentInstagramXrayImagesResponse.safeParse(r.body).success, JSON.stringify(r.body)).toBe(true);
    return r.body as ContentInstagramXrayImagesResponse;
  };
  const linhas = () =>
    ownerQuery<Linha>(
      `select media_id, status, reason, next_at, attempts, source, phash, has_price, text_grid, took_ms, ocr_ms, rss_mb, bytes, width
         from liame.instagram_media_image where tenant_id = $1 order by media_id collate "C"`,
      [tenantId],
    );
  const publicar = (id: string, endereco: string | null, alcance: number | null, dias: number) =>
    ownerQuery(
      `insert into liame.instagram_media (connected_account_id, tenant_id, brand_id, media_id, kind, caption, permalink, thumbnail_url, published_at, reach, metrics_read_at)
       values ($1, $2, $3, $4, 'foto', '', $5, $6, now() - make_interval(days => $7), $8::bigint, case when $8::bigint is null then null else now() end)`,
      [contaIg, tenantId, brandId, id, `https://www.instagram.com/p/${id}/`, endereco, dias, alcance],
    );

  beforeAll(async () => {
    await runMigrations({ connectionString: OWNER_URL, dir: resolve(process.cwd(), '../../packages/database/migrations') });
    api = await startApi();
    await resetIpRateLimits();
    database = api.app.get(DATABASE);
    servico = new ImagensDoRaioXService(database, api.app.get(FlagService));
    servico.dependencias = { ...servico.dependencias, baixar, leitor: () => leitor, memoriaMb: () => 123 };
    const s = await signupAndLogin(api, undefined, 'Raio-x das imagens');
    cookie = s.cookie;
    await enableMfa(api, cookie);
    tenantId = s.me.active_organization_id as string;
    brandId = (await ownerQuery<{ id: string }>(`select id from liame.brand where tenant_id = $1 limit 1`, [tenantId]))[0]!.id;
    await ownerQuery(
      `insert into liame.connected_account (id, tenant_id, brand_id, provider, external_id, name, currency, timezone) values ($1, $2, $3, 'instagram', $4, '@misterburgers', 'BRL', 'America/Sao_Paulo')`,
      [contaIg, tenantId, brandId, `ig-${randomUUID().slice(0, 8)}`],
    );
    // Três modelos de arte, três posts cada, com o alcance da conta.
    let dia = 1;
    for (const m of ['faixa', 'foto', 'cartaz'] as const) {
      for (let v = 0; v < 3; v++) await publicar(`${m}${v}`, url(`${m}-${v}`), 400 + dia * 10, dia++);
    }
  }, 120_000);

  afterAll(async () => {
    await ligarFlagDaEmpresa(api, 'plano_conteudo', tenantId, false);
    await api?.close();
  });

  it('desligada: a vez não abre, e a rota diz o motivo; a marca de fora é 404', async () => {
    expect(await servico.abrir(200, new Date(), scope())).toBe(0);
    expect(await linhas()).toEqual([]);
    expect(await rota()).toMatchObject({ availability: { status: 'desligado_pela_liame' }, reading: null, images: null });
    expect((await api.call('GET', `/v1/content/instagram-xray/images?brand_id=${randomUUID()}`, { cookie })).status).toBe(404);
  });

  it('ligada: cada publicação ganha a vez uma vez só; a rota diz "na fila"', async () => {
    await ligarFlagDaEmpresa(api, 'plano_conteudo', tenantId, true);
    const agora = new Date();
    expect(await servico.abrir(200, agora, scope())).toBe(9);
    expect(await servico.abrir(200, agora, scope())).toBe(0);
    const l = await linhas();
    expect(l).toHaveLength(9);
    expect(l.every((x) => x.status === 'na_fila' && x.attempts === 0)).toBe(true);
    // A mídia é o caminho no endereço da Meta, sem o servidor e sem a assinatura.
    expect(l.find((x) => x.media_id === 'faixa0')!.source).toBe('/v/t51.29350-15/faixa-0.jpg');
    expect(await rota()).toMatchObject({ availability: { status: 'disponivel' }, reading: { situation: 'na_fila', posts: 9, read: 0, waiting: 9 }, images: null });
  });

  it('o lote lê cada imagem uma vez e guarda só o resultado e a medida; a rota dá a paleta, os modelos, o texto na arte e a identidade', async () => {
    const agora = new Date();
    const primeiro = await servico.executarLote(5, scope(), agora);
    expect(primeiro.map((v) => v.situacao)).toEqual(['lido', 'lido', 'lido', 'lido', 'lido']);
    expect((await rota()).reading).toMatchObject({ situation: 'lendo', read: 5, waiting: 4 });
    // O lote fecha o leitor de texto no fim.
    expect(leitor.encerrado).toBe(1);
    await servico.executarLote(5, scope(), agora);
    expect(await servico.executarLote(5, scope(), agora)).toEqual([]);
    expect(baixados).toHaveLength(9);
    expect(new Set(baixados).size).toBe(9);
    const l = await linhas();
    expect(l.every((x) => x.status === 'lido' && x.next_at === null && x.reason === null)).toBe(true);
    expect(l.every((x) => x.took_ms !== null && x.ocr_ms !== null && x.rss_mb === 123 && (x.bytes ?? 0) > 0 && x.width === 480)).toBe(true);
    expect(l.filter((x) => x.has_price).map((x) => x.media_id)).toEqual(['faixa0', 'faixa1', 'faixa2']);

    const r = await rota();
    expect(r.reading).toMatchObject({ situation: 'pronta', posts: 9, read: 9, failed: 0, waiting: 0, memory_mb_max: 123 });
    expect(r.reading!.read_at).not.toBeNull();
    const x = r.images!;
    expect(x.posts).toBe(9);
    expect(x.palette[0]).toMatchObject({ name: 'preto' });
    expect(x.palette.map((c) => c.name)).toEqual(expect.arrayContaining(['creme', 'vermelho']));
    const modelos = x.templates.filter((t) => t.kind === 'modelo');
    expect(modelos.map((t) => t.posts)).toEqual([3, 3, 3]);
    expect(modelos.map((t) => t.text_place).sort()).toEqual(['espalhado', 'sem_texto', 'so_texto']);
    expect(modelos.find((t) => t.text_place === 'espalhado')).toMatchObject({ with_price: 3, media_ids: ['faixa0', 'faixa1', 'faixa2'], note: expect.stringContaining('3 dos 3 com o preço escrito na arte.') });
    expect(x.text_in_art).toMatchObject({ with_text: 6, over_third: 3, with_price: 3 });
    expect(x.text_in_art.reach_median_account).toBe(450);
    expect(x.identity).toMatchObject({ status: 'proposta', roles: { background: { name: 'preto' }, band: { name: 'vermelho' } } });
    expect(x.identity!.contrast).toHaveLength(2);
  });

  it('a mídia que mudou volta para a fila, sem o resultado de antes; a assinatura que mudou, não', async () => {
    await ownerQuery(`update liame.instagram_media set thumbnail_url = $1 where connected_account_id = $2 and media_id = 'foto0'`, [url('foto-0', 'oh=00_B&oe=6799'), contaIg]);
    expect(await servico.abrir(200, new Date(), scope())).toBe(0);
    await ownerQuery(`update liame.instagram_media set thumbnail_url = $1 where connected_account_id = $2 and media_id = 'foto0'`, [url('foto-1'), contaIg]);
    const agora = new Date();
    expect(await servico.abrir(200, agora, scope())).toBe(1);
    const mudou = (await linhas()).find((x) => x.media_id === 'foto0')!;
    expect(mudou).toMatchObject({ status: 'na_fila', phash: null, has_price: null, took_ms: null, source: '/v/t51.29350-15/foto-1.jpg' });
    expect((await rota()).reading).toMatchObject({ situation: 'lendo', read: 8, waiting: 1 });
    // A identidade só sai com a leitura pronta (P48, estado 7); o resto sai com o que já foi lido.
    expect((await rota()).images).toMatchObject({ posts: 8, identity: null });
    expect((await servico.executarLote(5, scope(), agora)).map((v) => [v.media, v.situacao])).toEqual([['foto0', 'lido']]);
    expect(baixados.at(-1)).toBe('/v/t51.29350-15/foto-1.jpg');
  });

  it('o teto e o que não dá para ler saem com o motivo, sem segurar as outras do lote; o endereço fora da Meta, sem pedido nenhum', async () => {
    await publicar('grande', url('grande-0'), 300, 20);
    await publicar('lenta', url('lenta-0'), 300, 21);
    await publicar('quebrada', url('quebrada-0'), 300, 22);
    await publicar('fora', 'https://exemplo.com.br/foto.jpg', 300, 23);
    await publicar('sem-miniatura', null, 300, 24);
    await publicar('boa', url('foto-2'), 300, 25);
    falhasDoDownload.set('/v/t51.29350-15/grande-0.jpg', () => new FalhaDaImagem('grande_demais', true, 'o arquivo passou do teto'));
    // A "lenta" é uma arte de verdade, e a leitura de texto passa do prazo.
    artes.set('lenta-0', await arte('foto', 0));
    const lerDeVerdade = leitor.ler.bind(leitor);
    leitor.ler = async (imagem: Buffer) => {
      if (baixados.at(-1) === '/v/t51.29350-15/lenta-0.jpg') throw new FalhaDaImagem('tempo_esgotado', true, 'a leitura de texto passou de 20000 ms');
      return lerDeVerdade(imagem);
    };
    const agora = new Date();
    expect(await servico.abrir(200, agora, scope())).toBe(6);
    const antes = baixados.length;
    const vezes = await servico.executarLote(10, scope(), agora);
    const porMidia = Object.fromEntries(vezes.map((v) => [v.media, [v.situacao, v.motivo ?? null]]));
    expect(porMidia).toEqual({
      grande: ['falhou', 'grande_demais'],
      lenta: ['falhou', 'tempo_esgotado'],
      quebrada: ['falhou', 'nao_abre'],
      fora: ['falhou', 'fora_da_meta'],
      'sem-miniatura': ['falhou', 'sem_miniatura'],
      boa: ['lido', null],
    });
    // O endereço fora da Meta e a publicação sem miniatura: nenhum download.
    expect(baixados.slice(antes).sort()).toEqual(['/v/t51.29350-15/foto-2.jpg', '/v/t51.29350-15/grande-0.jpg', '/v/t51.29350-15/lenta-0.jpg', '/v/t51.29350-15/quebrada-0.jpg']);
    const l = await linhas();
    const lenta = l.find((x) => x.media_id === 'lenta')!;
    expect(lenta).toMatchObject({ status: 'falhou', reason: 'tempo_esgotado', next_at: null, rss_mb: 123 });
    expect(lenta.took_ms).not.toBeNull();
    // Nenhuma das que falharam volta sozinha (só se a mídia mudar).
    expect(await servico.executarLote(10, scope(), new Date(agora.getTime() + 48 * HORA_MS))).toEqual([]);
    const r = await rota();
    expect(r.reading).toMatchObject({ situation: 'pronta', posts: 15, read: 10, failed: 5, waiting: 0 });
    expect(r.reading!.failures).toEqual(
      expect.arrayContaining([
        { reason: 'grande_demais', posts: 1 },
        { reason: 'tempo_esgotado', posts: 1 },
        { reason: 'nao_abre', posts: 1 },
        { reason: 'fora_da_meta', posts: 1 },
        { reason: 'sem_miniatura', posts: 1 },
      ]),
    );
    leitor = leitorDeMentira(() => atual);
  });

  it('a falha passageira tenta de novo mais tarde (1, 3, 6 e 12 horas) e, na quinta, sai com o motivo', async () => {
    await publicar('instavel', url('instavel-0'), 300, 26);
    falhasDoDownload.set('/v/t51.29350-15/instavel-0.jpg', () => new FalhaDaImagem('nao_baixou', false, 'a Meta respondeu 503'));
    let agora = new Date();
    expect(await servico.abrir(200, agora, scope())).toBe(1);
    const esperas: number[] = [];
    for (let i = 0; i < 4; i++) {
      const [v] = await servico.executarLote(5, scope(), agora);
      expect(v).toMatchObject({ media: 'instavel', situacao: 'esperando', motivo: 'nao_baixou' });
      const linha = (await linhas()).find((x) => x.media_id === 'instavel')!;
      expect(linha).toMatchObject({ status: 'na_fila', reason: 'nao_baixou', attempts: i + 1 });
      esperas.push(Math.round((new Date(linha.next_at!).getTime() - agora.getTime()) / HORA_MS));
      agora = new Date(linha.next_at!);
    }
    expect(esperas).toEqual([1, 3, 6, 12]);
    const [ultima] = await servico.executarLote(5, scope(), agora);
    expect(ultima).toMatchObject({ situacao: 'falhou', motivo: 'nao_baixou' });
    expect((await linhas()).find((x) => x.media_id === 'instavel')).toMatchObject({ status: 'falhou', reason: 'nao_baixou', attempts: 5, next_at: null });
  });

  it('a função desligada depois de abrir: a imagem espera 6 horas, sem ler', async () => {
    await publicar('depois', url('foto-0'), 300, 27);
    const agora = new Date();
    expect(await servico.abrir(200, agora, scope())).toBe(1);
    await ligarFlagDaEmpresa(api, 'plano_conteudo', tenantId, false);
    const antes = baixados.length;
    expect((await servico.executarLote(5, scope(), agora)).map((v) => v.situacao)).toEqual(['desligado']);
    expect(baixados.length).toBe(antes);
    const linha = (await linhas()).find((x) => x.media_id === 'depois')!;
    expect(linha.status).toBe('na_fila');
    expect(Math.round((new Date(linha.next_at!).getTime() - agora.getTime()) / HORA_MS)).toBe(6);
    await ligarFlagDaEmpresa(api, 'plano_conteudo', tenantId, true);
    expect((await servico.executarLote(5, scope(), new Date(agora.getTime() + 7 * HORA_MS))).map((v) => v.situacao)).toEqual(['lido']);
  });

  it('a leitura sai com a publicação (a leitura do Instagram tira o que saiu da conta)', async () => {
    await ownerQuery(`delete from liame.instagram_media where connected_account_id = $1 and media_id = 'depois'`, [contaIg]);
    expect((await linhas()).some((x) => x.media_id === 'depois')).toBe(false);
  });

  it('duas contas do Instagram na marca: a tela pede uma só', async () => {
    const outra = randomUUID();
    await ownerQuery(
      `insert into liame.connected_account (id, tenant_id, brand_id, provider, external_id, name, currency, timezone) values ($1, $2, $3, 'instagram', $4, '@outra', 'BRL', 'America/Sao_Paulo')`,
      [outra, tenantId, brandId, `ig-${randomUUID().slice(0, 8)}`],
    );
    expect(await rota()).toMatchObject({ availability: { status: 'duas_contas' }, reading: null, images: null });
    await ownerQuery(`delete from liame.connected_account where id = $1`, [outra]);
  });

  it('as regras novas da tabela (V119)', async () => {
    await publicar('regra', url('regra-0'), null, 30);
    const certo: Record<string, string> = {
      source: "''",
      status: "'na_fila'",
      reason: 'null',
      next_at: 'now()',
      attempts: '0',
      colors: 'null',
      phash: 'null',
      layout: 'null',
      text_grid: 'null',
      text_pct: 'null',
      text_lines: 'null',
      has_price: 'null',
      width: 'null',
      took_ms: 'null',
      read_at: 'null',
    };
    const lido: Record<string, string> = {
      status: "'lido'",
      next_at: 'null',
      colors: `'[{"hex": "#1c1a17", "weight": 1}]'::jsonb`,
      phash: `'${'0'.repeat(16)}'`,
      layout: `'${'0'.repeat(96)}'`,
      text_grid: `'${'0'.repeat(36)}'`,
      text_pct: '0',
      text_lines: '0',
      has_price: 'false',
      read_at: 'now()',
    };
    const inserir = (o: Record<string, string>, media = 'regra') => {
      const v = { ...certo, ...o };
      const colunas = Object.keys(v);
      return ownerQuery(
        `insert into liame.instagram_media_image (connected_account_id, media_id, tenant_id, brand_id, ${colunas.join(', ')})
         values ($1, $2, $3, $4, ${colunas.map((k) => v[k]).join(', ')})`,
        [contaIg, media, tenantId, brandId],
      );
    };
    const recusa = async (o: Record<string, string>, regra: string) => {
      await expect(inserir(o), regra).rejects.toMatchObject({ code: '23514', constraint: regra });
    };
    await expect(inserir({}, 'nao-existe')).rejects.toMatchObject({ code: '23503', constraint: 'instagram_media_image_publicacao' });
    await recusa({ source: `'${'a'.repeat(2001)}'` }, 'instagram_media_image_origem');
    await recusa({ status: "'lendo'", next_at: 'null' }, 'instagram_media_image_situacao');
    await recusa({ reason: "'Sem Miniatura'" }, 'instagram_media_image_motivo');
    await recusa({ next_at: 'null' }, 'instagram_media_image_fila');
    await recusa({ ...lido, read_at: 'null' }, 'instagram_media_image_lido');
    await recusa({ ...lido, reason: "'nao_abre'" }, 'instagram_media_image_lido');
    await recusa({ status: "'falhou'", next_at: 'null' }, 'instagram_media_image_falhou');
    await recusa({ phash: `'${'0'.repeat(16)}'` }, 'instagram_media_image_resultado');
    await recusa({ ...lido, colors: "'{}'::jsonb" }, 'instagram_media_image_cores');
    await recusa({ ...lido, colors: "'[]'::jsonb" }, 'instagram_media_image_cores');
    await recusa({ ...lido, phash: "'xyz'" }, 'instagram_media_image_phash');
    await recusa({ ...lido, layout: "'ab'" }, 'instagram_media_image_mapa');
    await recusa({ ...lido, text_grid: `'${'2'.repeat(36)}'` }, 'instagram_media_image_grade');
    await recusa({ ...lido, text_pct: '100.1' }, 'instagram_media_image_texto');
    await recusa({ ...lido, text_lines: '-1' }, 'instagram_media_image_texto');
    await recusa({ width: '0' }, 'instagram_media_image_medidas');
    await recusa({ took_ms: '-1' }, 'instagram_media_image_medidas');
    await recusa({ attempts: '-1' }, 'instagram_media_image_tentativas');
    // Os certos: a que espera, a lida e a que falhou com o motivo; a mesma publicação não entra duas vezes.
    await inserir({});
    await expect(inserir({})).rejects.toMatchObject({ code: '23505' });
    await ownerQuery(`delete from liame.instagram_media_image where connected_account_id = $1 and media_id = 'regra'`, [contaIg]);
    await inserir(lido);
    await ownerQuery(`delete from liame.instagram_media_image where connected_account_id = $1 and media_id = 'regra'`, [contaIg]);
    await inserir({ status: "'falhou'", next_at: 'null', reason: "'sem_miniatura'" });
  });
});
