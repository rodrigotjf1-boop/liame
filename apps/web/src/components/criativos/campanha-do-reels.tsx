'use client';

import type { InstagramMedia, NewCampaignObjective } from '@liame/contracts';
import { Fragment, useState } from 'react';
import { numeroCurto } from '@/components/fotos/do-seu-instagram';
import { Icone } from '@/components/ui/icone';
import { comMaiuscula, diaDoReels, OBJETIVOS, palavrasDoPost, partesDaLegenda } from './campanha-nova-textos';

// A campanha a partir de um post já publicado no Instagram (A4, X5, parte 6; P42 aprovado em 11/11/2026; D-A4-46; a foto
// e o carrossel desde a PC9, parte 1, sem tela nova): o bloco do post na gaveta (o post como está, o que fica e o que o
// Liame põe) e a prévia do anúncio no Feed do Instagram (a miniatura, a faixa do botão e a legenda do post). A miniatura
// é a do próprio Instagram, no endereço da Meta. O Reels segue com as palavras do P42; a foto e o carrossel dizem o que são.

/** O post como está: a miniatura, o dia, a legenda e os números; o que fica e o que o Liame põe. */
export function BlocoDoPost({ post }: { post: InstagramMedia }) {
  const [semCapa, setSemCapa] = useState(!post.thumbnail_url);
  const p = palavrasDoPost(post.kind);
  const m = post.metrics;
  const numeros = (
    [
      [m.views, 'visualizações'],
      [m.likes, 'curtidas'],
      [m.comments, 'comentários'],
      [m.saved, 'salvamentos'],
    ] as const
  )
    .filter(([n]) => n !== null)
    .map(([n, nome]) => `${numeroCurto(n)} ${nome}`);
  return (
    <div className="pd-bloco">
      <p className="rotulo-marca">{comMaiuscula(p.o)}</p>
      <div className="cn-reels">
        <span className="cn-reels-capa">
          {semCapa ? (
            <Icone nome={post.kind === 'reels' ? 'video' : 'image'} />
          ) : (
            <img src={post.thumbnail_url!} alt="" referrerPolicy="no-referrer" onError={() => setSemCapa(true)} />
          )}
        </span>
        <div>
          <b>{`${p.nome} de ${diaDoReels(post.published_at)}`}</b>
          {post.caption ? <p>{post.caption}</p> : <small>O post não tem legenda.</small>}
          {numeros.length > 0 && <small>{numeros.join(' · ')}</small>}
        </div>
      </div>
      <dl className="cn-fica">
        <div>
          <dt>{p.fica}</dt>
          <dd>ficam como estão no post: o anúncio aponta para ele. A Meta não deixa mudar o texto de um anúncio feito de um post já publicado.</dd>
        </div>
        <div>
          <dt>O botão e o rastreio</dt>
          <dd>o Liame põe: o botão leva ao destino escolhido abaixo, com o rastreio do Liame.</dd>
        </div>
        <div>
          <dt>As curtidas e os comentários</dt>
          <dd>ficam no mesmo post.</dd>
        </div>
      </dl>
      <p className="campo-dica">{p.outroTexto}</p>
    </div>
  );
}

/**
 * O post que não vira anúncio pela legenda (D-A4-59; o estado `post-legenda` do P53): a miniatura, o nome e a legenda
 * como foi publicada, com as palavras de bebida marcadas.
 */
export function PostComBebida({ post, palavras }: { post: InstagramMedia; palavras: readonly string[] }) {
  const [semCapa, setSemCapa] = useState(!post.thumbnail_url);
  const p = palavrasDoPost(post.kind);
  return (
    <div className="cn-reels">
      <span className="cn-reels-capa">
        {semCapa ? (
          <Icone nome={post.kind === 'reels' ? 'video' : 'image'} />
        ) : (
          <img src={post.thumbnail_url!} alt="" referrerPolicy="no-referrer" onError={() => setSemCapa(true)} />
        )}
      </span>
      <div>
        <b>{`${p.nome} de ${diaDoReels(post.published_at)}`}</b>
        <small>A legenda, como foi publicada</small>
        <blockquote className="cn-legenda">
          <p>
            {partesDaLegenda(post.caption, palavras).map((x, i) =>
              x.marcada ? <mark key={i}>{x.texto}</mark> : <Fragment key={i}>{x.texto}</Fragment>,
            )}
          </p>
        </blockquote>
      </div>
    </div>
  );
}

/** A forma da miniatura no Feed (a mesma régua da prévia da peça): em pé, deitada ou quadrada. */
function formaDaImagem(largura: number, altura: number): 'alta' | 'deitada' | 'quadrada' {
  return altura > largura * 1.05 ? 'alta' : largura > altura * 1.05 ? 'deitada' : 'quadrada';
}

/**
 * A prévia do anúncio do post no Feed do Instagram: quem assina, a miniatura, o botão e a legenda. O Reels em 4:5, como o
 * Feed recorta, com o "play"; a foto e o carrossel na forma da própria imagem (a capa, no carrossel), como a prévia da
 * peça faz com a foto de Fotos. `tipo`: o do post (o da aba, ou o que a campanha guardou); nulo, as palavras de "post".
 */
export function PreviaDoPost({
  post,
  tipo,
  objetivo,
  nome,
}: {
  post: Pick<InstagramMedia, 'thumbnail_url' | 'caption'> | null;
  tipo: string | null;
  objetivo: NewCampaignObjective;
  nome: string;
}) {
  const [semCapa, setSemCapa] = useState(!post?.thumbnail_url);
  const [forma, setForma] = useState<'alta' | 'deitada' | 'quadrada'>(tipo === 'reels' ? 'alta' : 'quadrada');
  const p = palavrasDoPost(tipo);
  const reels = tipo === 'reels';
  const iniciais = nome
    .replace('@', '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((x) => x.charAt(0).toLocaleUpperCase('pt-BR'))
    .join('');
  return (
    <div className="previa cn-previa" role="group" aria-label="Prévia do anúncio no Feed do Instagram">
      <div className="pv-cab">
        <span className="pv-av" aria-hidden="true">
          {iniciais || <Icone nome="store" pequeno />}
        </span>
        <span className="pv-quem">
          <b>{nome || 'O Instagram da Página'}</b>
          <small>Patrocinado</small>
        </span>
      </div>
      <div className={`cn-midia ${semCapa ? 'cn-midia--vazia' : `cn-midia--${forma}`}`}>
        {semCapa ? (
          <span>
            <Icone nome={reels ? 'video' : 'image'} />
            {post ? p.semCapa : `${comMaiuscula(p.o)} saiu da leitura do Instagram da marca.`}
          </span>
        ) : (
          <>
            <img
              src={post!.thumbnail_url!}
              alt={post!.caption ? `${p.capa}: ${post!.caption}` : p.capa}
              referrerPolicy="no-referrer"
              onError={() => setSemCapa(true)}
              onLoad={(e) => {
                // O Reels fica em 4:5 (o Feed recorta); a foto e o carrossel, na forma da imagem que veio.
                if (!reels && e.currentTarget.naturalWidth > 0) setForma(formaDaImagem(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight));
              }}
            />
            {reels && (
              <span className="cn-play" aria-hidden="true">
                <Icone nome="play" />
              </span>
            )}
          </>
        )}
      </div>
      <div className="cn-ig-cta">
        <span>{OBJETIVOS[objetivo].botao}</span>
        <Icone nome="chevron-right" pequeno />
      </div>
      {post?.caption && (
        <p className="pv-texto cn-ig-texto">
          {nome && <b>{nome}</b>} {post.caption}
        </p>
      )}
    </div>
  );
}
