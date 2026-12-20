import { createHash } from 'node:crypto';
import {
  type BrandPhotoRequest,
  type CampaignSuggestion,
  type ContentDatesResponse,
  type ContentPlanAdjustment,
  type ContentPlanCampaignsSummary,
  type ContentPlanGoalProgress,
  type ContentPlanReportEntry,
  CONTENT_PLAN_GOAL_SITUATIONS,
} from '@liame/contracts';
import {
  type AvisoDoMarketing,
  type BlocoAgenda,
  type BlocoCampanhas,
  type BlocoDesempenho,
  type BlocoMaterial,
  type BlocoPlano,
  type BlocosDoResumo,
  type BlocoSugestoes,
  type BlocoVendas,
  FORMATO_DA_CHAVE,
  FORMATO_DO_RESUMO,
  type FormatoDoResumo,
  motivoDoTexto,
  type ResumoMarketingRegem,
  type TipoDoAviso,
} from '../connectors/regem/resumo-marketing.js';
import { diaNoFuso, instanteLocal, segundaDaSemana, somarDias } from './pecas.js';
import { soDigitos } from '../connectors/validacao.js';

// O resumo do marketing para o Mister do Regem (plano de conteúdo, PC10; §9 de `docs/plano-conteudo.md`): os blocos A a I
// montados por código, nunca pela IA, a partir do que as telas do Liame já mostram (a mesma função, V74). Este arquivo é a
// parte pura: o que cada bloco leva, a régua do texto que sai (a do Regem), a agenda dos envios no fuso da loja e as chaves
// dos avisos. Quem lê o banco é `resumo-mister-leitura.ts`; quem guarda a fila e manda, a rotina do worker.
//
// O que fica de fora até haver o número numa tela do Liame (dito, nunca inventado):
//   - no B (o desempenho), as visitas ao perfil: a métrica da conta (`profile_views`) foi descontinuada pela Meta em
//     08/01/2025 (base §20.2) e os toques no perfil (`profile_links_taps`) não são visitas; vai nulo, com o motivo na fila
//     (`missing`). Os seguidores ganhos vêm da série da região (`seguidores-da-conta.ts`), ou nulo sem ela;
//   - E (o objetivo): sem a meta no plano, ou antes de haver o realizado na tela do plano (`goal_progress`, a conta de
//     `meta-do-plano.ts`), o bloco não vai, com o motivo na fila;
//   - no C, o produto destacado antes e durante; no G, a sugestão do que fazer em cada data.

/** A função da distribuição que libera o envio (desligada; o dono liga). O plano de conteúdo também precisa estar ligado. */
export const FLAG_DO_RESUMO_MISTER = 'resumo_mister';
/** A hora dos envios, no fuso da loja (P49: "o primeiro resumo chega na segunda às 07:00"). */
export const HORA_DO_RESUMO = '07:00';
/** A aprovação "vencendo": a peça que espera aprovação e sai em até 24 horas. */
export const HORAS_DA_APROVACAO_VENCENDO = 24;
/** A publicação que falhou fica avisada por 3 dias depois do dia do item; depois, o aviso fecha. */
export const DIAS_DO_AVISO_DA_FALHA = 3;

export type Periodo = { de: string; ate: string };

// ---------------------------------------------------------------- a régua do que sai

/** O formato do Liame no nome do Regem (`story` lá é `stories`); outro, nulo. */
export function formatoNoRegem(formato: string | null | undefined): FormatoDoResumo | null {
  switch (formato) {
    case 'foto':
    case 'carrossel':
    case 'reels':
    case 'video':
      return formato;
    case 'story':
    case 'stories':
      return 'stories';
    default:
      return null;
  }
}

/** Micros (1 real = 1.000.000) em centavos inteiros; nulo continua nulo e o negativo vira zero (o Regem pede de 0 em diante). */
export function centavosDe(micros: number | bigint | string | null | undefined): number | null {
  if (micros === null || micros === undefined) return null;
  const n = Number(micros);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.round(n / 10_000));
}

/** O texto é uma palavra-chave do Regem (minúsculas e `_`, até 40): o código curto, com o teto da expressão. */
const ehChave = (v: string): boolean => FORMATO_DA_CHAVE.test(v);
/** A situação da meta: na resposta do detalhe é texto (a lista cresce, V23); o bloco E do Regem só aceita as três de hoje. */
const SITUACOES_DA_META: readonly string[] = CONTENT_PLAN_GOAL_SITUATIONS;
const ehSituacaoDaMeta = (v: string): v is (typeof CONTENT_PLAN_GOAL_SITUATIONS)[number] => SITUACOES_DA_META.includes(v);

/** Arredonda para até `casas` casas (o Regem aceita até 4). */
export const arredondar = (n: number, casas = 1): number => {
  const f = 10 ** casas;
  return Math.round(n * f) / f;
};

const CONTROLE_OU_ESPACO = /[\p{Cc}\p{Zl}\p{Zp}\s]+/gu;

/**
 * O texto que pode ir ao Regem: espaços juntados, cortado no teto (na palavra, com reticências) e conferido pela régua do
 * Regem (`motivoDoTexto`). O que não passa (telefone, e-mail, @, endereço da internet, chave) volta nulo: quem chama usa a
 * frase do código no lugar, nunca o texto torto.
 */
export function textoParaORegem(v: string | null | undefined, max: number): string | null {
  const bruto = typeof v === 'string' ? v : '';
  let t = bruto.replace(CONTROLE_OU_ESPACO, ' ').trim();
  if (!t) return null;
  if (t.length > max) {
    const corte = t.slice(0, max - 1);
    const espaco = corte.lastIndexOf(' ');
    t = `${(espaco > max * 0.6 ? corte.slice(0, espaco) : corte).trimEnd()}…`;
  }
  return motivoDoTexto(t, max) === null ? t : null;
}

/** "25/11" de um dia AAAA-MM-DD. */
export const diaCurto = (dia: string): string => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;

/**
 * Os links para as telas do Liame (D-PC-47): só com o app em `https` (o Regem só aceita os do endereço do Liame); fora
 * disso (desenvolvimento), o link vai nulo e o resto segue.
 */
export function linksDoLiame(appUrl: string): (caminho: string) => string | null {
  let origem: string | null = null;
  try {
    const u = new URL(appUrl);
    if (u.protocol === 'https:' && !u.username && !u.password) origem = u.origin;
  } catch {
    origem = null;
  }
  return (caminho) => (origem ? `${origem}${caminho}` : null);
}

// ---------------------------------------------------------------- a agenda dos envios (no fuso da loja)

export type ResumosDevidos = { semana: Periodo | null; dia: Periodo | null };

/**
 * O que está devido agora, no fuso da loja: na segunda, das 07:00 até o fim do dia, o resumo da semana anterior (de segunda
 * a domingo, a referência é a segunda); nos outros dias, a partir das 07:00, a atualização do dia, da segunda da semana de
 * ontem até ontem (a referência é ontem). Antes das 07:00, nada (P49).
 */
export function resumosDevidos(agora: Date, fuso: string): ResumosDevidos {
  const hoje = diaNoFuso(agora, fuso);
  if (agora.getTime() < instanteLocal(hoje, HORA_DO_RESUMO, fuso).getTime()) return { semana: null, dia: null };
  if (segundaDaSemana(hoje) === hoje) {
    const de = somarDias(hoje, -7);
    return { semana: { de, ate: somarDias(de, 6) }, dia: null };
  }
  const ontem = somarDias(hoje, -1);
  return { semana: null, dia: { de: segundaDaSemana(ontem), ate: ontem } };
}

/** O resumo de um corpo (sha256), para reconhecer o mesmo conteúdo. A ordem das chaves é a da montagem, sempre a mesma. */
export const resumoDoCorpo = (v: unknown): string => createHash('sha256').update(JSON.stringify(v), 'utf8').digest('hex');

// ---------------------------------------------------------------- A · o plano em andamento

export type ItemDoPlanoLido = { id: string; day: string; time: string; format: string; status: string };
export type PecaLida = { item_id: string; status: string; request_status: string | null; publish_at: string | null };
export type PlanoLido = { id: string; objective: string; from: string; to: string; fuso: string; itens: ItemDoPlanoLido[]; pecas: PecaLida[] };

const publicada = (p: PecaLida | undefined) => p?.request_status === 'executada';
const falhou = (p: PecaLida | undefined) => p?.request_status === 'falhou' || p?.status === 'falhou' || p?.status === 'barrada';

/**
 * O bloco A, dos itens do calendário e das peças (as telas Calendário de conteúdo e Peças da semana): por formato, o que o
 * período planejou (os itens que valem: o tirado sai), o que saiu (o pedido executado), o que falhou (o pedido que falhou,
 * a peça barrada ou que falhou) e o que atrasou (a hora passou sem sair nem falhar: esperando a aprovação, a foto, vencido);
 * o que espera aprovação agora, com o prazo (a hora da primeira que sai); e os próximos 7 dias do calendário.
 */
export function blocoPlano(p: PlanoLido, periodo: Periodo, agora: Date, link: string | null): BlocoPlano | null {
  if (!ehChave(p.objective)) return null;
  const vale = p.itens.filter((i) => i.status !== 'tirado');
  const pecas = new Map(p.pecas.map((x) => [x.item_id, x]));
  const porFormato = new Map<FormatoDoResumo, { planejados: number; publicados: number; atrasados: number; falharam: number }>();
  for (const i of vale) {
    if (i.day < periodo.de || i.day > periodo.ate) continue;
    const formato = formatoNoRegem(i.format);
    if (!formato) continue;
    const c = porFormato.get(formato) ?? { planejados: 0, publicados: 0, atrasados: 0, falharam: 0 };
    const peca = pecas.get(i.id);
    c.planejados++;
    if (publicada(peca)) c.publicados++;
    else if (falhou(peca)) c.falharam++;
    else if (instanteLocal(i.day, i.time, p.fuso).getTime() <= agora.getTime()) c.atrasados++;
    porFormato.set(formato, c);
  }
  const doPlano = new Set(vale.map((i) => i.id));
  const esperando = p.pecas.filter((x) => doPlano.has(x.item_id) && x.request_status === 'aguardando_aprovacao');
  const prazos = esperando.map((x) => (x.publish_at ? Date.parse(x.publish_at) : Number.NaN)).filter((n) => Number.isFinite(n));
  const hoje = diaNoFuso(agora, p.fuso);
  const ate = somarDias(hoje, 6);
  const proximos = new Map<string, { dia: string; formato: FormatoDoResumo; quantidade: number }>();
  for (const i of vale) {
    const formato = formatoNoRegem(i.format);
    if (!formato || i.day < hoje || i.day > ate) continue;
    const chave = `${i.day}|${formato}`;
    const atual = proximos.get(chave) ?? { dia: i.day, formato, quantidade: 0 };
    atual.quantidade++;
    proximos.set(chave, atual);
  }
  return {
    objetivo: p.objective,
    inicio: p.from,
    fim: p.to,
    formatos: [...porFormato.entries()].map(([formato, c]) => ({ formato, ...c })),
    aguardando_aprovacao: { quantidade: esperando.length, prazo: prazos.length ? new Date(Math.min(...prazos)).toISOString() : null },
    proximos_7_dias: [...proximos.values()].sort((a, b) => (a.dia === b.dia ? a.formato.localeCompare(b.formato) : a.dia.localeCompare(b.dia))).slice(0, 70),
    link,
  };
}

// ---------------------------------------------------------------- B · o desempenho do conteúdo

/** A medida que dá o número do item: a de 7 dias, se feita; senão, a de 48 horas; o Story, a de antes de 24 horas. */
export function medidaDoItem(e: Pick<ContentPlanReportEntry, 'measures'>): ContentPlanReportEntry['measures'][number] | null {
  for (const span of ['7d', '48h', '24h']) {
    const m = e.measures.find((x) => x.span === span && x.status === 'feito' && x.numbers);
    if (m) return m;
  }
  return null;
}

/** O que a conta do Instagram dá ao bloco B: os seguidores ganhos no período (`seguidores-da-conta.ts`), ou nulo sem a série. */
export type ContaDoPerfil = { seguidores_ganhos: number | null };

/** Por que as visitas ao perfil vão nulas: a métrica da conta saiu da Graph API em 08/01/2025 (base §20.2). */
export const SEM_VISITAS_AO_PERFIL = 'metrica_de_visitas_descontinuada_pela_meta';
/** Por que os seguidores ganhos vão nulos: falta a leitura da série num dos dois dias (a função da região, a conta). */
export const SEM_SEGUIDORES_GANHOS = 'sem_a_serie_dos_seguidores';

/**
 * O bloco B, do relatório da semana do plano (a tela do resultado de cada item, PC8): por formato, os números da medida de
 * cada item que saiu no período; os 3 melhores ("acima da conta", a maior diferença) e os 3 piores ("abaixo da conta", a
 * menor). O Regem pede também os seguidores ganhos e as visitas ao perfil, e aceita nulo nos dois ("ainda não medido"):
 * o bloco vai com o que existe. As visitas vão SEMPRE nulas: a Meta não dá mais a métrica da conta, e os toques no perfil
 * (o que a região lê) são outra coisa; os seguidores, da série da região. Cada nulo leva o motivo (`faltam`, na fila).
 */
export function blocoDesempenho(
  entradas: readonly ContentPlanReportEntry[],
  periodo: Periodo,
  fuso: string,
  conta: ContaDoPerfil,
  link: string | null,
): { bloco: BlocoDesempenho; faltam: Record<string, string> } {
  const faltam: Record<string, string> = { 'desempenho.visitas_perfil': SEM_VISITAS_AO_PERFIL };
  if (conta.seguidores_ganhos === null) faltam['desempenho.seguidores_ganhos'] = SEM_SEGUIDORES_GANHOS;
  const doPeriodo = entradas.filter((e) => e.day >= periodo.de && e.day <= periodo.ate);
  const porFormato = new Map<FormatoDoResumo, { posts: number; alcance: number; visualizacoes: number; envios: number; salvos: number; comentarios: number }>();
  const postDe = (e: ContentPlanReportEntry) => {
    const m = medidaDoItem(e);
    const formato = formatoNoRegem(e.format);
    if (!m?.numbers || !formato) return null;
    return {
      formato,
      publicado_em: instanteLocal(e.day, e.time, fuso).toISOString(),
      alcance: m.numbers.reach ?? 0,
      envios: m.numbers.shares ?? 0,
      salvos: m.numbers.saves ?? 0,
      diferenca: m.diff_pct ?? 0,
      link,
    };
  };
  for (const e of doPeriodo) {
    const m = medidaDoItem(e);
    const formato = formatoNoRegem(e.format);
    if (!m?.numbers || !formato) continue;
    const c = porFormato.get(formato) ?? { posts: 0, alcance: 0, visualizacoes: 0, envios: 0, salvos: 0, comentarios: 0 };
    c.posts++;
    c.alcance += m.numbers.reach ?? 0;
    c.visualizacoes += m.numbers.views ?? 0;
    c.envios += m.numbers.shares ?? 0;
    c.salvos += m.numbers.saves ?? 0;
    c.comentarios += m.numbers.comments ?? 0;
    porFormato.set(formato, c);
  }
  const ordenados = (veredito: string, sinal: 1 | -1) =>
    doPeriodo
      .filter((e) => e.verdict === veredito)
      .map(postDe)
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => sinal * (b.diferenca - a.diferenca))
      .slice(0, 3)
      .map(({ diferenca: _d, ...resto }) => resto);
  return {
    bloco: {
      formatos: [...porFormato.entries()].map(([formato, c]) => ({ formato, ...c, alcance_medio: c.posts ? arredondar(c.alcance / c.posts) : 0 })),
      seguidores_ganhos: conta.seguidores_ganhos,
      visitas_perfil: null,
      melhores: ordenados('acima', 1),
      piores: ordenados('abaixo', -1),
      comparacao: null,
    },
    faltam,
  };
}

// ---------------------------------------------------------------- C · o que virou venda

/**
 * O bloco C: os pedidos e a receita que os posts do plano trouxeram pelo link (a conta de Resultados e da medida do plano,
 * `pedidosDosPosts`) e os usos dos cupons do plano (o cupom exclusivo das campanhas do plano, como o cartão mostra). O
 * produto destacado antes e durante fica de fora (nenhuma tela do Liame mostra esse número).
 */
export function blocoVendas(pedidos: { orders: number; revenue_micros: bigint | number }, cupons: ContentPlanCampaignsSummary | null): BlocoVendas {
  const usos = (cupons?.items ?? []).reduce((s, c) => s + (c.coupon?.uses ?? 0), 0);
  return { pedidos: pedidos.orders, receita_centavos: centavosDe(pedidos.revenue_micros) ?? 0, cupons_usados: usos, produto_destacado: null };
}

// ---------------------------------------------------------------- D · as campanhas

/** A situação do ritmo da semana, como o cartão a diz: no ritmo, com avisos ou sem campanha no ritmo. */
export function ritmoDaSemana(r: ContentPlanCampaignsSummary['rhythm']): string | null {
  if (!r) return null;
  if (r.warnings > 0) return 'com_avisos';
  return r.in_rhythm > 0 ? 'no_ritmo' : 'fora_do_ritmo';
}

/**
 * O bloco D, das campanhas do plano (o cartão "As campanhas do plano", D-PC-64: "os mesmos números vão ao Mister"): a verba
 * gasta e a planejada, os pedidos e a receita das campanhas de pedidos, o custo por pedido, o retorno no caixa e o ritmo da
 * semana; cada campanha com os números dela. A campanha de alcance ou de seguidores não tem pedido atribuído (D-RG-52): ela
 * conta na verba do total e fica fora da lista (o Regem pede os pedidos de cada uma, e zero não é "não medido").
 */
export function blocoCampanhas(c: ContentPlanCampaignsSummary, link: string | null): BlocoCampanhas | null {
  if (!c.totals || !c.items) return null;
  const itens = c.items
    .filter((i) => i.orders !== null && i.revenue_micros !== null)
    .slice(0, 20)
    .map((i, n) => ({
      nome: textoParaORegem(i.name, 80) ?? `Campanha ${n + 1} do plano`,
      origem: i.origin_kind === 'post' ? ('post' as const) : ('plano' as const),
      inicio: i.starts_on ?? i.requested_at.slice(0, 10),
      fim: i.ends_on,
      verba_gasta_centavos: centavosDe(i.spend_micros) ?? 0,
      verba_planejada_centavos: centavosDe(i.planned_micros) ?? 0,
      pedidos: i.orders ?? 0,
      receita_centavos: centavosDe(i.revenue_micros) ?? 0,
      situacao: ehChave(i.situation) ? i.situation : 'outra',
      link,
    }));
  return {
    verba_gasta_centavos: centavosDe(c.totals.spend_micros) ?? 0,
    verba_planejada_centavos: centavosDe(c.totals.planned_micros) ?? 0,
    pedidos: c.totals.orders,
    receita_centavos: centavosDe(c.totals.revenue_micros) ?? 0,
    custo_por_pedido_centavos: centavosDe(c.totals.cost_per_order_micros),
    retorno: c.totals.return === null ? null : arredondar(Number(c.totals.return), 2),
    ritmo: ritmoDaSemana(c.rhythm),
    itens,
  };
}

// ---------------------------------------------------------------- E · o objetivo

/** O plano do período não tem meta (o pedido de antes da meta por código, D-PC-15, ou sem ela). */
export const SEM_META_NO_PLANO = 'sem_meta_no_plano';

/**
 * O bloco E: a meta do plano e o realizado como a tela do plano mostra (`goal_progress` do detalhe, a conta de
 * `meta-do-plano.ts`, V74). Sem número (antes do primeiro dia completo, sem a conta, sem a série), o bloco não vai, com o
 * motivo da conta.
 */
export function blocoObjetivo(progresso: ContentPlanGoalProgress | null | undefined): { bloco: NonNullable<BlocosDoResumo['objetivo']> | null; motivo: string | null } {
  if (!progresso) return { bloco: null, motivo: SEM_META_NO_PLANO };
  if (progresso.realized === null || progresso.situation === null) return { bloco: null, motivo: progresso.reason ?? 'sem_realizado' };
  if (!ehChave(progresso.metric)) return { bloco: null, motivo: 'metrica_fora_do_formato' };
  if (!ehSituacaoDaMeta(progresso.situation)) return { bloco: null, motivo: 'situacao_fora_do_formato' };
  return { bloco: { metrica: progresso.metric, meta: arredondar(progresso.target, 4), realizado: arredondar(progresso.realized, 4), situacao: progresso.situation }, motivo: null };
}

// ---------------------------------------------------------------- F · o material

export type MaterialLido = { fotos_novas: number; videos_novos: number; itens_parados: number; a_produzir: readonly BrandPhotoRequest[] };

/** O bloco F: o que entrou em Fotos no período, as peças paradas esperando a mídia e a lista "A produzir" de Fotos. */
export function blocoMaterial(m: MaterialLido, link: string | null): BlocoMaterial {
  const a_produzir = m.a_produzir.slice(0, 30).flatMap((p) => {
    const formato = formatoNoRegem(p.item.format) ?? (p.media === 'video' ? 'reels' : 'foto');
    return [{ nome: textoParaORegem(p.what, 80) ?? `Mídia para o post de ${diaCurto(p.item.day)}`, formato, produto_id: null }];
  });
  return { fotos_novas: m.fotos_novas, videos_novos: m.videos_novos, itens_parados: m.itens_parados, a_produzir, link };
}

// ---------------------------------------------------------------- G · o que vem aí

const EVENTOS = new Set(['jogo', 'estreia', 'tv']);

/**
 * O bloco G, das datas e das tendências que a tela do plano lê (`GET /v1/content/dates`: o calendário do Liame e o Pulso)
 * nos próximos 14 dias: o jogo, a estreia e a TV são eventos; as outras datas, comemorativas; os assuntos em alta, tendência
 * do dia. O nome passa pela régua do Regem (o que não passa fica de fora); a sugestão do que fazer não é calculada.
 */
export function blocoAgenda(d: Pick<ContentDatesResponse, 'dates' | 'trends'>, hoje: string): BlocoAgenda {
  const itens: BlocoAgenda['itens'] = [];
  for (const x of [...d.dates].sort((a, b) => a.day.localeCompare(b.day))) {
    const nome = textoParaORegem(x.name, 80);
    if (nome) itens.push({ data: x.day, tipo: EVENTOS.has(x.kind) ? 'evento' : 'data_comemorativa', nome, sugestao: null });
  }
  for (const t of d.trends) {
    const nome = textoParaORegem(t.title, 80);
    if (nome) itens.push({ data: hoje, tipo: 'tendencia', nome, sugestao: null });
  }
  return { itens: itens.slice(0, 30) };
}

// ---------------------------------------------------------------- H · as sugestões

const ACAO_DA_REGRA: Record<string, 'continuar' | 'ajustar' | 'mudar'> = { formato_abaixo: 'mudar', hora_que_rendeu: 'ajustar', tema_que_foi_bem: 'continuar' };
const TEXTO_DA_REGRA: Record<string, string> = {
  formato_abaixo: 'Dar menos espaço ao formato que ficou abaixo da conta',
  hora_que_rendeu: 'Pôr mais posts na hora que rendeu mais',
  tema_que_foi_bem: 'Repetir o tema que foi bem, com outra foto',
};

/**
 * O bloco H: as regras do "o que mudar" (§7.5) do ajuste da semana que espera a decisão, cada uma com as mudanças e os
 * números que a decidiram, e as sugestões de campanha abertas (PC9), cada uma com o número do porquê; o link é o da tela
 * do Liame onde se decide (D-PC-47: o Mister não aprova nada, D-PC-14).
 */
export function blocoSugestoes(
  ajuste: ContentPlanAdjustment | null,
  sugestoes: readonly CampaignSuggestion[],
  links: { ajuste: string | null; sugestoes: string | null },
): BlocoSugestoes {
  const itens: BlocoSugestoes['itens'] = [];
  if (ajuste && ajuste.status === 'proposto') {
    for (const r of ajuste.rules) {
      if (r.changes <= 0 || !ACAO_DA_REGRA[r.rule]) continue;
      const numeros: { chave: string; valor: number }[] = [{ chave: 'mudancas', valor: r.changes }, { chave: 'itens_medidos', valor: ajuste.basis.measured_items }];
      if (r.rule === 'tema_que_foi_bem' && ajuste.basis.winner) numeros.push({ chave: 'diferenca_pct', valor: arredondar(ajuste.basis.winner.diff_pct) });
      if (r.rule === 'hora_que_rendeu') {
        const melhor = [...ajuste.basis.bands].sort((a, b) => b.diff_pct - a.diff_pct)[0];
        if (melhor) numeros.push({ chave: 'diferenca_pct', valor: arredondar(melhor.diff_pct) });
      }
      if (r.rule === 'formato_abaixo') {
        const abaixo = ajuste.basis.formats.filter((f) => f.below_3_weeks).length;
        numeros.push({ chave: 'formatos_abaixo', valor: abaixo });
      }
      itens.push({
        acao: ACAO_DA_REGRA[r.rule]!,
        texto: `${TEXTO_DA_REGRA[r.rule]}: ${r.changes} ${r.changes === 1 ? 'mudança' : 'mudanças'} no ajuste da semana.`,
        porque: textoParaORegem(r.note, 300) ?? 'O ajuste da semana diz o número de cada mudança no Liame.',
        numeros: numeros.slice(0, 6),
        link: links.ajuste,
      });
    }
  }
  for (const s of sugestoes) {
    if (itens.length >= 10) break;
    const total = s.proposal ? s.proposal.total_micros / 1_000_000 : null;
    const dias = s.proposal?.days ?? null;
    const verba = total !== null && dias !== null ? ` com R$ ${total.toFixed(2).replace('.', ',')} em ${dias} ${dias === 1 ? 'dia' : 'dias'}` : '';
    const texto =
      s.kind === 'cardapio'
        ? `Fazer o post de ${textoParaORegem(s.product?.name, 60) ?? 'um produto do cardápio'} antes de anunciar.`
        : s.kind === 'destaque'
          ? `Impulsionar o melhor post do destaque${verba}.`
          : `Impulsionar o post que foi bem${verba}.`;
    const numeros: { chave: string; valor: number }[] = [];
    if (s.why.value !== null) numeros.push({ chave: s.kind === 'cardapio' ? 'posicao_no_ranking' : s.reason === 'pedidos' ? 'pedidos' : 'envios_e_salvos_por_mil', valor: arredondar(s.why.value) });
    if (s.why.orders !== null && s.reason !== 'pedidos') numeros.push({ chave: 'pedidos', valor: s.why.orders });
    if (s.why.rank !== null) numeros.push({ chave: 'posicao', valor: s.why.rank });
    if (total !== null) numeros.push({ chave: 'verba_total_reais', valor: arredondar(total, 2) });
    itens.push({
      acao: 'ajustar',
      texto: textoParaORegem(texto, 200) ?? 'Usar a sugestão de campanha do plano.',
      porque: textoParaORegem(s.why.text, 300) ?? 'A sugestão traz o número que a sustenta no Liame.',
      numeros: numeros.slice(0, 6),
      link: links.sugestoes,
    });
  }
  return { itens: itens.slice(0, 10) };
}

// ---------------------------------------------------------------- I · os avisos

/** Um aviso aberto agora, com a chave que abre e fecha (a referência do tipo `aviso`). */
export type AvisoAberto = {
  chave: string;
  tipo: TipoDoAviso;
  prazo: string | null;
  /** Só no plano acabando: o dia até quando pedir o próximo sem perder a folga das peças (D-AG-19). */
  decidir_ate?: string;
  conta: 'instagram' | 'facebook' | 'meta' | null;
  formato: FormatoDoResumo | null;
  quantidade: number | null;
  link: string | null;
};

const CONTA_DO_PROVEDOR: Record<string, 'instagram' | 'facebook' | 'meta'> = { instagram: 'instagram', facebook_page: 'facebook', meta_ads: 'meta' };

export type ContaDaMarca = { id: string; provider: string };

/**
 * Os avisos abertos da marca agora (D-PC-44): a conta do Instagram, da Página ou de anúncios da Meta desconectada (a mesma
 * regra da Atenção: o status `desconectada`); a publicação do plano que falhou (o pedido que falhou ou a peça barrada, até
 * 3 dias depois do dia do item); a aprovação vencendo (peças esperando aprovação que saem em até 24 horas); e o plano
 * acabando sem o próximo (a condição do aviso do fim do plano, 14 dias antes e com o dia de decidir: D-AG-19).
 */
export function avisosAbertos(e: {
  desconectadas: readonly ContaDaMarca[];
  plano: PlanoLido | null;
  fimDoPlano: { termina: string; decidir_ate: string } | null;
  agora: Date;
  links: { contas: string | null; plano: string | null; pecas: string | null };
}): AvisoAberto[] {
  const avisos: AvisoAberto[] = [];
  for (const c of e.desconectadas) {
    const conta = CONTA_DO_PROVEDOR[c.provider];
    if (!conta) continue;
    avisos.push({ chave: `conta-desconectada:${conta}:${c.id}`, tipo: 'conta_desconectada', prazo: null, conta, formato: null, quantidade: null, link: e.links.contas });
  }
  const p = e.plano;
  if (p) {
    const hoje = diaNoFuso(e.agora, p.fuso);
    const itens = new Map(p.itens.filter((i) => i.status !== 'tirado').map((i) => [i.id, i]));
    for (const peca of p.pecas) {
      const item = itens.get(peca.item_id);
      if (!item || !falhou(peca) || item.day < somarDias(hoje, -DIAS_DO_AVISO_DA_FALHA) || item.day > hoje) continue;
      avisos.push({ chave: `publicacao-falhou:${item.id}`, tipo: 'publicacao_falhou', prazo: null, conta: null, formato: formatoNoRegem(item.format), quantidade: 1, link: e.links.pecas });
    }
    const limite = e.agora.getTime() + HORAS_DA_APROVACAO_VENCENDO * 3_600_000;
    const vencendo = p.pecas.filter((x) => {
      if (!itens.has(x.item_id) || x.request_status !== 'aguardando_aprovacao' || !x.publish_at) return false;
      const sai = Date.parse(x.publish_at);
      return sai > e.agora.getTime() && sai <= limite;
    });
    if (vencendo.length) {
      const prazo = new Date(Math.min(...vencendo.map((x) => Date.parse(x.publish_at!)))).toISOString();
      avisos.push({ chave: `aprovacao-vencendo:${p.id}`, tipo: 'aprovacao_vencendo', prazo, conta: null, formato: null, quantidade: vencendo.length, link: e.links.pecas });
    }
    if (e.fimDoPlano) {
      // O prazo é o INSTANTE em que o plano acaba: a meia-noite que abre o dia seguinte ao último (no fuso da marca). O Regem
      // escreve o último dia (12 horas antes do prazo, no fuso da loja) e não abre o aviso antes das 9h da loja (AG0, B4).
      const prazo = instanteLocal(somarDias(e.fimDoPlano.termina, 1), '00:00', p.fuso).toISOString();
      avisos.push({ chave: `plano-acabando:${p.id}`, tipo: 'plano_acabando', prazo, decidir_ate: e.fimDoPlano.decidir_ate, conta: null, formato: null, quantidade: null, link: e.links.plano });
    }
  }
  return avisos.slice(0, 20);
}

/** O aviso no formato do Regem: aberto desde quando foi visto; fechado, com o "até". */
export function avisoNoRegem(a: AvisoAberto, desde: string, ate: string | null): AvisoDoMarketing {
  return {
    tipo: a.tipo,
    situacao: ate ? 'fechado' : 'aberto',
    desde,
    ate,
    prazo: a.prazo,
    ...(a.decidir_ate ? { decidir_ate: a.decidir_ate } : {}),
    conta: a.conta,
    formato: a.formato,
    tentativas: null,
    quantidade: a.quantidade,
    link: a.link,
  };
}

/** O que muda num aviso aberto (a quantidade, os prazos): o mesmo resumo = nada a mandar de novo. Sem o dia de decidir, a conta de antes. */
export const resumoDoAviso = (a: AvisoAberto): string =>
  resumoDoCorpo([a.tipo, a.prazo, a.conta, a.formato, a.quantidade, a.link, ...(a.decidir_ate ? [a.decidir_ate] : [])]);

/**
 * Os avisos que, depois de fechados, voltam como um caso NOVO (AG0, B5): o plano acabando fecha quando alguém pede o próximo
 * plano e volta quando esse pedido é recusado, cancelado ou falha. O Regem não reabre uma referência que o Liame já fechou (um
 * caso novo vem com referência nova — PC11c), então a volta leva o episódio seguinte da chave. A aprovação vencendo também: a
 * chave é a do plano, e o lote seguinte (ou outra peça que entra nas 24 horas depois que as primeiras foram aprovadas) é um
 * caso novo — com a chave fixa, o Mister avisava só do primeiro lote de cada plano. Os outros tipos usam sempre a chave: a
 * conta que desconecta e volta não abre e fecha um aviso no Mister a cada volta da rotina.
 */
export const AVISOS_QUE_REABREM: readonly TipoDoAviso[] = ['plano_acabando', 'aprovacao_vencendo'];

/** O episódio da referência guardada para a chave: `chave` = 0, `chave:1` = 1…; null se a referência é de outra chave. */
function episodioDa(referencia: string, chave: string): number | null {
  if (referencia === chave) return 0;
  if (!referencia.startsWith(`${chave}:`)) return null;
  const n = referencia.slice(chave.length + 1);
  // De 1 a 999999, sem zero à esquerda — dígito a dígito, sem regex (V48, ERR-049: o `regex_dos` do Semgrep barra o `.test()`
  // numa função cujo 1º parâmetro vem de fora, mesmo com a expressão segura).
  return soDigitos(n, 6) && n[0] !== '0' ? Number(n) : null;
}

/**
 * A referência com que o aviso aberto agora vai ao Regem (B5): enquanto o último episódio da chave estiver aberto, o mesmo (a
 * mesma referência, nada de novo no Mister); se ele já fechou, o seguinte — `chave`, `chave:1`, `chave:2`… —, um por volta do
 * caso, nunca um a cada leitura. Sem nada guardado, a própria chave.
 */
export function referenciaDoAviso(a: Pick<AvisoAberto, 'chave' | 'tipo'>, guardados: readonly { reference: string; notice_state: string }[]): string {
  if (!AVISOS_QUE_REABREM.includes(a.tipo)) return a.chave;
  let ultimo: { n: number; aberto: boolean } | null = null;
  for (const g of guardados) {
    const n = episodioDa(g.reference, a.chave);
    if (n !== null && (!ultimo || n > ultimo.n)) ultimo = { n, aberto: g.notice_state === 'aberto' };
  }
  if (!ultimo) return a.chave;
  const n = ultimo.aberto ? ultimo.n : ultimo.n + 1;
  return n === 0 ? a.chave : `${a.chave}:${n}`;
}

// ---------------------------------------------------------------- o corpo

/** O corpo do resumo da semana ou do dia. */
export function corpoDoResumo(tipo: 'semana' | 'dia', periodo: Periodo, geradoEm: Date, blocos: BlocosDoResumo): ResumoMarketingRegem {
  return { formato: FORMATO_DO_RESUMO, tipo, referencia: tipo === 'semana' ? periodo.de : periodo.ate, periodo, gerado_em: geradoEm.toISOString(), blocos };
}

/** O corpo do aviso na hora (abre ou fecha pela mesma chave). */
export function corpoDoAviso(chave: string, geradoEm: Date, aviso: AvisoDoMarketing): ResumoMarketingRegem {
  return { formato: FORMATO_DO_RESUMO, tipo: 'aviso', referencia: chave, gerado_em: geradoEm.toISOString(), aviso };
}
