import {
  CAMPAIGN_SUGGESTION_RULES as R,
  type CampaignHighlightWaiting,
  type CampaignSuggestion,
  type CampaignSuggestionHighlight,
  type CampaignSuggestionsResponse,
  CampaignSuggestionWhy,
  type InstagramMedia,
} from '@liame/contracts';
import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { BudgetService } from '../actions/budget.service.js';
import { regemCupomConnector } from '../actions/regem-cupom.js';
import { bloqueioDasContas, contasDaMarca, motivoSemCardapio, topoDoMesDaEmpresa } from '../campanhas/campanhas-novas.service.js';
import { bloqueioDaLegenda, PARTE_DO_TOPO_NO_MES } from '../campanhas/campanha-nova-plano.js';
import { type AuthContext, auditDetail, currentTx } from '../context/request-context.js';
import { AppProblem } from '../errors/problems.js';
import { FlagService } from '../flags/flag.service.js';
import { PolicyService } from '../policy/policy.service.js';
import { tetoDaVerba } from '../policy/teto-da-verba.js';
import { destinoDoPost } from '../posts/link-do-post.js';
import { destaqueDoPlano, segundasDaEscolha } from './campanha-do-destaque.js';
import { cupomDaCampanhaDoDestaque, cupomNoContrato, lerPlanoDoDestaque } from './campanha-do-destaque-leitura.js';
import { FLAG_DO_PLANO_DE_CONTEUDO } from './conteudo.service.js';
import { diaNoFuso, segundaDaSemana, somarDias } from './pecas.js';
import { aindaContando, nomeCurto, type Proposta, propostaDaSugestao } from './sugestoes-de-campanha.js';
import { CONTAS_DAS_VAGAS, contaDoInstagram, DIAS_DA_VOLTA_DO_PRODUTO, encherVagas, fusoDaMarca, segundaDeAgora, travarAVez } from './sugestoes-leitura.js';

/** A escrita no Regem (a flag do conector do cupom): o cupom exclusivo só sai com ela ligada (D-PC-61). */
const FLAG_DA_ESCRITA_NO_REGEM = regemCupomConnector.writeFlag;

// As sugestões de campanha na tela (PC9, parte 2; P50, D-PC-52 a D-PC-58, D-PC-62 e D-PC-63; migration 0186): o cartão
// "Sugestões de campanha" lê as abertas, com o post (como a leitura de "Do seu Instagram" guarda) ou o produto, o porquê
// guardado pela rotina e a proposta da campanha, calculada na hora (o objetivo pelo plano, a verba dentro do teto por
// campanha e do que sobra do mês, o raio); "Agora não" dispensa e chama a próxima da fila; "Desfazer" devolve. Ver é de
// quem vê as campanhas (`campanhas.ver`); usar e dispensar, de quem as opera (`campanhas.operar`), D-PC-63. Sob a função
// `plano_conteudo`. "Usar a sugestão" não passa por aqui: a gaveta da campanha nova pede com `suggestion_id`.

type Aberta = {
  id: string;
  kind: string;
  reason: string;
  plan_id: string | null;
  instagram_media_id: string | null;
  instagram_kind: string | null;
  published_at: Date | string | null;
  product_code: string | null;
  product_name: string | null;
  why: unknown;
  opened_at: Date | string;
  expires_at: Date | string | null;
  im_kind: string | null;
  caption: string | null;
  permalink: string | null;
  thumbnail_url: string | null;
  has_file: boolean | null;
  im_published_at: Date | string | null;
  views: string | number | null;
  reach: string | number | null;
  likes: string | number | null;
  comments: string | number | null;
  saved: string | number | null;
  shares: string | number | null;
  metrics_read_at: Date | string | null;
};

const iso = (v: Date | string): string => new Date(v).toISOString();
const ouNulo = (v: string | number | null): number | null => (v === null ? null : Number(v));

/** O post como a leitura de "Do seu Instagram" guarda (o formato da gaveta da campanha nova). */
function postDaLinha(l: Aberta): InstagramMedia | null {
  if (!l.instagram_media_id || !l.im_kind || !l.im_published_at) return null;
  return {
    id: l.instagram_media_id,
    kind: l.im_kind,
    caption: l.caption ?? '',
    permalink: l.permalink,
    thumbnail_url: l.thumbnail_url,
    has_file: l.has_file === true,
    published_at: iso(l.im_published_at),
    metrics: { views: ouNulo(l.views), reach: ouNulo(l.reach), likes: ouNulo(l.likes), comments: ouNulo(l.comments), saved: ouNulo(l.saved), shares: ouNulo(l.shares) },
    metrics_read_at: l.metrics_read_at ? iso(l.metrics_read_at) : null,
    // A legenda que cita bebida alcoólica não vira anúncio (D-A4-59): a gaveta da campanha diz antes de pedir.
    ad_block: bloqueioDaLegenda(l.caption),
  };
}

/** O porquê guardado, conferido contra o contrato (o que não confere vira só a frase, sem os números). */
function porqueLido(v: unknown): CampaignSuggestionWhy {
  const lido = CampaignSuggestionWhy.safeParse(v);
  if (lido.success) return lido.data;
  const texto = typeof v === 'object' && v && 'text' in v && typeof (v as { text: unknown }).text === 'string' ? (v as { text: string }).text : '';
  return { text: texto, source: '', read_at: null, value: null, rank: null, pool: null, line_rank: null, line_value: null, orders: null, best: [], formats: [], products: [] };
}

@Injectable()
export class SugestoesDeCampanhaService {
  constructor(
    private readonly flags: FlagService,
    private readonly budget: BudgetService,
    private readonly policies: PolicyService,
  ) {}

  private quem(auth: AuthContext): { tenantId: string; userId: string } {
    if (!auth.tenantId) throw new AppProblem(403, 'sem-empresa-ativa', 'Escolha uma empresa', 'Selecione uma empresa com acesso ativo.');
    return { tenantId: auth.tenantId, userId: auth.userId };
  }

  /** As sugestões da marca para o cartão (só leitura; a proposta é calculada agora). */
  async listar(auth: AuthContext, brandId: string, agora = new Date()): Promise<CampaignSuggestionsResponse> {
    const quem = this.quem(auth);
    const tx = currentTx();
    const marca = (await tx.execute<{ id: string }>(sql`select id from liame.brand where id = ${brandId} and archived_at is null`)).rows[0];
    if (!marca) throw new AppProblem(404, 'nao-encontrado', 'Não encontramos', 'Marca não encontrada nesta empresa.');
    const fuso = await fusoDaMarca(brandId);
    const semana = segundaDeAgora(agora, fuso);
    const base = {
      brand_id: brandId,
      generated_at: agora.toISOString(),
      timezone: fuso,
      can_use: auth.permissions.has('campanhas.operar'),
      items: [] as CampaignSuggestion[],
      meta_refused: null,
      slots: { open: 0, open_max: R.openMax, week: 0, week_max: R.weekMax, week_from: semana, week_to: somarDias(semana, 6), next_week_from: somarDias(semana, 7), waiting: null },
      checked_at: null,
    };
    if (!(await this.flags.isEnabled(FLAG_DO_PLANO_DE_CONTEUDO, this.flags.context({ tenantId: quem.tenantId, userId: quem.userId, brandId })))) {
      return { ...base, availability: { status: 'desligado_pela_liame' } };
    }
    const { anuncios, paginas } = await contasDaMarca(tx, quem.tenantId, brandId);
    if (bloqueioDasContas(anuncios, paginas)) return { ...base, availability: { status: 'sem_conta_de_anuncios' } };

    const conta = await contaDoInstagram(brandId);
    const abertas = (
      await tx.execute<Aberta>(sql`
        select s.id, s.kind, s.reason, s.plan_id, s.instagram_media_id, s.instagram_kind, s.published_at, s.product_code, s.product_name, s.why, s.opened_at, s.expires_at,
               im.kind as im_kind, im.caption, im.permalink, im.thumbnail_url, im.has_file, im.published_at as im_published_at,
               im.views, im.reach, im.likes, im.comments, im.saved, im.shares, im.metrics_read_at
          from liame.content_campaign_suggestion s
          left join liame.instagram_media im on im.connected_account_id = ${conta} and im.media_id = s.instagram_media_id
         where s.brand_id = ${brandId} and s.status = 'aberta'
         order by s.opened_at, s.priority, s.score desc, s.id`)
    ).rows;
    // O post que saiu da leitura não aparece (a rotina o vence na volta seguinte); o que passou da janela também não.
    const doPost = (l: Aberta): boolean => l.kind === 'post' || l.kind === 'destaque';
    const validas = abertas.filter((l) => (!doPost(l) || postDaLinha(l) !== null) && (l.expires_at === null || new Date(l.expires_at).getTime() > agora.getTime()));
    const proposta = validas.some(doPost) ? await this.contextoDaProposta(quem.tenantId, brandId, fuso, agora) : null;
    // A campanha do destaque (PC9, parte 3): o plano, o destaque, a semana da escolha e o cupom exclusivo como sairia agora.
    const destaques = new Map<string, CampaignSuggestionHighlight>();
    for (const l of validas.filter((x) => x.kind === 'destaque' && x.plan_id)) {
      const h = await this.destaqueDaSugestao(quem.tenantId, l, fuso, agora, proposta ? proposta('destaque', l.reason).unit_id : null);
      if (h) destaques.set(l.id, h);
    }
    const items: CampaignSuggestion[] = validas.map((l) => ({
      id: l.id,
      kind: l.kind,
      reason: l.reason,
      opened_at: iso(l.opened_at),
      expires_at: l.expires_at ? iso(l.expires_at) : null,
      counting: doPost(l) && l.published_at !== null && aindaContando(iso(l.published_at), agora),
      post: doPost(l) ? postDaLinha(l) : null,
      product: l.kind === 'cardapio' && l.product_code ? { code: l.product_code, name: l.product_name ?? l.product_code } : null,
      why: porqueLido(l.why),
      proposal: doPost(l) && proposta ? proposta(l.kind === 'destaque' ? 'destaque' : l.reason === 'pedidos' ? 'pedidos' : 'engajamento', l.reason) : null,
      ...(l.kind === 'destaque' ? { highlight: destaques.get(l.id) ?? null } : {}),
    }));

    // A do post que a Meta não deixa impulsionar (a campanha pedida pela sugestão não foi criada: a Meta disse "não").
    const recusada = (
      await tx.execute<Aberta & { refused_at: Date | string }>(sql`
        select s.id, s.kind, s.reason, s.plan_id, s.instagram_media_id, s.instagram_kind, s.published_at, s.product_code, s.product_name, s.why, s.opened_at, s.expires_at,
               im.kind as im_kind, im.caption, im.permalink, im.thumbnail_url, im.has_file, im.published_at as im_published_at,
               im.views, im.reach, im.likes, im.comments, im.saved, im.shares, im.metrics_read_at, c.boost_refused_at as refused_at
          from liame.content_campaign_suggestion s
          join liame.ad_campaign_new c on c.suggestion_id = s.id and c.boost_refused_at is not null
          left join liame.instagram_media im on im.connected_account_id = ${conta} and im.media_id = s.instagram_media_id
         where s.brand_id = ${brandId} and s.kind = 'post' and s.status = 'usada' and s.expires_at > ${agora.toISOString()}::timestamptz
         order by c.boost_refused_at desc, s.id
         limit 1`)
    ).rows[0];

    const contas = (await tx.execute<{ abertas: number; da_semana: number }>(sql`select ${CONTAS_DAS_VAGAS(semana)} from liame.content_campaign_suggestion where brand_id = ${brandId}`))
      .rows[0] ?? { abertas: 0, da_semana: 0 };
    const naFila = (
      await tx.execute<{ kind: string; instagram_kind: string | null; published_at: Date | string | null; product_name: string | null }>(sql`
        select kind, instagram_kind, published_at, product_name from liame.content_campaign_suggestion
         where brand_id = ${brandId} and status = 'na_fila' and (expires_at is null or expires_at > ${agora.toISOString()}::timestamptz)
         order by priority, score desc, created_at, id limit 1`)
    ).rows[0];
    const vez = (await tx.execute<{ checked_at: Date | string | null }>(sql`select checked_at from liame.content_campaign_suggestion_turn where brand_id = ${brandId}`)).rows[0];

    return {
      ...base,
      availability: { status: 'disponivel' },
      items,
      meta_refused: recusada
        ? { suggestion_id: recusada.id, post: postDaLinha(recusada), why: porqueLido(recusada.why), refused_at: iso(recusada.refused_at) }
        : null,
      slots: {
        ...base.slots,
        open: contas.abertas,
        week: contas.da_semana,
        waiting: naFila
          ? { kind: naFila.kind, label: nomeCurto({ ...naFila, published_at: naFila.published_at ? iso(naFila.published_at) : null }, fuso) }
          : null,
      },
      checked_at: vez?.checked_at ? iso(vez.checked_at) : null,
      highlight_waiting: await this.destaqueQueEspera(brandId, semana),
    };
  }

  /** A campanha do destaque de uma sugestão `destaque`: o plano, o destaque, a semana dos posts e o cupom como sairia agora. */
  private async destaqueDaSugestao(tenantId: string, l: Aberta, fuso: string, agora: Date, unitId: string | null): Promise<CampaignSuggestionHighlight | null> {
    const plano = await lerPlanoDoDestaque(l.plan_id!);
    const destaque = plano ? destaqueDoPlano(plano) : null;
    if (!plano || !destaque) return null;
    const escolha = (
      await currentTx().execute<{ posts_from: string; decided_at: Date | string | null }>(sql`
        select to_char(posts_from, 'YYYY-MM-DD') as posts_from, decided_at from liame.content_plan_highlight_choice where plan_id = ${plano.id} and suggestion_id = ${l.id}`)
    ).rows[0];
    const postsDe = escolha?.posts_from ?? segundaDaSemana(diaNoFuso(new Date(l.published_at ?? l.opened_at), fuso));
    const cupom = await cupomDaCampanhaDoDestaque({
      destaque,
      planoId: plano.id,
      unitId,
      escritaLigada: await this.flags.isEnabled(FLAG_DA_ESCRITA_NO_REGEM, this.flags.context({ tenantId, brandId: plano.brandId })),
      hoje: diaNoFuso(agora, fuso),
    });
    return {
      plan_id: plano.id,
      kind: destaque.kind,
      label: destaque.label,
      posts_from: postsDe,
      posts_to: somarDias(postsDe, 6),
      chosen_at: iso(escolha?.decided_at ?? l.opened_at),
      coupon: cupomNoContrato(cupom),
    };
  }

  /**
   * A campanha do destaque que não saiu na escolha desta semana (PC9, parte 3): a escolha `sem_acima` desta segunda de um
   * plano aprovado da marca, com a próxima segunda da escolha (nula: o plano termina sem a campanha).
   */
  private async destaqueQueEspera(brandId: string, semana: string): Promise<CampaignHighlightWaiting | null> {
    const c = (
      await currentTx().execute<{ plan_id: string; posts_from: string }>(sql`
        select c.plan_id, to_char(c.posts_from, 'YYYY-MM-DD') as posts_from from liame.content_plan_highlight_choice c
          join liame.content_plan p on p.id = c.plan_id and p.status = 'aprovado'
         where c.brand_id = ${brandId} and c.week_start = ${semana}::date and c.status = 'sem_acima'
           and not exists (select 1 from liame.content_plan_highlight_choice x where x.plan_id = c.plan_id and x.status = 'escolhido')
         order by c.created_at desc limit 1`)
    ).rows[0];
    if (!c) return null;
    const plano = await lerPlanoDoDestaque(c.plan_id);
    const destaque = plano ? destaqueDoPlano(plano) : null;
    if (!plano || !destaque) return null;
    const proxima = segundasDaEscolha(plano).find((s) => s > semana) ?? null;
    return { plan_id: plano.id, kind: destaque.kind, label: destaque.label, week_start: semana, posts_from: c.posts_from, next_choice: proxima };
  }

  /**
   * O que a proposta precisa, lido uma vez para todas as sugestões do post: o objetivo do plano em andamento, a verba do
   * mês e o teto por campanha, o teto de alcance e seguidores e a loja da gaveta (a primeira com o ponto no endereço e o
   * cardápio, como a gaveta abre).
   */
  async contextoDaProposta(
    tenantId: string,
    brandId: string,
    fuso: string,
    agora: Date,
  ): Promise<(reason: 'pedidos' | 'engajamento' | 'destaque', destaque?: string) => Proposta> {
    const tx = currentTx();
    const hoje = diaNoFuso(agora, fuso);
    const plano = (
      await tx.execute<{ objective: string; metric: string | null }>(sql`
        select objective, goal->>'metric' as metric from liame.content_plan
         where brand_id = ${brandId} and status = 'aprovado' and from_day <= ${hoje}::date and to_day >= ${hoje}::date
         order by from_day desc, id limit 1`)
    ).rows[0];
    const mes = await this.budget.sobraDoMes(tx, tenantId, agora);
    const { policies } = await this.policies.load(tx, tenantId, brandId);
    const topo = await topoDoMesDaEmpresa(tenantId, fuso, agora, null);
    const destino = await destinoDoPost(tx, tenantId, brandId);
    const lojas = (
      await tx.execute<{ id: string; precision: string | null; radius: string | null }>(sql`
        select id, location_precision as precision, delivery_radius_km::text as radius from liame.unit where tenant_id = ${tenantId} and brand_id = ${brandId} order by name, id`)
    ).rows.map((u) => ({ id: u.id, comEndereco: u.precision === 'endereco', cardapio: motivoSemCardapio(destino, u.id) === null, raio: u.radius === null ? null : Number(u.radius) }));
    const loja = lojas.find((u) => u.comEndereco && u.cardapio) ?? lojas.find((u) => u.comEndereco) ?? lojas[0] ?? null;
    return (reason, destaque) =>
      propostaDaSugestao({
        reason,
        destaque: destaque === 'produto' || destaque === 'oferta' || destaque === 'evento' || destaque === 'objetivo' ? destaque : null,
        planObjective: plano?.objective ?? null,
        planMetric: plano?.metric ?? null,
        hoje,
        mes,
        tetoPorCampanha: tetoDaVerba(policies, 'meta_ads'),
        topo: topo ? { teto: Math.floor(topo.tetoDoMes * PARTE_DO_TOPO_NO_MES), usado: topo.reservadoPorDia * topo.dias, dias: topo.dias } : null,
        loja: loja ? { id: loja.id, raioDeEntrega: loja.raio, cardapio: loja.cardapio } : null,
      });
  }

  /** A sugestão da empresa, travada (a da outra empresa não aparece: a RLS). */
  private async sugestao(id: string): Promise<{ id: string; brand_id: string; kind: string; status: string; expires_at: Date | string | null } | null> {
    return (
      (
        await currentTx().execute<{ id: string; brand_id: string; kind: string; status: string; expires_at: Date | string | null }>(sql`
          select id, brand_id, kind, status, expires_at from liame.content_campaign_suggestion where id = ${id} for update`)
      ).rows[0] ?? null
    );
  }

  private async ligada(auth: AuthContext, brandId: string): Promise<void> {
    const quem = this.quem(auth);
    if (!(await this.flags.isEnabled(FLAG_DO_PLANO_DE_CONTEUDO, this.flags.context({ tenantId: quem.tenantId, userId: quem.userId, brandId })))) {
      throw new AppProblem(409, 'funcao-desligada', 'Função desligada', 'As sugestões de campanha não estão ligadas para esta empresa.');
    }
  }

  /**
   * "Agora não" (D-PC-54): a sugestão aberta sai; a do post não volta (a janela de 7 dias a vence), a do produto volta em
   * 28 dias, se ainda estiver no ranking com o mesmo porquê. A vaga chama a próxima da fila. Sem motivo.
   */
  async dispensar(auth: AuthContext, id: string, agora = new Date()): Promise<CampaignSuggestionsResponse> {
    const quem = this.quem(auth);
    const tx = currentTx();
    const antes = (await tx.execute<{ brand_id: string }>(sql`select brand_id from liame.content_campaign_suggestion where id = ${id}`)).rows[0];
    if (!antes) throw new AppProblem(404, 'nao-encontrado', 'Não encontramos', 'Esta sugestão não está mais aqui.');
    await this.ligada(auth, antes.brand_id);
    await travarAVez(quem.tenantId, antes.brand_id, agora);
    const s = await this.sugestao(id);
    if (!s || s.status !== 'aberta') {
      throw new AppProblem(409, 'sugestao-fechada', 'A sugestão já saiu', 'Esta sugestão não está mais aberta: ela foi usada, dispensada ou venceu. A lista foi atualizada.');
    }
    const quando = agora.toISOString();
    await tx.execute(sql`
      update liame.content_campaign_suggestion
         set status = 'dispensada', decided_by = ${quem.userId}, decided_at = ${quando}::timestamptz, updated_at = ${quando}::timestamptz,
             returns_at = case when kind = 'cardapio' then ${quando}::timestamptz + make_interval(days => ${DIAS_DA_VOLTA_DO_PRODUTO}) else null end
       where id = ${id} and status = 'aberta'`);
    const abriram = await encherVagas(s.brand_id, await fusoDaMarca(s.brand_id), agora);
    auditDetail({ resourceId: id, before: { status: 'aberta' }, after: { status: 'dispensada', brand_id: s.brand_id, kind: s.kind, opened: abriram } });
    return this.listar(auth, s.brand_id, agora);
  }

  /**
   * "Desfazer" (D-PC-54): a sugestão dispensada volta a ficar aberta, se o post ainda estiver na janela. Com 3 abertas, a
   * última que entrou volta para a fila, e a vaga da semana também.
   */
  async desfazer(auth: AuthContext, id: string, agora = new Date()): Promise<CampaignSuggestionsResponse> {
    const quem = this.quem(auth);
    const tx = currentTx();
    const antes = (await tx.execute<{ brand_id: string }>(sql`select brand_id from liame.content_campaign_suggestion where id = ${id}`)).rows[0];
    if (!antes) throw new AppProblem(404, 'nao-encontrado', 'Não encontramos', 'Esta sugestão não está mais aqui.');
    await this.ligada(auth, antes.brand_id);
    await travarAVez(quem.tenantId, antes.brand_id, agora);
    const s = await this.sugestao(id);
    if (!s || s.status !== 'dispensada') {
      throw new AppProblem(409, 'sugestao-nao-dispensada', 'Não há o que desfazer', 'Esta sugestão não está dispensada. A lista foi atualizada.');
    }
    if (s.expires_at !== null && new Date(s.expires_at).getTime() <= agora.getTime()) {
      throw new AppProblem(409, 'sugestao-vencida', 'A sugestão venceu', 'O post passou dos 7 dias depois de publicado: a sugestão dele não volta.');
    }
    const quando = agora.toISOString();
    await tx.execute(sql`
      update liame.content_campaign_suggestion
         set status = 'aberta', decided_by = null, decided_at = null, returns_at = null, updated_at = ${quando}::timestamptz,
             week_start = coalesce(week_start, ${segundaDeAgora(agora, await fusoDaMarca(s.brand_id))}::date), opened_at = coalesce(opened_at, ${quando}::timestamptz)
       where id = ${id} and status = 'dispensada'`);
    // Passou de 2 abertas: a última que entrou (fora a que voltou) volta para a fila, com a vaga da semana.
    const voltou = (
      await tx.execute<{ id: string }>(sql`
        update liame.content_campaign_suggestion s
           set status = 'na_fila', week_start = null, opened_at = null, updated_at = ${quando}::timestamptz
         where s.id in (select x.id from liame.content_campaign_suggestion x
                         where x.brand_id = ${s.brand_id} and x.status = 'aberta' and x.id <> ${id} and x.kind <> 'destaque'
                           and (select count(*) from liame.content_campaign_suggestion y where y.brand_id = ${s.brand_id} and y.status = 'aberta') > ${R.openMax}
                         order by x.opened_at desc, x.id desc
                         limit 1)
        returning s.id`)
    ).rows.map((r) => r.id);
    auditDetail({ resourceId: id, before: { status: 'dispensada' }, after: { status: 'aberta', brand_id: s.brand_id, kind: s.kind, back_to_queue: voltou } });
    return this.listar(auth, s.brand_id, agora);
  }
}
