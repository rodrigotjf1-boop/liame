import {
  AiCredentialsResponse,
  AiKeyProvider,
  ProblemDetails,
  RemoveAiCredentialRequest,
  SaveAiCredentialRequest,
  UpdateAiCredentialRequest,
} from '@liame/contracts';
import { Body, Controller, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { Auditar } from '../audit/auditar.js';
import { Auth, Permissao } from '../auth/access.js';
import type { AuthContext } from '../context/request-context.js';
import { SemTransacao } from '../context/sem-transacao.js';
import { ChaveDeIaService } from './chave.service.js';

// A chave de IA da empresa (A7, W15a; protótipo P52): o cartão em Contas conectadas. A chave nunca volta numa resposta:
// só os 4 últimos caracteres, e só ao Dono.

const FALA_COM_O_PROVEDOR =
  'confere a chave no provedor de IA (até 10 segundos por chamada): o banco em transações curtas, antes e depois, e a chamada sem transação aberta';

@ApiTags('ia-chave')
@ApiCookieAuth('liame_sessao')
@Controller('ai/credentials')
export class ChaveDeIaController {
  constructor(private readonly servico: ChaveDeIaService) {}

  @Get()
  @Permissao('contas.ver')
  @ApiOperation({
    summary: 'A chave de IA da empresa',
    description: 'A situação da chave em cada provedor do catálogo, o teto próprio e o gasto do mês. Os 4 últimos caracteres só para o Dono. Função `chave_ia` desligada: `enabled: false` e a lista vazia.',
  })
  @ApiOkResponse({ standardSchema: AiCredentialsResponse })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  listar(@Auth() auth: AuthContext): Promise<AiCredentialsResponse> {
    return this.servico.listar(auth);
  }

  @Post()
  @HttpCode(200)
  @Permissao('ia_chave.gerenciar')
  @SemTransacao(FALA_COM_O_PROVEDOR)
  @Auditar('ia_chave.informar', { manual: true, recurso: 'ai_credential' })
  @ApiOperation({
    summary: 'Informar ou trocar a chave de IA',
    description:
      'Só o Dono, com o código do app ou a chave de acesso, conferidos antes de qualquer chamada ao provedor. A chave é conferida no provedor, sem gerar conteúdo; só depois entra no cofre, e a antiga do mesmo provedor sai. Recusada: 422, e nada é guardado.',
  })
  @ApiOkResponse({ standardSchema: AiCredentialsResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  @ApiUnprocessableEntityResponse({ standardSchema: ProblemDetails })
  @ApiServiceUnavailableResponse({ standardSchema: ProblemDetails })
  salvar(@Auth() auth: AuthContext, @Body({ schema: SaveAiCredentialRequest }) body: SaveAiCredentialRequest): Promise<AiCredentialsResponse> {
    return this.servico.salvar(auth, body);
  }

  @Post(':provider/verify')
  @HttpCode(200)
  @Permissao('ia_chave.gerenciar')
  @SemTransacao(FALA_COM_O_PROVEDOR)
  @Auditar('ia_chave.conferir', { manual: true, recurso: 'ai_credential' })
  @ApiOperation({
    summary: 'Conferir a chave de novo',
    description: 'A mesma conferência barata, com a chave do cofre. Passou: a chave volta a valer. Recusada ou sem crédito: a chave cai, com o e-mail ao Dono. Provedor fora do ar: 503, e nada muda.',
  })
  @ApiOkResponse({ standardSchema: AiCredentialsResponse })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  @ApiServiceUnavailableResponse({ standardSchema: ProblemDetails })
  conferir(@Auth() auth: AuthContext, @Param('provider', { schema: AiKeyProvider }) provider: AiKeyProvider): Promise<AiCredentialsResponse> {
    return this.servico.conferir(auth, provider);
  }

  @Post(':provider/remove')
  @HttpCode(200)
  @Permissao('ia_chave.gerenciar')
  @Auditar('ia_chave.apagar', { manual: true, recurso: 'ai_credential' })
  @ApiOperation({
    summary: 'Apagar a chave de IA',
    description: 'Só o Dono, com o código do app ou a chave de acesso. O segredo sai do cofre na hora; o texto volta à chave do Liame, dentro da franquia. A chave continua viva no provedor: apague lá também.',
  })
  @ApiOkResponse({ standardSchema: AiCredentialsResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  apagar(
    @Auth() auth: AuthContext,
    @Param('provider', { schema: AiKeyProvider }) provider: AiKeyProvider,
    @Body({ schema: RemoveAiCredentialRequest }) body: RemoveAiCredentialRequest,
  ): Promise<AiCredentialsResponse> {
    return this.servico.apagar(auth, provider, body);
  }

  @Patch(':provider')
  @Permissao('ia_chave.gerenciar')
  @Auditar('ia_chave.ajustar', { manual: true, recurso: 'ai_credential' })
  @ApiOperation({
    summary: 'Mudar o teto próprio ou a reserva',
    description: 'O teto do mês, em microdólares, e "Usar a do Liame se a minha cair" (só o texto). O que não vem fica como está.',
  })
  @ApiOkResponse({ standardSchema: AiCredentialsResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiUnprocessableEntityResponse({ standardSchema: ProblemDetails })
  atualizar(
    @Auth() auth: AuthContext,
    @Param('provider', { schema: AiKeyProvider }) provider: AiKeyProvider,
    @Body({ schema: UpdateAiCredentialRequest }) body: UpdateAiCredentialRequest,
  ): Promise<AiCredentialsResponse> {
    return this.servico.atualizar(auth, provider, body);
  }
}
