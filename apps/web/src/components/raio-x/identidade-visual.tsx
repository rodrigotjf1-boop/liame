'use client';

import type { ContentInstagramXrayImagesResponse, VisualIdentity, VisualIdentityResponse, VisualIdentityView } from '@liame/contracts';
import Link from 'next/link';
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react';
import { ConfirmaNaLinha } from '@/components/ui/confirma-na-linha';
import { Estado } from '@/components/ui/estado';
import { Faixa } from '@/components/ui/faixa';
import { Icone } from '@/components/ui/icone';
import { api, chamar, mensagemDe, type Problema } from '@/lib/api';
import { disparar } from '@/lib/disparar';
import { GavetaIdentidade } from './gaveta-identidade';
import {
  CORES_DE_HOJE,
  identidadeDaVista,
  leituraAndando,
  modeloDoRaioX,
  type NomesDasCores,
  nomesDasCores,
  origemDoPapel,
  PAPEIS,
  PAPEL,
  quemConfirmou,
  recusaDaIdentidade,
} from './imagens-textos';
import { ListaDoContraste, PreviaDoModelo } from './previa-do-modelo';

// A identidade visual no raio-x (P48, o cartão D; estados 7, 11, 12 e 14; plano de conteúdo, PC2, parte 3; D-PC-31 e
// D-PC-32), lida de `GET /v1/brand-dossier/visual-identity` (a parte 2): a proposta do raio-x das imagens que espera a
// conferência, com a prévia do modelo e o contraste medido de cada par, "Confirmar" (salva na hora, sem o código do app),
// "Corrigir" (a gaveta) e "Descartar"; a confirmada, com a versão, quem confirmou e quando; e quem só vê, sem os botões
// (o servidor diz quem pode: `can_edit`). Verdade sobre hoje (plano de conteúdo, PC2, as cores nos modelos): os vídeos
// montados pelo Liame saem com as cores da identidade confirmada quando o servidor diz (`used_by_models`: a confirmada e a
// função `plano_conteudo` ligada; os já montados não mudam); o carrossel montado por código ainda não existe; e os
// funcionários de IA não leem esta parte.

const ID = 'rx-identidade';

export type CargaDaIdentidade = { tipo: 'carregando' } | { tipo: 'ok'; r: VisualIdentityResponse } | { tipo: 'erro'; texto: string };

type Props = {
  carga: CargaDaIdentidade;
  /** As imagens, quando vieram: a paleta e os modelos para a gaveta, e se a leitura ainda anda. */
  imagens: ContentInstagramXrayImagesResponse | null;
  brandId: string;
  agora: Date;
  /** A identidade nova (depois de confirmar ou descartar). */
  aoMudar: (r: VisualIdentityResponse) => void;
  /** Ler a identidade de novo sem tirar a de agora da tela (depois de um 409). */
  aoReler: () => void;
  aoTentarDeNovo: () => void;
  aoAvisar: (texto: string, tipo?: 'ok' | 'perigo') => void;
};

type Gaveta = { vez: number; inicial: VisualIdentity; sugestaoId: string | null };
type Aviso = { tipo: 'atencao' | 'perigo'; texto: string };

export function IdentidadeVisual({ carga, imagens, brandId, agora, aoMudar, aoReler, aoTentarDeNovo, aoAvisar }: Props) {
  const titulo = useRef<HTMLHeadingElement>(null);
  const avisoRef = useRef<HTMLDivElement>(null);
  const focarTitulo = useRef(false);
  const vezDaGaveta = useRef(0);
  const [gaveta, setGaveta] = useState<Gaveta | null>(null);
  const [ocupado, setOcupado] = useState<'confirmar' | 'descartar' | null>(null);
  const [descartando, setDescartando] = useState(false);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [focarAviso, setFocarAviso] = useState(0);
  const botaoDescartar = useRef<HTMLButtonElement>(null);
  const [focarDescartar, setFocarDescartar] = useState(0);

  // Depois de confirmar ou descartar, o foco vai para o título do cartão (o botão de onde a pessoa veio pode sumir, V82).
  useEffect(() => {
    if (!focarTitulo.current) return;
    focarTitulo.current = false;
    titulo.current?.focus({ preventScroll: true });
  });
  useEffect(() => {
    if (focarAviso) avisoRef.current?.focus();
  }, [focarAviso]);
  // Quem desiste de descartar volta ao botão de origem, que reaparece no desenho seguinte (V80).
  useEffect(() => {
    if (focarDescartar) botaoDescartar.current?.focus();
  }, [focarDescartar]);

  // Sem conta (ou com duas) e sem nada confirmado nem proposto, o cartão dos números já diz o que fazer.
  const semConta = imagens !== null && imagens.availability.status !== 'disponivel';
  if (carga.tipo === 'ok' && semConta && !carga.r.confirmed && !carga.r.proposal) return null;

  const r = carga.tipo === 'ok' ? carga.r : null;
  const proposta = r?.proposal ?? null;
  const confirmada = r?.confirmed ?? null;
  const podeEditar = Boolean(r?.can_edit);
  const nomes = nomesDasCores(imagens?.images?.palette ?? [], [proposta?.identity, confirmada]);
  const versao = r?.version?.version ?? 0;
  const andando = leituraAndando(imagens);

  function abrir(inicial: VisualIdentity, sugestaoId: string | null) {
    vezDaGaveta.current += 1;
    setAviso(null);
    setGaveta({ vez: vezDaGaveta.current, inicial, sugestaoId });
  }

  /** As cores para começar quando não há proposta nem confirmada: as que o raio-x tirou da paleta, ou as de hoje do Liame. */
  function paraComecar(): VisualIdentity {
    const id = imagens?.images?.identity ?? null;
    const modelos = (imagens?.images?.templates ?? []).filter((t) => t.kind === 'modelo').slice(0, 3).map(modeloDoRaioX);
    return id
      ? { colors: { background: id.roles.background.hex, text: id.roles.text.hex, highlight: id.roles.highlight.hex, band: id.roles.band.hex }, templates: modelos, notes: '' }
      : { colors: { ...CORES_DE_HOJE }, templates: modelos, notes: '' };
  }

  function salvo(novo: VisualIdentityResponse, mudou: boolean) {
    aoMudar(novo);
    focarTitulo.current = true;
    const n = novo.version?.version ?? 0;
    const pares = novo.confirmed?.contrast ?? [];
    const texto = pares.find((c) => c.pair === 'texto_sobre_faixa');
    // O papel em que nenhuma tinta se lê sobre a cor da marca sai na cor do Liame (a regra única, D-PC-32).
    const doLiame = pares.some((c) => c.used_background !== c.background);
    const nosVideos = novo.used_by_models ? ' Os vídeos montados pelo Liame passam a sair com estas cores.' : '';
    const legivel = doLiame
      ? ' Onde a cor da marca não deixa nenhum texto legível, o vídeo usa a cor do Liame, como a prévia avisa.'
      : texto && !texto.passes
        ? ' O texto sobre a faixa vai sair na tinta legível, como a prévia avisa.'
        : '';
    aoAvisar(mudou ? `Identidade confirmada: versão ${n} de Minha marca.${nosVideos}${legivel}` : 'Nada mudou: a versão de Minha marca continua a mesma.');
  }

  function recusada(problema: Problema) {
    const recusa = recusaDaIdentidade(problema, mensagemDe(problema));
    if (recusa.tipo === 'versao') {
      setAviso({ tipo: 'atencao', texto: 'Outra pessoa salvou Minha marca enquanto você conferia. A tela mostra a versão de agora: confira e confirme de novo.' });
      aoReler();
    } else if (recusa.tipo === 'decidida') {
      setAviso({ tipo: 'atencao', texto: recusa.texto });
      aoReler();
    } else setAviso({ tipo: 'perigo', texto: recusa.texto });
    setFocarAviso((n) => n + 1);
  }

  async function confirmar() {
    if (!proposta || ocupado) return;
    setOcupado('confirmar');
    setAviso(null);
    const res = await chamar(() =>
      api.PUT('/v1/brand-dossier/visual-identity', {
        body: { brand_id: brandId, base_version: versao, identity: identidadeDaVista(proposta.identity), suggestion_id: proposta.suggestion_id },
      }),
    );
    setOcupado(null);
    if (res.ok) return salvo(res.data, (res.data.version?.version ?? 0) !== versao);
    recusada(res.problema);
  }

  async function descartar() {
    if (!proposta || !r || ocupado) return;
    setOcupado('descartar');
    setAviso(null);
    const res = await chamar(() => api.POST('/v1/brand-dossier/suggestions/{id}/discard', { params: { path: { id: proposta.suggestion_id } } }));
    setOcupado(null);
    setDescartando(false);
    if (res.ok) {
      aoMudar({ ...r, proposal: null });
      focarTitulo.current = true;
      aoAvisar(confirmada ? 'Proposta descartada. A identidade confirmada continua.' : 'Proposta descartada. Os modelos seguem com as cores de hoje do Liame.');
      return;
    }
    recusada(res.problema);
  }

  let corpo: ReactNode;
  let status: ReactNode = null;
  let sub = 'As cores por papel, os modelos que a marca usa e as observações de estilo, guardadas em Minha marca.';
  if (carga.tipo === 'carregando') {
    corpo = (
      <p className="lite-frase" role="status">
        Abrindo a identidade visual…
      </p>
    );
  } else if (carga.tipo === 'erro') {
    corpo = (
      <Estado
        icone="alert-circle"
        titulo="Não deu para abrir a identidade visual"
        perigo
        compacto
        acao={
          <div className="vazio-acoes">
            <button className="btn btn--sm" type="button" onClick={aoTentarDeNovo}>
              <Icone nome="refresh" pequeno />
              Tentar de novo
            </button>
          </div>
        }
      >
        {`${carga.texto} O resto do raio-x continua valendo.`}
      </Estado>
    );
  } else if (!proposta && !confirmada) {
    corpo = andando || !imagens ? (
      <Estado icone="palette" titulo="A identidade proposta sai quando as imagens terminarem" compacto>
        Ela é tirada da paleta e dos modelos que se repetem. Até lá, os modelos de vídeo e de carrossel usam as cores de hoje do Liame.
      </Estado>
    ) : (
      <Estado
        icone="palette"
        titulo="Nenhuma identidade confirmada"
        compacto
        acao={
          podeEditar ? (
            <div className="vazio-acoes">
              <button className="btn btn--sm" type="button" onClick={() => abrir(paraComecar(), null)} aria-haspopup="dialog" aria-expanded={gaveta !== null}>
                <Icone nome="pencil" pequeno />
                Escolher as cores
              </button>
            </div>
          ) : undefined
        }
      >
        {`O raio-x das imagens não tem proposta nova agora. Os modelos de vídeo e de carrossel usam as cores de hoje do Liame.${podeEditar ? '' : ' Só o Dono e o Administrador escolhem as cores.'}`}
      </Estado>
    );
  } else {
    const vista = (proposta?.identity ?? confirmada)!;
    status = proposta ? (
      <span className="st st--aguardando">{podeEditar ? 'Espera a sua confirmação' : 'Espera a confirmação'}</span>
    ) : (
      <span className="st st--concluido">
        <Icone nome="check" pequeno />
        Confirmada
      </span>
    );
    sub = proposta
      ? 'Tirada das imagens do raio-x. Quando você confirma, ela entra em Minha marca, na parte Identidade visual, como uma versão nova, e os vídeos montados pelo Liame passam a sair com estas cores.'
      : 'Guardada em Minha marca, na parte Identidade visual. Cada confirmação é uma versão nova.';
    corpo = (
      <>
        {confirmada && r?.confirmed_in && (
          <p className="rx-nota">
            <Icone nome={proposta ? 'history' : 'check-circle'} pequeno />
            <span>
              <b>{`${proposta ? 'Em uso em Minha marca: a identidade confirmada' : 'Confirmada'} por ${quemConfirmou(r.confirmed_in, agora)}, na versão ${r.confirmed_in.version}.`}</b>{' '}
              {proposta
                ? 'Confirmar a proposta troca o que mudou; descartar mantém a de agora.'
                : r.used_by_models
                  ? 'Os vídeos montados pelo Liame já saem com estas cores; os que já foram montados não mudam.'
                  : 'Os vídeos montados pelo Liame saem com as cores de hoje do Liame enquanto o plano de conteúdo estiver desligado para esta empresa; a identidade confirmada fica guardada.'}
            </span>
          </p>
        )}
        <Cores vista={vista} itens={proposta?.items ?? []} nomes={nomes} />
        <div className="rx-bloco" role="group" aria-labelledby={`${ID}-estilo`}>
          <div className="rx-bloco-cab">
            <h3 id={`${ID}-estilo`}>Os modelos da marca e o estilo</h3>
          </div>
          <dl className="rx-dl">
            <div>
              <dt>Modelos</dt>
              <dd>
                {vista.templates.length ? (
                  <ul className="rx-dl-lista">
                    {vista.templates.map((m) => (
                      <li key={m.name}>
                        {m.name}
                        {m.description && m.description !== m.name && <small>{m.description}</small>}
                      </li>
                    ))}
                  </ul>
                ) : (
                  'Nenhum modelo marcado'
                )}
              </dd>
            </div>
            <div>
              <dt>Observações</dt>
              <dd>
                {vista.notes || (proposta ? `O raio-x por código não escreve observações${podeEditar ? ': acrescente em Corrigir' : ''}.` : 'Nenhuma observação.')}
                {/* O código não escreve observações: na proposta, elas vêm da descrição do estilo com IA (PC2, parte 4). */}
                {proposta && vista.notes && <small className="rx-fonte rx-obs-ia"> Com a descrição da IA, sem números; confirme ou corrija.</small>}
              </dd>
            </div>
          </dl>
        </div>
        <div className="rx-bloco" role="group" aria-labelledby={`${ID}-previa`}>
          <div className="rx-bloco-cab">
            <h3 id={`${ID}-previa`}>Como o modelo fica</h3>
            <p>O mesmo cartão de exemplo, com as cores de cada um</p>
          </div>
          <ul className="rx-previas">
            {r?.used_by_models ? (
              <PreviaDoModelo cores={CORES_DE_HOJE} rotulo="Antes: as cores do Liame" sub="O que saía até a confirmação" nomes={nomes} />
            ) : (
              <PreviaDoModelo cores={CORES_DE_HOJE} rotulo="Hoje: as cores do Liame" sub="O que os vídeos usam hoje" nomes={nomes} />
            )}
            <PreviaDoModelo
              cores={identidadeDaVista(vista).colors}
              rotulo="Com as cores da marca"
              sub={proposta ? 'O que sai depois de confirmar' : r?.used_by_models ? 'O que sai a partir de agora' : 'A identidade confirmada'}
              nomes={nomes}
            />
          </ul>
          <ListaDoContraste pares={vista.contrast} nomes={nomes} />
        </div>
        {!podeEditar ? (
          <p className="rx-nota">
            <Icone nome="lock" pequeno />
            <span>Só o Dono e o Administrador confirmam e corrigem a identidade.</span>
          </p>
        ) : proposta ? (
          <div className="rx-acoes">
            <button className="btn btn--primary" type="button" onClick={() => disparar(confirmar())} disabled={ocupado !== null} aria-busy={ocupado === 'confirmar'}>
              <Icone nome="check" pequeno />
              {ocupado === 'confirmar' ? 'Confirmando…' : 'Confirmar a identidade'}
            </button>
            <button className="btn" type="button" onClick={() => abrir(identidadeDaVista(proposta.identity), proposta.suggestion_id)} disabled={ocupado !== null} aria-haspopup="dialog" aria-expanded={gaveta !== null}>
              <Icone nome="pencil" pequeno />
              Corrigir
            </button>
            {descartando ? (
              <ConfirmaNaLinha
                texto={`${confirmada ? 'A proposta sai e a identidade confirmada continua.' : 'A proposta sai, e os modelos seguem com as cores de hoje do Liame.'} Ela não volta enquanto o raio-x propuser a mesma.`}
                rotulo="Descartar"
                rotuloOcupado="Descartando…"
                voltar="Manter"
                ocupado={ocupado === 'descartar'}
                aoConfirmar={() => disparar(descartar())}
                aoCancelar={() => {
                  setDescartando(false);
                  setFocarDescartar((n) => n + 1);
                }}
              />
            ) : (
              <button ref={botaoDescartar} className="btn btn--ghost" type="button" onClick={() => setDescartando(true)} disabled={ocupado !== null}>
                Descartar a proposta
              </button>
            )}
          </div>
        ) : (
          <div className="rx-acoes">
            <button className="btn btn--sm" type="button" onClick={() => confirmada && abrir(identidadeDaVista(confirmada), null)} aria-haspopup="dialog" aria-expanded={gaveta !== null}>
              <Icone nome="pencil" pequeno />
              Corrigir
            </button>
            <Link className="btn btn--sm btn--ghost" href="/marca">
              Ver em Minha marca
            </Link>
          </div>
        )}
      </>
    );
  }

  return (
    <section className="card rx-card" id={ID} aria-labelledby={`${ID}-t`}>
      <div className="rx-card-cab">
        <div>
          <h2 id={`${ID}-t`} ref={titulo} tabIndex={-1}>
            {proposta ? 'Identidade visual proposta' : 'Identidade visual'} {status}
          </h2>
          <p className="card-sub">{sub}</p>
        </div>
      </div>
      {aviso && (
        <div ref={avisoRef} tabIndex={-1} className="rx-aviso">
          <Faixa tipo={aviso.tipo} icone={<Icone nome={aviso.tipo === 'perigo' ? 'alert-circle' : 'info'} />} titulo={aviso.tipo === 'perigo' ? 'Não deu para salvar' : 'Minha marca mudou'} texto={aviso.texto} />
        </div>
      )}
      {corpo}
      {gaveta && r && (
        <GavetaIdentidade
          key={`identidade-${gaveta.vez}`}
          brandId={brandId}
          versao={versao}
          inicial={gaveta.inicial}
          sugestaoId={gaveta.sugestaoId}
          confirmadaAoAbrir={confirmada ? identidadeDaVista(confirmada) : null}
          paleta={imagens?.images?.palette ?? []}
          modelosDoRaioX={imagens?.images?.templates ?? []}
          nomes={nomes}
          reserva={titulo}
          aoSalvar={salvo}
          aoFechar={() => setGaveta(null)}
        />
      )}
    </section>
  );
}

/** As cores por papel: a cor (dado), o nome e o código, para que serve e, na proposta, de onde veio. */
function Cores({ vista, itens, nomes }: { vista: VisualIdentityView; itens: NonNullable<VisualIdentityResponse['proposal']>['items']; nomes: NomesDasCores }) {
  return (
    <div className="rx-bloco" role="group" aria-labelledby={`${ID}-cores`}>
      <div className="rx-bloco-cab">
        <h3 id={`${ID}-cores`}>As cores por papel</h3>
        {itens.length > 0 && <p>De onde veio cada uma, embaixo</p>}
      </div>
      <ul className="rx-papeis">
        {PAPEIS.map((p) => {
          const c = vista.colors[p];
          const origem = origemDoPapel(itens, p);
          return (
            <li key={p} className="rx-papel">
              <i style={{ '--c': c.hex } as CSSProperties} aria-hidden="true" />
              <span>
                <b>{PAPEL[p].nome}:</b> {nomes.get(c.hex) ?? c.name}
                <small className="rx-cod">{c.hex}</small>
                <small>{PAPEL[p].para}</small>
                {origem && <small>{`De onde veio: ${origem.de}.`}</small>}
                {origem?.antes && <small>{`Na confirmada: ${origem.antes}.`}</small>}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
