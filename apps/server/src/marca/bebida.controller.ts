import {
  BrandAlcoholAdsQuery,
  BrandAlcoholAdsResponse,
  DisableBrandAlcoholAdsRequest,
  EnableBrandAlcoholAdsRequest,
  ProblemDetails,
  UpdateBrandAlcoholWarningRequest,
} from '@liame/contracts';
import { Body, Controller, Get, HttpCode, Post, Put, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { Auditar } from '../audit/auditar.js';
import { Auth, Permissao } from '../auth/access.js';
import type { AuthContext } from '../context/request-context.js';
import { BebidaDaMarcaService } from './bebida-da-marca.service.js';

// "Anúncios com bebida alcoólica" em Minha marca (A4, X10; `plano-a4.md` §3.1, item 8, D-A4-50 e D-A4-51; protótipo P53,
// aprovado pelo dono em 07/12/2026). Ver: quem vê Minha marca (`dossie.ver`). Ligar: só o Dono, com a declaração e a
// chave de acesso ou o código do app. Desligar e trocar a frase: o Dono e o Administrador, sem código. Quem vem de uma
// agência só vê. A função `anuncio_bebida` da distribuição vem antes de tudo: desligada, nada se liga.

@ApiTags('marca')
@ApiCookieAuth('liame_sessao')
@Controller('brand-alcohol-ads')
export class BebidaDaMarcaController {
  constructor(private readonly bebida: BebidaDaMarcaService) {}

  @Get()
  @Permissao('dossie.ver')
  @ApiOperation({
    summary: 'O anúncio de bebida alcoólica da marca',
    description:
      'Se a DMS liberou o anúncio de bebida para a empresa (`available`), se o ajuste está ligado, a frase da cláusula de advertência (as 6 frases do CONAR e quanto texto do Criativo cabe com cada uma nos 125 caracteres do Feed), o texto da declaração de hoje com o nome da marca, quem ligou e quem desligou, o nome do Dono, o que a pessoa pode fazer e quantas campanhas de bebida estão no ar. Marca de outra empresa ou arquivada, 404.',
  })
  @ApiOkResponse({ standardSchema: BrandAlcoholAdsResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  ler(@Auth() auth: AuthContext, @Query({ schema: BrandAlcoholAdsQuery }) query: BrandAlcoholAdsQuery): Promise<BrandAlcoholAdsResponse> {
    return this.bebida.ler(auth, query.brand_id);
  }

  @Post('enable')
  @HttpCode(200)
  @Permissao('dossie.editar')
  @Auditar('marca.bebida_ligar', { recurso: 'brand' })
  @ApiOperation({
    summary: 'Ligar o anúncio de bebida alcoólica',
    description:
      'Só o Dono da empresa, nunca quem vem de uma agência (403 `so-o-dono`), com a função da DMS ligada (409 `bebida-indisponivel`). Leva a versão do texto da declaração que o Dono leu (outra, 409 `declaracao-mudou`), as três afirmações marcadas (sem elas, 422 `declaracao-sem-aceite`), a frase da cláusula (opcional) e a chave de acesso ou o código do app (sem eles, 400 `confirme-que-e-voce`). Vale para todas as lojas da marca. A auditoria guarda quem, quando, a versão declarada, a frase e como confirmou.',
  })
  @ApiOkResponse({ standardSchema: BrandAlcoholAdsResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  @ApiUnprocessableEntityResponse({ standardSchema: ProblemDetails })
  @ApiTooManyRequestsResponse({ standardSchema: ProblemDetails })
  ligar(@Auth() auth: AuthContext, @Body({ schema: EnableBrandAlcoholAdsRequest }) body: EnableBrandAlcoholAdsRequest): Promise<BrandAlcoholAdsResponse> {
    return this.bebida.ligar(auth, body);
  }

  @Post('disable')
  @HttpCode(200)
  @Permissao('dossie.editar')
  @Auditar('marca.bebida_desligar', { recurso: 'brand' })
  @ApiOperation({
    summary: 'Desligar o anúncio de bebida alcoólica',
    description:
      'O Dono ou o Administrador, sem código (403 `so-dono-ou-administrador` para os outros e para quem vem de uma agência), com a função ligada ou não. O Criativo para de escrever a peça de bebida, e a peça de bebida não é aprovada nem vira campanha. As campanhas de bebida no ar continuam até alguém pausar: a resposta diz quantas são. Já desligado, nada muda.',
  })
  @ApiOkResponse({ standardSchema: BrandAlcoholAdsResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  desligar(@Auth() auth: AuthContext, @Body({ schema: DisableBrandAlcoholAdsRequest }) body: DisableBrandAlcoholAdsRequest): Promise<BrandAlcoholAdsResponse> {
    return this.bebida.desligar(auth, body);
  }

  @Put('warning')
  @Permissao('dossie.editar')
  @Auditar('marca.bebida_frase', { recurso: 'brand' })
  @ApiOperation({
    summary: 'Trocar a frase da cláusula da marca',
    description:
      'A frase de padrão das peças de bebida pedidas daqui em diante (a peça que já existe guarda a dela). O Dono ou o Administrador, sem código (403 `so-dono-ou-administrador`), só com o ajuste ligado (409 `bebida-nao-ligada`). A mesma frase, nada muda.',
  })
  @ApiOkResponse({ standardSchema: BrandAlcoholAdsResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  trocarFrase(@Auth() auth: AuthContext, @Body({ schema: UpdateBrandAlcoholWarningRequest }) body: UpdateBrandAlcoholWarningRequest): Promise<BrandAlcoholAdsResponse> {
    return this.bebida.trocarFrase(auth, body);
  }
}
