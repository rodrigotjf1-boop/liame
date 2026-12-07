import { randomUUID } from 'node:crypto';
import { type Database, withTenant } from '@liame/database';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BudgetService } from '../../src/actions/budget.service.js';
import { type DependenciasDoPost, postNaPaginaConnector, postNoInstagramConnector, postNoPerfilConnector } from '../../src/actions/post-publicacao.js';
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
import { idNumericoDeMentira } from '../helpers/id-de-mentira.js';
import { InstagramDeMentira, SEGREDO_DO_APP, TOKEN_DO_INSTAGRAM } from '../helpers/instagram-de-mentira.js';
import { ligarFlagDaEmpresa } from '../helpers/meta-de-mentira.js';
import { PostsDoPerfilDeMentira } from '../helpers/posts-do-perfil-de-mentira.js';
import { type EmpresaComCanais, empresaComCanais, fotoGuardada, fotoPronta, lojaComCardapio, videoGuardado } from '../helpers/posts-semeados.js';
import { hasDb } from './env.js';

// A6, Z5 (07/12/2026): o post no Perfil da Empresa no Google, o terceiro canal do post, contra o Postgres, a Meta de
// mentira e um Google local que segue a referência dos `localPosts` da My Business API v4
// (`helpers/posts-do-perfil-de-mentira.ts`). Nenhuma chamada sai da máquina. O que se prova aqui:
//   - na subida, os três conectores do post recebem o Perfil (o pedido vai pelo provedor do primeiro canal, e quem o
//     executa publica em todos);
//   - o post aprovado sai UMA vez no Perfil: a foto pelo endereço, o texto e o botão "Pedir online" (ORDER) com o link
//     só do post (D-A6-16); o canal guarda o nome e o endereço na busca, e não entra na fila dos números (Z7);
//   - só no Perfil: o pedido vai pela loja do Perfil, com a flag dos posts e a do Perfil; sem link, sem botão;
//   - a resposta que não chega: a volta seguinte acha o post na lista da loja e não publica de novo; sem a lista, não
//     arrisca, e o motivo diz por quê;
//   - o Google que recusa pela política dele (REJECTED): não saiu, com o motivo, e "Tentar de novo" não adianta;
//   - a função do Perfil desligada na hora de sair: os outros canais saem, o Perfil não, com o motivo; ligada de novo,
//     "Tentar de novo" sai só nele;
//   - "Apagar das redes" tira do Perfil; o que já não existe no Google conta como apagado;
//   - o novo post: a função desligada (409), a loja que falta, o Story e o vídeo, a foto pequena e o texto acima de 1.500
//     (422), e a Agenda que só mostra o Perfil com a função e a loja ligadas;
//   - a migration 0195: o canal `google`, o id do post na rede até 300 e a capacidade `local_posts`.

const LEGENDA = 'Hoje tem smash duplo na Casa Brasa. Peça pelo link da bio.';
const TEXTO_DA_PAGINA = 'Hoje tem smash duplo na Casa Brasa.';
const TEXTO_DO_PERFIL = 'Hoje tem smash duplo na Casa Brasa: carne na chapa, queijo derretido e pão de fermentação natural.';
const CARDAPIO = 'https://cardapio.exemplo.com.br/casa-brasa-centro';
const FUSO_DO_PEDIDO = 'America/Sao_Paulo';
const ESCOPO_DO_PERFIL = 'https://www.googleapis.com/auth/business.manage';
// O valor da autorização guardada e o acesso que o Google local aceita, em constantes de nome neutro (ERR-131: o valor
// escrito ao lado do nome do campo é lido pelo gitleaks como chave de verdade).
const RENOVACAO_DA_LOJA = 'renovacao-da-loja-de-teste';
const ACESSO_DO_PERFIL = 'acesso-do-perfil-de-teste';
const SEM_CONFERIR_NO_PERFIL =
  'Uma tentativa anterior pode ter publicado este post no Perfil no Google, e o Google não deixou o Liame conferir. Para não publicar duas vezes, o Liame não tentou de novo: confira no Perfil e, se o post não estiver lá, faça um post novo.';
const RECUSADO_PELO_GOOGLE = 'O Google recusou o post pela política de conteúdo dele. O post não saiu no Perfil no Google. Faça um post novo, com outro texto ou outra foto.';
const PERFIL_DESLIGADO = 'A função do Perfil no Google está desligada para esta empresa. O post não saiu no Perfil no Google. Com ela ligada de novo, use "Tentar de novo".';

const diaEmSaoPaulo = (n: number): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: FUSO_DO_PEDIDO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() + n * 86_400_000));

/** Um fuso em que agora é `hora` no relógio (`Etc/GMT±N`; o sinal dos fusos `Etc` é o contrário do de costume). */
function fusoComAHora(hora: number): string {
  let diferenca = (hora - new Date().getUTCHours()) % 24;
  if (diferenca < 0) diferenca += 24;
  if (diferenca > 12) diferenca -= 24;
  return diferenca === 0 ? 'Etc/GMT' : `Etc/GMT${diferenca > 0 ? '-' : '+'}${Math.abs(diferenca)}`;
}

type ComPerfil = EmpresaComCanais & { perfil: { id: string; conta: string; loja: string } | null };
type Canal = { channel: string; status: string; error: string | null; retry_until: string | null; permalink: string | null };

describe.skipIf(!hasDb)('o post no Perfil da Empresa no Google (A6, Z5)', () => {
  let api: TestApi;
  let executor: ActionExecutor;
  let armazem: ArmazemNaMemoria;
  let database: Database;
  let naSubida: Array<[string, boolean, boolean]> = [];
  const ig = new InstagramDeMentira();
  const google = new PostsDoPerfilDeMentira();

  beforeAll(async () => {
    await google.subir();
    api = await startApi();
    await resetIpRateLimits();
    await ig.ligar();
    database = api.app.get(DATABASE);
    // Como a subida os deixou (`escrita-posts.provider.ts`), antes de o teste ligar o Google local.
    naSubida = [postNoInstagramConnector, postNaPaginaConnector, postNoPerfilConnector].map((c) => {
      const d = (c as unknown as { deps: DependenciasDoPost | null }).deps;
      return [c.provider, Boolean(d?.perfil), typeof d?.funcaoLigada === 'function'];
    });
    const flags = api.app.get(FlagService);
    executor = new ActionExecutor(database, api.app.get(BudgetService), api.app.get(KillSwitchService), flags);
    armazem = api.app.get(ARMAZEM_DE_IMAGENS);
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
      trava: async (tx, alvo) => {
        const t = await api.app.get(KillSwitchService).check(tx, alvo);
        return t ? `${t.level}: ${t.reason}` : null;
      },
      // O Perfil, como a subida o liga, com o Google local: o acesso da autorização guardada (o Google local confere
      // que chegou este), o cliente com uma tentativa e a versão registrada pela 0195.
      perfil: {
        acesso: async (renovacao) => {
          if (renovacao !== RENOVACAO_DA_LOJA) throw new Error('a autorização guardada não é a da loja');
          return ACESSO_DO_PERFIL;
        },
        cliente: () => new ClienteConector(database.db, { enderecos: { google_business: [google.base] }, tentativas: 1, balde: { capacidade: 10_000, porSegundo: 1_000 } }),
        base: google.base,
        versao: () => versaoRegistrada(database.db, 'google_business', 'local_posts'),
      },
      funcaoLigada: (alvo) => flags.isEnabled(alvo.flag, flags.context({ tenantId: alvo.tenantId, brandId: alvo.brandId, accountId: alvo.accountId })),
    };
    postNoInstagramConnector.ligar(deps);
    postNaPaginaConnector.ligar(deps);
    postNoPerfilConnector.ligar(deps);
  }, 120_000);
  beforeEach(async () => {
    await resetIpRateLimits();
    ig.normalizar();
    google.limpar();
  });
  afterAll(async () => {
    await ig.desligar();
    await api?.close();
    await google.fechar();
  });

  /**
   * A empresa com o Instagram (e a Página, se pedida), a loja do Perfil ligada à marca (com a autorização do Google no
   * cofre) e a função do Perfil ligada (ou não).
   */
  async function comOPerfil(nome: string, o: { instagram?: boolean; pagina?: boolean; loja?: boolean; funcao?: boolean } = {}): Promise<ComPerfil> {
    const e = await empresaComCanais(api, nome, { pagina: o.pagina ?? false, instagram: o.instagram ?? true, token: TOKEN_DO_INSTAGRAM });
    if (e.pagina) ig.paginas.set(e.pagina.externo, ['CREATE_CONTENT', 'MODERATE']);
    if (o.funcao ?? true) await ligarFlagDaEmpresa(api, 'perfil_google', e.tenantId, true);
    if (!(o.loja ?? true)) return { ...e, perfil: null };
    const vault = api.app.get(VaultService);
    const credencial = JSON.stringify({ tipo: 'google', refresh_token: RENOVACAO_DA_LOJA, escopos: [ESCOPO_DO_PERFIL], obtido_em: new Date().toISOString(), refresh_expira_em: null });
    const segredo = await withTenant(database.db, e.tenantId, (tx) => vault.putSecret(tx, { tenantId: e.tenantId, purpose: 'oauth_google', plaintext: credencial }));
    const perfil = { id: randomUUID(), conta: `accounts/${idNumericoDeMentira(17)}`, loja: `locations/${idNumericoDeMentira(17)}` };
    await ownerQuery(
      `insert into liame.connected_account (id, tenant_id, brand_id, provider, external_id, name, currency, timezone, credential_secret_id, provider_attributes)
       values ($1, $2, $3, 'google_business', $4, 'Casa Brasa Centro', 'BRL', 'America/Sao_Paulo', $5, $6::jsonb)`,
      [perfil.id, e.tenantId, e.brandId, perfil.loja, segredo, JSON.stringify({ conta: perfil.conta })],
    );
    return { ...e, perfil };
  }

  const pedidoDe = async (id: string) =>
    (
      await ownerQuery<{ tool: string; status: string; status_reason: string | null; provider: string; account_id: string; plan_hash: string; before_state: { canais: Array<Record<string, unknown>> } }>(
        `select tool, status, status_reason, provider, account_id, plan_hash, before_state from liame.action_request where id = $1`,
        [id],
      )
    )[0]!;
  const canalDe = async (post: string, canal = 'google') =>
    (
      await ownerQuery<{ status: string; external_id: string | null; permalink: string | null; error: string | null; metrics_next_at: Date | null; attempted_at: Date | null }>(
        `select status, external_id, permalink, error, metrics_next_at, attempted_at from liame.social_post_channel where post_id = $1 and channel = $2`,
        [post, canal],
      )
    )[0]!;
  const executar = (e: EmpresaComCanais) => executor.executeBatch(20, { tenantIds: [e.tenantId] });
  const obter = (e: EmpresaComCanais, post: string) => api.call('GET', `/v1/posts/${post}`, { cookie: e.cookie });
  const tentar = (e: EmpresaComCanais, post: string) => api.call('POST', `/v1/posts/${post}/retry`, { cookie: e.cookie });
  const passaAEspera = (pedido: string) => ownerQuery(`update liame.action_request set next_attempt_at = now() - interval '1 second' where id = $1`, [pedido]);
  const codigoDeNovo = async (e: EmpresaComCanais) => {
    await ownerQuery(`update liame.app_user set totp_last_step = null where id = $1`, [e.userId]);
    await ownerQuery(`delete from liame.rate_limit where key = $1`, [`segundo-fator:${e.userId}`]);
  };
  const novo = (e: EmpresaComCanais, corpo: Record<string, unknown>) =>
    api.call('POST', '/v1/posts', { cookie: e.cookie, body: { brand_id: e.brandId, publish_at: `${diaEmSaoPaulo(1)}T19:00:00-03:00`, ...corpo } });

  /** O novo post (pela API, como a tela), aprovado com o código do app e na hora de sair (12h no fuso da empresa). */
  async function postAprovado(e: EmpresaComCanais, foto: string, canais: Array<{ channel: string; text: string }>): Promise<{ post: string; pedido: string; link: string | null }> {
    await ownerQuery(`update liame.organization set timezone = $2 where id = $1`, [e.tenantId, FUSO_DO_PEDIDO]);
    const r = await novo(e, { photo_id: foto, channels: canais });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const pedido = r.body.action_id as string;
    await codigoDeNovo(e);
    const aprovado = await api.call('POST', `/v1/actions/${pedido}/approve`, { cookie: e.cookie, body: { plan_hash: (await pedidoDe(pedido)).plan_hash, code: totpCode(e.secret, currentStep()) } });
    expect(aprovado.status, JSON.stringify(aprovado.body)).toBe(200);
    await ownerQuery(`update liame.organization set timezone = $2 where id = $1`, [e.tenantId, fusoComAHora(12)]);
    // A hora marcada passa a ser um minuto atrás, no pedido e no post (a nova tentativa sai pela hora do post).
    const umMinutoAtras = new Date(Date.now() - 60_000).toISOString();
    await ownerQuery(`update liame.action_request set next_attempt_at = now() - interval '1 second', before_state = jsonb_set(before_state, '{hora}', to_jsonb($2::text)) where id = $1`, [
      pedido,
      umMinutoAtras,
    ]);
    await ownerQuery(`update liame.social_post set publish_at = $2::timestamptz where id = $1`, [r.body.id, umMinutoAtras]);
    return { post: r.body.id as string, pedido, link: (r.body.link as string | null) ?? null };
  }

  it('na subida, os três conectores do post recebem o Perfil e a conferência da função', () => {
    expect(naSubida).toEqual([
      ['instagram', true, true],
      ['facebook_page', true, true],
      ['google_business', true, true],
    ]);
  });

  it('nos três canais: o Perfil sai uma vez, com a foto, o texto e o botão "Pedir online" com o link do post; o canal guarda o post e fica fora dos números', async () => {
    const e = await comOPerfil('Brasa Perfil Tres', { pagina: true });
    await lojaComCardapio(e, 'Loja Centro', CARDAPIO);
    const foto = await fotoGuardada(e, armazem, { largura: 1600, altura: 1200 });
    const { post, pedido, link } = await postAprovado(e, foto.id, [
      { channel: 'instagram', text: LEGENDA },
      { channel: 'facebook', text: TEXTO_DA_PAGINA },
      { channel: 'google', text: TEXTO_DO_PERFIL },
    ]);
    // Um link só (o mesmo código `lk`): o da Página, com a origem dela, no fim do texto dela; no botão do Perfil, o mesmo
    // link com a origem `google` — o clique vindo do Google não chega ao Analytics como `facebook`. O texto vai como veio.
    expect(link).toMatch(/^https:\/\/cardapio\.exemplo\.com\.br\/casa-brasa-centro\?utm_source=facebook&utm_medium=social&utm_campaign=post&lk=[0-9A-Z]+$/);
    const botao = link!.replace('utm_source=facebook&', 'utm_source=google&');
    expect(botao).not.toBe(link);
    expect(new URL(botao).searchParams.get('lk')).toBe(new URL(link!).searchParams.get('lk'));
    const p = await pedidoDe(pedido);
    expect(p).toMatchObject({ tool: 'post_publicar', provider: 'instagram', account_id: e.instagram!.id });
    expect(p.before_state.canais.map((c) => [c.canal, c.texto, c.botao])).toEqual([
      ['instagram', LEGENDA, undefined],
      ['facebook', `${TEXTO_DA_PAGINA}\n\n${link}`, undefined],
      ['google', TEXTO_DO_PERFIL, botao],
    ]);

    expect(await executar(e)).toBe(1);
    expect((await pedidoDe(pedido)).status).toBe('executada');
    const criados = google.criados();
    expect(criados).toHaveLength(1);
    expect(criados[0]!.caminho).toBe(`/v4/${e.perfil!.conta}/${e.perfil!.loja}/localPosts`);
    expect(criados[0]!.autorizacao).toBe(`Bearer ${ACESSO_DO_PERFIL}`);
    expect(criados[0]!.corpo).toEqual({
      languageCode: 'pt-BR',
      summary: TEXTO_DO_PERFIL,
      topicType: 'STANDARD',
      media: [{ mediaFormat: 'PHOTO', sourceUrl: expect.stringMatching(new RegExp(`^memoria://imagens/${foto.chave.replace(/[.]/g, '\\.')}\\?valido=\\d+$`)) }],
      callToAction: { actionType: 'ORDER', url: botao },
    });
    // A primeira tentativa não lê a lista (nada deste post estava no Perfil).
    expect(google.listas()).toHaveLength(0);
    const gravado = google.posts.get(`${e.perfil!.conta}/${e.perfil!.loja}`)![0]!;
    expect(await canalDe(post)).toMatchObject({ status: 'publicado', external_id: gravado.name, permalink: gravado.searchUrl, error: null, metrics_next_at: null });
    expect((await canalDe(post, 'instagram')).status).toBe('publicado');
    expect((await canalDe(post, 'facebook')).status).toBe('publicado');
    const lido = await obter(e, post);
    expect(lido.body.status).toBe('publicado');
    expect((lido.body.channels as Canal[]).map((c) => [c.channel, c.status, c.permalink])).toEqual([
      ['instagram', 'publicado', expect.any(String)],
      ['facebook', 'publicado', expect.any(String)],
      ['google', 'publicado', gravado.searchUrl],
    ]);
    // A volta seguinte não manda de novo.
    expect(await executar(e)).toBe(0);
    expect(google.criados()).toHaveLength(1);
  });

  it('só no Perfil: o pedido vai pela loja do Perfil, com a flag dos posts e a do Perfil; sem link, o post sai sem o botão', async () => {
    const e = await comOPerfil('Brasa So Perfil', { instagram: false });
    const foto = await fotoGuardada(e, armazem, { largura: 1200, altura: 1200 });
    const { post, pedido, link } = await postAprovado(e, foto.id, [{ channel: 'google', text: TEXTO_DO_PERFIL }]);
    expect(link).toBeNull();
    expect(await pedidoDe(pedido)).toMatchObject({ provider: 'google_business', account_id: e.perfil!.id });
    expect((await pedidoDe(pedido)).before_state.canais[0]).toMatchObject({ canal: 'google', botao: null });
    expect(await executar(e)).toBe(1);
    expect((await pedidoDe(pedido)).status).toBe('executada');
    expect(google.criados()).toHaveLength(1);
    expect(google.criados()[0]!.corpo).not.toHaveProperty('callToAction');
    expect((await canalDe(post)).status).toBe('publicado');

    // Sem a flag dos posts, o pedido pela loja do Perfil não sai (o trilho confere as duas).
    const s = await comOPerfil('Brasa So Perfil Sem Posts', { instagram: false });
    const outra = await fotoGuardada(s, armazem, { largura: 1200, altura: 1200 });
    const b = await postAprovado(s, outra.id, [{ channel: 'google', text: TEXTO_DO_PERFIL }]);
    await ligarFlagDaEmpresa(api, 'social_write', s.tenantId, false);
    await executar(s);
    expect((await pedidoDe(b.pedido)).status).not.toBe('executada');
    expect(google.criados()).toHaveLength(1);
    expect((await canalDe(b.post)).status).toBe('aguardando');
  });

  it('a resposta que não chega: a volta seguinte acha o post na lista da loja e não publica de novo; sem a lista, não arrisca', async () => {
    const e = await comOPerfil('Brasa Perfil Sem Resposta');
    const foto = await fotoGuardada(e, armazem, { largura: 1600, altura: 1200 });
    const a = await postAprovado(e, foto.id, [
      { channel: 'instagram', text: LEGENDA },
      { channel: 'google', text: TEXTO_DO_PERFIL },
    ]);
    google.criar = 'cai-depois-de-gravar';
    expect(await executar(e)).toBe(1);
    // O Instagram saiu; o Google gravou, mas o Liame não soube: o pedido espera, e a tentativa fica anotada.
    expect((await pedidoDe(a.pedido)).status).toBe('aprovada');
    expect((await canalDe(a.post, 'instagram')).status).toBe('publicado');
    expect(await canalDe(a.post)).toMatchObject({ status: 'publicando', attempted_at: expect.any(Date) });
    google.criar = 'ok';
    await passaAEspera(a.pedido);
    expect(await executar(e)).toBe(1);
    expect((await pedidoDe(a.pedido)).status).toBe('executada');
    expect(google.criados()).toHaveLength(1);
    expect(google.listas()).toHaveLength(1);
    const gravado = google.posts.get(`${e.perfil!.conta}/${e.perfil!.loja}`)!;
    expect(gravado).toHaveLength(1);
    expect(await canalDe(a.post)).toMatchObject({ status: 'publicado', external_id: gravado[0]!.name, permalink: gravado[0]!.searchUrl });
    expect(ig.postsDe(e.instagram!.externo)).toHaveLength(1);

    // Sem poder ler a lista da loja depois de uma tentativa sem resposta: não arrisca publicar duas vezes.
    google.limpar();
    const s = await comOPerfil('Brasa Perfil Sem Lista', { instagram: false });
    const outra = await fotoGuardada(s, armazem, { largura: 1600, altura: 1200 });
    const b = await postAprovado(s, outra.id, [{ channel: 'google', text: TEXTO_DO_PERFIL }]);
    google.criar = 'cai-depois-de-gravar';
    expect(await executar(s)).toBe(1);
    expect((await pedidoDe(b.pedido)).status).toBe('aprovada');
    google.criar = 'ok';
    google.listar = 'recusa';
    await passaAEspera(b.pedido);
    expect(await executar(s)).toBe(1);
    const pb = await pedidoDe(b.pedido);
    expect(pb.status).toBe('falhou');
    expect(pb.status_reason).toContain('Para não publicar duas vezes, o Liame não tentou de novo');
    expect(await canalDe(b.post)).toMatchObject({ status: 'falhou', error: SEM_CONFERIR_NO_PERFIL });
    expect(google.criados()).toHaveLength(1);
    // Tentar de novo não adianta: o post pode estar lá.
    expect(await tentar(s, b.post)).toMatchObject({ status: 409 });
  });

  it('o Google recusa pela política dele (REJECTED): o Instagram sai, o Perfil não, com o motivo; "Tentar de novo" não adianta', async () => {
    const e = await comOPerfil('Brasa Perfil Recusado');
    const foto = await fotoGuardada(e, armazem, { largura: 1600, altura: 1200 });
    const a = await postAprovado(e, foto.id, [
      { channel: 'instagram', text: LEGENDA },
      { channel: 'google', text: TEXTO_DO_PERFIL },
    ]);
    google.estado = 'REJECTED';
    expect(await executar(e)).toBe(1);
    expect((await pedidoDe(a.pedido)).status_reason).toContain(RECUSADO_PELO_GOOGLE);
    expect((await canalDe(a.post, 'instagram')).status).toBe('publicado');
    expect(await canalDe(a.post)).toMatchObject({ status: 'falhou', error: RECUSADO_PELO_GOOGLE, external_id: null });
    const lido = await obter(e, a.post);
    expect(lido.body.status).toBe('em_parte');
    expect((lido.body.channels as Canal[])[1]).toMatchObject({ channel: 'google', status: 'falhou', error: RECUSADO_PELO_GOOGLE, retry_until: null });
    expect(await tentar(e, a.post)).toMatchObject({ status: 409, body: { code: 'tentar-nao-adianta' } });
    expect(google.criados()).toHaveLength(1);
  });

  it('a função do Perfil desligada na hora de sair: o Instagram sai, o Perfil não; ligada de novo, "Tentar de novo" sai só nele, uma vez', async () => {
    const e = await comOPerfil('Brasa Perfil Desligado');
    const foto = await fotoGuardada(e, armazem, { largura: 1600, altura: 1200 });
    const a = await postAprovado(e, foto.id, [
      { channel: 'instagram', text: LEGENDA },
      { channel: 'google', text: TEXTO_DO_PERFIL },
    ]);
    await ligarFlagDaEmpresa(api, 'perfil_google', e.tenantId, false);
    expect(await executar(e)).toBe(1);
    expect((await canalDe(a.post, 'instagram')).status).toBe('publicado');
    expect(await canalDe(a.post)).toMatchObject({ status: 'falhou', error: PERFIL_DESLIGADO });
    expect(google.vistos).toHaveLength(0);
    const lido = await obter(e, a.post);
    expect(lido.body.status).toBe('em_parte');
    expect((lido.body.channels as Canal[])[1]!.retry_until).not.toBeNull();

    // Sem a função, tentar de novo também não sai: 409, e o canal fica como estava.
    expect(await tentar(e, a.post)).toMatchObject({ status: 409, body: { code: 'funcao-desligada' } });
    expect((await canalDe(a.post)).status).toBe('falhou');
    await ligarFlagDaEmpresa(api, 'perfil_google', e.tenantId, true);
    const r = await tentar(e, a.post);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(await pedidoDe(r.body.action_id)).toMatchObject({ tool: 'post_tentar_de_novo', provider: 'google_business', account_id: e.perfil!.id });
    expect(await executar(e)).toBe(1);
    const depois = await pedidoDe(r.body.action_id);
    expect(depois.status, JSON.stringify({ ...depois, before_state: undefined, vistos: google.vistos.map((v) => v.caminho) })).toBe('executada');
    expect(google.criados()).toHaveLength(1);
    expect(ig.postsDe(e.instagram!.externo)).toHaveLength(1);
    expect((await obter(e, a.post)).body.status).toBe('publicado');
  });

  it('"Apagar das redes" tira do Perfil; o post que já não existe no Google conta como apagado', async () => {
    const apagar = async (e: EmpresaComCanais, post: string) => {
      await codigoDeNovo(e);
      return api.call('POST', `/v1/posts/${post}/unpublish`, { cookie: e.cookie, body: { code: totpCode(e.secret, currentStep()) } });
    };
    const e = await comOPerfil('Brasa Perfil Apaga');
    const foto = await fotoGuardada(e, armazem, { largura: 1600, altura: 1200 });
    const a = await postAprovado(e, foto.id, [
      { channel: 'instagram', text: LEGENDA },
      { channel: 'google', text: TEXTO_DO_PERFIL },
    ]);
    expect(await executar(e)).toBe(1);
    const nome = (await canalDe(a.post)).external_id!;
    const r = await apagar(e, a.post);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(await executar(e)).toBe(1);
    expect((await pedidoDe(r.body.removal.action_id)).status).toBe('executada');
    expect(google.apagados().map((v) => v.caminho)).toEqual([`/v4/${nome}`]);
    expect(google.posts.get(`${e.perfil!.conta}/${e.perfil!.loja}`)).toEqual([]);
    expect((await canalDe(a.post)).status).toBe('apagado');
    expect((await canalDe(a.post, 'instagram')).status).toBe('apagado');

    // O post apagado direto no Perfil: o Google diz NOT_FOUND, e o Liame conta como apagado.
    google.limpar();
    const s = await comOPerfil('Brasa Perfil Ja Apagado', { instagram: false });
    const outra = await fotoGuardada(s, armazem, { largura: 1600, altura: 1200 });
    const b = await postAprovado(s, outra.id, [{ channel: 'google', text: TEXTO_DO_PERFIL }]);
    expect(await executar(s)).toBe(1);
    google.posts.clear();
    const rb = await apagar(s, b.post);
    expect(rb.status, JSON.stringify(rb.body)).toBe(200);
    expect(await executar(s)).toBe(1);
    expect((await pedidoDe(rb.body.removal.action_id)).status).toBe('executada');
    expect(google.apagados()).toHaveLength(1);
    expect((await canalDe(b.post)).status).toBe('apagado');
  });

  it('o novo post com o Perfil: a função desligada, a loja que falta, o Story, o vídeo, a foto pequena e o texto acima de 1.500', async () => {
    const desligada = await comOPerfil('Brasa Perfil Sem Funcao', { funcao: false });
    const f1 = await fotoPronta(desligada);
    expect(await novo(desligada, { photo_id: f1.id, channels: [{ channel: 'google', text: TEXTO_DO_PERFIL }] })).toMatchObject({ status: 409, body: { code: 'funcao-desligada' } });

    const semLoja = await comOPerfil('Brasa Perfil Sem Loja', { loja: false });
    const f2 = await fotoPronta(semLoja);
    const r2 = await novo(semLoja, { photo_id: f2.id, channels: [{ channel: 'google', text: TEXTO_DO_PERFIL }] });
    expect([r2.status, r2.body.code, r2.body.detail]).toEqual([422, 'canal-nao-conectado', 'Ligue a loja do Perfil no Google da marca em Contas conectadas.']);

    const e = await comOPerfil('Brasa Perfil Recusas');
    await ligarFlagDaEmpresa(api, 'stories', e.tenantId, true);
    await ligarFlagDaEmpresa(api, 'videos', e.tenantId, true);
    const foto = await fotoPronta(e);
    const story = await novo(e, { photo_id: foto.id, format: 'story', channels: [{ channel: 'instagram' }, { channel: 'google' }] });
    expect([story.status, story.body.code]).toEqual([422, 'perfil-so-com-uma-foto']);
    const video = await videoGuardado(e, armazem);
    const comVideo = await novo(e, { photo_id: video.id, channels: [{ channel: 'instagram', text: LEGENDA }, { channel: 'google', text: TEXTO_DO_PERFIL }] });
    expect([comVideo.status, comVideo.body.code]).toEqual([422, 'perfil-so-com-uma-foto']);
    // A foto pequena: menos de 250 px no lado menor, ou menos de 10.240 bytes.
    const estreita = await fotoPronta(e, { largura: 1200, altura: 249 });
    expect((await novo(e, { photo_id: estreita.id, channels: [{ channel: 'google', text: TEXTO_DO_PERFIL }] })).body.code).toBe('foto-pequena-para-o-google');
    const leve = await fotoPronta(e, { largura: 1200, altura: 900 });
    await ownerQuery(`update liame.brand_photo set bytes = 10239 where id = $1`, [leve.id]);
    expect((await novo(e, { photo_id: leve.id, channels: [{ channel: 'google', text: TEXTO_DO_PERFIL }] })).body.code).toBe('foto-pequena-para-o-google');
    // Só no Instagram, a mesma foto pequena passa: a régua é do Perfil.
    expect((await novo(e, { photo_id: leve.id, channels: [{ channel: 'instagram', text: LEGENDA }] })).status).toBe(201);
    const justa = await fotoPronta(e, { largura: 1200, altura: 250 });
    await ownerQuery(`update liame.brand_photo set bytes = 10240 where id = $1`, [justa.id]);
    // O texto até 1.500 caracteres.
    const longo = await novo(e, { photo_id: justa.id, channels: [{ channel: 'google', text: 'a'.repeat(1501) }] });
    expect([longo.status, longo.body.code, longo.body.detail]).toEqual([422, 'texto-longo-demais', 'O texto do Perfil no Google passa de 1.500 caracteres.']);
    expect((await novo(e, { photo_id: justa.id, channels: [{ channel: 'google', text: 'a'.repeat(1500) }] })).status).toBe(201);
    // Nada disso chamou o Google.
    expect(google.vistos).toHaveLength(0);
  });

  it('a Agenda mostra o Perfil só com a função e a loja ligadas', async () => {
    const canaisDa = async (e: EmpresaComCanais) =>
      (await api.call('GET', `/v1/posts?brand_id=${e.brandId}&from=${diaEmSaoPaulo(0)}&to=${diaEmSaoPaulo(7)}`, { cookie: e.cookie })).body.channels as Array<{
        channel: string;
        accounts: Array<{ id: string; name: string }>;
      }>;
    const com = await comOPerfil('Brasa Agenda Com Perfil');
    expect(await canaisDa(com)).toEqual([
      { channel: 'instagram', accounts: [{ id: com.instagram!.id, name: '@casabrasa' }] },
      { channel: 'facebook', accounts: [] },
      { channel: 'google', accounts: [{ id: com.perfil!.id, name: 'Casa Brasa Centro' }] },
    ]);
    const semLoja = await comOPerfil('Brasa Agenda Sem Loja', { loja: false });
    expect((await canaisDa(semLoja)).map((c) => c.channel)).toEqual(['instagram', 'facebook']);
    const semFuncao = await comOPerfil('Brasa Agenda Sem Funcao', { funcao: false });
    expect((await canaisDa(semFuncao)).map((c) => c.channel)).toEqual(['instagram', 'facebook']);
  });

  it('a migration 0195: o canal google, o id do post na rede até 300 e a capacidade local_posts, só pelo trilho', async () => {
    const defs = await ownerQuery<{ conname: string; def: string }>(
      `select conname, pg_get_constraintdef(oid) as def from pg_constraint
        where conrelid = 'liame.social_post_channel'::regclass and conname in ('social_post_channel_channel_check', 'social_post_channel_external_id_check')
        order by conname collate "C"`,
    );
    expect(defs.map((d) => d.conname)).toEqual(['social_post_channel_channel_check', 'social_post_channel_external_id_check']);
    expect(defs[0]!.def).toContain("'google'");
    expect(defs[0]!.def).not.toContain("'threads'");
    expect(defs[1]!.def).toContain('300');
    const [cap] = await ownerQuery<{ api_version: string; read: boolean; write: boolean; required_scope: string[]; source_url: string }>(
      `select api_version, read, write, required_scope, source_url from liame.connector_capability where provider = 'google_business' and capability = 'local_posts'`,
    );
    expect(cap).toEqual({
      api_version: 'v4',
      read: true,
      write: true,
      required_scope: [ESCOPO_DO_PERFIL],
      source_url: 'https://developers.google.com/my-business/reference/rest/v4/accounts.locations.localPosts',
    });
    // O id do post na rede: 300 cabe, 301 não.
    const e = await comOPerfil('Brasa Perfil Migration', { instagram: false });
    const foto = await fotoGuardada(e, armazem, { largura: 1200, altura: 1200 });
    const { post } = await postAprovado(e, foto.id, [{ channel: 'google', text: TEXTO_DO_PERFIL }]);
    const nome = (n: number) => `${e.perfil!.conta}/${e.perfil!.loja}/localPosts/`.padEnd(n, 'x');
    await ownerQuery(`update liame.social_post_channel set external_id = $2 where post_id = $1 and channel = 'google'`, [post, nome(300)]);
    await expect(ownerQuery(`update liame.social_post_channel set external_id = $2 where post_id = $1 and channel = 'google'`, [post, nome(301)])).rejects.toThrow(
      /social_post_channel_external_id_check/,
    );
  });
});
