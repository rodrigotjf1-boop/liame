'use client';

import type { MisterPlanRequestsResponse } from '@liame/contracts';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { usdDeMicros } from '@/components/equipe/textos';
import { useAvisar } from '@/components/ui/avisos';
import { Icone } from '@/components/ui/icone';
import { api, chamar } from '@/lib/api';
import { disparar } from '@/lib/disparar';
import { DialogoDesligarPedidosMister, DialogoPedidosMister } from './dialogo-pedidos-mister';
import { GavetaPedidosMister } from './gaveta-pedidos-mister';
import { ligadoPor, pedidosPorMes, PERMISSAO_NO_REGEM, SELO_DO_BLOCO, situacaoDoBloco } from './pedidos-mister-textos';

// "Pedidos de plano pelo Mister" (P55, aprovado em 21/12/2026), dentro do cartão da autorização do Regem: nasce desligado,
// por marca. Quem conecta as contas liga, desliga e muda os limites; quem só opera vê a regra e os pedidos. Some onde a
// função ainda não existe (`available` falso). O servidor confere o papel de novo.

type Carga = { tipo: 'carregando' } | { tipo: 'erro' } | { tipo: 'ok'; dados: MisterPlanRequestsResponse };

/** O esqueleto só aparece na leitura demorada: na conta sem a função, o bloco não pisca antes de sumir. */
const ESPERA_DO_ESQUELETO_MS = 400;

export type PropsDoBloco = {
  marcaId: string;
  agora: Date;
  /** Muda a cada leitura da tela: o bloco lê de novo, sem sumir com o que mostra. */
  versao: unknown;
  podeConectar: boolean;
  /** Vai à página do Regem, para um presidente liberar a permissão; nulo quando a autorização por clique não existe. */
  aoLiberar: (() => Promise<boolean>) | null;
};

export function BlocoPedidosMister({ marcaId, versao, agora, podeConectar, aoLiberar }: PropsDoBloco) {
  const [carga, setCarga] = useState<Carga>({ tipo: 'carregando' });
  const leitura = useRef(0);

  const carregar = useCallback(async () => {
    const n = ++leitura.current;
    const r = await chamar(() => api.GET('/v1/mister-plan-requests', { params: { query: { brand_id: marcaId } } }));
    // Só a leitura mais nova vale: a resposta atrasada não troca o que a pessoa acabou de salvar.
    if (n !== leitura.current) return;
    setCarga(r.ok ? { tipo: 'ok', dados: r.data } : { tipo: 'erro' });
  }, [marcaId]);

  useEffect(() => {
    disparar(carregar());
  }, [carregar, versao]);

  return (
    <PedidosMister
      carga={carga}
      agora={agora}
      podeConectar={podeConectar}
      aoLiberar={aoLiberar}
      aoTentar={async () => {
        setCarga({ tipo: 'carregando' });
        await carregar();
      }}
      aoMudar={(dados) => {
        // O salvo vale já; a leitura que estava no meio não o desfaz.
        leitura.current++;
        setCarga({ tipo: 'ok', dados });
      }}
    />
  );
}

type Props = {
  carga: Carga;
  agora: Date;
  podeConectar: boolean;
  aoLiberar: (() => Promise<boolean>) | null;
  aoTentar: () => Promise<void>;
  aoMudar: (d: MisterPlanRequestsResponse) => void;
};

/** O desenho do bloco, sem a leitura (os testes de desenho montam cada situação por aqui). */
export function PedidosMister({ carga, agora, podeConectar, aoLiberar, aoTentar, aoMudar }: Props) {
  const avisar = useAvisar();
  const id = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  const [aberto, setAberto] = useState<'ligar' | 'limites' | 'desligar' | 'pedidos' | null>(null);
  const [indo, setIndo] = useState(false);
  const [demorou, setDemorou] = useState(false);
  const carregando = carga.tipo === 'carregando';

  useEffect(() => {
    if (!carregando) return;
    const t = setTimeout(() => setDemorou(true), ESPERA_DO_ESQUELETO_MS);
    return () => clearTimeout(t);
  }, [carregando]);

  if (carga.tipo === 'ok' && !carga.dados.available) return null;
  if (carregando && !demorou) return null;

  async function liberar() {
    if (!aoLiberar) return;
    setIndo(true);
    // Indo, a página muda: o botão fica ocupado até lá.
    if (!(await aoLiberar())) setIndo(false);
  }

  const dados = carga.tipo === 'ok' ? carga.dados : null;
  const situacao = dados ? situacaoDoBloco(dados) : null;
  const selo = situacao ? SELO_DO_BLOCO[situacao] : null;
  const verPedidos =
    dados && dados.requests_total > 0 ? (
      <button className="btn btn--sm" type="button" aria-haspopup="dialog" onClick={() => setAberto('pedidos')}>
        Ver os pedidos ({dados.requests_total})
      </button>
    ) : null;
  const desligar = (
    <button className="btn btn--sm btn--perigo" type="button" aria-haspopup="dialog" onClick={() => setAberto('desligar')}>
      Desligar
    </button>
  );

  return (
    <section className="pm" aria-labelledby={id}>
      <div className="pm-dentro">
        <div className="pm-cab">
          <div>
            <h3 id={id} ref={titulo} tabIndex={-1}>
              Pedidos de plano pelo Mister
            </h3>
            <p>O presidente pede o próximo plano pelo WhatsApp, e o Liame monta. A aprovação continua aqui.</p>
          </div>
          {selo && <span className={`st st--${selo.tom}`}>{selo.rotulo}</span>}
        </div>

        {carregando && (
          <div className="pm-esq" role="status">
            <span className="sr-only">Lendo os pedidos pelo Mister</span>
            <span className="esqueleto" aria-hidden="true" />
            <span className="esqueleto" aria-hidden="true" />
            <span className="esqueleto" aria-hidden="true" />
          </div>
        )}

        {carga.tipo === 'erro' && (
          <>
            <p className="aut-txt aut-txt--perigo" role="alert">
              <Icone nome="alert-circle" pequeno />
              <span>
                <b>Não deu para ler agora.</b> Se estava ligado, continua ligado.
              </span>
            </p>
            <div className="pm-acoes">
              <button
                className="btn btn--sm"
                type="button"
                onClick={() => {
                  // O botão some durante a leitura: o foco fica no título do bloco, e o esqueleto aparece na hora.
                  titulo.current?.focus({ preventScroll: true });
                  setDemorou(true);
                  disparar(aoTentar());
                }}
              >
                Tentar de novo
              </button>
            </div>
          </>
        )}

        {dados && situacao === 'permissao' && (
          <>
            <p className="aut-txt aut-txt--atencao">
              <Icone nome="alert" pequeno />
              <span>
                <b>Falta liberar no Regem.</b> Um presidente precisa marcar &ldquo;{PERMISSAO_NO_REGEM}&rdquo;. Até lá, nenhum pedido chega.
              </span>
            </p>
            {podeConectar && (
              <div className="pm-acoes">
                {aoLiberar && (
                  <button className="btn btn--sm btn--primary" type="button" disabled={indo} aria-busy={indo} onClick={() => disparar(liberar())}>
                    {indo ? 'Indo ao Regem…' : 'Liberar no Regem'}
                  </button>
                )}
                {desligar}
              </div>
            )}
          </>
        )}

        {dados && situacao !== 'desligado' && (
          <dl className="pm-regras">
            <dt>Quem pode pedir</dt>
            <dd>Só um presidente no Regem</dd>
            <dt>Limite por plano</dt>
            <dd>
              <span className="mono">{usdDeMicros(String(dados.cost_limit_usd_micros))}</span> de IA. Acima disso, o pedido é feito aqui no Liame.
            </dd>
            <dt>Pedidos por mês</dt>
            <dd>{pedidosPorMes(dados)}</dd>
            <dt>Ligado por</dt>
            <dd>{ligadoPor(dados, agora)}</dd>
          </dl>
        )}

        {dados && situacao === 'desligado' && (podeConectar || verPedidos) && (
          <div className="pm-acoes">
            {podeConectar && (
              <button className="btn btn--sm btn--primary" type="button" aria-haspopup="dialog" onClick={() => setAberto('ligar')}>
                Ligar
              </button>
            )}
            {verPedidos}
          </div>
        )}

        {dados && situacao !== 'desligado' && (verPedidos || podeConectar) && (
          <div className="pm-acoes">
            {verPedidos}
            {podeConectar && (
              <button className="btn btn--sm" type="button" aria-haspopup="dialog" onClick={() => setAberto('limites')}>
                Mudar os limites
              </button>
            )}
            {podeConectar && situacao === 'ligado' && desligar}
          </div>
        )}

        {dados && !podeConectar && <p className="pm-nota">Para ligar, desligar ou mudar os limites, fale com quem administra as contas conectadas.</p>}
      </div>

      {dados && (aberto === 'ligar' || aberto === 'limites') && (
        <DialogoPedidosMister
          modo={aberto}
          dados={dados}
          vaiAoRegem={aberto === 'ligar' && dados.permission !== 'liberada' && aoLiberar !== null}
          reserva={titulo}
          aoFechar={() => setAberto(null)}
          aoSalvar={async (d) => {
            aoMudar(d);
            if (aberto === 'limites') return avisar('Limites salvos. Valem a partir do próximo pedido.');
            if (d.permission === 'liberada') return avisar('Ligado. Um presidente já pode pedir o próximo plano ao Mister.');
            avisar('Ligado. Falta o presidente liberar no Regem.');
            if (aoLiberar) await liberar();
          }}
        />
      )}
      {dados && aberto === 'desligar' && (
        <DialogoDesligarPedidosMister
          marcaId={dados.brand_id}
          reserva={titulo}
          aoFechar={() => setAberto(null)}
          aoDesligar={(d) => {
            aoMudar(d);
            avisar('Desligado. Se alguém pedir, o Mister responde que os pedidos estão desligados no Liame.');
          }}
        />
      )}
      {dados && aberto === 'pedidos' && <GavetaPedidosMister dados={dados} agora={agora} reserva={titulo} aoFechar={() => setAberto(null)} />}
    </section>
  );
}
