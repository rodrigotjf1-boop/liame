'use client';

import type { MisterPlanRequestsResponse } from '@liame/contracts';
import { type RefObject, useId, useRef } from 'react';
import { Icone } from '@/components/ui/icone';
import { useDialogo } from '@/components/ui/use-dialogo';
import { desfechoDoPedido, notasDoPedido, pedidoPor, periodoDoPedido, seloDoPedido } from './pedidos-mister-textos';

// "Pedidos pelo Mister" (P55): a gaveta com os pedidos dos últimos 90 dias e o que aconteceu com cada um. Só leitura.

type Props = { dados: MisterPlanRequestsResponse; agora: Date; reserva: RefObject<HTMLElement | null>; aoFechar: () => void };

export function GavetaPedidosMister({ dados, agora, reserva, aoFechar }: Props) {
  const ids = useId();
  const sair = useRef<HTMLButtonElement>(null);
  const { ref, fechar, devolverFoco } = useDialogo({ focoInicial: sair, reserva });
  const fora = dados.requests_total - dados.requests.length;
  return (
    <dialog
      ref={ref}
      className="dialogo dialogo--lado"
      aria-labelledby={`${ids}-t`}
      onClose={() => {
        aoFechar();
        devolverFoco();
      }}
    >
      <div className="dialogo-form">
        <div className="dialogo-cab">
          <h2 id={`${ids}-t`}>Pedidos pelo Mister ({dados.requests_total})</h2>
          <button ref={sair} className="btn btn--ghost btn--icon" type="button" onClick={fechar} aria-label="Fechar">
            <Icone nome="x" />
          </button>
        </div>
        <div className="dialogo-corpo">
          <p className="pm-nota">Os dos últimos 90 dias, do mais novo ao mais antigo.</p>
          <ul className="pm-pedidos">
            {dados.requests.map((p) => {
              const selo = seloDoPedido(p);
              return (
                <li key={p.id}>
                  <div className="pm-pedido-cab">
                    <b>{periodoDoPedido(p)}</b>
                    <span className={`st st--${selo.tom}`}>{selo.rotulo}</span>
                  </div>
                  <p className="pm-nota">{pedidoPor(p, agora)}</p>
                  <p>{desfechoDoPedido(p)}</p>
                  {notasDoPedido(p).map((n) => (
                    <p key={n} className="pm-nota">
                      {n}
                    </p>
                  ))}
                </li>
              );
            })}
          </ul>
          {fora > 0 && <p className="pm-nota">{fora === 1 ? 'Mais 1 pedido, mais antigo, não aparece aqui.' : `Mais ${fora} pedidos, mais antigos, não aparecem aqui.`}</p>}
        </div>
        <div className="dialogo-acoes">
          <button className="btn" type="button" onClick={fechar}>
            Fechar
          </button>
        </div>
      </div>
    </dialog>
  );
}
