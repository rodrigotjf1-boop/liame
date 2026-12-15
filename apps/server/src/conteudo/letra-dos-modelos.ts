import { brotliDecompressSync } from 'node:zlib';

// A letra dos modelos do Liame no servidor (PC19, `docs/plano-conteudo.md` §19.8): a Poppins que o vídeo montado usa
// (`packages/video-modelos/public/fontes`, licença OFL ao lado), lida do woff2 e desenhada como contornos. O servidor não
// tem fonte instalada (a imagem `bookworm-slim`; `campanhas/faixa-da-bebida.ts`), e a libvips do sharp não lê woff2 (o
// teste de 14/12/2026 desenhou a letra de reserva): o texto vira caminho de SVG, que o sharp compõe sem fonte nenhuma,
// como o símbolo de IA. O woff2 segue a especificação da W3C (WOFF2, §4 e §5.1: o brotli, o diretório e o `glyf`
// transformado); o kerning do GPOS fica de fora (a Poppins quase não usa, e o texto é curto).

/** Um ponto do contorno, nas unidades da letra (y para cima). */
export interface PontoDaLetra { x: number; y: number; naCurva: boolean }
/** Um desenho: os contornos e o avanço (a largura que a letra ocupa na linha). */
export interface DesenhoDaLetra { contornos: PontoDaLetra[][]; avanco: number }

export interface LetraLida {
  /** As unidades por em (`head.unitsPerEm`): o tamanho da letra em px divide por ele. */
  unidades: number;
  ascendente: number;
  descendente: number;
  /** O desenho de um caractere; nulo quando a letra não tem o caractere (um emoji, um símbolo fora do latim). */
  desenho(caractere: string): DesenhoDaLetra | null;
}

const TAGS = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep', 'CFF ', 'VORG', 'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF', 'GPOS', 'GSUB', 'EBSC', 'JSTF', 'MATH', 'CBDT', 'CBLC', 'COLR', 'CPAL', 'SVG ', 'sbix', 'acnt', 'avar', 'bdat', 'bloc', 'bsln', 'cvar', 'fdsc', 'feat', 'fmtx', 'fvar', 'gvar', 'hsty', 'just', 'lcar', 'mort', 'morx', 'opbd', 'prop', 'trak', 'Zapf', 'Silf', 'Glat', 'Gloc', 'Feat', 'Sill'];

/** Um leitor de bytes em ordem (big-endian), com o passo conferido: ler além do fim é erro, nunca zero calado. */
class Leitor {
  constructor(private readonly b: Buffer, public p = 0) {}
  private conferir(n: number): void {
    if (this.p + n > this.b.length) throw new Error('woff2: leitura além do fim');
  }
  u8(): number { this.conferir(1); return this.b[this.p++]!; }
  u16(): number { this.conferir(2); const v = this.b.readUInt16BE(this.p); this.p += 2; return v; }
  i16(): number { this.conferir(2); const v = this.b.readInt16BE(this.p); this.p += 2; return v; }
  u32(): number { this.conferir(4); const v = this.b.readUInt32BE(this.p); this.p += 4; return v; }
  i8(): number { this.conferir(1); const v = this.b.readInt8(this.p); this.p += 1; return v; }
  f2dot14(): number { return this.i16() / 16384; }
  pular(n: number): void { this.conferir(n); this.p += n; }
  /** UIntBase128 (WOFF2 §4.1). */
  base128(): number {
    let v = 0;
    for (let i = 0; i < 5; i++) {
      const c = this.u8();
      if (i === 0 && c === 0x80) throw new Error('woff2: base128 com zero à esquerda');
      v = v * 128 + (c & 0x7f);
      if (!(c & 0x80)) return v;
    }
    throw new Error('woff2: base128 longo demais');
  }
  /** 255UInt16 (WOFF2 §4.2). */
  u255(): number {
    const c = this.u8();
    if (c === 253) return this.u16();
    if (c === 255) return 253 + this.u8();
    if (c === 254) return 506 + this.u8();
    return c;
  }
}

interface Tabelas { [tag: string]: Buffer }

function tabelasDoWoff2(arquivo: Buffer): { tabelas: Tabelas; glyfTransformado: boolean } {
  const h = new Leitor(arquivo);
  if (h.u32() !== 0x774f4632) throw new Error('woff2: assinatura');
  const sabor = h.u32();
  if (sabor === 0x74746366) throw new Error('woff2: coleção não suportada');
  h.pular(4);
  const numTables = h.u16();
  h.pular(2 + 4);
  const comprimido = h.u32();
  h.pular(2 + 2 + 4 + 4 + 4 + 4 + 4);
  const dir: { tag: string; tamanho: number; transformado: boolean }[] = [];
  for (let i = 0; i < numTables; i++) {
    const flags = h.u8();
    const idx = flags & 0x3f;
    let tag: string;
    if (idx === 63) { tag = arquivo.toString('latin1', h.p, h.p + 4); h.pular(4); } else tag = TAGS[idx]!;
    const versao = (flags >> 6) & 3;
    const original = h.base128();
    const transformado = tag === 'glyf' || tag === 'loca' ? versao === 0 : versao !== 0;
    const tamanho = transformado ? h.base128() : original;
    if (transformado && tag !== 'glyf' && tag !== 'loca') throw new Error(`woff2: a tabela ${tag} transformada não é suportada`);
    dir.push({ tag, tamanho, transformado });
  }
  const dados = brotliDecompressSync(arquivo.subarray(h.p, h.p + comprimido));
  const tabelas: Tabelas = {};
  let p = 0;
  let glyfTransformado = false;
  for (const t of dir) {
    if (p + t.tamanho > dados.length) throw new Error('woff2: tabela além do fim');
    tabelas[t.tag] = dados.subarray(p, p + t.tamanho);
    if (t.tag === 'glyf') glyfTransformado = t.transformado;
    p += t.tamanho;
  }
  return { tabelas, glyfTransformado };
}

/** O mapa caractere → letra (cmap, formatos 4 e 12, do Windows Unicode). */
function mapaDeCaracteres(cmap: Buffer): Map<number, number> {
  const r = new Leitor(cmap);
  r.pular(2);
  const n = r.u16();
  let escolhido: { formato: number; offset: number } | null = null;
  for (let i = 0; i < n; i++) {
    const plataforma = r.u16();
    const codificacao = r.u16();
    const offset = r.u32();
    const formato = cmap.readUInt16BE(offset);
    const unicode = (plataforma === 3 && (codificacao === 1 || codificacao === 10)) || plataforma === 0;
    if (!unicode || (formato !== 4 && formato !== 12)) continue;
    if (!escolhido || (formato === 12 && escolhido.formato === 4)) escolhido = { formato, offset };
  }
  if (!escolhido) throw new Error('woff2: sem cmap Unicode');
  const mapa = new Map<number, number>();
  const t = new Leitor(cmap, escolhido.offset);
  if (escolhido.formato === 12) {
    t.pular(2 + 2 + 4 + 4);
    const grupos = t.u32();
    for (let g = 0; g < grupos; g++) {
      const ini = t.u32(); const fim = t.u32(); const letra = t.u32();
      for (let c = ini; c <= fim; c++) mapa.set(c, letra + (c - ini));
    }
    return mapa;
  }
  t.pular(2 + 2 + 2);
  const seg = t.u16() / 2;
  t.pular(6);
  const base = t.p;
  const fins = Array.from({ length: seg }, (_, i) => cmap.readUInt16BE(base + i * 2));
  const inicios = Array.from({ length: seg }, (_, i) => cmap.readUInt16BE(base + seg * 2 + 2 + i * 2));
  const deltas = Array.from({ length: seg }, (_, i) => cmap.readInt16BE(base + seg * 4 + 2 + i * 2));
  const offRange = base + seg * 6 + 2;
  for (let i = 0; i < seg; i++) {
    const ro = cmap.readUInt16BE(offRange + i * 2);
    for (let c = inicios[i]!; c <= fins[i]! && c !== 0xffff; c++) {
      let letra: number;
      if (ro === 0) letra = (c + deltas[i]!) & 0xffff;
      else {
        const pos = offRange + i * 2 + ro + (c - inicios[i]!) * 2;
        const g = cmap.readUInt16BE(pos);
        letra = g === 0 ? 0 : (g + deltas[i]!) & 0xffff;
      }
      if (letra !== 0) mapa.set(c, letra);
    }
  }
  return mapa;
}

interface Componente { letra: number; a: number; b: number; c: number; d: number; dx: number; dy: number }
type LetraCrua = { tipo: 'vazia' } | { tipo: 'simples'; contornos: PontoDaLetra[][] } | { tipo: 'composta'; componentes: Componente[] };

function componentes(r: Leitor): { componentes: Componente[]; instrucoes: boolean } {
  const lista: Componente[] = [];
  let instrucoes = false;
  for (;;) {
    const flags = r.u16();
    const letra = r.u16();
    let dx: number; let dy: number;
    if (flags & 0x0001) { dx = r.i16(); dy = r.i16(); } else { dx = r.i8(); dy = r.i8(); }
    // Sem ARGS_ARE_XY_VALUES, os números são pontos a casar: raro nas letras do latim; fica sem deslocamento.
    if (!(flags & 0x0002)) { dx = 0; dy = 0; }
    let a = 1; let b = 0; let c = 0; let d = 1;
    if (flags & 0x0008) { a = d = r.f2dot14(); }
    else if (flags & 0x0040) { a = r.f2dot14(); d = r.f2dot14(); }
    else if (flags & 0x0080) { a = r.f2dot14(); b = r.f2dot14(); c = r.f2dot14(); d = r.f2dot14(); }
    if (flags & 0x0100) instrucoes = true;
    lista.push({ letra, a, b, c, d, dx, dy });
    if (!(flags & 0x0020)) break;
  }
  return { componentes: lista, instrucoes };
}

/** O `glyf` transformado do WOFF2 (§5.1): os sete fluxos e o tripleto de cada ponto. */
function letrasTransformadas(glyf: Buffer): LetraCrua[] {
  const r = new Leitor(glyf);
  // A versão e as opções (o mapa de sobreposição fica depois dos 7 fluxos e não é lido aqui).
  r.pular(4);
  const numGlyphs = r.u16();
  r.pular(2);
  const tamanhos = Array.from({ length: 7 }, () => r.u32());
  let p = r.p;
  const fluxo = (i: number): Leitor => {
    const l = new Leitor(glyf.subarray(p, p + tamanhos[i]!));
    p += tamanhos[i]!;
    return l;
  };
  const nContornos = fluxo(0); const nPontos = fluxo(1); const flags = fluxo(2); const pontos = fluxo(3);
  const compostas = fluxo(4);
  // As caixas (o 6º fluxo) não são usadas: a medida sai dos pontos. A chamada só anda até o 7º.
  fluxo(5);
  const instrucoes = fluxo(6);
  const letras: LetraCrua[] = [];
  for (let g = 0; g < numGlyphs; g++) {
    const n = nContornos.i16();
    if (n === 0) { letras.push({ tipo: 'vazia' }); continue; }
    if (n === -1) {
      const comp = componentes(compostas);
      if (comp.instrucoes) instrucoes.pular(pontos.u255());
      letras.push({ tipo: 'composta', componentes: comp.componentes });
      continue;
    }
    if (n < 0) throw new Error('woff2: número de contornos inválido');
    const porContorno = Array.from({ length: n }, () => nPontos.u255());
    let x = 0; let y = 0;
    const contornos: PontoDaLetra[][] = [];
    for (const total of porContorno) {
      const contorno: PontoDaLetra[] = [];
      for (let i = 0; i < total; i++) {
        const f = flags.u8();
        const naCurva = !(f >> 7);
        const k = f & 0x7f;
        const sinal = (s: number, v: number): number => (s & 1 ? v : -v);
        let dx: number; let dy: number;
        if (k < 10) { dx = 0; dy = sinal(k, ((k & 14) << 7) + pontos.u8()); }
        else if (k < 20) { dx = sinal(k, (((k - 10) & 14) << 7) + pontos.u8()); dy = 0; }
        else if (k < 84) {
          const b0 = k - 20; const b1 = pontos.u8();
          dx = sinal(k, 1 + (b0 & 0x30) + (b1 >> 4)); dy = sinal(k >> 1, 1 + ((b0 & 0x0c) << 2) + (b1 & 0x0f));
        } else if (k < 120) {
          const b0 = k - 84; const c0 = pontos.u8(); const c1 = pontos.u8();
          dx = sinal(k, 1 + (Math.floor(b0 / 12) << 8) + c0); dy = sinal(k >> 1, 1 + (((b0 % 12) >> 2) << 8) + c1);
        } else if (k < 124) {
          const c0 = pontos.u8(); const c1 = pontos.u8(); const c2 = pontos.u8();
          dx = sinal(k, (c0 << 4) + (c1 >> 4)); dy = sinal(k >> 1, ((c1 & 0x0f) << 8) + c2);
        } else {
          const c0 = pontos.u8(); const c1 = pontos.u8(); const c2 = pontos.u8(); const c3 = pontos.u8();
          dx = sinal(k, (c0 << 8) + c1); dy = sinal(k >> 1, (c2 << 8) + c3);
        }
        x += dx; y += dy;
        contorno.push({ x, y, naCurva });
      }
      contornos.push(contorno);
    }
    instrucoes.pular(pontos.u255());
    letras.push({ tipo: 'simples', contornos });
  }
  return letras;
}

/** Os avanços (hmtx): a letra além de `numberOfHMetrics` repete o último. */
function avancos(hhea: Buffer, hmtx: Buffer, numGlyphs: number): number[] {
  const n = hhea.readUInt16BE(34);
  const r: number[] = [];
  for (let g = 0; g < numGlyphs; g++) r.push(hmtx.readUInt16BE(Math.min(g, n - 1) * 4));
  return r;
}

/** Lê a letra de um woff2 (o de `packages/video-modelos`). Erro quando o arquivo não é o que se espera. */
export function lerLetra(arquivo: Buffer): LetraLida {
  const { tabelas, glyfTransformado } = tabelasDoWoff2(arquivo);
  for (const t of ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'glyf']) if (!tabelas[t]) throw new Error(`woff2: falta a tabela ${t}`);
  if (!glyfTransformado) throw new Error('woff2: só o glyf transformado é suportado');
  const unidades = tabelas.head!.readUInt16BE(18);
  const numGlyphs = tabelas.maxp!.readUInt16BE(4);
  const ascendente = tabelas.hhea!.readInt16BE(4);
  const descendente = tabelas.hhea!.readInt16BE(6);
  const cruas = letrasTransformadas(tabelas.glyf!);
  const larguras = avancos(tabelas.hhea!, tabelas.hmtx!, numGlyphs);
  const mapa = mapaDeCaracteres(tabelas.cmap!);
  const montar = (g: number, nivel: number): PontoDaLetra[][] => {
    const crua = cruas[g];
    if (!crua || crua.tipo === 'vazia' || nivel > 8) return [];
    if (crua.tipo === 'simples') return crua.contornos;
    return crua.componentes.flatMap((c) =>
      montar(c.letra, nivel + 1).map((contorno) =>
        contorno.map((pt) => ({ x: c.a * pt.x + c.c * pt.y + c.dx, y: c.b * pt.x + c.d * pt.y + c.dy, naCurva: pt.naCurva })),
      ),
    );
  };
  const cache = new Map<number, DesenhoDaLetra>();
  return {
    unidades,
    ascendente,
    descendente,
    desenho(caractere: string): DesenhoDaLetra | null {
      const codigo = caractere.codePointAt(0);
      if (codigo === undefined) return null;
      const g = mapa.get(codigo);
      if (g === undefined || g >= numGlyphs) return null;
      const ja = cache.get(g);
      if (ja) return ja;
      const d = { contornos: montar(g, 0), avanco: larguras[g] ?? 0 };
      cache.set(g, d);
      return d;
    },
  };
}

/**
 * O caminho SVG de uma letra, na posição (x, linha de base) e na escala (px por unidade), com o y para baixo. O contorno
 * do TrueType é quadrático: dois pontos fora da curva seguidos têm um ponto na curva implícito entre eles.
 */
export function caminhoDaLetra(d: DesenhoDaLetra, x: number, base: number, escala: number): string {
  const px = (v: number): string => (Math.round(v * 100) / 100).toString();
  const partes: string[] = [];
  for (const contorno of d.contornos) {
    if (contorno.length < 2) continue;
    const pts = contorno.map((p) => ({ x: x + p.x * escala, y: base - p.y * escala, naCurva: p.naCurva }));
    let inicio = pts.findIndex((p) => p.naCurva);
    let primeiro: { x: number; y: number };
    if (inicio < 0) {
      primeiro = { x: (pts[0]!.x + pts[1]!.x) / 2, y: (pts[0]!.y + pts[1]!.y) / 2 };
      inicio = 0;
    } else primeiro = pts[inicio]!;
    partes.push(`M${px(primeiro.x)} ${px(primeiro.y)}`);
    const n = pts.length;
    let controle: { x: number; y: number } | null = null;
    const comecoNaCurva = pts[inicio]!.naCurva;
    for (let i = 1; i <= n; i++) {
      const pt = pts[(inicio + i) % n]!;
      if (pt.naCurva) {
        partes.push(controle ? `Q${px(controle.x)} ${px(controle.y)} ${px(pt.x)} ${px(pt.y)}` : `L${px(pt.x)} ${px(pt.y)}`);
        controle = null;
      } else if (controle) {
        const meio = { x: (controle.x + pt.x) / 2, y: (controle.y + pt.y) / 2 };
        partes.push(`Q${px(controle.x)} ${px(controle.y)} ${px(meio.x)} ${px(meio.y)}`);
        controle = pt;
      } else controle = pt;
    }
    // O contorno sem ponto na curva fecha no meio do primeiro par.
    if (!comecoNaCurva && controle) partes.push(`Q${px(controle.x)} ${px(controle.y)} ${px(primeiro.x)} ${px(primeiro.y)}`);
    partes.push('Z');
  }
  return partes.join('');
}
