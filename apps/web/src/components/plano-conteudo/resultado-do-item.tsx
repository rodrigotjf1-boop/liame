'use client';

import type { ContentPlanReportEntry } from '@liame/contracts';
import { useId } from 'react';
import { Icone } from '@/components/ui/icone';
import { useDetalhes } from '@/lib/modo';
import { periodosDaMedida, reguaDoResultado, type SeloDoResultado, tabelaDoResultado } from './resultado-textos';

// O resultado de um item do plano (P47, estados 23, 24 e 28; PC8, parte 2; D-PC-27): o selo, e na gaveta do item a tabela
// métrica × 48 horas × 7 dias × a conta × a situação (o Story com a medida de antes de 24 horas), com a régua do selo e a
// frase do número que o servidor escreveu. No estreito, cada linha vira um cartão (consulta de contêiner): nada rola para o
// lado. No Pro (ou em "Ver detalhes"), os números com o período: quando foram lidos e de quantas publicações saiu a base.

/** O selo do resultado: o texto e o ícone dizem o que a cor reforça. */
export function SeloDoResultadoNaTela({ selo }: { selo: SeloDoResultado }) {
  return (
    <span className={`p47-selo ${selo.classe}`}>
      <Icone nome={selo.icone} pequeno />
      {selo.rotulo}
    </span>
  );
}

type Props = {
  resultado: ContentPlanReportEntry;
  /** A régua do selo, em % (do relatório). */
  limite: number;
  agora: Date;
};

export function ResultadoDoItem({ resultado, limite, agora }: Props) {
  const ids = useId();
  const { pro, aberto, mostraPro, alternar } = useDetalhes();
  const t = tabelaDoResultado(resultado, agora);
  const periodos = periodosDaMedida(resultado, agora);
  return (
    <section className="p47-res-tab" aria-labelledby={`${ids}-t`}>
      <h3 id={`${ids}-t`}>O resultado</h3>
      <p className="campo-dica">{reguaDoResultado(resultado.format, limite, pro)}</p>
      <p className="p47-res-frase">{resultado.explanation}</p>
      <div className="table-wrap">
        <table className="tabela">
          <caption className="sr-only">O resultado do item</caption>
          <thead>
            <tr>
              <th scope="col">Métrica</th>
              {t.janelas.map((j) => (
                <th key={j.span} scope="col">
                  {j.rotulo}
                </th>
              ))}
              <th scope="col">A conta</th>
              <th scope="col">Situação</th>
            </tr>
          </thead>
          <tbody>
            {t.linhas.map((l) => (
              <tr key={l.metrica}>
                <th scope="row">{l.metrica}</th>
                {l.valores.map((v, i) => (
                  <td key={t.janelas[i]!.span} data-rot={t.janelas[i]!.rotulo} className="p47-res-num">
                    {v}
                  </td>
                ))}
                {/* As células sem nada (os números lidos não têm conta nem selo) somem nos cartões do estreito. */}
                <td data-rot="A conta" className={l.conta === '—' ? 'p47-res-sem' : undefined}>
                  {l.conta}
                </td>
                <td data-rot="Situação" className={l.selo ? undefined : 'p47-res-sem'}>
                  {l.selo ? <SeloDoResultadoNaTela selo={l.selo} /> : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {t.linhas[0]?.selo?.motivo && (
        <p className="p47-nota">
          <Icone nome="info" pequeno />
          <span>{t.linhas[0].selo.motivo}</span>
        </p>
      )}
      {periodos.length > 0 && (
        <>
          <div id={`${ids}-per`} hidden={!mostraPro}>
            <h4 className="p47-sub-t">Os números com o período</h4>
            <dl className="p47-item-linhas">
              {periodos.map((p) => (
                <div key={p.janela}>
                  <dt>{p.janela}</dt>
                  <dd>{p.texto}</dd>
                </div>
              ))}
            </dl>
          </div>
          {!pro && (
            <div>
              <button className="detalhes-bt" type="button" onClick={alternar} aria-expanded={aberto} aria-controls={`${ids}-per`}>
                <span>{aberto ? 'Ocultar o período' : 'Ver o período'}</span>
                <Icone nome="chevron-down" pequeno />
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
