'use client';

import type { BrandPhoto, ContentPlanItem, ContentPlanPiece } from '@liame/contracts';
import { useEffect, useState } from 'react';
import { api, chamar } from '@/lib/api';
import { disparar } from '@/lib/disparar';
import { type PostDaPrevia, PreviaDoItem } from './previa-do-item';

// A leitura da prévia na gaveta do item (PC15, parte 1): o post da peça (`/v1/posts/{id}`) e as Fotos da marca (a mídia,
// a capa e o original), cada um na sua leitura, quando a gaveta abre. Quem não vê as Fotos vê a prévia com a frase de que a
// mídia não pode ser mostrada. A tela da prévia fica em `PreviaDoItem`.

type Props = {
  item: Pick<ContentPlanItem, 'ai_media'>;
  peca: Pick<ContentPlanPiece, 'post'> | null;
  marca: string | null;
  podeVerFotos: boolean;
  idTitulo: string;
};

export function ComoVaiSair({ item, peca, marca, podeVerFotos, idTitulo }: Props) {
  const postId = peca?.post?.id ?? null;
  const [post, setPost] = useState<PostDaPrevia>(postId ? { tipo: 'carregando' } : null);
  const [fotos, setFotos] = useState<ReadonlyMap<string, BrandPhoto> | 'carregando' | null>(postId && marca && podeVerFotos ? 'carregando' : null);
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    if (!postId) return setPost(null);
    let vivo = true;
    setPost({ tipo: 'carregando' });
    disparar(
      chamar(() => api.GET('/v1/posts/{id}', { params: { path: { id: postId } } })).then((r) => {
        if (vivo) setPost(r.ok ? { tipo: 'ok', post: r.data } : { tipo: 'erro' });
      }),
    );
    return () => {
      vivo = false;
    };
  }, [postId, tentativa]);

  useEffect(() => {
    if (!postId || !marca || !podeVerFotos) return setFotos(null);
    let vivo = true;
    setFotos('carregando');
    disparar(
      chamar(() => api.GET('/v1/brand-photos', { params: { query: { brand_id: marca } } })).then((r) => {
        if (vivo) setFotos(r.ok ? new Map(r.data.items.map((f) => [f.id, f])) : null);
      }),
    );
    return () => {
      vivo = false;
    };
  }, [postId, marca, podeVerFotos, tentativa]);

  return <PreviaDoItem item={item} post={post} fotos={fotos} idTitulo={idTitulo} aoTentarDeNovo={() => setTentativa((t) => t + 1)} />;
}
