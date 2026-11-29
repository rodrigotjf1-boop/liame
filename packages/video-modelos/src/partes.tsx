import type { CSSProperties, ReactNode } from 'react';
import { Img } from 'remotion';
import { type Cores, FONTE } from './estilo';

// As partes que os modelos dividem, com as medidas do protótipo (P43) já multiplicadas pela escala `s` e as cores do
// pedido (`cores`: as da marca ou as de hoje do Liame, `coresDoPedido`). Cada texto vai na tinta da caixa em que está:
// o título na caixa clara, a chamada e a legenda na caixa escura, a faixa e o preço na tinta que a identidade mandou.

type Base = { s: number; cores: Cores; estilo: { opacity: number; transform: string } };

/** O título: a faixa clara em cima, centralizada. */
export function Titulo({ s, cores, estilo, altura, children }: Base & { altura: number; children: ReactNode }) {
  return (
    <div
      style={{
        position: 'absolute',
        left: '7%',
        right: '7%',
        top: altura * 0.04 + 40 * s,
        padding: `${6 * s}px ${10 * s}px`,
        borderRadius: 8 * s,
        background: cores.claro,
        color: cores.tinta,
        fontFamily: FONTE.texto,
        fontSize: 16 * s,
        fontWeight: 700,
        lineHeight: 1.2,
        textAlign: 'center',
        overflowWrap: 'anywhere',
        ...estilo,
      }}
    >
      {children}
    </div>
  );
}

/**
 * A linha do preço: a pílula (âmbar, ou o destaque da marca), com a fonte dos números e o preço na tinta que a identidade
 * mandou. No fim do Combo ela vem ao centro, maior (`centro`, como o `.p43-quadro--combo-fim` do protótipo).
 */
export function Preco({ s, cores, estilo, baixo, centro = false, children }: Base & { baixo: string; centro?: boolean; children: ReactNode }) {
  return (
    <div
      style={{
        position: 'absolute',
        ...(centro ? { left: 0, right: 0, width: 'fit-content', marginInline: 'auto' } : { left: '7%' }),
        bottom: baixo,
        maxWidth: '86%',
        padding: `${4 * s}px ${12 * s}px`,
        borderRadius: 999 * s,
        background: cores.preco,
        color: cores.precoTinta,
        fontFamily: FONTE.numero,
        fontSize: (centro ? 22 : 18) * s,
        fontWeight: 700,
        lineHeight: 1.3,
        overflowWrap: 'anywhere',
        ...estilo,
      }}
    >
      {children}
    </div>
  );
}

/**
 * A faixa "Novidade" no canto de cima, colada à esquerda (só no modelo "Novidade da casa"), na cor da faixa (a coral, ou a
 * da marca) e com as letras na tinta que a identidade mandou.
 */
export function Faixa({ s, cores, estilo, children }: Base & { children: ReactNode }) {
  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        top: '4%',
        padding: `${3 * s}px ${12 * s}px ${3 * s}px ${10 * s}px`,
        borderRadius: `0 ${999 * s}px ${999 * s}px 0`,
        background: cores.faixa,
        color: cores.faixaTinta,
        fontFamily: FONTE.texto,
        fontSize: 12 * s,
        fontWeight: 700,
        letterSpacing: '0.08em',
        textTransform: 'uppercase',
        ...estilo,
      }}
    >
      {children}
    </div>
  );
}

/** A chamada: a faixa escura embaixo, centralizada. */
export function Chamada({ s, cores, estilo, altura, children }: Base & { altura: number; children: ReactNode }) {
  return (
    <div
      style={{
        position: 'absolute',
        left: '7%',
        right: '7%',
        bottom: Math.max(altura * 0.08, 36 * s),
        padding: `${6 * s}px ${10 * s}px`,
        borderRadius: 8 * s,
        background: cores.tinta,
        color: cores.claro,
        fontFamily: FONTE.texto,
        fontSize: 13 * s,
        fontWeight: 600,
        lineHeight: 1.25,
        textAlign: 'center',
        overflowWrap: 'anywhere',
        ...estilo,
      }}
    >
      {children}
    </div>
  );
}

/**
 * A legenda de um corte dos "Melhores momentos" (P46, `.p46-v-leg`): a faixa escura embaixo, centralizada, um pouco
 * acima da chamada dos outros modelos (aos 9%) e com a letra um pouco maior.
 */
export function Legenda({ s, cores, estilo, altura, children }: Base & { altura: number; children: ReactNode }) {
  return (
    <div
      style={{
        position: 'absolute',
        left: '7%',
        right: '7%',
        bottom: Math.max(altura * 0.09, 38 * s),
        padding: `${6 * s}px ${10 * s}px`,
        borderRadius: 8 * s,
        background: cores.tinta,
        color: cores.claro,
        fontFamily: FONTE.texto,
        fontSize: 14 * s,
        fontWeight: 600,
        lineHeight: 1.25,
        textAlign: 'center',
        overflowWrap: 'anywhere',
        ...estilo,
      }}
    >
      {children}
    </div>
  );
}

/** A logo de Minha marca no selo redondo claro, no canto de cima. */
export function Logo({ s, cores, url, topo }: { s: number; cores: Cores; url: string; topo: string }) {
  const lado = 34 * s;
  return (
    <div
      style={{
        position: 'absolute',
        right: '6%',
        top: topo,
        width: lado,
        height: lado,
        borderRadius: '50%',
        background: cores.claro,
        overflow: 'hidden',
        display: 'grid',
        placeItems: 'center',
      }}
    >
      <Img src={url} style={{ width: '78%', height: '78%', objectFit: 'contain' }} />
    </div>
  );
}

/** A foto inteira no quadro (cobrindo), com o zoom do modelo. */
export function Foto({ url, zoom, extra }: { url: string; zoom: number; extra?: CSSProperties }) {
  return (
    <Img
      src={url}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        objectFit: 'cover',
        transformOrigin: '50% 55%',
        transform: `scale(${zoom.toFixed(4)})`,
        ...extra,
      }}
    />
  );
}
