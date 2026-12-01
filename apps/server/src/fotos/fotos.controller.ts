import {
  BringInstagramMediaRequest,
  BrandPhoto,
  BrandPhotoNotSimilarRequest,
  BrandPhotoRequestsQuery,
  BrandPhotoRequestsResponse,
  BrandPhotosQuery,
  BrandPhotosResponse,
  BrandPhotoUploadQuery,
  BrandVideoSegmentsResponse,
  BrandVideoUploadResponse,
  CreateBrandVideoRequest,
  InstagramMediaParam,
  InstagramMediaQuery,
  InstagramMediaResponse,
  LinkBrandPhotoRequest,
  ProblemDetails,
  ResourceId,
  UpdateBrandPhotoRequest,
} from '@liame/contracts';
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query, Req } from '@nestjs/common';
import {
  ApiBadGatewayResponse,
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { Auditar } from '../audit/auditar.js';
import { Auth, Permissao } from '../auth/access.js';
import type { AuthContext } from '../context/request-context.js';
import { SemTransacao } from '../context/sem-transacao.js';
import { ACAO_LIGAR_AO_PEDIDO, AProduzirService } from './a-produzir.service.js';
import { DoSeuInstagramService } from './do-seu-instagram.service.js';
import { ACAO_CAPA, ACAO_ENVIAR, ACAO_FOTO_BOA, ACAO_NAO_E_IGUAL, ACAO_VIDEO_CONCLUIR, FotosService, RECURSO } from './fotos.service.js';
import { ACAO_TRAZER_DO_INSTAGRAM, RECURSO_DO_PEDIDO } from './trazer-do-instagram.js';
import { TrazerDoInstagramService } from './trazer-do-instagram.service.js';

// Fotos dos produtos (A6, Z4; ADR-021; protótipo P20, aprovado em 21/10/2026). A tela Fotos: a lista, enviar uma foto
// (o arquivo cru no corpo, um por pedido), mudar o produto ou o que aparece nela, e apagar. Nada vai para rede
// nenhuma por aqui: o post com a foto é outro pedido, com aprovação (Z5).

const GRAVA_NO_ARMAZEM =
  'grava a foto no armazenamento de imagens (S3) depois de conferir e regravar o arquivo: o banco em transações curtas, antes e depois, e o envio do arquivo sem transação aberta';
const LE_O_VIDEO =
  'lê o cabeçalho do vídeo no armazenamento (S3) para conferir o arquivo: o banco em transações curtas, antes e depois, e a leitura sem transação aberta';
const GRAVA_A_CAPA = 'grava a capa do vídeo no armazenamento (S3) depois de conferir e regravar a imagem: o banco em transações curtas, antes e depois';

@ApiTags('fotos')
@ApiCookieAuth('liame_sessao')
@Controller('brand-photos')
export class FotosController {
  constructor(
    private readonly fotos: FotosService,
    private readonly doSeuInstagram: DoSeuInstagramService,
    private readonly aProduzir: AProduzirService,
    private readonly trazerDoInstagram: TrazerDoInstagramService,
  ) {}

  @Get()
  @Permissao('fotos.ver')
  @ApiOperation({
    summary: 'As fotos dos produtos da marca',
    description:
      'As fotos que a empresa enviou, a mais nova primeiro (até 500), com o endereço da foto e o da miniatura, assinados (valem até `urls_expire_at`, 5 minutos), e os produtos de Minha marca para o campo "Produto". Com a função `fotos` desligada para a empresa, `enabled` é `false` e a lista vem vazia. Sem o armazenamento configurado, 503 `fotos-indisponiveis`. Com a função `plano_conteudo` ligada (`quality_enabled`), cada foto traz a análise por código, sem IA (`quality`: a luz, a nitidez, os avisos `escura`, `tremida`, `pequena` e `quase_igual`, as quase iguais e a correção da pessoa) e o uso (`usage`: onde e quando saiu, o selo da medida do plano, "foi bem" ou "foi mal" e até quando descansa pela regra dos 21 dias, junto com a quase igual), e `today` é hoje no fuso da loja.',
  })
  @ApiOkResponse({ standardSchema: BrandPhotosResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiServiceUnavailableResponse({ standardSchema: ProblemDetails })
  listar(@Auth() auth: AuthContext, @Query({ schema: BrandPhotosQuery }) query: BrandPhotosQuery): Promise<BrandPhotosResponse> {
    return this.fotos.listar(auth, query.brand_id);
  }

  @Get('instagram')
  @Permissao('fotos.ver')
  @ApiOperation({
    summary: 'O que a loja já publicou no Instagram ("Do seu Instagram")',
    description:
      'As publicações mais novas (até 50) da conta do Instagram ligada à marca, com os números (visualizações, alcance, curtidas, comentários, salvamentos e compartilhamentos), a que mais rendeu primeiro. O Liame lê a conta uma vez por dia, pela rotina do worker (a conta recém-ligada, em poucos minutos); esta rota só devolve o que foi lido, sem chamar a Meta. A miniatura é a do próprio Instagram, no endereço da Meta (vale alguns dias). `situation` diz como está a leitura: `desligada` (as funções `fotos` e `videos` não estão as duas ligadas para a empresa: o resto vem vazio), `sem_conta`, `duas_contas`, `primeira_leitura`, `lido`, `sem_permissao` ou `falhou`.',
  })
  @ApiOkResponse({ standardSchema: InstagramMediaResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  doInstagram(@Auth() auth: AuthContext, @Query({ schema: InstagramMediaQuery }) query: InstagramMediaQuery): Promise<InstagramMediaResponse> {
    return this.doSeuInstagram.ler(auth, query.brand_id);
  }

  // ------------------------------------------------------------------ trazer do Instagram (PC3, parte 3; D-PC-38; P48, estado 24)

  @Post('instagram/import-all')
  @HttpCode(200)
  @Permissao('fotos.enviar')
  @Auditar(ACAO_TRAZER_DO_INSTAGRAM, { recurso: RECURSO_DO_PEDIDO })
  @ApiOperation({
    summary: '"Trazer todos os que dá": os posts do Instagram da marca para Fotos',
    description:
      'Com as funções `fotos`, `videos` e `plano_conteudo` ligadas (409 `funcao-desligada`) e uma conta do Instagram conectada à marca (409 `sem-instagram`; com duas, 409 `duas-contas`): os posts que a aba "Do seu Instagram" mostra (os 50 mais novos) que dá para trazer (`bring.status` `pode`, e os que não vieram, `nao_veio`) entram na fila, num pedido só. O Liame traz cada um em segundo plano, um de cada vez: pede o post à Meta na hora (o endereço do arquivo vence), baixa só do endereço da Meta, com o teto de 10 MB conferido enquanto chega e o tipo pelos bytes, e guarda como a foto enviada (as mesmas conferências, a cópia em JPEG com até 2.048 px, a miniatura, o mesmo prazo e o mesmo expurgo). O carrossel entra item por item; o Reels com música do Instagram (a Meta não entrega o arquivo) e o vídeo ficam de fora, com o motivo; o mesmo arquivo que já está em Fotos não entra de novo, e o post que o Liame publicou com uma foto de Fotos já está lá. A foto trazida leva a origem (o post e a data) e o resultado daquele post como o primeiro uso (a regra dos 21 dias e o "foi bem / foi mal"). Devolve a aba de agora, com a situação de cada post e as contas (`bring`). Quem só vê Fotos recebe 403.',
  })
  @ApiOkResponse({ standardSchema: InstagramMediaResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  trazerTodosDoInstagram(@Auth() auth: AuthContext, @Body({ schema: BringInstagramMediaRequest }) body: BringInstagramMediaRequest): Promise<InstagramMediaResponse> {
    return this.trazerDoInstagram.trazerTodos(auth, body.brand_id);
  }

  @Post('instagram/:mediaId/import')
  @HttpCode(200)
  @Permissao('fotos.enviar')
  @Auditar(ACAO_TRAZER_DO_INSTAGRAM, { recurso: RECURSO_DO_PEDIDO })
  @ApiOperation({
    summary: '"Trazer para Fotos": um post do Instagram da marca',
    description:
      'As mesmas funções e a mesma conta de "Trazer todos os que dá" (409 `funcao-desligada`, `sem-instagram`, `duas-contas`). O post é um dos que a leitura de "Do seu Instagram" guardou (404 `publicacao-nao-encontrada`). Entra na fila na frente dos de "todos os que dá", e o Liame o traz em segundo plano, com as mesmas regras. Pedir de novo o que já está na fila devolve o mesmo; o que já está em Fotos (o trazido, o mesmo arquivo ou o post que o Liame publicou com uma foto de Fotos) responde 409 `ja-em-fotos`; o que não dá (o Reels com música do Instagram, o vídeo, o post em que nenhum item dá), 409 `nao-da-para-trazer`. O que não veio pode ser pedido de novo, e o post trazido cujas fotos foram apagadas de Fotos também. Devolve a aba de agora. Quem só vê Fotos recebe 403.',
  })
  @ApiOkResponse({ standardSchema: InstagramMediaResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  trazerDoInstagramUm(
    @Auth() auth: AuthContext,
    @Param('mediaId', { schema: InstagramMediaParam }) mediaId: string,
    @Body({ schema: BringInstagramMediaRequest }) body: BringInstagramMediaRequest,
  ): Promise<InstagramMediaResponse> {
    return this.trazerDoInstagram.trazer(auth, body.brand_id, mediaId);
  }

  // ------------------------------------------------------------------ "A produzir" (PC3, parte 2; D-PC-39; P48, estado 25)

  @Get('to-produce')
  @Permissao('fotos.ver')
  @ApiOperation({
    summary: '"A produzir": as fotos e os vídeos que o plano de conteúdo precisa',
    description:
      'Com a função `plano_conteudo` ligada (`enabled`; desligada, a lista vem vazia): os pedidos abertos da marca, o prazo mais perto primeiro. Cada pedido é um item do calendário aprovado com a "Foto a produzir" que ainda espera a mídia (D-PC-24): o id é o do item, com o que mostrar (`what`), se é foto ou vídeo (`media`), o prazo (`due_at`: o começo do dia do lote, 5 dias antes da semana, ou, na semana da aprovação, a véspera do item às 14h), o item (o dia, a hora, o formato, a ideia e o porquê) e a situação da peça. O pedido sai da lista quando a foto é ligada, quando o item sai do plano (ou o plano sai de `aprovado`), quando a peça da semana é feita sem ela e quando a hora do item passa. `can_link` diz se quem pede pode ligar a foto (`fotos.enviar` e `campanhas.operar`).',
  })
  @ApiOkResponse({ standardSchema: BrandPhotoRequestsResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  aProduzirDaMarca(@Auth() auth: AuthContext, @Query({ schema: BrandPhotoRequestsQuery }) query: BrandPhotoRequestsQuery): Promise<BrandPhotoRequestsResponse> {
    return this.aProduzir.listar(auth, query.brand_id);
  }

  @Post('to-produce/:id/photo')
  @HttpCode(200)
  @Permissao('fotos.enviar', 'campanhas.operar')
  @Auditar(ACAO_LIGAR_AO_PEDIDO, { recurso: 'content_plan_item' })
  @ApiOperation({
    summary: 'Ligar uma foto de Fotos a um pedido de "A produzir"',
    description:
      'A foto (no Reels, o vídeo) pronta de Fotos vai para o item do plano que a pediu, e a peça da semana passa a usá-la (a que esperava a foto volta para a fila na hora e entra no lote depois, sozinha; D-PC-25). Pede as duas permissões: mudar Fotos (`fotos.enviar`) e mexer no plano (`campanhas.operar`). As mesmas regras de "Marcar a foto que chegou" no calendário: o calendário aprovado (409 `plano-nao-aprovado`), o item nele (409 `item-fora`) e sem a foto de Fotos (409 `item-com-foto`), a peça ainda por fazer (409 `peca-ja-feita`), a hora do item ainda por vir (409 `pedido-vencido`), sem outra foto ligada (409 `pedido-atendido`); a foto pronta da marca (422 `foto-fora-da-marca`), que serve ao formato (422 `foto-nao-serve`), já conferida na entrada (409 `foto-conferindo`, por alguns segundos depois do envio) e livre pela regra dos 21 dias no dia do item, ela e a quase igual dela (409 `foto-descansando`, com o dia e a foto que a prendem). A foto com aviso de luz, nitidez ou tamanho, ou que foi mal, pode ser ligada: o plano não a escolhe sozinho, a pessoa pode. Ligar de novo a mesma foto, com a peça ainda por fazer, devolve o mesmo. O pedido que não existe (ou de outra empresa) responde 404 `pedido-nao-encontrado`. Devolve a lista de agora. Com a função `plano_conteudo` desligada, 409 `funcao-desligada`.',
  })
  @ApiOkResponse({ standardSchema: BrandPhotoRequestsResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  @ApiUnprocessableEntityResponse({ standardSchema: ProblemDetails })
  ligarAoPedido(
    @Auth() auth: AuthContext,
    @Param('id', { schema: ResourceId }) id: string,
    @Body({ schema: LinkBrandPhotoRequest }) body: LinkBrandPhotoRequest,
  ): Promise<BrandPhotoRequestsResponse> {
    return this.aProduzir.ligar(auth, id, body.photo_id);
  }

  @Post()
  @HttpCode(201)
  @Permissao('fotos.enviar')
  @SemTransacao(GRAVA_NO_ARMAZEM)
  @Auditar(ACAO_ENVIAR, { manual: true, recurso: RECURSO })
  @ApiConsumes('image/jpeg', 'image/png', 'image/webp')
  @ApiBody({ description: 'O arquivo da foto, cru (até 10 MB).', schema: { type: 'string', format: 'binary' } })
  @ApiOperation({
    summary: 'Enviar uma foto',
    description:
      'Uma foto por pedido, com o arquivo cru no corpo. O tipo é lido do conteúdo: só JPEG, PNG ou WebP (422 `foto-formato`; a foto em HEIC, do iPhone, 422 `foto-heic`). Até 10 MB (413 `grande-demais`); o lado menor com 600 px ou mais (422 `foto-pequena`) e o lado maior até 10.000 px (422 `foto-grande-demais`); o arquivo que não abre, 422 `foto-nao-abre`. A mesma foto não entra duas vezes na marca (409 `foto-repetida`). O Liame guarda uma cópia regravada em JPEG, com o lado maior em até 2.048 px e sem os dados do celular, e a miniatura; o nome do arquivo não é guardado. Precisa da função `fotos` ligada (409 `funcao-desligada`). O armazenamento que falha responde 502 `foto-nao-guardada`, e o que não está configurado, 503 `fotos-indisponiveis`.',
  })
  @ApiCreatedResponse({ standardSchema: BrandPhoto })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  @ApiPayloadTooLargeResponse({ standardSchema: ProblemDetails })
  @ApiUnprocessableEntityResponse({ standardSchema: ProblemDetails })
  @ApiBadGatewayResponse({ standardSchema: ProblemDetails })
  @ApiServiceUnavailableResponse({ standardSchema: ProblemDetails })
  enviar(@Auth() auth: AuthContext, @Query({ schema: BrandPhotoUploadQuery }) query: BrandPhotoUploadQuery, @Req() req: { body?: unknown }): Promise<BrandPhoto> {
    return this.fotos.enviar(auth, query.brand_id, req.body);
  }

  // ------------------------------------------------------------------ o vídeo (A6 · Z10, parte 1; P37)

  @Post('videos')
  @HttpCode(201)
  @Permissao('fotos.enviar')
  @Auditar('fotos.video_pedir', { recurso: RECURSO })
  @ApiOperation({
    summary: 'Pedir o envio de um vídeo',
    description:
      'Com as funções `fotos` e `videos` ligadas (409 `funcao-desligada`): guarda o pedido e devolve o endereço de envio direto ao armazenamento, que vale 10 minutos. O navegador manda o arquivo (MP4 ou MOV, até 300 MB, com exatamente os `bytes` do pedido: o tipo e o tamanho entram na assinatura, e o armazenamento recusa outro) com o método e o `content-type` da resposta, sem passar pelo servidor do Liame, e depois pede a conferência (`POST /v1/brand-photos/{id}/video`). O envio que não for concluído sai sozinho em até 2 horas. Sem o armazenamento na nuvem, 503 `videos-indisponiveis`.',
  })
  @ApiCreatedResponse({ standardSchema: BrandVideoUploadResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  @ApiServiceUnavailableResponse({ standardSchema: ProblemDetails })
  pedirEnvioDeVideo(@Auth() auth: AuthContext, @Body({ schema: CreateBrandVideoRequest }) body: CreateBrandVideoRequest): Promise<BrandVideoUploadResponse> {
    return this.fotos.pedirEnvioDeVideo(auth, body);
  }

  @Post(':id/video')
  @HttpCode(200)
  @Permissao('fotos.enviar')
  @SemTransacao(LE_O_VIDEO)
  @Auditar(ACAO_VIDEO_CONCLUIR, { manual: true, recurso: RECURSO })
  @ApiOperation({
    summary: 'Conferir o vídeo enviado',
    description:
      'Confere o vídeo que chegou ao armazenamento pelo cabeçalho do arquivo, sem baixá-lo inteiro: até 300 MB (422 `video-grande-demais`), MP4 ou MOV que abre (422 `video-nao-abre`), H.264 ou HEVC com o som em AAC (422 `video-codec`), de 3 a 90 segundos (422 `video-curto`, `video-longo`) e até o 4K, 4.096 px no lado maior (422 `video-resolucao`; a redução para os 1.920 px do Reels é feita quando o vídeo vai à Meta). Recusado, o vídeo sai da lista. Pronto, devolve o vídeo como a lista mostra; pedir de novo o que já ficou pronto devolve o mesmo. O arquivo que ainda não chegou responde 409 `video-nao-chegou`; a leitura que falha, 502 `video-nao-conferido`.',
  })
  @ApiOkResponse({ standardSchema: BrandPhoto })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  @ApiUnprocessableEntityResponse({ standardSchema: ProblemDetails })
  @ApiBadGatewayResponse({ standardSchema: ProblemDetails })
  @ApiServiceUnavailableResponse({ standardSchema: ProblemDetails })
  concluirVideo(@Auth() auth: AuthContext, @Param('id', { schema: ResourceId }) id: string): Promise<BrandPhoto> {
    return this.fotos.concluirVideo(auth, id);
  }

  @Put(':id/cover')
  @HttpCode(200)
  @Permissao('fotos.enviar')
  @SemTransacao(GRAVA_A_CAPA)
  @Auditar(ACAO_CAPA, { manual: true, recurso: RECURSO })
  @ApiConsumes('image/jpeg', 'image/png', 'image/webp')
  @ApiBody({ description: 'A imagem da capa (um quadro do vídeo), crua.', schema: { type: 'string', format: 'binary' } })
  @ApiOperation({
    summary: 'Gravar a capa do vídeo',
    description:
      'Um quadro do próprio vídeo (D-A6-70), que a tela tira e manda como imagem (JPEG, PNG ou WebP, até 10 MB): vira a miniatura da grade. Só no vídeo pronto (404 `foto-nao-encontrada`). A imagem que não abre responde 422.',
  })
  @ApiOkResponse({ standardSchema: BrandPhoto })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  @ApiPayloadTooLargeResponse({ standardSchema: ProblemDetails })
  @ApiUnprocessableEntityResponse({ standardSchema: ProblemDetails })
  @ApiBadGatewayResponse({ standardSchema: ProblemDetails })
  @ApiServiceUnavailableResponse({ standardSchema: ProblemDetails })
  gravarCapa(@Auth() auth: AuthContext, @Param('id', { schema: ResourceId }) id: string, @Req() req: { body?: unknown }): Promise<BrandPhoto> {
    return this.fotos.gravarCapa(auth, id, req.body);
  }

  @Patch(':id')
  @Permissao('fotos.enviar')
  @Auditar('fotos.editar', { recurso: RECURSO })
  @ApiOperation({
    summary: 'Mudar o produto ou o que aparece na foto',
    description:
      'O produto é um dos de Minha marca, como está escrito lá (422 `produto-fora-da-marca`), ou `null` para "Sem produto"; o que aparece na foto, até 120 letras. Precisa da função `fotos` ligada (409 `funcao-desligada`).',
  })
  @ApiOkResponse({ standardSchema: BrandPhoto })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  @ApiUnprocessableEntityResponse({ standardSchema: ProblemDetails })
  @ApiServiceUnavailableResponse({ standardSchema: ProblemDetails })
  atualizar(
    @Auth() auth: AuthContext,
    @Param('id', { schema: ResourceId }) id: string,
    @Body({ schema: UpdateBrandPhotoRequest }) body: UpdateBrandPhotoRequest,
  ): Promise<BrandPhoto> {
    return this.fotos.atualizar(auth, id, body);
  }

  // ------------------------------------------------------------------ a biblioteca por código (PC3, parte 1; D-PC-36 e D-PC-37)

  @Post(':id/not-similar')
  @HttpCode(200)
  @Permissao('fotos.enviar')
  @Auditar(ACAO_NAO_E_IGUAL, { recurso: RECURSO })
  @ApiOperation({
    summary: '"Não é igual": a foto quase igual é outra',
    description:
      'Com a função `plano_conteudo` ligada (409 `funcao-desligada`): a pessoa diz que a foto `other_id`, que o Liame achou quase igual a esta (a impressão digital da imagem), é outra foto. O par sai do aviso das duas e do grupo das quase iguais (o plano de conteúdo deixa de fazê-las descansar juntas), e a análise de novo não o refaz: a correção da pessoa vence. Só um par que existe (404 `par-nao-encontrado`); marcar de novo devolve a mesma foto. Devolve a foto como a lista mostra.',
  })
  @ApiOkResponse({ standardSchema: BrandPhoto })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  @ApiServiceUnavailableResponse({ standardSchema: ProblemDetails })
  naoEIgual(
    @Auth() auth: AuthContext,
    @Param('id', { schema: ResourceId }) id: string,
    @Body({ schema: BrandPhotoNotSimilarRequest }) body: BrandPhotoNotSimilarRequest,
  ): Promise<BrandPhoto> {
    return this.fotos.naoEIgual(auth, id, body.other_id);
  }

  @Post(':id/looks-good')
  @HttpCode(200)
  @Permissao('fotos.enviar')
  @Auditar(ACAO_FOTO_BOA, { recurso: RECURSO })
  @ApiOperation({
    summary: '"A foto está boa": tirar os avisos de luz, nitidez e tamanho',
    description:
      'Com a função `plano_conteudo` ligada (409 `funcao-desligada`): a pessoa diz que a foto está boa, e os avisos da qualidade dela (escura, tremida, pequena para o Instagram) saem, sem voltar com a análise de novo: a correção da pessoa vence. Só na foto com um desses avisos (409 `sem-aviso`); marcar de novo devolve a mesma foto. O aviso de quase igual não muda (é o "não é igual"). Devolve a foto como a lista mostra.',
  })
  @ApiOkResponse({ standardSchema: BrandPhoto })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  @ApiServiceUnavailableResponse({ standardSchema: ProblemDetails })
  estaBoa(@Auth() auth: AuthContext, @Param('id', { schema: ResourceId }) id: string): Promise<BrandPhoto> {
    return this.fotos.estaBoa(auth, id);
  }

  // ------------------------------------------------------------------ os trechos do vídeo (PC3, parte 4; P48, estado `fotos-video`)

  @Get(':id/segments')
  @Permissao('fotos.ver')
  @ApiOperation({
    summary: 'Os trechos de um vídeo de Fotos, pela troca de cena e pelo som',
    description:
      'Cada vídeo de Fotos é lido uma vez em segundo plano pelo serviço de montagem do Liame (o ffmpeg, sem IA): os trechos marcados pela troca de cena (de 1 a 12 s; o longo se divide; até 100), o som de cada um (`forte`, `medio`, `baixo` ou `sem_som`, pela força em dBFS) e o movimento (a parte da imagem que muda a cada 0,2 s, de 0 a 100; "Mais movimento" a partir de 70), com a miniatura de um quadro do meio de cada trecho (assinada: vale até `urls_expire_at`, 5 minutos). `status`: `desligada` (as funções `fotos` ou `plano_conteudo` desligadas para a empresa: o resto vem vazio), `lendo` (na fila; a tela lê de novo), `pronto` ou `falhou` (com o motivo em `reason`). Só o vídeo que está em Fotos (a foto, e o que não existe, 404 `foto-nao-encontrada`). Sem o armazenamento configurado, 503 `fotos-indisponiveis`.',
  })
  @ApiOkResponse({ standardSchema: BrandVideoSegmentsResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiServiceUnavailableResponse({ standardSchema: ProblemDetails })
  trechos(@Auth() auth: AuthContext, @Param('id', { schema: ResourceId }) id: string): Promise<BrandVideoSegmentsResponse> {
    return this.fotos.trechos(auth, id);
  }

  @Delete(':id')
  @HttpCode(204)
  @Permissao('fotos.enviar')
  @Auditar('fotos.apagar', { recurso: RECURSO })
  @ApiOperation({
    summary: 'Apagar a foto',
    description:
      'A foto sai da lista na hora; o arquivo sai do armazenamento logo depois, pela rotina do Liame, e só então o registro. O que já foi publicado nas redes não muda. Vale também com a função desligada.',
  })
  @ApiNoContentResponse()
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  apagar(@Auth() auth: AuthContext, @Param('id', { schema: ResourceId }) id: string): Promise<void> {
    return this.fotos.apagar(auth, id);
  }
}
