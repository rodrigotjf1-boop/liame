'use client';

import type {
  ContentAiLevel,
  ContentPlan,
  ContentPlanAdjustmentsResponse,
  ContentPlanCampaignsResponse,
  ContentPlanDetailResponse,
  ContentPlanPiecesResponse,
  ContentPlanReportResponse,
  EditContentPlanItemRequest,
  HighlightChoice,
} from '@liame/contracts';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import type { Decisao } from '@/components/aprovacoes/barra-da-decisao';
import { useAvisar } from '@/components/ui/avisos';
import { Estado } from '@/components/ui/estado';
import { Icone } from '@/components/ui/icone';
import { useAgora } from '@/lib/agora';
import { api, chamar, mensagemDe, type Problema } from '@/lib/api';
import { formasDeConfirmar, type Prova } from '@/lib/chave-de-acesso';
import { disparar } from '@/lib/disparar';
import { paraSeletor } from '@/lib/formato';
import { useModo } from '@/lib/modo';
import { useSessao } from '@/lib/sessao';
import { uuidv7 } from '@/lib/uuid';
import { ajusteQueEspera } from './ajuste-textos';
import { CalendarioConteudo } from './calendario-conteudo';
import type { AcaoDaCriacao, PedidoDaCriacaoNaTela } from './criar-com-ia-do-item';
import { avisoDaCriacao, avisoDaEscolhaCriada, avisoDoSimbolo, CRIACAO_EM_CURSO, erroDaCriacao, erroDoContinuar } from './criar-com-ia-textos';
import { avisoDaEdicao, avisoDoAceitarTodos, erroDaEdicao, itensDecididos, podeAceitar, podeDesfazerAceite } from './decisao-textos';
import {
  AVISO_DA_ALTERACAO,
  avisoDaEscolhaDaAlteracao,
  type corpoDaAlteracao,
  erroDaAlteracao,
  erroDaEscolhaDaAlteracao,
  guardaATentativa,
  type TentativaDaAlteracao,
  tentativaDaAlteracao,
} from './alteracao-textos';
import {
  avisoDoFicarDoDia,
  avisoDoPedidoDoDia,
  type corpoDoDia,
  diasComNovas,
  erroDoFicarDoDia,
  erroDoPedidoDoDia,
  novasDoDia,
  podePedirODia,
  type PostDoDia,
  postDoPedidoDoDia,
} from './alteracao-do-dia-textos';
import { DialogoAlterar, type ResultadoDaAlteracao } from './dialogo-alterar';
import { DialogoAlterarDia, type ResultadoDoDia } from './dialogo-alterar-dia';
import { DialogoEditar, type ResultadoDaEdicao } from './dialogo-editar';
import { DialogoPlanejar } from './dialogo-planejar';
import { GavetaFotoQueChegou, useFotoQueChegou } from './foto-que-chegou';
import { avisoDaVolta, erroDaVolta } from './foto-do-celular-textos';
import {
  type AlteracaoDaGaveta,
  type CriarComIaDaGaveta,
  type DoDiaDaGaveta,
  type FotoDoCelularDaGaveta,
  GavetaDoItem,
  type IaNaMidiaDaGaveta,
  type Recusar,
} from './gaveta-do-item';
import { GavetaTrocar } from './gaveta-trocar';
import type { AcaoDaIa } from './ia-na-midia-do-item';
import {
  AVISO_DO_REFAZER,
  avisoDaEscolha,
  avisoDoNivel,
  custoDosAjustes,
  erroDaIaNaMidia,
  FORMATOS_COM_AJUSTE,
  fotoCriadaPelaIa,
  IA_EM_CURSO,
  nivelQueVale,
  type SituacaoDoGraph,
} from './ia-na-midia-textos';
import type { CargaDasPecas } from './lotes-do-plano';
import { avisoDoOriginal, erroDoUsarOriginal } from './ver-e-analisar';
import {
  comAprovacaoUnica,
  corpoDeAgendar,
  erroDeAgendar,
  type ItemRecusado,
  juntarSemanas,
  LIMITE_DE_AGENDAR,
  pecasParaAgendar,
  pecasPorItem,
  resultadoDeAgendar,
  semanaPreparando,
  usaAprovacaoUnica,
} from './pecas-textos';
import { resultadosPorItem } from './resultado-textos';
import { GavetaDaEscolha } from './campanha-do-destaque';
import { CartaoSugestoes } from './sugestoes-de-campanha';
import { erroDaAcao, semanaInicial, semanasDoPlano, TROCAS_POR_PLANO } from './textos';

// Agenda › Calendário de conteúdo (mockups/prototipo-plano-conteudo.html, P47 aprovado em 28/11/2026; PC5, parte 4): o
// plano pelo endereço (`?plano=`, lido dentro de um Suspense, V47), com `GET /v1/content/plans/:id`. Quem vê a Agenda vê o
// plano (`campanhas.ver`); quem cria post tira, volta e troca item (`campanhas.operar`); quem aprova post aprova ou recusa
// (`acoes.aprovar`). A aprovação manda o `content_hash` do detalhe que está na tela; se o calendário mudou, o servidor
// recusa (409 `plano-mudou`) e a página lê de novo e avisa. No calendário aprovado (PC6, parte 2), as peças de cada semana
// (`GET /v1/content/plans/:id/pieces`): a situação do lote, o caminho para a página das peças e a "Foto a produzir" com
// "Marcar a foto que chegou" (`POST /v1/content/plans/:id/items/:itemId/photo`, quem cria post). Medir e ajustar (PC8,
// parte 2): o resultado de cada item que saiu (`GET /v1/content/plans/:id/report`) e os ajustes da semana
// (`GET /v1/content/plans/:id/adjustments`), cada leitura sem derrubar o calendário (V42: sem ela, só some o selo ou a
// faixa); e a gaveta "Planejar conteúdo" pela faixa do fim do plano (quem cria post; o próximo começa depois deste).
// A aprovação única (PC13; P51; só com a função `criacao_ia`): as peças também se leem no calendário proposto (sem a
// função, o servidor não devolve nenhuma, e a página segue como antes); "Aprovar e agendar N itens" manda cada item com o
// `plan_hash` da peça na tela (`POST /v1/content/plans/:id/approve-and-schedule`), com a chave de acesso ou o código do app;
// a recusa item a item (409 `itens-recusados`) vai à lista do bloco, e a página lê o plano e as peças de novo.
// A decisão de cada item (PC14, parte 2; P51; com a função `criacao_ia` do detalhe, `creation_ai`): aceitar e desfazer o
// aceite (`.../items/{itemId}/accept` e `/unaccept`), "Aceitar todos" (`.../items/accept-all`) com o "Desfazer" que manda os
// ids devolvidos (`.../items/unaccept`), recusar com o motivo (`/remove` com `reason` e `note`; vale também sem a função,
// pela gaveta) e "Editar" (`.../items/{itemId}/edit`, o diálogo por cima da gaveta). Uma ação por vez: o clique duplo não
// manda duas vezes, e a resposta da ação vale como a leitura mais nova (V64).
// A IA no material (PC15, parte 2; só com a função): a gaveta do item ganha "A IA nesta foto", com o nível do item
// (`.../items/{itemId}/ai-level`), "Refazer esta mídia" (`/media-redo`, com uma chave nova a cada pedido: repetir não conta
// de novo) e "Ficar com esta" (`/media-choice`). A situação do DMS Graph (`GET /v1/dms-graph`: a ligação e a franquia) diz
// o custo antes e desliga o "Refazer" sem a conexão. Enquanto a IA trabalha num item, o plano é lido de novo.
// "Pedir alteração" (PC21, parte 1; P51 v3; só com a função): o diálogo por cima da gaveta manda o pedido do texto ou da
// ideia e o da imagem (`.../items/{itemId}/change`, com uma chave nova a cada pedido, guardada na falha sem resposta para não
// contar duas vezes) e "Ficar com esta" (`/change-choice`). Enquanto o Social media refaz o texto, o plano é lido de novo
// (a ideia nova anda pela fila das trocas, com a releitura dela).
// "Pedir alteração do dia" (PC21, parte 2; P51 v3; só com a função): o diálogo do dia (do cabeçalho do dia ou da gaveta)
// manda o pedido (`.../day-change`, com a chave guardada como a do item) e "Ficar com as novas (N)" fica com as versões
// novas prontas do dia (`.../day-change-choice`), pela faixa ou pela gaveta.
// Criar do zero com IA (A7, W15d; P52; com as funções `criacao_ia` e `chave_ia`): "Criar a imagem/o vídeo" (`/media-create`,
// com uma chave nova a cada pedido) e "Usar esta imagem" ou "Deixar de lado" (`/media-create/choice`); enquanto a mídia
// é criada e conferida, o plano é lido de novo.

/** Enquanto alguma peça do plano com a aprovação única está sendo feita, as peças são lidas de novo a cada 30 segundos. */
const RELER_PECAS_MS = 30_000;
/**
 * Enquanto a IA está numa foto do plano (na fila ou fazendo), o plano é lido de novo a cada 15 segundos (a fila da IA roda
 * a cada 15 e abre a vez dos itens a cada minuto); o item que ainda espera a vez abrir é lido por até 3 minutos.
 */
const RELER_IA_MS = 15_000;
const ESPERA_A_VEZ_DA_IA_MS = 180_000;

/** Enquanto o Estrategista monta o calendário, o plano é lido de novo a cada 30 segundos (a fila dele roda a cada minuto). */
const RELER_MONTANDO_MS = 30_000;
/**
 * Enquanto uma troca espera as alternativas (`pedido`), o plano é lido a cada 3 segundos no primeiro minuto (a fila das
 * trocas roda a cada 5 segundos) e depois a cada 15. A fila devolve a troca com o motivo se nada vier em uma hora (V135):
 * a página só para de ler quando o item sai de `pedido`.
 */
const RELER_TROCA_MS = 3_000;
const RELER_TROCA_DEPOIS_MS = 15_000;

type Carga = { tipo: 'carregando' } | { tipo: 'ok'; id: string; d: ContentPlanDetailResponse } | { tipo: 'erro'; id: string; problema: Problema };

export function CalendarioTela() {
  const { pode, me } = useSessao();
  const { temApp, temChave } = formasDeConfirmar(me);
  const params = useSearchParams();
  const planoId = params.get('plano');
  const podeVer = pode('campanhas.ver');
  const podeOperar = pode('campanhas.operar');
  const podeAprovar = pode('acoes.aprovar');
  const podeVerMarca = pode('dossie.ver');
  const podeVerFotos = pode('fotos.ver');
  const avisar = useAvisar();
  const titulo = useRef<HTMLHeadingElement>(null);
  const reservaTroca = useRef<HTMLElement | null>(null);
  const [carga, setCarga] = useState<Carga>({ tipo: 'carregando' });
  const [tentativa, setTentativa] = useState(0);
  const [semana, setSemana] = useState<number | null>(null);
  const [aberto, setAberto] = useState<string | null>(null);
  const [trocando, setTrocando] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [mudou, setMudou] = useState(false);
  const [erroDoPlano, setErroDoPlano] = useState<string | null>(null);
  const [erroDaTroca, setErroDaTroca] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState<'recusar' | 'cancelar' | null>(null);
  const [nomes, setNomes] = useState<{ marca: string; mapa: Map<string, string> } | null>(null);
  /** As peças do plano aprovado, pelo plano (PC6, parte 2). */
  const [pecas, setPecas] = useState<{ id: string; carga: CargaDasPecas } | null>(null);
  const [tentativaPecas, setTentativaPecas] = useState(0);
  /** O relatório e os ajustes do plano aprovado (PC8, parte 2): sem eles, o calendário segue, sem o selo e sem a faixa. */
  const [medidas, setMedidas] = useState<{ id: string; relatorio: ContentPlanReportResponse | null; ajustes: ContentPlanAdjustmentsResponse | null } | null>(null);
  /** A campanha do destaque e as campanhas do plano (PC9, parte 3): sem a leitura, o calendário segue sem elas. */
  const [campanhas, setCampanhas] = useState<{ id: string; r: ContentPlanCampaignsResponse | null } | null>(null);
  /** A escolha aberta na gaveta "Como o melhor post foi escolhido". */
  const [escolhaAberta, setEscolhaAberta] = useState<HighlightChoice | null>(null);
  const [planejando, setPlanejando] = useState(false);
  /** A aprovação única (PC13): o resultado do último "Aprovar e agendar", os itens recusados e o plano em que a função foi vista. */
  const [agendou, setAgendou] = useState<{ titulo: string; texto: string } | null>(null);
  const [recusados, setRecusados] = useState<ItemRecusado[]>([]);
  const [unicaVista, setUnicaVista] = useState<string | null>(null);
  /** A decisão de cada item (PC14, parte 2): o item no diálogo "Editar", a gaveta que abriu na recusa e a faixa do "Aceitar todos". */
  const [editando, setEditando] = useState<string | null>(null);
  const [recusaAberta, setRecusaAberta] = useState<string | null>(null);
  const [aceitouTodos, setAceitouTodos] = useState<{ titulo: string; texto: string; ids: string[] } | null>(null);
  /** A recusa do "Usar o original" (PC15, parte 1), na gaveta do item. */
  const [erroDoOriginal, setErroDoOriginal] = useState<{ id: string; texto: string } | null>(null);
  const [erroDaVoltaNoItem, setErroDaVoltaNoItem] = useState<{ id: string; texto: string } | null>(null);
  /** A recusa do "Continuar" do teto do custo (D-PC-79), na faixa do resumo. */
  const [erroDoTeto, setErroDoTeto] = useState<string | null>(null);
  /** A IA no material (PC15, parte 2): a situação do DMS Graph e a recusa da última ação da IA, na gaveta do item. */
  const [graph, setGraph] = useState<{ marca: string; s: SituacaoDoGraph } | null>(null);
  const [erroDaIa, setErroDaIa] = useState<{ id: string; texto: string; noCampo: boolean } | null>(null);
  /** Criar do zero com IA (A7, W15d): a recusa da última ação da criação, na gaveta do item. */
  const [erroDaCriacaoNoItem, setErroDaCriacaoNoItem] = useState<{ id: string; texto: string; noCampo: boolean } | null>(null);
  /** "Pedir alteração" (PC21): o item no diálogo e a recusa do "Ficar com esta", na gaveta do item. */
  const [alterando, setAlterando] = useState<string | null>(null);
  const [erroDaAlteracaoNoItem, setErroDaAlteracaoNoItem] = useState<{ id: string; texto: string } | null>(null);
  /** "Pedir alteração do dia" (PC21, parte 2): o dia no diálogo e a recusa do "Ficar com as novas (N)". */
  const [diaAlterando, setDiaAlterando] = useState<string | null>(null);
  const [erroDoDia, setErroDoDia] = useState<{ dia: string; texto: string } | null>(null);
  const { modo } = useModo();
  /** A ação de decisão que está indo segura as outras até a resposta (o clique duplo não manda duas vezes). */
  const decisaoIndo = useRef(false);
  const campoCodigo = useRef<HTMLInputElement>(null);
  const seq = useRef(0);
  const seqPecas = useRef(0);
  const seqMedidas = useRef(0);
  /** O que recebe o foco depois do próximo desenho (V82: o botão que some ao ser clicado). */
  const focarEm = useRef<string | null>(null);
  const agora = useAgora(60_000, carga);
  const hoje = paraSeletor(agora.toISOString());

  // Cada chegada pelo endereço vale (V148): outro plano começa do zero, sem a gaveta, a semana ou o aviso do anterior.
  const [idDoEndereco, setIdDoEndereco] = useState(planoId);
  if (planoId !== idDoEndereco) {
    setIdDoEndereco(planoId);
    setSemana(null);
    setAberto(null);
    setTrocando(null);
    setOcupado(null);
    setMudou(false);
    setErroDoPlano(null);
    setErroDaTroca(null);
    setConfirmando(null);
    setPecas(null);
    setMedidas(null);
    setCampanhas(null);
    setEscolhaAberta(null);
    setPlanejando(false);
    setAgendou(null);
    setRecusados([]);
    setUnicaVista(null);
    setEditando(null);
    setRecusaAberta(null);
    setAceitouTodos(null);
    setErroDaIa(null);
    setErroDaCriacaoNoItem(null);
    setAlterando(null);
    setErroDaAlteracaoNoItem(null);
    setDiaAlterando(null);
    setErroDoDia(null);
  }

  const ler = useCallback(async (id: string, silencioso: boolean) => {
    const vez = ++seq.current;
    if (!silencioso) setCarga((c) => (c.tipo === 'ok' && c.id === id ? c : { tipo: 'carregando' }));
    const r = await chamar(() => api.GET('/v1/content/plans/{id}', { params: { path: { id } } }));
    // Só a leitura mais nova vale (V64): a resposta de uma ação (aprovar, tirar) também conta como a mais nova.
    if (vez !== seq.current) return;
    setCarga(r.ok ? { tipo: 'ok', id, d: r.data } : { tipo: 'erro', id, problema: r.problema });
  }, []);

  /** A resposta de uma ação vale como a leitura mais nova: a releitura que estava indo é descartada. */
  const aplicar = useCallback((d: ContentPlanDetailResponse) => {
    seq.current += 1;
    setCarga({ tipo: 'ok', id: d.plan.id, d });
  }, []);
  const aplicarPlano = useCallback((p: ContentPlan) => {
    seq.current += 1;
    setCarga((c) => (c.tipo === 'ok' && c.id === p.id ? { ...c, d: { ...c.d, plan: p } } : c));
  }, []);

  useEffect(() => {
    if (podeVer && planoId) disparar(ler(planoId, false));
  }, [podeVer, planoId, tentativa, ler]);

  const d = carga.tipo === 'ok' && carga.id === planoId ? carga.d : null;
  const medidasDoPlano = medidas && d && medidas.id === d.plan.id ? medidas : null;
  const resultados = medidasDoPlano?.relatorio ? resultadosPorItem(medidasDoPlano.relatorio) : null;
  const montando = d?.plan.status === 'montando';
  const buscando = !!d?.items.some((i) => i.alternatives_status === 'pedido');
  const marca = d?.plan.brand_id ?? null;
  // As peças só existem no calendário aprovado (e ficam para consulta depois que o plano termina).
  const comPecas = d?.plan.status === 'aprovado' || d?.plan.status === 'encerrado';
  // No proposto, só com a aprovação única (PC13): a leitura diz se há peças; sem a função, vem vazia e nada aparece.
  const proposto = d?.plan.status === 'proposto';

  const lerPecas = useCallback(async (id: string, silencioso: boolean) => {
    const vez = ++seqPecas.current;
    if (!silencioso) setPecas((c) => (c?.id === id && c.carga.tipo === 'ok' ? c : { id, carga: { tipo: 'carregando' } }));
    const r = await chamar(() => api.GET('/v1/content/plans/{id}/pieces', { params: { path: { id } } }));
    if (vez !== seqPecas.current) return;
    setPecas({ id, carga: r.ok ? { tipo: 'ok', r: r.data } : { tipo: 'erro', problema: r.problema } });
  }, []);

  useEffect(() => {
    if ((comPecas || proposto) && planoId) disparar(lerPecas(planoId, false));
  }, [comPecas, proposto, planoId, tentativaPecas, lerPecas]);

  // A aprovação única (PC13): o detalhe diz se a função está ligada para a marca (`creation_ai`, PC14). Sem o campo (o
  // servidor de antes), a tela deduz pelas peças, e a função vista uma vez neste plano continua (o calendário aprovado com
  // um clique, sem nada agendado ainda, não mostra a função pelas peças).
  const cargaDasPecas = pecas && d && pecas.id === d.plan.id ? pecas.carga : null;
  const pelaFuncao = d?.creation_ai;
  const unicaAgora = cargaDasPecas?.tipo === 'ok' && comAprovacaoUnica(cargaDasPecas.r);
  if (d && pelaFuncao === undefined && unicaAgora && unicaVista !== d.plan.id) setUnicaVista(d.plan.id);
  const unica = !!d && usaAprovacaoUnica({ funcao: pelaFuncao, pelasPecas: unicaAgora, vistaNestePlano: unicaVista === d.plan.id, status: d.plan.status });
  const pecasPreparando = unica && cargaDasPecas?.tipo === 'ok' && cargaDasPecas.r.weeks.some(semanaPreparando);
  // A decisão de cada item (PC14, parte 2): só com a função ligada para a marca (o detalhe diz, `creation_ai`).
  const decide = unica && d?.creation_ai === true;

  useEffect(() => {
    if (!pecasPreparando || !planoId) return;
    const t = setInterval(() => disparar(lerPecas(planoId, true)), RELER_PECAS_MS);
    return () => clearInterval(t);
  }, [pecasPreparando, planoId, lerPecas]);

  // A IA no material (PC15, parte 2): a situação do DMS Graph (a ligação e a franquia), lida uma vez por marca com a função
  // ligada. A leitura que falha deixa a situação nula: a tela não diz a franquia nem desliga o "Refazer" por isso (o
  // servidor confere de novo antes de gastar).
  useEffect(() => {
    if (!decide || !marca || !podeVerFotos) return;
    let vale = true;
    disparar(
      chamar(() => api.GET('/v1/dms-graph')).then((r) => {
        if (vale) setGraph({ marca, s: r.ok ? r.data : null });
      }),
    );
    return () => {
      vale = false;
    };
  }, [decide, marca, podeVerFotos]);
  const graphDaMarca = graph && graph.marca === marca ? graph.s : null;

  // Enquanto a IA está numa foto, o plano é lido de novo; o item que espera a vez abrir, por até 3 minutos desde a última
  // vez que algo estava em curso.
  // A mídia criada do zero (A7, W15d) também: da fila até o Compliance conferir. No plano parado no teto do custo (D-PC-79),
  // o que está na fila não anda até o "Continuar": não conta.
  const noTeto = !!d?.plan.cost_cap?.reached;
  const anda = (s: string, lista: readonly string[]) => lista.includes(s) && !(noTeto && s === 'na_fila');
  // O texto que o Social media refaz pelo "Pedir alteração" (PC21) também: até a versão nova chegar ou não vir.
  const iaEmCurso =
    decide &&
    !!d?.items.some(
      (i) =>
        i.status !== 'tirado' &&
        ((!!i.ai_work && anda(i.ai_work.status, IA_EM_CURSO)) || (!!i.ai_create && anda(i.ai_create.status, CRIACAO_EM_CURSO)) || (i.change?.to === 'social' && i.change.state === 'refazendo')),
    );
  const iaPorAbrir =
    decide && !!d && d.items.some((i) => i.status !== 'tirado' && !i.ai_work && !!i.photo_id && !fotoCriadaPelaIa(i) && FORMATOS_COM_AJUSTE.includes(i.format) && nivelQueVale(i, d.plan) === 'ajustes');
  const esperaDesde = useRef<{ plano: string; desde: number } | null>(null);
  useEffect(() => {
    if (!planoId || (!iaEmCurso && !iaPorAbrir)) return;
    if (iaEmCurso || esperaDesde.current?.plano !== planoId) esperaDesde.current = { plano: planoId, desde: Date.now() };
    const desde = esperaDesde.current.desde;
    const t = setInterval(() => {
      if (!iaEmCurso && Date.now() - desde > ESPERA_A_VEZ_DA_IA_MS) return;
      disparar(ler(planoId, true));
    }, RELER_IA_MS);
    return () => clearInterval(t);
  }, [planoId, iaEmCurso, iaPorAbrir, ler]);

  // O resultado de cada item e os ajustes (PC8, parte 2): cada leitura vale sozinha; a que falha deixa só a parte dela de fora.
  const lerMedidas = useCallback(async (id: string) => {
    const vez = ++seqMedidas.current;
    const [rr, ra] = await Promise.all([
      chamar(() => api.GET('/v1/content/plans/{id}/report', { params: { path: { id } } })),
      chamar(() => api.GET('/v1/content/plans/{id}/adjustments', { params: { path: { id } } })),
    ]);
    if (vez !== seqMedidas.current) return;
    setMedidas({ id, relatorio: rr.ok ? rr.data : null, ajustes: ra.ok ? ra.data : null });
  }, []);

  useEffect(() => {
    if (comPecas && planoId) disparar(lerMedidas(planoId));
  }, [comPecas, planoId, lerMedidas]);

  // As campanhas do plano (PC9, parte 3): a campanha do destaque no calendário e o bloco D do resumo. A leitura que falha
  // deixa só esta parte de fora (V42).
  const seqCampanhas = useRef(0);
  useEffect(() => {
    if (!comPecas || !planoId) return;
    const vez = ++seqCampanhas.current;
    disparar(
      chamar(() => api.GET('/v1/content/plans/{id}/campaigns', { params: { path: { id: planoId } } })).then((r) => {
        if (vez === seqCampanhas.current) setCampanhas({ id: planoId, r: r.ok ? r.data : null });
      }),
    );
  }, [comPecas, planoId]);
  const campanhasDoPlano = campanhas && d && campanhas.id === d.plan.id ? campanhas.r : null;
  const escolhida = campanhasDoPlano?.highlight?.choices.find((c) => c.status === 'escolhido') ?? null;

  // A foto marcada: a semana do item, como o servidor devolveu, entra no lugar dela, e o foco vai ao "Chegou" do item.
  const marcouFoto = useCallback(
    (r: ContentPlanPiecesResponse, itemId: string) => {
      focarEm.current = `[data-p47-chegou="${itemId}"]`;
      seqPecas.current += 1;
      setPecas((c) => (c && c.id === r.plan_id && c.carga.tipo === 'ok' ? { id: c.id, carga: { tipo: 'ok', r: { ...c.carga.r, plan_status: r.plan_status, weeks: juntarSemanas(c.carga.r.weeks, r.weeks) } } } : c));
      avisar('Foto marcada. A peça volta para a fila do Social media e entra no lote sozinha.');
    },
    [avisar],
  );
  const relerPecas = useCallback(() => {
    if (planoId) disparar(lerPecas(planoId, true));
  }, [planoId, lerPecas]);
  const foto = useFotoQueChegou({ planoId, marca, podeVerFotos, aoMarcou: marcouFoto, aoReler: relerPecas });

  useEffect(() => {
    if (!montando || !planoId) return;
    const t = setInterval(() => disparar(ler(planoId, true)), RELER_MONTANDO_MS);
    return () => clearInterval(t);
  }, [montando, planoId, ler]);

  useEffect(() => {
    if (!buscando || !planoId) return;
    let vivo = true;
    let t: ReturnType<typeof setTimeout> | undefined;
    const inicio = Date.now();
    const agendar = () => {
      t = setTimeout(
        () =>
          disparar(
            ler(planoId, true).then(() => {
              if (vivo) agendar();
            }),
          ),
        Date.now() - inicio < 60_000 ? RELER_TROCA_MS : RELER_TROCA_DEPOIS_MS,
      );
    };
    agendar();
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [buscando, planoId, ler]);

  // Os nomes dos produtos do ranking (quem vê Minha marca): o item mostra o nome junto do código do Regem. Sem eles, o código.
  useEffect(() => {
    if (!marca || !podeVerMarca) return;
    let vale = true;
    disparar(
      chamar(() => api.GET('/v1/content/products', { params: { query: { brand_id: marca } } })).then((r) => {
        if (vale && r.ok && r.data.ranking) setNomes({ marca, mapa: new Map(r.data.ranking.products.map((p) => [p.code, p.name])) });
      }),
    );
    return () => {
      vale = false;
    };
  }, [marca, podeVerMarca]);

  useEffect(() => {
    const alvo = focarEm.current;
    if (!alvo) return;
    focarEm.current = null;
    const el = alvo === 'titulo' ? titulo.current : document.querySelector<HTMLElement>(alvo);
    if (el) return el.focus({ preventScroll: alvo === 'titulo' });
    // O alvo ainda não foi desenhado (o que fica no lugar do botão): mais um quadro antes da reserva.
    requestAnimationFrame(() => (document.querySelector<HTMLElement>(alvo) ?? titulo.current)?.focus());
  });

  async function mudarItem(id: string, acao: 'tirar' | 'voltar') {
    if (!d || ocupado || decisaoIndo.current) return;
    decisaoIndo.current = true;
    setOcupado(`${acao}:${id}`);
    const path = { id: d.plan.id, itemId: id };
    const r =
      acao === 'tirar'
        ? await chamar(() => api.POST('/v1/content/plans/{id}/items/{itemId}/remove', { params: { path } }))
        : await chamar(() => api.POST('/v1/content/plans/{id}/items/{itemId}/restore', { params: { path } }));
    decisaoIndo.current = false;
    setOcupado(null);
    if (r.ok) {
      aplicar(r.data);
      setMudou(false);
      // Com a aprovação única, a peça do item muda junto: as peças são lidas de novo (o `plan_hash` que vai é o de agora).
      if (unica) disparar(lerPecas(d.plan.id, true));
      // O botão clicado vira o outro ("Tirar" ↔ "Voltar ao calendário"): o foco vai para ele, na lista ou na gaveta.
      const naGaveta = aberto === id;
      focarEm.current = acao === 'tirar' ? (naGaveta ? '[data-p47-g-voltar]' : `[data-p47-voltar="${id}"]`) : naGaveta ? '[data-p47-g-tirar]' : `[data-p47-tirar="${id}"]`;
      // Com a decisão de cada item, voltar refaz a peça: o aceito volta sem decisão, o editado continua editado (PC14, parte 2).
      const voltou = decide ? 'Recusa desfeita: o item volta ao plano e a peça é feita de novo. Confira e decida quando ela ficar pronta.' : 'Item de volta ao calendário.';
      avisar(acao === 'tirar' ? 'Item tirado do calendário. Dá para voltar até aprovar.' : voltou);
      return;
    }
    const e = erroDaAcao(r.problema);
    avisar(e.texto, { tipo: 'perigo' });
    if (e.reler) disparar(ler(d.plan.id, true));
  }

  // A recusa com o motivo (PC14, parte 2), pela parte "Recusar e tirar do plano" da gaveta: o erro fica na parte da recusa.
  const recusar: Recusar = async (id, corpo) => {
    if (!d || ocupado || decisaoIndo.current) return 'Espere a ação que está indo terminar.';
    decisaoIndo.current = true;
    setOcupado(`recusar:${id}`);
    const path = { id: d.plan.id, itemId: id };
    const r = await chamar(() => api.POST('/v1/content/plans/{id}/items/{itemId}/remove', { params: { path }, ...(corpo ? { body: corpo } : {}) }));
    decisaoIndo.current = false;
    setOcupado(null);
    if (r.ok) {
      aplicar(r.data);
      setMudou(false);
      setRecusaAberta(null);
      if (unica) disparar(lerPecas(d.plan.id, true));
      focarEm.current = '[data-p47-g-voltar]';
      avisar(decide ? 'Item recusado e tirado do plano. Dá para desfazer até aprovar.' : 'Item tirado do calendário. Dá para voltar até aprovar.');
      return null;
    }
    const e = erroDaAcao(r.problema);
    if (e.reler) disparar(ler(d.plan.id, true));
    return e.texto;
  };

  // Aceitar e desfazer o aceite de um item (PC14, parte 2): o botão clicado vira o outro, e o foco vai para ele.
  async function decidirItem(id: string, acao: 'aceitar' | 'desfazer') {
    if (!d || ocupado || decisaoIndo.current) return;
    decisaoIndo.current = true;
    setOcupado(`${acao}:${id}`);
    const path = { id: d.plan.id, itemId: id };
    const r =
      acao === 'aceitar'
        ? await chamar(() => api.POST('/v1/content/plans/{id}/items/{itemId}/accept', { params: { path } }))
        : await chamar(() => api.POST('/v1/content/plans/{id}/items/{itemId}/unaccept', { params: { path } }));
    decisaoIndo.current = false;
    setOcupado(null);
    if (r.ok) {
      aplicar(r.data);
      setMudou(false);
      const naGaveta = aberto === id;
      focarEm.current = acao === 'aceitar' ? (naGaveta ? '[data-p51-g-desfazer-aceite]' : `[data-p51-desfazer-aceite="${id}"]`) : naGaveta ? '[data-p51-g-aceitar]' : `[data-p51-aceitar="${id}"]`;
      avisar(acao === 'aceitar' ? 'Item aceito: ele entra no "Aprovar e agendar".' : 'Aceite desfeito: o item volta a esperar a sua decisão.');
      return;
    }
    const e = erroDaAcao(r.problema);
    avisar(e.texto, { tipo: 'perigo' });
    disparar(ler(d.plan.id, true));
    if (unica) disparar(lerPecas(d.plan.id, true));
  }

  // "Aceitar todos (N)" (P51): o servidor aceita numa instrução só e devolve os ids, que o "Desfazer" da faixa manda de volta.
  async function aceitarTodos() {
    if (!d || ocupado || decisaoIndo.current) return;
    decisaoIndo.current = true;
    setOcupado('aceitar-todos');
    setAceitouTodos(null);
    const r = await chamar(() => api.POST('/v1/content/plans/{id}/items/accept-all', { params: { path: { id: d.plan.id } } }));
    decisaoIndo.current = false;
    setOcupado(null);
    if (r.ok) {
      aplicar(r.data.detail);
      setMudou(false);
      if (r.data.items.length) {
        setAceitouTodos({ ...avisoDoAceitarTodos(r.data.items.length), ids: r.data.items });
        focarEm.current = '[data-p51-desfazer-todos]';
      } else {
        focarEm.current = 'titulo';
        avisar('Nenhum item foi aceito: os que esperam material ou alteração ficam de fora, e os outros já têm decisão.');
      }
      return;
    }
    const e = erroDaAcao(r.problema);
    avisar(e.texto, { tipo: 'perigo' });
    disparar(ler(d.plan.id, true));
  }

  async function desfazerAceites() {
    const lote = aceitouTodos;
    if (!d || !lote || ocupado || decisaoIndo.current) return;
    decisaoIndo.current = true;
    setOcupado('desfazer-todos');
    const r = await chamar(() => api.POST('/v1/content/plans/{id}/items/unaccept', { params: { path: { id: d.plan.id } }, body: { item_ids: lote.ids } }));
    decisaoIndo.current = false;
    setOcupado(null);
    if (r.ok) {
      aplicar(r.data.detail);
      setMudou(false);
      setAceitouTodos(null);
      focarEm.current = 'titulo';
      const n = r.data.items.length;
      const voltaram = n === 1 ? '1 aceite desfeito' : `${n} aceites desfeitos`;
      avisar(n === lote.ids.length ? `${voltaram}: os itens voltam a esperar a sua decisão.` : `${voltaram}; os outros já foram agendados ou mudaram e ficam como estão.`);
      return;
    }
    const e = erroDaAcao(r.problema);
    avisar(e.texto, { tipo: 'perigo' });
    disparar(ler(d.plan.id, true));
  }

  // "Editar" (P51): manda só o que mudou, com o `content_hash` da tela. O calendário que mudou lê de novo e o diálogo fica
  // com o que a pessoa digitou; a resposta da edição vale como a leitura mais nova.
  async function editar(id: string, corpo: EditContentPlanItemRequest): Promise<ResultadoDaEdicao> {
    if (!d || ocupado || decisaoIndo.current) return { ok: false, topo: 'Espere a ação que está indo terminar.', campos: {} };
    decisaoIndo.current = true;
    setOcupado(`editar:${id}`);
    const planId = d.plan.id;
    const r = await chamar(() => api.POST('/v1/content/plans/{id}/items/{itemId}/edit', { params: { path: { id: planId, itemId: id } }, body: corpo }));
    decisaoIndo.current = false;
    setOcupado(null);
    if (r.ok) {
      aplicar(r.data.detail);
      setMudou(false);
      if (unica) disparar(lerPecas(planId, true));
      avisar(avisoDaEdicao(r.data));
      return { ok: true };
    }
    const e = erroDaEdicao(r.problema);
    if (e.reler) {
      disparar(ler(planId, true));
      if (unica) disparar(lerPecas(planId, true));
    }
    return { ok: false, topo: e.topo, campos: e.campos };
  }

  // "Usar o original" (PC15, parte 1; §18.6): a MESMA edição do "Editar", só com a foto original (`photo_id`) e o
  // `content_hash` da tela; o servidor reconfere tudo (R1 a R8 e o Compliance por código), e a decisão vira "editado". A
  // recusa (a original que saiu de Fotos, a R4…) fica na gaveta; nada é salvo.
  async function usarOriginal(id: string, originalId: string) {
    if (!d || ocupado || decisaoIndo.current) return;
    decisaoIndo.current = true;
    setOcupado(`original:${id}`);
    setErroDoOriginal(null);
    const planId = d.plan.id;
    const corpo: EditContentPlanItemRequest = { content_hash: d.content_hash, photo_id: originalId };
    const r = await chamar(() => api.POST('/v1/content/plans/{id}/items/{itemId}/edit', { params: { path: { id: planId, itemId: id } }, body: corpo }));
    decisaoIndo.current = false;
    setOcupado(null);
    if (r.ok) {
      aplicar(r.data.detail);
      setMudou(false);
      if (unica) disparar(lerPecas(planId, true));
      avisar(avisoDoOriginal(r.data));
      return;
    }
    const e = erroDoUsarOriginal(r.problema);
    setErroDoOriginal({ id, texto: e.texto });
    if (e.reler) {
      disparar(ler(planId, true));
      if (unica) disparar(lerPecas(planId, true));
    }
  }

  // A IA no material (PC15, parte 2): o nível do item, "Refazer esta mídia" e "Ficar com esta", uma ação por vez, com o
  // `content_hash` da tela; a resposta vale como a leitura mais nova, e a recusa fica na parte da IA (ou no campo do pedido).
  function recusaDaIa(id: string, planId: string, e: { texto: string; noCampo: boolean; reler: boolean }) {
    setErroDaIa({ id, texto: e.texto, noCampo: e.noCampo });
    if (e.reler) {
      disparar(ler(planId, true));
      if (unica) disparar(lerPecas(planId, true));
    }
  }

  async function mudarNivel(id: string, nivel: ContentAiLevel) {
    if (!d || ocupado || decisaoIndo.current) return;
    decisaoIndo.current = true;
    setOcupado(`nivel:${id}`);
    setErroDaIa(null);
    const planId = d.plan.id;
    const foto = d.items.find((i) => i.id === id)?.photo_id ?? null;
    const r = await chamar(() =>
      api.POST('/v1/content/plans/{id}/items/{itemId}/ai-level', { params: { path: { id: planId, itemId: id } }, body: { content_hash: d.content_hash, level: nivel } }),
    );
    decisaoIndo.current = false;
    setOcupado(null);
    if (r.ok) {
      aplicar(r.data);
      avisar(avisoDoNivel(nivel, { photo_id: foto }));
      return;
    }
    recusaDaIa(id, planId, erroDaIaNaMidia(r.problema));
  }

  /** A chave do pedido que ficou sem resposta (a rede caiu): o mesmo pedido de novo leva a mesma chave e não conta duas vezes. */
  const chaveDoRefazer = useRef<{ id: string; texto: string; key: string } | null>(null);

  async function refazerMidia(id: string, texto: string): Promise<boolean> {
    if (!d || ocupado || decisaoIndo.current) return false;
    decisaoIndo.current = true;
    setOcupado(`refazer:${id}`);
    setErroDaIa(null);
    const planId = d.plan.id;
    const antes = chaveDoRefazer.current;
    const key = antes && antes.id === id && antes.texto === texto ? antes.key : uuidv7();
    chaveDoRefazer.current = { id, texto, key };
    const r = await chamar(() =>
      api.POST('/v1/content/plans/{id}/items/{itemId}/media-redo', { params: { path: { id: planId, itemId: id } }, body: { content_hash: d.content_hash, prompt: texto, key } }),
    );
    decisaoIndo.current = false;
    setOcupado(null);
    // Só a falha sem resposta (ou do servidor) guarda a chave; a resposta que decidiu libera para um pedido novo.
    if (r.ok || (r.problema.status > 0 && r.problema.status < 500)) chaveDoRefazer.current = null;
    if (r.ok) {
      aplicar(r.data);
      avisar(AVISO_DO_REFAZER);
      return true;
    }
    recusaDaIa(id, planId, erroDaIaNaMidia(r.problema));
    return false;
  }

  async function escolherMidia(id: string, keep: 'new' | 'previous') {
    if (!d || ocupado || decisaoIndo.current) return;
    decisaoIndo.current = true;
    setOcupado(`${keep}:${id}`);
    setErroDaIa(null);
    const planId = d.plan.id;
    const r = await chamar(() =>
      api.POST('/v1/content/plans/{id}/items/{itemId}/media-choice', { params: { path: { id: planId, itemId: id } }, body: { content_hash: d.content_hash, keep } }),
    );
    decisaoIndo.current = false;
    setOcupado(null);
    if (r.ok) {
      aplicar(r.data.detail);
      setMudou(false);
      if (unica) disparar(lerPecas(planId, true));
      avisar(avisoDaEscolha(keep, r.data));
      return;
    }
    // A versão nova passa pela mesma reconferência do "Editar": o 422 traz o motivo de cada campo, como no "Usar o original".
    const e = keep === 'new' && r.problema.status === 422 ? { ...erroDoUsarOriginal(r.problema), noCampo: false } : erroDaIaNaMidia(r.problema);
    recusaDaIa(id, planId, e);
  }

  // "Pedir alteração" (PC21, parte 1): o pedido com o `content_hash` da tela e uma chave nova a cada pedido; a mesma chave
  // volta só quando o MESMO pedido ficou sem resposta (V149). A recusa fica no diálogo (campo a campo, ou no topo).
  const chaveDaAlteracao = useRef<TentativaDaAlteracao | null>(null);

  async function pedirAlteracao(id: string, pedido: ReturnType<typeof corpoDaAlteracao>): Promise<ResultadoDaAlteracao> {
    if (!d || ocupado || decisaoIndo.current) return { ok: false, topo: 'Espere a ação que está indo terminar.', campos: {} };
    decisaoIndo.current = true;
    setOcupado(`alterar:${id}`);
    setErroDaAlteracaoNoItem(null);
    const planId = d.plan.id;
    const tentativa = tentativaDaAlteracao(chaveDaAlteracao.current, id, pedido, uuidv7);
    chaveDaAlteracao.current = tentativa;
    const r = await chamar(() =>
      api.POST('/v1/content/plans/{id}/items/{itemId}/change', {
        params: { path: { id: planId, itemId: id } },
        body: { content_hash: d.content_hash, key: tentativa.key, ...pedido },
      }),
    );
    decisaoIndo.current = false;
    setOcupado(null);
    if (!guardaATentativa(r)) chaveDaAlteracao.current = null;
    if (r.ok) {
      aplicar(r.data);
      setMudou(false);
      if (unica) disparar(lerPecas(planId, true));
      avisar(AVISO_DA_ALTERACAO);
      return { ok: true };
    }
    const e = erroDaAlteracao(r.problema);
    if (e.reler) {
      disparar(ler(planId, true));
      if (unica) disparar(lerPecas(planId, true));
    }
    return { ok: false, topo: e.topo, campos: e.campos };
  }

  async function escolherAlteracao(id: string, keep: 'new' | 'previous') {
    if (!d || ocupado || decisaoIndo.current) return;
    const para = d.items.find((i) => i.id === id)?.change?.to ?? 'social';
    decisaoIndo.current = true;
    setOcupado(`change-${keep}:${id}`);
    setErroDaAlteracaoNoItem(null);
    const planId = d.plan.id;
    const r = await chamar(() =>
      api.POST('/v1/content/plans/{id}/items/{itemId}/change-choice', { params: { path: { id: planId, itemId: id } }, body: { content_hash: d.content_hash, keep } }),
    );
    decisaoIndo.current = false;
    setOcupado(null);
    if (r.ok) {
      aplicar(r.data.detail);
      setMudou(false);
      if (unica) disparar(lerPecas(planId, true));
      avisar(avisoDaEscolhaDaAlteracao(keep, para, r.data));
      return;
    }
    const e = erroDaEscolhaDaAlteracao(r.problema);
    setErroDaAlteracaoNoItem({ id, texto: e.texto });
    if (e.reler) {
      disparar(ler(planId, true));
      if (unica) disparar(lerPecas(planId, true));
    }
  }

  // "Pedir alteração do dia" (PC21, parte 2): o pedido do dia com o `content_hash` da tela e uma chave nova a cada pedido;
  // a mesma chave volta só quando o MESMO pedido do mesmo dia ficou sem resposta (V149). A recusa fica no diálogo.
  const chaveDoDia = useRef<TentativaDaAlteracao | null>(null);

  async function pedirAlteracaoDoDia(dia: string, corpo: ReturnType<typeof corpoDoDia>): Promise<ResultadoDoDia> {
    if (!d || ocupado || decisaoIndo.current) return { ok: false, topo: 'Espere a ação que está indo terminar.', campos: {} };
    decisaoIndo.current = true;
    setOcupado(`dia:${dia}`);
    setErroDoDia(null);
    const planId = d.plan.id;
    const tentativa = tentativaDaAlteracao(chaveDoDia.current, `dia:${dia}`, corpo, uuidv7);
    chaveDoDia.current = tentativa;
    const r = await chamar(() =>
      api.POST('/v1/content/plans/{id}/day-change', { params: { path: { id: planId } }, body: { content_hash: d.content_hash, key: tentativa.key, ...corpo } }),
    );
    decisaoIndo.current = false;
    setOcupado(null);
    if (!guardaATentativa(r)) chaveDoDia.current = null;
    if (r.ok) {
      aplicar(r.data.detail);
      setMudou(false);
      if (unica) disparar(lerPecas(planId, true));
      avisar(avisoDoPedidoDoDia(r.data, dia));
      return { ok: true };
    }
    const e = erroDoPedidoDoDia(r.problema);
    if (e.reler) {
      disparar(ler(planId, true));
      if (unica) disparar(lerPecas(planId, true));
    }
    return { ok: false, topo: e.topo, campos: e.campos };
  }

  /** "Ficar com as novas (N)": as versões novas prontas do dia, de uma vez; a recusa fica na faixa e na parte do dia da gaveta. */
  async function ficarComAsNovasDoDia(dia: string) {
    if (!d || ocupado || decisaoIndo.current) return;
    decisaoIndo.current = true;
    setOcupado(`ficar-dia:${dia}`);
    setErroDoDia(null);
    const planId = d.plan.id;
    const r = await chamar(() => api.POST('/v1/content/plans/{id}/day-change-choice', { params: { path: { id: planId } }, body: { content_hash: d.content_hash, day: dia } }));
    decisaoIndo.current = false;
    setOcupado(null);
    if (r.ok) {
      aplicar(r.data.detail);
      setMudou(false);
      if (unica) disparar(lerPecas(planId, true));
      avisar(avisoDoFicarDoDia(r.data, dia));
      return;
    }
    const e = erroDoFicarDoDia(r.problema);
    setErroDoDia({ dia, texto: e.texto });
    if (e.reler) {
      disparar(ler(planId, true));
      if (unica) disparar(lerPecas(planId, true));
    }
  }

  // Criar do zero com IA (A7, W15d; P52): "Criar a imagem/o vídeo" e "Usar esta imagem" (ou "Deixar de lado"), uma ação
  // por vez, com o `content_hash` da tela; a resposta vale como a leitura mais nova, e a recusa fica na parte da criação.
  function recusaDaCriacao(id: string, planId: string, e: { texto: string; noCampo: boolean; reler: boolean }) {
    setErroDaCriacaoNoItem({ id, texto: e.texto, noCampo: e.noCampo });
    if (e.reler) disparar(ler(planId, true));
  }

  /** A chave do pedido que ficou sem resposta: o mesmo pedido de novo leva a mesma chave e não conta duas vezes (V149). */
  const chaveDaCriacao = useRef<{ id: string; corpo: string; key: string } | null>(null);

  async function criarMidia(id: string, pedido: PedidoDaCriacaoNaTela): Promise<boolean> {
    if (!d || ocupado || decisaoIndo.current) return false;
    decisaoIndo.current = true;
    setOcupado(`criar:${id}`);
    setErroDaCriacaoNoItem(null);
    const planId = d.plan.id;
    const corpo = JSON.stringify(pedido);
    const antes = chaveDaCriacao.current;
    const key = antes && antes.id === id && antes.corpo === corpo ? antes.key : uuidv7();
    chaveDaCriacao.current = { id, corpo, key };
    const r = await chamar(() =>
      api.POST('/v1/content/plans/{id}/items/{itemId}/media-create', {
        params: { path: { id: planId, itemId: id } },
        body: { content_hash: d.content_hash, kind: pedido.kind, provider: pedido.provider, size: pedido.size, seconds: pedido.seconds, prompt: pedido.prompt, key, source: pedido.source },
      }),
    );
    decisaoIndo.current = false;
    setOcupado(null);
    if (r.ok || (r.problema.status > 0 && r.problema.status < 500)) chaveDaCriacao.current = null;
    if (r.ok) {
      aplicar(r.data);
      avisar(avisoDaCriacao(pedido.kind));
      return true;
    }
    recusaDaCriacao(id, planId, erroDaCriacao(r.problema));
    return false;
  }

  async function escolherMidiaCriada(id: string, keep: 'new' | 'previous') {
    if (!d || ocupado || decisaoIndo.current) return;
    const tipo = d.items.find((i) => i.id === id)?.ai_create?.kind ?? 'imagem';
    decisaoIndo.current = true;
    setOcupado(`${keep}-criada:${id}`);
    setErroDaCriacaoNoItem(null);
    const planId = d.plan.id;
    const r = await chamar(() =>
      api.POST('/v1/content/plans/{id}/items/{itemId}/media-create/choice', { params: { path: { id: planId, itemId: id } }, body: { content_hash: d.content_hash, keep } }),
    );
    decisaoIndo.current = false;
    setOcupado(null);
    if (r.ok) {
      aplicar(r.data.detail);
      setMudou(false);
      if (unica) disparar(lerPecas(planId, true));
      avisar(avisoDaEscolhaCriada(keep, tipo, r.data));
      return;
    }
    // "Usar esta imagem" passa pela mesma reconferência do "Editar": o 422 traz o motivo de cada campo.
    const e = keep === 'new' && r.problema.status === 422 ? { ...erroDoUsarOriginal(r.problema), noCampo: false } : erroDaCriacao(r.problema);
    recusaDaCriacao(id, planId, e);
  }

  // "Voltar ao produto" (D-PC-88; PC20, parte 2): o item criado no lugar do produto sem foto volta a ele com a foto do
  // celular escolhida em Fotos, com o `content_hash` da tela; a resposta vale como a leitura mais nova, e a recusa (o prazo,
  // a reconferência…) fica na parte "A foto do produto".
  async function voltarAoProduto(id: string, fotoId: string) {
    if (!d || ocupado || decisaoIndo.current) return;
    decisaoIndo.current = true;
    setOcupado(`produto:${id}`);
    setErroDaVoltaNoItem(null);
    const planId = d.plan.id;
    const r = await chamar(() =>
      api.POST('/v1/content/plans/{id}/items/{itemId}/back-to-product', { params: { path: { id: planId, itemId: id } }, body: { content_hash: d.content_hash, photo_id: fotoId } }),
    );
    decisaoIndo.current = false;
    setOcupado(null);
    if (r.ok) {
      aplicar(r.data.detail);
      setMudou(false);
      if (unica) disparar(lerPecas(planId, true));
      avisar(avisoDaVolta(r.data));
      return;
    }
    const e = erroDaVolta(r.problema);
    setErroDaVoltaNoItem({ id, texto: e.texto });
    if (e.reler) {
      disparar(ler(planId, true));
      if (unica) disparar(lerPecas(planId, true));
    }
  }

  // "Continuar, até mais US$ 0,30" (D-PC-79): manda o teto que a faixa mostrou; o segundo toque não sobe duas vezes (409).
  async function continuarCriacao() {
    const teto = d?.plan.cost_cap;
    if (!d || !teto || ocupado || decisaoIndo.current) return;
    decisaoIndo.current = true;
    setOcupado('teto');
    setErroDoTeto(null);
    const planId = d.plan.id;
    const r = await chamar(() => api.POST('/v1/content/plans/{id}/raise-cost-cap', { params: { path: { id: planId } }, body: { cap_usd_micros: teto.cap_usd_micros } }));
    decisaoIndo.current = false;
    setOcupado(null);
    if (r.ok) {
      aplicar(r.data);
      avisar('A criação continua: as peças que esperavam voltaram à fila.');
      return;
    }
    const e = erroDoContinuar(r.problema);
    setErroDoTeto(e.texto);
    if (e.reler) disparar(ler(planId, true));
  }

  // "Tirar o símbolo de IA" e "Pôr o símbolo de volta" (A7, W15g; D-A7-137): troca só qual cópia vai ao post, sem gastar.
  async function mudarSimbolo(id: string, mark: boolean) {
    if (!d || ocupado || decisaoIndo.current) return;
    decisaoIndo.current = true;
    setOcupado(`simbolo-criada:${id}`);
    setErroDaCriacaoNoItem(null);
    const planId = d.plan.id;
    const r = await chamar(() =>
      api.PUT('/v1/content/plans/{id}/items/{itemId}/media-create/mark', { params: { path: { id: planId, itemId: id } }, body: { content_hash: d.content_hash, mark } }),
    );
    decisaoIndo.current = false;
    setOcupado(null);
    if (r.ok) {
      aplicar(r.data);
      avisar(avisoDoSimbolo(mark));
      return;
    }
    recusaDaCriacao(id, planId, erroDaCriacao(r.problema));
  }

  async function pedirAlternativas(id: string) {
    if (!d || ocupado) return;
    setOcupado(`alternativas:${id}`);
    setErroDaTroca(null);
    const r = await chamar(() => api.POST('/v1/content/plans/{id}/items/{itemId}/alternatives', { params: { path: { id: d.plan.id, itemId: id } } }));
    setOcupado(null);
    if (r.ok) {
      aplicar(r.data);
      return;
    }
    const e = erroDaAcao(r.problema);
    setErroDaTroca(e.texto);
    if (e.reler) disparar(ler(d.plan.id, true));
  }

  async function trocar(id: string, alternativa: number): Promise<boolean> {
    if (!d || ocupado) return false;
    setOcupado(`trocar:${id}`);
    setErroDaTroca(null);
    const r = await chamar(() => api.POST('/v1/content/plans/{id}/items/{itemId}/swap', { params: { path: { id: d.plan.id, itemId: id } }, body: { alternative: alternativa } }));
    setOcupado(null);
    if (r.ok) {
      aplicar(r.data);
      setMudou(false);
      if (unica) disparar(lerPecas(d.plan.id, true));
      avisar(`Item trocado. Trocas usadas neste plano: ${r.data.plan.swaps_used} de ${TROCAS_POR_PLANO}.`);
      return true;
    }
    const e = erroDaAcao(r.problema);
    setErroDaTroca(e.texto);
    if (e.reler) disparar(ler(d.plan.id, true));
    return false;
  }

  async function aprovar() {
    if (!d || ocupado) return;
    setOcupado('aprovar');
    setErroDoPlano(null);
    const r = await chamar(() => api.POST('/v1/content/plans/{id}/approve', { params: { path: { id: d.plan.id } }, body: { content_hash: d.content_hash } }));
    setOcupado(null);
    if (r.ok) {
      aplicar(r.data);
      setMudou(false);
      focarEm.current = 'titulo';
      avisar('Calendário aprovado. Nada foi publicado nem gasto.');
      return;
    }
    if (r.problema.code === 'plano-mudou') {
      // O calendário que a pessoa viu não é mais o de agora: a página lê de novo e a faixa pede para conferir.
      setMudou(true);
      focarEm.current = 'titulo';
      disparar(ler(d.plan.id, true));
      return;
    }
    const e = erroDaAcao(r.problema);
    setErroDoPlano(e.texto);
    if (e.reler) disparar(ler(d.plan.id, true));
  }

  // "Aprovar e agendar N itens" (PC13; P51): os itens com a peça pronta que estão na tela, cada um com o `plan_hash` dela.
  async function aprovarEAgendar(prova: Prova): Promise<Decisao> {
    if (!d || ocupado) return { ok: false, texto: 'Espere a ação que está indo terminar.', noCodigo: false };
    if (cargaDasPecas?.tipo !== 'ok') return { ok: false, texto: 'As peças ainda não foram lidas. Espere um instante e tente de novo.', noCodigo: false };
    // Com a decisão de cada item (PC14, parte 2), só vão os aceitos e os editados; o servidor recusa o resto (`MOTIVO_SEM_DECISAO`).
    const enviadas = pecasParaAgendar(cargaDasPecas.r.weeks, decide ? itensDecididos(d.items) : null).slice(0, LIMITE_DE_AGENDAR);
    if (!enviadas.length) return { ok: false, texto: decide ? 'Nenhum item aceito ou editado está pronto para agendar agora. Aceite ou edite os itens com a peça pronta.' : 'Nenhum item está pronto para agendar agora.', noCodigo: false };
    const id = d.plan.id;
    setOcupado('agendar');
    setErroDoPlano(null);
    setRecusados([]);
    setAgendou(null);
    setAceitouTodos(null);
    const r = await chamar(() => api.POST('/v1/content/plans/{id}/approve-and-schedule', { params: { path: { id } }, body: corpoDeAgendar(enviadas, prova) }));
    setOcupado(null);
    if (r.ok) {
      setAgendou(resultadoDeAgendar(r.data));
      setMudou(false);
      focarEm.current = '#p51-apr-t';
      disparar(ler(id, true));
      disparar(lerPecas(id, true));
      return { ok: true };
    }
    const e = erroDeAgendar(r.problema, enviadas);
    setRecusados(e.recusados);
    if (e.reler) {
      disparar(ler(id, true));
      disparar(lerPecas(id, true));
    }
    return { ok: false, texto: e.texto, noCodigo: e.noCodigo };
  }

  async function confirmar(a: 'recusar' | 'cancelar') {
    if (!d || (ocupado && ocupado !== a)) return;
    setOcupado(a);
    setErroDoPlano(null);
    const path = { id: d.plan.id };
    const r = a === 'recusar' ? await chamar(() => api.POST('/v1/content/plans/{id}/reject', { params: { path } })) : await chamar(() => api.POST('/v1/content/plans/{id}/cancel', { params: { path } }));
    setOcupado(null);
    setConfirmando(null);
    if (r.ok) {
      aplicarPlano(r.data);
      setMudou(false);
      focarEm.current = 'titulo';
      avisar(a === 'recusar' ? 'Calendário recusado. Nada foi publicado.' : 'Plano cancelado. Nada foi publicado.');
      return;
    }
    const e = erroDaAcao(r.problema);
    setErroDoPlano(e.texto);
    focarEm.current = a === 'recusar' ? '[data-p47-recusar]' : '[data-p47-cancelar]';
    if (e.reler) disparar(ler(d.plan.id, true));
  }

  function abrirTroca(id: string) {
    reservaTroca.current = document.querySelector<HTMLElement>(`[data-p47-trocar="${id}"]`) ?? titulo.current;
    setAberto(null);
    setErroDaTroca(null);
    setTrocando(id);
  }

  const cabecalhoSimples = (
    <div className="p47-cab">
      <div>
        <h1 id="h-plano" ref={titulo} tabIndex={-1}>
          Calendário de conteúdo
        </h1>
      </div>
    </div>
  );

  // O pedido do dia (PC21, parte 2): cada post do dia lido como o servidor lê (o item e a peça), os dias em que o pedido cabe
  // e os dias com 2 ou mais versões novas prontas. Só para quem decide, no calendário proposto ou no aprovado.
  const decideAqui = decide && podeOperar && (d?.plan.status === 'proposto' || d?.plan.status === 'aprovado');
  // O pedido de alteração (do item e do dia) só liga com o texto novo da Política 7.20 em vigor (§19.13): a função
  // `formas_e_direcao`, como o servidor confere. Sem ela, os botões do pedido não aparecem; "Ficar com esta" e "Ficar com as
  // novas" seguem para o que já foi pedido.
  const pedeAlteracao = d?.forms_and_direction === true;
  const mapaDasPecas = cargaDasPecas?.tipo === 'ok' ? pecasPorItem(cargaDasPecas.r.weeks) : null;
  const postsDoDia = (dia: string): PostDoDia[] =>
    d ? d.items.filter((i) => i.day === dia).map((item) => ({ item, post: postDoPedidoDoDia(item, mapaDasPecas?.get(item.id), d.plan) })) : [];
  const diasQuePedem = new Set(decideAqui && pedeAlteracao && d ? [...new Set(d.items.map((i) => i.day))].filter((dia) => podePedirODia(postsDoDia(dia), d.plan)) : []);
  const comNovas = decideAqui && d ? diasComNovas(d.items) : [];

  let corpo: ReactNode;
  if (!podeVer) {
    corpo = (
      <>
        {cabecalhoSimples}
        <div className="card">
          <Estado icone="lock" titulo="Esta tela é de quem acompanha as campanhas">
            O seu nível nesta empresa não mostra a Agenda nem o plano de conteúdo. Se precisar, peça ao dono da conta.
          </Estado>
        </div>
      </>
    );
  } else if (!planoId || (carga.tipo === 'erro' && carga.id === planoId && (carga.problema.status === 404 || carga.problema.status === 400))) {
    corpo = (
      <>
        {cabecalhoSimples}
        <div className="card">
          <Estado
            icone="calendar"
            titulo="Não encontramos este plano"
            acao={
              <div className="vazio-acoes">
                <Link className="btn" href="/agenda">
                  Ir para a Agenda
                </Link>
              </div>
            }
          >
            O endereço não leva a um plano desta empresa. Os planos de cada marca ficam no cartão do plano de conteúdo, na Agenda.
          </Estado>
        </div>
      </>
    );
  } else if (carga.tipo === 'erro' && carga.id === planoId) {
    corpo = (
      <>
        {cabecalhoSimples}
        <div className="card">
          <Estado
            icone="alert-circle"
            titulo="Não deu para abrir o calendário"
            perigo
            acao={
              <div className="vazio-acoes">
                <button className="btn" type="button" onClick={() => setTentativa((t) => t + 1)}>
                  <Icone nome="refresh" />
                  Tentar de novo
                </button>
              </div>
            }
          >
            {mensagemDe(carga.problema)} Nada foi perdido.
          </Estado>
        </div>
      </>
    );
  } else if (!d) {
    corpo = (
      <>
        {cabecalhoSimples}
        <p className="lite-frase" role="status">
          Abrindo o calendário…
        </p>
      </>
    );
  } else {
    corpo = (
      <CalendarioConteudo
        d={d}
        hoje={hoje}
        agora={agora}
        podeOperar={podeOperar}
        podeAprovar={podeAprovar}
        nomesDosProdutos={nomes && nomes.marca === d.plan.brand_id ? nomes.mapa : SEM_NOMES}
        semana={semana ?? semanaInicial(d.plan, hoje)}
        titulo={titulo}
        ocupado={ocupado}
        mudou={mudou}
        erroDoPlano={erroDoPlano}
        confirmando={confirmando}
        aberto={aberto}
        trocando={trocando}
        aoSemana={setSemana}
        aoAbrir={setAberto}
        aoTrocar={abrirTroca}
        aoTirar={(id) => {
          // Com a decisão de cada item, "Recusar" abre a gaveta do item na parte da recusa (o motivo); sem ela, tira de um clique.
          if (!decide) return disparar(mudarItem(id, 'tirar'));
          setRecusaAberta(id);
          setAberto(id);
        }}
        aoVoltar={(id) => disparar(mudarItem(id, 'voltar'))}
        aoAprovar={() => disparar(aprovar())}
        aoPerguntar={(a) => {
          setErroDoPlano(null);
          setConfirmando(a);
        }}
        aoConfirmar={(a) => disparar(confirmar(a))}
        aoDesistir={() => {
          focarEm.current = confirmando === 'recusar' ? '[data-p47-recusar]' : '[data-p47-cancelar]';
          setConfirmando(null);
        }}
        pecas={comPecas ? (cargaDasPecas ?? { tipo: 'carregando' }) : unica ? cargaDasPecas : null}
        aoTentarPecas={() => setTentativaPecas((t) => t + 1)}
        marcandoFoto={foto.aberto}
        aoMarcarFoto={foto.abrir}
        podeVerFotos={podeVerFotos}
        resultados={resultados}
        ajustes={
          medidasDoPlano?.ajustes
            ? { espera: ajusteQueEspera(medidasDoPlano.ajustes.adjustments, agora), ultimo: medidasDoPlano.ajustes.adjustments[0] ?? null }
            : null
        }
        planejando={planejando}
        aoPlanejarProximo={podeOperar ? () => setPlanejando(true) : undefined}
        sugestoes={
          d.plan.status === 'aprovado' ? (
            <CartaoSugestoes
              key={`sugestoes-${d.plan.brand_id}`}
              brandId={d.plan.brand_id}
              hoje={hoje}
              reserva={titulo}
              {...(escolhida ? { aoComoFoiEscolhido: () => setEscolhaAberta(escolhida) } : {})}
            />
          ) : null
        }
        campanhas={campanhasDoPlano}
        aoComoFoiEscolhido={setEscolhaAberta}
        comoAberto={escolhaAberta !== null}
        aprovacaoUnica={unica}
        agendou={agendou}
        recusados={recusados}
        temApp={temApp}
        temChave={temChave}
        campoCodigo={campoCodigo}
        aoAgendar={aprovarEAgendar}
        {...(decide && podeOperar
          ? {
              aoAceitar: (id: string) => disparar(decidirItem(id, 'aceitar')),
              aoDesfazerAceite: (id: string) => disparar(decidirItem(id, 'desfazer')),
              aoAceitarTodos: () => disparar(aceitarTodos()),
              desfazerAceites: aceitouTodos ? { titulo: aceitouTodos.titulo, texto: aceitouTodos.texto, aoDesfazer: () => disparar(desfazerAceites()) } : null,
            }
          : {})}
        teto={podeOperar && (d.plan.status === 'proposto' || d.plan.status === 'aprovado') ? { continuando: ocupado === 'teto', erro: erroDoTeto, aoContinuar: () => disparar(continuarCriacao()) } : null}
        pedidoDoDia={decideAqui && pedeAlteracao ? { dias: diasQuePedem, aberto: diaAlterando, aoAbrir: setDiaAlterando } : null}
        novasDoDia={
          decideAqui && comNovas.length
            ? {
                dias: comNovas,
                ficando: ocupado?.startsWith('ficar-dia:') ? ocupado.slice('ficar-dia:'.length) : null,
                erro: erroDoDia,
                aoFicar: (dia) => disparar(ficarComAsNovasDoDia(dia)),
              }
            : null
        }
      />
    );
  }

  const itemAberto = d && aberto ? (d.items.find((i) => i.id === aberto) ?? null) : null;
  const pecaAberta = unica && itemAberto && cargaDasPecas?.tipo === 'ok' ? (pecasPorItem(cargaDasPecas.r.weeks).get(itemAberto.id) ?? null) : null;
  const itemTrocando = d && trocando ? (d.items.find((i) => i.id === trocando) ?? null) : null;
  const itemDaFoto = d && foto.aberto ? (d.items.find((i) => i.id === foto.aberto) ?? null) : null;
  const podeMexer = podeOperar && d?.plan.status === 'proposto';
  // Aceitar e editar valem no calendário proposto e no aprovado (tirar e voltar, só no proposto).
  const podeDecidir = decide && podeOperar && (d?.plan.status === 'proposto' || d?.plan.status === 'aprovado');
  const itemEditando = d && editando && podeDecidir ? (d.items.find((i) => i.id === editando && i.status !== 'tirado') ?? null) : null;
  const pecaEditando = itemEditando && cargaDasPecas?.tipo === 'ok' ? (pecasPorItem(cargaDasPecas.r.weeks).get(itemEditando.id) ?? null) : null;
  const itemAlterando = d && alterando && podeDecidir ? (d.items.find((i) => i.id === alterando && i.status !== 'tirado' && !i.change) ?? null) : null;
  const pecaAlterando = itemAlterando && cargaDasPecas?.tipo === 'ok' ? (pecasPorItem(cargaDasPecas.r.weeks).get(itemAlterando.id) ?? null) : null;
  const acaoDaIa = (id: string): AcaoDaIa | null => {
    for (const a of ['nivel', 'refazer', 'new', 'previous'] as const) if (ocupado === `${a}:${id}`) return a;
    return null;
  };
  const ocupadoNaGaveta = (id: string): 'aceitar' | 'desfazer' | 'recusar' | 'voltar' | 'original' | 'ia' | null => {
    for (const a of ['aceitar', 'desfazer', 'recusar', 'voltar', 'original'] as const) if (ocupado === `${a}:${id}`) return a;
    // O pedido do dia e o "Ficar com as novas" seguram a gaveta inteira até a resposta.
    const doDia = !!ocupado && (ocupado.startsWith('dia:') || ocupado.startsWith('ficar-dia:'));
    return acaoDaIa(id) || acaoDaCriacao(id) || ocupado === `produto:${id}` || acaoDaAlteracao(id) || ocupado === `alterar:${id}` || doDia ? 'ia' : null;
  };
  const doDiaDaGaveta = (item: { id: string; day: string }): DoDiaDaGaveta | null =>
    d && decideAqui
      ? {
          podePedir: diasQuePedem.has(item.day),
          pedindo: diaAlterando === item.day,
          aoPedir: () => setDiaAlterando(item.day),
          novas: novasDoDia(d.items, item.day),
          ficando: ocupado === `ficar-dia:${item.day}`,
          erro: erroDoDia?.dia === item.day ? erroDoDia.texto : null,
          aoFicar: () => disparar(ficarComAsNovasDoDia(item.day)),
        }
      : null;
  const acaoDaAlteracao = (id: string): 'new' | 'previous' | null => (ocupado === `change-new:${id}` ? 'new' : ocupado === `change-previous:${id}` ? 'previous' : null);
  const alteracaoDaGaveta = (id: string): AlteracaoDaGaveta | null =>
    d && decide
      ? {
          ocupado: acaoDaAlteracao(id),
          erro: erroDaAlteracaoNoItem?.id === id ? erroDaAlteracaoNoItem.texto : null,
          aoEscolher: (keep) => disparar(escolherAlteracao(id, keep)),
        }
      : null;
  const acaoDaCriacao = (id: string): AcaoDaCriacao | null => {
    if (ocupado === `criar:${id}`) return 'criar';
    for (const a of ['new', 'previous', 'simbolo'] as const) if (ocupado === `${a}-criada:${id}`) return a;
    return null;
  };
  const criarDaGaveta = (id: string): CriarComIaDaGaveta | null =>
    d && decide
      ? {
          planoId: d.plan.id,
          ehDono: pode('ia_chave.gerenciar'),
          pro: modo === 'pro',
          ocupado: acaoDaCriacao(id),
          erro: erroDaCriacaoNoItem?.id === id ? { texto: erroDaCriacaoNoItem.texto, noCampo: erroDaCriacaoNoItem.noCampo } : null,
          aoCriar: (pedido) => criarMidia(id, pedido),
          aoEscolher: (keep) => disparar(escolherMidiaCriada(id, keep)),
          aoSimbolo: (mark) => disparar(mudarSimbolo(id, mark)),
        }
      : null;
  const fotoDaGaveta = (id: string): FotoDoCelularDaGaveta | null =>
    d && decide
      ? {
          custo: custoDosAjustes(graphDaMarca),
          voltando: ocupado === `produto:${id}`,
          erro: erroDaVoltaNoItem?.id === id ? erroDaVoltaNoItem.texto : null,
          aoVoltar: (fotoId) => disparar(voltarAoProduto(id, fotoId)),
        }
      : null;
  const iaDaGaveta = (id: string): IaNaMidiaDaGaveta | null =>
    d && decide
      ? {
          plano: d.plan,
          graph: graphDaMarca,
          pro: modo === 'pro',
          ocupado: acaoDaIa(id),
          erro: erroDaIa?.id === id ? { texto: erroDaIa.texto, noCampo: erroDaIa.noCampo } : null,
          aoMudarNivel: (nivel) => disparar(mudarNivel(id, nivel)),
          aoRefazer: (texto) => refazerMidia(id, texto),
          aoEscolher: (keep) => disparar(escolherMidia(id, keep)),
        }
      : null;

  return (
    <section aria-labelledby="h-plano">
      <Link className="btn btn--sm btn--ghost p47-volta" href="/agenda">
        <Icone nome="chevron-left" pequeno />
        Agenda
      </Link>
      {corpo}
      {d && itemAberto && (
        <GavetaDoItem
          key={`gaveta-${itemAberto.id}`}
          item={itemAberto}
          plano={d.plan}
          hoje={hoje}
          nomesDosProdutos={nomes && nomes.marca === d.plan.brand_id ? nomes.mapa : SEM_NOMES}
          podeMexer={podeMexer}
          podeAprovar={podeAprovar}
          reserva={titulo}
          aoFechar={() => {
            setAberto(null);
            setRecusaAberta(null);
            setEditando(null);
            setErroDoOriginal(null);
            setErroDaIa(null);
            setErroDaCriacaoNoItem(null);
            setErroDaVoltaNoItem(null);
            setAlterando(null);
            setErroDaAlteracaoNoItem(null);
          }}
          podeVerFotos={podeVerFotos}
          erroDoOriginal={erroDoOriginal?.id === itemAberto.id ? erroDoOriginal.texto : null}
          iaNaMidia={iaDaGaveta(itemAberto.id)}
          criarComIa={criarDaGaveta(itemAberto.id)}
          fotoDoCelular={fotoDaGaveta(itemAberto.id)}
          aoTrocar={abrirTroca}
          aoTirar={(id) => disparar(mudarItem(id, 'tirar'))}
          aoVoltar={(id) => disparar(mudarItem(id, 'voltar'))}
          // A recusa com o motivo vale com a função ligada ou não (o servidor guarda o motivo sempre; PC14, parte 1).
          {...(podeMexer ? { aoRecusar: recusar, recusar: recusaAberta === itemAberto.id } : {})}
          ocupado={ocupadoNaGaveta(itemAberto.id)}
          {...(decide
            ? {
                decide: true,
                podeDecidir,
                podeAceitar: podeDecidir && podeAceitar(itemAberto, pecaAberta),
                podeDesfazer: podeDecidir && podeDesfazerAceite(itemAberto, pecaAberta),
                aoAceitar: (id: string) => disparar(decidirItem(id, 'aceitar')),
                aoDesfazerAceite: (id: string) => disparar(decidirItem(id, 'desfazer')),
                aoEditar: (id: string) => setEditando(id),
                editando: editando === itemAberto.id,
                aoUsarOriginal: (id: string, originalId: string) => disparar(usarOriginal(id, originalId)),
                ...(pedeAlteracao ? { aoPedirAlteracao: (id: string) => setAlterando(id) } : {}),
                alterando: alterando === itemAberto.id,
                alteracao: alteracaoDaGaveta(itemAberto.id),
                doDia: doDiaDaGaveta(itemAberto),
              }
            : {})}
          resultado={
            resultados?.get(itemAberto.id) && medidasDoPlano?.relatorio
              ? { entrada: resultados.get(itemAberto.id)!, limite: medidasDoPlano.relatorio.threshold_pct, agora }
              : null
          }
          peca={pecaAberta}
          agora={agora}
        />
      )}
      {/* "Editar" abre por cima da gaveta (depois dela no DOM): o Esc fecha só o de cima. */}
      {d && itemEditando && (
        <DialogoEditar
          key={`editar-${itemEditando.id}`}
          item={itemEditando}
          peca={pecaEditando}
          plano={d.plan}
          hash={d.content_hash}
          podeVerFotos={podeVerFotos}
          hoje={hoje}
          aoFechar={() => setEditando(null)}
          aoSalvar={(corpo) => editar(itemEditando.id, corpo)}
        />
      )}
      {/* "Pedir alteração" (PC21) também abre por cima da gaveta. */}
      {d && itemAlterando && (
        <DialogoAlterar
          key={`alterar-${itemAlterando.id}`}
          item={itemAlterando}
          plano={d.plan}
          pecaPronta={pecaAlterando?.status === 'pronta'}
          graph={graphDaMarca}
          aoFechar={() => setAlterando(null)}
          aoPedir={(corpo) => pedirAlteracao(itemAlterando.id, corpo)}
        />
      )}
      {/* "Pedir alteração do dia" (PC21, parte 2): do cabeçalho do dia ou por cima da gaveta. */}
      {d && diaAlterando && decideAqui && (
        <DialogoAlterarDia
          key={`dia-${diaAlterando}`}
          dia={diaAlterando}
          posts={postsDoDia(diaAlterando)}
          plano={d.plan}
          graph={graphDaMarca}
          reserva={titulo}
          aoFechar={() => setDiaAlterando(null)}
          aoPedir={(corpo) => pedirAlteracaoDoDia(diaAlterando, corpo)}
        />
      )}
      {d && planejando && podeOperar && (
        <DialogoPlanejar
          key={`planejar-${d.plan.id}`}
          brandId={d.plan.brand_id}
          hoje={hoje}
          vigente={d.plan}
          base={null}
          podeVerMarca={podeVerMarca}
          podeVerFotos={podeVerFotos}
          criacaoIa={d.creation_ai === true}
          storiesLigados={d.stories_enabled === true}
          formasLigadas={d.forms_and_direction === true}
          ultimo={d.plan}
          reserva={titulo}
          aoFechar={() => setPlanejando(false)}
          aoPedir={() => {
            focarEm.current = 'titulo';
            avisar('Plano pedido. O Estrategista está montando o calendário das próximas semanas; ele aparece no cartão do plano, na Agenda.');
            disparar(ler(d.plan.id, true));
          }}
        />
      )}
      {d && itemTrocando && podeMexer && (
        <GavetaTrocar
          key={`trocar-${itemTrocando.id}`}
          item={itemTrocando}
          plano={d.plan}
          hoje={hoje}
          ocupado={ocupado === `alternativas:${itemTrocando.id}` ? 'alternativas' : ocupado === `trocar:${itemTrocando.id}` ? 'trocar' : null}
          erro={erroDaTroca}
          reserva={reservaTroca}
          aoFechar={() => {
            setTrocando(null);
            setErroDaTroca(null);
          }}
          aoPedir={() => pedirAlternativas(itemTrocando.id)}
          aoTrocar={(alt) => trocar(itemTrocando.id, alt)}
        />
      )}
      {d && escolhaAberta && campanhasDoPlano?.highlight && (
        <GavetaDaEscolha
          key={`escolha-${escolhaAberta.week_start}`}
          h={campanhasDoPlano.highlight}
          escolha={escolhaAberta}
          semanaDe={(dia) => semanasDoPlano(d.plan).find((s) => s.de <= dia && dia <= s.ate)?.n ?? 1}
          fuso={campanhasDoPlano.timezone}
          reserva={titulo}
          aoFechar={() => setEscolhaAberta(null)}
        />
      )}
      {d && itemDaFoto && (
        <GavetaFotoQueChegou
          key={`foto-${itemDaFoto.id}`}
          item={itemDaFoto}
          fotos={foto.fotos}
          ocupado={foto.ocupado}
          erro={foto.erro}
          reserva={titulo}
          aoFechar={foto.aoFechar}
          aoTentar={foto.tentar}
          aoMarcar={foto.marcar}
        />
      )}
    </section>
  );
}

const SEM_NOMES: ReadonlyMap<string, string> = new Map();
