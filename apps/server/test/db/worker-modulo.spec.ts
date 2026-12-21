import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';
import { ChavesDaEmpresa } from '../../src/ai/chave-da-empresa.js';
import { ExplicarService } from '../../src/ai/explicar/explicar.service.js';
import { AiGateway } from '../../src/ai/gateway.js';
import { CustoDasPecasService } from '../../src/criativo/custo.service.js';
import { CambioService } from '../../src/worker/cambio.service.js';
import { EstrategistaAgenda } from '../../src/worker/estrategista-agenda.js';
import { EstrategistaLoop } from '../../src/worker/estrategista-loop.js';
import { EstiloDasMiniaturasRotina } from '../../src/worker/estilo-das-miniaturas.service.js';
import { EstrategistaService } from '../../src/worker/estrategista.service.js';
import { ImagensDoRaioXService } from '../../src/worker/imagens-do-raio-x.service.js';
import { PesquisaLoop } from '../../src/worker/pesquisa-loop.js';
import { PesquisadorService } from '../../src/worker/pesquisa.service.js';
import { QueueService } from '../../src/worker/queue.service.js';
import { RelatorioMensalLoop } from '../../src/worker/relatorio-mensal-loop.js';
import { RelatorioMensalService } from '../../src/worker/relatorio-mensal.service.js';
import { RevisaoSemanalLoop } from '../../src/worker/revisao-semanal-loop.js';
import { RevisaoSemanalService } from '../../src/worker/revisao-semanal.service.js';
import { SombraLoop } from '../../src/worker/sombra-loop.js';
import { PedidosPeloMisterRotina } from '../../src/worker/pedidos-pelo-mister.service.js';
import { ResumoMisterRotina } from '../../src/worker/resumo-mister.service.js';
import { SugestoesDeCampanhaRotina } from '../../src/worker/sugestoes-de-campanha.service.js';
import { AvisosDaChaveDeIaService } from '../../src/worker/avisos-da-chave-de-ia.service.js';
import { ReconferenciaDaChaveDeIaService } from '../../src/worker/reconferencia-da-chave-de-ia.service.js';
import { WorkerModule } from '../../src/worker/worker.module.js';
import { hasDb } from './env.js';

// O worker não tem rota: se faltar um provedor no módulo dele, o erro só aparece na subida, em produção.
// Aqui o módulo é montado como na subida (`compile` cria todos os provedores) sem iniciar laço nenhum:
// `onApplicationBootstrap` não é chamado.

describe.skipIf(!hasDb)('módulo do worker: todas as dependências se resolvem', () => {
  it('monta os provedores, com a revisão da semana, o relatório do mês, a fila do Estrategista e o que elas usam (resultados, avisos, leituras da IA e o gateway)', async () => {
    const modulo = await Test.createTestingModule({ imports: [WorkerModule] }).compile();
    try {
      expect(modulo.get(RevisaoSemanalLoop)).toBeInstanceOf(RevisaoSemanalLoop);
      expect(modulo.get(RevisaoSemanalService)).toBeInstanceOf(RevisaoSemanalService);
      expect(modulo.get(RelatorioMensalLoop)).toBeInstanceOf(RelatorioMensalLoop);
      expect(modulo.get(RelatorioMensalService)).toBeInstanceOf(RelatorioMensalService);
      expect(modulo.get(ExplicarService)).toBeInstanceOf(ExplicarService);
      expect(modulo.get(SombraLoop)).toBeInstanceOf(SombraLoop);
      expect(modulo.get(EstrategistaLoop)).toBeInstanceOf(EstrategistaLoop);
      expect(modulo.get(EstrategistaService)).toBeInstanceOf(EstrategistaService);
      expect(modulo.get(EstrategistaAgenda)).toBeInstanceOf(EstrategistaAgenda);
      expect(modulo.get(PesquisaLoop)).toBeInstanceOf(PesquisaLoop);
      expect(modulo.get(PesquisadorService)).toBeInstanceOf(PesquisadorService);
      // O câmbio de referência (D-A3-14) roda pela fila agendada: a fila precisa achar o serviço.
      expect(modulo.get(CambioService)).toBeInstanceOf(CambioService);
      expect(modulo.get(QueueService)).toBeInstanceOf(QueueService);
      // O raio-x das imagens (PC2, parte 1): a rotina e o que ela usa (a função e o banco).
      expect(modulo.get(ImagensDoRaioXService)).toBeInstanceOf(ImagensDoRaioXService);
      // O estilo das miniaturas com IA (PC2, parte 4): a rotina e o que ela usa (a função, o banco e o gateway).
      expect(modulo.get(EstiloDasMiniaturasRotina)).toBeInstanceOf(EstiloDasMiniaturasRotina);
      // As sugestões de campanha do plano (PC9, parte 2): a rotina e o que ela usa (a função, o banco e o ranking do cardápio).
      expect(modulo.get(SugestoesDeCampanhaRotina)).toBeInstanceOf(SugestoesDeCampanhaRotina);
      // O resumo do marketing para o Mister (PC10): a rotina e o que ela usa (as funções das telas do plano, o cofre, as datas).
      expect(modulo.get(ResumoMisterRotina)).toBeInstanceOf(ResumoMisterRotina);
      // O pedido de plano pelo Mister (P55): a rotina e o que ela usa (o serviço do plano, a fonte da criação, o cofre).
      expect(modulo.get(PedidosPeloMisterRotina)).toBeInstanceOf(PedidosPeloMisterRotina);
      // A chave de IA da empresa (A7, W15e): os e-mails ao Dono e a reconferência diária, com a leitura da chave do gateway.
      expect(modulo.get(AvisosDaChaveDeIaService)).toBeInstanceOf(AvisosDaChaveDeIaService);
      expect(modulo.get(ReconferenciaDaChaveDeIaService)).toBeInstanceOf(ReconferenciaDaChaveDeIaService);
      // O gateway e a conferência do Criativo recebem a leitura da chave: a injeção é opcional e, sem ela, tudo iria
      // calado pela chave do Liame.
      const chaves = modulo.get(ChavesDaEmpresa);
      expect(chaves).toBeInstanceOf(ChavesDaEmpresa);
      expect(modulo.get(AiGateway)).toHaveProperty('chaves', chaves);
      expect(modulo.get(CustoDasPecasService)).toHaveProperty('chaves', chaves);
    } finally {
      await modulo.close();
    }
  });
});
