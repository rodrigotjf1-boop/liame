import { type VideoFormat, type VideoPalette, type VideoRenderProps, videoPalette } from '@liame/contracts';
import { Easing, interpolate } from 'remotion';

// O desenho dos modelos (P43 aprovado em 11/11/2026, `mockups/prototipo-video-montado.html`): as cores, as fontes e os
// tamanhos do quadro da prévia, que tinha 260 px de largura no 9:16 e 280 px no 4:5 e no 1:1. Cada medida do protótipo
// (em px) é multiplicada pela escala do formato (a largura do vídeo dividida pela da prévia).

export const FONTE = { texto: 'Poppins', numero: '"JetBrains Mono"' } as const;

/** A cor de cada parte do modelo (a caixa, a faixa, a pílula e as letras de cada uma). */
export type Cores = VideoPalette;

/**
 * As cores deste vídeo (plano de conteúdo, PC2; D-PC-11 e D-PC-32): as da marca, quando o pedido traz as da identidade
 * visual confirmada (`colors`, conferidas no formato `#rrggbb`), ou as de hoje do Liame. Onde cada papel da identidade
 * entra no modelo está num lugar só, `videoPalette` (`@liame/contracts`), que a prévia da tela também usa: o fundo vai
 * atrás da foto, a faixa na faixa "Novidade", o destaque na pílula do preço, e as letras sobre a faixa e sobre o preço vão
 * na tinta que a identidade mandou (a legível quando o par não alcança 4,5:1).
 */
export function coresDoPedido(p: Pick<VideoRenderProps, 'colors'>): Cores {
  return videoPalette(p.colors);
}

const LARGURA_DA_PREVIA: Record<VideoFormat, number> = { '9x16': 260, '4x5': 280, '1x1': 280 };

/** A escala do formato: quantos pixels do vídeo valem 1 px do quadro da prévia. */
export function escala(formato: VideoFormat, largura: number): number {
  return largura / LARGURA_DA_PREVIA[formato];
}

/** A curva do protótipo (`--ease`). */
const CURVA = Easing.bezier(0.2, 0.8, 0.2, 1);
/** O texto entra em 0,35 s, como no protótipo. */
const ENTRADA_S = 0.35;

/** O texto que entra no segundo `inicio`: aparece e sobe 8 px (da prévia), como no protótipo. */
export function entrada(quadro: number, fps: number, inicio: number, s: number): { opacity: number; transform: string } {
  const p = interpolate(quadro, [inicio * fps, (inicio + ENTRADA_S) * fps], [0, 1], {
    easing: CURVA,
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  return { opacity: p, transform: `translateY(${((1 - p) * 8 * s).toFixed(2)}px)` };
}

/** O texto que entra no segundo `inicio` e sai no segundo `fim` (no Combo, o título sai quando o preço vem ao centro). */
export function entradaESaida(quadro: number, fps: number, inicio: number, fim: number, s: number): { opacity: number; transform: string } {
  const e = entrada(quadro, fps, inicio, s);
  const saida = interpolate(quadro, [fim * fps, (fim + ENTRADA_S) * fps], [1, 0], { easing: CURVA, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return { opacity: e.opacity * saida, transform: e.transform };
}
