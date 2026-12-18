import { lugarDoSimbolo, STORY_COM_TEXTO_EM_PE } from '@liame/contracts';
import { carregarSharp } from '../fotos/processar.js';
import { caminhoDaLetra, lerLetra, type LetraLida } from './letra-dos-modelos.js';
import { POPPINS_700_WOFF2_BASE64 } from './letra-poppins-700.js';

// O texto na imagem, pelo código (PC19, `docs/plano-conteudo.md` §19.8, item 2, e §19.3): a pergunta ou a chamada do
// Story e o texto dos cartões do carrossel criado, escritos sobre a imagem com a letra dos modelos do Liame (a Poppins
// 700, desenhada como contorno: `letra-dos-modelos.ts`) e as cores da marca (a faixa e a tinta dela, o par que a regra do
// contraste confere: `videoPalette`). Sem IA e sem custo. O texto fica numa faixa de cor (a leitura não depende da foto
// de trás), longe das bordas do Story: a Meta pede uns 14% de cima e 20% de baixo livres no 9:16 (o nome da conta e a
// caixa de resposta; "Design specifications for Stories ads", consultado em 14/12/2026), e a faixa fica logo acima da
// área de baixo, perto da caixa de resposta que a chamada pede.

/** A medida do Story (9:16) e as áreas que ficam livres de texto em cima e embaixo. */
export const STORY = Object.freeze({ largura: 1080, altura: 1920, livreEmCima: 269, livreEmBaixo: 384 });
/** A medida do cartão do carrossel (4:5, o formato do feed). */
export const CARTAO = Object.freeze({ largura: 1080, altura: 1350 });
/** O texto do Story: até 80 letras (§19.8). */
export const TEXTO_DO_STORY_MAX = 80;
/** O texto de cada cartão do carrossel criado (D-PC-87), no máximo: cabe em 5 linhas no menor tamanho, com folga. */
export const TEXTO_DO_CARTAO_MAX = 90;

const MARGEM = 72;
const RESPIRO_X = 40;
const RESPIRO_Y = 30;
const CANTO = 32;
const ESPACO_FOTO_FAIXA = 40;
const ALTURA_DA_LINHA = 1.22;

/**
 * O topo mais alto da faixa do Story na foto que cobre a tela com o símbolo de IA (a cópia com o chip "IA" da imagem criada):
 * o pé do símbolo no 1080×1920 (D-A7-135, a borda de baixo a 35% da base: y 1248) e uma folga de 8 px. Na foto de outra
 * medida, o pé se mede nela (`topoDaFaixaComSimbolo`): a faixa nunca sobe acima deste, e o símbolo fica à vista (Termos
 * 6.7; Política 7.20; ERR-325).
 */
export const TOPO_DA_FAIXA_COM_SIMBOLO = (() => {
  const s = lugarDoSimbolo(STORY.largura, STORY.altura);
  return s.topo + s.lado + 8;
})();

/** A altura da faixa com estas linhas neste tamanho: a mesma conta do desenho e da escolha do tamanho. */
const alturaDaFaixa = (linhas: number, tamanho: number): number => Math.round(linhas * tamanho * ALTURA_DA_LINHA + 2 * RESPIRO_Y);

/** As cores do texto: o fundo do quadro (atrás da foto), a faixa e a tinta sobre ela (`videoPalette`). */
export interface PaletaDoTexto { fundo: string; faixa: string; faixaTinta: string }

/** O texto não coube ou tem caractere que a letra não desenha: quem chama segue sem o texto, com o motivo. */
export class TextoForaDaImagem extends Error {
  constructor(readonly motivo: 'letra_sem_caractere' | 'nao_cabe' | 'vazio', readonly caracteres: string[] = []) {
    super(`texto fora da imagem: ${motivo}`);
  }
}

let letra: LetraLida | null = null;
/** A Poppins 700 lida uma vez por processo. */
export function letraDosModelos(): LetraLida {
  letra ??= lerLetra(Buffer.from(POPPINS_700_WOFF2_BASE64, 'base64'));
  return letra;
}

/** O texto numa linha só, sem espaço repetido nem quebra (o Story e o cartão não guardam a quebra de quem escreveu). */
export const textoLimpo = (texto: string): string => texto.replace(/\s+/g, ' ').trim();

/** Os caracteres (sem repetir) que a letra não desenha: um emoji, um símbolo fora do latim. */
export function caracteresSemDesenho(texto: string): string[] {
  const l = letraDosModelos();
  const fora = new Set<string>();
  for (const c of textoLimpo(texto)) if (c !== ' ' && !l.desenho(c)) fora.add(c);
  return [...fora];
}

/** A largura de um texto numa linha, em px, no tamanho dado. */
export function larguraDoTexto(texto: string, tamanho: number): number {
  const l = letraDosModelos();
  const escala = tamanho / l.unidades;
  let soma = 0;
  for (const c of texto) soma += (l.desenho(c)?.avanco ?? 0) * escala;
  return soma;
}

/**
 * As linhas do texto no maior tamanho que cabe: do maior para o menor, a quebra pelas palavras na largura, até o máximo
 * de linhas e, com `alturaMax`, na faixa que não passa dessa altura. Nulo quando nem no menor tamanho cabe (uma palavra
 * mais larga que a faixa, ou linhas demais).
 */
export function blocoDeTexto(texto: string, largura: number, tamanhos: readonly number[], maxLinhas: number, alturaMax = Infinity): { tamanho: number; linhas: string[] } | null {
  const palavras = textoLimpo(texto).split(' ').filter(Boolean);
  if (!palavras.length) return null;
  const quebrar = (tamanho: number, limite: number): string[] => {
    const linhas: string[] = [];
    let atual = '';
    for (const p of palavras) {
      const junto = atual ? `${atual} ${p}` : p;
      if (!atual || larguraDoTexto(junto, tamanho) <= limite) atual = junto;
      else { linhas.push(atual); atual = p; }
    }
    if (atual) linhas.push(atual);
    return linhas;
  };
  for (const tamanho of tamanhos) {
    const maiorPalavra = Math.max(...palavras.map((p) => larguraDoTexto(p, tamanho)));
    if (maiorPalavra > largura) continue;
    const linhas = quebrar(tamanho, largura);
    if (linhas.length > maxLinhas) continue;
    if (alturaDaFaixa(linhas.length, tamanho) > alturaMax) continue;
    // As linhas equilibradas: a menor largura que ainda dá o mesmo número de linhas (nada de uma palavra sozinha no fim).
    let melhor = linhas;
    for (let limite = largura - 8; limite >= maiorPalavra; limite -= 8) {
      const tentativa = quebrar(tamanho, limite);
      if (tentativa.length > linhas.length) break;
      melhor = tentativa;
    }
    return { tamanho, linhas: melhor };
  }
  return null;
}

interface Faixa { svg: string; altura: number }

/**
 * A faixa com o texto centrado, em SVG de caminhos (sem fonte), com a largura dada e, com `alturaMax`, sem passar dessa
 * altura; o topo é posto por quem chama.
 */
function faixaDoTexto(texto: string, larguraDaFaixa: number, paleta: PaletaDoTexto, tamanhos: readonly number[], maxLinhas: number, topo: number, alturaMax = Infinity): Faixa {
  const limpo = textoLimpo(texto);
  if (!limpo) throw new TextoForaDaImagem('vazio');
  const fora = caracteresSemDesenho(limpo);
  if (fora.length) throw new TextoForaDaImagem('letra_sem_caractere', fora);
  const bloco = blocoDeTexto(limpo, larguraDaFaixa - 2 * RESPIRO_X, tamanhos, maxLinhas, alturaMax);
  if (!bloco) throw new TextoForaDaImagem('nao_cabe');
  const l = letraDosModelos();
  const escala = bloco.tamanho / l.unidades;
  const passo = bloco.tamanho * ALTURA_DA_LINHA;
  const altura = alturaDaFaixa(bloco.linhas.length, bloco.tamanho);
  const esquerda = MARGEM;
  // A linha de base fica no meio da altura da linha, pelo meio entre a ascendente e a descendente da letra.
  const meioDaLetra = ((l.ascendente + l.descendente) / 2) * escala;
  const caminhos = bloco.linhas.map((linha, i) => {
    const largura = larguraDoTexto(linha, bloco.tamanho);
    let x = esquerda + (larguraDaFaixa - largura) / 2;
    const base = topo + RESPIRO_Y + i * passo + passo / 2 + meioDaLetra;
    let d = '';
    for (const c of linha) {
      const desenho = l.desenho(c);
      if (!desenho) continue;
      d += caminhoDaLetra(desenho, x, base, escala);
      x += desenho.avanco * escala;
    }
    return d;
  });
  const svg = `<rect x="${esquerda}" y="${topo}" width="${larguraDaFaixa}" height="${altura}" rx="${CANTO}" fill="${paleta.faixa}"/>`
    + `<path d="${caminhos.join('')}" fill="${paleta.faixaTinta}"/>`;
  return { svg, altura };
}

const TAMANHOS_DO_STORY = [76, 70, 64, 58, 52, 48, 44] as const;
const TAMANHOS_DO_CARTAO = [72, 66, 60, 54, 48, 44, 40] as const;
/** As cores só para medir (a medida não depende delas). */
const PALETA_DA_MEDIDA: PaletaDoTexto = { fundo: '#000000', faixa: '#000000', faixaTinta: '#ffffff' };

/**
 * O topo da faixa na foto em pé que cobre a tela com o símbolo de IA, medido na foto de verdade: o `cover` ajusta a foto
 * ao 9:16 pela escala maior e corta o que sobra, no meio. Na base mais alta que 9:16, o corte de cima faz o pé do símbolo
 * descer (no 1080×2100, de 1248 para 1275), e a faixa desce junto, com 8 px de folga. Nunca acima do topo do 1080×1920
 * (`TOPO_DA_FAIXA_COM_SIMBOLO`), e nunca tão baixo que a faixa de 3 linhas no menor tamanho deixe de caber: todo texto que
 * a conferência aceita (`foraDoStory`) continua cabendo — numa base que passe de 2,1 vezes a largura, a faixa encosta no
 * pé do símbolo antes de cortar o texto (as mídias criadas pelo Liame ficam no 9:16; ERR-325).
 */
export function topoDaFaixaComSimbolo(larguraDaFoto: number, alturaDaFoto: number): number {
  const s = lugarDoSimbolo(larguraDaFoto, alturaDaFoto);
  const escala = Math.max(STORY.largura / larguraDaFoto, STORY.altura / alturaDaFoto);
  const pe = (s.topo + s.lado) * escala - Math.max(0, (alturaDaFoto * escala - STORY.altura) / 2);
  const baseDaFaixa = STORY.altura - STORY.livreEmBaixo;
  const maisBaixo = baseDaFaixa - alturaDaFaixa(3, TAMANHOS_DO_STORY[TAMANHOS_DO_STORY.length - 1]!);
  return Math.min(Math.max(TOPO_DA_FAIXA_COM_SIMBOLO, Math.ceil(pe) + 8), maisBaixo);
}

/**
 * Por que o texto não vai escrito no Story (vazio, caractere que a letra não desenha, não cabe em 3 linhas), ou nulo
 * quando vai: a MESMA faixa do desenho, para a conferência do Social media e o desenho não discordarem (V74).
 */
export function foraDoStory(texto: string): TextoForaDaImagem | null {
  try {
    faixaDoTexto(texto, STORY.largura - 2 * MARGEM, PALETA_DA_MEDIDA, TAMANHOS_DO_STORY, 3, 0);
    return null;
  } catch (e) {
    if (e instanceof TextoForaDaImagem) return e;
    throw e;
  }
}

/**
 * Por que o texto não vai escrito no cartão do carrossel criado (vazio, caractere que a letra não desenha, não cabe em 5
 * linhas), ou nulo quando vai: a MESMA faixa do desenho (`cartaoComTexto`), para a conferência e o desenho não discordarem.
 */
export function foraDoCartao(texto: string): TextoForaDaImagem | null {
  try {
    faixaDoTexto(texto, CARTAO.largura - 2 * MARGEM, PALETA_DA_MEDIDA, TAMANHOS_DO_CARTAO, 5, 0);
    return null;
  } catch (e) {
    if (e instanceof TextoForaDaImagem) return e;
    throw e;
  }
}

/**
 * O Story com o texto: a tela 9:16 no fundo da marca. A foto em pé (9:16 ou quase) cobre a tela; a outra fica inteira na
 * área livre, acima da faixa. A faixa fica logo acima dos 20% de baixo; na foto que cobre a tela com o símbolo de IA
 * (`comSimbolo`: a cópia com o chip "IA" da imagem criada), ela não sobe até o símbolo, e o texto vai numa letra menor se
 * preciso (`TOPO_DA_FAIXA_COM_SIMBOLO`; ERR-325). JPEG, na qualidade da cópia de Fotos.
 */
export async function storyComTexto(
  foto: Uint8Array,
  texto: string,
  paleta: PaletaDoTexto,
  opcoes: { comSimbolo?: boolean } = {},
): Promise<{ bytes: Buffer; largura: number; altura: number; jeito: 'tela_cheia' | 'cartao'; tamanho: number; linhas: number }> {
  const sharp = await carregarSharp();
  const larguraDaFaixa = STORY.largura - 2 * MARGEM;
  const baseDaFaixa = STORY.altura - STORY.livreEmBaixo;
  // O texto que não cabe sai antes de abrir a foto, pela mesma conta da conferência (`foraDoStory`).
  const livre = faixaDoTexto(texto, larguraDaFaixa, paleta, TAMANHOS_DO_STORY, 3, 0);
  const meta = await sharp(foto, { failOn: 'error' }).metadata();
  const fw = meta.width ?? 0;
  const fh = meta.height ?? 0;
  if (fw <= 0 || fh <= 0) throw new Error('foto sem medida para o Story');
  // A mesma conta da prévia na tela (ERR-322).
  const emPe = fh / fw >= STORY_COM_TEXTO_EM_PE;
  // A faixa primeiro (a altura dela decide o espaço da foto), medida no topo 0, depois no lugar. Na foto que cobre a tela
  // com o símbolo, abaixo do pé dele, medido nesta foto (`topoDaFaixaComSimbolo`): no 1080×1920, o texto que cabe em 3
  // linhas no tamanho 58 ou menor (a faixa de 280 px); na base mais alta, numa letra menor se preciso.
  const alturaMax = emPe && opcoes.comSimbolo ? baseDaFaixa - topoDaFaixaComSimbolo(fw, fh) : Infinity;
  const medida = alturaMax === Infinity ? livre : faixaDoTexto(texto, larguraDaFaixa, paleta, TAMANHOS_DO_STORY, 3, 0, alturaMax);
  const topoDaFaixa = baseDaFaixa - medida.altura;
  const faixa = faixaDoTexto(texto, larguraDaFaixa, paleta, TAMANHOS_DO_STORY, 3, topoDaFaixa, alturaMax);
  let camada: { input: Buffer; left: number; top: number };
  if (emPe) {
    const cheia = await sharp(foto, { failOn: 'error' }).rotate().resize(STORY.largura, STORY.altura, { fit: 'cover', position: 'centre' }).toBuffer();
    camada = { input: cheia, left: 0, top: 0 };
  } else {
    const alturaLivre = topoDaFaixa - ESPACO_FOTO_FAIXA - STORY.livreEmCima;
    const dentro = await sharp(foto, { failOn: 'error' }).rotate().resize(STORY.largura, alturaLivre, { fit: 'inside' }).toBuffer({ resolveWithObject: true });
    camada = {
      input: dentro.data,
      left: Math.round((STORY.largura - dentro.info.width) / 2),
      top: STORY.livreEmCima + Math.round((alturaLivre - dentro.info.height) / 2),
    };
  }
  const desenho = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${STORY.largura}" height="${STORY.altura}">${faixa.svg}</svg>`);
  const bytes = await sharp({ create: { width: STORY.largura, height: STORY.altura, channels: 3, background: paleta.fundo } })
    .composite([camada, { input: desenho, left: 0, top: 0 }])
    .jpeg({ quality: 85, mozjpeg: true })
    .toBuffer();
  const bloco = blocoDeTexto(texto, larguraDaFaixa - 2 * RESPIRO_X, TAMANHOS_DO_STORY, 3, alturaMax)!;
  return { bytes, largura: STORY.largura, altura: STORY.altura, jeito: emPe ? 'tela_cheia' : 'cartao', tamanho: bloco.tamanho, linhas: bloco.linhas.length };
}

/**
 * O cartão do carrossel criado (§19.3, D-PC-87): o fundo criado pela IA cobrindo o 4:5 e o texto do cartão na faixa, no
 * meio da altura. Até 5 linhas. JPEG.
 */
export async function cartaoComTexto(fundo: Uint8Array, texto: string, paleta: PaletaDoTexto): Promise<{ bytes: Buffer; largura: number; altura: number; tamanho: number; linhas: number }> {
  const sharp = await carregarSharp();
  const larguraDaFaixa = CARTAO.largura - 2 * MARGEM;
  const medida = faixaDoTexto(texto, larguraDaFaixa, paleta, TAMANHOS_DO_CARTAO, 5, 0);
  const faixa = faixaDoTexto(texto, larguraDaFaixa, paleta, TAMANHOS_DO_CARTAO, 5, Math.round((CARTAO.altura - medida.altura) / 2));
  const base = await sharp(fundo, { failOn: 'error' }).rotate().resize(CARTAO.largura, CARTAO.altura, { fit: 'cover', position: 'centre' }).toBuffer();
  const desenho = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${CARTAO.largura}" height="${CARTAO.altura}">${faixa.svg}</svg>`);
  const bytes = await sharp(base).composite([{ input: desenho, left: 0, top: 0 }]).jpeg({ quality: 85, mozjpeg: true }).toBuffer();
  const bloco = blocoDeTexto(texto, larguraDaFaixa - 2 * RESPIRO_X, TAMANHOS_DO_CARTAO, 5)!;
  return { bytes, largura: CARTAO.largura, altura: CARTAO.altura, tamanho: bloco.tamanho, linhas: bloco.linhas.length };
}
