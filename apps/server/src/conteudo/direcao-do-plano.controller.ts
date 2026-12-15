import {
  ContentDirectionModel,
  ContentDirectionModelsQuery,
  ContentDirectionModelsResponse,
  ContentPlanDirectionReading,
  ContentPlanDirectionReadingRequest,
  DeletedContentDirectionModel,
  ProblemDetails,
  RenameContentDirectionModelRequest,
} from '@liame/contracts';
import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { Auditar, SemAuditoria } from '../audit/auditar.js';
import { Auth, Permissao } from '../auth/access.js';
import type { AuthContext } from '../context/request-context.js';
import { SemTransacao } from '../context/sem-transacao.js';
import { DirecaoDoPlanoService } from './direcao-do-plano.service.js';

// A direção do plano de conteúdo (PC18; `plano-conteudo.md` §19.6; protótipo P51 v3): a leitura do texto ("Ver o que o
// Liame entendeu") e os modelos de direção da marca. Tudo sob a função `formas_e_direcao`. Lê e muda quem pede o plano
// (`campanhas.operar`); a lista dos modelos, quem vê os planos (`campanhas.ver`).

@ApiTags('conteudo')
@ApiCookieAuth('liame_sessao')
@Controller()
export class DirecaoDoPlanoController {
  constructor(private readonly direcao: DirecaoDoPlanoService) {}

  @Post('content/plans/direction-reading')
  @HttpCode(200)
  @Permissao('campanhas.operar')
  @SemTransacao('espera o Pesquisador (um modelo de IA) por segundos: a conferência do pedido e a gravação da leitura abrem transações curtas')
  @SemAuditoria('ler a direção não muda o plano nem a marca: a leitura guarda só o sha256 do texto e a lista conferida, e a chamada à IA fica em ai_usage; o que muda dado é o pedido do plano, auditado em plano_conteudo.pedir')
  @ApiOperation({
    summary: 'Ler a direção do plano de conteúdo',
    description:
      '"Ver o que o Liame entendeu" (PC18; §19.6; D-PC-91 e D-PC-92): o Pesquisador em quarentena (sem ferramenta nenhuma) lê o texto da direção — a história, o enredo, o modelo de postagens, o tom, ou as dicas coladas de outra ferramenta — como dado, nunca como ordem, e devolve até 20 direções curtas; o código confere cada uma pelas regras fixas (o que a API do Instagram não publica, a L1 e a L2, o tamanho do plano e o pedido de ação) e escreve o porquê do "Não dá". `items`: `segue` (com quem segue: `estrategista`, `criativo` ou `social_media`) ou `nao_da` (com `reason` e `note`). A direção com link, @, dado pessoal, número que o texto não tem, a repetida e a longa saem, só contadas (`discarded`). A leitura vale 7 dias para pedir o plano (`direction_reading_id`) e guarda só o sha256 do texto; o custo entra no primeiro plano que a usa. Sem a leitura, `status` diz o motivo (`sem_rota`, `ia_desligada`, `ia_pausada`, `teto`, `limite`, `instrucao`: o texto tenta dar ordens à IA, `pesquisador_desligado` ou `falhou`) e `id` vem nulo. O período e o mix são os do pedido (as mesmas regras). Com a função `plano_conteudo` ou `formas_e_direcao` desligada, 409 `funcao-desligada`.',
  })
  @ApiOkResponse({ standardSchema: ContentPlanDirectionReading })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  @ApiUnprocessableEntityResponse({ standardSchema: ProblemDetails })
  ler(@Auth() auth: AuthContext, @Body({ schema: ContentPlanDirectionReadingRequest }) body: ContentPlanDirectionReadingRequest): Promise<ContentPlanDirectionReading> {
    return this.direcao.ler(auth, body);
  }

  @Get('content/direction-models')
  @Permissao('campanhas.ver')
  @ApiOperation({
    summary: 'Os modelos de direção da marca',
    description:
      'Os modelos de direção da marca (PC18; D-PC-93), do mais novo ao mais antigo, até 10: o nome e o texto. A leitura roda de novo a cada plano. Com a função `formas_e_direcao` desligada, `availability.status` é `desligado_pela_liame` e a lista vem vazia.',
  })
  @ApiOkResponse({ standardSchema: ContentDirectionModelsResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  modelos(@Auth() auth: AuthContext, @Query({ schema: ContentDirectionModelsQuery }) query: ContentDirectionModelsQuery): Promise<ContentDirectionModelsResponse> {
    return this.direcao.modelos(auth, query.brand_id);
  }

  @Patch('content/direction-models/:id')
  @Permissao('campanhas.operar')
  @Auditar('plano_conteudo.modelo_renomear', { recurso: 'content_direction_model' })
  @ApiOperation({
    summary: 'Mudar o nome de um modelo de direção',
    description: 'Muda o nome do modelo (até 60 letras); com o nome de outro modelo da marca, 409 `modelo-repetido`. Com a função `formas_e_direcao` desligada, 409 `funcao-desligada`.',
  })
  @ApiOkResponse({ standardSchema: ContentDirectionModel })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  @ApiUnprocessableEntityResponse({ standardSchema: ProblemDetails })
  renomear(
    @Auth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body({ schema: RenameContentDirectionModelRequest }) body: RenameContentDirectionModelRequest,
  ): Promise<ContentDirectionModel> {
    return this.direcao.renomear(auth, id, body.name);
  }

  @Delete('content/direction-models/:id')
  @HttpCode(200)
  @Permissao('campanhas.operar')
  @Auditar('plano_conteudo.modelo_apagar', { recurso: 'content_direction_model' })
  @ApiOperation({
    summary: 'Apagar um modelo de direção',
    description: 'Apaga o modelo; ele volta com "Desfazer" (`POST /v1/content/direction-models/:id/restore`) até `restorable_until` (1 dia), e o expurgo diário tira depois. Com a função `formas_e_direcao` desligada, 409 `funcao-desligada`.',
  })
  @ApiOkResponse({ standardSchema: DeletedContentDirectionModel })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  apagar(@Auth() auth: AuthContext, @Param('id', new ParseUUIDPipe()) id: string): Promise<DeletedContentDirectionModel> {
    return this.direcao.apagar(auth, id);
  }

  @Post('content/direction-models/:id/restore')
  @HttpCode(200)
  @Permissao('campanhas.operar')
  @Auditar('plano_conteudo.modelo_desfazer', { recurso: 'content_direction_model' })
  @ApiOperation({
    summary: 'Desfazer o apagar de um modelo de direção',
    description:
      'Traz de volta o modelo apagado há menos de 1 dia (passado o dia, 409 `desfazer-vencido`), se ainda cabe na marca (até 10, 409 `modelos-no-limite`) e o nome está livre (409 `modelo-repetido`). Com a função `formas_e_direcao` desligada, 409 `funcao-desligada`.',
  })
  @ApiOkResponse({ standardSchema: ContentDirectionModel })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  restaurar(@Auth() auth: AuthContext, @Param('id', new ParseUUIDPipe()) id: string): Promise<ContentDirectionModel> {
    return this.direcao.restaurar(auth, id);
  }
}
