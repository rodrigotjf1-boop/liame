'use client';

import type { ContentPlan, ContentPlanItem, ContentPlanReportEntry } from '@liame/contracts';
import { SeloDeIa } from '@/components/agenda/marca-de-ia';
import { Icone } from '@/components/ui/icone';
import { useDetalhes } from '@/lib/modo';
import { motivoDaRecusa, seloDaDecisao } from './decisao-textos';
import { PRAZO_VENCIDO, prazoDaFoto, prazoPassou } from './foto-do-celular-textos';
import { SeloDoResultadoNaTela } from './resultado-do-item';
import { seloDoResultado } from './resultado-textos';
import { dataEmPalavras, formatoDoItem, midiaEmPalavras, nomeDaMetrica, nomeDaRegra, nomeDoModelo, nomeDoPilar, ondeSai, produtoEmPalavras } from './textos';

// Um item do calendário (P47, estado 12): a hora, o formato pelo nome e pelo ícone, o pilar, a ideia, a mídia (de Fotos ou
// "Foto a produzir", com o prazo), o porquê e, no Lite em "Ver detalhes" (no Pro, aberto), a métrica, a chamada, o produto,
// a data, onde sai e as regras conferidas. Trocar e tirar ficam para quem cria post, enquanto o calendário espera a
// aprovação; o tirado fica na lista, tracejado, com "Voltar ao calendário" (D-PC-23). O item que já saiu (P47, estado 23;
// PC8, parte 2) leva o selo do resultado ("Acima da conta", "Medindo", "Sem número"…) e a frase do número, ou o motivo de
// não haver selo, do relatório da semana. A peça agendada que parou na conferência antes de publicar (PC13) leva a etiqueta.
// A decisão de cada item (PC14, parte 2; P51; só com a função `criacao_ia`): o selo (sem decisão, aceito, editado por você,
// recusado), "Aceitar" e "Desfazer o aceite" na linha, "Recusar" (abre a gaveta na recusa), "Desfazer a recusa" e "Ver e
// decidir". O motivo da recusa aparece no item tirado com a função ligada ou não.

type Props = {
  item: ContentPlanItem;
  plano: Pick<ContentPlan, 'status' | 'channels'>;
  hoje: string;
  nomesDosProdutos: ReadonlyMap<string, string>;
  /** Pode trocar e tirar (quem cria post, com o calendário esperando a aprovação). */
  podeMexer: boolean;
  /** Esta ação do item está indo (o botão fica ocupado). */
  ocupado: 'tirar' | 'voltar' | 'aceitar' | 'desfazer' | null;
  aberto: boolean;
  trocando: boolean;
  aoAbrir: (id: string) => void;
  aoTrocar: (id: string) => void;
  aoTirar: (id: string) => void;
  aoVoltar: (id: string) => void;
  /** O resultado do item que já saiu (o relatório da semana); nulo antes de sair ou sem o relatório. */
  resultado?: ContentPlanReportEntry | null;
  /** O item é um post do destaque do plano (PC9, parte 3; P50): a etiqueta "Destaque". */
  destaque?: boolean;
  /** A peça do item parou na conferência antes de publicar (PC13): a etiqueta, e o detalhe em "Abrir". */
  parado?: boolean;
  /** A decisão de cada item está ligada (a função `criacao_ia`): o selo e os botões da decisão. */
  decide?: boolean;
  /** O item pode ser aceito agora (sem decisão, com a peça pronta, por quem cria post). */
  podeAceitar?: boolean;
  /** O aceite do item pode ser desfeito (aceito e ainda não agendado). */
  podeDesfazer?: boolean;
  aoAceitar?: (id: string) => void;
  aoDesfazerAceite?: (id: string) => void;
  /**
   * A mídia de IA do item ou do post da peça (PC15, parte 1; `ai_media`): o selo "Ajustado com IA" na linha, com a função
   * ligada ou não (o post sai marcado como IA no Instagram). Nula sem mídia de IA.
   */
  midiaDeIa?: string | null;
};

export function ItemDoCalendario({
  item,
  plano,
  hoje,
  nomesDosProdutos,
  podeMexer,
  ocupado,
  aberto,
  trocando,
  aoAbrir,
  aoTrocar,
  aoTirar,
  aoVoltar,
  resultado = null,
  destaque = false,
  parado = false,
  decide = false,
  podeAceitar = false,
  podeDesfazer = false,
  aoAceitar,
  aoDesfazerAceite,
  midiaDeIa = null,
}: Props) {
  const { pro, aberto: detalhesAbertos, mostraPro, alternar } = useDetalhes();
  const f = formatoDoItem(item);
  const selo = resultado ? seloDoResultado(resultado) : null;
  const tirado = item.status === 'tirado';
  const decisao = decide ? seloDaDecisao(item) : null;
  const motivo = motivoDaRecusa(item);
  const idDetalhes = `p47-det-${item.id}`;
  const produto = produtoEmPalavras(item.product_code, nomesDosProdutos);
  const data = dataEmPalavras(item.date_ref);
  const linhas: Array<[string, string]> = [
    ['Objetivo e métrica', nomeDaMetrica(item.metric)],
    ['Chamada', item.cta ?? '—'],
  ];
  if (item.template) linhas.push(['Modelo', nomeDoModelo(item.template)]);
  if (item.link_url) linhas.push(['Link', item.link_url]);
  if (produto) linhas.push(['Produto', produto]);
  if (data) linhas.push(['Data', data]);
  linhas.push(['Onde sai', ondeSai(item, plano.channels)]);
  const prod = !!item.photo_to_produce;
  // Os botões de cada item têm o mesmo rótulo visível: o leitor de tela ouve de qual item é.
  const doItem = <span className="sr-only"> o item de {item.time}</span>;
  const algumIndo = ocupado !== null;

  return (
    <li className={`p47-item${tirado ? ' p47-item--tirado' : ''}${parado ? ' p51-parado' : ''}`} id={`p47-it-${item.id}`}>
      <div className="p47-item-midia">
        <span className={`p47-mini${prod ? ' p47-mini--produzir' : ''}`} aria-hidden="true">
          <Icone nome={prod ? 'camera' : f.icone} />
          <span>{prod ? 'A produzir' : f.nome}</span>
        </span>
        <small>{midiaEmPalavras(item, hoje)}</small>
      </div>
      <div className="p47-item-corpo">
        <div className="p47-item-cab">
          <span className="p47-hora">{item.time}</span>
          <span className={`p47-fmt${f.teste ? ' p47-fmt--teste' : ''}`}>
            <Icone nome={f.icone} pequeno />
            {f.nome}
          </span>
          <span className="lite-chip">{nomeDoPilar(item.pillar)}</span>
          {destaque && <span className="lite-chip">Destaque</span>}
          {item.status === 'trocado' && <span className="st st--info">Trocado</span>}
          {decisao ? (
            <span className={`st ${decisao.classe}`} data-p51-decisao={item.id}>
              <span className="dot" />
              {decisao.rotulo}
            </span>
          ) : (
            tirado && <span className="st st--espera">Tirado do plano</span>
          )}
          {parado && <span className="st st--perigo">Parado na conferência</span>}
          {midiaDeIa && !tirado && <SeloDeIa midia={midiaDeIa} />}
          {selo && <SeloDoResultadoNaTela selo={selo} />}
        </div>
        <h4>{item.idea}</h4>
        {item.product_waiting && !tirado && (
          <>
            <p className="p47-nota" data-p51-no-lugar={item.id}>
              <Icone nome="swap" pequeno />
              <span>Criado pela IA no lugar de &quot;{nomesDosProdutos.get(item.product_waiting.product_code) ?? `o produto de código ${item.product_waiting.product_code}`}&quot;</span>
            </p>
            <p className="p47-item-aviso" data-p51-pede-foto={item.id}>
              <Icone nome="camera" pequeno />
              <span>{prazoPassou(item.product_waiting, hoje) ? PRAZO_VENCIDO : `Pede a foto do produto (opcional), até ${prazoDaFoto(item.product_waiting)}`}</span>
            </p>
          </>
        )}
        {motivo && (
          <p className="p47-nota" data-p51-motivo={item.id}>
            <Icone nome="info" pequeno />
            <span>
              <b>Motivo da recusa:</b> {motivo}
            </span>
          </p>
        )}
        {resultado && selo && (
          <p className="p47-res-linha">
            <Icone nome="chart" pequeno />
            <span>{selo.motivo ? `${selo.rotulo}: ${selo.motivo}` : resultado.explanation}</span>
          </p>
        )}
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
        <div id={idDetalhes} hidden={!mostraPro}>
          <dl className="p47-item-linhas">
            {linhas.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          {item.checks.length > 0 && (
            <ul className="p47-tags" aria-label="O que o sistema conferiu neste item">
              {item.checks.map((c, i) => (
                <li key={`${c.rule}-${i}`} className={c.ok ? undefined : 'p47-tag--falha'}>
                  <Icone nome={c.ok ? 'check' : 'alert'} pequeno />
                  {pro ? `${c.rule} · ` : ''}
                  {nomeDaRegra(c.rule)}
                  {c.ok ? '' : `: ${c.note}`}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="p47-item-acoes">
          {!pro && (
            <button className="detalhes-bt" type="button" onClick={alternar} aria-expanded={detalhesAbertos} aria-controls={idDetalhes}>
              <span>{detalhesAbertos ? 'Ocultar detalhes' : 'Ver detalhes'}</span>
              <Icone nome="chevron-down" pequeno />
            </button>
          )}
          {decide && !tirado && podeAceitar && aoAceitar && (
            <button className="btn btn--sm btn--primary" type="button" data-p51-aceitar={item.id} onClick={() => aoAceitar(item.id)} disabled={algumIndo} aria-busy={ocupado === 'aceitar' || undefined}>
              <Icone nome="check" pequeno />
              {ocupado === 'aceitar' ? 'Aceitando…' : 'Aceitar'}
              {doItem}
            </button>
          )}
          {decide && !tirado && podeDesfazer && aoDesfazerAceite && (
            <button className="btn btn--sm" type="button" data-p51-desfazer-aceite={item.id} onClick={() => aoDesfazerAceite(item.id)} disabled={algumIndo} aria-busy={ocupado === 'desfazer' || undefined}>
              <Icone nome="undo" pequeno />
              {ocupado === 'desfazer' ? 'Desfazendo…' : 'Desfazer o aceite'}
              {doItem}
            </button>
          )}
          {podeMexer &&
            (tirado ? (
              <button className="btn btn--sm" type="button" data-p47-voltar={item.id} onClick={() => aoVoltar(item.id)} disabled={algumIndo} aria-busy={ocupado === 'voltar' || undefined}>
                <Icone nome="undo" pequeno />
                {ocupado === 'voltar' ? 'Voltando…' : decide ? 'Desfazer a recusa' : 'Voltar ao calendário'}
                {doItem}
              </button>
            ) : (
              <>
                <button className="btn btn--sm" type="button" data-p47-trocar={item.id} aria-haspopup="dialog" aria-expanded={trocando} onClick={() => aoTrocar(item.id)} disabled={algumIndo}>
                  <Icone nome="swap" pequeno />
                  Trocar
                  {doItem}
                </button>
                {decide ? (
                  // Recusar abre a gaveta do item na parte "Recusar e tirar do plano", com o motivo.
                  <button className="btn btn--sm btn--ghost" type="button" data-p47-tirar={item.id} aria-haspopup="dialog" onClick={() => aoTirar(item.id)} disabled={algumIndo}>
                    <Icone nome="trash" pequeno />
                    Recusar
                    {doItem}
                  </button>
                ) : (
                  <button className="btn btn--sm btn--ghost" type="button" data-p47-tirar={item.id} onClick={() => aoTirar(item.id)} disabled={algumIndo} aria-busy={ocupado === 'tirar' || undefined}>
                    <Icone nome="trash" pequeno />
                    {ocupado === 'tirar' ? 'Tirando…' : 'Tirar'}
                    {doItem}
                  </button>
                )}
              </>
            ))}
          <button className="btn btn--sm btn--ghost" type="button" data-p47-abrir={item.id} aria-haspopup="dialog" aria-expanded={aberto} onClick={() => aoAbrir(item.id)}>
            {decide ? 'Ver e decidir' : 'Abrir'}
            {doItem}
          </button>
        </div>
      </div>
    </li>
  );
}
