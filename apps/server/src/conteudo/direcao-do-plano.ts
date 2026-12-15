import { CONTENT_PLAN_DIRECTION_READING_DAYS, type ContentPlan, ContentPlanDirectionItem } from '@liame/contracts';
import { type Tx, uuidv7 } from '@liame/database';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { PlanoDaDirecao } from '../ai/pesquisador/direcao.js';
import { AppProblem } from '../errors/problems.js';
import type { FlagService } from '../flags/flag.service.js';
import { diasEntre } from './regras.js';

// As formas de criar e a direção do plano no banco (PC18; `docs/plano-conteudo.md` §19.2 e §19.6; migration 0205). Funções
// sobre a transação de quem chama: o pedido do plano (`PlanoDeConteudoService.pedir`) e o serviço da leitura e dos modelos
// (`DirecaoDoPlanoService`) usam as mesmas, sem um serviço depender do outro.

/** A função da distribuição que segura as formas 3 a 5, a direção e os modelos (desligada até a Política 7.20 nova valer). */
export const FLAG_DAS_FORMAS = 'formas_e_direcao';
/** Quantos modelos de direção uma marca guarda (D-PC-93). */
export const LIMITE_DE_MODELOS = 10;
/** Por quanto tempo o modelo apagado volta com "Desfazer" (nota 11 do P51). */
export const HORAS_DO_DESFAZER = 24;
/** Por quanto tempo a leitura vale para pedir o plano. */
export const DIAS_DA_LEITURA = CONTENT_PLAN_DIRECTION_READING_DAYS;

/** A função `formas_e_direcao` ligada para a marca. */
export function formasLigadas(flags: FlagService, quem: { tenantId: string | null; userId: string | null }, brandId: string): Promise<boolean> {
  return flags.isEnabled(FLAG_DAS_FORMAS, flags.context({ tenantId: quem.tenantId, userId: quem.userId, brandId }));
}

/** O tamanho do plano que a direção vai guiar, pelo período e o mix do pedido (a mensagem do leitor e a regra da série). */
export function planoDaDirecao(de: string, ate: string, mix: ContentPlan['mix']): PlanoDaDirecao {
  const formatos = { reels: mix.reels, carrossel: mix.carrossel, foto: mix.foto, story: mix.story };
  return { dias: diasEntre(de, ate) + 1, pecas: formatos.reels + formatos.carrossel + formatos.foto + formatos.story, formatos };
}

const ItensGuardados = z.array(ContentPlanDirectionItem).max(20);

/** A lista conferida como o banco guarda; a linha fora do formato (nunca deveria) vale como lista vazia. */
export function itensDoBanco(bruto: unknown): ContentPlanDirectionItem[] {
  const r = ItensGuardados.safeParse(bruto);
  return r.success ? r.data : [];
}

/**
 * A leitura que o pedido usa, travada até o fim da transação: desta marca, deste texto (pelo sha256) e ainda valendo. Nula
 * sem ela (o pedido responde 409 `direcao-sem-leitura`).
 */
export async function leituraDoPedido(tx: Tx, brandId: string, id: string, sha: string, agora: Date): Promise<{ itens: ContentPlanDirectionItem[] } | null> {
  const r = await tx.execute<{ items: unknown }>(sql`
    select items from liame.content_direction_reading
     where id = ${id} and brand_id = ${brandId} and text_sha256 = ${sha} and expires_at > ${agora.toISOString()}::timestamptz
     for update`);
  return r.rows[0] ? { itens: itensDoBanco(r.rows[0].items) } : null;
}

/**
 * O custo da leitura entra só no primeiro plano que a usa (a mesma leitura vale para outro pedido nos 7 dias, sem contar
 * de novo). Devolve o custo que entrou neste plano, em micros de dólar.
 */
export async function custoDaLeituraNoPlano(tx: Tx, leituraId: string, planId: string): Promise<number> {
  const r = await tx.execute<{ cost: string }>(sql`
    update liame.content_direction_reading set plan_id = ${planId}
     where id = ${leituraId} and plan_id is null
     returning cost_usd_micros::text as cost`);
  const custo = Number(r.rows[0]?.cost ?? 0);
  if (custo > 0) {
    await tx.execute(sql`update liame.content_plan set ai_cost_usd_micros = coalesce(ai_cost_usd_micros, 0) + ${custo}::bigint where id = ${planId}`);
  }
  return custo;
}

/** O nome de um modelo não apagado da marca, ou nulo. */
export async function nomeDoModelo(tx: Tx, brandId: string, id: string): Promise<string | null> {
  const r = await tx.execute<{ name: string }>(sql`select name from liame.content_direction_model where id = ${id} and brand_id = ${brandId} and deleted_at is null`);
  return r.rows[0]?.name ?? null;
}

function recusaDoNome(codigo: 'modelos-no-limite' | 'modelo-repetido', campo: string): AppProblem {
  const frase =
    codigo === 'modelos-no-limite'
      ? `A marca já tem ${LIMITE_DE_MODELOS} modelos de direção. Apague um em "Modelos da marca" para guardar outro.`
      : 'A marca já tem um modelo com esse nome. Escolha outro nome.';
  return new AppProblem(409, codigo, codigo === 'modelos-no-limite' ? 'Modelos no limite' : 'Nome repetido', frase, {}, [{ path: campo, message: frase }]);
}

/**
 * Confere se cabe mais um modelo na marca (até 10) e se o nome é livre (sem diferença de maiúsculas), com a marca travada
 * até o fim da transação (dois pedidos juntos não passam do limite). Só confere: quem grava é `gravarModelo`, depois das
 * outras conferências do pedido (V86: toda recusa antes da primeira gravação).
 */
export async function conferirModeloNovo(tx: Tx, brandId: string, nome: string, campo: string, ignorar: string | null = null): Promise<void> {
  await tx.execute(sql`select id from liame.brand where id = ${brandId} for no key update`);
  const r = await tx.execute<{ total: string; repetido: boolean }>(sql`
    select count(*)::text as total, coalesce(bool_or(lower(name) = lower(${nome})), false) as repetido
      from liame.content_direction_model
     where brand_id = ${brandId} and deleted_at is null ${ignorar ? sql`and id <> ${ignorar}` : sql``}`);
  const linha = r.rows[0]!;
  if (linha.repetido) throw recusaDoNome('modelo-repetido', campo);
  if (Number(linha.total) >= LIMITE_DE_MODELOS) throw recusaDoNome('modelos-no-limite', campo);
}

/** Grava o modelo novo (já conferido por `conferirModeloNovo`); o nome repetido por um pedido que passou junto vira 409. */
export async function gravarModelo(tx: Tx, m: { tenantId: string; brandId: string; nome: string; texto: string; userId: string | null }, campo: string): Promise<string> {
  const id = uuidv7();
  try {
    await tx.execute(sql`
      insert into liame.content_direction_model (id, tenant_id, brand_id, name, body, created_by)
      values (${id}, ${m.tenantId}, ${m.brandId}, ${m.nome}, ${m.texto}, ${m.userId})`);
  } catch (e) {
    if ((e as { code?: string }).code === '23505') throw recusaDoNome('modelo-repetido', campo);
    throw e;
  }
  return id;
}

/** O nome do modelo como o banco guarda: sem os espaços das pontas e os espaços seguidos juntos. */
export const nomeLimpo = (nome: string): string => nome.replace(/\s+/g, ' ').trim();
