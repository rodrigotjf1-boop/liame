'use client';

import {
  cabeNaFranquiaDoGraph,
  type ContentPlanItem,
  type DmsGraphSituation,
  MEDIA_CREATE_GRAPH_PROVIDER,
  MEDIA_CREATE_SECONDS,
  MEDIA_CREATE_SIZES,
  type MediaCreateKind,
  type MediaCreateProvider,
  type MediaCreateSize,
  type MediaCreateSource,
} from '@liame/contracts';
import { useEffect, useRef, useState } from 'react';
import { Icone } from '@/components/ui/icone';
import { api, chamar } from '@/lib/api';
import { disparar } from '@/lib/disparar';
import {
  CONTINUA_MARCADA,
  conferirPedidoDaCriacaoNaTela,
  criacoesUsadas,
  custoDaCriada,
  custoPeloGraph,
  escolhaEmPalavras,
  franquiaDoTipo,
  mesDaFranquia,
  motivoDaFranquia,
  motivoDaOpcao,
  motivoDoGraph,
  NOME_DO_PROVEDOR,
  NOTA_DO_L1,
  nomeDoModeloDeMidia,
  type OpcoesDaCriacao,
  ondeFicaOSimbolo,
  PEDIDO_DA_CRIACAO_MAX,
  porqueForaDaCriacao,
  precoDaEscolha,
  precoPeloGraph,
  rotuloDoCriar,
  rotuloDoUsar,
  simboloAntesDeCriar,
  situacaoDaCriacao,
  tituloDaCriacao,
  type ViaDaCriacao,
  viaInicial,
} from './criar-com-ia-textos';
import { AmostraDoSimbolo } from './simbolo-de-ia';

// "Criar do zero com IA" na gaveta do item (A7, W15d; o P52, "Criar a imagem com IA" e "Criar o vídeo com IA"; os limites
// L1 a L6), só com as funções `criacao_ia` e `chave_ia`: no item sem produto, a imagem no feed e no Story e o vídeo no
// Reels, pela chave de IA da empresa no Google ou na OpenAI. As opções vêm do servidor (`GET .../media-create`): o
// provedor com o modelo, se pode criar agora (senão o porquê: "Em avaliação" até os evals passarem, sem a chave, a chave
// que caiu, o teto) e o preço de cada tamanho ou duração ANTES de criar (Termos 10.2). O pedido (até 200 letras, opcional)
// passa pela mesma régua do servidor. A mídia criada chega conferida pelo Compliance, com o selo "Criado com IA", e só
// entra no item com "Usar esta imagem"; "Criar outra" conta de novo; "Deixar de lado" fica com a mídia de antes.
//
// Desde a W15g (o P54, aprovado em 11/12/2026): a franquia do DMS Graph é a outra opção de "Por onde criar" (D-A7-128). A
// chave que pode criar vem marcada; a chave que caiu não marca nada, e nada passa calado ao Graph (D-A7-129). A gaveta lê a
// franquia ao abrir (`GET /v1/dms-graph`) e só oferece o que cabe: as durações que não cabem ficam desligadas (D-A7-131); a
// recusa do Graph na hora é quem decide, e nenhuma gasta. A mídia criada sai com o símbolo de IA em forma de chip (o padrão
// de Minha marca), e quem opera as campanhas tira ou põe de volta, sem criar de novo nem gastar (D-A7-137).

export type AcaoDaCriacao = 'criar' | 'new' | 'previous' | 'simbolo';
export type PedidoDaCriacaoNaTela = {
  kind: MediaCreateKind;
  provider: MediaCreateProvider;
  size: MediaCreateSize | null;
  seconds: number | null;
  prompt: string;
  source: MediaCreateSource;
};

type Props = {
  item: ContentPlanItem;
  planoId: string;
  podeDecidir: boolean;
  podeVerFotos: boolean;
  /** Quem cuida da chave de IA (o Dono): a frase do porquê diz onde resolver. */
  ehDono: boolean;
  pro: boolean;
  ocupado: AcaoDaCriacao | null;
  algumIndo: boolean;
  erro: { texto: string; noCampo: boolean } | null;
  /** Manda o pedido; devolve verdadeiro quando foi (o formulário fecha e a situação mostra a fila). */
  aoCriar: (pedido: PedidoDaCriacaoNaTela) => Promise<boolean>;
  aoEscolher: (keep: 'new' | 'previous') => void;
  /** "Tirar o símbolo de IA" (`false`) e "Pôr o símbolo de volta" (`true`), na mídia criada (W15g). */
  aoSimbolo?: (mark: boolean) => void;
  idBase: string;
  /** As opções já lidas (o teste da tela desenha sem a rede); a gaveta lê de novo ao abrir. */
  opcoesIniciais?: OpcoesDaCriacao | null;
  /** A situação do DMS Graph já lida (o teste da tela); sem ela, a gaveta lê ao abrir quando o Graph é uma opção. */
  graphInicial?: DmsGraphSituation | null;
};

type Leitura = { tipo: 'lendo' } | { tipo: 'ok'; r: OpcoesDaCriacao; g: DmsGraphSituation | null } | { tipo: 'erro' };

const MAIS_CURTO = Math.min(...MEDIA_CREATE_SECONDS);

export function CriarComIaDoItem({
  item,
  planoId,
  podeDecidir,
  podeVerFotos,
  ehDono,
  pro,
  ocupado,
  algumIndo,
  erro,
  aoCriar,
  aoEscolher,
  aoSimbolo,
  idBase,
  opcoesIniciais = null,
  graphInicial = null,
}: Props) {
  const c = item.ai_create ?? null;
  const [leitura, setLeitura] = useState<Leitura>(opcoesIniciais ? { tipo: 'ok', r: opcoesIniciais, g: graphInicial } : { tipo: 'lendo' });
  const [tentativa, setTentativa] = useState(0);
  const [aberto, setAberto] = useState(false);
  const [escolhida, setEscolhida] = useState<ViaDaCriacao | null>(null);
  const [tamanho, setTamanho] = useState<MediaCreateSize>('1K');
  const [segundos, setSegundos] = useState<number>(6);
  const [texto, setTexto] = useState('');
  const [erroDaTela, setErroDaTela] = useState<string | null>(null);
  const campo = useRef<HTMLTextAreaElement>(null);
  const erroRef = useRef<HTMLParagraphElement>(null);
  const indo = useRef(false);
  const vez = useRef(0);

  // As opções valem para o que o item é agora: a leitura se refaz quando a criação muda (e depois de uma recusa). Só a
  // leitura mais nova vale (V64). Com o Graph entre as opções, a franquia é lida junto (D-A7-131); a leitura que falha
  // deixa a franquia nula — a tela não marca por ela, e a recusa do Graph na hora decide.
  const chave = `${item.id}|${c?.status ?? ''}|${c?.media_id ?? ''}|${c?.requests_used ?? 0}|${c?.mark ?? ''}|${tentativa}|${erro?.texto ?? ''}`;
  useEffect(() => {
    const minha = ++vez.current;
    disparar(
      chamar(() => api.GET('/v1/content/plans/{id}/items/{itemId}/media-create', { params: { path: { id: planoId, itemId: item.id } } })).then(async (r) => {
        if (!r.ok) {
          if (minha === vez.current) setLeitura({ tipo: 'erro' });
          return;
        }
        const g = r.data.graph ? await chamar(() => api.GET('/v1/dms-graph')) : null;
        if (minha === vez.current) setLeitura({ tipo: 'ok', r: r.data, g: g?.ok ? g.data : null });
      }),
    );
  }, [chave, planoId, item.id]);

  // A recusa que chega depois do desenho leva o foco: a do campo ao campo, a da parte à frase dela (V86).
  useEffect(() => {
    if (erro?.noCampo) campo.current?.focus();
    else if (erro) erroRef.current?.focus();
  }, [erro]);

  if (leitura.tipo === 'lendo') {
    return null;
  }
  if (leitura.tipo === 'erro') {
    return (
      <section className="p47-g-bloco" aria-labelledby={`${idBase}-t`} data-p52-criar-item="erro">
        <h3 id={`${idBase}-t`}>Criar do zero com IA</h3>
        <p className="p47-nota" role="alert">
          <Icone nome="alert" pequeno />
          <span>
            As opções de criar com IA não abriram agora.{' '}
            <button className="btn btn--sm" type="button" onClick={() => setTentativa((t) => t + 1)}>
              Tentar de novo
            </button>
          </span>
        </p>
      </section>
    );
  }
  const r = leitura.r;
  // A função desligada: a gaveta fica como antes. O item fora: só o item com produto diz por quê.
  if (r.state === 'desligada') return null;
  if (r.state === 'item_fora' || !r.kind) {
    const porque = porqueForaDaCriacao(r.reason);
    return porque ? (
      <p className="p47-nota" data-p52-criar-item="fora">
        <Icone nome="info" pequeno />
        <span>{porque}</span>
      </p>
    ) : null;
  }

  const tipo = r.kind;
  const img = tipo === 'imagem';
  const s = c ? situacaoDaCriacao(c, item.photo_id ?? null) : null;
  const emCurso = !!s?.emCurso;
  const pronta = c?.status === 'feita' && !!c.media_id;
  const limite = r.requests_used >= r.requests_max;

  // O DMS Graph: a opção do servidor e a franquia lida. O que cabe se confere pelo vídeo mais curto (ou 1 imagem).
  const g = r.graph ?? null;
  const resetsOn = leitura.g?.create?.resets_on ?? null;
  const quota = franquiaDoTipo(leitura.g, tipo);
  const cabe = cabeNaFranquiaDoGraph(tipo, img ? null : MAIS_CURTO, quota);
  const graphPode = !!g?.available && (cabe === 'cabe' || cabe === 'sem_leitura');
  const motivoG = g ? (motivoDoGraph(g, tipo) ?? motivoDaFranquia(cabe, tipo, quota, resetsOn)) : null;
  const resta = quota ? Math.max(0, quota.total - quota.used) : null;

  // A via marcada: a da pessoa, senão a inicial (a chave que pode; a que caiu não marca nada; o Graph que pode). Sem o
  // Graph entre as opções (a W15d), a primeira chave fica marcada mesmo sem poder, com o porquê na faixa.
  const primeiraChave = r.options[0];
  const via = escolhida ?? (g ? viaInicial(r.options, graphPode) : (viaInicial(r.options, false) ?? (primeiraChave ? { source: 'chave' as const, provider: primeiraChave.provider } : null)));
  const peloGraph = via?.source === 'graph';
  const opcao = via?.source === 'chave' ? (r.options.find((o) => o.provider === via.provider) ?? null) : null;
  const total = r.options.length + (g ? 1 : 0);
  // O vídeo pelo Graph: a duração que não cabe nos segundos que restam desce para a maior que cabe.
  const cabeNoGraph = (d: number) => resta === null || d <= resta;
  const seg = !img && peloGraph && !cabeNoGraph(segundos) ? Math.max(MAIS_CURTO, ...MEDIA_CREATE_SECONDS.filter(cabeNoGraph)) : segundos;
  const viaPode = peloGraph ? graphPode : !!opcao?.available;
  const caiu = r.options.some((o) => o.reason === 'chave_caiu');
  const motivo = peloGraph ? motivoG : opcao ? motivoDaOpcao(opcao, tipo, ehDono) : null;
  const emAvaliacao = (peloGraph ? g?.reason : opcao?.reason) === 'em_avaliacao';
  const estimativa = opcao?.estimates.find((e) => (img ? e.size === tamanho : e.seconds === seg)) ?? null;
  // "Criar outra" abre o formulário por baixo da pronta: a mídia de agora sai quando a nova for pedida.
  const podeCriarAgora = podeDecidir && viaPode && !limite && !emCurso && (!pronta || aberto);
  const nenhuma = !r.options.some((o) => o.available) && !graphPode;
  const porqueDoBotao = !via
    ? nenhuma
      ? 'Nenhuma forma pode criar agora.'
      : 'Escolha por onde criar.'
    : !viaPode
      ? (motivo ?? 'Nenhum provedor cria esta mídia agora.')
      : limite
        ? `Este item já usou as ${r.requests_max} criações com IA.`
        : null;
  const mostrarForm = podeDecidir && !emCurso && (aberto || !pronta);
  const erroDoCampo = erroDaTela ?? (erro?.noCampo ? erro.texto : null);
  const erroDaParte = erro && !erro.noCampo ? erro.texto : null;
  const idForm = `${idBase}-form`;
  const idPedido = `${idBase}-pedido`;
  const idPorque = `${idBase}-porque`;
  const previa = r.preview && c?.media_id && r.preview.media_id === c.media_id ? r.preview : null;
  const comSimbolo = previa?.mark ?? c?.mark ?? null;
  const padraoComSimbolo = r.mark_default ?? true;
  const quadrada = item.format === 'foto' || item.format === 'carrossel';
  const criadaPeloGraph = c?.source === 'graph';

  function criar() {
    if (indo.current || algumIndo || !via || !podeCriarAgora) return;
    const recusa = conferirPedidoDaCriacaoNaTela(texto);
    if (recusa) {
      setErroDaTela(recusa);
      campo.current?.focus();
      return;
    }
    indo.current = true;
    setErroDaTela(null);
    const provider = via.source === 'graph' ? MEDIA_CREATE_GRAPH_PROVIDER : via.provider;
    disparar(
      aoCriar({ kind: tipo, provider, size: img ? tamanho : null, seconds: img ? null : seg, prompt: texto.trim(), source: via.source }).then((foi) => {
        indo.current = false;
        if (foi) {
          setTexto('');
          setAberto(false);
        }
      }),
    );
  }

  /** A descrição de cada opção: o custo quando pode, o porquê quando não pode (D-A7-128). */
  const descricaoDaChave = (o: (typeof r.options)[number]) => {
    const porque = motivoDaOpcao(o, tipo, ehDono);
    const e = o.estimates.find((x) => (img ? x.size === tamanho : x.seconds === seg)) ?? o.estimates[0];
    return porque ?? (e ? `${precoDaEscolha(e, o.provider)}.` : '');
  };
  const descricaoDoGraph = graphPode ? custoPeloGraph(tipo, seg, quota, resetsOn) : (motivoG ?? '');
  const tituloDoGraph = `Pela franquia do DMS Graph · ${nomeDoModeloDeMidia(g?.model ?? '')}`;

  return (
    <section className="p47-g-bloco" aria-labelledby={`${idBase}-t`} data-p52-criar-item={tipo}>
      <h3 id={`${idBase}-t`}>{tituloDaCriacao(tipo)}</h3>
      {s && c && (
        <div className="p51-ia-feito" data-p52-criacao-situacao={c.status}>
          <p className="p51-ia-linha" role={s.emCurso ? 'status' : undefined}>
            <span className={`st ${s.classe}`}>
              <span className="dot" />
              {s.rotulo}
            </span>
            <span>{s.frase}</span>
          </p>
          {c.explanation && (
            <p className="p47-ia">
              <Icone nome="sparkles" pequeno />
              <span>
                <b>O Criativo:</b> {c.explanation}
              </span>
            </p>
          )}
          {pro && c.model && (
            <p className="campo-dica">
              Modelo: <code>{c.model}</code> ({criadaPeloGraph ? 'DMS Graph' : NOME_DO_PROVEDOR[c.provider]}){c.size ? `, ${c.size}` : ''}
              {c.seconds ? `, ${c.seconds} segundos em 720p` : ''}.
            </p>
          )}
        </div>
      )}
      {pronta && c && (
        <div className="p52-criada" data-p52-criada>
          {previa ? (
            previa.kind === 'video' ? (
              // biome-ignore lint/a11y/useMediaCaption: o vídeo criado não tem fala; a legenda do post leva o texto.
              <video
                className="p51-versao-foto p52-criada-midia"
                src={previa.url}
                controls
                preload="metadata"
                aria-label={comSimbolo ? 'O vídeo criado com IA, com o símbolo de IA no canto inferior direito' : 'O vídeo criado com IA'}
              />
            ) : (
              <img
                className="p51-versao-foto p52-criada-midia"
                src={previa.url}
                alt={comSimbolo ? 'A imagem criada com IA, com o símbolo de IA no canto inferior direito' : 'A imagem criada com IA'}
                decoding="async"
                loading="lazy"
                referrerPolicy="no-referrer"
              />
            )
          ) : (
            <p className="lite-frase">{podeVerFotos ? 'A prévia não abriu agora; dá para escolher mesmo assim.' : 'A prévia não pode ser mostrada aqui: você não vê as Fotos da marca.'}</p>
          )}
          <p className="p52-acoes">
            <span className="st st--ia">
              <Icone nome="sparkles" pequeno />
              Criado com IA
            </span>
            {comSimbolo !== null && (
              <span className={`st ${comSimbolo ? 'st--ia' : 'st--espera'}`} data-p54-simbolo-situacao={comSimbolo ? 'com' : 'sem'}>
                <span className="dot" />
                {comSimbolo ? 'Com o símbolo de IA' : 'Sem o símbolo de IA'}
              </span>
            )}
            {!img && criadaPeloGraph && (
              <span className="st st--espera">
                <span className="dot" />
                Sai sem som
              </span>
            )}
            <span className="st st--espera">Sai marcado como IA no Instagram</span>
          </p>
          {comSimbolo !== null && podeDecidir && aoSimbolo && (
            <div className="p47-acoes">
              <button
                className="btn btn--sm"
                type="button"
                data-p54-simbolo={comSimbolo ? 'tirar' : 'por'}
                onClick={() => aoSimbolo(!comSimbolo)}
                disabled={algumIndo}
                aria-busy={ocupado === 'simbolo' || undefined}
              >
                <Icone nome={comSimbolo ? 'eye-off' : 'sparkles'} pequeno />
                {ocupado === 'simbolo' ? 'Guardando…' : comSimbolo ? 'Tirar o símbolo de IA' : 'Pôr o símbolo de volta'}
              </button>
            </div>
          )}
          {comSimbolo !== null && !podeDecidir && <p className="campo-dica">Quem tira ou põe o símbolo é quem opera as campanhas (o Dono, o Administrador ou o Gestor).</p>}
          {comSimbolo === false && (
            <div className="p54-continua" data-p54-continua>
              <b>Mesmo sem o símbolo, continua marcado:</b>
              <ul>
                {CONTINUA_MARCADA.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
          )}
          <p className="campo-dica">{custoDaCriada(c)} A mídia de antes fica no item até você escolher. Nada sai sem a sua aprovação.</p>
          {pro && comSimbolo !== null && (
            <div className="p54-de-perto" data-p54-de-perto>
              <h4 className="p54-sec">O símbolo de perto</h4>
              <AmostraDoSimbolo />
              <p className="campo-dica">{ondeFicaOSimbolo(quadrada)} A altura é de 5,9% da largura do quadro (64 px em 1080), nunca menos de 40 px.</p>
              <p className="campo-dica">O original fica guardado sem o símbolo; a versão com ele é uma cópia ao lado. Tirar ou pôr só muda qual vai ao post: não cria de novo nem gasta.</p>
              <p className="campo-dica">
                Vai com o símbolo ao Instagram e ao Facebook. No pacote do TikTok vai o original, sem o símbolo: as regras do TikTok não deixam a integração pôr marca d'água.
              </p>
            </div>
          )}
          {podeDecidir && !aberto && (
            <div className="p47-acoes">
              <button className="btn btn--sm btn--primary" type="button" data-p52-usar onClick={() => aoEscolher('new')} disabled={algumIndo} aria-busy={ocupado === 'new' || undefined}>
                {ocupado === 'new' ? 'Guardando…' : rotuloDoUsar(tipo)}
              </button>
              <button
                className="btn btn--sm"
                type="button"
                data-p52-criar-outra
                onClick={() => setAberto(true)}
                disabled={algumIndo || limite}
                aria-describedby={limite ? `${idBase}-limite` : undefined}
              >
                {img ? 'Criar outra' : 'Criar outro'}
              </button>
              <button className="btn btn--sm btn--ghost" type="button" data-p52-deixar onClick={() => aoEscolher('previous')} disabled={algumIndo} aria-busy={ocupado === 'previous' || undefined}>
                {ocupado === 'previous' ? 'Guardando…' : 'Deixar de lado'}
              </button>
            </div>
          )}
          {limite && (
            <p className="campo-dica" id={`${idBase}-limite`}>
              Este item já usou as {r.requests_max} criações com IA.
            </p>
          )}
        </div>
      )}
      {erroDaParte && (
        <p className="campo-erro" role="alert" ref={erroRef} tabIndex={-1}>
          {erroDaParte}
        </p>
      )}
      {mostrarForm && (
        <div className="p51-mp" data-p52-criar-form id={idForm}>
          {caiu && graphPode && !escolhida && (
            <div className="faixa faixa--atencao" role="status" data-p54-chave-caiu>
              <span className="faixa-ic">
                <Icone nome="alert" />
              </span>
              <span className="faixa-txt">
                <b>A chave de IA da empresa caiu</b>
                <span>
                  A criação pela chave parou, e nada passa sozinho para o DMS Graph. Se quiser criar agora, escolha o Graph:{' '}
                  {img ? 'usa 1 imagem da franquia.' : `usa ${seg} segundos da franquia de vídeo.`}
                </span>
              </span>
            </div>
          )}
          {g && !via && nenhuma && (
            <div className="faixa faixa--atencao" role="status" id={idPorque} data-p54-nenhuma>
              <span className="faixa-ic">
                <Icone nome="pause" />
              </span>
              <span className="faixa-txt">
                <b>Não dá para criar agora</b>
                <span>Nenhuma das formas pode criar. O motivo de cada uma está abaixo, com o que resolve.</span>
              </span>
            </div>
          )}
          <p className="p47-nota">
            <Icone nome="info" pequeno />
            <span>{NOTA_DO_L1}</span>
          </p>
          {total > 1 ? (
            <fieldset className="campo">
              <legend>Por onde criar</legend>
              <div className="opcoes">
                {r.options.map((o) => (
                  <label className="opcao" key={o.provider} data-p52-provedor={o.provider}>
                    <input
                      type="radio"
                      name={`${idBase}-via`}
                      value={o.provider}
                      checked={via?.source === 'chave' && via.provider === o.provider}
                      disabled={!o.available || algumIndo}
                      onChange={() => setEscolhida({ source: 'chave', provider: o.provider })}
                    />
                    <span className="opcao-txt">
                      <b>
                        Pela chave da empresa {o.provider === 'google' ? 'no' : 'na'} {NOME_DO_PROVEDOR[o.provider]} · {nomeDoModeloDeMidia(o.model)}
                      </b>
                      <span className="p51-nivel-custo">{descricaoDaChave(o)}</span>
                    </span>
                  </label>
                ))}
                {g && (
                  <label className="opcao" key="graph" data-p52-provedor="graph">
                    <input
                      type="radio"
                      name={`${idBase}-via`}
                      value="graph"
                      checked={peloGraph}
                      disabled={!graphPode || algumIndo}
                      onChange={() => setEscolhida({ source: 'graph' })}
                    />
                    <span className="opcao-txt">
                      <b>{tituloDoGraph}</b>
                      <span className="p51-nivel-custo">{descricaoDoGraph}</span>
                      {quota && quota.total > 0 && (
                        <span className="p54-op-meta">
                          <span className="dg-barra" role="img" aria-label={`${quota.used} de ${quota.total} ${img ? 'imagens usadas' : 'segundos usados'} ${mesDaFranquia(resetsOn)}`}>
                            <i style={{ width: `${Math.min(Math.round((quota.used / quota.total) * 100), 100)}%` }} />
                          </span>
                        </span>
                      )}
                    </span>
                  </label>
                )}
              </div>
              {!via && !nenhuma && (
                <p className="campo-dica" id={idPorque}>
                  Escolha por onde criar.
                </p>
              )}
            </fieldset>
          ) : g ? (
            <p className="lite-frase">
              {tituloDoGraph}. {descricaoDoGraph}
            </p>
          ) : (
            opcao && (
              <p className="lite-frase">
                Pela chave da empresa {opcao.provider === 'google' ? 'no' : 'na'} {NOME_DO_PROVEDOR[opcao.provider]}, com o {nomeDoModeloDeMidia(opcao.model)}.
              </p>
            )
          )}
          {via && !viaPode && motivo && (
            <div className={`faixa ${emAvaliacao ? 'faixa--acao' : 'faixa--atencao'}`} role="status" id={idPorque}>
              <span className="faixa-ic">
                <Icone nome={emAvaliacao ? 'flask' : 'key'} />
              </span>
              <span className="faixa-txt">
                <b>{emAvaliacao ? 'Em avaliação' : 'Não dá para criar agora'}</b>
                <span>{motivo}</span>
              </span>
            </div>
          )}
          {img ? (
            <div className="campo">
              <label htmlFor={`${idBase}-tam`}>Tamanho</label>
              <select id={`${idBase}-tam`} className="input" value={tamanho} onChange={(e) => setTamanho(e.target.value as MediaCreateSize)} disabled={algumIndo}>
                {MEDIA_CREATE_SIZES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <p className="campo-dica">
                {peloGraph ? 'Pelo DMS Graph, 1K e 2K contam 1 imagem cada.' : 'O Story e o feed usam 1K; o 2K custa mais e só vale quando a foto vai ser vista grande.'}
              </p>
            </div>
          ) : (
            <div className="campo">
              <label htmlFor={`${idBase}-dur`}>Duração (em 720p)</label>
              <select
                id={`${idBase}-dur`}
                className="input"
                value={seg}
                onChange={(e) => setSegundos(Number(e.target.value))}
                disabled={algumIndo}
                aria-describedby={peloGraph && resta !== null && resta < Math.max(...MEDIA_CREATE_SECONDS) ? `${idBase}-dur-dica` : undefined}
              >
                {MEDIA_CREATE_SECONDS.map((d) => {
                  const nao = peloGraph && graphPode && !cabeNoGraph(d);
                  return (
                    <option key={d} value={d} disabled={nao}>
                      {d} segundos{nao ? ` (restam ${resta})` : ''}
                    </option>
                  );
                })}
              </select>
              {peloGraph && resta !== null && resta < Math.max(...MEDIA_CREATE_SECONDS) && (
                <p className="campo-dica" id={`${idBase}-dur-dica`}>
                  Restam {resta} segundos neste mês: as durações maiores ficam desligadas. Escolha uma mais curta ou espere a franquia voltar.
                </p>
              )}
            </div>
          )}
          {via && viaPode && (peloGraph || (opcao && estimativa)) && (
            <p className="p52-custo" data-p52-custo>
              {peloGraph ? precoPeloGraph(tipo, seg) : `${escolhaEmPalavras(estimativa!)}: ${precoDaEscolha(estimativa!, opcao!.provider)}.`}
            </p>
          )}
          {!img && peloGraph && graphPode && (
            <p className="p52-acoes">
              <span className="st st--espera">
                <span className="dot" />
                Sai sem som
              </span>
              <span className="campo-dica">O DMS Graph entrega o vídeo sem áudio. Pôr som fica para uma parte própria do Liame.</span>
            </p>
          )}
          <p className="campo-dica" data-p54-simbolo-padrao={padraoComSimbolo ? 'com' : 'sem'}>
            {simboloAntesDeCriar(padraoComSimbolo)}
          </p>
          <div className="campo">
            <label htmlFor={idPedido}>Pedido para a IA nesta mídia (opcional)</label>
            <textarea
              ref={campo}
              className="input"
              id={idPedido}
              rows={2}
              maxLength={PEDIDO_DA_CRIACAO_MAX}
              value={texto}
              placeholder={img ? 'Ex.: luzes de Natal quentes, fundo vermelho' : 'Ex.: luzes piscando devagar, fundo de madeira'}
              onChange={(e) => {
                setTexto(e.target.value);
                setErroDaTela(null);
              }}
              disabled={algumIndo}
              aria-invalid={erroDoCampo ? true : undefined}
              aria-describedby={[`${idPedido}-n`, ...(erroDoCampo ? [`${idPedido}-erro`] : [])].join(' ')}
            />
            <span className={`p51-contador${texto.length >= PEDIDO_DA_CRIACAO_MAX - 20 ? ' p51-contador--perto' : ''}`} id={`${idPedido}-n`}>
              {texto.length} de {PEDIDO_DA_CRIACAO_MAX} letras
            </span>
          </div>
          {erroDoCampo && (
            <p className="campo-erro" id={`${idPedido}-erro`} role="alert">
              {erroDoCampo}
            </p>
          )}
          <p className="campo-dica">
            {criacoesUsadas(r)} O Criativo escreve o pedido ao gerador, depois das regras fixas; o Compliance da mídia criada confere antes de ela chegar aqui.
          </p>
          {pro && opcao && (
            <p className="campo-dica">
              Modelo: <code>{opcao.model}</code>; o preço é o da página do {NOME_DO_PROVEDOR[opcao.provider]} lida em 11/12/2026, e o real vem do registro de uso.
            </p>
          )}
          {pro && peloGraph && g && (
            <p className="campo-dica">
              Fonte e modelo: <code>{img ? 'criar_imagem' : 'criar_video'}</code> do DMS Graph; o modelo é o da rota do Graph (<code>{g.model}</code>), e a resposta não diz qual foi.
              {img ? '' : ' A tarefa é consultada a cada 15 s, com prazo de 10 min.'} A gaveta leu a franquia ao abrir; quem decide é a resposta do Graph na hora de criar, e nenhuma recusa gasta.
            </p>
          )}
          {porqueDoBotao && viaPode && (
            <p className="p47-nota" id={idPorque}>
              <Icone nome="info" pequeno />
              <span>{porqueDoBotao}</span>
            </p>
          )}
          <div className="p47-acoes">
            {aberto && (
              <button className="btn btn--sm" type="button" onClick={() => setAberto(false)} disabled={algumIndo}>
                Cancelar
              </button>
            )}
            <button
              className="btn btn--sm btn--primary"
              type="button"
              data-p52-criar={tipo}
              onClick={criar}
              disabled={algumIndo || !podeCriarAgora}
              aria-describedby={porqueDoBotao ? idPorque : undefined}
              aria-busy={ocupado === 'criar' || undefined}
            >
              <Icone nome="sparkles" pequeno />
              {ocupado === 'criar' ? 'Mandando…' : rotuloDoCriar(tipo)}
            </button>
          </div>
        </div>
      )}
      {!podeDecidir && !s && <p className="lite-frase">Quem cria post pode criar {img ? 'a imagem' : 'o vídeo'} deste item com IA.</p>}
    </section>
  );
}
