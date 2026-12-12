'use client';

import { contrasteDoSimbolo, misturarNoFundo, SIMBOLO_CORES, svgDoSimbolo } from '@liame/contracts';

// O símbolo de IA em forma de chip (A7, W15g; D-A7-135; o P54, aprovado pelo dono em 11/12/2026): o mesmo desenho que o
// servidor põe na imagem (`sharp`) e no vídeo (Remotion), de `packages/contracts/src/simbolo-de-ia.ts`, feito do zero pelo
// Liame. Aqui só a amostra ampliada nos dois fundos da medida, com o contraste calculado pelo próprio desenho.

const BRANCO = [255, 255, 255] as const;
const PRETO = [0, 0, 0] as const;

/** O contraste da letra "IA" sobre o corpo do chip misturado ao fundo ("8,30:1"). */
export function contrasteDaLetra(fundo: readonly number[]): string {
  const corpo = misturarNoFundo(SIMBOLO_CORES.corpo.rgb, SIMBOLO_CORES.corpo.opacidade, fundo);
  return `${contrasteDoSimbolo(SIMBOLO_CORES.letra.rgb, corpo).toFixed(2).replace('.', ',')}:1`;
}

const enderecoDoSimbolo = (lado: number) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgDoSimbolo(lado))}`;

export function AmostraDoSimbolo() {
  const branco = contrasteDaLetra(BRANCO);
  const preto = contrasteDaLetra(PRETO);
  return (
    <>
      <div className="p54-amostra" data-p54-amostra>
        <span className="p54-amostra-fundo p54-amostra-fundo--branco">
          <img src={enderecoDoSimbolo(56)} width={56} height={56} alt={`O símbolo de IA sobre o branco: contraste de ${branco}`} />
        </span>
        <span className="p54-amostra-fundo p54-amostra-fundo--preto">
          <img src={enderecoDoSimbolo(56)} width={56} height={56} alt={`O símbolo de IA sobre o preto: contraste de ${preto}`} />
        </span>
      </div>
      <p className="campo-dica">
        Contraste da letra "IA", pela mistura do corpo do chip: <b>{branco}</b> sobre o branco e <b>{preto}</b> sobre o preto (o mínimo é 4,5:1). No fundo escuro, o
        contorno branco e o halo dos terminais separam o chip da imagem; no claro, o corpo e o miolo dos terminais.
      </p>
    </>
  );
}
