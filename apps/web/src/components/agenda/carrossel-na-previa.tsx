'use client';

import { useEffect, useRef, useState } from 'react';
import { Icone } from '@/components/ui/icone';
import { type FotoNoCarrossel, fotoQueFalta, nomeDaFoto, PROPORCAO_NO_CSS, type ProporcaoDoCarrossel, posicaoNoCarrossel, sobraNoCarrossel } from './carrossel-do-post';

// O carrossel na prévia do canal (PC7, parte 2; P47 mostra o carrossel com a contagem "1/N" na miniatura). No Instagram,
// uma foto por vez na proporção do carrossel (a da primeira), no recorte escolhido, com a contagem no canto, os pontos de
// quantas fotos são e os botões de passar; na Página, as fotos inteiras, em grade, na ordem. Na gaveta do novo post, na
// do post da Agenda e no pedido em Aprovações.

type Props = {
  canal: string;
  fotos: FotoNoCarrossel[];
  proporcao: ProporcaoDoCarrossel;
  aoFalharImagem?: () => void;
};

export function CarrosselNaPrevia({ canal, fotos, proporcao, aoFalharImagem }: Props) {
  const [atual, setAtual] = useState(0);
  const anterior = useRef<HTMLButtonElement>(null);
  const proxima = useRef<HTMLButtonElement>(null);
  // O botão que some (desligado na ponta) não pode levar o foco junto: ele vai para o outro, depois do desenho (V82).
  const [focarOutro, setFocarOutro] = useState<'anterior' | 'proxima' | null>(null);
  useEffect(() => {
    if (!focarOutro) return;
    (focarOutro === 'anterior' ? anterior : proxima).current?.focus();
    setFocarOutro(null);
  }, [focarOutro]);

  if (!fotos.length) return null;
  if (canal !== 'instagram') {
    return (
      <ul className="po-car-pagina" aria-label={`As ${fotos.length.toLocaleString('pt-BR')} fotos, inteiras, na ordem`}>
        {fotos.map((f) => (
          <li key={f.chave}>
            {f.foto ? (
              <img src={f.foto.url} alt={f.foto.description || nomeDaFoto(f)} referrerPolicy="no-referrer" onError={aoFalharImagem} />
            ) : (
              <span className="po-car-falta">
                <Icone nome="image" pequeno />
                <span>{fotoQueFalta(f)}</span>
              </span>
            )}
          </li>
        ))}
      </ul>
    );
  }
  const n = fotos.length;
  const i = Math.min(atual, n - 1);
  const f = fotos[i]!;
  const sobra = f.foto ? sobraNoCarrossel(f.foto.width, f.foto.height, proporcao) : null;
  function ir(sentido: -1 | 1) {
    const novo = Math.min(n - 1, Math.max(0, i + sentido));
    setAtual(novo);
    if (novo === 0 && sentido === -1) setFocarOutro('proxima');
    if (novo === n - 1 && sentido === 1) setFocarOutro('anterior');
  }
  return (
    <div className="po-car">
      <div className="po-car-caixa">
        <div className="po-car-quadro" style={{ aspectRatio: PROPORCAO_NO_CSS[proporcao] }}>
          {f.foto ? (
            <img
              src={f.foto.url}
              alt={f.foto.description || nomeDaFoto(f)}
              referrerPolicy="no-referrer"
              onError={aoFalharImagem}
              style={{ objectPosition: posicaoNoCarrossel(sobra, f.recorte) }}
            />
          ) : (
            <span className="po-car-falta po-car-falta--quadro">
              <Icone nome="image" pequeno />
              <span>{fotoQueFalta(f)}</span>
            </span>
          )}
          <span className="po-car-conta" aria-hidden="true">
            {i + 1}/{n}
          </span>
        </div>
      </div>
      {n > 1 && (
        <div className="po-car-nav">
          <button className="btn btn--icon btn--sm" type="button" ref={anterior} aria-label="Foto anterior do carrossel" onClick={() => ir(-1)} disabled={i === 0}>
            <Icone nome="chevron-left" />
          </button>
          <span className="po-car-pontos" aria-hidden="true">
            {fotos.map((x, k) => (
              <span key={x.chave} className={k === i ? 'po-car-ponto po-car-ponto--atual' : 'po-car-ponto'} />
            ))}
          </span>
          <button className="btn btn--icon btn--sm" type="button" ref={proxima} aria-label="Próxima foto do carrossel" onClick={() => ir(1)} disabled={i === n - 1}>
            <Icone nome="chevron-right" />
          </button>
        </div>
      )}
      <p className="sr-only" aria-live="polite">
        Foto {i + 1} de {n}
        {f.foto ? `: ${f.foto.product ?? 'sem produto'}` : ''}
      </p>
    </div>
  );
}
