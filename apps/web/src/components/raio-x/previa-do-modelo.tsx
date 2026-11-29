import type { ContentColorContrast, VisualIdentity } from '@liame/contracts';
import type { CSSProperties } from 'react';
import { Icone } from '@/components/ui/icone';
import { BRANCO, coresDaPrevia, linhasDoContraste, type NomesDasCores, nomeDaCor, TINTA } from './imagens-textos';

// A prévia do modelo (P48, "Como o modelo fica"): as cores por papel num cartão de exemplo, com a foto de mentira (um
// marcador listrado: nada gerado por IA, D-A6-82). As cores da marca são DADO: entram por variável no estilo da peça, nunca
// por token; o texto sobre a faixa e o preço usam a tinta legível medida (D-PC-32).

export function PreviaDoModelo({ cores, rotulo, sub, nomes }: { cores: VisualIdentity['colors']; rotulo: string; sub: string; nomes: NomesDasCores }) {
  // A faixa ou o destaque em que nenhuma tinta se lê sai na cor de hoje do Liame, como no vídeo (a regra única).
  const p = coresDaPrevia(cores);
  const estilo = { '--q-fundo': p.fundo, '--q-faixa': p.faixa, '--q-texto': p.texto, '--q-preco': p.destaque, '--q-preco-tinta': p.tintaDoPreco } as CSSProperties;
  const faixa = p.faixaDoLiame ? 'coral do Liame' : nomeDaCor(p.faixa, nomes);
  const destaque = p.destaqueDoLiame ? 'o âmbar do Liame' : nomeDaCor(p.destaque, nomes);
  return (
    <li className="rx-previa">
      <span
        className="rx-quadro"
        style={estilo}
        role="img"
        aria-label={`${rotulo}: fundo ${nomeDaCor(p.fundo, nomes)}, faixa ${faixa} com o texto ${p.texto === BRANCO ? 'branco' : p.texto === TINTA ? 'na tinta escura' : `em ${nomeDaCor(p.texto, nomes)}`}, preço sobre ${destaque}`}
      >
        <span className="rx-quadro-topo" />
        {/* A faixa fica no fluxo, embaixo, e cresce com o texto; a foto encolhe, e o preço fica sempre acima da faixa. */}
        <span className="rx-quadro-foto">
          <Icone nome="image" />
          <span>A foto real do produto</span>
          <span className="rx-quadro-preco">R$ 34,90</span>
        </span>
        <span className="rx-quadro-faixa">
          <b>Nome do produto</b>
          <span>Burger, batata e refri</span>
        </span>
      </span>
      <b>{rotulo}</b>
      <span>{sub}</span>
    </li>
  );
}

/** A lista do contraste (cada par, com o número e a tinta que o modelo vai usar onde a cor não alcança). */
export function ListaDoContraste({ pares, nomes, aoVivo = false }: { pares: readonly ContentColorContrast[]; nomes: NomesDasCores; aoVivo?: boolean }) {
  return (
    <ul className="rx-contraste" aria-live={aoVivo ? 'polite' : undefined}>
      {linhasDoContraste(pares, nomes).map((l) => (
        <li key={l.texto} className={l.ok ? 'rx-ok' : 'rx-ruim'}>
          <Icone nome={l.ok ? 'check' : 'alert'} pequeno />
          <span>
            <span className="sr-only">{l.ok ? 'Passa: ' : 'Atenção: '}</span>
            {l.texto}
          </span>
        </li>
      ))}
    </ul>
  );
}
