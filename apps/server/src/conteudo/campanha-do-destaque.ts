import { createHash } from 'node:crypto';
import { CAMPAIGN_SUGGESTION_RULES as R, instagramKindForCampaign, type NewCampaignInstagramKind } from '@liame/contracts';
import type { RegraDoCupom } from '../actions/regem-cupom.js';
import { bloqueioDaLegenda, type CupomDoEstado } from '../campanhas/campanha-nova-plano.js';
import { HORA_DO_AJUSTE } from './ajuste.js';
import { instanteLocal, segundaDaSemana, somarDias } from './pecas.js';

// A campanha do destaque do plano de conteúdo (PC9, parte 3; `plano-conteudo.md` §8 e §10; protótipo P50 aprovado pelo
// dono em 30/11/2026, D-PC-59, D-PC-60 e D-PC-61). Contas puras, sem banco, sem IA e sem a Meta:
//   - quando a campanha do destaque vale (D-PC-59): o plano com destaque (produto, oferta ou evento) ou com o objetivo
//     "Divulgar um produto"; os itens do destaque no calendário; as segundas das escolhas (às 9h, com o ajuste da semana,
//     cada uma conferindo os posts da semana anterior), até a última segunda dentro do plano;
//   - a escolha (D-PC-60): entre os posts do destaque daquela semana que a Meta deixa impulsionar (o Story não entra; a
//     regra única da parte 1, `instagramKindForCampaign`), os "Acima da conta" na medida de 48 horas da PC8; empate, mais
//     pedidos confirmados; depois, a maior diferença (`diff_pct`); nenhum acima, sem campanha naquela semana;
//   - o cupom exclusivo (D-PC-61): só do destaque de oferta, com o mesmo desconto do cupom do Regem que a oferta cita
//     (nunca um desconto novo), só com a ligação que cria cupom e a escrita no Regem ligada; sem isso, o link rastreado.

/** O destaque da campanha: o do plano, ou "Divulgar um produto" sem destaque (`objetivo`). */
export type TipoDoDestaque = 'produto' | 'oferta' | 'evento' | 'objetivo';
export type DestaqueDoPlano = { kind: TipoDoDestaque; ref: string | null; label: string | null };

/** O plano tem a campanha do destaque (D-PC-59)? O destaque dele, ou "Divulgar um produto" sem destaque; nulo sem nenhum. */
export function destaqueDoPlano(p: { objective: string; highlight: { kind: string; ref: string; label: string } | null }): DestaqueDoPlano | null {
  const h = p.highlight;
  if (h && (h.kind === 'produto' || h.kind === 'oferta' || h.kind === 'evento')) return { kind: h.kind, ref: h.ref, label: h.label };
  if (p.objective === 'produto') return { kind: 'objetivo', ref: null, label: null };
  return null;
}

/**
 * O item do calendário é um post do destaque? O item não guarda o destaque (o Estrategista recebe o destaque pedido e o
 * põe "mais vezes que os outros temas"), então o código decide pelo que o item guarda (acréscimo do código, V177):
 *   - destaque de produto: o item do produto (o código do Regem do destaque);
 *   - destaque de oferta: o item do pilar `oferta`, ou o do produto que a oferta cita pelo nome (`produtoDaOferta`);
 *   - destaque de evento: o item do pilar `data`;
 *   - "Divulgar um produto" sem destaque: o item do pilar `produto`.
 */
export function itemDoDestaque(item: { pillar: string; product_code: string | null }, d: DestaqueDoPlano, produtoDaOferta: string | null): boolean {
  switch (d.kind) {
    case 'produto':
      return d.ref !== null && item.product_code === d.ref;
    case 'oferta':
      return item.pillar === 'oferta' || (produtoDaOferta !== null && item.product_code === produtoDaOferta);
    case 'evento':
      return item.pillar === 'data';
    default:
      return item.pillar === 'produto';
  }
}

// ------------------------------------------------------------ as segundas da escolha (D-PC-59)

/**
 * As segundas-feiras em que a escolha sai (às 9h, no fuso da loja): a segunda depois de cada semana do plano, enquanto
 * ela ainda está dentro do plano (a escolha de depois do último dia não teria campanha "junto do plano"). A primeira
 * confere os posts da 1ª semana; sem post acima, a seguinte confere os da 2ª, e assim até a última.
 */
export function segundasDaEscolha(plano: { de: string; ate: string }): string[] {
  const segundas: string[] = [];
  for (let s = somarDias(segundaDaSemana(plano.de), 7); s <= plano.ate; s = somarDias(s, 7)) segundas.push(s);
  return segundas;
}

/** A hora da escolha de uma segunda: às 9h no fuso da loja, a mesma do ajuste da semana (D-PC-28). */
export const horaDaEscolha = (segunda: string, fuso: string): Date => instanteLocal(segunda, HORA_DO_AJUSTE, fuso);

export type SituacaoDaCampanhaDoDestaque = 'a_escolher' | 'escolhido' | 'sem_acima' | 'sem_campanha';

/**
 * A situação da campanha do destaque no calendário: escolhida (uma por plano); sem post acima nas escolhas feitas, com
 * outra segunda pela frente (`sem_acima`, a escolha passa para a semana seguinte) ou sem nenhuma (`sem_campanha`: o plano
 * termina sem a campanha); senão, a escolher, com a próxima segunda. As escolhas que falharam não contam.
 */
export function situacaoDaCampanhaDoDestaque(
  plano: { de: string; ate: string },
  escolhas: ReadonlyArray<{ week_start: string; status: string }>,
): { situacao: SituacaoDaCampanhaDoDestaque; proxima: string | null } {
  if (escolhas.some((e) => e.status === 'escolhido')) return { situacao: 'escolhido', proxima: null };
  const decididas = new Set(escolhas.filter((e) => e.status === 'sem_acima').map((e) => e.week_start));
  // A próxima: a primeira segunda da escolha ainda sem decisão (a que falhou tenta de novo).
  const proxima = segundasDaEscolha(plano).find((s) => !decididas.has(s)) ?? null;
  if (!proxima) return { situacao: 'sem_campanha', proxima: null };
  return { situacao: decididas.size ? 'sem_acima' : 'a_escolher', proxima };
}

// ------------------------------------------------------------ a escolha (D-PC-60)

/** Um post do destaque daquela semana, com o que a régua usa. */
export type CandidatoDoDestaque = {
  item_id: string;
  format: string;
  day: string;
  time: string;
  idea: string;
  metric: string;
  /** O post do Instagram que saiu (o id e o tipo na leitura de "Do seu Instagram"); nulos se não saiu ou não está na leitura. */
  media_id: string | null;
  instagram_kind: string | null;
  published_at: string | null;
  /** A legenda do post, como a leitura de "Do seu Instagram" guarda; nula se o post não está na leitura. */
  caption: string | null;
  /** A medida de 48 horas da PC8; nula antes de ela nascer. */
  measure: { status: string; result: string | null; value: number | null; baseline: number | null; diff_pct: number | null } | null;
  /** Os pedidos confirmados pelo link do post e a receita no caixa, até a hora da escolha; nulos sem o link. */
  orders: number | null;
  revenue_micros: number | null;
  /** O post já tem uma campanha pedida, criando ou criada; a Meta já respondeu que ele não pode virar anúncio. */
  com_campanha: boolean;
  recusado: boolean;
};

/**
 * O veredito de cada post: `escolhido` e `entra` (acima da conta, que a Meta deixa impulsionar), ou por que não: o Story
 * (`story`), o tipo que não vira campanha (`nao_vira_anuncio`), a legenda que cita bebida alcoólica (`legenda_com_bebida`,
 * D-A4-59), o que não saiu ou saiu da leitura (`nao_saiu`), a medida de 48 horas que ainda não saiu (`medindo`), o selo
 * dela (`na_media`, `abaixo`, `sem_media`, `sem_numero`), o post que já tem campanha (`com_campanha`), o que a Meta recusou
 * (`meta_recusou`) e o que passou da janela de 7 dias (`fora_da_janela`).
 */
export type VereditoDoDestaque =
  | 'escolhido'
  | 'entra'
  | 'story'
  | 'nao_vira_anuncio'
  | 'legenda_com_bebida'
  | 'nao_saiu'
  | 'medindo'
  | 'na_media'
  | 'abaixo'
  | 'sem_media'
  | 'sem_numero'
  | 'com_campanha'
  | 'meta_recusou'
  | 'fora_da_janela';

export type LinhaDaEscolha = CandidatoDoDestaque & { verdict: VereditoDoDestaque; position: number | null; kind: NewCampaignInstagramKind | null };

const HORA_MS = 3_600_000;

/** O veredito de um post antes do desempate (nulo: entra). */
function porQueNao(c: CandidatoDoDestaque, agora: Date): VereditoDoDestaque | null {
  // A Meta deixa impulsionar (o Story não entra: some em 24 horas, e a leitura não o guarda; D-PC-60).
  if (c.format === 'story') return 'story';
  if (!c.media_id || !c.published_at) return 'nao_saiu';
  if (!c.instagram_kind) return 'nao_saiu';
  if (!instagramKindForCampaign(c.instagram_kind)) return 'nao_vira_anuncio';
  // A legenda vai como está no anúncio, sem lugar para a cláusula de advertência (D-A4-59).
  if (bloqueioDaLegenda(c.caption)) return 'legenda_com_bebida';
  // Os "Acima da conta" na medida de 48 horas do plano (`content_plan_measure.result = 'acima'`).
  if (!c.measure || c.measure.status !== 'feito' || c.measure.result === null) return 'medindo';
  if (c.measure.result !== 'acima') return c.measure.result as VereditoDoDestaque;
  if (c.com_campanha) return 'com_campanha';
  if (c.recusado) return 'meta_recusou';
  // A campanha sai do post ainda na janela (D-PC-57: até 7 dias depois de publicado).
  if (agora.getTime() - Date.parse(c.published_at) > R.windowDays * 24 * HORA_MS) return 'fora_da_janela';
  return null;
}

/**
 * A escolha do melhor post do destaque (D-PC-60): entre os que entram, mais pedidos confirmados primeiro (sem o link,
 * zero); empate, a maior diferença contra a conta; empate de novo, o que saiu primeiro (e o item, para ser sempre o
 * mesmo). Nenhum entra: sem campanha naquela semana. As linhas voltam na ordem do calendário.
 */
export function escolherODestaque(candidatos: readonly CandidatoDoDestaque[], agora: Date): { escolhido: LinhaDaEscolha | null; linhas: LinhaDaEscolha[] } {
  const vereditos = new Map(candidatos.map((c) => [c.item_id, porQueNao(c, agora)]));
  const entram = candidatos
    .filter((c) => vereditos.get(c.item_id) === null)
    .sort(
      (a, b) =>
        (b.orders ?? 0) - (a.orders ?? 0) ||
        (b.measure?.diff_pct ?? 0) - (a.measure?.diff_pct ?? 0) ||
        Date.parse(a.published_at!) - Date.parse(b.published_at!) ||
        a.item_id.localeCompare(b.item_id),
    );
  const posicao = new Map(entram.map((c, i) => [c.item_id, i + 1]));
  const linhas: LinhaDaEscolha[] = [...candidatos]
    .sort((a, b) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time) || a.item_id.localeCompare(b.item_id))
    .map((c) => {
      const p = posicao.get(c.item_id) ?? null;
      return { ...c, kind: c.instagram_kind ? instagramKindForCampaign(c.instagram_kind) : null, position: p, verdict: p === 1 ? 'escolhido' : p !== null ? 'entra' : vereditos.get(c.item_id)! };
    });
  return { escolhido: linhas.find((l) => l.verdict === 'escolhido') ?? null, linhas };
}

// ------------------------------------------------------------ o porquê da escolhida (D-PC-65: com os números)

const PALAVRA_DO_FORMATO: Readonly<Record<string, { o: string; nome: string }>> = {
  reels: { o: 'o Reels', nome: 'Reels' },
  carrossel: { o: 'o carrossel', nome: 'carrossel' },
  foto: { o: 'a foto', nome: 'foto' },
  story: { o: 'o Story', nome: 'Story' },
};
const DIAS_DA_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] as const;
const diaCurto = (dia: string): string => `${DIAS_DA_SEMANA[new Date(`${dia}T12:00:00Z`).getUTCDay()]} ${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
const reais = (micros: number): string => `R$ ${(micros / 1_000_000).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const umaCasa = (n: number): string => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/** O nome do destaque nas frases ("o destaque", "TRIO10", "o produto"). */
export function nomeDoDestaqueNaFrase(d: DestaqueDoPlano): string {
  return d.label ? `“${d.label}”` : d.kind === 'objetivo' ? 'do produto' : 'do destaque';
}

/**
 * O porquê da escolhida, com os números da medida de 48 horas e do caixa, e a fonte: a medida de quem venceu, os pedidos e,
 * quando outro post também ficou acima, por que este ganhou (os pedidos ou a diferença).
 */
export function porqueDoDestaque(
  escolhido: LinhaDaEscolha,
  linhas: readonly LinhaDaEscolha[],
  e: { destaque: DestaqueDoPlano; semana: number; numero: (metric: string, value: number) => string },
): { text: string; source: string } {
  const m = escolhido.measure!;
  const f = PALAVRA_DO_FORMATO[escolhido.format] ?? { o: 'o post', nome: 'post' };
  const medida =
    m.value !== null && m.baseline !== null && m.diff_pct !== null
      ? `${e.numero(escolhido.metric, m.value)} em 48 horas, contra ${umaCasa(m.baseline)} da conta: ${umaCasa(m.diff_pct)}% acima`
      : 'acima da conta em 48 horas';
  const pedidos =
    escolhido.orders === null
      ? 'o post não tem link rastreado, então os pedidos não contam'
      : escolhido.orders === 0
        ? 'sem pedido pelo link do post'
        : `${escolhido.orders} ${escolhido.orders === 1 ? 'pedido confirmado' : 'pedidos confirmados'} pelo link do post${escolhido.revenue_micros !== null ? ` (${reais(escolhido.revenue_micros)} no caixa do Regem)` : ''}`;
  const partes = [`O melhor post ${e.destaque.label ? `de ${nomeDoDestaqueNaFrase(e.destaque)}` : nomeDoDestaqueNaFrase(e.destaque)} na semana ${e.semana}: ${f.o} de ${diaCurto(escolhido.day)} ficou acima da conta (${medida}) e teve ${pedidos}.`];
  const segundo = linhas.find((l) => l.verdict === 'entra');
  if (segundo) {
    const s = PALAVRA_DO_FORMATO[segundo.format] ?? { o: 'o post', nome: 'post' };
    const pelos = (escolhido.orders ?? 0) > (segundo.orders ?? 0) ? 'pelos pedidos' : 'pela diferença contra a conta';
    const dele = segundo.orders ? `com ${segundo.orders} ${segundo.orders === 1 ? 'pedido' : 'pedidos'}` : 'sem pedido';
    partes.push(`${s.o.charAt(0).toUpperCase()}${s.o.slice(1)} de ${diaCurto(segundo.day)} também ficou acima, ${dele}: ${f.o} ganha ${pelos}.`);
  }
  return { text: partes.join(' '), source: 'A medida de 48 horas do plano (PC8) e o caixa do Regem, pelo link do post.' };
}

// ------------------------------------------------------------ o cupom exclusivo (D-PC-61)

/** Um cupom da lista do Liame (o que a leitura do Regem guarda), só o que a cópia usa. */
export type CupomDaLista = {
  id: string;
  code: string;
  kind: string;
  percent: string | null;
  value_micros: string | number | null;
  max_discount_micros: string | number | null;
  min_order_micros: string | number | null;
  valid_until: string | null;
  active: boolean;
  conditions: Record<string, unknown> | null;
};

/**
 * O cupom do Regem que a oferta cita (o desconto da oferta, D-PC-61): o código inteiro escrito no texto da oferta, de um
 * cupom ativo da loja que ainda vale hoje. Um só: sem nenhum, ou com dois cupons diferentes citados, nulo (a oferta não diz
 * qual desconto copiar). As ofertas de Minha marca são texto livre; o código é a única ligação que o texto tem com o Regem.
 */
export function cupomDaOferta(textoDaOferta: string, cupons: readonly CupomDaLista[], hoje: string): CupomDaLista | null {
  const texto = ` ${textoDaOferta.toLocaleUpperCase('pt-BR').replace(/[^A-Z0-9]+/g, ' ')} `;
  const citados = cupons.filter((c) => c.active && (c.valid_until === null || c.valid_until >= hoje) && c.code.length >= 3 && texto.includes(` ${c.code} `));
  const codigos = [...new Set(citados.map((c) => c.code))];
  return codigos.length === 1 ? citados[0]! : null;
}

/** O que o cupom criado pela API do Regem não carrega: só o limite por cliente passa (contrato de cupons §3.3). */
function condicaoQueNaoPassa(conditions: Record<string, unknown> | null): boolean {
  if (!conditions) return false;
  return conditions.somente_novos === true || (conditions.min_dias_sem_compra !== null && conditions.min_dias_sem_compra !== undefined);
}

const inteiro = (v: string | number | null): number | null => (v === null || v === undefined ? null : Number(v));
const MICROS_POR_CENTAVO = 10_000;

/** O desconto do cupom da oferta, como o contrato de cupons cria (o tipo, o valor, o teto, o mínimo e o limite por cliente). */
export type DescontoDoCupom = {
  kind: 'percentual' | 'valor' | 'frete_gratis';
  percent: string | null;
  value_micros: number | null;
  max_discount_micros: number | null;
  min_order_micros: number | null;
  max_per_customer: number | null;
};

/** O desconto do cupom da oferta, copiado; nulo quando ele tem uma regra que a criação não carrega (nunca um desconto novo). */
export function descontoCopiado(c: CupomDaLista): DescontoDoCupom | null {
  if (c.kind !== 'percentual' && c.kind !== 'valor' && c.kind !== 'frete_gratis') return null;
  if (condicaoQueNaoPassa(c.conditions)) return null;
  if (c.kind === 'percentual' && c.percent === null) return null;
  if (c.kind === 'valor' && inteiro(c.value_micros) === null) return null;
  // O dinheiro vai ao Regem em centavos: com fração de centavo, a cópia não seria exata.
  for (const m of [c.value_micros, c.max_discount_micros, c.min_order_micros]) {
    const n = inteiro(m);
    if (n !== null && n % MICROS_POR_CENTAVO !== 0) return null;
  }
  const porCliente = c.conditions?.max_por_cliente;
  return {
    kind: c.kind,
    percent: c.kind === 'percentual' ? Number(c.percent).toFixed(2) : null,
    value_micros: c.kind === 'valor' ? inteiro(c.value_micros) : null,
    max_discount_micros: inteiro(c.max_discount_micros),
    min_order_micros: inteiro(c.min_order_micros),
    max_per_customer: typeof porCliente === 'number' && Number.isInteger(porCliente) && porCliente > 0 ? porCliente : null,
  };
}

/**
 * O código do cupom exclusivo: `LIAME` e 5 letras ou números tirados do plano (uma campanha do destaque por plano: o
 * mesmo código no calendário, na sugestão e no pedido; a repetição do pedido não inventa outro). Se o código já existir
 * na loja, o Regem recusa (409) e o cupom não nasce.
 */
export function codigoDoCupomDoDestaque(planoId: string): string {
  const n = BigInt(`0x${createHash('sha256').update(`cupom-do-destaque:${planoId}`).digest('hex').slice(0, 16)}`);
  return `LIAME${n.toString(36).toUpperCase().padStart(5, '0').slice(-5)}`;
}

/**
 * Como o cupom exclusivo da campanha do destaque sairia (D-PC-61), em código:
 *   - `exclusivo`: o cupom só da campanha, com o mesmo desconto do cupom da oferta;
 *   - `sem_oferta`: o destaque não é uma oferta (produto sem oferta, evento ou "Divulgar um produto"): sem cupom;
 *   - `sem_regem`: a loja da campanha não está ligada ao Regem (o cupom vive lá);
 *   - `sem_cupom_da_oferta`: a oferta não cita (pelo código) um cupom do Regem da loja que vale hoje;
 *   - `cupom_da_oferta_nao_copia`: o cupom da oferta tem uma regra que a criação pela API não carrega;
 *   - `sem_cupons_criar`: a ligação com o Regem não cria cupom (falta "Criar cupons" na autorização);
 *   - `escrita_desligada`: a criação de cupom no Regem não está ligada para a empresa.
 * Sem o `exclusivo`, a campanha vai com o link rastreado, e a tela diz por quê.
 */
export type SituacaoDoCupomDoDestaque = 'exclusivo' | 'sem_oferta' | 'sem_regem' | 'sem_cupom_da_oferta' | 'cupom_da_oferta_nao_copia' | 'sem_cupons_criar' | 'escrita_desligada';

export type CupomDoDestaque = { status: SituacaoDoCupomDoDestaque; code: string | null; source: { code: string; coupon_id: string } | null; discount: DescontoDoCupom | null };

export function cupomDoDestaque(e: {
  destaque: DestaqueDoPlano;
  planoId: string;
  /** A conta do Regem da loja (conectada) e se a ligação cria cupom; nula sem a loja no Regem. */
  loja: { podeCriar: boolean } | null;
  escritaLigada: boolean;
  cupons: readonly CupomDaLista[];
  hoje: string;
}): CupomDoDestaque {
  const nada = (status: SituacaoDoCupomDoDestaque, fonte: CupomDaLista | null = null): CupomDoDestaque => ({
    status,
    code: null,
    source: fonte ? { code: fonte.code, coupon_id: fonte.id } : null,
    discount: null,
  });
  if (e.destaque.kind !== 'oferta' || !e.destaque.ref) return nada('sem_oferta');
  if (!e.loja) return nada('sem_regem');
  const fonte = cupomDaOferta(`${e.destaque.ref} ${e.destaque.label ?? ''}`, e.cupons, e.hoje);
  if (!fonte) return nada('sem_cupom_da_oferta');
  const desconto = descontoCopiado(fonte);
  if (!desconto) return nada('cupom_da_oferta_nao_copia', fonte);
  if (!e.loja.podeCriar) return { ...nada('sem_cupons_criar', fonte), discount: desconto };
  if (!e.escritaLigada) return { ...nada('escrita_desligada', fonte), discount: desconto };
  return { status: 'exclusivo', code: codigoDoCupomDoDestaque(e.planoId), source: { code: fonte.code, coupon_id: fonte.id }, discount: desconto };
}

/**
 * A regra do cupom exclusivo como o contrato de cupons cria (§3.3): o código, o nome, o mesmo desconto da oferta, de hoje
 * até o fim da campanha (sem passar do fim do cupom da oferta: depois dele, seria um desconto que a loja não dá).
 */
export function regraDoCupomExclusivo(
  c: { code: string; discount: DescontoDoCupom; sourceCode: string; sourceValidUntil: string | null },
  de: string,
  fimDaCampanha: string,
): RegraDoCupom & CupomDoEstado['regra'] {
  const d = c.discount;
  const ate = c.sourceValidUntil && c.sourceValidUntil < fimDaCampanha ? c.sourceValidUntil : fimDaCampanha;
  const centavos = (m: number | null): number | undefined => (m === null ? undefined : m / MICROS_POR_CENTAVO);
  return {
    codigo: c.code,
    nome: `Campanha do destaque · ${c.sourceCode}`.slice(0, 80),
    tipo: d.kind,
    ...(d.kind === 'percentual' && d.percent ? { percentual: d.percent } : {}),
    ...(d.kind === 'valor' && d.value_micros !== null ? { valor_centavos: centavos(d.value_micros)! } : {}),
    ...(d.max_discount_micros !== null && d.max_discount_micros > 0 ? { teto_desconto_centavos: centavos(d.max_discount_micros)! } : {}),
    ...(d.min_order_micros !== null && d.min_order_micros > 0 ? { pedido_minimo_centavos: centavos(d.min_order_micros)! } : {}),
    valido_de: de,
    valido_ate: ate < de ? de : ate,
    ...(d.max_per_customer !== null ? { condicoes: { max_por_cliente: d.max_per_customer } } : {}),
  };
}

/** O link do cardápio com o cupom já aplicado: o cardápio do Regem põe no carrinho o cupom do link (`?cupom=`). */
export function linkComOCupom(link: string, codigo: string): string {
  const u = new URL(link);
  u.searchParams.set('cupom', codigo);
  return u.toString();
}
