'use client';

import type { ContentPlanAdjustment, ContentPlanCampaignsResponse, ContentPlanCampaignsSummary, ContentPlanDetailResponse, ContentPlanReportEntry, HighlightChoice } from '@liame/contracts';
import Link from 'next/link';
import { Fragment, type ReactNode, type RefObject } from 'react';
import { ddmm } from '@/components/agenda/textos';
import type { Decisao } from '@/components/aprovacoes/barra-da-decisao';
import { Faixa } from '@/components/ui/faixa';
import { ConfirmaNaLinha } from '@/components/ui/confirma-na-linha';
import { Icone } from '@/components/ui/icone';
import type { Prova } from '@/lib/chave-de-acesso';
import { quandoComHora } from '@/lib/formato';
import { useDetalhes } from '@/lib/modo';
import { enderecoDoAjuste, linhaDoAnterior, mudancas, prazoDoAjuste, semanasEmPalavras } from './ajuste-textos';
import { AprovarEAgendar } from './aprovar-e-agendar';
import { BlocoDaCampanhaDoDestaque } from './campanha-do-destaque';
import { CartaoCampanhasDoPlano } from './campanhas-do-plano';
import { linhaDoPlano } from './campanhas-do-plano-textos';
import { aceitaveis, contaDaDecisao, foraPelaDecisao, itensDecididos, linhaDoQueLeva, podeAceitar, podeDesfazerAceite } from './decisao-textos';
import { ArrobaDaConta } from './arroba-da-conta';
import { andamentoDasContas, oQueOCustoSoma } from './contas-de-referencia-textos';
import { andamentoDaCriacaoDoPlano, CONTINUAR_A_CRIACAO, faixaDoTeto, linhaDaEstimativa } from './criar-com-ia-textos';
import { ItemDoCalendario } from './item-do-calendario';
import { type CargaDasPecas, LotesDoPlano } from './lotes-do-plano';
import { escolhaEmPalavras, linhaDoMixAjustado } from './material-textos';
import { linhaDaMeta } from './meta-textos';
import { OQueOPlanoCobre } from './o-que-o-plano-cobre';
import { PadraoDoNicho } from './padrao-do-nicho';
import {
  avisoDoParado,
  deForaAntes,
  type FotoDoItem,
  fotoDoItem,
  type ItemRecusado,
  LIMITE_DE_AGENDAR,
  paradaNaConferencia,
  paradasDeHoje,
  pecasParaAgendar,
  pecasPorItem,
  tituloDoParado,
} from './pecas-textos';
import {
  canaisEmPalavras,
  contagemDosFormatos,
  custoDeIa,
  destaqueEmPalavras,
  diaCurto,
  diaLongo,
  fotoAProduzir,
  formatoDoItem,
  itemVale,
  mixEmPalavras,
  nomeDoObjetivo,
  periodoEmPalavras,
  produtoEmPalavras,
  resumoDasRegras,
  semanaDoDia,
  semanasDoPlano,
  situacaoDoPlano,
  TROCAS_POR_PLANO,
  tetoEmPalavras,
} from './textos';
import { midiaDeIaDoItem, oQueOPlanoCobre } from './ver-e-analisar';

// O corpo da página do calendário (P47, estados 12, 13, 15 e 17; PC5, parte 4), já com o detalhe do plano: o cabeçalho com
// a situação, as faixas (montando, falhou, recusado, cancelado, encerrado, o calendário que mudou e quem não decide), o
// resumo do plano e do pedido, "O que o sistema conferiu", o calendário semana a semana, "Foto a produzir" e a aprovação
// com um clique (D-PC-22). Quem aprova é quem aprova post (`acoes.aprovar`); quem troca e tira, quem cria post
// (`campanhas.operar`). As ações chegam de fora (a tela faz as chamadas). No calendário aprovado (PC6, parte 2), "As peças,
// semana a semana" com a situação do lote de cada semana e o caminho para as peças, e, em "Foto a produzir", a situação da
// foto pela peça e "Marcar a foto que chegou" para quem cria post. Medir e ajustar (PC8, parte 2; P47, estados 23, 25 e
// 26): o selo do resultado em cada item que já saiu, a faixa "O ajuste da semana espera a sua decisão" com o caminho para a
// página do ajuste (sem ele, a linha do último ajuste) e a faixa do fim do plano, que o detalhe do plano traz pronta (a
// mesma regra da Atenção), com "Planejar as próximas semanas" para quem cria post. A aprovação única (PC13; P51; só com a
// função `criacao_ia`): "Aprovar e agendar N itens" com a chave de acesso ou o código do app, a faixa do que foi agendado,
// a faixa do item de hoje que parou na conferência antes de publicar e a etiqueta no item. A decisão de cada item (PC14,
// parte 2; P51; também só com a função): "Aceitar todos (N)" no cabeçalho com a faixa do "Desfazer", o selo e os botões da
// decisão em cada item, e o "Aprovar e agendar" que leva só os aceitos e os editados. O pedido do dia (PC21, parte 2; P51
// v3; só com a função): "Pedir alteração do dia" no cabeçalho de cada dia em que ele cabe, e a faixa "As versões novas de
// dd/mm chegaram" com "Ficar com as novas (N)" em cada dia com 2 ou mais prontas (o calendário da tela só tem a semana: o
// botão de ícone do mês, do protótipo, não se aplica).

export type AcaoDoCalendario = 'aprovar' | 'recusar' | 'cancelar';

type Props = {
  d: ContentPlanDetailResponse;
  hoje: string;
  agora: Date;
  podeOperar: boolean;
  podeAprovar: boolean;
  nomesDosProdutos: ReadonlyMap<string, string>;
  semana: number;
  titulo?: RefObject<HTMLHeadingElement | null>;
  /** A ação de um item que está indo ("tirar:<id>", "voltar:<id>"), ou a do plano. */
  ocupado: string | null;
  /** O calendário mudou depois de aberto (409 `plano-mudou`): a faixa pede para conferir de novo. */
  mudou: boolean;
  /** A recusa da aprovação, da recusa ou do cancelamento. */
  erroDoPlano: string | null;
  confirmando: 'recusar' | 'cancelar' | null;
  aberto: string | null;
  trocando: string | null;
  aoSemana: (n: number) => void;
  aoAbrir: (id: string) => void;
  aoTrocar: (id: string) => void;
  aoTirar: (id: string) => void;
  aoVoltar: (id: string) => void;
  aoAprovar: () => void;
  aoPerguntar: (a: 'recusar' | 'cancelar') => void;
  aoConfirmar: (a: 'recusar' | 'cancelar') => void;
  aoDesistir: () => void;
  /** As peças do plano aprovado (PC6, parte 2); nulo antes da aprovação (o cartão dos lotes não aparece). */
  pecas?: CargaDasPecas | null;
  aoTentarPecas?: () => void;
  /** A gaveta "Marcar a foto que chegou" do item está aberta. */
  marcandoFoto?: string | null;
  aoMarcarFoto?: (itemId: string) => void;
  /** Quem vê Fotos: a "Foto a produzir" que falta leva ao pedido em Fotos › A produzir (PC3, parte 2; D-PC-39). */
  podeVerFotos?: boolean;
  /** O resultado de cada item que já saiu (o relatório da semana, PC8, parte 2), pelo id do item. */
  resultados?: ReadonlyMap<string, ContentPlanReportEntry> | null;
  /** Os ajustes do plano (PC8, parte 2): o que espera a decisão e o mais novo; nulo sem a leitura. */
  ajustes?: { espera: ContentPlanAdjustment | null; ultimo: ContentPlanAdjustment | null } | null;
  /** A gaveta "Planejar conteúdo" está aberta pela faixa do fim do plano. */
  planejando?: boolean;
  aoPlanejarProximo?: () => void;
  /** O cartão "Sugestões de campanha" (PC9, parte 2; P50, D-PC-52), logo depois do resumo do plano aprovado. */
  sugestoes?: ReactNode;
  /**
   * A campanha do destaque e as campanhas do plano (PC9, parte 3; P50): a linha "Campanhas do plano" no resumo, o cartão
   * "As campanhas do plano" e o item da campanha no calendário. Nulo sem a leitura (o resto segue).
   */
  campanhas?: ContentPlanCampaignsResponse | null;
  /** Abre a gaveta "Como o melhor post foi escolhido" de uma escolha; e se ela está aberta. */
  aoComoFoiEscolhido?: (e: HighlightChoice) => void;
  comoAberto?: boolean;
  /**
   * A aprovação única (PC13; P51; função `criacao_ia`): as peças vêm com o calendário proposto, e "Aprovar e agendar N
   * itens" aprova e agenda as prontas de uma vez. Sem ela, a página segue como antes (o lote de cada semana).
   */
  aprovacaoUnica?: boolean;
  /** A faixa depois do "Aprovar e agendar": o que foi agendado e o que ficou de fora. */
  agendou?: { titulo: string; texto: string } | null;
  /** Os itens recusados na última tentativa do "Aprovar e agendar", com o motivo. */
  recusados?: readonly ItemRecusado[];
  temApp?: boolean;
  temChave?: boolean;
  campoCodigo?: RefObject<HTMLInputElement | null>;
  aoAgendar?: (prova: Prova) => Promise<Decisao>;
  /**
   * A decisão de cada item (PC14, parte 2; P51; com a função `criacao_ia`, que o detalhe traz em `creation_ai`): aceitar e
   * desfazer o aceite na linha do item e "Aceitar todos (N)" no cabeçalho. Sem a função, nada disso aparece.
   */
  aoAceitar?: (id: string) => void;
  aoDesfazerAceite?: (id: string) => void;
  aoAceitarTodos?: () => void;
  /** A faixa do "Aceitar todos", com o "Desfazer" que manda os ids que o servidor devolveu. */
  desfazerAceites?: { titulo: string; texto: string; aoDesfazer: () => void } | null;
  /**
   * O teto do custo (D-PC-79): "Continuar, até mais US$ 0,30" na faixa "A criação parou em 120% da estimativa". Nulo para quem
   * não decide (a faixa aparece sem o botão).
   */
  teto?: { continuando: boolean; erro: string | null; aoContinuar: () => void } | null;
  /**
   * "Pedir alteração do dia" (PC21, parte 2; D-PC-94; só com a função): os dias em que o pedido cabe (o botão no cabeçalho
   * do dia) e o dia com o diálogo aberto. Nulo para quem não decide.
   */
  pedidoDoDia?: { dias: ReadonlySet<string>; aberto: string | null; aoAbrir: (dia: string) => void } | null;
  /** "Ficar com as novas (N)": os dias com 2 ou mais versões novas prontas (uma faixa por dia), o que está indo e a recusa. */
  novasDoDia?: { dias: ReadonlyArray<{ dia: string; n: number }>; ficando: string | null; erro: { dia: string; texto: string } | null; aoFicar: (dia: string) => void } | null;
};

export function CalendarioConteudo(props: Props) {
  const { d, hoje, agora, podeOperar, podeAprovar, nomesDosProdutos, semana, titulo, ocupado, mudou, erroDoPlano, confirmando, aberto, trocando } = props;
  const p = d.plan;
  const proposto = p.status === 'proposto';
  const podeMexer = podeOperar && proposto;
  const valem = d.items.filter(itemVale);
  const tirados = d.items.length - valem.length;
  const situacao = situacaoDoPlano(p.status, podeAprovar);
  const semanas = semanasDoPlano(p);
  const daSemana = d.items.filter((i) => semanaDoDia(p, i.day) === semana);
  const dias = [...new Set(daSemana.map((i) => i.day))].sort();
  const produzir = valem.filter((i) => i.photo_to_produce);
  const custo = custoDeIa(p.ai_cost_usd);
  const podeCancelar = podeOperar && (p.status === 'montando' || proposto);
  const pecas = props.pecas ?? null;
  const pecaDoItem = pecas?.tipo === 'ok' ? pecasPorItem(pecas.r.weeks) : null;
  // A campanha do destaque (PC9, parte 3): os itens do destaque levam a etiqueta, e a semana que começa na segunda de uma
  // escolha (a feita ou a próxima) mostra o item da campanha antes dos dias.
  const campanhas = props.campanhas ?? null;
  const destaque = campanhas?.highlight ?? null;
  const itensDoDestaque = new Set(destaque?.item_ids ?? []);
  // A semana do plano de um dia, como a tela divide (de 7 em 7 dias desde o primeiro); antes do plano, a 1ª.
  const semanaDe = (dia: string): number => semanas.find((s) => s.de <= dia && dia <= s.ate)?.n ?? (dia < p.from ? 1 : semanas.length);
  const segundasDoDestaque = destaque ? [...destaque.choices.map((c) => c.week_start), ...(destaque.next_choice ? [destaque.next_choice] : [])] : [];
  const segundaDoBloco = segundasDoDestaque.find((s) => semanaDe(s) === semana && s <= p.to) ?? null;
  // A foto que chegou só se marca no calendário aprovado (o servidor recusa fora dele, `plano-nao-aprovado`).
  const podeMarcarFoto = podeOperar && p.status === 'aprovado' && !!props.aoMarcarFoto;
  // A aprovação única (PC13): só com as peças lidas; o servidor decide o que entra e recusa o resto, item por item.
  const unica = !!props.aprovacaoUnica;
  const semanasDasPecas = pecas?.tipo === 'ok' ? pecas.r.weeks : null;
  const mostraAgendar = unica && podeAprovar && (proposto || p.status === 'aprovado') && !!semanasDasPecas && !!props.aoAgendar && !!props.campoCodigo;
  const parados = unica && semanasDasPecas ? paradasDeHoje(semanasDasPecas, hoje) : [];
  const itemPorId = new Map(d.items.map((i) => [i.id, i]));
  // A decisão de cada item (PC14, parte 2): só com a função ligada para a marca. Aceitar e editar valem no calendário
  // proposto e no aprovado (o servidor recusa fora deles, `plano-nao-editavel`); tirar e voltar, só no proposto.
  const decide = unica && d.creation_ai === true;
  const podeDecidir = decide && podeOperar && (proposto || p.status === 'aprovado');
  const quantosAceitar = podeDecidir ? aceitaveis(d.items, pecaDoItem).length : 0;
  const decididos = decide ? itensDecididos(d.items) : null;
  const levadas = semanasDasPecas ? pecasParaAgendar(semanasDasPecas, decididos).slice(0, LIMITE_DE_AGENDAR) : [];
  const decisaoDoAgendar = decide && semanasDasPecas ? { leva: linhaDoQueLeva(contaDaDecisao(levadas, d.items)), fora: foraPelaDecisao(contaDaDecisao(pecasParaAgendar(semanasDasPecas), d.items)) } : null;
  // Os que vão no "Aprovar e agendar" e saem marcados como IA no Instagram (PC15, parte 1).
  const comIaNoAgendar = levadas.filter((x) => midiaDeIaDoItem(itemPorId.get(x.item_id) ?? { ai_media: null }, x) !== null).length;

  const faixas: ReactNode[] = [];
  if (props.agendou) {
    faixas.push(<Faixa key="agendou" tipo="acao" icone={<Icone nome="check-circle" />} titulo={props.agendou.titulo} texto={props.agendou.texto} />);
  }
  if (decide && props.desfazerAceites) {
    const x = props.desfazerAceites;
    faixas.push(
      <Faixa
        key="aceitou-todos"
        tipo="acao"
        icone={<Icone nome="check-circle" />}
        titulo={x.titulo}
        texto={x.texto}
        acao={
          <button className="btn btn--sm" type="button" data-p51-desfazer-todos onClick={x.aoDesfazer} disabled={ocupado !== null} aria-busy={ocupado === 'desfazer-todos' || undefined}>
            <Icone nome="undo" pequeno />
            {ocupado === 'desfazer-todos' ? 'Desfazendo…' : 'Desfazer'}
          </button>
        }
      />,
    );
  }
  for (const pc of parados) {
    const it = itemPorId.get(pc.item_id);
    faixas.push(
      <Faixa
        key={`parado-${pc.item_id}`}
        tipo="perigo"
        icone={<Icone nome="alert-circle" />}
        titulo={tituloDoParado(pc, it, hoje)}
        texto={avisoDoParado(pc, it ? produtoEmPalavras(it.product_code, nomesDosProdutos) : null)}
        acao={
          it ? (
            <button className="btn btn--sm" type="button" aria-haspopup="dialog" aria-expanded={aberto === it.id} data-p51-ver-parado={it.id} onClick={() => props.aoAbrir(it.id)}>
              Ver o item
              <span className="sr-only">
                {' '}
                de {diaCurto(it.day)}, {it.time}
              </span>
            </button>
          ) : undefined
        }
      />,
    );
  }
  // As versões novas do dia (PC21, parte 2): uma faixa por dia com 2 ou mais prontas; a escolha post a post continua na gaveta.
  for (const x of props.novasDoDia?.dias ?? []) {
    const nv = props.novasDoDia!;
    const erro = nv.erro?.dia === x.dia ? nv.erro.texto : null;
    faixas.push(
      <Faixa
        key={`novas-${x.dia}`}
        tipo={erro ? 'perigo' : 'atencao'}
        icone={<Icone nome="swap" />}
        titulo={`As versões novas de ${ddmm(x.dia)} chegaram`}
        texto={erro ?? `${x.n} posts do dia têm a versão nova pronta. Compare cada um na gaveta dele, ou fique com as novas de uma vez.`}
        acao={
          <button
            className="btn btn--sm btn--primary"
            type="button"
            data-p51-ficar-dia={x.dia}
            onClick={() => nv.aoFicar(x.dia)}
            disabled={ocupado !== null}
            aria-busy={nv.ficando === x.dia || undefined}
          >
            <Icone nome="check" pequeno />
            {nv.ficando === x.dia ? 'Ficando com as novas…' : `Ficar com as novas (${x.n})`}
          </button>
        }
      />,
    );
  }
  if (mudou) {
    faixas.push(
      <Faixa key="mudou" tipo="atencao" icone={<Icone nome="alert" />} titulo="O calendário mudou desde que você abriu" texto="Alguém tirou, voltou ou trocou um item. A página já mostra o calendário de agora: confira de novo e aprove." />,
    );
  }
  if (p.status === 'montando') {
    faixas.push(
      <Faixa
        key="montando"
        tipo="acao"
        icone={<span className="girando" />}
        titulo="O Estrategista está montando o calendário"
        texto={`${nomeDoObjetivo(p.objective)}, ${periodoEmPalavras(p)}. Leva alguns minutos. Esta página lê de novo sozinha; você também pode sair e voltar depois.${p.reference_accounts?.length ? ` ${andamentoDasContas(p.reference_accounts, d.niche)}` : ''}`}
      />,
    );
  } else if (p.status === 'falhou') {
    faixas.push(
      <Faixa
        key="falhou"
        tipo="perigo"
        icone={<Icone nome="alert-circle" />}
        titulo="Não deu para montar o plano"
        texto={`${p.error ?? 'O Estrategista não conseguiu montar o calendário.'} Nada foi publicado nem marcado.${podeOperar ? ' Peça de novo na Agenda.' : ''}`}
        acao={
          podeOperar ? (
            <Link className="btn btn--sm" href="/agenda">
              Ir para a Agenda
            </Link>
          ) : undefined
        }
      />,
    );
  } else if (p.status === 'recusado' || p.status === 'cancelado' || p.status === 'encerrado') {
    const titulos: Record<string, string> = { recusado: 'O calendário foi recusado', cancelado: 'O plano foi cancelado', encerrado: 'O plano terminou' };
    faixas.push(
      <Faixa
        key="fim"
        icone={<Icone nome="info" />}
        titulo={titulos[p.status]!}
        texto={p.status === 'encerrado' ? 'O período do plano passou. O calendário fica aqui para consulta.' : `Nada deste calendário vai ao ar.${podeOperar ? ' Peça outro plano na Agenda quando quiser.' : ''}`}
      />,
    );
  }
  if (proposto && !podeAprovar) {
    faixas.push(
      <Faixa
        key="quem"
        tipo="acao"
        icone={<Icone nome="eye" />}
        titulo={podeOperar ? 'Você troca e tira itens, mas não aprova' : 'Você vê o plano, mas não muda nem aprova'}
        texto={podeOperar ? 'Quem aprova os posts aprova o calendário.' : 'Trocar e tirar itens é de quem cria os posts; aprovar é de quem aprova os posts.'}
      />,
    );
  }
  // O ajuste da semana que espera a decisão (P47, estado 25): quem aprova post decide; quem só vê lê quem decide (V128).
  const espera = p.status === 'aprovado' ? (props.ajustes?.espera ?? null) : null;
  if (espera) {
    const onde = semanasEmPalavras(p, espera.weeks);
    faixas.push(
      <Faixa
        key="ajuste"
        tipo="acao"
        icone={<Icone nome="swap" />}
        titulo={podeAprovar ? 'O ajuste da semana espera a sua decisão' : 'O ajuste da semana espera a decisão de quem aprova os posts'}
        texto={`${mudancas(espera.changes.length)}${onde ? ` ${onde.startsWith('semanas') ? 'nas' : 'na'} ${onde}` : ''}, pelas regras do "o que mudar". Sem resposta até ${prazoDoAjuste(espera, agora)}, o plano segue como está.`}
        acao={
          <Link className={`btn btn--sm${podeAprovar ? ' btn--primary' : ''}`} href={enderecoDoAjuste(p.id)} data-p47-ver-ajuste>
            Ver o ajuste
          </Link>
        }
      />,
    );
  }
  // O plano acabando sem o próximo (P47, estado 26): o detalhe do plano traz o aviso pronto, com a regra do servidor.
  const fim = p.status === 'aprovado' ? (d.end_notice ?? null) : null;
  if (fim) {
    faixas.push(
      <Faixa
        key="fim-do-plano"
        tipo="atencao"
        icone={<Icone nome="calendar" />}
        titulo={fim.title}
        texto={podeOperar ? fim.detail : `As peças de cada semana ficam prontas até 5 dias antes. Para a semana de ${ddmm(fim.next_day)} ter peças a tempo, quem cria os posts pede o próximo plano.`}
        acao={
          podeOperar && props.aoPlanejarProximo ? (
            <button className="btn btn--sm btn--primary" type="button" aria-haspopup="dialog" aria-expanded={!!props.planejando} data-p47-planejar-proximo onClick={props.aoPlanejarProximo}>
              <Icone nome="calendar" pequeno />
              Planejar as próximas semanas
            </button>
          ) : undefined
        }
      />,
    );
  }
  // Sem ajuste esperando, a linha do último (o caminho para a página e os anteriores).
  const ultimo = !espera && (p.status === 'aprovado' || p.status === 'encerrado') ? (props.ajustes?.ultimo ?? null) : null;
  const linhaDoUltimo = ultimo ? linhaDoAnterior(ultimo, agora) : null;

  return (
    <>
      <div className="p47-cab">
        <div>
          <h1 id="h-plano" ref={titulo} tabIndex={-1}>
            Calendário de conteúdo
          </h1>
          <p>
            Pedido por {p.requested_by ?? 'alguém da equipe'}, {quandoComHora(p.created_at, agora)}.
            {p.approved_at ? ` Aprovado ${quandoComHora(p.approved_at, agora)}.` : ''}
            {proposto ? ' Aprovar não publica nada: cada peça só sai depois de aprovada.' : ''}
          </p>
        </div>
        <div className="p47-acoes">
          <span className={`st ${situacao.classe}`}>
            <span className="dot" />
            {situacao.rotulo}
          </span>
          {quantosAceitar > 0 && props.aoAceitarTodos && (
            <button className="btn btn--sm" type="button" data-p51-aceitar-todos onClick={props.aoAceitarTodos} disabled={ocupado !== null} aria-busy={ocupado === 'aceitar-todos' || undefined}>
              <Icone nome="check" pequeno />
              {ocupado === 'aceitar-todos' ? 'Aceitando…' : `Aceitar todos (${quantosAceitar})`}
            </button>
          )}
          {podeCancelar &&
            (confirmando === 'cancelar' ? (
              <ConfirmaNaLinha
                texto="Cancelar o plano? Nada foi publicado."
                rotulo="Cancelar o plano"
                rotuloOcupado="Cancelando…"
                voltar="Manter"
                ocupado={ocupado === 'cancelar'}
                aoConfirmar={() => props.aoConfirmar('cancelar')}
                aoCancelar={props.aoDesistir}
              />
            ) : (
              <button className="btn btn--sm btn--ghost" type="button" data-p47-cancelar onClick={() => props.aoPerguntar('cancelar')} disabled={ocupado !== null}>
                Cancelar o plano
              </button>
            ))}
        </div>
      </div>
      <div className="p47">
        {faixas}
        {linhaDoUltimo && (
          <p className="p47-nota">
            <Icone nome="swap" pequeno />
            <span>
              {linhaDoUltimo.titulo}. {linhaDoUltimo.texto}{' '}
              <Link href={enderecoDoAjuste(p.id)} data-p47-ver-ajuste>
                Ver os ajustes
              </Link>
            </span>
          </p>
        )}
        <ResumoDoPlano
          d={d}
          agora={agora}
          valem={valem.length}
          contagem={contagemDosFormatos(valem)}
          produzir={produzir.length}
          custo={custo}
          campanhas={campanhas?.campaigns ?? null}
          teto={props.teto ?? null}
        />
        {campanhas && (campanhas.campaigns.count > 0 || hoje >= p.from) && <CartaoCampanhasDoPlano s={campanhas.campaigns} fuso={campanhas.timezone} de={p.from} />}
        {props.sugestoes}
        {pecas && <LotesDoPlano plano={p} carga={pecas} podeAprovar={podeAprovar} agora={agora} aoTentar={props.aoTentarPecas ?? (() => {})} aprovacaoUnica={unica} />}
        {/* "O que o plano cobre" (PC15, parte 1): com a função, contado pelo código a partir dos itens. */}
        {decide && valem.length > 0 && <OQueOPlanoCobre c={oQueOPlanoCobre(d.items, pecaDoItem, p, nomesDosProdutos)} plano={d.forms_and_direction === true ? p : null} />}
        {d.items.length > 0 && <RegrasConferidas d={d} />}
        {d.items.length > 0 && (
          <section className="card p47-card" aria-labelledby="p47-cal-t">
            <div className="p47-card-cab">
              <div>
                <h2 id="p47-cal-t">
                  <Icone nome="calendar" />O calendário, semana a semana
                </h2>
                <p className="card-sub">
                  Cada item com a mídia, a ideia, a chamada e o porquê.{podeMexer ? ' Troque ou tire o que quiser antes de aprovar.' : ''}
                </p>
              </div>
            </div>
            {semanas.length > 1 && (
              <div className="p47-semanas">
                <div className="seg" role="group" aria-label="Semana do plano">
                  {semanas.map((s) => (
                    <button key={s.n} type="button" aria-pressed={semana === s.n} onClick={() => props.aoSemana(s.n)}>
                      Semana {s.n} · {ddmm(s.de)} a {ddmm(s.ate)}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {destaque && segundaDoBloco && campanhas && (
              <div className="p47-dias">
                <BlocoDaCampanhaDoDestaque
                  h={destaque}
                  segunda={segundaDoBloco}
                  semanaDe={semanaDe}
                  fuso={campanhas.timezone}
                  aoVerSugestao={() => document.getElementById('p50-sug-t')?.scrollIntoView({ block: 'start' })}
                  aoComo={(e) => props.aoComoFoiEscolhido?.(e)}
                  comoAberto={!!props.comoAberto}
                />
              </div>
            )}
            {dias.length ? (
              <div className="p47-dias">
                {dias.map((dia) => (
                  <div key={dia} className="p47-dia">
                    <div className="p47-dia-cab">
                      <h3>{diaLongo(dia)}</h3>
                      {props.pedidoDoDia?.dias.has(dia) && (
                        <div className="p47-acoes p51-dia-acoes">
                          <button
                            className="btn btn--sm"
                            type="button"
                            data-p51-dia={dia}
                            aria-haspopup="dialog"
                            aria-expanded={props.pedidoDoDia.aberto === dia}
                            aria-label={`Pedir alteração do dia ${ddmm(dia)}`}
                            onClick={() => props.pedidoDoDia!.aoAbrir(dia)}
                            disabled={ocupado !== null}
                          >
                            <Icone nome="message" pequeno />
                            Pedir alteração do dia
                          </button>
                        </div>
                      )}
                    </div>
                    <ul className="p47-itens" aria-label={`Itens de ${diaLongo(dia)}`}>
                      {daSemana
                        .filter((i) => i.day === dia)
                        .map((i) => (
                          <ItemDoCalendario
                            key={i.id}
                            item={i}
                            plano={p}
                            hoje={hoje}
                            nomesDosProdutos={nomesDosProdutos}
                            podeMexer={podeMexer}
                            ocupado={ocupadoDoItem(ocupado, i.id)}
                            aberto={aberto === i.id}
                            trocando={trocando === i.id}
                            aoAbrir={props.aoAbrir}
                            aoTrocar={props.aoTrocar}
                            aoTirar={props.aoTirar}
                            aoVoltar={props.aoVoltar}
                            resultado={props.resultados?.get(i.id) ?? null}
                            destaque={itensDoDestaque.has(i.id)}
                            parado={unica && !!pecaDoItem?.get(i.id) && paradaNaConferencia(pecaDoItem.get(i.id)!)}
                            midiaDeIa={midiaDeIaDoItem(i, pecaDoItem?.get(i.id))}
                            {...(decide
                              ? {
                                  decide: true,
                                  podeAceitar: podeDecidir && podeAceitar(i, pecaDoItem?.get(i.id)),
                                  podeDesfazer: podeDecidir && podeDesfazerAceite(i, pecaDoItem?.get(i.id)),
                                  ...(props.aoAceitar ? { aoAceitar: props.aoAceitar } : {}),
                                  ...(props.aoDesfazerAceite ? { aoDesfazerAceite: props.aoDesfazerAceite } : {}),
                                }
                              : {})}
                          />
                        ))}
                    </ul>
                  </div>
                ))}
              </div>
            ) : (
              <p className="lite-frase">Nenhum item nesta semana.</p>
            )}
          </section>
        )}
        {produzir.length > 0 && (
          <section className="card p47-card" aria-labelledby="p47-prod-t">
            <div className="p47-card-cab">
              <div>
                <h2 id="p47-prod-t">
                  <Icone nome="camera" />
                  Foto a produzir{' '}
                  <span className="st st--aguardando">
                    {produzir.length} {produzir.length === 1 ? 'item' : 'itens'}
                  </span>
                </h2>
                <p className="card-sub">
                  O que o plano precisa e Fotos ainda não tem. Nada é gerado por IA: a foto é da loja (R5).
                  {podeMarcarFoto ? ' Quando ela chegar em Fotos, marque aqui: a peça entra no lote sozinha.' : ''}
                </p>
              </div>
            </div>
            <ul className="p47-produzir">
              {produzir.map((i) => {
                const f = fotoAProduzir(i.photo_to_produce!, hoje);
                const peca = pecaDoItem?.get(i.id);
                const foto: FotoDoItem | null = peca ? fotoDoItem(peca) : null;
                const marcar = podeMarcarFoto && foto?.estado === 'falta';
                return (
                  <li key={i.id} className="p47-prod">
                    <span className="p47-mini p47-mini--produzir" aria-hidden="true">
                      <Icone nome="camera" />
                      <span>A produzir</span>
                    </span>
                    <div className="p47-prod-txt">
                      <b>{f.oQue}</b>
                      <span>
                        {f.tipo === 'vídeo' ? 'Vídeo' : 'Foto'} para {formatoDoItem(i).nome} de {diaCurto(i.day)}, {i.time}: {i.idea}
                      </span>
                      {foto && foto.estado !== 'falta' ? (
                        <span>{foto.texto}</span>
                      ) : (
                        <span>
                          Prazo: <b>{foto?.estado === 'falta' && foto.prazo ? foto.prazo : f.prazo}</b>
                          {!foto && f.venceu ? ' (já passou)' : ''}
                        </span>
                      )}
                      {/* O pedido em Fotos › A produzir (PC3, parte 2; D-PC-39): lá se envia a foto ou se escolhe uma de Fotos. */}
                      {p.status === 'aprovado' && props.podeVerFotos && (!foto || foto.estado === 'falta') && (
                        <span>
                          <Link className="p47-link" href={`/fotos?marca=${p.brand_id}&aba=produzir&pedido=${i.id}`} data-p47-a-produzir={i.id}>
                            Ver em Fotos › A produzir
                            <span className="sr-only"> ({f.oQue})</span>
                          </Link>
                        </span>
                      )}
                    </div>
                    {(podeMexer || foto?.estado === 'chegou' || foto?.estado === 'falta') && (
                      <div className="p47-prod-acoes">
                        {foto?.estado === 'chegou' && (
                          <span className="st st--concluido" tabIndex={-1} data-p47-chegou={i.id}>
                            <span className="dot" />
                            Chegou
                          </span>
                        )}
                        {foto?.estado === 'falta' && (
                          <span className="st st--aguardando">
                            <span className="dot" />
                            Falta
                          </span>
                        )}
                        {marcar && (
                          <button
                            className="btn btn--sm"
                            type="button"
                            data-p47-foto={i.id}
                            aria-haspopup="dialog"
                            aria-expanded={props.marcandoFoto === i.id}
                            onClick={() => props.aoMarcarFoto?.(i.id)}
                          >
                            <Icone nome="camera" pequeno />
                            {f.tipo === 'vídeo' ? 'Marcar o vídeo que chegou' : 'Marcar a foto que chegou'}
                            <span className="sr-only">
                              {' '}
                              para o item de {diaCurto(i.day)}, {i.time}
                            </span>
                          </button>
                        )}
                        {podeMexer && (
                          <button className="btn btn--sm" type="button" aria-haspopup="dialog" aria-expanded={trocando === i.id} onClick={() => props.aoTrocar(i.id)} disabled={ocupado !== null}>
                            <Icone nome="swap" pequeno />
                            Trocar
                            <span className="sr-only"> o item de {diaCurto(i.day)}, {i.time}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {mostraAgendar && semanasDasPecas && props.aoAgendar && props.campoCodigo && (
          <AprovarEAgendar
            prontos={levadas.length}
            fora={deForaAntes(semanasDasPecas, agora)}
            decisao={decisaoDoAgendar}
            comIa={comIaNoAgendar}
            recusados={props.recusados ?? []}
            temApp={!!props.temApp}
            temChave={!!props.temChave}
            campoCodigo={props.campoCodigo}
            aoAprovar={props.aoAgendar}
          />
        )}
        {proposto && podeAprovar && (
          <section className="p47-aprovar" aria-labelledby="p47-apr-t">
            <h3 id="p47-apr-t">Aprovar o calendário</h3>
            <p>
              {valem.length} {valem.length === 1 ? 'item' : 'itens'}
              {tirados ? ` (${tirados} ${tirados === 1 ? 'tirado' : 'tirados'})` : ''}. Aprovar não publica nada nem gasta verba: aprova o que está nesta página. Cada peça só sai depois de aprovada.
              {mostraAgendar ? ' Para aprovar também as peças prontas e agendá-las de uma vez, use "Aprovar e agendar", logo acima.' : ''}
            </p>
            <div className="p47-acoes">
              <button className="btn btn--primary" type="button" data-p47-aprovar onClick={props.aoAprovar} disabled={ocupado !== null || valem.length === 0} aria-busy={ocupado === 'aprovar' || undefined} aria-describedby={valem.length === 0 ? 'p47-apr-vazio' : undefined}>
                <Icone nome="check" />
                {ocupado === 'aprovar' ? 'Aprovando…' : 'Aprovar o calendário'}
              </button>
              {confirmando === 'recusar' ? (
                <ConfirmaNaLinha
                  texto="Recusar este calendário? Outro plano pode ser pedido depois."
                  rotulo="Recusar"
                  rotuloOcupado="Recusando…"
                  voltar="Manter"
                  ocupado={ocupado === 'recusar'}
                  aoConfirmar={() => props.aoConfirmar('recusar')}
                  aoCancelar={props.aoDesistir}
                />
              ) : (
                <button className="btn" type="button" data-p47-recusar onClick={() => props.aoPerguntar('recusar')} disabled={ocupado !== null}>
                  Recusar o calendário
                </button>
              )}
            </div>
            {valem.length === 0 && (
              <p className="campo-dica" id="p47-apr-vazio">
                Todos os itens foram tirados. Volte algum ao calendário ou recuse e peça outro plano.
              </p>
            )}
            {erroDoPlano && (
              <p className="campo-erro" role="alert">
                {erroDoPlano}
              </p>
            )}
          </section>
        )}
        {!(proposto && podeAprovar) && erroDoPlano && (
          <p className="campo-erro" role="alert">
            {erroDoPlano}
          </p>
        )}
      </div>
    </>
  );
}

/** A ação do item que está indo ("tirar:<id>", "aceitar:<id>"…), para o botão dele ficar ocupado. */
function ocupadoDoItem(ocupado: string | null, id: string): 'tirar' | 'voltar' | 'aceitar' | 'desfazer' | null {
  if (!ocupado?.endsWith(`:${id}`)) return null;
  const acao = ocupado.slice(0, -(id.length + 1));
  return acao === 'tirar' || acao === 'voltar' || acao === 'aceitar' || acao === 'desfazer' ? acao : null;
}

/** O resumo do plano: os números, o que o Estrategista propõe e, em "Ver detalhes" no Lite, o pedido inteiro. */
function ResumoDoPlano({
  d,
  agora,
  valem,
  contagem,
  produzir,
  custo,
  campanhas,
  teto,
}: {
  d: ContentPlanDetailResponse;
  agora: Date;
  valem: number;
  contagem: string;
  produzir: number;
  custo: string | null;
  /** As campanhas do plano (PC9, parte 3; D-PC-64): a linha "Campanhas do plano"; nulas sem a leitura. */
  campanhas: ContentPlanCampaignsSummary | null;
  /** O "Continuar" do teto do custo (D-PC-79); nulo para quem não decide. */
  teto: { continuando: boolean; erro: string | null; aoContinuar: () => void } | null;
}) {
  const { pro, aberto, mostraPro, alternar } = useDetalhes();
  const p = d.plan;
  // O teto do custo (D-PC-79): a estimativa ao lado do custo, e a faixa quando a criação parou nele.
  const parou = faixaDoTeto(p, d.items);
  const estimativa = linhaDaEstimativa(p);
  const linhaDasCampanhas = campanhas ? linhaDoPlano(campanhas) : null;
  // A meta (D-PC-15; P47): o alvo, a média de antes e, no aprovado e no encerrado, o realizado que o servidor contou (V74).
  const meta = p.goal ? linhaDaMeta(p.goal, d.goal_progress) : null;
  const destaque = destaqueEmPalavras(p.highlight);
  const pedido: Array<[string, ReactNode]> = [
    ['Período', periodoEmPalavras(p)],
    ['Objetivo', nomeDoObjetivo(p.objective)],
    ['Destaque', destaque ?? 'nenhum'],
    ['Onde sai', canaisEmPalavras(p.channels)],
    ['Quantos de cada formato', mixEmPalavras(p.mix)],
    ['Teto por dia', tetoEmPalavras(p.daily_cap)],
    ['O material que falta', escolhaEmPalavras(p.material_choice)],
    // Cada @ com a quebra depois de "." e "_" (o @ de 30 letras não parte no meio de uma palavra na coluna estreita).
    ...(p.reference_accounts?.length
      ? [
          [
            'Contas de referência',
            p.reference_accounts.map((c, i) => (
              <Fragment key={c}>
                {i > 0 && ', '}
                <ArrobaDaConta conta={c} />
              </Fragment>
            )),
          ] as [string, ReactNode],
        ]
      : []),
  ];
  // "O que o plano cobre" (P51; PC12, parte 2): o "de → para" do mix ajustado ao material.
  const mixAjustado = linhaDoMixAjustado(p.mix_changes);
  const criando = andamentoDaCriacaoDoPlano(d.items);
  return (
    <section className="card p47-card" aria-labelledby="p47-resumo-t">
      <div className="p47-card-cab">
        <div>
          <h2 id="p47-resumo-t">
            <Icone nome="target" />O plano
          </h2>
          <p className="card-sub">
            {nomeDoObjetivo(p.objective)} · {periodoEmPalavras(p)} · {canaisEmPalavras(p.channels)}
            {destaque ? ` · destaque: ${destaque}` : ''}
          </p>
        </div>
      </div>
      {d.items.length > 0 && (
        <ul className="p47-nums">
          <li className="p47-num">
            <span className="p47-num-o">Itens</span>
            <span className="p47-num-v">{valem}</span>
            <span className="p47-num-o">{contagem || 'nenhum item no calendário'}</span>
          </li>
          {meta && (
            <li className="p47-num" data-p47-meta>
              <span className="p47-num-o">Meta</span>
              <span className="p47-num-v">{meta.valor}</span>
              <span className="p47-num-o">{meta.texto}</span>
              {meta.realizado && <span className="p47-num-o">{meta.realizado}</span>}
            </li>
          )}
          <li className="p47-num">
            <span className="p47-num-o">Foto a produzir</span>
            <span className="p47-num-v">{produzir}</span>
            <span className="p47-num-o">{produzir ? 'com o prazo de cada uma' : 'tudo com mídia de Fotos'}</span>
          </li>
          <li className="p47-num">
            <span className="p47-num-o">Trocas usadas</span>
            <span className="p47-num-v">
              {p.swaps_used} <small>de {TROCAS_POR_PLANO}</small>
            </span>
            <span className="p47-num-o">cada pedido de 3 alternativas conta uma</span>
          </li>
          <li className="p47-num">
            <span className="p47-num-o">Custo de IA até aqui</span>
            <span className="p47-num-v">{custo ?? '—'}</span>
            {/* Com contas de referência, a leitura dos temas soma no custo do plano (PC16, parte 2). */}
            <span className="p47-num-o">{custo ? oQueOCustoSoma(p.reference_accounts) : 'o Estrategista ainda não foi chamado'}</span>
            {estimativa && <span className="p47-num-o">{estimativa}</span>}
          </li>
          {linhaDasCampanhas && (
            <li className="p47-num">
              <span className="p47-num-o">
                Campanhas do plano <span className="p50-novo">Novo</span>
              </span>
              <span className="p47-num-v">{linhaDasCampanhas.valor}</span>
              <span className="p47-num-o">{linhaDasCampanhas.texto}</span>
            </li>
          )}
        </ul>
      )}
      {mixAjustado && (
        <p className="p47-porque">
          <Icone nome="swap" pequeno />
          <span>{mixAjustado}</span>
        </p>
      )}
      {p.summary && (
        <p className="p47-ia">
          <Icone nome="sparkles" pequeno />
          <span>
            <b>O que o Estrategista propõe:</b> {p.summary}
          </span>
        </p>
      )}
      {/* As mídias que o plano pôs para a IA criar (PC20; D-PC-90): o andamento, enquanto alguma ainda está sendo criada. */}
      {criando && !parou && (
        <p className="p47-porque" role="status">
          <Icone nome="sparkles" pequeno />
          <span>{criando}</span>
        </p>
      )}
      {/* O teto do custo (D-PC-79; P51 v3): a criação parou em 120% da estimativa e pergunta antes de gastar mais. */}
      {parou && (
        <div data-p51-teto>
          <p className="p47-item-aviso" role="status">
            <Icone nome="wallet" pequeno />
            <span>
              <b>{parou.titulo}.</b> {parou.texto}
            </span>
          </p>
          {teto && (
            <div className="p47-acoes">
              <button className="btn btn--primary btn--sm" type="button" disabled={teto.continuando} aria-busy={teto.continuando || undefined} onClick={teto.aoContinuar} data-p51-continuar>
                {teto.continuando ? 'Continuando…' : CONTINUAR_A_CRIACAO}
              </button>
            </div>
          )}
          {teto?.erro && (
            <p className="campo-erro" role="alert">
              {teto.erro}
            </p>
          )}
        </div>
      )}
      {/* O padrão do nicho (PC16): só no plano pedido com contas de referência. */}
      {d.niche && <PadraoDoNicho nicho={d.niche} agora={agora} />}
      <div id="p47-pedido" hidden={!mostraPro}>
        <h3 className="p47-sub-t">O pedido</h3>
        <dl className="p47-item-linhas">
          {pedido.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </div>
      {!pro && (
        <div>
          <button className="detalhes-bt" type="button" onClick={alternar} aria-expanded={aberto} aria-controls="p47-pedido">
            <span>{aberto ? 'Ocultar o pedido' : 'Ver o pedido'}</span>
            <Icone nome="chevron-down" pequeno />
          </button>
        </div>
      )}
    </section>
  );
}

/** "O que o sistema conferiu": cada regra, quantos itens passaram e as notas que importam (a falha, o aviso). */
function RegrasConferidas({ d }: { d: ContentPlanDetailResponse }) {
  const { pro } = useDetalhes();
  const regras = resumoDasRegras(d.items);
  return (
    <section className="card p47-card" aria-labelledby="p47-regras-t">
      <div className="p47-card-cab">
        <div>
          <h2 id="p47-regras-t">
            <Icone nome="shield" />O que o sistema conferiu
          </h2>
          <p className="card-sub">A IA propõe; o código decide o que pode. Cada item passou pelas 7 regras antes de chegar aqui.</p>
        </div>
      </div>
      <ul className="p47-regras">
        {regras.map((r) => {
          const falhou = r.ok < r.total;
          return (
            <li key={r.regra} className={`p47-regra${falhou ? ' p47-regra--falha' : r.notas.length ? ' p47-regra--ajuste' : ''}`}>
              <Icone nome={falhou ? 'alert' : 'check-circle'} />
              <span>
                <b>
                  {pro ? `${r.regra} · ` : ''}
                  {r.nome}
                </b>
                <small>{r.texto}</small>
                {r.notas.map((n) => (
                  <small key={n} className="p47-regra-nota">
                    {n}
                  </small>
                ))}
              </span>
              <span className={`st ${falhou ? 'st--perigo' : r.total ? 'st--concluido' : 'st--espera'}`}>
                {!r.total ? 'Sem itens' : falhou ? `Não passa em ${r.total - r.ok}` : r.total === 1 ? 'Confere no item' : `Confere nos ${r.total}`}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
