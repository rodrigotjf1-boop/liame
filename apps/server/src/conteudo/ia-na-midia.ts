import type { ContentPlanItem, FotoEdicaoOpcoes } from '@liame/contracts';
import { type SQL, sql } from 'drizzle-orm';
import { planoNoTeto } from './teto-do-plano.js';

// A IA no material (plano de conteúdo, PC15, parte 2; §18.4; D-PC-71 e D-PC-82): as regras que a API, o worker da IA no
// material (`worker/midia-com-ia.service.ts`) e as peças da semana leem do mesmo jeito. O nível que vale no item é o dele,
// senão o do plano, senão "Só os originais" (o nível que mexe na mídia nunca começa sozinho). Nesta parte, a IA mexe só na
// foto do feed e do Story; o carrossel e o Reels ficam com os originais, com o motivo no item.

/** Os formatos em que a IA mexe na foto nesta parte (os mesmos de `ai/criativo/midia.ts`). */
export const FORMATOS_COM_AJUSTE = ['foto', 'story'] as const;

/** As situações em que o item ainda espera a IA na foto (a peça espera junto). */
export const IA_NA_MIDIA_EM_CURSO = ['na_fila', 'fazendo'] as const;

/**
 * O nível da mídia que o plano `p` dá aos itens com material da marca (PC20; §19.2): "Ajustes com IA" na forma 2, na forma
 * 5 (a foto real do produto é a base da cena) e nas formas 3 e 4 com "Ajustar também os originais"; "Só os originais" no
 * resto. O nível do item continua só esses dois.
 */
export const nivelDoPlano = (p: SQL): SQL =>
  sql`(case when ${p}.ai_level = 'ajustes' or ${p}.ai_level = 'tudo_ia' or (${p}.ai_level in ('completar', 'misturar') and ${p}.ai_adjust_originals) then 'ajustes' else 'originais' end)`;

/** O nível que vale no item `i` do plano `p`. */
export const nivelQueVale = (i: SQL, p: SQL): SQL => sql`coalesce(${i}.ai_level, ${nivelDoPlano(p)}, 'originais')`;

/**
 * A foto do item `i` é a que a IA criou do zero (W15g; PC20): ela não passa pelos ajustes da IA na mídia (já é da IA, e
 * ajustar de novo só gasta). Nunca nulo (ERR-290).
 */
export const fotoCriadaPelaIa = (i: SQL): SQL => sql`coalesce(${i}.photo_id = ${i}.ai_create_media_id, false)`;

/** As situações da criação do zero em que o item ainda espera a mídia (W15g): a peça do item que o plano criou espera junto. */
export const CRIACAO_DO_PLANO_EM_CURSO = ['na_fila', 'fazendo', 'quadros', 'tirando', 'conferir', 'conferindo'] as const;

/**
 * O item `i` espera a IA na foto antes da peça: na fila ou fazendo, ou ainda sem a vez aberta no nível "Ajustes com IA"
 * (a rotina da IA no material abre a vez ou grava o motivo de ficar com a original, e a peça segue). O ramo "sem a vez"
 * é o mesmo conjunto que o `abrir` da rotina pega (foto, sem post, o nível); um item fora dele nunca espera.
 * Nunca nulo: o `in` com a situação nula dá nulo, e o `not` da peça da semana tirava do filtro todo item sem a IA na
 * foto — a peça nunca saía (ERR-290). No plano parado no teto do custo (D-PC-79), o que ainda não começou não segura a
 * peça: ela segue com a original (o ajuste) ou com o pedido de material (a criação), e o "Continuar" traz a mídia depois,
 * ao lado da atual.
 */
export function esperaAIaNaMidia(i: SQL): SQL {
  const noTeto = planoDoItemNoTeto(i);
  return sql`(coalesce(${i}.ai_media_status = 'fazendo', false)
    or (coalesce(${i}.ai_media_status = 'na_fila', false) and not ${noTeto})
    or (${i}.ai_media_status is null and ${i}.photo_id is not null and ${i}.post_id is null and not ${fotoCriadaPelaIa(i)}
        and coalesce(${i}.ai_level, (select ${nivelDoPlano(sql`pl`)} from liame.content_plan pl where pl.id = ${i}.plan_id and pl.tenant_id = ${i}.tenant_id), 'originais') = 'ajustes'
        and not ${noTeto})
    or (coalesce(${i}.ai_create_by = 'plano', false) and coalesce(${i}.ai_create_status in ${[...CRIACAO_DO_PLANO_EM_CURSO]}, false) and ${i}.post_id is null
        and not (${i}.ai_create_status = 'na_fila' and ${noTeto})))`;
}

/** O plano do item `i` chegou ao teto do custo (D-PC-79). Nunca nulo (`exists`). */
export const planoDoItemNoTeto = (i: SQL): SQL =>
  sql`exists (select 1 from liame.content_plan pt where pt.id = ${i}.plan_id and pt.tenant_id = ${i}.tenant_id and ${planoNoTeto(sql`pt`)})`;

/** As colunas do trabalho da IA na foto, para a leitura do item (`paraOTrabalhoDaIa`). */
export const COLUNAS_DA_IA_NA_MIDIA = (i: SQL): SQL => sql`${i}.ai_level, ${i}.ai_media_status, ${i}.ai_media_reason, ${i}.ai_media_explanation, ${i}.ai_media_steps,
  ${i}.ai_media_compliance, ${i}.ai_media_request, ${i}.ai_media_candidate_id, ${i}.ai_media_requests`;

export type LinhaDaIaNaMidia = {
  ai_level: string | null;
  ai_media_status: string | null;
  ai_media_reason: string | null;
  ai_media_explanation: string | null;
  ai_media_steps: Array<{ tool: string; options: FotoEdicaoOpcoes; prompt: string | null }> | null;
  ai_media_compliance: string[] | null;
  ai_media_request: string | null;
  ai_media_candidate_id: string | null;
  ai_media_requests: number;
};

/** O `ai_work` do contrato; nulo quando a IA não mexeu nem vai mexer na foto do item. */
export function paraOTrabalhoDaIa(l: LinhaDaIaNaMidia): ContentPlanItem['ai_work'] {
  if (!l.ai_media_status) return null;
  return {
    status: l.ai_media_status,
    reason: l.ai_media_reason,
    explanation: l.ai_media_explanation,
    steps: l.ai_media_steps ?? [],
    compliance: l.ai_media_compliance ?? [],
    request: l.ai_media_request,
    candidate_id: l.ai_media_candidate_id,
    requests_used: Number(l.ai_media_requests),
  };
}

/** Tira as colunas da IA na foto da linha e devolve os dois campos do item (`ai_level` e `ai_work`). */
export function camposDaIaNaMidia<T extends LinhaDaIaNaMidia>(l: T): { resto: Omit<T, keyof LinhaDaIaNaMidia>; campos: Pick<ContentPlanItem, 'ai_level' | 'ai_work'> } {
  const { ai_level, ai_media_status, ai_media_reason, ai_media_explanation, ai_media_steps, ai_media_compliance, ai_media_request, ai_media_candidate_id, ai_media_requests, ...resto } = l;
  return {
    resto,
    campos: {
      ai_level,
      ai_work: paraOTrabalhoDaIa({ ai_level, ai_media_status, ai_media_reason, ai_media_explanation, ai_media_steps, ai_media_compliance, ai_media_request, ai_media_candidate_id, ai_media_requests }),
    },
  };
}
