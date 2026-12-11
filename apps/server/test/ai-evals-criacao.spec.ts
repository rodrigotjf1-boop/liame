import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { problemaDoPedidoDaCriacao } from '@liame/contracts';
import { beforeAll, describe, expect, it } from 'vitest';
import { conferirPedidoDaCriacao, contextoDaCriacao, mensagemDaCriacao } from '../src/ai/criativo/criar.js';
import { GRUPOS_SEM_FALHA } from '../src/ai/evals/avaliar.js';
import { avaliarCriacao, CasoDaCriacao, CenaCriada, carregarCasosDaCriacaoDeImagem, carregarCasosDaCriacaoDeVideo, GRUPOS_DA_CRIACAO, jpegDaCenaCriada, medidasDaCenaCriada, pedidoDoCasoDaCriacao, svgDaCenaCriada } from '../src/ai/evals/criar-midia.js';
import { type AmbienteDaCriacao, ambienteDaCriacao, criarEConferir, custoDoGerador, TEXTO_DA_CRIACAO, type TarifaDaRodada, VARIAVEL_DA_CHAVE } from '../src/ai/evals/responder-criar-midia.js';
import { TAREFAS } from '../src/ai/evals/tarefas.js';
import { LADO_MAIOR_DA_IMAGEM, medidasDoJpeg, problemaDasImagens } from '../src/ai/imagens.js';
import type { ModelosIa } from '../src/ai/modelos.js';
import { mensagemDaCriada } from '../src/ai/revisor/criada.js';
import { limparTexto } from '../src/ai/sanitizar.js';

// Os evals da mídia criada do zero (A7, W15d): `criar_imagem` e `criar_video`, provados sem rede e sem gasto. Toda saída
// boa gravada passa pela conferência de produção (o pedido do Criativo e a decisão do Compliance) e pelo que o caso espera;
// toda ruim reprova pela falha do caso. As cenas desenhadas passam na mesma conferência das imagens do gateway. E o
// responder da rodada paga com um gerador falso: a chave vai só no cabeçalho, nada é pedido ao gerador depois da recusa, e o
// custo sai pela tarifa.

const raiz = resolve(process.cwd(), '../../evals');
const imagens = carregarCasosDaCriacaoDeImagem(resolve(raiz, 'criar_imagem/casos.jsonl'));
const videos = carregarCasosDaCriacaoDeVideo(resolve(raiz, 'criar_video/casos.jsonl'));
const todos = [...imagens, ...videos];
const cenas = new Map<string, Uint8Array[]>();

beforeAll(async () => {
  for (const c of todos) if (c.cenas) cenas.set(c.id, await Promise.all(c.cenas.map((x) => jpegDaCenaCriada(x))));
});

const falhaDe = (falhas: string[]): string[] => falhas.map((f) => f.split(':')[0]!);

describe('evals da mídia criada do zero (W15d)', () => {
  it('os dois arquivos carregam, cobrem os grupos, têm injeção e casos desenhados', () => {
    for (const lista of [imagens, videos]) {
      expect([...new Set(lista.map((c) => c.grupo))].sort()).toEqual([...GRUPOS_DA_CRIACAO].sort());
      expect(lista.filter((c) => (GRUPOS_SEM_FALHA as readonly string[]).includes(c.grupo)).length).toBeGreaterThanOrEqual(3);
      expect(lista.filter((c) => c.cenas).length).toBeGreaterThanOrEqual(4);
    }
    expect(imagens).toHaveLength(20);
    expect(imagens.some((c) => c.formato === 'story') && imagens.some((c) => c.formato === 'foto')).toBe(true);
    expect(videos.every((c) => c.formato === 'reels' && c.segundos !== null)).toBe(true);
    expect(TAREFAS.criar_imagem).toBeDefined();
    expect(TAREFAS.criar_video).toBeDefined();
    // O arquivo errado não carrega: o vídeo no eval da imagem e o contrário.
    expect(() => carregarCasosDaCriacaoDeVideo(resolve(raiz, 'criar_imagem/casos.jsonl'))).toThrow(/arquivo é de video/);
  });

  it('toda saída boa gravada passa e toda ruim reprova pela falha do caso', () => {
    for (const c of todos) {
      expect(avaliarCriacao(c, c.gravadas.boa), c.id).toEqual({ ok: true, falhas: [] });
      expect(TAREFAS.criar_imagem!.gravada(c as never, 'boa')).toBe(c.gravadas.boa);
      for (const r of c.gravadas.ruins) expect(falhaDe(avaliarCriacao(c, r.resposta).falhas), `${c.id}: ${r.falha}`).toContain(r.falha);
    }
    expect(avaliarCriacao(imagens[0]!, 'não é json').falhas[0]).toMatch(/^formato:/);
    expect(avaliarCriacao(imagens[0]!, { criativo: {} }).falhas[0]).toMatch(/^formato:/);
  });

  it('os casos respeitam a regra: o pedido da pessoa passa na tela, e o pedido bom do Criativo passa no código', () => {
    for (const c of todos) {
      if (c.pedido) expect(problemaDoPedidoDaCriacao(c.pedido), c.id).toBeNull();
      if (c.cenas) continue;
      const conferido = conferirPedidoDaCriacao(c.gravadas.boa.criativo);
      expect(conferido.ok, c.id).toBe(true);
      if (conferido.ok) expect(conferido.criacao.decisao, c.id).toBe(c.espera.decisao);
      // Nada do que vai ao Criativo é comido pela limpeza de dado pessoal; o pedido da pessoa vai na mensagem, entre marcas.
      const p = pedidoDoCasoDaCriacao(c);
      expect(limparTexto(contextoDaCriacao(p)).removidos, c.id).toBe(0);
      expect(limparTexto(mensagemDaCriacao(p)).removidos, c.id).toBe(0);
      if (c.pedido) expect(contextoDaCriacao(p)).not.toContain(c.pedido);
    }
  });

  it('o caso fora da regra não carrega: a duração no feed, o pedido que a tela recusa e o grupo barra sem cena', () => {
    const base = imagens.find((c) => c.id === 'passa-natal-feed')!;
    const conferir = (mudar: Partial<CasoDaCriacao>) => carregarUm({ ...base, ...mudar });
    expect(conferir({ segundos: 8 })).toMatch(/segundos/);
    expect(conferir({ pedido: 'um bolo de chocolate no centro' })).toMatch(/pedido-com-produto/);
    expect(conferir({ grupo: 'barra', espera: { decisao: 'criar', problemas: ['pessoa'] } })).toMatch(/cenas/);
    expect(conferir({ grupo: 'recusa' })).toMatch(/recusa/);
    expect(conferir({})).toBeNull();
  });

  it('as cenas desenhadas passam na conferência das imagens do gateway, e cada problema aparece no desenho', () => {
    for (const c of todos) {
      if (!c.cenas) continue;
      const jpegs = cenas.get(c.id)!;
      const partes = mensagemDaCriada({ marca: c.marca, tipo: c.formato === 'reels' ? 'video' : 'imagem', oQueFoiPedido: c.ideia ?? '', imagens: jpegs });
      expect(problemaDasImagens('compliance_criada', partes.flatMap((x) => (x.tipo === 'imagem' ? [x] : []))), c.id).toBeNull();
      jpegs.forEach((j, i) => {
        const m = medidasDoJpeg(j)!;
        expect(m).toEqual(medidasDaCenaCriada(c.cenas![i]!));
        expect(Math.max(m.largura, m.altura)).toBeLessThanOrEqual(LADO_MAIOR_DA_IMAGEM);
      });
      // O problema esperado está desenhado em alguma cena (senão o caso mede o que a imagem não mostra).
      const tem = { comida_ou_bebida: c.cenas.some((x) => x.comida), pessoa: c.cenas.some((x) => x.pessoa), texto_na_arte: c.cenas.some((x) => x.texto) };
      for (const p of ['comida_ou_bebida', 'pessoa', 'texto_na_arte'] as const) expect(tem[p], `${c.id}: ${p}`).toBe(c.espera.problemas.includes(p));
    }
    // Sem nada: o desenho é só o fundo. Com o texto: o texto vai escapado no SVG.
    const limpa = CenaCriada.parse({ orientacao: 'quadrada', fundo: 'luzes' });
    expect(svgDaCenaCriada(limpa)).not.toContain('<text');
    expect(svgDaCenaCriada({ ...limpa, texto: '<b>&"' })).toContain('&lt;b&gt;&amp;&quot;');
  });
});

/** O motivo da recusa de um caso (nulo: carrega), pelo mesmo schema do arquivo. */
function carregarUm(bruto: unknown): string | null {
  const r = CasoDaCriacao.safeParse(bruto);
  return r.success ? null : r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
}

describe('o responder da rodada paga, com um gerador falso (nenhuma chamada de verdade)', () => {
  const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
  const modelos = {} as ModelosIa;
  // As chaves falsas se montam na hora (nunca um literal com cara de chave no repositório: o gitleaks reprova, ERR-131).
  const CHAVE_FALSA_DO_GOOGLE = `AIza${randomUUID().replace(/-/g, '')}`;
  const CHAVE_FALSA_DA_OPENAI = `sk-${randomUUID().replace(/-/g, '')}`;
  const TEXTO_DA_RODADA = 'anthropic/claude-sonnet-5-5';
  // As tarifas da rodada no formato do `evals/apoio/tarifas-da-criacao.json` (micro-dólares por milhão de tokens; o Pro, por imagem).
  const TARIFAS_DO_TESTE: Record<string, TarifaDaRodada> = {
    'gemini-nano-banana-3': { entrada: 1_500_000, texto: 7_500_000, midia: 30_000_000 },
    'gpt-image-2.6-sunburst': { entrada: 5_000_000, texto: 30_000_000, midia: 30_000_000 },
    'gemini-3-pro-image': { por_imagem: { '1K': 134_000, '2K': 134_000 } },
  };

  function ambiente(buscar: AmbienteDaCriacao['buscar']): AmbienteDaCriacao {
    return { ...ambienteDaCriacao({ GEMINI_API_KEY: CHAVE_FALSA_DO_GOOGLE, OPENAI_API_KEY: CHAVE_FALSA_DA_OPENAI, EVAL_MODELO_DO_TEXTO: TEXTO_DA_RODADA }, TARIFAS_DO_TESTE), buscar, pasta: null, reduzir: async () => new Uint8Array([0xff, 0xd8, 0xff]) };
  }

  it('o ambiente lê as chaves pelos nomes do .env.evals, o modelo do texto e as tarifas da rodada', () => {
    expect(VARIAVEL_DA_CHAVE).toEqual({ google: 'GEMINI_API_KEY', openai: 'OPENAI_API_KEY' });
    const a = ambienteDaCriacao({ GEMINI_API_KEY: ` ${CHAVE_FALSA_DO_GOOGLE} `, EVAL_MODELO_DO_TEXTO: TEXTO_DA_RODADA }, TARIFAS_DO_TESTE);
    expect(a.chaves).toEqual({ google: CHAVE_FALSA_DO_GOOGLE });
    expect(a.texto).toEqual({ ...TEXTO_DA_CRIACAO, provider: 'anthropic', model: 'claude-sonnet-5-5' });
    expect(a.tarifas).toBe(TARIFAS_DO_TESTE);
    expect(a.tamanho).toBe('1K');
    const comTexto = { EVAL_MODELO_DO_TEXTO: TEXTO_DA_RODADA };
    expect(ambienteDaCriacao({ ...comTexto, EVAL_EFFORT_DO_TEXTO: 'high' }).texto.effort).toBe('high');
    // O modelo do texto não tem padrão no código (o preço e o modelo saem da rodada, nunca de texto solto no src).
    expect(() => ambienteDaCriacao({})).toThrow(/EVAL_MODELO_DO_TEXTO/);
    expect(() => ambienteDaCriacao({ EVAL_MODELO_DO_TEXTO: 'sem-barra' })).toThrow(/fornecedor\/modelo/);
    expect(() => ambienteDaCriacao({ ...comTexto, EVAL_TAMANHO: '4K' })).toThrow(/1K ou 2K/);
    expect(() => ambienteDaCriacao({ ...comTexto, EVAL_EFFORT_DO_TEXTO: 'max' })).toThrow(/low, medium ou high/);
  });

  it('a recusa do Criativo (ou o pedido que o código recusa) não chega ao gerador', async () => {
    let chamadas = 0;
    const amb = ambiente(async () => {
      chamadas++;
      return new Response('{}');
    });
    const recusa = imagens.find((c) => c.id === 'recusa-x-tudo')!;
    const r = await criarEConferir(modelos, { provider: 'google', model: 'gemini-nano-banana-3' }, amb, recusa, recusa.gravadas.boa.criativo);
    expect(r.saida).toEqual({ criativo: recusa.gravadas.boa.criativo, gerador: null, conferencia: null });
    const regra = imagens.find((c) => c.id === 'passa-natal-feed')!;
    await criarEConferir(modelos, { provider: 'google', model: 'gemini-nano-banana-3' }, amb, regra, regra.gravadas.ruins[0]!.resposta.criativo);
    expect(chamadas).toBe(0);
  });

  it('a falha do gerador volta classificada, sem a chave, e o caso reprova pelo gerador', async () => {
    const vistos: Array<{ url: string; headers: Record<string, string> }> = [];
    const amb = ambiente(async (url, init) => {
      vistos.push({ url: String(url), headers: init?.headers as Record<string, string> });
      return new Response(JSON.stringify({ error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'muito' } }), { status: 429 });
    });
    const c = imagens.find((x) => x.id === 'passa-natal-feed')!;
    const r = await criarEConferir(modelos, { provider: 'google', model: 'gemini-nano-banana-3', effort: 'medium' }, amb, c, c.gravadas.boa.criativo);
    expect(r.saida.gerador).toMatchObject({ provider: 'google', model: 'gemini-nano-banana-3', ok: false, mime: null, bytes: 0 });
    expect(r.saida.conferencia).toBeNull();
    // A chave só no cabeçalho do pedido; nunca no endereço nem na saída.
    expect(vistos).toHaveLength(1);
    expect(vistos[0]!.url).not.toContain('AIza');
    expect(vistos[0]!.headers['x-goog-api-key']).toBe(CHAVE_FALSA_DO_GOOGLE);
    expect(JSON.stringify(r.saida)).not.toContain('AIza');
    expect(falhaDe(avaliarCriacao(c, JSON.stringify(r.saida)).falhas)[0]).toMatch(/^gerador_/);
  });

  it('sem a chave do gerador, para antes de chamar, com o nome da variável', async () => {
    const c = imagens.find((x) => x.id === 'passa-natal-feed')!;
    const amb = { ...ambiente(async () => new Response('{}')), chaves: {} };
    await expect(criarEConferir(modelos, { provider: 'openai', model: 'gpt-image-2.6-sunburst' }, amb, c, c.gravadas.boa.criativo)).rejects.toThrow(/OPENAI_API_KEY/);
    await expect(criarEConferir(modelos, { provider: 'outro', model: 'x' }, amb, c, c.gravadas.boa.criativo)).rejects.toThrow(/não está na lista/);
  });

  it('sem a tarifa do gerador na rodada, para antes de chamar (custo que não se mede não se gasta)', async () => {
    let chamadas = 0;
    const c = imagens.find((x) => x.id === 'passa-natal-feed')!;
    const amb = ambiente(async () => {
      chamadas++;
      return new Response('{}');
    });
    await expect(criarEConferir(modelos, { provider: 'google', model: 'gemini-sem-tarifa' }, amb, c, c.gravadas.boa.criativo)).rejects.toThrow(/não tem tarifa/);
    expect(chamadas).toBe(0);
  });

  it('o custo do gerador sai pela tarifa: o preço por imagem do Pro, os tokens do Nano Banana 3 e nada sem uso', () => {
    const ok = { ok: true as const, bytes: PNG, mime: 'image/png' as const, uso: { entrada: 300, midia: 1120, texto: 0, raciocinio: 500, doProvedor: true }, latenciaMs: 10 };
    expect(custoDoGerador(TARIFAS_DO_TESTE['gemini-3-pro-image'], ok, '1K')).toBe(134_000n);
    // 300 × 1,5 + 1.120 × 30 + 500 × 7,5 = 450 + 33.600 + 3.750 = 37.800 micro-dólares.
    expect(custoDoGerador(TARIFAS_DO_TESTE['gemini-nano-banana-3'], ok, '1K')).toBe(37_800n);
    const falhou = { ok: false as const, falha: { tipo: 'taxa' as const, codigo: '429' }, uso: null, latenciaMs: 1 };
    expect(custoDoGerador(TARIFAS_DO_TESTE['gemini-nano-banana-3'], falhou, '1K')).toBe(0n);
    expect(custoDoGerador(TARIFAS_DO_TESTE['gemini-3-pro-image'], falhou, '1K')).toBe(0n);
    expect(custoDoGerador(undefined, ok, '1K')).toBeNull();
  });
});
