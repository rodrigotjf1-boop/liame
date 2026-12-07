// A marca de IA (PC15, parte 1; L3 e D-PC-77 do `plano-conteudo.md`): o post cuja mídia a IA ajustou (ou criou, quando
// existir) sai do Liame com `is_ai_generated` no Instagram, e o Liame mostra o selo antes de aprovar, no item do calendário,
// na gaveta, na peça, no post da Agenda e no pedido em Aprovações. O servidor diz a mídia (`ai_media`); a tela só a nomeia.

/** O nome de cada mídia de IA no selo. A lista do servidor pode crescer: o que a tela não conhece vira "Feito com IA". */
export const NOME_DA_MIDIA_DE_IA: Readonly<Record<string, string>> = { ajustada: 'Ajustado com IA', criada: 'Criado com IA' };

export const nomeDaMidiaDeIa = (midia: string): string => NOME_DA_MIDIA_DE_IA[midia] ?? 'Feito com IA';

/**
 * O que acontece com o post marcado, em palavras (a pessoa vê antes de aprovar): a marca de IA da Meta no Instagram (no
 * carrossel, o post inteiro: o campo vai no contêiner); no conteúdo só ajustado, o "AI info" fica no menu do post (base
 * §20.6). Na Página do Facebook o Liame não manda nada novo: o campo equivalente está a confirmar na base, e lá quem marca é a
 * detecção da Meta.
 */
export function fraseDaMarcaDeIa({ midia, carrossel }: { midia: string; carrossel: boolean }): string {
  return [
    `O post sai com a marca de IA da Meta${carrossel ? ', que no carrossel vale para o post inteiro' : ''}.`,
    midia === 'ajustada' ? 'No conteúdo só ajustado, a Meta mostra o “AI info” no menu do post, não em cima dele.' : null,
    'Desde 02/12/2026, o conteúdo de IA realista sem a marca sai das recomendações.',
    'Na Página do Facebook, o Liame não manda a marca: lá, quem marca é a detecção da Meta.',
  ]
    .filter((p): p is string => p !== null)
    .join(' ');
}

/** Em Fotos, na gaveta da foto editada: o que acontece com o post que a usa. */
export const FOTO_EDITADA_NO_INSTAGRAM = 'No Instagram, o post com ela sai marcado como IA (a marca da Meta; no carrossel, vale para o post inteiro).';
