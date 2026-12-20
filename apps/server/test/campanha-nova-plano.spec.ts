import { captionWordSpans } from '@liame/contracts';
import { describe, expect, it } from 'vitest';
import { postNaoPode, postSaiu } from '../src/actions/campanha-nova-na-meta.js';
import {
  bloqueioDaLegenda,
  campanhaNovaDoRecurso,
  type EstadoDaCampanhaNova,
  fimDoDia,
  legendaComBebida,
  MELHORIAS_DO_CRIATIVO,
  PALAVRAS_DO_POST,
  parametrosDaCampanha,
  parametrosDoAnuncio,
  parametrosDoConjunto,
  parametrosDoCriativo,
  perfilDoInstagram,
  planoDaCampanhaNova,
  planoDeAtivar,
  planoDePausar,
  rastreioDoAnuncio,
  recursoDaCampanhaNova,
  semConfirmacaoDaMidia,
  tipoDoPostNoEstado,
  tipoQueViraAnuncio,
  verbaNaMenorUnidade,
} from '../src/campanhas/campanha-nova-plano.js';
import { tipoDaPublicacao } from '../src/fotos/do-seu-instagram.js';
import { bebidasAlcoolicas } from '../src/policy/anuncio.js';

// A4 · X5, parte 1, sem rede e sem banco: o plano da ferramenta `campanha_criar` e os parâmetros de cada objeto na Meta,
// pela referência reconferida em 11/11/2026 (D-A4-40): o objetivo de cada destino, a verba no conjunto sem dividir, o
// raio em quilômetros, o público sem a ampliação da Meta, o fim do dia no fuso da empresa, o criativo com a Página, o
// botão e o rastreio, e as melhorias todas desligadas.

const ID = '01900000-0000-7000-8000-000000000001';
const estado = (o: Partial<EstadoDaCampanhaNova> = {}): EstadoDaCampanhaNova => ({
  campanha: ID,
  marca: '01900000-0000-7000-8000-0000000000b1',
  nome: 'Combo sexta · novembro',
  objetivo: 'cardapio',
  peca: { id: '01900000-0000-7000-8000-0000000000c1', versao: 2, titulo: 'Smash duplo na sexta', texto: 'Peça o combo pelo cardápio.', botao: 'pedir_agora' },
  midia: { id: '01900000-0000-7000-8000-0000000000d1', tipo: 'foto', arquivo: 'a'.repeat(64) },
  pagina: { id: '1234567890', nome: 'Mister Burgers' },
  instagram: { id: '17840000000000001', nome: '@misterburgers' },
  loja: { id: '01900000-0000-7000-8000-0000000000e1', nome: 'Loja Centro', latitude: -22.906847, longitude: -43.172897 },
  raio_km: 5,
  verba_diaria_micros: 30_000_000,
  moeda: 'BRL',
  fim: null,
  fuso: 'America/Sao_Paulo',
  link: 'https://cardapio.exemplo.com.br/mister-centro',
  situacao: 'pedida',
  ativa: false,
  ...o,
});

describe('a campanha nova (A4 · X5, parte 1)', () => {
  it('o recurso e o plano: pedida vira criada; o que já foi criado, cancelado ou recusado não volta', () => {
    expect(campanhaNovaDoRecurso(recursoDaCampanhaNova(ID))).toBe(ID);
    expect(campanhaNovaDoRecurso('campanha:123')).toBeNull();
    expect(campanhaNovaDoRecurso('campanha_nova:nao-e-uuid')).toBeNull();
    const p = planoDaCampanhaNova(estado());
    expect(p.ok && p.desejado.situacao).toBe('criada');
    expect(planoDaCampanhaNova(estado({ situacao: 'criada' }))).toEqual({ ok: false, motivo: 'Esta campanha nova já foi criada na Meta, pausada.' });
    expect(planoDaCampanhaNova(estado({ situacao: 'cancelada' })).ok).toBe(false);
    // O texto com a promoção que a lei não deixa divulgar (base §6.5) não vai à Meta.
    const comSorteio = planoDaCampanhaNova(estado({ peca: { ...estado().peca!, texto: 'Participe do nosso sorteio!' } }));
    expect(comSorteio.ok).toBe(false);
    if (!comSorteio.ok) expect(comSorteio.motivo).toContain('Ministério da Fazenda');
    expect(planoDaCampanhaNova(estado({ objetivo: 'whatsapp' })).ok).toBe(false);
    expect(planoDaCampanhaNova({ qualquer: 1 }).ok).toBe(false);
  });

  it('ativar e pausar (parte 3): só a criada ativa; a ativa pausa; o resto não', () => {
    const criada = estado({ situacao: 'criada' });
    const a = planoDeAtivar(criada);
    expect(a.ok && a.desejado.ativa).toBe(true);
    expect(planoDeAtivar(estado())).toEqual({ ok: false, motivo: 'A campanha nova ainda não foi criada na Meta: ative depois que ela existir, pausada.' });
    expect(planoDeAtivar(estado({ situacao: 'criada', ativa: true }))).toEqual({ ok: false, motivo: 'Esta campanha nova já está ativa.' });
    const p = planoDePausar(estado({ situacao: 'criada', ativa: true }));
    expect(p.ok && p.desejado.ativa).toBe(false);
    expect(planoDePausar(criada).ok).toBe(false);
  });

  it('a campanha: Tráfego para o cardápio, Engajamento para o WhatsApp; sem categoria especial, sem verba própria, pausada', () => {
    expect(parametrosDaCampanha(estado())).toEqual({
      name: 'Combo sexta · novembro',
      objective: 'OUTCOME_TRAFFIC',
      status: 'PAUSED',
      buying_type: 'AUCTION',
      special_ad_categories: '[]',
      is_adset_budget_sharing_enabled: 'false',
    });
    expect(parametrosDaCampanha(estado({ objetivo: 'whatsapp', link: null })).objective).toBe('OUTCOME_ENGAGEMENT');
  });

  it('o conjunto: a verba em centavos, o raio em km, 18+, sem ampliar o público, o WhatsApp com a Página e o fim no fuso', () => {
    const c = parametrosDoConjunto(estado(), '111');
    expect(c).toMatchObject({ campaign_id: '111', status: 'PAUSED', daily_budget: '3000', bid_strategy: 'LOWEST_COST_WITHOUT_CAP', billing_event: 'IMPRESSIONS', optimization_goal: 'LINK_CLICKS' });
    expect(c.destination_type).toBeUndefined();
    expect(c.end_time).toBeUndefined();
    expect(JSON.parse(c.targeting!)).toEqual({
      geo_locations: { custom_locations: [{ latitude: -22.906847, longitude: -43.172897, radius: 5, distance_unit: 'kilometer' }] },
      age_min: 18,
      targeting_automation: { advantage_audience: 0 },
    });
    const w = parametrosDoConjunto(estado({ objetivo: 'whatsapp', link: null, fim: '2026-11-30', raio_km: 2.5 }), '111');
    expect(w).toMatchObject({ optimization_goal: 'CONVERSATIONS', destination_type: 'WHATSAPP', end_time: '2026-12-01T02:59:59.000Z' });
    expect(JSON.parse(w.promoted_object!)).toEqual({ page_id: '1234567890' });
    expect(w.name).toBe('Combo sexta · novembro · 2,5 km');
    // A verba com fração de centavo não vai à Meta.
    expect(verbaNaMenorUnidade(30_000_000)).toBe(3000);
    expect(verbaNaMenorUnidade(30_005_000)).toBeNull();
    expect(() => parametrosDoConjunto(estado({ verba_diaria_micros: 30_005_000 }), '111')).toThrow();
    // O fim do dia no fuso: 23:59:59 de São Paulo é 02:59:59 em UTC; em Manaus, 03:59:59.
    expect(fimDoDia('2026-11-30', 'America/Manaus')).toBe('2026-12-01T03:59:59.000Z');
  });

  it('o criativo: a Página e o Instagram dela, o texto e o título da peça, o botão com o mesmo link, o rastreio e as melhorias desligadas', () => {
    const c = parametrosDoCriativo(estado(), { tipo: 'foto', imagem: 'https://armazem.exemplo/foto.jpg' });
    const spec = JSON.parse(c.object_story_spec!);
    expect(spec).toEqual({
      page_id: '1234567890',
      instagram_user_id: '17840000000000001',
      link_data: {
        link: 'https://cardapio.exemplo.com.br/mister-centro',
        message: 'Peça o combo pelo cardápio.',
        name: 'Smash duplo na sexta',
        picture: 'https://armazem.exemplo/foto.jpg',
        call_to_action: { type: 'ORDER_NOW', value: { link: 'https://cardapio.exemplo.com.br/mister-centro' } },
      },
    });
    expect(c.url_tags).toBe(rastreioDoAnuncio());
    expect(c.url_tags).toBe('utm_source=meta&utm_medium=paid&utm_campaign={{campaign.name}}&campaign_id={{campaign.id}}&adset_id={{adset.id}}&ad_id={{ad.id}}');
    const melhorias = JSON.parse(c.degrees_of_freedom_spec!).creative_features_spec;
    expect(Object.keys(melhorias)).toHaveLength(MELHORIAS_DO_CRIATIVO.length);
    expect(Object.values(melhorias).every((m) => (m as { enroll_status: string }).enroll_status === 'OPT_OUT')).toBe(true);
    expect(c.degrees_of_freedom_spec).not.toContain('standard_enhancements');

    // O vídeo no WhatsApp: o vídeo e a capa, o botão do WhatsApp, sem o rastreio de site; sem o Instagram ligado, só a Página.
    const v = parametrosDoCriativo(estado({ objetivo: 'whatsapp', link: null, instagram: null }), { tipo: 'video', videoId: '999', capa: 'https://armazem.exemplo/capa.jpg' });
    expect(JSON.parse(v.object_story_spec!)).toEqual({
      page_id: '1234567890',
      video_data: {
        video_id: '999',
        image_url: 'https://armazem.exemplo/capa.jpg',
        message: 'Peça o combo pelo cardápio.',
        title: 'Smash duplo na sexta',
        call_to_action: { type: 'WHATSAPP_MESSAGE', value: { app_destination: 'WHATSAPP', link: 'https://api.whatsapp.com/send' } },
      },
    });
    expect(v.url_tags).toBeUndefined();
    expect(parametrosDoAnuncio(estado(), '222', '333')).toEqual({ name: 'Combo sexta · novembro · anúncio', adset_id: '222', creative: '{"creative_id":"333"}', status: 'PAUSED' });
  });

  it('o Reels (parte 6; D-A4-46): o post como está, pela Página e pelo Instagram dela, com o botão e o rastreio; sem peça', () => {
    const reels = estado({ nome: 'Reels de 18/09 · novembro', peca: null, midia: { id: '17900000000000042', tipo: 'reels', legenda: 'Smash duplo saindo da chapa. Peça pelo link da bio.' } });
    const p = planoDaCampanhaNova(reels);
    expect(p.ok && p.desejado.situacao).toBe('criada');
    const c = parametrosDoCriativo(reels, { tipo: 'post_do_instagram', id: '17900000000000042' });
    // O guia "Use Posts as Instagram Ads": `object_id`, `instagram_user_id`, `source_instagram_media_id` e o botão; nada de
    // `object_story_spec` (o texto e o vídeo são os do post).
    expect(c).toMatchObject({ object_id: '1234567890', instagram_user_id: '17840000000000001', source_instagram_media_id: '17900000000000042', url_tags: rastreioDoAnuncio() });
    expect(c.object_story_spec).toBeUndefined();
    expect(JSON.parse(c.call_to_action!)).toEqual({ type: 'ORDER_NOW', value: { link: 'https://cardapio.exemplo.com.br/mister-centro' } });
    expect(Object.keys(JSON.parse(c.degrees_of_freedom_spec!).creative_features_spec)).toHaveLength(MELHORIAS_DO_CRIATIVO.length);
    // No WhatsApp, o botão da conversa, sem o rastreio de site.
    const w = parametrosDoCriativo({ ...reels, objetivo: 'whatsapp', link: null }, { tipo: 'post_do_instagram', id: '17900000000000042' });
    expect(JSON.parse(w.call_to_action!)).toEqual({ type: 'WHATSAPP_MESSAGE', value: { app_destination: 'WHATSAPP', link: 'https://api.whatsapp.com/send' } });
    expect(w.url_tags).toBeUndefined();
    // O Reels sem o Instagram da Página não vira anúncio; a origem é uma ou outra, nunca as duas nem nenhuma.
    expect(planoDaCampanhaNova({ ...reels, instagram: null }).ok).toBe(false);
    expect(() => parametrosDoCriativo({ ...reels, instagram: null }, { tipo: 'post_do_instagram', id: '17900000000000042' })).toThrow();
    expect(planoDaCampanhaNova({ ...reels, peca: estado().peca }).ok).toBe(false);
    expect(planoDaCampanhaNova(estado({ peca: null })).ok).toBe(false);
    expect(planoDaCampanhaNova({ ...reels, midia: { id: 'nao-e-numero', tipo: 'reels', legenda: '' } }).ok).toBe(false);
    // O estado do Reels segue no formato de antes (os pedidos já guardados e o hash deles): a mensagem também.
    expect(planoDaCampanhaNova({ ...reels, instagram: null })).toEqual({ ok: false, motivo: 'O Reels é da conta do Instagram ligada à Página: conecte o Instagram da marca antes.' });
  });

  it('a foto e o carrossel publicados (PC9, parte 1): o mesmo caminho do Reels, com o tipo no estado; o vídeo do feed e o Story ficam de fora', () => {
    // Os tipos que viram campanha: a regra única do contrato, para o servidor e a tela.
    expect(['reels', 'foto', 'carrossel', 'video', 'story', 'STORY', 'ad', ''].map((k) => tipoQueViraAnuncio(k))).toEqual(['reels', 'foto', 'carrossel', null, null, null, null, null]);
    // A leitura de "Do seu Instagram" não guarda o Story (nem o anúncio): ele nunca chega ao pedido.
    expect(tipoDaPublicacao('IMAGE', 'STORY')).toBeNull();
    expect(tipoDaPublicacao('VIDEO', 'STORY')).toBeNull();
    expect(tipoDaPublicacao('IMAGE', 'FEED')).toBe('foto');
    expect(tipoDaPublicacao('CAROUSEL_ALBUM', 'FEED')).toBe('carrossel');

    for (const formato of ['foto', 'carrossel'] as const) {
      const post = estado({ nome: 'Foto de 18/09 · novembro', peca: null, midia: { id: '17900000000000077', tipo: 'post', formato, legenda: 'O smash da casa.' } });
      expect(tipoDoPostNoEstado(post.midia)).toBe(formato);
      const p = planoDaCampanhaNova(post);
      expect(p.ok && p.desejado.midia).toEqual({ id: '17900000000000077', tipo: 'post', formato, legenda: 'O smash da casa.' });
      // O criativo é o do guia, igual ao do Reels: o próprio post, sem `object_story_spec`.
      const c = parametrosDoCriativo(post, { tipo: 'post_do_instagram', id: '17900000000000077' });
      expect(c).toMatchObject({ object_id: '1234567890', instagram_user_id: '17840000000000001', source_instagram_media_id: '17900000000000077' });
      expect(c.object_story_spec).toBeUndefined();
      // O post e a peça juntos, ou o post sem o Instagram da Página, não passam.
      expect(planoDaCampanhaNova({ ...post, peca: estado().peca }).ok).toBe(false);
    }
    const foto = estado({ peca: null, midia: { id: '17900000000000077', tipo: 'post', formato: 'foto', legenda: '' } });
    expect(planoDaCampanhaNova({ ...foto, instagram: null })).toEqual({ ok: false, motivo: 'A foto é da conta do Instagram ligada à Página: conecte o Instagram da marca antes.' });
    const carrossel = estado({ peca: null, midia: { id: '17900000000000078', tipo: 'post', formato: 'carrossel', legenda: '' } });
    expect(planoDaCampanhaNova({ ...carrossel, instagram: null })).toEqual({ ok: false, motivo: 'O carrossel é da conta do Instagram ligada à Página: conecte o Instagram da marca antes.' });
    // O vídeo do feed e o Story não entram no estado do post.
    for (const formato of ['video', 'story']) {
      expect(planoDaCampanhaNova({ ...foto, midia: { id: '17900000000000079', tipo: 'post', formato, legenda: '' } })).toEqual({ ok: false, motivo: 'Esta ferramenta é para uma campanha nova do Liame.' });
    }
  });

  it('o texto certo por tipo de post (PC9, parte 1): o Reels como antes; a foto e o carrossel com o gênero de cada um', () => {
    // O Reels, palavra por palavra como na X5, parte 6.
    expect(postSaiu('reels')).toBe('O Reels desta campanha saiu do Instagram da marca (ou da leitura do Liame): a campanha não foi criada.');
    expect(postNaoPode('reels')).toBe(
      'A Meta não deixa este Reels virar anúncio (por exemplo, com música do Instagram ou um filtro interativo): a campanha não foi criada, e nada foi criado na Meta. Use um vídeo de Fotos.',
    );
    expect(postSaiu('foto')).toBe('A foto desta campanha saiu do Instagram da marca (ou da leitura do Liame): a campanha não foi criada.');
    expect(postSaiu('carrossel')).toBe('O carrossel desta campanha saiu do Instagram da marca (ou da leitura do Liame): a campanha não foi criada.');
    expect(postNaoPode('foto')).toBe(
      'A Meta não deixa esta foto virar anúncio (por exemplo, com música do Instagram ou um filtro interativo): a campanha não foi criada, e nada foi criado na Meta. Use uma foto de Fotos, numa peça de Criativos.',
    );
    expect(postNaoPode('carrossel')).toMatch(/^A Meta não deixa este carrossel virar anúncio /);
    expect(Object.keys(PALAVRAS_DO_POST)).toEqual(['reels', 'foto', 'carrossel']);
  });
});

describe('a campanha com raio (R6 do plano da região; D-RG-48 a D-RG-51)', () => {
  it('alcance: Reconhecimento otimizado para alcance, a frequência de 2 a cada 7 dias, a Página promovida e o botão para o cardápio com o rastreio', () => {
    const e = estado({ objetivo: 'alcance' });
    expect(planoDaCampanhaNova(e).ok).toBe(true);
    expect(parametrosDaCampanha(e).objective).toBe('OUTCOME_AWARENESS');
    const c = parametrosDoConjunto(e, 'C1');
    expect(c.optimization_goal).toBe('REACH');
    expect(JSON.parse(c.frequency_control_specs!)).toEqual([{ event: 'IMPRESSIONS', interval_days: 7, max_frequency: 2 }]);
    expect(JSON.parse(c.promoted_object!)).toEqual({ page_id: '1234567890' });
    expect(c.destination_type).toBeUndefined();
    const cr = parametrosDoCriativo(e, { tipo: 'foto', imagem: 'https://arquivos.exemplo/foto.jpg' });
    expect(JSON.parse(cr.object_story_spec!).link_data.call_to_action).toEqual({ type: 'ORDER_NOW', value: { link: 'https://cardapio.exemplo.com.br/mister-centro' } });
    expect(cr.url_tags).toBe(rastreioDoAnuncio());
    // O alcance leva ao cardápio: sem o link, o plano recusa.
    expect(planoDaCampanhaNova(estado({ objetivo: 'alcance', link: null })).ok).toBe(false);
  });

  it('seguidores: Tráfego para o perfil do Instagram (VISIT_INSTAGRAM_PROFILE), o botão de ver o perfil, sem o link do cardápio e sem rastreio', () => {
    const e = estado({ objetivo: 'seguidores', link: null });
    expect(planoDaCampanhaNova(e).ok).toBe(true);
    expect(parametrosDaCampanha(e).objective).toBe('OUTCOME_TRAFFIC');
    const c = parametrosDoConjunto(e, 'C1');
    expect(c).toMatchObject({ optimization_goal: 'VISIT_INSTAGRAM_PROFILE', destination_type: 'INSTAGRAM_PROFILE' });
    expect(c.frequency_control_specs).toBeUndefined();
    const cr = parametrosDoCriativo(e, { tipo: 'foto', imagem: 'https://arquivos.exemplo/foto.jpg' });
    expect(JSON.parse(cr.object_story_spec!).link_data).toMatchObject({
      link: 'https://www.instagram.com/misterburgers/',
      call_to_action: { type: 'VIEW_INSTAGRAM_PROFILE', value: { link: 'https://www.instagram.com/misterburgers/' } },
    });
    expect(cr.url_tags).toBeUndefined();
    // Sem o Instagram ligado à Página, ou com o link do cardápio, o plano recusa.
    expect(planoDaCampanhaNova(estado({ objetivo: 'seguidores', link: null, instagram: null }))).toEqual({
      ok: false,
      motivo: 'Seguidores no Instagram pede o Instagram ligado à Página: conecte o Instagram da marca antes.',
    });
    expect(planoDaCampanhaNova(estado({ objetivo: 'seguidores' })).ok).toBe(false);
  });

  it('o perfil do Instagram pelo nome da conta, sem o @; o nome fora do formato não vira link', () => {
    expect(perfilDoInstagram('@casa.brasa_rj')).toBe('https://www.instagram.com/casa.brasa_rj/');
    expect(perfilDoInstagram('misterburgers')).toBe('https://www.instagram.com/misterburgers/');
    expect(perfilDoInstagram('@')).toBeNull();
    expect(perfilDoInstagram('nome com espaço')).toBeNull();
    expect(perfilDoInstagram('a'.repeat(31))).toBeNull();
  });
});

describe('a campanha por bairros (R6, parte 3; D-RG-53 e D-RG-54)', () => {
  const bairros = [
    { codigo: '3304557001', nome: 'Centro', meta: '333', latitude: -22.9, longitude: -43.17, raio_km: 2 },
    { codigo: '3304557002', nome: 'Glória', meta: null, latitude: -22.92, longitude: -43.175, raio_km: 1 },
    { codigo: '3304557003', nome: 'Lapa', meta: null, latitude: -22.913, longitude: -43.18, raio_km: 1 },
  ];

  it('o conjunto: os bairros da Meta pela chave e os círculos dos outros, em km; o nome diz quantos bairros', () => {
    const c = parametrosDoConjunto(estado({ raio_km: null, bairros }), '111');
    expect(JSON.parse(c.targeting as string)).toEqual({
      geo_locations: {
        custom_locations: [
          { latitude: -22.92, longitude: -43.175, radius: 1, distance_unit: 'kilometer' },
          { latitude: -22.913, longitude: -43.18, radius: 1, distance_unit: 'kilometer' },
        ],
        neighborhoods: [{ key: '333' }],
      },
      age_min: 18,
      targeting_automation: { advantage_audience: 0 },
    });
    expect(c.name).toMatch(/ · 3 bairros$/);
  });

  it('o plano: o raio ou os bairros, um dos dois; o estado antigo (sem bairros) continua valendo', () => {
    expect(planoDaCampanhaNova(estado({ raio_km: null, bairros })).ok).toBe(true);
    expect(planoDaCampanhaNova(estado({ raio_km: 5, bairros: null })).ok).toBe(true);
    expect(planoDaCampanhaNova(estado({ raio_km: 5 })).ok).toBe(true);
    expect(planoDaCampanhaNova(estado({ raio_km: 5, bairros }))).toEqual({ ok: false, motivo: 'Quem vê a campanha é o raio em volta da loja ou os bairros: um dos dois.' });
    expect(planoDaCampanhaNova(estado({ raio_km: null, bairros: null })).ok).toBe(false);
    // O bairro fora da régua (o círculo de 1 a 3 km, o código de 10 algarismos) não vira plano.
    expect(planoDaCampanhaNova(estado({ raio_km: null, bairros: [{ ...bairros[1]!, raio_km: 4 }] })).ok).toBe(false);
  });
});

describe('a bebida alcoólica na campanha a partir de um post (D-A4-59, a parte 0 do anúncio de bebida)', () => {
  it('a legenda: o mesmo detector do Criativo; a legenda sem bebida passa; a palavra inteira, com acento, maiúsculas e espaços seguidos', () => {
    // A legenda sem bebida (o suco, o refri, o "ginásio" e a "vinheta" não são bebida alcoólica pela palavra inteira).
    for (const legenda of ['Smash duplo saindo da chapa. Peça pelo link da bio.', 'Suco natural, refri e o ginásio do bairro na vinheta.', '', null, undefined]) {
      expect(bloqueioDaLegenda(legenda)).toBeNull();
    }
    const legenda = 'Smash + CHOPP  gelado 🍺 e Caipirinha de limão. Long   Neck no balde!';
    // Desde a X10 (P53): as palavras de mais de uma unidade da mesma legenda ("balde") e a versão das regras que a leu.
    expect(bloqueioDaLegenda(legenda)).toEqual({ reason: 'legenda_com_bebida', words: bebidasAlcoolicas(legenda), units: ['balde'], rules_version: 2 });
    expect(bloqueioDaLegenda(legenda)!.words).toEqual(['chopp', 'caipirinha', 'long neck']);
    expect(bloqueioDaLegenda('Sexta é dia de chope em DOBRO, e 2 latas por R$ 10!')!.units).toEqual(['em dobro', '2 latas']);
    expect(bloqueioDaLegenda('Chope gelado no balcão.')!.units).toEqual([]);
    // A palavra de unidade sem bebida não barra: o "em dobro" do lanche é oferta comum.
    expect(bloqueioDaLegenda('Smash em dobro na sexta.')).toBeNull();
    // Até 20 palavras (o limite do contrato), sem repetir.
    const muitas = 'cerveja chope vinho espumante champanhe prosecco caipirinha caipiroska drink whisky vodka gin cachaça tequila licor conhaque sangria mojito margarita negroni aperol heineken';
    expect(bloqueioDaLegenda(muitas)!.words).toHaveLength(20);
    expect(bloqueioDaLegenda('Cerveja, cerveja e CERVEJA')!.words).toEqual(['cerveja']);
  });

  it('onde as palavras estão na legenda (o contrato): a palavra como foi escrita, com acento e os espaços seguidos; a palavra inteira', () => {
    const legenda = 'Long  Neck e Cachaça! Gin? ginásio';
    expect(captionWordSpans(legenda, ['long neck', 'cachaca', 'gin'])).toEqual([
      { start: 0, end: 10, word: 'long neck' },
      { start: 13, end: 20, word: 'cachaca' },
      { start: 22, end: 25, word: 'gin' },
    ]);
    expect(legenda.slice(0, 10)).toBe('Long  Neck');
    expect(legenda.slice(13, 20)).toBe('Cachaça');
    // A palavra que não está na legenda, a vazia e a repetida na lista: nada a mais.
    expect(captionWordSpans('Smash duplo', ['cerveja', ''])).toEqual([]);
    expect(captionWordSpans('vinho e Vinho', ['vinho', 'vinho'])).toEqual([
      { start: 0, end: 5, word: 'vinho' },
      { start: 8, end: 13, word: 'vinho' },
    ]);
  });

  it('o motivo com o tipo do post e as palavras como foram escritas, na ordem da legenda, até 5', () => {
    const legenda = 'Smash + CHOPP gelado, Chopp de novo e vinho';
    expect(legendaComBebida('reels', legenda, bloqueioDaLegenda(legenda)!.words)).toBe(
      'Este Reels não vira anúncio: a legenda cita bebida alcoólica (“CHOPP”, “vinho”). O anúncio a partir de um post usa a legenda como está, sem lugar para a cláusula de advertência.',
    );
    expect(legendaComBebida('foto', 'Cerveja gelada', ['cerveja'])).toMatch(/^Esta foto não vira anúncio: a legenda cita bebida alcoólica \(“Cerveja”\)\. /);
    expect(legendaComBebida('carrossel', 'Vinho tinto', ['vinho'])).toMatch(/^Este carrossel não vira anúncio: /);
    expect(legendaComBebida(null, 'Vinho tinto', ['vinho'])).toMatch(/^Este post não vira anúncio: /);
    const seis = 'cerveja, vinho, gin, vodka, tequila e licor';
    expect(legendaComBebida('reels', seis, bloqueioDaLegenda(seis)!.words)).toContain('(“cerveja”, “vinho”, “gin”, “vodka”, “tequila”)');
  });

  it('a recusa sem a confirmação da mídia, com as palavras do P53: a foto, o vídeo, o post de cada tipo e os criativos do teste', () => {
    expect(semConfirmacaoDaMidia('foto')).toBe('Confirme o que a foto mostra. Se ela mostra bebida, escolha outra foto.');
    expect(semConfirmacaoDaMidia('video')).toBe('Confirme o que o vídeo mostra. Se ele mostra bebida, escolha outro vídeo.');
    expect(semConfirmacaoDaMidia('criativos')).toBe('Confirme o que a foto ou o vídeo de cada criativo mostra. Se algum mostra bebida, escolha outra foto ou outro vídeo.');
    expect(semConfirmacaoDaMidia('video', 'reels')).toBe('Confirme o que o Reels mostra. Se ele mostra bebida, escolha outro post.');
    expect(semConfirmacaoDaMidia('foto', 'foto')).toBe('Confirme o que a foto mostra. Se ela mostra bebida, escolha outro post.');
    expect(semConfirmacaoDaMidia('foto', 'carrossel')).toBe('Confirme o que o carrossel mostra. Se ele mostra bebida, escolha outro post.');
  });
});
