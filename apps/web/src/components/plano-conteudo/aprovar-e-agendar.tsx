'use client';

import type { RefObject } from 'react';
import type { Decisao } from '@/components/aprovacoes/barra-da-decisao';
import { Icone } from '@/components/ui/icone';
import type { Prova } from '@/lib/chave-de-acesso';
import { ConfirmacaoDaAprovacao } from './aprovar-o-lote';
import type { ItemRecusado } from './pecas-textos';

// "Aprovar e agendar N itens" (mockups/prototipo-plano-cria-com-ia.html, P51 aprovado em 04/12/2026; PC13; D-PC-76; só com
// a função `criacao_ia`): no calendário de conteúdo, os itens com a peça pronta, de uma vez, pela MESMA confirmação do lote
// (`ConfirmacaoDaAprovacao`: a chave de acesso ou o código do app). O que fica de fora (esperando o material, a peça sendo
// feita) se aprova depois, pelo mesmo bloco. A recusa do servidor (409 `itens-recusados`) vem na lista, item por item; a
// chamada e a releitura ficam com a tela. Com a decisão de cada item (PC14, parte 2), só vão os aceitos e os editados
// ("Leva 3 aceitos e 1 editado por você"); os sem decisão e os recusados entram no "fica de fora".

type Props = {
  /** Os itens com a peça pronta, que vão nesta aprovação. */
  prontos: number;
  /** O que fica de fora e se aprova depois ("3 esperando material"). */
  fora: readonly string[];
  /** Os itens que o servidor recusou na última tentativa, com o motivo. */
  recusados: readonly ItemRecusado[];
  temApp: boolean;
  temChave: boolean;
  campoCodigo: RefObject<HTMLInputElement | null>;
  aoAprovar: (prova: Prova) => Promise<Decisao>;
  /**
   * A decisão de cada item (PC14, parte 2): só o aceito e o editado entram. O que vai, em palavras ("Leva 3 aceitos e 1
   * editado por você, com a peça pronta."), e o que fica de fora pela decisão ("2 sem decisão", "1 recusado, que não sai").
   * Sem ela, o bloco segue como na PC13.
   */
  decisao?: { leva: string; fora: readonly string[] } | null;
  /** Quantos dos que vão saem marcados como IA no Instagram (PC15, parte 1): a mídia que a IA ajustou. */
  comIa?: number;
};

export function AprovarEAgendar({ prontos, fora, recusados, temApp, temChave, campoCodigo, aoAprovar, decisao = null, comIa = 0 }: Props) {
  const lista = recusados.length > 0 && (
    <ul className="p51-lista campo-erro" aria-label="Os itens que não foram agendados">
      {recusados.map((r) => (
        <li key={r.itemId}>{r.texto}</li>
      ))}
    </ul>
  );
  const todosFora = decisao ? [...fora, ...decisao.fora] : fora;
  if (!prontos) {
    return (
      <section className="p47-aprovar" id="p51-aprovar" aria-labelledby="p51-apr-t">
        <h3 id="p51-apr-t" tabIndex={-1}>
          Nada pronto para agendar agora
        </h3>
        <p>
          {todosFora.length ? `Esperam: ${todosFora.join(' · ')}.` : 'Tudo o que ficou pronto já está agendado.'}{' '}
          {decisao ? 'Aceite ou edite os itens com a peça pronta: só eles entram aqui.' : 'Quando uma peça ficar pronta, o item aparece aqui.'}
        </p>
        {lista}
      </section>
    );
  }
  return (
    <section className="p47-aprovar" id="p51-aprovar" aria-labelledby="p51-apr-t">
      <h3 id="p51-apr-t" tabIndex={-1}>
        Aprovar e agendar {prontos} {prontos === 1 ? 'item' : 'itens'}
      </h3>
      <p>
        {decisao ? `${decisao.leva.replace(/\.$/, '')}` : `Leva ${prontos === 1 ? 'o item' : `os ${prontos} itens`} com a peça pronta`}; confira as peças em &ldquo;As peças, semana a semana&rdquo;. Antes de cada publicação, o código confere de novo: o produto à venda no Regem, a mídia em Fotos, a conta conectada e a versão das regras. Se algo falhar, o item para e avisa; nada muda sozinho.
      </p>
      {comIa > 0 && (
        <p className="marca-de-ia" data-ia-agendar>
          <Icone nome="sparkles" pequeno />
          <span>
            <b>
              Marcado como IA no Instagram: {comIa} de {prontos}
            </b>
            , os que a IA ajustou (no carrossel, a marca vale para o post inteiro). Desde 02/12/2026, a Meta tira das recomendações o conteúdo de IA realista sem a marca.
          </span>
        </p>
      )}
      {todosFora.length > 0 && (
        <p className="p47-nota">
          <Icone nome="info" pequeno />
          <span>Ficam de fora e são aprovados depois, sozinhos ou juntos: {todosFora.join(' · ')}.</span>
        </p>
      )}
      {lista}
      <ConfirmacaoDaAprovacao
        prefixo="p51-apr"
        bloqueado={false}
        temApp={temApp}
        temChave={temChave}
        campoCodigo={campoCodigo}
        dica="Os 6 números que o app autenticador mostra agora. Um código vale para todos os itens."
        aoAprovar={aoAprovar}
      />
    </section>
  );
}
