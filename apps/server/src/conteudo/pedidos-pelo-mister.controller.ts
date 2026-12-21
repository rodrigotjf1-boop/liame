import { MisterPlanRequestsQuery, MisterPlanRequestsResponse, ProblemDetails, UpdateMisterPlanSettingsRequest } from '@liame/contracts';
import { Body, Controller, Get, Put, Query } from '@nestjs/common';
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
import { PedidosPeloMisterService } from './pedidos-pelo-mister.service.js';

// Contas conectadas › Regem › "Pedidos de plano pelo Mister" (P55; §20 de `docs/plano-conteudo.md`). Vê quem vê as contas;
// liga, desliga e muda os limites quem conecta as contas (`contas.conectar`), conferido no servidor.

@ApiTags('connections')
@ApiCookieAuth('liame_sessao')
@Controller()
export class PedidosPeloMisterController {
  constructor(private readonly pedidos: PedidosPeloMisterService) {}

  @Get('mister-plan-requests')
  @Permissao('contas.ver')
  @ApiOperation({
    summary: 'Os pedidos de plano pelo Mister, de uma marca',
    description:
      'Contas conectadas › Regem › "Pedidos de plano pelo Mister" (P55; D-PC-97 a D-PC-102): a escolha da marca (nasce desligada), o limite de IA por plano e o de pedidos por mês, quantos já valeram neste mês (no fuso da marca) e os pedidos dos últimos 90 dias, do mais novo ao mais antigo (até 100; `requests_total` diz quantos são). `available` falso: a marca não tem loja do Regem conectada, ou as funções `resumo_mister` e `plano_conteudo` estão desligadas (a tela não mostra o bloco). `permission`: `liberada` quando ao menos uma loja da marca tem `marketing.plano.atender` na ligação com o Regem; `falta` quando um presidente ainda precisa liberar. O nome de quem pediu vem do Regem e só se mostra.',
  })
  @ApiOkResponse({ standardSchema: MisterPlanRequestsResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  ler(@Auth() auth: AuthContext, @Query({ schema: MisterPlanRequestsQuery }) query: MisterPlanRequestsQuery): Promise<MisterPlanRequestsResponse> {
    return this.pedidos.ler(auth, query.brand_id);
  }

  @Put('mister-plan-requests/settings')
  @Permissao('contas.conectar')
  @Auditar('pedidos_pelo_mister.configurar', { recurso: 'brand' })
  @ApiOperation({
    summary: 'Ligar, desligar ou mudar os limites dos pedidos pelo Mister',
    description:
      'Só quem conecta as contas (D-PC-99). `enabled` liga ou desliga a marca; `cost_limit_usd_micros` (de 100000 a 20000000, US$ 0,10 a US$ 20,00) é o limite de IA de cada plano pedido pelo Mister, e `monthly_limit` (de 1 a 10), quantos pedidos viram plano por mês: o que não vier continua como está, e tudo vale do próximo pedido em diante. O plano fica em nome de quem ligou, e o plano que já nasceu continua depois de desligar. Ligar sem uma loja do Regem conectada na marca, ou com as funções desligadas, 409 `funcao-desligada`; desligar sempre pode.',
  })
  @ApiOkResponse({ standardSchema: MisterPlanRequestsResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  salvar(@Auth() auth: AuthContext, @Body({ schema: UpdateMisterPlanSettingsRequest }) body: UpdateMisterPlanSettingsRequest): Promise<MisterPlanRequestsResponse> {
    return this.pedidos.salvar(auth, body);
  }
}
