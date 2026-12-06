import { existsSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterAll, describe, expect, it } from 'vitest';
import { ResponseTooLargeError, type safeGet, UnsafeUrlError } from '../src/events/safe-http.js';
import {
  BYTES_DA_MINIATURA,
  baixadorDaMeta,
  baixadorDeVideoDaMeta,
  calcularImagem,
  FalhaDaImagem,
  LeitorTesseract,
  linhasDoTesseract,
  pastaDoPortugues,
} from '../src/conteudo/leitura-da-imagem.js';
import { arte, leitorDeMentira } from './helpers/artes-de-mentira.js';
import { videoDeMentira } from './helpers/video-de-mentira.js';

// Plano de conteúdo, PC2, parte 1 (o raio-x das imagens; seção 5.2 e §12), sem banco e sem rede: a leitura de uma
// miniatura. O download só do endereço da Meta, pela proteção de SSRF (o pedido nem sai para outro endereço), com o teto
// de tamanho, sem redirecionamento e o tipo pelos bytes; as contas da imagem gerada pelo sharp (a paleta, o pHash, o mapa
// de cores e o texto na arte, com a leitura de texto de mentira); o teto de pixels e o arquivo que não abre; o prazo da
// leitura de texto (o processo encerrado, a próxima abre outro); e a leitura de verdade pelo Tesseract com o português do
// pacote, numa arte com o preço escrito (só com uma fonte no sistema para desenhar a letra; sem ela, o caso fica de fora).

const META = 'https://scontent-gru2-1.cdninstagram.com/v/t51.29350-15/123_n.jpg?stp=dst-jpg&oh=00_AYB&oe=6750';

type Pedido = { url: string; opcoes: Parameters<typeof safeGet>[1] };
function getDeMentira(resposta: () => Promise<Awaited<ReturnType<typeof safeGet>>>): typeof safeGet & { pedidos: Pedido[] } {
  const pedidos: Pedido[] = [];
  const get = (async (url: string, opcoes: Parameters<typeof safeGet>[1]) => {
    pedidos.push({ url, opcoes });
    return resposta();
  }) as typeof safeGet & { pedidos: Pedido[] };
  get.pedidos = pedidos;
  return get;
}
const resposta = (status: number, body: Buffer) => async () => ({ status, url: META, contentType: 'image/jpeg', body });

async function falha(p: Promise<unknown>): Promise<FalhaDaImagem> {
  const erro = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(erro).toBeInstanceOf(FalhaDaImagem);
  return erro as FalhaDaImagem;
}

describe('o download da miniatura', () => {
  it('só do endereço da Meta em HTTPS: o resto sai sem pedido nenhum', async () => {
    const get = getDeMentira(resposta(200, await arte('foto')));
    const baixar = baixadorDaMeta({ get });
    for (const fora of [
      'https://exemplo.com.br/foto.jpg',
      'http://scontent.cdninstagram.com/foto.jpg',
      'https://cdninstagram.com.atacante.net/foto.jpg',
      'https://169.254.169.254/latest/meta-data',
      'nem-endereco',
    ]) {
      expect(await falha(baixar(fora))).toMatchObject({ motivo: 'fora_da_meta', definitiva: true });
    }
    expect(get.pedidos).toEqual([]);
  });

  it('da Meta: sem rede interna, sem redirecionamento, com o teto de tamanho; o tipo pelos bytes', async () => {
    const jpeg = await arte('foto');
    const get = getDeMentira(resposta(200, jpeg));
    expect(await baixadorDaMeta({ get })(META)).toEqual(jpeg);
    expect(get.pedidos[0]!.opcoes).toMatchObject({ allowPrivateNetwork: false, maxRedirects: 0, maxBytes: BYTES_DA_MINIATURA });
  });

  it('o que passa do teto, o redirecionamento, a resposta que não é imagem e a Meta que não responde', async () => {
    const tamanho = baixadorDaMeta({ get: getDeMentira(() => Promise.reject(new ResponseTooLargeError('a resposta passou do tamanho máximo'))) });
    expect(await falha(tamanho(META))).toMatchObject({ motivo: 'grande_demais', definitiva: true });
    const desvio = baixadorDaMeta({ get: getDeMentira(() => Promise.reject(new UnsafeUrlError('redirecionamentos demais'))) });
    expect(await falha(desvio(META))).toMatchObject({ motivo: 'fora_da_meta', definitiva: true });
    const html = baixadorDaMeta({ get: getDeMentira(resposta(200, Buffer.from('<html>login</html>'))) });
    expect(await falha(html(META))).toMatchObject({ motivo: 'nao_abre', definitiva: true });
    // A passageira (o endereço vencido, a rede) tenta de novo mais tarde.
    const vencido = baixadorDaMeta({ get: getDeMentira(resposta(403, Buffer.alloc(0))) });
    expect(await falha(vencido(META))).toMatchObject({ motivo: 'nao_baixou', definitiva: false });
    const rede = baixadorDaMeta({ get: getDeMentira(() => Promise.reject(new Error('tempo esgotado'))) });
    expect(await falha(rede(META))).toMatchObject({ motivo: 'nao_baixou', definitiva: false });
  });
});

describe('o download do vídeo do Instagram (PC12, parte 1)', () => {
  const TETO = 300 * 1024 * 1024;
  it('só do endereço da Meta em HTTPS, sem rede interna, sem redirecionamento, com o teto do vídeo de Fotos; o tipo pelos bytes (a caixa ftyp)', async () => {
    const mp4 = videoDeMentira({ segundos: 15 });
    const get = getDeMentira(resposta(200, mp4));
    const baixar = baixadorDeVideoDaMeta({ get, bytesMax: TETO });
    for (const fora of ['https://exemplo.com.br/v.mp4', 'http://scontent.cdninstagram.com/v.mp4', 'https://169.254.169.254/latest/meta-data']) {
      expect(await falha(baixar(fora))).toMatchObject({ motivo: 'fora_da_meta', definitiva: true });
    }
    expect(get.pedidos).toEqual([]);
    expect(await baixar(META)).toEqual(mp4);
    expect(get.pedidos[0]!.opcoes).toMatchObject({ allowPrivateNetwork: false, maxRedirects: 0, maxBytes: TETO, accept: 'video/mp4, video/quicktime' });
  });

  it('o que passa do teto, o redirecionamento e o que não é vídeo saem de vez; a Meta que não responde tenta de novo', async () => {
    const com = (r: () => Promise<Awaited<ReturnType<typeof safeGet>>>) => baixadorDeVideoDaMeta({ get: getDeMentira(r), bytesMax: TETO });
    expect(await falha(com(() => Promise.reject(new ResponseTooLargeError('a resposta passou do tamanho máximo')))(META))).toMatchObject({ motivo: 'grande_demais', definitiva: true });
    expect(await falha(com(() => Promise.reject(new UnsafeUrlError('redirecionamentos demais')))(META))).toMatchObject({ motivo: 'fora_da_meta', definitiva: true });
    expect(await falha(com(resposta(200, await arte('foto')))(META))).toMatchObject({ motivo: 'nao_abre', definitiva: true });
    expect(await falha(com(resposta(403, Buffer.alloc(0)))(META))).toMatchObject({ motivo: 'nao_baixou', definitiva: false });
    expect(await falha(com(() => Promise.reject(new Error('tempo esgotado')))(META))).toMatchObject({ motivo: 'nao_baixou', definitiva: false });
  });
});

describe('as contas da imagem', () => {
  it('a arte da faixa: as cores com o peso, o pHash, o mapa de cores, o texto embaixo e no selo, o preço; nada do texto lido sai', async () => {
    const leitor = leitorDeMentira(() => 'faixa');
    const c = await calcularImagem(await arte('faixa'), leitor);
    // Duas passadas (a imagem e a invertida em cinza): a mesma palavra lida nas duas conta uma vez.
    expect(leitor.leituras).toBe(2);
    expect(c.width).toBe(480);
    expect(c.height).toBe(600);
    expect(c.colors[0]!.weight).toBeGreaterThan(0.3);
    expect(c.colors.reduce((t, x) => t + x.weight, 0)).toBeLessThanOrEqual(1.0001);
    expect(c.phash).toMatch(/^[0-9a-f]{16}$/);
    expect(c.layout).toMatch(/^[0-9a-f]{96}$/);
    expect(c.text_grid).toBe(['000111', '000000', '000000', '000000', '000000', '111000'].join(''));
    expect(c).toMatchObject({ text_pct: 16.7, text_lines: 3, has_price: true });
    expect(JSON.stringify(c)).not.toContain('Trio');
  });

  it('a miniatura grande é reduzida a 640 px para as contas; a original fica medida', async () => {
    const leitor = leitorDeMentira(() => 'foto');
    const c = await calcularImagem(await arte('foto', 0, 1080), leitor);
    expect(c).toMatchObject({ width: 1080, height: 1350, text_lines: 0, has_price: false, text_pct: 0 });
  });

  it('o arquivo que não abre e a imagem acima do teto de pixels saem com o motivo, sem ler o texto', async () => {
    const leitor = leitorDeMentira(() => 'foto');
    expect(await falha(calcularImagem(Buffer.from('nao e imagem'), leitor))).toMatchObject({ motivo: 'nao_abre', definitiva: true });
    const enorme = await sharp({ create: { width: 4200, height: 4200, channels: 3, background: '#1c1a17' } }).jpeg({ quality: 50 }).toBuffer();
    expect(await falha(calcularImagem(enorme, leitor))).toMatchObject({ motivo: 'grande_demais', definitiva: true });
    expect(leitor.leituras).toBe(0);
  });
});

describe('a leitura de texto pelo Tesseract', () => {
  it('o português vem no pacote, nunca da internet', () => {
    expect(existsSync(join(pastaDoPortugues(), 'por.traineddata.gz'))).toBe(true);
  });

  it('as linhas da página com as palavras, a confiança e a caixa', () => {
    const caixa = (x0: number) => ({ x0, y0: 1, x1: x0 + 5, y1: 9 });
    const pagina = {
      blocks: [{ paragraphs: [{ lines: [{ words: [{ text: 'R$', confidence: 91, bbox: caixa(0) }, { text: '34,90', confidence: 88, bbox: caixa(10) }] }] }] }],
    } as unknown as Parameters<typeof linhasDoTesseract>[0];
    expect(linhasDoTesseract(pagina)).toEqual([
      { palavras: [{ texto: 'R$', confianca: 91, caixa: caixa(0) }, { texto: '34,90', confianca: 88, caixa: caixa(10) }] },
    ]);
    expect(linhasDoTesseract({ blocks: null })).toEqual([]);
  });

  it('o prazo da leitura: passou, o processo é encerrado, a imagem sai com tempo_esgotado e a próxima abre outro', async () => {
    let abertos = 0;
    let encerrados = 0;
    const tesseract = {
      createWorker: async () => {
        abertos += 1;
        return {
          recognize: () => new Promise(() => undefined),
          terminate: async () => {
            encerrados += 1;
            return {};
          },
        };
      },
    };
    const leitor = new LeitorTesseract(50, async () => tesseract);
    expect(await falha(leitor.ler(Buffer.from('x')))).toMatchObject({ motivo: 'tempo_esgotado', definitiva: true });
    expect(encerrados).toBe(1);
    expect(await falha(leitor.ler(Buffer.from('x')))).toMatchObject({ motivo: 'tempo_esgotado' });
    expect(abertos).toBe(2);
    await leitor.encerrar();
    expect(encerrados).toBe(2);
  });
});

/** A fonte do sistema desenha a letra (o sharp desenha o texto do SVG pelas fontes instaladas). */
async function temFonte(): Promise<boolean> {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="60"><rect width="200" height="60" fill="#000"/><text x="10" y="45" font-family="Arial, Liberation Sans, DejaVu Sans, sans-serif" font-size="40" fill="#fff">R$ 34</text></svg>';
  const px = await sharp(Buffer.from(svg)).greyscale().raw().toBuffer();
  return px.some((v) => v > 128);
}
const comFonte = await temFonte();

describe.skipIf(!comFonte)('a leitura de verdade, numa arte com o preço escrito (precisa de uma fonte no sistema)', () => {
  const leitor = new LeitorTesseract();
  afterAll(() => leitor.encerrar());

  const comTexto = (w: number, h: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <rect width="${w}" height="${h}" fill="#1c1a17"/>
    <ellipse cx="${w / 2}" cy="${h * 0.42}" rx="${w * 0.36}" ry="${h * 0.16}" fill="#c88a3e"/>
    <rect x="0" y="${h * 0.78}" width="${w}" height="${h * 0.22}" fill="#c8232c"/>
    <text x="${w * 0.06}" y="${h * 0.88}" font-family="Arial, Liberation Sans, DejaVu Sans, sans-serif" font-weight="700" font-size="${w * 0.09}" fill="#ffffff">Trio 08</text>
    <rect x="${w * 0.56}" y="${h * 0.05}" width="${w * 0.4}" height="${h * 0.1}" fill="#f2b233"/>
    <text x="${w * 0.59}" y="${h * 0.125}" font-family="Arial, Liberation Sans, DejaVu Sans, sans-serif" font-weight="700" font-size="${w * 0.07}" fill="#1c1a17">R$ 34,90</text>
  </svg>`;

  it('acha o preço e o lugar do texto; a foto sem texto, nada', async () => {
    const c = await calcularImagem(await sharp(Buffer.from(comTexto(640, 800))).jpeg({ quality: 82 }).toBuffer(), leitor);
    expect(c.has_price).toBe(true);
    expect(c.text_lines).toBeGreaterThanOrEqual(2);
    // O texto embaixo (a faixa) e no alto (o selo do preço).
    expect(c.text_grid.slice(30, 36)).toContain('1');
    expect(c.text_grid.slice(0, 6)).toContain('1');
    expect(c.ocr_ms).toBeLessThan(20_000);
    const foto = await calcularImagem(await arte('foto', 0, 640), leitor);
    expect(foto).toMatchObject({ has_price: false, text_lines: 0 });
  });
});
