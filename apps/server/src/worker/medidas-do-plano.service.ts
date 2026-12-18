import { type Database, withSystem } from '@liame/database';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { naTransacaoDaEmpresa } from '../ai/na-empresa.js';
import { contaConectada } from '../connections/conectada.js';
import { PROVEDOR_INSTAGRAM } from '../connectors/meta/publicacao.js';
import { FLAG_DO_PLANO_DE_CONTEUDO } from '../conteudo/conteudo.service.js';
import {
  type Base,
  baseDaHistoria,
  baseDoRaioX,
  baseVemDoRaioX,
  contaDaMedida,
  contagem,
  DIAS_DA_HISTORIA,
  HORAS_DA_JANELA,
  HORAS_DE_ESPERA_DESLIGADA,
  type Janela,
  MEDIDAS_DA_HISTORIA,
  MINUTOS_DE_ESPERA_DA_MEDIDA,
  NUMEROS_VAZIOS,
  type NumerosDaMedida,
  pedeANumerosDaMeta,
  voltaDaMedida,
} from '../conteudo/medida.js';
import { diaNoFuso } from '../conteudo/pecas.js';
import { type PublicacaoDoRaioX, raioX } from '../conteudo/raio-x.js';
import { currentTx } from '../context/request-context.js';
import { DATABASE } from '../database/database.module.js';
import { FlagService } from '../flags/flag.service.js';
import { horaDosNumerosOuDaConferencia, poucasPessoasNaUltimaConferencia } from '../posts/numeros-do-post.js';
import { pedidosDosPosts } from '../results/post-do-pedido.js';
import { naOrdemDaFila, vezNaFila } from './ordem-da-fila.js';
import { type JobScope, tenantFilter } from './outbox-publisher.js';

// A medida de cada item publicado do plano de conteúdo (PC8, parte 1; `plano-conteudo.md` §7.5; D-PC-27; migration
// 0177). Fica na pasta do worker porque reserva a fila em escopo de sistema (regra `liame-escopo-sistema`); as contas são
// puras (`conteudo/medida.ts`). Duas partes:
//   - abrir as medidas: o item cuja peça saiu no Instagram ganha a vez de cada janela (48 horas e 7 dias; o Story, antes
//     de 24 horas), uma por item e janela (o índice único), enquanto o prazo da janela não passou;
//   - a vez de cada medida, na marca da janela: os números são os da rotina dos números dos posts
//     (`social_post_channel.metrics`, lidos de 24 em 24 horas). Se a última leitura é de antes da marca, a medida pede a
//     leitura na hora (`metrics_next_at` = agora) e volta em 20 minutos; o Story assim é lido antes de sumir. Se a leitura
//     ainda não veio (a Meta fora do ar, o limite), a medida espaça os pedidos (20 minutos, 1 hora, 3 horas) e pede uma
//     última vez a 20 minutos do prazo (`voltaDaMedida`; PC8, arremate). O número vale
//     só se foi lido depois da marca (`lidos_em`): a leitura que volta vazia guarda o número de antes, e a medida não o
//     toma; espera a próxima leitura da rotina, sem pedir outra, e no prazo fica "sem número" (ERR-256). O Story visto por
//     poucas pessoas (a Meta não mostra o número) fica "sem número" com o motivo próprio, `poucas_pessoas`, e não por
//     permissão (ERR-260). Os pedidos
//     pelo link do post são os confirmados até a marca. A base é a do raio-x (a mediana do alcance e a média por mil
//     alcançados do formato, sem o próprio post) ou, no Story e nos pedidos, a das medidas anteriores da marca. Sem o
//     número até o prazo da janela, a medida fica "sem número", com o motivo; nunca se inventa número.
// Nada é publicado nem gasto; a Meta não é chamada daqui (quem lê os números é a rotina dos posts).

/** A medida reservada volta para a fila depois disto se o worker cair no meio. */
const RESERVA = '15 minutes';
/** Quantas publicações do Instagram o raio-x da base lê (as mais novas, como a página do raio-x). */
const PUBLICACOES_DA_BASE = 400;
/** A medida que espera a próxima leitura da rotina volta tantos minutos depois dela (a fila dos números roda a cada minuto). */
const MINUTOS_DEPOIS_DA_LEITURA = 5;

export type VezDaMedida = { id: string; tenantId: string; situacao: 'feito' | 'esperando' | 'desligado' | 'ocupada' | 'falhou'; resultado?: string };

type MedidaLida = {
  id: string;
  item_id: string;
  plan_id: string;
  brand_id: string;
  span: Janela;
  format: string;
  metric: string;
  status: string;
  due_at: Date | string;
  deadline_at: Date | string;
  post_id: string | null;
  canal: string | null;
  canal_status: string | null;
  external_id: string | null;
  metrics: Record<string, unknown> | null;
  metrics_status: string | null;
  metrics_read_at: Date | string | null;
  metrics_next_at: Date | string | null;
  fuso: string;
};

@Injectable()
export class MedidasDoPlanoService {
  private readonly logger = new Logger('medidas-do-plano');

  constructor(
    @Inject(DATABASE) private readonly database: Database | null,
    private readonly flags: FlagService,
  ) {}

  /**
   * Abre a vez das medidas dos itens publicados: cada item do plano cuja peça saiu no Instagram ganha uma linha por
   * janela do formato, com a marca e o prazo pela hora em que saiu. Só enquanto o prazo da janela não passou (o post
   * antigo, de antes desta rotina, não ganha uma medida de 7 dias com o número de outro dia). Uma vez só (o índice único).
   */
  async abrir(limite = 200, agora = new Date(), scope: JobScope = {}): Promise<number> {
    if (!this.database) return 0;
    const ref = sql`${agora.toISOString()}::timestamptz`;
    const janelas = sql`(values ('24h', ${HORAS_DA_JANELA['24h'].vence}, ${HORAS_DA_JANELA['24h'].ate}),
                                ('48h', ${HORAS_DA_JANELA['48h'].vence}, ${HORAS_DA_JANELA['48h'].ate}),
                                ('7d', ${HORAS_DA_JANELA['7d'].vence}, ${HORAS_DA_JANELA['7d'].ate})) j(span, vence, ate)`;
    return withSystem(this.database.db, async (tx) => {
      const r = await tx.execute<{ id: string }>(sql`
        insert into liame.content_plan_measure (id, tenant_id, plan_id, item_id, post_id, span, format, metric, due_at, deadline_at, status, next_at, created_at, updated_at)
        select gen_random_uuid(), i.tenant_id, i.plan_id, i.id, i.post_id, j.span, i.format, i.metric,
               ch.published_at + make_interval(hours => j.vence::int), ch.published_at + make_interval(hours => j.ate::int), 'esperando',
               ch.published_at + make_interval(hours => j.vence::int), ${ref}, ${ref}
          from liame.content_plan_item i
          join liame.social_post_channel ch on ch.post_id = i.post_id and ch.tenant_id = i.tenant_id and ch.channel = 'instagram' and ch.published_at is not null
          cross join ${janelas}
         where i.post_id is not null
           and (i.format = 'story') = (j.span = '24h')
           and ch.published_at + make_interval(hours => j.ate::int) > ${ref}
           and not exists (select 1 from liame.content_plan_measure m where m.item_id = i.id and m.span = j.span)
           ${tenantFilter(scope, sql`i.tenant_id`)}
         order by ch.published_at, i.id
         limit ${limite}
        on conflict (item_id, span) do nothing
        returning id`);
      return r.rows.length;
    });
  }

  /** Um lote: reserva as medidas devidas (a mais atrasada primeiro, de qualquer empresa) e mede cada uma, na ordem da fila. */
  async executarLote(limite = 10, scope: JobScope = {}, agora = new Date()): Promise<VezDaMedida[]> {
    if (!this.database) return [];
    const database = this.database;
    const ref = sql`${agora.toISOString()}::timestamptz`;
    const reservadas = await withSystem(database.db, async (tx) =>
      (
        await tx.execute<{ id: string; tenant_id: string; vez: string }>(sql`
          with devidas as materialized (
            select m.id, ${vezNaFila(sql`m.next_at`)} as vez
              from liame.content_plan_measure m
             where m.status = 'esperando' and m.next_at <= ${ref} ${tenantFilter(scope, sql`m.tenant_id`)}
             order by m.next_at, m.id
             limit ${limite}
             for update of m skip locked
          )
          update liame.content_plan_measure m
             set next_at = ${ref} + ${RESERVA}::interval, attempts = least(m.attempts + 1, 1000), updated_at = ${ref}
            from devidas d
           where m.id = d.id
          returning m.id, m.tenant_id, d.vez`)
      ).rows,
    );
    const vezes: VezDaMedida[] = [];
    for (const l of naOrdemDaFila(reservadas)) {
      try {
        vezes.push(await naTransacaoDaEmpresa(database, { tenantId: l.tenant_id, userId: null }, () => this.medir(l.tenant_id, l.id, agora)));
      } catch (err) {
        // Falha fora do previsto (banco): a reserva vence e a medida volta para a fila (LIC-001).
        this.logger.error(`medida ${l.id}: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
        vezes.push({ id: l.id, tenantId: l.tenant_id, situacao: 'falhou' });
      }
    }
    return vezes;
  }

  /** Mede um item numa janela, na transação da empresa. */
  private async medir(tenantId: string, id: string, agora: Date): Promise<VezDaMedida> {
    const tx = currentTx();
    const m = (
      await tx.execute<MedidaLida>(sql`
        select m.id, m.item_id, m.plan_id, p.brand_id, m.span, m.format, m.metric, m.status, m.due_at, m.deadline_at, coalesce(m.post_id, i.post_id) as post_id,
               ch.id as canal, ch.status as canal_status, ch.external_id, ch.metrics, ch.metrics_status, ch.metrics_read_at, ch.metrics_next_at,
               coalesce((select u.timezone from liame.unit u where u.id = p.unit_id),
                        (select u.timezone from liame.unit u where u.brand_id = p.brand_id order by u.created_at, u.id limit 1),
                        'America/Sao_Paulo') as fuso
          from liame.content_plan_measure m
          join liame.content_plan p on p.id = m.plan_id
          join liame.content_plan_item i on i.id = m.item_id
          left join liame.social_post_channel ch on ch.post_id = coalesce(m.post_id, i.post_id) and ch.channel = 'instagram'
         where m.id = ${id} and m.tenant_id = ${tenantId}
           for update of m`)
    ).rows[0];
    if (!m || m.status !== 'esperando') return { id, tenantId, situacao: 'ocupada' };
    const vez = (situacao: VezDaMedida['situacao'], resultado?: string): VezDaMedida => ({ id, tenantId, situacao, ...(resultado ? { resultado } : {}) });

    if (!(await this.flags.isEnabled(FLAG_DO_PLANO_DE_CONTEUDO, this.flags.context({ tenantId, brandId: m.brand_id })))) {
      // A função desligada: a medida espera, sem medir (V106: a volta fica marcada).
      await this.esperar(id, new Date(agora.getTime() + HORAS_DE_ESPERA_DESLIGADA * 3_600_000), agora);
      return vez('desligado');
    }
    // O post que saiu das redes (ou o item sem o post) não tem mais número para ler.
    if (!m.post_id || !m.canal || m.canal_status !== 'publicado') return this.gravarSemNumero(id, 'post_apagado', agora, vez);
    if (m.metric === 'seguidores') return this.gravarSemNumero(id, 'metrica_nao_lida', agora, vez);

    const vence = new Date(m.due_at);
    const prazo = new Date(m.deadline_at);
    // A conferência (a rotina dos números leu a Meta, com ou sem número) e a hora dos próprios números são coisas
    // diferentes (ERR-256): a leitura que volta vazia não apaga o número de antes e só anda a hora da conferência. O número
    // vale só se FOI LIDO depois da marca (`lidos_em`); sem esse campo (o canal lido antes dele existir), vale a hora da
    // conferência, como antes, se há número guardado.
    const conferidoDepois = m.metrics_read_at !== null && new Date(m.metrics_read_at).getTime() >= vence.getTime();
    const lidosEm = horaDosNumerosOuDaConferencia(m.metrics, m.metrics_read_at);
    const numerosDepois = conferidoDepois && lidosEm !== null && lidosEm.getTime() >= vence.getTime();
    const semAcesso = m.metrics_status === 'sem_permissao' || m.metrics_status === 'sem_conta';
    // A última conferência foi a do Story visto por poucas pessoas (a marca da rotina dos números; PC8, arremate).
    const poucasPessoas = poucasPessoasNaUltimaConferencia(m.metrics, m.metrics_read_at);
    if (pedeANumerosDaMeta(m.metric)) {
      if (conferidoDepois && semAcesso) return this.gravarSemNumero(id, m.metrics_status!, agora, vez);
      if (!numerosDepois) {
        if (agora.getTime() < prazo.getTime()) {
          if (!conferidoDepois) {
            // A última conferência é de antes da marca: pede a leitura agora à rotina dos números e volta em 20 minutos.
            // Se a leitura não veio (a Meta fora do ar), a volta seguinte é em 1 hora e, depois, em 3 horas, com o último
            // pedido a 20 minutos do prazo (PC8, arremate). O post que já saiu da fila (os 30 dias passaram) fica fora; o
            // Story nunca está na fila (a publicação o grava sem leitura, e o leitor não o marca de novo): o pedido dele é
            // este, antes de ele sumir (ERR-321).
            await tx.execute(sql`
              update liame.social_post_channel set metrics_next_at = ${agora.toISOString()}::timestamptz
               where id = ${m.canal}
                 and (metrics_next_at > ${agora.toISOString()}::timestamptz
                      or (metrics_next_at is null
                          and exists (select 1 from liame.social_post p
                                       where p.id = social_post_channel.post_id and p.tenant_id = social_post_channel.tenant_id and p.format = 'story')))`);
            await this.esperar(id, voltaDaMedida(vence, prazo, agora), agora);
            return vez('esperando');
          }
          // A Meta já foi lida depois da marca e não deu número: a medida não pede outra leitura (nada de ler a Meta em
          // laço) e espera a próxima da rotina, de 24 em 24 horas, até o prazo.
          const proxima = m.metrics_next_at ? new Date(m.metrics_next_at).getTime() + MINUTOS_DEPOIS_DA_LEITURA * 60_000 : prazo.getTime();
          await this.esperar(id, new Date(Math.min(prazo.getTime(), Math.max(agora.getTime() + MINUTOS_DE_ESPERA_DA_MEDIDA * 60_000, proxima))), agora);
          return vez('esperando');
        }
        const motivo = semAcesso
          ? m.metrics_status!
          : poucasPessoas
            ? 'poucas_pessoas'
            : conferidoDepois || m.metrics_status === 'sem_dados'
              ? 'sem_dados'
              : 'sem_leitura';
        return this.gravarSemNumero(id, motivo, agora, vez);
      }
    }

    // Os números: os da Meta só da leitura com número depois da marca; os pedidos pelo link, os confirmados até a marca.
    const meta = numerosDepois && m.metrics ? m.metrics : null;
    const numeros: NumerosDaMedida = {
      ...NUMEROS_VAZIOS,
      reach: contagem(meta?.reach),
      views: contagem(meta?.views),
      likes: contagem(meta?.likes),
      // O Story não tem comentários: a conversa dele são as respostas (PC19; D-PC-95), lidas à parte pelo leitor.
      comments: contagem(m.format === 'story' ? meta?.replies : meta?.comments),
      shares: contagem(meta?.shares),
      saves: contagem(meta?.saves),
      orders: await this.pedidosAteAMarca(tenantId, m.post_id, vence),
    };
    const base = await this.base(m, numeros, agora);
    const conta = contaDaMedida(m.metric, numeros, base);
    const lidoEm = meta && lidosEm ? lidosEm : agora;
    const comNumeros = Object.values(numeros).some((v) => v !== null);
    await tx.execute(sql`
      update liame.content_plan_measure
         set status = 'feito', next_at = null, result = ${conta.resultado}, reason = ${conta.motivo}, value = ${conta.valor}, baseline = ${conta.base},
             baseline_posts = ${conta.publicacoes}, diff_pct = ${conta.diferenca}, numbers = ${comNumeros ? JSON.stringify(numeros) : null}::jsonb,
             read_at = ${comNumeros ? lidoEm.toISOString() : null}::timestamptz, measured_at = ${agora.toISOString()}::timestamptz, updated_at = ${agora.toISOString()}::timestamptz
       where id = ${id} and status = 'esperando'`);
    return vez('feito', conta.resultado);
  }

  /** Os pedidos pelo link do post confirmados até a marca; nulo quando o post não tem link rastreado. */
  private async pedidosAteAMarca(tenantId: string, postId: string, ate: Date): Promise<number | null> {
    const tx = currentTx();
    const temLink = (await tx.execute<{ tem: boolean }>(sql`select exists (select 1 from liame.tracking_link where post_id = ${postId} and kind = 'post') as tem`)).rows[0]?.tem;
    if (!temLink) return null;
    return (await pedidosDosPosts(tx, tenantId, [postId], ate)).get(postId)?.orders ?? 0;
  }

  /**
   * A base da conta no mesmo formato: o raio-x das publicações do Instagram da marca, sem o próprio post (os três
   * formatos do feed, com o alcance e as taxas por mil), ou as medidas anteriores da marca na mesma janela (o Story e os
   * pedidos pelo link).
   */
  private async base(m: MedidaLida, numeros: NumerosDaMedida, agora: Date): Promise<Base> {
    const tx = currentTx();
    if (baseVemDoRaioX(m.format, m.metric)) {
      if (numeros.reach === null) return { motivo: 'sem_raio_x', publicacoes: null };
      const contas = (await tx.execute<{ id: string }>(sql`
        select a.id from liame.connected_account a where a.brand_id = ${m.brand_id} and a.provider = ${PROVEDOR_INSTAGRAM} and ${contaConectada('a')} limit 2`)).rows;
      if (contas.length !== 1) return { motivo: 'sem_raio_x', publicacoes: null };
      const publicacoes = (
        await tx.execute<PublicacaoDoRaioX & { published_at: string | Date; metrics_read_at: string | Date | null }>(sql`
          select media_id as id, kind, caption, permalink, published_at, reach, views, likes, comments, saved, shares, metrics_read_at
            from liame.instagram_media
           where connected_account_id = ${contas[0]!.id} ${m.external_id ? sql`and media_id <> ${m.external_id}` : sql``}
           order by published_at desc
           limit ${PUBLICACOES_DA_BASE}`)
      ).rows.map((p) => ({
        ...p,
        published_at: new Date(p.published_at).toISOString(),
        metrics_read_at: p.metrics_read_at ? new Date(p.metrics_read_at).toISOString() : null,
        reach: p.reach === null ? null : Number(p.reach),
        views: p.views === null ? null : Number(p.views),
        likes: p.likes === null ? null : Number(p.likes),
        comments: p.comments === null ? null : Number(p.comments),
        saved: p.saved === null ? null : Number(p.saved),
        shares: p.shares === null ? null : Number(p.shares),
      }));
      const comNumeros = publicacoes.filter((p) => p.kind === m.format && p.metrics_read_at !== null && p.reach !== null).length;
      return baseDoRaioX(publicacoes.length ? raioX(publicacoes, m.fuso, diaNoFuso(agora, m.fuso), agora) : null, m.format, m.metric, comNumeros);
    }
    const anteriores = (
      await tx.execute<{ numbers: Record<string, unknown> }>(sql`
        select x.numbers from liame.content_plan_measure x
          join liame.content_plan p on p.id = x.plan_id
         where p.brand_id = ${m.brand_id} and x.span = ${m.span} and x.format = ${m.format} and x.status = 'feito' and x.numbers is not null
           and x.item_id <> ${m.item_id}
           and x.measured_at <= ${agora.toISOString()}::timestamptz
           and x.measured_at > ${agora.toISOString()}::timestamptz - make_interval(days => ${DIAS_DA_HISTORIA})
         order by x.measured_at desc
         limit ${MEDIDAS_DA_HISTORIA}`)
    ).rows.map(
      (r): NumerosDaMedida => ({
        reach: contagem(r.numbers.reach),
        views: contagem(r.numbers.views),
        likes: contagem(r.numbers.likes),
        comments: contagem(r.numbers.comments),
        shares: contagem(r.numbers.shares),
        saves: contagem(r.numbers.saves),
        orders: contagem(r.numbers.orders),
      }),
    );
    return baseDaHistoria(anteriores, m.metric);
  }

  private async esperar(id: string, ate: Date, agora: Date): Promise<void> {
    await currentTx().execute(sql`
      update liame.content_plan_measure set next_at = ${ate.toISOString()}::timestamptz, updated_at = ${agora.toISOString()}::timestamptz where id = ${id} and status = 'esperando'`);
  }

  private async gravarSemNumero(id: string, motivo: string, agora: Date, vez: (s: VezDaMedida['situacao'], r?: string) => VezDaMedida): Promise<VezDaMedida> {
    await currentTx().execute(sql`
      update liame.content_plan_measure
         set status = 'feito', next_at = null, result = 'sem_numero', reason = ${motivo}, value = null, baseline = null, baseline_posts = null, diff_pct = null,
             measured_at = ${agora.toISOString()}::timestamptz, updated_at = ${agora.toISOString()}::timestamptz
       where id = ${id} and status = 'esperando'`);
    return vez('feito', 'sem_numero');
  }
}
