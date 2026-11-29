import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PecasTela } from '@/components/plano-conteudo/pecas-tela';

export const metadata: Metadata = { title: 'Peças da semana · Liame' };

// Agenda › Peças da semana (P47 aprovado; plano de conteúdo, PC6, parte 2). A tela lê o plano e a semana na URL (?plano e
// ?semana, vindos do calendário de conteúdo): com Cache Components, isso fica dentro de um Suspense (V47).
export default function PecasDaSemanaPage() {
  return (
    <Suspense fallback={null}>
      <PecasTela />
    </Suspense>
  );
}
