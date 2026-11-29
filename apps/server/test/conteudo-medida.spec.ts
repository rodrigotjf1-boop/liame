import { describe, expect, it } from 'vitest';
import {
  baseDaHistoria,
  baseDoRaioX,
  baseVemDoRaioX,
  contaDaMedida,
  ESPERAS_DA_MEDIDA_MIN,
  fraseDaMedida,
  HORAS_DA_JANELA,
  janelasDoFormato,
  medidaFinal,
  motivoSemNumero,
  NUMEROS_VAZIOS,
  type NumerosDaMedida,
  selo,
  valorDaMetrica,
  voltaDaMedida,
} from '../src/conteudo/medida.js';
import type { RaioX } from '../src/conteudo/raio-x.js';

// PC8, parte 1 (`plano-conteudo.md` §7.5; D-PC-27, aprovada com o protótipo P47), sem banco: a régua da medida de cada
// item. As janelas (48 horas e 7 dias; o Story antes de 24 horas); o número da métrica (o alcance, os pedidos e as taxas
// por mil alcançados) e o "sem número" com o motivo; a base do raio-x (a mediana do alcance e a média por mil do formato,
// com o mínimo de 5 publicações) e a das medidas anteriores (o Story e os pedidos); o selo com 20% (na fronteira, em
// inteiros); a medida que dá o veredito; e a frase com o número e a régua.

const n = (o: Partial<NumerosDaMedida> = {}): NumerosDaMedida => ({ ...NUMEROS_VAZIOS, ...o });
const formato = (kind: string, o: Partial<RaioX['formats'][number]> = {}): RaioX['formats'][number] => ({
  kind,
  posts: 6,
  test: false,
  reach_mean: 1600,
  reach_median: 1500,
  views_mean: 2000,
  shares_per_1000: 5,
  saves_per_1000: 2.5,
  comments_per_1000: 1,
  ...o,
});
const raio = (formats: RaioX['formats']): RaioX => ({
  coverage: { posts: 12, with_metrics: 12, oldest: null, newest: null, first_read_done: true },
  formats,
  when: { grid: [], weekdays_without_posts: [], gap_days_median: null },
  best: [],
  worst: [],
  trend: { last: { from: '', to: '', posts: 0, reach_mean: null }, previous: { from: '', to: '', posts: 0, reach_mean: null }, still_counting: 0 },
  captions: { length_mean: null, with_question_pct: null, with_call_pct: null, hashtags_mean: null, top_hashtags: [] },
});

describe('as janelas da medida (D-PC-27)', () => {
  it('o Story só antes de 24 horas (vence às 20, espera até 23); os outros formatos em 48 horas e em 7 dias', () => {
    expect(janelasDoFormato('story')).toEqual(['24h']);
    expect(janelasDoFormato('reels')).toEqual(['48h', '7d']);
    expect(janelasDoFormato('carrossel')).toEqual(['48h', '7d']);
    expect(janelasDoFormato('foto')).toEqual(['48h', '7d']);
    expect(HORAS_DA_JANELA['24h']).toEqual({ vence: 20, ate: 23 });
    expect(HORAS_DA_JANELA['24h'].ate).toBeLessThan(24);
    expect(HORAS_DA_JANELA['48h']).toEqual({ vence: 48, ate: 72 });
    expect(HORAS_DA_JANELA['7d']).toEqual({ vence: 168, ate: 192 });
  });
});

describe('o número da métrica do item', () => {
  it('o alcance e os pedidos como vêm; os envios, os salvos e os comentários por mil alcançados, com uma casa', () => {
    const numeros = n({ reach: 1900, shares: 19, saves: 7, comments: 3, orders: 4 });
    expect(valorDaMetrica('alcance', numeros)).toEqual({ valor: 1900 });
    expect(valorDaMetrica('pedidos', numeros)).toEqual({ valor: 4 });
    expect(valorDaMetrica('envios', numeros)).toEqual({ valor: 10 });
    expect(valorDaMetrica('salvos', numeros)).toEqual({ valor: 3.7 });
    expect(valorDaMetrica('comentarios', numeros)).toEqual({ valor: 1.6 });
  });

  it('sem número, o motivo: a Meta não deu, alcance zero, sem link, seguidores que o Liame não lê; nunca um número inventado', () => {
    expect(valorDaMetrica('alcance', n())).toEqual({ motivo: 'sem_dados' });
    expect(valorDaMetrica('envios', n({ reach: 1000 }))).toEqual({ motivo: 'sem_dados' });
    expect(valorDaMetrica('envios', n({ reach: 0, shares: 0 }))).toEqual({ motivo: 'sem_alcance' });
    expect(valorDaMetrica('pedidos', n({ reach: 1000 }))).toEqual({ motivo: 'sem_link' });
    expect(valorDaMetrica('pedidos', n({ orders: 0 }))).toEqual({ valor: 0 });
    expect(valorDaMetrica('seguidores', n({ reach: 1000 }))).toEqual({ motivo: 'metrica_nao_lida' });
    expect(valorDaMetrica('toString', n({ reach: 1000 }))).toEqual({ motivo: 'metrica_nao_lida' });
  });
});

describe('o selo (D-PC-27: 20% ou mais)', () => {
  it('acima com 20% ou mais, abaixo com 20% ou mais para baixo, na média no meio, na fronteira exata', () => {
    expect(selo(12, 10)).toEqual({ selo: 'acima', diferenca: 20 });
    expect(selo(11.9, 10)).toEqual({ selo: 'na_media', diferenca: 19 });
    expect(selo(8, 10)).toEqual({ selo: 'abaixo', diferenca: -20 });
    expect(selo(8.1, 10)).toEqual({ selo: 'na_media', diferenca: -19 });
    expect(selo(10, 10)).toEqual({ selo: 'na_media', diferenca: 0 });
    // Os números da tela, com uma casa: 1.800 contra 1.500 é 20% acima; 1.799 não é.
    expect(selo(1800, 1500).selo).toBe('acima');
    expect(selo(1799, 1500).selo).toBe('na_media');
    expect(selo(1900, 1500)).toEqual({ selo: 'acima', diferenca: 26.7 });
    expect(selo(1.4, 2.1)).toEqual({ selo: 'abaixo', diferenca: -33.3 });
  });
});

describe('a base da conta no mesmo formato', () => {
  it('do raio-x: a mediana do alcance e a média por mil do formato; com menos de 5 publicações, sem base', () => {
    const x = raio([formato('reels'), formato('foto', { reach_median: 518, shares_per_1000: 2.1, saves_per_1000: 0 })]);
    expect(baseDoRaioX(x, 'reels', 'alcance', 6)).toEqual({ base: 1500, publicacoes: 6, fonte: 'raio_x' });
    expect(baseDoRaioX(x, 'reels', 'envios', 6)).toEqual({ base: 5, publicacoes: 6, fonte: 'raio_x' });
    expect(baseDoRaioX(x, 'foto', 'envios', 7)).toEqual({ base: 2.1, publicacoes: 7, fonte: 'raio_x' });
    expect(baseDoRaioX(x, 'reels', 'alcance', 4)).toEqual({ motivo: 'poucos_posts_no_formato', publicacoes: 4 });
    // A base zero não serve para comparar; o formato sem raio-x (o carrossel aqui, e o Story sempre), também não.
    expect(baseDoRaioX(x, 'foto', 'salvos', 7)).toEqual({ motivo: 'media_zero', publicacoes: 7 });
    expect(baseDoRaioX(x, 'carrossel', 'alcance', 6)).toEqual({ motivo: 'sem_raio_x', publicacoes: 6 });
    expect(baseDoRaioX(x, 'story', 'alcance', 9)).toEqual({ motivo: 'sem_raio_x', publicacoes: null });
    expect(baseDoRaioX(null, 'reels', 'alcance', 6)).toEqual({ motivo: 'sem_raio_x', publicacoes: null });
  });

  it('das medidas anteriores (o Story e os pedidos): a mediana do alcance, a média por mil pelas somas e a média dos pedidos', () => {
    const anteriores = [100, 200, 300, 400, 500].map((reach, i) => n({ reach, shares: i + 1, orders: i }));
    expect(baseDaHistoria(anteriores, 'alcance')).toEqual({ base: 300, publicacoes: 5, fonte: 'historia' });
    // (1+2+3+4+5) por mil de (100+...+500) = 15 / 1500 · 1000 = 10.
    expect(baseDaHistoria(anteriores, 'envios')).toEqual({ base: 10, publicacoes: 5, fonte: 'historia' });
    expect(baseDaHistoria(anteriores, 'pedidos')).toEqual({ base: 2, publicacoes: 5, fonte: 'historia' });
    expect(baseDaHistoria(anteriores.slice(0, 4), 'alcance')).toEqual({ motivo: 'poucos_medidos', publicacoes: 4 });
    expect(baseDaHistoria([...anteriores.slice(0, 4), n({ reach: null })], 'alcance')).toEqual({ motivo: 'poucos_medidos', publicacoes: 4 });
    expect(baseDaHistoria(anteriores.map((a) => ({ ...a, orders: 0 })), 'pedidos')).toEqual({ motivo: 'media_zero', publicacoes: 5 });
  });

  it('o raio-x serve aos três formatos do feed nas métricas que ele tem; o Story e os pedidos vão pelas medidas anteriores', () => {
    expect(baseVemDoRaioX('reels', 'alcance')).toBe(true);
    expect(baseVemDoRaioX('foto', 'comentarios')).toBe(true);
    expect(baseVemDoRaioX('story', 'alcance')).toBe(false);
    expect(baseVemDoRaioX('carrossel', 'pedidos')).toBe(false);
  });
});

describe('a conta inteira e a frase', () => {
  it('com número e base, o selo; com número sem base, sem selo e com o motivo; sem número, só o motivo', () => {
    const base = { base: 1500, publicacoes: 6, fonte: 'raio_x' as const };
    expect(contaDaMedida('alcance', n({ reach: 1900 }), base)).toEqual({ resultado: 'acima', valor: 1900, base: 1500, publicacoes: 6, diferenca: 26.7, motivo: null });
    expect(contaDaMedida('alcance', n({ reach: 1600 }), base)).toMatchObject({ resultado: 'na_media', diferenca: 6.7 });
    expect(contaDaMedida('alcance', n({ reach: 900 }), base)).toMatchObject({ resultado: 'abaixo', diferenca: -40 });
    expect(contaDaMedida('alcance', n({ reach: 300 }), { motivo: 'poucos_medidos', publicacoes: 2 })).toEqual({
      resultado: 'sem_media',
      valor: 300,
      base: null,
      publicacoes: 2,
      diferenca: null,
      motivo: 'poucos_medidos',
    });
    expect(contaDaMedida('alcance', n(), base)).toEqual({ resultado: 'sem_numero', valor: null, base: null, publicacoes: null, diferenca: null, motivo: 'sem_dados' });
  });

  it('a medida do veredito: a de 7 dias, se feita; senão, a de 48 horas; o Story, a de antes de 24 horas; nenhuma feita, nula', () => {
    expect(medidaFinal([{ span: '48h', status: 'feito' }, { span: '7d', status: 'feito' }])?.span).toBe('7d');
    expect(medidaFinal([{ span: '48h', status: 'feito' }, { span: '7d', status: 'esperando' }])?.span).toBe('48h');
    expect(medidaFinal([{ span: '24h', status: 'feito' }])?.span).toBe('24h');
    expect(medidaFinal([{ span: '48h', status: 'esperando' }])).toBeNull();
  });

  it('a frase traz o número, a janela, a base com a origem e a régua do selo (nada da IA)', () => {
    const base = { metric: 'alcance', format: 'reels', baseline_posts: 6, reason: null, historia: false } as const;
    expect(fraseDaMedida({ ...base, span: '48h', result: 'acima', value: 1900, baseline: 1500, diff_pct: 26.7 })).toBe(
      '1.900 alcançados em 48 horas, contra 1.500 (a mediana do alcance dos Reels da conta): 26,7% acima. Acima com 20% ou mais de diferença.',
    );
    expect(fraseDaMedida({ ...base, span: '7d', result: 'na_media', value: 1600, baseline: 1500, diff_pct: 6.7 })).toBe(
      '1.600 alcançados em 7 dias, contra 1.500 (a mediana do alcance dos Reels da conta): 6,7% acima. Na média com menos de 20% de diferença.',
    );
    expect(fraseDaMedida({ ...base, metric: 'envios', format: 'foto', span: '48h', result: 'abaixo', value: 1, baseline: 2.1, diff_pct: -52.4 })).toBe(
      '1 envio por mil alcançados em 48 horas, contra 2,1 (a média das fotos da conta): 52,4% abaixo. Abaixo com 20% ou mais de diferença.',
    );
    expect(fraseDaMedida({ ...base, format: 'story', span: '24h', result: 'sem_media', value: 300, baseline: null, diff_pct: null, baseline_posts: 0, reason: 'poucos_medidos', historia: true })).toBe(
      '300 alcançados antes de 24 horas, sem selo: o Liame ainda não tem medidas anteriores de Stories, e a base pede 5.',
    );
    expect(fraseDaMedida({ ...base, format: 'foto', span: '48h', result: 'sem_media', value: 300, baseline: null, diff_pct: null, baseline_posts: 1, reason: 'poucos_posts_no_formato' })).toBe(
      '300 alcançados em 48 horas, sem selo: a conta tem 1 foto com os números, e a base pede 5.',
    );
    expect(fraseDaMedida({ ...base, metric: 'pedidos', format: 'story', span: '24h', result: 'na_media', value: 3, baseline: 2.8, diff_pct: 7.1, historia: true })).toBe(
      '3 pedidos pelo link antes de 24 horas, contra 2,8 (a média dos Stories medidos pelo Liame): 7,1% acima. Na média com menos de 20% de diferença.',
    );
    expect(fraseDaMedida({ ...base, span: '48h', result: 'sem_numero', value: null, baseline: null, diff_pct: null, reason: 'sem_permissao' })).toBe(
      'Sem número em 48 horas: a autorização da Meta não permite ler os números deste post.',
    );
    expect(fraseDaMedida({ ...base, metric: 'seguidores', span: '7d', result: 'sem_numero', value: null, baseline: null, diff_pct: null, reason: 'metrica_nao_lida' })).toBe(
      'Sem número em 7 dias: o Liame ainda não lê os seguidores ganhos por post.',
    );
    // O Story visto por poucas pessoas (PC8, arremate; ERR-260): o motivo próprio, sem falar de autorização.
    expect(fraseDaMedida({ ...base, format: 'story', span: '24h', result: 'sem_numero', value: null, baseline: null, diff_pct: null, reason: 'poucas_pessoas' })).toBe(
      'Sem número antes de 24 horas: poucas pessoas viram o post, e a Meta não mostra os números nesse caso.',
    );
    expect(motivoSemNumero('poucas_pessoas')).not.toContain('autoriza');
  });
});

describe('a volta da medida que pede a leitura e não a recebe (PC8, arremate)', () => {
  const H = 3_600_000;
  const saiu = new Date('2026-12-07T15:00:00Z');
  const em = (horas: number, minutos = 0) => new Date(saiu.getTime() + horas * H + minutos * 60_000);
  /** Os pedidos, um atrás do outro, sempre na volta marcada, da marca ao prazo. */
  const pedidos = (vence: number, ate: number): string[] => {
    const lista: string[] = [];
    let agora = em(vence);
    while (agora.getTime() < em(ate).getTime()) {
      lista.push(agora.toISOString());
      agora = voltaDaMedida(em(vence), em(ate), agora);
    }
    return lista;
  };

  it('as esperas crescem: 20 minutos, 1 hora e, depois, 3 horas de cada vez', () => {
    expect(ESPERAS_DA_MEDIDA_MIN).toEqual([20, 60, 180]);
    expect(voltaDaMedida(em(48), em(72), em(48)).toISOString()).toBe(em(48, 20).toISOString());
    expect(voltaDaMedida(em(48), em(72), em(48, 20)).toISOString()).toBe(em(49, 20).toISOString());
    expect(voltaDaMedida(em(48), em(72), em(49, 20)).toISOString()).toBe(em(52, 20).toISOString());
    expect(voltaDaMedida(em(48), em(72), em(52, 20)).toISOString()).toBe(em(55, 20).toISOString());
    // A medida que rodou atrasada (o worker parado) já cai na espera do tempo que passou.
    expect(voltaDaMedida(em(48), em(72), em(48, 30)).toISOString()).toBe(em(49, 30).toISOString());
  });

  it('o Story: o último pedido a 20 minutos do prazo (22h40), antes de sumir às 24 horas; depois, a volta é no prazo', () => {
    const story = pedidos(HORAS_DA_JANELA['24h'].vence, HORAS_DA_JANELA['24h'].ate);
    expect(story).toEqual([em(20), em(20, 20), em(21, 20), em(22, 40)].map((d) => d.toISOString()));
    expect(voltaDaMedida(em(20), em(23), em(22, 40)).toISOString()).toBe(em(23).toISOString());
    // Pedida já nos últimos 40 minutos, é a última: volta no prazo.
    expect(voltaDaMedida(em(20), em(23), em(22, 21)).toISOString()).toBe(em(23).toISOString());
    expect(voltaDaMedida(em(20), em(23), em(22, 19)).toISOString()).toBe(em(22, 40).toISOString());
  });

  it('48 horas e 7 dias: onze pedidos em 24 horas (antes, um a cada 20 minutos: 72), nunca a menos de 20 minutos um do outro, o último antes do prazo', () => {
    for (const janela of ['48h', '7d'] as const) {
      const { vence, ate } = HORAS_DA_JANELA[janela];
      const lista = pedidos(vence, ate);
      expect(lista).toHaveLength(11);
      expect(lista.at(-1)).toBe(em(ate, -20).toISOString());
      const intervalos = lista.slice(1).map((t, i) => (new Date(t).getTime() - new Date(lista[i]!).getTime()) / 60_000);
      expect(Math.min(...intervalos)).toBeGreaterThanOrEqual(20);
      expect(lista.every((t) => new Date(t).getTime() < em(ate).getTime())).toBe(true);
    }
  });
});
