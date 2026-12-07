import { Fragment } from 'react';

// O @ de uma conta de referência (PC16, parte 1) com os pontos de quebra depois de cada "." e "_": o @ de até 30 letras não
// cabe inteiro na coluna estreita (o pedido do plano, a gaveta, "O padrão do nicho" em 320 px), e sem eles o navegador o
// parte no meio de uma palavra ("artes/anal"); com eles, a linha quebra em "hamburgueria." / "artesanal_" / "bhz2026". O
// `overflow-wrap: anywhere` de quem mostra fica para o pedaço que ainda não couber.

export function ArrobaDaConta({ conta }: { conta: string }) {
  const partes = conta.split(/(?<=[._])/);
  return (
    <>
      @
      {partes.map((parte, i) => (
        <Fragment key={i}>
          {i > 0 && <wbr />}
          {parte}
        </Fragment>
      ))}
    </>
  );
}
