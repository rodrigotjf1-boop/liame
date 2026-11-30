'use client';

import type { InstagramMedia, InstagramMediaResponse } from '@liame/contracts';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Estado } from '@/components/ui/estado';
import { Faixa } from '@/components/ui/faixa';
import { Icone } from '@/components/ui/icone';
import { api, chamar, mensagemDe, type Problema } from '@/lib/api';
import { disparar } from '@/lib/disparar';
import { useSessao } from '@/lib/sessao';
import {
  comMusicaDoInstagram,
  doTipoNoInstagram,
  ehReels,
  estadoDaAba,
  nomeDaPublicacao,
  notaDaLeitura,
  numeroCurto,
  quantasNoInstagram,
  ROTULOS_DO_TIPO_NO_INSTAGRAM,
  rotuloDoCartaoDoInstagram,
  type TipoNoInstagram,
} from './do-seu-instagram';
import { acaoDoPost, anuncioDoPedido, faixaDeTrazendo, NOTA_DE_TRAZER, notaDasContas, podeTrazer, rotuloDeTrazerTodos, rotuloDoTrazer, textoDaRecusa, trazerLigado } from './trazer-textos';

// "Do seu Instagram" (A6 · Z10, parte 5b; mockups/prototipo-video-fotos.html, P37 parte A, aprovado em 04/11/2026;
// D-A6-71 e D-A6-83): a aba da tela Fotos com o que a loja já publicou no Instagram, a que mais rendeu primeiro, com
// os números, e a gaveta de cada publicação. Lê `GET /v1/brand-photos/instagram`, que só devolve o que a rotina do
// worker leu (uma vez por dia). Só a resposta da leitura mais nova vale (a marca trocada no meio, V64).
// Trazer para Fotos (PC3, parte 3; P48, estado `fotos-instagram`; D-PC-38): para quem pode enviar, "Trazer para Fotos" em
// cada post e "Trazer todos os que dá (N)" no alto; o worker traz em segundo plano, e a aba olha a fila de tempos em
// tempos enquanto ela anda (com prazo: depois, a faixa diz que continua sozinha). Quem só vê não vê os botões.

type Carga = { tipo: 'carregando' } | { tipo: 'ok'; dados: InstagramMediaResponse } | { tipo: 'erro'; problema: Problema };

type Props = {
  marca: string;
  agora: Date;
  /** A publicação com a gaveta aberta. A gaveta fica com a tela, fora da seção, como as outras (`fotos-tela.tsx`). */
  aberta: string | null;
  aoAbrir: (p: InstagramMedia) => void;
  aoAnunciar: (texto: string) => void;
};

/** De quanto em quanto tempo a aba olha a fila (a rotina do worker olha a dela a cada 10 segundos). */
export const ESPERA_DA_FILA_MS = 8_000;
/**
 * Por quanto tempo a aba olha a fila depois de pedir (ou de abrir com a fila andando). A rotina tenta de novo a falha
 * passageira em 5 minutos ou mais: depois do prazo, a faixa diz que continua sozinha, e a pessoa volta para ver.
 */
export const PRAZO_DA_FILA_MS = 3 * 60_000;

type Trazer = {
  /** A ação do post, ou nula (sem a função, ou quem só vê no post que dá para trazer). */
  acao: ReturnType<typeof acaoDoPost>;
  fazendo: boolean;
  travado: boolean;
  aoTrazer: () => void;
};

export function CartaoDoInstagram({
  p,
  posicao,
  agora,
  aberta,
  aoAbrir,
  trazer = null,
}: {
  p: InstagramMedia;
  posicao: number;
  agora: Date;
  aberta: boolean;
  aoAbrir: () => void;
  trazer?: Trazer | null;
}) {
  const [semImagem, setSemImagem] = useState(!p.thumbnail_url);
  const reels = ehReels(p);
  const acao = trazer?.acao ?? null;
  return (
    <li className={acao ? 'ig-item' : undefined}>
      <button className="ft-card" type="button" data-ig-publicacao={p.id} aria-haspopup="dialog" aria-expanded={aberta} aria-label={rotuloDoCartaoDoInstagram(p, posicao, agora)} onClick={aoAbrir}>
        <span className="ft-img ft-midia">
          {semImagem ? (
            <span className="ig-sem-imagem" aria-hidden="true">
              <Icone nome="image" />
            </span>
          ) : (
            // A miniatura no endereço da Meta (vale alguns dias): sem ela, o lugar vazio; a leitura de amanhã traz outra.
            <img src={p.thumbnail_url!} alt="" decoding="async" loading="lazy" referrerPolicy="no-referrer" onError={() => setSemImagem(true)} />
          )}
          <span className="ig-posicao" aria-hidden="true">
            {posicao}º
          </span>
          {reels && !semImagem && (
            <span className="ft-play" aria-hidden="true">
              <Icone nome="play" />
            </span>
          )}
        </span>
        <span className="ft-leg">
          <b>{nomeDaPublicacao(p, agora)}</b>
          {p.caption && <span className="ig-legenda-curta">{p.caption}</span>}
          {comMusicaDoInstagram(p) && (
            <span className="ft-av">
              <Icone nome="alert" pequeno />
              com música do Instagram
            </span>
          )}
          <span className="ig-numeros" aria-hidden="true">
            <span>
              <Icone nome="eye" pequeno />
              {numeroCurto(p.metrics.views)}
            </span>
            <span>
              <Icone nome="heart" pequeno />
              {numeroCurto(p.metrics.likes)}
            </span>
            <span>
              <Icone nome="message" pequeno />
              {numeroCurto(p.metrics.comments)}
            </span>
            <span>
              <Icone nome="bookmark" pequeno />
              {numeroCurto(p.metrics.saved)}
            </span>
          </span>
        </span>
      </button>
      {trazer && acao && (
        <div className="ig-trazer" data-ig-trazer={p.bring?.status}>
          {acao.tipo === 'botao' ? (
            <button
              className="btn btn--sm"
              type="button"
              data-ig-trazer-um={p.id}
              aria-label={rotuloDoTrazer(acao.rotulo, nomeDaPublicacao(p, agora))}
              disabled={trazer.travado}
              aria-busy={trazer.fazendo || undefined}
              onClick={trazer.aoTrazer}
            >
              <Icone nome="image" pequeno />
              {trazer.fazendo ? 'Pedindo…' : acao.rotulo}
            </button>
          ) : (
            <span className={`st st--${acao.tom}`}>
              {acao.tom === 'concluido' && <Icone nome="check" pequeno />}
              {acao.rotulo}
            </span>
          )}
          {acao.nota && <span className="ig-trazer-nota">{acao.nota}</span>}
        </div>
      )}
    </li>
  );
}

export function AbaDoInstagram({ marca, agora, aberta, aoAbrir, aoAnunciar }: Props) {
  const { pode } = useSessao();
  const podeVerContas = pode('contas.ver');
  const [carga, setCarga] = useState<Carga>({ tipo: 'carregando' });
  const [tentativa, setTentativa] = useState(0);
  const [tipo, setTipo] = useState<TipoNoInstagram>('tudo');
  // Trazer para Fotos: o pedido em andamento (o id do post, ou "todos"), a recusa e quando a aba começou a olhar a fila.
  const [fazendo, setFazendo] = useState<string | null>(null);
  const [recusa, setRecusa] = useState<{ texto: string; deNovo: (() => void) | null } | null>(null);
  const [olhandoDesde, setOlhandoDesde] = useState<number | null>(null);
  const [parouDeOlhar, setParouDeOlhar] = useState(false);
  const [tique, setTique] = useState(0);
  // O foco depois de pedir: o título da fila e, sem ele, o cartão do post (o botão que some vira o selo; V82).
  const [focar, setFocar] = useState<{ fila: boolean; post: string | null } | null>(null);
  const seq = useRef(0);
  const tituloDaFila = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const minha = ++seq.current;
    setCarga({ tipo: 'carregando' });
    disparar(
      chamar(() => api.GET('/v1/brand-photos/instagram', { params: { query: { brand_id: marca } } })).then((r) => {
        if (minha !== seq.current) return;
        setCarga(r.ok ? { tipo: 'ok', dados: r.data } : { tipo: 'erro', problema: r.problema });
        // A aba aberta com a fila andando olha a fila (o mesmo prazo de depois de pedir).
        if (r.ok && r.data.bring?.in_queue) setOlhandoDesde(Date.now());
      }),
    );
  }, [marca, tentativa]);

  /** Lê a aba de novo sem o esqueleto (a fila andando, a recusa que mudou a situação). A leitura que falha tenta na volta seguinte. */
  const reler = useCallback(async () => {
    const minha = ++seq.current;
    const r = await chamar(() => api.GET('/v1/brand-photos/instagram', { params: { query: { brand_id: marca } } }));
    if (minha !== seq.current) return;
    if (r.ok) setCarga({ tipo: 'ok', dados: r.data });
    else setTique((n) => n + 1);
  }, [marca]);

  const naFila = carga.tipo === 'ok' ? (carga.dados.bring?.in_queue ?? 0) : 0;
  // A fila andando: olha de tempos em tempos, até ela acabar ou o prazo passar; a aba escondida não lê e espera a volta.
  useEffect(() => {
    if (!naFila || olhandoDesde === null) return;
    if (Date.now() - olhandoDesde > PRAZO_DA_FILA_MS) {
      setParouDeOlhar(true);
      return;
    }
    const t = setTimeout(() => {
      if (document.visibilityState === 'hidden') setTique((n) => n + 1);
      else disparar(reler());
    }, ESPERA_DA_FILA_MS);
    return () => clearTimeout(t);
  }, [naFila, olhandoDesde, carga, tique, reler]);

  // O foco depois de pedir, num efeito depois do desenho (V82, V83): o título da fila; sem ele, o cartão do post.
  useEffect(() => {
    if (!focar) return;
    const cartao = focar.post ? document.querySelector<HTMLElement>(`[data-ig-publicacao="${CSS.escape(focar.post)}"]`) : null;
    const alvo = (focar.fila ? tituloDaFila.current : null) ?? cartao;
    alvo?.focus();
    setFocar(null);
  }, [focar]);

  const pedir = useCallback(
    async (post: InstagramMedia | null) => {
      setFazendo(post?.id ?? 'todos');
      setRecusa(null);
      const r = post
        ? await chamar(() => api.POST('/v1/brand-photos/instagram/{mediaId}/import', { params: { path: { mediaId: post.id } }, body: { brand_id: marca } }))
        : await chamar(() => api.POST('/v1/brand-photos/instagram/import-all', { body: { brand_id: marca } }));
      setFazendo(null);
      if (r.ok) {
        ++seq.current;
        setCarga({ tipo: 'ok', dados: r.data });
        setOlhandoDesde(Date.now());
        setParouDeOlhar(false);
        aoAnunciar(anuncioDoPedido(!post, r.data.bring?.in_queue ?? 0));
        setFocar({ fila: Boolean(r.data.bring?.in_queue), post: post?.id ?? null });
        return;
      }
      // V59: a recusa que é a situação de agora (já está, não dá, a função ou a conta) atualiza a lista; a passageira
      // ganha "Tentar de novo".
      const t = textoDaRecusa(r.problema.code, mensagemDe(r.problema));
      setRecusa({ texto: t.texto, deNovo: t.reler ? null : () => disparar(pedir(post)) });
      if (t.reler) disparar(reler());
    },
    [marca, aoAnunciar, reler],
  );

  if (carga.tipo === 'carregando') {
    return (
      <div aria-busy="true">
        <p className="sr-only">Carregando o que a loja publicou no Instagram</p>
        <div className="ft-esq" aria-hidden="true">
          {Array.from({ length: 8 }, (_, i) => (
            <span className="esqueleto" key={i} />
          ))}
        </div>
      </div>
    );
  }

  const deNovo = (
    <button className="btn btn--sm" type="button" onClick={() => setTentativa((t) => t + 1)}>
      <Icone nome="refresh" pequeno />
      Ver de novo
    </button>
  );
  const contas = podeVerContas ? (
    <Link className="btn btn--sm" href="/contas">
      <Icone nome="plug" pequeno />
      Abrir Contas conectadas
    </Link>
  ) : null;

  if (carga.tipo === 'erro') {
    return (
      <Faixa
        tipo="perigo"
        icone={<Icone nome="alert-circle" />}
        titulo="Não deu para carregar o que a loja publicou no Instagram"
        texto={`${mensagemDe(carga.problema)} Tente de novo em instantes.`}
        acao={
          <button className="btn btn--sm" type="button" onClick={() => setTentativa((t) => t + 1)}>
            <Icone nome="refresh" pequeno />
            Tentar de novo
          </button>
        }
      />
    );
  }

  const dados = carga.dados;
  const estado = estadoDaAba(dados);
  const itens = dados.items;
  const vistas = doTipoNoInstagram(itens, tipo);
  const comTrazer = trazerLigado(dados);
  const quemTraz = podeTrazer(dados);
  const bring = dados.bring;
  const trazendo = bring ? faixaDeTrazendo(bring, parouDeOlhar) : null;
  const nota = comTrazer ? notaDasContas(itens) : [];

  // Sem lista: o estado da situação ocupa a aba (a faixa, quando a situação é um aviso sobre o que já foi lido).
  if (estado && (!estado.faixa || itens.length === 0)) {
    const acao = estado.contas ? contas : estado.deNovo ? deNovo : null;
    return (
      <div className="card" data-ig-situacao={dados.situation}>
        <Estado icone={estado.contas ? 'plug' : estado.faixa === 'perigo' ? 'alert-circle' : 'camera'} titulo={estado.titulo} perigo={estado.faixa === 'perigo'} acao={acao ?? undefined}>
          {estado.texto}
        </Estado>
      </div>
    );
  }

  return (
    <div data-ig-situacao={dados.situation}>
      {estado?.faixa && <Faixa tipo={estado.faixa} icone={<Icone nome="alert" />} titulo={estado.titulo} texto={estado.texto} acao={estado.contas ? (contas ?? undefined) : undefined} />}
      {recusa && (
        <Faixa
          tipo="perigo"
          icone={<Icone nome="alert-circle" />}
          titulo="Não deu para trazer para Fotos"
          texto={recusa.texto}
          acao={
            recusa.deNovo ? (
              <button className="btn btn--sm" type="button" onClick={recusa.deNovo}>
                <Icone nome="refresh" pequeno />
                Tentar de novo
              </button>
            ) : undefined
          }
        />
      )}
      {trazendo && (
        <div className="faixa faixa--acao ig-trazendo" role="status" data-ig-trazendo={bring?.in_queue}>
          <div className="faixa-ic" aria-hidden="true">
            <Icone nome="image" />
          </div>
          <div className="faixa-txt">
            <h2 className="ig-trazendo-t" ref={tituloDaFila} tabIndex={-1}>
              {trazendo.titulo}
            </h2>
            <span>{trazendo.texto}</span>
          </div>
        </div>
      )}
      <p className="ig-nota">
        <Icone nome="info" pequeno />
        <span>
          {notaDaLeitura(dados, agora)}
          {comTrazer ? ` ${NOTA_DE_TRAZER}` : ''}
        </span>
      </p>
      {comTrazer && (nota.length > 0 || (quemTraz && (bring?.available ?? 0) > 0 && !trazendo)) && (
        <div className="ig-trazer-cab">
          {nota.length > 0 && (
            <p className="ig-nota ig-contas" data-ig-contas="">
              <Icone nome="info" pequeno />
              <span>
                {nota.map((n, i) => (
                  <span key={n.destaque}>
                    {i > 0 ? ' ' : ''}
                    <b>{n.destaque}</b> {n.texto}
                  </span>
                ))}
              </span>
            </p>
          )}
          {quemTraz && (bring?.available ?? 0) > 0 && !trazendo && (
            <button className="btn btn--primary btn--sm" type="button" data-ig-trazer-todos="" disabled={fazendo !== null} aria-busy={fazendo === 'todos' || undefined} onClick={() => disparar(pedir(null))}>
              <Icone nome="layers" pequeno />
              {fazendo === 'todos' ? 'Pedindo…' : rotuloDeTrazerTodos(bring!.available)}
            </button>
          )}
        </div>
      )}
      {itens.length === 0 ? (
        <div className="ft-vazio">
          <span className="ft-vazio-ic" aria-hidden="true">
            <Icone nome="camera" />
          </span>
          <h2>Nada publicado ainda</h2>
          <p>Quando a loja publicar no Instagram, as publicações aparecem aqui no dia seguinte.</p>
        </div>
      ) : (
        <>
          <div className="seg ig-tipo" role="group" aria-label="Mostrar">
            {ROTULOS_DO_TIPO_NO_INSTAGRAM.map(([t, rotulo]) => (
              <button
                key={t}
                type="button"
                data-ig-tipo={t}
                aria-pressed={tipo === t}
                // Sem nenhum do tipo, o botão não tem o que mostrar.
                disabled={t !== 'tudo' && doTipoNoInstagram(itens, t).length === 0}
                onClick={() => {
                  setTipo(t);
                  aoAnunciar(quantasNoInstagram(doTipoNoInstagram(itens, t)));
                }}
              >
                {rotulo}
              </button>
            ))}
          </div>
          <h2 className="sr-only" id="ig-grade-t">
            {quantasNoInstagram(vistas)}
          </h2>
          <ul className="ft-grade" aria-labelledby="ig-grade-t">
            {vistas.map((p) => (
              <CartaoDoInstagram
                key={p.id}
                p={p}
                posicao={itens.indexOf(p) + 1}
                agora={agora}
                aberta={aberta === p.id}
                aoAbrir={() => aoAbrir(p)}
                trazer={
                  comTrazer
                    ? {
                        acao: acaoDoPost(p, quemTraz),
                        fazendo: fazendo === p.id,
                        travado: fazendo !== null,
                        aoTrazer: () => disparar(pedir(p)),
                      }
                    : null
                }
              />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
