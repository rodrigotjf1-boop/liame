import type { BrandPhoto, InstagramMedia, NewCampaignOptionsResponse, NewCampaignResponse } from '@liame/contracts';
import { createElement, createRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BlocoDoPost, PostComBebida, PreviaDoPost } from '../src/components/criativos/campanha-do-reels';
import {
  bairroEscolhivel,
  bairrosEmAprovacoes,
  type CamposDaCampanha,
  comoVaiNaMeta,
  conferirCampanha,
  deOndeVemOBairro,
  detectorDaLegenda,
  dicaDaConfirmacao,
  dicaDosBairros,
  diaDoReels,
  efeitoDaCampanha,
  enderecoDoPedirPeca,
  erroDoPedido,
  falaDoLinkDaBio,
  idDaCampanhaNova,
  linhaDaEstimativa,
  linhaDoTopo,
  linkDoGerenciador,
  nomeDaCampanhaDoPost,
  notaDaElegibilidade,
  notaDoLinkDaBio,
  palavrasDoPost,
  paraAnunciarABebida,
  partesDaLegenda,
  passosDaCriacao,
  pessoasEscritas,
  postViraCampanha,
  raiosDaLoja,
  recusaDaLegenda,
  SEM_INSTAGRAM_NA_PAGINA,
  semConfirmacao,
  situacaoDaCampanha,
  textoDaConfirmacao,
  unidadesDaLegenda,
  VALE_PARA_TODO_POST,
} from '../src/components/criativos/campanha-nova-textos';
import { EstimativaDoRaio } from '../src/components/criativos/estimativa-do-raio';
import { GavetaCampanhaNova, type SugestaoNaGaveta } from '../src/components/criativos/gaveta-campanha-nova';
import { PreviaDosBairros } from '../src/components/criativos/previa-dos-bairros';
import { GavetaDoInstagram } from '../src/components/fotos/gaveta-do-instagram';
import { type Modo, ModoProvider } from '../src/lib/modo';

// A campanha nova (A4, X5, parte 5; P42): a tela confere o mesmo que o servidor antes de mandar, a recusa do servidor vai
// para o campo certo, e Aprovações mostra a criação passo a passo.

const LOJA = '0190a000-0000-7000-8000-000000000001';
const OUTRA = '0190a000-0000-7000-8000-000000000002';
const opcoes = (o: Partial<NewCampaignOptionsResponse> = {}): NewCampaignOptionsResponse => ({
  enabled: true,
  blocks: [],
  ad_account: { name: 'Mister Burgers', currency: 'BRL' },
  page: { name: 'Mister Burgers' },
  instagram: { name: '@misterburgers' },
  units: [
    { id: LOJA, name: 'Loja Centro', address: 'Rua da Assembleia, 10, Centro', has_address: true, delivery_radius_km: 4, menu_available: true, menu_block: null },
    { id: OUTRA, name: 'Loja Tijuca', address: null, has_address: false, delivery_radius_km: null, menu_available: false, menu_block: 'A loja recebe os pedidos online por outra plataforma: use o objetivo de conversas no WhatsApp.' },
  ],
  campaign_cap_micros: 50_000_000,
  top_of_funnel: null,
  by_piece: [],
  by_reels: [],
  ...o,
});
const midia = (o: Partial<BrandPhoto> = {}): BrandPhoto =>
  ({ id: 'f1', brand_id: 'b', product: 'Smash', description: '', width: 1080, height: 1350, kind: 'foto_produto', thumbnail_url: 'x', url: 'x', ...o }) as BrandPhoto;
const campos = (o: Partial<CamposDaCampanha> = {}): CamposDaCampanha => ({ midia: 'f1', loja: LOJA, nome: 'Combo sexta', objetivo: 'cardapio', raio: 5, quem: 'raio', bairros: [], verba: '30,00', fim: '', confirmou: true, ...o });

describe('campanha nova: a conferência da gaveta', () => {
  it('o pedido certo passa; cada recusa vai para o seu campo, com as palavras do servidor', () => {
    expect(conferirCampanha(campos(), opcoes(), [midia()], '2026-11-11')).toEqual({});
    const video = midia({ id: 'v1', kind: 'video', video: { width: 1080, height: 1920, duration_ms: 18_000, media_type: 'video/mp4', has_audio: true, has_cover: false } });
    expect(conferirCampanha(campos({ midia: 'v1' }), opcoes(), [video], '2026-11-11').midia).toBe('O anúncio de vídeo leva a capa: escolha a capa do vídeo em Fotos, ou use outro vídeo.');
    expect(conferirCampanha(campos({ loja: OUTRA }), opcoes(), [midia()], '2026-11-11').loja).toMatch(/^A campanha mostra o anúncio em volta da loja/);
    const semCardapio = opcoes({ units: [{ ...opcoes().units[1]!, has_address: true }] });
    expect(conferirCampanha(campos({ loja: OUTRA }), semCardapio, [midia()], '2026-11-11').objetivo).toBe('A loja recebe os pedidos online por outra plataforma: use o objetivo de conversas no WhatsApp.');
    expect(conferirCampanha(campos({ loja: OUTRA, objetivo: 'whatsapp' }), semCardapio, [midia()], '2026-11-11')).toEqual({});
    expect(conferirCampanha(campos({ verba: '30,005' }), opcoes(), [midia()], '2026-11-11').verba).toBe('Digite a verba diária em reais, como 30,00.');
    expect(conferirCampanha(campos({ verba: '60' }), opcoes(), [midia()], '2026-11-11').verba).toMatch(/^A verba diária passa do teto por campanha, que é de R\$\s50,00 por dia/);
    expect(conferirCampanha(campos({ fim: '2026-11-11' }), opcoes(), [midia()], '2026-11-11').fim).toBe('A data de fim precisa ser depois de hoje.');
    expect(conferirCampanha(campos({ nome: '  ' }), opcoes(), [midia()], '2026-11-11').nome).toBe('Dê um nome à campanha.');
  });

  it('a campanha com raio (R6): alcance pede o cardápio, seguidores pede o Instagram, e os dois cabem no teto de 25% do mês', () => {
    expect(conferirCampanha(campos({ objetivo: 'alcance' }), opcoes(), [midia()], '2026-11-11')).toEqual({});
    const semCardapio = opcoes({ units: [{ ...opcoes().units[1]!, has_address: true }] });
    expect(conferirCampanha(campos({ loja: OUTRA, objetivo: 'alcance' }), semCardapio, [midia()], '2026-11-11').objetivo).toMatch(/^A loja recebe os pedidos online/);
    expect(conferirCampanha(campos({ objetivo: 'seguidores' }), opcoes(), [midia()], '2026-11-11')).toEqual({});
    expect(conferirCampanha(campos({ objetivo: 'seguidores' }), opcoes({ instagram: null }), [midia()], '2026-11-11').objetivo).toMatch(/^Seguidores no Instagram leva ao perfil/);
    // O teto do topo: R$ 100 por dia nos 10 dias que faltam; R$ 60 já reservados por dia.
    const topo = { cap_micros: 1_000_000_000, used_micros: 600_000_000, days_left: 10 };
    expect(conferirCampanha(campos({ objetivo: 'alcance', verba: '40,00' }), opcoes({ top_of_funnel: topo }), [midia()], '2026-11-11')).toEqual({});
    const passa = conferirCampanha(campos({ objetivo: 'alcance', verba: '45,00' }), opcoes({ top_of_funnel: topo }), [midia()], '2026-11-11').verba;
    expect(passa).toMatch(/Esta passa do teto: diminua a verba diária para até R\$\s40,00\.$/);
    // O cardápio não conta no topo.
    expect(conferirCampanha(campos({ verba: '45,00' }), opcoes({ top_of_funnel: topo }), [midia()], '2026-11-11')).toEqual({});
    const linha = linhaDoTopo(topo, 30_000_000);
    expect(linha.passa).toBe(false);
    expect(linha.texto.replace(/ /g, ' ')).toBe('Alcance e seguidores: até 25% do teto do mês (R$ 1.000,00). Já há R$ 600,00 reservados em campanhas assim; esta usa até R$ 300,00 até o fim do mês.');
    expect(erroDoPedido({ status: 422, code: 'acima-do-teto-do-topo', title: 't', detail: 'd' } as never).campo).toBe('verba');
    expect(erroDoPedido({ status: 422, code: 'sem-instagram-na-pagina', title: 't', detail: 'd' } as never).campo).toBe('objetivo');
  });

  it('o Reels (X5, parte 6): a mídia é o próprio post, não há o que escolher em Fotos; o resto confere igual', () => {
    expect(conferirCampanha(campos({ midia: null }), opcoes(), [], '2026-11-11', true)).toEqual({});
    expect(conferirCampanha(campos({ midia: null, loja: OUTRA }), opcoes(), [], '2026-11-11', true).loja).toMatch(/^A campanha mostra o anúncio em volta da loja/);
    // Sem o Reels, a mesma lista vazia pede a foto ou o vídeo.
    expect(conferirCampanha(campos({ midia: null }), opcoes(), [], '2026-11-11').midia).toBe('Escolha uma foto ou um vídeo de Fotos.');
  });

  it('o Reels: o nome sugerido, o dia no fuso da loja e a nota do link da bio', () => {
    // 01:30 em UTC do dia 19 ainda é o dia 18 em São Paulo.
    expect(diaDoReels('2026-09-19T01:30:00Z')).toBe('18/09');
    expect(nomeDaCampanhaDoPost('reels', '2026-09-19T01:30:00Z', '2026-11-11')).toBe('Reels de 18/09 · novembro');
    expect(falaDoLinkDaBio('Smash duplo saindo da chapa 🔥 Peça pelo link da bio.')).toBe(true);
    expect(falaDoLinkDaBio('Link na bio!')).toBe(true);
    expect(falaDoLinkDaBio('Peça pelo cardápio')).toBe(false);
    expect(notaDoLinkDaBio('cardapio')).toBe('A legenda fala do link da bio, porque é a do post. No anúncio, o botão “Pedir agora” já leva ao cardápio.');
    expect(notaDoLinkDaBio('whatsapp')).toMatch(/“Enviar mensagem” já leva à conversa\.$/);
  });

  it('a recusa do servidor: o código diz o campo; o resto vai no erro geral', () => {
    expect(erroDoPedido({ status: 422, code: 'loja-sem-endereco', title: 'Falta o endereço da loja', detail: 'Ajuste o endereço.' })).toEqual({ campo: 'loja', texto: 'Ajuste o endereço.' });
    expect(erroDoPedido({ status: 409, code: 'ja-pedida', title: 'Já existe um pedido com esta peça', detail: 'Decida esse antes.' })).toEqual({ campo: null, texto: 'Decida esse antes.' });
  });

  it('os raios: 3, 5 e 8 km, e o de entrega da loja só quando é outro, dentro de 1 a 15 km, em passos de 0,5', () => {
    expect(raiosDaLoja(opcoes().units[0]!).map((r) => r.rotulo)).toEqual(['3 km', '5 km', '8 km', 'Raio de entrega (4 km)']);
    expect(raiosDaLoja({ ...opcoes().units[0]!, delivery_radius_km: 5 }).map((r) => r.km)).toEqual([3, 5, 8]);
    expect(raiosDaLoja({ ...opcoes().units[0]!, delivery_radius_km: 4.3 }).map((r) => r.km)).toEqual([3, 5, 8]);
    expect(raiosDaLoja(null).length).toBe(3);
  });

  it('o efeito: nasce pausada; com a verba, quanto gasta por dia depois de ativada', () => {
    expect(efeitoDaCampanha('')).toMatch(/Digite a verba diária/);
    expect(efeitoDaCampanha('30')).toMatch(/Ativada, ela gasta até R\$\s30,00 por dia\.$/);
  });
});

describe('campanha nova: a situação e o passo a passo', () => {
  const c = (o: Partial<NewCampaignResponse> = {}): NewCampaignResponse =>
    ({
      id: '0190a000-0000-7000-8000-0000000000aa',
      status: 'criando',
      active: false,
      meta: { campaign_id: '1', adset_id: '2', video_id: null, creative_id: null, ad_id: null },
      ...o,
    }) as NewCampaignResponse;

  it('criando com vídeo: a campanha e o conjunto feitos, o vídeo agora, o resto pendente', () => {
    expect(passosDaCriacao(c(), true).map((p) => `${p.rotulo}:${p.estado}`)).toEqual(['A campanha:feito', 'O conjunto:feito', 'O vídeo:agora', 'O criativo:pendente', 'O anúncio:pendente']);
    expect(passosDaCriacao(c(), true)[2]!.detalhe).toBe('a Meta prepara o vídeo (até 15 minutos)');
    // Cada um com a sua concordância.
    expect(passosDaCriacao(c(), true).slice(0, 2).map((p) => p.detalhe)).toEqual(['criada na Meta, pausada', 'criado na Meta, pausado']);
    expect(passosDaCriacao(c({ status: 'nao_criada' }), false).map((p) => p.estado)).toEqual(['feito', 'feito', 'pendente', 'pendente']);
  });

  it('a etiqueta de cada situação', () => {
    // Pausada não é perigo: a etiqueta neutra, como no P42.
    expect(situacaoDaCampanha({ status: 'criada', active: false })).toEqual({ rotulo: 'Criada e pausada', tom: 'neutro' });
    expect(situacaoDaCampanha({ status: 'criada', active: true })).toEqual({ rotulo: 'Ativa na Meta', tom: 'concluido' });
    expect(situacaoDaCampanha({ status: 'nao_criada', active: false }).tom).toBe('perigo');
  });

  it('o link do Gerenciador abre na conta da campanha (sem o prefixo act_)', () => {
    expect(linkDoGerenciador('120210', 'act_9876')).toBe('https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=9876&selected_campaign_ids=120210');
    expect(linkDoGerenciador('120210', null)).toBe('https://adsmanager.facebook.com/adsmanager/manage/campaigns?selected_campaign_ids=120210');
  });

  it('o recurso do pedido aponta para a campanha nova', () => {
    expect(idDaCampanhaNova('campanha_nova:0190a000-0000-7000-8000-0000000000aa')).toBe('0190a000-0000-7000-8000-0000000000aa');
    expect(idDaCampanhaNova('campanha:123')).toBeNull();
  });
});

describe('campanha nova: a estimativa de público no raio (R6, parte 2; D-RG-50)', () => {
  const pronta = (lower: number, upper: number, enough: boolean) => ({ status: 'pronta' as const, lower, upper, minimum: 1000, enough });

  it('as pessoas escritas de forma curta, como no protótipo', () => {
    expect(pessoasEscritas(760)).toBe('760');
    expect(pessoasEscritas(1500)).toBe('1.500');
    expect(pessoasEscritas(182_400)).toBe('182 mil');
    expect(pessoasEscritas(999_600)).toBe('1 milhão');
    expect(pessoasEscritas(1_240_000)).toBe('1,2 milhão');
    expect(pessoasEscritas(2_400_000)).toBe('2,4 milhões');
  });

  it('a linha: a faixa no raio; pequeno demais com a frase do servidor; sem a estimativa, o pedido segue', () => {
    expect(linhaDaEstimativa(pronta(182_000, 214_000, true), 5, 'Loja Centro')).toMatchObject({ tom: 'ok', destaque: 'Cerca de 182 mil a 214 mil pessoas' });
    expect(linhaDaEstimativa(pronta(182_000, 214_000, true), 5, 'Loja Centro').texto).toContain('no raio de 5 km, pela estimativa da Meta (lida agora)');
    // A mesma frase da recusa `publico-pequeno` do servidor (`textoDoPublicoPequeno`).
    expect(linhaDaEstimativa(pronta(640, 760, false), 2.5, 'Loja Centro')).toEqual({
      tom: 'pequeno',
      titulo: 'Público pequeno demais no raio',
      destaque: null,
      texto: 'A Meta estima de 640 a 760 pessoas de 18 anos ou mais num raio de 2,5 km em volta da Loja Centro: com menos de 1.000 pessoas, ela não entrega bem. Aumente o raio.',
    });
    const sem = { status: 'sem_estimativa' as const, lower: null, upper: null, minimum: 1000, enough: null };
    expect(linhaDaEstimativa(sem, 5, 'Loja Centro')).toMatchObject({ tom: 'sem', texto: 'A Meta não deu a estimativa deste raio agora: o pedido pode seguir sem ela.' });
    expect(linhaDaEstimativa({ ...sem, status: 'indisponivel' }, 5, 'Loja Centro').tom).toBe('sem');
    expect(linhaDaEstimativa('falhou', 5, 'Loja Centro').texto).toBe('Não deu para ler a estimativa da Meta agora: o pedido pode seguir sem ela.');
  });

  it('a tela: lendo, a faixa como informação e o pequeno como aviso que impede', () => {
    const aviso = createRef<HTMLDivElement>();
    const html = (e: Parameters<typeof EstimativaDoRaio>[0]['estimativa']) => renderToStaticMarkup(createElement(EstimativaDoRaio, { id: 'p', estimativa: e, km: 3, loja: 'Loja Centro', aviso }));
    expect(html('lendo')).toContain('Lendo a estimativa da Meta para este raio…');
    expect(html('lendo')).toContain('role="status"');
    const ok = html(pronta(64_000, 75_000, true));
    expect(ok).toContain('<b>Cerca de 64 mil a 75 mil pessoas</b>');
    expect(ok).toContain('role="status"');
    const pequeno = html(pronta(640, 760, false));
    expect(pequeno).toContain('role="alert"');
    expect(pequeno).toContain('<b>Público pequeno demais no raio</b>');
    expect(pequeno).toContain('num raio de 3 km em volta da Loja Centro');
  });
});

describe('campanha nova: quem vê por bairros (R6, parte 3; D-RG-53 a D-RG-56)', () => {
  const bairro = (o: Record<string, unknown> = {}) => ({
    code: '3304557001',
    name: 'Centro',
    delivery_area: true,
    orders: null,
    orders_days: null,
    how: 'circulo',
    radius_km: 1.5,
    x_km: 0.2,
    y_km: 0.1,
    ...o,
  });

  it('a conferência: nos bairros, pelo menos um e até 20; a recusa do servidor vai para os bairros', () => {
    expect(conferirCampanha(campos({ quem: 'bairros', bairros: [] }), opcoes(), [midia()], '2026-11-13').bairros).toBe(
      'Marque pelo menos um bairro, ou volte para o raio em volta da loja.',
    );
    expect(conferirCampanha(campos({ quem: 'bairros', bairros: ['3304557001'] }), opcoes(), [midia()], '2026-11-13').bairros).toBeUndefined();
    expect(conferirCampanha(campos({ quem: 'bairros', bairros: Array.from({ length: 21 }, (_, i) => String(3304557000 + i)) }), opcoes(), [midia()], '2026-11-13').bairros).toBe(
      'Até 20 bairros por campanha.',
    );
    // No raio, os bairros marcados antes não contam.
    expect(conferirCampanha(campos({ quem: 'raio', bairros: [] }), opcoes(), [midia()], '2026-11-13').bairros).toBeUndefined();
    expect(erroDoPedido({ status: 422, code: 'bairro-sem-centro', title: 't', detail: 'O Liame ainda não tem o centro de Glória no mapa.' })).toEqual({
      campo: 'bairros',
      texto: 'O Liame ainda não tem o centro de Glória no mapa.',
    });
  });

  it('como cada bairro vai para a Meta e de onde ele veio; só o que tem o centro pode ser marcado', () => {
    expect(comoVaiNaMeta(bairro({ how: 'meta' }))).toBe('na Meta, o bairro dela');
    expect(comoVaiNaMeta(bairro({ how: 'circulo', radius_km: 1.5 }))).toBe('na Meta, um círculo de 1,5 km no centro');
    expect(comoVaiNaMeta(bairro({ how: 'procurando', radius_km: null }))).toBe('procurando o centro do bairro no mapa…');
    expect(comoVaiNaMeta(bairro({ how: 'sem_centro', radius_km: null }))).toBe('o mapa não achou o centro deste bairro: não dá para escolher');
    expect([bairroEscolhivel({ how: 'meta' }), bairroEscolhivel({ how: 'circulo' }), bairroEscolhivel({ how: 'procurando' }), bairroEscolhivel({ how: 'sem_centro' })]).toEqual([true, true, false, false]);
    expect(deOndeVemOBairro({ delivery_area: true, orders: 312, orders_days: 28 })).toBe('área de entrega · 312 pedidos em 28 dias');
    expect(deOndeVemOBairro({ delivery_area: false, orders: 37, orders_days: 28 })).toBe('37 pedidos em 28 dias');
    expect(deOndeVemOBairro({ delivery_area: false, orders: null, orders_days: null })).toBe('da busca');
    expect(dicaDosBairros(4)).toMatch(/^4 de até 20 bairros\. /);
    expect(bairrosEmAprovacoes([
      { code: '1', name: 'Centro', meta: true, radius_km: 2 },
      { code: '2', name: 'Glória', meta: false, radius_km: 1 },
    ])).toBe('Centro (o bairro da Meta), Glória (círculo de 1 km)');
  });

  it('a estimativa nos bairros: a faixa dos bairros juntos e o pequeno com a frase do servidor', () => {
    const pronta = (lower: number, upper: number, enough: boolean) => ({ status: 'pronta' as const, lower, upper, minimum: 1000, enough });
    expect(linhaDaEstimativa(pronta(81_000, 97_000, true), 5, 'Loja Centro', 4)).toMatchObject({ tom: 'ok', destaque: 'Cerca de 81 mil a 97 mil pessoas' });
    expect(linhaDaEstimativa(pronta(81_000, 97_000, true), 5, 'Loja Centro', 4).texto).toContain('nos 4 bairros escolhidos');
    // A mesma frase da recusa `publico-pequeno` do servidor (`textoDoPublicoPequenoNosBairros`).
    expect(linhaDaEstimativa(pronta(300, 400, false), 5, 'Loja Centro', 1)).toEqual({
      tom: 'pequeno',
      titulo: 'Público pequeno demais nos bairros',
      destaque: null,
      texto: 'A Meta estima de 300 a 400 pessoas de 18 anos ou mais no bairro escolhido: com menos de 1.000 pessoas, ela não entrega bem. Escolha mais bairros.',
    });
  });

  it('a prévia em escala: a loja, o círculo do Liame e o bairro da Meta, com o título que diz quem é quem', () => {
    const html = renderToStaticMarkup(
      createElement(PreviaDosBairros, {
        bairros: [bairro({ code: 'a', name: 'Centro', how: 'meta', radius_km: 2 }), bairro({ code: 'b', name: 'Glória', how: 'circulo', radius_km: 1, x_km: -0.8, y_km: -2.2 })],
        loja: 'Loja Centro',
        id: 'pv',
      }),
    );
    expect(html).toContain('role="img"');
    expect(html).toContain('Prévia em escala: a Loja Centro e os 2 bairros marcados. Pelo bairro da Meta: Centro. Por um círculo no centro: Glória.');
    expect(html).toContain('class="cn-c-meta"');
    expect(html).toContain('class="cn-c-liame"');
    expect(html).toContain('1 km');
    // Sem bairro com o centro, não desenha nada.
    expect(renderToStaticMarkup(createElement(PreviaDosBairros, { bairros: [bairro({ x_km: null, y_km: null, radius_km: null })], loja: 'Loja Centro', id: 'pv' }))).toBe('');
  });
});

describe('campanha nova: a foto e o carrossel publicados (PC9, parte 1; a X5, parte 6, estendida; P42 sem tela nova)', () => {
  const semMarcas = (html: string) => html.replace(/<[^>]+>/g, '');
  const post = (o: Partial<InstagramMedia> = {}): InstagramMedia => ({
    id: '17900000000000077',
    kind: 'foto',
    caption: 'O smash da casa.',
    permalink: 'https://www.instagram.com/p/abc123/',
    thumbnail_url: 'https://scontent.cdninstagram.com/v/foto.jpg?oe=1',
    has_file: true,
    // 21:00 em UTC do dia 18 é 18/09 em São Paulo.
    published_at: '2026-09-18T21:00:00.000Z',
    metrics: { views: null, reach: 900, likes: 80, comments: 4, saved: 12, shares: 3 },
    metrics_read_at: '2026-09-20T09:00:00.000Z',
    ...o,
  });

  it('quais posts viram campanha: o Reels, a foto e o carrossel; o vídeo do feed e o Story não (a regra do servidor)', () => {
    expect(['reels', 'foto', 'carrossel', 'video', 'story'].map((kind) => postViraCampanha({ kind }))).toEqual([true, true, true, false, false]);
  });

  it('as palavras de cada tipo, com o gênero: o Reels como no P42; a foto e o carrossel dizem o que são', () => {
    expect(nomeDaCampanhaDoPost('foto', '2026-09-18T21:00:00Z', '2026-11-30')).toBe('Foto de 18/09 · novembro');
    expect(nomeDaCampanhaDoPost('carrossel', '2026-09-18T21:00:00Z', '2026-11-30')).toBe('Carrossel de 18/09 · novembro');
    // O Reels, palavra por palavra como antes (a nota da X5, parte 6).
    expect(notaDaElegibilidade('reels')).toBe('Antes, o Liame pergunta à Meta se este Reels pode virar anúncio: o Reels com música do Instagram ou com filtro interativo não pode.');
    expect(notaDaElegibilidade('foto')).toBe('Antes, o Liame pergunta à Meta se esta foto pode virar anúncio: a foto com música do Instagram ou com filtro interativo não pode.');
    expect(notaDaElegibilidade('carrossel')).toBe('Antes, o Liame pergunta à Meta se este carrossel pode virar anúncio: o carrossel com música do Instagram ou com filtro interativo não pode.');
    expect([palavrasDoPost('reels').postado, palavrasDoPost('foto').postado, palavrasDoPost('carrossel').postado]).toEqual([
      'onde o Reels foi postado',
      'onde a foto foi postada',
      'onde o carrossel foi postado',
    ]);
    expect([palavrasDoPost('reels').pelo, palavrasDoPost('foto').pelo, palavrasDoPost('carrossel').pelo]).toEqual(['pelo Reels', 'pela foto', 'pelo carrossel']);
    // Sem o tipo (ou com um que não vira campanha), as palavras de "post", nunca as do Reels.
    expect(palavrasDoPost(null).o).toBe('o post');
    expect(palavrasDoPost('video').o).toBe('o post');
    // A recusa da Página sem o Instagram: a mesma frase do servidor, para todo post.
    expect(SEM_INSTAGRAM_NA_PAGINA).toMatch(/^O anúncio de um post do Instagram sai em nome do Instagram ligado à Página da marca\./);
  });

  it('a gaveta do Instagram: o bloco da campanha na foto e no carrossel, com as palavras de cada um; o vídeo do feed sem o bloco', () => {
    const campanha = { atual: null, podePedir: true, aoUsar: () => undefined };
    const gaveta = (p: InstagramMedia, c: Parameters<typeof GavetaDoInstagram>[0]['campanha'] = campanha) =>
      renderToStaticMarkup(createElement(GavetaDoInstagram, { publicacao: p, agora: new Date(2026, 10, 30, 12), reserva: { current: null }, campanha: c, aoFechar: () => undefined }));
    const foto = gaveta(post());
    expect(foto).toContain('data-ig-campanha=""');
    expect(semMarcas(foto)).toContain('Usar como base de um anúncio');
    expect(semMarcas(foto)).toContain('A foto vira uma campanha na Meta como está no post, criada pausada');
    expect(semMarcas(foto)).toContain('se ela pode virar anúncio');
    const carrossel = semMarcas(gaveta(post({ kind: 'carrossel' })));
    expect(carrossel).toContain('O carrossel vira uma campanha na Meta como está no post');
    // O Reels, como antes.
    expect(semMarcas(gaveta(post({ kind: 'reels' })))).toContain('O Reels vira uma campanha na Meta como está no post, criada pausada: não aparece para ninguém e não gasta até você ativar. Antes, o Liame pergunta à Meta se ele pode virar anúncio');
    // A situação de um pedido em aberto e a do não criado, com o gênero do post.
    const andando = { campaign_id: '0190a000-0000-7000-8000-0000000000aa', instagram_media_id: '17900000000000077', status: 'pedida' as const, active: false, action_id: '0190a000-0000-7000-8000-0000000000bb' };
    const emAberto = gaveta(post(), { ...campanha, atual: andando });
    expect(semMarcas(emAberto)).toContain('Esta foto já tem um pedido de campanha: decida em Aprovações antes de pedir outro.');
    expect(emAberto).not.toContain('data-ig-campanha=""');
    expect(semMarcas(gaveta(post({ kind: 'carrossel' }), { ...campanha, atual: { ...andando, status: 'nao_criada' } }))).toContain('A última campanha com este carrossel não foi criada');
    // O vídeo do feed não vira campanha por aqui: sem o bloco nem o botão.
    const video = gaveta(post({ kind: 'video' }));
    expect(video).not.toContain('data-ig-campanha');
    expect(semMarcas(video)).not.toContain('Campanha nova na Meta');
  });

  it('o bloco e a prévia: a foto e o carrossel na forma da imagem, sem o "play"; o Reels com o "play"', () => {
    const bloco = semMarcas(renderToStaticMarkup(createElement(BlocoDoPost, { post: post() })));
    for (const t of ['A foto', 'Foto de 18/09', 'O smash da casa.', 'A foto e a legenda', 'ficam como estão no post', OUTRO_DA_FOTO]) expect(bloco, t).toContain(t);
    expect(bloco).not.toContain('Reels');
    expect(semMarcas(renderToStaticMarkup(createElement(BlocoDoPost, { post: post({ kind: 'carrossel' }) })))).toContain('Os itens do carrossel e a legenda');
    const previa = (kind: string, p: Pick<InstagramMedia, 'thumbnail_url' | 'caption'> | null = post({ kind })) =>
      renderToStaticMarkup(createElement(PreviaDoPost, { post: p, tipo: kind, objetivo: 'cardapio', nome: '@misterburgers' }));
    const foto = previa('foto');
    expect(foto).toContain('alt="Foto: O smash da casa."');
    expect(foto).not.toContain('cn-play');
    expect(foto).toContain('cn-midia--quadrada');
    expect(previa('carrossel')).toContain('alt="Capa do carrossel: O smash da casa."');
    const reels = previa('reels');
    expect(reels).toContain('cn-play');
    expect(reels).toContain('cn-midia--alta');
    expect(reels).toContain('alt="Capa do Reels: O smash da casa."');
    // O post que saiu da leitura (Aprovações): a frase com o tipo que a campanha guardou.
    expect(semMarcas(previa('foto', null))).toContain('A foto saiu da leitura do Instagram da marca.');
    expect(semMarcas(previa('reels', null))).toContain('O Reels saiu da leitura do Instagram da marca.');
  });

  it('a gaveta da campanha: o título, de onde abriu, quem assina e a nota da Meta dizem o tipo do post', () => {
    const gaveta = (p: InstagramMedia) =>
      semMarcas(
        renderToStaticMarkup(
          createElement(GavetaCampanhaNova, { brandId: 'b', origem: { tipo: 'instagram', post: p }, opcoes: opcoes(), hoje: '2026-11-30', aoFechar: () => undefined, aoCriado: () => undefined }),
        ),
      );
    const foto = gaveta(post());
    for (const t of [
      'Campanha a partir de uma foto',
      'no post de 18/09, pelo botão “Usar como base de um anúncio”',
      'a conta ligada à Página, onde a foto foi postada',
      'o anúncio vai como a foto está',
      'Antes, o Liame pergunta à Meta se esta foto pode virar anúncio',
    ])
      expect(foto, t).toContain(t);
    expect(foto).not.toContain('Reels');
    // Sem a foto ou o vídeo de Fotos a escolher: a mídia é o próprio post.
    expect(foto).not.toContain('A foto ou o vídeo');
    const carrossel = gaveta(post({ kind: 'carrossel' }));
    expect(carrossel).toContain('Campanha a partir de um carrossel');
    expect(carrossel).toContain('onde o carrossel foi postado');
    // O Reels, como no P42.
    const reels = gaveta(post({ kind: 'reels' }));
    for (const t of ['Campanha a partir de um Reels', 'no Reels de 18/09', 'onde o Reels foi postado', 'o anúncio vai como o Reels está']) expect(reels, t).toContain(t);
  });
});

const OUTRO_DA_FOTO = 'Para outro texto, o caminho é uma peça aprovada em Criativos, com uma foto de Fotos.';

describe('a bebida alcoólica na campanha nova (D-A4-59, a parte 0; P53)', () => {
  const semMarcas = (html: string) => html.replace(/<[^>]+>/g, '');
  const post = (o: Partial<InstagramMedia> = {}): InstagramMedia => ({
    id: '17900000000000088',
    kind: 'reels',
    caption: 'Smash + CHOPP  gelado 🍺 e Caipirinha de limão.',
    permalink: 'https://www.instagram.com/reel/abc123/',
    thumbnail_url: 'https://scontent.cdninstagram.com/v/reels.jpg?oe=1',
    has_file: true,
    published_at: '2026-09-18T21:00:00.000Z',
    metrics: { views: 1200, reach: 900, likes: 80, comments: 4, saved: 12, shares: 3 },
    metrics_read_at: '2026-09-20T09:00:00.000Z',
    ad_block: { reason: 'legenda_com_bebida', words: ['chopp', 'caipirinha'] },
    ...o,
  });
  const gaveta = (p: InstagramMedia, modo: Modo = 'lite', sugestao: SugestaoNaGaveta | null = null) =>
    renderToStaticMarkup(
      createElement(ModoProvider, {
        inicial: modo,
        children: createElement(GavetaCampanhaNova, { brandId: 'b', origem: { tipo: 'instagram', post: p }, sugestao, opcoes: opcoes(), hoje: '2026-11-30', aoFechar: () => undefined, aoCriado: () => undefined }),
      }),
    );

  it('sem a confirmação, a gaveta pede antes de mandar, com as palavras do servidor; a recusa do servidor vai para a caixa', () => {
    const hoje = '2026-11-11';
    expect(conferirCampanha(campos({ confirmou: false }), opcoes(), [midia()], hoje).confirmacao).toBe('Confirme o que a foto mostra. Se ela mostra bebida, escolha outra foto.');
    const video = midia({ id: 'v1', kind: 'video', video: { width: 1080, height: 1920, duration_ms: 18_000, media_type: 'video/mp4', has_audio: true, has_cover: true } });
    expect(conferirCampanha(campos({ midia: 'v1', confirmou: false }), opcoes(), [video], hoje).confirmacao).toBe('Confirme o que o vídeo mostra. Se ele mostra bebida, escolha outro vídeo.');
    const doPost = (kind: string) => conferirCampanha(campos({ midia: null, confirmou: false }), opcoes(), [], hoje, true, kind).confirmacao;
    expect(doPost('reels')).toBe('Confirme o que o Reels mostra. Se ele mostra bebida, escolha outro post.');
    expect(doPost('foto')).toBe('Confirme o que a foto mostra. Se ela mostra bebida, escolha outro post.');
    expect(doPost('carrossel')).toBe('Confirme o que o carrossel mostra. Se ele mostra bebida, escolha outro post.');
    // Marcada, nada a dizer; a recusa da rota vai para a caixa.
    expect(conferirCampanha(campos(), opcoes(), [midia()], hoje)).toEqual({});
    expect(conferirCampanha(campos({ midia: null }), opcoes(), [], hoje, true, 'reels')).toEqual({});
    expect(erroDoPedido({ status: 422, code: 'midia-sem-confirmacao', title: 't', detail: 'Confirme o que a foto mostra.' })).toEqual({ campo: 'confirmacao', texto: 'Confirme o que a foto mostra.' });
    expect(semConfirmacao(null, false)).toBe('Confirme o que a foto mostra. Se ela mostra bebida, escolha outra foto.');
  });

  it('os textos da caixa (P53): a mídia de Fotos e o post de cada tipo, com o gênero; a dica diz onde a confirmação fica', () => {
    expect(textoDaConfirmacao(null, false)).toBe('Confirmo que a foto não mostra bebida alcoólica: nem copo, garrafa ou lata de bebida, nem alguém bebendo.');
    expect(textoDaConfirmacao(null, true)).toMatch(/^Confirmo que o vídeo não mostra bebida alcoólica: /);
    expect([textoDaConfirmacao('reels', true), textoDaConfirmacao('foto', false), textoDaConfirmacao('carrossel', false)].map((t) => t.split(' não mostra')[0])).toEqual([
      'Confirmo que o Reels',
      'Confirmo que a foto',
      'Confirmo que o carrossel',
    ]);
    expect(dicaDaConfirmacao(null, false)).toBe(
      'Se a foto mostra bebida, a Meta conta o anúncio como de bebida alcoólica, que pede a cláusula de advertência: escolha outra foto. O Liame não vê o que a foto mostra; a sua confirmação fica na auditoria do pedido.',
    );
    expect(dicaDaConfirmacao(null, true)).toContain(': escolha outro vídeo. O Liame não vê o que o vídeo mostra;');
    expect(dicaDaConfirmacao('reels', true)).toContain(': escolha outro post. O Liame não vê o que o Reels mostra;');
  });

  it('a legenda com as palavras marcadas: como foi escrita, com maiúsculas e espaços; os trechos que se encostam viram um', () => {
    expect(partesDaLegenda('Smash + CHOPP  gelado e Caipirinha.', ['chopp', 'caipirinha'])).toEqual([
      { texto: 'Smash + ', marcada: false },
      { texto: 'CHOPP', marcada: true },
      { texto: '  gelado e ', marcada: false },
      { texto: 'Caipirinha', marcada: true },
      { texto: '.', marcada: false },
    ]);
    expect(partesDaLegenda('Long   Neck no balde', ['long neck', 'neck'])).toEqual([
      { texto: 'Long   Neck', marcada: true },
      { texto: ' no balde', marcada: false },
    ]);
    expect(partesDaLegenda('Sem bebida', ['cerveja'])).toEqual([{ texto: 'Sem bebida', marcada: false }]);
    expect(partesDaLegenda('', ['cerveja'])).toEqual([]);
    const legenda = renderToStaticMarkup(createElement(PostComBebida, { post: post(), palavras: ['chopp', 'caipirinha'] }));
    expect(legenda).toContain('<p>Smash + <mark>CHOPP</mark>  gelado 🍺 e <mark>Caipirinha</mark> de limão.</p>');
  });

  it('a gaveta do post com bebida na legenda: o motivo, a legenda marcada e o que fazer, sem o formulário; o Pro diz de onde vem', () => {
    const lite = gaveta(post());
    const texto = semMarcas(lite);
    const { titulo, porque } = recusaDaLegenda('reels');
    expect(titulo).toBe('Este Reels não vira anúncio: a legenda cita bebida alcoólica.');
    expect(porque).toBe('O anúncio a partir de um post usa a legenda como está, sem lugar para a cláusula de advertência.');
    expect(VALE_PARA_TODO_POST).toBe('Vale para toda campanha a partir de um post ou Reels, com os anúncios de bebida ligados ou não.');
    // O que fazer (a sobra da parte 0, com a X10): anunciar a bebida pela peça do Criativo, pelo "Pedir uma peça".
    const fazer = paraAnunciarABebida(['chopp', 'caipirinha']);
    expect(fazer).toBe('Para anunciar a bebida (chopp), use “Pedir uma peça”: a peça do Criativo leva a cláusula, vai só para maiores de 18 e mostra uma unidade só.');
    for (const t of [titulo, porque, 'Reels de 18/09', 'A legenda, como foi publicada', VALE_PARA_TODO_POST, fazer, 'Escolher outro post', 'Pedir uma peça']) {
      expect(texto, t).toContain(t);
    }
    expect(lite).toContain(`href="${enderecoDoPedirPeca('b').replace('&', '&amp;')}"`);
    expect(enderecoDoPedirPeca('b 1')).toBe('/criativos?pedir=1&marca=b%201');
    expect(lite).toContain('<mark>CHOPP</mark>');
    expect(lite).toContain('role="alert"');
    expect(lite).not.toContain('<form');
    expect(lite).not.toContain('type="checkbox"');
    // O detector "versão 2" (a sobra da parte 0): só no Pro, com a versão que o servidor usou; sem ela, sem o número.
    expect(texto).not.toContain('mesmo detector das regras de anúncio');
    expect(semMarcas(gaveta(post(), 'pro'))).toContain(detectorDaLegenda());
    expect(semMarcas(gaveta(post({ ad_block: { reason: 'legenda_com_bebida', words: ['chopp'], rules_version: 2 } }), 'pro'))).toContain(
      'A legenda passa pelo mesmo detector das regras de anúncio (versão 2) antes de virar pedido.',
    );
    // O "em dobro" (a sobra da parte 0): as unidades vão na recusa e ficam marcadas na legenda.
    expect(unidadesDaLegenda(['em dobro'])).toBe('E “em dobro” é oferta de mais de uma unidade.');
    expect(unidadesDaLegenda(['em dobro', '2 por 1', 'em dobro'])).toBe('E “em dobro” e “2 por 1” são ofertas de mais de uma unidade.');
    expect(unidadesDaLegenda(undefined)).toBeNull();
    const dobro = gaveta(post({ caption: 'Chopp gelado em dobro hoje.', ad_block: { reason: 'legenda_com_bebida', words: ['chopp'], units: ['em dobro'], rules_version: 2 } }));
    expect(semMarcas(dobro)).toContain('E “em dobro” é oferta de mais de uma unidade.');
    expect(dobro).toContain('<mark>Chopp</mark>');
    expect(dobro).toContain('<mark>em dobro</mark>');
    // A foto e o carrossel com o gênero de cada um; aberta pela sugestão, "Fechar".
    expect(semMarcas(gaveta(post({ kind: 'foto' })))).toContain('Esta foto não vira anúncio: a legenda cita bebida alcoólica.');
    expect(semMarcas(gaveta(post({ kind: 'carrossel' })))).toContain('Este carrossel não vira anúncio: a legenda cita bebida alcoólica.');
    const sugestao: SugestaoNaGaveta = { id: 's1', rotulo: 'Impulsionar o que foi bem', objetivo: 'alcance', lojaId: LOJA, raio: 5, verbaMicros: 6_000_000, fim: '2026-12-05' };
    const daSugestao = semMarcas(gaveta(post(), 'lite', sugestao));
    expect(daSugestao).toContain('Fechar');
    expect(daSugestao).not.toContain('Escolher outro post');
  });

  it('a gaveta do post sem bebida: a caixa da confirmação desmarcada, ligada ao rótulo e à dica; a resposta de antes, igual', () => {
    const html = gaveta(post({ ad_block: null, caption: 'Smash duplo saindo da chapa.' }));
    const caixa = /<label class="check" for="([^"]+)"><input type="checkbox" id="([^"]+)" data-campo="confirmacao"[^>]*aria-describedby="([^"]+)"[^>]*>/.exec(html);
    expect(caixa).not.toBeNull();
    expect(caixa![2]).toBe(caixa![1]);
    expect(caixa![3]).toBe(`${caixa![1]}-d`);
    expect(html).toContain(`id="${caixa![1]}-d"`);
    expect(caixa![0]).not.toContain('checked');
    expect(semMarcas(html)).toContain(textoDaConfirmacao('reels', true));
    expect(semMarcas(html)).toContain(dicaDaConfirmacao('reels', true));
    expect(html).toContain('<form');
    // A resposta de antes de 07/12/2026, sem `ad_block`: o formulário com a caixa.
    const { ad_block: _semCampo, ...antiga } = post();
    expect(gaveta(antiga as InstagramMedia)).toContain('data-campo="confirmacao"');
  });
});
