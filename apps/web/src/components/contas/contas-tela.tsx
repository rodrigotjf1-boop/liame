'use client';

import type { AccountFreshness, BrandResponse, ConnectionResponse, GoogleConversionsResponse } from '@liame/contracts';
import { useRouter, useSearchParams } from 'next/navigation';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAvisar } from '@/components/ui/avisos';
import { Estado } from '@/components/ui/estado';
import { Faixa as FaixaDeAviso } from '@/components/ui/faixa';
import { Icone } from '@/components/ui/icone';
import { useAgora } from '@/lib/agora';
import { api, chamar, mensagemDe, type Problema } from '@/lib/api';
import { useContadorAtencao } from '@/lib/contador-atencao';
import { disparar } from '@/lib/disparar';
import { useSessao } from '@/lib/sessao';
import {
  avisoCanalDesligado,
  canaisNaAutorizacao,
  canalSemPermissao,
  CONVITE_DOS_POSTS,
  confirmaDesligarCanal,
  conviteDosPosts,
  ehCanalDaMeta,
  ehInstagram,
  ehPagina,
  faixaDoCanalSemPermissao,
  paginasEInstagram,
  QUANDO_DO_CANAL,
  situacaoDoCanal,
  subDoCanal,
} from './canais-da-meta';
import { CartaoAutorizacao } from './cartao-autorizacao';
import { BlocoPedidosMister } from './bloco-pedidos-mister';
import { CartaoAutorizacaoRegem } from './cartao-autorizacao-regem';
import { CartaoDmsGraph } from './cartao-dms-graph';
import { CartaoVendasGoogle } from './cartao-vendas-google';
import { ChaveDeIaNasContas } from './chave-de-ia-nas-contas';
import { faixasDaQueda } from './chave-de-ia-textos';
import { DialogoConectar } from './dialogo-conectar';
import { DialogoConectarRegem } from './dialogo-conectar-regem';
import { DialogoConversao } from './dialogo-conversao';
import { DialogoEscolher } from './dialogo-escolher';
import { DialogoLojasRegem } from './dialogo-lojas-regem';
import { DialogoRevogar } from './dialogo-revogar';
import { FaixaVolta } from './faixa-volta';
import { type ContaDaTabela, LinhaConta } from './linha-conta';
import { useChaveDeIa } from './use-chave-de-ia';
import {
  AVISO_LOJA_DESLIGADA,
  CONFIRMA_DESLIGAR_LOJA,
  CONVITE_DO_PERFIL,
  conviteDoPerfil,
  ehLojaDoPerfil,
  perfilNaAutorizacao,
  situacaoDaLojaDoPerfil,
  SUB_DA_LOJA,
} from './perfil-google';
import {
  AVISO_SITE_DESLIGADO,
  CONFIRMA_DESLIGAR_SITE,
  CONVITE_DO_SEARCH_CONSOLE,
  conviteDoSearchConsole,
  ehSiteDoSearchConsole,
  searchConsoleNaAutorizacao,
  situacaoDoSite,
  subDoSite,
} from './search-console';
import {
  artigo,
  autorizacoesVisiveis,
  cartoesComPedidosDoMister,
  autorizadorDa,
  type ContaExistente,
  contasExistentes,
  daPlataforma,
  emConferencia,
  enderecoSeguro,
  escolhiveis,
  type Faixa,
  faixaDaVolta,
  faixaDoRegem,
  lerVolta,
  listaEmPalavras,
  naPlataforma,
  origemDoRegem,
  semCusto,
  situacaoDaConta,
  situacaoDaLoja,
  subDaLoja,
} from './textos';
import { type ContaDasVendas, ESCOPO_DE_INFORMAR_VENDAS, esperaPorExtenso, juntarVendas, trocarAMarca, vendasPorAutorizacao } from './vendas-google';

// "Contas conectadas" (mockups/prototipo-contas.html e, para as lojas do Regem, prototipo-contas-regem.html,
// P2): as plataformas de onde a equipe lê os números, com o frescor de cada conta, as autorizações e a volta
// do OAuth (escolher, conferindo, recusada). A loja do Regem mostra a leitura dos pedidos e o que ela libera.
// Parte 2 da P2: "Conectar o Regem" (o diálogo que explica antes de ir), "Ligar as lojas do Regem" na volta e
// "Revogar" por loja — o Regem só é oferecido quando a API diz que dá para conectar (`available`).
// A5 · Y1 (mockups/prototipo-contas-conversoes.html, P14): com "vendas informadas ao Google" ligado para a marca,
// um cartão por conta do Google Ads depois da autorização do Google. Sem a função, a tela é a de sempre.
// A6 · P17, parte B (mockups/prototipo-contas-perfil.html): com o perfil da empresa no Google ligado para a empresa
// (`business_profile`), a loja do perfil é mais uma linha da lista, a autorização do Google diz o que traz do perfil e o
// topo convida quem ainda não deu a permissão. Sem a função, a tela é a de sempre.
// A6 · P18, parte B (mockups/prototipo-contas-search-console.html): o mesmo para o site do Search Console, com a função
// `search_console` ligada para a empresa.
// A6 · P19, parte B (mockups/prototipo-contas-posts.html): com os posts ligados para a empresa (`posts`), a Página do
// Facebook e o Instagram são mais duas linhas da lista (não são lidos: "só publica"), a autorização da Meta diz o que
// inclui de publicar, o topo convida quem conectou a Meta sem publicar e avisa quando a permissão de um canal foi tirada.
// Nenhum token passa pelo navegador; quem pode ver e conectar é o servidor que decide.

type Dados = {
  marcas: BrandResponse[];
  conexoes: ConnectionResponse[];
  contas: AccountFreshness[];
  disponiveis: string[];
  escritaRegem: boolean;
  /** As plataformas de anúncio em que mudar campanhas está ligado para a empresa (o diálogo de conectar diz o que a autorização permite). */
  escritaAnuncios: string[];
  /** As vendas informadas ao Google, uma resposta por marca lida. */
  vendas: GoogleConversionsResponse[];
  /** A leitura das vendas falhou agora e o que aparece é o da leitura anterior. */
  vendasDesatualizadas: boolean;
  /** O perfil da empresa no Google ligado para a empresa (`business_profile`; ausente na resposta antiga = desligado). */
  perfil: boolean;
  /** O Search Console ligado para a empresa (`search_console`; ausente na resposta antiga = desligado). */
  searchConsole: boolean;
  /** Conectar o Regem vai pela autorização por clique (`regem_by_click`; ausente na resposta antiga = pela de 01/10). */
  regemPorClique: boolean;
  /** Os posts ligados para a empresa, com a configuração da Meta que pede publicar (`posts`; ausente na resposta antiga = desligado). */
  posts: boolean;
};
type Carga = { tipo: 'carregando' } | { tipo: 'ok'; dados: Dados } | { tipo: 'erro'; problema: Problema };
type Dialogo =
  | { tipo: 'conectar'; marca: string | null }
  | { tipo: 'regem'; marca: string | null }
  | { tipo: 'escolher'; conexao: ConnectionResponse }
  | { tipo: 'revogar'; conexao: ConnectionResponse }
  | { tipo: 'conversao'; vendas: ContaDasVendas };
/** A conexão sendo acompanhada: a da volta da plataforma ou a de um "procurar contas de novo". */
type Acompanhamento = { id: string; origem: 'volta' | 'procurar'; conexao: ConnectionResponse | null; tentativas: number; perdida: boolean };

/** Conferência curta: a cada 2 s, até 45 vezes (1,5 min). Depois, a pessoa pede de novo. */
const INTERVALO_MS = 2000;
const MAX_TENTATIVAS = 45;
/** As vendas informadas ao Google são lidas por marca: uma chamada para cada, até este tanto (a empresa comum tem uma). */
const MAX_MARCAS_COM_VENDAS = 8;

export function ContasTela() {
  const { empresa, pode } = useSessao();
  const avisar = useAvisar();
  // Ligar, desligar e revogar mudam os avisos de mídia: o número do menu é lido de novo.
  const { recarregar: recarregarAvisos } = useContadorAtencao();
  const router = useRouter();
  const params = useSearchParams();
  const volta = useMemo(() => lerVolta(params), [params]);
  const titulo = useRef<HTMLHeadingElement>(null);
  const [estado, setEstado] = useState<Carga>({ tipo: 'carregando' });
  const [filtro, setFiltro] = useState<'todas' | 'problema'>('todas');
  const [dialogo, setDialogo] = useState<Dialogo | null>(null);
  const [acomp, setAcomp] = useState<Acompanhamento | null>(() =>
    volta.conexao ? { id: volta.conexao, origem: 'volta', conexao: null, tentativas: 0, perdida: false } : null,
  );
  const agora = useAgora(60_000, estado);
  // A chave de IA da empresa (A7, W15f; P52): a faixa da chave que caiu no topo e o cartão depois do DMS Graph.
  const chaveDeIa = useChaveDeIa(pode('contas.ver'));
  const podeVer = pode('contas.ver');
  const podeConectar = pode('contas.conectar');
  // A última leitura boa das vendas informadas ao Google, por marca (o cartão não some numa falha passageira).
  const vendasLidas = useRef<GoogleConversionsResponse[]>([]);
  // O cartão que recebe o foco depois de a pessoa escolher a conversão no diálogo.
  const [focoDasVendas, setFocoDasVendas] = useState({ conta: '', n: 0 });

  const carregar = useCallback(async () => {
    const [m, c, f] = await Promise.all([
      chamar(() => api.GET('/v1/brands')),
      chamar(() => api.GET('/v1/connections')),
      chamar(() => api.GET('/v1/media/freshness')),
    ]);
    if (!m.ok) return setEstado({ tipo: 'erro', problema: m.problema });
    if (!c.ok) return setEstado({ tipo: 'erro', problema: c.problema });
    if (!f.ok) return setEstado({ tipo: 'erro', problema: f.problema });
    const marcas = m.data.items.filter((b) => !b.archived_at);
    // As vendas informadas ao Google (A5, Y1), por marca. A função nasce desligada: sem ela, ou se a leitura falhar
    // sem nunca ter dado certo, a tela é a de sempre. Falha depois de uma leitura boa: fica o que havia, com o aviso.
    const comVendas = marcas.slice(0, MAX_MARCAS_COM_VENDAS);
    const lidas = await Promise.all(comVendas.map((b) => chamar(() => api.GET('/v1/conversions/google', { params: { query: { brand_id: b.id } } }))));
    const antes = vendasLidas.current;
    const guardada = (i: number) => antes.find((x) => x.brand_id === comVendas[i]?.id) ?? null;
    const vendas = lidas.flatMap((r, i) => {
      if (r.ok) return [r.data];
      const anterior = guardada(i);
      return anterior ? [anterior] : [];
    });
    const vendasDesatualizadas = lidas.some((r, i) => !r.ok && guardada(i)?.enabled === true);
    vendasLidas.current = vendas;
    setEstado({
      tipo: 'ok',
      dados: {
        marcas,
        conexoes: c.data.items,
        contas: f.data.items,
        disponiveis: c.data.available,
        escritaRegem: c.data.regem_write,
        escritaAnuncios: c.data.ads_write ?? [],
        vendas,
        vendasDesatualizadas,
        perfil: c.data.business_profile === true,
        searchConsole: c.data.search_console === true,
        regemPorClique: c.data.regem_by_click === true,
        posts: c.data.posts === true,
      },
    });
  }, []);

  useEffect(() => {
    if (podeVer) disparar(carregar());
  }, [carregar, podeVer]);

  // A URL mudou sem remontar a tela (menu, voltar do navegador): acompanha a conexão nova ou para.
  const conexaoDaUrl = volta.conexao;
  useEffect(() => {
    setAcomp((a) => {
      if (conexaoDaUrl) return a?.id === conexaoDaUrl ? a : { id: conexaoDaUrl, origem: 'volta', conexao: null, tentativas: 0, perdida: false };
      return a?.origem === 'volta' ? null : a;
    });
  }, [conexaoDaUrl]);

  const dados = estado.tipo === 'ok' ? estado.dados : null;
  // Sem mudar campanhas na Meta, a autorização de escrita (a dos posts também vai por ela) não oferece a conta só por isso.
  const existentes = useMemo<ContaExistente[]>(
    () => (dados ? contasExistentes(dados.conexoes, { escritaNaMeta: dados.escritaAnuncios.includes('meta_ads') }) : []),
    [dados],
  );

  // Conferência curta da conexão acompanhada, enquanto o worker troca o código e descobre as contas.
  useEffect(() => {
    if (!acomp || acomp.perdida) return;
    if (acomp.conexao && !emConferencia(acomp.conexao)) return;
    if (acomp.tentativas >= MAX_TENTATIVAS) return;
    const id = acomp.id;
    const t = setTimeout(
      () =>
        disparar(
          chamar(() => api.GET('/v1/connections/{id}', { params: { path: { id } } })).then((r) => {
            if (!r.ok && r.problema.status === 404) {
              return setAcomp((a) => (a && a.id === id ? { ...a, perdida: true } : a));
            }
            setAcomp((a) => (a && a.id === id ? { ...a, conexao: r.ok ? r.data : a.conexao, tentativas: a.tentativas + 1 } : a));
            // Terminou: a lista passa a mostrar a autorização e as contas como estão agora.
            if (r.ok && !emConferencia(r.data)) disparar(carregar());
          }),
        ),
      acomp.tentativas === 0 ? 0 : INTERVALO_MS,
    );
    return () => clearTimeout(t);
  }, [acomp, carregar]);

  // "Procurar contas de novo" que não achou nada novo: só avisa (a faixa é para quando há o que escolher).
  useEffect(() => {
    if (!acomp || acomp.origem !== 'procurar' || !acomp.conexao || emConferencia(acomp.conexao)) return;
    if (acomp.conexao.status !== 'erro' && escolhiveis(acomp.conexao, existentes).length) return;
    const a = autorizadorDa(acomp.conexao.provider);
    if (acomp.conexao.status === 'erro') avisar(`Não deu para procurar as contas ${naPlataforma(a)}. Veja a autorização abaixo.`, { tipo: 'perigo' });
    else avisar(`Nenhuma conta nova ${naPlataforma(a)}.`);
    setAcomp(null);
  }, [acomp, avisar, existentes]);

  const nomeDaMarca = useCallback(
    (id: string | null | undefined) => dados?.marcas.find((m) => m.id === id)?.name ?? empresa?.name ?? 'sua marca',
    [dados, empresa],
  );

  // O Regem só é oferecido (conectar, conectar de novo, autorizar de novo) quando a API diz que dá para começar. O
  // RegemCast por clique também (Hub DMS, B1: a flag da empresa e a configuração da distribuição).
  const podeRegem = Boolean(dados?.disponiveis.includes('regem'));
  const podeRegemcast = Boolean(dados?.disponiveis.includes('regemcast'));
  const linhas = useMemo<(ContaDaTabela & { loja?: { scopes: string[]; origem: string } })[]>(() => {
    if (!dados) return [];
    const ligadas = new Map(dados.conexoes.flatMap((c) => c.accounts).map((a) => [a.id, a]));
    const variasMarcas = new Set(dados.contas.map((c) => c.brand_id)).size > 1;
    // A origem para os textos: a autorização por clique do Regem vira `clique` (uma ligação por loja, não um token).
    const origemDa = new Map(dados.conexoes.map((c) => [c.id, origemDoRegem(c)]));
    // As permissões de cada autorização: é por elas que a Página e o Instagram sabem se ainda podem publicar.
    const escoposDa = new Map(dados.conexoes.map((c) => [c.id, c.scopes]));
    return dados.contas.map((c) => {
      const ligada = ligadas.get(c.connected_account_id);
      const base = {
        id: c.connected_account_id,
        nome: c.name,
        provider: c.provider,
        externalId: ligada?.external_id ?? null,
        marca: variasMarcas ? (dados.marcas.find((m) => m.id === c.brand_id)?.name ?? null) : null,
        brandId: c.brand_id,
      };
      // A loja do Regem: a leitura dos pedidos, o que ela libera e a loja do Liame no lugar do id.
      if (c.provider === 'regem') {
        const loja = { scopes: ligada?.scopes ?? [], origem: (ligada?.connection_id && origemDa.get(ligada.connection_id)) || 'oauth' };
        const situacao = situacaoDaLoja(c, loja, agora);
        return { ...base, sub: subDaLoja(ligada?.unit_name ?? null, loja.origem), revogar: true, situacao: { ...situacao, reconectar: situacao.reconectar && podeRegem }, loja };
      }
      // A loja do perfil da empresa no Google (P17, parte B): a leitura das avaliações, sem o código do Google.
      if (ehLojaDoPerfil(c.provider)) {
        return { ...base, sub: SUB_DA_LOJA, confirmacao: CONFIRMA_DESLIGAR_LOJA, situacao: situacaoDaLojaDoPerfil(c, dados.perfil, agora) };
      }
      // O site do Search Console (P18, parte B): a leitura dos números por dia, sem o código do Google.
      if (ehSiteDoSearchConsole(c.provider)) {
        return { ...base, sub: subDoSite(ligada?.external_id ?? null), confirmacao: CONFIRMA_DESLIGAR_SITE, situacao: situacaoDoSite(c, dados.searchConsole, agora) };
      }
      // A Página e o Instagram (P19, parte B): não são lidos ("só publica"), e a situação é a permissão de publicar.
      if (ehCanalDaMeta(c.provider)) {
        const escopos = ligada?.connection_id ? escoposDa.get(ligada.connection_id) : null;
        return { ...base, sub: subDoCanal(c.provider, ligada), confirmacao: confirmaDesligarCanal(c.provider), quando: QUANDO_DO_CANAL, situacao: situacaoDoCanal(c, escopos, dados.posts) };
      }
      return { ...base, situacao: situacaoDaConta(c) };
    });
  }, [dados, agora, podeRegem]);
  const avisoDoRegem = useMemo(
    () =>
      faixaDoRegem(
        linhas.flatMap((l) =>
          'loja' in l && l.loja
            ? [{ nome: l.nome, desconectada: l.situacao.rotulo === 'Desconectada', semCusto: l.situacao.tom !== 'lendo' && semCusto(l.loja.scopes), origem: l.loja.origem }]
            : [],
        ),
      ),
    [linhas],
  );
  const autorizacoes = useMemo(() => (dados ? autorizacoesVisiveis(dados.conexoes) : []), [dados]);
  const comPedidosDoMister = useMemo(() => cartoesComPedidosDoMister(autorizacoes), [autorizacoes]);
  // O perfil da empresa no Google (ou o Search Console) ligado, o Google conectado e nenhuma autorização com a permissão
  // dele: o convite. Os dois pedem a mesma coisa (autorizar o Google de novo, e a autorização nova pede as duas
  // permissões): um convite só, o do perfil primeiro.
  // O dos posts (P19, parte B) é da Meta, e vem à parte: os dois podem aparecer.
  const convites = useMemo(() => {
    if (!dados) return [];
    const doPerfil = conviteDoPerfil(autorizacoes, dados.perfil);
    const doSite = doPerfil ? null : conviteDoSearchConsole(autorizacoes, dados.searchConsole);
    const doGoogle = doPerfil ? { ...doPerfil, textos: CONVITE_DO_PERFIL } : doSite ? { ...doSite, textos: CONVITE_DO_SEARCH_CONSOLE } : null;
    const dosPosts = conviteDosPosts(autorizacoes, dados.posts);
    return [
      ...(doGoogle ? [{ ...doGoogle, provider: 'google' as const }] : []),
      ...(dosPosts ? [{ ...dosPosts, textos: CONVITE_DOS_POSTS, provider: 'meta' as const }] : []),
    ];
  }, [dados, autorizacoes]);
  // A Página ou o Instagram ligado cuja permissão de publicar foi tirada na Meta: o aviso do topo (o que parou e o que segue).
  const semPermissao = useMemo(() => {
    const canal = canalSemPermissao(linhas);
    if (!canal) return null;
    const outroSegue = linhas.some((l) => ehCanalDaMeta(l.provider) && l.provider !== canal.provider && l.situacao.tom === 'ok');
    return { ...canal, ...faixaDoCanalSemPermissao(canal, outroSegue) };
  }, [linhas]);
  // Vendas informadas ao Google: as marcas com a função ligada e o cartão de cada conta, depois da autorização que a lê.
  const vendas = useMemo(() => juntarVendas(dados?.vendas ?? []), [dados]);
  const vendasDaAutorizacao = useMemo(() => vendasPorAutorizacao(vendas.contas, dados?.conexoes ?? [], autorizacoes), [vendas, dados, autorizacoes]);
  // Quem chega pelo atalho de Resultados ou da Atenção (`#vendas-<conta>`, ou `#vendas-google` para o primeiro cartão)
  // cai no cartão da conta, uma vez, quando os cartões aparecem (eles só existem depois da leitura).
  const levouAoCartao = useRef(false);
  useEffect(() => {
    if (levouAoCartao.current || !vendas.contas.length) return;
    const alvo = window.location.hash.slice(1);
    if (!alvo.startsWith('vendas-')) return;
    const cartao = document.getElementById(alvo) ?? document.querySelector<HTMLElement>('.autorizacao--larga[id^="vendas-"]');
    if (!cartao) return;
    levouAoCartao.current = true;
    cartao.scrollIntoView({ block: 'start' });
    cartao.focus({ preventScroll: true });
  }, [vendas]);

  if (!podeVer) {
    return (
      <Estado icone="lock" titulo="Esta tela é de quem cuida das contas de anúncio">
        O seu nível nesta empresa não mostra as contas conectadas. Se precisar, peça ao dono da conta.
      </Estado>
    );
  }

  const problemas = linhas.filter((l) => l.situacao.precisaDeVoce).length;
  const visiveis = filtro === 'problema' ? linhas.filter((l) => l.situacao.precisaDeVoce) : linhas;
  const marcas = dados?.marcas ?? [];
  const umaMarca = new Set(linhas.map((l) => l.brandId)).size <= 1;
  const legenda = umaMarca ? `Contas ligadas à marca ${nomeDaMarca(linhas[0]?.brandId ?? marcas[0]?.id)}` : `Contas ligadas às marcas da ${empresa?.name ?? 'empresa'}`;

  // Faixa da volta: erro da URL, conexão perdida, ou o que a conexão acompanhada mostra agora.
  let faixa: Faixa | null = null;
  const marcaDaVolta = nomeDaMarca(acomp?.conexao?.brand_id);
  if (volta.erro) faixa = faixaDaVolta(volta, acomp?.conexao ?? null, marcaDaVolta);
  else if (acomp?.perdida) faixa = faixaDaVolta({ conexao: acomp.id, erro: 'autorizacao_invalida' }, null, marcaDaVolta);
  else if (acomp && acomp.origem === 'volta' && !acomp.conexao)
    faixa =
      acomp.tentativas >= MAX_TENTATIVAS
        ? { tipo: 'demorando', titulo: 'Ainda conferindo a autorização.', texto: 'Está levando mais que o normal. As contas aparecem aqui assim que a conferência terminar.' }
        : { tipo: 'conferindo', titulo: 'Conferindo a autorização…', texto: 'Estamos buscando as contas que você liberou. Leva alguns segundos; pode continuar usando o Liame.' };
  else if (acomp?.conexao) {
    const f = faixaDaVolta({ conexao: acomp.id, erro: null }, acomp.conexao, marcaDaVolta, { esgotou: acomp.tentativas >= MAX_TENTATIVAS, existentes });
    // O "procurar de novo" só ganha faixa quando há contas para escolher; a espera aparece no cartão.
    if (acomp.origem === 'procurar') {
      const novas = f?.tipo === 'escolher' ? escolhiveis(acomp.conexao, existentes) : [];
      const lojas = novas.filter((o) => ehLojaDoPerfil(o.conta.provider)).length;
      const sites = novas.filter((o) => ehSiteDoSearchConsole(o.conta.provider)).length;
      // A Página e o Instagram (P19, parte B) contam à parte.
      const paginas = novas.filter((o) => ehPagina(o.conta.provider)).length;
      const instagrams = novas.filter((o) => ehInstagram(o.conta.provider)).length;
      const n = novas.length - lojas - sites - paginas - instagrams;
      const onde = naPlataforma(autorizadorDa(acomp.conexao.provider));
      const contas = `${n} ${n === 1 ? 'conta' : 'contas'}`;
      const doPerfil = `${lojas} ${lojas === 1 ? 'loja do perfil' : 'lojas do perfil'}`;
      const doSite = `${sites} ${sites === 1 ? 'site' : 'sites'} do Search Console`;
      const canais = paginas || instagrams ? paginasEInstagram({ paginas, instagrams }) : '';
      const doInstagram = instagrams === 1 ? (paginas === 1 ? ' e o Instagram profissional ligado a ela' : ' e o Instagram profissional ligado a uma delas') : instagrams ? ' e os Instagram profissionais ligados a elas' : '';
      faixa =
        f?.tipo !== 'escolher'
          ? null
          : canais && !n && !lojas && !sites
            ? // Só a Página e o Instagram (P19, parte B).
              {
                ...f,
                titulo: `Encontramos ${canais} para ligar.`,
                texto: `${paginas === 1 ? 'É a Página que esta autorização alcança' : paginas ? 'São as Páginas que esta autorização alcança' : 'É o Instagram que esta autorização alcança'}${paginas ? doInstagram : ''}. Escolha quais ligar à marca ${marcaDaVolta}.`,
              }
          : canais
            ? { ...f, titulo: `Encontramos ${listaEmPalavras([n ? contas : '', canais].filter(Boolean))} para ligar ${onde}.` }
          : !lojas && !sites
            ? { ...f, titulo: `Encontramos ${n} ${n === 1 ? 'conta para ligar' : 'contas para ligar'} ${onde}.` }
            : !n && !sites
              ? // Só lojas do perfil (P17, parte B): o texto diz de onde elas vêm.
                {
                  ...f,
                  titulo: `Encontramos ${doPerfil} para ligar ${onde}.`,
                  texto: `São as lojas do perfil da empresa que esta autorização alcança. Escolha quais ligar à marca ${marcaDaVolta}.`,
                }
              : !n && !lojas
                ? // Só sites do Search Console (P18, parte B).
                  {
                    ...f,
                    titulo: `Encontramos ${doSite} para ligar.`,
                    texto: `São os sites que esta autorização alcança e que a empresa pode ler. Escolha quais ligar à marca ${marcaDaVolta}.`,
                  }
                : { ...f, titulo: `Encontramos ${listaEmPalavras([n ? contas : '', lojas ? doPerfil : '', sites ? doSite : ''].filter(Boolean))} para ligar ${onde}.` };
    } else faixa = f;
  }

  function limparVolta() {
    setAcomp(null);
    if (params.has('conexao') || params.has('erro')) router.replace('/contas', { scroll: false });
  }

  async function desligar(l: ContaDaTabela & { loja?: { origem: string } }): Promise<boolean> {
    const r = await chamar(() => api.DELETE('/v1/connected-accounts/{id}', { params: { path: { id: l.id } } }));
    if (!r.ok) {
      avisar(mensagemDe(r.problema), { tipo: 'perigo' });
      return false;
    }
    avisar(
      l.revogar
        ? `Loja desligada. ${l.loja?.origem === 'clique' ? 'A ligação foi revogada' : 'O token foi revogado'} no Regem e no Liame; o que já foi lido segue o prazo de guarda.`
        : ehLojaDoPerfil(l.provider)
          ? AVISO_LOJA_DESLIGADA
          : ehSiteDoSearchConsole(l.provider)
            ? AVISO_SITE_DESLIGADO
            : ehCanalDaMeta(l.provider)
              ? avisoCanalDesligado(l.provider)
              : 'Conta desligada. O histórico de números fica.',
    );
    recarregarAvisos();
    await carregar();
    titulo.current?.focus({ preventScroll: true });
    return true;
  }

  async function procurar(c: ConnectionResponse) {
    const r = await chamar(() => api.POST('/v1/connections/{id}/discover', { params: { path: { id: c.id } } }));
    if (!r.ok) return avisar(mensagemDe(r.problema), { tipo: 'perigo' });
    avisar(`Procurando contas novas ${naPlataforma(autorizadorDa(c.provider))}. Aparecem aqui em alguns segundos.`);
    setAcomp({ id: c.id, origem: 'procurar', conexao: r.data, tentativas: 1, perdida: false });
  }

  /** A resposta de escolher, voltar ou parar traz a situação nova das contas da marca: entra no lugar da antiga. */
  function aplicarVendas(resposta: GoogleConversionsResponse) {
    vendasLidas.current = trocarAMarca(vendasLidas.current, resposta);
    setEstado((e) => (e.tipo === 'ok' ? { tipo: 'ok', dados: { ...e.dados, vendas: trocarAMarca(e.dados.vendas, resposta) } } : e));
  }

  async function pararVendas(v: ContaDasVendas): Promise<boolean> {
    const r = await chamar(() => api.POST('/v1/conversions/google/destination/stop', { body: { connected_account_id: v.conta.connected_account_id } }));
    if (!r.ok) {
      avisar(mensagemDe(r.problema), { tipo: 'perigo' });
      return false;
    }
    aplicarVendas(r.data);
    avisar('O Liame parou de informar as vendas ao Google. Dá para voltar quando quiser.');
    return true;
  }

  /** Voltar depois de uma parada é escolher de novo a mesma conversão: o servidor a confere no Google e recomeça de agora. */
  async function voltarVendas(v: ContaDasVendas): Promise<boolean> {
    const conversao = v.conta.destination?.conversion_action_id;
    if (!conversao) return false;
    const r = await chamar(() =>
      api.PUT('/v1/conversions/google/destination', { body: { connected_account_id: v.conta.connected_account_id, conversion_action_id: conversao } }),
    );
    if (!r.ok) {
      avisar(mensagemDe(r.problema), { tipo: 'perigo' });
      // A conversão de antes não existe mais no Google: a saída é escolher outra.
      if (r.problema.code === 'conversao-nao-encontrada') setDialogo({ tipo: 'conversao', vendas: v });
      return false;
    }
    aplicarVendas(r.data);
    avisar('O Liame voltou a informar as vendas. Só entram os pedidos confirmados a partir de agora.');
    return true;
  }

  /**
   * Direto para a página da plataforma, com a marca da conta: "Autorizar o Google de novo", "Autorizar a Meta de novo"
   * (os posts, P19 parte B), o "Conectar de novo" do RegemCast por clique e o "Liberar no Regem" dos pedidos de plano pelo
   * Mister (P55). Verdadeiro = está indo.
   */
  async function irAutorizar(provider: 'google' | 'meta' | 'regem' | 'regemcast', brandId: string): Promise<boolean> {
    const r = await chamar(() => api.POST('/v1/connections', { body: { provider, brand_id: brandId } }));
    if (!r.ok) {
      avisar(mensagemDe(r.problema), { tipo: 'perigo' });
      return false;
    }
    const destino = enderecoSeguro(r.data.authorize_url);
    if (!destino) {
      avisar('A plataforma devolveu um endereço inválido. Tente de novo; se continuar, fale com o suporte.', { tipo: 'perigo' });
      return false;
    }
    avisar(`Indo para a página ${daPlataforma(provider)} para você autorizar…`);
    window.location.assign(destino);
    return true;
  }
  const autorizarGoogle = (brandId: string) => irAutorizar('google', brandId);

  /** A conversão foi escolhida no diálogo: a situação nova entra na tela e o foco vai para o cartão da conta. */
  function conversaoEscolhida(v: ContaDasVendas, resposta: GoogleConversionsResponse) {
    const antes = v.conta.destination;
    const depois = resposta.accounts.find((a) => a.connected_account_id === v.conta.connected_account_id)?.destination ?? null;
    // Confirmar a mesma conversão, com ela informando, não muda nada no servidor: o aviso não promete um recomeço.
    const igual = antes !== null && antes.stopped_at === null && depois !== null && depois.conversion_action_id === antes.conversion_action_id && depois.starts_at === antes.starts_at;
    aplicarVendas(resposta);
    setDialogo(null);
    setFocoDasVendas((f) => ({ conta: v.conta.connected_account_id, n: f.n + 1 }));
    avisar(
      igual
        ? 'Nada mudou: o Liame já informa as vendas para esta conversão.'
        : `Pronto. O Liame começa a informar as vendas confirmadas a partir de agora; a primeira sai ${esperaPorExtenso(v.esperaMin)} depois da confirmação.`,
    );
  }

  const cartaoDasVendas = (v: ContaDasVendas) => (
    <CartaoVendasGoogle
      key={v.conta.connected_account_id}
      conta={v.conta}
      agora={agora}
      esperaMin={v.esperaMin}
      janelaDias={v.janelaDias}
      podeGerir={v.podeGerir}
      pedirFoco={focoDasVendas.conta === v.conta.connected_account_id ? focoDasVendas.n : 0}
      aoAutorizar={() => autorizarGoogle(v.brandId)}
      aoEscolher={() => setDialogo({ tipo: 'conversao', vendas: v })}
      aoParar={() => pararVendas(v)}
      aoVoltar={() => voltarVendas(v)}
    />
  );

  const conexaoDaFaixa = acomp?.conexao ?? null;
  const vazio = dados !== null && !linhas.length && !autorizacoes.length;
  return (
    <section aria-labelledby="h-contas">
      <div className="view-cab anima" style={{ ['--i' as string]: 0 }}>
        <div>
          <h1 id="h-contas" ref={titulo} tabIndex={-1}>
            Contas conectadas
          </h1>
          <p>As plataformas de onde a equipe lê os seus números. Você só autoriza; nenhuma senha ou token aparece aqui.</p>
        </div>
        {podeConectar && (
          <button className="btn btn--primary" type="button" disabled={!dados || !marcas.length} onClick={() => setDialogo({ tipo: 'conectar', marca: null })}>
            <Icone nome="plus" />
            Conectar plataforma
          </button>
        )}
      </div>

      {faixa && (
        <FaixaVolta
          faixa={faixa}
          aoEscolher={() => conexaoDaFaixa && setDialogo({ tipo: 'escolher', conexao: conexaoDaFaixa })}
          aoTentarDeNovo={
            podeConectar && dados
              ? () => setDialogo({ tipo: conexaoDaFaixa?.provider === 'regem' && podeRegem ? 'regem' : 'conectar', marca: conexaoDaFaixa?.brand_id ?? null })
              : null
          }
          aoConferirDeNovo={() => setAcomp((a) => (a ? { ...a, tentativas: 0 } : a))}
        />
      )}

      {avisoDoRegem && (
        <FaixaDeAviso
          tipo={avisoDoRegem.tipo}
          icone={<Icone nome={avisoDoRegem.tipo === 'perigo' ? 'alert-circle' : 'alert'} />}
          titulo={avisoDoRegem.titulo}
          texto={avisoDoRegem.texto}
          acao={
            podeConectar && podeRegem ? (
              <button
                className={avisoDoRegem.tipo === 'perigo' ? 'btn btn--primary' : 'btn'}
                type="button"
                onClick={() => setDialogo({ tipo: 'regem', marca: linhas.find((l) => l.loja)?.brandId ?? null })}
              >
                {avisoDoRegem.botao}
              </button>
            ) : undefined
          }
        />
      )}

      {semPermissao && (
        <FaixaDeAviso
          tipo="perigo"
          icone={<Icone nome="alert-circle" />}
          titulo={semPermissao.titulo}
          texto={semPermissao.texto}
          acao={
            podeConectar ? (
              <button className="btn btn--primary" type="button" onClick={() => disparar(irAutorizar('meta', semPermissao.brandId))}>
                {CONVITE_DOS_POSTS.botao}
              </button>
            ) : undefined
          }
        />
      )}

      {convites.map((convite) => (
        <FaixaDeAviso
          key={convite.provider}
          tipo="acao"
          icone={<Icone nome="plug" />}
          titulo={convite.textos.titulo}
          texto={convite.textos.texto}
          acao={
            podeConectar ? (
              <button className="btn btn--primary" type="button" onClick={() => disparar(irAutorizar(convite.provider, convite.brandId))}>
                {convite.textos.botao}
              </button>
            ) : undefined
          }
        />
      ))}

      {chaveDeIa.carga.tipo === 'ok' &&
        faixasDaQueda(chaveDeIa.carga.dados, 'contas', agora).map((f) => (
          <FaixaDeAviso
            key={f.chave}
            tipo={f.tipo}
            icone={<Icone nome={f.icone} />}
            titulo={f.titulo}
            texto={f.texto}
            acao={
              <a className="btn" href="#chave-de-ia">
                Ir para a chave de IA
              </a>
            }
          />
        ))}

      {estado.tipo === 'carregando' && <TabelaCarregando />}
      {estado.tipo === 'erro' && (
        <div className="card">
          <Estado
            icone="alert"
            perigo
            titulo="Não deu para carregar as contas"
            acao={
              <button className="btn" type="button" onClick={() => disparar(carregar())}>
                <Icone nome="refresh" />
                Tentar de novo
              </button>
            }
          >
            {mensagemDe(estado.problema)}
          </Estado>
        </div>
      )}

      {vazio && (
        <div className="card anima" style={{ ['--i' as string]: 1 }}>
          <Estado
            icone="plug"
            titulo="Conecte suas plataformas de anúncio"
            acao={
              podeConectar && marcas.length ? (
                <div className="vazio-acoes">
                  <button className="btn btn--primary" type="button" onClick={() => setDialogo({ tipo: 'conectar', marca: null })}>
                    Conectar a Meta
                  </button>
                  <button className="btn" type="button" onClick={() => setDialogo({ tipo: 'conectar', marca: null })}>
                    Conectar o Google (Ads e Analytics)
                  </button>
                  {podeRegem && (
                    <button className="btn" type="button" onClick={() => setDialogo({ tipo: 'regem', marca: null })}>
                      Conectar o Regem (vendas)
                    </button>
                  )}
                </div>
              ) : undefined
            }
          >
            {podeConectar
              ? `Com a Meta e o Google conectados, a equipe lê gasto, cliques, conversas e vendas todo dia, e avisa quando algo sai do normal.${
                  podeRegem ? ' Com o Regem, o Liame confirma no caixa quais pedidos vieram dos anúncios.' : ''
                }`
              : 'Nenhuma plataforma conectada ainda. Quem administra a conta conecta a Meta e o Google aqui.'}
          </Estado>
        </div>
      )}

      {dados && linhas.length > 0 && (
        <div className="anima" style={{ ['--i' as string]: 1 }}>
          <div className="filtros" role="group" aria-label="Filtrar contas">
            <button className="chip" type="button" aria-pressed={filtro === 'todas'} onClick={() => setFiltro('todas')}>
              Todas <span className="num">{linhas.length}</span>
            </button>
            <button className="chip" type="button" aria-pressed={filtro === 'problema'} onClick={() => setFiltro('problema')}>
              Precisam de você <span className="num">{problemas}</span>
            </button>
          </div>
          <div className="table-wrap contas-tabela">
            <table className="tabela">
              <caption className="sr-only">{legenda}</caption>
              <thead>
                <tr>
                  <th scope="col">Conta</th>
                  <th scope="col">Plataforma</th>
                  <th scope="col">Dados</th>
                  <th scope="col">Última leitura</th>
                  <th scope="col">
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visiveis.map((l) => (
                  <LinhaConta
                    key={l.id}
                    conta={l}
                    agora={agora}
                    podeConectar={podeConectar}
                    aoReconectar={() => setDialogo({ tipo: l.provider === 'regem' ? 'regem' : 'conectar', marca: l.brandId })}
                    aoDesligar={() => desligar(l)}
                  />
                ))}
                {!visiveis.length && (
                  <tr className="linha-vazia">
                    <td colSpan={5}>Nenhuma conta precisa de você agora.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {dados && (autorizacoes.length > 0 || vendas.contas.length > 0) && (
        <div className="anima" style={{ ['--i' as string]: 2 }}>
          <h2 className="sub-titulo">Autorizações</h2>
          <p className="sub-desc">Cada autorização é o &ldquo;sim&rdquo; que alguém deu na Meta, no Google, no Regem ou no RegemCast. Revogar para a leitura de todas as contas dela.</p>
          {dados.vendasDesatualizadas && (
            <p className="aut-txt aut-txt--atencao conv-desatualizado" role="status">
              <Icone nome="alert" pequeno />
              <span>Não deu para atualizar as vendas informadas ao Google agora. O que aparece é o da última leitura.</span>
              <button className="btn btn--sm" type="button" onClick={() => disparar(carregar())}>
                Tentar de novo
              </button>
            </p>
          )}
          <ul className="autorizacoes">
            {autorizacoes.map((c) => (
              <Fragment key={c.id}>
              {c.provider === 'regem' ? (
                <CartaoAutorizacaoRegem
                  conexao={c}
                  podeConectar={podeConectar}
                  aoEscolher={c.status === 'aguardando_escolha' && escolhiveis(c, existentes).length ? () => setDialogo({ tipo: 'escolher', conexao: c }) : null}
                  aoConectar={podeRegem ? () => setDialogo({ tipo: 'regem', marca: c.brand_id }) : null}
                  aoRevogar={() => setDialogo({ tipo: 'revogar', conexao: c })}
                  escritaLigada={Boolean(dados?.escritaRegem)}
                  pedidos={
                    comPedidosDoMister.has(c.id) ? (
                      <BlocoPedidosMister
                        marcaId={c.brand_id}
                        versao={dados}
                        agora={agora}
                        podeConectar={podeConectar}
                        aoLiberar={podeRegem && dados.regemPorClique ? () => irAutorizar('regem', c.brand_id) : null}
                      />
                    ) : null
                  }
                />
              ) : (
              <CartaoAutorizacao
                conexao={c}
                agora={agora}
                podeConectar={podeConectar}
                informaVendas={vendas.marcas.has(c.brand_id) && c.scopes.includes(ESCOPO_DE_INFORMAR_VENDAS)}
                perfil={c.provider === 'google' ? perfilNaAutorizacao(c, dados.perfil) : null}
                site={c.provider === 'google' ? searchConsoleNaAutorizacao(c, dados.searchConsole) : null}
                canais={c.provider === 'meta' ? canaisNaAutorizacao(c, dados.posts) : null}
                procurando={acomp?.origem === 'procurar' && acomp.id === c.id && (!acomp.conexao || emConferencia(acomp.conexao))}
                aoEscolher={
                  // Esperando a escolha; ou já valendo, com conta de outra autorização que vence antes (renovar), que não tem
                  // a permissão nova (informar vendas; na Meta, a escrita, ERR-138; a de publicar, P19 parte B) ou com loja do
                  // perfil (P17, parte B), site do Search Console (P18, parte B), Página ou Instagram (P19, parte B) por ligar.
                  (c.status === 'aguardando_escolha' && escolhiveis(c, existentes).length) ||
                  (c.status === 'ativa' &&
                    escolhiveis(c, existentes).some(
                      (o) =>
                        o.renovar ||
                        o.permissao ||
                        o.escrita ||
                        o.token ||
                        o.publicar ||
                        o.comentarios ||
                        o.mensagens ||
                        ((ehLojaDoPerfil(o.conta.provider) || ehSiteDoSearchConsole(o.conta.provider) || ehCanalDaMeta(o.conta.provider)) && !o.conta.linked),
                    ))
                    ? () => setDialogo({ tipo: 'escolher', conexao: c })
                    : null
                }
                aoReconectar={
                  // O RegemCast se conecta de novo pela autorização por clique, direto para a página de lá; sem ela, o
                  // diálogo da Meta e do Google não teria como (era o beco sem saída): o cartão diz que é com a DMS.
                  c.provider === 'regemcast'
                    ? podeRegemcast
                      ? () => disparar(irAutorizar('regemcast', c.brand_id))
                      : null
                    : () => setDialogo({ tipo: 'conectar', marca: c.brand_id })
                }
                aoAutorizar={() => disparar(irAutorizar(c.provider === 'meta' ? 'meta' : 'google', c.brand_id))}
                aoProcurar={() => disparar(procurar(c))}
                aoRevogar={() => setDialogo({ tipo: 'revogar', conexao: c })}
              />
              )}
              {(vendasDaAutorizacao.get(c.id) ?? []).map(cartaoDasVendas)}
              </Fragment>
            ))}
            {(vendasDaAutorizacao.get('') ?? []).map(cartaoDasVendas)}
          </ul>
        </div>
      )}

      {dados && <CartaoDmsGraph />}

      {dados && <ChaveDeIaNasContas estado={chaveDeIa} reserva={titulo} agora={agora} />}

      {dialogo?.tipo === 'conectar' && (
        <DialogoConectar
          marcas={marcas}
          marcaInicial={dialogo.marca}
          reserva={titulo}
          aoFechar={() => setDialogo((d) => (d?.tipo === 'conectar' ? null : d))}
          aoIr={(a) => avisar(`Indo para a página ${daPlataforma(a)} para você autorizar…`)}
          aoRegem={podeRegem ? (marca) => setDialogo({ tipo: 'regem', marca }) : null}
          comRegemcast={podeRegemcast}
          vendasAoGoogle={vendas.marcas}
          mudaAnuncios={dados?.escritaAnuncios ?? []}
          comPerfil={Boolean(dados?.perfil)}
          comSearchConsole={Boolean(dados?.searchConsole)}
          comPosts={Boolean(dados?.posts)}
        />
      )}
      {dialogo?.tipo === 'regem' && (
        <DialogoConectarRegem
          marcas={marcas}
          marcaInicial={dialogo.marca}
          reserva={titulo}
          aoFechar={() => setDialogo((d) => (d?.tipo === 'regem' ? null : d))}
          aoIr={() => avisar('Indo para o Regem para o presidente autorizar…')}
          porClique={Boolean(dados?.regemPorClique)}
        />
      )}
      {dialogo?.tipo === 'escolher' && dialogo.conexao.provider === 'regem' && (
        <DialogoLojasRegem
          conexao={dialogo.conexao}
          existentes={existentes}
          reserva={titulo}
          escritaLigada={Boolean(dados?.escritaRegem)}
          aoFechar={() => setDialogo(null)}
          aoLigar={(texto) => {
            avisar(texto);
            limparVolta();
            recarregarAvisos();
            disparar(carregar());
          }}
        />
      )}
      {dialogo?.tipo === 'escolher' && dialogo.conexao.provider !== 'regem' && (
        <DialogoEscolher
          conexao={dialogo.conexao}
          existentes={existentes}
          marca={nomeDaMarca(dialogo.conexao.brand_id)}
          reserva={titulo}
          aoFechar={() => setDialogo(null)}
          aoLigar={(texto) => {
            avisar(texto);
            limparVolta();
            recarregarAvisos();
            disparar(carregar());
          }}
        />
      )}
      {dialogo?.tipo === 'conversao' && (
        <DialogoConversao
          conta={dialogo.vendas.conta}
          esperaMin={dialogo.vendas.esperaMin}
          reserva={titulo}
          aoFechar={() => setDialogo((d) => (d?.tipo === 'conversao' ? null : d))}
          aoEscolher={(resposta) => conversaoEscolhida(dialogo.vendas, resposta)}
          aoAutorizar={() => disparar(autorizarGoogle(dialogo.vendas.brandId))}
        />
      )}
      {dialogo?.tipo === 'revogar' && (
        <DialogoRevogar
          conexao={dialogo.conexao}
          reserva={titulo}
          aoFechar={() => setDialogo(null)}
          aoRevogar={() => {
            avisar('Autorização revogada. A leitura das contas dela parou.');
            recarregarAvisos();
            disparar(carregar());
          }}
        />
      )}
    </section>
  );
}

function TabelaCarregando() {
  return (
    <div className="table-wrap" aria-busy="true">
      <p className="sr-only">Carregando as contas…</p>
      <div style={{ display: 'grid', gap: 14, padding: 16 }} aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr', gap: 16 }}>
            <span className="esqueleto" style={{ height: 14 }} />
            <span className="esqueleto" style={{ height: 14 }} />
            <span className="esqueleto" style={{ height: 14 }} />
            <span className="esqueleto" style={{ height: 14 }} />
          </span>
        ))}
      </div>
    </div>
  );
}
