import type {
  CampaignHighlightCoupon,
  CampaignSuggestion,
  ContentPlanCampaign,
  ContentPlanCampaignsSummary,
  ContentPlanHighlightCampaign,
  HighlightCandidate,
  HighlightChoice,
} from '@liame/contracts';
import { OBJETIVOS as OBJETIVOS_DA_CAMPANHA, palavrasDoPost } from '@/components/criativos/campanha-nova-textos';
import { inteiro, reaisDeMicros } from '@/lib/formato';
import { type Conferida, conferidasDoPost, diaCurto, diaEHora } from './sugestoes-textos';

// As palavras da campanha do destaque e das campanhas do plano (PC9, parte 3; mockups/prototipo-campanhas-do-plano.html, P50
// aprovado em 30/11/2026; D-PC-59, D-PC-60, D-PC-61, D-PC-63 e D-PC-64). Contas puras, sem rede: o servidor decide a
// escolha, o cupom e os números (só código, nenhuma IA); aqui só se escreve o que ele respondeu, com o gênero de cada post
// junto do nome (V121) e as datas no fuso da loja.

type Destaque = Pick<ContentPlanHighlightCampaign, 'kind' | 'label'>;

/** O destaque nas frases: "a oferta “TRIO10”", "o produto “Trio Kids”", "o evento “Aniversário”", "o produto do plano". */
export function oDestaque(d: Destaque): string {
  const nome = d.label ? ` “${d.label}”` : '';
  if (d.kind === 'oferta') return `a oferta${nome}`;
  if (d.kind === 'evento') return `o evento${nome}`;
  if (d.kind === 'produto') return `o produto${nome}`;
  return 'o produto do plano';
}
/** O destaque depois de "de" ("do TRIO10", "do destaque"). */
export const doDestaque = (d: Destaque): string => (d.label ? `de “${d.label}”` : 'do destaque');

/** O rótulo da sugestão do destaque: "Campanha do destaque · TRIO10". */
export const rotuloDoDestaque = (d: Destaque): string => (d.label ? `Campanha do destaque · ${d.label}` : 'Campanha do destaque');

const FORMATO: Readonly<Record<string, { nome: string; o: string }>> = {
  reels: { nome: 'Reels', o: 'o Reels' },
  carrossel: { nome: 'Carrossel', o: 'o carrossel' },
  foto: { nome: 'Foto', o: 'a foto' },
  story: { nome: 'Story', o: 'o Story' },
};
export const nomeDoFormato = (f: string): string => FORMATO[f]?.nome ?? f;
const oFormato = (f: string): string => FORMATO[f]?.o ?? 'o post';
const comMaiuscula = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);

/** "seg 30/11, 18:00" de um item (o dia e a hora no fuso da loja). */
export const quandoDoItem = (c: Pick<HighlightCandidate, 'day' | 'time'>): string => `${diaCurto(c.day)}, ${c.time}`;

// ------------------------------------------------------------------ o cupom exclusivo (D-PC-61)

/** O desconto em palavras: "10% de desconto", "R$ 5,00 de desconto", "frete grátis". */
export function descontoEmPalavras(d: NonNullable<CampaignHighlightCoupon['discount']>): string {
  if (d.kind === 'percentual' && d.percent) return `${Number(d.percent).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}% de desconto`;
  if (d.kind === 'valor' && d.value_micros !== null) return `${reaisDeMicros(String(d.value_micros))} de desconto`;
  if (d.kind === 'frete_gratis') return 'frete grátis';
  return 'o desconto do cupom da oferta';
}

/** Por que o cupom exclusivo não sai (o link rastreado no lugar), em palavras curtas e na frase do aviso. */
const SEM_CUPOM: Readonly<Record<string, { curto: string; frase: string; ligacao: boolean }>> = {
  sem_cupons_criar: { curto: 'a ligação com o Regem não cria cupom', frase: 'a ligação com o Regem não cria cupom (falta "Criar cupons" na autorização)', ligacao: true },
  escrita_desligada: { curto: 'a criação de cupom no Regem não está ligada', frase: 'a criação de cupom no Regem não está ligada para a sua empresa', ligacao: false },
  sem_regem: { curto: 'a loja não está ligada ao Regem', frase: 'a loja da campanha não está ligada ao Regem, onde o cupom vive', ligacao: true },
  sem_cupom_da_oferta: { curto: 'a oferta não cita um cupom do Regem', frase: 'a oferta não cita, pelo código, um cupom do Regem que vale hoje: o Liame não sabe qual desconto copiar', ligacao: false },
  cupom_da_oferta_nao_copia: { curto: 'o cupom da oferta não se copia', frase: 'o cupom da oferta tem uma regra que a criação pelo Liame não carrega (só para clientes novos, por exemplo)', ligacao: false },
  sem_oferta: { curto: 'o destaque não é uma oferta', frase: 'o destaque não é uma oferta', ligacao: false },
};

/** A linha "Cupom" da proposta (D-PC-61): o código e o desconto, ou "Sem cupom" com o porquê. */
export function linhaDoCupom(c: CampaignHighlightCoupon): [string, string, string] {
  if (c.status === 'exclusivo' && c.code && c.discount) {
    return ['Cupom', c.code, `só da campanha: ${descontoEmPalavras(c.discount)}${c.source_code ? `, como o ${c.source_code}` : ''}`];
  }
  return ['Cupom', 'Sem cupom', SEM_CUPOM[c.status]?.curto ?? 'a campanha vai com o link rastreado'];
}

/**
 * O aviso do cupom que não sai, para a sugestão de oferta (P50, estado "Sem o cupom exclusivo"): o porquê e que a campanha
 * vai com o link rastreado; `ligacao`: o caminho para Contas conectadas ajuda. Nulo com o cupom, ou fora da oferta.
 */
export function avisoSemCupom(c: CampaignHighlightCoupon): { frase: string; ligacao: boolean } | null {
  if (c.status === 'exclusivo' || c.status === 'sem_oferta') return null;
  const s = SEM_CUPOM[c.status];
  return { frase: `${s ? comMaiuscula(s.frase) : 'O cupom exclusivo não sai'}. A campanha vai com o link rastreado, e os pedidos contam pelo link.`, ligacao: s?.ligacao ?? false };
}

/** "ANUNCIO10, criado no Regem no mesmo pedido (10% de desconto)" ou "Sem cupom: a campanha vai com o link rastreado". */
export function cupomNaCampanhaNova(c: CampaignHighlightCoupon): string {
  if (c.status === 'exclusivo' && c.code && c.discount) return `${c.code}, criado no Regem quando o pedido for aprovado (${descontoEmPalavras(c.discount)})`;
  return 'Sem cupom: a campanha vai com o link rastreado';
}

/**
 * "O que o sistema conferiu" na gaveta da campanha do destaque (P50): o post do destaque, a medida de 48 horas, os pedidos,
 * a janela, a Meta (na criação), a campanha que ainda não existe, a verba e o cupom.
 */
export function conferidasDoDestaque(s: CampaignSuggestion, agora: Date): Conferida[] {
  const h = s.highlight;
  const p = palavrasDoPost(s.post?.kind);
  const lista: Conferida[] = [];
  if (h) lista.push({ titulo: 'Do destaque', texto: `${comMaiuscula(p.o)} é um post d${h.kind === 'oferta' ? 'a' : 'o'} ${oDestaque(h).split(' ').slice(1).join(' ')}, da semana de ${diaCurto(h.posts_from)} a ${diaCurto(h.posts_to)}.`, tom: 'ok' });
  if (s.why.value !== null) lista.push({ titulo: 'Acima da conta em 48 horas', texto: `${s.why.value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% acima da conta no mesmo formato, na medida de 48 horas do plano.`, tom: 'ok' });
  lista.push({
    titulo: 'Desempate por pedidos',
    texto: s.why.orders === null ? 'O post não tem link rastreado: os pedidos não contaram no desempate.' : `${s.why.orders} ${s.why.orders === 1 ? 'pedido confirmado' : 'pedidos confirmados'} pelo link do post, no caixa do Regem.`,
    tom: 'ok',
  });
  for (const c of conferidasDoPost(s, agora)) if (c.titulo !== 'Trouxe pedidos' && c.titulo !== 'Acima da conta') lista.push(c);
  if (h && h.kind === 'oferta') {
    const ok = h.coupon.status === 'exclusivo';
    lista.push({
      titulo: 'O cupom',
      texto: ok ? `A ligação com o Regem cria cupom: ${h.coupon.code} vai no mesmo pedido, criado quando você aprovar.` : (avisoSemCupom(h.coupon)?.frase ?? 'Sem cupom: a campanha vai com o link rastreado.'),
      tom: ok ? 'ok' : 'ajuste',
    });
  }
  return lista;
}

// ------------------------------------------------------------------ a escolha do melhor post (D-PC-60)

/** O número da medida ("2.940", "4,6"): o alcance e os pedidos inteiros; as taxas com uma casa. */
function numero(metric: string, v: number): string {
  return metric === 'alcance' || metric === 'pedidos' || metric === 'seguidores' ? inteiro(Math.round(v)) : v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/**
 * A medida de 48 horas na tabela: "Acima (+62%: 2.940 contra 1.813)", "Na média (+10%: …)", "Medindo". O Story também (o
 * P50 mostra a medida dele; ele fica de fora pelo formato, no "Entra?").
 */
export function medidaEmPalavras(c: HighlightCandidate): string {
  if (c.measure_status !== 'feito' || !c.result) return 'Medindo';
  const rot = c.result === 'acima' ? 'Acima' : c.result === 'na_media' ? 'Na média' : c.result === 'abaixo' ? 'Abaixo' : c.result === 'sem_media' ? 'Sem a base' : 'Sem número';
  if (c.value === null || c.baseline === null || c.diff_pct === null) return rot;
  const sinal = c.diff_pct > 0 ? '+' : c.diff_pct < 0 ? '−' : '';
  return `${rot} (${sinal}${Math.abs(c.diff_pct).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%: ${numero(c.metric, c.value)} contra ${numero(c.metric, c.baseline)})`;
}

/** Os pedidos na tabela: "4 · R$ 168,00", "0", "sem link". */
export function pedidosEmPalavras(c: Pick<HighlightCandidate, 'orders' | 'revenue_micros'>): string {
  if (c.orders === null) return 'sem link';
  if (c.orders === 0) return '0';
  return `${inteiro(c.orders)} · ${reaisDeMicros(String(c.revenue_micros ?? 0))}`;
}

/** "Entra?" na tabela: o veredito em palavras. */
export function vereditoEmPalavras(c: HighlightCandidate, linhas: readonly HighlightCandidate[]): string {
  switch (c.verdict) {
    case 'escolhido': {
      const segundo = linhas.find((l) => l.verdict === 'entra');
      if (!segundo) return 'Escolhido';
      return (c.orders ?? 0) > (segundo.orders ?? 0) ? 'Escolhido: mais pedidos' : 'Escolhido: a maior diferença';
    }
    case 'entra':
      return `Entra · ${c.position}º${(c.orders ?? 0) === 0 ? ', sem pedido' : ''}`;
    case 'story':
      return 'Não: o Story some em 24 horas';
    case 'na_media':
      return 'Não: na média';
    case 'abaixo':
      return 'Não: abaixo da conta';
    case 'sem_media':
      return 'Não: sem a base da conta';
    case 'sem_numero':
      return 'Não: sem número';
    case 'medindo':
      return 'Não: a medida de 48 horas ainda não tinha saído';
    case 'nao_saiu':
      return 'Não: o post não saiu no Instagram';
    case 'nao_vira_anuncio':
      return 'Não: este tipo de post não vira campanha';
    // D-A4-59: a legenda vai como está no anúncio, sem lugar para a cláusula de advertência.
    case 'legenda_com_bebida':
      return 'Não: a legenda cita bebida alcoólica';
    case 'com_campanha':
      return 'Não: já tem campanha';
    case 'meta_recusou':
      return 'Não: a Meta não deixa';
    case 'fora_da_janela':
      return 'Não: passou dos 7 dias';
    default:
      return 'Não';
  }
}

/** O porquê do item escolhido no calendário (P50: "os dois posts do feed ficaram acima da conta; o Reels trouxe 4…"). */
export function porqueDoEscolhido(e: HighlightChoice): string {
  const escolhido = e.candidates.find((c) => c.verdict === 'escolhido');
  if (!escolhido) return '';
  const outros = e.candidates.filter((c) => c.verdict === 'entra');
  const nome = `${oFormato(escolhido.format)} de ${diaCurto(escolhido.day)}`;
  if (!outros.length) return `${comMaiuscula(nome)} ficou acima da conta em 48 horas.`;
  const segundo = outros[0]!;
  const pedidos = (n: number | null) => (n === null || n === 0 ? 'nenhum' : String(n));
  const total = outros.length + 1;
  const quantos = total === 2 ? 'os dois posts do feed' : `${total} posts do feed`;
  return (escolhido.orders ?? 0) > (segundo.orders ?? 0)
    ? `${comMaiuscula(quantos)} ficaram acima da conta; ${nome} trouxe ${pedidos(escolhido.orders)} ${escolhido.orders === 1 ? 'pedido' : 'pedidos'} e ${oFormato(segundo.format)}, ${pedidos(segundo.orders)}.`
    : `${comMaiuscula(quantos)} ficaram acima da conta, com os mesmos pedidos; ${nome} ficou mais acima da conta.`;
}

/** Os posts do destaque que ficaram na média ou abaixo, para o aviso "sem post acima" ("o carrossel e o Reels"). */
export function postsSemAcima(e: Pick<HighlightChoice, 'candidates'>): string {
  const nomes = [...new Set(e.candidates.filter((c) => c.format !== 'story' && c.verdict !== 'nao_saiu').map((c) => oFormato(c.format)))];
  if (!nomes.length) return 'nenhum post do feed saiu';
  const lista = nomes.length === 1 ? nomes[0]! : `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`;
  return `${lista} ${nomes.length === 1 ? 'ficou' : 'ficaram'} sem passar na régua`;
}

// ------------------------------------------------------------------ as campanhas do plano (D-PC-64)

/** A situação de cada campanha no cartão (o rótulo e a classe do selo). */
export function situacaoDaCampanha(s: string): { rotulo: string; classe: string } {
  switch (s) {
    case 'no_ar':
      return { rotulo: 'No ar', classe: 'st--info' };
    case 'pausada':
      return { rotulo: 'Pausada', classe: 'st--espera' };
    case 'terminou':
      return { rotulo: 'Terminou', classe: 'st--concluido' };
    case 'nao_criada':
      return { rotulo: 'Não foi criada', classe: 'st--perigo' };
    case 'cancelada':
      return { rotulo: 'Cancelada', classe: 'st--espera' };
    default:
      return { rotulo: 'Na criação', classe: 'st--aguardando' };
  }
}

const ddmm = (dia: string): string => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;

/** "Do post: o Reels de ter 01/12 · o melhor post do destaque, escolhido seg 07/12" (ou a sugestão "Impulsionar o que foi bem"). */
export function deOndeVeio(c: ContentPlanCampaign, fuso: string): string {
  const post = c.published_at ? `${palavrasDoPost(c.instagram_kind ?? undefined).o} de ${diaEHora(c.published_at, fuso).split(',')[0]}` : palavrasDoPost(c.instagram_kind ?? undefined).o;
  const pedida = diaEHora(c.requested_at, fuso).split(',')[0];
  return c.origin_kind === 'destaque'
    ? `Do post: ${post} · o melhor post do destaque, pedido ${pedida}`
    : `Do post: ${post} · sugestão "Impulsionar o que foi bem" usada ${pedida}`;
}

/** "Pedidos pelo cardápio · de 08/12 a 12/12". */
export function objetivoEDatas(c: ContentPlanCampaign): string {
  const objetivo = OBJETIVOS_DA_CAMPANHA[c.objective as keyof typeof OBJETIVOS_DA_CAMPANHA]?.rotulo ?? c.objective;
  if (!c.starts_on) return objetivo;
  return c.ends_on ? `${objetivo} · de ${ddmm(c.starts_on)} a ${ddmm(c.ends_on)}` : `${objetivo} · desde ${ddmm(c.starts_on)}, sem data de fim`;
}

/**
 * O alcance e a frequência da campanha (P50), como o servidor leu: "5.870 alcançados até 11/12, 1,5 vez por pessoa" (a
 * frequência com uma casa; abaixo de 2, "vez"). Sem a leitura, nulo: a linha segue sem eles.
 */
export function alcanceEmPalavras(c: Pick<ContentPlanCampaign, 'reach'>): string | null {
  const a = c.reach;
  if (!a) return null;
  // A palavra pelo número ESCRITO (com uma casa): 1,96 sai "2,0", e "2,0 vez" estaria errado.
  const f = a.frequency === null ? null : Math.round(Number(a.frequency) * 10) / 10;
  const frequencia = f === null ? '' : `, ${f.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ${f < 2 ? 'vez' : 'vezes'} por pessoa`;
  return `${inteiro(a.people)} ${a.people === 1 ? 'alcançado' : 'alcançados'} até ${ddmm(a.to)}${frequencia}`;
}

/** Os números de uma campanha: "R$ 17,10 de R$ 30,00 · 5.870 alcançados até 11/12, 1,5 vez por pessoa · 4 pedidos, R$ 166,40 · cupom X usado 3 vezes". */
export function numerosDaCampanha(c: ContentPlanCampaign): string {
  const verba = c.planned_micros !== null ? `${reaisDeMicros(String(c.spend_micros))} de ${reaisDeMicros(String(c.planned_micros))}` : `${reaisDeMicros(String(c.spend_micros))} gastos`;
  const alcance = alcanceEmPalavras(c);
  const pedidos =
    c.orders === null
      ? `sem pedido atribuído (objetivo de ${c.objective === 'seguidores' ? 'seguidores' : 'alcance'})`
      : `${inteiro(c.orders)} ${c.orders === 1 ? 'pedido' : 'pedidos'}, ${reaisDeMicros(String(c.revenue_micros ?? 0))}`;
  const usos = c.coupon && c.coupon.uses !== null ? ` · cupom ${c.coupon.code} usado ${inteiro(c.coupon.uses)} ${c.coupon.uses === 1 ? 'vez' : 'vezes'}` : '';
  return `${verba}${alcance ? ` · ${alcance}` : ''} · ${pedidos}${usos}`;
}

/** A razão do retorno escrita ("9,7 vezes"). */
const vezes = (r: string): string => `${Number(r).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} vezes`;

/** Os números somados do cartão "As campanhas do plano" (D-PC-64), para quem vê as campanhas. */
export function numerosDoResumo(t: NonNullable<ContentPlanCampaignsSummary['totals']>): Array<[string, string, string]> {
  const deQuem = t.orders_campaigns === 1 ? 'só a campanha de pedidos' : 'só as campanhas de pedidos';
  return [
    ['Verba', reaisDeMicros(String(t.spend_micros)), `gastos de ${reaisDeMicros(String(t.planned_micros))} planejados`],
    ['Pedidos confirmados', inteiro(t.orders), `${deQuem}; sem os cancelados`],
    ['Receita no caixa', reaisDeMicros(String(t.revenue_micros)), 'pelo link e pelo cupom da campanha'],
    ['Custo por pedido', t.cost_per_order_micros === null ? '—' : reaisDeMicros(String(t.cost_per_order_micros)), t.orders ? `${reaisDeMicros(String(t.orders_spend_micros))} ÷ ${inteiro(t.orders)}` : 'sem pedido ainda'],
    ['Retorno no caixa', t.return === null ? '—' : vezes(t.return), t.orders_campaigns === 1 ? 'a receita sobre a verba da campanha de pedidos' : 'a receita sobre a verba das campanhas de pedidos'],
  ];
}

/** A linha "Campanhas do plano" no cartão "O plano" (P50): o número e o que ele quer dizer. */
export function linhaDoPlano(s: ContentPlanCampaignsSummary): { valor: string; texto: string } {
  if (s.count === 0) return { valor: 'Nenhuma ainda', texto: 'as sugestões ficam no cartão abaixo' };
  if (!s.totals) return { valor: String(s.count), texto: s.count === 1 ? 'nasceu de um post' : 'nasceram de posts' };
  const verba = `${reaisDeMicros(String(s.totals.spend_micros))} gastos de ${reaisDeMicros(String(s.totals.planned_micros))}`;
  const pedidos = s.totals.orders_campaigns ? `${inteiro(s.totals.orders)} ${s.totals.orders === 1 ? 'pedido' : 'pedidos'} (${reaisDeMicros(String(s.totals.revenue_micros))})` : 'alcance, sem pedido atribuído';
  return { valor: String(s.count), texto: `${verba} · ${pedidos}` };
}

/** O ritmo da semana no cartão (R7): quantas entraram no ritmo aprovado e os avisos da última conferência dele. */
export function linhaDoRitmo(s: ContentPlanCampaignsSummary): string {
  if (!s.rhythm) return 'nenhum ritmo da semana aprovado nesta semana: as campanhas seguem com a verba de cada uma.';
  const n = s.count;
  const entraram = s.rhythm.in_rhythm === n ? (n === 1 ? 'a campanha entrou no ritmo' : n === 2 ? 'as duas entraram no ritmo' : `as ${n} entraram no ritmo`) : `${s.rhythm.in_rhythm} de ${n} entraram no ritmo`;
  const avisos = s.rhythm.warnings === 0 ? 'nenhum aviso nesta semana' : `${s.rhythm.warnings} ${s.rhythm.warnings === 1 ? 'aviso' : 'avisos'} na Atenção`;
  return `${entraram} como as outras campanhas; ${avisos}${s.rhythm.checked_on ? ` (conferido em ${ddmm(s.rhythm.checked_on)})` : ''}.`;
}

/** A semana do plano (1ª, 2ª…) de uma segunda-feira, pela primeira segunda do plano. */
export function semanaDoPlano(primeiraSegunda: string, segunda: string): number {
  return Math.round((Date.parse(`${segunda}T12:00:00Z`) - Date.parse(`${primeiraSegunda}T12:00:00Z`)) / (7 * 86_400_000)) + 1;
}

export { comMaiuscula, oFormato };
