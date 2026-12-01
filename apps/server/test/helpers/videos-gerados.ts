import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { RenderInternals } from '@remotion/renderer';
import sharp from 'sharp';

// Os vídeos gerados dos trechos (plano de conteúdo, PC3, parte 4; `plano-conteudo.md` §12.7): cenas de cor lisa ou de
// textura (manchas pequenas e densas, como a comida de perto), paradas ou com a câmera andando de lado (o recorte de uma
// imagem larga que anda a cada quadro), emendadas, com o som de um seno de força conhecida em cada cena (ou sem a faixa
// de som). Tudo pelo ffmpeg que vem com o Remotion (o mesmo do serviço `liame-render`): o `crop` com a hora do quadro, o
// demuxer `concat` e o H.264. Nada do Instagram nem de cliente; nada gerado por IA.

export type CenaDoVideo = {
  segundos: number;
  /** A cor lisa, ou a textura de manchas sobre a cor de fundo. */
  imagem: 'cor' | 'textura';
  cor: string;
  /** A semente das manchas (a mesma semente, a mesma textura). */
  semente?: number;
  /** A câmera andando de lado, em pixels por segundo (na largura do vídeo); parada sem isto. */
  anda?: number;
  /** A força do seno (a amplitude, de 0 a 1); 0 é o silêncio. */
  som?: number;
};

export type OpcoesDoVideo = { largura?: number; altura?: number; fps?: number; comSom?: boolean; crf?: number; preset?: string };

const ff = async (args: string[]): Promise<void> => {
  await RenderInternals.callFf({ bin: 'ffmpeg', args: ['-hide_banner', '-nostdin', '-v', 'error', '-y', ...args], indent: false, logLevel: 'error', binariesDirectory: null, cancelSignal: undefined });
};

function semente(n: number): () => number {
  let s = n >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** A imagem da cena, três vezes mais larga que o vídeo (a câmera anda por ela). */
async function imagemDaCena(c: CenaDoVideo, largura: number, altura: number, arquivo: string): Promise<void> {
  const w = largura * 3;
  if (c.imagem === 'cor') {
    await sharp({ create: { width: w, height: altura, channels: 3, background: c.cor } }).png().toFile(arquivo);
    return;
  }
  const r = semente(c.semente ?? 1);
  let manchas = '';
  for (let i = 0; i < 1500; i++) {
    const cor = `rgb(${(r() * 255) | 0},${(r() * 255) | 0},${(r() * 255) | 0})`;
    manchas += `<ellipse cx="${(r() * w).toFixed(1)}" cy="${(r() * altura).toFixed(1)}" rx="${(3 + r() * 22).toFixed(1)}" ry="${(3 + r() * 22).toFixed(1)}" fill="${cor}"/>`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${altura}"><rect width="${w}" height="${altura}" fill="${c.cor}"/>${manchas}</svg>`;
  await sharp(Buffer.from(svg)).removeAlpha().png().toFile(arquivo);
}

/** O WAV (16 bits, mono, 48 kHz) com o seno de 440 Hz de cada cena na força dela. */
function wavDasCenas(cenas: readonly CenaDoVideo[]): Buffer {
  const taxa = 48_000;
  const partes: Buffer[] = [];
  for (const c of cenas) {
    const n = Math.round(c.segundos * taxa);
    const b = Buffer.alloc(n * 2);
    const amp = c.som ?? 0;
    for (let i = 0; i < n; i++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(amp * Math.sin((2 * Math.PI * 440 * i) / taxa) * 32767))), i * 2);
    partes.push(b);
  }
  const dados = Buffer.concat(partes);
  const cab = Buffer.alloc(44);
  cab.write('RIFF', 0);
  cab.writeUInt32LE(36 + dados.length, 4);
  cab.write('WAVE', 8);
  cab.write('fmt ', 12);
  cab.writeUInt32LE(16, 16);
  cab.writeUInt16LE(1, 20);
  cab.writeUInt16LE(1, 22);
  cab.writeUInt32LE(taxa, 24);
  cab.writeUInt32LE(taxa * 2, 28);
  cab.writeUInt16LE(2, 32);
  cab.writeUInt16LE(16, 34);
  cab.write('data', 36);
  cab.writeUInt32LE(dados.length, 40);
  return Buffer.concat([cab, dados]);
}

/**
 * Monta o vídeo `nome` (MP4, H.264, yuv420p) em `pasta` com as cenas na ordem, cada uma com a duração exata, e devolve o
 * caminho. Com `comSom`, a faixa de som em AAC (o seno de cada cena); sem, nenhuma faixa de som.
 */
export async function gerarVideo(pasta: string, nome: string, cenas: readonly CenaDoVideo[], opcoes: OpcoesDoVideo = {}): Promise<string> {
  const largura = opcoes.largura ?? 360;
  const altura = opcoes.altura ?? 640;
  const fps = opcoes.fps ?? 10;
  const crf = String(opcoes.crf ?? 23);
  const preset = opcoes.preset ?? 'ultrafast';
  let lista = '';
  for (const [i, c] of cenas.entries()) {
    const png = join(pasta, `${nome}-cena-${i}.png`);
    await imagemDaCena(c, largura, altura, png);
    const seg = join(pasta, `${nome}-cena-${i}.mp4`);
    const x = c.anda ? `min(t*${c.anda}\\,iw-ow)` : '0';
    await ff(['-loop', '1', '-framerate', String(fps), '-t', String(c.segundos), '-i', png, '-vf', `crop=${largura}:${altura}:${x}:0,format=yuv420p`, '-c:v', 'libx264', '-preset', preset, '-crf', crf, '-pix_fmt', 'yuv420p', '-r', String(fps), seg]);
    lista += `file '${seg.replaceAll('\\', '/')}'\n`;
  }
  const listaArq = join(pasta, `${nome}-lista.txt`);
  await writeFile(listaArq, lista);
  const saida = join(pasta, `${nome}.mp4`);
  const total = cenas.reduce((s, c) => s + c.segundos, 0);
  if (opcoes.comSom === false) {
    await ff(['-f', 'concat', '-safe', '0', '-i', listaArq, '-map', '0:v:0', '-c:v', 'copy', '-an', '-t', String(total), saida]);
  } else {
    const wav = join(pasta, `${nome}-som.wav`);
    await writeFile(wav, wavDasCenas(cenas));
    await ff(['-f', 'concat', '-safe', '0', '-i', listaArq, '-i', wav, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k', '-t', String(total), saida]);
  }
  return saida;
}
