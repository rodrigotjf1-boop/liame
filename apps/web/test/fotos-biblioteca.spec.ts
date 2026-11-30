import type { BrandPhoto, BrandPhotoQuality, BrandPhotoUsage } from '@liame/contracts';
import { createElement, createRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BibliotecaDaFoto } from '@/components/fotos/biblioteca-da-foto';
import {
  CONFERINDO_A_FOTO,
  contagensDaBiblioteca,
  daBiblioteca,
  diasAte,
  linhaDoUso,
  mostraPequena,
  nomeDaFoto,
  ondeSaiu,
  rotuloDaBiblioteca,
  selosDaFoto,
  SUBTITULO_DO_ENVIO,
  textoDaLuz,
  textoDaNitidez,
  textoDoAviso,
  textoDoDescanso,
  textoDoEnvioAnalisado,
  textoDoTamanho,
  textoDoVeredito,
} from '@/components/fotos/biblioteca-textos';
import { CartaoFoto } from '@/components/fotos/cartao-foto';
import { FilaDoEnvio, type ItemDoEnvio } from '@/components/fotos/fila-do-envio';
import { seloPeloVeredito } from '@/components/plano-conteudo/resultado-textos';

// A biblioteca de Fotos por código na tela (PC3, parte 1; mockups/prototipo-raio-x-biblioteca.html, P48, estados `fotos`,
// `fotos-avisos`, `fotos-envio` e `fotos-gaveta`; D-PC-36 e D-PC-37): o que `GET /v1/brand-photos` manda em `quality` e
// `usage` vira o filtro, os selos e a linha do uso no cartão, o aviso do envio e a gaveta (os avisos com "Ver a outra",
// "Não é igual" e "A foto está boa" para quem muda Fotos; a qualidade; onde saiu com o selo da medida do plano; "foi bem /
// foi mal"; o descanso dos 21 dias). O servidor decide; a tela escreve.

const uuid = (n: number) => `a0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const AGORA = new Date(2026, 10, 30, 15, 0);
const HOJE = '2026-11-30';
const local = (m: number, d: number, h: number, min = 0) => new Date(2026, m, d, h, min).toISOString();

const QUALIDADE: BrandPhotoQuality = { status: 'pronta', light_mean: 54.2, light_high: 82.4, sharpness: 0.81, warnings: [], marked_ok: null, similar: [], analyzed_at: local(10, 29, 10) };
const USO: BrandPhotoUsage = { items: [], total: 0, verdict: null, rests_until: null, rests_because_of: null };

function foto(over: Partial<BrandPhoto> = {}, q: Partial<BrandPhotoQuality> = {}, u: Partial<BrandPhotoUsage> = {}): BrandPhoto {
  return {
    id: uuid(1),
    brand_id: uuid(9),
    product: 'Batata com cheddar e bacon (G)',
    description: 'Batata de cima',
    width: 1600,
    height: 1600,
    bytes: 412_000,
    orientation: 'quadrada',
    narrow_for_instagram: false,
    instagram_crop: 'nenhum',
    uploaded_at: local(10, 18, 14, 52),
    uploaded_by: { id: uuid(7), name: 'Rodrigo' },
    url: 'https://imagens.exemplo/foto.jpg?assinado',
    thumbnail_url: 'https://imagens.exemplo/foto-mini.jpg?assinado',
    urls_expire_at: new Date(AGORA.getTime() + 300_000).toISOString(),
    kind: 'foto_produto',
    quality: { ...QUALIDADE, ...q },
    usage: { ...USO, ...u },
    ...over,
  };
}

const POST_DO_PLANO = { kind: 'post', channels: ['instagram'], status: 'saiu', at: local(10, 26, 19, 40), result: 'acima', result_reason: null, post_id: uuid(30), montage_id: null };
const CARROSSEL = { kind: 'carrossel', channels: ['facebook', 'instagram'], status: 'saiu', at: local(10, 6, 16, 35), result: null, result_reason: null, post_id: uuid(31), montage_id: null };
const STORY_AGENDADO = { kind: 'story', channels: ['instagram'], status: 'agendado', at: local(11, 3, 19, 10), result: null, result_reason: null, post_id: uuid(32), montage_id: null };

describe('A biblioteca de Fotos: o filtro e o cartão (P48, estados 15 e 19)', () => {
  const boa = foto({ id: uuid(1) });
  const escura = foto({ id: uuid(2) }, { warnings: ['escura'], light_high: 31 });
  const quase = foto({ id: uuid(3) }, { warnings: ['quase_igual'], similar: [{ id: uuid(4), phash_distance: 2 }] });
  const descansa = foto({ id: uuid(5) }, {}, { total: 1, items: [POST_DO_PLANO], rests_until: '2026-12-17', verdict: 'bem' });
  const voltou = foto({ id: uuid(6) }, {}, { total: 1, items: [CARROSSEL], rests_until: null });
  const todas = [boa, escura, quase, descansa, voltou];

  it('o filtro: "Com aviso" só a qualidade, "Quase iguais" e "Descansando" pelo dia de hoje; as contagens', () => {
    expect(daBiblioteca(todas, 'todas', HOJE)).toHaveLength(5);
    expect(daBiblioteca(todas, 'aviso', HOJE).map((f) => f.id)).toEqual([uuid(2)]);
    expect(daBiblioteca(todas, 'quase', HOJE).map((f) => f.id)).toEqual([uuid(3)]);
    expect(daBiblioteca(todas, 'descansando', HOJE).map((f) => f.id)).toEqual([uuid(5)]);
    // No dia em que ela volta, já não descansa.
    expect(daBiblioteca(todas, 'descansando', '2026-12-17')).toEqual([]);
    expect(contagensDaBiblioteca(todas, HOJE)).toEqual({ todas: 5, aviso: 1, quase: 1, descansando: 1 });
    // A foto marcada "está boa" não tem aviso.
    expect(daBiblioteca([foto({}, { warnings: [], marked_ok: { at: local(10, 29, 9), by: 'Ana' } })], 'aviso', HOJE)).toEqual([]);
  });

  it('os selos e a linha do uso, como no P48', () => {
    expect(selosDaFoto(escura).map((s) => s.texto)).toEqual(['Escura']);
    expect(selosDaFoto(quase).map((s) => s.texto)).toEqual(['Quase igual a outra']);
    expect(selosDaFoto(descansa).map((s) => s.texto)).toEqual(['Foi bem']);
    expect(selosDaFoto(foto({}, {}, { verdict: 'mal' })).map((s) => [s.tipo, s.texto])).toEqual([['info', 'Foi mal']]);
    expect(linhaDoUso(boa, HOJE, AGORA)).toBe('Nunca usada');
    expect(linhaDoUso(descansa, HOJE, AGORA)).toBe('Usada 1× · a última em 26/11 · volta em 17/12');
    expect(linhaDoUso(voltou, HOJE, AGORA)).toBe('Usada 1× · a última em 06/11');
    expect(linhaDoUso(foto({}, {}, { rests_until: '2026-12-10', rests_because_of: uuid(8) }), HOJE, AGORA)).toBe('Nunca usada · descansa com a quase igual até 10/12');
    expect(linhaDoUso(foto({}, {}, { total: 2, items: [STORY_AGENDADO, CARROSSEL], rests_until: '2026-12-24' }), HOJE, AGORA)).toBe('Usada 2× · agendada para 03/12, 19:10 · volta em 24/12');
  });

  it('o cartão: os selos, a linha do uso e o nome para o leitor de tela; sem a função, nada novo', () => {
    const html = renderToStaticMarkup(createElement(CartaoFoto, { foto: foto({}, { warnings: ['escura', 'quase_igual'] }, { total: 1, items: [POST_DO_PLANO], verdict: 'bem', rests_until: '2026-12-17' }), agora: AGORA, aberta: false, aoAbrir: () => undefined, aoFalhar: () => undefined, hoje: HOJE }));
    expect(html).toContain('Foi bem');
    expect(html).toContain('Quase igual a outra');
    expect(html).toContain('Escura');
    expect(html).toContain('Usada 1× · a última em 26/11 · volta em 17/12');
    expect(html).toContain('aria-label="Foto: Batata com cheddar e bacon (G), quadrada, enviada em 18/11, foi bem, quase igual a outra, escura, usada 1× · a última em 26/11 · volta em 17/12"');
    const semFuncao = renderToStaticMarkup(createElement(CartaoFoto, { foto: foto({ quality: undefined, usage: undefined }), agora: AGORA, aberta: false, aoAbrir: () => undefined, aoFalhar: () => undefined }));
    expect(semFuncao).not.toContain('Nunca usada');
    expect(semFuncao).not.toContain('ft-st--aviso');
  });

  it('a pequena: o aviso do servidor vale; marcada "está boa", sai do cartão e do nome', () => {
    const pequena = foto({ narrow_for_instagram: true, width: 900, height: 900 }, { warnings: ['pequena'] });
    const marcada = foto({ narrow_for_instagram: true, width: 900, height: 900 }, { warnings: [], marked_ok: { at: local(10, 29, 9), by: 'Ana' } });
    expect(mostraPequena(pequena)).toBe(true);
    expect(mostraPequena(marcada)).toBe(false);
    expect(mostraPequena(foto({ narrow_for_instagram: true, quality: undefined }))).toBe(true);
    const html = renderToStaticMarkup(createElement(CartaoFoto, { foto: marcada, agora: AGORA, aberta: false, aoAbrir: () => undefined, aoFalhar: () => undefined, hoje: HOJE }));
    expect(html).not.toContain('pequena para o Instagram');
    expect(rotuloDaBiblioteca(marcada, HOJE, AGORA)).toBe(', nunca usada');
  });
});

describe('A biblioteca de Fotos: o aviso ao enviar (P48, estado 23)', () => {
  const nomes = new Map([[uuid(4), 'Batata de perto']]);
  const nomeDa = (id: string) => nomes.get(id) ?? 'outra foto de Fotos';

  it('o texto depois da análise: os avisos em palavras, a outra foto pelo nome; conferindo, nada', () => {
    expect(textoDoEnvioAnalisado(foto({}, { status: 'analisando' }), nomeDa)).toBeNull();
    expect(textoDoEnvioAnalisado(foto(), nomeDa)).toEqual({ fase: 'ok', texto: 'Entrou. A luz e a nitidez estão boas.' });
    expect(textoDoEnvioAnalisado(foto({}, { warnings: ['escura'] }), nomeDa)).toEqual({ fase: 'aviso', texto: 'Entrou, mas está escura.' });
    expect(textoDoEnvioAnalisado(foto({}, { warnings: ['tremida', 'quase_igual'], similar: [{ id: uuid(4), phash_distance: 2 }] }), nomeDa)).toEqual({
      fase: 'aviso',
      texto: 'Entrou, mas está tremida e é quase igual a "Batata de perto" (as duas descansam juntas).',
    });
    expect(textoDoEnvioAnalisado(foto({}, { warnings: ['escura', 'tremida', 'pequena'] }), nomeDa)!.texto).toBe(
      'Entrou, mas está escura, está tremida e tem menos de 1.080 px de largura (no Instagram, pode sair sem nitidez).',
    );
    expect(textoDoEnvioAnalisado(foto({}, { status: 'falhou' }), nomeDa)).toEqual({ fase: 'ok', texto: 'Entrou. Não deu para conferir a luz e a nitidez desta foto.' });
    expect(nomeDaFoto(undefined)).toBe('outra foto de Fotos');
    expect(nomeDaFoto(foto({ description: '' }))).toBe('Batata com cheddar e bacon (G)');
  });

  it('a lista do envio: a foto que entrou e está sendo conferida, e a linha do que é conferido', () => {
    const itens: ItemDoEnvio[] = [
      { id: 'e1', nome: 'batata-cheddar-mesa.jpg', fase: 'ok', pct: 100, previa: null, fotoId: uuid(1), conferindo: true },
      { id: 'e2', nome: 'trio-16-de-lado.jpg', fase: 'aviso', pct: 100, previa: null, texto: 'Entrou, mas está escura.' },
      { id: 'e3', nome: 'chapa-4k.jpg', fase: 'recusada', pct: 0, previa: null, recusa: 'tamanho' },
    ];
    const html = renderToStaticMarkup(createElement(FilaDoEnvio, { itens, tituloRef: createRef<HTMLHeadingElement>(), aoTentarDeNovo: () => undefined, aoFechar: () => undefined, subtitulo: SUBTITULO_DO_ENVIO }));
    expect(html).toContain(CONFERINDO_A_FOTO);
    expect(html).toContain('Entrou, mas está escura.');
    expect(html).toContain('Não entrou: passa de 10 MB.');
    expect(html).toContain(SUBTITULO_DO_ENVIO);
  });
});

describe('A biblioteca de Fotos: a gaveta da foto (P48, estado 20)', () => {
  const nomeDa = (id: string) => (id === uuid(4) ? 'Batata de perto' : 'outra foto de Fotos');
  const gaveta = (parte: 'avisos' | 'uso', f: BrandPhoto, podeCorrigir = true) =>
    renderToStaticMarkup(
      createElement(BibliotecaDaFoto, {
        parte,
        foto: f,
        hoje: HOJE,
        agora: AGORA,
        focoDepois: createRef<HTMLElement>(),
        nomeDa,
        podeCorrigir,
        ocupada: false,
        aoVerOutra: () => undefined,
        aoCorrigido: () => undefined,
        aoMudarLa: () => undefined,
      }),
    );

  it('os avisos: a quase igual com "Ver a outra" e "Não é igual"; a escura com "A foto está boa"; quem só vê, sem as correções', () => {
    const f = foto({}, { warnings: ['escura', 'quase_igual'], light_high: 31, similar: [{ id: uuid(4), phash_distance: 2 }] }, { rests_until: '2026-12-17', rests_because_of: uuid(4) });
    const html = gaveta('avisos', f);
    expect(html).toContain('Quase igual a &quot;Batata de perto&quot;');
    expect(html).toContain('As duas descansam juntas pela regra dos 21 dias.');
    expect(html).toContain('Ver a outra');
    expect(html).toContain('Não é igual');
    expect(html).toContain('A foto está escura');
    expect(html).toContain('A parte mais clara dela chega a 31,0 de 100, e o mínimo é 40.');
    expect(html).toContain('A foto está boa');
    const soVe = gaveta('avisos', f, false);
    expect(soVe).toContain('Ver a outra');
    expect(soVe).not.toContain('Não é igual');
    expect(soVe).not.toContain('A foto está boa');
    // Sem aviso nem nada a dizer, a parte não aparece.
    expect(gaveta('avisos', foto())).toBe('');
    // A marcada "está boa" diz quem marcou.
    expect(gaveta('avisos', foto({}, { marked_ok: { at: local(10, 29, 9), by: 'Ana' } }))).toContain('Marcada como boa por Ana');
    expect(gaveta('avisos', foto({}, { status: 'analisando', light_mean: null, light_high: null, sharpness: null }))).toContain('Conferindo a luz, a nitidez e se há uma quase igual.');
  });

  it('a qualidade e o uso: onde saiu com o selo da medida, o agendado, sem medida sem número, "foi bem" e o descanso', () => {
    const f = foto({}, {}, { total: 3, items: [STORY_AGENDADO, POST_DO_PLANO, CARROSSEL], verdict: 'bem', rests_until: '2026-12-24' });
    const html = gaveta('uso', f);
    expect(html).toContain('Luz');
    expect(html).toContain('Boa');
    expect(html).toContain('1.600 × 1.600 px · mais que os 1.080 px de largura do Instagram');
    expect(html).toContain('Story no Instagram');
    expect(html).toContain('Agendado para 03/12, 19:10');
    expect(html).toContain('Post no Instagram');
    expect(html).toContain('Acima da conta');
    expect(html).toContain('Carrossel na Página e no Instagram');
    expect(html).toContain('Só os posts do plano de conteúdo são medidos: os outros ficam sem número.');
    expect(html).toContain('Foi bem: a última vez que saiu num post do plano de conteúdo, ficou acima da conta.');
    expect(html).toContain('Descansa até 24/12 (faltam 24 dias): 21 dias depois do último uso. O plano de conteúdo não usa antes. Como foi bem, ela pode voltar a um post depois.');
    expect(gaveta('uso', foto())).toContain('Nunca usada em post nem em Story.');
    expect(gaveta('uso', foto({}, {}, { total: 14, items: [POST_DO_PLANO] }))).toContain('E mais 13 vezes, mais antigas.');
  });

  it('os textos: a luz e a nitidez no Lite e no Pro, o vídeo, o tamanho, os avisos, onde saiu, o descanso e o veredito', () => {
    expect(textoDaLuz(foto(), false)).toBe('Boa');
    expect(textoDaLuz(foto(), true)).toBe('Boa · média 54,2 de 100; a parte mais clara, 82,4 (o mínimo é 40)');
    expect(textoDaLuz(foto({}, { light_high: 31, light_mean: 12, warnings: ['escura'] }), false)).toBe('Escura');
    expect(textoDaNitidez(foto(), true)).toBe('Boa · 0,81 (o mínimo é 0,55)');
    expect(textoDaNitidez(foto({}, { sharpness: 0.32, warnings: ['tremida'] }), false)).toBe('Tremida');
    expect(textoDaNitidez(foto({}, { sharpness: null }), false)).toBe('Sem bordas para medir');
    expect(textoDaNitidez(foto({ kind: 'video' }), false)).toContain('Não é medida no vídeo');
    expect(textoDoTamanho(foto({ width: 900, height: 1125, narrow_for_instagram: true }))).toBe('900 × 1.125 px · menos que os 1.080 px de largura do Instagram');
    expect(textoDoAviso('tremida', foto()).titulo).toBe('A foto está tremida');
    expect(textoDoAviso('pequena', foto()).texto).toBe('Tem menos de 1.080 px de largura: no Instagram, pode sair sem nitidez.');
    expect(ondeSaiu({ kind: 'video_montado', channels: [] })).toBe('Num vídeo montado pelo Liame');
    expect(ondeSaiu({ kind: 'reels', channels: ['instagram'] })).toBe('Reels no Instagram');
    expect(textoDoDescanso(foto({}, {}, { rests_until: '2026-12-01', rests_because_of: uuid(4) }), HOJE, nomeDa)).toBe(
      'Descansa até 01/12 (falta 1 dia): 21 dias depois do último uso da quase igual "Batata de perto". O plano de conteúdo não usa antes. Depois, ela pode voltar a um post.',
    );
    expect(textoDoDescanso(foto({}, {}, { rests_until: HOJE }), HOJE, nomeDa)).toBeNull();
    expect(textoDoVeredito('mal')).toBe('Foi mal: a última vez que saiu num post do plano de conteúdo, ficou abaixo da conta.');
    expect(textoDoVeredito(null)).toBeNull();
    expect(seloPeloVeredito('sem_numero', 'poucas_pessoas')).toMatchObject({ rotulo: 'Sem número', motivo: 'Poucas pessoas viram o post, e a Meta não mostra os números nesse caso.' });
    expect(seloPeloVeredito('esperando', null)).toMatchObject({ rotulo: 'Medindo', motivo: null });
  });

  it('os dias até voltar, em qualquer dia da semana e na virada do mês e do ano', () => {
    for (let d = 0; d < 7; d++) {
      const dia = new Date(Date.UTC(2026, 10, 23 + d, 12)).toISOString().slice(0, 10);
      const volta = new Date(Date.UTC(2026, 10, 23 + d + 21, 12)).toISOString().slice(0, 10);
      expect(diasAte(dia, volta), dia).toBe(21);
    }
    expect(diasAte('2026-11-30', '2026-12-01')).toBe(1);
    expect(diasAte('2026-12-31', '2027-01-21')).toBe(21);
    expect(diasAte('2028-02-28', '2028-03-01')).toBe(2);
  });
});
