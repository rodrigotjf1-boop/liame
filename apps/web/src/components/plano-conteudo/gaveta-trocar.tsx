'use client';

import type { ContentPlan, ContentPlanItem } from '@liame/contracts';
import { type FormEvent, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { Icone } from '@/components/ui/icone';
import { useDialogo } from '@/components/ui/use-dialogo';
import { disparar } from '@/lib/disparar';
import { diaCurto, formatoDoItem, linhaDaAlternativa, TROCAS_POR_PLANO, trocasQueSobram } from './textos';

// Trocar um item (P47, estado 14; D-PC-23): o Estrategista traz 3 alternativas no mesmo dia, hora e formato, conferidas
// pelo código como o calendário. Cada pedido conta uma das 20 trocas do plano (o que falha devolve a sua). A gaveta mostra
// o que o item tem agora: sem pedido, o botão que busca; `pedido`, "o Estrategista está buscando" (a página relê o plano
// em segundos); `falhou`, o motivo e "Tentar de novo"; `pronto`, as 3 para escolher e "Pedir outras 3".

type Props = {
  item: ContentPlanItem;
  plano: Pick<ContentPlan, 'swaps_used'>;
  hoje: string;
  /** O pedido de alternativas ou a troca está indo. */
  ocupado: 'alternativas' | 'trocar' | null;
  /** A recusa da última ação, em palavras. */
  erro: string | null;
  reserva?: RefObject<HTMLElement | null>;
  aoFechar: () => void;
  aoPedir: () => Promise<void>;
  /** Troca pela alternativa; `true` quando o servidor trocou (a gaveta fecha e o foco volta ao item). */
  aoTrocar: (alternativa: number) => Promise<boolean>;
};

export function GavetaTrocar({ item, plano, hoje, ocupado, erro, reserva, aoFechar, aoPedir, aoTrocar }: Props) {
  const ids = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  const { ref, fechar, devolverFoco } = useDialogo({ focoInicial: titulo, reserva });
  const [escolha, setEscolha] = useState<number | null>(null);
  const [faltaEscolher, setFaltaEscolher] = useState(false);
  const f = formatoDoItem(item);
  const situacao = item.alternatives_status;
  const alternativas = situacao === 'pronto' ? (item.alternatives ?? []) : [];
  const sobram = trocasQueSobram(plano);
  const esgotou = sobram === 0;
  const avisoRef = useRef<HTMLParagraphElement>(null);

  // As alternativas novas chegaram (outro pedido): a escolha de antes não vale mais.
  const chave = situacao === 'pronto' ? alternativas.map((a) => a.idea).join('|') : situacao;
  const [chaveVista, setChaveVista] = useState(chave);
  if (chave !== chaveVista) {
    setChaveVista(chave);
    setEscolha(null);
    setFaltaEscolher(false);
  }

  // A recusa ou o "escolha uma" recebem o foco depois do desenho (V86).
  useEffect(() => {
    if ((erro || faltaEscolher) && !ocupado) avisoRef.current?.focus();
  }, [erro, faltaEscolher, ocupado]);

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (ocupado || situacao !== 'pronto') return;
    if (escolha === null) {
      setFaltaEscolher(true);
      return;
    }
    disparar(
      aoTrocar(escolha).then((trocou) => {
        if (trocou) fechar();
      }),
    );
  }

  const contador = (
    <p className="p47-custo">
      <Icone nome="swap" pequeno />
      <span>
        Trocas usadas neste plano: <b>{plano.swaps_used} de {TROCAS_POR_PLANO}</b>. Cada pedido de alternativas conta uma; o que falha não conta.
      </span>
    </p>
  );

  let corpo;
  if (situacao === 'pedido') {
    corpo = (
      <div className="p47-buscando" role="status">
        <span className="girando" aria-hidden="true" />
        <span>
          <b>O Estrategista está buscando 3 alternativas.</b> Leva alguns segundos. Você pode fechar: elas ficam guardadas no item.
        </span>
      </div>
    );
  } else if (situacao === 'pronto' && alternativas.length) {
    corpo = (
      <fieldset className="p47-g-bloco">
        <legend>As alternativas do Estrategista, no mesmo dia e na mesma hora</legend>
        <div className="p47-alts">
          {alternativas.map((a, i) => (
            <label key={`${i}-${a.idea}`} className="p47-alt-op" htmlFor={`${ids}-alt-${i}`}>
              <input type="radio" name={`${ids}-alt`} id={`${ids}-alt-${i}`} value={i} checked={escolha === i} onChange={() => {
                  setEscolha(i);
                  setFaltaEscolher(false);
                }} disabled={ocupado !== null} />
              <span>
                <b>{a.idea}</b>
                <span>{linhaDaAlternativa(a, hoje)}</span>
                {a.cta && <span>Chamada: {a.cta}</span>}
                <span>Por quê: {a.why}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
    );
  } else if (situacao === 'falhou') {
    corpo = (
      <p className="dialogo-erro" role="alert">
        <Icone nome="alert-circle" pequeno />
        <span>
          <b>Não vieram alternativas.</b> {item.alternatives_error ?? 'O Estrategista não respondeu.'} A troca não contou.
        </span>
      </p>
    );
  } else {
    corpo = (
      <p className="lite-frase">
        O Estrategista traz 3 opções para o mesmo dia, a mesma hora e o mesmo formato, cada uma com o porquê e conferida pelas regras do calendário. Você escolhe uma ou fica com o item como está.
      </p>
    );
  }

  const podePedir = !esgotou && situacao !== 'pedido';
  const rotuloPedir = situacao === 'pronto' ? 'Pedir outras 3' : situacao === 'falhou' ? 'Tentar de novo' : 'Buscar 3 alternativas';

  return (
    <dialog
      ref={ref}
      className="dialogo dialogo--lado p47-gaveta"
      aria-labelledby={`${ids}-t`}
      onClose={() => {
        aoFechar();
        devolverFoco();
      }}
      onClick={(e) => {
        if (e.target === ref.current && !ocupado) fechar();
      }}
    >
      <form className="dialogo-form" onSubmit={enviar} noValidate>
        <div className="dialogo-cab">
          <div className="dlg-titulo">
            <h2 id={`${ids}-t`} ref={titulo} tabIndex={-1}>
              Trocar o item de {diaCurto(item.day)}, {item.time}
            </h2>
            <p>
              Hoje: {f.nome} · {item.idea}
            </p>
          </div>
          <button className="btn btn--icon btn--ghost" type="button" onClick={fechar} aria-label="Fechar" disabled={ocupado !== null}>
            <Icone nome="x" />
          </button>
        </div>
        <div className="dialogo-corpo">
          {corpo}
          {esgotou && situacao !== 'pronto' && (
            <p className="dialogo-erro">
              <Icone nome="alert-circle" pequeno />
              <span>As {TROCAS_POR_PLANO} trocas deste plano acabaram. Tire o item ou peça outro plano.</span>
            </p>
          )}
          {contador}
          {(erro || faltaEscolher) && (
            <p className="campo-erro" role="alert" ref={avisoRef} tabIndex={-1}>
              {faltaEscolher ? 'Escolha uma das alternativas.' : erro}
            </p>
          )}
        </div>
        <div className="dialogo-acoes">
          {podePedir && (
            <button className={`btn${situacao === 'pronto' ? '' : ' btn--primary'}`} type="button" onClick={() => disparar(aoPedir())} disabled={ocupado !== null} aria-busy={ocupado === 'alternativas' || undefined}>
              <Icone nome="refresh" pequeno />
              {ocupado === 'alternativas' ? 'Pedindo…' : rotuloPedir}
            </button>
          )}
          <button className="btn" type="button" onClick={fechar} disabled={ocupado !== null}>
            {situacao === 'pronto' ? 'Cancelar' : 'Fechar'}
          </button>
          {situacao === 'pronto' && alternativas.length > 0 && (
            <button className="btn btn--primary" type="submit" disabled={ocupado !== null} aria-busy={ocupado === 'trocar' || undefined}>
              {ocupado === 'trocar' ? 'Trocando…' : 'Trocar por esta'}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
