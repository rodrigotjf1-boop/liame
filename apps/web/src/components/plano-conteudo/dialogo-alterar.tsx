'use client';

import type { ContentPlan, ContentPlanItem } from '@liame/contracts';
import { type FormEvent, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { Icone } from '@/components/ui/icone';
import { useDialogo } from '@/components/ui/use-dialogo';
import { disparar } from '@/lib/disparar';
import {
  ALTERACAO_MIDIA_MAX,
  ALTERACAO_TEXTO_MAX,
  conferirAlteracao,
  corpoDaAlteracao,
  DESTINO_DO_TEXTO,
  type DestinoDoTexto,
  DESTINOS_DO_TEXTO,
  destinoIndisponivel,
  type ErrosDaAlteracao,
  frasePedidosDaAlteracao,
  midiaIndisponivel,
  pedidosDaAlteracao,
} from './alteracao-textos';
import { DICA_DO_REFAZER, type SituacaoDoGraph } from './ia-na-midia-textos';
import { diaCurto, formatoDoItem } from './textos';

// "Pedir alteração" (mockups/prototipo-plano-cria-com-ia.html, P51 v3, aprovado pelo dono em 14/12/2026; plano de
// conteúdo, PC21, parte 1; §19.7; só com a função `criacao_ia`): o diálogo por cima da gaveta do item (o `<dialog>` nativo:
// o Esc fecha só o de cima). Dois campos: o que mudar no texto ou na ideia (até 300 letras), com "Vai ao" Social media (o
// texto do post) ou Estrategista (a ideia, no mesmo dia, hora e formato), e o que mudar na imagem (até 200 letras, ao
// Criativo, como o "Refazer esta mídia"). Os dois juntos contam 1 pedido no limite de 5 por item e 40 por plano. A
// conferência antes de mandar é a mesma régua do servidor (V74); a recusa volta no campo (422) ou no topo (409). Divergências
// do protótipo (registradas no PR): o pedido da imagem tem 200 letras (o teto do "Refazer esta mídia"), e o Estrategista
// muda só a ideia (o protótipo dizia "a ideia, o formato ou o dia").

export type ResultadoDaAlteracao = { ok: true } | { ok: false; topo: string | null; campos: ErrosDaAlteracao };

type Props = {
  item: ContentPlanItem;
  plano: Pick<ContentPlan, 'status' | 'ai_level' | 'ai_adjust_originals' | 'ai_media_requests_used'>;
  /** A peça do item está pronta (o texto do Social media vem dela). */
  pecaPronta: boolean;
  /** A situação do DMS Graph (nula quando não foi lida: o servidor confere de novo antes de gastar). */
  graph: SituacaoDoGraph;
  reserva?: RefObject<HTMLElement | null>;
  aoFechar: () => void;
  aoPedir: (corpo: ReturnType<typeof corpoDaAlteracao>) => Promise<ResultadoDaAlteracao>;
};

export function DialogoAlterar({ item, plano, pecaPronta, graph, reserva, aoFechar, aoPedir }: Props) {
  const ids = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  const topoRef = useRef<HTMLDivElement>(null);
  const { ref, fechar, devolverFoco } = useDialogo({ focoInicial: titulo, reserva });
  const fora = Object.fromEntries(DESTINOS_DO_TEXTO.map((d) => [d, destinoIndisponivel(d, item, plano, pecaPronta)])) as Record<DestinoDoTexto, string | null>;
  const [texto, setTexto] = useState('');
  const [para, setPara] = useState<DestinoDoTexto | null>(() => DESTINOS_DO_TEXTO.find((d) => !fora[d]) ?? null);
  const [midia, setMidia] = useState('');
  const [enviando, setEnviando] = useState(false);
  /** O clique duplo não manda duas vezes: o pedido que está indo segura até a resposta. */
  const indo = useRef(false);
  const [topo, setTopo] = useState<string | null>(null);
  const [erros, setErros] = useState<ErrosDaAlteracao>({});
  const f = formatoDoItem(item);
  const pedidos = pedidosDaAlteracao(item, plano);
  const semMidia = midiaIndisponivel(item, plano, graph);
  const cheio = !!pedidos.acabou;

  useEffect(() => {
    if (topo) topoRef.current?.focus();
  }, [topo]);

  /** O foco vai ao campo da primeira recusa; a de "a quem vai", ao rádio escolhido ou ao primeiro que vale. */
  function focar(k: string | undefined) {
    if (!k) return;
    const alvo = k === 'text_to' ? `${ids}-para-${para && !fora[para] ? para : (DESTINOS_DO_TEXTO.find((d) => !fora[d]) ?? 'social')}` : `${ids}-${k}`;
    requestAnimationFrame(() => document.getElementById(alvo)?.focus());
  }

  function limpar(campos: ReadonlyArray<keyof ErrosDaAlteracao>) {
    if (campos.some((k) => erros[k])) setErros((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !campos.includes(k as keyof ErrosDaAlteracao))));
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (indo.current || enviando) return;
    if (pedidos.acabou) return setTopo(pedidos.acabou);
    const pedido = { texto, para, midia };
    const locais: ErrosDaAlteracao = { ...conferirAlteracao(pedido) };
    // O destino escolhido que não vale agora, e o pedido da imagem num item em que ela não muda: a recusa antes de mandar.
    if (!locais.text_to && texto.trim() && para && fora[para]) locais.text_to = fora[para];
    if (!locais.media && midia.trim() && semMidia) locais.media = semMidia;
    if (Object.keys(locais).length) {
      setErros(locais);
      setTopo(null);
      focar(Object.keys(locais)[0]);
      return;
    }
    indo.current = true;
    setEnviando(true);
    setTopo(null);
    setErros({});
    disparar(
      aoPedir(corpoDaAlteracao(pedido)).then((r) => {
        indo.current = false;
        setEnviando(false);
        if (r.ok) return fechar();
        setErros(r.campos);
        setTopo(r.topo);
        if (!r.topo) focar(Object.keys(r.campos)[0]);
      }),
    );
  }

  // O campo com a dica e o erro dele (V101): `aria-describedby` só com os ids que existem.
  const erroDe = (k: keyof ErrosDaAlteracao) => (erros[k] ? `${ids}-e-${k}` : null);
  const descrito = (k: keyof ErrosDaAlteracao, ...dicas: string[]) => [...dicas, erroDe(k)].filter(Boolean).join(' ') || undefined;
  const erroDoCampo = (k: keyof ErrosDaAlteracao) =>
    erros[k] ? (
      <span className="campo-erro" id={`${ids}-e-${k}`}>
        {erros[k]}
      </span>
    ) : null;
  const perto = (n: number, max: number) => `p51-contador${n >= max * 0.9 ? ' p51-contador--perto' : ''}`;

  return (
    <dialog
      ref={ref}
      className="dialogo dialogo--largo p51-alterar"
      aria-labelledby={`${ids}-t`}
      onClose={() => {
        aoFechar();
        devolverFoco();
      }}
      onCancel={(e) => {
        // Mandando, o Esc espera a resposta (o pedido não fica pela metade na tela).
        if (enviando) e.preventDefault();
      }}
    >
      <form className="dialogo-form" onSubmit={enviar} noValidate>
        <div className="dialogo-cab">
          <div className="dlg-titulo">
            <h2 id={`${ids}-t`} ref={titulo} tabIndex={-1}>
              Pedir alteração
            </h2>
            <p>
              {f.nome} · {diaCurto(item.day)}, {item.time}: {item.idea}
            </p>
          </div>
          <button className="btn btn--icon btn--ghost" type="button" onClick={fechar} aria-label="Fechar" disabled={enviando}>
            <Icone nome="x" />
          </button>
        </div>
        <div className="dialogo-corpo">
          {topo && (
            <div className="dialogo-erro" role="alert" ref={topoRef} tabIndex={-1} data-p51-al-topo>
              <Icone nome="alert-circle" pequeno />
              <span>{topo}</span>
            </div>
          )}
          <p className="campo-dica">Só este item volta à equipe. Use um campo ou os dois: cada um vai ao agente certo, e a versão nova chega ao lado desta.</p>
          <div className="campo">
            <label htmlFor={`${ids}-text`}>O que mudar no texto ou na ideia</label>
            <textarea
              className="input"
              id={`${ids}-text`}
              rows={3}
              maxLength={ALTERACAO_TEXTO_MAX}
              value={texto}
              placeholder="Ex.: texto mais curto, com uma pergunta no fim"
              onChange={(e) => {
                setTexto(e.target.value);
                limpar(['text', 'text_to', 'media']);
              }}
              disabled={enviando || cheio}
              aria-invalid={erros.text ? true : undefined}
              aria-describedby={descrito('text', `${ids}-text-n`, `${ids}-dica`)}
            />
            <span className={perto(texto.length, ALTERACAO_TEXTO_MAX)} id={`${ids}-text-n`}>
              {texto.length} de {ALTERACAO_TEXTO_MAX} letras
            </span>
            {erroDoCampo('text')}
          </div>
          <fieldset className="campo p51-al-para" aria-describedby={descrito('text_to')}>
            <legend>Vai ao</legend>
            <div className="opcoes">
              {DESTINOS_DO_TEXTO.map((d) => {
                const x = DESTINO_DO_TEXTO[d];
                const motivo = fora[d];
                return (
                  <label className="opcao" key={d} htmlFor={`${ids}-para-${d}`}>
                    <input
                      type="radio"
                      id={`${ids}-para-${d}`}
                      name={`${ids}-para`}
                      value={d}
                      checked={para === d}
                      onChange={() => {
                        setPara(d);
                        limpar(['text_to', 'media']);
                      }}
                      disabled={enviando || cheio || !!motivo}
                      aria-describedby={motivo ? `${ids}-para-${d}-m` : undefined}
                    />
                    <span className="opcao-txt">
                      <b>{x.nome}</b>
                      <span>
                        {x.o} · {x.custo}
                      </span>
                      {motivo && <span id={`${ids}-para-${d}-m`}>{motivo}</span>}
                    </span>
                  </label>
                );
              })}
            </div>
            {erroDoCampo('text_to')}
            {para === 'social' && texto.trim() && (
              <p className="p47-nota" data-p51-al-social>
                <Icone nome="info" pequeno />
                <span>O post sai de Aprovações enquanto o texto é refeito; se já estava aprovado, perde a aprovação e volta para "Aprovar e agendar".</span>
              </p>
            )}
            {para === 'estrategista' && texto.trim() && (
              <p className="p47-nota" data-p51-al-ideia>
                <Icone nome="info" pequeno />
                <span>A ideia nova vem no mesmo dia, hora e formato e não gasta troca. Ao ficar com ela, a peça do item é refeita.</span>
              </p>
            )}
          </fieldset>
          <div className="campo">
            <label htmlFor={`${ids}-media`}>O que mudar na imagem</label>
            <textarea
              className="input"
              id={`${ids}-media`}
              rows={3}
              maxLength={ALTERACAO_MIDIA_MAX}
              value={midia}
              placeholder="Ex.: foto mais quente, fundo de madeira clara"
              onChange={(e) => {
                setMidia(e.target.value);
                limpar(['media', 'text']);
              }}
              disabled={enviando || cheio || !!semMidia}
              aria-invalid={erros.media ? true : undefined}
              aria-describedby={descrito('media', `${ids}-media-n`, `${ids}-media-d`, `${ids}-dica`)}
            />
            <span className={perto(midia.length, ALTERACAO_MIDIA_MAX)} id={`${ids}-media-n`}>
              {midia.length} de {ALTERACAO_MIDIA_MAX} letras
            </span>
            <span className="campo-dica" id={`${ids}-media-d`}>
              {semMidia ?? DICA_DO_REFAZER}
            </span>
            {erroDoCampo('media')}
          </div>
          <p className="p47-ia" id={`${ids}-dica`}>
            <Icone nome="shield" pequeno />
            <span>O seu texto vai à equipe depois das regras fixas, como dado. O que for contra os limites (o produto de verdade, pessoas reais) é recusado antes de gastar.</span>
          </p>
          <p className="p47-nota" data-p51-al-pedidos>
            <Icone nome="info" pequeno />
            <span>
              {frasePedidosDaAlteracao(pedidos)}
              {pedidos.acabou ? ` ${pedidos.acabou}` : ''}
            </span>
          </p>
          <p className="p47-nota">
            <Icone nome="wallet" pequeno />
            <span>
              <b>Custo:</b> só o que a equipe refizer, pelo destino de cada campo (o valor ao lado de cada um, o medido nas avaliações), e a franquia de imagem do DMS Graph se a imagem for refeita.
            </span>
          </p>
        </div>
        <div className="dialogo-acoes">
          <button className="btn" type="button" onClick={fechar} disabled={enviando}>
            Cancelar
          </button>
          <button className="btn btn--primary" type="submit" data-p51-al-pedir disabled={enviando} aria-disabled={cheio || undefined} aria-busy={enviando || undefined}>
            <Icone nome="send" pequeno />
            {enviando ? 'Mandando…' : 'Pedir alteração'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
