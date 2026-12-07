'use client';

import type { BrandPhoto, PostChannelAccounts, PostResponse } from '@liame/contracts';
import Link from 'next/link';
import { type FormEvent, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { Icone } from '@/components/ui/icone';
import { useDialogo } from '@/components/ui/use-dialogo';
import { api, chamar, mensagemDe } from '@/lib/api';
import { disparar } from '@/lib/disparar';
import { CampoDoCarrossel } from './campo-do-carrossel';
import { CampoDoVideo } from './campo-do-video';
import {
  CARROSSEL_DESLIGADO,
  campoDaRecusaDoCarrossel,
  dicaDoCanalNoCarrossel,
  erroDoCarrossel,
  type FotoEscolhida,
  fotosDoNovo,
  itensNoPedido,
  proporcaoDaPrimeira,
} from './carrossel-do-post';
import { PreviaDoCanal } from './previa-do-canal';
import { PreviaDoPacote } from './previa-do-pacote';
import { PreviaDoReels } from './previa-do-reels';
import { PreviaDoStory } from './previa-do-story';
import { avisoDasFaixas, canalNoStory, dicaDaMidiaDoStory, emPeNoStory, type FormatoDoNovo, foraDoStory, NOTA_DO_STORY } from './story-do-post';
import {
  CANAIS_DO_LIAME,
  CANAIS_DO_PACOTE,
  CANAL_DO_PERFIL,
  campoDaRecusa,
  canaisDoLiame,
  conferirNovo,
  contaDoCanal,
  DO_TEXTO,
  dicaDaHora,
  dicaDoTexto,
  type ErrosDoNovo,
  ehDoPacote,
  formatoDaPrevia,
  fotoPequenaParaOPerfil,
  instanteNoFuso,
  LIMITE_DO_TEXTO,
  NOME_DO_CANAL,
  type NovoPost,
  ondeVaiInteira,
  perfilForaDoNovo,
  quadroDoRecorte,
  quando,
  somaDias,
  textoDoBotao,
} from './textos';
import {
  type CapaDoNovo,
  cabeNoInstagram,
  canalNoVideo,
  capaNaTela,
  capaNoPedido,
  ehVideoPronto,
  type MidiaDoPost,
  PACOTE_COM_VIDEO,
  QUADRO_DO_MEIO,
} from './video-do-post';

// O novo post (P19, gaveta à direita; D-A6-20): a foto (das Fotos), onde sai (o Instagram e a Página ligados à marca, uma
// conta em cada, D-A6-36), o texto de cada canal com o limite da rede, o recorte do Instagram quando a foto não cabe
// nele (D-A6-21), o dia e a hora (entre 8h e 22h no fuso da empresa). A tela confere antes de mandar, e o servidor
// confere de novo; o post vira um pedido em Aprovações, que só sai com o código do app. O item da pauta ("Fazer o
// post") fica para quando o servidor mandar a pauta na Agenda (divergência do P19). O pacote pronto (P22; Z8): os
// canais em dois grupos, o que o Liame publica e o que a pessoa publica (o TikTok e o YouTube, sem conta); o botão diz o
// que acontece (mandar para aprovação, montar o pacote, ou os dois), e o pacote fica pronto na Agenda, na mesma hora.
// O vídeo (P37, parte B; A6, Z10, parte 4a): com a função `videos`, "O post leva" Foto ou Vídeo; com o vídeo, a lista dos
// vídeos das Fotos e vídeos, a capa (um quadro do vídeo ou uma das Fotos), os canais com o formato (Reels; na Página, o
// vídeo comum quando deitado), sem o recorte, e a prévia do Reels. O maior que o Reels do Instagram aceita vai só na
// Página (a redução é a parte 3b). O pacote do TikTok e do YouTube leva o mesmo vídeo (A6, Z10, parte 4c; D-A6-79): a
// capa é a do Reels, e só com o pacote marcado ela sai da tela; a prévia do pacote mostra o vídeo. O carrossel (PC7, parte
// 2; sem protótipo próprio, nos padrões desta gaveta e no P47): com a função `plano_conteudo`, "O post leva" ganha
// Carrossel; de 2 a 10 fotos das Fotos, na ordem, com o recorte de cada uma na proporção da primeira; só no Instagram e
// na Página, sem Story e sem o pacote. Cada recusa do servidor vai ao campo dela (a de uma foto, à foto daquele lugar).
// O Perfil no Google (A6, Z5; P19): o terceiro canal do Liame, só quando o servidor o manda na lista (a marca com a loja
// do Perfil e a função ligada); leva o post com uma foto (fora do Story, do vídeo e do carrossel, com o porquê), o texto
// até 1.500 caracteres, a foto de pelo menos 250 px e 10 KB, e o link do post no botão "Pedir online".

/** O que o novo post leva: a foto, o vídeo ou o carrossel (PC7, parte 2). */
type MidiaDoNovo = MidiaDoPost | 'carrossel';

type Props = {
  marca: string;
  /** As fotos (e os vídeos) prontos das Fotos da marca, o mais novo primeiro; nula quando as Fotos não estão ligadas ou não abriram. */
  fotos: BrandPhoto[] | null;
  /** A função `videos` ligada para a empresa: o novo post oferece o vídeo (A6, Z10). */
  videosLigados?: boolean;
  /** A função `plano_conteudo` ligada para a marca (a lista dos planos diz): o novo post oferece o carrossel (PC7, parte 2). */
  carrosselLigado?: boolean;
  /** A função `stories` ligada para a empresa: o novo post oferece o formato Story (A6, Z13; P41). */
  storiesLigados?: boolean;
  canais: PostChannelAccounts[];
  /** Se o post novo ganha o link do post (D-A6-46); ausente (servidor antigo), como o P19. */
  postLink?: { ok: boolean; reason: string | null };
  fuso: string;
  hoje: string;
  podeVerContas: boolean;
  podeVerFotos: boolean;
  reserva: RefObject<HTMLElement | null>;
  /**
   * O item da pauta do Estrategista de onde o post nasce ("Fazer o post" no dia; P19, D-A6-20): o dia já vem marcado, e a
   * gaveta mostra o item. Nulo: o "Novo post" do topo.
   */
  pauta?: { dia: string; item: string } | null;
  /** O post mandado (o do Liame ou, sem ele, o primeiro pacote) e os canais que a pessoa escolheu. */
  aoMandar: (post: PostResponse, canais: string[]) => void;
  aoFechar: () => void;
};

/** A ordem dos canais na tela e no pedido: os do Liame, depois os do pacote. */
const ORDEM: readonly string[] = [...CANAIS_DO_LIAME, ...CANAIS_DO_PACOTE];

export function GavetaNovoPost({
  marca,
  fotos: midias,
  videosLigados = false,
  carrosselLigado = false,
  storiesLigados = false,
  canais,
  postLink,
  fuso,
  hoje,
  podeVerContas,
  podeVerFotos,
  reserva,
  pauta = null,
  aoMandar,
  aoFechar,
}: Props) {
  // As fotos e os vídeos chegam juntos das Fotos: a lista das fotos fica só com as fotos (o vídeo não é foto de post).
  const fotos = midias === null ? null : midias.filter((f) => f.kind !== 'video');
  const videos = (midias ?? []).filter(ehVideoPronto);
  const [midia, setMidia] = useState<MidiaDoNovo>('foto');
  // O carrossel (PC7, parte 2): as fotos na ordem, com o recorte de cada uma; e a recusa do servidor por a função estar
  // desligada (409 `funcao-desligada`): a opção fica desligada, com o motivo.
  const [carrossel, setCarrossel] = useState<FotoEscolhida[]>([]);
  const [carrosselRecusado, setCarrosselRecusado] = useState(false);
  const comCarrossel = midia === 'carrossel';
  // O formato (P41; A6, Z13): o post de sempre ou o Story (sem texto, 24 horas no ar).
  const [formatoDoPost, setFormatoDoPost] = useState<FormatoDoNovo>('post');
  const story = formatoDoPost === 'story';
  const [capa, setCapa] = useState<CapaDoNovo>({ modo: 'quadro', quadro: QUADRO_DO_MEIO });
  const ids = useId();
  const primeiroCampo = useRef<HTMLButtonElement>(null);
  const fecharBt = useRef<HTMLButtonElement>(null);
  const corpo = useRef<HTMLDivElement>(null);
  // Os canais do Liame desta marca: o Perfil no Google só quando o servidor o manda (A6, Z5).
  const doLiame = canaisDoLiame(canais);
  const contas = Object.fromEntries(doLiame.map((c) => [c, contaDoCanal(canais.find((x) => x.channel === c)?.accounts ?? [])]));
  const { ref, fechar, devolverFoco } = useDialogo({ focoInicial: fotos?.length ? primeiroCampo : fecharBt, reserva });
  const [novo, setNovo] = useState<NovoPost>(() => ({
    foto: null,
    canais: doLiame.filter((c) => contas[c]?.conta),
    textos: Object.fromEntries(ORDEM.map((c) => [c, ''])),
    dia: pauta?.dia ?? somaDias(hoje, 1),
    hora: '19:00',
    recorte: 50,
  }));
  const [aba, setAba] = useState<string>(() => ORDEM.find((c) => contas[c]?.conta) ?? 'instagram');
  const [erros, setErros] = useState<ErrosDoNovo>({});
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const foto = midia === 'foto' ? (fotos?.find((f) => f.id === novo.foto) ?? null) : null;
  const video = midia === 'video' ? (videos.find((v) => v.id === novo.foto) ?? null) : null;
  const abaAtual = novo.canais.includes(aba) ? aba : (novo.canais[0] ?? aba);
  // A mídia escolhida (a foto ou o vídeo), para os canais e a prévia do Story.
  const escolhida = foto ?? video;
  const quadro = foto && !story && novo.canais.includes('instagram') ? quadroDoRecorte(foto.width, foto.height, novo.recorte) : null;
  const formato = foto ? formatoDaPrevia('instagram', foto.width, foto.height) : 'inteira';
  // A capa é a do Reels (A6, Z10, parte 4c): só com o pacote marcado, ela não vale (e não vai no pedido).
  const soPacote = novo.canais.length > 0 && novo.canais.every(ehDoPacote);
  const comPacote = !soPacote && novo.canais.some(ehDoPacote);
  // O carrossel (PC7, parte 2): as escolhidas que ainda estão nas Fotos, a proporção da primeira e o que a prévia mostra.
  const comInstagram = novo.canais.includes('instagram');
  const doCarrossel = comCarrossel ? carrossel.filter((x) => fotos?.some((f) => f.id === x.id)) : [];
  const primeiraDoCarrossel = doCarrossel.length ? (fotos?.find((f) => f.id === doCarrossel[0]!.id) ?? null) : null;
  const proporcaoDoCarrossel = primeiraDoCarrossel ? proporcaoDaPrimeira(primeiraDoCarrossel.width, primeiraDoCarrossel.height) : '1:1';
  const errosDasFotos = Object.fromEntries(Object.entries(erros).flatMap(([k, v]) => (k.startsWith('carrossel-') ? [[k.slice('carrossel-'.length), v]] : [])));
  // A opção do carrossel: com a função ligada e fora do Story (o carrossel é post); o "O post leva" aparece com o vídeo ou com ele.
  const ofereceCarrossel = carrosselLigado && !story;

  const mudar = (parcial: Partial<NovoPost>) => setNovo((n) => ({ ...n, ...parcial }));
  const tirarErro = (campo: string) => setErros((e) => (e[campo] ? Object.fromEntries(Object.entries(e).filter(([k]) => k !== campo)) : e));

  /** As fotos do carrossel mudaram: os erros dele saem (o lugar de cada foto pode ter mudado). */
  function mudarCarrossel(lista: FotoEscolhida[]) {
    setCarrossel(lista);
    setErros((e) => Object.fromEntries(Object.entries(e).filter(([k]) => k !== 'carrossel' && !k.startsWith('carrossel-'))));
  }

  /**
   * Post ou Story (P41): a escolha recomeça; no Story, só os canais do Liame que estão conectados, sem o Perfil no Google
   * (A6, Z5: lá, o post leva uma foto).
   */
  function mudarFormato(f: FormatoDoNovo) {
    if (f === formatoDoPost) return;
    setFormatoDoPost(f);
    setMidia('foto');
    setCarrossel([]);
    setCapa({ modo: 'quadro', quadro: QUADRO_DO_MEIO });
    const noStory = doLiame.filter((c) => contas[c]?.conta && c !== CANAL_DO_PERFIL);
    const ficam = novo.canais.filter((c) => noStory.includes(c));
    mudar({ foto: null, recorte: 50, canais: f === 'story' ? (ficam.length ? ficam : noStory) : novo.canais });
    setErros({});
  }

  /** A mídia do Story escolhida: o canal em que ela não cabe sai dos canais (P41: o vídeo de mais de 60 s vai só à Página). */
  function escolherNoStory(id: string, m: BrandPhoto | undefined) {
    mudar({ foto: id, recorte: 50, canais: m && foraDoStory('instagram', m) ? novo.canais.filter((c) => c !== 'instagram') : novo.canais });
    tirarErro('foto');
  }

  /**
   * Foto, Vídeo ou Carrossel: a escolha recomeça (os canais ficam: o pacote leva o vídeo também). No carrossel (PC7, parte
   * 2), só os canais do Liame: o TikTok e o YouTube ficam fora dele, como no Story.
   */
  function mudarMidia(m: MidiaDoNovo) {
    if (m === midia) return;
    setMidia(m);
    setCarrossel([]);
    setCapa({ modo: 'quadro', quadro: QUADRO_DO_MEIO });
    // O vídeo e o carrossel não saem no Perfil no Google (A6, Z5): ele sai dos canais, com o porquê na linha dele.
    const semPerfil = m === 'foto' ? novo.canais : novo.canais.filter((c) => c !== CANAL_DO_PERFIL);
    const conectados = doLiame.filter((c) => contas[c]?.conta && c !== CANAL_DO_PERFIL);
    const ficam = semPerfil.filter((c) => !ehDoPacote(c));
    mudar({ foto: null, recorte: 50, canais: m === 'carrossel' ? (ficam.length ? ficam : conectados) : semPerfil });
    setErros((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !['foto', 'capa', 'midia', 'carrossel'].includes(k) && !k.startsWith('carrossel-'))));
  }

  /** O vídeo escolhido: o Instagram sai dos canais quando o vídeo passa do que o Reels aceita como está. */
  function escolherVideo(id: string) {
    const v = videos.find((x) => x.id === id);
    if (story) return escolherNoStory(id, v);
    mudar({ foto: id, canais: v && !cabeNoInstagram(v) ? novo.canais.filter((c) => c !== 'instagram') : novo.canais });
    setCapa({ modo: 'quadro', quadro: QUADRO_DO_MEIO });
    tirarErro('foto');
    tirarErro('capa');
  }

  // O foco vai ao primeiro erro depois que a tela redesenha: na recusa do servidor, os campos só voltam a aceitar foco
  // quando o "Mandando…" sai da tela (um campo desabilitado recusa o foco, e ele cairia na página).
  const focoPendente = useRef<ErrosDoNovo | null>(null);
  const [pedidoDeFoco, setPedidoDeFoco] = useState(0);
  useEffect(() => {
    const e = focoPendente.current;
    if (!e || enviando) return;
    focoPendente.current = null;
    const textoComErro = novo.canais.find((c) => e[`texto-${c}`]);
    // O carrossel (PC7, parte 2): a escolha do que o post leva, a grade das fotos, ou o "Tirar" da foto recusada.
    const fotoComErro = Object.keys(e).find((k) => k.startsWith('carrossel-'))?.slice('carrossel-'.length);
    const alvo = e.midia
      ? ref.current?.querySelector<HTMLElement>('.po-midia button:not([disabled])')
      : e.carrossel
        ? (ref.current?.querySelector<HTMLElement>('.po-car-op:not([disabled])') ?? ref.current?.querySelector<HTMLElement>('[data-car-tirar]'))
        : fotoComErro
          ? ref.current?.querySelector<HTMLElement>(`[data-car-tirar="${CSS.escape(fotoComErro)}"]`)
          : e.foto
      ? ref.current?.querySelector<HTMLElement>('.po-foto-op')
      : e.capa
        ? ref.current?.querySelector<HTMLElement>('.po-capa .po-capa-quadro, .po-capa .seg button')
        : e.canais
        ? ref.current?.querySelector<HTMLElement>('.po-canal input:not([disabled])')
        : textoComErro
          ? ref.current?.querySelector<HTMLElement>(`#${CSS.escape(`${ids}-texto`)}`)
          : ref.current?.querySelector<HTMLElement>(`#${CSS.escape(`${ids}-hora`)}`);
    alvo?.focus();
  }, [pedidoDeFoco, enviando, novo.canais, ref, ids]);

  function focarErro(e: ErrosDoNovo) {
    const textoComErro = novo.canais.find((c) => e[`texto-${c}`]);
    if (textoComErro && !e[`texto-${abaAtual}`]) setAba(textoComErro);
    focoPendente.current = e;
    setPedidoDeFoco((n) => n + 1);
  }

  async function mandar(ev: FormEvent) {
    ev.preventDefault();
    setErroGeral(null);
    const e = conferirNovo(novo, new Date(), fuso);
    // O Story (P41): sem texto; o erro da mídia fala do Story.
    if (story) {
      for (const k of Object.keys(e)) if (k.startsWith('texto-')) delete e[k];
      if (e.foto) e.foto = midia === 'video' ? 'Escolha o vídeo do Story.' : 'Escolha a foto do Story.';
    }
    // O vídeo (A6, Z10): o erro fala do vídeo, e a capa por uma das Fotos pede a foto (o servidor confere de novo).
    if (midia === 'video' && !story) {
      if (e.foto) e.foto = 'Escolha o vídeo do post.';
      if (video && !soPacote && capa.modo === 'foto' && !capa.foto) e.capa = 'Escolha a foto da capa, ou use um quadro do vídeo.';
    }
    // O carrossel (PC7, parte 2): de 2 a 10 fotos no lugar da foto (o servidor confere de novo).
    if (comCarrossel) {
      delete e.foto;
      const falta = erroDoCarrossel(doCarrossel.length);
      if (falta) e.carrossel = falta;
    }
    // O Perfil no Google (A6, Z5): a foto pequena demais para ele (o servidor confere de novo, com o tamanho do arquivo).
    const pequena = foto && !story && novo.canais.includes(CANAL_DO_PERFIL) ? fotoPequenaParaOPerfil(foto) : null;
    if (pequena && !e.foto) e.foto = pequena;
    setErros(e);
    if (Object.keys(e).length) return focarErro(e);
    setEnviando(true);
    const canaisNaOrdem = ORDEM.filter((c) => novo.canais.includes(c));
    const itens = comCarrossel ? itensNoPedido(doCarrossel, fotos ?? [], comInstagram) : [];
    const r = await chamar(() =>
      api.POST('/v1/posts', {
        body: comCarrossel
          ? {
              brand_id: marca,
              items: itens,
              publish_at: instanteNoFuso(novo.dia, novo.hora, fuso).toISOString(),
              channels: canaisNaOrdem.map((c) => ({ channel: c as 'instagram' | 'facebook', text: (novo.textos[c] ?? '').trim() })),
            }
          : story
          ? {
              brand_id: marca,
              format: 'story',
              photo_id: novo.foto!,
              publish_at: instanteNoFuso(novo.dia, novo.hora, fuso).toISOString(),
              channels: canaisNaOrdem.map((c) => ({ channel: c as 'instagram' | 'facebook' })),
            }
          : {
          brand_id: marca,
          photo_id: novo.foto!,
          publish_at: instanteNoFuso(novo.dia, novo.hora, fuso).toISOString(),
          ...(quadro ? { crop_pos: novo.recorte } : {}),
          ...(video && !soPacote ? capaNoPedido(capa, video) : {}),
          channels: canaisNaOrdem.map((c) => ({ channel: c as 'instagram' | 'facebook' | 'google' | 'tiktok' | 'youtube', text: (novo.textos[c] ?? '').trim() })),
            },
      }),
    );
    setEnviando(false);
    if (r.ok) {
      aoMandar(r.data, canaisNaOrdem);
      return fechar();
    }
    const texto = mensagemDe(r.problema);
    // O carrossel (PC7, parte 1): a recusa de uma foto vai à foto daquele lugar; a função desligada desliga a opção, com o
    // motivo; o resto do carrossel, ao campo das fotos ou aos canais.
    const doServidor = comCarrossel ? campoDaRecusaDoCarrossel(r.problema) : null;
    if (doServidor) {
      if (r.problema.code === 'funcao-desligada') setCarrosselRecusado(true);
      const fotoRecusada = 'item' in doServidor ? itens[doServidor.item]?.photo_id : undefined;
      const e2 = 'item' in doServidor ? (fotoRecusada ? { [`carrossel-${fotoRecusada}`]: texto } : { carrossel: texto }) : { [doServidor.campo]: texto };
      setErros(e2);
      return focarErro(e2);
    }
    const campo = campoDaRecusa(r.problema.code);
    if (campo === 'texto') {
      const e2 = { [`texto-${abaAtual}`]: texto };
      setErros(e2);
      return focarErro(e2);
    }
    if (campo) {
      const e2 = { [campo]: texto };
      setErros(e2);
      return focarErro(e2);
    }
    setErroGeral(texto);
    corpo.current?.scrollTo({ top: 0 });
  }

  function copiarTexto() {
    const t = novo.textos[abaAtual] ?? '';
    mudar({ textos: Object.fromEntries(ORDEM.map((c) => [c, novo.canais.includes(c) ? t : (novo.textos[c] ?? '')])) });
  }

  const limite = LIMITE_DO_TEXTO[abaAtual] ?? 0;
  const tamanho = (novo.textos[abaAtual] ?? '').length;
  const erroTexto = erros[`texto-${abaAtual}`];
  const algumCanal = doLiame.some((c) => contas[c]?.conta);
  // O Perfil no Google marcado com a foto pequena demais para ele (A6, Z5): o aviso aparece antes de mandar.
  const fotoPequena = foto && !story && novo.canais.includes(CANAL_DO_PERFIL) ? fotoPequenaParaOPerfil(foto) : null;

  /** A linha de um canal: a caixa de marcar, o nome e a conta (ou por que não dá). O canal do pacote não tem conta. */
  const caixaDoCanal = (c: string) => {
    const { conta, fora } = contas[c] ?? { conta: null, fora: null };
    // O Perfil no Google (A6, Z5): fora do Story, do vídeo e do carrossel, com o porquê.
    const foraDoPerfil = c === CANAL_DO_PERFIL ? perfilForaDoNovo({ story, midia }) : null;
    // O vídeo (A6, Z10): o canal diz o formato (Reels; na Página, o vídeo comum; no YouTube, o deitado não é Shorts), e o
    // Instagram não leva o vídeo maior que o Reels aceita como está enquanto a cópia reduzida não fica pronta (Z10, 3b).
    const noStory = story && !foraDoPerfil ? canalNoStory(c, escolhida) : null;
    const noVideo = midia === 'video' && !story && !foraDoPerfil ? canalNoVideo(c, video) : null;
    const semVideo = Boolean(foraDoPerfil) || (noStory ? Boolean(noStory.fora) : midia === 'video' && c === 'instagram' && video !== null && !cabeNoInstagram(video));
    return (
      <div key={c} className={`po-canal${fora || semVideo ? ' po-canal--fora' : ''}`}>
        <label>
          <input
            type="checkbox"
            checked={novo.canais.includes(c)}
            disabled={Boolean(fora) || semVideo || enviando}
            onChange={(e) => {
              mudar({ canais: e.target.checked ? ORDEM.filter((x) => x === c || novo.canais.includes(x)) : novo.canais.filter((x) => x !== c) });
              if (e.target.checked) setAba(c);
              tirarErro('canais');
            }}
          />
          {noStory?.nome ?? noVideo?.nome ?? NOME_DO_CANAL[c]}
        </label>
        {conta && <span className="campo-dica">{conta.name}</span>}
        {fora && <span className="campo-dica">{fora}</span>}
        {!fora && foraDoPerfil && <span className="campo-dica">{foraDoPerfil}</span>}
        {!fora && noVideo && <span className="campo-dica">{noVideo.dica}</span>}
        {!fora && noStory && <span className="campo-dica">{noStory.fora ?? noStory.dica}</span>}
        {!fora && !foraDoPerfil && comCarrossel && <span className="campo-dica">{dicaDoCanalNoCarrossel(c, primeiraDoCarrossel ? proporcaoDoCarrossel : null)}</span>}
      </div>
    );
  };

  return (
    <dialog
      ref={ref}
      className="dialogo dialogo--lado po-gaveta"
      aria-labelledby={`${ids}-t`}
      onClose={() => {
        aoFechar();
        devolverFoco();
      }}
      onClick={(e) => {
        if (e.target === ref.current && !enviando) fechar();
      }}
    >
      <form className="dialogo-form" onSubmit={(e) => disparar(mandar(e))} noValidate>
        <div className="dialogo-cab">
          <div className="dlg-titulo">
            <p className="rotulo-marca">Agenda</p>
            <h2 id={`${ids}-t`}>{story ? 'Novo Story' : 'Novo post'}</h2>
          </div>
          <button className="btn btn--icon btn--ghost" type="button" ref={fecharBt} onClick={fechar} aria-label="Fechar" disabled={enviando}>
            <Icone nome="x" />
          </button>
        </div>
        <div className="dialogo-corpo" ref={corpo}>
          {pauta && (
            <p className="po-nota">
              <Icone nome="compass" pequeno />
              <span>
                <b>Da pauta da semana:</b> {pauta.item}
              </span>
            </p>
          )}
          {erroGeral && (
            <p className="dialogo-erro" role="alert">
              <Icone nome="alert" pequeno />
              <span>{erroGeral}</span>
            </p>
          )}
          {storiesLigados && (
            <div className="campo">
              <span className="rotulo" id={`${ids}-formato-t`}>
                Formato
              </span>
              <div className="seg po-formato" role="group" aria-labelledby={`${ids}-formato-t`}>
                <button type="button" aria-pressed={!story} onClick={() => mudarFormato('post')} disabled={enviando}>
                  <Icone nome="image" pequeno />
                  Post
                </button>
                <button type="button" aria-pressed={story} onClick={() => mudarFormato('story')} disabled={enviando}>
                  <Icone nome="clock" pequeno />
                  Story
                </button>
              </div>
              <span className="campo-dica">
                {story ? 'O Story fica 24 horas no ar, no Instagram e na Página, e some sozinho.' : 'O post fica no feed. Para algo que some em 24 horas, use o Story.'}
              </span>
            </div>
          )}
          {(videosLigados || ofereceCarrossel) && (
            <div className="campo">
              <span className="rotulo" id={`${ids}-midia-t`}>
                {story ? 'O Story leva' : 'O post leva'}
              </span>
              <div
                className="seg po-midia"
                role="group"
                aria-labelledby={`${ids}-midia-t`}
                aria-describedby={erros.midia ? `${ids}-midia-erro` : comCarrossel || carrosselRecusado ? `${ids}-midia-d` : undefined}              >
                <button type="button" aria-pressed={midia === 'foto'} onClick={() => mudarMidia('foto')} disabled={enviando}>
                  <Icone nome="image" pequeno />
                  Foto
                </button>
                {videosLigados && (
                  <button type="button" aria-pressed={midia === 'video'} onClick={() => mudarMidia('video')} disabled={enviando}>
                    <Icone nome="video" pequeno />
                    Vídeo
                  </button>
                )}
                {ofereceCarrossel && (
                  <button type="button" aria-pressed={comCarrossel} onClick={() => mudarMidia('carrossel')} disabled={enviando || carrosselRecusado}>
                    <Icone nome="layers" pequeno />
                    Carrossel
                  </button>
                )}
              </div>
              {(comCarrossel || carrosselRecusado) && !erros.midia && (
                <span className="campo-dica" id={`${ids}-midia-d`}>
                  {carrosselRecusado ? CARROSSEL_DESLIGADO : 'De 2 a 10 fotos num post só, no Instagram e na Página do Facebook.'}
                </span>
              )}
              {erros.midia && (
                <span className="campo-erro" id={`${ids}-midia-erro`}>
                  {erros.midia}
                </span>
              )}
            </div>
          )}
          {comCarrossel ? (
            <CampoDoCarrossel
              ids={ids}
              fotos={fotos}
              escolhidas={carrossel}
              aoMudar={mudarCarrossel}
              comInstagram={comInstagram}
              comPagina={novo.canais.includes('facebook')}
              erro={erros.carrossel}
              errosDasFotos={errosDasFotos}
              enviando={enviando}
              podeVerFotos={podeVerFotos}
              primeiro={primeiroCampo}
            />
          ) : midia === 'video' ? (
            <CampoDoVideo
              ids={ids}
              videos={videos}
              fotos={fotos ?? []}
              escolhido={novo.foto}
              aoEscolher={escolherVideo}
              capa={capa}
              aoMudarCapa={(c) => {
                setCapa(c);
                tirarErro('capa');
              }}
              erroVideo={erros.foto}
              erroCapa={erros.capa}
              enviando={enviando}
              podeVerFotos={podeVerFotos}
              primeiro={primeiroCampo}
              soPacote={soPacote}
              comPacote={comPacote}
              story={story}
            />
          ) : (
          <div className="campo" role="group" aria-labelledby={`${ids}-fotos-t`} aria-describedby={erros.foto ? `${ids}-foto-erro` : `${ids}-fotos-d`}>
            <span className="rotulo" id={`${ids}-fotos-t`}>
              A foto
            </span>
            <span className="campo-dica" id={`${ids}-fotos-d`}>
              {story ? dicaDaMidiaDoStory(false) : 'As fotos de verdade dos produtos, da tela Fotos.'}
            </span>
            {fotos?.length ? (
              <ul className="po-fotos" aria-label="Fotos da marca">
                {fotos.map((f, i) => (
                  <li key={f.id}>
                    <button
                      className="po-foto-op"
                      type="button"
                      ref={i === 0 ? primeiroCampo : undefined}
                      aria-pressed={novo.foto === f.id}
                      aria-label={`${f.product ?? 'Sem produto'}${f.description ? `: ${f.description}` : ''}`}
                      onClick={() => {
                        if (story) return escolherNoStory(f.id, f);
                        mudar({ foto: f.id, recorte: 50 });
                        tirarErro('foto');
                      }}
                      disabled={enviando}
                    >
                      <img src={f.thumbnail_url} alt="" referrerPolicy="no-referrer" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="po-nota">
                <Icone nome="camera" pequeno />
                <span>
                  {fotos === null ? 'As Fotos não estão ligadas para esta empresa, ou não abriram agora: o post precisa de uma foto de lá.' : 'Nenhuma foto pronta nas Fotos desta marca: o post precisa de uma foto de lá.'}
                  {podeVerFotos && fotos !== null ? ' Envie uma em Fotos.' : ''}
                </span>
              </p>
            )}
            {story && foto && !emPeNoStory(foto) && (
              <p className="po-aviso">
                <Icone nome="info" pequeno />
                <span>{avisoDasFaixas(foto)}</span>
              </p>
            )}
            {fotoPequena && !erros.foto && (
              <p className="po-aviso">
                <Icone nome="info" pequeno />
                <span>{fotoPequena}</span>
              </p>
            )}
            {erros.foto && (
              <span className="campo-erro" id={`${ids}-foto-erro`}>
                {erros.foto}
              </span>
            )}
          </div>
          )}

          <fieldset className="campo" aria-describedby={`${erros.canais ? `${ids}-canais-erro ` : ''}${ids}-pacote-d`}>
            <legend>Onde sai</legend>
            <p className="po-grupo-t" id={`${ids}-liame-t`}>
              O Liame publica, depois de aprovado
            </p>
            <div className="po-canais" role="group" aria-labelledby={`${ids}-liame-t`}>
              {doLiame.map(caixaDoCanal)}
            </div>
            {!algumCanal && podeVerContas && (
              <Link className="btn btn--sm" href="/contas">
                <Icone nome="plug" pequeno />
                Abrir Contas conectadas
              </Link>
            )}
            {!story && !comCarrossel && (
              <>
                <p className="po-grupo-t" id={`${ids}-pacote-t`}>
                  Você publica: o Liame monta o pacote
                </p>
                <div className="po-canais" role="group" aria-labelledby={`${ids}-pacote-t`}>
                  {CANAIS_DO_PACOTE.map(caixaDoCanal)}
                </div>
              </>
            )}
            <span className="campo-dica" id={`${ids}-pacote-d`}>
              {story
                ? 'O TikTok e o YouTube não têm Story pela API: ficam no post.'
                : comCarrossel
                  ? 'O carrossel sai no Instagram e na Página do Facebook: o TikTok e o YouTube ficam fora dele.'
                  : midia === 'video'
                  ? PACOTE_COM_VIDEO
                  : 'No TikTok e no YouTube, o Liame não publica: ele monta o texto, a foto e a hora, e o pacote aparece na Agenda para você publicar.'}
            </span>
            {erros.canais && (
              <span className="campo-erro" id={`${ids}-canais-erro`}>
                {erros.canais}
              </span>
            )}
          </fieldset>

          {story && (
            <p className="po-nota">
              <Icone nome="info" pequeno />
              <span>{NOTA_DO_STORY}</span>
            </p>
          )}
          {novo.canais.length > 0 && !story && (
            <div className="campo">
              {novo.canais.length > 1 && (
                <div className="seg po-canais-seg" role="group" aria-label="O texto de cada canal">
                  {ORDEM.filter((c) => novo.canais.includes(c)).map((c) => (
                    <button key={c} type="button" aria-pressed={c === abaAtual} onClick={() => setAba(c)}>
                      {NOME_DO_CANAL[c]}
                      {erros[`texto-${c}`] ? ' ⚠' : ''}
                    </button>
                  ))}
                </div>
              )}
              <label htmlFor={`${ids}-texto`}>Texto {DO_TEXTO[abaAtual] ?? `em ${abaAtual}`}</label>
              <textarea
                className="input"
                id={`${ids}-texto`}
                rows={4}
                value={novo.textos[abaAtual] ?? ''}
                onChange={(e) => {
                  mudar({ textos: { ...novo.textos, [abaAtual]: e.target.value } });
                  tirarErro(`texto-${abaAtual}`);
                }}
                aria-invalid={erroTexto ? true : undefined}
                aria-describedby={`${erroTexto ? `${ids}-texto-erro ` : ''}${ids}-texto-n ${ids}-texto-d`}
                disabled={enviando}
              />
              {erroTexto && (
                <span className="campo-erro" id={`${ids}-texto-erro`}>
                  {erroTexto}
                </span>
              )}
              <span className={`po-contador${limite && tamanho > limite ? ' po-contador--passou' : ''}`} id={`${ids}-texto-n`}>
                {tamanho.toLocaleString('pt-BR')} de {limite.toLocaleString('pt-BR')}
              </span>
              <span className="campo-dica" id={`${ids}-texto-d`}>
                {dicaDoTexto(abaAtual, postLink, midia === 'video', comCarrossel)}
                {novo.canais.length > 1 ? ` Cada canal tem o seu texto: comece por um e copie para ${novo.canais.length > 2 ? 'os outros' : 'o outro'}.` : ''}
              </span>
              {novo.canais.length > 1 && (
                <button className="btn btn--sm btn--ghost po-copiar" type="button" onClick={copiarTexto} disabled={enviando}>
                  <Icone nome="copy" pequeno />
                  {novo.canais.length > 2 ? 'Usar este texto nos outros canais' : 'Usar este texto no outro canal'}
                </button>
              )}
            </div>
          )}

          {foto && quadro && (
            <div className="campo po-recorte">
              <span className="rotulo">O recorte do Instagram</span>
              <div className={`po-recorte-foto${formato === 'alta' ? ' po-recorte-foto--alta' : ''}`}>
                <img src={foto.url} alt="" referrerPolicy="no-referrer" />
                <span className="po-quadro" style={{ top: `${quadro.top}%`, left: `${quadro.left}%`, width: `${quadro.width}%`, height: `${quadro.height}%` }} />
              </div>
              <label htmlFor={`${ids}-recorte`}>{formato === 'alta' ? 'Mais para cima ou para baixo' : 'Mais para a esquerda ou para a direita'}</label>
              <input
                type="range"
                id={`${ids}-recorte`}
                min={0}
                max={100}
                step={5}
                value={novo.recorte}
                onChange={(e) => mudar({ recorte: Number(e.target.value) })}
                aria-describedby={`${ids}-recorte-d`}
                disabled={enviando}
              />
              <span className="campo-dica" id={`${ids}-recorte-d`}>
                A foto é {formato === 'alta' ? 'mais alta' : 'mais larga'} do que o Instagram aceita: lá, sai o que está no quadro.
                {ondeVaiInteira(novo.canais)}
              </span>
            </div>
          )}

          <div className="po-hora">
            <div className="campo">
              <label htmlFor={`${ids}-dia`}>Dia</label>
              <input
                className="input"
                type="date"
                id={`${ids}-dia`}
                value={novo.dia}
                min={hoje}
                max={somaDias(hoje, 60)}
                onChange={(e) => {
                  mudar({ dia: e.target.value });
                  tirarErro('hora');
                }}
                aria-invalid={erros.hora ? true : undefined}
                aria-describedby={erros.hora ? `${ids}-hora-erro` : `${ids}-hora-d`}
                disabled={enviando}
              />
            </div>
            <div className="campo">
              <label htmlFor={`${ids}-hora`}>Hora</label>
              <input
                className="input"
                type="time"
                id={`${ids}-hora`}
                value={novo.hora}
                min="08:00"
                max="22:00"
                step={900}
                onChange={(e) => {
                  mudar({ hora: e.target.value });
                  tirarErro('hora');
                }}
                aria-invalid={erros.hora ? true : undefined}
                aria-describedby={erros.hora ? `${ids}-hora-erro` : `${ids}-hora-d`}
                disabled={enviando}
              />
            </div>
          </div>
          {erros.hora ? (
            <span className="campo-erro" id={`${ids}-hora-erro`}>
              {erros.hora}
            </span>
          ) : (
            <span className="campo-dica" id={`${ids}-hora-d`}>
              {story ? `Entre 8h e 22h, só depois de aprovado. Fica no ar até ${quando(somaDias(novo.dia, 1), novo.hora, hoje)}.` : dicaDaHora(novo.canais)}
            </span>
          )}

          {story && escolhida && novo.canais.length > 0 && (
            <section aria-labelledby={`${ids}-previa-t`} className="po-como-sai">
              <h3 className="rotulo-marca" id={`${ids}-previa-t`}>
                Como sai
              </h3>
              {novo.canais.length > 1 && (
                <div className="seg po-canais-seg" role="group" aria-label="Ver como sai em">
                  {ORDEM.filter((c) => novo.canais.includes(c)).map((c) => (
                    <button key={c} type="button" aria-pressed={c === abaAtual} onClick={() => setAba(c)}>
                      {NOME_DO_CANAL[c]}
                    </button>
                  ))}
                </div>
              )}
              <PreviaDoStory canal={abaAtual} conta={contas[abaAtual]?.conta?.name ?? null} midia={escolhida} />
            </section>
          )}

          {video && !story && novo.canais.length > 0 && (
            <section aria-labelledby={`${ids}-previa-t`} className="po-como-sai">
              <h3 className="rotulo-marca" id={`${ids}-previa-t`}>
                Como sai
              </h3>
              {/* O pacote com o vídeo (A6, Z10, parte 4c): o vídeo inteiro e o texto, sem imitar a rede. */}
              {ehDoPacote(abaAtual) ? (
                <PreviaDoPacote canal={abaAtual} texto={(novo.textos[abaAtual] ?? '').trim() || '…'} foto={video} />
              ) : (
                <PreviaDoReels
                  canal={abaAtual}
                  conta={contas[abaAtual]?.conta?.name ?? null}
                  texto={(novo.textos[abaAtual] ?? '').trim() || '…'}
                  video={video}
                  capa={capaNaTela(capa, video, fotos ?? [])}
                />
              )}
            </section>
          )}

          {/* O carrossel (PC7, parte 2): no Instagram, as fotos na proporção da primeira, com os pontos; na Página, inteiras. */}
          {comCarrossel && doCarrossel.length > 0 && novo.canais.length > 0 && (
            <section aria-labelledby={`${ids}-previa-t`} className="po-como-sai">
              <h3 className="rotulo-marca" id={`${ids}-previa-t`}>
                Como sai
              </h3>
              <PreviaDoCanal
                canal={abaAtual}
                conta={contas[abaAtual]?.conta?.name ?? null}
                texto={(novo.textos[abaAtual] ?? '').trim() || '…'}
                foto={null}
                recorte={null}
                carrossel={{ fotos: fotosDoNovo(doCarrossel, fotos ?? [], comInstagram), proporcao: proporcaoDoCarrossel }}
              />
            </section>
          )}

          {foto && !story && novo.canais.length > 0 && (
            <section aria-labelledby={`${ids}-previa-t`} className="po-como-sai">
              <h3 className="rotulo-marca" id={`${ids}-previa-t`}>
                Como sai
              </h3>
              {ehDoPacote(abaAtual) ? (
                <PreviaDoPacote canal={abaAtual} texto={(novo.textos[abaAtual] ?? '').trim() || '…'} foto={foto} />
              ) : (
                <PreviaDoCanal
                  canal={abaAtual}
                  conta={contas[abaAtual]?.conta?.name ?? null}
                  texto={(novo.textos[abaAtual] ?? '').trim() || '…'}
                  foto={foto}
                  recorte={quadro ? novo.recorte : null}
                  botao={postLink?.ok !== false}
                />
              )}
            </section>
          )}
        </div>
        <div className="dialogo-acoes">
          <span className="spacer" />
          <button className="btn" type="button" onClick={fechar} disabled={enviando}>
            Cancelar
          </button>
          <button className="btn btn--primary" type="submit" disabled={enviando}>
            {enviando ? 'Mandando…' : story ? 'Mandar para aprovação' : textoDoBotao(novo.canais)}
          </button>
        </div>
      </form>
    </dialog>
  );
}
