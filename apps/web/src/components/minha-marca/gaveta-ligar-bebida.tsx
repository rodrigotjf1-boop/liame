'use client';

import type { AlcoholWarningKey, BrandAlcoholAdsResponse, PasskeyAssertion } from '@liame/contracts';
import { type FormEvent, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { CONTINUA_DE_FORA, DICA_DA_DECLARACAO, dicaDaFrase, FALTA_DECLARAR, FRASE_DE_PADRAO_LITE, NOTA_DO_LIGAR } from '@/components/criativos/bebida-textos';
import { ConfirmarComChave } from '@/components/seguranca/confirmar-com-chave';
import { Icone } from '@/components/ui/icone';
import { useDialogo } from '@/components/ui/use-dialogo';
import { api, chamar, mensagemDe } from '@/lib/api';
import type { Prova } from '@/lib/chave-de-acesso';
import { disparar } from '@/lib/disparar';
import { useModo } from '@/lib/modo';
import { type FormasDeConfirmar, useFormasDeConfirmar } from '@/lib/sessao';

// "Ligar os anúncios com bebida alcoólica" (A4, X10; protótipo P53, aprovado pelo dono em 07/12/2026; D-A4-50 e
// D-A4-51): o que muda, o que continua de fora, a declaração da empresa (as três afirmações, com a versão do texto que o
// servidor mandou), a frase da cláusula (a de padrão no Lite; uma das 6 do CONAR no Pro) e a confirmação de que é o
// Dono: a chave de acesso primeiro, para quem tem, e o código do app ao lado. Quem decide é o servidor, de novo.

type Props = {
  ajuste: BrandAlcoholAdsResponse;
  nomeDaMarca: string;
  reserva: RefObject<HTMLElement | null>;
  aoLigar: (r: BrandAlcoholAdsResponse) => void;
  /** O ajuste mudou no servidor (a declaração nova, a função desligada): a tela lê de novo. */
  aoRecarregar: () => void;
  aoFechar: () => void;
  /** Como a pessoa confirma, no lugar da sessão (os testes de desenho). */
  confirmar?: FormasDeConfirmar;
};

export function GavetaLigarBebida({ ajuste, nomeDaMarca, reserva, aoLigar, aoRecarregar, aoFechar, confirmar }: Props) {
  const ids = useId();
  const { modo } = useModo();
  const primeira = useRef<HTMLInputElement>(null);
  const campoCodigo = useRef<HTMLInputElement>(null);
  const declaracoes = useRef<(HTMLInputElement | null)[]>([]);
  const { ref, fechar, devolverFoco } = useDialogo({ focoInicial: primeira, reserva });
  const { temApp, temChave } = useFormasDeConfirmar(confirmar);
  const itens = ajuste.declaration.items;
  const [marcadas, setMarcadas] = useState<boolean[]>(() => itens.map(() => false));
  const [frase, setFrase] = useState<AlcoholWarningKey>(ajuste.warning as AlcoholWarningKey);
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState('');
  const [erroDeclaracao, setErroDeclaracao] = useState('');
  const [erroCodigo, setErroCodigo] = useState('');
  const [enviando, setEnviando] = useState(false);

  // O texto da declaração mudou no servidor (lido de novo depois do 409): as marcas recomeçam, para o texto novo.
  const versao = ajuste.declaration.version;
  const quantas = itens.length;
  useEffect(() => {
    setMarcadas(Array.from({ length: quantas }, () => false));
  }, [versao, quantas]);

  const textoDaFrase = ajuste.warnings.find((w) => w.key === frase)?.text ?? '';

  /** As três afirmações marcadas, antes de qualquer confirmação. */
  function conferirDeclaracao(): boolean {
    setErro('');
    setErroCodigo('');
    const falta = marcadas.findIndex((m) => !m);
    if (falta === -1 && marcadas.length === itens.length) {
      setErroDeclaracao('');
      return true;
    }
    setErroDeclaracao(FALTA_DECLARAR);
    declaracoes.current[falta === -1 ? 0 : falta]?.focus();
    return false;
  }

  async function ligarComCodigo(e: FormEvent) {
    e.preventDefault();
    if (!temApp || !conferirDeclaracao()) return;
    if (!/^\d{6}$/.test(codigo.trim())) {
      setErroCodigo('Digite os 6 números do app autenticador.');
      return campoCodigo.current?.focus();
    }
    await mandar({ code: codigo.trim() });
  }

  async function mandar(prova: Prova) {
    setEnviando(true);
    const r = await chamar(() =>
      api.POST('/v1/brand-alcohol-ads/enable', {
        body: { brand_id: ajuste.brand_id, declaration_version: versao, declaration_accepted: true, warning: frase, ...prova },
      }),
    );
    setEnviando(false);
    if (r.ok) {
      aoLigar(r.data);
      return fechar();
    }
    const p = r.problema;
    if (p.code === 'codigo-invalido') {
      setErroCodigo('O código não confere. Abra o app autenticador e tente de novo.');
      return campoCodigo.current?.focus();
    }
    if (p.code === 'declaracao-sem-aceite') {
      setErroDeclaracao(FALTA_DECLARAR);
      return declaracoes.current[0]?.focus();
    }
    setErro(mensagemDe(p));
    // A declaração mudou ou a função foi desligada enquanto a gaveta estava aberta: a tela lê o ajuste de novo.
    if (p.code === 'declaracao-mudou' || p.code === 'bebida-indisponivel') aoRecarregar();
  }

  return (
    <dialog
      ref={ref}
      className="dialogo dialogo--lado"
      aria-labelledby={`${ids}-t`}
      onClose={() => {
        aoFechar();
        devolverFoco();
      }}
    >
      <form className="dialogo-form" onSubmit={(e) => disparar(ligarComCodigo(e))} noValidate>
        <div className="dialogo-cab">
          <div className="dlg-titulo">
            <p className="rotulo-marca">Minha marca</p>
            <h2 id={`${ids}-t`}>Ligar os anúncios com bebida alcoólica</h2>
          </div>
          <button className="btn btn--ghost btn--icon" type="button" onClick={fechar} aria-label="Fechar" disabled={enviando}>
            <Icone nome="x" />
          </button>
        </div>
        <div className="dialogo-corpo mk-bebida-gaveta">
          {erro && (
            <p className="dialogo-erro" role="alert">
              <Icone nome="alert" pequeno />
              <span>{erro}</span>
            </p>
          )}
          <p className="dialogo-nota">
            <Icone nome="sparkles" pequeno />
            <span>
              <b>O que muda:</b> {NOTA_DO_LIGAR}
            </span>
          </p>
          <section className="campo" aria-labelledby={`${ids}-fora`}>
            <h3 id={`${ids}-fora`} className="mk-bebida-h3">
              O que continua de fora
            </h3>
            <ul className="mk-bebida-lista">
              {CONTINUA_DE_FORA.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </section>
          <fieldset className="campo">
            <legend>A declaração da {nomeDaMarca}</legend>
            <div className="mk-bebida-decl">
              {itens.map((t, i) => (
                <label className="check" key={`${versao}-${i}`}>
                  <input
                    ref={(el) => {
                      declaracoes.current[i] = el;
                      if (i === 0) primeira.current = el;
                    }}
                    type="checkbox"
                    checked={marcadas[i] ?? false}
                    onChange={(e) => {
                      const v = e.target.checked;
                      setMarcadas((m) => m.map((x, j) => (j === i ? v : x)));
                      if (erroDeclaracao) setErroDeclaracao('');
                    }}
                    disabled={enviando}
                    aria-invalid={erroDeclaracao && !marcadas[i] ? true : undefined}
                    aria-describedby={`${ids}-decl-d${erroDeclaracao ? ` ${ids}-decl-e` : ''}`}
                  />
                  <span>{t}</span>
                </label>
              ))}
            </div>
            {erroDeclaracao && (
              <p className="campo-erro" id={`${ids}-decl-e`} role="alert">
                {erroDeclaracao}
              </p>
            )}
            <span className="campo-dica" id={`${ids}-decl-d`}>
              {DICA_DA_DECLARACAO} Versão {versao} do texto.
            </span>
          </fieldset>
          {modo === 'pro' ? (
            <div className="campo">
              <label htmlFor={`${ids}-frase`}>A frase de padrão da marca</label>
              <select
                className="input"
                id={`${ids}-frase`}
                value={frase}
                onChange={(e) => setFrase(e.target.value as AlcoholWarningKey)}
                disabled={enviando}
                aria-describedby={`${ids}-frase-d`}
              >
                {ajuste.warnings.map((w) => (
                  <option key={w.key} value={w.key}>
                    {w.text}
                  </option>
                ))}
              </select>
              <span className="campo-dica" id={`${ids}-frase-d`}>
                {dicaDaFrase(ajuste.warnings)}
              </span>
            </div>
          ) : (
            <div className="campo">
              <p className="mk-bebida-h3">A frase da cláusula</p>
              <p>
                <b>{textoDaFrase}</b> <span className="campo-dica">{FRASE_DE_PADRAO_LITE}</span>
              </p>
            </div>
          )}
          <section className="mk-bebida-confirmar" aria-labelledby={`${ids}-conf`}>
            <h3 id={`${ids}-conf`}>Confirmar que é você</h3>
            <p>Só o Dono liga. Desligar não pede código.</p>
            <div className="mk-bebida-confirmar-linha">
              {temChave && (
                <ConfirmarComChave
                  rotulo="Ligar com a chave de acesso"
                  impedido={enviando}
                  alternativa={temApp ? 'use o código do app' : 'tente de novo'}
                  antes={conferirDeclaracao}
                  aoErro={setErro}
                  aoProvar={(passkey: PasskeyAssertion) => mandar({ passkey })}
                />
              )}
              {temApp && (
                <>
                  <div className="campo">
                    <label htmlFor={`${ids}-cod`}>{temChave ? 'Ou o código do app' : 'O código do app autenticador'}</label>
                    <input
                      ref={campoCodigo}
                      className="input num"
                      id={`${ids}-cod`}
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={codigo}
                      onChange={(e) => {
                        setCodigo(e.target.value.replace(/\D/g, ''));
                        if (erroCodigo) setErroCodigo('');
                      }}
                      disabled={enviando}
                      aria-invalid={erroCodigo ? true : undefined}
                      aria-describedby={erroCodigo ? `${ids}-cod-e` : `${ids}-cod-d`}
                    />
                    <span className="campo-dica" id={`${ids}-cod-d`}>
                      Os 6 números que o seu app mostra agora.
                    </span>
                  </div>
                  <button className={`btn${temChave ? '' : ' btn--primary'}`} type="submit" disabled={enviando}>
                    {enviando ? 'Ligando…' : 'Ligar com o código'}
                  </button>
                </>
              )}
              {erroCodigo && (
                <p className="campo-erro" id={`${ids}-cod-e`} role="alert">
                  {erroCodigo}
                </p>
              )}
            </div>
            {!temApp && !temChave && <p>Ative o app autenticador ou uma chave de acesso em Segurança para ligar.</p>}
          </section>
        </div>
        <div className="dialogo-acoes">
          <button className="btn" type="button" onClick={fechar} disabled={enviando}>
            Cancelar
          </button>
        </div>
      </form>
    </dialog>
  );
}
