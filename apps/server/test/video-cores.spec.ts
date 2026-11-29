import { MODEL_LIAME_ROLE, modelContrastOneDecimal, modelLegibleOrLiame, VIDEO_LIAME_PALETTE, VideoModelColors, videoPalette } from '@liame/contracts';
import { describe, expect, it } from 'vitest';
import { BRANCO, contraste, TINTA } from '../src/conteudo/imagens.js';
import { coresParaOsModelos } from '../src/marca/identidade-visual.js';
import { coresParaOVideo } from '../src/video/cores-do-video.js';

// Plano de conteúdo, PC2, as cores da marca nos modelos de vídeo (D-PC-11 e D-PC-32; P48, estado 12), sem banco: a
// paleta do modelo (`videoPalette`, o único lugar do mapeamento, que o modelo do Remotion e a prévia da tela usam) sem as
// cores (exatamente as de hoje do Liame, as que `packages/video-modelos/src/estilo.ts` tinha fixas) e com elas (cada
// papel da identidade na sua parte); o formato `#rrggbb` e as cinco inteiras; a identidade confirmada como o pedido do
// vídeo leva (`coresParaOVideo`), com a tinta que a identidade mandou: a cor da marca quando o par alcança 4,5:1, a
// tinta legível quando não alcança e, quando nem ela alcança (o meio-tom), a cor de hoje do Liame só naquele papel; o
// número mostrado cortado para baixo (4,48 → 4,4); e a varredura: nenhum texto do vídeo abaixo de 4,5:1.

const identidade = (colors: { background: string; text: string; highlight: string; band: string }) => ({ colors, templates: [], notes: '' });
const AMARELA = { background: '#f4e9d8', band: '#ffd54f', band_text: '#0b0d17', highlight: '#1f4fbf', highlight_text: '#ffffff' };

describe('a paleta do modelo do vídeo', () => {
  it('sem as cores, as de hoje do Liame, exatamente as que os modelos tinham fixas (P43)', () => {
    // `COR = { claro: '#FFFFFF', tinta: '#0B0D17', preco: '#FFC24B', faixa: '#FF6B6B' }`, com o fundo e as letras da
    // faixa e do preço na tinta, como os modelos desenhavam até a PC2.
    const ANTES = { claro: '#FFFFFF', tinta: '#0B0D17', fundo: '#0B0D17', faixa: '#FF6B6B', faixaTinta: '#0B0D17', preco: '#FFC24B', precoTinta: '#0B0D17' };
    expect(videoPalette(undefined)).toEqual(ANTES);
    expect(videoPalette(null)).toEqual(ANTES);
    expect(VIDEO_LIAME_PALETTE).toEqual(ANTES);
    // Cada chamada devolve uma cópia: quem mexe nela não muda as de hoje.
    const copia = videoPalette(undefined);
    copia.faixa = '#000000';
    expect(VIDEO_LIAME_PALETTE.faixa).toBe('#FF6B6B');
    expect(Object.isFrozen(VIDEO_LIAME_PALETTE)).toBe(true);
  });

  it('com as cores: o fundo atrás da foto, a faixa e o preço com a tinta de cada um; o título, a chamada e a logo no par do Liame', () => {
    expect(videoPalette(AMARELA)).toEqual({ claro: '#FFFFFF', tinta: '#0B0D17', fundo: '#f4e9d8', faixa: '#ffd54f', faixaTinta: '#0b0d17', preco: '#1f4fbf', precoTinta: '#ffffff' });
  });

  it('só `#rrggbb` e as cinco inteiras: a que foge do formato, falta ou sobra descarta todas (nunca a faixa da marca com a tinta do Liame)', () => {
    expect(VideoModelColors.safeParse(AMARELA).success).toBe(true);
    const ruins: unknown[] = [
      { ...AMARELA, band: '#FFD54F' },
      { ...AMARELA, band: '#ffd54' },
      { ...AMARELA, band: 'ffd54f' },
      { ...AMARELA, band: 'yellow' },
      { ...AMARELA, band: '#ffd54f;background:url(x)' },
      { ...AMARELA, band_text: undefined },
      { ...AMARELA, outra: '#000000' },
      '#ffd54f',
      42,
      [],
    ];
    const aceitas = ruins.filter((r) => JSON.stringify(videoPalette(r)) !== JSON.stringify(VIDEO_LIAME_PALETTE));
    expect(aceitas).toEqual([]);
  });
});

describe('a identidade confirmada como o pedido do vídeo leva', () => {
  it('o texto da marca fica sobre a faixa quando alcança 4,5:1; senão, a tinta legível; o preço sempre na tinta legível', () => {
    // A identidade do P48: o texto branco sobre a faixa vermelha (5,6:1) e o preço sobre a mostarda (a tinta escura).
    const p48 = coresParaOVideo(coresParaOsModelos(identidade({ background: '#1c1a17', text: '#ffffff', highlight: '#f2b233', band: '#c8232c' }))!);
    expect(p48).toEqual({ background: '#1c1a17', band: '#c8232c', band_text: '#ffffff', highlight: '#f2b233', highlight_text: '#0b0d17' });
    // O texto branco sobre a faixa amarela (1,4:1): a tinta escura no lugar; o preço sobre o azul: o branco.
    const amarela = coresParaOVideo(coresParaOsModelos(identidade({ background: '#f4e9d8', text: '#ffffff', highlight: '#1f4fbf', band: '#ffd54f' }))!);
    expect(amarela).toEqual(AMARELA);
    for (const c of [p48!, amarela!]) {
      const p = videoPalette(c);
      expect(contraste(p.faixaTinta, p.faixa)).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.precoTinta, p.preco)).toBeGreaterThanOrEqual(4.5);
      // As caixas do título e da chamada levam o par fixo do Liame.
      expect(contraste(p.tinta, p.claro)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('a cor de meio-tom que não deixa nenhum texto legível: a faixa e a pílula voltam à cor do Liame só nesse papel', () => {
    // O cinza #777777 na faixa (o branco a 4,478:1, a tinta escura a 4,325:1) e o laranja queimado #c8551a no destaque (as
    // duas tintas perto de 4,40:1): nenhuma alcança 4,5:1. O fundo da marca fica.
    const cinza = coresParaOVideo(coresParaOsModelos(identidade({ background: '#f4e9d8', text: '#ffffff', highlight: '#c8551a', band: '#777777' }))!);
    expect(cinza).toEqual({ background: '#f4e9d8', band: '#ff6b6b', band_text: '#0b0d17', highlight: '#ffc24b', highlight_text: '#0b0d17' });
    expect(videoPalette(cinza)).toEqual({ claro: '#FFFFFF', tinta: '#0B0D17', fundo: '#f4e9d8', faixa: '#ff6b6b', faixaTinta: '#0b0d17', preco: '#ffc24b', precoTinta: '#0b0d17' });
    // Só no papel que não se lê: com o destaque azul, a pílula fica na cor da marca e só a faixa volta à do Liame.
    const soAFaixa = coresParaOVideo(coresParaOsModelos(identidade({ background: '#f4e9d8', text: '#ffffff', highlight: '#1f4fbf', band: '#777777' }))!);
    expect(soAFaixa).toEqual({ background: '#f4e9d8', band: '#ff6b6b', band_text: '#0b0d17', highlight: '#1f4fbf', highlight_text: '#ffffff' });
    // A cor do Liame em cada papel é a mesma do modelo sem as cores (só a caixa das letras muda).
    expect([MODEL_LIAME_ROLE.band.toUpperCase(), MODEL_LIAME_ROLE.highlight.toUpperCase()]).toEqual([VIDEO_LIAME_PALETTE.faixa, VIDEO_LIAME_PALETTE.preco]);
  });

  it('a paleta do vídeo confere de novo cada papel: o pedido com um par que não se lê vai à cor do Liame nesse papel, como hoje', () => {
    // Um pedido que chegasse sem a regra (o branco sobre o cinza #777777): o modelo e a prévia pintam a faixa como hoje.
    const p = videoPalette({ ...AMARELA, band: '#777777', band_text: '#ffffff' });
    expect([p.faixa, p.faixaTinta, p.preco, p.precoTinta]).toEqual([VIDEO_LIAME_PALETTE.faixa, VIDEO_LIAME_PALETTE.faixaTinta, '#1f4fbf', '#ffffff']);
    const q = videoPalette({ ...AMARELA, highlight: '#c8551a', highlight_text: '#0b0d17' });
    expect([q.faixa, q.preco, q.precoTinta]).toEqual(['#ffd54f', VIDEO_LIAME_PALETTE.preco, VIDEO_LIAME_PALETTE.precoTinta]);
    // A regra é uma só (`modelLegibleOrLiame`): passa pelo número cheio.
    expect(modelLegibleOrLiame('band', '#777777', '#ffffff')).toEqual({ background: '#ff6b6b', ink: '#0b0d17', liame: true });
    expect(modelLegibleOrLiame('band', '#767676', '#ffffff')).toEqual({ background: '#767676', ink: '#ffffff', liame: false });
  });

  it('o número mostrado tem uma casa cortada para baixo: 4,48 sai 4,4, nunca 4,5 (e quem decide é o número cheio)', () => {
    expect(contraste('#ffffff', '#777777')).toBeCloseTo(4.478, 3);
    expect(modelContrastOneDecimal(contraste('#ffffff', '#777777'))).toBe(4.4);
    expect([modelContrastOneDecimal(4.48), modelContrastOneDecimal(4.5), modelContrastOneDecimal(2.9982), modelContrastOneDecimal(5.626), modelContrastOneDecimal(21)]).toEqual([4.4, 4.5, 2.9, 5.6, 21]);
    expect([modelContrastOneDecimal(0.5), modelContrastOneDecimal(30)]).toEqual([1, 21]);
  });

  it('em qualquer faixa e destaque, o texto do vídeo nunca fica abaixo de 4,5:1 (a tinta da marca, a legível ou a cor do Liame)', () => {
    // Uma varredura de 512 cores (8 níveis por canal), com o texto da marca branco. Só a conta pura no laço (V110).
    const niveis = [0, 36, 73, 109, 146, 182, 219, 255];
    const hex = (n: number) => n.toString(16).padStart(2, '0');
    const abaixo: string[] = [];
    const naoMelhor: string[] = [];
    let doLiame = 0;
    for (const r of niveis) {
      for (const g of niveis) {
        for (const b of niveis) {
          const cor = `#${hex(r)}${hex(g)}${hex(b)}`;
          const p = videoPalette(coresParaOVideo(coresParaOsModelos(identidade({ background: '#000000', text: BRANCO, highlight: cor, band: cor }))!));
          if (contraste(p.faixaTinta, p.faixa) < 4.5) abaixo.push(`faixa ${cor}`);
          if (contraste(p.precoTinta, p.preco) < 4.5) abaixo.push(`destaque ${cor}`);
          // Na cor da marca, a tinta que vai é a melhor das duas quando o texto da marca não alcança.
          if (p.faixa === cor && contraste(BRANCO, cor) < 4.5 && contraste(p.faixaTinta, cor) < Math.max(contraste(BRANCO, cor), contraste(TINTA, cor))) naoMelhor.push(cor);
          if (p.faixa !== cor) doLiame++;
        }
      }
    }
    expect(abaixo).toEqual([]);
    expect(naoMelhor).toEqual([]);
    // Os meio-tons em que nenhuma tinta se lê existem na varredura (a regra da cor do Liame é exercida).
    expect(doLiame).toBeGreaterThan(0);
  });
});
