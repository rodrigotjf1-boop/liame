import sharp from 'sharp';
import type { LeitorDeTexto } from '../../src/conteudo/leitura-da-imagem.js';
import type { LinhaLida } from '../../src/conteudo/imagens.js';

// As artes de mentira do raio-x das imagens (PC2, parte 1): miniaturas geradas pelo sharp a partir de SVG, só com formas
// (sem letra desenhada: nenhuma fonte do sistema entra na conta), nos quatro modelos típicos de uma hamburgueria; e a
// leitura de texto de mentira, que devolve as caixas do texto de cada modelo, como a leitura de verdade devolveria. Nada
// vem do Instagram.

export type ModeloDeArte = 'faixa' | 'foto' | 'cartaz' | 'promo';
type Caixa = { texto: string; x0: number; y0: number; x1: number; y1: number };

/** As caixas do texto de cada modelo, em frações da largura e da altura. */
const TEXTO_DO_MODELO: Record<ModeloDeArte, Caixa[][]> = {
  faixa: [
    [{ texto: 'R$', x0: 0.61, y0: 0.07, x1: 0.71, y1: 0.13 }, { texto: '34,90', x0: 0.73, y0: 0.07, x1: 0.93, y1: 0.13 }],
    [{ texto: 'Trio', x0: 0.06, y0: 0.82, x1: 0.24, y1: 0.89 }, { texto: '08', x0: 0.26, y0: 0.82, x1: 0.36, y1: 0.89 }],
    [{ texto: 'Burger,', x0: 0.06, y0: 0.91, x1: 0.28, y1: 0.96 }, { texto: 'batata', x0: 0.3, y0: 0.91, x1: 0.48, y1: 0.96 }],
  ],
  foto: [],
  cartaz: [
    [{ texto: 'FERIADO', x0: 0.08, y0: 0.2, x1: 0.92, y1: 0.3 }],
    [{ texto: 'Abrimos', x0: 0.08, y0: 0.38, x1: 0.5, y1: 0.48 }, { texto: 'às', x0: 0.52, y0: 0.38, x1: 0.62, y1: 0.48 }, { texto: '18h', x0: 0.64, y0: 0.38, x1: 0.9, y1: 0.48 }],
    [{ texto: 'Peça', x0: 0.08, y0: 0.55, x1: 0.3, y1: 0.63 }, { texto: 'pelo', x0: 0.32, y0: 0.55, x1: 0.52, y1: 0.63 }, { texto: 'link', x0: 0.54, y0: 0.55, x1: 0.9, y1: 0.63 }],
    [{ texto: 'e', x0: 0.08, y0: 0.7, x1: 0.14, y1: 0.78 }, { texto: 'no', x0: 0.16, y0: 0.7, x1: 0.3, y1: 0.78 }, { texto: 'iFood', x0: 0.32, y0: 0.7, x1: 0.9, y1: 0.78 }],
  ],
  promo: [
    [{ texto: 'Promoção', x0: 0.06, y0: 0.04, x1: 0.5, y1: 0.12 }, { texto: 'de', x0: 0.52, y0: 0.04, x1: 0.62, y1: 0.12 }, { texto: 'terça', x0: 0.64, y0: 0.04, x1: 0.94, y1: 0.12 }],
    [{ texto: 'R$', x0: 0.3, y0: 0.82, x1: 0.45, y1: 0.92 }, { texto: '19,90', x0: 0.47, y0: 0.82, x1: 0.8, y1: 0.92 }],
  ],
};

/** As pequenas variações do lanche (o tamanho, o lugar e a cor), para cada post do mesmo modelo ser outra foto. */
const VARIACOES = [
  { cx: 0.5, rx: 0.36, ry: 0.16, miolo: '#e0a458', borda: '#8a4b22', fundo: '#1c1a17' },
  { cx: 0.45, rx: 0.31, ry: 0.14, miolo: '#eab26a', borda: '#7d4119', fundo: '#211e1a' },
  { cx: 0.55, rx: 0.39, ry: 0.18, miolo: '#d4974c', borda: '#945428', fundo: '#191714' },
  { cx: 0.5, rx: 0.33, ry: 0.2, miolo: '#e6ad60', borda: '#80441c', fundo: '#1f1c19' },
];

function svgDaArte(modelo: ModeloDeArte, variacao: number, w: number, h: number): string {
  const v = VARIACOES[variacao % VARIACOES.length]!;
  const lanche = `<defs><radialGradient id="pao" cx="50%" cy="45%" r="45%"><stop offset="0" stop-color="${v.miolo}"/><stop offset="1" stop-color="${v.borda}"/></radialGradient></defs>
    <rect width="${w}" height="${h}" fill="${v.fundo}"/>
    <ellipse cx="${w * v.cx}" cy="${h * 0.42}" rx="${w * v.rx}" ry="${h * v.ry}" fill="url(#pao)"/>
    <rect x="${w * 0.16}" y="${h * 0.5}" width="${w * 0.68}" height="${h * 0.05}" fill="#5a2d14"/>`;
  // O "texto" é desenhado como barras na cor da letra, nas caixas que a leitura de mentira devolve (no cartaz, cada post
  // com o texto de um tamanho e o fundo de um tom: cartazes diferentes do mesmo modelo, não a mesma imagem).
  const escala = modelo === 'cartaz' ? [1, 0.8, 0.9, 0.7][variacao % 4]! : 1;
  const barras = (cor: string) =>
    TEXTO_DO_MODELO[modelo]
      .flat()
      .map((c) => `<rect x="${c.x0 * w}" y="${c.y0 * h + (c.y1 - c.y0) * h * 0.2}" width="${(c.x1 - c.x0) * w * escala}" height="${(c.y1 - c.y0) * h * 0.6}" fill="${cor}"/>`)
      .join('');
  if (modelo === 'faixa') {
    return `${lanche}<rect x="0" y="${h * 0.78}" width="${w}" height="${h * 0.22}" fill="#c8232c"/>
      <rect x="${w * 0.58}" y="${h * 0.05}" width="${w * 0.38}" height="${h * 0.1}" fill="#f2b233"/>${barras('#ffffff')}`;
  }
  if (modelo === 'foto') return lanche;
  if (modelo === 'cartaz') return `<rect width="${w}" height="${h}" fill="${['#f4e9d8', '#f6ecdc', '#f1e5d3', '#f3e7d6'][variacao % 4]}"/>${barras('#1c1a17')}`;
  return `${lanche}${barras('#f2b233')}`;
}

/** A miniatura de um modelo, em JPEG (como a Meta entrega), com `largura` px e a proporção 4:5. */
export async function arte(modelo: ModeloDeArte, variacao = 0, largura = 480): Promise<Buffer> {
  const altura = Math.round(largura * 1.25);
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${largura}" height="${altura}">${svgDaArte(modelo, variacao, largura, altura)}</svg>`))
    .jpeg({ quality: 82 })
    .toBuffer();
}

/** As linhas que a leitura de texto devolveria para o modelo, nos pixels da imagem de `largura` × `altura`. */
export function linhasDaArte(modelo: ModeloDeArte, largura: number, altura: number): LinhaLida[] {
  return TEXTO_DO_MODELO[modelo].map((linha) => ({
    palavras: linha.map((c) => ({ texto: c.texto, confianca: 92, caixa: { x0: c.x0 * largura, y0: c.y0 * altura, x1: c.x1 * largura, y1: c.y1 * altura } })),
  }));
}

/** A largura e a altura de um PNG (o cabeçalho IHDR). */
export function medidasDoPng(png: Buffer): { largura: number; altura: number } {
  return { largura: png.readUInt32BE(16), altura: png.readUInt32BE(20) };
}

/**
 * A leitura de texto de mentira: devolve as caixas do modelo que `qual()` diz (a rotina lê uma imagem por vez: o
 * download de mentira anota o modelo, e a leitura usa). Conta as leituras e se foi encerrada.
 */
export function leitorDeMentira(qual: () => ModeloDeArte, opcoes: { demoraMs?: number } = {}): LeitorDeTexto & { leituras: number; encerrado: number } {
  const leitor = {
    leituras: 0,
    encerrado: 0,
    async ler(imagem: Buffer): Promise<LinhaLida[]> {
      leitor.leituras += 1;
      if (opcoes.demoraMs) await new Promise((r) => setTimeout(r, opcoes.demoraMs));
      const { largura, altura } = medidasDoPng(imagem);
      return linhasDaArte(qual(), largura, altura);
    },
    async encerrar(): Promise<void> {
      leitor.encerrado += 1;
    },
  };
  return leitor;
}
