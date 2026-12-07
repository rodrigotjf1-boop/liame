'use client';

import type { BrandPhoto } from '@liame/contracts';
import { type FormEvent, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { FOTO_EDITADA_NO_INSTAGRAM } from '@/components/agenda/marca-de-ia-textos';
import { Icone } from '@/components/ui/icone';
import { useDialogo } from '@/components/ui/use-dialogo';
import { api, chamar, mensagemDe, type Problema } from '@/lib/api';
import { disparar } from '@/lib/disparar';
import { BibliotecaDaFoto } from './biblioteca-da-foto';
import { resumoDaEdicao } from './edicao';
import { TelaDoVideo } from './tela-do-video';
import { TrechosDoVideo } from './trechos-do-video';
import { type CorteDoDetalhe, tempoTxt } from './video-montado/momentos';
import {
  canaisDoVideo,
  DESCRICAO_MAX,
  deitado,
  duracaoPorExtenso,
  ehVideo,
  medidas,
  medidasDoVideo,
  mudancas,
  NOTA_DE_NITIDEZ,
  NOTA_DEITADO,
  nomeDoProduto,
  notaDoRecorte,
  quemEnviou,
} from './textos';
import { textoDaOrigem } from './trazer-textos';

// Uma foto (P20, gaveta à direita): a foto inteira, as notas para o Instagram, o produto (os de Minha marca, ou "Sem
// produto"), o que aparece nela (opcional), as medidas e quem enviou. Quem envia muda e apaga; quem só vê, vê.
// O vídeo (A6 · Z10, parte 2; P37): o vídeo para assistir, a nota de deitado, o mesmo produto e "o que aparece", onde
// ele pode sair, a duração, as medidas como a loja gravou e quem enviou.

type Props = {
  foto: BrandPhoto;
  produtos: string[];
  podeMudar: boolean;
  /** A confirmação de apagar está aberta (por cima da gaveta). */
  apagando: boolean;
  agora: Date;
  reserva: RefObject<HTMLElement | null>;
  aoSalvar: (foto: BrandPhoto, mudou: boolean) => void;
  aoPedirApagar: () => void;
  /** A foto saiu (apagada por outra pessoa) ou a função foi desligada: a tela lê a lista de novo. */
  aoMudarLa: (problema: Problema) => void;
  /** O produto saiu de Minha marca enquanto a gaveta estava aberta: a tela lê os produtos de novo. */
  aoProdutosMudarem: () => void;
  /** A foto inteira não carregou (o endereço de 5 minutos venceu): a tela pede endereços novos. */
  aoFalharImagem: () => void;
  aoFechar: () => void;
  /** O vídeo pronto dos "Melhores momentos" (A6 · Z16; P46): quantos vídeos e os cortes que o Social media escolheu. */
  momentos?: { videos: number; cortes: CorteDoDetalhe[] } | null;
  /** "Editar foto" pelo DMS Graph (F4): nulo sem a ligação, sem a permissão, no vídeo e na foto já editada. */
  aoEditar?: (() => void) | null;
  /**
   * A biblioteca por código (PC3, parte 1; P48, estado 20): hoje no fuso da loja, o nome da outra foto, "Ver a outra" e o
   * que fazer com a correção. Nulo com a função desligada (a foto vem sem `quality`).
   */
  biblioteca?: {
    hoje: string;
    nomeDa: (id: string) => string;
    aoVerOutra: (id: string) => void;
    aoCorrigido: (foto: BrandPhoto, aviso: string, outrasMudaram: boolean) => void;
  } | null;
  /**
   * "Montar um vídeo com este" nos trechos do vídeo (PC3, parte 4; P48, estado `fotos-video`): abre "Montar um vídeo" no
   * modelo Os melhores momentos, com este vídeo. Nulo quando não dá (quem só vê, a função desligada, o vídeo que não serve).
   */
  aoMontarComEste?: (() => void) | null;
};

export function GavetaFoto({
  foto,
  produtos,
  podeMudar,
  apagando,
  agora,
  reserva,
  aoSalvar,
  aoPedirApagar,
  aoMudarLa,
  aoProdutosMudarem,
  aoFalharImagem,
  aoFechar,
  momentos = null,
  aoEditar = null,
  biblioteca = null,
  aoMontarComEste = null,
}: Props) {
  const ids = useId();
  const campo = useRef<HTMLSelectElement>(null);
  const fecharBt = useRef<HTMLButtonElement>(null);
  const corpo = useRef<HTMLDivElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const { ref, fechar, devolverFoco } = useDialogo({ focoInicial: podeMudar ? campo : fecharBt, reserva });
  const [produto, setProduto] = useState(foto.product ?? '');
  const [descricao, setDescricao] = useState(foto.description);
  const [erro, setErro] = useState<{ texto: string; produto: boolean } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const nome = nomeDoProduto(foto.product);
  const video = ehVideo(foto);
  const recorte = video ? null : notaDoRecorte(foto.instagram_crop);
  const ehDeitado = video && deitado(foto);
  const foraDaMarca = foto.product !== null && !produtos.includes(foto.product);

  // O erro aparece no começo da gaveta: ela rola até ele.
  useEffect(() => {
    if (erro) corpo.current?.scrollTo({ top: 0 });
  }, [erro]);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const corpoDoPedido = mudancas(foto, produto, descricao);
    if (!corpoDoPedido) {
      aoSalvar(foto, false);
      return fechar();
    }
    setErro(null);
    setEnviando(true);
    const r = await chamar(() => api.PATCH('/v1/brand-photos/{id}', { params: { path: { id: foto.id } }, body: corpoDoPedido }));
    setEnviando(false);
    if (r.ok) {
      aoSalvar(r.data, true);
      return fechar();
    }
    if (r.problema.code === 'foto-nao-encontrada' || r.problema.code === 'funcao-desligada') return aoMudarLa(r.problema);
    if (r.problema.code === 'produto-fora-da-marca') {
      aoProdutosMudarem();
      setErro({ texto: 'Este produto saiu de Minha marca. Escolha outro, ou "Sem produto".', produto: true });
      campo.current?.focus();
      return;
    }
    setErro({ texto: mensagemDe(r.problema), produto: false });
  }

  const origem = textoDaOrigem(foto, agora);
  const fatos: [string, string][] = [
    ...(podeMudar ? [] : ([['Produto', nome], ...(foto.description ? [['O que aparece', foto.description]] : [])] as [string, string][])),
    ...((video
      ? [
          ...(foto.video ? [['Duração', duracaoPorExtenso(foto.video.duration_ms)]] : []),
          ['Medidas', medidasDoVideo(foto)],
          ['Enviado', quemEnviou(foto, agora)],
        ]
      : [
          ['Medidas', medidas(foto)],
          // A foto trazida do Instagram (PC3, parte 3; D-PC-38; P48): a origem, e quem pediu para trazer.
          ...(origem ? [['Origem', origem]] : []),
          [origem ? 'Trazida' : 'Enviada', quemEnviou(foto, agora)],
        ]) as [string, string][]),
  ];

  return (
    <dialog
      ref={ref}
      className="dialogo dialogo--lado ft-gaveta"
      aria-labelledby={`${ids}-t`}
      onClose={() => {
        aoFechar();
        devolverFoco();
      }}
      onClick={(e) => {
        if (e.target === ref.current && !enviando) fechar();
      }}
    >
      <form className="dialogo-form" onSubmit={(e) => disparar(salvar(e))} noValidate>
        <div className="dialogo-cab">
          <div className="dlg-titulo">
            <p className="rotulo-marca">{video ? 'Vídeo' : 'Foto'}</p>
            <h2 id={`${ids}-t`} ref={titulo} tabIndex={-1}>
              {nome}
            </h2>
          </div>
          <button className="btn btn--icon btn--ghost" type="button" ref={fecharBt} onClick={fechar} aria-label="Fechar" disabled={enviando}>
            <Icone nome="x" />
          </button>
        </div>
        <div className="dialogo-corpo" ref={corpo}>
          {erro && (
            <p className="dialogo-erro" role="alert">
              <Icone nome="alert" pequeno />
              <span>{erro.texto}</span>
            </p>
          )}
          {video ? (
            <TelaDoVideo foto={foto} aoFalhar={aoFalharImagem} />
          ) : (
            <img className="ft-ver" src={foto.url} alt={foto.description || `Foto do produto: ${nome}`} referrerPolicy="no-referrer" onError={aoFalharImagem} />
          )}
          {biblioteca && foto.quality && (
            <BibliotecaDaFoto
              parte="avisos"
              foto={foto}
              hoje={biblioteca.hoje}
              agora={agora}
              focoDepois={titulo}
              nomeDa={biblioteca.nomeDa}
              podeCorrigir={podeMudar}
              ocupada={enviando}
              aoVerOutra={biblioteca.aoVerOutra}
              aoCorrigido={biblioteca.aoCorrigido}
              aoMudarLa={aoMudarLa}
            />
          )}
          {/* Os trechos do vídeo (PC3, parte 4; P48, estado `fotos-video`), com a biblioteca por código ligada. A chave pelo
              vídeo: a gaveta que passa para outro vídeo ("ver a outra") começa a parte do zero, sem os trechos nem o prazo
              do anterior. */}
          {video && biblioteca && <TrechosDoVideo key={`trechos-${foto.id}`} foto={foto} aoMontar={aoMontarComEste} aoMudarLa={aoMudarLa} />}
          {foto.edited && (
            <p className="ft-nota">
              <Icone nome="info" pequeno />
              <span>
                {resumoDaEdicao(foto)} Ela sai em post, carrossel e Story; a campanha paga e o vídeo montado usam a foto original. {FOTO_EDITADA_NO_INSTAGRAM}
              </span>
            </p>
          )}
          {foto.montage_id && (
            <p className="ft-nota">
              <Icone nome="video" pequeno />
              <span>
                {momentos
                  ? `Montado pelo Liame com o modelo Os melhores momentos, a partir de ${momentos.videos === 1 ? '1 vídeo' : `${momentos.videos} vídeos`} de Fotos. Não é vídeo gerado por IA: são pedaços dos vídeos da loja, como ela gravou, com as legendas por cima.`
                  : 'Montado pelo Liame a partir das Fotos da marca. Dali, vai para um post (Reels), um Story ou uma campanha nova, com a aprovação de sempre.'}
              </span>
            </p>
          )}
          {momentos && (
            <section className="vm-det" aria-labelledby={`${ids}-det-t`}>
              <h3 className="rotulo-marca" id={`${ids}-det-t`}>
                Cortes escolhidos pelo Social media (IA)
              </h3>
              <p className="campo-dica">O Social media viu os quadros dos vídeos e escolheu os pedaços, a ordem e as legendas; o Compliance conferiu as legendas. As imagens são as da loja.</p>
              <ol className="vm-det-lista">
                {momentos.cortes.map((c, i) => (
                  <li key={`${i}-${c.start_ms}`}>
                    {c.capa ? <img src={c.capa} alt="" decoding="async" loading="lazy" referrerPolicy="no-referrer" /> : <span className="vm-det-sem" aria-hidden="true" />}
                    <span>
                      <b>
                        {i + 1}. Vídeo {c.video + 1} · de {tempoTxt(c.start_ms)} a {tempoTxt(c.end_ms)}
                      </b>
                      <small>{c.caption ? `“${c.caption}”` : 'sem legenda'}</small>
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          )}
          {ehDeitado && (
            <p className="ft-nota ft-nota--aviso">
              <Icone nome="alert" pequeno />
              <span>{NOTA_DEITADO}</span>
            </p>
          )}
          {recorte && (
            <p className="ft-nota">
              <Icone nome="info" pequeno />
              <span>{recorte}</span>
            </p>
          )}
          {/* Com a biblioteca por código, o aviso de pequena fica nos avisos dela (com "A foto está boa"). */}
          {foto.narrow_for_instagram && !(biblioteca && foto.quality) && (
            <p className="ft-nota ft-nota--aviso">
              <Icone nome="alert" pequeno />
              <span>{NOTA_DE_NITIDEZ}</span>
            </p>
          )}
          {podeMudar && (
            <>
              <div className="campo">
                <label htmlFor={`${ids}-produto`}>Produto</label>
                <select
                  className="input"
                  id={`${ids}-produto`}
                  ref={campo}
                  value={produto}
                  onChange={(e) => {
                    setProduto(e.target.value);
                    if (erro?.produto) setErro(null);
                  }}
                  aria-describedby={`${ids}-produto-dica`}
                  aria-invalid={erro?.produto ? true : undefined}
                  disabled={enviando}
                >
                  {foraDaMarca && <option value={foto.product ?? ''}>{`${foto.product} (saiu de Minha marca)`}</option>}
                  {produtos.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                  <option value="">Sem produto</option>
                </select>
                <span className="campo-dica" id={`${ids}-produto-dica`}>
                  Os produtos vêm de Minha marca.
                </span>
              </div>
              <div className="campo">
                <label htmlFor={`${ids}-desc`}>
                  {video ? 'O que aparece no vídeo' : 'O que aparece na foto'} <span className="campo-dica">(opcional)</span>
                </label>
                <textarea
                  className="input"
                  id={`${ids}-desc`}
                  rows={2}
                  maxLength={DESCRICAO_MAX}
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                  aria-describedby={`${ids}-desc-n`}
                  disabled={enviando}
                />
                <span className="ft-contador" id={`${ids}-desc-n`}>
                  {descricao.length} de {DESCRICAO_MAX}
                </span>
              </div>
            </>
          )}
          {video && (
            <section aria-labelledby={`${ids}-canais`}>
              <h3 className="rotulo-marca" id={`${ids}-canais`}>
                Onde pode sair
              </h3>
              <ul className="ft-canais">
                {canaisDoVideo(ehDeitado).map((c) => (
                  <li key={c.canal} className={c.tipo === 'voce' ? 'ft-canal-voce' : undefined}>
                    <Icone nome={c.tipo === 'voce' ? 'arrow-right' : 'check-circle'} pequeno />
                    <span>
                      <b>{c.canal}</b>: {c.detalhe}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <dl className="ft-fatos">
            {fatos.map(([t, d]) => (
              <div key={t}>
                <dt>{t}</dt>
                <dd>{d}</dd>
              </div>
            ))}
          </dl>
          {foto.origin?.permalink && (
            <p className="ft-nota ft-origem" data-ft-origem={foto.origin.media_id}>
              <Icone nome="instagram" pequeno />
              <a href={foto.origin.permalink} target="_blank" rel="noopener noreferrer">
                Ver o post de onde ela veio
              </a>
            </p>
          )}
          {biblioteca && foto.quality && (
            <BibliotecaDaFoto
              parte="uso"
              foto={foto}
              hoje={biblioteca.hoje}
              agora={agora}
              focoDepois={titulo}
              nomeDa={biblioteca.nomeDa}
              podeCorrigir={podeMudar}
              ocupada={enviando}
              aoVerOutra={biblioteca.aoVerOutra}
              aoCorrigido={biblioteca.aoCorrigido}
              aoMudarLa={aoMudarLa}
            />
          )}
        </div>
        <div className="dialogo-acoes">
          {podeMudar ? (
            <>
              <button className="btn btn--perigo" type="button" onClick={aoPedirApagar} aria-haspopup="dialog" aria-expanded={apagando} disabled={enviando}>
                <Icone nome="trash" />
                {video ? 'Apagar vídeo' : 'Apagar foto'}
              </button>
              {aoEditar && (
                <button className="btn" type="button" onClick={aoEditar} disabled={enviando}>
                  <Icone nome="image" />
                  Editar foto
                </button>
              )}
              <span className="spacer" />
              <button className="btn" type="button" onClick={fechar} disabled={enviando}>
                Cancelar
              </button>
              <button className="btn btn--primary" type="submit" disabled={enviando}>
                {enviando ? 'Salvando…' : 'Salvar'}
              </button>
            </>
          ) : (
            <button className="btn" type="button" onClick={fechar}>
              Fechar
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
