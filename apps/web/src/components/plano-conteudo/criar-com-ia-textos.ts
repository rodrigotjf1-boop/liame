import {
  type ContentPlanItem,
  type ContentPlanItemMediaCreateResponse,
  type EditContentPlanItemResponse,
  MEDIA_CREATE_PROMPT_MAX,
  type MediaCreateEstimate,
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
// e a estimativa): a tela não promete o que o servidor não faz. Funções puras.

export type AiCreate = NonNullable<ContentPlanItem['ai_create']>;
export type OpcoesDaCriacao = ContentPlanItemMediaCreateResponse;

/** A criação que ainda vai mudar sozinha (a mesma lista do servidor, `conteudo/criar-do-zero.ts`): a tela lê o plano de novo. */
export const CRIACAO_EM_CURSO: readonly string[] = ['na_fila', 'fazendo', 'quadros', 'tirando', 'conferir', 'conferindo'];
export const PEDIDO_DA_CRIACAO_MAX = MEDIA_CREATE_PROMPT_MAX;

export const NOME_DO_PROVEDOR: Readonly<Record<MediaCreateProvider, string>> = { google: 'Google', openai: 'OpenAI' };

/** O nome comercial do modelo (o id do provedor fica no Pro). */
const NOME_DO_MODELO: Readonly<Record<string, string>> = {
  'gemini-nano-banana-3': 'Nano Banana 3',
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

/** O custo que a mídia criada teve (`ai_create.cost_usd_micros`: o pedido do Criativo, o gerador e a conferência). */
export function custoDaCriada(c: Pick<AiCreate, 'cost_usd_micros' | 'provider'>): string {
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

export function situacaoDaCriacao(c: AiCreate): SituacaoDaCriacao {
  const img = c.kind === 'imagem';
  const oQue = img ? 'a imagem' : 'o vídeo';
  const tentaDeNovo = c.reason ? ` Da última vez, ${motivoDaCriacao(c.reason)}; a IA tenta de novo em alguns minutos.` : '';
  switch (c.status) {
    case 'na_fila':
      return { rotulo: 'Na fila da IA', classe: 'st--espera', frase: `O Criativo escreve o pedido, o ${NOME_DO_PROVEDOR[c.provider]} cria ${oQue} e o Compliance confere antes de chegar aqui.${tentaDeNovo}`, emCurso: true };
    case 'fazendo':
      return { rotulo: img ? 'Criando a imagem' : 'Criando o vídeo', classe: 'st--trabalhando', frase: img ? 'Leva alguns segundos; o resultado aparece aqui.' : 'Leva até alguns minutos; o resultado aparece aqui.', emCurso: true };
    case 'quadros':
    case 'tirando':
    case 'conferir':
    case 'conferindo':
      return { rotulo: 'O Compliance está conferindo', classe: 'st--trabalhando', frase: `${img ? 'A imagem chegou' : 'O vídeo chegou'}; o Compliance da mídia criada confere ${img ? 'a imagem' : 'os quadros do vídeo'} antes de ${img ? 'ela' : 'ele'} chegar a você.`, emCurso: true };
    case 'feita':
      return { rotulo: 'Criado com IA', classe: 'st--ia', frase: `${img ? 'A imagem está pronta' : 'O vídeo está pronto'}: use, crie outr${img ? 'a' : 'o'} ou deixe de lado. Nada sai sem a sua aprovação.`, emCurso: false };
    case 'usada':
      return { rotulo: 'No item', classe: 'st--ia', frase: `${img ? 'A imagem criada entrou' : 'O vídeo criado entrou'} no item e sai marcad${img ? 'a' : 'o'} como IA no Instagram.`, emCurso: false };
    case 'deixada':
      return { rotulo: 'Deixada de lado', classe: 'st--neutro', frase: `O item ficou com a mídia de antes, e ${oQue} criad${img ? 'a' : 'o'} saiu.`, emCurso: false };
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
]);

/** A recusa de "Criar" e de "Usar esta imagem": no campo do pedido (`prompt`), ou na parte da criação da gaveta. */
export function erroDaCriacao(p: Problema): { texto: string; noCampo: boolean; reler: boolean } {
  if (p.code === 'plano-mudou') return { texto: 'O calendário mudou desde que você abriu: a página leu de novo. Confira o item e tente de novo.', noCampo: false, reler: true };
  const doCampo = p.status === 422 ? (p.errors ?? []).find((e) => e.path === 'prompt') : undefined;
  if (doCampo) return { texto: doCampo.message, noCampo: true, reler: false };
  const texto = p.status >= 500 && p.trace_id ? `${p.detail ?? p.title} Código de rastreio: ${p.trace_id}` : (p.detail ?? p.errors?.[0]?.message ?? p.title);
  return { texto, noCampo: false, reler: RELER.has(p.code) };
}
