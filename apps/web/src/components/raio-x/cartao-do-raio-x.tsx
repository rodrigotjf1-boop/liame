'use client';

import type { ContentInstagramXrayResponse } from '@liame/contracts';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Icone } from '@/components/ui/icone';
import { api, chamar } from '@/lib/api';
import { useAgora } from '@/lib/agora';
import { disparar } from '@/lib/disparar';
import { linhaDoCartao } from './textos';

// O cartão "Raio-x do Instagram" em Minha marca (P48; D-PC-30): três números (o formato que mais alcança, a melhor faixa
// e a tendência do alcance) e o botão que abre a página. Só com a função `plano_conteudo` liberada; sem ela (ou sem
// resposta), Minha marca fica como sempre foi, como a linha da Região.

export function CartaoDoRaioX({ brandId }: { brandId: string }) {
  const [dados, setDados] = useState<{ marca: string; r: ContentInstagramXrayResponse } | null>(null);
  const agora = useAgora();

  useEffect(() => {
    let vale = true;
    disparar(
      chamar(() => api.GET('/v1/content/instagram-xray', { params: { query: { brand_id: brandId } } })).then((r) => {
        if (vale && r.ok) setDados({ marca: brandId, r: r.data });
      }),
    );
    return () => {
      vale = false;
    };
  }, [brandId]);

  if (!dados || dados.marca !== brandId) return null;
  return <CartaoDoRaioXVista r={dados.r} brandId={brandId} agora={agora} />;
}

/** O cartão já com a resposta (também para os testes). */
export function CartaoDoRaioXVista({ r, brandId, agora }: { r: ContentInstagramXrayResponse; brandId: string; agora: Date }) {
  const linha = linhaDoCartao(r, agora);
  if (!linha) return null;
  return (
    <article className="card mk-secao rx-mk" aria-labelledby="rx-mk-t">
      <div className="mk-secao-cab">
        <span className="mk-ic" aria-hidden="true">
          <Icone nome="instagram" />
        </span>
        <h2 id="rx-mk-t">Raio-x do Instagram</h2>
        <span className="st st--espera">Sem IA</span>
      </div>
      <p className="rx-mk-linha">{linha}</p>
      <div className="mk-secao-acoes">
        <Link className="btn btn--sm" href={`/marca/raio-x?marca=${brandId}`}>
          <Icone nome="chart" pequeno />
          Abrir o raio-x
        </Link>
      </div>
    </article>
  );
}
