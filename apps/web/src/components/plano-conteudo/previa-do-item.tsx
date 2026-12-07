'use client';

import type { BrandPhoto, ContentPlanItem, PostResponse } from '@liame/contracts';
import { ehCarrossel } from '@/components/agenda/carrossel-do-post';
import { PreviasDoPost } from '@/components/agenda/previas-do-post';
import { Icone } from '@/components/ui/icone';

// "Como vai sair" na gaveta do item (PC15, parte 1; §18.6, "Ver"; o P51): a prévia do post da peça (feed, carrossel,
// Reels ou Story, pela MESMA prévia da Agenda e de Aprovações) e, quando a IA ajustou a foto do post, o original ao lado,
// sem o texto. Antes de a peça ficar pronta não há post: a frase diz quando a prévia aparece.

/** A leitura do post da peça: nula sem post (a peça ainda não ficou pronta). */
export type PostDaPrevia = { tipo: 'ok'; post: PostResponse } | { tipo: 'carregando' } | { tipo: 'erro' } | null;

type Props = {
  item: Pick<ContentPlanItem, 'ai_media'>;
  post: PostDaPrevia;
  /** As Fotos da marca; nulas quando não foram lidas (sem o acesso às Fotos, ou a leitura falhou). */
  fotos: ReadonlyMap<string, BrandPhoto> | 'carregando' | null;
  idTitulo: string;
  aoTentarDeNovo?: () => void;
};

const SEM_AS_FOTOS = 'A mídia não pode ser mostrada aqui: as Fotos da marca não foram lidas.';
const ABRINDO_AS_FOTOS = 'Abrindo a mídia de Fotos…';

/** O post da peça com o original no lugar da foto ajustada, sem o texto (o original ao lado mostra só a mídia). */
function comOOriginal(post: PostResponse, originalId: string): PostResponse {
  return { ...post, photo_id: originalId, channels: post.channels.map((c) => ({ ...c, text: '' })) };
}

export function PreviaDoItem({ item, post, fotos: lidas, idTitulo, aoTentarDeNovo }: Props) {
  const fotos = lidas === 'carregando' ? null : lidas;
  const semFoto = lidas === 'carregando' ? ABRINDO_AS_FOTOS : SEM_AS_FOTOS;
  const ia = item.ai_media ?? null;
  const p = post?.tipo === 'ok' ? post.post : null;
  const original = ia?.original_id && fotos ? (fotos.get(ia.original_id) ?? null) : null;
  // O original ao lado só quando a foto ajustada é a mídia do post (a foto, o Story); no carrossel e no Reels, a prévia dele.
  const aoLado = !!p && !!ia && !!original && p.photo_id === ia.photo_id && !ehCarrossel(p);
  const midiaDe = (x: PostResponse): BrandPhoto | null => (x.photo_id && fotos ? (fotos.get(x.photo_id) ?? null) : null);
  const capaDe = (x: PostResponse): BrandPhoto | null => (x.cover_photo_id && fotos ? (fotos.get(x.cover_photo_id) ?? null) : null);
  return (
    <section className="p47-g-bloco" aria-labelledby={idTitulo} data-p51-previa>
      <h3 id={idTitulo}>{aoLado ? 'Como vai sair, com o original ao lado' : 'Como vai sair'}</h3>
      {post === null && <p className="lite-frase">A prévia aparece quando a peça do item ficar pronta: o texto é escrito com ela.</p>}
      {post?.tipo === 'carregando' && (
        <p className="lite-frase" role="status">
          Abrindo a prévia…
        </p>
      )}
      {post?.tipo === 'erro' && (
        <p className="p47-nota" role="alert">
          <Icone nome="alert" pequeno />
          <span>
            A prévia não abriu agora; o item não mudou.{' '}
            {aoTentarDeNovo && (
              <button className="btn btn--sm" type="button" onClick={aoTentarDeNovo}>
                Tentar de novo
              </button>
            )}
          </span>
        </p>
      )}
      {p &&
        (aoLado && original ? (
          <div className="p51-lado">
            <div className="p51-lado-col" data-p51-original>
              <h4>O original</h4>
              <PreviasDoPost key={`original-${p.id}`} post={comOOriginal(p, original.id)} foto={original} fotos={fotos ?? undefined} />
            </div>
            <div className="p51-lado-col">
              <h4>Como vai sair</h4>
              <PreviasDoPost key={`post-${p.id}`} post={p} foto={midiaDe(p)} capaFoto={capaDe(p)} fotos={fotos ?? undefined} />
            </div>
          </div>
        ) : (
          <PreviasDoPost key={`post-${p.id}`} post={p} foto={midiaDe(p)} capaFoto={capaDe(p)} fotos={fotos ?? undefined} {...(fotos ? {} : { semFoto })} />
        ))}
    </section>
  );
}
