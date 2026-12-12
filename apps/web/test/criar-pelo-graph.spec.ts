import { type ContentPlanItem, type ContentPlanItemMediaCreateResponse, type DmsGraphSituation, type MediaCreateOption, SIMBOLO_CORES } from '@liame/contracts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CartaoDmsGraph } from '@/components/contas/cartao-dms-graph';
import { CartaoSimboloDeIa } from '@/components/minha-marca/cartao-simbolo-de-ia';
import { CriarComIaDoItem } from '@/components/plano-conteudo/criar-com-ia-do-item';
import {
  CONTINUA_MARCADA,
  custoDaCriada,
  custoPeloGraph,
  erroDaCriacao,
  franquiaDoTipo,
  mesDaFranquia,
  motivoDaCriacao,
  motivoDaFranquia,
  motivoDoGraph,
  nomeDoModeloDeMidia,
  ondeFicaOSimbolo,
  precoPeloGraph,
  simboloAntesDeCriar,
  situacaoDaCriacao,
  valorDaVia,
  viaInicial,
  voltaDaFranquia,
} from '@/components/plano-conteudo/criar-com-ia-textos';
import { contrasteDaLetra } from '@/components/plano-conteudo/simbolo-de-ia';

// Criar pelo DMS Graph e o símbolo de IA na tela (A7, W15g; o P54, aprovado pelo dono em 11/12/2026 com o símbolo em forma
// de chip): a franquia como a outra opção de "Por onde criar" (D-A7-128), a chave que caiu sem passar calada ao Graph
// (D-A7-129), a franquia lida antes de oferecer (D-A7-131), as recusas da franquia com frase própria (D-A7-133), o vídeo sem
// som (D-A7-140) e o símbolo que a pessoa tira ou põe de volta (D-A7-137), com o que continua marcado.

const id = (n: number) => `0190d2b0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const NBSP = String.fromCharCode(160);
const sem = (s: string) => s.replaceAll(NBSP, ' ');
const nada = () => {};
function radio(h: string, via: string): string {
  const m = new RegExp(`data-p52-provedor="${via}"><input ([^>]*)/>`).exec(h);
  if (!m?.[1]) throw new Error(`sem o rádio de ${via}`);
  return m[1];
}

function item(extra: Partial<ContentPlanItem> = {}): ContentPlanItem {
  return {
    id: id(101),
    position: 1,
    day: '2026-12-24',
    time: '18:00',
    format: 'story',
    pillar: 'data',
    metric: 'alcance',
    photo_id: id(951),
    photo_to_produce: null,
    template: null,
    idea: 'A arte do Natal',
    cta: null,
    link_url: null,
    product_code: null,
    date_ref: 'natal',
    why: 'A data da semana',
    trial_reel: false,
    collaborators: null,
    status: 'proposto',
    checks: [],
    alternatives_status: null,
    alternatives: null,
    alternatives_error: null,
    ...extra,
  };
}

type Criacao = NonNullable<ContentPlanItem['ai_create']>;
const criacao = (extra: Partial<Criacao> = {}): Criacao => ({
  status: 'feita',
  reason: null,
  kind: 'imagem',
  provider: 'google',
  model: 'gemini-nano-banana-2.1',
  size: '1K',
  seconds: null,
  request: 'luzes de Natal quentes',
  media_id: id(777),
  cost_usd_micros: 11_000,
  explanation: 'Fundo vermelho com luzes, sem produto.',
  compliance: [],
  requests_used: 1,
  source: 'graph',
  mark: true,
  ...extra,
});

const semChave = (provider: 'google' | 'openai', extra: Partial<MediaCreateOption> = {}): MediaCreateOption => ({
  provider,
  model: provider === 'google' ? 'gemini-nano-banana-3' : 'gpt-image-2.6-sunburst',
  available: false,
  reason: 'sem_chave',
  estimates: [
    { size: '1K', seconds: null, usd_micros: 41_100, exact: false },
    { size: '2K', seconds: null, usd_micros: 57_900, exact: false },
  ],
  ...extra,
});
const videoSemChave = (extra: Partial<MediaCreateOption> = {}): MediaCreateOption => ({
  provider: 'google',
  model: 'gemini-omni-1.2-flash',
  available: false,
  reason: 'sem_chave',
  estimates: [4, 6, 8].map((s) => ({ size: null, seconds: s, usd_micros: s * 70_000, exact: false })),
  ...extra,
});

const graph = (extra: Partial<NonNullable<ContentPlanItemMediaCreateResponse['graph']>> = {}) => ({
  model: 'gemini-nano-banana-2.1',
  available: true,
  reason: null,
  can_release: true,
  ...extra,
});

const opcoes = (extra: Partial<ContentPlanItemMediaCreateResponse> = {}): ContentPlanItemMediaCreateResponse => ({
  state: 'pronto',
  reason: null,
  kind: 'imagem',
  options: [semChave('google'), semChave('openai')],
  requests_used: 0,
  requests_max: 3,
  preview: null,
  graph: graph(),
  mark_default: true,
  ...extra,
});

const situacao = (img: { used: number; total: number } | null, vid: { used: number; total: number } | null = { used: 12, total: 90 }): DmsGraphSituation => ({
  enabled: true,
  can_connect: true,
  can_edit: true,
  company_has_cnpj: true,
  link: { account_name: 'Brasa', connected_at: '2026-12-01T12:00:00.000Z', connected_by: 'Ana', permissions: ['imagens.editar', 'imagens.criar', 'videos.criar'], last_used_at: null },
  revoked_by_graph_at: null,
  quota: img,
  create: { offered: true, image: true, video: true, video_quota: vid, resets_on: '2027-01-01' },
});

describe('a franquia do DMS Graph em palavras', () => {
  it('o mês da franquia e o dia da volta saem do resets_on; sem ele, "neste mês" e "no mês que vem"', () => {
    expect(mesDaFranquia('2027-01-01')).toBe('em dezembro');
    expect(mesDaFranquia('2026-12-01')).toBe('em novembro');
    expect(mesDaFranquia(null)).toBe('neste mês');
    expect(voltaDaFranquia('2027-01-01')).toBe('1º de janeiro');
    expect(voltaDaFranquia('2027-03-15')).toBe('15 de março');
    expect(voltaDaFranquia(undefined)).toBe('no mês que vem');
  });

  it('a imagem conta na franquia de imagem (a mesma da edição); o vídeo, nos segundos', () => {
    const s = situacao({ used: 4, total: 30 });
    expect(franquiaDoTipo(s, 'imagem')).toEqual({ used: 4, total: 30 });
    expect(franquiaDoTipo(s, 'video')).toEqual({ used: 12, total: 90 });
    expect(franquiaDoTipo(null, 'imagem')).toBeNull();
    expect(custoPeloGraph('imagem', 6, { used: 4, total: 30 }, '2027-01-01')).toBe(
      '1 imagem da franquia. Restam 26 de 30 em dezembro: a edição da foto real conta na mesma franquia, e ela é dividida com o Regem.',
    );
    expect(custoPeloGraph('video', 8, { used: 12, total: 90 }, '2027-01-01')).toBe('8 segundos da franquia de vídeo. Restam 78 de 90 em dezembro. Sai sem som.');
    expect(custoPeloGraph('imagem', 6, null, null)).toContain('A franquia não foi lida agora');
    expect(precoPeloGraph('video', 6)).toBe('O vídeo: 6 segundos da franquia de vídeo do DMS Graph. Sem fatura à parte.');
  });

  it('as recusas da franquia têm frase própria, com o que fazer (D-A7-133); a que cabe e a não lida não dizem nada', () => {
    expect(motivoDaFranquia('sem_liberar', 'video', { used: 0, total: 0 }, '2027-01-01')).toBe('A franquia de vídeo do DMS Graph ainda não foi liberada para a empresa. Fale com a DMS.');
    expect(motivoDaFranquia('acabou', 'imagem', { used: 30, total: 30 }, '2027-01-01')).toBe('As imagens do DMS Graph acabaram em dezembro (30 de 30). Elas voltam em 1º de janeiro.');
    expect(motivoDaFranquia('nao_cabe', 'video', { used: 87, total: 90 }, '2027-01-01')).toBe('Restam 3 segundos de vídeo em dezembro, e o vídeo mais curto tem 4. Eles voltam em 1º de janeiro.');
    expect(motivoDaFranquia('cabe', 'imagem', { used: 1, total: 30 }, null)).toBeNull();
    expect(motivoDaFranquia('sem_leitura', 'imagem', null, null)).toBeNull();
  });

  it('o porquê da opção do Graph (a régua do servidor): em avaliação, sem conexão, sem a permissão (com quem libera) e desligado', () => {
    expect(motivoDoGraph({ reason: null, can_release: true }, 'imagem')).toBeNull();
    expect(motivoDoGraph({ reason: 'em_avaliacao', can_release: true }, 'video')).toContain('Em avaliação: o Liame ainda está testando o vídeo criado pelo DMS Graph.');
    expect(motivoDoGraph({ reason: 'sem_conexao', can_release: false }, 'imagem')).toBe('O DMS Graph não está conectado à empresa. Peça para o Dono ou o Administrador conectar.');
    expect(motivoDoGraph({ reason: 'sem_permissao', can_release: true }, 'imagem')).toBe(
      'A empresa ainda não liberou criar imagem e vídeo no DMS Graph. Você libera em Contas conectadas › DMS Graph.',
    );
    expect(motivoDoGraph({ reason: 'desligado', can_release: true }, 'imagem')).toBe('O DMS Graph não está ligado para esta empresa.');
  });

  it('a via marcada ao abrir: a chave que pode; a que caiu não marca nada; sem chave, o Graph que pode (D-A7-128 e D-A7-129)', () => {
    const pode: MediaCreateOption = { ...semChave('google'), available: true, reason: null };
    expect(viaInicial([pode, semChave('openai')], true)).toEqual({ source: 'chave', provider: 'google' });
    expect(viaInicial([semChave('google', { reason: 'chave_caiu' })], true)).toBeNull();
    expect(viaInicial([semChave('google'), semChave('openai')], true)).toEqual({ source: 'graph' });
    expect(viaInicial([semChave('google')], false)).toBeNull();
    expect(valorDaVia({ source: 'graph' })).toBe('graph');
    expect(valorDaVia({ source: 'chave', provider: 'openai' })).toBe('openai');
  });

  it('o modelo do Graph tem nome; o custo da criada pelo Graph é a franquia, sem fatura, e o Criativo pela IA do plano', () => {
    expect(nomeDoModeloDeMidia('gemini-nano-banana-2.1')).toBe('Nano Banana 2.1');
    expect(custoDaCriada(criacao())).toBe('Usou 1 imagem da franquia de imagem do DMS Graph, sem fatura à parte. O Criativo e o Compliance custaram US$ 0,011, estimado, pela IA do plano.');
    expect(custoDaCriada(criacao({ kind: 'video', size: null, seconds: 8 }))).toContain('Usou 8 segundos da franquia de vídeo do DMS Graph');
  });

  it('cada motivo que o caminho do Graph grava tem a frase (a lista fechada do servidor, mais o que o worker grava antes)', () => {
    const doGraph = [
      'graph_desligado', 'graph_sem_conexao', 'graph_sem_permissao', 'franquia_sem_liberar', 'franquia_acabou', 'franquia_nao_cabe', 'graph_recusou', 'graph_prazo',
      'graph_video_recusado', 'graph_chave', 'graph_em_uso', 'graph_ocupado', 'graph_fora',
    ];
    for (const m of doGraph) expect(motivoDaCriacao(m), m).not.toBe('por um motivo do sistema');
  });

  it('a situação: o Graph na fila diz quem cria; o vídeo esperando a vez não gastou nada; criando, dá para fechar a gaveta', () => {
    expect(situacaoDaCriacao(criacao({ status: 'na_fila', media_id: null })).frase).toContain('o DMS Graph cria a imagem');
    expect(situacaoDaCriacao(criacao({ status: 'na_fila', kind: 'video', media_id: null, reason: 'graph_em_uso' })).frase).toBe(
      'A empresa já tem um vídeo sendo criado no DMS Graph. O Graph cria um vídeo por vez em cada empresa: este começa quando aquele terminar. Nada foi gasto ainda.',
    );
    expect(situacaoDaCriacao(criacao({ status: 'fazendo', kind: 'video', media_id: null })).frase).toContain('Pode fechar esta gaveta: a criação continua.');
  });

  it('as recusas do Graph e do símbolo leem as opções de novo', () => {
    for (const code of ['graph-desligado', 'graph-sem-conexao', 'graph-sem-permissao', 'simbolo-indisponivel'])
      expect(erroDaCriacao({ status: 409, code, title: 'Recusado', detail: 'x' }).reler, code).toBe(true);
  });
});

describe('o símbolo de IA (o chip)', () => {
  it('o contraste da letra pelo desenho dele, nos dois fundos da medida, acima de 4,5:1', () => {
    expect(contrasteDaLetra([255, 255, 255])).toBe('8,03:1');
    expect(contrasteDaLetra([0, 0, 0])).toBe('19,93:1');
    expect(SIMBOLO_CORES.corpo.opacidade).toBe(0.72);
  });

  it('as frases: o padrão antes de criar, onde fica em cada formato e o que continua marcado sem ele', () => {
    expect(simboloAntesDeCriar(true)).toBe('Sai com o símbolo de IA no canto inferior direito (o padrão de Minha marca). Depois de criar, dá para tirar.');
    expect(simboloAntesDeCriar(false)).toBe('Sai sem o símbolo de IA (o padrão de Minha marca). Depois de criar, dá para pôr.');
    expect(ondeFicaOSimbolo(true)).toContain('a 4% da direita e da base (43 px em 1080)');
    expect(ondeFicaOSimbolo(false)).toContain('a 6% da direita e com a borda de baixo nos 35% da base (65 px e 672 px em 1080 × 1920)');
    expect(CONTINUA_MARCADA).toHaveLength(3);
  });
});

describe('a gaveta com o DMS Graph', () => {
  const props = {
    item: item(),
    planoId: id(70),
    podeDecidir: true,
    podeVerFotos: true,
    ehDono: true,
    pro: false,
    ocupado: null,
    algumIndo: false,
    erro: null,
    aoCriar: async () => true,
    aoEscolher: nada,
    aoSimbolo: nada,
    idBase: 'g1-criar',
  };
  const html = (extra: Partial<Parameters<typeof CriarComIaDoItem>[0]>) =>
    sem(renderToStaticMarkup(createElement(CriarComIaDoItem, { ...props, opcoesIniciais: opcoes(), graphInicial: situacao({ used: 4, total: 30 }), ...extra })));

  it('sem a chave, o Graph vem marcado, com o custo na franquia, a barra e a linha "Sem fatura à parte"', () => {
    const h = html({});
    expect(h).toContain('<legend>Por onde criar</legend>');
    const g = radio(h, 'graph');
    expect(g).toContain('value="graph"');
    expect(g).toContain('checked=""');
    expect(g).not.toContain('disabled');
    expect(radio(h, 'google')).toContain('disabled=""');
    expect(h).toContain('Pela franquia do DMS Graph · Nano Banana 2.1');
    expect(h).toContain('1 imagem da franquia. Restam 26 de 30 em dezembro');
    expect(h).toContain('aria-label="4 de 30 imagens usadas em dezembro"');
    expect(h).toContain('A imagem: 1 da franquia de imagem do DMS Graph. Sem fatura à parte.');
    expect(h).toContain('Pelo DMS Graph, 1K e 2K contam 1 imagem cada.');
    expect(h).toContain('Sai com o símbolo de IA no canto inferior direito (o padrão de Minha marca).');
    expect(h).toMatch(/data-p52-criar="imagem"[^>]*>.*Criar a imagem<\/button>/);
    expect(h).not.toMatch(/data-p52-criar="imagem" disabled/);
  });

  it('a chave que caiu: nada marcado, a faixa diz que nada passa sozinho ao Graph, e o botão pede a escolha (D-A7-129)', () => {
    const h = html({ opcoesIniciais: opcoes({ options: [semChave('google', { reason: 'chave_caiu' })] }) });
    expect(h).toContain('A criação pela chave parou, e nada passa sozinho para o DMS Graph.');
    expect(radio(h, 'graph')).not.toContain('checked');
    expect(h).toContain('id="g1-criar-porque">Escolha por onde criar.</p>');
    expect(h).toMatch(/data-p52-criar="imagem" disabled="" aria-describedby="g1-criar-porque"/);
  });

  it('a franquia que acabou: o Graph desligado com a data da volta; nenhuma forma cria, com o motivo de cada uma', () => {
    const h = html({ graphInicial: situacao({ used: 30, total: 30 }) });
    expect(radio(h, 'graph')).toContain('disabled=""');
    expect(h).toContain('As imagens do DMS Graph acabaram em dezembro (30 de 30). Elas voltam em 1º de janeiro.');
    expect(h).toContain('Nenhuma das formas pode criar. O motivo de cada uma está abaixo, com o que resolve.');
    expect(h).toMatch(/data-p52-criar="imagem" disabled="" aria-describedby="g1-criar-porque"/);
  });

  it('sem a permissão de criar no Graph: o porquê com quem libera, e nada marcado', () => {
    const h = html({ opcoesIniciais: opcoes({ graph: graph({ available: false, reason: 'sem_permissao', can_release: false }) }) });
    expect(h).toContain('A empresa ainda não liberou criar imagem e vídeo no DMS Graph. Peça para o Dono ou o Administrador liberar.');
    expect(radio(h, 'graph')).toContain('disabled=""');
  });

  it('o vídeo pelo Graph: as durações que não cabem ficam desligadas com "restam N", e a duração desce para a que cabe; sai sem som', () => {
    const h = html({
      item: item({ format: 'reels' }),
      opcoesIniciais: opcoes({ kind: 'video', options: [videoSemChave()], graph: graph({ model: 'gemini-omni-1.2-flash' }) }),
      graphInicial: situacao({ used: 4, total: 30 }, { used: 85, total: 90 }),
    });
    expect(h).toMatch(/<option value="4"( selected="")?>4 segundos<\/option>/);
    expect(h).toContain('<option value="6" disabled="">6 segundos (restam 5)</option>');
    expect(h).toContain('Restam 5 segundos neste mês: as durações maiores ficam desligadas.');
    expect(h).toContain('O vídeo: 4 segundos da franquia de vídeo do DMS Graph. Sem fatura à parte.');
    expect(h).toContain('Sai sem som');
    expect(h).toContain('Pela franquia do DMS Graph · Gemini Omni 1.2 Flash');
  });

  it('a franquia não lida: o Graph segue oferecido (a recusa na hora decide), sem a barra', () => {
    const h = html({ graphInicial: null });
    expect(radio(h, 'graph')).toContain('checked=""');
    expect(h).toContain('A franquia não foi lida agora: o Graph confere na hora de criar, e a recusa não gasta.');
    expect(h).not.toContain('imagens usadas');
  });

  it('a pronta pelo Graph com o símbolo: o selo, "Com o símbolo de IA", "Tirar o símbolo de IA" e o custo na franquia', () => {
    const h = html({
      item: item({ ai_create: criacao() }),
      opcoesIniciais: opcoes({ requests_used: 1, preview: { media_id: id(777), kind: 'imagem', url: 'https://armazem.exemplo/criada-ia.jpg?a=x', mark: true, source: 'graph' } }),
    });
    expect(h).toContain('alt="A imagem criada com IA, com o símbolo de IA no canto inferior direito"');
    expect(h).toContain('data-p54-simbolo-situacao="com"');
    expect(h).toContain('Com o símbolo de IA');
    expect(h).toMatch(/data-p54-simbolo="tirar"[^>]*>.*Tirar o símbolo de IA<\/button>/);
    expect(h).toContain('Usou 1 imagem da franquia de imagem do DMS Graph, sem fatura à parte.');
    expect(h).not.toContain('Mesmo sem o símbolo, continua marcado');
  });

  it('a pronta sem o símbolo: "Pôr o símbolo de volta" e o que continua marcado; no Pro, o símbolo de perto com o contraste', () => {
    const h = html({
      pro: true,
      item: item({ ai_create: criacao({ mark: false }) }),
      opcoesIniciais: opcoes({ requests_used: 1, preview: { media_id: id(777), kind: 'imagem', url: 'https://armazem.exemplo/criada.jpg?a=x', mark: false, source: 'graph' } }),
    });
    expect(h).toContain('Sem o símbolo de IA');
    expect(h).toMatch(/data-p54-simbolo="por"[^>]*>.*Pôr o símbolo de volta<\/button>/);
    expect(h).toContain('Mesmo sem o símbolo, continua marcado:');
    expect(h).toContain('a marca invisível SynthID do Google');
    expect(h).toContain('O símbolo de perto');
    expect(h).toContain('alt="O símbolo de IA sobre o branco: contraste de 8,03:1"');
    expect(h).toContain('No pacote do TikTok vai o original, sem o símbolo');
  });

  it('quem não opera as campanhas vê a situação do símbolo, sem o botão', () => {
    const h = html({
      podeDecidir: false,
      item: item({ ai_create: criacao() }),
      opcoesIniciais: opcoes({ requests_used: 1, preview: { media_id: id(777), kind: 'imagem', url: 'https://x/y-ia.jpg', mark: true, source: 'graph' } }),
    });
    expect(h).toContain('Com o símbolo de IA');
    expect(h).not.toContain('data-p54-simbolo="tirar"');
    expect(h).toContain('Quem tira ou põe o símbolo é quem opera as campanhas');
  });

  it('o vídeo pronto pelo Graph diz "Sai sem som"', () => {
    const h = html({
      item: item({ format: 'reels', ai_create: criacao({ kind: 'video', size: null, seconds: 6, model: 'gemini-omni-1.2-flash' }) }),
      opcoesIniciais: opcoes({ kind: 'video', options: [videoSemChave()], preview: { media_id: id(777), kind: 'video', url: 'https://x/y-ia.mp4', mark: true, source: 'graph' } }),
    });
    expect(h).toContain('aria-label="O vídeo criado com IA, com o símbolo de IA no canto inferior direito"');
    expect(h).toContain('Sai sem som');
  });

  it('sem o Graph (a W15d): a gaveta fica como era — a primeira chave marcada, com a faixa do porquê', () => {
    const h = html({ opcoesIniciais: opcoes({ graph: null, options: [semChave('google'), semChave('openai')] }) });
    expect(h).not.toContain('data-p52-provedor="graph"');
    expect(radio(h, 'google')).toContain('checked=""');
    expect(h).toContain('<b>Não dá para criar agora</b>');
  });
});

describe('Contas conectadas e Minha marca com a W15g', () => {
  const graph = (s: DmsGraphSituation) => sem(renderToStaticMarkup(createElement(CartaoDmsGraph, { inicial: s })));

  it('o DMS Graph conectado com as duas liberadas: os recursos, as duas franquias e nada de "Liberar"', () => {
    const h = graph(situacao({ used: 4, total: 30 }, { used: 12, total: 90 }));
    expect(h.match(/data-p54-recurso="liberado"/g)).toHaveLength(2);
    expect(h).toContain('<span>Imagens em dezembro</span><b>4 de 30</b>');
    expect(h).toContain('A edição da foto real e a imagem criada contam juntas.');
    expect(h).toContain('<span>Segundos de vídeo em dezembro</span><b>12 de 90</b>');
    expect(h).not.toContain('data-p54-liberar');
  });

  it('sem a permissão de criar: "Não liberado" e o botão para quem conecta contas; sem ele, quem libera', () => {
    const s = situacao({ used: 4, total: 30 });
    const semCriar: DmsGraphSituation = { ...s, create: { offered: true, image: false, video: false, video_quota: null, resets_on: '2027-01-01' } };
    const h = graph(semCriar);
    expect(h.match(/data-p54-recurso="nao"/g)).toHaveLength(2);
    expect(h).toMatch(/data-p54-liberar="true"[^>]*>.*Liberar criar imagem e vídeo<\/button>/);
    expect(graph({ ...semCriar, can_connect: false })).toContain('Só quem conecta contas libera a criação no DMS Graph.');
    // A franquia de vídeo zerada: o 0 e quem libera.
    const zero = graph({ ...s, create: { offered: true, image: true, video: true, video_quota: { used: 0, total: 0 }, resets_on: '2027-01-01' } });
    expect(zero).toContain('A franquia de vídeo ainda não foi liberada para a empresa. Fale com a DMS.');
  });

  it('sem a criação com IA na empresa, o cartão do Graph fica como antes (sem os recursos de criar)', () => {
    const h = graph({ ...situacao({ used: 4, total: 30 }), create: { offered: false, image: true, video: true, video_quota: null, resets_on: null } });
    expect(h).not.toContain('data-p54-recurso');
    expect(h).toContain('<span>Edições de foto neste mês</span><b>4 de 30</b>');
  });

  it('Minha marca: o ajuste do símbolo com a amostra; desligado para quem não edita; nada sem a criação com IA', () => {
    const marca = (inicial: { enabled: boolean; can_edit: boolean; offered: boolean }) =>
      sem(renderToStaticMarkup(createElement(CartaoSimboloDeIa, { brandId: id(50), aoAvisar: nada, inicial: { brand_id: id(50), ...inicial } })));
    const h = marca({ enabled: true, can_edit: true, offered: true });
    expect(h).toContain('Pôr o símbolo de IA na mídia criada do zero');
    // O React põe o `checked` no fim das propriedades do input.
    expect(h).toMatch(/<input type="checkbox" id="[^"]+"[^>]*checked=""/);
    expect(h).toContain('contraste de 8,03:1');
    expect(h).toContain('No pacote do TikTok vai sempre o original');
    const leitor = marca({ enabled: false, can_edit: false, offered: true });
    expect(leitor).toMatch(/<input type="checkbox" id="[^"]+" disabled=""/);
    expect(leitor).toContain('Quem muda é quem edita a marca');
    expect(marca({ enabled: true, can_edit: true, offered: false })).toBe('');
  });
});
