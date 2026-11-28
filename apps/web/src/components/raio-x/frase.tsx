import { Fragment } from 'react';
import type { Trecho } from './textos';

/** Os trechos de uma frase do raio-x, com o negrito onde a conta destacou. */
export function Frase({ trechos }: { trechos: readonly Trecho[] }) {
  return (
    <>
      {trechos.map((t, i) =>
        typeof t === 'string' ? (
          <Fragment key={i}>{t}</Fragment>
        ) : (
          <b key={i}>{t.b}</b>
        ),
      )}
    </>
  );
}
