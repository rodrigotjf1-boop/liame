'use client';

import type { BrandPhoto } from '@liame/contracts';
import Link from 'next/link';
import { type RefObject, useEffect, useId, useRef, useState } from 'react';
import type { Prova } from '@/lib/chave-de-acesso';
import { ApagarDasRedes, type FeitoDoApagar } from '@/components/agenda/apagar-das-redes';
import { contagemDoCarrossel, ehCarrossel, fotosDoCarrossel, PROPORCAO_EM_PALAVRAS, proporcaoDoPost } from '@/components/agenda/carrossel-do-post';
import { FotosDoCarrossel } from '@/components/agenda/fotos-do-carrossel';
import { MarcadoComoIa, SeloDeIa } from '@/components/agenda/marca-de-ia';
import { PreviasDoPost } from '@/components/agenda/previas-do-post';
import { SituacaoDosCanais } from '@/components/agenda/situacao-dos-canais';
import { ehStory, notaDoStory } from '@/components/agenda/story-do-post';
import { avisoDoApagar, deOndeSai, noFuso, podeApagar, podeTentarDeNovo, storyFicaNaPagina } from '@/components/agenda/textos';
import { CABE_NO_REELS, conferidoDoVideo, duracaoDoVideo, ehPostComVideo, ehVideoPronto, PREPARO_ANTES, SEM_PREPARO, videoSemPreparo } from '@/components/agenda/video-do-post';
import { ConfirmaNaLinha } from '@/components/ui/confirma-na-linha';
import { resumoDaEdicao } from '@/components/fotos/edicao';
import { Icone } from '@/components/ui/icone';
import { disparar } from '@/lib/disparar';
import { BarraDaDecisao, type Decisao } from './barra-da-decisao';
import type { Feito } from './detalhe-mensagem';
import { MudarAHora } from './mudar-a-hora';
import { type AcaoDePost, horaJaPassou, MOTIVOS_DO_POST, postApresentado, quandoDoPost, resultadoDoPost } from './post-textos';
import { aprovacaoParcial, cabecalhoDe, type Grupo, identidadeDoPlano, prazoDe } from './textos';

// O post em Aprovações (P19, aprovado pelo dono em 21/10/2026; A6, Z5c, parte 4): quem pediu, a frase do modo simples,
// a prévia de cada canal (a foto, com o recorte do Instagram, e o texto), o que foi conferido e a decisão com o código do
// app. Decidido: o resultado (agendado, publicando, publicado, em parte, não saiu, cancelado, recusado, expirado), o que
// aconteceu em cada canal, no agendado "Cancelar o post" (sem o código: tira o risco, D-A6-23) e "Mudar a hora" (com o
// código de novo, D-A6-55), no canal que não saiu, "Tentar de novo" (A6, Z5d; D-A6-54), e, no post no ar, "Apagar das
// redes", com o código do app (A6, Z5d, parte 7; D-A6-57). O pedido de apagar também abre aqui, com o que aconteceu. O
// carrossel (PC7, parte 2): a prévia com as fotos e a lista delas na ordem, para quem aprova saber o que aprova.

type Props = {
  acao: AcaoDePost;
  grupo: Grupo | null;
  agora: Date;
  pro: boolean;
  /** Pode aprovar e recusar (`acoes.aprovar`). */
  podeDecidir: boolean;
  /** Pode cancelar o post agendado (`campanhas.operar`, como na Agenda). */
  podeOperar: boolean;
  podeVerContas: boolean;
  temApp: boolean;
  /** A pessoa tem chave de acesso: ela vem primeiro ao aprovar (D-A7-56). */
  temChave?: boolean;
  /** A foto do post (das Fotos); nula quando ela não pôde ser lida, saiu das Fotos ou quem vê não vê as Fotos. No post com vídeo, o vídeo. */
  foto: BrandPhoto | null;
  /** A foto original, quando a do post foi editada pelo DMS Graph (F4) e a original ainda está em Fotos. */
  fotoOriginal?: BrandPhoto | null;
  /** No post com vídeo, a foto escolhida como capa (P37), quando ela está na lista das Fotos. */
  capaFoto?: BrandPhoto | null;
  /** As Fotos das marcas dos pedidos, para as fotos do carrossel (PC7, parte 2). */
  fotos?: ReadonlyMap<string, BrandPhoto>;
  titulo: RefObject<HTMLHeadingElement | null>;
  campoCodigo: RefObject<HTMLInputElement | null>;
  aoVoltar: () => void;
  aoAprovar: (acao: AcaoDePost, prova: Prova) => Promise<Decisao>;
  aoRecusar: (acao: AcaoDePost, motivo: string) => Promise<Decisao>;
  aoCancelar: (acao: AcaoDePost) => Promise<Feito>;
  /** "Tentar de novo" no canal que não saiu (A6, Z5d): a tela pede, avisa e lê de novo. */
  aoTentarDeNovo: (acao: AcaoDePost, canal: string) => Promise<Feito>;
  /** "Mudar a hora" do post aprovado (A6, Z5d; D-A6-55): a tela pede com o código, avisa e abre o pedido novo. */
  aoMudarAHora: (acao: AcaoDePost, publishAt: string, prova: Prova) => Promise<Feito>;
  /** "Apagar das redes" (A6, Z5d, parte 7; D-A6-57): a tela pede com o código, avisa e abre o pedido de apagar. */
  aoApagar: (acao: AcaoDePost, prova: Prova) => Promise<FeitoDoApagar>;
  /** A foto não carregou (o endereço de 5 minutos venceu): a tela pede endereços novos. */
  aoFalharImagem: () => void;
};

const MOTIVOS = MOTIVOS_DO_POST.map((m) => ({ valor: m, rotulo: m }));

export function DetalhePost({
  acao,
  grupo,
  agora,
  pro,
  podeDecidir,
  podeOperar,
  podeVerContas,
  temApp,
  temChave = false,
  foto,
  fotoOriginal = null,
  capaFoto = null,
  fotos,
  titulo,
  campoCodigo,
  aoVoltar,
  aoAprovar,
  aoRecusar,
  aoCancelar,
  aoTentarDeNovo,
  aoMudarAHora,
  aoApagar,
  aoFalharImagem,
}: Props) {
  const ids = useId();
  const post = acao.post;
  const p = postApresentado(acao, agora);
  const cab = cabecalhoDe(acao, agora);
  const plano = identidadeDoPlano(acao);
  const prazo = prazoDe(acao, agora);
  const hoje = noFuso(agora, post.timezone).dia;
  // O post com vídeo (P37, parte B): o vídeo da lista das Fotos e o que muda nas frases ("o texto, o vídeo, a capa").
  const comVideo = ehPostComVideo(post);
  const video = comVideo && foto && ehVideoPronto(foto) ? foto : null;
  // O carrossel (PC7, parte 2): as fotos na ordem e a proporção da primeira no Instagram; a aprovação vale para elas, e a
  // editada pelo DMS Graph aparece no que foi conferido, com o lugar dela.
  const carrossel = ehCarrossel(post) ? fotosDoCarrossel(post, fotos) : null;
  const proporcao = carrossel ? proporcaoDoPost(post, carrossel[0]?.foto ?? null) : '1:1';
  const comInstagram = post.channels.some((c) => c.channel === 'instagram');
  const editadasNoCarrossel = (carrossel ?? []).flatMap((f) => {
    const r = f.foto ? resumoDaEdicao(f.foto) : null;
    return r ? [`Foto ${f.posicao}: ${r}`] : [];
  });
  const resumoEditada = !comVideo && !carrossel && foto ? resumoDaEdicao(foto) : null;
  const [verOriginal, setVerOriginal] = useState(false);
  const fotoDaPrevia = resumoEditada && verOriginal && fotoOriginal ? fotoOriginal : foto;
  const oQueMuda = ehStory(post)
    ? `${comVideo ? 'o vídeo' : 'a foto'} ou os canais`
    : comVideo
      ? 'o texto, o vídeo, a capa ou os canais'
      : carrossel
        ? 'o texto, as fotos, a ordem, o recorte ou os canais'
        : 'o texto, a foto ou os canais';
  const cancelarBt = useRef<HTMLButtonElement>(null);
  const [cancelando, setCancelando] = useState<'nao' | 'confirmando' | 'enviando'>('nao');
  const [erroAoCancelar, setErroAoCancelar] = useState<string | null>(null);
  // "Manter": o foco volta ao botão depois que ele volta à tela (no efeito, depois do commit; V27, ERR-185).
  const [focarCancelar, setFocarCancelar] = useState(0);
  useEffect(() => {
    if (focarCancelar) cancelarBt.current?.focus();
  }, [focarCancelar]);

  // "Tentar de novo" no canal que não saiu (A6, Z5d; D-A6-54): o canal que está sendo pedido e a recusa.
  const [tentando, setTentando] = useState<string | null>(null);
  const [erroAoTentar, setErroAoTentar] = useState<string | null>(null);
  // "Mudar a hora" (A6, Z5d, parte 4): o formulário aberto.
  const [mudando, setMudando] = useState(false);
  // "Apagar das redes" (A6, Z5d, parte 7): o formulário com o código no lugar do botão; "Manter" devolve o foco ao botão.
  const [apagando, setApagando] = useState(false);
  const apagarBt = useRef<HTMLButtonElement>(null);
  const [focarApagar, setFocarApagar] = useState(0);
  useEffect(() => {
    if (focarApagar) apagarBt.current?.focus();
  }, [focarApagar]);

  // Outro pedido aberto: a confirmação, o formulário e o erro eram do anterior.
  useEffect(() => {
    setCancelando('nao');
    setErroAoCancelar(null);
    setErroAoTentar(null);
    setMudando(false);
    setApagando(false);
  }, [acao.id]);

  async function cancelar() {
    setCancelando('enviando');
    setErroAoCancelar(null);
    const r = await aoCancelar(acao);
    setCancelando('nao');
    if (!r.ok) setErroAoCancelar(r.texto);
  }

  async function tentarDeNovo(canal: string) {
    setTentando(canal);
    setErroAoTentar(null);
    const r = await aoTentarDeNovo(acao, canal);
    setTentando(null);
    if (!r.ok) setErroAoTentar(r.texto);
  }

  const voltar = (
    <button className="btn btn--ghost btn--sm voltar" type="button" onClick={aoVoltar}>
      <Icone nome="chevron-left" />
      Voltar para a lista
    </button>
  );
  const cabecalho = (
    <>
      <div className="det-cab">
        <span>
          <b>{cab.quem}</b> {cab.verbo}
        </span>
        <span>· {cab.quando}</span>
      </div>
      <h2 className="det-titulo" id="ap-det-titulo" ref={titulo} tabIndex={-1}>
        {p.titulo}
      </h2>
    </>
  );
  const previas = (
    <>
      <div className="secao">
        <p className="rotulo-marca">Como sai</p>
        {/* A marca de IA (PC15, parte 1; L3, L4): quem aprova vê antes que o post sai marcado como IA no Instagram. */}
        {post.ai_media && <MarcadoComoIa midia={post.ai_media} carrossel={!!carrossel} />}
        <PreviasDoPost key={acao.id} post={post} foto={fotoDaPrevia} capaFoto={capaFoto} fotos={fotos} aoFalharImagem={aoFalharImagem} />
      </div>
      {carrossel && (
        <div className="secao">
          <p className="rotulo-marca">As fotos, na ordem</p>
          <FotosDoCarrossel
            fotos={carrossel}
            proporcao={proporcao}
            comInstagram={comInstagram}
            rotulo={`As ${carrossel.length} fotos do carrossel, na ordem`}
            aoFalharImagem={aoFalharImagem}
          />
        </div>
      )}
    </>
  );

  if (grupo !== 'pendente') {
    const r = resultadoDoPost(acao, agora);
    const mostraCanais = ['publicado', 'em_parte', 'nao_saiu', 'publicando', 'apagado'].includes(post.status);
    const podeCancelar = podeOperar && post.status === 'agendado';
    // Mudar a hora (A6, Z5d; D-A6-23 e D-A6-55): quem pode aprovar, no pedido aprovado do post que espera a hora.
    const podeMudar = podeDecidir && post.status === 'agendado' && acao.status === 'aprovada' && acao.id === post.action_id;
    // Apagar das redes (A6, Z5d, parte 7; D-A6-57): quem pode aprovar, no pedido que é o do post (o de publicar, ou o
    // último de apagar), com o post no ar em algum canal.
    const podeApagarAqui = podeDecidir && podeApagar(post, agora) && (acao.id === post.action_id || acao.id === post.removal?.action_id);
    const story = ehStory(post);
    // O pedido de apagar que deixou o post no ar num canal já diz o porquê no resultado; o de publicar, logo abaixo.
    const naoApagou = acao.tool === 'post_apagar' ? null : avisoDoApagar(post);
    return (
      <>
        {voltar}
        {cabecalho}
        <p className="plano-id">Plano {plano.plano}</p>
        <div className="secao">
          <div className={`resultado${r.tom ? ` resultado--${r.tom}` : ''}`} role={r.tom === 'falha' ? 'alert' : 'status'} id={`${ids}-resultado`}>
            <Icone nome={r.icone} />
            <span>
              <b>{r.titulo}</b> {r.texto}
            </span>
          </div>
          {mostraCanais && (
            <SituacaoDosCanais
              post={post}
              fuso={post.timezone}
              hoje={hoje}
              agora={agora}
              rotulo="Em cada canal"
              tentar={podeOperar ? { aoTentar: (canal) => disparar(tentarDeNovo(canal)), ocupado: tentando } : null}
            />
          )}
          {erroAoTentar && (
            <p className="campo-erro" role="alert">
              {erroAoTentar}
            </p>
          )}
          {videoSemPreparo(post, (c) => podeTentarDeNovo(c, agora)) && (
            <p className="nota" data-po-sem-preparo>
              <Icone nome="info" />
              <span>{SEM_PREPARO.nota}</span>
            </p>
          )}
          {naoApagou && (
            <p className="alerta-versao" role="status" data-po-nao-apagou>
              <Icone nome="alert" pequeno />
              <span>
                {story ? 'Tirar do ar' : 'Apagar das redes'}: {naoApagou}
              </span>
            </p>
          )}
          {podeApagarAqui && (
            <div className="desfazer">
              {apagando ? (
                <ApagarDasRedes
                  id={`${ids}-apagar`}
                  deOnde={deOndeSai(post)}
                  temApp={temApp}
                  temChave={temChave}
                  story={story}
                  naPagina={storyFicaNaPagina(post)}
                  aoApagar={(prova) => aoApagar(acao, prova)}
                  aoManter={() => {
                    setApagando(false);
                    setFocarApagar((n) => n + 1);
                  }}
                />
              ) : (
                <>
                  <button ref={apagarBt} className="btn btn--perigo" type="button" data-po-apagar onClick={() => setApagando(true)}>
                    <Icone nome="undo" pequeno />
                    {story ? 'Tirar do ar' : 'Apagar das redes'}
                  </button>
                  <p className="nota">
                    <Icone nome="info" />
                    <span>
                      {story
                        ? 'Tirar do ar tira o Story do Instagram antes das 24 horas e pede o código do app. Não desfaz quem já viu.'
                        : 'Apagar tira o post de cada canal em que ele está no ar e pede o código do app. Não desfaz quem já viu.'}
                    </span>
                  </p>
                </>
              )}
            </div>
          )}
          {(podeCancelar || podeMudar) && (
            <div className="desfazer">
              {podeCancelar &&
                (cancelando === 'nao' ? (
                  <button ref={cancelarBt} className="btn" type="button" data-po-cancelar onClick={() => setCancelando('confirmando')}>
                    <Icone nome="x" pequeno />
                    Cancelar o post
                  </button>
                ) : (
                  <ConfirmaNaLinha
                    texto="O post não sai em nenhum canal."
                    rotulo="Cancelar o post"
                    rotuloOcupado="Cancelando…"
                    voltar="Manter"
                    ocupado={cancelando === 'enviando'}
                    aoConfirmar={() => disparar(cancelar())}
                    aoCancelar={() => {
                      setCancelando('nao');
                      setFocarCancelar((n) => n + 1);
                    }}
                  />
                ))}
              {podeMudar && cancelando === 'nao' && (
                <button className="btn" type="button" data-po-mudar-hora aria-expanded={mudando} aria-controls={`${ids}-mudar`} onClick={() => setMudando((m) => !m)}>
                  <Icone nome="clock" pequeno />
                  Mudar a hora
                </button>
              )}
              {erroAoCancelar && (
                <p className="campo-erro" role="alert">
                  {erroAoCancelar}
                </p>
              )}
              <p className="nota">
                <Icone nome="info" />
                <span>
                  {podeCancelar ? 'Cancelar não pede o código do app: o post não sai.' : ''}
                  {podeCancelar && podeMudar ? ' ' : ''}
                  {podeMudar ? 'Mudar a hora pede o código do app de novo: a hora muda quem vê o post.' : ''}
                </span>
              </p>
            </div>
          )}
          {podeMudar && (
            <div id={`${ids}-mudar`} hidden={!mudando}>
              {mudando && (
                <MudarAHora
                  id={`${ids}-mudar-form`}
                  post={post}
                  agora={agora}
                  temApp={temApp}
                  temChave={temChave}
                  aoMudar={(publishAt, prova) => aoMudarAHora(acao, publishAt, prova)}
                />
              )}
            </div>
          )}
          {(post.status === 'nao_saiu' || post.status === 'em_parte') && podeVerContas && (
            <div className="desfazer">
              <Link className="btn" href="/contas">
                <Icone nome="plug" pequeno />
                Abrir Contas conectadas
              </Link>
            </div>
          )}
        </div>
        {previas}
      </>
    );
  }

  const parcial = aprovacaoParcial(acao);
  const tarde = horaJaPassou(post, agora);
  return (
    <>
      {voltar}
      {cabecalho}
      {!pro && (
        <div className="secao secao--lite">
          <p className="lite-frase lite-frase--grande">{p.resumo}</p>
          <div className="lite-chips">
            {ehStory(post) && <span className="lite-chip">{video ? `Vídeo · ${duracaoDoVideo(video)}` : 'Foto'} · 24 h no ar</span>}
            {video && !ehStory(post) && <span className="lite-chip">Vídeo · {duracaoDoVideo(video)}</span>}
            {carrossel && <span className="lite-chip">{contagemDoCarrossel(carrossel.length)}</span>}
            {post.ai_media && <SeloDeIa midia={post.ai_media} />}
            <span className="risco risco--medio">{ehStory(post) ? 'Story público' : 'Post público'}</span>
            <span className="lite-chip">{prazo}</span>
          </div>
        </div>
      )}
      {tarde && (
        <p className="alerta-versao" role="status">
          <Icone nome="clock" pequeno />
          <span>A hora marcada ({quandoDoPost(post, agora)}) já passou. Aprovado agora, o post sai em seguida, entre 8h e 22h no fuso da empresa.</span>
        </p>
      )}
      <p className="plano-id">
        Plano {plano.plano} · hash <b>{plano.hash}</b> · a aprovação vale para este post nos canais escolhidos: mudar {oQueMuda} é outro pedido
      </p>
      {previas}
      <div className="secao">
        <p className="rotulo-marca">O que foi conferido</p>
        {ehStory(post) ? (
          <p className="nota">
            <Icone nome="info" />
            <span>{notaDoStory(post)}</span>
          </p>
        ) : (
          <p className="nota">
            <Icone nome="check-circle" />
            <span>A política conferiu os textos: nenhuma palavra que a empresa ou a marca não usam.</span>
          </p>
        )}
        {video && !ehStory(post) ? (
          <>
            <p className="nota">
              <Icone nome="video" />
              <span>{conferidoDoVideo(post, video, capaFoto)}</span>
            </p>
            <p className="nota">
              <Icone nome="check-circle" />
              <span>{CABE_NO_REELS(video)}</span>
            </p>
          </>
        ) : carrossel ? (
          <>
            <p className="nota">
              <Icone nome="image" />
              <span>
                {editadasNoCarrossel.length
                  ? `${editadasNoCarrossel.join(' ')} O carrossel sai marcado como IA no Instagram (a marca vale para o post inteiro). As outras são das Fotos da marca, como elas são.`
                  : 'As fotos são das Fotos da marca, como elas são: sem edição e sem imagem feita por IA.'}
              </span>
            </p>
            <p className="nota">
              <Icone nome="layers" />
              <span>
                {comInstagram ? `No Instagram, as ${carrossel.length} fotos saem em ${PROPORCAO_EM_PALAVRAS[proporcao]}, como a primeira, cada uma no recorte que você vê.` : ''}
                {comInstagram && post.channels.some((c) => c.channel === 'facebook') ? ' ' : ''}
                {post.channels.some((c) => c.channel === 'facebook') ? 'Na Página, as fotos vão inteiras, num post só.' : ''}
              </span>
            </p>
          </>
        ) : resumoEditada ? (
          <div className="dg-na-aprovacao">
            <p className="nota">
              <Icone nome="image" />
              <span>
                <b>{verOriginal && fotoOriginal ? 'Mostrando a foto original. ' : ''}</b>
                {resumoEditada} O post sai marcado como IA no Instagram.
              </span>
            </p>
            {fotoOriginal && (
              <button className="btn btn--sm" type="button" aria-pressed={verOriginal} onClick={() => setVerOriginal((v) => !v)}>
                {verOriginal ? 'Ver a editada' : 'Ver a original'}
              </button>
            )}
          </div>
        ) : (
          <p className="nota">
            <Icone nome={comVideo ? 'video' : 'image'} />
            <span>
              {comVideo
                ? 'O vídeo é um dos vídeos da tela Fotos, como a loja gravou: sem edição e sem imagem feita por IA.'
                : 'A foto é uma das Fotos da marca, como ela é: sem edição e sem imagem feita por IA.'}
            </span>
          </p>
        )}
        <p className="nota">
          <Icone nome="clock" />
          <span>
            Na hora marcada, o Liame consulta o limite de posts do dia do Instagram{ehStory(post) ? ' (os Stories contam junto dos posts)' : ''} e publica uma vez só em cada canal.
            {ehStory(post) ? ' O Story fica no ar por 24 horas e some sozinho.' : ''}
          </span>
        </p>
        {comVideo && (
          <p className="nota">
            <Icone nome="clock" />
            <span>{PREPARO_ANTES}</span>
          </p>
        )}
        <p className="nota">
          <Icone nome="undo" />
          <span>{p.desfazer}</span>
        </p>
        <p className="nota">
          <Icone nome="clock" />
          <span>Prazo: {prazo}. Se ninguém decidir, o pedido expira e nada é publicado.</span>
        </p>
      </div>
      {parcial && (
        <p className="alerta-versao" role="status">
          <Icone nome="info" pequeno />
          <span>{parcial}</span>
        </p>
      )}
      {podeDecidir ? (
        <BarraDaDecisao
          key={`${acao.id}:${acao.plan_hash}`}
          ids={ids}
          temApp={temApp}
          temChave={temChave}
          campoCodigo={campoCodigo}
          motivos={MOTIVOS}
          dica={`O código de 6 números que o app autenticador mostra agora. A aprovação vale para este post: mudar ${oQueMuda} é outro pedido.`}
          aoAprovar={(prova) => aoAprovar(acao, prova)}
          aoRecusar={(motivo) => aoRecusar(acao, motivo)}
        />
      ) : (
        <p className="nota ap-so-leitura">
          <Icone nome="lock" />
          <span>Só quem pode aprovar decide este pedido. Você acompanha por aqui.</span>
        </p>
      )}
    </>
  );
}
