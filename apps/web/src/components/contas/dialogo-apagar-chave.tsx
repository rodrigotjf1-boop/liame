'use client';

import type { AiCredentialsResponse, AiKeyProvider } from '@liame/contracts';
import { type RefObject, useRef } from 'react';
import { DialogoComCodigo, type Resultado } from '@/components/cobranca/dialogo-com-codigo';
import { api, chamar, novaChave } from '@/lib/api';
import type { Prova } from '@/lib/chave-de-acesso';
import type { FormasDeConfirmar } from '@/lib/sessao';
import { PROVEDORES } from './chave-de-ia-textos';

// "Apagar a chave da Anthropic?" (P52; D-A7-119): pede a confirmação na hora (a chave de acesso ou o código do app), diz o
// que para e o que volta, e lembra que a chave continua viva no provedor: o Liame revoga a dele no cofre na hora.

type Props = {
  provedor: AiKeyProvider;
  lista: AiCredentialsResponse;
  reserva: RefObject<HTMLElement | null>;
  /** Depois de apagada: a lista nova e os 4 últimos caracteres da que saiu (para a faixa "apague lá também"). */
  aoApagar: (r: AiCredentialsResponse, final: string | null) => void;
  aoFechar: () => void;
  confirmar?: FormasDeConfirmar;
};

/** O que para e o que volta quando a chave sai (P52). */
export function oQueMudaAoApagar(provedor: AiKeyProvider, lista: AiCredentialsResponse): string[] {
  const p = PROVEDORES[provedor];
  const c = lista.providers.find((x) => x.provider === provedor)?.credential ?? null;
  if (provedor === 'anthropic') {
    return [
      'O texto da IA volta a ir pela chave do Liame, dentro da franquia do plano.',
      ...(c?.liame_fallback ? ['A reserva do Liame deixa de valer (não há mais chave para cair).'] : []),
    ];
  }
  const outra = lista.providers.find((x) => x.provider === (provedor === 'google' ? 'openai' : 'google'))?.credential ?? null;
  return [
    ...(provedor === 'google' ? ['Criar vídeo do zero para.'] : []),
    `A imagem do zero deixa de ir pela conta ${p.na}.`,
    ...(outra ? [] : ['Sem outra chave de imagem, a imagem sem produto volta ao DMS Graph, na franquia.']),
  ];
}

export function DialogoApagarChave({ provedor, lista, reserva, aoApagar, aoFechar, confirmar }: Props) {
  const chave = useRef(novaChave());
  const p = PROVEDORES[provedor];
  const c = lista.providers.find((x) => x.provider === provedor)?.credential ?? null;
  const final = c?.key_last4 ?? null;

  async function enviar(prova: Prova): Promise<Resultado> {
    const r = await chamar(() =>
      api.POST('/v1/ai/credentials/{provider}/remove', { params: { path: { provider: provedor } }, headers: { 'Idempotency-Key': chave.current }, body: prova }),
    );
    if (r.ok) {
      aoApagar(r.data, final);
      return { ok: true };
    }
    chave.current = novaChave();
    return { ok: false, problema: r.problema };
  }

  return (
    <DialogoComCodigo
      titulo={`Apagar a chave ${p.da}?`}
      dica="Apagar a chave pede a sua confirmação: a chave de acesso ou os 6 números do app."
      rotulo="Apagar"
      rotuloEnviando="Apagando…"
      perigo
      reserva={reserva}
      aoFechar={aoFechar}
      enviar={enviar}
      confirmar={confirmar}
      voltar="Manter a chave"
    >
      <ul className="ch-lista">
        <li>{final ? `A chave que termina em ${final} sai do cofre do Liame na hora.` : 'A chave sai do cofre do Liame na hora.'}</li>
        {oQueMudaAoApagar(provedor, lista).map((t) => (
          <li key={t}>{t}</li>
        ))}
        <li>Ela continua viva {p.na}. Depois, apague lá também.</li>
      </ul>
    </DialogoComCodigo>
  );
}
