import type { ReactNode } from 'react';

/**
 * A tela com o que o shell põe em volta dela: uma faixa no alto (`antes`) e uma gaveta ou um diálogo depois (`depois`).
 * A tela fica SEMPRE no mesmo lugar, a segunda de três peças, com ou sem a faixa. O React casa os filhos pela posição:
 * trocar `children` por `<>{faixa}{children}</>` quando a leitura da faixa chega desmonta a tela e a monta de novo. As
 * leituras da tela saíam duas vezes a cada carregamento, e o que ela faz uma vez só ao montar (a volta do DMS Graph)
 * rodava outra vez, já sem o código no endereço (ERR-311). No lugar da tela só entra outra por decisão (o aceite dos
 * Termos no dia, a conta suspensa), nunca por causa da faixa.
 */
export function EmVolta({ antes, depois, children }: { antes?: ReactNode; depois?: ReactNode; children: ReactNode }) {
  return (
    <>
      {antes ?? null}
      {children}
      {depois ?? null}
    </>
  );
}
