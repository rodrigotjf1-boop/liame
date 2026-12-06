import { createHash, createHmac } from 'node:crypto';
import { BRAND_PHOTO_LIMITS, BRAND_VIDEO_LIMITS } from '@liame/contracts';
import { type Database, type Tx, uuidv7, withSystem } from '@liame/database';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { naTransacaoDaEmpresa } from '../ai/na-empresa.js';
import { writeAudit } from '../audit/audit.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { contaConectada } from '../connections/conectada.js';
import { ClienteConector, ErroConector } from '../connectors/cliente-http.js';
import { enderecosDasPlataformas } from '../connectors/enderecos.js';
import { PROVEDOR_INSTAGRAM } from '../connectors/meta/publicacao.js';
import { versaoRegistrada } from '../connectors/tipos.js';
import { type Baixar, baixadorDaMeta, baixadorDeVideoDaMeta, FalhaDaImagem } from '../conteudo/leitura-da-imagem.js';
import type { PublicacaoDoRaioX } from '../conteudo/raio-x.js';
import { currentTx } from '../context/request-context.js';
import { DATABASE } from '../database/database.module.js';
import { FlagService } from '../flags/flag.service.js';
import { fusoDaMarca, porNaFilaDaAnalise, VEZ_DA_BIBLIOTECA, VEZ_DO_ENVIO } from '../fotos/biblioteca.js';
import { type CabecalhoDoVideo, lerCabecalhoDoVideo, VideoIlegivel } from '../fotos/cabecalho-do-video.js';
import { chaveDaFoto, chaveDaMiniatura, chaveDoVideo, conferirVideo } from '../fotos/conferencia.js';
import { trazerLigado } from '../fotos/para-trazer.js';
import { carregarSharp, type FotoProcessada, processarCapa, processarFoto, RecusaDaFoto, SemSharp } from '../fotos/processar.js';
import {
  ACAO_TRAZIDA_DO_INSTAGRAM,
  CAMPOS_DO_POST,
  ESPERAS_DA_FALHA_MIN,
  HORAS_DE_ESPERA_DESLIGADA,
  TENTATIVAS_ATE_DESISTIR,
  type ItemDoPost,
  itensDoPost,
  motivoDoVideo,
  resultadoDaOrigem,
  SEM_O_VIDEO,
  VEZ_DE_UM,
} from '../fotos/trazer-do-instagram.js';
import { copiaAoEntrar } from '../fotos/versao-do-instagram.js';
import { ARMAZEM_DE_IMAGENS, type ArmazemDeImagens } from '../imagens/armazem.js';
import { VaultService } from '../vault/vault.service.js';
import { naOrdemDaFila, vezNaFila } from './ordem-da-fila.js';
import { type JobScope, tenantFilter } from './outbox-publisher.js';

// Trazer do Instagram para Fotos, no worker (plano de conteúdo, PC3, parte 3; `plano-conteudo.md` §6.1; D-PC-38;
// migration 0183). Fica na pasta do worker porque reserva a fila em escopo de sistema (regra `liame-escopo-sistema`); as
// contas são puras (`fotos/trazer-do-instagram.ts`). A vez de cada post, um de cada vez, a de "Trazer para Fotos" na
// frente da de "Trazer todos os que dá":
//   1. a linha travada, as funções (`fotos`, `videos` e `plano_conteudo`), a conta conectada e o token, numa transação
//      curta da empresa;
//   2. o post pedido à Meta na hora, sem transação aberta (`GET /{ig-media-id}` com o tipo, o arquivo e os itens do
//      carrossel: o endereço do arquivo que a leitura do dia guardou pode ter vencido, [NC] na base §20.2), com o token no
//      cabeçalho e a prova do segredo do app no endereço (V161);
//   3. cada item, um de cada vez: o vídeo, desde a PC12 (parte 1; D-PC-69), pelo caminho do vídeo de Fotos (`trazerVideo`:
//      o teto de 300 MB, a conferência, a capa que a Meta manda e a fila da análise), e sem o arquivo (o áudio protegido ou
//      licenciado, o direito autoral) fica de fora com o motivo `musica`; a foto é baixada só do endereço da Meta pela proteção de SSRF (`baixadorDaMeta`: o endereço resolvido
//      conferido na conexão, sem redirecionamento, o tamanho contado enquanto chega e cortado no teto de 10 MB do envio, e o
//      tipo pelos primeiros bytes), passa pela mesma conferência e regravação do envio (`processarFoto`: o tipo, as
//      medidas, a cópia em JPEG com até 2.048 px, a miniatura e o sha256) e entra em Fotos como a enviada (a linha nasce
//      `enviando`, o arquivo vai ao armazenamento sem transação aberta, a foto fica `pronta` com a auditoria e entra na
//      fila da análise da PC3). O mesmo arquivo que já está em Fotos (o índice `brand_photo_repetida`) não entra de novo;
//   4. o fim: a situação do post e o resultado dele (o primeiro uso da foto), na transação da empresa.
// A falha passageira (a Meta, o download, o armazenamento) tenta de novo mais tarde, até 5 vezes; o item que já entrou não
// entra de novo. Sem IA. Fora a Meta, nenhuma rede além do armazenamento do próprio Liame.

/** O pedido reservado volta para a fila depois disto se o worker cair no meio. */
const RESERVA = '15 minutes';
const META = 'meta_ads';
/** Quantas publicações da conta fazem a base do resultado (as mais novas), como a medida do plano. */
const PUBLICACOES_DA_BASE = 400;

/** Como terminou a vez de um post (o laço e os testes leem). */
export type VezDeTrazer = {
  id: string;
  tenantId: string;
  situacao: 'trazido' | 'nao_da' | 'falhou' | 'esperando' | 'desligado' | 'ocupada' | 'erro';
  motivo?: string;
  entraram?: number;
  jaEstavam?: number;
  naoDa?: number;
};

/** O que a rotina usa de fora (os testes trocam o download, o sharp e o cliente da Meta). */
export type DependenciasDeTrazer = {
  lerSegredo: (tx: Tx, secretId: string) => Promise<string | null>;
  cliente: () => ClienteConector;
  graphUrl: string;
  appSecret: string | null;
  versao: () => Promise<string>;
  /** A foto e a capa do vídeo (o teto de 10 MB da foto de Fotos). */
  baixar: Baixar;
  /** O vídeo (PC12, parte 1): o teto de 300 MB do vídeo de Fotos. */
  baixarVideo: Baixar;
  carregar: typeof carregarSharp;
};

/** A falha que não é do item: a vez inteira tenta de novo mais tarde (o que já entrou fica). */
class Passageira extends Error {
  constructor(readonly motivo: string) {
    super(motivo);
  }
}

type Preparado = {
  situacao: 'trazer';
  id: string;
  tenantId: string;
  brandId: string;
  mediaId: string;
  prioridade: number;
  tentativas: number;
  pedidoPor: string | null;
  contaExterna: string;
  token: string;
  /** Os itens já tratados numa vez anterior que seguem valendo (o que entrou e o que já estava, com a foto em Fotos). */
  feitos: Set<string>;
};

type LinhaDoPedido = {
  id: string;
  tenant_id: string;
  brand_id: string;
  media_id: string;
  kind: string;
  status: string;
  priority: number;
  attempts: number;
  requested_by: string | null;
  connected_account_id: string | null;
  published_at: Date | string;
  result: string | null;
  external_id: string | null;
  segredo: string | null;
  conectada: boolean;
  marca_viva: boolean;
};

const iso = (v: Date | string): string => (v instanceof Date ? v : new Date(v)).toISOString();
const numero = (v: string | number | null): number | null => (v === null ? null : Number(v));

@Injectable()
export class TrazerDoInstagramRotina {
  private readonly logger = new Logger('trazer-do-instagram');
  dependencias: DependenciasDeTrazer;

  constructor(
    @Inject(DATABASE) private readonly database: Database | null,
    @Inject(APP_CONFIG) config: AppConfig,
    vault: VaultService,
    private readonly flags: FlagService,
    @Inject(ARMAZEM_DE_IMAGENS) private readonly armazem: ArmazemDeImagens,
  ) {
    const db = database?.db;
    this.dependencias = {
      lerSegredo: (tx, secretId) => vault.readSecret(tx, secretId),
      // Uma tentativa por chamada: a vez que falha volta para a fila pela espera da falha.
      cliente: () => {
        if (!db) throw new Error('trazer do Instagram: sem banco');
        return new ClienteConector(db, { enderecos: enderecosDasPlataformas(config.plataformas), tentativas: 1 });
      },
      graphUrl: config.plataformas.metaGraphUrl,
      appSecret: config.plataformas.metaAppSecret,
      versao: () => {
        if (!db) throw new Error('trazer do Instagram: sem banco');
        return versaoRegistrada(db, META, 'instagram_media');
      },
      // O teto do arquivo é o do envio (10 MB), conferido enquanto o corpo chega (o `safeGet`), e o tipo pelos bytes.
      baixar: baixadorDaMeta({ bytesMax: BRAND_PHOTO_LIMITS.maxBytes }),
      // O vídeo, com o teto do vídeo de Fotos (300 MB), conferido enquanto chega, e o tipo pelos bytes (PC12, parte 1).
      baixarVideo: baixadorDeVideoDaMeta({ bytesMax: BRAND_VIDEO_LIMITS.maxBytes }),
      carregar: carregarSharp,
    };
  }

  // ---------------------------------------------------------------- a fila dos posts

  /** Um lote curto: reserva os pedidos devidos (a vez de "um" antes da de "todos", o mais atrasado primeiro) e trata um de cada vez. */
  async executarLote(limite = 3, scope: JobScope = {}, agora = new Date()): Promise<VezDeTrazer[]> {
    if (!this.database) return [];
    const database = this.database;
    const ref = sql`${agora.toISOString()}::timestamptz`;
    const reservados = await withSystem(database.db, async (tx) =>
      (
        await tx.execute<{ id: string; tenant_id: string; vez: string }>(sql`
          with devidas as materialized (
            select i.id, i.priority::text || '|' || ${vezNaFila(sql`i.next_at`)} as vez
              from liame.brand_photo_import i
             where i.status = 'na_fila' and i.next_at <= ${ref} ${tenantFilter(scope, sql`i.tenant_id`)}
             order by i.priority, i.next_at, i.id
             limit ${limite}
             for update of i skip locked
          )
          update liame.brand_photo_import i
             set next_at = ${ref} + ${RESERVA}::interval, attempts = least(i.attempts + 1, 1000), updated_at = ${ref}
            from devidas d
           where i.id = d.id
          returning i.id, i.tenant_id, d.vez`)
      ).rows,
    );
    const vezes: VezDeTrazer[] = [];
    for (const r of naOrdemDaFila(reservados)) {
      try {
        vezes.push(await this.trazerUm(database, r.tenant_id, r.id, agora));
      } catch (err) {
        // Falha fora do previsto (banco): a reserva vence e o pedido volta para a fila (LIC-001).
        this.logger.error(`trazer ${r.id}: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
        vezes.push({ id: r.id, tenantId: r.tenant_id, situacao: 'erro' });
      }
    }
    return vezes;
  }

  /** A vez de um post: preparar, pedir à Meta, trazer cada item e fechar. */
  private async trazerUm(database: Database, tenantId: string, id: string, agora: Date): Promise<VezDeTrazer> {
    const quem = { tenantId, userId: null };
    const vez = (situacao: VezDeTrazer['situacao'], extra: Partial<VezDeTrazer> = {}): VezDeTrazer => ({ id, tenantId, situacao, ...extra });
    const preparado = await naTransacaoDaEmpresa(database, quem, () => this.preparar(id, agora));
    if (preparado.situacao !== 'trazer') return vez(preparado.situacao, preparado.motivo ? { motivo: preparado.motivo } : {});
    const p = preparado;

    // 2. O post na Meta, sem transação aberta.
    let lidos: ItemDoPost[] | null;
    try {
      lidos = itensDoPost(await this.chamar(p), p.mediaId);
    } catch (err) {
      if (!(err instanceof ErroConector)) throw err;
      this.logger.warn(`trazer ${id}: a Meta não deu o post (${err.tipo}): ${err.message}`);
      if (err.tipo === 'permissao' || err.tipo === 'autenticacao') return this.fecharComFalha(database, p, 'sem_permissao', agora);
      // O post que não existe mais (a loja apagou no Instagram) ou o pedido que a Meta recusa: tentar de novo não resolve.
      if (err.tipo === 'definitivo') return this.fecharComFalha(database, p, 'nao_achou', agora);
      return this.tentarDeNovo(database, p, 'nao_respondeu', agora);
    }
    if (!lidos) return this.fecharComFalha(database, p, 'nao_achou', agora);
    const itens = lidos;

    // 3. Cada item, um de cada vez; o que já entrou (numa vez anterior) fica.
    try {
      for (const item of itens) {
        if (p.feitos.has(item.item_id)) continue;
        await this.trazerItem(database, p, item, agora);
      }
    } catch (err) {
      if (!(err instanceof Passageira)) throw err;
      return this.tentarDeNovo(database, p, err.motivo, agora, itens.length);
    }

    // 4. O fim: a situação e o resultado do post.
    return naTransacaoDaEmpresa(database, quem, () => this.fechar(p, itens.length, agora));
  }

  /** A linha travada, a marca, as funções, a conta e o token: o que não dá sai daqui, sem chamar a Meta. */
  private async preparar(id: string, agora: Date): Promise<Preparado | { situacao: 'ocupada' | 'desligado' | 'falhou'; motivo?: string }> {
    const tx = currentTx();
    const l = (
      await tx.execute<LinhaDoPedido>(sql`
        select i.id, i.tenant_id, i.brand_id, i.media_id, i.kind, i.status, i.priority, i.attempts, i.requested_by, i.connected_account_id,
               i.published_at, i.result, a.external_id, a.credential_secret_id as segredo, coalesce(${contaConectada('a')}, false) as conectada,
               exists (select 1 from liame.brand b where b.id = i.brand_id and b.archived_at is null) as marca_viva
          from liame.brand_photo_import i
          left join liame.connected_account a on a.id = i.connected_account_id and a.provider = ${PROVEDOR_INSTAGRAM}
         where i.id = ${id}
           for update of i`)
    ).rows[0];
    if (!l || l.status !== 'na_fila') return { situacao: 'ocupada' };
    if (Number(l.attempts) > TENTATIVAS_ATE_DESISTIR) {
      // Só a falha fora do previsto (a reserva vencida) traz o pedido até aqui: para de voltar a cada 15 minutos.
      await this.marcarFalha(id, 'nao_deu', agora);
      return { situacao: 'falhou', motivo: 'nao_deu' };
    }
    if (!l.marca_viva) {
      await this.marcarFalha(id, 'sem_marca', agora);
      return { situacao: 'falhou', motivo: 'sem_marca' };
    }
    if (!(await trazerLigado(this.flags, { tenantId: l.tenant_id, brandId: l.brand_id }))) {
      // As funções desligadas: o pedido espera, sem chamar a Meta (V106: a volta fica marcada). A espera não é falha: a
      // tentativa que a reserva contou volta, senão um dia desligado gastaria as tentativas da falha passageira.
      await tx.execute(sql`
        update liame.brand_photo_import set next_at = ${new Date(agora.getTime() + HORAS_DE_ESPERA_DESLIGADA * 3_600_000).toISOString()}::timestamptz,
               attempts = greatest(attempts - 1, 0), updated_at = ${agora.toISOString()}::timestamptz
         where id = ${id} and status = 'na_fila'`);
      return { situacao: 'desligado' };
    }
    if (!l.conectada || !l.segredo || !l.external_id) {
      await this.marcarFalha(id, 'sem_conta', agora);
      return { situacao: 'falhou', motivo: 'sem_conta' };
    }
    const guardada = await this.dependencias.lerSegredo(tx, l.segredo);
    const credencial = guardada ? (JSON.parse(guardada) as { tipo?: string; access_token?: string }) : null;
    if (!credencial || credencial.tipo !== 'meta' || !credencial.access_token) {
      await this.marcarFalha(id, 'sem_conta', agora);
      return { situacao: 'falhou', motivo: 'sem_conta' };
    }
    const feitos = (
      await tx.execute<{ item_id: string }>(sql`
        select it.item_id
          from liame.brand_photo_import_item it
          join liame.brand_photo f on f.id = it.photo_id and f.status = 'pronta' and f.removed_at is null
         where it.import_id = ${id} and it.status in ('entrou', 'ja_esta')`)
    ).rows.map((r) => r.item_id);
    return {
      situacao: 'trazer',
      id,
      tenantId: l.tenant_id,
      brandId: l.brand_id,
      mediaId: l.media_id,
      prioridade: Number(l.priority),
      tentativas: Number(l.attempts),
      pedidoPor: l.requested_by,
      contaExterna: l.external_id,
      token: credencial.access_token,
      feitos: new Set(feitos),
    };
  }

  /** O post na Graph API: o token no cabeçalho e a prova do segredo do app no endereço (nunca o token, V161). */
  private async chamar(p: Preparado): Promise<unknown> {
    const d = this.dependencias;
    const versao = await d.versao();
    const q = new URLSearchParams({ fields: CAMPOS_DO_POST });
    if (d.appSecret) q.set('appsecret_proof', createHmac('sha256', d.appSecret).update(p.token).digest('hex'));
    const r = await d.cliente().requisitar<unknown>({
      provider: META,
      conta: p.contaExterna,
      url: `${d.graphUrl}/${versao}/${p.mediaId}?${q.toString()}`,
      metodo: 'GET',
      endpoint: 'instagram_media',
      apiVersion: versao,
      cabecalhos: { authorization: `Bearer ${p.token}` },
    });
    return r.corpo;
  }

  /**
   * Um item: o vídeo e o item sem arquivo ficam de fora com o motivo; a foto é baixada, conferida e guardada como a
   * enviada. A recusa do item (a foto pequena, o arquivo que não abre, o que passa do teto) fica no item, e o resto segue;
   * a falha passageira (`Passageira`) devolve a vez inteira para a fila.
   */
  private async trazerItem(database: Database, p: Preparado, item: ItemDoPost, agora: Date): Promise<void> {
    const quem = { tenantId: p.tenantId, userId: null };
    const naoDa = (motivo: string) => naTransacaoDaEmpresa(database, quem, () => this.gravarItem(p, item, 'nao_da', motivo, null, agora));
    // O vídeo (PC12, parte 1): sem o arquivo, a Meta não o entrega (o áudio protegido ou licenciado, o direito autoral).
    if (item.tipo === 'video') return item.url ? this.trazerVideo(database, p, { ...item, url: item.url }, agora) : naoDa(SEM_O_VIDEO);
    if (!item.url) return naoDa('sem_arquivo');

    let bytes: Buffer;
    try {
      bytes = await this.dependencias.baixar(item.url);
    } catch (err) {
      if (err instanceof FalhaDaImagem && err.definitiva) return naoDa(err.motivo);
      this.logger.warn(`trazer ${p.id}: o item ${item.position} não baixou (${err instanceof Error ? err.message : String(err)})`);
      throw new Passageira(err instanceof FalhaDaImagem ? err.motivo : 'nao_baixou');
    }
    let foto: FotoProcessada;
    try {
      foto = await processarFoto(bytes, this.dependencias.carregar);
    } catch (err) {
      if (err instanceof RecusaDaFoto) return naoDa(err.motivo);
      if (err instanceof SemSharp) {
        // V6: a causa no log; a vez volta para a fila.
        this.logger.error(err.message);
        throw new Passageira('sem_sharp');
      }
      throw err;
    }
    if (!this.armazem.disponivel) throw new Passageira('sem_armazem');

    // A linha nasce `enviando` antes do arquivo (todo arquivo guardado tem linha, como o envio). O mesmo arquivo que já
    // está em Fotos não entra: o item fica `ja_esta`, com a foto que já estava.
    const fotoId = uuidv7();
    const chave = chaveDaFoto(p.tenantId, p.brandId, fotoId);
    try {
      await naTransacaoDaEmpresa(database, quem, () =>
        currentTx().execute(sql`
          insert into liame.brand_photo (id, tenant_id, brand_id, status, object_key, sha256, bytes, width, height, uploaded_by, created_at, updated_at)
          values (${fotoId}, ${p.tenantId}, ${p.brandId}, 'enviando', ${chave}, ${foto.sha256}, ${foto.copia.bytes.length},
                  ${foto.copia.largura}, ${foto.copia.altura}, ${p.pedidoPor}, ${agora.toISOString()}::timestamptz, ${agora.toISOString()}::timestamptz)`),
      );
    } catch (err) {
      const causa = (err as { cause?: { code?: string; constraint?: string } }).cause;
      if (causa?.code !== '23505' || causa.constraint !== 'brand_photo_repetida') throw err;
      await naTransacaoDaEmpresa(database, quem, async () => {
        const ja = (
          await currentTx().execute<{ id: string }>(sql`
            select id from liame.brand_photo where brand_id = ${p.brandId} and sha256 = ${foto.sha256} and removed_at is null`)
        ).rows[0];
        await this.gravarItem(p, item, 'ja_esta', null, ja?.id ?? null, agora);
      });
      return;
    }

    try {
      await this.armazem.gravar(chave, foto.copia.bytes);
      await this.armazem.gravar(chaveDaMiniatura(chave), foto.miniatura.bytes);
    } catch (err) {
      this.logger.warn(`trazer ${p.id}: o armazenamento não guardou a foto ${fotoId} (${err instanceof Error ? err.message : String(err)})`);
      // A linha sai da lista e da conta das repetidas; a rotina `fotos` tira o que chegou a ser gravado e depois a linha.
      await naTransacaoDaEmpresa(database, quem, () =>
        currentTx().execute(sql`
          update liame.brand_photo set removed_at = ${agora.toISOString()}::timestamptz, updated_at = ${agora.toISOString()}::timestamptz where id = ${fotoId}`),
      );
      throw new Passageira('nao_guardou');
    }

    const pronta = await naTransacaoDaEmpresa(database, quem, async () => {
      const tx = currentTx();
      const r = await tx.execute<{ id: string }>(sql`
        update liame.brand_photo set status = 'pronta', updated_at = ${agora.toISOString()}::timestamptz
         where id = ${fotoId} and status = 'enviando' and removed_at is null
        returning id`);
      if (!r.rows[0]) return false;
      await this.gravarItem(p, item, 'entrou', null, fotoId, agora);
      // A biblioteca da PC3: a foto que entra vai para a fila da análise (a luz, a nitidez e a quase igual, com o aviso e o
      // descanso junto da D-PC-37), a de "um" na frente, a de "todos" atrás das que a pessoa enviou.
      await porNaFilaDaAnalise(tx, { id: fotoId, tenantId: p.tenantId, brandId: p.brandId }, p.prioridade === VEZ_DE_UM ? VEZ_DO_ENVIO : VEZ_DA_BIBLIOTECA, agora);
      await writeAudit(tx, {
        tenantId: p.tenantId,
        actorType: 'system',
        actorId: null,
        actorLabel: 'Liame (trazer do Instagram)',
        action: ACAO_TRAZIDA_DO_INSTAGRAM,
        resourceType: 'brand_photo',
        resourceId: fotoId,
        after: {
          brand_id: p.brandId,
          import_id: p.id,
          media_id: p.mediaId,
          item_id: item.item_id,
          position: item.position,
          width: foto.copia.largura,
          height: foto.copia.altura,
          bytes: foto.copia.bytes.length,
          requested_by: p.pedidoPor,
        },
        origin: 'worker',
      });
      return true;
    });
    // Apagada no meio (a pessoa não a via ainda: ela não estava pronta): a vez de novo traz o item.
    if (!pronta) throw new Passageira('nao_guardou');
  }

  /**
   * Um vídeo da própria conta (PC12, parte 1; D-PC-69), pelo caminho do vídeo enviado em Fotos: baixado só do endereço da
   * Meta pela proteção de SSRF (`baixarVideo`: o teto de 300 MB do vídeo de Fotos conferido enquanto chega e o tipo pelos
   * bytes), conferido como o enviado (`lerCabecalhoDoVideo` e `conferirVideo`: a duração de 3 a 90 s, as medidas até 4K, o
   * codec), com a capa da Meta (`thumbnail_url`, baixada e reduzida como a capa que o navegador manda, D-A6-70), guardado
   * no armazenamento, com a cópia reduzida para o Instagram quando precisa (`copiaAoEntrar`), e na fila da análise da PC3 (a
   * capa e os trechos). O mesmo arquivo que já está em Fotos não entra (o item fica "já está"). A recusa fica no item, com
   * o motivo; a falha passageira devolve a vez inteira.
   */
  private async trazerVideo(database: Database, p: Preparado, item: ItemDoPost & { url: string }, agora: Date): Promise<void> {
    const quem = { tenantId: p.tenantId, userId: null };
    const naoDa = (motivo: string) => naTransacaoDaEmpresa(database, quem, () => this.gravarItem(p, item, 'nao_da', motivo, null, agora));
    let bytes: Buffer;
    try {
      bytes = await this.dependencias.baixarVideo(item.url);
    } catch (err) {
      if (err instanceof FalhaDaImagem && err.definitiva) return naoDa(motivoDoVideo(err.motivo));
      this.logger.warn(`trazer ${p.id}: o vídeo ${item.position} não baixou (${err instanceof Error ? err.message : String(err)})`);
      throw new Passageira(err instanceof FalhaDaImagem ? err.motivo : 'nao_baixou');
    }
    let c: CabecalhoDoVideo;
    try {
      c = await lerCabecalhoDoVideo(async (inicio, fim) => bytes.subarray(inicio, fim + 1), bytes.length);
    } catch (err) {
      if (err instanceof VideoIlegivel) return naoDa(motivoDoVideo('nao_abre'));
      throw err;
    }
    const recusa = conferirVideo(c, bytes.length);
    if (recusa) return naoDa(motivoDoVideo(recusa));

    // A capa: a da Meta, como a que o navegador manda (sem ela, o vídeo entra sem capa e a análise espera a capa).
    let capa: Awaited<ReturnType<typeof processarCapa>> | null = null;
    if (item.capa) {
      try {
        capa = await processarCapa(await this.dependencias.baixar(item.capa), this.dependencias.carregar);
      } catch (err) {
        if (err instanceof SemSharp) {
          this.logger.error(err.message);
          throw new Passageira('sem_sharp');
        }
        if (err instanceof FalhaDaImagem && !err.definitiva) throw new Passageira(err.motivo);
        // A capa que não abre não segura o vídeo: ele entra sem capa.
        this.logger.warn(`trazer ${p.id}: a capa do vídeo ${item.position} não serviu (${err instanceof Error ? err.message : String(err)})`);
      }
    }
    if (!this.armazem.disponivel) throw new Passageira('sem_armazem');

    const fotoId = uuidv7();
    const chave = chaveDoVideo(p.tenantId, p.brandId, fotoId, 'video/mp4');
    const sha = createHash('sha256').update(bytes).digest('hex');
    try {
      await naTransacaoDaEmpresa(database, quem, () =>
        currentTx().execute(sql`
          insert into liame.brand_photo (id, tenant_id, brand_id, kind, status, object_key, sha256, bytes, media_type, uploaded_by, created_at, updated_at)
          values (${fotoId}, ${p.tenantId}, ${p.brandId}, 'video', 'enviando', ${chave}, ${sha}, ${bytes.length}, 'video/mp4', ${p.pedidoPor},
                  ${agora.toISOString()}::timestamptz, ${agora.toISOString()}::timestamptz)`),
      );
    } catch (err) {
      const causa = (err as { cause?: { code?: string; constraint?: string } }).cause;
      if (causa?.code !== '23505' || causa.constraint !== 'brand_photo_repetida') throw err;
      await naTransacaoDaEmpresa(database, quem, async () => {
        const ja = (await currentTx().execute<{ id: string }>(sql`select id from liame.brand_photo where brand_id = ${p.brandId} and sha256 = ${sha} and removed_at is null`)).rows[0];
        await this.gravarItem(p, item, 'ja_esta', null, ja?.id ?? null, agora);
      });
      return;
    }

    try {
      await this.armazem.gravar(chave, bytes, 'video/mp4');
      if (capa) await this.armazem.gravar(chaveDaMiniatura(chave), capa.bytes);
    } catch (err) {
      this.logger.warn(`trazer ${p.id}: o armazenamento não guardou o vídeo ${fotoId} (${err instanceof Error ? err.message : String(err)})`);
      await naTransacaoDaEmpresa(database, quem, () =>
        currentTx().execute(sql`
          update liame.brand_photo set removed_at = ${agora.toISOString()}::timestamptz, updated_at = ${agora.toISOString()}::timestamptz where id = ${fotoId}`),
      );
      throw new Passageira('nao_guardou');
    }

    // O vídeo que não cabe no Instagram como está entra na fila da cópia reduzida (A6, Z10, parte 3b), como o enviado.
    const copia = copiaAoEntrar({ width: c.largura, bytes: bytes.length, duration_ms: c.duracaoMs });
    const pronta = await naTransacaoDaEmpresa(database, quem, async () => {
      const tx = currentTx();
      const r = await tx.execute<{ id: string }>(sql`
        update liame.brand_photo
           set status = 'pronta', width = ${c.largura}, height = ${c.altura}, duration_ms = ${c.duracaoMs}, has_audio = ${c.temAudio},
               has_cover = ${capa !== null}, cover_version = ${capa ? 1 : 0}, instagram_status = ${copia}, updated_at = ${agora.toISOString()}::timestamptz
         where id = ${fotoId} and status = 'enviando' and removed_at is null
        returning id`);
      if (!r.rows[0]) return false;
      await this.gravarItem(p, item, 'entrou', null, fotoId, agora);
      // A análise da PC3: a do vídeo é a da capa (e os trechos, parte 4); sem a capa, a análise espera por ela.
      await porNaFilaDaAnalise(tx, { id: fotoId, tenantId: p.tenantId, brandId: p.brandId }, p.prioridade === VEZ_DE_UM ? VEZ_DO_ENVIO : VEZ_DA_BIBLIOTECA, agora);
      await writeAudit(tx, {
        tenantId: p.tenantId,
        actorType: 'system',
        actorId: null,
        actorLabel: 'Liame (trazer do Instagram)',
        action: ACAO_TRAZIDA_DO_INSTAGRAM,
        resourceType: 'brand_photo',
        resourceId: fotoId,
        after: {
          brand_id: p.brandId,
          import_id: p.id,
          media_id: p.mediaId,
          item_id: item.item_id,
          position: item.position,
          kind: 'video',
          width: c.largura,
          height: c.altura,
          duration_ms: c.duracaoMs,
          bytes: bytes.length,
          has_cover: capa !== null,
          requested_by: p.pedidoPor,
        },
        origin: 'worker',
      });
      return true;
    });
    if (!pronta) throw new Passageira('nao_guardou');
  }

  /** Grava o que aconteceu com um item (na transação de quem chama): o mesmo item de novo troca a linha. */
  private async gravarItem(p: Preparado, item: ItemDoPost, status: 'entrou' | 'ja_esta' | 'nao_da', motivo: string | null, fotoId: string | null, agora: Date): Promise<void> {
    const quando = agora.toISOString();
    await currentTx().execute(sql`
      insert into liame.brand_photo_import_item (import_id, item_id, tenant_id, brand_id, position, status, reason, photo_id, created_at, updated_at)
      values (${p.id}, ${item.item_id}, ${p.tenantId}, ${p.brandId}, ${item.position}, ${status}, ${motivo}, ${fotoId}, ${quando}::timestamptz, ${quando}::timestamptz)
      on conflict (import_id, item_id) do update set
        position = excluded.position, status = excluded.status, reason = excluded.reason, photo_id = excluded.photo_id, updated_at = excluded.updated_at`);
  }

  /**
   * O fim da vez (na transação da empresa): `trazido` com algum item em Fotos (e o resultado do post), senão `nao_da`.
   * `itens`: quantos itens o post tem, quando a Meta respondeu nesta vez (nulo fica o que já estava).
   */
  private async fechar(p: Preparado, itens: number | null, agora: Date): Promise<VezDeTrazer> {
    const tx = currentTx();
    const linhas = (
      await tx.execute<{ status: string; reason: string | null; position: number }>(sql`
        select status, reason, position from liame.brand_photo_import_item where import_id = ${p.id} order by position, item_id`)
    ).rows;
    const entraram = linhas.filter((l) => l.status === 'entrou').length;
    const jaEstavam = linhas.filter((l) => l.status === 'ja_esta').length;
    const naoDa = linhas.filter((l) => l.status === 'nao_da');
    const situacao = entraram + jaEstavam > 0 ? 'trazido' : 'nao_da';
    const motivo = situacao === 'nao_da' ? (naoDa[0]?.reason ?? 'sem_imagem') : null;
    const r = await tx.execute(sql`
      update liame.brand_photo_import
         set status = ${situacao}, reason = ${motivo}, next_at = null, items = coalesce(${itens === null ? null : Math.min(Math.max(itens, 1), 20)}::smallint, items),
             updated_at = ${agora.toISOString()}::timestamptz
       where id = ${p.id} and status = 'na_fila'`);
    if (!r.rowCount) return { id: p.id, tenantId: p.tenantId, situacao: 'ocupada' };
    if (situacao === 'trazido') await this.medirNaTransacao(p.id, agora);
    return {
      id: p.id,
      tenantId: p.tenantId,
      situacao,
      ...(motivo ? { motivo } : {}),
      entraram,
      jaEstavam,
      naoDa: naoDa.length,
    };
  }

  /** A Meta recusou de vez (sem a permissão, o post que não existe mais): o pedido sai da fila com o motivo. */
  private async fecharComFalha(database: Database, p: Preparado, motivo: string, agora: Date): Promise<VezDeTrazer> {
    await naTransacaoDaEmpresa(database, { tenantId: p.tenantId, userId: null }, () => this.marcarFalha(p.id, motivo, agora));
    return { id: p.id, tenantId: p.tenantId, situacao: 'falhou', motivo };
  }

  /**
   * A falha passageira: a vez volta para a fila na espera da tentativa; na quinta falha, o pedido fecha com o que já
   * entrou (`trazido`) ou sai com o motivo (`falhou`; a pessoa pode pedir de novo).
   */
  private async tentarDeNovo(database: Database, p: Preparado, motivo: string, agora: Date, itens: number | null = null): Promise<VezDeTrazer> {
    const quem = { tenantId: p.tenantId, userId: null };
    if (p.tentativas > ESPERAS_DA_FALHA_MIN.length) {
      return naTransacaoDaEmpresa(database, quem, async () => {
        const dentro = (
          await currentTx().execute<{ n: number | string }>(sql`
            select count(*) as n from liame.brand_photo_import_item where import_id = ${p.id} and status in ('entrou', 'ja_esta')`)
        ).rows[0];
        if (Number(dentro?.n ?? 0) > 0) return this.fechar(p, itens, agora);
        await this.marcarFalha(p.id, motivo, agora);
        return { id: p.id, tenantId: p.tenantId, situacao: 'falhou' as const, motivo };
      });
    }
    const minutos = ESPERAS_DA_FALHA_MIN[Math.min(Math.max(p.tentativas, 1), ESPERAS_DA_FALHA_MIN.length) - 1]!;
    await naTransacaoDaEmpresa(database, quem, () =>
      currentTx().execute(sql`
        update liame.brand_photo_import
           set next_at = ${new Date(agora.getTime() + minutos * 60_000).toISOString()}::timestamptz, reason = ${motivo}, updated_at = ${agora.toISOString()}::timestamptz
         where id = ${p.id} and status = 'na_fila'`),
    );
    return { id: p.id, tenantId: p.tenantId, situacao: 'esperando', motivo };
  }

  private async marcarFalha(id: string, motivo: string, agora: Date): Promise<void> {
    await currentTx().execute(sql`
      update liame.brand_photo_import set status = 'falhou', reason = ${motivo}, next_at = null, updated_at = ${agora.toISOString()}::timestamptz
       where id = ${id} and status = 'na_fila'`);
  }

  // ---------------------------------------------------------------- o resultado do post de origem (o primeiro uso)

  /**
   * Mede (de novo) o resultado do post de origem (na transação da empresa), pela conta de `resultadoDaOrigem`: as
   * publicações do Instagram da conta que a leitura de "Do seu Instagram" guarda, sem o próprio post. A publicação que
   * saiu da leitura (das mais novas) não apaga o resultado que já havia: ele fica como o final.
   */
  private async medirNaTransacao(id: string, agora: Date): Promise<void> {
    const tx = currentTx();
    const l = (
      await tx.execute<{ brand_id: string; media_id: string; kind: string; published_at: Date | string; connected_account_id: string | null; result: string | null }>(sql`
        select brand_id, media_id, kind, published_at, connected_account_id, result from liame.brand_photo_import where id = ${id} for update`)
    ).rows[0];
    if (!l) return;
    const fuso = await fusoDaMarca(tx, l.brand_id);
    const publicacoes: PublicacaoDoRaioX[] = l.connected_account_id
      ? (
          await tx.execute<{
            id: string;
            kind: PublicacaoDoRaioX['kind'];
            caption: string;
            permalink: string | null;
            published_at: Date | string;
            reach: string | number | null;
            views: string | number | null;
            likes: string | number | null;
            comments: string | number | null;
            saved: string | number | null;
            shares: string | number | null;
            metrics_read_at: Date | string | null;
          }>(sql`
            select media_id as id, kind, caption, permalink, published_at, reach, views, likes, comments, saved, shares, metrics_read_at
              from liame.instagram_media
             where connected_account_id = ${l.connected_account_id}
             order by published_at desc
             limit ${PUBLICACOES_DA_BASE}`)
        ).rows.map((p) => ({
          ...p,
          published_at: iso(p.published_at),
          metrics_read_at: p.metrics_read_at ? iso(p.metrics_read_at) : null,
          reach: numero(p.reach),
          views: numero(p.views),
          likes: numero(p.likes),
          comments: numero(p.comments),
          saved: numero(p.saved),
          shares: numero(p.shares),
        }))
      : [];
    const r = resultadoDaOrigem({ mediaId: l.media_id, kind: l.kind, publicadoEm: new Date(l.published_at), publicacoes, fuso, agora });
    const sumiu = !publicacoes.some((p) => p.id === l.media_id);
    if (sumiu && l.result && l.result !== 'esperando' && r.result !== 'esperando') {
      await tx.execute(sql`update liame.brand_photo_import set result_due_at = null, updated_at = ${agora.toISOString()}::timestamptz where id = ${id}`);
      return;
    }
    await tx.execute(sql`
      update liame.brand_photo_import
         set result = ${r.result}, result_reason = ${r.reason}, result_reach = ${r.reach}, result_baseline = ${r.baseline},
             result_at = ${agora.toISOString()}::timestamptz, result_due_at = ${r.proxima ? r.proxima.toISOString() : null}::timestamptz,
             updated_at = ${agora.toISOString()}::timestamptz
       where id = ${id}`);
  }

  /** A medida de novo dos posts que ainda contavam quando entraram (o de menos de 7 dias), de qualquer empresa. */
  async medirLote(limite = 20, scope: JobScope = {}, agora = new Date()): Promise<number> {
    if (!this.database) return 0;
    const database = this.database;
    const ref = sql`${agora.toISOString()}::timestamptz`;
    const devidos = await withSystem(database.db, async (tx) =>
      (
        await tx.execute<{ id: string; tenant_id: string }>(sql`
          with devidas as materialized (
            select i.id from liame.brand_photo_import i
             where i.result_due_at <= ${ref} ${tenantFilter(scope, sql`i.tenant_id`)}
             order by i.result_due_at, i.id
             limit ${limite}
             for update of i skip locked
          )
          update liame.brand_photo_import i set result_due_at = ${ref} + ${RESERVA}::interval, updated_at = ${ref}
            from devidas d
           where i.id = d.id
          returning i.id, i.tenant_id`)
      ).rows,
    );
    let medidos = 0;
    for (const d of devidos) {
      try {
        await naTransacaoDaEmpresa(database, { tenantId: d.tenant_id, userId: null }, async () => {
          const tx = currentTx();
          const l = (await tx.execute<{ status: string; brand_id: string }>(sql`select status, brand_id from liame.brand_photo_import where id = ${d.id} for update`)).rows[0];
          if (!l) return;
          // O pedido que voltou para a fila (trazer de novo) mede no fim da vez dele.
          if (l.status !== 'trazido') {
            await tx.execute(sql`update liame.brand_photo_import set result_due_at = null where id = ${d.id}`);
            return;
          }
          if (!(await trazerLigado(this.flags, { tenantId: d.tenant_id, brandId: l.brand_id }))) {
            await tx.execute(sql`
              update liame.brand_photo_import set result_due_at = ${new Date(agora.getTime() + HORAS_DE_ESPERA_DESLIGADA * 3_600_000).toISOString()}::timestamptz
               where id = ${d.id}`);
            return;
          }
          await this.medirNaTransacao(d.id, agora);
          medidos += 1;
        });
      } catch (err) {
        // Falha fora do previsto (banco): a reserva vence e a medida volta (LIC-001).
        this.logger.error(`medir ${d.id}: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
      }
    }
    return medidos;
  }
}

