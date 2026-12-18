import { describe, expect, it } from 'vitest';
import { tokenDaPagina } from '../src/connectors/meta/publicacao.js';
import {
  horaDosNumeros,
  horaDosNumerosOuDaConferencia,
  METRICAS_DA_PAGINA,
  METRICAS_DO_INSTAGRAM,
  METRICAS_DO_STORY,
  marcaDePoucasPessoas,
  metricasDoInstagram,
  numerosDaPagina,
  numerosDoInstagram,
  numerosParaGuardar,
  poucasPessoasNaUltimaConferencia,
  proximaLeitura,
  temNumeros,
} from '../src/posts/numeros-do-post.js';

// A6 · Z7, parte c, sem banco: a leitura das respostas da Meta (as páginas oficiais conferidas em 29/10/2026: a lista
// `data`, cada métrica com `name` e `values[0].value`, o dado que falta como lista vazia) e a próxima leitura.

const metrica = (name: string, value: unknown) => ({ name, period: 'lifetime', values: [{ value }], title: name, description: name, id: `1/insights/${name}/lifetime` });
const DIA = 86_400_000;

describe('os números de cada post (A6 · Z7, parte c)', () => {
  it('o Instagram: as métricas do post do feed; o que falta fica nulo; a resposta vazia é "ainda sem dado"', () => {
    expect(METRICAS_DO_INSTAGRAM.join(',')).toBe('views,reach,likes,comments,saved,shares');
    expect(numerosDoInstagram({ data: [metrica('views', 1520), metrica('reach', 980), metrica('likes', 87), metrica('comments', 12), metrica('saved', 9), metrica('shares', 4)] })).toEqual({
      views: 1520, reach: 980, likes: 87, comments: 12, shares: 4, saves: 9, clicks: null, reactions: null,
    });
    // O valor pelo `total_value` também vale; o que não é número inteiro e positivo não passa.
    expect(numerosDoInstagram({ data: [{ name: 'views', total_value: { value: 10 } }, metrica('reach', -1), metrica('likes', 'muito')] })).toMatchObject({ views: 10, reach: null, likes: null });
    expect(numerosDoInstagram({ data: [] })).toBeNull();
    expect(numerosDoInstagram({})).toBeNull();
    expect(numerosDoInstagram(null)).toBeNull();
  });

  it('o Story pede só as métricas que ele tem (PC8, parte 2; ERR-257): sem as curtidas, os comentários e os salvos', () => {
    expect(METRICAS_DO_STORY.join(',')).toBe('views,reach,shares');
    expect(metricasDoInstagram('story').join(',')).toBe('views,reach,shares');
    expect(metricasDoInstagram('post').join(',')).toBe('views,reach,likes,comments,saved,shares');
    expect(metricasDoInstagram(null).join(',')).toBe('views,reach,likes,comments,saved,shares');
    // Nenhuma métrica do Story é das que a referência dá só ao feed e ao Reels.
    expect(METRICAS_DO_STORY.filter((m) => ['likes', 'comments', 'saved'].includes(m))).toEqual([]);
  });

  it('os números guardados levam a hora em que vieram; o canal lido antes disso não tem a hora (ERR-256)', () => {
    const quando = new Date('2026-12-02T21:05:00Z');
    const n = numerosDoInstagram({ data: [metrica('reach', 800)] })!;
    const guardados = numerosParaGuardar(n, quando);
    expect(guardados).toMatchObject({ reach: 800, lidos_em: '2026-12-02T21:05:00.000Z' });
    expect(horaDosNumeros(guardados)?.toISOString()).toBe('2026-12-02T21:05:00.000Z');
    expect(horaDosNumeros({ reach: 800 })).toBeNull();
    expect(horaDosNumeros({ reach: 800, lidos_em: 'ontem' })).toBeNull();
    expect(horaDosNumeros({ reach: 800, lidos_em: 20 })).toBeNull();
    expect(horaDosNumeros(null)).toBeNull();
  });

  it('a marca do Story visto por poucas pessoas (PC8, arremate; ERR-260): vale enquanto for a última conferência e não é número', () => {
    const conferiu = new Date('2026-12-03T23:01:00Z');
    const marca = marcaDePoucasPessoas(conferiu);
    expect(marca).toEqual({ poucas_pessoas_em: '2026-12-03T23:01:00.000Z' });
    // A última conferência foi a de poucas pessoas (a mesma hora); a conferência que veio depois tira a razão da marca.
    expect(poucasPessoasNaUltimaConferencia(marca, conferiu)).toBe(true);
    expect(poucasPessoasNaUltimaConferencia(marca, conferiu.toISOString())).toBe(true);
    expect(poucasPessoasNaUltimaConferencia(marca, new Date(conferiu.getTime() + DIA))).toBe(false);
    expect(poucasPessoasNaUltimaConferencia({ reach: 300, lidos_em: conferiu.toISOString() }, conferiu)).toBe(false);
    expect(poucasPessoasNaUltimaConferencia({ poucas_pessoas_em: 'ontem' }, conferiu)).toBe(false);
    expect(poucasPessoasNaUltimaConferencia(marca, null)).toBe(false);
    expect(poucasPessoasNaUltimaConferencia(null, conferiu)).toBe(false);
    // Só a marca não é número: sem hora dos números, nem a da conferência (a regra do canal antigo vale só com número).
    expect(temNumeros(marca)).toBe(false);
    expect(temNumeros({ ...marca, reach: 0 })).toBe(true);
    expect(temNumeros(null)).toBe(false);
    expect(horaDosNumerosOuDaConferencia(marca, conferiu)).toBeNull();
    expect(horaDosNumerosOuDaConferencia({ reach: 800 }, conferiu)?.toISOString()).toBe(conferiu.toISOString());
    expect(horaDosNumerosOuDaConferencia({ reach: 800, lidos_em: '2026-12-02T21:05:00.000Z' }, conferiu)?.toISOString()).toBe('2026-12-02T21:05:00.000Z');
    expect(horaDosNumerosOuDaConferencia({ reach: 800 }, null)).toBeNull();
  });

  it('a Página: as vezes vistas, as pessoas, os cliques e as reações somadas por tipo', () => {
    expect(METRICAS_DA_PAGINA.join(',')).toBe('post_media_view,post_total_media_view_unique,post_clicks,post_reactions_by_type_total');
    expect(numerosDaPagina({ data: [metrica('post_media_view', 640), metrica('post_total_media_view_unique', 410), metrica('post_clicks', 35), metrica('post_reactions_by_type_total', { like: 20, love: 5, wow: 1 })] })).toEqual({
      views: 640, reach: 410, likes: null, comments: null, shares: null, saves: null, clicks: 35, reactions: 26,
    });
    expect(numerosDaPagina({ data: [metrica('post_reactions_by_type_total', {})] })).toBeNull();
    expect(numerosDaPagina({ data: [], paging: {} })).toBeNull();
  });

  it('a próxima leitura: em 24 horas, até 30 dias depois de sair; depois, nenhuma', () => {
    const saiu = new Date('2026-10-01T22:00:00Z');
    expect(proximaLeitura(saiu, new Date(saiu.getTime() + 3_600_000))?.toISOString()).toBe(new Date(saiu.getTime() + 3_600_000 + DIA).toISOString());
    // Perto do fim, a última leitura é no fim; depois do fim, nenhuma.
    expect(proximaLeitura(saiu, new Date(saiu.getTime() + 29.5 * DIA))?.toISOString()).toBe(new Date(saiu.getTime() + 30 * DIA).toISOString());
    expect(proximaLeitura(saiu, new Date(saiu.getTime() + 30 * DIA))).toBeNull();
    // O post de sempre segue a fila; o Story não tem a próxima (ele some em 24 horas; quem pede a leitura dele é a medida
    // do plano, ERR-321).
    expect(proximaLeitura(saiu, new Date(saiu.getTime() + 3_600_000), 'post')?.toISOString()).toBe(new Date(saiu.getTime() + 3_600_000 + DIA).toISOString());
    expect(proximaLeitura(saiu, new Date(saiu.getTime() + 3_600_000), 'story')).toBeNull();
  });

  it('o token da Página diz se quem autorizou pode analisar (ANALYZE), para ler os números', () => {
    const contas = { data: [{ id: '111111111111111', access_token: 'token-a', tasks: ['ANALYZE'] }, { id: '222222222222222', access_token: 'token-b', tasks: ['CREATE_CONTENT'] }] };
    expect(tokenDaPagina(contas, '111111111111111')).toEqual({ token: 'token-a', podePublicar: false, podeAnalisar: true, podeModerar: false, podeMandarMensagem: false });
    expect(tokenDaPagina(contas, '222222222222222')).toEqual({ token: 'token-b', podePublicar: true, podeAnalisar: false, podeModerar: false, podeMandarMensagem: false });
  });
});
