import { CONTENT_PLAN_MAX_DAYS, type ContentPlan, type ContentPlanAlternative, type ContentPlanItem, type ContentPlansResponse, type CreateContentPlanRequest } from '@liame/contracts';
import { DIAS_CURTOS, DIAS_LONGOS, ddmm, diaDaSemana, inicioDaSemana, somaDias } from '@/components/agenda/textos';
import type { NomeIcone } from '@/components/ui/icone';
import type { Problema } from '@/lib/api';
import { usdDeMicros } from '@/components/equipe/textos';
import { conferirMeta, metaDoPedido, metaDoPedidoDeAntes } from './meta-textos';

// O plano de conteúdo na tela (mockups/prototipo-plano-conteudo.html, P47 aprovado em 28/11/2026; plano de conteúdo, PC5,
// parte 4; D-PC-19 a D-PC-23). Funções puras: o que as rotas `/v1/content/plans` mandam vira o que a pessoa lê, e o que a
// pessoa escolhe no pedido vira o corpo de `POST /v1/content/plans`. Quem decide é o servidor (o período, o canal, o mix
// vazio, um plano por vez, o hash do calendário); aqui a conferência só adianta o que ele recusaria, e cada recusa dele
// volta ao campo certo.

export type Formato = 'reels' | 'carrossel' | 'foto' | 'story';
export const FORMATOS: readonly Formato[] = ['reels', 'carrossel', 'foto', 'story'];
export type Objetivo = 'marca' | 'engajamento' | 'seguidores' | 'produto' | 'sugerir';
export type MixPorSemana = Record<Formato, number>;

/** O teto de trocas por plano (D-PC-23; o servidor conta em `swaps_used`). */
export const TROCAS_POR_PLANO = 20;
/** O espaço mínimo entre dois posts do feed (D-PC-21): 3 horas. */
const ESPACO_DO_FEED_MIN = 180;
/** Quanto de cada formato cabe numa semana: o servidor aceita até 31 de cada formato do feed e 93 Stories no plano de 31 dias. */
export const MAXIMO_POR_SEMANA: Record<Formato, number> = { reels: 7, carrossel: 7, foto: 7, story: 21 };

// ------------------------------------------------------------------ nomes

/** O que cada objetivo pede e por que é medido (a tabela da seção 7.3; o texto do P47) e o mix sugerido por semana (R3). */
export const OBJETIVOS: Record<Objetivo, { opcao: string; nome: string; texto: string; mede: string | null; mix: MixPorSemana }> = {
  marca: {
    opcao: 'Força da marca',
    nome: 'Força da marca',
    texto: 'Mais gente vendo a marca: Reels com o jeito da casa, carrossel de história, bastidor.',
    mede: 'alcance e visualizações por post',
    mix: { reels: 2, carrossel: 1, foto: 1, story: 4 },
  },
  engajamento: {
    opcao: 'Engajamento',
    nome: 'Engajamento',
    texto: 'Mais gente enviando, salvando e comentando: carrossel, pergunta no texto, Stories.',
    mede: 'envios, salvos e comentários por mil alcançados',
    mix: { reels: 2, carrossel: 2, foto: 1, story: 5 },
  },
  seguidores: {
    opcao: 'Seguidores',
    nome: 'Seguidores',
    texto: 'Mais gente seguindo: Reels originais, colaborações, conteúdo que se compartilha.',
    mede: 'seguidores ganhos e visitas ao perfil',
    mix: { reels: 3, carrossel: 1, foto: 0, story: 4 },
  },
  produto: {
    opcao: 'Divulgar um produto',
    nome: 'Divulgar um produto',
    texto: 'O produto em Reels, carrossel e Stories (o Story chama para o link do perfil e o cupom).',
    mede: 'pedidos e receita pelo link e pelo cupom, no caixa do Regem',
    mix: { reels: 2, carrossel: 1, foto: 1, story: 6 },
  },
  sugerir: {
    opcao: 'Deixar o Liame sugerir',
    nome: 'O Liame escolhe',
    texto: 'O Liame escolhe pelo raio-x do Instagram: o que mais funciona na sua conta.',
    mede: null,
    mix: { reels: 2, carrossel: 2, foto: 1, story: 5 },
  },
};
export const ORDEM_DOS_OBJETIVOS: readonly Objetivo[] = ['marca', 'engajamento', 'seguidores', 'produto', 'sugerir'];
export const ehObjetivo = (v: string): v is Objetivo => (ORDEM_DOS_OBJETIVOS as readonly string[]).includes(v);
export const nomeDoObjetivo = (v: string): string => (ehObjetivo(v) ? OBJETIVOS[v].nome : v);

/** Cada formato no mix do pedido: o nome e para que serve (seção 4.5 do plano). */
export const FORMATO_NO_MIX: Record<Formato, { nome: string; por: string }> = {
  reels: { nome: 'Reels', por: 'Para alcançar quem ainda não segue.' },
  carrossel: { nome: 'Carrossel', por: 'O formato que mais engaja e mais é salvo.' },
  foto: { nome: 'Foto', por: 'Complemento: a foto única está caindo em todos os estudos.' },
  story: { nome: 'Story', por: 'Para quem já segue; o de venda chama para o link do perfil e o cupom.' },
};

const FORMATO_NA_TELA: Record<string, { nome: string; icone: NomeIcone }> = {
  reels: { nome: 'Reels', icone: 'video' },
  carrossel: { nome: 'Carrossel', icone: 'layers' },
  foto: { nome: 'Foto', icone: 'image' },
  story: { nome: 'Story', icone: 'story' },
};

/** O nome e o ícone do formato de um item (o Reels de teste tem o nome dele, D-PC-17). */
export function formatoDoItem(i: Pick<ContentPlanItem, 'format' | 'trial_reel'>): { nome: string; icone: NomeIcone; teste: boolean } {
  if (i.trial_reel) return { nome: 'Reels de teste', icone: 'flask', teste: true };
  const f = FORMATO_NA_TELA[i.format];
  return { nome: f?.nome ?? i.format, icone: f?.icone ?? 'image', teste: false };
}

export const PILARES: Record<string, string> = { produto: 'Produto', bastidor: 'Bastidor', prova: 'Prova', oferta: 'Oferta', data: 'Data', comunidade: 'Comunidade' };
export const nomeDoPilar = (v: string): string => PILARES[v] ?? v;

const METRICAS: Record<string, string> = {
  alcance: 'Alcance',
  envios: 'Envios por mil alcançados',
  salvos: 'Salvos por mil alcançados',
  comentarios: 'Comentários por mil alcançados',
  seguidores: 'Seguidores ganhos',
  pedidos: 'Pedidos pelo link do perfil e pelo cupom',
};
export const nomeDaMetrica = (v: string): string => METRICAS[v] ?? v;

export const CANAIS: Record<string, string> = { instagram: 'Instagram', pagina: 'Página do Facebook', threads: 'Threads', google: 'Perfil no Google' };
const nomeDoCanal = (v: string): string => CANAIS[v] ?? v;

/** Os nomes na frase, com "e" antes do último. */
export function emFrase(partes: readonly string[]): string {
  return partes.length > 1 ? `${partes.slice(0, -1).join(', ')} e ${partes[partes.length - 1]}` : (partes[0] ?? '');
}

/** As regras que o código confere (seção 7.3), na ordem, com o que cada uma garante. */
export const REGRAS: ReadonlyArray<{ regra: string; nome: string; texto: string }> = [
  { regra: 'R1', nome: 'Hora', texto: 'Cada item sai entre 8h e 22h.' },
  { regra: 'R2', nome: 'Limites', texto: 'O teto do dia, o espaço entre dois posts do feed, a cota de publicações da Meta e até 5 hashtags por post.' },
  { regra: 'R3', nome: 'Mix pelo objetivo', texto: 'Quantos de cada formato o pedido pediu, sem passar.' },
  { regra: 'R4', nome: 'Repetição', texto: 'A mesma foto não volta em menos de 21 dias.' },
  { regra: 'R5', nome: 'Mídia real', texto: 'Cada item tem uma foto ou um vídeo de Fotos, ou vira "Foto a produzir". Nada é gerado por IA.' },
  { regra: 'R6', nome: 'Datas', texto: 'Só as datas com fonte: o calendário comercial e o Pulso.' },
  { regra: 'R7', nome: 'Produto', texto: 'O produto citado existe no cardápio do Regem e está à venda.' },
];
export const nomeDaRegra = (r: string): string => REGRAS.find((x) => x.regra === r)?.nome ?? r;

// ------------------------------------------------------------------ datas

/** Dias de calendário de `a` até `b` (positivo quando `b` vem depois). */
export function diasEntre(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
}

/** "sáb 28/11". */
export const diaCurto = (iso: string): string => `${DIAS_CURTOS[diaDaSemana(iso)]} ${ddmm(iso)}`;
/** "sábado, 28/11". */
export const diaLongo = (iso: string): string => `${DIAS_LONGOS[diaDaSemana(iso)]}, ${ddmm(iso)}`;

const ehDiaIso = (v: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`)) && new Date(`${v}T12:00:00Z`).toISOString().slice(0, 10) === v;

/** Quantos dias o período tem (o primeiro e o último contam); 0 quando falta um dos dois ou o fim vem antes. */
export function diasDoPeriodo(de: string, ate: string): number {
  if (!ehDiaIso(de) || !ehDiaIso(ate) || ate < de) return 0;
  return diasEntre(de, ate) + 1;
}

/** O primeiro dia que o pedido pode ter: hoje, ou o dia seguinte ao fim do plano aprovado (D-PC-20). */
export function inicioMinimo(hoje: string, vigente: Pick<ContentPlan, 'to'> | null): string {
  if (!vigente) return hoje;
  const depois = somaDias(vigente.to, 1);
  return depois > hoje ? depois : hoje;
}

/** As semanas do plano, a partir do primeiro dia (a semana 1 começa nele, como o P47). */
export function semanasDoPlano(p: Pick<ContentPlan, 'from' | 'to'>): Array<{ n: number; de: string; ate: string }> {
  const total = Math.max(1, Math.ceil(diasDoPeriodo(p.from, p.to) / 7));
  return Array.from({ length: total }, (_, i) => {
    const de = somaDias(p.from, i * 7);
    const fim = somaDias(de, 6);
    return { n: i + 1, de, ate: fim < p.to ? fim : p.to };
  });
}

/** Em que semana do plano o dia cai (1 em diante). */
export const semanaDoDia = (p: Pick<ContentPlan, 'from'>, dia: string): number => Math.floor(diasEntre(p.from, dia) / 7) + 1;

/** A semana que a página abre: a de hoje, se o plano está nela; senão, a primeira. */
export function semanaInicial(p: Pick<ContentPlan, 'from' | 'to'>, hoje: string): number {
  if (hoje < p.from || hoje > p.to) return 1;
  return semanaDoDia(p, hoje);
}

// ------------------------------------------------------------------ o cartão da Agenda

export type EstadoDoCartao =
  | { tipo: 'desligado' }
  | { tipo: 'sem-plano'; ultimo: ContentPlan | null }
  | { tipo: 'montando' | 'proposto' | 'falhou'; plano: ContentPlan; vigente: ContentPlan | null }
  | { tipo: 'aprovado'; plano: ContentPlan };

/**
 * O que o cartão do plano mostra, pela lista dos últimos planos (do mais novo ao mais antigo): o que está montando ou
 * esperando a aprovação vem primeiro (um por marca, D-PC-20); depois, o pedido mais novo que falhou; depois, o aprovado no
 * ar. Fora de `disponivel` (a função desligada pela Liame, ou uma situação nova), o cartão não aparece.
 */
export function estadoDoCartao(r: Pick<ContentPlansResponse, 'availability' | 'plans'>): EstadoDoCartao {
  if (r.availability.status !== 'disponivel') return { tipo: 'desligado' };
  const vigente = r.plans.find((p) => p.status === 'aprovado') ?? null;
  const andamento = r.plans.find((p) => p.status === 'montando' || p.status === 'proposto');
  if (andamento) return { tipo: andamento.status === 'montando' ? 'montando' : 'proposto', plano: andamento, vigente };
  const maisNovo = r.plans[0] ?? null;
  if (maisNovo?.status === 'falhou') return { tipo: 'falhou', plano: maisNovo, vigente };
  if (vigente) return { tipo: 'aprovado', plano: vigente };
  return { tipo: 'sem-plano', ultimo: maisNovo };
}

/** "de seg 30/11 a dom 27/12 (28 dias)". */
export function periodoEmPalavras(p: Pick<ContentPlan, 'from' | 'to'>): string {
  const n = diasDoPeriodo(p.from, p.to);
  return `de ${diaCurto(p.from)} a ${diaCurto(p.to)} (${n} ${n === 1 ? 'dia' : 'dias'})`;
}

/**
 * Quem pode decidir o calendário e o que a frase diz a quem não pode (V128): aprova quem aprova post (`acoes.aprovar`);
 * troca e tira quem cria post (`campanhas.operar`).
 */
export function fraseDoProposto(podeAprovar: boolean, podeOperar: boolean): { titulo: string; texto: string } {
  const titulo = podeAprovar ? 'O calendário está pronto e espera a sua aprovação' : 'O calendário está pronto e espera a aprovação';
  let texto: string;
  if (podeAprovar && podeOperar) texto = 'Confira item por item, troque ou tire o que quiser e aprove.';
  else if (podeAprovar) texto = 'Confira item por item e aprove.';
  else if (podeOperar) texto = 'Confira item por item e troque ou tire o que quiser. Quem aprova os posts aprova o calendário.';
  else texto = 'Confira item por item. Quem aprova os posts aprova o calendário.';
  return { titulo, texto };
}

const FIM_DO_ULTIMO: Record<string, string> = { recusado: 'foi recusado', cancelado: 'foi cancelado', encerrado: 'terminou' };

/** A linha do último plano, no cartão sem plano: "O último plano, de 02/11 a 29/11, terminou." */
export function linhaDoUltimo(p: ContentPlan | null): string | null {
  const fim = p ? FIM_DO_ULTIMO[p.status] : undefined;
  return p && fim ? `O último plano, de ${ddmm(p.from)} a ${ddmm(p.to)}, ${fim}.` : null;
}

/** A situação do plano na tela: o rótulo e a classe do selo. */
export function situacaoDoPlano(status: string, podeAprovar: boolean): { rotulo: string; classe: string } {
  switch (status) {
    case 'montando':
      return { rotulo: 'Montando', classe: 'st--info' };
    case 'proposto':
      return { rotulo: podeAprovar ? 'Espera a sua aprovação' : 'Espera a aprovação', classe: 'st--aguardando' };
    case 'aprovado':
      return { rotulo: 'Aprovado', classe: 'st--concluido' };
    case 'falhou':
      return { rotulo: 'Não deu para montar', classe: 'st--perigo' };
    case 'recusado':
      return { rotulo: 'Recusado', classe: 'st--espera' };
    case 'cancelado':
      return { rotulo: 'Cancelado', classe: 'st--espera' };
    case 'encerrado':
      return { rotulo: 'Encerrado', classe: 'st--espera' };
    default:
      return { rotulo: status, classe: 'st--espera' };
  }
}

/** O custo de IA do plano: "US$ 0,11"; abaixo de meio centavo, "menos de US$ 0,01"; nulo antes de o Estrategista ser chamado. */
export function custoDeIa(usd: number | null): string | null {
  if (usd === null) return null;
  const micros = BigInt(Math.round(usd * 1_000_000));
  if (micros > 0n && micros < 5_000n) return `menos de ${usdDeMicros(10_000n)}`;
  return usdDeMicros(micros);
}

// ------------------------------------------------------------------ o pedido

export type Destaque = 'nenhum' | 'produto' | 'oferta' | 'evento';
export type CamposDoPedido = {
  inicio: string;
  fim: string;
  objetivo: Objetivo;
  destaque: Destaque;
  /** O código do produto do Regem. */
  produto: string;
  /** O texto da oferta de Minha marca. */
  oferta: string;
  eventoNome: string;
  eventoData: string;
  mix: MixPorSemana;
  tetoFeed: number;
  tetoStories: number;
  canais: { pagina: boolean; threads: boolean; google: boolean };
  /** O alvo da meta como o campo tem (D-PC-15): a proposta do sistema, que a pessoa ajusta. */
  meta: string;
};
export type CampoDoPedido = 'inicio' | 'fim' | 'objetivo' | 'destaque' | 'produto' | 'oferta' | 'evento' | 'mix' | 'teto' | 'canais' | 'meta';
export type ErrosDoPedido = Partial<Record<CampoDoPedido, string>>;
/** A ordem dos campos na gaveta (o foco vai ao primeiro com problema). */
export const ORDEM_DOS_CAMPOS: readonly CampoDoPedido[] = ['inicio', 'fim', 'objetivo', 'destaque', 'produto', 'oferta', 'evento', 'mix', 'teto', 'canais', 'meta'];

/** Os atalhos do intervalo (o P47): uma semana, duas, quatro e o máximo de 31 dias (D-PC-4). */
export const ATALHOS_DO_INTERVALO: ReadonlyArray<{ dias: number; rotulo: string }> = [
  { dias: 7, rotulo: '1 semana' },
  { dias: 14, rotulo: '2 semanas' },
  { dias: 28, rotulo: '4 semanas' },
  { dias: CONTENT_PLAN_MAX_DAYS, rotulo: '31 dias' },
];

/** A primeira segunda-feira depois de hoje (o plano novo começa numa semana inteira, como o P47). */
const proximaSegunda = (hoje: string): string => somaDias(inicioDaSemana(hoje), 7);

/** Os Stories desligados nesta conta (D-PC-95, a PC17): a linha do mix em 0 e desligada, com a frase do P51. */
export const STORIES_DESLIGADOS_NA_LINHA = 'Os Stories estão desligados nesta conta';
export const STORIES_DESLIGADOS_NO_PEDIDO = 'Os Stories estão desligados nesta conta: o plano sai sem Story.';

/** O mix sem Stories quando a função está desligada (o sugerido do objetivo, o "Pedir de novo"): nunca pede o que não sai. */
export const semStoriesSeDesligados = (mix: MixPorSemana, storiesLigados: boolean): MixPorSemana => (storiesLigados ? mix : { ...mix, story: 0 });

/** Por semana, a partir do total do plano (o pedido de antes, para "Pedir de novo"). */
function mixPorSemana(total: ContentPlan['mix'], dias: number): MixPorSemana {
  const d = Math.max(dias, 1);
  return Object.fromEntries(FORMATOS.map((f) => [f, Math.min(MAXIMO_POR_SEMANA[f], Math.round(((total[f] ?? 0) * 7) / d))])) as MixPorSemana;
}

/**
 * O pedido que a gaveta abre: 4 semanas a partir da próxima segunda (ou do dia seguinte ao plano aprovado), Engajamento,
 * o Instagram e a Página. Com `base` ("Pedir de novo" de um plano que falhou), o mesmo pedido, com o período empurrado
 * para o primeiro dia que pode. Com os Stories desligados nesta conta, o mix abre sem Story (D-PC-95).
 */
export function pedidoInicial(hoje: string, vigente: Pick<ContentPlan, 'to'> | null, base: ContentPlan | null = null, storiesLigados = true): CamposDoPedido {
  const campos = pedidoInicialComStories(hoje, vigente, base);
  return { ...campos, mix: semStoriesSeDesligados(campos.mix, storiesLigados) };
}

function pedidoInicialComStories(hoje: string, vigente: Pick<ContentPlan, 'to'> | null, base: ContentPlan | null): CamposDoPedido {
  const minimo = inicioMinimo(hoje, vigente);
  if (base) {
    const dias = Math.min(Math.max(diasDoPeriodo(base.from, base.to), 1), CONTENT_PLAN_MAX_DAYS);
    const inicio = base.from >= minimo ? base.from : minimo;
    const h = base.highlight;
    const objetivo: Objetivo = ehObjetivo(base.objective) ? base.objective : 'engajamento';
    return {
      inicio,
      fim: somaDias(inicio, dias - 1),
      objetivo,
      destaque: h ? h.kind : 'nenhum',
      produto: h?.kind === 'produto' ? h.ref : '',
      oferta: h?.kind === 'oferta' ? h.ref : '',
      eventoNome: h?.kind === 'evento' ? h.label.replace(/ \([^)]*\)$/, '') : '',
      eventoData: h?.kind === 'evento' && ehDiaIso(h.ref) ? h.ref : '',
      mix: mixPorSemana(base.mix, dias),
      tetoFeed: base.daily_cap.feed,
      tetoStories: Math.min(base.daily_cap.stories, 5),
      canais: { pagina: base.channels.includes('pagina'), threads: base.channels.includes('threads'), google: base.channels.includes('google') },
      meta: metaDoPedidoDeAntes(base, objetivo),
    };
  }
  const segunda = proximaSegunda(hoje);
  const inicio = vigente || segunda < minimo ? minimo : segunda;
  return {
    inicio,
    fim: somaDias(inicio, 27),
    objetivo: 'engajamento',
    destaque: 'nenhum',
    produto: '',
    oferta: '',
    eventoNome: '',
    eventoData: '',
    mix: { ...OBJETIVOS.engajamento.mix },
    tetoFeed: 1,
    tetoStories: 3,
    canais: { pagina: true, threads: false, google: false },
    meta: '',
  };
}

/** Quantos de cada formato no período inteiro: o que o servidor recebe (a R3 conta o plano todo). */
export function mixDoPeriodo(porSemana: MixPorSemana, dias: number): MixPorSemana {
  return Object.fromEntries(FORMATOS.map((f) => [f, Math.round((porSemana[f] * dias) / 7)])) as MixPorSemana;
}

const totalDe = (m: MixPorSemana): number => m.reels + m.carrossel + m.foto + m.story;
const feedDe = (m: MixPorSemana): number => m.reels + m.carrossel + m.foto;

/** "Por semana: 5 posts no feed e 5 Stories. No período (28 dias): 40 itens." (com os números à parte, para o negrito). */
export function textoDoMix(c: Pick<CamposDoPedido, 'mix' | 'inicio' | 'fim'>): { feed: string; stories: string; periodo: string | null } {
  const feed = feedDe(c.mix);
  const d = diasDoPeriodo(c.inicio, c.fim);
  const total = totalDe(mixDoPeriodo(c.mix, d));
  return {
    feed: `${feed} ${feed === 1 ? 'post' : 'posts'} no feed`,
    stories: `${c.mix.story} ${c.mix.story === 1 ? 'Story' : 'Stories'}`,
    periodo: d ? `${total} ${total === 1 ? 'item' : 'itens'}` : null,
  };
}

/** A dica do intervalo: quantos dias e de quando a quando. */
export function textoDoIntervalo(c: Pick<CamposDoPedido, 'inicio' | 'fim'>): string {
  const d = diasDoPeriodo(c.inicio, c.fim);
  if (!d) return `Escolha o começo e o fim. De 1 a ${CONTENT_PLAN_MAX_DAYS} dias.`;
  return `${d} ${d === 1 ? 'dia' : 'dias'}, de ${diaCurto(c.inicio)} a ${diaCurto(c.fim)}. Até ${CONTENT_PLAN_MAX_DAYS} dias.`;
}

/** O último dia que o fim pode ter, pelo começo (31 dias contando os dois). */
export const fimMaximo = (inicio: string): string => (ehDiaIso(inicio) ? somaDias(inicio, CONTENT_PLAN_MAX_DAYS - 1) : '');

/**
 * O que falta corrigir antes de pedir, campo a campo (as regras do servidor e as do P47): o começo de hoje em diante e
 * depois do plano aprovado; de 1 a 31 dias; pelo menos um formato, dentro do teto do dia; o produto, a oferta ou o nome do
 * evento quando o destaque pede.
 */
export function conferirPedido(c: CamposDoPedido, ctx: { hoje: string; vigente: Pick<ContentPlan, 'to'> | null; storiesLigados?: boolean }): ErrosDoPedido {
  const e: ErrosDoPedido = {};
  const minimo = inicioMinimo(ctx.hoje, ctx.vigente);
  if (!ehDiaIso(c.inicio)) e.inicio = 'Escolha o primeiro dia do plano.';
  else if (c.inicio < minimo) {
    e.inicio = ctx.vigente
      ? `Já há um plano até ${ddmm(ctx.vigente.to)}: o próximo começa em ${diaCurto(minimo)} ou depois.`
      : minimo === ctx.hoje
        ? 'O plano começa hoje ou depois.'
        : `O plano começa em ${diaCurto(minimo)} ou depois.`;
  }
  const d = diasDoPeriodo(c.inicio, c.fim);
  if (!ehDiaIso(c.fim)) e.fim = 'Escolha o último dia do plano.';
  else if (ehDiaIso(c.inicio) && c.fim < c.inicio) e.fim = 'O último dia vem depois do primeiro.';
  else if (d > CONTENT_PLAN_MAX_DAYS) e.fim = `No máximo ${CONTENT_PLAN_MAX_DAYS} dias: termine até ${diaCurto(fimMaximo(c.inicio))}.`;

  const feed = feedDe(c.mix);
  if (!totalDe(c.mix)) e.mix = 'Escolha pelo menos um formato.';
  else if (ctx.storiesLigados === false && c.mix.story > 0) e.mix = STORIES_DESLIGADOS_NO_PEDIDO;
  else if (feed > c.tetoFeed * 7) e.mix = `São ${feed} posts no feed por semana, e o teto é ${c.tetoFeed} por dia (${c.tetoFeed * 7} por semana). Tire algum ou suba o teto.`;
  else if (c.mix.story > c.tetoStories * 7)
    e.mix = c.tetoStories === 0 ? 'O teto de Stories está em 0 por dia. Tire os Stories ou suba o teto.' : `São ${c.mix.story} Stories por semana, e o teto é ${c.tetoStories} por dia. Tire algum ou suba o teto.`;
  else if (d && !totalDe(mixDoPeriodo(c.mix, d))) e.mix = `Em ${d} ${d === 1 ? 'dia' : 'dias'}, o mix por semana não dá nenhum item. Suba algum formato ou aumente o período.`;

  if (c.destaque === 'produto' && !c.produto) e.produto = c.objetivo === 'produto' ? 'Escolha o produto a divulgar.' : 'Escolha o produto do cardápio.';
  if (c.destaque === 'oferta' && !c.oferta.trim()) e.oferta = 'Escolha a oferta.';
  if (c.destaque === 'evento') {
    if (!c.eventoNome.trim()) e.evento = 'Diga o nome do evento.';
    else if (c.eventoData && (!ehDiaIso(c.eventoData) || (ehDiaIso(c.inicio) && c.eventoData < c.inicio) || (ehDiaIso(c.fim) && c.eventoData > c.fim))) e.evento = 'O dia do evento cai dentro do período do plano.';
  }
  const meta = conferirMeta(c.meta);
  if (meta) e.meta = meta;
  return e;
}

/** O destaque como o servidor guarda: o tipo, a referência (o código, a oferta, o dia do evento) e o nome que o Estrategista lê. */
function destaqueDoPedido(c: CamposDoPedido, produtos: ReadonlyArray<{ code: string; name: string }>): CreateContentPlanRequest['highlight'] {
  if (c.destaque === 'produto' && c.produto) {
    const nome = produtos.find((p) => p.code === c.produto)?.name ?? c.produto;
    return { kind: 'produto', ref: c.produto.slice(0, 200), label: nome.slice(0, 200) };
  }
  if (c.destaque === 'oferta' && c.oferta.trim()) return { kind: 'oferta', ref: c.oferta.trim().slice(0, 200), label: c.oferta.trim().slice(0, 200) };
  if (c.destaque === 'evento' && c.eventoNome.trim()) {
    const nome = c.eventoNome.trim();
    const quando = ehDiaIso(c.eventoData) ? ` (${diaCurto(c.eventoData)})` : '';
    return { kind: 'evento', ref: (ehDiaIso(c.eventoData) ? c.eventoData : nome).slice(0, 200), label: `${nome.slice(0, 200 - quando.length)}${quando}` };
  }
  return null;
}

/**
 * O corpo de `POST /v1/content/plans`: o mix vai pelo período inteiro (o Estrategista monta exatamente esse tanto) e a meta
 * na métrica do objetivo (D-PC-15).
 */
export function corpoDoPedido(c: CamposDoPedido, brandId: string, produtos: ReadonlyArray<{ code: string; name: string }> = []): CreateContentPlanRequest {
  const canais: CreateContentPlanRequest['channels'] = ['instagram'];
  if (c.canais.pagina) canais.push('pagina');
  if (c.canais.threads) canais.push('threads');
  if (c.canais.google) canais.push('google');
  const goal = metaDoPedido(c.objetivo, c.meta);
  return {
    ...(goal ? { goal } : {}),
    brand_id: brandId,
    from: c.inicio,
    to: c.fim,
    objective: c.objetivo,
    highlight: destaqueDoPedido(c, produtos),
    channels: canais,
    mix: mixDoPeriodo(c.mix, diasDoPeriodo(c.inicio, c.fim)),
    daily_cap: { feed: c.tetoFeed, stories: c.tetoStories, feed_gap_min: ESPACO_DO_FEED_MIN },
  };
}

const CAMPO_DO_CAMINHO: ReadonlyArray<[string, CampoDoPedido]> = [
  ['from', 'inicio'],
  ['to', 'fim'],
  ['objective', 'objetivo'],
  ['highlight', 'destaque'],
  ['channels', 'canais'],
  ['mix', 'mix'],
  ['daily_cap', 'teto'],
  ['goal', 'meta'],
];

/**
 * A recusa do servidor no campo certo: 422 `periodo-invalido` (o começo antes de hoje no fuso da loja, ou mais de 31 dias),
 * `canal-invalido`, `mix-vazio`, `stories-desligados`, `meta-fora-do-objetivo` e `meta-invalida`; 400 pelo caminho do campo; 409 `plano-em-andamento` no começo quando há um plano aprovado
 * que ainda vai até lá. O resto (outro plano montando, a função desligada, sem permissão, a rede) fica no topo da gaveta.
 */
export function erroDoPedido(p: Problema, corpo: Pick<CreateContentPlanRequest, 'from' | 'to'>, vigente: Pick<ContentPlan, 'to'> | null): { campo: CampoDoPedido | null; texto: string } {
  const texto = p.detail ?? p.errors?.[0]?.message ?? p.title;
  if (p.code === 'periodo-invalido') {
    const longo = corpo.to < corpo.from || diasDoPeriodo(corpo.from, corpo.to) > CONTENT_PLAN_MAX_DAYS;
    return { campo: longo ? 'fim' : 'inicio', texto };
  }
  if (p.code === 'canal-invalido') return { campo: 'canais', texto };
  if (p.code === 'mix-vazio' || p.code === 'stories-desligados') return { campo: 'mix', texto };
  if (p.code === 'meta-fora-do-objetivo' || p.code === 'meta-invalida') return { campo: 'meta', texto };
  if (p.code === 'plano-em-andamento' && vigente && corpo.from <= vigente.to) return { campo: 'inicio', texto };
  const caminho = p.errors?.[0]?.path ?? '';
  const porCaminho = CAMPO_DO_CAMINHO.find(([k]) => caminho === k || caminho.startsWith(`${k}.`));
  if (p.status === 400 && porCaminho) return { campo: porCaminho[1], texto: p.errors?.[0]?.message ?? texto };
  const comRastreio = p.status >= 500 && p.trace_id ? `${texto} Código de rastreio: ${p.trace_id}` : texto;
  return { campo: null, texto: comRastreio };
}

// ------------------------------------------------------------------ o calendário

const QUE_VALEM = new Set(['proposto', 'trocado', 'aprovado']);
/** O item vale no calendário (a pessoa não tirou): é o que a aprovação assina. */
export const itemVale = (i: Pick<ContentPlanItem, 'status'>): boolean => QUE_VALEM.has(i.status);

/** "2 Reels, 2 carrosséis, 1 foto e 5 Stories" (o Reels de teste à parte). */
export function contagemDosFormatos(itens: ReadonlyArray<Pick<ContentPlanItem, 'format' | 'trial_reel'>>): string {
  const c = { reels: 0, teste: 0, carrossel: 0, foto: 0, story: 0 };
  for (const i of itens) {
    if (i.trial_reel) c.teste += 1;
    else if (i.format in c) c[i.format as keyof typeof c] += 1;
  }
  const p: string[] = [];
  if (c.reels) p.push(`${c.reels} Reels`);
  if (c.teste) p.push(`${c.teste} Reels de teste`);
  if (c.carrossel) p.push(`${c.carrossel} ${c.carrossel === 1 ? 'carrossel' : 'carrosséis'}`);
  if (c.foto) p.push(`${c.foto} ${c.foto === 1 ? 'foto' : 'fotos'}`);
  if (c.story) p.push(`${c.story} ${c.story === 1 ? 'Story' : 'Stories'}`);
  return emFrase(p);
}

/** O mix do pedido (o plano inteiro) em palavras: "8 Reels, 8 carrosséis, 4 fotos e 20 Stories". */
export function mixEmPalavras(m: ContentPlan['mix']): string {
  const p: string[] = [];
  if (m.reels) p.push(`${m.reels} Reels`);
  if (m.carrossel) p.push(`${m.carrossel} ${m.carrossel === 1 ? 'carrossel' : 'carrosséis'}`);
  if (m.foto) p.push(`${m.foto} ${m.foto === 1 ? 'foto' : 'fotos'}`);
  if (m.story) p.push(`${m.story} ${m.story === 1 ? 'Story' : 'Stories'}`);
  return emFrase(p) || 'nenhum formato';
}

/** O teto do dia em palavras: "1 post no feed e 3 Stories por dia, com 3 horas entre dois posts do feed". */
export function tetoEmPalavras(t: ContentPlan['daily_cap']): string {
  const horas = Math.round(t.feed_gap_min / 6) / 10;
  const espaco = `${String(horas).replace('.', ',')} ${horas === 1 ? 'hora' : 'horas'}`;
  return `${t.feed} ${t.feed === 1 ? 'post' : 'posts'} no feed e ${t.stories} ${t.stories === 1 ? 'Story' : 'Stories'} por dia, com ${espaco} entre dois posts do feed`;
}

/** Os canais do plano em palavras: "Instagram e Página do Facebook". */
export const canaisEmPalavras = (canais: readonly string[]): string => emFrase(canais.map(nomeDoCanal));

/** Onde o item sai: o Story não vai ao Threads nem ao Perfil no Google (eles copiam o post do feed); o Reels de teste só vai a quem não segue. */
export function ondeSai(i: Pick<ContentPlanItem, 'format' | 'trial_reel' | 'collaborators'>, canais: readonly string[]): string {
  if (i.trial_reel) return 'Instagram, só para quem não segue';
  const lista = i.format === 'story' ? canais.filter((c) => c === 'instagram' || c === 'pagina') : canais;
  const com = i.collaborators?.length ? ` · com ${emFrase(i.collaborators)}` : '';
  return `${canaisEmPalavras(lista)}${com}`;
}

/** O destaque do pedido em palavras: "produto “TRIO 08”". */
export function destaqueEmPalavras(h: ContentPlan['highlight']): string | null {
  if (!h) return null;
  const tipo = h.kind === 'produto' ? 'produto' : h.kind === 'oferta' ? 'oferta' : 'evento';
  return `${tipo} “${h.label}”`;
}

const ORIGEM_DA_DATA: Record<string, string> = { liame: 'calendário comercial', pulso: 'Pulso' };

/** A data citada pelo item (`origem:AAAA-MM-DD:nome`) em palavras: "Natal, sex 25/12 (calendário comercial)". */
export function dataEmPalavras(ref: string | null): string | null {
  if (!ref) return null;
  const m = /^([a-z_]+):(\d{4}-\d{2}-\d{2}):(.+)$/.exec(ref);
  if (!m || !ehDiaIso(m[2]!)) return null;
  const origem = ORIGEM_DA_DATA[m[1]!];
  return `${m[3]!.trim()}, ${diaCurto(m[2]!)}${origem ? ` (${origem})` : ''}`;
}

/** O produto do item: o nome do ranking, quando a tela o tem, e o código do Regem. */
export function produtoEmPalavras(codigo: string | null, nomes: ReadonlyMap<string, string>): string | null {
  if (!codigo) return null;
  const nome = nomes.get(codigo);
  return nome ? `${nome} (código ${codigo} no Regem)` : `Código ${codigo} no Regem`;
}

/** A "Foto a produzir": o que fotografar, se é foto ou vídeo e o prazo (D-PC-24). */
export function fotoAProduzir(p: NonNullable<ContentPlanItem['photo_to_produce']>, hoje: string): { oQue: string; tipo: string; prazo: string; venceu: boolean } {
  const venceu = ehDiaIso(p.due) && p.due < hoje;
  return { oQue: p.what, tipo: p.format === 'video' ? 'vídeo' : 'foto', prazo: ehDiaIso(p.due) ? `até ${diaCurto(p.due)}` : 'sem prazo', venceu };
}

/**
 * O modelo de montagem do item em palavras (o código fica fora da tela). `montagem` (PC12, parte 1; a R8): o Reels do
 * calendário que leva fotos e sai como o vídeo montado pelo Liame.
 */
export function nomeDoModelo(modelo: string): string {
  return modelo === 'montagem' ? 'Vídeo montado com as fotos do produto' : modelo;
}

/** A mídia do item em uma frase. */
export function midiaEmPalavras(i: Pick<ContentPlanItem, 'photo_id' | 'photo_to_produce'> & { template?: string | null }, hoje: string): string {
  if (i.photo_to_produce) {
    const f = fotoAProduzir(i.photo_to_produce, hoje);
    return `Foto a produzir: ${f.oQue} (${f.tipo}), prazo ${f.prazo}${f.venceu ? ', já passou' : ''}`;
  }
  if (i.photo_id && i.template === 'montagem') return 'Fotos de Fotos, montadas em vídeo pelo Liame';
  return i.photo_id ? 'Foto ou vídeo de Fotos' : 'Sem mídia escolhida';
}

export type ResumoDaRegra = { regra: string; nome: string; texto: string; total: number; ok: number; notas: string[] };

/**
 * As regras conferidas no calendário (só os itens que valem): quantos passaram em cada uma e as notas que não são o "ok"
 * padrão (a falha, o aviso do cardápio ainda não lido), sem repetir.
 */
export function resumoDasRegras(itens: ReadonlyArray<Pick<ContentPlanItem, 'status' | 'checks'>>): ResumoDaRegra[] {
  const valem = itens.filter(itemVale);
  return REGRAS.map((r) => {
    const checks = valem.flatMap((i) => i.checks.filter((c) => c.rule === r.regra));
    const falhas = checks.filter((c) => !c.ok).map((c) => c.note);
    const avisos = checks.filter((c) => c.ok && /ainda não|confere antes/i.test(c.note)).map((c) => c.note);
    return { ...r, total: checks.length, ok: checks.filter((c) => c.ok).length, notas: [...new Set([...falhas, ...avisos])].slice(0, 3) };
  });
}

/** O que muda no item com a alternativa: o mesmo dia, hora e formato; a ideia, o pilar, a mídia e o porquê. */
export function linhaDaAlternativa(a: ContentPlanAlternative, hoje: string): string {
  return `${nomeDoPilar(a.pillar)} · ${nomeDaMetrica(a.metric)} · ${midiaEmPalavras(a, hoje)}`;
}

/** As trocas que sobram no plano. */
export const trocasQueSobram = (p: Pick<ContentPlan, 'swaps_used'>): number => Math.max(0, TROCAS_POR_PLANO - p.swaps_used);

/**
 * A recusa de uma ação no calendário em palavras, e se a tela precisa ler o plano de novo (o calendário mudou, o item ou a
 * alternativa não está mais lá, o plano saiu de "espera a aprovação").
 */
export function erroDaAcao(p: Problema): { texto: string; reler: boolean } {
  const texto = p.status >= 500 && p.trace_id ? `${p.detail ?? p.title} Código de rastreio: ${p.trace_id}` : (p.detail ?? p.errors?.[0]?.message ?? p.title);
  const reler = ['plano-mudou', 'plano-nao-aprovavel', 'plano-nao-recusavel', 'plano-nao-cancelavel', 'plano-nao-editavel', 'item-sem-mudanca', 'item-fora', 'alternativa-indisponivel', 'alternativas-em-andamento', 'trocas-esgotadas', 'plano-vazio', 'nao-encontrado'].includes(p.code);
  return { texto, reler };
}
