import type { Metadata } from 'next';
import { Suspense } from 'react';
import { RaioXTela } from '@/components/raio-x/raio-x-tela';

export const metadata: Metadata = { title: 'Raio-x do Instagram · Liame' };

// Minha marca › Raio-x do Instagram (P48 aprovado; plano de conteúdo, PC1, parte 3; D-PC-30). A tela lê a marca na URL
// (?marca, vinda do cartão de Minha marca): com Cache Components, isso fica dentro de um Suspense (V47).
export default function RaioXPage() {
  return (
    <Suspense fallback={null}>
      <RaioXTela />
    </Suspense>
  );
}
