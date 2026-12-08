'use client';

import type { BrandPhoto } from '@liame/contracts';
import { useEffect, useState } from 'react';
import { Icone } from '@/components/ui/icone';
import { api, chamar } from '@/lib/api';
import { disparar } from '@/lib/disparar';

// "A versão nova ao lado da atual" (PC15, parte 2; o P51, estado 23; D-PC-82): depois de "Refazer esta mídia", a foto que o
// DMS Graph ajustou chega ao lado da foto do item, e a pessoa fica com uma das duas ("Ficar com esta"). As miniaturas vêm
// de Fotos da marca (`GET /v1/brand-photos`, a mais nova primeiro): quem não vê as Fotos, ou a leitura que falha, vê as
// duas colunas sem a imagem, com a frase do porquê, e escolhe do mesmo jeito.

type Props = {
  marca: string | null;
  podeVerFotos: boolean;
  atualId: string;
  novaId: string;
  /** O pedido que gerou a versão nova. */
  pedido: string | null;
  podeDecidir: boolean;
  ocupado: 'new' | 'previous' | null;
  algumIndo: boolean;
  aoEscolher: (keep: 'new' | 'previous') => void;
  idTitulo: string;
};

type Leitura = { tipo: 'lendo' } | { tipo: 'ok'; fotos: ReadonlyMap<string, BrandPhoto> } | { tipo: 'erro' } | { tipo: 'sem-acesso' };

export function VersoesDaMidia({ marca, podeVerFotos, atualId, novaId, pedido, podeDecidir, ocupado, algumIndo, aoEscolher, idTitulo }: Props) {
  const [leitura, setLeitura] = useState<Leitura>(podeVerFotos && marca ? { tipo: 'lendo' } : { tipo: 'sem-acesso' });
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    if (!podeVerFotos || !marca) return setLeitura({ tipo: 'sem-acesso' });
    let vivo = true;
    setLeitura({ tipo: 'lendo' });
    disparar(
      chamar(() => api.GET('/v1/brand-photos', { params: { query: { brand_id: marca } } })).then((r) => {
        if (vivo) setLeitura(r.ok ? { tipo: 'ok', fotos: new Map(r.data.items.map((f) => [f.id, f])) } : { tipo: 'erro' });
      }),
    );
    return () => {
      vivo = false;
    };
  }, [marca, podeVerFotos, novaId, tentativa]);

  const coluna = (id: string, rotulo: string, keep: 'new' | 'previous') => {
    const foto = leitura.tipo === 'ok' ? (leitura.fotos.get(id) ?? null) : null;
    return (
      <div className={`p51-lado-col${keep === 'new' ? ' p51-versao--nova' : ''}`} data-p51-versao={keep}>
        <h4>{rotulo}</h4>
        {foto ? (
          <img className="p51-versao-foto" src={foto.thumbnail_url} alt={keep === 'new' ? 'A versão nova da foto, ajustada com IA' : 'A foto que está no item agora'} decoding="async" loading="lazy" referrerPolicy="no-referrer" />
        ) : (
          <span className="p51-versao-sem" aria-hidden="true">
            <Icone nome="image" />
          </span>
        )}
        {podeDecidir && (
          <button className={`btn${keep === 'new' ? ' btn--primary' : ''}`} type="button" data-p51-ficar={keep} onClick={() => aoEscolher(keep)} disabled={algumIndo} aria-busy={ocupado === keep || undefined}>
            {ocupado === keep ? 'Guardando…' : 'Ficar com esta'}
          </button>
        )}
      </div>
    );
  };

  return (
    <section className="p47-g-bloco" aria-labelledby={idTitulo} data-p51-versoes>
      <h3 id={idTitulo}>A versão nova ao lado da atual</h3>
      <p className="campo-dica">
        {pedido ? `O seu pedido: “${pedido}”. ` : ''}Fique com uma das duas; a outra continua guardada em Fotos.
      </p>
      {leitura.tipo === 'lendo' && (
        <p className="lite-frase" role="status">
          Abrindo as fotos…
        </p>
      )}
      {leitura.tipo === 'erro' && (
        <p className="p47-nota" role="alert">
          <Icone nome="alert" pequeno />
          <span>
            As fotos não abriram agora; dá para escolher mesmo assim.{' '}
            <button className="btn btn--sm" type="button" onClick={() => setTentativa((t) => t + 1)}>
              Tentar de novo
            </button>
          </span>
        </p>
      )}
      {leitura.tipo === 'sem-acesso' && <p className="lite-frase">As fotos não podem ser mostradas aqui: você não vê as Fotos da marca.</p>}
      <div className="p51-lado">
        {coluna(atualId, 'A atual', 'previous')}
        {coluna(novaId, 'A nova', 'new')}
      </div>
    </section>
  );
}
