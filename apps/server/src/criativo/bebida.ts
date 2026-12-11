import { sql } from 'drizzle-orm';
import type { Tx } from '@liame/database';
import { AppProblem } from '../errors/problems.js';
import type { FlagService } from '../flags/flag.service.js';
import { CHAVES_DA_CLAUSULA, type ChaveDaClausula, CLAUSULA_PADRAO, CLAUSULAS, ehChaveDaClausula, espacoDoTexto } from '../policy/anuncio.js';

// O anúncio de bebida alcoólica (A4, X10; `plano-a4.md` §3.1, D-A4-50 e D-A4-58): as duas chaves que abrem o caminho
// da peça de bebida, conferidas pelo servidor em cada passo (pedir, gerar, aprovar, criar e ativar a campanha). A função
// `anuncio_bebida` é da distribuição, por empresa; o ajuste "Anúncios com bebida alcoólica" é da marca, ligado pelo Dono
// com a declaração (tabela `brand_alcohol_ads`, migration 0199). Sem as duas, a bebida barra como antes da X10.

/** A função da distribuição que libera o anúncio de bebida para a empresa (nasce desligada). */
export const FLAG_ANUNCIO_BEBIDA = 'anuncio_bebida';

const iso = (v: Date | string | null): string | null => (v === null ? null : (v instanceof Date ? v : new Date(v)).toISOString());

/**
 * A versão do texto da declaração. Mudou uma palavra dos itens? Sobe a versão: quem ligou com a anterior continua
 * ligado (a declaração dele é a que está guardada), e quem liga de novo confirma o texto novo.
 */
export const DECLARACAO_DA_BEBIDA_VERSAO = 1;

/**
 * As 6 frases da cláusula para a tela (D-A4-51; P53), na ordem do CONAR: a chave, o texto que vai à Meta e à faixa e
 * quanto texto do Criativo cabe com ela nos 125 caracteres que o Feed mostra. Minha marca e o pedido da peça leem daqui.
 */
export const frasesDaClausula = (): { key: ChaveDaClausula; text: string; body_max: number }[] =>
  CHAVES_DA_CLAUSULA.map((key) => ({ key, text: CLAUSULAS[key], body_max: espacoDoTexto(key) }));

/** Os três itens da declaração, com o nome da marca (P53; D-A4-50). */
export function itensDaDeclaracao(marca: string): string[] {
  return [
    `A ${marca} tem as licenças para vender bebida alcoólica em cada loja que anuncia.`,
    `A ${marca} não vende, não serve nem entrega bebida alcoólica a menores de 18 anos.`,
    `A ${marca} responde pelo anúncio de bebida que aprovar, com a cláusula e a regra de texto do Liame.`,
  ];
}

export interface AjusteDaBebida {
  ligado: boolean;
  clausula: ChaveDaClausula;
  versaoDeclarada: number | null;
  ligadoPor: string | null;
  ligadoPorNome: string | null;
  ligadoEm: string | null;
  confirmadoCom: string | null;
  desligadoPorNome: string | null;
  desligadoEm: string | null;
}

/** O ajuste da marca, como está (a frase de padrão quando a marca nunca ligou). */
export async function ajusteDaBebida(tx: Tx, brandId: string): Promise<AjusteDaBebida> {
  const r = await tx.execute<{
    enabled: boolean;
    warning: string;
    declaration_version: number | null;
    enabled_by: string | null;
    enabled_by_name: string | null;
    enabled_at: Date | string | null;
    confirmed_with: string | null;
    disabled_by_name: string | null;
    disabled_at: Date | string | null;
  }>(sql`
    select b.enabled, b.warning, b.declaration_version, b.enabled_by, l.name as enabled_by_name, b.enabled_at,
           b.confirmed_with, d.name as disabled_by_name, b.disabled_at
      from liame.brand_alcohol_ads b
      left join liame.app_user l on l.id = b.enabled_by
      left join liame.app_user d on d.id = b.disabled_by
     where b.brand_id = ${brandId}`);
  const l = r.rows[0];
  if (!l) {
    return { ligado: false, clausula: CLAUSULA_PADRAO, versaoDeclarada: null, ligadoPor: null, ligadoPorNome: null, ligadoEm: null, confirmadoCom: null, desligadoPorNome: null, desligadoEm: null };
  }
  return {
    ligado: l.enabled,
    // A frase guardada fora das 6 (não acontece: o banco confere) cai na de padrão, nunca numa frase vazia.
    clausula: ehChaveDaClausula(l.warning) ? l.warning : CLAUSULA_PADRAO,
    versaoDeclarada: l.declaration_version,
    ligadoPor: l.enabled_by,
    ligadoPorNome: l.enabled_by_name,
    ligadoEm: iso(l.enabled_at),
    confirmadoCom: l.confirmed_with,
    desligadoPorNome: l.disabled_by_name,
    desligadoEm: iso(l.disabled_at),
  };
}

/** A função `anuncio_bebida` ligada para a empresa (e a marca, quando a distribuição liga por marca). */
export async function funcaoDaBebida(flags: FlagService, ids: { tenantId: string; userId: string | null; brandId: string }): Promise<boolean> {
  return flags.isEnabled(FLAG_ANUNCIO_BEBIDA, flags.context(ids));
}

/**
 * O caminho de bebida está aberto para a marca? As duas chaves, lidas agora: a função e o ajuste ligado. Aberto, devolve
 * a frase da cláusula da marca; fechado, nulo (e a bebida barra como antes da X10).
 */
export async function caminhoDaBebida(tx: Tx, flags: FlagService, ids: { tenantId: string; userId: string | null; brandId: string }): Promise<{ clausula: ChaveDaClausula } | null> {
  if (!(await funcaoDaBebida(flags, ids))) return null;
  const ajuste = await ajusteDaBebida(tx, ids.brandId);
  return ajuste.ligado ? { clausula: ajuste.clausula } : null;
}

/** A peça é de bebida e o caminho fechou depois (a função ou o ajuste desligados): 409 com o motivo, nada muda. */
export const bebidaDesligada = (): AppProblem =>
  new AppProblem(
    409,
    'bebida-desligada',
    'O anúncio de bebida está desligado',
    'Esta peça cita bebida alcoólica, e o anúncio de bebida foi desligado para a marca ou para a empresa. Peça ao Dono para ligar de novo em Minha marca, ou peça uma peça de outra oferta.',
  );

/** As campanhas de bebida da marca que estão no ar (a peça da campanha tem a frase da cláusula na versão dela). */
export async function campanhasDeBebidaNoAr(tx: Tx, brandId: string): Promise<number> {
  const r = await tx.execute<{ n: number }>(sql`
    select count(*)::int as n
      from liame.ad_campaign_new c
      join liame.ad_piece_version v on v.piece_id = c.piece_id and v.version = c.piece_version
     where c.brand_id = ${brandId} and c.status = 'criada' and c.active and v.warning is not null`);
  return r.rows[0]?.n ?? 0;
}

/**
 * A ativação executada de cada campanha de bebida da marca no ar, sem um pedido de pausar em aberto (X10; D-A4-48):
 * "Pausar as N", em Minha marca, pede a volta de cada uma (`POST /v1/actions/{id}/undo`), pelo trilho de sempre (a
 * aprovação com o código do app). O recurso do pedido é o de `recursoDaCampanhaNova` (`campanha_nova:<id>`); a mais nova
 * ativação executada é a que deixou a campanha no ar. A que já tem o pedido de pausar esperando fica de fora (a rota
 * recusaria com `volta-ja-pedida`).
 */
export async function ativacoesDeBebidaNoAr(tx: Tx, tenantId: string, brandId: string): Promise<string[]> {
  const r = await tx.execute<{ id: string }>(sql`
    select a.id
      from liame.ad_campaign_new c
      join liame.ad_piece_version v on v.piece_id = c.piece_id and v.version = c.piece_version
      join lateral (
        select x.id from liame.action_request x
         where x.tenant_id = c.tenant_id and x.resource_id = 'campanha_nova:' || c.id::text and x.tool = 'campanha_nova_ativar' and x.status = 'executada'
         order by x.created_at desc, x.id desc
         limit 1) a on true
     where c.tenant_id = ${tenantId} and c.brand_id = ${brandId} and c.status = 'criada' and c.active and v.warning is not null
       and not exists (
         select 1 from liame.action_request p
          where p.tenant_id = c.tenant_id and p.compensates_action_id = a.id and p.status in ('aguardando_aprovacao', 'aprovada', 'executando'))
     order by c.created_at, c.id`);
  return r.rows.map((x) => x.id);
}

/** O nome do Dono da empresa, para a tela dizer quem liga (o primeiro pelo nome, se houver mais de um). */
export async function nomeDoDono(tx: Tx, tenantId: string): Promise<string | null> {
  const r = await tx.execute<{ name: string }>(sql`
    select u.name from liame.membership m join liame.app_user u on u.id = m.user_id
     where m.tenant_id = ${tenantId} and m.role_key = 'dono' and m.revoked_at is null
     order by u.name, u.id
     limit 1`);
  return r.rows[0]?.name ?? null;
}

/** Quem liga o ajuste (D-A4-50): só o Dono da empresa, nunca quem vem de uma agência. */
export const podeLigarABebida = (auth: { roleKey: string | null; partner?: unknown }): boolean => auth.roleKey === 'dono' && !auth.partner;
/** Quem desliga e troca a frase: o Dono e o Administrador da empresa, nunca quem vem de uma agência. */
export const podeDesligarABebida = (auth: { roleKey: string | null; partner?: unknown }): boolean => (auth.roleKey === 'dono' || auth.roleKey === 'administrador') && !auth.partner;
