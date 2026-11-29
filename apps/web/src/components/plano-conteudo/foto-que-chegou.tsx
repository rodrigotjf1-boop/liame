'use client';

import type { BrandPhoto, ContentPlanItem, ContentPlanPiecesResponse } from '@liame/contracts';
import Link from 'next/link';
import { type FormEvent, type RefObject, useCallback, useEffect, useId, useRef, useState } from 'react';
import { Icone } from '@/components/ui/icone';
import { useDialogo } from '@/components/ui/use-dialogo';
import { api, chamar, mensagemDe, type Problema } from '@/lib/api';
import { disparar } from '@/lib/disparar';
import { erroDaFoto, fotosQueServem } from './pecas-textos';
import { diaCurto, formatoDoItem } from './textos';

// "Marcar a foto que chegou" (P47, a lista "Foto a produzir"; plano de conteúdo, PC6, parte 2; D-PC-24): para o item cuja
// mídia é a "Foto a produzir", a pessoa que cria post escolhe em Fotos a foto (no Reels, o vídeo) que a loja fez, e o
// servidor a liga ao item (`POST /v1/content/plans/{id}/items/{itemId}/photo`, `campanhas.operar`). A peça que esperava
// volta para a fila e entra no lote sozinha; o calendário aprovado não muda. A PC3 ligará a foto sozinha.
//
// O gancho lê as Fotos da marca quando a gaveta abre e faz a chamada; o resultado só vale quando a gaveta fecha (`aoFechar`
// devolve `true`), para quem chamou levar o foco ao que ficou no lugar do botão (V82), sem a gaveta devolvê-lo ao botão que
// sumiu.

export type FotosDaGaveta = { tipo: 'carregando' } | { tipo: 'ok'; fotos: BrandPhoto[]; ligadas: boolean } | { tipo: 'erro'; problema: Problema } | { tipo: 'sem-permissao' };

export function useFotoQueChegou({
  planoId,
  marca,
  podeVerFotos,
  aoMarcou,
  aoReler,
}: {
  planoId: string | null;
  marca: string | null;
  podeVerFotos: boolean;
  /** A semana do item, como o servidor devolveu, e o item: quem chama põe no lugar e leva o foco. */
  aoMarcou: (r: ContentPlanPiecesResponse, itemId: string) => void;
  /** A recusa que pede ler de novo (a peça mudou, o plano saiu de aprovado). */
  aoReler: () => void;
}) {
  const [item, setItem] = useState<string | null>(null);
  const [fotos, setFotos] = useState<FotosDaGaveta>({ tipo: 'carregando' });
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const resultado = useRef<{ r: ContentPlanPiecesResponse; itemId: string } | null>(null);

  useEffect(() => {
    if (!item || !marca) return;
    let vivo = true;
    disparar(
      (async () => {
        if (!podeVerFotos) return setFotos({ tipo: 'sem-permissao' });
        setFotos({ tipo: 'carregando' });
        const r = await chamar(() => api.GET('/v1/brand-photos', { params: { query: { brand_id: marca } } }));
        if (vivo) setFotos(r.ok ? { tipo: 'ok', fotos: r.data.items, ligadas: r.data.enabled } : { tipo: 'erro', problema: r.problema });
      })(),
    );
    return () => {
      vivo = false;
    };
  }, [item, marca, podeVerFotos, tentativa]);

  const abrir = useCallback((id: string) => {
    resultado.current = null;
    setErro(null);
    setItem(id);
  }, []);

  /** A gaveta fechou: com a foto marcada, o resultado vale agora e quem chamou cuida do foco (devolve `true`). */
  const aoFechar = useCallback((): boolean => {
    const feito = resultado.current;
    resultado.current = null;
    // O resultado entra antes de a gaveta sair: o mesmo desenho já traz o que fica no lugar do botão.
    if (feito) aoMarcou(feito.r, feito.itemId);
    setItem(null);
    setErro(null);
    return !!feito;
  }, [aoMarcou]);

  async function marcar(fotoId: string): Promise<boolean> {
    if (!planoId || !item || ocupado) return false;
    setOcupado(true);
    setErro(null);
    const r = await chamar(() => api.POST('/v1/content/plans/{id}/items/{itemId}/photo', { params: { path: { id: planoId, itemId: item } }, body: { photo_id: fotoId } }));
    setOcupado(false);
    if (r.ok) {
      resultado.current = { r: r.data, itemId: item };
      return true;
    }
    const e = erroDaFoto(r.problema);
    setErro(e.texto);
    if (e.reler) aoReler();
    return false;
  }

  return { aberto: item, abrir, aoFechar, fotos, ocupado, erro, tentar: () => setTentativa((t) => t + 1), marcar };
}

type Props = {
  item: ContentPlanItem;
  fotos: FotosDaGaveta;
  ocupado: boolean;
  erro: string | null;
  reserva?: RefObject<HTMLElement | null>;
  /** A gaveta fechou; `true` quando quem chamou já cuidou do foco (a foto foi marcada). */
  aoFechar: () => boolean;
  aoTentar: () => void;
  aoMarcar: (fotoId: string) => Promise<boolean>;
};

export function GavetaFotoQueChegou({ item, fotos, ocupado, erro, reserva, aoFechar, aoTentar, aoMarcar }: Props) {
  const ids = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  const avisoRef = useRef<HTMLParagraphElement>(null);
  const { ref, fechar, devolverFoco } = useDialogo({ focoInicial: titulo, reserva });
  /** O `close` é tratado uma vez só (V100): um segundo devolveria o foco à reserva depois de quem chamou cuidar dele. */
  const fechou = useRef(false);
  const [escolha, setEscolha] = useState<string | null>(null);
  const [faltaEscolher, setFaltaEscolher] = useState(false);
  const video = item.format === 'reels';
  const a = video ? 'o vídeo' : 'a foto';
  const f = formatoDoItem(item);
  const servem = fotos.tipo === 'ok' ? fotosQueServem(fotos.fotos, item.format) : [];
  const escolhida = servem.find((x) => x.id === escolha) ?? null;

  // A recusa ou o "escolha uma" recebem o foco depois do desenho (V86).
  useEffect(() => {
    if ((erro || faltaEscolher) && !ocupado) avisoRef.current?.focus();
  }, [erro, faltaEscolher, ocupado]);

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (ocupado || fotos.tipo !== 'ok') return;
    if (!escolhida) {
      setFaltaEscolher(true);
      return;
    }
    disparar(
      aoMarcar(escolhida.id).then((feito) => {
        if (feito) fechar();
      }),
    );
  }

  let lista;
  if (fotos.tipo === 'carregando') {
    lista = (
      <p className="lite-frase" role="status">
        Abrindo as Fotos…
      </p>
    );
  } else if (fotos.tipo === 'sem-permissao') {
    lista = (
      <p className="dialogo-erro">
        <Icone nome="lock" pequeno />
        <span>Escolher {a} pede ver as Fotos, e o seu nível nesta empresa não mostra. Peça ao dono da conta.</span>
      </p>
    );
  } else if (fotos.tipo === 'erro') {
    lista = (
      <div className="p47-g-bloco">
        <p className="dialogo-erro" role="alert">
          <Icone nome="alert-circle" pequeno />
          <span>As Fotos não abriram agora. {mensagemDe(fotos.problema)}</span>
        </p>
        <div>
          <button className="btn btn--sm" type="button" onClick={aoTentar}>
            <Icone nome="refresh" pequeno />
            Tentar de novo
          </button>
        </div>
      </div>
    );
  } else if (!fotos.ligadas) {
    lista = (
      <p className="dialogo-erro">
        <Icone nome="camera" pequeno />
        <span>As Fotos não estão ligadas para esta empresa: {a} precisa estar lá.</span>
      </p>
    );
  } else if (!servem.length) {
    lista = (
      <div className="p47-g-bloco">
        <p className="lite-frase">
          {video ? 'Nenhum vídeo pronto em Fotos serve a este Reels.' : 'Nenhuma foto pronta em Fotos serve a este item.'} Envie {a} em Fotos e volte aqui.
        </p>
        <div>
          <Link className="btn btn--sm" href="/fotos">
            <Icone nome="camera" pequeno />
            Ir para Fotos
          </Link>
        </div>
      </div>
    );
  } else {
    lista = (
      <div className="campo" role="group" aria-labelledby={`${ids}-fotos-t`} aria-describedby={`${ids}-fotos-d`}>
        <span className="rotulo" id={`${ids}-fotos-t`}>
          {video ? 'Os vídeos prontos em Fotos' : 'As fotos prontas em Fotos'}
        </span>
        <span className="campo-dica" id={`${ids}-fotos-d`}>
          Toque {video ? 'no vídeo' : 'na foto'} que a loja fez para este item. A mais nova vem primeiro.
        </span>
        <ul className="po-fotos" aria-label={video ? 'Vídeos da marca' : 'Fotos da marca'}>
          {servem.map((x) => (
            <li key={x.id}>
              <button
                className="po-foto-op"
                type="button"
                data-p47-foto-op={x.id}
                aria-pressed={escolha === x.id}
                aria-label={`${x.product ?? 'Sem produto'}${x.description ? `: ${x.description}` : ''}`}
                onClick={() => {
                  setEscolha(x.id);
                  setFaltaEscolher(false);
                }}
                disabled={ocupado}
              >
                <img src={x.thumbnail_url} alt="" referrerPolicy="no-referrer" />
              </button>
            </li>
          ))}
        </ul>
        {escolhida && (
          <p className="p47-nota">
            <Icone nome="check" pequeno />
            <span>
              <b>Escolhida:</b> {escolhida.product ?? 'Sem produto'}
              {escolhida.description ? `, ${escolhida.description}` : ''}
            </span>
          </p>
        )}
      </div>
    );
  }

  return (
    <dialog
      ref={ref}
      className="dialogo dialogo--lado p47-gaveta"
      aria-labelledby={`${ids}-t`}
      onClose={() => {
        if (fechou.current || ref.current?.open) return;
        fechou.current = true;
        if (!aoFechar()) devolverFoco();
      }}
      onClick={(e) => {
        if (e.target === ref.current && !ocupado) fechar();
      }}
    >
      <form className="dialogo-form" onSubmit={enviar} noValidate>
        <div className="dialogo-cab">
          <div className="dlg-titulo">
            <h2 id={`${ids}-t`} ref={titulo} tabIndex={-1}>
              Marcar {a} que chegou
            </h2>
            <p>
              Para {f.nome} de {diaCurto(item.day)}, {item.time}
              {item.photo_to_produce ? `: ${item.photo_to_produce.what}` : ''}
            </p>
          </div>
          <button className="btn btn--icon btn--ghost" type="button" onClick={fechar} aria-label="Fechar" disabled={ocupado}>
            <Icone nome="x" />
          </button>
        </div>
        <div className="dialogo-corpo">
          <p className="lite-frase">
            Escolha em Fotos {a} que a loja fez para este item. A peça volta para a fila do Social media e entra no lote sozinha; o calendário aprovado não muda.
          </p>
          {lista}
          {(erro || faltaEscolher) && (
            <p className="campo-erro" role="alert" ref={avisoRef} tabIndex={-1}>
              {faltaEscolher ? `Escolha ${video ? 'um vídeo' : 'uma foto'}.` : erro}
            </p>
          )}
        </div>
        <div className="dialogo-acoes">
          <button className="btn" type="button" onClick={fechar} disabled={ocupado}>
            Cancelar
          </button>
          {fotos.tipo === 'ok' && servem.length > 0 && (
            <button className="btn btn--primary" type="submit" disabled={ocupado} aria-busy={ocupado || undefined}>
              {ocupado ? 'Marcando…' : video ? 'Marcar este vídeo' : 'Marcar esta foto'}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
