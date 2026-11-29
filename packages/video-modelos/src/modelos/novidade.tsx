import type { VideoRenderProps } from '@liame/contracts';
import { AbsoluteFill, OffthreadVideo, useCurrentFrame, useVideoConfig } from 'remotion';
import { coresDoPedido, entrada, escala } from '../estilo';
import { Chamada, Faixa, Foto, Logo, Titulo } from '../partes';

// "Novidade da casa" (P43; D-A6-133): uma foto ou um vídeo de Fotos, a faixa "Novidade" aos 5%, o título e a chamada,
// sem linha do preço. Com o vídeo, sem zoom, o título aos 20% e a chamada aos 55% (o vídeo já se mexe), e o som do
// vídeo só quando pedido; com a foto, zoom leve (de 1 a 1,05), o título aos 12% e a chamada aos 60%. O pedido confere
// que o vídeo tem pelo menos a duração escolhida. As cores são as do pedido (as da marca ou as de hoje do Liame): o
// fundo atrás da mídia e a faixa "Novidade" com a tinta dela.

export function Novidade(p: VideoRenderProps) {
  const quadro = useCurrentFrame();
  const { fps, durationInFrames, width, height } = useVideoConfig();
  const s = escala(p.format, width);
  const D = p.duration_s;
  const x = quadro / durationInFrames;
  const midia = p.media[0];
  const video = midia?.kind === 'video';
  const cores = coresDoPedido(p);
  return (
    <AbsoluteFill style={{ backgroundColor: cores.fundo }}>
      {midia && video ? (
        <OffthreadVideo src={midia.url} muted={p.sound !== 'original'} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : null}
      {midia && !video ? <Foto url={midia.url} zoom={1 + 0.05 * x} /> : null}
      <Faixa s={s} cores={cores} estilo={entrada(quadro, fps, 0.05 * D, s)}>
        Novidade
      </Faixa>
      <Titulo s={s} cores={cores} altura={height} estilo={entrada(quadro, fps, (video ? 0.2 : 0.12) * D, s)}>
        {p.title}
      </Titulo>
      <Chamada s={s} cores={cores} altura={height} estilo={entrada(quadro, fps, (video ? 0.55 : 0.6) * D, s)}>
        {p.cta}
      </Chamada>
      {p.logo_url ? <Logo s={s} cores={cores} url={p.logo_url} topo="4%" /> : null}
    </AbsoluteFill>
  );
}
