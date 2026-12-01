'use client';

import type {
  BrandPhoto,
  BrandPhotoRequest,
  BrandPhotoRequestsResponse,
  BrandPhotosResponse,
  BrandResponse,
  DmsGraphSituation,
  InstagramMedia,
  NewCampaignOptionsResponse,
  VideoMontageListResponse,
  VideoMontageResponse,
} from '@liame/contracts';
import { useSearchParams } from 'next/navigation';
import { type DragEvent, useCallback, useEffect, useRef, useState } from 'react';
import { useAvisar } from '@/components/ui/avisos';
import { Estado } from '@/components/ui/estado';
import { Faixa } from '@/components/ui/faixa';
import { Icone } from '@/components/ui/icone';
import { useAgora } from '@/lib/agora';
import { api, chamar, mensagemDe, type Problema } from '@/lib/api';
import { disparar } from '@/lib/disparar';
import { useSessao } from '@/lib/sessao';
import { aceitaDoPedido, erroDaLigacao, rotuloDaAba, textoDaLigacao } from './a-produzir-textos';
import { AbaAProduzir, type CargaDosPedidos } from './aba-a-produzir';
import { AbaDoInstagram } from './aba-do-instagram';
import {
  CONFERENCIA_DEMOROU,
  contagensDaBiblioteca,
  daBiblioteca,
  ESPERA_DA_CONFERENCIA_MS,
  type FiltroDaBiblioteca,
  nomeDaFoto,
  ROTULOS_DO_FILTRO,
  SUBTITULO_DO_ENVIO,
  textoDoEnvioAnalisado,
} from './biblioteca-textos';
import { CartaoFoto } from './cartao-foto';
import { DialogoApagarFoto } from './dialogo-apagar-foto';
import { type AbaDasFotos, ROTULOS_DAS_ABAS } from './do-seu-instagram';
import { GavetaCampanhaNova } from '@/components/criativos/gaveta-campanha-nova';
import { GavetaDoInstagram } from './gaveta-do-instagram';
import { concluirOVideo, enviarCapa, enviarFoto, hashDoArquivo, medirImagem, medirVideo, pedirEnvioDoVideo, quadroDoMeio, subirOVideo } from './enviar';
import { FilaDoEnvio, type ItemDoEnvio } from './fila-do-envio';
import { GavetaEditarFoto } from './gaveta-editar-foto';
import { GavetaEscolherParaOPedido } from './gaveta-escolher-para-o-pedido';
import { GavetaFoto } from './gaveta-foto';
import { CartaoDaMontagem } from './video-montado/cartao';
import { GavetaMontarVideo } from './video-montado/gaveta';
import { curtoDemais, momentosDoVideo, videosAceitos } from './video-montado/momentos';
import {
  aceita,
  conferirArquivo,
  conferirArquivoDeVideo,
  conferirMedidas,
  conferirOVideo,
  contagens,
  deitado,
  doTipo,
  ENVIOS_JUNTOS,
  ehArquivoDeVideo,
  ehVideo,
  enderecosVencendo,
  entrouOVideo,
  FALHA_DE_CONEXAO,
  foraDoLote,
  grupos,
  INFO_COM_VIDEO,
  INFO_DO_ENVIO,
  nomeDoProduto,
  POR_VEZ,
  quantosNaGrade,
  type Recusa,
  recusaDoCodigo,
  resumoDoEnvio,
  rotulosDoTipo,
  terminou,
  type TipoNaGrade,
  visiveis,
} from './textos';

// Fotos (A6 · Z4, parte b; mockups/prototipo-fotos.html, P20 aprovado em 21/10/2026): as fotos de verdade dos produtos
// que a empresa envia. A grade (a mais nova primeiro) com o filtro por produto; "Enviar fotos" (escolher ou arrastar
// para a tela), com a lista do envio; a gaveta da foto (o produto, o que aparece nela, apagar). Quem tem `fotos.ver`
// vê; quem tem `fotos.enviar` (o Dono, o Administrador e o Gestor; D-A6-19) envia, muda e apaga. A função `fotos`
// nasce desligada: desligada, a tela diz isso e não envia nada.
// O vídeo (A6 · Z10, parte 2; mockups/prototipo-video-fotos.html, P37 aprovado em 04/11/2026), com a função `videos`
// ligada: "Enviar fotos e vídeos", o vídeo direto ao armazenamento (com a conferência do servidor e a capa), o filtro
// Tudo, Fotos e Vídeos, e o vídeo na grade e na gaveta.
// "Do seu Instagram" (A6 · Z10, parte 5b; P37 parte A; D-A6-83), também com a função `videos`: a aba ao lado de
// "Enviados por vocês", com o que a loja já publicou no Instagram (`aba-do-instagram.tsx`). Nela não se envia nada.
// "A produzir" (plano de conteúdo, PC3, parte 2; P48, estado 25; D-PC-39), com a função `plano_conteudo` (a biblioteca por
// código ligada): a aba com os pedidos do plano (`GET /v1/brand-photos/to-produce`), aberta também pelo calendário
// (`?marca=&aba=produzir&pedido=`, a cada chegada, V148). "Enviar a foto" usa o envio desta tela com o pedido junto: a lista
// do envio aparece em "Enviados por vocês" (como no P48), e a foto que entra e termina a conferência vai para o pedido
// (`POST /v1/brand-photos/to-produce/{id}/photo`). "Escolher de Fotos" abre a gaveta com as fotos que servem.

type Medidas = { duracaoMs: number; largura: number; altura: number };
/** O arquivo de cada item da lista; no vídeo, também onde o envio parou (a nova tentativa recomeça dali). */
type Guardado = { arquivo: File; hash: string | null; deNovo: boolean; medidas?: Medidas | null; videoId?: string; subiu?: boolean };

type Carga = { tipo: 'carregando' } | { tipo: 'ok'; dados: BrandPhotosResponse } | { tipo: 'erro'; problema: Problema };
type Foco = { tipo: 'titulo' } | { tipo: 'fila' } | { tipo: 'foto'; indice: number } | { tipo: 'produzir' };

/** Ler a lista de novo por endereço vencido: no máximo uma vez a cada 20 segundos (a imagem que falha não vira laço). */
const ESPERA_DA_RELEITURA_MS = 20_000;

export function FotosTela() {
  const { pode } = useSessao();
  const avisar = useAvisar();
  const podeVer = pode('fotos.ver');
  const params = useSearchParams();
  const marcaDoEndereco = params.get('marca');
  const abaDoEndereco = params.get('aba');
  const pedidoDoEndereco = params.get('pedido');
  const titulo = useRef<HTMLHeadingElement>(null);
  const tituloDaFila = useRef<HTMLHeadingElement>(null);
  const tituloDosPedidos = useRef<HTMLHeadingElement>(null);
  const seletor = useRef<HTMLInputElement>(null);
  // "A produzir" (PC3, parte 2): os pedidos da marca, o pedido marcado pelo endereço, o do envio e o da gaveta.
  const seletorDoPedido = useRef<HTMLInputElement>(null);
  const pedidoDoEnvio = useRef<BrandPhotoRequest | null>(null);
  const [pedidos, setPedidos] = useState<CargaDosPedidos>({ tipo: 'carregando' });
  const [tentativaPedidos, setTentativaPedidos] = useState(0);
  const [destacado, setDestacado] = useState<string | null>(null);
  const [escolhendo, setEscolhendo] = useState<BrandPhotoRequest | null>(null);
  const seqPedidos = useRef(0);
  const ligouPelaGaveta = useRef(false);
  const rolouPara = useRef<string | null>(null);
  const grade = useRef<HTMLUListElement>(null);
  const [marcas, setMarcas] = useState<BrandResponse[] | null>(null);
  const [erroMarcas, setErroMarcas] = useState<Problema | null>(null);
  const [marca, setMarca] = useState<string | null>(null);
  const [carga, setCarga] = useState<Carga>({ tipo: 'carregando' });
  const [tentativa, setTentativa] = useState(0);
  const [filtro, setFiltro] = useState('todas');
  const [tipo, setTipo] = useState<TipoNaGrade>('tudo');
  // A biblioteca por código (PC3, parte 1; P48, estado 19): o filtro dos avisos e do descanso.
  const [situacao, setSituacao] = useState<FiltroDaBiblioteca>('todas');
  const [aba, setAba] = useState<AbaDasFotos>('enviados');
  const [publicacao, setPublicacao] = useState<InstagramMedia | null>(null);
  const [fila, setFila] = useState<ItemDoEnvio[]>([]);
  const [aberta, setAberta] = useState<string | null>(null);
  const [apagar, setApagar] = useState<string | null>(null);
  const [arrastando, setArrastando] = useState(false);
  const [anuncio, setAnuncio] = useState('');
  // O vídeo montado pelo Liame (A6 · Z15, parte 4): os pedidos da marca, a gaveta aberta (nova, ou a de um pedido) e o
  // "não deu" que a pessoa já viu.
  const [montagens, setMontagens] = useState<VideoMontageListResponse | null>(null);
  // `video`: "Montar um vídeo com este" nos trechos do vídeo (PC3, parte 4): a gaveta abre nos Melhores momentos com ele.
  const [montar, setMontar] = useState<{ pedido: VideoMontageResponse | null; video?: string } | null>(null);
  const [falhaVista, setFalhaVista] = useState<string | null>(null);
  // A campanha nova a partir de um post do Instagram (o Reels, A4, X5, parte 6; a foto e o carrossel, PC9, parte 1; P42):
  // as opções da gaveta (lidas ao abrir a aba do Instagram) e o post da gaveta aberta por cima da gaveta do Instagram.
  const [opcoesDaCampanha, setOpcoesDaCampanha] = useState<{ marca: string; dados: NewCampaignOptionsResponse } | null>(null);
  const [campanhaDoPost, setCampanhaDoPost] = useState<InstagramMedia | null>(null);
  const agora = useAgora(60_000, carga);
  const secao = useRef<HTMLElement>(null);
  const seq = useRef(0);
  const seqDoArquivo = useRef(0);
  const focar = useRef<Foco | null>(null);
  const relida = useRef(0);
  // O envio: a lista espelhada num ref (o envio que termina lê a lista de agora), os arquivos por item, os hashes do que
  // já foi (a mesma foto não vai duas vezes) e quantos envios estão no ar.
  const filaRef = useRef<ItemDoEnvio[]>([]);
  const arquivos = useRef(new Map<string, Guardado>());
  const hashes = useRef(new Set<string>());
  const noAr = useRef(0);
  const montada = useRef(true);
  const marcaDoEnvio = useRef<string | null>(null);

  const carregarMarcas = useCallback(async () => {
    setErroMarcas(null);
    const r = await chamar(() => api.GET('/v1/brands'));
    if (!r.ok) return setErroMarcas(r.problema);
    const ativas = r.data.items.filter((b) => !b.archived_at);
    setMarcas(ativas);
    setMarca((m) => (m && ativas.some((b) => b.id === m) ? m : (ativas[0]?.id ?? null)));
  }, []);

  useEffect(() => {
    if (podeVer) disparar(carregarMarcas());
  }, [podeVer, carregarMarcas]);

  // O pedido vindo do calendário (`?marca=&aba=produzir&pedido=`) vale a cada chegada (V148): o efeito, que o React recria
  // cada vez que a tela escondida volta a aparecer, leva à marca do pedido e à aba "A produzir", com o pedido marcado.
  useEffect(() => {
    if (abaDoEndereco !== 'produzir') return;
    if (marcaDoEndereco && marcas?.some((b) => b.id === marcaDoEndereco)) setMarca(marcaDoEndereco);
    setAba('produzir');
    setDestacado(pedidoDoEndereco);
    rolouPara.current = null;
  }, [abaDoEndereco, pedidoDoEndereco, marcaDoEndereco, marcas]);

  useEffect(() => {
    montada.current = true;
    return () => {
      montada.current = false;
    };
  }, []);

  useEffect(() => {
    if (!marca) return;
    const id = ++seq.current;
    setCarga({ tipo: 'carregando' });
    setAberta(null);
    setPublicacao(null);
    setApagar(null);
    setFiltro('todas');
    setTipo('tudo');
    setSituacao('todas');
    disparar(
      chamar(() => api.GET('/v1/brand-photos', { params: { query: { brand_id: marca } } })).then((r) => {
        if (id !== seq.current) return;
        setCarga(r.ok ? { tipo: 'ok', dados: r.data } : { tipo: 'erro', problema: r.problema });
      }),
    );
  }, [marca, tentativa]);

  // O DMS Graph (F4): a situação decide se a gaveta oferece "Editar foto". Sem resposta, a tela fica como sempre foi.
  const [graph, setGraph] = useState<DmsGraphSituation | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  useEffect(() => {
    disparar(chamar(() => api.GET('/v1/dms-graph')).then((r) => setGraph(r.ok ? r.data : null)));
  }, []);
  const graphPronto = Boolean(graph?.enabled && graph.can_edit && graph.link?.permissions.includes('imagens.editar'));

  /** Lê a lista de novo sem tirar a tela do lugar (endereços novos, produtos novos, a foto que outra pessoa apagou). */
  const reler = useCallback(async () => {
    if (!marca) return;
    relida.current = Date.now();
    const id = ++seq.current;
    const r = await chamar(() => api.GET('/v1/brand-photos', { params: { query: { brand_id: marca } } }));
    if (id !== seq.current) return;
    if (r.ok) setCarga({ tipo: 'ok', dados: r.data });
  }, [marca]);

  const relerPorEndereco = useCallback(() => {
    if (Date.now() - relida.current < ESPERA_DA_RELEITURA_MS) return;
    disparar(reler());
  }, [reler]);

  // Os pedidos do vídeo montado da marca: ao abrir a marca e, enquanto há vídeo na fila ou montando, a cada 5 segundos.
  // O vídeo que fica pronto entra em Fotos: a lista das fotos é lida de novo. Sem a função, a resposta diz `enabled: false`.
  const montagensAntes = useRef<VideoMontageListResponse | null>(null);
  const lerMontagens = useCallback(async () => {
    if (!marca) return;
    const r = await chamar(() => api.GET('/v1/video-montages', { params: { query: { brand_id: marca } } }));
    if (!r.ok || !montada.current) return;
    const antes = montagensAntes.current;
    montagensAntes.current = r.data;
    setMontagens(r.data);
    const ficouPronto = r.data.items.some((m) => m.status === 'pronto' && antes?.items.some((a) => a.id === m.id && a.status !== 'pronto'));
    if (ficouPronto) {
      disparar(reler());
      avisar('O vídeo está pronto. Ele entrou em Fotos com a etiqueta Montado pelo Liame.');
    }
  }, [marca, reler, avisar]);
  useEffect(() => {
    montagensAntes.current = null;
    setMontagens(null);
    setMontar(null);
    disparar(lerMontagens());
  }, [lerMontagens]);
  const montando = Boolean(montagens?.items.some((m) => m.status === 'na_fila' || m.status === 'montando'));
  useEffect(() => {
    if (!montando) return;
    const t = setInterval(() => disparar(lerMontagens()), 5000);
    return () => clearInterval(t);
  }, [montando, lerMontagens]);

  // O foco depois de uma ação: o título, a lista do envio ou a foto vizinha da que foi apagada.
  useEffect(() => {
    const alvo = focar.current;
    if (!alvo) return;
    focar.current = null;
    let el: HTMLElement | null = null;
    if (alvo.tipo === 'fila') el = tituloDaFila.current;
    else if (alvo.tipo === 'produzir') el = tituloDosPedidos.current;
    else if (alvo.tipo === 'foto') {
      const cartoes = grade.current?.querySelectorAll<HTMLElement>('[data-ft-foto]') ?? [];
      el = cartoes[Math.min(alvo.indice, cartoes.length - 1)] ?? document.querySelector<HTMLElement>('[data-ft-enviar]');
    }
    el ??= titulo.current;
    el?.focus({ preventScroll: alvo.tipo !== 'foto' });
    if (document.activeElement !== el) titulo.current?.focus({ preventScroll: true });
  });

  // A foto aberta saiu da lista (outra pessoa apagou, e a lista foi lida de novo): a gaveta fecha e diz por quê.
  const sumiu = aberta !== null && carga.tipo === 'ok' && !carga.dados.items.some((f) => f.id === aberta);
  useEffect(() => {
    if (!sumiu) return;
    setAberta(null);
    setApagar(null);
    focar.current = { tipo: 'titulo' };
    avisar('Esta foto não está mais aqui.', { tipo: 'perigo' });
  }, [sumiu, avisar]);

  // Sair da página com envio no meio: o navegador pergunta antes (a foto que ainda não subiu se perde).
  const enviando = fila.some((i) => !terminou(i.fase));
  useEffect(() => {
    if (!enviando) return;
    const segurar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', segurar);
    return () => window.removeEventListener('beforeunload', segurar);
  }, [enviando]);

  // O fim do envio é anunciado uma vez.
  const anunciado = useRef(false);
  useEffect(() => {
    if (!fila.length) return;
    if (!fila.every((i) => terminou(i.fase))) {
      anunciado.current = false;
      return;
    }
    if (anunciado.current) return;
    anunciado.current = true;
    setAnuncio(
      resumoDoEnvio(
        fila.map((i) => i.fase),
        fila.map((i) => Boolean(i.video)),
      ),
    );
  }, [fila]);

  // As prévias (endereços `blob:`) saem com a tela.
  useEffect(
    () => () => {
      for (const i of filaRef.current) if (i.previa) URL.revokeObjectURL(i.previa);
    },
    [],
  );

  const mudarFila = useCallback((fn: (lista: ItemDoEnvio[]) => ItemDoEnvio[]) => {
    filaRef.current = fn(filaRef.current);
    setFila(filaRef.current);
  }, []);
  const mudarItem = useCallback((id: string, campos: Partial<ItemDoEnvio>) => mudarFila((l) => l.map((i) => (i.id === id ? { ...i, ...campos } : i))), [mudarFila]);

  // A conferência da foto que acabou de entrar (PC3, parte 1; P48, estado 23): enquanto alguma foto do envio está sendo
  // conferida (a luz, a nitidez e a quase igual, no worker, que olha a fila de 15 em 15 segundos), a lista é lida de novo a
  // cada 5 segundos, até 3 minutos; cada leitura que traz a análise pronta muda a linha da foto na lista do envio. A falha
  // passageira do worker (o armazenamento que não respondeu) segue "analisando" e tenta de novo em 1 hora (V135): passados
  // os 3 minutos, a lista para de esperar e diz que o resultado aparece na grade; a que falhou de vez diz que não deu.
  const conferenciaDesde = useRef(0);
  const conferindo = fila.some((i) => i.conferindo);
  useEffect(() => {
    if (!conferindo) return;
    const t = setInterval(() => {
      if (Date.now() - conferenciaDesde.current > ESPERA_DA_CONFERENCIA_MS) {
        mudarFila((l) => l.map((i) => (i.conferindo ? { ...i, conferindo: false, texto: i.video ? i.texto : i.fase === 'aviso' ? undefined : CONFERENCIA_DEMOROU } : i)));
        return;
      }
      disparar(reler());
    }, 5000);
    return () => clearInterval(t);
  }, [conferindo, reler, mudarFila]);
  useEffect(() => {
    if (carga.tipo !== 'ok' || !filaRef.current.some((i) => i.conferindo)) return;
    const lista = carga.dados.items;
    const ditos: string[] = [];
    mudarFila((l) =>
      l.map((i) => {
        if (!i.conferindo || !i.fotoId) return i;
        const f = lista.find((x) => x.id === i.fotoId);
        // A foto saiu da lista (apagada no meio): não há mais o que conferir.
        if (!f) return { ...i, conferindo: false };
        const t = textoDoEnvioAnalisado(f, (outra) => nomeDaFoto(lista.find((x) => x.id === outra)));
        if (!t) return i;
        // O vídeo de um pedido (PC3, parte 2) espera a conferência da capa só para ir ao pedido: a linha dele fica como estava.
        if (i.video) return { ...i, conferindo: false };
        ditos.push(`${i.nome}: ${t.texto}`);
        return { ...i, conferindo: false, fase: t.fase, texto: t.texto };
      }),
    );
    if (ditos.length) setAnuncio(ditos.join(' '));
  }, [carga, mudarFila]);

  const entrou = useCallback((foto: BrandPhoto) => {
    setCarga((c) => (c.tipo === 'ok' && c.dados.brand_id === foto.brand_id ? { ...c, dados: { ...c.dados, items: [foto, ...c.dados.items.filter((f) => f.id !== foto.id)] } } : c));
  }, []);

  /**
   * Um vídeo da lista (A6 · Z10, parte 2): confere pelo próprio vídeo, pede o envio, manda o arquivo ao armazenamento,
   * pede a conferência do servidor e manda a capa. A nova tentativa recomeça de onde parou: o vídeo que já subiu só é
   * conferido de novo.
   */
  const enviarUmVideo = useCallback(
    async (id: string) => {
      const guardado = arquivos.current.get(id);
      const item = filaRef.current.find((i) => i.id === id);
      const destino = marcaDoEnvio.current;
      if (!guardado || !item || !destino) return;
      const recusar = (recusa: Recusa) => {
        arquivos.current.delete(id);
        mudarItem(id, { fase: 'recusada', recusa });
      };
      const falhar = (p: Problema) => mudarItem(id, { fase: 'falhou', falha: p.status === 0 ? FALHA_DE_CONEXAO : `Não foi: ${mensagemDe(p)}` });
      /** O problema do servidor: a recusa com o motivo da tela, a função desligada ou a falha com "Tentar de novo". */
      const doServidor = (p: Problema) => {
        const recusa = recusaDoCodigo(p.code);
        if (recusa === 'desligada') {
          recusar('video_desligado');
          disparar(reler());
          return;
        }
        if (recusa) return recusar(recusa);
        falhar(p);
      };
      mudarItem(id, { fase: 'enviando', pct: 0, falha: undefined });
      if (guardado.medidas === undefined) guardado.medidas = item.previa ? await medirVideo(item.previa) : null;
      const recusa = conferirOVideo(guardado.medidas ?? { duracaoMs: null, largura: 0, altura: 0 });
      if (recusa) return recusar(recusa);
      if (!guardado.subiu || !guardado.videoId) {
        const pedido = await pedirEnvioDoVideo(destino, guardado.arquivo);
        if (!pedido.ok) return doServidor(pedido.problema);
        guardado.videoId = pedido.data.id;
        const subiu = await subirOVideo(pedido.data.upload, guardado.arquivo, (pct) => mudarItem(id, pct >= 100 ? { fase: 'conferindo', pct: 100 } : { fase: 'enviando', pct }));
        if (!subiu.ok) return falhar(subiu.problema);
        guardado.subiu = true;
      }
      mudarItem(id, { fase: 'conferindo', pct: 100 });
      const conferido = await concluirOVideo(guardado.videoId);
      if (!conferido.ok) {
        // O arquivo não chegou ao armazenamento: a nova tentativa manda de novo.
        if (conferido.problema.code === 'video-nao-chegou') guardado.subiu = false;
        return doServidor(conferido.problema);
      }
      let video = conferido.data;
      // A capa: um quadro do meio do próprio arquivo (D-A6-70). Sem ela (o navegador não tirou), o vídeo entra igual.
      const quadro = item.previa ? await quadroDoMeio(item.previa) : null;
      if (quadro) {
        const comCapa = await enviarCapa(video.id, quadro);
        if (comCapa.ok) video = comCapa.data;
      }
      arquivos.current.delete(id);
      const ehDeitado = deitado(video);
      // O vídeo de um pedido de "A produzir" espera a conferência da capa (a quase igual) antes de ir ao pedido.
      const conferir = Boolean(item.pedido) && video.quality?.status === 'analisando';
      if (conferir) conferenciaDesde.current = Date.now();
      mudarItem(id, { fase: ehDeitado ? 'aviso' : 'ok', pct: 100, texto: ehDeitado || !video.video ? undefined : entrouOVideo(video.video.duration_ms), fotoId: video.id, conferindo: conferir });
      entrou(video);
    },
    [entrou, mudarItem, reler],
  );

  /** Um arquivo da lista: confere as medidas e a repetida, envia e diz o que aconteceu. */
  const enviarUm = useCallback(
    async (id: string) => {
      const guardado = arquivos.current.get(id);
      const item = filaRef.current.find((i) => i.id === id);
      const destino = marcaDoEnvio.current;
      if (!guardado || !item || !destino) return;
      if (item.video) return enviarUmVideo(id);
      mudarItem(id, { fase: 'enviando', pct: 0, falha: undefined });
      const { largura, altura } = item.previa ? await medirImagem(item.previa) : { largura: 0, altura: 0 };
      const medida = conferirMedidas(largura, altura);
      if (medida) {
        arquivos.current.delete(id);
        return mudarItem(id, { fase: 'recusada', recusa: medida });
      }
      guardado.hash ??= await hashDoArquivo(guardado.arquivo);
      if (guardado.hash && hashes.current.has(guardado.hash)) {
        arquivos.current.delete(id);
        return mudarItem(id, { fase: 'recusada', recusa: 'repetida' });
      }
      if (guardado.hash) hashes.current.add(guardado.hash);
      const r = await enviarFoto(destino, guardado.arquivo, (pct) => mudarItem(id, pct >= 100 ? { fase: 'conferindo', pct: 100 } : { fase: 'enviando', pct }));
      if (r.ok) {
        arquivos.current.delete(id);
        // Com a biblioteca por código (PC3, parte 1), a foto entra "analisando": a lista do envio espera a conferência.
        const conferir = r.data.quality?.status === 'analisando';
        if (conferir) conferenciaDesde.current = Date.now();
        mudarItem(id, { fase: r.data.narrow_for_instagram ? 'aviso' : 'ok', pct: 100, fotoId: r.data.id, conferindo: conferir });
        entrou(r.data);
        return;
      }
      const recusa = recusaDoCodigo(r.problema.code);
      if (recusa === 'repetida' && guardado.deNovo) {
        // A tentativa que "caiu" chegou ao servidor antes: a foto entrou. A lista é lida de novo para mostrá-la.
        arquivos.current.delete(id);
        mudarItem(id, { fase: 'ok', pct: 100 });
        disparar(reler());
        return;
      }
      if (recusa) {
        arquivos.current.delete(id);
        if (recusa !== 'repetida' && guardado.hash) hashes.current.delete(guardado.hash);
        mudarItem(id, { fase: 'recusada', recusa });
        if (recusa === 'desligada') disparar(reler());
        return;
      }
      if (guardado.hash) hashes.current.delete(guardado.hash);
      mudarItem(id, { fase: 'falhou', falha: r.problema.status === 0 ? FALHA_DE_CONEXAO : `Não foi: ${mensagemDe(r.problema)}` });
    },
    [entrou, enviarUmVideo, mudarItem, reler],
  );

  /** Põe no ar os próximos da lista, dois por vez (o servidor regrava duas fotos por vez). */
  const andar = useCallback(() => {
    while (montada.current && noAr.current < ENVIOS_JUNTOS) {
      const proximo = filaRef.current.find((i) => i.fase === 'na_fila');
      if (!proximo) return;
      noAr.current += 1;
      mudarItem(proximo.id, { fase: 'enviando', pct: 0 });
      disparar(
        enviarUm(proximo.id).finally(() => {
          noAr.current -= 1;
          andar();
        }),
      );
    }
  }, [enviarUm, mudarItem]);

  const dados = carga.tipo === 'ok' ? carga.dados : null;
  const podeEnviar = Boolean(dados?.enabled && dados.can_manage);
  const podeVideo = Boolean(podeEnviar && dados?.videos_enabled);
  // "Do seu Instagram" vem com os vídeos; na aba dele, a tela não recebe arquivo (arrastar não envia).
  const comInstagram = Boolean(dados?.enabled && dados.videos_enabled);
  const naAbaDoInstagram = comInstagram && aba === 'instagram';
  // "A produzir" (PC3, parte 2) vem com a biblioteca por código (a função `plano_conteudo`): na aba dela, o envio é pelo
  // botão de cada pedido (arrastar para a tela não envia, para a foto não entrar sem o pedido).
  const comProduzir = Boolean(dados?.enabled && dados.quality_enabled);
  const naAbaProduzir = comProduzir && aba === 'produzir';
  const recebeArquivo = podeEnviar && !naAbaDoInstagram && !naAbaProduzir;

  // Os pedidos de "A produzir" da marca: ao abrir a marca (com a função) e de novo depois de uma recusa que muda a lista.
  const lerPedidos = useCallback(async (m: string) => {
    const vez = ++seqPedidos.current;
    const r = await chamar(() => api.GET('/v1/brand-photos/to-produce', { params: { query: { brand_id: m } } }));
    // Só a leitura mais nova vale (V64): a resposta de uma ligação também conta como a mais nova.
    if (vez !== seqPedidos.current || !montada.current) return;
    setPedidos(r.ok ? { tipo: 'ok', dados: r.data } : { tipo: 'erro', problema: r.problema });
  }, []);
  useEffect(() => {
    if (!marca || !comProduzir) return;
    setPedidos({ tipo: 'carregando' });
    disparar(lerPedidos(marca));
  }, [marca, comProduzir, tentativaPedidos, lerPedidos]);
  /** A lista que a ligação devolveu vale como a leitura mais nova, se ainda é a da marca da tela. */
  const aplicarPedidos = useCallback(
    (r: BrandPhotoRequestsResponse) => {
      if (r.brand_id !== marca) return;
      seqPedidos.current += 1;
      setPedidos({ tipo: 'ok', dados: r });
    },
    [marca],
  );

  // O envio que já sabe o pedido (PC3, parte 2): a foto que entrou e terminou a conferência vai para o pedido, uma vez.
  const ligarDoEnvio = useCallback(
    async (itemId: string, pedido: { id: string; oQue: string }, fotoId: string) => {
      mudarItem(itemId, { pedido: { ...pedido, ligacao: 'ligando' } });
      const r = await chamar(() => api.POST('/v1/brand-photos/to-produce/{id}/photo', { params: { path: { id: pedido.id } }, body: { photo_id: fotoId } }));
      if (!montada.current) return;
      if (r.ok) {
        mudarItem(itemId, { pedido: { ...pedido, ligacao: 'ligada' } });
        aplicarPedidos(r.data);
        setAnuncio(textoDaLigacao('ligada', pedido.oQue));
        return;
      }
      const e = erroDaLigacao(r.problema);
      mudarItem(itemId, { pedido: { ...pedido, ligacao: 'nao_ligou', motivo: e.texto } });
      setAnuncio(textoDaLigacao('nao_ligou', pedido.oQue, e.texto));
      if (e.reler && marcaDoEnvio.current) disparar(lerPedidos(marcaDoEnvio.current));
    },
    [aplicarPedidos, lerPedidos, mudarItem],
  );
  useEffect(() => {
    for (const i of fila) {
      if (i.pedido?.ligacao !== 'esperando' || !i.fotoId || i.conferindo || (i.fase !== 'ok' && i.fase !== 'aviso')) continue;
      disparar(ligarDoEnvio(i.id, { id: i.pedido.id, oQue: i.pedido.oQue }, i.fotoId));
    }
  }, [fila, ligarDoEnvio]);

  // O pedido que o calendário abriu aparece na tela uma vez por chegada (a lista pode ser longa).
  useEffect(() => {
    if (!naAbaProduzir || !destacado || pedidos.tipo !== 'ok' || rolouPara.current === destacado) return;
    const el = document.getElementById(`pedido-${destacado}`);
    if (!el) return;
    rolouPara.current = destacado;
    el.scrollIntoView({ block: 'center' });
  }, [naAbaProduzir, destacado, pedidos]);

  /** "Enviar a foto" de um pedido: o seletor de arquivo dele, que aceita só o que serve ao item (um arquivo). */
  function enviarParaOPedido(p: BrandPhotoRequest) {
    const seletorDele = seletorDoPedido.current;
    if (!seletorDele) return;
    pedidoDoEnvio.current = p;
    seletorDele.accept = aceitaDoPedido(p, podeVideo);
    seletorDele.click();
  }

  const receber = useCallback(
    (lista: File[], pedido: BrandPhotoRequest | null = null) => {
      if (!podeEnviar || !marca || !lista.length) return;
      marcaDoEnvio.current = marca;
      const sobra = Math.max(0, lista.length - POR_VEZ);
      if (sobra) avisar(foraDoLote(sobra));
      const doPedido = pedido ? { pedido: { id: pedido.id, oQue: pedido.what, ligacao: 'esperando' as const } } : {};
      const novos: ItemDoEnvio[] = lista.slice(0, POR_VEZ).map((arquivo) => {
        const id = `e${++seqDoArquivo.current}`;
        // O vídeo, com a função ligada (sem ela, ele cai na conferência da foto: "só JPEG, PNG ou WebP").
        if (podeVideo && ehArquivoDeVideo(arquivo)) {
          const recusaDoVideo = conferirArquivoDeVideo(arquivo);
          if (recusaDoVideo) return { id, nome: arquivo.name, fase: 'recusada', recusa: recusaDoVideo, pct: 0, previa: null, video: true, ...doPedido };
          arquivos.current.set(id, { arquivo, hash: null, deNovo: false });
          return { id, nome: arquivo.name, fase: 'na_fila', pct: 0, previa: URL.createObjectURL(arquivo), video: true, ...doPedido };
        }
        const recusa = conferirArquivo(arquivo);
        if (recusa) return { id, nome: arquivo.name, fase: 'recusada', recusa, pct: 0, previa: null, ...doPedido };
        arquivos.current.set(id, { arquivo, hash: null, deNovo: false });
        return { id, nome: arquivo.name, fase: 'na_fila', pct: 0, previa: URL.createObjectURL(arquivo), ...doPedido };
      });
      mudarFila((l) => {
        for (const i of l) if (terminou(i.fase) && i.previa) URL.revokeObjectURL(i.previa);
        return [...l.filter((i) => !terminou(i.fase)), ...novos];
      });
      andar();
    },
    [andar, avisar, marca, mudarFila, podeEnviar, podeVideo],
  );

  function tentarDeNovo(id: string) {
    const guardado = arquivos.current.get(id);
    if (!guardado) return;
    guardado.deNovo = true;
    focar.current = { tipo: 'fila' };
    mudarItem(id, { fase: 'na_fila', pct: 0, falha: undefined });
    andar();
  }

  function fecharFila() {
    for (const i of filaRef.current) if (i.previa) URL.revokeObjectURL(i.previa);
    mudarFila(() => []);
    focar.current = { tipo: 'titulo' };
  }

  // Arrastar: a tela inteira recebe; fora dela, o arquivo solto não abre no navegador (a pessoa perderia a tela).
  useEffect(() => {
    const segurar = (e: globalThis.DragEvent) => {
      if (![...(e.dataTransfer?.types ?? [])].includes('Files')) return;
      e.preventDefault();
      if (e.dataTransfer && !(e.target instanceof Node && secao.current?.contains(e.target))) e.dataTransfer.dropEffect = 'none';
    };
    document.addEventListener('dragover', segurar);
    document.addEventListener('drop', segurar);
    return () => {
      document.removeEventListener('dragover', segurar);
      document.removeEventListener('drop', segurar);
    };
  }, []);
  const comArquivos = (e: DragEvent) => [...e.dataTransfer.types].includes('Files');

  // As opções da campanha nova (X5, parte 6): na aba do Instagram, uma vez por marca, e de novo depois de um pedido.
  // Sem elas (a função desligada, ou sem a permissão de ver campanhas), a gaveta do post só não mostra o bloco.
  const lerOpcoesDaCampanha = useCallback(async (m: string) => {
    const r = await chamar(() => api.GET('/v1/new-campaigns/options', { params: { query: { brand_id: m } } }));
    if (montada.current && r.ok) setOpcoesDaCampanha({ marca: m, dados: r.data });
  }, []);
  const precisaDasOpcoes = naAbaDoInstagram && marca !== null && opcoesDaCampanha?.marca !== marca;
  useEffect(() => {
    if (precisaDasOpcoes && marca) disparar(lerOpcoesDaCampanha(marca));
  }, [precisaDasOpcoes, marca, lerOpcoesDaCampanha]);
  useEffect(() => {
    setCampanhaDoPost(null);
  }, [marca]);
  const opcoesDaMarca = opcoesDaCampanha && opcoesDaCampanha.marca === marca ? opcoesDaCampanha.dados : null;

  if (!podeVer) {
    return (
      <Estado icone="lock" titulo="Esta tela é de quem cuida da marca">
        O seu nível nesta empresa não mostra as fotos dos produtos. Se precisar, peça ao dono da conta.
      </Estado>
    );
  }

  const fotos = dados?.items ?? [];
  const fotoEditando = editando ? (fotos.find((f) => f.id === editando) ?? null) : null;
  const tem = fotos.length > 0;
  // O vídeo montado (A6 · Z15, parte 4): o botão, os pedidos na fila ou montando (na grade, antes das fotos) e o último
  // que não deu (uma faixa, até a pessoa fechar).
  const podeMontar = Boolean(montagens?.enabled && dados?.can_manage && !naAbaDoInstagram && tem);
  const emCurso = (montagens?.items ?? []).filter((m) => m.status === 'na_fila' || m.status === 'montando');
  const ultimaFalha = montagens?.items[0]?.status === 'nao_deu' && montagens.items[0].id !== falhaVista ? montagens.items[0] : null;
  const iniciais =
    (marcas?.find((m) => m.id === marca)?.name ?? '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]!.toUpperCase())
      .join('') || 'L';
  const nomeDaMarca = marcas?.find((m) => m.id === marca)?.name ?? 'sua marca';
  const lista = grupos(fotos, dados?.products ?? []);
  const filtroValido = filtro === 'todas' || lista.includes(filtro) ? filtro : 'todas';
  // A biblioteca por código (PC3, parte 1): hoje no fuso da loja, com a função ligada; o filtro dos avisos e do descanso.
  const hoje = dados?.quality_enabled ? (dados.today ?? null) : null;
  const naGrade = (f: string, t: TipoNaGrade, s: FiltroDaBiblioteca) => daBiblioteca(doTipo(visiveis(fotos, f), t), hoje ? s : 'todas', hoje ?? '');
  const vistas = naGrade(filtroValido, tipo, situacao);
  const daSituacao = contagensDaBiblioteca(fotos, hoje ?? '');
  const c = contagens(fotos);
  // O filtro por tipo (P37): com a função de vídeo ligada, ou com vídeo na lista (a função desligada depois).
  const comVideos = Boolean(dados?.videos_enabled) || fotos.some(ehVideo);
  const info = podeVideo ? INFO_COM_VIDEO : INFO_DO_ENVIO;
  const textoDoBotao = podeVideo ? 'Enviar fotos e vídeos' : 'Enviar fotos';
  const fotoAberta = aberta ? (fotos.find((f) => f.id === aberta) ?? null) : null;

  function abrir(id: string) {
    const f = fotos.find((x) => x.id === id);
    if (!f) return;
    // Os endereços valem 5 minutos: perto do fim, a lista é lida de novo (a gaveta passa a mostrar os novos).
    if (enderecosVencendo(f.urls_expire_at, new Date())) disparar(reler());
    setAberta(id);
  }

  let corpo;
  if (erroMarcas || carga.tipo === 'erro') {
    const problema = erroMarcas ?? (carga.tipo === 'erro' ? carga.problema : null);
    corpo = (
      <Faixa
        tipo="perigo"
        icone={<Icone nome="alert-circle" />}
        titulo="Não deu para carregar as fotos"
        texto={`${problema ? mensagemDe(problema) : 'Tente de novo em instantes.'} As fotos continuam guardadas.`}
        acao={
          <button
            className="btn btn--sm"
            type="button"
            onClick={() => {
              focar.current = { tipo: 'titulo' };
              if (erroMarcas) disparar(carregarMarcas());
              else setTentativa((t) => t + 1);
            }}
          >
            <Icone nome="refresh" pequeno />
            Tentar de novo
          </button>
        }
      />
    );
  } else if (marcas && !marcas.length) {
    corpo = (
      <div className="card">
        <Estado icone="info" titulo="Nenhuma marca ativa nesta empresa">
          As fotos são por marca: quando a empresa tiver uma marca ativa, elas aparecem aqui.
        </Estado>
      </div>
    );
  } else if (!dados) {
    corpo = (
      <div aria-busy="true">
        <p className="sr-only">Carregando as fotos</p>
        <div className="ft-esq" aria-hidden="true">
          {Array.from({ length: 8 }, (_, i) => (
            <span className="esqueleto" key={i} />
          ))}
        </div>
      </div>
    );
  } else if (!dados.enabled) {
    corpo = (
      <div className="card">
        <Estado icone="camera" titulo="As fotos ainda não estão ligadas para esta empresa">
          Quem liga é a Liame, a pedido do dono. Com a função desligada, nenhuma foto é enviada nem guardada.
        </Estado>
      </div>
    );
  } else {
    // As abas (P37 e P48): "Enviados por vocês", "Do seu Instagram" (com a função `videos`) e "A produzir" (com a biblioteca
    // por código, PC3 parte 2), com quantos pedidos abertos. Sem nenhuma das duas funções, a tela não tem abas.
    const nPedidos = pedidos.tipo === 'ok' ? pedidos.dados.items.length : null;
    const rotulos: Array<[AbaDasFotos, string]> = [
      ...ROTULOS_DAS_ABAS.filter(([a]) => a === 'enviados' || comInstagram),
      ...(comProduzir ? [['produzir', rotuloDaAba(nPedidos)] as [AbaDasFotos, string]] : []),
    ];
    const abaVista: AbaDasFotos = naAbaDoInstagram ? 'instagram' : naAbaProduzir ? 'produzir' : 'enviados';
    const abas =
      comInstagram || comProduzir ? (
        <div className="seg ig-abas" role="group" aria-label="De onde">
          {rotulos.map(([a, rotulo]) => (
            <button
              key={a}
              type="button"
              data-ig-aba={a}
              aria-pressed={abaVista === a}
              onClick={() => {
                setAba(a);
                setAberta(null);
                setPublicacao(null);
                setAnuncio(rotulo);
              }}
            >
              {rotulo}
            </button>
          ))}
        </div>
      ) : null;
    corpo = naAbaDoInstagram && marca ? (
      <>
        {abas}
        <AbaDoInstagram key={marca} marca={marca} agora={agora} aberta={publicacao?.id ?? null} aoAbrir={setPublicacao} aoAnunciar={setAnuncio} />
      </>
    ) : naAbaProduzir ? (
      <>
        {abas}
        <AbaAProduzir
          carga={pedidos}
          agora={agora}
          destacado={destacado}
          escolhendo={escolhendo?.id ?? null}
          tituloRef={tituloDosPedidos}
          aoTentar={() => setTentativaPedidos((t) => t + 1)}
          aoEnviar={enviarParaOPedido}
          aoEscolher={setEscolhendo}
        />
      </>
    ) : (
      <>
        {abas}
        {!dados.can_manage && (
          <Faixa icone={<Icone nome="lock" />} titulo="Você vê as fotos, mas só o Dono, o Administrador e o Gestor enviam e apagam" texto="Se faltar a foto de um produto, peça a um deles." />
        )}
        <FilaDoEnvio itens={fila} tituloRef={tituloDaFila} aoTentarDeNovo={tentarDeNovo} aoFechar={fecharFila} subtitulo={hoje ? SUBTITULO_DO_ENVIO : null} />
        {ultimaFalha && (
          <Faixa
            tipo="perigo"
            icone={<Icone nome="alert-circle" />}
            titulo={`Não deu para montar o vídeo “${ultimaFalha.title}”`}
            // O motivo do servidor às vezes já diz que não conta no limite: a frase não se repete.
            texto={/limite do dia/i.test(ultimaFalha.error ?? '') ? ultimaFalha.error : `${ultimaFalha.error ?? 'Peça de novo.'} Este não conta no limite do dia.`}
            acao={
              <button className="btn btn--sm" type="button" onClick={() => setFalhaVista(ultimaFalha.id)}>
                Fechar o aviso
              </button>
            }
          />
        )}
        {!tem ? (
          <div className="ft-vazio">
            <span className="ft-vazio-ic" aria-hidden="true">
              <Icone nome="image" />
            </span>
            <h2>Nenhuma foto ainda</h2>
            {dados.can_manage ? (
              <>
                <p>Envie as fotos de verdade dos seus produtos. Dá para arrastar para cá.</p>
                <p className="ft-info">{info}</p>
                <button className="btn btn--primary" type="button" data-ft-enviar="vazio" onClick={() => seletor.current?.click()}>
                  <Icone nome="upload" />
                  {textoDoBotao}
                </button>
              </>
            ) : (
              <p>Quando alguém da equipe enviar as fotos dos produtos, elas aparecem aqui.</p>
            )}
          </div>
        ) : (
          <>
            {comVideos && (
              <div className="seg ft-tipo" role="group" aria-label="Mostrar">
                {rotulosDoTipo(fotos).map(([t, rotulo]) => (
                  <button
                    key={t}
                    type="button"
                    data-ft-tipo={t}
                    aria-pressed={tipo === t}
                    // Sem nenhum do tipo, o botão não tem o que mostrar.
                    disabled={t !== 'tudo' && doTipo(fotos, t).length === 0}
                    onClick={() => {
                      setTipo(t);
                      setAnuncio(quantosNaGrade(naGrade(filtroValido, t, situacao)));
                    }}
                  >
                    {rotulo}
                  </button>
                ))}
              </div>
            )}
            {lista.length > 1 && (
              <div className="filtros" role="group" aria-label="Filtrar por produto">
                {[['todas', 'Todas'] as const, ...lista.map((g) => [g, nomeDoProduto(g || null)] as const)].map(([v, rotulo]) => (
                  <button
                    key={v || 'sem-produto'}
                    className="chip"
                    type="button"
                    aria-pressed={filtroValido === v}
                    onClick={() => {
                      setFiltro(v);
                      setAnuncio(quantosNaGrade(naGrade(v, tipo, situacao)));
                    }}
                  >
                    {rotulo} <span className="num">{c.get(v) ?? 0}</span>
                  </button>
                ))}
              </div>
            )}
            {/* Os avisos e o descanso (PC3, parte 1; P48, estado 19), com a biblioteca por código ligada. */}
            {hoje && (
              <div className="filtros ft-situacao" role="group" aria-label="Filtrar pelos avisos e pelo descanso">
                {ROTULOS_DO_FILTRO.map(([v, rotulo]) => (
                  <button
                    key={v}
                    className="chip"
                    type="button"
                    data-ft-situacao={v}
                    aria-pressed={situacao === v}
                    onClick={() => {
                      setSituacao(v);
                      setAnuncio(quantosNaGrade(naGrade(filtroValido, tipo, v)));
                    }}
                  >
                    {rotulo} <span className="num">{daSituacao[v]}</span>
                  </button>
                ))}
              </div>
            )}
            <h2 className="sr-only" id="ft-grade-t">
              {quantosNaGrade(vistas)}
            </h2>
            <ul className="ft-grade" aria-labelledby="ft-grade-t" ref={grade}>
              {/* Os vídeos sendo montados, antes das fotos (com o filtro de produto em "Todas" e o de tipo sem "Fotos"). */}
              {filtroValido === 'todas' &&
                tipo !== 'fotos' &&
                (!hoje || situacao === 'todas') &&
                emCurso.map((m) => (
                  <CartaoDaMontagem key={`vm-${m.id}`} montagem={m} capa={fotos.find((f) => f.id === m.media_ids[0]) ?? null} aoAbrir={() => setMontar({ pedido: m })} />
                ))}
              {vistas.map((f) => (
                <CartaoFoto key={f.id} foto={f} agora={agora} aberta={aberta === f.id} aoAbrir={() => abrir(f.id)} aoFalhar={relerPorEndereco} hoje={hoje} />
              ))}
            </ul>
            {/* Os filtros juntos podem não deixar nenhuma (P48: "Nenhuma foto com estes filtros"). */}
            {!vistas.length && !(filtroValido === 'todas' && tipo !== 'fotos' && (!hoje || situacao === 'todas') && emCurso.length) && (
              <Estado
                icone="search"
                titulo="Nenhuma foto com estes filtros"
                compacto
                acao={
                  <button
                    className="btn btn--sm"
                    type="button"
                    data-ft-limpar-filtros
                    onClick={() => {
                      // O botão some com a grade de volta: o foco vai ao título da tela (V82).
                      focar.current = { tipo: 'titulo' };
                      setFiltro('todas');
                      setTipo('tudo');
                      setSituacao('todas');
                      setAnuncio(quantosNaGrade(fotos));
                    }}
                  >
                    Limpar os filtros
                  </button>
                }
              >
                Tire um filtro para ver mais fotos.
              </Estado>
            )}
          </>
        )}
      </>
    );
  }

  return (
    <>
      <section
        ref={secao}
        className="ft-tela"
        aria-labelledby="h-fotos"
        onDragEnter={(e) => {
          if (!comArquivos(e)) return;
          e.preventDefault();
          if (recebeArquivo) setArrastando(true);
        }}
        onDragOver={(e) => {
          if (!comArquivos(e)) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = recebeArquivo ? 'copy' : 'none';
        }}
        onDragLeave={(e) => {
          if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)) setArrastando(false);
        }}
        onDrop={(e) => {
          if (!comArquivos(e)) return;
          e.preventDefault();
          setArrastando(false);
          if (recebeArquivo) receber([...e.dataTransfer.files]);
        }}
      >
        <div className="view-cab anima" style={{ ['--i' as string]: 0 }}>
          <div>
            <h1 id="h-fotos" ref={titulo} tabIndex={-1}>
              Fotos
            </h1>
            <p>
              {comInstagram
                ? `As fotos e os vídeos de verdade dos produtos da ${nomeDaMarca}, como são, e o que a loja já publicou no Instagram. Os posts usam só estes.`
                : dados?.videos_enabled
                  ? `As fotos e os vídeos de verdade dos produtos da ${nomeDaMarca}, como são. Os posts usam só estes.`
                  : `As fotos de verdade dos produtos da ${nomeDaMarca}, como são. Os posts usam só estas fotos.${graphPronto ? ' A foto editada entra como uma nova, marcada, e a original nunca muda.' : ''}`}
            </p>
            {recebeArquivo && tem && <p className="ft-info">{info}</p>}
          </div>
          <div className="cab-acoes">
            {marcas && marcas.length > 1 && (
              <label className="res-campo">
                <span>Marca</span>
                <select className="input" value={marca ?? ''} onChange={(e) => setMarca(e.target.value)} disabled={enviando}>
                  {marcas.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {podeMontar && (
              <button
                className="btn"
                type="button"
                data-vm-montar
                aria-haspopup="dialog"
                aria-expanded={Boolean(montar)}
                onClick={() => {
                  setMontar({ pedido: null });
                  // Lê de novo ao abrir: as cores da marca da prévia (e o limite do dia) como estão agora.
                  disparar(lerMontagens());
                }}
              >
                <Icone nome="video" />
                Montar um vídeo
              </button>
            )}
            {recebeArquivo && tem && (
              <button className="btn btn--primary" type="button" data-ft-enviar="cab" onClick={() => seletor.current?.click()}>
                <Icone nome="upload" />
                {textoDoBotao}
              </button>
            )}
          </div>
        </div>
        <input
          ref={seletor}
          type="file"
          accept={aceita(podeVideo)}
          multiple
          hidden
          onChange={(e) => {
            const escolhidos = [...(e.currentTarget.files ?? [])];
            e.currentTarget.value = '';
            receber(escolhidos);
          }}
        />
        {/* O envio de um pedido de "A produzir" (PC3, parte 2): um arquivo, com o pedido junto; a lista do envio aparece em
            "Enviados por vocês", como no P48, e a foto vai para o pedido quando entra e termina a conferência. */}
        <input
          ref={seletorDoPedido}
          type="file"
          hidden
          data-ft-seletor-pedido
          onChange={(e) => {
            const escolhido = e.currentTarget.files?.[0];
            e.currentTarget.value = '';
            const p = pedidoDoEnvio.current;
            if (!escolhido || !p) return;
            setAba('enviados');
            focar.current = { tipo: 'fila' };
            receber([escolhido], p);
          }}
        />
        {corpo}
        {arrastando && (
          <div className="ft-arraste" aria-hidden="true">
            <span className="ft-arraste-ic">
              <Icone nome="upload" />
            </span>
            <b>Solte as fotos para enviar</b>
            <span>JPEG, PNG ou WebP, até 10 MB.</span>
          </div>
        )}
        <p className="sr-only" role="status" aria-live="polite">
          {anuncio}
        </p>
      </section>
      {/* Os diálogos ficam fora da seção (arrastar arquivo sobre eles não envia) e com chaves de tipos diferentes: a
          gaveta e a confirmação são da mesma foto, e a mesma chave nas duas fazia o React trocar uma pela outra (ERR-154). */}
      {dados && fotoAberta && (
        <GavetaFoto
          key={`gaveta-${fotoAberta.id}`}
          foto={fotoAberta}
          momentos={momentosDoVideo(fotoAberta, montagens?.items ?? [], fotos)}
          produtos={dados.products}
          podeMudar={dados.can_manage}
          apagando={apagar === fotoAberta.id}
          agora={agora}
          reserva={titulo}
          aoSalvar={(nova, mudou) => {
            if (mudou) setCarga((cg) => (cg.tipo === 'ok' ? { ...cg, dados: { ...cg.dados, items: cg.dados.items.map((f) => (f.id === nova.id ? nova : f)) } } : cg));
            avisar(mudou ? (ehVideo(nova) ? 'Vídeo salvo.' : 'Foto salva.') : 'Nada mudou.');
          }}
          aoPedirApagar={() => setApagar(fotoAberta.id)}
          aoMudarLa={(p) => {
            setAberta(null);
            avisar(p.code === 'funcao-desligada' ? 'As fotos não estão mais ligadas para esta empresa.' : 'Esta foto não está mais aqui.', { tipo: 'perigo' });
            focar.current = { tipo: 'titulo' };
            disparar(reler());
          }}
          aoProdutosMudarem={() => disparar(reler())}
          aoFalharImagem={relerPorEndereco}
          aoFechar={() => setAberta((a) => (a === fotoAberta.id ? null : a))}
          aoEditar={
            graphPronto && !ehVideo(fotoAberta) && !fotoAberta.edited
              ? () => {
                  setEditando(fotoAberta.id);
                  setAberta(null);
                }
              : null
          }
          biblioteca={
            hoje
              ? {
                  hoje,
                  nomeDa: (id) => nomeDaFoto(fotos.find((f) => f.id === id)),
                  aoVerOutra: (id) => {
                    if (fotos.some((f) => f.id === id)) abrir(id);
                    else avisar('A outra foto não está na lista de agora.', { tipo: 'perigo' });
                  },
                  aoCorrigido: (nova, aviso, outrasMudaram) => {
                    setCarga((cg) => (cg.tipo === 'ok' ? { ...cg, dados: { ...cg.dados, items: cg.dados.items.map((f) => (f.id === nova.id ? nova : f)) } } : cg));
                    if (outrasMudaram) disparar(reler());
                    if (aviso) avisar(aviso);
                  },
                }
              : null
          }
          aoMontarComEste={
            // Os trechos do vídeo (PC3, parte 4; P48): a gaveta "Montar um vídeo" nos Melhores momentos, com este vídeo, para
            // quem monta, com a função ligada e o vídeo que o modelo aceita (o da loja, com 3 s ou mais).
            podeMontar && montagens?.moments_enabled && videosAceitos([fotoAberta]).length > 0 && !curtoDemais(fotoAberta)
              ? () => {
                  setAberta(null);
                  setMontar({ pedido: null, video: fotoAberta.id });
                  disparar(lerMontagens());
                }
              : null
          }
        />
      )}
      {dados && fotoEditando && (
        <GavetaEditarFoto
          key={`editar-${fotoEditando.id}`}
          foto={fotoEditando}
          quota={graph?.quota ?? null}
          reserva={titulo}
          aoMudarFranquia={(quota) => setGraph((g) => (g ? { ...g, quota } : g))}
          aoGuardar={(nova) => {
            setCarga((c) => (c.tipo === 'ok' && c.dados.brand_id === nova.brand_id ? { ...c, dados: { ...c.dados, items: [nova, ...c.dados.items] } } : c));
            avisar('Foto editada guardada. A original continua em Fotos.');
          }}
          aoFechar={() => setEditando(null)}
        />
      )}
      {montar && marca && montagens && (
        <GavetaMontarVideo
          key={`vm-${montar.pedido?.id ?? (montar.video ? `com-${montar.video}` : 'novo')}`}
          brandId={marca}
          iniciais={iniciais}
          fotos={fotos}
          temLogo={montagens.has_logo}
          momentos={montagens.moments_enabled}
          cores={montagens.colors}
          hoje={montagens.today}
          pedido={montar.pedido}
          inicio={montar.video && montagens.moments_enabled ? { modelo: 'momentos', midias: [montar.video] } : null}
          reserva={titulo}
          aoPedir={(m) => {
            // O pedido novo entra na lista na hora (a fila começa a ser acompanhada); o que andou, atualiza.
            setMontagens((l) => (l ? { ...l, today: l.items.some((x) => x.id === m.id) ? l.today : { ...l.today, used: l.today.used + 1 }, items: [m, ...l.items.filter((x) => x.id !== m.id)] } : l));
            if (m.status === 'pronto') disparar(reler());
          }}
          aoVerVideo={(id) => {
            setMontar(null);
            disparar(reler().then(() => setAberta(id)));
          }}
          aoFechar={() => setMontar(null)}
        />
      )}
      {naAbaDoInstagram && publicacao && (
        <GavetaDoInstagram
          key={`ig-${publicacao.id}`}
          publicacao={publicacao}
          agora={agora}
          reserva={titulo}
          campanha={
            opcoesDaMarca?.enabled
              ? {
                  atual: opcoesDaMarca.by_reels.find((x) => x.instagram_media_id === publicacao.id) ?? null,
                  podePedir: pode('campanhas.operar'),
                  aoUsar: () => setCampanhaDoPost(publicacao),
                }
              : null
          }
          aoFechar={() => setPublicacao((p) => (p?.id === publicacao.id ? null : p))}
        />
      )}
      {/* Por cima da gaveta do Instagram: fechar volta para ela. */}
      {naAbaDoInstagram && campanhaDoPost && marca && opcoesDaMarca && (
        <GavetaCampanhaNova
          key={`cn-${campanhaDoPost.id}`}
          brandId={marca}
          origem={{ tipo: 'instagram', post: campanhaDoPost }}
          opcoes={opcoesDaMarca}
          hoje={new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(agora)}
          reserva={titulo}
          aoFechar={() => setCampanhaDoPost(null)}
          aoCriado={() => disparar(lerOpcoesDaCampanha(marca))}
        />
      )}
      {naAbaProduzir && escolhendo && dados && (
        <GavetaEscolherParaOPedido
          key={`pedido-${escolhendo.id}`}
          pedido={escolhendo}
          fotos={dados.items}
          reserva={tituloDosPedidos}
          aoLigou={(r) => {
            // O pedido some da lista: o foco vai ao título da aba (V82), e o aviso diz o que mudou.
            ligouPelaGaveta.current = true;
            focar.current = { tipo: 'produzir' };
            aplicarPedidos(r);
            avisar(`${escolhendo.media === 'video' ? 'Vídeo ligado' : 'Foto ligada'} ao pedido. O item do plano voltou a ter mídia.`);
          }}
          aoReler={() => {
            if (marca) disparar(lerPedidos(marca));
          }}
          aoFechar={() => {
            const feito = ligouPelaGaveta.current;
            ligouPelaGaveta.current = false;
            setEscolhendo(null);
            return feito;
          }}
        />
      )}
      {apagar && (
        <DialogoApagarFoto
          key={`apagar-${apagar}`}
          id={apagar}
          video={fotos.some((f) => f.id === apagar && ehVideo(f))}
          aoApagar={(jaTinhaSaido) => {
            const indice = vistas.findIndex((f) => f.id === apagar);
            const eraVideo = fotos.some((f) => f.id === apagar && ehVideo(f));
            setCarga((cg) => (cg.tipo === 'ok' ? { ...cg, dados: { ...cg.dados, items: cg.dados.items.filter((f) => f.id !== apagar) } } : cg));
            setApagar(null);
            setAberta(null);
            focar.current = { tipo: 'foto', indice: Math.max(indice, 0) };
            if (eraVideo) avisar(jaTinhaSaido ? 'Este vídeo já não estava mais aqui.' : 'Vídeo apagado.');
            else avisar(jaTinhaSaido ? 'Esta foto já não estava mais aqui.' : 'Foto apagada.');
          }}
          aoFechar={() => setApagar(null)}
        />
      )}
    </>
  );
}
