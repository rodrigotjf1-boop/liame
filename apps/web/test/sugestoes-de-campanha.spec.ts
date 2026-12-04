import type { CampaignSuggestion, CampaignSuggestionsResponse, ContentPlan, InstagramMedia, NewCampaignOptionsResponse, NewCampaignResponse } from '@liame/contracts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DeOndeVeio } from '@/components/aprovacoes/detalhe-campanha-nova';
import { GavetaCampanhaNova } from '@/components/criativos/gaveta-campanha-nova';
import { CartaoDoPlanoVista } from '@/components/plano-conteudo/cartao-do-plano';
import { GavetaDaSugestao } from '@/components/plano-conteudo/gaveta-da-sugestao';
import { CartaoSugestoesVista } from '@/components/plano-conteudo/sugestoes-de-campanha';
import {
  avisoDaVerba,
  conferidasDoPost,
  haQuanto,
  linhasDaProposta,
  nomeCurtoDaSugestao,
  quandoDaSugestao,
  rodapeDasVagas,
  tituloDaSugestao,
  vaiNaCampanha,
  voltaDaDispensada,
} from '@/components/plano-conteudo/sugestoes-textos';
import { type Modo, ModoProvider } from '@/lib/modo';

// As sugestões de campanha na tela (PC9, parte 2; mockups/prototipo-campanhas-do-plano.html, P50 aprovado em 30/11/2026;
// D-PC-52 a D-PC-58, D-PC-62, D-PC-63 e D-PC-65). O servidor decide a régua, as vagas e a proposta; aqui, o que a tela
// escreve com a resposta, o gênero de cada post (V121), quem vê cada botão (D-PC-63), as linhas do que a pessoa fez nesta
// visita, a gaveta, a origem em Aprovações e a linha da Agenda. As horas no fuso da loja que a rota manda (V113: o arquivo
// passa também com `TZ=UTC`).

const FUSO = 'America/Sao_Paulo';
// 28/11/2026, 10:40 em São Paulo (UTC-3).
const AGORA = new Date('2026-11-28T13:40:00Z');
const NBSP = String.fromCharCode(160);
const sem = (s: string) => s.replaceAll(NBSP, ' ');
const semMarcas = (html: string) => sem(html.replace(/<[^>]+>/g, '').replaceAll('&quot;', '"'));

const post = (o: Partial<InstagramMedia> = {}): InstagramMedia => ({
  id: '17900000000000077',
  kind: 'foto',
  caption: 'É cheddar derretendo, bacon crocante e batata.',
  permalink: 'https://www.instagram.com/p/abc123/',
  thumbnail_url: 'https://scontent.cdninstagram.com/v/foto.jpg?oe=1',
  has_file: true,
  // qui 26/11, 19:40 em São Paulo.
  published_at: '2026-11-26T22:40:00.000Z',
  metrics: { views: 900, reach: 372, likes: 40, comments: 3, saved: 2, shares: 5 },
  metrics_read_at: '2026-11-27T10:22:00.000Z',
  ...o,
});
const porque = (o: Partial<CampaignSuggestion['why']> = {}): CampaignSuggestion['why'] => ({
  text: 'Teve 18,8 envios e salvos por mil alcançados, o melhor dos seus 50 posts lidos (as fotos têm 2,8 em média). Os 20% melhores vão até o 10º.',
  source: 'Leitura do Instagram de sex 27/11, 07:22.',
  read_at: '2026-11-27T10:22:00.000Z',
  value: 18.8,
  rank: 1,
  pool: 50,
  line_rank: 10,
  line_value: 7.4,
  orders: 0,
  best: [{ id: '17900000000000077', kind: 'foto', published_at: '2026-11-26T22:40:00.000Z', reach: 372, value: 18.8 }],
  formats: [{ kind: 'foto', posts: 39, value: 2.8 }],
  products: [],
  ...o,
});
const proposta = (o: Partial<NonNullable<CampaignSuggestion['proposal']>> = {}): NonNullable<CampaignSuggestion['proposal']> => ({
  objective: 'alcance',
  objective_reason: 'plano',
  plan_objective: 'engajamento',
  daily_budget_micros: 6_000_000,
  days: 5,
  total_micros: 30_000_000,
  end_date: '2026-12-03',
  unit_id: '0190a000-0000-7000-8000-000000000001',
  radius_km: 5,
  radius_source: 'padrao',
  budget: { status: 'cabe', period: '2026-11', days_left: 3, month_cap_micros: 5_500_000_000, remaining_micros: 412_000_000, campaign_cap_micros: 80_000_000 },
  ...o,
});
const doPost = (o: Partial<CampaignSuggestion> = {}): CampaignSuggestion => ({
  id: '0190d2b0-0000-7000-8000-000000000001',
  kind: 'post',
  reason: 'engajamento',
  opened_at: '2026-11-28T10:00:00.000Z',
  expires_at: '2026-12-03T22:40:00.000Z',
  counting: true,
  post: post(),
  product: null,
  why: porque(),
  proposal: proposta(),
  ...o,
});
const doCardapio = (o: Partial<CampaignSuggestion> = {}): CampaignSuggestion => ({
  id: '0190d2b0-0000-7000-8000-000000000002',
  kind: 'cardapio',
  reason: 'vende_bem_nunca_apareceu',
  opened_at: '2026-11-28T10:00:00.000Z',
  expires_at: null,
  counting: false,
  post: null,
  product: { code: 'e2850c10', name: 'Trio Kids' },
  why: porque({
    text: 'É o 2º mais vendido (429 nas 4 semanas até 28/11) e nunca apareceu no Instagram.',
    source: 'O ranking do cardápio do Regem.',
    rank: 2,
    best: [],
    formats: [],
    products: [{ code: 'e2850c10', name: 'Trio Kids', rank: 2, quantity: '429', previous_quantity: '680', highlight: 'vende_bem_nunca_apareceu', instagram_posts: 0 }],
  }),
  proposal: null,
  ...o,
});
const resposta = (o: Partial<CampaignSuggestionsResponse> = {}): CampaignSuggestionsResponse => ({
  brand_id: '0190d2b0-0000-7000-8000-000000000050',
  generated_at: AGORA.toISOString(),
  timezone: FUSO,
  availability: { status: 'disponivel' },
  can_use: true,
  items: [doPost(), doCardapio()],
  meta_refused: null,
  slots: { open: 2, open_max: 2, week: 2, week_max: 3, week_from: '2026-11-23', week_to: '2026-11-29', next_week_from: '2026-11-30', waiting: { kind: 'cardapio', label: 'Trio 01 · carne dupla' } },
  checked_at: AGORA.toISOString(),
  ...o,
});

type Vista = Parameters<typeof CartaoSugestoesVista>[0];
const nada = () => undefined;
function cartao(o: Partial<Vista> = {}, modo: Modo = 'lite'): string {
  const r = (o.carga && o.carga.tipo === 'ok' ? o.carga.r : null) ?? resposta();
  const props: Vista = {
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
    ...o,
  };
  return renderToStaticMarkup(createElement(ModoProvider, { inicial: modo, children: createElement(CartaoSugestoesVista, props) }));
}

describe('as sugestões de campanha: as palavras (P50)', () => {
  it('o título, o quando e o nome curto dizem o tipo do post com o gênero dele (V121); o cardápio pede o post antes', () => {
    expect(tituloDaSugestao(doPost(), FUSO)).toBe('A foto de qui 26/11');
    expect(tituloDaSugestao(doPost({ post: post({ kind: 'carrossel' }) }), FUSO)).toBe('O carrossel de qui 26/11');
    expect(quandoDaSugestao(doPost(), FUSO, AGORA)).toBe('Publicada qui 26/11, 19:40, há 1 dia e 15 horas');
    expect(quandoDaSugestao(doPost({ post: post({ kind: 'reels' }) }), FUSO, AGORA)).toBe('Publicado qui 26/11, 19:40, há 1 dia e 15 horas');
    expect(nomeCurtoDaSugestao(doPost(), FUSO)).toBe('a foto de qui 26/11');
    expect(tituloDaSugestao(doCardapio(), FUSO)).toBe('Anunciar “Trio Kids”: antes, o post');
    expect(haQuanto('2026-11-28T11:40:00Z', AGORA)).toBe('há 2 horas');
    expect(haQuanto('2026-11-25T13:40:00Z', AGORA)).toBe('há 3 dias');
  });

  it('a proposta (D-PC-55 e D-PC-56): o objetivo com o porquê, a verba, o raio e até quando a sugestão vale', () => {
    expect(linhasDaProposta(doPost(), FUSO).map((l) => l.map(sem))).toEqual([
      ['Objetivo', 'Ser conhecido no raio', 'o plano é de Engajamento'],
      ['Verba', 'R$ 6 por dia', '5 dias, R$ 30 no total'],
      ['Raio', '5 km da loja', 'o padrão da campanha nova'],
      ['A sugestão vale até', 'qui 03/12, 19:40', '7 dias depois do post'],
    ]);
    const pedidos = linhasDaProposta(doPost({ reason: 'pedidos', proposal: proposta({ objective: 'cardapio', objective_reason: 'trouxe_pedidos', radius_km: 4, radius_source: 'entrega' }) }), FUSO);
    expect(pedidos[0]).toEqual(['Objetivo', 'Pedidos pelo cardápio', 'o post trouxe pedidos']);
    expect(pedidos[2]).toEqual(['Raio', 'O de entrega (4 km)', 'só quem pode pedir']);
    expect(linhasDaProposta(doPost({ proposal: proposta({ objective_reason: 'sem_espaco_no_topo', objective: 'cardapio' }) }), FUSO)[0]![2]).toBe('alcance e seguidores já usam os 25% do teto do mês');
    expect(linhasDaProposta(doCardapio(), FUSO).map((l) => l[1])).toEqual(['O post do produto', 'A medida', 'A campanha']);
  });

  it('a verba que baixou e a que acabou (D-PC-55), com os números; a que cabe não avisa', () => {
    expect(avisoDaVerba(proposta())).toBeNull();
    const baixou = avisoDaVerba(proposta({ daily_budget_micros: 4_000_000, total_micros: 20_000_000, budget: { ...proposta().budget, status: 'baixou', remaining_micros: 14_000_000 } }))!;
    expect(baixou.titulo).toBe('A verba de novembro está no fim');
    expect(sem(baixou.texto)).toBe(
      'Sobram R$ 14,00 de R$ 5.500,00. Com R$ 6 por dia, os 3 dias que faltam no mês pediriam R$ 18,00: a sugestão baixou para R$ 4 por dia (R$ 12,00 em novembro). Na campanha nova, você muda a verba e a data.',
    );
    const acabou = avisoDaVerba(proposta({ budget: { ...proposta().budget, status: 'acabou', remaining_micros: 0 } }))!;
    expect(acabou.titulo).toBe('A verba de novembro acabou');
    expect(sem(acabou.texto)).toContain('Não sobra nada de R$ 5.500,00. A sugestão espera o mês seguinte');
  });

  it('o rodapé das vagas (D-PC-53): as abertas, as da semana e a primeira da fila, que espera a vaga ou a semana', () => {
    expect(rodapeDasVagas(resposta().slots)).toEqual(['2 abertas de 2', '2 de 3 nesta semana (seg 23/11 a dom 29/11)', 'esperando a vez: Trio 01 · carne dupla']);
    expect(rodapeDasVagas({ ...resposta().slots, open: 1, week: 3 })).toEqual(['1 aberta de 2', '3 de 3 nesta semana (seg 23/11 a dom 29/11)', 'a próxima entra seg 30/11: Trio 01 · carne dupla']);
    expect(rodapeDasVagas({ ...resposta().slots, open: 1, week: 1, waiting: null })).toHaveLength(2);
  });

  it('a dispensada não volta no post e volta em 28 dias no cardápio (D-PC-54)', () => {
    expect(voltaDaDispensada(doPost())).toBe('Este post não volta: a janela dele acaba em 7 dias.');
    expect(voltaDaDispensada(doCardapio())).toBe('O produto volta daqui a 28 dias, se ainda estiver no ranking com o mesmo porquê.');
  });

  it('o que o sistema conferiu e o que vai na campanha nova (a gaveta)', () => {
    const c = conferidasDoPost(doPost(), AGORA);
    expect(c.map((x) => [x.titulo, x.tom])).toEqual([
      ['Janela', 'ok'],
      ['Acima da conta', 'ok'],
      ['Pode virar anúncio', 'depois'],
      ['Ainda não é campanha', 'ok'],
      ['Cabe na verba', 'ok'],
    ]);
    expect(c[1]!.texto).toBe('1º dos 50 posts lidos por envios e salvos por mil alcançados (os 20% melhores: do 1º ao 10º).');
    expect(sem(c[4]!.texto)).toBe('R$ 18 em novembro (3 dias × R$ 6), de R$ 412,00 que sobram; teto por campanha: R$ 80,00 por dia.');
    expect(conferidasDoPost(doPost({ reason: 'pedidos', why: porque({ orders: 4, rank: 30 }) }), AGORA).map((x) => x.titulo)).toEqual(['Janela', 'Trouxe pedidos', 'Pode virar anúncio', 'Ainda não é campanha', 'Cabe na verba']);
    expect(vaiNaCampanha(doPost(), 'Foto de 26/11 · novembro', FUSO).map(([k, v]) => [k, sem(v)])).toEqual([
      ['Origem', 'Sugerida pelo plano · Impulsionar o que foi bem (vai junto no pedido)'],
      ['O anúncio', 'A foto de qui 26/11, como está no post'],
      ['Nome', 'Foto de 26/11 · novembro'],
      ['O que você quer do anúncio', 'Ser conhecido no raio'],
      ['Quem vê', '5 km da loja, 18 anos ou mais'],
      ['Verba diária', 'R$ 6,00'],
      ['Termina em', 'qui 03/12'],
    ]);
  });
});

describe('o cartão "Sugestões de campanha" (D-PC-52, D-PC-63)', () => {
  it('quem opera: o post com "Usar a sugestão", "Ver o porquê" e "Agora não"; o cardápio sem "Usar"; o rodapé', () => {
    const html = semMarcas(cartao());
    for (const t of [
      'Sugestões de campanha',
      'Impulsionar o que foi bem',
      'A foto de qui 26/11',
      'Publicada qui 26/11, 19:40, há 1 dia e 15 horas',
      'Por quê: Teve 18,8 envios e salvos por mil alcançados',
      'O número ainda está contando',
      'Antes de criar a campanha, o Liame pergunta à Meta se esta foto pode virar anúncio.',
      'Do cardápio',
      'Anunciar “Trio Kids”: antes, o post',
      '2 abertas de 2',
    ])
      expect(html, t).toContain(t);
    const bruto = cartao();
    expect(bruto.match(/data-p50-usar=/g)).toHaveLength(1);
    expect(bruto.match(/data-p50-dispensar=/g)).toHaveLength(2);
    expect(bruto.match(/data-p50-sug=/g)).toHaveLength(2);
    expect(bruto).not.toContain('Você vê as sugestões, mas não as usa');
  });

  it('quem só vê (campanhas.ver, sem operar): a faixa e o porquê, sem usar nem dispensar (D-PC-63)', () => {
    const html = cartao({ carga: { tipo: 'ok', r: resposta({ can_use: false }) } });
    expect(semMarcas(html)).toContain('Você vê as sugestões, mas não as usa');
    expect(html).not.toContain('data-p50-usar=');
    expect(html).not.toContain('data-p50-dispensar=');
    expect(html.match(/data-p50-sug=/g)).toHaveLength(2);
  });

  it('o que a pessoa fez nesta visita fica no lugar: a dispensada com "Desfazer" (só quem opera) e a usada com o pedido', () => {
    const s = doPost();
    const r = resposta({ items: [doCardapio()] });
    const feitas = new Map([[s.id, { tipo: 'dispensada' as const, s }]]);
    const html = cartao({ carga: { tipo: 'ok', r }, feitas, ordem: [s.id, doCardapio().id] });
    expect(semMarcas(html)).toContain('Você dispensou a foto de qui 26/11. Este post não volta: a janela dele acaba em 7 dias.');
    expect(html).toContain(`data-p50-desfazer="${s.id}"`);
    // A dispensada vem antes do cardápio (o lugar dela).
    expect(html.indexOf('data-p50-desfazer')).toBeLessThan(html.indexOf('Trio Kids'));
    expect(cartao({ carga: { tipo: 'ok', r: { ...r, can_use: false } }, feitas, ordem: [s.id] })).not.toContain('data-p50-desfazer');
    const usada = new Map([[s.id, { tipo: 'usada' as const, s, nome: 'Foto de 26/11 · novembro', pedido: 'a1b2c3d4-0000-7000-8000-000000000009' }]]);
    const h2 = cartao({ carga: { tipo: 'ok', r }, feitas: usada, ordem: [s.id] });
    expect(semMarcas(h2)).toContain('Virou pedido em Aprovações: criar a campanha “Foto de 26/11 · novembro”, pausada.');
    expect(h2).toContain('href="/aprovacoes?pedido=a1b2c3d4-0000-7000-8000-000000000009"');
  });

  it('os estados: desligada, sem a conta de anúncios, carregando, erro, vazio e a Meta que não deixa', () => {
    const desligada = semMarcas(cartao({ carga: { tipo: 'ok', r: resposta({ availability: { status: 'desligado_pela_liame' }, items: [] }) } }));
    expect(desligada).toContain('As sugestões de campanha ainda não estão liberadas para a sua empresa');
    expect(desligada).not.toContain('Usar a sugestão');
    const semConta = cartao({ carga: { tipo: 'ok', r: resposta({ availability: { status: 'sem_conta_de_anuncios' }, items: [] }) } });
    expect(semMarcas(semConta)).toContain('Conecte a conta de anúncios da Meta');
    expect(semConta).toContain('href="/contas"');
    const lendo = cartao({ carga: { tipo: 'carregando' } });
    expect(lendo).toContain('aria-busy="true"');
    expect(semMarcas(lendo)).toContain('Lendo as sugestões de campanha…');
    const erro = semMarcas(cartao({ carga: { tipo: 'erro', problema: { status: 503, code: 'indisponivel', title: 'x', detail: 'Tente de novo.' } as never } }));
    expect(erro).toContain('Não deu para ler as sugestões');
    expect(erro).toContain('Tentar de novo');
    const vazio = semMarcas(cartao({ carga: { tipo: 'ok', r: resposta({ items: [] }) }, ordem: [] }));
    expect(vazio).toContain('Nenhuma sugestão agora');
    const meta = semMarcas(
      cartao({ carga: { tipo: 'ok', r: resposta({ items: [], meta_refused: { suggestion_id: doPost().id, post: post(), why: porque(), refused_at: AGORA.toISOString() } }) }, ordem: [] }),
    );
    expect(meta).toContain('A Meta não deixa');
    expect(meta).toContain('A foto de qui 26/11 não pode virar anúncio');
    expect(meta).toContain('Ver o post no Instagram');
  });

  it('os números da conta: no Lite, a um "Ver detalhes"; no Pro, à vista', () => {
    const lite = cartao();
    expect(lite).toContain('Ver detalhes');
    expect(lite).toMatch(/id="p50-det-[^"]+" hidden=""/);
    const pro = cartao({}, 'pro');
    expect(pro).not.toContain('Ver detalhes');
    expect(semMarcas(pro)).toContain('Os 5 melhores da conta, por envios e salvos por mil alcançados');
    expect(semMarcas(pro)).toContain('A linha dos 20% melhores é o 10º dos 50 posts lidos: 7,4 por mil. Este post está em 1º.');
    expect(semMarcas(pro)).toContain('Os produtos com destaque no ranking');
  });
});

describe('a gaveta, a campanha nova, Aprovações e a Agenda', () => {
  const gaveta = (s: CampaignSuggestion, podeUsar = true, modo: Modo = 'lite') =>
    semMarcas(
      renderToStaticMarkup(
        createElement(ModoProvider, {
          inicial: modo,
          children: createElement(GavetaDaSugestao, { s, fuso: FUSO, agora: AGORA, hoje: '2026-11-28', podeUsar, ocupado: null, aoFechar: nada, aoUsar: nada, aoDispensar: nada }),
        }),
      ),
    );

  /** Os botões da gaveta (o texto "Usar a sugestão" também aparece na nota dela). */
  const botoes = (s: CampaignSuggestion, podeUsar = true) =>
    (renderToStaticMarkup(createElement(GavetaDaSugestao, { s, fuso: FUSO, agora: AGORA, hoje: '2026-11-28', podeUsar, ocupado: null, aoFechar: nada, aoUsar: nada, aoDispensar: nada })).match(
      /<button[^>]*>(?:<svg[^>]*>.*?<\/svg>)?[^<]*<\/button>/g,
    ) ?? []).map(semMarcas);

  it('a gaveta do post: o que o sistema conferiu, o que vai na campanha nova e os botões de quem opera', () => {
    const g = gaveta(doPost());
    for (const t of ['O que o sistema conferiu', 'Na criação', 'O que vai na campanha nova', 'Você muda tudo na gaveta da campanha nova antes de pedir.']) expect(g, t).toContain(t);
    expect(botoes(doPost())).toEqual(expect.arrayContaining(['Fechar', 'Agora não', 'Usar a sugestão']));
    // Quem só vê: o porquê, sem usar nem dispensar (D-PC-63).
    expect(botoes(doPost(), false)).not.toEqual(expect.arrayContaining(['Agora não']));
    expect(botoes(doPost(), false)).not.toEqual(expect.arrayContaining(['Usar a sugestão']));
    expect(gaveta(doPost(), true, 'pro')).toContain('Os 5 melhores da conta');
  });

  it('a gaveta do cardápio: o que acontece até a campanha e o ranking, sem "Usar a sugestão"', () => {
    const g = gaveta(doCardapio());
    expect(g).toContain('O que acontece');
    expect(g).toContain('Os produtos com destaque no ranking');
    expect(botoes(doCardapio())).toEqual(expect.arrayContaining(['Fechar', 'Agora não']));
    expect(botoes(doCardapio())).not.toEqual(expect.arrayContaining(['Usar a sugestão']));
  });

  it('"Usar a sugestão" abre a gaveta da campanha nova já preenchida, com a origem', () => {
    const opcoes: NewCampaignOptionsResponse = {
      enabled: true,
      blocks: [],
      ad_account: { name: 'Mister Burgers', currency: 'BRL' },
      page: { name: 'Mister Burgers' },
      instagram: { name: '@misterburgers' },
      units: [{ id: '0190a000-0000-7000-8000-000000000001', name: 'Loja Centro', address: 'Rua da Assembleia, 10', has_address: true, delivery_radius_km: 4, menu_available: true, menu_block: null }],
      campaign_cap_micros: 80_000_000,
      top_of_funnel: null,
      by_piece: [],
      by_reels: [],
    };
    const html = renderToStaticMarkup(
      createElement(GavetaCampanhaNova, {
        brandId: 'b',
        origem: { tipo: 'instagram', post: post() },
        sugestao: { id: doPost().id, rotulo: 'Impulsionar o que foi bem', objetivo: 'alcance', lojaId: '0190a000-0000-7000-8000-000000000001', raio: 5, verbaMicros: 6_000_000, fim: '2026-12-03' },
        opcoes,
        hoje: '2026-11-28',
        aoFechar: nada,
        aoCriado: nada,
      }),
    );
    expect(semMarcas(html)).toContain('Sugerida pelo plano · Impulsionar o que foi bem.');
    expect(html).toContain('value="6,00"');
    expect(html).toContain('value="2026-12-03"');
    expect(semMarcas(html)).not.toContain('Usar como base de um anúncio');
  });

  it('em Aprovações, "De onde veio": a origem e o porquê congelados; no Pro, o número de agora (D-PC-65)', () => {
    const origem: NonNullable<NewCampaignResponse['origin']> = {
      suggestion_id: doPost().id,
      suggestion_kind: 'post',
      reason: 'engajamento',
      why: porque().text,
      source: 'Leitura do Instagram de sex 27/11, 07:22.',
      value: 18.8,
      read_at: '2026-11-27T10:22:00.000Z',
      used_by: 'Rodrigo',
      used_at: '2026-11-28T13:46:00.000Z',
      current_value: 18.8,
      current_read_at: '2026-11-28T10:00:00.000Z',
    };
    const de = (o: typeof origem, modo: Modo) => semMarcas(renderToStaticMarkup(createElement(ModoProvider, { inicial: modo, children: createElement(DeOndeVeio, { o, agora: AGORA }) })));
    const lite = de(origem, 'lite');
    expect(lite).toContain('Sugerida pelo plano de conteúdo · Impulsionar o que foi bem. Rodrigo usou a sugestão no Calendário de conteúdo');
    expect(lite).toContain('Por quê: Teve 18,8 envios e salvos');
    expect(lite).toContain('O porquê é o da hora da sugestão (leitura do Instagram de sex 27/11, 07:22) e fica guardado com o pedido e com a campanha.');
    expect(lite).not.toContain('Agora:');
    expect(de(origem, 'pro')).toContain('Agora: 18,8 por mil, sem mudança desde a sugestão.');
    expect(de({ ...origem, current_value: 2 }, 'pro')).toContain('Agora: 2,0 por mil, contra 18,8 na sugestão.');
  });

  it('na Agenda: o cartão do plano aprovado ganha a linha "Sugestões de campanha · N" só com alguma aberta', () => {
    const plano: ContentPlan = {
      id: '0190d2b0-0000-7000-8000-000000000070',
      brand_id: '0190d2b0-0000-7000-8000-000000000050',
      unit_id: null,
      status: 'aprovado',
      from: '2026-11-30',
      to: '2026-12-27',
      objective: 'engajamento',
      highlight: null,
      channels: ['instagram'],
      mix: { reels: 8, carrossel: 8, foto: 4, story: 20 },
      daily_cap: { feed: 1, stories: 3, feed_gap_min: 180 },
      goal: null,
      material_choice: 'montar_e_pedir',
      mix_changes: [],
      summary: null,
      swaps_used: 0,
      ai_cost_usd: null,
      error: null,
      requested_by: 'Rodrigo',
      approved_at: '2026-11-28T13:31:00.000Z',
      created_at: '2026-11-28T13:21:00.000Z',
    } as ContentPlan;
    const vista = (sugestoes: number) =>
      renderToStaticMarkup(createElement(CartaoDoPlanoVista, { estado: { tipo: 'aprovado', plano } as never, podeOperar: true, podeAprovar: true, agora: AGORA, sugestoes }));
    const com = vista(1);
    expect(semMarcas(com)).toContain('Sugestões de campanha · 1');
    expect(com).toContain(`href="/agenda/plano?plano=${plano.id}#sugestoes"`);
    expect(vista(0)).not.toContain('Sugestões de campanha');
  });
});
