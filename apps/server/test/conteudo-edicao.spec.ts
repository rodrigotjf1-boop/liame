import { EditContentPlanItemRequest, RemoveContentPlanItemRequest, UndoContentPlanAcceptsRequest } from '@liame/contracts';
import { describe, expect, it } from 'vitest';
import { comAsHashtags, hashtagsNoTexto, limitesDoTexto, recusasDasRegras, semAsHashtags, textoDaEdicao } from '../src/conteudo/edicao.js';

// PC14, parte 1, sem rede e sem banco: as contas puras da edição do item (`conteudo/edicao.ts`, `docs/plano-conteudo.md`
// §18.6) e os contratos das rotas novas (o motivo da recusa, o desfazer de vários e a edição).

const HASH = 'a'.repeat(64);
const ID = '01a1b2c3-0000-7000-8000-000000000001';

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
