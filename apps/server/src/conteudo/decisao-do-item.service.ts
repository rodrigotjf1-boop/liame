import {
  type BackToProductContentPlanItemRequest,
  type ChangeContentPlanDayRequest,
  type ChangeContentPlanDayResponse,
  type ChangeContentPlanItemRequest,
  type ChooseContentPlanDayChangesRequest,
  type ChooseContentPlanDayChangesResponse,
  type ChooseContentPlanItemChangeRequest,
  type ChooseContentPlanItemMediaRequest,
  CONTENT_MEDIA_REDO_LIMITS,
  type ContentAiLevel,
  type ContentDayChangeTarget,
  type ContentPlanDecisionsResponse,
  type ContentPlanDetailResponse,
  conferirPedidoDoDia,
  destinoNoPedidoDoDia,
  type EditContentPlanItemRequest,
  type EditContentPlanItemResponse,
  type PartesDoPedidoDoDia,
  type PostDoPedidoDoDia,
  problemaDoPedidoDaFoto,
  prontoParaFicarComAsNovas,
  type RedoContentPlanItemMediaRequest,
  type SetContentPlanItemAiLevelRequest,
  type UndoContentPlanAcceptsRequest,
} from '@liame/contracts';
import type { Tx } from '@liame/database';
import { Injectable } from '@nestjs/common';
import { type SQL, sql } from 'drizzle-orm';
import { ActionService } from '../actions/action.service.js';
import { type BaseDoPost, conferirTextoDoPost } from '../ai/social/post.js';
import { CAPA_DO_REELS_BYTES, FLAG_DOS_STORIES } from '../connectors/meta/publicacao.js';
import { type AuthContext, auditDetail, currentTx } from '../context/request-context.js';
import { marcaDoCriativo } from '../criativo/base.js';
import { AppProblem, type FieldError } from '../errors/problems.js';
import { FlagService } from '../flags/flag.service.js';
import { aindaConferindo, usoQuePrendeAFoto } from '../fotos/biblioteca.js';
import { FLAG_VIDEOS } from '../fotos/fotos.service.js';
import type { CanalDaMeta } from '../posts/post-plano.js';
import { destinoDoPost } from '../posts/link-do-post.js';
import { diasAntes } from '../regiao/demanda.js';
import { diaParaOModelo } from '../worker/posts-sugeridos.service.js';
import { type ItemDoAjuste, type Mix, mixComOFormato } from './ajuste.js';
import { lerItensDoAjuste, lerPlanoParaOAjuste } from './ajuste-leitura.js';
import { pecaAprovadaNoBanco } from './criacao-ia.js';
import { semQuemSegureAMidia } from './criar-do-zero.js';
import { CRIACAO_DO_PLANO_EM_CURSO, FORMATOS_COM_AJUSTE, IA_NA_MIDIA_EM_CURSO, nivelDoPlano } from './ia-na-midia.js';
import { limitesDoTexto, recusasDasRegras, recusasDoTexto, STORY_SEM_LEGENDA, STORY_SEM_O_TEXTO_DA_PESSOA, textoDaEdicao } from './edicao.js';
import { instanteLocal, itemParaOSocial, midiaServe, modeloDoItemNoBanco, nomeDaData, nomeDoProdutoNoBanco } from './pecas.js';
import { situacaoDaAlteracao } from './pedido-de-alteracao.js';
import { PlanoDeConteudoService } from './plano-de-conteudo.service.js';
import { conferirItens, type ItemProposto } from './regras.js';

// A decisão de cada item do plano (plano de conteúdo, PC14, parte 1; `docs/plano-conteudo.md` §18.6 e §18.7; migration
// 0193). Com a função `criacao_ia` ligada, a pessoa decide item a item antes do "Aprovar e agendar": aceitar (e desfazer,
// um ou vários), "Aceitar todos" (uma instrução sobre o conjunto) e editar à mão, com a reconferência do item inteiro. O
// recusar é o tirar de sempre (`PlanoDeConteudoService.mudarItem`), com o motivo. Desligada, as rotas daqui dão 409
// `funcao-desligada`. Vale no calendário `proposto` e no `aprovado` com itens a agendar, como a aprovação única (PC13).
// Nada aqui publica nem chama modelo de IA: a peça refeita é a rotina das peças (a mesma da troca).

/** As situações do item no calendário, por situação do plano: o proposto (proposto ou trocado) e o aprovado. */
export const NO_CALENDARIO: Record<string, readonly string[]> = { proposto: ['proposto', 'trocado'], aprovado: ['aprovado'] };

/** O que a peça vira depois da edição (`EditContentPlanItemResponse.piece`). */
type DestinoDaPeca = 'refeita' | 'com_o_seu_texto' | 'sem_peca';

/** Os nomes das partes da conferência do texto, como a pessoa lê na recusa da edição. */
const PARTE_DA_CONFERENCIA: Record<string, string> = {
  regras_do_post: 'as regras do post',
  regras_da_liame: 'as regras da Liame e das plataformas',
  regras_da_marca: 'o que a marca não diz',
  numeros: 'um número que não está no item, no dia nem nos fatos da marca',
};

function problema(status: number, codigo: string, titulo: string, detalhe: string): AppProblem {
  return new AppProblem(status, codigo, titulo, detalhe);
}

/** "Usar o original" (PC15, parte 1; 18.6) com a original fora de Fotos: o motivo, e nada é salvo. */
export const ORIGINAL_SAIU = 'A foto original saiu de Fotos: não dá para voltar a ela. O item continua com a foto ajustada com IA.';

/**
 * A mídia pedida é a original da foto ajustada pela IA que o item usa agora (a dele, ou a que chegou para a "Foto a
 * produzir"): "Usar o original" (PC15, parte 1) é a edição comum da mídia, e a recusa diz que a original saiu.
 */
async function voltaAoOriginal(tx: Tx, itemId: string, fotoId: string): Promise<boolean> {
  const r = await tx.execute<{ ok: boolean }>(sql`
    select true as ok from liame.content_plan_item i join liame.brand_photo f on f.id = coalesce(i.photo_id, i.produced_photo_id) and f.tenant_id = i.tenant_id
     where i.id = ${itemId} and f.edited_at is not null and f.edited_from_id = ${fotoId}`);
  return r.rows.length > 0;
}

/** O item travado para a IA no material, com o nível do plano e os pedidos já usados (PC15, parte 2). */
type ItemDaMidia = {
  status: string;
  format: string;
  photo_id: string | null;
  ai_level: ContentAiLevel | null;
  ai_media_status: string | null;
  ai_media_request: string | null;
  ai_media_request_key: string | null;
  ai_media_candidate_id: string | null;
  ai_media_requests: number;
  nivel_do_plano: ContentAiLevel | null;
  pedidos_do_plano: number;
  /** O destino do pedido de alteração em aberto (PC21): com a ideia nova esperando, a foto não muda por aqui. */
  change_to: string | null;
};

/** O item travado para o pedido de alteração (PC21, parte 1): o da mídia, com a peça, a decisão e o pedido em aberto. */
type ItemDaAlteracao = ItemDaMidia & {
  decision: string | null;
  piece_status: string | null;
  post_id: string | null;
  agendado: boolean;
  action_id: string | null;
  action_status: string | null;
  person_text: string | null;
  texto_do_post: string | null;
  alternatives_status: string | null;
  alternatives: unknown[] | null;
  change_request: string | null;
  change_key: string | null;
  change_previous_text: string | null;
};

/** O tamanho do texto de antes guardado com o pedido ao Social media (a coluna da 0208). */
const TEXTO_ANTERIOR_MAX = 4000;

/** Um post do dia travado para o pedido do dia (PC21, parte 2): o do pedido de um item, com a hora, a foto que chegou e a criação. */
type PostDoDia = ItemDaAlteracao & { id: string; time: string; produced_photo_id: string | null; ai_create_status: string | null };

const EM_CURSO_NA_FOTO = IA_NA_MIDIA_EM_CURSO as readonly string[];

/** O post do dia como a régua do pedido do dia lê (`destinoNoPedidoDoDia`; a tela traduz o item e a peça para o mesmo). */
function postParaOPedidoDoDia(i: PostDoDia): PostDoPedidoDoDia {
  const anterior = (i.person_text ?? i.texto_do_post)?.trim() ?? '';
  return {
    tirado: i.status === 'tirado',
    saindo: i.action_status === 'executando' || i.action_status === 'executada',
    criando: i.ai_create_status !== null && (CRIACAO_DO_PLANO_EM_CURSO as readonly string[]).includes(i.ai_create_status),
    semMidia: i.photo_id === null && i.produced_photo_id === null,
    alteracaoAberta:
      i.change_request !== null ||
      i.alternatives_status === 'pedido' ||
      i.alternatives_status === 'pronto' ||
      (i.ai_media_status !== null && EM_CURSO_NA_FOTO.includes(i.ai_media_status)) ||
      i.ai_media_candidate_id !== null,
    pedidosUsados: Number(i.ai_media_requests),
    textoRefazivel: i.format !== 'story' && i.piece_status === 'pronta' && i.post_id !== null && anterior.length > 0 && anterior.length <= TEXTO_ANTERIOR_MAX,
    midiaRefazivel: (i.ai_level ?? i.nivel_do_plano ?? 'originais') === 'ajustes' && (FORMATOS_COM_AJUSTE as readonly string[]).includes(i.format) && i.photo_id !== null,
  };
}

/** Quem refaz o post pelo pedido gravado com a chave (a repetição do pedido do dia devolve o que a primeira fez). */
function destinosGravados(i: PostDoDia, key: string): ContentDayChangeTarget[] {
  const to: ContentDayChangeTarget[] = [];
  if (i.change_to === 'estrategista') to.push('estrategista');
  if (i.change_to === 'social') to.push('social');
  if (i.ai_media_request_key === key) to.push('criativo');
  return to;
}

/** A repetição com a mesma chave é o mesmo pedido: o mesmo texto e as mesmas partes, em cada post que ele refez (V149). */
function mesmoPedidoDoDia(i: PostDoDia, to: readonly ContentDayChangeTarget[], pedido: string, partes: PartesDoPedidoDoDia): boolean {
  if (!to.length) return false;
  if (to.includes('estrategista')) return partes.idea && i.change_request === pedido;
  if (partes.idea) return false;
  if (to.includes('social') && !(partes.text && i.change_request === pedido)) return false;
  if (to.includes('criativo') && !(partes.media && i.ai_media_request === pedido)) return false;
  return true;
}

/** As versões novas do post, como o "Ficar com as novas (N)" lê (`prontoParaFicarComAsNovas`; a tela lê o mesmo do item). */
function versoesDoPost(i: PostDoDia): Parameters<typeof prontoParaFicarComAsNovas>[0] {
  const para = i.change_request !== null && (i.change_to === 'social' || i.change_to === 'estrategista') ? i.change_to : null;
  const estado = para
    ? situacaoDaAlteracao(para, { alternatives_status: i.alternatives_status, change_piece_status: i.piece_status, change_new_text: i.piece_status === 'pronta' ? i.texto_do_post : null })
    : null;
  return {
    textoNovo: estado === 'nova',
    textoChegando: estado === 'refazendo',
    fotoNova: i.ai_media_candidate_id !== null,
    fotoChegando: i.ai_media_status !== null && EM_CURSO_NA_FOTO.includes(i.ai_media_status),
  };
}

/** O item travado para decidir, com o que a edição confere. */
type ItemTravado = {
  id: string;
  status: string;
  day: string;
  time: string;
  format: 'reels' | 'carrossel' | 'foto' | 'story';
  pillar: string;
  idea: string;
  cta: string | null;
  product_code: string | null;
  date_ref: string | null;
  photo_id: string | null;
  piece_status: string | null;
  post_id: string | null;
  person_text: string | null;
  cover_photo_id: string | null;
  cover_offset_ms: number | null;
  decision: string | null;
  change_to: string | null;
  agendado: boolean;
  action_id: string | null;
  action_status: string | null;
  texto_do_post: string | null;
};

@Injectable()
export class DecisaoDoItemService {
  constructor(
    private readonly planos: PlanoDeConteudoService,
    private readonly flags: FlagService,
    private readonly actions: ActionService,
  ) {}

  /**
   * O plano travado para decidir: a função `plano_conteudo` (a trava de sempre), a `criacao_ia` (409 `funcao-desligada`) e
   * o calendário que espera a aprovação ou o aprovado (409 `plano-nao-editavel`). Devolve as situações do item no calendário.
   */
  private async preparar(auth: AuthContext, planId: string): Promise<{ status: string; brand_id: string; situacoes: readonly string[] }> {
    const atual = await this.planos.travado(auth, planId);
    if (!(await this.planos.criacao(auth, atual.brand_id))) {
      throw problema(409, 'funcao-desligada', 'Função desligada', 'A decisão de cada item ainda não está ligada para esta empresa.');
    }
    const situacoes = NO_CALENDARIO[atual.status];
    if (!situacoes) throw problema(409, 'plano-nao-editavel', 'Não dá para decidir', 'Só dá para decidir os itens do calendário que espera a sua aprovação, ou do aprovado com itens a agendar.');
    return { ...atual, situacoes };
  }

  /**
   * O pedido de alteração (do item e do dia) só liga com o texto novo da Política 7.20 em vigor (§19.13), como as formas 3 a
   * 5 e a direção: também a função `formas_e_direcao` (409 `funcao-desligada`, antes de qualquer gravação; V86). "Ficar com
   * esta" e "Ficar com as novas" seguem só com a `criacao_ia`: o que já foi pedido se decide.
   */
  private async exigirOPedido(auth: AuthContext, brandId: string): Promise<void> {
    if (!(await this.planos.formas(auth, brandId))) {
      throw problema(409, 'funcao-desligada', 'Função desligada', 'O pedido de alteração ainda não está ligado para esta empresa.');
    }
  }

  /** O item do plano, travado, com a decisão e a peça; 404 fora do plano e 409 `item-fora` fora do calendário. */
  private async itemDoPlano(
    planId: string,
    itemId: string,
    situacoes: readonly string[],
  ): Promise<{ status: string; decision: string | null; piece_status: string | null; post_id: string | null; agendado: boolean; change_request: string | null }> {
    const i = (
      await currentTx().execute<{ status: string; decision: string | null; piece_status: string | null; post_id: string | null; agendado: boolean; change_request: string | null }>(sql`
        select i.status, i.decision, i.piece_status, i.post_id, ${pecaAprovadaNoBanco(sql`i`)} as agendado, i.change_request
          from liame.content_plan_item i where i.id = ${itemId} and i.plan_id = ${planId} for update of i`)
    ).rows[0];
    if (!i) throw problema(404, 'nao-encontrado', 'Não encontramos', 'Item não encontrado neste plano.');
    if (!situacoes.includes(i.status)) throw problema(409, 'item-fora', 'O item saiu', 'Este item não está no calendário: volte o item antes de decidir.');
    return i;
  }

  /**
   * Aceitar um item: a peça pronta (o post na Agenda) e o item no calendário; o item que espera material de fora, ou a
   * peça ainda sendo feita, não se aceita (409 `peca-nao-pronta`). O item já decidido (aceito ou editado) fica como está.
   */
  async aceitar(auth: AuthContext, planId: string, itemId: string): Promise<ContentPlanDetailResponse> {
    const p = await this.preparar(auth, planId);
    const i = await this.itemDoPlano(planId, itemId, p.situacoes);
    if (i.decision === null) {
      // O pedido de alteração em aberto (PC21): a pessoa fica com uma das versões, e isso decide o item.
      if (i.change_request !== null) throw problema(409, 'alteracao-esperando', 'Uma alteração espera', 'Este item tem um pedido de alteração: fique com uma das versões antes de aceitar.');
      if (i.piece_status !== 'pronta' || !i.post_id) {
        throw problema(409, 'peca-nao-pronta', 'A peça ainda não está pronta', 'A peça deste item ainda espera o material ou está sendo feita: aceite quando ela ficar pronta.');
      }
      await currentTx().execute(sql`update liame.content_plan_item set decision = 'aceito' where id = ${itemId} and plan_id = ${planId}`);
    }
    auditDetail({ after: { item_id: itemId, decision: i.decision ?? 'aceito', ja_decidido: i.decision !== null } });
    return this.planos.detalhe(auth, planId);
  }

  /**
   * Desfazer o aceite de um item, até ele ser agendado (409 `item-agendado` depois). O editado não volta por aqui (409
   * `edicao-nao-desfaz`: "Usar o original" é outra entrega); o sem decisão fica como está.
   */
  async desfazerAceite(auth: AuthContext, planId: string, itemId: string): Promise<ContentPlanDetailResponse> {
    const p = await this.preparar(auth, planId);
    const i = await this.itemDoPlano(planId, itemId, p.situacoes);
    if (i.decision === 'editado') throw problema(409, 'edicao-nao-desfaz', 'A edição não se desfaz aqui', 'Este item foi editado: a edição conta como a decisão e não volta pelo "Desfazer".');
    if (i.decision === 'aceito') {
      if (i.agendado) throw problema(409, 'item-agendado', 'O item já foi agendado', 'Este item já foi aprovado e agendado: o aceite não se desfaz mais.');
      await currentTx().execute(sql`update liame.content_plan_item set decision = null where id = ${itemId} and plan_id = ${planId}`);
    }
    auditDetail({ after: { item_id: itemId, decision: i.decision === 'aceito' ? null : i.decision, desfeito: i.decision === 'aceito' } });
    return this.planos.detalhe(auth, planId);
  }

  /**
   * "Aceitar todos": uma instrução sobre o conjunto (nunca um laço de N), só os itens no calendário sem decisão, com a peça
   * pronta (o material de fora já chegou e a peça foi feita) e ainda não agendados. O item que espera a alteração fica de
   * fora (D-PC-82; PC15, parte 2): a IA ainda na foto dele (na fila ou fazendo) ou a versão nova esperando a escolha.
   * Devolve os ids aceitos, para o "Desfazer".
   */
  async aceitarTodos(auth: AuthContext, planId: string): Promise<ContentPlanDecisionsResponse> {
    const p = await this.preparar(auth, planId);
    const r = await currentTx().execute<{ id: string }>(sql`
      update liame.content_plan_item i set decision = 'aceito'
       where i.plan_id = ${planId} and i.status in ${p.situacoes} and i.decision is null
         and i.piece_status = 'pronta' and i.post_id is not null and not ${pecaAprovadaNoBanco(sql`i`)}
         and i.ai_media_candidate_id is null and (i.ai_media_status is null or i.ai_media_status not in ${[...IA_NA_MIDIA_EM_CURSO]})
         and i.change_request is null
      returning i.id`);
    const ids = r.rows.map((l) => l.id).sort();
    auditDetail({ after: { aceitos: ids.length, itens: ids } });
    return { items: ids, detail: await this.planos.detalhe(auth, planId) };
  }

  /** Desfazer o aceite de vários itens (o "Desfazer" do "Aceitar todos"): uma instrução, só os aceitos e não agendados. */
  async desfazerAceites(auth: AuthContext, planId: string, body: UndoContentPlanAcceptsRequest): Promise<ContentPlanDecisionsResponse> {
    if (new Set(body.item_ids).size !== body.item_ids.length) throw problema(400, 'lote-repetido', 'Item repetido', 'Cada item entra uma vez só.');
    await this.preparar(auth, planId);
    const r = await currentTx().execute<{ id: string }>(sql`
      update liame.content_plan_item i set decision = null
       where i.plan_id = ${planId} and i.id in ${body.item_ids} and i.decision = 'aceito' and not ${pecaAprovadaNoBanco(sql`i`)}
      returning i.id`);
    const ids = r.rows.map((l) => l.id).sort();
    auditDetail({ after: { desfeitos: ids.length, itens: ids } });
    return { items: ids, detail: await this.planos.detalhe(auth, planId) };
  }

  /**
   * Editar o item à mão: só os campos que mudam, com o `content_hash` do calendário que a pessoa viu (409 `plano-mudou` se
   * ele mudou depois; a repetição do mesmo pedido já feito devolve `changed: false`, sem mudar nada a mais). Antes de
   * gravar, o item inteiro passa de novo pelas conferências do calendário e da troca (`reconferir`); qualquer recusa volta
   * 422 `edicao-barrada` com a lista, campo a campo, e nada é salvo. Salvo: a decisão vira `editado`; o item já agendado
   * perde a aprovação (o pedido aprovado é cancelado pelo Action Service, como o "Cancelar" de Aprovações; a Meta que já
   * recebeu o post dá 409 `post-saindo` e nada muda); o pedido que esperava sai de Aprovações (como no tirar) e a peça é
   * refeita pela rotina das peças: com o texto da pessoa, sem IA; sem ele, pelo Social media, como na troca.
   */
  async editar(
    auth: AuthContext,
    planId: string,
    itemId: string,
    body: EditContentPlanItemRequest,
    agora = new Date(),
    // O calendário que a pessoa viu já foi conferido antes (`vistoConferido`: a volta ao produto, D-PC-88, e o "Ficar com as
    // novas" do dia, PC21). Na volta ao produto (`produto`) o item mudou de pilar, e a peça
    // se refaz mesmo com a mesma mídia (o pilar, o produto e a ideia mudaram).
    volta: { vistoConferido: boolean; produto?: boolean } | null = null,
  ): Promise<EditContentPlanItemResponse> {
    const tx = currentTx();
    const p = await this.preparar(auth, planId);
    const plano = await lerPlanoParaOAjuste(planId);
    if (!plano) throw problema(404, 'nao-encontrado', 'Não encontramos', 'Plano não encontrado nesta empresa.');
    const i = (
      await tx.execute<ItemTravado>(sql`
        select i.id, i.status, to_char(i.day, 'YYYY-MM-DD') as day, to_char(i.time_local, 'HH24:MI') as time, i.format, i.pillar, i.idea, i.cta,
               i.product_code, i.date_ref, i.photo_id, i.piece_status, i.post_id, i.person_text, i.cover_photo_id, i.cover_offset_ms, i.decision, i.change_to,
               ${pecaAprovadaNoBanco(sql`i`)} as agendado, a.id as action_id, a.status as action_status,
               (select c.body from liame.social_post_channel c where c.post_id = i.post_id and c.tenant_id = i.tenant_id
                 order by (c.channel = 'instagram') desc, c.channel limit 1) as texto_do_post
          from liame.content_plan_item i
          left join liame.social_post sp on sp.id = i.post_id and sp.tenant_id = i.tenant_id
          left join liame.action_request a on a.id = sp.action_id and a.tenant_id = sp.tenant_id
         where i.id = ${itemId} and i.plan_id = ${planId}
           for update of i`)
    ).rows[0];
    if (!i) throw problema(404, 'nao-encontrado', 'Não encontramos', 'Item não encontrado neste plano.');
    if (!p.situacoes.includes(i.status)) throw problema(409, 'item-fora', 'O item saiu', 'Este item não está no calendário: volte o item antes de editar.');
    // A ideia nova pedida ao Estrategista (PC21) vale para o item como ele está: a edição espera a escolha.
    if (i.change_to === 'estrategista') throw problema(409, 'alteracao-esperando', 'Uma ideia nova espera', 'Fique com uma das versões da ideia deste item antes de editar.');

    // ---- 1. O item depois da edição (os campos que não vieram ficam como estão).
    const erros: FieldError[] = [];
    const texto = textoDaEdicao(i.person_text ?? i.texto_do_post, body);
    if (texto.erro) erros.push(texto.erro);
    const novo = {
      day: body.day ?? i.day,
      time: body.time ?? i.time,
      format: body.format ?? i.format,
      photoId: body.photo_id ?? i.photo_id,
      textoDaPessoa: texto.texto ?? i.person_text,
      ...capaDepois(i, body),
    };
    if (novo.format !== 'reels') {
      if (body.cover_photo_id) erros.push({ path: 'cover_photo_id', message: 'A capa vale só para o Reels.' });
      if (body.cover_offset_ms !== undefined && body.cover_offset_ms !== null) erros.push({ path: 'cover_offset_ms', message: 'A capa vale só para o Reels.' });
      novo.capaFoto = null;
      novo.capaQuadro = null;
    }
    const mudou = {
      day: novo.day !== i.day,
      time: novo.time !== i.time,
      format: novo.format !== i.format,
      photo: novo.photoId !== i.photo_id,
      texto: novo.textoDaPessoa !== i.person_text,
      capa: novo.capaFoto !== i.cover_photo_id || novo.capaQuadro !== (i.cover_offset_ms === null ? null : Number(i.cover_offset_ms)),
    };
    const campos = Object.entries(mudou)
      .filter(([, m]) => m)
      .map(([c]) => c);
    // A repetição do pedido já feito (ou o pedido que não muda nada): nada a mais, sem a conferência do hash.
    if (!campos.length && !erros.length && !volta?.produto) {
      auditDetail({ after: { item_id: itemId, changed: false } });
      return { changed: false, piece: null, unscheduled: false, detail: await this.planos.detalhe(auth, planId) };
    }

    // ---- 2. O calendário que a pessoa viu (a trava do plano já segura a outra edição até esta acabar).
    if (!volta?.vistoConferido) {
      const visto = await this.planos.detalhe(auth, planId);
      // O hash do calendário que a pessoa viu, não um segredo: comparar direto não vaza nada.
      // nosemgrep: ajinabraham.njsscan.crypto.timing_attack_node.node_timing_attack
      if (visto.content_hash !== body.content_hash) throw problema(409, 'plano-mudou', 'O calendário mudou', 'O calendário mudou desde que você abriu. Confira o item de novo e edite.');
    }
    if (i.action_status === 'executando' || i.action_status === 'executada') {
      throw problema(409, 'post-saindo', 'O post já está saindo', 'O post deste item já está saindo ou já saiu: a edição não muda mais nada.');
    }

    // ---- 3. A reconferência do item inteiro: nada é salvo se algo barrar.
    erros.push(...(await this.reconferir(auth, p.brand_id, plano, i, novo, mudou, body, agora, volta?.produto === true)));
    if (erros.length) {
      const n = erros.length;
      throw new AppProblem(422, 'edicao-barrada', 'A reconferência barrou', `A reconferência barrou ${n} ${n === 1 ? 'ponto' : 'pontos'}; nada foi salvo.`, {}, erros);
    }

    // ---- 4. Gravar: o item agendado perde a aprovação, o item muda e a peça é refeita.
    const quando = agora.toISOString();
    const desagendar = i.agendado && i.action_status === 'aprovada' && i.action_id !== null;
    if (desagendar) {
      await this.actions.cancel(auth, i.action_id!, 'O item foi editado no plano de conteúdo: ele volta para "Aprovar e agendar".');
      // O post de antes não sai mais: deixa de prender a foto e a hora (ERR-278).
      await this.planos.cancelarCanaisDosPosts(auth, i.post_id ? [i.post_id] : [], quando);
    }
    const mediaNova = mudou.photo && novo.photoId !== null;
    await tx.execute(sql`
      update liame.content_plan_item
         set day = ${novo.day}::date, time_local = ${novo.time}::time, format = ${novo.format}, photo_id = ${novo.photoId}::uuid,
             photo_to_produce = ${mediaNova ? sql`null` : sql`photo_to_produce`}, produced_photo_id = ${mediaNova ? sql`null` : sql`produced_photo_id`},
             template = ${modeloDoItemNoBanco(sql`${novo.format}::text`, sql`${novo.photoId}::uuid`)},
             person_text = ${novo.textoDaPessoa}, cover_photo_id = ${novo.capaFoto}::uuid, cover_offset_ms = ${novo.capaQuadro},
             decision = 'editado', piece_approved_at = null, updated_at = ${quando}::timestamptz
       where id = ${itemId} and plan_id = ${planId}`);
    if (mudou.format) {
      const mix = mixComOFormato(plano.mix, i.format as keyof Mix, novo.format as keyof Mix);
      await tx.execute(sql`update liame.content_plan set mix = ${JSON.stringify(mix)}::jsonb, updated_at = ${quando}::timestamptz where id = ${planId}`);
    } else {
      await tx.execute(sql`update liame.content_plan set updated_at = ${quando}::timestamptz where id = ${planId}`);
    }
    let peca: DestinoDaPeca = 'sem_peca';
    if (i.piece_status !== null) {
      // O pedido que esperava sai de Aprovações (como no tirar), e a peça volta a ser feita, só a deste item.
      await this.planos.retirarPecas(auth, planId, itemId, 'item_editado');
      if (await this.planos.refazerPecaDoItem(auth, planId, itemId, agora)) peca = novo.textoDaPessoa !== null ? 'com_o_seu_texto' : 'refeita';
    }
    // Na trilha, os nomes dos campos e o que aconteceu; nunca o texto.
    auditDetail({
      before: { decision: i.decision, agendado: i.agendado },
      after: { item_id: itemId, changed: true, campos, decision: 'editado', piece: peca, unscheduled: desagendar, cancelled_action_id: desagendar ? i.action_id : null },
    });
    return { changed: true, piece: peca, unscheduled: desagendar, detail: await this.planos.detalhe(auth, planId) };
  }

  /** O item travado para a IA no material (PC15, parte 2), com o nível do plano e os pedidos já usados. */
  private async itemDaMidia(planId: string, itemId: string, situacoes: readonly string[]): Promise<ItemDaMidia> {
    const i = (
      await currentTx().execute<ItemDaMidia>(sql`
        select i.status, i.format, i.photo_id, i.ai_level, i.ai_media_status, i.ai_media_request, i.ai_media_request_key::text as ai_media_request_key,
               i.ai_media_candidate_id, i.ai_media_requests, ${nivelDoPlano(sql`pl`)} as nivel_do_plano, pl.ai_media_requests as pedidos_do_plano, i.change_to
          from liame.content_plan_item i join liame.content_plan pl on pl.id = i.plan_id and pl.tenant_id = i.tenant_id
         where i.id = ${itemId} and i.plan_id = ${planId}
           for update of i`)
    ).rows[0];
    if (!i) throw problema(404, 'nao-encontrado', 'Não encontramos', 'Item não encontrado neste plano.');
    if (!situacoes.includes(i.status)) throw problema(409, 'item-fora', 'O item saiu', 'Este item não está no calendário: volte o item antes de mudar a mídia.');
    return i;
  }

  /** O item travado para o pedido de alteração (PC21, parte 1): a mídia, a peça (o pedido dela) e o pedido em aberto. */
  private async itemDaAlteracao(planId: string, itemId: string, situacoes: readonly string[]): Promise<ItemDaAlteracao> {
    const i = (
      await currentTx().execute<ItemDaAlteracao>(sql`
        select i.status, i.format, i.photo_id, i.ai_level, i.ai_media_status, i.ai_media_request, i.ai_media_request_key::text as ai_media_request_key,
               i.ai_media_candidate_id, i.ai_media_requests, ${nivelDoPlano(sql`pl`)} as nivel_do_plano, pl.ai_media_requests as pedidos_do_plano,
               i.decision, i.piece_status, i.post_id, ${pecaAprovadaNoBanco(sql`i`)} as agendado, a.id as action_id, a.status as action_status,
               i.person_text, (select c.body from liame.social_post_channel c where c.post_id = i.post_id and c.tenant_id = i.tenant_id
                                order by (c.channel = 'instagram') desc, c.channel limit 1) as texto_do_post,
               i.alternatives_status, i.alternatives, i.change_request, i.change_to, i.change_key::text as change_key, i.change_previous_text
          from liame.content_plan_item i
          join liame.content_plan pl on pl.id = i.plan_id and pl.tenant_id = i.tenant_id
          left join liame.social_post sp on sp.id = i.post_id and sp.tenant_id = i.tenant_id
          left join liame.action_request a on a.id = sp.action_id and a.tenant_id = sp.tenant_id
         where i.id = ${itemId} and i.plan_id = ${planId}
           for update of i`)
    ).rows[0];
    if (!i) throw problema(404, 'nao-encontrado', 'Não encontramos', 'Item não encontrado neste plano.');
    if (!situacoes.includes(i.status)) throw problema(409, 'item-fora', 'O item saiu', 'Este item não está no calendário: volte o item antes de pedir uma alteração.');
    return i;
  }

  /**
   * O que a IA na foto do item confere antes de gastar (PC15, parte 2; o "Refazer esta mídia" e o campo da mídia do "Pedir
   * alteração"): o nível "Ajustes com IA" (409 `nivel-sem-ia`), o formato (422 `nivel-fora-do-formato`), a foto (409
   * `sem-foto`), um pedido por vez (409 `midia-em-andamento`), a versão nova que ainda espera a escolha (409
   * `versao-esperando`) e a ideia nova que espera a escolha (409 `alteracao-esperando`: ela pode trazer outra foto).
   */
  private conferirAMidia(i: ItemDaMidia): void {
    if ((i.ai_level ?? i.nivel_do_plano ?? 'originais') !== 'ajustes') {
      throw problema(409, 'nivel-sem-ia', 'O item está com os originais', 'O pedido para a imagem vale no nível "Ajustes com IA". Mude o nível do item antes.');
    }
    if (!(FORMATOS_COM_AJUSTE as readonly string[]).includes(i.format)) {
      throw problema(422, 'nivel-fora-do-formato', 'Nível fora do formato', 'Os ajustes com IA valem, por enquanto, só na foto do feed e do Story.');
    }
    if (!i.photo_id) throw problema(409, 'sem-foto', 'O item não tem foto', 'Este item ainda não tem foto de Fotos para a IA ajustar.');
    if (i.ai_media_status !== null && (IA_NA_MIDIA_EM_CURSO as readonly string[]).includes(i.ai_media_status)) {
      throw problema(409, 'midia-em-andamento', 'A IA já está nesta foto', 'A IA ainda está fazendo a versão anterior desta foto. Espere ela chegar e peça de novo.');
    }
    if (i.ai_media_candidate_id) throw problema(409, 'versao-esperando', 'Uma versão nova espera', 'Fique com uma das duas versões desta foto antes de pedir outra.');
    if (i.change_to === 'estrategista') {
      throw problema(409, 'alteracao-esperando', 'Uma ideia nova espera', 'A ideia nova deste item pode trazer outra foto: fique com uma das versões da ideia antes de mudar a foto.');
    }
  }

  /**
   * A reserva de um pedido à IA (PC15, parte 2; PC21): 5 por item e 40 por plano, divididos entre o "Refazer esta mídia" e o
   * "Pedir alteração" (os dois campos juntos contam 1). Na gravação, com o plano e o item travados; a condição segura o teto
   * mesmo assim (409 `limite-de-pedidos`). Devolve quantos o item e o plano usaram.
   */
  private async reservarPedido(planId: string, itemId: string, usadosNoItem: number, quando: SQL): Promise<{ item: number; plano: number }> {
    if (usadosNoItem >= CONTENT_MEDIA_REDO_LIMITS.item) {
      throw problema(409, 'limite-de-pedidos', 'O limite do item acabou', `Este item já usou os ${CONTENT_MEDIA_REDO_LIMITS.item} pedidos para a IA.`);
    }
    const doPlano = (
      await currentTx().execute<{ n: number }>(sql`
        update liame.content_plan set ai_media_requests = ai_media_requests + 1, updated_at = ${quando}
         where id = ${planId} and ai_media_requests < ${CONTENT_MEDIA_REDO_LIMITS.plan}
        returning ai_media_requests as n`)
    ).rows[0];
    if (!doPlano) throw problema(409, 'limite-de-pedidos', 'O limite do plano acabou', `O plano já usou os ${CONTENT_MEDIA_REDO_LIMITS.plan} pedidos para a IA.`);
    const doItem = (
      await currentTx().execute<{ n: number }>(sql`
        update liame.content_plan_item set ai_media_requests = ai_media_requests + 1, updated_at = ${quando}
         where id = ${itemId} and plan_id = ${planId} and ai_media_requests < ${CONTENT_MEDIA_REDO_LIMITS.item}
        returning ai_media_requests as n`)
    ).rows[0];
    if (!doItem) throw problema(409, 'limite-de-pedidos', 'O limite do item acabou', `Este item já usou os ${CONTENT_MEDIA_REDO_LIMITS.item} pedidos para a IA.`);
    return { item: Number(doItem.n), plano: Number(doPlano.n) };
  }

  /** O pedido da pessoa na fila da IA na foto (PC15, parte 2): a vez abre na hora, com o pedido e a chave. */
  private async pedidoNaFilaDaMidia(planId: string, itemId: string, pedido: string, key: string, quando: SQL): Promise<void> {
    await currentTx().execute(sql`
      update liame.content_plan_item
         set ai_media_status = 'na_fila', ai_media_reason = null, ai_media_explanation = null, ai_media_steps = null, ai_media_compliance = null,
             ai_media_request = ${pedido}, ai_media_request_key = ${key}::uuid, ai_media_attempts = 0, ai_media_next_at = ${quando}, updated_at = ${quando}
       where id = ${itemId} and plan_id = ${planId}`);
  }

  /** O calendário que a pessoa viu (409 `plano-mudou` se ele mudou depois). */
  private async conferirOVisto(auth: AuthContext, planId: string, hash: string): Promise<void> {
    const visto = await this.planos.detalhe(auth, planId);
    // O hash do calendário que a pessoa viu, não um segredo: comparar direto não vaza nada.
    // nosemgrep: ajinabraham.njsscan.crypto.timing_attack_node.node_timing_attack
    if (visto.content_hash !== hash) throw problema(409, 'plano-mudou', 'O calendário mudou', 'O calendário mudou desde que você abriu. Confira o item de novo.');
  }

  /**
   * O nível de IA no material do item ("cada item pode mudar o nível na gaveta dele", §18.4; PC15, parte 2): nulo volta ao
   * do plano. Só com a `criacao_ia` (409 `funcao-desligada`) e com o `content_hash` do calendário que a pessoa viu (409
   * `plano-mudou`). "Ajustes com IA" só no feed e no Story (422 `nivel-fora-do-formato`): com a foto, a vez da IA abre na
   * hora (no item que já tem peça, a versão nova chega ao lado da atual). "Só os originais" tira o item da fila (o que a IA
   * estava fazendo sai sem entrar em Fotos). O que já foi feito fica: para voltar à foto de antes, "Usar o original". O
   * nível não muda o hash do calendário; o mesmo nível de novo não muda nada.
   */
  async nivelDoItem(auth: AuthContext, planId: string, itemId: string, body: SetContentPlanItemAiLevelRequest, agora = new Date()): Promise<ContentPlanDetailResponse> {
    const p = await this.preparar(auth, planId);
    const i = await this.itemDaMidia(planId, itemId, p.situacoes);
    if (body.level === i.ai_level) {
      auditDetail({ after: { item_id: itemId, changed: false } });
      return this.planos.detalhe(auth, planId);
    }
    await this.conferirOVisto(auth, planId, body.content_hash);
    const antes = i.ai_level ?? i.nivel_do_plano ?? 'originais';
    const depois = body.level ?? i.nivel_do_plano ?? 'originais';
    if (depois === 'ajustes' && !(FORMATOS_COM_AJUSTE as readonly string[]).includes(i.format)) {
      const frase = 'Os ajustes com IA valem, por enquanto, só na foto do feed e do Story. Este item fica com os originais.';
      throw new AppProblem(422, 'nivel-fora-do-formato', 'Nível fora do formato', frase, {}, [{ path: 'level', message: frase }]);
    }
    const abre = depois === 'ajustes' && i.photo_id !== null && (i.ai_media_status === null || i.ai_media_status === 'original' || i.ai_media_status === 'falhou');
    const sai = depois === 'originais' && i.ai_media_status !== null && (IA_NA_MIDIA_EM_CURSO as readonly string[]).includes(i.ai_media_status);
    const quando = sql`${agora.toISOString()}::timestamptz`;
    await currentTx().execute(sql`
      update liame.content_plan_item
         set ai_level = ${body.level},
             ${
               abre
                 ? sql`ai_media_status = 'na_fila', ai_media_reason = null, ai_media_request = null, ai_media_request_key = null, ai_media_attempts = 0, ai_media_next_at = ${quando},`
                 : sai
                   ? sql`ai_media_status = 'original', ai_media_reason = 'nivel', ai_media_next_at = null,`
                   : sql``
             }
             updated_at = ${quando}
       where id = ${itemId} and plan_id = ${planId}`);
    auditDetail({ before: { ai_level: antes }, after: { item_id: itemId, changed: true, ai_level: body.level, vale: depois, fila: abre ? 'abriu' : sai ? 'saiu' : 'igual' } });
    return this.planos.detalhe(auth, planId);
  }

  /**
   * "Refazer esta mídia" com o "Pedido para a IA nesta mídia" (D-PC-82; PC15, parte 2): o pedido da pessoa, até 200 letras,
   * vai ao Criativo como dado, depois das regras fixas; a edição parte sempre da foto original, e a versão nova chega ao
   * lado da atual. Antes de gastar: o pedido vazio (422 `pedido-vazio`) e o que muda o produto, escreve na foto ou põe
   * pessoa (422, a mesma régua da edição de foto, `problemaDoPedidoDaFoto`); o nível "Ajustes com IA" (409 `nivel-sem-ia`),
   * o formato (422 `nivel-fora-do-formato`), a foto (409 `sem-foto`), um pedido por vez (409 `midia-em-andamento`) e a
   * versão nova que ainda espera a escolha (409 `versao-esperando`). O limite (5 por item e 40 por plano) se reserva na
   * gravação, com o plano e o item travados (409 `limite-de-pedidos`). A mesma chave de novo não conta de novo; a mesma
   * chave com outro pedido volta 409 `pedido-repetido` (V149). Na trilha, só as contagens; nunca o texto.
   */
  async refazerMidia(auth: AuthContext, planId: string, itemId: string, body: RedoContentPlanItemMediaRequest, agora = new Date()): Promise<ContentPlanDetailResponse> {
    const p = await this.preparar(auth, planId);
    const i = await this.itemDaMidia(planId, itemId, p.situacoes);
    const pedido = body.prompt.trim();
    if (i.ai_media_request_key === body.key) {
      if (i.ai_media_request !== pedido) throw problema(409, 'pedido-repetido', 'Este pedido já foi feito', 'Este pedido já foi mandado com outro texto. Abra o item de novo e peça outra vez.');
      auditDetail({ after: { item_id: itemId, changed: false } });
      return this.planos.detalhe(auth, planId);
    }
    await this.conferirOVisto(auth, planId, body.content_hash);
    const campo = (status: number, codigo: string, titulo: string, frase: string): AppProblem => new AppProblem(status, codigo, titulo, frase, {}, [{ path: 'prompt', message: frase }]);
    if (!pedido) throw campo(422, 'pedido-vazio', 'Escreva o pedido', 'Escreva o que mudar na foto: a luz, o fundo, o cenário ou o enquadramento.');
    const recusa = problemaDoPedidoDaFoto(pedido);
    if (recusa) throw campo(422, recusa.code, 'Este pedido não pode ir', recusa.frase);
    this.conferirAMidia(i);
    const quando = sql`${agora.toISOString()}::timestamptz`;
    // A reserva do plano na gravação: o plano está travado (`preparar`), e a condição segura o teto mesmo assim.
    const usados = await this.reservarPedido(planId, itemId, Number(i.ai_media_requests), quando);
    await this.pedidoNaFilaDaMidia(planId, itemId, pedido, body.key, quando);
    auditDetail({ after: { item_id: itemId, changed: true, requests_used: usados.item, plan_requests_used: usados.plano, prompt_length: pedido.length } });
    return this.planos.detalhe(auth, planId);
  }

  /**
   * "Pedir alteração" de um item (PC21, parte 1; §19.7; D-PC-82): só aquele item volta à equipe, e a versão nova chega ao
   * lado da anterior. O que mudar no texto ou na ideia (até 300 letras) vai, como dado, ao Social media (`social`: o texto do
   * post, escrito de novo pela rotina das peças, com o texto de antes guardado) ou ao Estrategista (`estrategista`: uma ideia
   * nova no mesmo dia, hora e formato, pela fila das alternativas); o que mudar na imagem (até 200 letras) vai ao Criativo,
   * como o "Refazer esta mídia". Os dois campos juntos contam 1 pedido, no limite de 5 por item e 40 por plano (dividido com
   * o "Refazer esta mídia"), e nunca contam nas trocas. Antes de gastar, e antes da primeira gravação (V86): o pedido vazio,
   * o destino, a régua da foto no campo da imagem (422), a ideia junto da imagem (422 `ideia-e-midia`: a ideia nova pode
   * trazer outra mídia), o pedido que ainda espera (409 `alteracao-esperando`), a ideia fora do calendário proposto (409
   * `ideia-so-no-proposto`), o texto sem a peça pronta (409 `peca-nao-pronta`), o post que já está saindo (409
   * `post-saindo`) e as conferências da IA na foto. O pedido do texto tira a decisão do item (a versão nova se decide de
   * novo); o do Social media também tira a peça de Aprovações (a aprovada perde a aprovação) e a refaz. A mesma chave de novo
   * não conta de novo; com outro pedido, 409 `pedido-repetido` (V149). Na trilha, só os tamanhos e as contagens.
   */
  async pedirAlteracao(auth: AuthContext, planId: string, itemId: string, body: ChangeContentPlanItemRequest, agora = new Date()): Promise<ContentPlanDetailResponse> {
    const p = await this.preparar(auth, planId);
    await this.exigirOPedido(auth, p.brand_id);
    const i = await this.itemDaAlteracao(planId, itemId, p.situacoes);
    const texto = body.text?.trim() ?? '';
    const midia = body.media?.trim() ?? '';
    const destino = texto ? (body.text_to ?? null) : null;
    if (i.change_key === body.key) {
      const mesmo = (i.change_request ?? '') === texto && (i.change_to ?? null) === destino && (!midia || (i.ai_media_request === midia && i.ai_media_request_key === body.key));
      if (!mesmo) throw problema(409, 'pedido-repetido', 'Este pedido já foi feito', 'Este pedido já foi mandado com outro texto. Abra o item de novo e peça outra vez.');
      auditDetail({ after: { item_id: itemId, changed: false } });
      return this.planos.detalhe(auth, planId);
    }
    await this.conferirOVisto(auth, planId, body.content_hash);
    const campo = (codigo: string, titulo: string, path: string, frase: string): AppProblem => new AppProblem(422, codigo, titulo, frase, {}, [{ path, message: frase }]);
    if (!texto && !midia) throw campo('pedido-vazio', 'Escreva o pedido', 'text', 'Escreva o que mudar em pelo menos um dos campos.');
    if (texto && !destino) throw campo('sem-destino', 'Escolha a quem vai', 'text_to', 'Escolha a quem vai o pedido do texto: ao Social media (o texto do post) ou ao Estrategista (a ideia do item).');
    if (!texto && body.text_to) throw campo('destino-sem-pedido', 'Falta o pedido', 'text', 'O destino vai com o pedido do texto ou da ideia: escreva o que mudar.');
    if (midia) {
      const recusa = problemaDoPedidoDaFoto(midia);
      if (recusa) throw campo(recusa.code, 'Este pedido não pode ir', 'media', recusa.frase);
    }
    const ideia = destino === 'estrategista';
    const doTexto = destino === 'social';
    if (ideia && midia) {
      throw campo('ideia-e-midia', 'Um pedido de cada vez', 'media', 'A ideia nova pode trazer outra mídia: peça a ideia agora e, depois de ficar com uma das versões, a mudança na imagem.');
    }
    if (i.change_request !== null) {
      throw problema(409, 'alteracao-esperando', 'Uma alteração espera', 'Este item já tem um pedido de alteração: espere a versão nova e fique com uma das duas antes de pedir outra.');
    }
    if (ideia) {
      if (p.status !== 'proposto') {
        throw problema(409, 'ideia-so-no-proposto', 'A ideia muda no calendário proposto', 'A ideia do item muda só no calendário que espera a sua aprovação. No aprovado, peça a mudança do texto ao Social media ou use o "Editar".');
      }
      if (i.alternatives_status === 'pedido') throw problema(409, 'alternativas-em-andamento', 'Já estamos buscando', 'O Estrategista já está montando as alternativas deste item.');
      const midiaEmCurso = i.ai_media_status !== null && (IA_NA_MIDIA_EM_CURSO as readonly string[]).includes(i.ai_media_status);
      if (midiaEmCurso || i.ai_media_candidate_id) {
        throw problema(409, 'midia-esperando', 'A foto espera', 'A IA ainda está nesta foto, ou a versão nova dela espera a sua escolha: resolva a foto antes de pedir outra ideia.');
      }
    }
    let anterior: string | null = null;
    if (doTexto) {
      // Desde a PC19, o Story de foto leva o texto curto do Social media na imagem; a legenda, nenhum Story tem (ERR-320).
      if (i.format === 'story') throw problema(409, 'peca-sem-texto', 'O Story não tem legenda', STORY_SEM_LEGENDA);
      if (i.piece_status !== 'pronta' || !i.post_id) {
        throw problema(409, 'peca-nao-pronta', 'O texto chega com a peça', 'O texto do post chega com a peça: peça a alteração do texto quando ela estiver pronta.');
      }
      if (i.action_status === 'executando' || i.action_status === 'executada') {
        throw problema(409, 'post-saindo', 'O post já está saindo', 'O post deste item já está saindo ou já saiu: a alteração não muda mais nada.');
      }
      anterior = (i.person_text ?? i.texto_do_post)?.trim() || null;
      if (!anterior || anterior.length > TEXTO_ANTERIOR_MAX) throw problema(409, 'peca-sem-texto', 'A peça não tem texto', 'A peça deste item não tem um texto para escrever de novo.');
    }
    if (midia) this.conferirAMidia(i);

    // ---- As gravações: a reserva, a mídia na fila, o pedido no item e, no texto, a peça refeita.
    const quando = sql`${agora.toISOString()}::timestamptz`;
    const usados = await this.reservarPedido(planId, itemId, Number(i.ai_media_requests), quando);
    if (midia) await this.pedidoNaFilaDaMidia(planId, itemId, midia, body.key, quando);
    await currentTx().execute(sql`
      update liame.content_plan_item
         set change_key = ${body.key}::uuid, change_request = ${texto || null}, change_to = ${destino}, change_previous_text = ${anterior},
             ${texto ? sql`decision = null,` : sql``}
             ${ideia ? sql`alternatives_status = 'pedido', alternatives = null, alternatives_error = null, alternatives_requested_at = ${quando},` : sql``}
             ${doTexto ? sql`person_text = null,` : sql``}
             updated_at = ${quando}
       where id = ${itemId} and plan_id = ${planId}`);
    let desagendar = false;
    if (doTexto) {
      desagendar = i.agendado && i.action_status === 'aprovada' && i.action_id !== null;
      if (desagendar) {
        await this.actions.cancel(auth, i.action_id!, 'Foi pedida uma alteração no texto do item no plano de conteúdo: ele volta para "Aprovar e agendar".');
        // O post de antes não sai mais: deixa de prender a foto e a hora (ERR-278).
        await this.planos.cancelarCanaisDosPosts(auth, i.post_id ? [i.post_id] : [], agora.toISOString());
      }
      await this.planos.retirarPecas(auth, planId, itemId, 'alteracao_pedida', agora);
      await this.planos.refazerPecaDoItem(auth, planId, itemId, agora);
    }
    auditDetail({
      before: { decision: i.decision, agendado: i.agendado },
      after: {
        item_id: itemId,
        changed: true,
        text_to: destino,
        text_length: texto.length,
        media_length: midia.length,
        requests_used: usados.item,
        plan_requests_used: usados.plano,
        unscheduled: desagendar,
        cancelled_action_id: desagendar ? i.action_id : null,
      },
    });
    return this.planos.detalhe(auth, planId);
  }

  /**
   * "Ficar com esta" do pedido de alteração do texto ou da ideia (PC21, parte 1): `new` fica com a versão nova; `previous`,
   * com a anterior. No Estrategista, a nova é a troca pela ideia que chegou (`PlanoDeConteudoService.trocar`: o dia, a hora e
   * o formato ficam, e a peça se refaz com o item novo) e a anterior só larga a ideia nova; com a ideia ainda chegando, 409
   * `versao-chegando`. No Social media, a nova deixa o texto que chegou e aceita o item (409 `versao-chegando` sem a peça
   * pronta); a anterior volta ao texto de antes pela MESMA edição do "Editar" (a reconferência, o 422 sem salvar, a decisão
   * `editado` e a peça refeita com o texto, sem IA). Em todos, o pedido em aberto sai do item. Sem pedido em aberto, 409
   * `sem-versao-nova`; com o `content_hash` do calendário que a pessoa viu (409 `plano-mudou`).
   */
  async escolherAlteracao(auth: AuthContext, planId: string, itemId: string, body: ChooseContentPlanItemChangeRequest, agora = new Date()): Promise<EditContentPlanItemResponse> {
    const p = await this.preparar(auth, planId);
    const i = await this.itemDaAlteracao(planId, itemId, p.situacoes);
    if (i.change_request === null || i.change_to === null) throw problema(409, 'sem-versao-nova', 'Não há versão nova', 'Não há pedido de alteração esperando neste item.');
    await this.conferirOVisto(auth, planId, body.content_hash);
    const chegando = (): AppProblem => problema(409, 'versao-chegando', 'A versão nova ainda está chegando', 'A versão nova deste item ainda está sendo feita. Espere ela chegar para escolher.');
    const quando = agora.toISOString();
    const largar = sql`change_request = null, change_to = null, change_previous_text = null, updated_at = ${quando}::timestamptz`;
    const vazio = async (): Promise<EditContentPlanItemResponse> => ({ changed: false, piece: null, unscheduled: false, detail: await this.planos.detalhe(auth, planId) });

    if (i.change_to === 'estrategista') {
      const pronta = i.alternatives_status === 'pronto' && Array.isArray(i.alternatives) && i.alternatives.length > 0;
      if (body.keep === 'new') {
        if (!pronta) throw i.alternatives_status === 'pedido' ? chegando() : problema(409, 'sem-versao-nova', 'Não há versão nova', 'A ideia nova não chegou: fique com a anterior e peça de novo.');
        await currentTx().execute(sql`update liame.content_plan_item set ${largar} where id = ${itemId} and plan_id = ${planId}`);
        const detail = await this.planos.trocar(auth, planId, itemId, { alternative: 0 }, agora);
        auditDetail({ after: { item_id: itemId, keep: 'new', to: 'estrategista' } });
        return { changed: true, piece: i.piece_status !== null ? 'refeita' : 'sem_peca', unscheduled: false, detail };
      }
      await currentTx().execute(sql`
        update liame.content_plan_item set ${largar}, alternatives_status = null, alternatives = null, alternatives_error = null, alternatives_requested_at = null
         where id = ${itemId} and plan_id = ${planId}`);
      auditDetail({ after: { item_id: itemId, keep: 'previous', to: 'estrategista' } });
      return vazio();
    }

    // O Social media: a versão nova é o texto do post da peça pronta.
    if (body.keep === 'new') {
      if (i.piece_status !== 'pronta' || !i.post_id) throw chegando();
      await currentTx().execute(sql`update liame.content_plan_item set ${largar}, decision = 'aceito' where id = ${itemId} and plan_id = ${planId}`);
      auditDetail({ after: { item_id: itemId, keep: 'new', to: 'social', decision: 'aceito' } });
      return vazio();
    }
    const anterior = i.change_previous_text;
    await currentTx().execute(sql`update liame.content_plan_item set ${largar} where id = ${itemId} and plan_id = ${planId}`);
    if (!anterior) {
      auditDetail({ after: { item_id: itemId, keep: 'previous', to: 'social', sem_texto: true } });
      return vazio();
    }
    const r = await this.editar(auth, planId, itemId, { content_hash: body.content_hash, text: anterior }, agora);
    auditDetail({ after: { item_id: itemId, keep: 'previous', to: 'social', changed: r.changed, piece: r.piece, unscheduled: r.unscheduled } });
    return r;
  }

  /** Os posts de um dia do plano, travados na ordem da hora (PC21, parte 2): os do calendário e os tirados (que ficam de fora). */
  private async postsDoDia(planId: string, dia: string, situacoes: readonly string[]): Promise<PostDoDia[]> {
    return (
      await currentTx().execute<PostDoDia>(sql`
        select i.id, to_char(i.time_local, 'HH24:MI') as time, i.status, i.format, i.photo_id, i.produced_photo_id, i.ai_level, i.ai_media_status, i.ai_media_request,
               i.ai_media_request_key::text as ai_media_request_key, i.ai_media_candidate_id, i.ai_media_requests, ${nivelDoPlano(sql`pl`)} as nivel_do_plano,
               pl.ai_media_requests as pedidos_do_plano, i.decision, i.piece_status, i.post_id, ${pecaAprovadaNoBanco(sql`i`)} as agendado,
               a.id as action_id, a.status as action_status, i.person_text,
               (select c.body from liame.social_post_channel c where c.post_id = i.post_id and c.tenant_id = i.tenant_id
                 order by (c.channel = 'instagram') desc, c.channel limit 1) as texto_do_post,
               i.alternatives_status, i.alternatives, i.change_request, i.change_to, i.change_key::text as change_key, i.change_previous_text, i.ai_create_status
          from liame.content_plan_item i
          join liame.content_plan pl on pl.id = i.plan_id and pl.tenant_id = i.tenant_id
          left join liame.social_post sp on sp.id = i.post_id and sp.tenant_id = i.tenant_id
          left join liame.action_request a on a.id = sp.action_id and a.tenant_id = sp.tenant_id
         where i.plan_id = ${planId} and i.day = ${dia}::date and i.status in ${[...situacoes, 'tirado']}
         order by i.time_local, i.id
           for update of i`)
    ).rows;
  }

  /**
   * "Pedir alteração do dia" (PC21, parte 2; §19.7; D-PC-94): um pedido só para os posts de um dia. Cada post entra pela
   * régua de `destinoNoPedidoDoDia` (a mesma da tela, V74), e os de fora voltam com o motivo (o tirado, o que já saiu, o que
   * a IA ainda cria, o que espera material, o que tem alteração aberta, o que chegou aos 5 pedidos e o que não tem nenhuma
   * das partes marcadas). A ideia vai ao Estrategista pela fila das alternativas, uma por post, e cada troca vê as ideias e as
   * fotos dos outros posts do dia (`PlanoDeConteudoService.alternativas`); o texto vai ao Social media (a peça refeita, o
   * agendado perde a aprovação) e a imagem ao Criativo, como no pedido de um item. Cada post conta 1 pedido no limite de 5
   * por item e 40 por plano; o dia que não cabe no plano volta 409 `limite-de-pedidos` sem gravar nada. Antes de gastar e de
   * gravar (V86): as recusas 422 de `conferirPedidoDoDia`, a ideia fora do calendário proposto (409 `ideia-so-no-proposto`)
   * e o dia sem post para refazer (409 `nada-a-refazer`). A mesma chave de novo não conta de novo; com outro pedido, 409
   * `pedido-repetido` (V149). Na trilha, só as contagens e o tamanho do pedido.
   */
  async pedirAlteracaoDoDia(auth: AuthContext, planId: string, body: ChangeContentPlanDayRequest, agora = new Date()): Promise<ChangeContentPlanDayResponse> {
    const p = await this.preparar(auth, planId);
    await this.exigirOPedido(auth, p.brand_id);
    const posts = await this.postsDoDia(planId, body.day, p.situacoes);
    const pedido = body.request.trim();
    const daChave = posts.filter((i) => i.change_key === body.key);
    if (daChave.length) {
      const feitos = daChave.map((i) => ({ item_id: i.id, to: destinosGravados(i, body.key) }));
      if (!daChave.every((i, n) => mesmoPedidoDoDia(i, feitos[n]!.to, pedido, body.parts))) {
        throw problema(409, 'pedido-repetido', 'Este pedido já foi feito', 'Este pedido do dia já foi mandado com outro texto. Abra o dia de novo e peça outra vez.');
      }
      auditDetail({ after: { day: body.day, changed: false } });
      return { changed: false, items: feitos, left_out: [], unscheduled: 0, detail: await this.planos.detalhe(auth, planId) };
    }
    await this.conferirOVisto(auth, planId, body.content_hash);
    const recusa = conferirPedidoDoDia(pedido, body.parts);
    if (recusa) throw new AppProblem(422, recusa.code, 'Este pedido não pode ir', recusa.frase, {}, [{ path: recusa.path, message: recusa.frase }]);
    if (body.parts.idea && p.status !== 'proposto') {
      throw problema(409, 'ideia-so-no-proposto', 'A ideia muda no calendário proposto', 'A ideia dos posts muda só no calendário que espera a sua aprovação. No aprovado, peça o texto ou a imagem.');
    }
    const decididos = posts.map((i) => ({ i, d: destinoNoPedidoDoDia(postParaOPedidoDoDia(i), body.parts) }));
    const entram = decididos.flatMap((x) => (x.d.ok ? [{ i: x.i, to: x.d.to }] : []));
    const fora = decididos.flatMap((x) => (x.d.ok ? [] : [{ item_id: x.i.id, reason: x.d.reason }]));
    if (!entram.length) throw problema(409, 'nada-a-refazer', 'Nenhum post para refazer', 'Nenhum post deste dia pode ser refeito agora com o que foi marcado.');
    const usadosNoPlano = Number(entram[0]!.i.pedidos_do_plano);
    const resta = Math.max(CONTENT_MEDIA_REDO_LIMITS.plan - usadosNoPlano, 0);
    if (entram.length > resta) {
      throw problema(409, 'limite-de-pedidos', 'Faltam pedidos no plano', `Restam ${resta} pedidos no plano, e o dia tem ${entram.length} posts para refazer: peça a alteração de cada post na gaveta dele.`);
    }

    // ---- As gravações, post a post, na ordem da hora: a reserva, a imagem na fila, o pedido no item e, no texto, a peça refeita.
    const quando = sql`${agora.toISOString()}::timestamptz`;
    let noPlano = usadosNoPlano;
    let desagendados = 0;
    for (const { i, to } of entram) {
      noPlano = (await this.reservarPedido(planId, i.id, Number(i.ai_media_requests), quando)).plano;
      const ideia = to.includes('estrategista');
      const doTexto = to.includes('social');
      if (to.includes('criativo')) await this.pedidoNaFilaDaMidia(planId, i.id, pedido, body.key, quando);
      const anterior = doTexto ? ((i.person_text ?? i.texto_do_post)?.trim() ?? null) : null;
      await currentTx().execute(sql`
        update liame.content_plan_item
           set change_key = ${body.key}::uuid, change_request = ${ideia || doTexto ? pedido : null}, change_to = ${ideia ? 'estrategista' : doTexto ? 'social' : null},
               change_previous_text = ${anterior},
               ${ideia || doTexto ? sql`decision = null,` : sql``}
               ${ideia ? sql`alternatives_status = 'pedido', alternatives = null, alternatives_error = null, alternatives_requested_at = ${quando},` : sql``}
               ${doTexto ? sql`person_text = null,` : sql``}
               updated_at = ${quando}
         where id = ${i.id} and plan_id = ${planId}`);
      if (doTexto) {
        if (i.agendado && i.action_status === 'aprovada' && i.action_id !== null) {
          await this.actions.cancel(auth, i.action_id, 'Foi pedida uma alteração no texto dos posts do dia no plano de conteúdo: ele volta para "Aprovar e agendar".');
          // O post de antes não sai mais: deixa de prender a foto e a hora (ERR-278).
          await this.planos.cancelarCanaisDosPosts(auth, i.post_id ? [i.post_id] : [], agora.toISOString());
          desagendados += 1;
        }
        await this.planos.retirarPecas(auth, planId, i.id, 'alteracao_pedida', agora);
        await this.planos.refazerPecaDoItem(auth, planId, i.id, agora);
      }
    }
    auditDetail({
      after: {
        day: body.day,
        changed: true,
        idea: body.parts.idea,
        text: body.parts.text,
        media: body.parts.media,
        items: entram.length,
        left_out: fora.length,
        request_length: pedido.length,
        plan_requests_used: noPlano,
        unscheduled: desagendados,
      },
    });
    return { changed: true, items: entram.map((x) => ({ item_id: x.i.id, to: x.to })), left_out: fora, unscheduled: desagendados, detail: await this.planos.detalhe(auth, planId) };
  }

  /**
   * "Ficar com as novas (N)" (PC21, parte 2; D-PC-94): nos posts de um dia em que a versão nova chegou e nenhuma outra
   * ainda está chegando (`prontoParaFicarComAsNovas`, a régua da tela), cada versão fica como no "Ficar com esta": a ideia
   * nova pela troca, o texto novo aceita o item e a foto nova pela edição do "Editar" (com o texto novo junto, quando os dois
   * chegaram: a peça é montada com ele, sem chamar a IA de novo). O calendário que a pessoa viu é conferido uma vez, antes
   * do primeiro (409 `plano-mudou`); sem versão nova pronta no dia, 409 `sem-versao-nova`. A reconferência que barra um post
   * volta 409 `versao-barrada` sem gravar nada: a escolha daquele post fica na gaveta dele.
   */
  async ficarComAsNovasDoDia(auth: AuthContext, planId: string, body: ChooseContentPlanDayChangesRequest, agora = new Date()): Promise<ChooseContentPlanDayChangesResponse> {
    const p = await this.preparar(auth, planId);
    const prontos = (await this.postsDoDia(planId, body.day, p.situacoes)).filter((i) => i.status !== 'tirado' && prontoParaFicarComAsNovas(versoesDoPost(i)));
    if (!prontos.length) throw problema(409, 'sem-versao-nova', 'Não há versão nova', 'Nenhuma versão nova chegou pronta nos posts deste dia: espere chegar, ou escolha post a post na gaveta.');
    await this.conferirOVisto(auth, planId, body.content_hash);
    const quando = agora.toISOString();
    const largar = sql`change_request = null, change_to = null, change_previous_text = null, updated_at = ${quando}::timestamptz`;
    let desagendados = 0;
    for (const i of prontos) {
      const v = versoesDoPost(i);
      if (v.textoNovo && i.change_to === 'estrategista') {
        // A troca larga o pedido e refaz a peça com o item novo (o mesmo dia, hora e formato).
        await this.planos.trocar(auth, planId, i.id, { alternative: 0 }, agora);
        continue;
      }
      if (v.fotoNova) {
        const candidata = i.ai_media_candidate_id!;
        const textoNovo = v.textoNovo ? i.texto_do_post : null;
        await currentTx().execute(sql`
          update liame.content_plan_item set ai_media_candidate_id = null, ${textoNovo ? largar : sql`updated_at = ${quando}::timestamptz`}
           where id = ${i.id} and plan_id = ${planId}`);
        try {
          const r = await this.editar(auth, planId, i.id, { content_hash: body.content_hash, photo_id: candidata, ...(textoNovo ? { text: textoNovo } : {}) }, agora, { vistoConferido: true });
          if (r.unscheduled) desagendados += 1;
        } catch (err) {
          if (!(err instanceof AppProblem) || err.getStatus() !== 422) throw err;
          throw problema(409, 'versao-barrada', 'Uma versão nova não passou', `A versão nova do post das ${i.time} não passou na reconferência: nada foi salvo. Escolha a versão dele na gaveta.`);
        }
        continue;
      }
      // Só o texto novo do Social media: fica, e o item é aceito.
      await currentTx().execute(sql`update liame.content_plan_item set ${largar}, decision = 'aceito' where id = ${i.id} and plan_id = ${planId}`);
    }
    auditDetail({ after: { day: body.day, kept: prontos.length, unscheduled: desagendados } });
    return { kept: prontos.length, unscheduled: desagendados, detail: await this.planos.detalhe(auth, planId) };
  }

  /**
   * "Ficar com esta" (PC15, parte 2): com a versão nova ao lado da atual, `new` troca a foto do item pela nova pela mesma
   * edição do "Editar" do item (outra mídia de Fotos) (a reconferência, o 422 sem salvar, a decisão `editado`, a peça refeita e
   * o agendado que perde a aprovação); `previous` deixa a atual, e a nova fica só em Fotos. Sem a versão nova, 409
   * `sem-versao-nova`; com o `content_hash` do calendário que a pessoa viu (409 `plano-mudou`).
   */
  async escolherMidia(auth: AuthContext, planId: string, itemId: string, body: ChooseContentPlanItemMediaRequest, agora = new Date()): Promise<EditContentPlanItemResponse> {
    const p = await this.preparar(auth, planId);
    const i = await this.itemDaMidia(planId, itemId, p.situacoes);
    if (!i.ai_media_candidate_id) throw problema(409, 'sem-versao-nova', 'Não há versão nova', 'Não há versão nova esperando neste item.');
    await this.conferirOVisto(auth, planId, body.content_hash);
    const candidata = i.ai_media_candidate_id;
    // A versão nova sai do item antes da edição: se a reconferência barrar, a transação inteira volta, e ela também.
    await currentTx().execute(sql`update liame.content_plan_item set ai_media_candidate_id = null, updated_at = ${agora.toISOString()}::timestamptz where id = ${itemId} and plan_id = ${planId}`);
    if (body.keep === 'previous') {
      auditDetail({ after: { item_id: itemId, keep: 'previous', candidate_id: candidata } });
      return { changed: false, piece: null, unscheduled: false, detail: await this.planos.detalhe(auth, planId) };
    }
    const r = await this.editar(auth, planId, itemId, { content_hash: body.content_hash, photo_id: candidata }, agora);
    auditDetail({ after: { item_id: itemId, keep: 'new', candidate_id: candidata, changed: r.changed, piece: r.piece, unscheduled: r.unscheduled } });
    return r;
  }

  /**
   * "Voltar ao produto" (D-PC-88; PC20, parte 2): o item criado no lugar do produto sem foto (o plano "Montar com o que
   * tem") volta ao produto com a foto do celular que chegou em Fotos. Só no item que guarda o produto que espera (409
   * `sem-produto-esperando`), até a véspera do item às 14h, no fuso da loja (409 `prazo-da-foto`), e sem a criação da IA
   * no meio (409 `criacao-em-curso`). Com o `content_hash` do calendário que a pessoa viu (409 `plano-mudou`), conferido
   * uma vez antes de o item mudar. O item vira o produto (o pilar, o código, a ideia e o porquê pelo código, sem IA), a
   * criação do plano que não chegou a entrar sai (a mídia criada que não foi usada sai de Fotos), e a foto do celular entra
   * pela mesma edição do "Editar" do item (outra mídia de Fotos) (a reconferência, o 422 sem salvar, a decisão `editado`, a
   * peça refeita e o agendado que perde a aprovação). Depois, a IA ajusta a foto em volta do produto, sem mexer nele (L1):
   * o nível do item vira "Ajustes com IA" e a vez dele abre na fila do ajuste.
   */
  async voltarAoProduto(auth: AuthContext, planId: string, itemId: string, body: BackToProductContentPlanItemRequest, agora = new Date()): Promise<EditContentPlanItemResponse> {
    const tx = currentTx();
    const p = await this.preparar(auth, planId);
    const plano = await lerPlanoParaOAjuste(planId);
    if (!plano) throw problema(404, 'nao-encontrado', 'Não encontramos', 'Plano não encontrado nesta empresa.');
    const i = (
      await tx.execute<{
        status: string;
        day: string;
        format: string;
        waiting_product_code: string | null;
        waiting_photo_request: string | null;
        ai_create_status: string | null;
        ai_create_media_id: string | null;
        photo_id: string | null;
      }>(sql`
        select i.status, to_char(i.day, 'YYYY-MM-DD') as day, i.format, i.waiting_product_code, i.waiting_photo_request, i.ai_create_status,
               i.ai_create_media_id, i.photo_id
          from liame.content_plan_item i where i.id = ${itemId} and i.plan_id = ${planId} for update of i`)
    ).rows[0];
    if (!i) throw problema(404, 'nao-encontrado', 'Não encontramos', 'Item não encontrado neste plano.');
    if (!p.situacoes.includes(i.status)) throw problema(409, 'item-fora', 'O item saiu', 'Este item não está no calendário: volte o item antes de mudar a mídia.');
    if (!i.waiting_product_code || !i.waiting_photo_request) {
      throw problema(409, 'sem-produto-esperando', 'O item não espera um produto', 'Este item não ficou no lugar de um produto sem foto: troque a mídia pelo "Editar" do item.');
    }
    // A volta vale só na foto do feed e no Story, onde o Estrategista abre a vaga e o ajuste da IA roda (Política 7.20): o
    // "Editar" que mudou o formato deixa a vaga do produto no item, e a volta não a usa (V226; ERR-328). A tela esconde a
    // volta no mesmo caso (`foto-do-celular-do-item.tsx`). O botão da gaveta se chama "Editar" (ERR-330).
    if (!(FORMATOS_COM_AJUSTE as readonly string[]).includes(i.format)) {
      throw problema(409, 'volta-fora-do-formato', 'A volta ao produto não vale neste formato', 'A volta ao produto vale só na foto do feed e no Story. Neste formato, troque a mídia pelo "Editar" do item.');
    }
    const prazo = instanteLocal(diasAntes(i.day, 1), '14:00', plano.fuso);
    if (agora.getTime() > prazo.getTime()) {
      throw problema(409, 'prazo-da-foto', 'O prazo da foto passou', `A foto do celular valia até a véspera do item, às 14h (${ddmm(diasAntes(i.day, 1))}). O post sem produto sai como está.`);
    }
    if (i.ai_create_status !== null && (CRIACAO_DO_PLANO_EM_CURSO as readonly string[]).includes(i.ai_create_status) && i.ai_create_status !== 'na_fila') {
      throw problema(409, 'criacao-em-curso', 'A IA está criando a mídia', 'A IA está criando a mídia deste item agora. Espere ela chegar e volte ao produto.');
    }
    await this.conferirOVisto(auth, planId, body.content_hash);

    // O item vira o produto: tudo pelo código, sem IA; a peça nova o Social media escreve pela rotina das peças.
    const quando = sql`${agora.toISOString()}::timestamptz`;
    const codigo = i.waiting_product_code;
    // O nome do produto pelas vendas; sem venda lida, "O produto" (o código não vai à ideia que a pessoa lê).
    const nome = (await nomeDoProdutoNoBanco(tx, p.brand_id, codigo, agora)) ?? 'O produto';
    const ideia = `${nome}, na foto do celular: ${i.waiting_photo_request}`.slice(0, 600);
    // A criação do plano que ainda não entrou sai da fila; a que chegou e não foi usada sai de Fotos (como o "Deixar de lado").
    const largarCriacao = i.ai_create_status === 'na_fila' || i.ai_create_status === 'feita' || i.ai_create_status === 'usada';
    const midiaSemUso = i.ai_create_status === 'feita' && i.ai_create_media_id && i.ai_create_media_id !== i.photo_id ? i.ai_create_media_id : null;
    await tx.execute(sql`
      update liame.content_plan_item
         set pillar = 'produto', product_code = ${codigo}, date_ref = null, idea = ${ideia}, cta = null,
             why = 'A foto do celular chegou, e o item voltou ao produto.',
             waiting_product_code = null, waiting_photo_request = null,
             checks = coalesce((select jsonb_agg(c) from jsonb_array_elements(checks) c where c ->> 'rule' <> 'R9'), '[]'::jsonb),
             ${largarCriacao ? sql`ai_create_status = 'deixada', ai_create_next_at = null, ai_create_media_id = null,` : sql``}
             updated_at = ${quando}
       where id = ${itemId} and plan_id = ${planId}`);
    if (midiaSemUso) {
      // Só a que ninguém segura: a capa, o post ou a campanha que aponta para ela a mantém (`SEGURAM_A_MIDIA`; ERR-329).
      await tx.execute(sql`
        update liame.brand_photo set removed_at = ${quando}, updated_at = ${quando}
         where id = ${midiaSemUso} and ai_created_at is not null and removed_at is null and ${semQuemSegureAMidia(midiaSemUso)}`);
    }

    // A foto do celular entra pela edição de sempre; a peça se refaz mesmo se a pessoa já tinha posto a foto à mão.
    const r = await this.editar(auth, planId, itemId, { content_hash: body.content_hash, photo_id: body.photo_id }, agora, { vistoConferido: true, produto: true });

    // A IA ajusta a foto em volta do produto (a vez abre na hora, como no "Ajustes com IA" do item).
    await tx.execute(sql`
      update liame.content_plan_item
         set ai_level = 'ajustes', ai_media_status = 'na_fila', ai_media_reason = null, ai_media_explanation = null, ai_media_steps = null,
             ai_media_compliance = null, ai_media_request = null, ai_media_request_key = null, ai_media_candidate_id = null,
             ai_media_attempts = 0, ai_media_next_at = ${quando}, updated_at = ${quando}
       where id = ${itemId} and plan_id = ${planId} and format in ${[...FORMATOS_COM_AJUSTE]}`);
    auditDetail({
      after: { item_id: itemId, back_to_product: true, product_code: codigo, photo_id: body.photo_id, creation_left: largarCriacao, removed_media_id: midiaSemUso, piece: r.piece, unscheduled: r.unscheduled },
    });
    return { ...r, changed: true, detail: await this.planos.detalhe(auth, planId) };
  }

  /**
   * As conferências do item editado, campo a campo, com as mesmas funções do calendário e da troca: o período do plano e a
   * hora depois de agora (no fuso da loja), o formato com a função dele (Story e Reels), a mídia pronta em Fotos e da
   * mesma marca (já conferida na entrada), a R8 (`midiaServe`, com o formato novo), a R4 com a mídia e o dia novos (a regra
   * da foto escolhida pela pessoa, sem contar a peça do próprio item, ERR-277), as R1 a R3, R5 e R6 sobre o calendário
   * inteiro (`conferirItens`: o item e os outros que deixariam de passar), o texto (o Story sem texto, o tamanho, as
   * hashtags e a conferência do post, `conferirTextoDoPost`, a mesma das peças, por canal) e a capa do Reels.
   */
  private async reconferir(
    auth: AuthContext,
    brandId: string,
    plano: NonNullable<Awaited<ReturnType<typeof lerPlanoParaOAjuste>>>,
    i: ItemTravado,
    novo: { day: string; time: string; format: ItemTravado['format']; photoId: string | null; textoDaPessoa: string | null; capaFoto: string | null; capaQuadro: number | null },
    mudou: Record<'day' | 'time' | 'format' | 'photo' | 'texto' | 'capa', boolean>,
    body: EditContentPlanItemRequest,
    agora: Date,
    // A volta ao produto: o item mudou de pilar e de produto, e as regras do calendário passam de novo mesmo sem mídia nova.
    voltaAoProduto = false,
  ): Promise<FieldError[]> {
    const tx = currentTx();
    const erros: FieldError[] = [];
    const contexto = this.flags.context({ tenantId: auth.tenantId, userId: auth.userId, brandId });

    // O dia no período do plano e a hora depois de agora.
    if (novo.day < plano.de || novo.day > plano.ate) erros.push({ path: 'day', message: `O dia fica dentro do período do plano (de ${ddmm(plano.de)} a ${ddmm(plano.ate)}).` });
    else if (instanteLocal(novo.day, novo.time, plano.fuso).getTime() <= agora.getTime()) {
      erros.push({ path: mudou.day ? 'day' : 'time', message: 'A hora já passou: escolha um dia e uma hora depois de agora.' });
    }
    // O formato com a função dele.
    if (mudou.format && novo.format === 'story' && !(await this.flags.isEnabled(FLAG_DOS_STORIES, contexto))) erros.push({ path: 'format', message: 'Os Stories ainda não estão ligados para esta empresa.' });
    if (mudou.format && novo.format === 'reels' && !(await this.flags.isEnabled(FLAG_VIDEOS, contexto))) erros.push({ path: 'format', message: 'Os vídeos ainda não estão ligados para esta empresa.' });

    // A mídia: pronta em Fotos, da marca, conferida na entrada; a R8 e a R4.
    let tipo: string | null = null;
    let duracaoMs: number | null = null;
    if (novo.photoId) {
      const m = (
        await tx.execute<{ kind: string; duration_ms: number | null; status: string | null; priority: number | null; attempts: number | null; updated_at: Date | string | null }>(sql`
          select f.kind, f.duration_ms, a.status, a.priority, a.attempts, a.updated_at
            from liame.brand_photo f left join liame.brand_photo_analysis a on a.photo_id = f.id
           where f.id = ${novo.photoId} and f.brand_id = ${brandId} and f.status = 'pronta' and f.removed_at is null`)
      ).rows[0];
      if (!m) erros.push({ path: 'photo_id', message: (await voltaAoOriginal(tx, i.id, novo.photoId)) ? ORIGINAL_SAIU : 'A mídia não está em Fotos desta marca (ou ainda não terminou de chegar).' });
      else {
        tipo = m.kind;
        duracaoMs = m.duration_ms === null ? null : Number(m.duration_ms);
        if (mudou.photo && aindaConferindo({ status: m.status, priority: m.priority, attempts: m.attempts, updatedAt: m.updated_at }, agora)) {
          erros.push({ path: 'photo_id', message: 'A foto acabou de entrar e ainda está sendo conferida. Tente de novo em alguns segundos.' });
        }
        const montagem = await this.planos.montagemDoReels(auth, brandId);
        if ((mudou.photo || mudou.format) && !midiaServe(novo.format, m.kind, montagem)) {
          const frase = novo.format === 'reels' ? 'O Reels precisa de um vídeo de Fotos (R8).' : 'Este formato precisa de uma foto, não de um vídeo (R8).';
          erros.push({ path: mudou.photo ? 'photo_id' : 'format', message: frase });
        }
        if (mudou.photo || mudou.day) {
          const presa = await usoQuePrendeAFoto(tx, { tenantId: plano.tenantId, brandId, planId: plano.id, itemId: i.id, dia: novo.day, fuso: plano.fuso, semOPost: i.post_id }, novo.photoId);
          if (presa) erros.push({ path: 'photo_id', message: `R4: a mesma foto, ou uma quase igual, ${presa.onde === 'item' ? 'está no calendário' : 'sai'} em ${ddmm(presa.dia)}: ela não volta em menos de 21 dias.` });
        }
      }
    }

    // As R1 a R3, R5 e R6 sobre o calendário inteiro, com o item editado (o mix acompanha o formato novo).
    if (mudou.day || mudou.time || mudou.format || mudou.photo || voltaAoProduto) {
      const lido = await lerItensDoAjuste(plano, { refazerPecas: true, situacoes: NO_CALENDARIO[plano.status] ?? ['aprovado'] });
      const editado = (x: ItemDoAjuste): ItemDoAjuste =>
        x.id !== i.id ? x : { ...x, day: novo.day, time: novo.time, format: novo.format, photoId: novo.photoId, photoKind: tipo, photoToProduce: mudou.photo && novo.photoId ? null : x.photoToProduce };
      const ordem = (a: ItemDoAjuste, b: ItemDoAjuste) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time) || a.id.localeCompare(b.id);
      const antes = [...lido.itens].sort(ordem);
      const depois = lido.itens.map(editado).sort(ordem);
      const mixNovo = mudou.format ? mixComOFormato(plano.mix, i.format as keyof Mix, novo.format as keyof Mix) : plano.mix;
      const rAntes = new Map(conferirItens(antes.map(paraProposto), { ...lido.ctx, mix: plano.mix }).map((c, k) => [antes[k]!.id, c.ok]));
      const rDepois = conferirItens(depois.map(paraProposto), { ...lido.ctx, mix: mixNovo });
      const k = depois.findIndex((x) => x.id === i.id);
      const quebraram = depois.filter((x, n) => x.id !== i.id && rAntes.get(x.id) === true && !rDepois[n]!.ok).length;
      erros.push(...recusasDasRegras(k >= 0 ? rDepois[k]!.checks : [], quebraram));
    }

    // O texto da pessoa: o Story não leva; o tamanho, as hashtags e a conferência do post, por canal.
    if (novo.textoDaPessoa !== null) {
      if (novo.format === 'story') erros.push({ path: mudou.format ? 'format' : 'text', message: STORY_SEM_O_TEXTO_DA_PESSOA });
      else {
        if (mudou.texto) erros.push(...limitesDoTexto(novo.textoDaPessoa));
        const { base, canais } = await this.baseDoTexto(auth, brandId, plano, i, novo.day, agora);
        // Cada número barrado uma vez, dizendo qual e de onde o preço vem (PC14, parte 2); as outras partes, pelo nome.
        const texto = novo.textoDaPessoa;
        erros.push(...recusasDoTexto(texto, canais.map((canal) => conferirTextoDoPost(texto, canal, base).itens), PARTE_DA_CONFERENCIA));
      }
    }

    // A capa do Reels: uma só; a foto pronta da marca (até 8 MB); o quadro dentro do vídeo do item.
    if (body.cover_photo_id && body.cover_offset_ms !== undefined && body.cover_offset_ms !== null) {
      erros.push({ path: 'cover_offset_ms', message: 'Escolha uma capa só: um quadro do vídeo ou uma das Fotos.' });
    } else if (mudou.capa && novo.format === 'reels') {
      if (novo.capaFoto) {
        const c = (
          // Uma foto de Fotos, como a tela oferece: a mídia criada pela IA não entra como capa pela API (ERR-329).
          await tx.execute<{ kind: string; bytes: string | number | null }>(sql`
            select kind, bytes from liame.brand_photo
             where id = ${novo.capaFoto} and brand_id = ${brandId} and status = 'pronta' and removed_at is null and ai_created_at is null`)
        ).rows[0];
        if (!c || c.kind === 'video') erros.push({ path: 'cover_photo_id', message: 'A capa é uma foto de Fotos desta marca.' });
        else if (Number(c.bytes ?? 0) > CAPA_DO_REELS_BYTES) erros.push({ path: 'cover_photo_id', message: 'A capa do Reels vai até 8 MB. Escolha outra foto.' });
      }
      if (novo.capaQuadro !== null) {
        if (tipo !== 'video') erros.push({ path: 'cover_offset_ms', message: 'O quadro da capa vale para o Reels com um vídeo de Fotos.' });
        else if (duracaoMs !== null && novo.capaQuadro > duracaoMs) erros.push({ path: 'cover_offset_ms', message: 'O quadro da capa passa do fim do vídeo. Escolha outro.' });
      }
    }
    return erros;
  }

  /**
   * A base da conferência do texto, como a peça a monta (`baseDoPedidoDePost`): o item como vai ao Social media, o dia, os
   * fatos, o que a marca não diz e os concorrentes (do dossiê), se há o link do post e os canais do plano.
   */
  private async baseDoTexto(
    auth: AuthContext,
    brandId: string,
    plano: { id: string; fuso: string },
    i: ItemTravado,
    dia: string,
    agora: Date,
  ): Promise<{ base: BaseDoPost; canais: CanalDaMeta[] }> {
    const tx = currentTx();
    const marca = await marcaDoCriativo(brandId, plano.fuso, agora);
    const produto = i.product_code ? await nomeDoProdutoNoBanco(tx, brandId, i.product_code, agora) : null;
    const destino = await destinoDoPost(tx, auth.tenantId!, brandId);
    const doPlano = (await tx.execute<{ channels: string[] }>(sql`select channels from liame.content_plan where id = ${plano.id}`)).rows[0]?.channels ?? [];
    const canais: CanalDaMeta[] = ['instagram', ...(doPlano.includes('pagina') ? (['facebook'] as const) : [])];
    return {
      canais,
      base: {
        item: itemParaOSocial({ ideia: i.idea, chamada: i.cta, pilar: i.pillar, produto, data: nomeDaData(i.date_ref) }),
        dia: diaParaOModelo(dia),
        fatos: marca?.fatos ?? '',
        proibidas: marca?.proibidas ?? [],
        concorrentes: marca?.concorrentes ?? [],
        canais,
        link: destino.ok,
        fotos: [],
      },
    };
  }
}

/** A capa depois da edição: a nova, quando veio (nula volta à do próprio vídeo); o quadro cai com a mídia trocada. */
function capaDepois(i: ItemTravado, body: EditContentPlanItemRequest): { capaFoto: string | null; capaQuadro: number | null } {
  let capaFoto = i.cover_photo_id;
  let capaQuadro = i.cover_offset_ms === null ? null : Number(i.cover_offset_ms);
  if (body.photo_id !== undefined && body.photo_id !== i.photo_id) capaQuadro = null;
  if (body.cover_photo_id !== undefined) {
    capaFoto = body.cover_photo_id;
    if (body.cover_photo_id !== null && body.cover_offset_ms === undefined) capaQuadro = null;
  }
  if (body.cover_offset_ms !== undefined) {
    capaQuadro = body.cover_offset_ms;
    if (body.cover_offset_ms !== null && body.cover_photo_id === undefined) capaFoto = null;
  }
  return { capaFoto, capaQuadro };
}

/** O item do calendário como as regras o conferem (as hashtags do texto ficam com a conferência do texto). */
const paraProposto = (i: ItemDoAjuste): ItemProposto => ({
  day: i.day,
  time: i.time,
  format: i.format,
  pillar: i.pillar as ItemProposto['pillar'],
  photoId: i.photoId,
  photoToProduce: i.photoToProduce !== null,
  productCode: i.productCode,
  dateRef: i.dateRef,
  hashtags: 0,
});

/** "04/12" de "2026-12-04". */
const ddmm = (dia: string): string => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
