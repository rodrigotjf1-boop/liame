'use client';

import type { AdPieceOptionsResponse } from '@liame/contracts';
import { useEffect, useId, useState } from 'react';
import { marcaDaOferta } from '@/components/criativos/bebida-textos';
import { api, chamar } from '@/lib/api';
import { disparar } from '@/lib/disparar';

// As ofertas de Minha marca que citam bebida alcoólica (A4, X10; protótipo P53, o cartão "Ofertas"): cada uma com a
// marca do caminho dela (com a cláusula e 18+, sem anúncio, ou "mais de uma unidade"), pelo mesmo detector do pedido da
// peça (`GET /v1/ad-pieces/options`). Sem oferta que cite bebida, nada aparece; sem a leitura, também não (a parte das
// ofertas abre do mesmo jeito). `rodada` lê de novo depois de mudar o ajuste ou as ofertas.

type Lida = { brandId: string; ofertas: AdPieceOptionsResponse['offers']; bebida: AdPieceOptionsResponse['alcohol'] };

export function OfertasComBebida({ brandId, rodada }: { brandId: string; rodada: string }) {
  const ids = useId();
  const [lida, setLida] = useState<Lida | null>(null);

  useEffect(() => {
    let vale = true;
    disparar(
      chamar(() => api.GET('/v1/ad-pieces/options', { params: { query: { brand_id: brandId } } })).then((r) => {
        if (vale && r.ok) setLida({ brandId, ofertas: r.data.offers, bebida: r.data.alcohol });
      }),
    );
    return () => {
      vale = false;
    };
  }, [brandId, rodada]);

  if (!lida || lida.brandId !== brandId) return null;
  const comBebida = lida.ofertas.flatMap((o) => {
    const marca = marcaDaOferta(o, lida.bebida);
    return marca ? [{ o, marca }] : [];
  });
  if (!comBebida.length) return null;
  return (
    <div className="mk-ofertas-bebida">
      <p className="rotulo-marca" id={`${ids}-t`}>
        Ofertas que citam bebida alcoólica
      </p>
      <ul aria-labelledby={`${ids}-t`}>
        {comBebida.map(({ o, marca }, i) => (
          <li key={`${i}-${o.text}`}>
            <span>{o.text}</span>
            <span className={`st st--${marca.tom}`}>
              <span className="dot" aria-hidden="true" />
              {marca.rotulo}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
