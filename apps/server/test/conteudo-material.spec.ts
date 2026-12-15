import { describe, expect, it } from 'vitest';
import {
  conferirMaterial,
  contarDoInstagram,
  type EntradaDoMaterial,
  type FuncoesDoMaterial,
  type LinhaDaMidia,
  type MidiaDoMaterial,
  midiaDoMaterial,
  mixComOQueTem,
  totalDoMix,
} from '../src/conteudo/material.js';
import type { PostParaTrazer } from '../src/fotos/trazer-do-instagram.js';

// A conferência do material antes do calendário (PC12, parte 2; `plano-conteudo.md` §18.3): contas puras. A semana de
// 07/12/2026 (segunda) a 13/12/2026 (domingo): cada mídia livre dá um uso (a R4 só a solta de novo 21 dias depois).

const DE = '2026-12-07';
const ATE = '2026-12-13';
const TUDO: FuncoesDoMaterial = { videos: true, stories: true, montagem: true, momentos: true };
const NADA = { reels: 0, carrossel: 0, foto: 0, story: 0 };

let n = 0;
const foto = (o: Partial<MidiaDoMaterial> = {}): MidiaDoMaterial => ({
  id: `f${++n}`,
  tipo: 'foto',
  produto: null,
  grupo: null,
  ultimoUso: null,
  editada: false,
  inteiro: false,
  trechos: false,
  ...o,
});
const video = (o: Partial<MidiaDoMaterial> = {}): MidiaDoMaterial => foto({ tipo: 'video', inteiro: true, ...o });

const entrada = (mix: Partial<typeof NADA>, midias: MidiaDoMaterial[], funcoes: Partial<FuncoesDoMaterial> = {}, periodo = { de: DE, ate: ATE }): EntradaDoMaterial => ({
  ...periodo,
  mix: { ...NADA, ...mix },
  funcoes: { ...TUDO, ...funcoes },
  midias,
});

const doFormato = (c: ReturnType<typeof conferirMaterial>, f: string) => c.formatos.find((x) => x.formato === f)!;

describe('conferirMaterial: o que sai com o material da marca, o que o Liame monta e o que falta (PC12, parte 2)', () => {
  it('a marca sem nada: tudo falta, com o motivo, e as ajustadas com IA em zero', () => {
    const c = conferirMaterial(entrada({ reels: 2, carrossel: 1, foto: 3, story: 4 }, []));
    expect(c.formatos.map((f) => [f.formato, f.pedido, f.daMarca, f.montadas, f.comIa, f.faltam, f.motivo])).toEqual([
      ['reels', 2, 0, 0, 0, 2, 'sem_material'],
      ['carrossel', 1, 0, 0, 0, 1, 'sem_material'],
      ['foto', 3, 0, 0, 0, 3, 'sem_material'],
      ['story', 4, 0, 0, 0, 4, 'sem_material'],
    ]);
    expect(c.totais).toEqual({ pedido: 10, comMaterial: 0, daMarca: 0, montadas: 0, comIa: 0, faltam: 10 });
    expect(c.material).toEqual({ fotos: 0, videos: 0, videosComTrechos: 0 });
  });

  it('o Reels sai com o vídeo inteiro (da marca); o vídeo que não vai inteiro ao Instagram não conta aí', () => {
    const c = conferirMaterial(entrada({ reels: 2 }, [video(), video({ inteiro: false })], { momentos: false }));
    expect(doFormato(c, 'reels')).toMatchObject({ daMarca: 1, montadas: 0, faltam: 1, motivo: 'sem_material', fontes: [{ fonte: 'video_inteiro', pecas: 1 }] });
  });

  it('com video_momentos, o vídeo com trechos que bastam vira o Reels com os trechos (montado); sem a função, falta', () => {
    const midias = [video({ inteiro: false, trechos: true })];
    expect(doFormato(conferirMaterial(entrada({ reels: 1 }, midias)), 'reels')).toMatchObject({ daMarca: 0, montadas: 1, faltam: 0, motivo: null, fontes: [{ fonte: 'trechos_dos_videos', pecas: 1 }] });
    expect(doFormato(conferirMaterial(entrada({ reels: 1 }, midias, { momentos: false })), 'reels')).toMatchObject({ montadas: 0, faltam: 1 });
    // O vídeo sem trechos que bastem não vira o Reels com os trechos.
    expect(doFormato(conferirMaterial(entrada({ reels: 1 }, [video({ inteiro: false })])), 'reels')).toMatchObject({ montadas: 0, faltam: 1 });
  });

  it('os trechos vêm antes das fotos montadas, e o Reels com 3 fotos do mesmo produto (sem a editada) com video_montado', () => {
    const fotos = [foto({ produto: 'Smash' }), foto({ produto: 'smash ' }), foto({ produto: 'Smash' })];
    const comTrechos = video({ inteiro: false, trechos: true });
    const c = conferirMaterial(entrada({ reels: 2 }, [comTrechos, ...fotos]));
    expect(doFormato(c, 'reels').fontes).toEqual([
      { fonte: 'trechos_dos_videos', pecas: 1 },
      { fonte: 'fotos_montadas', pecas: 1 },
    ]);
    expect(doFormato(conferirMaterial(entrada({ reels: 1 }, [comTrechos, ...fotos])), 'reels').fontes).toEqual([{ fonte: 'trechos_dos_videos', pecas: 1 }]);
    // Sem video_montado, as fotos não montam; com uma das três editada, também não.
    expect(doFormato(conferirMaterial(entrada({ reels: 1 }, fotos, { montagem: false, momentos: false })), 'reels').faltam).toBe(1);
    expect(doFormato(conferirMaterial(entrada({ reels: 1 }, [fotos[0]!, fotos[1]!, foto({ produto: 'Smash', editada: true })])), 'reels').faltam).toBe(1);
    // Duas fotos do produto não bastam (a montagem leva de 3 a 8).
    expect(doFormato(conferirMaterial(entrada({ reels: 1 }, fotos.slice(0, 2))), 'reels').faltam).toBe(1);
  });

  it('a função videos desligada: o Reels falta com videos_desligados, e o vídeo não vai ao Story', () => {
    const c = conferirMaterial(entrada({ reels: 1, story: 1 }, [video(), video({ trechos: true }), foto({ produto: 'A' }), foto({ produto: 'A' }), foto({ produto: 'A' })], { videos: false }));
    expect(doFormato(c, 'reels')).toMatchObject({ daMarca: 0, montadas: 0, faltam: 1, motivo: 'videos_desligados' });
    expect(doFormato(c, 'story').fontes).toEqual([{ fonte: 'foto_no_story', pecas: 1 }]);
  });

  it('o post de foto usa primeiro a foto sem produto e a do produto com menos fotos: as séries ficam para o carrossel', () => {
    const c = conferirMaterial(entrada({ foto: 1, carrossel: 1 }, [foto({ produto: 'Smash' }), foto({ produto: 'Smash' }), foto({ produto: null })]));
    expect(doFormato(c, 'foto')).toMatchObject({ daMarca: 1, faltam: 0 });
    expect(doFormato(c, 'carrossel')).toMatchObject({ montadas: 1, faltam: 0, fontes: [{ fonte: 'carrossel_de_fotos', pecas: 1 }] });
    const c2 = conferirMaterial(entrada({ foto: 1, carrossel: 1 }, [foto({ produto: 'Smash' }), foto({ produto: 'Smash' }), foto({ produto: 'Batata' })]));
    expect(doFormato(c2, 'carrossel').faltam).toBe(0);
  });

  it('o carrossel pede 2 fotos de grupos diferentes do mesmo produto: as quase iguais contam como uma', () => {
    const iguais = [foto({ produto: 'Smash', grupo: 'g1' }), foto({ produto: 'Smash', grupo: 'g1' })];
    expect(doFormato(conferirMaterial(entrada({ carrossel: 1 }, iguais)), 'carrossel').faltam).toBe(1);
    expect(doFormato(conferirMaterial(entrada({ carrossel: 1 }, [foto({ produto: 'Smash' }), foto({ produto: 'Batata' })])), 'carrossel').faltam).toBe(1);
    expect(doFormato(conferirMaterial(entrada({ foto: 2 }, iguais)), 'foto')).toMatchObject({ daMarca: 1, faltam: 1 });
  });

  it('o Story: o vídeo inteiro (da marca) e a foto (montada); com a função stories desligada, falta com stories_desligados', () => {
    const midias = [video(), foto()];
    expect(doFormato(conferirMaterial(entrada({ story: 3 }, midias)), 'story')).toMatchObject({
      daMarca: 1,
      montadas: 1,
      faltam: 1,
      motivo: 'sem_material',
      fontes: [
        { fonte: 'video_no_story', pecas: 1 },
        { fonte: 'foto_no_story', pecas: 1 },
      ],
    });
    expect(doFormato(conferirMaterial(entrada({ story: 2 }, midias, { stories: false })), 'story')).toMatchObject({ daMarca: 0, montadas: 0, faltam: 2, motivo: 'stories_desligados' });
  });

  it('a R4: a foto que saiu há menos de 21 dias não conta; no período de 31 dias, a livre volta depois de 21', () => {
    expect(doFormato(conferirMaterial(entrada({ foto: 1 }, [foto({ ultimoUso: '2026-11-27' })])), 'foto').faltam).toBe(1);
    expect(doFormato(conferirMaterial(entrada({ foto: 1 }, [foto({ ultimoUso: '2026-11-16' })])), 'foto').faltam).toBe(0);
    const mes = { de: '2026-12-01', ate: '2026-12-31' };
    expect(doFormato(conferirMaterial(entrada({ foto: 3 }, [foto()], {}, mes)), 'foto')).toMatchObject({ daMarca: 2, faltam: 1 });
    expect(conferirMaterial(entrada({ foto: 1 }, [foto({ ultimoUso: '2026-11-27' }), foto()])).material).toEqual({ fotos: 1, videos: 0, videosComTrechos: 0 });
  });

  it('o que a conta leu de Fotos: as livres no período, e os vídeos com trechos', () => {
    const c = conferirMaterial(entrada({ foto: 1 }, [foto(), foto({ grupo: 'g' }), foto({ grupo: 'g' }), video({ trechos: true }), video({ ultimoUso: '2026-12-01' })]));
    expect(c.material).toEqual({ fotos: 3, videos: 1, videosComTrechos: 1 });
  });
});

describe('mixComOQueTem: o mix ajustado ao material, com o "de → para" (PC12, parte 2)', () => {
  it('mantém o total: as vagas do formato sem material vão ao formato com material', () => {
    const r = mixComOQueTem(entrada({ reels: 2, foto: 1 }, [foto(), foto(), foto()]));
    expect(r.mix).toEqual({ reels: 0, carrossel: 0, foto: 3, story: 0 });
    expect(totalDoMix(r.mix)).toBe(3);
    expect(r.mudancas).toEqual([
      { formato: 'reels', de: 2, para: 0 },
      { formato: 'foto', de: 1, para: 3 },
    ]);
    expect(conferirMaterial({ ...entrada({}, [foto(), foto(), foto()]), mix: r.mix }).totais.faltam).toBe(0);
  });

  it('reduz quando não dá: o material não cobre o total', () => {
    const r = mixComOQueTem(entrada({ foto: 3, carrossel: 1 }, [foto()]));
    expect(r.mix).toEqual({ reels: 0, carrossel: 0, foto: 1, story: 0 });
    expect(r.mudancas).toEqual([
      { formato: 'carrossel', de: 1, para: 0 },
      { formato: 'foto', de: 3, para: 1 },
    ]);
  });

  it('os Stories só diminuem: a vaga que falta neles não vai ao feed', () => {
    const r = mixComOQueTem(entrada({ story: 2 }, [foto(), foto(), foto()], { stories: false }));
    expect(r.mix).toEqual(NADA);
    expect(r.mudancas).toEqual([{ formato: 'story', de: 2, para: 0 }]);
  });

  it('a vaga vai primeiro ao formato mais pedido que tem material (empate: Reels, carrossel, foto)', () => {
    // Falta 1 Reels (sem a função dos vídeos); as fotos dão para mais 1 post ou mais 1 carrossel: a foto (2 pedidos) vem antes.
    const midias = [foto({ produto: 'A' }), foto({ produto: 'A' }), foto({ produto: 'A' }), foto({ produto: 'A' }), foto(), foto(), foto()];
    expect(mixComOQueTem(entrada({ reels: 1, carrossel: 1, foto: 2 }, midias, { videos: false })).mix).toEqual({ reels: 0, carrossel: 1, foto: 3, story: 0 });
    // No empate, o carrossel vem antes da foto.
    expect(mixComOQueTem(entrada({ reels: 1, carrossel: 1, foto: 1 }, midias, { videos: false })).mix).toEqual({ reels: 0, carrossel: 2, foto: 1, story: 0 });
  });

  it('com o material que basta, nada muda', () => {
    const r = mixComOQueTem(entrada({ foto: 1, story: 1 }, [foto(), foto()]));
    expect(r.mix).toEqual({ ...NADA, foto: 1, story: 1 });
    expect(r.mudancas).toEqual([]);
  });

  it('nenhum formato passa do teto do pedido (31 no feed)', () => {
    const midias = Array.from({ length: 45 }, () => foto());
    const r = mixComOQueTem(entrada({ reels: 10, foto: 30 }, midias));
    expect(r.mix.foto).toBe(31);
    expect(r.mudancas).toEqual([
      { formato: 'reels', de: 10, para: 0 },
      { formato: 'foto', de: 30, para: 31 },
    ]);
  });

  it('nas formas que criam (PC20; `criados`), o que falta de material sai criado no formato da IA e não encolhe o mix', () => {
    // Uma foto livre; o pedido tem 2 fotos, 1 carrossel, 1 Reels e 2 Stories. A IA cria foto, Story e carrossel (sem vídeo).
    const e = entrada({ reels: 1, carrossel: 1, foto: 2, story: 2 }, [foto()]);
    const c = conferirMaterial({ ...e, criados: ['foto', 'story', 'carrossel'] });
    expect(c.formatos.map((f) => [f.formato, f.daMarca, f.comIa, f.faltam, f.motivo])).toEqual([
      ['reels', 0, 0, 1, 'sem_material'],
      ['carrossel', 0, 1, 0, null],
      ['foto', 1, 1, 0, null],
      ['story', 0, 2, 0, null],
    ]);
    expect(c.totais).toMatchObject({ pedido: 6, comMaterial: 5, comIa: 4, faltam: 1 });
    // A função desligada continua faltando: a IA não cria o Story com os Stories desligados.
    expect(doFormato(conferirMaterial({ ...entrada({ story: 2 }, [], { stories: false }), criados: ['story'] }), 'story')).toMatchObject({ comIa: 0, faltam: 2, motivo: 'stories_desligados' });
    // "Montar com o que tem": só o Reels sem material vai a um formato que a IA cria; o resto do mix fica.
    const r = mixComOQueTem({ ...e, criados: ['foto', 'story', 'carrossel'] });
    expect(totalDoMix(r.mix)).toBe(6);
    expect(r.mix.reels).toBe(0);
    expect(r.mix.story).toBe(2);
    // Sem `criados`, a conta de sempre: o que falta encolhe o mix.
    expect(totalDoMix(mixComOQueTem(e).mix)).toBeLessThan(6);
  });
});

describe('contarDoInstagram: os posts que ainda podem vir para Fotos, à parte da conta', () => {
  const post = (kind: string, o: Partial<PostParaTrazer> = {}): PostParaTrazer => ({
    kind,
    has_file: true,
    pedido: null,
    em_fotos: 0,
    ja_esta: null,
    do_liame: null,
    ...o,
  });

  it('conta só o "pode", por tipo: o que está na fila, já em Fotos, não deu ou não veio fica de fora', () => {
    expect(
      contarDoInstagram([
        post('foto'),
        post('foto'),
        post('carrossel'),
        post('reels'),
        post('video'),
        post('reels', { has_file: false }),
        post('foto', { em_fotos: 1 }),
        post('foto', { pedido: { status: 'na_fila', reason: null } }),
        post('foto', { pedido: { status: 'falhou', reason: 'x' } }),
        post('carrossel', { ja_esta: 'f1' }),
      ]),
    ).toEqual({ fotos: 2, carrosseis: 1, videos: 2 });
    expect(contarDoInstagram([])).toEqual({ fotos: 0, carrosseis: 0, videos: 0 });
  });
});

describe('midiaDoMaterial: a mídia como a conta lê', () => {
  const linha = (o: Partial<LinhaDaMidia> = {}): LinhaDaMidia => ({
    id: 'm1',
    kind: 'foto_produto',
    product: 'Smash',
    description: '',
    grupo: null,
    ultimo: null,
    editada: false,
    object_key: 'a/b.mp4',
    width: 1080,
    height: 1920,
    bytes: 5_000_000,
    duration_ms: 10_000,
    instagram_status: null,
    instagram_bytes: null,
    instagram_width: null,
    instagram_height: null,
    ...o,
  });

  it('só a foto do produto e o vídeo servem; o vídeo grande sem a cópia não vai inteiro; os trechos pela lista', () => {
    expect(midiaDoMaterial(linha({ kind: 'logo' }), new Set())).toBeNull();
    expect(midiaDoMaterial(linha(), new Set(['m1']))).toMatchObject({ tipo: 'foto', produto: 'Smash', inteiro: false, trechos: false });
    expect(midiaDoMaterial(linha({ kind: 'video' }), new Set(['m1']))).toMatchObject({ tipo: 'video', inteiro: true, trechos: true });
    const grande = linha({ kind: 'video', width: 3840, height: 2160, bytes: 80_000_000 });
    expect(midiaDoMaterial({ ...grande, instagram_status: 'nao_deu' }, new Set())).toMatchObject({ inteiro: false, trechos: false });
    expect(midiaDoMaterial({ ...grande, instagram_status: 'reduzindo' }, new Set())).toMatchObject({ inteiro: true });
  });
});
