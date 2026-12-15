'use client';

import { CONTENT_PLAN_FORMS, type ContentPlanAiShare, type ContentPlanForm } from '@liame/contracts';
import { Icone } from '@/components/ui/icone';
import type { CargaDaConferencia } from './conferencia-do-material';
import {
  criaDoZero,
  custoDaOpcao,
  faixaSemFonte,
  formasDoPedido,
  franquiaAcabou,
  franquiaDaForma,
  FRASE_DA_FORMA,
  fraseDaParte,
  fraseDoComecando,
  type GraphDasFormas,
  linhaDaFranquia,
  motivoSemFonte,
  NOME_DA_FORMA,
  numeroDaForma,
  PARTES_DA_IA,
  somaDoAjuste,
} from './formas-textos';

// "Como criar as peças?" (PC18; `plano-conteudo.md` §19.2, §19.3 e §19.9; D-PC-83 a D-PC-86, D-PC-89 e D-PC-96; o P51 v3):
// as cinco formas, nenhuma marcada, cada uma com a frase e o custo pela conta do contrato (`custoDasFormas`) sobre a
// conferência do material do pedido. O que só vale para a forma escolhida vem logo abaixo dela: "Ajustar também os
// originais" (formas 3 e 4) e a parte criada pela IA (forma 4). Sem a fonte para criar, as formas 3 a 5 ficam desligadas e
// dizem o que resolve; o servidor confere de novo antes de gastar.

type Props = {
  ids: string;
  forma: ContentPlanForm | null;
  parte: ContentPlanAiShare;
  ajustar: boolean;
  /** O pedido tem direção: a leitura soma ao custo. */
  direcao: boolean;
  carga: CargaDaConferencia;
  graph: GraphDasFormas;
  erro: string | null;
  enviando: boolean;
  aoEscolher: (f: ContentPlanForm) => void;
  aoParte: (p: ContentPlanAiShare) => void;
  aoAjustar: (v: boolean) => void;
};

export function CampoDasFormas({ ids, forma, parte, ajustar, direcao, carga, graph, erro, enviando, aoEscolher, aoParte, aoAjustar }: Props) {
  const conferencia = carga.tipo === 'ok' ? carga.c : null;
  const criacao = conferencia?.creation ?? null;
  const custos = conferencia ? formasDoPedido(conferencia, graph, { parte, ajustar, direcao }) : null;
  // O outro lado de "Ajustar também os originais", para dizer quanto ele soma antes de marcar.
  const outro = conferencia && (forma === 'completar' || forma === 'misturar') ? formasDoPedido(conferencia, graph, { parte, ajustar: !ajustar, direcao }) : null;
  const acabou = franquiaAcabou(criacao, graph);
  const fonte = acabou ? null : criacao?.source === 'chave' || criacao?.source === 'graph' ? criacao.source : null;
  const faixa = conferencia ? faixaSemFonte(criacao, graph) : null;
  const escolhida = forma && custos ? custos.formas[forma] : null;
  // Os ajustes (a forma 2) são sempre pela edição do DMS Graph; a fonte de criação vale para as formas 3 a 5.
  const franquia = forma && escolhida && escolhida.disponivel ? franquiaDaForma(escolhida, criaDoZero(forma) ? fonte : 'graph', graph) : null;
  const geral = linhaDaFranquia(graph);
  const semCusto = carga.tipo === 'erro' ? 'O custo aparece quando a conferência do material voltar.' : 'O custo aparece com a conferência do material.';
  const erroId = `${ids}-e-forma`;

  return (
    <fieldset className="p47-g-bloco">
      <legend>Como criar as peças?</legend>
      <p className="campo-dica" id={`${ids}-forma-dica`}>
        Vale para o plano inteiro; cada item pode mudar na gaveta dele. Nenhuma vem marcada: escolha uma. O custo e a franquia de cada uma mudam com o intervalo e o mix.
      </p>
      {faixa && (
        <div className="faixa faixa--atencao">
          <div className="faixa-ic" aria-hidden="true">
            <Icone nome={acabou ? 'wallet' : 'key'} />
          </div>
          <div className="faixa-txt">
            <b>{faixa.titulo}</b>
            <span>{faixa.texto}</span>
          </div>
        </div>
      )}
      <div className="opcoes" data-campo="forma" tabIndex={-1}>
        {CONTENT_PLAN_FORMS.map((k) => {
          const cf = custos?.formas[k] ?? null;
          const desligada = !!cf && !cf.disponivel;
          const marcada = forma === k;
          const comecando = k === 'completar' && custos?.comecando;
          return (
            <div key={k} className="p51-forma">
              <label className="opcao" htmlFor={`${ids}-forma-${k}`}>
                <input
                  type="radio"
                  id={`${ids}-forma-${k}`}
                  name={`${ids}-forma`}
                  value={k}
                  checked={marcada}
                  onChange={() => aoEscolher(k)}
                  disabled={enviando || desligada}
                  aria-invalid={erro ? true : undefined}
                  aria-describedby={[`${ids}-forma-${k}-custo`, `${ids}-forma-dica`, ...(erro ? [erroId] : [])].join(' ')}
                />
                <span className="opcao-txt">
                  <b>
                    {numeroDaForma(k)} · {NOME_DA_FORMA[k]}
                  </b>
                  <span>{FRASE_DA_FORMA[k]}</span>
                  {comecando && custos && (
                    <>
                      <span className="st st--info">Para quem está começando</span>
                      <span>{fraseDoComecando(custos)}</span>
                    </>
                  )}
                  <span className="p51-custo-op" id={`${ids}-forma-${k}-custo`}>
                    {!cf ? (
                      semCusto
                    ) : desligada ? (
                      <>
                        <Icone nome="lock" pequeno /> Desligada: {motivoSemFonte(criacao, graph)}
                      </>
                    ) : (
                      custoDaOpcao(cf, criaDoZero(k) ? fonte : null)
                    )}
                  </span>
                </span>
              </label>
              {marcada && cf && !desligada && (k === 'completar' || k === 'misturar') && (
                <div className="p51-forma-extra">
                  {k === 'misturar' && (
                    <>
                      <p className="p51-mat-sub" id={`${ids}-parte-t`}>
                        A parte criada pela IA, no mínimo
                      </p>
                      <div className="seg" role="group" aria-labelledby={`${ids}-parte-t`}>
                        {PARTES_DA_IA.map((p) => (
                          <button key={p.valor} type="button" aria-pressed={parte === p.valor} onClick={() => aoParte(p.valor)} disabled={enviando}>
                            {p.rotulo}
                          </button>
                        ))}
                      </div>
                      <p className="campo-dica" aria-live="polite">
                        {fraseDaParte(cf, parte)}
                      </p>
                    </>
                  )}
                  <label className="check" htmlFor={`${ids}-ajustar`}>
                    <input type="checkbox" id={`${ids}-ajustar`} checked={ajustar} onChange={(e) => aoAjustar(e.target.checked)} disabled={enviando} />
                    <span>
                      <b>Ajustar também os originais</b>: a luz, a cor, o fundo e o corte do seu material, nunca o produto (L1).{' '}
                      {outro ? somaDoAjuste(ajustar ? cf : outro.formas[k], ajustar ? outro.formas[k] : cf, ajustar) : null}
                    </span>
                  </label>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {erro && (
        <p className="campo-erro" id={erroId}>
          {erro}
        </p>
      )}
      <p className="p51-nunca">
        <Icone nome="shield" />
        <span>
          <b>Nas formas 3 a 5, a IA nunca cria</b> o produto nem a oferta sem a foto real (L1), o vídeo do produto, o bastidor e a prova, nem pessoa com aparência real (L2). O
          produto sem foto vira um post sem produto, e o bastidor sem material ganha outro pilar.
        </span>
      </p>
      {franquia ? (
        <div className={franquia.naoCabe ? 'p51-franq p51-franq--nao-cabe' : 'p51-franq'} aria-live="polite">
          <p>
            <b>{franquia.texto}</b>
            {franquia.detalhe && <> {franquia.detalhe}</>}
          </p>
        </div>
      ) : escolhida && escolhida.disponivel ? (
        <div className="p51-franq" aria-live="polite">
          <p>Esta forma não usa a franquia do DMS Graph.</p>
        </div>
      ) : (
        geral && (
          <div className="p51-franq">
            <p>{geral}</p>
          </div>
        )
      )}
    </fieldset>
  );
}
