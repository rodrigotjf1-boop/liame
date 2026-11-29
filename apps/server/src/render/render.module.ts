import type { Database } from '@liame/database';
import { type BeforeApplicationShutdown, Injectable, Logger, Module, type OnApplicationBootstrap } from '@nestjs/common';
import { ambienteDoProcesso } from '../config.js';
import { DATABASE, DatabaseModule } from '../database/database.module.js';
import { FlagService } from '../flags/flag.service.js';
import { ArmazemModule } from '../imagens/armazem.module.js';
import { TelemetryLifecycle } from '../telemetry.lifecycle.js';
import { configDoMontador, MONTADOR, MontadorRemotion } from '../video/montador.js';
import { quadrosDoVideo } from '../video/quadros.js';
import { REDUTOR, RedutorFfmpeg } from '../video/redutor.js';
import { MontagemDoVideo } from '../worker/montagem-do-video.js';
import { QuadrosDosCortes, TIRAR_QUADROS } from '../worker/quadros-dos-cortes.js';
import { ReducaoDoVideo } from '../worker/reducao-do-video.js';

// O serviço de montagem do vídeo (`liame-render`, A6 · Z15 parte 2b; D-A6-139): a fila do vídeo montado; desde a Z10
// parte 3b (D-A6-149), a da cópia do vídeo para o Instagram; e, desde a Z16 (D-A6-151), a dos quadros do pedido dos
// cortes; num processo à parte da API e do worker, com 2 núcleos e 3 GB no EasyPanel. Um por vez: o montado primeiro (a
// pessoa espera na gaveta), depois os quadros dos cortes (a pessoa também espera, mas é mais rápido) e por fim a cópia
// para o Instagram; com as filas vazias, olha de novo em 5 segundos (as consultas usam os índices parciais das filas).

/** Com a fila vazia, a próxima olhada. */
const ESPERA_DA_FILA_MS = 5_000;
/** De quanto em quanto tempo os pedidos parados no meio são soltos. */
const SOLTAR_PARADOS_MS = 5 * 60_000;

@Injectable()
export class LacoDaMontagem implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger('liame-render');
  private parar = false;
  private acordar: (() => void) | null = null;
  private rodando: Promise<void> | null = null;

  constructor(
    private readonly montagem: MontagemDoVideo,
    private readonly reducao: ReducaoDoVideo,
    private readonly quadros: QuadrosDosCortes,
  ) {}

  onApplicationBootstrap(): void {
    this.rodando = this.rodar();
  }

  private esperar(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const t = setTimeout(() => {
        this.acordar = null;
        resolve();
      }, ms);
      this.acordar = () => {
        clearTimeout(t);
        this.acordar = null;
        resolve();
      };
    });
  }

  private async rodar(): Promise<void> {
    let soltou = 0;
    while (!this.parar) {
      try {
        if (Date.now() - soltou >= SOLTAR_PARADOS_MS) {
          soltou = Date.now();
          await this.montagem.soltarParados();
          await this.quadros.soltarParados();
          await this.reducao.soltarParados();
        }
        const vez = await this.montagem.vez();
        if (vez) {
          this.logger.log(`vídeo ${vez.id}: ${vez.situacao}`);
          continue;
        }
        const cortes = await this.quadros.vez();
        if (cortes) {
          this.logger.log(`pedido dos cortes ${cortes.id}: ${cortes.situacao} (${cortes.quadros} quadros)`);
          continue;
        }
        const copia = await this.reducao.vez();
        if (copia) {
          this.logger.log(`vídeo ${copia.id}: cópia para o Instagram ${copia.situacao}`);
          continue;
        }
      } catch (err) {
        // A fila não para por uma falha de banco ou de armazenamento: tenta de novo na próxima olhada.
        this.logger.error(`a volta da fila falhou (${err instanceof Error ? err.message : String(err)})`);
      }
      await this.esperar(ESPERA_DA_FILA_MS);
    }
  }

  /** Antes de o banco fechar: o pedido em montagem volta à fila, e o laço para. */
  async beforeApplicationShutdown(): Promise<void> {
    this.parar = true;
    this.acordar?.();
    await this.montagem.devolverAtual().catch((err: unknown) => this.logger.error(`não deu para devolver o pedido à fila (${err instanceof Error ? err.message : String(err)})`));
    await this.quadros.devolverAtual().catch((err: unknown) => this.logger.error(`não deu para devolver o pedido dos cortes à fila (${err instanceof Error ? err.message : String(err)})`));
    await this.reducao.devolverAtual().catch((err: unknown) => this.logger.error(`não deu para devolver a cópia à fila (${err instanceof Error ? err.message : String(err)})`));
  }

  /** Para os testes: espera o laço terminar. */
  terminou(): Promise<void> {
    return this.rodando ?? Promise.resolve();
  }
}

@Module({
  imports: [DatabaseModule, ArmazemModule],
  providers: [
    TelemetryLifecycle,
    // As funções (a `plano_conteudo` decide se o vídeo sai com as cores da marca; plano de conteúdo, PC2), lidas do banco
    // como na API e no worker. O serviço tem só as variáveis da fila (sem APP_URL, e-mail nem âncora da auditoria), então
    // não carrega a configuração inteira: o FlagService recebe só o ambiente (`NODE_ENV`).
    { provide: FlagService, inject: [DATABASE], useFactory: (database: Database | null) => new FlagService(database, { env: ambienteDoProcesso() }) },
    { provide: MONTADOR, useFactory: () => new MontadorRemotion(configDoMontador()) },
    { provide: REDUTOR, useFactory: () => new RedutorFfmpeg() },
    { provide: TIRAR_QUADROS, useValue: (arquivo: string, opcoes: { quantos: number; duracaoMs: number }) => quadrosDoVideo(arquivo, opcoes) },
    MontagemDoVideo,
    QuadrosDosCortes,
    ReducaoDoVideo,
    LacoDaMontagem,
  ],
})
export class RenderModule {}
