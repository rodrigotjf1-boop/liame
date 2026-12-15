'use client';

import { CONTENT_CHANGE_REQUEST_MAX, CONTENT_MEDIA_REDO_LIMITS, type ContentPlan, type PartesDoPedidoDoDia } from '@liame/contracts';
import { type FormEvent, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { Icone } from '@/components/ui/icone';
import { useDialogo } from '@/components/ui/use-dialogo';
import { disparar } from '@/lib/disparar';
import {
  conferirODia,
  contaDoDia,
  corpoDoDia,
  custoDoDia,
  type ErrosDoDia,
  fraseDosDeFora,
  limitesDoDia,
  PARTES_DE_INICIO,
  type PostDoDia,
  quemRefaz,
  tetoDoPedidoDoDia,
} from './alteracao-do-dia-textos';
import { custoDosAjustes, graphConectado, type SituacaoDoGraph } from './ia-na-midia-textos';
import { diaLongo, formatoDoItem } from './textos';

// "Pedir alteração do dia" (mockups/prototipo-plano-cria-com-ia.html, P51 v3, aprovado pelo dono em 14/12/2026; plano de
// conteúdo, PC21, parte 2; §19.7; D-PC-94; só com a função `criacao_ia`): o diálogo do cabeçalho do dia e da gaveta (por
// cima dela: o `<dialog>` nativo, o Esc fecha só o de cima). Os posts que serão refeitos juntos (quem refaz cada um e os
// pedidos que ele já usou) e os que ficam de fora com o motivo, pela régua do servidor (`destinoNoPedidoDoDia`, V74); um
// campo de até 300 letras (200 com a imagem marcada, como o "Refazer esta mídia"); o que refazer (a ideia vai sozinha, só no
// calendário proposto; o texto e a imagem vêm marcados); o custo antes e os limites (cada post refeito conta 1 pedido). A
// conferência antes de mandar é a do servidor (`conferirPedidoDoDia`); a recusa volta no campo (422) ou no topo (409).
// Divergências do protótipo (registradas no PR): a ideia vai sozinha (marcar a ideia desmarca o texto e a imagem, e o
// contrário), e o pedido tem 200 letras com a imagem marcada.

export type ResultadoDoDia = { ok: true } | { ok: false; topo: string | null; campos: ErrosDoDia };

type Props = {
  dia: string;
  posts: readonly PostDoDia[];
  plano: Pick<ContentPlan, 'status' | 'ai_media_requests_used'>;
  /** A situação do DMS Graph (nula quando não foi lida: o servidor confere de novo antes de gastar). */
  graph: SituacaoDoGraph;
  reserva?: RefObject<HTMLElement | null>;
  aoFechar: () => void;
  aoPedir: (corpo: ReturnType<typeof corpoDoDia>) => Promise<ResultadoDoDia>;
};

export function DialogoAlterarDia({ dia, posts, plano, graph, reserva, aoFechar, aoPedir }: Props) {
  const ids = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  const topoRef = useRef<HTMLDivElement>(null);
  const { ref, fechar, devolverFoco } = useDialogo({ focoInicial: titulo, reserva });
  const [texto, setTexto] = useState('');
  const [partes, setPartes] = useState<PartesDoPedidoDoDia>(PARTES_DE_INICIO);
  const [enviando, setEnviando] = useState(false);
  /** O clique duplo não manda duas vezes: o pedido que está indo segura até a resposta. */
  const indo = useRef(false);
  const [topo, setTopo] = useState<string | null>(null);
  const [erros, setErros] = useState<ErrosDoDia>({});
  const proposto = plano.status === 'proposto';
  const conta = contaDoDia(posts, partes);
  const limites = limitesDoDia(conta.entram.length, plano);
  const cheio = !conta.entram.length || !!limites.naoCabe;
  const teto = tetoDoPedidoDoDia(partes);
  const deFora = fraseDosDeFora(conta.fora, partes);
  const semGraph = partes.media && conta.entram.some((x) => x.to.includes('criativo')) && graph && !graphConectado(graph) ? custoDosAjustes(graph) : null;
  const textoNoAprovado = partes.text && !proposto && conta.entram.some((x) => x.to.includes('social'));

  useEffect(() => {
    if (topo) topoRef.current?.focus();
  }, [topo]);

  function marcar(k: keyof PartesDoPedidoDoDia, v: boolean) {
    // A ideia vai sozinha (ela traz o texto e a mídia dela): marcar a ideia desmarca as outras, e o contrário.
    setPartes((p) => (k === 'idea' ? (v ? { idea: true, text: false, media: false } : { ...p, idea: false }) : { ...p, [k]: v, ...(v ? { idea: false } : {}) }));
    if (erros.parts || erros.request) setErros({});
  }

  function focar(k: string | undefined) {
    if (!k) return;
    const alvo = k === 'parts' ? `${ids}-p-${proposto ? 'idea' : 'text'}` : `${ids}-request`;
    requestAnimationFrame(() => document.getElementById(alvo)?.focus());
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (indo.current || enviando) return;
    if (!conta.entram.length) return setTopo('Nenhum post deste dia pode ser refeito agora com o que foi marcado.');
    if (limites.naoCabe) return setTopo(limites.naoCabe);
    const locais = conferirODia(texto, partes);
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
      aoPedir(corpoDoDia(dia, texto, partes)).then((r) => {
        indo.current = false;
        setEnviando(false);
        if (r.ok) return fechar();
        setErros(r.campos);
        setTopo(r.topo);
        if (!r.topo) focar(Object.keys(r.campos)[0]);
      }),
    );
  }

  const erroDe = (k: keyof ErrosDoDia) => (erros[k] ? `${ids}-e-${k}` : null);
  const descrito = (k: keyof ErrosDoDia, ...dicas: string[]) => [...dicas, erroDe(k)].filter(Boolean).join(' ') || undefined;
  const erroDoCampo = (k: keyof ErrosDoDia) =>
    erros[k] ? (
      <span className="campo-erro" id={`${ids}-e-${k}`}>
        {erros[k]}
      </span>
    ) : null;
  const caixa = (k: keyof PartesDoPedidoDoDia, rotulo: string, quem: string, motivo: string | null) => (
    <label className="check" htmlFor={`${ids}-p-${k}`}>
      <input
        type="checkbox"
        id={`${ids}-p-${k}`}
        checked={partes[k]}
        onChange={(e) => marcar(k, e.target.checked)}
        disabled={enviando || !!motivo}
        aria-describedby={[motivo ? `${ids}-p-${k}-m` : null, erroDe('parts')].filter(Boolean).join(' ') || undefined}
      />
      <span>
        <b>{rotulo}</b> · {quem}
        {motivo && (
          <span className="campo-dica" id={`${ids}-p-${k}-m`}>
            {' '}
            {motivo}
          </span>
        )}
      </span>
    </label>
  );

  return (
    <dialog
      ref={ref}
      className="dialogo dialogo--largo p51-alterar p51-alterar-dia"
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
              Pedir alteração do dia
            </h2>
            <p>{diaLongo(dia)}</p>
          </div>
          <button className="btn btn--icon btn--ghost" type="button" onClick={fechar} aria-label="Fechar" disabled={enviando}>
            <Icone nome="x" />
          </button>
        </div>
        <div className="dialogo-corpo">
          {topo && (
            <div className="dialogo-erro" role="alert" ref={topoRef} tabIndex={-1} data-p51-dia-topo>
              <Icone nome="alert-circle" pequeno />
              <span>{topo}</span>
            </div>
          )}
          <section className="p51-g-sec" aria-labelledby={`${ids}-l-t`}>
            <h3 id={`${ids}-l-t`}>{conta.entram.length === 1 ? 'O post que será refeito' : conta.entram.length ? `Os ${conta.entram.length} posts que serão refeitos juntos` : 'Os posts do dia'}</h3>
            {conta.entram.length ? (
              <ul className="p51-dia-lista" data-p51-dia-lista>
                {conta.entram.map(({ item, to }) => (
                  <li key={item.id}>
                    <b>
                      {item.time} · {formatoDoItem(item).nome}: {item.idea}
                    </b>
                    <span>{quemRefaz(to)}.</span>
                    <span className="campo-dica">
                      {item.ai_requests_used ?? item.ai_work?.requests_used ?? 0} de {CONTENT_MEDIA_REDO_LIMITS.item} pedidos usados neste post
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="campo-dica">Nenhum post deste dia pode ser refeito agora com o que foi marcado.</p>
            )}
            {deFora && (
              <p className="campo-dica" data-p51-dia-fora>
                {deFora}
              </p>
            )}
          </section>
          <div className="campo">
            <label htmlFor={`${ids}-request`}>O que mudar no dia</label>
            <textarea
              className="input"
              id={`${ids}-request`}
              rows={3}
              maxLength={CONTENT_CHANGE_REQUEST_MAX}
              value={texto}
              placeholder="Ex.: o dia mais caloroso, com luzes e mesa posta, sem preço"
              onChange={(e) => {
                setTexto(e.target.value);
                if (erros.request) setErros(erros.parts ? { parts: erros.parts } : {});
              }}
              disabled={enviando}
              aria-invalid={erros.request ? true : undefined}
              aria-describedby={descrito('request', `${ids}-n`, `${ids}-dica`)}
            />
            <span className={`p51-contador${texto.length >= teto * 0.9 ? ' p51-contador--perto' : ''}`} id={`${ids}-n`}>
              {texto.length} de {teto} letras{partes.media ? ' (com a imagem marcada)' : ''}
            </span>
            {erroDoCampo('request')}
          </div>
          <fieldset className="p47-g-bloco p51-dia-partes" aria-describedby={descrito('parts')}>
            <legend>O que refazer</legend>
            <div className="p51-dia-caixas">
              {caixa('idea', 'A ideia', 'o Estrategista, no mesmo dia, hora e formato', proposto ? null : 'A ideia muda só no calendário que espera a sua aprovação.')}
              {caixa('text', 'O texto', 'o Social media', null)}
              {caixa('media', 'A imagem', 'o Criativo, na foto em "Ajustes com IA"', null)}
            </div>
            {erroDoCampo('parts')}
            {partes.idea && (
              <p className="p47-nota" data-p51-dia-ideia>
                <Icone nome="info" pequeno />
                <span>A ideia nova de cada post traz o texto e a mídia dela, sem repetir a ideia nem a foto dos outros posts do dia, e não gasta troca.</span>
              </p>
            )}
            {textoNoAprovado && (
              <p className="p47-nota" data-p51-dia-agenda>
                <Icone nome="info" pequeno />
                <span>O post agendado sai da agenda enquanto o texto é refeito e volta para "Aprovar e agendar".</span>
              </p>
            )}
            {semGraph && (
              <p className="p47-nota" data-p51-dia-graph>
                <Icone nome="alert" pequeno />
                <span>{semGraph}</span>
              </p>
            )}
          </fieldset>
          <p className="p47-ia" id={`${ids}-dica`}>
            <Icone nome="shield" pequeno />
            <span>
              O seu texto vai à equipe depois das regras fixas, como dado. O que for contra os limites (o produto de verdade, pessoas reais) é recusado antes de gastar.
            </span>
          </p>
          <p className="p47-custo" data-p51-dia-custo>
            <Icone nome="wallet" pequeno />
            <span>
              <b>Custo:</b> {custoDoDia(conta.entram, dia)}
            </span>
          </p>
          <p className="p47-nota" data-p51-dia-pedidos>
            <Icone nome="info" pequeno />
            <span>
              {limites.frase}
              {limites.naoCabe ? ` ${limites.naoCabe}` : ''}
            </span>
          </p>
        </div>
        <div className="dialogo-acoes">
          <button className="btn" type="button" onClick={fechar} disabled={enviando}>
            Cancelar
          </button>
          <button className="btn btn--primary" type="submit" data-p51-dia-pedir disabled={enviando} aria-disabled={cheio || undefined} aria-busy={enviando || undefined}>
            <Icone nome="send" pequeno />
            {enviando ? 'Mandando…' : 'Pedir alteração do dia'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
