import {
  CONTENT_PLAN_REFERENCE_MAX,
  type ContentDate,
  type ContentInstagramXray,
  type ContentPlanDirectionItem,
  type MediaCreateProvider,
  type MediaCreateSource,
  tipoDaCriacao,
} from '@liame/contracts';
import { type Database, type Tx, uuidv7 } from '@liame/database';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import {
  alternativasDaResposta,
  calendarioCorrigido,
  type BaseDaConferencia,
  calendarioDaResposta,
  calendarioDasPartes,
  chaveDaData,
  contextoDoCalendario,
  type CorrecaoDoCalendario,
  type CriacaoDoPedido,
  correcaoDoCalendario,
  DATAS_NO_PEDIDO,
  type Formato,
  fontesDosNumeros,
  type ItemDoCalendario,
  mensagemDaTroca,
  mensagemDoCalendario,
  metadesDaParte,
  type Objetivo,
  type ParteDoCalendario,
  partesDoPeriodo,
  type PedidoDoCalendario,
  pedidoDaParte,
  pedidoDaTroca,
  PRODUTOS_NO_PEDIDO,
  RespostaDaCorrecao,
  RespostaDoCalendario,
  TAREFA_ESTRATEGISTA_CONTEUDO,
  WORKFLOW_DO_CONTEUDO,
} from '../ai/estrategista/conteudo.js';
import { ESTRATEGISTA, PROMPT_ESTRATEGISTA_CONTEUDO } from '../ai/estrategista/prompt.js';
import { AiError, type AiErrorCode, AiGateway } from '../ai/gateway.js';
import { naTransacaoDaEmpresa } from '../ai/na-empresa.js';
import { registrarRecusa } from '../ai/recusas.js';
import { funcionarioAtivo } from '../ai/registro/ativacao.js';
import { activeTraceId, writeAudit } from '../audit/audit.js';
import { ConteudoService, FLAG_DO_PLANO_DE_CONTEUDO, type QuemLe } from '../conteudo/conteudo.service.js';
import { midiasDoCalendario } from '../conteudo/material.js';
import { type ContaDoNicho, nichoDasContas } from '../conteudo/padrao-do-nicho.js';
import { currentTx } from '../context/request-context.js';
import { FLAG_DO_VIDEO_MONTADO } from '../video/video-montado.service.js';
import { DATABASE } from '../database/database.module.js';
import { FlagService } from '../flags/flag.service.js';
import { grupoDaFoto, postQueConta } from '../fotos/biblioteca.js';
import { dossieParaOModelo, proibidasDaMarca } from '../marca/marca.service.js';
import { nomesDaMarca } from '../planos/prazo.js';
import { nomesPoliticos, REGRAS_DE_TEXTO_VERSAO } from '../policy/texto.js';
import { diaNoFuso } from '../results/fora-do-normal.js';

// O Estrategista monta o calendário do plano de conteúdo (PC5, parte 2; seção 7 do `plano-conteudo.md`). Rotina da fila,
// sem pessoa na sessão:
//   1. lê, como a empresa, o pedido (`content_plan` montando), o raio-x, os produtos, as datas, as Fotos, o que já está
//      agendado, o dossiê e as contas de referência;
//   2. reparte o calendário em partes, uma por semana do período (a correção de 02/12/2026: uma resposta só não cabe no
//      limite de saída da rota), gravadas em `content_plan_part` na primeira volta; na mesma transação, marca as contas de
//      referência já lidas cujo padrão o calendário usa (PC16, parte 2: `used_in_plan` e `niche_accounts_used`), o mesmo
//      padrão do nicho em todas as partes e na troca de um item;
//   3. para cada parte que espera, chama o Estrategista, sem transação aberta e sem ferramenta (tudo vem calculado no
//      contexto, com o que as partes de antes puseram como já agendado), confere a parte (formato, R1 a R7, Compliance, o
//      que a marca não diz e cada número do porquê) e grava a parte pronta, com o custo, antes de pedir a seguinte. Quando
//      a conferência tira item e falta item para o mix, uma segunda chamada (a correção, PC16 parte 2, saída (b)) pede só
//      os que faltam, com o motivo de cada tirado; vale o calendário junto se ele passa com mais itens, e as duas chamadas
//      contam no custo da parte. A parte cortada pelo limite de saída vira as duas metades da semana; a metade cortada
//      encerra o plano;
//   4. com todas prontas, confere o calendário inteiro e grava os itens: o plano passa a `proposto`, com o resumo e a
//      auditoria do agente (o custo de IA, D-PC-29, já entrou a cada chamada).
// O worker pode cair no meio: a parte pronta fica gravada e não volta ao modelo nem ao custo. Nada publica nem agenda.
// Quem decide o que acontece com o plano depois de cada vez é a fila (`plano-de-conteudo-loop.ts`).

/** O raio-x vale com pelo menos tantos posts com números; abaixo, o padrão do mercado, marcado como teste (D-PC-21). */
export const POSTS_MINIMOS_DO_RAIO_X = 10;

export interface ItemDoPlanoDeConteudo {
  id: string;
  tenantId: string;
  brandId: string;
}

export type ResultadoDoPlanoDeConteudo =
  | { status: 'proposto'; itens: number; tirados: number }
  /** O Estrategista não foi chamado por um motivo que não é dele (IA desligada, sem rota, teto, função desligada). */
  | { status: 'sem_ia'; motivo: AiErrorCode | 'funcionario_desligado' | 'funcao_desligada'; voltaEm?: Date }
  /** O pedido espera um dado que ainda vem (a primeira leitura do Instagram, D-PC-21): volta sem contar tentativa. */
  | { status: 'espera'; motivo: string }
  /** Respondeu, e o calendário não passou (ou nem foi chamado: nome político nos dados). Conta como tentativa. */
  | { status: 'recusado'; motivo: string; custo: number }
  /**
   * O plano não pode ser montado (sem o Instagram, duas contas, a metade de uma semana cortada pelo limite de saída):
   * falha de vez, com o motivo para a pessoa e o custo da chamada que falhou, quando houve.
   */
  | { status: 'impossivel'; motivo: string; mensagem: string; custo?: number }
  /** O plano não está mais montando (cancelado, a marca foi arquivada). */
  | { status: 'descartado'; motivo: string };

type Lido =
  | { fim: Exclude<ResultadoDoPlanoDeConteudo, { status: 'proposto' | 'recusado' }> }
  | {
      pedido: PedidoDoCalendario;
      base: BaseDaConferencia;
      pediu: string | null;
      unidade: string | null;
      quem: QuemLe;
      /** O fuso da loja do plano. */
      fuso: string;
      /** Os @ de todas as contas de referência do plano (PC16, parte 2): só para a conferência, nunca para o modelo. */
      contas: string[];
      /** Por onde o plano cria (PC20), conferido no pedido; nulo nas formas que não criam e nos planos de antes da 0207. */
      fonte: FonteDoPlano | null;
    };

/** A fonte da criação gravada no plano (migration 0207): a chave da empresa ou o DMS Graph, com os provedores. */
export interface FonteDoPlano {
  source: MediaCreateSource;
  imagem: MediaCreateProvider;
  video: MediaCreateProvider | null;
  /**
   * O que restava da franquia do DMS Graph quando a pessoa pediu o plano (`ai_create_quota`, D-PC-89): as imagens e os
   * segundos de vídeo. Nulo pela chave da empresa (o preço do provedor, sem franquia) e sem leitura (o Graph decide na hora).
   */
  cota: { imagens: number; segundos: number } | null;
}

/** As opções da criação que o plano pede (as mais baratas): a imagem em 1K; o vídeo de 6 segundos (D-A7-140). */
export const OPCOES_DA_CRIACAO_DO_PLANO = { imagem: { size: '1K', seconds: null }, video: { size: null, seconds: 6 } } as const;

/**
 * O tipo da mídia que o plano cria para o formato: o carrossel criado é uma imagem, o fundo dos cartões (D-PC-87). A mesma
 * regra do worker que cria (`itemForaDaCriacao` com `peloPlano`; ERR-318).
 */
const tipoNoPlano = (formato: string) => tipoDaCriacao(formato, true);

/**
 * As colunas da fila da criação (W15g) para o item que o Estrategista marcou com `criar` (PC20; D-PC-90): o plano põe na
 * fila já na gravação do calendário, pela fonte do plano, e a mídia pronta entra sozinha no item (`ai_create_by = 'plano'`).
 * A ordem dos dias vira a ordem da fila (D-PC-89: a franquia que acabar no meio deixa de fora os mais distantes). Sem a
 * fonte, sem o tipo do formato ou sem o provedor do tipo, nada: o item segue com o pedido de material, a forma de baixo.
 */
export function naFilaDaCriacao(i: Pick<ItemDoCalendario, 'aiCreate' | 'format' | 'position'>, fonte: FonteDoPlano | null, agora: Date) {
  const tipo = i.aiCreate ? tipoNoPlano(i.format) : null;
  const provedor = tipo === 'video' ? (fonte?.video ?? null) : tipo === 'imagem' ? (fonte?.imagem ?? null) : null;
  if (!fonte || !tipo || !provedor || !i.aiCreate) return {};
  return {
    ai_create_by: 'plano',
    ai_create_status: 'na_fila',
    ai_create_kind: tipo,
    ai_create_provider: provedor,
    ai_create_source: fonte.source,
    ai_create_options: OPCOES_DA_CRIACAO_DO_PLANO[tipo],
    ai_create_request: i.aiCreate,
    ai_create_request_key: uuidv7(),
    ai_create_requests: 1,
    ai_create_next_at: new Date(agora.getTime() + i.position).toISOString(),
  };
}

/**
 * A fila da criação do calendário inteiro, na ordem dos itens (o dia e a hora): pela franquia lida no pedido (D-PC-89), a
 * IA cria as que cabem, na ordem dos dias (cada foto, Story ou carrossel usa 1 imagem; cada Reels, os segundos do vídeo), e
 * as outras seguem a forma de baixo, o pedido de material que o item já leva. Pela chave (sem cota), todas vão à fila.
 */
export function filaDoPlano(itens: ReadonlyArray<Pick<ItemDoCalendario, 'aiCreate' | 'format' | 'position'>>, fonte: FonteDoPlano | null, agora: Date) {
  let imagens = fonte?.cota?.imagens ?? Number.POSITIVE_INFINITY;
  let segundos = fonte?.cota?.segundos ?? Number.POSITIVE_INFINITY;
  return itens.map((i) => {
    const fila = naFilaDaCriacao(i, fonte, agora);
    if (!('ai_create_kind' in fila)) return fila;
    if (fila.ai_create_kind === 'video') {
      const s = OPCOES_DA_CRIACAO_DO_PLANO.video.seconds;
      if (segundos < s) return {};
      segundos -= s;
    } else {
      if (imagens < 1) return {};
      imagens -= 1;
    }
    return fila;
  });
}

/**
 * Como o plano cria (PC20; §19.2): só nas formas 3 a 5 e com a fonte gravada no pedido (a constraint da 0207 garante a
 * fonte só nelas). A parte da IA só na forma 4; o vídeo só com o provedor de vídeo. O produto sem foto pela escolha do
 * material (D-PC-88): com o que tem, a vaga cede a um post criado; montando e pedindo, o item espera a foto. Nas outras
 * formas, nulo: o item não cria.
 */
export function criacaoDoPlano(plano: {
  ai_level: string | null;
  ai_share: number | null;
  ai_create_source: string | null;
  ai_create_video_provider: string | null;
  material_choice: string;
}): CriacaoDoPedido | null {
  const forma = plano.ai_level;
  if (!plano.ai_create_source || (forma !== 'completar' && forma !== 'misturar' && forma !== 'tudo_ia')) return null;
  return {
    forma,
    parte: forma === 'misturar' ? plano.ai_share : null,
    video: plano.ai_create_video_provider !== null,
    semFoto: plano.material_choice === 'montar_com_o_que_tem' ? 'trocar' : 'pedir',
  };
}

/** O item que espera alternativas (PC5, parte 3b), com o plano e a marca dele. */
export interface AlvoDaTroca {
  itemId: string;
  planId: string;
  tenantId: string;
  brandId: string;
}

/** O que a troca deu: as alternativas prontas, ou o motivo de não terem vindo (a fila decide o que fazer). */
export type ResultadoDaTrocaNoWorker = Exclude<ResultadoDoPlanoDeConteudo, { status: 'proposto' }> | { status: 'pronto'; alternativas: number };

/**
 * As Fotos que o Estrategista recebe para o calendário (e para a troca de um item): as prontas, as que nunca saíram
 * primeiro, com o último dia em que cada uma saiu num post do Liame (R4): como a foto do post ou como um item do
 * carrossel, dela ou de uma quase igual do grupo (PC3, parte 1; D-PC-37), ou no post do Instagram de onde ela foi trazida
 * (o primeiro uso, PC3, parte 3; D-PC-38; `ultimoUsoDaR4`), e o grupo. Sem as que a escolha automática deixa
 * de lado (PC3, parte 2; D-PC-37, segunda metade: o aviso da qualidade em aberto e a que foi mal, `fotosDeLadoNaEscolha`):
 * o filtro vai no `where`, antes do teto, e a conta "as fotos livres dão no máximo para N itens" do contexto sai desta
 * lista já filtrada. Sem análise e sem medida (a avaliação gravada, a marca antes da PC3), a lista é a de antes. A leitura
 * é a de `midiasDoCalendario` (PC12, parte 2): a conferência do material conta a mesma lista que o Estrategista recebe.
 * Na troca, `semAsPecasDoPlano` (o plano do item): a peça de um item dele não conta como uso da foto (ERR-315).
 */
export async function fotosDoCalendario(tx: Tx, brandId: string, fuso: string, semAsPecasDoPlano?: string): Promise<PedidoDoCalendario['fotos']> {
  return (await midiasDoCalendario(tx, brandId, fuso, semAsPecasDoPlano)).map((f, i) => ({
    ref: `F${i + 1}`,
    id: f.id,
    video: f.kind === 'video',
    produto: f.product,
    descricao: f.description || null,
    ultimoUso: f.ultimo,
    grupo: f.grupo,
  }));
}

const MENSAGEM_SEM_INSTAGRAM = 'Conecte o Instagram da marca em Contas conectadas para o Liame montar o plano.';
const MENSAGEM_DUAS_CONTAS = 'A marca tem duas contas do Instagram: deixe uma só em Contas conectadas e peça o plano de novo.';
/** A metade de uma semana voltou cortada pelo limite de saída: com os mesmos números, ela cortaria de novo. */
export const MENSAGEM_DA_RESPOSTA_CORTADA =
  'Uma semana do plano tem posts demais para o Estrategista montar de uma vez, mesmo dividida em duas partes. Peça o plano de novo com menos posts em "Quantos de cada formato, por semana" ou com um número menor em "O teto por dia".';

/** Uma parte do calendário como está gravada (`content_plan_part`). */
export interface ParteGravada extends ParteDoCalendario {
  id: string;
  /** `esperando` (o Estrategista ainda não montou), `pronta` ou `dividida` (voltou cortada e virou as duas metades). */
  status: 'esperando' | 'pronta' | 'dividida';
  /** Os itens que passaram na conferência da parte e o resumo dela; só na pronta. */
  itens: ItemDoCalendario[] | null;
  resumo: string | null;
  /** Quantos itens a conferência da parte tirou. */
  tirados: number;
  usageId: string | null;
}

type LinhaDaParte = {
  id: string;
  position: number;
  half: number;
  from_day: string;
  to_day: string;
  mix: Record<Formato, number>;
  status: ParteGravada['status'];
  items: ItemDoCalendario[] | null;
  summary: string | null;
  left_out: number;
  usage_id: string | null;
};

const daLinha = (l: LinhaDaParte): ParteGravada => ({
  id: l.id,
  posicao: l.position,
  metade: l.half as ParteGravada['metade'],
  de: l.from_day,
  ate: l.to_day,
  mix: l.mix,
  status: l.status,
  itens: l.items,
  resumo: l.summary,
  tirados: l.left_out,
  usageId: l.usage_id,
});

/** A ordem das partes: a semana, e a primeira metade antes da segunda. */
const naOrdem = (a: ParteDoCalendario, b: ParteDoCalendario): number => a.posicao - b.posicao || a.metade - b.metade;

@Injectable()
export class PlanoDeConteudoEstrategista {
  private readonly logger = new Logger('plano-de-conteudo');

  constructor(
    @Inject(DATABASE) private readonly database: Database | null,
    private readonly gateway: AiGateway,
    private readonly flags: FlagService,
    private readonly conteudo: ConteudoService,
  ) {}

  /** Monta o calendário do plano, parte por parte. O relógio injetado vale para a operação inteira (V34). */
  async gerar(item: ItemDoPlanoDeConteudo, agora = new Date()): Promise<ResultadoDoPlanoDeConteudo> {
    if (!this.database) throw new Error('plano de conteúdo: sem banco');
    const database = this.database;
    const quemDaRotina = { tenantId: item.tenantId, userId: null };
    const naEmpresa = <T>(fn: () => Promise<T>) => naTransacaoDaEmpresa(database, quemDaRotina, fn);
    const descartado = { status: 'descartado' as const, motivo: 'o plano não está mais montando' };

    // ---- 1. leitura, como a empresa (as datas abrem a transação delas e o Pulso fica fora dela)
    const lido = await naEmpresa(() => this.ler(item, agora));
    if ('fim' in lido) return lido.fim;
    const datas = await this.conteudo.datas(lido.quem, { brand_id: item.brandId, unit_id: lido.unidade ?? undefined, from: lido.pedido.de, to: lido.pedido.ate }, agora);
    lido.pedido.datas = this.datasDoPedido(datas.dates);

    // ---- 2. as partes: repartidas na primeira volta e gravadas; nas seguintes, as mesmas. O padrão do nicho é o das contas
    // que o plano marcou ao começar (PC16, parte 2): o mesmo em todas as partes, e nenhum no plano sem conta lida a tempo.
    const comecado = await naEmpresa(() => this.partes(item, lido.pedido));
    if (!comecado) return descartado;
    let partes = comecado.partes;
    lido.pedido.nicho = nichoDasContas(comecado.usadas, lido.contas, lido.fuso);

    // ---- 3. cada parte que espera, na ordem: o Estrategista sem transação aberta, a conferência e a parte gravada
    for (let parte = partes.find((x) => x.status === 'esperando'); parte; parte = partes.find((x) => x.status === 'esperando')) {
      // O que as partes de antes puseram: já agendado no pedido desta (R2) e as fotos delas presas (R4).
      const anteriores = partes.filter((x) => x.status === 'pronta' && naOrdem(x, parte!) < 0).flatMap((x) => x.itens ?? []);
      const pedido = pedidoDaParte(lido.pedido, parte, anteriores);
      const base: BaseDaConferencia = { ...lido.base, fontes: fontesDosNumeros(pedido) };
      let r: Awaited<ReturnType<AiGateway['structured']>>;
      try {
        r = await this.gateway.structured({
          tenantId: item.tenantId,
          brandId: item.brandId,
          // O custo é de quem pediu o plano: conta no limite por pessoa.
          userId: lido.pediu,
          workflow: WORKFLOW_DO_CONTEUDO,
          task: TAREFA_ESTRATEGISTA_CONTEUDO,
          promptVersion: `${PROMPT_ESTRATEGISTA_CONTEUDO.key}@${PROMPT_ESTRATEGISTA_CONTEUDO.version}`,
          instructions: PROMPT_ESTRATEGISTA_CONTEUDO.content,
          context: contextoDoCalendario(pedido),
          messages: [{ role: 'user', content: mensagemDoCalendario(pedido) }],
          schema: RespostaDoCalendario,
        });
      } catch (err) {
        if (!(err instanceof AiError)) throw err;
        const custo = err.detalhe.custoUsdMicros ?? 0;
        if (err.detalhe.cortada) {
          // Cortada pelo limite de saída: o mesmo pedido cortaria de novo. A semana vira as duas metades (uma vez só).
          const metades = metadesDaParte(lido.pedido, parte);
          this.logger.warn(`plano ${item.id}: a parte de ${parte.de} a ${parte.ate} voltou cortada pelo limite de saída${metades ? '; vira as duas metades' : '; o plano falha'}`);
          if (!metades) return { status: 'impossivel', motivo: 'resposta_cortada', mensagem: MENSAGEM_DA_RESPOSTA_CORTADA, custo };
          const depois = await naEmpresa(() => this.dividir(item, parte!, metades, custo));
          if (!depois) return descartado;
          partes = depois;
          continue;
        }
        // Fora do ar e entrada grande contam como tentativa (com o que a chamada custou); o resto volta para a fila sem contar.
        return err.code === 'indisponivel' || err.code === 'entrada-grande' ? { status: 'recusado', motivo: err.code, custo } : { status: 'sem_ia', motivo: err.code, voltaEm: err.detalhe.voltaEm };
      }

      // A correção (PC16, parte 2; a saída (b)): a conferência tirou item e falta item para o mix → uma segunda chamada, com
      // o motivo de cada item tirado, pede só os que faltam. Sem item tirado, nenhuma chamada a mais. Vale o calendário
      // junto quando ele passa com mais itens; senão, a primeira resposta, como antes.
      let calendario = calendarioDaResposta(r.object, pedido, base);
      let tirados = calendario.ok ? calendario.tirados.length : 0;
      let custoDaParte = r.costUsdMicros;
      const correcao = correcaoDoCalendario(r.object, pedido, base);
      if (correcao) {
        const segunda = await this.corrigir(item, lido.pediu, correcao);
        custoDaParte += segunda.custo;
        const corrigido = calendarioCorrigido(calendario, correcao, segunda.bruto, pedido, base);
        calendario = corrigido.resultado;
        tirados = corrigido.tirados;
        this.logger.log(
          `plano ${item.id}: a correção da parte de ${parte.de} a ${parte.ate} pediu ${correcao.faltam} item(ns) no lugar de ${correcao.tirados} tirado(s); ${corrigido.resposta ? `${corrigido.novos} voltaram` : 'ficou a primeira resposta'}${corrigido.motivosDosNovos.length ? ` (${corrigido.motivosDosNovos.slice(0, 4).join(' | ')})` : ''}; uso ${segunda.usageId ?? 'sem uso'}`,
        );
      }
      if (!calendario.ok) {
        this.logger.warn(`calendário do Estrategista recusado na parte de ${parte.de} a ${parte.ate} (${calendario.recusa}: ${calendario.detalhe.slice(0, 6).join(' | ')}); uso ${r.usageId}`);
        await registrarRecusa(database, {
          tenantId: item.tenantId,
          brandId: item.brandId,
          userId: null,
          usageId: r.usageId,
          member: ESTRATEGISTA.key,
          workflow: WORKFLOW_DO_CONTEUDO,
          kind: calendario.recusa,
          rules: calendario.recusa === 'compliance' ? calendario.detalhe.map((d) => d.replace(/^resumo: /, '')) : undefined,
          rulesVersion: calendario.recusa === 'compliance' ? REGRAS_DE_TEXTO_VERSAO : null,
        });
        return { status: 'recusado', motivo: calendario.recusa, custo: custoDaParte };
      }
      if (calendario.tirados.length) {
        this.logger.log(`plano ${item.id}: ${calendario.tirados.length} item(ns) fora das regras saíram (${calendario.tirados.slice(0, 4).flatMap((t) => t.motivos).join(' | ')}); uso ${r.usageId}`);
      }
      const montado = calendario;
      const depois = await naEmpresa(() => this.parteMontada(item, parte!, { resumo: montado.resumo, itens: montado.itens, tirados }, custoDaParte, r.usageId));
      if (!depois) return descartado;
      partes = depois;
    }

    // ---- 4. o calendário inteiro: as regras que cruzam as partes, e a gravação numa transação curta da empresa
    const prontas = partes.filter((x) => x.status === 'pronta').sort(naOrdem);
    const inteiro = calendarioDasPartes(
      prontas.map((x) => ({ de: x.de, ate: x.ate, resumo: x.resumo ?? '', itens: x.itens ?? [] })),
      lido.pedido,
      lido.base,
    );
    if (!inteiro.ok) {
      // Não passou junto (a foto saiu de Fotos entre uma volta e outra, o mix inteiro): as partes se refazem na próxima
      // tentativa, que conta como as outras.
      this.logger.warn(`plano ${item.id}: o calendário inteiro não passou (${inteiro.recusa}: ${inteiro.detalhe.slice(0, 6).join(' | ')}); as partes se refazem`);
      await naEmpresa(() => this.refazerAsPartes(item));
      return { status: 'recusado', motivo: inteiro.recusa, custo: 0 };
    }
    const tirados = prontas.reduce((s, x) => s + x.tirados, 0) + inteiro.tirados.length;
    return naEmpresa(() => this.gravar(item, { resumo: inteiro.resumo, itens: inteiro.itens, tirados, partes: prontas.length, usageId: prontas[prontas.length - 1]?.usageId ?? null, agora, fonte: lido.fonte }));
  }

  /**
   * A segunda chamada da parte (a correção, PC16 parte 2): o mesmo prompt e a mesma versão, o contexto do pedido da
   * correção (os itens que ficaram como agendados, o mix só do que falta) e a mensagem com o motivo de cada item tirado.
   * Sem transação aberta, como a primeira. A falha da IA (cortada, fora do ar, limite) não derruba a parte: fica a primeira
   * resposta, e o que a chamada custou conta no plano (D-PC-29).
   */
  private async corrigir(item: ItemDoPlanoDeConteudo, pediu: string | null, c: CorrecaoDoCalendario): Promise<{ bruto: unknown; custo: number; usageId: string | null }> {
    try {
      const r = await this.gateway.structured({
        tenantId: item.tenantId,
        brandId: item.brandId,
        userId: pediu,
        workflow: WORKFLOW_DO_CONTEUDO,
        task: TAREFA_ESTRATEGISTA_CONTEUDO,
        promptVersion: `${PROMPT_ESTRATEGISTA_CONTEUDO.key}@${PROMPT_ESTRATEGISTA_CONTEUDO.version}`,
        instructions: PROMPT_ESTRATEGISTA_CONTEUDO.content,
        context: contextoDoCalendario(c.pedido),
        messages: [{ role: 'user', content: c.mensagem }],
        schema: RespostaDaCorrecao,
      });
      return { bruto: r.object, custo: r.costUsdMicros, usageId: r.usageId };
    } catch (err) {
      if (!(err instanceof AiError)) throw err;
      this.logger.warn(`plano ${item.id}: a correção não veio (${err.code}); fica a primeira resposta`);
      return { bruto: null, custo: err.detalhe.custoUsdMicros ?? 0, usageId: null };
    }
  }

  /**
   * As partes do plano montando, na ordem, e as contas de referência cujo padrão o calendário usa. Na primeira volta, as
   * partes são repartidas pelo pedido de agora (`partesDoPeriodo`) e gravadas, e as contas lidas naquele instante ficam
   * marcadas (`marcarAsContasUsadas`), com o plano travado: as voltas seguintes, o recomeço das partes e a troca usam as
   * mesmas, mesmo que o agendado mude ou outra conta seja lida depois. O plano com partes e sem a marca (começado antes da
   * migration 0201) segue sem o padrão. Nulo se o plano não está mais montando.
   */
  private async partes(item: ItemDoPlanoDeConteudo, pedido: PedidoDoCalendario): Promise<{ partes: ParteGravada[]; usadas: ContaDoNicho[] } | null> {
    const tx = currentTx();
    const plano = (
      await tx.execute<{ status: string; niche_accounts_used: number | null }>(sql`select status, niche_accounts_used from liame.content_plan where id = ${item.id} for update`)
    ).rows[0];
    if (!plano || plano.status !== 'montando') return null;
    const lidas = await this.lerPartes(tx, item);
    if (lidas.length) return { partes: lidas, usadas: await this.contasUsadas(tx, item) };
    await this.inserirPartes(tx, item, partesDoPeriodo(pedido));
    if (plano.niche_accounts_used === null) await this.marcarAsContasUsadas(tx, item);
    return { partes: await this.lerPartes(tx, item), usadas: await this.contasUsadas(tx, item) };
  }

  /**
   * Marca as contas de referência cujo padrão o calendário usa (PC16, parte 2): as lidas com post no período, no instante
   * em que o Estrategista começa, e a contagem no plano (0: começou sem o padrão, nenhuma estava pronta). Uma vez por plano.
   * O `case` garante a ordem: o número de posts só é lido quando é número.
   */
  private async marcarAsContasUsadas(tx: Tx, item: ItemDoPlanoDeConteudo): Promise<void> {
    await tx.execute(sql`
      with usadas as (
        update liame.content_plan_reference r
           set used_in_plan = true, updated_at = now()
         where r.plan_id = ${item.id} and r.tenant_id = ${item.tenantId} and r.status = 'lida' and r.pattern is not null
           and case when jsonb_typeof(r.pattern -> 'posts') = 'number' then (r.pattern ->> 'posts')::numeric > 0 else false end
        returning r.id)
      update liame.content_plan set niche_accounts_used = (select count(*) from usadas)
       where id = ${item.id} and tenant_id = ${item.tenantId} and niche_accounts_used is null`);
  }

  /** As contas de referência que o plano marcou como usadas, na ordem do pedido. */
  private async contasUsadas(tx: Tx, item: ItemDoPlanoDeConteudo): Promise<ContaDoNicho[]> {
    return (
      await tx.execute<ContaDoNicho>(sql`
        select username, pattern, themes, read_at from liame.content_plan_reference
         where plan_id = ${item.id} and tenant_id = ${item.tenantId} and used_in_plan
         order by position limit ${CONTENT_PLAN_REFERENCE_MAX}`)
    ).rows;
  }

  private async lerPartes(tx: Tx, item: ItemDoPlanoDeConteudo): Promise<ParteGravada[]> {
    return (
      await tx.execute<LinhaDaParte>(sql`
        select id, position, half, to_char(from_day, 'YYYY-MM-DD') as from_day, to_char(to_day, 'YYYY-MM-DD') as to_day, mix, status, items, summary,
               left_out, usage_id
          from liame.content_plan_part where plan_id = ${item.id} and tenant_id = ${item.tenantId}
         order by position, half`)
    ).rows.map(daLinha);
  }

  /** As partes novas numa instrução só; a que já existe (a mesma semana e metade) fica como está. */
  private async inserirPartes(tx: Tx, item: ItemDoPlanoDeConteudo, partes: readonly ParteDoCalendario[]): Promise<void> {
    if (!partes.length) return;
    const linhas = partes.map((x) => ({ id: uuidv7(), position: x.posicao, half: x.metade, from_day: x.de, to_day: x.ate, mix: x.mix }));
    await tx.execute(sql`
      insert into liame.content_plan_part (id, tenant_id, plan_id, position, half, from_day, to_day, mix)
      select x.id, ${item.tenantId}, ${item.id}, x.position, x.half, x.from_day, x.to_day, x.mix
        from jsonb_to_recordset(${JSON.stringify(linhas)}::jsonb) as x(id uuid, position smallint, half smallint, from_day date, to_day date, mix jsonb)
      on conflict (plan_id, position, half) do nothing`);
  }

  /**
   * O custo de uma chamada vai ao plano na hora (D-PC-29: todas as chamadas contam, a que deu certo, a cortada e a
   * repetida por outra volta). Devolve a situação do plano depois da soma.
   */
  private async somarAoPlano(tx: Tx, item: ItemDoPlanoDeConteudo, custo: number): Promise<string | null> {
    return (
      (
        await tx.execute<{ status: string }>(sql`
          update liame.content_plan
             set ai_cost_usd_micros = case when ${custo}::bigint > 0 then coalesce(ai_cost_usd_micros, 0) + ${custo}::bigint else ai_cost_usd_micros end,
                 updated_at = now()
           where id = ${item.id} and tenant_id = ${item.tenantId}
          returning status`)
      ).rows[0]?.status ?? null
    );
  }

  /** A parte que voltou cortada vira as duas metades; o custo da chamada entra no plano e na parte. Nula se o plano saiu de montando. */
  private async dividir(item: ItemDoPlanoDeConteudo, parte: ParteGravada, metades: readonly ParteDoCalendario[], custo: number): Promise<ParteGravada[] | null> {
    const tx = currentTx();
    if ((await this.somarAoPlano(tx, item, custo)) !== 'montando') return null;
    const r = await tx.execute(sql`
      update liame.content_plan_part set status = 'dividida', ai_cost_usd_micros = ai_cost_usd_micros + ${custo}::bigint, updated_at = now()
       where id = ${parte.id} and status = 'esperando'
      returning id`);
    if (r.rows.length) await this.inserirPartes(tx, item, metades);
    return this.lerPartes(tx, item);
  }

  /**
   * A parte conferida fica gravada antes da próxima (os itens, o resumo, quantos saíram, o custo e a chamada): repetir não
   * a refaz nem a cobra de novo. Se outra volta já a gravou, fica a dela. Nula se o plano saiu de montando.
   */
  private async parteMontada(
    item: ItemDoPlanoDeConteudo,
    parte: ParteGravada,
    g: { resumo: string; itens: ItemDoCalendario[]; tirados: number },
    custo: number,
    usageId: string,
  ): Promise<ParteGravada[] | null> {
    const tx = currentTx();
    if ((await this.somarAoPlano(tx, item, custo)) !== 'montando') return null;
    await tx.execute(sql`
      update liame.content_plan_part
         set status = 'pronta', items = ${JSON.stringify(g.itens)}::jsonb, summary = ${g.resumo}, left_out = ${g.tirados},
             ai_cost_usd_micros = ai_cost_usd_micros + ${custo}::bigint, usage_id = ${usageId}, updated_at = now()
       where id = ${parte.id} and status = 'esperando'`);
    return this.lerPartes(tx, item);
  }

  /** O calendário inteiro não passou: as partes saem, e a próxima tentativa reparte e monta de novo. */
  private async refazerAsPartes(item: ItemDoPlanoDeConteudo): Promise<void> {
    await currentTx().execute(sql`delete from liame.content_plan_part where plan_id = ${item.id} and tenant_id = ${item.tenantId}`);
  }

  /** As datas do período como vão ao modelo: a referência (D1, D2…) e a chave guardada no item. */
  private datasDoPedido(datas: readonly ContentDate[]): PedidoDoCalendario['datas'] {
    return datas.slice(0, DATAS_NO_PEDIDO).map((d, i) => ({
      ref: `D${i + 1}`,
      chave: chaveDaData(d.origin, d.day, d.name),
      dia: d.day,
      fim: d.end_day,
      nome: d.name,
      tipo: d.kind.replaceAll('_', ' '),
      fonte: d.source.name,
      combinaComOCardapio: d.menu_match,
    }));
  }

  /** O que a geração precisa, na transação da empresa (o plano montando; na troca, o proposto). */
  private async ler(item: ItemDoPlanoDeConteudo, agora: Date, situacao: 'montando' | 'proposto' = 'montando'): Promise<Lido> {
    const tx = currentTx();
    const plano = (
      await tx.execute<{
        status: string;
        unit_id: string | null;
        from_day: string;
        to_day: string;
        objective: Objetivo;
        highlight: { kind: 'produto' | 'oferta' | 'evento'; label: string } | null;
        channels: string[];
        mix: PedidoDoCalendario['mix'];
        daily_cap: { feed: number; stories: number; feed_gap_min: number };
        goal: { metric: string; target: number } | null;
        created_by: string | null;
        ai_level: string | null;
        ai_share: number | null;
        direction_items: ContentPlanDirectionItem[] | null;
        ai_create_source: MediaCreateSource | null;
        ai_create_image_provider: MediaCreateProvider | null;
        ai_create_video_provider: MediaCreateProvider | null;
        ai_create_quota: { images: number; seconds: number } | null;
        material_choice: string;
      }>(sql`
        select status, unit_id, to_char(from_day, 'YYYY-MM-DD') as from_day, to_char(to_day, 'YYYY-MM-DD') as to_day, objective, highlight,
               channels, mix, daily_cap, goal, created_by, ai_level, ai_share, direction_items, ai_create_source, ai_create_image_provider,
               ai_create_video_provider, ai_create_quota, material_choice
          from liame.content_plan where id = ${item.id}`)
    ).rows[0];
    if (!plano || plano.status !== situacao) return { fim: { status: 'descartado', motivo: `o plano não está mais ${situacao}` } };
    const marca = (await tx.execute<{ id: string; name: string }>(sql`select id, name from liame.brand where id = ${item.brandId} and archived_at is null`)).rows[0];
    if (!marca) return { fim: { status: 'descartado', motivo: 'a marca foi arquivada' } };
    const contexto = this.flags.context({ tenantId: item.tenantId, brandId: item.brandId });
    if (!(await this.flags.isEnabled(FLAG_DO_PLANO_DE_CONTEUDO, contexto))) return { fim: { status: 'sem_ia', motivo: 'funcao_desligada' } };
    if (!(await funcionarioAtivo(tx, { tenantId: item.tenantId, brandId: item.brandId, agentKey: ESTRATEGISTA.key, ativoPorPadrao: ESTRATEGISTA.ativoPorPadrao }))) {
      return { fim: { status: 'sem_ia', motivo: 'funcionario_desligado' } };
    }
    // Uso político ou eleitoral é proibido nos Termos (A3-15): com campanha ou conta de nome político, a IA nem é chamada.
    if (nomesPoliticos(await nomesDaMarca(tx, item.brandId)).length) return { fim: { status: 'impossivel', motivo: 'conteudo_politico', mensagem: 'O Liame não monta plano para esta marca agora. Fale com o suporte.' } };

    // Quem lê: a rotina, como quem pediu, com as vendas (o ranking e os pedidos por hora são números somados).
    const quem: QuemLe = { tenantId: item.tenantId, userId: plano.created_by, permissions: new Set(['vendas.ver']) };
    const raio = await this.conteudo.raioXDoInstagram(quem, item.brandId, agora);
    if (raio.availability.status === 'sem_conta') return { fim: { status: 'impossivel', motivo: 'sem_instagram', mensagem: MENSAGEM_SEM_INSTAGRAM } };
    if (raio.availability.status === 'duas_contas') return { fim: { status: 'impossivel', motivo: 'duas_contas', mensagem: MENSAGEM_DUAS_CONTAS } };
    // Sem o raio-x pronto, o pedido espera (D-PC-21): a primeira leitura do Instagram ainda não terminou.
    if (!raio.xray || !raio.xray.coverage.first_read_done) return { fim: { status: 'espera', motivo: 'primeira_leitura' } };
    const raioX: ContentInstagramXray | null = raio.xray.coverage.with_metrics >= POSTS_MINIMOS_DO_RAIO_X ? raio.xray : null;

    const produtos = await this.conteudo.produtos(quem, item.brandId, plano.unit_id ?? undefined, agora);
    const fuso =
      (
        await tx.execute<{ timezone: string | null }>(sql`
          select timezone from liame.unit where brand_id = ${item.brandId} ${plano.unit_id ? sql`and id = ${plano.unit_id}` : sql``} order by created_at, id limit 1`)
      ).rows[0]?.timezone ?? 'America/Sao_Paulo';
    // O que já está agendado ou publicado nos dias do plano (fora dele): conta no teto do dia. A peça de um item DESTE plano
    // (PC13) não conta: o item já entra por conta própria (os outros, na troca, e o próprio sai para dar lugar à
    // alternativa); contada, ela ocupava o dia do item e a troca com a peça pronta voltava sempre recusada (ERR-315).
    const agendados = (
      await tx.execute<{ day: string; time: string; format: string }>(sql`
        select to_char(p.publish_at at time zone ${fuso}, 'YYYY-MM-DD') as day, to_char(p.publish_at at time zone ${fuso}, 'HH24:MI') as time, p.format
          from liame.social_post p
         where p.brand_id = ${item.brandId}
           and p.publish_at >= (${plano.from_day}::date)::timestamp at time zone ${fuso}
           and p.publish_at < (${plano.to_day}::date + 1)::timestamp at time zone ${fuso}
           and ${postQueConta(sql`p`)}
           and not exists (select 1 from liame.content_plan_item pi where pi.plan_id = ${item.id} and pi.post_id = p.id)
         order by p.publish_at
         limit 200`)
    ).rows.map((a) => ({ day: a.day, time: a.time, format: a.format === 'story' ? ('story' as const) : ('feed' as const) }));
    // As formas que criam (PC20; §19.2): com a fonte conferida no pedido. Na forma 5, o material da marca fica de fora, menos a
    // foto real do produto (L1): só ela entra, no item do produto.
    const criacao = criacaoDoPlano(plano);
    // A peça de um item deste plano não prende a foto (ERR-315; a mesma regra do teto do dia, acima).
    const todasAsFotos = await fotosDoCalendario(tx, item.brandId, fuso, item.id);
    const fotos = criacao?.forma === 'tudo_ia' ? todasAsFotos.filter((f) => f.produto !== null) : todasAsFotos;
    const dossie = await dossieParaOModelo(marca.id, marca.name);
    const ranking = produtos.ranking;
    // As contas de referência do plano (PC16, parte 2): o padrão das que o plano marcou como usadas vai ao Estrategista (na
    // geração, `gerar` o refaz com as marcadas ao começar); os @ de todas ficam só na conferência.
    const contas = (
      await tx.execute<ContaDoNicho & { used_in_plan: boolean }>(sql`
        select username, pattern, themes, read_at, used_in_plan from liame.content_plan_reference
         where plan_id = ${item.id} and tenant_id = ${item.tenantId} order by position limit ${CONTENT_PLAN_REFERENCE_MAX}`)
    ).rows;
    const arrobas = contas.map((c) => c.username);
    const pedido: PedidoDoCalendario = {
      marca: marca.name,
      dossie: dossie?.texto ?? null,
      hoje: diaNoFuso(agora, fuso),
      de: plano.from_day,
      ate: plano.to_day,
      objetivo: plano.objective,
      destaque: plano.highlight ? { kind: plano.highlight.kind, label: plano.highlight.label } : null,
      canais: plano.channels,
      mix: plano.mix,
      teto: { feed: plano.daily_cap.feed ?? 1, stories: plano.daily_cap.stories ?? 3, feedGapMin: plano.daily_cap.feed_gap_min ?? 180 },
      meta: plano.goal,
      agendados,
      raioX,
      vendasPorHora: raio.sales_by_hour,
      produtos: ranking
        ? ranking.products.slice(0, PRODUTOS_NO_PEDIDO).map((pr) => ({ codigo: pr.code, nome: pr.name, pedidos: pr.orders, tendencia: pr.trend, destaques: pr.highlights }))
        : null,
      datas: [],
      fotos,
      nicho: nichoDasContas(
        contas.filter((c) => c.used_in_plan),
        arrobas,
        fuso,
      ),
      criacao,
      // A direção (D-PC-91 e D-PC-92): só as linhas que a leitura marcou como "Vai seguir"; o texto colado nunca vem.
      direcao: (plano.direction_items ?? []).filter((d) => d.status === 'segue').map((d) => d.text),
    };
    const nomes = [marca.name, ...(pedido.produtos ?? []).flatMap((pr) => [pr.codigo, pr.nome]), ...fotos.flatMap((f) => [f.produto ?? '', f.descricao ?? '']).filter(Boolean)];
    // A R8 (PC12, parte 1): com o vídeo montado ligado, o Reels com foto vale como montagem; sem ele, vira o pedido de vídeo.
    const montagemDoReels = await this.flags.isEnabled(FLAG_DO_VIDEO_MONTADO, contexto);
    return {
      pedido,
      base: { daMarca: await proibidasDaMarca(marca.id), nomes, fontes: [], quotaLeft: null, montagemDoReels, contasDeReferencia: arrobas },
      pediu: plano.created_by,
      unidade: plano.unit_id,
      quem,
      fuso,
      contas: arrobas,
      fonte: criacao && plano.ai_create_source && plano.ai_create_image_provider
        ? {
            source: plano.ai_create_source,
            imagem: plano.ai_create_image_provider,
            video: plano.ai_create_video_provider,
            cota: plano.ai_create_quota ? { imagens: plano.ai_create_quota.images, segundos: plano.ai_create_quota.seconds } : null,
          }
        : null,
    };
  }

  /**
   * Grava os itens e o plano passa a `proposto`; o plano que saiu de `montando` no meio do caminho é descartado. O custo
   * não entra aqui: cada chamada já o somou ao plano quando a parte dela foi gravada.
   */
  private async gravar(
    item: ItemDoPlanoDeConteudo,
    g: { resumo: string; itens: ItemDoCalendario[]; tirados: number; partes: number; usageId: string | null; agora: Date; fonte: FonteDoPlano | null },
  ): Promise<ResultadoDoPlanoDeConteudo> {
    const tx = currentTx();
    const atual = (await tx.execute<{ status: string }>(sql`select status from liame.content_plan where id = ${item.id} for update`)).rows[0];
    if (!atual || atual.status !== 'montando') return { status: 'descartado', motivo: 'o plano não está mais montando' };
    // Os itens numa instrução só (1 request + set-based): a lista vai como JSON e o banco abre em linhas.
    // A fila da criação pela franquia lida no pedido, na ordem dos itens (D-PC-89).
    const filas = filaDoPlano(g.itens, g.fonte, g.agora);
    const linhas = g.itens.map((i, n) => ({
      ...filas[n],
      // O produto que a vaga esperava (D-PC-88): o código e o que fotografar com o celular, para voltar a ele.
      waiting_product_code: i.productWaiting?.code ?? null,
      waiting_photo_request: i.productWaiting?.photo ?? null,
      id: uuidv7(),
      position: i.position,
      day: i.day,
      time: i.time,
      format: i.format,
      pillar: i.pillar,
      metric: i.metric,
      photo_id: i.photoId,
      photo_to_produce: i.photoToProduce,
      template: i.template ?? null,
      idea: i.idea,
      cta: i.cta,
      product_code: i.productCode,
      date_ref: i.dateRef,
      why: i.why,
      trial_reel: i.trialReel,
      checks: i.checks,
    }));
    await tx.execute(sql`
      insert into liame.content_plan_item (id, tenant_id, plan_id, position, day, time_local, format, pillar, metric, photo_id, photo_to_produce,
                                           template, idea, cta, product_code, date_ref, why, trial_reel, checks,
                                           ai_create_by, ai_create_status, ai_create_kind, ai_create_provider, ai_create_source, ai_create_options,
                                           ai_create_request, ai_create_request_key, ai_create_requests, ai_create_next_at,
                                           waiting_product_code, waiting_photo_request)
      select x.id, ${item.tenantId}, ${item.id}, x.position, x.day, x.time::time, x.format, x.pillar, x.metric, x.photo_id, x.photo_to_produce,
             x.template, x.idea, x.cta, x.product_code, x.date_ref, x.why, x.trial_reel, coalesce(x.checks, '[]'::jsonb),
             x.ai_create_by, x.ai_create_status, x.ai_create_kind, x.ai_create_provider, x.ai_create_source, x.ai_create_options,
             x.ai_create_request, x.ai_create_request_key, coalesce(x.ai_create_requests, 0), x.ai_create_next_at,
             x.waiting_product_code, x.waiting_photo_request
        from jsonb_to_recordset(${JSON.stringify(linhas)}::jsonb) as x(
          id uuid, position smallint, day date, time text, format text, pillar text, metric text, photo_id uuid, photo_to_produce jsonb,
          template text, idea text, cta text, product_code text, date_ref text, why text, trial_reel boolean, checks jsonb,
          ai_create_by text, ai_create_status text, ai_create_kind text, ai_create_provider text, ai_create_source text, ai_create_options jsonb,
          ai_create_request text, ai_create_request_key uuid, ai_create_requests smallint, ai_create_next_at timestamptz,
          waiting_product_code text, waiting_photo_request text)`);
    await tx.execute(sql`
      update liame.content_plan
         set status = 'proposto', summary = ${g.resumo}, error = null, last_error = null, next_attempt_at = null,
             updated_at = ${g.agora.toISOString()}::timestamptz
       where id = ${item.id}`);
    await writeAudit(tx, {
      tenantId: item.tenantId,
      actorType: 'agent',
      actorId: null,
      actorLabel: 'Estrategista',
      action: 'plano_conteudo.propor',
      resourceType: 'content_plan',
      resourceId: item.id,
      after: { itens: g.itens.length, tirados: g.tirados, partes: g.partes, usage_id: g.usageId },
      traceId: activeTraceId(),
      origin: 'worker',
      agent: ESTRATEGISTA.key,
    });
    return { status: 'proposto', itens: g.itens.length, tirados: g.tirados };
  }

  /**
   * As alternativas de um item (PC5, parte 3b; D-PC-23): lê o plano proposto como na geração, monta o pedido da troca (o
   * resto do plano entra como agendado), chama o Estrategista e confere cada alternativa como um calendário de um item.
   * Uma chamada só por pedido: sem alternativa que passe, a troca falha com o motivo e a pessoa pede de novo.
   */
  async alternativas(alvo: AlvoDaTroca, agora = new Date()): Promise<ResultadoDaTrocaNoWorker> {
    if (!this.database) throw new Error('plano de conteúdo: sem banco');
    const quemDaRotina = { tenantId: alvo.tenantId, userId: null };
    const lido = await naTransacaoDaEmpresa(this.database, quemDaRotina, async () => {
      const base = await this.ler({ id: alvo.planId, tenantId: alvo.tenantId, brandId: alvo.brandId }, agora, 'proposto');
      if ('fim' in base) return base;
      const itens = (
        await currentTx().execute<{
          id: string;
          day: string;
          time: string;
          format: Formato;
          idea: string;
          photo_id: string | null;
          photo_group: string | null;
          status: string;
          alternatives_status: string | null;
          change_request: string | null;
          change_to: string | null;
          /** As alternativas que esperam a escolha (`pronto`): a ideia e a foto de cada uma, com o grupo dela. */
          esperando: Array<{ idea: string; photo_id: string | null; photo_group: string | null }>;
        }>(sql`
          select i.id, to_char(i.day, 'YYYY-MM-DD') as day, to_char(i.time_local, 'HH24:MI') as time, i.format, i.idea, i.photo_id,
                 ${grupoDaFoto(sql`i.photo_id`)} as photo_group, i.status, i.alternatives_status, i.change_request, i.change_to,
                 case when i.alternatives_status = 'pronto' then
                   (select coalesce(jsonb_agg(jsonb_build_object('idea', alt.x->>'idea', 'photo_id', alt.x->>'photo_id',
                                                                 'photo_group', ${grupoDaFoto(sql`(alt.x->>'photo_id')::uuid`)})), '[]'::jsonb)
                      from jsonb_array_elements(coalesce(i.alternatives, '[]'::jsonb)) as alt(x))
                 else '[]'::jsonb end as esperando
            from liame.content_plan_item i where i.plan_id = ${alvo.planId} and i.status in ('proposto', 'trocado')
           order by i.day, i.time_local, i.id`)
      ).rows;
      const alvoDoItem = itens.find((i) => i.id === alvo.itemId);
      if (!alvoDoItem || alvoDoItem.alternatives_status !== 'pedido') return { fim: { status: 'descartado' as const, motivo: 'o item não espera mais alternativas' } };
      const deFora = itens.filter((i) => i.id !== alvo.itemId);
      // O grupo das quase iguais da foto de cada outro item (D-PC-37): a quase igual dela também fica presa. A foto das
      // alternativas que ainda esperam a escolha também (PC21, parte 2: a pessoa pode ficar com a nova; sem repetir a foto),
      // só como foto presa: o item delas já ocupa a vaga dele no dia.
      const outros = deFora.map((i) => ({ day: i.day, time: i.time, format: i.format, photoId: i.photo_id, photoGroup: i.photo_group }));
      const presas = deFora.flatMap((i) => i.esperando.filter((a) => a.photo_id).map((a) => ({ day: i.day, photoId: a.photo_id, photoGroup: a.photo_group })));
      // O pedido da pessoa pelo "Pedir alteração" (PC21): a troca devolve uma ideia, com o pedido como dado, e o Estrategista
      // vê as ideias dos outros itens do mesmo dia (as de agora e as novas que esperam a escolha), para não repetir (D-PC-94).
      const pedido = alvoDoItem.change_to === 'estrategista' ? alvoDoItem.change_request : null;
      const doDia = pedido ? deFora.filter((i) => i.day === alvoDoItem.day).flatMap((i) => [i.idea, ...i.esperando.map((a) => a.idea)]) : [];
      return { ...base, item: { day: alvoDoItem.day, time: alvoDoItem.time, format: alvoDoItem.format, idea: alvoDoItem.idea, pedido, doDia }, outros, presas };
    });
    if ('fim' in lido) return lido.fim;
    const datas = await this.conteudo.datas(lido.quem, { brand_id: alvo.brandId, unit_id: lido.unidade ?? undefined, from: lido.pedido.de, to: lido.pedido.ate }, agora);
    lido.pedido.datas = this.datasDoPedido(datas.dates);
    // As alternativas não criam com a IA (PC20): a alternativa guardada não leva a fila da criação; na gaveta, a pessoa cria
    // o item trocado pelo "Criar com IA", como na W15g.
    const pedido = pedidoDaTroca({ ...lido.pedido, criacao: null }, lido.item, lido.outros, lido.presas);
    const contexto = contextoDoCalendario(pedido);
    lido.base.fontes = fontesDosNumeros(pedido);

    let r: Awaited<ReturnType<AiGateway['structured']>>;
    try {
      r = await this.gateway.structured({
        tenantId: alvo.tenantId,
        brandId: alvo.brandId,
        userId: lido.pediu,
        workflow: WORKFLOW_DO_CONTEUDO,
        task: TAREFA_ESTRATEGISTA_CONTEUDO,
        promptVersion: `${PROMPT_ESTRATEGISTA_CONTEUDO.key}@${PROMPT_ESTRATEGISTA_CONTEUDO.version}`,
        instructions: PROMPT_ESTRATEGISTA_CONTEUDO.content,
        context: contexto,
        messages: [{ role: 'user', content: mensagemDaTroca(lido.item) }],
        schema: RespostaDoCalendario,
      });
    } catch (err) {
      if (!(err instanceof AiError)) throw err;
      // A troca é de um item: cortada ou fora do ar, conta como recusa, com o que a chamada custou.
      return err.code === 'indisponivel' || err.code === 'entrada-grande' ? { status: 'recusado', motivo: err.code, custo: err.detalhe.custoUsdMicros ?? 0 } : { status: 'sem_ia', motivo: err.code };
    }
    const troca = alternativasDaResposta(r.object, pedido, lido.item, lido.base);
    if (!troca.ok) {
      this.logger.warn(`alternativas do Estrategista recusadas (${troca.recusa}: ${troca.detalhe.slice(0, 6).join(' | ')}); uso ${r.usageId}`);
      await registrarRecusa(this.database, {
        tenantId: alvo.tenantId,
        brandId: alvo.brandId,
        userId: null,
        usageId: r.usageId,
        member: ESTRATEGISTA.key,
        workflow: WORKFLOW_DO_CONTEUDO,
        kind: troca.recusa,
        rules: troca.recusa === 'compliance' ? troca.detalhe.map((d) => d.replace(/^resumo: /, '')) : undefined,
        rulesVersion: troca.recusa === 'compliance' ? REGRAS_DE_TEXTO_VERSAO : null,
      });
      return { status: 'recusado', motivo: troca.recusa, custo: r.costUsdMicros };
    }
    const alternativas = troca.alternativas.map((a) => ({
      pillar: a.pillar,
      metric: a.metric,
      photo_id: a.photoId,
      photo_to_produce: a.photoToProduce,
      idea: a.idea,
      cta: a.cta,
      product_code: a.productCode,
      date_ref: a.dateRef,
      why: a.why,
      trial_reel: a.trialReel,
      checks: a.checks,
    }));
    return naTransacaoDaEmpresa(this.database, quemDaRotina, async () => {
      const tx = currentTx();
      const atual = (
        await tx.execute<{ alternatives_status: string | null; plano: string }>(sql`
          select i.alternatives_status, p.status as plano from liame.content_plan_item i join liame.content_plan p on p.id = i.plan_id
           where i.id = ${alvo.itemId} for update of i, p`)
      ).rows[0];
      if (!atual || atual.alternatives_status !== 'pedido' || atual.plano !== 'proposto') return { status: 'descartado' as const, motivo: 'o item não espera mais alternativas' };
      await tx.execute(sql`
        update liame.content_plan_item set alternatives_status = 'pronto', alternatives = ${JSON.stringify(alternativas)}::jsonb, alternatives_error = null, updated_at = ${agora.toISOString()}::timestamptz
         where id = ${alvo.itemId}`);
      await tx.execute(sql`update liame.content_plan set ai_cost_usd_micros = coalesce(ai_cost_usd_micros, 0) + ${r.costUsdMicros} where id = ${alvo.planId}`);
      return { status: 'pronto' as const, alternativas: alternativas.length };
    });
  }
}
