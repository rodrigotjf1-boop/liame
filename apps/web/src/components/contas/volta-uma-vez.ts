// A volta do "Conectar ao DMS Graph" vai ao servidor UMA vez por chegada, mesmo que a tela seja montada de novo. O código
// da autorização vale uma vez, e a tela tira o código do endereço logo depois de ler: a montagem seguinte acha o endereço
// vazio e, se mandasse de novo, o servidor recusaria ("a volta não veio do DMS Graph") com a ligação já feita pela
// primeira (ERR-311). Um `useRef` não basta: ele vale para a mesma tela montada (o modo estrito do React), não para uma
// montagem nova. Por isso a promessa fica aqui, fora da tela, com o endereço que a criou; a tela montada de novo (o shell,
// o modo estrito, a rota escondida que volta a aparecer) espera a mesma.

export type CorpoDaVolta = { code?: string; state?: string; iss?: string; error?: string };

/** O que a volta trouxe no endereço; `null` sem nenhum dos campos (o endereço já limpo, ou a página aberta à mão). */
export function corpoDaVolta(busca: string): CorpoDaVolta | null {
  const q = new URLSearchParams(busca);
  const campo = (nome: string) => q.get(nome) ?? undefined;
  const corpo = { code: campo('code'), state: campo('state'), iss: campo('iss'), error: campo('error') };
  return Object.values(corpo).some((v) => v !== undefined) ? corpo : null;
}

/**
 * Uma volta por chegada. O endereço com a volta manda (uma vez para o mesmo endereço); o endereço vazio espera a que já foi
 * mandada nesta página. Sem nenhuma, manda o corpo vazio: quem diz o que falta é o servidor, como antes.
 */
export function criarVoltaUmaVez<R>(): (busca: string, mandar: (corpo: CorpoDaVolta) => Promise<R>) => Promise<R> {
  let ultima: { busca: string; promessa: Promise<R> } | null = null;
  return (busca, mandar) => {
    const corpo = corpoDaVolta(busca);
    if (!corpo) return ultima ? ultima.promessa : mandar({});
    if (ultima?.busca === busca) return ultima.promessa;
    const promessa = mandar(corpo);
    ultima = { busca, promessa };
    return promessa;
  };
}
