'use client';

import type { ContentPlan, ContentPlanItem, ContentPlanPiece, ContentPlanReportEntry } from '@liame/contracts';
import { type RefObject, useId, useRef } from 'react';
import { Icone } from '@/components/ui/icone';
import { useDialogo } from '@/components/ui/use-dialogo';
import { ParadoNaConferencia } from './parado-na-conferencia';
import { paradaNaConferencia } from './pecas-textos';
import { ResultadoDoItem } from './resultado-do-item';
import { dataEmPalavras, diaCurto, diaLongo, formatoDoItem, midiaEmPalavras, nomeDaMetrica, nomeDaRegra, nomeDoModelo, nomeDoPilar, ondeSai, produtoEmPalavras } from './textos';

// Um item do calendário na gaveta (P47, estado 13): a mídia, a ideia, a chamada, o porquê, o resto do item e as regras
// conferidas, cada uma com a nota do sistema. Trocar e tirar, para quem cria post, enquanto o calendário espera a aprovação.
// O item que já saiu ganha "O resultado" (P47, estado 24; PC8, parte 2): a tabela da medida em 48 horas e 7 dias (o Story,
// antes de 24 horas) contra a conta, com a régua do selo. O item agendado que parou na conferência antes de publicar (PC13)
// abre com o aviso e cada item da conferência.

type Props = {
  item: ContentPlanItem;
  plano: Pick<ContentPlan, 'status' | 'channels'>;
  hoje: string;
  nomesDosProdutos: ReadonlyMap<string, string>;
  podeMexer: boolean;
  podeAprovar: boolean;
  reserva?: RefObject<HTMLElement | null>;
  aoFechar: () => void;
  aoTrocar: (id: string) => void;
  aoTirar: (id: string) => void;
  aoVoltar: (id: string) => void;
  /** O resultado do item que já saiu (o relatório) e a régua do selo, em %; nulo antes de sair. */
  resultado?: { entrada: ContentPlanReportEntry; limite: number; agora: Date } | null;
  /** A peça do item (aprovação única, PC13): a parada na conferência antes de publicar aparece aqui. */
  peca?: ContentPlanPiece | null;
  agora?: Date;
};

/** O que o item é agora, na frase do topo da gaveta. */
function situacaoDoItem(item: ContentPlanItem, plano: Pick<ContentPlan, 'status'>, podeAprovar: boolean): string {
  if (item.status === 'tirado') return 'Tirado do plano: não entra no calendário aprovado.';
  if (item.status === 'aprovado') return 'No calendário aprovado.';
  if (plano.status !== 'proposto') return 'No calendário.';
  const espera = podeAprovar ? 'espera a sua aprovação' : 'espera a aprovação';
  return item.status === 'trocado' ? `Trocado por você · o calendário ${espera}.` : `No calendário proposto: ${espera}.`;
}

export function GavetaDoItem({ item, plano, hoje, nomesDosProdutos, podeMexer, podeAprovar, reserva, aoFechar, aoTrocar, aoTirar, aoVoltar, resultado = null, peca = null, agora }: Props) {
  const ids = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  const { ref, fechar, devolverFoco } = useDialogo({ focoInicial: titulo, reserva });
  const f = formatoDoItem(item);
  const prod = !!item.photo_to_produce;
  const produto = produtoEmPalavras(item.product_code, nomesDosProdutos);
  const data = dataEmPalavras(item.date_ref);
  const linhas: Array<[string, string]> = [
    ['Dia e hora', `${diaLongo(item.day)}, ${item.time} (horário da loja)`],
    ['Formato', `${f.nome}${item.collaborators?.length ? ` em colaboração` : ''}`],
    ['Pilar', nomeDoPilar(item.pillar)],
    ['Objetivo e métrica', nomeDaMetrica(item.metric)],
    ['Mídia', midiaEmPalavras(item, hoje)],
    ['Ideia do texto', item.idea],
    ['Chamada', item.cta ?? '—'],
  ];
  if (item.template) linhas.push(['Modelo', nomeDoModelo(item.template)]);
  if (item.link_url) linhas.push(['Link', item.link_url]);
  if (produto) linhas.push(['Produto', produto]);
  if (data) linhas.push(['Data', data]);
  linhas.push(['Onde sai', ondeSai(item, plano.channels)]);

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
              {f.nome} · {diaCurto(item.day)}, {item.time}
            </h2>
            <p>{situacaoDoItem(item, plano, podeAprovar)}</p>
          </div>
          <button className="btn btn--icon btn--ghost" type="button" onClick={fechar} aria-label="Fechar">
            <Icone nome="x" />
          </button>
        </div>
        <div className="dialogo-corpo">
          <div className="p47-g-mini">
            <span className={`p47-mini p47-mini--grande${prod ? ' p47-mini--produzir' : ''}`} aria-hidden="true">
              <Icone nome={prod ? 'camera' : f.icone} />
              <span>{prod ? 'Foto a produzir' : item.photo_id ? 'Foto ou vídeo de Fotos' : f.nome}</span>
            </span>
          </div>
          <h3 className="p47-g-ideia">{item.idea}</h3>
          {peca && paradaNaConferencia(peca) && <ParadoNaConferencia peca={peca} produto={produto} agora={agora ?? new Date()} idTitulo={`${ids}-conf`} anunciar />}
          {resultado && <ResultadoDoItem resultado={resultado.entrada} limite={resultado.limite} agora={resultado.agora} />}
          {item.trial_reel && (
            <p className="p47-nota">
              <Icone nome="flask" pequeno />
              <span>Vai primeiro só para quem não segue e fica fora da grade; se for bem, passa a valer para todos.</span>
            </p>
          )}
          <p className="p47-porque">
            <Icone nome="chart" pequeno />
            <span>
              <b>Por quê:</b> {item.why}
            </span>
          </p>
          <dl className="p47-item-linhas">
            {linhas.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <section className="p47-g-bloco" aria-labelledby={`${ids}-regras`}>
            <h3 id={`${ids}-regras`}>O que o sistema conferiu</h3>
            {item.checks.length ? (
              <ul className="p47-regras">
                {item.checks.map((c, i) => (
                  <li key={`${c.rule}-${i}`} className={`p47-regra${c.ok ? '' : ' p47-regra--falha'}`}>
                    <Icone nome={c.ok ? 'check-circle' : 'alert'} />
                    <span>
                      <b>
                        {c.rule} · {nomeDaRegra(c.rule)}
                      </b>
                      <small>{c.note}</small>
                    </span>
                    <span className={`st ${c.ok ? 'st--concluido' : 'st--perigo'}`}>{c.ok ? 'Confere' : 'Não passa'}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="lite-frase">Este item não tem as conferências guardadas.</p>
            )}
          </section>
        </div>
        <div className="dialogo-acoes">
          {podeMexer &&
            (item.status === 'tirado' ? (
              <button className="btn" type="button" data-p47-g-voltar onClick={() => aoVoltar(item.id)}>
                <Icone nome="undo" pequeno />
                Voltar ao calendário
              </button>
            ) : (
              <>
                <button className="btn" type="button" aria-haspopup="dialog" onClick={() => aoTrocar(item.id)}>
                  <Icone nome="swap" pequeno />
                  Trocar
                </button>
                <button className="btn btn--ghost" type="button" data-p47-g-tirar onClick={() => aoTirar(item.id)}>
                  <Icone nome="trash" pequeno />
                  Tirar
                </button>
              </>
            ))}
          <button className="btn" type="button" onClick={fechar}>
            Fechar
          </button>
        </div>
      </div>
    </dialog>
  );
}
