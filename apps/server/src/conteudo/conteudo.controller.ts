import {
  ContentDatesQuery,
  ContentDatesResponse,
  ContentInstagramXrayImagesQuery,
  ContentInstagramXrayImagesResponse,
  ContentInstagramXrayQuery,
  ContentInstagramXrayResponse,
  ContentProductsQuery,
  ContentProductsResponse,
  ContentStyleBrandRequest,
  ContentStyleQuery,
  ContentStyleResponse,
  EnableContentStyleRequest,
  ProblemDetails,
} from '@liame/contracts';
import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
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
import { Auditar } from '../audit/auditar.js';
import { Auth, Permissao } from '../auth/access.js';
import type { AuthContext } from '../context/request-context.js';
import { SemTransacao } from '../context/sem-transacao.js';
import { ConteudoService } from './conteudo.service.js';
import { EstiloDasMiniaturasService } from './estilo.service.js';

// O plano de conteúdo (`docs/plano-conteudo.md`, aprovado pelo dono em 28/11/2026). A PC4 não tem tela nova: as rotas
// alimentam o plano do Estrategista (PC5) e as telas dos protótipos P47 e P48. A função `plano_conteudo` nasce desligada.

@ApiTags('conteudo')
@ApiCookieAuth('liame_sessao')
@Controller()
export class ConteudoController {
  constructor(
    private readonly conteudo: ConteudoService,
    private readonly estilo: EstiloDasMiniaturasService,
  ) {}

  @Get('content/products')
  @Permissao('dossie.ver')
  @ApiOperation({
    summary: 'Os produtos do cardápio para o conteúdo',
    description:
      'O ranking dos produtos do cardápio do Regem nas 4 semanas completas até ontem (no fuso da loja), contra as 4 semanas antes, agrupado pelo código do produto do Regem (cada canal escreve o mesmo produto de um jeito; o item sem código fica fora, só na contagem de `without_code`): os pedidos, a quantidade, a receita dos itens, a tendência, a margem (só com o custo do Regem, maior que zero, em todas as linhas), onde a marca já mostrou o produto (as legendas do Instagram; as fotos de Fotos só como informação) e os destaques (`vende_bem_nunca_apareceu`, `margem_boa_pouca_venda`, `subindo`). Só leitura. Com a função `plano_conteudo` desligada, sem o Regem ou sem `vendas.ver`, `availability.status` diz o motivo e `ranking` vem nulo.',
  })
  @ApiOkResponse({ standardSchema: ContentProductsResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  produtos(@Auth() auth: AuthContext, @Query({ schema: ContentProductsQuery }) query: ContentProductsQuery): Promise<ContentProductsResponse> {
    return this.conteudo.produtos(auth, query.brand_id, query.unit_id);
  }

  @Get('content/dates')
  @Permissao('dossie.ver')
  @SemTransacao('chama o Pulso (até 8 segundos por tentativa): a marca, a função, a loja, o calendário e os nomes do cardápio numa transação curta, e o Pulso depois, sem transação aberta; não grava nada')
  @ApiOperation({
    summary: 'As datas e as tendências do período',
    description:
      'As datas do período (até 62 dias; sem `from`, hoje no fuso da loja; sem `to`, 30 dias depois) para o plano de conteúdo: o calendário comercial do Liame (feriados nacionais e datas do varejo, cada uma com a lei ou a regra) e, com o Liame ligado ao Pulso (o produto da DMS que lê as fontes públicas brasileiras), os eventos do município da loja no mapa: feriados e pontos facultativos do estado e da cidade, os dias de comida (com `menu_match` quando o tema aparece no cardápio da marca), os jogos, as estreias e o dinheiro no bolso, sem repetir o que o Liame já tem; e os assuntos em alta no Brasil e no estado (só com manchete de portal brasileiro: título, endereço e fonte). O Pulso recebe só o código do município. `pulse_status`: `em_dia`, `desligado`, `sem_municipio` ou `falhou` (as datas do Liame valem do mesmo jeito). Com a função `plano_conteudo` desligada, `availability.status` é `desligado_pela_liame` e as listas vêm vazias.',
  })
  @ApiOkResponse({ standardSchema: ContentDatesResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiUnprocessableEntityResponse({ standardSchema: ProblemDetails })
  datas(@Auth() auth: AuthContext, @Query({ schema: ContentDatesQuery }) query: ContentDatesQuery): Promise<ContentDatesResponse> {
    return this.conteudo.datas(auth, query);
  }

  @Get('content/instagram-xray')
  @Permissao('dossie.ver')
  @ApiOperation({
    summary: 'O raio-x do Instagram da marca',
    description:
      'O raio-x por código, sem IA (plano de conteúdo, PC1; seção 5.1), das publicações que a leitura de "Do seu Instagram" guarda (até 300 ou 12 meses com a função `plano_conteudo`): a cobertura da leitura; cada formato com a média e a mediana do alcance, as visualizações e os envios, salvos e comentários por mil alcançados (`test` com menos de 5 posts); o "quando" (dia da semana × faixa de hora no fuso da loja, os dias sem post e o espaço entre posts); os 5 melhores e os 5 piores por envios e salvos por alcance; as 4 semanas contra as 4 antes, com os posts que ainda estão contando (48 horas); e as legendas (tamanho, pergunta, chamada para a ação e hashtags). Com `vendas.ver` e o Regem ligado, os pedidos da loja por hora. Com a função desligada, sem a conta do Instagram ou com duas, `availability.status` diz o motivo e o raio-x vem nulo.',
  })
  @ApiOkResponse({ standardSchema: ContentInstagramXrayResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  raioX(@Auth() auth: AuthContext, @Query({ schema: ContentInstagramXrayQuery }) query: ContentInstagramXrayQuery): Promise<ContentInstagramXrayResponse> {
    return this.conteudo.raioXDoInstagram(auth, query.brand_id);
  }

  @Get('content/instagram-xray/images')
  @Permissao('dossie.ver')
  @ApiOperation({
    summary: 'O raio-x das imagens do Instagram da marca',
    description:
      'O raio-x das imagens por código, sem IA (plano de conteúdo, PC2, parte 1; seção 5.2 e 5.4; D-PC-7 e D-PC-32), das publicações que a leitura de "Do seu Instagram" guarda: o worker baixa a miniatura de cada uma só do endereço da Meta, calcula e descarta (a imagem e o texto lido não são guardados). `reading`: a situação (`na_fila`, `lendo`, `pronta`, `falhou` ou `sem_publicacoes`), quantas lidas, quantas falharam (com o motivo) e quantas esperam, a última leitura e a medida de cada imagem no worker (o tempo e a memória). `images`: a paleta da marca (as 5 ou 6 cores que mais se repetem, com o código e o peso), os modelos que se repetem (o mapa de cores e o lugar do texto na arte; e a mesma imagem de novo, pelo pHash), com quantos posts, a mediana do alcance e a nota, o texto na arte (com texto, mais de um terço, com preço escrito, e o alcance de cada grupo contra a conta) e, com a leitura pronta, a identidade proposta (as cores por papel e o contraste de cada par que o modelo usa, 4,5:1; só a proposta, sem confirmar). Com a função `plano_conteudo` desligada, sem a conta do Instagram ou com duas, `availability.status` diz o motivo e o resto vem nulo.',
  })
  @ApiOkResponse({ standardSchema: ContentInstagramXrayImagesResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  imagensDoRaioX(@Auth() auth: AuthContext, @Query({ schema: ContentInstagramXrayImagesQuery }) query: ContentInstagramXrayImagesQuery): Promise<ContentInstagramXrayImagesResponse> {
    return this.conteudo.imagensDoRaioX(auth, query.brand_id);
  }

  @Get('content/instagram-xray/style')
  @Permissao('dossie.ver')
  @ApiOperation({
    summary: 'A descrição do estilo da marca com IA',
    description:
      'A descrição do estilo da marca pelas miniaturas dos posts, com IA (plano de conteúdo, PC2, parte 4; seção 5.3; D-PC-7 e D-PC-33), desligada por padrão e com o preço ao lado: `enabled`, a situação da leitura (`situation`: `desligada`, `na_fila`, `lendo`, `pronta`, `nao_liberada` quando a leitura ainda não foi liberada pelo Liame, sem custo, `esperando` ou `falhou`, com o motivo em `reason`), quando o Liame olha de novo (`next_at`: a releitura dos 30 dias, a leitura pedida ou a próxima tentativa) e quando "Ler de novo" libera (`read_again_from`, uma vez por semana). O preço: o estimado de uma leitura, no máximo (`estimate`: o maior pedido possível, com as 30 miniaturas, pela tabela de preço do Liame, pelo modelo da rota ou, sem rota, pelo mais caro da tabela), o medido (`measured`: a média das leituras desta empresa em 90 dias) e o custo da última leitura desta marca (`last_reading`). A descrição pronta (`description`): o estilo das fotos (luz, enquadramento, close do produto, pessoas e ambiente), os temas com a frequência em palavras, o tom das legendas e o jeito da marca, cada item com os posts que o mostram, pelo endereço no Instagram (a imagem não é guardada). A IA não dá número: os números são os do raio-x. `can_edit`: o Dono e o Administrador ligam e desligam.',
  })
  @ApiOkResponse({ standardSchema: ContentStyleResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  estiloComIa(@Auth() auth: AuthContext, @Query({ schema: ContentStyleQuery }) query: ContentStyleQuery): Promise<ContentStyleResponse> {
    return this.estilo.ver(auth, query.brand_id);
  }

  @Post('content/instagram-xray/style/enable')
  @HttpCode(200)
  @Permissao('dossie.editar')
  @Auditar('conteudo.estilo_ligar', { recurso: 'instagram_style_description' })
  @ApiOperation({
    summary: 'Ligar a descrição do estilo com IA',
    description:
      'O Dono ou o Administrador liga a descrição na marca, depois de ver o preço (D-PC-33): a leitura das miniaturas vai para a fila agora, ou, se a última leitura pedida foi há menos de uma semana, quando a semana fecha. Sem a rota de modelo da tarefa, a leitura fica `nao_liberada`, sem custo, e sai sozinha quando o Liame a liberar. `seen_estimate_usd_micros` é o preço que a pessoa viu, guardado na auditoria com o que o servidor calcula. Já ligada, nada muda. Com a função `plano_conteudo` desligada, 409 `funcao-desligada`.',
  })
  @ApiOkResponse({ standardSchema: ContentStyleResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  ligarEstilo(@Auth() auth: AuthContext, @Body({ schema: EnableContentStyleRequest }) body: EnableContentStyleRequest): Promise<ContentStyleResponse> {
    return this.estilo.ligar(auth, body);
  }

  @Post('content/instagram-xray/style/disable')
  @HttpCode(200)
  @Permissao('dossie.editar')
  @Auditar('conteudo.estilo_desligar', { recurso: 'instagram_style_description' })
  @ApiOperation({
    summary: 'Desligar a descrição do estilo com IA',
    description:
      'Desliga a descrição na marca (D-PC-33): a descrição e as miniaturas lidas saem, e a identidade proposta que trazia as observações da IA é refeita sem elas. O que já foi confirmado em Minha marca continua. Já desligada, nada muda.',
  })
  @ApiOkResponse({ standardSchema: ContentStyleResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  desligarEstilo(@Auth() auth: AuthContext, @Body({ schema: ContentStyleBrandRequest }) body: ContentStyleBrandRequest): Promise<ContentStyleResponse> {
    return this.estilo.desligar(auth, body.brand_id);
  }

  @Post('content/instagram-xray/style/read-again')
  @HttpCode(200)
  @Permissao('dossie.editar')
  @Auditar('conteudo.estilo_ler_de_novo', { recurso: 'instagram_style_description' })
  @ApiOperation({
    summary: 'Ler as miniaturas de novo',
    description:
      '"Ler de novo" (D-PC-33): põe a leitura na fila agora, com a descrição pronta ou depois de uma leitura que falhou, uma vez por semana, contada da última leitura pedida (ao ligar ou aqui). Antes do prazo, 409 `ler-de-novo-depois`, com a data em que libera; com a leitura já a caminho, 409 `leitura-em-andamento`; desligada, 409 `descricao-desligada`; com a função `plano_conteudo` desligada, 409 `funcao-desligada`.',
  })
  @ApiOkResponse({ standardSchema: ContentStyleResponse })
  @ApiBadRequestResponse({ standardSchema: ProblemDetails })
  @ApiForbiddenResponse({ standardSchema: ProblemDetails })
  @ApiNotFoundResponse({ standardSchema: ProblemDetails })
  @ApiConflictResponse({ standardSchema: ProblemDetails })
  lerEstiloDeNovo(@Auth() auth: AuthContext, @Body({ schema: ContentStyleBrandRequest }) body: ContentStyleBrandRequest): Promise<ContentStyleResponse> {
    return this.estilo.lerDeNovo(auth, body.brand_id);
  }
}
