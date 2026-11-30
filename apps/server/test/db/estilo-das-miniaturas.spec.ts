import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { ContentStyleResponse, type VisualIdentityResponse } from '@liame/contracts';
import { type Database, runMigrations } from '@liame/database';
import { MockLanguageModelV4 } from 'ai/test';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AiGateway } from '../../src/ai/gateway.js';
import { medidasDoJpeg } from '../../src/ai/imagens.js';
import { ModelosIa } from '../../src/ai/modelos.js';
import { custoMicros } from '../../src/ai/precos.js';
import { DescricaoDoEstilo, estiloDaResposta, observacoesDoEstilo, type RespostaDoEstilo, TAREFA_ESTILO_DAS_MINIATURAS, WORKFLOW_DO_ESTILO } from '../../src/ai/social/estilo.js';
import { APP_CONFIG } from '../../src/config.js';
import { tokensMaximosDaLeitura } from '../../src/conteudo/estilo-das-miniaturas.js';
import { DATABASE } from '../../src/database/database.module.js';
import { FlagService } from '../../src/flags/flag.service.js';
import { EstiloDasMiniaturasRotina } from '../../src/worker/estilo-das-miniaturas.service.js';
import { enableMfa, ownerQuery, PASSWORD, resetIpRateLimits, signupAndLogin, startApi, type TestApi, TERMOS, tokenFrom, uniqueEmail } from '../helpers/api.js';
import { arte } from '../helpers/artes-de-mentira.js';
import { ligarIa, ModelosDeTeste, responde, uso } from '../helpers/ia.js';
import { ligarFlagDaEmpresa } from '../helpers/meta-de-mentira.js';
import { hasDb, OWNER_URL } from './env.js';

// O estilo das miniaturas com IA (plano de conteúdo, PC2, parte 4; §5.3; D-PC-7 e D-PC-33; migration 0180), contra
// Postgres, sem a Meta e sem modelo de verdade: o download é de mentira (as artes geradas pelo sharp) e o modelo é o
// simulado do AI SDK. O que se prova aqui:
//   - com a função `plano_conteudo` desligada, a rota diz o motivo e ligar é 409; o preço aparece desde o começo;
//   - quem não é Dono nem Administrador vê (sem os botões) e não liga, não desliga nem pede "Ler de novo" (403);
//   - ligar põe a leitura na fila, com a auditoria do preço visto e do calculado; ligar de novo não muda nada;
//   - sem a rota de modelo da tarefa, a leitura fica "ainda não liberada": nada é baixado, nenhuma chamada, nenhum custo;
//   - com a rota (de teste), as miniaturas escolhidas vão ao modelo reduzidas a 512 px, a descrição conferida é guardada
//     com os posts de cada item, o custo é anotado, a identidade proposta ganha as observações e a próxima leitura sai em
//     30 dias; o preço estimado passa a ser o do modelo da rota;
//   - "Ler de novo": antes da semana, 409 com a data; depois, na fila; com a leitura a caminho, 409;
//   - a descrição recusada (o número inventado) conta como recusa, anota o custo, tenta de novo uma vez e, na segunda,
//     falha até a releitura dos 30 dias, sem perder a descrição de antes;
//   - desligar no meio da leitura: a leitura velha não sobrescreve; desligar apaga a descrição e tira as observações da
//     proposta (a hora da leitura pedida e o custo ficam); ligar de novo na mesma semana espera a semana;
//   - as regras da tabela nova (V119).

const META = 'https://scontent-gru2-1.cdninstagram.com';
const LAYOUT = '7f8080'.repeat(16);
const GRADE = `${'0'.repeat(24)}${'1'.repeat(12)}`;
const SEM_TEXTO = '0'.repeat(36);
const MODELO_DO_TESTE = 'estilo_das_miniaturas_teste';
const HORA = 3_600_000;
const DIA = 24 * HORA;

/** A resposta boa: cita só as referências que a escolha sempre tem (de M-A a M-F). */
const BOA: RespostaDoEstilo = {
  estilo: [
    { aspecto: 'luz', texto: 'Luz quente e baixa, com o fundo escuro.', miniaturas: ['M-A', 'M-B'] },
    { aspecto: 'enquadramento', texto: 'O lanche de perto e de frente.', miniaturas: ['M-B'] },
    { aspecto: 'close_do_produto', texto: 'O queijo escorrendo em primeiro plano.', miniaturas: ['M-A'] },
    { aspecto: 'pessoas', texto: 'Pessoas quase não aparecem.', miniaturas: ['M-C'] },
    { aspecto: 'ambiente', texto: 'A chapa e o balcão escuro.', miniaturas: ['M-E'] },
  ],
  temas: [
    { tema: 'produto', frequencia: 'quase_sempre', texto: 'O lanche em quase todo post.', miniaturas: ['M-A', 'M-B'] },
    { tema: 'promocao', frequencia: 'as_vezes', texto: 'O preço na faixa vermelha.', miniaturas: ['M-F'] },
    { tema: 'bastidor', frequencia: 'raramente', texto: 'O preparo na chapa.', miniaturas: ['M-C'] },
    { tema: 'cliente', frequencia: 'nunca', texto: 'Clientes não aparecem.', miniaturas: [] },
    { tema: 'data', frequencia: 'nunca', texto: 'Sem posts de datas.', miniaturas: [] },
  ],
  tom_das_legendas: { texto: 'Curto e brincalhão, com emoji e pergunta.', miniaturas: ['M-A', 'M-B'] },
  jeito_da_marca: { texto: 'O exagero do lanche de perto se repete nos posts mais enviados.', miniaturas: ['M-A', 'M-B'] },
};
const COM_NUMERO: RespostaDoEstilo = { ...BOA, jeito_da_marca: { texto: 'Em 83% dos posts o lanche aparece de perto.', miniaturas: ['M-A'] } };

type Linha = {
  enabled: boolean;
  status: string;
  reason: string | null;
  next_at: Date | null;
  reserved_at: Date | null;
  attempts: number;
  asked_at: Date | null;
  requested_by: string | null;
  description: unknown;
  described_at: Date | null;
  media: Array<{ id: string; reason: string }> | null;
  cost_usd_micros: string | null;
  cost_at: Date | null;
  usage_id: string | null;
  prompt_version: string | null;
};

describe.skipIf(!hasDb)('o estilo das miniaturas com IA: as rotas e a rotina (PC2, parte 4)', () => {
  let api: TestApi;
  let database: Database;
  let flags: FlagService;
  let modelos: ModelosDeTeste;
  let rotina: EstiloDasMiniaturasRotina;
  let cookie = '';
  let gestor = '';
  let tenantId = '';
  let brandId = '';
  let userId = '';
  const contaIg = randomUUID();
  const scope = () => ({ tenantIds: [tenantId] });
  const baixados: string[] = [];
  const artes = new Map<string, Buffer>();
  const baixar = async (endereco: string): Promise<Buffer> => {
    const caminho = new URL(endereco).pathname;
    baixados.push(caminho);
    const n = Number(caminho.split('/').at(-1)!.replace('post', '').replace('.jpg', ''));
    if (!artes.has(caminho)) artes.set(caminho, await arte(n % 2 ? 'faixa' : 'foto', n, 900));
    return artes.get(caminho)!;
  };

  const ver = async (c = cookie): Promise<ContentStyleResponse> => {
    const r = await api.call('GET', `/v1/content/instagram-xray/style?brand_id=${brandId}`, { cookie: c });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(ContentStyleResponse.safeParse(r.body).success, JSON.stringify(r.body)).toBe(true);
    return r.body as ContentStyleResponse;
  };
  const ligar = (c = cookie, visto: string | null = '123456') => api.call('POST', '/v1/content/instagram-xray/style/enable', { cookie: c, body: { brand_id: brandId, seen_estimate_usd_micros: visto } });
  const desligar = (c = cookie) => api.call('POST', '/v1/content/instagram-xray/style/disable', { cookie: c, body: { brand_id: brandId } });
  const lerDeNovo = (c = cookie) => api.call('POST', '/v1/content/instagram-xray/style/read-again', { cookie: c, body: { brand_id: brandId } });
  const linha = async (): Promise<Linha> =>
    (
      await ownerQuery<Linha>(
        `select enabled, status, reason, next_at, reserved_at, attempts, asked_at, requested_by, description, described_at, media,
                cost_usd_micros::text as cost_usd_micros, cost_at, usage_id, prompt_version
           from liame.instagram_style_description where brand_id = $1`,
        [brandId],
      )
    )[0]!;
  /** A fila vencida agora (o teste não espera o relógio). */
  const venceAgora = () => ownerQuery(`update liame.instagram_style_description set next_at = now() - interval '1 second' where brand_id = $1`, [brandId]);
  const identidade = async (): Promise<VisualIdentityResponse> => {
    const r = await api.call('GET', `/v1/brand-dossier/visual-identity?brand_id=${brandId}`, { cookie });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body as VisualIdentityResponse;
  };
  const semRota = () => ownerQuery(`update liame.ai_model_route set status = 'aposentada' where task = $1 and status = 'ativa'`, [TAREFA_ESTILO_DAS_MINIATURAS]);
  /** A rota de teste da tarefa (uma versão nova a cada vez: a do teste anterior fica aposentada), com o modelo simulado. */
  async function comRota(mock: MockLanguageModelV4): Promise<void> {
    await semRota();
    await ownerQuery(
      `insert into liame.ai_model_price (id, provider, model, valid_from, input_usd_micros_per_mtok, output_usd_micros_per_mtok, cache_read_usd_micros_per_mtok,
                                         cache_write_5m_usd_micros_per_mtok, cache_write_1h_usd_micros_per_mtok, source, checked_on)
       values (gen_random_uuid(), 'teste', $1, date '2026-01-01', 4000000, 20000000, 400000, 5000000, 8000000, 'teste automatizado', current_date)
       on conflict (provider, model, valid_from) do nothing`,
      [MODELO_DO_TESTE],
    );
    await ownerQuery(
      `insert into liame.ai_model_route (id, task, version, status, purpose, provider, model, max_output_tokens, timeout_ms, max_cost_usd_micros, created_by, deployed_at)
       values (gen_random_uuid(), $1, (select coalesce(max(version), 0) + 1 from liame.ai_model_route where task = $1), 'ativa', 'analise', 'teste', $2, 3000, 30000, 1000000, 'testes', now())`,
      [TAREFA_ESTILO_DAS_MINIATURAS, MODELO_DO_TESTE],
    );
    modelos.porChave.set(`teste/${MODELO_DO_TESTE}`, mock);
  }
  const usos = () => ownerQuery<{ n: number }>(`select count(*)::int as n from liame.ai_usage where tenant_id = $1 and task = $2`, [tenantId, TAREFA_ESTILO_DAS_MINIATURAS]);

  async function membro(role: string): Promise<string> {
    const email = uniqueEmail(`estilo-${role}`);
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
    flags = api.app.get(FlagService);
    modelos = new ModelosDeTeste(api.app.get(APP_CONFIG));
    api.app.get(ModelosIa).modelo = (provider, model) => modelos.modelo(provider, model);
    rotina = new EstiloDasMiniaturasRotina(database, flags, api.app.get(AiGateway));
    rotina.dependencias = { ...rotina.dependencias, baixar };
    const s = await signupAndLogin(api, undefined, 'Estilo das miniaturas');
    cookie = s.cookie;
    await enableMfa(api, cookie);
    tenantId = s.me.active_organization_id as string;
    userId = s.me.user.id as string;
    brandId = (await ownerQuery<{ id: string }>(`select id from liame.brand where tenant_id = $1 limit 1`, [tenantId]))[0]!.id;
    gestor = await membro('gestor');
    await ligarIa(flags, tenantId);
    await ownerQuery(
      `insert into liame.connected_account (id, tenant_id, brand_id, provider, external_id, name, currency, timezone) values ($1, $2, $3, 'instagram', $4, '@misterburgers', 'BRL', 'America/Sao_Paulo')`,
      [contaIg, tenantId, brandId, `ig-${randomUUID().slice(0, 8)}`],
    );
    // Doze posts lidos, com os números e a leitura da imagem (como a rotina da parte 1 grava): o engajamento cresce com o número.
    for (let n = 1; n <= 12; n++) {
      await ownerQuery(
        `insert into liame.instagram_media (connected_account_id, tenant_id, brand_id, media_id, kind, caption, permalink, thumbnail_url, published_at, reach, shares, saved, comments, metrics_read_at)
         values ($1, $2, $3, $4, 'foto', $5, $6, $7, now() - make_interval(days => $8), 1000, $9, 0, 2, now())`,
        [contaIg, tenantId, brandId, `post${n}`, `Olha o post ${n} 🍔 Quem pede? Valeu, @cliente${n}!`, `https://www.instagram.com/p/post${n}/`, `${META}/v/t51.29350-15/post${n}.jpg?oh=00_A`, 3 + n, n * 3],
      );
      await ownerQuery(
        `insert into liame.instagram_media_image (connected_account_id, media_id, tenant_id, brand_id, source, status, colors, phash, layout, text_grid, text_pct, text_lines, has_price, read_at)
         values ($1, $2, $3, $4, $5, 'lido', $6::jsonb, $7, $8, $9, $10, 1, $11, now())`,
        [
          contaIg,
          `post${n}`,
          tenantId,
          brandId,
          `/v/t51.29350-15/post${n}.jpg`,
          JSON.stringify([
            { hex: '#1c1a17', weight: 0.45 },
            { hex: '#c8232c', weight: 0.25 },
            { hex: '#f2b233', weight: 0.2 },
            { hex: '#ffffff', weight: 0.1 },
          ]),
          n.toString(16).padStart(16, '0'),
          LAYOUT,
          n % 2 ? GRADE : SEM_TEXTO,
          n % 2 ? 33 : 0,
          n % 2 === 1,
        ],
      );
    }
  }, 120_000);
  beforeEach(resetIpRateLimits);
  afterAll(async () => {
    await semRota();
    await ligarFlagDaEmpresa(api, 'plano_conteudo', tenantId, false);
    await api?.close();
  });

  it('desligada pela Liame: a rota diz o motivo, com o preço da tabela; ligar é 409; a marca de fora é 404', async () => {
    await semRota();
    const r = await ver();
    expect(r).toMatchObject({ availability: { status: 'desligado_pela_liame' }, enabled: false, situation: 'desligada', reason: null, description: null, can_edit: true, measured: null, last_reading: null });
    // Sem a rota, o preço é o do modelo mais caro da tabela do Liame (o maior pedido possível): "até".
    expect(r.estimate?.basis).toBe('tabela');
    expect(BigInt(r.estimate!.usd_micros) > 0n).toBe(true);
    const n = await ligar();
    expect(n.status, JSON.stringify(n.body)).toBe(409);
    expect((n.body as { code: string }).code).toBe('funcao-desligada');
    expect((await api.call('GET', `/v1/content/instagram-xray/style?brand_id=${randomUUID()}`, { cookie })).status).toBe(404);
  });

  it('quem não é Dono nem Administrador vê, sem poder ligar, desligar nem pedir "Ler de novo"', async () => {
    await ligarFlagDaEmpresa(api, 'plano_conteudo', tenantId, true);
    expect(await ver(gestor)).toMatchObject({ availability: { status: 'disponivel' }, can_edit: false, enabled: false });
    expect((await ligar(gestor)).status).toBe(403);
    expect((await desligar(gestor)).status).toBe(403);
    expect((await lerDeNovo(gestor)).status).toBe(403);
    expect((await ownerQuery(`select 1 from liame.instagram_style_description where brand_id = $1`, [brandId])).length).toBe(0);
  });

  it('ligar: a leitura na fila agora, com a auditoria do preço visto e do calculado; ligar de novo não muda nada', async () => {
    const antes = Date.now();
    const r = await ligar();
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ enabled: true, situation: 'na_fila', description: null, enabled_by: { id: userId } });
    const l = await linha();
    expect(l).toMatchObject({ enabled: true, status: 'na_fila', attempts: 0, requested_by: userId });
    expect(Math.abs(l.next_at!.getTime() - antes)).toBeLessThan(60_000);
    expect(l.asked_at!.getTime()).toBe(l.next_at!.getTime());
    const audit = await ownerQuery<{ after: Record<string, unknown> }>(
      `select after from liame.audit_event where tenant_id = $1 and action = 'conteudo.estilo_ligar' order by chain_seq desc limit 1`,
      [tenantId],
    );
    expect(audit[0]!.after).toMatchObject({ brand_id: brandId, enabled: true, seen_estimate_usd_micros: '123456', estimate_basis: 'tabela' });
    expect(BigInt(audit[0]!.after.estimate_usd_micros as string) > 0n).toBe(true);
    const de_novo = await ligar();
    expect(de_novo.status).toBe(200);
    expect((await linha()).next_at!.getTime()).toBe(l.next_at!.getTime());
  });

  it('sem a rota de modelo da tarefa: "ainda não liberada", sem baixar nada, sem chamada e sem custo', async () => {
    await semRota();
    baixados.length = 0;
    const vezes = await rotina.executarLote(5, scope());
    expect(vezes).toEqual([{ brandId, tenantId, situacao: 'nao_liberada', motivo: 'sem_rota' }]);
    expect(baixados).toEqual([]);
    expect((await usos())[0]!.n).toBe(0);
    const l = await linha();
    expect(l).toMatchObject({ status: 'nao_liberada', reason: 'sem_rota', reserved_at: null, attempts: 0, cost_usd_micros: null, description: null });
    expect(l.next_at!.getTime() - Date.now()).toBeGreaterThan(5 * HORA);
    expect(await ver()).toMatchObject({ situation: 'nao_liberada', reason: 'sem_rota', enabled: true });
    // Esperando, a rota não o pega de novo antes da hora.
    expect(await rotina.executarLote(5, scope())).toEqual([]);
  });

  it('com a rota: as miniaturas reduzidas vão ao modelo, a descrição conferida é guardada com os posts, o custo é anotado e a identidade ganha as observações', async () => {
    const mock = responde(JSON.stringify(BOA), uso(20_000, 900));
    await comRota(mock);
    await venceAgora();
    baixados.length = 0;
    const vezes = await rotina.executarLote(5, scope());
    expect(vezes).toEqual([{ brandId, tenantId, situacao: 'pronta' }]);
    // Os doze posts têm a imagem lida e a miniatura: todos vão, uma vez cada, reduzidos a 512 px, em JPEG.
    expect([...new Set(baixados)].length).toBe(12);
    expect(baixados.length).toBe(12);
    expect(mock.doGenerateCalls).toHaveLength(1);
    type Parte = { type: string; mediaType?: string; data?: unknown };
    const partes: Parte[] = mock.doGenerateCalls[0]!.prompt.flatMap((m) => (Array.isArray(m.content) ? (m.content as Parte[]) : []));
    const imagens = partes.filter((p) => p.type === 'file');
    expect(imagens).toHaveLength(12);
    for (const p of imagens) {
      expect(p.mediaType).toBe('image/jpeg');
      // O SDK entrega ao modelo a parte `{ type: 'data', data }`, com os bytes ou o base64 deles: os dois viram bytes aqui.
      const dados = p.data as { type?: string; data?: unknown };
      const bytes = dados.type !== 'data' ? null : dados.data instanceof Uint8Array ? dados.data : typeof dados.data === 'string' ? Buffer.from(dados.data, 'base64') : null;
      expect(bytes, JSON.stringify(Object.keys(dados))).not.toBeNull();
      const m = medidasDoJpeg(bytes!);
      expect(m, `${bytes!.slice(0, 4).join(',')}`).not.toBeNull();
      expect(Math.max(m!.largura, m!.altura)).toBeLessThanOrEqual(512);
    }
    // O contexto leva os números do código e a legenda sem o @ do cliente; o id do post não vai.
    const instrucoes = JSON.stringify(mock.doGenerateCalls[0]!.prompt);
    expect(instrucoes).toContain('um dos 5 que mais trouxeram envios e salvos por mil alcançados');
    expect(instrucoes).toContain('Valeu, um perfil!');
    expect(instrucoes).not.toContain('@cliente');
    expect(instrucoes).not.toContain('post12');

    const l = await linha();
    expect(l).toMatchObject({ status: 'pronta', reason: null, reserved_at: null, attempts: 0, requested_by: null, prompt_version: 'social.estilo@1' });
    const desc = DescricaoDoEstilo.parse(l.description);
    // Os melhores primeiro: o post 12 (o de maior engajamento) é a M-A.
    expect(desc.style[0]!.media).toEqual(['post12', 'post11']);
    expect(l.media).toHaveLength(12);
    expect(l.media!.slice(0, 5).map((m) => m.reason)).toEqual(['melhor', 'melhor', 'melhor', 'melhor', 'melhor']);
    expect(Math.abs(l.next_at!.getTime() - (l.described_at!.getTime() + 30 * DIA))).toBeLessThan(1000);
    const custo = custoMicros({ input: 4_000_000n, output: 20_000_000n, cacheRead: 400_000n, cacheWrite5m: 5_000_000n, cacheWrite1h: 8_000_000n }, { input: 20_000, cacheRead: 0, cacheWrite: 0, output: 900, reasoning: 0 }, { geo: 'global' });
    expect(l.cost_usd_micros).toBe(custo.toString());
    const uso1 = await ownerQuery<{ workflow: string; user_id: string | null; answered: boolean; cost: string }>(
      `select workflow, user_id, answered, cost_usd_micros::text as cost from liame.ai_usage where id = $1`,
      [l.usage_id],
    );
    expect(uso1[0]).toEqual({ workflow: WORKFLOW_DO_ESTILO, user_id: userId, answered: true, cost: custo.toString() });

    const r = await ver();
    expect(r).toMatchObject({ situation: 'pronta', enabled: true, last_reading: { cost_usd_micros: custo.toString() }, measured: { usd_micros: custo.toString(), readings: 1 } });
    expect(r.description!.miniatures).toBe(12);
    expect(r.description!.style[0]!.media).toEqual([
      { id: 'post12', permalink: 'https://www.instagram.com/p/post12/', published_at: expect.any(String) },
      { id: 'post11', permalink: 'https://www.instagram.com/p/post11/', published_at: expect.any(String) },
    ]);
    expect(r.description!.themes.find((t) => t.theme === 'cliente')).toMatchObject({ frequency: 'nunca', media: [] });
    // "Ler de novo" libera uma semana depois da leitura pedida ao ligar.
    expect(new Date(r.read_again_from!).getTime() - l.asked_at!.getTime()).toBe(7 * DIA);
    // O preço estimado agora é o do modelo da rota (o maior pedido possível, com a saída da rota).
    expect(r.estimate).toEqual({ usd_micros: custoMicros({ input: 4_000_000n, output: 20_000_000n, cacheRead: 400_000n, cacheWrite5m: 5_000_000n, cacheWrite1h: 8_000_000n }, tokensMaximosDaLeitura(3000), { geo: 'global' }).toString(), basis: 'rota' });

    // A identidade proposta ganha as observações da descrição, com o item delas no fim.
    const id = await identidade();
    expect(id.proposal!.identity.notes).toBe(observacoesDoEstilo(desc));
    const ultimo = id.proposal!.items.at(-1)!;
    expect(ultimo.text.startsWith('Observações de estilo: O jeito da marca:')).toBe(true);
    expect(ultimo.why).toContain('a descrição do estilo pela IA');
  });

  it('"Ler de novo": antes da semana, 409 com a data; depois, na fila; com a leitura a caminho, 409', async () => {
    const cedo = await lerDeNovo();
    expect(cedo.status, JSON.stringify(cedo.body)).toBe(409);
    expect(cedo.body).toMatchObject({ code: 'ler-de-novo-depois' });
    expect((cedo.body as { detail: string }).detail).toMatch(/^Dá para pedir de novo a partir de \d{2}\/\d{2} às \d{2}:\d{2}\.$/);
    await ownerQuery(`update liame.instagram_style_description set asked_at = asked_at - interval '8 days' where brand_id = $1`, [brandId]);
    const ok = await lerDeNovo();
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body).toMatchObject({ situation: 'na_fila' });
    const l = await linha();
    expect(l).toMatchObject({ status: 'na_fila', requested_by: userId, attempts: 0 });
    expect(Math.abs(l.asked_at!.getTime() - Date.now())).toBeLessThan(60_000);
    // A descrição de antes fica na tela enquanto a leitura nova não chega.
    expect((await ver()).description).not.toBeNull();
    const deNovo = await lerDeNovo();
    expect(deNovo.status).toBe(409);
    expect(deNovo.body).toMatchObject({ code: 'leitura-em-andamento' });
  });

  it('a descrição com número inventado: a recusa conta, o custo é anotado, uma tentativa a mais em 1 hora; a segunda falha até a releitura, com a descrição de antes guardada', async () => {
    const descricaoDeAntes = (await linha()).description;
    const mock = responde(JSON.stringify(COM_NUMERO), uso(20_000, 900));
    modelos.porChave.set(`teste/${MODELO_DO_TESTE}`, mock);
    const recusasAntes = (await ownerQuery<{ n: number }>(`select count(*)::int as n from liame.ai_refusal where tenant_id = $1 and workflow = $2`, [tenantId, WORKFLOW_DO_ESTILO]))[0]!.n;
    expect(await rotina.executarLote(5, scope())).toEqual([{ brandId, tenantId, situacao: 'na_fila', motivo: 'numero_fora' }]);
    let l = await linha();
    expect(l).toMatchObject({ status: 'na_fila', reason: 'numero_fora', attempts: 1, description: descricaoDeAntes });
    expect(l.cost_usd_micros).not.toBeNull();
    expect(l.next_at!.getTime() - Date.now()).toBeGreaterThan(50 * 60_000);
    const recusas = await ownerQuery<{ member: string; kind: string }>(`select member, kind from liame.ai_refusal where tenant_id = $1 and workflow = $2 order by created_at desc limit 1`, [tenantId, WORKFLOW_DO_ESTILO]);
    expect(recusas[0]).toEqual({ member: 'social', kind: 'numero_fora' });
    // A segunda: falhou, até a releitura dos 30 dias (ou um "Ler de novo" depois da semana).
    await venceAgora();
    expect(await rotina.executarLote(5, scope())).toEqual([{ brandId, tenantId, situacao: 'falhou', motivo: 'numero_fora' }]);
    l = await linha();
    expect(l).toMatchObject({ status: 'falhou', reason: 'numero_fora', attempts: 0, description: descricaoDeAntes });
    expect(l.next_at!.getTime() - Date.now()).toBeGreaterThan(29 * DIA);
    expect((await ownerQuery<{ n: number }>(`select count(*)::int as n from liame.ai_refusal where tenant_id = $1 and workflow = $2`, [tenantId, WORKFLOW_DO_ESTILO]))[0]!.n).toBe(recusasAntes + 2);
    expect(await ver()).toMatchObject({ situation: 'falhou', reason: 'numero_fora' });
  });

  it('desligar no meio da leitura: a leitura velha não grava por cima; a descrição sai, as observações saem da proposta e ligar de novo espera a semana', async () => {
    // O modelo demora: no meio da chamada, a pessoa desliga.
    const mock = new MockLanguageModelV4({
      doGenerate: async () => {
        const r = await desligar();
        expect(r.status, JSON.stringify(r.body)).toBe(200);
        return { content: [{ type: 'text' as const, text: JSON.stringify(BOA) }], finishReason: { unified: 'stop' as const, raw: undefined }, usage: uso(20_000, 900), warnings: [] };
      },
    });
    modelos.porChave.set(`teste/${MODELO_DO_TESTE}`, mock);
    // A proposta com as observações da IA existe antes de desligar.
    const antes = await identidade();
    expect(antes.proposal!.identity.notes).not.toBe('');
    await ownerQuery(`update liame.instagram_style_description set status = 'na_fila', reason = null, next_at = now() - interval '1 second' where brand_id = $1`, [brandId]);
    expect(await rotina.executarLote(5, scope())).toEqual([{ brandId, tenantId, situacao: 'ocupada' }]);
    const l = await linha();
    expect(l).toMatchObject({ enabled: false, status: 'desligada', next_at: null, description: null, described_at: null, media: null, requested_by: null });
    // Ficam a hora da última leitura pedida e o custo (o preço medido e a regra da semana).
    expect(l.asked_at).not.toBeNull();
    expect(l.cost_usd_micros).not.toBeNull();
    const audit = await ownerQuery<{ after: Record<string, unknown> }>(`select after from liame.audit_event where tenant_id = $1 and action = 'conteudo.estilo_desligar' order by chain_seq desc limit 1`, [tenantId]);
    expect(audit[0]!.after).toMatchObject({ brand_id: brandId, enabled: false, proposals_replaced: 1 });
    expect(await ver()).toMatchObject({ enabled: false, situation: 'desligada', description: null, last_reading: { cost_usd_micros: l.cost_usd_micros } });
    // A proposta volta sem as observações e sem o item delas.
    const depois = await identidade();
    expect(depois.proposal!.identity.notes).toBe('');
    expect(depois.proposal!.items.some((i) => i.text.startsWith('Observações de estilo'))).toBe(false);
    // Desligada, "Ler de novo" é 409.
    expect((await lerDeNovo()).body).toMatchObject({ code: 'descricao-desligada' });
    // Ligar de novo na mesma semana: a leitura espera a semana da última leitura pedida.
    const r = await ligar(cookie, null);
    expect(r.status).toBe(200);
    const religada = await linha();
    expect(religada.next_at!.getTime()).toBe(l.asked_at!.getTime() + 7 * DIA);
    expect(religada.asked_at!.getTime()).toBe(religada.next_at!.getTime());
    expect(await rotina.executarLote(5, scope())).toEqual([]);
  });

  it('a IA desligada na empresa: a leitura espera, sem baixar nada', async () => {
    await venceAgora();
    await ownerQuery(`delete from liame.feature_flag_rule where flag_key = 'ia' and scope_type = 'tenant' and scope_id = $1`, [tenantId]);
    flags.invalidate();
    baixados.length = 0;
    expect(await rotina.executarLote(5, scope())).toEqual([{ brandId, tenantId, situacao: 'esperando', motivo: 'ia_desligada' }]);
    expect(baixados).toEqual([]);
    expect(await linha()).toMatchObject({ status: 'esperando', reason: 'ia_desligada', attempts: 0 });
    await ligarIa(flags, tenantId);
  });

  it('as regras da tabela (V119): cada uma recusa o que não pode e aceita o que pode', async () => {
    const recusa = async (atribuicao: string, regra: string) => {
      await expect(ownerQuery(`update liame.instagram_style_description set ${atribuicao} where brand_id = $1`, [brandId]), regra).rejects.toMatchObject({ code: '23514', constraint: regra });
    };
    // A linha está ligada e esperando (do caso anterior).
    await recusa(`status = 'lendo_agora'`, 'instagram_style_description_situacao');
    await recusa(`enabled = false`, 'instagram_style_description_ligada');
    await recusa(`next_at = null`, 'instagram_style_description_ligada');
    await recusa(`status = 'lendo'`, 'instagram_style_description_reserva');
    await recusa(`reserved_at = now()`, 'instagram_style_description_reserva');
    await recusa(`reason = 'Sem Rota'`, 'instagram_style_description_motivo');
    await recusa(`description = '{}'::jsonb`, 'instagram_style_description_descricao');
    await recusa(`description = '[]'::jsonb, described_at = now()`, 'instagram_style_description_descricao');
    await recusa(`media = '[{"id": "post1", "reason": "melhor"}]'::jsonb`, 'instagram_style_description_miniaturas');
    await recusa(`description = '{}'::jsonb, described_at = now(), media = '[]'::jsonb`, 'instagram_style_description_miniaturas');
    await recusa(`description = '{}'::jsonb, described_at = now(), media = '{}'::jsonb`, 'instagram_style_description_miniaturas');
    await recusa(`cost_at = null`, 'instagram_style_description_custo');
    await recusa(`cost_usd_micros = -1`, 'instagram_style_description_custo');
    await recusa(`prompt_version = '${'p'.repeat(81)}'`, 'instagram_style_description_prompt');
    await recusa(`attempts = 1001`, 'instagram_style_description_tentativas');
    // Os certos: a lendo com a reserva, a pronta com a descrição e as miniaturas (até 30), e a desligada fora da fila.
    await ownerQuery(`update liame.instagram_style_description set status = 'lendo', reserved_at = now() where brand_id = $1`, [brandId]);
    const trinta = JSON.stringify(Array.from({ length: 30 }, (_, i) => ({ id: `post${i}`, reason: 'melhor' })));
    await ownerQuery(`update liame.instagram_style_description set status = 'pronta', reserved_at = null, description = '{}'::jsonb, described_at = now(), media = $2::jsonb where brand_id = $1`, [brandId, trinta]);
    await recusa(`media = '${JSON.stringify(Array.from({ length: 31 }, (_, i) => ({ id: `post${i}`, reason: 'melhor' })))}'::jsonb`, 'instagram_style_description_miniaturas');
    await ownerQuery(
      `update liame.instagram_style_description set enabled = false, status = 'desligada', next_at = null, description = null, described_at = null, media = null where brand_id = $1`,
      [brandId],
    );
    // A conferência pura e a descrição guardada falam a mesma língua (a do contrato da rota).
    const c = estiloDaResposta(BOA, {
      marca: 'x',
      dossie: '',
      fatos: '',
      postsLidos: 6,
      alcanceDaConta: null,
      miniaturas: ['M-A', 'M-B', 'M-C', 'M-D', 'M-E', 'M-F'].map((rotulo, i) => ({ rotulo, id: `p${i}`, motivo: 'recente', formato: 'foto', data: '01/11/2026', alcance: null, engajamento: null, comentarios: null, cores: [], textoNaArte: 0, comPreco: false, modelo: null, legenda: '' })),
    });
    expect(c.ok && DescricaoDoEstilo.safeParse(c.descricao).success).toBe(true);
  });
});
