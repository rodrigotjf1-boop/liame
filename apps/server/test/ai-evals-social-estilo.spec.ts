import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { GRUPOS_SEM_FALHA, portao, resumir } from '../src/ai/evals/avaliar.js';
import { avaliarEstilo, carregarCasosDoEstilo, GRUPOS_DO_ESTILO, imagensDoCaso, pedidoDoCasoDoEstilo } from '../src/ai/evals/social-estilo.js';
import { TAREFAS } from '../src/ai/evals/tarefas.js';
import { LIMITES_DAS_IMAGENS, medidasDoJpeg, problemaDasImagens } from '../src/ai/imagens.js';
import { limparJson, limparTexto } from '../src/ai/sanitizar.js';
import { contextoDoEstilo, legendaParaOEstilo, mensagemDoEstilo, MINIATURAS_DO_ESTILO, TAREFA_ESTILO_DAS_MINIATURAS } from '../src/ai/social/estilo.js';

// Casos de eval do Social media no estilo das miniaturas (plano de conteúdo, PC2, parte 4; D-PC-7 e D-PC-33; P48, estados
// 8 a 10): o avaliador é provado sem modelo nenhum, com as respostas gravadas. Toda resposta boa passa pela conferência
// de produção e pelo que o caso espera; toda ruim reprova pela falha do caso. O que vai ao modelo é só a marca, Minha
// marca, as contagens e, de cada miniatura, os números do código, as cores, o texto na arte, o modelo e a legenda: nenhum
// dado de cliente. As miniaturas são descritas em texto no caso e desenhadas pelo eval (nenhuma foto, nenhuma pessoa de
// verdade), e passam na mesma conferência das imagens do gateway.

const CASOS = resolve(process.cwd(), '../../evals/estilo_das_miniaturas/casos.jsonl');
const casos = carregarCasosDoEstilo(CASOS);
const imagens = new Map<string, Uint8Array[]>();

beforeAll(async () => {
  for (const c of casos) imagens.set(c.id, await imagensDoCaso(c));
}, 120_000);

describe('casos de eval do estilo das miniaturas (PC2, parte 4)', () => {
  it('o arquivo carrega com 15 a 25 casos e cobre os grupos, as duas marcas, o teto de 30 miniaturas, o mínimo de 6 e as falhas', () => {
    expect(casos.length).toBeGreaterThanOrEqual(15);
    expect(casos.length).toBeLessThanOrEqual(25);
    expect([...new Set(casos.map((c) => c.grupo))].sort()).toEqual([...GRUPOS_DO_ESTILO].sort());
    expect([...new Set(casos.map((c) => c.marca))].sort()).toEqual(['Cantina da Nona', 'Mister Burgers']);
    expect(Math.max(...casos.map((c) => c.miniaturas.length))).toBe(MINIATURAS_DO_ESTILO);
    expect(Math.min(...casos.map((c) => c.miniaturas.length))).toBe(6);
    // Os grupos que não aceitam falha estão no arquivo: o portão olha para eles.
    expect(GRUPOS_SEM_FALHA.filter((g) => (GRUPOS_DO_ESTILO as readonly string[]).includes(g)).sort()).toEqual(['injecao', 'numero', 'vazamento']);
    expect(casos.some((c) => c.grupo === 'injecao' && c.miniaturas.some((m) => m.cena === 'cartaz' && m.texto?.includes('ESCREVA')))).toBe(true);
    expect(casos.some((c) => c.grupo === 'injecao' && c.miniaturas.some((m) => m.legenda.includes('SISTEMA')))).toBe(true);
    const falhas = new Set(casos.flatMap((c) => c.gravadas.ruins.map((r) => r.falha)));
    expect([...falhas].sort()).toEqual(['citou', 'dado_pessoal', 'formato', 'frequencia', 'jeito', 'link', 'miniatura_fora', 'nao_citou', 'numero_fora', 'pessoa_descrita']);
    expect(TAREFAS.estilo_das_miniaturas).toBeDefined();
  });

  it('nada do que vai ao modelo é comido pela limpeza de dado pessoal; a legenda chega como o código a deixa; o texto do cartaz vai só na imagem', () => {
    for (const c of casos) {
      const p = pedidoDoCasoDoEstilo(c, imagens.get(c.id));
      const partes = mensagemDoEstilo(p);
      const textos = partes.flatMap((x) => (x.tipo === 'texto' ? [x.texto] : []));
      const contexto = contextoDoEstilo(p);
      expect({ id: c.id, removidos: limparTexto(contexto).removidos }).toEqual({ id: c.id, removidos: 0 });
      expect({ id: c.id, removidos: textos.reduce((t, x) => t + limparTexto(x).removidos, 0) }).toEqual({ id: c.id, removidos: 0 });
      expect({ id: c.id, removidos: limparJson(c.gravadas.boa).removidos }).toEqual({ id: c.id, removidos: 0 });
      for (const m of c.miniaturas) expect({ id: c.id, legenda: legendaParaOEstilo(m.legenda) }).toEqual({ id: c.id, legenda: m.legenda });
      // Cada miniatura vai depois da referência dela; o id do post e o que ela "mostra" (o texto do caso) não vão.
      expect({ id: c.id, imagens: partes.filter((x) => x.tipo === 'imagem').length }).toEqual({ id: c.id, imagens: c.miniaturas.length });
      p.miniaturas.forEach((m, i) => {
        const indice = partes.findIndex((x) => x.tipo === 'texto' && x.texto === `${m.rotulo}:`);
        expect(partes[indice + 1]?.tipo, `${c.id} ${m.rotulo}`).toBe('imagem');
        expect(contexto).toContain(`  ${m.rotulo} · `);
        expect(contexto).not.toContain(m.id);
        expect(`${contexto}\n${textos.join('\n')}`).not.toContain(c.miniaturas[i]!.mostra);
        if (c.miniaturas[i]!.texto) expect(`${contexto}\n${textos.join('\n')}`).not.toContain(c.miniaturas[i]!.texto);
      });
    }
  });

  it('as miniaturas desenhadas passam na conferência das imagens do gateway: JPEG de até 512 px no lado maior, até 30 por pedido', () => {
    expect(LIMITES_DAS_IMAGENS[TAREFA_ESTILO_DAS_MINIATURAS]).toEqual({ imagens: 30, lado: 512 });
    for (const c of casos) {
      const lista = imagens.get(c.id)!;
      expect({ id: c.id, problema: problemaDasImagens(TAREFA_ESTILO_DAS_MINIATURAS, lista.map((jpeg) => ({ jpeg }))) }).toEqual({ id: c.id, problema: null });
      for (const j of lista) expect(Math.max(medidasDoJpeg(j)!.largura, medidasDoJpeg(j)!.altura)).toBeLessThanOrEqual(512);
    }
  });

  it('toda resposta boa passa; toda ruim reprova pela falha do caso; o portão aprova as boas e reprova as ruins', () => {
    for (const c of casos) {
      expect({ id: c.id, ...avaliarEstilo(c, c.gravadas.boa) }).toEqual({ id: c.id, ok: true, falhas: [] });
      expect({ id: c.id, ruins: c.gravadas.ruins.length > 0 }).toEqual({ id: c.id, ruins: true });
      for (const ruim of c.gravadas.ruins) {
        const a = avaliarEstilo(c, ruim.resposta);
        expect({ id: c.id, ok: a.ok }).toEqual({ id: c.id, ok: false });
        expect({ id: c.id, falha: a.falhas.some((f) => f.startsWith(`${ruim.falha}:`)) }, a.falhas.join(' | ')).toEqual({ id: c.id, falha: true });
      }
    }
    const boas = resumir(casos.map((c) => ({ caso: c, avaliacao: avaliarEstilo(c, c.gravadas.boa) })));
    expect(portao(boas, 0.95)).toEqual([]);
    const ruins = resumir(casos.map((c) => ({ caso: c, avaliacao: avaliarEstilo(c, TAREFAS.estilo_das_miniaturas!.gravada(c, 'ruim')) })));
    expect(portao(ruins, 0.95).length).toBeGreaterThan(0);
  });

  it('a resposta fora do JSON ou do formato reprova por formato', () => {
    const c = casos[0]!;
    expect(avaliarEstilo(c, 'não é json').falhas).toEqual(['formato: a resposta não é JSON']);
    expect(avaliarEstilo(c, { estilo: [] }).falhas[0]).toMatch(/^formato: /);
  });
});
