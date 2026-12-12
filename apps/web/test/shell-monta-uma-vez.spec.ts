import { createElement, Fragment, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { type CorpoDaVolta, corpoDaVolta, criarVoltaUmaVez } from '@/components/contas/volta-uma-vez';
import { EmVolta } from '@/components/shell/em-volta';

// A tela montada uma vez só (ERR-311). A faixa dos Termos (e a da cobrança) chegava com a leitura e mudava a forma do que o
// shell desenha em volta da tela: o React desmontava a tela e a montava de novo, as leituras dela saíam duas vezes, e a volta
// do DMS Graph, que lê o código do endereço e o tira, rodava outra vez sem ele e mostrava erro com a ligação já feita.

const pecas = (e: ReactNode) => (e as ReactElement<{ children: ReactNode[] }>).props.children;

describe('o que o shell põe em volta da tela (ERR-311)', () => {
  it('a tela fica no mesmo lugar, a segunda de três peças, com e sem a faixa e a gaveta', () => {
    const tela = createElement('main', { id: 'tela' });
    const sem = EmVolta({ children: tela });
    const com = EmVolta({ antes: createElement('div', { className: 'faixa' }), depois: createElement('dialog'), children: tela });
    for (const e of [sem, com]) {
      expect((e as ReactElement).type).toBe(Fragment);
      expect(pecas(e)).toHaveLength(3);
      expect(pecas(e)[1]).toBe(tela);
    }
    expect(pecas(sem)[0]).toBeNull();
    expect(pecas(sem)[2]).toBeNull();
  });
});

describe('a volta do DMS Graph, uma vez por chegada (ERR-311)', () => {
  const ESTADO = 'e'.repeat(43);
  const VOLTA = `?code=c0d1g0&state=${ESTADO}&iss=${encodeURIComponent('https://graph.exemplo')}`;

  function mandarDeMentira() {
    const mandados: CorpoDaVolta[] = [];
    const mandar = async (c: CorpoDaVolta) => {
      mandados.push(c);
      return `resposta ${mandados.length}`;
    };
    return { mandados, mandar };
  }

  it('a tela montada de novo, com o endereço já limpo pela primeira, espera a mesma volta e não manda outra', async () => {
    const voltaUmaVez = criarVoltaUmaVez<string>();
    const { mandados, mandar } = mandarDeMentira();
    const primeira = voltaUmaVez(VOLTA, mandar);
    const segunda = voltaUmaVez('', mandar);
    expect(segunda).toBe(primeira);
    expect(await segunda).toBe('resposta 1');
    expect(mandados).toEqual([{ code: 'c0d1g0', state: ESTADO, iss: 'https://graph.exemplo', error: undefined }]);
  });

  it('o mesmo endereço outra vez não manda de novo; uma volta nova (outro código) manda', async () => {
    const voltaUmaVez = criarVoltaUmaVez<string>();
    const { mandados, mandar } = mandarDeMentira();
    await voltaUmaVez(VOLTA, mandar);
    await voltaUmaVez(VOLTA, mandar);
    expect(mandados).toHaveLength(1);
    expect(await voltaUmaVez(VOLTA.replace('c0d1g0', 'outro'), mandar)).toBe('resposta 2');
    expect(await voltaUmaVez('', mandar)).toBe('resposta 2');
    expect(mandados).toHaveLength(2);
  });

  it('a página aberta à mão, sem volta nenhuma, manda o corpo vazio: quem diz o que falta é o servidor', async () => {
    const voltaUmaVez = criarVoltaUmaVez<string>();
    const { mandados, mandar } = mandarDeMentira();
    await voltaUmaVez('', mandar);
    expect(mandados).toEqual([{}]);
  });

  it('o corpo leva só os quatro campos da volta, e a recusa no Graph também é volta', () => {
    expect(corpoDaVolta('')).toBeNull();
    expect(corpoDaVolta('?outra=1')).toBeNull();
    expect(corpoDaVolta(`?error=access_denied&state=${ESTADO}&iss=x&outra=1`)).toEqual({ code: undefined, state: ESTADO, iss: 'x', error: 'access_denied' });
  });
});
