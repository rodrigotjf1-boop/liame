import { Injectable, Logger, Optional, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { erroDoLaco, FalhasDoLaco, HubDms, PASSAGEIRAS_ATE_ERRO } from '../connectors/dms/hub.js';
import { ActionExecutor } from './action-executor.js';
import { AssinaturasLoop } from './assinaturas-loop.js';
import { AvisoNoAsaasLoop } from './aviso-no-asaas-loop.js';
import { AvisosDeAtrasoService } from './avisos-de-atraso.service.js';
import { AvisosDaChaveDeIaService } from './avisos-da-chave-de-ia.service.js';
import { AvisosDoApagamentoService } from './avisos-do-apagamento.service.js';
import { ParadasSemAssinaturaService } from './paradas-sem-assinatura.service.js';
import { AvisosDosTermosService } from './avisos-dos-termos.service.js';
import { CobrancasDoMesService } from './cobrancas-do-mes.service.js';
import { MidiaComIaService } from './midia-com-ia.service.js';
import { CriarDoZeroService } from './criar-do-zero.service.js';
import { CobrancasPixLoop } from './cobrancas-pix-loop.js';
import { CobrancasReleituraLoop } from './cobrancas-releitura-loop.js';
import { FimDaAssinaturaService } from './fim-da-assinatura.service.js';
import { ReconferenciaDaChaveDeIaService } from './reconferencia-da-chave-de-ia.service.js';
import { ResumoDasPessoasService } from './resumo-das-pessoas.service.js';
import { ComparacaoDmsIdLoop } from './comparacao-dms-id.js';
import { ConexaoProcessor } from './conexao-processor.js';
import { ConferenciaDoGasto } from './conferencia-do-gasto.js';
import { ConferenciaDoRitmo } from './conferencia-do-ritmo.js';
import { ConversasLoop } from './conversas-loop.js';
import { ConversoesLoop } from './conversoes-loop.js';
import { CriativoLoop } from './criativo-loop.js';
import { FotosLoop } from './fotos-loop.js';
import { PostsNumerosLoop } from './posts-numeros-loop.js';
import { DoSeuInstagramLoop } from './do-seu-instagram-loop.js';
import { ContasDeReferenciaService } from './contas-de-referencia.service.js';
import { ComentariosLoop } from './comentarios-loop.js';
import { DirectLoop } from './direct-loop.js';
import { DirectAutomaticoLoop } from './direct-automatico.js';
import { CortesDoSocialLoop } from './cortes-do-social.js';
import { EstrategistaAgenda, MARCAS_POR_VOLTA } from './estrategista-agenda.js';
import { EstrategistaLoop } from './estrategista-loop.js';
import { PlanoDeConteudoLoop } from './plano-de-conteudo-loop.js';
import { PedidosNoDestino } from './pedidos-no-destino.js';
import { PedidosQueEsperam } from './pedidos-que-esperam.js';
import { PerfilLoop } from './perfil-loop.js';
import { PesquisaLoop } from './pesquisa-loop.js';
import { RelatorioMensalLoop } from './relatorio-mensal-loop.js';
import { PropriedadePelaDmsRotina } from './propriedade-pela-dms.service.js';
import { RecuperacaoDaContaRotina } from './recuperacao-da-conta.service.js';
import { RelatorioDaAgenciaRotina } from './relatorio-da-agencia.service.js';
import { RevisaoSemanalLoop } from './revisao-semanal-loop.js';
import { SearchConsoleLoop } from './search-console-loop.js';
import { RegiaoCnpjService } from './regiao-cnpj.service.js';
import { RegiaoFontesService } from './regiao-fontes.service.js';
import { RegiaoMidiaLoop } from './regiao-midia.service.js';
import { INTERVALO_DOS_INTERESSES_MS, PulsoInteressesLoop } from './pulso-interesses.js';
import { RegiaoPublicoLoop } from './regiao-publico.service.js';
import { RitmoDaSemanaService } from './ritmo-da-semana.service.js';
import { TestesDeCriativoRotina } from './testes-de-criativo.service.js';
import { TestesDeRegiaoRotina } from './testes-de-regiao.service.js';
import { RotinaDoCrmLoop } from './rotina-do-crm-loop.js';
import { SincronizacaoLoop } from './sincronizacao-loop.js';
import { SombraLoop } from './sombra-loop.js';
import { PostsSugeridosLoop } from './posts-sugeridos-loop.js';
import { PecasDaSemanaLoop } from './pecas-da-semana-loop.js';
import { MedidasDoPlanoService } from './medidas-do-plano.service.js';
import { AjusteDoPlanoRotina } from './ajuste-do-plano.service.js';
import { CampanhaDoDestaqueRotina } from './campanha-do-destaque.service.js';
import { SugestoesDeCampanhaRotina } from './sugestoes-de-campanha.service.js';
import { ResumoMisterRotina } from './resumo-mister.service.js';
import { PedidosPeloMisterRotina } from './pedidos-pelo-mister.service.js';
import { ImagensDoRaioXService } from './imagens-do-raio-x.service.js';
import { EstiloDasMiniaturasRotina } from './estilo-das-miniaturas.service.js';
import { QualidadeDasFotosService } from './qualidade-das-fotos.service.js';
import { TrazerDoInstagramRotina } from './trazer-do-instagram.service.js';
import { SugestoesDeRespostaLoop } from './sugestoes-de-resposta-loop.js';
import { PedidosDosComentariosLoop } from './pedidos-dos-comentarios-loop.js';
import { TiposDosComentariosLoop } from './tipos-dos-comentarios-loop.js';
import { VendasLoop } from './vendas-loop.js';
import { InboxProcessor } from './inbox-processor.js';
import { OutboxPublisher } from './outbox-publisher.js';
import { WebhookDeliverer } from './webhook-deliverer.js';

/**
 * Laços do worker: publicar a outbox, entregar webhooks, processar a inbox, executar as ações aprovadas, concluir as conexões OAuth, sincronizar as contas conectadas, ler as vendas das lojas do Regem, ler as conversas abertas por anúncio das contas do RegemCast, rodar a sombra de cada marca, gerar e enviar a revisão da semana, gerar o relatório do mês, montar os planos do Estrategista, ler as páginas pedidas ao Pesquisador, conferir o gasto de cada mudança feita numa conta de anúncio, conferir de novo os pedidos que esperam aprovação com um impedimento, olhar as marcas pela rotina do CRM e mensageria, ler as lojas do Perfil da Empresa no Google, pedir ao Social media as sugestões de resposta às avaliações novas e levar cada assinatura pelos dias da cobrança. Cada laço
 * repete na hora se o lote veio cheio e espera um pouco se veio vazio. Erro num lote é registrado e
 * o laço segue (LIC-001).
 */
@Injectable()
export class EventsLoopService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('eventos');
  private stopped = false;
  private readonly loops: Promise<void>[] = [];
  private readonly wakeups = new Set<() => void>();

  /** As quedas passageiras do banco: aviso no log; da terceira seguida do mesmo laço, erro e o hub (E-0002 do hub). */
  private readonly falhas = new FalhasDoLaco();

  constructor(
    private readonly publisher: OutboxPublisher,
    private readonly deliverer: WebhookDeliverer,
    private readonly inbox: InboxProcessor,
    private readonly actions: ActionExecutor,
    private readonly conexoes: ConexaoProcessor,
    private readonly sincronizacao: SincronizacaoLoop,
    private readonly vendas: VendasLoop,
    private readonly sombra: SombraLoop,
    private readonly conversas: ConversasLoop,
    private readonly revisao: RevisaoSemanalLoop,
    private readonly relatorio: RelatorioMensalLoop,
    private readonly relatorioDaAgencia: RelatorioDaAgenciaRotina,
    private readonly recuperacao: RecuperacaoDaContaRotina,
    private readonly propriedadePelaDms: PropriedadePelaDmsRotina,
    private readonly estrategista: EstrategistaLoop,
    private readonly agenda: EstrategistaAgenda,
    private readonly planoDeConteudo: PlanoDeConteudoLoop,
    private readonly pesquisa: PesquisaLoop,
    private readonly criativo: CriativoLoop,
    private readonly conferencia: ConferenciaDoGasto,
    private readonly conferenciaDoRitmo: ConferenciaDoRitmo,
    private readonly conversoes: ConversoesLoop,
    private readonly esperam: PedidosQueEsperam,
    private readonly noDestino: PedidosNoDestino,
    private readonly rotinaDoCrm: RotinaDoCrmLoop,
    private readonly perfil: PerfilLoop,
    private readonly searchConsole: SearchConsoleLoop,
    private readonly regiaoFontes: RegiaoFontesService,
    private readonly regiaoCnpj: RegiaoCnpjService,
    private readonly regiaoMidia: RegiaoMidiaLoop,
    private readonly regiaoPublico: RegiaoPublicoLoop,
    private readonly pulsoInteresses: PulsoInteressesLoop,
    private readonly ritmoDaSemana: RitmoDaSemanaService,
    private readonly testesDeCriativo: TestesDeCriativoRotina,
    private readonly testesDeRegiao: TestesDeRegiaoRotina,
    private readonly comparacao: ComparacaoDmsIdLoop,
    private readonly fotos: FotosLoop,
    private readonly numerosDosPosts: PostsNumerosLoop,
    private readonly doSeuInstagram: DoSeuInstagramLoop,
    private readonly comentarios: ComentariosLoop,
    private readonly direct: DirectLoop,
    private readonly directAutomatico: DirectAutomaticoLoop,
    private readonly cortesDoSocial: CortesDoSocialLoop,
    private readonly pedidosDosComentarios: PedidosDosComentariosLoop,
    private readonly tiposDosComentarios: TiposDosComentariosLoop,
    private readonly sugestoes: SugestoesDeRespostaLoop,
    private readonly postsSugeridos: PostsSugeridosLoop,
    private readonly pecasDaSemana: PecasDaSemanaLoop,
    private readonly contasDeReferencia: ContasDeReferenciaService,
    private readonly medidasDoPlano: MedidasDoPlanoService,
    private readonly ajusteDoPlano: AjusteDoPlanoRotina,
    private readonly campanhaDoDestaque: CampanhaDoDestaqueRotina,
    private readonly sugestoesDeCampanha: SugestoesDeCampanhaRotina,
    private readonly resumoMister: ResumoMisterRotina,
    private readonly pedidosPeloMister: PedidosPeloMisterRotina,
    private readonly imagensDoRaioX: ImagensDoRaioXService,
    private readonly estiloDasMiniaturas: EstiloDasMiniaturasRotina,
    private readonly qualidadeDasFotos: QualidadeDasFotosService,
    private readonly trazerDoInstagram: TrazerDoInstagramRotina,
    private readonly assinaturas: AssinaturasLoop,
    private readonly avisosDeAtraso: AvisosDeAtrasoService,
    private readonly avisosDoApagamento: AvisosDoApagamentoService,
    private readonly avisosDaChaveDeIa: AvisosDaChaveDeIaService,
    private readonly reconferenciaDaChaveDeIa: ReconferenciaDaChaveDeIaService,
    private readonly paradasSemAssinatura: ParadasSemAssinaturaService,
    private readonly avisosDosTermos: AvisosDosTermosService,
    private readonly cobrancasDoMes: CobrancasDoMesService,
    private readonly fimDaAssinatura: FimDaAssinaturaService,
    private readonly resumoDasPessoas: ResumoDasPessoasService,
    private readonly cobrancasPix: CobrancasPixLoop,
    private readonly releitura: CobrancasReleituraLoop,
    private readonly avisoNoAsaas: AvisoNoAsaasLoop,
    private readonly midiaComIa: MidiaComIaService,
    private readonly criarDoZero: CriarDoZeroService,
    /** O hub da DMS: a falha de um laço vai também à lista de erros dele (desligado por padrão, `HUB_LIGADO`). */
    @Optional() private readonly hub?: HubDms,
  ) {}

  onApplicationBootstrap(): void {
    this.loops.push(
      this.loop('outbox', 100, 1_000, (n) => this.publisher.publishBatch(n)),
      this.loop('webhooks', 20, 1_000, (n) => this.deliverer.deliverBatch(n)),
      this.loop('inbox', 50, 2_000, (n) => this.inbox.processBatch(n)),
      this.loop('acoes', 20, 1_000, (n) => this.actions.runCycle(n)),
      this.loop('conexoes', 5, 2_000, (n) => this.conexoes.processarLote(n)),
      this.loop('sincronizacao', 3, 30_000, async (n) => (await this.sincronizacao.executarLote(n)).length),
      this.loop('vendas', 3, 30_000, async (n) => (await this.vendas.executarLote(n)).length),
      this.loop('conversas', 3, 30_000, async (n) => (await this.conversas.executarLote(n)).length),
      this.loop('sombra', 3, 60_000, async (n) => (await this.sombra.executarLote(n)).length),
      this.loop('revisao-semanal', 3, 60_000, async (n) => (await this.revisao.executarLote(n)).length),
      this.loop('revisao-email', 3, 60_000, async (n) => (await this.revisao.enviarLote(n)).length),
      this.loop('relatorio-mensal', 3, 60_000, async (n) => (await this.relatorio.executarLote(n)).length),
      this.loop('relatorio-email', 3, 60_000, async (n) => (await this.relatorio.enviarLote(n)).length),
      // O relatório da agência (A7, W7, parte 4b): o envio sozinho do dia 2 e o lembrete do dia 3; a fila é olhada de 5 em 5 minutos.
      this.loop('relatorio-da-agencia', 20, 300_000, async (n) => (await this.relatorioDaAgencia.enviarSozinhosLote(n)).length),
      this.loop('lembrete-da-agencia', 20, 300_000, async (n) => (await this.relatorioDaAgencia.lembretesLote(n)).length),
      // A recuperação da conta do Dono (A7, W8, parte 4b): os avisos de cada situação olhados a cada minuto; a troca no fim
      // da espera de 5 em 5 minutos; o expurgo dos documentos de hora em hora.
      this.loop('recuperacao-avisos', 20, 60_000, async (n) => (await this.recuperacao.avisosLote(n)).length),
      this.loop('recuperacao-troca', 20, 300_000, async (n) => (await this.recuperacao.aplicarLote(n)).length),
      this.loop('recuperacao-expurgo', 50, 3_600_000, (n) => this.recuperacao.expurgarLote(n)),
      // A propriedade pedida à DMS (A7, W8, parte 6a): os avisos a cada minuto; o expurgo e os rascunhos esquecidos de hora em hora.
      this.loop('propriedade-dms-avisos', 20, 60_000, async (n) => (await this.propriedadePelaDms.avisosLote(n)).length),
      this.loop('propriedade-dms-expurgo', 50, 3_600_000, (n) => this.propriedadePelaDms.expurgarLote(n)),
      this.loop('propriedade-dms-rascunhos', 50, 3_600_000, (n) => this.propriedadePelaDms.limparRascunhosLote(n)),
      this.loop('estrategista', 3, 60_000, async (n) => (await this.estrategista.executarLote(n)).length),
      // A rotina de segunda passa por todas as marcas devidas numa volta; repete em 10 minutos.
      this.loop('estrategista-agenda', MARCAS_POR_VOLTA, 600_000, async () => (await this.agenda.agendarLote()).length),
      // O calendário do plano de conteúdo (PC5, parte 2): a fila dos planos montando, a cada minuto.
      this.loop('plano-de-conteudo', 2, 60_000, async (n) => (await this.planoDeConteudo.executarLote(n)).length),
      // As alternativas para trocar um item (PC5, parte 3b): a pessoa está esperando, a cada 5 segundos.
      this.loop('plano-de-conteudo-trocas', 3, 5_000, async (n) => (await this.planoDeConteudo.executarTrocas(n)).length),
      this.loop('pesquisa', 3, 30_000, async (n) => (await this.pesquisa.executarLote(n)).length),
      // Quem pediu as peças está esperando: a fila do Criativo é olhada a cada 5 segundos.
      this.loop('criativo', 3, 5_000, async (n) => (await this.criativo.executarLote(n)).length),
      // O gasto de cada mudança, conferido depois da leitura da manhã: olha de 5 em 5 minutos o que falta conferir hoje.
      this.loop('conferencia-do-gasto', 100, 300_000, async (n) => (await this.conferencia.executarLote(n)).reduce((s, c) => s + c.conferidas, 0)),
      // Os avisos do ritmo da semana (plano da região, R7; D-RG-75), conferidos depois da leitura da manhã e refeitos quando
      // uma entrada muda: olha de 5 em 5 minutos; a Atenção só lê a conferência gravada.
      this.loop('conferencia-do-ritmo', 50, 300_000, async (n) => (await this.conferenciaDoRitmo.executarLote(n)).length),
      // As vendas confirmadas para o Google: cada conta com destino passa uma vez por hora; a fila das contas é olhada de 5 em 5 minutos.
      this.loop('conversoes-google', 2, 300_000, async (n) => (await this.conversoes.executarLote(n)).length),
      // Os pedidos que esperam com um impedimento: cada um é conferido de 15 em 15 minutos; a fila é olhada a cada minuto.
      this.loop('pedidos-que-esperam', 20, 60_000, async (n) => (await this.esperam.executarLote(n)).length),
      this.loop('pedidos-no-destino', 20, 60_000, async (n) => (await this.noDestino.executarLote(n)).length),
      // A rotina do CRM e mensageria: cada marca é olhada uma vez por dia; a fila das marcas é olhada de 5 em 5 minutos.
      this.loop('rotina-do-crm', 5, 300_000, async (n) => (await this.rotinaDoCrm.olharLote(n)).length),
      // A proposta aberta espera o texto: a fila da escrita é olhada a cada minuto.
      this.loop('escrita-do-crm', 3, 60_000, async (n) => (await this.rotinaDoCrm.escreverLote(n)).length),
      // O texto conferido vira rascunho de modelo no RegemCast; depois, cada rascunho é olhado de 15 em 15 minutos, até a Meta aprovar.
      this.loop('rascunho-do-crm', 3, 60_000, async (n) => (await this.rotinaDoCrm.rascunharLote(n)).length),
      this.loop('modelo-do-crm', 10, 300_000, async (n) => (await this.rotinaDoCrm.acompanharLote(n)).length),
      // O Perfil da Empresa no Google: as avaliações de cada loja a cada hora e os números uma vez por dia; a fila é olhada a cada minuto.
      this.loop('perfil-google', 3, 60_000, async (n) => (await this.perfil.executarLote(n)).length),
      // As lojas do Perfil que a procura não achou (o Google ainda não liberou o acesso, ou falhou): de novo uma vez por dia; a fila é olhada de 10 em 10 minutos.
      this.loop('perfil-lojas', 3, 600_000, (n) => this.conexoes.procurarLojasDeNovo(n)),
      // O Search Console: os números por dia e as buscas das semanas fechadas de cada site, uma vez por dia; a fila é olhada de 5 em 5 minutos.
      this.loop('search-console', 3, 300_000, async (n) => (await this.searchConsole.executarLote(n)).length),
      // Os números da região (plano da região, R2): os bairros do Censo uma vez e, para cada município com loja no mapa,
      // as tabelas do IBGE no prazo de cada uma; a fila é olhada a cada minuto (a loja posta no mapa agora é lida na volta seguinte).
      this.loop('regiao-fontes', 15, 60_000, async (n) => (await this.regiaoFontes.executarLote(n)).length),
      // Os restaurantes ativos pelo CNPJ da Receita (R2, parte 4): um arquivo do mês por volta (horas cada mês, em fluxo);
      // arquivo lido emenda o seguinte, o mês em dia confere de novo em 12 horas; a fila é olhada de 10 em 10 minutos.
      this.loop('regiao-cnpj', 1, 600_000, async () => ((await this.regiaoCnpj.executar()).situacao === 'arquivo_lido' ? 1 : 0)),
      // A mídia por região e por hora (R4, parte 1): as 4 semanas de cada conta de anúncio por hora (Meta e Google) e por
      // cidade (Google), uma vez por dia, só com a função `regiao` ligada; a fila é olhada de 5 em 5 minutos.
      this.loop('regiao-midia', 3, 300_000, async (n) => (await this.regiaoMidia.executarLote(n)).length),
      // O público nas redes (R4, parte 3): os seguidores, os toques no perfil e as visitas do Instagram e da Página, uma vez
      // por dia, e a cidade dos seguidores, uma vez por semana, só com a função `regiao` ligada; a fila é olhada de 5 em 5 minutos.
      this.loop('regiao-publico', 3, 300_000, async (n) => (await this.regiaoPublico.executarLote(n)).length),
      // Os interesses do Liame no Pulso (plano de conteúdo, PC4, parte 2): a lista somada dos municípios das lojas no mapa das
      // empresas com a função `plano_conteudo` ligada, na subida e a cada 6 horas; sem a ligação do Pulso, não faz nada.
      this.loop('pulso-interesses', 1, INTERVALO_DOS_INTERESSES_MS, async () => {
        await this.pulsoInteresses.executar();
        return 0;
      }),
      // O ritmo da semana (R7, parte 1b): no domingo, a partir das 16h na loja, o Gestor de tráfego monta o ritmo da semana
      // que vem e pede em Aprovações, só com as funções `regiao` e `ritmo_da_semana` ligadas; a fila é olhada de 10 em 10 minutos.
      // Só os pedidos feitos contam: com o lote cheio a volta seguinte continua na hora; senão, espera os 10 minutos.
      this.loop('ritmo-da-semana', 3, 600_000, async (n) => (await this.ritmoDaSemana.executarLote(n)).filter((r) => r.situacao === 'pedido').length),
      // Os passos do dia do ritmo aprovado (R7, parte 1b-2): a verba de cada campanha no começo do dia, a volta à de antes
      // e o fim do ritmo; de 5 em 5 minutos, e na hora quando o lote de pedidos encheu.
      this.loop('ritmo-do-dia', 20, 300_000, async (n) => (await this.ritmoDaSemana.executarPassos(n)).filter((r) => r.situacao === 'pedido').length),
      // Os testes de criativo (R8): com a campanha de teste criada na Meta, a rotina pede os dois cupons pelo teste aprovado,
      // deixa o teste pronto quando os dois existem e liga cada cupom à campanha de teste; de 2 em 2 minutos, e na hora
      // quando o lote andou. Só com a função `teste_de_criativo` ligada.
      this.loop('testes-de-criativo', 10, 120_000, async (n) => (await this.testesDeCriativo.executarLote(n)).filter((r) => r.situacao === 'cupom_pedido' || r.situacao === 'pronto').length),
      // A medida dos testes de região (R8, D-RG-102): o teste terminado ganha o resultado pelos pedidos do Regem dos 14 dias,
      // uma vez; a leitura que falha volta em 1 hora (passados 7 dias do fim, fica "sem leitura"). Não encerra o teste nem
      // mexe na Meta. De 10 em 10 minutos, e na hora quando o lote mediu cheio. Só com a função `teste_de_regiao` ligada.
      this.loop('testes-de-regiao', 5, 600_000, async (n) => (await this.testesDeRegiao.executarLote(n)).filter((r) => r.situacao === 'medido').length),
      // Hub DMS (F2, A3): as leituras do RegemCast pelas duas credenciais, comparadas; cada conta uma vez por hora, só
      // com a função `comparacao_dms_id` ligada e o aplicativo do Liame no DMS ID configurado; a fila é olhada de 5 em 5 minutos.
      this.loop('comparacao-dms-id', 2, 300_000, async (n) => (await this.comparacao.executarLote(n)).length),
      // As fotos apagadas e os envios que não terminaram (A6, Z4): o arquivo sai do armazenamento e depois a linha; a fila é olhada a cada minuto.
      this.loop('fotos', 20, 60_000, async (n) => (await this.fotos.executarLote(n)).length),
      // Os números de cada post nas redes (A6, Z7, parte c): cada canal publicado uma hora depois de sair e depois uma vez
      // por dia, por 30 dias; a fila é olhada de 5 em 5 minutos, só com a função dos posts ligada.
      this.loop('posts-numeros', 5, 300_000, async (n) => (await this.numerosDosPosts.executarLote(n)).length),
      // "Do seu Instagram" (A6, Z10, parte 5): as publicações de cada conta do Instagram ligada a uma marca, com os
      // números, uma vez por dia; a fila é olhada de 5 em 5 minutos (a conta recém-ligada é lida na volta seguinte), só
      // com as funções `fotos` e `videos` ligadas.
      this.loop('do-seu-instagram', 3, 300_000, async (n) => (await this.doSeuInstagram.executarLote(n)).length),
      // Comentários (A6, Z11, parte 1): os comentários dos posts dos últimos 30 dias de cada Instagram e de cada Página
      // ligados a uma marca, a cada 15 minutos por conta; a fila é olhada a cada minuto (o "Ler agora" sai na volta
      // seguinte), só com a função `comentarios` ligada.
      this.loop('comentarios', 5, 60_000, async (n) => (await this.comentarios.executarLote(n)).length),
      // O Direct do Instagram (A6, Z12, parte 1; D-A6-108): as conversas de cada Instagram ligado a uma marca com o Direct
      // ligado, a cada minuto por conta (por consulta, enquanto o app do Liame estiver em desenvolvimento na Meta), só com
      // a função `direct` ligada e o Regem conferido (D-A6-107); a fila é olhada a cada 20 segundos.
      this.loop('direct', 10, 20_000, async (n) => (await this.direct.executarLote(n)).length),
      // O atendimento automático do Direct (A6, Z12, parte 5a; D-A6-115): a mensagem da pessoa que a leitura trouxe, nas
      // marcas com o automático ligado, vira a resposta pronta pelo trilho (o elogio, a resposta ao story, a menção), com o
      // portão de novo no pedido e na execução; o que não é dele fica com uma pessoa. Olhada a cada 15 segundos.
      this.loop('direct-automatico', 10, 15_000, async (n) => (await this.directAutomatico.executarLote(n)).length),
      // Os melhores momentos (A6, Z16, parte 3; D-A6-151): os quadros que o serviço de montagem tirou vão ao Social media, e a
      // proposta conferida pela régua fica pronta para a pessoa, que espera na gaveta: a fila é olhada a cada 5 segundos. A
      // limpeza solta a leitura parada há 10 minutos e dá por perdido o pedido que esperou mais de uma hora, de minuto em minuto.
      this.loop('cortes-do-social', 3, 5_000, async (n) => (await this.cortesDoSocial.executarLote(n)).length),
      this.loop('cortes-do-social-limpeza', 100, 60_000, () => this.cortesDoSocial.limparLote()),
      // Os pedidos do Social media para os comentários (A6, Z11, parte 2d-2): a leitura dos comentários abre a vez de cada
      // um que pede uma ação da marca (com a função `comentarios_sugeridos` ligada); a fila é olhada a cada 30 segundos.
      // Quem espera a vez (uma chave desligada, sem a rota do modelo, o limite) volta em uma hora.
      this.loop('pedidos-dos-comentarios', 5, 30_000, async (n) => (await this.pedidosDosComentarios.executarLote(n)).length),
      // O tipo do comentário pela IA (A6, Z11, parte 2d-4c): a mesma leitura abre a vez do comentário que a regra deixou
      // sem tipo; com o tipo decidido, a vez do pedido abre junto e entra na fila de cima. Olhada a cada 30 segundos.
      this.loop('tipos-dos-comentarios', 5, 30_000, async (n) => (await this.tiposDosComentarios.executarLote(n)).length),
      // A retirada (A6, Z11, parte 2d-5): o pedido do Social media que espera a decisão sai de Aprovações quando o
      // comentário foi respondido direto na rede, ocultado, editado ou apagado. Só confere o que a leitura trouxe de novo.
      this.loop('retiradas-dos-comentarios', 10, 60_000, async (n) => (await this.pedidosDosComentarios.executarRetiradas(n)).length),
      // Ao ligar o atendimento automático (A6, Z11, parte 2e-1b): o elogio e a marcação que esperavam em Aprovações, das
      // 24 horas antes de ligar, viram a resposta automática. Só anda com a marca ligada; de minuto em minuto.
      this.loop('automatico-ao-ligar', 10, 60_000, async (n) => (await this.pedidosDosComentarios.executarConversoes(n)).length),
      // As sugestões de resposta do Social media (A6, Z6): a avaliação nova entra na fila na leitura do Perfil que a
      // trouxe, e o "Pedir outras" entra quando a pessoa pede, com ela esperando na tela de Aprovações (P31): por isso a
      // fila é olhada de 15 em 15 segundos (a do "Pedir outras" primeiro). Quem espera a vez (a IA desligada, o limite)
      // volta em uma hora.
      this.loop('sugestoes-de-resposta', 3, 15_000, async (n) => (await this.sugestoes.executarLote(n)).length),
      // O pedido do Social media cuja avaliação mudou ou foi respondida direto no Google sai de Aprovações (P31); a
      // avaliação chega pela leitura do Perfil, de hora em hora: a fila é olhada de 5 em 5 minutos.
      this.loop('sugestoes-retirada', 20, 300_000, async (n) => (await this.sugestoes.retirarLote(n)).length),
      // Os posts do Social media (A6, Z6, os posts; D-A6-60): de hora em hora, a vez dos dias de amanhã e de depois de
      // amanhã que têm item na pauta aprovada abre (com a função ligada para a marca); a fila é olhada a cada minuto.
      // Quem espera a vez (a IA desligada, sem rede, sem Fotos, o limite) volta em uma hora.
      this.loop('posts-sugeridos-abrir', 200, 3_600_000, (n) => this.postsSugeridos.abrir(n)),
      this.loop('posts-sugeridos', 3, 60_000, async (n) => (await this.postsSugeridos.executarLote(n)).length),
      // As peças da semana (PC6, parte 1; D-PC-24 e D-PC-25): de 10 em 10 minutos, a vez da semana cujo lote chegou a hora
      // abre (a que começa em menos de 5 dias, logo depois de aprovar o calendário: o lote em até 24 horas); a fila é
      // olhada a cada minuto. Quem espera (a IA desligada, sem rede, a foto a produzir) volta na hora dela.
      this.loop('pecas-da-semana-abrir', 200, 600_000, (n) => this.pecasDaSemana.abrir(n)),
      this.loop('pecas-da-semana', 2, 60_000, async (n) => (await this.pecasDaSemana.executarLote(n)).length),
      // A IA no material (PC15, parte 2; §18.5): a cada minuto, a vez dos itens no nível "Ajustes com IA" abre (ou fica
      // a original, com o motivo); a fila é olhada a cada 15 segundos, dois itens por volta (a receita, a edição pelo DMS
      // Graph e o Compliance da imagem levam perto de um minuto). A peça da semana espera a vez da IA na foto.
      this.loop('midia-com-ia-abrir', 200, 60_000, (n) => this.midiaComIa.abrir(n)),
      this.loop('midia-com-ia', 2, 15_000, async (n) => (await this.midiaComIa.executarLote(n)).length),
      // Criar a imagem e o vídeo do zero pela chave de IA da empresa (A7, W15d): a fila do pedido da pessoa é olhada a cada
      // 15 segundos, um item por volta (o gerador leva até 3 minutos na imagem e 10 no vídeo). Os quadros do vídeo são do
      // `liame-render`; a conferência deles volta para cá.
      this.loop('criar-do-zero', 1, 15_000, async (n) => (await this.criarDoZero.executarLote(n)).length),
      // As contas de referência do plano (PC16, parte 1; D-PC-68): a cada minuto, as que esperam a leitura pelo Business
      // Discovery da Meta, uma chamada por conta; o plano não espera. O limite da Meta volta na hora que ela pede.
      this.loop('contas-de-referencia', 5, 60_000, async (n) => (await this.contasDeReferencia.executarLote(n)).length),
      // Medir e ajustar o plano de conteúdo (PC8, parte 1; D-PC-27 e D-PC-28): de 10 em 10 minutos, a vez das medidas dos
      // itens que saíram abre; a fila das medidas é olhada a cada minuto (a que espera a leitura volta em 20 minutos, e o
      // Story é lido antes de 24 horas). De 10 em 10 minutos, o ajuste vencido expira e o da segunda às 9h nasce.
      this.loop('medidas-do-plano-abrir', 200, 600_000, (n) => this.medidasDoPlano.abrir(n)),
      this.loop('medidas-do-plano', 10, 60_000, async (n) => (await this.medidasDoPlano.executarLote(n)).length),
      // A campanha do destaque (PC9, parte 3; D-PC-59): a escolha da segunda às 9h sai na mesma volta do ajuste da semana.
      this.loop('ajuste-do-plano', 200, 600_000, async (n) => (await this.ajusteDoPlano.executar(n)) + (await this.campanhaDoDestaque.executar(n))),
      // As sugestões de campanha do plano (PC9, parte 2; D-PC-52 a D-PC-58 e D-PC-62): de 10 em 10 minutos, a marca com a
      // conta do Instagram conectada ganha a vez; a fila é olhada a cada minuto, em lotes de 5, e cada marca volta em 3
      // horas (sem a função, sem o Instagram ou sem a conta de anúncios, em 6). Sem IA, sem a Meta: nada vira campanha daqui.
      this.loop('sugestoes-de-campanha-abrir', 500, 600_000, (n) => this.sugestoesDeCampanha.abrir(n)),
      this.loop('sugestoes-de-campanha', 5, 60_000, async (n) => (await this.sugestoesDeCampanha.executarLote(n)).length),
      // O resumo do marketing para o Mister do Regem (PC10; D-PC-12): a vez de cada loja do Regem de 15 em 15 minutos (o
      // resumo da segunda às 07:00, o do dia e os avisos), a fila do envio a cada 30 segundos.
      this.loop('resumo-mister-abrir', 500, 600_000, (n) => this.resumoMister.abrir(n)),
      this.loop('resumo-mister', 5, 60_000, async (n) => (await this.resumoMister.executarLote(n)).length),
      this.loop('resumo-mister-envio', 10, 30_000, async (n) => (await this.resumoMister.enviarLote(n)).length),
      // O pedido do próximo plano pelo Mister (P55; D-PC-97 a D-PC-102): o aviso do Regem põe a loja na vez, olhada a cada
      // 10 segundos; sem aviso, cada loja com a permissão é lida a cada 10 minutos (o pedido vence em 1 hora). A fila dos
      // pedidos cria o plano, olha a montagem e manda a resposta.
      this.loop('pedidos-pelo-mister-abrir', 500, 600_000, (n) => this.pedidosPeloMister.abrir(n)),
      this.loop('pedidos-pelo-mister-ler', 5, 10_000, async (n) => (await this.pedidosPeloMister.executarLote(n)).length),
      this.loop('pedidos-pelo-mister', 10, 10_000, async (n) => (await this.pedidosPeloMister.cuidarLote(n)).length),
      // O raio-x das imagens (PC2, parte 1; D-PC-7): de 10 em 10 minutos, as publicações que a leitura do Instagram guarda
      // ganham a vez da leitura da imagem (a mídia que mudou volta para a fila); a fila é olhada a cada minuto, em lotes de
      // 5 (o lote cheio emenda o seguinte). Só com a função `plano_conteudo`; sem IA; só o arquivo da miniatura da Meta.
      this.loop('imagens-do-raio-x-abrir', 200, 600_000, (n) => this.imagensDoRaioX.abrir(n)),
      this.loop('imagens-do-raio-x', 5, 60_000, async (n) => (await this.imagensDoRaioX.executarLote(n)).length),
      // O estilo das miniaturas com IA (PC2, parte 4; D-PC-7 e D-PC-33): a fila das marcas com a descrição ligada (a
      // leitura ao ligar, a do "Ler de novo" e a dos 30 dias) é olhada a cada minuto, em lotes de 2. Sem a rota de modelo
      // da tarefa, a marca espera "ainda não liberada", sem baixar nada e sem custo.
      this.loop('estilo-das-miniaturas', 2, 60_000, async (n) => (await this.estiloDasMiniaturas.executarLote(n)).length),
      // A biblioteca de Fotos por código (PC3, parte 1; D-PC-37): de 10 em 10 minutos, as fotos e os vídeos que já estavam
      // em Fotos ganham a vez da análise (atrás das que acabam de entrar, que o envio põe na frente); a fila é olhada de 15
      // em 15 segundos (a pessoa que enviou espera o aviso), em lotes de 10 (o lote cheio emenda o seguinte). Só com a
      // função `plano_conteudo`; sem IA; só o armazenamento do próprio Liame.
      this.loop('qualidade-das-fotos-abrir', 200, 600_000, (n) => this.qualidadeDasFotos.abrir(n)),
      this.loop('qualidade-das-fotos', 10, 15_000, async (n) => (await this.qualidadeDasFotos.executarLote(n)).length),
      // Trazer do Instagram para Fotos (PC3, parte 3; D-PC-38; migration 0183): a fila dos posts pedidos ("Trazer para Fotos"
      // na frente de "Trazer todos os que dá") é olhada de 10 em 10 segundos (a pessoa vê "Trazendo"), em lotes de 3, um
      // post de cada vez (o lote cheio emenda o seguinte); de 10 em 10 minutos, a medida de novo do post de origem que
      // ainda contava. Só com as funções `fotos`, `videos` e `plano_conteudo`; sem IA; a Meta e o armazenamento do Liame.
      this.loop('trazer-do-instagram', 3, 10_000, async (n) => (await this.trazerDoInstagram.executarLote(n)).length),
      this.loop('trazer-do-instagram-medir', 20, 600_000, (n) => this.trazerDoInstagram.medirLote(n)),
      // Plano e cobrança (A7, W1): cada assinatura passa uma vez por dia, no começo do dia da empresa; a fila é olhada
      // de 5 em 5 minutos. Com a função `cobranca` desligada, a assinatura espera parada.
      this.loop('assinaturas', 20, 300_000, async (n) => (await this.assinaturas.executarLote(n)).length),
      // O aviso do atraso por e-mail (A7, W3, parte 2): no 1º, no 7º, no 10º e no 30º dia, a quem paga, uma vez por
      // fatura, dia e pessoa; olhado de 30 em 30 minutos, em páginas por todas as assinaturas em atraso.
      this.loop('avisos-de-atraso', 100, 1_800_000, async (n) => (await this.avisosDeAtraso.executarLote(n)).length),
      // O aviso do apagamento por e-mail (A7, W3, parte 4b; D-A7-107): 7 dias antes e na véspera do dia em que os dados
      // saem, a quem paga, uma vez por assinatura, dia, aviso e pessoa; olhado de 30 em 30 minutos, em páginas.
      this.loop('avisos-do-apagamento', 100, 1_800_000, async (n) => (await this.avisosDoApagamento.executarLote(n)).length),
      // Os e-mails da chave de IA ao Dono (A7, W15e; D-A7-120): informada, trocada, apagada, caiu, voltou e o teto próprio;
      // a entrega nasce com o evento e sai aqui, de minuto em minuto (a queda é avisada na hora).
      this.loop('avisos-da-chave-de-ia', 50, 60_000, async (n) => (await this.avisosDaChaveDeIa.executarLote(n)).length),
      // A reconferência da chave de IA parada há 30 dias (A7, W15e): a conferência barata, sem gerar conteúdo; olhada de hora
      // em hora (o relógio recomeça a cada deploy), e cada chave volta só depois de mais 30 dias parada.
      this.loop('reconferencia-da-chave-de-ia', 20, 3_600_000, async (n) => (await this.reconferenciaDaChaveDeIa.executarLote(n)).length),
      // A equipe parada sem assinatura paga (A7, W3, parte 4c; D-A7-108): a marca da empresa com a cobrança ligada que não
      // tem assinatura paga para; a que passou a ter (ou teve a cobrança desligada) volta; de 5 em 5 minutos, em páginas.
      this.loop('paradas-sem-assinatura', 200, 300_000, async (n) => (await this.paradasSemAssinatura.executarLote(n)).length),
      // Os e-mails dos Termos novos (A7, W14, parte 14c; D-A7-90): o aviso no dia da versão nova, o lembrete 7 dias antes
      // (só para quem não aceitou) e a retirada; uma vez por versão, tipo e pessoa; olhados de 30 em 30 minutos.
      this.loop('avisos-dos-termos', 100, 1_800_000, async (n) => (await this.avisosDosTermos.executarLote(n)).length),
      // A cobrança do mês por e-mail, com o código do PIX (A7; D-A7-17, D-A7-44): a fatura do período seguinte que já tem a
      // cobrança no Asaas, a quem paga, uma vez por fatura e pessoa; olhada de 30 em 30 minutos.
      this.loop('cobranca-do-mes', 100, 1_800_000, async (n) => (await this.cobrancasDoMes.executarLote(n)).length),
      // O apagamento no fim da assinatura (A7, W3, parte 4a; D-A7-106): a marca que chegou ao dia (o fim + 30 dias, ou o
      // 60º dia de atraso), sem assinatura viva e sem nada pendente no Asaas, sai sozinha ou com a empresa inteira;
      // olhado de hora em hora, a partir da meia-noite do dia no fuso da empresa.
      this.loop('fim-da-assinatura', 20, 3_600_000, async (n) => (await this.fimDaAssinatura.executarLote(n)).length),
      // O resumo da semana do que cada pessoa fez na conta, por e-mail ao Dono (A7, W8; ADR-017; D-A7-53): às segundas,
      // a partir das 8h no fuso da empresa, uma vez por empresa, semana e Dono; olhado de 30 em 30 minutos.
      this.loop('resumo-das-pessoas', 100, 1_800_000, async (n) => (await this.resumoDasPessoas.executarLote(n)).length),
      // O PIX pelo Asaas (A7, W2a): a fatura que nasce ganha a cobrança no Asaas; a fila é olhada a cada 30 segundos
      // (a primeira mensalidade nasce com a pessoa assinando, e o QR Code também pode ser pedido por ela na hora).
      this.loop('cobrancas-pix', 10, 30_000, async (n) => (await this.cobrancasPix.executarLote(n)).length),
      // A releitura (W2a, parte 2): o aviso do Asaas marca a fatura para reler na hora, e a pessoa que pagou espera ver
      // a fatura paga; a fila é olhada a cada 15 segundos. Sem aviso, cada cobrança é relida uma vez por dia.
      this.loop('cobrancas-releitura', 10, 15_000, async (n) => (await this.releitura.executarLote(n)).length),
      // O aviso do Liame no Asaas (W2a, parte 3a): conferido na subida do worker e depois uma vez por dia; a vez é olhada
      // de 10 em 10 minutos. Sem a chave e o token do Asaas, não faz nada.
      this.loop('aviso-no-asaas', 1, 600_000, async () => ((await this.avisoNoAsaas.executar()) ? 1 : 0)),
    );
  }

  async onApplicationShutdown(): Promise<void> {
    this.stopped = true;
    for (const wake of this.wakeups) wake();
    await Promise.all(this.loops);
  }

  private async loop(name: string, batch: number, idleMs: number, run: (batch: number) => Promise<number>): Promise<void> {
    while (!this.stopped) {
      let done = 0;
      try {
        done = await run(batch);
        const quedas = this.falhas.passou(name);
        if (quedas) this.logger.log(`${name}: o banco voltou, depois de ${quedas} queda(s) seguida(s)`);
      } catch (err) {
        const mensagem = err instanceof Error ? err.message : String(err);
        const { nivel, seguidas } = this.falhas.falhou(name, err);
        if (nivel === 'aviso') {
          this.logger.warn(`${name}: queda passageira do banco (${seguidas}ª seguida; vira erro na ${PASSAGEIRAS_ATE_ERRO}ª): ${mensagem}`);
        } else {
          this.logger.error(seguidas ? `${name}: o banco falhou ${seguidas} vezes seguidas: ${mensagem}` : `${name}: ${mensagem}`);
          this.hub?.erro(erroDoLaco(name, err));
        }
      }
      if (done < batch) await this.sleep(idleMs);
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const wake = () => {
        clearTimeout(timer);
        this.wakeups.delete(wake);
        resolve();
      };
      const timer = setTimeout(wake, ms);
      this.wakeups.add(wake);
    });
  }
}
