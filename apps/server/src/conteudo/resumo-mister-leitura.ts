import type { ContentDatesResponse, ContentPlanDetailResponse, ContentPlanReportEntry } from '@liame/contracts';
import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { BlocosDoResumo } from '../connectors/regem/resumo-marketing.js';
import { type AuthContext, currentTx } from '../context/request-context.js';
import { pedidosAProduzir } from '../fotos/a-produzir.js';
import { pedidosDosPosts } from '../results/post-do-pedido.js';
import { AjusteDoPlanoService } from './ajuste-do-plano.service.js';
import { CampanhasDoPlanoService } from './campanhas-do-plano.service.js';
import { diaNoFuso, instanteLocal, somarDias } from './pecas.js';
import { PlanoDeConteudoService } from './plano-de-conteudo.service.js';
import {
  type AvisoAberto,
  avisosAbertos,
  blocoAgenda,
  blocoCampanhas,
  blocoDesempenho,
  blocoMaterial,
  blocoObjetivo,
  blocoPlano,
  blocoSugestoes,
  blocoVendas,
  type ContaDaMarca,
  linksDoLiame,
  type Periodo,
  type PlanoLido,
} from './resumo-mister.js';
import { seguidoresGanhos, serieDosSeguidores } from './seguidores-da-conta.js';
import { SugestoesDeCampanhaService } from './sugestoes-de-campanha.service.js';

// A leitura do resumo do marketing para o Mister (plano de conteúdo, PC10): cada bloco sai da MESMA função que a tela do
// Liame usa para mostrar o número (V74), chamada na transação da empresa (a rotina do worker abre com
// `naTransacaoDaEmpresa`): o calendário e as peças do plano (`PlanoDeConteudoService`), o relatório e o ajuste da semana
// (`AjusteDoPlanoService`), as campanhas do plano (`CampanhasDoPlanoService`), as sugestões de campanha
// (`SugestoesDeCampanhaService`), a lista "A produzir" de Fotos (`pedidosAProduzir`), os pedidos pelo link dos posts
// (`pedidosDosPosts`, a conta de Resultados e da medida do plano), os seguidores ganhos pela série da região
// (`seguidores-da-conta.ts`) e o realizado da meta do detalhe do plano (`goal_progress`, `meta-do-plano.ts`). As datas do bloco G chegam prontas de quem chama (a rota
// das datas abre a transação dela e chama o Pulso sem transação aberta). Só leitura: nada aqui grava.

/** Quem lê, para os serviços das telas: a rotina do Liame, com as permissões de ver (sem pessoa, sem sessão). */
export function leitorDoResumo(tenantId: string): AuthContext {
  return {
    userId: '',
    sessionId: '',
    email: '',
    name: 'Liame (resumo para o Mister)',
    tenantId,
    roleKey: null,
    permissions: new Set(['campanhas.ver', 'vendas.ver', 'fotos.ver']),
    tenantStatus: 'ativa',
    suspendedBrands: new Set(),
    allBrandsSuspended: false,
    partner: null,
    mfaVerifiedAt: null,
    mfaConfigured: false,
    mfaMethod: null,
  };
}

/** O alvo de um resumo: a loja do Regem (a conta conectada) e a marca dela. */
export type AlvoDoResumo = { tenantId: string; brandId: string; contaId: string; appUrl: string };

/** As peças que saíram por falta de mídia (as paradas do bloco F): sem foto, sem vídeo, e a montagem do Reels que não deu. */
const SEM_MIDIA = new Set(['sem_foto_que_sirva', 'sem_video_que_sirva', 'montagem_nao_deu']);

/** O que a leitura devolve: os blocos prontos, os que ficaram de fora (com o motivo) e os avisos abertos agora. */
export type ResumoLido = { blocos: BlocosDoResumo; faltam: Record<string, string>; avisos: AvisoAberto[] };

type Peca = PlanoLido['pecas'][number] & { post_id: string | null; reason: string | null; day: string };

@Injectable()
export class LeituraDoResumoMister {
  constructor(
    private readonly planos: PlanoDeConteudoService,
    private readonly ajustes: AjusteDoPlanoService,
    private readonly campanhas: CampanhasDoPlanoService,
    private readonly sugestoes: SugestoesDeCampanhaService,
  ) {}

  /** O fuso da marca: o da primeira loja dela (a mesma conta das peças e do relatório do plano). */
  async fusoDaMarca(brandId: string): Promise<string> {
    const r = await currentTx().execute<{ fuso: string | null }>(sql`
      select (select u.timezone from liame.unit u where u.brand_id = ${brandId} order by u.created_at, u.id limit 1) as fuso`);
    return r.rows[0]?.fuso ?? 'America/Sao_Paulo';
  }

  /**
   * O plano que o resumo conta: o aprovado ou encerrado que cruza o período (ou o dia de hoje, para os avisos), o mais
   * recente. Um plano por vez por marca (D-PC-20).
   */
  private async planoDoPeriodo(brandId: string, periodo: Periodo): Promise<string | null> {
    const r = await currentTx().execute<{ id: string }>(sql`
      select id from liame.content_plan
       where brand_id = ${brandId} and status in ('aprovado', 'encerrado') and from_day <= ${periodo.ate}::date and to_day >= ${periodo.de}::date
       order by from_day desc, id limit 1`);
    return r.rows[0]?.id ?? null;
  }

  /** O calendário e as peças do plano, pelas funções das telas Calendário de conteúdo e Peças da semana. */
  private async plano(
    auth: AuthContext,
    planId: string,
    agora: Date,
  ): Promise<{ lido: PlanoLido; pecas: Peca[]; termina: string | null; meta: ContentPlanDetailResponse['goal_progress'] }> {
    const detalhe = await this.planos.detalhe(auth, planId, agora);
    const pecas = await this.planos.pecas(auth, planId, undefined, agora);
    const fuso = (
      await currentTx().execute<{ fuso: string }>(sql`
        select coalesce((select u.timezone from liame.unit u where u.id = p.unit_id),
                        (select u.timezone from liame.unit u where u.brand_id = p.brand_id order by u.created_at, u.id limit 1),
                        'America/Sao_Paulo') as fuso
          from liame.content_plan p where p.id = ${planId}`)
    ).rows[0]!.fuso;
    const todas: Peca[] = pecas.weeks.flatMap((w) =>
      w.pieces.map((x) => ({
        item_id: x.item_id,
        status: x.status,
        reason: x.reason,
        day: x.day,
        request_status: x.request?.status ?? null,
        publish_at: x.post?.publish_at ?? null,
        post_id: x.post?.id ?? null,
      })),
    );
    const lido: PlanoLido = {
      id: detalhe.plan.id,
      objective: detalhe.plan.objective,
      from: detalhe.plan.from,
      to: detalhe.plan.to,
      fuso,
      itens: detalhe.items.map((i) => ({ id: i.id, day: i.day, time: i.time, format: i.format, status: i.status })),
      pecas: todas,
    };
    return { lido, pecas: todas, termina: detalhe.end_notice ? detalhe.end_notice.ends_on : null, meta: detalhe.goal_progress ?? null };
  }

  /** As contas do Instagram, da Página e de anúncios da Meta da marca que a plataforma recusou (a regra da Atenção). */
  private async desconectadas(brandId: string): Promise<ContaDaMarca[]> {
    const r = await currentTx().execute<ContaDaMarca>(sql`
      select a.id, a.provider from liame.connected_account a
       where a.brand_id = ${brandId} and a.disconnected_at is null and a.status = 'desconectada'
         and a.provider in ('instagram', 'facebook_page', 'meta_ads')
       order by a.provider, a.id`);
    return r.rows;
  }

  private links(alvo: AlvoDoResumo, planId: string | null) {
    const link = linksDoLiame(alvo.appUrl);
    const doPlano = planId ? `?plano=${planId}` : '';
    return {
      plano: link(`/agenda/plano${doPlano}`),
      pecas: link(`/agenda/pecas${doPlano}`),
      ajuste: link(`/agenda/plano/ajuste${doPlano}`),
      sugestoes: link(planId ? `/agenda/plano${doPlano}` : '/agenda'),
      contas: link('/contas'),
      fotos: link(`/fotos?marca=${alvo.brandId}&aba=produzir`),
    };
  }

  /** Só os avisos abertos agora (a volta de 15 minutos da rotina; o aviso vai na hora). */
  async avisos(alvo: AlvoDoResumo, agora: Date): Promise<AvisoAberto[]> {
    const auth = leitorDoResumo(alvo.tenantId);
    const fuso = await this.fusoDaMarca(alvo.brandId);
    const hoje = diaNoFuso(agora, fuso);
    const planId = await this.planoDoPeriodo(alvo.brandId, { de: hoje, ate: hoje });
    const p = planId ? await this.plano(auth, planId, agora) : null;
    const links = this.links(alvo, planId);
    return avisosAbertos({
      desconectadas: await this.desconectadas(alvo.brandId),
      plano: p?.lido ?? null,
      fimDoPlano: p?.termina ? { termina: p.termina } : null,
      agora,
      links: { contas: links.contas, plano: links.plano, pecas: links.pecas },
    });
  }

  /**
   * Os blocos de um resumo: a semana leva todos os que têm número (A a I); a atualização do dia, só o plano (A), as vendas
   * (C) e os avisos (I). `datas`: o que a rota das datas devolveu para os próximos 14 dias (só na semana).
   */
  async blocos(alvo: AlvoDoResumo, tipo: 'semana' | 'dia', periodo: Periodo, agora: Date, datas: ContentDatesResponse | null): Promise<ResumoLido> {
    const tx = currentTx();
    const auth = leitorDoResumo(alvo.tenantId);
    const planId = await this.planoDoPeriodo(alvo.brandId, periodo);
    const links = this.links(alvo, planId);
    const fuso = await this.fusoDaMarca(alvo.brandId);
    const faltam: Record<string, string> = {};
    const blocos: BlocosDoResumo = {};
    const p = planId ? await this.plano(auth, planId, agora) : null;
    if (!p) faltam.plano = 'sem_plano_no_periodo';

    // A · o plano em andamento.
    if (p) {
      const a = blocoPlano(p.lido, periodo, agora, links.plano);
      if (a) blocos.plano = a;
      else faltam.plano = 'objetivo_fora_do_formato';
    }

    // C · o que virou venda: os posts do plano que saíram no período, os pedidos pelo link até o fim do período.
    const campanhas = planId ? await this.campanhas.ler(auth, planId, agora) : null;
    if (p) {
      const posts = p.pecas.filter((x) => x.request_status === 'executada' && x.post_id && x.day >= periodo.de && x.day <= periodo.ate).map((x) => x.post_id!);
      const fim = instanteLocal(somarDias(periodo.ate, 1), '00:00', fuso);
      const ate = fim.getTime() < agora.getTime() ? fim : agora;
      const mapa = await pedidosDosPosts(tx, alvo.tenantId, [...new Set(posts)], ate);
      let orders = 0;
      let revenue = 0n;
      for (const v of mapa.values()) {
        orders += v.orders;
        revenue += v.revenue;
      }
      blocos.vendas = blocoVendas({ orders, revenue_micros: revenue }, campanhas?.campaigns ?? null);
    } else faltam.vendas = 'sem_plano_no_periodo';

    if (tipo === 'semana') {
      // B · o desempenho: o relatório da semana do plano e os seguidores ganhos pela série da região (as visitas ao perfil
      // vão nulas: a Meta não dá mais a métrica).
      if (p) {
        const relatorio = await this.ajustes.relatorio(auth, p.lido.id, undefined, agora);
        const entradas: ContentPlanReportEntry[] = relatorio.weeks.flatMap((w) => [...w.worked, ...w.average, ...w.did_not_work, ...w.without_seal, ...w.waiting]);
        const serie = await serieDosSeguidores(tx, alvo.brandId, periodo.de, periodo.ate);
        const b = blocoDesempenho(entradas, periodo, fuso, { seguidores_ganhos: seguidoresGanhos(serie, periodo.de, periodo.ate) }, links.plano);
        blocos.desempenho = b.bloco;
        Object.assign(faltam, b.faltam);
      } else faltam.desempenho = 'sem_plano_no_periodo';

      // D · as campanhas do plano (o cartão "As campanhas do plano").
      const d = campanhas ? blocoCampanhas(campanhas.campaigns, links.plano) : null;
      if (d) blocos.campanhas = d;
      else faltam.campanhas = 'sem_plano_no_periodo';

      // E · o objetivo: a meta e o realizado como a tela do plano mostra (`goal_progress` do detalhe, V74).
      if (p) {
        const e = blocoObjetivo(p.meta);
        if (e.bloco) blocos.objetivo = e.bloco;
        else faltam.objetivo = e.motivo!;
      } else faltam.objetivo = 'sem_plano_no_periodo';

      // F · o material.
      const deFotos = await tx.execute<{ fotos: number; videos: number }>(sql`
        select count(*) filter (where kind = 'foto_produto')::int as fotos, count(*) filter (where kind = 'video')::int as videos
          from liame.brand_photo
         where brand_id = ${alvo.brandId} and removed_at is null and status = 'pronta'
           and created_at >= ${instanteLocal(periodo.de, '00:00', fuso).toISOString()}::timestamptz
           and created_at < ${instanteLocal(somarDias(periodo.ate, 1), '00:00', fuso).toISOString()}::timestamptz`);
      const parados = p
        ? p.pecas.filter((x) => x.status === 'esperando_foto' || (x.status === 'fora' && SEM_MIDIA.has(x.reason ?? '') && x.day >= periodo.de)).length
        : 0;
      // "A produzir" pela regra da tela (a R8: com o vídeo montado ligado, a foto ligada ao Reels serve).
      const montagem = await this.planos.montagemDoReels({ tenantId: alvo.tenantId, userId: null }, alvo.brandId);
      blocos.material = blocoMaterial(
        { fotos_novas: deFotos.rows[0]?.fotos ?? 0, videos_novos: deFotos.rows[0]?.videos ?? 0, itens_parados: parados, a_produzir: await pedidosAProduzir(tx, alvo.brandId, agora, montagem) },
        links.fotos,
      );

      // G · o que vem aí: as datas e as tendências dos próximos 14 dias (a rota das datas).
      if (datas && datas.availability.status === 'disponivel') blocos.agenda = blocoAgenda(datas, datas.from);
      else faltam.agenda = 'datas_indisponiveis';

      // H · as sugestões: o ajuste da semana que espera a decisão e as sugestões de campanha abertas.
      const ajuste = p ? ((await this.ajustes.ajustes(auth, p.lido.id, agora)).adjustments[0] ?? null) : null;
      const sugestoes = await this.sugestoes.listar(auth, alvo.brandId, agora);
      blocos.sugestoes = blocoSugestoes(ajuste, sugestoes.items, { ajuste: links.ajuste, sugestoes: links.sugestoes });
    }

    // I · os avisos abertos agora (os mesmos que vão na hora).
    const avisos = avisosAbertos({
      desconectadas: await this.desconectadas(alvo.brandId),
      plano: p?.lido ?? null,
      fimDoPlano: p?.termina ? { termina: p.termina } : null,
      agora,
      links: { contas: links.contas, plano: links.plano, pecas: links.pecas },
    });
    return { blocos, faltam, avisos };
  }
}
