import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// A medida das telas da frente "A IA cria com você" em 16 larguras (PC12 parte 2, PC13 e PC14; #645): o que a medida achou
// na folha do plano de conteúdo. A largura em si não se mede aqui (a prova é a medida de novo, no navegador); este teste
// guarda as regras que corrigiram o que a medida achou, para a correção não sumir calada.

const FOLHA = readFileSync(join(__dirname, '..', 'src', 'styles', 'plano-conteudo.css'), 'utf8');

/** As declarações da regra de topo que começa exatamente pelo seletor (a primeira, fora de `@container`). */
function regra(seletor: string): string {
  const linha = FOLHA.split('\n').find((l) => l.startsWith(`${seletor} {`));
  if (!linha) throw new Error(`a regra ${seletor} não está na folha`);
  return linha.slice(linha.indexOf('{') + 1, linha.lastIndexOf('}'));
}

/** O corpo de um bloco `@container`/`@media` de topo: das linhas depois da cabeça até o `}` na primeira coluna. */
function bloco(cabeca: string): string {
  const linhas = FOLHA.split('\n');
  const inicio = linhas.findIndex((l) => l.startsWith(`${cabeca} {`));
  if (inicio < 0) throw new Error(`o bloco ${cabeca} não está na folha`);
  const fim = linhas.findIndex((l, i) => i > inicio && l.startsWith('}'));
  return linhas.slice(inicio + 1, fim).join('\n');
}

describe('a folha do plano de conteúdo: o que a medida em 16 larguras corrigiu', () => {
  it('as duas colunas (Dia e Hora no "Editar"; Começa e Termina no pedido) não esticam o campo da coluna mais baixa', () => {
    // Sem `align-items: start`, a Hora com a dica e o erro estica a linha da grade, e o campo de data vira uma caixa de ~75 px.
    expect(regra('.p47-duas')).toContain('align-items: start');
  });

  it('a "Foto a produzir" tem a coluna da miniatura do protótipo: 72 px, e 64 px no estreito', () => {
    // Com 56 px no estreito, "A produzir" partia no meio da palavra ("produzi/r") de 320 a 600 px.
    expect(regra('.p47-prod')).toContain('grid-template-columns: 72px minmax(0, 1fr) auto');
    expect(bloco('@container p47card (max-width: 560px)')).toContain('.p47-prod { grid-template-columns: 64px minmax(0, 1fr); }');
  });

  it('o resumo do plano empilha o rótulo e o valor das linhas até 400 px (PC16: o pedido e "O padrão do nicho")', () => {
    // Lado a lado, o valor ficava com ~100 px em 320 px e as hashtags do nicho ("#smashburger") partiam no meio da palavra.
    expect(bloco('@container p47card (max-width: 400px)')).toContain('.p47-item-linhas > div { grid-template-columns: minmax(0, 1fr); }');
  });

  it('o "Editar" empilha o Dia e a Hora até 420 px, como o `.datas` do P51', () => {
    // O campo de data tem ~149 px de largura mínima; em 320 px a coluna tinha 134 px e o campo passava da borda.
    expect(bloco('@media (max-width: 420px)')).toContain('.p51-editar .p47-duas { grid-template-columns: minmax(0, 1fr); }');
  });
});
