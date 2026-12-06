'use client';

import type { ContentPlan, ContentPlanItem, ContentPlanPiece, ContentPlanReportEntry } from '@liame/contracts';
import { type RefObject, useEffect, useId, useRef, useState } from 'react';
import { Icone } from '@/components/ui/icone';
import { useDialogo } from '@/components/ui/use-dialogo';
import { disparar } from '@/lib/disparar';
import { corpoDaRecusa, MOTIVOS_DA_RECUSA, motivoDaRecusa, NOME_DO_MOTIVO, NOTA_DA_RECUSA_MAX, seloDaDecisao } from './decisao-textos';
import { ParadoNaConferencia } from './parado-na-conferencia';
import { paradaNaConferencia } from './pecas-textos';
import { ResultadoDoItem } from './resultado-do-item';
import { dataEmPalavras, diaCurto, diaLongo, formatoDoItem, midiaEmPalavras, nomeDaMetrica, nomeDaRegra, nomeDoModelo, nomeDoPilar, ondeSai, produtoEmPalavras } from './textos';

// Um item do calendário na gaveta (P47, estado 13): a mídia, a ideia, a chamada, o porquê, o resto do item e as regras
// conferidas, cada uma com a nota do sistema. Trocar e tirar, para quem cria post, enquanto o calendário espera a aprovação.
// O item que já saiu ganha "O resultado" (P47, estado 24; PC8, parte 2): a tabela da medida em 48 horas e 7 dias (o Story,
// antes de 24 horas) contra a conta, com a régua do selo. O item agendado que parou na conferência antes de publicar (PC13)
// abre com o aviso e cada item da conferência.
// A decisão de cada item (PC14, parte 2; P51; só com a função `criacao_ia`): o selo da decisão, "Aceitar" (só com a peça
// pronta) e "Desfazer o aceite", "Editar" (o diálogo por cima da gaveta, aberto pela tela), "Trocar" e "Recusar". A parte
// "Recusar e tirar do plano" abre aqui mesmo, com os 5 motivos e "Conte mais" (até 300 letras): com `aoRecusar`, também
// com a função desligada (o servidor aceita o motivo sempre), no lugar do "Tirar" de um clique. O item recusado mostra o
// motivo e "Desfazer a recusa".

/** A recusa que a tela faz: devolve nulo quando deu certo, ou a frase do erro (fica na parte da recusa). */
export type Recusar = (id: string, corpo: ReturnType<typeof corpoDaRecusa>) => Promise<string | null>;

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
  /** A decisão de cada item está ligada (a função `criacao_ia`). */
  decide?: boolean;
  /** Quem cria post decide (aceita e edita) no calendário proposto ou no aprovado. */
  podeDecidir?: boolean;
  podeAceitar?: boolean;
  podeDesfazer?: boolean;
  aoAceitar?: (id: string) => void;
  aoDesfazerAceite?: (id: string) => void;
  /** Abre o diálogo "Editar" por cima da gaveta; e se ele está aberto. */
  aoEditar?: (id: string) => void;
  editando?: boolean;
  /** Recusar com o motivo; sem ele, "Tirar" tira de um clique (como antes). */
  aoRecusar?: Recusar;
  /** A gaveta abre na parte da recusa (o "Recusar" do cartão). */
  recusar?: boolean;
  /** A ação do item que está indo. */
  ocupado?: 'aceitar' | 'desfazer' | 'recusar' | 'voltar' | null;
};

/** O que o item é agora, na frase do topo da gaveta. */
function situacaoDoItem(item: ContentPlanItem, plano: Pick<ContentPlan, 'status'>, podeAprovar: boolean): string {
  if (item.status === 'tirado') return 'Tirado do plano: não entra no calendário aprovado.';
  if (item.status === 'aprovado') return 'No calendário aprovado.';
  if (plano.status !== 'proposto') return 'No calendário.';
  const espera = podeAprovar ? 'espera a sua aprovação' : 'espera a aprovação';
  return item.status === 'trocado' ? `Trocado por você · o calendário ${espera}.` : `No calendário proposto: ${espera}.`;
}

export function GavetaDoItem({
  item,
  plano,
  hoje,
  nomesDosProdutos,
  podeMexer,
  podeAprovar,
  reserva,
  aoFechar,
  aoTrocar,
  aoTirar,
  aoVoltar,
  resultado = null,
  peca = null,
  agora,
  decide = false,
  podeDecidir = false,
  podeAceitar = false,
  podeDesfazer = false,
  aoAceitar,
  aoDesfazerAceite,
  aoEditar,
  editando = false,
  aoRecusar,
  recusar = false,
  ocupado = null,
}: Props) {
  const ids = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  const tituloDaRecusa = useRef<HTMLHeadingElement>(null);
  const erroRef = useRef<HTMLParagraphElement>(null);
  const comRecusa = !!aoRecusar && podeMexer && item.status !== 'tirado';
  const { ref, fechar, devolverFoco } = useDialogo({ focoInicial: recusar && comRecusa ? tituloDaRecusa : titulo, reserva });
  const [recusando, setRecusando] = useState(recusar && comRecusa);
  const [motivo, setMotivo] = useState('');
  const [nota, setNota] = useState('');
  const [erroDaRecusa, setErroDaRecusa] = useState<string | null>(null);
  /** O clique duplo não manda duas vezes: a recusa que está indo segura o botão até a resposta. */
  const indo = useRef(false);
  const f = formatoDoItem(item);
  const prod = !!item.photo_to_produce;
  const produto = produtoEmPalavras(item.product_code, nomesDosProdutos);
  const data = dataEmPalavras(item.date_ref);
  const tirado = item.status === 'tirado';
  const decisao = decide ? seloDaDecisao(item) : null;
  const motivoGuardado = motivoDaRecusa(item);
  const decidir = decide && podeDecidir && !tirado;
  const algumIndo = ocupado !== null;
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

  // A parte da recusa que abre depois do desenho leva o foco ao título dela; a recusa que falhou, ao erro (V86).
  const abriuAgora = useRef(false);
  useEffect(() => {
    if (recusando && abriuAgora.current) {
      abriuAgora.current = false;
      tituloDaRecusa.current?.focus();
    }
  }, [recusando]);
  useEffect(() => {
    if (erroDaRecusa) erroRef.current?.focus();
  }, [erroDaRecusa]);

  function abrirRecusa() {
    abriuAgora.current = true;
    setErroDaRecusa(null);
    setRecusando(true);
  }

  function confirmarRecusa() {
    if (!aoRecusar || indo.current || algumIndo) return;
    indo.current = true;
    setErroDaRecusa(null);
    disparar(
      aoRecusar(item.id, corpoDaRecusa(motivo, nota)).then((erro) => {
        indo.current = false;
        if (erro) return setErroDaRecusa(erro);
        setRecusando(false);
        setMotivo('');
        setNota('');
      }),
    );
  }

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
            <p>
              {situacaoDoItem(item, plano, podeAprovar)}
              {decisao && (
                <>
                  {' '}
                  <span className={`st ${decisao.classe}`} data-p51-g-decisao>
                    <span className="dot" />
                    {decisao.rotulo}
                  </span>
                </>
              )}
            </p>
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
          {motivoGuardado && (
            <p className="p47-nota" data-p51-g-motivo>
              <Icone nome="info" pequeno />
              <span>
                <b>Motivo da recusa:</b> {motivoGuardado}
              </span>
            </p>
          )}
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
          {comRecusa && recusando && (
            <section className="p47-g-bloco p51-recusa" id={`${ids}-rec`} aria-labelledby={`${ids}-rec-t`} data-p51-recusa>
              <h3 id={`${ids}-rec-t`} ref={tituloDaRecusa} tabIndex={-1}>
                Recusar e tirar do plano
              </h3>
              <p className="lite-frase">O item sai do plano; dá para desfazer até aprovar. O motivo fica guardado no item.</p>
              <div className="campo">
                <label htmlFor={`${ids}-motivo`}>Motivo (opcional)</label>
                <select className="input" id={`${ids}-motivo`} value={motivo} onChange={(e) => setMotivo(e.target.value)} disabled={algumIndo}>
                  <option value="">Sem motivo</option>
                  {MOTIVOS_DA_RECUSA.map((m) => (
                    <option key={m} value={m}>
                      {NOME_DO_MOTIVO[m]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="campo">
                <label htmlFor={`${ids}-nota`}>Conte mais (opcional, até {NOTA_DA_RECUSA_MAX} letras)</label>
                <textarea
                  className="input"
                  id={`${ids}-nota`}
                  rows={3}
                  maxLength={NOTA_DA_RECUSA_MAX}
                  value={nota}
                  onChange={(e) => setNota(e.target.value)}
                  disabled={algumIndo}
                  aria-describedby={`${ids}-nota-n`}
                />
                <span className="campo-dica" id={`${ids}-nota-n`}>
                  {nota.length} de {NOTA_DA_RECUSA_MAX} letras
                </span>
              </div>
              {erroDaRecusa && (
                <p className="campo-erro" role="alert" ref={erroRef} tabIndex={-1}>
                  {erroDaRecusa}
                </p>
              )}
              <div className="p47-acoes">
                <button className="btn btn--perigo" type="button" data-p51-confirma-recusa onClick={confirmarRecusa} disabled={algumIndo} aria-busy={ocupado === 'recusar' || undefined}>
                  <Icone nome="trash" pequeno />
                  {ocupado === 'recusar' ? 'Recusando…' : 'Recusar e tirar do plano'}
                </button>
                <button
                  className="btn btn--ghost"
                  type="button"
                  onClick={() => {
                    setRecusando(false);
                    setErroDaRecusa(null);
                    requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-p47-g-tirar]')?.focus());
                  }}
                  disabled={algumIndo}
                >
                  Voltar
                </button>
              </div>
            </section>
          )}
        </div>
        <div className="dialogo-acoes">
          {decidir && podeAceitar && aoAceitar && (
            <button className="btn btn--primary" type="button" data-p51-g-aceitar onClick={() => aoAceitar(item.id)} disabled={algumIndo} aria-busy={ocupado === 'aceitar' || undefined}>
              <Icone nome="check" pequeno />
              {ocupado === 'aceitar' ? 'Aceitando…' : 'Aceitar'}
            </button>
          )}
          {decidir && podeDesfazer && aoDesfazerAceite && (
            <button className="btn" type="button" data-p51-g-desfazer-aceite onClick={() => aoDesfazerAceite(item.id)} disabled={algumIndo} aria-busy={ocupado === 'desfazer' || undefined}>
              <Icone nome="undo" pequeno />
              {ocupado === 'desfazer' ? 'Desfazendo…' : 'Desfazer o aceite'}
            </button>
          )}
          {decidir && aoEditar && (
            <button className="btn" type="button" data-p51-g-editar aria-haspopup="dialog" aria-expanded={editando} onClick={() => aoEditar(item.id)} disabled={algumIndo}>
              <Icone nome="pencil" pequeno />
              Editar
            </button>
          )}
          {podeMexer &&
            (tirado ? (
              <button className="btn" type="button" data-p47-g-voltar onClick={() => aoVoltar(item.id)} disabled={algumIndo} aria-busy={ocupado === 'voltar' || undefined}>
                <Icone nome="undo" pequeno />
                {decide ? 'Desfazer a recusa' : 'Voltar ao calendário'}
              </button>
            ) : (
              <>
                <button className="btn" type="button" aria-haspopup="dialog" onClick={() => aoTrocar(item.id)} disabled={algumIndo}>
                  <Icone nome="swap" pequeno />
                  Trocar
                </button>
                {comRecusa ? (
                  <button className="btn btn--ghost" type="button" data-p47-g-tirar aria-expanded={recusando} aria-controls={recusando ? `${ids}-rec` : undefined} onClick={abrirRecusa} disabled={algumIndo}>
                    <Icone nome="trash" pequeno />
                    {decide ? 'Recusar' : 'Tirar'}
                  </button>
                ) : (
                  <button className="btn btn--ghost" type="button" data-p47-g-tirar onClick={() => aoTirar(item.id)}>
                    <Icone nome="trash" pequeno />
                    Tirar
                  </button>
                )}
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
