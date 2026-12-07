'use client';

import type { BrandPhoto, ContentPlanItem, ContentPlanPiece, PostResponse } from '@liame/contracts';
import Link from 'next/link';
import { MarcadoComoIa, SeloDeIa } from '@/components/agenda/marca-de-ia';
import { PreviasDoPost } from '@/components/agenda/previas-do-post';
import { ConfirmaNaLinha } from '@/components/ui/confirma-na-linha';
import { Icone, type NomeIcone } from '@/components/ui/icone';
import { ParadoNaConferencia } from './parado-na-conferencia';
import { formatoDaPeca, fotoDoItem, fraseDoOutroTexto, notasDaPeca, paradaNaConferencia, pecaAprovavel, situacaoDaPeca } from './pecas-textos';
import { diaCurto } from './textos';

// Uma peça do lote da semana (P47, estado 18): a hora, o formato, a situação, a ideia do item e, na peça pronta, a prévia
// de cada canal como sai (a mesma do post da Agenda e de Aprovações: o texto de cada canal, a foto, o vídeo, o Story e o
// carrossel com a contagem). Quem aprova post marca a peça no lote e a tira (recusa o pedido dela, com a confirmação na
// linha); quem cria post marca a foto que chegou para a "Foto a produzir" e pede "Outro texto" (uma troca, D-PC-23, com a
// confirmação na linha). A peça que acabou sem sair fica tracejada, sem a
// prévia, com o motivo. A peça agendada que parou na conferência antes de publicar (PC13) mostra o aviso e cada item dela.

type Props = {
  peca: ContentPlanPiece;
  item: ContentPlanItem | undefined;
  /** O post da peça (da semana da Agenda); `undefined` enquanto a lista é lida, `null` quando ele não veio nela. */
  post: PostResponse | null | undefined;
  fotos: ReadonlyMap<string, BrandPhoto>;
  agora: Date;
  /** Quando o lote abre. */
  abre: string | null;
  /** Pode aprovar e tirar (quem aprova post, com o plano aprovado). */
  podeAprovar: boolean;
  /** Pode marcar a foto que chegou (quem cria post, com o plano aprovado). */
  podeOperar: boolean;
  marcada: boolean;
  /** Tirar esta peça está indo. */
  tirando: boolean;
  /** Outra ação da página está indo (o lote, outra peça). */
  bloqueado: boolean;
  confirmandoTirar: boolean;
  erro: string | null;
  aoMarcar: (marcada: boolean) => void;
  aoPerguntarTirar: () => void;
  aoTirar: () => void;
  aoDesistirTirar: () => void;
  aoMarcarFoto: () => void;
  aoFalharImagem: () => void;
  /** O calendário proposto com a aprovação única (PC13): a peça se aprova em "Aprovar e agendar", não em Aprovações. */
  semAprovacoes?: boolean;
  /**
   * "Outro texto" (P47; D-PC-23), para quem cria post e só na peça que o servidor aceita (`pecaComOutroTexto`): as trocas
   * já usadas no plano, a confirmação na linha e o pedido indo. Sem ele, o botão não aparece.
   */
  outro?: { usadas: number; confirmando: boolean; indo: boolean; aoPerguntar: () => void; aoConfirmar: () => void; aoDesistir: () => void };
};

const ICONE_DO_AVISO: Record<string, NomeIcone> = { no_plano: 'calendar', esperando: 'clock', esperando_foto: 'camera', barrada: 'alert', fora: 'alert', falhou: 'alert-circle' };

export function PecaDaSemana(props: Props) {
  const { peca, item, post, fotos, agora, abre, podeAprovar, podeOperar, marcada, tirando, bloqueado, confirmandoTirar, erro, outro } = props;
  const id = peca.item_id;
  const s = situacaoDaPeca(peca, { podeAprovar, abre, agora, oQue: item?.photo_to_produce?.what ?? null });
  const f = formatoDaPeca(peca, item);
  const aprovavel = pecaAprovavel(peca);
  const notas = notasDaPeca(peca);
  const quando = `${diaCurto(peca.day)}, ${peca.time}`;
  const idErro = `p47-peca-erro-${id}`;
  const mostraPrevia = peca.status === 'pronta' && !s.fim;
  const foto = item?.photo_to_produce ? fotoDoItem(peca) : null;
  const marcaFoto = podeOperar && foto?.estado === 'falta';
  const video = peca.format === 'reels';
  const parada = paradaNaConferencia(peca);
  const verEmAprovacoes = aprovavel && !!peca.request && !props.semAprovacoes;
  // Os botões de cada peça têm o mesmo rótulo visível: o leitor de tela ouve de qual peça é.
  const daPeca = <span className="sr-only"> a peça de {quando}</span>;
  // A marca de IA (PC15, parte 1): o post da peça (o da Agenda, ou o resumo da peça) diz a mídia que a IA ajustou.
  const midiaDeIa = s.fim ? null : (post?.ai_media ?? peca.post?.ai_media ?? null);

  let previa = null;
  if (mostraPrevia) {
    if (post === undefined) {
      previa = (
        <p className="lite-frase" role="status">
          Abrindo a prévia…
        </p>
      );
    } else if (post === null) {
      previa = (
        <p className="p47-nota">
          <Icone nome="info" pequeno />
          <span>A prévia desta peça não veio com a semana da Agenda. Sem ela, a peça não entra no lote: tente de novo ou abra em Aprovações.</span>
        </p>
      );
    } else {
      previa = (
        <div className="p47-peca-previa">
          {midiaDeIa && <MarcadoComoIa midia={midiaDeIa} carrossel={post.media === 'carrossel'} />}
          <PreviasDoPost
            key={`previa-${post.id}`}
            post={post}
            foto={post.photo_id ? (fotos.get(post.photo_id) ?? null) : null}
            capaFoto={post.cover_photo_id ? (fotos.get(post.cover_photo_id) ?? null) : null}
            fotos={fotos}
            aoFalharImagem={props.aoFalharImagem}
          />
        </div>
      );
    }
  }

  return (
    <li className={`p47-peca${s.fim ? ' p47-peca--fim' : ''}${parada ? ' p51-parado' : ''}`} id={`p47-peca-${id}`}>
      <div className="p47-peca-cab">
        <span className="p47-hora">{quando}</span>
        <span className={`p47-fmt${f.teste ? ' p47-fmt--teste' : ''}`}>
          <Icone nome={f.icone} pequeno />
          {f.nome}
        </span>
        <span className={`st ${s.classe}`}>{s.rotulo}</span>
        {midiaDeIa && <SeloDeIa midia={midiaDeIa} />}
      </div>
      <h3 className="p47-peca-t" tabIndex={-1} data-p47-peca-t={id}>
        {peca.idea}
      </h3>
      {s.texto && (
        <p className={`p47-peca-aviso${peca.status === 'esperando_foto' ? ' p47-peca-aviso--foto' : ''}`}>
          <Icone nome={ICONE_DO_AVISO[peca.status] ?? 'info'} pequeno />
          <span>{s.texto}</span>
        </p>
      )}
      {parada && <ParadoNaConferencia peca={peca} produto={null} agora={agora} idTitulo={`p51-conf-${id}`} />}
      {foto && foto.estado === 'chegou' && (
        <p className="p47-nota">
          <Icone nome="check" pequeno />
          <span>{video ? 'O vídeo' : 'A foto'} a produzir chegou em Fotos e está ligad{video ? 'o' : 'a'} ao item.</span>
        </p>
      )}
      {notas.map((n) => (
        <p key={n} className="p47-nota">
          <Icone nome="info" pequeno />
          <span>{n}</span>
        </p>
      ))}
      {previa}
      {erro && (
        <p className="campo-erro" id={idErro} role="alert">
          {erro}
        </p>
      )}
      {(marcaFoto || !!outro || (aprovavel && (podeAprovar || verEmAprovacoes))) && (
        <div className="p47-item-acoes">
          {aprovavel && podeAprovar && post && (
            <label className="p47-peca-marca" htmlFor={`p47-marca-${id}`}>
              <input type="checkbox" id={`p47-marca-${id}`} checked={marcada} onChange={(e) => props.aoMarcar(e.target.checked)} disabled={bloqueado} aria-describedby={erro ? idErro : undefined} />
              <span>
                No lote
                {daPeca}
              </span>
            </label>
          )}
          {marcaFoto && (
            <button className="btn btn--sm" type="button" data-p47-foto={id} aria-haspopup="dialog" onClick={props.aoMarcarFoto} disabled={bloqueado}>
              <Icone nome="camera" pequeno />
              {video ? 'Marcar o vídeo que chegou' : 'Marcar a foto que chegou'}
              {daPeca}
            </button>
          )}
          {verEmAprovacoes && peca.request && (
            <Link className="btn btn--sm btn--ghost" href={`/aprovacoes?pedido=${peca.request.id}`}>
              Ver em Aprovações
              {daPeca}
            </Link>
          )}
          {outro &&
            (outro.confirmando ? (
              <ConfirmaNaLinha
                texto={fraseDoOutroTexto(outro.usadas)}
                rotulo="Pedir outro texto"
                rotuloOcupado="Pedindo…"
                voltar="Manter este"
                ocupado={outro.indo}
                aoConfirmar={outro.aoConfirmar}
                aoCancelar={outro.aoDesistir}
              />
            ) : (
              <button className="btn btn--sm" type="button" data-p47-peca-outro={id} onClick={outro.aoPerguntar} disabled={bloqueado} aria-describedby={erro ? idErro : undefined}>
                <Icone nome="refresh" pequeno />
                Outro texto
                {daPeca}
              </button>
            ))}
          {aprovavel &&
            podeAprovar &&
            (confirmandoTirar ? (
              <ConfirmaNaLinha
                texto="Tirar esta peça? Ela não sai, e o pedido dela sai de Aprovações."
                rotulo="Tirar a peça"
                rotuloOcupado="Tirando…"
                voltar="Manter"
                ocupado={tirando}
                aoConfirmar={props.aoTirar}
                aoCancelar={props.aoDesistirTirar}
              />
            ) : (
              <button className="btn btn--sm btn--ghost" type="button" data-p47-peca-tirar={id} onClick={props.aoPerguntarTirar} disabled={bloqueado} aria-describedby={erro ? idErro : undefined}>
                <Icone nome="trash" pequeno />
                Tirar
                {daPeca}
              </button>
            ))}
        </div>
      )}
    </li>
  );
}
