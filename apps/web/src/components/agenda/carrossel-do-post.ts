import { type BrandPhoto, CAROUSEL_LIMITS, type CreatePostItem, type PostResponse } from '@liame/contracts';
import type { Problema } from '@/lib/api';

// O carrossel na tela (PC7, parte 2; a parte 1, o servidor, está no ar desde 28/11/2026; base §2.2): de 2 a 10 fotos
// prontas das Fotos, na ordem, só no Instagram e na Página, como post (sem Story e sem o pacote). No Instagram, todas
// saem recortadas na proporção da primeira (em pé, 4:5; quadrada ou deitada, 1:1), cada uma na posição que a pessoa
// escolheu; na Página, inteiras. As contas aqui são as do servidor (`apps/server/src/posts/recorte.ts`): a tela mostra o
// que vai sair. Funções puras: a proporção, o quadro do recorte, a ordem, o pedido, as recusas e as frases.

/** De 2 a 10 fotos (o contrato: o Instagram aceita até 20, e 10 é o que passa nos dois canais). */
export const MINIMO_DO_CARROSSEL = CAROUSEL_LIMITS.min;
export const MAXIMO_DO_CARROSSEL = CAROUSEL_LIMITS.max;

/** As proporções do carrossel no Instagram. */
export type ProporcaoDoCarrossel = '1:1' | '4:5';
const MEDIDAS: Record<ProporcaoDoCarrossel, { largura: number; altura: number }> = { '1:1': { largura: 1, altura: 1 }, '4:5': { largura: 4, altura: 5 } };
/** A proporção no CSS (`aspect-ratio`). */
export const PROPORCAO_NO_CSS: Record<ProporcaoDoCarrossel, string> = { '1:1': '1 / 1', '4:5': '4 / 5' };
/** A proporção em palavras: "4:5, em pé", "1:1, quadradas". */
export const PROPORCAO_EM_PALAVRAS: Record<ProporcaoDoCarrossel, string> = { '1:1': '1:1, quadradas', '4:5': '4:5, em pé' };

/** O post é um carrossel (PC7): `media: 'carrossel'`. */
export const ehCarrossel = (p: Pick<PostResponse, 'media'>): boolean => p.media === 'carrossel';

/** A proporção pela primeira foto, como o servidor: em pé, 4:5; quadrada ou deitada, 1:1. */
export function proporcaoDaPrimeira(largura: number, altura: number): ProporcaoDoCarrossel {
  return altura > largura ? '4:5' : '1:1';
}

/** A proporção que vale no post: a que o servidor gravou; sem ela (resposta antiga), a da primeira foto; senão, 1:1. */
export function proporcaoDoPost(post: Pick<PostResponse, 'carousel_aspect'>, primeira: Pick<BrandPhoto, 'width' | 'height'> | null): ProporcaoDoCarrossel {
  if (post.carousel_aspect === '4:5' || post.carousel_aspect === '1:1') return post.carousel_aspect;
  return primeira ? proporcaoDaPrimeira(primeira.width, primeira.height) : '1:1';
}

/**
 * De que lado a foto sobra na proporção do carrossel: `lados` (mais larga: o quadro anda para a esquerda e a direita),
 * `cima` (mais alta: anda para cima e para baixo) ou nulo (já está na proporção, com a folga de 0,1% do servidor).
 */
export function sobraNoCarrossel(largura: number, altura: number, proporcao: ProporcaoDoCarrossel): 'lados' | 'cima' | null {
  if (!(largura > 0) || !(altura > 0)) return null;
  const alvo = MEDIDAS[proporcao].largura / MEDIDAS[proporcao].altura;
  const atual = largura / altura;
  if (Math.abs(atual - alvo) <= alvo * 0.001) return null;
  return atual > alvo ? 'lados' : 'cima';
}

/**
 * O quadro do recorte sobre a foto inteira, em porcentagem (a mesma conta de `areaNaProporcao` no servidor): a mais larga
 * perde dos lados, com a altura inteira; a mais alta perde em cima e embaixo, com a largura inteira. Nulo quando ela já
 * está na proporção.
 */
export function quadroNoCarrossel(largura: number, altura: number, proporcao: ProporcaoDoCarrossel, pos: number): { top: number; left: number; width: number; height: number } | null {
  const sobra = sobraNoCarrossel(largura, altura, proporcao);
  if (!sobra) return null;
  const p = Math.min(100, Math.max(0, Number.isFinite(pos) ? pos : 50));
  const m = MEDIDAS[proporcao];
  if (sobra === 'lados') {
    const w = Math.min(100, ((altura * m.largura) / m.altura / largura) * 100);
    return { top: 0, left: ((100 - w) * p) / 100, width: w, height: 100 };
  }
  const h = Math.min(100, ((largura * m.altura) / m.largura / altura) * 100);
  return { top: ((100 - h) * p) / 100, left: 0, width: 100, height: h };
}

/** Onde a foto fica na caixa da proporção (`object-position`), na prévia do Instagram. */
export function posicaoNoCarrossel(sobra: 'lados' | 'cima' | null, pos: number | null): string {
  const p = Math.min(100, Math.max(0, pos ?? 50));
  return sobra === 'lados' ? `${p}% 50%` : `50% ${p}%`;
}

// ---- o novo post: a escolha e a ordem ------------------------------------------------------------------------------

/** Uma foto escolhida no novo post: a foto das Fotos e a posição do recorte (de 0 a 100; 50 = o centro). */
export type FotoEscolhida = { id: string; recorte: number };

/** Tocar numa foto da grade: entra no fim (até 10) ou sai, se já estava. */
export function alternarNoCarrossel(lista: readonly FotoEscolhida[], id: string): FotoEscolhida[] {
  if (lista.some((x) => x.id === id)) return lista.filter((x) => x.id !== id);
  if (lista.length >= MAXIMO_DO_CARROSSEL) return [...lista];
  return [...lista, { id, recorte: 50 }];
}

/** Subir (-1) ou descer (+1) a foto de lugar; fora da lista, nada muda. */
export function moverNoCarrossel(lista: readonly FotoEscolhida[], id: string, sentido: -1 | 1): FotoEscolhida[] {
  const de = lista.findIndex((x) => x.id === id);
  const para = de + sentido;
  if (de < 0 || para < 0 || para >= lista.length) return [...lista];
  const nova = [...lista];
  [nova[de], nova[para]] = [nova[para]!, nova[de]!];
  return nova;
}

/** A posição do recorte de uma foto. */
export function recortarNoCarrossel(lista: readonly FotoEscolhida[], id: string, recorte: number): FotoEscolhida[] {
  return lista.map((x) => (x.id === id ? { ...x, recorte: Math.min(100, Math.max(0, recorte)) } : x));
}

/** O que a tela confere antes de mandar: de 2 a 10 fotos. O servidor confere de novo. */
export function erroDoCarrossel(quantas: number): string | null {
  if (quantas < MINIMO_DO_CARROSSEL) return quantas === 1 ? 'Escolha pelo menos mais uma foto: o carrossel leva de 2 a 10.' : 'Escolha de 2 a 10 fotos para o carrossel.';
  if (quantas > MAXIMO_DO_CARROSSEL) return 'O carrossel leva até 10 fotos: tire as que passarem.';
  return null;
}

/**
 * As fotos no pedido (`items`), na ordem: a posição do recorte só com o Instagram no post e só na foto fora da proporção
 * da primeira (sem o Instagram, a Página leva as fotos inteiras, e o servidor não recorta nada).
 */
export function itensNoPedido(lista: readonly FotoEscolhida[], fotos: readonly Pick<BrandPhoto, 'id' | 'width' | 'height'>[], comInstagram: boolean): CreatePostItem[] {
  const porId = new Map(fotos.map((f) => [f.id, f]));
  const primeira = porId.get(lista[0]?.id ?? '');
  const proporcao = primeira ? proporcaoDaPrimeira(primeira.width, primeira.height) : '1:1';
  return lista.map((x) => {
    const f = porId.get(x.id);
    const recorta = comInstagram && f !== undefined && sobraNoCarrossel(f.width, f.height, proporcao) !== null;
    return recorta ? { photo_id: x.id, crop_pos: Math.round(x.recorte) } : { photo_id: x.id };
  });
}

/** O campo de cada recusa do servidor no novo post em carrossel. */
export type CampoDoCarrossel = { campo: 'midia' | 'carrossel' | 'canais' } | { item: number };

/**
 * Para onde vai a recusa do servidor no carrossel (PC7, parte 1): a foto de um lugar (`items.<n>.photo_id`: a repetida,
 * a de fora da marca, o vídeo) vai à foto daquele lugar; o 400 da quantidade e o que é do carrossel inteiro, ao campo das
 * fotos; a função desligada e o Story, à escolha do que o post leva; o pacote, aos canais. Nulo: as recusas de sempre (a
 * hora, o texto, o canal), pelo `campoDaRecusa`.
 */
export function campoDaRecusaDoCarrossel(p: Pick<Problema, 'status' | 'code' | 'errors'>): CampoDoCarrossel | null {
  const caminho = p.errors?.[0]?.path ?? '';
  const partes = caminho.split('.');
  if (partes[0] === 'items' && partes.length >= 2) {
    const n = Number(partes[1]);
    if (Number.isInteger(n) && n >= 0 && n < MAXIMO_DO_CARROSSEL) return { item: n };
  }
  if (p.code === 'funcao-desligada' || p.code === 'carrossel-sem-story') return { campo: 'midia' };
  if (p.code === 'carrossel-sem-pacote') return { campo: 'canais' };
  if (['foto-ou-carrossel', 'recorte-por-foto', 'capa-so-no-video', 'foto-repetida', 'foto-fora-da-marca', 'carrossel-so-de-fotos'].includes(p.code)) return { campo: 'carrossel' };
  if (p.status === 400 && caminho === 'items') return { campo: 'carrossel' };
  return null;
}

// ---- o carrossel feito: a Agenda, a gaveta e Aprovações ------------------------------------------------------------

/** "Carrossel · 4 fotos": a contagem no cartão, na gaveta e em Aprovações. */
export function contagemDoCarrossel(n: number): string {
  return `Carrossel · ${n.toLocaleString('pt-BR')} ${n === 1 ? 'foto' : 'fotos'}`;
}

/** Uma foto do carrossel como a tela mostra: a do lugar, a das Fotos (nula se não pôde ser lida) e se foi apagada. */
export type FotoNoCarrossel = { chave: string; posicao: number; foto: BrandPhoto | null; recorte: number | null; apagada: boolean };

/**
 * As fotos de um carrossel feito, na ordem, a partir dos `items` do post e da lista das Fotos. `apagada`: a foto saiu das
 * Fotos depois do pedido (o servidor manda o id nulo, e o post não sai).
 */
export function fotosDoCarrossel(post: Pick<PostResponse, 'items'>, fotos: ReadonlyMap<string, BrandPhoto> | undefined): FotoNoCarrossel[] {
  return [...(post.items ?? [])]
    .sort((a, b) => a.position - b.position)
    .map((i) => ({
      chave: i.photo_id ? `${i.position}-${i.photo_id}` : `${i.position}-apagada`,
      posicao: i.position,
      foto: i.photo_id ? (fotos?.get(i.photo_id) ?? null) : null,
      recorte: i.crop_pos,
      apagada: i.photo_id === null,
    }));
}

/** As fotos escolhidas no novo post, como a prévia as mostra. */
export function fotosDoNovo(lista: readonly FotoEscolhida[], fotos: readonly BrandPhoto[], comInstagram: boolean): FotoNoCarrossel[] {
  const porId = new Map(fotos.map((f) => [f.id, f]));
  return lista.map((x, n) => ({ chave: x.id, posicao: n + 1, foto: porId.get(x.id) ?? null, recorte: comInstagram ? x.recorte : null, apagada: false }));
}

/** A frase de uma foto que não aparece: apagada nas Fotos (o post não sai) ou só não pôde ser mostrada aqui. */
export function fotoQueFalta(f: Pick<FotoNoCarrossel, 'posicao' | 'apagada'>): string {
  return f.apagada ? `A foto ${f.posicao} foi apagada nas Fotos: o carrossel não sai.` : `A foto ${f.posicao} não pôde ser mostrada aqui.`;
}

/** O nome de uma foto do carrossel: "Foto 1 · a capa: Smash duplo". */
export function nomeDaFoto(f: Pick<FotoNoCarrossel, 'posicao' | 'foto'>): string {
  const produto = f.foto ? (f.foto.product ?? 'sem produto') : null;
  return `Foto ${f.posicao}${f.posicao === 1 ? ' · a capa' : ''}${produto ? `: ${produto}` : ''}`;
}

/** O que a nota do Instagram diz do carrossel: a proporção da primeira e o recorte de cada foto. */
export function notaDoInstagram(proporcao: ProporcaoDoCarrossel, n: number, comPagina: boolean): string {
  return `No Instagram, ${n > 1 ? `as ${n.toLocaleString('pt-BR')} fotos saem` : 'a foto sai'} em ${PROPORCAO_EM_PALAVRAS[proporcao]}, como a primeira: cada uma no recorte escolhido.${comPagina ? ' Na Página, as fotos vão inteiras.' : ''}`;
}

/** O que a nota da Página diz do carrossel. */
export const NOTA_DA_PAGINA = 'Na Página, as fotos vão inteiras, num post só, na ordem do carrossel.';

/** O fato do carrossel na gaveta do post: "4 fotos; no Instagram, todas em 4:5, em pé; na Página, inteiras". */
export function fatoDoCarrossel(n: number, proporcao: ProporcaoDoCarrossel, canais: readonly string[]): string {
  const partes = [`${n.toLocaleString('pt-BR')} ${n === 1 ? 'foto' : 'fotos'}`];
  if (canais.includes('instagram')) partes.push(`no Instagram, todas em ${PROPORCAO_EM_PALAVRAS[proporcao]}, como a primeira`);
  if (canais.includes('facebook')) partes.push('na Página, inteiras');
  return partes.join('; ');
}

/** A dica da ordem no novo post: a proporção da primeira no Instagram e as fotos inteiras na Página. */
export function dicaDaOrdem(proporcao: ProporcaoDoCarrossel | null, comInstagram: boolean, comPagina: boolean, quantas: number): string {
  const falta = quantas === 1 ? ' Escolha pelo menos mais uma.' : '';
  if (comInstagram && proporcao) {
    return `A primeira é a capa. No Instagram, todas saem em ${PROPORCAO_EM_PALAVRAS[proporcao]}, como a primeira: mova o quadro da que não couber.${comPagina ? ' Na Página, as fotos vão inteiras.' : ''}${falta}`;
  }
  if (comPagina) return `A primeira é a capa. Na Página, as fotos vão inteiras, nesta ordem.${falta}`;
  return `A primeira é a capa. Escolha onde sai: no Instagram, todas saem na proporção da primeira; na Página, inteiras.${falta}`;
}

/** O que a escolha "Carrossel" diz quando o servidor recusou por a função estar desligada (409 `funcao-desligada`). */
export const CARROSSEL_DESLIGADO = 'O carrossel está desligado para esta empresa: quem liga é a Liame, a pedido do dono.';

/** A dica de cada canal do Liame no novo post em carrossel: a proporção da primeira no Instagram; inteiras na Página. */
export function dicaDoCanalNoCarrossel(canal: string, proporcao: ProporcaoDoCarrossel | null): string {
  if (canal === 'instagram') return proporcao ? `No carrossel, todas em ${PROPORCAO_EM_PALAVRAS[proporcao]}, como a primeira.` : 'No carrossel, todas na proporção da primeira foto.';
  return 'No carrossel, as fotos vão inteiras, num post só.';
}

/** O rótulo de uma foto na grade do novo post: o produto, a descrição e o lugar no carrossel, se ela já entrou. */
export function rotuloNaGrade(f: Pick<BrandPhoto, 'product' | 'description'>, lugar: number): string {
  return `${f.product ?? 'Sem produto'}${f.description ? `: ${f.description}` : ''}${lugar > 0 ? `, foto ${lugar} do carrossel` : ''}`;
}
