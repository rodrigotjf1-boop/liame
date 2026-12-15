import type { ContentPlanItem, ContentPlanItemMediaCreateResponse, MediaCreateOption } from '@liame/contracts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CartoesDoCarrossel } from '@/components/plano-conteudo/cartoes-do-carrossel';
import { CriarComIaDoItem } from '@/components/plano-conteudo/criar-com-ia-do-item';
import { FotoDoCelularDoItem } from '@/components/plano-conteudo/foto-do-celular-do-item';
import { avisoDaVolta, erroDaVolta, fraseDoProdutoQueEspera, PRAZO_VENCIDO, prazoDaFoto, prazoPassou, VOLTA_FORA_DO_FORMATO } from '@/components/plano-conteudo/foto-do-celular-textos';
import {
  andamentoDaCriacaoDoPlano,
  avisoDaCriacao,
  avisoDaEscolhaCriada,
  conferirPedidoDaCriacaoNaTela,
  CONTINUAR_A_CRIACAO,
  CRIACAO_EM_CURSO,
  custoDaCriada,
  DICA_DOS_CARTOES,
  erroDaCriacao,
  erroDoContinuar,
  faixaDoTeto,
  linhaDaEstimativa,
  motivoDaCriacao,
  motivoDaOpcao,
  opcaoInicial,
  porqueForaDaCriacao,
  precoDaEscolha,
  problemasDaCriada,
  situacaoDaCriacao,
  usdEstimado,
} from '@/components/plano-conteudo/criar-com-ia-textos';
import type { Problema } from '@/lib/api';

// Criar do zero com IA na tela (A7, W15d; o P52): o preço antes de criar (Termos 10.2), o porquê de cada opção desligada
// ("Em avaliação" até os evals passarem, sem a chave, a chave que caiu, o teto), o pedido pela mesma régua do servidor, a
// situação de cada etapa (a fila, a criação, a conferência, a pronta, a barrada, a que falhou), a mídia criada com o selo e
// "Usar esta imagem", e as recusas do servidor (no campo ou na parte).

const id = (n: number) => `0190d2b0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const NBSP = String.fromCharCode(160);
const sem = (s: string) => s.replaceAll(NBSP, ' ');
const nada = () => {};
/** A etiqueta <input> do rádio de um provedor, para conferir os atributos sem depender da ordem. */
function radio(h: string, provedor: string): string {
  const m = new RegExp(`data-p52-provedor="${provedor}"><input ([^>]*)/>`).exec(h);
  if (!m?.[1]) throw new Error(`sem o rádio de ${provedor}`);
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
  model: 'gemini-nano-banana-3',
  size: '1K',
  seconds: null,
  request: 'luzes de Natal quentes',
  media_id: id(777),
  cost_usd_micros: 52_000,
  explanation: 'Fundo vermelho com luzes, sem produto.',
  compliance: [],
  requests_used: 1,
  ...extra,
});

const google = (extra: Partial<MediaCreateOption> = {}): MediaCreateOption => ({
  provider: 'google',
  model: 'gemini-nano-banana-3',
  available: true,
  reason: null,
  estimates: [
    { size: '1K', seconds: null, usd_micros: 41_100, exact: false },
    { size: '2K', seconds: null, usd_micros: 57_900, exact: false },
  ],
  ...extra,
});
const openai = (extra: Partial<MediaCreateOption> = {}): MediaCreateOption => ({
  provider: 'openai',
  model: 'gpt-image-2.6-sunburst',
  available: false,
  reason: 'em_avaliacao',
  estimates: [
    { size: '1K', seconds: null, usd_micros: 300_000, exact: false },
    { size: '2K', seconds: null, usd_micros: 300_000, exact: false },
  ],
  ...extra,
});
const video = (extra: Partial<MediaCreateOption> = {}): MediaCreateOption => ({
  provider: 'google',
  model: 'gemini-omni-1.2-flash',
  available: true,
  reason: null,
  estimates: [4, 6, 8].map((s) => ({ size: null, seconds: s, usd_micros: s * 70_000 + 20_000, exact: false })),
  ...extra,
});

const opcoes = (extra: Partial<ContentPlanItemMediaCreateResponse> = {}): ContentPlanItemMediaCreateResponse => ({
  state: 'pronto',
  reason: null,
  kind: 'imagem',
  options: [google(), openai()],
  requests_used: 0,
  requests_max: 3,
  preview: null,
  ...extra,
});

const problema = (extra: Partial<Problema>): Problema => ({ status: 409, code: 'x', title: 'Recusado', ...extra });

describe('o preço antes de criar (Termos 10.2)', () => {
  it('em dólar com três casas abaixo de US$ 1 e duas acima, sempre para cima', () => {
    expect(usdEstimado(33_600)).toBe('US$ 0,034');
    expect(usdEstimado(560_000)).toBe('US$ 0,560');
    expect(usdEstimado(1)).toBe('US$ 0,001');
    expect(usdEstimado(0)).toBe('US$ 0,000');
    expect(usdEstimado(1_234_567)).toBe('US$ 1,24');
  });

  it('o Google com a estimativa ("perto de") e a fatura dele; a OpenAI pelo teto, porque a página não dá o preço por imagem', () => {
    expect(precoDaEscolha(google().estimates[0]!, 'google')).toBe('perto de US$ 0,042 por imagem, pela sua chave no Google, estimado. A fatura é do Google; não conta na franquia do plano');
    expect(precoDaEscolha({ size: '1K', seconds: null, usd_micros: 134_000, exact: true }, 'google')).toMatch(/^US\$ 0,134 por imagem/);
    expect(precoDaEscolha(openai().estimates[0]!, 'openai')).toBe('até US$ 0,300 por imagem, pela sua chave na OpenAI (a página da OpenAI não dá o preço por imagem; a fatura diz o real)');
    expect(precoDaEscolha(video().estimates[2]!, 'google')).toBe('perto de US$ 0,580, pela sua chave no Google, estimado. A fatura é do Google; não conta na franquia do plano');
  });

  it('o custo da mídia criada: o gerador pela chave da empresa e o Criativo com o Compliance pela IA do plano', () => {
    expect(custoDaCriada({ cost_usd_micros: 52_000, provider: 'google' })).toBe(
      'Custou US$ 0,052, estimado: o gerador pela sua chave no Google (a fatura é do Google) e o Criativo com o Compliance pela IA do plano.',
    );
  });
});

describe('as opções: por que não dá para criar agora', () => {
  it('"Em avaliação" até os evals passarem, mesmo com a chave; sem a chave, a chave que caiu e o teto, com quem resolve', () => {
    expect(motivoDaOpcao({ provider: 'google', reason: 'em_avaliacao' }, 'video', true)).toBe(
      'Em avaliação: o Liame ainda está testando o vídeo criado do zero no Google. Até passar nos testes de qualidade, fica desligado, mesmo com a chave.',
    );
    expect(motivoDaOpcao({ provider: 'openai', reason: 'sem_chave' }, 'imagem', true)).toBe('A empresa não tem a chave de IA na OpenAI. Você resolve em Contas conectadas.');
    expect(motivoDaOpcao({ provider: 'openai', reason: 'sem_chave' }, 'imagem', false)).toBe('A empresa não tem a chave de IA na OpenAI. Quem cuida da chave de IA é o Dono.');
    expect(motivoDaOpcao({ provider: 'google', reason: 'chave_caiu' }, 'imagem', true)).toMatch(/^A chave de IA da empresa no Google caiu \(recusada ou sem crédito\)\./);
    expect(motivoDaOpcao({ provider: 'google', reason: 'teto' }, 'imagem', false)).toMatch(/chegou ao teto do mês que o Dono definiu/);
    expect(motivoDaOpcao({ provider: 'google', reason: null }, 'imagem', true)).toBeNull();
  });

  it('a opção marcada ao abrir: a primeira que pode criar; sem nenhuma, a primeira', () => {
    expect(opcaoInicial([openai(), google()])?.provider).toBe('google');
    expect(opcaoInicial([google({ available: false, reason: 'sem_chave' }), openai()])?.provider).toBe('google');
    expect(opcaoInicial([])).toBeNull();
  });

  it('o item fora: só o item com produto diz por quê (L1)', () => {
    expect(porqueForaDaCriacao('com_produto')).toMatch(/vem sempre da foto real da loja/);
    expect(porqueForaDaCriacao('pilar_do_produto')).toMatch(/vem sempre da foto real da loja/);
    expect(porqueForaDaCriacao('formato')).toBeNull();
  });
});

describe('o pedido para a IA (a mesma régua do servidor)', () => {
  it('vazio vale; comida, texto e pessoa não; acima de 200 letras, a recusa do servidor', () => {
    expect(conferirPedidoDaCriacaoNaTela('   ')).toBeNull();
    expect(conferirPedidoDaCriacaoNaTela('luzes quentes, fundo de madeira')).toBeNull();
    expect(conferirPedidoDaCriacaoNaTela('um hambúrguer na mesa')).toMatch(/^A IA não cria comida, bebida nem produto/);
    expect(conferirPedidoDaCriacaoNaTela('escreva Feliz Natal')).toMatch(/^A mídia criada não leva texto/);
    expect(conferirPedidoDaCriacaoNaTela('uma família na mesa de madeira')).toBe('A IA não cria pessoas, mãos nem rostos.');
    expect(conferirPedidoDaCriacaoNaTela('a'.repeat(201))).toBe('O pedido tem até 200 letras: encurte e mande de novo.');
  });
});

describe('a situação da criação', () => {
  it('o andamento da criação pelo plano (PC20): só os itens que o plano pôs, só enquanto algum ainda cria', () => {
    const doPlano = (status: string, extra: Partial<ContentPlanItem> = {}) => item({ ai_create: criacao({ status, by: 'plano' }), ...extra });
    expect(andamentoDaCriacaoDoPlano([doPlano('na_fila'), doPlano('usada'), doPlano('feita'), doPlano('falhou')])).toBe(
      'Criando as peças: 2 de 4. Cada uma aparece no item quando fica pronta; a que não der fica esperando o material.',
    );
    // O item tirado não conta; o pedido na gaveta (sem o "por") também não.
    expect(andamentoDaCriacaoDoPlano([doPlano('fazendo'), doPlano('na_fila', { status: 'tirado' }), item({ ai_create: criacao({ status: 'na_fila' }) })])).toBe(
      'Criando as peças: 0 de 1. Cada uma aparece no item quando fica pronta; a que não der fica esperando o material.',
    );
    expect(andamentoDaCriacaoDoPlano([doPlano('usada'), doPlano('barrada')])).toBeNull();
    expect(andamentoDaCriacaoDoPlano([item({ ai_create: criacao({ status: 'fazendo' }) })])).toBeNull();
    expect(andamentoDaCriacaoDoPlano([])).toBeNull();
  });

  it('o teto do custo (D-PC-79): a estimativa ao lado do custo, a faixa só no teto com peça esperando, o botão e as recusas', () => {
    const teto = { estimate_usd_micros: 333_000, cap_usd_micros: 400_000, reached: true };
    const doPlano = (status: string, extra: Partial<ContentPlanItem> = {}) => item({ ai_create: criacao({ status, by: 'plano' }), ...extra });
    expect(linhaDaEstimativa({ cost_cap: teto })).toBe('estimativa de US$ 0,333; a IA para em US$ 0,400 e pergunta antes de continuar');
    expect(linhaDaEstimativa({})).toBeNull();
    // Duas esperando: a criação do plano na fila e o ajuste na fila; a pedida na gaveta e o item tirado não contam.
    const itens = [
      doPlano('na_fila'),
      doPlano('feita'),
      doPlano('na_fila', { status: 'tirado' }),
      item({ ai_create: criacao({ status: 'na_fila' }) }),
      item({ ai_create: null, ai_work: { status: 'na_fila', reason: null, explanation: null, steps: [], compliance: [], request: null, candidate_id: null, requests_used: 0 } as unknown as ContentPlanItem['ai_work'] }),
    ];
    expect(faixaDoTeto({ cost_cap: teto, ai_cost_usd: 0.4 }, itens)).toEqual({
      titulo: 'A criação parou em 120% da estimativa',
      texto:
        'Gastou US$ 0,400; a estimativa era US$ 0,333, e o teto, US$ 0,400. Antes de gastar mais, o Liame pergunta. As 2 peças da IA que faltam esperam no plano; o resto já pode ser decidido, e o post segue com a original ou com o pedido de material até a peça ficar pronta. Nada foi publicado.',
    });
    expect(faixaDoTeto({ cost_cap: teto, ai_cost_usd: 0.4 }, [doPlano('na_fila')])!.texto).toContain('A peça da IA que falta espera no plano');
    // Abaixo do teto, sem teto ou sem nada esperando: nada.
    expect(faixaDoTeto({ cost_cap: { ...teto, reached: false }, ai_cost_usd: 0.3 }, itens)).toBeNull();
    expect(faixaDoTeto({ ai_cost_usd: 0.4 }, itens)).toBeNull();
    expect(faixaDoTeto({ cost_cap: teto, ai_cost_usd: 0.4 }, [doPlano('feita')])).toBeNull();
    expect(CONTINUAR_A_CRIACAO).toBe('Continuar, até mais US$ 0,30');
    const recusa = (code: string, status = 409): Problema => ({ status, code, title: 'Recusa', detail: `O detalhe de ${code}.` });
    expect(erroDoContinuar(recusa('teto-mudou'))).toEqual({ texto: 'O detalhe de teto-mudou.', reler: true });
    expect(erroDoContinuar(recusa('nao-parou'))).toEqual({ texto: 'O detalhe de nao-parou.', reler: true });
    expect(erroDoContinuar(recusa('erro-interno', 500))).toEqual({ texto: 'O detalhe de erro-interno.', reler: false });
  });

  it('as etapas em curso são as do servidor e leem o plano de novo', () => {
    expect(CRIACAO_EM_CURSO).toEqual(['na_fila', 'fazendo', 'quadros', 'tirando', 'conferir', 'conferindo']);
    for (const status of CRIACAO_EM_CURSO) expect(situacaoDaCriacao(criacao({ status, media_id: null })).emCurso).toBe(true);
    for (const status of ['feita', 'usada', 'deixada', 'barrada', 'falhou']) expect(situacaoDaCriacao(criacao({ status })).emCurso).toBe(false);
  });

  it('na fila com a tentativa de antes; criando o vídeo; o Compliance nos quadros', () => {
    expect(situacaoDaCriacao(criacao({ status: 'na_fila', reason: 'gerador_fora_do_ar' })).frase).toBe(
      'O Criativo escreve o pedido, o Google cria a imagem e o Compliance confere antes de chegar aqui. Da última vez, o provedor não respondeu; a IA tenta de novo em alguns minutos.',
    );
    expect(situacaoDaCriacao(criacao({ status: 'fazendo', kind: 'video' }))).toMatchObject({ rotulo: 'Criando o vídeo', frase: 'Leva até alguns minutos; o resultado aparece aqui.' });
    expect(situacaoDaCriacao(criacao({ status: 'tirando', kind: 'video' })).frase).toMatch(/confere os quadros do vídeo antes de ele chegar a você/);
  });

  it('barrada com o que o Compliance achou; falhou com o motivo; usada e deixada', () => {
    expect(situacaoDaCriacao(criacao({ status: 'barrada', compliance: ['comida_ou_bebida', 'texto_na_arte'] })).frase).toBe(
      'O Compliance da mídia criada barrou a imagem: apareceu comida, bebida ou produto e apareceu texto ou preço. Nada entrou no item.',
    );
    expect(problemasDaCriada([])).toBe('um problema na mídia');
    expect(situacaoDaCriacao(criacao({ status: 'falhou', reason: 'criativo_recusou' })).frase).toBe(
      'A imagem não foi criada: o Criativo viu que o pedido não cabe nas regras da mídia criada. O item segue como estava.',
    );
    expect(situacaoDaCriacao(criacao({ status: 'usada' })).frase).toBe('A imagem criada entrou no item e sai marcada como IA no Instagram.');
    // ERR-330 (F5): a frase de "No item" só vale enquanto o item tem a mídia criada; outra mídia no lugar (o "Editar", o
    // "Usar o original") muda a frase. A "deixada" não promete "a mídia de antes": a volta ao produto também a grava.
    expect(situacaoDaCriacao(criacao({ status: 'usada' }), id(777))).toMatchObject({ rotulo: 'No item', frase: 'A imagem criada entrou no item e sai marcada como IA no Instagram.' });
    expect(situacaoDaCriacao(criacao({ status: 'usada' }), id(778))).toMatchObject({
      rotulo: 'Fora do item',
      frase: 'A imagem criada saiu do item: outra mídia entrou no lugar dela. Ela fica guardada fora de Fotos, e o post sai com a mídia que está no item.',
    });
    expect(situacaoDaCriacao(criacao({ status: 'usada', kind: 'video' }), null).frase).toBe(
      'O vídeo criado saiu do item: outra mídia entrou no lugar dele. Ele fica guardado fora de Fotos, e o post sai com a mídia que está no item.',
    );
    expect(situacaoDaCriacao(criacao({ status: 'deixada', kind: 'video' })).frase).toBe('O item segue com a mídia que está nele, e a criação do vídeo ficou de fora.');
    expect(situacaoDaCriacao(criacao({ status: 'deixada', media_id: null })).frase).toBe('O item segue com a mídia que está nele, e a criação da imagem ficou de fora.');
  });

  it('cada motivo que o servidor grava tem a frase (nenhum cai no genérico)', () => {
    const doServidor = [
      'item_fora', 'plano_fora', 'com_produto', 'pilar_do_produto', 'formato', 'funcao_desligada', 'criativo_desligado', 'criativo_recusou', 'pedido_recusado',
      'em_avaliacao', 'provedor_fora_da_rota', 'sem_chave', 'chave_desligada', 'chave_caiu', 'teto', 'acima_do_teto_da_rota', 'ia_desligada', 'travada', 'bloqueada',
      'gerador_taxa', 'gerador_fora_do_ar', 'gerador_pedido', 'gerador_resposta', 'registro', 'resultado_recusado', 'imagem_repetida', 'video_recusado', 'sem_quadros',
      'quadros_parados', 'midia_saiu', 'ia_teto', 'ia_limite_usuario', 'ia_travada', 'ia_indisponivel', 'ia_entrada_grande', 'ia_sem_rota', 'ia_parada', 'erro',
    ];
    for (const m of doServidor) expect(motivoDaCriacao(m), m).not.toBe('por um motivo do sistema');
    expect(motivoDaCriacao('outro')).toBe('por um motivo do sistema');
  });
});

describe('as recusas do servidor', () => {
  it('o calendário que mudou lê de novo; o 422 do pedido vai ao campo; o "Em avaliação" e o limite leem as opções de novo', () => {
    expect(erroDaCriacao(problema({ code: 'plano-mudou' }))).toMatchObject({ noCampo: false, reler: true });
    expect(erroDaCriacao(problema({ status: 422, code: 'pedido-com-pessoa', errors: [{ path: 'prompt', message: 'A IA não cria pessoas, mãos nem rostos.' }] }))).toEqual({
      texto: 'A IA não cria pessoas, mãos nem rostos.',
      noCampo: true,
      reler: false,
    });
    expect(erroDaCriacao(problema({ code: 'em-avaliacao', detail: 'Este provedor ainda está em avaliação no Liame.' }))).toEqual({ texto: 'Este provedor ainda está em avaliação no Liame.', noCampo: false, reler: true });
    expect(erroDaCriacao(problema({ code: 'limite-de-criacoes', detail: 'x' })).reler).toBe(true);
    expect(erroDaCriacao(problema({ status: 503, code: 'indisponivel', title: 'Fora do ar', detail: 'Tente de novo.', trace_id: 'abc123' })).texto).toBe('Tente de novo. Código de rastreio: abc123');
  });

  it('os avisos: o pedido mandado e a escolha', () => {
    expect(avisoDaCriacao('imagem')).toBe('Pedido mandado: a imagem chega aqui em alguns segundos, já conferida.');
    expect(avisoDaEscolhaCriada('previous', 'imagem', { changed: false, piece: null, unscheduled: false })).toBe('O item ficou com a mídia de antes, e a imagem criada saiu.');
    expect(avisoDaEscolhaCriada('new', 'imagem', { changed: true, piece: null, unscheduled: false })).toMatch(/^A imagem criada entrou no item, com o selo "Criado com IA"\. /);
  });
});

describe('os cartões do carrossel criado (PC20, parte 3; D-PC-87)', () => {
  it('o texto de cada cartão na ordem, com a posição só para quem vê, o título ligado à lista e a dica', () => {
    const cartoes = ['A agenda de dezembro', '1. Natal na praça', '2. A ceia sem cozinhar', 'Salve para não esquecer'];
    const h = renderToStaticMarkup(createElement(CartoesDoCarrossel, { cartoes, idTitulo: 'g-cart' }));
    expect(h).toContain('<h3 id="g-cart">Os cartões</h3><ol class="p51-cartoes" aria-labelledby="g-cart">');
    expect(h).toContain('<li class="p51-cartao"><small aria-hidden="true">2/4</small><span>1. Natal na praça</span></li>');
    expect(h.match(/<li /g)).toHaveLength(4);
    expect(h).toContain(DICA_DOS_CARTOES);
    expect(DICA_DOS_CARTOES).not.toMatch(/D-PC-/);
  });
});

describe('a parte "Criar do zero com IA" da gaveta', () => {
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
    idBase: 'g1-criar',
  };
  const html = (extra: Partial<Parameters<typeof CriarComIaDoItem>[0]>) => sem(renderToStaticMarkup(createElement(CriarComIaDoItem, { ...props, opcoesIniciais: opcoes(), ...extra })));

  it('a função desligada: nada; o item com produto: só a nota; o formato sem criação: nada', () => {
    expect(html({ opcoesIniciais: opcoes({ state: 'desligada', reason: 'chave_ia', kind: null, options: [] }) })).toBe('');
    expect(html({ opcoesIniciais: opcoes({ state: 'item_fora', reason: 'com_produto', kind: 'imagem', options: [] }) })).toContain('vem sempre da foto real da loja');
    expect(html({ opcoesIniciais: opcoes({ state: 'item_fora', reason: 'formato', kind: null, options: [] }) })).toBe('');
  });

  it('a imagem: o L1, por onde criar com o preço de cada um, a OpenAI desligada "Em avaliação", o tamanho e o pedido', () => {
    const h = html({});
    expect(h).toContain('<h3 id="g1-criar-t">Criar a imagem com IA</h3>');
    expect(h).toContain('Sem produto. A IA cria fundo, textura, cenário ou a arte da data.');
    expect(h).toContain('<legend>Por onde criar</legend>');
    // O React escreve os atributos do <input> na ordem dele (o `checked` e o `value` no fim): a conferência é por atributo.
    const g = radio(h, 'google');
    expect(g).toContain('type="radio"');
    expect(g).toContain('name="g1-criar-via"');
    expect(g).toContain('value="google"');
    expect(g).toContain('checked=""');
    expect(g).not.toContain('disabled');
    expect(h).toContain('Pela chave da empresa no Google · Nano Banana 3');
    expect(h).toContain('perto de US$ 0,042 por imagem, pela sua chave no Google, estimado.');
    const o = radio(h, 'openai');
    expect(o).toContain('value="openai"');
    expect(o).toContain('disabled=""');
    expect(o).not.toContain('checked');
    expect(h).toContain('Em avaliação: o Liame ainda está testando a imagem criada do zero na OpenAI.');
    expect(h).toContain('<label for="g1-criar-tam">Tamanho</label>');
    expect(h).toContain('<label for="g1-criar-pedido">Pedido para a IA nesta mídia (opcional)</label>');
    expect(h).toContain('Criações com IA: 0 de 3 neste item.');
    expect(h).toMatch(/data-p52-criar="imagem"[^>]*>.*Criar a imagem<\/button>/);
    expect(h).not.toMatch(/data-p52-criar="imagem" disabled/);
  });

  it('tudo "Em avaliação": a faixa, o botão desligado e ligado ao porquê', () => {
    const h = html({ opcoesIniciais: opcoes({ options: [google({ available: false, reason: 'em_avaliacao' }), openai()] }) });
    expect(h).toContain('<b>Em avaliação</b>');
    expect(h).toMatch(/data-p52-criar="imagem" disabled="" aria-describedby="g1-criar-porque"/);
  });

  it('o vídeo do Reels: só o Google, a duração em 720p e o preço da duração', () => {
    const h = html({ item: item({ format: 'reels' }), opcoesIniciais: opcoes({ kind: 'video', options: [video()] }) });
    expect(h).toContain('<h3 id="g1-criar-t">Criar o vídeo com IA</h3>');
    expect(h).not.toContain('<legend>Por onde criar</legend>');
    expect(h).toContain('Pela chave da empresa no Google, com o Gemini Omni 1.2 Flash.');
    expect(h).toContain('<label for="g1-criar-dur">Duração (em 720p)</label>');
    expect(h).toContain('6 segundos em 720p: perto de US$ 0,440, pela sua chave no Google, estimado.');
  });

  it('em curso: a situação em role=status, sem o formulário', () => {
    const h = html({ item: item({ ai_create: criacao({ status: 'na_fila', media_id: null }) }) });
    expect(h).toContain('role="status"');
    expect(h).toContain('Na fila da IA');
    expect(h).not.toContain('data-p52-criar-form');
  });

  it('a pronta: a prévia, o selo, a marca de IA no Instagram, o custo, "Usar esta imagem", "Criar outra" e "Deixar de lado"', () => {
    const h = html({
      item: item({ ai_create: criacao() }),
      opcoesIniciais: opcoes({ requests_used: 1, preview: { media_id: id(777), kind: 'imagem', url: 'https://armazem.exemplo/criada.jpg?assinatura=x' } }),
    });
    expect(h).toContain('<img class="p51-versao-foto p52-criada-midia" src="https://armazem.exemplo/criada.jpg?assinatura=x" alt="A imagem criada com IA"');
    expect(h).toContain('Criado com IA');
    expect(h).toContain('Sai marcado como IA no Instagram');
    expect(h).toContain('Custou US$ 0,052, estimado');
    expect(h).toMatch(/data-p52-usar[^>]*>Usar esta imagem<\/button>/);
    expect(h).toMatch(/data-p52-criar-outra[^>]*>Criar outra<\/button>/);
    expect(h).toMatch(/data-p52-deixar[^>]*>Deixar de lado<\/button>/);
    expect(h).not.toContain('data-p52-criar-form');
  });

  it('a pronta sem a prévia: quem não vê as Fotos sabe por quê; a prévia de outra mídia não aparece', () => {
    expect(html({ item: item({ ai_create: criacao() }), podeVerFotos: false })).toContain('você não vê as Fotos da marca');
    const h = html({ item: item({ ai_create: criacao() }), opcoesIniciais: opcoes({ preview: { media_id: id(778), kind: 'imagem', url: 'https://x/y.jpg' } }) });
    expect(h).not.toContain('https://x/y.jpg');
    expect(h).toContain('A prévia não abriu agora');
  });

  it('o vídeo pronto aparece com os controles', () => {
    const h = html({
      item: item({ format: 'reels', ai_create: criacao({ kind: 'video', size: null, seconds: 6 }) }),
      opcoesIniciais: opcoes({ kind: 'video', options: [video()], preview: { media_id: id(777), kind: 'video', url: 'https://armazem.exemplo/criado.mp4' } }),
    });
    expect(h).toContain('<video class="p51-versao-foto p52-criada-midia" src="https://armazem.exemplo/criado.mp4" controls="" preload="metadata" aria-label="O vídeo criado com IA">');
    expect(h).toContain('Usar este vídeo');
    expect(h).toContain('Criar outro');
  });

  it('o limite do item: o botão desligado com o porquê', () => {
    const h = html({ item: item({ ai_create: criacao({ status: 'barrada', compliance: ['pessoa'], media_id: null, requests_used: 3 }) }), opcoesIniciais: opcoes({ requests_used: 3 }) });
    expect(h).toContain('Barrada pelo Compliance');
    expect(h).toContain('Este item já usou as 3 criações com IA.');
    expect(h).toMatch(/data-p52-criar="imagem" disabled="" aria-describedby="g1-criar-porque"/);
  });

  it('quem não decide vê só a situação, sem o formulário', () => {
    const h = html({ podeDecidir: false });
    expect(h).not.toContain('data-p52-criar-form');
    expect(h).toContain('Quem cria post pode criar a imagem deste item com IA.');
  });

  it('a recusa da parte aparece no alerta; a do campo, ligada ao campo', () => {
    expect(html({ erro: { texto: 'Este provedor ainda está em avaliação no Liame.', noCampo: false } })).toContain('role="alert" tabindex="-1">Este provedor ainda está em avaliação no Liame.</p>');
    const h = html({ erro: { texto: 'A IA não cria pessoas, mãos nem rostos.', noCampo: true } });
    expect(h).toContain('aria-invalid="true" aria-describedby="g1-criar-pedido-n g1-criar-pedido-erro"');
  });
});

describe('"A foto do produto" e "Voltar ao produto" (D-PC-88; PC20, parte 2)', () => {
  const espera = { product_code: 'SHAKE03', photo_request: 'O milk-shake de frente, no balcão', due: '2026-12-23' };
  const html = (extra: Partial<Parameters<typeof FotoDoCelularDoItem>[0]> = {}) =>
    renderToStaticMarkup(
      createElement(FotoDoCelularDoItem, {
        item: item({ format: 'foto', pillar: 'comunidade', date_ref: null, photo_id: null, product_waiting: espera }),
        marca: id(7),
        hoje: '2026-12-20',
        nomeDoProduto: 'Milk-shake 400 ml',
        custo: 'Perto de R$ 0,30 por foto editada.',
        podeDecidir: true,
        podeVerFotos: true,
        algumIndo: false,
        idBase: 'g1-cel',
        voltando: false,
        erro: null,
        aoVoltar: () => undefined,
        ...extra,
      }),
    );

  it('as frases: o prazo na véspera às 14h, o dia do prazo que ainda vale e o aviso depois da volta', () => {
    expect(prazoDaFoto(espera)).toBe('quarta, 23/12, às 14:00');
    expect([prazoPassou(espera, '2026-12-23'), prazoPassou(espera, '2026-12-24')]).toEqual([false, true]);
    expect(fraseDoProdutoQueEspera('Milk-shake 400 ml', espera)).toContain('No lugar de "Milk-shake 400 ml", a IA criou um post sem produto: ela não cria o produto (L1).');
    expect(avisoDaVolta({ changed: true, piece: 'refeita', unscheduled: false })).toMatch(/^O item voltou ao produto com a foto do celular: .* A peça é feita de novo pelo Social media\.$/);
  });

  it('as recusas: o produto que não espera mais, o prazo, a criação no meio e o calendário que mudou leem de novo; o 422 diz o campo', () => {
    for (const code of ['sem-produto-esperando', 'prazo-da-foto', 'criacao-em-curso', 'plano-mudou']) expect(erroDaVolta(problema({ code })).reler).toBe(true);
    expect(erroDaVolta(problema({ code: 'prazo-da-foto' })).texto).toBe(PRAZO_VENCIDO);
    const r = erroDaVolta(problema({ status: 422, code: 'edicao-barrada', detail: 'x', errors: [{ path: 'photo_id', message: 'R4: a mesma foto sai em 20/12.' }] }));
    expect(r.texto).toContain('R4: a mesma foto sai em 20/12.');
  });

  it('a parte da gaveta: o que fotografar, o prazo e as duas ações; as Fotos só abrem pela escolha', () => {
    const h = html();
    expect(h).toContain('A foto do produto (opcional)');
    expect(h).toContain('<dt>O que fotografar</dt><dd>O milk-shake de frente, no balcão</dd>');
    expect(h).toContain('<dt>Prazo</dt><dd>quarta, 23/12, às 14:00 (opcional)</dd>');
    expect(h).toContain('href="/fotos"');
    expect(h).toContain('aria-expanded="false" aria-controls="g1-cel-escolha"');
    // Sem a foto escolhida, "Voltar ao produto" não aparece.
    expect(h).not.toContain('data-p51-voltar-produto');
  });

  it('depois do prazo, a parte só informa; sem decidir, sem ações; sem o produto que espera, nada', () => {
    const passou = html({ hoje: '2026-12-24' });
    expect(passou).toContain(PRAZO_VENCIDO);
    expect(passou).not.toContain('href="/fotos"');
    expect(html({ podeDecidir: false })).not.toContain('Escolher a foto que chegou');
    expect(html({ item: item({ product_waiting: undefined }) })).toBe('');
    expect(html({ erro: 'O prazo da foto do celular passou.' })).toContain('role="alert" tabindex="-1">O prazo da foto do celular passou.</p>');
  });

  it('o item que mudou de formato pelo "Editar" só informa, com a frase da recusa do servidor (ERR-328)', () => {
    for (const format of ['carrossel', 'reels'] as const) {
      const h = html({ item: item({ format, pillar: 'comunidade', date_ref: null, photo_id: null, product_waiting: espera }) });
      expect(h).toContain('data-p51-foto-cel-formato');
      // O React escreve as aspas do texto como &quot; no HTML.
      expect(h).toContain(VOLTA_FORA_DO_FORMATO.replaceAll('"', '&quot;'));
      expect(h).not.toContain('Escolher a foto que chegou');
      expect(h).not.toContain('href="/fotos"');
    }
    expect(html({ item: item({ format: 'story', pillar: 'comunidade', date_ref: null, photo_id: null, product_waiting: espera }) })).toContain('Escolher a foto que chegou');
    expect(erroDaVolta(problema({ code: 'volta-fora-do-formato' }))).toEqual({ texto: VOLTA_FORA_DO_FORMATO, reler: true });
  });
});
