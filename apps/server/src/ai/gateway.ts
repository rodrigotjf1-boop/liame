import { type Database, type Tx, uuidv7, withContext } from '@liame/database';
import type { AiKeyProvider } from '@liame/contracts';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { SpanStatusCode, trace } from '@opentelemetry/api';
import { APICallError, dynamicTool, generateText, type LanguageModel, type LanguageModelUsage, type ModelMessage, NoObjectGeneratedError, Output, RetryError, type ToolSet } from 'ai';
import { sql } from 'drizzle-orm';
import type { z } from 'zod';
import { tetoDoDia, tetoDoMes } from '../cobranca/franquia.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DATABASE } from '../database/database.module.js';
import { FlagService } from '../flags/flag.service.js';
import { KillSwitchService } from '../kill-switch/kill-switch.service.js';
import { ChavesDaEmpresa, classificarFalha, DERRUBA_A_CHAVE, type FalhaDaChave, gravarAviso } from './chave-da-empresa.js';
import { FLAG_DA_ESCOLHA_DE_MODELO } from './escolha-de-modelo.js';
import { paraGuardar, problemaDasImagens } from './imagens.js';
import { type Esforco, ModelosIa } from './modelos.js';
import { custoMicros, type LinhaDoPreco, type PrecoModelo, precoDaLinha, type TokensUsados, tokensDe } from './precos.js';
import { limparJson, limparTexto } from './sanitizar.js';
import { faixaDoTeto, type Gasto, situacaoDoTeto, virouDeFaixa } from './teto.js';

// AI Gateway (ADR-006, `ai-architecture.md` §2): o único caminho até um modelo. Em toda chamada:
// flag `ia` da empresa → trava (kill switch do provider `ai`) → rota ativa da tarefa → limite por pessoa
// → teto de custo → remoção de dado pessoal → modelo (com reserva só da rota) → custo → `ai_usage`.
// Nada disso roda dentro da transação da requisição: a chamada ao modelo leva segundos, e o custo
// precisa ficar gravado mesmo que a requisição desista. Com ferramentas (`agent`), o laço é daqui: uma
// chamada ao modelo por rodada, o teto conferido de novo a cada uma e cada rodada registrada.
//
// Quem monta o contexto manda os números já formatados ("R$ 1.250,00", "12.500 cliques"): número cru
// de 10 dígitos ou mais parece telefone ou CPF e sai na limpeza (`pii_removed` mostra quando aconteceu).
//
// O `stream` do plano (I10) é este laço com aviso de cada passo e com "Parar": a resposta só aparece depois
// da conferência (A3-5), então o que corre em tempo real são as leituras, não os tokens. Parar não corta a
// chamada que já está no fornecedor (o custo dela existe e precisa ser registrado, A3-2): impede a rodada
// seguinte e qualquer ferramenta que ainda não rodou.

export type AiErrorCode = 'desligada' | 'entrada-grande' | 'travada' | 'sem-rota' | 'limite-usuario' | 'teto' | 'indisponivel' | 'parada';

/**
 * Tamanho máximo da entrada (instruções + mensagens), em caracteres. O teto de custo é conferido antes
 * da chamada: sem este limite, um pedido só (contexto de um milhão de tokens) passaria do teto do dia.
 */
export const ENTRADA_MAXIMA = 200_000;

/** O que a tela precisa para dizer quando a IA volta: qual teto barrou e quando o limite da pessoa libera. */
export interface AiErrorDetail {
  /** No `teto`: o do dia ou o do mês. */
  teto?: 'dia' | 'mes';
  /** No `limite-usuario`: quando a chamada mais antiga da janela de uma hora sai dela. */
  voltaEm?: Date;
  /**
   * No `indisponivel` sem resposta: o modelo parou no limite de saída da rota (`resposta_cortada` em `ai_usage`). O mesmo
   * pedido cortaria de novo; quem pode pedir menos (o calendário por partes) divide o pedido em vez de repetir. Para quem
   * não olha este campo, continua um `indisponivel` como os outros.
   */
  cortada?: boolean;
  /** No `indisponivel` sem resposta: o que as tentativas deste pedido custaram (já registrado em `ai_usage`), em microdólares. */
  custoUsdMicros?: number;
  /**
   * A chave de IA da empresa (A7, W15b; D-A7-114): no `indisponivel`, ela caiu (`recusada` ou `sem_credito`) e a reserva
   * pelo Liame está desligada: nada passou calado para a chave do Liame, e a rotina espera o Dono resolver; no `teto`, o
   * teto próprio da chave chegou a 100% no mês (`teto`). Para quem não olha este campo, segue um `indisponivel` ou um
   * `teto` como os outros.
   */
  chaveDaEmpresa?: 'recusada' | 'sem_credito' | 'teto';
}

/** Toda falha da IA é esta. Quem chama cai no caminho sem IA: tela, aviso e relatório seguem (A3-6). */
export class AiError extends Error {
  constructor(
    readonly code: AiErrorCode,
    message: string,
    readonly detalhe: AiErrorDetail = {},
  ) {
    super(message);
    this.name = 'AiError';
  }
}

/**
 * Uma parte da mensagem: texto, ou uma imagem JPEG (só nas tarefas de `TAREFAS_COM_IMAGEM`, só na mensagem da pessoa). As
 * medidas são lidas do próprio JPEG; a imagem nunca vai para o registro de uso nem para o log.
 */
export type AiPart = { tipo: 'texto'; texto: string } | { tipo: 'imagem'; jpeg: Uint8Array };

export interface AiMessage {
  role: 'user' | 'assistant';
  /** O texto, ou as partes (texto e imagem) quando a tarefa manda imagem. */
  content: string | AiPart[];
}

/** O texto de uma mensagem (as partes de texto juntas), para o tamanho e para a limpeza. */
const textoDa = (m: AiMessage): string => (typeof m.content === 'string' ? m.content : m.content.flatMap((p) => (p.tipo === 'texto' ? [p.texto] : [])).join('\n'));
const imagensDa = (m: AiMessage): Array<Extract<AiPart, { tipo: 'imagem' }>> => (typeof m.content === 'string' ? [] : m.content.flatMap((p) => (p.tipo === 'imagem' ? [p] : [])));

export interface GenerateRequest {
  tenantId: string;
  brandId?: string | null;
  /** Quem pediu; nulo em rotina do sistema (relatório noturno). */
  userId?: string | null;
  /** De onde veio o pedido, para o custo por fluxo (ex.: `resultados.explicar`). */
  workflow: string;
  /** Tarefa: escolhe a rota de modelo (`ai_model_route`). */
  task: string;
  promptVersion?: string | null;
  /** As instruções da tarefa: o texto que é igual em todo pedido dela (o prompt registrado). */
  instructions: string;
  /**
   * O que muda a cada pedido e vem DEPOIS das instruções (a data, a marca, o dossiê). Separado por causa do cache de
   * prompt: no laço com ferramentas, o fornecedor guarda o começo do pedido (ferramentas + instruções), e o contexto
   * fica depois do ponto de cache. Sem ele, as instruções vão sozinhas.
   */
  context?: string | null;
  messages: AiMessage[];
}

export interface GenerateResult {
  /** Linha de `ai_usage` desta resposta. */
  usageId: string;
  text: string;
  servedBy: ServidoPor;
  provider: string;
  model: string;
  routeVersion: number;
  costUsdMicros: number;
  finishReason: string;
}

export interface StructuredRequest<T> extends GenerateRequest {
  schema: z.ZodType<T>;
}

export interface StructuredResult<T> extends Omit<GenerateResult, 'text'> {
  object: T;
}

/**
 * Ferramenta como o gateway a enxerga: já presa à empresa e à pessoa do pedido (quem monta a lista é o
 * registro de ferramentas, que confere a permissão e abre a transação da empresa). O gateway não conhece
 * permissão nem banco de negócio.
 */
export interface FerramentaIa {
  name: string;
  description: string;
  input: z.ZodType;
  executar(input: unknown): Promise<{ ok: true; valor: unknown } | { ok: false; erro: string }>;
}

/** Uma ferramenta pedida pelo modelo: quando começa e quando termina (é o "Lendo os resultados…" da tela). */
export interface PassoDaFerramenta {
  /** O id da chamada da ferramenta, igual no começo e no fim. */
  id: string;
  nome: string;
  /** Os parâmetros como o modelo mandou (validados pela ferramenta ao rodar). */
  input: unknown;
  fase: 'inicio' | 'fim';
  /** No fim: a ferramenta respondeu ou falhou. */
  ok?: boolean;
}

export interface AgentRequest extends GenerateRequest {
  ferramentas: FerramentaIa[];
  /** Quantas chamadas ao modelo o pedido pode fazer (cada rodada pode usar ferramentas). Padrão 6, no máximo 12. */
  maxRodadas?: number;
  /** A resposta final no formato do schema, com as ferramentas na mesma chamada; sem ele, texto livre. */
  schema?: z.ZodType<unknown>;
  /**
   * Pedido para parar (a pessoa tocou em "Parar" ou fechou a conversa): nenhuma rodada nova começa e nenhuma
   * ferramenta roda depois dele. A chamada que já está no fornecedor termina e é registrada. Termina em `parada`.
   */
  parar?: AbortSignal;
  /** Cada ferramenta que o modelo pede, ao começar e ao terminar. Erro aqui não interrompe o laço. */
  aoUsarFerramenta?: (passo: PassoDaFerramenta) => void;
}

export interface AgentResult extends GenerateResult {
  /** Com `schema`: a resposta no formato pedido; sem ele, nulo. */
  object: unknown;
  rodadas: number;
  ferramentas: Array<{ name: string; ok: boolean }>;
}

const RODADAS_PADRAO = 6;
const RODADAS_MAXIMO = 12;
/** Tamanho máximo do que uma ferramenta devolve ao modelo, em caracteres (a maior leitura de hoje fica abaixo de 20 mil). */
export const SAIDA_DA_FERRAMENTA_MAXIMA = 60_000;

type ServidoPor = 'principal' | 'reserva' | 'economico';

interface Candidato {
  provider: string;
  model: string;
  servedBy: ServidoPor;
}

type Rota = {
  version: number;
  /** A finalidade da tarefa (`conversa`, `analise`, `texto`…): é por ela que a empresa escolhe o modelo no Pro. */
  purpose: string;
  provider: string;
  model: string;
  effort: Esforco | null;
  max_output_tokens: number;
  timeout_ms: number;
  max_cost_usd_micros: string;
  fallback: Array<{ provider: string; model: string }>;
  economy_provider: string | null;
  economy_model: string | null;
};

/**
 * Por qual chave o pedido vai (A7, W15b; D-A7-113): a do Liame (na franquia; `reserva`: porque a da empresa caiu e o Dono
 * ligou "Usar a do Liame se a minha cair") ou a da empresa, com o teto próprio do mês.
 */
type Credencial =
  | { tipo: 'liame'; reserva: boolean }
  | { tipo: 'empresa'; id: string; provider: AiKeyProvider; chave: string; limite: bigint; gastoMes: bigint; mes: string; reserva: boolean };

/** O que cada linha de `ai_usage` grava da chave (migration 0198), sem o segredo. */
type ChaveDaLinha = { tipo: 'liame' | 'empresa'; id: string | null; reserva: boolean };
const chaveDaLinha = (c: Credencial): ChaveDaLinha => (c.tipo === 'empresa' ? { tipo: 'empresa', id: c.id, reserva: false } : { tipo: 'liame', id: null, reserva: c.reserva });
const DO_LIAME: Credencial = { tipo: 'liame', reserva: false };

type Preparo =
  | { barrado: 'travada' | 'sem-rota' | 'limite-usuario' | 'teto' | 'indisponivel'; detalhe?: AiErrorDetail }
  | {
      barrado: null;
      rota: Rota;
      gasto: Gasto;
      candidatos: Candidato[];
      precos: Map<string, PrecoModelo>;
      credencial: Credencial;
      /** Pela chave da empresa com a reserva ligada: os modelos do Liame, se a chave cair no meio do pedido. */
      doLiame: Candidato[];
    };

/** Qual teto barrou: o do mês, quando ele está cheio; senão, o do dia. */
const qualTeto = (g: Gasto): 'dia' | 'mes' => (g.gastoMes >= g.tetoMes ? 'mes' : 'dia');

interface Tentativa {
  id: string;
  candidato: Candidato;
  geo: 'us' | 'global' | null;
  tokens: TokensUsados;
  custo: bigint;
  latenciaMs: number;
  outcome: 'ok' | 'erro';
  errorCode: string | null;
  traceId: string | null;
  /** Quando a tentativa terminou (ms): a ordem das tentativas de um pedido fica no registro. */
  em: number;
  /** Ferramentas que o modelo pediu nesta chamada, e quantas falharam. */
  toolCalls: number;
  toolFailures: number;
  /** Por qual chave foi (W15b). */
  cred: ChaveDaLinha;
  /** Pela chave da empresa: a falha classificada pelo provedor (D-A7-114); nula no resto. */
  falha: FalhaDaChave | null;
}

interface Resposta {
  text: string;
  object: unknown;
  finishReason: string;
  /** O que o modelo escreveu e o resultado das ferramentas, do jeito que volta para ele na rodada seguinte. */
  mensagens: ModelMessage[];
}

interface Opcoes {
  schema: z.ZodType<unknown> | null;
  ferramentas: FerramentaIa[];
  maxRodadas: number;
  parar?: AbortSignal;
  aoUsarFerramenta?: (passo: PassoDaFerramenta) => void;
}

const SEM_TOKENS: TokensUsados = { input: 0, cacheRead: 0, cacheWrite: 0, output: 0, reasoning: 0 };
const chave = (provider: string, model: string) => `${provider}/${model}`;
const tracer = trace.getTracer('liame');

@Injectable()
export class AiGateway {
  private readonly logger = new Logger('ia');

  constructor(
    @Inject(DATABASE) private readonly database: Database | null,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly flags: FlagService,
    private readonly switches: KillSwitchService,
    private readonly modelos: ModelosIa,
    // A chave de IA da empresa (W15b). Sem ela (testes antigos que montam o gateway à mão), tudo vai pela do Liame.
    @Optional() private readonly chaves?: ChavesDaEmpresa,
  ) {}

  private get db() {
    if (!this.database) throw new AiError('indisponivel', 'ia: sem banco');
    return this.database.db;
  }

  /** A IA está ligada para esta empresa (flag `ia`)? É o que a tela pergunta antes de oferecer a LIA; não gasta nada. */
  ligada(quem: { tenantId: string; userId?: string | null; brandId?: string | null }): Promise<boolean> {
    return this.flags.isEnabled('ia', this.flags.context({ tenantId: quem.tenantId, userId: quem.userId ?? null, brandId: quem.brandId ?? null }));
  }

  /** Texto livre. */
  async generate(req: GenerateRequest): Promise<GenerateResult> {
    const r = await this.run(req, { schema: null, ferramentas: [], maxRodadas: 1 });
    return { ...r.base, text: r.text };
  }

  /** Resposta no formato do schema: o que não valida conta como falha e passa para a reserva da rota. */
  async structured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const r = await this.run(req, { schema: req.schema, ferramentas: [], maxRodadas: 1 });
    return { ...r.base, object: r.object as T };
  }

  /**
   * Laço com ferramentas: o modelo pede uma leitura, o código executa (com a permissão e o isolamento da
   * empresa) e devolve o resultado, até o modelo responder em texto. A cada rodada o teto é conferido de
   * novo, e cada chamada ao modelo vira uma linha de `ai_usage`.
   */
  async agent(req: AgentRequest): Promise<AgentResult> {
    const maxRodadas = Math.min(Math.max(req.maxRodadas ?? RODADAS_PADRAO, 1), RODADAS_MAXIMO);
    const r = await this.run(req, { schema: req.schema ?? null, ferramentas: req.ferramentas, maxRodadas, parar: req.parar, aoUsarFerramenta: req.aoUsarFerramenta });
    return { ...r.base, text: r.text, object: req.schema ? r.object : null, rodadas: r.rodadas, ferramentas: r.usadas };
  }

  private async run(
    req: GenerateRequest,
    opcoes: Opcoes,
  ): Promise<{ base: Omit<GenerateResult, 'text'>; text: string; object: unknown; rodadas: number; usadas: Array<{ name: string; ok: boolean }> }> {
    const { schema } = opcoes;
    const contexto = { tenantId: req.tenantId, userId: req.userId ?? null };
    // Parou antes de começar: nada foi chamado, nada a registrar.
    if (opcoes.parar?.aborted) throw new AiError('parada', 'ia: parada antes da primeira chamada');
    if (!(await this.flags.isEnabled('ia', this.flags.context({ ...contexto, brandId: req.brandId ?? null })))) {
      throw new AiError('desligada', 'ia: desligada para esta empresa');
    }
    const tamanho = req.instructions.length + (req.context?.length ?? 0) + req.messages.reduce((n, m) => n + textoDa(m).length, 0);
    // A imagem: só nas tarefas da lista, só na mensagem da pessoa, só JPEG e dentro dos tetos (D-A6-82). O log diz a
    // quantidade, nunca a imagem. Não há reserva de custo antes da chamada (o teto confere o gasto já feito): o custo das
    // imagens entra pelo uso que o fornecedor devolve, como o do texto, e os tetos de cada tarefa (`LIMITES_DAS_IMAGENS`:
    // 16 quadros de até 768 px nos cortes, 30 miniaturas de até 512 px no estilo) limitam o que um pedido pode custar.
    const imagens = req.messages.flatMap(imagensDa);
    const semImagem = req.messages.some((m) => m.role === 'assistant' && imagensDa(m).length > 0) ? 'imagem na mensagem do modelo' : problemaDasImagens(req.task, imagens);
    if (semImagem) {
      this.logger.warn(`ia: ${req.task} (${req.workflow}) com ${imagens.length} imagens recusadas: ${semImagem}`);
      throw new AiError('entrada-grande', `ia: ${semImagem}`);
    }
    if (tamanho > ENTRADA_MAXIMA) {
      this.logger.warn(`ia: ${req.task} (${req.workflow}) com entrada de ${tamanho} caracteres, acima do máximo de ${ENTRADA_MAXIMA}`);
      throw new AiError('entrada-grande', 'ia: entrada grande demais');
    }
    // A escolha do modelo no Pro (D-A3-12) só vale com a função ligada para a empresa.
    const comEscolha = await this.flags.isEnabled(FLAG_DA_ESCOLHA_DE_MODELO, this.flags.context({ ...contexto, brandId: req.brandId ?? null }));
    // A chave de IA da empresa (W15b) só vale com a função `chave_ia` ligada para ela.
    const comChave = this.chaves ? await this.chaves.ligada(req.tenantId) : false;
    const db = this.db;
    const preparo = await withContext(db, contexto, (tx) => this.preparar(tx, req, comEscolha, comChave));
    if (preparo.barrado) {
      if (preparo.detalhe?.chaveDaEmpresa) this.logger.warn(`ia: ${req.task} da empresa ${req.tenantId} parada pela chave de IA da empresa (${preparo.detalhe.chaveDaEmpresa})`);
      throw new AiError(preparo.barrado, `ia: ${preparo.barrado}`, preparo.detalhe);
    }
    const { rota, gasto, candidatos, precos, credencial, doLiame } = preparo;

    const instrucoes = limparTexto(req.instructions);
    const contextoDoPedido = req.context ? limparTexto(req.context) : null;
    // O texto passa pela limpeza de sempre, parte por parte; a imagem vai como parte `image` da AI SDK, como chegou.
    let removidosNasMensagens = 0;
    const limpo = (t: string): string => {
      const l = limparTexto(t);
      removidosNasMensagens += l.removidos;
      return l.texto;
    };
    const mensagens: ModelMessage[] = req.messages.map((m): ModelMessage => {
      if (typeof m.content === 'string') return { role: m.role, content: limpo(m.content) };
      if (m.role === 'assistant') return { role: 'assistant', content: limpo(textoDa(m)) };
      return {
        role: 'user',
        content: m.content.map((p) => (p.tipo === 'texto' ? { type: 'text' as const, text: limpo(p.texto) } : { type: 'file' as const, data: p.jpeg, mediaType: 'image/jpeg' })),
      };
    });
    const removidos = instrucoes.removidos + (contextoDoPedido?.removidos ?? 0) + removidosNasMensagens;
    const enviado = {
      instructions: instrucoes.texto,
      ...(contextoDoPedido ? { context: contextoDoPedido.texto } : {}),
      messages: mensagens,
    };

    const tentativas: Tentativa[] = [];
    // Duas tentativas no mesmo milissegundo não trocam de ordem no registro.
    const guardar = (t: Tentativa) => tentativas.push({ ...t, em: Math.max(t.em, (tentativas[tentativas.length - 1]?.em ?? 0) + 1) });
    const conversa: ModelMessage[] = [...enviado.messages];
    const usadas: Array<{ name: string; ok: boolean }> = [];
    const pedir = (candidato: Candidato, model: LanguageModel, preco: PrecoModelo, cred: Credencial) =>
      this.chamar(req, rota, candidato, model, preco, cred, { instructions: enviado.instructions, context: enviado.context ?? null, messages: conversa }, { schema, ferramentas: opcoes.ferramentas, usadas, parar: opcoes.parar, aoUsarFerramenta: opcoes.aoUsarFerramenta });

    // Primeira rodada: o modelo da rota e, se ele falhar, a reserva da própria rota.
    // Atribuídas dentro de `tentar`: o `as` impede o TypeScript de fixá-las em `null`.
    let resposta = null as Resposta | null;
    let escolhido = null as { candidato: Candidato; model: LanguageModel; preco: PrecoModelo; cred: Credencial } | null;
    // A chave da empresa que caiu neste pedido (recusada ou sem crédito; D-A7-114): os outros modelos usariam a mesma chave.
    let queda = null as (FalhaDaChave & { tipo: 'recusada' | 'sem_credito' }) | null;
    const tentar = async (lista: Candidato[], cred: Credencial): Promise<void> => {
      for (const candidato of lista) {
        const model = cred.tipo === 'empresa' ? this.modelos.modeloDaEmpresa(candidato.provider, candidato.model, cred.chave) : this.modelos.modelo(candidato.provider, candidato.model);
        const preco = precos.get(chave(candidato.provider, candidato.model));
        // Sem credencial ou sem preço cadastrado o modelo não roda: custo que não se mede não se gasta (A3-2).
        if (!model || !preco) {
          guardar(this.falha(candidato, model ? 'sem_preco' : 'sem_credencial', cred));
          continue;
        }
        // Modelo que não aceita rodar só nos Estados Unidos não é chamado enquanto essa for a regra do ambiente (D-A3-13).
        if (!this.modelos.atendeARegiao(candidato.provider, candidato.model)) {
          guardar(this.falha(candidato, 'fora_da_regiao', cred));
          continue;
        }
        const t = await pedir(candidato, model, preco, cred);
        guardar(t.tentativa);
        if (t.resposta) {
          resposta = t.resposta;
          escolhido = { candidato, model, preco, cred };
          return;
        }
        const f = t.tentativa.falha;
        if (cred.tipo === 'empresa' && f && DERRUBA_A_CHAVE.has(f.tipo)) {
          queda = f as FalhaDaChave & { tipo: 'recusada' | 'sem_credito' };
          return;
        }
      }
    };
    await tentar(candidatos, credencial);
    // A chave caiu e o Dono ligou a reserva: o texto segue pela do Liame, na franquia, marcado como reserva (D-A7-114).
    if (!resposta && queda && doLiame.length) await tentar(doLiame, { tipo: 'liame', reserva: true });

    // Rodadas seguintes: enquanto o modelo pedir ferramenta, com o mesmo modelo. O teto é conferido de
    // novo a cada rodada, contando o que este pedido já gastou (pela chave em uso: a franquia ou o teto próprio).
    let rodadas = 1;
    let parada: 'rodadas' | 'teto' | 'teto_da_rota' | 'pessoa' | null = null;
    const gastoPela = (tipo: 'liame' | 'empresa') => tentativas.reduce((n, t) => (t.cred.tipo === tipo ? n + t.custo : n), 0n);
    while (resposta && escolhido && (resposta as Resposta).finishReason === 'tool-calls') {
      const atual: { candidato: Candidato; model: LanguageModel; preco: PrecoModelo; cred: Credencial } = escolhido;
      conversa.push(...(resposta as Resposta).mensagens);
      const gastoAqui = tentativas.reduce((n, t) => n + t.custo, 0n);
      const tetoCheio =
        atual.cred.tipo === 'empresa'
          ? faixaDoTeto(atual.cred.gastoMes + gastoPela('empresa'), atual.cred.limite) === 'bloqueado'
          : situacaoDoTeto({ ...gasto, gastoDia: gasto.gastoDia + gastoPela('liame'), gastoMes: gasto.gastoMes + gastoPela('liame') }) === 'bloqueado';
      if (opcoes.parar?.aborted) parada = 'pessoa';
      else if (rodadas >= opcoes.maxRodadas) parada = 'rodadas';
      else if (tetoCheio) parada = 'teto';
      else if (gastoAqui > BigInt(rota.max_cost_usd_micros)) parada = 'teto_da_rota';
      if (parada) {
        resposta = null;
        break;
      }
      const t = await pedir(atual.candidato, atual.model, atual.preco, atual.cred);
      guardar(t.tentativa);
      rodadas += 1;
      resposta = t.resposta;
      const f = t.tentativa.falha;
      if (!resposta && atual.cred.tipo === 'empresa' && f && DERRUBA_A_CHAVE.has(f.tipo)) queda = f as FalhaDaChave & { tipo: 'recusada' | 'sem_credito' };
    }

    const ultima = tentativas[tentativas.length - 1]!;
    const guardado = resposta
      ? limparJson({ ...(schema ? { object: resposta.object } : { text: resposta.text }), ...(usadas.length ? { tools: usadas } : {}) }).valor
      : parada
        ? { stopped: parada, tools: usadas }
        : null;
    try {
      await withContext(db, contexto, async (tx) => {
        // Quem respondeu foi a última chamada de um pedido atendido: as rodadas de leitura antes dela e as tentativas
        // que falharam custam, mas não são a resposta (é por `answered` que Sua equipe conta respostas).
        for (const t of tentativas) await this.registrar(tx, req, rota, t, removidos, resposta !== null && t === ultima);
        // O conteúdo (já sem dado pessoal) fica 30 dias, para investigar erro e abuso; depois, só a linha de uso.
        await tx.execute(sql`
          insert into liame.ai_exchange (usage_id, tenant_id, request, response)
          values (${ultima.id}, ${req.tenantId}, ${JSON.stringify(paraGuardar(enviado))}::jsonb, ${guardado === null ? null : JSON.stringify(guardado)}::jsonb)`);
      });
    } catch (err) {
      // Resposta sem registro de custo furaria o teto: não é entregue. O log leva os números para a conferência.
      this.logger.error(
        `ia: registro de uso falhou (${err instanceof Error ? err.message : String(err)}); tarefa ${req.task}, empresa ${req.tenantId}, ` +
          tentativas.map((t) => `${chave(t.candidato.provider, t.candidato.model)} ${t.outcome} ${t.custo} micros`).join('; '),
      );
      throw new AiError('indisponivel', 'ia: não foi possível registrar o uso');
    }

    const total = tentativas.reduce((n, t) => n + t.custo, 0n);
    // A franquia conta só o que foi pela chave do Liame (D-A7-115).
    const faixa = virouDeFaixa(gasto, gastoPela('liame'));
    if (faixa) this.logger.warn(`ia: a empresa ${req.tenantId} entrou na faixa "${faixa}" do teto de custo de IA`);
    await this.depoisDaChave(req, credencial, queda, gastoPela('empresa'));
    if (parada) {
      // A pessoa parou: não é falha. O uso das rodadas que aconteceram já está registrado.
      if (parada === 'pessoa') throw new AiError('parada', `ia: parada pela pessoa depois de ${rodadas} rodada(s)`);
      this.logger.warn(`ia: ${req.task} parou sem resposta depois de ${rodadas} rodada(s): ${parada}`);
      if (parada === 'teto') {
        if (credencial.tipo === 'empresa' && !tentativas.some((t) => t.cred.tipo === 'liame')) throw new AiError('teto', 'ia: laço interrompido (teto da chave da empresa)', { teto: 'mes', chaveDaEmpresa: 'teto' });
        const doLiameAqui = gastoPela('liame');
        throw new AiError('teto', 'ia: laço interrompido (teto)', { teto: qualTeto({ ...gasto, gastoDia: gasto.gastoDia + doLiameAqui, gastoMes: gasto.gastoMes + doLiameAqui }) });
      }
      throw new AiError('indisponivel', `ia: laço interrompido (${parada})`);
    }
    if (!resposta && queda) {
      // A chave da empresa caiu e nada respondeu pela reserva (desligada, ou a franquia cheia): nunca passa calada.
      this.logger.warn(`ia: ${req.task} sem resposta: a chave de IA da empresa caiu (${(queda as FalhaDaChave).tipo})`);
      throw new AiError('indisponivel', 'ia: a chave de IA da empresa caiu', { chaveDaEmpresa: (queda as FalhaDaChave & { tipo: 'recusada' | 'sem_credito' }).tipo, custoUsdMicros: Number(total) });
    }
    if (!resposta) {
      this.logger.warn(`ia: ${req.task} sem resposta (${tentativas.map((t) => `${chave(t.candidato.provider, t.candidato.model)}: ${t.errorCode}`).join('; ')})`);
      // A resposta cortada pelo limite de saída (o motivo de parada do fornecedor, não o formato) vai marcada: quem pode
      // pedir menos não repete o mesmo pedido. O custo do que foi gerado vai junto, para quem soma o custo do pedido.
      const cortada = tentativas.some((t) => t.errorCode === RESPOSTA_CORTADA);
      throw new AiError('indisponivel', cortada ? 'ia: a resposta passou do limite de saída da rota' : 'ia: nenhum modelo da rota respondeu', {
        ...(cortada ? { cortada: true } : {}),
        custoUsdMicros: Number(total),
      });
    }
    if (total > BigInt(rota.max_cost_usd_micros)) {
      this.logger.warn(`ia: ${req.task} v${rota.version} custou ${total} micros, acima do teto da rota (${rota.max_cost_usd_micros})`);
    }

    // O que sai daqui também vai limpo: se o modelo escrever um contato, ele não chega à tela.
    const limpa = limparJson({ text: resposta.text, object: resposta.object }).valor as { text: string; object: unknown };
    return {
      base: {
        usageId: ultima.id,
        servedBy: ultima.candidato.servedBy,
        provider: ultima.candidato.provider,
        model: ultima.candidato.model,
        routeVersion: rota.version,
        // O custo do pedido inteiro: todas as rodadas e as tentativas que falharam depois de gerar.
        costUsdMicros: Number(total),
        finishReason: resposta.finishReason,
      },
      text: limpa.text,
      object: limpa.object,
      rodadas,
      usadas,
    };
  }

  /** As ferramentas no formato do SDK: a saída volta limpa de dado pessoal, e a falha vira um aviso curto para o modelo. */
  private ferramentasDoSdk(
    ferramentas: FerramentaIa[],
    conta: { chamadas: number; falhas: number },
    usadas: Array<{ name: string; ok: boolean }>,
    opcoes: { parar?: AbortSignal; aoUsarFerramenta?: (passo: PassoDaFerramenta) => void } = {},
  ): ToolSet {
    const avisar = (passo: PassoDaFerramenta) => {
      try {
        opcoes.aoUsarFerramenta?.(passo);
      } catch (err) {
        this.logger.error(`ia: o aviso do passo ${passo.nome} falhou: ${err instanceof Error ? err.message : String(err)}`);
      }
    };
    return Object.fromEntries(
      ferramentas.map((f) => [
        f.name,
        dynamicTool({
          description: f.description,
          inputSchema: f.input,
          execute: async (input, { toolCallId }) => {
            // Depois de "Parar", nada mais roda (nem leitura, nem a abertura de uma demanda).
            if (opcoes.parar?.aborted) return { erro: 'A pessoa parou a resposta.' };
            conta.chamadas += 1;
            avisar({ id: toolCallId, nome: f.name, input, fase: 'inicio' });
            let r: Awaited<ReturnType<FerramentaIa['executar']>>;
            try {
              r = await f.executar(input);
            } catch (err) {
              this.logger.error(`ia: a ferramenta ${f.name} falhou: ${err instanceof Error ? `${err.name}: ${err.message}` : String(err)}`);
              r = { ok: false, erro: 'Não foi possível ler agora.' };
            }
            // A saída também tem tamanho máximo: ela volta ao modelo como entrada da rodada seguinte, e paga.
            const limpo = r.ok ? limparJson(r.valor).valor : null;
            if (r.ok && JSON.stringify(limpo).length > SAIDA_DA_FERRAMENTA_MAXIMA) {
              this.logger.warn(`ia: a ferramenta ${f.name} devolveu mais de ${SAIDA_DA_FERRAMENTA_MAXIMA} caracteres`);
              r = { ok: false, erro: 'O resultado é grande demais. Peça um período menor ou uma marca só.' };
            }
            usadas.push({ name: f.name, ok: r.ok });
            avisar({ id: toolCallId, nome: f.name, input, fase: 'fim', ok: r.ok });
            if (!r.ok) {
              conta.falhas += 1;
              return { erro: r.erro };
            }
            return limpo;
          },
        }),
      ]),
    );
  }

  /**
   * Depois do registro de uso: a chave da empresa que caiu (gravação condicional, e-mail ao Dono, auditoria) e o aviso do
   * teto próprio em 70% e em 100% no mês. Uma falha aqui fica no log: a resposta, que já tem o custo gravado, sai.
   */
  private async depoisDaChave(req: GenerateRequest, credencial: Credencial, queda: (FalhaDaChave & { tipo: 'recusada' | 'sem_credito' }) | null, gastoDaEmpresa: bigint): Promise<void> {
    if (!this.chaves || credencial.tipo !== 'empresa') return;
    try {
      if (queda) await this.chaves.marcarQueda(req.tenantId, credencial.id, credencial.provider, queda, req.userId ? 'api' : 'worker');
      const antes = credencial.gastoMes;
      const depois = antes + gastoDaEmpresa;
      const limite = credencial.limite;
      if (depois >= limite && antes < limite) await this.chaves.avisarTeto(req.tenantId, credencial.id, 'teto_100', credencial.mes);
      else if (depois * 100n >= limite * 70n && antes * 100n < limite * 70n) await this.chaves.avisarTeto(req.tenantId, credencial.id, 'teto_70', credencial.mes);
    } catch (err) {
      this.logger.error(`ia: o aviso da chave de IA da empresa ${req.tenantId} falhou: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /** Os modelos do pedido, na ordem: a escolha do Pro, a rota e a reserva dela; ou só o econômico. */
  private montarCandidatos(rota: Rota, economico: boolean, escolha: { provider: string; model: string } | null): Candidato[] {
    if (economico && rota.economy_provider && rota.economy_model) return [{ provider: rota.economy_provider, model: rota.economy_model, servedBy: 'economico' }];
    return [
      ...(escolha ? [{ provider: escolha.provider, model: escolha.model, servedBy: 'principal' as const }] : []),
      { provider: rota.provider, model: rota.model, servedBy: escolha ? 'reserva' : 'principal' },
      ...rota.fallback
        .filter((f) => !escolha || f.provider !== escolha.provider || f.model !== escolha.model)
        .map((f) => ({ provider: f.provider, model: f.model, servedBy: 'reserva' as const })),
    ];
  }

  /** Tudo o que se decide antes de gastar: trava, rota, limite por pessoa, teto, a chave e preços. */
  private async preparar(tx: Tx, req: GenerateRequest, comEscolha: boolean, comChave = false): Promise<Preparo> {
    if (await this.switches.check(tx, { tenantId: req.tenantId, provider: 'ai', brandId: req.brandId ?? null })) return { barrado: 'travada' };

    const rota = (
      await tx.execute<Rota>(sql`
        select version, purpose, provider, model, effort, max_output_tokens, timeout_ms, max_cost_usd_micros::text as max_cost_usd_micros,
               fallback, economy_provider, economy_model
          from liame.ai_model_route where task = ${req.task} and status = 'ativa'`)
    ).rows[0];
    if (!rota) return { barrado: 'sem-rota' };

    if (req.userId) {
      const r = await tx.execute<{ n: number }>(sql`
        select count(*)::int as n from liame.ai_usage
         where tenant_id = ${req.tenantId} and user_id = ${req.userId} and model is not null and occurred_at > now() - interval '1 hour'`);
      if ((r.rows[0]?.n ?? 0) >= this.config.ai.userHourlyCalls) {
        // O limite libera quando a chamada que completa a conta sai da janela de uma hora.
        const limiar = await tx.execute<{ em: Date | string }>(sql`
          select occurred_at as em from liame.ai_usage
           where tenant_id = ${req.tenantId} and user_id = ${req.userId} and model is not null and occurred_at > now() - interval '1 hour'
           order by occurred_at desc offset ${this.config.ai.userHourlyCalls - 1} limit 1`);
        const em = limiar.rows[0]?.em;
        await this.registrarBarrado(tx, req, rota, 'limite_usuario');
        return { barrado: 'limite-usuario', detalhe: em ? { voltaEm: new Date(new Date(em).getTime() + 3_600_000) } : {} };
      }
    }

    // Dia e mês viram no fuso da empresa, como o orçamento de mídia. O teto é o da distribuição, senão a franquia dos
    // planos, senão o padrão (`cobranca/franquia.ts`, D-A7-26). A franquia e o teto contam só o que foi pela chave do
    // Liame: o que foi pela chave da empresa tem o teto próprio (D-A7-115).
    const g = (
      await tx.execute<{ teto_dia: string; teto_mes: string; gasto_dia: string; gasto_mes: string }>(sql`
        select ${tetoDoDia(this.config.ai.dailyLimitUsdMicros)} as teto_dia,
               ${tetoDoMes(this.config.ai.monthlyLimitUsdMicros)} as teto_mes,
               (select coalesce(sum(u.cost_usd_micros), 0)::text from liame.ai_usage u
                 where u.tenant_id = o.id and u.credential = 'liame'
                   and u.occurred_at >= date_trunc('day', now() at time zone o.timezone) at time zone o.timezone) as gasto_dia,
               (select coalesce(sum(u.cost_usd_micros), 0)::text from liame.ai_usage u
                 where u.tenant_id = o.id and u.credential = 'liame'
                   and u.occurred_at >= date_trunc('month', now() at time zone o.timezone) at time zone o.timezone) as gasto_mes
          from liame.organization o left join liame.ai_budget b on b.tenant_id = o.id
         where o.id = ${req.tenantId}`)
    ).rows[0];
    if (!g) throw new Error('ia: empresa não encontrada no contexto');
    const gasto: Gasto = { gastoDia: BigInt(g.gasto_dia), gastoMes: BigInt(g.gasto_mes), tetoDia: BigInt(g.teto_dia), tetoMes: BigInt(g.teto_mes) };
    const situacao = situacaoDoTeto(gasto);

    // A chave de IA da empresa (W15b; D-A7-113): com ela conferida no provedor da rota, tudo o que é desse provedor vai por
    // ela (o reserva e o econômico também), com o teto próprio do mês. O que é de outro provedor não vai: ficaria na
    // franquia sem o Dono saber.
    const viva = comChave && this.chaves ? await this.chaves.daEmpresa(tx, req.tenantId, rota.provider) : null;
    if (viva && viva.linha.status === 'conferida' && viva.chave) {
      const t = (
        await tx.execute<{ gasto: string; mes: string }>(sql`
          select (select coalesce(sum(u.cost_usd_micros), 0)::text from liame.ai_usage u
                   where u.credential = 'empresa' and u.credential_id = ${viva.linha.id}
                     and u.occurred_at >= date_trunc('month', now() at time zone o.timezone) at time zone o.timezone) as gasto,
                 to_char(now() at time zone o.timezone, 'YYYY-MM') as mes
            from liame.organization o
           where o.id = ${req.tenantId}`)
      ).rows[0];
      if (!t) throw new Error('ia: empresa não encontrada no contexto');
      const credencial: Credencial = {
        tipo: 'empresa',
        id: viva.linha.id,
        provider: viva.linha.provider,
        chave: viva.chave,
        limite: BigInt(viva.linha.monthly_limit_usd_micros),
        gastoMes: BigInt(t.gasto),
        mes: t.mes,
        reserva: viva.linha.liame_fallback,
      };
      const faixa = faixaDoTeto(credencial.gastoMes, credencial.limite);
      if (faixa === 'bloqueado') {
        await this.registrarBarrado(tx, req, rota, 'teto', credencial);
        await gravarAviso(tx, { tenantId: req.tenantId, credencialId: credencial.id, tipo: 'teto_100', evento: credencial.mes });
        return { barrado: 'teto', detalhe: { teto: 'mes', chaveDaEmpresa: 'teto' } };
      }
      // A partir de 80% do teto próprio, o econômico da rota, se for do mesmo provedor.
      const economicoDaChave = faixa === 'economico' && rota.economy_provider === credencial.provider && !!rota.economy_model;
      const escolha = comEscolha && !economicoDaChave ? await this.escolhaDaEmpresa(tx, req, rota) : null;
      const daChave = escolha && escolha.provider === credencial.provider ? escolha : null;
      const candidatos = this.montarCandidatos(rota, economicoDaChave, daChave).filter((c) => c.provider === credencial.provider);
      // A reserva pelo Liame (D-A7-114), se a chave cair no meio deste pedido: os modelos da rota, na franquia.
      const doLiame = credencial.reserva && situacao !== 'bloqueado' ? this.montarCandidatos(rota, situacao === 'economico', null) : [];
      const rotaDoPedido: Rota = daChave ? { ...rota, max_cost_usd_micros: daChave.max_cost } : rota;
      return { barrado: null, rota: rotaDoPedido, gasto, candidatos, precos: await this.precos(tx, [...candidatos, ...doLiame]), credencial, doLiame };
    }
    // A chave caiu (ou o segredo sumiu do cofre) e a reserva está desligada: nunca passa calada para a do Liame.
    const reserva = viva !== null && viva.linha.status !== 'conferida' && viva.linha.liame_fallback;
    if (viva && !reserva) return { barrado: 'indisponivel', detalhe: { chaveDaEmpresa: viva.linha.status === 'sem_credito' ? 'sem_credito' : 'recusada' } };

    if (situacao === 'bloqueado') {
      // Pela reserva (a chave da empresa caiu), o barrado fica marcado como dela: a franquia cheia segurou a reserva.
      await this.registrarBarrado(tx, req, rota, 'teto', { tipo: 'liame', reserva });
      return { barrado: 'teto', detalhe: { teto: qualTeto(gasto) } };
    }

    // A partir de 80% do teto, só o modelo econômico da rota (quando ela tem um, com eval aprovado).
    const economico = situacao === 'economico' && !!rota.economy_provider && !!rota.economy_model;
    // A escolha da empresa no Pro (D-A3-27): o modelo escolhido vem primeiro, com o teto de UMA chamada dele, e o da rota
    // vira a primeira reserva. Não vale no econômico, nem com o modelo fora do catálogo da tarefa (volta ao automático).
    const escolha = comEscolha && !economico ? await this.escolhaDaEmpresa(tx, req, rota) : null;
    const candidatos = this.montarCandidatos(rota, economico, escolha);
    const rotaDoPedido: Rota = escolha ? { ...rota, max_cost_usd_micros: escolha.max_cost } : rota;
    return { barrado: null, rota: rotaDoPedido, gasto, candidatos, precos: await this.precos(tx, candidatos), credencial: { tipo: 'liame', reserva }, doLiame: [] };
  }

  /** O preço que vale hoje de cada candidato, com a faixa do prompt longo quando o modelo tem (o Haiku 5.5, 0089). */
  private async precos(tx: Tx, candidatos: Candidato[]): Promise<Map<string, PrecoModelo>> {
    if (candidatos.length === 0) return new Map();
    const linhas = await tx.execute<LinhaDoPreco & { provider: string; model: string }>(sql`
      select distinct on (provider, model) provider, model,
             input_usd_micros_per_mtok::text as input, output_usd_micros_per_mtok::text as output,
             cache_read_usd_micros_per_mtok::text as cache_read, cache_write_5m_usd_micros_per_mtok::text as cache_write_5m,
             cache_write_1h_usd_micros_per_mtok::text as cache_write_1h,
             long_prompt_above_tokens as acima_de, long_input_usd_micros_per_mtok::text as l_input,
             long_output_usd_micros_per_mtok::text as l_output, long_cache_read_usd_micros_per_mtok::text as l_cache_read,
             long_cache_write_5m_usd_micros_per_mtok::text as l_cache_write_5m, long_cache_write_1h_usd_micros_per_mtok::text as l_cache_write_1h
        from liame.ai_model_price
       where provider in ${[...new Set(candidatos.map((c) => c.provider))]} and model in ${[...new Set(candidatos.map((c) => c.model))]}
         and valid_from <= (now() at time zone 'UTC')::date
       order by provider, model, valid_from desc`);
    return new Map<string, PrecoModelo>(linhas.rows.map((p) => [chave(p.provider, p.model), precoDaLinha(p)]));
  }

  /**
   * O modelo que a empresa escolheu para a finalidade da tarefa, se ele está no catálogo DESTA tarefa (oferecido) e não é
   * o próprio modelo da rota; senão, nulo (o automático).
   */
  private async escolhaDaEmpresa(tx: Tx, req: GenerateRequest, rota: Rota): Promise<{ provider: string; model: string; max_cost: string } | null> {
    const r = await tx.execute<{ provider: string; model: string; max_cost: string }>(sql`
      select o.provider, o.model, o.max_cost_usd_micros::text as max_cost
        from liame.ai_model_choice c
        join liame.ai_model_option o on o.task = ${req.task} and o.provider = c.provider and o.model = c.model and o.status = 'oferecida'
       where c.tenant_id = ${req.tenantId} and c.purpose = ${rota.purpose}`);
    const e = r.rows[0];
    if (!e || (e.provider === rota.provider && e.model === rota.model)) return null;
    return e;
  }

  /** Uma chamada a um modelo, dentro de um span `gen_ai` só com dados técnicos (nunca o conteúdo). */
  private async chamar(
    req: GenerateRequest,
    rota: Rota,
    candidato: Candidato,
    model: LanguageModel,
    preco: PrecoModelo,
    cred: Credencial,
    enviado: { instructions: string; context: string | null; messages: ModelMessage[] },
    opcoes: {
      schema: z.ZodType<unknown> | null;
      ferramentas: FerramentaIa[];
      usadas: Array<{ name: string; ok: boolean }>;
      parar?: AbortSignal;
      aoUsarFerramenta?: (passo: PassoDaFerramenta) => void;
    },
  ): Promise<{ tentativa: Tentativa; resposta: Resposta | null }> {
    const { schema } = opcoes;
    const conta = { chamadas: 0, falhas: 0 };
    const geo = this.modelos.geo(candidato.provider, candidato.model);
    // O cache de prompt vale no laço com ferramentas: cada rodada reenvia o começo do pedido, e a seguinte o relê por um
    // décimo do preço. Na chamada única (explicar, revisar, ler uma página) só custaria a escrita.
    const comCache = opcoes.ferramentas.length > 0;
    const providerOptions = this.modelos.opcoes(candidato.provider, candidato.model, rota.effort, { cache: comCache });
    const atributos = {
      'gen_ai.operation.name': 'chat',
      'gen_ai.provider.name': candidato.provider,
      'gen_ai.request.model': candidato.model,
      'gen_ai.request.max_tokens': rota.max_output_tokens,
      'liame.ai.task': req.task,
      'liame.ai.workflow': req.workflow,
    };
    return tracer.startActiveSpan(`chat ${candidato.model}`, { attributes: atributos }, async (span) => {
      const id = span.spanContext().traceId;
      const traceId = /^[0-9a-f]{32}$/.test(id) && !/^0+$/.test(id) ? id : null;
      const inicio = Date.now();
      const tentativa = (outcome: 'ok' | 'erro', usage: LanguageModelUsage | undefined, errorCode: string | null, falha: FalhaDaChave | null = null): Tentativa => {
        const tokens = usage ? tokensDe(usage) : SEM_TOKENS;
        span.setAttributes({
          'gen_ai.usage.input_tokens': tokens.input + tokens.cacheRead + tokens.cacheWrite,
          'gen_ai.usage.output_tokens': tokens.output,
          'gen_ai.usage.cache_read.input_tokens': tokens.cacheRead,
          'gen_ai.usage.cache_creation.input_tokens': tokens.cacheWrite,
        });
        return {
          id: uuidv7(),
          candidato,
          geo,
          tokens,
          custo: custoMicros(preco, tokens, { geo: geo ?? 'global' }),
          latenciaMs: Date.now() - inicio,
          outcome,
          errorCode,
          traceId,
          em: Date.now(),
          toolCalls: conta.chamadas,
          toolFailures: conta.falhas,
          cred: chaveDaLinha(cred),
          falha,
        };
      };
      try {
        const comum = {
          model,
          instructions: this.modelos.sistema(candidato.provider, enviado.instructions, enviado.context, comCache),
          messages: enviado.messages,
          maxOutputTokens: rota.max_output_tokens,
          abortSignal: AbortSignal.timeout(rota.timeout_ms),
          maxRetries: 1,
          // A telemetria do SDK grava entrada e saída: fica desligada; o span daqui leva só o técnico.
          telemetry: { isEnabled: false },
          ...(providerOptions ? { providerOptions } : {}),
        };
        // Com ferramentas, cada chamada é UMA rodada: o SDK executa o que o modelo pediu e devolve as mensagens
        // (a do modelo e a do resultado) para a rodada seguinte, que quem decide se acontece é o laço daqui. Com
        // schema, a resposta final vem no formato pedido; a rodada que pede ferramenta não tem resposta ainda.
        const r = await generateText({
          ...comum,
          ...(opcoes.ferramentas.length ? { tools: this.ferramentasDoSdk(opcoes.ferramentas, conta, opcoes.usadas, opcoes) } : {}),
          ...(schema ? { output: Output.object({ schema }) } : {}),
        });
        span.setAttribute('gen_ai.response.finish_reasons', [r.finishReason]);
        let object: unknown = null;
        if (schema && r.finishReason !== 'tool-calls') {
          try {
            object = r.output;
          } catch {
            // Terminou sem objeto: o uso foi cobrado. Parou no limite de saída (`length`) é a resposta cortada, não a fora
            // do formato.
            const codigo = r.finishReason === 'length' ? RESPOSTA_CORTADA : 'resposta_invalida';
            span.setStatus({ code: SpanStatusCode.ERROR, message: codigo });
            return { tentativa: tentativa('erro', r.totalUsage, codigo), resposta: null };
          }
        }
        return { tentativa: tentativa('ok', r.totalUsage, null), resposta: { text: schema ? '' : r.text, object, finishReason: r.finishReason, mensagens: r.responseMessages } };
      } catch (err) {
        const codigo = codigoDoErro(err);
        // O erro do SDK guarda o corpo enviado: nunca vai para o log nem para o span, só o código.
        span.setStatus({ code: SpanStatusCode.ERROR, message: codigo });
        this.logger.warn(`ia: ${req.task} em ${chave(candidato.provider, candidato.model)} falhou: ${codigo}`);
        // Pela chave da empresa, a falha é classificada pelo provedor (D-A7-114): recusada e sem crédito derrubam a chave.
        const falha = cred.tipo === 'empresa' ? falhaDoErro(cred.provider, err) : null;
        // Resposta fora do schema foi gerada e é cobrada: o uso dela entra no custo.
        return { tentativa: tentativa('erro', NoObjectGeneratedError.isInstance(err) ? err.usage : undefined, codigo, falha), resposta: null };
      } finally {
        span.end();
      }
    });
  }

  private falha(candidato: Candidato, errorCode: string, cred: Credencial): Tentativa {
    return {
      id: uuidv7(),
      candidato,
      geo: null,
      tokens: SEM_TOKENS,
      custo: 0n,
      latenciaMs: 0,
      outcome: 'erro',
      errorCode,
      traceId: null,
      em: Date.now(),
      toolCalls: 0,
      toolFailures: 0,
      cred: chaveDaLinha(cred),
      falha: null,
    };
  }

  /** `respondeu`: esta chamada entregou a resposta do pedido (migration 0042). A chave da linha: migration 0198. */
  private async registrar(tx: Tx, req: GenerateRequest, rota: Rota, t: Tentativa, removidos: number, respondeu: boolean): Promise<void> {
    await tx.execute(sql`
      insert into liame.ai_usage (id, tenant_id, brand_id, user_id, workflow, task, route_version, prompt_version, provider, model, served_by,
                                  inference_geo, input_tokens, cache_read_tokens, cache_write_tokens, output_tokens, reasoning_tokens,
                                  cost_usd_micros, latency_ms, tool_calls, tool_failures, outcome, error_code, pii_removed, trace_id, occurred_at,
                                  answered, credential, credential_id, key_fallback)
      values (${t.id}, ${req.tenantId}, ${req.brandId ?? null}, ${req.userId ?? null}, ${req.workflow}, ${req.task}, ${rota.version},
              ${req.promptVersion ?? null}, ${t.candidato.provider}, ${t.candidato.model}, ${t.candidato.servedBy}, ${t.geo},
              ${t.tokens.input}, ${t.tokens.cacheRead}, ${t.tokens.cacheWrite}, ${t.tokens.output}, ${t.tokens.reasoning},
              ${t.custo.toString()}, ${t.latenciaMs}, ${t.toolCalls}, ${t.toolFailures}, ${t.outcome}, ${t.errorCode}, ${removidos}, ${t.traceId},
              ${new Date(t.em).toISOString()}, ${respondeu}, ${t.cred.tipo}, ${t.cred.id}, ${t.cred.reserva})`);
  }

  /** Pedido barrado antes de chegar a um modelo: fica registrado, sem modelo e sem custo, com a chave do teto que barrou. */
  private async registrarBarrado(tx: Tx, req: GenerateRequest, rota: Rota, outcome: 'teto' | 'limite_usuario', cred: Credencial = DO_LIAME): Promise<void> {
    const c = chaveDaLinha(cred);
    await tx.execute(sql`
      insert into liame.ai_usage (id, tenant_id, brand_id, user_id, workflow, task, route_version, prompt_version, outcome, credential, credential_id, key_fallback)
      values (${uuidv7()}, ${req.tenantId}, ${req.brandId ?? null}, ${req.userId ?? null}, ${req.workflow}, ${req.task}, ${rota.version},
              ${req.promptVersion ?? null}, ${outcome}, ${c.tipo}, ${c.id}, ${c.reserva})`);
  }
}

/** A falha do provedor pela chave da empresa, classificada (D-A7-114); nula quando não é do provedor (tempo, formato). */
function falhaDoErro(provider: AiKeyProvider, err: unknown): FalhaDaChave | null {
  const e = RetryError.isInstance(err) ? err.lastError : err;
  if (!APICallError.isInstance(e)) return null;
  return classificarFalha(provider, e.statusCode ?? null, e.responseBody ?? null);
}

/**
 * O código da resposta cortada pelo limite de saída da rota (o motivo de parada do fornecedor, `max_tokens` na Anthropic,
 * chega como `length`): o JSON não fecha, e o mesmo pedido cortaria de novo. Diferente de `resposta_invalida` (o modelo
 * terminou e o texto não está no formato pedido).
 */
export const RESPOSTA_CORTADA = 'resposta_cortada';

/** Código curto do motivo da falha, sem o texto do fornecedor (que pode repetir o que foi enviado). */
export function codigoDoErro(err: unknown): string {
  const e = RetryError.isInstance(err) ? err.lastError : err;
  if (APICallError.isInstance(e)) return e.statusCode ? `http_${e.statusCode}` : 'rede';
  if (NoObjectGeneratedError.isInstance(e)) return e.finishReason === 'length' ? RESPOSTA_CORTADA : 'resposta_invalida';
  if (e instanceof Error && (e.name === 'AbortError' || e.name === 'TimeoutError')) return 'tempo_esgotado';
  return e instanceof Error ? `falha_${e.name.replace(/[^A-Za-z0-9_]/g, '').slice(0, 60)}` : 'falha';
}
