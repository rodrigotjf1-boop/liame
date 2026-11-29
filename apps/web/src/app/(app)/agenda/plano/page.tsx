import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CalendarioTela } from '@/components/plano-conteudo/calendario-tela';

export const metadata: Metadata = { title: 'Calendário de conteúdo · Liame' };

// Agenda › Calendário de conteúdo (P47 aprovado; plano de conteúdo, PC5, parte 4). A tela lê o plano na URL (?plano, vinda
// do cartão do plano na Agenda): com Cache Components, isso fica dentro de um Suspense (V47).
export default function CalendarioDeConteudoPage() {
  return (
    <Suspense fallback={null}>
      <CalendarioTela />
    </Suspense>
  );
}
