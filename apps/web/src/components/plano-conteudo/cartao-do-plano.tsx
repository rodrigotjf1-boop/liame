'use client';

import type { ContentPlan, ContentPlanNiche, ContentPlansResponse } from '@liame/contracts';
import Link from 'next/link';
import { type ReactNode, type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { ddmm } from '@/components/agenda/textos';
import { useAvisar } from '@/components/ui/avisos';
import { ConfirmaNaLinha } from '@/components/ui/confirma-na-linha';
import { Icone } from '@/components/ui/icone';
import { useAgora } from '@/lib/agora';
import { api, chamar, mensagemDe, type Problema } from '@/lib/api';
import { disparar } from '@/lib/disparar';
import { quandoComHora } from '@/lib/formato';
import { andamentoDasContas } from './contas-de-referencia-textos';
import { DialogoPlanejar } from './dialogo-planejar';
import { metaNaLinha } from './meta-textos';
import { CartaoSugestoes } from './sugestoes-de-campanha';
import { type EstadoDoCartao, estadoDoCartao, fraseDoProposto, linhaDoUltimo, nomeDoObjetivo, periodoEmPalavras } from './textos';

// O cartão do plano de conteúdo na Agenda (P47, estados 4, 10, 11, 12 e 17; D-PC-1, D-PC-19 e D-PC-20): sem plano, o
// botão "Planejar conteúdo"; o Estrategista montando; o calendário esperando a aprovação, que leva à página do calendário;
// o aprovado; o pedido que falhou, com o motivo e "Pedir de novo". Lê `GET /v1/content/plans` da marca aberta. Com a função
// `plano_conteudo` desligada pela Liame, o cartão não aparece e a Agenda fica como sempre foi. Com contas de referência no
// plano montando (PC16, parte 1), a linha do andamento da leitura delas, pelo detalhe do plano.

/** Enquanto o Estrategista monta, a lista é lida de novo a cada 30 segundos (a fila dele roda a cada minuto). */
const RELER_MONTANDO_MS = 30_000;

type Carga = { tipo: 'carregando' } | { tipo: 'ok'; marca: string; r: ContentPlansResponse } | { tipo: 'erro'; marca: string; problema: Problema };

type Props = {
  brandId: string;
  /** Hoje no fuso da empresa (`AAAA-MM-DD`). */
  hoje: string;
  podeOperar: boolean;
  podeAprovar: boolean;
  podeVerMarca: boolean;
  /** Vê Fotos (`fotos.ver`): a gaveta do pedido lê a situação do DMS Graph para o custo dos ajustes com IA. */
  podeVerFotos?: boolean;
  /** O título da Agenda, para onde o foco vai quando quem abriu a gaveta sumiu. */
  reserva: RefObject<HTMLElement | null>;
  /**
   * A função `plano_conteudo` da marca, como a lista dos planos diz (PC7, parte 2): a Agenda oferece o carrossel no novo
   * post só com ela ligada (o servidor confere a mesma função, com o mesmo contexto, ao criar o carrossel).
   */
  aoSaberDaFuncao?: (marca: string, ligada: boolean) => void;
};

export function CartaoDoPlano({ brandId, hoje, podeOperar, podeAprovar, podeVerMarca, podeVerFotos = false, reserva, aoSaberDaFuncao }: Props) {
  const avisar = useAvisar();
  const [carga, setCarga] = useState<Carga>({ tipo: 'carregando' });
  const [tentativa, setTentativa] = useState(0);
  const [pedido, setPedido] = useState<{ base: ContentPlan | null } | null>(null);
  const [cancelando, setCancelando] = useState<'perguntando' | 'indo' | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const focarTitulo = useRef(false);
  /** Quem desistiu de cancelar volta ao botão "Cancelar o pedido" (o `ConfirmaNaLinha` deixa isso com quem chama). */
  const focarCancelar = useRef(false);
  const seq = useRef(0);
  const agora = useAgora(60_000, carga);

  const ler = useCallback(async (marca: string, silencioso: boolean) => {
    const id = ++seq.current;
    if (!silencioso) setCarga((c) => (c.tipo === 'ok' && c.marca === marca ? c : { tipo: 'carregando' }));
    const r = await chamar(() => api.GET('/v1/content/plans', { params: { query: { brand_id: marca } } }));
    // Só a leitura mais nova vale (trocar de marca no meio não mistura os planos).
    if (id !== seq.current) return;
    setCarga(r.ok ? { tipo: 'ok', marca, r: r.data } : { tipo: 'erro', marca, problema: r.problema });
  }, []);

  useEffect(() => {
    disparar(ler(brandId, false));
  }, [brandId, tentativa, ler]);

  const dados = carga.tipo === 'ok' && carga.marca === brandId ? carga.r : null;
  const estado = dados ? estadoDoCartao(dados) : null;
  const montando = estado?.tipo === 'montando';

  // As sugestões de campanha (PC9, parte 2; D-PC-52): com o plano aprovado, a linha "Sugestões de campanha · N" no
  // cartão leva ao cartão delas no calendário; sem a leitura (ou sem nenhuma aberta), a linha não aparece.
  const [sugestoes, setSugestoes] = useState<{ marca: string; n: number } | null>(null);
  const aprovado = estado?.tipo === 'aprovado';
  useEffect(() => {
    if (!aprovado) return;
    let vale = true;
    disparar(
      chamar(() => api.GET('/v1/content/campaign-suggestions', { params: { query: { brand_id: brandId } } })).then((r) => {
        if (vale && r.ok) setSugestoes({ marca: brandId, n: r.data.availability.status === 'disponivel' ? r.data.items.length : 0 });
      }),
    );
    return () => {
      vale = false;
    };
  }, [aprovado, brandId]);

  useEffect(() => {
    if (dados) aoSaberDaFuncao?.(brandId, dados.availability.status === 'disponivel');
  }, [dados, brandId, aoSaberDaFuncao]);

  useEffect(() => {
    if (!montando) return;
    const t = setInterval(() => disparar(ler(brandId, true)), RELER_MONTANDO_MS);
    return () => clearInterval(t);
  }, [montando, brandId, ler]);

  // O andamento das contas de referência (PC16, parte 1): só no plano montando que tem contas, o detalhe dele é lido junto
  // com a lista (a cada leitura dela); só a resposta mais nova vale (V64).
  const comContas = estado?.tipo === 'montando' && estado.plano.reference_accounts?.length ? estado.plano.id : null;
  const [nicho, setNicho] = useState<{ plano: string; n: ContentPlanNiche | null } | null>(null);
  useEffect(() => {
    if (!comContas) return;
    let vale = true;
    disparar(
      chamar(() => api.GET('/v1/content/plans/{id}', { params: { path: { id: comContas } } })).then((r) => {
        if (vale && r.ok) setNicho({ plano: comContas, n: r.data.niche ?? null });
      }),
    );
    return () => {
      vale = false;
    };
  }, [comContas, dados]);

  // O foco vai ao título do cartão quando o estado muda por ação da pessoa (pediu, cancelou): depois do desenho (V27).
  useEffect(() => {
    if (focarCancelar.current && cancelando === null) {
      focarCancelar.current = false;
      document.querySelector<HTMLElement>('[data-p47-cancelar]')?.focus();
    }
    if (!focarTitulo.current || !estado) return;
    focarTitulo.current = false;
    titulo.current?.focus({ preventScroll: true });
  });

  function pediu(plano: ContentPlan) {
    focarTitulo.current = true;
    setCarga((c) => (c.tipo === 'ok' && c.marca === brandId ? { ...c, r: { ...c.r, plans: [plano, ...c.r.plans.filter((p) => p.id !== plano.id)].slice(0, 10) } } : c));
    avisar('Plano pedido. O Estrategista está montando o calendário; ele aparece aqui quando estiver pronto.');
  }

  async function cancelar(plano: ContentPlan) {
    setCancelando('indo');
    const r = await chamar(() => api.POST('/v1/content/plans/{id}/cancel', { params: { path: { id: plano.id } } }));
    setCancelando(null);
    if (!r.ok) {
      avisar(mensagemDe(r.problema), { tipo: 'perigo' });
      disparar(ler(brandId, true));
      return;
    }
    focarTitulo.current = true;
    setCarga((c) => (c.tipo === 'ok' && c.marca === brandId ? { ...c, r: { ...c.r, plans: c.r.plans.map((p) => (p.id === plano.id ? r.data : p)) } } : c));
    avisar('Pedido cancelado. Nada foi publicado.');
  }

  if (carga.tipo === 'erro' && carga.marca === brandId) {
    return (
      <section className="p47-plano p47-plano--erro" aria-labelledby="p47-plano-t">
        <div className="faixa faixa--perigo" role="alert">
          <div className="faixa-ic" aria-hidden="true">
            <Icone nome="alert-circle" />
          </div>
          <div className="faixa-txt">
            <b id="p47-plano-t">Não deu para ler o plano de conteúdo</b>
            <span>{mensagemDe(carga.problema)} Os posts da Agenda seguem iguais.</span>
          </div>
          <button className="btn btn--sm" type="button" onClick={() => setTentativa((t) => t + 1)}>
            <Icone nome="refresh" pequeno />
            Tentar de novo
          </button>
        </div>
      </section>
    );
  }
  if (!estado || estado.tipo === 'desligado') return null;

  const vigente = estado.tipo === 'aprovado' ? estado.plano : estado.tipo === 'sem-plano' ? null : estado.vigente;
  return (
    <>
      <CartaoDoPlanoVista
        estado={estado}
        podeOperar={podeOperar}
        podeAprovar={podeAprovar}
        agora={agora}
        titulo={titulo}
        pedindo={pedido !== null}
        cancelando={cancelando}
        aoPlanejar={(base) => setPedido({ base })}
        aoCancelar={(plano) => (cancelando === 'perguntando' ? disparar(cancelar(plano)) : setCancelando('perguntando'))}
        aoDesistir={() => {
          focarCancelar.current = true;
          setCancelando(null);
        }}
        sugestoes={sugestoes && sugestoes.marca === brandId ? sugestoes.n : 0}
        nicho={comContas && nicho?.plano === comContas ? nicho.n : null}
      />
      {/* Sem plano em andamento, as sugestões de campanha ficam na própria Agenda (D-PC-52). */}
      {estado.tipo !== 'aprovado' && <CartaoSugestoes key={`sugestoes-${brandId}`} brandId={brandId} hoje={hoje} reserva={reserva} />}
      {pedido && (
        <DialogoPlanejar
          key={`planejar-${pedido.base?.id ?? 'novo'}`}
          brandId={brandId}
          hoje={hoje}
          vigente={vigente}
          base={pedido.base}
          podeVerMarca={podeVerMarca}
          podeVerFotos={podeVerFotos}
          criacaoIa={dados?.creation_ai === true}
          storiesLigados={dados?.stories_enabled === true}
          formasLigadas={dados?.forms_and_direction === true}
          ultimo={dados?.plans[0] ?? null}
          reserva={reserva}
          aoFechar={() => setPedido(null)}
          aoPedir={pediu}
        />
      )}
    </>
  );
}

type PropsDaVista = {
  estado: Exclude<EstadoDoCartao, { tipo: 'desligado' }>;
  podeOperar: boolean;
  podeAprovar: boolean;
  agora: Date;
  titulo?: RefObject<HTMLHeadingElement | null>;
  pedindo?: boolean;
  cancelando?: 'perguntando' | 'indo' | null;
  aoPlanejar?: (base: ContentPlan | null) => void;
  aoCancelar?: (plano: ContentPlan) => void;
  aoDesistir?: () => void;
  /** As sugestões de campanha abertas (PC9, parte 2): com alguma, a linha no cartão do plano aprovado. */
  sugestoes?: number;
  /** A leitura das contas de referência do plano montando (PC16, parte 1), pelo detalhe; nula antes dele. */
  nicho?: ContentPlanNiche | null;
};

/** O cartão já com o estado (também para os testes). */
export function CartaoDoPlanoVista({ estado, podeOperar, podeAprovar, agora, titulo, pedindo = false, cancelando = null, aoPlanejar, aoCancelar, aoDesistir, sugestoes = 0, nicho = null }: PropsDaVista) {
  const botaoPlanejar = (rotulo: string, primario: boolean, base: ContentPlan | null = null) =>
    podeOperar ? (
      <button className={`btn btn--sm${primario ? ' btn--primary' : ''}`} type="button" aria-haspopup="dialog" aria-expanded={pedindo} onClick={() => aoPlanejar?.(base)}>
        <Icone nome="calendar" pequeno />
        {rotulo}
      </button>
    ) : null;
  const verCalendario = (plano: ContentPlan, primario: boolean) => (
    <Link className={`btn btn--sm${primario ? ' btn--primary' : ''}`} href={`/agenda/plano?plano=${plano.id}`}>
      Ver o calendário
      <Icone nome="arrow-right" pequeno />
    </Link>
  );
  // O plano pedido pelo Mister (P55): o nome de quem pediu no Regem; o plano fica no Liame em nome de quem ligou a função.
  const quemPediu = (p: ContentPlan) =>
    p.mister_request ? (
      <>
        Pedido pelo Mister, por <b>{p.mister_request.requester_name}</b>, {quandoComHora(p.mister_request.requested_at, agora)}.
      </>
    ) : (
      <>
        Pedido por {p.requested_by ?? 'alguém da equipe'}, {quandoComHora(p.created_at, agora)}.
      </>
    );
  const vigenteLinha = (v: ContentPlan | null) =>
    v ? (
      <p className="p47-nota">
        <Icone nome="check-circle" pequeno />
        <span>O plano aprovado até {ddmm(v.to)} continua valendo.</span>
      </p>
    ) : null;
  const resumo = (p: ContentPlan) =>
    p.summary ? (
      <p className="p47-ia">
        <Icone nome="sparkles" pequeno />
        <span>
          <b>O que o Estrategista propõe:</b> {p.summary}
        </span>
      </p>
    ) : null;

  let cab: ReactNode;
  let corpo: ReactNode = null;
  let acoes: ReactNode = null;
  switch (estado.tipo) {
    case 'sem-plano': {
      const ultimo = linhaDoUltimo(estado.ultimo);
      cab = (
        <>
          <h2 id="p47-plano-t" ref={titulo} tabIndex={-1}>
            <Icone nome="calendar" />
            Plano de conteúdo
          </h2>
          <p className="p47-plano-sub">
            {podeOperar
              ? 'Peça um plano de uma semana a um mês: o Liame olha o seu Instagram, as suas fotos, as datas e o cardápio e monta o calendário. Nada sai sem a sua aprovação.'
              : 'Quem cria os posts pede o plano de conteúdo: de uma semana a um mês, montado pelo Liame a partir do Instagram, das fotos, das datas e do cardápio.'}
          </p>
        </>
      );
      if (ultimo) corpo = <p className="p47-nota">{ultimo}</p>;
      acoes = botaoPlanejar('Planejar conteúdo', true);
      break;
    }
    case 'montando': {
      const p = estado.plano;
      cab = (
        <>
          <h2 id="p47-plano-t" ref={titulo} tabIndex={-1}>
            <span className="girando" aria-hidden="true" />O Estrategista está montando o plano
          </h2>
          <p className="p47-plano-sub">
            {nomeDoObjetivo(p.objective)}, {periodoEmPalavras(p)}. Leva alguns minutos: você pode sair desta tela, e o calendário aparece aqui quando estiver pronto.
          </p>
        </>
      );
      corpo = (
        <>
          <p className="p47-nota">
            <Icone nome="clock" pequeno />
            <span>{quemPediu(p)}</span>
          </p>
          {p.reference_accounts?.length ? (
            <p className="p47-nota" data-p51-contas-andamento>
              <Icone nome="search" pequeno />
              <span>{andamentoDasContas(p.reference_accounts, nicho)}</span>
            </p>
          ) : null}
          {vigenteLinha(estado.vigente)}
        </>
      );
      if (podeOperar) {
        acoes =
          cancelando === null ? (
            <button className="btn btn--sm btn--ghost" type="button" data-p47-cancelar onClick={() => aoCancelar?.(p)}>
              Cancelar o pedido
            </button>
          ) : (
            <ConfirmaNaLinha
              texto="Cancelar o pedido? Nada foi publicado."
              rotulo="Cancelar o pedido"
              rotuloOcupado="Cancelando…"
              voltar="Manter"
              ocupado={cancelando === 'indo'}
              aoConfirmar={() => aoCancelar?.(p)}
              aoCancelar={() => aoDesistir?.()}
            />
          );
      }
      break;
    }
    case 'proposto': {
      const p = estado.plano;
      const f = fraseDoProposto(podeAprovar, podeOperar);
      cab = (
        <>
          <h2 id="p47-plano-t" ref={titulo} tabIndex={-1}>
            <Icone nome="check-circle" />
            {f.titulo}
          </h2>
          <p className="p47-plano-sub">
            {nomeDoObjetivo(p.objective)}, {periodoEmPalavras(p)}. {f.texto}
          </p>
        </>
      );
      corpo = (
        <>
          {p.mister_request && (
            <p className="p47-nota" data-p55-mister>
              <Icone nome="info" pequeno />
              <span>{quemPediu(p)}</span>
            </p>
          )}
          {resumo(p)}
          {vigenteLinha(estado.vigente)}
        </>
      );
      acoes = verCalendario(p, true);
      break;
    }
    case 'aprovado': {
      const p = estado.plano;
      cab = (
        <>
          <h2 id="p47-plano-t" ref={titulo} tabIndex={-1}>
            <Icone nome="calendar" />
            Plano de conteúdo · {ddmm(p.from)} a {ddmm(p.to)}{' '}
            <span className="st st--concluido">
              <span className="dot" />
              Aprovado
            </span>
          </h2>
          <p className="p47-plano-sub">
            {nomeDoObjetivo(p.objective)}, {periodoEmPalavras(p)}.{metaNaLinha(p.goal)}
            {p.approved_at ? ` Aprovado ${quandoComHora(p.approved_at, agora)}.` : ''}
          </p>
        </>
      );
      corpo = resumo(p);
      acoes = (
        <>
          {verCalendario(p, false)}
          {sugestoes > 0 && (
            <Link className="btn btn--sm" href={`/agenda/plano?plano=${p.id}#sugestoes`} data-p50-ir-sug>
              <Icone nome="megaphone" pequeno />
              Sugestões de campanha · {sugestoes}
            </Link>
          )}
          {botaoPlanejar('Planejar o próximo', false)}
        </>
      );
      break;
    }
    case 'falhou': {
      const p = estado.plano;
      cab = (
        <>
          <h2 id="p47-plano-t" ref={titulo} tabIndex={-1}>
            <Icone nome="alert-circle" />
            Não deu para montar o plano
          </h2>
          <p className="p47-plano-sub">
            {p.error ?? 'O Estrategista não conseguiu montar o calendário.'} Nada foi publicado nem marcado.
          </p>
        </>
      );
      corpo = (
        <>
          <p className="p47-nota">
            <Icone nome="info" pequeno />
            <span>
              O pedido: {nomeDoObjetivo(p.objective)}, {periodoEmPalavras(p)}. {quemPediu(p)}
            </span>
          </p>
          {vigenteLinha(estado.vigente)}
        </>
      );
      acoes = botaoPlanejar('Pedir de novo', true, p);
      break;
    }
  }

  return (
    <section className={`p47-plano p47-plano--${estado.tipo}`} aria-labelledby="p47-plano-t">
      <div className="p47-plano-cab">
        <div>{cab}</div>
        {acoes && <div className="p47-acoes">{acoes}</div>}
      </div>
      {corpo}
    </section>
  );
}
