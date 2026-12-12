import type { AiKeyProvider, MediaCreateKind, MediaCreateProvider, MediaCreateSize } from '@liame/contracts';
import { type Database, type Db, type Tx, uuidv7, withContext } from '@liame/database';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { DATABASE } from '../../database/database.module.js';
import { FlagService } from '../../flags/flag.service.js';
import { KillSwitchService } from '../../kill-switch/kill-switch.service.js';
import { ChavesDaEmpresa, DERRUBA_A_CHAVE, type FalhaDaChave, gastoDaChaveNoMes, gravarAviso, qualChave } from '../chave-da-empresa.js';
import type { Esforco } from '../modelos.js';
import { limparTexto } from '../sanitizar.js';
import { faixaDoTeto } from '../teto.js';
import { type Buscar, custoDoUso, estimarCriacao, type FalhaDaGeracao, pedirAoGerador, type PedidoAoGerador, type TarifaDoGerador } from './provedores.js';

// O AI Gateway da mídia criada (A7, W15d): o único caminho até um gerador de imagem ou de vídeo PELA CHAVE de IA da
// EMPRESA. O outro caminho é a franquia do DMS Graph (A7, W15g; `criar_imagem` e `criar_video` do Graph, pela ligação da
// empresa, `dms-graph.service.ts`): a pessoa escolhe a fonte em cada item, e a fonte que cai nunca troca sozinha pela outra.
// As rotas do Graph (`criar_imagem_graph`, `criar_video_graph`) só dizem o modelo e se a fonte já passou nos evals; o custo
// do Graph é a franquia, não entra em `ai_usage` como dólar do Liame. Na chave, em toda criação, na ordem, antes de gastar:
// flag `ia` e função `chave_ia` → trava (kill switch do provider `ai`) → a rota ATIVA da tarefa (`criar_imagem` ou
// `criar_video`; em rascunho até os evals: "Em avaliação") → o provedor escolhido entre os da rota → a chave conferida
// naquele provedor (a reserva pelo Liame vale só para o texto) → o teto próprio da chave no mês → a estimativa dentro do
// teto de UMA criação da rota, pela tarifa do modelo na `ai_model_price` (sem ela, o teto da rota: custo que não se mede
// não se gasta abaixo do teto). Depois: o pedido limpo de dado
// pessoal, o gerador (`provedores.ts`), o custo pelo uso devolvido e a linha em `ai_usage` (com a chave da linha, como o
// gateway do texto) e em `ai_exchange` (o pedido e o resumo da mídia; nunca a mídia). A chave que cai é gravada e avisada.

export const TAREFA_CRIAR_IMAGEM = 'criar_imagem';
export const TAREFA_CRIAR_VIDEO = 'criar_video';
export const TAREFA_DA_CRIACAO: Readonly<Record<MediaCreateKind, string>> = { imagem: TAREFA_CRIAR_IMAGEM, video: TAREFA_CRIAR_VIDEO };
/** O nome, em `ai_usage.workflow`, das criações do item do plano: o custo soma no plano. */
export const WORKFLOW_DA_CRIACAO = 'conteudo.criar_midia';
/** As tarefas das rotas da criação pela franquia do DMS Graph (migration 0203): em rascunho até os evals pelo Graph. */
export const TAREFA_CRIAR_IMAGEM_GRAPH = 'criar_imagem_graph';
export const TAREFA_CRIAR_VIDEO_GRAPH = 'criar_video_graph';
export const TAREFA_DO_GRAPH: Readonly<Record<MediaCreateKind, string>> = { imagem: TAREFA_CRIAR_IMAGEM_GRAPH, video: TAREFA_CRIAR_VIDEO_GRAPH };

/**
 * A rota da criação pelo Graph: o modelo que o Graph usa e se a fonte já passou nos evals (`ativa`). A ativa vence a
 * rascunho; nula sem nenhuma das duas. Só lê, na transação de quem chama.
 */
export async function rotaDoGraph(tx: Tx, tipo: MediaCreateKind): Promise<{ model: string; ativa: boolean } | null> {
  const r = await tx.execute<{ model: string; ativa: boolean }>(sql`
    select model, status = 'ativa' as ativa
      from liame.ai_model_route where task = ${TAREFA_DO_GRAPH[tipo]} and status in ('ativa', 'rascunho')
     order by (status = 'ativa') desc, version desc limit 1`);
  return r.rows[0] ?? null;
}

export type PedidoDeCriacao = {
  tenantId: string;
  brandId: string | null;
  tipo: MediaCreateKind;
  provider: MediaCreateProvider;
  formato: 'foto' | 'story' | 'reels';
  tamanho: MediaCreateSize | null;
  segundos: number | null;
  /** O pedido ao gerador (o do Criativo, conferido, com as regras fixas do código). */
  prompt: string;
};

export type CriacaoFeita = { ok: true; bytes: Buffer; mime: string; usageId: string; provider: MediaCreateProvider; model: string; custo: bigint };
export type CriacaoRecusada = {
  ok: false;
  /** Código curto para o item (`ai_create_reason`): `em_avaliacao`, `sem_chave`, `chave_caiu`, `teto`, `bloqueada`… */
  motivo: string;
  /** Tentar de novo não adianta (a rota em avaliação, a chave, o bloqueio): o item fica com o motivo. */
  definitivo: boolean;
  custo: bigint;
};

type Rota = { version: number; provider: string; model: string; effort: Esforco | null; timeout_ms: number; max_cost_usd_micros: string; fallback: Array<{ provider: string; model: string }> };

type Pronto = {
  barrado: null;
  rota: Rota;
  escolhido: { model: string; principal: boolean };
  chave: string;
  credencialId: string;
  limite: bigint;
  gastoMes: bigint;
  mes: string;
  tarifa: TarifaDoGerador | null;
  estimativa: { micros: bigint; exata: boolean };
};
type Preparo = { barrado: string; definitivo: boolean } | Pronto;

/** O modelo do provedor escolhido na rota (a principal ou a outra opção); nulo quando a rota não tem o provedor. */
export function modeloDoProvedor(rota: Pick<Rota, 'provider' | 'model' | 'fallback'>, provider: string): { model: string; principal: boolean } | null {
  if (rota.provider === provider) return { model: rota.model, principal: true };
  const outro = rota.fallback.find((f) => f.provider === provider);
  return outro ? { model: outro.model, principal: false } : null;
}

/**
 * A tarifa que vale hoje do modelo do gerador: a linha mais nova da `ai_model_price` com a tarifa da mídia (a migration
 * 0202). Nula sem ela: a estimativa fica no teto da rota, e o custo, sem a conta pelos tokens.
 */
export async function tarifaDoGerador(tx: Tx, provider: string, model: string): Promise<TarifaDoGerador | null> {
  const r = await tx.execute<{ entrada: string; texto: string; midia: string }>(sql`
    select input_usd_micros_per_mtok::text as entrada, output_usd_micros_per_mtok::text as texto, media_output_usd_micros_per_mtok::text as midia
      from liame.ai_model_price
     where provider = ${provider} and model = ${model} and media_output_usd_micros_per_mtok is not null
       and valid_from <= (now() at time zone 'UTC')::date
     order by valid_from desc
     limit 1`);
  const l = r.rows[0];
  return l ? { entrada: BigInt(l.entrada), texto: BigInt(l.texto), midia: BigInt(l.midia) } : null;
}

/** A falha do gerador vale tentar de novo? A rede, o prazo, o limite de taxa e a resposta fora do formato, sim. */
export const passaDeNovo = (f: FalhaDaGeracao): boolean => f.tipo === 'fora_do_ar' || f.tipo === 'taxa' || f.tipo === 'resposta';

@Injectable()
export class GeradorDeMidia {
  private readonly logger = new Logger('ia-midia');

  /** O `fetch` até o gerador; o teste troca por um simulado (nenhuma chamada de verdade). */
  buscar: Buscar = (entrada, init) => fetch(entrada, init);

  constructor(
    @Inject(DATABASE) private readonly database: Database | null,
    private readonly flags: FlagService,
    private readonly switches: KillSwitchService,
    @Optional() private readonly chaves?: ChavesDaEmpresa,
  ) {}

  private banco(): Db {
    if (!this.database) throw new Error('ia-midia: sem banco');
    return this.database.db;
  }

  /** A rota ativa da tarefa (nula: "Em avaliação"). */
  async rotaAtiva(tx: Tx, tipo: MediaCreateKind): Promise<Rota | null> {
    const r = await tx.execute<Rota>(sql`
      select version, provider, model, effort, timeout_ms, max_cost_usd_micros::text as max_cost_usd_micros, fallback
        from liame.ai_model_route where task = ${TAREFA_DA_CRIACAO[tipo]} and status = 'ativa'`);
    return r.rows[0] ?? null;
  }

  /** A rota da tarefa para a tela, mesmo em rascunho (o modelo e o teto que a estimativa mostra). A ativa vence. */
  async rotaParaATela(tx: Tx, tipo: MediaCreateKind): Promise<(Rota & { ativa: boolean }) | null> {
    const r = await tx.execute<Rota & { ativa: boolean }>(sql`
      select version, provider, model, effort, timeout_ms, max_cost_usd_micros::text as max_cost_usd_micros, fallback, status = 'ativa' as ativa
        from liame.ai_model_route where task = ${TAREFA_DA_CRIACAO[tipo]} and status in ('ativa', 'rascunho')
       order by (status = 'ativa') desc, version desc limit 1`);
    return r.rows[0] ?? null;
  }

  /**
   * A opção de um provedor para a tela (P52), só lendo, na transação da rota: o modelo da rota (mesmo em rascunho), se
   * pode criar agora e por quê não (`em_avaliacao`, `sem_chave`, `chave_caiu`, `teto`), a tarifa do modelo na
   * `ai_model_price` e o teto de UMA criação da rota (a estimativa da OpenAI, que não dá o preço por imagem). Nada é
   * gravado (o aviso do teto sai na criação). Nula quando a rota da tarefa não tem o provedor.
   */
  async opcaoParaATela(
    tx: Tx,
    tenantId: string,
    tipo: MediaCreateKind,
    provider: MediaCreateProvider,
  ): Promise<{ model: string; available: boolean; reason: 'em_avaliacao' | 'sem_chave' | 'chave_caiu' | 'teto' | null; tarifa: TarifaDoGerador | null; teto: bigint } | null> {
    const rota = await this.rotaParaATela(tx, tipo);
    const escolhido = rota ? modeloDoProvedor(rota, provider) : null;
    if (!rota || !escolhido) return null;
    const teto = BigInt(rota.max_cost_usd_micros);
    const tarifa = await tarifaDoGerador(tx, provider, escolhido.model);
    const com = (reason: 'em_avaliacao' | 'sem_chave' | 'chave_caiu' | 'teto' | null) => ({ model: escolhido.model, available: reason === null, reason, tarifa, teto });
    if (!rota.ativa) return com('em_avaliacao');
    const viva = this.chaves ? await this.chaves.daEmpresa(tx, tenantId, provider) : null;
    if (!viva) return com('sem_chave');
    if (qualChave(true, viva.linha, Boolean(viva.chave)) !== 'empresa' || !viva.chave) return com('chave_caiu');
    const mes = await gastoDaChaveNoMes(tx, tenantId, viva.linha.id);
    if (faixaDoTeto(mes.gasto, BigInt(viva.linha.monthly_limit_usd_micros)) === 'bloqueado') return com('teto');
    return com(null);
  }

  /**
   * As conferências de antes do gasto, sem chamar o gerador: a rotina pergunta antes de gastar com o Criativo (o pedido
   * escrito para um gerador que não vai criar seria gasto à toa). A criação confere tudo de novo.
   */
  async pronto(p: Omit<PedidoDeCriacao, 'prompt'>): Promise<{ ok: true } | CriacaoRecusada> {
    const preparo = await this.preparar(p);
    return preparo.barrado !== null ? { ok: false, motivo: preparo.barrado, definitivo: preparo.definitivo, custo: 0n } : { ok: true };
  }

  /**
   * Cria a mídia. Nunca lança pelo provedor nem pela regra: devolve o motivo, e a rotina grava no item (nada cai calado).
   * O custo do que o gerador cobrou (mesmo na falha com uso) vai junto.
   */
  async criar(p: PedidoDeCriacao): Promise<CriacaoFeita | CriacaoRecusada> {
    const recusa = (motivo: string, definitivo: boolean, custo = 0n): CriacaoRecusada => ({ ok: false, motivo, definitivo, custo });
    const contexto = { tenantId: p.tenantId, userId: null };
    const db = this.banco();
    const preparo = await this.preparar(p);
    if (preparo.barrado !== null) return recusa(preparo.barrado, preparo.definitivo);
    const { rota, escolhido } = preparo;

    // O pedido vai limpo de dado pessoal (como no gateway do texto); o que sai foi o conferido pelo código.
    const limpo = limparTexto(p.prompt);
    const pedido: PedidoAoGerador =
      p.tipo === 'imagem'
        ? { tipo: 'imagem', provider: p.provider, model: escolhido.model, prompt: limpo.texto, formato: p.formato === 'story' ? 'story' : 'foto', tamanho: p.tamanho ?? '1K', esforco: rota.effort, prazoMs: rota.timeout_ms }
        : { tipo: 'video', provider: 'google', model: escolhido.model, prompt: limpo.texto, segundos: p.segundos ?? 0, prazoMs: rota.timeout_ms };
    const r = await pedirAoGerador(this.buscar, preparo.chave, pedido);
    return this.registrar(p, contexto, db, preparo, limpo, r);
  }

  /** Flags, trava, rota, provedor, chave, teto da chave e estimativa: o que barra antes do gerador, com o motivo. */
  private async preparar(p: Omit<PedidoDeCriacao, 'prompt'>): Promise<Preparo> {
    if (!this.chaves) return { barrado: 'sem_chave', definitivo: true };
    const contexto = { tenantId: p.tenantId, userId: null };
    if (!(await this.flags.isEnabled('ia', this.flags.context({ ...contexto, brandId: p.brandId })))) return { barrado: 'ia_desligada', definitivo: true };
    if (!(await this.chaves.ligada(p.tenantId))) return { barrado: 'chave_desligada', definitivo: true };
    const chaves = this.chaves;
    const db = this.banco();

    const preparo = await withContext(db, contexto, async (tx): Promise<Preparo> => {
      if (await this.switches.check(tx, { tenantId: p.tenantId, provider: 'ai', brandId: p.brandId })) return { barrado: 'travada', definitivo: false } as const;
      const rota = await this.rotaAtiva(tx, p.tipo);
      if (!rota) return { barrado: 'em_avaliacao', definitivo: true } as const;
      const escolhido = modeloDoProvedor(rota, p.provider);
      if (!escolhido) return { barrado: 'provedor_fora_da_rota', definitivo: true } as const;
      const viva = await chaves.daEmpresa(tx, p.tenantId, p.provider);
      if (!viva) return { barrado: 'sem_chave', definitivo: true } as const;
      // A reserva pelo Liame vale só para o texto: a chave que caiu para a criação.
      if (qualChave(true, viva.linha, Boolean(viva.chave)) !== 'empresa' || !viva.chave) return { barrado: 'chave_caiu', definitivo: true } as const;
      const mes = await gastoDaChaveNoMes(tx, p.tenantId, viva.linha.id);
      const limite = BigInt(viva.linha.monthly_limit_usd_micros);
      if (faixaDoTeto(mes.gasto, limite) === 'bloqueado') {
        await this.registrarBarrado(tx, p, rota, viva.linha.id);
        await gravarAviso(tx, { tenantId: p.tenantId, credencialId: viva.linha.id, tipo: 'teto_100', evento: mes.mes });
        return { barrado: 'teto', definitivo: true } as const;
      }
      const alvo = p.tipo === 'imagem' ? { tipo: 'imagem' as const, provider: p.provider, tamanho: p.tamanho ?? '1K' } : { tipo: 'video' as const, provider: p.provider, segundos: p.segundos ?? 0 };
      const teto = BigInt(rota.max_cost_usd_micros);
      const tarifa = await tarifaDoGerador(tx, p.provider, escolhido.model);
      const estimativa = estimarCriacao(alvo, tarifa, teto);
      if (estimativa.micros > teto) return { barrado: 'acima_do_teto_da_rota', definitivo: true } as const;
      return { barrado: null, rota, escolhido, chave: viva.chave, credencialId: viva.linha.id, limite, gastoMes: mes.gasto, mes: mes.mes, tarifa, estimativa };
    });
    if (preparo.barrado !== null && preparo.barrado !== 'em_avaliacao') this.logger.warn(`ia-midia: ${TAREFA_DA_CRIACAO[p.tipo]} da empresa ${p.tenantId} parada antes do gerador (${preparo.barrado})`);
    return preparo;
  }

  /** O custo, a linha em `ai_usage` e em `ai_exchange`, os avisos da chave e o resultado para a rotina. */
  private async registrar(
    p: PedidoDeCriacao,
    contexto: { tenantId: string; userId: null },
    db: Db,
    preparo: Pronto,
    limpo: { texto: string; removidos: number },
    r: Awaited<ReturnType<typeof pedirAoGerador>>,
  ): Promise<CriacaoFeita | CriacaoRecusada> {
    const recusa = (motivo: string, definitivo: boolean, custo = 0n): CriacaoRecusada => ({ ok: false, motivo, definitivo, custo });
    const { rota, escolhido } = preparo;
    // O custo: pelo uso que o provedor devolveu; sem o uso, na mídia que chegou, a estimativa (nunca zero calado).
    const pelaTarifa = r.uso ? custoDoUso(preparo.tarifa, r.uso) : null;
    const custo = r.uso?.doProvedor && pelaTarifa !== null ? pelaTarifa : r.ok ? preparo.estimativa.micros : 0n;
    const usageId = uuidv7();
    const falha = r.ok ? null : r.falha;
    try {
      await withContext(db, contexto, async (tx) => {
        await tx.execute(sql`
          insert into liame.ai_usage (id, tenant_id, brand_id, user_id, workflow, task, route_version, prompt_version, provider, model, served_by,
                                      inference_geo, input_tokens, cache_read_tokens, cache_write_tokens, output_tokens, reasoning_tokens,
                                      cost_usd_micros, latency_ms, tool_calls, tool_failures, outcome, error_code, pii_removed, trace_id, occurred_at,
                                      answered, credential, credential_id, key_fallback)
          values (${usageId}, ${p.tenantId}, ${p.brandId}, null, ${WORKFLOW_DA_CRIACAO}, ${TAREFA_DA_CRIACAO[p.tipo]}, ${rota.version}, null,
                  ${p.provider}, ${escolhido.model}, ${escolhido.principal ? 'principal' : 'reserva'}, null,
                  ${r.uso?.entrada ?? 0}, 0, 0, ${(r.uso?.midia ?? 0) + (r.uso?.texto ?? 0)}, ${r.uso?.raciocinio ?? 0},
                  ${custo.toString()}, ${r.latenciaMs}, 0, 0, ${r.ok ? 'ok' : 'erro'}, ${falha ? `${falha.tipo}:${falha.codigo}`.slice(0, 60) : null},
                  ${limpo.removidos}, null, ${new Date().toISOString()}, ${r.ok}, 'empresa', ${preparo.credencialId}, false)`);
        await tx.execute(sql`
          insert into liame.ai_exchange (usage_id, tenant_id, request, response)
          values (${usageId}, ${p.tenantId},
                  ${JSON.stringify({ tipo: p.tipo, formato: p.formato, tamanho: p.tamanho, segundos: p.segundos, pedido: limpo.texto })}::jsonb,
                  ${JSON.stringify(r.ok ? { mime: r.mime, bytes: r.bytes.length, uso: r.uso } : { falha: r.falha, uso: r.uso })}::jsonb)`);
      });
    } catch (err) {
      // Mídia sem registro de custo furaria o teto: não é entregue. O log leva os números para a conferência.
      this.logger.error(`ia-midia: registro de uso falhou (${err instanceof Error ? err.message : String(err)}); ${TAREFA_DA_CRIACAO[p.tipo]}, empresa ${p.tenantId}, ${escolhido.model}, ${custo} micros`);
      return recusa('registro', false, custo);
    }
    await this.depois(p, preparo, falha, custo);
    if (!r.ok) {
      this.logger.warn(`ia-midia: ${TAREFA_DA_CRIACAO[p.tipo]} sem mídia (${p.provider}/${escolhido.model}: ${r.falha.tipo} ${r.falha.codigo})`);
      if (r.falha.tipo === 'recusada' || r.falha.tipo === 'sem_credito') return recusa('chave_caiu', true, custo);
      return recusa(r.falha.tipo === 'bloqueada' ? 'bloqueada' : `gerador_${r.falha.tipo}`, !passaDeNovo(r.falha), custo);
    }
    if (custo > BigInt(rota.max_cost_usd_micros)) this.logger.warn(`ia-midia: ${TAREFA_DA_CRIACAO[p.tipo]} custou ${custo} micros, acima do teto da rota (${rota.max_cost_usd_micros})`);
    return { ok: true, bytes: r.bytes, mime: r.mime, usageId, provider: p.provider, model: escolhido.model, custo };
  }

  /** A chave que caiu (gravada e avisada ao Dono) e os avisos do teto próprio em 70% e em 100% no mês. Falha fica no log. */
  private async depois(p: PedidoDeCriacao, preparo: { credencialId: string; limite: bigint; gastoMes: bigint; mes: string }, falha: FalhaDaGeracao | null, custo: bigint): Promise<void> {
    if (!this.chaves) return;
    try {
      if (falha && (falha.tipo === 'recusada' || falha.tipo === 'sem_credito') && DERRUBA_A_CHAVE.has(falha.tipo)) {
        await this.chaves.marcarQueda(p.tenantId, preparo.credencialId, p.provider as AiKeyProvider, falha as FalhaDaChave & { tipo: 'recusada' | 'sem_credito' }, 'worker');
      }
      const antes = preparo.gastoMes;
      const depois = antes + custo;
      const limite = preparo.limite;
      if (depois >= limite && antes < limite) await this.chaves.avisarTeto(p.tenantId, preparo.credencialId, 'teto_100', preparo.mes);
      else if (depois * 100n >= limite * 70n && antes * 100n < limite * 70n) await this.chaves.avisarTeto(p.tenantId, preparo.credencialId, 'teto_70', preparo.mes);
    } catch (err) {
      this.logger.error(`ia-midia: o aviso da chave de IA da empresa ${p.tenantId} falhou: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /** A criação barrada pelo teto da chave antes do gerador: fica registrada, sem modelo e sem custo. */
  private async registrarBarrado(tx: Tx, p: Omit<PedidoDeCriacao, 'prompt'>, rota: Rota, credencialId: string): Promise<void> {
    await tx.execute(sql`
      insert into liame.ai_usage (id, tenant_id, brand_id, user_id, workflow, task, route_version, prompt_version, outcome, credential, credential_id, key_fallback)
      values (${uuidv7()}, ${p.tenantId}, ${p.brandId}, null, ${WORKFLOW_DA_CRIACAO}, ${TAREFA_DA_CRIACAO[p.tipo]}, ${rota.version}, null, 'teto', 'empresa', ${credencialId}, false)`);
  }
}
