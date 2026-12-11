'use client';

import type { AiCredentialProvider, AiCredentialsResponse, AiKeyProvider } from '@liame/contracts';
import { type ReactNode, useId, useState } from 'react';
import { ConfirmaNaLinha } from '@/components/ui/confirma-na-linha';
import { Icone } from '@/components/ui/icone';
import { quandoComHora } from '@/lib/formato';
import type { Modo } from '@/lib/modo';
import { caiu, dolares, finalDa, fraseDaReserva, PROVEDORES, situacaoDa, subtituloDoCartao, TEXTO_PARA_LIGAR_A_RESERVA } from './chave-de-ia-textos';

// O cartão "Chave de IA da empresa" em Contas conectadas (P52 aprovado em 07/12/2026; D-A7-110): uma linha por provedor
// do catálogo, com a situação, os fatos e as ações. Desenhado só com o que chega por parâmetro (o mesmo componente serve
// ao navegador e aos testes). O Dono vê os 4 últimos caracteres e as ações; quem não é Dono vê só a situação.

export interface AcoesDaChave {
  /** O que está em andamento (`conferir-anthropic`, `reserva`…): os botões esperam. */
  ocupado: string | null;
  /** O "Mudar" da reserva espera a confirmação na linha. */
  reservaPedida: boolean;
  aoInformar: (p: AiKeyProvider) => void;
  aoTrocar: (p: AiKeyProvider) => void;
  aoApagar: (p: AiKeyProvider) => void;
  aoTeto: (p: AiKeyProvider) => void;
  aoConferir: (p: AiKeyProvider) => void;
  aoPedirReserva: (pedir: boolean) => void;
  aoMudarReserva: (ligar: boolean) => void;
}

type Props = {
  dados: AiCredentialsResponse;
  modo: Modo;
  agora: Date;
  acoes: AcoesDaChave;
  /** O resultado da última ação (conferir de novo, a reserva), na própria linha do cartão. */
  aviso?: { tipo: 'ok' | 'erro'; texto: string } | null;
};

function LinhaDoProvedor({ linha, dados, modo, agora, acoes }: { linha: AiCredentialProvider; dados: AiCredentialsResponse; modo: Modo; agora: Date; acoes: AcoesDaChave }) {
  const ids = useId();
  const [aberto, setAberto] = useState(false);
  const k = linha.provider;
  const p = PROVEDORES[k];
  const c = linha.credential;
  const dono = dados.can_manage;
  const sit = situacaoDa(linha);
  const caida = caiu(c);
  const fim = c && dono ? finalDa(c) : null;
  const ocupado = acoes.ocupado !== null;
  const conferindo = acoes.ocupado === `conferir-${k}`;
  const detalhado = modo === 'pro' || aberto;

  let corpo: ReactNode;
  let botoes: ReactNode = null;
  if (!c) {
    corpo = <p className="eixo-nota">{linha.available ? p.semChave : p.emAvaliacao}</p>;
    if (dono) {
      botoes = linha.available ? (
        <button className={`btn btn--sm${k === 'anthropic' ? ' btn--primary' : ''}`} type="button" aria-haspopup="dialog" disabled={ocupado} onClick={() => acoes.aoInformar(k)}>
          <Icone nome="key" pequeno />
          Informar a chave
        </button>
      ) : (
        <>
          <button className="btn btn--sm" type="button" disabled aria-describedby={`${ids}-aval`}>
            <Icone nome="key" pequeno />
            Informar a chave
          </button>
          <span className="eixo-nota" id={`${ids}-aval`}>
            Libera depois da avaliação
          </span>
        </>
      );
    }
  } else {
    const motivo = c.status === 'sem_credito' ? 'a conta da empresa está sem crédito' : 'o provedor recusou a chave';
    corpo = (
      <>
        <dl className="ch-fatos">
          {dono ? (
            <>
              <dt>Conferida</dt>
              <dd>{quandoComHora(c.verified_at, agora)}</dd>
            </>
          ) : (
            <>
              <dt>Situação</dt>
              <dd>{caida ? 'caiu' : 'conferida'}</dd>
            </>
          )}
          {caida && (
            <>
              <dt>Desde</dt>
              <dd>{c.failed_at ? `${quandoComHora(c.failed_at, agora)}: ${motivo}` : motivo}</dd>
            </>
          )}
          {dono && (
            <>
              <dt>Teto da chave</dt>
              <dd>
                {dolares(c.monthly_limit_usd_micros)} por mês{' '}
                <button className="link-bt" type="button" aria-haspopup="dialog" disabled={ocupado} onClick={() => acoes.aoTeto(k)}>
                  Mudar
                </button>
              </dd>
            </>
          )}
          {dono && k === 'anthropic' && (
            <>
              <dt>Se a chave cair</dt>
              <dd>
                {fraseDaReserva(c)}{' '}
                {c.liame_fallback ? (
                  <button className="link-bt" type="button" disabled={ocupado} aria-busy={acoes.ocupado === 'reserva'} onClick={() => acoes.aoMudarReserva(false)}>
                    {acoes.ocupado === 'reserva' ? 'Desligando…' : 'Desligar'}
                  </button>
                ) : acoes.reservaPedida ? (
                  <ConfirmaNaLinha
                    texto={TEXTO_PARA_LIGAR_A_RESERVA}
                    rotulo="Ligar a reserva"
                    rotuloOcupado="Ligando…"
                    voltar="Deixar desligada"
                    ocupado={acoes.ocupado === 'reserva'}
                    aoConfirmar={() => acoes.aoMudarReserva(true)}
                    aoCancelar={() => acoes.aoPedirReserva(false)}
                  />
                ) : (
                  <button className="link-bt" type="button" id={`ch-reserva-${k}`} disabled={ocupado} onClick={() => acoes.aoPedirReserva(true)}>
                    Mudar
                  </button>
                )}
              </dd>
            </>
          )}
        </dl>
        {dono && modo === 'lite' && (
          <button className="detalhes-bt" type="button" aria-expanded={aberto} aria-controls={`${ids}-det`} onClick={() => setAberto((x) => !x)}>
            {aberto ? 'Ocultar detalhes' : 'Ver detalhes'}
            <Icone nome="chevron-down" pequeno />
          </button>
        )}
        {dono && (
          <div id={`${ids}-det`} className="ch-det" hidden={!detalhado}>
            <p className="eixo-nota">{p.conferir}</p>
            {c.failure_code && (
              <p className="eixo-nota">
                <b>O que o provedor respondeu:</b> <code>{c.failure_code}</code>
              </p>
            )}
            <p className="eixo-nota">
              <b>Na auditoria:</b> <code>ia_chave.informar</code>, <code>ia_chave.conferir</code>
              {caida ? (
                <>
                  , <code>ia_chave.caiu</code>
                </>
              ) : null}
              , com o provedor e os 4 últimos caracteres; nunca a chave.
            </p>
          </div>
        )}
        {dono && c.status === 'sem_credito' && (
          <p className="eixo-nota">
            Conferir a chave não prova o crédito: nenhum provedor diz o saldo pela API. &quot;Tentar de novo agora&quot; confere a chave e a devolve ao uso; a próxima tarefa da IA
            mostra se a conta já tem crédito. Se não tiver, a chave cai de novo, e você recebe outro aviso.
          </p>
        )}
      </>
    );
    if (dono) {
      const conferir = (
        <button
          className={`btn btn--sm${caida ? ' btn--primary' : ''}`}
          type="button"
          disabled={ocupado}
          aria-busy={conferindo}
          onClick={() => acoes.aoConferir(k)}
        >
          <Icone nome="refresh" pequeno />
          {conferindo ? 'Conferindo…' : c.status === 'sem_credito' ? 'Tentar de novo agora' : 'Conferir de novo'}
        </button>
      );
      botoes = (
        <>
          {conferir}
          <button className="btn btn--sm" type="button" aria-haspopup="dialog" disabled={ocupado} onClick={() => acoes.aoTrocar(k)}>
            <Icone nome="swap" pequeno />
            Trocar
          </button>
          <button className="btn btn--sm btn--perigo" type="button" aria-haspopup="dialog" disabled={ocupado} onClick={() => acoes.aoApagar(k)}>
            <Icone nome="trash" pequeno />
            Apagar
          </button>
        </>
      );
    }
  }

  return (
    <li className={`ch-prov${caida ? ' ch-prov--caiu' : ''}`}>
      <span className="ch-prov-ic" aria-hidden="true">
        <Icone nome={p.icone} />
      </span>
      <div className="ch-prov-cab">
        <span className="ch-prov-txt">
          <b>{p.nome}</b>
          <span>{p.faz}</span>
        </span>
        <span className="ch-prov-sit">
          <span className={`st ${sit.classe}`}>
            <span className="dot" />
            {sit.rotulo}
          </span>
          {fim && <span className="ch-fim mono">{fim}</span>}
        </span>
      </div>
      <div className="ch-prov-corpo">
        {corpo}
        {botoes && <div className="ch-acoes">{botoes}</div>}
      </div>
    </li>
  );
}

export function CartaoChaveDeIa({ dados, modo, agora, acoes, aviso }: Props) {
  const ids = useId();
  const dono = dados.can_manage;
  const alguma = dados.providers.some((x) => x.credential !== null);
  return (
    <section className="card ch-cartao" id="chave-de-ia" aria-labelledby={`${ids}-t`}>
      <div className="card-cab">
        <div>
          <h2 id={`${ids}-t`}>Chave de IA da empresa</h2>
          <p className="card-sub">{subtituloDoCartao(dono)}</p>
        </div>
        {dono ? (
          <span className="st st--info">Só o Dono</span>
        ) : (
          <span className="st st--espera">
            <Icone nome="eye-off" pequeno />
            Só a situação
          </span>
        )}
      </div>
      {aviso && (
        <p className={aviso.tipo === 'ok' ? 'aut-txt' : 'aut-txt aut-txt--perigo'} role={aviso.tipo === 'ok' ? 'status' : 'alert'}>
          {aviso.tipo === 'erro' && <Icone nome="alert-circle" pequeno />}
          <span>{aviso.texto}</span>
        </p>
      )}
      <ul className="ch-provs">
        {dados.providers.map((linha) => (
          <LinhaDoProvedor key={linha.provider} linha={linha} dados={dados} modo={modo} agora={agora} acoes={acoes} />
        ))}
      </ul>
      <p className="eixo-nota">
        {alguma ? 'Com a sua chave, o Liame usa os mesmos modelos que avaliou. ' : ''}
        {dono
          ? 'A chave fica guardada no cofre do Liame; depois de guardada, ninguém a vê de novo, nem você: só os 4 últimos caracteres.'
          : 'A chave e os 4 últimos caracteres não aparecem para você.'}
      </p>
    </section>
  );
}
