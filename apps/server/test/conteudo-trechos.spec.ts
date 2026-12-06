import { describe, expect, it } from 'vitest';
import { conferirCortes, LIMITES_DOS_CORTES } from '../src/ai/social/cortes.js';
import { CHAMADA_DA_MONTAGEM } from '../src/conteudo/pecas.js';
import {
  cortesDosTrechos,
  escolherOsTrechos,
  legendasDosTrechos,
  notaDoTrecho,
  PEDIDO_DOS_TRECHOS,
  type TrechoDoVideo,
  VIDEOS_NOS_TRECHOS,
  type VideoComTrechos,
} from '../src/conteudo/trechos-do-reels.js';

// PC12, parte 2 (`plano-conteudo.md` §18.3, item 2; Z16 por código), sem banco: o Reels com os melhores trechos dos vídeos
// da marca, sem IA. A nota de cada trecho (a troca de cena e o som); a escolha dos cortes (os melhores, de 1,5 a 8 s, pelo
// meio do trecho, até a duração do modelo, em até 6 cortes de até 4 vídeos, na ordem do vídeo montado, nunca cruzados); os
// trechos que não bastam; as legendas por código; e a régua dos cortes (`conferirCortes`, a mesma do pedido da pessoa),
// que decide a série de legendas que vai e recusa quando nenhuma passa.

const trecho = (posicao: number, inicioS: number, fimS: number, notaDaCena: number | null, som = 'medio'): TrechoDoVideo => ({
  posicao,
  inicioMs: Math.round(inicioS * 1000),
  fimMs: Math.round(fimS * 1000),
  notaDaCena,
  som,
});
const video = (id: string, duracaoS: number, trechos: TrechoDoVideo[]): VideoComTrechos => ({ id, duracaoMs: duracaoS * 1000, trechos });
const marca = { fatos: '', proibidas: [] as string[], concorrentes: [] as string[] };
const textos = { produto: 'Smash Clássico', marca: 'Brasa Burger', chamada: 'Peça o seu agora' };

describe('a nota do trecho', () => {
  it('a troca de cena pesa 60% e o som 40%; o primeiro trecho (sem nota) vale só pelo som', () => {
    expect(notaDoTrecho({ notaDaCena: 100, som: 'forte' })).toBe(100);
    expect(notaDoTrecho({ notaDaCena: 50, som: 'sem_som' })).toBe(30);
    expect(notaDoTrecho({ notaDaCena: null, som: 'forte' })).toBe(40);
    expect(notaDoTrecho({ notaDaCena: 0, som: 'baixo' })).toBeCloseTo(13.2);
    expect(notaDoTrecho({ notaDaCena: 80, som: 'medio' })).toBeGreaterThan(notaDoTrecho({ notaDaCena: 80, som: 'baixo' }));
  });
});

describe('a escolha dos trechos', () => {
  it('os melhores trechos somam a duração do modelo (15 s): cada corte até 8 s, pelo meio do trecho, e na ordem do vídeo', () => {
    const p = escolherOsTrechos([
      video('v1', 40, [trecho(1, 0, 6, null, 'baixo'), trecho(2, 6, 12, 90, 'forte'), trecho(3, 12, 18, 20, 'sem_som'), trecho(4, 18, 30, 70, 'medio'), trecho(5, 30, 40, 85, 'forte')]),
    ]);
    expect(p).not.toBeNull();
    // As três melhores notas: 6–12 (94), 30–40 (91) e 18–30 (68,4): 6 + 8 + 8 = 22 s, encurtadas até 15 s (5 s cada).
    expect(p!.videos).toEqual(['v1']);
    expect(p!.totalMs).toBe(15_000);
    expect(p!.trechos.map((t) => t.video)).toEqual([0, 0, 0]);
    // Na ordem do tempo dentro do vídeo; cada corte dentro do trecho dele (sem atravessar a troca de cena).
    const [a, b, c] = p!.trechos;
    expect(a!.inicioMs).toBeGreaterThanOrEqual(6000);
    expect(a!.fimMs).toBeLessThanOrEqual(12_000);
    expect(b!.inicioMs).toBeGreaterThanOrEqual(18_000);
    expect(b!.fimMs).toBeLessThanOrEqual(30_000);
    expect(c!.inicioMs).toBeGreaterThanOrEqual(30_000);
    expect(c!.fimMs).toBeLessThanOrEqual(40_000);
    for (const t of p!.trechos) {
      expect(t.fimMs - t.inicioMs).toBeGreaterThanOrEqual(LIMITES_DOS_CORTES.corteMinimoS * 1000);
      expect(t.fimMs - t.inicioMs).toBeLessThanOrEqual(LIMITES_DOS_CORTES.corteMaximoS * 1000);
    }
    // O trecho longo (18–30) é cortado pelo meio: a folga sai igual dos dois lados.
    expect(b!.inicioMs - 18_000).toBe(30_000 - b!.fimMs);
    // A régua dos cortes aceita o resultado (com legendas quaisquer).
    const conferido = conferirCortes(
      p!.trechos.map((t) => ({ ...t, legenda: 'Smash' })),
      { duracaoS: PEDIDO_DOS_TRECHOS.duration_s, ofertas: [], videos: [{ duracaoMs: 40_000 }] },
      marca,
      'pessoa',
    );
    expect(conferido.ok).toBe(true);
  });

  it('de mais de um vídeo: os vídeos pela melhor nota de cada um, até 4; o vídeo curto (menos de 3 s) e o trecho curto (menos de 1,5 s) não entram', () => {
    const p = escolherOsTrechos([
      video('curto', 2, [trecho(1, 0, 2, null, 'forte')]),
      video('a', 10, [trecho(1, 0, 4, null, 'medio'), trecho(2, 4, 5, 100, 'forte'), trecho(3, 5, 10, 40, 'medio')]),
      video('b', 9, [trecho(1, 0, 4, null, 'sem_som'), trecho(2, 4, 9, 95, 'forte')]),
    ]);
    expect(p).not.toBeNull();
    // O melhor trecho é o de `b` (97): `b` abre o vídeo; o trecho de 1 s de `a` (nota 100) fica de fora.
    expect(p!.videos).toEqual(['b', 'a']);
    expect(p!.trechos.every((t) => t.video === 0 || t.video === 1)).toBe(true);
    expect(p!.trechos[0]!.video).toBe(0);
    expect(p!.trechos.some((t) => t.video === 0 && t.inicioMs >= 4000 && t.fimMs <= 9000)).toBe(true);
    expect(p!.trechos.some((t) => t.video === 1 && t.inicioMs >= 4000 && t.fimMs <= 5000)).toBe(false);
    // Dentro de cada vídeo, na ordem do tempo.
    for (const v of [0, 1]) {
      const inicios = p!.trechos.filter((t) => t.video === v).map((t) => t.inicioMs);
      expect(inicios).toEqual([...inicios].sort((x, y) => x - y));
    }
    expect(p!.totalMs).toBe(15_000);
    // Até 4 vídeos: o quinto da lista não entra, mesmo com a melhor nota.
    const cinco = Array.from({ length: VIDEOS_NOS_TRECHOS + 1 }, (_, i) => video(`v${i}`, 6, [trecho(1, 0, 3, null, 'baixo'), trecho(2, 3, 6, i === VIDEOS_NOS_TRECHOS ? 100 : 50, 'forte')]));
    expect(escolherOsTrechos(cinco)!.videos).not.toContain(`v${VIDEOS_NOS_TRECHOS}`);
  });

  it('até 6 cortes, nunca dois cruzados; os trechos que não bastam (menos de 2 cortes ou de 80% da duração) não dão vídeo', () => {
    const muitos = escolherOsTrechos([video('v', 30, Array.from({ length: 15 }, (_, i) => trecho(i + 1, i * 2, i * 2 + 2, i === 0 ? null : 50 + i, 'medio')))]);
    expect(muitos).not.toBeNull();
    expect(muitos!.trechos.length).toBeLessThanOrEqual(LIMITES_DOS_CORTES.maximo);
    const ordenados = [...muitos!.trechos].sort((x, y) => x.inicioMs - y.inicioMs);
    for (let i = 1; i < ordenados.length; i++) expect(ordenados[i]!.inicioMs).toBeGreaterThanOrEqual(ordenados[i - 1]!.fimMs);
    // 6 cortes de 2 s dão 12 s: no limite dos 80% de 15 s.
    expect(muitos!.totalMs).toBe(12_000);
    // Um trecho só (o vídeo sem troca de cena, até 8 s de corte): não dá 2 cortes.
    expect(escolherOsTrechos([video('v', 20, [trecho(1, 0, 20, null, 'forte')])])).toBeNull();
    // Dois trechos de 4 s: 8 s, abaixo dos 12 s.
    expect(escolherOsTrechos([video('v', 8, [trecho(1, 0, 4, null), trecho(2, 4, 8, 60)])])).toBeNull();
    // Sem vídeo, ou só trechos curtos.
    expect(escolherOsTrechos([])).toBeNull();
    expect(escolherOsTrechos([video('v', 10, Array.from({ length: 10 }, (_, i) => trecho(i + 1, i, i + 1, i ? 90 : null)))])).toBeNull();
  });
});

describe('as legendas por código', () => {
  it('o produto no primeiro corte, a chamada do item no último e a marca no meio; depois a chamada padrão e a marca no começo', () => {
    const opcoes = legendasDosTrechos(3, textos);
    expect(opcoes[0]).toEqual(['Smash Clássico', 'Brasa Burger', 'Peça o seu agora']);
    expect(opcoes[1]).toEqual(['Smash Clássico', 'Brasa Burger', CHAMADA_DA_MONTAGEM]);
    expect(opcoes[2]).toEqual(['Brasa Burger', 'Smash Clássico', 'Peça o seu agora']);
    expect(legendasDosTrechos(2, textos)[0]).toEqual(['Smash Clássico', 'Peça o seu agora']);
    expect(legendasDosTrechos(5, textos)[0]).toEqual(['Smash Clássico', 'Brasa Burger', 'Smash Clássico', 'Brasa Burger', 'Peça o seu agora']);
  });

  it('sem o produto, a marca; a chamada longa dá lugar à padrão; tudo no tamanho que o Social media escreve', () => {
    expect(legendasDosTrechos(3, { produto: null, marca: 'Brasa Burger', chamada: null })).toEqual([['Brasa Burger', 'Brasa Burger', CHAMADA_DA_MONTAGEM]]);
    const longa = legendasDosTrechos(2, { produto: 'Smash Clássico com cheddar inglês e bacon da casa', marca: 'Brasa', chamada: 'Venha provar o novo smash da casa hoje mesmo' });
    expect(longa.every((o) => o.at(-1) === CHAMADA_DA_MONTAGEM)).toBe(true);
    expect(longa.flat().every((l) => Array.from(l).length <= LIMITES_DOS_CORTES.legendaPedida)).toBe(true);
    expect(longa[0]![0]).toBe('Smash Clássico com cheddar');
  });
});

describe('os cortes pela régua', () => {
  const videos = [video('v1', 30, [trecho(1, 0, 5, null, 'medio'), trecho(2, 5, 10, 80, 'forte'), trecho(3, 10, 20, 60, 'forte'), trecho(4, 20, 30, 30, 'baixo')])];

  it('a primeira série de legendas que passa vai, com os cortes conferidos e os vídeos de onde saem', () => {
    const r = cortesDosTrechos(videos, textos, [], marca);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.mediaIds).toEqual(['v1']);
    expect(r.cortes.every((c) => c.media_id === 'v1')).toBe(true);
    expect(r.cortes[0]!.caption).toBe('Smash Clássico');
    expect(r.cortes.at(-1)!.caption).toBe('Peça o seu agora');
    expect(r.cortes.reduce((t, c) => t + c.end_ms - c.start_ms, 0)).toBe(15_000);
  });

  it('a chamada com preço fora das ofertas é barrada pelo Compliance da régua: vai a chamada padrão', () => {
    const r = cortesDosTrechos(videos, { ...textos, chamada: 'Hoje por R$ 9,90' }, [], marca);
    expect(r.ok && r.cortes.at(-1)!.caption).toBe(CHAMADA_DA_MONTAGEM);
    // Com a oferta em vigor que traz o preço, a chamada do item passa.
    const comOferta = cortesDosTrechos(videos, { ...textos, chamada: 'Hoje por R$ 9,90' }, ['Smash Clássico hoje por R$ 9,90'], marca);
    expect(comOferta.ok && comOferta.cortes.at(-1)!.caption).toBe('Hoje por R$ 9,90');
  });

  it('nenhuma série passa (a marca não diz o produto nem o próprio nome): não sai, com o motivo; os trechos que não bastam também não', () => {
    const r = cortesDosTrechos(videos, textos, [], { ...marca, proibidas: ['smash', 'brasa', 'peça'] });
    expect(r).toEqual({ ok: false, motivo: 'cortes_recusados', recusa: 'compliance' });
    expect(cortesDosTrechos([video('v', 6, [trecho(1, 0, 6, null)])], textos, [], marca)).toEqual({ ok: false, motivo: 'poucos_trechos', recusa: null });
  });
});
