'use client';

import type { BrandPhoto, ContentPlan, ContentPlanItem, ContentPlanWeek, PostResponse } from '@liame/contracts';
import Link from 'next/link';
import type { ReactNode, RefObject } from 'react';
import type { Decisao } from '@/components/aprovacoes/barra-da-decisao';
import { Faixa } from '@/components/ui/faixa';
import { Icone } from '@/components/ui/icone';
import type { Problema } from '@/lib/api';
import { mensagemDe } from '@/lib/api';
import type { Prova } from '@/lib/chave-de-acesso';
import { AprovarOLote } from './aprovar-o-lote';
import { PecaDaSemana } from './peca-da-semana';
import { diasDaSemana, fraseDaSemana, fraseDaSemanaProposta, LIMITE_DO_LOTE, pecaAprovavel, pecaComOutroTexto, pecasDoLote, semanaPreparando, situacaoDoLote } from './pecas-textos';

// O corpo da página Agenda › Peças da semana (P47, estados 18 e 19; plano de conteúdo, PC6, parte 2; D-PC-3, D-PC-22,
// D-PC-24 e D-PC-25), já com o plano, a semana e os posts: o cabeçalho com a situação do lote, as faixas (o plano que não
// está aprovado, as peças sendo preparadas, quem não aprova, a prévia que não abriu), as peças com a prévia e a aprovação
// do lote com a chave de acesso ou o código do app. Quem aprova post marca, aprova e tira (`acoes.aprovar`); quem cria post
// marca a foto que chegou e pede "Outro texto" (`campanhas.operar`). As chamadas ficam com a tela.

export type CargaDosPosts = { tipo: 'carregando' } | { tipo: 'ok'; mapa: ReadonlyMap<string, PostResponse> } | { tipo: 'erro'; problema: Problema };

type Props = {
  plano: Pick<ContentPlan, 'id' | 'from' | 'to' | 'swaps_used'>;
  /** A situação do plano agora (da leitura das peças). */
  situacaoDoPlano: string;
  itens: ReadonlyMap<string, ContentPlanItem>;
  semana: ContentPlanWeek;
  numero: number;
  posts: CargaDosPosts;
  fotos: ReadonlyMap<string, BrandPhoto>;
  agora: Date;
  podeAprovar: boolean;
  podeOperar: boolean;
  temApp: boolean;
  temChave: boolean;
  /** As peças que a pessoa tirou do lote (desmarcou); as outras que entram vão marcadas. */
  desmarcadas: ReadonlySet<string>;
  /** A ação que está indo: `lote`, `tirar:<item>`, `outro:<item>`. */
  ocupado: string | null;
  confirmandoTirar: string | null;
  /** A peça com a confirmação do "Outro texto" aberta. */
  confirmandoOutro: string | null;
  errosDasPecas: Readonly<Record<string, string>>;
  titulo?: RefObject<HTMLHeadingElement | null>;
  campoCodigo: RefObject<HTMLInputElement | null>;
  aoMarcar: (itemId: string, marcada: boolean) => void;
  aoMarcarTodas: (marcar: boolean) => void;
  aoAprovar: (prova: Prova) => Promise<Decisao>;
  aoPerguntarTirar: (itemId: string) => void;
  aoTirar: (itemId: string) => void;
  aoDesistirTirar: () => void;
  aoPerguntarOutro: (itemId: string) => void;
  aoOutro: (itemId: string) => void;
  aoDesistirOutro: () => void;
  aoMarcarFoto: (itemId: string) => void;
  aoTentarPosts: () => void;
  aoFalharImagem: () => void;
};

const FIM_DO_PLANO: Record<string, string> = { encerrado: 'O plano terminou', cancelado: 'O plano foi cancelado', recusado: 'O calendário foi recusado' };

export function PecasDaSemana(props: Props) {
  const { plano, situacaoDoPlano, itens, semana: w, numero, posts, fotos, agora, temApp, temChave, desmarcadas, ocupado, confirmandoTirar, errosDasPecas, titulo, campoCodigo } = props;
  const aprovado = situacaoDoPlano === 'aprovado';
  const podeAprovar = props.podeAprovar && aprovado;
  const podeOperar = props.podeOperar && aprovado;
  const lote = situacaoDoLote(w, { podeAprovar: props.podeAprovar, agora });
  const dias = diasDaSemana(plano, w.start);
  const mapa = posts.tipo === 'ok' ? posts.mapa : null;
  const postDe = (postId: string | undefined): PostResponse | null | undefined => (!postId ? null : posts.tipo === 'carregando' ? undefined : (mapa?.get(postId) ?? null));
  // Só entra no lote a peça com a prévia na tela: a pessoa aprova o que viu.
  const comPrevia = (p: ContentPlanWeek['pieces'][number]) => !!(p.post && mapa?.has(p.post.id));
  const aprovaveis = w.pieces.filter((p) => pecaAprovavel(p) && comPrevia(p));
  const noLote = pecasDoLote(w, desmarcadas, comPrevia);
  const esperandoFoto = w.pieces.filter((p) => p.status === 'esperando_foto').length;
  const todasMarcadas = aprovaveis.length > 0 && noLote.length === aprovaveis.length;
  // O calendário proposto com peças: a aprovação única (PC13, função `criacao_ia`); sem a função, o proposto não tem peças.
  const unica = situacaoDoPlano === 'proposto' && w.pieces.length > 0;
  const preparando = (aprovado || unica) && semanaPreparando(w);
  // "Outro texto" (D-PC-23): quem cria post, no aprovado e no que espera a aprovação única, como o servidor.
  const podeOutro = props.podeOperar && (aprovado || unica);
  const esperamTodas = w.pieces.filter(pecaAprovavel).length;

  const faixas: ReactNode[] = [];
  if (unica) {
    faixas.push(
      <Faixa
        key="plano"
        tipo="acao"
        icone={<Icone nome="info" />}
        titulo="O calendário espera a aprovação"
        texto='As peças são aprovadas de uma vez em "Aprovar e agendar", no calendário de conteúdo, com a chave de acesso ou o código do app. Nenhuma é aprovada nem tirada por aqui.'
        acao={
          <Link className="btn btn--sm" href={`/agenda/plano?plano=${plano.id}#p51-aprovar`}>
            Ir para &ldquo;Aprovar e agendar&rdquo;
          </Link>
        }
      />,
    );
  } else if (!aprovado) {
    faixas.push(<Faixa key="plano" icone={<Icone nome="info" />} titulo={FIM_DO_PLANO[situacaoDoPlano] ?? 'O calendário não está aprovado'} texto="As peças ficam aqui para consulta. Nenhuma é aprovada nem tirada por aqui." />);
  }
  if (preparando) {
    faixas.push(
      <Faixa
        key="preparando"
        tipo="acao"
        icone={<span className="girando" />}
        titulo="O Social media está preparando as peças"
        texto={
          unica
            ? 'Leva alguns minutos por peça. Esta página lê de novo sozinha; as prontas entram em "Aprovar e agendar", no calendário de conteúdo.'
            : 'Leva alguns minutos por peça. Esta página lê de novo sozinha; as prontas já podem ser aprovadas.'
        }
      />,
    );
  }
  if (aprovado && !props.podeAprovar && esperamTodas > 0) {
    faixas.push(
      <Faixa
        key="quem"
        tipo="acao"
        icone={<Icone nome="eye" />}
        titulo="Você vê as peças, mas não aprova"
        texto={`Quem aprova os posts aprova o lote, com a chave de acesso ou o código do app.${podeOperar ? ' Você marca a foto que chegou para a "Foto a produzir".' : ''}`}
      />,
    );
  }
  if (posts.tipo === 'erro') {
    faixas.push(
      <Faixa
        key="posts"
        tipo="perigo"
        icone={<Icone nome="alert-circle" />}
        titulo="Não deu para abrir a prévia das peças"
        texto={`${mensagemDe(posts.problema)} Sem a prévia, as peças não entram no lote.`}
        acao={
          <button className="btn btn--sm" type="button" onClick={props.aoTentarPosts}>
            <Icone nome="refresh" pequeno />
            Tentar de novo
          </button>
        }
      />,
    );
  }

  return (
    <>
      <div className="p47-cab">
        <div>
          <h1 id="h-pecas" ref={titulo} tabIndex={-1}>
            Peças da semana {numero} · {dias.texto}
          </h1>
          <p>{unica ? fraseDaSemanaProposta(w) : fraseDaSemana(w, agora)}</p>
        </div>
        <div className="p47-acoes">
          <span className={`st ${lote.classe}`}>
            <span className="dot" />
            {lote.esperam ? (props.podeAprovar ? 'Espera a sua aprovação' : 'Espera a aprovação') : lote.rotulo}
          </span>
          {podeAprovar && aprovaveis.length > 0 && (
            <a className="btn btn--sm" href="#p47-lote-aprovar">
              Ir para a aprovação
            </a>
          )}
        </div>
      </div>
      <div className="p47">
        {faixas}
        <section className="card p47-card" aria-labelledby="p47-pecas-t">
          <div className="p47-card-cab">
            <div>
              <h2 id="p47-pecas-t">
                <Icone nome="layers" />
                {w.pieces.length} {w.pieces.length === 1 ? 'peça' : 'peças'}
              </h2>
              <p className="card-sub">
                {lote.linhas.join(' · ')}. {podeAprovar && aprovaveis.length ? 'Cada peça com a prévia de cada canal, como sai: marque as que vão no lote.' : 'Cada peça com a prévia de cada canal, como sai.'}
              </p>
            </div>
            {podeAprovar && aprovaveis.length > 1 && (
              <button className="btn btn--sm btn--ghost" type="button" onClick={() => props.aoMarcarTodas(!todasMarcadas)} disabled={ocupado !== null}>
                {todasMarcadas ? 'Desmarcar todas' : 'Marcar todas'}
              </button>
            )}
          </div>
          {w.pieces.length ? (
            <ul className="p47-pecas" aria-label={`As peças de ${dias.texto}`}>
              {w.pieces.map((p) => (
                <PecaDaSemana
                  key={p.item_id}
                  peca={p}
                  item={itens.get(p.item_id)}
                  post={postDe(p.post?.id)}
                  fotos={fotos}
                  agora={agora}
                  abre={w.opens_at}
                  podeAprovar={podeAprovar}
                  podeOperar={podeOperar}
                  marcada={!desmarcadas.has(p.item_id)}
                  tirando={ocupado === `tirar:${p.item_id}`}
                  bloqueado={ocupado !== null}
                  confirmandoTirar={confirmandoTirar === p.item_id}
                  erro={errosDasPecas[p.item_id] ?? null}
                  aoMarcar={(m) => props.aoMarcar(p.item_id, m)}
                  aoPerguntarTirar={() => props.aoPerguntarTirar(p.item_id)}
                  aoTirar={() => props.aoTirar(p.item_id)}
                  aoDesistirTirar={props.aoDesistirTirar}
                  aoMarcarFoto={() => props.aoMarcarFoto(p.item_id)}
                  aoFalharImagem={props.aoFalharImagem}
                  semAprovacoes={unica}
                  outro={
                    podeOutro && pecaComOutroTexto(p, plano.swaps_used)
                      ? {
                          usadas: plano.swaps_used,
                          confirmando: props.confirmandoOutro === p.item_id,
                          indo: ocupado === `outro:${p.item_id}`,
                          aoPerguntar: () => props.aoPerguntarOutro(p.item_id),
                          aoConfirmar: () => props.aoOutro(p.item_id),
                          aoDesistir: props.aoDesistirOutro,
                        }
                      : undefined
                  }
                />
              ))}
            </ul>
          ) : (
            <p className="lite-frase">Nenhum item do calendário nesta semana.</p>
          )}
        </section>
        {podeAprovar && aprovaveis.length > 0 && (
          <AprovarOLote
            semana={numero}
            marcadas={noLote.length}
            aprovaveis={aprovaveis.length}
            esperandoFoto={esperandoFoto}
            limite={LIMITE_DO_LOTE}
            temApp={temApp}
            temChave={temChave}
            campoCodigo={campoCodigo}
            aoAprovar={props.aoAprovar}
          />
        )}
      </div>
    </>
  );
}
