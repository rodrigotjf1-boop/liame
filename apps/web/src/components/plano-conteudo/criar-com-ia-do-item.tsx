'use client';

import { type ContentPlanItem, MEDIA_CREATE_SECONDS, MEDIA_CREATE_SIZES, type MediaCreateKind, type MediaCreateProvider, type MediaCreateSize } from '@liame/contracts';
import { useEffect, useRef, useState } from 'react';
import { Icone } from '@/components/ui/icone';
import { api, chamar } from '@/lib/api';
import { disparar } from '@/lib/disparar';
import {
  conferirPedidoDaCriacaoNaTela,
  criacoesUsadas,
  custoDaCriada,
  escolhaEmPalavras,
  motivoDaOpcao,
  NOME_DO_PROVEDOR,
  NOTA_DO_L1,
  nomeDoModeloDeMidia,
  type OpcoesDaCriacao,
  opcaoInicial,
  PEDIDO_DA_CRIACAO_MAX,
  porqueForaDaCriacao,
  precoDaEscolha,
  rotuloDoCriar,
  rotuloDoUsar,
  situacaoDaCriacao,
  tituloDaCriacao,
} from './criar-com-ia-textos';

// "Criar do zero com IA" na gaveta do item (A7, W15d; o P52, "Criar a imagem com IA" e "Criar o vídeo com IA"; os limites
// L1 a L6), só com as funções `criacao_ia` e `chave_ia`: no item sem produto, a imagem no feed e no Story e o vídeo no
// Reels, pela chave de IA da empresa no Google ou na OpenAI. As opções vêm do servidor (`GET .../media-create`): o
// provedor com o modelo, se pode criar agora (senão o porquê: "Em avaliação" até os evals passarem, sem a chave, a chave
// que caiu, o teto) e o preço de cada tamanho ou duração ANTES de criar (Termos 10.2). O pedido (até 200 letras, opcional)
// passa pela mesma régua do servidor. A mídia criada chega conferida pelo Compliance, com o selo "Criado com IA", e só
// entra no item com "Usar esta imagem"; "Criar outra" conta de novo; "Deixar de lado" fica com a mídia de antes.

export type AcaoDaCriacao = 'criar' | 'new' | 'previous';
export type PedidoDaCriacaoNaTela = { kind: MediaCreateKind; provider: MediaCreateProvider; size: MediaCreateSize | null; seconds: number | null; prompt: string };

type Props = {
  item: ContentPlanItem;
  planoId: string;
  podeDecidir: boolean;
  podeVerFotos: boolean;
  /** Quem cuida da chave de IA (o Dono): a frase do porquê diz onde resolver. */
  ehDono: boolean;
  pro: boolean;
  ocupado: AcaoDaCriacao | null;
  algumIndo: boolean;
  erro: { texto: string; noCampo: boolean } | null;
  /** Manda o pedido; devolve verdadeiro quando foi (o formulário fecha e a situação mostra a fila). */
  aoCriar: (pedido: PedidoDaCriacaoNaTela) => Promise<boolean>;
  aoEscolher: (keep: 'new' | 'previous') => void;
  idBase: string;
  /** As opções já lidas (o teste da tela desenha sem a rede); a gaveta lê de novo ao abrir. */
  opcoesIniciais?: OpcoesDaCriacao | null;
};

type Leitura = { tipo: 'lendo' } | { tipo: 'ok'; r: OpcoesDaCriacao } | { tipo: 'erro' };

export function CriarComIaDoItem({ item, planoId, podeDecidir, podeVerFotos, ehDono, pro, ocupado, algumIndo, erro, aoCriar, aoEscolher, idBase, opcoesIniciais = null }: Props) {
  const c = item.ai_create ?? null;
  const [leitura, setLeitura] = useState<Leitura>(opcoesIniciais ? { tipo: 'ok', r: opcoesIniciais } : { tipo: 'lendo' });
  const [tentativa, setTentativa] = useState(0);
  const [aberto, setAberto] = useState(false);
  const [provedor, setProvedor] = useState<MediaCreateProvider | null>(null);
  const [tamanho, setTamanho] = useState<MediaCreateSize>('1K');
  const [segundos, setSegundos] = useState<number>(6);
  const [texto, setTexto] = useState('');
  const [erroDaTela, setErroDaTela] = useState<string | null>(null);
  const campo = useRef<HTMLTextAreaElement>(null);
  const erroRef = useRef<HTMLParagraphElement>(null);
  const indo = useRef(false);
  const vez = useRef(0);

  // As opções valem para o que o item é agora: a leitura se refaz quando a criação muda (e depois de uma recusa). Só a
  // leitura mais nova vale (V64).
  const chave = `${item.id}|${c?.status ?? ''}|${c?.media_id ?? ''}|${c?.requests_used ?? 0}|${tentativa}|${erro?.texto ?? ''}`;
  useEffect(() => {
    const minha = ++vez.current;
    disparar(
      chamar(() => api.GET('/v1/content/plans/{id}/items/{itemId}/media-create', { params: { path: { id: planoId, itemId: item.id } } })).then((r) => {
        if (minha === vez.current) setLeitura(r.ok ? { tipo: 'ok', r: r.data } : { tipo: 'erro' });
      }),
    );
  }, [chave, planoId, item.id]);

  // A recusa que chega depois do desenho leva o foco: a do campo ao campo, a da parte à frase dela (V86).
  useEffect(() => {
    if (erro?.noCampo) campo.current?.focus();
    else if (erro) erroRef.current?.focus();
  }, [erro]);

  if (leitura.tipo === 'lendo') {
    return null;
  }
  if (leitura.tipo === 'erro') {
    return (
      <section className="p47-g-bloco" aria-labelledby={`${idBase}-t`} data-p52-criar-item="erro">
        <h3 id={`${idBase}-t`}>Criar do zero com IA</h3>
        <p className="p47-nota" role="alert">
          <Icone nome="alert" pequeno />
          <span>
            As opções de criar com IA não abriram agora.{' '}
            <button className="btn btn--sm" type="button" onClick={() => setTentativa((t) => t + 1)}>
              Tentar de novo
            </button>
          </span>
        </p>
      </section>
    );
  }
  const r = leitura.r;
  // A função desligada: a gaveta fica como antes. O item fora: só o item com produto diz por quê.
  if (r.state === 'desligada') return null;
  if (r.state === 'item_fora' || !r.kind) {
    const porque = porqueForaDaCriacao(r.reason);
    return porque ? (
      <p className="p47-nota" data-p52-criar-item="fora">
        <Icone nome="info" pequeno />
        <span>{porque}</span>
      </p>
    ) : null;
  }

  const tipo = r.kind;
  const img = tipo === 'imagem';
  const s = c ? situacaoDaCriacao(c) : null;
  const emCurso = !!s?.emCurso;
  const pronta = c?.status === 'feita' && !!c.media_id;
  const opcao = r.options.find((o) => o.provider === provedor) ?? opcaoInicial(r.options);
  const limite = r.requests_used >= r.requests_max;
  const motivo = opcao ? motivoDaOpcao(opcao, tipo, ehDono) : 'Nenhum provedor cria esta mídia agora.';
  const estimativa = opcao?.estimates.find((e) => (img ? e.size === tamanho : e.seconds === segundos)) ?? null;
  // "Criar outra" abre o formulário por baixo da pronta: a mídia de agora sai quando a nova for pedida.
  const podeCriarAgora = podeDecidir && !!opcao?.available && !limite && !emCurso && (!pronta || aberto);
  const porqueDoBotao = !opcao?.available ? motivo : limite ? `Este item já usou as ${r.requests_max} criações com IA.` : null;
  const mostrarForm = podeDecidir && !emCurso && (aberto || !pronta);
  const erroDoCampo = erroDaTela ?? (erro?.noCampo ? erro.texto : null);
  const erroDaParte = erro && !erro.noCampo ? erro.texto : null;
  const idForm = `${idBase}-form`;
  const idPedido = `${idBase}-pedido`;
  const idPorque = `${idBase}-porque`;
  const previa = r.preview && c?.media_id && r.preview.media_id === c.media_id ? r.preview : null;

  function criar() {
    if (indo.current || algumIndo || !opcao || !podeCriarAgora) return;
    const recusa = conferirPedidoDaCriacaoNaTela(texto);
    if (recusa) {
      setErroDaTela(recusa);
      campo.current?.focus();
      return;
    }
    indo.current = true;
    setErroDaTela(null);
    disparar(
      aoCriar({ kind: tipo, provider: opcao.provider, size: img ? tamanho : null, seconds: img ? null : segundos, prompt: texto.trim() }).then((foi) => {
        indo.current = false;
        if (foi) {
          setTexto('');
          setAberto(false);
        }
      }),
    );
  }

  return (
    <section className="p47-g-bloco" aria-labelledby={`${idBase}-t`} data-p52-criar-item={tipo}>
      <h3 id={`${idBase}-t`}>{tituloDaCriacao(tipo)}</h3>
      {s && c && (
        <div className="p51-ia-feito" data-p52-criacao-situacao={c.status}>
          <p className="p51-ia-linha" role={s.emCurso ? 'status' : undefined}>
            <span className={`st ${s.classe}`}>
              <span className="dot" />
              {s.rotulo}
            </span>
            <span>{s.frase}</span>
          </p>
          {c.explanation && (
            <p className="p47-ia">
              <Icone nome="sparkles" pequeno />
              <span>
                <b>O Criativo:</b> {c.explanation}
              </span>
            </p>
          )}
          {pro && c.model && (
            <p className="campo-dica">
              Modelo: <code>{c.model}</code> ({NOME_DO_PROVEDOR[c.provider]}){c.size ? `, ${c.size}` : ''}
              {c.seconds ? `, ${c.seconds} segundos em 720p` : ''}.
            </p>
          )}
        </div>
      )}
      {pronta && c && (
        <div className="p52-criada" data-p52-criada>
          {previa ? (
            previa.kind === 'video' ? (
              // biome-ignore lint/a11y/useMediaCaption: o vídeo criado não tem fala; a legenda do post leva o texto.
              <video className="p51-versao-foto p52-criada-midia" src={previa.url} controls preload="metadata" aria-label="O vídeo criado com IA" />
            ) : (
              <img className="p51-versao-foto p52-criada-midia" src={previa.url} alt="A imagem criada com IA" decoding="async" loading="lazy" referrerPolicy="no-referrer" />
            )
          ) : (
            <p className="lite-frase">{podeVerFotos ? 'A prévia não abriu agora; dá para escolher mesmo assim.' : 'A prévia não pode ser mostrada aqui: você não vê as Fotos da marca.'}</p>
          )}
          <p className="p52-acoes">
            <span className="st st--ia">
              <Icone nome="sparkles" pequeno />
              Criado com IA
            </span>
            <span className="st st--espera">Sai marcado como IA no Instagram</span>
          </p>
          <p className="campo-dica">{custoDaCriada(c)} A mídia de antes fica no item até você escolher. Nada sai sem a sua aprovação.</p>
          {podeDecidir && !aberto && (
            <div className="p47-acoes">
              <button className="btn btn--sm btn--primary" type="button" data-p52-usar onClick={() => aoEscolher('new')} disabled={algumIndo} aria-busy={ocupado === 'new' || undefined}>
                {ocupado === 'new' ? 'Guardando…' : rotuloDoUsar(tipo)}
              </button>
              <button
                className="btn btn--sm"
                type="button"
                data-p52-criar-outra
                onClick={() => setAberto(true)}
                disabled={algumIndo || limite}
                aria-describedby={limite ? `${idBase}-limite` : undefined}
              >
                {img ? 'Criar outra' : 'Criar outro'}
              </button>
              <button className="btn btn--sm btn--ghost" type="button" data-p52-deixar onClick={() => aoEscolher('previous')} disabled={algumIndo} aria-busy={ocupado === 'previous' || undefined}>
                {ocupado === 'previous' ? 'Guardando…' : 'Deixar de lado'}
              </button>
            </div>
          )}
          {limite && (
            <p className="campo-dica" id={`${idBase}-limite`}>
              Este item já usou as {r.requests_max} criações com IA.
            </p>
          )}
        </div>
      )}
      {erroDaParte && (
        <p className="campo-erro" role="alert" ref={erroRef} tabIndex={-1}>
          {erroDaParte}
        </p>
      )}
      {mostrarForm && (
        <div className="p51-mp" data-p52-criar-form id={idForm}>
          <p className="p47-nota">
            <Icone nome="info" pequeno />
            <span>{NOTA_DO_L1}</span>
          </p>
          {r.options.length > 1 ? (
            <fieldset className="campo">
              <legend>Por onde criar</legend>
              <div className="opcoes">
                {r.options.map((o) => {
                  const porque = motivoDaOpcao(o, tipo, ehDono);
                  const e = o.estimates.find((x) => (img ? x.size === tamanho : x.seconds === segundos)) ?? o.estimates[0];
                  return (
                    <label className="opcao" key={o.provider} data-p52-provedor={o.provider}>
                      <input
                        type="radio"
                        name={`${idBase}-via`}
                        value={o.provider}
                        checked={opcao?.provider === o.provider}
                        disabled={!o.available || algumIndo}
                        onChange={() => setProvedor(o.provider)}
                      />
                      <span className="opcao-txt">
                        <b>
                          Pela chave da empresa {o.provider === 'google' ? 'no' : 'na'} {NOME_DO_PROVEDOR[o.provider]} · {nomeDoModeloDeMidia(o.model)}
                        </b>
                        <span className="p51-nivel-custo">{porque ?? (e ? `${precoDaEscolha(e, o.provider)}.` : '')}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ) : (
            opcao && (
              <p className="lite-frase">
                Pela chave da empresa {opcao.provider === 'google' ? 'no' : 'na'} {NOME_DO_PROVEDOR[opcao.provider]}, com o {nomeDoModeloDeMidia(opcao.model)}.
              </p>
            )
          )}
          {opcao && !opcao.available && (
            <div className={`faixa ${opcao.reason === 'em_avaliacao' ? 'faixa--acao' : 'faixa--atencao'}`} role="status" id={idPorque}>
              <span className="faixa-ic">
                <Icone nome={opcao.reason === 'em_avaliacao' ? 'flask' : 'key'} />
              </span>
              <span className="faixa-txt">
                <b>{opcao.reason === 'em_avaliacao' ? 'Em avaliação' : 'Não dá para criar agora'}</b>
                <span>{motivo}</span>
              </span>
            </div>
          )}
          {img ? (
            <div className="campo">
              <label htmlFor={`${idBase}-tam`}>Tamanho</label>
              <select id={`${idBase}-tam`} className="input" value={tamanho} onChange={(e) => setTamanho(e.target.value as MediaCreateSize)} disabled={algumIndo}>
                {MEDIA_CREATE_SIZES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <p className="campo-dica">O Story e o feed usam 1K; o 2K custa mais e só vale quando a foto vai ser vista grande.</p>
            </div>
          ) : (
            <div className="campo">
              <label htmlFor={`${idBase}-dur`}>Duração (em 720p)</label>
              <select id={`${idBase}-dur`} className="input" value={segundos} onChange={(e) => setSegundos(Number(e.target.value))} disabled={algumIndo}>
                {MEDIA_CREATE_SECONDS.map((d) => (
                  <option key={d} value={d}>
                    {d} segundos
                  </option>
                ))}
              </select>
            </div>
          )}
          {opcao && estimativa && (
            <p className="p52-custo" data-p52-custo>
              {escolhaEmPalavras(estimativa)}: {precoDaEscolha(estimativa, opcao.provider)}.
            </p>
          )}
          <div className="campo">
            <label htmlFor={idPedido}>Pedido para a IA nesta mídia (opcional)</label>
            <textarea
              ref={campo}
              className="input"
              id={idPedido}
              rows={2}
              maxLength={PEDIDO_DA_CRIACAO_MAX}
              value={texto}
              placeholder={img ? 'Ex.: luzes de Natal quentes, fundo vermelho' : 'Ex.: luzes piscando devagar, fundo de madeira'}
              onChange={(e) => {
                setTexto(e.target.value);
                setErroDaTela(null);
              }}
              disabled={algumIndo}
              aria-invalid={erroDoCampo ? true : undefined}
              aria-describedby={[`${idPedido}-n`, ...(erroDoCampo ? [`${idPedido}-erro`] : [])].join(' ')}
            />
            <span className={`p51-contador${texto.length >= PEDIDO_DA_CRIACAO_MAX - 20 ? ' p51-contador--perto' : ''}`} id={`${idPedido}-n`}>
              {texto.length} de {PEDIDO_DA_CRIACAO_MAX} letras
            </span>
          </div>
          {erroDoCampo && (
            <p className="campo-erro" id={`${idPedido}-erro`} role="alert">
              {erroDoCampo}
            </p>
          )}
          <p className="campo-dica">
            {criacoesUsadas(r)} O Criativo escreve o pedido ao gerador, depois das regras fixas; o Compliance da mídia criada confere antes de ela chegar aqui.
          </p>
          {pro && opcao && (
            <p className="campo-dica">
              Modelo: <code>{opcao.model}</code>; o preço é o da página do {NOME_DO_PROVEDOR[opcao.provider]} lida em 11/12/2026, e o real vem do registro de uso.
            </p>
          )}
          {porqueDoBotao && opcao?.available && (
            <p className="p47-nota" id={idPorque}>
              <Icone nome="info" pequeno />
              <span>{porqueDoBotao}</span>
            </p>
          )}
          <div className="p47-acoes">
            {aberto && (
              <button className="btn btn--sm" type="button" onClick={() => setAberto(false)} disabled={algumIndo}>
                Cancelar
              </button>
            )}
            <button
              className="btn btn--sm btn--primary"
              type="button"
              data-p52-criar={tipo}
              onClick={criar}
              disabled={algumIndo || !podeCriarAgora}
              aria-describedby={porqueDoBotao ? idPorque : undefined}
              aria-busy={ocupado === 'criar' || undefined}
            >
              <Icone nome="sparkles" pequeno />
              {ocupado === 'criar' ? 'Mandando…' : rotuloDoCriar(tipo)}
            </button>
          </div>
        </div>
      )}
      {!podeDecidir && !s && <p className="lite-frase">Quem cria post pode criar {img ? 'a imagem' : 'o vídeo'} deste item com IA.</p>}
    </section>
  );
}
