import type { BrandDossierVersionMeta, ContentInstagramXrayImagesResponse, ContentInstagramXrayResponse, VisualIdentityResponse, VisualIdentityView } from '@liame/contracts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CartaoIdentidadeVisualVista, notaDosVideos } from '@/components/minha-marca/cartao-identidade-visual';
import { GavetaIdentidade } from '@/components/raio-x/gaveta-identidade';
import { type CargaDaIdentidade, IdentidadeVisual } from '@/components/raio-x/identidade-visual';
import { type CargaDasImagens, ImagensDoRaioX } from '@/components/raio-x/imagens-do-raio-x';
import {
  BRANCO,
  codigoDaCor,
  contraste,
  contrastesDasCores,
  coresDaPrevia,
  CORES_DE_HOJE,
  errosDoRascunho,
  errosDoServidor,
  falhasEmPalavras,
  fraseDasCores,
  fraseDosModelos,
  identidadeDaVista,
  identidadeDoRascunho,
  leituraAndando,
  lidasEm,
  linhasDoContraste,
  mesmaIdentidade,
  motivoDaFalha,
  nomesDasCores,
  origemDoPapel,
  rascunhoDe,
  razao,
  recusaDaIdentidade,
  segundos,
  TINTA,
  tintaLegivel,
} from '@/components/raio-x/imagens-textos';
import { RaioXConteudo } from '@/components/raio-x/raio-x-conteudo';
import { textoDe } from '@/components/raio-x/textos';
import { ModoProvider } from '@/lib/modo';

// O raio-x das imagens e a identidade visual na tela (mockups/prototipo-raio-x-biblioteca.html, P48 aprovado em 28/11/2026,
// estados 1, 2, 7, 11, 12 e 14; plano de conteúdo, PC2, parte 3; D-PC-31 e D-PC-32), sem servidor: a conta do contraste
// igual à do servidor (os números que o teste dele confere), o código da cor, as frases das imagens, o rascunho da gaveta
// e o que ela recusa antes de mandar, as recusas do servidor em palavras, e cada estado dos cartões (lendo, pronto no Lite
// e no Pro, falhou, sem posts, erro; a proposta, a confirmada, quem só vê) e da parte em Minha marca. Os vídeos montados
// pelo Liame "já saem com estas cores" só quando o servidor diz (`used_by_models`: a confirmada e a função ligada; PC2, as
// cores nos modelos), e nada promete que os funcionários de IA leem a identidade. As horas saem do relógio local (V113).

const local = (a: number, m: number, d: number, h = 12, min = 0) => new Date(a, m - 1, d, h, min).toISOString();
const AGORA = new Date(2026, 10, 28, 10, 5);
const MARCA = '0190d2b0-0000-7000-8000-000000000050';
const SUGESTAO = '0190d2b0-0000-7000-8000-000000000600';
const PESSOA = '0190d2b0-0000-7000-8000-0000000000bb';

// A paleta da Mister Burgers no P48 (as cores de exemplo do protótipo, com os nomes do servidor).
const PALETA = [
  { hex: '#1c1a17', name: 'preto', weight_pct: 38.2, posts: 47 },
  { hex: '#c8232c', name: 'vermelho', weight_pct: 14.5, posts: 22 },
  { hex: '#f2b233', name: 'mostarda', weight_pct: 9.8, posts: 19 },
  { hex: '#f4e9d8', name: 'creme', weight_pct: 8.1, posts: 30 },
  { hex: '#7a4a2a', name: 'marrom', weight_pct: 6.4, posts: 25 },
  { hex: '#ffffff', name: 'branco', weight_pct: 4.9, posts: 18 },
];
const CORES = { background: '#1c1a17', text: '#ffffff', highlight: '#f2b233', band: '#c8232c' };
const MODELOS = [
  {
    kind: 'modelo',
    posts: 21,
    media_ids: ['a1', 'a2', 'a3'],
    examples: [
      { id: 'a1', permalink: 'https://www.instagram.com/p/AAA/' },
      { id: 'a2', permalink: 'javascript:alert(1)' },
      { id: 'a3', permalink: null },
    ],
    reach_median: 560,
    with_text: 0,
    with_price: 0,
    text_place: 'sem_texto',
    colors: ['#1c1a17', '#7a4a2a', '#f2b233'],
    description: 'Fundo preto, sem texto',
    note: 'Alcance mediano de 560, acima da mediana da conta (518).',
  },
  {
    kind: 'modelo',
    posts: 9,
    media_ids: ['b1'],
    examples: [{ id: 'b1', permalink: 'https://www.instagram.com/p/BBB/' }],
    reach_median: 470,
    with_text: 9,
    with_price: 7,
    text_place: 'embaixo',
    colors: ['#1c1a17', '#c8232c', '#f2b233'],
    description: 'Fundo preto, texto embaixo, com preço',
    note: '7 dos 9 com o preço escrito na arte. Alcance mediano de 470, abaixo da mediana da conta (518).',
  },
  {
    kind: 'repetido',
    posts: 3,
    media_ids: ['c1'],
    examples: [],
    reach_median: null,
    with_text: 3,
    with_price: 0,
    text_place: 'embaixo',
    colors: ['#1c1a17'],
    description: 'A mesma imagem de novo, fundo preto, texto embaixo',
    note: 'A mesma imagem saiu 3 vezes.',
  },
];
const papel = (hex: string, name: string, weight: number) => ({ hex, name, source: 'paleta', weight_pct: weight });

function imagens(extra: Partial<ContentInstagramXrayImagesResponse> = {}): ContentInstagramXrayImagesResponse {
  return {
    brand_id: MARCA,
    availability: { status: 'disponivel' },
    reading: {
      situation: 'pronta',
      posts: 50,
      read: 48,
      failed: 2,
      waiting: 0,
      read_at: local(2026, 11, 28, 7, 40),
      failures: [
        { reason: 'grande_demais', posts: 1 },
        { reason: 'sem_miniatura', posts: 1 },
      ],
      took_ms_median: 190,
      took_ms_max: 640,
      memory_mb_max: 215,
    },
    images: {
      posts: 48,
      palette: PALETA,
      templates: MODELOS,
      text_in_art: { with_text: 18, over_third: 6, with_price: 7, reach_median_with_text: 470, reach_median_without_text: 560, reach_median_with_price: 455, reach_median_account: 518 },
      identity: {
        status: 'proposta',
        roles: { background: papel('#1c1a17', 'preto', 38.2), text: papel('#ffffff', 'branco', 4.9), highlight: papel('#f2b233', 'mostarda', 9.8), band: papel('#c8232c', 'vermelho', 14.5) },
        contrast: contrastesDasCores(CORES),
        templates: ['Fundo preto, sem texto', 'Fundo preto, texto embaixo, com preço'],
      },
    },
    generated_at: AGORA.toISOString(),
    ...extra,
  };
}
const lendo = (read: number, failed = 0): ContentInstagramXrayImagesResponse => ({
  ...imagens(),
  reading: { ...imagens().reading!, situation: read + failed ? 'lendo' : 'na_fila', read, failed, waiting: 50 - read - failed, failures: failed ? [{ reason: 'nao_abre', posts: failed }] : [] },
  images: null,
});

function vista(cores = CORES, notes = ''): VisualIdentityView {
  return {
    colors: { background: { hex: cores.background, name: 'preto' }, text: { hex: cores.text, name: 'branco' }, highlight: { hex: cores.highlight, name: 'mostarda' }, band: { hex: cores.band, name: 'vermelho' } },
    templates: [
      { name: 'Fundo preto, sem texto', description: 'Fundo preto, sem texto', text_place: 'sem_texto', with_price: false },
      { name: 'A faixa vermelha', description: 'Fundo preto, texto embaixo, com preço', text_place: 'embaixo', with_price: true },
    ],
    notes,
    contrast: contrastesDasCores(cores),
  };
}
const VERSAO: BrandDossierVersionMeta = { version: 6, source: 'pessoa', restored_from: null, created_by: { id: PESSOA, name: 'Rodrigo' }, created_at: local(2026, 11, 27, 9), changes: [] };
const ITENS = [
  { op: 'incluir' as const, text: 'Fundo: #1c1a17 (preto)', before: null, why: 'a cor que mais pesa nas imagens (38,2% da área)' },
  { op: 'incluir' as const, text: 'Texto: #ffffff (branco)', before: null, why: 'da paleta das imagens (4,9% da área)' },
  { op: 'incluir' as const, text: 'Destaque e preço: #f2b233 (mostarda)', before: null, why: 'da paleta das imagens (9,8% da área)' },
  { op: 'trocar' as const, text: 'Faixa: #c8232c (vermelho)', before: 'Faixa: #2e7d32 (verde)', why: 'da paleta das imagens (14,5% da área)' },
];
function identidade(extra: Partial<VisualIdentityResponse> = {}): VisualIdentityResponse {
  return {
    brand_id: MARCA,
    version: VERSAO,
    confirmed: null,
    confirmed_in: null,
    used_by_models: false,
    proposal: { suggestion_id: SUGESTAO, based_on_version: 6, created_at: local(2026, 11, 28, 7, 45), identity: vista(), items: ITENS },
    can_edit: true,
    generated_at: AGORA.toISOString(),
    ...extra,
  };
}
// A confirmada com a função ligada: os vídeos montados usam (`used_by_models`), como o servidor diz.
const confirmada = (extra: Partial<VisualIdentityResponse> = {}) =>
  identidade({
    proposal: null,
    confirmed: vista(CORES, 'Fotos de perto do lanche, sobre fundo escuro.'),
    confirmed_in: { version: 7, created_by: { id: PESSOA, name: 'Rodrigo' }, created_at: local(2026, 11, 28, 10, 2) },
    used_by_models: true,
    ...extra,
  });

const html = (filho: ReturnType<typeof createElement>, modo: 'lite' | 'pro' = 'lite') => renderToStaticMarkup(createElement(ModoProvider, { inicial: modo, children: filho }));
const cartaoImagens = (carga: CargaDasImagens, modo: 'lite' | 'pro' = 'lite') => html(createElement(ImagensDoRaioX, { carga, agora: AGORA, aoTentarDeNovo: () => {} }), modo);
const cartaoIdentidade = (carga: CargaDaIdentidade, img: ContentInstagramXrayImagesResponse | null = imagens()) =>
  html(createElement(IdentidadeVisual, { carga, imagens: img, brandId: MARCA, agora: AGORA, aoMudar: () => {}, aoReler: () => {}, aoTentarDeNovo: () => {}, aoAvisar: () => {} }));
/** O texto que a pessoa lê (sem as marcas), para conferir frases que atravessam elementos. */
const texto = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('o contraste como o servidor calcula (D-PC-32)', () => {
  it('a mesma conta e os mesmos números do teste do servidor (`test/marca-identidade-visual.spec.ts`)', () => {
    // A mostarda sobre o vermelho: 2,998:1, que sai "2,9:1" (uma casa cortada para baixo), abaixo de 4,5:1, e o modelo vai
    // usar o branco (5,6:1).
    const [faixa, preco] = contrastesDasCores({ text: '#f2b233', band: '#c8232c', highlight: '#f2b233' });
    expect(faixa).toMatchObject({ pair: 'texto_sobre_faixa', foreground: '#f2b233', background: '#c8232c', ratio: 2.9, passes: false, used: BRANCO, used_background: '#c8232c', used_ratio: 5.6 });
    expect(preco).toMatchObject({ pair: 'preco_sobre_destaque', used: TINTA, used_background: '#f2b233', passes: true });
    // O P48, estado 11: o creme sobre a faixa mostarda (1,56:1) não alcança; o modelo vai usar a tinta escura.
    const [creme] = contrastesDasCores({ text: '#f4e9d8', band: '#f2b233', highlight: '#c8232c' });
    expect(creme).toMatchObject({ ratio: 1.5, passes: false, used: TINTA, used_ratio: 10.3 });
    // As cores de hoje do Liame passam nos dois pares.
    expect(contrastesDasCores(CORES_DE_HOJE).every((c) => c.passes)).toBe(true);
    expect([razao(3), razao(5.6), razao(21)]).toEqual(['3:1', '5,6:1', '21:1']);
    // O número escrito nunca arredonda para cima: 4,48 sai "4,4:1", nunca "4,5:1" (o branco sobre o cinza #777777).
    expect([razao(4.48), razao(contraste('#ffffff', '#777777')), razao(2.9982)]).toEqual(['4,4:1', '4,4:1', '2,9:1']);
    expect(contraste('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect([tintaLegivel('#ffffff'), tintaLegivel('#0b0d17'), tintaLegivel('#c8232c')]).toEqual([TINTA, BRANCO, BRANCO]);
  });

  it('as linhas da lista: o número que decide e a tinta que o modelo vai usar, sem barrar', () => {
    const nomes = nomesDasCores(PALETA, []);
    const ruim = linhasDoContraste(contrastesDasCores({ text: '#f4e9d8', band: '#f2b233', highlight: '#c8232c' }), nomes);
    expect(ruim[0]).toEqual({ ok: false, texto: 'Texto (creme (#f4e9d8)) sobre a faixa (mostarda (#f2b233)): 1,5:1, abaixo de 4,5:1. O modelo vai usar a tinta escura no lugar (10,3:1).' });
    expect(ruim[1]).toEqual({ ok: true, texto: 'Preço sobre o destaque: o branco, 5,6:1 (o código escolhe a tinta).' });
    const bom = linhasDoContraste(contrastesDasCores(CORES), nomes);
    expect(bom[0]).toEqual({ ok: true, texto: 'Texto sobre a faixa: 5,6:1, passa de 4,5:1.' });
    // A cor que a tela não conhece vira "outra cor", com o código; o par novo do contrato fica com o número (V23).
    expect(linhasDoContraste(contrastesDasCores({ text: '#123456', band: '#123457', highlight: '#ffffff' }), new Map())[0]!.texto).toContain('Texto (outra cor (#123456))');
    expect(linhasDoContraste([{ ...contrastesDasCores(CORES)[0]!, pair: 'selo_sobre_foto' }], nomes)[0]!.texto).toBe('selo_sobre_foto: 5,6:1.');
  });

  it('a cor de meio-tom em que nenhuma tinta se lê: a linha diz que o vídeo usa a cor do Liame naquele lugar, com o número medido', () => {
    const nomes = new Map([
      ['#777777', 'cinza'],
      ['#c8551a', 'laranja'],
    ]);
    // O cinza #777777 na faixa (o branco a 4,478:1, a tinta escura a 4,325:1) e o laranja queimado #c8551a no destaque.
    const pares = contrastesDasCores({ text: '#ffffff', band: '#777777', highlight: '#c8551a' });
    expect(pares.map((p) => [p.background, p.used_background, p.used, p.ink, p.ink_ratio, p.passes])).toEqual([
      ['#777777', '#ff6b6b', TINTA, BRANCO, 4.4, false],
      ['#c8551a', '#ffc24b', TINTA, BRANCO, 4.4, false],
    ]);
    expect(linhasDoContraste(pares, nomes)).toEqual([
      {
        ok: false,
        texto: 'A faixa (cinza (#777777)) não deixa nenhum texto legível: o branco, a tinta que mais contrasta, em 4,4:1, abaixo de 4,5:1. O vídeo usa a cor do Liame neste lugar: a faixa coral, com a tinta escura (6,9:1).',
      },
      {
        ok: false,
        texto: 'O destaque (laranja (#c8551a)) não deixa nenhum preço legível: o branco, a tinta que mais contrasta, fica em 4,4:1, abaixo de 4,5:1. O vídeo usa a cor do Liame neste lugar: a pílula âmbar, com a tinta escura (12:1).',
      },
    ]);
    // Com o texto da marca diferente da melhor tinta, a linha diz os dois números.
    const creme = linhasDoContraste(contrastesDasCores({ text: '#f4e9d8', band: '#777777', highlight: '#1f4fbf' }), nomes)[0]!.texto;
    expect(creme).toMatch(/^A faixa \(cinza \(#777777\)\) não deixa nenhum texto legível: o texto \(outra cor \(#f4e9d8\)\) fica em \d,\d:1 e o branco, a tinta que mais contrasta, em 4,4:1/);
    // A prévia do modelo pinta a cor do Liame só no papel que não se lê (o destaque azul fica).
    expect(coresDaPrevia({ background: '#1c1a17', text: '#ffffff', highlight: '#1f4fbf', band: '#777777' })).toEqual({
      fundo: '#1c1a17',
      faixa: '#ff6b6b',
      texto: TINTA,
      destaque: '#1f4fbf',
      tintaDoPreco: BRANCO,
      faixaDoLiame: true,
      destaqueDoLiame: false,
    });
  });

  it('o código da cor como a pessoa escreve, sem expressão regular', () => {
    expect(['#C8232C', 'c8232c', '  #c8232c ', '#ABCDEF'].map(codigoDaCor)).toEqual(['#c8232c', '#c8232c', '#c8232c', '#abcdef']);
    expect(['#c8232', '#c8232c0', '#gggggg', '', '#', 'vermelho', '##c8232c'].map(codigoDaCor)).toEqual([null, null, null, null, null, null, null]);
  });
});

describe('as frases das imagens', () => {
  it('as cores, o modelo que mais se repete, as falhas e as medidas', () => {
    expect(textoDe(fraseDasCores(PALETA)!)).toBe('As cores que mais aparecem são o preto, o vermelho e a mostarda.');
    expect(textoDe(fraseDasCores([PALETA[0]!, { ...PALETA[0]!, hex: '#000000' }])!)).toBe('A cor que mais aparece é o preto.');
    expect(fraseDasCores([])).toBeNull();
    expect(textoDe(fraseDosModelos(MODELOS, 48))).toBe('O modelo que mais se repete está em 21 dos 48 posts: “Fundo preto, sem texto”.');
    expect(textoDe(fraseDosModelos([MODELOS[2]!], 48))).toBe('Nenhum modelo se repete. A mesma imagem saiu 3 vezes.');
    expect(textoDe(fraseDosModelos([], 48))).toBe('Nenhum modelo se repete nos posts lidos: cada post tem um jeito.');
    expect([motivoDaFalha('grande_demais', 1), motivoDaFalha('grande_demais', 3), motivoDaFalha('nao_abre', 2), motivoDaFalha('motivo_novo', 1), motivoDaFalha('sem_motivo', 1)]).toEqual([
      '1 grande demais',
      '3 grandes demais',
      '2 não abrem',
      '1 (motivo_novo)',
      '1 sem motivo anotado',
    ]);
    expect(falhasEmPalavras(imagens().reading!.failures)).toBe('1 grande demais e 1 sem miniatura');
    expect([segundos(190), segundos(640), segundos(12_400)]).toEqual(['0,2 s', '0,6 s', '12 s']);
    expect(lidasEm(local(2026, 11, 28, 7, 40), AGORA)).toBe('Lidas hoje às 07:40');
    expect([leituraAndando(lendo(23)), leituraAndando(lendo(0)), leituraAndando(imagens()), leituraAndando(null)]).toEqual([true, true, false, false]);
  });
});

describe('"As imagens" na tela', () => {
  it('lendo (estado 7): quantas de quantas, cada passo com a situação e a identidade que ainda não sai', () => {
    const h = cartaoImagens({ tipo: 'ok', r: lendo(21, 2) });
    expect(h).toContain('Lendo as imagens: 23 de 50');
    expect(h).toContain('aria-valuenow="23"');
    expect(h).toContain('Lendo agora');
    expect(texto(h)).toContain('A identidade proposta: a identidade ainda não sai Na fila');
    expect(texto(h)).toContain('o texto escrito na arte Lendo');
    expect(h).toContain('Até agora, 2 não abrem: o raio-x segue com as outras.');
    expect(h).not.toContain('A paleta da marca</h3>');
    const fila = cartaoImagens({ tipo: 'ok', r: lendo(0) });
    expect(fila).toContain('As imagens de 50 posts estão na fila');
    expect(texto(fila)).toContain('o texto escrito na arte Na fila');
  });

  it('pronto no Lite: a frase, a paleta (a cor é dado, o código fora do quadrado) e os modelos, sem o texto na arte', () => {
    const h = cartaoImagens({ tipo: 'ok', r: imagens() });
    expect(h).toContain('Lidas hoje às 07:40');
    expect(texto(h)).toContain('As cores que mais aparecem são o preto , o vermelho e a mostarda .');
    expect(h).toContain('<i style="--c:#c8232c" aria-hidden="true"></i><span><b>Vermelho</b><span class="rx-cod">#c8232c</span><span>14,5% da área · em 22 posts</span>');
    expect(h).toContain('48 das 50 imagens lidas; 1 grande demais e 1 sem miniatura. O raio-x usa as que foram lidas.');
    expect(h).toContain('<b>Fundo preto, texto embaixo, com preço</b><span>9 posts · alcance mediano 470 · texto embaixo</span>');
    expect(h).toContain('A mesma imagem de novo</span>');
    expect(h).toContain('3 posts · sem os números de alcance');
    // Só o endereço https vira link (o `javascript:` e o nulo, não).
    expect(h).toContain('href="https://www.instagram.com/p/AAA/"');
    expect(h).not.toContain('javascript:');
    expect(h.match(/Exemplo 1/g)).toHaveLength(2);
    expect(h).not.toContain('Texto na arte');
    expect(h).not.toContain('Como foi a leitura');
    expect(h).toContain('Ver detalhes');
    expect(h).not.toMatch(/PaddleOCR|node-vibrant|hash perceptual/);
    expect(h).toContain('A imagem e o texto lido não são guardados.');
  });

  it('pronto no Pro: o texto na arte e as medidas da leitura (o tempo e a memória por imagem)', () => {
    const h = texto(cartaoImagens({ tipo: 'ok', r: imagens() }, 'pro'));
    expect(h).toContain('18 de 48 Têm texto na arte Em 6, o texto cobre mais de um terço da imagem');
    expect(h).toContain('7 Têm preço escrito Alcance mediano de 455');
    expect(h).toContain('470 × 560 Alcance mediano com texto × sem texto A mediana da conta: 518.');
    expect(h).toContain('48 de 50 Imagens lidas Não lidas: 1 grande demais e 1 sem miniatura');
    expect(h).toContain('0,2 s Tempo mediano por imagem A mais demorada: 0,6 s');
    expect(h).toContain('215 MB A maior memória do processo');
    expect(h).not.toContain('Ver detalhes');
    // Com poucos posts num dos lados, é só um indício.
    const poucos = imagens();
    poucos.images = { ...poucos.images!, text_in_art: { ...poucos.images!.text_in_art, with_text: 4 } };
    expect(texto(cartaoImagens({ tipo: 'ok', r: poucos }, 'pro'))).toContain('Com menos de 10 posts num dos lados, é só um indício.');
  });

  it('falhou, sem posts, o erro da rota e sem a conta', () => {
    const falhou = imagens({
      reading: { ...imagens().reading!, situation: 'falhou', read: 0, failed: 50, read_at: null, failures: [{ reason: 'nao_baixou', posts: 50 }] },
      images: null,
    });
    const f = cartaoImagens({ tipo: 'ok', r: falhou });
    expect(f).toContain('Não deu para ler nenhuma imagem');
    expect(f).toContain('Das imagens dos 50 posts: 50 não baixaram. Nenhuma imagem foi lida até agora.');
    expect(f).not.toContain('Tentar de novo');
    expect(cartaoImagens({ tipo: 'ok', r: imagens({ reading: { ...imagens().reading!, situation: 'sem_publicacoes', posts: 0, read: 0, failed: 0, failures: [] }, images: null }) })).toContain(
      'Nenhum post para ler ainda',
    );
    const erro = cartaoImagens({ tipo: 'erro', texto: 'O serviço não respondeu. Código de rastreio: abc.' });
    expect(erro).toContain('Não deu para abrir as imagens');
    expect(erro).toContain('O serviço não respondeu. Código de rastreio: abc. O resto do raio-x continua valendo.');
    expect(erro).toContain('Tentar de novo');
    expect(cartaoImagens({ tipo: 'ok', r: imagens({ availability: { status: 'sem_conta' }, reading: null, images: null }) })).toBe('');
    expect(cartaoImagens({ tipo: 'carregando' })).toContain('Abrindo as imagens…');
    expect(cartaoImagens({ tipo: 'ok', r: imagens({ reading: { ...imagens().reading!, situation: 'situacao_nova' } }) })).toContain('numa situação que esta tela ainda não conhece');
  });
});

describe('a identidade visual no raio-x', () => {
  it('a proposta (estado 11): as cores por papel com a origem, a prévia, o contraste medido e os três botões', () => {
    const h = cartaoIdentidade({ tipo: 'ok', r: identidade() });
    expect(h).toContain('Identidade visual proposta');
    expect(h).toContain('Espera a sua confirmação');
    expect(texto(h)).toContain('Fundo: preto #1c1a17 a mais usada atrás do produto e nas artes De onde veio: a cor que mais pesa nas imagens (38,2% da área).');
    expect(h).toContain('Na confirmada: #2e7d32 (verde).');
    expect(h).toContain('--c:#c8232c');
    expect(texto(h)).toContain('A faixa vermelha Fundo preto, texto embaixo, com preço');
    expect(h).toContain('O raio-x por código não escreve observações: acrescente em Corrigir.');
    // As duas prévias: as cores de hoje do Liame (o que os vídeos usam hoje) e as da marca, com a tinta legível medida.
    expect(h).toContain('Hoje: as cores do Liame');
    expect(h).toContain('O que os vídeos usam hoje');
    expect(h).toContain('O que sai depois de confirmar');
    expect(h).toContain('--q-faixa:#ff6b6b');
    expect(h).toContain('--q-faixa:#c8232c;--q-texto:#ffffff;--q-preco:#f2b233;--q-preco-tinta:#0b0d17');
    expect(h).toContain('Texto sobre a faixa: 5,6:1, passa de 4,5:1.');
    expect(h).toContain('Confirmar a identidade');
    expect(h).toContain('Corrigir');
    expect(h).toContain('Descartar a proposta');
    // Confirmar leva as cores aos vídeos montados (PC2, as cores nos modelos; a proposta só existe com a função ligada);
    // nada diz que já usam (ainda não confirmou), nem que a IA lê a identidade, nem fala do carrossel montado por código.
    expect(h).toContain('como uma versão nova, e os vídeos montados pelo Liame passam a sair com estas cores.');
    expect(h).not.toMatch(/já usam|já saem|funcionários de IA leem|D-PC-11|carrossel passa/);
  });

  it('a confirmada (estado 12): a versão, quem e quando, e o que os vídeos montados fazem com ela', () => {
    const h = cartaoIdentidade({ tipo: 'ok', r: confirmada() });
    expect(h).toContain('Identidade visual <span class="st st--concluido">');
    expect(h).toContain('Confirmada por Rodrigo hoje às 10:02, na versão 7.');
    // Com a função ligada (`used_by_models`): os vídeos já saem com estas cores, e os montados antes não mudam.
    expect(h).toContain('Os vídeos montados pelo Liame já saem com estas cores; os que já foram montados não mudam.');
    expect(h).not.toContain('quando o Liame ligar as cores');
    expect(h).toContain('Fotos de perto do lanche, sobre fundo escuro.');
    expect(h).toContain('Antes: as cores do Liame');
    expect(h).toContain('O que saía até a confirmação');
    expect(h).toContain('O que sai a partir de agora');
    expect(h).toContain('href="/marca"');
    expect(h).toContain('Corrigir');
    expect(h).not.toContain('Confirmar a identidade');
    // Com a função desligada pelo Liame: os vídeos voltam às cores de hoje, e a identidade fica guardada.
    const desligada = cartaoIdentidade({ tipo: 'ok', r: confirmada({ used_by_models: false }) });
    expect(desligada).toContain('Os vídeos montados pelo Liame saem com as cores de hoje do Liame enquanto o plano de conteúdo estiver desligado para esta empresa; a identidade confirmada fica guardada.');
    expect(desligada).not.toMatch(/já saem|a partir de agora/);
    expect(desligada).toContain('Hoje: as cores do Liame');
    expect(desligada).toContain('A identidade confirmada');
    // As cores de meio-tom em que nenhuma tinta se lê (o cinza #777777 na faixa, o laranja queimado #c8551a no destaque):
    // a confirmada fica como a pessoa escolheu, a prévia "com as cores da marca" pinta a cor do Liame nesses papéis, e a
    // lista diz o porquê com o número medido.
    const meio = cartaoIdentidade({ tipo: 'ok', r: confirmada({ confirmed: vista({ background: '#1c1a17', text: '#ffffff', highlight: '#c8551a', band: '#777777' }) }) });
    expect(meio).toContain('--q-faixa:#ff6b6b;--q-texto:#0b0d17;--q-preco:#ffc24b;--q-preco-tinta:#0b0d17');
    expect(meio).toContain('faixa coral do Liame com o texto na tinta escura, preço sobre o âmbar do Liame');
    expect(texto(meio)).toMatch(/A faixa \(.+ \(#777777\)\) não deixa nenhum texto legível: o branco, a tinta que mais contrasta, em 4,4:1, abaixo de 4,5:1\. O vídeo usa a cor do Liame neste lugar: a faixa coral, com a tinta escura \(6,9:1\)\./);
    expect(texto(meio)).toMatch(/O destaque \(.+ \(#c8551a\)\) não deixa nenhum preço legível: o branco, a tinta que mais contrasta, fica em 4,4:1, abaixo de 4,5:1\. O vídeo usa a cor do Liame neste lugar: a pílula âmbar, com a tinta escura \(12:1\)\./);
    expect(meio).not.toContain('4,5:1)');
    // A confirmada com uma proposta nova: a proposta na frente, com a de hoje anotada.
    const nova = cartaoIdentidade({ tipo: 'ok', r: identidade({ confirmed: vista({ ...CORES, band: '#2e7d32' }), confirmed_in: { version: 5, created_by: null, created_at: local(2026, 11, 20, 18) } }) });
    expect(nova).toContain('Em uso em Minha marca: a identidade confirmada por uma pessoa que saiu da empresa em 20/11 às 18:00, na versão 5.');
    expect(nova).toContain('Confirmar a proposta troca o que mudou; descartar mantém a de agora.');
    expect(nova).toContain('Identidade visual proposta');
  });

  it('quem só vê (estado 14): a identidade sem os botões, e a faixa da página diz quem muda', () => {
    const h = cartaoIdentidade({ tipo: 'ok', r: identidade({ can_edit: false }) });
    expect(h).toContain('Espera a confirmação</span>');
    expect(h).toContain('Só o Dono e o Administrador confirmam e corrigem a identidade.');
    expect(h).not.toMatch(/<button[^>]*>.*?(Confirmar a identidade|Corrigir|Descartar)/);
    expect(h).not.toContain('acrescente em Corrigir');
    const conf = cartaoIdentidade({ tipo: 'ok', r: confirmada({ can_edit: false }) });
    expect(conf).not.toContain('Corrigir');
  });

  it('sem proposta nem confirmada: lendo, pronta (para quem muda, "Escolher as cores"), o erro e o carregando', () => {
    const nada = identidade({ proposal: null });
    expect(cartaoIdentidade({ tipo: 'ok', r: nada }, lendo(23))).toContain('A identidade proposta sai quando as imagens terminarem');
    expect(cartaoIdentidade({ tipo: 'ok', r: nada }, null)).toContain('A identidade proposta sai quando as imagens terminarem');
    const pronta = cartaoIdentidade({ tipo: 'ok', r: nada });
    expect(pronta).toContain('Nenhuma identidade confirmada');
    expect(pronta).toContain('Escolher as cores');
    expect(cartaoIdentidade({ tipo: 'ok', r: { ...nada, can_edit: false } })).toContain('Só o Dono e o Administrador escolhem as cores.');
    expect(cartaoIdentidade({ tipo: 'ok', r: { ...nada, can_edit: false } })).not.toContain('Escolher as cores');
    const erro = cartaoIdentidade({ tipo: 'erro', texto: 'Sem conexão.' });
    expect(erro).toContain('Não deu para abrir a identidade visual');
    expect(erro).toContain('Tentar de novo');
    expect(cartaoIdentidade({ tipo: 'carregando' })).toContain('Abrindo a identidade visual…');
    // Sem a conta e sem nada confirmado: o cartão não aparece (o dos números diz o que fazer).
    expect(cartaoIdentidade({ tipo: 'ok', r: nada }, imagens({ availability: { status: 'sem_conta' }, reading: null, images: null }))).toBe('');
  });

  it('a página: a ordem dos cartões (números, imagens, identidade, produtos) e a faixa de quem não muda a identidade', () => {
    const r = { brand_id: MARCA, availability: { status: 'disponivel' }, reading: { situation: 'lido', read_at: null, next_at: null, metrics_permission: true }, xray: null, sales_by_hour: null, generated_at: AGORA.toISOString() } as ContentInstagramXrayResponse;
    const parte = (id: VisualIdentityResponse) => ({
      brandId: MARCA,
      imagens: { tipo: 'ok' as const, r: imagens() },
      identidade: { tipo: 'ok' as const, r: id },
      aoTentarImagens: () => {},
      aoTentarIdentidade: () => {},
      aoMudarIdentidade: () => {},
      aoRelerIdentidade: () => {},
      aoAvisar: () => {},
    });
    const pag = (id: VisualIdentityResponse, podeConectar = true) =>
      html(createElement(RaioXConteudo, { r, produtos: { tipo: 'carregando' }, podeConectar, agora: AGORA, aoTentarProdutos: () => {}, parte: parte(id) }));
    const h = pag(identidade());
    const ordem = ['id="rx-numeros"', 'id="rx-imagens"', 'id="rx-identidade"', 'Os produtos para o conteúdo'].map((x) => h.indexOf(x));
    expect(ordem.every((p) => p >= 0)).toBe(true);
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem);
    expect(h).not.toContain('Você vê o raio-x, mas não muda');
    expect(pag(identidade({ can_edit: false }))).toContain('Só o Dono e o Administrador confirmam e corrigem a identidade visual.');
    expect(pag(identidade({ can_edit: false }), false)).toContain('confirmar a identidade visual, com o Dono e o Administrador.');
    // Sem a conta: as imagens somem, a identidade confirmada fica.
    const semConta = { ...r, availability: { status: 'sem_conta' }, reading: null };
    const p2 = html(createElement(RaioXConteudo, { r: semConta, produtos: { tipo: 'carregando' }, podeConectar: true, agora: AGORA, aoTentarProdutos: () => {}, parte: parte(confirmada()) }));
    expect(p2).not.toContain('id="rx-imagens"');
    expect(p2).toContain('id="rx-identidade"');
    const p3 = html(createElement(RaioXConteudo, { r: semConta, produtos: { tipo: 'carregando' }, podeConectar: true, agora: AGORA, aoTentarProdutos: () => {}, parte: parte(identidade({ proposal: null })) }));
    expect(p3).not.toContain('id="rx-identidade"');
  });
});

describe('a gaveta "Corrigir a identidade"', () => {
  const nomes = nomesDasCores(PALETA, [vista()]);
  const inicial = identidadeDaVista(vista());

  it('o rascunho: os modelos da identidade marcados e os do raio-x que faltam, desmarcados; a identidade que vai', () => {
    const r = rascunhoDe(inicial, MODELOS);
    expect(r.modelos.map((m) => [m.name, m.marcado, m.posts])).toEqual([
      ['Fundo preto, sem texto', true, 21],
      ['A faixa vermelha', true, 9],
    ]);
    const outro = rascunhoDe({ ...inicial, templates: [inicial.templates[1]!] }, MODELOS);
    expect(outro.modelos.map((m) => [m.name, m.marcado])).toEqual([
      ['A faixa vermelha', true],
      ['Fundo preto, sem texto', false],
    ]);
    // A mesma imagem de novo não entra como modelo da marca.
    expect(outro.modelos.some((m) => m.description.startsWith('A mesma imagem'))).toBe(false);
    const marcado = { ...outro, modelos: outro.modelos.map((m) => ({ ...m, marcado: true, name: `  ${m.name} ` })), notas: '  Sobre fundo escuro. ' };
    expect(identidadeDoRascunho(marcado)).toEqual({
      colors: CORES,
      templates: [
        { name: 'A faixa vermelha', description: 'Fundo preto, texto embaixo, com preço', text_place: 'embaixo', with_price: true },
        { name: 'Fundo preto, sem texto', description: 'Fundo preto, sem texto', text_place: 'sem_texto', with_price: false },
      ],
      notes: 'Sobre fundo escuro.',
    });
  });

  it('o que recusa antes de mandar (o contraste nunca recusa) e os campos que o servidor devolve', () => {
    const r = rascunhoDe(inicial, MODELOS);
    expect(errosDoRascunho({ ...r, cores: { ...r.cores, text: '#f4e9d8', band: '#f2b233' }, codigos: { ...r.codigos, text: '#f4e9d8', band: '#f2b233' } })).toEqual({});
    const ruim = { ...r, codigos: { ...r.codigos, band: '#c8232' }, notas: 'x'.repeat(601), modelos: r.modelos.map((m, i) => ({ ...m, name: i === 1 ? ' fundo PRETO, sem texto ' : m.name })) };
    expect(errosDoRascunho(ruim)).toEqual({
      'cor-band': 'Use o código de 6 dígitos, como #c8232c.',
      'modelo-m1': 'Já há um modelo com este nome.',
      notas: 'As observações vão até 600 caracteres.',
    });
    const seis = { ...r, modelos: Array.from({ length: 6 }, (_, i) => ({ ...r.modelos[0]!, chave: `x${i}`, name: `Modelo ${i}` })) };
    expect(errosDoRascunho(seis).modelos).toBe('Marque até 5 modelos.');
    expect(errosDoRascunho({ ...r, modelos: [{ ...r.modelos[0]!, name: '   ' }] })['modelo-m0']).toBe('Dê um nome ao modelo.');
    const servidor = errosDoServidor(
      {
        status: 400,
        code: 'validacao',
        title: 'Inválido',
        errors: [
          { path: 'identity.templates[1].name', message: 'Tire o dado pessoal.' },
          { path: 'identity.notes', message: 'Tire o dado pessoal (telefone).' },
          { path: 'identity.templates[9].name', message: 'Fora da lista.' },
        ],
      },
      r,
    );
    expect(servidor).toEqual({ 'modelo-m1': 'Tire o dado pessoal.', notas: 'Tire o dado pessoal (telefone).' });
  });

  it('as recusas do servidor em palavras (409 e 422)', () => {
    const p = (status: number, code: string) => ({ status, code, title: 'Recusado' });
    expect(recusaDaIdentidade(p(409, 'versao-mudou'), 'Outra pessoa salvou antes.').tipo).toBe('versao');
    expect(recusaDaIdentidade(p(409, 'sugestao-decidida'), '').tipo).toBe('decidida');
    expect(recusaDaIdentidade(p(422, 'sugestao-de-outra-parte'), '').tipo).toBe('decidida');
    expect(recusaDaIdentidade(p(409, 'funcao-desligada'), '')).toEqual({
      tipo: 'desligada',
      texto: 'O plano de conteúdo foi desligado para esta empresa: a identidade não pode ser confirmada agora. O que já estava confirmado continua.',
    });
    expect(recusaDaIdentidade(p(503, 'indisponivel'), 'O serviço não respondeu.')).toEqual({ tipo: 'outra', texto: 'O serviço não respondeu.' });
  });

  it('a gaveta: o seletor de cor e o código com rótulo, a paleta, o aviso com o número e as observações sem prometer a IA', () => {
    const estado11 = { ...inicial, colors: { ...inicial.colors, text: '#f4e9d8', band: '#f2b233' } };
    const h = renderToStaticMarkup(
      createElement(GavetaIdentidade, {
        brandId: MARCA,
        versao: 6,
        inicial: estado11,
        sugestaoId: SUGESTAO,
        confirmadaAoAbrir: null,
        paleta: PALETA,
        modelosDoRaioX: MODELOS,
        nomes,
        reserva: { current: null },
        aoSalvar: () => {},
        aoFechar: () => {},
      }),
    );
    expect(h).toContain('Corrigir a identidade visual');
    expect(h.match(/type="color"/g)).toHaveLength(4);
    // Cada campo com o rótulo ligado (o id existe e começa sem dígito, V30).
    const fors = [...h.matchAll(/for="([^"]+)"/g)].map((m) => m[1]!);
    expect(fors.length).toBeGreaterThanOrEqual(8 + 2 + 2 + 1);
    for (const f of fors) expect(h).toContain(`id="${f}"`);
    expect(new Set([...h.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])).size).toBe([...h.matchAll(/ id="([^"]+)"/g)].length);
    expect(h).toContain('Cor<span class="sr-only"> da faixa</span>');
    expect(h).toContain('aria-label="mostarda #f2b233"');
    expect(h).toContain('Texto (creme (#f4e9d8)) sobre a faixa (mostarda (#f2b233)): 1,5:1, abaixo de 4,5:1. O modelo vai usar a tinta escura no lugar (10,3:1).');
    expect(h).toContain('aria-live="polite"');
    expect(h).toContain('Agora: creme (#f4e9d8)');
    expect(h).toContain('Nome do modelo');
    expect(h).toContain('os funcionários de IA ainda não leem a identidade visual. 0 de 600 caracteres.');
    expect(h).not.toMatch(/funcionários de IA leem isto/);
    expect(h).toContain('Confirmar a identidade');
  });

  it('a mesma identidade, campo a campo', () => {
    expect(mesmaIdentidade(inicial, identidadeDaVista(vista()))).toBe(true);
    expect(mesmaIdentidade(inicial, { ...inicial, notes: 'x' })).toBe(false);
    expect(mesmaIdentidade(inicial, { ...inicial, colors: { ...inicial.colors, band: '#000000' } })).toBe(false);
    expect(mesmaIdentidade(inicial, { ...inicial, templates: [...inicial.templates].reverse() })).toBe(false);
    expect([mesmaIdentidade(null, null), mesmaIdentidade(inicial, null)]).toEqual([true, false]);
    expect(origemDoPapel(ITENS, 'band')).toEqual({ de: 'da paleta das imagens (14,5% da área)', antes: '#2e7d32 (verde)' });
    expect(origemDoPapel([], 'band')).toBeNull();
  });
});

describe('a parte "Identidade visual" em Minha marca', () => {
  const cartao = (r: VisualIdentityResponse) => renderToStaticMarkup(createElement(CartaoIdentidadeVisualVista, { r, brandId: MARCA, agora: AGORA, aoVerVersoes: () => {} }));

  it('a confirmada, a proposta e o caminho para o raio-x', () => {
    const conf = cartao(confirmada());
    expect(conf).toContain('Identidade visual');
    expect(conf).toContain('Confirmada');
    expect(conf).toContain('--c:#1c1a17');
    expect(conf).toContain('preto · #1c1a17');
    expect(conf).toContain('Confirmada por Rodrigo hoje às 10:02, na versão 7. 2 modelos da marca.');
    expect(conf).toContain(`href="/marca/raio-x?marca=${MARCA}&amp;parte=identidade"`);
    expect(conf).toContain('Abrir no raio-x');
    expect(conf).toContain('Versões');
    expect(conf).toContain('Os funcionários de IA não leem esta parte. Os vídeos montados pelo Liame já saem com estas cores.');
    const prop = cartao(identidade());
    expect(prop).toContain('Proposta pelo raio-x');
    expect(prop).toContain('Conferir no raio-x');
    expect(prop).toContain('Elas só valem depois que o Dono ou o Administrador confirmam no raio-x.');
    expect(prop).toContain('Os vídeos montados pelo Liame seguem com as cores de hoje do Liame até a confirmação.');
    expect(cartao(identidade({ can_edit: false }))).toContain('Abrir no raio-x');
    expect(cartao({ ...confirmada(), proposal: identidade().proposal })).toContain('Proposta nova do raio-x');
    expect(cartao(identidade({ proposal: null }))).toBe('');
  });

  it('o que os vídeos montados fazem com a identidade, pelo que o servidor diz (PC2, as cores nos modelos)', () => {
    expect(notaDosVideos({ confirmed: confirmada().confirmed, used_by_models: true })).toBe('Os vídeos montados pelo Liame já saem com estas cores.');
    // A confirmada com a função desligada pelo Liame: Minha marca mostra a identidade, e os vídeos voltam às cores de hoje.
    expect(cartao(confirmada({ used_by_models: false }))).toContain(
      'Os vídeos montados pelo Liame saem com as cores de hoje do Liame enquanto o plano de conteúdo estiver desligado para esta empresa.',
    );
    expect(notaDosVideos({ confirmed: null, used_by_models: false })).toBe('Os vídeos montados pelo Liame seguem com as cores de hoje do Liame até a confirmação.');
  });
});
