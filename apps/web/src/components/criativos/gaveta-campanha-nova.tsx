'use client';

import type { AdPieceResponse, BrandPhoto, InstagramMedia, NewCampaignObjective, NewCampaignOptionsResponse, NewCampaignResponse } from '@liame/contracts';
import Link from 'next/link';
import { type FormEvent, Fragment, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { videoNoTempo } from '@/components/agenda/video-do-post';
import { Icone } from '@/components/ui/icone';
import { useDialogo } from '@/components/ui/use-dialogo';
import { microsDeReais } from '@/components/links/cupons-textos';
import { api, chamar } from '@/lib/api';
import { disparar } from '@/lib/disparar';
import { reaisDeMicros } from '@/lib/formato';
import { useModo } from '@/lib/modo';
import { BlocoDoPost, PostComBebida, PreviaDoPost } from './campanha-do-reels';
import { BairrosDaCampanha } from './bairros-da-campanha';
import {
  AVISO_18,
  CONFERE_ANTES_DE_CRIAR,
  CONFIRMACAO_DA_BEBIDA,
  DESTINO_DA_BEBIDA,
  DICA_DA_CONFIRMACAO_DA_BEBIDA,
  fraseDaFaixa,
  GOOGLE_SEM_BEBIDA,
  MIDIA_DA_BEBIDA,
  PEDIDO_A_META_NA_BEBIDA,
  pecaDeBebidaNaCampanha,
  POSTA_PELO_LIAME,
  QUEM_VE_NA_BEBIDA,
  SE_NAO_BATER,
  SO_CARDAPIO_NA_CAMPANHA_DE_BEBIDA,
  WHATSAPP_FORA_DA_BEBIDA,
} from './bebida-textos';
import { EstimativaDoRaio, type EstimativaNaGaveta } from './estimativa-do-raio';
import {
  linhaDoTopo,
  FREQUENCIA_DO_ALCANCE,
  DO_TOPO,
  type CamposDaCampanha,
  type CampoComErro,
  conferirCampanha,
  destinoDoObjetivo,
  detectorDaLegenda,
  diaDoReels,
  dicaDaConfirmacao,
  dicaDoObjetivo,
  dicaDoRaio,
  duracaoCurta,
  efeitoDaCampanha,
  ehVideo,
  enderecoDoPedirPeca,
  erroDoPedido,
  type ErrosDaCampanha,
  falaDoLinkDaBio,
  nomeDaCampanhaDoPost,
  notaDaElegibilidade,
  notaDoLinkDaBio,
  OBJETIVOS,
  palavrasDoPost,
  paraAnunciarABebida,
  raiosDaLoja,
  recusaDaLegenda,
  SEM_INSTAGRAM_NA_PAGINA,
  temCapa,
  textoDaConfirmacao,
  unidadesDaLegenda,
  VALE_PARA_TODO_POST,
} from './campanha-nova-textos';

// A gaveta "Campanha nova, pausada" (A4, X5, partes 5 e 6; protótipo P42 aprovado em 11/11/2026, D-A4-42 a D-A4-46): a
// peça de texto aprovada com a foto ou o vídeo de Fotos (aberta em Criativos), ou um post já publicado no Instagram, como
// está (aberta em Fotos › Do seu Instagram): o Reels e, desde a PC9, parte 1, a foto e o carrossel, com as palavras de
// cada um, sem tela nova; o objetivo, o raio em volta da loja, a verba e o fim, quem assina e para onde leva, e a prévia
// ao lado. "Pedir a criação" grava o pedido, que espera o código do app em Aprovações. Desde a parte 0 do anúncio de bebida
// (D-A4-59; P53, aprovado em 07/12/2026): a pessoa confirma que a mídia não mostra bebida alcoólica, e o post com a
// legenda que cita bebida abre na recusa, sem o formulário. A peça de bebida (X10; D-A4-53 a D-A4-55): só foto, com a
// confirmação dela, só o cardápio com "Saiba mais", e o que o Liame põe (18+, só os Feeds, a cláusula) à vista.

/** De onde a campanha sai: a peça com as fotos e os vídeos de Fotos (nulo quando Fotos não abriu), ou o post do Instagram. */
export type OrigemDaCampanha = { tipo: 'peca'; peca: AdPieceResponse; midias: BrandPhoto[] | null } | { tipo: 'instagram'; post: InstagramMedia };

/**
 * A sugestão do plano de onde a campanha sai ("Usar a sugestão", PC9, parte 2; P50): os campos que a gaveta abre
 * preenchidos (o objetivo, a loja, o raio, a verba e o fim da proposta) e a sugestão, que vai no pedido (`suggestion_id`)
 * para a origem e o porquê ficarem congelados nele (D-PC-65). A pessoa muda o que quiser antes de pedir.
 */
export type SugestaoNaGaveta = {
  id: string;
  /** "Impulsionar o que foi bem". */
  rotulo: string;
  objetivo: NewCampaignObjective;
  lojaId: string | null;
  raio: number;
  verbaMicros: number;
  fim: string;
  /**
   * O cupom exclusivo da campanha do destaque de oferta (PC9, parte 3; D-PC-61), em palavras: o código e o desconto, ou por
   * que a campanha vai com o link rastreado. O servidor decide no pedido (ele vai no link de pedidos pelo cardápio).
   */
  cupom?: string;
};

interface Props {
  brandId: string;
  origem: OrigemDaCampanha;
  /** A sugestão do plano, quando a gaveta abre por "Usar a sugestão". */
  sugestao?: SugestaoNaGaveta | null;
  opcoes: NewCampaignOptionsResponse;
  /** Hoje no fuso da empresa (`AAAA-MM-DD`): o fim precisa ser depois. */
  hoje: string;
  /** Para onde o foco volta ao fechar quando o botão que abriu sumiu (a peça passou a "Espera a aprovação"). */
  reserva?: RefObject<HTMLElement | null>;
  aoFechar: () => void;
  aoCriado: (c: NewCampaignResponse) => void;
}

export function GavetaCampanhaNova({ brandId, origem, sugestao = null, opcoes, hoje, reserva, aoFechar, aoCriado }: Props) {
  const ids = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  const aviso = useRef<HTMLDivElement>(null);
  const { ref, fechar, devolverFoco } = useDialogo({ focoInicial: titulo, reserva });
  const peca = origem.tipo === 'peca' ? origem.peca : null;
  const post = origem.tipo === 'instagram' ? origem.post : null;
  // As palavras do post (o Reels, a foto ou o carrossel), com o gênero de cada um (V121).
  const doPost = post ? palavrasDoPost(post.kind) : null;
  const midias = origem.tipo === 'peca' ? origem.midias : null;
  // A peça de bebida (X10): a cláusula da versão atual, que o Liame põe no fim do texto e na faixa da foto.
  const bebida = peca?.current.warning ?? null;
  // O vídeo sem capa aparece, marcado: escolhido, a conferência diz por que não serve.
  const prontas = midias ?? [];
  const lojas = opcoes.units;
  const lojaDaSugestao = sugestao?.lojaId ? (lojas.find((u) => u.id === sugestao.lojaId) ?? null) : null;
  const lojaInicial = lojaDaSugestao ?? lojas.find((u) => u.has_address && u.menu_available) ?? lojas.find((u) => u.has_address) ?? lojas[0] ?? null;
  const [campos, setCampos] = useState<CamposDaCampanha>({
    midia: null,
    loja: lojaInicial?.id ?? null,
    nome: post
      ? nomeDaCampanhaDoPost(post.kind, post.published_at, hoje)
      : `${peca!.current.title} · ${new Intl.DateTimeFormat('pt-BR', { month: 'long' }).format(new Date(`${hoje}T12:00:00`))}`.slice(0, 80),
    // A sugestão do plano abre com a proposta dela (D-PC-55 e D-PC-56); sem ela, os padrões da gaveta. A peça de bebida
    // vai só para o cardápio (D-A4-54).
    objetivo: bebida ? 'cardapio' : sugestao ? sugestao.objetivo : lojaInicial && !lojaInicial.menu_available ? 'whatsapp' : 'cardapio',
    raio: sugestao ? sugestao.raio : 5,
    quem: 'raio',
    bairros: [],
    verba: sugestao ? (sugestao.verbaMicros / 1_000_000).toFixed(2).replace('.', ',') : '30,00',
    fim: sugestao ? sugestao.fim : '',
    // A confirmação de que a mídia não mostra bebida nasce desmarcada (D-A4-59; P53).
    confirmou: false,
  });
  const { modo } = useModo();
  // O post com a legenda que cita bebida alcoólica não vira anúncio (D-A4-59): a gaveta diz antes de pedir, no lugar do
  // formulário (o estado `post-legenda` do P53). O servidor confere de novo no pedido e antes de criar na Meta.
  const naLegenda = post?.ad_block?.reason === 'legenda_com_bebida' ? post.ad_block : null;
  const [tipo, setTipo] = useState<'foto' | 'video'>('foto');
  const [aba, setAba] = useState<'instagram' | 'facebook'>('instagram');
  const [erros, setErros] = useState<ErrosDaCampanha>({});
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [criado, setCriado] = useState<NewCampaignResponse | null>(null);
  /** A estimativa de público no raio (R6, D-RG-50): nula enquanto não há o que perguntar à Meta. */
  const [publico, setPublico] = useState<EstimativaNaGaveta | null>(null);
  /** O campo que recebe o foco depois do próximo desenho (os campos ficam desligados enquanto o pedido vai). */
  const [focoEm, setFocoEm] = useState<CampoComErro | null>(null);

  useEffect(() => {
    if (!focoEm || enviando) return;
    ref.current?.querySelector<HTMLElement>(`[data-campo="${focoEm}"]`)?.focus();
    setFocoEm(null);
  }, [focoEm, enviando, ref]);
  // O pedido criado troca o formulário pelo "Pedido criado": o foco vai para o título novo.
  useEffect(() => {
    if (criado) titulo.current?.focus();
  }, [criado]);

  const loja = lojas.find((u) => u.id === campos.loja) ?? null;
  const midia = prontas.find((m) => m.id === campos.midia) ?? null;
  const lista = prontas.filter((m) => (tipo === 'video') === ehVideo(m));
  const pagina = opcoes.page?.name ?? null;
  // O post sai em nome do Instagram ligado à Página: sem ele, a Meta não aceita (a mesma recusa do servidor).
  const semInstagram = post && opcoes.page && !opcoes.instagram ? { code: 'sem-instagram-na-pagina', title: 'A Página não tem o Instagram ligado', detail: SEM_INSTAGRAM_NA_PAGINA } : null;
  const bloqueio = opcoes.blocks[0] ?? semInstagram;
  const semEndereco = loja !== null && !loja.has_address;
  const destino = destinoDoObjetivo(campos.objetivo, loja, pagina);
  const raios = raiosDaLoja(loja);
  const publicoPequeno = publico !== null && typeof publico === 'object' && publico.status === 'pronta' && publico.enough === false;

  // A estimativa ao abrir e ao trocar a loja ou o raio, só com a loja no endereço e nada impedindo o pedido. Vale só a
  // resposta da leitura mais nova (a troca rápida de raio não deixa uma resposta velha por cima).
  const lojaId = loja?.id ?? null;
  const lojaComPonto = loja?.has_address ?? false;
  // O post que não vira anúncio pela legenda (D-A4-59) também não pergunta o público à Meta.
  const temBloqueio = bloqueio !== null || naLegenda !== null;
  const porBairros = campos.quem === 'bairros';
  const bairrosTexto = campos.bairros.join(',');
  useEffect(() => {
    if (!lojaId || !lojaComPonto || temBloqueio || (porBairros && !bairrosTexto)) {
      setPublico(null);
      return;
    }
    let viva = true;
    setPublico('lendo');
    // Espera o raio parar de mudar (as setas do teclado passam por vários) antes de perguntar à Meta.
    const espera = setTimeout(() => {
      disparar(
        chamar(() =>
          api.GET('/v1/new-campaigns/audience-estimate', {
            params: { query: { brand_id: brandId, unit_id: lojaId, ...(porBairros ? { districts: bairrosTexto } : { radius_km: campos.raio }) } },
          }),
        ).then((r) => {
          if (viva) setPublico(r.ok ? r.data : 'falhou');
        }),
      );
    }, 350);
    return () => {
      viva = false;
      clearTimeout(espera);
    };
  }, [brandId, lojaId, lojaComPonto, temBloqueio, campos.raio, porBairros, bairrosTexto]);

  function mudar(p: Partial<CamposDaCampanha>, campo?: CampoComErro) {
    setCampos((c) => ({ ...c, ...p }));
    if (campo) setErros((e) => ({ ...e, [campo]: undefined }));
    setErroGeral(null);
  }

  function focar(e: ErrosDaCampanha) {
    const ordem: CampoComErro[] = ['midia', 'confirmacao', 'loja', 'nome', 'objetivo', 'bairros', 'verba', 'fim'];
    const primeiro = ordem.find((c) => e[c]);
    if (primeiro) setFocoEm(primeiro);
  }

  async function mandar(ev: FormEvent) {
    ev.preventDefault();
    if (enviando) return;
    // O que impede pedir (a conta, a Página, a loja sem o endereço, o público pequeno no raio): o aviso recebe o foco.
    if (bloqueio || semEndereco || publicoPequeno) return aviso.current?.focus();
    const e = conferirCampanha(campos, opcoes, prontas, hoje, post !== null, post?.kind ?? null, bebida !== null);
    setErros(e);
    if (Object.values(e).some(Boolean)) return focar(e);
    setEnviando(true);
    const r = await chamar(() =>
      api.POST('/v1/new-campaigns', {
        body: {
          brand_id: brandId,
          ...(post ? { instagram_media_id: post.id } : { piece_id: peca!.id, media_id: campos.midia! }),
          unit_id: campos.loja!,
          name: campos.nome.trim(),
          objective: campos.objetivo,
          ...(campos.quem === 'bairros' ? { districts: campos.bairros } : { radius_km: campos.raio }),
          daily_budget_micros: Number(microsDeReais(campos.verba)),
          ...(campos.fim ? { end_date: campos.fim } : {}),
          ...(sugestao ? { suggestion_id: sugestao.id } : {}),
          // A conferência acima garante a caixa marcada (D-A4-59); na peça de bebida, a confirmação dela (D-A4-53).
          ...(campos.confirmou ? { media_confirmation: bebida ? ('so_a_bebida_da_oferta' as const) : ('sem_bebida' as const) } : {}),
        },
      }),
    );
    setEnviando(false);
    if (!r.ok) {
      const { campo, texto } = erroDoPedido(r.problema);
      if (campo) {
        setErros({ [campo]: texto });
        return focar({ [campo]: texto });
      }
      return setErroGeral(texto);
    }
    setCriado(r.data);
    aoCriado(r.data);
  }

  const erroDe = (c: CampoComErro) =>
    erros[c] ? (
      <span className="campo-erro" id={`${ids}-${c}-erro`} role="alert">
        {erros[c]}
      </span>
    ) : null;
  const descrito = (c: CampoComErro, dica?: string) => [dica, erros[c] ? `${ids}-${c}-erro` : null].filter(Boolean).join(' ') || undefined;
  const cab = (
    <div className="dialogo-cab">
      <div className="dlg-titulo">
        <p className="rotulo-marca">Campanha nova, pausada</p>
        <h2 id={`${ids}-t`} ref={titulo} tabIndex={-1}>
          {criado ? 'Pedido criado' : doPost ? `Campanha a partir de ${doPost.um}` : peca!.current.title}
        </h2>
      </div>
      <button className="btn btn--icon btn--ghost" type="button" onClick={fechar} aria-label="Fechar" disabled={enviando}>
        <Icone nome="x" />
      </button>
    </div>
  );

  return (
    <dialog
      ref={ref}
      className="dialogo dialogo--lado cn-gaveta"
      aria-labelledby={`${ids}-t`}
      onClose={() => {
        aoFechar();
        devolverFoco();
      }}
      onClick={(e) => {
        if (e.target === ref.current && !enviando) fechar();
      }}
    >
      {criado ? (
        <div className="dialogo-form">
          {cab}
          <div className="dialogo-corpo">
            <div className="pd-feito">
              <span className="vazio-ic vazio-ic--ok" aria-hidden="true">
                <Icone nome="check" />
              </span>
              <p>
                <b>{criado.name}.</b> Ele espera a aprovação com o código do app. Nada é criado na Meta antes disso.
              </p>
            </div>
            {bebida && (
              <div className="pd-bloco cn-bebida-criado">
                <p className="rotulo-marca" id={`${ids}-confere-t`}>
                  Antes de criar, o Liame confere com a Meta, sem criar nada:
                </p>
                <ul className="cn-lista" aria-labelledby={`${ids}-confere-t`}>
                  {CONFERE_ANTES_DE_CRIAR.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
                <p className="cn-mini">{SE_NAO_BATER}</p>
              </div>
            )}
          </div>
          <div className="dialogo-acoes">
            <button className="btn" type="button" onClick={fechar}>
              Fechar
            </button>
            {criado.action_id && (
              <Link className="btn btn--primary" href={`/aprovacoes?pedido=${criado.action_id}`}>
                Ver em Aprovações
              </Link>
            )}
          </div>
        </div>
      ) : post && naLegenda ? (
        <div className="dialogo-form">
          {cab}
          <div className="dialogo-corpo">
            <p className="dialogo-erro cn-recusa" role="alert">
              <Icone nome="alert" pequeno />
              <span>
                <b>{recusaDaLegenda(post.kind).titulo}</b> {recusaDaLegenda(post.kind).porque}
                {unidadesDaLegenda(naLegenda.units) ? ` ${unidadesDaLegenda(naLegenda.units)}` : ''}
              </span>
            </p>
            <PostComBebida post={post} palavras={[...naLegenda.words, ...(naLegenda.units ?? [])]} />
            <p className="cn-mini">
              {VALE_PARA_TODO_POST}
              {modo === 'pro' ? ` ${detectorDaLegenda(naLegenda.rules_version)}` : ''}
            </p>
            <p className="dialogo-nota">
              <Icone nome="sparkles" pequeno />
              <span>{paraAnunciarABebida(naLegenda.words)}</span>
            </p>
          </div>
          <div className="dialogo-acoes">
            <button className="btn" type="button" onClick={fechar}>
              {sugestao ? 'Fechar' : 'Escolher outro post'}
            </button>
            <Link className="btn btn--primary" href={enderecoDoPedirPeca(brandId)}>
              <Icone nome="sparkles" pequeno />
              Pedir uma peça
            </Link>
          </div>
        </div>
      ) : (
        <form className="dialogo-form" onSubmit={(e) => disparar(mandar(e))} noValidate>
          {cab}
          <div className="dialogo-corpo">
            {bloqueio && (
              <div className="pd-aviso pd-aviso--perigo cn-bloqueio" role="alert" ref={aviso} tabIndex={-1}>
                <Icone nome="alert-circle" />
                <div>
                  <b>{bloqueio.title}</b>
                  <span>{bloqueio.detail}</span>
                  {bloqueio.code !== 'funcao-desligada' && (
                    <Link className="btn btn--sm" href="/contas">
                      Abrir Contas conectadas
                    </Link>
                  )}
                </div>
              </div>
            )}
            {!bloqueio && semEndereco && (
              <div className="pd-aviso pd-aviso--perigo cn-bloqueio" role="alert" ref={aviso} tabIndex={-1}>
                <Icone nome="alert-circle" />
                <div>
                  <b>Falta o endereço da loja</b>
                  <span id={`${ids}-sem-endereco`}>
                    A campanha mostra o anúncio em volta da loja, e o ponto dela ainda não está no endereço. Ajuste o endereço da loja em Minha marca antes.
                  </span>
                  <Link className="btn btn--primary btn--sm" href="/marca">
                    Ajustar o endereço em Minha marca
                  </Link>
                </div>
              </div>
            )}
            {erroGeral && (
              <p className="dialogo-erro" role="alert">
                <Icone nome="alert" pequeno />
                <span>{erroGeral}</span>
              </p>
            )}
            {bebida && (
              <p className="cn-aviso cn-aviso-18">
                <Icone nome="shield" pequeno />
                <span>
                  <b>Só para maiores de 18.</b> {AVISO_18}
                </span>
              </p>
            )}
            {post && doPost && sugestao && (
              <p className="cn-origem" data-cn-sugestao>
                <Icone nome="calendar" pequeno />
                <span>
                  <b>Sugerida pelo plano · {sugestao.rotulo}.</b> Aberta em Agenda › Calendário de conteúdo, pela sugestão. A origem e o porquê vão junto no pedido de Aprovações; você muda o que quiser antes de pedir.
                  {sugestao.cupom ? (
                    <>
                      {' '}
                      <b>Cupom:</b> {sugestao.cupom}. Ele vai no link do anúncio com o objetivo de pedidos pelo cardápio e com a data de fim; sem os dois, a campanha vai com o link rastreado.
                    </>
                  ) : null}
                </span>
              </p>
            )}
            {post && doPost && !sugestao && (
              <p className="cn-origem">
                <Icone nome="camera" pequeno />
                <span>
                  Aberta em <b>Fotos › Do seu Instagram</b>, {`no ${doPost.cartao} de ${diaDoReels(post.published_at)}`}, pelo botão “Usar como base de um anúncio”.
                </span>
              </p>
            )}
            <div className="cn-grade">
              <div className="cn-f1">
                {post ? (
                  <BlocoDoPost post={post} />
                ) : (
                  <div className="pd-bloco">
                    <p className="rotulo-marca">A peça (o texto)</p>
                    <div className="cn-peca">
                      <b>{peca!.current.title}</b>
                      <p>{peca!.current.body}</p>
                      {bebida && (
                        <p className="pv-clausula">
                          {bebida.text}{' '}
                          <span className="pv-pelo-liame">
                            <Icone nome="lock" pequeno />
                            {POSTA_PELO_LIAME}
                          </span>
                        </p>
                      )}
                      <small>
                        Versão {peca!.current.version} · aprovada em Criativos · texto feito com IA, conferido pelo Compliance
                        {bebida ? `. ${pecaDeBebidaNaCampanha(bebida)}` : ''}
                      </small>
                    </div>
                  </div>
                )}
                {!post && (
                <div className="campo" role="group" aria-labelledby={`${ids}-midia-t`} aria-describedby={descrito('midia', `${ids}-midia-d`)}>
                  <span className="rotulo" id={`${ids}-midia-t`}>
                    {bebida ? 'A foto' : 'A foto ou o vídeo'}
                  </span>
                  <div className="seg cn-tipo" role="group" aria-label="Foto ou vídeo">
                    {(['foto', 'video'] as const).map((t) => (
                      <button key={t} type="button" aria-pressed={tipo === t} onClick={() => setTipo(t)} disabled={enviando || (bebida !== null && t === 'video')}>
                        <Icone nome={t === 'foto' ? 'image' : 'video'} pequeno />
                        {t === 'foto' ? 'Foto' : 'Vídeo'}
                      </button>
                    ))}
                  </div>
                  <span className="campo-dica" id={`${ids}-midia-d`}>
                    {bebida
                      ? `${MIDIA_DA_BEBIDA} As fotos de verdade da tela Fotos, como a loja enviou; a faixa vai numa cópia, e a sua foto em Fotos fica como está.`
                      : tipo === 'video'
                        ? 'Os vídeos de verdade da tela Fotos, como a loja gravou. O anúncio usa a capa que o vídeo tem lá.'
                        : 'As fotos de verdade da tela Fotos, como a loja enviou. A imagem feita por IA segue adiada.'}
                  </span>
                  {lista.length ? (
                    <ul className="po-fotos" aria-label={tipo === 'video' ? 'Vídeos da marca' : 'Fotos da marca'}>
                      {lista.map((m, i) => (
                        <li key={m.id}>
                          <button
                            className="po-foto-op cn-op"
                            type="button"
                            data-campo={i === 0 ? 'midia' : undefined}
                            aria-pressed={campos.midia === m.id}
                            aria-label={`${m.product ?? 'Sem produto'}${m.description ? `: ${m.description}` : ''}${ehVideo(m) && m.video ? `, ${duracaoCurta(m.video.duration_ms)}` : ''}${temCapa(m) ? '' : ', sem capa'}`}
                            onClick={() => mudar({ midia: m.id }, 'midia')}
                            disabled={enviando}
                          >
                            {temCapa(m) ? (
                              <img src={m.thumbnail_url} alt="" referrerPolicy="no-referrer" />
                            ) : (
                              // Sem a capa, o endereço da miniatura é o do próprio vídeo (o contrato de Fotos): um quadro dele.
                              <video src={videoNoTempo(m.url, 100)} muted playsInline preload="metadata" aria-hidden="true" tabIndex={-1} />
                            )}
                            {ehVideo(m) && m.video && (
                              <span className="po-video-dur" aria-hidden="true">
                                {duracaoCurta(m.video.duration_ms)}
                              </span>
                            )}
                            {!temCapa(m) && (
                              <span className="cn-op-tag" aria-hidden="true">
                                sem capa
                              </span>
                            )}
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="pd-nota">
                      <Icone nome="camera" pequeno />
                      <span>
                        {midias === null
                          ? 'As Fotos não abriram agora, ou não estão ligadas para esta empresa: a campanha precisa de uma foto ou de um vídeo de lá.'
                          : `Nenhum${tipo === 'video' ? ' vídeo pronto' : 'a foto pronta'} em Fotos desta marca. Envie em Fotos.`}
                      </span>
                    </p>
                  )}
                  {erroDe('midia')}
                </div>
                )}
                {/* A confirmação do que a mídia mostra (D-A4-59; P53): o Liame não vê o que a foto mostra. */}
                <div className="campo cn-confirma">
                  <label className="check" htmlFor={`${ids}-conf`}>
                    <input
                      type="checkbox"
                      id={`${ids}-conf`}
                      data-campo="confirmacao"
                      checked={campos.confirmou}
                      aria-invalid={erros.confirmacao ? true : undefined}
                      aria-describedby={descrito('confirmacao', `${ids}-conf-d`)}
                      onChange={(e) => mudar({ confirmou: e.target.checked }, 'confirmacao')}
                      disabled={enviando}
                    />
                    <span>
                      <b>{bebida ? CONFIRMACAO_DA_BEBIDA : textoDaConfirmacao(post ? post.kind : null, midia ? ehVideo(midia) : tipo === 'video')}</b>
                    </span>
                  </label>
                  <span className="campo-dica" id={`${ids}-conf-d`}>
                    {bebida ? DICA_DA_CONFIRMACAO_DA_BEBIDA : dicaDaConfirmacao(post ? post.kind : null, midia ? ehVideo(midia) : tipo === 'video')}
                  </span>
                  {erroDe('confirmacao')}
                </div>
              </div>

              <section className="cn-lado" aria-labelledby={`${ids}-previa-t`}>
                <h3 className="rotulo-marca" id={`${ids}-previa-t`}>
                  Como o anúncio aparece
                </h3>
                {post ? (
                  // O post é do Instagram: sem as abas.
                  <PreviaDoPost post={post} tipo={post.kind} objetivo={campos.objetivo} nome={opcoes.instagram?.name ?? pagina ?? ''} />
                ) : (
                  <>
                    <div className="seg" role="group" aria-label="Ver como sai em">
                      {(['instagram', 'facebook'] as const).map((a) => (
                        <button key={a} type="button" aria-pressed={aba === a} onClick={() => setAba(a)}>
                          {a === 'instagram' ? 'Instagram' : 'Facebook'}
                        </button>
                      ))}
                    </div>
                    <PreviaDoAnuncio
                      peca={peca!}
                      midia={midia}
                      objetivo={campos.objetivo}
                      nome={aba === 'instagram' ? (opcoes.instagram?.name ?? pagina ?? '') : (pagina ?? '')}
                      instagram={aba === 'instagram'}
                    />
                  </>
                )}
                <p className="pd-nota">
                  <Icone nome="info" pequeno />
                  <span>É um desenho do Feed. Na Meta, cada posição mostra de um jeito: com a campanha criada, pausada, dá para ver o anúncio de verdade no Gerenciador de Anúncios antes de ativar.</span>
                </p>
                {post && falaDoLinkDaBio(post.caption) && (
                  <p className="pd-nota">
                    <Icone nome="camera" pequeno />
                    <span>{notaDoLinkDaBio(campos.objetivo)}</span>
                  </p>
                )}
              </section>

              <div className="cn-f2">
                {lojas.length > 1 && (
                  <div className="campo">
                    <label htmlFor={`${ids}-loja`}>A loja</label>
                    <select
                      className="input"
                      id={`${ids}-loja`}
                      data-campo="loja"
                      value={campos.loja ?? ''}
                      aria-describedby={descrito('loja')}
                      aria-invalid={erros.loja ? true : undefined}
                      onChange={(e) => {
                        const u = lojas.find((x) => x.id === e.target.value);
                        // Na peça de bebida, o objetivo fica no cardápio (D-A4-55): a loja sem ele mostra o aviso.
                        mudar({ loja: e.target.value, ...(u && !u.menu_available && !bebida ? { objetivo: 'whatsapp' as NewCampaignObjective } : {}) }, 'loja');
                      }}
                      disabled={enviando}
                    >
                      {lojas.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                          {u.has_address ? '' : ' (sem o endereço)'}
                        </option>
                      ))}
                    </select>
                    {erroDe('loja')}
                  </div>
                )}
                {lojas.length <= 1 && erroDe('loja')}
                <div className="campo">
                  <label htmlFor={`${ids}-nome`}>Nome da campanha</label>
                  <input
                    className="input"
                    id={`${ids}-nome`}
                    data-campo="nome"
                    autoComplete="off"
                    maxLength={80}
                    value={campos.nome}
                    aria-describedby={descrito('nome', `${ids}-nome-d`)}
                    aria-invalid={erros.nome ? true : undefined}
                    onChange={(e) => mudar({ nome: e.target.value }, 'nome')}
                    disabled={enviando}
                  />
                  <span className="campo-dica" id={`${ids}-nome-d`}>
                    É o nome que aparece na Meta e em Resultados.
                  </span>
                  {erroDe('nome')}
                </div>
                <fieldset className="campo">
                  <legend>O que você quer do anúncio</legend>
                  <div className="pd-escolha">
                    {(Object.keys(OBJETIVOS) as NewCampaignObjective[]).map((o, i) => (
                      <label key={o} className="pd-opcao">
                        <input
                          type="radio"
                          name={`${ids}-objetivo`}
                          value={o}
                          data-campo={i === 0 ? 'objetivo' : undefined}
                          checked={campos.objetivo === o}
                          disabled={
                            enviando ||
                            (bebida !== null && o !== 'cardapio') ||
                            ((o === 'cardapio' || o === 'alcance') && loja !== null && !loja.menu_available) ||
                            (o === 'seguidores' && !opcoes.instagram)
                          }
                          aria-describedby={descrito('objetivo', `${ids}-obj-d`)}
                          onChange={() => mudar({ objetivo: o }, 'objetivo')}
                        />
                        <Icone nome={OBJETIVOS[o].icone} pequeno />
                        {OBJETIVOS[o].rotulo}
                      </label>
                    ))}
                  </div>
                  {bebida && loja && !loja.menu_available ? (
                    <p className="cn-aviso" id={`${ids}-obj-d`}>
                      <Icone nome="info" pequeno />
                      <span>
                        <b>Sem o anúncio de bebida nesta loja.</b> {loja.menu_block} {SO_CARDAPIO_NA_CAMPANHA_DE_BEBIDA}
                      </span>
                    </p>
                  ) : bebida ? (
                    <span className="campo-dica" id={`${ids}-obj-d`}>
                      {DESTINO_DA_BEBIDA} {WHATSAPP_FORA_DA_BEBIDA}
                    </span>
                  ) : loja && !loja.menu_available ? (
                    <p className="cn-aviso" id={`${ids}-obj-d`}>
                      <Icone nome="info" pequeno />
                      <span>
                        <b>Só o WhatsApp.</b> {loja.menu_block}
                      </span>
                    </p>
                  ) : (
                    <span className="campo-dica" id={`${ids}-obj-d`}>
                      {dicaDoObjetivo(campos.objetivo, loja, pagina)}
                    </span>
                  )}
                  {erroDe('objetivo')}
                </fieldset>
                <fieldset className="campo">
                  <legend>Quem vê</legend>
                  <div className="seg cn-quem" role="group" aria-label="Como escolher quem vê">
                    {(
                      [
                        ['raio', 'Raio em volta da loja', 'compass'],
                        ['bairros', 'Bairros', 'map-pin'],
                      ] as const
                    ).map(([q, rotulo, icone]) => (
                      <button key={q} type="button" aria-pressed={campos.quem === q} disabled={enviando || semEndereco} onClick={() => mudar({ quem: q }, 'bairros')}>
                        <Icone nome={icone} pequeno />
                        {rotulo}
                      </button>
                    ))}
                  </div>
                  {campos.quem === 'bairros' && loja ? (
                    <BairrosDaCampanha
                      key={loja.id}
                      id={`${ids}-b`}
                      brandId={brandId}
                      loja={{ id: loja.id, name: loja.name }}
                      marcados={campos.bairros}
                      aoMudar={(bairros) => mudar({ bairros }, 'bairros')}
                      desligado={enviando || semEndereco}
                      erro={erros.bairros}
                    />
                  ) : (
                  <>
                  <div className="pd-escolha">
                    {raios.map((r) => (
                      <label key={r.rotulo} className="pd-opcao">
                        <input
                          type="radio"
                          name={`${ids}-raio`}
                          value={r.km}
                          checked={campos.raio === r.km}
                          disabled={enviando || semEndereco}
                          aria-describedby={`${ids}-raio-d`}
                          onChange={() => mudar({ raio: r.km })}
                        />
                        {r.rotulo}
                      </label>
                    ))}
                  </div>
                  {loja && (
                    <span className="campo-dica" id={`${ids}-raio-d`}>
                      {dicaDoRaio(campos.raio, loja)}
                    </span>
                  )}
                  </>
                  )}
                  {loja && publico !== null && (
                    <EstimativaDoRaio id={`${ids}-publico`} estimativa={publico} km={campos.raio} loja={loja.name} bairros={porBairros ? campos.bairros.length : null} aviso={aviso} />
                  )}
                </fieldset>
                {bebida && (
                  <div className="pd-bloco">
                    <p className="rotulo-marca">Quem vê e onde aparece</p>
                    <dl className="pd-agora cn-destino">
                      {QUEM_VE_NA_BEBIDA.map(([dt, dd]) => (
                        <Fragment key={dt}>
                          <dt>{dt}</dt>
                          <dd>{dd}</dd>
                        </Fragment>
                      ))}
                    </dl>
                    {modo === 'pro' && (
                      <p className="pd-nota">
                        <Icone nome="info" pequeno />
                        <span>{PEDIDO_A_META_NA_BEBIDA}</span>
                      </p>
                    )}
                  </div>
                )}
                <div className="campo">
                  <label htmlFor={`${ids}-verba`}>Verba diária</label>
                  <div className="pd-valor">
                    <span aria-hidden="true">R$</span>
                    <input
                      id={`${ids}-verba`}
                      data-campo="verba"
                      inputMode="decimal"
                      autoComplete="off"
                      maxLength={10}
                      value={campos.verba}
                      aria-describedby={descrito('verba', `${ids}-verba-d`)}
                      aria-invalid={erros.verba ? true : undefined}
                      onChange={(e) => mudar({ verba: e.target.value }, 'verba')}
                      disabled={enviando}
                    />
                  </div>
                  <span className="campo-dica" id={`${ids}-verba-d`}>
                    {opcoes.campaign_cap_micros === null
                      ? 'A empresa ainda não definiu o teto por campanha.'
                      : `Teto por campanha: ${reaisDeMicros(BigInt(opcoes.campaign_cap_micros))} por dia.`}{' '}
                    Enquanto estiver pausada, ela não gasta.
                    {DO_TOPO.includes(campos.objetivo) && opcoes.top_of_funnel && !erros.verba ? ` ${linhaDoTopo(opcoes.top_of_funnel, microsDeReais(campos.verba)).texto}` : ''}
                  </span>
                  {erroDe('verba')}
                </div>
                <div className="campo">
                  <label htmlFor={`${ids}-fim`}>
                    Termina em <span className="campo-dica">Opcional.</span>
                  </label>
                  <input
                    className="input"
                    type="date"
                    id={`${ids}-fim`}
                    data-campo="fim"
                    min={hoje}
                    value={campos.fim}
                    aria-describedby={descrito('fim', `${ids}-fim-d`)}
                    aria-invalid={erros.fim ? true : undefined}
                    onChange={(e) => mudar({ fim: e.target.value }, 'fim')}
                    disabled={enviando}
                  />
                  <span className="campo-dica" id={`${ids}-fim-d`}>
                    Em branco, não tem data de fim. Ela começa quando você ativar.
                  </span>
                  {erroDe('fim')}
                </div>
                <p className="pd-efeito" role="status">
                  {efeitoDaCampanha(campos.verba)}
                </p>
                <div className="pd-bloco">
                  <p className="rotulo-marca">Quem assina o anúncio</p>
                  <dl className="pd-agora cn-destino">
                    <dt>No Facebook</dt>
                    <dd>
                      {pagina ? `Página ${pagina}` : 'Falta a Página'}
                      <small>o nome e a foto dela aparecem no topo do anúncio</small>
                    </dd>
                    <dt>No Instagram</dt>
                    <dd>
                      {opcoes.instagram?.name ?? 'Sem o Instagram ligado à Página'}
                      <small>{opcoes.instagram ? (doPost ? `a conta ligada à Página, ${doPost.postado}` : 'a conta ligada à Página') : 'o anúncio sai no Instagram em nome da Página'}</small>
                    </dd>
                  </dl>
                </div>
                <div className="pd-bloco">
                  <p className="rotulo-marca">Para onde leva</p>
                  <dl className="pd-agora cn-destino">
                    <dt>Destino</dt>
                    <dd>
                      {destino.leva}
                      <small>{destino.onde}</small>
                    </dd>
                    <dt>Botão do anúncio</dt>
                    <dd>
                      {bebida ? 'Saiba mais' : OBJETIVOS[campos.objetivo].botao}
                      <small>{bebida ? 'sempre esse no anúncio de bebida, para o cardápio' : 'acompanha o que você quer do anúncio'}</small>
                    </dd>
                    {campos.objetivo === 'alcance' && (
                      <>
                        <dt>Frequência</dt>
                        <dd>
                          {FREQUENCIA_DO_ALCANCE}
                          <small>a Meta para de mostrar a quem já viu; num raio de loja, isso evita cansar o bairro</small>
                        </dd>
                      </>
                    )}
                    <dt>Rastreio do Liame</dt>
                    <dd>
                      {OBJETIVOS[campos.objetivo].rastreio}
                      <small>os pedidos deste anúncio aparecem em Resultados</small>
                    </dd>
                    {!bebida && (
                      <>
                        <dt>Melhorias automáticas da Meta</dt>
                        <dd>
                          Desligadas
                          <small>{doPost ? `o anúncio vai como ${doPost.o} está` : 'o anúncio vai como a peça e a mídia que você escolheu'}</small>
                        </dd>
                      </>
                    )}
                  </dl>
                </div>
                {bebida && (
                  <p className="pd-nota">
                    <Icone nome="info" pequeno />
                    <span>{GOOGLE_SEM_BEBIDA}</span>
                  </p>
                )}
                {opcoes.campaign_cap_micros === null ? (
                  <div className="pd-aviso">
                    <Icone nome="alert" />
                    <div>
                      <b>A empresa ainda não definiu os limites</b>
                      <span>A campanha pode ser criada pausada. Para ativar, o Dono ou o Administrador define antes o teto do mês e o teto por campanha, em Verba do mês.</span>
                    </div>
                  </div>
                ) : (
                  <div className="pd-bloco">
                    <p className="rotulo-marca">Limites da empresa</p>
                    <ul className="pd-limites">
                      <li>
                        <span>Teto por campanha</span>
                        <b>{reaisDeMicros(BigInt(opcoes.campaign_cap_micros))} por dia</b>
                      </li>
                      <li>
                        <span>Verba do mês</span>
                        <b>conferida ao ativar</b>
                      </li>
                    </ul>
                  </div>
                )}
                <p className="pd-nota">
                  <Icone nome="shield" pequeno />
                  <span>
                    O pedido vai para Aprovações, com a prévia do anúncio. Depois da aprovação com o código do app, o Liame confere com a Meta e cria{' '}
                    {midia && ehVideo(midia) ? 'a campanha, o conjunto, o vídeo, o criativo e o anúncio' : 'a campanha, o conjunto, o criativo e o anúncio'}, tudo pausado.
                    {midia && ehVideo(midia) ? ' A Meta prepara o vídeo antes (até 15 minutos).' : ''}
                    {post ? ` ${notaDaElegibilidade(post.kind)}` : ''}
                  </span>
                </p>
              </div>
            </div>
          </div>
          <div className="dialogo-acoes">
            <button className="btn" type="button" onClick={fechar} disabled={enviando}>
              Cancelar
            </button>
            <button
              className="btn btn--primary"
              type="submit"
              disabled={enviando}
              aria-disabled={bloqueio || semEndereco || publicoPequeno ? true : undefined}
              aria-describedby={semEndereco ? `${ids}-sem-endereco` : publicoPequeno ? `${ids}-publico` : undefined}
            >
              {enviando ? 'Pedindo…' : 'Pedir a criação'}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}

/**
 * A prévia do anúncio no Feed: quem assina, a mídia da loja (a capa no vídeo), o botão e o texto da peça. Na peça de
 * bebida (X10; D-A4-53 e D-A4-54), lida da própria peça (vale na gaveta e em Aprovações): o texto termina com a cláusula,
 * posta pelo Liame, a foto leva a faixa com a mesma frase no pé (numa cópia; a foto de Fotos fica como está) e o botão é
 * "Saiba mais".
 */
export function PreviaDoAnuncio({
  peca,
  midia,
  objetivo,
  nome,
  instagram,
}: {
  peca: AdPieceResponse;
  midia: BrandPhoto | null;
  objetivo: NewCampaignObjective;
  nome: string;
  instagram: boolean;
}) {
  const forma = !midia ? 'vazia' : midia.height > midia.width * 1.05 ? 'alta' : midia.width > midia.height * 1.05 ? 'deitada' : 'quadrada';
  const iniciais = nome
    .replace('@', '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((x) => x.charAt(0).toLocaleUpperCase('pt-BR'))
    .join('');
  const video = midia ? ehVideo(midia) : false;
  const alt = midia ? midia.description || `${video ? 'Vídeo' : 'Foto'}: ${midia.product ?? 'sem produto'}` : '';
  const bebida = peca.current.warning ?? null;
  const clausula = bebida && (
    <span className="pv-clausula">
      {' '}
      {bebida.text}{' '}
      <span className="pv-pelo-liame">
        <Icone nome="lock" pequeno />
        {POSTA_PELO_LIAME}
      </span>
    </span>
  );
  return (
    <div className="previa cn-previa" role="group" aria-label={`Prévia do anúncio no ${instagram ? 'Instagram' : 'Facebook'}`}>
      <div className="pv-cab">
        <span className="pv-av" aria-hidden="true">
          {iniciais || <Icone nome="store" pequeno />}
        </span>
        <span className="pv-quem">
          <b>{nome || 'A Página da marca'}</b>
          <small>Patrocinado</small>
        </span>
      </div>
      {!instagram && (
        <p className="pv-texto">
          {peca.current.body}
          {clausula}
        </p>
      )}
      <div className={`cn-midia cn-midia--${forma}`}>
        {midia ? (
          <>
            {temCapa(midia) ? (
              <img src={midia.thumbnail_url} alt={alt} referrerPolicy="no-referrer" />
            ) : (
              <video src={videoNoTempo(midia.url, 100)} muted playsInline preload="metadata" aria-label={alt} tabIndex={-1} />
            )}
            {video && (
              <span className="cn-play" aria-hidden="true">
                <Icone nome="play" />
              </span>
            )}
            {bebida && !video && (
              <span className="pv-faixa">
                <span className="sr-only">A faixa no pé da foto: </span>
                {fraseDaFaixa(bebida.text)}
              </span>
            )}
          </>
        ) : (
          <span>
            <Icone nome="image" />
            {bebida ? 'Escolha a foto' : 'Escolha a foto ou o vídeo'}
          </span>
        )}
      </div>
      <div className="pv-pe">
        <span className="pv-pe-txt">
          <b>{peca.current.title}</b>
        </span>
        <span className="pv-bt">{bebida ? 'Saiba mais' : OBJETIVOS[objetivo].botao}</span>
      </div>
      {instagram && (
        <p className="pv-texto">
          {nome && <b>{nome}</b>} {peca.current.body}
          {clausula}
        </p>
      )}
    </div>
  );
}
