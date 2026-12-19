import { afterEach, describe, expect, it, vi } from 'vitest';
import { buscarPagina, comparar, exigirIngles, idiomaDaPagina, naLinguaDoVigia, termosCitados, trechos } from '../src/connectors/vigia-trechos.js';
import { etapaDoCalendario } from '../src/worker/vigia.service.js';

// A2 · G8: a página oficial em trechos por título, a comparação entre leituras, o calendário de versões
// e a busca só nos hosts oficiais (inclusive nos redirecionamentos).

const PAGINA = `<!doctype html><html><head><title>x</title><style>.a{}</style><script>var x = 1;</script></head>
<body><header><nav>Menu que muda toda hora</nav></header>
<p>Introdução &amp; avisos</p>
<h2 id="v26">v26.0</h2><p>Lançada em 29/07/2026.</p><!-- comentário -->
<h2>Mudanças</h2><ul><li>Remove <code>estimate_dau</code></li></ul>
<h3>Mudanças</h3><p>Outro trecho com o mesmo título</p>
<footer>Rodapé</footer></body></html>`;

describe('trechos da página', () => {
  it('divide por título, tira o que não é conteúdo e numera título repetido', () => {
    const t = trechos(PAGINA);
    expect(t.map((x) => [x.titulo, x.texto])).toEqual([
      ['(início)', 'x Introdução & avisos'],
      ['v26.0', 'Lançada em 29/07/2026.'],
      ['Mudanças', 'Remove estimate_dau'],
      ['Mudanças (2)', 'Outro trecho com o mesmo título'],
    ]);
    expect(t.every((x) => /^[0-9a-f]{64}$/.test(x.hash))).toBe(true);
    // Menu, script e rodapé mudando não mudam os trechos.
    expect(trechos(PAGINA.replace('Menu que muda toda hora', 'Outro menu').replace('var x = 1', 'var x = 2'))).toEqual(t);
  });

  it('compara: trecho novo, alterado e removido', () => {
    const antes = trechos(PAGINA);
    const depois = trechos(PAGINA.replace('Remove <code>estimate_dau</code>', 'Remove <code>daily_outcomes_curve</code>').replace('<h3>Mudanças</h3><p>Outro trecho com o mesmo título</p>', '<h2>v27.0</h2><p>Nova versão.</p>'));
    expect(comparar(antes, depois).map((m) => [m.mudanca, m.titulo, m.texto])).toEqual([
      ['alterado', 'Mudanças', 'Remove daily_outcomes_curve'],
      ['novo', 'v27.0', 'Nova versão.'],
      ['removido', 'Mudanças (2)', null],
    ]);
    expect(comparar(antes, antes)).toEqual([]);
  });

  it('calendário: 60/30/7 dias antes, na data, D+1 e D+7', () => {
    expect(etapaDoCalendario(61)).toBeNull();
    expect(etapaDoCalendario(60)).toEqual({ kind: 'versao_expirando', stage: '60d' });
    expect(etapaDoCalendario(30)).toEqual({ kind: 'versao_expirando', stage: '30d' });
    expect(etapaDoCalendario(7)).toEqual({ kind: 'versao_expirando', stage: '7d' });
    expect(etapaDoCalendario(1)).toEqual({ kind: 'versao_expirando', stage: '7d' });
    expect(etapaDoCalendario(0)).toEqual({ kind: 'versao_expirada', stage: 'd' });
    expect(etapaDoCalendario(-1)).toEqual({ kind: 'versao_expirada', stage: 'd+1' });
    expect(etapaDoCalendario(-7)).toEqual({ kind: 'versao_expirada', stage: 'd+7' });
  });
});

describe('o idioma e o que o Liame usa (B3)', () => {
  it('o idioma da página: o que ela declara no <html lang>; outro que não o inglês não conclui nada', () => {
    // como as páginas vieram em 18/12/2026: o atributo numa linha à parte, e a Meta em chinês e em português
    expect(idiomaDaPagina('<!doctype html>\n<html \n      lang="en"\n      dir="ltr">')).toBe('en');
    expect(idiomaDaPagina('<html lang="zh-Hans" dir="ltr">')).toBe('zh-Hans');
    expect(idiomaDaPagina("<html class='x' lang=pt>")).toBe('pt');
    expect(idiomaDaPagina('<h2>sem html</h2>')).toBeNull();
    expect(() => exigirIngles('<html lang="en-US">')).not.toThrow();
    expect(() => exigirIngles('<html lang="en_US">')).not.toThrow();
    expect(() => exigirIngles('<html lang="en">')).not.toThrow();
    expect(() => exigirIngles('<h2>sem idioma declarado</h2>')).not.toThrow();
    expect(() => exigirIngles('<html lang="zh-CN">')).toThrow('a página veio em outro idioma (zh-CN)');
    expect(() => exigirIngles('<html lang="pt">')).toThrow('outro idioma (pt)');
    // "eng" e "enx" não são o inglês da regra
    expect(() => exigirIngles('<html lang="enx">')).toThrow('outro idioma');
  });

  it('o endereço com o idioma: hl=en no Google (trocando o que veio), locale=en_US na Meta, o resto como está', () => {
    expect(naLinguaDoVigia('https://developers.google.com/a?hl=zh-cn')).toBe('https://developers.google.com/a?hl=en');
    expect(naLinguaDoVigia('https://developers.facebook.com/b?x=1')).toBe('https://developers.facebook.com/b?x=1&locale=en_US');
    expect(naLinguaDoVigia('https://ads-developers.googleblog.com/c')).toBe('https://ads-developers.googleblog.com/c');
  });

  it('termos citados: a versão e o modelo inteiros', () => {
    const termos = ['v25', 'v1', 'v26.0', 'claude-sonnet-4-6', 'v1beta'];
    expect(termosCitados('Google Ads API v25 sunsets on 2027-02-03.', termos)).toEqual(['v25']);
    // v1 não casa com v19 nem com v1.2 nem com v1beta; v25 não casa com v250
    expect(termosCitados('v19 and v1.2 and v250 and v1beta', termos)).toEqual(['v1beta']);
    expect(termosCitados('Graph API v26.0 is available; endpoint /v1/foo', termos)).toEqual(['v1', 'v26.0']);
    expect(termosCitados('Retired: claude-sonnet-4-6-20260101 and claude-sonnet-4-60', termos)).toEqual(['claude-sonnet-4-6']);
    expect(termosCitados('Ruby client library 30.0.0 supports v19', termos)).toEqual([]);
    expect(termosCitados('qualquer coisa', [])).toEqual([]);
  });
});

describe('busca da página oficial', () => {
  afterEach(() => vi.restoreAllMocks());

  it('segue redirecionamento dentro dos hosts oficiais e recusa o que sai deles', async () => {
    const pedidos: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (entrada) => {
      const url = String(entrada);
      pedidos.push(url);
      const caminho = new URL(url).pathname;
      if (caminho.endsWith('/antiga')) return new Response(null, { status: 301, headers: { location: '/docs/nova' } });
      if (caminho.endsWith('/fuga')) return new Response(null, { status: 302, headers: { location: 'https://outro.site/roubo' } });
      return new Response('<h2>ok</h2>', { status: 200, headers: { 'content-type': 'text/html' } });
    });
    expect(await buscarPagina('https://developers.google.com/antiga')).toBe('<h2>ok</h2>');
    // o idioma vai em cada pedido, também depois do redirecionamento (que tira a consulta)
    expect(pedidos).toEqual(['https://developers.google.com/antiga?hl=en', 'https://developers.google.com/docs/nova?hl=en']);
    await expect(buscarPagina('https://developers.google.com/fuga')).rejects.toThrow('fora do Vigia: outro.site');
    await expect(buscarPagina('http://developers.google.com/x')).rejects.toThrow('fora do Vigia');
    await expect(buscarPagina('https://developers.google.com.outro.site/x')).rejects.toThrow('fora do Vigia');
    expect(pedidos.some((p) => p.includes('outro.site'))).toBe(false);
  });

  it('pede em inglês: o parâmetro de cada site e o cabeçalho; a página da Anthropic vai como está', async () => {
    const pedidos: { url: string; idioma: string | null }[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (entrada, init) => {
      pedidos.push({ url: String(entrada), idioma: new Headers(init?.headers).get('accept-language') });
      return new Response('<h2>ok</h2>', { status: 200 });
    });
    await buscarPagina('https://developers.facebook.com/documentation/development/graph-api/changelog');
    await buscarPagina('https://developers.google.com/google-ads/api/docs/sunset-dates?hl=zh-cn');
    await buscarPagina('https://platform.claude.com/docs/en/about-claude/model-deprecations');
    expect(pedidos).toEqual([
      { url: 'https://developers.facebook.com/documentation/development/graph-api/changelog?locale=en_US', idioma: 'en-US,en;q=0.9' },
      { url: 'https://developers.google.com/google-ads/api/docs/sunset-dates?hl=en', idioma: 'en-US,en;q=0.9' },
      { url: 'https://platform.claude.com/docs/en/about-claude/model-deprecations', idioma: 'en-US,en;q=0.9' },
    ]);
  });

  it('recusa página grande demais e erro HTTP', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (entrada) =>
      new URL(String(entrada)).pathname.endsWith('/grande')
        ? new Response('x', { status: 200, headers: { 'content-length': String(10 * 1024 * 1024) } })
        : new Response('não achei', { status: 404 }),
    );
    await expect(buscarPagina('https://developers.facebook.com/grande')).rejects.toThrow('grande demais');
    await expect(buscarPagina('https://developers.facebook.com/sumiu')).rejects.toThrow('HTTP 404');
  });
});
