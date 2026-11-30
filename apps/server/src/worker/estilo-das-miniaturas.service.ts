import { type Database, withSystem } from '@liame/database';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { AiError, AiGateway } from '../ai/gateway.js';
import { problemaDasImagens } from '../ai/imagens.js';
import { naTransacaoDaEmpresa } from '../ai/na-empresa.js';
import { registrarRecusa } from '../ai/recusas.js';
import { funcionarioAtivo } from '../ai/registro/ativacao.js';
import {
  comRotulos,
  contextoDoEstilo,
  type DescricaoDoEstilo,
  estiloDaResposta,
  LADO_DA_MINIATURA,
  mensagemDoEstilo,
  MINIATURAS_MINIMAS,
  type MiniaturaDoEstilo,
  type PedidoDoEstilo,
  PROMPT_SOCIAL_ESTILO,
  RespostaDoEstilo,
  TAREFA_ESTILO_DAS_MINIATURAS,
  WORKFLOW_DO_ESTILO,
} from '../ai/social/estilo.js';
import { SOCIAL } from '../ai/social/prompt.js';
import { contaConectada } from '../connections/conectada.js';
import { PROVEDOR_INSTAGRAM } from '../connectors/meta/publicacao.js';
import { FLAG_DO_PLANO_DE_CONTEUDO } from '../conteudo/conteudo.service.js';
import { escolherMiniaturas, miniaturaDoPost, type PublicacaoDoEstilo, proximaReleitura } from '../conteudo/estilo-das-miniaturas.js';
import { type Baixar, baixadorDaMeta, PIXELS_DA_MINIATURA } from '../conteudo/leitura-da-imagem.js';
import type { PublicacaoDoRaioX } from '../conteudo/raio-x.js';
import { type ImagemDaPublicacao, modelosRepetidos, situacaoDasImagens } from '../conteudo/raio-x-imagens.js';
import { currentTx } from '../context/request-context.js';
import { marcaDoCriativo } from '../criativo/base.js';
import { DATABASE } from '../database/database.module.js';
import { FlagService } from '../flags/flag.service.js';
import { carregarSharp } from '../fotos/processar.js';
import { enderecoDaMeta } from '../media/miniaturas.js';
import { naOrdemDaFila, vezNaFila } from './ordem-da-fila.js';
import { type JobScope, tenantFilter } from './outbox-publisher.js';

// A leitura do estilo das miniaturas pelo Social media (plano de conteúdo, PC2, parte 4; §5.3; D-PC-7 e D-PC-33;
// migration 0180). Fica na pasta do worker porque reserva a fila em escopo de sistema (regra `liame-escopo-sistema`); as
// regras são puras (`conteudo/estilo-das-miniaturas.ts` e `ai/social/estilo.ts`). A fila é a própria linha da marca em
// `instagram_style_description` (ligada, `next_at` vencido, SKIP LOCKED na linha que a reserva altera, V35). A vez:
//   1. na transação da empresa, o que não custa nada: a função `plano_conteudo`, a IA da empresa, o Social media na marca,
//      a rota de modelo da tarefa (sem ela, `nao_liberada`, sem baixar nada e sem custo), a conta do Instagram, a leitura
//      das imagens pronta (a PC2, parte 1) e a escolha das miniaturas pelo código (com pelo menos 6);
//   2. sem transação aberta, o download de cada miniatura só do endereço da Meta (o mesmo caminho seguro da parte 1:
//      `safeGet`, o tamanho e o tipo conferidos), reduzida a 512 px no lado maior, em JPEG sem os metadados; a que não
//      baixa fica de fora; a imagem só existe na memória desta vez;
//   3. o modelo pelo gateway (a tarefa `estilo_das_miniaturas`, o teto do dia, o limite da pessoa que pediu), a resposta
//      pela conferência (`estiloDaResposta`) e a gravação numa transação curta, só se a reserva ainda é desta vez.
// Cada leitura que chega ao modelo anota o custo (D-PC-33). A que passa vira a descrição, e a próxima leitura sai em 30
// dias; a recusada conta em Sua equipe, sem o texto, e tenta de novo uma vez (em 1 hora); a segunda recusa espera a
// releitura dos 30 dias ou o "Ler de novo". Nada é publicado; nenhuma imagem é guardada.

/** A reserva volta para a fila depois disto se o worker cair no meio. */
const RESERVA = '30 minutes';
/** Quando o Liame olha de novo, por motivo (em horas). Esperar não custa nada: nada é baixado nem chamado. */
const ESPERA_H: Record<string, number> = {
  funcao_desligada: 6,
  ia_desligada: 6,
  funcionario_desligado: 6,
  sem_rota: 6,
  travada: 6,
  teto: 6,
  limite_usuario: 1,
  sem_conta: 24,
  imagens_lendo: 1,
  poucas_miniaturas: 24,
  sem_miniaturas: 6,
};
/** As esperas depois de o gateway não responder (em horas); na quarta, a leitura falha e espera a dos 30 dias. */
export const ESPERAS_DA_FALHA_H = [1, 3, 6] as const;
/** A recusa da conferência tenta de novo uma vez, em 1 hora; a segunda espera a releitura (cada uma custa). */
export const TENTATIVAS_DA_RECUSA = 2;
/** Quantas publicações a escolha lê (as que a leitura do Instagram guarda: até 300 com a função). */
const PUBLICACOES_LIDAS = 400;

export type VezDoEstilo = { brandId: string; tenantId: string; situacao: 'pronta' | 'nao_liberada' | 'esperando' | 'falhou' | 'na_fila' | 'ocupada' | 'erro'; motivo?: string };

/** O que a rotina usa de fora (os testes trocam o download e a redução). */
export type DependenciasDoEstilo = {
  baixar: Baixar;
  /** A miniatura baixada, reduzida a 512 px no lado maior, em JPEG, sem os metadados. */
  reduzir: (bytes: Buffer) => Promise<Uint8Array>;
};

/** A redução de produção: o sharp com o teto de pixels, a orientação aplicada e sem os metadados (o padrão do sharp). */
export async function reduzirMiniatura(bytes: Buffer): Promise<Uint8Array> {
  const sharp = await carregarSharp();
  return sharp(bytes, { failOn: 'error', limitInputPixels: PIXELS_DA_MINIATURA })
    .rotate()
    .resize({ width: LADO_DA_MINIATURA, height: LADO_DA_MINIATURA, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 80 })
    .toBuffer();
}

type Reservada = { brand_id: string; tenant_id: string; requested_by: string | null; attempts: number; reserved_at: string; vez: string };

/** O que a preparação (na transação da empresa) decidiu: esperar, ou ler com o pedido montado. */
type Preparada =
  | { situacao: 'esperar'; status: 'nao_liberada' | 'esperando'; motivo: string }
  | { situacao: 'ler'; pedido: PedidoDoEstilo; urls: Map<string, string>; motivos: Map<string, string> };

type Fim =
  | { status: 'pronta'; descricao: DescricaoDoEstilo; miniaturas: ReadonlyArray<{ id: string; reason: string }>; custo: number; usageId: string }
  | { status: 'nao_liberada' | 'esperando' | 'falhou' | 'na_fila'; motivo: string; ate: Date; custo?: { micros: number; usageId: string } };

const mensagem = (err: unknown) => (err instanceof Error ? err.message : String(err));

@Injectable()
export class EstiloDasMiniaturasRotina {
  private readonly logger = new Logger('estilo-das-miniaturas');
  dependencias: DependenciasDoEstilo = { baixar: baixadorDaMeta(), reduzir: reduzirMiniatura };

  constructor(
    @Inject(DATABASE) private readonly database: Database | null,
    private readonly flags: FlagService,
    private readonly gateway: AiGateway,
  ) {}

  /** Um lote: reserva as marcas devidas (a mais atrasada primeiro, de qualquer empresa) e lê uma por uma, na ordem da fila. */
  async executarLote(limite = 2, scope: JobScope = {}, agora = new Date()): Promise<VezDoEstilo[]> {
    if (!this.database) return [];
    const database = this.database;
    const ref = sql`${agora.toISOString()}::timestamptz`;
    const reservadas = await withSystem(database.db, async (tx) =>
      (
        await tx.execute<Reservada>(sql`
          with devidas as materialized (
            select d.brand_id, ${vezNaFila(sql`d.next_at`)} as vez
              from liame.instagram_style_description d
             where d.enabled and d.next_at <= ${ref} ${tenantFilter(scope, sql`d.tenant_id`)}
             order by d.next_at, d.brand_id
             limit ${limite}
             for update of d skip locked
          )
          update liame.instagram_style_description d
             set status = 'lendo', reserved_at = ${ref}, next_at = ${ref} + ${RESERVA}::interval, attempts = least(d.attempts + 1, 1000), updated_at = ${ref}
            from devidas x
           where d.brand_id = x.brand_id
          returning d.brand_id, d.tenant_id, d.requested_by, d.attempts, ${vezNaFila(sql`d.reserved_at`)} as reserved_at, x.vez`)
      ).rows,
    );
    const vezes: VezDoEstilo[] = [];
    for (const r of naOrdemDaFila(reservadas.map((x) => ({ ...x, id: x.brand_id })))) {
      try {
        vezes.push(await this.ler(database, r, agora));
      } catch (err) {
        // Falha fora do previsto (banco): a reserva vence e a marca volta para a fila (LIC-001).
        this.logger.error(`estilo da marca ${r.brand_id}: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
        vezes.push({ brandId: r.brand_id, tenantId: r.tenant_id, situacao: 'erro' });
      }
    }
    return vezes;
  }

  /** A vez de uma marca: prepara na transação da empresa, baixa e chama o modelo sem transação aberta, e grava numa curta. */
  private async ler(database: Database, r: Reservada, agora: Date): Promise<VezDoEstilo> {
    const quem = { tenantId: r.tenant_id, userId: r.requested_by };
    const vez = (situacao: VezDoEstilo['situacao'], motivo?: string): VezDoEstilo => ({ brandId: r.brand_id, tenantId: r.tenant_id, situacao, ...(motivo ? { motivo } : {}) });
    const terminar = async (fim: Fim): Promise<VezDoEstilo> => {
      const gravou = await naTransacaoDaEmpresa(database, quem, () => this.gravar(r, fim, agora));
      return gravou ? vez(fim.status, fim.status === 'pronta' ? undefined : fim.motivo) : vez('ocupada');
    };
    const esperar = (status: 'nao_liberada' | 'esperando', motivo: string) =>
      terminar({ status, motivo, ate: new Date(agora.getTime() + (ESPERA_H[motivo] ?? 6) * 3_600_000) });

    const preparada = await naTransacaoDaEmpresa(database, quem, () => this.preparar(r, agora));
    if (preparada.situacao === 'esperar') return esperar(preparada.status, preparada.motivo);

    // O download e a redução, sem transação aberta; a miniatura que não vem fica de fora (com o motivo no log).
    const lidas: MiniaturaDoEstilo[] = [];
    for (const m of preparada.pedido.miniaturas) {
      const url = preparada.urls.get(m.id);
      if (!url || !enderecoDaMeta(url)) continue;
      try {
        const jpeg = await this.dependencias.reduzir(await this.dependencias.baixar(url));
        const problema = problemaDasImagens(TAREFA_ESTILO_DAS_MINIATURAS, [{ jpeg }]);
        if (problema) {
          this.logger.warn(`estilo da marca ${r.brand_id}: a miniatura ${m.id} ficou de fora (${problema})`);
          continue;
        }
        lidas.push({ ...m, jpeg });
      } catch (err) {
        this.logger.warn(`estilo da marca ${r.brand_id}: a miniatura ${m.id} não veio (${mensagem(err)})`);
      }
    }
    if (lidas.length < MINIATURAS_MINIMAS) return esperar('esperando', 'sem_miniaturas');
    const pedido: PedidoDoEstilo = { ...preparada.pedido, miniaturas: comRotulos(lidas) };

    let resposta: Awaited<ReturnType<AiGateway['structured']>>;
    try {
      resposta = await this.gateway.structured({
        tenantId: r.tenant_id,
        brandId: r.brand_id,
        // Quem pediu a leitura (ao ligar ou no "Ler de novo"): o limite da pessoa vale; na releitura dos 30 dias, ninguém.
        userId: r.requested_by,
        workflow: WORKFLOW_DO_ESTILO,
        task: TAREFA_ESTILO_DAS_MINIATURAS,
        promptVersion: `${PROMPT_SOCIAL_ESTILO.key}@${PROMPT_SOCIAL_ESTILO.version}`,
        instructions: PROMPT_SOCIAL_ESTILO.content,
        context: contextoDoEstilo(pedido),
        messages: [{ role: 'user', content: mensagemDoEstilo(pedido) }],
        schema: RespostaDoEstilo,
      });
    } catch (err) {
      if (!(err instanceof AiError)) throw err;
      // Sem a rota, a leitura ainda não foi liberada: nada foi chamado nem cobrado.
      if (err.code === 'sem-rota') return esperar('nao_liberada', 'sem_rota');
      if (err.code === 'desligada') return esperar('esperando', 'ia_desligada');
      if (err.code === 'travada' || err.code === 'teto') return esperar('esperando', err.code);
      if (err.code === 'limite-usuario') return esperar('esperando', 'limite_usuario');
      if (err.code === 'entrada-grande') return terminar({ status: 'falhou', motivo: 'entrada_grande', ate: proximaReleitura(agora) });
      // O modelo não respondeu (`indisponivel`): de novo em 1, 3 e 6 horas; depois, a releitura dos 30 dias.
      const espera = ESPERAS_DA_FALHA_H[r.attempts - 1];
      return espera === undefined
        ? terminar({ status: 'falhou', motivo: 'indisponivel', ate: proximaReleitura(agora) })
        : terminar({ status: 'na_fila', motivo: 'indisponivel', ate: new Date(agora.getTime() + espera * 3_600_000) });
    }

    const custo = { micros: resposta.costUsdMicros, usageId: resposta.usageId };
    const lida = RespostaDoEstilo.safeParse(resposta.object);
    const conferida = lida.success ? estiloDaResposta(lida.data, pedido) : ({ ok: false, motivo: 'formato', trecho: '' } as const);
    if (!conferida.ok) {
      // A descrição recusada conta em Sua equipe, sem o texto (o dado pessoal e o link são do Compliance).
      const doCompliance = conferida.motivo === 'dado_pessoal' || conferida.motivo === 'link';
      await registrarRecusa(database, {
        tenantId: r.tenant_id,
        brandId: r.brand_id,
        userId: null,
        usageId: resposta.usageId,
        member: SOCIAL.key,
        workflow: WORKFLOW_DO_ESTILO,
        kind: doCompliance ? 'compliance' : conferida.motivo,
        rules: doCompliance ? [conferida.motivo] : [],
      });
      this.logger.warn(`estilo da marca ${r.brand_id}: a descrição não passou na conferência (${conferida.motivo})`);
      return r.attempts < TENTATIVAS_DA_RECUSA
        ? terminar({ status: 'na_fila', motivo: conferida.motivo, ate: new Date(agora.getTime() + 3_600_000), custo })
        : terminar({ status: 'falhou', motivo: conferida.motivo, ate: proximaReleitura(agora), custo });
    }
    return terminar({
      status: 'pronta',
      descricao: conferida.descricao,
      miniaturas: pedido.miniaturas.map((m) => ({ id: m.id, reason: preparada.motivos.get(m.id) ?? m.motivo })),
      custo: custo.micros,
      usageId: custo.usageId,
    });
  }

  /** Tudo o que se decide sem custo, na transação da empresa: as chaves, a rota, a conta, as imagens e a escolha. */
  private async preparar(r: Reservada, agora: Date): Promise<Preparada> {
    const tx = currentTx();
    const esperar = (status: 'nao_liberada' | 'esperando', motivo: string): Preparada => ({ situacao: 'esperar', status, motivo });
    if (!(await this.flags.isEnabled(FLAG_DO_PLANO_DE_CONTEUDO, this.flags.context({ tenantId: r.tenant_id, brandId: r.brand_id })))) return esperar('esperando', 'funcao_desligada');
    if (!(await this.gateway.ligada({ tenantId: r.tenant_id, userId: r.requested_by, brandId: r.brand_id }))) return esperar('esperando', 'ia_desligada');
    if (!(await funcionarioAtivo(tx, { tenantId: r.tenant_id, brandId: r.brand_id, agentKey: SOCIAL.key, ativoPorPadrao: SOCIAL.ativoPorPadrao }))) {
      return esperar('esperando', 'funcionario_desligado');
    }
    // Sem a rota de modelo da tarefa, nada é baixado: a leitura ainda não foi liberada (as duas rodadas pagas e a rota).
    const rota = await tx.execute(sql`select 1 from liame.ai_model_route where task = ${TAREFA_ESTILO_DAS_MINIATURAS} and status = 'ativa'`);
    if (!rota.rows.length) return esperar('nao_liberada', 'sem_rota');

    const contas = (
      await tx.execute<{ id: string }>(sql`
        select a.id from liame.connected_account a
         where a.brand_id = ${r.brand_id} and a.provider = ${PROVEDOR_INSTAGRAM} and ${contaConectada('a')}
         order by a.connected_at, a.id`)
    ).rows;
    if (contas.length !== 1) return esperar('esperando', 'sem_conta');
    const linhas = (
      await tx.execute<
        PublicacaoDoRaioX & {
          published_at: string | Date;
          metrics_read_at: string | Date | null;
          thumbnail_url: string | null;
          status: string | null;
          reason: string | null;
          read_at: string | Date | null;
          took_ms: number | null;
          rss_mb: number | null;
          colors: Array<{ hex: string; weight: number }> | null;
          phash: string | null;
          layout: string | null;
          text_grid: string | null;
          text_pct: string | number | null;
          has_price: boolean | null;
        }
      >(sql`
        select m.media_id as id, m.kind, coalesce(m.caption, '') as caption, m.permalink, m.published_at, m.reach, m.views, m.likes, m.comments,
               m.saved, m.shares, m.metrics_read_at, m.thumbnail_url,
               i.status, i.reason, i.read_at, i.took_ms, i.rss_mb, i.colors, i.phash, i.layout, i.text_grid, i.text_pct, i.has_price
          from liame.instagram_media m
          left join liame.instagram_media_image i on i.connected_account_id = m.connected_account_id and i.media_id = m.media_id
         where m.connected_account_id = ${contas[0]!.id}
         order by m.published_at desc, m.media_id
         limit ${PUBLICACOES_LIDAS}`)
    ).rows;
    const leitura = situacaoDasImagens(
      linhas.length,
      linhas.flatMap((l) => (l.status === null ? [] : [{ status: l.status, reason: l.reason, read_at: l.read_at ? new Date(l.read_at).toISOString() : null, took_ms: l.took_ms, rss_mb: l.rss_mb }])),
    );
    // A leitura das imagens (a parte 1) ainda anda: espera; sem publicação ou com todas falhando, não há o que ler.
    if (leitura.situation !== 'pronta') return esperar('esperando', leitura.situation === 'na_fila' || leitura.situation === 'lendo' ? 'imagens_lendo' : 'poucas_miniaturas');

    const numero = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
    const publicacoes: PublicacaoDoEstilo[] = linhas.map((l) => ({
      id: l.id,
      kind: l.kind,
      caption: l.caption,
      permalink: l.permalink,
      published_at: new Date(l.published_at).toISOString(),
      reach: numero(l.reach),
      views: numero(l.views),
      likes: numero(l.likes),
      comments: numero(l.comments),
      saved: numero(l.saved),
      shares: numero(l.shares),
      metrics_read_at: l.metrics_read_at ? new Date(l.metrics_read_at).toISOString() : null,
      colors: l.status === 'lido' && l.colors ? l.colors : [],
      text_pct: Number(l.text_pct ?? 0),
      has_price: l.has_price === true,
      thumbnail_url: l.thumbnail_url,
    }));
    // Os modelos que se repetem, pela mesma conta do raio-x das imagens (o alcance da conta é a mediana dos que têm os números).
    const alcances = publicacoes.flatMap((p) => (p.metrics_read_at && p.reach !== null ? [p.reach] : [])).sort((a, b) => a - b);
    const meio = Math.floor(alcances.length / 2);
    const alcanceDaConta = alcances.length ? (alcances.length % 2 ? alcances[meio]! : (alcances[meio - 1]! + alcances[meio]!) / 2) : null;
    const imagens: ImagemDaPublicacao[] = linhas
      .filter((l) => l.status === 'lido' && l.colors && l.phash && l.layout && l.text_grid)
      .map((l) => ({
        id: l.id,
        permalink: l.permalink,
        published_at: new Date(l.published_at).toISOString(),
        reach: l.metrics_read_at !== null && l.reach !== null ? Number(l.reach) : null,
        colors: l.colors!,
        phash: l.phash!,
        layout: l.layout!,
        text_grid: l.text_grid!,
        text_pct: Number(l.text_pct ?? 0),
        has_price: l.has_price === true,
      }));
    const escolhidas = escolherMiniaturas(publicacoes, modelosRepetidos(imagens, alcanceDaConta), agora);
    if (escolhidas.length < MINIATURAS_MINIMAS) return esperar('esperando', 'poucas_miniaturas');

    const fuso =
      (await tx.execute<{ timezone: string | null }>(sql`select timezone from liame.unit where brand_id = ${r.brand_id} order by created_at, id limit 1`)).rows[0]?.timezone ??
      (await tx.execute<{ timezone: string | null }>(sql`select timezone from liame.organization where id = ${r.tenant_id}`)).rows[0]?.timezone ??
      'America/Sao_Paulo';
    const nome = (await tx.execute<{ name: string }>(sql`select name from liame.brand where id = ${r.brand_id}`)).rows[0]?.name ?? 'a marca';
    const marca = await marcaDoCriativo(r.brand_id, fuso, agora);
    const porId = new Map(publicacoes.map((p) => [p.id, p]));
    const miniaturas = escolhidas.map((e) => ({ ...miniaturaDoPost(porId.get(e.id)!, e, fuso), rotulo: '' }));
    return {
      situacao: 'ler',
      pedido: {
        marca: nome,
        dossie: marca?.dossie ?? `Marca "${nome}": Minha marca ainda não foi preenchida.`,
        fatos: marca?.fatos ?? '',
        postsLidos: imagens.length,
        alcanceDaConta,
        miniaturas,
      },
      urls: new Map(escolhidas.map((e) => [e.id, porId.get(e.id)!.thumbnail_url ?? ''])),
      motivos: new Map(escolhidas.map((e) => [e.id, e.motivo])),
    };
  }

  /**
   * Grava o fim da vez, só se a reserva ainda é desta vez (desligar, ligar de novo ou "Ler de novo" no meio trocam a
   * reserva: a leitura velha não sobrescreve). Devolve se gravou.
   */
  private async gravar(r: Reservada, fim: Fim, agora: Date): Promise<boolean> {
    const tx = currentTx();
    const ref = sql`${agora.toISOString()}::timestamptz`;
    const daReserva = sql`brand_id = ${r.brand_id} and status = 'lendo' and ${vezNaFila(sql`reserved_at`)} = ${r.reserved_at}`;
    if (fim.status === 'pronta') {
      const g = await tx.execute(sql`
        update liame.instagram_style_description
           set status = 'pronta', reason = null, reserved_at = null, attempts = 0, requested_by = null,
               next_at = ${proximaReleitura(agora).toISOString()}::timestamptz,
               description = ${JSON.stringify(fim.descricao)}::jsonb, described_at = ${ref}, media = ${JSON.stringify(fim.miniaturas)}::jsonb,
               cost_usd_micros = ${fim.custo}, cost_at = ${ref}, usage_id = ${fim.usageId},
               prompt_version = ${`${PROMPT_SOCIAL_ESTILO.key}@${PROMPT_SOCIAL_ESTILO.version}`}, updated_at = ${ref}
         where ${daReserva}`);
      return (g.rowCount ?? 0) > 0;
    }
    // A recusa e o "tentar de novo" mantêm a contagem; a espera sem custo não conta tentativa (volta a contagem de antes).
    const tentativas = fim.status === 'na_fila' || fim.status === 'falhou' ? sql`attempts` : sql`greatest(attempts - 1, 0)`;
    const g = await tx.execute(sql`
      update liame.instagram_style_description
         set status = ${fim.status}, reason = ${fim.motivo}, reserved_at = null, next_at = ${fim.ate.toISOString()}::timestamptz,
             attempts = ${fim.status === 'falhou' ? sql`0` : tentativas},
             ${fim.custo ? sql`cost_usd_micros = ${fim.custo.micros}, cost_at = ${ref}, usage_id = ${fim.custo.usageId},` : sql``}
             updated_at = ${ref}
       where ${daReserva}`);
    return (g.rowCount ?? 0) > 0;
  }
}
