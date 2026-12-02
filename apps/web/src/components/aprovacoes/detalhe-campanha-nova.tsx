'use client';

import type { ActionResponse, AdPieceResponse, BrandPhoto, NewCampaignOptionsResponse, NewCampaignResponse } from '@liame/contracts';
import Link from 'next/link';
import { type RefObject, useCallback, useEffect, useId, useState } from 'react';
import { Icone } from '@/components/ui/icone';
import { PreviaDoPost } from '@/components/criativos/campanha-do-reels';
import { PreviaDoAnuncio } from '@/components/criativos/gaveta-campanha-nova';
import {
  comMaiuscula,
  diaDoReels,
  ehVideo,
  FREQUENCIA_DO_ALCANCE,
  idDaCampanhaNova,
  bairrosEmAprovacoes,
  bairrosEscritos,
  kmEscrito,
  pessoasEscritas,
  linkDoGerenciador,
  OBJETIVOS,
  palavrasDoPost,
  passosDaCriacao,
  situacaoDaCampanha,
} from '@/components/criativos/campanha-nova-textos';
import { api, chamar, mensagemDe, type Problema } from '@/lib/api';
import type { Prova } from '@/lib/chave-de-acesso';
import { disparar } from '@/lib/disparar';
import { quandoComHora, reaisDeMicros } from '@/lib/formato';
import { useDetalhes } from '@/lib/modo';
import { porMil } from '@/components/plano-conteudo/sugestoes-textos';
import { BarraDaDecisao, type Decisao } from './barra-da-decisao';
import { cabecalhoDe, type Grupo, MOTIVOS_DA_RECUSA, politicaDe, prazoDe, resultadoDe, riscoDe, ROTULO_RISCO } from './textos';

// O pedido da campanha nova em Aprovações (A4, X5, parte 5; P42 aprovado em 11/11/2026; D-A4-44 e D-A4-45): criar
// pausada (a prévia do anúncio, quem assina, o raio e a verba), a criação passo a passo, criada e pausada (o que existe
// na Meta e "Pedir para ativar"), não criada (o motivo da Meta) e ativar (os limites; a volta é pausar). A situação e o
// que fazer vêm antes da prévia: no estreito, a prévia ocupa a tela.

type Props = {
  acao: ActionResponse;
  grupo: Grupo | null;
  agora: Date;
  podeDecidir: boolean;
  podeOperar: boolean;
  temApp: boolean;
  temChave?: boolean;
  /** As fotos das marcas dos pedidos (a mídia da campanha), quando quem vê pode ver as Fotos. */
  fotos: Map<string, BrandPhoto>;
  titulo: RefObject<HTMLHeadingElement | null>;
  campoCodigo: RefObject<HTMLInputElement | null>;
  aoVoltar: () => void;
  aoAprovar: (acao: ActionResponse, prova: Prova) => Promise<Decisao>;
  aoRecusar: (acao: ActionResponse, motivo: string) => Promise<Decisao>;
  /** Pede para ativar a campanha criada e pausada: devolve o problema, ou nulo quando o pedido foi criado. */
  aoPedirAtivar: (campanha: string) => Promise<Problema | null>;
};

type Lida =
  | { estado: 'lendo' }
  | { estado: 'ok'; c: NewCampaignResponse; peca: AdPieceResponse | null; quem: Pick<NewCampaignOptionsResponse, 'page' | 'instagram'> | null }
  | { estado: 'erro'; problema: Problema };

const MOTIVOS = MOTIVOS_DA_RECUSA.map((m) => ({ valor: m, rotulo: m }));
/** Enquanto a campanha está sendo criada, a tela pergunta de novo neste intervalo. */
const ESPERA_MS = 10_000;
const dataEscrita = (d: string) => d.split('-').reverse().join('/');

/**
 * O cupom exclusivo da campanha do destaque no pedido (PC9, parte 3; D-PC-61): o desconto (o mesmo do cupom da oferta), a
 * validade e o que acontece com ele: criado no Regem quando o pedido for aprovado, antes da campanha na Meta; desativado se
 * a campanha não nascer.
 */
function cupomDoPedido(c: NonNullable<NewCampaignResponse['coupon']>): string {
  const desconto =
    c.kind === 'percentual' && c.percent
      ? `${Number(c.percent).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}% de desconto`
      : c.kind === 'valor' && c.value_micros !== null
        ? `${reaisDeMicros(String(c.value_micros))} de desconto`
        : 'frete grátis';
  const regra = `${desconto}${c.source_code ? `, como o ${c.source_code}` : ''}, de ${dataEscrita(c.valid_from)} a ${dataEscrita(c.valid_until)}`;
  switch (c.status) {
    case 'criado':
      return `${regra}; criado no Regem, vai no link do anúncio`;
    case 'desativado':
      return `${regra}; a campanha não nasceu, e o cupom foi desativado no Regem`;
    case 'nao_criado':
      return `${regra}; não foi criado`;
    default:
      return `${regra}; criado no Regem quando você aprovar, antes da campanha na Meta, e vai no link do anúncio`;
  }
}

export function DetalheCampanhaNova({ acao, grupo, agora, podeDecidir, podeOperar, temApp, temChave = false, fotos, titulo, campoCodigo, aoVoltar, aoAprovar, aoRecusar, aoPedirAtivar }: Props) {
  const ids = useId();
  const id = idDaCampanhaNova(acao.resource_id);
  const [lida, setLida] = useState<Lida>({ estado: 'lendo' });
  const [aba, setAba] = useState<'instagram' | 'facebook'>('instagram');
  const [ativando, setAtivando] = useState(false);
  const [erroAtivar, setErroAtivar] = useState<string | null>(null);
  const cab = cabecalhoDe(acao, agora);
  const criar = acao.tool === 'campanha_criar';
  const ativar = acao.tool === 'campanha_nova_ativar';

  const ler = useCallback(async () => {
    if (!id) return;
    const r = await chamar(() => api.GET('/v1/new-campaigns/{id}', { params: { path: { id } } }));
    if (!r.ok) return setLida({ estado: 'erro', problema: r.problema });
    // A peça (o texto da prévia; o post do Instagram não tem) e quem assina (a Página e o Instagram): sem eles, a prévia só fica
    // mais pobre.
    const pecaId = r.data.piece_id;
    const [p, o] = await Promise.all([
      pecaId ? chamar(() => api.GET('/v1/ad-pieces/{id}', { params: { path: { id: pecaId } } })) : null,
      chamar(() => api.GET('/v1/new-campaigns/options', { params: { query: { brand_id: r.data.brand_id } } })),
    ]);
    setLida({ estado: 'ok', c: r.data, peca: p?.ok ? p.data : null, quem: o.ok ? { page: o.data.page, instagram: o.data.instagram } : null });
  }, [id]);

  useEffect(() => {
    setLida({ estado: 'lendo' });
    setErroAtivar(null);
    disparar(ler());
  }, [ler, acao.status, acao.updated_at]);

  // Criando na Meta (o vídeo leva até 15 minutos): a tela pergunta de novo até terminar.
  const criando = lida.estado === 'ok' && lida.c.status === 'criando';
  useEffect(() => {
    if (!criando) return;
    const t = setInterval(() => disparar(ler()), ESPERA_MS);
    return () => clearInterval(t);
  }, [criando, ler]);

  async function pedirAtivar(c: NewCampaignResponse) {
    setAtivando(true);
    setErroAtivar(null);
    const problema = await aoPedirAtivar(c.id);
    setAtivando(false);
    if (problema) setErroAtivar(mensagemDe(problema));
  }

  const voltar = (
    <button className="btn btn--ghost btn--sm voltar" type="button" onClick={aoVoltar}>
      <Icone nome="chevron-left" />
      Voltar para a lista
    </button>
  );
  const nomeDaCampanha = lida.estado === 'ok' ? lida.c.name : 'a campanha nova';
  const cabecalho = (
    <>
      <div className="det-cab">
        <span>
          <b>{cab.quem}</b> {cab.verbo}
        </span>
        <span>· {cab.quando}</span>
      </div>
      <h2 className="det-titulo" id="ap-det-titulo" ref={titulo} tabIndex={-1}>
        {criar ? `Criar a campanha “${nomeDaCampanha}”, pausada` : ativar ? `Ativar a campanha “${nomeDaCampanha}”` : `Pausar a campanha “${nomeDaCampanha}”`}
      </h2>
    </>
  );

  if (!id) {
    return (
      <>
        {voltar}
        {cabecalho}
        <p className="nota">
          <Icone nome="alert-circle" />
          <span>O pedido não aponta para uma campanha nova do Liame.</span>
        </p>
      </>
    );
  }
  if (lida.estado !== 'ok') {
    return (
      <>
        {voltar}
        {cabecalho}
        {lida.estado === 'erro' ? (
          <div className="plano-espera" role="alert">
            <p className="nota">
              <Icone nome="alert-circle" />
              <span>Não foi possível abrir a campanha. {mensagemDe(lida.problema)}</span>
            </p>
            <div className="vazio-acoes">
              <button className="btn btn--sm" type="button" onClick={() => disparar(ler())}>
                <Icone nome="refresh" pequeno />
                Tentar de novo
              </button>
            </div>
          </div>
        ) : (
          <div className="plano-espera" aria-busy="true">
            <p className="sr-only">Abrindo a campanha…</p>
            <span className="esqueleto esqueleto--curto" aria-hidden="true" />
            <span className="esqueleto" aria-hidden="true" />
          </div>
        )}
      </>
    );
  }

  const c = lida.c;
  // A campanha a partir de um post do Instagram (o Reels, D-A4-46; a foto e o carrossel, PC9, parte 1): o post como
  // está, sem a peça e sem a mídia de Fotos, com as palavras do tipo que a campanha guardou (`instagram_kind`).
  const doReels = c.instagram_media_id !== null;
  const doPost = doReels ? palavrasDoPost(c.instagram_kind) : null;
  const midia = c.media_id ? (fotos.get(c.media_id) ?? null) : null;
  const video = doReels ? false : midia ? ehVideo(midia) : Boolean(c.meta.video_id);
  const situacao = situacaoDaCampanha(c);
  const passos = passosDaCriacao(c, video);
  const pendente = grupo === 'pendente';
  const verba = reaisDeMicros(BigInt(c.daily_budget_micros));
  const naoCriada = c.status === 'nao_criada';
  // A campanha não criada já diz o motivo no aviso: o resultado do pedido repetiria o mesmo texto.
  const resultado = pendente || naoCriada ? null : resultadoDe(acao);
  const risco = riscoDe(acao);
  const assina = aba === 'instagram' ? (lida.quem?.instagram?.name ?? lida.quem?.page?.name ?? '') : (lida.quem?.page?.name ?? '');
  const gerenciador = c.meta.campaign_id ? (
    <a className="btn btn--sm" href={linkDoGerenciador(c.meta.campaign_id, c.meta.account_id)} target="_blank" rel="noopener noreferrer">
      <Icone nome="external" pequeno />
      Abrir no Gerenciador de Anúncios
      <span className="sr-only"> (abre em outra aba)</span>
    </a>
  ) : null;

  return (
    <>
      {voltar}
      {cabecalho}
      <div className="det-chips">
        <span className={`st st--${situacao.tom}`}>{situacao.rotulo}</span>
        {pendente && <span className={`risco risco--${risco}`}>{ROTULO_RISCO[risco]}</span>}
      </div>

      {c.origin && <DeOndeVeio o={c.origin} agora={agora} />}
      {criar && pendente && (
        <div className="secao">
          <p className="lite-frase lite-frase--grande">
            A campanha <b>nasce pausada</b>: não aparece para ninguém e não gasta. Ativar é outro pedido, com outra aprovação.
          </p>
        </div>
      )}
      {ativar && pendente && (
        <div className="secao">
          <p className="lite-frase lite-frase--grande">
            Ativada, a campanha gasta <b>até {verba} por dia</b>, depois que a Meta revisar o anúncio. A volta é pausar.
          </p>
        </div>
      )}
      {pendente && (
        <div className="secao">
          <p className="rotulo-marca">Risco e limites</p>
          <div className="politica">
            <Icone nome="shield" />
            <span>
              <b className={`risco risco--${risco}`}>{ROTULO_RISCO[risco]}.</b> {politicaDe(acao)}
            </span>
          </div>
          <p className="nota">
            <Icone nome="clock" />
            <span>Prazo: {prazoDe(acao, agora)}. Se ninguém decidir, o pedido expira e nada é feito.</span>
          </p>
        </div>
      )}

      {naoCriada && (
        <div className="secao">
          <div className="pd-aviso pd-aviso--perigo" role="alert">
            <Icone nome="alert-circle" />
            <div>
              <b>A campanha não foi criada</b>
              {c.error && <span>{c.error}</span>}
              <span>
                O que já foi criado na Meta ficou pausado: nada aparece para ninguém nem gasta.{' '}
                {doPost ? `Para tentar de novo, peça de novo ${doPost.pelo}, em Fotos › Do seu Instagram.` : 'Para tentar de novo, peça de novo pela peça, em Criativos.'}
              </span>
              <span className="cn-acoes">
                {doReels ? (
                  <Link className="btn btn--sm" href="/fotos">
                    Abrir Fotos
                  </Link>
                ) : (
                  <Link className="btn btn--sm" href={`/criativos?peca=${c.piece_id}`}>
                    Abrir a peça em Criativos
                  </Link>
                )}
                {gerenciador}
              </span>
            </div>
          </div>
        </div>
      )}

      {(c.status === 'criando' || c.status === 'criada' || naoCriada) && (
        <div className="secao">
          <p className="rotulo-marca">Na Meta</p>
          <ul className="cn-passos">
            {passos.map((p) => (
              <li key={p.rotulo} data-estado={p.estado}>
                <Icone nome={p.estado === 'feito' ? 'check-circle' : p.estado === 'agora' ? 'clock' : 'minus'} />
                <span>
                  <b>{p.rotulo}</b>
                  <small>{p.detalhe}</small>
                </span>
              </li>
            ))}
          </ul>
          {c.status === 'criando' && (
            <p className="nota" role="status">
              <Icone nome="refresh" pequeno />
              <span>O Liame cria cada parte depois de conferir com a Meta. Você não precisa fazer nada: esta tela se atualiza sozinha.</span>
            </p>
          )}
        </div>
      )}

      {c.status === 'criada' && (
        <div className="secao cn-gerenciador">
          {gerenciador}
          {c.active ? (
            <p className="nota">
              <Icone nome="info" pequeno />
              <span>A campanha está ativa. A Meta revisa o anúncio antes de mostrar; se ela reprovar, o Liame avisa em Atenção. Para parar, desfaça a ativação aqui em Aprovações.</span>
            </p>
          ) : c.pending_action_id ? (
            <p className="nota">
              <Icone nome="clock" pequeno />
              <span>Há um pedido de ativar ou pausar esta campanha esperando a decisão, na lista.</span>
            </p>
          ) : (
            podeOperar && (
              <>
                <button className="btn btn--primary btn--sm" type="button" onClick={() => disparar(pedirAtivar(c))} disabled={ativando} aria-describedby={`${ids}-ativar-d`}>
                  <Icone nome="play" pequeno />
                  {ativando ? 'Pedindo…' : 'Pedir para ativar'}
                </button>
                <p className="campo-dica" id={`${ids}-ativar-d`}>
                  Ativar é outro pedido, com o código do app, os limites da empresa e a verba do mês. A volta é pausar.
                </p>
              </>
            )
          )}
          {erroAtivar && (
            <p className="campo-erro" role="alert">
              {erroAtivar}
            </p>
          )}
        </div>
      )}

      {resultado && (
        <div className="secao">
          <div className="politica">
            <Icone nome={resultado.ok ? 'check' : 'x'} />
            <span>{resultado.texto}</span>
          </div>
        </div>
      )}

      <div className="secao">
        <p className="rotulo-marca">O que foi pedido</p>
        <dl className="pd-agora cn-destino">
          {doPost && (
            <>
              <dt>O anúncio</dt>
              <dd>
                {c.reels ? `${comMaiuscula(doPost.o)} de ${diaDoReels(c.reels.published_at)}, como está no post` : `${comMaiuscula(doPost.um)} do Instagram da marca, como está no post`}
                <small>
                  {`${doPost.fica.toLocaleLowerCase('pt-BR')} ficam como estão; o Liame põe o botão e o rastreio, e pergunta antes à Meta se ${doPost.o} pode virar anúncio`}
                </small>
              </dd>
            </>
          )}
          <dt>Objetivo</dt>
          <dd>
            {OBJETIVOS[c.objective].rotulo}
            <small>
              botão “{OBJETIVOS[c.objective].botao}”{c.objective === 'alcance' ? ` · ${FREQUENCIA_DO_ALCANCE.toLowerCase()}` : ''}
            </small>
          </dd>
          <dt>Quem vê</dt>
          {c.districts ? (
            <dd>
              {bairrosEscritos(c.districts.length)}
              <small>{bairrosEmAprovacoes(c.districts)}; pessoas de 18 anos ou mais; o público ampliado da Meta fica desligado</small>
            </dd>
          ) : (
            <dd>
              {c.radius_km === null ? 'Em volta da loja' : `${kmEscrito(c.radius_km)} em volta da loja`}
              <small>pessoas de 18 anos ou mais; o público ampliado da Meta fica desligado</small>
            </dd>
          )}
          {c.audience && (
            <>
              <dt>{c.districts ? 'Pessoas nos bairros' : 'Pessoas no raio'}</dt>
              <dd>
                de {pessoasEscritas(c.audience.lower)} a {pessoasEscritas(c.audience.upper)}
                <small>pela estimativa da Meta ao pedir</small>
              </dd>
            </>
          )}
          <dt>Verba diária</dt>
          <dd>
            {verba}
            <small>{c.end_date ? `até ${dataEscrita(c.end_date)}` : 'sem data de fim'}</small>
          </dd>
          <dt>Quem assina</dt>
          <dd>
            {lida.quem?.page ? `Página ${lida.quem.page.name}` : 'a Página da marca'}
            <small>{lida.quem?.instagram ? `no Instagram, ${lida.quem.instagram.name}` : 'no Instagram, em nome da Página'}</small>
          </dd>
          {c.coupon && (
            <>
              <dt>Cupom exclusivo</dt>
              <dd>
                {c.coupon.code}
                <small>{cupomDoPedido(c.coupon)}</small>
              </dd>
            </>
          )}
        </dl>
      </div>

      <div className="secao cn-ap-previa">
        <p className="rotulo-marca">Como o anúncio aparece</p>
        {doReels && <PreviaDoPost post={c.reels} tipo={c.instagram_kind} objetivo={c.objective} nome={lida.quem?.instagram?.name ?? lida.quem?.page?.name ?? ''} />}
        {doPost && c.reels?.permalink && (
          <a className="btn btn--sm" href={c.reels.permalink} target="_blank" rel="noopener noreferrer">
            <Icone nome="external" pequeno />
            {`Ver ${doPost.o} no Instagram`}
            <span className="sr-only"> (abre em outra aba)</span>
          </a>
        )}
        {lida.peca && (
          <>
            <div className="seg" role="group" aria-label="Ver como sai em">
              {(['instagram', 'facebook'] as const).map((a) => (
                <button key={a} type="button" aria-pressed={aba === a} onClick={() => setAba(a)}>
                  {a === 'instagram' ? 'Instagram' : 'Facebook'}
                </button>
              ))}
            </div>
            <PreviaDoAnuncio peca={lida.peca} midia={midia} objetivo={c.objective} nome={assina} instagram={aba === 'instagram'} />
          </>
        )}
        {!doReels && !midia && (
          <p className="nota">
            <Icone nome="info" pequeno />
            <span>A foto ou o vídeo da loja aparece aqui para quem vê as Fotos.</span>
          </p>
        )}
      </div>

      {pendente &&
        (podeDecidir ? (
          <BarraDaDecisao
            key={`${acao.id}:${acao.plan_hash}`}
            ids={ids}
            temApp={temApp}
            temChave={temChave}
            campoCodigo={campoCodigo}
            motivos={MOTIVOS}
            dica="O código de 6 números que o app autenticador mostra agora. A aprovação vale só para este plano."
            aoAprovar={(prova) => aoAprovar(acao, prova)}
            aoRecusar={(motivo) => aoRecusar(acao, motivo)}
          />
        ) : (
          <p className="nota ap-so-leitura">
            <Icone nome="lock" />
            <span>Só quem pode aprovar decide este pedido. Você acompanha por aqui.</span>
          </p>
        ))}
    </>
  );
}

/**
 * "De onde veio" (PC9, parte 2; P50, estado "Em Aprovações"; D-PC-65): a campanha nova que nasceu de uma sugestão do
 * plano de conteúdo mostra a origem e o porquê, como estavam no pedido; no Pro, o número de agora ao lado.
 */
export function DeOndeVeio({ o, agora }: { o: NonNullable<NewCampaignResponse['origin']>; agora: Date }) {
  const { pro } = useDetalhes();
  // A campanha do destaque (PC9, parte 3) guarda no `value` a diferença da medida de 48 horas contra a conta (em %), que não
  // se compara com os envios e os salvos por mil de agora: no Pro, só a medida da escolha, que não muda depois.
  const destaque = o.suggestion_kind === 'destaque';
  const tipo = o.suggestion_kind === 'cardapio' ? 'Do cardápio' : destaque ? 'Campanha do destaque' : 'Impulsionar o que foi bem';
  const fonte = o.source.endsWith('.') ? o.source.slice(0, -1) : o.source;
  const deAgora = !pro
    ? ''
    : destaque
      ? o.value !== null
        ? ` Na escolha: ${o.value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% acima da conta na medida de 48 horas, que não muda depois.`
        : ''
      : o.current_value !== null
        ? ` Agora: ${porMil(o.current_value)} por mil${o.value !== null && o.current_value === o.value ? ', sem mudança desde a sugestão' : o.value !== null ? `, contra ${porMil(o.value)} na sugestão` : ''}.`
        : '';
  return (
    <section className="p50-origem secao" aria-labelledby="ap-origem-t">
      <h3 id="ap-origem-t">
        <Icone nome="calendar" />
        De onde veio <span className="p50-novo">Novo</span>
      </h3>
      <p>
        <b>Sugerida pelo plano de conteúdo · {tipo}.</b> {o.used_by ?? 'Alguém da equipe'} usou a sugestão no Calendário de conteúdo e pediu a criação pela campanha nova, {quandoComHora(o.used_at, agora)}.
      </p>
      <p className="p47-porque">
        <Icone nome="chart" pequeno />
        <span>
          <b>Por quê:</b> {o.why}
        </span>
      </p>
      <p className="eixo-nota">
        O porquê é o da hora da sugestão{fonte ? ` (${fonte.charAt(0).toLocaleLowerCase('pt-BR')}${fonte.slice(1)})` : ''} e fica guardado com o pedido e com a campanha.{deAgora}
      </p>
      <div className="p50-acoes">
        <Link className="btn btn--sm" href="/agenda">
          Ver na Agenda
        </Link>
      </div>
    </section>
  );
}
