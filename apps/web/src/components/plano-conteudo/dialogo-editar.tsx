'use client';

import type { BrandPhoto, ContentPlan, ContentPlanItem, ContentPlanPiece, EditContentPlanItemRequest } from '@liame/contracts';
import { type FormEvent, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { Icone } from '@/components/ui/icone';
import { useDialogo } from '@/components/ui/use-dialogo';
import { api, chamar, mensagemDe } from '@/lib/api';
import { disparar } from '@/lib/disparar';
import {
  type CamposDaEdicao,
  camposDoItem,
  corpoDaEdicao,
  errosLocais,
  HASHTAGS_MAX,
  letras,
  listaDeHashtags,
  separarHashtags,
  TEXTO_MAX,
  textoComHashtags,
  tituloDaEdicao,
} from './decisao-textos';
import { fotosQueServem } from './pecas-textos';
import { diaCurto, formatoDoItem, midiaEmPalavras } from './textos';

// "Editar" (mockups/prototipo-plano-cria-com-ia.html, P51 aprovado em 04/12/2026; plano de conteúdo, PC14, parte 2; só com
// a função `criacao_ia`): o diálogo por cima da gaveta do item (o `<dialog>` nativo: o Esc fecha só o de cima). Os campos:
// o dia e a hora pelo seletor nativo, o formato, o texto (com o contador de 2.200), as hashtags, outra mídia de Fotos e a
// capa do Reels. Manda só o que mudou, com o `content_hash` do calendário na tela (`POST .../items/{itemId}/edit`); a
// chamada e a releitura ficam com a tela. A recusa: o topo ("A reconferência barrou N pontos; nada foi salvo.") e o erro de
// cada campo, ligado por `aria-describedby`; o calendário que mudou (409 `plano-mudou`) lê de novo e mantém o que a pessoa
// digitou; o post que já está saindo (409 `post-saindo`) diz que nada mudou.

/** O resultado de salvar: deu certo, ou o topo e o erro de cada campo. */
export type ResultadoDaEdicao = { ok: true } | { ok: false; topo: string; campos: Record<string, string> };

type Props = {
  item: ContentPlanItem;
  /** A peça do item: o texto do post dela é o ponto de partida (sem peça, o texto começa vazio). */
  peca: ContentPlanPiece | null;
  plano: Pick<ContentPlan, 'from' | 'to' | 'brand_id'>;
  /** O `content_hash` do calendário na tela agora (lido na hora de salvar). */
  hash: string;
  podeVerFotos: boolean;
  hoje: string;
  reserva?: RefObject<HTMLElement | null>;
  aoFechar: () => void;
  aoSalvar: (corpo: EditContentPlanItemRequest) => Promise<ResultadoDaEdicao>;
};

const FORMATOS: ReadonlyArray<[string, string]> = [
  ['reels', 'Reels'],
  ['carrossel', 'Carrossel'],
  ['foto', 'Foto'],
  ['story', 'Story'],
];

type Fotos = { tipo: 'parado' } | { tipo: 'carregando' } | { tipo: 'ok'; fotos: BrandPhoto[] } | { tipo: 'erro'; texto: string };

export function DialogoEditar({ item, peca, plano, hash, podeVerFotos, hoje, reserva, aoFechar, aoSalvar }: Props) {
  const ids = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  const topoRef = useRef<HTMLDivElement>(null);
  const { ref, fechar, devolverFoco } = useDialogo({ focoInicial: titulo, reserva });
  const [antes, setAntes] = useState<CamposDaEdicao>(() => camposDoItem(item, null));
  const [c, setC] = useState<CamposDaEdicao>(() => camposDoItem(item, null));
  const [texto, setTexto] = useState<'carregando' | 'ok' | 'sem-peca' | 'erro'>(peca?.post ? 'carregando' : 'sem-peca');
  const tocouNoTexto = useRef(false);
  const [fotos, setFotos] = useState<Fotos>({ tipo: 'parado' });
  const [vendoFotos, setVendoFotos] = useState(false);
  const [enviando, setEnviando] = useState(false);
  /** O clique duplo não manda duas vezes: a edição que está indo segura até a resposta. */
  const indo = useRef(false);
  const [topo, setTopo] = useState<string | null>(null);
  const [erros, setErros] = useState<Record<string, string>>({});
  const f = formatoDoItem(item);
  const postId = peca?.post?.id ?? null;

  // O texto do post da peça (o do Instagram, senão o do primeiro canal): vale como o de partida, se a pessoa ainda não mexeu.
  useEffect(() => {
    if (!postId) return;
    let vivo = true;
    disparar(
      chamar(() => api.GET('/v1/posts/{id}', { params: { path: { id: postId } } })).then((r) => {
        if (!vivo) return;
        if (!r.ok) return setTexto('erro');
        const canal = r.data.channels.find((x) => x.channel === 'instagram') ?? r.data.channels[0];
        const t = separarHashtags(canal?.text ?? '');
        setTexto('ok');
        setAntes((a) => ({ ...a, texto: t.base, hashtags: t.hashtags }));
        if (!tocouNoTexto.current) setC((x) => ({ ...x, texto: t.base, hashtags: t.hashtags }));
      }),
    );
    return () => {
      vivo = false;
    };
  }, [postId]);

  // As Fotos da marca, só quando a pessoa vai escolher (outra mídia ou a foto da capa).
  const precisaDasFotos = vendoFotos || (c.format === 'reels' && c.capa === 'foto');
  useEffect(() => {
    if (!precisaDasFotos || fotos.tipo !== 'parado') return;
    if (!podeVerFotos) return setFotos({ tipo: 'erro', texto: 'Escolher em Fotos pede ver as Fotos, e o seu nível nesta empresa não mostra.' });
    setFotos({ tipo: 'carregando' });
    disparar(
      chamar(() => api.GET('/v1/brand-photos', { params: { query: { brand_id: plano.brand_id } } })).then((r) => {
        setFotos(r.ok ? { tipo: 'ok', fotos: r.data.items } : { tipo: 'erro', texto: `As Fotos não abriram agora. ${mensagemDe(r.problema)}` });
      }),
    );
  }, [precisaDasFotos, fotos.tipo, podeVerFotos, plano.brand_id]);

  useEffect(() => {
    if (topo) topoRef.current?.focus();
  }, [topo]);

  function mudar(parte: Partial<CamposDaEdicao>, campos: readonly string[]) {
    setC((x) => ({ ...x, ...parte }));
    if (campos.some((k) => erros[k])) setErros((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !campos.includes(k))));
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (indo.current || enviando) return;
    const locais = errosLocais(c);
    if (Object.keys(locais).length) {
      setErros(locais);
      setTopo(`${Object.keys(locais).length === 1 ? 'Um campo precisa' : `${Object.keys(locais).length} campos precisam`} de ajuste antes de salvar; nada foi mandado.`);
      return;
    }
    const corpo = corpoDaEdicao(antes, c, hash);
    if (!corpo) {
      setErros({});
      setTopo('Nada mudou: altere algum campo ou cancele.');
      return;
    }
    indo.current = true;
    setEnviando(true);
    setTopo(null);
    setErros({});
    disparar(
      aoSalvar(corpo).then((r) => {
        indo.current = false;
        setEnviando(false);
        if (r.ok) return fechar();
        setErros(r.campos);
        setTopo(r.topo);
      }),
    );
  }

  // O campo com a dica e o erro dele (V101): `aria-describedby` só com os ids que existem.
  const erroDe = (k: string) => (erros[k] ? `${ids}-e-${k}` : null);
  const descrito = (k: string, dica?: string) => [dica, erroDe(k)].filter(Boolean).join(' ') || undefined;
  const invalido = (k: string) => (erros[k] ? true : undefined);
  const erroDoCampo = (k: string) =>
    erros[k] ? (
      <span className="campo-erro" id={`${ids}-e-${k}`}>
        {erros[k]}
      </span>
    ) : null;

  const tags = listaDeHashtags(c.hashtags);
  const n = letras(textoComHashtags(c.texto, tags));
  const story = c.format === 'story';
  const servem = fotos.tipo === 'ok' ? fotosQueServem(fotos.fotos, c.format) : [];
  const capas = fotos.tipo === 'ok' ? fotos.fotos.filter((x) => (x.kind ?? 'foto_produto') === 'foto_produto') : [];
  const escolhida = servem.find((x) => x.id === c.photoId) ?? null;

  const listaDeFotos = (lista: BrandPhoto[], escolha: string | null, aoEscolher: (id: string) => void, rotulo: string) => {
    if (fotos.tipo === 'carregando' || fotos.tipo === 'parado')
      return (
        <p className="lite-frase" role="status">
          Abrindo as Fotos…
        </p>
      );
    if (fotos.tipo === 'erro') return <p className="dialogo-erro">{fotos.texto}</p>;
    if (!lista.length) return <p className="lite-frase">Nada em Fotos serve a este formato. Envie em Fotos e volte aqui.</p>;
    return (
      <ul className="po-fotos" aria-label={rotulo}>
        {lista.map((x) => (
          <li key={x.id}>
            <button
              className="po-foto-op"
              type="button"
              aria-pressed={escolha === x.id}
              aria-label={`${x.product ?? 'Sem produto'}${x.description ? `: ${x.description}` : ''}`}
              onClick={() => aoEscolher(x.id)}
              disabled={enviando}
            >
              <img src={x.thumbnail_url} alt="" referrerPolicy="no-referrer" />
            </button>
          </li>
        ))}
      </ul>
    );
  };

  return (
    <dialog
      ref={ref}
      className="dialogo dialogo--largo p51-editar"
      aria-labelledby={`${ids}-t`}
      onClose={() => {
        aoFechar();
        devolverFoco();
      }}
      onCancel={(e) => {
        // Salvando, o Esc espera a resposta (a edição não fica pela metade na tela).
        if (enviando) e.preventDefault();
      }}
    >
      <form className="dialogo-form" onSubmit={enviar} noValidate>
        <div className="dialogo-cab">
          <div className="dlg-titulo">
            <h2 id={`${ids}-t`} ref={titulo} tabIndex={-1}>
              {tituloDaEdicao(f.nome, diaCurto(item.day))}
            </h2>
            <p>Mude só o que quiser. Ao salvar, o item passa de novo pelas regras R1 a R8 e pela conferência do texto; o que barrar volta aqui, campo a campo.</p>
          </div>
          <button className="btn btn--icon btn--ghost" type="button" onClick={fechar} aria-label="Fechar" disabled={enviando}>
            <Icone nome="x" />
          </button>
        </div>
        <div className="dialogo-corpo">
          {topo && (
            <div className="dialogo-erro" id="p51-ed-erros" role="alert" ref={topoRef} tabIndex={-1}>
              <Icone nome="alert-circle" pequeno />
              <span>{topo}</span>
            </div>
          )}
          <div className="p47-duas">
            <div className="campo">
              <label htmlFor={`${ids}-dia`}>Dia</label>
              <input
                className="input"
                type="date"
                id={`${ids}-dia`}
                min={plano.from < hoje ? hoje : plano.from}
                max={plano.to}
                value={c.day}
                onChange={(e) => mudar({ day: e.target.value }, ['day'])}
                disabled={enviando}
                aria-invalid={invalido('day')}
                aria-describedby={descrito('day')}
              />
              {erroDoCampo('day')}
            </div>
            <div className="campo">
              <label htmlFor={`${ids}-hora`}>Hora</label>
              <input
                className="input"
                type="time"
                id={`${ids}-hora`}
                value={c.time}
                onChange={(e) => mudar({ time: e.target.value }, ['time'])}
                disabled={enviando}
                aria-invalid={invalido('time')}
                aria-describedby={descrito('time', `${ids}-hora-d`)}
              />
              <span className="campo-dica" id={`${ids}-hora-d`}>
                Horário da loja, entre 8h e 22h (R1).
              </span>
              {erroDoCampo('time')}
            </div>
          </div>
          <div className="campo">
            <label htmlFor={`${ids}-fmt`}>Formato</label>
            <select
              className="input"
              id={`${ids}-fmt`}
              value={c.format}
              onChange={(e) => mudar({ format: e.target.value }, ['format', 'photo_id', 'text'])}
              disabled={enviando}
              aria-invalid={invalido('format')}
              aria-describedby={descrito('format')}
            >
              {FORMATOS.map(([v, nome]) => (
                <option key={v} value={v}>
                  {nome}
                </option>
              ))}
            </select>
            {erroDoCampo('format')}
          </div>
          <div className="campo">
            <span className="rotulo" id={`${ids}-midia-t`}>
              Mídia
            </span>
            <span className="campo-dica" id={`${ids}-midia-d`}>
              {escolhida ? `Nova: ${escolhida.product ?? 'Sem produto'}${escolhida.description ? `, ${escolhida.description}` : ''}.` : `Agora: ${midiaEmPalavras(item, hoje)}.`}
            </span>
            <div>
              <button
                className="btn btn--sm"
                type="button"
                aria-expanded={vendoFotos}
                aria-controls={vendoFotos ? `${ids}-midia` : undefined}
                aria-describedby={descrito('photo_id', `${ids}-midia-d`)}
                onClick={() => setVendoFotos((v) => !v)}
                disabled={enviando}
              >
                <Icone nome="camera" pequeno />
                Escolher outra de Fotos
              </button>
            </div>
            {vendoFotos && (
              <div id={`${ids}-midia`} role="group" aria-labelledby={`${ids}-midia-t`}>
                {listaDeFotos(servem, c.photoId, (id) => mudar({ photoId: id }, ['photo_id']), 'Fotos da marca que servem a este formato')}
              </div>
            )}
            {erroDoCampo('photo_id')}
          </div>
          <div className="campo">
            <label htmlFor={`${ids}-texto`}>Texto do post</label>
            <textarea
              className="input"
              id={`${ids}-texto`}
              rows={6}
              value={c.texto}
              onChange={(e) => {
                tocouNoTexto.current = true;
                mudar({ texto: e.target.value }, ['text']);
              }}
              disabled={enviando || story}
              aria-invalid={invalido('text')}
              aria-describedby={descrito('text', `${ids}-texto-d`)}
            />
            <span className="campo-dica" id={`${ids}-texto-d`}>
              {story
                ? 'O Story não leva legenda. No Story de foto, o texto curto na imagem é escrito pelo Social media.'
                : `${n.toLocaleString('pt-BR')} de ${TEXTO_MAX.toLocaleString('pt-BR')} letras.${texto === 'carregando' ? ' Abrindo o texto da peça…' : texto === 'erro' ? ' O texto da peça não abriu agora: o que você escrever aqui vale no lugar dele.' : texto === 'sem-peca' ? ' A peça ainda não foi feita: sem texto aqui, o Social media escreve.' : ''}`}
            </span>
            {erroDoCampo('text')}
          </div>
          <div className="campo">
            <label htmlFor={`${ids}-tags`}>Hashtags</label>
            <input
              className="input"
              type="text"
              id={`${ids}-tags`}
              value={c.hashtags}
              onChange={(e) => {
                tocouNoTexto.current = true;
                mudar({ hashtags: e.target.value }, ['hashtags']);
              }}
              disabled={enviando || story}
              autoComplete="off"
              aria-invalid={invalido('hashtags')}
              aria-describedby={descrito('hashtags', `${ids}-tags-d`)}
            />
            <span className="campo-dica" id={`${ids}-tags-d`}>
              {tags.length} de até {HASHTAGS_MAX}, separadas por espaço (R2).
            </span>
            {erroDoCampo('hashtags')}
          </div>
          {c.format === 'reels' && (
            <fieldset className="campo" aria-describedby={descrito('cover_offset_ms', descrito('cover_photo_id'))}>
              <legend>Capa do Reels</legend>
              <div className="campo-linha">
                {(
                  [
                    ['video', 'A do próprio vídeo'],
                    ['quadro', 'Um quadro do vídeo'],
                    ['foto', 'Uma foto de Fotos'],
                  ] as const
                ).map(([v, rotulo]) => (
                  <label key={v} htmlFor={`${ids}-capa-${v}`}>
                    <input
                      type="radio"
                      id={`${ids}-capa-${v}`}
                      name={`${ids}-capa`}
                      checked={c.capa === v}
                      onChange={() => mudar({ capa: v }, ['cover_offset_ms', 'cover_photo_id'])}
                      disabled={enviando}
                    />{' '}
                    {rotulo}
                  </label>
                ))}
              </div>
              {c.capa === 'quadro' && (
                <div className="campo">
                  <label htmlFor={`${ids}-quadro`}>Segundo do vídeo</label>
                  <input
                    className="input"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={900}
                    step={0.5}
                    id={`${ids}-quadro`}
                    value={c.quadroSeg}
                    onChange={(e) => mudar({ quadroSeg: e.target.value }, ['cover_offset_ms'])}
                    disabled={enviando}
                    aria-invalid={invalido('cover_offset_ms')}
                    aria-describedby={descrito('cover_offset_ms')}
                  />
                </div>
              )}
              {c.capa === 'foto' && listaDeFotos(capas, c.capaFotoId, (id) => mudar({ capaFotoId: id }, ['cover_photo_id']), 'Fotos da marca para a capa')}
              {erroDoCampo('cover_offset_ms')}
              {erroDoCampo('cover_photo_id')}
            </fieldset>
          )}
        </div>
        <div className="dialogo-acoes">
          <button className="btn" type="button" onClick={fechar} disabled={enviando}>
            Cancelar
          </button>
          <button className="btn btn--primary" type="submit" data-p51-salvar disabled={enviando} aria-busy={enviando || undefined}>
            <Icone nome="check" pequeno />
            {enviando ? 'Salvando e conferindo…' : 'Salvar e conferir'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
