import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// ERR-297: em Sua equipe, `.eqp-item[aria-current="true"]` vinha depois de `.eqp-item:focus-visible`, com a mesma
// especificidade, e trocava o box-shadow: o funcionário escolhido na lista ficava sem o anel de foco pelo teclado (de
// 04/10 a 08/12/2026; a medida das telas da W15f pegou). Aprovações já fazia certo
// (`.ap-item[aria-current="true"]:focus-visible`). Este teste junta as folhas na ordem do globals.css e, para cada peça
// cujo anel de foco é um box-shadow (`.peca:focus-visible { … box-shadow … }`), procura as regras de estado da MESMA
// peça (`.peca[aria-…]`, `.peca.outra`) que também mudam o box-shadow e vencem a do foco (vêm depois com a mesma
// especificidade, ou têm mais de um qualificador): cada uma precisa da sua `…:focus-visible` com o box-shadow.

const RAIZ = join(__dirname, '..');
const GLOBAIS = join(RAIZ, 'src', 'app', 'globals.css');

interface Regra {
  seletor: string;
  declaracoes: string;
  onde: string;
  ordem: number;
}

/** Troca cada caractere por espaço, menos a quebra de linha: o trecho some e as linhas continuam as mesmas. */
const apagar = (trecho: string) => trecho.replace(/[^\n]/g, ' ');

/** As regras de dentro (também as de dentro de `@media`), na ordem do arquivo, cada uma com o arquivo:linha. */
function regrasDe(css: string, arquivo: string, inicio: number): Regra[] {
  // Sem os comentários e sem as regras de uma linha só (`@import …;`), que iriam colar no seletor seguinte.
  const limpo = css.replace(/\/\*[\s\S]*?\*\//g, apagar).replace(/@[^{};]*;/g, apagar);
  const regras: Regra[] = [];
  let ordem = inicio;
  for (const m of limpo.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const texto = m[1]!;
    const linha = limpo.slice(0, (m.index ?? 0) + texto.length - texto.trimStart().length).split('\n').length;
    for (const seletor of texto.split(',')) {
      regras.push({ seletor: seletor.trim().replace(/\s+/g, ' '), declaracoes: m[2]!, onde: `${arquivo}:${linha}`, ordem });
    }
    ordem += 1;
  }
  return regras;
}

/** As folhas de `src/styles` na ordem dos `@import` do globals.css, e depois as regras do próprio globals.css. */
function folhas(): Regra[] {
  const globais = readFileSync(GLOBAIS, 'utf8');
  const regras: Regra[] = [];
  for (const m of globais.matchAll(/@import\s+"\.\.\/styles\/([\w-]+\.css)"\s*;/g)) {
    const nome = m[1]!;
    regras.push(...regrasDe(readFileSync(join(RAIZ, 'src', 'styles', nome), 'utf8'), `styles/${nome}`, regras.length));
  }
  regras.push(...regrasDe(globais, 'app/globals.css', regras.length));
  return regras;
}

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A propriedade box-shadow escrita na regra (o `transition: box-shadow …` não conta). */
const mudaASombra = (r: Regra) => /(?:^|[;\s])box-shadow\s*:/.exec(r.declaracoes) !== null;

/** Cada regra de estado que cobre o anel de foco de uma peça sem a sua própria regra de foco. */
function anelCoberto(regras: Regra[]): string[] {
  const comSombra = new Set(regras.filter(mudaASombra).map((r) => r.seletor));
  const achados: string[] = [];
  for (const foco of regras) {
    const m = /^(\.[\w-]+):focus-visible$/.exec(foco.seletor);
    if (!m || !mudaASombra(foco)) continue;
    const estado = new RegExp(`^${escapar(m[1]!)}((?:\\[[^\\]]+\\]|\\.[\\w-]+)+)$`);
    for (const r of regras) {
      const e = estado.exec(r.seletor);
      if (!e || !mudaASombra(r)) continue;
      // Um qualificador: a mesma especificidade do foco, vence se vier depois. Dois ou mais: vence em qualquer lugar.
      const qualificadores = (e[1]!.match(/\[[^\]]+\]|\.[\w-]+/g) ?? []).length;
      const vence = qualificadores > 1 || r.ordem > foco.ordem;
      if (vence && !comSombra.has(`${r.seletor}:focus-visible`)) achados.push(`${r.onde} ${r.seletor} cobre o anel de ${foco.seletor} (${foco.onde})`);
    }
  }
  return achados;
}

describe('o anel de foco não some debaixo de um estado da mesma peça (ERR-297)', () => {
  it('cada estado que muda o box-shadow de uma peça com o anel por box-shadow tem a sua regra de foco', () => {
    const regras = folhas();
    // A leitura achou as folhas (são mais de 30).
    expect(new Set(regras.map((r) => r.onde.split(':')[0])).size).toBeGreaterThan(30);
    // A regra geral antes da da Equipe: quando falha, diz o arquivo, a linha e o par.
    expect(anelCoberto(regras)).toEqual([]);
    expect(regras.some((r) => r.seletor === '.eqp-item[aria-current="true"]:focus-visible')).toBe(true);
  });

  it('pega o caso da Equipe sem a correção e o estado com dois qualificadores; não acusa o estado que vem antes do foco', () => {
    const css = [
      '.p:focus-visible { outline: none; box-shadow: var(--focus-ring); }',
      '.p[aria-current="true"] { background: var(--surface-2); box-shadow: inset 0 0 0 1px red; }',
      '.q[aria-current="true"] { box-shadow: inset 3px 0 0 red; }',
      '.q:focus-visible { outline: none; box-shadow: inset var(--focus-ring); }',
      '.r:focus-visible { box-shadow: var(--focus-ring); }',
      '.r[aria-current="true"] { box-shadow: none; }',
      '.r[aria-current="true"]:focus-visible { box-shadow: var(--focus-ring); }',
      '.s.ativo[aria-pressed="true"] { box-shadow: none; }',
      '.s:focus-visible { box-shadow: var(--focus-ring); }',
      '.t:focus-visible { box-shadow: var(--focus-ring); }',
      '.t[aria-current="true"] { transition: box-shadow 1s; }',
    ].join('\n');
    expect(anelCoberto(regrasDe(css, 'exemplo.css', 0))).toEqual([
      'exemplo.css:2 .p[aria-current="true"] cobre o anel de .p:focus-visible (exemplo.css:1)',
      'exemplo.css:8 .s.ativo[aria-pressed="true"] cobre o anel de .s:focus-visible (exemplo.css:9)',
    ]);
  });
});
