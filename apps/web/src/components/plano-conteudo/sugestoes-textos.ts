import { CAMPAIGN_SUGGESTION_RULES as R, type CampaignSuggestion, type CampaignSuggestionProposal, type CampaignSuggestionsResponse } from '@liame/contracts';
import { comMaiuscula, kmEscrito, OBJETIVOS as OBJETIVOS_DA_CAMPANHA, palavrasDoPost } from '@/components/criativos/campanha-nova-textos';
import type { NomeIcone } from '@/components/ui/icone';
import { reaisDeMicros } from '@/lib/formato';
import { nomeDoObjetivo } from './textos';

// As palavras do cartão "Sugestões de campanha" (PC9, parte 2; mockups/prototipo-campanhas-do-plano.html, P50 aprovado em
// 30/11/2026; D-PC-52 a D-PC-58, D-PC-62 e D-PC-63). Contas puras, sem rede: as datas no fuso da loja que a rota manda, o
// gênero de cada tipo de post junto com o nome (V121) e o dinheiro em reais inteiros, como a sugestão propõe.

type Sugestao = CampaignSuggestion;

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] as const;

function partes(iso: string, fuso: string): { ano: string; mes: string; dia: string; hora: string; minuto: string; semana: number } {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso));
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? '';
  const semana = new Date(`${v('year')}-${v('month')}-${v('day')}T12:00:00Z`).getUTCDay();
  return { ano: v('year'), mes: v('month'), dia: v('day'), hora: v('hour'), minuto: v('minute'), semana };
}

/** "qui 26/11, 19:40", no fuso da loja. */
export function diaEHora(iso: string, fuso: string): string {
  const p = partes(iso, fuso);
  return `${DIAS[p.semana]} ${p.dia}/${p.mes}, ${p.hora}:${p.minuto}`;
}
/** "qui 26/11", no fuso da loja. */
export const diaDoInstante = (iso: string, fuso: string): string => diaEHora(iso, fuso).split(',')[0]!;
/** "seg 30/11", de um dia `AAAA-MM-DD`. */
export function diaCurto(dia: string): string {
  return `${DIAS[new Date(`${dia}T12:00:00Z`).getUTCDay()]} ${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
}
/** O nome do mês de `AAAA-MM` ("novembro"). */
export const nomeDoMes = (periodo: string): string => new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' }).format(new Date(`${periodo}-15T12:00:00Z`));

/** "há 1 dia e 15 horas", "há 15 horas", "há 3 dias". */
export function haQuanto(iso: string, agora: Date): string {
  const horas = Math.max(0, Math.floor((agora.getTime() - Date.parse(iso)) / 3_600_000));
  const dias = Math.floor(horas / 24);
  const resto = horas % 24;
  const h = (n: number) => `${n} ${n === 1 ? 'hora' : 'horas'}`;
  const d = (n: number) => `${n} ${n === 1 ? 'dia' : 'dias'}`;
  if (dias === 0) return `há ${h(resto)}`;
  return resto ? `há ${d(dias)} e ${h(resto)}` : `há ${d(dias)}`;
}

/** O tipo da sugestão: o rótulo e o ícone (D-PC-52); a campanha do destaque (PC9, parte 3) com o nome dele. */
export function tipoDaSugestao(s: Pick<Sugestao, 'kind'> & { highlight?: Sugestao['highlight'] }): { rotulo: string; icone: NomeIcone } {
  if (s.kind === 'destaque') return { rotulo: s.highlight?.label ? `Campanha do destaque · ${s.highlight.label}` : 'Campanha do destaque', icone: 'ticket' };
  return s.kind === 'cardapio' ? { rotulo: 'Do cardápio', icone: 'utensils' } : { rotulo: 'Impulsionar o que foi bem', icone: 'trend-up' };
}

/** O formato do post na etiqueta (o nome e o ícone). */
export function formatoDoPost(kind: string): { nome: string; icone: NomeIcone } {
  if (kind === 'reels') return { nome: 'Reels', icone: 'video' };
  if (kind === 'carrossel') return { nome: 'Carrossel', icone: 'layers' };
  if (kind === 'video') return { nome: 'Vídeo', icone: 'video' };
  return { nome: 'Foto', icone: 'image' };
}

/** O título da sugestão: "A foto de qui 26/11"; no cardápio, "Anunciar “Trio Kids”: antes, o post". */
export function tituloDaSugestao(s: Sugestao, fuso: string): string {
  if (s.kind === 'cardapio') return `Anunciar “${s.product?.name ?? 'o produto'}”: antes, o post`;
  const p = palavrasDoPost(s.post?.kind);
  return s.post ? `${comMaiuscula(p.o)} de ${diaDoInstante(s.post.published_at, fuso)}` : comMaiuscula(p.o);
}

/** "Publicada qui 26/11, 19:40, há 1 dia e 15 horas" (a foto é "publicada"; o Reels e o carrossel, "publicado"). */
export function quandoDaSugestao(s: Sugestao, fuso: string, agora: Date): string {
  if (s.kind === 'cardapio') return 'Pelo ranking do cardápio do Regem, nas 4 últimas semanas, pelo código do produto';
  if (!s.post) return '';
  const verbo = s.post.kind === 'foto' ? 'Publicada' : 'Publicado';
  return `${verbo} ${diaEHora(s.post.published_at, fuso)}, ${haQuanto(s.post.published_at, agora)}`;
}

/** A legenda da miniatura: "Foto publicada em qui 26/11"; no cardápio, "Produto do cardápio: Trio Kids". */
export function midiaDaSugestao(s: Sugestao, fuso: string): string {
  if (s.kind === 'cardapio') return `Produto do cardápio: ${s.product?.name ?? ''}`.trim();
  if (!s.post) return '';
  const f = formatoDoPost(s.post.kind);
  return `${f.nome} ${s.post.kind === 'foto' ? 'publicada' : 'publicado'} em ${diaDoInstante(s.post.published_at, fuso)}`;
}

/** O nome curto da sugestão nas frases ("a foto de qui 26/11", "o Trio Kids"). */
export function nomeCurtoDaSugestao(s: Sugestao, fuso: string): string {
  if (s.kind === 'cardapio') return `“${s.product?.name ?? 'o produto'}”`;
  const p = palavrasDoPost(s.post?.kind);
  return s.post ? `${p.o} de ${diaDoInstante(s.post.published_at, fuso)}` : p.o;
}

/** O porquê do objetivo, em palavras (D-PC-56). */
function porqueDoObjetivo(p: CampaignSuggestionProposal): string {
  switch (p.objective_reason) {
    case 'trouxe_pedidos':
      return 'o post trouxe pedidos';
    case 'plano':
      return p.plan_objective ? `o plano é de ${nomeDoObjetivo(p.plan_objective)}` : 'pelo objetivo do plano';
    case 'sem_espaco_no_topo':
      return 'alcance e seguidores já usam os 25% do teto do mês';
    case 'sem_cardapio':
      return 'a loja não tem o cardápio online';
    case 'destaque_oferta':
      return 'o destaque é uma oferta';
    case 'destaque_produto':
      return 'o destaque é um produto';
    default:
      return 'sem plano em andamento: pelo sinal do post';
  }
}

/** A verba por dia, em reais inteiros ("R$ 6 por dia"). */
export const verbaPorDia = (micros: number): string => `${reaisDeMicros(String(micros), 0)} por dia`;

/**
 * As linhas da proposta no cartão (D-PC-55 e D-PC-56): o objetivo, a verba, o raio e até quando vale; `cupom`, a linha do
 * cupom exclusivo da campanha do destaque de oferta (PC9, parte 3; D-PC-61), antes da validade.
 */
export function linhasDaProposta(s: Sugestao, fuso: string, cupom: [string, string, string] | null = null): Array<[string, string, string]> {
  const p = s.proposal;
  if (!p) {
    // O cardápio pede o post antes (D-PC-62): o que acontece, em três passos.
    return [
      ['O próximo passo', 'O post do produto', 'o anúncio sai de um post medido'],
      ['Depois', 'A medida', 'em 48 horas, contra a conta no mesmo formato'],
      ['E então', 'A campanha', 'com o post acima da conta, ela volta aqui'],
    ];
  }
  const mes = nomeDoMes(p.budget.period);
  const verba =
    p.budget.status === 'baixou'
      ? `${p.days} dias; baixou para caber em ${mes}`
      : p.budget.status === 'acabou'
        ? `${p.days} dias; a verba de ${mes} acabou`
        : `${p.days} dias, ${reaisDeMicros(String(p.total_micros), 0)} no total`;
  const linhas: Array<[string, string, string]> = [
    ['Objetivo', OBJETIVOS_DA_CAMPANHA[p.objective].rotulo, porqueDoObjetivo(p)],
    ['Verba', verbaPorDia(p.daily_budget_micros), verba],
    p.radius_source === 'entrega' && p.radius_km !== null
      ? ['Raio', `O de entrega (${kmEscrito(p.radius_km)})`, 'só quem pode pedir']
      : ['Raio', `${kmEscrito(p.radius_km ?? R.radiusKm)} da loja`, 'o padrão da campanha nova'],
  ];
  if (cupom) linhas.push(cupom);
  if (s.expires_at) linhas.push(['A sugestão vale até', diaEHora(s.expires_at, fuso), `${R.windowDays} dias depois do post`]);
  return linhas;
}

/** O aviso da verba que baixou ou acabou (D-PC-55); nulo quando cabe. */
export function avisoDaVerba(p: CampaignSuggestionProposal | null): { titulo: string; texto: string } | null {
  if (!p || (p.budget.status !== 'baixou' && p.budget.status !== 'acabou')) return null;
  const mes = nomeDoMes(p.budget.period);
  const sobra = p.budget.remaining_micros ?? 0;
  const teto = p.budget.month_cap_micros;
  const deTeto = teto === null ? '' : ` de ${reaisDeMicros(String(teto))}`;
  const sobram = sobra <= 0 ? `não sobra nada${deTeto}` : `sobram ${reaisDeMicros(String(sobra))}${deTeto}`;
  if (p.budget.status === 'acabou') {
    return {
      titulo: `A verba de ${mes} acabou`,
      texto: `${comMaiuscula(sobram)}. A sugestão espera o mês seguinte, se o post ainda estiver na janela. Na campanha nova, você muda a verba e a data.`,
    };
  }
  const dias = p.budget.days_left;
  return {
    titulo: `A verba de ${mes} está no fim`,
    texto: `${comMaiuscula(sobram)}. Com ${verbaPorDia(R.dailyBudgetMicros)}, os ${dias} ${dias === 1 ? 'dia que falta' : 'dias que faltam'} no mês pediriam ${reaisDeMicros(String(R.dailyBudgetMicros * dias))}: a sugestão baixou para ${verbaPorDia(p.daily_budget_micros)} (${reaisDeMicros(String(p.daily_budget_micros * dias))} em ${mes}). Na campanha nova, você muda a verba e a data.`,
  };
}

/** A nota de quem pergunta à Meta (D-PC-57): o Liame pergunta antes de criar, para todo post (PC9, parte 1). */
export function notaDaMeta(s: Sugestao): string {
  return `Antes de criar a campanha, o Liame pergunta à Meta se ${palavrasDoPost(s.post?.kind).este} pode virar anúncio.`;
}

/** O que diz a linha da sugestão dispensada (D-PC-54): a do post não volta; a do produto, em 28 dias. */
export function voltaDaDispensada(s: Pick<Sugestao, 'kind'>): string {
  return s.kind === 'cardapio'
    ? `O produto volta daqui a ${R.productReturnDays} dias, se ainda estiver no ranking com o mesmo porquê.`
    : `Este post não volta: a janela dele acaba em ${R.windowDays} dias.`;
}

/**
 * O rodapé das vagas (D-PC-53): as abertas, as da semana e a primeira da fila; com a campanha do destaque aberta (PC9,
 * parte 3), a linha que diz que ela não conta na semana.
 */
export function rodapeDasVagas(slots: CampaignSuggestionsResponse['slots'], comDestaque = false): string[] {
  const partes = [
    `${slots.open} ${slots.open === 1 ? 'aberta' : 'abertas'} de ${slots.open_max}`,
    `${slots.week} de ${slots.week_max} nesta semana (${diaCurto(slots.week_from)} a ${diaCurto(slots.week_to)})`,
  ];
  if (slots.waiting && slots.week >= slots.week_max) partes.push(`a próxima entra ${diaCurto(slots.next_week_from)}: ${slots.waiting.label}`);
  else if (slots.waiting && slots.open >= slots.open_max) partes.push(`esperando a vez: ${slots.waiting.label}`);
  if (comDestaque) partes.push('a do destaque não conta na semana: veio com o calendário aprovado');
  return partes;
}

/** O destaque do ranking em palavras (D-PC-62). */
export function nomeDoDestaque(h: string): string {
  if (h === 'vende_bem_nunca_apareceu') return 'Vende bem e nunca apareceu';
  if (h === 'margem_boa_pouca_venda') return 'Margem boa, pouca venda';
  if (h === 'subindo') return 'Subindo';
  return h;
}

/** O número por mil com uma casa ("18,8"). */
export const porMil = (v: number): string => v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export type Conferida = { titulo: string; texto: string; tom: 'ok' | 'ajuste' | 'depois' };

/**
 * "O que o sistema conferiu" na gaveta do post (P50): a janela, a régua (os 20% ou os pedidos), a Meta (que o Liame
 * pergunta na criação), a campanha que ainda não existe e a verba.
 */
export function conferidasDoPost(s: Sugestao, agora: Date): Conferida[] {
  const p = palavrasDoPost(s.post?.kind);
  const lista: Conferida[] = [];
  if (s.post) lista.push({ titulo: 'Janela', texto: `${comMaiuscula(s.post.kind === 'foto' ? 'publicada' : 'publicado')} ${haQuanto(s.post.published_at, agora)}: de 24 horas a ${R.windowDays} dias.`, tom: 'ok' });
  const w = s.why;
  if (s.reason === 'pedidos') {
    lista.push({ titulo: 'Trouxe pedidos', texto: `${w.orders ?? 0} pedidos confirmados pelo link do post, no caixa do Regem (a régua pede ${R.minOrders}).`, tom: 'ok' });
  }
  if (w.rank !== null && w.value !== null && w.line_rank !== null && w.rank <= w.line_rank) {
    lista.push({
      titulo: 'Acima da conta',
      texto: `${w.rank}º dos ${w.pool ?? 0} posts lidos por envios e salvos por mil alcançados (os 20% melhores: do 1º ao ${w.line_rank}º).`,
      tom: 'ok',
    });
  }
  lista.push({ titulo: 'Pode virar anúncio', texto: `O Liame pergunta à Meta antes de criar a campanha: ${p.o} com música do Instagram ou com filtro interativo não pode.`, tom: 'depois' });
  lista.push({ titulo: 'Ainda não é campanha', texto: `Nenhuma campanha usa ${p.este}.`, tom: 'ok' });
  const prop = s.proposal;
  if (prop) {
    const mes = nomeDoMes(prop.budget.period);
    const dias = Math.min(prop.days, prop.budget.days_left);
    const noMes = reaisDeMicros(String(prop.daily_budget_micros * dias), 0);
    const cap = prop.budget.campaign_cap_micros === null ? '' : `; teto por campanha: ${reaisDeMicros(String(prop.budget.campaign_cap_micros))} por dia`;
    if (prop.budget.status === 'sem_teto') lista.push({ titulo: 'Cabe na verba', texto: `A empresa ainda não definiu o teto do mês${cap}.`, tom: 'ok' });
    else if (prop.budget.status === 'acabou') lista.push({ titulo: 'Cabe na verba', texto: `A verba de ${mes} acabou: a sugestão espera o mês seguinte${cap}.`, tom: 'ajuste' });
    else {
      const sobra = prop.budget.remaining_micros === null ? '' : `, de ${reaisDeMicros(String(prop.budget.remaining_micros))} que sobram`;
      lista.push({
        titulo: 'Cabe na verba',
        texto:
          prop.budget.status === 'baixou'
            ? `A verba baixou para ${verbaPorDia(prop.daily_budget_micros)} (${dias} ${dias === 1 ? 'dia' : 'dias'} × ${reaisDeMicros(String(prop.daily_budget_micros), 0)} = ${noMes} em ${mes})${sobra}${cap}.`
            : `${noMes} em ${mes} (${dias} ${dias === 1 ? 'dia' : 'dias'} × ${reaisDeMicros(String(prop.daily_budget_micros), 0)})${sobra}${cap}.`,
        tom: prop.budget.status === 'baixou' ? 'ajuste' : 'ok',
      });
    }
  }
  return lista;
}

/** "O que vai na campanha nova" (P50): o que a gaveta do P42 abre preenchido. */
export function vaiNaCampanha(s: Sugestao, nome: string, fuso: string): Array<[string, string]> {
  const p = s.proposal;
  if (!p || !s.post) return [];
  const palavras = palavrasDoPost(s.post.kind);
  const raio = p.radius_source === 'entrega' && p.radius_km !== null ? `O raio de entrega (${kmEscrito(p.radius_km)}), 18 anos ou mais` : `${kmEscrito(p.radius_km ?? R.radiusKm)} da loja, 18 anos ou mais`;
  return [
    ['Origem', `Sugerida pelo plano · ${tipoDaSugestao(s).rotulo} (vai junto no pedido)`],
    ['O anúncio', `${comMaiuscula(palavras.o)} de ${diaDoInstante(s.post.published_at, fuso)}, como está no post`],
    ['Nome', nome],
    ['O que você quer do anúncio', OBJETIVOS_DA_CAMPANHA[p.objective].rotulo],
    ['Quem vê', raio],
    ['Verba diária', reaisDeMicros(String(p.daily_budget_micros))],
    ['Termina em', diaCurto(p.end_date)],
  ];
}

/** Os passos da sugestão pelo cardápio (D-PC-62): o anúncio sai de um post medido. */
export const PASSOS_DO_CARDAPIO: ReadonlyArray<[string, string]> = [
  ['O post do produto', 'Com uma foto ou um vídeo dele em Fotos, o post entra no plano (no próximo plano ou num post novo da Agenda).'],
  ['A medida', 'O post é medido em 48 horas, contra a conta no mesmo formato (D-PC-27).'],
  ['A campanha', 'Acima da conta, ou com 3 pedidos ou mais, o post volta aqui como "Impulsionar o que foi bem".'],
];
