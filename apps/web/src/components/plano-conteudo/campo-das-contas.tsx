'use client';

import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { Icone } from '@/components/ui/icone';
import { ArrobaDaConta } from './arroba-da-conta';
import { conferirContaNova, contagemDasContas, CUSTO_DOS_TEMAS, type ErrosDasContas, MAXIMO_DE_CONTAS } from './contas-de-referencia-textos';

// "Contas de referência" na gaveta "Planejar conteúdo" (PC16, parte 1; o `refsHtml` do P51; D-PC-68): só com a função
// `criacao_ia` (quem chama decide). Até 5 contas: escrever o @ e "Adicionar" (ou Enter), a conferência de antes na tela
// (o vazio, o formato, a repetida), a lista com "Tirar" em cada uma e "N de 5". As recusas do servidor voltam a cada conta
// pela posição (o 422 `contas-de-referencia`) ou ao campo inteiro (o máximo, a função desligada). A dica diz o que
// acontece (PC16, parte 2): o Liame lê os números públicos, o Pesquisador tira os temas das legendas com a IA (o custo vai
// junto, D-PC-29); as legendas não ficam, só os temas, por 90 dias. O Estrategista ainda não usa o padrão no calendário (o
// portão do eval dele não fechou na parte 2).

type Props = {
  contas: string[];
  erros: ErrosDasContas;
  /** Pedindo: nada muda até a resposta. */
  desligado: boolean;
  /** A lista nova (as recusas do servidor somem com ela: as posições mudaram). */
  aoMudar: (contas: string[]) => void;
};

export function CampoDasContas({ contas, erros, desligado, aoMudar }: Props) {
  const ids = useId();
  const [texto, setTexto] = useState('');
  const [erroLocal, setErroLocal] = useState<string | null>(null);
  const campo = useRef<HTMLInputElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  /** O foco depois do desenho: o campo (que volta a valer ao tirar uma) ou o "Tirar" da primeira (a lista cheia). */
  const focar = useRef<'campo' | 'primeira' | null>(null);
  const cheio = contas.length >= MAXIMO_DE_CONTAS;
  const erroDoCampo = erroLocal ?? erros.campo;
  const comErro = Object.keys(erros.porConta).length > 0;

  useEffect(() => {
    if (focar.current === 'campo') campo.current?.focus();
    else if (focar.current === 'primeira') lista.current?.querySelector<HTMLButtonElement>('button')?.focus();
    focar.current = null;
  });

  function adicionar() {
    if (cheio || desligado) return;
    const r = conferirContaNova(texto, contas);
    if ('erro' in r) {
      setErroLocal(r.erro);
      campo.current?.focus();
      return;
    }
    setTexto('');
    setErroLocal(null);
    focar.current = contas.length + 1 >= MAXIMO_DE_CONTAS ? 'primeira' : 'campo';
    aoMudar([...contas, r.conta]);
  }

  function tirar(i: number) {
    setErroLocal(null);
    focar.current = 'campo';
    aoMudar(contas.filter((_, k) => k !== i));
  }

  function tecla(e: KeyboardEvent<HTMLInputElement>) {
    // Enter adiciona a conta (não pede o plano).
    if (e.key !== 'Enter') return;
    e.preventDefault();
    adicionar();
  }

  const descrito = [`${ids}-dica`, ...(erroDoCampo ? [`${ids}-e`] : [])].join(' ');
  return (
    <fieldset className="p47-g-bloco" data-campo="contas" tabIndex={-1}>
      <legend>
        Contas de referência <span className="campo-dica">(opcional)</span>
      </legend>
      <p className="campo-dica" id={`${ids}-dica`}>
        Até {MAXIMO_DE_CONTAS} contas profissionais do Instagram, concorrentes ou inspirações. O Liame lê os números públicos delas (os formatos, a frequência, os horários, os comentários e as hashtags) pelo Business Discovery da Meta, e o Pesquisador tira dos textos das legendas os assuntos que se
        repetem, com a IA: {CUSTO_DOS_TEMAS}, somado ao custo do plano. O padrão do nicho aparece no resumo do plano. As imagens, os vídeos e as legendas dessas contas não são guardados nem entram no plano ou na sua biblioteca, porque são de outra pessoa: só os temas ficam, por 90 dias.
        Por enquanto, o Estrategista ainda não usa esses números no calendário.
      </p>
      <div className="p51-ref-linha">
        <div className="campo">
          <label htmlFor={`${ids}-ref`}>Conta no Instagram</label>
          <input
            ref={campo}
            className="input"
            id={`${ids}-ref`}
            value={texto}
            placeholder="@conta"
            autoComplete="off"
            spellCheck={false}
            maxLength={100}
            aria-describedby={descrito}
            aria-invalid={erroDoCampo ? true : undefined}
            disabled={cheio || desligado}
            onChange={(e) => {
              setTexto(e.target.value);
              setErroLocal(null);
            }}
            onKeyDown={tecla}
          />
        </div>
        <button className="btn" type="button" onClick={adicionar} disabled={cheio || desligado}>
          <Icone nome="plus" />
          Adicionar
        </button>
      </div>
      {erroDoCampo && (
        <p className="campo-erro" id={`${ids}-e`}>
          {erroDoCampo}
        </p>
      )}
      {contas.length > 0 && (
        <ul className="p51-refs" aria-label="Contas de referência" ref={lista}>
          {contas.map((c, i) => (
            <li key={c} className={`p51-ref${erros.porConta[i] ? ' p51-ref--erro' : ''}`}>
              <span>
                <ArrobaDaConta conta={c} />
              </span>
              <button className="btn btn--sm btn--icon btn--ghost" type="button" aria-label={`Tirar @${c}`} aria-describedby={erros.porConta[i] ? `${ids}-e-${i}` : undefined} onClick={() => tirar(i)} disabled={desligado}>
                <Icone nome="x" pequeno />
              </button>
            </li>
          ))}
        </ul>
      )}
      {comErro && (
        <ul className="p51-ref-erros">
          {contas.map((c, i) =>
            erros.porConta[i] ? (
              <li key={c} className="campo-erro" id={`${ids}-e-${i}`}>
                <b>
                  <ArrobaDaConta conta={c} />:
                </b>{' '}
                {erros.porConta[i]}
              </li>
            ) : null,
          )}
        </ul>
      )}
      <p className="campo-dica" aria-live="polite">
        {contagemDasContas(contas.length)}
      </p>
    </fieldset>
  );
}
