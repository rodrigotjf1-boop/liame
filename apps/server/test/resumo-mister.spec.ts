import type { BrandPhotoRequest, CampaignSuggestion, ContentPlanAdjustment, ContentPlanCampaignsSummary, ContentPlanReportEntry } from '@liame/contracts';
import { describe, expect, it } from 'vitest';
import { FORMATO_DA_CHAVE_DO_AVISO, linkDoLiame, motivoDoTexto, problemasDoCorpo } from '../src/connectors/regem/resumo-marketing.js';
import {
  AVISOS_QUE_REABREM,
  avisoNoRegem,
  resumoDoAviso,
  avisosAbertos,
  blocoAgenda,
  blocoCampanhas,
  blocoDesempenho,
  blocoMaterial,
  blocoObjetivo,
  blocoPlano,
  blocoSugestoes,
  blocoVendas,
  centavosDe,
  corpoDoAviso,
  corpoDoResumo,
  formatoNoRegem,
  linksDoLiame,
  type PlanoLido,
  referenciaDoAviso,
  resumosDevidos,
  SEM_META_NO_PLANO,
  SEM_SEGUIDORES_GANHOS,
  SEM_VISITAS_AO_PERFIL,
  textoParaORegem,
} from '../src/conteudo/resumo-mister.js';
import { seguidoresGanhos } from '../src/conteudo/seguidores-da-conta.js';

// O resumo do marketing para o Mister do Regem (plano de conteúdo, PC10), a parte pura: a cópia do formato 1 do Regem
// (PC11a: os exemplos de `marketing-resumo.teste-spec.ts` passam; o campo a mais, o texto com dado de pessoa e o link de
// fora são recusados), a régua do texto, a agenda dos envios no fuso da loja, cada bloco com os números da tela de onde
// sai, os avisos com a chave que abre e fecha, e o que nunca vai (dado de cliente plantado nos nomes não sai).

const ORIGEM = 'https://app.agencialiame.com';
const LINK = `${ORIGEM}/agenda?semana=2026-11-30`;
const UUID = '1f0c2a3b-0000-4000-8000-000000000007';

/** O exemplo do Regem (PC11a, `marketing-resumo.teste-spec.ts`, fictício): o resumo da semana com os nove blocos. */
function resumoCompletoDoRegem(): Record<string, unknown> {
  return {
    formato: 1,
    tipo: 'semana',
    referencia: '2026-11-23',
    periodo: { de: '2026-11-23', ate: '2026-11-29' },
    gerado_em: '2026-11-30T10:00:00-03:00',
    blocos: {
      plano: {
        objetivo: 'engajamento',
        inicio: '2026-11-23',
        fim: '2026-12-20',
        formatos: [
          { formato: 'foto', planejados: 4, publicados: 4, atrasados: 0, falharam: 0 },
          { formato: 'reels', planejados: 1, publicados: 0, atrasados: 1, falharam: 0 },
        ],
        aguardando_aprovacao: { quantidade: 6, prazo: '2026-11-29T22:00:00-03:00' },
        proximos_7_dias: [{ dia: '2026-11-30', formato: 'reels', quantidade: 1 }],
        link: LINK,
      },
      desempenho: {
        formatos: [{ formato: 'foto', posts: 4, alcance: 2360, visualizacoes: 5100, envios: 9, salvos: 14, comentarios: 3, alcance_medio: 590 }],
        seguidores_ganhos: 21,
        visitas_perfil: 310,
        melhores: [{ formato: 'carrossel', publicado_em: '2026-11-25T19:00:00-03:00', alcance: 702, envios: 4, salvos: 6, link: LINK }],
        piores: [],
        comparacao: { alcance_semana_anterior_pct: -9, alcance_media_4_semanas_pct: null },
      },
      vendas: {
        pedidos: 14,
        receita_centavos: 67200,
        cupons_usados: 5,
        produto_destacado: { produto_id: UUID, nome: 'TRIO 08', antes: { pedidos: 40, receita_centavos: 160000 }, durante: { pedidos: 52, receita_centavos: 208000 } },
      },
      campanhas: {
        verba_gasta_centavos: 9600,
        verba_planejada_centavos: 15000,
        pedidos: 11,
        receita_centavos: 52800,
        custo_por_pedido_centavos: 873,
        retorno: 5.5,
        ritmo: 'no_ritmo',
        itens: [
          { nome: 'Trio da semana', origem: 'post', inicio: '2026-11-25', fim: null, verba_gasta_centavos: 9600, verba_planejada_centavos: 15000, pedidos: 11, receita_centavos: 52800, situacao: 'ativa', link: LINK },
        ],
      },
      objetivo: { metrica: 'envios_por_mil', meta: 2.5, realizado: 2.2, situacao: 'abaixo' },
      material: { fotos_novas: 3, videos_novos: 0, itens_parados: 1, a_produzir: [{ nome: 'Vídeo do TRIO 08', formato: 'reels', produto_id: UUID }], link: LINK },
      agenda: { itens: [{ data: '2026-12-08', tipo: 'data_comemorativa', nome: 'Dia da Família', sugestao: 'Post do combo família na véspera.' }] },
      sugestoes: {
        itens: [
          {
            acao: 'mudar',
            texto: 'Trocar 2 fotos por 2 Reels.',
            porque: 'O Reels alcança cerca de 3,7 vezes a foto (3.009 contra 814) e não sai Reels há 6 semanas.',
            numeros: [
              { chave: 'alcance_medio_reels', valor: 3009 },
              { chave: 'alcance_medio_foto', valor: 814 },
            ],
            link: LINK,
          },
        ],
      },
      avisos: { itens: [{ tipo: 'aprovacao_vencendo', situacao: 'aberto', desde: '2026-11-29T18:00:00-03:00', prazo: '2026-11-29T22:00:00-03:00', quantidade: 6, link: LINK }] },
    },
  };
}

/** O exemplo do aviso do Regem (PC11a). */
const avisoDoRegem = (): Record<string, unknown> => ({
  formato: 1,
  tipo: 'aviso',
  referencia: 'conta-desconectada:instagram:2026-11-30',
  gerado_em: '2026-11-30T14:05:10Z',
  aviso: { tipo: 'conta_desconectada', situacao: 'aberto', desde: '2026-11-30T14:05:00Z', conta: 'instagram', link: `${ORIGEM}/contas` },
});

describe('o formato do Regem (cópia do formato 1 da PC11a)', () => {
  it('os exemplos do Regem passam; o campo fora do formato, o dado de pessoa no texto e o link de fora são recusados', () => {
    expect(problemasDoCorpo(resumoCompletoDoRegem(), ORIGEM)).toEqual([]);
    expect(problemasDoCorpo(avisoDoRegem(), ORIGEM)).toEqual([]);
    // O campo a mais é recusado (o Regem recusa: `forbidNonWhitelisted`), em qualquer nível.
    const comCliente = resumoCompletoDoRegem();
    (comCliente.blocos as Record<string, Record<string, unknown>>).vendas!.clientes = [{ nome: 'Maria', telefone: '21999990000' }];
    expect(problemasDoCorpo(comCliente, ORIGEM).join(' ')).toContain('blocos.vendas');
    expect(problemasDoCorpo({ ...resumoCompletoDoRegem(), comentarios: ['que delícia'] }, ORIGEM).length).toBeGreaterThan(0);
    // O texto com telefone, e-mail ou @ é recusado.
    const comTelefone = resumoCompletoDoRegem();
    (comTelefone.blocos as Record<string, { itens: Record<string, unknown>[] }>).sugestoes!.itens[0]!.porque = 'Ligue para (21) 99999-0000 e peça o combo.';
    expect(problemasDoCorpo(comTelefone, ORIGEM).length).toBeGreaterThan(0);
    // O link só do endereço do Liame (D-PC-47).
    expect(problemasDoCorpo({ ...avisoDoRegem(), aviso: { ...(avisoDoRegem().aviso as object), link: 'https://outro.site/contas' } }, ORIGEM)).toEqual(['link fora do endereço do Liame']);
    expect(linkDoLiame(`${ORIGEM}/fotos`, ORIGEM)).toBe(true);
    expect(linkDoLiame('http://app.agencialiame.com/fotos', ORIGEM)).toBe(false);
    // As regras que cruzam campos: a semana tem 7 dias e a referência é a segunda.
    expect(problemasDoCorpo({ ...resumoCompletoDoRegem(), referencia: '2026-11-29' }, ORIGEM).length).toBeGreaterThan(0);
    expect(problemasDoCorpo({ ...resumoCompletoDoRegem(), periodo: { de: '2026-11-23', ate: '2026-11-30' } }, ORIGEM).length).toBeGreaterThan(0);
    // O aviso não leva blocos; a semana não leva o aviso.
    expect(problemasDoCorpo({ ...avisoDoRegem(), blocos: { avisos: { itens: [] } } }, ORIGEM).length).toBeGreaterThan(0);
    expect(problemasDoCorpo({ ...resumoCompletoDoRegem(), formato: 2 }, ORIGEM).length).toBeGreaterThan(0);
  });

  it('B: os seguidores ganhos e as visitas ao perfil aceitam nulo, como o DTO do Regem ("ainda não medido"); o negativo da visita não', () => {
    const comNulos = resumoCompletoDoRegem();
    const desempenho = (comNulos.blocos as Record<string, Record<string, unknown>>).desempenho!;
    desempenho.seguidores_ganhos = null;
    desempenho.visitas_perfil = null;
    expect(problemasDoCorpo(comNulos, ORIGEM)).toEqual([]);
    delete desempenho.seguidores_ganhos;
    delete desempenho.visitas_perfil;
    expect(problemasDoCorpo(comNulos, ORIGEM)).toEqual([]);
    desempenho.seguidores_ganhos = -3;
    expect(problemasDoCorpo(comNulos, ORIGEM)).toEqual([]);
    desempenho.visitas_perfil = -1;
    expect(problemasDoCorpo(comNulos, ORIGEM).join(' ')).toContain('visitas_perfil');
  });

  it('a régua do texto é a do Regem: telefone, documento, e-mail, @, endereço, chave e quebra de linha ficam de fora', () => {
    for (const ruim of ['Ligue (21) 99999-0000', 'CPF 123.456.789-00', 'contato@loja.com.br', 'siga @misterburger', 'veja www.loja.com', 'https://x.y', 'rgm_it_abc', 'a'.repeat(32), 'linha\nquebrada', '   ']) {
      expect(motivoDoTexto(ruim, 300), ruim).not.toBeNull();
    }
    for (const bom of ['TRIO 08', 'R$ 30,00 por 5 dias', 'Dia da Família', 'Reels alcança 3,7 vezes a foto (3.009 contra 814)']) expect(motivoDoTexto(bom, 300), bom).toBeNull();
    expect(motivoDoTexto('x'.repeat(81), 80)).not.toBeNull();
    // O texto que sai: espaços juntados, cortado na palavra, e o torto volta nulo (quem chama usa a frase do código).
    expect(textoParaORegem('  Combo   da\tsemana  ', 80)).toBe('Combo da semana');
    const longo = textoParaORegem(`Combo ${'muito '.repeat(30)}grande`, 80)!;
    expect(longo.length).toBeLessThanOrEqual(80);
    expect(longo.endsWith('…')).toBe(true);
    expect(textoParaORegem('Promo do João 21 99999-0000', 80)).toBeNull();
    expect(textoParaORegem('Fale com @joao', 80)).toBeNull();
  });
});

describe('a agenda dos envios, no fuso da loja', () => {
  it('na segunda às 07:00 do fuso da loja, o resumo da semana anterior; nos outros dias, a atualização até ontem; antes das 07:00, nada', () => {
    const sp = 'America/Sao_Paulo';
    expect(resumosDevidos(new Date('2026-11-30T09:59:00Z'), sp)).toEqual({ semana: null, dia: null });
    expect(resumosDevidos(new Date('2026-11-30T10:00:00Z'), sp)).toEqual({ semana: { de: '2026-11-23', ate: '2026-11-29' }, dia: null });
    // 23h de segunda em São Paulo já é terça em UTC: vale o dia da loja.
    expect(resumosDevidos(new Date('2026-12-01T02:00:00Z'), sp)).toEqual({ semana: { de: '2026-11-23', ate: '2026-11-29' }, dia: null });
    expect(resumosDevidos(new Date('2026-12-01T10:00:00Z'), sp)).toEqual({ semana: null, dia: { de: '2026-11-30', ate: '2026-11-30' } });
    expect(resumosDevidos(new Date('2026-12-06T12:00:00Z'), sp)).toEqual({ semana: null, dia: { de: '2026-11-30', ate: '2026-12-05' } });
    // Outro fuso: em Manaus (UTC-4), 10:30Z ainda é 06:30.
    expect(resumosDevidos(new Date('2026-11-30T10:30:00Z'), 'America/Manaus')).toEqual({ semana: null, dia: null });
    expect(resumosDevidos(new Date('2026-11-30T11:00:00Z'), 'America/Manaus').semana).toEqual({ de: '2026-11-23', ate: '2026-11-29' });
    expect(resumosDevidos(new Date('2026-11-30T07:00:00Z'), 'UTC').semana).toEqual({ de: '2026-11-23', ate: '2026-11-29' });
  });
});

describe('os seguidores ganhos pela série da região', () => {
  const serie = [
    { day: '2026-11-21', followers: 1000 },
    { day: '2026-11-22', followers: 1004 },
    { day: '2026-11-25', followers: 1010 },
    { day: '2026-11-29', followers: 1025 },
    { day: '2026-11-30', followers: 1031 },
  ];
  it('a leitura do último dia menos a do dia anterior ao período; pode dar negativo', () => {
    expect(seguidoresGanhos(serie, '2026-11-23', '2026-11-29')).toBe(21);
    expect(seguidoresGanhos([{ day: '2026-11-22', followers: 50 }, { day: '2026-11-29', followers: 47 }], '2026-11-23', '2026-11-29')).toBe(-3);
  });
  it('falta a leitura de um dos dois dias: nulo, nunca a leitura de outro dia no lugar', () => {
    // Sem o domingo de antes (o 22): não vale o sábado 21.
    expect(seguidoresGanhos(serie.filter((d) => d.day !== '2026-11-22'), '2026-11-23', '2026-11-29')).toBeNull();
    // Sem o último dia (o 29): não vale o 25 nem o 30.
    expect(seguidoresGanhos(serie.filter((d) => d.day !== '2026-11-29'), '2026-11-23', '2026-11-29')).toBeNull();
    expect(seguidoresGanhos([], '2026-11-23', '2026-11-29')).toBeNull();
  });
});

/** O plano da semana de 23 a 29/11, aprovado, em São Paulo (os itens e as peças como as telas devolvem). */
function planoDaSemana(): PlanoLido {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    objective: 'engajamento',
    from: '2026-11-23',
    to: '2026-12-13',
    fuso: 'America/Sao_Paulo',
    itens: [
      { id: 'i1', day: '2026-11-23', time: '12:00', format: 'foto', status: 'aprovado' },
      { id: 'i2', day: '2026-11-24', time: '19:00', format: 'reels', status: 'aprovado' },
      { id: 'i3', day: '2026-11-26', time: '12:00', format: 'foto', status: 'trocado' },
      { id: 'i4', day: '2026-11-27', time: '10:00', format: 'story', status: 'tirado' },
      { id: 'i5', day: '2026-12-01', time: '12:00', format: 'carrossel', status: 'aprovado' },
      { id: 'i6', day: '2026-12-02', time: '12:00', format: 'carrossel', status: 'aprovado' },
    ],
    pecas: [
      { item_id: 'i1', status: 'pronta', request_status: 'executada', publish_at: '2026-11-23T15:00:00.000Z' },
      { item_id: 'i2', status: 'pronta', request_status: 'falhou', publish_at: '2026-11-24T22:00:00.000Z' },
      { item_id: 'i3', status: 'pronta', request_status: 'aguardando_aprovacao', publish_at: '2026-11-26T15:00:00.000Z' },
      { item_id: 'i5', status: 'pronta', request_status: 'aguardando_aprovacao', publish_at: '2026-12-01T15:00:00.000Z' },
    ],
  };
}

describe('os blocos, com os números das telas', () => {
  const agora = new Date('2026-11-30T10:30:00Z');
  const semana = { de: '2026-11-23', ate: '2026-11-29' };

  it('A · o plano: o planejado, o que saiu, o que falhou e o que atrasou por formato; o que espera aprovação e os próximos 7 dias', () => {
    const a = blocoPlano(planoDaSemana(), semana, agora, LINK)!;
    expect(a.formatos).toEqual([
      { formato: 'foto', planejados: 2, publicados: 1, atrasados: 1, falharam: 0 },
      { formato: 'reels', planejados: 1, publicados: 0, atrasados: 0, falharam: 1 },
    ]);
    // O tirado sai do planejado; a peça que espera aprovação conta, com o prazo da primeira que sai.
    expect(a.aguardando_aprovacao).toEqual({ quantidade: 2, prazo: '2026-11-26T15:00:00.000Z' });
    expect(a.proximos_7_dias).toEqual([
      { dia: '2026-12-01', formato: 'carrossel', quantidade: 1 },
      { dia: '2026-12-02', formato: 'carrossel', quantidade: 1 },
    ]);
    expect(problemasDoCorpo(corpoDoResumo('semana', semana, agora, { plano: a }), ORIGEM)).toEqual([]);
  });

  const entrada = (o: { day: string; format: string; verdict: string; reach: number; shares: number; saves: number; diff: number }): ContentPlanReportEntry => ({
    item_id: UUID,
    day: o.day,
    time: '12:00',
    format: o.format,
    pillar: 'produto',
    metric: 'alcance',
    idea: 'x',
    post_id: null,
    verdict: o.verdict,
    verdict_span: '48h',
    explanation: 'x',
    measures: [
      {
        span: '48h',
        status: 'feito',
        due_at: '2026-11-25T15:00:00Z',
        metric: 'alcance',
        value: o.reach,
        baseline: 100,
        baseline_posts: 10,
        diff_pct: o.diff,
        result: o.verdict,
        reason: null,
        numbers: { reach: o.reach, views: o.reach * 2, likes: 1, comments: 2, shares: o.shares, saves: o.saves, orders: null },
        read_at: null,
        measured_at: null,
      },
    ],
  });

  it('B · o desempenho: os números da medida de cada item do relatório; o bloco vai com o que existe, o que falta vai nulo com o motivo', () => {
    const entradas = [
      entrada({ day: '2026-11-23', format: 'foto', verdict: 'acima', reach: 700, shares: 4, saves: 6, diff: 40 }),
      entrada({ day: '2026-11-24', format: 'foto', verdict: 'abaixo', reach: 300, shares: 1, saves: 1, diff: -30 }),
      entrada({ day: '2026-11-25', format: 'reels', verdict: 'acima', reach: 3000, shares: 9, saves: 12, diff: 80 }),
      entrada({ day: '2026-11-30', format: 'foto', verdict: 'acima', reach: 999, shares: 9, saves: 9, diff: 99 }),
    ];
    // Sem a série dos seguidores: o bloco vai, com os dois campos nulos e o motivo de cada um (nunca zero no lugar).
    const semSerie = blocoDesempenho(entradas, semana, 'America/Sao_Paulo', { seguidores_ganhos: null }, LINK);
    expect(semSerie.bloco.seguidores_ganhos).toBeNull();
    expect(semSerie.bloco.visitas_perfil).toBeNull();
    expect(semSerie.bloco.formatos.length).toBe(2);
    expect(semSerie.faltam).toEqual({ 'desempenho.visitas_perfil': SEM_VISITAS_AO_PERFIL, 'desempenho.seguidores_ganhos': SEM_SEGUIDORES_GANHOS });
    // Com a série: os seguidores vão; as visitas ao perfil seguem nulas (a Meta não dá mais a métrica da conta).
    const r = blocoDesempenho(entradas, semana, 'America/Sao_Paulo', { seguidores_ganhos: 21 }, LINK);
    expect(r.faltam).toEqual({ 'desempenho.visitas_perfil': SEM_VISITAS_AO_PERFIL });
    const b = r.bloco;
    expect(b.seguidores_ganhos).toBe(21);
    expect(b.visitas_perfil).toBeNull();
    // O corpo inteiro com o bloco passa pela cópia do formato do Regem.
    expect(problemasDoCorpo(corpoDoResumo('semana', semana, new Date('2026-11-30T10:00:00Z'), { desempenho: b }), ORIGEM)).toEqual([]);
    expect(b.formatos).toEqual([
      { formato: 'foto', posts: 2, alcance: 1000, visualizacoes: 2000, envios: 5, salvos: 7, comentarios: 4, alcance_medio: 500 },
      { formato: 'reels', posts: 1, alcance: 3000, visualizacoes: 6000, envios: 9, salvos: 12, comentarios: 2, alcance_medio: 3000 },
    ]);
    expect(b.melhores.map((m) => m.alcance)).toEqual([3000, 700]);
    expect(b.piores.map((m) => m.alcance)).toEqual([300]);
    expect(b.melhores[0]!.publicado_em).toBe('2026-11-25T15:00:00.000Z');
  });

  const campanhas: ContentPlanCampaignsSummary = {
    count: 2,
    totals: { spend_micros: 96_000_000, planned_micros: 150_000_000, orders: 11, revenue_micros: 528_000_000, orders_campaigns: 1, orders_spend_micros: 96_000_000, cost_per_order_micros: 8_727_272, return: '5.50' },
    items: [
      {
        id: UUID,
        name: 'Trio da semana @misterburger',
        origin_kind: 'post',
        origin_reason: 'pedidos',
        instagram_media_id: '1',
        instagram_kind: 'foto',
        published_at: null,
        objective: 'pedidos',
        situation: 'no_ar',
        requested_at: '2026-11-24T12:00:00Z',
        starts_on: '2026-11-25',
        ends_on: null,
        daily_budget_micros: 6_000_000,
        spend_micros: 66_000_000,
        planned_micros: 120_000_000,
        orders: 11,
        revenue_micros: 528_000_000,
        cost_per_order_micros: 6_000_000,
        return: '8.00',
        coupon: { code: 'TRIO10', status: 'ativo', uses: 4 },
        in_rhythm: true,
        action_id: null,
        reach: null,
      },
      {
        id: UUID,
        name: 'Alcance do bairro',
        origin_kind: 'destaque',
        origin_reason: 'produto',
        instagram_media_id: '2',
        instagram_kind: 'reels',
        published_at: null,
        objective: 'alcance',
        situation: 'terminou',
        requested_at: '2026-11-20T12:00:00Z',
        starts_on: '2026-11-21',
        ends_on: '2026-11-25',
        daily_budget_micros: 6_000_000,
        spend_micros: 30_000_000,
        planned_micros: 30_000_000,
        orders: null,
        revenue_micros: null,
        cost_per_order_micros: null,
        return: null,
        coupon: null,
        in_rhythm: false,
        action_id: null,
        reach: null,
      },
    ],
    rhythm: { week_from: '2026-11-30', in_rhythm: 1, warnings: 0, checked_on: '2026-11-30' },
    period: { from: '2026-11-21', to: '2026-11-30' },
  };

  it('D · as campanhas: os números do cartão "As campanhas do plano" em centavos; a de alcance conta na verba e fica fora da lista; o nome torto vira o do código', () => {
    const d = blocoCampanhas(campanhas, LINK)!;
    expect({ gasta: d.verba_gasta_centavos, planejada: d.verba_planejada_centavos, pedidos: d.pedidos, receita: d.receita_centavos, custo: d.custo_por_pedido_centavos, retorno: d.retorno, ritmo: d.ritmo }).toEqual({
      gasta: 9600,
      planejada: 15000,
      pedidos: 11,
      receita: 52800,
      custo: 873,
      retorno: 5.5,
      ritmo: 'no_ritmo',
    });
    expect(d.itens).toHaveLength(1);
    expect(d.itens[0]).toMatchObject({ nome: 'Campanha 1 do plano', origem: 'post', inicio: '2026-11-25', verba_gasta_centavos: 6600, pedidos: 11, receita_centavos: 52800, situacao: 'no_ar' });
    // Sem `campanhas.ver` (só quantas), o bloco não vai.
    expect(blocoCampanhas({ ...campanhas, totals: null, items: null, rhythm: null }, LINK)).toBeNull();
    expect(centavosDe(8_727_272)).toBe(873);
    expect(centavosDe(-5_000_000)).toBe(0);
  });

  it('C · o que virou venda: os pedidos e a receita pelo link dos posts, e os usos do cupom do plano', () => {
    expect(blocoVendas({ orders: 14, revenue_micros: 672_000_000n }, campanhas)).toEqual({ pedidos: 14, receita_centavos: 67200, cupons_usados: 4, produto_destacado: null });
    expect(blocoVendas({ orders: 0, revenue_micros: 0 }, null)).toEqual({ pedidos: 0, receita_centavos: 0, cupons_usados: 0, produto_destacado: null });
  });

  it('E · o objetivo: a meta e o realizado do detalhe do plano (`goal_progress`); sem número ou sem meta, o bloco não vai, com o motivo', () => {
    const progresso = { metric: 'envios_e_salvos_por_mil', target: 3.6, realized: 3.23456, from: '2026-11-23', to: '2026-11-29', situation: 'abaixo' as const, reason: null };
    const e = blocoObjetivo(progresso);
    // O realizado com até 4 casas (o Regem aceita até 4).
    expect(e).toEqual({ bloco: { metrica: 'envios_e_salvos_por_mil', meta: 3.6, realizado: 3.2346, situacao: 'abaixo' }, motivo: null });
    expect(problemasDoCorpo(corpoDoResumo('semana', { de: '2026-11-23', ate: '2026-11-29' }, new Date('2026-11-30T10:30:00Z'), { objetivo: e.bloco! }), ORIGEM)).toEqual([]);
    expect(blocoObjetivo({ ...progresso, realized: null, situation: null, reason: 'sem_posts_com_numeros' })).toEqual({ bloco: null, motivo: 'sem_posts_com_numeros' });
    expect(blocoObjetivo(null)).toEqual({ bloco: null, motivo: SEM_META_NO_PLANO });
    expect(blocoObjetivo(undefined)).toEqual({ bloco: null, motivo: SEM_META_NO_PLANO });
    // A métrica que não é palavra-chave do Regem não sai.
    expect(blocoObjetivo({ ...progresso, metric: 'Seguidores ganhos' })).toEqual({ bloco: null, motivo: 'metrica_fora_do_formato' });
    // A situação é texto na resposta (V23): uma que o Regem não conhece não vai.
    expect(blocoObjetivo({ ...progresso, situation: 'adiantado' })).toEqual({ bloco: null, motivo: 'situacao_fora_do_formato' });
  });

  it('F, G e H: o material, as datas e as sugestões com o número que as sustenta', () => {
    const pedido = (what: string, format: string): BrandPhotoRequest =>
      ({ id: UUID, plan_id: UUID, what, media: 'foto', due_at: '2026-12-01T00:00:00Z', item: { day: '2026-12-03', time: '12:00', format, idea: 'x', why: 'x' } }) as unknown as BrandPhotoRequest;
    const f = blocoMaterial({ fotos_novas: 3, videos_novos: 1, itens_parados: 2, a_produzir: [pedido('O TRIO 08 de perto', 'foto'), pedido('Ligue (21) 99999-0000', 'reels')] }, LINK);
    expect(f.a_produzir).toEqual([
      { nome: 'O TRIO 08 de perto', formato: 'foto', produto_id: null },
      { nome: 'Mídia para o post de 03/12', formato: 'reels', produto_id: null },
    ]);
    const g = blocoAgenda(
      {
        dates: [
          { day: '2026-12-08', end_day: '2026-12-08', time: null, name: 'Dia da Família', kind: 'comemorativa', scope: 'nacional', source: { name: 'x', url: null }, origin: 'pulso', food_theme: null, menu_match: false },
          { day: '2026-12-02', end_day: '2026-12-02', time: '21:30', name: 'Flamengo x Vasco', kind: 'jogo', scope: 'uf', source: { name: 'x', url: null }, origin: 'pulso', food_theme: null, menu_match: false },
        ],
        trends: [{ title: 'Calor no Rio', score: 80, band: 'alta', pile: 'em_alta', scope: 'uf', headlines: [] }],
      },
      '2026-11-30',
    );
    expect(g.itens.map((i) => [i.data, i.tipo, i.nome])).toEqual([
      ['2026-12-02', 'evento', 'Flamengo x Vasco'],
      ['2026-12-08', 'data_comemorativa', 'Dia da Família'],
      ['2026-11-30', 'tendencia', 'Calor no Rio'],
    ]);
    const ajuste = {
      status: 'proposto',
      rules: [
        { rule: 'formato_abaixo', changes: 2, note: 'O Reels ficou abaixo da conta 3 semanas seguidas (−32%, −25%, −41%).' },
        { rule: 'hora_que_rendeu', changes: 0, note: 'Nada a mudar.' },
      ],
      basis: { measured_items: 9, formats: [{ format: 'reels', weeks: [], below_3_weeks: true }], bands: [], winner: null },
    } as unknown as ContentPlanAdjustment;
    const sugestao = {
      kind: 'post',
      reason: 'engajamento',
      why: { text: 'Ficou entre os 20% melhores dos últimos 50 posts: 18,2 envios e salvos por mil alcançados.', value: 18.2, rank: 3, orders: 1 },
      proposal: { total_micros: 30_000_000, days: 5 },
      product: null,
    } as unknown as CampaignSuggestion;
    const h = blocoSugestoes(ajuste, [sugestao], { ajuste: LINK, sugestoes: LINK });
    expect(h.itens).toHaveLength(2);
    expect(h.itens[0]).toMatchObject({ acao: 'mudar', numeros: [{ chave: 'mudancas', valor: 2 }, { chave: 'itens_medidos', valor: 9 }, { chave: 'formatos_abaixo', valor: 1 }] });
    expect(h.itens[1]).toMatchObject({ acao: 'ajustar', texto: 'Impulsionar o post que foi bem com R$ 30,00 em 5 dias.' });
    expect(h.itens[1]!.numeros).toContainEqual({ chave: 'envios_e_salvos_por_mil', valor: 18.2 });
    // O ajuste que já foi decidido não vira sugestão.
    expect(blocoSugestoes({ ...ajuste, status: 'aprovado' } as ContentPlanAdjustment, [], { ajuste: LINK, sugestoes: LINK }).itens).toEqual([]);
    expect(problemasDoCorpo(corpoDoResumo('semana', { de: '2026-11-23', ate: '2026-11-29' }, new Date('2026-11-30T10:30:00Z'), { material: f, agenda: g, sugestoes: h }), ORIGEM)).toEqual([]);
  });

  it('I · os avisos: a chave que abre e fecha, a conta desconectada, a falha recente, a aprovação vencendo em 24 horas e o plano acabando', () => {
    const avisos = avisosAbertos({
      desconectadas: [
        { id: UUID, provider: 'instagram' },
        { id: UUID, provider: 'meta_ads' },
        { id: UUID, provider: 'google_ads' },
      ],
      plano: planoDaSemana(),
      fimDoPlano: { termina: '2026-12-13', decidir_ate: '2026-12-08' },
      agora: new Date('2026-11-26T12:00:00Z'),
      links: { contas: `${ORIGEM}/contas`, plano: LINK, pecas: LINK },
    });
    expect(avisos.map((a) => [a.tipo, a.chave])).toEqual([
      ['conta_desconectada', `conta-desconectada:instagram:${UUID}`],
      ['conta_desconectada', `conta-desconectada:meta:${UUID}`],
      ['publicacao_falhou', 'publicacao-falhou:i2'],
      ['aprovacao_vencendo', 'aprovacao-vencendo:00000000-0000-4000-8000-000000000001'],
      ['plano_acabando', 'plano-acabando:00000000-0000-4000-8000-000000000001'],
    ]);
    for (const a of avisos) expect(a.chave).toMatch(FORMATO_DA_CHAVE_DO_AVISO);
    expect(avisos.find((a) => a.tipo === 'aprovacao_vencendo')).toMatchObject({ quantidade: 1, prazo: '2026-11-26T15:00:00.000Z' });
    const fim = avisos.find((a) => a.tipo === 'plano_acabando')!;
    expect([fim.prazo, fim.decidir_ate]).toEqual(['2026-12-14T03:00:00.000Z', '2026-12-08']);
    // D-AG-19: o dia de decidir vai no corpo do plano acabando (e só nele), no formato do Regem; mudou o dia, o aviso vai de novo.
    const doFim = corpoDoAviso(fim.chave, new Date('2026-11-29T12:00:00Z'), avisoNoRegem(fim, '2026-11-29T12:00:00.000Z', null));
    expect(doFim.aviso).toMatchObject({ tipo: 'plano_acabando', prazo: '2026-12-14T03:00:00.000Z', decidir_ate: '2026-12-08' });
    expect(problemasDoCorpo(doFim, ORIGEM)).toEqual([]);
    expect(problemasDoCorpo({ ...doFim, aviso: { ...doFim.aviso!, decidir_ate: '2026-02-30' } }, ORIGEM)).not.toEqual([]);
    expect(resumoDoAviso({ ...fim, decidir_ate: '2026-12-09' })).not.toBe(resumoDoAviso(fim));
    for (const outro of avisos.filter((a) => a.tipo !== 'plano_acabando')) expect(avisoNoRegem(outro, '2026-11-26T12:00:00.000Z', null)).not.toHaveProperty('decidir_ate');
    // A falha de mais de 3 dias atrás já não abre aviso.
    expect(avisosAbertos({ desconectadas: [], plano: planoDaSemana(), fimDoPlano: null, agora: new Date('2026-11-29T12:00:00Z'), links: { contas: null, plano: null, pecas: null } }).map((a) => a.tipo)).not.toContain('publicacao_falhou');
    // Abre e fecha pela mesma chave, no formato do Regem.
    const conta = avisos[0]!;
    const aberto = corpoDoAviso(conta.chave, new Date('2026-11-26T12:00:00Z'), avisoNoRegem(conta, '2026-11-26T12:00:00.000Z', null));
    const fechado = corpoDoAviso(conta.chave, new Date('2026-11-27T12:00:00Z'), avisoNoRegem(conta, '2026-11-26T12:00:00.000Z', '2026-11-27T12:00:00.000Z'));
    expect([aberto.referencia, (aberto.aviso as { situacao: string }).situacao]).toEqual([conta.chave, 'aberto']);
    expect([fechado.referencia, (fechado.aviso as { situacao: string }).situacao]).toEqual([conta.chave, 'fechado']);
    expect(problemasDoCorpo(aberto, ORIGEM)).toEqual([]);
    expect(problemasDoCorpo(fechado, ORIGEM)).toEqual([]);
  });

  it('AG0, B5 · o plano acabando que volta depois de fechado ganha o episódio seguinte; aberto, o mesmo; os outros tipos, a chave', () => {
    const C = 'plano-acabando:00000000-0000-4000-8000-000000000001';
    const plano = { chave: C, tipo: 'plano_acabando' as const };
    expect(AVISOS_QUE_REABREM).toEqual(['plano_acabando', 'aprovacao_vencendo']);
    // Nada guardado: a chave. Aberto: o mesmo (nada de novo no Regem a cada leitura).
    expect(referenciaDoAviso(plano, [])).toBe(C);
    expect(referenciaDoAviso(plano, [{ reference: C, notice_state: 'aberto' }])).toBe(C);
    // Fechou (pediram o próximo plano) e volta (recusado, cancelado ou falhou): o episódio seguinte, um por volta do caso.
    expect(referenciaDoAviso(plano, [{ reference: C, notice_state: 'fechado' }])).toBe(`${C}:1`);
    expect(referenciaDoAviso(plano, [{ reference: C, notice_state: 'fechado' }, { reference: `${C}:1`, notice_state: 'aberto' }])).toBe(`${C}:1`);
    expect(referenciaDoAviso(plano, [{ reference: `${C}:1`, notice_state: 'fechado' }, { reference: C, notice_state: 'fechado' }])).toBe(`${C}:2`);
    // O episódio é pelo número, não pela ordem do texto (o 10 depois do 9).
    expect(referenciaDoAviso(plano, [{ reference: `${C}:9`, notice_state: 'fechado' }, { reference: `${C}:10`, notice_state: 'fechado' }])).toBe(`${C}:11`);
    // As referências de outra chave (outro plano, outro tipo) e as que não são episódio não contam.
    expect(
      referenciaDoAviso(plano, [
        { reference: 'plano-acabando:00000000-0000-4000-8000-000000000002', notice_state: 'fechado' },
        { reference: `${C}:x`, notice_state: 'fechado' },
        { reference: `${C}:01`, notice_state: 'fechado' },
        { reference: `${C}:`, notice_state: 'fechado' },
        { reference: `${C}:1234567`, notice_state: 'fechado' },
        { reference: `${C}:1e3`, notice_state: 'fechado' },
        { reference: `aprovacao-vencendo:${C.slice(15)}`, notice_state: 'fechado' },
      ]),
    ).toBe(C);
    // A referência do episódio cabe no formato do Regem (até 80 caracteres).
    expect(`${C}:999999`).toMatch(FORMATO_DA_CHAVE_DO_AVISO);
    // A aprovação vencendo do lote seguinte do mesmo plano: o episódio seguinte (o Mister não reabre a referência fechada).
    const aprovacao = { chave: `aprovacao-vencendo:${C.slice(15)}`, tipo: 'aprovacao_vencendo' as const };
    expect(referenciaDoAviso(aprovacao, [{ reference: aprovacao.chave, notice_state: 'aberto' }])).toBe(aprovacao.chave);
    expect(referenciaDoAviso(aprovacao, [{ reference: aprovacao.chave, notice_state: 'fechado' }])).toBe(`${aprovacao.chave}:1`);
    // A conta que desconecta e volta usa sempre a chave (não abre e fecha um aviso no Mister a cada volta).
    const conta = { chave: `conta-desconectada:instagram:${UUID}`, tipo: 'conta_desconectada' as const };
    expect(referenciaDoAviso(conta, [{ reference: conta.chave, notice_state: 'fechado' }])).toBe(conta.chave);
  });

  it('o que nunca vai: o telefone, o e-mail e o @ de cliente plantados nos nomes não saem, e o corpo continua no formato', () => {
    const plantado = {
      ...campanhas,
      items: [{ ...campanhas.items![0]!, name: 'Promo da Maria 21 99999-0000 maria@email.com' }],
    };
    const corpo = corpoDoResumo('semana', semana, agora, {
      campanhas: blocoCampanhas(plantado, LINK),
      material: blocoMaterial(
        { fotos_novas: 0, videos_novos: 0, itens_parados: 0, a_produzir: [{ id: UUID, plan_id: UUID, what: 'Foto com o @cliente_joao', media: 'foto', due_at: '2026-12-01T00:00:00Z', item: { day: '2026-12-03', time: '12:00', format: 'foto' } } as unknown as BrandPhotoRequest] },
        LINK,
      ),
    });
    const texto = JSON.stringify(corpo);
    for (const dado of ['99999', 'maria@email.com', '@cliente_joao', 'Maria']) expect(texto).not.toContain(dado);
    expect(problemasDoCorpo(corpo, ORIGEM)).toEqual([]);
  });

  it('o formato e os links: o Story é "stories" no Regem; sem o app em https, o link vai nulo', () => {
    expect([formatoNoRegem('story'), formatoNoRegem('reels'), formatoNoRegem('texto')]).toEqual(['stories', 'reels', null]);
    expect(linksDoLiame('http://localhost:3000')('/contas')).toBeNull();
    expect(linksDoLiame(`${ORIGEM}/qualquer`)('/contas')).toBe(`${ORIGEM}/contas`);
  });
});
