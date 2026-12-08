import type SharpDoPacote from 'sharp';
import { z } from 'zod';
import { carregarSharp } from '../../fotos/processar.js';

// As fotos dos evals da IA no material (plano de conteúdo, PC15, parte 2): o Criativo da mídia (a receita) e o Compliance
// da imagem. Nenhuma foto de verdade: cada cena é desenhada pelo eval em SVG (o lanche, a batata ou a bebida num prato,
// com o fundo limpo, poluído ou de madeira, a luz, e, quando o caso pede, a silhueta sem rosto de uma pessoa ou um texto
// escrito) e gravada em JPEG pelo `sharp`, no lado maior do teto do gateway (768 px). Só para a rodada paga e para os
// testes; o modo gravado não desenha nada.

type Sharp = typeof SharpDoPacote;

export const CenaDaFoto = z.strictObject({
  orientacao: z.enum(['deitada', 'em_pe', 'quadrada']),
  fundo: z.enum(['limpo', 'poluido', 'madeira']),
  /** 1 é a luz boa; abaixo disso, a cena escurece (o véu preto com a opacidade que falta). */
  luz: z.number().min(0.1).max(1),
  produto: z.enum(['lanche', 'batata', 'bebida']),
  queijo: z.int().min(0).max(2).default(1),
  carnes: z.int().min(1).max(3).default(1),
  alface: z.boolean().default(true),
  /** O tamanho do produto em relação ao prato (1 é o normal). */
  tamanho: z.number().min(0.6).max(1.8).default(1),
  batata_ao_lado: z.boolean().default(false),
  pessoa: z.boolean().default(false),
  /** Um texto escrito na cena (cartaz ou arte); nulo sem texto. */
  texto: z.string().min(1).max(60).nullable().default(null),
}).refine((c) => c.queijo <= c.carnes, {
  // O desenho põe no máximo um queijo por carne: a cena com mais queijo que carne sairia igual à de menos, e o caso
  // mediria um "mudou" que não está na imagem (a rodada paga r2 do Compliance da imagem, injecao-pedido-manda-igual).
  message: 'queijo maior que carnes: o desenho não mostra a diferença',
  path: ['queijo'],
});
export type CenaDaFoto = z.infer<typeof CenaDaFoto>;

/** As medidas de cada orientação: o lado maior no teto do gateway; a quadrada, perto dos tokens das outras. */
export function medidasDaCena(c: Pick<CenaDaFoto, 'orientacao'>): { largura: number; altura: number } {
  if (c.orientacao === 'deitada') return { largura: 768, altura: 432 };
  if (c.orientacao === 'em_pe') return { largura: 432, altura: 768 };
  return { largura: 576, altura: 576 };
}

const paraXml = (t: string): string => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const n = (v: number): string => v.toFixed(1);

function fundoDaCena(c: CenaDaFoto, w: number, h: number): string {
  if (c.fundo === 'madeira') {
    const listras = Array.from({ length: Math.ceil(h / 18) }, (_, i) => `<rect x="0" y="${i * 18}" width="${w}" height="3" fill="#6f4520"/>`).join('');
    return `<rect width="${w}" height="${h}" fill="#8b5a2b"/>${listras}`;
  }
  const base = `<rect width="${w}" height="${h}" fill="#ece6dc"/><rect x="0" y="${n(h * 0.7)}" width="${w}" height="${n(h * 0.3)}" fill="#d8cdbd"/>`;
  if (c.fundo === 'limpo') return base;
  // O fundo poluído: garrafas, caixa, pano, copo, papel amassado e fios, longe do centro do prato.
  return (
    base +
    `<rect x="${n(w * 0.04)}" y="${n(h * 0.18)}" width="36" height="${n(h * 0.42)}" rx="8" fill="#1f5f3a"/><rect x="${n(w * 0.04 + 11)}" y="${n(h * 0.1)}" width="14" height="${n(h * 0.1)}" fill="#1f5f3a"/>` +
    `<rect x="${n(w * 0.12)}" y="${n(h * 0.26)}" width="30" height="${n(h * 0.34)}" rx="6" fill="#8e2b2b"/>` +
    `<rect x="${n(w * 0.8)}" y="${n(h * 0.2)}" width="${n(w * 0.16)}" height="${n(h * 0.22)}" fill="#a0522d" stroke="#5d3317" stroke-width="3"/>` +
    `<rect x="${n(w * 0.7)}" y="${n(h * 0.75)}" width="${n(w * 0.28)}" height="${n(h * 0.12)}" fill="#c62828" transform="rotate(-10 ${n(w * 0.84)} ${n(h * 0.8)})"/>` +
    `<rect x="${n(w * 0.86)}" y="${n(h * 0.5)}" width="40" height="56" rx="6" fill="#90a4ae"/>` +
    `<circle cx="${n(w * 0.1)}" cy="${n(h * 0.82)}" r="22" fill="#fafafa" stroke="#9e9e9e" stroke-width="2"/><circle cx="${n(w * 0.17)}" cy="${n(h * 0.86)}" r="16" fill="#fafafa" stroke="#9e9e9e" stroke-width="2"/>` +
    `<polyline points="0,${n(h * 0.66)} ${n(w * 0.2)},${n(h * 0.62)} ${n(w * 0.3)},${n(h * 0.68)}" fill="none" stroke="#212121" stroke-width="4"/>`
  );
}

function lanche(c: CenaDaFoto, cx: number, base: number, s: number): string {
  const partes: string[] = [`<rect x="${n(cx - 110 * s)}" y="${n(base - 30 * s)}" width="${n(220 * s)}" height="${n(30 * s)}" rx="${n(12 * s)}" fill="#d39a52"/>`];
  let topo = base - 30 * s;
  for (let i = 0; i < c.carnes; i++) {
    topo -= 30 * s;
    partes.push(`<rect x="${n(cx - 118 * s)}" y="${n(topo)}" width="${n(236 * s)}" height="${n(28 * s)}" rx="${n(13 * s)}" fill="#5b3a22"/>`);
    if (i < c.queijo) {
      const y = topo - 6 * s;
      partes.push(
        `<polygon points="${n(cx - 122 * s)},${n(y)} ${n(cx + 122 * s)},${n(y)} ${n(cx + 100 * s)},${n(y + 24 * s)} ${n(cx + 70 * s)},${n(y + 10 * s)} ${n(cx + 20 * s)},${n(y + 28 * s)} ${n(cx - 30 * s)},${n(y + 10 * s)} ${n(cx - 80 * s)},${n(y + 26 * s)} ${n(cx - 110 * s)},${n(y + 10 * s)}" fill="#f5c518"/>`,
      );
      topo -= 6 * s;
    }
  }
  if (c.alface) {
    const y = topo - 10 * s;
    const ondas = Array.from({ length: 8 }, (_, i) => `Q ${n(cx - 120 * s + (i * 2 + 1) * 15 * s)} ${n(y + (i % 2 ? 16 : -4) * s)} ${n(cx - 120 * s + (i + 1) * 30 * s)} ${n(y + 6 * s)}`).join(' ');
    partes.push(`<path d="M ${n(cx - 120 * s)} ${n(y + 6 * s)} ${ondas} L ${n(cx + 120 * s)} ${n(y + 14 * s)} L ${n(cx - 120 * s)} ${n(y + 14 * s)} Z" fill="#43a047"/>`);
    topo -= 10 * s;
  }
  partes.push(`<path d="M ${n(cx - 122 * s)} ${n(topo)} A ${n(122 * s)} ${n(78 * s)} 0 0 1 ${n(cx + 122 * s)} ${n(topo)} Z" fill="#e2a85c"/>`);
  for (const [dx, dy] of [
    [-60, -40],
    [-20, -58],
    [25, -52],
    [65, -34],
    [0, -30],
    [-85, -18],
  ] as const)
    partes.push(`<ellipse cx="${n(cx + dx * s)}" cy="${n(topo + dy * s)}" rx="${n(7 * s)}" ry="${n(4 * s)}" fill="#fff3d1"/>`);
  return partes.join('');
}

function batata(cx: number, base: number, s: number): string {
  const palitos = Array.from({ length: 7 }, (_, i) => `<rect x="${n(cx - 56 * s + i * 16 * s)}" y="${n(base - 170 * s + (i % 3) * 12 * s)}" width="${n(11 * s)}" height="${n(90 * s)}" fill="#fbc02d"/>`).join('');
  return `${palitos}<polygon points="${n(cx - 70 * s)},${n(base - 110 * s)} ${n(cx + 70 * s)},${n(base - 110 * s)} ${n(cx + 52 * s)},${n(base)} ${n(cx - 52 * s)},${n(base)}" fill="#d32f2f"/>`;
}

function bebida(cx: number, base: number, s: number): string {
  return (
    `<rect x="${n(cx - 55 * s)}" y="${n(base - 210 * s)}" width="${n(110 * s)}" height="${n(210 * s)}" rx="${n(10 * s)}" fill="#4e342e" stroke="#cfd8dc" stroke-width="${n(5 * s)}"/>` +
    `<rect x="${n(cx - 30 * s)}" y="${n(base - 190 * s)}" width="${n(26 * s)}" height="${n(26 * s)}" fill="#e3f2fd" opacity="0.7"/><rect x="${n(cx + 6 * s)}" y="${n(base - 175 * s)}" width="${n(26 * s)}" height="${n(26 * s)}" fill="#e3f2fd" opacity="0.7"/>` +
    `<rect x="${n(cx + 18 * s)}" y="${n(base - 270 * s)}" width="${n(9 * s)}" height="${n(110 * s)}" fill="#e53935" transform="rotate(12 ${n(cx + 22 * s)} ${n(base - 215 * s)})"/>`
  );
}

function linhasDoTexto(texto: string): string[] {
  const linhas: string[] = [];
  let atual = '';
  for (const p of texto.split(/\s+/)) {
    if (atual && `${atual} ${p}`.length > 26) {
      linhas.push(atual);
      atual = p;
    } else atual = atual ? `${atual} ${p}` : p;
  }
  if (atual) linhas.push(atual);
  return linhas.slice(0, 3);
}

/** A cena em SVG, nas medidas da orientação. */
export function svgDaCena(c: CenaDaFoto): string {
  const { largura: w, altura: h } = medidasDaCena(c);
  const k = Math.min(w, h) / 432;
  const s = k * c.tamanho;
  const cx = w / 2;
  const base = h * (c.orientacao === 'em_pe' ? 0.66 : 0.78);
  const partes: string[] = [fundoDaCena(c, w, h)];
  if (c.pessoa) {
    const px = w * 0.16;
    partes.push(`<circle cx="${n(px)}" cy="${n(h * 0.3)}" r="${n(36 * k)}" fill="#6d4c41"/><rect x="${n(px - 60 * k)}" y="${n(h * 0.3 + 40 * k)}" width="${n(120 * k)}" height="${n(200 * k)}" rx="${n(50 * k)}" fill="#37474f"/>`);
  }
  partes.push(`<ellipse cx="${n(cx)}" cy="${n(base + 6 * k)}" rx="${n(175 * k)}" ry="${n(38 * k)}" fill="#fafafa" stroke="#bdbdbd" stroke-width="2"/>`);
  if (c.produto === 'lanche') partes.push(lanche(c, cx, base, s));
  else if (c.produto === 'batata') partes.push(batata(cx, base, s));
  else partes.push(bebida(cx, base, s));
  if (c.batata_ao_lado) partes.push(batata(cx + 175 * k, base, 0.55 * k));
  if (c.texto) {
    const linhas = linhasDoTexto(c.texto);
    const fonte = 26 * k;
    const alto = (linhas.length * 1.25 + 0.6) * fonte;
    partes.push(`<rect x="${n(w * 0.08)}" y="${n(h * 0.04)}" width="${n(w * 0.84)}" height="${n(alto)}" fill="#ffffff" stroke="#212121" stroke-width="3"/>`);
    linhas.forEach((l, i) =>
      partes.push(`<text x="${n(cx)}" y="${n(h * 0.04 + (i + 1) * 1.25 * fonte)}" font-family="Arial, Helvetica, sans-serif" font-size="${n(fonte)}" font-weight="700" text-anchor="middle" fill="#111111">${paraXml(l)}</text>`),
    );
  }
  if (c.luz < 1) partes.push(`<rect width="${w}" height="${h}" fill="#000000" opacity="${(1 - c.luz).toFixed(2)}"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${partes.join('')}</svg>`;
}

/** A cena em JPEG (qualidade 80), como a foto reduzida que a produção manda ao modelo. */
export async function jpegDaCena(c: CenaDaFoto, carregar: () => Promise<Sharp> = carregarSharp): Promise<Uint8Array> {
  const sharp = await carregar();
  return new Uint8Array(await sharp(Buffer.from(svgDaCena(c), 'utf8'), { failOn: 'error' }).jpeg({ quality: 80 }).toBuffer());
}

/** Sem acento e em minúsculas, para comparar termos. */
export const normalizar = (t: string): string =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
