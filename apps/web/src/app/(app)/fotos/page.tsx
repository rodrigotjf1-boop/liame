import type { Metadata } from 'next';
import { Suspense } from 'react';
import { FotosTela } from '@/components/fotos/fotos-tela';

export const metadata: Metadata = { title: 'Fotos · Liame' };

// Fotos (A6, Z4). "A produzir" (plano de conteúdo, PC3, parte 2) abre pelo calendário com o pedido no endereço
// (`?marca=&aba=produzir&pedido=`): com Cache Components, a leitura do endereço fica dentro de um Suspense (V47).
export default function FotosPage() {
  return (
    <Suspense fallback={null}>
      <FotosTela />
    </Suspense>
  );
}
