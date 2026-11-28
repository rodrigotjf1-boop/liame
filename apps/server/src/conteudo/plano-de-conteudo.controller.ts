import { ContentPlan, ContentPlanDetailResponse, ContentPlansQuery, ContentPlansResponse, CreateContentPlanRequest, ProblemDetails } from '@liame/contracts';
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

// O plano de conteúdo (PC5, parte 1; P47): pedir, ver e cancelar. Pede quem cria post (`campanhas.operar`, D-PC-19). O
// calendário do Estrategista e a aprovação entram nas partes 2 e 3.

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
}
