import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { BrandDossierContent, VisualIdentityResponse } from '@liame/contracts';
import { type Database, runMigrations } from '@liame/database';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { naTransacaoDaEmpresa } from '../../src/ai/na-empresa.js';
import { DATABASE } from '../../src/database/database.module.js';
import { hashDoTexto, textoDoDossie } from '../../src/marca/dossie.js';
import { coresDosModelosDaMarca } from '../../src/marca/marca.service.js';
import { enableMfa, ownerQuery, PASSWORD, resetIpRateLimits, signupAndLogin, startApi, type TestApi, TERMOS, tokenFrom, uniqueEmail } from '../helpers/api.js';
import { ligarFlagDaEmpresa } from '../helpers/meta-de-mentira.js';
import { hasDb, OWNER_URL } from './env.js';

// Plano de conteúdo, PC2, parte 2 (a identidade visual no dossiê; migration 0179; D-PC-31 e D-PC-32; P48, estados 11 e
// 12), contra Postgres e sem a Meta: as leituras das imagens são gravadas direto (como o worker da parte 1 grava), com as
// cores escolhidas para a proposta sair conhecida. O que se prova aqui:
//   - a versão 1 do conteúdo (sem a parte nova) abre, a identidade vem nula e os modelos seguem com as cores de hoje;
//     com a função desligada, confirmar é 409 (como as outras escritas do plano de conteúdo);
//   - com a função `plano_conteudo` e as imagens lidas, a proposta do raio-x vira a sugestão do sistema, uma só, fora
//     da lista das nove partes (e "usar" a sugestão dela é 422); lendo, ela fica; o raio-x que muda troca a pendente
//     (a antiga fica `substituida`);
//   - confirmar como veio: a versão seguinte, só com a identidade, `sugestao`, a sugestão usada, a auditoria, o
//     contraste e o texto da IA com o mesmo hash; corrigir: a cor que não alcança 4,5:1 fica, o modelo usa a tinta
//     escura e a resposta avisa com o número, sem barrar; descartar: a mesma proposta não volta;
//   - o dado pessoal e o lugar do texto fora da lista (400, com os campos); a sugestão que não existe (404);
//   - duas pessoas ao mesmo tempo (409 e a mescla); salvar o dossiê inteiro não muda a identidade;
//   - o Gestor e a Aprovadora veem e não confirmam (403); a marca de outra empresa (404);
//   - a leitura única das cores para os modelos; e as regras novas da tabela (V119);
//   - `used_by_models` (PC2, as cores nos modelos): verdadeiro com a identidade confirmada e a função ligada; com a
//     função desligada, falso, e a identidade confirmada continua.

const META = 'https://scontent-gru2-1.cdninstagram.com';
const LAYOUT = '7f8080'.repeat(16);
const GRADE_EMBAIXO = `${'0'.repeat(24)}${'1'.repeat(12)}`;
const PHASHES = ['0000000000000000', 'ffffffffffffffff', '0f0f0f0f0f0f0f0f'];
const MODELO = 'Fundo preto, texto embaixo, com preço';
/** As cores de cada imagem: o fundo carvão, a faixa (a cor que muda entre os testes), a mostarda e o branco. */
const coresDaImagem = (faixa: string) => [
  { hex: '#1c1a17', weight: 0.45 },
  { hex: faixa, weight: 0.25 },
  { hex: '#f2b233', weight: 0.2 },
  { hex: '#ffffff', weight: 0.1 },
];
type Resposta = VisualIdentityResponse;

describe.skipIf(!hasDb)('a identidade visual no dossiê (PC2, parte 2)', () => {
  let api: TestApi;
  let database: Database;
  let cookie = '';
  let tenantId = '';
  let brandId = '';
  let hashDaV1 = '';
  const contaIg = randomUUID();

  const ler = async (c = cookie): Promise<Resposta> => {
    const r = await api.call('GET', `/v1/brand-dossier/visual-identity?brand_id=${brandId}`, { cookie: c });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(VisualIdentityResponse.safeParse(r.body).success, JSON.stringify(r.body)).toBe(true);
    return r.body as Resposta;
  };
  const confirmar = (body: Record<string, unknown>, c = cookie) => api.call('PUT', '/v1/brand-dossier/visual-identity', { cookie: c, body: { brand_id: brandId, ...body } });
  /** A identidade de uma resposta, como a pessoa a manda de volta (os códigos das cores, os modelos e as observações). */
  const comoVeio = (v: NonNullable<Resposta['confirmed']>) => ({
    colors: { background: v.colors.background.hex, text: v.colors.text.hex, highlight: v.colors.highlight.hex, band: v.colors.band.hex },
    templates: v.templates,
    notes: v.notes,
  });
  const cores = () => naTransacaoDaEmpresa(database, { tenantId, userId: null }, () => coresDosModelosDaMarca(brandId));
  const sugestoesDaIdentidade = () =>
    ownerQuery<{ id: string; status: string; used: number[] | null; result_version: number | null; proposal: { colors: { band: string } } }>(
      `select id, status, used, result_version, proposal from liame.brand_dossier_suggestion
        where brand_id = $1 and section = 'identidade_visual' and source = 'sistema' order by created_at, id`,
      [brandId],
    );
  const pintar = (faixa: string) => ownerQuery(`update liame.instagram_media_image set colors = $1::jsonb, updated_at = now() where tenant_id = $2`, [JSON.stringify(coresDaImagem(faixa)), tenantId]);
  const publicar = (id: string, dias: number) =>
    ownerQuery(
      `insert into liame.instagram_media (connected_account_id, tenant_id, brand_id, media_id, kind, caption, permalink, thumbnail_url, published_at, reach, metrics_read_at)
       values ($1, $2, $3, $4, 'foto', '', $5, $6, now() - make_interval(days => $7), 500, now())`,
      [contaIg, tenantId, brandId, id, `https://www.instagram.com/p/${id}/`, `${META}/v/t51.29350-15/${id}.jpg?oh=00_A`, dias],
    );
  async function membro(role: string): Promise<string> {
    const email = uniqueEmail(`identidade-${role}`);
    expect((await api.call('POST', '/v1/invitations', { cookie, body: { email, role, approve_limit_micros: 1_000_000 } })).status).toBe(201);
    const s = await api.call('POST', '/v1/invitations/signup', { body: { token: tokenFrom(api.mailer, email), name: `Pessoa ${role}`, password: PASSWORD, terms_version: TERMOS } });
    if (!s.cookie) throw new Error(`convite não aceito: ${s.status} ${JSON.stringify(s.body)}`);
    await enableMfa(api, s.cookie);
    return s.cookie;
  }

  beforeAll(async () => {
    await runMigrations({ connectionString: OWNER_URL, dir: resolve(process.cwd(), '../../packages/database/migrations') });
    api = await startApi();
    await resetIpRateLimits();
    database = api.app.get(DATABASE);
    const s = await signupAndLogin(api, undefined, 'Identidade visual');
    cookie = s.cookie;
    await enableMfa(api, cookie);
    tenantId = s.me.active_organization_id as string;
    const marca = (await ownerQuery<{ id: string; name: string }>(`select id, name from liame.brand where tenant_id = $1 limit 1`, [tenantId]))[0]!;
    brandId = marca.id;
    await ownerQuery(
      `insert into liame.connected_account (id, tenant_id, brand_id, provider, external_id, name, currency, timezone) values ($1, $2, $3, 'instagram', $4, '@misterburgers', 'BRL', 'America/Sao_Paulo')`,
      [contaIg, tenantId, brandId, `ig-${randomUUID().slice(0, 8)}`],
    );
    // Três posts do mesmo modelo (o mesmo mapa de cores e o texto embaixo, com preço), cada um com a imagem lida.
    for (let i = 0; i < 3; i++) {
      await publicar(`id${i}`, i + 1);
      await ownerQuery(
        `insert into liame.instagram_media_image (connected_account_id, media_id, tenant_id, brand_id, source, status, colors, phash, layout, text_grid, text_pct, text_lines, has_price, read_at)
         values ($1, $2, $3, $4, $5, 'lido', $6::jsonb, $7, $8, $9, 20, 2, true, now())`,
        [contaIg, `id${i}`, tenantId, brandId, `/v/t51.29350-15/id${i}.jpg`, JSON.stringify(coresDaImagem('#c8232c')), PHASHES[i], LAYOUT, GRADE_EMBAIXO],
      );
    }
    // A versão 1 do dossiê no formato de antes (o conteúdo na versão 1 do contrato, sem a chave da identidade visual).
    const v1 = BrandDossierContent.parse({ identity: { summary: 'Hamburgueria de bairro no Centro.' }, products: { items: ['Smash duplo'] } });
    expect('visual' in v1).toBe(false);
    hashDaV1 = hashDoTexto(textoDoDossie(marca.name, v1, []));
    await ownerQuery(
      `insert into liame.brand_dossier_version (id, tenant_id, brand_id, version, content, content_version, text_hash, changes, source)
       values ($1, $2, $3, 1, $4::jsonb, 1, $5, '[]'::jsonb, 'pessoa')`,
      [randomUUID(), tenantId, brandId, JSON.stringify(v1), hashDaV1],
    );
  }, 120_000);
  beforeEach(resetIpRateLimits);
  afterAll(async () => {
    if (api) await ligarFlagDaEmpresa(api, 'plano_conteudo', tenantId, false);
    await api?.close();
  });

  it('a versão 1 do conteúdo (sem a parte nova) abre; sem a função, sem proposta, e os modelos seguem com as cores de hoje', async () => {
    const dossie = await api.call('GET', `/v1/brand-dossier?brand_id=${brandId}`, { cookie });
    expect(dossie.status).toBe(200);
    expect(dossie.body.version).toMatchObject({ version: 1 });
    expect(dossie.body.content.visual).toBeNull();
    expect(dossie.body.model_text_hash).toBe(hashDaV1);
    expect((await api.call('GET', `/v1/brand-dossier/versions/1?brand_id=${brandId}`, { cookie })).body.content.visual).toBeNull();
    const r = await ler();
    expect(r).toMatchObject({ brand_id: brandId, version: { version: 1 }, confirmed: null, confirmed_in: null, used_by_models: false, proposal: null, can_edit: true });
    expect(await cores()).toBeNull();
    expect(await sugestoesDaIdentidade()).toEqual([]);
    // Como as outras escritas do plano de conteúdo, confirmar nasce desligado com a função.
    const desligada = await confirmar({ base_version: 1, identity: { colors: { background: '#1c1a17', text: '#ffffff', highlight: '#f2b233', band: '#c8232c' } } });
    expect([desligada.status, desligada.body.code]).toEqual([409, 'funcao-desligada']);
    expect((await ler()).version!.version).toBe(1);
  });

  it('com a função e as imagens lidas: a proposta vira a sugestão do sistema, uma só, fora da lista das nove partes', async () => {
    await ligarFlagDaEmpresa(api, 'plano_conteudo', tenantId, true);
    const r = await ler();
    expect(r.confirmed).toBeNull();
    const p = r.proposal!;
    expect(p).toMatchObject({ based_on_version: 1 });
    expect(comoVeio(p.identity)).toEqual({
      colors: { background: '#1c1a17', text: '#ffffff', highlight: '#f2b233', band: '#c8232c' },
      templates: [{ name: MODELO, description: MODELO, text_place: 'embaixo', with_price: true }],
      notes: '',
    });
    expect(p.identity.contrast.map((c) => [c.pair, c.passes])).toEqual([
      ['texto_sobre_faixa', true],
      ['preco_sobre_destaque', true],
    ]);
    expect(p.items.map((i) => i.text)).toEqual(['Fundo: #1c1a17 (preto)', 'Texto: #ffffff (branco)', 'Destaque e preço: #f2b233 (mostarda)', 'Faixa: #c8232c (vermelho)', `Modelo: ${MODELO}`]);
    expect(p.items[0]!.why).toBe('a cor que mais pesa nas imagens (45% da área)');
    // Ler de novo não cria outra; a lista das sugestões (as nove partes) não a traz; "usar" a sugestão dela é 422.
    expect((await ler()).proposal!.suggestion_id).toBe(p.suggestion_id);
    expect((await sugestoesDaIdentidade()).map((s) => s.status)).toEqual(['pendente']);
    const lista = await api.call('GET', `/v1/brand-dossier/suggestions?brand_id=${brandId}`, { cookie });
    expect(lista.status).toBe(200);
    expect((lista.body.items as Array<{ id: string }>).some((s) => s.id === p.suggestion_id)).toBe(false);
    const usar = await api.call('POST', `/v1/brand-dossier/suggestions/${p.suggestion_id}/use`, { cookie, body: { base_version: 1, items: [0] } });
    expect([usar.status, usar.body.code]).toEqual([422, 'sugestao-da-identidade-visual']);
  });

  it('o raio-x muda: a pendente antiga sai (substituída) e a nova entra; enquanto lê, a pendente fica', async () => {
    const antes = (await ler()).proposal!.suggestion_id;
    // Uma publicação nova, ainda sem a imagem lida: a leitura está "lendo", e a proposta não muda.
    await publicar('id-nova', 0);
    expect((await ler()).proposal!.suggestion_id).toBe(antes);
    await ownerQuery(`delete from liame.instagram_media where connected_account_id = $1 and media_id = 'id-nova'`, [contaIg]);
    await pintar('#2e7d32');
    const depois = (await ler()).proposal!;
    expect(depois.suggestion_id).not.toBe(antes);
    expect(depois.identity.colors.band.hex).toBe('#2e7d32');
    expect((await sugestoesDaIdentidade()).map((s) => [s.id === antes, s.status, s.proposal.colors.band])).toEqual([
      [true, 'substituida', '#c8232c'],
      [false, 'pendente', '#2e7d32'],
    ]);
  });

  it('confirmar como veio: a versão seguinte, só com a identidade, como sugestão usada, com o contraste e a auditoria; o texto da IA não muda', async () => {
    const p = (await ler()).proposal!;
    const r = await confirmar({ base_version: 1, identity: comoVeio(p.identity), suggestion_id: p.suggestion_id });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const b = r.body as Resposta;
    expect(b.version).toMatchObject({ version: 2, source: 'sugestao', changes: ['Identidade visual: confirmada'] });
    expect(b.confirmed!.colors.band).toEqual({ hex: '#2e7d32', name: 'verde' });
    expect(b.confirmed!.contrast.map((c) => [c.pair, c.passes, c.warning])).toEqual([
      ['texto_sobre_faixa', true, null],
      ['preco_sobre_destaque', true, null],
    ]);
    expect(b.confirmed_in).toMatchObject({ version: 2, created_by: { name: 'Pessoa de Teste' } });
    // Com a função ligada, os vídeos montados passam a usar a identidade confirmada (PC2, as cores nos modelos).
    expect(b.used_by_models).toBe(true);
    // A proposta é a confirmada: nenhuma espera.
    expect(b.proposal).toBeNull();
    const [linha] = await ownerQuery<{ content_version: number; text_hash: string; source: string; visual: unknown }>(
      `select content_version, text_hash, source, content->'visual' as visual from liame.brand_dossier_version where brand_id = $1 and version = 2`,
      [brandId],
    );
    expect(linha).toMatchObject({ content_version: 2, text_hash: hashDaV1, source: 'sugestao' });
    expect(linha!.visual).toMatchObject({ colors: { band: '#2e7d32' } });
    expect((await sugestoesDaIdentidade()).at(-1)).toMatchObject({ status: 'usada', used: [0, 1, 2, 3, 4], result_version: 2 });
    const [evento] = await ownerQuery<{ after: { version: number; suggestion_id: string; contrast: Array<{ pair: string }> } }>(
      `select after from liame.audit_event where tenant_id = $1 and action = 'marca.dossie_identidade_visual' order by chain_seq desc limit 1`,
      [tenantId],
    );
    expect(evento!.after).toMatchObject({ version: 2, suggestion_id: p.suggestion_id });
    expect(evento!.after.contrast.map((c) => c.pair)).toEqual(['texto_sobre_faixa', 'preco_sobre_destaque']);
    const dossie = await api.call('GET', `/v1/brand-dossier?brand_id=${brandId}`, { cookie });
    expect(dossie.body.model_text_hash).toBe(hashDaV1);
    expect(dossie.body.content.visual.colors.band).toBe('#2e7d32');
    expect(await cores()).toEqual({ fundo: '#1c1a17', faixa: '#2e7d32', textoDaFaixa: '#ffffff', destaque: '#f2b233', textoDoDestaque: '#0b0d17', avisos: [] });
  });

  it('corrigir: a faixa que não alcança 4,5:1 com o texto fica, o modelo usa a tinta escura e a resposta avisa com o número, sem barrar', async () => {
    const r = await confirmar({
      base_version: 2,
      identity: {
        colors: { background: '#1C1A17', text: '#FFFFFF', highlight: '#F2B233', band: '#FFD54F' },
        templates: [{ name: 'Faixa com o preço', description: MODELO, text_place: 'embaixo', with_price: true }],
        notes: 'Fotos de perto do lanche, sobre fundo escuro.',
      },
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const b = r.body as Resposta;
    expect(b.version).toMatchObject({ version: 3, source: 'pessoa' });
    expect(b.version!.changes).toEqual([
      'Identidade visual: faixa #2e7d32 → #ffd54f',
      'Identidade visual: + Faixa com o preço',
      `Identidade visual: − ${MODELO}`,
      'Identidade visual: as observações de estilo',
    ]);
    expect(b.confirmed!.colors.band.hex).toBe('#ffd54f');
    expect(b.confirmed!.contrast[0]).toMatchObject({ pair: 'texto_sobre_faixa', foreground: '#ffffff', background: '#ffd54f', passes: false, used: '#0b0d17' });
    expect(b.confirmed!.contrast[0]!.ratio).toBeLessThan(4.5);
    expect(b.confirmed!.contrast[0]!.used_ratio).toBeGreaterThanOrEqual(4.5);
    expect(b.confirmed!.contrast[0]!.warning).toMatch(/^O texto \(branco\) sobre a faixa \(.+\) fica em 1,\d:1, abaixo de 4,5:1: o modelo usa a tinta escura \(\d+,\d:1\)\.$/);
    const c = (await cores())!;
    expect(c).toMatchObject({ faixa: '#ffd54f', textoDaFaixa: '#0b0d17' });
    expect(c.avisos).toHaveLength(1);
    // A proposta do raio-x (a verde) é a que a pessoa já decidiu: não volta.
    expect(b.proposal).toBeNull();
    // A função desligada (PC2, as cores nos modelos): os vídeos voltam às cores de hoje, e a identidade confirmada fica.
    await ligarFlagDaEmpresa(api, 'plano_conteudo', tenantId, false);
    const desligada = await ler();
    expect(desligada).toMatchObject({ used_by_models: false, confirmed: { colors: { band: { hex: '#ffd54f' } } } });
    expect(await cores()).toMatchObject({ faixa: '#ffd54f' });
    await ligarFlagDaEmpresa(api, 'plano_conteudo', tenantId, true);
    expect((await ler()).used_by_models).toBe(true);
  });

  it('descartar a proposta: ela não volta enquanto o raio-x propuser a mesma', async () => {
    await pintar('#1f4fbf');
    const p = (await ler()).proposal!;
    expect(p.identity.colors.band.hex).toBe('#1f4fbf');
    expect(p.items[3]).toMatchObject({ op: 'trocar', text: 'Faixa: #1f4fbf (azul)' });
    expect(p.items[3]!.before).toMatch(/^Faixa: #ffd54f \(.+\)$/);
    expect((await api.call('POST', `/v1/brand-dossier/suggestions/${p.suggestion_id}/discard`, { cookie })).status).toBe(204);
    expect((await ler()).proposal).toBeNull();
    expect((await ler()).proposal).toBeNull();
    expect((await sugestoesDaIdentidade()).filter((s) => s.status === 'pendente')).toEqual([]);
  });

  it('o dado pessoal e o lugar do texto fora da lista: 400 com os campos; a sugestão que não existe: 404; e nada muda', async () => {
    const identity = {
      colors: { background: '#1c1a17', text: '#ffffff', highlight: '#f2b233', band: '#c8232c' },
      templates: [{ name: 'Faixa', text_place: 'do_lado' }],
      notes: 'Peça pelo (21) 99876-5432',
    };
    const r = await confirmar({ base_version: 3, identity });
    expect(r.status).toBe(400);
    expect(r.body.errors.map((e: { path: string }) => e.path)).toEqual(['identity.templates[0].text_place', 'identity.notes']);
    const semSugestao = await confirmar({ base_version: 3, identity: { ...identity, templates: [], notes: '' }, suggestion_id: randomUUID() });
    expect(semSugestao.status).toBe(404);
    expect((await ler()).version!.version).toBe(3);
  });

  it('duas pessoas ao mesmo tempo: a segunda recebe 409 e salva a mescla; salvar o dossiê inteiro não muda a identidade', async () => {
    const admin = await membro('administrador');
    const identidade = (band: string) => ({ colors: { background: '#1c1a17', text: '#ffffff', highlight: '#f2b233', band }, templates: [], notes: '' });
    const [a, b] = await Promise.all([confirmar({ base_version: 3, identity: identidade('#c8232c') }), confirmar({ base_version: 3, identity: identidade('#1f4fbf') }, admin)]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const perdeu = a.status === 409 ? { r: a, c: cookie, band: '#c8232c' } : { r: b, c: admin, band: '#1f4fbf' };
    expect(perdeu.r.body.code).toBe('versao-mudou');
    const mescla = await confirmar({ base_version: 4, identity: identidade(perdeu.band), merged: true }, perdeu.c);
    expect(mescla.status, JSON.stringify(mescla.body)).toBe(200);
    expect(mescla.body.version).toMatchObject({ version: 5, source: 'mesclada' });
    // Salvar o dossiê inteiro (o caminho de sempre de Minha marca): a identidade é a da versão atual, mande o que mandar.
    const dossie = (await api.call('GET', `/v1/brand-dossier?brand_id=${brandId}`, { cookie })).body;
    const igual = await api.call('PUT', '/v1/brand-dossier', { cookie, body: { brand_id: brandId, base_version: 5, content: { ...dossie.content, visual: null } } });
    expect(igual.status).toBe(200);
    expect(igual.body.version.version).toBe(5);
    const outra = await api.call('PUT', '/v1/brand-dossier', {
      cookie,
      body: { brand_id: brandId, base_version: 5, content: { ...dossie.content, products: { items: ['Smash duplo', 'Batata rústica'] }, visual: identidade('#ffffff') } },
    });
    expect(outra.status, JSON.stringify(outra.body)).toBe(200);
    expect(outra.body.version).toMatchObject({ version: 6, changes: ['Produtos: + Batata rústica'] });
    expect(outra.body.content.visual).toEqual(dossie.content.visual);
    // A identidade de agora foi confirmada na versão 5 (a 6 só mudou os produtos).
    expect((await ler()).confirmed_in).toMatchObject({ version: 5 });
  }, 120_000);

  it('permissão: o Gestor e a Aprovadora veem a identidade, mas não confirmam (403)', async () => {
    const [gestor, aprovadora] = await Promise.all([membro('gestor'), membro('aprovador')]);
    for (const c of [gestor, aprovadora]) {
      const r = await ler(c);
      expect(r.can_edit).toBe(false);
      expect(r.confirmed).not.toBeNull();
      const negado = await confirmar({ base_version: 6, identity: comoVeio(r.confirmed!) }, c);
      expect([negado.status, negado.body.code]).toEqual([403, 'sem-permissao']);
    }
    expect((await ler()).version!.version).toBe(6);
  }, 120_000);

  it('isolamento: a marca de outra empresa não existe', async () => {
    const outra = await signupAndLogin(api, undefined, 'Outra hamburgueria');
    await enableMfa(api, outra.cookie);
    expect((await api.call('GET', `/v1/brand-dossier/visual-identity?brand_id=${brandId}`, { cookie: outra.cookie })).status).toBe(404);
    const identity = { colors: { background: '#1c1a17', text: '#ffffff', highlight: '#f2b233', band: '#c8232c' } };
    expect((await confirmar({ base_version: 6, identity }, outra.cookie)).status).toBe(404);
  }, 120_000);

  it('as regras novas da tabela (V119): a parte, e a proposta só na identidade visual, sempre um objeto', async () => {
    const itens = JSON.stringify([{ op: 'incluir', text: 'Fundo: #1c1a17 (preto)', before: null, why: 'teste' }]);
    const inserir = (section: string, proposta: string | null) =>
      ownerQuery(
        `insert into liame.brand_dossier_suggestion (id, tenant_id, brand_id, section, source, items, proposal, based_on_version, status)
         values ($1, $2, $3, $4, 'lia', $5::jsonb, $6::jsonb, 0, 'substituida')`,
        [randomUUID(), tenantId, brandId, section, itens, proposta],
      );
    const regra = (constraint: string) => ({ code: '23514', constraint });
    await expect(inserir('identidade_visual', null)).rejects.toMatchObject(regra('brand_dossier_suggestion_proposta'));
    await expect(inserir('produtos', '{}')).rejects.toMatchObject(regra('brand_dossier_suggestion_proposta'));
    await expect(inserir('identidade_visual', '[]')).rejects.toMatchObject(regra('brand_dossier_suggestion_proposta'));
    await expect(inserir('cores', null)).rejects.toMatchObject(regra('brand_dossier_suggestion_secao'));
    await expect(inserir('identidade_visual', '{}')).resolves.toEqual([]);
    await expect(inserir('produtos', null)).resolves.toEqual([]);
  });
});
