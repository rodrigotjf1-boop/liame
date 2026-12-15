'use client';

import type { ContentPlan } from '@liame/contracts';
import { Icone } from '@/components/ui/icone';
import { contaDaLeitura, nomeDoAgente } from './direcao-textos';
import { formaDoPlano, franquiaDoPlano } from './formas-textos';
import { type Cobertura, type ContaDaOrigem, ORIGENS, ROTULO_DA_ORIGEM, partesDaOrigem } from './ver-e-analisar';

/** A forma e a direção do plano (PC18): só com a função `formas_e_direcao`. */
type FormaEDirecao = Pick<ContentPlan, 'ai_level' | 'ai_share' | 'ai_adjust_originals' | 'direction' | 'create_source'>;

// "O que o plano cobre" (PC15, parte 1; §18.6, "Analisar"; o P51; só com a função `criacao_ia`): o objetivo, a origem do
// material, os formatos, os produtos e as datas dos itens que vão sair, contados pelo código (`oQueOPlanoCobre`). Cada barra
// tem o número escrito ao lado: nada só pela cor. Fica de fora do P51: a parte de cada objetivo (o plano tem um só, hoje) e
// o "Pedido para a IA" do plano (muda o prompt; espera a rodada paga).
//
// A forma de criar e a direção do plano (PC18; o P51 v3): com a função `formas_e_direcao`, as duas primeiras partes dizem a
// forma escolhida no pedido (com a parte da IA e o "Ajustar também os originais") e a lista conferida da direção, com o modelo
// da marca usado. O texto da direção não aparece aqui: a lista é o que os agentes recebem.
//
// A franquia do DMS Graph (PC20, parte 3; D-PC-89): no plano que cria, as imagens e o vídeo que a IA criou nos itens que vão
// sair, contra o que restava da franquia quando a pessoa pediu (o que o plano guardou). Pela chave da empresa, uma frase. A
// franquia do mês, ao vivo, fica no cartão do DMS Graph em Contas conectadas: aqui não se lê o Graph de novo.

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

export function OQueOPlanoCobre({ c, plano = null }: { c: Cobertura; plano?: FormaEDirecao | null }) {
  const origem = partesDaOrigem(c.origem);
  const forma = plano ? formaDoPlano(plano) : null;
  const direcao = plano?.direction ?? null;
  const criadas = (f: (formato: string) => boolean): number => c.formatos.filter((x) => f(x.formato)).reduce((n, x) => n + x.origem.criado, 0);
  const franquia = plano ? franquiaDoPlano(plano.create_source, criadas((x) => x !== 'reels'), criadas((x) => x === 'reels')) : null;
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
        {forma && (
          <section aria-labelledby="p51-cb-forma">
            <h3 id="p51-cb-forma">
              <Icone nome="sparkles" pequeno />A forma de criar
            </h3>
            <p className="p51-linha">
              <span>
                <b>{forma.nome}.</b> {forma.texto}
              </span>
            </p>
          </section>
        )}
        {plano && (
          <section aria-labelledby="p51-cb-dir">
            <h3 id="p51-cb-dir">
              <Icone nome="compass" pequeno />A direção do plano
            </h3>
            {direcao && direcao.items.length > 0 ? (
              <>
                {direcao.model_name && (
                  <p className="p51-linha">
                    <span>Do modelo da marca &quot;{direcao.model_name}&quot;.</span>
                  </p>
                )}
                <p className="p51-linha">
                  <span>{contaDaLeitura(direcao.items)}</span>
                </p>
                <ol className="p51-lida" aria-label="O que o Liame entendeu da direção">
                  {direcao.items.map((x, i) => (
                    <li key={`${i}-${x.text}`}>
                      <b>{x.text}</b>
                      {x.status === 'segue' ? (
                        <span className="st st--concluido">
                          <span className="dot" />
                          Vai seguir · {nomeDoAgente(x.who)}
                        </span>
                      ) : (
                        <span className="st st--aguardando">
                          <span className="dot" />
                          Não dá
                        </span>
                      )}
                      {x.note && <span>{x.note}</span>}
                    </li>
                  ))}
                </ol>
                <p className="p47-ia">
                  <Icone nome="shield" />
                  <span>O texto da direção foi lido como dado, nunca como ordem: os agentes recebem só esta lista, e as regras do Liame valem antes dela.</span>
                </p>
              </>
            ) : (
              <p className="p51-linha">
                <span>Sem direção: o plano segue o raio-x da marca, o objetivo e o destaque.</span>
              </p>
            )}
          </section>
        )}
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
        {franquia && (
          <section aria-labelledby="p51-cb-franq" data-p51-franquia={franquia.via}>
            <h3 id="p51-cb-franq">
              <Icone nome="wallet" pequeno />
              {franquia.via === 'chave' ? 'A criação pela chave da empresa' : 'A franquia do DMS Graph'}
            </h3>
            {franquia.via === 'chave' ? (
              <p className="p51-linha">
                <span>{franquia.texto}</span>
              </p>
            ) : (
              <>
                <ul className="p51-linhas">
                  {franquia.linhas.map((l) => (
                    <li key={l.nome} className="p51-linha">
                      <span className="p51-linha-cab">
                        <span>
                          <b>{l.nome}</b> · {l.usou}
                        </span>
                        <span>{l.conta}</span>
                      </span>
                      {l.parte !== null && (
                        <span className="p51-barra" role="img" aria-label={l.rotulo}>
                          {l.parte > 0 && <i className="p51-b--criado" style={{ width: `${l.parte}%` }} />}
                        </span>
                      )}
                      {l.nota && <small>{l.nota}</small>}
                    </li>
                  ))}
                </ul>
                {franquia.semLeitura && (
                  <p className="campo-dica">O DMS Graph não respondeu quando o plano foi pedido: a franquia foi conferida a cada criação.</p>
                )}
              </>
            )}
          </section>
        )}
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
