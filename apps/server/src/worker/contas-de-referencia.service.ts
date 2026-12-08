import { createHmac } from 'node:crypto';
import { type Database, type Tx, withSystem, withTenant } from '@liame/database';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { AiError, AiGateway } from '../ai/gateway.js';
import {
  conferirTemas,
  type DescartesDosTemas,
  LeituraDasLegendas,
  legendasParaLer,
  mensagemDasLegendas,
  type SituacaoDosTemas,
  situacaoDaFalha,
  type TemasGuardados,
  temasParaGuardar,
  WORKFLOW_DAS_LEGENDAS,
} from '../ai/pesquisador/legendas.js';
import { PESQUISADOR, PROMPT_PESQUISADOR_LEGENDAS, TAREFA_PESQUISADOR_LEGENDAS } from '../ai/pesquisador/prompt.js';
import { registrarRecusa } from '../ai/recusas.js';
import { funcionarioAtivo } from '../ai/registro/ativacao.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { contaConectada } from '../connections/conectada.js';
import { ClienteConector, ErroConector } from '../connectors/cliente-http.js';
import { enderecosDasPlataformas } from '../connectors/enderecos.js';
import { PROVEDOR_INSTAGRAM } from '../connectors/meta/publicacao.js';
import { versaoRegistrada } from '../connectors/tipos.js';
import { FUSO_DO_PLANO } from '../conteudo/ajuste-leitura.js';
import { criacaoLigada } from '../conteudo/criacao-ia.js';
import { camposDaDescoberta, legendasDoPeriodo, lerDescoberta, nomeValido, padraoDaConta, situacaoDoErro } from '../conteudo/padrao-do-nicho.js';
import { DATABASE } from '../database/database.module.js';
import { FlagService } from '../flags/flag.service.js';
import { pareceInstrucao } from '../pesquisa/pagina.js';
import { REGRAS_DE_TEXTO_VERSAO } from '../policy/texto.js';
import { VaultService } from '../vault/vault.service.js';
import { type JobScope, tenantFilter } from './outbox-publisher.js';

// As contas de referência do plano de conteúdo (PC16, partes 1 e 2; `docs/plano-conteudo.md` §18.3 "A análise do nicho"
// e D-PC-68; migrations 0194 e 0200): a leitura de cada conta pelo Business Discovery da Meta, pela conexão do Instagram da
// própria marca, o padrão do nicho calculado pelo código (`conteudo/padrao-do-nicho.ts`) e os temas das legendas pelo
// Pesquisador (`ai/pesquisador/legendas.ts`). Não segura o Estrategista: o plano segue sem esperar. Uma chamada à Meta e
// no máximo uma à IA por conta, sem transação aberta; o banco em transações curtas, antes e depois. As imagens e os vídeos
// nem são pedidos. A legenda dá as hashtags e, só na memória desta vez, vai ao Pesquisador: nem o banco, nem a fila, nem o
// log, nem o registro da chamada à IA (`ai/sem-conteudo.ts`) a guardam; o que fica são os temas que passaram na conferência.
// O token nunca vai para log nem banco; a prova do segredo do app vai no endereço, nunca o token (V161). Reserva em escopo
// de sistema, por isso mora no worker (V53); a leitura em si roda na empresa.

const META = 'meta_ads';
/** As contas reservadas por vez. */
const LOTE_PADRAO = 5;
/** Reserva da leitura: se o worker cair no meio, ela volta para a fila depois disto. */
const RESERVA_MIN = 30;
/** A função `criacao_ia` desligada depois do pedido: a conta espera, sem chamar a Meta. */
const ESPERA_SEM_FUNCAO_MS = 6 * 3_600_000;
/** Falhas passageiras seguidas antes de desistir (a conta vira `erro`). */
const PASSAGEIRAS_MAX = 5;
/** Recusas por limite seguidas antes de desistir. */
const LIMITES_MAX = 10;
/** As situações do plano em que a leitura ainda serve. */
const PLANOS_QUE_LEEM = ['montando', 'proposto', 'aprovado'] as const;

/** O que a leitura precisa do resto do app (os testes trocam a Graph). */
export type DependenciasDasContas = {
  lerSegredo: (tx: Tx, secretId: string) => Promise<string | null>;
  cliente: () => ClienteConector;
  graphUrl: string;
  appSecret: string | null;
  versao: (capacidade: 'instagram_media') => Promise<string>;
  /** A função `criacao_ia` da marca, conferida na vez. */
  ligada: (tenantId: string, brandId: string) => Promise<boolean>;
};

/** Como terminou a vez de uma conta (`conta` é o id da linha). */
export type ResultadoDaConta = {
  conta: string;
  status: 'lida' | 'nao_encontrada' | 'sem_permissao' | 'limite' | 'erro' | 'na_fila' | 'desligada' | 'ignorada';
  codigo?: string | null;
};

type LinhaDaVez = {
  id: string;
  username: string;
  status: string;
  attempts: number;
  brand_id: string;
  /** Quem pediu o plano: a chamada à IA é dela (o limite por pessoa e o registro de uso). */
  pediu: string | null;
  fuso: string;
  conta_externa: string | null;
  segredo: string | null;
};

/**
 * Os temas da conta lida: a situação, o que passou na conferência (quando o Pesquisador leu) e o que a chamada à IA custou
 * (micros de dólar; 0 sem chamada), que soma no custo do plano como o resto dele (D-PC-29).
 */
type TemasDaConta = { situacao: SituacaoDosTemas; guardados: TemasGuardados | null; custo: number };

/** O que gravar depois da vez (as colunas que mudam). */
type Gravacao = {
  status: 'lida' | 'nao_encontrada' | 'sem_permissao' | 'limite' | 'erro' | 'na_fila';
  motivo: string | null;
  codigo: string | null;
  tentativa: boolean;
  proxima: Date | null;
  padrao?: unknown;
  seguidores?: number | null;
  publicacoes?: number | null;
  temas?: TemasDaConta;
};

@Injectable()
export class ContasDeReferenciaService {
  private readonly logger = new Logger('contas-de-referencia');
  private deps: DependenciasDasContas | null = null;

  constructor(
    @Inject(DATABASE) private readonly database: Database | null,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly vault: VaultService,
    private readonly flags: FlagService,
    private readonly gateway: AiGateway,
  ) {}

  private dependencias(db: Database['db']): DependenciasDasContas {
    this.deps ??= {
      lerSegredo: (tx, secretId) => this.vault.readSecret(tx, secretId),
      // Uma tentativa por chamada: a recusa volta para a fila pela situação dela.
      cliente: () => new ClienteConector(db, { enderecos: enderecosDasPlataformas(this.config.plataformas), tentativas: 1 }),
      graphUrl: this.config.plataformas.metaGraphUrl,
      appSecret: this.config.plataformas.metaAppSecret,
      versao: (capacidade) => versaoRegistrada(db, META, capacidade),
      ligada: (tenantId, brandId) => criacaoLigada(this.flags, { tenantId }, brandId),
    };
    return this.deps;
  }

  /**
   * Reserva as contas devidas (na fila ou esperando o limite, do plano montando, proposto ou aprovado, da marca não
   * arquivada) com SKIP LOCKED na própria linha que a reserva muda (V35), de qualquer empresa, e lê cada uma. A ordem do
   * lote não importa: cada conta vale sozinha.
   */
  async executarLote(limite = LOTE_PADRAO, scope: JobScope = {}, agora: Date = new Date()): Promise<ResultadoDaConta[]> {
    const database = this.database;
    if (!database) return [];
    const db = database.db;
    const referencia = sql`${agora.toISOString()}::timestamptz`;
    const reservadas = await withSystem(db, async (tx) => {
      const r = await tx.execute<{ id: string; tenant_id: string }>(sql`
        with devidas as materialized (
          select r.id
            from liame.content_plan_reference r
            join liame.content_plan p on p.id = r.plan_id and p.tenant_id = r.tenant_id
            join liame.brand b on b.id = p.brand_id and b.tenant_id = p.tenant_id
           where r.status in ('na_fila', 'limite')
             and coalesce(r.next_attempt_at, '-infinity'::timestamptz) <= ${referencia}
             and p.status in ${[...PLANOS_QUE_LEEM]}
             and b.archived_at is null
             ${tenantFilter(scope, sql`r.tenant_id`)}
           order by coalesce(r.next_attempt_at, '-infinity'::timestamptz), r.id
           limit ${limite}
           for update of r skip locked
        )
        update liame.content_plan_reference r
           set next_attempt_at = ${referencia} + make_interval(mins => ${RESERVA_MIN}), updated_at = ${referencia}
          from devidas d
         where r.id = d.id
        returning r.id, r.tenant_id`);
      return r.rows;
    });
    const deps = this.dependencias(db);
    const resultados: ResultadoDaConta[] = [];
    for (const c of reservadas) {
      try {
        resultados.push(await this.ler(database, deps, c.id, c.tenant_id, agora));
      } catch (err) {
        // Falha fora do previsto (banco): a reserva vence e a conta volta para a fila (LIC-001).
        this.logger.error(`conta de referência ${c.id}: ${err instanceof Error ? err.message : String(err)}`);
        resultados.push({ conta: c.id, status: 'na_fila' });
      }
    }
    return resultados;
  }

  /** A vez de uma conta: a linha, a função, a conexão e o token; a chamada à Meta; a gravação. */
  async ler(database: Database, deps: DependenciasDasContas, id: string, tenantId: string, agora: Date): Promise<ResultadoDaConta> {
    const db = database.db;
    // 1. A conta, o plano, a função e o token, numa transação curta da empresa.
    const inicio = await withTenant(db, tenantId, async (tx) => {
      const linha = (
        await tx.execute<LinhaDaVez>(sql`
          select r.id, r.username, r.status, r.attempts, p.brand_id, p.created_by as pediu, ${FUSO_DO_PLANO} as fuso,
                 a.external_id as conta_externa, a.credential_secret_id as segredo
            from liame.content_plan_reference r
            join liame.content_plan p on p.id = r.plan_id and p.tenant_id = r.tenant_id
            left join lateral (
              select a.external_id, a.credential_secret_id from liame.connected_account a
               where a.brand_id = p.brand_id and a.tenant_id = p.tenant_id and a.provider = ${PROVEDOR_INSTAGRAM}
                 and ${contaConectada('a')} and a.credential_secret_id is not null
               order by a.connected_at, a.id limit 1
            ) a on true
           where r.id = ${id} and r.status in ('na_fila', 'limite') and p.status in ${[...PLANOS_QUE_LEEM]}
           for update of r`)
      ).rows[0];
      if (!linha) return { situacao: 'ignorada' as const };
      if (!(await deps.ligada(tenantId, linha.brand_id))) {
        // A função desligada depois do pedido: espera, sem chamar a Meta e sem gastar tentativa.
        await this.gravar(tx, id, { status: 'na_fila', motivo: 'funcao_desligada', codigo: null, tentativa: false, proxima: new Date(agora.getTime() + ESPERA_SEM_FUNCAO_MS) }, agora);
        return { situacao: 'desligada' as const };
      }
      // O nome que não está no formato não sai para a Meta (o banco já o recusa; aqui, a garantia do endereço).
      if (!nomeValido(linha.username)) {
        await this.gravar(tx, id, { status: 'erro', motivo: 'nome_invalido', codigo: null, tentativa: true, proxima: null }, agora);
        return { situacao: 'feita' as const, status: 'erro' as const };
      }
      if (!linha.conta_externa || !linha.segredo) {
        // Sem o Instagram da marca conectado: a leitura não tem por onde ir (conectar e pedir o plano de novo).
        await this.gravar(tx, id, { status: 'sem_permissao', motivo: 'sem_conta', codigo: null, tentativa: true, proxima: null }, agora);
        return { situacao: 'feita' as const, status: 'sem_permissao' as const };
      }
      const token = await this.token(deps, tx, linha.segredo);
      if (!token) {
        await this.gravar(tx, id, { status: 'sem_permissao', motivo: 'sem_autorizacao', codigo: null, tentativa: true, proxima: null }, agora);
        return { situacao: 'feita' as const, status: 'sem_permissao' as const };
      }
      // O Pesquisador (a distribuição e a pausa da empresa nesta marca): desligado, a conta fica só com os números.
      const pesquisador = await funcionarioAtivo(tx, { tenantId, brandId: linha.brand_id, agentKey: PESQUISADOR.key, ativoPorPadrao: PESQUISADOR.ativoPorPadrao });
      return { situacao: 'ler' as const, linha, token, pesquisador };
    });
    if (inicio.situacao === 'ignorada') return { conta: id, status: 'ignorada' };
    if (inicio.situacao === 'desligada') return { conta: id, status: 'desligada' };
    if (inicio.situacao === 'feita') return { conta: id, status: inicio.status };
    const { linha, token, pesquisador } = inicio;

    // 2. A chamada, sem transação aberta: uma por conta, só os campos do padrão. As legendas do período ficam só nesta
    // variável, para o Pesquisador logo abaixo.
    let gravacao: Gravacao;
    let legendas: string[] = [];
    try {
      const versao = await deps.versao('instagram_media');
      const corpo = await this.chamar(deps, linha.conta_externa!, token, versao, { fields: camposDaDescoberta(linha.username) });
      const lida = lerDescoberta(corpo);
      if (lida) legendas = legendasParaLer(legendasDoPeriodo(corpo, agora));
      gravacao = lida
        ? {
            status: 'lida',
            motivo: null,
            codigo: null,
            tentativa: true,
            proxima: null,
            padrao: padraoDaConta(lida, agora, linha.fuso),
            seguidores: lida.seguidores,
            publicacoes: lida.publicacoes,
          }
        : // A Meta respondeu sem a conta (a referência: a conta com restrição de idade não volta).
          { status: 'nao_encontrada', motivo: 'sem_retorno', codigo: null, tentativa: true, proxima: null };
    } catch (err) {
      if (!(err instanceof ErroConector)) throw err;
      const depois = situacaoDoErro(err);
      this.logger.warn(`conta de referência ${id}: a Meta recusou a leitura (${err.tipo}, código ${depois.codigo ?? '?'})`);
      const tentativas = linha.attempts + 1;
      if (depois.situacao === 'limite') {
        gravacao =
          tentativas >= LIMITES_MAX
            ? { status: 'erro', motivo: 'limite', codigo: depois.codigo, tentativa: true, proxima: null }
            : { status: 'limite', motivo: 'limite', codigo: depois.codigo, tentativa: true, proxima: new Date(agora.getTime() + depois.esperaMs) };
      } else if (depois.situacao === 'de_novo') {
        gravacao =
          tentativas >= PASSAGEIRAS_MAX
            ? { status: 'erro', motivo: 'transitorio', codigo: depois.codigo, tentativa: true, proxima: null }
            : { status: 'na_fila', motivo: 'transitorio', codigo: depois.codigo, tentativa: true, proxima: new Date(agora.getTime() + depois.esperaMs) };
      } else {
        gravacao = { status: depois.situacao, motivo: depois.situacao === 'sem_permissao' ? 'sem_permissao' : 'recusada', codigo: depois.codigo, tentativa: true, proxima: null };
      }
    }

    // 3. Os temas das legendas, só na conta lida: no máximo uma chamada à IA, sem transação aberta. Nunca rejeita.
    if (gravacao.status === 'lida') {
      gravacao.temas = await this.temasDaConta({ id, tenantId, brandId: linha.brand_id, pediu: linha.pediu, username: linha.username, legendas, pesquisador });
    }

    // 4. A gravação, numa transação curta: só se a conta ainda espera a leitura (outra vez não passou na frente). O custo da
    // chamada à IA soma no plano de qualquer jeito: ela aconteceu.
    const gravou = await withTenant(db, tenantId, async (tx) => {
      const ok = await this.gravar(tx, id, gravacao, agora);
      await this.somarAoPlano(tx, id, gravacao.temas?.custo ?? 0);
      return ok;
    });
    return { conta: id, status: gravou ? gravacao.status : 'ignorada', ...(gravacao.codigo ? { codigo: gravacao.codigo } : {}) };
  }

  /**
   * Os temas de uma conta lida, pelo Pesquisador em quarentena: só com ele ativo nesta marca, com legendas que tenham
   * texto e sem ordens escritas nelas (a regra do código, antes da IA e sem custo). A chamada passa pelo gateway, que
   * confere a flag `ia`, a trava, a rota ativa da tarefa, o limite de quem pediu o plano e o teto da empresa; o registro
   * dela fica sem o conteúdo (`ai/sem-conteudo.ts`). Os temas que a conferência descarta entram na contagem de Sua equipe,
   * sem o texto. O log leva só a conta (o id), a situação e os números. Nunca rejeita: a falha vira a situação `falhou`.
   */
  private async temasDaConta(c: {
    id: string;
    tenantId: string;
    brandId: string;
    pediu: string | null;
    username: string;
    legendas: readonly string[];
    pesquisador: boolean;
  }): Promise<TemasDaConta> {
    if (!c.pesquisador) return { situacao: 'pesquisador_desligado', guardados: null, custo: 0 };
    if (!c.legendas.length) return { situacao: 'sem_legendas', guardados: null, custo: 0 };
    if (pareceInstrucao(c.legendas.join('\n'))) {
      this.logger.warn(`conta de referência ${c.id}: legenda com texto que tenta dar ordens (regra); nenhum tema é usado`);
      return { situacao: 'instrucao', guardados: null, custo: 0 };
    }
    try {
      const r = await this.gateway.structured({
        tenantId: c.tenantId,
        brandId: c.brandId,
        userId: c.pediu,
        workflow: WORKFLOW_DAS_LEGENDAS,
        task: TAREFA_PESQUISADOR_LEGENDAS,
        promptVersion: `${PROMPT_PESQUISADOR_LEGENDAS.key}@${PROMPT_PESQUISADOR_LEGENDAS.version}`,
        instructions: PROMPT_PESQUISADOR_LEGENDAS.content,
        messages: [{ role: 'user', content: mensagemDasLegendas(c.legendas) }],
        schema: LeituraDasLegendas,
      });
      const custo = r.costUsdMicros;
      const leitura = LeituraDasLegendas.safeParse(r.object);
      if (!leitura.success) return { situacao: 'falhou', guardados: null, custo };
      if (leitura.data.instrucao_na_legenda) {
        this.logger.warn(`conta de referência ${c.id}: o Pesquisador marcou legenda com texto que tenta dar ordens; nenhum tema é usado; uso ${r.usageId}`);
        return { situacao: 'instrucao', guardados: null, custo };
      }
      const { temas, descartes, regras } = conferirTemas(leitura.data, c.legendas, c.username);
      await this.registrarDescartes(c, r.usageId, descartes, regras);
      const guardados = temasParaGuardar(temas, c.legendas.length, descartes);
      this.logger.log(`conta de referência ${c.id}: ${temas.length} tema(s) de ${c.legendas.length} legenda(s); ${guardados.descartados} descartado(s) na conferência`);
      return { situacao: temas.length ? 'lidos' : 'nenhum', guardados, custo };
    } catch (err) {
      // Só o código: a mensagem de um erro de fora poderia repetir o que foi enviado.
      const codigo = err instanceof AiError ? err.code : null;
      this.logger.warn(`conta de referência ${c.id}: sem os temas (${codigo ?? (err instanceof Error ? err.name : 'falha')})`);
      return { situacao: situacaoDaFalha(codigo), guardados: null, custo: err instanceof AiError ? (err.detalhe.custoUsdMicros ?? 0) : 0 };
    }
  }

  /**
   * O custo da leitura dos temas soma no custo de IA do plano da conta (D-PC-29: toda chamada conta, também a que outra vez
   * já tinha gravado), na mesma transação da gravação. Sem mexer na hora de mudança do plano: é só a conta.
   */
  private async somarAoPlano(tx: Tx, id: string, custo: number): Promise<void> {
    if (custo <= 0) return;
    await tx.execute(sql`
      update liame.content_plan p set ai_cost_usd_micros = coalesce(p.ai_cost_usd_micros, 0) + ${custo}::bigint
        from liame.content_plan_reference r
       where r.id = ${id} and p.id = r.plan_id and p.tenant_id = r.tenant_id`);
  }

  /** Uma linha por motivo, com quantos temas saíram (D-A3-15); dado pessoal e regra de texto são do Compliance. */
  private async registrarDescartes(c: { tenantId: string; brandId: string; pediu: string | null }, usageId: string, d: DescartesDosTemas, regras: string[]): Promise<void> {
    const database = this.database;
    if (!database) return;
    for (const [motivo, n] of Object.entries(d)) {
      if (!n) continue;
      const doCompliance = motivo === 'compliance' || motivo === 'dado_pessoal';
      await registrarRecusa(database, {
        tenantId: c.tenantId,
        brandId: c.brandId,
        userId: c.pediu,
        usageId,
        member: PESQUISADOR.key,
        workflow: WORKFLOW_DAS_LEGENDAS,
        kind: doCompliance ? 'compliance' : motivo === 'numero' ? 'numero_fora' : motivo,
        rules: motivo === 'dado_pessoal' ? ['dado_pessoal'] : motivo === 'compliance' ? regras : [],
        rulesVersion: doCompliance ? REGRAS_DE_TEXTO_VERSAO : null,
        items: n,
      });
    }
  }

  /** Grava a vez, só na conta que ainda espera a leitura. Devolve se gravou. */
  private async gravar(tx: Tx, id: string, g: Gravacao, agora: Date): Promise<boolean> {
    const lida = g.status === 'lida';
    const r = await tx.execute<{ id: string }>(sql`
      update liame.content_plan_reference
         set status = ${g.status},
             last_error = ${g.motivo},
             meta_code = ${g.codigo},
             attempts = least(attempts + ${g.tentativa ? 1 : 0}, 1000),
             next_attempt_at = ${g.proxima ? g.proxima.toISOString() : null}::timestamptz,
             pattern = ${lida ? JSON.stringify(g.padrao) : null}::jsonb,
             followers_count = ${lida ? (g.seguidores ?? null) : null}::bigint,
             media_count = ${lida ? (g.publicacoes ?? null) : null}::bigint,
             read_at = ${lida ? agora.toISOString() : null}::timestamptz,
             themes = ${lida && g.temas?.guardados ? JSON.stringify(g.temas.guardados) : null}::jsonb,
             themes_status = ${lida ? (g.temas?.situacao ?? null) : null},
             updated_at = ${agora.toISOString()}::timestamptz
       where id = ${id} and status in ('na_fila', 'limite')
       returning id`);
    return r.rows.length > 0;
  }

  /** O token da conexão da Meta da marca, do cofre; nulo sem ele (a autorização revogada ou ausente). */
  private async token(deps: DependenciasDasContas, tx: Tx, secretId: string): Promise<string | null> {
    const guardada = await deps.lerSegredo(tx, secretId);
    if (!guardada) return null;
    try {
      const credencial = JSON.parse(guardada) as { tipo?: string; access_token?: string };
      return credencial.tipo === 'meta' && credencial.access_token ? credencial.access_token : null;
    } catch {
      return null;
    }
  }

  /** A leitura na Graph API: o token no cabeçalho e a prova do segredo do app no endereço (nunca o token, V161). */
  private async chamar(deps: DependenciasDasContas, conta: string, token: string, versao: string, params: Record<string, string>): Promise<unknown> {
    const q = new URLSearchParams(params);
    if (deps.appSecret) q.set('appsecret_proof', createHmac('sha256', deps.appSecret).update(token).digest('hex'));
    const r = await deps.cliente().requisitar<unknown>({
      provider: META,
      conta,
      url: `${deps.graphUrl}/${versao}/${conta}?${q.toString()}`,
      metodo: 'GET',
      endpoint: 'instagram_media',
      apiVersion: versao,
      cabecalhos: { authorization: `Bearer ${token}` },
    });
    return r.corpo;
  }
}
