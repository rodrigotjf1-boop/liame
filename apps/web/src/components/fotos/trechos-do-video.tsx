'use client';

import type { BrandPhoto, BrandVideoSegmentsResponse } from '@liame/contracts';
import { type CSSProperties, useCallback, useEffect, useId, useRef, useState } from 'react';
import { Icone } from '@/components/ui/icone';
import { api, chamar, mensagemDe, type Problema } from '@/lib/api';
import { disparar } from '@/lib/disparar';
import { useDetalhes } from '@/lib/modo';
import { intervaloDoTrecho, NOTA_DOS_TRECHOS, notasDosTrechos, numerosDoTrecho, seloDoMovimento, situacaoDosTrechos, somDoTrecho } from './trechos-textos';

// Os trechos do vídeo na gaveta de Fotos (plano de conteúdo, PC3, parte 4; P48, estado `fotos-video`): a linha do tempo
// (cada trecho com a largura da duração e a cor do movimento), a lista com a miniatura de um quadro do meio de cada trecho,
// "Trecho N", o tempo, o som e o selo "Mais movimento" ou "Calmo" (no Pro, os números por trás), a nota de onde os trechos
// saem e "Montar um vídeo com este" (a gaveta "Montar um vídeo" no modelo Os melhores momentos, com este vídeo). Os
// estados: lendo (a parte lê de novo a cada 5 segundos, com a aba à vista, por até 3 minutos: no servidor, a falha de uma
// tentativa segue na fila, V135, e a vez dos vídeos antigos fica atrás dos novos; passado o prazo, diz que o vídeo segue
// na fila e oferece "Ler de novo"), o vídeo de uma cena só, sem som, a leitura que falhou e o erro da rota ("Tentar de
// novo"). Com a função desligada, a parte não aparece.

type Props = {
  foto: BrandPhoto;
  /** "Montar um vídeo com este": nulo quando a pessoa não monta, a função dos Melhores momentos está desligada ou o vídeo não serve. */
  aoMontar: (() => void) | null;
  /** O vídeo saiu de Fotos: a tela lê a lista de novo. */
  aoMudarLa: (problema: Problema) => void;
};

/** Enquanto lê, a próxima leitura. */
const RELER_MS = 5_000;
/** Por quanto tempo a parte olha sozinha (como a conferência das fotos do envio); depois, "Ler de novo". */
const OLHAR_POR_MS = 3 * 60_000;

export function TrechosDoVideo({ foto, aoMontar, aoMudarLa }: Props) {
  const { mostraPro } = useDetalhes();
  const [r, setR] = useState<BrandVideoSegmentsResponse | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [lendo, setLendo] = useState(false);
  const mudouLa = useRef(aoMudarLa);
  mudouLa.current = aoMudarLa;
  const relidas = useRef(0);

  const ler = useCallback(async () => {
    setLendo(true);
    const res = await chamar(() => api.GET('/v1/brand-photos/{id}/segments', { params: { path: { id: foto.id } } }));
    setLendo(false);
    if (res.ok) {
      setErro(null);
      setR(res.data);
      return;
    }
    if (res.problema.code === 'foto-nao-encontrada') return mudouLa.current(res.problema);
    setErro(mensagemDe(res.problema));
  }, [foto.id]);

  useEffect(() => {
    disparar(ler());
  }, [ler]);

  const emCurso = r?.status === 'lendo';
  const olhandoDesde = useRef<number | null>(null);
  const [parouDeOlhar, setParouDeOlhar] = useState(false);
  useEffect(() => {
    if (!emCurso || parouDeOlhar) return;
    olhandoDesde.current ??= Date.now();
    const t = setInterval(() => {
      if (Date.now() - (olhandoDesde.current ?? 0) > OLHAR_POR_MS) {
        setParouDeOlhar(true);
        return;
      }
      // A aba escondida não lê (o prazo segue correndo).
      if (document.visibilityState === 'hidden') return;
      disparar(ler());
    }, RELER_MS);
    return () => clearInterval(t);
  }, [emCurso, parouDeOlhar, ler]);

  /** "Ler de novo", depois do prazo: lê agora e volta a olhar por mais 3 minutos. */
  function olharDeNovo() {
    olhandoDesde.current = Date.now();
    setParouDeOlhar(false);
    disparar(ler());
  }

  /** A miniatura que não carregou: o endereço de 5 minutos venceu; a parte pede endereços novos (até três vezes). */
  function miniaturaFalhou() {
    if (r?.status !== 'pronto' || !r.urls_expire_at || Date.parse(r.urls_expire_at) > Date.now() || relidas.current >= 3) return;
    relidas.current += 1;
    disparar(ler());
  }

  return (
    <VistaDosTrechos
      foto={foto}
      r={r}
      erro={erro}
      lendo={lendo}
      mostraPro={mostraPro}
      aoMontar={aoMontar}
      aoTentar={() => disparar(ler())}
      aoMiniaturaFalhar={miniaturaFalhou}
      parouDeOlhar={parouDeOlhar}
      aoOlharDeNovo={olharDeNovo}
    />
  );
}

type PropsDaVista = {
  foto: BrandPhoto;
  /** O que a rota devolveu; nulo antes da primeira resposta. */
  r: BrandVideoSegmentsResponse | null;
  /** A rota falhou (a rede, o servidor): a mensagem, com "Tentar de novo". */
  erro: string | null;
  lendo: boolean;
  mostraPro: boolean;
  aoMontar: (() => void) | null;
  aoTentar: () => void;
  aoMiniaturaFalhar: () => void;
  /** A parte olhou por 3 minutos e o vídeo segue na fila: a frase da espera e "Ler de novo". */
  parouDeOlhar?: boolean;
  aoOlharDeNovo?: () => void;
};

/** Os trechos como a gaveta mostra, a partir do que a rota devolveu (sem ler nada: o teste desenha cada estado). */
export function VistaDosTrechos({ foto, r, erro, lendo, mostraPro, aoMontar, aoTentar, aoMiniaturaFalhar, parouDeOlhar = false, aoOlharDeNovo }: PropsDaVista) {
  const ids = useId();
  if (r?.status === 'desligada') return null;
  const emCurso = r?.status === 'lendo';
  const esperando = emCurso && parouDeOlhar;
  const situacao = r ? situacaoDosTrechos(r, parouDeOlhar) : null;
  const pronto = r?.status === 'pronto' ? r : null;
  const notas = pronto ? notasDosTrechos(pronto) : null;
  const lista = pronto && pronto.items.length > 1 ? pronto.items : [];
  const duracao = foto.video?.duration_ms ?? 0;

  return (
    <section className="ft-trechos" aria-labelledby={`${ids}-t`} aria-busy={!r || (emCurso && !esperando) ? true : undefined} data-ft-trechos={r?.status ?? 'carregando'}>
      <h3 className="rotulo-marca" id={`${ids}-t`}>
        Os trechos (pela troca de cena)
      </h3>
      {!r && !erro && (
        <p className="ft-nota">
          <Icone nome="clock" pequeno />
          <span>Lendo os trechos deste vídeo…</span>
        </p>
      )}
      {erro && (
        <div className="ft-bib-faixa" role="alert">
          <p>
            <Icone nome="alert" pequeno />
            <span>
              <b>Não deu para mostrar os trechos agora.</b>
              {erro}
            </span>
          </p>
          <div className="ft-bib-acoes">
            <button className="btn btn--sm" type="button" onClick={aoTentar} disabled={lendo}>
              <Icone nome="refresh" pequeno />
              {lendo ? 'Lendo…' : 'Tentar de novo'}
            </button>
          </div>
        </div>
      )}
      {situacao && (
        <p className={`ft-nota${situacao.tipo === 'falhou' ? ' ft-nota--aviso' : ''}`}>
          <Icone nome={situacao.tipo === 'lendo' ? 'clock' : 'alert'} pequeno />
          <span>{situacao.texto}</span>
        </p>
      )}
      {esperando && aoOlharDeNovo && (
        <div className="ft-bib-acoes">
          <button className="btn btn--sm" type="button" onClick={aoOlharDeNovo} disabled={lendo}>
            <Icone nome="refresh" pequeno />
            {lendo ? 'Lendo…' : 'Ler de novo'}
          </button>
        </div>
      )}
      {notas?.umaCena && (
        <p className="ft-nota" data-ft-trechos-nota="uma-cena">
          <Icone nome="info" pequeno />
          <span>{notas.umaCena}</span>
        </p>
      )}
      {notas?.semSom && (
        <p className="ft-nota" data-ft-trechos-nota="sem-som">
          <Icone nome="volume" pequeno />
          <span>{notas.semSom}</span>
        </p>
      )}
      {lista.length > 0 && (
        <>
          <div className="ft-linha-tempo" style={{ gridTemplateColumns: lista.map((t) => `${Math.max(1, t.end_ms - t.start_ms)}fr`).join(' ') }} aria-hidden="true">
            {lista.map((t) => (
              <i key={`lt-${t.position}`} style={{ '--m': `${Math.max(15, t.motion)}%` } as CSSProperties} />
            ))}
          </div>
          <ol className="ft-trechos-lista" aria-label="Os trechos do vídeo">
            {lista.map((t) => {
              const selo = seloDoMovimento(t.motion);
              return (
                <li key={`tr-${t.position}`} className="ft-trecho">
                  {t.thumbnail_url ? (
                    <img src={t.thumbnail_url} alt="" decoding="async" loading="lazy" referrerPolicy="no-referrer" onError={aoMiniaturaFalhar} />
                  ) : (
                    <span className="ft-trecho-sem" aria-hidden="true" />
                  )}
                  <span className="ft-trecho-txt">
                    <b>Trecho {t.position}</b>
                    <small>
                      {intervaloDoTrecho(t, duracao)} · {somDoTrecho(t.sound)}
                    </small>
                    {mostraPro && <small className="ft-trecho-num">{numerosDoTrecho(t)}</small>}
                  </span>
                  <span className={`st ${selo.forte ? 'st--concluido' : 'st--espera'}`}>{selo.texto}</span>
                </li>
              );
            })}
          </ol>
        </>
      )}
      {pronto && mostraPro && (
        <p className="campo-dica" data-ft-trechos-pro>
          {pronto.scene_cuts === 1 ? '1 troca de cena' : `${pronto.scene_cuts ?? 0} trocas de cena`}
          {pronto.took_ms !== null ? `; lido em ${(pronto.took_ms / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} s pelo serviço de vídeo do Liame` : ''}.
        </p>
      )}
      {pronto && (
        <p className="ft-nota">
          <Icone nome="info" pequeno />
          <span>{NOTA_DOS_TRECHOS}</span>
        </p>
      )}
      {aoMontar && (
        <div className="ft-bib-acoes">
          <button className="btn btn--sm" type="button" onClick={aoMontar} aria-haspopup="dialog">
            <Icone nome="video" pequeno />
            Montar um vídeo com este
          </button>
        </div>
      )}
    </section>
  );
}
