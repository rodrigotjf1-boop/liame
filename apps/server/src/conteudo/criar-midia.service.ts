import {
  type ChooseCreatedContentPlanItemMediaRequest,
  type ContentPlanDetailResponse,
  type ContentPlanItemMediaCreateResponse,
  type CreateContentPlanItemMediaRequest,
  type EditContentPlanItemResponse,
  MEDIA_CREATE_ITEM_MAX,
  MEDIA_CREATE_PROVIDERS_OF,
  MEDIA_CREATE_SECONDS,
  MEDIA_CREATE_SIZES,
  type MediaCreateEstimate,
  type MediaCreateGraphOption,
  type MediaCreateOption,
  type MediaCreateProvider,
  problemaDoPedidoDaCriacao,
  type SetContentPlanItemMediaMarkRequest,
  tipoDaCriacao,
} from '@liame/contracts';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { ChavesDaEmpresa } from '../ai/chave-da-empresa.js';
import { GeradorDeMidia, rotaDoGraph } from '../ai/midia-criada/gerador.js';
import { estimarCriacao } from '../ai/midia-criada/provedores.js';
import { type AuthContext, auditDetail, currentTx } from '../context/request-context.js';
import { DmsGraphService } from '../dms-graph/dms-graph.service.js';
import { AppProblem } from '../errors/problems.js';
import { chaveDaMiniatura } from '../fotos/conferencia.js';
import { VALIDADE_DO_ENDERECO_S } from '../fotos/fotos.service.js';
import { ARMAZEM_DE_IMAGENS, type ArmazemDeImagens } from '../imagens/armazem.js';
import { CRIACAO_EM_CURSO, type FonteDaCriacao, itemForaDaCriacao, semQuemSegureAMidia } from './criar-do-zero.js';
import { DecisaoDoItemService, NO_CALENDARIO } from './decisao-do-item.service.js';
import { PlanoDeConteudoService } from './plano-de-conteudo.service.js';

// Criar a imagem e o vídeo do zero pela chave de IA da empresa (A7, W15d; os limites L1 a L6 do `plano-conteudo.md` §18;
// protótipo P52, a gaveta "Criar a imagem com IA" e "Criar o vídeo com IA"): as rotas do item do plano. As opções com a
// estimativa antes de criar (Termos 10.2; L5), o pedido (que só entra na fila: quem cria é o worker,
// `worker/criar-do-zero.service.ts`) e a escolha ("Usar esta imagem", pela mesma edição do "Editar" do item; ou deixar de
// lado). Só com a função `criacao_ia` e uma fonte: a `chave_ia` (o Google e a OpenAI pela chave da empresa, com a rota da
// tarefa ativa — até os evals passarem: "Em avaliação") ou a franquia do DMS Graph (A7, W15g; P54: a ligação com
// `imagens.criar` ou `videos.criar` e a rota do Graph ativa). A pessoa escolhe a fonte; a que cai não troca pela outra. O
// símbolo de IA (D-A7-137): a mídia criada guarda as duas cópias, e tirar ou pôr o símbolo no item não gasta nada. Nada aqui
// chama o gerador, o Graph nem a IA.

/** O motivo de a opção do Graph não poder criar, como a recusa da rota (o código e a frase). */
const RECUSA_DO_GRAPH: Record<'em_avaliacao' | 'desligado' | 'sem_conexao' | 'sem_permissao', { codigo: string; titulo: string; frase: string }> = {
  em_avaliacao: { codigo: 'em-avaliacao', titulo: 'Em avaliação', frase: 'Criar pelo DMS Graph ainda está em avaliação no Liame: cria depois de passar nos testes de qualidade.' },
  desligado: { codigo: 'graph-desligado', titulo: 'DMS Graph desligado', frase: 'O DMS Graph ainda não está ligado para esta empresa.' },
  sem_conexao: { codigo: 'graph-sem-conexao', titulo: 'Sem o DMS Graph', frase: 'Conecte o DMS Graph em Contas conectadas para criar pela franquia.' },
  sem_permissao: { codigo: 'graph-sem-permissao', titulo: 'Criar ainda não liberado', frase: 'O Liame ainda não pode criar pelo DMS Graph. Use "Liberar criar imagem e vídeo" em Contas conectadas.' },
};

function problema(status: number, codigo: string, titulo: string, detalhe: string, campo?: string): AppProblem {
  return new AppProblem(status, codigo, titulo, detalhe, {}, campo ? [{ path: campo, message: detalhe }] : undefined);
}

/** A empresa do acesso (o guarda já exige; sem ela, a mesma recusa das outras rotas do conteúdo). */
function empresaDe(auth: AuthContext): string {
  if (!auth.tenantId) throw new AppProblem(403, 'sem-empresa-ativa', 'Escolha uma empresa', 'Selecione uma empresa com acesso ativo.');
  return auth.tenantId;
}

/** O motivo de a opção não poder criar, como a recusa da rota (o código e a frase). */
const RECUSA_DA_OPCAO: Record<'em_avaliacao' | 'sem_chave' | 'chave_caiu' | 'teto', { codigo: string; titulo: string; frase: string }> = {
  em_avaliacao: { codigo: 'em-avaliacao', titulo: 'Em avaliação', frase: 'Este provedor ainda está em avaliação no Liame: ele cria depois de passar nos testes de qualidade.' },
  sem_chave: { codigo: 'sem-chave', titulo: 'Sem a chave de IA', frase: 'Informe a chave de IA da empresa neste provedor em Contas conectadas para criar com ele.' },
  chave_caiu: { codigo: 'chave-caiu', titulo: 'A chave de IA caiu', frase: 'A chave de IA da empresa neste provedor foi recusada ou ficou sem crédito. Confira em Contas conectadas.' },
  teto: { codigo: 'teto-da-chave', titulo: 'O teto da chave acabou', frase: 'A chave de IA da empresa chegou ao teto do mês. Aumente o teto em Contas conectadas ou espere o mês virar.' },
};

type ItemDaCriacao = {
  status: string;
  format: string;
  pillar: string;
  product_code: string | null;
  photo_id: string | null;
  plan_status: string;
  brand_id: string;
  ai_create_kind: string | null;
  ai_create_provider: string | null;
  ai_create_options: { size?: string | null; seconds?: number | null } | null;
  ai_create_status: string | null;
  ai_create_request: string | null;
  ai_create_request_key: string | null;
  ai_create_media_id: string | null;
  ai_create_requests: number;
  ai_create_source: string | null;
};

/** A fonte do pedido: a chave da empresa quando o corpo não diz (o pedido de antes da W15g). */
const fonteDo = (body: Pick<CreateContentPlanItemMediaRequest, 'source'>): 'chave' | 'graph' => body.source ?? 'chave';

@Injectable()
export class CriarMidiaDoItemService {
  private readonly logger = new Logger(CriarMidiaDoItemService.name);

  constructor(
    private readonly planos: PlanoDeConteudoService,
    private readonly decisoes: DecisaoDoItemService,
    private readonly gerador: GeradorDeMidia,
    @Inject(ARMAZEM_DE_IMAGENS) private readonly armazem: ArmazemDeImagens,
    @Optional() private readonly chaves?: ChavesDaEmpresa,
    @Optional() private readonly graph?: DmsGraphService,
  ) {}

  /**
   * A mídia criada que espera a escolha, para a tela mostrar (fora de Fotos): a miniatura da imagem ou o próprio vídeo, por
   * um endereço de 5 minutos. Só para quem vê as Fotos. O armazém que não responde deixa a prévia de fora (a escolha segue).
   */
  private async previa(auth: AuthContext, i: ItemDaCriacao): Promise<ContentPlanItemMediaCreateResponse['preview']> {
    if (i.ai_create_status !== 'feita' || !i.ai_create_media_id || !auth.permissions.has('fotos.ver')) return null;
    const f = (
      await currentTx().execute<{ id: string; kind: string; object_key: string; ai_mark: boolean | null; ai_mark_key: string | null; ai_created_source: string | null }>(sql`
        select id, kind, object_key, ai_mark, ai_mark_key, ai_created_source from liame.brand_photo
         where id = ${i.ai_create_media_id} and brand_id = ${i.brand_id} and ai_created_at is not null and removed_at is null and status = 'pronta'`)
    ).rows[0];
    if (!f) return null;
    const video = f.kind === 'video';
    // Com o símbolo, a prévia mostra a cópia com ele (a imagem inteira, que é pequena; o vídeo, o próprio arquivo).
    const comSimbolo = f.ai_mark === true && f.ai_mark_key !== null;
    const chave = comSimbolo ? f.ai_mark_key! : video ? f.object_key : chaveDaMiniatura(f.object_key);
    try {
      const url = await this.armazem.enderecoDeLeitura(chave, VALIDADE_DO_ENDERECO_S);
      return { media_id: f.id, kind: video ? 'video' : 'imagem', url, mark: comSimbolo, source: f.ai_created_source ?? 'chave' };
    } catch (err) {
      this.logger.warn(`criar-midia: a prévia da mídia criada ${f.id} não abriu: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    }
  }

  /**
   * A mídia criada que espera a escolha, pela MESMA porta da gaveta (`opcoes`; V74 e V226; ERR-328): a situação `feita` com
   * a mídia, as funções ligadas (sem elas a gaveta não mostra nada) e o item dentro da criação, sem produto, fora do pilar
   * do produto e num formato com o botão (o carrossel não tem). Fora disso, 409 `sem-midia-criada`, antes de qualquer
   * gravação: o "Usar esta imagem", o "Deixar de lado" e o símbolo não fazem pela API o que a tela não oferece.
   */
  private async midiaQueEspera(auth: AuthContext, i: ItemDaCriacao): Promise<string> {
    const pronta = i.ai_create_status === 'feita' && !!i.ai_create_media_id;
    if (!pronta || itemForaDaCriacao(i) || (await this.desligada(auth, i.brand_id, tipoDaCriacao(i.format)))) {
      throw problema(409, 'sem-midia-criada', 'Não há mídia criada', 'Não há mídia criada esperando a escolha neste item.');
    }
    return i.ai_create_media_id!;
  }

  private async lerItem(planId: string, itemId: string, travar: boolean): Promise<ItemDaCriacao> {
    const i = (
      await currentTx().execute<ItemDaCriacao>(sql`
        select i.status, i.format, i.pillar, i.product_code, i.photo_id, p.status as plan_status, p.brand_id,
               i.ai_create_kind, i.ai_create_provider, i.ai_create_options, i.ai_create_status, i.ai_create_request,
               i.ai_create_request_key::text as ai_create_request_key, i.ai_create_media_id, i.ai_create_requests, i.ai_create_source
          from liame.content_plan_item i join liame.content_plan p on p.id = i.plan_id and p.tenant_id = i.tenant_id
         where i.id = ${itemId} and i.plan_id = ${planId}
         ${travar ? sql`for update of i` : sql``}`)
    ).rows[0];
    if (!i) throw problema(404, 'nao-encontrado', 'Não encontramos', 'Item não encontrado neste plano.');
    return i;
  }

  /** A função `chave_ia` (a chave de IA da empresa) ligada. */
  private async comChave(auth: AuthContext): Promise<boolean> {
    return Boolean(this.chaves) && (await this.chaves!.ligada(empresaDe(auth)));
  }

  /** O Graph serve a esta empresa (a função do Graph e o servidor com o DMS ID), sem rede, na transação da rota. */
  private async situacaoDoGraph(auth: AuthContext, kind: 'imagem' | 'video') {
    return this.graph ? this.graph.situacaoDaCriacao(currentTx(), { tenantId: empresaDe(auth), userId: auth.userId }, kind) : ('desligado' as const);
  }

  /**
   * As funções: a `criacao_ia` (a decisão de cada item) e uma fonte — a `chave_ia` (a chave de IA da empresa) ou o DMS Graph
   * (a função dele, com o DMS ID). Sem nenhuma fonte, a que falta é a `chave_ia` (a tela da W15d).
   */
  private async desligada(auth: AuthContext, brandId: string, kind: 'imagem' | 'video' | null): Promise<'criacao_ia' | 'chave_ia' | null> {
    if (!(await this.planos.criacao(auth, brandId))) return 'criacao_ia';
    if (await this.comChave(auth)) return null;
    if (kind && (await this.situacaoDoGraph(auth, kind)) !== 'desligado') return null;
    return 'chave_ia';
  }

  /** A opção do Graph para a tela (P54): nula quando o Graph não serve a esta empresa. */
  private async opcaoDoGraph(auth: AuthContext, kind: 'imagem' | 'video'): Promise<MediaCreateGraphOption | null> {
    const situacao = await this.situacaoDoGraph(auth, kind);
    if (situacao === 'desligado') return null;
    const rota = await rotaDoGraph(currentTx(), kind);
    if (!rota) return null;
    const reason = !rota.ativa ? 'em_avaliacao' : situacao === 'pronta' ? null : situacao;
    return { model: rota.model, available: reason === null, reason, can_release: auth.permissions.has('contas.conectar') };
  }

  /**
   * A fonte da criação para as formas 3 a 5 do pedido do plano (PC18; §19.2; a regra `fonteDe` do P51): sem a função
   * `criacao_ia`, `funcao`; a chave de IA da empresa com um gerador de imagem pronto agora; o DMS Graph com a criação de
   * imagem pronta e a rota ativa; sem nenhuma, o motivo pelo Graph (a tela diz o que resolve): `sem_permissao` (conectado só
   * para ajustar: "Liberar criar imagem e vídeo"), `em_avaliacao` (pronto, com a rota do Liame ainda não liberada) ou
   * `sem_conexao` (sem o Graph). `video`: a mesma fonte cria o Reels agora. A franquia do Graph quem conta é a tela
   * (`custoDasFormas`, com `GET /v1/dms-graph`). Só lê, na transação da rota.
   */
  async fonteDoPlano(
    auth: AuthContext,
    brandId: string,
  ): Promise<{ source: 'chave' | 'graph' | null; reason: 'funcao' | 'sem_conexao' | 'sem_permissao' | 'em_avaliacao' | null; video: boolean }> {
    const f = await this.fonteDaCriacao(auth, brandId);
    return { source: f.source, reason: f.reason, video: f.video !== null };
  }

  /**
   * A mesma fonte de `fonteDoPlano`, com o provedor pronto de cada tipo (PC20; §19.5): o pedido do plano das formas 3 a 5 a
   * guarda no plano (`content_plan.ai_create_*`), e o worker do calendário põe na fila da criação os itens que o
   * Estrategista marcou, por ela. Pela chave, o primeiro provedor que cria agora (a ordem de `MEDIA_CREATE_PROVIDERS_OF`);
   * pelo Graph, o `google` (o gerador do Graph; o provedor só diz o tipo do pedido). `video` nulo: o Reels não se cria.
   */
  async fonteDaCriacao(auth: AuthContext, brandId: string): Promise<FonteDaCriacao> {
    const nenhum = { imagem: null, video: null };
    if (!(await this.planos.criacao(auth, brandId))) return { source: null, reason: 'funcao', ...nenhum };
    const tx = currentTx();
    if (await this.comChave(auth)) {
      const pronto = async (kind: 'imagem' | 'video'): Promise<MediaCreateProvider | null> => {
        for (const provider of MEDIA_CREATE_PROVIDERS_OF[kind]) if ((await this.gerador.opcaoParaATela(tx, empresaDe(auth), kind, provider))?.available) return provider;
        return null;
      };
      const imagem = await pronto('imagem');
      if (imagem) return { source: 'chave', reason: null, imagem, video: await pronto('video') };
    }
    const graphPronto = async (kind: 'imagem' | 'video') => (await this.situacaoDoGraph(auth, kind)) === 'pronta' && Boolean((await rotaDoGraph(tx, kind))?.ativa);
    if (await graphPronto('imagem')) return { source: 'graph', reason: null, imagem: 'google', video: (await graphPronto('video')) ? 'google' : null };
    const situacao = await this.situacaoDoGraph(auth, 'imagem');
    const reason = situacao === 'sem_permissao' ? 'sem_permissao' : situacao === 'pronta' ? 'em_avaliacao' : 'sem_conexao';
    return { source: null, reason, ...nenhum };
  }

  /**
   * O que resta da franquia do DMS Graph para o pedido do plano (D-PC-89): só o pedido lê (a conferência do material não),
   * e só quando a fonte é o Graph. Nulo sem o Graph ou sem leitura.
   */
  async franquiaDoGraph(auth: AuthContext): Promise<{ imagens: number; segundos: number } | null> {
    return this.graph ? this.graph.franquiaDaCriacao(empresaDe(auth)) : null;
  }

  /** O padrão de Minha marca (D-A7-137): a mídia criada sai com o símbolo de IA. */
  private async simboloPadrao(brandId: string): Promise<boolean> {
    const r = await currentTx().execute<{ ai_mark_default: boolean }>(sql`select ai_mark_default from liame.brand where id = ${brandId}`);
    return r.rows[0]?.ai_mark_default ?? true;
  }

  /**
   * O que o item pode criar (P52): o tipo pelo formato (a imagem no feed e no Story; o vídeo no Reels), as opções de cada
   * provedor com o modelo da rota, se pode criar agora (e por quê não) e a estimativa de cada tamanho ou duração, pelo
   * preço do provedor (Termos 10.2). Só lê.
   */
  async opcoes(auth: AuthContext, planId: string, itemId: string): Promise<ContentPlanItemMediaCreateResponse> {
    const i = await this.lerItem(planId, itemId, false);
    const base = { requests_used: Number(i.ai_create_requests), requests_max: MEDIA_CREATE_ITEM_MAX };
    const desligada = await this.desligada(auth, i.brand_id, tipoDaCriacao(i.format));
    if (desligada) return { state: 'desligada', reason: desligada, kind: null, options: [], ...base };
    const fora = itemForaDaCriacao(i);
    const kind = tipoDaCriacao(i.format);
    if (fora || !kind) return { state: 'item_fora', reason: fora ?? 'formato', kind, options: [], ...base };
    const options: MediaCreateOption[] = [];
    // Sem a `chave_ia`, as opções pela chave não aparecem (a fonte é só o Graph).
    const provedores = (await this.comChave(auth)) ? MEDIA_CREATE_PROVIDERS_OF[kind] : [];
    for (const provider of provedores) {
      const o = await this.gerador.opcaoParaATela(currentTx(), empresaDe(auth), kind, provider);
      if (!o) continue;
      const estimates: MediaCreateEstimate[] =
        kind === 'imagem'
          ? MEDIA_CREATE_SIZES.map((size) => {
              const e = estimarCriacao({ tipo: 'imagem', provider, tamanho: size }, o.tarifa, o.teto);
              return { size, seconds: null, usd_micros: Number(e.micros), exact: e.exata };
            })
          : MEDIA_CREATE_SECONDS.map((seconds) => {
              const e = estimarCriacao({ tipo: 'video', provider, segundos: seconds }, o.tarifa, o.teto);
              return { size: null, seconds, usd_micros: Number(e.micros), exact: e.exata };
            });
      options.push({ provider, model: o.model, available: o.available, reason: o.reason, estimates });
    }
    return {
      state: 'pronto',
      reason: null,
      kind,
      options,
      ...base,
      preview: await this.previa(auth, i),
      graph: await this.opcaoDoGraph(auth, kind),
      mark_default: await this.simboloPadrao(i.brand_id),
    };
  }

  /**
   * O plano travado para decidir, as funções e as situações do item no calendário (como a decisão de cada item). A fonte
   * pedida diz qual função conta: a `chave_ia` só na chave (o pedido pelo Graph confere o Graph em `criar`).
   */
  private async preparar(auth: AuthContext, planId: string, fonte: 'chave' | 'graph' | null = null): Promise<{ brand_id: string; situacoes: readonly string[] }> {
    const atual = await this.planos.travado(auth, planId);
    if (!(await this.planos.criacao(auth, atual.brand_id))) throw problema(409, 'funcao-desligada', 'Função desligada', 'A decisão de cada item ainda não está ligada para esta empresa.');
    if (fonte === 'chave' && !(await this.comChave(auth))) throw problema(409, 'chave-ia-desligada', 'Função desligada', 'A chave de IA da empresa ainda não está ligada para esta empresa.');
    const situacoes = NO_CALENDARIO[atual.status];
    if (!situacoes) throw problema(409, 'plano-nao-editavel', 'Não dá para criar', 'Só dá para criar a mídia nos itens do calendário que espera a sua aprovação, ou do aprovado com itens a agendar.');
    return { brand_id: atual.brand_id, situacoes };
  }

  private async conferirOVisto(auth: AuthContext, planId: string, hash: string): Promise<void> {
    const visto = await this.planos.detalhe(auth, planId);
    // O hash do calendário que a pessoa viu, não um segredo: comparar direto não vaza nada.
    // nosemgrep: ajinabraham.njsscan.crypto.timing_attack_node.node_timing_attack
    if (visto.content_hash !== hash) throw problema(409, 'plano-mudou', 'O calendário mudou', 'O calendário mudou desde que você abriu. Confira o item de novo.');
  }

  /**
   * "Criar a imagem com IA" (ou o vídeo): o pedido entra na fila do item, e o worker cria. Antes de gastar: o item serve (no
   * calendário, sem produto, fora dos pilares do produto; 422 `item-sem-criacao`), o tipo do formato (422
   * `tipo-fora-do-formato`), o provedor do tipo (422 `provedor-fora`), o pedido da pessoa pela mesma regra da tela (422
   * `pedido-com-produto`, `pedido-texto-na-arte`, `pedido-com-pessoa`), a opção que pode criar agora (409 `em-avaliacao`,
   * `sem-chave`, `chave-caiu`, `teto-da-chave`), uma criação por vez (409 `criacao-em-andamento`) e o limite do item (409
   * `limite-de-criacoes`, reservado na gravação). A mesma chave de novo não conta de novo; com outro pedido, 409
   * `pedido-repetido` (V149). A mídia criada antes que ainda esperava a escolha sai ("Criar outra"); a usada e depois
   * trocada fica (ERR-324). Na trilha, as contagens.
   */
  async criar(auth: AuthContext, planId: string, itemId: string, body: CreateContentPlanItemMediaRequest, agora = new Date()): Promise<ContentPlanDetailResponse> {
    const fonte = fonteDo(body);
    const p = await this.preparar(auth, planId, fonte);
    const i = await this.lerItem(planId, itemId, true);
    if (!p.situacoes.includes(i.status)) throw problema(409, 'item-fora', 'O item saiu', 'Este item não está no calendário: volte o item antes de criar a mídia.');
    const pedido = body.prompt.trim();
    const opcoes = { size: body.size, seconds: body.seconds };
    if (i.ai_create_request_key === body.key) {
      const mesmo =
        i.ai_create_kind === body.kind &&
        i.ai_create_provider === body.provider &&
        (i.ai_create_source ?? 'chave') === fonte &&
        (i.ai_create_request ?? '') === pedido &&
        (i.ai_create_options?.size ?? null) === body.size &&
        (i.ai_create_options?.seconds ?? null) === body.seconds;
      if (!mesmo) throw problema(409, 'pedido-repetido', 'Este pedido já foi feito', 'Este pedido já foi mandado com outras escolhas. Abra o item de novo e peça outra vez.');
      auditDetail({ after: { item_id: itemId, changed: false } });
      return this.planos.detalhe(auth, planId);
    }
    await this.conferirOVisto(auth, planId, body.content_hash);
    const fora = itemForaDaCriacao(i);
    if (fora) {
      const frase =
        fora === 'com_produto' || fora === 'pilar_do_produto'
          ? 'Este item mostra um produto à venda: a mídia dele vem sempre da foto real da loja, nunca da IA.'
          : 'A IA cria a imagem só no post do feed e no Story, e o vídeo só no Reels.';
      throw problema(422, 'item-sem-criacao', 'Este item não cria mídia com IA', frase);
    }
    if (tipoDaCriacao(i.format) !== body.kind) {
      throw problema(422, 'tipo-fora-do-formato', 'O tipo não serve ao formato', body.kind === 'video' ? 'O vídeo criado com IA vale só no Reels.' : 'A imagem criada com IA vale no post do feed e no Story.', 'kind');
    }
    if (!(MEDIA_CREATE_PROVIDERS_OF[body.kind] as readonly string[]).includes(body.provider)) {
      throw problema(422, 'provedor-fora', 'Provedor fora da lista', 'O vídeo criado com IA é só pelo Google.', 'provider');
    }
    const recusa = pedido ? problemaDoPedidoDaCriacao(pedido) : null;
    if (recusa) throw problema(422, recusa.code, 'Este pedido não pode ir', recusa.frase, 'prompt');
    if (i.ai_create_status !== null && (CRIACAO_EM_CURSO as readonly string[]).includes(i.ai_create_status)) {
      throw problema(409, 'criacao-em-andamento', 'A IA já está criando', 'A IA ainda está criando a mídia anterior deste item. Espere ela chegar e peça de novo.');
    }
    if (fonte === 'graph') {
      // A franquia não se confere aqui (é do Graph, pela rede): a recusa do Graph na hora de criar decide, no item (D-A7-131).
      const situacao = await this.situacaoDoGraph(auth, body.kind);
      const rota = situacao === 'desligado' ? null : await rotaDoGraph(currentTx(), body.kind);
      const motivo = situacao === 'desligado' ? 'desligado' : !rota || !rota.ativa ? 'em_avaliacao' : situacao === 'pronta' ? null : situacao;
      if (motivo) {
        const r = RECUSA_DO_GRAPH[motivo];
        throw problema(409, r.codigo, r.titulo, r.frase);
      }
    } else {
      const opcao = await this.gerador.opcaoParaATela(currentTx(), empresaDe(auth), body.kind, body.provider);
      if (!opcao) throw problema(422, 'provedor-fora', 'Provedor fora da lista', 'Este provedor não cria este tipo de mídia no Liame.', 'provider');
      if (opcao.reason) {
        const r = RECUSA_DA_OPCAO[opcao.reason];
        throw problema(409, r.codigo, r.titulo, r.frase);
      }
    }
    if (Number(i.ai_create_requests) >= MEDIA_CREATE_ITEM_MAX) {
      throw problema(409, 'limite-de-criacoes', 'O limite do item acabou', `Este item já usou as ${MEDIA_CREATE_ITEM_MAX} criações com IA.`);
    }
    const quando = sql`${agora.toISOString()}::timestamptz`;
    const tx = currentTx();
    // "Criar outra": sai só a mídia criada que ainda esperava a escolha (`feita`), que a pessoa não usou (a rotina `fotos`
    // apaga o arquivo e a linha), como no "Voltar ao produto". A usada e depois trocada pelo "Editar" do item fica, fora de
    // Fotos, enquanto a marca existir, e o post de antes continua com ela (Política 7.20 e seção 9; ERR-324): nem a mídia
    // que um item, um post, uma montagem ou uma campanha guarda sai por aqui (`SEGURAM_A_MIDIA`; ERR-329).
    if (i.ai_create_status === 'feita' && i.ai_create_media_id && i.ai_create_media_id !== i.photo_id) {
      await tx.execute(sql`
        update liame.brand_photo set removed_at = ${quando}, updated_at = ${quando}
         where id = ${i.ai_create_media_id} and ai_created_at is not null and removed_at is null
           and ${semQuemSegureAMidia(i.ai_create_media_id)}`);
    }
    // O limite do item se reserva na gravação (o item está travado; a condição segura o teto mesmo assim).
    const doItem = (
      await tx.execute<{ n: number }>(sql`
        update liame.content_plan_item
           set ai_create_kind = ${body.kind}, ai_create_provider = ${body.provider}, ai_create_options = ${JSON.stringify(opcoes)}::jsonb,
               ai_create_status = 'na_fila', ai_create_reason = null, ai_create_explanation = null, ai_create_compliance = null,
               ai_create_request = ${pedido || null}, ai_create_request_key = ${body.key}::uuid, ai_create_media_id = null,
               ai_create_requests = ai_create_requests + 1, ai_create_attempts = 0, ai_create_frames = 0, ai_create_next_at = ${quando}, updated_at = ${quando},
               ai_create_source = ${fonte}, ai_create_prompt = null, ai_create_graph_task = null, ai_create_graph_at = null,
               -- A criação pedida na gaveta é da pessoa (PC20): a mídia espera o "Usar esta imagem", mesmo no item que o plano criou.
               ai_create_by = null
         where id = ${itemId} and plan_id = ${planId} and ai_create_requests < ${MEDIA_CREATE_ITEM_MAX}
        returning ai_create_requests as n`)
    ).rows[0];
    if (!doItem) throw problema(409, 'limite-de-criacoes', 'O limite do item acabou', `Este item já usou as ${MEDIA_CREATE_ITEM_MAX} criações com IA.`);
    auditDetail({
      after: { item_id: itemId, changed: true, kind: body.kind, provider: body.provider, source: fonte, size: body.size, seconds: body.seconds, requests_used: Number(doItem.n), prompt_length: pedido.length },
    });
    return this.planos.detalhe(auth, planId);
  }

  /**
   * "Usar esta imagem" (`new`): a mídia criada, conferida, entra no item pela mesma edição do "Editar › outra mídia"
   * (a reconferência, o 422 `edicao-barrada` sem salvar, a decisão `editado`, a peça refeita e o agendado que perde a
   * aprovação). `previous`: o item fica com a mídia de antes, e a criada sai (a não ser que algo ainda a segure,
   * `semQuemSegureAMidia`). A porta é a da gaveta (`midiaQueEspera`; ERR-328): sem a mídia esperando, no carrossel, no item
   * fora da criação e com a criação desligada, 409 `sem-midia-criada`; com o `content_hash` do calendário que a pessoa viu
   * (409 `plano-mudou`).
   */
  async escolher(auth: AuthContext, planId: string, itemId: string, body: ChooseCreatedContentPlanItemMediaRequest, agora = new Date()): Promise<EditContentPlanItemResponse> {
    const p = await this.preparar(auth, planId);
    const i = await this.lerItem(planId, itemId, true);
    if (!p.situacoes.includes(i.status)) throw problema(409, 'item-fora', 'O item saiu', 'Este item não está no calendário: volte o item antes de mudar a mídia.');
    const midia = await this.midiaQueEspera(auth, i);
    await this.conferirOVisto(auth, planId, body.content_hash);
    const quando = sql`${agora.toISOString()}::timestamptz`;
    const tx = currentTx();
    if (body.keep === 'previous') {
      await tx.execute(sql`update liame.content_plan_item set ai_create_status = 'deixada', ai_create_media_id = null, updated_at = ${quando} where id = ${itemId} and plan_id = ${planId}`);
      await tx.execute(sql`
        update liame.brand_photo set removed_at = ${quando}, updated_at = ${quando}
         where id = ${midia} and ai_created_at is not null and removed_at is null and ${semQuemSegureAMidia(midia)}`);
      auditDetail({ after: { item_id: itemId, keep: 'previous', media_id: midia } });
      return { changed: false, piece: null, unscheduled: false, detail: await this.planos.detalhe(auth, planId) };
    }
    // A situação muda antes da edição: se a reconferência barrar, a transação inteira volta, e ela também.
    await tx.execute(sql`update liame.content_plan_item set ai_create_status = 'usada', updated_at = ${quando} where id = ${itemId} and plan_id = ${planId}`);
    const r = await this.decisoes.editar(auth, planId, itemId, { content_hash: body.content_hash, photo_id: midia }, agora);
    auditDetail({ after: { item_id: itemId, keep: 'new', media_id: midia, changed: r.changed, piece: r.piece, unscheduled: r.unscheduled } });
    return r;
  }

  /**
   * "Tirar o símbolo de IA" (`mark: false`) e "Pôr o símbolo de volta" (`mark: true`) na mídia criada do item (D-A7-137):
   * só muda qual cópia sai, sem gastar nada (as duas ficaram guardadas na criação). Vale só para a mídia criada do zero
   * que espera a escolha (`feita`), na foto do feed, no Story e no Reels, pela mesma porta da gaveta (`midiaQueEspera`;
   * V74; ERR-326 e ERR-328): depois de usada, ela não muda mais, e o fundo do carrossel criado pelo plano segue o padrão de
   * Minha marca (Termos 6.7); o post já criado guarda o que valia quando nasceu. Sem a mídia esperando, 409
   * `sem-midia-criada`; sem a cópia com o símbolo (a montagem não a fez), 409 `simbolo-indisponivel`.
   */
  async simbolo(auth: AuthContext, planId: string, itemId: string, body: SetContentPlanItemMediaMarkRequest): Promise<ContentPlanDetailResponse> {
    const p = await this.preparar(auth, planId);
    const i = await this.lerItem(planId, itemId, true);
    if (!p.situacoes.includes(i.status)) throw problema(409, 'item-fora', 'O item saiu', 'Este item não está no calendário: volte o item antes de mudar a mídia.');
    const midia = await this.midiaQueEspera(auth, i);
    await this.conferirOVisto(auth, planId, body.content_hash);
    const r = await currentTx().execute<{ antes: boolean }>(sql`
      update liame.brand_photo f set ai_mark = ${body.mark}, updated_at = now()
        from (select id, ai_mark as antes from liame.brand_photo where id = ${midia} for update) a
       where f.id = a.id and f.brand_id = ${i.brand_id} and f.ai_created_at is not null and f.removed_at is null and f.status = 'pronta'
         and (${body.mark} = false or f.ai_mark_key is not null)
      returning a.antes`);
    const l = r.rows[0];
    if (!l) throw problema(409, 'simbolo-indisponivel', 'O símbolo não está pronto', 'A cópia com o símbolo de IA desta mídia não ficou pronta. Peça a mídia de novo.');
    auditDetail({ before: { item_id: itemId, media_id: i.ai_create_media_id, mark: l.antes }, after: { item_id: itemId, media_id: i.ai_create_media_id, mark: body.mark, changed: l.antes !== body.mark } });
    return this.planos.detalhe(auth, planId);
  }
}
