'use client';

import type { ContentPlanHighlightCampaign, HighlightChoice } from '@liame/contracts';
import { type ReactNode, type RefObject, useId, useRef } from 'react';
import { OBJETIVOS as OBJETIVOS_DA_CAMPANHA } from '@/components/criativos/campanha-nova-textos';
import { Icone } from '@/components/ui/icone';
import { useDialogo } from '@/components/ui/use-dialogo';
import { useDetalhes } from '@/lib/modo';
import {
  doDestaque,
  linhaDoCupom,
  medidaEmPalavras,
  nomeDoFormato,
  oDestaque,
  pedidosEmPalavras,
  porqueDoEscolhido,
  postsSemAcima,
  quandoDoItem,
  vereditoEmPalavras,
} from './campanhas-do-plano-textos';
import { SeloDoResultadoNaTela } from './resultado-do-item';
import { seloPeloVeredito } from './resultado-textos';
import { diaCurto, diaEHora, verbaPorDia } from './sugestoes-textos';

// A campanha do destaque no calendário (PC9, parte 3; mockups/prototipo-campanhas-do-plano.html, P50 estados "No calendário",
// "O melhor post foi escolhido", "Como o melhor post foi escolhido" e "Nenhum post do destaque ficou acima da conta"; D-PC-59
// e D-PC-60): o item "Campanha · escolhe o melhor post da semana" depois dos posts do destaque, no começo da semana da
// escolha (a segunda às 9h, com o ajuste da semana), com a proposta (o objetivo, a verba, o raio e o cupom exclusivo) e,
// depois da escolha, o post escolhido ou o "sem post acima"; e a gaveta da régua com os números de cada post. Nada é
// criado daqui: a escolha vira uma sugestão no cartão "Sugestões de campanha".

type PropsDoBloco = {
  h: ContentPlanHighlightCampaign;
  /** A segunda da escolha que este bloco mostra e o número da semana do plano de um dia (para "a semana 2"). */
  segunda: string;
  semanaDe: (dia: string) => number;
  fuso: string;
  aoVerSugestao: () => void;
  aoComo: (escolha: HighlightChoice) => void;
  /** A gaveta da régua aberta (o botão diz que abriu). */
  comoAberto: boolean;
};

/** O bloco "Depois dos posts do destaque" com o item da campanha (P50, `cardCalendario` e `itemCampanha`). */
export function BlocoDaCampanhaDoDestaque({ h, segunda, semanaDe, fuso, aoVerSugestao, aoComo, comoAberto }: PropsDoBloco) {
  const escolha = h.choices.find((c) => c.week_start === segunda) ?? null;
  const escolhida = h.status === 'escolhido' && escolha?.status === 'escolhido' ? escolha : null;
  const semAcima = !escolhida && escolha?.status === 'sem_acima' ? escolha : null;
  const proposta = h.proposal;
  const linhas: Array<[string, string, string]> = [];
  if (proposta) {
    linhas.push(['Objetivo', OBJETIVOS_DA_CAMPANHA[proposta.objective].rotulo, h.kind === 'oferta' ? 'o destaque é uma oferta' : h.kind === 'evento' ? 'pelo objetivo do plano' : 'o destaque é um produto']);
    linhas.push(['Verba', verbaPorDia(proposta.daily_budget_micros), `${proposta.days} dias, ${(proposta.total_micros / 1_000_000).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })} no total`]);
    linhas.push(
      proposta.radius_source === 'entrega' && proposta.radius_km !== null
        ? ['Raio', `O de entrega (${proposta.radius_km.toLocaleString('pt-BR')} km)`, 'só quem pode pedir']
        : ['Raio', `${(proposta.radius_km ?? 5).toLocaleString('pt-BR')} km da loja`, 'o padrão da campanha nova'],
    );
  }
  if (h.kind === 'oferta') linhas.push(linhaDoCupom(h.coupon));

  let titulo: string;
  let selo: { rotulo: string; classe: string };
  let corpo: ReactNode;
  const quando = h.next_choice_at ? diaEHora(h.next_choice_at, fuso) : `${diaCurto(segunda)}, 09:00`;
  if (escolhida) {
    const c = escolhida.candidates.find((x) => x.verdict === 'escolhido');
    titulo = c ? `Campanha · ${c.format === 'foto' ? 'a foto' : c.format === 'carrossel' ? 'o carrossel' : 'o Reels'} de ${diaCurto(c.day)}, por ${proposta?.days ?? 5} dias` : 'Campanha · o melhor post da semana';
    selo = { rotulo: 'Escolhido: virou sugestão', classe: 'st--info' };
    corpo = (
      <>
        <p className="p47-porque">
          <Icone nome="chart" pequeno />
          <span>
            <b>Por quê:</b> {porqueDoEscolhido(escolhida)}
          </span>
        </p>
        <div className="p50-acoes">
          {h.suggestion?.status === 'aberta' && (
            <button className="btn btn--sm btn--primary" type="button" data-p50-ir-sug onClick={aoVerSugestao}>
              Ver a sugestão
            </button>
          )}
          <button className="btn btn--sm" type="button" data-p50-dest-como aria-haspopup="dialog" aria-expanded={comoAberto} onClick={() => aoComo(escolhida)}>
            Como foi escolhido
          </button>
        </div>
      </>
    );
  } else if (semAcima) {
    const ultima = h.status === 'sem_campanha';
    titulo = ultima ? 'Campanha · sem post acima da conta no plano' : 'Campanha · sem post acima da conta nesta semana';
    selo = ultima ? { rotulo: 'Sem campanha neste plano', classe: 'st--espera' } : { rotulo: `Passa para ${h.next_choice ? diaCurto(h.next_choice) : 'a semana seguinte'}`, classe: 'st--espera' };
    const semana = semanaDe(semAcima.posts_from);
    corpo = (
      <>
        <p className="p47-item-aviso">
          <Icone nome="info" pequeno />
          <span>
            <b>Nenhum post {doDestaque(h)} ficou acima da conta</b> na medida de 48 horas da semana {semana}: {postsSemAcima(semAcima)}.{' '}
            {ultima
              ? 'Era a última escolha do plano: o plano termina sem a campanha do destaque.'
              : `Sem campanha nesta semana; a escolha passa para ${diaCurto(h.next_choice!)}, com os posts do destaque da semana ${semana + 1}. Na última semana sem post acima, o plano termina sem a campanha.`}
          </span>
        </p>
        <div className="p50-acoes">
          <button className="btn btn--sm" type="button" data-p50-dest-como aria-haspopup="dialog" aria-expanded={comoAberto} onClick={() => aoComo(semAcima)}>
            Como foi conferido
          </button>
        </div>
      </>
    );
  } else {
    titulo = 'Campanha · escolhe o melhor post da semana';
    selo = { rotulo: `A escolher ${quando}`, classe: 'st--espera' };
    const feed = h.upcoming.filter((c) => c.format !== 'story');
    const stories = h.upcoming.filter((c) => c.format === 'story');
    corpo = (
      <>
        <p className="p47-porque">
          <Icone nome="chart" pequeno />
          <span>
            <b>Por quê:</b> o plano destaca {oDestaque(h)}. Na segunda, com o ajuste da semana, o código escolhe o post do destaque que ficou acima da conta em 48 horas; no empate, o que trouxe mais pedidos.
          </span>
        </p>
        {h.upcoming.length > 0 ? (
          <ul className="p50-cands" aria-label="Os posts que concorrem">
            {feed.map((c) => (
              <li key={c.item_id}>
                <SeloDoResultadoNaTela selo={seloPeloVeredito(c.measure_status === 'feito' && c.result ? c.result : 'esperando', null)} />
                <span>
                  {nomeDoFormato(c.format)} de {quandoDoItem(c)}
                </span>
              </li>
            ))}
            {stories.length > 0 && (
              <li>
                <span className="lite-chip">Não entram</span>
                <span>
                  {stories.length === 1 ? 'o Story' : `os ${stories.length} Stories`} {doDestaque(h)}: {stories.length === 1 ? 'some' : 'somem'} em 24 horas
                </span>
              </li>
            )}
          </ul>
        ) : (
          <p className="p47-nota">
            <Icone nome="info" pequeno />
            <span>Os posts do destaque desta semana ainda não estão no calendário aprovado: a escolha confere os que estiverem nela na segunda.</span>
          </p>
        )}
      </>
    );
  }

  return (
    <div className="p47-dia p50-depois">
      <div className="p47-dia-cab">
        <h3>Depois dos posts do destaque</h3>
        <p>
          <Icone nome="megaphone" pequeno /> A campanha planejada junto, no começo da semana {semanaDe(segunda)}
        </p>
      </div>
      <ul className="p47-itens" aria-label="A campanha do destaque">
        <li className="p47-item p47-item--campanha" id="p50-it-campanha">
          <div className="p47-item-midia">
            <span className="p47-mini" aria-hidden="true">
              <Icone nome="megaphone" />
              <span>Campanha</span>
            </span>
            <small>Campanha do destaque, com o melhor post da semana</small>
          </div>
          <div className="p47-item-corpo">
            <div className="p47-item-cab">
              <span className="p47-hora">{diaCurto(segunda)}, 09:00</span>
              <span className="p47-fmt">
                <Icone nome="megaphone" pequeno />
                Campanha
              </span>
              <span className="lite-chip">Destaque</span>
              <span className="p50-novo">Novo</span>
              <span className={`st ${selo.classe}`}>
                <span className="dot" />
                {selo.rotulo}
              </span>
            </div>
            <h4>{titulo}</h4>
            {corpo}
            {linhas.length > 0 && (
              <dl className="p50-prop">
                {linhas.map(([k, v, sub]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>
                      {v}
                      <small>{sub}</small>
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            <p className="p47-nota">
              <Icone nome="shield" pequeno />
              <span>Nada é criado sozinho: a escolha vira uma sugestão em "Sugestões de campanha"; "Usar a sugestão" abre a campanha nova, pausada, e o pedido vai a Aprovações.</span>
            </p>
          </div>
        </li>
      </ul>
    </div>
  );
}

type PropsDaGaveta = {
  h: Pick<ContentPlanHighlightCampaign, 'kind' | 'label'>;
  escolha: HighlightChoice;
  semanaDe: (dia: string) => number;
  fuso: string;
  reserva?: RefObject<HTMLElement | null>;
  aoFechar: () => void;
};

/** "Como o melhor post do destaque foi escolhido" (e, sem post acima, "A conferência dos posts do destaque"): a régua com os números. */
export function GavetaDaEscolha({ h, escolha, semanaDe, fuso, reserva, aoFechar }: PropsDaGaveta) {
  const ids = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  const { ref, fechar, devolverFoco } = useDialogo({ focoInicial: titulo, reserva });
  const { pro } = useDetalhes();
  const fraca = escolha.status !== 'escolhido';
  const semana = semanaDe(escolha.posts_from);
  return (
    <dialog
      ref={ref}
      className="dialogo dialogo--lado p47-gaveta"
      aria-labelledby={`${ids}-t`}
      onClose={() => {
        aoFechar();
        devolverFoco();
      }}
      onClick={(e) => {
        if (e.target === ref.current) fechar();
      }}
    >
      <div className="dialogo-form">
        <div className="dialogo-cab">
          <div className="dlg-titulo">
            <h2 id={`${ids}-t`} ref={titulo} tabIndex={-1}>
              {fraca ? `A conferência dos posts ${doDestaque(h)}` : `Como o melhor post ${doDestaque(h)} foi escolhido`}
            </h2>
            <p>
              {diaEHora(escolha.decided_at, fuso)}, com o ajuste da semana · posts da semana {semana}
            </p>
          </div>
          <button className="btn btn--icon btn--ghost" type="button" onClick={fechar} aria-label="Fechar">
            <Icone nome="x" />
          </button>
        </div>
        <div className="dialogo-corpo">
          {escolha.candidates.length > 0 ? (
            <div className="p50-tab">
              <div className="table-wrap">
                <table className="tabela">
                  <caption className="sr-only">Os posts do destaque da semana {semana} e a escolha</caption>
                  <thead>
                    <tr>
                      <th scope="col">Post</th>
                      <th scope="col">Formato</th>
                      <th scope="col">48 horas</th>
                      <th scope="col">Pedidos</th>
                      <th scope="col">Entra?</th>
                    </tr>
                  </thead>
                  <tbody>
                    {escolha.candidates.map((c) => (
                      <tr key={c.item_id}>
                        <th scope="row">
                          {c.idea}
                          <span className="sub">{quandoDoItem(c)}</span>
                        </th>
                        <td data-rot="Formato">{nomeDoFormato(c.format)}</td>
                        <td data-rot="48 horas">
                          {/* O Story também mostra a medida dele (P50): ele fica de fora pelo formato, no "Entra?". */}
                          <SeloDoResultadoNaTela selo={seloPeloVeredito(c.measure_status === 'feito' && c.result ? c.result : 'esperando', null)} />
                          <span className="sub">{medidaEmPalavras(c)}</span>
                        </td>
                        <td data-rot="Pedidos" className="num">
                          {pedidosEmPalavras(c)}
                        </td>
                        <td data-rot="Entra?">{vereditoEmPalavras(c, escolha.candidates)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <p className="p47-nota">
              <Icone nome="info" pequeno />
              <span>Nenhum post do destaque saiu no Instagram nesta semana: não havia o que conferir.</span>
            </p>
          )}
          <div className="p47-g-bloco">
            <h3>A régua</h3>
            <ol className="p50-alts">
              <li>Só os posts do destaque daquela semana que a Meta deixa impulsionar: o Story não entra, porque some em 24 horas.</li>
              <li>Entre eles, os que ficaram "Acima da conta" na medida de 48 horas do plano (20% ou mais).</li>
              <li>Empate: o que trouxe mais pedidos confirmados no caixa do Regem.</li>
              <li>Empate de novo: a maior diferença contra a conta.</li>
            </ol>
          </div>
          {pro && (
            <p className="eixo-nota">
              <code>content_plan_measure</code>: <code>result = 'acima'</code>, ordenado por pedidos e por <code>diff_pct</code>; o Story fica de fora pelo formato.
            </p>
          )}
          <p className="p47-nota">
            <Icone nome="info" pequeno />
            <span>
              {fraca
                ? 'Nenhum ficou acima: sem campanha nesta semana. A escolha passa para a segunda seguinte, com os posts do destaque da semana seguinte.'
                : 'Os posts do destaque daquela semana não viram "Impulsionar o que foi bem": esperam a escolha de segunda, para a mesma foto não virar duas campanhas.'}
            </span>
          </p>
        </div>
        <div className="dialogo-acoes">
          <button className="btn" type="button" onClick={fechar}>
            Fechar
          </button>
        </div>
      </div>
    </dialog>
  );
}
