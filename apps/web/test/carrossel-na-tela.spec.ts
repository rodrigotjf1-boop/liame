import type { ActionResponse, BrandPhoto, PostChannelResponse, PostListResponse, PostResponse } from '@liame/contracts';
import { createElement, createRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CampoDoCarrossel } from '@/components/agenda/campo-do-carrossel';
import {
  alternarNoCarrossel,
  campoDaRecusaDoCarrossel,
  contagemDoCarrossel,
  dicaDaOrdem,
  dicaDoCanalNoCarrossel,
  erroDoCarrossel,
  fatoDoCarrossel,
  type FotoEscolhida,
  fotosDoCarrossel,
  itensNoPedido,
  moverNoCarrossel,
  notaDoInstagram,
  posicaoNoCarrossel,
  proporcaoDaPrimeira,
  proporcaoDoPost,
  quadroNoCarrossel,
  recortarNoCarrossel,
  sobraNoCarrossel,
} from '@/components/agenda/carrossel-do-post';
import { GavetaNovoPost } from '@/components/agenda/gaveta-novo-post';
import { GavetaPost } from '@/components/agenda/gaveta-post';
import { PreviasDoPost } from '@/components/agenda/previas-do-post';
import { avisoDoNovo, dicaDoTexto, telaDaAgenda } from '@/components/agenda/textos';
import { DetalhePost } from '@/components/aprovacoes/detalhe-post';
import { type AcaoDePost, postApresentado, resultadoDoPost } from '@/components/aprovacoes/post-textos';
import { grupoDe } from '@/components/aprovacoes/textos';

// PC7, parte 2: o carrossel na tela (a parte 1, o servidor, está no ar). Sem protótipo próprio do "novo post em
// carrossel": os padrões das gavetas e das prévias que existem e a contagem "1/N" do P47. As contas da proporção e do
// recorte são as do servidor (`apps/server/src/posts/recorte.ts`); o pedido leva o recorte só com o Instagram e só na foto
// fora da proporção da primeira; cada recusa do servidor vai ao campo certo; o cartão da Agenda, a gaveta do post, a
// prévia de cada canal e o pedido em Aprovações mostram as fotos na ordem. "Hoje" é quinta, 26/11/2026, em São Paulo.

const SP = 'America/Sao_Paulo';
const HOJE = '2026-11-26';
const MARCA = '22222222-2222-4222-8222-222222222222';
const id = (n: number) => `33333333-3333-4333-8333-${String(n).padStart(12, '0')}`;
const sp = (dia: string, hora: string) => new Date(`${dia}T${hora}:00-03:00`).toISOString();
const semMarcas = (html: string) => html.replace(/<[^>]+>/g, '');

function foto(n: number, largura: number, altura: number, o: Partial<BrandPhoto> = {}): BrandPhoto {
  return {
    id: id(900 + n),
    brand_id: MARCA,
    product: `Produto ${n}`,
    description: '',
    width: largura,
    height: altura,
    bytes: 400_000,
    orientation: largura === altura ? 'quadrada' : largura > altura ? 'horizontal' : 'vertical',
    narrow_for_instagram: false,
    instagram_crop: 'nenhum',
    uploaded_at: sp('2026-11-01', '09:00'),
    uploaded_by: null,
    url: `https://imagens.exemplo/f${n}.jpg`,
    thumbnail_url: `https://imagens.exemplo/f${n}-mini.jpg`,
    urls_expire_at: sp(HOJE, '10:05'),
    ...o,
  } as BrandPhoto;
}
/** Em pé, já em 4:5; quadrada; deitada; e alta demais (9:16). */
const EM_PE = foto(1, 1080, 1350);
const QUADRADA = foto(2, 1080, 1080);
const DEITADA = foto(3, 1920, 1080);
const ALTA = foto(4, 1080, 1920);
const FOTOS = [EM_PE, QUADRADA, DEITADA, ALTA];
const MAPA = new Map(FOTOS.map((f) => [f.id, f]));

function canal(c: 'instagram' | 'facebook', parcial: Partial<PostChannelResponse> = {}): PostChannelResponse {
  return {
    channel: c,
    account_id: id(c === 'instagram' ? 61 : 62),
    account_name: c === 'instagram' ? '@misterburgers' : 'Mister Burgers',
    text: c === 'instagram' ? 'Três jeitos de pedir o TRIO. Peça pelo link da bio.' : 'Três jeitos de pedir o TRIO.',
    status: 'aguardando',
    permalink: null,
    error: null,
    published_at: null,
    removed_at: null,
    metrics: null,
    metrics_status: null,
    metrics_read_at: null,
    retry_until: null,
    ...parcial,
  };
}

/** O carrossel de amanhã, 19:00: a foto em pé (a capa, 4:5), a deitada no recorte 30 e a alta no recorte 80. */
function carrossel(parcial: Partial<PostResponse> = {}, canais?: PostChannelResponse[]): PostResponse {
  return {
    id: id(1),
    brand_id: MARCA,
    kind: 'post',
    media: 'carrossel',
    carousel_aspect: '4:5',
    items: [
      { position: 1, photo_id: EM_PE.id, crop_pos: null },
      { position: 2, photo_id: DEITADA.id, crop_pos: 30 },
      { position: 3, photo_id: ALTA.id, crop_pos: 80 },
    ],
    photo_id: EM_PE.id,
    crop_pos: null,
    publish_at: sp('2026-11-27', '19:00'),
    action_id: id(500),
    status: 'esperando_aprovacao',
    created_at: sp(HOJE, '09:00'),
    channels: canais ?? [canal('instagram'), canal('facebook')],
    removal: null,
    link: null,
    ...parcial,
  };
}

const contas: PostListResponse['channels'] = [
  { channel: 'instagram', accounts: [{ id: id(61), name: '@misterburgers' }] },
  { channel: 'facebook', accounts: [{ id: id(62), name: 'Mister Burgers' }] },
];

describe('o carrossel na tela (PC7, parte 2): as contas', () => {
  it('a proporção pela primeira foto e o recorte de cada uma, como o servidor', () => {
    // Em pé, 4:5; quadrada ou deitada, 1:1.
    expect([proporcaoDaPrimeira(1080, 1350), proporcaoDaPrimeira(1080, 1080), proporcaoDaPrimeira(1920, 1080)]).toEqual(['4:5', '1:1', '1:1']);
    // A resposta do servidor vale; sem ela (resposta antiga), a da primeira foto.
    expect(proporcaoDoPost({ carousel_aspect: '1:1' }, EM_PE)).toBe('1:1');
    expect(proporcaoDoPost({}, ALTA)).toBe('4:5');
    expect(proporcaoDoPost({}, null)).toBe('1:1');
    // Já na proporção (com a folga de 0,1% do servidor): nada a recortar.
    expect(sobraNoCarrossel(1080, 1350, '4:5')).toBeNull();
    expect(sobraNoCarrossel(1080, 1351, '4:5')).toBeNull();
    expect(sobraNoCarrossel(1080, 1360, '4:5')).toBe('cima');
    expect(sobraNoCarrossel(1080, 1080, '4:5')).toBe('lados');
    expect(sobraNoCarrossel(1920, 1080, '1:1')).toBe('lados');
    expect(sobraNoCarrossel(1080, 1920, '1:1')).toBe('cima');
    expect(sobraNoCarrossel(0, 1080, '1:1')).toBeNull();
    // O quadro sobre a foto inteira, em %: a alta perde em cima e embaixo; a larga, dos lados.
    expect(quadroNoCarrossel(1000, 2000, '4:5', 0)).toEqual({ top: 0, left: 0, width: 100, height: 62.5 });
    expect(quadroNoCarrossel(1000, 2000, '4:5', 100)).toEqual({ top: 37.5, left: 0, width: 100, height: 62.5 });
    expect(quadroNoCarrossel(1000, 2000, '4:5', 50)).toEqual({ top: 18.75, left: 0, width: 100, height: 62.5 });
    expect(quadroNoCarrossel(2000, 1000, '1:1', 100)).toEqual({ top: 0, left: 50, width: 50, height: 100 });
    expect(quadroNoCarrossel(1080, 1080, '1:1', 30)).toBeNull();
    // Na prévia, o mesmo ponto pelo `object-position`.
    expect(posicaoNoCarrossel('lados', 30)).toBe('30% 50%');
    expect(posicaoNoCarrossel('cima', 0)).toBe('50% 0%');
    expect(posicaoNoCarrossel('cima', null)).toBe('50% 50%');
  });

  it('a escolha e a ordem: entra no fim, sai ao tocar de novo, até 10; subir, descer e o recorte', () => {
    let l: FotoEscolhida[] = [];
    l = alternarNoCarrossel(l, 'a');
    l = alternarNoCarrossel(l, 'b');
    l = alternarNoCarrossel(l, 'c');
    expect(l.map((x) => x.id)).toEqual(['a', 'b', 'c']);
    expect(l[0]!.recorte).toBe(50);
    expect(alternarNoCarrossel(l, 'b').map((x) => x.id)).toEqual(['a', 'c']);
    const dez = Array.from({ length: 10 }, (_, i) => ({ id: `f${i}`, recorte: 50 }));
    expect(alternarNoCarrossel(dez, 'outra')).toHaveLength(10);
    expect(moverNoCarrossel(l, 'c', -1).map((x) => x.id)).toEqual(['a', 'c', 'b']);
    expect(moverNoCarrossel(l, 'a', 1).map((x) => x.id)).toEqual(['b', 'a', 'c']);
    // Nas pontas, nada muda.
    expect(moverNoCarrossel(l, 'a', -1).map((x) => x.id)).toEqual(['a', 'b', 'c']);
    expect(moverNoCarrossel(l, 'c', 1).map((x) => x.id)).toEqual(['a', 'b', 'c']);
    expect(recortarNoCarrossel(l, 'b', 130).find((x) => x.id === 'b')!.recorte).toBe(100);
    expect(recortarNoCarrossel(l, 'b', -5).find((x) => x.id === 'b')!.recorte).toBe(0);
    // A conferência antes de mandar: de 2 a 10.
    expect(erroDoCarrossel(0)).toBe('Escolha de 2 a 10 fotos para o carrossel.');
    expect(erroDoCarrossel(1)).toBe('Escolha pelo menos mais uma foto: o carrossel leva de 2 a 10.');
    expect([erroDoCarrossel(2), erroDoCarrossel(10)]).toEqual([null, null]);
    expect(erroDoCarrossel(11)).toBe('O carrossel leva até 10 fotos: tire as que passarem.');
  });

  it('o pedido: as fotos na ordem, o recorte só com o Instagram e só na que não cabe na proporção da primeira', () => {
    const lista = [
      { id: EM_PE.id, recorte: 50 },
      { id: QUADRADA.id, recorte: 20 },
      { id: ALTA.id, recorte: 80 },
    ];
    // A primeira em pé: 4:5. Ela já cabe (sem recorte); a quadrada e a alta vão recortadas.
    expect(itensNoPedido(lista, FOTOS, true)).toEqual([{ photo_id: EM_PE.id }, { photo_id: QUADRADA.id, crop_pos: 20 }, { photo_id: ALTA.id, crop_pos: 80 }]);
    // A primeira quadrada: 1:1. Agora é a em pé que vai recortada.
    expect(itensNoPedido([lista[1]!, lista[0]!], FOTOS, true)).toEqual([{ photo_id: QUADRADA.id }, { photo_id: EM_PE.id, crop_pos: 50 }]);
    // Sem o Instagram, a Página leva as fotos inteiras: nenhum recorte no pedido.
    expect(itensNoPedido(lista, FOTOS, false)).toEqual([{ photo_id: EM_PE.id }, { photo_id: QUADRADA.id }, { photo_id: ALTA.id }]);
  });

  it('cada recusa do servidor vai ao campo certo; as de sempre ficam com o `campoDaRecusa`', () => {
    const r = (status: number, code: string, path?: string) => campoDaRecusaDoCarrossel({ status, code, errors: path ? [{ path, message: 'x' }] : undefined });
    expect(r(422, 'foto-repetida', 'items.2.photo_id')).toEqual({ item: 2 });
    expect(r(422, 'foto-fora-da-marca', 'items.0.photo_id')).toEqual({ item: 0 });
    expect(r(422, 'carrossel-so-de-fotos', 'items.1.photo_id')).toEqual({ item: 1 });
    expect(r(400, 'validacao', 'items')).toEqual({ campo: 'carrossel' });
    expect(r(409, 'funcao-desligada')).toEqual({ campo: 'midia' });
    expect(r(422, 'carrossel-sem-story', 'format')).toEqual({ campo: 'midia' });
    expect(r(422, 'carrossel-sem-pacote', 'channels')).toEqual({ campo: 'canais' });
    for (const code of ['foto-ou-carrossel', 'recorte-por-foto', 'capa-so-no-video']) expect(r(422, code, 'photo_id')).toEqual({ campo: 'carrossel' });
    expect(r(422, 'hora-fora-da-janela', 'publish_at')).toBeNull();
    expect(r(422, 'texto-vazio', 'channels')).toBeNull();
    // O lugar fora do que o carrossel aceita não aponta foto nenhuma.
    expect(r(422, 'foto-repetida', 'items.12.photo_id')).toEqual({ campo: 'carrossel' });
  });

  it('as frases: a contagem, a dica da ordem, a de cada canal, a nota do Instagram, o fato, o aviso e o texto', () => {
    expect(contagemDoCarrossel(4)).toBe('Carrossel · 4 fotos');
    expect(contagemDoCarrossel(1)).toBe('Carrossel · 1 foto');
    expect(dicaDaOrdem('4:5', true, true, 3)).toBe('A primeira é a capa. No Instagram, todas saem em 4:5, em pé, como a primeira: mova o quadro da que não couber. Na Página, as fotos vão inteiras.');
    expect(dicaDaOrdem('1:1', false, true, 1)).toBe('A primeira é a capa. Na Página, as fotos vão inteiras, nesta ordem. Escolha pelo menos mais uma.');
    expect(dicaDaOrdem(null, false, false, 2)).toContain('Escolha onde sai');
    expect(dicaDoCanalNoCarrossel('instagram', '1:1')).toBe('No carrossel, todas em 1:1, quadradas, como a primeira.');
    expect(dicaDoCanalNoCarrossel('instagram', null)).toBe('No carrossel, todas na proporção da primeira foto.');
    expect(dicaDoCanalNoCarrossel('facebook', '4:5')).toBe('No carrossel, as fotos vão inteiras, num post só.');
    expect(notaDoInstagram('4:5', 3, true)).toBe('No Instagram, as 3 fotos saem em 4:5, em pé, como a primeira: cada uma no recorte escolhido. Na Página, as fotos vão inteiras.');
    expect(fatoDoCarrossel(3, '4:5', ['instagram', 'facebook'])).toBe('3 fotos; no Instagram, todas em 4:5, em pé, como a primeira; na Página, inteiras');
    expect(fatoDoCarrossel(2, '1:1', ['facebook'])).toBe('2 fotos; na Página, inteiras');
    expect(avisoDoNovo(carrossel(), ['instagram', 'facebook'], SP, HOJE)).toBe('Mandado para aprovação. O carrossel sai amanhã, às 19:00, depois de aprovado.');
    expect(avisoDoNovo({ publish_at: carrossel().publish_at }, ['instagram'], SP, HOJE)).toBe('Mandado para aprovação. O post sai amanhã, às 19:00, depois de aprovado.');
    expect(dicaDoTexto('facebook', { ok: true, reason: null }, false, true)).toBe('O texto que sai na Página, com as fotos. O link do post entra no fim, com o código só deste post.');
  });
});

describe('o carrossel na tela (PC7, parte 2): o novo post', () => {
  const desenhar = (escolhidas: FotoEscolhida[], o: { comInstagram?: boolean; erros?: Record<string, string>; fotos?: BrandPhoto[] | null; erro?: string } = {}) =>
    renderToStaticMarkup(
      createElement(CampoDoCarrossel, {
        ids: 'n',
        fotos: o.fotos === undefined ? FOTOS : o.fotos,
        escolhidas,
        aoMudar: () => undefined,
        comInstagram: o.comInstagram ?? true,
        comPagina: true,
        erro: o.erro,
        errosDasFotos: o.erros ?? {},
        enviando: false,
        podeVerFotos: true,
        primeiro: createRef<HTMLButtonElement>(),
      }),
    );

  it('a grade diz o lugar de cada foto; a ordem tem a régua só na que não cabe, com o rótulo ligado', () => {
    // A quadrada primeiro (1:1): a em pé sobra em cima e embaixo; a deitada, dos lados.
    const html = desenhar([
      { id: QUADRADA.id, recorte: 50 },
      { id: EM_PE.id, recorte: 20 },
      { id: DEITADA.id, recorte: 70 },
    ]);
    expect(html).toContain('aria-label="Produto 2, foto 1 do carrossel"');
    expect(html).toContain('aria-label="Produto 4"');
    expect(html).toMatch(/aria-pressed="true" aria-label="Produto 1, foto 2 do carrossel"/);
    const texto = semMarcas(html);
    expect(texto).toContain('A ordem · 3 fotos');
    expect(texto).toContain('Foto 1 · a capa Produto 2');
    expect(texto).toContain('Já está em 1:1: sai inteira no Instagram.');
    expect(texto).toContain('Mais para cima ou para baixo');
    expect(texto).toContain('Mais para a esquerda ou para a direita');
    // Duas réguas, cada uma com o rótulo ligado ao campo (V101), e o quadro na posição escolhida.
    const reguas = [...html.matchAll(/<input type="range" id="([^"]+)"/g)].map((m) => m[1]);
    expect(reguas).toEqual([`n-car-${EM_PE.id}-recorte`, `n-car-${DEITADA.id}-recorte`]);
    for (const r of reguas) expect(html).toContain(`for="${r}"`);
    expect(html).toContain('class="po-quadro" style="top:');
    // Subir desligado na primeira; descer, na última.
    expect(html).toMatch(new RegExp(`data-car-subir="${QUADRADA.id}" aria-label="Subir a foto 1" disabled=""`));
    expect(html).toMatch(new RegExp(`data-car-descer="${DEITADA.id}" aria-label="Descer a foto 3" disabled=""`));
    expect(html).not.toMatch(new RegExp(`data-car-descer="${QUADRADA.id}"[^>]*disabled`));
  });

  it('sem o Instagram, nada se recorta; a recusa de uma foto aparece nela; 10 fotos travam a grade; sem as Fotos, o porquê', () => {
    const sem = desenhar([{ id: QUADRADA.id, recorte: 50 }, { id: ALTA.id, recorte: 50 }], { comInstagram: false });
    expect(sem).not.toContain('type="range"');
    expect(semMarcas(sem)).toContain('Sai inteira.');
    expect(semMarcas(sem)).toContain('Na Página, as fotos vão inteiras, nesta ordem.');
    const comErro = desenhar([{ id: QUADRADA.id, recorte: 50 }, { id: ALTA.id, recorte: 50 }], { erros: { [ALTA.id]: 'A foto 2 já está no carrossel.' } });
    expect(comErro).toContain('po-ordem-item po-ordem-item--erro');
    expect(comErro).toContain(`aria-describedby="n-car-${ALTA.id}-erro"`);
    expect(semMarcas(comErro)).toContain('A foto 2 já está no carrossel.');
    // Uma foto só: a ordem aparece e pede mais uma.
    expect(semMarcas(desenhar([{ id: QUADRADA.id, recorte: 50 }]))).toContain('A ordem · 1 foto');
    // Dez escolhidas: a que não entrou fica desligada, com o porquê.
    const muitas = Array.from({ length: 11 }, (_, i) => foto(20 + i, 1080, 1080));
    const dez = renderToStaticMarkup(
      createElement(CampoDoCarrossel, {
        ids: 'n',
        fotos: muitas,
        escolhidas: muitas.slice(0, 10).map((f) => ({ id: f.id, recorte: 50 })),
        aoMudar: () => undefined,
        comInstagram: true,
        comPagina: false,
        errosDasFotos: {},
        enviando: false,
        podeVerFotos: true,
        primeiro: createRef<HTMLButtonElement>(),
      }),
    );
    expect(dez).toMatch(new RegExp(`data-car-op="${muitas[10]!.id}" aria-pressed="false" aria-label="Produto 30" disabled=""`));
    expect(semMarcas(dez)).toContain('O carrossel leva até 10 fotos: tire uma para pôr outra.');
    expect(semMarcas(desenhar([], { fotos: null }))).toContain('As Fotos não estão ligadas para esta empresa');
    expect(semMarcas(desenhar([], { erro: 'Escolha de 2 a 10 fotos para o carrossel.' }))).toContain('Escolha de 2 a 10 fotos para o carrossel.');
  });

  it('a gaveta: "Carrossel" em "O post leva" só com a função ligada; com ela e sem vídeos, Foto e Carrossel', () => {
    const novo = (o: { carrosselLigado?: boolean; videosLigados?: boolean; storiesLigados?: boolean }) =>
      semMarcas(
        renderToStaticMarkup(
          createElement(GavetaNovoPost, {
            marca: MARCA,
            fotos: FOTOS,
            ...o,
            canais: contas,
            fuso: SP,
            hoje: HOJE,
            podeVerContas: true,
            podeVerFotos: true,
            reserva: { current: null },
            aoMandar: () => undefined,
            aoFechar: () => undefined,
          }),
        ),
      );
    const ligado = novo({ carrosselLigado: true });
    expect(ligado).toContain('O post leva');
    expect(ligado).toContain('FotoCarrossel');
    expect(ligado).not.toContain('Vídeo');
    expect(novo({ carrosselLigado: true, videosLigados: true })).toContain('FotoVídeoCarrossel');
    expect(novo({ carrosselLigado: false })).not.toContain('Carrossel');
    expect(novo({ carrosselLigado: false })).not.toContain('O post leva');
  });
});

describe('o carrossel na tela (PC7, parte 2): a Agenda e Aprovações', () => {
  it('o cartão: o rótulo diz carrossel e quantas fotos; a etiqueta leva a contagem; a capa é a primeira', () => {
    const dados: PostListResponse = { enabled: true, timezone: SP, channels: contas, items: [carrossel()], post_link: { ok: true, reason: null }, pauta: [], dates: [] };
    const tela = telaDaAgenda(dados, '2026-11-23', HOJE, MAPA, new Date(sp(HOJE, '10:00')));
    const item = tela.tipo === 'semana' ? tela.dias.flatMap((d) => d.posts)[0]! : null;
    expect(item).toMatchObject({ carrossel: 3, story: false, dia: '2026-11-27', hora: '19:00' });
    expect(item!.rotulo).toBe('Carrossel de 3 fotos de amanhã, às 19:00, Instagram e Página do Facebook: espera aprovação');
    expect(item!.post.photo_id).toBe(EM_PE.id);
    // O post de foto segue sem a contagem.
    const deFoto = telaDaAgenda({ ...dados, items: [carrossel({ media: undefined, items: undefined, carousel_aspect: undefined })] }, '2026-11-23', HOJE, MAPA);
    expect(deFoto.tipo === 'semana' ? deFoto.dias.flatMap((d) => d.posts)[0]!.carrossel : 'x').toBeNull();
  });

  it('a prévia: no Instagram, a proporção, a contagem "1/3", os pontos e o passar; na Página, as fotos inteiras', () => {
    const ig = renderToStaticMarkup(createElement(PreviasDoPost, { post: carrossel(), foto: EM_PE, fotos: MAPA }));
    expect(ig).toContain('aria-label="Como sai: Instagram, carrossel de 3 fotos"');
    expect(ig).toContain('aspect-ratio:4 / 5');
    expect(semMarcas(ig)).toContain('1/3');
    expect(ig.match(/class="po-car-ponto( po-car-ponto--atual)?"/g)).toHaveLength(3);
    expect(ig).toMatch(/aria-label="Foto anterior do carrossel" disabled=""/);
    expect(ig).toContain('aria-label="Próxima foto do carrossel"');
    expect(semMarcas(ig)).toContain('No Instagram, as 3 fotos saem em 4:5, em pé, como a primeira: cada uma no recorte escolhido. Na Página, as fotos vão inteiras.');
    // A Página: as três fotos inteiras, na ordem, sem recorte.
    const pg = renderToStaticMarkup(createElement(PreviasDoPost, { post: carrossel({}, [canal('facebook')]), foto: EM_PE, fotos: MAPA }));
    expect(pg).toContain('aria-label="As 3 fotos, inteiras, na ordem"');
    const imgs = [...pg.matchAll(/<img src="([^"]+)"[^>]*>/g)];
    expect(imgs.map((m) => m[1])).toEqual([EM_PE.url, DEITADA.url, ALTA.url]);
    expect(imgs.some((m) => m[0].includes('object-position'))).toBe(false);
    expect(semMarcas(pg)).toContain('Na Página, as fotos vão inteiras, num post só, na ordem do carrossel.');
    // A foto apagada nas Fotos depois do pedido: o lugar dela diz que o carrossel não sai.
    const apagada = carrossel({ items: [{ position: 1, photo_id: EM_PE.id, crop_pos: null }, { position: 2, photo_id: null, crop_pos: null }] }, [canal('facebook')]);
    expect(semMarcas(renderToStaticMarkup(createElement(PreviasDoPost, { post: apagada, foto: EM_PE, fotos: MAPA })))).toContain('A foto 2 foi apagada nas Fotos: o carrossel não sai.');
    expect(fotosDoCarrossel(apagada, undefined).map((f) => [f.posicao, f.apagada])).toEqual([
      [1, false],
      [2, true],
    ]);
  });

  it('a gaveta do post: o título, a contagem, as fotos na ordem (a capa primeiro, no recorte) e o fato', () => {
    const html = renderToStaticMarkup(
      createElement(GavetaPost, {
        post: carrossel(),
        fuso: SP,
        hoje: HOJE,
        foto: EM_PE,
        fotos: MAPA,
        podeOperar: true,
        podeAprovar: true,
        podeVerContas: true,
        reserva: { current: null },
        aoMudar: () => undefined,
        aoFalharImagem: () => undefined,
        aoFechar: () => undefined,
      }),
    );
    const texto = semMarcas(html);
    expect(texto).toContain('Carrossel de amanhã, às 19:00');
    expect(texto).toContain('Carrossel · 3 fotos');
    expect(texto).toContain('As fotos, na ordem');
    expect(html).toContain('aria-label="As 3 fotos do carrossel, na ordem"');
    expect(texto).toContain('Foto 1 · a capaProduto 1');
    expect(texto).toContain('Foto 3Produto 4');
    // A deitada no recorte 30 (dos lados) e a alta no 80 (em cima e embaixo), como vão ao Instagram.
    expect(html).toContain('object-position:30% 50%');
    expect(html).toContain('object-position:50% 80%');
    expect(texto).toContain('Carrossel3 fotos; no Instagram, todas em 4:5, em pé, como a primeira; na Página, inteiras');
  });

  it('Aprovações: o título, a frase, a contagem, as fotos na ordem e o que a aprovação cobre', () => {
    const agora = new Date(sp(HOJE, '10:00'));
    const acao = {
      id: id(500),
      tool: 'post_publicar',
      action: 'post.publicar',
      brand_id: MARCA,
      provider: 'instagram',
      account_id: id(61),
      resource_id: `post:${id(1)}`,
      params: {},
      risk_level: 'R2',
      budget_impact: 'none',
      value_micros: null,
      current_value_micros: null,
      reserved_micros: 0,
      plan_hash: `a1b2${'0'.repeat(56)}c3d4`,
      mode: 'APPROVAL',
      status: 'aguardando_aprovacao',
      status_reason: null,
      blocked_reason: null,
      attempts: 0,
      next_attempt_at: null,
      undoes: null,
      undone_by: null,
      policy: { allowed: true, mode: 'APPROVAL', violations: [], versions: ['plataforma@10'] },
      approvals: [],
      workflow: null,
      expires_at: sp('2026-11-28', '09:00'),
      created_at: sp(HOJE, '09:00'),
      updated_at: sp(HOJE, '09:00'),
      requested_by: { id: id(2), name: 'Rodrigo' },
      account_name: '@misterburgers',
      campaign: null,
      recommendation: null,
      agent_key: null,
      target: null,
      from: null,
      to: null,
      execution: null,
      message: null,
      review: null,
      post: { ...carrossel(), timezone: SP },
    } as unknown as ActionResponse as AcaoDePost;
    const p = postApresentado(acao, agora);
    expect(p.titulo).toBe('Carrossel de amanhã, às 19:00');
    expect(p.resumo).toBe(
      'Você vai publicar um carrossel de 3 fotos no Instagram e na Página do Facebook, amanhã, às 19:00. Ele é público e sai em nome da empresa. Se você aprovar, o Liame publica na hora marcada, com as fotos nesta ordem.',
    );
    expect(resultadoDoPost({ ...acao, post: { ...acao.post, status: 'publicado' } }, agora).texto).toBe('Saiu exatamente o texto e as fotos aprovados, na ordem. Veja abaixo em cada canal.');
    expect(resultadoDoPost({ ...acao, post: { ...acao.post, status: 'publicando' } }, agora).texto).toBe('O Liame manda as fotos e o texto para cada canal, uma vez só em cada um.');
    const desenho = (fotos: Map<string, BrandPhoto>) =>
      renderToStaticMarkup(
        createElement(DetalhePost, {
          acao,
          grupo: grupoDe(acao, agora),
          agora,
          pro: false,
          podeDecidir: true,
          podeOperar: true,
          podeVerContas: true,
          temApp: true,
          foto: EM_PE,
          fotos,
          titulo: createRef<HTMLHeadingElement>(),
          campoCodigo: createRef<HTMLInputElement>(),
          aoVoltar: () => {},
          aoAprovar: async () => ({ ok: true }) as const,
          aoRecusar: async () => ({ ok: true }) as const,
          aoCancelar: async () => ({ ok: true }) as const,
          aoTentarDeNovo: async () => ({ ok: true }) as const,
          aoMudarAHora: async () => ({ ok: true }) as const,
          aoApagar: async () => ({ ok: true }) as const,
          aoFalharImagem: () => {},
        }),
      );
    const html = desenho(MAPA);
    const texto = semMarcas(html);
    expect(texto).toContain('Carrossel · 3 fotos');
    expect(texto).toContain('As fotos, na ordem');
    expect(texto).toContain('mudar o texto, as fotos, a ordem, o recorte ou os canais é outro pedido');
    expect(texto).toContain('As fotos são das Fotos da marca, como elas são: sem edição e sem imagem feita por IA.');
    expect(texto).toContain('No Instagram, as 3 fotos saem em 4:5, em pé, como a primeira, cada uma no recorte que você vê. Na Página, as fotos vão inteiras, num post só.');
    expect(html).toContain('aria-label="Como sai: Instagram, carrossel de 3 fotos"');
    // A foto editada pelo DMS Graph aparece no que foi conferido, com o lugar dela.
    const editada = { ...DEITADA, edited: { from_id: id(990), at: sp(HOJE, '08:00'), by: 'Rodrigo', prompt: null, options: { light: true, background: false, framing: 'original' } } } as unknown as BrandPhoto;
    const comEditada = semMarcas(desenho(new Map([...MAPA, [DEITADA.id, editada]])));
    expect(comEditada).toContain('Foto 2: Foto editada com IA por Rodrigo');
    expect(comEditada).toContain('O carrossel sai marcado como IA no Instagram (a marca vale para o post inteiro).');
    // PC15, parte 1: o servidor diz a mídia de IA do post (`ai_media`), e o pedido mostra o selo e a frase antes de aprovar;
    // sem ela, nada de IA aparece.
    expect(html).not.toContain('data-ia-selo');
    expect(html).not.toContain('Marcado como IA no Instagram');
    const comIa = renderToStaticMarkup(
      createElement(DetalhePost, {
        acao: { ...acao, post: { ...acao.post, ai_media: 'ajustada' } } as AcaoDePost,
        grupo: grupoDe(acao, agora),
        agora,
        pro: false,
        podeDecidir: true,
        podeOperar: true,
        podeVerContas: true,
        temApp: true,
        foto: EM_PE,
        fotos: MAPA,
        titulo: createRef<HTMLHeadingElement>(),
        campoCodigo: createRef<HTMLInputElement>(),
        aoVoltar: () => {},
        aoAprovar: async () => ({ ok: true }) as const,
        aoRecusar: async () => ({ ok: true }) as const,
        aoCancelar: async () => ({ ok: true }) as const,
        aoTentarDeNovo: async () => ({ ok: true }) as const,
        aoMudarAHora: async () => ({ ok: true }) as const,
        aoApagar: async () => ({ ok: true }) as const,
        aoFalharImagem: () => {},
      }),
    );
    expect(comIa).toContain('data-ia-selo="ajustada"');
    expect(semMarcas(comIa)).toContain('Ajustado com IA');
    expect(semMarcas(comIa)).toContain('Marcado como IA no Instagram. O post sai com a marca de IA da Meta, que no carrossel vale para o post inteiro.');
    expect(semMarcas(comIa)).toContain('Na Página do Facebook, o Liame não manda a marca: lá, quem marca é a detecção da Meta.');
  });
});
