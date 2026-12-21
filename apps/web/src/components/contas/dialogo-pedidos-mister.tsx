'use client';

import type { MisterPlanRequestsResponse } from '@liame/contracts';
import { type FormEvent, type RefObject, useId, useRef, useState } from 'react';
import { Icone } from '@/components/ui/icone';
import { useDialogo } from '@/components/ui/use-dialogo';
import { api, chamar, mensagemDe, novaChave } from '@/lib/api';
import { disparar } from '@/lib/disparar';
import { custoDigitado, custoParaEditar, ERRO_DO_CUSTO, ERRO_DO_MES, mesDigitado, PERMISSAO_NO_REGEM } from './pedidos-mister-textos';

// Os diálogos do P55: "Ligar os pedidos pelo Mister" (com os dois limites), "Mudar os limites" e "Desligar os pedidos pelo
// Mister?". Só quem conecta as contas chega aqui; o servidor confere de novo.

type PropsDeSalvar = {
  modo: 'ligar' | 'limites';
  dados: MisterPlanRequestsResponse;
  /** Falta a permissão, e a autorização por clique leva a pessoa ao Regem depois de ligar. */
  vaiAoRegem: boolean;
  reserva: RefObject<HTMLElement | null>;
  aoSalvar: (d: MisterPlanRequestsResponse) => void | Promise<void>;
  aoFechar: () => void;
};

export function DialogoPedidosMister({ modo, dados, vaiAoRegem, reserva, aoSalvar, aoFechar }: PropsDeSalvar) {
  const ids = useId();
  const campoCusto = useRef<HTMLInputElement>(null);
  const campoMes = useRef<HTMLInputElement>(null);
  const { ref, fechar, devolverFoco } = useDialogo({ focoInicial: campoCusto, reserva });
  const chave = useRef(novaChave());
  const [custo, setCusto] = useState(custoParaEditar(dados.cost_limit_usd_micros));
  const [mes, setMes] = useState(String(dados.monthly_limit));
  const [erros, setErros] = useState<{ custo?: string; mes?: string }>({});
  const [erroGeral, setErroGeral] = useState('');
  const [salvando, setSalvando] = useState(false);
  const ligar = modo === 'ligar';
  const rotulo = ligar ? (vaiAoRegem ? 'Ligar e ir ao Regem' : 'Ligar') : 'Salvar os limites';

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (salvando) return;
    setErroGeral('');
    const micros = custoDigitado(custo);
    const porMes = mesDigitado(mes);
    if (micros === null || porMes === null) {
      setErros({ ...(micros === null ? { custo: ERRO_DO_CUSTO } : {}), ...(porMes === null ? { mes: ERRO_DO_MES } : {}) });
      (micros === null ? campoCusto : campoMes).current?.focus();
      return;
    }
    setErros({});
    setSalvando(true);
    const r = await chamar(() =>
      api.PUT('/v1/mister-plan-requests/settings', {
        headers: { 'Idempotency-Key': chave.current },
        body: { brand_id: dados.brand_id, enabled: true, cost_limit_usd_micros: micros, monthly_limit: porMes },
      }),
    );
    setSalvando(false);
    if (r.ok) {
      fechar();
      disparar(Promise.resolve(aoSalvar(r.data)));
      return;
    }
    chave.current = novaChave();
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
          <h2 id={`${ids}-t`}>{ligar ? 'Ligar os pedidos pelo Mister' : 'Mudar os limites'}</h2>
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
          {ligar && <p>Um presidente da loja vai poder pedir o próximo plano pelo WhatsApp. O plano nasce esperando aprovação, aqui no Liame. Nada é publicado sozinho.</p>}
          <div className="campo">
            <label htmlFor={`${ids}-custo`}>Limite de IA por plano, em US$</label>
            <input
              ref={campoCusto}
              className="input mono"
              id={`${ids}-custo`}
              inputMode="decimal"
              autoComplete="off"
              value={custo}
              disabled={salvando}
              onChange={(e) => setCusto(e.target.value)}
              aria-describedby={`${ids}-custo-dica${erros.custo ? ` ${ids}-custo-erro` : ''}`}
              {...(erros.custo ? { 'aria-invalid': true as const } : {})}
            />
            <p className="campo-dica" id={`${ids}-custo-dica`}>
              Um plano de 4 semanas, só com as suas fotos, costuma ficar perto de US$ 0,50. Com imagens criadas pela IA, custa mais.
            </p>
            {erros.custo && (
              <p className="campo-erro" id={`${ids}-custo-erro`} role="alert">
                {erros.custo}
              </p>
            )}
          </div>
          <div className="campo">
            <label htmlFor={`${ids}-mes`}>Pedidos por mês</label>
            <input
              ref={campoMes}
              className="input mono"
              id={`${ids}-mes`}
              inputMode="numeric"
              autoComplete="off"
              value={mes}
              disabled={salvando}
              onChange={(e) => setMes(e.target.value)}
              aria-describedby={`${ids}-mes-dica${erros.mes ? ` ${ids}-mes-erro` : ''}`}
              {...(erros.mes ? { 'aria-invalid': true as const } : {})}
            />
            <p className="campo-dica" id={`${ids}-mes-dica`}>
              De 1 a 10. O Liame só aceita um plano por vez.
            </p>
            {erros.mes && (
              <p className="campo-erro" id={`${ids}-mes-erro`} role="alert">
                {erros.mes}
              </p>
            )}
          </div>
          {vaiAoRegem && (
            <p className="pm-faixa">
              <Icone nome="info" pequeno />
              <span>
                <b>Depois daqui, você vai ao Regem.</b> Um presidente libera a permissão &ldquo;{PERMISSAO_NO_REGEM}&rdquo;, com a senha.
              </span>
            </p>
          )}
        </div>
        <div className="dialogo-acoes">
          <button className="btn" type="button" onClick={fechar} disabled={salvando}>
            Cancelar
          </button>
          <button className="btn btn--primary" type="submit" disabled={salvando} aria-busy={salvando}>
            {salvando ? 'Salvando…' : rotulo}
          </button>
        </div>
      </form>
    </dialog>
  );
}

type PropsDeDesligar = {
  marcaId: string;
  reserva: RefObject<HTMLElement | null>;
  aoDesligar: (d: MisterPlanRequestsResponse) => void;
  aoFechar: () => void;
};

export function DialogoDesligarPedidosMister({ marcaId, reserva, aoDesligar, aoFechar }: PropsDeDesligar) {
  const ids = useId();
  const deixar = useRef<HTMLButtonElement>(null);
  const { ref, fechar, devolverFoco } = useDialogo({ focoInicial: deixar, reserva });
  const chave = useRef(novaChave());
  const [erro, setErro] = useState('');
  const [desligando, setDesligando] = useState(false);

  async function desligar() {
    setErro('');
    setDesligando(true);
    const r = await chamar(() => api.PUT('/v1/mister-plan-requests/settings', { headers: { 'Idempotency-Key': chave.current }, body: { brand_id: marcaId, enabled: false } }));
    setDesligando(false);
    if (r.ok) {
      fechar();
      aoDesligar(r.data);
      return;
    }
    chave.current = novaChave();
    setErro(mensagemDe(r.problema));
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
      <div className="dialogo-form">
        <div className="dialogo-cab">
          <h2 id={`${ids}-t`}>Desligar os pedidos pelo Mister?</h2>
          <button className="btn btn--ghost btn--icon" type="button" onClick={fechar} aria-label="Fechar" disabled={desligando}>
            <Icone nome="x" />
          </button>
        </div>
        <div className="dialogo-corpo">
          {erro && (
            <p className="dialogo-erro" role="alert">
              <Icone nome="alert" pequeno />
              <span>{erro}</span>
            </p>
          )}
          <p>Quem pedir o próximo plano ao Mister recebe a resposta de que os pedidos estão desligados no Liame. O plano que já foi pedido continua, e você decide sobre ele na Agenda.</p>
        </div>
        <div className="dialogo-acoes">
          <button ref={deixar} className="btn" type="button" onClick={fechar} disabled={desligando}>
            Deixar ligado
          </button>
          <button className="btn btn--perigo-cheio" type="button" onClick={() => disparar(desligar())} disabled={desligando} aria-busy={desligando}>
            {desligando ? 'Desligando…' : 'Desligar'}
          </button>
        </div>
      </div>
    </dialog>
  );
}
