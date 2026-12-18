import {
  CONTENT_PLAN_FORMS_THAT_CREATE,
  ApproveAndScheduleContentPlanRequest,
  ApproveAndScheduleContentPlanResponse,
  ApproveContentPlanAdjustmentRequest,
  ApproveContentPlanRequest,
  BackToProductContentPlanItemRequest,
  RaiseContentPlanCostCapRequest,
  ChangeContentPlanDayRequest,
  ChangeContentPlanDayResponse,
  ChangeContentPlanItemRequest,
  ChooseContentPlanDayChangesRequest,
  ChooseContentPlanDayChangesResponse,
  ChooseContentPlanItemChangeRequest,
  ChooseContentPlanItemMediaRequest,
  ChooseCreatedContentPlanItemMediaRequest,
  ContentPlan,
  ContentPlanAdjustment,
  ContentPlanAdjustmentsResponse,
  ContentPlanCampaignsResponse,
  ContentPlanDetailResponse,
  ContentPlanGoalProposalQuery,
  ContentPlanGoalProposalResponse,
  ContentPlanItemMediaCreateResponse,
  ContentPlanMaterialCheck,
  ContentPlanMaterialCheckRequest,
  ContentPlanReportQuery,
  ContentPlanReportResponse,
  ContentPlanPiecesQuery,
  ContentPlanPiecesResponse,
  ContentPlansQuery,
  ContentPlansResponse,
  CreateContentPlanItemMediaRequest,
  CreateContentPlanRequest,
  ContentPlanDecisionsResponse,
  EditContentPlanItemRequest,
  EditContentPlanItemResponse,
  MarkContentPlanItemPhotoRequest,
  ProblemDetails,
  RedoContentPlanItemMediaRequest,
  RemoveContentPlanItemRequest,
  SetContentPlanItemAiLevelRequest,
  SetContentPlanItemMediaMarkRequest,
  SwapContentPlanItemRequest,
  UndoContentPlanAcceptsRequest,
} from '@liame/contracts';
import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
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
import { Auditar, SemAuditoria } from '../audit/auditar.js';
import { Auth, Permissao } from '../auth/access.js';
import type { AuthContext } from '../context/request-context.js';
import { AjusteDoPlanoService } from './ajuste-do-plano.service.js';
import { CampanhasDoPlanoService } from './campanhas-do-plano.service.js';
import { CriarMidiaDoItemService } from './criar-midia.service.js';
import { DecisaoDoItemService } from './decisao-do-item.service.js';
import { PlanoDeConteudoService } from './plano-de-conteudo.service.js';

// O plano de conteúdo (PC5, partes 1 e 3; P47): pedir, ver, cancelar, aprovar e recusar o calendário, e tirar e voltar item.
// Pede e mexe nos itens quem cria post (`campanhas.operar`); aprova quem aprova post (`acoes.aprovar`, D-PC-19). O
// calendário vem do Estrategista (parte 2); trocar um item pede 3 alternativas a ele (parte 3b, D-PC-23). As peças da
// semana (PC6, parte 1): ver o lote de cada semana e marcar a foto que chegou para a "Foto a produzir"; o lote se aprova
// pelo `approve-batch` de Aprovações, e tirar uma peça é recusar o pedido dela. Medir e ajustar (PC8, parte 1): o
// relatório da semana, os ajustes da segunda-feira e a decisão sobre o ajuste com um clique (aprovar ou recusar). As
// campanhas do plano (PC9, parte 3): a campanha do destaque no calendário e as campanhas que nasceram das sugestões.

@ApiTags('conteudo')
@ApiCookieAuth('liame_sessao')
@Controller()
export class PlanoDeConteudoController {
  constructor(
    private readonly planos: PlanoDeConteudoService,
    private readonly ajustes: AjusteDoPlanoService,
    private readonly campanhas: CampanhasDoPlanoService,
    private readonly decisoes: DecisaoDoItemService,
    private readonly criacoes: CriarMidiaDoItemService,
  ) {}

  @Get('content/plans/:id/campaigns')
  @Permissao('campanhas.ver')
  @ApiOperation({
    summary: 'As campanhas do plano de conteúdo',
    description:
      'A campanha do destaque e as campanhas que nasceram das sugestões do plano (PC9, parte 3; D-PC-59, D-PC-60, D-PC-61, D-PC-63 e D-PC-64), só código, sem IA e sem chamar a Meta. `highlight` (nulo sem destaque e sem o objetivo "Divulgar um produto", no plano que não foi aprovado ou com a função `plano_conteudo` desligada): o item "Campanha · escolhe o melhor post da semana" do calendário — a situação (`a_escolher`, `escolhido`, `sem_acima`: nenhum post do destaque ficou acima da conta e a escolha passa para a semana seguinte, ou `sem_campanha`: o plano termina sem a campanha), a próxima escolha (a segunda às 9h, no fuso da loja, com o ajuste da semana) e a semana dos posts que ela confere, os itens do destaque, os posts que concorrem (`upcoming`), as escolhas feitas com a régua (`choices`: entre os posts do destaque que a Meta deixa impulsionar, o Story fora, os "Acima da conta" na medida de 48 horas; empate, mais pedidos confirmados; depois, a maior diferença), a sugestão que a escolhida abriu, a proposta da campanha e o cupom exclusivo como sairia agora (`coupon.status` `exclusivo`, com o código e o mesmo desconto do cupom da oferta, ou por que não sai). `campaigns`: quantas campanhas nasceram das sugestões do plano e foram ativadas e, para quem vê as campanhas, os números (a verba gasta e a planejada, os pedidos e a receita das campanhas de pedidos, o custo por pedido e o retorno no caixa; alcance e seguidores sem pedido atribuído, D-RG-52), cada campanha e o ritmo da semana. A conta do resumo, sem `campanhas.ver`, devolve só quantas (D-PC-63: `totals`, `items` e `rhythm` nulos); esta rota, como as outras do plano, é de quem vê as campanhas.',
  })
  @ApiOkResponse({ standardSchema: ContentPlanCampaignsResponse })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  campanhasDoPlano(@Auth() auth: AuthContext, @Param('id', new ParseUUIDPipe()) id: string): Promise<ContentPlanCampaignsResponse> {
    return this.campanhas.ler(auth, id);
  }

  @Post('content/plans')
  @HttpCode(201)
  @Permissao('campanhas.operar')
  @Auditar('plano_conteudo.pedir', { recurso: 'content_plan' })
  @ApiOperation({
    summary: 'Pedir um plano de conteúdo',
    description:
      'Pede um plano de 1 a 31 dias (D-PC-4), de hoje em diante no fuso da loja, com o objetivo, o destaque opcional, os canais (o Instagram sempre; Página, Threads e Perfil no Google como cópia), quantos de cada formato, o teto por dia e a meta. Nasce `montando`: o Estrategista monta o calendário e a pessoa aprova (as partes seguintes). Um plano montando ou proposto por marca (D-PC-20): com outro em andamento, ou com o aprovado ainda no intervalo, volta 409 `plano-em-andamento`. Nada publica nem gasta. Com a função `plano_conteudo` desligada, 409 `funcao-desligada`. `material_choice` (PC12, parte 2): `montar_e_pedir` (o padrão: o que falta vira "Foto a produzir") ou `montar_com_o_que_tem` (o mix é ajustado ao material antes do Estrategista, pela conta de `POST /v1/content/plans/material-check`, e o plano guarda o "de → para" em `mix_changes`; sem material para nenhum post, 422 `material-insuficiente`). `goal` (D-PC-15): a métrica do objetivo (a de `GET /v1/content/plans/goal-proposal`; outra, 422 `meta-fora-do-objetivo`) e o alvo que a pessoa deixou, maior que zero (422 `meta-invalida`); o plano guarda também a base que a proposta usa agora. `ai_level` (PC15 e PC18; §19.2): como criar as peças — `originais` (o padrão), `ajustes` (com a função `criacao_ia`), `completar`, `misturar` e `tudo_ia` (também com a função `formas_e_direcao`; sem uma delas, 409 `funcao-desligada`); `ai_share` (25, 50 ou 75) só e sempre com `misturar` (422 `parte-da-ia`); `ai_adjust_originals` só com `completar` ou `misturar` (422 `ajustar-os-originais`). `direction` (PC18; §19.6; só com `formas_e_direcao`): o texto da direção com a leitura dele (`direction_reading_id`, de `POST /v1/content/plans/direction-reading`: desta marca, deste texto e ainda valendo, senão 409 `direcao-sem-leitura`); o plano guarda o texto e a lista conferida, e o custo da leitura entra no primeiro plano que a usa. `direction_model_id`: o modelo usado (404 sem ele); `save_direction_as`: guarda a direção como modelo da marca (até 10, 409 `modelos-no-limite`; nome repetido, 409 `modelo-repetido`). Nas formas que criam (PC20; §19.5), a fonte da criação (a chave de IA da empresa com um gerador pronto, ou o DMS Graph com a criação liberada) é conferida e guardada no plano: sem nenhuma, 409 `sem-fonte-para-criar`; o calendário põe na fila da criação os itens que a IA cria, por ela.',
  })
  @ApiCreatedResponse({ standardSchema: ContentPlan })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  @ApiUnprocessableEntityResponse({ standardSchema: ProblemDetails })
  async pedir(@Auth() auth: AuthContext, @Body({ schema: CreateContentPlanRequest }) body: CreateContentPlanRequest): Promise<ContentPlan> {
    // A fonte da criação das formas 3 a 5 (PC20; §19.5): lida aqui, como na conferência do material, e conferida e guardada
    // pelo pedido (sem ela, 409 `sem-fonte-para-criar`). Nas formas 1 e 2 nem se lê.
    const fonte = CONTENT_PLAN_FORMS_THAT_CREATE.includes(body.ai_level ?? 'originais') ? await this.criacoes.fonteDaCriacao(auth, body.brand_id) : null;
    // Pelo Graph, o que resta da franquia vai junto (D-PC-89): o worker põe na fila só as criações que cabem.
    const cota = fonte?.source === 'graph' ? await this.criacoes.franquiaDoGraph(auth) : null;
    return this.planos.pedir(auth, body, new Date(), fonte ? { ...fonte, cota } : null);
  }

  @Post('content/plans/material-check')
  @HttpCode(200)
  @Permissao('campanhas.operar')
  @SemAuditoria('conferir o material só lê o que a marca tem e conta; não grava nada nem chama a IA')
  @ApiOperation({
    summary: 'Conferir o material antes de pedir o plano',
    description:
      'A conferência do material antes do calendário (PC12, parte 2; `plano-conteudo.md` §18.3), por código, sem IA, sem custo e sem gravar nada (por isso sem auditoria). Recebe o período e o mix do pedido do plano (as mesmas regras: de hoje em diante, até 31 dias, o mix com ao menos um item) e devolve, por formato, quantas peças saem com a mídia da marca como está (`from_brand`), quantas o código do Liame monta (`assembled`: o carrossel com 2 fotos do mesmo produto, o Reels com os melhores trechos dos vídeos com `video_momentos`, o Reels com 3 a 8 fotos com `video_montado`, o Story com uma foto), as ajustadas com IA (`ai_adjusted`, zero até a PC15) e quantas faltam (`missing`, com o motivo). A mídia é a mesma lista que o Estrategista recebe (as 60 de Fotos, sem as que a escolha automática deixa de lado), com a R4 do período (as quase iguais contam como uma só); a conta é gulosa, numa ordem fixa, e é uma estimativa (a peça da semana escolhe a mídia de cada item na hora). `instagram`: os posts do Instagram da marca que ainda podem vir para Fotos (o "pode" de "Do seu Instagram"), à parte da conta. `adjusted_mix` e `mix_changes`: o mix que `material_choice` `montar_com_o_que_tem` usaria agora no pedido do plano. Com a função `formas_e_direcao` (PC18), `creation`: a fonte da criação das formas 3 a 5 (`chave`, a chave de IA da empresa; `graph`, o DMS Graph; nula com o motivo: `funcao`, `sem_conexao`, `sem_permissao` ou `em_avaliacao`) e se ela cria o Reels (`video`). Quem pede o plano confere (`campanhas.operar`); com a função `plano_conteudo` desligada, 409 `funcao-desligada`.',
  })
  @ApiOkResponse({ standardSchema: ContentPlanMaterialCheck })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  @ApiUnprocessableEntityResponse({ standardSchema: ProblemDetails })
  async conferirMaterial(
    @Auth() auth: AuthContext,
    @Body({ schema: ContentPlanMaterialCheckRequest }) body: ContentPlanMaterialCheckRequest,
  ): Promise<ContentPlanMaterialCheck> {
    const conta = await this.planos.conferirMaterial(auth, body);
    // A fonte da criação das formas 3 a 5 (PC18; §19.2): só com a função `formas_e_direcao`; a tela faz a conta de cada
    // forma com ela (`custoDasFormas`).
    if (!(await this.planos.formas(auth, body.brand_id))) return conta;
    return { ...conta, creation: await this.criacoes.fonteDoPlano(auth, body.brand_id) };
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

  // Antes de `content/plans/:id`: a rota fixa vence o parâmetro.
  @Get('content/plans/goal-proposal')
  @Permissao('campanhas.operar')
  @ApiOperation({
    summary: 'A meta proposta para o plano de conteúdo',
    description:
      'A proposta da meta de cada objetivo do plano (D-PC-15; P47), por código, sem IA, sem custo e sem gravar nada: a média das 4 semanas completas até ontem da conta (no fuso da primeira loja da marca) mais 20%, arredondada ao passo do campo. As métricas: Força da marca, o alcance médio por post (a média da tendência do raio-x); Engajamento e "Deixar o Liame sugerir", os envios e os salvos por mil alcançados; Seguidores, os seguidores ganhos por semana (a série diária da região); Divulgar um produto, os pedidos pelo link dos posts do plano, sem base para propor (`sem_base_de_pedidos`). Sem as 4 semanas de dado, `target` e `base` nulos e o motivo em `reason` (`sem_instagram`, `duas_contas`, `menos_de_4_semanas`, `sem_posts_nas_4_semanas`, `sem_serie_de_4_semanas`, `sem_crescimento`): a pessoa escreve a meta. O pedido do plano (`POST /v1/content/plans`) recusa a métrica de outro objetivo (422 `meta-fora-do-objetivo`) e guarda a base desta conta. Quem pede o plano lê (`campanhas.operar`); com a função `plano_conteudo` desligada, 409 `funcao-desligada`.',
  })
  @ApiOkResponse({ standardSchema: ContentPlanGoalProposalResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  propostaDaMeta(@Auth() auth: AuthContext, @Query({ schema: ContentPlanGoalProposalQuery }) query: ContentPlanGoalProposalQuery): Promise<ContentPlanGoalProposalResponse> {
    return this.planos.propostaDaMeta(auth, query.brand_id);
  }

  @Get('content/plans/:id')
  @Permissao('campanhas.ver')
  @ApiOperation({
    summary: 'Um plano de conteúdo com o calendário',
    description:
      'O plano e os itens do calendário, na ordem do dia e da hora, cada um com as conferências do código (R1 a R7). No plano aprovado, `end_notice` traz o aviso do fim (D-PC-28): o plano termina em até 5 dias e nenhum plano que começa depois dele foi pedido, com a mesma regra e as mesmas frases do aviso `plano_conteudo_no_fim` da Atenção; nulo fora disso ou com a função `plano_conteudo` desligada. No plano aprovado ou encerrado com meta, `goal_progress` (D-PC-15): o realizado do primeiro dia até ontem (ou até o fim), no fuso da loja, pela conta da proposta, e a situação contra a meta; é o número do bloco E do resumo do Mister.',
  })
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

  @Post('content/plans/:id/raise-cost-cap')
  @HttpCode(200)
  @Permissao('campanhas.operar')
  @Auditar('plano_conteudo.continuar_criacao', { recurso: 'content_plan' })
  @ApiOperation({
    summary: 'Continuar a criação do plano depois do teto do custo',
    description:
      '"Continuar, até mais US$ 0,30" (D-PC-79; P51 v3): o plano para de começar peça nova da IA (a criação e os ajustes) quando o gasto de IA chega a 120% da estimativa que a pessoa viu ao pedir (`cost_cap` no plano). Esta rota sobe o teto em US$ 0,30, e as peças que esperavam voltam à fila. A tela manda o teto que mostrou (`cap_usd_micros`): se ele já mudou (o segundo toque, outra pessoa), volta 409 `teto-mudou`; se o plano não parou nele, 409 `nao-parou`. Só no plano esperando a aprovação ou aprovado (409 `plano-nao-editavel`). O `ai_budget` da empresa e a franquia do DMS Graph continuam conferidos antes de cada chamada.',
  })
  @ApiOkResponse({ standardSchema: ContentPlanDetailResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  continuarCriacao(
    @Auth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body({ schema: RaiseContentPlanCostCapRequest }) body: RaiseContentPlanCostCapRequest,
  ): Promise<ContentPlanDetailResponse> {
    return this.planos.continuarCriacao(auth, id, body);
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

  @Post('content/plans/:id/approve-and-schedule')
  @HttpCode(200)
  @Permissao('acoes.aprovar')
  @Auditar('plano_conteudo.aprovar_e_agendar', { recurso: 'content_plan' })
  @ApiOperation({
    summary: 'Aprovar e agendar os itens prontos do plano',
    description:
      'A aprovação única do plano (PC13; D-PC-76), com a função `criacao_ia` (desligada: 409 `funcao-desligada`): com a chave de acesso ou o código do app (a mesma confirmação do `approve-batch`), agenda de uma vez as peças prontas dos itens mandados e, no calendário que espera a aprovação (`proposto`), aprova o calendário (os itens que valem passam a `aprovado`). Cada item vai com o `plan_hash` do pedido da peça que a tela mostrou (`request.plan_hash` de `GET /v1/content/plans/{id}/pieces`); tudo é conferido numa transação, antes da confirmação: o item que mudou, que espera o material ou que saiu volta 409 `itens-recusados`, com o motivo de cada um em `errors` (pelo caminho `items.<posição>`), e nada é agendado. O item que espera o material se aprova depois, pela mesma rota. A repetição com os mesmos itens não agenda de novo e não pede a confirmação (`already_scheduled`). A resposta conta o que ficou de fora, por motivo (`left_out`: esperando o material, sendo feita, pronta e não mandada, que não ficou pronta, tirada). Antes de publicar, cada post agendado assim passa de novo pela conferência do produto à venda, da mídia em Fotos, da conta conectada e da versão das regras de texto; o resultado fica na peça (`pre_publish_check` de `GET /v1/content/plans/{id}/pieces`). Uma linha na auditoria, com a contagem e os ids.',
  })
  @ApiOkResponse({ standardSchema: ApproveAndScheduleContentPlanResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  aprovarEAgendar(
    @Auth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body({ schema: ApproveAndScheduleContentPlanRequest }) body: ApproveAndScheduleContentPlanRequest,
  ): Promise<ApproveAndScheduleContentPlanResponse> {
    return this.planos.aprovarEAgendar(auth, id, body);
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
  @ApiOperation({
    summary: 'Tirar um item do calendário (recusar), com o motivo',
    description:
      'Tira o item do calendário que espera a aprovação (D-PC-23: sem limite, e se desfaz até aprovar). Devolve o plano com o calendário e o `content_hash` novo. Opcional (PC14, parte 1; vale com a função `criacao_ia` ligada ou não): o motivo da recusa, um dos códigos de `CONTENT_PLAN_REMOVAL_REASONS` em `reason`, e o texto da pessoa em `note` (até 300 letras, aparado; 400 acima, ou com o código fora da lista). O motivo fica no item (`removal` do detalhe), nunca vai a um modelo de IA e sai ao voltar o item. Sem corpo, como antes.',
  })
  // O corpo é opcional (sem corpo, como antes da PC14): o `.optional()` do esquema não chega ao contrato, que marcava
  // `requestBody.required: true` e o SDK gerado no CI cobrava o corpo da tela (ERR-279). O `@ApiBody` só leva o
  // `required: false`; o esquema do corpo continua o do `@Body` (o gerador junta os dois).
  @ApiBody({ required: false })
  @ApiOkResponse({ standardSchema: ContentPlanDetailResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  tirar(
    @Auth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('itemId', new ParseUUIDPipe()) itemId: string,
    @Body({ schema: RemoveContentPlanItemRequest.optional() }) body: RemoveContentPlanItemRequest | undefined,
  ): Promise<ContentPlanDetailResponse> {
    return this.planos.mudarItem(auth, id, itemId, 'tirar', body ?? null);
  }

  @Post('content/plans/:id/items/:itemId/accept')
  @HttpCode(200)
  @Permissao('campanhas.operar')
  @Auditar('plano_conteudo.aceitar_item', { recurso: 'content_plan' })
  @ApiOperation({
    summary: 'Aceitar um item do plano',
    description:
      'A decisão de cada item (PC14, parte 1), com a função `criacao_ia` (desligada: 409 `funcao-desligada`): o item passa a `aceito` e entra no "Aprovar e agendar". Só no calendário `proposto` ou no `aprovado` (409 `plano-nao-editavel`), com o item no calendário (409 `item-fora`) e a peça pronta (409 `peca-nao-pronta`: o item que espera o material ou a peça ainda sendo feita). O item já decidido fica como está. Devolve o plano.',
  })
  @ApiOkResponse({ standardSchema: ContentPlanDetailResponse })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  aceitar(@Auth() auth: AuthContext, @Param('id', new ParseUUIDPipe()) id: string, @Param('itemId', new ParseUUIDPipe()) itemId: string): Promise<ContentPlanDetailResponse> {
    return this.decisoes.aceitar(auth, id, itemId);
  }

  @Post('content/plans/:id/items/:itemId/unaccept')
  @HttpCode(200)
  @Permissao('campanhas.operar')
  @Auditar('plano_conteudo.desfazer_aceite', { recurso: 'content_plan' })
  @ApiOperation({
    summary: 'Desfazer o aceite de um item',
    description:
      'Volta o item aceito para sem decisão (PC14, parte 1; função `criacao_ia`), até ele ser agendado (409 `item-agendado`). O item editado não volta por aqui (409 `edicao-nao-desfaz`); o sem decisão fica como está. Devolve o plano.',
  })
  @ApiOkResponse({ standardSchema: ContentPlanDetailResponse })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  desfazerAceite(@Auth() auth: AuthContext, @Param('id', new ParseUUIDPipe()) id: string, @Param('itemId', new ParseUUIDPipe()) itemId: string): Promise<ContentPlanDetailResponse> {
    return this.decisoes.desfazerAceite(auth, id, itemId);
  }

  @Post('content/plans/:id/items/accept-all')
  @HttpCode(200)
  @Permissao('campanhas.operar')
  @Auditar('plano_conteudo.aceitar_todos', { recurso: 'content_plan' })
  @ApiOperation({
    summary: 'Aceitar todos os itens prontos do plano',
    description:
      '"Aceitar todos" (PC14, parte 1; função `criacao_ia`): numa instrução só, aceita os itens do calendário sem decisão, com a peça pronta e ainda não agendados; o que espera material, o que já tem decisão e o agendado ficam como estão. Devolve os ids aceitos (`items`, para o "Desfazer") e o plano.',
  })
  @ApiOkResponse({ standardSchema: ContentPlanDecisionsResponse })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  aceitarTodos(@Auth() auth: AuthContext, @Param('id', new ParseUUIDPipe()) id: string): Promise<ContentPlanDecisionsResponse> {
    return this.decisoes.aceitarTodos(auth, id);
  }

  @Post('content/plans/:id/items/unaccept')
  @HttpCode(200)
  @Permissao('campanhas.operar')
  @Auditar('plano_conteudo.desfazer_aceites', { recurso: 'content_plan' })
  @ApiOperation({
    summary: 'Desfazer o aceite de vários itens',
    description:
      'O "Desfazer" do "Aceitar todos" (PC14, parte 1; função `criacao_ia`): numa instrução só, volta para sem decisão os itens mandados que estão aceitos e ainda não foram agendados (400 `lote-repetido` com o item repetido). Devolve os ids que voltaram e o plano.',
  })
  @ApiOkResponse({ standardSchema: ContentPlanDecisionsResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  desfazerAceites(
    @Auth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body({ schema: UndoContentPlanAcceptsRequest }) body: UndoContentPlanAcceptsRequest,
  ): Promise<ContentPlanDecisionsResponse> {
    return this.decisoes.desfazerAceites(auth, id, body);
  }

  @Post('content/plans/:id/items/:itemId/edit')
  @HttpCode(200)
  @Permissao('campanhas.operar')
  @Auditar('plano_conteudo.editar_item', { recurso: 'content_plan' })
  @ApiOperation({
    summary: 'Editar um item do plano à mão',
    description:
      'A edição à mão (PC14, parte 1; função `criacao_ia`): só os campos que mudam (o dia, a hora, o formato, a mídia de Fotos, o texto do post, as hashtags e a capa do Reels), com o `content_hash` do calendário que a pessoa viu (409 `plano-mudou` se ele mudou depois). Antes de gravar, o item inteiro passa de novo pelas conferências do calendário e da troca (o período do plano, a hora depois de agora, as regras R1 a R8 com a mídia e o formato novos, a mídia pronta em Fotos e da marca, o tamanho do texto, as hashtags, a conferência do texto do post e a capa); qualquer recusa volta 422 `edicao-barrada` com a lista, campo a campo, e nada é salvo. Salvo, a decisão vira `editado` e o `content_hash` muda. O item já agendado perde a aprovação: o pedido aprovado é cancelado (a Meta que já recebeu o post: 409 `post-saindo`, nada muda) e o item volta para "Aprovar e agendar". A peça é refeita: com o texto da pessoa, montada sem IA (`piece` `com_o_seu_texto`); sem ele, escrita de novo pelo Social media, como na troca (`refeita`). A repetição do mesmo pedido devolve `changed: false`.',
  })
  @ApiOkResponse({ standardSchema: EditContentPlanItemResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  @ApiUnprocessableEntityResponse({ standardSchema: ProblemDetails })
  editar(
    @Auth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('itemId', new ParseUUIDPipe()) itemId: string,
    @Body({ schema: EditContentPlanItemRequest }) body: EditContentPlanItemRequest,
  ): Promise<EditContentPlanItemResponse> {
    return this.decisoes.editar(auth, id, itemId, body);
  }

  @Post('content/plans/:id/items/:itemId/ai-level')
  @HttpCode(200)
  @Permissao('campanhas.operar')
  @Auditar('plano_conteudo.nivel_do_item', { recurso: 'content_plan' })
  @ApiOperation({
    summary: 'Mudar o nível de IA no material de um item',
    description:
      'O nível de IA na mídia do item (PC15, parte 2; §18.4; função `criacao_ia`, sem ela 409 `funcao-desligada`): `originais` ("Só os originais"), `ajustes` ("Ajustes com IA") ou nulo (o do plano), com o `content_hash` do calendário que a pessoa viu (409 `plano-mudou`). "Ajustes com IA" vale só na foto do feed e do Story (422 `nivel-fora-do-formato`): com a foto, a vez da IA abre na hora, e no item que já tem peça a versão nova chega ao lado da atual (`ai_work.candidate_id`). "Só os originais" tira o item da fila; o que já foi feito fica ("Usar o original" volta à foto de antes). O nível não muda o `content_hash`; o mesmo nível de novo não muda nada.',
  })
  @ApiOkResponse({ standardSchema: ContentPlanDetailResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  @ApiUnprocessableEntityResponse({ standardSchema: ProblemDetails })
  nivelDoItem(
    @Auth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('itemId', new ParseUUIDPipe()) itemId: string,
    @Body({ schema: SetContentPlanItemAiLevelRequest }) body: SetContentPlanItemAiLevelRequest,
  ): Promise<ContentPlanDetailResponse> {
    return this.decisoes.nivelDoItem(auth, id, itemId, body);
  }

  @Post('content/plans/:id/items/:itemId/media-redo')
  @HttpCode(200)
  @Permissao('campanhas.operar')
  @Auditar('plano_conteudo.refazer_midia', { recurso: 'content_plan' })
  @ApiOperation({
    summary: 'Refazer a foto de um item com um pedido para a IA',
    description:
      '"Refazer esta mídia" com o "Pedido para a IA nesta mídia" (PC15, parte 2; D-PC-82; função `criacao_ia`): o pedido da pessoa, até 200 letras, vai ao Criativo como dado, depois das regras fixas, e a edição parte sempre da foto original; a versão nova chega ao lado da atual (`ai_work.candidate_id`) e a pessoa fica com uma das duas (`media-choice`). Antes de gastar: 422 `pedido-vazio`, 422 com o pedido que muda o produto, escreve na foto ou põe pessoa (`pedido-muda-produto`, `pedido-texto-na-foto`, `pedido-com-pessoa`, a mesma régua da edição de foto), 409 `nivel-sem-ia` (o item com "Só os originais"), 422 `nivel-fora-do-formato`, 409 `sem-foto`, 409 `midia-em-andamento` (um pedido por vez), 409 `versao-esperando` (a versão nova ainda espera a escolha) e 409 `limite-de-pedidos` (5 por item e 40 por plano, reservados na gravação). `key` é gerada pela tela a cada pedido: a mesma chave de novo não conta de novo; com outro texto, 409 `pedido-repetido`. Na trilha, só as contagens e o tamanho do pedido, nunca o texto.',
  })
  @ApiOkResponse({ standardSchema: ContentPlanDetailResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  @ApiUnprocessableEntityResponse({ standardSchema: ProblemDetails })
  refazerMidia(
    @Auth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('itemId', new ParseUUIDPipe()) itemId: string,
    @Body({ schema: RedoContentPlanItemMediaRequest }) body: RedoContentPlanItemMediaRequest,
  ): Promise<ContentPlanDetailResponse> {
    return this.decisoes.refazerMidia(auth, id, itemId, body);
  }

  @Post('content/plans/:id/items/:itemId/media-choice')
  @HttpCode(200)
  @Permissao('campanhas.operar')
  @Auditar('plano_conteudo.escolher_midia', { recurso: 'content_plan' })
  @ApiOperation({
    summary: 'Ficar com uma das duas versões da foto de um item',
    description:
      '"Ficar com esta" (PC15, parte 2; função `criacao_ia`): com a versão nova ao lado da atual, `new` troca a foto do item pela nova pela mesma edição do `edit` (a reconferência e o 422 `edicao-barrada` sem salvar, a decisão `editado`, a peça refeita e o item agendado que perde a aprovação); `previous` deixa a atual, e a nova fica só em Fotos. Sem a versão nova, 409 `sem-versao-nova`; com o `content_hash` do calendário que a pessoa viu (409 `plano-mudou`).',
  })
  @ApiOkResponse({ standardSchema: EditContentPlanItemResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  @ApiUnprocessableEntityResponse({ standardSchema: ProblemDetails })
  escolherMidia(
    @Auth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('itemId', new ParseUUIDPipe()) itemId: string,
    @Body({ schema: ChooseContentPlanItemMediaRequest }) body: ChooseContentPlanItemMediaRequest,
  ): Promise<EditContentPlanItemResponse> {
    return this.decisoes.escolherMidia(auth, id, itemId, body);
  }

  @Post('content/plans/:id/items/:itemId/change')
  @HttpCode(200)
  @Permissao('campanhas.operar')
  @Auditar('plano_conteudo.pedir_alteracao', { recurso: 'content_plan' })
  @ApiOperation({
    summary: 'Pedir uma alteração de um item à equipe de IA',
    description:
      '"Pedir alteração" (PC21, parte 1; §19.7; D-PC-82; funções `criacao_ia` e `formas_e_direcao`: o pedido só liga com o texto novo da Política 7.20 em vigor, §19.13, e sem a segunda volta 409 `funcao-desligada`): só o item volta à equipe, e a versão nova chega ao lado da anterior. `text` (até 300 letras) com `text_to`: `social` (o Social media escreve o texto do post de novo, com o pedido como dado; o texto de antes fica guardado em `change.previous_text`) ou `estrategista` (uma ideia nova no mesmo dia, hora e formato, com o pedido como dado, pela fila das alternativas: `alternatives[0]`); `media` (até 200 letras) vai ao Criativo como o `media-redo`. Os dois campos juntos contam 1 pedido, no limite de 5 por item e 40 por plano dividido com o `media-redo`, e não contam nas trocas. Antes de gastar e de gravar: 422 `pedido-vazio`, `sem-destino`, `destino-sem-pedido`, a régua da foto no `media` (`pedido-muda-produto`, `pedido-texto-na-foto`, `pedido-com-pessoa`) e `ideia-e-midia`; 409 `alteracao-esperando`, `ideia-so-no-proposto`, `alternativas-em-andamento`, `midia-esperando`, `peca-sem-texto`, `peca-nao-pronta`, `post-saindo`, as da IA na foto (`nivel-sem-ia`, `sem-foto`, `midia-em-andamento`, `versao-esperando`; 422 `nivel-fora-do-formato`) e `limite-de-pedidos`. O pedido do texto tira a decisão do item; o do Social media tira a peça de Aprovações (a aprovada perde a aprovação) e a refaz. `key` é gerada pela tela a cada pedido: a mesma chave de novo não conta de novo; com outro pedido, 409 `pedido-repetido`. Na trilha, só os tamanhos e as contagens, nunca o texto.',
  })
  @ApiOkResponse({ standardSchema: ContentPlanDetailResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  @ApiUnprocessableEntityResponse({ standardSchema: ProblemDetails })
  pedirAlteracao(
    @Auth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('itemId', new ParseUUIDPipe()) itemId: string,
    @Body({ schema: ChangeContentPlanItemRequest }) body: ChangeContentPlanItemRequest,
  ): Promise<ContentPlanDetailResponse> {
    return this.decisoes.pedirAlteracao(auth, id, itemId, body);
  }

  @Post('content/plans/:id/items/:itemId/change-choice')
  @HttpCode(200)
  @Permissao('campanhas.operar')
  @Auditar('plano_conteudo.escolher_alteracao', { recurso: 'content_plan' })
  @ApiOperation({
    summary: 'Ficar com uma das versões do pedido de alteração de um item',
    description:
      '"Ficar com esta" do pedido de alteração do texto ou da ideia (PC21, parte 1; função `criacao_ia`). Estrategista: `new` troca o item pela ideia nova como o `swap` (o dia, a hora e o formato ficam; a peça se refaz), `previous` larga a ideia nova. Social media: `new` deixa o texto que chegou e aceita o item; `previous` volta ao texto de antes pela mesma edição do `edit` (a reconferência e o 422 `edicao-barrada` sem salvar, a decisão `editado` e a peça refeita com o texto, sem IA). O pedido em aberto sai do item. 409 `versao-chegando` com a versão nova ainda sendo feita, `sem-versao-nova` sem pedido em aberto e `plano-mudou` com o calendário que mudou.',
  })
  @ApiOkResponse({ standardSchema: EditContentPlanItemResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  @ApiUnprocessableEntityResponse({ standardSchema: ProblemDetails })
  escolherAlteracao(
    @Auth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('itemId', new ParseUUIDPipe()) itemId: string,
    @Body({ schema: ChooseContentPlanItemChangeRequest }) body: ChooseContentPlanItemChangeRequest,
  ): Promise<EditContentPlanItemResponse> {
    return this.decisoes.escolherAlteracao(auth, id, itemId, body);
  }

  @Post('content/plans/:id/day-change')
  @HttpCode(200)
  @Permissao('campanhas.operar')
  @Auditar('plano_conteudo.pedir_alteracao_do_dia', { recurso: 'content_plan' })
  @ApiOperation({
    summary: 'Pedir uma alteração dos posts de um dia à equipe de IA',
    description:
      '"Pedir alteração do dia" (PC21, parte 2; §19.7; D-PC-94; funções `criacao_ia` e `formas_e_direcao`: o pedido só liga com o texto novo da Política 7.20 em vigor, §19.13, e sem a segunda volta 409 `funcao-desligada`): um pedido só (`request`, até 300 letras) para os posts do `day`, e o que refazer (`parts`). `idea` vai sozinha ao Estrategista (uma ideia nova em cada post, no mesmo dia, hora e formato, sem repetir a ideia nem a foto dos outros posts do dia; só no calendário proposto). Sem ela, `text` vai ao Social media (o texto de cada post de peça pronta, fora do Story) e `media` ao Criativo (a foto de cada post em "Ajustes com IA"; com ela, até 200 letras e a régua da foto). Os posts de fora voltam em `left_out` com o motivo (`recusado`, `ja_saiu`, `ia_criando`, `espera_material`, `alteracao_aberta`, `limite_do_item`, `nada_a_refazer`). Cada post refeito conta 1 pedido no limite de 5 por item e 40 por plano. Antes de gastar e de gravar: 422 `pedido-vazio`, `sem-partes`, `ideia-sozinha`, `pedido-longo-para-a-imagem` e a régua da foto; 409 `ideia-so-no-proposto`, `nada-a-refazer` e `limite-de-pedidos` (o dia inteiro, sem gravar nada). `key` é gerada pela tela a cada pedido: a mesma chave de novo não conta de novo; com outro pedido, 409 `pedido-repetido`. Na trilha, só as contagens e o tamanho do pedido.',
  })
  @ApiOkResponse({ standardSchema: ChangeContentPlanDayResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  @ApiUnprocessableEntityResponse({ standardSchema: ProblemDetails })
  pedirAlteracaoDoDia(
    @Auth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body({ schema: ChangeContentPlanDayRequest }) body: ChangeContentPlanDayRequest,
  ): Promise<ChangeContentPlanDayResponse> {
    return this.decisoes.pedirAlteracaoDoDia(auth, id, body);
  }

  @Post('content/plans/:id/day-change-choice')
  @HttpCode(200)
  @Permissao('campanhas.operar')
  @Auditar('plano_conteudo.ficar_com_as_novas_do_dia', { recurso: 'content_plan' })
  @ApiOperation({
    summary: 'Ficar com as versões novas dos posts de um dia',
    description:
      '"Ficar com as novas (N)" (PC21, parte 2; D-PC-94; função `criacao_ia`): nos posts do `day` em que a versão nova chegou e nenhuma outra ainda está chegando, cada uma fica como no "Ficar com esta" (a ideia nova pela troca, o texto novo aceita o item, a foto nova pela edição do `edit`, com o texto novo junto quando os dois chegaram). A escolha post a post continua no `change-choice` e no `media-choice`. 409 `plano-mudou` com o calendário que mudou, `sem-versao-nova` sem versão nova pronta no dia e `versao-barrada` quando a reconferência barra a foto nova de um post (nada é salvo).',
  })
  @ApiOkResponse({ standardSchema: ChooseContentPlanDayChangesResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  ficarComAsNovasDoDia(
    @Auth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body({ schema: ChooseContentPlanDayChangesRequest }) body: ChooseContentPlanDayChangesRequest,
  ): Promise<ChooseContentPlanDayChangesResponse> {
    return this.decisoes.ficarComAsNovasDoDia(auth, id, body);
  }

  @Post('content/plans/:id/items/:itemId/back-to-product')
  @HttpCode(200)
  @Permissao('campanhas.operar')
  @Auditar('plano_conteudo.voltar_ao_produto', { recurso: 'content_plan' })
  @ApiOperation({
    summary: 'Voltar ao produto com a foto do celular',
    description:
      '"Voltar ao produto" (D-PC-88; PC20, parte 2; função `criacao_ia`): o item criado no lugar do produto sem foto (o plano "Montar com o que tem", `product_waiting` no item) volta ao produto com a foto do celular que chegou em Fotos. O item vira o produto pelo código (o pilar, o código, a ideia e o porquê, sem IA); a criação do plano que ainda não entrou sai da fila, a mídia criada que esperava a escolha sai do Liame (a que um post, uma capa ou uma campanha ainda usa fica), e a já usada fica guardada fora de Fotos; a foto entra pela mesma edição do `edit` (a reconferência e o 422 `edicao-barrada` sem salvar, a decisão `editado`, a peça refeita e o item agendado que perde a aprovação); depois, a IA ajusta a foto em volta do produto, sem mexer nele (L1): o nível do item vira "Ajustes com IA" e a vez abre na fila (uma imagem da franquia). 409 `sem-produto-esperando`, `volta-fora-do-formato` (o item que mudou de formato pelo `edit`: a volta vale só na foto do feed e no Story, e a gaveta só informa), `prazo-da-foto` (passou da véspera do item às 14h, no fuso da loja), `criacao-em-curso` (a IA criando a mídia agora), `item-fora`, `funcao-desligada` e `plano-mudou` (o `content_hash` do calendário que a pessoa viu, conferido uma vez antes de o item mudar).',
  })
  @ApiOkResponse({ standardSchema: EditContentPlanItemResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  @ApiUnprocessableEntityResponse({ standardSchema: ProblemDetails })
  voltarAoProduto(
    @Auth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('itemId', new ParseUUIDPipe()) itemId: string,
    @Body({ schema: BackToProductContentPlanItemRequest }) body: BackToProductContentPlanItemRequest,
  ): Promise<EditContentPlanItemResponse> {
    return this.decisoes.voltarAoProduto(auth, id, itemId, body);
  }

  @Get('content/plans/:id/items/:itemId/media-create')
  @Permissao('campanhas.operar')
  @ApiOperation({
    summary: 'O que o item pode criar com IA, com a estimativa',
    description:
      '"Criar a imagem com IA" e "Criar o vídeo com IA" (A7, W15d; P52; funções `criacao_ia` e `chave_ia`): no item sem produto (fora dos pilares do produto), a imagem no feed e no Story e o vídeo no Reels. `state`: `pronto`, `desligada` (`reason`: `criacao_ia` ou `chave_ia`) ou `item_fora` (`item_fora`, `plano_fora`, `com_produto`, `pilar_do_produto`, `formato`). Cada opção é um provedor da rota da tarefa (o Google; na imagem, também a OpenAI), com o modelo, se pode criar agora (`reason`: `em_avaliacao` até os evals passarem, `sem_chave`, `chave_caiu`, `teto`) e a estimativa de cada tamanho (1K, 2K) ou duração (4, 6, 8 s em 720p), pelo preço do provedor lido em 11/12/2026 (Termos 10.2); `exact` falso quando o provedor não dá o preço por imagem (a OpenAI: o teto de uma criação). Com a mídia criada esperando "Usar esta imagem", `preview` traz a miniatura da imagem ou o próprio vídeo por um endereço de 5 minutos, só para quem vê as Fotos (ela fica fora de Fotos); com o símbolo de IA (`preview.mark`), a cópia com ele. A fonte DMS Graph (A7, W15g; P54): `graph` traz o modelo da rota do Graph, se pode pedir agora (`reason`: `em_avaliacao`, `sem_conexao`, `sem_permissao` — a ligação sem `imagens.criar` ou `videos.criar`) e se quem pede pode liberar a criação (`can_release`); nulo quando o Graph não serve a esta empresa. Sem a `chave_ia`, só o Graph aparece. A franquia do mês é lida em `GET /v1/dms-graph` (`create`). `mark_default`: o padrão de Minha marca para o símbolo. Só lê; nada chama o provedor nem o Graph.',
  })
  @ApiOkResponse({ standardSchema: ContentPlanItemMediaCreateResponse })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  opcoesDaCriacao(
    @Auth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('itemId', new ParseUUIDPipe()) itemId: string,
  ): Promise<ContentPlanItemMediaCreateResponse> {
    return this.criacoes.opcoes(auth, id, itemId);
  }

  @Post('content/plans/:id/items/:itemId/media-create')
  @HttpCode(200)
  @Permissao('campanhas.operar')
  @Auditar('plano_conteudo.criar_midia', { recurso: 'content_plan' })
  @ApiOperation({
    summary: 'Criar a imagem ou o vídeo do item com IA',
    description:
      'O pedido entra na fila do item (`ai_create.status`: `na_fila`), e o worker cria pela chave de IA da EMPRESA (A7, W15d; L1 a L6): o Criativo escreve o pedido ao gerador (conferido pelo código), o Google ou a OpenAI criam, e o Compliance da mídia criada olha a imagem (ou 6 quadros do vídeo) antes de ela chegar à pessoa; a mídia fica fora de Fotos até "Usar esta imagem" (`media-create/choice`). Com `source: graph` (A7, W15g; P54), quem cria é a franquia do DMS Graph (só o Google): a imagem na hora, o vídeo por tarefa (consultada a cada 15 s, até 10 minutos, um vídeo por empresa); a recusa do Graph (a franquia que acabou ou não cabe, a permissão, a regra) fica no item com o motivo, e a fonte nunca troca sozinha pela chave. Antes: 409 `graph-desligado`, `graph-sem-conexao`, `graph-sem-permissao` e `em-avaliacao` (a rota do Graph em rascunho). O pedido da pessoa (até 200 letras, opcional) é dado. Antes de gastar: 422 `item-sem-criacao`, 422 `tipo-fora-do-formato`, 422 `provedor-fora`, 422 `pedido-com-produto`, `pedido-texto-na-arte` ou `pedido-com-pessoa`, 409 `em-avaliacao` (a rota da tarefa ainda em rascunho), `sem-chave`, `chave-caiu`, `teto-da-chave`, 409 `criacao-em-andamento` (uma por vez), 409 `limite-de-criacoes` (3 por item, reservadas na gravação), 409 `funcao-desligada`, `chave-ia-desligada` e `plano-mudou`. `key` é gerada pela tela a cada pedido: a mesma chave de novo não conta de novo; com outras escolhas, 409 `pedido-repetido`. Na trilha, as escolhas e o tamanho do pedido, nunca o texto.',
  })
  @ApiOkResponse({ standardSchema: ContentPlanDetailResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  @ApiUnprocessableEntityResponse({ standardSchema: ProblemDetails })
  criarMidia(
    @Auth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('itemId', new ParseUUIDPipe()) itemId: string,
    @Body({ schema: CreateContentPlanItemMediaRequest }) body: CreateContentPlanItemMediaRequest,
  ): Promise<ContentPlanDetailResponse> {
    return this.criacoes.criar(auth, id, itemId, body);
  }

  @Post('content/plans/:id/items/:itemId/media-create/choice')
  @HttpCode(200)
  @Permissao('campanhas.operar')
  @Auditar('plano_conteudo.escolher_midia_criada', { recurso: 'content_plan' })
  @ApiOperation({
    summary: 'Usar a mídia criada com IA no item, ou deixar de lado',
    description:
      '"Usar esta imagem" (`new`; A7, W15d): a mídia criada e conferida entra no item pela mesma edição do `edit` (a reconferência e o 422 `edicao-barrada` sem salvar, a decisão `editado`, a peça refeita e o item agendado que perde a aprovação); o post com ela sai marcado como IA no Instagram (L3). `previous`: o item fica com a mídia de antes, e a criada sai do Liame (a não ser que um post, uma capa ou uma campanha ainda a use). A porta é a mesma da gaveta e do `mark`: 409 `sem-midia-criada` sem a mídia criada esperando a escolha, no carrossel (o fundo que o plano cria não passa pela escolha), no item fora da criação (o `state` `item_fora` do `GET`) e com a criação desligada (o `state` `desligada`); 409 `item-fora` e `funcao-desligada`; com o `content_hash` do calendário que a pessoa viu (409 `plano-mudou`).',
  })
  @ApiOkResponse({ standardSchema: EditContentPlanItemResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  @ApiUnprocessableEntityResponse({ standardSchema: ProblemDetails })
  escolherMidiaCriada(
    @Auth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('itemId', new ParseUUIDPipe()) itemId: string,
    @Body({ schema: ChooseCreatedContentPlanItemMediaRequest }) body: ChooseCreatedContentPlanItemMediaRequest,
  ): Promise<EditContentPlanItemResponse> {
    return this.criacoes.escolher(auth, id, itemId, body);
  }

  @Put('content/plans/:id/items/:itemId/media-create/mark')
  @Permissao('campanhas.operar')
  @Auditar('plano_conteudo.simbolo_de_ia', { recurso: 'content_plan' })
  @ApiOperation({
    summary: 'Tirar ou pôr o símbolo de IA na mídia criada do item',
    description:
      '"Tirar o símbolo de IA" (`mark: false`) e "Pôr o símbolo de volta" (`mark: true`; A7, W15g; D-A7-137; P54): o chip "IA" no canto da imagem ou do vídeo criados do zero (pela chave ou pela franquia do DMS Graph), nunca na foto real ajustada. Só muda qual cópia sai — o original e a cópia com o símbolo ficaram guardados na criação —, sem gastar nada. Vale só para a mídia que espera a escolha, na foto do feed, no Story e no Reels (como a gaveta mostra): depois de usada, ela não muda mais, o fundo do carrossel criado pelo plano segue o padrão de Minha marca, e o post já criado guarda o que valia quando nasceu, e a marcação de IA da rede (`is_ai_generated`) fica nos dois casos. O padrão vem de Minha marca (`/v1/brands/ai-mark`). 409 `sem-midia-criada` (pela mesma porta da gaveta e da `choice`: sem a mídia esperando, no carrossel, no item fora da criação e com a criação desligada), `simbolo-indisponivel` (a cópia com o símbolo não ficou pronta), `item-fora`, `funcao-desligada` e `plano-mudou`.',
  })
  @ApiOkResponse({ standardSchema: ContentPlanDetailResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  simboloDaMidiaCriada(
    @Auth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('itemId', new ParseUUIDPipe()) itemId: string,
    @Body({ schema: SetContentPlanItemMediaMarkRequest }) body: SetContentPlanItemMediaMarkRequest,
  ): Promise<ContentPlanDetailResponse> {
    return this.criacoes.simbolo(auth, id, itemId, body);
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

  @Post('content/plans/:id/items/:itemId/other-text')
  @HttpCode(200)
  @Permissao('campanhas.operar')
  @Auditar('plano_conteudo.outro_texto', { recurso: 'content_plan' })
  @ApiOperation({
    summary: 'Pedir outro texto para a peça de um item',
    description:
      'O Social media escreve de novo o texto da peça pronta que ainda espera a aprovação (P47; D-PC-23), pelo caminho de sempre: a peça volta à fila da semana (`piece_status` `esperando`), o pedido dela sai de Aprovações e o texto escrito à mão e a decisão sobre a peça de antes saem do item. Conta uma troca: até 20 por plano (409 `trocas-esgotadas`). Fora do calendário proposto ou aprovado, 409 `plano-nao-editavel`; o item tirado, 409 `item-fora`; o Story (sem texto), 409 `peca-sem-texto`; a peça que não está pronta esperando a aprovação, 409 `peca-nao-pronta`; a já aprovada, 409 `peca-aprovada`. Nada muda antes de todas as conferências.',
  })
  @ApiOkResponse({ standardSchema: ContentPlanDetailResponse })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  outroTexto(@Auth() auth: AuthContext, @Param('id', new ParseUUIDPipe()) id: string, @Param('itemId', new ParseUUIDPipe()) itemId: string): Promise<ContentPlanDetailResponse> {
    return this.planos.outroTexto(auth, id, itemId);
  }

  @Post('content/plans/:id/items/:itemId/swap')
  @HttpCode(200)
  @Permissao('campanhas.operar')
  @Auditar('plano_conteudo.trocar_item', { recurso: 'content_plan' })
  @ApiOperation({
    summary: 'Trocar o item pela alternativa escolhida',
    description: 'Troca o item pela alternativa escolhida (a posição dela em `alternatives`): o dia, a hora e o formato ficam, o resto vem da alternativa, e o item passa a `trocado`. A criação com IA que o plano pôs para o item de antes não entra mais sozinha: a que ainda não começou sai da fila, sem gasto (`ai_create.status` `deixada`), e a que já começou termina e espera "Usar esta imagem". O `content_hash` do calendário muda. Sem a alternativa pronta, 409 `alternativa-indisponivel`.',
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

  @Get('content/plans/:id/report')
  @Permissao('campanhas.ver')
  @ApiOperation({
    summary: 'O relatório da semana do plano de conteúdo',
    description:
      'O que funcionou e o que não funcionou em cada semana do plano (de segunda a domingo, no fuso da loja), ou só na semana pedida em `week` (a segunda-feira dela; fora do plano, 404 `semana-fora-do-plano`), calculado pelo código, sem IA (D-PC-27). Cada item aprovado que saiu no Instagram vem com o veredito (`acima` e `abaixo` com 20% ou mais de diferença, `na_media`, `sem_media` com o número sem a base, `sem_numero` com o motivo, ou `esperando`), a frase com o número, a base e a régua, e as medidas: em 48 horas e em 7 dias, e o Story antes de 24 horas, contra a conta no mesmo formato (a mediana do alcance e a média por mil alcançados do raio-x; o Story e os pedidos pelo link, pelas medidas anteriores da marca). O veredito é o da medida de 7 dias, se feita; senão, o da de 48 horas.',
  })
  @ApiOkResponse({ standardSchema: ContentPlanReportResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  relatorio(@Auth() auth: AuthContext, @Param('id', new ParseUUIDPipe()) id: string, @Query({ schema: ContentPlanReportQuery }) query: ContentPlanReportQuery): Promise<ContentPlanReportResponse> {
    return this.ajustes.relatorio(auth, id, query.week);
  }

  @Get('content/plans/:id/adjustments')
  @Permissao('campanhas.ver')
  @ApiOperation({
    summary: 'Os ajustes da semana do plano de conteúdo',
    description:
      'Os últimos 10 ajustes do plano, do mais novo ao mais antigo (D-PC-28). Toda segunda às 9h, no fuso da loja, o código aplica as regras do "o que mudar" sobre as medidas da marca (o formato abaixo da conta por 3 semanas perde espaço, a hora que rendeu mais ganha espaço, o tema que foi bem volta com outra foto) e propõe mudanças nos itens das semanas cujo lote ainda não abriu, cada uma com a regra que a puxou, o antes e o depois, e conferida pelas regras R1 a R7. Cada ajuste traz a situação (`proposto`, `aprovado`, `recusado`, `expirado` ou `sem_mudanca`), as regras com a nota de cada uma, os números que as decidiram, o mix antes e depois, o `content_hash` que vai na aprovação e até quando vale (a segunda seguinte às 9h).',
  })
  @ApiOkResponse({ standardSchema: ContentPlanAdjustmentsResponse })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  listarAjustes(@Auth() auth: AuthContext, @Param('id', new ParseUUIDPipe()) id: string): Promise<ContentPlanAdjustmentsResponse> {
    return this.ajustes.ajustes(auth, id);
  }

  @Post('content/plans/:id/adjustments/:adjustmentId/approve')
  @HttpCode(200)
  @Permissao('acoes.aprovar')
  @Auditar('plano_conteudo.aprovar_ajuste', { recurso: 'content_plan' })
  @ApiOperation({
    summary: 'Aprovar o ajuste da semana',
    description:
      'Aprova o ajuste com um clique (D-PC-28, como o calendário, D-PC-22): não publica nada nem gasta verba. A tela manda o `content_hash` do ajuste que a pessoa viu (409 `ajuste-mudou` se for outro). As mudanças entram nos itens das semanas cujo lote ainda não abriu; a que não vale mais fica de fora, com o motivo em `skipped_reason` (`item_mudou`, `semana_abriu` ou `regras`). Com a função `criacao_ia` (PC13), as mudanças entram também nas semanas com o lote aberto, nos itens cuja peça ainda não foi aprovada (só a peça do item que mudou é refeita, e o pedido dela sai de Aprovações); o item com a peça aprovada fica de fora com `peca_aprovada`. As trocas de formato mudam o mix do plano, e o hash do calendário aprovado é recalculado e registrado (`plan_hash_after`). Só o ajuste `proposto` (409 `ajuste-nao-aprovavel`) e dentro do prazo (409 `ajuste-expirado`: depois da segunda seguinte às 9h, o plano segue como estava); o calendário fora de `aprovado`, 409 `plano-nao-aprovado`; o calendário que mudou depois do ajuste, 409 `plano-mudou`. Com a função `plano_conteudo` desligada, 409 `funcao-desligada`.',
  })
  @ApiOkResponse({ standardSchema: ContentPlanAdjustment })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  aprovarAjuste(
    @Auth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('adjustmentId', new ParseUUIDPipe()) adjustmentId: string,
    @Body({ schema: ApproveContentPlanAdjustmentRequest }) body: ApproveContentPlanAdjustmentRequest,
  ): Promise<ContentPlanAdjustment> {
    return this.ajustes.aprovar(auth, id, adjustmentId, body);
  }

  @Post('content/plans/:id/adjustments/:adjustmentId/reject')
  @HttpCode(200)
  @Permissao('acoes.aprovar')
  @Auditar('plano_conteudo.recusar_ajuste', { recurso: 'content_plan' })
  @ApiOperation({
    summary: 'Recusar o ajuste da semana',
    description: 'A pessoa não quer as mudanças: o ajuste passa a `recusado` e o plano segue como está (D-PC-28). Só o ajuste `proposto`; nas outras situações, 409 `ajuste-nao-recusavel`. Com a função `plano_conteudo` desligada, 409 `funcao-desligada`.',
  })
  @ApiOkResponse({ standardSchema: ContentPlanAdjustment })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  recusarAjuste(@Auth() auth: AuthContext, @Param('id', new ParseUUIDPipe()) id: string, @Param('adjustmentId', new ParseUUIDPipe()) adjustmentId: string): Promise<ContentPlanAdjustment> {
    return this.ajustes.recusar(auth, id, adjustmentId);
  }
}
