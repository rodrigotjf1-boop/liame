import sharp from 'sharp';

// As fotos geradas da biblioteca de Fotos por código (PC3, parte 1; `plano-conteudo.md` §12.6): quatro cenas de
// hamburgueria desenhadas pelo sharp a partir de SVG (o lanche no fundo escuro, a batata no fundo claro, a fachada e a
// arte com a faixa), com o grão de um sensor somado, na cópia que o Liame guarda (o lado maior em 2.048 px, JPEG 85). As
// variações: a exposição em luz linear (pontos abaixo, como a câmera), o desfoque gaussiano, o tremido na horizontal e a
// foto pequena. São as cenas da medida que escolheu os limiares. Nada do Instagram nem de cliente; nada gerado por IA.

export type Cena = 'escuro' | 'claro' | 'fachada' | 'arte';
export const CENAS: readonly Cena[] = ['escuro', 'claro', 'fachada', 'arte'];

const LARGURA = 1638;
const ALTURA = 2048;

function semente(n: number): () => number {
  let s = n >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function lanche(seed: number, dx = 0): string {
  let gergelim = '';
  const r = semente(seed);
  for (let i = 0; i < 60; i++) {
    const x = 560 + r() * 520 + dx;
    const y = 640 + r() * 220;
    gergelim += `<ellipse cx="${x}" cy="${y}" rx="9" ry="5" transform="rotate(${r() * 180} ${x} ${y})" fill="#f5e6c8"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${LARGURA}" height="${ALTURA}">
    <defs><radialGradient id="pao" cx="50%" cy="40%" r="55%"><stop offset="0" stop-color="#f0b868"/><stop offset="1" stop-color="#8a4b22"/></radialGradient>
    <radialGradient id="luz" cx="50%" cy="45%" r="60%"><stop offset="0" stop-color="#3a332b"/><stop offset="1" stop-color="#141210"/></radialGradient></defs>
    <rect width="${LARGURA}" height="${ALTURA}" fill="url(#luz)"/>
    <g transform="translate(${dx} 0)">
    <ellipse cx="819" cy="1320" rx="560" ry="150" fill="#c98a45"/>
    <rect x="300" y="1120" width="1038" height="150" rx="60" fill="#4a2410"/>
    <polygon points="290,1080 1350,1080 1300,1150 1180,1200 1060,1140 900,1210 760,1150 600,1210 460,1140 330,1170" fill="#f7c23a"/>
    <rect x="320" y="1040" width="1000" height="40" fill="#5e9e3a"/>
    <ellipse cx="819" cy="860" rx="580" ry="300" fill="url(#pao)"/>
    </g>
    ${gergelim}
    <ellipse cx="${700 + dx}" cy="720" rx="120" ry="40" fill="#fff3d6" opacity="0.7"/>
  </svg>`;
}

function batata(seed: number): string {
  let batatas = '';
  const r = semente(seed);
  for (let i = 0; i < 90; i++) {
    const x = 420 + r() * 800;
    const y = 700 + r() * 600;
    batatas += `<rect x="${x}" y="${y}" width="${30 + r() * 20}" height="${160 + r() * 120}" rx="8" fill="${r() > 0.5 ? '#f2c14e' : '#e3a83a'}" stroke="#b87a1e" stroke-width="3" transform="rotate(${r() * 180} ${x} ${y})"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${LARGURA}" height="${ALTURA}"><rect width="${LARGURA}" height="${ALTURA}" fill="#f4efe6"/>
    <ellipse cx="830" cy="1060" rx="700" ry="520" fill="#d9d3c8"/><ellipse cx="819" cy="1020" rx="680" ry="500" fill="#ffffff"/>${batatas}</svg>`;
}

function fachada(): string {
  let janelas = '';
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) janelas += `<rect x="${200 + i * 320}" y="${700 + j * 330}" width="220" height="240" fill="#9fc4d8" stroke="#3b2a20" stroke-width="18"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${LARGURA}" height="${ALTURA}">
    <defs><linearGradient id="ceu" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7fb2e0"/><stop offset="1" stop-color="#d6e6f2"/></linearGradient></defs>
    <rect width="${LARGURA}" height="${ALTURA}" fill="url(#ceu)"/>
    <rect x="80" y="420" width="1478" height="1628" fill="#8b5a3c"/>
    <rect x="300" y="460" width="1038" height="180" fill="#c8232c"/>
    <rect x="360" y="510" width="900" height="80" fill="#f7f1e3"/>
    ${janelas}
    <rect x="690" y="1700" width="260" height="348" fill="#2e2018"/>
    <rect x="0" y="1980" width="${LARGURA}" height="68" fill="#6d6d6d"/>
  </svg>`;
}

function arte(cor = '#c8232c'): string {
  let barras = '';
  for (let i = 0; i < 6; i++) barras += `<rect x="${140 + i * 230}" y="1760" width="180" height="70" fill="#ffffff"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${LARGURA}" height="${ALTURA}"><rect width="${LARGURA}" height="${ALTURA}" fill="#1f1c19"/>
    <ellipse cx="819" cy="860" rx="600" ry="320" fill="#e0a458"/><rect x="260" y="1030" width="1118" height="110" fill="#5a2d14"/>
    <rect x="0" y="1600" width="${LARGURA}" height="448" fill="${cor}"/><rect x="950" y="100" width="620" height="200" fill="#f2b233"/>
    <rect x="1000" y="150" width="520" height="90" fill="#1c1a17"/>${barras}</svg>`;
}

/** O SVG de cada cena, e de duas fotos diferentes do mesmo assunto (o outro lanche, a outra batata, a arte com a faixa azul). */
function svgDa(cena: Cena | 'outro_lanche' | 'outra_batata' | 'arte_azul'): string {
  if (cena === 'escuro') return lanche(7);
  if (cena === 'claro') return batata(11);
  if (cena === 'fachada') return fachada();
  if (cena === 'arte') return arte();
  if (cena === 'outro_lanche') return lanche(31, 90);
  if (cena === 'outra_batata') return batata(23);
  return arte('#2453a6');
}

const linear = (c: number): number => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const srgb = (v: number): number => {
  const c = v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(c * 255)));
};

export type Variacao = {
  /** A exposição em pontos (0 = a certa; -2 = dois pontos abaixo), em luz linear. */
  pontos?: number;
  /** O desfoque gaussiano (sigma em px, na cópia de 2.048 px). */
  desfoque?: number;
  /** O tremido na horizontal (a média de tantos px em linha, ímpar). */
  tremido?: number;
};

/** O grão do sensor: 65.536 valores gaussianos (desvio de 4 níveis), sorteados uma vez com a semente fixa. */
const GRAO = (() => {
  const r = semente(4242);
  const t = new Float32Array(65_536);
  for (let i = 0; i < t.length; i++) t[i] = Math.sqrt(-2 * Math.log(Math.max(1e-9, r()))) * Math.cos(2 * Math.PI * r()) * 4;
  return t;
})();

/** A cena com o grão, em pixels crus, uma vez por cena (as variações saem dela). */
const cenas = new Map<string, Promise<{ px: Buffer; largura: number; altura: number }>>();
function cenaComGrao(cena: Cena | 'outro_lanche' | 'outra_batata' | 'arte_azul') {
  if (!cenas.has(cena)) {
    cenas.set(
      cena,
      (async () => {
        const svg = svgDa(cena);
        const { data, info } = await sharp(Buffer.from(svg)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
        const r = semente(svg.length);
        const px = Buffer.from(data);
        for (let i = 0; i < px.length; i++) px[i] = Math.max(0, Math.min(255, Math.round(px[i]! + GRAO[(r() * 65_536) | 0]!)));
        return { px, largura: info.width, altura: info.height };
      })(),
    );
  }
  return cenas.get(cena)!;
}

/**
 * Uma foto gerada, na cópia que o Liame guarda (JPEG 85): a cena com o grão do sensor e a variação. A mesma cena e a
 * mesma variação dão os mesmos bytes.
 */
export async function fotoGerada(cena: Cena | 'outro_lanche' | 'outra_batata' | 'arte_azul', v: Variacao = {}): Promise<Buffer> {
  const base = await cenaComGrao(cena);
  const tabela = new Uint8Array(256);
  const k = 2 ** (v.pontos ?? 0);
  for (let c = 0; c < 256; c++) tabela[c] = srgb(linear(c) * k);
  const px = Buffer.alloc(base.px.length);
  for (let i = 0; i < px.length; i++) px[i] = tabela[base.px[i]!]!;
  let s = sharp(px, { raw: { width: base.largura, height: base.altura, channels: 3 } });
  if (v.desfoque && v.desfoque > 0.3) s = s.blur(v.desfoque);
  if (v.tremido) {
    const n = v.tremido;
    s = s.convolve({ width: n, height: 3, kernel: [...new Array<number>(n).fill(0), ...new Array<number>(n).fill(1), ...new Array<number>(n).fill(0)] });
  }
  return s.jpeg({ quality: 85, mozjpeg: true }).toBuffer();
}

/** A mesma foto, salva de novo como a loja faz: reduzida pelo WhatsApp (640 px de largura, JPEG 70). Outros bytes, a mesma imagem. */
export function pelaWhatsApp(foto: Buffer): Promise<Buffer> {
  return sharp(foto).resize({ width: 640 }).jpeg({ quality: 70 }).toBuffer();
}

/** A mesma foto, reduzida a `largura` px (a foto pequena para o Instagram). */
export function reduzida(foto: Buffer, largura: number): Promise<Buffer> {
  return sharp(foto).resize({ width: largura }).jpeg({ quality: 85 }).toBuffer();
}

/** Uma imagem lisa, de uma cor só (sem bordas para medir a nitidez). */
export function lisa(largura = 1200, altura = 1500): Promise<Buffer> {
  return sharp({ create: { width: largura, height: altura, channels: 3, background: { r: 120, g: 90, b: 60 } } })
    .jpeg({ quality: 85 })
    .toBuffer();
}

/** Uma foto deitada de `largura` × `altura` com a cena da fachada (o caso horizontal do tamanho, ERR-152). */
export async function deitada(largura: number, altura: number): Promise<Buffer> {
  return sharp(await fotoGerada('fachada'))
    .resize({ width: largura, height: altura, fit: 'cover' })
    .jpeg({ quality: 85 })
    .toBuffer();
}
