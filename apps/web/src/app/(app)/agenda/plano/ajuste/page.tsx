import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AjusteTela } from '@/components/plano-conteudo/ajuste-tela';

export const metadata: Metadata = { title: 'Ajuste do plano · Liame' };

// Agenda › Ajuste do plano (P47 aprovado, estado 25; plano de conteúdo, PC8, parte 2). A tela lê o plano na URL (?plano,
// vinda do calendário de conteúdo e do aviso da Atenção): com Cache Components, isso fica dentro de um Suspense (V47).
export default function AjusteDoPlanoPage() {
  return (
    <Suspense fallback={null}>
      <AjusteTela />
    </Suspense>
  );
}
