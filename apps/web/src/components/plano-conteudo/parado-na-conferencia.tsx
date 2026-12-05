'use client';

import type { ContentPlanPiece } from '@liame/contracts';
import { Icone } from '@/components/ui/icone';
import { avisoDoParado, conferenciaAntesDePublicar, quandoDoInstante } from './pecas-textos';

// O item parado na conferência antes de publicar (mockups/prototipo-plano-cria-com-ia.html, P51 aprovado em 04/12/2026;
// PC13; §18.7): o aviso (o que falhou, que o post não sai e que nada muda sozinho, com o que fazer) e cada item da
// conferência, passou ou falhou, como o servidor guardou na peça (`pre_publish_check`). Na peça da semana e na gaveta do item.

type Props = {
  peca: Pick<ContentPlanPiece, 'pre_publish_check'>;
  /** O produto do item em palavras ("TRIO 08 (código 108 no Regem)"), quando a tela sabe. */
  produto: string | null;
  agora: Date;
  /** O id do título da lista (único na página). */
  idTitulo: string;
  /** Na gaveta que acabou de abrir, o aviso é anunciado; na lista de peças, não (seriam vários de uma vez). */
  anunciar?: boolean;
};

export function ParadoNaConferencia({ peca, produto, agora, idTitulo, anunciar = false }: Props) {
  const itens = conferenciaAntesDePublicar(peca, produto);
  const quando = peca.pre_publish_check ? quandoDoInstante(peca.pre_publish_check.checked_at, agora) : null;
  return (
    <>
      <div className="dialogo-erro" role={anunciar ? 'alert' : undefined}>
        <Icone nome="alert-circle" />
        <span>{avisoDoParado(peca, produto)}</span>
      </div>
      <section className="p47-g-bloco" aria-labelledby={idTitulo}>
        <h3 id={idTitulo}>A conferência de antes de publicar{quando ? ` · ${quando}` : ''}</h3>
        <ul className="p51-checks">
          {itens.map((i) => (
            <li key={i.codigo} className={i.ok ? 'ok' : 'mal'}>
              <Icone nome={i.ok ? 'check' : 'x'} />
              <span>
                {i.rotulo}
                <span className="sr-only">{i.ok ? ': passou' : ': não passou'}</span>
                {i.nota && <small>{i.nota}</small>}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
