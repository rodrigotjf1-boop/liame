'use client';

import type { ContentPlan, ContentPlanItem, ContentPlanPiece, ContentPlanReportEntry } from '@liame/contracts';
import { type ComponentProps, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { MarcadoComoIa, SeloDeIa } from '@/components/agenda/marca-de-ia';
import { ddmm } from '@/components/agenda/textos';
import { Icone } from '@/components/ui/icone';
import { useDialogo } from '@/components/ui/use-dialogo';
import { disparar } from '@/lib/disparar';
import { NOVAS_PARA_O_DIA } from './alteracao-do-dia-textos';
import { ComoVaiSair } from './como-vai-sair';
import { corpoDaRecusa, MOTIVOS_DA_RECUSA, motivoDaRecusa, NOME_DO_MOTIVO, NOTA_DA_RECUSA_MAX, seloDaDecisao } from './decisao-textos';
import { CartoesDoCarrossel } from './cartoes-do-carrossel';
import { CriarComIaDoItem } from './criar-com-ia-do-item';
import { FotoDoCelularDoItem } from './foto-do-celular-do-item';
import { IaNaMidiaDoItem } from './ia-na-midia-do-item';
import { ajustadaPeloPlano } from './ia-na-midia-textos';
import { ParadoNaConferencia } from './parado-na-conferencia';
import { paradaNaConferencia } from './pecas-textos';
import { ResultadoDoItem } from './resultado-do-item';
import { VersoesDaAlteracao } from './versoes-da-alteracao';
import { dataEmPalavras, diaCurto, diaLongo, formatoDoItem, midiaEmPalavras, nomeDaMetrica, nomeDaRegra, nomeDoModelo, nomeDoPilar, ondeSai, produtoEmPalavras } from './textos';
import { custoDoItem, fonteDoPorque, fraseDoOriginal, midiaDeIaDoItem, objetivoDoItem, oQueFoiFeito } from './ver-e-analisar';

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
// A marca de IA (PC15, parte 1; L3): com a mídia ajustada pela IA (do item ou do post da peça), o selo no topo e "Marcado
// como IA no Instagram", com a função ligada ou não. "Ver" e "Analisar" (PC15, parte 1; §18.6; só com a função): "Como vai
// sair" (a prévia do post da peça, com o original ao lado quando a IA ajustou a foto), "O que foi feito", "Por que este
// item?" com a fonte, o objetivo do plano com a métrica do item e o custo (só o gravado). "Usar o original" volta à foto
// original pela MESMA edição do "Editar" (a reconferência, e a decisão vira "editado"); sem a original em Fotos, o botão
// fica desligado com o motivo.
// A IA no material (PC15, parte 2; só com a função): "A IA nesta foto" (`IaNaMidiaDoItem`), com o nível do item, o que a IA
// fez, a versão nova ao lado com "Ficar com esta" e "Refazer esta mídia". Na foto que a IA do plano ajustou, "O que foi
// feito" diz que quem conferiu foi o Compliance da imagem.
// Criar do zero com IA (A7, W15d; P52; com as funções `criacao_ia` e `chave_ia`): "Criar a imagem com IA" ou "Criar o
// vídeo com IA" (`CriarComIaDoItem`), no item sem produto, pela chave da empresa, com o preço antes e "Usar esta imagem".
// O produto sem foto (D-PC-88; PC20, parte 2): no item criado no lugar dele, "A foto do produto (opcional)"
// (`FotoDoCelularDoItem`), com o que fotografar, o prazo e "Voltar ao produto" com a foto do celular escolhida em Fotos.
// "Pedir alteração" (PC21, parte 1; P51 v3; só com a função): o botão abre o diálogo por cima da gaveta (pela tela), e só
// aparece sem um pedido em aberto; com ele, "A versão nova ao lado da anterior" (`VersoesDaAlteracao`) e o "Aceitar" some
// até a pessoa ficar com uma das versões (o servidor recusa com `alteracao-esperando`). O dia do item (PC21, parte 2; P51
// v3): a parte "O dia dd/mm" com "Pedir alteração do dia todo" e, com 2 ou mais versões novas prontas no dia, "Ficar com as
// novas (N)".

/** A recusa que a tela faz: devolve nulo quando deu certo, ou a frase do erro (fica na parte da recusa). */
export type Recusar = (id: string, corpo: ReturnType<typeof corpoDaRecusa>) => Promise<string | null>;

/** O que a tela passa para "A IA nesta foto" (o resto vem da gaveta). */
export type IaNaMidiaDaGaveta = Omit<ComponentProps<typeof IaNaMidiaDoItem>, 'item' | 'podeDecidir' | 'podeVerFotos' | 'algumIndo' | 'idBase'>;
/** O que a tela passa para "Criar do zero com IA" (A7, W15d; o resto vem da gaveta). */
export type CriarComIaDaGaveta = Omit<ComponentProps<typeof CriarComIaDoItem>, 'item' | 'podeDecidir' | 'podeVerFotos' | 'algumIndo' | 'idBase'>;
/** O que a tela passa para "A foto do produto" (D-PC-88; PC20, parte 2; o resto vem da gaveta). */
export type FotoDoCelularDaGaveta = Omit<ComponentProps<typeof FotoDoCelularDoItem>, 'item' | 'podeDecidir' | 'podeVerFotos' | 'algumIndo' | 'idBase' | 'hoje' | 'nomeDoProduto' | 'marca'>;
/** O que a tela passa para "A versão nova ao lado da anterior" (PC21; o resto vem da gaveta). */
export type AlteracaoDaGaveta = Pick<ComponentProps<typeof VersoesDaAlteracao>, 'ocupado' | 'erro' | 'aoEscolher'>;

type Props = {
  item: ContentPlanItem;
  /** O objetivo, o custo e a marca valem para "Ver" e "Analisar" (PC15); sem eles, a gaveta mostra o que tem. */
  plano: Pick<ContentPlan, 'status' | 'channels'> & Partial<Pick<ContentPlan, 'objective' | 'ai_cost_usd' | 'brand_id'>>;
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
  /** A ação do item que está indo (`ia`: o nível, "Refazer esta mídia" ou "Ficar com esta"). */
  ocupado?: 'aceitar' | 'desfazer' | 'recusar' | 'voltar' | 'original' | 'ia' | null;
  /** Quem vê as Fotos vê a mídia na prévia ("Como vai sair", PC15). */
  podeVerFotos?: boolean;
  /** "Usar o original" (PC15, parte 1): a tela edita o item com a foto original (`photo_id`), pelo caminho do "Editar". */
  aoUsarOriginal?: (id: string, originalId: string) => void;
  /** A recusa do "Usar o original" (o 422 da reconferência, o 409), na frase para a pessoa. */
  erroDoOriginal?: string | null;
  /** A IA no material (PC15, parte 2): só com a função; sem ela, a gaveta fica como antes. */
  iaNaMidia?: IaNaMidiaDaGaveta | null;
  /** Criar a imagem ou o vídeo do zero com IA (A7, W15d): só com as funções `criacao_ia` e `chave_ia` (o servidor diz). */
  criarComIa?: CriarComIaDaGaveta | null;
  /** "A foto do produto" e "Voltar ao produto" (D-PC-88): no item criado no lugar do produto sem foto. */
  fotoDoCelular?: FotoDoCelularDaGaveta | null;
  /** Abre o diálogo "Pedir alteração" por cima da gaveta (PC21); e se ele está aberto. */
  aoPedirAlteracao?: (id: string) => void;
  alterando?: boolean;
  /** "Ficar com esta" da versão nova do texto ou da ideia (PC21): só com a função. */
  alteracao?: AlteracaoDaGaveta | null;
  /**
   * O dia do item (PC21, parte 2; D-PC-94; só com a função): "Pedir alteração do dia todo" (o diálogo do dia por cima da
   * gaveta), quando o pedido cabe no dia, e "Ficar com as novas (N)", com 2 ou mais versões novas prontas no dia.
   */
  doDia?: DoDiaDaGaveta | null;
};

/** O que a tela passa para a parte "O dia" da gaveta (PC21, parte 2). */
export type DoDiaDaGaveta = {
  podePedir: boolean;
  pedindo: boolean;
  aoPedir: () => void;
  novas: number;
  ficando: boolean;
  erro: string | null;
  aoFicar: () => void;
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
  podeVerFotos = false,
  aoUsarOriginal,
  erroDoOriginal = null,
  iaNaMidia = null,
  criarComIa = null,
  fotoDoCelular = null,
  aoPedirAlteracao,
  alterando = false,
  alteracao = null,
  doDia = null,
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
  // A marca de IA vale com a função ligada ou não; "Ver" e "Analisar", só com ela (PC15, parte 1).
  const midiaDeIa = tirado ? null : midiaDeIaDoItem(item, peca);
  const ia = item.ai_media ?? null;
  const ver = decide && !tirado;
  const custo = ver ? custoDoItem(item, peca, { ai_cost_usd: plano.ai_cost_usd ?? null }) : null;
  const usarOriginal = decidir && !!ia && aoUsarOriginal ? aoUsarOriginal : null;
  const linhas: Array<[string, string]> = [
    ['Dia e hora', `${diaLongo(item.day)}, ${item.time} (horário da loja)`],
    ['Formato', `${f.nome}${item.collaborators?.length ? ` em colaboração` : ''}`],
    ['Pilar', nomeDoPilar(item.pillar)],
    ver && plano.objective ? ['Objetivo', objetivoDoItem(item, { objective: plano.objective })] : ['Objetivo e métrica', nomeDaMetrica(item.metric)],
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
  // Depois do "Usar o original", a mídia deixa de ser de IA e o botão some: o foco volta ao título da gaveta.
  const tinhaIa = useRef(!!ia);
  useEffect(() => {
    if (tinhaIa.current && !ia) titulo.current?.focus();
    tinhaIa.current = !!ia;
  }, [ia]);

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
              {midiaDeIa && (
                <>
                  {' '}
                  <SeloDeIa midia={midiaDeIa} />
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
          {midiaDeIa && <MarcadoComoIa midia={midiaDeIa} carrossel={item.format === 'carrossel'} />}
          {motivoGuardado && (
            <p className="p47-nota" data-p51-g-motivo>
              <Icone nome="info" pequeno />
              <span>
                <b>Motivo da recusa:</b> {motivoGuardado}
              </span>
            </p>
          )}
          {peca && paradaNaConferencia(peca) && <ParadoNaConferencia peca={peca} produto={produto} agora={agora ?? new Date()} idTitulo={`${ids}-conf`} anunciar />}
          {ver && alteracao && item.change && <VersoesDaAlteracao item={item} podeDecidir={decidir} algumIndo={algumIndo} idTitulo={`${ids}-alt`} {...alteracao} />}
          {decidir && doDia && (doDia.podePedir || doDia.novas >= NOVAS_PARA_O_DIA) && (
            <section className="p51-g-sec" aria-labelledby={`${ids}-dia`} data-p51-g-dia>
              <h3 id={`${ids}-dia`}>O dia {ddmm(item.day)}</h3>
              <p className="campo-dica">
                {doDia.novas >= NOVAS_PARA_O_DIA
                  ? `${doDia.novas} posts deste dia têm a versão nova pronta: fique com as novas de uma vez, ou escolha post a post.`
                  : 'Refaz juntos os posts do dia com um pedido só; cada um ganha a versão nova ao lado da anterior e conta 1 pedido nos limites.'}
              </p>
              {doDia.erro && (
                <p className="campo-erro" role="alert">
                  {doDia.erro}
                </p>
              )}
              <div className="p47-acoes">
                {doDia.novas >= NOVAS_PARA_O_DIA && (
                  <button className="btn btn--sm btn--primary" type="button" data-p51-g-ficar-dia onClick={doDia.aoFicar} disabled={algumIndo} aria-busy={doDia.ficando || undefined}>
                    <Icone nome="check" pequeno />
                    {doDia.ficando ? 'Ficando com as novas…' : `Ficar com as novas (${doDia.novas})`}
                  </button>
                )}
                {doDia.podePedir && (
                  <button className="btn btn--sm" type="button" data-p51-g-dia-pedir aria-haspopup="dialog" aria-expanded={doDia.pedindo} onClick={doDia.aoPedir} disabled={algumIndo}>
                    <Icone nome="message" pequeno />
                    Pedir alteração do dia todo
                  </button>
                )}
              </div>
            </section>
          )}
          {resultado && <ResultadoDoItem resultado={resultado.entrada} limite={resultado.limite} agora={resultado.agora} />}
          {ver && <ComoVaiSair item={item} peca={peca} marca={plano.brand_id ?? null} podeVerFotos={podeVerFotos} idTitulo={`${ids}-pv`} />}
          {ver && ia && (
            <section className="p47-g-bloco" aria-labelledby={`${ids}-feito`} data-p51-g-feito>
              <h3 id={`${ids}-feito`}>O que foi feito</h3>
              <ul className="p51-lista">
                {oQueFoiFeito(ia, ajustadaPeloPlano(item)).map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
              <p className="p47-nota" id={`${ids}-original`}>
                <Icone nome={ia.original_id ? 'image' : 'info'} pequeno />
                <span>{fraseDoOriginal(ia)}</span>
              </p>
              {erroDoOriginal && (
                <p className="campo-erro" role="alert">
                  {erroDoOriginal}
                </p>
              )}
            </section>
          )}
          {ver && iaNaMidia && <IaNaMidiaDoItem item={item} podeDecidir={decidir} podeVerFotos={podeVerFotos} algumIndo={algumIndo} idBase={`${ids}-ia`} {...iaNaMidia} />}
          {ver && criarComIa && <CriarComIaDoItem item={item} podeDecidir={decidir} podeVerFotos={podeVerFotos} algumIndo={algumIndo} idBase={`${ids}-criar`} {...criarComIa} />}
          {ver && peca?.cards && peca.cards.length > 0 && <CartoesDoCarrossel cartoes={peca.cards} idTitulo={`${ids}-cart`} />}
          {ver && fotoDoCelular && item.product_waiting && (
            <FotoDoCelularDoItem
              item={item}
              marca={plano.brand_id ?? null}
              hoje={hoje}
              nomeDoProduto={nomesDosProdutos.get(item.product_waiting.product_code) ?? `o produto de código ${item.product_waiting.product_code}`}
              podeDecidir={decidir}
              podeVerFotos={podeVerFotos}
              algumIndo={algumIndo}
              idBase={`${ids}-cel`}
              {...fotoDoCelular}
            />
          )}
          {item.trial_reel && (
            <p className="p47-nota">
              <Icone nome="flask" pequeno />
              <span>Vai primeiro só para quem não segue e fica fora da grade; se for bem, passa a valer para todos.</span>
            </p>
          )}
          {ver ? (
            <p className="p47-porque" data-p51-g-porque>
              <Icone nome="chart" pequeno />
              <span>
                <b>Por que este item?</b> {item.why}
                <span className="p51-fonte">{fonteDoPorque(item, nomesDosProdutos)}</span>
              </span>
            </p>
          ) : (
            <p className="p47-porque">
              <Icone nome="chart" pequeno />
              <span>
                <b>Por quê:</b> {item.why}
              </span>
            </p>
          )}
          <dl className="p47-item-linhas">
            {linhas.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          {custo && (
            <p className="p47-custo" data-p51-g-custo>
              <Icone nome="wallet" pequeno />
              <span>
                <b>Custo:</b> {custo.texto}
              </span>
            </p>
          )}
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
          {decidir && podeAceitar && aoAceitar && !item.change && (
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
          {decidir && aoPedirAlteracao && !item.change && (
            <button className="btn" type="button" data-p51-g-alterar aria-haspopup="dialog" aria-expanded={alterando} onClick={() => aoPedirAlteracao(item.id)} disabled={algumIndo}>
              <Icone nome="sparkles" pequeno />
              Pedir alteração
            </button>
          )}
          {usarOriginal && ia && (
            <button
              className="btn"
              type="button"
              data-p51-g-original
              onClick={() => {
                if (ia.original_id) usarOriginal(item.id, ia.original_id);
              }}
              disabled={algumIndo || !ia.original_id}
              aria-describedby={`${ids}-original`}
              aria-busy={ocupado === 'original' || undefined}
            >
              <Icone nome="undo" pequeno />
              {ocupado === 'original' ? 'Voltando ao original…' : 'Usar o original'}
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
