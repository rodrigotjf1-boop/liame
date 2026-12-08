import type { Database } from '@liame/database';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { ClienteConector } from '../connectors/cliente-http.js';
import { enderecosDasPlataformas } from '../connectors/enderecos.js';
import { versaoRegistrada } from '../connectors/tipos.js';
import { DATABASE } from '../database/database.module.js';
import { FlagService } from '../flags/flag.service.js';
import { ARMAZEM_DE_IMAGENS, type ArmazemDeImagens } from '../imagens/armazem.js';
import { VaultService } from '../vault/vault.service.js';
import { conjuntosNaMeta } from '../campanhas/conjuntos-na-meta.js';
import { publicoNoRaio } from '../campanhas/publico-no-raio.js';
import { centrosDosBairros } from '../worker/centros-dos-bairros.js';
import { caminhoDaBebida } from '../criativo/bebida.js';
import { type CaminhoDaBebidaNaCampanha, type CupomDaCampanha, campanhaNovaNaMetaConnector } from './campanha-nova-na-meta.js';
import { regemCupomConnector } from './regem-cupom.js';
import { testeDeCriativoNaMetaConnector } from './teste-de-criativo-na-meta.js';
import { metaAnunciosConnector } from './meta-anuncios.js';

/**
 * O cupom exclusivo da campanha do destaque pelo conector de cupom do Regem (PC9, parte 3; D-PC-61): a escrita no Regem
 * ligada para a empresa (`regem_write`), a loja conectada e a ligação que cria cupom; criar e desativar como o cupom que
 * nasce sem a campanha do Liame ligada (o da mensagem). Os testes ligam o conector por aqui também.
 */
export function cupomDaCampanhaPeloRegem(flags: FlagService): CupomDaCampanha {
  return {
    conferir: async (tx, alvo) => {
      const ligada = await flags.isEnabled(regemCupomConnector.writeFlag, flags.context({ tenantId: alvo.tenantId, accountId: alvo.lojaId }));
      if (!ligada) return 'A criação de cupom no Regem não está ligada para esta empresa.';
      return regemCupomConnector.conferirCupomDaMensagem(tx, alvo);
    },
    criar: (tx, alvo) => regemCupomConnector.criarCupomDaMensagem(tx, alvo),
    desativar: (tx, alvo) => regemCupomConnector.desativarCupomDaMensagem(tx, alvo),
  };
}

/**
 * O caminho do anúncio de bebida da campanha nova (A4, X10, parte c; D-A4-50): a função `anuncio_bebida` da empresa e o
 * ajuste da marca, lidos na hora, como no Criativo (`caminhoDaBebida`). Os testes ligam o conector por aqui também.
 */
export function bebidaDaCampanhaPelasFlags(flags: FlagService): CaminhoDaBebidaNaCampanha {
  return async (tx, alvo) => (await caminhoDaBebida(tx, flags, { tenantId: alvo.tenantId, userId: null, brandId: alvo.brandId }))?.clausula ?? null;
}

/**
 * Liga o connector de escrita da Meta (A4, X1) ao cofre, ao cliente HTTP, ao endereço da Graph API e ao registro de
 * capacidades quando o app sobe: na API (que lê o estado do objeto para montar o pedido) e no worker (que valida e
 * aplica). Como o do Regem, o connector é um registro simples (`CONNECTORS`); é aqui que ele recebe o que precisa. A
 * campanha nova (X5) usa o mesmo, mais o armazenamento (o endereço assinado da foto e do vídeo da loja).
 */
@Injectable()
export class EscritaMeta implements OnModuleInit {
  constructor(
    @Inject(DATABASE) private readonly database: Database | null,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly vault: VaultService,
    @Inject(ARMAZEM_DE_IMAGENS) private readonly armazem: ArmazemDeImagens,
    private readonly flags: FlagService,
  ) {}

  onModuleInit(): void {
    const database = this.database;
    if (!database) return;
    metaAnunciosConnector.ligar({
      lerSegredo: (tx, secretId) => this.vault.readSecret(tx, secretId),
      // Uma tentativa por chamada: mutação não se repete sozinha; quem adia e tenta de novo é o executor.
      cliente: () => new ClienteConector(database.db, { enderecos: enderecosDasPlataformas(this.config.plataformas), tentativas: 1 }),
      graphUrl: this.config.plataformas.metaGraphUrl,
      appSecret: this.config.plataformas.metaAppSecret,
      versao: (capacidade) => versaoRegistrada(database.db, 'meta_ads', capacidade),
    });
    campanhaNovaNaMetaConnector.ligar({
      lerSegredo: (tx, secretId) => this.vault.readSecret(tx, secretId),
      cliente: () => new ClienteConector(database.db, { enderecos: enderecosDasPlataformas(this.config.plataformas), tentativas: 1 }),
      graphUrl: this.config.plataformas.metaGraphUrl,
      appSecret: this.config.plataformas.metaAppSecret,
      versao: (capacidade) => versaoRegistrada(database.db, 'meta_ads', capacidade),
      armazem: this.armazem,
      // O cupom exclusivo da campanha do destaque (PC9, parte 3; D-PC-61) nasce pelo conector de cupom do Regem, com as
      // mesmas conferências e a mesma criação do cupom que nasce sem a campanha do Liame ligada (o da mensagem e o do teste
      // de criativo), e só com a escrita no Regem ligada para a empresa (`regem_write`).
      cupom: cupomDaCampanhaPeloRegem(this.flags),
      // O anúncio de bebida (X10): a função e o ajuste da marca conferidos de novo antes de criar e antes de ativar.
      bebida: bebidaDaCampanhaPelasFlags(this.flags),
    });
    // O teste de criativo (plano da região, R8): os mesmos passos de criação da campanha nova, com as mesmas dependências.
    testeDeCriativoNaMetaConnector.ligar({
      lerSegredo: (tx, secretId) => this.vault.readSecret(tx, secretId),
      cliente: () => new ClienteConector(database.db, { enderecos: enderecosDasPlataformas(this.config.plataformas), tentativas: 1 }),
      graphUrl: this.config.plataformas.metaGraphUrl,
      appSecret: this.config.plataformas.metaAppSecret,
      versao: (capacidade) => versaoRegistrada(database.db, 'meta_ads', capacidade),
      armazem: this.armazem,
    });
    // A estimativa de público no raio da campanha nova (R6, parte 2): leitura, uma tentativa, na hora da gaveta e do pedido.
    publicoNoRaio.ligar({
      lerSegredo: (tx, secretId) => this.vault.readSecret(tx, secretId),
      cliente: () => new ClienteConector(database.db, { enderecos: enderecosDasPlataformas(this.config.plataformas), tentativas: 1 }),
      graphUrl: this.config.plataformas.metaGraphUrl,
      appSecret: this.config.plataformas.metaAppSecret,
      versao: (capacidade) => versaoRegistrada(database.db, 'meta_ads', capacidade),
    });
    // Os conjuntos ativos com o público (o teste de região, R8): leitura paginada, uma tentativa, na hora do pedido.
    conjuntosNaMeta.ligar({
      lerSegredo: (tx, secretId) => this.vault.readSecret(tx, secretId),
      cliente: () => new ClienteConector(database.db, { enderecos: enderecosDasPlataformas(this.config.plataformas), tentativas: 1 }),
      graphUrl: this.config.plataformas.metaGraphUrl,
      appSecret: this.config.plataformas.metaAppSecret,
      versao: (capacidade) => versaoRegistrada(database.db, 'meta_ads', capacidade),
    });
    // O cache dos bairros da campanha (R6, parte 3): o centro pelo OpenStreetMap e o bairro na Meta, gravados pelo sistema.
    centrosDosBairros.ligar({ db: database.db });
  }
}
