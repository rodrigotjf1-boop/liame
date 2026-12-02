import { type Database, withSystem } from '@liame/database';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { naTransacaoDaEmpresa } from '../ai/na-empresa.js';
import { bloqueioDasContas, contasDaMarca } from '../campanhas/campanhas-novas.service.js';
import { contaConectada } from '../connections/conectada.js';
import { PROVEDOR_INSTAGRAM } from '../connectors/meta/publicacao.js';
import { postsQueEsperamODestaque } from '../conteudo/campanha-do-destaque-leitura.js';
import { ConteudoService, FLAG_DO_PLANO_DE_CONTEUDO } from '../conteudo/conteudo.service.js';
import { contaDoInstagram, encherVagas, fusoDaMarca, gravarCandidatos, lerRegua, travarAVez } from '../conteudo/sugestoes-leitura.js';
import { currentTx } from '../context/request-context.js';
import { DATABASE } from '../database/database.module.js';
import { FlagService } from '../flags/flag.service.js';
import { naOrdemDaFila, vezNaFila } from './ordem-da-fila.js';
import { type JobScope, tenantFilter } from './outbox-publisher.js';

// A rotina das sugestões de campanha do plano de conteúdo (PC9, parte 2; migration 0186; P50, D-PC-52 a D-PC-58 e
// D-PC-62). Fica na pasta do worker porque abre e reserva a vez das marcas em escopo de sistema (regra
// `liame-escopo-sistema`); a conta de cada marca roda na transação da empresa dela (`conteudo/sugestoes-leitura.ts`), com as
// regras puras em `conteudo/sugestoes-de-campanha.ts`. Duas partes:
//   - abrir a vez: a marca com a conta do Instagram conectada ganha a linha dela na fila (a função `plano_conteudo` é
//     conferida na vez: desligada, a marca volta em 6 horas, sem gravar nada);
//   - a vez de cada marca, a cada 3 horas: a régua do post e o ranking do cardápio, o que vence, o que entra na fila e as
//     vagas que abrem (2 abertas e 3 novas por semana). A vez fica travada durante a conta (a mesma linha que as ações das
//     pessoas travam). A falha fora do previsto conta a tentativa e espera mais (15 minutos, 1 hora, 3 horas), com o motivo
//     em código; a reserva (30 minutos) devolve a marca se o worker cair no meio (V106).
// Sem IA, sem a Meta e sem gasto: só o que a leitura do Instagram, o caixa do Regem e a verba já guardam.

/** A marca reservada volta para a fila depois disto se o worker cair no meio. */
const RESERVA = '30 minutes';
/** A próxima volta de uma marca conferida (a leitura do Instagram e do caixa anda de hora em hora a cada dia). */
export const HORAS_ENTRE_AS_VOLTAS = 3;
/** Sem a função, sem a conta do Instagram ou sem a conta de anúncios: a marca volta depois disto, sem gravar nada. */
export const HORAS_DE_ESPERA_SEM_FUNCAO = 6;
/** As esperas da falha fora do previsto, em minutos (a última se repete). */
export const ESPERAS_DA_FALHA_MIN = [15, 60, 180] as const;

export type VezDaSugestao = {
  brandId: string;
  tenantId: string;
  situacao: 'feito' | 'desligada' | 'sem_instagram' | 'sem_conta_de_anuncios' | 'sem_marca' | 'falhou';
  entraram?: number;
  abriram?: number;
};

type Reservada = { id: string; tenant_id: string; vez: string };

@Injectable()
export class SugestoesDeCampanhaRotina {
  private readonly logger = new Logger('sugestoes-de-campanha');

  constructor(
    @Inject(DATABASE) private readonly database: Database | null,
    private readonly flags: FlagService,
    private readonly conteudo: ConteudoService,
  ) {}

  /** Abre a vez das marcas com a conta do Instagram conectada e ainda sem a linha na fila. Devolve quantas abriram. */
  async abrir(porPagina = 500, agora = new Date(), scope: JobScope = {}): Promise<number> {
    if (!this.database) return 0;
    const ref = sql`${agora.toISOString()}::timestamptz`;
    return withSystem(this.database.db, async (tx) => {
      const r = await tx.execute<{ brand_id: string }>(sql`
        insert into liame.content_campaign_suggestion_turn (brand_id, tenant_id, next_at, created_at, updated_at)
        select x.brand_id, x.tenant_id, ${ref}, ${ref}, ${ref}
          from (select distinct a.brand_id, a.tenant_id
                  from liame.connected_account a
                  join liame.brand b on b.id = a.brand_id and b.archived_at is null
                 where a.provider = ${PROVEDOR_INSTAGRAM} and a.brand_id is not null and ${contaConectada('a')}
                   and not exists (select 1 from liame.content_campaign_suggestion_turn t where t.brand_id = a.brand_id)
                   ${tenantFilter(scope, sql`a.tenant_id`)}
                 order by a.brand_id
                 limit ${porPagina}) x
        on conflict (brand_id) do nothing
        returning brand_id`);
      return r.rows.length;
    });
  }

  /**
   * As marcas cuja vez chegou, a mais atrasada primeiro (reservadas com SKIP LOCKED na própria linha, V35; a ordem pelo
   * `vezNaFila`, V127), cada uma na transação da empresa dela.
   */
  async executarLote(limite = 5, scope: JobScope = {}, agora?: Date): Promise<VezDaSugestao[]> {
    if (!this.database) return [];
    const database = this.database;
    const quando = agora ?? new Date();
    const ref = sql`${quando.toISOString()}::timestamptz`;
    const reservadas = await withSystem(database.db, async (tx) =>
      (
        await tx.execute<Reservada>(sql`
          with devidas as materialized (
            select t.brand_id, ${vezNaFila(sql`t.next_at`)} as vez
              from liame.content_campaign_suggestion_turn t
             where t.next_at <= ${ref} ${tenantFilter(scope, sql`t.tenant_id`)}
             order by t.next_at, t.brand_id
             limit ${limite}
             for update of t skip locked
          )
          update liame.content_campaign_suggestion_turn t
             set next_at = ${ref} + ${RESERVA}::interval, updated_at = ${ref}
            from devidas x
           where t.brand_id = x.brand_id
          returning t.brand_id as id, t.tenant_id, x.vez`)
      ).rows,
    );
    const vezes: VezDaSugestao[] = [];
    for (const l of naOrdemDaFila(reservadas)) {
      try {
        vezes.push(await naTransacaoDaEmpresa(database, { tenantId: l.tenant_id, userId: null }, () => this.conferir(l.tenant_id, l.id, quando)));
      } catch (err) {
        // A falha fora do previsto não segura as outras marcas: conta a tentativa e espera mais (LIC-001, V106).
        this.logger.error(`sugestões da marca ${l.id}: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
        try {
          await naTransacaoDaEmpresa(database, { tenantId: l.tenant_id, userId: null }, () => this.falhou(l.id, quando));
        } catch (err2) {
          this.logger.error(`sugestões da marca ${l.id}: não foi possível registrar a falha: ${err2 instanceof Error ? err2.message : String(err2)}`);
        }
        vezes.push({ brandId: l.id, tenantId: l.tenant_id, situacao: 'falhou' });
      }
    }
    return vezes;
  }

  /** A vez de uma marca, na transação da empresa: a régua, o ranking, a fila e as vagas. */
  async conferir(tenantId: string, brandId: string, agora: Date): Promise<VezDaSugestao> {
    const tx = currentTx();
    await travarAVez(tenantId, brandId, agora);
    const vez = (situacao: VezDaSugestao['situacao'], extra: Partial<VezDaSugestao> = {}): VezDaSugestao => ({ brandId, tenantId, situacao, ...extra });
    const esperar = async (horas: number, situacao: VezDaSugestao['situacao']): Promise<VezDaSugestao> => {
      await tx.execute(sql`
        update liame.content_campaign_suggestion_turn
           set next_at = ${agora.toISOString()}::timestamptz + make_interval(hours => ${horas}), attempts = 0, last_error = null,
               updated_at = ${agora.toISOString()}::timestamptz
         where brand_id = ${brandId}`);
      return vez(situacao);
    };
    const marca = (await tx.execute<{ id: string }>(sql`select id from liame.brand where id = ${brandId} and archived_at is null`)).rows[0];
    if (!marca) return esperar(24, 'sem_marca');
    if (!(await this.flags.isEnabled(FLAG_DO_PLANO_DE_CONTEUDO, this.flags.context({ tenantId, brandId })))) return esperar(HORAS_DE_ESPERA_SEM_FUNCAO, 'desligada');
    const conta = await contaDoInstagram(brandId);
    if (!conta) return esperar(HORAS_DE_ESPERA_SEM_FUNCAO, 'sem_instagram');
    // A sugestão vira campanha na conta de anúncios da Meta: sem uma só (e a Página), nenhuma sugestão nova abre.
    const { anuncios, paginas } = await contasDaMarca(tx, tenantId, brandId);
    if (bloqueioDasContas(anuncios, paginas)) return esperar(HORAS_DE_ESPERA_SEM_FUNCAO, 'sem_conta_de_anuncios');

    const fuso = await fusoDaMarca(brandId);
    // O ranking do cardápio (PC4), lido como o plano lê: os números somados da loja, com o Regem conectado.
    const produtos = await this.conteudo.produtos({ tenantId, userId: null, permissions: new Set(['vendas.ver']) }, brandId, undefined, agora);
    // Os posts do destaque que esperam a escolha de segunda não viram "Impulsionar o que foi bem" (PC9, parte 3; D-PC-59).
    const lido = await lerRegua(tenantId, brandId, conta, agora, await postsQueEsperamODestaque(brandId, produtos.ranking));
    const entraram = await gravarCandidatos({ tenantId, brandId, agora, fuso }, lido, produtos.ranking);
    const abriram = await encherVagas(brandId, fuso, agora);
    await tx.execute(sql`
      update liame.content_campaign_suggestion_turn
         set next_at = ${agora.toISOString()}::timestamptz + make_interval(hours => ${HORAS_ENTRE_AS_VOLTAS}), attempts = 0, last_error = null,
             checked_at = ${agora.toISOString()}::timestamptz, updated_at = ${agora.toISOString()}::timestamptz
       where brand_id = ${brandId}`);
    return vez('feito', { entraram, abriram: abriram.length });
  }

  /** A falha fora do previsto: conta a tentativa e espera 15 minutos, 1 hora e, depois, 3 horas de cada vez. */
  private async falhou(brandId: string, agora: Date): Promise<void> {
    const tx = currentTx();
    const atual = (await tx.execute<{ attempts: number }>(sql`select attempts from liame.content_campaign_suggestion_turn where brand_id = ${brandId} for update`)).rows[0];
    if (!atual) return;
    const tentativa = Math.min(1000, Number(atual.attempts) + 1);
    const espera = ESPERAS_DA_FALHA_MIN[Math.min(tentativa, ESPERAS_DA_FALHA_MIN.length) - 1]!;
    await tx.execute(sql`
      update liame.content_campaign_suggestion_turn
         set attempts = ${tentativa}, last_error = 'erro', next_at = ${agora.toISOString()}::timestamptz + make_interval(mins => ${espera}),
             updated_at = ${agora.toISOString()}::timestamptz
       where brand_id = ${brandId}`);
  }
}
