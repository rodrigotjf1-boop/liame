import {
  ApproveContentPlanRequest,
  ContentPlan,
  ContentPlanDetailResponse,
  ContentPlanPiecesQuery,
  ContentPlanPiecesResponse,
  ContentPlansQuery,
  ContentPlansResponse,
  CreateContentPlanRequest,
  MarkContentPlanItemPhotoRequest,
  ProblemDetails,
  SwapContentPlanItemRequest,
} from '@liame/contracts';
import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { Auditar } from '../audit/auditar.js';
import { Auth, Permissao } from '../auth/access.js';
import type { AuthContext } from '../context/request-context.js';
import { PlanoDeConteudoService } from './plano-de-conteudo.service.js';

// O plano de conteúdo (PC5, partes 1 e 3; P47): pedir, ver, cancelar, aprovar e recusar o calendário, e tirar e voltar item.
// Pede e mexe nos itens quem cria post (`campanhas.operar`); aprova quem aprova post (`acoes.aprovar`, D-PC-19). O
// calendário vem do Estrategista (parte 2); trocar um item pede 3 alternativas a ele (parte 3b, D-PC-23). As peças da
// semana (PC6, parte 1): ver o lote de cada semana e marcar a foto que chegou para a "Foto a produzir"; o lote se aprova
// pelo `approve-batch` de Aprovações, e tirar uma peça é recusar o pedido dela.

@ApiTags('conteudo')
@ApiCookieAuth('liame_sessao')
@Controller()
export class PlanoDeConteudoController {
  constructor(private readonly planos: PlanoDeConteudoService) {}

  @Post('content/plans')
  @HttpCode(201)
  @Permissao('campanhas.operar')
  @Auditar('plano_conteudo.pedir', { recurso: 'content_plan' })
  @ApiOperation({
    summary: 'Pedir um plano de conteúdo',
    description:
      'Pede um plano de 1 a 31 dias (D-PC-4), de hoje em diante no fuso da loja, com o objetivo, o destaque opcional, os canais (o Instagram sempre; Página, Threads e Perfil no Google como cópia), quantos de cada formato, o teto por dia e a meta. Nasce `montando`: o Estrategista monta o calendário e a pessoa aprova (as partes seguintes). Um plano montando ou proposto por marca (D-PC-20): com outro em andamento, ou com o aprovado ainda no intervalo, volta 409 `plano-em-andamento`. Nada publica nem gasta. Com a função `plano_conteudo` desligada, 409 `funcao-desligada`.',
  })
  @ApiCreatedResponse({ standardSchema: ContentPlan })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  @ApiUnprocessableEntityResponse({ standardSchema: ProblemDetails })
  pedir(@Auth() auth: AuthContext, @Body({ schema: CreateContentPlanRequest }) body: CreateContentPlanRequest): Promise<ContentPlan> {
    return this.planos.pedir(auth, body);
  }

  @Get('content/plans')
  @Permissao('campanhas.ver')
  @ApiOperation({
    summary: 'Os planos de conteúdo da marca',
    description: 'Os últimos 10 planos da marca, do mais novo ao mais antigo, com a situação de cada um. Com a função `plano_conteudo` desligada, `availability.status` é `desligado_pela_liame` e a lista vem vazia.',
  })
  @ApiOkResponse({ standardSchema: ContentPlansResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  listar(@Auth() auth: AuthContext, @Query({ schema: ContentPlansQuery }) query: ContentPlansQuery): Promise<ContentPlansResponse> {
    return this.planos.listar(auth, query.brand_id);
  }

  @Get('content/plans/:id')
  @Permissao('campanhas.ver')
  @ApiOperation({ summary: 'Um plano de conteúdo com o calendário', description: 'O plano e os itens do calendário, na ordem do dia e da hora, cada um com as conferências do código (R1 a R7).' })
  @ApiOkResponse({ standardSchema: ContentPlanDetailResponse })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  detalhe(@Auth() auth: AuthContext, @Param('id', new ParseUUIDPipe()) id: string): Promise<ContentPlanDetailResponse> {
    return this.planos.detalhe(auth, id);
  }

  @Post('content/plans/:id/cancel')
  @HttpCode(200)
  @Permissao('campanhas.operar')
  @Auditar('plano_conteudo.cancelar', { recurso: 'content_plan' })
  @ApiOperation({ summary: 'Cancelar um plano de conteúdo', description: 'Cancela o plano que ainda está montando ou esperando a aprovação; o aprovado se encerra pelo lote da semana. Volta 409 `plano-nao-cancelavel` para as outras situações.' })
  @ApiOkResponse({ standardSchema: ContentPlan })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  cancelar(@Auth() auth: AuthContext, @Param('id', new ParseUUIDPipe()) id: string): Promise<ContentPlan> {
    return this.planos.cancelar(auth, id);
  }

  @Post('content/plans/:id/approve')
  @HttpCode(200)
  @Permissao('acoes.aprovar')
  @Auditar('plano_conteudo.aprovar', { recurso: 'content_plan' })
  @ApiOperation({
    summary: 'Aprovar o calendário do plano de conteúdo',
    description:
      'Aprova o calendário com um clique (D-PC-22): não publica nada nem gasta verba. A tela manda o `content_hash` do detalhe que a pessoa viu; se o calendário mudou depois (um item tirado ou de volta), volta 409 `plano-mudou`. Os itens que valem passam a `aprovado`; as peças de cada semana ainda vão a Aprovações num lote com o código do app (D-PC-25). Só o calendário `proposto`; sem item que valha, 409 `plano-vazio`.',
  })
  @ApiOkResponse({ standardSchema: ContentPlanDetailResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  aprovar(@Auth() auth: AuthContext, @Param('id', new ParseUUIDPipe()) id: string, @Body({ schema: ApproveContentPlanRequest }) body: ApproveContentPlanRequest): Promise<ContentPlanDetailResponse> {
    return this.planos.aprovar(auth, id, body);
  }

  @Post('content/plans/:id/reject')
  @HttpCode(200)
  @Permissao('acoes.aprovar')
  @Auditar('plano_conteudo.recusar', { recurso: 'content_plan' })
  @ApiOperation({ summary: 'Recusar o calendário do plano de conteúdo', description: 'A pessoa não quer este calendário: o plano passa a `recusado` e outro pode ser pedido. Só o calendário `proposto`; nas outras situações, 409 `plano-nao-recusavel`.' })
  @ApiOkResponse({ standardSchema: ContentPlan })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  recusar(@Auth() auth: AuthContext, @Param('id', new ParseUUIDPipe()) id: string): Promise<ContentPlan> {
    return this.planos.recusar(auth, id);
  }

  @Post('content/plans/:id/items/:itemId/remove')
  @HttpCode(200)
  @Permissao('campanhas.operar')
  @Auditar('plano_conteudo.tirar_item', { recurso: 'content_plan' })
  @ApiOperation({ summary: 'Tirar um item do calendário', description: 'Tira o item do calendário que espera a aprovação (D-PC-23: sem limite, e se desfaz até aprovar). Devolve o plano com o calendário e o `content_hash` novo.' })
  @ApiOkResponse({ standardSchema: ContentPlanDetailResponse })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  tirar(@Auth() auth: AuthContext, @Param('id', new ParseUUIDPipe()) id: string, @Param('itemId', new ParseUUIDPipe()) itemId: string): Promise<ContentPlanDetailResponse> {
    return this.planos.mudarItem(auth, id, itemId, 'tirar');
  }

  @Post('content/plans/:id/items/:itemId/restore')
  @HttpCode(200)
  @Permissao('campanhas.operar')
  @Auditar('plano_conteudo.voltar_item', { recurso: 'content_plan' })
  @ApiOperation({ summary: 'Voltar um item ao calendário', description: 'Desfaz o "tirar" de um item, enquanto o calendário espera a aprovação. Devolve o plano com o calendário e o `content_hash` novo.' })
  @ApiOkResponse({ standardSchema: ContentPlanDetailResponse })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  voltar(@Auth() auth: AuthContext, @Param('id', new ParseUUIDPipe()) id: string, @Param('itemId', new ParseUUIDPipe()) itemId: string): Promise<ContentPlanDetailResponse> {
    return this.planos.mudarItem(auth, id, itemId, 'voltar');
  }

  @Post('content/plans/:id/items/:itemId/alternatives')
  @HttpCode(200)
  @Permissao('campanhas.operar')
  @Auditar('plano_conteudo.pedir_alternativas', { recurso: 'content_plan' })
  @ApiOperation({
    summary: 'Pedir alternativas para trocar um item',
    description:
      'Pede ao Estrategista 3 alternativas para o item do calendário que espera a aprovação (D-PC-23), no mesmo dia, hora e formato, conferidas pelo código como o calendário. Até 20 por plano (409 `trocas-esgotadas`); a troca que falha devolve a sua. O item fica com `alternatives_status` `pedido` até a fila do worker responder (`pronto` ou `falhou`, com o motivo). Com outro pedido em andamento no item, 409 `alternativas-em-andamento`.',
  })
  @ApiOkResponse({ standardSchema: ContentPlanDetailResponse })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  pedirAlternativas(@Auth() auth: AuthContext, @Param('id', new ParseUUIDPipe()) id: string, @Param('itemId', new ParseUUIDPipe()) itemId: string): Promise<ContentPlanDetailResponse> {
    return this.planos.pedirAlternativas(auth, id, itemId);
  }

  @Post('content/plans/:id/items/:itemId/swap')
  @HttpCode(200)
  @Permissao('campanhas.operar')
  @Auditar('plano_conteudo.trocar_item', { recurso: 'content_plan' })
  @ApiOperation({
    summary: 'Trocar o item pela alternativa escolhida',
    description: 'Troca o item pela alternativa escolhida (a posição dela em `alternatives`): o dia, a hora e o formato ficam, o resto vem da alternativa, e o item passa a `trocado`. O `content_hash` do calendário muda. Sem a alternativa pronta, 409 `alternativa-indisponivel`.',
  })
  @ApiOkResponse({ standardSchema: ContentPlanDetailResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  trocar(
    @Auth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('itemId', new ParseUUIDPipe()) itemId: string,
    @Body({ schema: SwapContentPlanItemRequest }) body: SwapContentPlanItemRequest,
  ): Promise<ContentPlanDetailResponse> {
    return this.planos.trocar(auth, id, itemId, body);
  }

  @Get('content/plans/:id/pieces')
  @Permissao('campanhas.ver')
  @ApiOperation({
    summary: 'As peças da semana do plano de conteúdo',
    description:
      'O lote de cada semana do plano (de segunda a domingo, no fuso da loja; D-PC-25), ou só o da semana pedida em `week` (a segunda-feira dela; fora do plano, 404 `semana-fora-do-plano`): a situação da vez da semana (`a_abrir`, `preparando`, `pronta` ou `descartada`), quando o lote abre (5 dias antes da semana; a que começa em menos de 5 dias quando o calendário é aprovado, na aprovação: o lote em até 24 horas) e quando chegou, e cada item aprovado com a peça: a situação, o porquê, o que mudou (`outra_foto`, `virou_foto`), o prazo da "Foto a produzir" (D-PC-24), o post na Agenda e o pedido em Aprovações com o `plan_hash`, que vai no `POST /v1/actions/approve-batch` (tudo ou nada, com a chave de acesso ou o código do app). Tirar uma peça é recusar o pedido dela (`POST /v1/actions/{id}/reject`).',
  })
  @ApiOkResponse({ standardSchema: ContentPlanPiecesResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  pecas(@Auth() auth: AuthContext, @Param('id', new ParseUUIDPipe()) id: string, @Query({ schema: ContentPlanPiecesQuery }) query: ContentPlanPiecesQuery): Promise<ContentPlanPiecesResponse> {
    return this.planos.pecas(auth, id, query.week);
  }

  @Post('content/plans/:id/items/:itemId/photo')
  @HttpCode(200)
  @Permissao('campanhas.operar')
  @Auditar('plano_conteudo.foto_chegou', { recurso: 'content_plan' })
  @ApiOperation({
    summary: 'Marcar a foto que chegou para um item',
    description:
      'A foto (ou, no Reels, o vídeo) de Fotos que chegou para a "Foto a produzir" de um item do calendário aprovado (D-PC-24). Só no item cuja mídia falta (409 `item-com-foto` quando ele já tem a de Fotos) e cuja peça ainda não acabou (409 `peca-ja-feita`); com o calendário fora de `aprovado`, 409 `plano-nao-aprovado`. A mídia é uma pronta das Fotos da marca (422 `foto-fora-da-marca`) que serve ao formato (422 `foto-nao-serve`: o Reels pede um vídeo; a foto e o carrossel, uma foto). A peça que esperava a foto volta para a fila na hora e entra no lote depois, sozinha (D-PC-25). O calendário aprovado não muda. Devolve as peças da semana do item. Com a função `plano_conteudo` desligada, 409 `funcao-desligada`.',
  })
  @ApiOkResponse({ standardSchema: ContentPlanPiecesResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  @ApiUnprocessableEntityResponse({ standardSchema: ProblemDetails })
  marcarFoto(
    @Auth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('itemId', new ParseUUIDPipe()) itemId: string,
    @Body({ schema: MarkContentPlanItemPhotoRequest }) body: MarkContentPlanItemPhotoRequest,
  ): Promise<ContentPlanPiecesResponse> {
    return this.planos.marcarFoto(auth, id, itemId, body);
  }
}
