import {
  type CabeNaFranquia,
  type ContentPlan,
  type ContentPlanItem,
  type ContentPlanItemMediaCreateResponse,
  type DmsGraphSituation,
  type EditContentPlanItemResponse,
  MEDIA_CREATE_PROMPT_MAX,
  MEDIA_CREATE_SECONDS,
  type MediaCreateEstimate,
  type MediaCreateGraphOption,
  type MediaCreateKind,
  type MediaCreateOption,
  type MediaCreateProvider,
  problemaDoPedidoDaCriacao,
} from '@liame/contracts';
import type { Problema } from '@/lib/api';
import { avisoDaEdicao } from './decisao-textos';

// Criar a imagem e o vídeo do zero com IA (A7, W15d; o P52, "Criar a imagem com IA" e "Criar o vídeo com IA"; os limites
// L1 a L6 do `plano-conteudo.md` §18): os textos da parte "Criar do zero com IA" da gaveta do item. Tudo sai do que o item
// grava (`ai_create`) e das opções que o servidor devolve (`GET .../media-create`: o provedor, o modelo, se pode criar agora
// e a estimativa): a tela não promete o que o servidor não faz. Funções puras. Desde a W15g (o P54, aprovado em 11/12/2026),
// também a opção do DMS Graph (a franquia lida em `GET /v1/dms-graph`, conferida por `cabeNaFranquiaDoGraph`) e o
// símbolo de IA em forma de chip, que a pessoa tira ou põe de volta.

export type AiCreate = NonNullable<ContentPlanItem['ai_create']>;
export type OpcoesDaCriacao = ContentPlanItemMediaCreateResponse;

/** A criação que ainda vai mudar sozinha (a mesma lista do servidor, `conteudo/criar-do-zero.ts`): a tela lê o plano de novo. */
export const CRIACAO_EM_CURSO: readonly string[] = ['na_fila', 'fazendo', 'quadros', 'tirando', 'conferir', 'conferindo'];
export const PEDIDO_DA_CRIACAO_MAX = MEDIA_CREATE_PROMPT_MAX;

/**
 * "Criando as peças: 5 de 8" (PC20; D-PC-90): as mídias que o plano pôs para a IA criar, nos itens que vão sair, contadas
 * pelo código. As prontas são as que entraram no item ou esperam a pessoa; nulo quando nenhuma está mais sendo criada.
 */
export function andamentoDaCriacaoDoPlano(itens: ReadonlyArray<Pick<ContentPlanItem, 'status' | 'ai_create'>>): string | null {
  const doPlano = itens.filter((i) => i.status !== 'tirado' && i.ai_create?.by === 'plano');
  if (!doPlano.some((i) => CRIACAO_EM_CURSO.includes(i.ai_create!.status))) return null;
  const prontas = doPlano.filter((i) => i.ai_create!.status === 'usada' || i.ai_create!.status === 'feita').length;
  return `Criando as peças: ${prontas} de ${doPlano.length}. Cada uma aparece no item quando fica pronta; a que não der fica esperando o material.`;
}

/** Quanto o "Continuar" sobe o teto (o mesmo do servidor, `conteudo/teto-do-plano.ts`): US$ 0,30. */
export const MAIS_AO_CONTINUAR_USD_MICROS = 300_000;

/**
 * "A criação parou em 120% da estimativa" (D-PC-79; P51 v3): o plano chegou ao teto do custo e as peças da IA que ainda não
 * começaram (a criação e os ajustes) esperam. Nula sem o teto, abaixo dele ou sem peça esperando. As que esperam não
 * seguram a peça da semana: ela segue com a original ou com o pedido de material, e a mídia chega depois do "Continuar".
 */
export function faixaDoTeto(
  plano: Pick<ContentPlan, 'cost_cap' | 'ai_cost_usd'>,
  itens: ReadonlyArray<Pick<ContentPlanItem, 'status' | 'ai_create' | 'ai_work'>>,
): { titulo: string; texto: string } | null {
  const teto = plano.cost_cap;
  if (!teto?.reached) return null;
  const vivos = itens.filter((i) => i.status !== 'tirado');
  const esperam = vivos.filter((i) => (i.ai_create?.by === 'plano' && i.ai_create.status === 'na_fila') || i.ai_work?.status === 'na_fila').length;
  if (!esperam) return null;
  const gasto = Math.round((plano.ai_cost_usd ?? 0) * 1_000_000);
  const pecas = esperam === 1 ? 'A peça da IA que falta espera' : `As ${esperam} peças da IA que faltam esperam`;
  return {
    titulo: 'A criação parou em 120% da estimativa',
    texto: `Gastou ${usdEstimado(gasto)}; a estimativa era ${usdEstimado(teto.estimate_usd_micros)}, e o teto, ${usdEstimado(teto.cap_usd_micros)}. Antes de gastar mais, o Liame pergunta. ${pecas} no plano; o resto já pode ser decidido, e o post segue com a original ou com o pedido de material até a peça ficar pronta. Nada foi publicado.`,
  };
}

/** A estimativa ao lado do "Custo de IA até aqui" (D-PC-79): o que a pessoa viu ao pedir e o teto. Nula sem o teto. */
export function linhaDaEstimativa(plano: Pick<ContentPlan, 'cost_cap'>): string | null {
  const t = plano.cost_cap;
  if (!t) return null;
  return `estimativa de ${usdEstimado(t.estimate_usd_micros)}; a IA para em ${usdEstimado(t.cap_usd_micros)} e pergunta antes de continuar`;
}

/** O botão da faixa do teto. */
export const CONTINUAR_A_CRIACAO = 'Continuar, até mais US$ 0,30';

/** A recusa do "Continuar": o teto que já mudou e o plano que não parou pedem a leitura de novo. */
export function erroDoContinuar(p: Problema): { texto: string; reler: boolean } {
  if (p.status === 409 && (p.code === 'teto-mudou' || p.code === 'nao-parou' || p.code === 'plano-nao-editavel')) return { texto: p.detail ?? p.title, reler: true };
  return { texto: p.detail ?? 'Não deu para continuar a criação. Tente de novo.', reler: false };
}

export const NOME_DO_PROVEDOR: Readonly<Record<MediaCreateProvider, string>> = { google: 'Google', openai: 'OpenAI' };

/** O nome comercial do modelo (o id do provedor fica no Pro). */
const NOME_DO_MODELO: Readonly<Record<string, string>> = {
  'gemini-nano-banana-3': 'Nano Banana 3',
  'gemini-nano-banana-2.1': 'Nano Banana 2.1',
  'gemini-3-pro-image': 'Nano Banana Pro',
  'gemini-omni-1.2-flash': 'Gemini Omni 1.2 Flash',
  'gpt-image-2.6-sunburst': 'GPT Image 2.6',
};
export const nomeDoModeloDeMidia = (model: string): string => NOME_DO_MODELO[model] ?? model;

export const tituloDaCriacao = (tipo: MediaCreateKind): string => (tipo === 'imagem' ? 'Criar a imagem com IA' : 'Criar o vídeo com IA');
export const rotuloDoCriar = (tipo: MediaCreateKind): string => (tipo === 'imagem' ? 'Criar a imagem' : 'Criar o vídeo');
export const rotuloDoUsar = (tipo: MediaCreateKind): string => (tipo === 'imagem' ? 'Usar esta imagem' : 'Usar este vídeo');

// ------------------------------------------------------------------ dinheiro

/**
 * Micros de dólar na estimativa: abaixo de US$ 1, com três casas ("US$ 0,034"), como a tabela do provedor; acima, com
 * duas. Arredonda para cima: a estimativa nunca fica abaixo da conta. Só inteiros.
 */
export function usdEstimado(micros: number): string {
  const m = BigInt(Math.max(0, Math.trunc(micros)));
  if (m < 1_000_000n) {
    const mils = (m + 999n) / 1000n;
    return `US$ ${(mils / 1000n).toString()},${(mils % 1000n).toString().padStart(3, '0')}`;
  }
  const centavos = (m + 9_999n) / 10_000n;
  return `US$ ${(centavos / 100n).toString()},${(centavos % 100n).toString().padStart(2, '0')}`;
}

/** "1K" ou "6 segundos em 720p". */
export function escolhaEmPalavras(e: Pick<MediaCreateEstimate, 'size' | 'seconds'>): string {
  if (e.size) return e.size;
  return `${e.seconds ?? 0} segundos em 720p`;
}

/** O preço de uma escolha antes de criar (Termos 10.2): a conta do provedor, ou o teto quando ele não dá o preço por imagem. */
export function precoDaEscolha(e: MediaCreateEstimate, provider: MediaCreateProvider): string {
  const quem = NOME_DO_PROVEDOR[provider];
  if (!e.exact && provider === 'openai') return `até ${usdEstimado(e.usd_micros)} por imagem, pela sua chave na ${quem} (a página da ${quem} não dá o preço por imagem; a fatura diz o real)`;
  const perto = e.exact ? '' : 'perto de ';
  return `${perto}${usdEstimado(e.usd_micros)}${e.size ? ' por imagem' : ''}, pela sua chave no ${quem}, estimado. A fatura é do ${quem}; não conta na franquia do plano`;
}

/**
 * O custo que a mídia criada teve (`ai_create.cost_usd_micros`: o pedido do Criativo, o gerador e a conferência). Pelo DMS
 * Graph (W15g), o gerador conta na franquia, sem fatura à parte: o valor é só o do Criativo e do Compliance.
 */
export function custoDaCriada(c: Pick<AiCreate, 'cost_usd_micros' | 'provider'> & Partial<Pick<AiCreate, 'source' | 'kind' | 'seconds'>>): string {
  if (c.source === 'graph') {
    const usou = c.kind === 'imagem' ? '1 imagem da franquia de imagem' : `${c.seconds ?? 0} segundos da franquia de vídeo`;
    return `Usou ${usou} do DMS Graph, sem fatura à parte. O Criativo e o Compliance custaram ${usdEstimado(c.cost_usd_micros)}, estimado, pela IA do plano.`;
  }
  const quem = NOME_DO_PROVEDOR[c.provider];
  return `Custou ${usdEstimado(c.cost_usd_micros)}, estimado: o gerador pela sua chave ${c.provider === 'google' ? 'no' : 'na'} ${quem} (a fatura é do ${quem}) e o Criativo com o Compliance pela IA do plano.`;
}

// ------------------------------------------------------------------ as opções

/** Por que a opção não pode criar agora, em palavras (a mesma régua do servidor, `opcaoParaATela`). */
export function motivoDaOpcao(o: Pick<MediaCreateOption, 'reason' | 'provider'>, tipo: MediaCreateKind, ehDono: boolean): string | null {
  const quem = NOME_DO_PROVEDOR[o.provider];
  const prep = o.provider === 'google' ? 'no' : 'na';
  const resolve = ehDono ? 'Você resolve em Contas conectadas.' : 'Quem cuida da chave de IA é o Dono.';
  switch (o.reason) {
    case 'em_avaliacao':
      return `Em avaliação: o Liame ainda está testando ${tipo === 'imagem' ? 'a imagem criada' : 'o vídeo criado'} do zero ${prep} ${quem}. Até passar nos testes de qualidade, fica desligado, mesmo com a chave.`;
    case 'sem_chave':
      return `A empresa não tem a chave de IA ${prep} ${quem}. ${resolve}`;
    case 'chave_caiu':
      return `A chave de IA da empresa ${prep} ${quem} caiu (recusada ou sem crédito). ${resolve}`;
    case 'teto':
      return `A chave ${prep} ${quem} chegou ao teto do mês que o Dono definiu: volta no mês que vem, ou com um teto maior.`;
    default:
      return null;
  }
}

/** A opção que a tela marca ao abrir: a primeira que pode criar; senão, a primeira. */
export function opcaoInicial(opcoes: readonly MediaCreateOption[]): MediaCreateOption | null {
  return opcoes.find((o) => o.available) ?? opcoes[0] ?? null;
}

// ------------------------------------------------------------------ o DMS Graph (W15g; o P54)

/** A via marcada em "Por onde criar": a chave da empresa num provedor ou a franquia do DMS Graph. */
export type ViaDaCriacao = { source: 'chave'; provider: MediaCreateProvider } | { source: 'graph' };
export const valorDaVia = (v: ViaDaCriacao): string => (v.source === 'graph' ? 'graph' : v.provider);

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'] as const;

/** "em dezembro": o mês da franquia, o anterior ao dia da volta (`resets_on`, "AAAA-MM-DD"). Sem a data, "neste mês". */
export function mesDaFranquia(resetsOn: string | null | undefined): string {
  const m = /^\d{4}-(\d{2})-\d{2}$/.exec(resetsOn ?? '');
  if (!m) return 'neste mês';
  const volta = Number(m[1]);
  return `em ${MESES[(volta + 10) % 12]}`;
}

/** "1º de janeiro": o dia em que as franquias voltam. Sem a data, "no mês que vem". */
export function voltaDaFranquia(resetsOn: string | null | undefined): string {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(resetsOn ?? '');
  if (!m) return 'no mês que vem';
  const dia = Number(m[2]);
  return `${dia === 1 ? '1º' : String(dia)} de ${MESES[Number(m[1]) - 1]}`;
}

/** A franquia de cada tipo na situação do Graph: a imagem é a `quota` (dividida com a edição); o vídeo, a `video_quota`. */
export function franquiaDoTipo(s: DmsGraphSituation | null, tipo: MediaCreateKind): { used: number; total: number } | null {
  if (!s) return null;
  return tipo === 'imagem' ? s.quota : (s.create?.video_quota ?? null);
}

/** Por que a opção do DMS Graph não pode criar agora (a mesma régua do servidor, `opcaoDoGraph`). */
export function motivoDoGraph(g: Pick<MediaCreateGraphOption, 'reason' | 'can_release'>, tipo: MediaCreateKind): string | null {
  switch (g.reason) {
    case null:
      return null;
    case 'em_avaliacao':
      return `Em avaliação: o Liame ainda está testando ${tipo === 'imagem' ? 'a imagem criada' : 'o vídeo criado'} pelo DMS Graph. Até passar nos testes de qualidade, fica desligado.`;
    case 'sem_conexao':
      return `O DMS Graph não está conectado à empresa. ${g.can_release ? 'Você conecta em Contas conectadas.' : 'Peça para o Dono ou o Administrador conectar.'}`;
    case 'sem_permissao':
      return `A empresa ainda não liberou criar imagem e vídeo no DMS Graph. ${g.can_release ? 'Você libera em Contas conectadas › DMS Graph.' : 'Peça para o Dono ou o Administrador liberar.'}`;
    default:
      return 'O DMS Graph não está ligado para esta empresa.';
  }
}

/** O que a franquia lida diz da opção (D-A7-131 e D-A7-133): nulo quando cabe ou quando não foi lida (a recusa na hora decide). */
export function motivoDaFranquia(cabe: CabeNaFranquia, tipo: MediaCreateKind, quota: { used: number; total: number } | null, resetsOn: string | null | undefined): string | null {
  const volta = voltaDaFranquia(resetsOn);
  const mes = mesDaFranquia(resetsOn);
  const usado = quota ? `${quota.used} de ${quota.total}` : '';
  switch (cabe) {
    case 'sem_liberar':
      return `A franquia de ${tipo === 'imagem' ? 'imagem' : 'vídeo'} do DMS Graph ainda não foi liberada para a empresa. Fale com a DMS.`;
    case 'acabou':
      return tipo === 'imagem' ? `As imagens do DMS Graph acabaram ${mes} (${usado}). Elas voltam em ${volta}.` : `Os segundos de vídeo do DMS Graph acabaram ${mes} (${usado}). Eles voltam em ${volta}.`;
    case 'nao_cabe': {
      const resta = quota ? Math.max(0, quota.total - quota.used) : 0;
      return `Restam ${resta} segundos de vídeo ${mes}, e o vídeo mais curto tem ${Math.min(...MEDIA_CREATE_SECONDS)}. Eles voltam em ${volta}.`;
    }
    default:
      return null;
  }
}

/** O que a criação pelo Graph usa da franquia, na opção de "Por onde criar" (D-A7-128: cada opção mostra o custo). */
export function custoPeloGraph(tipo: MediaCreateKind, segundos: number, quota: { used: number; total: number } | null, resetsOn: string | null | undefined): string {
  const mes = mesDaFranquia(resetsOn);
  const semLeitura = 'A franquia não foi lida agora: o Graph confere na hora de criar, e a recusa não gasta.';
  const resta = quota ? `Restam ${Math.max(0, quota.total - quota.used)} de ${quota.total} ${mes}` : null;
  if (tipo === 'imagem') return `1 imagem da franquia. ${resta ? `${resta}: a edição da foto real conta na mesma franquia, e ela é dividida com o Regem.` : semLeitura}`;
  return `${segundos} segundos da franquia de vídeo. ${resta ? `${resta}.` : semLeitura} Sai sem som.`;
}

/** A linha do custo antes de criar, pelo Graph: sem fatura à parte. */
export const precoPeloGraph = (tipo: MediaCreateKind, segundos: number): string =>
  tipo === 'imagem' ? 'A imagem: 1 da franquia de imagem do DMS Graph. Sem fatura à parte.' : `O vídeo: ${segundos} segundos da franquia de vídeo do DMS Graph. Sem fatura à parte.`;

/**
 * A via que a gaveta marca ao abrir (D-A7-128 e D-A7-129): a chave que pode criar; a chave que caiu não marca nada (a
 * pessoa escolhe, e nada passa calado ao Graph); sem chave que sirva, o Graph quando pode e cabe; senão, nenhuma.
 */
export function viaInicial(opcoes: readonly MediaCreateOption[], graphPode: boolean): ViaDaCriacao | null {
  const chave = opcoes.find((o) => o.available);
  if (chave) return { source: 'chave', provider: chave.provider };
  if (opcoes.some((o) => o.reason === 'chave_caiu')) return null;
  return graphPode ? { source: 'graph' } : null;
}

// ------------------------------------------------------------------ o símbolo de IA (W15g; D-A7-135 a D-A7-139)

/** A frase do formulário: com que símbolo a mídia sai, pelo padrão de Minha marca. */
export const simboloAntesDeCriar = (comSimbolo: boolean): string =>
  comSimbolo
    ? 'Sai com o símbolo de IA no canto inferior direito (o padrão de Minha marca). Depois de criar, dá para tirar.'
    : 'Sai sem o símbolo de IA (o padrão de Minha marca). Depois de criar, dá para pôr.';

/** Mesmo sem o símbolo, a mídia continua marcada (D-A7-137 e D-A7-139). */
export const CONTINUA_MARCADA: readonly string[] = [
  'a marca de IA que o Liame manda ao Instagram (as "Informações de IA" da Meta), que ninguém tira;',
  'a marca invisível SynthID do Google, que vem na imagem e no vídeo do Google e do DMS Graph;',
  'o selo "Criado com IA" aqui no Liame.',
];

/** Onde o símbolo fica, pelo formato do item (D-A7-135). */
export const ondeFicaOSimbolo = (quadrada: boolean): string =>
  quadrada
    ? 'No 1:1 do feed, nada cobre a imagem: o símbolo fica a 4% da direita e da base (43 px em 1080).'
    : 'No 9:16, a 6% da direita e com a borda de baixo nos 35% da base (65 px e 672 px em 1080 × 1920): acima da legenda e dos botões do Instagram.';

export const avisoDoSimbolo = (mark: boolean): string => (mark ? 'O símbolo de IA voltou: o post sai com ele.' : 'O símbolo de IA saiu: o post sai com o original.');

/** As criações do item: "1 de 3 neste item". */
export const criacoesUsadas = (r: Pick<OpcoesDaCriacao, 'requests_used' | 'requests_max'>): string => `Criações com IA: ${r.requests_used} de ${r.requests_max} neste item.`;

/** Por que o item não cria a mídia (o `reason` de `item_fora`): só no item com produto a tela diz por quê. */
export function porqueForaDaCriacao(reason: string | null): string | null {
  if (reason === 'com_produto' || reason === 'pilar_do_produto') return 'Este item mostra um produto à venda: a mídia dele vem sempre da foto real da loja, e a IA não cria do zero aqui (L1).';
  return null;
}

export const NOTA_DO_L1 = 'Sem produto. A IA cria fundo, textura, cenário ou a arte da data. O produto à venda vem sempre da foto real da loja, e a IA não cria pessoas, texto nem logotipo (L1 e L2).';

// ------------------------------------------------------------------ o que aconteceu

/** Por que a criação parou, em palavras simples: o código que o servidor grava em `ai_create.reason`. */
const MOTIVO: Readonly<Record<string, string>> = {
  item_fora: 'o item saiu do calendário',
  plano_fora: 'o calendário não está mais esperando decisões',
  com_produto: 'o item passou a mostrar um produto à venda',
  pilar_do_produto: 'o item passou a um pilar de produto',
  formato: 'o formato do item mudou',
  funcao_desligada: 'a criação com IA foi desligada para a marca',
  criativo_desligado: 'o Criativo está desligado em Sua equipe',
  criativo_recusou: 'o Criativo viu que o pedido não cabe nas regras da mídia criada',
  pedido_recusado: 'o pedido do Criativo não passou na conferência do código, duas vezes',
  em_avaliacao: 'este provedor voltou a "Em avaliação"',
  provedor_fora_da_rota: 'este provedor saiu da lista desta tarefa',
  sem_chave: 'a chave de IA da empresa no provedor saiu',
  chave_desligada: 'a chave de IA da empresa foi desligada',
  chave_caiu: 'a chave de IA da empresa no provedor caiu (recusada ou sem crédito)',
  teto: 'a chave chegou ao teto do mês',
  acima_do_teto_da_rota: 'a estimativa passou do teto de uma criação',
  ia_desligada: 'a IA está desligada para a empresa',
  travada: 'a IA está pausada pela distribuição',
  bloqueada: 'o provedor recusou o pedido pelas regras dele',
  gerador_taxa: 'o provedor pediu para esperar (limite de pedidos)',
  gerador_fora_do_ar: 'o provedor não respondeu',
  gerador_pedido: 'o provedor recusou o pedido',
  gerador_resposta: 'o provedor devolveu uma resposta sem a mídia',
  registro: 'o custo não pôde ser registrado (a mídia não foi entregue)',
  resultado_recusado: 'a imagem que chegou não serve (formato ou tamanho)',
  imagem_repetida: 'a imagem que chegou é igual a outra da marca',
  video_recusado: 'o vídeo que chegou não serve (formato, tamanho ou duração)',
  sem_quadros: 'não deu para tirar os quadros do vídeo para a conferência',
  quadros_parados: 'os quadros do vídeo pararam no meio, três vezes',
  midia_saiu: 'a mídia criada saiu antes da conferência',
  ia_teto: 'o teto de gasto de IA do mês foi atingido',
  ia_limite_usuario: 'o limite de uso de IA foi atingido',
  ia_travada: 'a IA está pausada pela distribuição',
  ia_indisponivel: 'a IA não respondeu',
  ia_entrada_grande: 'a mídia é grande demais para a conferência',
  ia_sem_rota: 'a IA desta tarefa ainda não está liberada',
  ia_parada: 'a IA parou no meio',
  erro: 'deu um erro inesperado',
  // Pelo DMS Graph (W15g; D-A7-133): a lista fechada de `MOTIVOS_DO_GRAPH`, mais o que o worker grava antes de chamar.
  graph_desligado: 'o DMS Graph foi desligado, ou o acesso foi tirado no Graph',
  graph_sem_conexao: 'o DMS Graph não está conectado à empresa',
  graph_sem_permissao: 'a empresa não liberou criar imagem e vídeo no DMS Graph',
  franquia_sem_liberar: 'a franquia do DMS Graph ainda não foi liberada para a empresa (fale com a DMS)',
  franquia_acabou: 'a franquia do DMS Graph acabou neste mês',
  franquia_nao_cabe: 'o vídeo é mais longo que os segundos que restam na franquia do DMS Graph',
  graph_recusou: 'o DMS Graph recusou o pedido pelas regras dele',
  graph_prazo: 'o DMS Graph não terminou o vídeo em 10 minutos',
  graph_video_recusado: 'o vídeo que o DMS Graph entregou não serve (formato, tamanho ou duração)',
  graph_chave: 'o DMS Graph recusou a chave de repetição do pedido',
  graph_em_uso: 'a empresa já tem um vídeo sendo criado no DMS Graph (um por vez)',
  graph_ocupado: 'o DMS Graph pediu para esperar (limite de pedidos)',
  graph_fora: 'o DMS Graph não respondeu',
};
export const motivoDaCriacao = (reason: string | null): string => (reason ? (MOTIVO[reason] ?? 'por um motivo do sistema') : 'por um motivo do sistema');

/** O que o Compliance da mídia criada achou (`ai_create.compliance`). */
const PROBLEMA_DA_CRIADA: Readonly<Record<string, string>> = {
  comida_ou_bebida: 'apareceu comida, bebida ou produto',
  pessoa: 'apareceu uma pessoa, mão ou rosto',
  texto_na_arte: 'apareceu texto ou preço',
  marca: 'apareceu uma marca ou logotipo',
  formato: 'a conferência voltou num formato que não dá para ler',
};
export function problemasDaCriada(compliance: readonly string[]): string {
  const partes = compliance.map((c) => PROBLEMA_DA_CRIADA[c] ?? 'um problema na mídia');
  if (!partes.length) return 'um problema na mídia';
  return partes.length === 1 ? partes[0]! : `${partes.slice(0, -1).join(', ')} e ${partes[partes.length - 1]}`;
}

export type SituacaoDaCriacao = { rotulo: string; classe: string; frase: string; emCurso: boolean };

/**
 * A situação da criação na gaveta do item. `fotoDoItem` é a mídia que o item tem agora: a criação "usada" só diz que a mídia
 * está no item e sai marcada como IA enquanto o item ainda a tem — depois que outra mídia entrou no lugar (o "Editar", o
 * "Usar o original"), a frase diz o que o post leva de fato. A "deixada" vale para os três caminhos que a gravam (o "Deixar
 * de lado", a volta ao produto e a troca por alternativa antes de a criação começar): não promete "a mídia de antes" nem uma
 * mídia que talvez nem tenha sido criada (ERR-330, F5 da revisão da #677; ERR-331).
 */
export function situacaoDaCriacao(c: AiCreate, fotoDoItem?: string | null): SituacaoDaCriacao {
  const img = c.kind === 'imagem';
  const oQue = img ? 'a imagem' : 'o vídeo';
  const graph = c.source === 'graph';
  const quem = graph ? 'o DMS Graph' : `o ${NOME_DO_PROVEDOR[c.provider]}`;
  const tentaDeNovo = c.reason ? ` Da última vez, ${motivoDaCriacao(c.reason)}; a IA tenta de novo em alguns minutos.` : '';
  switch (c.status) {
    case 'na_fila':
      if (graph && c.reason === 'graph_em_uso')
        return {
          rotulo: 'Na fila da IA',
          classe: 'st--espera',
          frase: 'A empresa já tem um vídeo sendo criado no DMS Graph. O Graph cria um vídeo por vez em cada empresa: este começa quando aquele terminar. Nada foi gasto ainda.',
          emCurso: true,
        };
      return { rotulo: 'Na fila da IA', classe: 'st--espera', frase: `O Criativo escreve o pedido, ${quem} cria ${oQue} e o Compliance confere antes de chegar aqui.${tentaDeNovo}`, emCurso: true };
    case 'fazendo':
      return {
        rotulo: img ? 'Criando a imagem' : 'Criando o vídeo',
        classe: 'st--trabalhando',
        frase: img ? 'Leva alguns segundos; o resultado aparece aqui.' : `Leva até alguns minutos; o resultado aparece aqui.${graph ? ' Pode fechar esta gaveta: a criação continua.' : ''}`,
        emCurso: true,
      };
    case 'quadros':
    case 'tirando':
    case 'conferir':
    case 'conferindo':
      return { rotulo: 'O Compliance está conferindo', classe: 'st--trabalhando', frase: `${img ? 'A imagem chegou' : 'O vídeo chegou'}; o Compliance da mídia criada confere ${img ? 'a imagem' : 'os quadros do vídeo'} antes de ${img ? 'ela' : 'ele'} chegar a você.`, emCurso: true };
    case 'feita':
      return { rotulo: 'Criado com IA', classe: 'st--ia', frase: `${img ? 'A imagem está pronta' : 'O vídeo está pronto'}: use, crie outr${img ? 'a' : 'o'} ou deixe de lado. Nada sai sem a sua aprovação.`, emCurso: false };
    case 'usada':
      if (fotoDoItem !== undefined && c.media_id && fotoDoItem !== c.media_id)
        return {
          rotulo: 'Fora do item',
          classe: 'st--neutro',
          frase: `${img ? 'A imagem criada saiu' : 'O vídeo criado saiu'} do item: outra mídia entrou no lugar del${img ? 'a' : 'e'}. ${img ? 'Ela' : 'Ele'} fica guardad${img ? 'a' : 'o'} fora de Fotos, e o post sai com a mídia que está no item.`,
          emCurso: false,
        };
      return { rotulo: 'No item', classe: 'st--ia', frase: `${img ? 'A imagem criada entrou' : 'O vídeo criado entrou'} no item e sai marcad${img ? 'a' : 'o'} como IA no Instagram.`, emCurso: false };
    case 'deixada':
      return { rotulo: 'Deixada de lado', classe: 'st--neutro', frase: `O item segue com a mídia que está nele, e a criação d${img ? 'a imagem' : 'o vídeo'} ficou de fora.`, emCurso: false };
    case 'barrada':
      return {
        rotulo: 'Barrada pelo Compliance',
        classe: 'st--perigo',
        frase: `O Compliance da mídia criada barrou ${oQue}: ${problemasDaCriada(c.compliance)}. Nada entrou no item.`,
        emCurso: false,
      };
    case 'falhou':
      return { rotulo: 'Não deu para criar', classe: 'st--neutro', frase: `${img ? 'A imagem não foi criada' : 'O vídeo não foi criado'}: ${motivoDaCriacao(c.reason)}. O item segue como estava.`, emCurso: false };
    default:
      return { rotulo: 'Criação com IA', classe: 'st--info', frase: 'A IA passou por este item.', emCurso: false };
  }
}

// ------------------------------------------------------------------ o pedido e as respostas

/** A conferência do pedido antes de mandar (V74: a mesma régua do servidor, `problemaDoPedidoDaCriacao`). Vazio vale. */
export function conferirPedidoDaCriacaoNaTela(texto: string): string | null {
  const t = texto.trim();
  if (!t) return null;
  if (t.length > MEDIA_CREATE_PROMPT_MAX) return `O pedido tem até ${MEDIA_CREATE_PROMPT_MAX} letras: encurte e mande de novo.`;
  return problemaDoPedidoDaCriacao(t)?.frase ?? null;
}

/**
 * Os cartões do carrossel criado (PC20, parte 3; D-PC-87): o título da seção na gaveta e a dica, como no P51 (sem o código
 * da decisão, e "1 imagem criada" em vez de "da franquia": pela chave da empresa não há franquia, e o fundo é uma imagem só).
 */
export const TITULO_DOS_CARTOES = 'Os cartões';
export const DICA_DOS_CARTOES =
  'Um fundo criado pela IA, o mesmo em todos os cartões; o texto de cada um foi posto pelo código, com a fonte e as cores da marca. Conta como 1 imagem criada.';

export const avisoDaCriacao = (tipo: MediaCreateKind): string =>
  tipo === 'imagem' ? 'Pedido mandado: a imagem chega aqui em alguns segundos, já conferida.' : 'Pedido mandado: o vídeo chega aqui em alguns minutos, já conferido.';

export function avisoDaEscolhaCriada(keep: 'new' | 'previous', tipo: MediaCreateKind, r: Pick<EditContentPlanItemResponse, 'changed' | 'piece' | 'unscheduled'>): string {
  if (keep === 'previous') return `O item ficou com a mídia de antes, e ${tipo === 'imagem' ? 'a imagem criada saiu' : 'o vídeo criado saiu'}.`;
  return `${tipo === 'imagem' ? 'A imagem criada entrou' : 'O vídeo criado entrou'} no item, com o selo "Criado com IA". ${avisoDaEdicao(r)}`;
}

/** As recusas que pedem ler o plano e as opções de novo (o que a tela mostrava não é mais o que está no servidor). */
const RELER = new Set([
  'plano-mudou',
  'item-fora',
  'nao-encontrado',
  'criacao-em-andamento',
  'limite-de-criacoes',
  'pedido-repetido',
  'funcao-desligada',
  'chave-ia-desligada',
  'sem-midia-criada',
  'em-avaliacao',
  'sem-chave',
  'chave-caiu',
  'teto-da-chave',
  'item-sem-criacao',
  // Pelo DMS Graph e o símbolo (W15g): a opção ou a mídia mudou desde a leitura.
  'graph-desligado',
  'graph-sem-conexao',
  'graph-sem-permissao',
  'simbolo-indisponivel',
]);

/** A recusa de "Criar" e de "Usar esta imagem": no campo do pedido (`prompt`), ou na parte da criação da gaveta. */
export function erroDaCriacao(p: Problema): { texto: string; noCampo: boolean; reler: boolean } {
  if (p.code === 'plano-mudou') return { texto: 'O calendário mudou desde que você abriu: a página leu de novo. Confira o item e tente de novo.', noCampo: false, reler: true };
  const doCampo = p.status === 422 ? (p.errors ?? []).find((e) => e.path === 'prompt') : undefined;
  if (doCampo) return { texto: doCampo.message, noCampo: true, reler: false };
  const texto = p.status >= 500 && p.trace_id ? `${p.detail ?? p.title} Código de rastreio: ${p.trace_id}` : (p.detail ?? p.errors?.[0]?.message ?? p.title);
  return { texto, noCampo: false, reler: RELER.has(p.code) };
}
