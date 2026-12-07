import {
  CAMPAIGN_SUGGESTION_RULES as R,
  type ContentProductsResponse,
  instagramKindForCampaign,
  type NewCampaignInstagramKind,
  type NewCampaignObjective,
} from '@liame/contracts';
import { bloqueioDaLegenda, PALAVRAS_DO_POST } from '../campanhas/campanha-nova-plano.js';
import { somarDias } from './pecas.js';
import { chavesDoNome, textoComparavel } from './produtos.js';
import { ALCANCE_MINIMO_DO_RANKING, MINIMO_POR_FORMATO } from './raio-x.js';

/** O ranking do cardápio como a leitura da PC4 devolve (`GET /v1/content/products`). */
export type RankingDeProdutos = NonNullable<ContentProductsResponse['ranking']>;
export type ProdutoDoRanking = RankingDeProdutos['products'][number];

// As sugestões de campanha do plano de conteúdo (PC9, parte 2; `plano-conteudo.md` §8 e §10; protótipo P50 aprovado pelo
// dono em 30/11/2026, D-PC-52 a D-PC-58 e D-PC-62). Contas puras, sem banco, sem IA e sem a Meta: a rotina e a rota trazem
// os posts que a leitura de "Do seu Instagram" guarda, os pedidos pelo link de cada post, as campanhas que já existem e o
// ranking do cardápio (PC4); aqui saem quem passa na régua, a ordem da fila, as vagas, a proposta da campanha e as frases.
//
//   - "Impulsionar o que foi bem" (D-PC-57, D-PC-58): o post de 24 horas a 7 dias depois de publicado, do tipo que vira
//     campanha (o Reels, a foto e o carrossel, a regra da PC9 parte 1), ainda sem campanha e que a Meta não recusou, que
//     está entre os 20% melhores dos últimos 50 posts lidos (todos os formatos, pelos envios e salvos por mil alcançados; o
//     próprio post entra na conta) ou trouxe 3 pedidos confirmados ou mais pelo link dele. A posição só conta entre os que
//     alcançaram pelo menos 100 pessoas (a régua dos melhores do raio-x: por mil, num alcance pequeno, é ruído), e a régua
//     dos 20% só vale com pelo menos 5 posts lidos (a régua do teste no plano, R3).
//   - A sugestão pelo cardápio (D-PC-62): a ordem do ranking ("vende bem e nunca apareceu", "margem boa, pouca venda",
//     "subindo"; no mesmo porquê, a posição), um produto uma vez, só com o ranking pronto; o produto de um post que já está
//     numa sugestão fica no porquê dela, sem repetir.
//   - As vagas (D-PC-53): no máximo 2 abertas e 3 novas por semana; a ordem da fila: o post que trouxe pedidos, o melhor
//     por envios e salvos, o cardápio.
//   - A proposta (D-PC-55, D-PC-56): o objetivo pelo do plano, R$ 6 por dia por 5 dias dentro do teto por campanha e do que
//     sobra do mês, e o raio.

/** A ordem da fila (D-PC-53): o post que trouxe pedidos, o melhor por envios e salvos, o cardápio. */
export const PRIORIDADE = { pedidos: 1, engajamento: 2, cardapio: 3 } as const;
/** A ordem dos porquês do cardápio (D-PC-62). */
export const ORDEM_DO_CARDAPIO = ['vende_bem_nunca_apareceu', 'margem_boa_pouca_venda', 'subindo'] as const;
export type PorqueDoCardapio = (typeof ORDEM_DO_CARDAPIO)[number];
export type PorqueDoPost = 'pedidos' | 'engajamento';

const HORA_MS = 3_600_000;
const umaCasa = (n: number): number => Math.round(n * 10) / 10;
const porMil = (n: number, alcance: number): number => (alcance > 0 ? umaCasa((n * 1000) / alcance) : 0);

/** Um post como a leitura de "Do seu Instagram" guarda, só o que a régua usa. */
export type PostDaRegua = {
  id: string;
  kind: string;
  caption: string;
  published_at: string;
  reach: number | null;
  shares: number | null;
  saved: number | null;
  metrics_read_at: string | null;
};

/** Um post na régua dos 20%: a taxa por mil alcançados (os envios e os salvos) e o alcance. */
export type PostNaRegua = { id: string; kind: string; published_at: string; reach: number; value: number };

/** Um post que passou na régua: o porquê, a ordem na fila e os números dele. */
export type CandidatoDoPost = {
  id: string;
  kind: NewCampaignInstagramKind;
  published_at: string;
  reason: PorqueDoPost;
  priority: number;
  score: number;
  /** A taxa por mil alcançados (nula sem os números) e a posição entre os lidos (nula fora do ranking). */
  value: number | null;
  rank: number | null;
  orders: number;
  /** Até quando vale: 7 dias depois de publicado (D-PC-57). */
  expires_at: string;
};

/** A régua inteira: os lidos, a linha dos 20%, os 5 melhores, a média de cada formato e quem passou. */
export type ReguaDoPost = {
  /** Quantos posts lidos entram na conta (os últimos 50 com os números). */
  pool: number;
  /** A posição da linha dos 20% (o 10º dos 50) e o número dela; nulas com menos de 5 lidos. */
  lineRank: number | null;
  lineValue: number | null;
  ranked: PostNaRegua[];
  best: PostNaRegua[];
  formats: Array<{ kind: string; posts: number; value: number | null }>;
  candidatos: CandidatoDoPost[];
};

/** O post está na janela: de 24 horas a 7 dias depois de publicado (D-PC-57). */
export function naJanela(publicado: string, agora: Date): boolean {
  const idade = agora.getTime() - Date.parse(publicado);
  return idade >= R.minHours * HORA_MS && idade <= R.windowDays * 24 * HORA_MS;
}

/** O post ainda conta os números: menos de 48 horas (o Instagram atrasa até 48 horas). */
export const aindaContando = (publicado: string, agora: Date): boolean => agora.getTime() - Date.parse(publicado) < R.countingHours * HORA_MS;

/** Até quando a sugestão do post vale: 7 dias depois de publicado. */
export const validadeDoPost = (publicado: string): string => new Date(Date.parse(publicado) + R.windowDays * 24 * HORA_MS).toISOString();

/**
 * A régua de "Impulsionar o que foi bem" (D-PC-57 e D-PC-58). `pedidos`: os pedidos confirmados pelo link de cada post
 * (pelo id do post no Instagram); `comCampanha`: os posts com uma campanha pedida, criando ou criada; `recusados`: os que a
 * Meta respondeu que não podem virar anúncio. O post com a legenda que cita bebida alcoólica fica de fora (D-A4-59).
 */
export function reguaDoPost(e: {
  posts: readonly PostDaRegua[];
  pedidos: ReadonlyMap<string, number>;
  comCampanha: ReadonlySet<string>;
  recusados: ReadonlySet<string>;
  /** Os posts do destaque que esperam a escolha de segunda (PC9, parte 3; D-PC-59): não viram "Impulsionar o que foi bem". */
  esperandoODestaque?: ReadonlySet<string>;
  agora: Date;
}): ReguaDoPost {
  // Os últimos 50 lidos: com os números (a leitura deles e o alcance), do mais novo para o mais velho.
  const lidos = e.posts
    .filter((p) => p.metrics_read_at !== null && p.reach !== null)
    .sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at) || a.id.localeCompare(b.id))
    .slice(0, R.pool);
  const ranked: PostNaRegua[] = lidos
    .filter((p) => (p.reach ?? 0) >= ALCANCE_MINIMO_DO_RANKING)
    .map((p) => ({ id: p.id, kind: p.kind, published_at: p.published_at, reach: p.reach ?? 0, value: porMil((p.shares ?? 0) + (p.saved ?? 0), p.reach ?? 0) }))
    .sort((a, b) => b.value - a.value || b.reach - a.reach || a.id.localeCompare(b.id));
  // A linha dos 20% melhores: a posição ceil(20% dos lidos) (o 10º dos 50); com menos de 5 lidos, a régua não vale.
  const lineRank = lidos.length >= MINIMO_POR_FORMATO ? Math.max(1, Math.ceil(lidos.length * R.topShare)) : null;
  const lineValue = lineRank === null || !ranked.length ? null : (ranked[Math.min(lineRank, ranked.length) - 1]!.value ?? null);
  const posicao = new Map(ranked.map((p, i) => [p.id, i + 1]));

  const formatos = ['reels', 'carrossel', 'foto', 'video']
    .map((kind) => {
      const ps = lidos.filter((p) => p.kind === kind);
      const alcance = ps.reduce((t, p) => t + (p.reach ?? 0), 0);
      const soma = ps.reduce((t, p) => t + (p.shares ?? 0) + (p.saved ?? 0), 0);
      return { kind, posts: ps.length, value: alcance > 0 ? porMil(soma, alcance) : null };
    })
    .filter((f) => f.posts > 0);

  const candidatos: CandidatoDoPost[] = [];
  for (const p of e.posts) {
    const kind = instagramKindForCampaign(p.kind);
    if (!kind || !naJanela(p.published_at, e.agora) || e.comCampanha.has(p.id) || e.recusados.has(p.id) || e.esperandoODestaque?.has(p.id)) continue;
    // A legenda que cita bebida alcoólica não vira anúncio (D-A4-59): o post não vira sugestão.
    if (bloqueioDaLegenda(p.caption)) continue;
    const rank = posicao.get(p.id) ?? null;
    const noTopo = lineRank !== null && rank !== null && rank <= lineRank;
    const pedidos = e.pedidos.get(p.id) ?? 0;
    const trouxe = pedidos >= R.minOrders;
    if (!noTopo && !trouxe) continue;
    const value = rank !== null ? ranked[rank - 1]!.value : null;
    candidatos.push({
      id: p.id,
      kind,
      published_at: new Date(p.published_at).toISOString(),
      reason: trouxe ? 'pedidos' : 'engajamento',
      priority: trouxe ? PRIORIDADE.pedidos : PRIORIDADE.engajamento,
      score: trouxe ? pedidos : (value ?? 0),
      value,
      rank,
      orders: pedidos,
      expires_at: validadeDoPost(p.published_at),
    });
  }
  candidatos.sort((a, b) => a.priority - b.priority || b.score - a.score || a.id.localeCompare(b.id));
  return { pool: lidos.length, lineRank, lineValue, ranked, best: ranked.slice(0, 5), formats: formatos, candidatos };
}

// ------------------------------------------------------------ o cardápio

/** Um produto que entra como sugestão pelo cardápio: o porquê, a ordem e o produto como o ranking traz. */
export type CandidatoDoCardapio = { code: string; name: string; reason: PorqueDoCardapio; score: number; produto: ProdutoDoRanking };

/**
 * A ordem da sugestão pelo cardápio (D-PC-62): os produtos com destaque, pelo porquê (na ordem de `ORDEM_DO_CARDAPIO`) e,
 * no mesmo porquê, pela posição; um produto uma vez, pelo primeiro porquê dele. Só com o ranking pronto (com pedidos
 * suficientes); os produtos de `jaNosPosts` (o produto de um post que já está numa sugestão) ficam de fora.
 */
export function ordemDoCardapio(ranking: RankingDeProdutos | null, jaNosPosts: ReadonlySet<string>): CandidatoDoCardapio[] {
  if (!ranking || ranking.status !== 'pronto') return [];
  const saida: CandidatoDoCardapio[] = [];
  const vistos = new Set<string>();
  ORDEM_DO_CARDAPIO.forEach((porque, grupo) => {
    for (const p of [...ranking.products].sort((a, b) => a.rank - b.rank)) {
      if (vistos.has(p.code) || jaNosPosts.has(p.code) || !p.highlights.includes(porque)) continue;
      vistos.add(p.code);
      // A nota: o grupo primeiro (o porquê), depois a posição (a menor primeiro).
      saida.push({ code: p.code, name: p.name, reason: porque, score: (ORDEM_DO_CARDAPIO.length - grupo) * 100_000 - p.rank, produto: p });
    }
  });
  return saida;
}

/** O produto do ranking cujo nome aparece na legenda do post (o mais bem colocado), para o porquê do post. */
export function produtoDaLegenda(legenda: string, ranking: RankingDeProdutos | null): ProdutoDoRanking | null {
  if (!ranking || !legenda.trim()) return null;
  const texto = ` ${textoComparavel(legenda)} `;
  return [...ranking.products].sort((a, b) => a.rank - b.rank).find((p) => [p.name, ...p.other_names].flatMap(chavesDoNome).some((c) => texto.includes(` ${c} `))) ?? null;
}

// ------------------------------------------------------------ as vagas (D-PC-53)

/** Quantas sugestões da fila abrem agora: as vagas abertas (2) e as da semana (3), o menor dos dois. */
export function quantasAbrem(abertas: number, daSemana: number): number {
  return Math.max(0, Math.min(R.openMax - abertas, R.weekMax - daSemana));
}

// ------------------------------------------------------------ a proposta (D-PC-55 e D-PC-56)

export type EntradaDaProposta = {
  /**
   * O porquê da sugestão: o post que trouxe pedidos ou foi bem, ou a campanha do destaque (PC9, parte 3) com o tipo dele (o
   * destaque de oferta e de produto, e "Divulgar um produto", vão como pedidos; o de evento, pelo objetivo do plano).
   */
  reason: PorqueDoPost | 'destaque';
  destaque?: 'produto' | 'oferta' | 'evento' | 'objetivo' | null;
  /** O objetivo do plano de conteúdo em andamento e a métrica da meta dele; nulos sem plano. */
  planObjective: string | null;
  planMetric: string | null;
  hoje: string;
  /** A verba do mês: o teto da empresa e o que sobra (nulos sem teto), os dias que faltam (com hoje) e o mês. */
  mes: { teto: number | null; sobra: number | null; diasQueFaltam: number; periodo: string };
  /** O teto por campanha da Meta (nulo sem ele). */
  tetoPorCampanha: number | null;
  /** O teto de alcance e seguidores (25% do teto do mês): quanto é e quanto já está reservado até o fim do mês. */
  topo: { teto: number; usado: number; dias: number } | null;
  /** A loja da gaveta (a primeira com o ponto no endereço e o cardápio): o raio de entrega e se o cardápio vale. */
  loja: { id: string; raioDeEntrega: number | null; cardapio: boolean } | null;
};

export type Proposta = {
  objective: NewCampaignObjective;
  objective_reason: string;
  plan_objective: string | null;
  daily_budget_micros: number;
  days: number;
  total_micros: number;
  end_date: string;
  unit_id: string | null;
  radius_km: number | null;
  radius_source: 'entrega' | 'padrao';
  budget: { status: 'cabe' | 'baixou' | 'acabou' | 'sem_teto'; period: string; days_left: number; month_cap_micros: number | null; remaining_micros: number | null; campaign_cap_micros: number | null };
};

const REAL = 1_000_000;

/** O objetivo pelo do plano (D-PC-56): Engajamento e Força da marca, alcance; Seguidores; Divulgar um produto, pedidos. */
function objetivoDoPlano(plano: string | null, metrica: string | null): NewCampaignObjective | null {
  switch (plano) {
    case 'marca':
    case 'engajamento':
      return 'alcance';
    case 'seguidores':
      return 'seguidores';
    case 'produto':
      return 'cardapio';
    case 'sugerir':
      // "Deixar o Liame sugerir": o que o Liame escolheu, pela métrica da meta.
      return metrica === 'seguidores' ? 'seguidores' : metrica === 'pedidos' ? 'cardapio' : 'alcance';
    default:
      return null;
  }
}

/** A proposta da campanha da sugestão do post (D-PC-55 e D-PC-56). Dinheiro em micros, em reais inteiros. */
export function propostaDaSugestao(e: EntradaDaProposta): Proposta {
  // A verba: R$ 6 por dia, dentro do teto por campanha e do que sobra do mês (o que sobra dividido pelos dias que faltam,
  // arredondado para baixo no real). Abaixo de R$ 1 por dia, a verba do mês acabou: a sugestão espera o mês seguinte.
  let diaria: number = R.dailyBudgetMicros;
  if (e.tetoPorCampanha !== null) diaria = Math.min(diaria, Math.floor(e.tetoPorCampanha / REAL) * REAL);
  let status: Proposta['budget']['status'] = e.mes.sobra === null ? 'sem_teto' : 'cabe';
  if (e.mes.sobra !== null) {
    const cabe = e.mes.diasQueFaltam > 0 ? Math.floor(Math.max(0, e.mes.sobra) / e.mes.diasQueFaltam / REAL) * REAL : 0;
    if (cabe < REAL) status = 'acabou';
    else if (cabe < diaria) {
      diaria = cabe;
      status = 'baixou';
    }
  }
  if (status === 'acabou') diaria = Math.min(R.dailyBudgetMicros, e.tetoPorCampanha ?? R.dailyBudgetMicros);

  // O objetivo: o post que trouxe pedidos vai como pedidos; o resto, pelo do plano; sem plano, pelo sinal do post.
  let objetivo: NewCampaignObjective;
  let porque: string;
  if (e.reason === 'pedidos') {
    objetivo = 'cardapio';
    porque = 'trouxe_pedidos';
  } else if (e.reason === 'destaque' && e.destaque !== 'evento') {
    // D-PC-56: o destaque de oferta ou de produto (e "Divulgar um produto") vai como pedidos.
    objetivo = 'cardapio';
    porque = e.destaque === 'oferta' ? 'destaque_oferta' : 'destaque_produto';
  } else {
    const doPlano = objetivoDoPlano(e.planObjective, e.planMetric);
    objetivo = doPlano ?? 'alcance';
    porque = doPlano ? 'plano' : 'sem_plano';
  }
  // Alcance e seguidores dentro dos 25% do teto do mês (D-RG-49): sem espaço, vai como pedidos e diz por quê.
  if ((objetivo === 'alcance' || objetivo === 'seguidores') && e.topo && e.topo.usado + diaria * e.topo.dias > e.topo.teto) {
    objetivo = 'cardapio';
    porque = 'sem_espaco_no_topo';
  }
  // Pedidos sem o cardápio online da loja: conversas no WhatsApp (D-PC-56).
  if ((objetivo === 'cardapio' || objetivo === 'alcance') && e.loja && !e.loja.cardapio) {
    objetivo = 'whatsapp';
    porque = 'sem_cardapio';
  }
  // O raio: o de entrega da loja com o objetivo de pedidos; 5 km nos outros (o padrão da campanha nova).
  const entrega = objetivo === 'cardapio' && e.loja?.raioDeEntrega ? Math.min(15, Math.max(1, Math.round(e.loja.raioDeEntrega * 2) / 2)) : null;
  return {
    objective: objetivo,
    objective_reason: porque,
    plan_objective: e.planObjective,
    daily_budget_micros: diaria,
    days: R.days,
    total_micros: diaria * R.days,
    end_date: somarDias(e.hoje, R.days),
    unit_id: e.loja?.id ?? null,
    radius_km: entrega ?? R.radiusKm,
    radius_source: entrega !== null ? 'entrega' : 'padrao',
    budget: {
      status,
      period: e.mes.periodo,
      days_left: e.mes.diasQueFaltam,
      month_cap_micros: e.mes.teto,
      remaining_micros: e.mes.sobra,
      campaign_cap_micros: e.tetoPorCampanha,
    },
  };
}

// ------------------------------------------------------------ as frases (do código, com os números)

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] as const;
const num1 = (n: number): string => n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const quantidade = (q: string): string => Number(q).toLocaleString('pt-BR', { maximumFractionDigits: 3 });

/** "sex 27/11, 07:22" no fuso dado. */
export function diaEHoraCurtos(instante: string, fuso: string): string {
  const partes = new Intl.DateTimeFormat('en-CA', { timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(instante));
  const p = (t: string) => partes.find((x) => x.type === t)?.value ?? '';
  const dia = new Date(`${p('year')}-${p('month')}-${p('day')}T12:00:00Z`).getUTCDay();
  return `${DIAS[dia]} ${p('day')}/${p('month')}, ${p('hour')}:${p('minute')}`;
}
/** "28/11" de um dia `AAAA-MM-DD`. */
const ddmm = (dia: string): string => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;

/** O nome do formato no plural com o artigo: "as fotos", "os carrosséis", "os Reels". */
const OS_DO_FORMATO: Readonly<Record<string, string>> = { foto: 'as fotos', carrossel: 'os carrosséis', reels: 'os Reels', video: 'os vídeos' };

/** O porquê do post (D-PC-58), com os números, e a fonte deles. */
export function porqueDoPost(
  c: Pick<CandidatoDoPost, 'reason' | 'value' | 'rank' | 'orders' | 'kind'>,
  r: Pick<ReguaDoPost, 'pool' | 'lineRank' | 'formats'>,
  produto: ProdutoDoRanking | null,
  ranking: Pick<RankingDeProdutos, 'to'> | null,
  leituraEm: string | null,
  fuso: string,
): { text: string; source: string } {
  const partes: string[] = [];
  const doFormato = r.formats.find((f) => f.kind === c.kind);
  const media = doFormato?.value !== null && doFormato?.value !== undefined ? ` (${OS_DO_FORMATO[c.kind] ?? c.kind} têm ${num1(doFormato.value)} em média)` : '';
  if (c.reason === 'pedidos') {
    partes.push(`Trouxe ${c.orders} pedidos confirmados pelo link do post, no caixa do Regem (a régua pede ${R.minOrders}).`);
    if (c.value !== null && c.rank !== null && r.lineRank !== null && c.rank <= r.lineRank) {
      partes.push(`E ficou entre os 20% melhores: ${num1(c.value)} envios e salvos por mil alcançados, o ${c.rank}º dos seus ${r.pool} posts lidos${media}.`);
    }
  } else if (c.value !== null && c.rank !== null) {
    partes.push(`Teve ${num1(c.value)} envios e salvos por mil alcançados, ${c.rank === 1 ? 'o melhor' : `o ${c.rank}º`} dos seus ${r.pool} posts lidos${media}. Os 20% melhores vão até o ${r.lineRank}º.`);
  }
  if (produto && ranking) {
    const antes = quantidade(produto.previous.quantity);
    const agora = quantidade(produto.quantity);
    partes.push(
      produto.trend === 'subindo'
        ? `${produto.name} também sobe no caixa: ${agora} vendidos nas 4 semanas até ${ddmm(ranking.to)}, contra ${antes} nas 4 de antes.`
        : `${produto.name}: ${agora} vendidos nas 4 semanas até ${ddmm(ranking.to)}, contra ${antes} nas 4 de antes.`,
    );
  }
  const fontes = [
    leituraEm ? `Leitura do Instagram de ${diaEHoraCurtos(leituraEm, fuso)}` : 'Leitura do Instagram',
    c.reason === 'pedidos' ? 'o caixa do Regem, pelo link do post' : null,
    produto ? `o cardápio do Regem, pelo código do produto (${produto.code})` : null,
  ].filter(Boolean);
  return { text: partes.join(' '), source: `${fontes.join('; ')}.` };
}

/** O porquê da sugestão pelo cardápio (D-PC-62), com os números, e a fonte. */
export function porqueDoCardapio(c: Pick<CandidatoDoCardapio, 'reason' | 'produto'>, ranking: Pick<RankingDeProdutos, 'to'>): { text: string; source: string } {
  const p = c.produto;
  const ate = ddmm(ranking.to);
  const fotos = p.seen.photos === 0 ? 'Não há foto nem vídeo dele em Fotos.' : `Há ${p.seen.photos === 1 ? '1 foto ou vídeo' : `${p.seen.photos} fotos ou vídeos`} dele em Fotos.`;
  const antes = 'O anúncio sai de um post que já foi bem: primeiro o post; com o post medido, a campanha.';
  let text: string;
  switch (c.reason) {
    case 'vende_bem_nunca_apareceu':
      text = `É o ${p.rank}º mais vendido (${quantidade(p.quantity)} nas 4 semanas até ${ate}) e nunca apareceu no Instagram. ${fotos} ${antes}`;
      break;
    case 'margem_boa_pouca_venda':
      text = `Tem margem de ${(p.margin_percent ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% no custo do Regem, acima da maioria do cardápio, e vende pouco (${quantidade(p.quantity)} nas 4 semanas até ${ate}). ${fotos} ${antes}`;
      break;
    default:
      text = `Subiu de ${quantidade(p.previous.quantity)} para ${quantidade(p.quantity)} vendidos nas 4 semanas até ${ate}. ${
        p.seen.instagram_posts === 0 ? 'Ainda não apareceu no Instagram.' : `Apareceu em ${p.seen.instagram_posts === 1 ? '1 post' : `${p.seen.instagram_posts} posts`}, fora da janela de 7 dias.`
      } ${antes}`;
  }
  const nomeDoPorque: Record<PorqueDoCardapio, string> = {
    vende_bem_nunca_apareceu: '"vende bem e nunca apareceu", pela legenda dos posts',
    margem_boa_pouca_venda: '"margem boa, pouca venda", só com o custo do Regem',
    subindo: '"subindo" (20% ou mais e 5 pedidos de diferença)',
  };
  return { text, source: `O ranking do cardápio do Regem: ${nomeDoPorque[c.reason]}.` };
}

/** O nome curto da sugestão na fila ("a foto de 26/11", "o Trio Kids"), para o rodapé do cartão. */
export function nomeCurto(s: { kind: string; instagram_kind: string | null; published_at: string | null; product_name: string | null }, fuso: string): string {
  if (s.kind === 'cardapio') return s.product_name ?? 'um produto do cardápio';
  const tipo = instagramKindForCampaign(s.instagram_kind ?? '');
  const dia = s.published_at ? diaEHoraCurtos(s.published_at, fuso).split(',')[0] : '';
  return `${tipo ? PALAVRAS_DO_POST[tipo].o : 'o post'} de ${dia}`;
}
