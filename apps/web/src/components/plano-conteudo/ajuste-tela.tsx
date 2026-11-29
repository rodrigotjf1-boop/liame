'use client';

import type { ContentPlanAdjustment, ContentPlanAdjustmentsResponse, ContentPlanDetailResponse, ContentPlanReportResponse } from '@liame/contracts';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useAvisar } from '@/components/ui/avisos';
import { Estado } from '@/components/ui/estado';
import { Icone } from '@/components/ui/icone';
import { useAgora } from '@/lib/agora';
import { api, chamar, mensagemDe, type Problema } from '@/lib/api';
import { disparar } from '@/lib/disparar';
import { useSessao } from '@/lib/sessao';
import { AjusteDoPlano, type CargaDoRelatorio } from './ajuste-do-plano';
import { erroDoAjuste, resumoDaDecisao } from './ajuste-textos';

// Agenda › Ajuste do plano (mockups/prototipo-plano-conteudo.html, P47 estado 25, aprovado em 28/11/2026; plano de conteúdo,
// PC8, parte 2; D-PC-22 e D-PC-28): o plano pelo endereço (`?plano=`, lido dentro de um Suspense, V47), com
// `GET /v1/content/plans/:id` (a marca, as semanas e os itens de agora), `GET /v1/content/plans/:id/adjustments` (os
// últimos ajustes) e `GET /v1/content/plans/:id/report` (o que a semana mostrou; a falha dele fica só na parte dele, V42).
// Quem vê o plano lê (`campanhas.ver`); quem aprova post decide (`acoes.aprovar`, D-PC-19): aprovar com um clique manda o
// `content_hash` do ajuste que está na tela (não pede a chave nem o código: o ajuste não publica nem gasta, D-PC-22), e
// recusar deixa o plano como está. Cada 409 vira uma frase e a página lê de novo.

type Carga =
  | { tipo: 'carregando' }
  | { tipo: 'ok'; id: string; d: ContentPlanDetailResponse; ajustes: ContentPlanAdjustmentsResponse }
  | { tipo: 'erro'; id: string; problema: Problema };

export function AjusteTela() {
  const { pode } = useSessao();
  const params = useSearchParams();
  const planoId = params.get('plano');
  const podeVer = pode('campanhas.ver');
  const podeAprovar = pode('acoes.aprovar');
  const avisar = useAvisar();
  const titulo = useRef<HTMLHeadingElement>(null);
  const [carga, setCarga] = useState<Carga>({ tipo: 'carregando' });
  const [tentativa, setTentativa] = useState(0);
  const [relatorio, setRelatorio] = useState<{ id: string; carga: CargaDoRelatorio } | null>(null);
  const [tentativaRelatorio, setTentativaRelatorio] = useState(0);
  const [ocupado, setOcupado] = useState<'aprovar' | 'recusar' | null>(null);
  const [confirmandoRecusa, setConfirmandoRecusa] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [mudou, setMudou] = useState(false);
  const seq = useRef(0);
  const seqRelatorio = useRef(0);
  /** O que recebe o foco depois do próximo desenho (V82: o botão que some ao ser clicado). */
  const focarEm = useRef<string | null>(null);
  const agora = useAgora(60_000, carga);

  // Cada chegada pelo endereço vale (V148): outro plano começa do zero, sem a decisão, o erro ou a faixa do anterior.
  const [idDoEndereco, setIdDoEndereco] = useState(planoId);
  if (planoId !== idDoEndereco) {
    setIdDoEndereco(planoId);
    setOcupado(null);
    setConfirmandoRecusa(false);
    setErro(null);
    setMudou(false);
    setRelatorio(null);
  }

  const ler = useCallback(async (id: string, silencioso: boolean) => {
    const vez = ++seq.current;
    if (!silencioso) setCarga((c) => (c.tipo === 'ok' && c.id === id ? c : { tipo: 'carregando' }));
    const [rp, ra] = await Promise.all([
      chamar(() => api.GET('/v1/content/plans/{id}', { params: { path: { id } } })),
      chamar(() => api.GET('/v1/content/plans/{id}/adjustments', { params: { path: { id } } })),
    ]);
    // Só a leitura mais nova vale (V64): a resposta de uma decisão também conta como a mais nova.
    if (vez !== seq.current) return;
    if (!rp.ok) return setCarga({ tipo: 'erro', id, problema: rp.problema });
    if (!ra.ok) return setCarga({ tipo: 'erro', id, problema: ra.problema });
    setCarga({ tipo: 'ok', id, d: rp.data, ajustes: ra.data });
  }, []);

  const lerRelatorio = useCallback(async (id: string) => {
    const vez = ++seqRelatorio.current;
    setRelatorio((r) => (r?.id === id && r.carga.tipo === 'ok' ? r : { id, carga: { tipo: 'carregando' } }));
    const r = await chamar(() => api.GET('/v1/content/plans/{id}/report', { params: { path: { id } } }));
    if (vez !== seqRelatorio.current) return;
    setRelatorio({ id, carga: r.ok ? { tipo: 'ok', r: r.data } : { tipo: 'erro', problema: r.problema } });
  }, []);

  // A volta pelo mesmo endereço (V148, ERR-159): com Cache Components, o Next guarda a página escondida com o estado dela; o
  // efeito, que o React recria a cada vez que ela volta a aparecer, fecha a recusa aberta e tira o erro e a faixa de antes.
  useEffect(() => {
    setConfirmandoRecusa(false);
    setErro(null);
    setMudou(false);
  }, [planoId]);

  useEffect(() => {
    if (podeVer && planoId) disparar(ler(planoId, false));
  }, [podeVer, planoId, tentativa, ler]);

  useEffect(() => {
    if (podeVer && planoId) disparar(lerRelatorio(planoId));
  }, [podeVer, planoId, tentativaRelatorio, lerRelatorio]);

  useEffect(() => {
    const alvo = focarEm.current;
    if (!alvo) return;
    focarEm.current = null;
    const el = alvo === 'titulo' ? titulo.current : document.querySelector<HTMLElement>(alvo);
    if (el) return el.focus({ preventScroll: alvo === 'titulo' });
    // O alvo ainda não foi desenhado: mais um quadro antes da reserva.
    requestAnimationFrame(() => (document.querySelector<HTMLElement>(alvo) ?? titulo.current)?.focus());
  });

  /** O ajuste que a decisão devolveu entra no lugar dele (vale como a leitura mais nova). */
  const aplicarAjuste = useCallback((a: ContentPlanAdjustment) => {
    seq.current += 1;
    setCarga((c) => (c.tipo === 'ok' && c.id === a.plan_id ? { ...c, ajustes: { ...c.ajustes, adjustments: c.ajustes.adjustments.map((x) => (x.id === a.id ? a : x)) } } : c));
  }, []);

  async function decidir(a: ContentPlanAdjustment, acao: 'aprovar' | 'recusar') {
    if (ocupado || !planoId) return;
    setOcupado(acao);
    setErro(null);
    const path = { id: a.plan_id, adjustmentId: a.id };
    const r =
      acao === 'aprovar'
        ? await chamar(() => api.POST('/v1/content/plans/{id}/adjustments/{adjustmentId}/approve', { params: { path }, body: { content_hash: a.content_hash } }))
        : await chamar(() => api.POST('/v1/content/plans/{id}/adjustments/{adjustmentId}/reject', { params: { path } }));
    setOcupado(null);
    setConfirmandoRecusa(false);
    if (r.ok) {
      aplicarAjuste(r.data);
      setMudou(false);
      focarEm.current = 'titulo';
      if (acao === 'aprovar') {
        const x = resumoDaDecisao(r.data);
        avisar(
          `Ajuste aprovado. ${x.entraram === 1 ? '1 mudança entrou' : `${x.entraram} mudanças entraram`} no calendário${x.fora ? `; ${x.fora} ${x.fora === 1 ? 'ficou' : 'ficaram'} de fora` : ''}. Nada foi publicado.`,
        );
        // Os itens mudaram: o calendário de agora (o formato, a hora, a ideia) para o "antes → depois".
        disparar(ler(planoId, true));
      } else {
        avisar('Ajuste recusado. O plano segue como está.');
      }
      return;
    }
    const e = erroDoAjuste(r.problema);
    setErro(e.texto);
    setMudou(e.mudou);
    focarEm.current = '[data-p47-ajuste-erro]';
    if (e.reler) disparar(ler(planoId, true));
  }

  const voltar = planoId ? `/agenda/plano?plano=${encodeURIComponent(planoId)}` : '/agenda';
  const cabecalhoSimples = (
    <div className="p47-cab">
      <div>
        <h1 id="h-ajuste" ref={titulo} tabIndex={-1}>
          Ajuste do plano
        </h1>
      </div>
    </div>
  );

  let corpo: ReactNode;
  if (!podeVer) {
    corpo = (
      <>
        {cabecalhoSimples}
        <div className="card">
          <Estado icone="lock" titulo="Esta tela é de quem acompanha as campanhas">
            O seu nível nesta empresa não mostra a Agenda nem o plano de conteúdo. Se precisar, peça ao dono da conta.
          </Estado>
        </div>
      </>
    );
  } else if (!planoId || (carga.tipo === 'erro' && carga.id === planoId && (carga.problema.status === 404 || carga.problema.status === 400))) {
    corpo = (
      <>
        {cabecalhoSimples}
        <div className="card">
          <Estado
            icone="calendar"
            titulo="Não encontramos este plano"
            acao={
              <div className="vazio-acoes">
                <Link className="btn" href="/agenda">
                  Ir para a Agenda
                </Link>
              </div>
            }
          >
            O endereço não leva a um plano desta empresa. O ajuste de cada semana fica no calendário de conteúdo, na Agenda.
          </Estado>
        </div>
      </>
    );
  } else if (carga.tipo === 'erro' && carga.id === planoId) {
    corpo = (
      <>
        {cabecalhoSimples}
        <div className="card">
          <Estado
            icone="alert-circle"
            titulo="Não deu para abrir o ajuste"
            perigo
            acao={
              <div className="vazio-acoes">
                <button className="btn" type="button" onClick={() => setTentativa((t) => t + 1)}>
                  <Icone nome="refresh" />
                  Tentar de novo
                </button>
              </div>
            }
          >
            {mensagemDe(carga.problema)} Nada foi perdido.
          </Estado>
        </div>
      </>
    );
  } else if (carga.tipo !== 'ok' || carga.id !== planoId) {
    corpo = (
      <>
        {cabecalhoSimples}
        <p className="lite-frase" role="status">
          Abrindo o ajuste…
        </p>
      </>
    );
  } else {
    corpo = (
      <AjusteDoPlano
        d={carga.d}
        ajustes={carga.ajustes.adjustments}
        relatorio={relatorio && relatorio.id === planoId ? relatorio.carga : { tipo: 'carregando' }}
        agora={agora}
        podeAprovar={podeAprovar}
        titulo={titulo}
        ocupado={ocupado}
        confirmandoRecusa={confirmandoRecusa}
        erro={erro}
        mudou={mudou}
        aoAprovar={(a) => disparar(decidir(a, 'aprovar'))}
        aoPerguntarRecusa={() => {
          setErro(null);
          setConfirmandoRecusa(true);
        }}
        aoRecusar={(a) => disparar(decidir(a, 'recusar'))}
        aoDesistirRecusa={() => {
          focarEm.current = '[data-p47-recusar-ajuste]';
          setConfirmandoRecusa(false);
        }}
        aoTentarRelatorio={() => setTentativaRelatorio((t) => t + 1)}
      />
    );
  }

  return (
    <section aria-labelledby="h-ajuste">
      <Link className="btn btn--sm btn--ghost p47-volta" href={voltar}>
        <Icone nome="chevron-left" pequeno />
        {planoId ? 'Calendário de conteúdo' : 'Agenda'}
      </Link>
      {corpo}
    </section>
  );
}
