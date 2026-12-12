import { lugarDoSimbolo, svgDoSimbolo } from '@liame/contracts';
import { AbsoluteFill, OffthreadVideo } from 'remotion';

// O símbolo de IA no vídeo criado do zero (A7, W15g; D-A7-135 a D-A7-138; protótipo P54, aprovado pelo dono em 11/12/2026
// com o símbolo do chip): o vídeo inteiro, do jeito que veio, com o chip "IA" desenhado pelo Liame
// (`packages/contracts/src/simbolo-de-ia.ts`) parado no mesmo canto da imagem (no 9:16, a 6% da direita e com a borda de
// baixo a 35% da base; no 1:1, a 4%/4%), do primeiro ao último quadro. O serviço `liame-render` monta esta cópia ao lado do
// original (que fica sem o símbolo): tirar ou pôr o símbolo depois não refaz nada.

/** O pedido da cópia com o símbolo (não é um modelo da lista do vídeo montado: só o serviço pede). */
export type PropsDoSimbolo = {
  /** O endereço de leitura do vídeo original (assinado, curto). */
  video_url: string;
  largura: number;
  altura: number;
  duracao_ms: number;
  com_audio: boolean;
};

export function ComSimbolo(p: PropsDoSimbolo) {
  const lugar = lugarDoSimbolo(p.largura, p.altura);
  const desenho = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgDoSimbolo(lugar.lado))}`;
  return (
    <AbsoluteFill style={{ backgroundColor: '#000' }}>
      <OffthreadVideo src={p.video_url} muted={!p.com_audio} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain' }} />
      <img src={desenho} alt="" width={lugar.lado} height={lugar.lado} style={{ position: 'absolute', left: lugar.esquerda, top: lugar.topo, width: lugar.lado, height: lugar.lado }} />
    </AbsoluteFill>
  );
}
