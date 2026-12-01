import type { BrandPhoto, BrandVideoSegment, BrandVideoSegmentsResponse } from '@liame/contracts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { VistaDosTrechos } from '@/components/fotos/trechos-do-video';
import {
  intervaloDoTrecho,
  NOTA_DOS_TRECHOS,
  notasDosTrechos,
  numerosDoTrecho,
  seloDoMovimento,
  situacaoDosTrechos,
  somDoTrecho,
} from '@/components/fotos/trechos-textos';

// Os trechos do vídeo na gaveta de Fotos (plano de conteúdo, PC3, parte 4; P48, estado `fotos-video`, aprovado em
// 28/11/2026), sem servidor: o tempo de cada trecho, o som, o selo "Mais movimento" (a partir de 70) ou "Calmo", os números
// do Pro, as situações (lendo, falhou com cada motivo, o erro da rota com "Tentar de novo", desligada) e as notas (uma cena
// só, sem troca de cena, sem som), a linha do tempo proporcional e "Montar um vídeo com este" só para quem pode.

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const semMarcas = (html: string) => html.replace(/<[^>]+>/g, ' ').replaceAll('&quot;', '"').replace(/\s+/g, ' ');

const VIDEO: BrandPhoto = {
  id: uuid(1),
  brand_id: uuid(9),
  product: null,
  description: 'A chapa no sábado à noite',
  width: 1080,
  height: 1920,
  bytes: 18_000_000,
  orientation: 'vertical',
  narrow_for_instagram: false,
  instagram_crop: 'nenhum',
  uploaded_at: '2026-11-28T22:10:00.000Z',
  uploaded_by: { id: uuid(7), name: 'Rodrigo' },
  url: 'https://imagens.exemplo/video.mp4?assinado',
  thumbnail_url: 'https://imagens.exemplo/video-mini.jpg?assinado',
  urls_expire_at: '2026-11-30T12:05:00.000Z',
  kind: 'video',
  video: { width: 1080, height: 1920, duration_ms: 10_000, media_type: 'video/mp4', has_audio: true, has_cover: true },
};

const trecho = (o: Partial<BrandVideoSegment>): BrandVideoSegment => ({
  position: 1,
  start_ms: 0,
  end_ms: 2400,
  starts_by: 'inicio',
  cut_score: null,
  sound: 'forte',
  loudness_db: -8.4,
  motion: 70,
  thumbnail_url: 'https://imagens.exemplo/video-trecho-1.jpg?assinado',
  ...o,
});
// Os trechos do P48 (o v01, 10 s).
const P48: BrandVideoSegment[] = [
  trecho({}),
  trecho({ position: 2, start_ms: 2400, end_ms: 5100, starts_by: 'cena', cut_score: 31.5, sound: 'forte', loudness_db: -12.1, motion: 85, thumbnail_url: 'https://imagens.exemplo/t2.jpg' }),
  trecho({ position: 3, start_ms: 5100, end_ms: 7800, starts_by: 'cena', cut_score: 22, sound: 'baixo', loudness_db: -47.3, motion: 40, thumbnail_url: null }),
  trecho({ position: 4, start_ms: 7800, end_ms: 10_000, starts_by: 'tamanho', cut_score: 6.2, sound: 'medio', loudness_db: -30, motion: 55, thumbnail_url: 'https://imagens.exemplo/t4.jpg' }),
];
const pronto = (o: Partial<BrandVideoSegmentsResponse> = {}): BrandVideoSegmentsResponse => ({
  photo_id: VIDEO.id,
  status: 'pronto',
  reason: null,
  has_audio: true,
  scene_cuts: 2,
  analyzed_at: '2026-11-30T11:58:00.000Z',
  took_ms: 9_800,
  urls_expire_at: '2026-11-30T12:05:00.000Z',
  items: P48,
  ...o,
});
const desenhar = (r: BrandVideoSegmentsResponse | null, o: { pro?: boolean; montar?: boolean; erro?: string | null } = {}) =>
  renderToStaticMarkup(
    createElement(VistaDosTrechos, {
      foto: VIDEO,
      r,
      erro: o.erro ?? null,
      lendo: false,
      mostraPro: o.pro ?? false,
      aoMontar: o.montar === false ? null : () => undefined,
      aoTentar: () => undefined,
      aoMiniaturaFalhar: () => undefined,
    }),
  );

describe('os textos dos trechos', () => {
  it('o tempo: em segundos com uma casa até 1 minuto; em minutos no vídeo maior', () => {
    expect(intervaloDoTrecho({ start_ms: 0, end_ms: 2400 }, 10_000)).toBe('0,0–2,4 s');
    expect(intervaloDoTrecho({ start_ms: 7_850, end_ms: 10_000 }, 10_000)).toBe('7,9–10,0 s');
    expect(intervaloDoTrecho({ start_ms: 62_400, end_ms: 70_000 }, 900_000)).toBe('1:02,4–1:10,0');
  });

  it('o som e o selo do movimento (a régua do contrato: 70)', () => {
    expect(['forte', 'medio', 'baixo', 'sem_som', 'outro'].map(somDoTrecho)).toEqual(['som forte', 'som médio', 'som baixo', 'sem som', 'sem som']);
    expect(seloDoMovimento(70)).toEqual({ texto: 'Mais movimento', forte: true });
    expect(seloDoMovimento(69)).toEqual({ texto: 'Calmo', forte: false });
  });

  it('os números do Pro: o movimento, a força e a troca (ou a divisão do trecho longo)', () => {
    expect(numerosDoTrecho(P48[1]!)).toBe('movimento 85 de 100 · força -12,1 dB · troca de cena 31,5 de 100');
    expect(numerosDoTrecho(P48[3]!)).toBe('movimento 55 de 100 · força -30,0 dB · começa onde o trecho longo foi dividido');
    expect(numerosDoTrecho(trecho({ loudness_db: null }))).toBe('movimento 70 de 100');
  });

  it('as situações: lendo; falhou com cada motivo; pronto e desligada sem frase', () => {
    expect(situacaoDosTrechos({ status: 'lendo', reason: null })?.tipo).toBe('lendo');
    expect(situacaoDosTrechos({ status: 'falhou', reason: 'nao_abre' })?.texto).toContain('não conseguiu abrir este vídeo');
    expect(situacaoDosTrechos({ status: 'falhou', reason: 'sem_arquivo' })?.texto).toContain('não está mais no armazenamento');
    expect(situacaoDosTrechos({ status: 'falhou', reason: 'nao_leu' })?.texto).toContain('falhou mais de uma vez');
    expect(situacaoDosTrechos({ status: 'falhou', reason: 'nao_deu' })?.texto).toContain('falhou mais de uma vez');
    expect(situacaoDosTrechos({ status: 'pronto', reason: null })).toBeNull();
    expect(situacaoDosTrechos({ status: 'desligada', reason: null })).toBeNull();
  });

  it('as notas: uma cena só, sem troca de cena (o longo dividido) e sem som', () => {
    expect(notasDosTrechos(pronto({ items: [P48[0]!], scene_cuts: 0 })).umaCena).toContain('uma cena só');
    expect(notasDosTrechos(pronto({ scene_cuts: 0 })).umaCena).toContain('pedaços de até 12 s');
    expect(notasDosTrechos(pronto()).umaCena).toBeNull();
    expect(notasDosTrechos(pronto({ has_audio: false })).semSom).toContain('não tem som');
    expect(notasDosTrechos(pronto()).semSom).toBeNull();
  });
});

describe('a vista dos trechos na gaveta do vídeo (P48, estado `fotos-video`)', () => {
  it('pronto, no Lite: a linha do tempo, os trechos com a miniatura, o tempo, o som e o selo, a nota e "Montar um vídeo com este"', () => {
    const html = desenhar(pronto());
    const texto = semMarcas(html);
    expect(texto).toContain('Os trechos (pela troca de cena)');
    for (const n of [1, 2, 3, 4]) expect(texto).toContain(`Trecho ${n}`);
    expect(texto).toContain('0,0–2,4 s · som forte');
    expect(texto).toContain('5,1–7,8 s · som baixo');
    expect(texto).toContain('7,8–10,0 s · som médio');
    expect(html.match(/st--concluido">Mais movimento/g)).toHaveLength(2);
    expect(html.match(/st--espera">Calmo/g)).toHaveLength(2);
    // A miniatura de cada trecho (a que não saiu fica no lugar, sem imagem), decorativa.
    expect(html.match(/<img /g)).toHaveLength(3);
    expect(html).toContain('class="ft-trecho-sem"');
    expect(html).toContain('alt=""');
    // A linha do tempo: cada trecho com a largura da duração; decorativa.
    expect(html).toContain('grid-template-columns:2400fr 2700fr 2700fr 2200fr');
    expect(html).toMatch(/class="ft-linha-tempo"[^>]*aria-hidden="true"/);
    expect(texto).toContain(NOTA_DOS_TRECHOS);
    expect(texto).toContain('Montar um vídeo com este');
    // Sem os números do Pro.
    expect(texto).not.toContain('de 100');
    expect(texto).not.toContain('trocas de cena');
    expect(html).not.toContain('aria-busy');
  });

  it('no Pro: os números por trás de cada trecho e da leitura', () => {
    const texto = semMarcas(desenhar(pronto(), { pro: true }));
    expect(texto).toContain('movimento 85 de 100 · força -12,1 dB · troca de cena 31,5 de 100');
    expect(texto).toContain('2 trocas de cena; lido em 9,8 s pelo serviço de vídeo do Liame.');
  });

  it('quem não monta (ou sem a função dos Melhores momentos): sem o botão', () => {
    expect(semMarcas(desenhar(pronto(), { montar: false }))).not.toContain('Montar um vídeo com este');
  });

  it('o vídeo de uma cena só: a nota, sem a lista; o vídeo sem som: a nota e "sem som" em cada trecho', () => {
    const uma = semMarcas(desenhar(pronto({ items: [trecho({ end_ms: 8000 })], scene_cuts: 0 })));
    expect(uma).toContain('O vídeo é uma cena só');
    expect(uma).not.toContain('Trecho 1');
    const mudo = desenhar(pronto({ has_audio: false, items: P48.map((t) => ({ ...t, sound: 'sem_som', loudness_db: null })) }));
    expect(semMarcas(mudo)).toContain('Este vídeo não tem som');
    expect(mudo.match(/· sem som/g)).toHaveLength(4);
  });

  it('lendo: a frase e a parte ocupada; a primeira leitura ainda sem resposta também', () => {
    const lendo = desenhar({ ...pronto(), status: 'lendo', items: [], scene_cuts: null, took_ms: null, analyzed_at: null, urls_expire_at: null });
    expect(semMarcas(lendo)).toContain('Lendo os trechos deste vídeo (a troca de cena e o som)');
    expect(lendo).toContain('aria-busy="true"');
    expect(semMarcas(lendo)).not.toContain('Trecho');
    expect(desenhar(null)).toContain('aria-busy="true"');
  });

  it('lendo há mais de 3 minutos: a frase da fila, sem a parte ocupada, e "Ler de novo"', () => {
    const r = { ...pronto(), status: 'lendo', items: [], scene_cuts: null, took_ms: null, analyzed_at: null, urls_expire_at: null };
    expect(situacaoDosTrechos(r, true)?.texto).toContain('ainda estão na fila do serviço de vídeo do Liame');
    const html = renderToStaticMarkup(
      createElement(VistaDosTrechos, {
        foto: VIDEO,
        r,
        erro: null,
        lendo: false,
        mostraPro: false,
        aoMontar: null,
        aoTentar: () => undefined,
        aoMiniaturaFalhar: () => undefined,
        parouDeOlhar: true,
        aoOlharDeNovo: () => undefined,
      }),
    );
    expect(semMarcas(html)).toContain('ainda estão na fila do serviço de vídeo do Liame');
    expect(semMarcas(html)).toContain('Ler de novo');
    expect(html).not.toContain('aria-busy="true"');
    // Antes do prazo, sem o botão: a parte olha sozinha.
    expect(semMarcas(desenhar(r))).not.toContain('Ler de novo');
  });

  it('falhou: o motivo, sem "Tentar de novo" (tentar de novo não adianta); o erro da rota: a mensagem e "Tentar de novo"', () => {
    const falhou = semMarcas(desenhar({ ...pronto(), status: 'falhou', reason: 'nao_abre', items: [] }));
    expect(falhou).toContain('não conseguiu abrir este vídeo');
    expect(falhou).not.toContain('Tentar de novo');
    const erro = desenhar(null, { erro: 'O servidor não respondeu. Código de rastreio: abc123.' });
    expect(semMarcas(erro)).toContain('Não deu para mostrar os trechos agora.');
    expect(semMarcas(erro)).toContain('Tentar de novo');
    expect(erro).toContain('role="alert"');
  });

  it('desligada: a parte não aparece', () => {
    expect(desenhar({ ...pronto(), status: 'desligada', items: [] })).toBe('');
  });
});
