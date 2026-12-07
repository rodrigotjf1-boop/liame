'use client';

import type { ContentAiLevel, ContentPlan, ContentPlanItem } from '@liame/contracts';
import { useEffect, useRef, useState } from 'react';
import { Icone } from '@/components/ui/icone';
import { disparar } from '@/lib/disparar';
import {
  conferirPedidoDaMidia,
  DICA_DO_REFAZER,
  dicaDoNivelDoItem,
  FORMATOS_COM_AJUSTE,
  NOME_DO_NIVEL_DO_ITEM,
  nivelQueVale,
  PEDIDO_DA_MIDIA_MAX,
  pedidosUsados,
  podeRefazer,
  receitaEmPalavras,
  type SituacaoDoGraph,
  situacaoDaIa,
} from './ia-na-midia-textos';
import { VersoesDaMidia } from './versoes-da-midia';

// A IA na mídia do item (PC15, parte 2; §18.4 e §18.6; D-PC-82; o P51, estados 21 a 24 e 41), na gaveta do item, só com a
// função `criacao_ia`: "Como a IA pode usar a mídia deste item" (Só o original · Ajustes com IA, com o custo antes); o que a
// IA fez (a situação, a explicação do Criativo, a receita e o que o Compliance da imagem barrou); "A versão nova ao lado da
// atual" com "Ficar com esta"; e o "Pedido para a IA nesta mídia" (até 200 letras) com "Refazer esta mídia", conferido
// antes de mandar pela mesma régua do servidor. O botão que não pode ir fica desligado com o porquê ligado a ele.

export type AcaoDaIa = 'nivel' | 'refazer' | 'new' | 'previous';

type Props = {
  item: ContentPlanItem;
  plano: Pick<ContentPlan, 'ai_level' | 'ai_media_requests_used' | 'brand_id'>;
  graph: SituacaoDoGraph;
  podeDecidir: boolean;
  podeVerFotos: boolean;
  pro: boolean;
  /** A ação da IA deste item que está indo; e se alguma ação do calendário está indo. */
  ocupado: AcaoDaIa | null;
  algumIndo: boolean;
  /** A recusa da última ação: no campo do pedido (`noCampo`) ou na parte da IA. */
  erro: { texto: string; noCampo: boolean } | null;
  aoMudarNivel: (nivel: ContentAiLevel) => void;
  /** Manda o pedido; devolve verdadeiro quando foi (o campo fica vazio). */
  aoRefazer: (texto: string) => Promise<boolean>;
  aoEscolher: (keep: 'new' | 'previous') => void;
  idBase: string;
};

export function IaNaMidiaDoItem({ item, plano, graph, podeDecidir, podeVerFotos, pro, ocupado, algumIndo, erro, aoMudarNivel, aoRefazer, aoEscolher, idBase }: Props) {
  const [texto, setTexto] = useState('');
  const [erroDaTela, setErroDaTela] = useState<string | null>(null);
  const campo = useRef<HTMLInputElement>(null);
  const erroRef = useRef<HTMLParagraphElement>(null);
  const indo = useRef(false);
  const nivel = nivelQueVale(item, plano);
  const comAjuste = FORMATOS_COM_AJUSTE.includes(item.format);
  const w = item.ai_work ?? null;
  const s = w ? situacaoDaIa(w) : null;
  const erroDoCampo = erroDaTela ?? (erro?.noCampo ? erro.texto : null);
  const erroDaParte = erro && !erro.noCampo ? erro.texto : null;

  // A recusa que chega depois do desenho leva o foco: a do campo ao campo, a da parte à frase dela (V86).
  useEffect(() => {
    if (erro?.noCampo) campo.current?.focus();
    else if (erro) erroRef.current?.focus();
  }, [erro]);

  if (!comAjuste) {
    // Carrossel e Reels: os ajustes com IA ainda não valem; só se o plano está em "Ajustes com IA" a gaveta diz por quê.
    if (nivel !== 'ajustes') return null;
    return (
      <p className="p47-nota" data-p51-ia-formato>
        <Icone nome="info" pequeno />
        <span>Os ajustes com IA valem, por enquanto, só na foto do feed e do Story: este item fica com os originais.</span>
      </p>
    );
  }

  const motivoDoRefazer = podeRefazer(item, plano, graph);
  const comPedido = nivel === 'ajustes' && podeDecidir && !!item.photo_id;
  const n = texto.length;
  const idNivel = `${idBase}-nivel`;
  const idPedido = `${idBase}-pedido`;

  function refazer() {
    if (indo.current || algumIndo || motivoDoRefazer) return;
    const recusa = conferirPedidoDaMidia(texto);
    if (recusa) {
      setErroDaTela(recusa);
      campo.current?.focus();
      return;
    }
    indo.current = true;
    setErroDaTela(null);
    disparar(
      aoRefazer(texto.trim()).then((foi) => {
        indo.current = false;
        if (foi) setTexto('');
      }),
    );
  }

  const descrito = [`${idPedido}-n`, `${idPedido}-dica`, ...(erroDoCampo ? [`${idPedido}-erro`] : [])].join(' ');

  return (
    <section className="p47-g-bloco" aria-labelledby={`${idBase}-t`} data-p51-ia-midia>
      <h3 id={`${idBase}-t`}>A IA nesta foto</h3>
      <div className="p51-ia-nivel">
        <span className="p51-ia-rotulo" id={idNivel}>
          Como a IA pode usar a mídia deste item
        </span>
        {podeDecidir ? (
          <div className="seg" role="group" aria-labelledby={idNivel}>
            {(['originais', 'ajustes'] as const).map((k) => (
              <button
                key={k}
                type="button"
                data-p51-nivel-item={k}
                aria-pressed={nivel === k}
                aria-describedby={`${idNivel}-dica`}
                aria-busy={(ocupado === 'nivel' && nivel !== k) || undefined}
                disabled={algumIndo}
                onClick={() => {
                  if (nivel !== k) aoMudarNivel(k);
                }}
              >
                {NOME_DO_NIVEL_DO_ITEM[k]}
              </button>
            ))}
          </div>
        ) : (
          <b>{NOME_DO_NIVEL_DO_ITEM[nivel]}</b>
        )}
        <p className="campo-dica" id={`${idNivel}-dica`}>
          {dicaDoNivelDoItem(plano, graph)}
        </p>
      </div>
      {s && w && (
        <div className="p51-ia-feito" data-p51-ia-situacao={w.status}>
          <p className="p51-ia-linha" role={s.emCurso ? 'status' : undefined}>
            <span className={`st ${s.classe}`}>
              <span className="dot" />
              {s.rotulo}
            </span>
            <span>{s.frase}</span>
          </p>
          {w.explanation && (
            <p className="p47-ia">
              <Icone nome="sparkles" pequeno />
              <span>
                <b>O Criativo:</b> {w.explanation}
              </span>
            </p>
          )}
          {w.steps.length > 0 && (
            <div className="p51-ia-receita">
              <h4>A receita do Criativo</h4>
              <ol className="p51-receita">
                {receitaEmPalavras(w, pro).map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ol>
              <p className="campo-dica">
                {pro
                  ? 'O código conferiu cada passo antes de rodar: a ferramenta está no catálogo, os parâmetros estão dentro dos limites e a foto é da marca. O seu pedido entra depois das regras fixas, como dado.'
                  : 'O código conferiu a receita antes de mandar ao DMS Graph.'}
              </p>
            </div>
          )}
        </div>
      )}
      {erroDaParte && (
        <p className="campo-erro" role="alert" ref={erroRef} tabIndex={-1}>
          {erroDaParte}
        </p>
      )}
      {w?.candidate_id && item.photo_id && (
        <VersoesDaMidia
          marca={plano.brand_id ?? null}
          podeVerFotos={podeVerFotos}
          atualId={item.photo_id}
          novaId={w.candidate_id}
          pedido={w.request}
          podeDecidir={podeDecidir}
          ocupado={ocupado === 'new' || ocupado === 'previous' ? ocupado : null}
          algumIndo={algumIndo}
          aoEscolher={aoEscolher}
          idTitulo={`${idBase}-versoes`}
        />
      )}
      {comPedido && (
        <div className="p51-mp" data-p51-pedido-midia>
          <div className="campo">
            <label htmlFor={idPedido}>Pedido para a IA nesta mídia</label>
            <input
              ref={campo}
              className="input"
              id={idPedido}
              maxLength={PEDIDO_DA_MIDIA_MAX}
              autoComplete="off"
              value={texto}
              placeholder="Ex.: foto mais quente, fundo de madeira"
              onChange={(e) => {
                setTexto(e.target.value);
                setErroDaTela(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  refazer();
                }
              }}
              disabled={algumIndo}
              aria-invalid={erroDoCampo ? true : undefined}
              aria-describedby={descrito}
            />
            <span className={`p51-contador${n >= PEDIDO_DA_MIDIA_MAX - 20 ? ' p51-contador--perto' : ''}`} id={`${idPedido}-n`}>
              {n} de {PEDIDO_DA_MIDIA_MAX} letras
            </span>
          </div>
          {erroDoCampo && (
            <p className="campo-erro" id={`${idPedido}-erro`} role="alert">
              {erroDoCampo}
            </p>
          )}
          <p className="campo-dica" id={`${idPedido}-dica`}>
            {DICA_DO_REFAZER} {pedidosUsados(item, plano)}
          </p>
          {motivoDoRefazer && (
            <p className="p47-nota" id={`${idPedido}-porque`}>
              <Icone nome="info" pequeno />
              <span>{motivoDoRefazer}</span>
            </p>
          )}
          <div className="p47-acoes">
            <button
              className="btn btn--sm"
              type="button"
              data-p51-refazer-midia
              onClick={refazer}
              disabled={algumIndo || !!motivoDoRefazer}
              aria-describedby={motivoDoRefazer ? `${idPedido}-porque` : undefined}
              aria-busy={ocupado === 'refazer' || undefined}
            >
              <Icone nome="refresh" pequeno />
              {ocupado === 'refazer' ? 'Mandando…' : 'Refazer esta mídia'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
