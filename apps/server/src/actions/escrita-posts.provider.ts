import type { Database } from '@liame/database';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { acessoGoogle } from '../connections/oauth.js';
import { ClienteConector } from '../connectors/cliente-http.js';
import { enderecosDasPlataformas } from '../connectors/enderecos.js';
import { BALDE_DO_PERFIL_GOOGLE } from '../connectors/google-business/conector-perfil-google.js';
import { versaoRegistrada } from '../connectors/tipos.js';
import { DATABASE } from '../database/database.module.js';
import { FlagService } from '../flags/flag.service.js';
import { ARMAZEM_DE_IMAGENS, type ArmazemDeImagens } from '../imagens/armazem.js';
import { KillSwitchService } from '../kill-switch/kill-switch.service.js';
import { VaultService } from '../vault/vault.service.js';
import { comentarioNaPaginaConnector, comentarioNoInstagramConnector, type DependenciasDoComentario } from './comentario-na-rede.js';
import { type DependenciasDoDirect, directNoInstagramConnector, directNoMessengerConnector } from './direct-na-rede.js';
import type { DependenciasDoPerfil } from './post-no-perfil.js';
import { type DependenciasDoPost, postNaPaginaConnector, postNoInstagramConnector, postNoPerfilConnector } from './post-publicacao.js';

/** A cota do Perfil é do projeto, para todas as empresas: o post espera pouco por uma ficha e, sem ela, sobe como limite. */
const ESPERA_PELA_COTA_DO_PERFIL_MS = 2_000;

/**
 * Liga o connector do post da marca (A6, Z5b) ao cofre, ao cliente HTTP, ao endereço da Graph API, ao registro de
 * capacidades e ao armazenamento das imagens quando o app sobe: na API (que lê o post para montar o pedido) e no worker
 * (que confere de novo e publica). Como os outros, o connector é um registro simples (`CONNECTORS`), atrás da flag
 * `social_write`; é aqui que ele recebe o que precisa.
 */
@Injectable()
export class EscritaPosts implements OnModuleInit {
  constructor(
    @Inject(DATABASE) private readonly database: Database | null,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly vault: VaultService,
    @Inject(ARMAZEM_DE_IMAGENS) private readonly armazem: ArmazemDeImagens,
    private readonly travas: KillSwitchService,
    private readonly flags: FlagService,
  ) {}

  onModuleInit(): void {
    const database = this.database;
    if (!database) return;
    const deps: DependenciasDoPost = {
      lerSegredo: (tx, secretId) => this.vault.readSecret(tx, secretId),
      // Uma tentativa por chamada: publicar não se repete sozinho; quem adia e tenta de novo é o executor, que confere
      // antes se o post já saiu.
      cliente: () => new ClienteConector(database.db, { enderecos: enderecosDasPlataformas(this.config.plataformas), tentativas: 1 }),
      graphUrl: this.config.plataformas.metaGraphUrl,
      ruploadUrl: this.config.plataformas.metaRuploadUrl,
      appSecret: this.config.plataformas.metaAppSecret,
      versao: (capacidade) => versaoRegistrada(database.db, 'meta_ads', capacidade),
      armazem: this.armazem,
      // A trava da conta do outro canal do post (a do pedido o executor confere), na ferramenta do pedido (publicar ou
      // apagar das redes), com o mesmo motivo que ele mostra.
      trava: async (tx, alvo) => {
        const t = await this.travas.check(tx, alvo);
        return t ? `${t.level}: ${t.reason}` : null;
      },
    };
    // O post na loja do Perfil no Google (A6, Z5): o acesso do Google pela autorização da loja (como nas avaliações), o
    // cliente com o balde do projeto (a cota do Perfil é uma só para todas as empresas) e a versão registrada da
    // capacidade `local_posts` (migration 0195). A função do Perfil (`perfil_google`) é conferida na conta da loja.
    const perfil: DependenciasDoPerfil = {
      acesso: (refreshToken) => acessoGoogle(this.config, this.config.oauth.google?.tokenUrl ?? '', refreshToken),
      cliente: () =>
        new ClienteConector(database.db, {
          enderecos: enderecosDasPlataformas(this.config.plataformas, this.config.produtos),
          balde: BALDE_DO_PERFIL_GOOGLE,
          tentativas: 1,
          esperaMaximaMs: ESPERA_PELA_COTA_DO_PERFIL_MS,
        }),
      base: this.config.plataformas.perfilGoogle.avaliacoes,
      versao: () => versaoRegistrada(database.db, 'google_business', 'local_posts'),
    };
    // Os três conectores do post com o Perfil: o pedido vai pelo provedor do primeiro canal (o Instagram, a Página ou a
    // loja do Perfil), e quem o executa publica em todos os canais do post, o Google também.
    const doPost: DependenciasDoPost = {
      ...deps,
      perfil,
      funcaoLigada: (alvo) => this.flags.isEnabled(alvo.flag, this.flags.context({ tenantId: alvo.tenantId, brandId: alvo.brandId, accountId: alvo.accountId })),
    };
    postNoInstagramConnector.ligar(doPost);
    postNaPaginaConnector.ligar(doPost);
    postNoPerfilConnector.ligar(doPost);
    // O comentário de um post da marca (A6, Z11, parte 2), na mesma conta e pelo mesmo cofre. O tempo limite é o da
    // leitura que tem uma pessoa esperando (o pedido); a execução usa o do cliente.
    const doComentario: DependenciasDoComentario = {
      lerSegredo: deps.lerSegredo,
      cliente: (tempoLimiteMs) =>
        new ClienteConector(database.db, { enderecos: enderecosDasPlataformas(this.config.plataformas), tentativas: 1, ...(tempoLimiteMs ? { tempoLimiteMs } : {}) }),
      graphUrl: deps.graphUrl,
      appSecret: deps.appSecret,
      versao: (capacidade) => versaoRegistrada(database.db, 'meta_ads', capacidade),
    };
    comentarioNoInstagramConnector.ligar(doComentario);
    comentarioNaPaginaConnector.ligar(doComentario);
    // A resposta numa conversa do Direct (A6, Z12, parte 2), na mesma conta do Instagram e pelo mesmo cofre. O id do app
    // do Liame na Meta serve para conferir o dono da conversa (`thread_owner`, D-A6-107).
    // O Messenger da Página (Z14, parte 2) usa o mesmo, na conta da Página.
    const doDirect: DependenciasDoDirect = {
      lerSegredo: deps.lerSegredo,
      cliente: doComentario.cliente,
      graphUrl: deps.graphUrl,
      appSecret: deps.appSecret,
      appId: this.config.oauth.meta?.appId ?? null,
      versao: (capacidade) => versaoRegistrada(database.db, 'meta_ads', capacidade),
    };
    directNoInstagramConnector.ligar(doDirect);
    directNoMessengerConnector.ligar(doDirect);
  }
}
