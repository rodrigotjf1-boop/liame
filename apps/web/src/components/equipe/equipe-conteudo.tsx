'use client';

import type { AiCredentialsResponse, AutonomyResponse, TeamMember, TeamResponse, TeamShadowResponse } from '@liame/contracts';
import Link from 'next/link';
import type { ReactNode, Ref } from 'react';
import { faixasDaQueda, faixasDoTeto } from '@/components/contas/chave-de-ia-textos';
import { BEBIDA_NO_CRIATIVO_PRO, type BebidaNaEquipe, bebidaNaEquipe, MENSAGENS_SEM_BEBIDA, SOCIAL_SEM_BEBIDA } from '@/components/criativos/bebida-textos';
import { Faixa } from '@/components/ui/faixa';
import { Icone } from '@/components/ui/icone';
import type { Modo } from '@/lib/modo';
import type { Historico } from './bloco-historico';
import { type AcoesDosModelos, DetalheDosModelos } from './bloco-modelos';
import type { AcoesDaProntidao } from './bloco-prontidao';
import { type AcoesDoMembro, DetalheDaProximaFase, DetalheDoMembro, Voltar } from './detalhe';
import { type CargaDosModelos, resumoDosModelos } from './modelos-textos';
import { Avatar, ConfirmaNaLinha, SeloDaSituacao } from './pecas';
import { gestorNaLista, type QuemVeAFicha, rodadaDoGestor, SUBTITULO_DA_EQUIPE, temModoAprovacao } from './aprovacao-textos';
import { atividadeDo, avisosDa, ehMembro, FICHAS, gruposDa, mesDe, PROXIMAS_FASES, seloDaIa } from './textos';
import { UsoPorChave } from './uso-por-chave';

// "Sua equipe" (mockups/prototipo-equipe.html, P7 aprovado em 03/10/2026): a lista dos funcionários e o detalhe do
// escolhido. Desenhado só com o que chega por parâmetro: o mesmo componente serve ao navegador e aos testes.

export interface AcoesDoTopo {
  /** `parar` ou `retomar` enquanto a chamada está em andamento. */
  ocupado: string | null;
  /** A parada espera a confirmação. */
  parando: boolean;
  aoPedirParada: (pedir: boolean) => void;
  aoParar: () => void;
  aoRetomar: () => void;
}

interface Props {
  t: TeamResponse;
  autonomia: AutonomyResponse | null;
  sombra: TeamShadowResponse | null;
  /** O que cada funcionário fez, pelo que já foi pedido à API. */
  historicos: Record<string, Historico>;
  /** O funcionário escolhido: um da equipe ou um das fases seguintes. */
  escolhido: string;
  /** Numa coluna só (telas estreitas): mostra o detalhe no lugar da lista. */
  mostraDetalhe: boolean;
  modo: Modo;
  agora: Date;
  nomeDaMarca: string;
  /**
   * O anúncio de bebida da marca (A4, X10; P53): com ele, o Criativo, o Gestor de tráfego e o Social media ganham a
   * linha do que fazem com a bebida, e a lista ganha a nota das mensagens. Sem ele (nulo), a tela fica como antes.
   */
  bebida?: BebidaNaEquipe | null;
  seletor?: ReactNode;
  tituloRef?: Ref<HTMLHeadingElement>;
  topo: AcoesDoTopo;
  membro: AcoesDoMembro;
  prontidao: AcoesDaProntidao;
  /** Quem vê a tela: se é o dono e se pode pedir ações (a frase da rodada do Gestor depende disso). */
  quem: QuemVeAFicha;
  /**
   * Os modelos de IA da empresa (só no Pro; A3, I13): a entrada "Modelos de IA" aparece com a função
   * `escolha_de_modelo` ligada. Sem esta propriedade, a tela fica como antes.
   */
  modelos?: { carga: CargaDosModelos; acoes: AcoesDosModelos };
  /**
   * A chave de IA da empresa (A7, W15f; P52): com a função `chave_ia` ligada, a faixa da chave que caiu, a do teto dela e
   * o uso pelas duas chaves. Sem esta propriedade (ou sem acesso), a tela fica como antes.
   */
  chaves?: AiCredentialsResponse | null;
  aoEscolher: (chave: string) => void;
  aoVoltar: () => void;
}

function Grupo({ rotulo, quantos, children }: { rotulo: string; quantos: number; children: ReactNode }) {
  if (!quantos) return null;
  return (
    <div className="eqp-grupo">
      <p className="eqp-grupo-rot rotulo-marca">
        <span>{rotulo}</span>
        <span>{quantos}</span>
      </p>
      <ul className="eqp-itens">{children}</ul>
    </div>
  );
}

export function EquipeConteudo({
  t,
  autonomia,
  sombra,
  historicos,
  escolhido,
  mostraDetalhe,
  modo,
  agora,
  nomeDaMarca,
  bebida,
  seletor,
  tituloRef,
  topo,
  membro,
  prontidao,
  quem,
  modelos,
  chaves,
  aoEscolher,
  aoVoltar,
}: Props) {
  const naBebida = bebida ? bebidaNaEquipe(bebida) : null;
  /** A linha da bebida de cada funcionário (P53): o Criativo, o Gestor de tráfego (só com o caminho aberto) e o Social media. */
  const linhaDaBebida = (chave: string): string | null => {
    if (!naBebida) return null;
    if (chave === 'criativo') return naBebida.criativo;
    if (chave === 'trafego') return naBebida.gestor;
    if (chave === 'social') return SOCIAL_SEM_BEBIDA;
    return null;
  };
  // "Modelos de IA" só no Pro e com a função ligada; a carga que ainda não chegou ou falhou não mostra a entrada.
  const comModelos = modo === 'pro' && modelos?.carga.tipo === 'ok' && modelos.carga.dados.enabled ? modelos.carga.dados : null;
  const mes = mesDe(t.month.from);
  // Com o modo Aprovação (P11), o Gestor de tráfego aparece na lista com o que fez na rodada.
  const comAprovacao = temModoAprovacao(autonomia);
  const rodada = comAprovacao && autonomia ? rodadaDoGestor(sombra, autonomia.items, t, agora, quem) : null;
  const grupos = gruposDa(t, comAprovacao);
  const avisos = avisosDa(t, agora);
  const doEscolhido = t.members.find((m) => m.key === escolhido);

  const item = (m: TeamMember) => {
    if (!ehMembro(m.key)) return null;
    const f = FICHAS[m.key];
    const gestor = comAprovacao ? gestorNaLista(m, rodada) : null;
    const daBebida = linhaDaBebida(m.key);
    return (
      <li key={m.key}>
        <button className="eqp-item" type="button" id={`eqp-item-${m.key}`} aria-current={m.key === escolhido ? 'true' : undefined} onClick={() => aoEscolher(m.key)}>
          <Avatar icone={f.icone} apagado={m.status === 'desligado' || m.status === 'desligado_pela_liame'} />
          <span className="eqp-txt">
            <b>{f.nome}</b>
            <span>{gestor?.atividade ?? atividadeDo(m, mes, agora)}</span>
            {daBebida && <span className="eqp-bebida">{daBebida}</span>}
          </span>
          <SeloDaSituacao m={m} selo={gestor?.selo} />
        </button>
      </li>
    );
  };

  let parada: ReactNode = null;
  if (t.ai.enabled && t.can_stop) {
    if (t.stop?.by_company) {
      parada = (
        <button className="btn btn--sm btn--primary" type="button" id="eqp-bt-retomar" onClick={topo.aoRetomar} disabled={topo.ocupado !== null} aria-busy={topo.ocupado === 'retomar'}>
          <Icone nome="play" pequeno />
          {topo.ocupado === 'retomar' ? 'Retomando…' : 'Retomar a equipe'}
        </button>
      );
    } else if (!t.stop) {
      parada = topo.parando ? (
        <ConfirmaNaLinha
          texto="Para todos os funcionários de IA agora, em todas as marcas da empresa. As telas seguem funcionando."
          rotulo="Parar a equipe"
          rotuloOcupado="Parando…"
          ocupado={topo.ocupado === 'parar'}
          aoConfirmar={topo.aoParar}
          aoCancelar={() => topo.aoPedirParada(false)}
        />
      ) : (
        <button className="btn btn--sm btn--perigo" type="button" id="eqp-bt-parar" onClick={() => topo.aoPedirParada(true)} disabled={topo.ocupado !== null}>
          <Icone nome="pause" pequeno />
          Parar a equipe
        </button>
      );
    }
  }

  return (
    <>
      <div className="view-cab anima" style={{ ['--i' as string]: 0 }}>
        <div>
          <h1 id="h-equipe" ref={tituloRef} tabIndex={-1}>
            Sua equipe
          </h1>
          <p>
            {comAprovacao
              ? SUBTITULO_DA_EQUIPE
              : 'Cada funcionário é um assistente de IA, com cargo, limites e histórico. Nesta fase, ninguém mexe em campanha: quem cuida de anúncio trabalha em sombra, aprendendo com o que você faz.'}
          </p>
        </div>
        <div className="cab-acoes eqp-topo">
          {seletor}
          <span className="lite-chip">{seloDaIa(t)}</span>
          {modo === 'lite' && <span className="lite-chip">Modelos de IA: automático</span>}
          {parada}
        </div>
      </div>
      <div className="eqp">
        {avisos.map((a) => (
          <Faixa key={a.chave} tipo={a.tipo} icone={<Icone nome={a.icone} />} titulo={a.titulo} texto={a.texto} />
        ))}
        {chaves?.enabled &&
          [...faixasDaQueda(chaves, 'equipe', agora), ...faixasDoTeto(chaves)].map((f) => (
            <Faixa
              key={f.chave}
              tipo={f.tipo}
              icone={<Icone nome={f.icone} />}
              titulo={f.titulo}
              texto={f.texto}
              acao={
                chaves.can_manage ? (
                  <Link className={f.tipo === 'perigo' ? 'btn btn--sm btn--primary' : 'btn btn--sm'} href="/contas#chave-de-ia">
                    Resolver em Contas conectadas
                  </Link>
                ) : undefined
              }
            />
          ))}
        {chaves?.enabled && <UsoPorChave t={t} chaves={chaves} />}
        <div className={`eqp-grade${mostraDetalhe ? ' mostra-detalhe' : ''}`}>
          <nav className="card eqp-lista" aria-label="Funcionários">
            <Grupo rotulo="Trabalhando para você" quantos={grupos.ativos.length}>
              {grupos.ativos.map(item)}
            </Grupo>
            <Grupo rotulo="Em sombra" quantos={grupos.sombra.length}>
              {grupos.sombra.map(item)}
            </Grupo>
            <Grupo rotulo="Desligados" quantos={grupos.desligados.length}>
              {grupos.desligados.map(item)}
            </Grupo>
            <Grupo rotulo="Chegam nas próximas fases" quantos={PROXIMAS_FASES.length}>
              {PROXIMAS_FASES.map((f) => (
                <li key={f.chave}>
                  <button className="eqp-item" type="button" id={`eqp-item-${f.chave}`} aria-current={f.chave === escolhido ? 'true' : undefined} onClick={() => aoEscolher(f.chave)}>
                    <Avatar icone={f.icone} apagado />
                    <span className="eqp-txt">
                      <b>{f.nome}</b>
                      <span>{f.cargo}</span>
                    </span>
                    <span className="st st--off">Na fase {f.fase}</span>
                  </button>
                </li>
              ))}
            </Grupo>
            {comModelos && (
              // Como no P7: o grupo da configuração não leva contagem (não é gente da equipe).
              <div className="eqp-grupo">
                <p className="eqp-grupo-rot rotulo-marca">
                  <span>Configuração da equipe</span>
                </p>
                <ul className="eqp-itens">
                  <li>
                    <button className="eqp-item" type="button" id="eqp-item-modelos" aria-current={escolhido === 'modelos' ? 'true' : undefined} onClick={() => aoEscolher('modelos')}>
                      <Avatar icone="sparkles" />
                      <span className="eqp-txt">
                        <b>Modelos de IA</b>
                        <span>{resumoDosModelos(comModelos)}</span>
                      </span>
                    </button>
                  </li>
                </ul>
              </div>
            )}
          </nav>
          <article className="card eqp-det" id="eqp-det" aria-labelledby="eqp-det-t">
            {escolhido === 'modelos' && modo === 'pro' && modelos ? (
              <DetalheDosModelos carga={modelos.carga} acoes={modelos.acoes} voltar={<Voltar aoVoltar={aoVoltar} />} />
            ) : doEscolhido && ehMembro(doEscolhido.key) ? (
              <DetalheDoMembro
                m={doEscolhido}
                chave={doEscolhido.key}
                t={t}
                autonomia={autonomia}
                sombra={sombra}
                historico={historicos[doEscolhido.key] ?? { tipo: 'carregando' }}
                modo={modo}
                agora={agora}
                acoes={membro}
                prontidao={prontidao}
                quem={quem}
                aoVoltar={aoVoltar}
              />
            ) : (
              <DetalheDaProximaFase chave={escolhido} nomeDaMarca={nomeDaMarca} aoVoltar={aoVoltar} />
            )}
          </article>
        </div>
        {naBebida && (
          <p className="explica-nota eqp-bebida-nota">
            {naBebida.sub} {MENSAGENS_SEM_BEBIDA}
            {modo === 'pro' && bebida === 'ligado' ? ` ${BEBIDA_NO_CRIATIVO_PRO}` : ''}
          </p>
        )}
      </div>
    </>
  );
}
