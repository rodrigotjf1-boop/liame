'use client';

import { Icone } from '@/components/ui/icone';
import { type Cobertura, type ContaDaOrigem, ORIGENS, ROTULO_DA_ORIGEM, partesDaOrigem } from './ver-e-analisar';

// "O que o plano cobre" (PC15, parte 1; §18.6, "Analisar"; o P51; só com a função `criacao_ia`): o objetivo, a origem do
// material, os formatos, os produtos e as datas dos itens que vão sair, contados pelo código (`oQueOPlanoCobre`). Cada barra
// tem o número escrito ao lado: nada só pela cor. Fica de fora do P51: a parte de cada objetivo (o plano tem um só, hoje) e
// o "Pedido para a IA" do plano (muda o prompt; espera a rodada paga).

const itens = (n: number): string => `${n} ${n === 1 ? 'item' : 'itens'}`;

function Barra({ o, total, rotulo }: { o: ContaDaOrigem; total: number; rotulo: string }) {
  if (!total) return null;
  return (
    <span className="p51-barra" role="img" aria-label={rotulo}>
      {ORIGENS.filter((k) => o[k] > 0).map((k) => (
        <i key={k} className={`p51-b--${k}`} style={{ width: `${(o[k] / total) * 100}%` }} />
      ))}
    </span>
  );
}

export function OQueOPlanoCobre({ c }: { c: Cobertura }) {
  const origem = partesDaOrigem(c.origem);
  return (
    <section className="card p47-card" aria-labelledby="p51-cobre-t" data-p51-cobre>
      <div className="p47-card-cab">
        <div>
          <h2 id="p51-cobre-t">
            <Icone nome="target" />O que o plano cobre
          </h2>
          <p className="card-sub">Os {itens(c.total)} que vão sair (sem os recusados), contados pelo código.</p>
        </div>
      </div>
      <div className="p51-cobre">
        <section aria-labelledby="p51-cb-obj">
          <h3 id="p51-cb-obj">
            <Icone nome="target" pequeno />O objetivo
          </h3>
          <p className="p51-linha">
            <span>
              <b>{c.objetivo.nome}</b>: {c.total === 1 ? 'o item' : `os ${itens(c.total)}`}
              {c.objetivo.mede ? `. Medido por ${c.objetivo.mede}.` : '.'}
            </span>
          </p>
          {c.objetivo.metricas.length > 0 && (
            <ul className="p51-linhas" aria-label="A métrica de cada item">
              {c.objetivo.metricas.map((m) => (
                <li key={m.nome} className="p51-linha">
                  <span className="p51-linha-cab">
                    <span>{m.nome}</span>
                    <span>{itens(m.n)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section aria-labelledby="p51-cb-or">
          <h3 id="p51-cb-or">
            <Icone nome="layers" pequeno />A origem do material
          </h3>
          <Barra o={c.origem} total={c.total} rotulo={origem || 'nenhum item'} />
          <p className="p51-linha">
            <span>{origem || 'Nenhum item.'}</span>
          </p>
          <ul className="p51-chave-or" aria-label="Como ler as barras">
            {ORIGENS.map((k) => (
              <li key={k}>
                <i className={`p51-b--${k}`} aria-hidden="true" />
                {ROTULO_DA_ORIGEM[k]}
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="p51-cb-fmt">
          <h3 id="p51-cb-fmt">
            <Icone nome="image" pequeno />
            Os formatos
          </h3>
          <ul className="p51-linhas">
            {c.formatos.map((f) => (
              <li key={f.formato} className="p51-linha">
                <span className="p51-linha-cab">
                  <b>{f.nome}</b>
                  <span>{f.n}</span>
                </span>
                <Barra o={f.origem} total={f.n} rotulo={`${f.nome}: ${partesDaOrigem(f.origem)}`} />
                <small>{partesDaOrigem(f.origem)}</small>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="p51-cb-prod">
          <h3 id="p51-cb-prod">
            <Icone nome="utensils" pequeno />
            Os produtos
          </h3>
          <ul className="p51-linhas">
            {c.produtos.map((p) => (
              <li key={p.nome} className="p51-linha">
                <span className="p51-linha-cab">
                  <b>{p.nome}</b>
                  <span>{itens(p.n)}</span>
                </span>
              </li>
            ))}
            <li className="p51-linha">
              <span className="p51-linha-cab">
                <span>Sem produto: bastidor, pergunta, data</span>
                <span>{itens(c.semProduto)}</span>
              </span>
            </li>
          </ul>
        </section>
        <section aria-labelledby="p51-cb-dt">
          <h3 id="p51-cb-dt">
            <Icone nome="calendar" pequeno />
            As datas
          </h3>
          {c.datas.length ? (
            <ul className="p51-linhas">
              {c.datas.map((d) => (
                <li key={d.texto} className="p51-linha">
                  <span className="p51-linha-cab">
                    <b>{d.texto}</b>
                    <span>{itens(d.n)}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="lite-frase">Nenhum item cita uma data.</p>
          )}
        </section>
      </div>
    </section>
  );
}
