import { VIDEO_RENDER_FPS, VIDEO_RENDER_SIZES, type VideoRenderProps, type VideoTemplate } from '@liame/contracts';
import { type CalculateMetadataFunction, Composition } from 'remotion';
import { carregarFontes } from './fontes';
import { Combo } from './modelos/combo';
import { Destaque } from './modelos/destaque';
import { Momentos, quadrosDosCortes } from './modelos/momentos';
import { Novidade } from './modelos/novidade';
import { ComSimbolo, type PropsDoSimbolo } from './modelos/simbolo';

/** O id da composição da cópia com o símbolo de IA (o serviço `liame-render` pede por ele; fora da lista do vídeo montado). */
export const COMPOSICAO_DO_SIMBOLO = 'simbolo';

// Os modelos do vídeo montado (A6 · Z15). O id de cada composição é o `template` do pedido; as medidas e a duração saem
// do pedido (o formato e os segundos). "Produto em destaque" (parte 2b), "Combo com preço" e "Novidade da casa" (parte 3);
// "Os melhores momentos" (A6 · Z16) dura a soma dos cortes.

carregarFontes();

const EXEMPLO: Record<VideoTemplate, VideoRenderProps> = {
  destaque: { template: 'destaque', format: '9x16', duration_s: 10, media: [], title: 'Smash duplo na chapa', price_line: 'R$ 39,90', cta: 'Peça pelo link da bio', logo_url: null, sound: 'sem' },
  combo: { template: 'combo', format: '4x5', duration_s: 15, media: [], title: 'Sexta é dia de combo', price_line: 'R$ 39,90', cta: 'Já escolheu o seu?', logo_url: null, sound: 'sem' },
  novidade: { template: 'novidade', format: '1x1', duration_s: 6, media: [], title: 'Smash duplo, direto da chapa', price_line: null, cta: 'Peça pelo link da bio', logo_url: null, sound: 'sem' },
  momentos: { template: 'momentos', format: '9x16', duration_s: 10, media: [], title: 'Os melhores momentos', price_line: null, cta: '', logo_url: null, sound: 'sem' },
};

const medidas: CalculateMetadataFunction<VideoRenderProps> = ({ props }) => {
  const m = VIDEO_RENDER_SIZES[props.format];
  const cortes = props.template === 'momentos' && props.cuts?.length ? quadrosDosCortes(props.cuts, VIDEO_RENDER_FPS) : 0;
  return { width: m.width, height: m.height, durationInFrames: cortes || props.duration_s * VIDEO_RENDER_FPS, fps: VIDEO_RENDER_FPS };
};

const COMPONENTES = { destaque: Destaque, combo: Combo, novidade: Novidade, momentos: Momentos } as const;

/** A cópia com o símbolo de IA (A7, W15g): as medidas e a duração são as do vídeo criado. */
const EXEMPLO_DO_SIMBOLO: PropsDoSimbolo = { video_url: '', largura: 720, altura: 1280, duracao_ms: 8000, com_audio: false };
const medidasDoSimbolo: CalculateMetadataFunction<PropsDoSimbolo> = ({ props }) => ({
  width: props.largura,
  height: props.altura,
  durationInFrames: Math.max(1, Math.round((props.duracao_ms / 1000) * VIDEO_RENDER_FPS)),
  fps: VIDEO_RENDER_FPS,
});

export function Raiz() {
  return (
    <>
      <Composition
        id={COMPOSICAO_DO_SIMBOLO}
        component={ComSimbolo}
        fps={VIDEO_RENDER_FPS}
        width={EXEMPLO_DO_SIMBOLO.largura}
        height={EXEMPLO_DO_SIMBOLO.altura}
        durationInFrames={Math.round((EXEMPLO_DO_SIMBOLO.duracao_ms / 1000) * VIDEO_RENDER_FPS)}
        defaultProps={EXEMPLO_DO_SIMBOLO}
        calculateMetadata={medidasDoSimbolo}
      />
      {(Object.keys(COMPONENTES) as VideoTemplate[]).map((id) => (
        <Composition
          key={id}
          id={id}
          component={COMPONENTES[id]}
          fps={VIDEO_RENDER_FPS}
          width={1080}
          height={1920}
          durationInFrames={EXEMPLO[id].duration_s * VIDEO_RENDER_FPS}
          defaultProps={EXEMPLO[id]}
          calculateMetadata={medidas}
        />
      ))}
    </>
  );
}
