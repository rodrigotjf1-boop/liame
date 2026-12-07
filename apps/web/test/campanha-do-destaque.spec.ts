import type {
  CampaignSuggestion,
  CampaignSuggestionsResponse,
  ContentPlanCampaign,
  ContentPlanCampaignsSummary,
  ContentPlanHighlightCampaign,
  HighlightCandidate,
  HighlightChoice,
  InstagramMedia,
  NewCampaignResponse,
} from '@liame/contracts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DeOndeVeio } from '@/components/aprovacoes/detalhe-campanha-nova';
import { BlocoDaCampanhaDoDestaque, GavetaDaEscolha } from '@/components/plano-conteudo/campanha-do-destaque';
import { MiniaturaDaSugestao } from '@/components/plano-conteudo/gaveta-da-sugestao';
import { CartaoCampanhasDoPlano } from '@/components/plano-conteudo/campanhas-do-plano';
import {
  alcanceEmPalavras,
  avisoSemCupom,
  linhaDoCupom,
  linhaDoPlano,
  linhaDoRitmo,
  medidaEmPalavras,
  numerosDaCampanha,
  numerosDoResumo,
  porqueDoEscolhido,
  vereditoEmPalavras,
} from '@/components/plano-conteudo/campanhas-do-plano-textos';
import { CartaoSugestoesVista } from '@/components/plano-conteudo/sugestoes-de-campanha';
import { rodapeDasVagas, tipoDaSugestao } from '@/components/plano-conteudo/sugestoes-textos';
import { type Modo, ModoProvider } from '@/lib/modo';

// A campanha do destaque, o cupom exclusivo e as campanhas do plano na tela (PC9, parte 3; mockups/prototipo-campanhas-do-
// plano.html, P50 aprovado em 30/11/2026; D-PC-53, D-PC-59, D-PC-60, D-PC-61, D-PC-63 e D-PC-64). O servidor decide a
// escolha, o cupom e os números; aqui, o que a tela escreve com a resposta. As horas no fuso da loja que a rota manda (V113:
// o arquivo passa também com `TZ=UTC`).

const FUSO = 'America/Sao_Paulo';
const AGORA = new Date('2026-12-07T12:30:00Z'); // seg 07/12, 09:30 em São Paulo
const NBSP = String.fromCharCode(160);
const semMarcas = (html: string) => html.replace(/<[^>]+>/g, '').replaceAll('&quot;', '"').replaceAll(NBSP, ' ');
const nada = () => undefined;
// O modo vai pelo `inicial` do provedor (o mesmo de `sugestoes-de-campanha.spec.ts`): o Pro mostra os detalhes sem o `hidden`.
const em = (no: ReturnType<typeof createElement>, modo: Modo = 'lite') => renderToStaticMarkup(createElement(ModoProvider, { inicial: modo, children: no }));

const COUPON = {
  status: 'exclusivo',
  code: 'LIAME1A2B3',
  source_code: 'TRIO10',
  discount: { kind: 'percentual', percent: '10.00', value_micros: null, max_discount_micros: 15_000_000, min_order_micros: 40_000_000, max_per_customer: 1 },
} as const;

const cand = (o: Partial<HighlightCandidate>): HighlightCandidate => ({
  item_id: '0190d2b0-0000-7000-8000-0000000000a1',
  format: 'reels',
  day: '2026-12-01',
  time: '18:00',
  idea: 'Do pedido à mesa: o TRIO 08 em 15 segundos',
  metric: 'alcance',
  media_id: '17900000000000001',
  instagram_kind: 'reels',
  published_at: '2026-12-01T21:00:00.000Z',
  measure_status: 'feito',
  result: 'acima',
  value: 2940,
  baseline: 1813,
  diff_pct: 62.2,
  orders: 4,
  revenue_micros: 168_000_000,
  verdict: 'escolhido',
  position: 1,
  ...o,
});
const carrossel = cand({ item_id: '0190d2b0-0000-7000-8000-0000000000a2', format: 'carrossel', day: '2026-11-30', idea: 'Monte o seu TRIO', metric: 'salvos', value: 4.6, baseline: 3.1, diff_pct: 48.4, orders: 0, revenue_micros: 0, verdict: 'entra', position: 2 });
const story = cand({ item_id: '0190d2b0-0000-7000-8000-0000000000a3', format: 'story', instagram_kind: null, time: '12:00', idea: 'TRIO10: 10% no TRIO 08', orders: 10, verdict: 'story', position: null });
const escolha = (o: Partial<HighlightChoice> = {}): HighlightChoice => ({
  week_start: '2026-12-07',
  posts_from: '2026-11-30',
  posts_to: '2026-12-06',
  status: 'escolhido',
  decided_at: '2026-12-07T12:00:00.000Z',
  candidates: [carrossel, story, cand({})],
  chosen_media_id: '17900000000000001',
  ...o,
});
const proposta = {
  objective: 'cardapio',
  objective_reason: 'destaque_oferta',
  plan_objective: 'engajamento',
  daily_budget_micros: 6_000_000,
  days: 5,
  total_micros: 30_000_000,
  end_date: '2026-12-12',
  unit_id: '0190a000-0000-7000-8000-000000000001',
  radius_km: 4,
  radius_source: 'entrega',
  budget: { status: 'cabe', period: '2026-12', days_left: 25, month_cap_micros: null, remaining_micros: null, campaign_cap_micros: 80_000_000 },
} as const;
const destaque = (o: Partial<ContentPlanHighlightCampaign> = {}): ContentPlanHighlightCampaign => ({
  kind: 'oferta',
  label: 'TRIO10',
  status: 'escolhido',
  next_choice: null,
  next_choice_at: null,
  next_posts_from: null,
  item_ids: [],
  upcoming: [],
  choices: [escolha()],
  suggestion: { id: '0190d2b0-0000-7000-8000-000000000009', status: 'aberta', expires_at: '2026-12-08T21:00:00.000Z' },
  proposal: { ...proposta },
  coupon: { ...COUPON, discount: { ...COUPON.discount } },
  ...o,
});
const semanaDe = (dia: string) => (dia < '2026-12-07' ? 1 : dia < '2026-12-14' ? 2 : 3);

describe('a campanha do destaque no calendário (D-PC-59 e D-PC-60)', () => {
  it('antes da escolha: "escolhe o melhor post da semana", a hora da escolha, os posts que concorrem e os Stories que não entram', () => {
    const h = destaque({
      status: 'a_escolher',
      next_choice: '2026-12-07',
      next_choice_at: '2026-12-07T12:00:00.000Z',
      choices: [],
      suggestion: null,
      upcoming: [cand({ measure_status: 'esperando', result: null, verdict: 'medindo', position: null }), story],
    });
    const html = semMarcas(em(createElement(BlocoDaCampanhaDoDestaque, { h, segunda: '2026-12-07', semanaDe, fuso: FUSO, aoVerSugestao: nada, aoComo: nada, comoAberto: false })));
    expect(html).toContain('Depois dos posts do destaque');
    expect(html).toContain('no começo da semana 2');
    expect(html).toContain('Campanha · escolhe o melhor post da semana');
    expect(html).toContain('A escolher seg 07/12, 09:00');
    expect(html).toContain('o plano destaca a oferta “TRIO10”');
    expect(html).toContain('MedindoReels de ter 01/12, 18:00');
    expect(html).toContain('Não entramo Story de “TRIO10”: some em 24 horas');
    expect(html).toContain('CupomLIAME1A2B3só da campanha: 10% de desconto, como o TRIO10');
  });

  it('escolhido: o post, o porquê pelos pedidos, "Ver a sugestão" e "Como foi escolhido"; sem post acima: passa para a semana seguinte', () => {
    const html = semMarcas(em(createElement(BlocoDaCampanhaDoDestaque, { h: destaque(), segunda: '2026-12-07', semanaDe, fuso: FUSO, aoVerSugestao: nada, aoComo: nada, comoAberto: false })));
    expect(html).toContain('Campanha · o Reels de ter 01/12, por 5 dias');
    expect(html).toContain('Escolhido: virou sugestão');
    expect(html).toContain('Os dois posts do feed ficaram acima da conta; o Reels de ter 01/12 trouxe 4 pedidos e o carrossel, nenhum.');
    expect(html).toContain('Ver a sugestão');
    expect(html).toContain('Como foi escolhido');
    const fraca = escolha({ status: 'sem_acima', chosen_media_id: null, candidates: [{ ...carrossel, result: 'na_media', verdict: 'na_media', position: null }] });
    const h2 = destaque({ status: 'sem_acima', choices: [fraca], suggestion: null, next_choice: '2026-12-14' });
    const html2 = semMarcas(em(createElement(BlocoDaCampanhaDoDestaque, { h: h2, segunda: '2026-12-07', semanaDe, fuso: FUSO, aoVerSugestao: nada, aoComo: nada, comoAberto: false })));
    expect(html2).toContain('Campanha · sem post acima da conta nesta semana');
    expect(html2).toContain('Passa para seg 14/12');
    expect(html2).toContain('Nenhum post de “TRIO10” ficou acima da conta');
    expect(html2).toContain('a escolha passa para seg 14/12, com os posts do destaque da semana 2');
    expect(html2).toContain('Como foi conferido');
    const html3 = semMarcas(em(createElement(BlocoDaCampanhaDoDestaque, { h: { ...h2, status: 'sem_campanha', next_choice: null }, segunda: '2026-12-07', semanaDe, fuso: FUSO, aoVerSugestao: nada, aoComo: nada, comoAberto: false })));
    expect(html3).toContain('o plano termina sem a campanha do destaque');
  });

  it('a gaveta da régua: cada post com a medida de 48 horas, os pedidos e o veredito; o Story fora', () => {
    const html = semMarcas(em(createElement(GavetaDaEscolha, { h: destaque(), escolha: escolha(), semanaDe, fuso: FUSO, aoFechar: nada })));
    expect(html).toContain('Como o melhor post de “TRIO10” foi escolhido');
    expect(html).toContain('seg 07/12, 09:00, com o ajuste da semana · posts da semana 1');
    expect(html).toContain('Acima (+62,2%: 2.940 contra 1.813)');
    expect(html).toContain('Acima (+48,4%: 4,6 contra 3,1)');
    expect(html).toContain('4 · R$ 168,00');
    expect(html).toContain('Escolhido: mais pedidos');
    expect(html).toContain('Entra · 2º, sem pedido');
    expect(html).toContain('Não: o Story some em 24 horas');
    // O Story medido mostra a medida dele (o P50), nunca "Medindo" ao lado de "Acima".
    expect(html).not.toContain('Medindo');
    expect(html).not.toContain('content_plan_measure');
    expect(semMarcas(em(createElement(GavetaDaEscolha, { h: destaque(), escolha: escolha(), semanaDe, fuso: FUSO, aoFechar: nada }), 'pro'))).toContain('content_plan_measure');
    const fraca = semMarcas(em(createElement(GavetaDaEscolha, { h: destaque(), escolha: escolha({ status: 'sem_acima' }), semanaDe, fuso: FUSO, aoFechar: nada })));
    expect(fraca).toContain('A conferência dos posts de “TRIO10”');
  });

  it('as palavras da régua: a maior diferença desempata quando os pedidos empatam; a medida que ainda não saiu', () => {
    const empate = [cand({ orders: 2 }), { ...carrossel, orders: 2 }];
    expect(vereditoEmPalavras(empate[0]!, empate)).toBe('Escolhido: a maior diferença');
    expect(vereditoEmPalavras(cand({ verdict: 'medindo' }), [])).toBe('Não: a medida de 48 horas ainda não tinha saído');
    // A legenda que cita bebida alcoólica (D-A4-59): o post não é escolhido, e a régua diz por quê.
    expect(vereditoEmPalavras(cand({ verdict: 'legenda_com_bebida' }), [])).toBe('Não: a legenda cita bebida alcoólica');
    expect(medidaEmPalavras(cand({ measure_status: 'esperando', result: null }))).toBe('Medindo');
    expect(porqueDoEscolhido(escolha({ candidates: [cand({})] }))).toBe('O Reels de ter 01/12 ficou acima da conta em 48 horas.');
  });
});

describe('o cupom exclusivo na tela (D-PC-61)', () => {
  it('exclusivo: o código e o mesmo desconto da oferta; sem "Criar cupons": sem cupom, o link rastreado, com o caminho da ligação', () => {
    expect(linhaDoCupom({ ...COUPON, discount: { ...COUPON.discount } })).toEqual(['Cupom', 'LIAME1A2B3', 'só da campanha: 10% de desconto, como o TRIO10']);
    const sem = { status: 'sem_cupons_criar', code: null, source_code: 'TRIO10', discount: null };
    expect(linhaDoCupom(sem)).toEqual(['Cupom', 'Sem cupom', 'a ligação com o Regem não cria cupom']);
    expect(avisoSemCupom(sem)).toEqual({
      frase: 'A ligação com o Regem não cria cupom (falta "Criar cupons" na autorização). A campanha vai com o link rastreado, e os pedidos contam pelo link.',
      ligacao: true,
    });
    expect(avisoSemCupom({ ...COUPON, discount: { ...COUPON.discount } })).toBeNull();
    expect(avisoSemCupom({ status: 'sem_oferta', code: null, source_code: null, discount: null })).toBeNull();
  });
});

const post: InstagramMedia = {
  id: '17900000000000001',
  kind: 'reels',
  caption: 'Do pedido à mesa.',
  permalink: 'https://www.instagram.com/reel/abc/',
  thumbnail_url: 'https://scontent.cdninstagram.com/v/reels.jpg?oe=1',
  has_file: false,
  published_at: '2026-12-01T21:00:00.000Z',
  metrics: { views: 5000, reach: 2940, likes: 120, comments: 8, saved: 10, shares: 30 },
  metrics_read_at: '2026-12-07T10:00:00.000Z',
};
const sugestaoDoDestaque = (coupon: CampaignSuggestion['highlight'] extends infer H ? (H extends { coupon: infer C } ? C : never) : never): CampaignSuggestion => ({
  id: '0190d2b0-0000-7000-8000-000000000009',
  kind: 'destaque',
  reason: 'oferta',
  opened_at: '2026-12-07T12:00:00.000Z',
  expires_at: '2026-12-08T21:00:00.000Z',
  counting: false,
  post,
  product: null,
  why: { text: 'O melhor post de “TRIO10” na semana 1.', source: 'A medida de 48 horas do plano (PC8).', read_at: null, value: 62.2, rank: null, pool: null, line_rank: null, line_value: null, orders: 4, best: [], formats: [], products: [] },
  proposal: { ...proposta, budget: { ...proposta.budget } },
  highlight: { plan_id: '0190d2b0-0000-7000-8000-000000000020', kind: 'oferta', label: 'TRIO10', posts_from: '2026-11-30', posts_to: '2026-12-06', chosen_at: '2026-12-07T12:00:00.000Z', coupon },
});
const resposta = (o: Partial<CampaignSuggestionsResponse> = {}): CampaignSuggestionsResponse => ({
  brand_id: '0190d2b0-0000-7000-8000-000000000050',
  generated_at: AGORA.toISOString(),
  timezone: FUSO,
  availability: { status: 'disponivel' },
  can_use: true,
  items: [sugestaoDoDestaque({ ...COUPON, discount: { ...COUPON.discount } })],
  meta_refused: null,
  slots: { open: 1, open_max: 2, week: 0, week_max: 3, week_from: '2026-12-07', week_to: '2026-12-13', next_week_from: '2026-12-14', waiting: null },
  checked_at: AGORA.toISOString(),
  ...o,
});
function cartao(r: CampaignSuggestionsResponse, modo: Modo = 'lite'): string {
  return semMarcas(
    em(
      createElement(CartaoSugestoesVista, {
        carga: { tipo: 'ok', r },
        feitas: new Map(),
        ordem: r.items.map((i) => i.id),
        ocupado: null,
        agora: AGORA,
        aoTentar: nada,
        aoVer: nada,
        aoUsar: nada,
        aoDispensar: nada,
        aoDesfazer: nada,
        aoComo: nada,
      }),
      modo,
    ),
  );
}

describe('a campanha do destaque nas sugestões (D-PC-53 e D-PC-61)', () => {
  it('o tipo próprio, o cupom na proposta e o rodapé: a do destaque não conta na semana', () => {
    const html = cartao(resposta());
    expect(tipoDaSugestao(sugestaoDoDestaque({ ...COUPON, discount: { ...COUPON.discount } })).rotulo).toBe('Campanha do destaque · TRIO10');
    expect(html).toContain('Campanha do destaque · TRIO10');
    expect(html).toContain('ObjetivoPedidos pelo cardápioo destaque é uma oferta');
    expect(html).toContain('CupomLIAME1A2B3só da campanha: 10% de desconto, como o TRIO10');
    expect(html).toContain('Usar a sugestão');
    expect(html).toContain('a do destaque não conta na semana: veio com o calendário aprovado');
    expect(rodapeDasVagas(resposta().slots)).not.toContain('a do destaque não conta na semana: veio com o calendário aprovado');
    // A miniatura é a do post escolhido (como a do post), nunca o lugar "O post antes" do cardápio.
    const mini = em(createElement(MiniaturaDaSugestao, { s: sugestaoDoDestaque({ ...COUPON, discount: { ...COUPON.discount } }) }));
    expect(mini).toContain('class="p50-mini-img"');
    expect(mini).not.toContain('O post antes');
  });

  it('sem o cupom exclusivo: o aviso e "Ver a ligação"; no Pro, a régua e "Como foi escolhido"', () => {
    const r = resposta({ items: [sugestaoDoDestaque({ status: 'sem_cupons_criar', code: null, source_code: 'TRIO10', discount: null })] });
    const html = cartao(r, 'pro');
    expect(html).toContain('Sem o cupom exclusivo: A ligação com o Regem não cria cupom');
    expect(html).toContain('Ver a ligação');
    expect(html).toContain('CupomSem cupoma ligação com o Regem não cria cupom');
    expect(html).toContain('A escolha seguiu a régua do plano');
    expect(html).toContain('Como foi escolhido');
    // No Pro, a régua aparece aberta; no Lite, ela fica atrás de "Ver detalhes" (o bloco com `hidden`).
    const det = `id="p50-det-${r.items[0]!.id}"`;
    const cru = (modo: Modo) =>
      em(
        createElement(CartaoSugestoesVista, {
          carga: { tipo: 'ok', r },
          feitas: new Map(),
          ordem: r.items.map((i) => i.id),
          ocupado: null,
          agora: AGORA,
          aoTentar: nada,
          aoVer: nada,
          aoUsar: nada,
          aoDispensar: nada,
          aoDesfazer: nada,
          aoComo: nada,
        }),
        modo,
      );
    expect(cru('pro')).toContain(`${det}>`);
    expect(cru('lite')).toContain(`${det} hidden=""`);
  });

  it('em Aprovações, "De onde veio" da campanha do destaque: o tipo dela e, no Pro, a medida da escolha (não o "por mil" de agora)', () => {
    const origem: NonNullable<NewCampaignResponse['origin']> = {
      suggestion_id: '0190d2b0-0000-7000-8000-000000000009',
      suggestion_kind: 'destaque',
      reason: 'oferta',
      why: 'O melhor post de “TRIO10” na semana 1: o Reels de ter 01/12 ficou acima da conta.',
      source: 'A medida de 48 horas do plano (PC8) e o caixa do Regem, pelo link do post.',
      value: 62.2,
      read_at: null,
      used_by: 'Rodrigo',
      used_at: '2026-12-07T13:00:00.000Z',
      current_value: 18.8,
      current_read_at: '2026-12-07T12:00:00.000Z',
    };
    const de = (modo: Modo) => semMarcas(em(createElement(DeOndeVeio, { o: origem, agora: AGORA }), modo));
    expect(de('lite')).toContain('Sugerida pelo plano de conteúdo · Campanha do destaque.');
    expect(de('lite')).not.toContain('Impulsionar o que foi bem');
    expect(de('lite')).not.toContain('Na escolha:');
    expect(de('pro')).toContain('Na escolha: 62,2% acima da conta na medida de 48 horas, que não muda depois.');
    expect(de('pro')).not.toContain('por mil');
  });

  it('a escolha que não saiu nesta semana: a faixa com a próxima escolha e "Ver no calendário"', () => {
    const html = cartao(
      resposta({ items: [], highlight_waiting: { plan_id: '0190d2b0-0000-7000-8000-000000000020', kind: 'oferta', label: 'TRIO10', week_start: '2026-12-07', posts_from: '2026-11-30', next_choice: '2026-12-14' } }),
    );
    expect(html).toContain('A campanha de “TRIO10” não foi proposta nesta semana');
    expect(html).toContain('A escolha passa para seg 14/12');
    expect(html).toContain('Ver no calendário');
  });
});

const campanha = (o: Partial<ContentPlanCampaign> = {}): ContentPlanCampaign => ({
  id: '0190d2b0-0000-7000-8000-000000000031',
  name: 'TRIO10 · campanha do destaque',
  origin_kind: 'destaque',
  origin_reason: 'oferta',
  instagram_media_id: '17900000000000001',
  instagram_kind: 'reels',
  published_at: '2026-12-01T21:00:00.000Z',
  objective: 'cardapio',
  situation: 'no_ar',
  requested_at: '2026-12-07T13:00:00.000Z',
  starts_on: '2026-12-08',
  ends_on: '2026-12-12',
  daily_budget_micros: 6_000_000,
  spend_micros: 17_100_000,
  planned_micros: 30_000_000,
  orders: 4,
  revenue_micros: 166_400_000,
  cost_per_order_micros: 4_275_000,
  return: '9.73',
  coupon: { code: 'LIAME1A2B3', status: 'criado', uses: 3 },
  in_rhythm: true,
  action_id: null,
  reach: null,
  ...o,
});
const alcance = campanha({
  id: '0190d2b0-0000-7000-8000-000000000032',
  name: 'Batata com cheddar · impulsionar',
  origin_kind: 'post',
  origin_reason: 'engajamento',
  instagram_kind: 'foto',
  objective: 'alcance',
  situation: 'terminou',
  spend_micros: 29_400_000,
  orders: null,
  revenue_micros: null,
  cost_per_order_micros: null,
  return: null,
  coupon: null,
});
const resumo = (o: Partial<ContentPlanCampaignsSummary> = {}): ContentPlanCampaignsSummary => ({
  count: 2,
  totals: {
    spend_micros: 46_500_000,
    planned_micros: 60_000_000,
    orders: 4,
    revenue_micros: 166_400_000,
    orders_campaigns: 1,
    orders_spend_micros: 17_100_000,
    cost_per_order_micros: 4_275_000,
    return: '9.73',
  },
  items: [alcance, campanha()],
  rhythm: { week_from: '2026-12-07', in_rhythm: 2, warnings: 0, checked_on: '2026-12-10' },
  period: { from: '2026-12-01', to: '2026-12-10' },
  ...o,
});

describe('as campanhas no resumo do plano (D-PC-63 e D-PC-64)', () => {
  it('quem vê as campanhas: o número no cartão "O plano", os números somados, cada campanha e o ritmo da semana', () => {
    expect(semMarcas(linhaDoPlano(resumo()).texto)).toBe('R$ 46,50 gastos de R$ 60,00 · 4 pedidos (R$ 166,40)');
    expect(numerosDoResumo(resumo().totals!).map(([k, v]) => semMarcas(`${k}: ${v}`))).toEqual([
      'Verba: R$ 46,50',
      'Pedidos confirmados: 4',
      'Receita no caixa: R$ 166,40',
      'Custo por pedido: R$ 4,28',
      'Retorno no caixa: 9,7 vezes',
    ]);
    expect(semMarcas(numerosDaCampanha(campanha()))).toBe('R$ 17,10 de R$ 30,00 · 4 pedidos, R$ 166,40 · cupom LIAME1A2B3 usado 3 vezes');
    expect(semMarcas(numerosDaCampanha(alcance))).toBe('R$ 29,40 de R$ 30,00 · sem pedido atribuído (objetivo de alcance)');
    // O alcance e a frequência (P50), quando o servidor leu: depois da verba; abaixo de 2, "vez"; sem a frequência, só o alcance.
    const lido = { people: 5870, impressions: 8630, frequency: '1.47', to: '2026-12-11' };
    expect(semMarcas(numerosDaCampanha({ ...alcance, reach: lido }))).toBe('R$ 29,40 de R$ 30,00 · 5.870 alcançados até 11/12, 1,5 vez por pessoa · sem pedido atribuído (objetivo de alcance)');
    expect(alcanceEmPalavras({ reach: { ...lido, people: 1, frequency: '2.00' } })).toBe('1 alcançado até 11/12, 2,0 vezes por pessoa');
    // A palavra segue o número escrito: 1,96 sai "2,0 vezes"; 1,94, "1,9 vez".
    expect(alcanceEmPalavras({ reach: { ...lido, frequency: '1.96' } })).toBe('5.870 alcançados até 11/12, 2,0 vezes por pessoa');
    expect(alcanceEmPalavras({ reach: { ...lido, frequency: '1.94' } })).toBe('5.870 alcançados até 11/12, 1,9 vez por pessoa');
    expect(alcanceEmPalavras({ reach: { ...lido, frequency: null } })).toBe('5.870 alcançados até 11/12');
    expect(alcanceEmPalavras({ reach: null })).toBeNull();
    expect(linhaDoRitmo(resumo())).toBe('as duas entraram no ritmo como as outras campanhas; nenhum aviso nesta semana (conferido em 10/12).');
    const html = semMarcas(em(createElement(CartaoCampanhasDoPlano, { s: resumo(), fuso: FUSO, de: '2026-11-30' })));
    expect(html).toContain('As campanhas do plano');
    expect(html).toContain('TRIO10 · campanha do destaque');
    expect(html).toContain('No ar');
    expect(html).toContain('Terminou');
    expect(html).toContain('Do post: o Reels de ter 01/12 · o melhor post do destaque, pedido seg 07/12');
    expect(html).toContain('Pedidos pelo cardápio · de 08/12 a 12/12');
    expect(html).toContain('Ritmo da semana:');
  });

  it('sem campanhas.ver, só quantas: sem o dinheiro nem a lista; e o resumo sem campanha ainda', () => {
    const so = resumo({ totals: null, items: null, rhythm: null, period: null });
    expect(linhaDoPlano(so)).toEqual({ valor: '2', texto: 'nasceram de posts' });
    expect(linhaDoPlano({ ...so, count: 1 })).toEqual({ valor: '1', texto: 'nasceu de um post' });
    const html = semMarcas(em(createElement(CartaoCampanhasDoPlano, { s: so, fuso: FUSO, de: '2026-11-30' })));
    expect(html).not.toContain('R$');
    expect(html).not.toContain('Ritmo da semana');
    expect(linhaDoPlano(resumo({ count: 0, totals: null, items: [] }))).toEqual({ valor: 'Nenhuma ainda', texto: 'as sugestões ficam no cartão abaixo' });
    const vazio = semMarcas(em(createElement(CartaoCampanhasDoPlano, { s: resumo({ count: 0, items: [] }), fuso: FUSO, de: '2026-11-30' })));
    expect(vazio).toContain('Nenhuma campanha nasceu do plano ainda');
  });
});
