import { describe, expect, it } from 'vitest';
import { prazoDaFoto } from '../src/ai/estrategista/conteudo.js';
import { ITEM_NO_PEDIDO } from '../src/ai/social/post-contexto.js';
import {
  aberturaDoLote,
  diaDoLote,
  diasDaSemanaNoPlano,
  instanteLocal,
  itemParaOSocial,
  mesmoProduto,
  midiaServe,
  nomeDaData,
  prazoDaFotoDaPeca,
  produtoCombina,
  segundaDaSemana,
  semanasDoPlano,
  semMidiaQueSirva,
  tipoQueOFormatoPede,
  vesperaDoLote,
} from '../src/conteudo/pecas.js';

// PC6, parte 1 (`plano-conteudo.md` §7.4 e §13; D-PC-24 e D-PC-25), sem banco: as contas puras das peças da semana. A
// semana de segunda a domingo; o dia do lote (5 dias antes) e a véspera dele (o prazo da "Foto a produzir"); a semana
// que abre na aprovação (a que começa em menos de 5 dias); o prazo da foto nos dois casos; a mídia que serve a cada
// formato; o item do plano como vai ao Social media; e o produto escrito em Fotos. Datas fixas (V194): 30/11/2026 e
// 07/12/2026 são segundas-feiras.

const SP = 'America/Sao_Paulo';

describe('a semana do plano', () => {
  it('vai de segunda a domingo: a segunda de cada dia, e as semanas que o intervalo toca (até 6 em 31 dias)', () => {
    expect(segundaDaSemana('2026-11-30')).toBe('2026-11-30');
    expect(segundaDaSemana('2026-12-03')).toBe('2026-11-30');
    expect(segundaDaSemana('2026-12-06')).toBe('2026-11-30');
    expect(segundaDaSemana('2026-12-07')).toBe('2026-12-07');
    expect(semanasDoPlano('2026-11-30', '2026-12-13')).toEqual(['2026-11-30', '2026-12-07']);
    expect(semanasDoPlano('2026-12-03', '2026-12-09')).toEqual(['2026-11-30', '2026-12-07']);
    // 31 dias começando num domingo tocam 6 semanas (o contrato aceita até 6).
    expect(semanasDoPlano('2026-12-06', '2027-01-05')).toHaveLength(6);
    expect(diasDaSemanaNoPlano('2026-11-30', { de: '2026-12-03', ate: '2026-12-09' })).toEqual({ de: '2026-12-03', ate: '2026-12-06' });
    expect(diasDaSemanaNoPlano('2026-12-07', { de: '2026-12-03', ate: '2026-12-09' })).toEqual({ de: '2026-12-07', ate: '2026-12-09' });
  });

  it('o lote chega 5 dias antes da semana, e a "Foto a produzir" vai até a véspera dele, como o Estrategista escreve no item', () => {
    expect(diaDoLote('2026-12-07')).toBe('2026-12-02');
    expect(vesperaDoLote('2026-12-07')).toBe('2026-12-01');
    // O prazo que o Estrategista grava no item (`photo_to_produce.due`) é a mesma véspera do lote, quando ainda dá tempo.
    expect(prazoDaFoto('2026-12-10', '2026-11-20')).toBe(vesperaDoLote('2026-12-07'));
  });

  it('o instante de um dia e de uma hora no fuso da loja', () => {
    expect(instanteLocal('2026-12-07', '18:00', SP).toISOString()).toBe('2026-12-07T21:00:00.000Z');
    expect(instanteLocal('2026-12-02', '00:00', SP).toISOString()).toBe('2026-12-02T03:00:00.000Z');
    expect(instanteLocal('2026-12-07', '18:00', 'UTC').toISOString()).toBe('2026-12-07T18:00:00.000Z');
  });
});

describe('quando o lote abre e o prazo da foto (D-PC-24 e D-PC-25)', () => {
  it('a semana que começa em menos de 5 dias quando o calendário é aprovado abre na aprovação, e a foto vai até a véspera do item às 14h', () => {
    // Aprovado na quinta, 03/12, às 10h: a semana de 07/12 começa em 4 dias (a véspera do lote, 01/12, já passou).
    const aprovado = new Date('2026-12-03T13:00:00Z');
    expect(aberturaDoLote('2026-12-07', aprovado, SP)).toEqual({ primeira: true, abre: aprovado });
    // A semana em que está a aprovação também.
    expect(aberturaDoLote('2026-11-30', aprovado, SP).primeira).toBe(true);
    // Aprovado na própria véspera do lote: ainda a semana da aprovação (como o prazo do Estrategista, que usa "maior que").
    expect(aberturaDoLote('2026-12-07', new Date('2026-12-01T13:00:00Z'), SP).primeira).toBe(true);
    // A foto do item de terça, 08/12, vai até segunda, 07/12, às 14h no fuso da loja.
    expect(prazoDaFotoDaPeca('2026-12-08', '2026-12-07', true, SP).toISOString()).toBe('2026-12-07T17:00:00.000Z');
  });

  it('as outras semanas abrem no começo do dia do lote, e a foto vai até o fim da véspera dele', () => {
    const aprovado = new Date('2026-12-03T13:00:00Z');
    // A semana de 14/12: o lote no dia 09/12 (quarta), à meia-noite no fuso da loja.
    expect(aberturaDoLote('2026-12-14', aprovado, SP)).toEqual({ primeira: false, abre: new Date('2026-12-09T03:00:00.000Z') });
    expect(prazoDaFotoDaPeca('2026-12-18', '2026-12-14', false, SP).toISOString()).toBe('2026-12-09T03:00:00.000Z');
    // Aprovado na antevéspera do lote (30/11, segunda): a semana de 07/12 abre no dia do lote, não na aprovação.
    expect(aberturaDoLote('2026-12-07', new Date('2026-11-30T13:00:00Z'), SP)).toEqual({ primeira: false, abre: new Date('2026-12-02T03:00:00.000Z') });
  });
});

describe('a mídia que serve a cada formato', () => {
  it('a foto e o carrossel levam foto; o Reels, vídeo; o Story, foto ou vídeo; o resto não serve', () => {
    expect(['foto', 'carrossel', 'reels', 'story'].map((f) => [f, midiaServe(f, 'foto_produto'), midiaServe(f, 'video')])).toEqual([
      ['foto', true, false],
      ['carrossel', true, false],
      ['reels', false, true],
      ['story', true, true],
    ]);
    expect(midiaServe('foto', null)).toBe(false);
    expect(midiaServe('foto', undefined)).toBe(false);
    expect(midiaServe('story', 'logo')).toBe(false);
    expect([tipoQueOFormatoPede('reels'), tipoQueOFormatoPede('story'), tipoQueOFormatoPede('carrossel')]).toEqual(['video', 'foto_produto', 'foto_produto']);
    expect([semMidiaQueSirva('reels'), semMidiaQueSirva('foto')]).toEqual(['sem_video_que_sirva', 'sem_foto_que_sirva']);
  });
});

describe('o item do plano como vai ao Social media', () => {
  it('a ideia, a chamada, o pilar, o produto e a data, numa linha', () => {
    expect(itemParaOSocial({ ideia: 'O smash da casa,\n de perto', chamada: 'Peça pelo link do perfil', pilar: 'produto', produto: 'Smash Clássico', data: 'Dia do Hambúrguer (28/05)' })).toBe(
      'O smash da casa, de perto · Chamada: Peça pelo link do perfil · Pilar: produto · Produto: Smash Clássico · Data: Dia do Hambúrguer (28/05)',
    );
    expect(itemParaOSocial({ ideia: 'Bastidor da chapa', chamada: null, pilar: 'bastidor', produto: null, data: null })).toBe('Bastidor da chapa · Pilar: bastidor');
  });

  it('cabe no teto da mensagem: a ideia vem primeiro e é o último corte; o complemento que não cabe inteiro fica de fora', () => {
    const longa = 'a'.repeat(370);
    const texto = itemParaOSocial({ ideia: longa, chamada: 'Peça pelo link do perfil', pilar: 'produto', produto: 'X', data: null });
    expect(texto).toBe(`${longa} · Pilar: produto · Produto: X`);
    const enorme = itemParaOSocial({ ideia: 'b'.repeat(600), chamada: 'Peça já', pilar: 'oferta', produto: null, data: null });
    expect(Array.from(enorme)).toHaveLength(ITEM_NO_PEDIDO);
    expect(enorme).toBe('b'.repeat(ITEM_NO_PEDIDO));
  });

  it('a data ligada sai com o nome e o dia; sem fonte (a referência crua da R6), não vai', () => {
    expect(nomeDaData('liame:2026-05-28:Dia do Hambúrguer')).toBe('Dia do Hambúrguer (28/05)');
    expect(nomeDaData('pulso:2026-12-12:Jogo: Fla x Flu')).toBe('Jogo: Fla x Flu (12/12)');
    expect(nomeDaData('?D9')).toBeNull();
    expect(nomeDaData(null)).toBeNull();
    expect(nomeDaData('sem-dois-pontos')).toBeNull();
  });
});

describe('o produto escrito em Fotos', () => {
  it('o carrossel junta as fotos do mesmo produto (sem acento, sem caixa e sem espaço repetido); sem produto, nenhuma', () => {
    expect(mesmoProduto('Smash  Clássico', 'smash classico')).toBe(true);
    expect(mesmoProduto('Smash Clássico', 'Smash Duplo')).toBe(false);
    expect(mesmoProduto(null, null)).toBe(false);
    expect(mesmoProduto('', '')).toBe(false);
  });

  it('o Story que troca de foto procura o produto do item na foto: um contém o outro', () => {
    expect(produtoCombina('TRIO 08', 'Trio 08 com batata')).toBe(true);
    expect(produtoCombina('Smash Clássico com cheddar', 'smash classico')).toBe(true);
    expect(produtoCombina('Milk-shake', 'Smash Clássico')).toBe(false);
    expect(produtoCombina(null, 'Smash')).toBe(false);
    expect(produtoCombina('Smash', null)).toBe(false);
  });
});
