import {
  AI_KEY_PROVIDERS,
  type AiCredential,
  type AiCredentialsResponse,
  type AiKeyProvider,
  type RemoveAiCredentialRequest,
  type SaveAiCredentialRequest,
  type UpdateAiCredentialRequest,
} from '@liame/contracts';
import { type Database, type Tx, uuidv7 } from '@liame/database';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { activeTraceId, writeAudit } from '../audit/audit.js';
import { ConfirmacaoService } from '../auth/confirmacao.service.js';
import { type AuthContext, currentTx } from '../context/request-context.js';
import { actorLabel, actorTypeOf } from '../context/unit-of-work.interceptor.js';
import { DATABASE } from '../database/database.module.js';
import { AppProblem } from '../errors/problems.js';
import { VaultService } from '../vault/vault.service.js';
import {
  ChavesDaEmpresa,
  type Conferencia,
  conferirNoProvedor,
  DERRUBA_A_CHAVE,
  finalDaChave,
  gravarAviso,
  type LinhaDaChave,
  modelosDasRotas,
  NOME_DO_PROVEDOR,
  PROPOSITO_DA_CHAVE,
  provedoresLiberados,
} from './chave-da-empresa.js';
import { naTransacaoDaEmpresa } from './na-empresa.js';
import { faixaDoTeto } from './teto.js';

// As rotas da chave de IA da empresa (A7, W15a; D-A7-110 a D-A7-120; protótipo P52). Só o Dono informa, troca, confere,
// apaga e muda o teto (`ia_chave.gerenciar`, fora do parceiro); quem vê Contas conectadas vê a situação, sem os 4 últimos
// caracteres. A conferência no provedor roda sem transação aberta; a confirmação na hora, a gravação, o cofre, a
// auditoria e o e-mail ao Dono, numa transação só. A chave nunca volta: só `key_last4`.

/** A permissão de cuidar da chave (D-A7-110). */
export const PERMISSAO_DA_CHAVE = 'ia_chave.gerenciar';

type Quem = { tenantId: string; userId: string };
type Linha = LinhaDaChave & { gasto: string };
type Mes = { de: string; ate: string; fuso: string };

const iso = (v: Date | string): string => (v instanceof Date ? v : new Date(v)).toISOString();

function quem(auth: AuthContext): Quem {
  if (!auth.tenantId) throw new AppProblem(403, 'sem-empresa-ativa', 'Escolha uma empresa', 'Selecione uma empresa com acesso ativo.');
  // Quem vem de uma agência não vê a chave (D-A7-110).
  if (auth.partner) throw new AppProblem(403, 'chave-so-da-empresa', 'Só a empresa vê a chave de IA', 'A chave de IA da empresa é cuidada pelo Dono; quem vem de uma agência não a vê.');
  return { tenantId: auth.tenantId, userId: auth.userId };
}

function desligada(): AppProblem {
  return new AppProblem(409, 'funcao-desligada', 'Função desligada', 'A chave de IA da empresa não está ligada para esta empresa.');
}

/** A recusa da conferência, com o motivo do provedor em código; a chave nunca entra no texto (D-A7-118). */
function recusaDaConferencia(provider: AiKeyProvider, c: Conferencia & { ok: false }): AppProblem {
  const nome = NOME_DO_PROVEDOR[provider];
  if (c.tipo === 'recusada') return new AppProblem(422, 'chave-recusada', `A ${nome} recusou a chave`, `A ${nome} recusou a chave (${c.codigo}). Confira se copiou a chave inteira e se ela está ativa. Nada foi guardado.`);
  if (c.tipo === 'sem_credito') return new AppProblem(422, 'chave-sem-credito', `A conta na ${nome} está sem crédito`, `A ${nome} recusou por falta de crédito ou pelo limite de gasto da conta (${c.codigo}). Coloque crédito na conta e tente de novo. Nada foi guardado.`);
  return new AppProblem(503, 'provedor-fora-do-ar', `A ${nome} não respondeu`, `A ${nome} não respondeu agora (${c.codigo}). Tente de novo em alguns minutos. Nada foi guardado.`);
}

@Injectable()
export class ChaveDeIaService {
  private readonly logger = new Logger('chave-ia');

  /** A conferência no provedor (D-A7-118); o teste troca por uma simulada. Endereço fixo, sem redirecionamento. */
  buscar: typeof fetch = (entrada, init) => fetch(entrada, init);

  constructor(
    @Inject(DATABASE) private readonly database: Database | null,
    private readonly chaves: ChavesDaEmpresa,
    private readonly cofre: VaultService,
    private readonly confirmacao: ConfirmacaoService,
  ) {}

  private banco(): Database {
    if (!this.database) throw new AppProblem(503, 'sem-banco', 'Indisponível', 'O banco não está disponível.');
    return this.database;
  }

  /** A situação das chaves da empresa, como a tela a mostra (o cartão do P52 e o uso em Sua equipe). */
  async listar(auth: AuthContext): Promise<AiCredentialsResponse> {
    const q = quem(auth);
    const tx = currentTx();
    return this.montar(tx, auth, q);
  }

  private async montar(tx: Tx, auth: AuthContext, q: Quem): Promise<AiCredentialsResponse> {
    const podeCuidar = auth.permissions.has(PERMISSAO_DA_CHAVE);
    const mes = (
      await tx.execute<Mes>(sql`
        select date_trunc('month', now() at time zone o.timezone)::date::text as de,
               (date_trunc('month', now() at time zone o.timezone) + interval '1 month' - interval '1 day')::date::text as ate,
               o.timezone as fuso
          from liame.organization o where o.id = ${q.tenantId}`)
    ).rows[0];
    if (!mes) throw new AppProblem(404, 'empresa-nao-encontrada', 'Empresa não encontrada', 'A empresa ativa não foi encontrada.');
    const base = { can_manage: podeCuidar, month: { from: mes.de, to: mes.ate, timezone: mes.fuso } };
    if (!(await this.chaves.ligada(q.tenantId))) return { enabled: false, ...base, providers: [] };
    const linhas = (
      await tx.execute<Linha>(sql`
        select c.id, c.tenant_id, c.provider, c.secret_id, c.key_last4, c.status, c.monthly_limit_usd_micros::text as monthly_limit_usd_micros,
               c.liame_fallback, c.verified_at, c.failed_at, c.last_failure_code, c.created_at, c.updated_at,
               (select coalesce(sum(u.cost_usd_micros), 0)::text from liame.ai_usage u
                 where u.credential = 'empresa' and u.credential_id = c.id
                   and u.occurred_at >= date_trunc('month', now() at time zone o.timezone) at time zone o.timezone) as gasto
          from liame.ai_credential c join liame.organization o on o.id = c.tenant_id
         where c.tenant_id = ${q.tenantId} and c.status <> 'apagada'`)
    ).rows;
    const porProvedor = new Map(linhas.map((l) => [l.provider, l]));
    const liberados = await provedoresLiberados(tx);
    return {
      enabled: true,
      ...base,
      providers: AI_KEY_PROVIDERS.map((provider) => {
        const l = porProvedor.get(provider);
        return { provider, available: liberados.has(provider), credential: l ? this.paraTela(l, podeCuidar) : null };
      }),
    };
  }

  private paraTela(l: Linha, podeCuidar: boolean): AiCredential {
    return {
      id: l.id,
      provider: l.provider,
      status: l.status,
      key_last4: podeCuidar ? l.key_last4 : null,
      verified_at: iso(l.verified_at),
      failed_at: l.failed_at ? iso(l.failed_at) : null,
      failure_code: l.status === 'conferida' ? null : l.last_failure_code,
      monthly_limit_usd_micros: l.monthly_limit_usd_micros,
      spent_usd_micros: l.gasto,
      band: faixaDoTeto(BigInt(l.gasto), BigInt(l.monthly_limit_usd_micros)),
      liame_fallback: l.liame_fallback,
      created_at: iso(l.created_at),
    };
  }

  private async auditar(tx: Tx, auth: AuthContext, acao: string, id: string, before: Record<string, unknown> | null, after: Record<string, unknown>): Promise<void> {
    await writeAudit(tx, {
      tenantId: auth.tenantId!,
      actorType: actorTypeOf(auth),
      actorId: auth.userId,
      actorLabel: actorLabel(auth),
      actorRole: auth.roleKey,
      action: acao,
      resourceType: 'ai_credential',
      resourceId: id,
      before,
      after,
      traceId: activeTraceId(),
      origin: 'api',
    });
  }

  private async vivaParaAtualizar(tx: Tx, tenantId: string, provider: AiKeyProvider): Promise<LinhaDaChave | null> {
    return (
      (
        await tx.execute<LinhaDaChave>(sql`
          select id, tenant_id, provider, secret_id, key_last4, status, monthly_limit_usd_micros::text as monthly_limit_usd_micros,
                 liame_fallback, verified_at, failed_at, last_failure_code, created_at, updated_at
            from liame.ai_credential where tenant_id = ${tenantId} and provider = ${provider} and status <> 'apagada'
             for update`)
      ).rows[0] ?? null
    );
  }

  /**
   * Informar ou trocar (D-A7-119). Primeiro a confirmação na hora, numa transação curta: sem ela, o Liame não chama o
   * provedor (não serve de conferidor de chaves de ninguém), e o código vale uma vez (a chave recusada pede um código
   * novo). Depois a conferência no provedor, sem transação aberta. Só então, numa transação: o cofre, a antiga apagada (e
   * o segredo dela revogado), a nova gravada, a auditoria e o e-mail ao Dono. Se a nova falha, nada muda: a antiga segue.
   */
  async salvar(auth: AuthContext, body: SaveAiCredentialRequest): Promise<AiCredentialsResponse> {
    const q = quem(auth);
    if (!(await this.chaves.ligada(q.tenantId))) throw desligada();
    const provider = body.provider;
    const nome = NOME_DO_PROVEDOR[provider];
    // Liberado pela rota ativa de criação (W15d): lido antes da confirmação, que não se gasta com o provedor em avaliação.
    const liberados = await naTransacaoDaEmpresa(this.banco(), q, () => provedoresLiberados(currentTx()));
    if (!liberados.has(provider)) {
      throw new AppProblem(422, 'provedor-em-avaliacao', `A ${nome} está em avaliação`, `A chave da ${nome} libera depois da avaliação dos modelos de imagem e vídeo. Nada foi guardado.`);
    }
    if (provider === 'google' && body.paid_tier_accepted !== true) {
      throw new AppProblem(422, 'aceite-do-nivel-pago', 'Confirme o faturamento ativo', 'A chave do Google tem de ser de um projeto com faturamento ativo. Marque a confirmação.');
    }
    if (body.liame_fallback && provider !== 'anthropic') {
      throw new AppProblem(422, 'reserva-so-do-texto', 'A reserva vale só para o texto', '"Usar a do Liame se a minha cair" vale só para a chave da Anthropic.');
    }
    const db = this.banco();
    const modelos = await naTransacaoDaEmpresa(db, q, async () => {
      await this.confirmacao.confirmar(currentTx(), q.userId, { code: body.code ?? null, passkey: body.passkey ?? null });
      return provider === 'anthropic' ? modelosDasRotas(currentTx(), provider) : [];
    });
    const conferencia = await conferirNoProvedor(this.buscar, provider, body.api_key, modelos);
    if (!conferencia.ok) {
      this.logger.warn(`chave de IA da empresa ${q.tenantId} (${provider}) não passou na conferência: ${conferencia.tipo} (${conferencia.codigo})`);
      throw recusaDaConferencia(provider, conferencia);
    }
    const final = finalDaChave(body.api_key);
    try {
      return await naTransacaoDaEmpresa(db, q, async () => {
        const tx = currentTx();
        const antiga = await this.vivaParaAtualizar(tx, q.tenantId, provider);
        const id = uuidv7();
        const segredo = await this.cofre.putSecret(tx, { tenantId: q.tenantId, purpose: PROPOSITO_DA_CHAVE, plaintext: body.api_key });
        if (antiga) {
          await tx.execute(sql`
            update liame.ai_credential set status = 'apagada', deleted_at = clock_timestamp(), deleted_by = ${q.userId}, updated_at = clock_timestamp()
             where id = ${antiga.id}`);
          if (antiga.secret_id) await this.cofre.revokeSecret(tx, antiga.secret_id);
        }
        await tx.execute(sql`
          insert into liame.ai_credential (id, tenant_id, provider, secret_id, key_last4, status, monthly_limit_usd_micros, liame_fallback,
                                           paid_tier_accepted_at, created_by, verified_at)
          values (${id}, ${q.tenantId}, ${provider}, ${segredo}, ${final}, 'conferida', ${body.monthly_limit_usd_micros}::bigint,
                  ${body.liame_fallback ?? false}, ${provider === 'google' ? sql`clock_timestamp()` : null}, ${q.userId}, clock_timestamp())`);
        if (antiga) await tx.execute(sql`update liame.ai_credential set replaced_by = ${id} where id = ${antiga.id}`);
        const depois = { provider, key_last4: final, monthly_limit_usd_micros: body.monthly_limit_usd_micros, liame_fallback: body.liame_fallback ?? false };
        await this.auditar(tx, auth, antiga ? 'ia_chave.trocar' : 'ia_chave.informar', id, antiga ? { provider, key_last4: antiga.key_last4, status: antiga.status } : null, depois);
        await gravarAviso(tx, { tenantId: q.tenantId, credencialId: id, tipo: antiga ? 'trocada' : 'informada', evento: 'unico' });
        this.chaves.esquecer(q.tenantId, provider);
        return this.montar(tx, auth, q);
      });
    } catch (err) {
      // Dois pedidos ao mesmo tempo para o mesmo provedor: a regra de uma viva por provedor recusa o segundo.
      const e = err as { code?: string; cause?: { code?: string } } | null;
      if (e?.code === '23505' || e?.cause?.code === '23505') {
        throw new AppProblem(409, 'chave-mudou', 'A chave mudou', 'Outra pessoa mudou a chave agora. Abra de novo e confira.');
      }
      throw err;
    }
  }

  /**
   * "Conferir de novo" e "Tentar de novo agora" (D-A7-114, D-A7-118): a mesma conferência barata, com a chave do cofre.
   * Passou: a chave volta a `conferida` (a que tinha caído avisa o Dono que voltou). Recusada ou sem crédito: a chave cai.
   * O provedor fora do ar não muda nada (503). Tudo vai à auditoria.
   */
  async conferir(auth: AuthContext, provider: AiKeyProvider): Promise<AiCredentialsResponse> {
    const q = quem(auth);
    if (!(await this.chaves.ligada(q.tenantId))) throw desligada();
    const db = this.banco();
    const lido = await naTransacaoDaEmpresa(db, q, async () => {
      const tx = currentTx();
      const linha = (
        await tx.execute<LinhaDaChave>(sql`
          select id, tenant_id, provider, secret_id, key_last4, status, monthly_limit_usd_micros::text as monthly_limit_usd_micros,
                 liame_fallback, verified_at, failed_at, last_failure_code, created_at, updated_at
            from liame.ai_credential where tenant_id = ${q.tenantId} and provider = ${provider} and status <> 'apagada'`)
      ).rows[0];
      if (!linha?.secret_id) return null;
      const chave = await this.cofre.readSecret(tx, linha.secret_id);
      return chave ? { linha, chave, modelos: provider === 'anthropic' ? await modelosDasRotas(tx, provider) : [] } : null;
    });
    if (!lido) throw new AppProblem(404, 'sem-chave', 'Sem chave', 'Não há chave de IA deste provedor na empresa.');
    const c = await conferirNoProvedor(this.buscar, provider, lido.chave, lido.modelos);
    return naTransacaoDaEmpresa(db, q, async () => {
      const tx = currentTx();
      const { linha } = lido;
      const antes = { status: linha.status };
      if (c.ok) {
        const r = await tx.execute<{ id: string }>(sql`
          update liame.ai_credential set status = 'conferida', verified_at = clock_timestamp(), failed_at = null, last_failure_code = null, updated_at = clock_timestamp()
           where id = ${linha.id} and status = ${linha.status} returning id`);
        if (!r.rows[0]) throw new AppProblem(409, 'chave-mudou', 'A chave mudou', 'A chave mudou enquanto era conferida. Abra de novo e confira.');
        await this.auditar(tx, auth, 'ia_chave.conferir', linha.id, antes, { provider, key_last4: linha.key_last4, result: 'conferida' });
        if (linha.status !== 'conferida') {
          await this.auditar(tx, auth, 'ia_chave.voltou', linha.id, antes, { provider, key_last4: linha.key_last4, status: 'conferida' });
          await gravarAviso(tx, { tenantId: q.tenantId, credencialId: linha.id, tipo: 'voltou', evento: new Date().toISOString() });
        }
      } else if (DERRUBA_A_CHAVE.has(c.tipo)) {
        const r = await tx.execute<{ failed_at: Date | string }>(sql`
          update liame.ai_credential set status = ${c.tipo}, last_failure_code = ${c.codigo}, failed_at = clock_timestamp(), updated_at = clock_timestamp()
           where id = ${linha.id} and status = ${linha.status} returning failed_at`);
        if (!r.rows[0]) throw new AppProblem(409, 'chave-mudou', 'A chave mudou', 'A chave mudou enquanto era conferida. Abra de novo e confira.');
        await this.auditar(tx, auth, 'ia_chave.conferir', linha.id, antes, { provider, key_last4: linha.key_last4, result: c.tipo, failure_code: c.codigo });
        if (linha.status === 'conferida') {
          await this.auditar(tx, auth, 'ia_chave.caiu', linha.id, antes, { provider, key_last4: linha.key_last4, status: c.tipo, failure_code: c.codigo });
          await gravarAviso(tx, { tenantId: q.tenantId, credencialId: linha.id, tipo: 'caiu', evento: iso(r.rows[0].failed_at), motivo: c.tipo as 'recusada' | 'sem_credito' });
        }
      } else {
        // O provedor não respondeu: nada muda na chave, e a tentativa fica na auditoria.
        await this.auditar(tx, auth, 'ia_chave.conferir', linha.id, antes, { provider, key_last4: linha.key_last4, result: c.tipo, failure_code: c.codigo });
      }
      this.chaves.esquecer(q.tenantId, provider);
      return this.montar(tx, auth, q);
    }).then((resposta) => {
      if (!c.ok && !DERRUBA_A_CHAVE.has(c.tipo)) throw recusaDaConferencia(provider, c);
      return resposta;
    });
  }

  /**
   * Apagar (D-A7-119): pede a confirmação na hora; o segredo sai do cofre na mesma transação (revogado: ninguém mais o
   * lê), e o texto volta à chave do Liame, dentro da franquia. A tela lembra de apagar a chave também no provedor.
   */
  async apagar(auth: AuthContext, provider: AiKeyProvider, body: RemoveAiCredentialRequest): Promise<AiCredentialsResponse> {
    const q = quem(auth);
    if (!(await this.chaves.ligada(q.tenantId))) throw desligada();
    const tx = currentTx();
    await this.confirmacao.confirmar(tx, q.userId, { code: body.code ?? null, passkey: body.passkey ?? null });
    const viva = await this.vivaParaAtualizar(tx, q.tenantId, provider);
    if (!viva) throw new AppProblem(404, 'sem-chave', 'Sem chave', 'Não há chave de IA deste provedor na empresa.');
    await tx.execute(sql`
      update liame.ai_credential set status = 'apagada', deleted_at = clock_timestamp(), deleted_by = ${q.userId}, updated_at = clock_timestamp()
       where id = ${viva.id}`);
    if (viva.secret_id) await this.cofre.revokeSecret(tx, viva.secret_id);
    await this.auditar(tx, auth, 'ia_chave.apagar', viva.id, { provider, key_last4: viva.key_last4, status: viva.status }, { provider, key_last4: viva.key_last4, status: 'apagada' });
    await gravarAviso(tx, { tenantId: q.tenantId, credencialId: viva.id, tipo: 'apagada', evento: 'unico' });
    this.chaves.esquecer(q.tenantId, provider);
    return this.montar(tx, auth, q);
  }

  /** Mudar o teto próprio ou a reserva pelo Liame (D-A7-114, D-A7-115); cada mudança vai à auditoria com o antes e o depois. */
  async atualizar(auth: AuthContext, provider: AiKeyProvider, body: UpdateAiCredentialRequest): Promise<AiCredentialsResponse> {
    const q = quem(auth);
    if (!(await this.chaves.ligada(q.tenantId))) throw desligada();
    if (body.monthly_limit_usd_micros === undefined && body.liame_fallback === undefined) {
      throw new AppProblem(400, 'nada-a-mudar', 'Nada a mudar', 'Informe o teto ou a reserva.');
    }
    if (body.liame_fallback && provider !== 'anthropic') {
      throw new AppProblem(422, 'reserva-so-do-texto', 'A reserva vale só para o texto', '"Usar a do Liame se a minha cair" vale só para a chave da Anthropic.');
    }
    const tx = currentTx();
    const viva = await this.vivaParaAtualizar(tx, q.tenantId, provider);
    if (!viva) throw new AppProblem(404, 'sem-chave', 'Sem chave', 'Não há chave de IA deste provedor na empresa.');
    const teto = body.monthly_limit_usd_micros ?? viva.monthly_limit_usd_micros;
    const reserva = body.liame_fallback ?? viva.liame_fallback;
    await tx.execute(sql`
      update liame.ai_credential set monthly_limit_usd_micros = ${teto}::bigint, liame_fallback = ${reserva}, updated_at = clock_timestamp()
       where id = ${viva.id}`);
    if (teto !== viva.monthly_limit_usd_micros) {
      await this.auditar(tx, auth, 'ia_chave.teto', viva.id, { monthly_limit_usd_micros: viva.monthly_limit_usd_micros }, { provider, key_last4: viva.key_last4, monthly_limit_usd_micros: teto });
    }
    if (reserva !== viva.liame_fallback) {
      await this.auditar(tx, auth, 'ia_chave.reserva_do_liame', viva.id, { liame_fallback: viva.liame_fallback }, { provider, key_last4: viva.key_last4, liame_fallback: reserva });
    }
    return this.montar(tx, auth, q);
  }
}
