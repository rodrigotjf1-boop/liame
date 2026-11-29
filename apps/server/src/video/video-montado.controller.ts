import {
  CreateVideoMontageRequest,
  ProblemDetails,
  ResourceId,
  VideoMontageListQuery,
  VideoMontageListResponse,
  VideoMontageResponse,
  VideoTextsRequest,
  VideoTextsResponse,
} from '@liame/contracts';
import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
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
import { Auditar, SemAuditoria } from '../audit/auditar.js';
import { Auth, Permissao } from '../auth/access.js';
import type { AuthContext } from '../context/request-context.js';
import { SemTransacao } from '../context/sem-transacao.js';
import { VideoMontadoService } from './video-montado.service.js';

// O vídeo montado pelo Liame (A6 · Z15, parte 2a; P43 aprovado em 11/11/2026; D-A6-133 a D-A6-138): os pedidos e a
// fila. A montagem em si é do serviço `liame-render` (parte 2b); a tela "Montar um vídeo", em Fotos, vem na parte 4.

@ApiTags('video-montado')
@ApiCookieAuth('liame_sessao')
@Controller('video-montages')
export class VideoMontadoController {
  constructor(private readonly videos: VideoMontadoService) {}

  @Get()
  @Permissao('fotos.ver')
  @ApiOperation({
    summary: 'Os vídeos montados da marca',
    description:
      'Os pedidos mais recentes da marca (até 20), cada um com a situação (`na_fila`, `montando`, `pronto`, `nao_deu` com o porquê), o andamento e, na fila, quantos vídeos estão na frente (de todas as marcas: o serviço de montagem faz um por vez); se a função `video_montado` está ligada; quantos vídeos de hoje contam no limite (10 por marca; o que não deu não conta) e quando o limite volta; se Minha marca tem a logo do restaurante; e as cores da marca que os modelos usam agora (`colors`: as da identidade visual confirmada em Minha marca, com a função `plano_conteudo` ligada, as letras na tinta legível que a identidade mandou; nulas, as cores de hoje do Liame). A prévia da tela usa estas cores; o serviço de montagem lê de novo, pela mesma regra, na hora de montar.',
  })
  @ApiOkResponse({ standardSchema: VideoMontageListResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  lista(@Auth() auth: AuthContext, @Query({ schema: VideoMontageListQuery }) query: VideoMontageListQuery): Promise<VideoMontageListResponse> {
    return this.videos.lista(auth, query.brand_id);
  }

  @Post()
  @HttpCode(201)
  @Permissao('fotos.enviar')
  @Auditar('video_montado.pedir', { recurso: 'video_montage' })
  @ApiOperation({
    summary: 'Pedir um vídeo montado',
    description:
      'Confere o pedido e o põe na fila: o modelo (`destaque`, uma foto; `combo`, de 2 a 4 fotos; `novidade`, uma foto ou um vídeo), as fotos ou o vídeo prontos de Fotos desta marca, na ordem (o vídeo montado não entra de novo), o formato, a duração (6, 10 ou 15 segundos; o vídeo precisa ter pelo menos ela), os textos (título até 40, linha do preço até 24, só nos modelos com preço, e chamada até 30), a logo de Minha marca e o som (o original só com o vídeo que tem som). Os textos passam pelo Compliance, como nas peças: o preço só o de uma oferta em vigor em Minha marca, as regras do Liame e o que a marca não diz (422 `texto-barrado`, com cada trecho). Precisa da função `video_montado` (409 `funcao-desligada`). Recusas (422): `midia-repetida`, `midias-do-modelo`, `preco-no-modelo`, `midia-fora-das-fotos`, `midia-montada`, `video-no-modelo`, `som-sem-video`, `video-curto`, `video-sem-som`, `sem-logo`, `texto-barrado`. Conflito (409): `limite-do-dia`.',
  })
  @ApiCreatedResponse({ standardSchema: VideoMontageResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  @ApiUnprocessableEntityResponse({ standardSchema: ProblemDetails })
  criar(@Auth() auth: AuthContext, @Body({ schema: CreateVideoMontageRequest }) body: CreateVideoMontageRequest): Promise<VideoMontageResponse> {
    return this.videos.criar(auth, body);
  }

  @Post('texts')
  @HttpCode(200)
  @Permissao('fotos.enviar')
  @SemTransacao('espera o Social media (um modelo de IA) por segundos: a leitura e o registro do uso abrem transações curtas')
  @SemAuditoria('pedir os textos não muda dado da empresa; cada chamada à IA fica em ai_usage, e a proposta barrada conta em Sua equipe')
  @ApiOperation({
    summary: 'Pedir os textos do vídeo ao Social media',
    description:
      'O Social media propõe o título, a linha do preço (só nos modelos com preço, e só o preço de uma oferta em vigor em Minha marca, que vem em `offer`) e a chamada, a partir do produto e da descrição das fotos ou do vídeo escolhidos. A proposta passa pelo Compliance antes de voltar (as regras do Liame e o que a marca não diz). Sem a IA, `origin` é `sem_ia`, com o motivo (`funcionario_desligado`, `ia_desligada`, `sem-rota`, `teto` com `retry_at`, `limite-usuario`, `travada`, `parada`, `indisponivel`, `entrada-grande`, `formato`, `barrado`), e a pessoa escreve os textos. Nada é gravado além do uso da IA. Precisa da função `video_montado` (409 `funcao-desligada`); as fotos de outra marca, apagadas ou montadas, 422 `midia-fora-das-fotos`.',
  })
  @ApiOkResponse({ standardSchema: VideoTextsResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  @ApiUnprocessableEntityResponse({ standardSchema: ProblemDetails })
  textos(@Auth() auth: AuthContext, @Body({ schema: VideoTextsRequest }) body: VideoTextsRequest): Promise<VideoTextsResponse> {
    return this.videos.textos(auth, body);
  }

  @Get(':id')
  @Permissao('fotos.ver')
  @ApiOperation({ summary: 'Um vídeo montado', description: 'O pedido, a situação, o andamento e, na fila, quantos estão na frente. O de outra empresa, ou que não existe, 404.' })
  @ApiOkResponse({ standardSchema: VideoMontageResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  obter(@Auth() auth: AuthContext, @Param('id', { schema: ResourceId }) id: string): Promise<VideoMontageResponse> {
    return this.videos.obter(auth, id);
  }
}
