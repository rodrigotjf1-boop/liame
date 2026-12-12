import { lugarDoSimbolo, svgDoSimbolo } from '@liame/contracts';
import { carregarSharp } from '../../fotos/processar.js';

// O símbolo de IA na imagem criada do zero (A7, W15g; D-A7-135 a D-A7-138; protótipo P54, aprovado pelo dono em 11/12/2026
// com o símbolo do chip): o chip "IA" desenhado pelo Liame (`packages/contracts/src/simbolo-de-ia.ts`, SVG próprio, do zero)
// é posto por cima da cópia da imagem, no canto do formato (no 9:16, a 6% da direita e com a borda de baixo a 35% da base,
// acima da faixa do texto e dos botões da rede; no 1:1, a 4% da direita e de baixo), com o lado de 5,9% da largura. O
// original fica guardado sem o símbolo: tirar ou pôr o símbolo no item não refaz nada, só troca qual cópia sai. O vídeo
// recebe o mesmo desenho pelo serviço de montagem (`liame-render`, a composição `simbolo`).

/**
 * A cópia da imagem com o símbolo, em JPEG (a mesma qualidade da cópia de Fotos). Recebe a cópia já processada (girada e
 * reduzida), e devolve o mesmo tamanho dela.
 */
export async function imagemComSimbolo(jpeg: Uint8Array): Promise<{ bytes: Buffer; largura: number; altura: number; lado: number; esquerda: number; topo: number }> {
  const sharp = await carregarSharp();
  const base = sharp(jpeg, { failOn: 'error' });
  const meta = await base.metadata();
  const largura = meta.width ?? 0;
  const altura = meta.height ?? 0;
  if (largura <= 0 || altura <= 0) throw new Error('imagem sem medida para o símbolo');
  const lugar = lugarDoSimbolo(largura, altura);
  const desenho = Buffer.from(svgDoSimbolo(lugar.lado));
  const bytes = await base
    .composite([{ input: desenho, left: lugar.esquerda, top: lugar.topo }])
    .jpeg({ quality: 85, mozjpeg: true })
    .toBuffer();
  return { bytes, largura, altura, lado: lugar.lado, esquerda: lugar.esquerda, topo: lugar.topo };
}
