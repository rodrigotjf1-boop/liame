import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';

/**
 * Documento OpenAPI do contrato público. O padrão do swagger 12 ainda é 3.0.0:
 * o 3.1 precisa ser pedido (ADR-001). Os schemas vêm dos Zod declarados nas rotas.
 */
export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('Liame API')
    .setDescription('Contrato público da API do Liame (API-first).')
    .setVersion('0.0.0')
    .setOpenAPIVersion('3.1.0')
    .addServer('/', 'Mesma origem do app')
    .addTag('infra', 'Saúde e prontidão do serviço')
    .addTag('auth', 'Cadastro, confirmação de e-mail, sessão e senha')
    .addTag('me', 'A pessoa da sessão, o segundo fator e a empresa ativa')
    .addTag('organization', 'Empresa ativa e marcas')
    .addTag('people', 'Pessoas e acessos: convites, níveis, limites e remoção (ADR-017)')
    .addTag('agency', 'A agência: abrir a conta da agência e o time dela, com os papéis de dona, administrador e membro (A7, W6)')
    .addTag('webhooks', 'Webhooks de saída: CloudEvents assinados no padrão Standard Webhooks (ADR-004)')
    .addTag('audit', 'Auditoria da empresa: eventos com hash encadeado e verificação (security-model §7)')
    .addTag('flags', 'Feature flags avaliadas para a sessão, no protocolo OFREP (ADR-012)')
    .addTag('kill-switch', 'Botão de parada: trava a execução em seis níveis (ADR-007)')
    .addTag('policies', 'Políticas versionadas que o motor aplica antes de qualquer ação (ADR-007)')
    .addTag('actions', 'Ações com trilho: política, orçamento com reserva e aprovação amarrada ao plano (ADR-007)')
    .addTag('inbox', 'Webhooks recebidos de parceiros, verificados e deduplicados (ADR-004)')
    .addTag('connections', 'Contas conectadas: autorização da Meta, do Google e dos produtos DMS (Regem, RegemCast), contas e lojas de cada marca (A2, A2.5)')
    .addTag('media', 'Dados de mídia lidos das plataformas, com o frescor de cada fonte (A2)')
    .addTag('results', 'Ciclo fechado: ROAS da plataforma ao lado do ROAS confirmado no caixa e a origem de cada pedido (A2.5)')
    .addTag('links', 'Links de campanha: o link do cardápio da loja com rastreio, os parâmetros para colar no anúncio, o QR e a conferência dos anúncios ativos (A2.5)')
    .addTag('cupons', 'Cupons de campanha: os do Regem e os de outra plataforma de pedidos, ligados a campanhas, e onde cada loja recebe os pedidos online (A2.5)')
    .addTag('ia', 'Inteligência artificial: o "Explicar" dos resultados e de um aviso da Atenção, com a fonte de cada número, e o retorno da pessoa (A3)')
    .addTag('ia-chave', 'A chave de IA da empresa (A7, W15): o Dono informa a chave da conta da empresa num provedor do catálogo, conferida sem gerar conteúdo e guardada no cofre; só os 4 últimos caracteres voltam; o teto próprio e a reserva pelo Liame')
    .addTag('marca', 'Minha marca: o dossiê que os funcionários de IA leem, com versões, o teste de frase e as sugestões do sistema (A3)')
    .addTag('conversa', 'Conversa com a LIA: a resposta em fluxo de eventos, conferida pelo código antes de aparecer, e as demandas que ela registra para a equipe (A3)')
    .addTag('planos', 'Planos do Estrategista: a oferta, a pauta da semana e o plano de 90 dias, com a fonte de cada número, para aprovar, editar, recusar ou pedir nova análise; nada é executado (A3)')
    .addTag('autonomia', 'Autonomia por conta e ação: a prontidão pelos cinco portões e a promoção de Sombra para Sugerir, que o sistema propõe e uma pessoa aprova; nada é executado (A3)')
    .addTag('equipe', 'Sua equipe: quem trabalha para a marca, a situação, o custo de IA e o que fez no mês; desligar e ligar um funcionário (A3)')
    .addTag('resumo', 'Resumo: a página inicial do Lite, numa chamada, com o dinheiro do marketing nos últimos 7 dias, o veredito, os pedidos e o que precisa de você (A3)')
    .addTag('pecas', 'Peças do Criativo: o pedido de peças de anúncio para uma oferta de Minha marca e as peças, cada uma com a conferência do código, item por item; nada vai para a Meta por aqui (A4)')
    .addTag('campanhas-novas', 'Campanha nova na Meta: a peça aprovada com a foto ou o vídeo da loja vira um pedido de criar a campanha, o conjunto e o anúncio, tudo pausado, com aprovação e o código do app (A4, X5)')
    .addTag('testes-de-criativo', 'Teste de criativo: duas peças aprovadas lado a lado numa campanha de teste da Meta, com dois conjuntos iguais e um cupom do Regem para cada criativo; quem decide é o caixa (plano da região, R8). Só com a função `teste_de_criativo` ligada')
    .addTag('testes-de-regiao', 'Teste de região: um bairro da área de entrega 14 dias sem anúncio nas campanhas que o Liame criou, e o caixa diz quanto o anúncio traz ali (plano da região, R8)')
    .addTag('campanhas-google', 'Campanha nova no Google: a peça aprovada, com os textos nos tamanhos do Google e uma foto da loja recortada, vira um pedido de criar uma Performance Max pausada, com aprovação e o código do app (A5, Y9)')
    .addTag('video-montado', 'O vídeo montado pelo Liame: modelos sobre as fotos e os vídeos de Fotos, com os textos conferidos pelo Compliance, numa fila de um vídeo por vez; o pronto entra em Fotos (A6, Z15)')
    .addTag('conversoes', 'Conversões para o Google: a venda confirmada no caixa, vinda de um clique em anúncio, informada ao Google; a situação de cada conta, as conversões da conta e escolher ou parar o destino (A5)')
    .addTag('mensageria', 'Mensageria: o que a tela Mensagens lê do RegemCast na hora, sem guardar: se a conta do WhatsApp pode enviar, o teto de gasto, os modelos e os públicos (só contagens) e as campanhas de mensagens com os números e o custo; só leitura (A5)')
    .addTag('avaliacoes', 'Avaliações do Google: o que a tela Avaliações lê das lojas do perfil da empresa ligadas à marca (a nota, as avaliações guardadas sem o nome e sem a foto de quem avaliou, e a resposta da empresa) e, à parte, o nome de quem avaliou, lido do Google na hora e nunca guardado; só leitura (A6)')
    .addTag('comentarios', 'Comentários: o que a tela Comentários lê dos comentários dos posts dos últimos 30 dias do Instagram e da Página ligados à marca (o texto, o @ ou o nome de quem comentou, a hora, as curtidas e se está oculto, guardados por 90 dias, sem a foto do perfil) e o "Ler agora"; responder e ocultar vêm à parte, com aprovação (A6)')
    .addTag('direct', 'Direct do Instagram: o ajuste da marca (ligar com o código do app; desligado na conta que a Central do Regem atende) e o que a tela Direct lê das conversas guardadas pela rotina do worker (o texto e o @ de quem escreveu, por 90 dias; foto, vídeo, áudio e story só na Meta); responder vem à parte (A6, Z12)')
    .addTag('dms-graph', 'O DMS Graph (produto da DMS): conectar a empresa e editar a luz, o fundo e o enquadramento da foto real')
    .addTag('fotos', 'Fotos dos produtos: as fotos de verdade que a empresa envia para os posts, guardadas no Liame (uma cópia em JPEG, sem os dados do celular, e a miniatura); enviar, ver, mudar o produto e apagar; nada vai para rede nenhuma por aqui (A6)')
    .addTag('posts', 'Posts da marca: a Agenda e o novo post, com a foto das Fotos, o texto de cada canal (o Instagram e a Página do Facebook) e a hora; o post vira um pedido em Aprovações e só sai com a aprovação de uma pessoa, com o código do app, na hora marcada (A6)')
    .addTag('cobranca', 'Plano e cobrança: os planos, a assinatura de cada marca e as faturas; assinar, trocar de plano, cancelar, manter e desistir em 7 dias; nenhum dado de cartão passa por aqui, e o pagamento entra com o meio de pagamento (A7)')
    .addTag('regiao', 'Região: a loja no mapa (o endereço da loja, o código IBGE do município, a coordenada com a precisão dela, o raio e as áreas de entrega), conferida pelo CEP no ViaCEP e no OpenStreetMap ou lida do Perfil da Empresa no Google; dado da empresa, que nunca vai para o modelo de IA; nada é escrito em plataforma (plano da região, R1)')
    .addTag('conteudo', 'Plano de conteúdo: o ranking dos produtos do cardápio do Regem pelo código do produto, com a tendência, a margem e onde a marca já mostrou cada um; só leitura, só somas da loja (plano de conteúdo, PC4)')
    .addCookieAuth('liame_sessao', { type: 'apiKey', in: 'cookie', name: 'liame_sessao', description: 'Sessão aberta pelo POST /v1/auth/login (httpOnly)' }, 'liame_sessao')
    .build();
  return comFluxos(SwaggerModule.createDocument(app, config));
}

/**
 * A rota que responde por fluxo de eventos declara `x-liame-fluxo`: a resposta 200 dela é `text/event-stream`
 * (cada evento com o JSON do schema), e os erros, antes do fluxo, seguem em JSON como em toda rota.
 */
function comFluxos(doc: OpenAPIObject): OpenAPIObject {
  for (const caminho of Object.values(doc.paths)) {
    for (const op of Object.values(caminho) as Array<{ 'x-liame-fluxo'?: unknown; responses?: Record<string, { content?: Record<string, unknown> }> }>) {
      const ok = op?.['x-liame-fluxo'] ? op.responses?.['200'] : undefined;
      const json = ok?.content?.['application/json'];
      if (ok && json) ok.content = { 'text/event-stream': json };
    }
  }
  return doc;
}
