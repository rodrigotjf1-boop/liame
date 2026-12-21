import { Module } from '@nestjs/common';
import { ActionService } from '../actions/action.service.js';
import { BudgetService } from '../actions/budget.service.js';
import { EscritaGoogle } from '../actions/escrita-google.provider.js';
import { EscritaPerfil } from '../actions/escrita-perfil.provider.js';
import { EscritaPosts } from '../actions/escrita-posts.provider.js';
import { EscritaRegemcast } from '../actions/escrita-regemcast.provider.js';
import { EscritaMeta } from '../actions/escrita-meta.provider.js';
import { EscritaRegem } from '../actions/escrita-regem.provider.js';
import { FerramentasDeLeitura } from '../ai/registro/leituras.js';
import { ChavesService } from '../auth/chaves/chaves.service.js';
import { ConfirmacaoService } from '../auth/confirmacao.service.js';
import { MfaService } from '../auth/mfa.service.js';
import { RateLimitService } from '../auth/rate-limit.service.js';
import { CouponsService } from '../coupons/coupons.service.js';
import { PolicyService } from '../policy/policy.service.js';
import { APP_CONFIG, type AppConfig, loadConfig } from '../config.js';
import { HubDms, MODO_DO_HUB, type ModoDoHub } from '../connectors/dms/hub.js';
import { DatabaseModule } from '../database/database.module.js';
import { EquipeService } from '../equipe/equipe.service.js';
import { FlagService } from '../flags/flag.service.js';
import { ArmazemModule } from '../imagens/armazem.module.js';
import { KillSwitchService } from '../kill-switch/kill-switch.service.js';
import { createMailer, Mailer } from '../mail/mailer.js';
import { TelemetryLifecycle } from '../telemetry.lifecycle.js';
import { VaultModule } from '../vault/vault.module.js';
import { ActionExecutor } from './action-executor.js';
import { MeioAsaas } from '../cobranca/meio-asaas.js';
import { AssinaturasLoop } from './assinaturas-loop.js';
import { AvisosDeAtrasoService } from './avisos-de-atraso.service.js';
import { AvisosDaChaveDeIaService } from './avisos-da-chave-de-ia.service.js';
import { AvisosDoApagamentoService } from './avisos-do-apagamento.service.js';
import { ParadasSemAssinaturaService } from './paradas-sem-assinatura.service.js';
import { AvisosDosTermosService } from './avisos-dos-termos.service.js';
import { AuditAnchorService } from './audit-anchor.service.js';
import { CobrancasDoMesService } from './cobrancas-do-mes.service.js';
import { ReconferenciaDaChaveDeIaService } from './reconferencia-da-chave-de-ia.service.js';
import { ResumoDasPessoasService } from './resumo-das-pessoas.service.js';
import { avisoDoAsaas } from './aviso-do-asaas.js';
import { AvisoNoAsaasLoop } from './aviso-no-asaas-loop.js';
import { CobrancasPixLoop } from './cobrancas-pix-loop.js';
import { CobrancasReleituraLoop } from './cobrancas-releitura-loop.js';
import { ConexaoProcessor } from './conexao-processor.js';
import { ConferenciaDoGasto } from './conferencia-do-gasto.js';
import { ConferenciaDoRitmo } from './conferencia-do-ritmo.js';
import { FotosLoop } from './fotos-loop.js';
import { PostsNumerosLoop } from './posts-numeros-loop.js';
import { DoSeuInstagramLoop } from './do-seu-instagram-loop.js';
import { ContasDeReferenciaService } from './contas-de-referencia.service.js';
import { ComentariosLoop } from './comentarios-loop.js';
import { DirectLoop } from './direct-loop.js';
import { DirectAutomaticoLoop } from './direct-automatico.js';
import { CortesDoSocialLoop } from './cortes-do-social.js';
import { SincronizacaoLoop } from './sincronizacao-loop.js';
import { ExplicarService } from '../ai/explicar/explicar.service.js';
import { ChavesDaEmpresa } from '../ai/chave-da-empresa.js';
import { GeradorDeMidia } from '../ai/midia-criada/gerador.js';
import { CriarDoZeroService } from './criar-do-zero.service.js';
import { AiGateway } from '../ai/gateway.js';
import { ModelosIa } from '../ai/modelos.js';
import { RevisorService } from '../ai/revisor/revisor.service.js';
import { LinksService } from '../links/links.service.js';
import { MediaService } from '../media/media.service.js';
import { AtencaoCicloService } from '../results/atencao-ciclo.service.js';
import { ComoTeAchamService } from '../results/como-te-acham.service.js';
import { ResultsService } from '../results/results.service.js';
import { RelatorioMensalLoop } from './relatorio-mensal-loop.js';
import { RelatorioMensalService } from './relatorio-mensal.service.js';
import { PropriedadePelaDmsRotina } from './propriedade-pela-dms.service.js';
import { RecuperacaoDaContaRotina } from './recuperacao-da-conta.service.js';
import { RelatorioDaAgenciaRotina } from './relatorio-da-agencia.service.js';
import { RevisaoSemanalLoop } from './revisao-semanal-loop.js';
import { RevisaoSemanalService } from './revisao-semanal.service.js';
import { PedidosDoGestor } from './pedidos-do-gestor.js';
import { avisoDoRegemcast, PedidosNoDestino } from './pedidos-no-destino.js';
import { PedidosQueEsperam } from './pedidos-que-esperam.js';
import { SombraLoop } from './sombra-loop.js';
import { SombraService } from './sombra.service.js';
import { VendasLoop } from './vendas-loop.js';
import { ConversasLoop } from './conversas-loop.js';
import { ConversoesLoop } from './conversoes-loop.js';
import { EstrategistaAgenda } from './estrategista-agenda.js';
import { EstrategistaLoop } from './estrategista-loop.js';
import { EstrategistaService } from './estrategista.service.js';
import { PlanoDeConteudoLoop } from './plano-de-conteudo-loop.js';
import { PlanoDeConteudoEstrategista } from './plano-de-conteudo.service.js';
import { ConteudoService } from '../conteudo/conteudo.service.js';
import { CustoDasPecasService } from '../criativo/custo.service.js';
import { CriativoLoop } from './criativo-loop.js';
import { CriativoService } from './criativo.service.js';
import { PerfilLoop } from './perfil-loop.js';
import { PesquisaLoop } from './pesquisa-loop.js';
import { PesquisadorService } from './pesquisa.service.js';
import { RotinaDoCrmLoop } from './rotina-do-crm-loop.js';
import { SearchConsoleLoop } from './search-console-loop.js';
import { RegiaoService } from '../regiao/regiao.service.js';
import { RegiaoCnpjService } from './regiao-cnpj.service.js';
import { RegiaoFontesService } from './regiao-fontes.service.js';
import { RegiaoMidiaLoop } from './regiao-midia.service.js';
import { PulsoInteressesLoop } from './pulso-interesses.js';
import { RegiaoPublicoLoop } from './regiao-publico.service.js';
import { RitmoDaSemanaService } from './ritmo-da-semana.service.js';
import { TestesDeCriativoRotina } from './testes-de-criativo.service.js';
import { TestesDeRegiaoRotina } from './testes-de-regiao.service.js';
import { ComparacaoDmsIdLoop } from './comparacao-dms-id.js';
import { RotinaDoCrmService } from './rotina-do-crm.service.js';
import { SugestoesDeRespostaLoop } from './sugestoes-de-resposta-loop.js';
import { SugestoesDeRespostaService } from './sugestoes-de-resposta.service.js';
import { PedidosDosComentariosLoop } from './pedidos-dos-comentarios-loop.js';
import { PedidosDosComentariosService } from './pedidos-dos-comentarios.service.js';
import { TiposDosComentariosLoop } from './tipos-dos-comentarios-loop.js';
import { TiposDosComentariosService } from './tipos-dos-comentarios.service.js';
import { PostsService } from '../posts/posts.service.js';
import { PostsSugeridosLoop } from './posts-sugeridos-loop.js';
import { PostsSugeridosService } from './posts-sugeridos.service.js';
import { PecasDaSemanaLoop } from './pecas-da-semana-loop.js';
import { PecasDaSemanaService } from './pecas-da-semana.service.js';
import { MidiaComIaService } from './midia-com-ia.service.js';
import { DmsGraphService } from '../dms-graph/dms-graph.service.js';
import { FotosService } from '../fotos/fotos.service.js';
import { MedidasDoPlanoService } from './medidas-do-plano.service.js';
import { AjusteDoPlanoRotina } from './ajuste-do-plano.service.js';
import { CampanhaDoDestaqueRotina } from './campanha-do-destaque.service.js';
import { SugestoesDeCampanhaRotina } from './sugestoes-de-campanha.service.js';
import { ResumoMisterRotina } from './resumo-mister.service.js';
import { avisoDoRegem, PedidosPeloMisterRotina } from './pedidos-pelo-mister.service.js';
import { CriarMidiaDoItemService } from '../conteudo/criar-midia.service.js';
import { DecisaoDoItemService } from '../conteudo/decisao-do-item.service.js';
import { PlanoDeConteudoService } from '../conteudo/plano-de-conteudo.service.js';
import { AjusteDoPlanoService } from '../conteudo/ajuste-do-plano.service.js';
import { CampanhasDoPlanoService } from '../conteudo/campanhas-do-plano.service.js';
import { SugestoesDeCampanhaService } from '../conteudo/sugestoes-de-campanha.service.js';
import { LeituraDoResumoMister } from '../conteudo/resumo-mister-leitura.js';
import { ImagensDoRaioXService } from './imagens-do-raio-x.service.js';
import { EstiloDasMiniaturasRotina } from './estilo-das-miniaturas.service.js';
import { QualidadeDasFotosService } from './qualidade-das-fotos.service.js';
import { TrazerDoInstagramRotina } from './trazer-do-instagram.service.js';
import { VigiaService } from './vigia.service.js';
import { CambioService } from './cambio.service.js';
import { EscritaDoCrmService } from './escrita-do-crm.service.js';
import { EventsLoopService } from './events-loop.service.js';
import { INBOX_HANDLERS, type InboxHandler, InboxProcessor } from './inbox-processor.js';
import { PedidoDeMensagemService } from '../mensageria/pedido-de-mensagem.service.js';
import { ModeloDoCrmService } from './modelo-do-crm.service.js';
import { FimDaAssinaturaService } from './fim-da-assinatura.service.js';
import { LifecyclePurgeService } from './lifecycle-purge.service.js';
import { OutboxPublisher } from './outbox-publisher.js';
import { QueueService } from './queue.service.js';
import { RegistroIaService } from './registro-ia.service.js';
import { WebhookDeliverer } from './webhook-deliverer.js';

@Module({
  imports: [DatabaseModule, VaultModule, ArmazemModule],
  providers: [
    { provide: APP_CONFIG, useFactory: () => loadConfig() },
    { provide: Mailer, inject: [APP_CONFIG], useFactory: (config: AppConfig) => createMailer(config) },
    // Processadores por provedor: o Regem (A2.5) antecipa a leitura das lojas da conexão, e o aviso do pedido de plano
    // pelo Mister (P55) põe a loja na vez da leitura dos pedidos; o Asaas (A7, W2a) marca a
    // fatura da cobrança para reler; os demais só guardam.
    {
      provide: INBOX_HANDLERS,
      useValue: new Map<string, InboxHandler>([
        ['regem', avisoDoRegem],
        ['asaas', avisoDoAsaas],
        // O RegemCast (Hub DMS F5, parte D): o pedido de envio que mudou lá fica devido para a rotina ler.
        ['regemcast', avisoDoRegemcast],
      ]),
    },
    // O hub da DMS (Hub DMS, A4, etapa 3; desligado por padrão): o worker bate, lê a lista de parada e manda os erros dos laços.
    { provide: MODO_DO_HUB, useValue: 'worker' satisfies ModoDoHub },
    HubDms,
    OutboxPublisher,
    AuditAnchorService,
    FlagService,
    KillSwitchService,
    BudgetService,
    ActionExecutor,
    // O gasto conferido (A4, X4): todo dia, cada mudança executada numa conta de anúncio é conferida com a plataforma.
    ConferenciaDoGasto,
    ConferenciaDoRitmo,
    // O connector de escrita do Regem (criar cupom de campanha) recebe o cofre e o cliente HTTP aqui.
    EscritaRegem,
    // O da Meta (situação e verba de anúncio, A4): o cofre, o cliente HTTP e a versão da API do registro.
    EscritaMeta,
    // O do Google Ads (situação e verba de campanha, A5): o mesmo, mais a troca do token e a cota diária por empresa.
    EscritaGoogle,
    // O do pedido de mensagem pelo RegemCast (A5, Y5): pronto e ainda fora do registro de conectores.
    EscritaRegemcast,
    // O da resposta a avaliações do perfil no Google (A6, Z2): o cofre, a troca do token e o conector do Perfil.
    EscritaPerfil,
    // O do post da marca (A6, Z5b): o cofre, o cliente HTTP, a versão da API do registro e o armazenamento das imagens.
    EscritaPosts,
    LifecyclePurgeService,
    // Grava na subida as versões de ferramenta, prompt e funcionário de IA que este código traz (A3, I2).
    RegistroIaService,
    WebhookDeliverer,
    InboxProcessor,
    ConexaoProcessor,
    SincronizacaoLoop,
    VendasLoop,
    ConversasLoop,
    // Perfil da Empresa no Google (A6, Z1): as avaliações e os números do perfil das lojas ligadas; só com a função `perfil_google` ligada.
    PerfilLoop,
    // Search Console (A6, Z3): os números por dia e as buscas da semana dos sites ligados; só com a função `search_console` ligada.
    SearchConsoleLoop,
    // Os números da região (plano da região, R2): os bairros do Censo e os números do município das lojas no mapa, do IBGE.
    RegiaoFontesService,
    RegiaoCnpjService,
    // A mídia por região e por hora (R4, parte 1): a hora dos anúncios da Meta e do Google e a cidade dos cliques do Google.
    RegiaoMidiaLoop,
    // O público nas redes (R4, parte 3): os números da conta do Instagram e da Página.
    RegiaoPublicoLoop,
    PulsoInteressesLoop,
    RitmoDaSemanaService,
    // Os testes de criativo (plano da região, R8): os cupons do teste aprovado e a ligação deles à campanha de teste.
    TestesDeCriativoRotina,
    // A medida dos testes de região (plano da região, R8): o resultado em faixa, pelos pedidos do Regem, depois do fim.
    TestesDeRegiaoRotina,
    // Hub DMS (F2, A3): compara as leituras do RegemCast pelas duas credenciais; só com a função `comparacao_dms_id` ligada.
    ComparacaoDmsIdLoop,
    // Fotos dos produtos (A6, Z4): tira do armazenamento o arquivo da foto apagada (e do envio que não terminou), e depois a linha.
    FotosLoop,
    // Os números de cada post nas redes (A6, Z7, parte c): a leitura do alcance e das interações, como apoio; só com a função dos posts.
    PostsNumerosLoop,
    // "Do seu Instagram" (A6, Z10, parte 5): as publicações da conta do Instagram de cada marca, com os números, uma vez por dia.
    DoSeuInstagramLoop,
    // As contas de referência do plano de conteúdo (PC16, parte 1): a leitura pelo Business Discovery e o padrão do nicho.
    ContasDeReferenciaService,
    // Comentários (A6, Z11, parte 1): os comentários dos posts do Instagram e da Página de cada marca, a cada 15 minutos.
    ComentariosLoop,
    // O Direct do Instagram (A6, Z12, parte 1): as conversas de cada Instagram ligado a uma marca, a cada minuto.
    DirectLoop,
    // O atendimento automático do Direct (A6, Z12, parte 5a): a resposta pronta, sozinha, nas marcas que ligaram.
    DirectAutomaticoLoop,
    // Os melhores momentos (A6, Z16, parte 3): os quadros dos vídeos ao Social media e a proposta dos cortes conferida.
    CortesDoSocialLoop,
    // Conversões para o Google (A5, Y1): a venda confirmada que veio de um anúncio do Google volta para ele; nasce desligada.
    ConversoesLoop,
    // Sombra de verdade (A3, I5): lê os resultados como a tela e registra o que o Liame recomendaria.
    ResultsService,
    SombraService,
    SombraLoop,
    // Modo Aprovação (A4, X3): a recomendação nova vira um pedido do Gestor de tráfego, pelo Action Service.
    PedidosDoGestor,
    // Revisão da semana (A3, I7): os números da tela Resultados, os avisos e a leitura do Explicar (a LIA, quando ligada).
    MediaService,
    LinksService,
    AtencaoCicloService,
    ModelosIa,
    AiGateway,
    ChavesDaEmpresa,
    // O revisor de IA do Compliance (I9): o segundo olhar da leitura da revisão e dos planos, com a flag `revisor`.
    RevisorService,
    ExplicarService,
    RevisaoSemanalService,
    RevisaoSemanalLoop,
    // O relatório do mês (A3, I7; P24): o mesmo desenho da revisão da semana, no dia 1º.
    RelatorioMensalService,
    RelatorioMensalLoop,
    // O relatório da agência sem a agência por perto (A7, W7, parte 4b): o envio sozinho do dia 2 e o lembrete do dia 3.
    RelatorioDaAgenciaRotina,
    // A espera da recuperação da conta do Dono (A7, W8, parte 4b): a troca no fim dos 7 dias, os avisos e o expurgo.
    RecuperacaoDaContaRotina,
    // A propriedade pedida à DMS quando o Dono não está mais (A7, W8, parte 6a): os avisos, o expurgo e os rascunhos esquecidos.
    PropriedadePelaDmsRotina,
    // Estrategista (A3, I11): as leituras da IA pelos mesmos serviços das rotas (os cupons pedem o Action Service, que
    // pede a política e o segundo fator; nada disso escreve aqui) e a fila das demandas e das novas análises. O segundo
    // fator ao aprovar é o código do app ou a chave de acesso (A7, W9, parte 9b2): os dois serviços entram pela injeção.
    PolicyService,
    RateLimitService,
    MfaService,
    ChavesService,
    ConfirmacaoService,
    ActionService,
    CouponsService,
    // A conferência dos pedidos que esperam (A5, Y5): o pedido de mensagem com impedimento é lido de novo de tempos em
    // tempos, pelo Action Service, e quem pode aprovar é avisado quando o impedimento sai.
    PedidosQueEsperam,
    // O pedido de envio que espera o destino (Hub DMS F5, parte D): lido no RegemCast de tempos em tempos; o que termina
    // sem envio tem o cupom desativado no Regem.
    PedidosNoDestino,
    // As leituras da IA incluem a de Sua equipe (só da conversa): o serviço dela entra aqui pela injeção, sem rota.
    // Ela lê o custo das peças para dizer por que o Criativo não pode escrever (A4, P12).
    CustoDasPecasService,
    EquipeService,
    // E a de "Como te acham no Google" (A6 · Z3), que o Estrategista lê para a pauta: o mesmo serviço da rota do cartão.
    ComoTeAchamService,
    FerramentasDeLeitura,
    // O plano de mídia por região (plano da região, R5): as lojas no mapa e a demanda, pelo mesmo serviço da rota.
    RegiaoService,
    EstrategistaService,
    EstrategistaLoop,
    // Os planos agendados (I11b): a pauta de segunda-feira e o plano de 90 dias a cada 12 semanas, como demandas da rotina.
    EstrategistaAgenda,
    // O calendário do plano de conteúdo (PC5, parte 2): o Estrategista lê o raio-x, os produtos e as datas pelo mesmo
    // serviço das rotas de Conteúdo.
    ConteudoService,
    PlanoDeConteudoEstrategista,
    PlanoDeConteudoLoop,
    // Pesquisador (A3, I12): lê as páginas que a empresa informa (leitor em quarentena) e sugere para Minha marca.
    PesquisadorService,
    PesquisaLoop,
    CriativoService,
    CriativoLoop,
    // A rotina do CRM e mensageria (A5, Y6): olha cada marca com o RegemCast conectado e abre a proposta quando há
    // motivo; depois ele escreve a mensagem da proposta, e o código confere. Só com as flags `crm`, `ia`, `mensageria`
    // e `whatsapp_campaign` ligadas; nenhuma mensagem sai daqui.
    RotinaDoCrmService,
    EscritaDoCrmService,
    // O rascunho do modelo no RegemCast e a espera pela Meta: quem envia o modelo para a análise é uma pessoa, lá.
    // Com o modelo aprovado, o pedido de envio é montado pelo mesmo serviço das propostas (ele espera a aprovação de
    // uma pessoa, com o código do app).
    PedidoDeMensagemService,
    ModeloDoCrmService,
    RotinaDoCrmLoop,
    // As sugestões de resposta às avaliações do Google (A6, Z6): a leitura do Perfil abre a vez da avaliação nova, o
    // Social media escreve, o código confere, e as que passam vão num pedido em Aprovações, pelo Action Service. Só com
    // as flags `respostas_sugeridas`, `ia` e `perfil_google_write` ligadas e ele ativo na marca; nada é publicado daqui.
    SugestoesDeRespostaService,
    SugestoesDeRespostaLoop,
    // Os pedidos do Social media para os comentários (A6, Z11, parte 2d-2): a leitura dos comentários abre a vez; a
    // resposta pronta ao elogio e à marcação, as sugestões à pergunta e à reclamação e o ocultar do golpe e do ofensivo
    // vão em pedidos em Aprovações, pelo Action Service. Só com `comentarios_sugeridos`, `comentarios`, `social_write` e
    // `comentarios_responder` ligadas (a IA, só na pergunta e na reclamação) e ele ativo na marca; nada sai daqui.
    PedidosDosComentariosService,
    PedidosDosComentariosLoop,
    // O tipo do comentário pela IA (A6, Z11, parte 2d-4c): o Social media decide o tipo do que a regra deixou sem tipo, e
    // a vez do pedido abre junto. Só com as mesmas chaves dos pedidos e a IA; nada sai daqui.
    TiposDosComentariosService,
    TiposDosComentariosLoop,
    // Os posts do Social media (A6, Z6, os posts; D-A6-60): a vez de cada dia da pauta aprovada abre de hora em hora, ele
    // escreve, o código confere, e o que passa vira o post na Agenda e o pedido em Aprovações, pelo mesmo caminho do
    // "Novo post" (o serviço dos posts). Só com as flags `posts_sugeridos`, `ia` e `social_write` ligadas e ele ativo na
    // marca; nada é publicado daqui.
    PostsService,
    PostsSugeridosService,
    PostsSugeridosLoop,
    // As peças da semana (PC6, parte 1; D-PC-24 e D-PC-25): a vez de cada semana do plano de conteúdo aprovado abre 5
    // dias antes dela (a que começa em menos de 5 dias, na aprovação); o Social media escreve cada peça pelo caminho dos
    // posts dele, e o que passa vira o post na Agenda e o pedido em Aprovações, para o lote da semana. Só com as flags
    // `plano_conteudo`, `ia` e `social_write` ligadas e ele ativo na marca; nada é publicado daqui.
    PecasDaSemanaService,
    PecasDaSemanaLoop,
    // A IA no material (PC15, parte 2; §18.5): no nível "Ajustes com IA", o Criativo escreve a receita da foto, o DMS Graph
    // edita (a franquia lida antes do gasto) e o Compliance da imagem confere o antes e o depois; a foto que passa entra em
    // Fotos. Só com a função `criacao_ia` e o Criativo ativo na marca; o nível nunca começa ligado sozinho.
    FotosService,
    DmsGraphService,
    MidiaComIaService,
    // Criar a imagem e o vídeo do zero pela chave de IA da empresa (A7, W15d): no item sem produto, o Criativo escreve o
    // pedido, o Google ou a OpenAI criam pela chave da empresa (só com a rota da tarefa ativa, depois dos evals) e o
    // Compliance da mídia criada confere. Só com as funções `criacao_ia` e `chave_ia` e o Criativo ativo na marca.
    GeradorDeMidia,
    CriarDoZeroService,
    // Medir e ajustar o plano de conteúdo (PC8, parte 1; D-PC-27 e D-PC-28): a medida de cada item publicado em 48 horas
    // e em 7 dias (o Story antes de 24 horas), pelos números que a rotina dos posts lê, e o ajuste da semana, toda segunda
    // às 9h no fuso da loja, que espera a aprovação de uma pessoa. Só com a função `plano_conteudo`; sem IA, sem a Meta.
    MedidasDoPlanoService,
    AjusteDoPlanoRotina,
    // A campanha do destaque (PC9, parte 3; P50, D-PC-59 e D-PC-60; migration 0187): na segunda às 9h, com o ajuste da
    // semana, a escolha do melhor post do destaque da semana anterior pela medida de 48 horas, que vira sugestão. Sem IA.
    CampanhaDoDestaqueRotina,
    // As sugestões de campanha do plano de conteúdo (PC9, parte 2; P50, D-PC-52 a D-PC-58 e D-PC-62; migration 0186): a
    // régua do post que foi bem e o ranking do cardápio, por código, a cada 3 horas por marca, com as vagas (2 abertas e 3
    // novas por semana). Só com a função `plano_conteudo`; sem IA, sem a Meta e sem gasto: nada vira campanha daqui.
    SugestoesDeCampanhaRotina,
    // O resumo do marketing para o Mister do Regem (PC10; migration 0188; D-PC-12, D-PC-42 a D-PC-49): os blocos A a I
    // por código, com as funções das telas do plano (as quatro abaixo), e o envio pela ligação da loja, numa fila durável.
    // Só com as funções `resumo_mister` e `plano_conteudo`; sem IA e sem gasto.
    PlanoDeConteudoService,
    AjusteDoPlanoService,
    SugestoesDeCampanhaService,
    CampanhasDoPlanoService,
    LeituraDoResumoMister,
    ResumoMisterRotina,
    // O pedido do próximo plano que sai da conversa com o Mister (P55; migration 0210; D-PC-97 a D-PC-102): busca os
    // pedidos pela ligação da loja, pede o plano pelo mesmo serviço da tela (a fonte da criação das formas 3 a 5 é a da
    // rota, `CriarMidiaDoItemService`) e responde ao Regem. Só nas marcas que ligaram; o plano espera a aprovação.
    DecisaoDoItemService,
    CriarMidiaDoItemService,
    PedidosPeloMisterRotina,
    // O raio-x das imagens (PC2, parte 1; D-PC-7; migration 0178): a leitura da miniatura de cada publicação do Instagram
    // da marca, por código no worker (as cores, a impressão digital, o texto na arte e o preço escrito), sem guardar a
    // imagem. Só com a função `plano_conteudo`; sem IA.
    ImagensDoRaioXService,
    // O estilo das miniaturas com IA (PC2, parte 4; D-PC-7 e D-PC-33; migration 0180): a leitura das miniaturas que o
    // código escolhe pelo Social media, para a marca em que o Dono ou o Administrador ligou a descrição. Sem a rota de
    // modelo da tarefa, nada é baixado nem cobrado.
    EstiloDasMiniaturasRotina,
    // A biblioteca de Fotos por código (PC3, parte 1; D-PC-37; migration 0181): a análise de cada foto e vídeo de Fotos (a
    // impressão digital, a luz e a nitidez), as quase iguais e o grupo delas, sem guardar a imagem. Só com a função
    // `plano_conteudo`; sem IA; só o armazenamento do próprio Liame.
    QualidadeDasFotosService,
    // Trazer do Instagram para Fotos (PC3, parte 3; D-PC-38; migration 0183): a fila dos posts que a pessoa pediu, um de cada
    // vez (o post pedido à Meta na hora, a foto baixada só do endereço da Meta e guardada como a enviada) e o resultado do
    // post de origem, o primeiro uso da foto. Só com as funções `fotos`, `videos` e `plano_conteudo`; sem IA.
    TrazerDoInstagramRotina,
    // Plano e cobrança (A7, W1): a vida de cada assinatura pelo relógio (a fatura do período seguinte, os dias de atraso,
    // o fim do período, o pedido sem o primeiro pagamento). Só com a função `cobranca` ligada; nada é cobrado daqui.
    AssinaturasLoop,
    // O aviso do atraso por e-mail a quem paga (A7, W3, parte 2). Só com a função `cobranca` ligada.
    AvisosDeAtrasoService,
    // O aviso do apagamento por e-mail a quem paga (A7, W3, parte 4b): 7 dias antes e na véspera. Só com a `cobranca`.
    AvisosDoApagamentoService,
    // Os e-mails da chave de IA ao Dono e a reconferência diária da chave parada (A7, W15e).
    AvisosDaChaveDeIaService,
    ReconferenciaDaChaveDeIaService,
    // A equipe parada sem assinatura paga (A7, W3, parte 4c). Só com a função `cobranca` ligada.
    ParadasSemAssinaturaService,
    // Os e-mails dos Termos novos (A7, W14, parte 14c): o aviso, o lembrete e a retirada. Só com a função `termos_novos`.
    AvisosDosTermosService,
    // A cobrança do mês por e-mail, com o código do PIX (A7; D-A7-44). Só com a função ligada e o Asaas configurado.
    CobrancasDoMesService,
    // O apagamento no fim da assinatura (A7, W3, parte 4a; D-A7-106). Só com a função `cobranca` ligada.
    FimDaAssinaturaService,
    // O resumo da semana do que cada pessoa fez, ao Dono (A7, W8; D-A7-53). Só com a função ligada.
    ResumoDasPessoasService,
    // O PIX pelo Asaas (A7, W2a): a cobrança de cada fatura que nasce, criada no Asaas. Sem a chave do Asaas, nada roda.
    MeioAsaas,
    CobrancasPixLoop,
    // E a releitura (W2a, parte 2): o aviso do Asaas, a conferência diária, a fatura cancelada ou com o valor mudado.
    CobrancasReleituraLoop,
    // O aviso do Liame no Asaas (W2a, parte 3a): criado pela API e conferido uma vez por dia, com a fila que parou reativada.
    AvisoNoAsaasLoop,
    VigiaService,
    // Câmbio de referência (A3, D-A3-14): a PTAX de venda do Banco Central, para mostrar o custo de IA em reais.
    CambioService,
    EventsLoopService,
    QueueService,
    TelemetryLifecycle,
  ],
})
export class WorkerModule {}
