'use client';

import type { ContentPlanAdjustment, ContentPlanDetailResponse, ContentPlanItem, ContentPlanReportEntry, ContentPlanReportResponse } from '@liame/contracts';
import type { ReactNode, RefObject } from 'react';
import { ConfirmaNaLinha } from '@/components/ui/confirma-na-linha';
import { Estado } from '@/components/ui/estado';
import { Faixa } from '@/components/ui/faixa';
import { Icone } from '@/components/ui/icone';
import { mensagemDe, type Problema } from '@/lib/api';
import { useDetalhes } from '@/lib/modo';
import {
  ajusteDaPagina,
  linhaDoAnterior,
  mixDoAjuste,
  mudancaNaTela,
  mudancas,
  numerosDoAjuste,
  prazoDoAjuste,
  regrasDoAjuste,
  resumoDaDecisao,
  semanaMedida,
  semanasEmPalavras,
  semanasQueNaoMudam,
  situacaoDoAjuste,
  tituloDoAjuste,
} from './ajuste-textos';
import { numeroDaSemana, quandoDoInstante } from './pecas-textos';
import { diaCurto, formatoDoItem } from './textos';

// O corpo da página do ajuste (P47, estados 25 e 28; PC8, parte 2; D-PC-28), já com o plano e os ajustes: o cabeçalho com a
// situação; as faixas (o ajuste que mudou, quem não decide, o vencido, o decidido); o que a semana mostrou (o que funcionou
// e o que não funcionou, com o número); as regras do "o que mudar" com a nota de cada uma (no Pro, com o código e os números
// que decidiram, com o período); as mudanças com o antes e o depois, a regra, o dia e a hora (depois da aprovação, "Entrou"
// ou "Ficou de fora" com o motivo); as semanas que não mudam e por quê; o mix antes e depois; até quando vale; a decisão
// com um clique para quem aprova post; e os ajustes anteriores. As ações chegam de fora (a tela faz as chamadas).

export type CargaDoRelatorio = { tipo: 'carregando' } | { tipo: 'ok'; r: ContentPlanReportResponse } | { tipo: 'erro'; problema: Problema };

type Props = {
  d: ContentPlanDetailResponse;
  ajustes: readonly ContentPlanAdjustment[];
  relatorio: CargaDoRelatorio;
  agora: Date;
  podeAprovar: boolean;
  titulo?: RefObject<HTMLHeadingElement | null>;
  ocupado: 'aprovar' | 'recusar' | null;
  confirmandoRecusa: boolean;
  /** A recusa da decisão, em palavras. */
  erro: string | null;
  /** O ajuste mudou desde que a página abriu (409 `ajuste-mudou`): a faixa pede para conferir de novo. */
  mudou: boolean;
  aoAprovar: (a: ContentPlanAdjustment) => void;
  aoPerguntarRecusa: () => void;
  aoRecusar: (a: ContentPlanAdjustment) => void;
  aoDesistirRecusa: () => void;
  aoTentarRelatorio: () => void;
};

export function AjusteDoPlano(props: Props) {
  const { d, ajustes, agora, podeAprovar, titulo, ocupado, confirmandoRecusa, erro, mudou } = props;
  const p = d.plan;
  const { atual: a, anteriores } = ajusteDaPagina(ajustes, agora);

  if (!a) {
    return (
      <>
        <div className="p47-cab">
          <div>
            <h1 id="h-ajuste" ref={titulo} tabIndex={-1}>
              Ajuste do plano
            </h1>
          </div>
        </div>
        <div className="card">
          <Estado icone="swap" titulo="Ainda não saiu nenhum ajuste para este plano">
            O ajuste da semana sai toda segunda-feira, às 9h, no horário da loja, com o calendário aprovado: o código olha o que funcionou e propõe o que mudar nas semanas cujo lote ainda não abriu.
            {p.status === 'aprovado' ? '' : ' Este plano não está aprovado, e o ajuste vale só para o calendário aprovado.'}
          </Estado>
        </div>
      </>
    );
  }

  const sit = situacaoDoAjuste(a, { podeAprovar, agora });
  const vigente = a.status === 'proposto' && Date.parse(a.expires_at) > agora.getTime() && p.status === 'aprovado';
  const decide = vigente && podeAprovar;
  const medida = semanaMedida(p, a);
  const nMedida = medida ? numeroDaSemana(p, medida) : 0;
  const onde = semanasEmPalavras(p, a.weeks);
  const ondeNaFrase = onde ? `${onde.startsWith('semanas') ? 'das' : 'da'} ${onde}` : 'do plano';
  const itens = new Map(d.items.map((i) => [i.id, i]));

  const faixas: ReactNode[] = [];
  if (mudou) {
    faixas.push(<Faixa key="mudou" tipo="atencao" icone={<Icone nome="alert" />} titulo="O ajuste mudou desde que você abriu" texto="A página já mostra o ajuste de agora. Confira as mudanças de novo antes de decidir." />);
  }
  if (a.status === 'proposto' && !vigente) {
    faixas.push(
      <Faixa
        key="vencido"
        icone={<Icone nome="clock" />}
        titulo={p.status === 'aprovado' ? 'O prazo deste ajuste passou' : 'O calendário não está aprovado'}
        texto={p.status === 'aprovado' ? 'Ninguém decidiu até a segunda-feira, às 9h: o plano seguiu como foi aprovado. O próximo ajuste sai na segunda, às 9h.' : 'O ajuste vale só para o calendário aprovado: ele não muda mais nada.'}
      />,
    );
  } else if (vigente && !podeAprovar) {
    faixas.push(<Faixa key="quem" tipo="acao" icone={<Icone nome="eye" />} titulo="Você vê o ajuste, mas não decide" texto="Quem aprova os posts aprova ou recusa o ajuste. Sem resposta até o prazo, o plano segue como foi aprovado." />);
  }
  if (a.status === 'aprovado') {
    const x = resumoDaDecisao(a);
    const quem = a.decided_by && a.decided_at ? `Por ${a.decided_by}, ${quandoDoInstante(a.decided_at, agora)}. ` : '';
    faixas.push(
      <Faixa
        key="decidido"
        icone={<Icone nome="check-circle" />}
        titulo="O ajuste foi aprovado"
        texto={`${quem}${x.entraram === 1 ? '1 mudança entrou' : `${x.entraram} mudanças entraram`} no calendário${x.fora ? `; ${x.fora} ${x.fora === 1 ? 'ficou' : 'ficaram'} de fora, com o motivo em cada uma` : ''}. Nada foi publicado: cada peça passa pelo lote da semana.`}
      />,
    );
  } else if (a.status === 'recusado') {
    const quem = a.decided_by && a.decided_at ? `Por ${a.decided_by}, ${quandoDoInstante(a.decided_at, agora)}. ` : '';
    faixas.push(<Faixa key="decidido" icone={<Icone nome="info" />} titulo="O ajuste foi recusado" texto={`${quem}O plano seguiu como estava.`} />);
  } else if (a.status === 'expirado') {
    faixas.push(<Faixa key="decidido" icone={<Icone nome="clock" />} titulo="O ajuste venceu sem resposta" texto="Ninguém decidiu até a segunda-feira, às 9h: o plano seguiu como estava." />);
  } else if (a.status === 'sem_mudanca') {
    faixas.push(
      <Faixa key="decidido" icone={<Icone nome="info" />} titulo="Nenhuma mudança nesta semana" texto={'As regras do "o que mudar" olharam as medidas e nenhuma pediu mudança. A nota de cada uma diz por quê.'} />,
    );
  }

  const lista = a.changes.map((m) => ({ m, tela: mudancaNaTela(m, itens.get(m.item_id)) }));
  const naoMudam = semanasQueNaoMudam(p, a);
  const mix = mixDoAjuste(a);

  return (
    <>
      <div className="p47-cab">
        <div>
          <h1 id="h-ajuste" ref={titulo} tabIndex={-1}>
            {tituloDoAjuste(p, a)}
          </h1>
          <p>
            O que {nMedida ? `a semana ${nMedida}` : 'as semanas medidas'} mostrou e o que muda daqui para a frente, pelas regras do &ldquo;o que mudar&rdquo;. Saiu {quandoDoInstante(a.created_at, agora)}.
          </p>
        </div>
        <div className="p47-acoes">
          <span className={`st ${sit.classe}`}>
            <span className="dot" />
            {sit.rotulo}
          </span>
        </div>
      </div>
      <div className="p47">
        {faixas}
        <OQueMostrou medida={medida} numero={nMedida} carga={props.relatorio} itens={itens} aoTentar={props.aoTentarRelatorio} />
        <RegrasDoAjuste a={a} />
        <section className="card p47-card" aria-labelledby="p47-aj-mud-t">
          <div className="p47-card-cab">
            <div>
              <h2 id="p47-aj-mud-t">
                <Icone nome="swap" />O que muda
              </h2>
              <p className="card-sub">{onde ? `Só nas semanas cujo lote ainda não abriu (${onde}). Cada mudança diz a regra que a puxou.` : 'Nenhuma semana do plano ainda podia mudar quando o ajuste saiu.'}</p>
            </div>
          </div>
          {lista.length ? (
            <ul className="p47-mudancas">
              {lista.map(({ m, tela }) => (
                <li key={`${m.item_id}-${m.rule}`} className="p47-mudanca">
                  <div className="p47-mudanca-cab">
                    <b>{tela.titulo}</b>
                    {tela.resultado && <span className={`st ${tela.resultado.classe}`}>{tela.resultado.rotulo}</span>}
                  </div>
                  <small>
                    {tela.onde} · regra: {tela.regra}
                  </small>
                  <p className="p47-mudanca-porque">{tela.porque}</p>
                  {tela.campos.length > 0 && (
                    <dl className="p47-antes-depois">
                      {tela.campos.map((c) => (
                        <div key={c.campo}>
                          <dt>{c.campo}</dt>
                          <dd>
                            <span className="sr-only">Antes: </span>
                            <span className="p47-antes">{c.antes}</span>
                            <Icone nome="arrow-right" pequeno />
                            <span className="sr-only">. Depois: </span>
                            <span className="p47-depois">{c.depois}</span>
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                  {tela.resultado?.motivo && (
                    <p className="p47-nota">
                      <Icone nome="info" pequeno />
                      <span>{tela.resultado.motivo}</span>
                    </p>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="lite-frase">Nenhuma mudança: as regras não pediram nada nesta semana.</p>
          )}
          {naoMudam.length > 0 && (
            <div className="p47-g-bloco">
              <h3>As semanas que não mudam</h3>
              <ul className="p47-lista">
                {naoMudam.map((s) => (
                  <li key={s.semana}>
                    <b>{s.rotulo}</b>
                    <small>{s.porque}</small>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <dl className="p47-item-linhas">
            {mix.muda ? (
              <>
                <div>
                  <dt>O mix antes</dt>
                  <dd>{mix.antes}</dd>
                </div>
                <div>
                  <dt>O mix depois</dt>
                  <dd>{mix.depois}</dd>
                </div>
              </>
            ) : (
              <div>
                <dt>O mix</dt>
                <dd>Fica como está: {mix.antes}</dd>
              </div>
            )}
            {a.status === 'proposto' && (
              <div>
                <dt>Vale até</dt>
                <dd>{prazoDoAjuste(a, agora)}. Sem resposta, o plano segue como foi aprovado.</dd>
              </div>
            )}
          </dl>
        </section>
        {decide && (
          <section className="p47-aprovar" aria-labelledby="p47-aj-apr-t">
            <h3 id="p47-aj-apr-t">Decidir o ajuste</h3>
            <p>
              Aprovar troca {a.changes.length === 1 ? '1 item' : `${a.changes.length} itens`} {ondeNaFrase}; o resto do plano fica como está. Não publica nem gasta: cada peça ainda passa pelo lote da semana, com a chave de acesso ou o código
              do app.
            </p>
            <div className="p47-acoes">
              <button className="btn btn--primary" type="button" data-p47-aprovar-ajuste onClick={() => props.aoAprovar(a)} disabled={ocupado !== null} aria-busy={ocupado === 'aprovar' || undefined}>
                <Icone nome="check" />
                {ocupado === 'aprovar' ? 'Aprovando…' : 'Aprovar o ajuste'}
              </button>
              {confirmandoRecusa ? (
                <ConfirmaNaLinha
                  texto="Recusar o ajuste? O plano segue como está."
                  rotulo="Recusar"
                  rotuloOcupado="Recusando…"
                  voltar="Manter"
                  ocupado={ocupado === 'recusar'}
                  aoConfirmar={() => props.aoRecusar(a)}
                  aoCancelar={props.aoDesistirRecusa}
                />
              ) : (
                <button className="btn" type="button" data-p47-recusar-ajuste onClick={props.aoPerguntarRecusa} disabled={ocupado !== null}>
                  Recusar o ajuste
                </button>
              )}
            </div>
            {erro && (
              <p className="campo-erro" role="alert" tabIndex={-1} data-p47-ajuste-erro>
                {erro}
              </p>
            )}
          </section>
        )}
        {!decide && erro && (
          <p className="campo-erro" role="alert" tabIndex={-1} data-p47-ajuste-erro>
            {erro}
          </p>
        )}
        {anteriores.length > 0 && (
          <section className="card p47-card" aria-labelledby="p47-aj-ant-t">
            <div className="p47-card-cab">
              <div>
                <h2 id="p47-aj-ant-t">
                  <Icone nome="history" />
                  Os ajustes anteriores
                </h2>
              </div>
            </div>
            <ul className="p47-lotes">
              {anteriores.map((x) => {
                const l = linhaDoAnterior(x, agora);
                return (
                  <li key={x.id} className="p47-lote">
                    <div className="p47-lote-txt">
                      <div className="p47-lote-cab">
                        <b>{l.titulo}</b>
                        <span className={`st ${l.situacao.classe}`}>{l.situacao.rotulo}</span>
                      </div>
                      <span>{l.texto}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}

/** O que a semana medida mostrou: o que funcionou e o que não funcionou, com o número (do relatório; nenhum vem da IA). */
function OQueMostrou({ medida, numero, carga, itens, aoTentar }: { medida: string | null; numero: number; carga: CargaDoRelatorio; itens: ReadonlyMap<string, ContentPlanItem>; aoTentar: () => void }) {
  let corpo: ReactNode;
  if (!medida) {
    corpo = <p className="lite-frase">Este ajuste saiu antes de uma semana inteira do plano ser medida: as regras olham as medidas da marca, de qualquer plano.</p>;
  } else if (carga.tipo === 'carregando') {
    corpo = (
      <p className="lite-frase" role="status">
        Lendo o resultado da semana…
      </p>
    );
  } else if (carga.tipo === 'erro') {
    corpo = (
      <Faixa
        tipo="perigo"
        icone={<Icone nome="alert-circle" />}
        titulo="Não deu para ler o resultado da semana"
        texto={`${mensagemDe(carga.problema)} O ajuste e as mudanças seguem abaixo.`}
        acao={
          <button className="btn btn--sm" type="button" onClick={aoTentar}>
            <Icone nome="refresh" pequeno />
            Tentar de novo
          </button>
        }
      />
    );
  } else {
    const w = carga.r.weeks.find((x) => x.start === medida);
    if (!w || w.published === 0) {
      corpo = <p className="lite-frase">Nenhum item desta semana saiu no Instagram.</p>;
    } else {
      const linha = (e: ContentPlanReportEntry, classe: string) => {
        const f = formatoDoItem(itens.get(e.item_id) ?? { format: e.format, trial_reel: false });
        return (
          <li key={e.item_id} className={classe}>
            <b>
              {f.nome} · {e.idea}
            </b>
            <span>{e.explanation}</span>
            <small>
              {diaCurto(e.day)}, {e.time}
            </small>
          </li>
        );
      };
      const outros = [
        w.average.length ? `na média da conta: ${w.average.length}` : null,
        w.without_seal.length ? `sem selo: ${w.without_seal.length}` : null,
        w.waiting.length ? `medindo: ${w.waiting.length}` : null,
      ].filter(Boolean);
      corpo = (
        <>
          <div className="p47-ajuste">
            <div>
              <h3>
                <Icone nome="trend-up" />
                Funcionou
              </h3>
              {w.worked.length ? <ul className="p47-lista">{w.worked.map((e) => linha(e, 'ok'))}</ul> : <p className="lite-frase">Nenhum item acima da conta.</p>}
            </div>
            <div>
              <h3>
                <Icone nome="trend-down" />
                Não funcionou
              </h3>
              {w.did_not_work.length ? <ul className="p47-lista">{w.did_not_work.map((e) => linha(e, 'mal'))}</ul> : <p className="lite-frase">Nenhum item abaixo da conta.</p>}
            </div>
          </div>
          {outros.length > 0 && (
            <p className="p47-nota">
              <Icone nome="info" pequeno />
              <span>
                Dos {w.published} {w.published === 1 ? 'item que saiu' : 'itens que saíram'}, {outros.join(', ')}. O selo e o número de cada um estão no calendário.
              </span>
            </p>
          )}
        </>
      );
    }
  }
  return (
    <section className="card p47-card" aria-labelledby="p47-aj-mostrou-t">
      <div className="p47-card-cab">
        <div>
          <h2 id="p47-aj-mostrou-t">
            <Icone nome="chart" />
            {numero ? `O que a semana ${numero} mostrou` : 'O que a semana mostrou'}
          </h2>
          <p className="card-sub">Medido 48 horas e 7 dias depois de cada item (o Story, antes de 24 horas), contra a conta no mesmo formato. Os números saem do código; nenhum vem da IA.</p>
        </div>
      </div>
      {corpo}
    </section>
  );
}

/** As regras do "o que mudar" com a nota de cada uma; no Pro (ou em "Ver os números"), o código e os números que decidiram. */
function RegrasDoAjuste({ a }: { a: ContentPlanAdjustment }) {
  const { pro, aberto, mostraPro, alternar } = useDetalhes();
  const regras = regrasDoAjuste(a);
  const numeros = numerosDoAjuste(a);
  return (
    <section className="card p47-card" aria-labelledby="p47-aj-regras-t">
      <div className="p47-card-cab">
        <div>
          <h2 id="p47-aj-regras-t">
            <Icone nome="shield" />O que mudar: as regras
          </h2>
          <p className="card-sub">O código aplica as três regras sobre as medidas da marca. A IA não decide nada aqui.</p>
        </div>
      </div>
      <ul className="p47-regras">
        {regras.map((r) => {
          const naoSeAplica = r.nota.startsWith('Ainda não se aplica');
          return (
            <li key={r.regra} className={`p47-regra${r.mudancas ? ' p47-regra--ajuste' : ''}`}>
              <Icone nome={r.mudancas ? 'swap' : 'check-circle'} />
              <span>
                <b>
                  {pro ? `${r.regra} · ` : ''}
                  {r.nome}
                </b>
                <small>{r.nota}</small>
              </span>
              <span className={`st ${r.mudancas ? 'st--aguardando' : 'st--espera'}`}>{r.mudancas ? mudancas(r.mudancas) : naoSeAplica ? 'Ainda não se aplica' : 'Nenhuma mudança'}</span>
            </li>
          );
        })}
      </ul>
      <div id="p47-aj-numeros" hidden={!mostraPro}>
        <h3 className="p47-sub-t">Os números que decidiram, com o período</h3>
        <ul className="p47-lista">
          {numeros.map((n, i) => (
            <li key={`${i}-${n.slice(0, 20)}`}>{n}</li>
          ))}
        </ul>
      </div>
      {!pro && (
        <div>
          <button className="detalhes-bt" type="button" onClick={alternar} aria-expanded={aberto} aria-controls="p47-aj-numeros">
            <span>{aberto ? 'Ocultar os números' : 'Ver os números'}</span>
            <Icone nome="chevron-down" pequeno />
          </button>
        </div>
      )}
    </section>
  );
}
