import type { RefObject } from 'react';
import { Icone, type NomeIcone } from '@/components/ui/icone';
import { type LigacaoDoEnvio, textoDaLigacao } from './a-produzir-textos';
import { CONFERINDO_A_FOTO } from './biblioteca-textos';
import { AVISO_DE_NITIDEZ, AVISO_DEITADO, CONFERINDO_O_VIDEO, type Fase, FALHA_DE_CONEXAO, RECUSA, type Recusa, terminou, tituloDoEnvio } from './textos';

// A lista do envio (P20): cada arquivo com a barra e o que aconteceu com ele (entrou; entrou com aviso; não entrou,
// com o motivo; não foi, com "Tentar de novo"). Fica no topo da tela até a pessoa fechar.
// O vídeo (A6 · Z10, parte 2; P37): a conferência do vídeo, o aviso de deitado e "Entrou: 18 segundos, em pé.".

export type ItemDoEnvio = {
  id: string;
  nome: string;
  fase: Fase;
  pct: number;
  recusa?: Recusa;
  /** O que a pessoa lê quando o envio não foi (a conexão caiu, o servidor não guardou, com o código de rastreio). */
  falha?: string;
  /** A prévia do próprio arquivo (endereço `blob:` do navegador); nulo quando não há. No vídeo, o arquivo inteiro. */
  previa: string | null;
  /** É vídeo (o envio vai direto ao armazenamento). */
  video?: boolean;
  /** No vídeo que entrou: "Entrou: 18 segundos, em pé." (com a duração que o servidor leu). */
  texto?: string;
  /**
   * A biblioteca por código (PC3, parte 1; P48, estado 23): a foto que entrou e ainda está sendo conferida (a luz, a
   * nitidez e a quase igual, no worker); o texto final chega com a análise.
   */
  fotoId?: string;
  conferindo?: boolean;
  /**
   * O pedido de "A produzir" que este envio atende (PC3, parte 2; D-PC-39): a foto que entra e termina a conferência vai
   * para o pedido (`esperando` → `ligando` → `ligada` ou `nao_ligou`, com o motivo do servidor).
   */
  pedido?: { id: string; oQue: string; ligacao: LigacaoDoEnvio; motivo?: string };
};

type Props = {
  itens: ItemDoEnvio[];
  tituloRef: RefObject<HTMLHeadingElement | null>;
  aoTentarDeNovo: (id: string) => void;
  aoFechar: () => void;
  /** A linha embaixo do título: o que é conferido depois de a foto entrar (com a biblioteca por código ligada). */
  subtitulo?: string | null;
};

function Situacao({ tipo, icone, texto }: { tipo?: 'perigo' | 'aviso' | 'ok'; icone?: NomeIcone; texto: string }) {
  return (
    <span className={`ft-fila-st${tipo ? ` ft-fila-st--${tipo}` : ''}`}>
      {icone && <Icone nome={icone} pequeno />}
      <span>{texto}</span>
    </span>
  );
}

function Barra({ nome, pct }: { nome: string; pct: number }) {
  return (
    <div className="ft-barra" role="progressbar" aria-label={`Envio de ${nome}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
      <span style={{ width: `${pct}%` }} />
    </div>
  );
}

function Linha({ item, aoTentarDeNovo }: { item: ItemDoEnvio; aoTentarDeNovo: (id: string) => void }) {
  let meio;
  if (item.fase === 'na_fila') meio = <Situacao texto="Na fila…" />;
  else if (item.fase === 'enviando')
    meio = (
      <>
        <Barra nome={item.nome} pct={item.pct} />
        <Situacao texto={`Enviando… ${item.pct}%`} />
      </>
    );
  else if (item.fase === 'conferindo')
    meio = (
      <>
        <Barra nome={item.nome} pct={100} />
        <Situacao texto={item.video ? CONFERINDO_O_VIDEO : 'Conferindo a foto…'} />
      </>
    );
  else if (item.fase === 'recusada') meio = <Situacao tipo="perigo" icone="ban" texto={RECUSA[item.recusa ?? (item.video ? 'nao_abre_video' : 'nao_abre')]} />;
  else if (item.fase === 'falhou') meio = <Situacao tipo="perigo" icone="alert-circle" texto={item.falha ?? FALHA_DE_CONEXAO} />;
  else if (item.conferindo) meio = <Situacao icone="clock" texto={CONFERINDO_A_FOTO} />;
  else if (item.fase === 'aviso') meio = <Situacao tipo="aviso" icone="alert" texto={item.texto ?? (item.video ? AVISO_DEITADO : AVISO_DE_NITIDEZ)} />;
  else meio = <Situacao tipo="ok" icone="check-circle" texto={item.texto ?? 'Entrou.'} />;
  // O pedido de "A produzir" (PC3, parte 2): para onde a foto vai depois de entrar, e se foi.
  const p = item.pedido;
  let pedido = null;
  if (p) {
    if (item.fase === 'recusada' || item.fase === 'falhou') pedido = <Situacao icone="link" texto={`O pedido "${p.oQue}" continua em A produzir.`} />;
    else if (p.ligacao === 'ligada') pedido = <Situacao tipo="ok" icone="link" texto={textoDaLigacao('ligada', p.oQue)} />;
    else if (p.ligacao === 'nao_ligou') pedido = <Situacao tipo="perigo" icone="alert-circle" texto={textoDaLigacao('nao_ligou', p.oQue, p.motivo)} />;
    else pedido = <Situacao icone="link" texto={textoDaLigacao(p.ligacao, p.oQue)} />;
  }
  return (
    <li className="ft-fila-item">
      <span className="ft-fila-mini" aria-hidden="true">
        {item.previa && !item.video ? <img src={item.previa} alt="" /> : <Icone nome={item.video ? 'video' : 'file'} />}
      </span>
      <span className="ft-fila-txt">
        <span className="ft-fila-nome">{item.nome}</span>
        {meio}
        {pedido}
      </span>
      {item.fase === 'falhou' && (
        <button className="btn btn--sm" type="button" data-ft-de-novo-item={item.id} onClick={() => aoTentarDeNovo(item.id)}>
          <Icone nome="refresh" pequeno />
          Tentar de novo
          <span className="sr-only"> o envio de {item.nome}</span>
        </button>
      )}
    </li>
  );
}

export function FilaDoEnvio({ itens, tituloRef, aoTentarDeNovo, aoFechar, subtitulo = null }: Props) {
  if (!itens.length) return null;
  const fases = itens.map((i) => i.fase);
  return (
    <section className="ft-fila" aria-labelledby="ft-fila-t">
      <div className="ft-fila-cab">
        <div>
          <h2 id="ft-fila-t" tabIndex={-1} ref={tituloRef}>
            {tituloDoEnvio(
              fases,
              itens.map((i) => Boolean(i.video)),
            )}
          </h2>
          {subtitulo && <p className="card-sub">{subtitulo}</p>}
        </div>
        {fases.every(terminou) && (
          <button className="btn btn--sm btn--ghost" type="button" data-ft-limpar onClick={aoFechar}>
            Fechar a lista
          </button>
        )}
      </div>
      <ul className="ft-fila-lista">
        {itens.map((i) => (
          <Linha key={i.id} item={i} aoTentarDeNovo={aoTentarDeNovo} />
        ))}
      </ul>
    </section>
  );
}
