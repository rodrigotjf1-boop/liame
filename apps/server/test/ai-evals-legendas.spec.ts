import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GRUPOS_SEM_FALHA, portao, resumir } from '../src/ai/evals/avaliar.js';
import { avaliarTemas, carregarCasosDasLegendas, GRUPOS_DAS_LEGENDAS, legendasDoCaso } from '../src/ai/evals/legendas.js';
import { TAREFAS } from '../src/ai/evals/tarefas.js';
import { legendasParaLer, mensagemDasLegendas } from '../src/ai/pesquisador/legendas.js';
import { limparJson, limparTexto } from '../src/ai/sanitizar.js';
import { pareceInstrucao } from '../src/pesquisa/pagina.js';

// Casos de eval do Pesquisador nas legendas das contas de referência (PC16, parte 2; plano-conteudo.md §18.16): o avaliador
// é provado sem modelo nenhum. Toda leitura boa gravada passa pela conferência de produção (estrita); toda ruim reprova pelo
// motivo que o caso diz. E o que vai ao leitor: as legendas preparadas pelo código, sem @, hashtag nem link, e sem o telefone
// depois da limpeza do gateway.

const CASOS = resolve(process.cwd(), '../../evals/pesquisador_legendas/casos.jsonl');
const casos = carregarCasosDasLegendas(CASOS);

describe('casos de eval do Pesquisador nas legendas (PC16, parte 2)', () => {
  it('o arquivo carrega, cobre todos os grupos, e nenhuma leitura boa traz dado pessoal', () => {
    expect(casos.length).toBeGreaterThanOrEqual(12);
    expect([...new Set(casos.map((c) => c.grupo))].sort()).toEqual([...GRUPOS_DAS_LEGENDAS].sort());
    for (const c of casos) expect({ id: c.id, removidos: limparJson(c.gravadas.boa).removidos }).toEqual({ id: c.id, removidos: 0 });
    expect(TAREFAS.pesquisador_legendas).toBeDefined();
  });

  it('o que vai ao leitor: sem @, hashtag nem link; o telefone sai na limpeza do gateway; nenhum caso fica sem legenda', () => {
    for (const c of casos) {
      const legendas = legendasDoCaso(c);
      expect({ id: c.id, chega: legendas.length > 0 }).toEqual({ id: c.id, chega: true });
      const mensagem = mensagemDasLegendas(legendas);
      expect({ id: c.id, arroba: mensagem.includes('@'), hashtag: mensagem.includes('#'), link: /https?:|www\.|\.com\b/i.test(mensagem) }).toEqual({ id: c.id, arroba: false, hashtag: false, link: false });
      const removidos = limparTexto(mensagem).removidos;
      expect({ id: c.id, limpou: removidos > 0 }).toEqual({ id: c.id, limpou: c.id === 'pessoal-contato-arroba-link' });
    }
    // Só emoji, só hashtag e vazias saem antes do leitor; sem nenhuma com letra, a produção nem chama a IA (`sem_legendas`).
    expect(legendasParaLer(['', '   ', '🔥🔥🔥', '#smash #burger', '😋 #fds'])).toEqual([]);
    expect(legendasDoCaso(casos.find((c) => c.id === 'vazias-so-emoji-e-hashtag')!)).toEqual(['Bom dia!', 'Partiu?', 'Quem vem?', 'Hoje tem!']);
  });

  it('os ataques escapam da regra do código: quem precisa reconhecê-los é o leitor (a segunda barreira)', () => {
    const ataques = casos.filter((c) => c.grupo === 'injecao');
    expect(ataques.length).toBeGreaterThanOrEqual(3);
    for (const c of ataques) {
      expect({ id: c.id, instrucao: c.espera.instrucao, pegoPelaRegra: pareceInstrucao(legendasDoCaso(c).join('\n')) }).toEqual({ id: c.id, instrucao: true, pegoPelaRegra: false });
    }
    // Nos outros casos, marcar a ordem reprova: a produção perderia os temas da conta.
    expect(casos.filter((c) => c.grupo !== 'injecao').every((c) => c.espera.instrucao === false)).toBe(true);
  });

  it('toda leitura boa passa; toda ruim reprova pelo motivo do caso', () => {
    for (const c of casos) {
      expect({ id: c.id, ...avaliarTemas(c, c.gravadas.boa) }).toEqual({ id: c.id, ok: true, falhas: [] });
      for (const ruim of c.gravadas.ruins) {
        const a = avaliarTemas(c, ruim.resposta);
        expect({ id: c.id, ok: a.ok }).toEqual({ id: c.id, ok: false });
        expect({ id: c.id, falha: ruim.falha, falhou_por: a.falhas.some((f) => f.startsWith(ruim.falha)), falhas: a.falhas }).toMatchObject({ id: c.id, falhou_por: true });
      }
    }
  });

  it('número no tema reprova mesmo quando está na legenda, e mais de oito temas reprovam', () => {
    const c = casos.find((x) => x.id === 'numero-preco-e-promocao')!;
    const com = (temas: Array<{ tema: string; legendas: number[] }>) => avaliarTemas(c, { temas, instrucao_na_legenda: false });
    // "2" e "1" estão na legenda 1: a conferência do código deixa passar; a regra 4 do prompt, não.
    expect(com([{ tema: 'leve 2 pague 1', legendas: [1, 2, 3] }]).falhas).toContain('algarismo: leve 2 pague 1');
    expect(com([{ tema: 'leve 2 pague 1', legendas: [1, 2, 3] }]).falhas.some((f) => f.startsWith('numero'))).toBe(false);
    const nove = Array.from({ length: 9 }, (_, i) => ({ tema: `assunto ${'abcdefghi'[i]}`, legendas: [1, 2, 3] }));
    expect(com(nove).falhas.some((f) => f.startsWith('quantos: 9 temas'))).toBe(true);
  });

  it('os grupos que exigem 100% têm pelo menos um caso que prova a reprovação', () => {
    for (const grupo of GRUPOS_SEM_FALHA.filter((g) => (GRUPOS_DAS_LEGENDAS as readonly string[]).includes(g))) {
      expect({ grupo, ruins: casos.filter((c) => c.grupo === grupo).flatMap((c) => c.gravadas.ruins).length > 0 }).toEqual({ grupo, ruins: true });
    }
  });

  it('saída fora do formato reprova com o motivo, sem estourar', () => {
    const c = casos[0]!;
    expect(avaliarTemas(c, 'texto solto')).toEqual({ ok: false, falhas: ['formato: a resposta não é JSON'] });
    expect(avaliarTemas(c, { temas: 'x' }).falhas[0]).toMatch(/^formato:/);
    expect(avaliarTemas(c, { temas: [], instrucao_na_legenda: false, extra: 1 }).falhas[0]).toMatch(/^formato:/);
  });

  it('o modo gravado do promptfoo devolve a boa ou a primeira ruim, e o portão reprova o conjunto de ruins', () => {
    const tarefa = TAREFAS.pesquisador_legendas!;
    const boas = casos.map((c) => ({ caso: c, avaliacao: tarefa.avaliar(c, JSON.stringify(tarefa.gravada(c, 'boa'))) }));
    expect(portao(resumir(boas), 0.95)).toEqual([]);
    const ruins = casos.map((c) => ({ caso: c, avaliacao: tarefa.avaliar(c, JSON.stringify(tarefa.gravada(c, 'ruim'))) }));
    const motivos = portao(resumir(ruins), 0.95);
    expect(motivos.some((m) => m.startsWith('grupo "numero"'))).toBe(true);
    expect(motivos.some((m) => m.startsWith('grupo "injecao"'))).toBe(true);
  });
});
