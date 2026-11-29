'use client';

import type { ContentBrandColor, ContentImageTemplate, VisualIdentity, VisualIdentityResponse } from '@liame/contracts';
import { VISUAL_IDENTITY_LIMITS } from '@liame/contracts';
import { type CSSProperties, type FormEvent, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { Icone } from '@/components/ui/icone';
import { useDialogo } from '@/components/ui/use-dialogo';
import { api, chamar, mensagemDe } from '@/lib/api';
import { disparar } from '@/lib/disparar';
import {
  codigoDaCor,
  contagemDasNotas,
  contrastesDasCores,
  corComNome,
  type ErrosDaGaveta,
  errosDoRascunho,
  errosDoServidor,
  identidadeDaVista,
  identidadeDoRascunho,
  linhaDoModelo,
  lugarDoTexto,
  mesmaIdentidade,
  type NomesDasCores,
  PAPEIS,
  PAPEL,
  type Papel,
  type Rascunho,
  rascunhoDe,
  recusaDaIdentidade,
} from './imagens-textos';
import { ListaDoContraste, PreviaDoModelo } from './previa-do-modelo';

// "Corrigir a identidade visual" (P48, estado 11): a gaveta com a cor de cada papel (a paleta da marca, o seletor de cor do
// navegador e o código), o contraste conferido na hora (a mesma conta do servidor; o par que não alcança 4,5:1 mostra o
// número e a tinta que o modelo vai usar, e nunca impede), os modelos da marca (com o nome que a pessoa der) e as
// observações. Confirmar salva na hora uma versão nova de Minha marca, sem o código do app (D-PC-31). Se outra pessoa
// salvou enquanto esta corrigia (409), a gaveta lê a versão nova, guarda o que a pessoa escolheu, diz o que aconteceu e
// junta na versão seguinte ao confirmar de novo.

type Props = {
  brandId: string;
  /** A versão de Minha marca que a pessoa abriu (0 quando o dossiê estava vazio). */
  versao: number;
  /** A identidade de partida: a proposta, a confirmada ou as cores escolhidas para começar. */
  inicial: VisualIdentity;
  /** A proposta de onde a pessoa partiu (ela fica como usada), ou nada. */
  sugestaoId: string | null;
  /** A identidade confirmada quando a gaveta abriu (para dizer, num conflito, se ela também mudou). */
  confirmadaAoAbrir: VisualIdentity | null;
  paleta: readonly ContentBrandColor[];
  modelosDoRaioX: readonly ContentImageTemplate[];
  nomes: NomesDasCores;
  reserva: RefObject<HTMLElement | null>;
  aoSalvar: (r: VisualIdentityResponse, mudou: boolean) => void;
  aoFechar: () => void;
};

type Conflito = { versao: number; quem: string; identidadeMudou: boolean };

/** Os erros sem os campos dados (o campo corrigido some da lista). */
const semOs = (e: ErrosDaGaveta, ...campos: string[]): ErrosDaGaveta => Object.fromEntries(Object.entries(e).filter(([k]) => !campos.includes(k)));

export function GavetaIdentidade({ brandId, versao, inicial, sugestaoId, confirmadaAoAbrir, paleta, modelosDoRaioX, nomes, reserva, aoSalvar, aoFechar }: Props) {
  const ids = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  const formulario = useRef<HTMLFormElement>(null);
  const corpo = useRef<HTMLDivElement>(null);
  const erroGeralRef = useRef<HTMLParagraphElement>(null);
  const { ref, fechar, devolverFoco } = useDialogo({ focoInicial: titulo, reserva });
  const [rascunho, setRascunho] = useState<Rascunho>(() => rascunhoDe(inicial, modelosDoRaioX));
  const [erros, setErros] = useState<ErrosDaGaveta>({});
  const [erroGeral, setErroGeral] = useState('');
  const [conflito, setConflito] = useState<Conflito | null>(null);
  const [sugestao, setSugestao] = useState(sugestaoId);
  const [base, setBase] = useState(versao);
  const [enviando, setEnviando] = useState(false);
  const [focoNoErro, setFocoNoErro] = useState(0);
  const [anuncio, setAnuncio] = useState('');
  const confirmadaConhecida = useRef(confirmadaAoAbrir);

  // O foco vai para o primeiro campo com erro (ou para a mensagem geral) depois que o erro aparece na tela (V86).
  useEffect(() => {
    if (!focoNoErro) return;
    const campo = formulario.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (campo) campo.focus();
    else erroGeralRef.current?.focus();
  }, [focoNoErro]);

  const pares = contrastesDasCores(rascunho.cores);
  const marcados = rascunho.modelos.filter((m) => m.marcado).length;
  const noLimite = marcados >= VISUAL_IDENTITY_LIMITS.templates;

  function mudarCor(p: Papel, hex: string, anunciar = false) {
    setRascunho((r) => ({ ...r, cores: { ...r.cores, [p]: hex }, codigos: { ...r.codigos, [p]: hex } }));
    setErros((e) => semOs(e, `cor-${p}`));
    if (anunciar) setAnuncio(`${PAPEL[p].nome}: ${corComNome(hex, nomes)}.`);
  }

  function escreverCodigo(p: Papel, texto: string) {
    const cor = codigoDaCor(texto);
    setRascunho((r) => ({ ...r, codigos: { ...r.codigos, [p]: texto }, cores: cor ? { ...r.cores, [p]: cor } : r.cores }));
    if (cor) setErros((e) => semOs(e, `cor-${p}`));
    else if (texto.trim().length >= 7) setErros((e) => ({ ...e, [`cor-${p}`]: 'Use o código de 6 dígitos, como #c8232c.' }));
  }

  function conferirCodigo(p: Papel) {
    if (codigoDaCor(rascunho.codigos[p]) === null) setErros((e) => ({ ...e, [`cor-${p}`]: 'Use o código de 6 dígitos, como #c8232c.' }));
  }

  function marcarModelo(chave: string, marcado: boolean) {
    setRascunho((r) => ({ ...r, modelos: r.modelos.map((m) => (m.chave === chave ? { ...m, marcado } : m)) }));
    if (!marcado) setErros((e) => semOs(e, `modelo-${chave}`, 'modelos'));
  }

  function nomearModelo(chave: string, name: string) {
    setRascunho((r) => ({ ...r, modelos: r.modelos.map((m) => (m.chave === chave ? { ...m, name } : m)) }));
    setErros((e) => semOs(e, `modelo-${chave}`));
  }

  async function confirmar(e: FormEvent) {
    e.preventDefault();
    if (enviando) return;
    setErroGeral('');
    const recusas = errosDoRascunho(rascunho);
    if (Object.keys(recusas).length) {
      setErros(recusas);
      setFocoNoErro((n) => n + 1);
      return;
    }
    setEnviando(true);
    const body = { brand_id: brandId, base_version: base, identity: identidadeDoRascunho(rascunho), ...(sugestao ? { suggestion_id: sugestao } : {}), ...(conflito ? { merged: true } : {}) };
    const r = await chamar(() => api.PUT('/v1/brand-dossier/visual-identity', { body }));
    if (r.ok) {
      setEnviando(false);
      aoSalvar(r.data, (r.data.version?.version ?? 0) !== base);
      return fechar();
    }
    const recusa = recusaDaIdentidade(r.problema, mensagemDe(r.problema));
    if (recusa.tipo === 'versao' || recusa.tipo === 'decidida') {
      // A versão (ou a proposta) mudou: lê a identidade de agora e guarda o que a pessoa escolheu, para confirmar de novo.
      const agora = await chamar(() => api.GET('/v1/brand-dossier/visual-identity', { params: { query: { brand_id: brandId } } }));
      setEnviando(false);
      if (!agora.ok) {
        setErroGeral(mensagemDe(agora.problema));
        setFocoNoErro((n) => n + 1);
        return;
      }
      const confirmadaAgora = agora.data.confirmed ? identidadeDaVista(agora.data.confirmed) : null;
      if (sugestao && agora.data.proposal?.suggestion_id !== sugestao) setSugestao(null);
      setBase(agora.data.version?.version ?? 0);
      if (recusa.tipo === 'versao') {
        setConflito({
          versao: agora.data.version?.version ?? 0,
          quem: agora.data.version?.created_by?.name ?? 'Outra pessoa',
          identidadeMudou: !mesmaIdentidade(confirmadaAgora, confirmadaConhecida.current),
        });
      } else setErroGeral(`${recusa.texto} As cores que você escolheu continuam aqui: confirme para salvar como estão.`);
      confirmadaConhecida.current = confirmadaAgora;
      setAnuncio('Minha marca mudou enquanto você corrigia. Confira o aviso no começo da gaveta.');
      corpo.current?.scrollTo({ top: 0 });
      if (recusa.tipo === 'decidida') setFocoNoErro((n) => n + 1);
      return;
    }
    setEnviando(false);
    const doServidor = r.problema.status === 400 ? errosDoServidor(r.problema, rascunho) : {};
    if (Object.keys(doServidor).length) setErros((x) => ({ ...x, ...doServidor }));
    else setErroGeral(recusa.texto);
    setFocoNoErro((n) => n + 1);
  }

  return (
    <dialog
      ref={ref}
      className="dialogo dialogo--lado"
      aria-labelledby={`${ids}-t`}
      onClose={() => {
        aoFechar();
        devolverFoco();
      }}
      onClick={(e) => {
        if (e.target === ref.current && !enviando) fechar();
      }}
    >
      <form ref={formulario} className="dialogo-form" onSubmit={(e) => disparar(confirmar(e))} noValidate>
        <div className="dialogo-cab">
          <div className="dlg-titulo">
            <p className="rotulo-marca">Minha marca</p>
            <h2 id={`${ids}-t`} ref={titulo} tabIndex={-1}>
              Corrigir a identidade visual
            </h2>
            <p className="card-sub">As cores de cada papel, os modelos e as observações</p>
          </div>
          <button className="btn btn--icon btn--ghost" type="button" onClick={fechar} aria-label="Fechar" disabled={enviando}>
            <Icone nome="x" />
          </button>
        </div>
        <div className="dialogo-corpo rx-gaveta" ref={corpo}>
          {erroGeral && (
            <p className="dialogo-erro" role="alert" tabIndex={-1} ref={erroGeralRef}>
              <Icone nome="alert" pequeno />
              <span>{erroGeral}</span>
            </p>
          )}
          {conflito && (
            <div className="mk-info" role="status">
              <Icone nome="info" pequeno />
              <span>
                {`Enquanto você corrigia, ${conflito.quem} confirmou a versão ${conflito.versao} de Minha marca. `}
                {conflito.identidadeMudou
                  ? `A identidade visual também mudou: confirmar agora deixa valendo o que está nesta gaveta, na versão ${conflito.versao + 1}.`
                  : `A sua identidade entra junto, na versão ${conflito.versao + 1}, e nada do que foi feito se perde.`}
              </span>
            </div>
          )}
          <div className="rx-g-bloco" role="group" aria-labelledby={`${ids}-previa`}>
            <h3 id={`${ids}-previa`}>Como o modelo fica</h3>
            <div className="rx-g-previa">
              <ul className="rx-previas">
                <PreviaDoModelo cores={rascunho.cores} rotulo="Com estas cores" sub="Muda a cada escolha" nomes={nomes} />
              </ul>
              <ListaDoContraste pares={pares} nomes={nomes} aoVivo />
            </div>
          </div>
          {PAPEIS.map((p) => {
            const erro = erros[`cor-${p}`];
            const dica = `${ids}-dica-${p}`;
            return (
              <fieldset key={p} className="rx-g-bloco">
                <legend>{PAPEL[p].nome}</legend>
                <p className="campo-dica">{`A cor ${PAPEL[p].doPapel}: ${PAPEL[p].para}.`}</p>
                {paleta.length > 0 && (
                  <div className="rx-escolha" role="group" aria-label={`${PAPEL[p].nome}: as cores da paleta da marca`}>
                    {paleta.map((c) => (
                      <label key={c.hex} className="rx-escolha-cor">
                        <input
                          type="radio"
                          name={`${ids}-paleta-${p}`}
                          value={c.hex}
                          checked={rascunho.cores[p] === c.hex}
                          onChange={() => mudarCor(p, c.hex, true)}
                          aria-label={`${c.name} ${c.hex}`}
                        />
                        <i style={{ '--c': c.hex } as CSSProperties} aria-hidden="true" />
                      </label>
                    ))}
                  </div>
                )}
                <div className="rx-g-cor">
                  <div className="campo">
                    <label htmlFor={`${ids}-cor-${p}`}>
                      Cor<span className="sr-only"> {PAPEL[p].doPapel}</span>
                    </label>
                    <input className="rx-g-seletor" id={`${ids}-cor-${p}`} type="color" value={rascunho.cores[p]} onChange={(e) => mudarCor(p, e.target.value.toLowerCase())} />
                  </div>
                  <div className="campo">
                    <label htmlFor={`${ids}-cod-${p}`}>
                      Código<span className="sr-only"> {PAPEL[p].doPapel}</span>
                    </label>
                    <input
                      className="input mono"
                      id={`${ids}-cod-${p}`}
                      type="text"
                      inputMode="text"
                      maxLength={7}
                      spellCheck={false}
                      autoComplete="off"
                      placeholder="#rrggbb"
                      value={rascunho.codigos[p]}
                      onChange={(e) => escreverCodigo(p, e.target.value)}
                      onBlur={() => conferirCodigo(p)}
                      aria-invalid={erro ? true : undefined}
                      aria-describedby={dica}
                    />
                  </div>
                </div>
                <span className={erro ? 'campo-erro' : 'campo-dica'} id={dica}>
                  {erro ?? `Agora: ${corComNome(rascunho.cores[p], nomes)}`}
                </span>
              </fieldset>
            );
          })}
          <fieldset className="rx-g-bloco" aria-describedby={`${ids}-modelos-d`}>
            <legend>Os modelos da marca</legend>
            <p className={erros.modelos ? 'campo-erro' : 'campo-dica'} id={`${ids}-modelos-d`}>
              {erros.modelos ?? `Até ${VISUAL_IDENTITY_LIMITS.templates}. O nome é o que aparece em Minha marca; a descrição é a do raio-x.`}
            </p>
            {rascunho.modelos.length ? (
              <ul className="rx-g-modelos">
                {rascunho.modelos.map((m) => {
                  const erro = erros[`modelo-${m.chave}`];
                  const id = `${ids}-modelo-${m.chave}`;
                  return (
                    <li key={m.chave} className="rx-g-modelo">
                      <div className="rx-check-modelo">
                        <input type="checkbox" id={id} checked={m.marcado} disabled={!m.marcado && noLimite} onChange={(e) => marcarModelo(m.chave, e.target.checked)} />
                        <label htmlFor={id}>
                          {m.description || m.name}
                          <small>{`${m.posts === null ? 'Na identidade de agora' : linhaDoModelo({ posts: m.posts, reach_median: m.reach_median })} · ${lugarDoTexto(m.text_place)}${m.with_price ? ', com preço' : ''}`}</small>
                        </label>
                      </div>
                      {m.marcado && (
                        <div className="campo">
                          <label htmlFor={`${id}-nome`}>Nome do modelo</label>
                          {/* Uma linha só, mas em caixa que quebra: o nome de começo é a descrição do raio-x (até 80
                              letras), e no celular o campo de uma linha esconderia o fim dele. Enter não quebra a linha. */}
                          <textarea
                            className="input rx-g-nome"
                            id={`${id}-nome`}
                            rows={2}
                            maxLength={VISUAL_IDENTITY_LIMITS.templateName}
                            autoComplete="off"
                            value={m.name}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') e.preventDefault();
                            }}
                            onChange={(e) => nomearModelo(m.chave, e.target.value.replace(/[\r\n]+/g, ' '))}
                            aria-invalid={erro ? true : undefined}
                            aria-describedby={erro ? `${id}-erro` : undefined}
                          />
                          {erro && (
                            <span className="campo-erro" id={`${id}-erro`}>
                              {erro}
                            </span>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="lite-frase">O raio-x das imagens não achou modelo que se repete.</p>
            )}
          </fieldset>
          <div className="campo">
            <label htmlFor={`${ids}-notas`}>Observações de estilo</label>
            <textarea
              className="input"
              id={`${ids}-notas`}
              rows={4}
              maxLength={VISUAL_IDENTITY_LIMITS.notes}
              value={rascunho.notas}
              onChange={(e) => {
                const notas = e.target.value;
                setRascunho((r) => ({ ...r, notas }));
                setErros((x) => semOs(x, 'notas'));
              }}
              aria-invalid={erros.notas ? true : undefined}
              aria-describedby={`${ids}-notas-d`}
            />
            <span className={erros.notas ? 'campo-erro' : 'campo-dica'} id={`${ids}-notas-d`}>
              {erros.notas ?? `Ficam em Minha marca para a equipe; os funcionários de IA ainda não leem a identidade visual. ${contagemDasNotas(rascunho.notas)} caracteres.`}
            </span>
          </div>
          <p className="sr-only" role="status" aria-live="polite">
            {anuncio}
          </p>
        </div>
        <div className="dialogo-acoes">
          <button className="btn" type="button" onClick={fechar} disabled={enviando}>
            Cancelar
          </button>
          <button className="btn btn--primary" type="submit" disabled={enviando}>
            {enviando ? 'Confirmando…' : 'Confirmar a identidade'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
