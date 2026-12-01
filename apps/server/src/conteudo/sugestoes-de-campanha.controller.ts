import { CampaignSuggestionsQuery, CampaignSuggestionsResponse, ProblemDetails, ResourceId } from '@liame/contracts';
import { Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Auditar } from '../audit/auditar.js';
import { Auth, Permissao } from '../auth/access.js';
import type { AuthContext } from '../context/request-context.js';
import { SugestoesDeCampanhaService } from './sugestoes-de-campanha.service.js';

// As sugestões de campanha do plano de conteúdo (PC9, parte 2; P50 aprovado pelo dono em 30/11/2026; D-PC-52 a D-PC-58,
// D-PC-62 e D-PC-63; migration 0186). O cartão "Sugestões de campanha" em Agenda › Calendário de conteúdo lê as abertas;
// "Agora não" e "Desfazer" mudam a sugestão; "Usar a sugestão" abre a gaveta da campanha nova, que pede com `suggestion_id`
// (`POST /v1/new-campaigns`). Sob a função `plano_conteudo`.

@ApiTags('conteudo')
@ApiCookieAuth('liame_sessao')
@Controller('content/campaign-suggestions')
export class SugestoesDeCampanhaController {
  constructor(private readonly sugestoes: SugestoesDeCampanhaService) {}

  @Get()
  @Permissao('campanhas.ver')
  @ApiOperation({
    summary: 'As sugestões de campanha do plano',
    description:
      'As sugestões abertas da marca, calculadas pelo código, sem IA (plano de conteúdo, PC9, parte 2; D-PC-52 a D-PC-58 e D-PC-62), de 3 em 3 horas pela rotina: "Impulsionar o que foi bem" (`kind` `post`: o post do Reels, da foto ou do carrossel, de 24 horas a 7 dias depois de publicado, ainda sem campanha e que a Meta não recusou, entre os 20% melhores dos últimos 50 posts lidos pelos envios e salvos por mil alcançados, `reason` `engajamento`, ou com 3 pedidos confirmados ou mais pelo link do post, `reason` `pedidos`; `counting` até 48 horas) e a sugestão pelo cardápio (`kind` `cardapio`: o ranking da PC4, "vende bem e nunca apareceu", "margem boa, pouca venda" e "subindo", que pede o post antes da campanha). Cada uma com o porquê guardado (`why`: a frase com os números e a data da leitura e, para o Pro, os números por trás) e, no post, o post como a leitura guarda e a proposta da campanha calculada agora (`proposal`: o objetivo pelo plano, R$ 6 por dia por 5 dias dentro do teto por campanha e do que sobra do mês, o fim, a loja e o raio; D-PC-55 e D-PC-56). `meta_refused`: o post cuja campanha a Meta não deixou criar. `slots`: no máximo 2 abertas e 3 novas por semana (D-PC-53), de segunda a domingo no fuso da loja, e a primeira da fila. `can_use`: quem opera campanhas usa e dispensa (D-PC-63). Com a função `plano_conteudo` desligada, `availability.status` é `desligado_pela_liame`; sem uma conta de anúncios da Meta (e a Página), `sem_conta_de_anuncios`; e a lista vem vazia. Só leitura.',
  })
  @ApiOkResponse({ standardSchema: CampaignSuggestionsResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  listar(@Auth() auth: AuthContext, @Query({ schema: CampaignSuggestionsQuery }) query: CampaignSuggestionsQuery): Promise<CampaignSuggestionsResponse> {
    return this.sugestoes.listar(auth, query.brand_id);
  }

  @Post(':id/dismiss')
  @HttpCode(200)
  @Permissao('campanhas.operar')
  @Auditar('sugestao_de_campanha.dispensar', { recurso: 'content_campaign_suggestion' })
  @ApiOperation({
    summary: 'Dispensar uma sugestão ("Agora não")',
    description:
      '"Agora não" (D-PC-54): a sugestão aberta sai, sem motivo. A do post não volta (a janela de 7 dias a vence); a do produto volta em 28 dias, se ainda estiver no ranking com o mesmo porquê. A vaga chama a próxima da fila (D-PC-53). Devolve as sugestões de agora. Já fechada (usada, dispensada ou vencida), 409 `sugestao-fechada`; com a função `plano_conteudo` desligada, 409 `funcao-desligada`.',
  })
  @ApiOkResponse({ standardSchema: CampaignSuggestionsResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  dispensar(@Auth() auth: AuthContext, @Param('id', { schema: ResourceId }) id: string): Promise<CampaignSuggestionsResponse> {
    return this.sugestoes.dispensar(auth, id);
  }

  @Post(':id/restore')
  @HttpCode(200)
  @Permissao('campanhas.operar')
  @Auditar('sugestao_de_campanha.desfazer', { recurso: 'content_campaign_suggestion' })
  @ApiOperation({
    summary: 'Desfazer o "Agora não"',
    description:
      '"Desfazer" (D-PC-54): a sugestão dispensada volta a ficar aberta, se o post ainda estiver na janela de 7 dias. Com isso, se passar de 2 abertas, a última que entrou volta para a fila, e a vaga da semana também (D-PC-53). Devolve as sugestões de agora. Não dispensada, 409 `sugestao-nao-dispensada`; o post que passou da janela, 409 `sugestao-vencida`; com a função `plano_conteudo` desligada, 409 `funcao-desligada`.',
  })
  @ApiOkResponse({ standardSchema: CampaignSuggestionsResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  desfazer(@Auth() auth: AuthContext, @Param('id', { schema: ResourceId }) id: string): Promise<CampaignSuggestionsResponse> {
    return this.sugestoes.desfazer(auth, id);
  }
}
