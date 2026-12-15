'use client';

import type { ContentAiLevel, ContentPlan, ContentPlanAiShare, ContentPlanForm } from '@liame/contracts';
import { type FormEvent, type ReactNode, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { Icone } from '@/components/ui/icone';
import { useDialogo } from '@/components/ui/use-dialogo';
import { api, chamar, mensagemDe } from '@/lib/api';
import { disparar } from '@/lib/disparar';
import {
  ATALHOS_DO_INTERVALO,
  type CampoDoPedido,
  type CamposDoPedido,
  conferirPedido,
  corpoDoPedido,
  type Destaque,
  diaCurto,
  diasDoPeriodo,
  erroDoPedido,
  type ErrosDoPedido,
  FORMATO_NO_MIX,
  FORMATOS,
  fimMaximo,
  inicioMinimo,
  MAXIMO_POR_SEMANA,
  OBJETIVOS,
  type Objetivo,
  ORDEM_DOS_CAMPOS,
  ORDEM_DOS_OBJETIVOS,
  pedidoInicial,
  semStoriesSeDesligados,
  STORIES_DESLIGADOS_NA_LINHA,
  textoDoIntervalo,
  textoDoMix,
} from './textos';
import { somaDias } from '@/components/agenda/textos';
import { CampoDaDirecaoDoPlano, useDirecaoDoPedido } from './campo-da-direcao';
import { CampoDasContas } from './campo-das-contas';
import { CampoDasFormas } from './campo-das-formas';
import { type CargaDaConferencia, ConferenciaDoMaterial } from './conferencia-do-material';
import { contasIniciais, type ErrosDasContas, errosDasContas } from './contas-de-referencia-textos';
import { CONFIRA_A_LEITURA, conferirDirecao, erroDaDirecao, LEITURA_NAO_SAIU_AO_PEDIR, leituraVale } from './direcao-textos';
import { corpoDasFormas, criaDoZero, ERRO_SEM_FORMA, erroDaForma, formasDoPedido, fraseDaCriacao, type GraphDasFormas, motivoSemFonte, numeroDaForma } from './formas-textos';
import { ERRO_SEM_NIVEL, erroDoNivel, opcoesDoNivel } from './ia-na-midia-textos';
import { chaveDaConferencia, enderecoDoEnvio, escolhaDoMaterial, faltaMaterial, pedidoDaConferencia, type SaidaDoMaterial } from './material-textos';
import { type CargaDaMeta, dicaDaMeta, METRICA_DO_OBJETIVO, UNIDADE_DA_META, valorDaProposta } from './meta-textos';

// A gaveta "Planejar conteúdo" (P47, estados 5 a 7; D-PC-4, D-PC-20 e D-PC-21): o período (de hoje em diante, até 31 dias,
// pelo seletor nativo), o objetivo, o destaque opcional (um produto do ranking do Regem, uma oferta de Minha marca ou um
// evento), quantos de cada formato por semana com − e +, o teto por dia e onde sai. "Pedir o plano" cria o pedido
// (`POST /v1/content/plans`): o Estrategista monta o calendário depois, e nada sai sem aprovação. A conferência adianta o
// que o servidor recusaria; cada recusa dele volta ao campo certo.
//
// A conferência do material (P51; PC12, parte 2; D-PC-70): com o período e o mix fechados, a gaveta pede
// `POST /v1/content/plans/material-check` depois de uma espera (nada a cada clique do − e do +), e só a resposta da leitura
// mais nova vale (V64). Faltando material, "Como seguir" dá as três saídas; o erro da conferência não impede pedir o plano.
//
// As contas de referência (PC16, parte 1; P51; D-PC-68): só com a função `criacao_ia`, o campo do P51 (`CampoDasContas`)
// por último, começando das contas do "Pedir de novo" ou do último pedido; vão em `reference_accounts`, e a recusa do
// servidor (422 `contas-de-referencia`, 409 `funcao-desligada`) volta a cada conta.
//
// O nível de IA no material (PC15, parte 2; P51; D-PC-71): só com a função `criacao_ia`, "Como a IA pode usar o seu
// material?" com as duas respostas, nenhuma marcada, e o custo de cada uma (a franquia do DMS Graph lida em
// `GET /v1/dms-graph` por quem vê Fotos). A escolha é obrigatória e vai em `ai_level`; sem a função, o campo não aparece e
// o servidor grava "Só os originais". A recusa do servidor no nível (409 `funcao-desligada`) volta ao campo.
//
// As formas e a direção (PC18; P51 v3; D-PC-83 a D-PC-96): com a função `formas_e_direcao` (e a `criacao_ia`), "Como criar
// as peças?" com as cinco formas toma o lugar dos dois níveis, nenhuma marcada, cada uma com o custo pela conta do contrato
// sobre a conferência do material (`CampoDasFormas`); e "A direção do plano" (opcional; `CampoDaDirecaoDoPlano`): o texto, os
// modelos da marca e "O que o Liame entendeu". Pedir o plano com a direção ainda sem a leitura deste texto lê primeiro,
// mostra a lista e para (D-PC-91); o corpo leva `ai_level`, `ai_share`, `ai_adjust_originals` e a direção com a leitura.
//
// A meta (D-PC-15; P47, "A meta"): a gaveta lê `GET /v1/content/plans/goal-proposal` (uma proposta por objetivo: a média
// das 4 últimas semanas da conta mais 20%, com a fonte) e preenche o campo vazio; trocar o objetivo preenche de novo. Sem a
// proposta (sem 4 semanas de dado, sem o Instagram, a leitura que falhou), a dica diz por quê e a pessoa escreve.

/** A espera antes de pedir a conferência de novo (a mesma dos campos que leem enquanto a pessoa mexe). */
const ESPERA_DA_CONFERENCIA_MS = 350;
const SEM_ERROS_NAS_CONTAS: ErrosDasContas = { campo: null, porConta: {} };

type Props = {
  brandId: string;
  /** Hoje no fuso da empresa (`AAAA-MM-DD`). */
  hoje: string;
  /** O plano aprovado no ar: o próximo começa no dia seguinte ao fim dele (D-PC-20). */
  vigente: ContentPlan | null;
  /** "Pedir de novo": o pedido do plano que falhou, para começar dele. */
  base: ContentPlan | null;
  /** Vê Minha marca (`dossie.ver`): os produtos do ranking e as ofertas de Minha marca para o destaque. */
  podeVerMarca: boolean;
  /** A função `criacao_ia` (PC16, parte 1): só com ela a gaveta mostra "Contas de referência" e "Como a IA pode usar o seu material?". */
  criacaoIa?: boolean;
  /**
   * A função `stories` (D-PC-95, a PC17): sem ela, os Stories ficam em 0 e desligados, com a frase do P51, e o servidor
   * recusa o pedido com Story (422 `stories-desligados`). Ausente vale ligada (a gaveta de antes).
   */
  storiesLigados?: boolean;
  /**
   * A função `formas_e_direcao` (PC18; §19.2 e §19.6): com ela e com a `criacao_ia`, "Como criar as peças?" com as cinco
   * formas toma o lugar dos dois níveis; com ela, a gaveta mostra "A direção do plano". Ausente vale desligada.
   */
  formasLigadas?: boolean;
  /** Vê Fotos (`fotos.ver`): só então a gaveta lê a situação do DMS Graph (a franquia) para o custo dos ajustes. */
  podeVerFotos?: boolean;
  /** O último plano pedido da marca: o pedido novo começa das contas de referência dele. */
  ultimo?: ContentPlan | null;
  reserva?: RefObject<HTMLElement | null>;
  aoFechar: () => void;
  aoPedir: (plano: ContentPlan) => void;
};

type Opcoes = { produtos: Array<{ code: string; name: string }> | null; ofertas: string[] | null };

export function DialogoPlanejar({
  brandId,
  hoje,
  vigente,
  base,
  podeVerMarca,
  criacaoIa = false,
  storiesLigados = true,
  formasLigadas = false,
  podeVerFotos = false,
  ultimo = null,
  reserva,
  aoFechar,
  aoPedir,
}: Props) {
  const ids = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  const { ref, fechar, devolverFoco } = useDialogo({ focoInicial: titulo, reserva });
  const [campos, setCampos] = useState<CamposDoPedido>(() => pedidoInicial(hoje, vigente, base, storiesLigados));
  const [erros, setErros] = useState<ErrosDoPedido>({});
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [focoEm, setFocoEm] = useState<CampoDoPedido | 'geral' | 'contas' | 'nivel' | 'forma' | 'direcao' | 'guardar' | 'leitura' | null>(null);
  // As cinco formas (PC18; D-PC-83): só com a `criacao_ia` e a `formas_e_direcao`; nenhuma vem marcada. A parte da forma 4
  // começa em "Metade" (D-PC-85) e "Ajustar também os originais", desmarcado.
  const comFormas = criacaoIa && formasLigadas;
  const [forma, setForma] = useState<ContentPlanForm | null>(null);
  const [parte, setParte] = useState<ContentPlanAiShare>(50);
  const [ajustar, setAjustar] = useState(false);
  const [erroForma, setErroForma] = useState<string | null>(null);
  // A direção do plano (PC18; D-PC-91 a D-PC-93): só com a `formas_e_direcao`.
  const dir = useDirecaoDoPedido({ brandId, ligada: formasLigadas });
  // As contas de referência (PC16, parte 1): as do "Pedir de novo" ou as do último pedido; as recusas do servidor por conta.
  const [contas, setContas] = useState<string[]>(() => (criacaoIa ? contasIniciais(base, ultimo) : []));
  const [errosContas, setErrosContas] = useState<ErrosDasContas>(SEM_ERROS_NAS_CONTAS);
  // O nível de IA no material (PC15, parte 2; D-PC-71): nenhum vem marcado, nem no "Pedir de novo" (o nível que mexe na
  // mídia nunca começa sozinho); a situação do DMS Graph dá o custo de "Ajustes com IA".
  const [nivel, setNivel] = useState<ContentAiLevel | null>(null);
  const [erroNivel, setErroNivel] = useState<string | null>(null);
  const [graph, setGraph] = useState<GraphDasFormas>(null);
  const [enviando, setEnviando] = useState(false);
  const [opcoes, setOpcoes] = useState<Opcoes>({ produtos: null, ofertas: null });
  const [lidas, setLidas] = useState(!podeVerMarca);
  // A proposta da meta e a tentativa ("Tentar de novo" lê outra vez).
  const [cargaDaMeta, setCargaDaMeta] = useState<CargaDaMeta>({ estado: 'lendo' });
  const [tentativaDaMeta, setTentativaDaMeta] = useState(0);
  /** O pedido foi criado: o foco vai ao cartão do plano (quem chama), e não volta ao botão que abriu, que sumiu. */
  const pediu = useRef(false);
  // A conferência do material: a saída escolhida (o padrão é montar e pedir), a última resposta com a chave do pedido que
  // a gerou, "Tentar de novo" e a volta do envio de Fotos (lê de novo), e a recusa por falta de material.
  const [saida, setSaida] = useState<SaidaDoMaterial>('montar_e_pedir');
  const [conferida, setConferida] = useState<{ chave: string; carga: CargaDaConferencia } | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const [abriuFotos, setAbriuFotos] = useState(false);
  const [semMaterial, setSemMaterial] = useState(false);
  const foiAFotos = useRef(false);
  const leitura = useRef(0);
  const pedidoDoMaterial = pedidoDaConferencia(campos, brandId, { hoje, vigente });
  const chaveDoMaterial = pedidoDoMaterial ? `${chaveDaConferencia(pedidoDoMaterial)}#${tentativa}` : null;
  const carga: CargaDaConferencia = !chaveDoMaterial ? { tipo: 'parado' } : conferida?.chave === chaveDoMaterial ? conferida.carga : { tipo: 'lendo' };
  /** Falta material na conferência de agora: só então "Como seguir" aparece e a saída escolhida vale. */
  const comFalta = carga.tipo === 'ok' && carga.c.totals.missing > 0;
  const saidaNaTela: SaidaDoMaterial = comFalta ? saida : 'montar_e_pedir';

  // Os produtos do ranking e as ofertas de Minha marca, para o destaque. Sem elas (sem a permissão, sem o Regem, sem
  // oferta), a opção fica desligada e diz por quê; o resto do pedido segue.
  useEffect(() => {
    if (!podeVerMarca) return;
    let vale = true;
    disparar(
      Promise.all([
        chamar(() => api.GET('/v1/content/products', { params: { query: { brand_id: brandId } } })),
        chamar(() => api.GET('/v1/brand-dossier', { params: { query: { brand_id: brandId } } })),
      ]).then(([p, d]) => {
        if (!vale) return;
        setOpcoes({
          produtos: p.ok && p.data.ranking ? p.data.ranking.products.map((x) => ({ code: x.code, name: x.name })) : null,
          ofertas: d.ok ? d.data.content.offers.items : null,
        });
        setLidas(true);
      }),
    );
    return () => {
      vale = false;
    };
  }, [brandId, podeVerMarca]);

  // A proposta da meta: a resposta que chega preenche o campo só se ele está vazio (o que a pessoa escreveu fica); a
  // leitura que perdeu a vez (a gaveta fechou, outra tentativa) não muda nada.
  useEffect(() => {
    let vale = true;
    disparar(
      chamar(() => api.GET('/v1/content/plans/goal-proposal', { params: { query: { brand_id: brandId } } })).then((r) => {
        if (!vale) return;
        const carga: CargaDaMeta = r.ok ? { estado: 'pronta', r: r.data } : { estado: 'erro', mensagem: mensagemDe(r.problema) };
        setCargaDaMeta(carga);
        setCampos((c) => (c.meta.trim() ? c : { ...c, meta: valorDaProposta(carga, c.objetivo) }));
      }),
    );
    return () => {
      vale = false;
    };
  }, [brandId, tentativaDaMeta]);

  // A conferência do material, depois da espera: a leitura que perdeu a vez (o período ou o mix mudou, a gaveta fechou)
  // não muda nada (V64). A chave leva o período, o mix e a tentativa: o mesmo pedido não lê de novo.
  useEffect(() => {
    if (!chaveDoMaterial || !pedidoDoMaterial) return;
    const minha = ++leitura.current;
    const corpo = pedidoDoMaterial;
    const espera = setTimeout(() => {
      disparar(
        chamar(() => api.POST('/v1/content/plans/material-check', { body: corpo })).then((r) => {
          if (minha !== leitura.current) return;
          setConferida({ chave: chaveDoMaterial, carga: r.ok ? { tipo: 'ok', c: r.data } : { tipo: 'erro', problema: r.problema } });
        }),
      );
    }, ESPERA_DA_CONFERENCIA_MS);
    return () => {
      clearTimeout(espera);
      leitura.current += 1;
    };
    // O pedido sai da chave (o mesmo período e o mesmo mix dão a mesma chave).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveDoMaterial]);

  // A volta do envio de Fotos (outra aba): a conferência lê de novo e a saída volta ao padrão.
  useEffect(() => {
    function voltou() {
      if (!foiAFotos.current || document.visibilityState !== 'visible') return;
      foiAFotos.current = false;
      setAbriuFotos(false);
      setSemMaterial(false);
      setErroGeral(null);
      setSaida('montar_e_pedir');
      setTentativa((t) => t + 1);
    }
    document.addEventListener('visibilitychange', voltou);
    window.addEventListener('focus', voltou);
    return () => {
      document.removeEventListener('visibilitychange', voltou);
      window.removeEventListener('focus', voltou);
    };
  }, []);

  // A situação do DMS Graph (a ligação e a franquia), só com a função e com a permissão de Fotos; a leitura que falha deixa
  // o custo sem a franquia (o servidor confere de novo antes de gastar).
  useEffect(() => {
    if (!criacaoIa || !podeVerFotos) return;
    let vale = true;
    disparar(
      chamar(() => api.GET('/v1/dms-graph')).then((r) => {
        if (vale && r.ok) setGraph(r.data);
      }),
    );
    return () => {
      vale = false;
    };
  }, [criacaoIa, podeVerFotos]);

  // O campo com problema recebe o foco depois do desenho (V86): o primeiro na ordem da gaveta, ou o aviso do topo.
  useEffect(() => {
    if (!focoEm || enviando) return;
    const raiz = ref.current;
    const alvo = focoEm === 'geral' ? raiz?.querySelector<HTMLElement>('[data-campo="geral"]') : raiz?.querySelector<HTMLElement>(`[data-campo="${focoEm}"]`);
    (alvo ?? raiz?.querySelector<HTMLElement>('[data-campo="geral"]'))?.focus();
    setFocoEm(null);
  }, [focoEm, enviando, ref]);

  const minimo = inicioMinimo(hoje, vigente);
  const temProdutos = !!opcoes.produtos?.length;
  const temOfertas = !!opcoes.ofertas?.length;
  const produtoObrigatorio = campos.objetivo === 'produto' && temProdutos;

  function mudar(parcial: Partial<CamposDoPedido>, limpar: CampoDoPedido[] = []) {
    setCampos((c) => ({ ...c, ...parcial }));
    setErroGeral(null);
    setSemMaterial(false);
    if (limpar.length) setErros((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !limpar.includes(k as CampoDoPedido))));
  }

  function escolherObjetivo(o: Objetivo) {
    // O objetivo traz o mix sugerido dele (R3) e a meta proposta na métrica dele; "Divulgar um produto" já marca o destaque
    // do produto (o P47).
    const destaque: Destaque = o === 'produto' && temProdutos ? 'produto' : campos.objetivo === 'produto' && campos.destaque === 'produto' ? 'nenhum' : campos.destaque;
    mudar({ objetivo: o, mix: semStoriesSeDesligados({ ...OBJETIVOS[o].mix }, storiesLigados), destaque, meta: valorDaProposta(cargaDaMeta, o) }, ['objetivo', 'mix', 'produto', 'oferta', 'evento', 'meta']);
  }

  function lerAMetaDeNovo() {
    setCargaDaMeta({ estado: 'lendo' });
    setTentativaDaMeta((t) => t + 1);
  }

  function atalho(dias: number) {
    const inicio = campos.inicio && campos.inicio >= minimo ? campos.inicio : minimo;
    mudar({ inicio, fim: somaDias(inicio, dias - 1) }, ['inicio', 'fim']);
  }

  function mudarMix(f: (typeof FORMATOS)[number], d: number) {
    const n = Math.min(MAXIMO_POR_SEMANA[f], Math.max(0, campos.mix[f] + d));
    mudar({ mix: { ...campos.mix, [f]: n } }, ['mix']);
  }

  /** A forma do pedido: escolhida, e com a fonte para criar quando é uma das formas 3 a 5 (a conferência de agora). */
  function problemaDaForma(): string | null {
    if (!forma) return ERRO_SEM_FORMA;
    if (!criaDoZero(forma) || carga.tipo !== 'ok') return null;
    const cf = formasDoPedido(carga.c, graph, { parte, ajustar, direcao: !!dir.texto.trim() }).formas[forma];
    return cf.disponivel ? null : `A forma ${numeroDaForma(forma)} ficou desligada: ${motivoSemFonte(carga.c.creation ?? null, graph)}`;
  }

  /** "Mandar o material agora": o envio de Fotos da marca em outra aba; na volta, a conferência lê de novo. */
  function mandarMaterial() {
    foiAFotos.current = true;
    setAbriuFotos(true);
    window.open(enderecoDoEnvio(brandId), '_blank', 'noopener');
  }

  async function pedir(e: FormEvent) {
    e.preventDefault();
    if (enviando) return;
    const problemas = conferirPedido(campos, { hoje, vigente, storiesLigados });
    // Com a função, o nível é escolha obrigatória (D-PC-71): conferido junto com os outros campos; o foco vai ao primeiro
    // na ordem da gaveta (o nível vem depois da meta). Com as cinco formas (PC18), a forma toma o lugar do nível: também
    // obrigatória, e a forma 3 a 5 que ficou sem a fonte (a conferência leu de novo) pede outra.
    const semNivel = criacaoIa && !comFormas && !nivel;
    setErroNivel(semNivel ? ERRO_SEM_NIVEL : null);
    const naForma = comFormas ? problemaDaForma() : null;
    setErroForma(naForma);
    const naDirecao = formasLigadas ? conferirDirecao(dir) : null;
    dir.setErro(naDirecao);
    if (Object.keys(problemas).length || semNivel || naForma || naDirecao) {
      setErros(problemas);
      setErroGeral(null);
      setFocoEm(ORDEM_DOS_CAMPOS.find((k) => problemas[k]) ?? (semNivel ? 'nivel' : naForma ? 'forma' : naDirecao ? naDirecao.campo : 'geral'));
      return;
    }
    setErros({});
    setErroGeral(null);
    setSemMaterial(false);
    if (saidaNaTela === 'mandar') return mandarMaterial();
    // A saída que depende da conferência espera a resposta dela: a escolha não some calada (V86).
    if (saida !== 'montar_e_pedir' && carga.tipo === 'lendo') {
      setErroGeral('A conferência do material ainda está lendo. Espere a resposta para seguir com a saída escolhida.');
      setFocoEm('geral');
      return;
    }
    setEnviando(true);
    // A direção ainda sem leitura deste texto (ou a leitura que venceu): o Liame lê primeiro, mostra a lista e para; a
    // pessoa confere e pede de novo (D-PC-91). A leitura que não sai segura o pedido com a direção: tirar a direção libera.
    if (formasLigadas && dir.texto.trim() && !leituraVale(dir.leitura, dir.texto, new Date())) {
      const lida = await dir.ler(pedidoDoMaterial);
      setEnviando(false);
      if (lida === 'lida') {
        dir.setAviso(CONFIRA_A_LEITURA);
        setFocoEm('leitura');
      } else if (lida === 'nao_saiu') {
        dir.setErro({ campo: 'direcao', texto: LEITURA_NAO_SAIU_AO_PEDIR });
        setFocoEm('direcao');
      }
      return;
    }
    setErrosContas(SEM_ERROS_NAS_CONTAS);
    const corpo = {
      ...corpoDoPedido(campos, brandId, opcoes.produtos ?? []),
      material_choice: escolhaDoMaterial(saida, comFalta),
      ...(criacaoIa && contas.length ? { reference_accounts: contas } : {}),
      ...(criacaoIa && !comFormas && nivel ? { ai_level: nivel } : {}),
      ...(comFormas && forma ? corpoDasFormas(forma, parte, ajustar) : {}),
      ...(formasLigadas ? dir.corpo(new Date()) : {}),
    };
    const r = await chamar(() => api.POST('/v1/content/plans', { body: corpo }));
    setEnviando(false);
    if (r.ok) {
      // Fecha antes do desenho do cartão novo: com a gaveta ainda aberta, o foco não sai dela (o resto da página é inerte).
      pediu.current = true;
      fechar();
      aoPedir(r.data);
      return;
    }
    // Sem material para nenhum post, com "Montar com o que tem": a frase do servidor e a saída "Mandar o material agora".
    if (faltaMaterial(r.problema)) {
      setSemMaterial(true);
      setErroGeral(r.problema.detail ?? r.problema.title);
      setFocoEm('geral');
      return;
    }
    // A recusa das contas de referência: cada uma na conta dela (pela posição do que foi enviado), e nada foi salvo.
    const dasContas = errosDasContas(r.problema);
    if (dasContas) {
      setErrosContas(dasContas);
      setErroGeral(r.problema.detail ?? r.problema.title);
      setFocoEm('contas');
      return;
    }
    // A recusa das formas (a função desligada no meio do caminho, a parte, o "Ajustar também os originais"): no campo
    // delas, e nada foi salvo.
    const daForma = comFormas ? erroDaForma(r.problema) : null;
    if (daForma) {
      setErroForma(daForma);
      setFocoEm('forma');
      return;
    }
    // A recusa do nível (a função desligada no meio do caminho): no campo dele, e nada foi salvo.
    const doNivel = comFormas ? null : erroDoNivel(r.problema);
    if (doNivel) {
      setErroNivel(doNivel);
      setFocoEm('nivel');
      return;
    }
    // A recusa da direção (a leitura que não vale mais, o modelo que sumiu, o nome repetido, os modelos no limite): no
    // campo dela, e nada foi salvo. Sem a leitura que vale, o próximo "Pedir o plano" lê de novo.
    const daDirecao = formasLigadas ? erroDaDirecao(r.problema) : null;
    if (daDirecao) {
      if (daDirecao.campo === 'modelo') dir.setModelo(null);
      if (daDirecao.lerDeNovo) dir.esquecerLeitura();
      dir.setErro({ campo: daDirecao.campo, texto: daDirecao.texto });
      setFocoEm(daDirecao.campo === 'guardar' ? 'guardar' : 'direcao');
      return;
    }
    const recusa = erroDoPedido(r.problema, corpo, vigente);
    if (recusa.campo) {
      setErros({ [recusa.campo]: recusa.texto });
      setFocoEm(recusa.campo);
    } else {
      setErroGeral(recusa.texto);
      setFocoEm('geral');
    }
  }

  const nErros = Object.keys(erros).length + (erroNivel ? 1 : 0) + (erroForma ? 1 : 0) + (dir.erro ? 1 : 0);
  const invalido = (k: CampoDoPedido) => (erros[k] ? true : undefined);
  const erroId = (k: CampoDoPedido) => `${ids}-e-${k}`;
  const descrito = (k: CampoDoPedido, ...outros: string[]) => [...outros, ...(erros[k] ? [erroId(k)] : [])].join(' ') || undefined;
  const erroDe = (k: CampoDoPedido): ReactNode =>
    erros[k] ? (
      <p className="campo-erro" id={erroId(k)}>
        {erros[k]}
      </p>
    ) : null;
  const dias = diasDoPeriodo(campos.inicio, campos.fim);
  const mix = textoDoMix(campos);
  const unidadeDaMeta = UNIDADE_DA_META[METRICA_DO_OBJETIVO[campos.objetivo]];
  const dicaDaMetaAgora = dicaDaMeta(cargaDaMeta, campos.objetivo);

  return (
    <dialog
      ref={ref}
      className="dialogo dialogo--lado p47-gaveta"
      aria-labelledby={`${ids}-t`}
      onClose={() => {
        aoFechar();
        if (!pediu.current) devolverFoco();
      }}
      onClick={(e) => {
        if (e.target === ref.current && !enviando) fechar();
      }}
    >
      <form className="dialogo-form" onSubmit={(e) => disparar(pedir(e))} noValidate>
        <div className="dialogo-cab">
          <div className="dlg-titulo">
            <h2 id={`${ids}-t`} ref={titulo} tabIndex={-1}>
              Planejar conteúdo
            </h2>
            <p>O Estrategista monta o calendário, o sistema confere as regras e nada sai sem a sua aprovação.</p>
          </div>
          <button className="btn btn--icon btn--ghost" type="button" onClick={fechar} aria-label="Fechar" disabled={enviando}>
            <Icone nome="x" />
          </button>
        </div>
        <div className="dialogo-corpo">
          {(nErros > 0 || erroGeral) && (
            <p className="dialogo-erro" role="alert" data-campo="geral" tabIndex={-1}>
              <Icone nome="alert-circle" />
              <span>{erroGeral ?? `Falta corrigir ${nErros === 1 ? '1 ponto' : `${nErros} pontos`} antes de pedir.`}</span>
            </p>
          )}
          {semMaterial && (
            <div>
              <button className="btn btn--sm btn--primary" type="button" onClick={mandarMaterial} disabled={enviando}>
                <Icone nome="upload" pequeno />
                Mandar o material agora
              </button>
            </div>
          )}
          {vigente && (
            <div className="faixa faixa--acao">
              <div className="faixa-ic" aria-hidden="true">
                <Icone nome="calendar" />
              </div>
              <div className="faixa-txt">
                <b>Já há um plano até {diaCurto(vigente.to)}</b>
                <span>Um plano por vez: o próximo começa em {diaCurto(minimo)}.</span>
              </div>
            </div>
          )}

          <fieldset className="p47-g-bloco">
            <legend>O intervalo</legend>
            <div className="p47-atalhos" role="group" aria-label="Atalhos do intervalo">
              {ATALHOS_DO_INTERVALO.map((a) => (
                <button key={a.dias} className="chip" type="button" aria-pressed={dias === a.dias} onClick={() => atalho(a.dias)} disabled={enviando}>
                  {a.rotulo}
                </button>
              ))}
            </div>
            <div className="p47-duas">
              <div className="campo">
                <label htmlFor={`${ids}-ini`}>Começa em</label>
                <input
                  className="input"
                  type="date"
                  id={`${ids}-ini`}
                  data-campo="inicio"
                  min={minimo}
                  value={campos.inicio}
                  onChange={(e) => mudar({ inicio: e.target.value }, ['inicio', 'fim'])}
                  disabled={enviando}
                  aria-invalid={invalido('inicio')}
                  aria-describedby={descrito('inicio', `${ids}-int-dica`)}
                />
              </div>
              <div className="campo">
                <label htmlFor={`${ids}-fim`}>Termina em</label>
                <input
                  className="input"
                  type="date"
                  id={`${ids}-fim`}
                  data-campo="fim"
                  min={campos.inicio || minimo}
                  max={fimMaximo(campos.inicio) || undefined}
                  value={campos.fim}
                  onChange={(e) => mudar({ fim: e.target.value }, ['fim'])}
                  disabled={enviando}
                  aria-invalid={invalido('fim')}
                  aria-describedby={descrito('fim', `${ids}-int-dica`)}
                />
              </div>
            </div>
            {erroDe('inicio')}
            {erroDe('fim')}
            <p className="campo-dica" id={`${ids}-int-dica`}>
              {textoDoIntervalo(campos)}
            </p>
          </fieldset>

          <fieldset className="p47-g-bloco">
            <legend>O objetivo</legend>
            <div className="p47-opcoes" data-campo="objetivo" tabIndex={-1}>
              {ORDEM_DOS_OBJETIVOS.map((o) => {
                const v = OBJETIVOS[o];
                return (
                  <label key={o} className="p47-opcao" htmlFor={`${ids}-obj-${o}`}>
                    <input type="radio" name={`${ids}-obj`} id={`${ids}-obj-${o}`} value={o} checked={campos.objetivo === o} onChange={() => escolherObjetivo(o)} disabled={enviando} />
                    <span className="p47-opcao-txt">
                      <b>{v.opcao}</b>
                      <span>{v.texto}</span>
                      {v.mede && <span>Medido por: {v.mede}.</span>}
                    </span>
                  </label>
                );
              })}
            </div>
            {erroDe('objetivo')}
          </fieldset>

          <fieldset className="p47-g-bloco">
            <legend>
              O que destacar <span className="campo-dica">(opcional)</span>
            </legend>
            <div className="campo-linha" data-campo="destaque" tabIndex={-1}>
              {(
                [
                  ['nenhum', 'Nenhum', true],
                  ['produto', 'Produto do cardápio', temProdutos],
                  ['oferta', 'Oferta de Minha marca', temOfertas],
                  ['evento', 'Evento', true],
                ] as const
              ).map(([k, rotulo, pode]) => (
                <label key={k} className="check" htmlFor={`${ids}-dest-${k}`}>
                  <input
                    type="radio"
                    name={`${ids}-dest`}
                    id={`${ids}-dest-${k}`}
                    value={k}
                    checked={campos.destaque === k}
                    onChange={() => mudar({ destaque: k }, ['destaque', 'produto', 'oferta', 'evento'])}
                    disabled={enviando || !pode || (produtoObrigatorio && k !== 'produto')}
                  />
                  <span>{rotulo}</span>
                </label>
              ))}
            </div>
            {erroDe('destaque')}
            {!lidas ? (
              <p className="campo-dica" role="status">
                Lendo os produtos e as ofertas…
              </p>
            ) : (
              (!temProdutos || !temOfertas) && <p className="campo-dica">{dicaDoDestaque(podeVerMarca, temProdutos, temOfertas)}</p>
            )}
            {campos.destaque === 'produto' && temProdutos && (
              <div className="campo">
                <label htmlFor={`${ids}-prod`}>Produto do cardápio do Regem</label>
                <select
                  className="input"
                  id={`${ids}-prod`}
                  data-campo="produto"
                  value={campos.produto}
                  onChange={(e) => mudar({ produto: e.target.value }, ['produto'])}
                  disabled={enviando}
                  aria-invalid={invalido('produto')}
                  aria-describedby={descrito('produto', `${ids}-prod-dica`)}
                >
                  <option value="">Escolha…</option>
                  {opcoes.produtos!.map((p) => (
                    <option key={p.code} value={p.code}>
                      {p.name}
                    </option>
                  ))}
                </select>
                {erroDe('produto')}
                <p className="campo-dica" id={`${ids}-prod-dica`}>
                  Na ordem dos mais pedidos nas 4 últimas semanas, pelo código do produto no Regem.
                </p>
              </div>
            )}
            {campos.destaque === 'oferta' && temOfertas && (
              <div className="campo">
                <label htmlFor={`${ids}-oferta`}>Oferta de Minha marca</label>
                <select
                  className="input"
                  id={`${ids}-oferta`}
                  data-campo="oferta"
                  value={campos.oferta}
                  onChange={(e) => mudar({ oferta: e.target.value }, ['oferta'])}
                  disabled={enviando}
                  aria-invalid={invalido('oferta')}
                  aria-describedby={descrito('oferta')}
                >
                  <option value="">Escolha…</option>
                  {opcoes.ofertas!.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
                {erroDe('oferta')}
              </div>
            )}
            {campos.destaque === 'evento' && (
              <div className="p47-duas">
                <div className="campo">
                  <label htmlFor={`${ids}-ev-nome`}>Nome do evento</label>
                  <input
                    className="input"
                    id={`${ids}-ev-nome`}
                    data-campo="evento"
                    autoComplete="off"
                    maxLength={120}
                    placeholder="Ex.: Natal na loja"
                    value={campos.eventoNome}
                    onChange={(e) => mudar({ eventoNome: e.target.value }, ['evento'])}
                    disabled={enviando}
                    aria-invalid={invalido('evento')}
                    aria-describedby={descrito('evento')}
                  />
                </div>
                <div className="campo">
                  <label htmlFor={`${ids}-ev-data`}>
                    Quando <span className="campo-dica">(opcional)</span>
                  </label>
                  <input
                    className="input"
                    type="date"
                    id={`${ids}-ev-data`}
                    min={campos.inicio || undefined}
                    max={campos.fim || undefined}
                    value={campos.eventoData}
                    onChange={(e) => mudar({ eventoData: e.target.value }, ['evento'])}
                    disabled={enviando}
                  />
                </div>
              </div>
            )}
            {campos.destaque === 'evento' && erroDe('evento')}
          </fieldset>

          <fieldset className="p47-g-bloco">
            <legend>Quantos de cada formato, por semana</legend>
            <p className="p47-porque">
              <Icone nome="chart" pequeno />
              <span>
                <b>Sugerido pelo objetivo</b> ({OBJETIVOS[campos.objetivo].opcao}). O Estrategista monta exatamente esse tanto no período, e o sistema confere o mix (R3). Mude com o − e o +.
              </span>
            </p>
            <ul className="p47-mix" data-campo="mix" tabIndex={-1} aria-describedby={descrito('mix', `${ids}-mix-total`)}>
              {FORMATOS.map((f) => {
                // Os Stories desligados nesta conta (D-PC-95): a linha em 0, o − e o + desligados, com a frase do P51.
                const desligado = f === 'story' && !storiesLigados;
                return (
                  <li key={f} className="p47-mix-linha">
                    <div>
                      <b>{FORMATO_NO_MIX[f].nome}</b>
                      <span>{desligado ? STORIES_DESLIGADOS_NA_LINHA : FORMATO_NO_MIX[f].por}</span>
                    </div>
                    <div className="p47-passo" role="group" aria-label={`${FORMATO_NO_MIX[f].nome} por semana`}>
                      <button
                        className="btn btn--sm btn--icon"
                        type="button"
                        aria-label={`Menos um ${FORMATO_NO_MIX[f].nome.toLowerCase()} por semana`}
                        onClick={() => mudarMix(f, -1)}
                        disabled={enviando || desligado || campos.mix[f] <= 0}
                      >
                        <Icone nome="minus" pequeno />
                      </button>
                      <output id={`${ids}-mix-${f}`} aria-live="polite">
                        {campos.mix[f]}
                      </output>
                      <button
                        className="btn btn--sm btn--icon"
                        type="button"
                        aria-label={`Mais um ${FORMATO_NO_MIX[f].nome.toLowerCase()} por semana`}
                        onClick={() => mudarMix(f, 1)}
                        disabled={enviando || desligado || campos.mix[f] >= MAXIMO_POR_SEMANA[f]}
                      >
                        <Icone nome="plus" pequeno />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
            {erroDe('mix')}
            <p className="p47-mix-total" id={`${ids}-mix-total`} aria-live="polite">
              Por semana: <b>{mix.feed}</b> e <b>{mix.stories}</b>.{mix.periodo && <> No período ({dias} dias): <b>{mix.periodo}</b>.</>}
            </p>
            <div>
              <button className="link-bt" type="button" onClick={() => mudar({ mix: semStoriesSeDesligados({ ...OBJETIVOS[campos.objetivo].mix }, storiesLigados) }, ['mix'])} disabled={enviando}>
                Voltar ao sugerido
              </button>
            </div>
          </fieldset>

          <ConferenciaDoMaterial
            ids={ids}
            carga={carga}
            saida={saidaNaTela}
            enviando={enviando}
            criacao={comFormas && forma && carga.tipo === 'ok' ? fraseDaCriacao(formasDoPedido(carga.c, graph, { parte, ajustar, direcao: !!dir.texto.trim() }).formas[forma]) : null}
            aoEscolher={(s) => {
              setSaida(s);
              setErroGeral(null);
              setSemMaterial(false);
            }}
            aoTentar={() => setTentativa((t) => t + 1)}
          />
          {abriuFotos && (
            <p className="campo-dica" role="status">
              O envio de Fotos abriu em outra aba. Quando você voltar, a conferência do material roda de novo.
            </p>
          )}

          <fieldset className="p47-g-bloco">
            <legend>O teto por dia</legend>
            <div className="p47-duas" data-campo="teto" tabIndex={-1}>
              <div className="campo">
                <label htmlFor={`${ids}-teto-feed`}>Posts no feed</label>
                <select className="input" id={`${ids}-teto-feed`} value={campos.tetoFeed} onChange={(e) => mudar({ tetoFeed: Number(e.target.value) }, ['teto', 'mix'])} disabled={enviando} aria-describedby={descrito('teto', `${ids}-teto-dica`)}>
                  {[1, 2, 3].map((n) => (
                    <option key={n} value={n}>
                      {n} por dia
                    </option>
                  ))}
                </select>
              </div>
              <div className="campo">
                <label htmlFor={`${ids}-teto-story`}>Stories</label>
                <select className="input" id={`${ids}-teto-story`} value={campos.tetoStories} onChange={(e) => mudar({ tetoStories: Number(e.target.value) }, ['teto', 'mix'])} disabled={enviando} aria-describedby={descrito('teto', `${ids}-teto-dica`)}>
                  {[0, 1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n} por dia
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {erroDe('teto')}
            <p className="campo-dica" id={`${ids}-teto-dica`}>
              Com pelo menos 3 horas entre dois posts do feed. O sistema confere também a cota de publicações da conta na Meta (R2).
            </p>
          </fieldset>

          <fieldset className="p47-g-bloco">
            <legend>Onde sai</legend>
            <div className="p47-canais" data-campo="canais" tabIndex={-1}>
              <label className="check" htmlFor={`${ids}-c-ig`}>
                <input type="checkbox" id={`${ids}-c-ig`} checked disabled aria-describedby={`${ids}-c-ig-d`} />
                <span>
                  <b>Instagram</b> <span id={`${ids}-c-ig-d`}>· o plano parte dele e sai sempre nele</span>
                </span>
              </label>
              {(
                [
                  ['pagina', 'Página do Facebook', 'posts e Stories'],
                  ['threads', 'Threads', 'cópia do post do feed'],
                  ['google', 'Perfil no Google', 'cópia do post do feed'],
                ] as const
              ).map(([k, nome, como]) => (
                <label key={k} className="check" htmlFor={`${ids}-c-${k}`}>
                  <input type="checkbox" id={`${ids}-c-${k}`} checked={campos.canais[k]} onChange={(e) => mudar({ canais: { ...campos.canais, [k]: e.target.checked } }, ['canais'])} disabled={enviando} />
                  <span>
                    <b>{nome}</b> · {como}
                  </span>
                </label>
              ))}
            </div>
            {erroDe('canais')}
          </fieldset>

          <fieldset className="p47-g-bloco">
            <legend>A meta</legend>
            <div className="p47-meta">
              <input
                className="input mono"
                type="number"
                inputMode="decimal"
                step={unidadeDaMeta.passo}
                min={0}
                id={`${ids}-meta`}
                data-campo="meta"
                value={campos.meta}
                onChange={(e) => mudar({ meta: e.target.value }, ['meta'])}
                disabled={enviando}
                aria-invalid={invalido('meta')}
                aria-describedby={descrito('meta', `${ids}-meta-dica`)}
              />
              <label htmlFor={`${ids}-meta`}>{unidadeDaMeta.unidade}</label>
            </div>
            {erroDe('meta')}
            <p className="campo-dica" id={`${ids}-meta-dica`} aria-live="polite">
              {dicaDaMetaAgora.texto}
              {dicaDaMetaAgora.tentar && (
                <>
                  {' '}
                  <button className="link-bt" type="button" onClick={lerAMetaDeNovo} disabled={enviando}>
                    Tentar de novo
                  </button>
                </>
              )}
            </p>
          </fieldset>

          {comFormas && (
            <CampoDasFormas
              ids={ids}
              forma={forma}
              parte={parte}
              ajustar={ajustar}
              direcao={!!dir.texto.trim()}
              carga={carga}
              graph={graph}
              erro={erroForma}
              enviando={enviando}
              aoEscolher={(f) => {
                setForma(f);
                setErroForma(null);
                setErroGeral(null);
              }}
              aoParte={(p) => {
                setParte(p);
                setErroForma(null);
              }}
              aoAjustar={(v) => {
                setAjustar(v);
                setErroForma(null);
              }}
            />
          )}

          {formasLigadas && <CampoDaDirecaoDoPlano ids={ids} d={dir} pedido={pedidoDoMaterial} enviando={enviando} />}

          {criacaoIa && !comFormas && (
            <fieldset className="p47-g-bloco">
              <legend>Como a IA pode usar o seu material?</legend>
              <div className="opcoes" data-campo="nivel" tabIndex={-1}>
                {opcoesDoNivel(graph).map((o) => (
                  <label key={o.valor} className="opcao" htmlFor={`${ids}-nivel-${o.valor}`}>
                    <input
                      type="radio"
                      id={`${ids}-nivel-${o.valor}`}
                      name={`${ids}-nivel`}
                      value={o.valor}
                      checked={nivel === o.valor}
                      onChange={() => {
                        setNivel(o.valor);
                        setErroNivel(null);
                        setErroGeral(null);
                      }}
                      disabled={enviando}
                      aria-invalid={erroNivel ? true : undefined}
                      aria-describedby={[`${ids}-nivel-${o.valor}-custo`, `${ids}-nivel-dica`, ...(erroNivel ? [`${ids}-e-nivel`] : [])].join(' ')}
                    />
                    <span className="opcao-txt">
                      <b>
                        {o.rotulo}
                        {o.recomendada && (
                          <>
                            {' '}
                            <span className="p51-rec">Recomendada</span>
                          </>
                        )}
                      </b>
                      <span>{o.texto}</span>
                      <span className="p51-nivel-custo" id={`${ids}-nivel-${o.valor}-custo`}>
                        {o.custo}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
              {erroNivel && (
                <p className="campo-erro" id={`${ids}-e-nivel`}>
                  {erroNivel}
                </p>
              )}
              <p className="campo-dica" id={`${ids}-nivel-dica`}>
                Vale para o plano inteiro; cada item pode mudar o nível na gaveta dele. O nível que mexe na foto nunca começa sozinho, e a foto ajustada só
                entra no item depois da conferência do Compliance da imagem.
              </p>
            </fieldset>
          )}

          {criacaoIa && (
            <CampoDasContas
              contas={contas}
              erros={errosContas}
              desligado={enviando}
              aoMudar={(novas) => {
                setContas(novas);
                setErrosContas(SEM_ERROS_NAS_CONTAS);
                setErroGeral(null);
              }}
            />
          )}
        </div>
        <div className="dialogo-acoes">
          <button className="btn" type="button" onClick={fechar} disabled={enviando}>
            Cancelar
          </button>
          <button className="btn btn--primary" type="submit" disabled={enviando} aria-busy={enviando || undefined}>
            <Icone nome={saidaNaTela === 'mandar' ? 'upload' : 'sparkles'} />
            {enviando ? 'Pedindo…' : saidaNaTela === 'mandar' ? 'Abrir o envio de Fotos' : 'Pedir o plano'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

/** Por que o produto ou a oferta não está para escolher (V60: a tela diz o que falta e onde). */
export function dicaDoDestaque(podeVerMarca: boolean, temProdutos: boolean, temOfertas: boolean): string {
  if (!podeVerMarca) return 'O produto do cardápio e as ofertas aparecem para quem vê Minha marca.';
  if (!temProdutos && !temOfertas) return 'Sem produtos para escolher (o ranking vem dos pedidos do Regem) e sem ofertas em Minha marca.';
  if (!temProdutos) return 'Sem produtos para escolher: o ranking vem dos pedidos do Regem, em Resultados.';
  return 'Sem ofertas para escolher: cadastre as ofertas em Minha marca.';
}
