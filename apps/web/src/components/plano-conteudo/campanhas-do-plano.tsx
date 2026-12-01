'use client';

import type { ContentPlanCampaignsSummary } from '@liame/contracts';
import Link from 'next/link';
import { Estado } from '@/components/ui/estado';
import { Icone } from '@/components/ui/icone';
import { useDetalhes } from '@/lib/modo';
import { deOndeVeio, linhaDoRitmo, numerosDaCampanha, numerosDoResumo, objetivoEDatas, situacaoDaCampanha } from './campanhas-do-plano-textos';
import { diaCurto } from './sugestoes-textos';

// O cartão "As campanhas do plano" (PC9, parte 3; mockups/prototipo-campanhas-do-plano.html, P50 estados "O resumo do
// plano", "O resumo depois das duas campanhas" e "O resumo sem campanha ainda"; D-PC-63 e D-PC-64, o bloco D do resumo): as
// campanhas que nasceram das sugestões do plano e foram ativadas, cada uma com o post de origem, o objetivo, as datas, a
// verba, os pedidos, a receita, o cupom e a situação; os números somados (a verba, os pedidos confirmados, a receita no
// caixa, o custo por pedido e o retorno) e o ritmo da semana. Os números saem do servidor (`GET
// /v1/content/plans/{id}/campaigns`), só código; sem `campanhas.ver`, só quantas (o servidor manda os números nulos).

type Props = {
  s: ContentPlanCampaignsSummary;
  fuso: string;
  /** O primeiro dia do plano (o "de seg 30/11 até hoje"). */
  de: string;
};

const SUB = (de: string) =>
  `As campanhas que nasceram das sugestões do plano (de um post que foi bem ou do destaque), de ${diaCurto(de)} até hoje. É o bloco D do resumo do plano; os números saem do código, nunca da IA.`;

export function CartaoCampanhasDoPlano({ s, fuso, de }: Props) {
  const { pro, aberto, mostraPro, alternar } = useDetalhes();
  const cab = (
    <div className="p47-card-cab">
      <div>
        <h2 id="p50-camps-t" tabIndex={-1}>
          <Icone nome="megaphone" />
          As campanhas do plano <span className="p50-novo">Novo</span>
        </h2>
        <p className="card-sub">{s.count ? SUB(de) : 'As campanhas que nasceram dos posts e do destaque do plano. É o bloco D do resumo do plano.'}</p>
      </div>
    </div>
  );
  if (s.count === 0) {
    return (
      <section className="card p47-card" aria-labelledby="p50-camps-t" id="p50-camps">
        {cab}
        <Estado icone="megaphone" titulo="Nenhuma campanha nasceu do plano ainda" compacto>
          Quando uma sugestão vira campanha e é ativada, ela aparece aqui com a verba, os pedidos confirmados e o retorno no caixa do Regem.
        </Estado>
      </section>
    );
  }
  return (
    <section className="card p47-card" aria-labelledby="p50-camps-t" id="p50-camps">
      {cab}
      {s.totals && (
        <>
          <ul className="p47-nums">
            {numerosDoResumo(s.totals).map(([k, v, o]) => (
              <li key={k} className="p47-num">
                <span className="p47-num-o">{k}</span>
                <span className="p47-num-v">{v}</span>
                <span className="p47-num-o">{o}</span>
              </li>
            ))}
          </ul>
          <p className="p47-nota">
            <Icone nome="wallet" pequeno />
            <span>O retorno é sobre a receita, sem a margem dos produtos. As campanhas de alcance e de seguidores não têm pedido atribuído.</span>
          </p>
        </>
      )}
      <ul className="p50-camps" aria-label="As campanhas">
        {(s.items ?? []).map((c) => {
          const st = situacaoDaCampanha(c.situation);
          return (
            <li key={c.id} className="p50-camp">
              <div className="p50-camp-cab">
                <h3>{c.name}</h3>
                <span className={`st ${st.classe}`}>
                  <span className="dot" />
                  {st.rotulo}
                </span>
              </div>
              <p className="p50-quando">{deOndeVeio(c, fuso)}</p>
              <p className="p50-quando">{objetivoEDatas(c)}</p>
              <p className="p50-quando">
                <b>{numerosDaCampanha(c)}</b>
              </p>
            </li>
          );
        })}
      </ul>
      {s.items && (
        <p className="p47-nota">
          <Icone nome="calendar" pequeno />
          <span>
            <b>Ritmo da semana:</b> {linhaDoRitmo(s)}
          </span>
        </p>
      )}
      <div id="p50-det-camps" hidden={!mostraPro}>
        <p className="eixo-nota">
          O gasto vem da leitura da Meta (a mesma de Resultados); os pedidos e a receita, do caixa do Regem, pelo modelo de atribuição de Resultados (o link e o cupom
          exclusivo da campanha); o cupom, pelos usos que a leitura do Regem traz.{s.period ? ` Período: ${diaCurto(s.period.from)} a ${diaCurto(s.period.to)}.` : ''}
        </p>
      </div>
      <div className="p50-acoes">
        {!pro && (
          <button className="detalhes-bt" type="button" onClick={alternar} aria-expanded={aberto} aria-controls="p50-det-camps">
            <Icone nome="chevron-down" pequeno />
            <span className="rot">{aberto ? 'Ocultar detalhes' : 'Ver detalhes'}</span>
          </button>
        )}
        <Link className="btn btn--sm" href="/resultados">
          Ver em Resultados
        </Link>
      </div>
    </section>
  );
}
