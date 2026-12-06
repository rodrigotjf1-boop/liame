'use client';

import type { ContentPlan, ContentPlanPiecesResponse } from '@liame/contracts';
import Link from 'next/link';
import { Faixa } from '@/components/ui/faixa';
import { Icone } from '@/components/ui/icone';
import { mensagemDe, type Problema } from '@/lib/api';
import { diasDaSemana, enderecoDasPecas, numeroDaSemana, situacaoDoLote } from './pecas-textos';

// As peças, semana a semana (P47: o andamento do plano aprovado, "o lote da semana N espera você", e "No plano · a peça
// chega até …"; plano de conteúdo, PC6, parte 2): no calendário aprovado, cada semana do plano (de segunda a domingo, como o
// servidor) com a situação do lote (esperando, preparando, chegou, aprovado) e o caminho para a página das peças dela.

export type CargaDasPecas = { tipo: 'carregando' } | { tipo: 'ok'; r: ContentPlanPiecesResponse } | { tipo: 'erro'; problema: Problema };

type Props = {
  plano: Pick<ContentPlan, 'id' | 'from' | 'to'>;
  carga: CargaDasPecas;
  podeAprovar: boolean;
  agora: Date;
  aoTentar: () => void;
  /** A aprovação única (PC13, função `criacao_ia`): as peças de todas as semanas já vêm com o calendário proposto. */
  aprovacaoUnica?: boolean;
};

export function LotesDoPlano({ plano, carga, podeAprovar, agora, aoTentar, aprovacaoUnica = false }: Props) {
  let corpo;
  if (carga.tipo === 'carregando') {
    corpo = (
      <p className="lite-frase" role="status">
        Lendo as peças…
      </p>
    );
  } else if (carga.tipo === 'erro') {
    corpo = (
      <Faixa
        tipo="perigo"
        icone={<Icone nome="alert-circle" />}
        titulo="Não deu para ler as peças"
        texto={`${mensagemDe(carga.problema)} O calendário segue como está.`}
        acao={
          <button className="btn btn--sm" type="button" onClick={aoTentar}>
            <Icone nome="refresh" pequeno />
            Tentar de novo
          </button>
        }
      />
    );
  } else if (!carga.r.weeks.length) {
    corpo = <p className="lite-frase">Nenhuma semana com peças neste plano.</p>;
  } else {
    corpo = (
      <ul className="p47-lotes">
        {carga.r.weeks.map((w) => {
          const s = situacaoDoLote(w, { podeAprovar, agora });
          const n = numeroDaSemana(plano, w.start);
          return (
            <li key={w.start} className="p47-lote">
              <div className="p47-lote-txt">
                <div className="p47-lote-cab">
                  <b>
                    Semana {n} · {diasDaSemana(plano, w.start).texto}
                  </b>
                  <span className={`st ${s.classe}`}>{s.rotulo}</span>
                </div>
                <span>{s.linhas.join(' · ')}.</span>
              </div>
              <Link className={`btn btn--sm${s.esperam && podeAprovar ? ' btn--primary' : ''}`} href={enderecoDasPecas(plano.id, w.start)} data-p47-lote={w.start}>
                Ver as peças
                <span className="sr-only"> da semana {n}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    );
  }
  return (
    <section className="card p47-card" aria-labelledby="p47-lotes-t">
      <div className="p47-card-cab">
        <div>
          <h2 id="p47-lotes-t">
            <Icone nome="layers" />
            As peças, semana a semana
          </h2>
          <p className="card-sub">
            {aprovacaoUnica
              ? 'O Social media faz as peças de todas as semanas junto com o calendário. Confira cada uma em "Ver as peças" e aprove de uma vez em "Aprovar e agendar", com a chave de acesso ou o código do app. Nada sai sem a aprovação.'
              : 'O Social media prepara as peças de cada semana, e o lote chega 5 dias antes dela (na semana que começa em menos de 5 dias, em até 24 horas). Nada sai sem a aprovação, com a chave de acesso ou o código do app.'}
          </p>
        </div>
      </div>
      {corpo}
    </section>
  );
}
