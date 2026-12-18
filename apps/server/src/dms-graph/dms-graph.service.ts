import {
  type BrandPhoto,
  type BrandPhotoEditPreview,
  type CreateBrandPhotoEditRequest,
  type DmsGraphCallbackRequest,
  type DmsGraphCallbackResponse,
  type DmsGraphQuota,
  type DmsGraphSituation,
  type DmsGraphStartResponse,
  FOTO_EDICAO_PEDIDO_MAX,
  type FotoEdicaoOpcoes,
  problemaDoPedidoDaFoto,
} from '@liame/contracts';
import { type Database, type Tx, uuidv7 } from '@liame/database';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { naTransacaoDaEmpresa } from '../ai/na-empresa.js';
import { limparTexto } from '../ai/sanitizar.js';
import { activeTraceId, writeAudit } from '../audit/audit.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { clienteDoDmsIdDoProcesso } from '../connectors/dms/dms-id.js';
import { ClienteMcp, montarChaveIdempotencia, permissoesQueFaltam } from '../connectors/dms/integracao-dms.js';
import { type AuthContext, currentTx } from '../context/request-context.js';
import { actorLabel, actorTypeOf } from '../context/unit-of-work.interceptor.js';
import { DATABASE } from '../database/database.module.js';
import { AppProblem } from '../errors/problems.js';
import { FLAG_DA_CRIACAO_IA } from '../conteudo/criacao-ia.js';
import { FlagService } from '../flags/flag.service.js';
import { chaveDaFoto, chaveDaMiniatura } from '../fotos/conferencia.js';
import { FotosService, quemPede, RECURSO, VALIDADE_DO_ENDERECO_S } from '../fotos/fotos.service.js';
import { processarFoto, RecusaDaFoto } from '../fotos/processar.js';
import { ARMAZEM_DE_IMAGENS, type ArmazemDeImagens } from '../imagens/armazem.js';
import { VaultService } from '../vault/vault.service.js';
import {
  conferirVolta,
  corpoDoPedido,
  FERRAMENTA_CAPACIDADES,
  FERRAMENTA_EDITAR,
  FERRAMENTA_CONSULTAR_CRIACAO,
  FERRAMENTA_CRIAR_IMAGEM,
  FERRAMENTA_CRIAR_VIDEO,
  falhaDoGraph,
  diaDaVolta,
  falhaDaCriacao,
  type FalhaDaCriacaoNoGraph,
  imagemDoGraph,
  lerTarefaDoGraph,
  type TarefaDoGraph,
  FLAG_DMS_GRAPH_FOTOS,
  formatoDoNumero,
  FOTO_MAX_BYTES,
  franquiaDe,
  gerarPedido,
  hashDoEstado,
  instrucaoDaEdicao,
  ligacaoDaTroca,
  PERMISSAO_EDITAR,
  PERMISSOES_DO_LIAME,
  permissoesDoPedido,
  PERMISSAO_CRIAR_IMAGEM,
  PERMISSAO_CRIAR_VIDEO,
  tarefaDoPedido,
  baixarVideoDoGraph,
  pedidoLimpo,
  RESULTADO_MAX_BYTES,
  temPedidoDeEdicao,
  urlDaPagina,
  VALIDADE_DO_PEDIDO_MS,
} from './dms-graph.regras.js';

// O DMS Graph no Liame (F4; migration 0164): a ligação da empresa pelo clique e a edição da foto real. Nenhuma chamada ao
// Graph roda com transação aberta: a edição leva até 1 minuto e seguraria uma conexão do banco.

const ACAO_LIGOU = 'dms_graph.ligou';
const ACAO_DESLIGOU = 'dms_graph.desligou';
const ACAO_CNPJ = 'dms_graph.cnpj';
const ACAO_EDITOU = 'fotos.editar_guardar';
const PRAZO_DA_EDICAO_MS = 75_000;
const PRAZO_DA_LEITURA_MS = 8_000;

type Quem = { tenantId: string; userId: string | null };

/** O que a edição pedida pelo plano devolve (PC15, parte 2): a foto nova (prévia) ou o motivo, e se vale tentar de novo. */
export type EdicaoDoPlano =
  | { ok: true; id: string; jaPronta: boolean; jpeg: Uint8Array; quota: DmsGraphQuota | null }
  | { ok: false; motivo: MotivoDaEdicaoDoPlano; definitivo: boolean; quota?: DmsGraphQuota };
export type MotivoDaEdicaoDoPlano = 'graph_desligado' | 'graph_sem_permissao' | 'graph_indisponivel' | 'franquia_acabou' | 'foto_recusada' | 'resultado_recusado' | 'pedido_recusado' | 'armazem';
type LinhaDaLigacao = {
  id: string;
  secret_id: string | null;
  graph_account_name: string | null;
  permissions: string[];
  created_at: Date | string;
  created_by_name: string | null;
  last_used_at: Date | string | null;
};

const iso = (v: Date | string): string => (v instanceof Date ? v : new Date(v)).toISOString();
const comece = 'Comece de novo pelo botão “Conectar ao DMS Graph”.';

function naoDisponivel(): AppProblem {
  return new AppProblem(409, 'funcao-desligada', 'Função desligada', 'O DMS Graph não está ligado para esta empresa.');
}

@Injectable()
export class DmsGraphService {
  private readonly logger = new Logger('dms-graph');

  constructor(
    @Inject(DATABASE) private readonly database: Database | null,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(ARMAZEM_DE_IMAGENS) private readonly armazem: ArmazemDeImagens,
    private readonly flags: FlagService,
    private readonly vault: VaultService,
    private readonly fotos: FotosService,
  ) {}

  private banco(): Database {
    if (!this.database) throw new AppProblem(503, 'banco-indisponivel', 'Banco indisponível', 'Tente de novo em instantes.');
    return this.database;
  }

  private get origem(): string {
    return new URL(this.config.produtos.dmsGraphUrl).origin;
  }

  private get porta(): string {
    return `${this.origem}/mcp`;
  }

  private get volta(): string {
    return `${this.config.appUrl}/contas/graph/volta`;
  }

  private dmsId(): NonNullable<AppConfig['dmsId']> {
    if (!this.config.dmsId) throw naoDisponivel();
    return this.config.dmsId;
  }

  private ligada(quem: Quem): Promise<boolean> {
    if (!this.config.dmsId) return Promise.resolve(false);
    return this.flags.isEnabled(FLAG_DMS_GRAPH_FOTOS, this.flags.context({ tenantId: quem.tenantId, userId: quem.userId }));
  }

  private async exigirLigada(quem: Quem): Promise<void> {
    if (!(await this.ligada(quem))) throw naoDisponivel();
  }

  /** Só à porta do Graph e sem seguir redirecionamento: o token não vai a outro endereço. */
  private buscarNoGraph: typeof fetch = (entrada, init) => {
    const url = typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
    if (new URL(url).origin !== this.origem) return Promise.reject(new Error('endereço fora do DMS Graph'));
    return fetch(url, { ...init, redirect: 'error' });
  };

  /** A criação com IA ligada na empresa (a função `criacao_ia`): o clique pede também as permissões da criação (D-A7-130). */
  private criacaoNaEmpresa(quem: Quem): Promise<boolean> {
    return this.flags.isEnabled(FLAG_DA_CRIACAO_IA, this.flags.context({ tenantId: quem.tenantId, userId: quem.userId }));
  }

  /** O cliente da porta MCP do Graph; o token leva as permissões da ferramenta (a edição, ou a criação: A7, W15g). */
  private clienteMcp(ligacao: string, prazoMs: number, permissoes: readonly string[] = PERMISSOES_DO_LIAME): ClienteMcp {
    return new ClienteMcp({
      endereco: this.porta,
      recurso: this.porta,
      permissoes,
      dmsId: clienteDoDmsIdDoProcesso(this.dmsId()),
      ligacao,
      cliente: { nome: 'liame', versao: (process.env.APP_VERSION ?? '').trim() || 'desconhecida' },
      buscar: this.buscarNoGraph,
      // Quem repete é a pessoa: a imagem leva até 1 minuto e ela está esperando.
      tentativas: 1,
      tempoLimiteMs: prazoMs,
    });
  }

  /**
   * Uma chamada ao clique do Graph com o token do DMS ID. O token leva as `permissoes` do pedido: o Graph recusa o pedido
   * (403 `insufficient_scope`) quando o token não traz todas as que ele pede, e a criação (D-A7-130) pede mais que a edição.
   */
  private async chamarOClique(caminho: string, corpo: unknown, cabecalhos: Record<string, string> = {}, metodo = 'POST', permissoes: readonly string[] = PERMISSOES_DO_LIAME) {
    let token: string;
    try {
      token = await clienteDoDmsIdDoProcesso(this.dmsId()).token(this.porta, permissoes);
    } catch (e) {
      this.logger.warn(`o DMS ID não entregou o token do Liame (${e instanceof Error ? e.message : 'erro'})`);
      throw new AppProblem(503, 'graph-indisponivel', 'DMS ID indisponível', 'O DMS ID não respondeu agora. Tente de novo em instantes.');
    }
    let r: Response;
    try {
      r = await this.buscarNoGraph(new URL(caminho, this.origem).href, {
        method: metodo,
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'application/json', ...cabecalhos },
        body: metodo === 'DELETE' ? undefined : JSON.stringify(corpo),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (e) {
      this.logger.warn(`sem resposta do DMS Graph em ${caminho} (${e instanceof Error ? e.name : 'erro'})`);
      throw new AppProblem(503, 'graph-indisponivel', 'DMS Graph indisponível', 'O DMS Graph não respondeu agora. Tente de novo em instantes.');
    }
    return {
      status: r.status,
      corpo: (await r.json().catch(() => null)) as Record<string, unknown> | null,
      /** No 403 por permissão, as que faltam no token (todas de uma vez, Padrão §6): vão ao log. */
      faltam: permissoesQueFaltam(r.headers.get('www-authenticate')),
    };
  }

  private async ligacaoViva(quem: Quem): Promise<(LinhaDaLigacao & { segredo: string | null }) | null> {
    return naTransacaoDaEmpresa(this.banco(), quem, async () => {
      const tx = currentTx();
      const r = await tx.execute<LinhaDaLigacao>(sql`
        select id, secret_id, graph_account_name, permissions, created_at, created_by_name, last_used_at
          from liame.dms_graph_link where tenant_id = ${quem.tenantId} and revoked_at is null limit 1`);
      const l = r.rows[0];
      if (!l) return null;
      return { ...l, segredo: l.secret_id ? await this.vault.readSecret(tx, l.secret_id) : null };
    });
  }

  /** O que o cartão e a gaveta mostram. Desligado para a empresa: só `enabled: false`. */
  async situacao(auth: AuthContext): Promise<DmsGraphSituation> {
    const quem = quemPede(auth);
    const base: DmsGraphSituation = {
      enabled: false,
      can_connect: auth.permissions.has('contas.conectar'),
      can_edit: auth.permissions.has('fotos.enviar'),
      company_has_cnpj: false,
      link: null,
      revoked_by_graph_at: null,
      quota: null,
    };
    if (!(await this.ligada(quem))) return base;
    const lido = await naTransacaoDaEmpresa(this.banco(), quem, async () => {
      const tx = currentTx();
      const org = await tx.execute<{ cnpj: string | null }>(sql`select cnpj from liame.organization where id = ${quem.tenantId}`);
      const u = await tx.execute<LinhaDaLigacao & { revoked_at: Date | string | null; revoked_source: string | null }>(sql`
        select id, secret_id, graph_account_name, permissions, created_at, created_by_name, last_used_at, revoked_at, revoked_source
          from liame.dms_graph_link where tenant_id = ${quem.tenantId}
         order by (revoked_at is null) desc, created_at desc limit 1`);
      const l = u.rows[0] ?? null;
      return { temCnpj: /^\d{14}$/.test(org.rows[0]?.cnpj ?? ''), l, segredo: l && !l.revoked_at && l.secret_id ? await this.vault.readSecret(tx, l.secret_id) : null };
    });
    const { l, temCnpj, segredo } = lido;
    const oferece = await this.criacaoNaEmpresa(quem);
    if (!l || l.revoked_at) {
      return {
        ...base,
        enabled: true,
        company_has_cnpj: temCnpj,
        revoked_by_graph_at: l?.revoked_at && l.revoked_source === 'graph' ? iso(l.revoked_at) : null,
        create: { offered: oferece, image: false, video: false, video_quota: null, resets_on: null },
      };
    }
    const permissoes = l.permissions ?? [];
    const franquias = segredo ? await this.franquiaAgora(quem, l.id, segredo) : { imagem: null, video: null };
    return {
      ...base,
      enabled: true,
      company_has_cnpj: temCnpj,
      link: {
        account_name: l.graph_account_name,
        connected_at: iso(l.created_at),
        connected_by: l.created_by_name,
        permissions: permissoes,
        last_used_at: l.last_used_at ? iso(l.last_used_at) : null,
      },
      quota: franquias.imagem,
      create: {
        offered: oferece,
        image: permissoes.includes(PERMISSAO_CRIAR_IMAGEM),
        video: permissoes.includes(PERMISSAO_CRIAR_VIDEO),
        video_quota: franquias.video,
        resets_on: diaDaVolta(),
      },
    };
  }

  /**
   * As franquias do mês pela ferramenta que só lê (a de imagem, dividida entre a edição e a criação, e a de vídeo, em
   * segundos). Nunca derruba a tela: sem resposta, as duas vêm nulas.
   */
  private async franquiaAgora(quem: Quem, ligacaoId: string, segredo: string): Promise<{ imagem: DmsGraphQuota | null; video: DmsGraphQuota | null }> {
    try {
      // `capacidades` só lê: o token da edição basta, e o do DMS ID sem as permissões da criação não derruba a franquia.
      const r = await this.clienteMcp(segredo, PRAZO_DA_LEITURA_MS).chamar<{ franquias?: { imagem?: unknown; video_ia?: unknown } }>(FERRAMENTA_CAPACIDADES, {}, { leitura: true });
      return { imagem: franquiaDe(r?.franquias?.imagem), video: franquiaDe(r?.franquias?.video_ia) };
    } catch (e) {
      const f = falhaDoGraph(e);
      if (f.ligacaoDesfeita) await this.marcarDesfeita(quem, ligacaoId);
      this.logger.warn(`a franquia não veio do DMS Graph (${f.code})`);
      return { imagem: null, video: null };
    }
  }

  // ---------------------------------------------------------------- a criação do zero pela franquia (A7, W15g)

  /**
   * A ligação da empresa para criar (D-A7-130), sem rede: a função do Graph e o servidor com o DMS ID (`desligado`), a
   * ligação viva com o segredo (`sem_conexao`) e a permissão do tipo na ligação (`sem_permissao`). A franquia não entra: a
   * recusa do Graph na hora de criar decide (D-A7-131).
   */
  async ligacaoDaCriacao(tenantId: string, tipo: 'imagem' | 'video'): Promise<{ ok: true; ligacaoId: string; segredo: string } | { ok: false; motivo: 'desligado' | 'sem_conexao' | 'sem_permissao' }> {
    const quem = { tenantId, userId: null };
    if (!this.database || !(await this.ligada(quem))) return { ok: false, motivo: 'desligado' };
    const l = await this.ligacaoViva(quem);
    if (!l?.segredo) return { ok: false, motivo: 'sem_conexao' };
    if (!(l.permissions ?? []).includes(tipo === 'imagem' ? PERMISSAO_CRIAR_IMAGEM : PERMISSAO_CRIAR_VIDEO)) return { ok: false, motivo: 'sem_permissao' };
    return { ok: true, ligacaoId: l.id, segredo: l.segredo };
  }

  /**
   * O que resta da franquia do mês para o pedido do plano (D-PC-89): as imagens (divididas com a edição da foto) e os
   * segundos de vídeo, pela ferramenta que só lê. Nulo sem a ligação da criação de imagem ou sem leitura: o plano segue, e
   * a recusa do Graph na hora de criar decide (D-A7-131).
   */
  async franquiaDaCriacao(tenantId: string): Promise<{ imagens: number; segundos: number } | null> {
    const l = await this.ligacaoDaCriacao(tenantId, 'imagem');
    if (!l.ok) return null;
    const f = await this.franquiaAgora({ tenantId, userId: null }, l.ligacaoId, l.segredo);
    if (!f.imagem) return null;
    const resta = (q: DmsGraphQuota | null): number => (q ? Math.max(0, q.total - q.used) : 0);
    return { imagens: resta(f.imagem), segundos: resta(f.video) };
  }

  /**
   * A situação da ligação da criação para a tela (a gaveta da criação, P54), na transação da rota que pede: sem rede e sem
   * ler o segredo. A mesma régua do `ligacaoDaCriacao` (V74): a função e o DMS ID, a ligação viva com o segredo guardado e a
   * permissão do tipo.
   */
  async situacaoDaCriacao(tx: Tx, quem: Quem, tipo: 'imagem' | 'video'): Promise<'pronta' | 'desligado' | 'sem_conexao' | 'sem_permissao'> {
    if (!this.database || !(await this.ligada(quem))) return 'desligado';
    const r = await tx.execute<{ permissions: string[] }>(sql`
      select permissions from liame.dms_graph_link where tenant_id = ${quem.tenantId} and revoked_at is null and secret_id is not null limit 1`);
    const l = r.rows[0];
    if (!l) return 'sem_conexao';
    return (l.permissions ?? []).includes(tipo === 'imagem' ? PERMISSAO_CRIAR_IMAGEM : PERMISSAO_CRIAR_VIDEO) ? 'pronta' : 'sem_permissao';
  }

  private async marcarUso(quem: Quem, ligacaoId: string): Promise<void> {
    await naTransacaoDaEmpresa(this.banco(), quem, () => currentTx().execute(sql`update liame.dms_graph_link set last_used_at = now() where id = ${ligacaoId} and revoked_at is null`));
  }

  /**
   * `criar_imagem` (D-A7-126): a imagem volta na hora, em base64. A mesma `chave` devolve o mesmo resultado por 24 horas,
   * sem gastar de novo: o worker manda o MESMO pedido com a mesma chave quando tenta outra vez. Toda recusa vira um motivo da
   * lista fechada (`falhaDaCriacao`), e nenhuma gasta a franquia.
   */
  async criarImagem(p: { tenantId: string; descricao: string; proporcao: '1:1' | '9:16'; tamanho: '1K' | '2K'; chave: string }): Promise<{ ok: true; bytes: Buffer } | ({ ok: false } & FalhaDaCriacaoNoGraph)> {
    const quem = { tenantId: p.tenantId, userId: null };
    const l = await this.ligacaoDaCriacao(p.tenantId, 'imagem');
    if (!l.ok) return { ok: false, motivo: l.motivo === 'sem_permissao' ? 'graph_sem_permissao' : 'graph_desligado', definitivo: true };
    let r: unknown;
    try {
      r = await this.clienteMcp(l.segredo, PRAZO_DA_EDICAO_MS, [PERMISSAO_CRIAR_IMAGEM]).chamar(FERRAMENTA_CRIAR_IMAGEM, {
        descricao: p.descricao.slice(0, 4000),
        proporcao: p.proporcao,
        tamanho: p.tamanho,
        chaveIdempotencia: p.chave,
      });
    } catch (e) {
      const f = falhaDaCriacao(e);
      if (f.ligacaoDesfeita) await this.marcarDesfeita(quem, l.ligacaoId);
      this.logger.warn(`criar_imagem não deu na empresa ${p.tenantId} (${f.motivo})`);
      return { ok: false, ...f };
    }
    await this.marcarUso(quem, l.ligacaoId);
    const bytes = imagemDoGraph(r);
    if (!bytes) {
      this.logger.error(`criar_imagem respondeu sem a imagem esperada na empresa ${p.tenantId}`);
      return { ok: false, motivo: 'graph_recusou', definitivo: true };
    }
    return { ok: true, bytes };
  }

  /**
   * `criar_video` (D-A7-132): devolve o número da tarefa na hora; o vídeo sai pelo `consultarVideo`. A mesma `chave` devolve
   * a mesma tarefa (o worker que reinicia não pede outra, nem gasta de novo).
   */
  async pedirVideo(p: { tenantId: string; descricao: string; proporcao: '9:16'; segundos: number; chave: string }): Promise<{ ok: true; tarefa: string } | ({ ok: false } & FalhaDaCriacaoNoGraph)> {
    const quem = { tenantId: p.tenantId, userId: null };
    const l = await this.ligacaoDaCriacao(p.tenantId, 'video');
    if (!l.ok) return { ok: false, motivo: l.motivo === 'sem_permissao' ? 'graph_sem_permissao' : 'graph_desligado', definitivo: true };
    let r: unknown;
    try {
      r = await this.clienteMcp(l.segredo, PRAZO_DA_LEITURA_MS * 2, [PERMISSAO_CRIAR_VIDEO]).chamar(FERRAMENTA_CRIAR_VIDEO, {
        descricao: p.descricao.slice(0, 2000),
        duracaoSegundos: p.segundos,
        proporcao: p.proporcao,
        chaveIdempotencia: p.chave,
      });
    } catch (e) {
      const f = falhaDaCriacao(e, p.segundos);
      if (f.ligacaoDesfeita) await this.marcarDesfeita(quem, l.ligacaoId);
      this.logger.warn(`criar_video não deu na empresa ${p.tenantId} (${f.motivo})`);
      return { ok: false, ...f };
    }
    await this.marcarUso(quem, l.ligacaoId);
    const tarefa = tarefaDoPedido(r);
    if (!tarefa) {
      this.logger.error(`criar_video respondeu sem o número da tarefa na empresa ${p.tenantId}`);
      return { ok: false, motivo: 'graph_fora', definitivo: false };
    }
    return { ok: true, tarefa };
  }

  /** `consultar_criacao`: como está a tarefa do vídeo (processando, erro com o motivo, ou pronto com o link de 24 horas). */
  async consultarVideo(p: { tenantId: string; tarefa: string }): Promise<TarefaDoGraph | ({ situacao: 'falhou' } & FalhaDaCriacaoNoGraph)> {
    const quem = { tenantId: p.tenantId, userId: null };
    const l = await this.ligacaoDaCriacao(p.tenantId, 'video');
    if (!l.ok) return { situacao: 'falhou', motivo: l.motivo === 'sem_permissao' ? 'graph_sem_permissao' : 'graph_desligado', definitivo: true };
    try {
      const r = await this.clienteMcp(l.segredo, PRAZO_DA_LEITURA_MS, [PERMISSAO_CRIAR_VIDEO]).chamar(FERRAMENTA_CONSULTAR_CRIACAO, { tarefa: p.tarefa }, { leitura: true });
      return lerTarefaDoGraph(r);
    } catch (e) {
      const f = falhaDaCriacao(e);
      if (f.ligacaoDesfeita) await this.marcarDesfeita(quem, l.ligacaoId);
      return { situacao: 'falhou', ...f };
    }
  }

  /**
   * Baixa o MP4 pronto pelo link do Graph (D-A7-132): só da origem do Graph, sem redirecionamento, até 16 MB, lido em
   * pedaços com o teto conferido ANTES de crescer. Nulo quando o arquivo não serve (a pessoa vê o motivo no item).
   */
  baixarVideo(link: string): Promise<Buffer | null> {
    return baixarVideoDoGraph(this.buscarNoGraph, link, (motivo) => this.logger.warn(`o vídeo do DMS Graph não baixou (${motivo})`));
  }

  private async marcarDesfeita(quem: Quem, ligacaoId: string): Promise<void> {
    await naTransacaoDaEmpresa(this.banco(), quem, () =>
      currentTx().execute(sql`
        update liame.dms_graph_link set revoked_at = clock_timestamp(), revoked_source = 'graph', revoked_by = 'DMS Graph'
         where id = ${ligacaoId} and revoked_at is null`),
    );
  }

  private async auditar(auth: AuthContext, acao: string, recurso: string, id: string, after: Record<string, unknown>): Promise<void> {
    await writeAudit(currentTx(), {
      tenantId: auth.tenantId!,
      actorType: actorTypeOf(auth),
      actorId: auth.userId,
      actorLabel: actorLabel(auth),
      actorRole: auth.roleKey,
      action: acao,
      resourceType: recurso,
      resourceId: id,
      before: null,
      after,
      traceId: activeTraceId(),
      origin: 'api',
    });
  }

  /** A empresa sem CNPJ informa uma vez: a conta dela no Graph nasce por ele. Quem já tem não troca por aqui. */
  async salvarCnpj(auth: AuthContext, cnpj: string): Promise<void> {
    const quem = quemPede(auth);
    await this.exigirLigada(quem);
    if (!cnpjComDigitosCertos(cnpj)) throw new AppProblem(422, 'cnpj-invalido', 'CNPJ inválido', 'Confira o CNPJ: os dígitos verificadores não batem.');
    await naTransacaoDaEmpresa(this.banco(), quem, async () => {
      const r = await currentTx().execute<{ id: string }>(sql`
        update liame.organization set cnpj = ${cnpj} where id = ${quem.tenantId} and cnpj is null returning id`);
      if (!r.rows[0]) throw new AppProblem(409, 'cnpj-ja-informado', 'CNPJ já informado', 'Esta empresa já tem CNPJ. Para trocar, fale com o suporte.');
      await this.auditar(auth, ACAO_CNPJ, 'organization', quem.tenantId, { cnpj_informado: true });
    });
  }

  /** "Conectar ao DMS Graph": abre o pedido lá e devolve a página. Toda recusa vem antes de gravar. */
  async iniciar(auth: AuthContext): Promise<DmsGraphStartResponse> {
    const quem = quemPede(auth);
    await this.exigirLigada(quem);
    const dmsId = this.dmsId();
    const org = await naTransacaoDaEmpresa(this.banco(), quem, async () => {
      const r = await currentTx().execute<{ name: string; cnpj: string | null }>(sql`select name, cnpj from liame.organization where id = ${quem.tenantId}`);
      return r.rows[0] ?? null;
    });
    if (!org) throw new AppProblem(404, 'nao-encontrado', 'Não encontramos', 'Empresa não encontrada.');
    if (!/^\d{14}$/.test(org.cnpj ?? '')) {
      throw new AppProblem(422, 'cnpj-faltando', 'Falta o CNPJ', 'Informe o CNPJ da empresa antes de conectar: a conta dela no DMS Graph nasce pelo CNPJ.');
    }
    const p = gerarPedido();
    // Com a criação ligada, o clique pede também criar (D-A7-130). Na empresa já conectada, é o "pedir mais" do Graph
    // ("Liberar criar imagem e vídeo"): a mesma ligação fica com o conjunto novo. Lida UMA vez: o `scope` do pedido e o
    // token do DMS ID levam o mesmo conjunto (o Graph confere que o token tem tudo o que o pedido pede).
    const comCriacao = await this.criacaoNaEmpresa(quem);
    const r = await this.chamarOClique(
      '/v1/dms-id/autorizacao/pedido',
      corpoDoPedido({
        aplicativo: dmsId.aplicativo,
        volta: this.volta,
        estado: p.estado,
        desafio: p.desafio,
        tenantId: quem.tenantId,
        empresaNome: org.name,
        cnpj: org.cnpj!,
        email: auth.email,
        comCriacao,
      }),
      {},
      'POST',
      permissoesDoPedido(comCriacao),
    );
    const numero = r.corpo?.request_uri;
    if (r.status < 200 || r.status >= 300 || !formatoDoNumero(numero)) {
      const faltam = r.faltam.length ? ` — faltam no token do DMS ID: ${r.faltam.join(' ').slice(0, 120)}` : '';
      this.logger.error(`o DMS Graph recusou o pedido da empresa ${quem.tenantId} (${r.status}): ${String(r.corpo?.type ?? r.corpo?.title ?? '').slice(0, 120)}${faltam}`);
      if (r.status === 503) throw new AppProblem(503, 'graph-indisponivel', 'Ligações pausadas', 'O DMS Graph pausou novas ligações por enquanto. Tente de novo mais tarde.');
      throw new AppProblem(503, 'graph-indisponivel', 'Conexão indisponível', 'O DMS Graph não aceitou abrir a conexão agora. Fale com o suporte.');
    }
    await naTransacaoDaEmpresa(this.banco(), quem, async () => {
      const tx = currentTx();
      const id = uuidv7();
      const cifrado = await this.vault.encryptForTenant(tx, quem.tenantId, `dms_graph_pkce:${id}`, p.verificador);
      await tx.execute(sql`
        insert into liame.dms_graph_request (id, tenant_id, user_id, state_hash, verifier_enc, expires_at)
        values (${id}, ${quem.tenantId}, ${quem.userId}, ${p.estadoHash}, ${cifrado}, ${new Date(Date.now() + VALIDADE_DO_PEDIDO_MS).toISOString()}::timestamptz)`);
      // Os pedidos velhos da empresa saem aqui (não há rotina para eles).
      await tx.execute(sql`delete from liame.dms_graph_request where tenant_id = ${quem.tenantId} and expires_at < now() - interval '1 day'`);
    });
    return { authorize_url: urlDaPagina(r.corpo?.authorization_endpoint, this.origem, dmsId.aplicativo, numero) };
  }

  /** A volta do Graph: gasta o pedido (uma vez, de quem começou), troca o código e grava a ligação. */
  async concluir(auth: AuthContext, q: DmsGraphCallbackRequest): Promise<DmsGraphCallbackResponse> {
    const quem = quemPede(auth);
    await this.exigirLigada(quem);
    const v = conferirVolta(q, this.origem);
    if (v.tipo === 'invalida') throw new AppProblem(400, 'volta-invalida', 'Não deu para concluir', `Não deu para concluir: ${v.motivo}. ${comece}`);
    const verificador = await naTransacaoDaEmpresa(this.banco(), quem, async () => {
      const tx = currentTx();
      const r = await tx.execute<{ id: string; verifier_enc: string }>(sql`
        update liame.dms_graph_request set used_at = now()
         where state_hash = ${hashDoEstado(v.estado)} and tenant_id = ${quem.tenantId} and user_id = ${quem.userId}
           and used_at is null and expires_at > now()
         returning id, verifier_enc`);
      const p = r.rows[0];
      return p ? this.vault.decryptForTenant(tx, quem.tenantId, `dms_graph_pkce:${p.id}`, p.verifier_enc) : null;
    });
    if (!verificador) throw new AppProblem(400, 'pedido-vencido', 'Pedido vencido', `Este pedido de conexão já foi usado, venceu ou foi aberto por outra pessoa. ${comece}`);
    if (v.tipo === 'recusa') {
      if (v.recusou) return { connected: false, account_name: null };
      throw new AppProblem(400, 'volta-invalida', 'Não deu para concluir', `O DMS Graph não reconheceu o pedido de conexão. ${comece}`);
    }
    const r = await this.chamarOClique('/v1/dms-id/autorizacao/token', {
      grant_type: 'authorization_code',
      client_id: this.dmsId().aplicativo,
      code: v.codigo,
      redirect_uri: this.volta,
      code_verifier: verificador,
    });
    if (r.status !== 200) {
      this.logger.error(`a troca do código da empresa ${quem.tenantId} foi recusada pelo DMS Graph (${r.status})`);
      throw new AppProblem(400, 'volta-invalida', 'Não deu para concluir', `O DMS Graph não aceitou concluir a conexão. ${comece}`);
    }
    const lg = ligacaoDaTroca(r.corpo);
    if (!lg) {
      this.logger.error(`a troca do código da empresa ${quem.tenantId} veio sem a ligação esperada: nada foi guardado`);
      throw new AppProblem(503, 'graph-indisponivel', 'Conexão incompleta', 'O DMS Graph respondeu sem a permissão de editar foto. Nada foi guardado; fale com o suporte.');
    }
    await naTransacaoDaEmpresa(this.banco(), quem, async () => {
      const tx = currentTx();
      // Duas voltas ao mesmo tempo: uma de cada vez, sem travar o que referencia a empresa.
      await tx.execute(sql`select 1 from liame.organization where id = ${quem.tenantId} for no key update`);
      const antigas = await tx.execute<{ secret_id: string | null }>(sql`
        update liame.dms_graph_link set revoked_at = clock_timestamp(), revoked_source = 'troca', revoked_by = ${auth.name.slice(0, 160)}
         where tenant_id = ${quem.tenantId} and revoked_at is null returning secret_id`);
      for (const a of antigas.rows) if (a.secret_id) await this.vault.revokeSecret(tx, a.secret_id);
      const id = uuidv7();
      const secretId = await this.vault.putSecret(tx, { tenantId: quem.tenantId, purpose: 'dms_graph_ligacao', plaintext: lg.ligacao });
      await tx.execute(sql`
        insert into liame.dms_graph_link (id, tenant_id, secret_id, prefix, graph_account_id, graph_account_name, permissions, created_by, created_by_name)
        values (${id}, ${quem.tenantId}, ${secretId}, ${lg.prefixo}, ${lg.contaId}, ${lg.contaNome},
                string_to_array(${lg.permissoes.join(' ')}, ' '), ${quem.userId}, ${auth.name.slice(0, 160)})`);
      await this.auditar(auth, ACAO_LIGOU, 'dms_graph_link', id, { conta: lg.contaNome, permissoes: lg.permissoes, prefixo: lg.prefixo });
    });
    return { connected: true, account_name: lg.contaNome };
  }

  /** Desliga aqui na hora e avisa o Graph; falha lá não segura o desligar. Repetir não dá erro. */
  async desligar(auth: AuthContext): Promise<{ disconnected: boolean }> {
    const quem = quemPede(auth);
    const segredo = await naTransacaoDaEmpresa(this.banco(), quem, async () => {
      const tx = currentTx();
      const r = await tx.execute<{ id: string; secret_id: string | null; prefix: string }>(sql`
        update liame.dms_graph_link set revoked_at = clock_timestamp(), revoked_source = 'pessoa', revoked_by = ${auth.name.slice(0, 160)}
         where tenant_id = ${quem.tenantId} and revoked_at is null returning id, secret_id, prefix`);
      const l = r.rows[0];
      if (!l) return { achou: false, valor: null as string | null };
      const valor = l.secret_id ? await this.vault.readSecret(tx, l.secret_id) : null;
      if (l.secret_id) await this.vault.revokeSecret(tx, l.secret_id);
      await this.auditar(auth, ACAO_DESLIGOU, 'dms_graph_link', l.id, { prefixo: l.prefix });
      return { achou: true, valor };
    });
    if (!segredo.achou) return { disconnected: false };
    if (segredo.valor && this.config.dmsId) {
      try {
        const r = await this.chamarOClique('/v1/dms-id/ligacao', null, { 'dms-ligacao': segredo.valor }, 'DELETE');
        if (r.status >= 300 && r.status !== 401) this.logger.warn(`o DMS Graph não confirmou o desligar (${r.status})`);
      } catch (e) {
        this.logger.warn(`avisar o DMS Graph do desligar falhou (${e instanceof Error ? e.message : 'erro'}); aqui já está desligada`);
      }
    }
    return { disconnected: true };
  }

  /**
   * Edita a foto: uma PRÉVIA, que só vira foto com a conferência da pessoa. A mesma `key` não gasta de novo (o Graph
   * devolve o resultado guardado); "Fazer outra versão" manda outra. A original não muda.
   */
  async editar(auth: AuthContext, fotoId: string, body: CreateBrandPhotoEditRequest): Promise<BrandPhotoEditPreview> {
    const quem = quemPede(auth);
    await this.exigirLigada(quem);
    if (!this.armazem.disponivel) throw new AppProblem(503, 'fotos-indisponiveis', 'Fotos indisponíveis', 'O armazenamento das fotos não está configurado. Tente mais tarde.');
    const opcoes = { light: body.light, background: body.background, framing: body.framing };
    // O pedido escrito vai ao DMS Graph e ao Google: o telefone, o e-mail, o CPF, o CNPJ e o CEP saem antes, como de todo
    // texto que vai a um modelo (Política 7.1; ERR-323). A instrução e o pedido gravado levam a marca no lugar do dado,
    // cortados no limite: a marca do e-mail curto ("a@b.co" vira "[email]") alonga o texto, e o banco recusaria o pedido
    // maior DEPOIS de o Graph já ter editado a foto (a franquia gasta e o erro na tela). O corte conta em unidades UTF-16,
    // como o contrato e o banco: o emoji que ficaria partido no limite sai inteiro, sem a metade solta (ERR-327).
    const escrito = pedidoLimpo(body.prompt);
    const pedido =
      escrito === null
        ? null
        : limparTexto(escrito)
            .texto.slice(0, FOTO_EDICAO_PEDIDO_MAX)
            .replace(/[\uD800-\uDBFF]$/, '')
            .trim() || null;
    if (!temPedidoDeEdicao(opcoes, pedido)) throw new AppProblem(400, 'edicao-vazia', 'Diga o que melhorar', 'Escolha a luz, o fundo, o enquadramento ou escreva um pedido.');
    // A regra do pedido lê o texto pelo `pedidoLimpo`, a mesma função que a tela usa (V74; ERR-327), ANTES de tirar o dado
    // pessoal: no texto já sem o dado, a marca tira o ponto que separava o verbo da comida ("a@b.co" vira "[email]") e
    // traz a palavra "removido" ("code=[removido]"), e o servidor recusaria o que a tela deixou passar (ERR-323).
    if (escrito) {
      const p = problemaDoPedidoDaFoto(escrito);
      if (p) throw new AppProblem(422, p.code, 'Este pedido não pode ir', p.frase);
    }
    const lig = await this.ligacaoViva(quem);
    if (!lig?.segredo) throw new AppProblem(409, 'graph-desligado', 'DMS Graph desconectado', 'Conecte o DMS Graph em Contas conectadas para editar a foto.');
    if (!lig.permissions.includes(PERMISSAO_EDITAR)) throw new AppProblem(409, 'graph-sem-permissao', 'Edição não liberada', 'A ligação com o DMS Graph não tem a edição de foto. Conecte de novo em Contas conectadas.');

    const origem = await naTransacaoDaEmpresa(this.banco(), quem, async () => {
      const r = await currentTx().execute<{ id: string; brand_id: string; object_key: string; kind: string; product: string | null; description: string; edited_at: Date | null; bytes: number }>(sql`
        select id, brand_id, object_key, kind, product, description, edited_at, bytes from liame.brand_photo
         where id = ${fotoId} and status = 'pronta' and removed_at is null`);
      return r.rows[0] ?? null;
    });
    if (!origem) throw new AppProblem(404, 'foto-nao-encontrada', 'Não encontramos', 'Esta foto não está mais aqui.');
    if (origem.kind !== 'foto_produto') throw new AppProblem(422, 'foto-recusada', 'Só fotos', 'Só dá para editar foto, não vídeo.');
    if (origem.edited_at) throw new AppProblem(422, 'foto-ja-editada', 'Esta foto já foi editada', 'Para editar de novo, abra a foto original.');
    if (Number(origem.bytes) > FOTO_MAX_BYTES) throw new AppProblem(422, 'foto-recusada', 'Foto grande demais', 'A edição aceita foto de até 5 MB.');

    const arquivo = await this.armazem.ler(origem.object_key);
    let bytes: Buffer;
    let quota: DmsGraphQuota | null;
    try {
      const r = await this.clienteMcp(lig.segredo, PRAZO_DA_EDICAO_MS).chamar<{ mimeType?: unknown; imagemBase64?: unknown; franquia?: unknown }>(FERRAMENTA_EDITAR, {
        fotos: [{ mimeType: 'image/jpeg', arquivoBase64: arquivo.toString('base64') }],
        instrucao: instrucaoDaEdicao(opcoes, pedido),
        proporcao: opcoes.framing,
        // O 2K: no 1K, a foto em 9:16 fica abaixo do mínimo do Liame, e a quadrada abaixo do que o Instagram mostra.
        tamanho: '2K',
        formato: 'jpeg',
        chaveIdempotencia: montarChaveIdempotencia('liame-editar-foto', quem.tenantId, fotoId, body.key),
      });
      const base64 = typeof r?.imagemBase64 === 'string' ? r.imagemBase64 : '';
      bytes = Buffer.from(base64, 'base64');
      if ((r?.mimeType !== 'image/jpeg' && r?.mimeType !== 'image/png') || !bytes.length || bytes.length > RESULTADO_MAX_BYTES) {
        this.logger.warn('o DMS Graph respondeu fora do formato em editar_imagem');
        throw new AppProblem(503, 'graph-indisponivel', 'DMS Graph indisponível', 'O DMS Graph respondeu de um jeito inesperado. Tente de novo em instantes.');
      }
      quota = franquiaDe(r.franquia);
    } catch (e) {
      if (e instanceof AppProblem) throw e;
      const f = falhaDoGraph(e);
      this.logger.warn(`o DMS Graph não editou a foto da empresa ${quem.tenantId} (${f.code})`);
      if (f.ligacaoDesfeita) await this.marcarDesfeita(quem, lig.id);
      throw new AppProblem(f.status, f.code, f.title, f.detail);
    }

    let foto;
    try {
      foto = await processarFoto(bytes);
    } catch (e) {
      if (e instanceof RecusaDaFoto) throw new AppProblem(422, 'foto-recusada', 'Não deu para usar o resultado', 'O resultado saiu fora do tamanho aceito. Tente outro enquadramento.');
      throw e;
    }
    const expira = new Date(Date.now() + VALIDADE_DO_ENDERECO_S * 1000);
    const repetida = await naTransacaoDaEmpresa(this.banco(), quem, async () => {
      const r = await currentTx().execute<{ id: string; status: string; object_key: string; width: number; height: number; bytes: number; edit_prompt: string | null }>(sql`
        select id, status, object_key, width, height, bytes, edit_prompt from liame.brand_photo
         where brand_id = ${origem.brand_id} and sha256 = ${foto.sha256} and removed_at is null`);
      return r.rows[0] ?? null;
    });
    if (repetida) {
      // A mesma `key` de novo: a prévia que já existe; o que já foi guardado não vira outra. O pedido é o gravado nela.
      if (repetida.status === 'pronta') throw new AppProblem(409, 'foto-repetida', 'Essa versão já está em Fotos', 'Essa versão já está em Fotos.');
      return {
        id: repetida.id,
        source_id: fotoId,
        url: await this.armazem.enderecoDeLeitura(repetida.object_key, VALIDADE_DO_ENDERECO_S),
        width: repetida.width,
        height: repetida.height,
        bytes: repetida.bytes,
        urls_expire_at: expira.toISOString(),
        quota,
        prompt: repetida.edit_prompt,
      };
    }
    const id = uuidv7();
    const chave = chaveDaFoto(quem.tenantId, origem.brand_id, id);
    await naTransacaoDaEmpresa(this.banco(), quem, () =>
      currentTx().execute(sql`
        insert into liame.brand_photo (id, tenant_id, brand_id, status, object_key, sha256, bytes, width, height, product, description, uploaded_by,
                                       edited_at, edited_from_id, edited_by, edit_options, edit_prompt)
        values (${id}, ${quem.tenantId}, ${origem.brand_id}, 'enviando', ${chave}, ${foto.sha256}, ${foto.copia.bytes.length}, ${foto.copia.largura}, ${foto.copia.altura},
                ${origem.product}, ${origem.description}, ${quem.userId}, now(), ${fotoId}, ${quem.userId}, ${JSON.stringify(opcoes)}::jsonb, ${pedido})`),
    );
    await this.armazem.gravar(chave, foto.copia.bytes);
    await this.armazem.gravar(chaveDaMiniatura(chave), foto.miniatura.bytes);
    await naTransacaoDaEmpresa(this.banco(), quem, () =>
      currentTx().execute(sql`update liame.dms_graph_link set last_used_at = now() where id = ${lig.id} and revoked_at is null`),
    );
    return {
      id,
      source_id: fotoId,
      url: await this.armazem.enderecoDeLeitura(chave, VALIDADE_DO_ENDERECO_S),
      width: foto.copia.largura,
      height: foto.copia.altura,
      bytes: foto.copia.bytes.length,
      urls_expire_at: expira.toISOString(),
      quota,
      // O que foi ao Graph e ficou gravado: a prévia mostra este, o mesmo que quem aprova vai ver (ERR-327).
      prompt: pedido,
    };
  }

  /** A pessoa conferiu: a prévia vira uma foto nova em Fotos. Uma vez só. */
  async guardar(auth: AuthContext, edicaoId: string): Promise<BrandPhoto> {
    const quem = quemPede(auth);
    await this.exigirLigada(quem);
    return naTransacaoDaEmpresa(this.banco(), quem, async () => {
      const tx = currentTx();
      const r = await tx.execute<{ id: string; brand_id: string; edited_from_id: string | null; edit_options: unknown }>(sql`
        update liame.brand_photo
           set status = 'pronta', edit_confirmed_at = now(), edit_confirmed_by = ${quem.userId}, updated_at = now()
         where id = ${edicaoId} and status = 'enviando' and edited_at is not null and removed_at is null
         returning id, brand_id, edited_from_id, edit_options`);
      const l = r.rows[0];
      if (!l) throw new AppProblem(409, 'edicao-vencida', 'Esta prévia venceu', 'Esta prévia não está mais disponível. Faça a edição de novo.');
      await this.auditar(auth, ACAO_EDITOU, RECURSO, l.id, { brand_id: l.brand_id, original: l.edited_from_id, opcoes: l.edit_options, conferida: true });
      return this.fotos.fotoNaTransacao(l.id);
    });
  }

  /**
   * O DMS Graph pronto para editar pelo plano, sem gasto nenhum: a função, o armazenamento, a ligação viva, a permissão de
   * editar e a franquia de agora (lida pela ferramenta de capacidades, que não cobra). A rotina da IA no material confere
   * ANTES de pedir a receita ao Criativo, para não gastar IA numa foto que o Graph não vai editar; a edição confere tudo de
   * novo (a franquia pode acabar no meio).
   */
  async prontoParaEditarPeloPlano(tenantId: string): Promise<{ ok: true } | { ok: false; motivo: MotivoDaEdicaoDoPlano; definitivo: boolean }> {
    const quem = { tenantId, userId: null };
    if (!this.config.dmsId || !(await this.flags.isEnabled(FLAG_DMS_GRAPH_FOTOS, this.flags.context({ tenantId })))) return { ok: false, motivo: 'graph_desligado', definitivo: true };
    if (!this.armazem.disponivel) return { ok: false, motivo: 'armazem', definitivo: false };
    const lig = await this.ligacaoViva(quem);
    if (!lig?.segredo) return { ok: false, motivo: 'graph_desligado', definitivo: true };
    if (!lig.permissions.includes(PERMISSAO_EDITAR)) return { ok: false, motivo: 'graph_sem_permissao', definitivo: true };
    const agora = (await this.franquiaAgora(quem, lig.id, lig.segredo)).imagem;
    if (!agora) return { ok: false, motivo: 'graph_indisponivel', definitivo: false };
    if (agora.used >= agora.total) return { ok: false, motivo: 'franquia_acabou', definitivo: true };
    return { ok: true };
  }

  /**
   * A edição pedida pelo plano de conteúdo (PC15, parte 2; "Ajustes com IA"), sem pessoa: a rotina da IA no material
   * (`worker/midia-com-ia.service.ts`). A mesma ligação, a mesma ferramenta, a mesma instrução fixa e a mesma regra do
   * pedido da edição de foto. A franquia de imagem da empresa (dividida com o Regem) é lida ANTES do gasto: acabou, nada é
   * pedido. O resultado fica como prévia (`enviando`) e só vira foto de Fotos depois do Compliance da imagem
   * (`confirmarEdicaoDoPlano`); barrado, sai (`descartarEdicaoDoPlano`). Nunca lança pelo que o Graph recusa: devolve o
   * motivo, e a rotina grava no item (nada cai calado).
   */
  async editarPeloPlano(alvo: { tenantId: string; fotoId: string; opcoes: FotoEdicaoOpcoes; pedido: string | null; chave: string }): Promise<EdicaoDoPlano> {
    const quem = { tenantId: alvo.tenantId, userId: null };
    if (!this.config.dmsId || !(await this.flags.isEnabled(FLAG_DMS_GRAPH_FOTOS, this.flags.context({ tenantId: alvo.tenantId })))) return { ok: false, motivo: 'graph_desligado', definitivo: true };
    if (!this.armazem.disponivel) return { ok: false, motivo: 'armazem', definitivo: false };
    if (alvo.pedido && problemaDoPedidoDaFoto(alvo.pedido)) return { ok: false, motivo: 'pedido_recusado', definitivo: true };
    const lig = await this.ligacaoViva(quem);
    if (!lig?.segredo) return { ok: false, motivo: 'graph_desligado', definitivo: true };
    if (!lig.permissions.includes(PERMISSAO_EDITAR)) return { ok: false, motivo: 'graph_sem_permissao', definitivo: true };

    const origem = await naTransacaoDaEmpresa(this.banco(), quem, async () => {
      const r = await currentTx().execute<{ id: string; brand_id: string; object_key: string; kind: string; product: string | null; description: string; edited_at: Date | null; bytes: number }>(sql`
        select id, brand_id, object_key, kind, product, description, edited_at, bytes from liame.brand_photo
         where id = ${alvo.fotoId} and tenant_id = ${alvo.tenantId} and status = 'pronta' and removed_at is null`);
      return r.rows[0] ?? null;
    });
    if (!origem || origem.kind !== 'foto_produto' || origem.edited_at || Number(origem.bytes) > FOTO_MAX_BYTES) return { ok: false, motivo: 'foto_recusada', definitivo: true };

    // A franquia antes do gasto: sem leitura agora, tenta mais tarde; acabou (ou ainda não liberada), nada é pedido.
    const antes = (await this.franquiaAgora(quem, lig.id, lig.segredo)).imagem;
    if (!antes) return { ok: false, motivo: 'graph_indisponivel', definitivo: false };
    if (antes.used >= antes.total) return { ok: false, motivo: 'franquia_acabou', definitivo: true, quota: antes };

    const arquivo = await this.armazem.ler(origem.object_key);
    let bytes: Buffer;
    let quota: DmsGraphQuota | null;
    try {
      const r = await this.clienteMcp(lig.segredo, PRAZO_DA_EDICAO_MS).chamar<{ mimeType?: unknown; imagemBase64?: unknown; franquia?: unknown }>(FERRAMENTA_EDITAR, {
        fotos: [{ mimeType: 'image/jpeg', arquivoBase64: arquivo.toString('base64') }],
        instrucao: instrucaoDaEdicao(alvo.opcoes, alvo.pedido),
        proporcao: alvo.opcoes.framing,
        tamanho: '2K',
        formato: 'jpeg',
        chaveIdempotencia: montarChaveIdempotencia('liame-plano-midia', alvo.tenantId, alvo.fotoId, alvo.chave),
      });
      const base64 = typeof r?.imagemBase64 === 'string' ? r.imagemBase64 : '';
      bytes = Buffer.from(base64, 'base64');
      if ((r?.mimeType !== 'image/jpeg' && r?.mimeType !== 'image/png') || !bytes.length || bytes.length > RESULTADO_MAX_BYTES) {
        this.logger.warn('o DMS Graph respondeu fora do formato em editar_imagem (plano)');
        return { ok: false, motivo: 'graph_indisponivel', definitivo: false };
      }
      quota = franquiaDe(r.franquia);
    } catch (e) {
      const f = falhaDoGraph(e);
      this.logger.warn(`o DMS Graph não editou a foto do plano da empresa ${alvo.tenantId} (${f.code})`);
      if (f.ligacaoDesfeita) await this.marcarDesfeita(quem, lig.id);
      if (f.code === 'franquia-esgotada' || f.code === 'franquia-sem-liberar') return { ok: false, motivo: 'franquia_acabou', definitivo: true };
      if (f.ligacaoDesfeita) return { ok: false, motivo: 'graph_desligado', definitivo: true };
      // A recusa da foto (o Google não edita, por exemplo, a foto com pessoa reconhecível; o Graph não aceita o parâmetro) e a
      // da permissão não passam com o tempo: param de vez, com o motivo, sem mandar a foto de novo nem pedir outra receita ao
      // Criativo. Só o que pode passar (a rede, o Graph fora do ar, o limite de chamadas) volta à fila (ERR-319; ERR-308).
      if (f.code === 'foto-recusada') return { ok: false, motivo: 'foto_recusada', definitivo: true };
      if (f.code === 'graph-sem-permissao') return { ok: false, motivo: 'graph_sem_permissao', definitivo: true };
      return { ok: false, motivo: 'graph_indisponivel', definitivo: false };
    }

    let foto;
    try {
      foto = await processarFoto(bytes);
    } catch (e) {
      if (e instanceof RecusaDaFoto) return { ok: false, motivo: 'resultado_recusado', definitivo: true };
      throw e;
    }
    // A mesma chave de novo (o worker caiu depois do Graph): a prévia que já existe.
    const repetida = await naTransacaoDaEmpresa(this.banco(), quem, async () => {
      const r = await currentTx().execute<{ id: string; status: string }>(sql`
        select id, status from liame.brand_photo where brand_id = ${origem.brand_id} and sha256 = ${foto.sha256} and removed_at is null`);
      return r.rows[0] ?? null;
    });
    if (repetida) return { ok: true, id: repetida.id, jaPronta: repetida.status === 'pronta', jpeg: foto.copia.bytes, quota };
    const id = uuidv7();
    const chave = chaveDaFoto(alvo.tenantId, origem.brand_id, id);
    await naTransacaoDaEmpresa(this.banco(), quem, () =>
      currentTx().execute(sql`
        insert into liame.brand_photo (id, tenant_id, brand_id, status, object_key, sha256, bytes, width, height, product, description, uploaded_by,
                                       edited_at, edited_from_id, edited_by, edit_options, edit_prompt)
        values (${id}, ${alvo.tenantId}, ${origem.brand_id}, 'enviando', ${chave}, ${foto.sha256}, ${foto.copia.bytes.length}, ${foto.copia.largura}, ${foto.copia.altura},
                ${origem.product}, ${origem.description}, null, now(), ${alvo.fotoId}, null, ${JSON.stringify(alvo.opcoes)}::jsonb, ${alvo.pedido})`),
    );
    await this.armazem.gravar(chave, foto.copia.bytes);
    await this.armazem.gravar(chaveDaMiniatura(chave), foto.miniatura.bytes);
    await naTransacaoDaEmpresa(this.banco(), quem, () =>
      currentTx().execute(sql`update liame.dms_graph_link set last_used_at = now() where id = ${lig.id} and revoked_at is null`),
    );
    return { ok: true, id, jaPronta: false, jpeg: foto.copia.bytes, quota };
  }

  /**
   * O Compliance da imagem passou: a prévia do plano vira foto de Fotos. A conferência fica gravada como a do Compliance:
   * `edit_confirmed_at` com `edit_confirmed_by` nulo (nenhuma pessoa). A foto editada só fica pronta com a conferência
   * gravada (`brand_photo_edicao_conferida_check`, migration 0164); sem ela, a troca falhava e o item voltava à fila (ERR-291).
   */
  async confirmarEdicaoDoPlano(tx: Tx, tenantId: string, edicaoId: string): Promise<boolean> {
    const r = await tx.execute<{ id: string }>(sql`
      update liame.brand_photo set status = 'pronta', edit_confirmed_at = coalesce(edit_confirmed_at, now()), updated_at = now()
       where id = ${edicaoId} and tenant_id = ${tenantId} and edited_at is not null and removed_at is null and status in ('enviando', 'pronta')
       returning id`);
    return r.rows.length > 0;
  }

  /** O Compliance da imagem barrou (ou o item não serve mais): a prévia do plano sai. O arquivo sai pela rotina `fotos`. */
  async descartarEdicaoDoPlano(tx: Tx, tenantId: string, edicaoId: string): Promise<void> {
    await tx.execute(sql`
      update liame.brand_photo set removed_at = now(), updated_at = now()
       where id = ${edicaoId} and tenant_id = ${tenantId} and status = 'enviando' and edited_at is not null and removed_at is null`);
  }

  /** Descarta a prévia. O arquivo sai pela rotina `fotos`. Repetir não dá erro. */
  async descartar(auth: AuthContext, edicaoId: string): Promise<void> {
    const quem = quemPede(auth);
    await naTransacaoDaEmpresa(this.banco(), quem, () =>
      currentTx().execute(sql`
        update liame.brand_photo set removed_at = now(), removed_by = ${quem.userId}, updated_at = now()
         where id = ${edicaoId} and status = 'enviando' and edited_at is not null and removed_at is null`),
    );
  }
}

/** Os dois dígitos verificadores do CNPJ (módulo 11). Todos iguais não vale. */
export function cnpjComDigitosCertos(cnpj: string): boolean {
  if (!/^\d{14}$/.test(cnpj) || /^(\d)\1{13}$/.test(cnpj)) return false;
  const digito = (base: string): number => {
    let soma = 0;
    let peso = base.length - 7;
    for (const c of base) {
      soma += Number(c) * peso;
      peso = peso === 2 ? 9 : peso - 1;
    }
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  const d1 = digito(cnpj.slice(0, 12));
  const d2 = digito(cnpj.slice(0, 12) + d1);
  return cnpj.endsWith(`${d1}${d2}`);
}
