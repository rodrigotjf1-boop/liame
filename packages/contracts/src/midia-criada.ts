import { z } from 'zod';

// Criar a imagem e o vídeo do zero pela chave de IA da empresa (A7, W15d; `plano-a7.md`; os limites L1 a L6 do
// `plano-conteudo.md` §18; protótipo P52, "Criar a imagem com IA" e "Criar o vídeo com IA"). Só no item do plano SEM
// produto: a IA cria fundo, textura, cenário ou a arte da data. O produto à venda vem sempre da foto real da loja, e a IA
// não inventa pessoa (L1 e L2). A mídia criada leva o selo e sai marcada como IA no Instagram (L3), e nada sai sem a
// aprovação da pessoa. O Google e a OpenAI só criam com a rota da tarefa ativa: até os evals passarem, "Em avaliação".
// Desde a W15g (D-A7-126), sem a chave da empresa conferida, a criação também sai pela franquia do DMS Graph, e a mídia
// criada leva o símbolo de IA no canto, que a pessoa tira (`simbolo-de-ia.ts`).

export const MEDIA_CREATE_KINDS = ['imagem', 'video'] as const;
export type MediaCreateKind = (typeof MEDIA_CREATE_KINDS)[number];

export const MEDIA_CREATE_PROVIDERS = ['google', 'openai'] as const;
export type MediaCreateProvider = (typeof MEDIA_CREATE_PROVIDERS)[number];

/** Quem cria cada tipo: a imagem no Google ou na OpenAI; o vídeo só no Google (a API do Sora acabou em 24/09/2026). */
export const MEDIA_CREATE_PROVIDERS_OF: Readonly<Record<MediaCreateKind, readonly MediaCreateProvider[]>> = {
  imagem: ['google', 'openai'],
  video: ['google'],
};

/** Os formatos do item em que cada tipo vale: a imagem na foto do feed e no Story; o vídeo no Reels. */
export const MEDIA_CREATE_FORMATS: Readonly<Record<MediaCreateKind, readonly string[]>> = {
  imagem: ['foto', 'story'],
  video: ['reels'],
};

/**
 * O tipo da mídia criada para o formato do item; nulo no formato que não cria. O carrossel só cria pelo plano (PC20;
 * D-PC-87): a imagem do fundo dos cartões, que o código escreve por cima. Na gaveta (a criação pedida pela pessoa), ele
 * segue sem criar. A mesma regra no plano que põe na fila, no worker que cria e na rota da pessoa (V74; ERR-318).
 */
export function tipoDaCriacao(formato: string, peloPlano = false): MediaCreateKind | null {
  if (formato === 'carrossel') return peloPlano ? 'imagem' : null;
  return (MEDIA_CREATE_KINDS.find((k) => MEDIA_CREATE_FORMATS[k].includes(formato)) as MediaCreateKind | undefined) ?? null;
}

/** Os pilares do item que mostram o produto à venda: neles a IA nunca cria a mídia (L1). */
export const PILARES_DO_PRODUTO = ['produto', 'oferta'] as const;

/** O tamanho da imagem (o lado maior): 1K ou 2K. */
export const MEDIA_CREATE_SIZES = ['1K', '2K'] as const;
export type MediaCreateSize = (typeof MEDIA_CREATE_SIZES)[number];

/**
 * A duração do vídeo, em segundos, sempre em 720p: o vídeo volta dentro da resposta do Google, e acima de 4 MB a página
 * pede a entrega por endereço, que guarda o vídeo no Google (lido em 11/12/2026). 1080p e 4K ficam de fora; a rodada paga
 * confere que 8 segundos em 720p cabem [NC].
 */
export const MEDIA_CREATE_SECONDS = [4, 6, 8] as const;
export type MediaCreateSeconds = (typeof MEDIA_CREATE_SECONDS)[number];
export const MEDIA_CREATE_RESOLUTION = '720p' as const;

/** Quantas vezes o item pode criar ("Criar outra" conta de novo). */
export const MEDIA_CREATE_ITEM_MAX = 3;
/** O pedido da pessoa para a mídia criada, como o "Pedido para a IA nesta mídia" do P52. */
export const MEDIA_CREATE_PROMPT_MAX = 200;

const COMIDA_OU_BEBIDA =
  '(queijo|cheddar|bacon|carnes?|frango|hamb[uú]rgueres|hamb[uú]rguer|burgers?|p[aã]es|p[aã]o|molhos?|saladas?|alface|tomates?|cebolas?|picles|ovos?|batatas?|fritas?|recheios?|por[cç][oõ]es|por[cç][aã]o|ingredientes?|comidas?|produtos?|pratos?|lanches?|bebidas?|sobremesas?|pizzas?|sushis?|doces?|bolos?|sorvetes?|a[cç]a[ií]|cervejas?|chopps?|refrigerantes?|sucos?|vinhos?|caf[eé]s?|drinks?|drinques?|coquet[eé]is|coquetel|card[aá]pio)';
const PRODUTO = new RegExp(`\\b${COMIDA_OU_BEBIDA}\\b`, 'i');
const TEXTO = /\b(escrev\w*|escrit[oa]s?|textos?|frases?|letras?|letreiros?|palavras?|legendas?|t[ií]tulos?|pre[cç]os?|promo[cç][aã]o|promo[cç][oõ]es|descontos?|ofertas?|logos?|logotipos?|marcas? d.?[aá]gua|n[uú]meros?)\b/i;
const PESSOA = /\b(pessoas?|gente|modelos?|clientes?|mulher(es)?|homem|homens|crian[cç]as?|beb[eê]s?|m[aã]os?|rostos?|gar[cç]o(m|ns|nete)|cozinheir[oa]s?|chefs?|fam[ií]lias?|amigos?|casal)\b/i;

export type ProblemaDoPedidoDaCriacao = { code: 'pedido-com-produto' | 'pedido-texto-na-arte' | 'pedido-com-pessoa'; frase: string };

/**
 * O pedido que não pode ir à mídia criada: a mesma regra na tela, na rota, no pedido que o Criativo escreve ao gerador e
 * no eval (V74). Comida e bebida (o produto vem da foto real, L1), texto (a legenda do post leva o texto) e pessoa (L2).
 * Não pega tudo: o Compliance da mídia criada olha a imagem (ou os quadros do vídeo) antes de ela chegar à pessoa.
 */
export function problemaDoPedidoDaCriacao(texto: string): ProblemaDoPedidoDaCriacao | null {
  if (PRODUTO.test(texto)) return { code: 'pedido-com-produto', frase: 'A IA não cria comida, bebida nem produto: o produto vem sempre da foto real. Peça fundo, textura, cenário ou a arte da data.' };
  if (TEXTO.test(texto)) return { code: 'pedido-texto-na-arte', frase: 'A mídia criada não leva texto, preço nem logotipo. Para isso, use a legenda do post.' };
  if (PESSOA.test(texto)) return { code: 'pedido-com-pessoa', frase: 'A IA não cria pessoas, mãos nem rostos.' };
  return null;
}

/**
 * A estimativa de uma opção antes de criar (Termos 10.2): o preço do provedor lido em 11/12/2026. `exact` falso quando a
 * página do provedor não dá o preço por imagem (a OpenAI): o valor é o teto da rota, e a fatura diz o real.
 */
export const MediaCreateEstimate = z.strictObject({
  size: z.enum(MEDIA_CREATE_SIZES).nullable(),
  seconds: z.int().min(1).max(15).nullable(),
  usd_micros: z.int().min(0),
  exact: z.boolean(),
});
export type MediaCreateEstimate = z.infer<typeof MediaCreateEstimate>;

/** A duração aceita (`MEDIA_CREATE_SECONDS`), para o pedido e a resposta. */
export const SegundosDaCriacao = z.int().refine((s) => (MEDIA_CREATE_SECONDS as readonly number[]).includes(s), { message: 'duração fora da lista' });

export const MediaCreateOption = z.strictObject({
  provider: z.enum(MEDIA_CREATE_PROVIDERS),
  /** O modelo da rota (o id do provedor): a tela mostra o nome comercial dele. */
  model: z.string().max(100),
  /**
   * Pode criar agora: a rota da tarefa ativa (senão `em_avaliacao`), a chave da empresa conferida no provedor (senão
   * `sem_chave` ou `chave_caiu`) e o teto próprio da chave abaixo de 100% (senão `teto`).
   */
  available: z.boolean(),
  reason: z.enum(['em_avaliacao', 'sem_chave', 'chave_caiu', 'teto']).nullable(),
  estimates: z.array(MediaCreateEstimate).max(6),
});
export type MediaCreateOption = z.infer<typeof MediaCreateOption>;

/**
 * De onde sai a criação (A7, W15g; D-A7-126 e D-A7-128): `chave`, a chave de IA da empresa no provedor (a W15d); `graph`,
 * a franquia do DMS Graph. A escolha é por item, na hora de criar, e fica gravada; a chave que cai nunca troca calada para
 * o Graph (D-A7-129).
 */
export const MEDIA_CREATE_SOURCES = ['chave', 'graph'] as const;
export type MediaCreateSource = (typeof MEDIA_CREATE_SOURCES)[number];

/** O provedor gravado na criação pelo Graph: o Graph cria no Google (os modelos Gemini, base §11). */
export const MEDIA_CREATE_GRAPH_PROVIDER: MediaCreateProvider = 'google';

/** Um código curto da resposta (texto, não lista: a lista cresce sem quebrar quem lê, ERR-015). */
const CodigoCurto = z
  .string()
  .regex(/^[a-z][a-z0-9_]*$/)
  .max(60);

/**
 * A opção do DMS Graph para a tela (P54): o modelo da rota do Graph (mesmo em rascunho), se o servidor deixa pedir agora e
 * por quê não (`em_avaliacao`, `desligado` — a função do Graph ou o servidor sem o DMS ID —, `sem_conexao`, `sem_permissao`
 * — a ligação sem `imagens.criar` ou `videos.criar`) e se quem pede pode liberar a criação no Graph (`contas.conectar`). A
 * franquia do mês não vem aqui (ela é lida no Graph, em `GET /v1/dms-graph`): a tela decide o que cabe com
 * `cabeNaFranquiaDoGraph`, e a recusa do Graph na hora de criar é quem decide de verdade (D-A7-131).
 */
export const MediaCreateGraphOption = z.strictObject({
  model: z.string().max(100),
  available: z.boolean(),
  reason: CodigoCurto.nullable(),
  can_release: z.boolean(),
});
export type MediaCreateGraphOption = z.infer<typeof MediaCreateGraphOption>;

/** O que a franquia do Graph diz de uma criação (D-A7-131 e D-A7-133). */
export type CabeNaFranquia = 'cabe' | 'sem_leitura' | 'sem_liberar' | 'acabou' | 'nao_cabe';

/**
 * A franquia do mês cabe nesta criação? Sem a leitura, `sem_leitura` (a tela não marca; a recusa na hora decide). O total
 * zero é a franquia que a DMS ainda não liberou; sem nada sobrando, acabou; o vídeo mais longo que o que resta não cabe
 * (as durações mais curtas podem caber). A imagem conta 1; o vídeo, os segundos. A mesma regra na tela e nos testes (V74).
 */
export function cabeNaFranquiaDoGraph(kind: MediaCreateKind, seconds: number | null, quota: { used: number; total: number } | null): CabeNaFranquia {
  if (!quota) return 'sem_leitura';
  if (quota.total === 0) return 'sem_liberar';
  const resta = Math.max(0, quota.total - quota.used);
  if (resta <= 0) return 'acabou';
  const precisa = kind === 'imagem' ? 1 : (seconds ?? Math.min(...MEDIA_CREATE_SECONDS));
  return precisa > resta ? 'nao_cabe' : 'cabe';
}

/**
 * O que o item pode criar (P52, a gaveta "Criar a imagem com IA"): `pronto`, ou o motivo de não poder (`desligada`: a
 * função `criacao_ia` ou a `chave_ia`; `item_fora`: o item com produto, de pilar do produto, de formato sem criação ou fora
 * do calendário). As opções vêm mesmo "Em avaliação", para a tela dizer o preço e o porquê.
 */
export const ContentPlanItemMediaCreateResponse = z.strictObject({
  state: z.enum(['pronto', 'desligada', 'item_fora']),
  reason: z.string().max(60).nullable(),
  kind: z.enum(MEDIA_CREATE_KINDS).nullable(),
  options: z.array(MediaCreateOption).max(4),
  requests_used: z.int().min(0),
  requests_max: z.int().min(0),
  /**
   * A mídia criada que espera "Usar esta imagem" (`ai_create.status` `feita`), para a tela mostrar: a miniatura da imagem
   * ou o próprio vídeo, por um endereço que vale 5 minutos. Ela fica fora de Fotos; só quem vê as Fotos recebe o endereço.
   * Nula sem mídia esperando. Opcional: a resposta de antes não traz.
   */
  preview: z
    .strictObject({
      media_id: z.uuid(),
      kind: z.enum(MEDIA_CREATE_KINDS),
      url: z.string().min(1).max(4000),
      /**
       * A mídia sai com o símbolo de IA (A7, W15g; D-A7-137): o endereço é o da cópia com o símbolo; falso, o do original.
       * Opcional: a resposta de antes da W15g não traz.
       */
      mark: z.boolean().optional(),
      /** A fonte da criação (`chave` ou `graph`). Opcional: a resposta de antes da W15g não traz. */
      source: CodigoCurto.optional(),
    })
    .nullable()
    .optional(),
  /**
   * A opção do DMS Graph (A7, W15g; P54), ao lado das opções pela chave: nula quando o Graph não serve a esta empresa (a
   * função do Graph desligada, ou o servidor sem o DMS ID). Opcional: a resposta de antes da W15g não traz.
   */
  graph: MediaCreateGraphOption.nullable().optional(),
  /** O padrão de Minha marca (D-A7-137): a mídia criada sai com o símbolo de IA. Opcional: a resposta de antes não traz. */
  mark_default: z.boolean().optional(),
});
export type ContentPlanItemMediaCreateResponse = z.infer<typeof ContentPlanItemMediaCreateResponse>;

/** O padrão do símbolo de IA em Minha marca (A7, W15g; D-A7-137): "Pôr o símbolo de IA na mídia criada do zero". */
export const BrandAiMarkQuery = z.strictObject({ brand_id: z.uuid() });
export type BrandAiMarkQuery = z.infer<typeof BrandAiMarkQuery>;

export const BrandAiMarkResponse = z.strictObject({
  brand_id: z.uuid(),
  enabled: z.boolean(),
  /** Quem pede pode mudar o padrão (`dossie.editar`). */
  can_edit: z.boolean(),
  /** A criação com IA está ligada na empresa (`criacao_ia`): sem ela, a tela não mostra o ajuste (ele não vale para nada). */
  offered: z.boolean(),
});
export type BrandAiMarkResponse = z.infer<typeof BrandAiMarkResponse>;

export const UpdateBrandAiMarkRequest = z.strictObject({ brand_id: z.uuid(), enabled: z.boolean() });
export type UpdateBrandAiMarkRequest = z.infer<typeof UpdateBrandAiMarkRequest>;
