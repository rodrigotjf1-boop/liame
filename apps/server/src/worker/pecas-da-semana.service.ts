import { type CreatePostRequest, VIDEO_MONTAGE_LIMITS, type VideoCut, videoPalette } from '@liame/contracts';
import { type Database, type Tx, uuidv7, withSystem } from '@liame/database';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { type SQL, sql } from 'drizzle-orm';
import { baseDoPedido } from '../ai/criativo/contexto.js';
import { conferirPeca } from '../ai/criativo/peca.js';
import { AiError, AiGateway } from '../ai/gateway.js';
import { imagemComSimbolo } from '../ai/midia-criada/simbolo.js';
import { naTransacaoDaEmpresa } from '../ai/na-empresa.js';
import { registrarRecusa } from '../ai/recusas.js';
import { type BaseDosCartoes, conferirCartoes, contextoDosCartoes, mensagemDosCartoes, type PedidoDosCartoes, PROMPT_SOCIAL_CARTOES, RespostaDosCartoes, TAREFA_SOCIAL_CARTOES, WORKFLOW_DO_SOCIAL_CARTOES } from '../ai/social/cartoes.js';
import { type BaseDoPost, conferirTextoDoPost, type PostConferido, postDaResposta, RespostaDoPost } from '../ai/social/post.js';
import { baseDoPedidoDePost, contextoDoPost, FOTOS_NO_PEDIDO, mensagemDoPost, type PedidoDePostDoSocial, refDaFoto } from '../ai/social/post-contexto.js';
import { PROMPT_SOCIAL_POST, SOCIAL, TAREFA_SOCIAL_POST, WORKFLOW_DO_SOCIAL_POST } from '../ai/social/prompt.js';
import { type BaseDoStory, conferirTextoDoStory, contextoDoStory, mensagemDoStory, type PedidoDoStory, PROMPT_SOCIAL_STORY, RespostaDoStory, TAREFA_SOCIAL_STORY, WORKFLOW_DO_SOCIAL_STORY } from '../ai/social/story.js';
import { activeTraceId, writeAudit } from '../audit/audit.js';
import { codigoDoMotivo, esperaDaIa, minutosAteATentativa } from '../avaliacoes/sugestoes.js';
import { contaConectada } from '../connections/conectada.js';
import { FLAG_DOS_STORIES } from '../connectors/meta/publicacao.js';
import { FLAG_DO_PLANO_DE_CONTEUDO } from '../conteudo/conteudo.service.js';
import { criacaoLigada, ITENS_NO_CALENDARIO } from '../conteudo/criacao-ia.js';
import { esperaAIaNaMidia } from '../conteudo/ia-na-midia.js';
import { cartaoComTexto, type PaletaDoTexto } from '../conteudo/texto-na-imagem.js';
import {
  aberturaDoLote,
  diaNoFuso,
  diasDaSemanaNoPlano,
  FLAG_DO_VIDEO_MONTADO,
  FOTOS_NA_MONTAGEM,
  FOTOS_NO_CARROSSEL_DA_PECA,
  type FormatoDaPeca,
  instanteLocal,
  itemParaOSocial,
  MINUTOS_DE_ESPERA_DA_MONTAGEM,
  MINUTOS_DE_ESPERA_DA_PECA,
  mesmoProduto,
  midiaServe,
  nomeDaData,
  nomeDoProdutoNoBanco,
  oQueDesligaAsPecas,
  PECAS_POR_VOLTA,
  PEDIDO_DA_MONTAGEM,
  prazoDaFotoDaPeca,
  produtoCombina,
  RECORTE_DA_PECA,
  semanasDoPlano,
  semMidiaQueSirva,
  somarDias,
  TENTATIVAS_DA_PECA,
  type TipoDaMidia,
  textosDaMontagem,
  tipoQueOFormatoPede,
} from '../conteudo/pecas.js';
import { videosComTrechos } from '../conteudo/material.js';
import { cortesDosTrechos, PEDIDO_DOS_TRECHOS, TITULO_DOS_TRECHOS, VIDEOS_NOS_TRECHOS, type VideoComTrechos } from '../conteudo/trechos-do-reels.js';
import { currentTx } from '../context/request-context.js';
import { marcaDoCriativo } from '../criativo/base.js';
import { DATABASE } from '../database/database.module.js';
import { AppProblem } from '../errors/problems.js';
import { FlagService } from '../flags/flag.service.js';
import {
  fotosDeLadoNaEscolha,
  fotosDoGrupo,
  grupoDaFoto,
  itemNaJanelaDaR4,
  montagemDoPlanoNaJanela,
  origemNaJanelaDaR4,
  postDoGrupo,
  postNaJanelaDaR4,
  postQueConta,
} from '../fotos/biblioteca.js';
import { chaveDaFoto, chaveDaMiniatura } from '../fotos/conferencia.js';
import { FLAG_VIDEOS } from '../fotos/fotos.service.js';
import { processarFoto } from '../fotos/processar.js';
import { umaPorGrupo } from '../fotos/qualidade.js';
import { ARMAZEM_DE_IMAGENS, type ArmazemDeImagens } from '../imagens/armazem.js';
import { destinoDoPost } from '../posts/link-do-post.js';
import { type CanalDaMeta, PROVEDOR_DO_CANAL } from '../posts/post-plano.js';
import { PostsService, type TextoNoStory } from '../posts/posts.service.js';
import { achadosQueBarraramOPost, itensQueBarraramOPost } from '../posts/sugestoes-de-post.js';
import { REGRAS_DE_TEXTO_VERSAO } from '../policy/texto.js';
import { FLAG_DOS_MELHORES_MOMENTOS } from '../video/cortes-do-social.service.js';
import { coresDoVideoDaMarca } from '../video/cores-do-video.js';
import { textoParaConferir, videosMontadosHoje } from '../video/video-montado.service.js';
import { type JobScope, tenantFilter } from './outbox-publisher.js';
import { diaParaOModelo } from './posts-sugeridos.service.js';

// As peças da semana (PC6, parte 1; `plano-conteudo.md` §7.4 e §13; D-PC-3, D-PC-22, D-PC-24 e D-PC-25). Fica na pasta do
// worker: quem chama é o laço (`pecas-da-semana-loop.ts`). Duas partes:
//   - abrir as semanas: para cada plano aprovado com a função `plano_conteudo` ligada, a semana cujo lote chegou a hora
//     (5 dias antes da segunda; a semana que começa em menos de 5 dias, na aprovação) ganha a vez dela, uma vez só (o
//     índice único da semana), e os itens aprovados dela passam a esperar a peça. Com a função `criacao_ia` (PC13,
//     D-PC-74), o plano ainda PROPOSTO também abre: todas as semanas que não passaram, de uma vez, como a semana da
//     aprovação (a "Foto a produzir" até a véspera do item, às 14h), e os itens do calendário (proposto e trocado) passam
//     a esperar a peça, pela mesma vez, na mesma ordem e com as mesmas esperas;
//   - a vez de cada semana: as peças devidas, uma por vez, em três tempos, como os posts do Social media, para não segurar
//     uma transação enquanto o modelo responde: 1) banco (transação curta da empresa): o item, a mídia, o prazo da "Foto a
//     produzir" e as Fotos que servem; 2) o modelo, pelo gateway (sem transação), com o mesmo prompt, o mesmo contexto e a
//     mesma conferência dos posts dele (o item do plano no lugar do item da pauta; a tarefa `social_post`, que já tem rota);
//     3) banco: o post na Agenda e o pedido em Aprovações (pelo mesmo caminho do "Novo post", com o pedido feito pelo
//     funcionário em nome de quem aprovou o calendário) e o item ligado ao post, juntos.
// O Story não leva legenda (a Meta não publica legenda no Story): a peça dele é a mídia na hora do item, montada pelo código;
// no Story de foto, desde a PC19, com o texto curto na imagem que o Social media escreve (`pecaDoStory`; ERR-320). O custo
// de cada chamada vai ao plano (D-PC-29). Nada é publicado daqui: o post só sai com a
// aprovação de uma pessoa, com a chave de acesso ou o código do app, no lote da semana ou sozinho (com `criacao_ia`, também
// no "Aprovar e agendar" do plano inteiro: `PlanoDeConteudoService.aprovarEAgendar`).

const MINUTO_MS = 60_000;
/** O canal do plano (`content_plan.channels`) como o post o chama: a Página do plano é o canal `facebook` do post. */
const CANAL_DO_PLANO: Readonly<Record<string, CanalDaMeta>> = { instagram: 'instagram', pagina: 'facebook' };

export type DonoDaSemana = { tenantId: string; id: string };

/**
 * O que a vez fez com a peça. `pronta`: o post está na Agenda e o pedido, em Aprovações. `barrada`: a conferência barrou o
 * texto. `fora`: o item saiu do lote, com o motivo. `falhou`: não deu desta vez (`deVez` diz se as tentativas acabaram).
 * `esperando`: não é a vez dela agora, sem contar tentativa. `esperando_foto`: a "Foto a produzir" ainda pode chegar.
 * `ocupada`: o item não espera mais a peça (outra volta o tratou).
 */
export type VezDaPeca =
  | { status: 'pronta'; post: string; pedido: string; notas: string[] }
  | { status: 'barrada'; itens: string[] }
  | { status: 'fora'; motivo: string }
  | { status: 'falhou'; motivo: string; deVez: boolean }
  | { status: 'esperando'; motivo: string; ate: string }
  | { status: 'esperando_foto'; ate: string }
  | { status: 'ocupada' };

/** O que a vez fez com a semana: as peças da volta, ou por que não preparou nenhuma. */
export type VezDaSemana =
  | { status: 'preparada'; pecas: VezDaPeca[]; chegou: boolean; acabou: boolean }
  | { status: 'esperando'; motivo: string }
  | { status: 'descartada'; motivo: string }
  | { status: 'fora' };

export type MidiaLida = { id: string; kind: TipoDaMidia; product: string | null; description: string };

type ItemLido = {
  id: string;
  day: string;
  time: string;
  format: FormatoDaPeca;
  pillar: string;
  idea: string;
  cta: string | null;
  product_code: string | null;
  date_ref: string | null;
  status: string;
  piece_status: string | null;
  photo_id: string | null;
  produced_photo_id: string | null;
  /** A versão do item (o `updated_at`, em texto) lida no primeiro tempo: com `criacao_ia`, a gravação confere (PC13). */
  versao: string;
  /** O texto do post escrito pela pessoa na edição (PC14): a peça é montada com ele, sem o Social media. */
  person_text: string | null;
  /** A capa do Reels escolhida na edição (PC14): uma foto de Fotos ou um quadro do vídeo do item. */
  cover_photo_id: string | null;
  cover_offset_ms: number | null;
  /** O pedido de alteração do texto ao Social media (PC21): o que mudar e o texto de antes; nulos sem ele. */
  change_request: string | null;
  change_to: string | null;
  change_previous_text: string | null;
};

/** A capa do Reels escolhida na edição do item (PC14): a foto, ou o quadro do vídeo do item (`video`, o id dele). */
type CapaDaPeca = { foto: string } | { quadroMs: number; video: string };

/** O que vale para todas as peças da semana, lido no primeiro tempo. */
type SemanaLida = {
  alvo: DonoDaSemana;
  planId: string;
  brandId: string;
  semana: string;
  primeira: boolean;
  fuso: string;
  dias: { de: string; ate: string };
  canais: CanalDaMeta[];
  link: boolean;
  /** Em nome de quem o funcionário pede: quem aprovou o calendário (ou, sem ele na empresa, o dono). */
  emNomeDe: string;
  /**
   * A função `criacao_ia` ligada (PC13): a peça guarda a versão das regras de texto com que foi conferida, e o pedido
   * dela espera a aprovação até a hora do item (a aprovação única vem depois do calendário inteiro, não em 72 horas).
   */
  criacao: boolean;
  marca: { nome: string; dossie: string; fatos: string; proibidas: string[]; concorrentes: string[]; ofertas: string[] };
  /**
   * As funções da semana: os Stories, os vídeos, o vídeo montado (a R8: o Reels com foto vira o vídeo montado) e os
   * melhores momentos (`video_momentos`, por cima do vídeo montado, como na rota da montagem: o Reels com os trechos).
   */
  ligadas: { stories: boolean; videos: boolean; montagem: boolean; momentos: boolean };
  devidos: string[];
};

/**
 * O que a montagem do Reels sem vídeo do item decidiu (a R8; PC12, partes 1 e 2): a peça espera ou saiu (`fim`), o vídeo
 * montado está pronto em Fotos (`video`, com `trechos` quando ele saiu dos trechos dos vídeos), a montagem não deu
 * (`naoDeu`: o caminho do "sem vídeo que sirva") ou não é pedida (`semMontagem`, com o motivo: sem trechos que bastem e
 * menos de 3 fotos que sirvam, ou nenhum texto que o Compliance deixa; o item segue como hoje).
 */
type Montagem = { fim: VezDaPeca } | { video: MidiaLida; trechos: boolean } | { naoDeu: true } | { semMontagem: string };

/** O que a peça pede à fila do vídeo montado: os trechos dos vídeos (Z16) ou as fotos do produto (Z15). */
type PedidoDaMontagem = {
  template: string;
  formato: string;
  duracaoS: number;
  midias: string[];
  titulo: string;
  chamada: string;
  cortes: VideoCut[] | null;
  /** Só números e códigos, para a trilha. */
  auditoria: Record<string, unknown>;
};

type PecaLida =
  | { fim: VezDaPeca }
  | {
      story: true;
      midia: MidiaLida;
      publicarEm: string;
      notas: string[];
      versao: string;
      /**
       * O texto na imagem (PC19; §19.8 e D-PC-95): o pedido à Social media, a base da conferência, as cores da marca e o texto
       * que a pessoa escreveu na edição (a IA nunca o reescreve). Nulo no Story de vídeo: ele sai como hoje, sem texto.
       */
      texto: { pedido: PedidoDoStory; base: BaseDoStory; cores: PaletaDoTexto; daPessoa: string | null } | null;
    }
  | {
      story: false;
      formato: FormatoDaPeca;
      publicarEm: string;
      /** A versão do item lida no primeiro tempo (`ItemLido.versao`). */
      versao: string;
      pedido: PedidoDePostDoSocial;
      base: BaseDoPost;
      fotoDa: Map<string, MidiaLida>;
      substituta: boolean;
      /** O Reels sai com o vídeo montado (a R8): a nota `video_montado` na peça. */
      montada: boolean;
      /** O vídeo montado saiu dos trechos dos vídeos (Z16): a nota `video_trechos`, junto da `video_montado`. */
      trechos: boolean;
      /** O texto escrito pela pessoa na edição (PC14): com ele, a peça não chama o Social media. */
      textoDaPessoa: string | null;
      /** A capa do Reels escolhida na edição (PC14). */
      capa: CapaDaPeca | null;
      /**
       * Os cartões do carrossel criado (PC20, parte 3; §19.3 e D-PC-87): a mídia do item é o fundo criado pela IA; o pedido à
       * Social media (`social_cartoes`), a base da conferência, as cores da marca e o fundo. Nulo fora dele.
       */
      cartoes: { pedido: PedidoDosCartoes; base: BaseDosCartoes; cores: PaletaDoTexto; fundo: FundoDosCartoes } | null;
    };

/**
 * O fundo criado pela IA do carrossel (PC20, parte 3): o arquivo, a origem que os cartões herdam e se ele sai com o símbolo
 * de IA (D-A7-137; com ele, cada cartão é desenhado sobre o fundo e leva o símbolo).
 */
type FundoDosCartoes = { id: string; chave: string; provider: string; model: string; prompt: string; fonte: string; simbolo: boolean };

/** Os cartões prontos: as mídias guardadas, na ordem, e os textos que foram escritos nelas. */
type CartoesDoCarrossel = { fotos: string[]; textos: string[]; usageId: string };

/** O item saiu da espera enquanto a peça era montada (outra volta a tratou): o post não pode ficar. */
class ForaDaFila extends Error {}

/**
 * As mídias de Fotos do tipo pedido, prontas, que a escolha automática da peça pode usar no dia do item (a substituta da
 * "Foto a produzir" que não chegou e as fotos a mais do carrossel): pela R4, nenhuma saiu (ou está para sair) num post da
 * marca a menos de 21 dias, como a foto ou como um item do carrossel, nem está no calendário para outro item a menos de 21
 * dias, nem veio de um post do Instagram publicado a menos de 21 dias (o primeiro uso da foto trazida, PC3, parte 3;
 * D-PC-38), e as quase iguais do mesmo grupo contam como a mesma foto (PC3, parte 1; D-PC-37); e sem as que o plano deixa de
 * lado (PC3, parte 2; D-PC-37, segunda metade: o aviso da qualidade em aberto e a que foi mal, `fotosDeLadoNaEscolha`), no
 * `where`, antes do teto. As mais novas primeiro, com o grupo de cada uma (o carrossel não leva duas do mesmo grupo).
 */
export async function fotosLivresDaPeca(
  tx: Tx,
  alvo: { tenantId: string; brandId: string; planId: string; fuso: string },
  item: { id: string; day: string },
  tipo: TipoDaMidia,
  fora: readonly string[],
  limite: number,
): Promise<Array<MidiaLida & { grupo: string | null }>> {
  const deLado = [...(await fotosDeLadoNaEscolha(tx, alvo.brandId)).keys()];
  const semEstas = [...new Set([...fora, ...deLado])];
  return (
    await tx.execute<MidiaLida & { grupo: string | null }>(sql`
      select f.id, f.kind, f.product, f.description, ${grupoDaFoto(sql`f.id`)} as grupo
        from liame.brand_photo f
       where f.tenant_id = ${alvo.tenantId} and f.brand_id = ${alvo.brandId} and f.status = 'pronta' and f.removed_at is null and f.kind = ${tipo}
         ${semEstas.length ? sql`and f.id not in ${semEstas}` : sql``}
         and not exists (
           select 1 from liame.social_post sp
            where sp.tenant_id = f.tenant_id and sp.brand_id = f.brand_id
              and ${postDoGrupo(sql`sp`, sql`f.id`)}
              and ${postNaJanelaDaR4(sql`sp`, item.day, alvo.fuso)}
              and ${postQueConta(sql`sp`)})
         and not exists (
           select 1 from liame.content_plan_item o
            where o.plan_id = ${alvo.planId} and o.id <> ${item.id} and ${NO_CALENDARIO(sql`o`)} and o.piece_status is distinct from 'fora'
              and (o.photo_id in ${fotosDoGrupo(sql`f.id`)} or o.produced_photo_id in ${fotosDoGrupo(sql`f.id`)})
              and ${itemNaJanelaDaR4(sql`o`, item.day)})
         and not ${montagemDoPlanoNaJanela(alvo.planId, item.id, sql`f.id`, item.day)}
         and not ${origemNaJanelaDaR4(sql`f.id`, item.day, alvo.fuso)}
       order by f.created_at desc, f.id desc
       limit ${limite}`)
  ).rows;
}

/**
 * O item no calendário: o aprovado e, com a função `criacao_ia` (PC13: as peças com o calendário proposto), o proposto e o
 * trocado. No calendário aprovado só há item aprovado ou tirado (a aprovação passa todos os que valem a `aprovado`): para
 * ele, é o mesmo que `status = 'aprovado'`.
 */
const NO_CALENDARIO = (i: SQL): SQL => sql`${i}.status in ${[...ITENS_NO_CALENDARIO]}`;

/** O fuso da loja do plano (a do plano, ou a primeira da marca), como o resto do plano de conteúdo lê. */
const fusoDoPlano = (p: SQL): SQL => sql`coalesce(
  (select u.timezone from liame.unit u where u.id = ${p}.unit_id),
  (select u.timezone from liame.unit u where u.brand_id = ${p}.brand_id order by u.created_at, u.id limit 1),
  'America/Sao_Paulo')`;

@Injectable()
export class PecasDaSemanaService {
  private readonly logger = new Logger('pecas-da-semana');

  constructor(
    @Inject(DATABASE) private readonly database: Database | null,
    private readonly flags: FlagService,
    private readonly gateway: AiGateway,
    private readonly posts: PostsService,
    // O armazém das imagens (PC20, parte 3): os cartões do carrossel criado são desenhados sobre o fundo e guardados. Sem
    // ele (um teste sem armazém), o carrossel criado sai como a foto do fundo, como antes.
    @Optional() @Inject(ARMAZEM_DE_IMAGENS) private readonly armazem?: ArmazemDeImagens,
  ) {}

  // ---------------------------------------------------------------- abrir as semanas

  /**
   * Abre a vez das semanas cujo lote chegou a hora (D-PC-25), de cada plano aprovado com a função `plano_conteudo`
   * ligada, em páginas, continuando de onde a anterior parou. O plano que já tem todas as semanas abertas fica de fora
   * da consulta. Devolve quantas semanas abriram.
   */
  async abrirSemanas(planosPorPagina = 200, agora = new Date(), scope: JobScope = {}): Promise<number> {
    const database = this.banco();
    type Plano = { tenant_id: string; plan_id: string; brand_id: string };
    let depoisDe: Plano | null = null;
    let abertas = 0;
    for (;;) {
      const cursor: Plano | null = depoisDe;
      const planos: Plano[] = await withSystem(database.db, async (tx): Promise<Plano[]> =>
        (
          await tx.execute<Plano>(sql`
            select p.tenant_id, p.id as plan_id, p.brand_id
              from liame.content_plan p
             where ((p.status = 'aprovado' and p.approved_at is not null) or p.status = 'proposto')
               ${cursor ? sql`and (p.tenant_id, p.id) > (${cursor.tenant_id}::uuid, ${cursor.plan_id}::uuid)` : sql``}
               ${tenantFilter(scope, sql`p.tenant_id`)}
               and (select count(*) from liame.content_plan_week w where w.plan_id = p.id) < ((p.to_day - date_trunc('week', p.from_day)::date) / 7 + 1)
             order by p.tenant_id, p.id
             limit ${planosPorPagina}`)
        ).rows,
      );
      for (const p of planos) {
        try {
          abertas += await naTransacaoDaEmpresa(database, { tenantId: p.tenant_id, userId: null }, () => this.abrirDoPlano({ tenantId: p.tenant_id, planId: p.plan_id, brandId: p.brand_id }, agora));
        } catch (err) {
          // Um plano que falha não segura os outros; a próxima volta tenta de novo.
          this.logger.error(`peças da semana: abrir as semanas do plano ${p.plan_id}: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
        }
      }
      if (planos.length < planosPorPagina) return abertas;
      depoisDe = planos[planos.length - 1]!;
    }
  }

  private async abrirDoPlano(alvo: { tenantId: string; planId: string; brandId: string }, agora: Date): Promise<number> {
    const tx = currentTx();
    if (!(await this.flags.isEnabled(FLAG_DO_PLANO_DE_CONTEUDO, this.flags.context({ tenantId: alvo.tenantId, brandId: alvo.brandId })))) return 0;
    const p = (
      await tx.execute<{ status: string; from_day: string; to_day: string; approved_at: Date | string | null; fuso: string }>(sql`
        select p.status, to_char(p.from_day, 'YYYY-MM-DD') as from_day, to_char(p.to_day, 'YYYY-MM-DD') as to_day, p.approved_at, ${fusoDoPlano(sql`p`)} as fuso
          from liame.content_plan p where p.id = ${alvo.planId} and p.tenant_id = ${alvo.tenantId}`)
    ).rows[0];
    if (!p) return 0;
    // O calendário proposto (PC13, D-PC-74): só com a função `criacao_ia`, as peças de TODAS as semanas nascem com ele.
    const doProposto = p.status === 'proposto';
    if (doProposto) {
      if (!(await criacaoLigada(this.flags, { tenantId: alvo.tenantId }, alvo.brandId))) return 0;
    } else if (p.status !== 'aprovado' || !p.approved_at) return 0;
    const aprovadoEm = p.approved_at ? new Date(p.approved_at) : agora;
    const hoje = diaNoFuso(agora, p.fuso);
    const quando = agora.toISOString();
    let abertas = 0;
    for (const semana of semanasDoPlano(p.from_day, p.to_day)) {
      // A semana que já acabou não abre (a função ligada tarde, a rotina parada): nada dela sairia a tempo.
      if (somarDias(semana, 6) < hoje) continue;
      // No proposto, toda semana abre agora e como a da aprovação: a "Foto a produzir" de cada item vai até a véspera
      // dele, às 14h (D-PC-24 revista), e não até a véspera de um lote que não existe mais.
      const { primeira, abre } = doProposto ? { primeira: true, abre: agora } : aberturaDoLote(semana, aprovadoEm, p.fuso);
      if (abre.getTime() > agora.getTime()) continue;
      const r = await tx.execute<{ id: string }>(sql`
        insert into liame.content_plan_week (id, tenant_id, plan_id, week_start, first_week, status, next_attempt_at, created_at, updated_at)
        values (${uuidv7()}, ${alvo.tenantId}, ${alvo.planId}, ${semana}::date, ${primeira}, 'preparando', ${quando}::timestamptz, ${quando}::timestamptz, ${quando}::timestamptz)
        on conflict (plan_id, week_start) do nothing
        returning id`);
      if (!r.rows.length) continue;
      const dias = diasDaSemanaNoPlano(semana, { de: p.from_day, ate: p.to_day });
      await tx.execute(sql`
        update liame.content_plan_item
           set piece_status = 'esperando', piece_next_at = ${quando}::timestamptz, updated_at = ${quando}::timestamptz
         where plan_id = ${alvo.planId} and tenant_id = ${alvo.tenantId} and ${NO_CALENDARIO(sql`content_plan_item`)} and piece_status is null
           and day between ${dias.de}::date and ${dias.ate}::date`);
      abertas += 1;
    }
    return abertas;
  }

  // ---------------------------------------------------------------- a vez de cada semana

  /** Trata a semana na vez dela: as peças devidas, uma por vez, e o fim da volta. O relógio injetado vale para tudo (V34). */
  async prepararSemana(alvo: DonoDaSemana, agora = new Date()): Promise<VezDaSemana> {
    const lida = await this.naEmpresa(alvo, () => this.lerSemana(alvo, agora));
    if ('status' in lida) return lida;
    const pecas: VezDaPeca[] = [];
    for (const [n, itemId] of lida.devidos.entries()) {
      let v: VezDaPeca;
      try {
        v = await this.prepararPeca(lida, itemId, agora);
      } catch (err) {
        // Falha fora do previsto numa peça: conta como tentativa dela; as outras seguem (LIC-001).
        this.logger.error(`peça ${itemId}: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
        try {
          v = await this.pecaFalhou(lida, itemId, 'erro', agora);
        } catch (err2) {
          this.logger.error(`peça ${itemId}: não foi possível registrar a falha: ${err2 instanceof Error ? err2.message : String(err2)}`);
          v = { status: 'falhou', motivo: 'erro', deVez: false };
        }
      }
      pecas.push(v);
      // A IA parada, no limite ou sem rota: as outras peças devidas pediriam à toa agora; esperam junto, até a mesma hora.
      if (v.status === 'esperando' && v.motivo.startsWith('ia_')) {
        const motivo = v.motivo;
        const ate = v.ate;
        const restantes = lida.devidos.slice(n + 1);
        if (restantes.length) await this.naEmpresa(alvo, () => this.adiarAsOutras(lida, restantes, motivo, ate, agora));
        break;
      }
    }
    return this.naEmpresa(alvo, () => this.fecharAVez(lida, pecas, agora));
  }

  /** As peças devidas que a volta não tratou esperam a IA voltar, sem contar tentativa (a mesma hora da que pediu). */
  private async adiarAsOutras(s: SemanaLida, itens: readonly string[], motivo: string, ate: string, agora: Date): Promise<void> {
    await currentTx().execute(sql`
      update liame.content_plan_item
         set piece_status = 'esperando', piece_reason = ${motivo}, piece_next_at = ${ate}::timestamptz, updated_at = ${agora.toISOString()}::timestamptz
       where id in ${itens} and tenant_id = ${s.alvo.tenantId} and piece_status in ('esperando', 'esperando_foto')`);
  }

  /** A falha fora do previsto da semana inteira (o laço registra): a volta espera mais a cada falha seguida, até um dia. */
  async semanaFalhou(alvo: DonoDaSemana, agora = new Date()): Promise<void> {
    const ref = sql`${agora.toISOString()}::timestamptz`;
    await withSystem(this.banco().db, (tx) =>
      tx.execute(sql`
        update liame.content_plan_week
           set attempts = least(attempts + 1, 1000), reason = 'erro',
               next_attempt_at = ${ref} + (least(15 * power(2, least(attempts, 7)), 1440) || ' minutes')::interval, updated_at = ${ref}
         where id = ${alvo.id} and tenant_id = ${alvo.tenantId} and status = 'preparando'`),
    );
  }

  /** O primeiro tempo da semana: a vez, o plano, as chaves e o que vale para todas as peças; ou o que a vez decidiu. */
  private async lerSemana(alvo: DonoDaSemana, agora: Date): Promise<SemanaLida | VezDaSemana> {
    const tx = currentTx();
    const quando = agora.toISOString();
    const w = (
      await tx.execute<{ status: string; plan_id: string; week_start: string; first_week: boolean }>(sql`
        select status, plan_id, to_char(week_start, 'YYYY-MM-DD') as week_start, first_week
          from liame.content_plan_week where id = ${alvo.id} and tenant_id = ${alvo.tenantId}
         for update`)
    ).rows[0];
    if (!w || w.status !== 'preparando') return { status: 'fora' };
    const p = (
      await tx.execute<{ status: string; brand_id: string; from_day: string; to_day: string; approved_by: string | null; channels: string[]; fuso: string; viva: boolean }>(sql`
        select p.status, p.brand_id, to_char(p.from_day, 'YYYY-MM-DD') as from_day, to_char(p.to_day, 'YYYY-MM-DD') as to_day, p.approved_by, p.channels,
               ${fusoDoPlano(sql`p`)} as fuso, (select b.archived_at is null from liame.brand b where b.id = p.brand_id) as viva
          from liame.content_plan p where p.id = ${w.plan_id} and p.tenant_id = ${alvo.tenantId}`)
    ).rows[0];
    if (!p) return { status: 'fora' };
    const dias = diasDaSemanaNoPlano(w.week_start, { de: p.from_day, ate: p.to_day });
    const emUmaHora = new Date(agora.getTime() + MINUTOS_DE_ESPERA_DA_PECA * MINUTO_MS);
    // A função `criacao_ia` (PC13): com ela, a semana do calendário ainda proposto prepara como a do aprovado.
    const criacao = await criacaoLigada(this.flags, { tenantId: alvo.tenantId }, p.brand_id);
    // O calendário proposto com a função desligada depois de a semana abrir: a semana espera (nada se perde); a função
    // ligada de novo, ela continua. O plano recusado ou cancelado tira as peças na hora (`PlanoDeConteudoService.recusar`).
    if (p.status === 'proposto' && !criacao) return this.esperarASemana(tx, alvo, 'criacao_ia_desligada', emUmaHora, agora);
    // O plano saiu de `aprovado` (o último dia passou) ou a marca foi arquivada: a semana acaba, e o que esperava sai.
    if (p.status !== 'aprovado' && p.status !== 'proposto') return this.descartarASemana(tx, alvo, w.plan_id, dias, `plano_${codigoDoMotivo(p.status)}`.slice(0, 40), agora);
    if (!p.viva) return this.descartarASemana(tx, alvo, w.plan_id, dias, 'marca_arquivada', agora);

    // A peça cuja hora chegou sem ela (a vez parada, as chaves desligadas): sai, com o motivo.
    await tx.execute(sql`
      update liame.content_plan_item
         set piece_status = 'fora', piece_reason = 'hora_passou', piece_next_at = null, piece_done_at = ${quando}::timestamptz, updated_at = ${quando}::timestamptz
       where plan_id = ${w.plan_id} and tenant_id = ${alvo.tenantId} and ${NO_CALENDARIO(sql`content_plan_item`)} and piece_status in ('esperando', 'esperando_foto')
         and day between ${dias.de}::date and ${dias.ate}::date
         and ((day + time_local)::timestamp at time zone ${p.fuso}) <= ${quando}::timestamptz`);

    const marca = { tenantId: alvo.tenantId, brandId: p.brand_id };
    const desligado = await oQueDesligaAsPecas(tx, this.flags, marca);
    if (desligado) return this.esperarASemana(tx, alvo, desligado, emUmaHora, agora);

    // Os canais: os do plano (o Instagram sempre; a Página, se a pessoa marcou), com uma conta só conectada à marca.
    const contas = await tx.execute<{ provider: string; n: number }>(sql`
      select a.provider, count(*)::int as n from liame.connected_account a
       where a.tenant_id = ${alvo.tenantId} and a.brand_id = ${p.brand_id} and ${contaConectada('a')}
         and a.provider in ${Object.values(PROVEDOR_DO_CANAL)}
       group by a.provider`);
    const doPlano = [...new Set(p.channels.map((c) => CANAL_DO_PLANO[c]).filter((c): c is CanalDaMeta => c !== undefined))];
    const canais = (['instagram', 'facebook'] as const).filter((c) => doPlano.includes(c) && contas.rows.some((l) => l.provider === PROVEDOR_DO_CANAL[c] && l.n === 1));
    if (!canais.includes('instagram')) return this.esperarASemana(tx, alvo, 'sem_canal', emUmaHora, agora);

    // Quem responde pelo que o funcionário propõe em público: quem aprovou o calendário, se ainda está na empresa; senão, o dono.
    const quem = (
      await tx.execute<{ user_id: string }>(sql`
        select m.user_id from liame.membership m
         where m.tenant_id = ${alvo.tenantId} and m.revoked_at is null and (m.user_id = ${p.approved_by} or m.role_key = 'dono')
         order by (m.user_id = ${p.approved_by}) desc nulls last
         limit 1`)
    ).rows[0];
    if (!quem) return this.esperarASemana(tx, alvo, 'sem_dono', emUmaHora, agora);
    const daMarca = await marcaDoCriativo(p.brand_id, p.fuso, agora);
    if (!daMarca) return this.esperarASemana(tx, alvo, 'sem_dossie', emUmaHora, agora);
    const destino = await destinoDoPost(tx, alvo.tenantId, p.brand_id);
    const contexto = this.flags.context({ tenantId: alvo.tenantId, brandId: p.brand_id });
    const montagem = await this.flags.isEnabled(FLAG_DO_VIDEO_MONTADO, contexto);

    // A IA no material (PC15, parte 2): a peça espera a vez da IA na foto do item (`esperaAIaNaMidia`, no filtro antes do
    // limite, V84); a semana volta na volta seguinte, e a foto ajustada (ou a original, com o motivo) já está no item.
    const devidos = (
      await tx.execute<{ id: string }>(sql`
        select id from liame.content_plan_item
         where plan_id = ${w.plan_id} and tenant_id = ${alvo.tenantId} and ${NO_CALENDARIO(sql`content_plan_item`)} and day between ${dias.de}::date and ${dias.ate}::date
           and ((piece_status = 'esperando' and (piece_next_at is null or piece_next_at <= ${quando}::timestamptz))
                or (piece_status = 'esperando_foto' and (produced_photo_id is not null or piece_next_at <= ${quando}::timestamptz)))
           and not ${esperaAIaNaMidia(sql`content_plan_item`)}
         order by day, time_local, position, id
         limit ${PECAS_POR_VOLTA}`)
    ).rows.map((l) => l.id);
    return {
      alvo,
      planId: w.plan_id,
      brandId: p.brand_id,
      semana: w.week_start,
      primeira: w.first_week,
      fuso: p.fuso,
      dias,
      canais,
      link: destino.ok,
      emNomeDe: quem.user_id,
      criacao,
      marca: {
        nome: daMarca.nome,
        dossie: daMarca.dossie,
        fatos: daMarca.fatos,
        proibidas: daMarca.proibidas,
        concorrentes: daMarca.concorrentes,
        ofertas: daMarca.conteudo.offers.items,
      },
      ligadas: {
        stories: await this.flags.isEnabled(FLAG_DOS_STORIES, contexto),
        videos: await this.flags.isEnabled(FLAG_VIDEOS, contexto),
        montagem,
        momentos: montagem && (await this.flags.isEnabled(FLAG_DOS_MELHORES_MOMENTOS, contexto)),
      },
      devidos,
    };
  }

  /** O fim da volta: a próxima, ou o lote que chegou (nenhuma peça mais sendo preparada), ou a semana pronta. */
  private async fecharAVez(s: SemanaLida, pecas: VezDaPeca[], agora: Date): Promise<VezDaSemana> {
    const tx = currentTx();
    const quando = agora.toISOString();
    const w = (await tx.execute<{ status: string; ready_at: Date | null }>(sql`select status, ready_at from liame.content_plan_week where id = ${s.alvo.id} and tenant_id = ${s.alvo.tenantId} for update`)).rows[0];
    if (!w || w.status !== 'preparando') return { status: 'fora' };
    const c = (
      await tx.execute<{ esperando: number; foto: number; proxima: Date | null; prontas: number; fora: number; barradas: number; falharam: number }>(sql`
        select count(*) filter (where piece_status = 'esperando')::int as esperando,
               count(*) filter (where piece_status = 'esperando_foto')::int as foto,
               min(coalesce(piece_next_at, ${quando}::timestamptz)) filter (where piece_status in ('esperando', 'esperando_foto')) as proxima,
               count(*) filter (where piece_status = 'pronta')::int as prontas,
               count(*) filter (where piece_status = 'fora')::int as fora,
               count(*) filter (where piece_status = 'barrada')::int as barradas,
               count(*) filter (where piece_status = 'falhou')::int as falharam
          from liame.content_plan_item
         where plan_id = ${s.planId} and tenant_id = ${s.alvo.tenantId} and ${NO_CALENDARIO(sql`content_plan_item`)} and day between ${s.dias.de}::date and ${s.dias.ate}::date`)
    ).rows[0]!;
    const chegou = c.esperando === 0;
    const acabou = chegou && c.foto === 0;
    const proxima = c.proxima && new Date(c.proxima).getTime() > agora.getTime() ? new Date(c.proxima).toISOString() : quando;
    await tx.execute(sql`
      update liame.content_plan_week
         set status = ${acabou ? 'pronta' : 'preparando'}, reason = null, attempts = 0,
             next_attempt_at = ${acabou ? null : proxima}::timestamptz,
             ready_at = case when ${chegou} then coalesce(ready_at, ${quando}::timestamptz) else ready_at end,
             finished_at = ${acabou ? quando : null}::timestamptz, updated_at = ${quando}::timestamptz
       where id = ${s.alvo.id} and tenant_id = ${s.alvo.tenantId}`);
    // O lote chegou agora: a trilha leva só as contagens.
    if (chegou && !w.ready_at) {
      await writeAudit(tx, {
        tenantId: s.alvo.tenantId,
        actorType: 'agent',
        actorId: null,
        actorLabel: SOCIAL.name,
        action: 'plano_conteudo.lote_chegou',
        resourceType: 'content_plan',
        resourceId: s.planId,
        after: { semana: s.semana, prontas: c.prontas, fora: c.fora, barradas: c.barradas, falharam: c.falharam, esperando_foto: c.foto, agent_key: SOCIAL.key },
        traceId: activeTraceId(),
        origin: 'worker',
        agent: SOCIAL.key,
      });
    }
    return { status: 'preparada', pecas, chegou, acabou };
  }

  /** A semana não prepara agora (chave desligada, sem rede, sem Minha marca): olha de novo depois, sem contar nada. */
  private async esperarASemana(tx: Tx, alvo: DonoDaSemana, motivo: string, ate: Date, agora: Date): Promise<VezDaSemana> {
    const r = await tx.execute(sql`
      update liame.content_plan_week set reason = ${motivo}, next_attempt_at = ${ate.toISOString()}::timestamptz, updated_at = ${agora.toISOString()}::timestamptz
       where id = ${alvo.id} and tenant_id = ${alvo.tenantId} and status = 'preparando'
      returning id`);
    return r.rows.length ? { status: 'esperando', motivo } : { status: 'fora' };
  }

  /** A semana acaba sem as peças que esperavam (o plano saiu de `aprovado`, a marca foi arquivada): elas saem, com o motivo. */
  private async descartarASemana(tx: Tx, alvo: DonoDaSemana, planId: string, dias: { de: string; ate: string }, motivo: string, agora: Date): Promise<VezDaSemana> {
    const quando = agora.toISOString();
    await tx.execute(sql`
      update liame.content_plan_item
         set piece_status = 'fora', piece_reason = ${motivo}, piece_next_at = null, piece_done_at = ${quando}::timestamptz, updated_at = ${quando}::timestamptz
       where plan_id = ${planId} and tenant_id = ${alvo.tenantId} and piece_status in ('esperando', 'esperando_foto') and day between ${dias.de}::date and ${dias.ate}::date`);
    await tx.execute(sql`
      update liame.content_plan_week set status = 'descartada', reason = ${motivo}, next_attempt_at = null, finished_at = ${quando}::timestamptz, updated_at = ${quando}::timestamptz
       where id = ${alvo.id} and tenant_id = ${alvo.tenantId} and status = 'preparando'`);
    return { status: 'descartada', motivo };
  }

  // ---------------------------------------------------------------- a peça de cada item

  /** Prepara a peça de um item: a mídia, o texto do Social media (fora do Story) e o post com o pedido. */
  private async prepararPeca(s: SemanaLida, itemId: string, agora: Date): Promise<VezDaPeca> {
    const quem = { tenantId: s.alvo.tenantId, userId: null };
    // ---- 1. O banco: o item, a mídia, o prazo da foto e as Fotos que servem.
    const lida = await naTransacaoDaEmpresa<PecaLida>(this.banco(), quem, () => this.lerPeca(s, itemId, agora));
    if ('fim' in lida) return lida.fim;
    if (lida.story) return this.pecaDoStory(s, itemId, lida, agora);
    // O texto que a pessoa escreveu na edição (PC14): a IA nunca o reescreve. A peça é montada com ele, sem chamar o
    // Social media (US$ 0), pela mesma conferência dos posts dele e o mesmo "Novo post"; a mídia é a do item.
    if (lida.textoDaPessoa !== null) return this.comOTextoDaPessoa(s, itemId, lida, lida.textoDaPessoa, agora);

    // ---- 2. O Social media: o mesmo prompt, o mesmo contexto e a mesma conferência dos posts dele.
    let r: Awaited<ReturnType<AiGateway['structured']>>;
    try {
      r = await this.gateway.structured({
        tenantId: s.alvo.tenantId,
        brandId: s.brandId,
        // Ninguém pediu esta peça agora: é rotina do sistema, e não entra no limite por pessoa. O custo vai ao plano.
        userId: null,
        workflow: WORKFLOW_DO_SOCIAL_POST,
        task: TAREFA_SOCIAL_POST,
        promptVersion: `${PROMPT_SOCIAL_POST.key}@${PROMPT_SOCIAL_POST.version}`,
        instructions: PROMPT_SOCIAL_POST.content,
        context: contextoDoPost(lida.pedido),
        messages: [{ role: 'user', content: mensagemDoPost(lida.pedido) }],
        schema: RespostaDoPost,
      });
    } catch (err) {
      if (!(err instanceof AiError)) throw err;
      if (err.code === 'entrada-grande') return this.naItem(s, (tx) => this.pecaFora(tx, s, itemId, 'grande_demais', agora));
      if (err.code === 'indisponivel') return this.pecaFalhou(s, itemId, 'ia_fora_do_ar', agora);
      // A IA desligada, parada, sem rota ou no limite: não é falha da peça. Ela espera, sem contar tentativa.
      const ate = err.detalhe.voltaEm ?? new Date(agora.getTime() + MINUTOS_DE_ESPERA_DA_PECA * MINUTO_MS);
      return this.naItem(s, (tx) => this.pecaEsperando(tx, s, itemId, esperaDaIa(err.code, err.detalhe.teto), ate, agora));
    }
    await this.somarCusto(s, r.costUsdMicros);
    const resposta = RespostaDoPost.safeParse(r.object);
    if (!resposta.success) return this.pecaFalhou(s, itemId, 'formato', agora);

    const resultado = postDaResposta(resposta.data, lida.base);
    if (!resultado.ok) {
      // Nenhuma das Fotos serve ao item: a peça sai, com o motivo (o porquê do modelo fica só no log, sem o texto do item).
      if (resultado.descarte === 'sem_foto') {
        this.logger.log(`peça ${itemId}: nenhuma foto combina com o item (uso ${r.usageId})`);
        return this.naItem(s, (tx) => this.pecaFora(tx, s, itemId, lida.substituta ? semMidiaQueSirva(lida.formato) : 'foto_nao_combina', agora));
      }
      // O resto não chegou à conferência (a foto fora da lista, o canal que falta, o texto vazio, longo ou com dado pessoal):
      // conta em Sua equipe, sem o texto, e a peça tenta de novo.
      const doCompliance = resultado.descarte === 'dado_pessoal';
      await registrarRecusa(this.banco(), {
        tenantId: s.alvo.tenantId,
        brandId: s.brandId,
        userId: null,
        usageId: r.usageId,
        member: SOCIAL.key,
        workflow: WORKFLOW_DO_SOCIAL_POST,
        kind: doCompliance ? 'compliance' : resultado.descarte,
        rules: doCompliance ? ['dado_pessoal'] : [],
        rulesVersion: doCompliance ? REGRAS_DE_TEXTO_VERSAO : null,
      });
      return this.pecaFalhou(s, itemId, resultado.descarte, agora);
    }
    const post = resultado.post;
    if (post.situacao === 'barrou') return this.naItem(s, (tx) => this.pecaBarrada(tx, s, itemId, post, agora));
    const midia = lida.fotoDa.get(post.foto)!;
    // ---- 3. Os cartões do carrossel criado (PC20, parte 3), fora da transação: a Social media e o desenho.
    const cartoes = await this.cartoesDaPeca(s, itemId, lida, midia);
    // ---- 4. O post na Agenda, o pedido em Aprovações e o item ligado ao post, juntos.
    return this.gravar(
      s,
      itemId,
      {
        formato: lida.formato,
        versao: lida.versao,
        midia,
        publicarEm: lida.publicarEm,
        textos: post.textos,
        notas: [...(lida.substituta ? ['outra_foto'] : []), ...(lida.montada ? ['video_montado'] : []), ...(lida.trechos ? ['video_trechos'] : []), ...cartoes.notas],
        usageId: r.usageId,
        capa: lida.capa,
        cartoes: cartoes.feitos,
      },
      agora,
    );
  }

  /**
   * Os cartões da peça, quando ela é o carrossel criado e a mídia escolhida é o fundo (`cartoesDoCarrossel`). Sem eles, a
   * nota `carrossel_sem_cartoes`, e o carrossel sai como a foto do fundo (a `virou_foto` do `gravar`).
   */
  private async cartoesDaPeca(s: SemanaLida, itemId: string, lida: Extract<PecaLida, { story: false }>, midia: MidiaLida): Promise<{ feitos: CartoesDoCarrossel | null; notas: string[] }> {
    if (!lida.cartoes || lida.cartoes.fundo.id !== midia.id) return { feitos: null, notas: [] };
    const feitos = await this.cartoesDoCarrossel(s, itemId, lida.cartoes);
    return { feitos, notas: feitos ? [] : ['carrossel_sem_cartoes'] };
  }

  /**
   * Os cartões do carrossel criado (PC20, parte 3; §19.3 e D-PC-87): a Social media escreve o texto de cada um
   * (`social_cartoes`), conferido (`conferirCartoes`, a mesma régua do eval), e o código o põe no fundo criado pela IA, com
   * as cores da marca (`cartaoComTexto`). Cada cartão fica guardado como mídia criada (fora de Fotos, como o fundo), com a
   * origem do fundo; com o símbolo de IA no fundo, ele é desenhado em cada cartão. Qualquer falha (a IA fora, sem rota — a
   * 0207 —, a resposta que não passa, o desenho ou a gravação) devolve nulo, com o motivo no log, sem o texto.
   */
  private async cartoesDoCarrossel(s: SemanaLida, itemId: string, c: NonNullable<Extract<PecaLida, { story: false }>['cartoes']>): Promise<CartoesDoCarrossel | null> {
    let r: Awaited<ReturnType<AiGateway['structured']>>;
    try {
      r = await this.gateway.structured({
        tenantId: s.alvo.tenantId,
        brandId: s.brandId,
        // Rotina do sistema, como o texto do post: fora do limite por pessoa, o custo vai ao plano.
        userId: null,
        workflow: WORKFLOW_DO_SOCIAL_CARTOES,
        task: TAREFA_SOCIAL_CARTOES,
        promptVersion: `${PROMPT_SOCIAL_CARTOES.key}@${PROMPT_SOCIAL_CARTOES.version}`,
        instructions: PROMPT_SOCIAL_CARTOES.content,
        context: contextoDosCartoes(c.pedido),
        messages: [{ role: 'user', content: mensagemDosCartoes(c.pedido) }],
        schema: RespostaDosCartoes,
      });
    } catch (err) {
      if (!(err instanceof AiError)) throw err;
      this.logger.log(`peça ${itemId}: o carrossel sai sem os cartões (${err.code})`);
      return null;
    }
    await this.somarCusto(s, r.costUsdMicros);
    const resposta = RespostaDosCartoes.safeParse(r.object);
    const conferido = resposta.success ? conferirCartoes(resposta.data.cartoes, c.base) : null;
    if (!conferido?.ok) {
      // Os cartões que não passaram contam em Sua equipe, sem o texto (como o Story).
      const motivo = conferido && !conferido.ok ? conferido.motivo : 'formato';
      const doCompliance = motivo === 'compliance' || motivo === 'dado_pessoal';
      const regras = conferido && !conferido.ok ? (conferido.achados.length ? [...new Set(conferido.achados.map((a) => a.tipo))] : [conferido.motivo]) : [];
      await registrarRecusa(this.banco(), {
        tenantId: s.alvo.tenantId,
        brandId: s.brandId,
        userId: null,
        usageId: r.usageId,
        member: SOCIAL.key,
        workflow: WORKFLOW_DO_SOCIAL_CARTOES,
        kind: doCompliance ? 'compliance' : motivo,
        rules: doCompliance ? regras : [],
        rulesVersion: doCompliance ? REGRAS_DE_TEXTO_VERSAO : null,
      });
      return null;
    }
    try {
      return { fotos: await this.guardarOsCartoes(s, c.fundo, conferido.cartoes, c.cores), textos: conferido.cartoes, usageId: r.usageId };
    } catch (err) {
      this.logger.warn(`peça ${itemId}: os cartões não foram guardados (${err instanceof Error ? err.message : String(err)}); o carrossel sai como a foto do fundo`);
      return null;
    }
  }

  /**
   * Desenha e guarda os cartões: cada um sobre o fundo (com o símbolo de IA desenhado quando o fundo o leva), processado como
   * a foto enviada (a cópia e a miniatura). Os arquivos primeiro; as linhas depois, prontas e conferidas (o fundo passou pela
   * conferência da imagem, e o texto, pela `conferirCartoes`), numa transação. O cartão igual a um que a marca já tem (a peça
   * refeita com o mesmo texto) volta o de antes, e o arquivo novo sai. Devolve os ids, na ordem.
   */
  private async guardarOsCartoes(s: SemanaLida, fundo: FundoDosCartoes, textos: readonly string[], cores: PaletaDoTexto): Promise<string[]> {
    const armazem = this.armazem!;
    const base = await armazem.ler(fundo.chave);
    const prontos: Array<{ id: string; chave: string; sha256: string; bytes: number; largura: number; altura: number }> = [];
    const gravadas: string[] = [];
    // Nada fica solto: o que falhar no meio (o desenho, um arquivo, a transação) tira os arquivos já gravados.
    const desfazer = async (err: unknown): Promise<never> => {
      if (gravadas.length) await armazem.apagar(gravadas).catch((e: unknown) => this.logger.warn(`os cartões que não ficaram não saíram do armazenamento (${e instanceof Error ? e.message : String(e)})`));
      throw err;
    };
    try {
      for (const texto of textos) {
        const cartao = await cartaoComTexto(base, texto, cores);
        const foto = await processarFoto(fundo.simbolo ? (await imagemComSimbolo(cartao.bytes)).bytes : cartao.bytes);
        const id = uuidv7();
        const chave = chaveDaFoto(s.alvo.tenantId, s.brandId, id);
        gravadas.push(chave, chaveDaMiniatura(chave));
        await armazem.gravar(chave, foto.copia.bytes);
        await armazem.gravar(chaveDaMiniatura(chave), foto.miniatura.bytes);
        prontos.push({ id, chave, sha256: foto.sha256, bytes: foto.copia.bytes.length, largura: foto.copia.largura, altura: foto.copia.altura });
      }
    } catch (err) {
      return desfazer(err);
    }
    const quem = { tenantId: s.alvo.tenantId, userId: null };
    const ids = await naTransacaoDaEmpresa(this.banco(), quem, async () => {
      const tx = currentTx();
      const saida: Array<{ id: string; repetido: boolean }> = [];
      for (const p of prontos) {
        // O símbolo (D-A7-137): já está desenhado no cartão; a cópia "com o símbolo" é o próprio arquivo.
        const inserida = await tx.execute<{ id: string }>(sql`
          insert into liame.brand_photo (id, tenant_id, brand_id, status, object_key, sha256, bytes, width, height, product, description, uploaded_by,
                                         ai_created_at, ai_created_provider, ai_created_model, ai_created_prompt, ai_created_cost_usd_micros,
                                         ai_created_source, ai_created_confirmed_at, ai_mark, ai_mark_key, ai_mark_bytes)
          values (${p.id}, ${s.alvo.tenantId}, ${s.brandId}, 'pronta', ${p.chave}, ${p.sha256}, ${p.bytes}, ${p.largura}, ${p.altura}, null, '', null,
                  now(), ${fundo.provider}, ${fundo.model}, ${fundo.prompt}, 0, ${fundo.fonte}, now(), ${fundo.simbolo},
                  ${fundo.simbolo ? p.chave : null}, ${fundo.simbolo ? p.bytes : null})
          on conflict do nothing
          returning id`);
        if (inserida.rows.length) {
          saida.push({ id: p.id, repetido: false });
          continue;
        }
        const ja = (
          await tx.execute<{ id: string }>(sql`
            select id from liame.brand_photo
             where brand_id = ${s.brandId} and tenant_id = ${s.alvo.tenantId} and sha256 = ${p.sha256} and removed_at is null
               and status = 'pronta' and ai_created_at is not null and kind = 'foto_produto'`)
        ).rows[0];
        if (!ja) throw new Error('cartao_repetido_fora_do_uso');
        saida.push({ id: ja.id, repetido: true });
      }
      return saida;
    }).catch(desfazer);
    const sobrando = prontos.filter((_, i) => ids[i]!.repetido).flatMap((p) => [p.chave, chaveDaMiniatura(p.chave)]);
    if (sobrando.length) await armazem.apagar(sobrando).catch((err: unknown) => this.logger.warn(`os cartões repetidos não saíram do armazenamento (${err instanceof Error ? err.message : String(err)})`));
    return ids.map((x) => x.id);
  }

  /**
   * A peça do Story (A6, Z13; PC19 — §19.8 e D-PC-95): no Story de foto, a pergunta ou a chamada curta escrita na imagem,
   * com as cores da marca, pela Social media (`social_story`) ou, se a pessoa escreveu na edição, o texto dela; conferido
   * (`conferirTextoDoStory`) antes de ir ao post. Qualquer falha (a IA fora, sem rota — a 0206 —, a resposta que não passa)
   * não segura a peça: o Story sai só com a foto, como antes, com a nota `story_sem_texto`. O Story de vídeo, sem texto.
   */
  private async pecaDoStory(s: SemanaLida, itemId: string, lida: Extract<PecaLida, { story: true }>, agora: Date): Promise<VezDaPeca> {
    const sair = (naImagem: TextoNoStory | null, notas: string[], usageId: string | null) =>
      this.gravar(s, itemId, { formato: 'story', midia: lida.midia, publicarEm: lida.publicarEm, textos: null, notas: [...lida.notas, ...notas], usageId, versao: lida.versao, textoNoStory: naImagem }, agora);
    const t = lida.texto;
    if (!t) return sair(null, [], null);
    if (t.daPessoa !== null) {
      const daPessoa = conferirTextoDoStory(t.daPessoa, t.base);
      return daPessoa.ok ? sair({ texto: daPessoa.texto, cores: t.cores }, ['texto_da_pessoa'], null) : sair(null, ['story_sem_texto'], null);
    }
    let r: Awaited<ReturnType<AiGateway['structured']>>;
    try {
      r = await this.gateway.structured({
        tenantId: s.alvo.tenantId,
        brandId: s.brandId,
        // Rotina do sistema, como o texto do post: fora do limite por pessoa, o custo vai ao plano.
        userId: null,
        workflow: WORKFLOW_DO_SOCIAL_STORY,
        task: TAREFA_SOCIAL_STORY,
        promptVersion: `${PROMPT_SOCIAL_STORY.key}@${PROMPT_SOCIAL_STORY.version}`,
        instructions: PROMPT_SOCIAL_STORY.content,
        context: contextoDoStory(t.pedido),
        messages: [{ role: 'user', content: mensagemDoStory(t.pedido) }],
        schema: RespostaDoStory,
      });
    } catch (err) {
      if (!(err instanceof AiError)) throw err;
      this.logger.log(`peça ${itemId}: o Story sai só com a foto (${err.code})`);
      return sair(null, ['story_sem_texto'], null);
    }
    await this.somarCusto(s, r.costUsdMicros);
    const resposta = RespostaDoStory.safeParse(r.object);
    const conferido = resposta.success ? conferirTextoDoStory(resposta.data.texto, t.base) : null;
    if (conferido?.ok) return sair({ texto: conferido.texto, cores: t.cores }, [], r.usageId);
    // O texto que não passou conta em Sua equipe, sem o texto (como o do post); o Story sai só com a foto.
    const motivo = conferido && !conferido.ok ? conferido.motivo : 'formato';
    const doCompliance = motivo === 'compliance' || motivo === 'dado_pessoal';
    // As regras que barraram (os tipos dos achados; o dado pessoal sem achado conta como ele mesmo), nunca o trecho.
    const regras = conferido && !conferido.ok ? (conferido.achados.length ? [...new Set(conferido.achados.map((a) => a.tipo))] : [conferido.motivo]) : [];
    await registrarRecusa(this.banco(), {
      tenantId: s.alvo.tenantId,
      brandId: s.brandId,
      userId: null,
      usageId: r.usageId,
      member: SOCIAL.key,
      workflow: WORKFLOW_DO_SOCIAL_STORY,
      kind: doCompliance ? 'compliance' : motivo,
      rules: doCompliance ? regras : [],
      rulesVersion: doCompliance ? REGRAS_DE_TEXTO_VERSAO : null,
    });
    return sair(null, ['story_sem_texto'], r.usageId);
  }

  /**
   * A peça com o texto da pessoa (PC14): o mesmo texto em cada canal do post, conferido como o do Social media
   * (`conferirTextoDoPost`, com a mesma base); barrou, a peça fica barrada como a dele. A mídia é a primeira da lista (a do
   * item, quando ela serve). Nenhuma chamada de IA para o texto; no carrossel criado (PC20, parte 3), os cartões são da
   * Social media, como sem o texto da pessoa (ela escreveu a legenda, não os cartões).
   */
  private async comOTextoDaPessoa(s: SemanaLida, itemId: string, lida: Extract<PecaLida, { story: false }>, texto: string, agora: Date): Promise<VezDaPeca> {
    const textos = s.canais.map((canal) => ({ canal, texto, conferencia: conferirTextoDoPost(texto, canal, lida.base) }));
    const situacao = textos.some((t) => t.conferencia.situacao === 'barrou') ? 'barrou' : textos.some((t) => t.conferencia.situacao === 'aviso') ? 'aviso' : 'passou';
    const primeira = lida.pedido.fotos[0];
    const midia = primeira ? lida.fotoDa.get(primeira.ref) : undefined;
    if (!primeira || !midia) return this.naItem(s, (tx) => this.pecaFora(tx, s, itemId, semMidiaQueSirva(lida.formato), agora));
    const post: PostConferido = { foto: primeira.ref, textos, situacao };
    if (situacao === 'barrou') return this.naItem(s, (tx) => this.pecaBarrada(tx, s, itemId, post, agora));
    const cartoes = await this.cartoesDaPeca(s, itemId, lida, midia);
    return this.gravar(
      s,
      itemId,
      {
        formato: lida.formato,
        versao: lida.versao,
        midia,
        publicarEm: lida.publicarEm,
        textos,
        notas: [...(lida.substituta ? ['outra_foto'] : []), ...(lida.montada ? ['video_montado'] : []), ...(lida.trechos ? ['video_trechos'] : []), 'texto_da_pessoa', ...cartoes.notas],
        usageId: null,
        capa: lida.capa,
        cartoes: cartoes.feitos,
      },
      agora,
    );
  }

  /** O primeiro tempo da peça. Devolve o que a vez já decidiu (e gravou), a peça do Story ou o pedido ao Social media. */
  private async lerPeca(s: SemanaLida, itemId: string, agora: Date): Promise<PecaLida> {
    const tx = currentTx();
    const item = (
      await tx.execute<ItemLido>(sql`
        select id, to_char(day, 'YYYY-MM-DD') as day, to_char(time_local, 'HH24:MI') as time, format, pillar, idea, cta, product_code, date_ref,
               status, piece_status, photo_id, produced_photo_id, updated_at::text as versao, person_text, cover_photo_id, cover_offset_ms,
               change_request, change_to, change_previous_text
          from liame.content_plan_item
         where id = ${itemId} and tenant_id = ${s.alvo.tenantId} and plan_id = ${s.planId}
         for update`)
    ).rows[0];
    const noCalendario = (ITENS_NO_CALENDARIO as readonly string[]).includes(item?.status ?? '');
    if (!item || !noCalendario || (item.piece_status !== 'esperando' && item.piece_status !== 'esperando_foto')) return { fim: { status: 'ocupada' } };
    const publicarEm = instanteLocal(item.day, item.time, s.fuso);
    if (publicarEm.getTime() <= agora.getTime()) return { fim: await this.pecaFora(tx, s, itemId, 'hora_passou', agora) };
    if (item.format === 'story' && !s.ligadas.stories) return { fim: await this.pecaFora(tx, s, itemId, 'stories_desligados', agora) };
    if (item.format === 'reels' && !s.ligadas.videos) return { fim: await this.pecaFora(tx, s, itemId, 'videos_desligados', agora) };

    // A mídia do item (a de Fotos escolhida no calendário) ou, sem ela, a foto que chegou para a "Foto a produzir".
    const ids = [item.photo_id, item.produced_photo_id].filter((x): x is string => x !== null);
    const lidas = ids.length
      ? (
          await tx.execute<MidiaLida>(sql`
            select id, kind, product, description from liame.brand_photo
             where id in ${ids} and tenant_id = ${s.alvo.tenantId} and brand_id = ${s.brandId} and status = 'pronta' and removed_at is null`)
        ).rows
      : [];
    // A R8: com o vídeo montado ligado, a foto serve ao Reels (a peça monta o vídeo com ela e as do mesmo produto).
    const serve = (m: MidiaLida | undefined): m is MidiaLida => !!m && midiaServe(item.format, m.kind, s.ligadas.montagem) && !(m.kind === 'video' && !s.ligadas.videos);
    let propria = [item.photo_id, item.produced_photo_id].map((id) => lidas.find((m) => m.id === id)).find(serve) ?? null;
    const produto = item.product_code ? await this.nomeDoProduto(tx, s.brandId, item.product_code, agora) : null;
    let candidatas: MidiaLida[] = [];
    let montada = false;
    let trechos = false;
    let substituta = false;
    let semVideoMontado = false;
    let montagemTentada = false;
    /**
     * O vídeo montado pronto, ou nulo: a montagem não deu (o caminho do "sem vídeo que sirva", sem esperar o prazo: ninguém
     * foi pedido a produzir) ou não foi pedida (sem trechos nem fotos que bastem, ou sem texto que passe: o item segue como
     * hoje, e o Reels espera o vídeo até o prazo). A mesma leitura nos três pontos da ordem.
     */
    const daMontagem = (m: Exclude<Montagem, { fim: VezDaPeca }>): MidiaLida | null => {
      montagemTentada = true;
      if ('video' in m) {
        montada = true;
        trechos = m.trechos;
        return m.video;
      }
      if ('naoDeu' in m) semVideoMontado = true;
      else this.logger.log(`peça ${itemId}: o vídeo montado não foi pedido (${m.semMontagem})`);
      return null;
    };
    // A ordem do Reels sem vídeo do item (PC12, parte 2; §18.3): (1) o vídeo de Fotos que serve, como hoje (o do item, o que
    // chegou para "A produzir" e, passado o prazo, os livres que o Social media escolhe); (2) os trechos dos vídeos do mesmo
    // produto, com `video_momentos`; (3) as fotos do produto montadas (a parte 1); (4) o "sem vídeo que sirva".
    if (propria && item.format === 'reels' && propria.kind === 'foto_produto') {
      // O Reels com foto (a R8): os trechos ou o vídeo com 3 a 8 fotos, pedido à fila do vídeo e esperado sem gastar tentativa.
      const m = await this.montagem(tx, s, item, propria, produto, agora);
      if ('fim' in m) return m;
      propria = daMontagem(m);
    }
    if (!propria) {
      // A "Foto a produzir" (ou o Reels sem vídeo): espera até o prazo (D-PC-24).
      const prazo = prazoDaFotoDaPeca(item.day, s.semana, s.primeira, s.fuso);
      if (!semVideoMontado && agora.getTime() < prazo.getTime()) {
        return { fim: await this.pecaEsperandoFoto(tx, s, itemId, item.format === 'reels' ? 'video_a_produzir' : 'foto_a_produzir', prazo, agora) };
      }
      substituta = true;
      // O Reels de "A produzir" cujo prazo passou e que já pediu o vídeo montado: o pedido manda (espera, pronto ou não deu).
      const doItem = item.format === 'reels' && !montagemTentada && s.ligadas.montagem ? await this.pedidoDoItem(tx, s, item, null, agora) : null;
      if (doItem) {
        if ('fim' in doItem) return doItem;
        propria = daMontagem(doItem);
      }
    }
    if (!propria) {
      // O prazo passou: outra mídia de Fotos que sirva e esteja livre pela R4.
      candidatas = await this.livres(tx, s, item, tipoQueOFormatoPede(item.format), [], FOTOS_NO_PEDIDO);
      if (!candidatas.length && item.format === 'reels' && !montagemTentada && s.ligadas.montagem) {
        // Nenhum vídeo livre: antes de o item sair, os trechos (2) e as fotos do produto do item (3), pela mesma montagem.
        const m = await this.montagem(tx, s, item, null, produto, agora);
        if ('fim' in m) return m;
        propria = daMontagem(m);
      }
      // Sem nenhuma, o item sai.
      if (!propria && !candidatas.length) return { fim: await this.pecaFora(tx, s, itemId, semVideoMontado ? 'montagem_nao_deu' : semMidiaQueSirva(item.format), agora) };
    }

    if (item.format === 'story') {
      // O Story, sem legenda: a mídia do item ou, trocada, a primeira livre com o produto do item (sem produto, não há como saber).
      const midia = propria ?? candidatas.find((c) => produtoCombina(produto, c.product));
      if (!midia) return { fim: await this.pecaFora(tx, s, itemId, 'sem_foto_que_sirva', agora) };
      // O texto na imagem (PC19): só no Story de foto; as cores da marca (as do vídeo montado, com a tinta legível, ou as
      // do Liame) e a base da conferência, lidas aqui, na transação da empresa.
      let texto: Extract<PecaLida, { story: true }>['texto'] = null;
      if (midia.kind !== 'video') {
        const paleta = videoPalette(await coresDoVideoDaMarca(this.flags, { tenantId: s.alvo.tenantId, brandId: s.brandId, userId: null }));
        const pedido: PedidoDoStory = {
          marca: s.marca.nome,
          dossie: s.marca.dossie,
          dia: diaParaOModelo(item.day),
          item: itemParaOSocial({ ideia: item.idea, chamada: item.cta, pilar: item.pillar, produto, data: nomeDaData(item.date_ref) }),
          foto: { produto: midia.product, descricao: midia.description.trim() || null },
        };
        texto = {
          pedido,
          base: { item: pedido.item, dia: pedido.dia, foto: pedido.foto, fatos: s.marca.fatos, proibidas: s.marca.proibidas, concorrentes: s.marca.concorrentes },
          cores: { fundo: paleta.fundo, faixa: paleta.faixa, faixaTinta: paleta.faixaTinta },
          daPessoa: item.person_text,
        };
      }
      return { story: true, midia, publicarEm: publicarEm.toISOString(), notas: propria ? [] : ['outra_foto'], versao: item.versao, texto };
    }
    // A lista vai ao Social media com as do mesmo produto primeiro (ele escolhe pelo produto e pela descrição).
    const fotos = propria ? [propria] : [...candidatas.filter((c) => produtoCombina(produto, c.product)), ...candidatas.filter((c) => !produtoCombina(produto, c.product))];
    const fotoDa = new Map<string, MidiaLida>();
    const pedido: PedidoDePostDoSocial = {
      marca: s.marca.nome,
      dossie: s.marca.dossie,
      dia: diaParaOModelo(item.day),
      item: itemParaOSocial({ ideia: item.idea, chamada: item.cta, pilar: item.pillar, produto, data: nomeDaData(item.date_ref) }),
      canais: s.canais,
      link: s.link,
      fotos: fotos.slice(0, FOTOS_NO_PEDIDO).map((f, i) => {
        fotoDa.set(refDaFoto(i), f);
        return { ref: refDaFoto(i), produto: f.product, descricao: f.description.trim() || null };
      }),
      // O "Pedir alteração" ao Social media (PC21): o texto de antes e o pedido vão na mensagem, como dado.
      alteracao:
        item.change_to === 'social' && item.change_request && item.change_previous_text ? { pedido: item.change_request, textoAnterior: item.change_previous_text } : null,
    };
    // A capa do Reels escolhida na edição (PC14): a foto de Fotos vale para qualquer vídeo; o quadro, só para o vídeo do item.
    const capa: CapaDaPeca | null =
      item.format !== 'reels' ? null : item.cover_photo_id ? { foto: item.cover_photo_id } : item.cover_offset_ms !== null && item.photo_id ? { quadroMs: Number(item.cover_offset_ms), video: item.photo_id } : null;
    return {
      story: false,
      formato: item.format,
      publicarEm: publicarEm.toISOString(),
      versao: item.versao,
      pedido,
      base: baseDoPedidoDePost(pedido, s.marca),
      fotoDa,
      substituta,
      montada,
      trechos,
      textoDaPessoa: item.person_text,
      capa,
      cartoes: item.format === 'carrossel' && propria ? await this.pedidoDosCartoes(tx, s, propria, pedido) : null,
    };
  }

  /**
   * O carrossel criado (PC20, parte 3; §19.3 e D-PC-87): a mídia do item é uma imagem criada pela IA, pronta (o fundo; sem
   * produto, não há outra foto do mesmo produto para juntar). Com o armazém, o pedido dos cartões à Social media, com o item
   * e o dia do pedido do post, a cena pedida à criação e as cores da marca (as do vídeo montado, como no Story). Nulo na
   * foto real, sem o armazém ou com o fundo que não está mais pronto.
   */
  private async pedidoDosCartoes(tx: Tx, s: SemanaLida, midia: MidiaLida, pedido: PedidoDePostDoSocial): Promise<Extract<PecaLida, { story: false }>['cartoes']> {
    if (midia.kind !== 'foto_produto' || !this.armazem?.disponivel) return null;
    const f = (
      await tx.execute<{ object_key: string; ai_created_provider: string; ai_created_model: string; ai_created_prompt: string; ai_created_source: string; simbolo: boolean }>(sql`
        select object_key, ai_created_provider, ai_created_model, ai_created_prompt, ai_created_source, coalesce(ai_mark and ai_mark_key is not null, false) as simbolo
          from liame.brand_photo
         where id = ${midia.id} and tenant_id = ${s.alvo.tenantId} and brand_id = ${s.brandId} and ai_created_at is not null
           and status = 'pronta' and removed_at is null`)
    ).rows[0];
    if (!f) return null;
    const paleta = videoPalette(await coresDoVideoDaMarca(this.flags, { tenantId: s.alvo.tenantId, brandId: s.brandId, userId: null }));
    // O "Pedir alteração" ao Social media (PC21) também vale para os cartões: o pedido da pessoa vai junto, como dado.
    const pedidoDosCartoes: PedidoDosCartoes = {
      marca: s.marca.nome,
      dossie: s.marca.dossie,
      dia: pedido.dia,
      item: pedido.item,
      fundo: f.ai_created_prompt,
      pedidoDaPessoa: pedido.alteracao?.pedido ?? null,
    };
    return {
      pedido: pedidoDosCartoes,
      base: { item: pedido.item, dia: pedido.dia, fatos: s.marca.fatos, proibidas: s.marca.proibidas, concorrentes: s.marca.concorrentes },
      cores: { fundo: paleta.fundo, faixa: paleta.faixa, faixaTinta: paleta.faixaTinta },
      fundo: { id: midia.id, chave: f.object_key, provider: f.ai_created_provider, model: f.ai_created_model, prompt: f.ai_created_prompt, fonte: f.ai_created_source, simbolo: f.simbolo },
    };
  }

  /** As mídias livres para a peça (`fotosLivresDaPeca`), com o plano e a marca da semana. */
  private livres(tx: Tx, s: SemanaLida, item: Pick<ItemLido, 'id' | 'day'>, tipo: TipoDaMidia, fora: readonly string[], limite: number): Promise<Array<MidiaLida & { grupo: string | null }>> {
    return fotosLivresDaPeca(tx, { tenantId: s.alvo.tenantId, brandId: s.brandId, planId: s.planId, fuso: s.fuso }, item, tipo, fora, limite);
  }

  /**
   * As fotos do mesmo produto para juntar à foto do item (o carrossel e o vídeo montado do Reels): a do item primeiro e as de
   * Fotos com o mesmo produto escrito, livres pela R4 no dia do item, sem as que o plano deixa de lado, uma de cada grupo de
   * quase iguais (nenhuma do grupo da do item; D-PC-37), até `max`. `semEditadas`: sem a foto editada pelo DMS Graph (o
   * vídeo montado não a aceita, como a rota da montagem).
   */
  private async fotosDoMesmoProduto(tx: Tx, s: SemanaLida, item: Pick<ItemLido, 'id' | 'day'>, midia: MidiaLida, max: number, semEditadas = false): Promise<MidiaLida[]> {
    const grupo = (await tx.execute<{ grupo: string | null }>(sql`select ${grupoDaFoto(sql`${midia.id}::uuid`)} as grupo`)).rows[0]?.grupo ?? null;
    let livres = (await this.livres(tx, s, item, 'foto_produto', [midia.id], 100)).filter((f) => mesmoProduto(midia.product, f.product));
    if (semEditadas && livres.length) {
      const editadas = new Set(
        (await tx.execute<{ id: string }>(sql`select id from liame.brand_photo where id in ${livres.map((f) => f.id)} and edited_at is not null`)).rows.map((l) => l.id),
      );
      livres = livres.filter((f) => !editadas.has(f.id));
    }
    return [midia, ...umaPorGrupo(livres, grupo ? [grupo] : []).slice(0, Math.max(0, max - 1))];
  }

  /**
   * O Reels sem vídeo do item (a R8; PC12, partes 1 e 2; `plano-conteudo.md` §18.3): o vídeo montado pela fila do vídeo
   * montado, na transação da peça (o item travado). `foto` é a foto do item (o Reels com foto); nula no "A produzir" cujo
   * prazo passou sem nenhum vídeo livre (a foto sai do produto do item). Um pedido por item (o índice
   * `video_montage_do_item`, 0190), pelo que ele já tem (`pedidoDoItem`) ou, sem pedido, na ordem:
   *   - (2) com `video_momentos`, os melhores trechos dos vídeos do mesmo produto (`trechosDoProduto`), no modelo "Os melhores
   *     momentos" em pé, 15 s, sem som, com as legendas por código conferidas pela régua dos cortes;
   *   - (3) de 3 a 8 fotos (a do item primeiro e as do mesmo produto, livres pela R4, uma por grupo de quase iguais, sem a
   *     editada), o modelo "Combo" do Liame em pé, 15 s, com as cores da marca (lidas na hora de montar), o título e a
   *     chamada por código (o primeiro par que passa pelo Compliance);
   *   - o pedido em nome de quem aprovou o calendário, no limite do dia da marca (cheio, espera a virada do dia, sem gastar
   *     tentativa). Sem trechos nem fotos que bastem, não pede.
   */
  private async montagem(tx: Tx, s: SemanaLida, item: ItemLido, foto: MidiaLida | null, produto: string | null, agora: Date): Promise<Montagem> {
    const doItem = await this.pedidoDoItem(tx, s, item, foto, agora);
    if (doItem) return doItem;
    const pedir = await this.oQueMontar(tx, s, item, foto, produto);
    if ('semMontagem' in pedir) return pedir;
    // O limite do dia da marca (o que não deu não conta): cheio, a peça espera a virada do dia, sem gastar tentativa.
    const hoje = await videosMontadosHoje(tx, s.alvo.tenantId, s.brandId, agora);
    if (hoje.used >= VIDEO_MONTAGE_LIMITS.perDay) return { fim: await this.pecaEsperando(tx, s, item.id, 'limite_de_videos', new Date(hoje.resets_at), agora) };
    const id = uuidv7();
    const r = await tx.execute<{ id: string }>(sql`
      insert into liame.video_montage (id, tenant_id, brand_id, template, format, duration_s, media_ids, title, price_line, cta, cuts, with_logo, sound, requested_by,
                                       plan_item_id, created_at, updated_at)
      values (${id}, ${s.alvo.tenantId}, ${s.brandId}, ${pedir.template}, ${pedir.formato}, ${pedir.duracaoS},
              ${`{${pedir.midias.join(',')}}`}::uuid[], ${pedir.titulo}, null, ${pedir.chamada}, ${pedir.cortes ? JSON.stringify(pedir.cortes) : null}::jsonb,
              false, 'sem', ${s.emNomeDe}, ${item.id}, ${agora.toISOString()}::timestamptz, ${agora.toISOString()}::timestamptz)
      on conflict (plan_item_id) where plan_item_id is not null do nothing
      returning id`);
    // Só números e códigos: os textos e as legendas ficam no pedido do vídeo.
    if (r.rows.length) await this.auditar(tx, s, item.id, 'plano_conteudo.video_montado_pedido', { montage_id: id, ...pedir.auditoria, template: pedir.template });
    return { fim: await this.pecaEsperando(tx, s, item.id, 'video_montando', new Date(agora.getTime() + MINUTOS_DE_ESPERA_DA_MONTAGEM * MINUTO_MS), agora) };
  }

  /**
   * O pedido do vídeo montado que o item já tem, ou nulo sem pedido: na fila ou montando, a peça espera, sem gastar
   * tentativa; pronto, com o vídeo em Fotos, o vídeo é a mídia do Reels; não deu (ou o vídeo saiu de Fotos), o caminho do
   * "sem vídeo que sirva". O vídeo vai ao Social media com o produto e a descrição da primeira mídia do pedido (a foto do
   * item, ou o primeiro vídeo dos trechos; o vídeo montado não tem os dele), ou com os da foto do item, se ela saiu de Fotos.
   */
  private async pedidoDoItem(tx: Tx, s: SemanaLida, item: Pick<ItemLido, 'id'>, foto: MidiaLida | null, agora: Date): Promise<Montagem | null> {
    const pedido = (
      await tx.execute<{ status: string; template: string; photo_id: string | null; video_em_fotos: boolean; product: string | null; description: string | null }>(sql`
        select vm.status, vm.template, vm.photo_id,
               exists (select 1 from liame.brand_photo f where f.id = vm.photo_id and f.kind = 'video' and f.status = 'pronta' and f.removed_at is null) as video_em_fotos,
               m.product, m.description
          from liame.video_montage vm
          left join liame.brand_photo m on m.id = vm.media_ids[1] and m.status = 'pronta' and m.removed_at is null
         where vm.plan_item_id = ${item.id} and vm.tenant_id = ${s.alvo.tenantId}`)
    ).rows[0];
    if (!pedido) return null;
    if (pedido.status === 'na_fila' || pedido.status === 'montando') {
      return { fim: await this.pecaEsperando(tx, s, item.id, 'video_montando', new Date(agora.getTime() + MINUTOS_DE_ESPERA_DA_MONTAGEM * MINUTO_MS), agora) };
    }
    if (pedido.status === 'pronto' && pedido.photo_id && pedido.video_em_fotos) {
      const daMidia = pedido.description !== null;
      return {
        video: { id: pedido.photo_id, kind: 'video', product: daMidia ? pedido.product : (foto?.product ?? null), description: daMidia ? (pedido.description ?? '') : (foto?.description ?? '') },
        trechos: pedido.template === PEDIDO_DOS_TRECHOS.template,
      };
    }
    return { naoDeu: true };
  }

  /**
   * O que pedir à fila, sem pedido no item: (2) os trechos (com `video_momentos`) ou (3) as fotos; nada, com o motivo. O
   * motivo dos trechos que não deram fica no log (só o código), e o item segue para as fotos.
   */
  private async oQueMontar(tx: Tx, s: SemanaLida, item: ItemLido, foto: MidiaLida | null, produto: string | null): Promise<PedidoDaMontagem | { semMontagem: string }> {
    const nomeDoProduto = produto ?? foto?.product ?? null;
    if (s.ligadas.momentos) {
      const videos = await this.trechosDoProduto(tx, s, item, foto, produto);
      if (videos.length) {
        const t = cortesDosTrechos(videos, { produto: nomeDoProduto, marca: s.marca.nome, chamada: item.cta }, s.marca.ofertas, s.marca);
        if (t.ok) {
          return {
            template: PEDIDO_DOS_TRECHOS.template,
            formato: PEDIDO_DOS_TRECHOS.format,
            duracaoS: PEDIDO_DOS_TRECHOS.duration_s,
            midias: t.mediaIds,
            titulo: TITULO_DOS_TRECHOS,
            chamada: '',
            cortes: t.cortes,
            auditoria: { videos: t.mediaIds.length, cortes: t.cortes.length },
          };
        }
        this.logger.log(`peça ${item.id}: os trechos não deram (${t.motivo}${t.recusa ? `: ${t.recusa}` : ''})`);
      }
    }
    const base = foto ?? (await this.fotoDoProduto(tx, s, item, produto));
    if (!base) return { semMontagem: 'sem_foto_do_produto' };
    if (foto) {
      const editada = (await tx.execute<{ editada: boolean }>(sql`select edited_at is not null as editada from liame.brand_photo where id = ${foto.id}`)).rows[0]?.editada ?? true;
      if (editada) return { semMontagem: 'foto_editada' };
    }
    const fotos = await this.fotosDoMesmoProduto(tx, s, item, base, FOTOS_NA_MONTAGEM.max, true);
    if (fotos.length < FOTOS_NA_MONTAGEM.min) return { semMontagem: 'poucas_fotos' };
    // Os textos do vídeo pelo Compliance, como os do vídeo da pessoa: o preço só o de uma oferta em vigor, as regras do
    // Liame e o que a marca não diz. Os números não são conferidos aqui: o título é o nome do produto (um dado) e a chamada
    // é a do item, que o calendário já conferiu contra o contexto do Estrategista.
    const conferencia = baseDoPedido({ oferta: s.marca.ofertas.join('; '), instrucao: null }, s.marca);
    const textos = textosDaMontagem({ produto: produto ?? base.product, marca: s.marca.nome, chamada: item.cta }).find((t) =>
      conferirPeca(textoParaConferir(t), conferencia, 'pessoa').itens.every((i) => i.item === 'tamanho' || i.situacao !== 'barrou'),
    );
    if (!textos) return { semMontagem: 'texto_barrado' };
    return {
      template: PEDIDO_DA_MONTAGEM.template,
      formato: PEDIDO_DA_MONTAGEM.format,
      duracaoS: PEDIDO_DA_MONTAGEM.duration_s,
      midias: fotos.map((f) => f.id),
      titulo: textos.title,
      chamada: textos.cta,
      cortes: null,
      auditoria: { fotos: fotos.length },
    };
  }

  /**
   * Os vídeos do mesmo produto com os trechos lidos, para o Reels com os trechos (Z16 por código): livres pela R4 no dia do
   * item (a mesma `fotosLivresDaPeca`: o vídeo de onde sai o trecho descansa como o vídeo inteiro, e o que a montagem de
   * outro item pediu fica preso), sem os que o plano deixa de lado, com o produto da foto do item (o mesmo escrito, como as
   * fotos da montagem) ou, sem a foto, o do item; prontos para a montagem como a rota confere (não montados pelo Liame, sem
   * edição, com 3 s ou mais) e com os trechos lidos (`videosComTrechos`, a mesma régua da conferência do material). Os
   * mais novos primeiro, até 4, com os trechos de cada um.
   */
  private async trechosDoProduto(tx: Tx, s: SemanaLida, item: Pick<ItemLido, 'id' | 'day'>, foto: MidiaLida | null, produto: string | null): Promise<VideoComTrechos[]> {
    const doProduto = (await this.livres(tx, s, item, 'video', [], 100)).filter((v) => (foto ? mesmoProduto(foto.product, v.product) : produtoCombina(produto, v.product)));
    return videosComTrechos(
      tx,
      s.alvo.tenantId,
      doProduto.map((v) => v.id),
      VIDEOS_NOS_TRECHOS,
    );
  }

  /**
   * A foto que abre a montagem do "A produzir" sem foto (3): a primeira livre pela R4, sem edição, com o produto do item
   * (sem o produto, não há como saber qual), na ordem de `fotosLivresDaPeca`.
   */
  private async fotoDoProduto(tx: Tx, s: SemanaLida, item: Pick<ItemLido, 'id' | 'day'>, produto: string | null): Promise<MidiaLida | null> {
    if (!produto) return null;
    const doProduto = (await this.livres(tx, s, item, 'foto_produto', [], 100)).filter((f) => produtoCombina(produto, f.product));
    if (!doProduto.length) return null;
    const editadas = new Set(
      (await tx.execute<{ id: string }>(sql`select id from liame.brand_photo where id in ${doProduto.map((f) => f.id)} and edited_at is not null`)).rows.map((l) => l.id),
    );
    const base = doProduto.find((f) => !editadas.has(f.id));
    return base ? { id: base.id, kind: base.kind, product: base.product, description: base.description } : null;
  }

  /** O nome do produto pelo código do Regem (o mais recente nos pedidos da marca), para o Social media; nulo sem venda recente. */
  private nomeDoProduto(tx: Tx, brandId: string, codigo: string, agora: Date): Promise<string | null> {
    return nomeDoProdutoNoBanco(tx, brandId, codigo, agora);
  }

  /**
   * O terceiro tempo: o post na Agenda e o pedido em Aprovações, pelo mesmo caminho do "Novo post", com o pedido feito
   * pelo funcionário em nome de quem aprovou o calendário, e o item ligado ao post, juntos (se um falhar, nenhum fica). O
   * carrossel leva a foto do item e as de Fotos do mesmo produto (de 2 a 5, livres pela R4); com menos de 2, sai como foto.
   * O carrossel criado leva os cartões (PC20, parte 3), e o item guarda os textos deles (`piece_cards`), para a gaveta.
   */
  private async gravar(
    s: SemanaLida,
    itemId: string,
    g: {
      formato: FormatoDaPeca;
      midia: MidiaLida;
      publicarEm: string;
      textos: PostConferido['textos'] | null;
      notas: string[];
      usageId: string | null;
      versao: string;
      capa?: CapaDaPeca | null;
      /** O texto na imagem do Story de foto (PC19), já conferido; nulo sem ele. */
      textoNoStory?: TextoNoStory | null;
      /** Os cartões do carrossel criado (PC20, parte 3), já guardados; nulo sem eles. */
      cartoes?: CartoesDoCarrossel | null;
    },
    agora: Date,
  ): Promise<VezDaPeca> {
    const funcionario = { tenantId: s.alvo.tenantId, agentKey: SOCIAL.key, agentLabel: SOCIAL.name, emNomeDe: s.emNomeDe };
    try {
      return await naTransacaoDaEmpresa<VezDaPeca>(this.banco(), { tenantId: s.alvo.tenantId, userId: null }, async () => {
        const tx = currentTx();
        const item = (
          await tx.execute<{ id: string; day: string; piece_status: string | null; mudou: boolean }>(sql`
            select id, to_char(day, 'YYYY-MM-DD') as day, piece_status, updated_at is distinct from ${g.versao}::timestamptz as mudou from liame.content_plan_item
             where id = ${itemId} and tenant_id = ${s.alvo.tenantId} and ${NO_CALENDARIO(sql`content_plan_item`)} for update`)
        ).rows[0];
        if (!item || (item.piece_status !== 'esperando' && item.piece_status !== 'esperando_foto')) return { status: 'ocupada' };
        // Com a função `criacao_ia` (PC13), o item pode mudar enquanto o modelo escreve (trocado, voltado, mudado pelo ajuste:
        // `refazerPecaDoItem` põe a peça de novo em `esperando`): a peça do conteúdo de antes não fica; a próxima volta a faz
        // com o de agora. Sem a função, como hoje.
        if (s.criacao && item.mudou) return { status: 'ocupada' };
        const notas = [...g.notas];
        const canais = g.textos ? g.textos.map((t) => ({ channel: t.canal, text: t.texto })) : s.canais.map((c) => ({ channel: c }));
        let body: CreatePostRequest;
        if (g.formato === 'story') body = { brand_id: s.brandId, format: 'story', photo_id: g.midia.id, publish_at: g.publicarEm, channels: canais };
        else if (g.formato === 'reels') {
          // A capa escolhida na edição (PC14), como o "Novo post" aceita (ele confere a foto, o tamanho e o quadro dentro do
          // vídeo); o quadro só vale para o vídeo do item (o vídeo montado é outro).
          const capa = g.capa && g.midia.kind === 'video' ? ('foto' in g.capa ? { cover_photo_id: g.capa.foto } : g.capa.video === g.midia.id ? { cover_offset_ms: g.capa.quadroMs } : {}) : {};
          body = { brand_id: s.brandId, photo_id: g.midia.id, publish_at: g.publicarEm, channels: canais, ...capa };
        }
        else if (g.formato === 'carrossel' && g.cartoes) {
          // O carrossel criado (PC20, parte 3): os cartões desenhados sobre o fundo, na ordem.
          body = { brand_id: s.brandId, items: g.cartoes.fotos.map((id) => ({ photo_id: id })), publish_at: g.publicarEm, channels: canais };
        } else {
          // O carrossel não leva duas quase iguais (PC3, parte 1; D-PC-37): nenhuma do grupo da foto do item, uma de cada grupo.
          const fotos = g.formato === 'carrossel' ? await this.fotosDoMesmoProduto(tx, s, item, g.midia, FOTOS_NO_CARROSSEL_DA_PECA.max) : [g.midia];
          if (g.formato === 'carrossel' && fotos.length >= FOTOS_NO_CARROSSEL_DA_PECA.min) {
            body = { brand_id: s.brandId, items: fotos.map((f) => ({ photo_id: f.id })), publish_at: g.publicarEm, channels: canais };
          } else {
            // O carrossel sem outra foto do mesmo produto vira foto, com o motivo anotado.
            if (g.formato === 'carrossel') notas.push('virou_foto');
            body = { brand_id: s.brandId, photo_id: g.midia.id, publish_at: g.publicarEm, crop_pos: RECORTE_DA_PECA, channels: canais };
          }
        }
        const feito = await this.posts.criarPeloFuncionario(funcionario, body, agora, g.textoNoStory ?? undefined);
        const quando = agora.toISOString();
        // Com a função `criacao_ia` (PC13): a peça guarda a versão das regras de texto com que foi conferida (o Story sem
        // texto na imagem não tem), para a aprovação única e a conferência antes de publicar saberem se as regras mudaram.
        const versaoDasRegras = s.criacao && (g.textos || g.textoNoStory) ? REGRAS_DE_TEXTO_VERSAO : null;
        const r = await tx.execute(sql`
          update liame.content_plan_item
             set piece_status = 'pronta', piece_reason = null, piece_notes = ${notas.length ? `{${notas.join(',')}}` : null}::text[], post_id = ${feito.post},
                 piece_next_at = null, piece_done_at = ${quando}::timestamptz, piece_rules_version = ${versaoDasRegras}, updated_at = ${quando}::timestamptz,
                 piece_cards = ${g.cartoes ? JSON.stringify(g.cartoes.textos) : null}::jsonb
           where id = ${itemId} and tenant_id = ${s.alvo.tenantId} and piece_status in ('esperando', 'esperando_foto')
          returning id`);
        if (!r.rows.length) throw new ForaDaFila();
        // Com a função, o pedido da peça espera a aprovação até a hora do item, e não só as 72 horas de todo pedido: as
        // peças do calendário inteiro nascem com ele, e a aprovação única vem depois (D-PC-76). Nunca encurta o prazo.
        if (s.criacao) {
          await tx.execute(sql`
            update liame.action_request set expires_at = greatest(expires_at, ${g.publicarEm}::timestamptz), updated_at = ${quando}::timestamptz
             where id = ${feito.pedido} and tenant_id = ${s.alvo.tenantId} and status = 'aguardando_aprovacao'`);
        }
        // Só números e códigos: o texto da peça fica no post, não na trilha.
        await this.auditar(tx, s, itemId, 'plano_conteudo.peca_pronta', {
          post_id: feito.post,
          action_id: feito.pedido,
          formato: g.formato,
          notas,
          canais: canais.map((c) => c.channel),
          avisos: g.textos ? [...new Set(g.textos.flatMap((t) => t.conferencia.itens.filter((i) => i.situacao === 'aviso').map((i) => i.item)))] : [],
          usage_id: g.usageId,
          link_do_post: feito.auditoria.link_do_post ?? null,
          // O Story com o texto na imagem (PC19): só a marca, o texto fica no post; sem ele a chave não existe.
          ...(g.textoNoStory ? { texto_na_imagem: true } : {}),
          // Os cartões do carrossel criado (PC20, parte 3): quantos e o uso da IA que os escreveu, sem o texto.
          ...(g.cartoes ? { cartoes: g.cartoes.fotos.length, cartoes_usage_id: g.cartoes.usageId } : {}),
        });
        return { status: 'pronta', post: feito.post, pedido: feito.pedido, notas };
      });
    } catch (err) {
      if (err instanceof ForaDaFila) return { status: 'ocupada' };
      if (!(err instanceof AppProblem)) throw err;
      return this.postRecusado(s, itemId, err, agora);
    }
  }

  /**
   * O "Novo post" ou o trilho recusaram a peça (o texto já está escrito, e o gasto de IA, feito). O que não muda tentando
   * de novo sai; o que passa sozinho espera. O motivo fica no log, sem o texto.
   */
  private async postRecusado(s: SemanaLida, itemId: string, err: AppProblem, agora: Date): Promise<VezDaPeca> {
    this.logger.warn(`peça ${itemId}: o post da peça não foi montado (${err.code}): ${err.detail}`);
    const emUmaHora = new Date(agora.getTime() + MINUTOS_DE_ESPERA_DA_PECA * MINUTO_MS);
    switch (err.code) {
      // A política da empresa ou da marca não deixa o texto, ou não deixa o funcionário pedir.
      case 'politica-negou':
        return this.naItem(s, (tx) => this.pecaBarradaPor(tx, s, itemId, ['politica_da_empresa'], [], agora));
      // O que tentar de novo não muda: a hora que passou, fora da janela, a mídia que a rede não aceita assim.
      case 'modo-nao-e-aprovacao':
      case 'plano-recusado':
      case 'hora-no-passado':
      case 'hora-fora-da-janela':
      case 'hora-longe-demais':
      case 'story-fora-do-limite':
      case 'video-grande-para-o-reels':
      case 'carrossel-so-de-fotos':
        return this.naItem(s, (tx) => this.pecaFora(tx, s, itemId, codigoDoMotivo(err.code), agora));
      // A cópia do vídeo para o Instagram ainda está sendo feita: volta depois, sem contar tentativa.
      case 'video-preparando-para-o-instagram':
        return this.naItem(s, (tx) => this.pecaEsperando(tx, s, itemId, 'video_preparando', emUmaHora, agora));
      case 'funcao-desligada':
      case 'escrita-desligada':
        return this.naItem(s, (tx) => this.pecaEsperando(tx, s, itemId, 'posts_desligados', emUmaHora, agora));
      case 'parada-acionada':
        return this.naItem(s, (tx) => this.pecaEsperando(tx, s, itemId, 'parada', emUmaHora, agora));
      // A foto saiu das Fotos, uma conta saiu da marca, ou a marca ganhou outra conta no meio: tenta de novo.
      default:
        return this.pecaFalhou(s, itemId, err.code, agora);
    }
  }

  // ---------------------------------------------------------------- cada passo da peça no banco

  /**
   * Uma tentativa que não deu certo: conta, e a peça tenta de novo mais tarde (15, 30 minutos…); na última, acaba como
   * `falhou`, com a auditoria. É também por onde a vez registra a falha fora do previsto.
   */
  private async pecaFalhou(s: SemanaLida, itemId: string, motivo: string, agora: Date): Promise<VezDaPeca> {
    const codigo = codigoDoMotivo(motivo);
    return this.naItem(s, async (tx) => {
      const i = (
        await tx.execute<{ piece_status: string | null; piece_attempts: number }>(sql`
          select piece_status, piece_attempts from liame.content_plan_item where id = ${itemId} and tenant_id = ${s.alvo.tenantId} for update`)
      ).rows[0];
      if (!i || (i.piece_status !== 'esperando' && i.piece_status !== 'esperando_foto')) return { status: 'ocupada' };
      const quando = agora.toISOString();
      if (i.piece_attempts + 1 >= TENTATIVAS_DA_PECA) {
        await tx.execute(sql`
          update liame.content_plan_item
             set piece_status = 'falhou', piece_reason = ${codigo}, piece_attempts = piece_attempts + 1, piece_next_at = null,
                 piece_done_at = ${quando}::timestamptz, updated_at = ${quando}::timestamptz
           where id = ${itemId} and tenant_id = ${s.alvo.tenantId}`);
        await this.auditar(tx, s, itemId, 'plano_conteudo.peca_falhou', { reason: codigo, attempts: i.piece_attempts + 1 });
        return { status: 'falhou', motivo: codigo, deVez: true };
      }
      const ate = new Date(agora.getTime() + minutosAteATentativa(i.piece_attempts) * MINUTO_MS);
      await tx.execute(sql`
        update liame.content_plan_item
           set piece_status = 'esperando', piece_reason = ${codigo}, piece_attempts = piece_attempts + 1, piece_next_at = ${ate.toISOString()}::timestamptz,
               updated_at = ${quando}::timestamptz
         where id = ${itemId} and tenant_id = ${s.alvo.tenantId}`);
      return { status: 'falhou', motivo: codigo, deVez: false };
    });
  }

  /** O item sai do lote, com o motivo em código e a auditoria. */
  private async pecaFora(tx: Tx, s: SemanaLida, itemId: string, motivo: string, agora: Date): Promise<VezDaPeca> {
    const quando = agora.toISOString();
    const r = await tx.execute(sql`
      update liame.content_plan_item
         set piece_status = 'fora', piece_reason = ${motivo}, piece_next_at = null, piece_done_at = ${quando}::timestamptz, updated_at = ${quando}::timestamptz
       where id = ${itemId} and tenant_id = ${s.alvo.tenantId} and piece_status in ('esperando', 'esperando_foto')
      returning id`);
    if (!r.rows.length) return { status: 'ocupada' };
    await this.auditar(tx, s, itemId, 'plano_conteudo.peca_fora', { reason: motivo });
    return { status: 'fora', motivo };
  }

  /** Não é a vez da peça agora, e não por falha dela (a IA no limite, a cópia do vídeo, a escrita desligada no meio). */
  private async pecaEsperando(tx: Tx, s: SemanaLida, itemId: string, motivo: string, ate: Date, agora: Date): Promise<VezDaPeca> {
    const r = await tx.execute(sql`
      update liame.content_plan_item
         set piece_status = 'esperando', piece_reason = ${motivo}, piece_next_at = ${ate.toISOString()}::timestamptz, updated_at = ${agora.toISOString()}::timestamptz
       where id = ${itemId} and tenant_id = ${s.alvo.tenantId} and piece_status in ('esperando', 'esperando_foto')
      returning id`);
    return r.rows.length ? { status: 'esperando', motivo, ate: ate.toISOString() } : { status: 'ocupada' };
  }

  /** A "Foto a produzir" ainda pode chegar: a peça espera até o prazo (D-PC-24) e entra depois, sozinha (D-PC-25). */
  private async pecaEsperandoFoto(tx: Tx, s: SemanaLida, itemId: string, motivo: string, prazo: Date, agora: Date): Promise<VezDaPeca> {
    const r = await tx.execute(sql`
      update liame.content_plan_item
         set piece_status = 'esperando_foto', piece_reason = ${motivo}, piece_next_at = ${prazo.toISOString()}::timestamptz, updated_at = ${agora.toISOString()}::timestamptz
       where id = ${itemId} and tenant_id = ${s.alvo.tenantId} and piece_status in ('esperando', 'esperando_foto')
      returning id`);
    return r.rows.length ? { status: 'esperando_foto', ate: prazo.toISOString() } : { status: 'ocupada' };
  }

  /** A conferência barrou o texto: a peça acaba barrada, com os nomes do que barrou (nunca o texto). */
  private pecaBarrada(tx: Tx, s: SemanaLida, itemId: string, post: PostConferido, agora: Date): Promise<VezDaPeca> {
    return this.pecaBarradaPor(tx, s, itemId, itensQueBarraramOPost(post), achadosQueBarraramOPost(post), agora);
  }

  private async pecaBarradaPor(tx: Tx, s: SemanaLida, itemId: string, itens: string[], achados: string[], agora: Date): Promise<VezDaPeca> {
    const quando = agora.toISOString();
    const nomes = [...new Set(itens)].slice(0, 20);
    const r = await tx.execute(sql`
      update liame.content_plan_item
         set piece_status = 'barrada', piece_reason = 'conferencia', piece_notes = ${`{${nomes.join(',')}}`}::text[], piece_next_at = null,
             piece_done_at = ${quando}::timestamptz, updated_at = ${quando}::timestamptz
       where id = ${itemId} and tenant_id = ${s.alvo.tenantId} and piece_status in ('esperando', 'esperando_foto')
      returning id`);
    if (!r.rows.length) return { status: 'ocupada' };
    // Na trilha, os nomes dos itens e dos achados; nunca o trecho nem o texto barrado.
    await this.auditar(tx, s, itemId, 'plano_conteudo.peca_barrada', { barred_by: nomes, findings: achados });
    return { status: 'barrada', itens: nomes };
  }

  /** O custo de cada chamada ao Social media vai ao plano (D-PC-29), na hora em que ele responde. */
  private async somarCusto(s: SemanaLida, custo: number): Promise<void> {
    if (!(custo > 0)) return;
    await naTransacaoDaEmpresa(this.banco(), { tenantId: s.alvo.tenantId, userId: null }, () =>
      currentTx().execute(sql`
        update liame.content_plan set ai_cost_usd_micros = coalesce(ai_cost_usd_micros, 0) + ${Math.round(custo)}::bigint
         where id = ${s.planId} and tenant_id = ${s.alvo.tenantId}`),
    );
  }

  private auditar(tx: Tx, s: SemanaLida, itemId: string, acao: string, depois: Record<string, unknown>): Promise<string> {
    return writeAudit(tx, {
      tenantId: s.alvo.tenantId,
      actorType: 'agent',
      actorId: null,
      actorLabel: SOCIAL.name,
      action: acao,
      resourceType: 'content_plan_item',
      resourceId: itemId,
      after: { ...depois, plan_id: s.planId, agent_key: SOCIAL.key },
      traceId: activeTraceId(),
      origin: 'worker',
      agent: SOCIAL.key,
    });
  }

  private naItem(s: SemanaLida, fn: (tx: Tx) => Promise<VezDaPeca>): Promise<VezDaPeca> {
    return naTransacaoDaEmpresa<VezDaPeca>(this.banco(), { tenantId: s.alvo.tenantId, userId: null }, () => fn(currentTx()));
  }

  private naEmpresa<T>(alvo: DonoDaSemana, fn: () => Promise<T>): Promise<T> {
    return naTransacaoDaEmpresa<T>(this.banco(), { tenantId: alvo.tenantId, userId: null }, fn);
  }

  private banco(): Database {
    if (!this.database) throw new Error('peças da semana: sem banco');
    return this.database;
  }
}
