'use client';

import type { BrandPhoto, PostResponse } from '@liame/contracts';
import { useState } from 'react';
import { Icone } from '@/components/ui/icone';
import { ehCarrossel, fotosDoCarrossel, NOTA_DA_PAGINA, notaDoInstagram, proporcaoDoPost } from './carrossel-do-post';
import { PreviaDoCanal } from './previa-do-canal';
import { PreviaDoReels } from './previa-do-reels';
import { PreviaDoStory } from './previa-do-story';
import { avisoDasFaixas, ehStory, emPeNoStory, notaDoStory } from './story-do-post';
import { CANAL_DO_PERFIL, formatoDaPrevia, NOME_DO_CANAL, ondeVaiInteira } from './textos';
import { capaDoPost, ehPostComVideo, ehVideoPronto } from './video-do-post';

// Como o post sai em cada canal (P19): as abas dos canais (quando são dois), a prévia do canal escolhido e as notas do
// Instagram (o recorte que ele pede e a legenda sem link). Na gaveta do post da Agenda e no pedido em Aprovações. Quem
// usa troca a `key` quando o post muda: a aba volta para o primeiro canal. O post com vídeo (P37, parte B; A6, Z10,
// parte 4b) mostra o Reels, com a capa escolhida no pedido. O carrossel (PC7, parte 2) mostra as fotos dele: no
// Instagram, na proporção da primeira, com os pontos; na Página, inteiras. O Perfil no Google (A6, Z5): a foto, o texto e
// o botão "Pedir online" com o link do post.

type Props = {
  post: Pick<PostResponse, 'channels' | 'crop_pos' | 'photo_id' | 'media' | 'cover_photo_id' | 'cover_offset_ms' | 'format' | 'items' | 'carousel_aspect' | 'story_text' | 'story_colors'> & { link?: string | null };
  /** A foto do post (das Fotos); nula quando ela saiu das Fotos, ou a lista não pôde ser lida, ou quem vê não vê as Fotos. No post com vídeo, o vídeo. */
  foto: BrandPhoto | null;
  /** No post com vídeo, a foto escolhida como capa, quando ela está na lista das Fotos. */
  capaFoto?: BrandPhoto | null;
  /** As Fotos da marca, para as fotos do carrossel (PC7, parte 2); sem elas, cada foto diz que não pôde ser mostrada. */
  fotos?: ReadonlyMap<string, BrandPhoto>;
  /** O que dizer no lugar da foto que existe mas não pode ser mostrada aqui. */
  semFoto?: string;
  aoFalharImagem?: () => void;
};

export function PreviasDoPost({ post, foto, capaFoto = null, fotos, semFoto, aoFalharImagem }: Props) {
  const [aba, setAba] = useState(post.channels[0]?.channel ?? 'instagram');
  const canal = post.channels.find((c) => c.channel === aba) ?? post.channels[0];
  // O carrossel (PC7, parte 2): as fotos na ordem, a proporção da primeira e as notas de cada canal.
  if (ehCarrossel(post)) {
    const lista = fotosDoCarrossel(post, fotos);
    const proporcao = proporcaoDoPost(post, lista[0]?.foto ?? null);
    const comPagina = post.channels.some((c) => c.channel === 'facebook');
    return (
      <>
        {post.channels.length > 1 && (
          <div className="seg po-canais-seg" role="group" aria-label="Ver como sai em">
            {post.channels.map((c) => (
              <button key={c.channel} type="button" aria-pressed={c.channel === canal?.channel} onClick={() => setAba(c.channel)}>
                {NOME_DO_CANAL[c.channel] ?? c.channel}
              </button>
            ))}
          </div>
        )}
        {canal && (
          <PreviaDoCanal
            canal={canal.channel}
            conta={canal.account_name}
            texto={canal.text}
            foto={null}
            recorte={null}
            carrossel={{ fotos: lista, proporcao }}
            aoFalharImagem={aoFalharImagem}
            link={post.link ?? null}
          />
        )}
        {canal?.channel === 'instagram' && (
          <>
            <p className="po-nota">
              <Icone nome="layers" pequeno />
              <span>{notaDoInstagram(proporcao, lista.length, comPagina)}</span>
            </p>
            <p className="po-nota">
              <Icone nome="link" pequeno />
              <span>No Instagram, a legenda não tem link que abre: o texto diz onde pedir (&ldquo;Peça pelo link da bio&rdquo;).</span>
            </p>
          </>
        )}
        {canal?.channel === 'facebook' && (
          <p className="po-nota">
            <Icone nome="layers" pequeno />
            <span>
              {NOTA_DA_PAGINA}
              {post.link ? ' O link do post vai no fim do texto, com o código só deste post: o pedido por ele fica separado dos anúncios.' : ''}
            </span>
          </p>
        )}
      </>
    );
  }
  const comVideo = ehPostComVideo(post);
  const video = comVideo && foto && ehVideoPronto(foto) ? foto : null;
  const formato = foto && !comVideo ? formatoDaPrevia(canal?.channel ?? 'facebook', foto.width, foto.height) : 'inteira';
  const naoMostra = semFoto ?? (comVideo ? 'O vídeo deste post não pôde ser mostrado aqui.' : 'A foto deste post não pôde ser mostrada aqui.');
  const apagada = comVideo ? 'O vídeo deste post foi apagado nas Fotos: ele não sai.' : 'A foto deste post foi apagada nas Fotos: ele não sai.';
  // O Story (P41; A6, Z13): a tela em pé, sem texto, e as notas dele.
  if (ehStory(post)) {
    // O texto vai escrito na imagem (PC19): a foto em pé e o aviso pela conta da montagem (ERR-322).
    const comTextoNaImagem = Boolean(post.story_text && post.story_colors);
    return (
      <>
        {post.channels.length > 1 && (
          <div className="seg po-canais-seg" role="group" aria-label="Ver como sai em">
            {post.channels.map((c) => (
              <button key={c.channel} type="button" aria-pressed={c.channel === canal?.channel} onClick={() => setAba(c.channel)}>
                {NOME_DO_CANAL[c.channel] ?? c.channel}
              </button>
            ))}
          </div>
        )}
        {canal && foto ? (
          <PreviaDoStory
            canal={canal.channel}
            conta={canal.account_name}
            midia={foto}
            texto={post.story_text && post.story_colors ? { texto: post.story_text, cores: post.story_colors } : null}
          />
        ) : (
          <p className="po-nota">
            <Icone nome={comVideo ? 'video' : 'image'} pequeno />
            <span>{post.photo_id ? naoMostra.replace('deste post', 'deste Story') : apagada.replace('deste post', 'deste Story')}</span>
          </p>
        )}
        {foto && !emPeNoStory(foto, comTextoNaImagem) && (
          <p className="po-nota">
            <Icone nome="info" pequeno />
            <span>{avisoDasFaixas(foto, comTextoNaImagem)}</span>
          </p>
        )}
        <p className="po-nota">
          <Icone nome="info" pequeno />
          <span>{notaDoStory(post)}</span>
        </p>
      </>
    );
  }
  return (
    <>
      {post.channels.length > 1 && (
        <div className="seg po-canais-seg" role="group" aria-label="Ver como sai em">
          {post.channels.map((c) => (
            <button key={c.channel} type="button" aria-pressed={c.channel === canal?.channel} onClick={() => setAba(c.channel)}>
              {NOME_DO_CANAL[c.channel] ?? c.channel}
            </button>
          ))}
        </div>
      )}
      {canal && video && (
        <PreviaDoReels canal={canal.channel} conta={canal.account_name} texto={canal.text} video={video} capa={capaDoPost(post, video, capaFoto)} link={post.link ?? null} />
      )}
      {canal && !video && (
        <PreviaDoCanal
          canal={canal.channel}
          conta={canal.account_name}
          texto={canal.text}
          foto={comVideo ? null : foto}
          recorte={post.crop_pos}
          semFoto={post.photo_id ? naoMostra : apagada}
          aoFalharImagem={aoFalharImagem}
          link={post.link ?? null}
          botao={Boolean(post.link)}
        />
      )}
      {canal?.channel === 'instagram' && formato !== 'inteira' && (
        <p className="po-nota">
          <Icone nome="info" pequeno />
          <span>
            No Instagram, a foto sai recortada em {formato === 'alta' ? '4:5, em pé' : '1,91:1, deitada'}: a foto inteira é {formato === 'alta' ? 'mais alta' : 'mais larga'} do que o Instagram aceita.
            {ondeVaiInteira(post.channels.map((c) => c.channel), 'ela')}
          </span>
        </p>
      )}
      {canal?.channel === 'instagram' && (
        <p className="po-nota">
          <Icone nome="link" pequeno />
          <span>No Instagram, a legenda não tem link que abre: o texto diz onde pedir (&ldquo;Peça pelo link da bio&rdquo;).</span>
        </p>
      )}
      {canal?.channel === 'facebook' && post.link && (
        <p className="po-nota">
          <Icone nome="link" pequeno />
          <span>O link do post vai no fim do texto da Página, com o código só deste post: o pedido por ele fica separado dos anúncios.</span>
        </p>
      )}
      {/* O Perfil no Google (A6, Z5; P19): o link do post vai no botão "Pedir online"; sem ele, o post sai sem o botão. */}
      {canal?.channel === CANAL_DO_PERFIL && (
        <p className="po-nota">
          <Icone nome="link" pequeno />
          <span>
            {post.link
              ? 'No Perfil no Google, o link do post vai no botão “Pedir online”, com o código só deste post: o pedido por ele fica separado dos anúncios.'
              : 'No Perfil no Google, o post sai sem o botão “Pedir online”: ele não tem o link do post.'}
          </span>
        </p>
      )}
    </>
  );
}
