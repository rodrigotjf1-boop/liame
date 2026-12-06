import { describe, expect, it } from 'vitest';
import type { PublicacaoDoRaioX } from '../src/conteudo/raio-x.js';
import { daParaTrazer, itensDoPost, motivoDoVideo, type PostParaTrazer, resultadoDaOrigem, situacaoParaTrazer } from '../src/fotos/trazer-do-instagram.js';

// Trazer do Instagram para Fotos (plano de conteúdo, PC3, parte 3; D-PC-38; P48, estado `fotos-instagram`), as contas
// puras: os itens do post na resposta da Meta (a referência do objeto de mídia e da aresta `children`, lidas em
// 30/11/2026), a situação de cada post na aba (a mesma régua da tela e das duas rotas) e o resultado do post de origem,
// o primeiro uso da foto trazida (a conta da medida do plano, D-PC-27).

const ID = '17900000000000001';
const url = (id: string) => `https://scontent.cdninstagram.com/v/${id}.jpg?oe=teste`;

describe('os itens do post na resposta da Meta', () => {
  it('a foto é um item só, com o id do próprio post e o arquivo', () => {
    expect(itensDoPost({ id: ID, media_type: 'IMAGE', media_product_type: 'FEED', media_url: url(ID) }, ID)).toEqual([{ item_id: ID, position: 1, tipo: 'foto', url: url(ID), capa: null }]);
  });

  it('o vídeo (PC12, parte 1) é um item só, com o arquivo e a capa da Meta (`thumbnail_url`); sem o arquivo (o áudio protegido), o arquivo nulo', () => {
    const capa = `https://scontent.cdninstagram.com/v/${ID}-capa.jpg?oe=teste`;
    expect(itensDoPost({ id: ID, media_type: 'VIDEO', media_product_type: 'REELS', media_url: url(ID), thumbnail_url: capa }, ID)).toEqual([
      { item_id: ID, position: 1, tipo: 'video', url: url(ID), capa },
    ]);
    expect(itensDoPost({ id: ID, media_type: 'VIDEO', media_product_type: 'REELS', thumbnail_url: capa }, ID)).toEqual([{ item_id: ID, position: 1, tipo: 'video', url: null, capa }]);
    // A foto não leva capa, mesmo se a resposta trouxer o campo.
    expect(itensDoPost({ id: ID, media_type: 'IMAGE', media_url: url(ID), thumbnail_url: capa }, ID)![0]!.capa).toBeNull();
  });

  it('o carrossel entra item por item, na ordem, com o vídeo marcado e o arquivo que faltou nulo', () => {
    const r = itensDoPost(
      {
        id: ID,
        media_type: 'CAROUSEL_ALBUM',
        media_url: url(ID),
        children: { data: [{ id: '1801', media_type: 'IMAGE', media_url: url('1801') }, { id: '1802', media_type: 'VIDEO' }, { id: '1803', media_type: 'IMAGE', media_url: url('1803') }] },
      },
      ID,
    );
    expect(r).toEqual([
      { item_id: '1801', position: 1, tipo: 'foto', url: url('1801'), capa: null },
      { item_id: '1802', position: 2, tipo: 'video', url: null, capa: null },
      { item_id: '1803', position: 3, tipo: 'foto', url: url('1803'), capa: null },
    ]);
  });

  it('o item torto (sem id de algarismos, tipo que não é foto nem vídeo, repetido) fica de fora; o teto é 20', () => {
    const filhos = [
      { id: 'abc', media_type: 'IMAGE', media_url: url('abc') },
      { id: '1801', media_type: 'CAROUSEL_ALBUM' },
      { id: '1802', media_type: 'IMAGE', media_url: url('1802') },
      { id: '1802', media_type: 'IMAGE', media_url: url('1802') },
      ...Array.from({ length: 25 }, (_, i) => ({ id: `19${String(i).padStart(2, '0')}`, media_type: 'IMAGE', media_url: url(`19${i}`) })),
    ];
    const r = itensDoPost({ id: ID, media_type: 'CAROUSEL_ALBUM', children: { data: filhos } }, ID)!;
    expect(r).toHaveLength(20);
    expect(r[0]).toMatchObject({ item_id: '1802', position: 1 });
    expect(r.map((i) => i.position)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });

  it('o endereço que não é https, com usuário e senha, ou comprido demais vira nulo (o download recusa o que não é da Meta)', () => {
    for (const ruim of ['http://scontent.cdninstagram.com/v/x.jpg', 'https://a:b@scontent.cdninstagram.com/x.jpg', `https://scontent.cdninstagram.com/${'x'.repeat(2100)}`, 'não é endereço', 42]) {
      expect(itensDoPost({ id: ID, media_type: 'IMAGE', media_url: ruim }, ID)).toEqual([{ item_id: ID, position: 1, tipo: 'foto', url: null, capa: null }]);
    }
  });

  it('a resposta que não é do post pedido, sem tipo, ou o carrossel sem itens: nulo', () => {
    expect(itensDoPost({ id: '1', media_type: 'IMAGE', media_url: url('1') }, ID)).toBeNull();
    expect(itensDoPost({ id: ID }, ID)).toBeNull();
    expect(itensDoPost({ id: ID, media_type: 'CAROUSEL_ALBUM' }, ID)).toBeNull();
    expect(itensDoPost({ id: ID, media_type: 'CAROUSEL_ALBUM', children: { data: [] } }, ID)).toBeNull();
    expect(itensDoPost(null, ID)).toBeNull();
    expect(itensDoPost('texto', ID)).toBeNull();
  });
});

describe('a situação de cada post na aba', () => {
  const base: PostParaTrazer = { kind: 'foto', has_file: true, pedido: null, em_fotos: 0, ja_esta: null, do_liame: null };
  const caso = (o: Partial<PostParaTrazer>) => situacaoParaTrazer({ ...base, ...o });

  it('a foto e o carrossel sem pedido: dá para trazer', () => {
    expect(caso({})).toEqual({ situacao: 'pode', motivo: null, igualA: null });
    expect(caso({ kind: 'carrossel' })).toEqual({ situacao: 'pode', motivo: null, igualA: null });
  });

  it('o Reels e o vídeo (PC12, parte 1; D-PC-69): com o arquivo, dá para trazer; sem ele (o áudio protegido ou licenciado, o direito autoral), não dá, com o motivo', () => {
    expect(caso({ kind: 'reels' })).toEqual({ situacao: 'pode', motivo: null, igualA: null });
    expect(caso({ kind: 'video' })).toEqual({ situacao: 'pode', motivo: null, igualA: null });
    expect(caso({ kind: 'reels', has_file: false })).toEqual({ situacao: 'nao_da', motivo: 'musica', igualA: null });
    expect(caso({ kind: 'video', has_file: false })).toEqual({ situacao: 'nao_da', motivo: 'musica', igualA: null });
    expect(caso({ kind: 'story' })).toEqual({ situacao: 'nao_da', motivo: 'tipo', igualA: null });
    expect(motivoDoVideo('longo')).toBe('video_longo');
  });

  it('na fila vence tudo; o que entrou é "Em Fotos"; o mesmo arquivo e o post do Liame são "Já está em Fotos", com a foto', () => {
    expect(caso({ pedido: { status: 'na_fila', reason: null }, em_fotos: 2 }).situacao).toBe('na_fila');
    expect(caso({ pedido: { status: 'trazido', reason: null }, em_fotos: 1 })).toEqual({ situacao: 'em_fotos', motivo: null, igualA: null });
    expect(caso({ pedido: { status: 'trazido', reason: null }, ja_esta: 'f1' })).toEqual({ situacao: 'ja_esta', motivo: null, igualA: 'f1' });
    expect(caso({ do_liame: 'f2' })).toEqual({ situacao: 'ja_esta', motivo: 'publicado_pelo_liame', igualA: 'f2' });
    // O Reels que o Liame publicou com um vídeo de Fotos: já está lá (vence o "não dá").
    expect(caso({ kind: 'reels', do_liame: 'f3' }).situacao).toBe('ja_esta');
  });

  it('o pedido que não deu e o que falhou; o trazido cujas fotos foram apagadas volta a poder', () => {
    expect(caso({ pedido: { status: 'nao_da', reason: 'pequena' } })).toEqual({ situacao: 'nao_da', motivo: 'pequena', igualA: null });
    expect(caso({ pedido: { status: 'falhou', reason: 'sem_permissao' } })).toEqual({ situacao: 'nao_veio', motivo: 'sem_permissao', igualA: null });
    expect(caso({ pedido: { status: 'trazido', reason: null }, em_fotos: 0 }).situacao).toBe('pode');
  });

  it('"Trazer todos os que dá" leva o que pode e o que não veio, e nada mais', () => {
    expect(['pode', 'nao_veio', 'na_fila', 'em_fotos', 'ja_esta', 'nao_da'].filter(daParaTrazer)).toEqual(['pode', 'nao_veio']);
  });
});

describe('o resultado do post de origem (o primeiro uso)', () => {
  const agora = new Date('2026-11-30T15:00:00Z');
  const horasAntes = (h: number) => new Date(agora.getTime() - h * 3_600_000);
  const publicacao = (id: string, reach: number | null, h: number, kind: PublicacaoDoRaioX['kind'] = 'foto'): PublicacaoDoRaioX => ({
    id,
    kind,
    caption: '',
    permalink: null,
    published_at: horasAntes(h).toISOString(),
    reach,
    views: reach,
    likes: 1,
    comments: 1,
    saved: 1,
    shares: 1,
    metrics_read_at: reach === null ? null : agora.toISOString(),
  });
  const conta = Array.from({ length: 5 }, (_, i) => publicacao(`17${i}`, 1000, 200 + i * 24));
  const fuso = 'America/Sao_Paulo';

  it('antes de 72 horas: esperando, e a medida de novo às 72 horas', () => {
    const r = resultadoDaOrigem({ mediaId: ID, kind: 'foto', publicadoEm: horasAntes(30), publicacoes: [...conta, publicacao(ID, 300, 30)], fuso, agora });
    expect(r).toEqual({ result: 'esperando', reason: null, reach: null, baseline: null, proxima: new Date(horasAntes(30).getTime() + 72 * 3_600_000) });
  });

  it('com 5 dias, abaixo da conta (20% ou mais) e a medida final aos 7 dias e um', () => {
    const r = resultadoDaOrigem({ mediaId: ID, kind: 'foto', publicadoEm: horasAntes(120), publicacoes: [...conta, publicacao(ID, 300, 120)], fuso, agora });
    expect(r).toEqual({ result: 'abaixo', reason: null, reach: 300, baseline: 1000, proxima: new Date(horasAntes(120).getTime() + 192 * 3_600_000) });
  });

  it('depois de 8 dias, o resultado final: acima, na média (o próprio post fica fora da base)', () => {
    expect(resultadoDaOrigem({ mediaId: ID, kind: 'foto', publicadoEm: horasAntes(300), publicacoes: [...conta, publicacao(ID, 1300, 300)], fuso, agora })).toMatchObject({ result: 'acima', reach: 1300, baseline: 1000, proxima: null });
    expect(resultadoDaOrigem({ mediaId: ID, kind: 'foto', publicadoEm: horasAntes(300), publicacoes: [...conta, publicacao(ID, 1000, 300)], fuso, agora })).toMatchObject({ result: 'na_media', proxima: null });
  });

  it('sem 5 publicações do formato com número: o número sem a base; sem o número do post: sem número', () => {
    expect(resultadoDaOrigem({ mediaId: ID, kind: 'carrossel', publicadoEm: horasAntes(300), publicacoes: [...conta, publicacao(ID, 900, 300, 'carrossel')], fuso, agora })).toMatchObject({
      result: 'sem_media',
      reason: 'poucos_posts_no_formato',
      reach: 900,
      baseline: null,
    });
    expect(resultadoDaOrigem({ mediaId: ID, kind: 'foto', publicadoEm: horasAntes(300), publicacoes: conta, fuso, agora })).toMatchObject({ result: 'sem_numero', reason: 'sem_dados', reach: null });
    expect(resultadoDaOrigem({ mediaId: ID, kind: 'foto', publicadoEm: horasAntes(300), publicacoes: [...conta, publicacao(ID, null, 300)], fuso, agora })).toMatchObject({ result: 'sem_numero' });
  });
});
