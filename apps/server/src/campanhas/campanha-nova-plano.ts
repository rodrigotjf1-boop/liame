import { captionWordSpans, instagramKindForCampaign, MediaConfirmation, type NewCampaignInstagramKind } from '@liame/contracts';
import { z } from 'zod';
import { REGRAS } from '../links/construtor.js';
import {
  bebidasAlcoolicas,
  CHAVES_DA_CLAUSULA,
  type ChaveDaClausula,
  CLAUSULAS,
  REGRAS_DE_ANUNCIO_VERSAO,
  TEXTO_VISIVEL_NO_FEED,
  terminaNaClausula,
  textoComClausula,
  unidadesNaOferta,
} from '../policy/anuncio.js';
import { recusaDaPromocao } from '../policy/promocao.js';
import { BairroDaCampanha, bairrosEscritos, lugaresDoRaio, lugaresDosBairros, MAXIMO_DE_BAIRROS } from './bairros-da-campanha.js';
import { faixaPassa } from './faixa-da-bebida.js';

// A campanha nova na Meta, criada pausada (A4, X5, parte 1; P10 aprovado em 05/10/2026; D-A4-31, D-A4-35, D-A4-40 e
// D-A4-41). A peça de texto aprovada em Criativos, com a foto ou o vídeo da loja, vira um pedido de criar a campanha, o
// conjunto e o anúncio na Meta, tudo pausado; ativar é outro pedido. Aqui ficam as partes puras: o estado que o pedido
// guarda (o que a pessoa aprova), o plano da ferramenta `campanha_criar` e os parâmetros de cada objeto na Meta, pela
// referência oficial reconferida em 11/11/2026 (base de conhecimento §2.1). Sem rede e sem banco.

/** O recurso do pedido: `campanha_nova:<id>`, a campanha nova do Liame (`ad_campaign_new`). */
export const recursoDaCampanhaNova = (id: string): string => `campanha_nova:${id}`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** O id da campanha nova no recurso do pedido, ou nulo quando o recurso é outro. */
export function campanhaNovaDoRecurso(resourceId: string): string | null {
  const m = /^campanha_nova:(.+)$/.exec(resourceId);
  return m && UUID.test(m[1]!) ? m[1]! : null;
}

/**
 * Os objetivos: pedidos pelo cardápio, conversas no WhatsApp e, da R6 do plano da região (D-RG-48), ser conhecido no
 * raio (alcance) e seguidores no Instagram. Alcance e seguidores são do topo do funil: somados, até 25% do teto do mês.
 */
export const OBJETIVOS_DA_CAMPANHA_NOVA = ['cardapio', 'whatsapp', 'alcance', 'seguidores'] as const;
export type ObjetivoDaCampanhaNova = (typeof OBJETIVOS_DA_CAMPANHA_NOVA)[number];
/** Os objetivos do topo do funil, que dividem até 25% do teto do mês (D-RG-49). */
export const OBJETIVOS_DO_TOPO: readonly ObjetivoDaCampanhaNova[] = ['alcance', 'seguidores'];
export const PARTE_DO_TOPO_NO_MES = 0.25;
/** O objetivo que leva ao cardápio (o link é o do cardápio da loja). */
export const levaAoCardapio = (o: ObjetivoDaCampanhaNova): boolean => o === 'cardapio' || o === 'alcance';
/** A frequência do alcance (D-RG-51): no máximo 2 vezes por pessoa a cada 7 dias. */
export const FREQUENCIA_DO_ALCANCE = { event: 'IMPRESSIONS', interval_days: 7, max_frequency: 2 } as const;
/** Abaixo disto, a Meta não entrega bem no raio: o pedido não é criado (D-RG-50). */
export const PUBLICO_MINIMO_NO_RAIO = 1000;

export const SituacaoDaCampanhaNova = z.enum(['pedida', 'criando', 'criada', 'nao_criada', 'cancelada']);
export type SituacaoDaCampanhaNova = z.infer<typeof SituacaoDaCampanhaNova>;

const Dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/**
 * A regra do cupom exclusivo como o contrato de cupons cria (§3.3; `RegraDoCupom` em `actions/regem-cupom.ts`), e o que
 * mais o pedido guarda: a loja do Regem (a conta conectada) e o cupom da oferta de onde veio o desconto (D-PC-61).
 */
export const RegraDoCupomExclusivo = z.object({
  codigo: z.string().regex(/^[A-Z0-9]{4,20}$/),
  nome: z.string().min(1).max(80),
  tipo: z.enum(['percentual', 'valor', 'frete_gratis']),
  percentual: z.string().regex(/^\d{1,3}\.\d{2}$/).optional(),
  valor_centavos: z.number().int().positive().optional(),
  teto_desconto_centavos: z.number().int().positive().optional(),
  pedido_minimo_centavos: z.number().int().positive().optional(),
  valido_de: Dia,
  valido_ate: Dia,
  condicoes: z.object({ max_por_cliente: z.number().int().positive() }).optional(),
});
export const CupomDoEstado = z.object({
  codigo: z.string().regex(/^[A-Z0-9]{4,20}$/),
  regra: RegraDoCupomExclusivo,
  loja: z.string().regex(UUID),
  origem: z.string().min(1).max(60),
});
export type CupomDoEstado = z.infer<typeof CupomDoEstado>;

/**
 * O cupom como a coluna `coupon` guarda (0187): o código, a regra, a conta do Regem da loja e o cupom da oferta. A leitura
 * da campanha nova o põe no estado (`cupom`) e na resposta.
 */
export const CupomDaCampanhaNova = z.object({
  code: z.string().regex(/^[A-Z0-9]{4,20}$/),
  rule: RegraDoCupomExclusivo,
  account_id: z.string().regex(UUID),
  source: z.object({ code: z.string().min(1).max(60), coupon_id: z.string().regex(UUID) }),
});
export type CupomDaCampanhaNova = z.infer<typeof CupomDaCampanhaNova>;

/**
 * O estado do pedido: o que a pessoa vê e aprova (a peça, a mídia, quem assina, a loja e o raio, a verba e o fim). O
 * plano e o hash dele saem daqui; o que o Liame já criou na Meta fica na linha da campanha nova, fora do estado.
 */
export const EstadoDaCampanhaNova = z.object({
  campanha: z.string().regex(UUID),
  marca: z.string().regex(UUID),
  nome: z.string().min(1).max(80),
  objetivo: z.enum(OBJETIVOS_DA_CAMPANHA_NOVA),
  /**
   * A peça aprovada; nula na campanha a partir de um post do Instagram (A4, X5, parte 6, D-A4-46; PC9, parte 1: o texto
   * é a legenda do post).
   */
  peca: z
    .object({
      id: z.string().regex(UUID),
      versao: z.number().int().min(1),
      titulo: z.string().min(1).max(60),
      texto: z.string().min(1).max(400),
      botao: z.enum(['pedir_agora', 'ver_cardapio', 'enviar_mensagem']),
    })
    .nullable(),
  /**
   * A foto ou o vídeo de Fotos, ou o post já publicado no Instagram (o id dele e a legenda, como estão): o Reels (X5,
   * parte 6, no formato de antes, que os pedidos já guardados têm) ou, desde a PC9, parte 1, a foto e o carrossel (`post`,
   * com o formato). A capa e a miniatura ficam de fora: o endereço delas vence, e o estado aprovado não pode mudar sozinho.
   */
  midia: z.union([
    z.object({ id: z.string().regex(UUID), tipo: z.enum(['foto', 'video']), arquivo: z.string().min(1) }),
    z.object({ id: z.string().regex(/^[0-9]{1,40}$/), tipo: z.literal('reels'), legenda: z.string().max(2200) }),
    z.object({ id: z.string().regex(/^[0-9]{1,40}$/), tipo: z.literal('post'), formato: z.enum(['foto', 'carrossel']), legenda: z.string().max(2200) }),
  ]),
  pagina: z.object({ id: z.string().min(1), nome: z.string() }),
  instagram: z.object({ id: z.string().min(1), nome: z.string() }).nullable(),
  /** A estimativa de público da Meta no raio quando a pessoa pediu (R6, D-RG-50); nula quando a Meta não estimou. */
  publico: z.object({ de: z.number().int().nonnegative(), ate: z.number().int().nonnegative() }).nullable().optional(),
  loja: z.object({ id: z.string().regex(UUID), nome: z.string(), latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) }),
  /** O raio em volta da loja; nulo na campanha por bairros (R6, parte 3): um ou outro. */
  raio_km: z.number().min(1).max(15).nullable(),
  /** Os bairros da campanha por bairros (R6, parte 3; D-RG-53 e D-RG-54); ausente ou nulo na campanha com raio. */
  bairros: z.array(BairroDaCampanha).min(1).max(MAXIMO_DE_BAIRROS).nullable().optional(),
  verba_diaria_micros: z.number().int().positive(),
  moeda: z.string().min(3).max(3),
  fim: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  fuso: z.string().min(1),
  link: z.string().url().nullable(),
  situacao: SituacaoDaCampanhaNova,
  /** Ativada pelo Liame (A4, X5, parte 3): a campanha, o conjunto e o anúncio rodando na Meta. */
  ativa: z.boolean(),
  /**
   * A campanha nasceu de uma sugestão do plano de conteúdo (PC9, parte 2; D-PC-65): a sugestão, o tipo, o porquê em código e
   * em palavras e a hora da leitura, como estavam no pedido. Ausente no pedido de sempre: a chave só entra com a origem, e o
   * estado (e o hash) dos pedidos de antes não muda.
   */
  origem: z
    .object({ sugestao: z.string().regex(UUID), tipo: z.string().min(1).max(60), motivo: z.string().min(1).max(60), porque: z.string().max(4000), lido_em: z.string().nullable() })
    .optional(),
  /**
   * O cupom exclusivo da campanha do destaque (PC9, parte 3; D-PC-61): o código, a regra como o contrato de cupons cria (o
   * mesmo desconto do cupom da oferta, `origem`, de hoje até o fim da campanha) e a loja do Regem. A pessoa aprova o cupom
   * junto com a campanha; ele só é criado depois da aprovação, antes de a campanha nascer na Meta, e vai no link do anúncio.
   * Ausente sem o cupom: a chave só entra com ele, e o estado (e o hash) dos pedidos de antes não muda.
   */
  cupom: CupomDoEstado.optional(),
  /**
   * A peça de bebida alcoólica (A4, X10, parte c; D-A4-51 a D-A4-54; P53): a frase da cláusula da versão da peça (a que o
   * código pôs no fim do texto e põe na faixa da foto) e o que a pessoa confirmou sobre a foto (`so_a_bebida_da_oferta`).
   * Ausente na peça de sempre: a chave só entra com a cláusula, e o estado (e o hash) dos pedidos de antes não muda.
   */
  bebida: z.object({ clausula: z.enum(CHAVES_DA_CLAUSULA), confirmacao: MediaConfirmation.nullable() }).optional(),
});
export type EstadoDaCampanhaNova = z.infer<typeof EstadoDaCampanhaNova>;

/**
 * A origem da campanha que nasceu de uma sugestão do plano (PC9, parte 2; D-PC-65), como a coluna `origin` guarda: a
 * sugestão, o tipo e o porquê dela (a frase, a fonte, o número e a hora da leitura), quem usou e quando. Congelada no pedido.
 */
export const OrigemDaCampanha = z.object({
  suggestion_id: z.string().regex(UUID),
  suggestion_kind: z.string().min(1).max(60),
  reason: z.string().min(1).max(60),
  why: z.string().max(4000),
  source: z.string().max(1000),
  value: z.number().nullable(),
  read_at: z.string().nullable(),
  used_by: z.string().regex(UUID).nullable(),
  used_at: z.string(),
});
export type OrigemDaCampanha = z.infer<typeof OrigemDaCampanha>;

export type PlanoDaCampanhaNova = { ok: true; desejado: EstadoDaCampanhaNova } | { ok: false; motivo: string };

// ------------------------------------------------------------ o post do Instagram (X5, parte 6; PC9, parte 1)

/**
 * Os tipos de post do Instagram que viram campanha nova (a mesma lista do contrato, `NEW_CAMPAIGN_INSTAGRAM_KINDS`): o
 * Reels, a foto e o carrossel. O guia "Use Posts as Instagram Ads" da Meta (lido em 30/11/2026, v27.0) aceita o post do
 * feed com uma foto, um vídeo, um carrossel ou um Reels e o Story ativo, e recusa o post do Instagram TV. Ficam de fora:
 * o vídeo do feed (`video`: a leitura não o separa do post do Instagram TV, que a Meta recusa) e o Story (a leitura de
 * "Do seu Instagram" não o guarda: ele some em 24 horas e não está no perfil).
 */
export type TipoDoPost = NewCampaignInstagramKind;
export const tipoQueViraAnuncio = instagramKindForCampaign;

/** O tipo do post no estado do pedido: o Reels no formato de antes; a foto e o carrossel em `post`, com o formato. */
export function tipoDoPostNoEstado(midia: EstadoDaCampanhaNova['midia']): TipoDoPost | null {
  if (midia.tipo === 'reels') return 'reels';
  if (midia.tipo === 'post') return midia.formato;
  return null;
}

/**
 * As palavras do post em cada frase, com o gênero dele (V121: o artigo vai junto com o nome): "o Reels", "a foto", "o
 * carrossel"; e o que usar quando a Meta não deixa o post virar anúncio (o mesmo formato vindo de Fotos, por Criativos).
 */
export const PALAVRAS_DO_POST: Record<TipoDoPost, { o: string; este: string; outro: string }> = {
  reels: { o: 'o Reels', este: 'este Reels', outro: 'Use um vídeo de Fotos.' },
  foto: { o: 'a foto', este: 'esta foto', outro: 'Use uma foto de Fotos, numa peça de Criativos.' },
  carrossel: { o: 'o carrossel', este: 'este carrossel', outro: 'Use uma foto de Fotos, numa peça de Criativos.' },
};

/** A primeira letra em maiúscula ("O Reels", "A foto"). */
export const comMaiuscula = (t: string): string => t.charAt(0).toLocaleUpperCase('pt-BR') + t.slice(1);

/**
 * A legenda do post que cita bebida alcoólica (D-A4-59, a parte 0 do anúncio de bebida, aprovada pelo dono em
 * 07/12/2026): o anúncio a partir de um post usa a legenda como está, sem lugar para a cláusula de advertência, e o post
 * não vira anúncio, com o anúncio de bebida ligado ou não. O mesmo detector do Criativo (`policy/anuncio.ts`, D-A4-34).
 * Nulo quando a legenda não cita; senão, o motivo em código e as palavras achadas (o `ad_block` do contrato). Desde a
 * X10 (P53), também as palavras de mais de uma unidade ou de excesso da mesma legenda ("em dobro"; o detector da oferta
 * de bebida, D-A4-52), para a tela dizer que elas também barram, e a versão das regras de anúncio que leu a legenda.
 */
export function bloqueioDaLegenda(
  legenda: string | null | undefined,
): { reason: 'legenda_com_bebida'; words: string[]; units: string[]; rules_version: number } | null {
  const texto = legenda ?? '';
  const palavras = bebidasAlcoolicas(texto);
  if (!palavras.length) return null;
  return { reason: 'legenda_com_bebida', words: palavras.slice(0, 20), units: unidadesNaOferta(texto).slice(0, 20), rules_version: REGRAS_DE_ANUNCIO_VERSAO };
}

/**
 * O motivo em palavras, com o tipo do post (V121) e as palavras como foram escritas na legenda, na ordem em que aparecem
 * (até 5): "Este Reels não vira anúncio: a legenda cita bebida alcoólica (“Chope”). O anúncio a partir de um post…".
 */
export function legendaComBebida(tipo: TipoDoPost | null, legenda: string, palavras: readonly string[]): string {
  const escritas = new Map<string, string>();
  for (const t of captionWordSpans(legenda, palavras)) if (!escritas.has(t.word)) escritas.set(t.word, legenda.slice(t.start, t.end));
  const citadas = [...(escritas.size ? escritas.values() : palavras)]
    .slice(0, 5)
    .map((p) => `“${p}”`)
    .join(', ');
  const este = tipo ? PALAVRAS_DO_POST[tipo].este : 'este post';
  return `${comMaiuscula(este)} não vira anúncio: a legenda cita bebida alcoólica (${citadas}). O anúncio a partir de um post usa a legenda como está, sem lugar para a cláusula de advertência.`;
}

/**
 * A recusa do pedido sem a confirmação de que a mídia não mostra bebida alcoólica (D-A4-59; as palavras do P53): a foto
 * ou o vídeo de Fotos, o post do Instagram (com o gênero dele, V121) ou a mídia de cada criativo do teste. Também a foto
 * da campanha nova no Google, desde a X10 (`campanhas-google.service.ts`). A tela diz o mesmo antes de mandar
 * (`campanha-nova-textos.ts`, `teste-de-criativo-textos.ts` e `campanha-google-textos.ts`).
 */
export function semConfirmacaoDaMidia(midia: 'foto' | 'video' | 'criativos', post: TipoDoPost | null = null): string {
  if (post) return `Confirme o que ${PALAVRAS_DO_POST[post].o} mostra. Se ${post === 'foto' ? 'ela' : 'ele'} mostra bebida, escolha outro post.`;
  if (midia === 'criativos') return 'Confirme o que a foto ou o vídeo de cada criativo mostra. Se algum mostra bebida, escolha outra foto ou outro vídeo.';
  if (midia === 'video') return 'Confirme o que o vídeo mostra. Se ele mostra bebida, escolha outro vídeo.';
  return 'Confirme o que a foto mostra. Se ela mostra bebida, escolha outra foto.';
}

/**
 * A recusa do pedido da peça de bebida sem a confirmação da foto (D-A4-53; as palavras do P53): a pessoa confirma que a
 * foto mostra só a bebida da oferta, sem ninguém bebendo e sem pessoa que pareça ter menos de 25 anos. A tela diz o mesmo.
 */
export const SEM_CONFIRMACAO_DA_BEBIDA = 'Confirme o que a foto mostra. O Liame não reconhece pessoas nem bebidas na foto.';

/**
 * O plano da ferramenta `campanha_criar`: a campanha nova pedida vira criada (pausada). O que já foi criado, recusado
 * ou cancelado não volta a ser pedido. Função pura.
 */
export function planoDaCampanhaNova(before: unknown): PlanoDaCampanhaNova {
  const lido = EstadoDaCampanhaNova.safeParse(before);
  if (!lido.success) return { ok: false, motivo: 'Esta ferramenta é para uma campanha nova do Liame.' };
  const e = lido.data;
  if (e.situacao === 'criada') return { ok: false, motivo: 'Esta campanha nova já foi criada na Meta, pausada.' };
  if (e.situacao === 'cancelada') return { ok: false, motivo: 'Esta campanha nova foi cancelada.' };
  if (e.situacao === 'nao_criada') return { ok: false, motivo: 'Esta campanha nova não foi criada: peça de novo pela peça.' };
  if (levaAoCardapio(e.objetivo) !== (e.link !== null)) return { ok: false, motivo: 'O destino da campanha não bate com o objetivo.' };
  if ((e.raio_km === null) === !e.bairros?.length) return { ok: false, motivo: 'Quem vê a campanha é o raio em volta da loja ou os bairros: um dos dois.' };
  if (e.objetivo === 'seguidores' && !e.instagram) return { ok: false, motivo: 'Seguidores no Instagram pede o Instagram ligado à Página: conecte o Instagram da marca antes.' };
  // As duas origens (D-A4-46; PC9, parte 1): a peça com a foto ou o vídeo de Fotos, ou o post do Instagram sozinho (o
  // Reels, a foto ou o carrossel; o texto é a legenda dele).
  const post = tipoDoPostNoEstado(e.midia);
  if ((post !== null) !== (e.peca === null)) return { ok: false, motivo: 'A campanha nova tem a peça com a mídia de Fotos, ou só o post do Instagram.' };
  if (post && !e.instagram) return { ok: false, motivo: `${comMaiuscula(PALAVRAS_DO_POST[post].o)} é da conta do Instagram ligada à Página: conecte o Instagram da marca antes.` };
  // O cupom exclusivo (PC9, parte 3; D-PC-61) vai no link do anúncio, para o cliente que clica já chegar com ele no carrinho.
  if (e.cupom && (!e.link || !levaAoCardapio(e.objetivo) || new URL(e.link).searchParams.get('cupom') !== e.cupom.codigo)) {
    return { ok: false, motivo: 'O cupom exclusivo da campanha vai no link do cardápio do anúncio, e o link do pedido não o leva.' };
  }
  // O texto do anúncio (a peça ou a legenda do post): o sorteio sem a autorização, o "grátis se atrasar" e o brinde por
  // avaliação (base §6.5). A legenda foi publicada fora daqui, e o anúncio a usa como está.
  const daPromocao = recusaDaPromocao([e.peca?.titulo, e.peca?.texto, 'legenda' in e.midia ? e.midia.legenda : null]);
  if (daPromocao) return { ok: false, motivo: daPromocao };
  // A peça de bebida (X10; D-A4-53 e D-A4-54): só a foto, para o cardápio, com a confirmação da pessoa, e o que vai à Meta
  // conferido pelos próprios parâmetros. A faixa da foto é conferida no conector, depois de composta.
  const daBebida = conferenciaDaBebida(e, null);
  if (daBebida) return { ok: false, motivo: daBebida };
  return { ok: true, desejado: { ...e, situacao: 'criada' } };
}

/**
 * O plano de ativar (A4, X5, parte 3; D-A4-31): a campanha nova criada e pausada passa a rodar. Gasta a verba diária
 * depois da revisão da Meta; a volta é pausar. Função pura.
 */
export function planoDeAtivar(before: unknown): PlanoDaCampanhaNova {
  const lido = EstadoDaCampanhaNova.safeParse(before);
  if (!lido.success) return { ok: false, motivo: 'Esta ferramenta é para uma campanha nova do Liame.' };
  const e = lido.data;
  if (e.situacao !== 'criada') return { ok: false, motivo: 'A campanha nova ainda não foi criada na Meta: ative depois que ela existir, pausada.' };
  if (e.ativa) return { ok: false, motivo: 'Esta campanha nova já está ativa.' };
  // A campanha de bebida (X10; D-A4-54): o público, o texto, o botão e as melhorias conferidos de novo antes de gastar.
  const daBebida = conferenciaDaBebida(e, null);
  if (daBebida) return { ok: false, motivo: daBebida };
  return { ok: true, desejado: { ...e, ativa: true } };
}

/** O plano de pausar (a volta de ativar): a campanha nova ativa para de rodar e de gastar. Função pura. */
export function planoDePausar(before: unknown): PlanoDaCampanhaNova {
  const lido = EstadoDaCampanhaNova.safeParse(before);
  if (!lido.success) return { ok: false, motivo: 'Esta ferramenta é para uma campanha nova do Liame.' };
  const e = lido.data;
  if (e.situacao !== 'criada' || !e.ativa) return { ok: false, motivo: 'Esta campanha nova não está ativa: não há o que pausar.' };
  return { ok: true, desejado: { ...e, ativa: false } };
}

// ------------------------------------------------------------ os objetos na Meta (D-A4-40)

/** As melhorias automáticas do criativo, todas desligadas (D-A4-31): a lista do guia oficial, lida em 11/11/2026. */
export const MELHORIAS_DO_CRIATIVO = [
  'adapt_to_placement',
  'add_text_overlay',
  'creative_stickers',
  'description_automation',
  'enhance_cta',
  'image_animation',
  'image_background_gen',
  'image_brightness_and_contrast',
  'image_templates',
  'image_text_translation',
  'image_touchups',
  'image_uncrop',
  'inline_comment',
  'media_type_automation',
  'pac_relaxation',
  'product_extensions',
  'reveal_details_over_time',
  'text_optimizations',
  'text_translation',
  'translate_voiceover',
  'video_auto_crop',
  'video_filtering',
  'video_uncrop',
] as const;

/** Os parâmetros que a Meta recebe (os valores compostos já em JSON, como a Graph API lê da consulta). */
export type ParametrosDaMeta = Record<string, string>;

/**
 * A campanha (`POST /act_{id}/campaigns`): o objetivo de cada destino, sem categoria especial, sem verba própria (ela
 * fica no conjunto, sem dividir entre conjuntos) e pausada. "Pedidos pelo cardápio" é Tráfego (vendas pediria o pixel);
 * "conversas no WhatsApp" é Engajamento.
 */
export function parametrosDaCampanha(e: EstadoDaCampanhaNova): ParametrosDaMeta {
  return {
    name: e.nome,
    objective: OBJETIVO_NA_META[e.objetivo],
    status: 'PAUSED',
    buying_type: 'AUCTION',
    special_ad_categories: JSON.stringify([]),
    is_adset_budget_sharing_enabled: 'false',
  };
}

/**
 * O objetivo de cada destino na Meta (a tabela de objetivos da referência da campanha, lida em 13/11/2026): cardápio é
 * Tráfego; WhatsApp, Engajamento; alcance, Reconhecimento (REACH no conjunto); seguidores, Tráfego com o destino no
 * perfil do Instagram (a combinação conferida pela Meta antes de criar, `validate_only`).
 */
export const OBJETIVO_NA_META: Record<ObjetivoDaCampanhaNova, string> = {
  cardapio: 'OUTCOME_TRAFFIC',
  whatsapp: 'OUTCOME_ENGAGEMENT',
  alcance: 'OUTCOME_AWARENESS',
  seguidores: 'OUTCOME_TRAFFIC',
};
/** O que o conjunto otimiza em cada objetivo. */
export const OTIMIZACAO_NA_META: Record<ObjetivoDaCampanhaNova, string> = {
  cardapio: 'LINK_CLICKS',
  whatsapp: 'CONVERSATIONS',
  alcance: 'REACH',
  seguidores: 'VISIT_INSTAGRAM_PROFILE',
};

/** O perfil do Instagram (o destino dos seguidores): pelo nome da conta, sem o @. */
export function perfilDoInstagram(nome: string): string | null {
  const t = nome.trim();
  const usuario = t.startsWith('@') ? t.slice(1) : t;
  return usuario.length >= 1 && usuario.length <= 30 && [...usuario].every((c) => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c === '.' || c === '_')
    ? `https://www.instagram.com/${usuario}/`
    : null;
}

/** A verba diária na menor unidade da moeda (centavos), ou nulo quando ela tem fração de centavo. */
export function verbaNaMenorUnidade(micros: number): number | null {
  if (!Number.isSafeInteger(micros) || micros <= 0 || micros % 10_000 !== 0) return null;
  return micros / 10_000;
}

/** Quanto o relógio do fuso está à frente de UTC (negativo no Brasil) naquele instante, em milissegundos. */
function deslocamentoDoFuso(instante: Date, fuso: string): number {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: fuso,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instante);
  const p = Object.fromEntries(partes.map((x) => [x.type, x.value]));
  const comoUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second));
  return comoUtc - Math.floor(instante.getTime() / 1000) * 1000;
}

/** O fim do dia `AAAA-MM-DD` no fuso da empresa (23:59:59 de lá), em UTC (ISO). */
export function fimDoDia(dia: string, fuso: string): string {
  const alvo = Date.parse(`${dia}T23:59:59Z`);
  return new Date(alvo - deslocamentoDoFuso(new Date(alvo), fuso)).toISOString();
}

/**
 * Os lugares de quem vê (`geo_locations`): o raio em volta da loja, em quilômetros, ou os bairros (os da Meta pela chave
 * e um círculo no centro de cada um dos outros; R6, parte 3, D-RG-54).
 */
export function lugaresDaCampanha(e: EstadoDaCampanhaNova): Record<string, unknown> {
  if (e.raio_km !== null) return lugaresDoRaio(e.loja.latitude, e.loja.longitude, e.raio_km);
  if (!e.bairros?.length) throw new Error('a campanha nova sem o raio e sem os bairros');
  return lugaresDosBairros(e.bairros);
}

/**
 * Onde o anúncio de bebida aparece (A4, X10, parte c; D-A4-53; P53): só nos Feeds do Facebook e do Instagram (o Feed do
 * Instagram é `stream`), nunca nos Stories e nos Reels, em que a tela cobre o pé da foto, onde fica a faixa da cláusula.
 * Sem o Instagram ligado à Página, só o Feed do Facebook. Os nomes são os da segmentação da Meta (`publisher_platforms`
 * e `*_positions`); com eles, o posicionamento deixa de ser o automático.
 */
export function posicionamentosDaBebida(comInstagram: boolean): Record<string, string[]> {
  return comInstagram
    ? { publisher_platforms: ['facebook', 'instagram'], facebook_positions: ['feed'], instagram_positions: ['stream'] }
    : { publisher_platforms: ['facebook'], facebook_positions: ['feed'] };
}

/**
 * O conjunto (`POST /act_{id}/adsets`): a verba diária, o lance de menor custo sem limite, o raio em volta da loja em
 * quilômetros (o padrão da Meta é milha), 18 anos ou mais, sem o público ampliado da Meta, o posicionamento automático
 * (na campanha de bebida, só os Feeds) e pausado. O WhatsApp leva o destino e a Página promovida.
 */
export function parametrosDoConjunto(e: EstadoDaCampanhaNova, campanhaId: string): ParametrosDaMeta {
  const verba = verbaNaMenorUnidade(e.verba_diaria_micros);
  if (verba === null) throw new Error('verba diária com fração de centavo');
  const targeting = {
    geo_locations: lugaresDaCampanha(e),
    age_min: 18,
    targeting_automation: { advantage_audience: 0 },
    ...(e.bebida ? posicionamentosDaBebida(e.instagram !== null) : {}),
  };
  return {
    name: e.raio_km !== null ? `${e.nome} · ${e.raio_km.toLocaleString('pt-BR')} km` : `${e.nome} · ${bairrosEscritos(e.bairros?.length ?? 0)}`,
    campaign_id: campanhaId,
    status: 'PAUSED',
    daily_budget: String(verba),
    bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
    billing_event: 'IMPRESSIONS',
    optimization_goal: OTIMIZACAO_NA_META[e.objetivo],
    targeting: JSON.stringify(targeting),
    ...(e.objetivo === 'whatsapp' ? { destination_type: 'WHATSAPP', promoted_object: JSON.stringify({ page_id: e.pagina.id }) } : {}),
    // Alcance: a frequência limitada (D-RG-51; a Meta só aceita com REACH) e a Página promovida, como na tabela.
    ...(e.objetivo === 'alcance' ? { frequency_control_specs: JSON.stringify([FREQUENCIA_DO_ALCANCE]), promoted_object: JSON.stringify({ page_id: e.pagina.id }) } : {}),
    ...(e.objetivo === 'seguidores' ? { destination_type: 'INSTAGRAM_PROFILE' } : {}),
    ...(e.fim ? { end_time: fimDoDia(e.fim, e.fuso) } : {}),
  };
}

/** O rastreio do Liame nos parâmetros de URL do anúncio (o mesmo dos links de campanha, F5): a origem, o meio e os ids. */
export function rastreioDoAnuncio(): string {
  const r = REGRAS.meta_ads;
  return [`utm_source=${r.utmSource}`, `utm_medium=${r.utmMedium}`, ...r.dinamicos.map(([k, v]) => `${k}=${v}`)].join('&');
}

/**
 * A faixa da cláusula na cópia da foto do anúncio de bebida (A4, X10, parte c; D-A4-51), como foi composta: a frase, a
 * parte da altura da foto que ela ocupa e o contraste da letra sobre ela.
 */
export type FaixaNaFoto = { clausula: ChaveDaClausula; parte: number; contraste: number };

/**
 * A mídia do criativo: a foto pelo endereço assinado do armazenamento (a Meta a guarda na biblioteca da conta; na
 * campanha de bebida, a cópia com a faixa da cláusula); o vídeo pelo id que a Meta deu, com a capa pelo endereço assinado;
 * o post do Instagram (o Reels, a foto ou o carrossel) pelo id dele, como está.
 */
export type MidiaNaMeta = { tipo: 'foto'; imagem: string; faixa?: FaixaNaFoto } | { tipo: 'video'; videoId: string; capa: string } | { tipo: 'post_do_instagram'; id: string };

/** O link do WhatsApp no anúncio que abre a conversa (o exemplo oficial do clique para o WhatsApp). */
export const LINK_DO_WHATSAPP = 'https://api.whatsapp.com/send';

/**
 * O botão do anúncio de bebida (D-A4-53; P53): "Saiba mais" (`LEARN_MORE`), para o cardápio. O "Pedir agora" fica fora:
 * é um imperativo de compra na própria peça.
 */
export const BOTAO_DA_BEBIDA = 'LEARN_MORE';

/**
 * O criativo (`POST /act_{id}/adcreatives`): em nome da Página (e da conta do Instagram dela), o texto principal e o
 * título da peça, a foto ou o vídeo com a capa, o botão do destino (o link do botão é o mesmo do criativo), o rastreio
 * do Liame e todas as melhorias automáticas desligadas. Na campanha de bebida (X10), o texto termina na cláusula, posta
 * pelo código, e o botão é "Saiba mais".
 */
export function parametrosDoCriativo(e: EstadoDaCampanhaNova, midia: MidiaNaMeta): ParametrosDaMeta {
  const perfil = e.objetivo === 'seguidores' ? perfilDoInstagram(e.instagram?.nome ?? '') : null;
  if (e.objetivo === 'seguidores' && !perfil) throw new Error('o perfil do Instagram ligado à Página não tem um nome válido');
  const link = levaAoCardapio(e.objetivo) ? e.link! : e.objetivo === 'seguidores' ? perfil! : LINK_DO_WHATSAPP;
  const botao = levaAoCardapio(e.objetivo)
    ? { type: e.bebida ? BOTAO_DA_BEBIDA : 'ORDER_NOW', value: { link } }
    : e.objetivo === 'seguidores'
      ? { type: 'VIEW_INSTAGRAM_PROFILE', value: { link } }
      : { type: 'WHATSAPP_MESSAGE', value: { app_destination: 'WHATSAPP', link } };
  const melhorias = Object.fromEntries(MELHORIAS_DO_CRIATIVO.map((m) => [m, { enroll_status: 'OPT_OUT' }]));
  // O post já publicado (o Reels, A4, X5, parte 6, D-A4-46; a foto e o carrossel, PC9, parte 1): o próprio post, pela
  // referência "Use Posts as Instagram Ads" (lida em 12/11/2026 e de novo em 30/11/2026, v27.0: o mesmo pedido para o
  // post do feed com uma foto, um vídeo, um carrossel ou um Reels): a Página (`object_id`), a conta do Instagram e o id
  // do post; o Liame põe só o botão e o rastreio.
  if (midia.tipo === 'post_do_instagram') {
    if (!e.instagram) throw new Error('o post do Instagram precisa da conta do Instagram ligada à Página');
    return {
      name: `${e.nome} · criativo`,
      object_id: e.pagina.id,
      instagram_user_id: e.instagram.id,
      source_instagram_media_id: midia.id,
      call_to_action: JSON.stringify(botao),
      degrees_of_freedom_spec: JSON.stringify({ creative_features_spec: melhorias }),
      ...(levaAoCardapio(e.objetivo) ? { url_tags: rastreioDoAnuncio() } : {}),
    };
  }
  if (!e.peca) throw new Error('a foto ou o vídeo de Fotos vai com a peça aprovada');
  const spec: Record<string, unknown> = { page_id: e.pagina.id };
  if (e.instagram) spec.instagram_user_id = e.instagram.id;
  // O texto principal: o da peça; na de bebida, com a cláusula no fim (a versão guarda o texto sem ela).
  const texto = e.bebida ? textoComClausula(e.peca.texto, e.bebida.clausula) : e.peca.texto;
  if (midia.tipo === 'foto') {
    spec.link_data = { link, message: texto, name: e.peca.titulo, picture: midia.imagem, call_to_action: botao };
  } else {
    spec.video_data = { video_id: midia.videoId, image_url: midia.capa, message: texto, title: e.peca.titulo, call_to_action: botao };
  }
  return {
    name: `${e.nome} · criativo`,
    object_story_spec: JSON.stringify(spec),
    degrees_of_freedom_spec: JSON.stringify({ creative_features_spec: melhorias }),
    ...(levaAoCardapio(e.objetivo) ? { url_tags: rastreioDoAnuncio() } : {}),
  };
}

/** O anúncio (`POST /act_{id}/ads`): o conjunto, o criativo e pausado. */
export function parametrosDoAnuncio(e: EstadoDaCampanhaNova, conjuntoId: string, criativoId: string): ParametrosDaMeta {
  return { name: `${e.nome} · anúncio`, adset_id: conjuntoId, creative: JSON.stringify({ creative_id: criativoId }), status: 'PAUSED' };
}

// ------------------------------------------------------------ a conferência do anúncio de bebida (X10)

/** Uma foto qualquer, para conferir o criativo sem a mídia de verdade (antes de ativar: o criativo na Meta não muda). */
const FOTO_DA_CONFERENCIA: MidiaNaMeta = { tipo: 'foto', imagem: 'https://conferencia.liame.invalid/foto.jpg' };

const igual = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const objeto = (v: unknown): Record<string, unknown> => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const lerJson = (v: string | undefined): Record<string, unknown> => objeto(v === undefined ? null : JSON.parse(v));

/**
 * A conferência do anúncio de bebida (A4, X10, parte c; D-A4-53 e D-A4-54; P53), antes de criar e antes de ativar: o
 * pedido (a peça com uma foto, o cardápio, a confirmação da pessoa) e o que vai à Meta, lido dos próprios parâmetros que
 * o Liame manda: 18 anos ou mais, sem o público ampliado, só o raio ou os bairros da loja, só os Feeds, o botão "Saiba
 * mais" para o cardápio, o texto terminado na cláusula dentro do que o Feed mostra e as melhorias do criativo
 * desligadas. Com a mídia (antes de criar), confere também a faixa da cópia da foto; sem ela (no plano, e antes de
 * ativar, quando o criativo já existe na Meta e não muda), o criativo com uma foto qualquer. Nulo quando passa ou quando
 * a campanha não é de bebida; senão, o primeiro motivo, em palavras. Função pura.
 */
export function conferenciaDaBebida(e: EstadoDaCampanhaNova, midia: MidiaNaMeta | null): string | null {
  const b = e.bebida;
  if (!b) return null;
  if (!e.peca || e.midia.tipo !== 'foto') {
    return 'O anúncio de bebida vai só com a peça e uma foto de Fotos, com a faixa da cláusula: o vídeo segue a regra da TV, e o post vai como está, sem lugar para a cláusula.';
  }
  if (e.objetivo !== 'cardapio' || !e.link) return 'O anúncio de bebida leva só ao cardápio da loja, com o botão "Saiba mais".';
  if (b.confirmacao !== 'so_a_bebida_da_oferta') return 'Falta a confirmação de que a foto mostra só a bebida da oferta, sem ninguém bebendo e sem pessoa que pareça ter menos de 25 anos.';

  // Quem vê e onde aparece, como o conjunto vai à Meta.
  const t = lerJson(parametrosDoConjunto(e, '0').targeting);
  if (typeof t.age_min !== 'number' || t.age_min < 18) return 'O anúncio de bebida vai só para maiores de 18 anos.';
  if (objeto(t.targeting_automation).advantage_audience !== 0) return 'O público ampliado da Meta fica desligado no anúncio de bebida: ele levaria o anúncio além da idade e do raio.';
  const lugares = Object.keys(objeto(t.geo_locations));
  if (!lugares.length || lugares.some((k) => k !== 'custom_locations' && k !== 'neighborhoods')) return 'O anúncio de bebida vai só para o raio em volta da loja ou para os bairros dela.';
  const esperados = posicionamentosDaBebida(e.instagram !== null);
  const posicoes = Object.keys(t)
    .filter((k) => k === 'publisher_platforms' || k.endsWith('_positions'))
    .sort();
  if (!igual(posicoes, Object.keys(esperados).sort()) || posicoes.some((k) => !igual(t[k], esperados[k]))) {
    return 'O anúncio de bebida aparece só nos Feeds do Facebook e do Instagram: nos Stories e nos Reels, a tela cobre a faixa da cláusula.';
  }

  // O criativo: o destino, o botão, o texto com a cláusula e as melhorias.
  const criativo = parametrosDoCriativo(e, midia ?? FOTO_DA_CONFERENCIA);
  const anuncio = objeto(lerJson(criativo.object_story_spec).link_data);
  const botao = objeto(anuncio.call_to_action);
  if (botao.type !== BOTAO_DA_BEBIDA || anuncio.link !== e.link || objeto(botao.value).link !== e.link) return 'O anúncio de bebida leva só ao cardápio da loja, com o botão "Saiba mais".';
  if (typeof anuncio.message !== 'string' || !terminaNaClausula(anuncio.message, b.clausula)) {
    return `O texto do anúncio de bebida termina na cláusula “${CLAUSULAS[b.clausula]}” e cabe nos ${TEXTO_VISIVEL_NO_FEED} caracteres que o Feed mostra antes do “ver mais”.`;
  }
  const melhorias = objeto(lerJson(criativo.degrees_of_freedom_spec).creative_features_spec);
  if (MELHORIAS_DO_CRIATIVO.some((m) => objeto(melhorias[m]).enroll_status !== 'OPT_OUT')) {
    return 'As melhorias do criativo ficam desligadas no anúncio de bebida: a Meta não muda o texto nem a foto, nem tira a cláusula.';
  }

  // A foto com a faixa, quando já foi composta.
  if (!midia) return null;
  if (midia.tipo !== 'foto' || !midia.faixa || midia.faixa.clausula !== b.clausula) return 'A foto do anúncio de bebida vai com a faixa da cláusula, composta pelo Liame numa cópia.';
  if (!faixaPassa(midia.faixa.parte, midia.faixa.contraste)) return 'A faixa da cláusula ocupa pelo menos 10% da altura da foto, com o contraste de 4,5:1 ou mais.';
  return null;
}
