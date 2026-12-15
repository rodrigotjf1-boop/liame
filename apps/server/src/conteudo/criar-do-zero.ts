import { type ContentPlanItem, MEDIA_CREATE_KINDS, MEDIA_CREATE_PROVIDERS, MEDIA_CREATE_SIZES, type MediaCreateKind, PILARES_DO_PRODUTO, tipoDaCriacao } from '@liame/contracts';
import { type SQL, sql } from 'drizzle-orm';
import { ITENS_NO_CALENDARIO } from './criacao-ia.js';

// Criar a imagem e o vídeo do zero pela chave de IA da empresa (A7, W15d; os limites L1 a L6 do `plano-conteudo.md` §18;
// protótipo P52): as regras que a API (`decisao-do-item.service.ts`), o worker (`worker/criar-do-zero.service.ts`) e o
// serviço de montagem (`worker/quadros-da-criada.ts`) leem do mesmo jeito (V74). Separadas da IA na foto (`ia-na-midia.ts`,
// o ajuste pelo DMS Graph): as colunas `ai_create_*` são outra fila.

/**
 * As situações da criação em curso, na ordem: na fila e fazendo (o Criativo e o gerador; na imagem, também o Compliance);
 * no vídeo, os quadros (esperando o `liame-render` e tirando) e a conferência (esperando o worker e conferindo).
 */
export const CRIACAO_EM_CURSO = ['na_fila', 'fazendo', 'quadros', 'tirando', 'conferir', 'conferindo'] as const;

/** As situações em que o item espera o worker (a geração ou a conferência dos quadros). */
export const CRIACAO_NO_WORKER = ['na_fila', 'fazendo', 'conferir', 'conferindo'] as const;

/**
 * A fonte da criação das formas 3 a 5 (PC20; §19.5): por onde o plano cria (`chave`, a chave de IA da empresa; `graph`, o
 * DMS Graph; nula, com o motivo) e o provedor pronto de cada tipo (`video` nulo: o Reels não se cria). O pedido do plano a
 * guarda; o worker do calendário põe os itens na fila por ela.
 */
export type FonteDaCriacao = {
  source: 'chave' | 'graph' | null;
  reason: 'funcao' | 'sem_conexao' | 'sem_permissao' | 'em_avaliacao' | null;
  imagem: (typeof MEDIA_CREATE_PROVIDERS)[number] | null;
  video: (typeof MEDIA_CREATE_PROVIDERS)[number] | null;
  /**
   * O que resta da franquia do DMS Graph (D-PC-89), lido junto da fonte: o pedido o guarda no plano, e o worker põe na fila
   * só as criações que cabem. Ausente ou nulo pela chave e sem leitura.
   */
  cota?: { imagens: number; segundos: number } | null;
};

/** O motivo de o item não poder criar (nulo: pode). A mesma regra na rota e no worker. */
export type ItemForaDaCriacao = 'item_fora' | 'plano_fora' | 'com_produto' | 'pilar_do_produto' | 'formato';

/**
 * `peloPlano`: a criação que o plano pôs na fila (`ai_create_by = 'plano'`), a única em que o carrossel cria o fundo dos
 * cartões (`tipoDaCriacao`). A rota da pessoa chama sem ele: na gaveta, o carrossel segue sem criar (ERR-318).
 */
export function itemForaDaCriacao(
  i: { status: string; plan_status: string; product_code: string | null; pillar: string; format: string },
  tipo: MediaCreateKind | null = null,
  peloPlano = false,
): ItemForaDaCriacao | null {
  if (!(ITENS_NO_CALENDARIO as readonly string[]).includes(i.status)) return 'item_fora';
  if (!['proposto', 'aprovado'].includes(i.plan_status)) return 'plano_fora';
  // L1: o produto à venda vem sempre da foto real da loja.
  if (i.product_code) return 'com_produto';
  if ((PILARES_DO_PRODUTO as readonly string[]).includes(i.pillar)) return 'pilar_do_produto';
  const doFormato = tipoDaCriacao(i.format, peloPlano);
  if (!doFormato || (tipo !== null && tipo !== doFormato)) return 'formato';
  return null;
}

/**
 * As colunas que SEGURAM uma mídia da marca: com uma delas apontando para ela, a mídia criada não sai do Liame pelo "Criar
 * outra", pelo "Deixar de lado" nem pelo "Voltar ao produto" (V224; ERR-324 e ERR-329). A capa do item e a do post
 * chegavam pela API com qualquer foto pronta da marca, e a campanha apagaria a linha dela junto (`on delete cascade`). É a
 * lista das chaves do banco para `brand_photo` (o teste `db/criar-do-zero` confere uma contra a outra) menos as de
 * `NAO_SEGURAM_A_MIDIA`: a coluna nova que aponta para a mídia entra numa das duas.
 */
export const SEGURAM_A_MIDIA = [
  ['content_plan_item', 'photo_id'],
  ['content_plan_item', 'cover_photo_id'],
  ['content_plan_item', 'produced_photo_id'],
  ['content_plan_item', 'ai_media_candidate_id'],
  ['social_post', 'photo_id'],
  ['social_post', 'cover_photo_id'],
  ['social_post_item', 'photo_id'],
  ['video_montage', 'photo_id'],
  ['ad_campaign_new', 'media_id'],
  ['google_campaign_new', 'media_id'],
  ['campaign_test_arm', 'media_id'],
  ['brand_photo_import_item', 'photo_id'],
] as const;

/**
 * As chaves para `brand_photo` que não seguram a mídia: a criação do próprio item (é ela que sai; cada criação faz a sua
 * mídia), a original de onde a edição saiu (fica nula, e a editada continua) e o que é da própria mídia (a análise, a
 * parecida e os trechos do vídeo saem com ela).
 */
export const NAO_SEGURAM_A_MIDIA = [
  ['content_plan_item', 'ai_create_media_id'],
  ['brand_photo', 'edited_from_id'],
  ['brand_photo_analysis', 'photo_id'],
  ['brand_photo_similar', 'photo_id'],
  ['brand_photo_similar', 'other_id'],
  ['brand_photo_segment', 'photo_id'],
] as const;

/**
 * A condição, dentro de `update liame.brand_photo ... where id = <mídia>`, de que nada de `SEGURAM_A_MIDIA` aponta para a
 * mídia, na empresa dela. Os nomes de tabela e coluna vêm só da lista fixa acima, nunca de fora.
 */
export function semQuemSegureAMidia(midiaId: string): SQL {
  const porTabela = new Map<string, string[]>();
  for (const [tabela, coluna] of SEGURAM_A_MIDIA) porTabela.set(tabela, [...(porTabela.get(tabela) ?? []), coluna]);
  return sql.join(
    [...porTabela].map(
      ([tabela, colunas]) =>
        sql`not exists (select 1 from ${sql.raw(`liame.${tabela}`)} s where (${sql.join(
          colunas.map((c) => sql`${sql.raw(`s.${c}`)} = ${midiaId}`),
          sql` or `,
        )}) and s.tenant_id = liame.brand_photo.tenant_id)`,
    ),
    sql` and `,
  );
}

/** As colunas da criação, para a leitura do item (`paraACriacao`). */
export const COLUNAS_DA_CRIACAO = (i: SQL): SQL => sql`${i}.ai_create_kind, ${i}.ai_create_provider, ${i}.ai_create_options, ${i}.ai_create_status, ${i}.ai_create_reason,
  ${i}.ai_create_explanation, ${i}.ai_create_compliance, ${i}.ai_create_request, ${i}.ai_create_media_id, ${i}.ai_create_cost_usd_micros::text as ai_create_cost_usd_micros,
  ${i}.ai_create_requests, ${i}.ai_create_source, (select f.ai_created_model from liame.brand_photo f where f.id = ${i}.ai_create_media_id and f.tenant_id = ${i}.tenant_id) as ai_create_model,
  (select f.ai_mark from liame.brand_photo f where f.id = ${i}.ai_create_media_id and f.tenant_id = ${i}.tenant_id) as ai_create_mark, ${i}.ai_create_by`;

export type LinhaDaCriacao = {
  ai_create_kind: string | null;
  ai_create_provider: string | null;
  ai_create_options: { size?: string | null; seconds?: number | null } | null;
  ai_create_status: string | null;
  ai_create_reason: string | null;
  ai_create_explanation: string | null;
  ai_create_compliance: string[] | null;
  ai_create_request: string | null;
  ai_create_media_id: string | null;
  ai_create_cost_usd_micros: string | number;
  ai_create_requests: number;
  ai_create_model: string | null;
  ai_create_source: string | null;
  ai_create_mark: boolean | null;
  /** Quem pediu (PC20): `plano` ou nulo (a pessoa). Ausente nas leituras que não trazem a coluna. */
  ai_create_by?: string | null;
};

const umDe = <T extends string>(lista: readonly T[], v: unknown): T | null => ((lista as readonly unknown[]).includes(v) ? (v as T) : null);

/** O `ai_create` do contrato; nulo quando o item nunca pediu a criação. */
export function paraACriacao(l: LinhaDaCriacao): ContentPlanItem['ai_create'] {
  const kind = umDe(MEDIA_CREATE_KINDS, l.ai_create_kind);
  const provider = umDe(MEDIA_CREATE_PROVIDERS, l.ai_create_provider);
  if (!l.ai_create_status || !kind || !provider) return null;
  const opcoes = l.ai_create_options ?? {};
  const segundos = typeof opcoes.seconds === 'number' && Number.isInteger(opcoes.seconds) ? opcoes.seconds : null;
  return {
    status: l.ai_create_status,
    reason: l.ai_create_reason,
    kind,
    provider,
    model: l.ai_create_model,
    size: umDe(MEDIA_CREATE_SIZES, opcoes.size),
    seconds: segundos,
    request: l.ai_create_request,
    media_id: l.ai_create_media_id,
    cost_usd_micros: Number(l.ai_create_cost_usd_micros),
    explanation: l.ai_create_explanation,
    compliance: l.ai_create_compliance ?? [],
    requests_used: Number(l.ai_create_requests),
    source: l.ai_create_source ?? undefined,
    mark: l.ai_create_mark ?? null,
    by: l.ai_create_by === 'plano' ? 'plano' : null,
  };
}

/** Tira as colunas da criação da linha e devolve o campo do item (`ai_create`). */
export function camposDaCriacao<T extends LinhaDaCriacao>(l: T): { resto: Omit<T, keyof LinhaDaCriacao>; ai_create: ContentPlanItem['ai_create'] } {
  const {
    ai_create_kind,
    ai_create_provider,
    ai_create_options,
    ai_create_status,
    ai_create_reason,
    ai_create_explanation,
    ai_create_compliance,
    ai_create_request,
    ai_create_media_id,
    ai_create_cost_usd_micros,
    ai_create_requests,
    ai_create_model,
    ai_create_source,
    ai_create_mark,
    ai_create_by,
    ...resto
  } = l;
  return {
    resto,
    ai_create: paraACriacao({
      ai_create_kind,
      ai_create_provider,
      ai_create_options,
      ai_create_status,
      ai_create_reason,
      ai_create_explanation,
      ai_create_compliance,
      ai_create_request,
      ai_create_media_id,
      ai_create_cost_usd_micros,
      ai_create_requests,
      ai_create_model,
      ai_create_source,
      ai_create_mark,
      ai_create_by,
    }),
  };
}
