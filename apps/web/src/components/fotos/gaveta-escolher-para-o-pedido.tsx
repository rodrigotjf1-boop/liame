'use client';

import type { BrandPhoto, BrandPhotoRequest, BrandPhotoRequestsResponse } from '@liame/contracts';
import { type FormEvent, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { Icone } from '@/components/ui/icone';
import { useDialogo } from '@/components/ui/use-dialogo';
import { api, chamar } from '@/lib/api';
import { disparar } from '@/lib/disparar';
import { aMidia, erroDaLigacao, fotosParaOPedido, oItemDoPedido } from './a-produzir-textos';
import { nomeDaFoto, textoDeLado } from './biblioteca-textos';

// "Escolher de Fotos" (P48, estado 25: "Já tenho em Fotos"; plano de conteúdo, PC3, parte 2; D-PC-39): a foto (no Reels,
// o vídeo) que já está em Fotos vai para o pedido de "A produzir" (`POST /v1/brand-photos/to-produce/{id}/photo`, quem
// muda Fotos e o plano). A lista é a de Fotos da tela (a mais nova primeiro), só com o que serve ao item. A foto com aviso
// ou que foi mal pode ser escolhida: o plano não a escolhe sozinho, a pessoa pode (D-PC-37), e a gaveta diz isso ao
// escolher. O servidor confere a regra dos 21 dias no dia do item (com a quase igual) e recusa com o motivo, na gaveta.
// Ligada, a gaveta fecha e quem chamou põe a lista nova e cuida do foco (o pedido some da lista; V82).

type Props = {
  pedido: BrandPhotoRequest;
  /** As fotos de Fotos da marca (as da tela). */
  fotos: readonly BrandPhoto[];
  reserva?: RefObject<HTMLElement | null>;
  /** A ligação valeu: a lista de agora, como o servidor devolveu (vale quando a gaveta fecha). */
  aoLigou: (r: BrandPhotoRequestsResponse) => void;
  /** A recusa que muda o pedido (ele saiu da lista, já foi atendido): a tela lê a lista de novo. */
  aoReler: () => void;
  /** A gaveta fechou; `true` quando quem chamou já cuidou do foco (a foto foi ligada). */
  aoFechar: () => boolean;
};

export function GavetaEscolherParaOPedido({ pedido, fotos, reserva, aoLigou, aoReler, aoFechar }: Props) {
  const ids = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  const avisoRef = useRef<HTMLParagraphElement>(null);
  const { ref, fechar, devolverFoco } = useDialogo({ focoInicial: titulo, reserva });
  /** O `close` é tratado uma vez só (V100): um segundo devolveria o foco à reserva depois de quem chamou cuidar dele. */
  const fechou = useRef(false);
  const resultado = useRef<BrandPhotoRequestsResponse | null>(null);
  const [escolha, setEscolha] = useState<string | null>(null);
  const [faltaEscolher, setFaltaEscolher] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const video = pedido.media === 'video';
  const a = aMidia(pedido);
  const servem = fotosParaOPedido(fotos, pedido);
  const escolhida = servem.find((x) => x.id === escolha) ?? null;
  const deLado = escolhida ? textoDeLado(escolhida) : null;

  // A recusa ou o "escolha uma" recebem o foco depois do desenho (V86).
  useEffect(() => {
    if ((erro || faltaEscolher) && !ocupado) avisoRef.current?.focus();
  }, [erro, faltaEscolher, ocupado]);

  async function ligar(fotoId: string): Promise<void> {
    setOcupado(true);
    setErro(null);
    const r = await chamar(() => api.POST('/v1/brand-photos/to-produce/{id}/photo', { params: { path: { id: pedido.id } }, body: { photo_id: fotoId } }));
    setOcupado(false);
    if (r.ok) {
      resultado.current = r.data;
      fechar();
      return;
    }
    const e = erroDaLigacao(r.problema);
    setErro(e.texto);
    if (e.reler) aoReler();
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (ocupado) return;
    if (!escolhida) {
      setFaltaEscolher(true);
      return;
    }
    disparar(ligar(escolhida.id));
  }

  return (
    <dialog
      ref={ref}
      className="dialogo dialogo--lado ft-gaveta-pedido"
      aria-labelledby={`${ids}-t`}
      onClose={() => {
        if (fechou.current || ref.current?.open) return;
        fechou.current = true;
        const feito = resultado.current;
        resultado.current = null;
        // O resultado entra antes de a gaveta sair: o mesmo desenho já traz a lista sem o pedido (ERR-255).
        if (feito) aoLigou(feito);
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
              Escolher de Fotos
            </h2>
            <p>
              {oItemDoPedido(pedido)}: {pedido.what}
            </p>
          </div>
          <button className="btn btn--icon btn--ghost" type="button" onClick={fechar} aria-label="Fechar" disabled={ocupado}>
            <Icone nome="x" />
          </button>
        </div>
        <div className="dialogo-corpo">
          <p className="lite-frase">
            Escolha {a} que já está em Fotos para este pedido. O item do plano volta a ter mídia, e a peça da semana usa {video ? 'este vídeo' : 'esta foto'}.
          </p>
          {servem.length ? (
            <div className="campo" role="group" aria-labelledby={`${ids}-fotos-t`} aria-describedby={`${ids}-fotos-d`}>
              <span className="rotulo" id={`${ids}-fotos-t`}>
                {video ? 'Os vídeos prontos em Fotos' : 'As fotos prontas em Fotos'}
              </span>
              <span className="campo-dica" id={`${ids}-fotos-d`}>
                Toque {video ? 'no vídeo' : 'na foto'} que serve a este pedido. A mais nova vem primeiro.
              </span>
              <ul className="po-fotos" aria-label={video ? 'Vídeos da marca' : 'Fotos da marca'}>
                {servem.map((x) => (
                  <li key={x.id}>
                    <button
                      className="po-foto-op"
                      type="button"
                      data-ft-pedido-foto={x.id}
                      aria-pressed={escolha === x.id}
                      aria-label={`${x.product ?? 'Sem produto'}${x.description ? `: ${x.description}` : ''}`}
                      onClick={() => {
                        setEscolha(x.id);
                        setFaltaEscolher(false);
                        setErro(null);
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
                    <b>Escolhida:</b> {nomeDaFoto(escolhida)}
                    {escolhida.product && escolhida.description ? ` (${escolhida.product})` : ''}
                  </span>
                </p>
              )}
              {deLado && (
                <p className="ft-nota ft-nota--aviso">
                  <Icone nome="alert" pequeno />
                  <span>{deLado}</span>
                </p>
              )}
            </div>
          ) : (
            <p className="lite-frase">
              {video ? 'Nenhum vídeo pronto em Fotos serve a este Reels. Use "Enviar o vídeo" no pedido para mandar um novo.' : 'Nenhuma foto pronta em Fotos serve a este item. Use "Enviar a foto" no pedido para mandar uma nova.'}
            </p>
          )}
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
          {servem.length > 0 && (
            <button className="btn btn--primary" type="submit" disabled={ocupado} aria-busy={ocupado || undefined}>
              {ocupado ? 'Ligando…' : video ? 'Usar este vídeo' : 'Usar esta foto'}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
