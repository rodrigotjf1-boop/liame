'use client';

import type { ContentStyleResponse } from '@liame/contracts';
import { type FormEvent, type RefObject, useId, useRef, useState } from 'react';
import { Icone } from '@/components/ui/icone';
import { useDialogo } from '@/components/ui/use-dialogo';
import { api, chamar, mensagemDe } from '@/lib/api';
import { disparar } from '@/lib/disparar';
import { precoDaLeitura, quandoLibera } from './estilo-textos';

// "Ligar a descrição com IA" (P48, estado 8; plano de conteúdo, PC2, parte 4; D-PC-7 e D-PC-33): o preço antes de ligar
// (o medido, quando já houve leitura; senão, o estimado, no máximo), o que vai, o que não vai, para quem e o que volta, e
// o que desligar faz. Ligar manda o preço que a pessoa viu (`seen_estimate_usd_micros`), que fica na auditoria.

type Props = {
  r: ContentStyleResponse;
  brandId: string;
  agora: Date;
  reserva: RefObject<HTMLElement | null>;
  aoLigar: (r: ContentStyleResponse) => void;
  aoFechar: () => void;
};

export function DialogoEstilo({ r, brandId, agora, reserva, aoLigar, aoFechar }: Props) {
  const ids = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  const { ref, fechar, devolverFoco } = useDialogo({ focoInicial: titulo, reserva });
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const preco = precoDaLeitura(r);
  // Ligou e desligou nesta semana: a leitura espera a semana fechar (ligar e "Ler de novo" valem uma vez por semana).
  const espera = quandoLibera(r, agora);

  async function ligar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setEnviando(true);
    const resposta = await chamar(() =>
      api.POST('/v1/content/instagram-xray/style/enable', { body: { brand_id: brandId, seen_estimate_usd_micros: r.estimate?.usd_micros ?? null } }),
    );
    setEnviando(false);
    if (!resposta.ok) return setErro(mensagemDe(resposta.problema));
    aoLigar(resposta.data);
    fechar();
  }

  const itens: Array<[string, string]> = [
    ['O que vai', 'As miniaturas de até 30 posts (os 5 melhores, os 5 piores e um post de cada modelo que se repete), com 512 px no lado maior e sem os dados da foto; os números do raio-x escritos; o que está em Minha marca.'],
    ['O que não vai', 'Nenhum dado de cliente, nenhum comentário nem mensagem do Direct; o @ de outros perfis sai das legendas.'],
    ['Para quem', 'O provedor de IA que já está na lista de fornecedores da Política de Privacidade (Anthropic). O Liame não guarda as miniaturas que manda.'],
    ['O que volta', 'A descrição do estilo, que entra na identidade proposta para você confirmar. A IA não dá número.'],
  ];
  return (
    <dialog
      ref={ref}
      className="dialogo"
      aria-labelledby={`${ids}-t`}
      onClose={() => {
        aoFechar();
        devolverFoco();
      }}
    >
      <form className="dialogo-form" onSubmit={(e) => disparar(ligar(e))} noValidate>
        <div className="dialogo-cab">
          <h2 id={`${ids}-t`} ref={titulo} tabIndex={-1}>
            Ligar a descrição com IA
          </h2>
          <button className="btn btn--ghost btn--icon" type="button" onClick={fechar} aria-label="Fechar" disabled={enviando}>
            <Icone nome="x" />
          </button>
        </div>
        <div className="dialogo-corpo">
          {erro && (
            <p className="dialogo-erro" role="alert">
              <Icone nome="alert" pequeno />
              <span>{erro}</span>
            </p>
          )}
          <p className="dlg-lead">
            {preco ? (
              <>
                <b>{preco.curto}</b> ({preco.explica}).
              </>
            ) : (
              'O preço da leitura ainda não está na tabela do Liame.'
            )}{' '}
            {espera ? `A leitura sai ${espera}: ligar e “Ler de novo” valem uma vez por semana.` : 'Uma leitura agora e outra a cada 30 dias; “Ler de novo” vale uma vez por semana.'}
          </p>
          <dl className="rx-dl rx-dl--dialogo">
            {itens.map(([dt, dd]) => (
              <div key={dt}>
                <dt>{dt}</dt>
                <dd>{dd}</dd>
              </div>
            ))}
          </dl>
          <p className="rx-nota">
            <Icone nome="info" pequeno />
            <span>Desligar apaga a descrição da tela e da identidade proposta; o que você já confirmou em Minha marca continua.</span>
          </p>
        </div>
        <div className="dialogo-acoes">
          <button className="btn" type="button" onClick={fechar} disabled={enviando}>
            Cancelar
          </button>
          <button className="btn btn--primary" type="submit" disabled={enviando} aria-busy={enviando}>
            <Icone nome="sparkles" pequeno />
            {enviando ? 'Ligando…' : espera ? 'Ligar' : 'Ligar e ler agora'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
