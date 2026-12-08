import { ContentPlanNichePattern } from '@liame/contracts';
import { describe, expect, it } from 'vitest';
import { ErroConector } from '../src/connectors/cliente-http.js';
import {
  camposDaDescoberta,
  conferirContas,
  ERRO_DA_PROPRIA,
  ERRO_DO_FORMATO,
  ERRO_SEM_NOME,
  erroDoMaximo,
  hashtagsDaLegenda,
  juntarPadroes,
  lerDescoberta,
  mediana,
  nichoDasContas,
  normalizarConta,
  padraoDaConta,
  padraoParaResposta,
  situacaoDoErro,
} from '../src/conteudo/padrao-do-nicho.js';

// A análise do nicho, parte 1 (PC16; `plano-conteudo.md` §18.3 e D-PC-68), as funções puras: as contas do pedido (o "@",
// os espaços, o formato do Instagram, as repetidas, a própria conta, o máximo de 5), a chamada do Business Discovery sem a
// imagem nem o vídeo de outra pessoa, a leitura da resposta (a legenda só dá as hashtags), o padrão de uma conta e das
// contas juntas (formatos, semana, horas no fuso da marca, medianas, curtidas só quando vêm, hashtags) e a situação pela
// recusa da Meta. Os testes de banco (o pedido, o worker, a RLS) estão em `test/db/contas-de-referencia.spec.ts`.

const DIA = 86_400_000;
const AGORA = new Date('2026-12-06T15:00:00Z');
/** Um instante `dias` antes de AGORA, na hora UTC dada. */
const em = (dias: number, horaUtc: number) => Date.UTC(2026, 11, 6 - dias, horaUtc, 0, 0);
const ig = (ms: number) => `${new Date(ms).toISOString().slice(0, 19)}+0000`;

describe('as contas de referência do pedido', () => {
  it('normaliza: sem espaços, sem o "@" da frente e em minúsculas', () => {
    expect(normalizarConta('  @Casa.Brasa_ ')).toBe('casa.brasa_');
    expect(normalizarConta('@Casa Brasa')).toBe('casabrasa');
    expect(normalizarConta('@@burguer\t.rei')).toBe('burguer.rei');
    expect(normalizarConta('   ')).toBe('');
  });

  it('recusa campo a campo o vazio, o fora do formato e a da própria marca; tira as repetidas caladas; o máximo de 5', () => {
    const proprias = new Set(['casabrasa']);
    expect(conferirContas(['', 'casa-brasa', '@Casa Brasa', 'a'.repeat(31), 'cão.burguer', 'smash'], proprias)).toEqual({
      contas: ['smash'],
      erros: [
        { path: 'reference_accounts.0', message: ERRO_SEM_NOME },
        { path: 'reference_accounts.1', message: ERRO_DO_FORMATO },
        { path: 'reference_accounts.2', message: ERRO_DA_PROPRIA },
        { path: 'reference_accounts.3', message: ERRO_DO_FORMATO },
        { path: 'reference_accounts.4', message: ERRO_DO_FORMATO },
      ],
    });
    // As repetidas (com "@", maiúsculas, espaços) somem na ordem do pedido; 30 letras ainda vale.
    expect(conferirContas(['@Burguer.Rei', 'burguer.rei', ' @smash_da_vila ', 'BURGUER.REI', 'a'.repeat(30)], proprias)).toEqual({
      contas: ['burguer.rei', 'smash_da_vila', 'a'.repeat(30)],
      erros: [],
    });
    // Cinco valem; seis, não (contadas depois de tirar as repetidas).
    expect(conferirContas(['a1', 'a2', 'a3', 'a4', 'a5', 'A5'], proprias).erros).toEqual([]);
    expect(conferirContas(['a1', 'a2', 'a3', 'a4', 'a5', 'a6'], proprias).erros).toEqual([{ path: 'reference_accounts', message: erroDoMaximo(6) }]);
    expect(erroDoMaximo(6)).toBe('Até 5 contas de referência: tire 1 conta.');
    expect(erroDoMaximo(8)).toBe('Até 5 contas de referência: tire 3 contas.');
  });
});

describe('a chamada e a leitura do Business Discovery', () => {
  it('pede só os campos do padrão, uma página de 50 posts, nunca a imagem nem o vídeo de outra pessoa', () => {
    const campos = camposDaDescoberta('burguer.rei');
    expect(campos).toBe(
      'business_discovery.username(burguer.rei){username,followers_count,media_count,media.limit(50){media_type,media_product_type,timestamp,comments_count,like_count,view_count,caption}}',
    );
    for (const proibido of ['media_url', 'thumbnail_url', 'children', 'permalink']) expect(campos).not.toContain(proibido);
  });

  it('sem `business_discovery` na resposta, nula (a conta que a Meta não devolve)', () => {
    expect(lerDescoberta({ id: '1784' })).toBeNull();
    expect(lerDescoberta(null)).toBeNull();
    expect(lerDescoberta({ business_discovery: [] })).toBeNull();
  });

  it('lê a conta e os posts: o Story e o anúncio ficam de fora, a curtida escondida é nula, e a legenda não sai daqui', () => {
    const lida = lerDescoberta({
      business_discovery: {
        username: 'burguer.rei',
        followers_count: 12000,
        media_count: 340,
        media: {
          data: [
            { id: '1', media_type: 'VIDEO', media_product_type: 'REELS', timestamp: ig(em(1, 21)), comments_count: 12, like_count: 300, view_count: 4000, caption: 'Sai da chapa #Smash LEGENDA-SECRETA' },
            { id: '2', media_type: 'CAROUSEL_ALBUM', media_product_type: 'FEED', timestamp: ig(em(2, 3)), comments_count: 7, caption: 'Combo #smash #delivery' },
            { id: '3', media_type: 'IMAGE', media_product_type: 'STORY', timestamp: ig(em(1, 9)) },
            { id: '4', media_type: 'IMAGE', media_product_type: 'AD', timestamp: ig(em(1, 9)) },
            { id: '5', media_type: 'IMAGE', media_product_type: 'FEED', timestamp: 'sem data', comments_count: 1 },
            { id: '6', media_type: 'IMAGE', media_product_type: 'FEED', timestamp: ig(em(120, 12)), comments_count: -3 },
          ],
        },
      },
    });
    expect(lida).toEqual({
      usuario: 'burguer.rei',
      seguidores: 12000,
      publicacoes: 340,
      posts: [
        { formato: 'reels', quando: em(1, 21), comentarios: 12, visualizacoes: 4000, curtidas: 300, hashtags: ['smash'] },
        { formato: 'carrossel', quando: em(2, 3), comentarios: 7, visualizacoes: null, curtidas: null, hashtags: ['smash', 'delivery'] },
        { formato: 'foto', quando: em(120, 12), comentarios: null, visualizacoes: null, curtidas: null, hashtags: [] },
      ],
      recebidos: 6,
      maisAntigo: em(120, 12),
    });
    expect(JSON.stringify(lida)).not.toContain('LEGENDA-SECRETA');
  });

  it('as hashtags: letras de qualquer alfabeto, número e sublinhado; uma vez por post; em minúsculas; a legenda acima de 2.200 cortada', () => {
    expect(hashtagsDaLegenda('#Smash #smash #café_da_manhã #123 ## #a-b fim#Vila')).toEqual(['smash', 'café_da_manhã', '123', 'a', 'vila']);
    expect(hashtagsDaLegenda(`${'x'.repeat(2200)} #depois`)).toEqual([]);
    expect(hashtagsDaLegenda(`${'x'.repeat(2190)} #antes`)).toEqual(['antes']);
    expect(hashtagsDaLegenda(`#${'a'.repeat(150)}`)).toEqual(['a'.repeat(100)]);
  });
});

/** Uma conta lida com os posts dados (a página como a Meta a devolveu). */
const conta = (posts: Array<{ f: 'reels' | 'carrossel' | 'foto' | 'video'; q: number; c?: number | null; v?: number | null; l?: number | null; h?: string[] }>, recebidos = posts.length) => ({
  usuario: 'x',
  seguidores: 10,
  publicacoes: posts.length,
  posts: posts.map((p) => ({ formato: p.f, quando: p.q, comentarios: p.c ?? null, visualizacoes: p.v ?? null, curtidas: p.l ?? null, hashtags: p.h ?? [] })),
  recebidos,
  maisAntigo: posts.length ? Math.min(...posts.map((p) => p.q)) : null,
});

describe('o padrão do nicho', () => {
  // A conta A: 4 Reels às 21h UTC, 3 carrosséis às 3h UTC, 3 fotos às 11h UTC (no período) e uma foto de 100 dias atrás.
  const contaA = conta([
    { f: 'reels', q: em(1, 21), c: 10, v: 1000, l: 100, h: ['smash', 'artesanal'] },
    { f: 'reels', q: em(5, 21), c: 20, v: 2000, l: null, h: ['smash', 'artesanal'] },
    { f: 'reels', q: em(9, 21), c: 30, v: 3000, l: 300, h: ['smash', 'artesanal'] },
    { f: 'reels', q: em(13, 21), c: 40, v: 4000, h: ['smash', 'artesanal'] },
    { f: 'carrossel', q: em(2, 3), c: 5, l: 50, h: ['smash'] },
    { f: 'carrossel', q: em(20, 3), c: 7, l: 60, h: ['smash'] },
    { f: 'carrossel', q: em(40, 3), c: 9, l: 70, h: ['smash'] },
    { f: 'foto', q: em(3, 11), c: 1, h: ['delivery'] },
    { f: 'foto', q: em(30, 11), c: 3, h: ['delivery'] },
    { f: 'foto', q: em(80, 11), c: 5, h: ['delivery'] },
    { f: 'foto', q: em(100, 11), c: 999, h: ['velha'] },
  ]);

  it('uma conta: os formatos, os 90 dias, os posts por semana, as horas no fuso da marca, as medianas, as curtidas só quando vêm e as hashtags', () => {
    const g = padraoDaConta(contaA, AGORA, 'Asia/Tokyo');
    expect(g.posts).toBe(10);
    expect(g.janela_dias).toBe(90);
    expect(g.por_semana).toBe(0.8); // 10 posts × 7 / 90 dias
    const r = padraoParaResposta(g);
    expect(ContentPlanNichePattern.parse(r)).toEqual(r);
    expect(r).toEqual({
      posts: 10,
      window_days: 90,
      per_week: 0.8,
      formats: [
        { format: 'reels', posts: 4, share: 0.4, comments: { median: 25, posts: 4 }, views: { median: 2500, posts: 4 }, likes: { median: 200, posts: 2 } },
        { format: 'carrossel', posts: 3, share: 0.3, comments: { median: 7, posts: 3 }, views: { median: null, posts: 0 }, likes: { median: 60, posts: 3 } },
        { format: 'foto', posts: 3, share: 0.3, comments: { median: 3, posts: 3 }, views: { median: null, posts: 0 }, likes: { median: null, posts: 0 } },
      ],
      // Em Tóquio (UTC+9): 21h UTC é 6h; 3h UTC é 12h; 11h UTC é 20h. O empate vai para a faixa mais cedo.
      hours: [
        { from: 6, to: 8, posts: 4, share: 0.4 },
        { from: 12, to: 14, posts: 3, share: 0.3 },
        { from: 20, to: 22, posts: 3, share: 0.3 },
      ],
      hashtags: [
        { tag: 'smash', posts: 7 },
        { tag: 'artesanal', posts: 4 },
        { tag: 'delivery', posts: 3 },
      ],
      timezone: 'Asia/Tokyo',
    });
    // As mesmas horas noutro fuso dão outras faixas: o fuso da marca decide, não o do servidor.
    expect(padraoParaResposta(padraoDaConta(contaA, AGORA, 'America/Sao_Paulo')).hours.map((h) => h.from)).toEqual([18, 0, 8]);
  });

  it('a página cheia (50 posts) mais nova que 90 dias: o período é o que ela cobre', () => {
    // 50 Reels, um a cada 8 horas: o mais antigo há 400 horas (16,7 dias, que viram 17).
    const cheia = conta(Array.from({ length: 50 }, (_, k) => ({ f: 'reels' as const, q: AGORA.getTime() - (k + 1) * 8 * 3_600_000, c: 2, v: 500, h: ['smash', 'vila'] })));
    const g = padraoDaConta(cheia, AGORA, 'Asia/Tokyo');
    expect(g.janela_dias).toBe(17);
    expect(g.por_semana).toBe(20.6); // 50 × 7 / 17
    // A mesma página com 49 posts não está cheia: os 90 dias valem.
    expect(padraoDaConta(conta(cheia.posts.slice(0, 49).map((p) => ({ f: p.formato, q: p.quando }))), AGORA, 'UTC').janela_dias).toBe(90);
  });

  it('as contas juntas: as contagens somadas, o maior período, a média dos posts por semana e as medianas de todos os posts', () => {
    const a = padraoDaConta(contaA, AGORA, 'Asia/Tokyo');
    const b = padraoDaConta(conta(Array.from({ length: 50 }, (_, k) => ({ f: 'reels' as const, q: AGORA.getTime() - (k + 1) * 8 * 3_600_000, c: 2, v: 500, h: ['smash', 'vila'] }))), AGORA, 'Asia/Tokyo');
    const r = padraoParaResposta(juntarPadroes([a, b])!);
    expect(r).toMatchObject({ posts: 60, window_days: 90, per_week: 10.7 });
    expect(r.formats).toEqual([
      // 54 Reels: 50 com 2 comentários e 4 da conta A; a mediana é 2. As curtidas só das 2 que vieram.
      { format: 'reels', posts: 54, share: 0.9, comments: { median: 2, posts: 54 }, views: { median: 500, posts: 54 }, likes: { median: 200, posts: 2 } },
      { format: 'carrossel', posts: 3, share: 0.05, comments: { median: 7, posts: 3 }, views: { median: null, posts: 0 }, likes: { median: 60, posts: 3 } },
      { format: 'foto', posts: 3, share: 0.05, comments: { median: 3, posts: 3 }, views: { median: null, posts: 0 }, likes: { median: null, posts: 0 } },
    ]);
    expect(r.hashtags).toEqual([
      { tag: 'smash', posts: 57 },
      { tag: 'vila', posts: 50 },
      { tag: 'artesanal', posts: 4 },
      { tag: 'delivery', posts: 3 },
    ]);
    expect(juntarPadroes([])).toBeNull();
    expect(juntarPadroes([a])).toBe(a);
  });

  it('a mediana: ímpar, par, vazia (nula, nunca zero) e uma casa decimal', () => {
    expect(mediana([3, 1, 2])).toEqual({ median: 2, posts: 3 });
    expect(mediana([1, 2, 3, 4])).toEqual({ median: 2.5, posts: 4 });
    expect(mediana([])).toEqual({ median: null, posts: 0 });
    expect(mediana([1, 2])).toEqual({ median: 1.5, posts: 2 });
  });

  it('as 10 hashtags mais usadas; no empate, em ordem de letra', () => {
    const posts = Array.from({ length: 12 }, (_, k) => ({ f: 'foto' as const, q: em(k + 1, 12), h: Array.from({ length: 12 - k }, (_, j) => `t${String.fromCharCode(97 + j)}`) }));
    const r = padraoParaResposta(padraoDaConta(conta(posts), AGORA, 'UTC'));
    expect(r.hashtags.map((h) => h.tag)).toEqual(['ta', 'tb', 'tc', 'td', 'te', 'tf', 'tg', 'th', 'ti', 'tj']);
    expect(r.hashtags[0]).toEqual({ tag: 'ta', posts: 12 });
    // O empate: duas com a mesma contagem saem em ordem de letra.
    const empate = padraoParaResposta(padraoDaConta(conta([{ f: 'foto', q: em(1, 12), h: ['zeta', 'alfa'] }]), AGORA, 'UTC'));
    expect(empate.hashtags.map((h) => h.tag)).toEqual(['alfa', 'zeta']);
  });

  it('sem posts no período: zero posts, sem formatos, horas nem hashtags', () => {
    const r = padraoParaResposta(padraoDaConta(conta([{ f: 'foto', q: em(200, 12), h: ['x'] }]), AGORA, 'UTC'));
    expect(r).toEqual({ posts: 0, window_days: 90, per_week: 0, formats: [], hours: [], hashtags: [], timezone: 'UTC' });
  });

  it('um dia inteiro depois do período não conta; o post do futuro não conta', () => {
    const r = padraoDaConta(conta([{ f: 'foto', q: AGORA.getTime() - 90 * DIA }, { f: 'foto', q: AGORA.getTime() + 60_000 }, { f: 'foto', q: AGORA.getTime() - 89 * DIA }]), AGORA, 'UTC');
    expect(r.posts).toBe(1);
  });
});

describe('o padrão que vai ao Estrategista (PC16, parte 2)', () => {
  const FUSO = 'America/Sao_Paulo';
  // A "smash.da.vila": 2 Reels às 21h UTC (18h em São Paulo). A "pizzaria": 1 carrossel às 23h UTC (20h). A "parada": nada no período.
  const vila = padraoDaConta(
    conta([
      { f: 'reels', q: em(1, 21), c: 10, v: 1000, h: ['smash', 'smashdavila', 'burger2x1'] },
      { f: 'reels', q: em(4, 21), c: 20, v: 3000, h: ['smash', 'smashdavila'] },
    ]),
    AGORA,
    FUSO,
  );
  const pizzaria = padraoDaConta(conta([{ f: 'carrossel', q: em(2, 23), c: 4, h: ['pizza'] }]), AGORA, FUSO);
  const parada = padraoDaConta(conta([{ f: 'foto', q: em(200, 12), h: ['velha'] }]), AGORA, FUSO);
  const temas = (lista: Array<[string, number]>) => ({ versao: 1, temas: lista.map(([tema, posts]) => ({ tema, posts })), legendas: 12, descartados: 1 });
  const TODAS = ['smash.da.vila', 'pizzaria', 'parada', 'outra.casa'];

  it('junta as contas usadas: o padrão, os temas e o dia da leitura mais recente no fuso da loja, sem o nome de uma conta nem algarismo', () => {
    const n = nichoDasContas(
      [
        {
          username: 'smash.da.vila',
          pattern: vila,
          themes: temas([
            ['bastidores da chapa', 5],
            ['promoção de 2 por 1', 4],
            ['o smash da vila na rua', 3],
          ]),
          read_at: '2026-12-06T02:30:00Z',
        },
        { username: 'pizzaria', pattern: pizzaria, themes: temas([['Bastidores da chapa', 3], ['família reunida', 3], ['a pizzaria do bairro', 3]]), read_at: new Date('2026-12-05T12:00:00Z') },
      ],
      TODAS,
      FUSO,
    );
    expect(n).not.toBeNull();
    // 02:30 UTC do dia 06 ainda é o dia 05 em São Paulo.
    expect(n!.lidoEm).toBe('2026-12-05');
    expect(n!.contas).toBe(2);
    // O padrão das duas juntas, só sem as hashtags com o nome de uma conta ("smashdavila") ou com algarismo ("burger2x1").
    expect(n!.padrao).toEqual({ ...padraoParaResposta(juntarPadroes([vila, pizzaria])!), hashtags: [{ tag: 'smash', posts: 2 }, { tag: 'pizza', posts: 1 }] });
    expect(n!.padrao.hours).toEqual([
      { from: 18, to: 20, posts: 2, share: 0.67 },
      { from: 20, to: 22, posts: 1, share: 0.33 },
    ]);
    // Os temas das duas juntos (o mesmo assunto vira um, com as contas somadas), sem o que traz o nome de uma conta, mesmo
    // de uma palavra só ("pizzaria"), nem algarismo.
    expect(n!.temas).toEqual([
      { tema: 'bastidores da chapa', contas: 2, posts: 8 },
      { tema: 'família reunida', contas: 1, posts: 3 },
    ]);
    // Nenhum @ sai daqui.
    expect(JSON.stringify(n)).not.toMatch(/smash\.da\.vila|smashdavila|pizzaria|outra\.casa/);
  });

  it('só a conta com padrão, lida e com post no período; sem nenhuma assim, nulo', () => {
    const so = nichoDasContas(
      [
        { username: 'pizzaria', pattern: pizzaria, themes: null, read_at: '2026-12-04T15:00:00Z' },
        { username: 'parada', pattern: parada, themes: temas([['assunto antigo', 3]]), read_at: '2026-12-06T15:00:00Z' },
        { username: 'outra.casa', pattern: null, themes: null, read_at: null },
      ],
      TODAS,
      FUSO,
    );
    // A "parada" (nenhum post no período) não conta, nem a data dela.
    expect(so).toMatchObject({ contas: 1, lidoEm: '2026-12-04', temas: [] });
    expect(so!.padrao.posts).toBe(1);
    expect(nichoDasContas([], TODAS, FUSO)).toBeNull();
    expect(nichoDasContas([{ username: 'parada', pattern: parada, themes: null, read_at: '2026-12-06T15:00:00Z' }], TODAS, FUSO)).toBeNull();
    expect(nichoDasContas([{ username: 'outra.casa', pattern: vila, themes: null, read_at: null }], TODAS, FUSO)).toBeNull();
    // Os temas que o banco não reconhece (outra versão) ficam de fora; o padrão, não.
    expect(nichoDasContas([{ username: 'pizzaria', pattern: pizzaria, themes: { versao: 2, temas: [{ tema: 'x', posts: 3 }] }, read_at: '2026-12-04T15:00:00Z' }], TODAS, FUSO)).toMatchObject({ contas: 1, temas: [] });
  });
});

describe('a situação pela recusa da Meta', () => {
  const recusa = (tipo: ConstructorParameters<typeof ErroConector>[0], codigo: string | null, sub: string | null = null, esperarMs: number | null = null) =>
    new ErroConector(tipo, 'meta_ads', 'x', 400, esperarMs, codigo, { subcodigo: sub });

  it('o limite espera o que a Meta pediu, no mínimo 1 hora', () => {
    expect(situacaoDoErro(recusa('limite', '4', null, 60_000))).toEqual({ situacao: 'limite', codigo: '4', esperaMs: 3_600_000 });
    expect(situacaoDoErro(recusa('limite', '80002', '2446079', 7_200_000))).toEqual({ situacao: 'limite', codigo: '80002/2446079', esperaMs: 7_200_000 });
  });

  it('a autorização e a permissão: sem permissão; a passageira: de novo em 15 minutos', () => {
    expect(situacaoDoErro(recusa('permissao', '10'))).toEqual({ situacao: 'sem_permissao', codigo: '10', esperaMs: 0 });
    expect(situacaoDoErro(recusa('autenticacao', '190', '460'))).toEqual({ situacao: 'sem_permissao', codigo: '190/460', esperaMs: 0 });
    expect(situacaoDoErro(recusa('transitorio', null))).toEqual({ situacao: 'de_novo', codigo: null, esperaMs: 900_000 });
    expect(situacaoDoErro(recusa('circuito_aberto', null))).toEqual({ situacao: 'de_novo', codigo: null, esperaMs: 900_000 });
  });

  it('o código que a referência não traz (a conta que não existe) cai em erro, com o código guardado', () => {
    expect(situacaoDoErro(recusa('definitivo', '110', '2207013'))).toEqual({ situacao: 'erro', codigo: '110/2207013', esperaMs: 0 });
    expect(situacaoDoErro(recusa('definitivo', 'INVALID'))).toEqual({ situacao: 'erro', codigo: null, esperaMs: 0 });
    expect(situacaoDoErro(recusa('definitivo', '100', 'x'))).toEqual({ situacao: 'erro', codigo: '100', esperaMs: 0 });
  });
});
