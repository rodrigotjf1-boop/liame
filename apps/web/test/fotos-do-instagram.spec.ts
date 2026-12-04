import type { BrandPhoto, InstagramMedia } from '@liame/contracts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CartaoDoInstagram } from '@/components/fotos/aba-do-instagram';
import { ondeSaiu, textoDoVeredito, vereditoDaOrigem } from '@/components/fotos/biblioteca-textos';
import {
  acaoDoPost,
  anuncioDoPedido,
  faixaDeTrazendo,
  motivoDeNaoDar,
  motivoDeNaoVir,
  NOTA_DE_TRAZER,
  notaDasContas,
  notaDoCarrossel,
  podeTrazer,
  rotuloDeTrazerTodos,
  textoDaOrigem,
  textoDaRecusa,
  trazerLigado,
} from '@/components/fotos/trazer-textos';

// Trazer do Instagram para Fotos (plano de conteúdo, PC3, parte 3; P48, estado `fotos-instagram`, aprovado em 28/11/2026;
// D-PC-38), sem servidor: a ação de cada post pela situação que o servidor decide (o botão só para quem pode; "Trazendo…",
// "Em Fotos", "Já está em Fotos" com a foto igual, "Não dá para trazer" com o motivo e o pedido que não veio), o carrossel
// "de N itens (entram um por um)", o botão do alto, a faixa da fila, a nota das contas, o anúncio, a recusa que atualiza a
// lista e a origem da foto trazida na gaveta de Fotos. As horas saem do relógio local (V113).

const local = (mes: number, d: number, h = 19, m = 40) => new Date(2026, mes - 1, d, h, m).toISOString();
const AGORA = new Date(2026, 10, 30, 12, 0);
const semMarcas = (html: string) => html.replace(/<[^>]+>/g, '').replaceAll('&quot;', '"');

const bring = (o: Partial<NonNullable<InstagramMedia['bring']>> = {}): NonNullable<InstagramMedia['bring']> => ({
  status: 'pode',
  reason: null,
  items: null,
  in_photos: 0,
  same_as: null,
  ...o,
});
const pub = (o: Partial<InstagramMedia> = {}): InstagramMedia => ({
  id: '17900000000000001',
  kind: 'foto',
  caption: 'É cheddar derretendo, bacon crocante e batata…',
  permalink: 'https://www.instagram.com/p/abc123/',
  thumbnail_url: 'https://scontent.cdninstagram.com/v/foto.jpg?oe=1',
  has_file: true,
  published_at: local(11, 26),
  metrics: { views: 900, reach: 372, likes: 40, comments: 3, saved: 5, shares: 2 },
  metrics_read_at: local(11, 29, 6),
  bring: bring(),
  ...o,
});

describe('trazer do Instagram para Fotos: a ação de cada post', () => {
  it('a função e quem pode: os botões só para quem envia', () => {
    expect(trazerLigado({ bring: undefined })).toBe(false);
    expect(trazerLigado({ bring: { enabled: true, can_bring: false, available: 3, in_queue: 0, already: 0, not_possible: 0 } })).toBe(true);
    expect(podeTrazer({ bring: { enabled: true, can_bring: false, available: 3, in_queue: 0, already: 0, not_possible: 0 } })).toBe(false);
    expect(podeTrazer({ bring: { enabled: true, can_bring: true, available: 3, in_queue: 0, already: 0, not_possible: 0 } })).toBe(true);
    expect(podeTrazer({ bring: { enabled: false, can_bring: true, available: 0, in_queue: 0, already: 0, not_possible: 0 } })).toBe(false);
  });

  it('o que dá: "Trazer para Fotos" para quem pode; quem só vê não vê nada; sem a função, nada', () => {
    expect(acaoDoPost(pub(), true)).toEqual({ tipo: 'botao', rotulo: 'Trazer para Fotos', nota: null });
    expect(acaoDoPost(pub(), false)).toBeNull();
    expect(acaoDoPost(pub({ bring: null }), true)).toBeNull();
  });

  it('o carrossel: "de N itens (entram um por um)" depois de lido; antes, sem o número', () => {
    expect(notaDoCarrossel(pub({ kind: 'carrossel' }))).toBe('Carrossel (os itens entram um por um)');
    expect(notaDoCarrossel(pub({ kind: 'carrossel', bring: bring({ items: 4 }) }))).toBe('Carrossel de 4 itens (entram um por um)');
    expect(notaDoCarrossel(pub())).toBeNull();
    expect(acaoDoPost(pub({ kind: 'carrossel', bring: bring({ items: 4 }) }), true)).toMatchObject({ rotulo: 'Trazer para Fotos', nota: 'Carrossel de 4 itens (entram um por um)' });
  });

  it('os selos: trazendo, em Fotos (o carrossel com quantos entraram), já está (com a foto igual ou a do Liame), não dá (com o motivo)', () => {
    expect(acaoDoPost(pub({ bring: bring({ status: 'na_fila' }) }), true)).toEqual({ tipo: 'selo', rotulo: 'Trazendo…', tom: 'info', nota: null });
    expect(acaoDoPost(pub({ bring: bring({ status: 'em_fotos', items: 1, in_photos: 1 }) }), false)).toEqual({ tipo: 'selo', rotulo: 'Em Fotos', tom: 'concluido', nota: null });
    expect(acaoDoPost(pub({ kind: 'carrossel', bring: bring({ status: 'em_fotos', items: 4, in_photos: 3 }) }), true)).toMatchObject({ nota: '3 de 4 itens em Fotos' });
    const igual = { id: '0190a000-0000-7000-8000-000000000001', product: 'Trio 08', description: '' };
    expect(acaoDoPost(pub({ bring: bring({ status: 'ja_esta', same_as: igual }) }), true)).toEqual({ tipo: 'selo', rotulo: 'Já está em Fotos', tom: 'concluido', nota: 'igual à "Trio 08"' });
    expect(acaoDoPost(pub({ bring: bring({ status: 'ja_esta', reason: 'publicado_pelo_liame', same_as: { ...igual, description: 'Smash de lado' } }) }), true)).toMatchObject({
      nota: 'o Liame publicou com "Smash de lado"',
    });
    expect(acaoDoPost(pub({ kind: 'reels', has_file: false, bring: bring({ status: 'nao_da', reason: 'musica' }) }), true)).toEqual({
      tipo: 'selo',
      rotulo: 'Não dá para trazer',
      tom: 'espera',
      nota: 'a Meta não entrega o vídeo com música licenciada',
    });
  });

  it('o pedido que não veio: "Trazer de novo" com o motivo para quem pode; o selo para quem só vê', () => {
    expect(acaoDoPost(pub({ bring: bring({ status: 'nao_veio', reason: 'sem_permissao' }) }), true)).toEqual({
      tipo: 'botao',
      rotulo: 'Trazer de novo',
      nota: 'Não veio: a autorização da Meta não deixou ler o post.',
    });
    expect(acaoDoPost(pub({ bring: bring({ status: 'nao_veio', reason: 'nao_achou' }) }), false)).toEqual({ tipo: 'selo', rotulo: 'Não veio', tom: 'perigo', nota: 'O post não está mais no Instagram.' });
  });

  it('os motivos em palavras, com o de sempre para o código que a tela não conhece', () => {
    expect(['video', 'pequena', 'grande', 'grande_demais', 'nao_abre', 'sem_arquivo', 'outro'].map(motivoDeNaoDar)).toEqual([
      'o vídeo ficou de fora quando só as fotos vinham para Fotos',
      'a foto tem menos de 600 px no lado menor',
      'a foto passa de 10.000 px no lado maior',
      'o arquivo passa de 10 MB',
      'o arquivo não abre como foto',
      'a Meta não entregou o arquivo',
      'nenhum item deste post dá para trazer',
    ]);
    // PC12, parte 1: o vídeo trazido que a conferência de Fotos recusa vem com o prefixo `video_` (nunca o texto da foto).
    expect(['video_longo', 'video_curto', 'video_grande', 'video_codec', 'video_resolucao', 'video_nao_abre', 'video_fora_da_meta', 'video_outro'].map(motivoDeNaoDar)).toEqual([
      'o vídeo passa de 90 segundos',
      'o vídeo tem menos de 3 segundos',
      'o vídeo passa de 300 MB',
      'o vídeo não está em H.264 ou HEVC, com o som em AAC',
      'o vídeo passa de 4K',
      'o arquivo não abre como vídeo',
      'a Meta não entregou o arquivo',
      'o vídeo não passou na conferência de Fotos',
    ]);
    expect(['sem_conta', 'sem_marca', 'nao_respondeu', 'nao_deu'].map(motivoDeNaoVir)).toEqual([
      'a conta do Instagram foi desligada',
      'a marca foi arquivada',
      'a Meta não respondeu a tempo',
      'não deu certo do lado do Liame',
    ]);
  });
});

describe('trazer do Instagram para Fotos: o alto da aba', () => {
  const contas = { enabled: true, can_bring: true, available: 0, in_queue: 43, already: 4, not_possible: 3 };

  it('o botão e a nota do P48', () => {
    expect(rotuloDeTrazerTodos(43)).toBe('Trazer todos os que dá (43)');
    expect(rotuloDeTrazerTodos(1200)).toBe('Trazer todos os que dá (1.200)');
    expect(NOTA_DE_TRAZER).toBe('Traga para Fotos o que quiser usar de novo: entra com a origem marcada e o resultado daquele post como o primeiro uso.');
  });

  it('a faixa da fila: "Trazendo 43 posts para Fotos", com o que já estava e o que não dá; depois do prazo, continua sozinha', () => {
    expect(faixaDeTrazendo(contas)).toEqual({
      titulo: 'Trazendo 43 posts para Fotos',
      texto: 'Em segundo plano: cada um entra com a origem e o resultado do post. 4 já estavam em Fotos e 3 não dá. Pode sair desta tela: eles chegam sozinhos.',
    });
    expect(faixaDeTrazendo({ ...contas, in_queue: 1, already: 1, not_possible: 0 }, true)).toEqual({
      titulo: 'Trazendo 1 post para Fotos',
      texto: 'Em segundo plano: cada um entra com a origem e o resultado do post. 1 já estava em Fotos. Continua sozinho: volte daqui a pouco para ver.',
    });
    expect(faixaDeTrazendo({ ...contas, in_queue: 0 })).toBeNull();
  });

  it('a nota das contas: os Reels com música, os vídeos que ainda não vêm e os posts que já estão em Fotos', () => {
    const itens = [
      pub({ kind: 'reels', has_file: false, bring: bring({ status: 'nao_da', reason: 'musica' }) }),
      pub({ kind: 'reels', has_file: false, bring: bring({ status: 'nao_da', reason: 'musica' }) }),
      pub({ kind: 'reels', has_file: false, bring: bring({ status: 'nao_da', reason: 'musica' }) }),
      pub({ kind: 'reels', bring: bring({ status: 'nao_da', reason: 'video' }) }),
      pub({ bring: bring({ status: 'em_fotos', items: 1, in_photos: 1 }) }),
      pub({ bring: bring({ status: 'ja_esta' }) }),
      pub(),
    ];
    expect(notaDasContas(itens)).toEqual([
      { destaque: '3 dos 4 Reels não dá para trazer:', texto: 'a Meta não entrega o arquivo do vídeo com música licenciada.' },
      { destaque: '1 vídeo ficou de fora:', texto: 'foram pedidos quando só as fotos vinham para Fotos. Envie o vídeo original em "Enviados por vocês".' },
      { destaque: '2 posts já estão em Fotos', texto: '(trazidos antes, ou o mesmo arquivo), e não entram de novo.' },
    ]);
    expect(notaDasContas([itens[0]!])[0]!.destaque).toBe('O Reels não dá para trazer:');
    expect(notaDasContas([pub()])).toEqual([]);
  });

  it('o anúncio depois de pedir e a recusa que atualiza a lista (V59)', () => {
    expect(anuncioDoPedido(false, 1)).toBe('Na fila para Fotos: entra em alguns segundos, com a origem e o resultado do post.');
    expect(anuncioDoPedido(true, 43)).toBe('43 posts na fila para Fotos. Cada um entra com a origem e o resultado do post.');
    expect(anuncioDoPedido(true, 0)).toBe('Nenhum post novo para trazer.');
    expect(textoDaRecusa('ja-em-fotos', 'Este post já está em Fotos e não entra de novo.')).toEqual({ texto: 'Este post já está em Fotos e não entra de novo. A lista foi atualizada.', reler: true });
    expect(textoDaRecusa('funcao-desligada', 'Desligada.')).toMatchObject({ reler: true });
    expect(textoDaRecusa(undefined, 'Não deu para falar com o Liame.')).toEqual({ texto: 'Não deu para falar com o Liame.', reler: false });
  });
});

describe('trazer do Instagram para Fotos: o cartão desenhado', () => {
  const cartao = (p: InstagramMedia, pode: boolean, fazendo = false) =>
    renderToStaticMarkup(
      createElement(CartaoDoInstagram, {
        p,
        posicao: 1,
        agora: AGORA,
        aberta: false,
        aoAbrir: () => undefined,
        trazer: { acao: acaoDoPost(p, pode), fazendo, travado: fazendo, aoTrazer: () => undefined },
      }),
    );

  it('o botão fora do cartão (um botão não fica dentro do outro), com o nome do post para o leitor de tela', () => {
    const html = cartao(pub(), true);
    expect(html).toContain('class="ig-item"');
    expect(html).toContain('data-ig-trazer-um="17900000000000001"');
    expect(html).toContain('aria-label="Trazer para Fotos: Post de 26/11"');
    expect(html.indexOf('data-ig-trazer-um')).toBeGreaterThan(html.indexOf('</button>'));
    expect(cartao(pub(), true, true)).toContain('Pedindo…');
  });

  it('quem só vê: sem o botão; os selos com a nota', () => {
    expect(cartao(pub(), false)).not.toContain('data-ig-trazer');
    const ja = cartao(pub({ bring: bring({ status: 'ja_esta', same_as: { id: '0190a000-0000-7000-8000-000000000001', product: null, description: 'Arte da promoção' } }) }), false);
    expect(semMarcas(ja)).toContain('Já está em Fotos');
    expect(semMarcas(ja)).toContain('igual à "Arte da promoção"');
    expect(ja).not.toContain('data-ig-trazer-um');
  });

  it('sem a função: o cartão como antes', () => {
    const html = renderToStaticMarkup(createElement(CartaoDoInstagram, { p: pub({ bring: null }), posicao: 1, agora: AGORA, aberta: false, aoAbrir: () => undefined }));
    expect(html).not.toContain('ig-item');
    expect(html).not.toContain('ig-trazer');
  });
});

describe('a foto trazida na gaveta de Fotos', () => {
  const origem = (o: Partial<NonNullable<BrandPhoto['origin']>> = {}): Pick<BrandPhoto, 'origin'> => ({
    origin: { source: 'instagram', media_id: '17900000000000001', kind: 'foto', permalink: 'https://www.instagram.com/p/abc123/', published_at: local(11, 26), position: 1, items: 1, ...o },
  });

  it('a origem: o post e a data; no carrossel, a posição dela; a enviada, nada', () => {
    expect(textoDaOrigem(origem(), AGORA)).toBe('Do Instagram: post de 26/11, 19:40');
    expect(textoDaOrigem(origem({ kind: 'carrossel', position: 2, items: 4 }), AGORA)).toBe('Do Instagram: carrossel de 26/11, 19:40, 2º de 4 itens');
    expect(textoDaOrigem({ origin: null }, AGORA)).toBeNull();
    expect(textoDaOrigem({}, AGORA)).toBeNull();
  });

  it('o primeiro uso na lista de usos: o post de onde ela veio', () => {
    expect(ondeSaiu({ kind: 'origem_post', channels: ['instagram'] })).toBe('Post no Instagram, de onde ela veio');
    expect(ondeSaiu({ kind: 'origem_carrossel', channels: ['instagram'] })).toBe('Carrossel no Instagram, de onde ela veio');
  });

  it('"foi mal" pelo post de origem diz que foi no post do Instagram de onde ela veio; pelo post do plano, como antes', () => {
    const uso = (kind: string, result: string | null, dias: number) => ({ kind, channels: ['instagram'], status: 'saiu', at: local(11, dias), result, result_reason: null, post_id: null, montage_id: null });
    const usage = (items: ReturnType<typeof uso>[]) => ({ usage: { items, total: items.length, verdict: 'mal', rests_until: null, rests_because_of: null } });
    expect(vereditoDaOrigem(usage([uso('origem_post', 'abaixo', 25)]))).toBe(true);
    expect(vereditoDaOrigem(usage([uso('post', 'esperando', 29), uso('origem_carrossel', 'abaixo', 25)]))).toBe(true);
    expect(vereditoDaOrigem(usage([uso('post', 'abaixo', 29), uso('origem_post', 'acima', 25)]))).toBe(false);
    expect(vereditoDaOrigem({ usage: null })).toBe(false);
    expect(textoDoVeredito('mal', true)).toBe('Foi mal: a última vez que saiu no post do Instagram de onde ela veio, ficou abaixo da conta.');
    expect(textoDoVeredito('bem', false)).toBe('Foi bem: a última vez que saiu num post do plano de conteúdo, ficou acima da conta.');
  });
});
