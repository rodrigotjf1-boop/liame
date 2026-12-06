import { EditContentPlanItemRequest, RemoveContentPlanItemRequest, UndoContentPlanAcceptsRequest } from '@liame/contracts';
import { describe, expect, it } from 'vitest';
import { type BaseDoPost, conferirTextoDoPost } from '../src/ai/social/post.js';
import {
  comAsHashtags,
  fraseDoNumeroBarrado,
  hashtagsNoTexto,
  limitesDoTexto,
  numeroComoFoiEscrito,
  recusasDasRegras,
  recusasDoTexto,
  semAsHashtags,
  textoDaEdicao,
} from '../src/conteudo/edicao.js';

// PC14, parte 1, sem rede e sem banco: as contas puras da edição do item (`conteudo/edicao.ts`, `docs/plano-conteudo.md`
// §18.6) e os contratos das rotas novas (o motivo da recusa, o desfazer de vários e a edição). Na parte 2, a frase do
// número que a conferência do texto barra.

const HASH = 'a'.repeat(64);
const ID = '01a1b2c3-0000-7000-8000-000000000001';

describe('o número barrado na conferência do texto (PC14, parte 2)', () => {
  const base: BaseDoPost = {
    item: 'Ideia: o smash da semana',
    dia: 'terça-feira, 15/12/2026',
    fatos: 'MARCA: Mister Burgers\nPRODUTOS: Smash Clássico R$ 29,90\nOFERTAS EM VIGOR: Combo sexta por R$ 34,90',
    proibidas: [],
    concorrentes: [],
    canais: ['instagram', 'facebook'],
    link: false,
    fotos: [],
  };
  const NOMES = { regras_do_post: 'as regras do post', numeros: 'um número fora' };
  const recusas = (texto: string) => recusasDoTexto(texto, (['instagram', 'facebook'] as const).map((c) => conferirTextoDoPost(texto, c, base).itens), NOMES);

  it('o preço que não está no item nem em Minha marca: uma frase só, com o "R$" e de onde o preço vem', () => {
    expect(recusas('Só hoje por R$ 9,90.')).toEqual([
      {
        path: 'text',
        message:
          'O texto traz "R$ 9,90", um preço que não está no item nem em Minha marca. O preço vem do cardápio, em Minha marca (Produtos e Ofertas): escreva o valor de lá ou tire o número.',
      },
    ]);
  });

  it('o preço de Minha marca passa; o número colado em outro não engana a busca ("9,90" dentro de "19,90")', () => {
    expect(recusas('O Smash Clássico sai por R$ 29,90.')).toEqual([]);
    expect(numeroComoFoiEscrito('De 19,90 por R$ 9,90', '9,90', true)).toEqual({ escrito: 'R$ 9,90', tipo: 'preco' });
    expect(numeroComoFoiEscrito('Só 19,90 hoje', '9,90', true)).toEqual({ escrito: '9,90', tipo: 'preco' });
  });

  it('o percentual, os "reais" e o número qualquer, cada um com a sua frase', () => {
    expect(numeroComoFoiEscrito('Leve com 15% a menos', '15', true)).toEqual({ escrito: '15%', tipo: 'percentual' });
    expect(numeroComoFoiEscrito('Leve com 15 por cento a menos', '15', true)).toEqual({ escrito: '15 por cento', tipo: 'percentual' });
    expect(numeroComoFoiEscrito('Só 12 reais', '12', true)).toEqual({ escrito: '12 reais', tipo: 'preco' });
    expect(numeroComoFoiEscrito('Sai em 30 minutos', '30', false)).toEqual({ escrito: '30', tipo: 'numero' });
    expect(fraseDoNumeroBarrado('Leve com 15% a menos', '15', true)).toBe(
      'O texto traz "15%", um desconto que não está no item nem em Minha marca. O desconto vem das ofertas em vigor, em Minha marca (Ofertas): escreva o de lá ou tire o número.',
    );
    expect(recusas('Sai em 30 minutos.')).toEqual([{ path: 'text', message: 'O texto traz "30", um número que não está no item, no dia nem em Minha marca: tire o número ou escreva o que está lá.' }]);
  });

  it('as outras partes que barram seguem com o nome e o tipo; o número sai delas', () => {
    const r = recusas('Peça em www.exemplo.com.br por R$ 9,90.').map((x) => x.message);
    expect(r[0]).toBe(
      'O texto traz "R$ 9,90", um preço que não está no item nem em Minha marca. O preço vem do cardápio, em Minha marca (Produtos e Ofertas): escreva o valor de lá ou tire o número.',
    );
    expect(r).toContain('A conferência do texto barrou: as regras do post (link_escrito).');
    expect(r.join(' ')).not.toMatch(/valor_fora|numero_fora/);
    // O que só avisa (a chamada, o tamanho) não vira recusa.
    expect(recusasDoTexto('x', [[{ item: 'tamanho', situacao: 'aviso', achados: [{ tipo: 'acima_do_recomendado', trecho: '700 de 600' }] }]], NOMES)).toEqual([]);
  });

  it('a parte que barrou sem achado nenhum não some: a barreira fica, com o nome dela', () => {
    expect(recusasDoTexto('x', [[{ item: 'regras_do_post', situacao: 'barrou', achados: [] }]], NOMES)).toEqual([
      { path: 'text', message: 'A conferência do texto barrou: as regras do post.' },
    ]);
    // Barrou só pelo número: a frase do número basta, sem a linha da parte.
    const soNumero = recusasDoTexto('Por R$ 9,90.', [[{ item: 'numeros', situacao: 'barrou', achados: [{ tipo: 'valor_fora', trecho: '9,90' }] }]], NOMES);
    expect(soNumero).toHaveLength(1);
    expect(soNumero[0]?.message).toContain('"R$ 9,90"');
  });
});

describe('o texto da edição', () => {
  it('sem texto nem hashtags no pedido, a edição não mexe no texto', () => {
    expect(textoDaEdicao('Smash hoje #burger', {})).toEqual({ texto: null, erro: null });
  });

  it('o texto novo vale como a pessoa escreveu, aparado', () => {
    expect(textoDaEdicao('Antes', { text: '  Smash duplo hoje.  ' })).toEqual({ texto: 'Smash duplo hoje.', erro: null });
  });

  it('só as hashtags: as do texto de agora dão lugar às novas, no fim', () => {
    const r = textoDaEdicao('Smash duplo hoje. #burger #lanche', { hashtags: ['#smash', '#jf'] });
    expect(r).toEqual({ texto: 'Smash duplo hoje.\n\n#smash #jf', erro: null });
  });

  it('a lista vazia tira as hashtags', () => {
    expect(textoDaEdicao('Smash duplo hoje.\n\n#burger', { hashtags: [] }).texto).toBe('Smash duplo hoje.');
  });

  it('o texto e as hashtags juntos: o texto sem as dele e as da lista no fim', () => {
    expect(textoDaEdicao(null, { text: 'Novo #velha texto', hashtags: ['#nova'] }).texto).toBe('Novo texto\n\n#nova');
  });

  it('repetir a mesma edição dá o mesmo texto (a repetição não muda nada)', () => {
    const uma = textoDaEdicao('Smash #a', { hashtags: ['#b'] }).texto!;
    expect(textoDaEdicao(uma, { hashtags: ['#b'] }).texto).toBe(uma);
  });

  it('sem texto de agora e só com as hashtags, a recusa no campo hashtags', () => {
    const r = textoDaEdicao(null, { hashtags: ['#a'] });
    expect(r.texto).toBeNull();
    expect(r.erro?.path).toBe('hashtags');
  });

  it('as hashtags do texto se contam pela regra do post', () => {
    expect(hashtagsNoTexto('Um #a dois #b_c #ção')).toBe(3);
    expect(semAsHashtags('Linha #a\n\n\n\nOutra #b')).toBe('Linha\n\nOutra');
    expect(comAsHashtags('', ['#a'])).toBe('#a');
  });
});

describe('os limites do texto', () => {
  it('até 2.200 letras e 5 hashtags passa', () => {
    expect(limitesDoTexto(`${'a'.repeat(2160)} #a #b #c #d #e`)).toEqual([]);
  });

  it('2.201 letras: a recusa no campo text', () => {
    expect(limitesDoTexto('a'.repeat(2201)).map((e) => e.path)).toEqual(['text']);
  });

  it('as letras contam por caractere, não por unidade de código (emoji conta 1)', () => {
    expect(limitesDoTexto('🍔'.repeat(2200))).toEqual([]);
  });

  it('6 hashtags: a recusa no campo hashtags (R2)', () => {
    const e = limitesDoTexto('Smash #a #b #c #d #e #f');
    expect(e.map((x) => x.path)).toEqual(['hashtags']);
    expect(e[0]!.message).toContain('R2');
  });
});

describe('as regras do calendário na edição', () => {
  it('cada regra que falha no item vai ao campo dela; a R4 fica com a conferência da mídia', () => {
    const e = recusasDasRegras(
      [
        { rule: 'R1', ok: false, note: 'fora da janela' },
        { rule: 'R3', ok: false, note: 'mix' },
        { rule: 'R4', ok: false, note: 'repetida' },
        { rule: 'R6', ok: false, note: 'data' },
        { rule: 'R5', ok: true, note: '' },
      ],
      0,
    );
    expect(e.map((x) => x.path)).toEqual(['time', 'format', 'day']);
  });

  it('os outros itens que deixam de passar viram uma recusa', () => {
    expect(recusasDasRegras([], 1)[0]!.message).toContain('outro item deixa');
    expect(recusasDasRegras([], 2)[0]!.message).toContain('2 itens deixam');
    expect(recusasDasRegras([], 0)).toEqual([]);
  });
});

describe('os contratos das rotas novas', () => {
  it('o motivo da recusa: opcional, um dos 5 códigos e até 300 letras, aparado', () => {
    expect(RemoveContentPlanItemRequest.safeParse({}).success).toBe(true);
    expect(RemoveContentPlanItemRequest.safeParse({ reason: 'imagem_nao_ficou_boa', note: '  borrada  ' }).data).toEqual({ reason: 'imagem_nao_ficou_boa', note: 'borrada' });
    expect(RemoveContentPlanItemRequest.safeParse({ reason: 'feio' }).success).toBe(false);
    expect(RemoveContentPlanItemRequest.safeParse({ note: 'a'.repeat(300) }).success).toBe(true);
    expect(RemoveContentPlanItemRequest.safeParse({ note: 'a'.repeat(301) }).success).toBe(false);
    expect(RemoveContentPlanItemRequest.safeParse({ reason: 'outro_motivo', extra: 1 }).success).toBe(false);
  });

  it('o desfazer de vários: de 1 a 200 ids', () => {
    expect(UndoContentPlanAcceptsRequest.safeParse({ item_ids: [] }).success).toBe(false);
    expect(UndoContentPlanAcceptsRequest.safeParse({ item_ids: [ID] }).success).toBe(true);
    expect(UndoContentPlanAcceptsRequest.safeParse({ item_ids: Array.from({ length: 201 }, () => ID) }).success).toBe(false);
  });

  it('a edição: o hash obrigatório, a hora HH:MM, a hashtag de verdade e no máximo 5', () => {
    expect(EditContentPlanItemRequest.safeParse({ day: '2026-12-10' }).success).toBe(false);
    expect(EditContentPlanItemRequest.safeParse({ content_hash: HASH, time: '19:00' }).success).toBe(true);
    expect(EditContentPlanItemRequest.safeParse({ content_hash: HASH, time: '7:00' }).success).toBe(false);
    expect(EditContentPlanItemRequest.safeParse({ content_hash: HASH, hashtags: ['burger'] }).success).toBe(false);
    expect(EditContentPlanItemRequest.safeParse({ content_hash: HASH, hashtags: ['#a', '#b', '#c', '#d', '#e', '#f'] }).success).toBe(false);
    expect(EditContentPlanItemRequest.safeParse({ content_hash: HASH, text: '   ' }).success).toBe(false);
    expect(EditContentPlanItemRequest.safeParse({ content_hash: HASH, text: 'a'.repeat(2201) }).success).toBe(false);
    expect(EditContentPlanItemRequest.safeParse({ content_hash: HASH, cover_offset_ms: 900001 }).success).toBe(false);
  });
});
