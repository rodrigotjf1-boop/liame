'use client';

import type { BrandPhoto } from '@liame/contracts';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { Icone } from '@/components/ui/icone';
import {
  alternarNoCarrossel,
  dicaDaOrdem,
  type FotoEscolhida,
  MAXIMO_DO_CARROSSEL,
  MINIMO_DO_CARROSSEL,
  moverNoCarrossel,
  type ProporcaoDoCarrossel,
  proporcaoDaPrimeira,
  quadroNoCarrossel,
  recortarNoCarrossel,
  rotuloNaGrade,
  sobraNoCarrossel,
} from './carrossel-do-post';

// As fotos do carrossel no novo post (PC7, parte 2): a grade das fotos prontas das Fotos (tocar põe no fim da ordem ou
// tira; até 10), e a ordem, com cada foto inteira e o quadro do recorte do Instagram na proporção do carrossel (como o
// recorte da foto única do P19), a régua que move o quadro, subir, descer e tirar. A primeira é a capa e decide a
// proporção de todas no Instagram; sem o Instagram no post, nada se recorta (a Página leva as fotos inteiras). A recusa
// do servidor de uma foto (`items.<n>.photo_id`) aparece na foto daquele lugar.

type Props = {
  ids: string;
  /** As fotos prontas das Fotos da marca (sem os vídeos); nula quando as Fotos não estão ligadas ou não abriram. */
  fotos: BrandPhoto[] | null;
  escolhidas: FotoEscolhida[];
  aoMudar: (lista: FotoEscolhida[]) => void;
  comInstagram: boolean;
  comPagina: boolean;
  /** O erro do carrossel inteiro (a quantidade, a recusa do servidor que não é de uma foto). */
  erro?: string;
  /** O erro de cada foto, pelo id dela (a recusa do servidor de um lugar do carrossel). */
  errosDasFotos: Record<string, string>;
  enviando: boolean;
  podeVerFotos: boolean;
  primeiro: RefObject<HTMLButtonElement | null>;
};

type PedidoDeFoco = { id: string; acao: 'subir' | 'descer' | 'tirar'; lugar: number };

export function CampoDoCarrossel({ ids, fotos, escolhidas, aoMudar, comInstagram, comPagina, erro, errosDasFotos, enviando, podeVerFotos, primeiro }: Props) {
  const porId = new Map((fotos ?? []).map((f) => [f.id, f]));
  // As escolhidas que ainda estão nas Fotos (a lista pode ter mudado depois da escolha).
  const itens = escolhidas.flatMap((x) => {
    const f = porId.get(x.id);
    return f ? [{ ...x, foto: f }] : [];
  });
  const primeira = itens[0]?.foto ?? null;
  const proporcao: ProporcaoDoCarrossel | null = primeira ? proporcaoDaPrimeira(primeira.width, primeira.height) : null;
  const cheio = escolhidas.length >= MAXIMO_DO_CARROSSEL;
  const lugarDe = (id: string) => escolhidas.findIndex((x) => x.id === id) + 1;
  const lista = useRef<HTMLOListElement>(null);
  const grade = useRef<HTMLUListElement>(null);

  // Subir, descer e tirar mexem na ordem e o React move os itens: o foco vai, depois do desenho, ao mesmo botão da foto
  // que mudou de lugar (ou ao outro, se ele ficou desligado na ponta), ou, ao tirar, ao "Tirar" da foto que ficou no lugar
  // dela, ou à foto na grade quando a ordem fica vazia (V27, V82).
  const pedido = useRef<PedidoDeFoco | null>(null);
  const [vezDoFoco, setVezDoFoco] = useState(0);
  useEffect(() => {
    const p = pedido.current;
    if (!p) return;
    pedido.current = null;
    const em = (sel: string) => lista.current?.querySelector<HTMLElement>(sel) ?? null;
    const id = CSS.escape(p.id);
    let alvo: HTMLElement | null = null;
    if (p.acao === 'tirar') {
      const itensNaTela = lista.current ? [...lista.current.querySelectorAll<HTMLElement>('[data-car-tirar]')] : [];
      alvo = itensNaTela[Math.min(p.lugar, itensNaTela.length - 1)] ?? grade.current?.querySelector<HTMLElement>(`[data-car-op="${id}"]`) ?? null;
    } else {
      alvo = em(`[data-car-${p.acao}="${id}"]:not([disabled])`) ?? em(`[data-car-item="${id}"] .po-ordem-acoes button:not([disabled])`);
    }
    alvo?.focus();
  }, [vezDoFoco]);

  function mexer(id: string, acao: PedidoDeFoco['acao']) {
    const lugar = escolhidas.findIndex((x) => x.id === id);
    pedido.current = { id, acao, lugar };
    setVezDoFoco((n) => n + 1);
    if (acao === 'tirar') aoMudar(escolhidas.filter((x) => x.id !== id));
    else aoMudar(moverNoCarrossel(escolhidas, id, acao === 'subir' ? -1 : 1));
  }

  return (
    <>
      <div className="campo" role="group" aria-labelledby={`${ids}-car-t`} aria-describedby={erro ? `${ids}-car-erro` : `${ids}-car-d`}>
        <span className="rotulo" id={`${ids}-car-t`}>
          As fotos do carrossel
        </span>
        <span className="campo-dica" id={`${ids}-car-d`}>
          De {MINIMO_DO_CARROSSEL} a {MAXIMO_DO_CARROSSEL} fotos da tela Fotos, na ordem em que você tocar. Toque de novo para tirar.
        </span>
        {fotos?.length ? (
          <ul className="po-fotos po-car-fotos" aria-label="Fotos da marca" ref={grade}>
            {fotos.map((f, i) => {
              const lugar = lugarDe(f.id);
              return (
                <li key={f.id}>
                  <button
                    className="po-foto-op po-car-op"
                    type="button"
                    ref={i === 0 ? primeiro : undefined}
                    data-car-op={f.id}
                    aria-pressed={lugar > 0}
                    aria-label={rotuloNaGrade(f, lugar)}
                    onClick={() => aoMudar(alternarNoCarrossel(escolhidas, f.id))}
                    disabled={enviando || (cheio && lugar === 0)}
                  >
                    <img src={f.thumbnail_url} alt="" referrerPolicy="no-referrer" />
                    {lugar > 0 && (
                      <span className="po-car-n" aria-hidden="true">
                        {lugar}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="po-nota">
            <Icone nome="camera" pequeno />
            <span>
              {fotos === null
                ? 'As Fotos não estão ligadas para esta empresa, ou não abriram agora: o carrossel precisa das fotos de lá.'
                : 'Nenhuma foto pronta nas Fotos desta marca: o carrossel precisa de pelo menos 2 de lá.'}
              {podeVerFotos && fotos !== null ? ' Envie as fotos em Fotos.' : ''}
            </span>
          </p>
        )}
        {cheio && <span className="campo-dica">O carrossel leva até {MAXIMO_DO_CARROSSEL} fotos: tire uma para pôr outra.</span>}
        {erro && (
          <span className="campo-erro" id={`${ids}-car-erro`}>
            {erro}
          </span>
        )}
      </div>

      {itens.length > 0 && (
        <section className="campo po-ordem" aria-labelledby={`${ids}-ordem-t`} aria-describedby={`${ids}-ordem-d`}>
          <h3 className="rotulo" id={`${ids}-ordem-t`}>
            A ordem · {itens.length} {itens.length === 1 ? 'foto' : 'fotos'}
          </h3>
          <span className="campo-dica" id={`${ids}-ordem-d`}>
            {dicaDaOrdem(proporcao, comInstagram, comPagina, itens.length)}
          </span>
          <ol className="po-ordem-lista" ref={lista}>
            {itens.map((it, n) => {
              const f = it.foto;
              const sobra = proporcao ? sobraNoCarrossel(f.width, f.height, proporcao) : null;
              const quadro = comInstagram && proporcao ? quadroNoCarrossel(f.width, f.height, proporcao, it.recorte) : null;
              const base = `${ids}-car-${it.id}`;
              const erroDaFoto = errosDasFotos[it.id];
              const nome = `Foto ${n + 1}${n === 0 ? ' · a capa' : ''}`;
              return (
                <li key={it.id} className={`po-ordem-item${erroDaFoto ? ' po-ordem-item--erro' : ''}`} data-car-item={it.id}>
                  <span className="po-ordem-caixa">
                    <span className="po-ordem-foto">
                      <img src={f.thumbnail_url} alt="" referrerPolicy="no-referrer" />
                      {quadro && <span className="po-quadro" style={{ top: `${quadro.top}%`, left: `${quadro.left}%`, width: `${quadro.width}%`, height: `${quadro.height}%` }} />}
                      <span className="po-car-n" aria-hidden="true">
                        {n + 1}
                      </span>
                    </span>
                  </span>
                  <span className="po-ordem-info">
                    <span className="po-ordem-nome" id={`${base}-nome`}>
                      <b>{nome}</b> {f.product ?? 'Sem produto'}
                    </span>
                    {quadro && sobra ? (
                      <>
                        <label htmlFor={`${base}-recorte`}>{sobra === 'cima' ? 'Mais para cima ou para baixo' : 'Mais para a esquerda ou para a direita'}</label>
                        <input
                          type="range"
                          id={`${base}-recorte`}
                          min={0}
                          max={100}
                          step={5}
                          value={it.recorte}
                          onChange={(e) => aoMudar(recortarNoCarrossel(escolhidas, it.id, Number(e.target.value)))}
                          aria-describedby={`${base}-nome`}
                          disabled={enviando}
                        />
                      </>
                    ) : (
                      <span className="campo-dica">
                        {comInstagram && proporcao ? `Já está em ${proporcao}: sai inteira no Instagram.` : 'Sai inteira.'}
                      </span>
                    )}
                    {erroDaFoto && (
                      <span className="campo-erro" id={`${base}-erro`}>
                        {erroDaFoto}
                      </span>
                    )}
                  </span>
                  <span className="po-ordem-acoes" role="group" aria-label={`${nome}: mudar a ordem ou tirar`}>
                    <button
                      className="btn btn--icon btn--sm"
                      type="button"
                      data-car-subir={it.id}
                      aria-label={`Subir a foto ${n + 1}`}
                      onClick={() => mexer(it.id, 'subir')}
                      disabled={enviando || n === 0}
                    >
                      <Icone nome="chevron-up" />
                    </button>
                    <button
                      className="btn btn--icon btn--sm"
                      type="button"
                      data-car-descer={it.id}
                      aria-label={`Descer a foto ${n + 1}`}
                      onClick={() => mexer(it.id, 'descer')}
                      disabled={enviando || n === itens.length - 1}
                    >
                      <Icone nome="chevron-down" />
                    </button>
                    <button
                      className="btn btn--icon btn--sm"
                      type="button"
                      data-car-tirar={it.id}
                      aria-label={`Tirar a foto ${n + 1} do carrossel`}
                      aria-describedby={erroDaFoto ? `${base}-erro` : undefined}
                      onClick={() => mexer(it.id, 'tirar')}
                      disabled={enviando}
                    >
                      <Icone nome="x" />
                    </button>
                  </span>
                </li>
              );
            })}
          </ol>
        </section>
      )}
    </>
  );
}
