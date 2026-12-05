'use client';

import type { PasskeyAssertion } from '@liame/contracts';
import Link from 'next/link';
import { type FormEvent, type RefObject, useEffect, useRef, useState } from 'react';
import type { Decisao } from '@/components/aprovacoes/barra-da-decisao';
import { erroDoCodigo } from '@/components/aprovacoes/textos';
import { ConfirmarComChave } from '@/components/seguranca/confirmar-com-chave';
import { Icone } from '@/components/ui/icone';
import type { Prova } from '@/lib/chave-de-acesso';
import { disparar } from '@/lib/disparar';

// Aprovar o lote da semana (P47, estados 18 e 19; D-PC-22 e D-PC-25; D-A7-56): as peças marcadas de uma vez, com a chave de
// acesso (primeiro, para quem tem) ou o código do app, pelo mesmo fluxo da barra de Aprovações (`BarraDaDecisao`: a
// conferência dos 6 números, a chave pelo `ConfirmarComChave`, a recusa do código no campo, com o foco nele). A recusa que
// não é do código (o lote recusado, com o motivo em cada peça) fica na frase do bloco, com o foco nela (V86). A mesma
// confirmação serve ao "Aprovar e agendar N itens" do plano (PC13; `aprovar-e-agendar.tsx`): `ConfirmacaoDaAprovacao`.

type PropsDaConfirmacao = {
  /** O começo dos ids do campo, da dica e da recusa (`p47-lote` → `p47-lote-cod`, `p47-lote-dica`, `p47-lote-erro`). */
  prefixo: string;
  /** O que impede aprovar agora, de fora do formulário (nada marcado, acima do teto). */
  bloqueado: boolean;
  temApp: boolean;
  temChave: boolean;
  campoCodigo: RefObject<HTMLInputElement | null>;
  /** A dica do código: o que um código aprova. */
  dica: string;
  aoAprovar: (prova: Prova) => Promise<Decisao>;
};

/** A confirmação com a chave de acesso ou o código do app, com a recusa no campo ou na frase (o lote e a aprovação única). */
export function ConfirmacaoDaAprovacao({ prefixo, bloqueado, temApp, temChave, campoCodigo, dica, aoAprovar }: PropsDaConfirmacao) {
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState<{ texto: string; noCodigo: boolean } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const fraseDoErro = useRef<HTMLParagraphElement>(null);
  const podeAprovar = temApp || temChave;
  const impedido = ocupado || bloqueado;

  // O código recusado: o foco volta ao campo quando ele já está liberado (campo desativado não recebe foco). A recusa que não
  // é do código: o foco vai à frase, depois do desenho.
  useEffect(() => {
    if (!erro || ocupado) return;
    if (erro.noCodigo) campoCodigo.current?.focus();
    else fraseDoErro.current?.focus();
  }, [erro, ocupado, campoCodigo]);

  async function aprovar(e: FormEvent) {
    e.preventDefault();
    if (!temApp || impedido) return;
    const invalido = erroDoCodigo(codigo);
    if (invalido) return setErro({ texto: invalido, noCodigo: true });
    setErro(null);
    setOcupado(true);
    const r = await aoAprovar({ code: codigo.trim() });
    setOcupado(false);
    if (r.ok) {
      setCodigo('');
      return;
    }
    if (r.noCodigo) setCodigo('');
    setErro(r);
  }

  async function aprovarComChave(passkey: PasskeyAssertion) {
    setErro(null);
    setOcupado(true);
    const r = await aoAprovar({ passkey });
    setOcupado(false);
    if (!r.ok) setErro({ texto: r.texto, noCodigo: false });
  }

  return (
    <form className="p47-aprovar-linha" onSubmit={(e) => disparar(aprovar(e))} noValidate>
      {temChave && (
        <ConfirmarComChave
          rotulo="Aprovar com a chave de acesso"
          impedido={impedido}
          alternativa={temApp ? 'use o código do app' : 'tente de novo'}
          aoErro={(texto) => setErro({ texto, noCodigo: false })}
          aoProvar={aprovarComChave}
        />
      )}
      {temApp && (
        <div className="campo p47-codigo">
          <label htmlFor={`${prefixo}-cod`}>{temChave ? 'Ou o código do app' : 'Código do app'}</label>
          <input
            ref={campoCodigo}
            id={`${prefixo}-cod`}
            className="input mono"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="000000"
            value={codigo}
            onChange={(e) => {
              setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6));
              setErro(null);
            }}
            disabled={ocupado}
            aria-invalid={erro?.noCodigo ? true : undefined}
            aria-describedby={erro ? `${prefixo}-erro` : `${prefixo}-dica`}
          />
        </div>
      )}
      {temApp && (
        <button className={`btn${temChave ? '' : ' btn--primary'}`} type="submit" disabled={impedido} aria-busy={ocupado || undefined}>
          <Icone nome="check" />
          {ocupado ? 'Aprovando…' : 'Aprovar com o código'}
        </button>
      )}
      {temApp && (
        <p className="campo-dica" id={`${prefixo}-dica`}>
          {dica}
        </p>
      )}
      {!podeAprovar && (
        <p className="p47-nota">
          <Icone nome="lock" pequeno />
          <span>
            Para aprovar, ative o app autenticador ou crie uma chave de acesso em <Link href="/seguranca">Segurança da conta</Link>.
          </span>
        </p>
      )}
      {erro && (
        <p className="campo-erro" id={`${prefixo}-erro`} role="alert" ref={fraseDoErro} tabIndex={-1}>
          {erro.texto}
        </p>
      )}
    </form>
  );
}

type Props = {
  /** O número da semana no plano. */
  semana: number;
  /** As peças marcadas (vão no lote) e as que poderiam ir. */
  marcadas: number;
  aprovaveis: number;
  /** As que esperam a foto (entram depois, sozinhas). */
  esperandoFoto: number;
  /** O teto de pedidos por aprovação (o servidor recusa acima). */
  limite: number;
  temApp: boolean;
  temChave: boolean;
  campoCodigo: RefObject<HTMLInputElement | null>;
  aoAprovar: (prova: Prova) => Promise<Decisao>;
};

const peca = (n: number): string => (n === 1 ? 'peça' : 'peças');

export function AprovarOLote({ semana, marcadas, aprovaveis, esperandoFoto, limite, temApp, temChave, campoCodigo, aoAprovar }: Props) {
  const acima = marcadas > limite;
  const desmarcadas = aprovaveis - marcadas;
  const partes: string[] = [];
  if (marcadas) partes.push('Cada peça sai na hora marcada dela, uma vez só.');
  else partes.push('Marque as peças que vão no lote.');
  if (marcadas && desmarcadas > 0) partes.push(desmarcadas === 1 ? 'A desmarcada continua esperando, aqui e em Aprovações.' : `As ${desmarcadas} desmarcadas continuam esperando, aqui e em Aprovações.`);
  if (esperandoFoto) partes.push(esperandoFoto === 1 ? 'A que espera a foto chega depois, sozinha.' : `As ${esperandoFoto} que esperam a foto chegam depois, sozinhas.`);
  partes.push('O que não for aprovado até a hora não sai.');

  return (
    <section className="p47-aprovar" aria-labelledby="p47-lote-apr-t" id="p47-lote-aprovar">
      <h3 id="p47-lote-apr-t">{marcadas ? `Aprovar ${marcadas} ${peca(marcadas)} da semana ${semana}` : 'Nenhuma peça marcada'}</h3>
      <p>{partes.join(' ')}</p>
      {acima && (
        <p className="campo-erro" role="alert">
          No máximo {limite} peças por aprovação: desmarque {marcadas - limite} e aprove o resto depois.
        </p>
      )}
      <ConfirmacaoDaAprovacao
        prefixo="p47-lote"
        bloqueado={marcadas === 0 || acima}
        temApp={temApp}
        temChave={temChave}
        campoCodigo={campoCodigo}
        dica="Os 6 números que o app autenticador mostra agora. Um código vale para o lote inteiro."
        aoAprovar={aoAprovar}
      />
    </section>
  );
}
