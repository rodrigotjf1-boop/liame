'use client';

import type { BrandPhoto, ContentPlanDetailResponse, ContentPlanPiecesResponse, ContentPlanWeek, PostResponse } from '@liame/contracts';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { somaDias } from '@/components/agenda/textos';
import type { Decisao } from '@/components/aprovacoes/barra-da-decisao';
import { erroDaDecisao } from '@/components/aprovacoes/textos';
import { useAvisar } from '@/components/ui/avisos';
import { Estado } from '@/components/ui/estado';
import { Icone } from '@/components/ui/icone';
import { useAgora } from '@/lib/agora';
import { api, chamar, mensagemDe, type Problema } from '@/lib/api';
import { formasDeConfirmar, type Prova } from '@/lib/chave-de-acesso';
import { disparar } from '@/lib/disparar';
import { useSessao } from '@/lib/sessao';
import { GavetaFotoQueChegou, useFotoQueChegou } from './foto-que-chegou';
import { type CargaDosPosts, PecasDaSemana } from './pecas-da-semana';
import { avisoDoOutroTexto, corpoDoLote, erroDoLote, erroDoOutroTexto, MOTIVO_DE_TIRAR, numeroDaSemana, pecasDoLote, semanaPreparando } from './pecas-textos';

// Agenda › Peças da semana (mockups/prototipo-plano-conteudo.html, P47 estados 18 e 19, aprovado em 28/11/2026; plano de
// conteúdo, PC6, parte 2): o plano e a semana pelo endereço (`?plano=&semana=`, a segunda-feira da semana, lidos dentro de
// um Suspense, V47), com `GET /v1/content/plans/:id` (a marca, os itens e a "Foto a produzir") e
// `GET /v1/content/plans/:id/pieces?week=` (o lote). A prévia de cada peça sai do post dela na Agenda (`GET /v1/posts`
// da semana) e das Fotos da marca (`GET /v1/brand-photos`, com endereços de 5 minutos). Aprovar o lote é
// `POST /v1/actions/approve-batch`, tudo ou nada, com o hash de cada pedido e a chave de acesso ou o código do app; tirar
// uma peça é recusar o pedido dela (`POST /v1/actions/:id/reject`); a foto que chegou é
// `POST /v1/content/plans/:id/items/:itemId/photo`; "Outro texto" é `POST /v1/content/plans/:id/items/:itemId/other-text`.

/**
 * Enquanto alguma peça é preparada, a semana é lida de novo a cada 30 segundos: a fila das peças roda a cada minuto, até 6
 * por volta, e cada peça tenta até 3 vezes; a que espera (a IA desligada, o vídeo preparando) volta depois de uma hora, e
 * a que não deu acaba `falhou`. A página para de ler quando nenhuma peça está `esperando` (V135).
 */
const RELER_PREPARANDO_MS = 30_000;
/** Os posts das peças: a semana da Agenda, com um dia de folga de cada lado (o dia do post é o do fuso da empresa). */
const FOLGA_DOS_POSTS = 1;

type Carga = { tipo: 'carregando' } | { tipo: 'ok'; chave: string; d: ContentPlanDetailResponse; w: ContentPlanWeek; situacao: string } | { tipo: 'erro'; chave: string; problema: Problema };

export function PecasTela() {
  const { pode, me } = useSessao();
  const params = useSearchParams();
  const planoId = params.get('plano');
  const semana = params.get('semana');
  const chave = `${planoId ?? ''}|${semana ?? ''}`;
  const podeVer = pode('campanhas.ver');
  const podeOperar = pode('campanhas.operar');
  const podeAprovar = pode('acoes.aprovar');
  const podeVerFotos = pode('fotos.ver');
  const { temApp, temChave } = formasDeConfirmar(me);
  const avisar = useAvisar();
  const titulo = useRef<HTMLHeadingElement>(null);
  const campoCodigo = useRef<HTMLInputElement>(null);
  const [carga, setCarga] = useState<Carga>({ tipo: 'carregando' });
  const [tentativa, setTentativa] = useState(0);
  const [posts, setPosts] = useState<CargaDosPosts>({ tipo: 'carregando' });
  const [tentativaPosts, setTentativaPosts] = useState(0);
  const [fotos, setFotos] = useState<ReadonlyMap<string, BrandPhoto>>(new Map());
  const [releFotos, setReleFotos] = useState(0);
  const releuFotosEm = useRef(0);
  const [desmarcadas, setDesmarcadas] = useState<ReadonlySet<string>>(new Set());
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [confirmandoTirar, setConfirmandoTirar] = useState<string | null>(null);
  const [confirmandoOutro, setConfirmandoOutro] = useState<string | null>(null);
  const [errosDasPecas, setErrosDasPecas] = useState<Record<string, string>>({});
  const seq = useRef(0);
  const seqPosts = useRef(0);
  /** O que recebe o foco depois do próximo desenho (V82: o botão que some ao ser clicado). */
  const focarEm = useRef<string | null>(null);
  const agora = useAgora(60_000, carga);

  // Cada chegada pelo endereço vale (V148): outro plano ou outra semana começa do zero, sem as marcas, os erros ou a gaveta.
  const [chaveDoEndereco, setChaveDoEndereco] = useState(chave);
  if (chave !== chaveDoEndereco) {
    setChaveDoEndereco(chave);
    setDesmarcadas(new Set());
    setOcupado(null);
    setConfirmandoTirar(null);
    setConfirmandoOutro(null);
    setErrosDasPecas({});
    setPosts({ tipo: 'carregando' });
  }

  const ler = useCallback(async (id: string, sem: string, silencioso: boolean) => {
    const vez = ++seq.current;
    const k = `${id}|${sem}`;
    if (!silencioso) setCarga((c) => (c.tipo === 'ok' && c.chave === k ? c : { tipo: 'carregando' }));
    const [rp, rw] = await Promise.all([
      chamar(() => api.GET('/v1/content/plans/{id}', { params: { path: { id } } })),
      chamar(() => api.GET('/v1/content/plans/{id}/pieces', { params: { path: { id }, query: { week: sem } } })),
    ]);
    // Só a leitura mais nova vale (V64): a resposta de uma ação também conta como a mais nova.
    if (vez !== seq.current) return;
    if (!rp.ok) return setCarga({ tipo: 'erro', chave: k, problema: rp.problema });
    if (!rw.ok) return setCarga({ tipo: 'erro', chave: k, problema: rw.problema });
    const w = rw.data.weeks.find((x) => x.start === sem);
    if (!w) return setCarga({ tipo: 'erro', chave: k, problema: { status: 404, code: 'semana-fora-do-plano', title: 'Semana fora do plano' } });
    setCarga({ tipo: 'ok', chave: k, d: rp.data, w, situacao: rw.data.plan_status });
  }, []);

  /** A semana que uma ação devolveu vale como a leitura mais nova. */
  const aplicarSemana = useCallback((r: ContentPlanPiecesResponse) => {
    seq.current += 1;
    setCarga((c) => {
      if (c.tipo !== 'ok') return c;
      const w = r.weeks.find((x) => x.start === c.w.start);
      return w ? { ...c, w, situacao: r.plan_status } : c;
    });
  }, []);

  useEffect(() => {
    if (podeVer && planoId && semana) disparar(ler(planoId, semana, false));
  }, [podeVer, planoId, semana, tentativa, ler]);

  const ok = carga.tipo === 'ok' && carga.chave === chave ? carga : null;
  const marca = ok?.d.plan.brand_id ?? null;
  // No calendário proposto com a aprovação única (PC13), as peças já se fazem antes da aprovação: a página também lê de novo.
  const preparando = !!ok && (ok.situacao === 'aprovado' || (ok.situacao === 'proposto' && ok.w.pieces.length > 0)) && semanaPreparando(ok.w);
  const chaveDosPosts = ok ? ok.w.pieces.map((p) => p.post?.id ?? '').join(',') : '';

  useEffect(() => {
    if (!preparando || !planoId || !semana) return;
    const t = setInterval(() => disparar(ler(planoId, semana, true)), RELER_PREPARANDO_MS);
    return () => clearInterval(t);
  }, [preparando, planoId, semana, ler]);

  // Os posts das peças (a prévia de cada canal): lidos de novo quando uma peça nova fica pronta.
  useEffect(() => {
    if (!marca || !semana) return;
    const vez = ++seqPosts.current;
    if (!chaveDosPosts.replaceAll(',', '')) {
      setPosts({ tipo: 'ok', mapa: new Map() });
      return;
    }
    disparar(
      chamar(() => api.GET('/v1/posts', { params: { query: { brand_id: marca, from: somaDias(semana, -FOLGA_DOS_POSTS), to: somaDias(semana, 6 + FOLGA_DOS_POSTS) } } })).then((r) => {
        if (vez !== seqPosts.current) return;
        setPosts(r.ok ? { tipo: 'ok', mapa: new Map<string, PostResponse>(r.data.items.map((p) => [p.id, p])) } : { tipo: 'erro', problema: r.problema });
      }),
    );
  }, [marca, semana, chaveDosPosts, tentativaPosts]);

  // As Fotos da marca (a foto, o vídeo e as do carrossel na prévia); sem elas, a prévia diz que a foto não pôde ser mostrada.
  useEffect(() => {
    if (!marca || !podeVerFotos) return;
    let vivo = true;
    disparar(
      chamar(() => api.GET('/v1/brand-photos', { params: { query: { brand_id: marca } } })).then((r) => {
        if (vivo) setFotos(r.ok ? new Map(r.data.items.map((f) => [f.id, f])) : new Map());
      }),
    );
    return () => {
      vivo = false;
    };
  }, [marca, podeVerFotos, releFotos]);
  const fotoFalhou = () => {
    if (Date.now() - releuFotosEm.current < 60_000) return;
    releuFotosEm.current = Date.now();
    setReleFotos((n) => n + 1);
  };

  useEffect(() => {
    const alvo = focarEm.current;
    if (!alvo) return;
    focarEm.current = null;
    const el = alvo === 'titulo' ? titulo.current : document.querySelector<HTMLElement>(alvo);
    if (el) return el.focus({ preventScroll: alvo === 'titulo' });
    // O alvo ainda não foi desenhado: mais um quadro antes da reserva.
    requestAnimationFrame(() => (document.querySelector<HTMLElement>(alvo) ?? titulo.current)?.focus());
  });

  const reler = useCallback(() => {
    if (planoId && semana) disparar(ler(planoId, semana, true));
  }, [planoId, semana, ler]);

  // A foto marcada: a semana devolvida entra no lugar, e o foco vai ao título da peça (o botão sumiu).
  const marcou = useCallback(
    (r: ContentPlanPiecesResponse, itemId: string) => {
      focarEm.current = `[data-p47-peca-t="${itemId}"]`;
      aplicarSemana(r);
      avisar('Foto marcada. A peça volta para a fila do Social media e entra no lote sozinha.');
    },
    [aplicarSemana, avisar],
  );
  const foto = useFotoQueChegou({ planoId, marca, podeVerFotos, aoMarcou: marcou, aoReler: reler });

  async function aprovar(prova: Prova): Promise<Decisao> {
    if (!ok || ocupado) return { ok: false, texto: 'Espere a ação que está indo terminar.', noCodigo: false };
    const mapa = posts.tipo === 'ok' ? posts.mapa : null;
    const enviadas = pecasDoLote(ok.w, desmarcadas, (p) => !!(p.post && mapa?.has(p.post.id)));
    if (!enviadas.length) return { ok: false, texto: 'Marque as peças que vão no lote.', noCodigo: false };
    setOcupado('lote');
    setErrosDasPecas({});
    const r = await chamar(() => api.POST('/v1/actions/approve-batch', { body: corpoDoLote(enviadas, prova) }));
    setOcupado(null);
    if (r.ok) {
      const n = r.data.items.length;
      focarEm.current = 'titulo';
      avisar(n === 1 ? 'Peça aprovada. Ela sai na hora marcada, uma vez só.' : `${n} peças aprovadas. Cada uma sai na hora marcada dela, uma vez só.`);
      reler();
      return { ok: true };
    }
    const e = erroDoLote(r.problema, enviadas);
    setErrosDasPecas(e.porPeca);
    if (e.reler) reler();
    return { ok: false, texto: e.texto, noCodigo: e.noCodigo };
  }

  async function tirar(itemId: string) {
    if (!ok || (ocupado && ocupado !== `tirar:${itemId}`)) return;
    const peca = ok.w.pieces.find((p) => p.item_id === itemId);
    if (!peca?.request?.plan_hash) return;
    setOcupado(`tirar:${itemId}`);
    setErrosDasPecas((e) => {
      const resto = { ...e };
      delete resto[itemId];
      return resto;
    });
    const r = await chamar(() => api.POST('/v1/actions/{id}/reject', { params: { path: { id: peca.request!.id } }, body: { plan_hash: peca.request!.plan_hash!, reason: MOTIVO_DE_TIRAR } }));
    setOcupado(null);
    setConfirmandoTirar(null);
    if (r.ok) {
      setDesmarcadas((d) => new Set([...d, itemId]));
      focarEm.current = `[data-p47-peca-t="${itemId}"]`;
      avisar('Peça tirada. Ela não sai.');
      reler();
      return;
    }
    const e = erroDaDecisao(r.problema);
    setErrosDasPecas((x) => ({ ...x, [itemId]: r.problema.status >= 500 && r.problema.trace_id ? `${e.texto} Código de rastreio: ${r.problema.trace_id}` : e.texto }));
    focarEm.current = `[data-p47-peca-tirar="${itemId}"]`;
    if (e.recarregar) reler();
  }

  // "Outro texto" (D-PC-23): conta uma troca e a peça volta à fila do Social media. A página lê a semana de novo antes de
  // soltar a peça (a pronta vira "preparando"; a leitura de 30 em 30 segundos começa sozinha).
  async function pedirOutroTexto(itemId: string) {
    if (!planoId || !semana || (ocupado && ocupado !== `outro:${itemId}`)) return;
    setOcupado(`outro:${itemId}`);
    setErrosDasPecas((e) => {
      const resto = { ...e };
      delete resto[itemId];
      return resto;
    });
    const r = await chamar(() => api.POST('/v1/content/plans/{id}/items/{itemId}/other-text', { params: { path: { id: planoId, itemId } } }));
    if (r.ok) {
      focarEm.current = `[data-p47-peca-t="${itemId}"]`;
      avisar(avisoDoOutroTexto(r.data.plan.swaps_used));
      await ler(planoId, semana, true);
      setOcupado(null);
      setConfirmandoOutro(null);
      return;
    }
    setOcupado(null);
    setConfirmandoOutro(null);
    const e = erroDoOutroTexto(r.problema);
    setErrosDasPecas((x) => ({ ...x, [itemId]: e.texto }));
    focarEm.current = `[data-p47-peca-outro="${itemId}"]`;
    if (e.reler) reler();
  }

  const voltar = planoId ? `/agenda/plano?plano=${encodeURIComponent(planoId)}` : '/agenda';
  const cabecalhoSimples = (
    <div className="p47-cab">
      <div>
        <h1 id="h-pecas" ref={titulo} tabIndex={-1}>
          Peças da semana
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
            O seu nível nesta empresa não mostra a Agenda nem as peças do plano de conteúdo. Se precisar, peça ao dono da conta.
          </Estado>
        </div>
      </>
    );
  } else if (!planoId || !semana || (carga.tipo === 'erro' && carga.chave === chave && (carga.problema.status === 404 || carga.problema.status === 400))) {
    corpo = (
      <>
        {cabecalhoSimples}
        <div className="card">
          <Estado
            icone="calendar"
            titulo="Não encontramos esta semana"
            acao={
              <div className="vazio-acoes">
                <Link className="btn" href={voltar}>
                  {planoId ? 'Voltar ao calendário' : 'Ir para a Agenda'}
                </Link>
              </div>
            }
          >
            O endereço não leva a uma semana de um plano desta empresa. As peças de cada semana ficam no calendário de conteúdo, em &ldquo;As peças, semana a semana&rdquo;.
          </Estado>
        </div>
      </>
    );
  } else if (carga.tipo === 'erro' && carga.chave === chave) {
    corpo = (
      <>
        {cabecalhoSimples}
        <div className="card">
          <Estado
            icone="alert-circle"
            titulo="Não deu para abrir as peças"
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
  } else if (!ok) {
    corpo = (
      <>
        {cabecalhoSimples}
        <p className="lite-frase" role="status">
          Abrindo as peças…
        </p>
      </>
    );
  } else {
    corpo = (
      <PecasDaSemana
        plano={ok.d.plan}
        situacaoDoPlano={ok.situacao}
        itens={new Map(ok.d.items.map((i) => [i.id, i]))}
        semana={ok.w}
        numero={numeroDaSemana(ok.d.plan, ok.w.start)}
        posts={posts}
        fotos={fotos}
        agora={agora}
        podeAprovar={podeAprovar}
        podeOperar={podeOperar}
        temApp={temApp}
        temChave={temChave}
        desmarcadas={desmarcadas}
        ocupado={ocupado}
        confirmandoTirar={confirmandoTirar}
        confirmandoOutro={confirmandoOutro}
        errosDasPecas={errosDasPecas}
        titulo={titulo}
        campoCodigo={campoCodigo}
        aoMarcar={(id, marcada) => {
          setDesmarcadas((d) => {
            const n = new Set(d);
            if (marcada) n.delete(id);
            else n.add(id);
            return n;
          });
        }}
        aoMarcarTodas={(marcar) => setDesmarcadas(marcar ? new Set() : new Set(ok.w.pieces.map((p) => p.item_id)))}
        aoAprovar={aprovar}
        aoPerguntarTirar={(id) => {
          setConfirmandoOutro(null);
          setConfirmandoTirar(id);
        }}
        aoPerguntarOutro={(id) => {
          setConfirmandoTirar(null);
          setConfirmandoOutro(id);
        }}
        aoOutro={(id) => disparar(pedirOutroTexto(id))}
        aoDesistirOutro={() => {
          if (confirmandoOutro) focarEm.current = `[data-p47-peca-outro="${confirmandoOutro}"]`;
          setConfirmandoOutro(null);
        }}
        aoTirar={(id) => disparar(tirar(id))}
        aoDesistirTirar={() => {
          if (confirmandoTirar) focarEm.current = `[data-p47-peca-tirar="${confirmandoTirar}"]`;
          setConfirmandoTirar(null);
        }}
        aoMarcarFoto={foto.abrir}
        aoTentarPosts={() => setTentativaPosts((t) => t + 1)}
        aoFalharImagem={fotoFalhou}
      />
    );
  }

  const itemDaFoto = ok && foto.aberto ? (ok.d.items.find((i) => i.id === foto.aberto) ?? null) : null;

  return (
    <section aria-labelledby="h-pecas">
      <Link className="btn btn--sm btn--ghost p47-volta" href={voltar}>
        <Icone nome="chevron-left" pequeno />
        {planoId ? 'Calendário de conteúdo' : 'Agenda'}
      </Link>
      {corpo}
      {itemDaFoto && (
        <GavetaFotoQueChegou
          key={`foto-${itemDaFoto.id}`}
          item={itemDaFoto}
          fotos={foto.fotos}
          ocupado={foto.ocupado}
          erro={foto.erro}
          reserva={titulo}
          aoFechar={foto.aoFechar}
          aoTentar={foto.tentar}
          aoMarcar={foto.marcar}
        />
      )}
    </section>
  );
}
