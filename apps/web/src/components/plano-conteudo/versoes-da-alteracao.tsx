'use client';

import type { ContentPlanItem } from '@liame/contracts';
import { useEffect, useRef } from 'react';
import { Icone } from '@/components/ui/icone';
import { DESTINO_DO_TEXTO, fraseDaAlteracao } from './alteracao-textos';

// "A versão nova ao lado da anterior" (P51 v3, aprovado pelo dono em 14/12/2026; PC21, parte 1; §19.7): depois do "Pedir
// alteração" do texto ou da ideia, a gaveta do item mostra o pedido e a situação da versão nova (`change`). Chegando, a
// frase de quem está refazendo; chegou, as duas lado a lado (o texto do post, no Social media; a ideia, no Estrategista),
// cada uma com "Ficar com esta"; não veio, o porquê. "Ficar com a anterior" vale a qualquer momento: larga o pedido (que
// continua contado). O pedido da imagem segue em "A IA nesta foto" (`VersoesDaMidia`).

type Props = {
  item: ContentPlanItem;
  podeDecidir: boolean;
  ocupado: 'new' | 'previous' | null;
  algumIndo: boolean;
  /** A recusa de "Ficar com esta", na frase para a pessoa (fica nesta parte). */
  erro: string | null;
  aoEscolher: (keep: 'new' | 'previous') => void;
  idTitulo: string;
};

export function VersoesDaAlteracao({ item, podeDecidir, ocupado, algumIndo, erro, aoEscolher, idTitulo }: Props) {
  const erroRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (erro) erroRef.current?.focus();
  }, [erro]);
  const a = item.change;
  if (!a) return null;
  const quem = DESTINO_DO_TEXTO[a.to].nome;
  const nova = a.to === 'estrategista' ? (item.alternatives?.[0] ?? null) : null;

  const botao = (keep: 'new' | 'previous', rotulo: string) =>
    podeDecidir && (
      <button className={`btn${keep === 'new' ? ' btn--primary' : ''}`} type="button" data-p51-al-ficar={keep} onClick={() => aoEscolher(keep)} disabled={algumIndo} aria-busy={ocupado === keep || undefined}>
        {ocupado === keep ? 'Guardando…' : rotulo}
      </button>
    );
  const texto = (t: string, cls = '') => <p className={`p51-versao-texto${cls}`}>{t}</p>;

  return (
    <section className="p47-g-bloco" aria-labelledby={idTitulo} data-p51-alteracao={a.state}>
      <h3 id={idTitulo}>A versão nova ao lado da anterior</h3>
      <p className="campo-dica">
        O seu pedido ao {quem}: “{a.request}”.
      </p>
      {a.state === 'nova' ? (
        <>
          <p className="campo-dica">{fraseDaAlteracao(a)}</p>
          <div className="p51-lado">
            <div className="p51-lado-col" data-p51-versao="previous">
              <h4>A anterior</h4>
              {a.to === 'social' ? texto(a.previous_text ?? 'O texto de antes não ficou guardado: ficar com esta só fecha o pedido, e o post segue com o texto novo.') : texto(item.idea)}
              {botao('previous', 'Ficar com esta')}
            </div>
            <div className="p51-lado-col p51-versao--nova" data-p51-versao="new">
              <h4>
                A nova{' '}
                <span className="st st--info">
                  <span className="dot" />
                  Versão nova
                </span>
              </h4>
              {a.to === 'social' ? texto(a.new_text ?? '', ' p51-versao-texto--nova') : texto(nova ? `${nova.idea}${nova.cta ? `\n${nova.cta}` : ''}` : '', ' p51-versao-texto--nova')}
              {a.to === 'estrategista' && nova && <p className="campo-dica">Por quê: {nova.why}</p>}
              {botao('new', 'Ficar com esta')}
            </div>
          </div>
        </>
      ) : (
        <>
          <p className="p47-nota" role={a.state === 'refazendo' ? 'status' : undefined}>
            <Icone nome={a.state === 'refazendo' ? 'sparkles' : 'alert'} pequeno />
            <span>{fraseDaAlteracao(a)}</span>
          </p>
          {podeDecidir && <div className="p47-acoes">{botao('previous', 'Ficar com a anterior')}</div>}
        </>
      )}
      {erro && (
        <p className="campo-erro" role="alert" ref={erroRef} tabIndex={-1}>
          {erro}
        </p>
      )}
    </section>
  );
}
