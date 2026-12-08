'use client';

import type { AiCredentialsResponse } from '@liame/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, chamar, type Problema } from '@/lib/api';
import { disparar } from '@/lib/disparar';

// A situação da chave de IA da empresa (A7, W15f): uma leitura para a tela inteira (a faixa do topo e o cartão em Contas
// conectadas; as faixas e o uso em Sua equipe). Só a resposta mais nova vale (V64): a resposta de uma ação (informar,
// conferir, apagar, o teto) entra no lugar e descarta a leitura que ainda estava a caminho.

export type CargaDaChave =
  | { tipo: 'carregando' }
  | { tipo: 'ok'; dados: AiCredentialsResponse }
  | { tipo: 'erro'; problema: Problema }
  /** Sem acesso (quem vem de uma agência, ou sem ver as contas): a tela fica como sempre foi. */
  | { tipo: 'fora' };

export interface EstadoDaChave {
  carga: CargaDaChave;
  carregar: () => Promise<void>;
  aplicar: (dados: AiCredentialsResponse) => void;
}

export function useChaveDeIa(ligado: boolean): EstadoDaChave {
  const [carga, setCarga] = useState<CargaDaChave>({ tipo: 'carregando' });
  const seq = useRef(0);

  const carregar = useCallback(async () => {
    const id = ++seq.current;
    const r = await chamar(() => api.GET('/v1/ai/credentials'));
    if (id !== seq.current) return;
    if (r.ok) setCarga({ tipo: 'ok', dados: r.data });
    else setCarga(r.problema.status === 403 ? { tipo: 'fora' } : { tipo: 'erro', problema: r.problema });
  }, []);

  useEffect(() => {
    if (ligado) disparar(carregar());
  }, [ligado, carregar]);

  const aplicar = useCallback((dados: AiCredentialsResponse) => {
    seq.current += 1;
    setCarga({ tipo: 'ok', dados });
  }, []);

  return { carga, carregar, aplicar };
}
