'use client';

import type { AiCredentialsResponse, AiKeyProvider, PasskeyAssertion, SaveAiCredentialRequest } from '@liame/contracts';
import { type FormEvent, type RefObject, useId, useRef, useState } from 'react';
import { erroDoCodigo } from '@/components/aprovacoes/textos';
import { ConfirmarComChave } from '@/components/seguranca/confirmar-com-chave';
import { Icone } from '@/components/ui/icone';
import { useDialogo } from '@/components/ui/use-dialogo';
import { api, chamar, mensagemDe, type Problema } from '@/lib/api';
import type { Prova } from '@/lib/chave-de-acesso';
import { disparar } from '@/lib/disparar';
import { type FormasDeConfirmar, useFormasDeConfirmar } from '@/lib/sessao';
import { chaveLimpa, erroDaChave, erroDoTeto, FRASE_DA_CONFIRMACAO, FRASE_DO_COFRE, FRASE_DO_FORMATO, maiuscula, microsDoTeto, PROVEDORES } from './chave-de-ia-textos';

// "Informar a chave de IA" e "Trocar a chave" (P52 aprovado em 07/12/2026; D-A7-110 e D-A7-119): a gaveta à direita.
// A chave vai num campo de senha que o navegador não guarda e que a tela não guarda no estado: ela é lida do campo só na
// hora de enviar, e o campo se esvazia quando o provedor a recusa. A confirmação (a chave de acesso ou o código do app)
// é conferida antes de a chave ir ao provedor; recusada a chave, o código já foi usado e a tela pede o próximo. O pedido
// não leva `Idempotency-Key`: a rota não guarda o pedido, e a chave não vai para o resumo dele.

export type ModoDaGaveta = 'informar' | 'trocar';

type Props = {
  modo: ModoDaGaveta;
  /** O provedor que abre marcado (o da linha, ou o primeiro que pode receber a chave). */
  provedor: AiKeyProvider;
  lista: AiCredentialsResponse;
  reserva: RefObject<HTMLElement | null>;
  aoSalvar: (r: AiCredentialsResponse, aviso: string, trocadaDe: string | null) => void;
  aoFechar: () => void;
  /** Como a pessoa confirma, no lugar da sessão (os testes de desenho). */
  confirmar?: FormasDeConfirmar;
};

type Erros = { chave?: string; teto?: string; aceite?: string; codigo?: string };

/** A recusa da conferência no provedor: o texto da caixa vermelha do topo. */
type Falha = { titulo: string; texto: string };

export function GavetaChaveDeIa({ modo, provedor, lista, reserva, aoSalvar, aoFechar, confirmar }: Props) {
  const ids = useId();
  const campoChave = useRef<HTMLInputElement>(null);
  const campoTeto = useRef<HTMLInputElement>(null);
  const campoAceite = useRef<HTMLInputElement>(null);
  const campoCodigo = useRef<HTMLInputElement>(null);
  const { ref, fechar, devolverFoco } = useDialogo({ focoInicial: campoChave, reserva });
  const { temApp, temChave } = useFormasDeConfirmar(confirmar);
  const trocar = modo === 'trocar';
  const [prov, setProv] = useState<AiKeyProvider>(provedor);
  const [teto, setTeto] = useState('');
  const [aceite, setAceite] = useState(false);
  const [reservaLigada, setReservaLigada] = useState(false);
  const [codigo, setCodigo] = useState('');
  const [erros, setErros] = useState<Erros>({});
  const [falha, setFalha] = useState<Falha | null>(null);
  const [erroGeral, setErroGeral] = useState('');
  const [conferindo, setConferindo] = useState(false);
  const p = PROVEDORES[prov];
  const atual = lista.providers.find((x) => x.provider === prov)?.credential ?? null;
  const titulo = trocar ? `Trocar a chave ${p.da}` : 'Informar a chave de IA';

  /** Confere o que foi digitado antes da confirmação; mostra os erros e põe o foco no primeiro. */
  function conferirCampos(comCodigo: boolean): boolean {
    const novos: Erros = {};
    const daChave = erroDaChave(campoChave.current?.value ?? '');
    if (daChave) novos.chave = daChave;
    if (!trocar) {
      const doTeto = erroDoTeto(teto);
      if (doTeto) novos.teto = doTeto;
    }
    if (prov === 'google' && !aceite) novos.aceite = 'Confirme que o projeto tem faturamento ativo. Sem isso, o Liame não manda nada pelo Google.';
    if (comCodigo && !novos.chave && !novos.teto && !novos.aceite) {
      const doCodigo = erroDoCodigo(codigo);
      if (doCodigo) novos.codigo = doCodigo;
    }
    setErros(novos);
    setFalha(null);
    setErroGeral('');
    const primeiro = novos.chave ? campoChave : novos.teto ? campoTeto : novos.aceite ? campoAceite : novos.codigo ? campoCodigo : null;
    primeiro?.current?.focus();
    return primeiro === null;
  }

  async function comCodigo(e: FormEvent) {
    e.preventDefault();
    if (!temApp || conferindo) return;
    if (!conferirCampos(true)) return;
    await mandar({ code: codigo.trim() });
  }

  async function mandar(prova: Prova) {
    const corpo: SaveAiCredentialRequest = {
      provider: prov,
      api_key: chaveLimpa(campoChave.current?.value ?? ''),
      // Trocar mantém o teto e a reserva como estão (P52): o pedido leva os de agora.
      monthly_limit_usd_micros: trocar && atual ? atual.monthly_limit_usd_micros : String(microsDoTeto(teto) ?? 0n),
      ...(prov === 'anthropic' ? { liame_fallback: trocar && atual ? atual.liame_fallback : reservaLigada } : {}),
      ...(prov === 'google' ? { paid_tier_accepted: aceite } : {}),
      ...('code' in prova ? { code: prova.code } : { passkey: prova.passkey }),
    };
    setConferindo(true);
    const r = await chamar(() => api.POST('/v1/ai/credentials', { body: corpo }));
    setConferindo(false);
    // A confirmação vale uma vez: com ou sem sucesso, o código digitado não serve mais.
    setCodigo('');
    if (r.ok) {
      const aviso = trocar
        ? 'Chave trocada e conferida. A antiga saiu do cofre do Liame.'
        : prov === 'anthropic'
          ? 'Chave conferida e guardada. O texto da IA passa a ir pela conta da empresa na Anthropic.'
          : `Chave conferida e guardada. Criar do zero passa a ir pela conta da empresa ${p.na}.`;
      aoSalvar(r.data, aviso, trocar && atual?.key_last4 ? atual.key_last4 : null);
      fechar();
      return;
    }
    tratar(r.problema, 'code' in prova);
  }

  function tratar(pr: Problema, peloCodigo: boolean) {
    if (pr.code === 'codigo-invalido' || pr.status === 429) {
      setErros({
        codigo: pr.code === 'codigo-invalido' ? 'O código não confere ou já foi usado. Digite o próximo código do app.' : 'Muitas tentativas com o código. Espere um pouco e tente de novo.',
      });
      if (peloCodigo) campoCodigo.current?.focus();
      else setErroGeral(mensagemDe(pr));
      return;
    }
    const proximo = peloCodigo ? ' O código do app já foi usado: digite o próximo.' : ' Para tentar de novo, confirme outra vez.';
    if (pr.code === 'chave-recusada' || pr.code === 'chave-sem-credito') {
      // Nada foi guardado; a chave sai do campo (P52) e o foco volta a ele.
      if (campoChave.current) campoChave.current.value = '';
      const continua = trocar && atual?.key_last4 ? `, e a chave que termina em ${atual.key_last4} continua valendo` : '';
      setFalha(
        pr.code === 'chave-recusada'
          ? {
              titulo: `${maiuscula(p.o)} recusou a chave.`,
              texto: `Ela pode estar errada, apagada, desativada ou vencida. Nada foi guardado${continua}. ${p.confiraNaRecusa}${proximo}`,
            }
          : {
              titulo: `A conta da empresa ${p.na} está sem crédito.`,
              texto: `${maiuscula(p.o)} recusou por falta de crédito ou pelo limite de gasto da conta. Nada foi guardado${continua}. Ponha crédito na conta e cole a chave de novo.${proximo}`,
            },
      );
      campoChave.current?.focus();
      return;
    }
    const doCampo = pr.errors?.[0];
    if (doCampo?.path === 'api_key') {
      setErros({ chave: doCampo.message });
      campoChave.current?.focus();
      return;
    }
    if (doCampo?.path === 'monthly_limit_usd_micros') {
      setErros({ teto: doCampo.message });
      campoTeto.current?.focus();
      return;
    }
    if (pr.code === 'aceite-do-nivel-pago') {
      setErros({ aceite: pr.detail ?? pr.title });
      campoAceite.current?.focus();
      return;
    }
    setErroGeral(`${mensagemDe(pr)}${pr.code === 'provedor-fora-do-ar' || pr.code === 'chave-mudou' ? proximo : ''}`);
  }

  const provsDisponiveis = lista.providers;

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
      <form className="dialogo-form" onSubmit={(e) => disparar(comCodigo(e))} noValidate>
        <div className="dialogo-cab">
          <h2 id={`${ids}-t`}>{titulo}</h2>
          <button className="btn btn--ghost btn--icon" type="button" onClick={fechar} aria-label="Fechar" disabled={conferindo}>
            <Icone nome="x" />
          </button>
        </div>
        <div className="dialogo-corpo" aria-busy={conferindo || undefined}>
          {conferindo && (
            <div className="ch-conferindo" role="status">
              <p className="lite-frase">
                <span className="girando" aria-hidden="true" /> <b>Conferindo a chave com {p.o}.</b> Leva alguns segundos.
              </p>
              <p className="eixo-nota">O crédito da conta não aparece na conferência: nenhum provedor diz o saldo pela API. Ele aparece no primeiro uso.</p>
            </div>
          )}
          {falha && (
            <div className="dialogo-erro" role="alert">
              <Icone nome="alert" pequeno />
              <span>
                <b>{falha.titulo}</b> {falha.texto}
              </span>
            </div>
          )}
          {erroGeral && (
            <p className="dialogo-erro" role="alert">
              <Icone nome="alert" pequeno />
              <span>{erroGeral}</span>
            </p>
          )}

          {!trocar && (
            <fieldset className="campo" disabled={conferindo}>
              <legend>Provedor</legend>
              <div className="opcoes">
                {provsDisponiveis.map((x) => {
                  const pv = PROVEDORES[x.provider];
                  const fora = !x.available || x.credential !== null;
                  return (
                    // Como no P52: só o rádio desligado e o porquê no texto. O `opcao--nao` (de Pessoas) esmaecia o
                    // texto a 4,48:1 no claro e 4,23:1 no escuro, abaixo do AA (ERR-298).
                    <label className="opcao" key={x.provider}>
                      <input
                        type="radio"
                        name={`${ids}-prov`}
                        value={x.provider}
                        checked={prov === x.provider}
                        disabled={fora}
                        onChange={() => {
                          setProv(x.provider);
                          setErros({});
                          setFalha(null);
                          setErroGeral('');
                        }}
                      />
                      <span className="opcao-txt">
                        <b>{pv.nome}</b>
                        <span>
                          {pv.faz}
                          {!x.available ? ' · em avaliação: libera depois da avaliação dos modelos' : x.credential ? ' · a empresa já tem esta chave: use "Trocar"' : ''}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}

          <section className="campo" aria-labelledby={`${ids}-onde`}>
            <h3 id={`${ids}-onde`} className="ch-h3">
              Onde pegar a chave
            </h3>
            <ol className="ch-ajuda">
              {p.ajuda.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ol>
            <p>
              <a href={p.ajudaUrl} target="_blank" rel="noopener noreferrer">
                {p.ajudaRot} <Icone nome="external" pequeno />
              </a>
            </p>
          </section>

          <div className="campo">
            <label htmlFor={`${ids}-chave`}>{trocar ? 'A chave nova' : 'A chave da API'}</label>
            <input
              ref={campoChave}
              className="input ch-chave-campo"
              id={`${ids}-chave`}
              type="password"
              autoComplete="new-password"
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              placeholder="Cole a chave aqui"
              disabled={conferindo}
              aria-describedby={`${ids}-chave-dica${erros.chave ? ` ${ids}-chave-erro` : ''}`}
              {...(erros.chave ? { 'aria-invalid': true as const } : {})}
            />
            <p className="campo-dica" id={`${ids}-chave-dica`}>
              <Icone nome="lock" pequeno /> {FRASE_DO_COFRE} {FRASE_DO_FORMATO}
            </p>
            {erros.chave && (
              <p className="campo-erro" id={`${ids}-chave-erro`}>
                {erros.chave}
              </p>
            )}
          </div>

          {!trocar && (
            <div className="campo">
              <label htmlFor={`${ids}-teto`}>Teto da sua chave por mês, em dólar</label>
              <input
                ref={campoTeto}
                className="input mono"
                id={`${ids}-teto`}
                inputMode="decimal"
                autoComplete="off"
                placeholder="Ex.: 50"
                value={teto}
                disabled={conferindo}
                onChange={(e) => setTeto(e.target.value)}
                aria-describedby={`${ids}-teto-dica${erros.teto ? ` ${ids}-teto-erro` : ''}`}
                {...(erros.teto ? { 'aria-invalid': true as const } : {})}
              />
              <p className="campo-dica" id={`${ids}-teto-dica`}>
                Obrigatório. Com 70% do teto, você recebe um aviso; com 80%, a IA passa ao modelo econômico; com 100%, o que vai pela sua chave para até o mês virar.
              </p>
              {erros.teto && (
                <p className="campo-erro" id={`${ids}-teto-erro`}>
                  {erros.teto}
                </p>
              )}
            </div>
          )}

          {!trocar && prov === 'anthropic' && (
            <label className="check check--topo">
              <input type="checkbox" checked={reservaLigada} disabled={conferindo} onChange={(e) => setReservaLigada(e.target.checked)} />
              <span>Se a minha chave cair, usar a do Liame, dentro da franquia do plano. Vale só para o texto, com um aviso a cada queda. Desligada, a IA espera a chave voltar.</span>
            </label>
          )}

          {prov === 'google' && (
            <div className="campo">
              <label className="check check--topo">
                <input
                  ref={campoAceite}
                  type="checkbox"
                  checked={aceite}
                  disabled={conferindo}
                  onChange={(e) => setAceite(e.target.checked)}
                  aria-describedby={erros.aceite ? `${ids}-aceite-erro` : undefined}
                  {...(erros.aceite ? { 'aria-invalid': true as const } : {})}
                />
                <span>
                  <b>A chave é de um projeto com faturamento ativo no Google (o nível pago).</b> No nível gratuito, o Google usa os dados para melhorar os produtos dele, e o
                  Liame não manda nada por ele.
                </span>
              </label>
              {erros.aceite && (
                <p className="campo-erro" id={`${ids}-aceite-erro`}>
                  {erros.aceite}
                </p>
              )}
            </div>
          )}

          <div className="dialogo-nota">
            <Icone nome={trocar ? 'info' : 'sparkles'} pequeno />
            {trocar ? (
              <span>
                A chave nova é conferida antes. Só depois a que termina em {atual?.key_last4 ?? '…'} sai do cofre do Liame; se a nova falhar, a de agora continua. O teto e a
                reserva ficam como estão.
              </span>
            ) : (
              <span>
                <b>O que muda:</b> {p.oQueVai} passa a ir pela conta da empresa {p.na}. Os dados dessas tarefas vão para {p.o}, pelas regras do contrato da
                empresa com esse fornecedor (o Liame continua tirando antes o dado pessoal que o modelo não precisa). A fatura é {p.da}, e esse uso não conta na franquia do
                plano. Se a chave cair, a IA espera e você recebe um aviso: nada passa para a chave do Liame sem a sua escolha.
              </span>
            )}
          </div>
          <p className="eixo-nota">{p.conferir}</p>

          <section className="ch-confirmar" aria-labelledby={`${ids}-conf`}>
            <h3 id={`${ids}-conf`} className="ch-h3">
              Confirmar que é você
            </h3>
            <p className="campo-dica" id={`${ids}-conf-dica`}>
              {FRASE_DA_CONFIRMACAO}
            </p>
            {temChave && (
              <ConfirmarComChave
                rotulo="Conferir e guardar com a chave de acesso"
                impedido={conferindo}
                alternativa={temApp ? 'use o código do app' : 'tente de novo'}
                antes={() => conferirCampos(false)}
                aoErro={setErroGeral}
                aoProvar={(passkey: PasskeyAssertion) => mandar({ passkey })}
              />
            )}
            {temApp && (
              <div className="ch-confirmar-linha">
                <div className="campo">
                  <label htmlFor={`${ids}-cod`}>{temChave ? 'Ou o código do app' : 'Código do app autenticador'}</label>
                  <input
                    ref={campoCodigo}
                    className="input mono"
                    id={`${ids}-cod`}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    placeholder="000000"
                    value={codigo}
                    disabled={conferindo}
                    onChange={(e) => setCodigo([...e.target.value].filter((d) => d >= '0' && d <= '9').join(''))}
                    aria-describedby={`${ids}-conf-dica${erros.codigo ? ` ${ids}-cod-erro` : ''}`}
                    {...(erros.codigo ? { 'aria-invalid': true as const } : {})}
                  />
                </div>
                <button className={temChave ? 'btn' : 'btn btn--primary'} type="submit" disabled={conferindo} aria-busy={conferindo}>
                  {conferindo ? 'Conferindo…' : 'Conferir com o código'}
                </button>
                {erros.codigo && (
                  <p className="campo-erro" id={`${ids}-cod-erro`} role="alert">
                    {erros.codigo}
                  </p>
                )}
              </div>
            )}
            {!temApp && !temChave && <p className="seg-txt">Para confirmar, ative o app autenticador ou crie uma chave de acesso em Segurança da conta.</p>}
          </section>
        </div>
        <div className="dialogo-acoes">
          <button className="btn" type="button" onClick={fechar} disabled={conferindo}>
            Cancelar
          </button>
        </div>
      </form>
    </dialog>
  );
}
