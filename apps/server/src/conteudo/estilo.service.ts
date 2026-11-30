import type { ContentStyleDescription, ContentStyleResponse, EnableContentStyleRequest } from '@liame/contracts';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { ModelosIa } from '../ai/modelos.js';
import { type LinhaDoPreco, precoDaLinha } from '../ai/precos.js';
import { DescricaoDoEstilo, observacoesDoEstilo, TAREFA_ESTILO_DAS_MINIATURAS } from '../ai/social/estilo.js';
import { contaConectada } from '../connections/conectada.js';
import { PROVEDOR_INSTAGRAM } from '../connectors/meta/publicacao.js';
import { type AuthContext, auditDetail, currentTx } from '../context/request-context.js';
import { AppProblem } from '../errors/problems.js';
import { FlagService } from '../flags/flag.service.js';
import { FLAG_DO_PLANO_DE_CONTEUDO } from './conteudo.service.js';
import { estimativaDaLeitura, leituraAoLigar, lerDeNovoLiberaEm, podeLerDeNovo, SAIDA_PADRAO_DO_ESTILO } from './estilo-das-miniaturas.js';

// A descrição do estilo com IA, pela tela (plano de conteúdo, PC2, parte 4; §5.3; D-PC-7 e D-PC-33; P48, estados 8 a 10;
// migration 0180). Ver (quem vê Minha marca): ligada ou não, a situação da leitura, a descrição pronta com os posts que
// cada item cita (pelo endereço no Instagram: a imagem não é guardada), o custo da última leitura, o preço medido e o
// preço estimado. Ligar, desligar e "Ler de novo" (o Dono e o Administrador, `dossie.editar`): ligar põe a leitura na
// fila (agora, ou quando fecha a semana da última leitura pedida); desligar apaga a descrição e tira as observações da
// identidade proposta (a confirmada fica); "Ler de novo" vale uma vez por semana e a rota recusa antes com a data. Tudo na
// transação da requisição, com a auditoria automática da rota e o detalhe daqui. Quem lê é a rotina do worker.

const logger = new Logger('estilo-das-miniaturas');
/** O preço medido: a média das leituras que chegaram ao fim nesta janela. */
const DIAS_DO_PRECO_MEDIDO = 90;
/** Sem a rota, o preço é o do modelo mais caro deste fornecedor na tabela (o da Política, o único que recebe imagem). */
const FORNECEDOR_DAS_IMAGENS = 'anthropic';

type Linha = {
  enabled: boolean;
  enabled_at: Date | string | null;
  enabled_by: string | null;
  enabled_by_name: string | null;
  status: string;
  reason: string | null;
  next_at: Date | string | null;
  asked_at: Date | string | null;
  description: unknown;
  described_at: Date | string | null;
  media: unknown;
  cost_usd_micros: string | null;
  cost_at: Date | string | null;
};

const iso = (d: Date | string | null): string | null => (d === null ? null : new Date(d).toISOString());

function marcaNaoEncontrada(): AppProblem {
  return new AppProblem(404, 'nao-encontrado', 'Não encontramos', 'Marca não encontrada nesta empresa.');
}

/** O dia e a hora no fuso da empresa, como a frase da recusa diz ("05/12 às 10:12"). */
function diaEHora(d: Date, fuso: string): string {
  const p = new Intl.DateTimeFormat('pt-BR', { timeZone: fuso, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d);
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? '';
  return `${v('day')}/${v('month')} às ${v('hour')}:${v('minute')}`;
}

@Injectable()
export class EstiloDasMiniaturasService {
  constructor(
    private readonly flags: FlagService,
    private readonly modelos: ModelosIa,
  ) {}

  private ligadaAFuncao(auth: AuthContext, brandId: string): Promise<boolean> {
    return this.flags.isEnabled(FLAG_DO_PLANO_DE_CONTEUDO, this.flags.context({ tenantId: auth.tenantId, userId: auth.userId, brandId }));
  }

  private async marca(brandId: string): Promise<{ id: string; tenantId: string }> {
    const r = await currentTx().execute<{ id: string; tenant_id: string }>(sql`select id, tenant_id from liame.brand where id = ${brandId} and archived_at is null`);
    const m = r.rows[0];
    if (!m) throw marcaNaoEncontrada();
    return { id: m.id, tenantId: m.tenant_id };
  }

  private async linha(brandId: string, travar = false): Promise<Linha | null> {
    const r = await currentTx().execute<Linha>(sql`
      select d.enabled, d.enabled_at, d.enabled_by, u.name as enabled_by_name, d.status, d.reason, d.next_at, d.asked_at, d.description,
             d.described_at, d.media, d.cost_usd_micros::text as cost_usd_micros, d.cost_at
        from liame.instagram_style_description d
        left join liame.app_user u on u.id = d.enabled_by
       where d.brand_id = ${brandId}
       ${travar ? sql`for update of d` : sql``}`);
    return r.rows[0] ?? null;
  }

  private async fuso(tenantId: string): Promise<string> {
    const r = await currentTx().execute<{ timezone: string | null }>(sql`select timezone from liame.organization where id = ${tenantId}`);
    return r.rows[0]?.timezone ?? 'America/Sao_Paulo';
  }

  /**
   * O preço estimado de uma leitura (o maior pedido possível): pelo modelo da rota da tarefa, quando ela existe; sem a
   * rota, pelo modelo mais caro deste fornecedor na tabela de preço do Liame que pode rodar aqui. Nulo sem preço.
   */
  async estimativa(): Promise<{ usdMicros: bigint; base: 'rota' | 'tabela' } | null> {
    const tx = currentTx();
    const rota = (
      await tx.execute<{ provider: string; model: string; max_output_tokens: number }>(sql`
        select provider, model, max_output_tokens from liame.ai_model_route where task = ${TAREFA_ESTILO_DAS_MINIATURAS} and status = 'ativa'`)
    ).rows[0];
    const precos = (
      await tx.execute<LinhaDoPreco & { provider: string; model: string }>(sql`
        select distinct on (provider, model) provider, model,
               input_usd_micros_per_mtok::text as input, output_usd_micros_per_mtok::text as output,
               cache_read_usd_micros_per_mtok::text as cache_read, cache_write_5m_usd_micros_per_mtok::text as cache_write_5m,
               cache_write_1h_usd_micros_per_mtok::text as cache_write_1h,
               long_prompt_above_tokens as acima_de, long_input_usd_micros_per_mtok::text as l_input,
               long_output_usd_micros_per_mtok::text as l_output, long_cache_read_usd_micros_per_mtok::text as l_cache_read,
               long_cache_write_5m_usd_micros_per_mtok::text as l_cache_write_5m, long_cache_write_1h_usd_micros_per_mtok::text as l_cache_write_1h
          from liame.ai_model_price
         where provider = ${rota?.provider ?? FORNECEDOR_DAS_IMAGENS} ${rota ? sql`and model = ${rota.model}` : sql``}
           and valid_from <= (now() at time zone 'UTC')::date
         order by provider, model, valid_from desc`)
    ).rows.filter((p) => this.modelos.atendeARegiao(p.provider, p.model));
    const candidatos = precos.map((p) => ({ preco: precoDaLinha(p), geo: this.modelos.geo(p.provider, p.model) ?? ('global' as const) }));
    const usd = estimativaDaLeitura(candidatos, rota?.max_output_tokens ?? SAIDA_PADRAO_DO_ESTILO);
    return usd === null ? null : { usdMicros: usd, base: rota ? 'rota' : 'tabela' };
  }

  /** A descrição como a tela mostra: cada item com os posts que ele cita (o endereço no Instagram e o dia). */
  private async descricaoNaTela(brandId: string, d: DescricaoDoEstilo, miniaturas: number): Promise<ContentStyleDescription> {
    const ids = [...new Set([...d.style, ...d.themes, d.captions_tone, d.brand_way].flatMap((x) => x.media))];
    const posts = ids.length
      ? (
          await currentTx().execute<{ id: string; permalink: string | null; published_at: Date | string }>(sql`
            select distinct on (m.media_id) m.media_id as id, m.permalink, m.published_at
              from liame.instagram_media m
             where m.brand_id = ${brandId} and m.media_id in ${ids}
             order by m.media_id, m.published_at desc`)
        ).rows
      : [];
    const porId = new Map(posts.map((p) => [p.id, p]));
    // Só o endereço do Instagram vira link na tela (o post que saiu da conta fica sem link).
    const doInstagram = (u: string | null) => (u?.startsWith('https://www.instagram.com/') ? u : null);
    const citados = (media: readonly string[]) =>
      media.map((id) => {
        const p = porId.get(id);
        return { id, permalink: doInstagram(p?.permalink ?? null), published_at: p ? iso(p.published_at) : null };
      });
    return {
      style: d.style.map((s) => ({ aspect: s.aspect, text: s.text, media: citados(s.media) })),
      themes: d.themes.map((t) => ({ theme: t.theme, frequency: t.frequency, text: t.text, media: citados(t.media) })),
      captions_tone: { text: d.captions_tone.text, media: citados(d.captions_tone.media) },
      brand_way: { text: d.brand_way.text, media: citados(d.brand_way.media) },
      miniatures: miniaturas,
    };
  }

  /** A descrição do estilo da marca, como a tela mostra (P48, estados 8 a 10). */
  async ver(auth: AuthContext, brandId: string, agora = new Date()): Promise<ContentStyleResponse> {
    const marca = await this.marca(brandId);
    const tx = currentTx();
    let disponivel = 'disponivel';
    if (!(await this.ligadaAFuncao(auth, brandId))) disponivel = 'desligado_pela_liame';
    else {
      const contas = await tx.execute<{ n: number }>(sql`
        select count(*)::int as n from liame.connected_account a where a.brand_id = ${brandId} and a.provider = ${PROVEDOR_INSTAGRAM} and ${contaConectada('a')}`);
      const n = Number(contas.rows[0]?.n ?? 0);
      if (n === 0) disponivel = 'sem_conta';
      else if (n > 1) disponivel = 'duas_contas';
    }
    const l = await this.linha(brandId);
    const estimativa = await this.estimativa();
    const desde = new Date(agora.getTime() - DIAS_DO_PRECO_MEDIDO * 86_400_000).toISOString();
    // O preço medido: a média das leituras desta empresa que entregaram a descrição (V88: `answered`).
    const medido = (
      await tx.execute<{ media: string | null; n: number }>(sql`
        select round(avg(u.cost_usd_micros))::bigint::text as media, count(*)::int as n
          from liame.ai_usage u
         where u.tenant_id = ${marca.tenantId} and u.task = ${TAREFA_ESTILO_DAS_MINIATURAS} and u.answered and u.occurred_at >= ${desde}::timestamptz`)
    ).rows[0];
    const lida = l?.description ? DescricaoDoEstilo.safeParse(l.description) : null;
    if (lida && !lida.success) logger.warn(`marca ${brandId}: a descrição guardada não passa no contrato; a tela fica sem ela`);
    const miniaturas = Array.isArray(l?.media) ? l.media.length : 0;
    const pedidaEm = l?.asked_at ? new Date(l.asked_at) : null;
    const libera = lerDeNovoLiberaEm(pedidaEm);
    return {
      brand_id: brandId,
      availability: { status: disponivel },
      enabled: l?.enabled ?? false,
      situation: l?.status ?? 'desligada',
      reason: l?.reason ?? null,
      next_at: iso(l?.next_at ?? null),
      read_again_from: libera && !podeLerDeNovo(pedidaEm, agora) ? libera.toISOString() : null,
      can_edit: auth.permissions.has('dossie.editar'),
      estimate: estimativa ? { usd_micros: estimativa.usdMicros.toString(), basis: estimativa.base } : null,
      measured: medido?.media && Number(medido.n) > 0 ? { usd_micros: medido.media, readings: Number(medido.n) } : null,
      last_reading: l?.cost_usd_micros !== null && l?.cost_usd_micros !== undefined && l.cost_at ? { cost_usd_micros: l.cost_usd_micros, at: iso(l.cost_at)! } : null,
      description: lida?.success ? await this.descricaoNaTela(brandId, lida.data, miniaturas) : null,
      described_at: lida?.success ? iso(l?.described_at ?? null) : null,
      enabled_at: iso(l?.enabled_at ?? null),
      enabled_by: l?.enabled_by ? { id: l.enabled_by, name: l.enabled_by_name ?? '' } : null,
      generated_at: agora.toISOString(),
    };
  }

  /**
   * Ligar a descrição na marca (D-PC-33): a leitura vai para a fila agora, ou, se a última leitura pedida foi há menos de
   * uma semana (ligou, desligou e ligou de novo), quando a semana fecha. A auditoria guarda o preço que a pessoa viu e o
   * que o servidor calcula agora. Já ligada, nada muda.
   */
  async ligar(auth: AuthContext, body: EnableContentStyleRequest, agora = new Date()): Promise<ContentStyleResponse> {
    const marca = await this.marca(body.brand_id);
    if (!(await this.ligadaAFuncao(auth, body.brand_id))) {
      throw new AppProblem(409, 'funcao-desligada', 'Função desligada', 'O plano de conteúdo ainda não está ligado para esta empresa.');
    }
    const tx = currentTx();
    // A linha da marca nasce desligada (uma por marca) e é travada: duas pessoas ligando ao mesmo tempo fazem uma leitura.
    await tx.execute(sql`
      insert into liame.instagram_style_description (brand_id, tenant_id) values (${body.brand_id}, ${marca.tenantId})
      on conflict (brand_id) do nothing`);
    const l = (await this.linha(body.brand_id, true))!;
    const estimativa = await this.estimativa();
    if (l.enabled) {
      auditDetail({ resourceId: body.brand_id, after: { brand_id: body.brand_id, enabled: true }, reason: 'já estava ligada: nada mudou' });
      return this.ver(auth, body.brand_id, agora);
    }
    const leitura = leituraAoLigar(l.asked_at ? new Date(l.asked_at) : null, agora);
    await tx.execute(sql`
      update liame.instagram_style_description
         set enabled = true, enabled_at = ${agora.toISOString()}::timestamptz, enabled_by = ${auth.userId}, status = 'na_fila', reason = null,
             next_at = ${leitura.toISOString()}::timestamptz, reserved_at = null, attempts = 0, asked_at = ${leitura.toISOString()}::timestamptz,
             requested_by = ${auth.userId}, updated_at = ${agora.toISOString()}::timestamptz
       where brand_id = ${body.brand_id}`);
    auditDetail({
      resourceId: body.brand_id,
      after: {
        brand_id: body.brand_id,
        enabled: true,
        reading_at: leitura.toISOString(),
        seen_estimate_usd_micros: body.seen_estimate_usd_micros,
        estimate_usd_micros: estimativa?.usdMicros.toString() ?? null,
        estimate_basis: estimativa?.base ?? null,
      },
    });
    return this.ver(auth, body.brand_id, agora);
  }

  /**
   * Desligar (D-PC-33): a descrição e as miniaturas lidas saem, e a identidade proposta pendente que trazia as observações
   * da IA é trocada (a próxima leitura da identidade a refaz sem elas). O que já foi confirmado em Minha marca fica. A hora
   * da última leitura pedida e o custo ficam (a regra da semana e o preço). Já desligada, nada muda.
   */
  async desligar(auth: AuthContext, brandId: string, agora = new Date()): Promise<ContentStyleResponse> {
    await this.marca(brandId);
    const tx = currentTx();
    const l = await this.linha(brandId, true);
    if (!l?.enabled) {
      auditDetail({ resourceId: brandId, after: { brand_id: brandId, enabled: false }, reason: 'já estava desligada: nada mudou' });
      return this.ver(auth, brandId, agora);
    }
    await tx.execute(sql`
      update liame.instagram_style_description
         set enabled = false, enabled_at = null, enabled_by = null, status = 'desligada', reason = null, next_at = null, reserved_at = null,
             attempts = 0, requested_by = null, description = null, described_at = null, media = null, updated_at = ${agora.toISOString()}::timestamptz
       where brand_id = ${brandId}`);
    const trocadas = await tx.execute(sql`
      update liame.brand_dossier_suggestion
         set status = 'substituida', updated_at = now()
       where brand_id = ${brandId} and section = 'identidade_visual' and source = 'sistema' and status = 'pendente'
         and coalesce(proposal->>'notes', '') <> ''`);
    auditDetail({
      resourceId: brandId,
      before: { status: l.status, described_at: iso(l.described_at) },
      after: { brand_id: brandId, enabled: false, proposals_replaced: trocadas.rowCount ?? 0 },
    });
    return this.ver(auth, brandId, agora);
  }

  /** "Ler de novo" (D-PC-33): uma vez por semana, contada da última leitura pedida; antes, a recusa diz quando libera. */
  async lerDeNovo(auth: AuthContext, brandId: string, agora = new Date()): Promise<ContentStyleResponse> {
    const marca = await this.marca(brandId);
    if (!(await this.ligadaAFuncao(auth, brandId))) {
      throw new AppProblem(409, 'funcao-desligada', 'Função desligada', 'O plano de conteúdo ainda não está ligado para esta empresa.');
    }
    const l = await this.linha(brandId, true);
    if (!l?.enabled) throw new AppProblem(409, 'descricao-desligada', 'A descrição com IA está desligada', 'Ligue a descrição com IA para ler as miniaturas.');
    if (l.status !== 'pronta' && l.status !== 'falhou') {
      throw new AppProblem(409, 'leitura-em-andamento', 'A leitura já está a caminho', 'As miniaturas já vão ser lidas: não precisa pedir de novo.');
    }
    const pedidaEm = l.asked_at ? new Date(l.asked_at) : null;
    if (!podeLerDeNovo(pedidaEm, agora)) {
      const libera = lerDeNovoLiberaEm(pedidaEm)!;
      throw new AppProblem(409, 'ler-de-novo-depois', '"Ler de novo" vale uma vez por semana', `Dá para pedir de novo a partir de ${diaEHora(libera, await this.fuso(marca.tenantId))}.`);
    }
    await currentTx().execute(sql`
      update liame.instagram_style_description
         set status = 'na_fila', reason = null, next_at = ${agora.toISOString()}::timestamptz, reserved_at = null, attempts = 0,
             asked_at = ${agora.toISOString()}::timestamptz, requested_by = ${auth.userId}, updated_at = ${agora.toISOString()}::timestamptz
       where brand_id = ${brandId}`);
    auditDetail({ resourceId: brandId, after: { brand_id: brandId, asked_at: agora.toISOString() } });
    return this.ver(auth, brandId, agora);
  }
}

/**
 * As observações de estilo que a IA escreveu para a identidade proposta da marca (PC2, parte 4): com a descrição ligada
 * e pronta, as observações tiradas dela (até 600); senão, vazio, e a proposta segue sem observações, como o código a
 * faz. Lida pela identidade visual (`marca.service.ts`), na transação da requisição, com a função conferida por quem chama.
 */
export async function observacoesDaIa(brandId: string): Promise<{ notas: string; descritaEm: string | null; miniaturas: number }> {
  const r = await currentTx().execute<{ description: unknown; described_at: Date | string | null; media: unknown }>(sql`
    select description, described_at, media from liame.instagram_style_description where brand_id = ${brandId} and enabled and description is not null`);
  const l = r.rows[0];
  const lida = l ? DescricaoDoEstilo.safeParse(l.description) : null;
  if (!l || !lida?.success) return { notas: '', descritaEm: null, miniaturas: 0 };
  return { notas: observacoesDoEstilo(lida.data), descritaEm: iso(l.described_at), miniaturas: Array.isArray(l.media) ? l.media.length : 0 };
}
