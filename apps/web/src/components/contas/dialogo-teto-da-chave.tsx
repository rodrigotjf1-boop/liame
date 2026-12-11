'use client';

import type { AiCredentialsResponse, AiKeyProvider } from '@liame/contracts';
import { type FormEvent, type RefObject, useId, useRef, useState } from 'react';
import { Icone } from '@/components/ui/icone';
import { useDialogo } from '@/components/ui/use-dialogo';
import { api, chamar, mensagemDe, novaChave } from '@/lib/api';
import { disparar } from '@/lib/disparar';
import { dolares, erroDoTeto, mesDaResposta, microsDoTeto, PROVEDORES, tetoParaEditar } from './chave-de-ia-textos';

// "Teto da sua chave" (P52; D-A7-115): só o Dono muda, e vale na hora. O teto do Liame é uma conta estimada pela tabela de
// preços dele; o limite de gasto da conta no provedor também vale e é a última trava.

type Props = {
  provedor: AiKeyProvider;
  lista: AiCredentialsResponse;
  reserva: RefObject<HTMLElement | null>;
  aoSalvar: (r: AiCredentialsResponse) => void;
  aoFechar: () => void;
};

export function DialogoTetoDaChave({ provedor, lista, reserva, aoSalvar, aoFechar }: Props) {
  const ids = useId();
  const campo = useRef<HTMLInputElement>(null);
  const { ref, fechar, devolverFoco } = useDialogo({ focoInicial: campo, reserva });
  const chave = useRef(novaChave());
  const c = lista.providers.find((x) => x.provider === provedor)?.credential ?? null;
  const [valor, setValor] = useState(c ? tetoParaEditar(c.monthly_limit_usd_micros) : '');
  const [erro, setErro] = useState('');
  const [erroGeral, setErroGeral] = useState('');
  const [salvando, setSalvando] = useState(false);
  const p = PROVEDORES[provedor];

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErroGeral('');
    const local = erroDoTeto(valor);
    if (local) {
      setErro(local);
      campo.current?.focus();
      return;
    }
    setErro('');
    const micros = microsDoTeto(valor);
    if (micros === null) return;
    if (c && micros.toString() === c.monthly_limit_usd_micros) return fechar();
    setSalvando(true);
    const r = await chamar(() =>
      api.PATCH('/v1/ai/credentials/{provider}', {
        params: { path: { provider: provedor } },
        headers: { 'Idempotency-Key': chave.current },
        body: { monthly_limit_usd_micros: micros.toString() },
      }),
    );
    setSalvando(false);
    if (r.ok) {
      aoSalvar(r.data);
      fechar();
      return;
    }
    chave.current = novaChave();
    const doCampo = r.problema.errors?.find((x) => x.path === 'monthly_limit_usd_micros');
    if (doCampo) {
      setErro(doCampo.message);
      campo.current?.focus();
      return;
    }
    setErroGeral(mensagemDe(r.problema));
  }

  return (
    <dialog
      ref={ref}
      className="dialogo"
      aria-labelledby={`${ids}-t`}
      onClose={() => {
        aoFechar();
        devolverFoco();
      }}
    >
      <form className="dialogo-form" onSubmit={(e) => disparar(salvar(e))} noValidate>
        <div className="dialogo-cab">
          <h2 id={`${ids}-t`}>Teto da sua chave {p.na}</h2>
          <button className="btn btn--ghost btn--icon" type="button" onClick={fechar} aria-label="Fechar" disabled={salvando}>
            <Icone nome="x" />
          </button>
        </div>
        <div className="dialogo-corpo">
          {erroGeral && (
            <p className="dialogo-erro" role="alert">
              <Icone nome="alert" pequeno />
              <span>{erroGeral}</span>
            </p>
          )}
          <div className="campo">
            <label htmlFor={`${ids}-teto`}>Teto por mês, em dólar</label>
            <input
              ref={campo}
              className="input mono"
              id={`${ids}-teto`}
              inputMode="decimal"
              autoComplete="off"
              value={valor}
              disabled={salvando}
              onChange={(e) => setValor(e.target.value)}
              aria-describedby={`${ids}-dica${erro ? ` ${ids}-erro` : ''}`}
              {...(erro ? { 'aria-invalid': true as const } : {})}
            />
            <p className="campo-dica" id={`${ids}-dica`}>
              {c ? `Em ${mesDaResposta(lista)}, até agora: ${dolares(c.spent_usd_micros)} pela sua chave (estimado). ` : ''}Vale na hora. Com 70%, um aviso; com 80%, o modelo
              econômico; com 100%, o que vai pela sua chave para até o mês virar.
            </p>
            {erro && (
              <p className="campo-erro" id={`${ids}-erro`}>
                {erro}
              </p>
            )}
          </div>
          <p className="eixo-nota">O limite de gasto que você puser na conta do provedor também vale e é a última trava: o do Liame é uma conta estimada.</p>
        </div>
        <div className="dialogo-acoes">
          <button className="btn" type="button" onClick={fechar} disabled={salvando}>
            Cancelar
          </button>
          <button className="btn btn--primary" type="submit" disabled={salvando} aria-busy={salvando}>
            {salvando ? 'Salvando…' : 'Salvar o teto'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
