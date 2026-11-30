'use client';

import type { BrandPhotoRequest, BrandPhotoRequestsResponse } from '@liame/contracts';
import Link from 'next/link';
import type { RefObject } from 'react';
import { Estado } from '@/components/ui/estado';
import { Icone } from '@/components/ui/icone';
import { mensagemDe, type Problema } from '@/lib/api';
import { formatoDoPedido, porqueDoPedido, prazoDoPedido } from './a-produzir-textos';

// "A produzir" (P48, estado 25; plano de conteúdo, PC3, parte 2; D-PC-39): a aba de Fotos com o que o plano de conteúdo
// precisa e a biblioteca não tem. Cada pedido diz o que mostrar, o formato, o prazo, por quê e o item do plano (com o
// caminho para o calendário). Quem muda Fotos e o plano (`can_link`) tem "Enviar a foto" (o envio já sabe o pedido e liga a
// foto quando ela entra e é conferida) e "Escolher de Fotos" (a gaveta com as fotos que servem). Os pedidos nascem do plano;
// pedir uma foto à mão fica para a busca (parte 5), e a aba não mostra esse caminho. O pedido atendido sai da lista: o que
// aconteceu com ele fica no calendário, em "Foto a produzir".

export type CargaDosPedidos = { tipo: 'carregando' } | { tipo: 'ok'; dados: BrandPhotoRequestsResponse } | { tipo: 'erro'; problema: Problema };

type Props = {
  carga: CargaDosPedidos;
  agora: Date;
  /** O pedido que o endereço pediu (`?pedido=`, vindo do calendário): fica marcado na lista. */
  destacado: string | null;
  /** O pedido cuja gaveta "Escolher de Fotos" está aberta. */
  escolhendo: string | null;
  tituloRef: RefObject<HTMLHeadingElement | null>;
  aoTentar: () => void;
  aoEnviar: (p: BrandPhotoRequest) => void;
  aoEscolher: (p: BrandPhotoRequest) => void;
};

/** O pedido que o calendário abriu e que não está mais na lista (o que aconteceu com ele fica no calendário). */
function PedidoQueSaiu() {
  return (
    <p className="ft-nota" data-ft-pedido-saiu>
      <Icone nome="info" pequeno />
      <span>O pedido que você abriu no calendário não está mais aqui: a foto já foi ligada, a peça da semana já foi feita ou o item saiu do plano. O calendário mostra o que aconteceu com ele.</span>
    </p>
  );
}

export function AbaAProduzir({ carga, agora, destacado, escolhendo, tituloRef, aoTentar, aoEnviar, aoEscolher }: Props) {
  let corpo;
  if (carga.tipo === 'carregando') {
    corpo = (
      <div aria-busy="true">
        <p className="sr-only">Carregando os pedidos</p>
        <div className="ft-produzir-esq" aria-hidden="true">
          {Array.from({ length: 3 }, (_, i) => (
            <span className="esqueleto" key={i} />
          ))}
        </div>
      </div>
    );
  } else if (carga.tipo === 'erro') {
    corpo = (
      <Estado
        icone="alert-circle"
        perigo
        compacto
        titulo="Os pedidos não abriram agora"
        acao={
          <button className="btn btn--sm" type="button" data-ft-produzir-de-novo onClick={aoTentar}>
            <Icone nome="refresh" pequeno />
            Tentar de novo
          </button>
        }
      >
        {mensagemDe(carga.problema)} As fotos continuam guardadas.
      </Estado>
    );
  } else if (!carga.dados.items.length) {
    corpo = (
      <>
        {destacado && <PedidoQueSaiu />}
        <Estado icone="check-circle" ok compacto titulo="Nada a produzir">
          Todos os itens do plano têm foto ou vídeo da biblioteca.
        </Estado>
      </>
    );
  } else {
    const podeLigar = carga.dados.can_link;
    corpo = (
      <>
        {destacado && !carga.dados.items.some((p) => p.id === destacado) && <PedidoQueSaiu />}
        <ul className="ft-produzir" aria-label="Os pedidos do plano">
          {carga.dados.items.map((p) => {
            const prazo = prazoDoPedido(p, agora);
            const video = p.media === 'video';
            return (
              <li key={p.id} id={`pedido-${p.id}`} className="ft-pedido" data-ft-pedido={p.id} aria-current={destacado === p.id ? 'true' : undefined}>
                <div className="ft-pedido-txt">
                  <b>{p.what}</b>
                  <span>
                    {formatoDoPedido(p)} · <b className={prazo.passou ? 'ft-pedido-passou' : undefined}>prazo {prazo.texto}</b>
                    {prazo.passou ? ' (já passou: ligue antes de a peça ser feita com outra de Fotos)' : ''} · Do plano de conteúdo
                  </span>
                  <span>{porqueDoPedido(p)}</span>
                  <span>
                    <Link className="ft-pedido-link" href={`/agenda/plano?plano=${p.plan_id}`}>
                      Ver o item no calendário
                      <span className="sr-only"> ({p.what})</span>
                    </Link>
                  </span>
                </div>
                {podeLigar && (
                  <div className="ft-pedido-acoes">
                    <button className="btn btn--sm btn--primary" type="button" data-ft-pedido-enviar={p.id} onClick={() => aoEnviar(p)}>
                      <Icone nome="upload" pequeno />
                      {video ? 'Enviar o vídeo' : 'Enviar a foto'}
                      <span className="sr-only"> para o pedido &quot;{p.what}&quot;</span>
                    </button>
                    <button
                      className="btn btn--sm"
                      type="button"
                      data-ft-pedido-escolher={p.id}
                      aria-haspopup="dialog"
                      aria-expanded={escolhendo === p.id}
                      onClick={() => aoEscolher(p)}
                    >
                      <Icone nome="image" pequeno />
                      Escolher de Fotos
                      <span className="sr-only"> para o pedido &quot;{p.what}&quot;</span>
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {!podeLigar && (
          <p className="ft-nota">
            <Icone nome="lock" pequeno />
            <span>Você vê os pedidos. Quem envia a foto e liga ao pedido é o Dono, o Administrador ou o Gestor.</span>
          </p>
        )}
      </>
    );
  }
  return (
    <section className="card ft-produzir-card" aria-labelledby="ft-prod-t">
      <div className="ft-produzir-cab">
        <h2 id="ft-prod-t" tabIndex={-1} ref={tituloRef}>
          A produzir
        </h2>
        <p className="card-sub">As fotos e os vídeos que o plano de conteúdo precisa e a biblioteca não tem. Ao enviar, a foto vai para o pedido: o item do plano volta a ter mídia.</p>
      </div>
      {corpo}
    </section>
  );
}
