'use client';

import type { BrandPhoto } from '@liame/contracts';
import type { CSSProperties } from 'react';
import { Icone } from '@/components/ui/icone';
import { emPeNoStory } from './story-do-post';
import { NOME_DO_CANAL } from './textos';
import { duracaoDoVideo, ehVideoPronto, videoNoTempo } from './video-do-post';

// Como o Story sai num canal (P41, aprovado pelo dono em 11/11/2026; A6, Z13, parte 2): a tela em pé, a barra de cima, o
// nome da conta e a mídia inteira (cobrindo a tela quando ela é em pé; com faixas quando não é). O vídeo mostra a capa
// guardada com ele (ou o quadro do começo) e a duração. Com o texto na imagem (PC19, a P51 v3), a faixa com as cores da
// marca acima da parte de baixo da tela, como o Liame desenha na hora de publicar; a foto que não é em pé fica acima dela,
// sobre o fundo da marca.

type Props = {
  canal: string;
  conta: string | null;
  midia: BrandPhoto;
  /** O texto escrito na imagem do Story de foto e as cores da faixa (o `story_text` e o `story_colors` do post). */
  texto?: { texto: string; cores: { fundo: string; faixa: string; faixa_tinta: string } } | null;
};

export function PreviaDoStory({ canal, conta, midia, texto = null }: Props) {
  const video = ehVideoPronto(midia) ? midia : null;
  // Com o texto na imagem, a conta da montagem no servidor (ERR-322).
  const emPe = emPeNoStory(midia, texto !== null);
  const naImagem = video ? null : texto;
  const alt = video ? `Vídeo: ${video.description || video.product || 'sem produto'}, ${duracaoDoVideo(video)}` : midia.description || `Foto do produto: ${midia.product ?? 'sem produto'}`;
  const nome = conta ?? (canal === 'instagram' ? 'Instagram da marca' : 'Página da marca');
  return (
    <div className="po-previa po-story-previa" role="group" aria-label={`Como sai: ${NOME_DO_CANAL[canal] ?? canal}, como Story${naImagem ? `, com o texto na imagem: ${naImagem.texto}` : ''}`}>
      <div
        className={`po-story${emPe ? '' : ' po-story--faixas'}${naImagem ? ' po-story--texto' : ''}`}
        style={naImagem ? ({ '--story-fundo': naImagem.cores.fundo, '--story-faixa': naImagem.cores.faixa, '--story-faixa-tinta': naImagem.cores.faixa_tinta } as CSSProperties) : undefined}
      >
        <span className="po-story-barra" aria-hidden="true">
          <span />
        </span>
        <span className="po-story-cab">
          <span className="po-avatar" aria-hidden="true">
            {nome.replace('@', '').slice(0, 2).toUpperCase()}
          </span>
          <b>{nome}</b>
          <span>agora</span>
        </span>
        {video && !video.video.has_cover ? (
          <video src={videoNoTempo(video.url, 100)} muted playsInline preload="metadata" aria-label={alt} />
        ) : (
          <img src={video ? video.thumbnail_url : midia.url} alt={alt} referrerPolicy="no-referrer" />
        )}
        {video && (
          <>
            <span className="po-story-tocar" aria-hidden="true">
              <Icone nome="play" />
            </span>
            <span className="po-story-dur" aria-hidden="true">
              {duracaoDoVideo(video)}
            </span>
          </>
        )}
        {naImagem && (
          <span className="po-story-faixa" aria-hidden="true">
            {naImagem.texto}
          </span>
        )}
      </div>
    </div>
  );
}
