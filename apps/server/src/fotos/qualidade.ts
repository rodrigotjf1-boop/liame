import { BRAND_PHOTO_LIMITS, BRAND_PHOTO_QUALITY } from '@liame/contracts';
import { distanciaDoMapa, distanciaDoPhash } from '../conteudo/imagens.js';
import { LIMIAR_DO_REPETIDO_MAPA, LIMIAR_DO_REPETIDO_PHASH } from '../conteudo/raio-x-imagens.js';
import { DIAS_SEM_REPETIR_FOTO, diasEntre } from '../conteudo/regras.js';

// A biblioteca de Fotos por código (plano de conteúdo, PC3, parte 1; `plano-conteudo.md` §6.1 e §12.6; D-PC-37): a luz,
// a nitidez e o tamanho de cada foto, a foto quase igual, o descanso dos 21 dias da R4 com o grupo das quase iguais e a
// regra do "foi bem / foi mal". Contas puras, sem banco, sem rede e sem IA; o worker (`worker/qualidade-das-fotos`), a
// rota de Fotos, o Estrategista, as peças da semana e os testes usam as mesmas.
//
// OS LIMIARES (a medida de 30/11/2026, `plano-conteudo.md` §12.6). Quatro cenas de hamburgueria desenhadas pelo sharp (o
// lanche no fundo escuro, a batata no fundo claro, a fachada e a arte com a faixa), com o grão de um sensor somado, na
// cópia que o Liame guarda (o lado maior em 2.048 px, JPEG 85), medidas como o servidor mede (a largura reduzida a
// 1.080 px, em cinza). Nada do Instagram nem de cliente; nada gerado por IA.
//   - A luz: a foto escura é a em que nem a parte mais clara (os 5% de pixels mais claros) chega a 40 de 100. Na
//     exposição certa e meio ponto abaixo, as quatro cenas ficam de 51,4 a 99,6; três pontos abaixo, de 22,4 a 38,8. No
//     meio, depende da cena, como no olho: o lanche no fundo escuro (o jeito da marca do piloto) passa a escura com um
//     ponto e meio abaixo (37,3), e a batata no fundo claro só com três (38,8). A média, que a tela mostra, não decide:
//     o lanche no fundo escuro bem exposto tem a média de 21,4, abaixo da batata clara com dois pontos a menos (49,0).
//   - A nitidez: a medida do "efeito do desfoque" (Crété-Roffet e outros, 2007): a imagem borrada de novo por uma média
//     de 9 pixels perde pouca variação quando já estava borrada e muita quando estava nítida; a nitidez é 1 menos o
//     desfoque (de 0 a 1). Nítida, de 0,782 a 0,818; com o desfoque gaussiano de até 1,5 px na cópia (menos de 1 px no
//     celular), de 0,635 a 0,778; com 3 px ou mais, de 0,185 a 0,464; tremida na horizontal por 17 px ou mais, de 0,205
//     a 0,434. O mínimo, 0,55, fica no meio do vão entre as duas (0,464 e 0,635). A foto sem bordas (uma cor só, um
//     fundo liso) não tem como ser medida (a variação média abaixo de 0,1 por pixel): fica sem o aviso.
//   - O tamanho: a largura da cópia abaixo da que o Instagram usa (1.080 px), a regra que Fotos já tem (ADR-021; ERR-152:
//     pela largura, nunca pelo lado menor). Não é medida em imagem: é a régua da rede.
//   - O vídeo: a conta lê a capa (um quadro do vídeo que a tela tira). A luz vale; a nitidez não (o quadro de um vídeo
//     tem o borrão do movimento, que é do vídeo), e o tamanho também não (o vídeo vai como a loja gravou: a regra de
//     Fotos já não avisa a nitidez do vídeo).
//   - O quase igual: a régua da PC2 para "a mesma imagem de novo" (o pHash até 4 bits e o mapa de cores até 1,5,
//     §12.5), pela mesma redução da imagem. Na medida, ela pega a mesma foto salva de novo, a reduzida a 1.080 px e a do
//     WhatsApp (640 px) nas três cenas, e às vezes o recorte de 3% e a foto seguinte da rajada (deslocada 2%); não pega a
//     foto clareada, girada, espelhada nem o recorte de 8%; e nunca juntou duas fotos diferentes (o outro lanche, a
//     outra batata, a arte com a faixa de outra cor).

/** A largura em que a luz e a nitidez são medidas: a que o Instagram usa para mostrar a foto. */
export const LARGURA_DA_ANALISE = BRAND_PHOTO_LIMITS.instagramWidth;
/** A foto escura: nem a parte mais clara dela (os 5% de pixels mais claros) chega a isto, de 100 (a régua do contrato). */
export const LIMIAR_DA_PARTE_CLARA = BRAND_PHOTO_QUALITY.lightHighMin;
/** A parte clara: o nível que só os 5% de pixels mais claros passam. */
export const PARTE_CLARA = 0.95;
/** A foto tremida: a nitidez abaixo disto (de 0 a 1; a régua do contrato). */
export const NITIDEZ_MINIMA = BRAND_PHOTO_QUALITY.sharpnessMin;
/** A função que liga a biblioteca por código: a do plano de conteúdo (a mesma `FLAG_DO_PLANO_DE_CONTEUDO`; o teste confere). */
export const FLAG_DA_BIBLIOTECA = 'plano_conteudo';
/** Abaixo desta variação média por pixel (de 255), a foto não tem bordas para medir a nitidez. */
export const VARIACAO_MINIMA = 0.1;
/** O raio da média que borra de novo (9 pixels: o do artigo). */
const RAIO_DA_MEDIA = 4;

/** Os avisos da qualidade, na ordem da tela. A lista pode crescer (V23). */
export const AVISOS_DA_QUALIDADE = ['escura', 'tremida', 'pequena'] as const;
export type AvisoDaQualidade = (typeof AVISOS_DA_QUALIDADE)[number];

export type Luz = {
  /** A luz média, de 0 a 100 (a que a tela mostra). */
  media: number;
  /** A parte mais clara: o nível que só os 5% de pixels mais claros passam, de 0 a 100 (a que decide). */
  clara: number;
};

const em100 = (v: number): number => Math.round((v * 1000) / 255) / 10;

/** A luz da imagem em cinza (um byte por pixel); nula sem pixels. */
export function luzDoCinza(cinza: Uint8Array): Luz | null {
  const n = cinza.length;
  if (!n) return null;
  const histograma = new Array<number>(256).fill(0);
  let soma = 0;
  for (let i = 0; i < n; i++) {
    const v = cinza[i]!;
    histograma[v]! += 1;
    soma += v;
  }
  let acumulado = 0;
  let clara = 255;
  for (let v = 0; v < 256; v++) {
    acumulado += histograma[v]!;
    if (acumulado >= n * PARTE_CLARA) {
      clara = v;
      break;
    }
  }
  return { media: em100(soma / n), clara: em100(clara) };
}

/** A média de `2 × RAIO + 1` pixels em linha (na horizontal ou na vertical), com a janela cortada na borda. */
function borrar(cinza: Uint8Array, largura: number, altura: number, vertical: boolean): Float32Array {
  const saida = new Float32Array(largura * altura);
  const linhas = vertical ? largura : altura;
  const tamanho = vertical ? altura : largura;
  const passo = vertical ? largura : 1;
  const salto = vertical ? 1 : largura;
  const somas = new Float64Array(tamanho + 1);
  for (let l = 0; l < linhas; l++) {
    const inicio = l * salto;
    for (let k = 0; k < tamanho; k++) somas[k + 1] = somas[k]! + cinza[inicio + k * passo]!;
    for (let k = 0; k < tamanho; k++) {
      const de = Math.max(0, k - RAIO_DA_MEDIA);
      const ate = Math.min(tamanho - 1, k + RAIO_DA_MEDIA);
      saida[inicio + k * passo] = (somas[ate + 1]! - somas[de]!) / (ate - de + 1);
    }
  }
  return saida;
}

/**
 * A nitidez da imagem em cinza (`largura` × `altura`, um byte por pixel), de 0 a 1: 1 menos o desfoque medido na
 * vertical e na horizontal (o pior dos dois). Nula sem bordas para medir (a imagem lisa) ou pequena demais.
 */
export function nitidezDoCinza(cinza: Uint8Array, largura: number, altura: number): number | null {
  if (largura < 3 || altura < 3 || cinza.length !== largura * altura) return null;
  let variacao = 0;
  let pior = 0;
  for (const vertical of [true, false]) {
    const borrada = borrar(cinza, largura, altura, vertical);
    const vizinho = vertical ? largura : 1;
    let somaDaFoto = 0;
    let somaQueSome = 0;
    for (let y = 1; y < altura; y++) {
      for (let x = 1; x < largura; x++) {
        const i = y * largura + x;
        const daFoto = Math.abs(cinza[i]! - cinza[i - vizinho]!);
        const daBorrada = Math.abs(borrada[i]! - borrada[i - vizinho]!);
        somaDaFoto += daFoto;
        somaQueSome += Math.max(0, daFoto - daBorrada);
      }
    }
    variacao += somaDaFoto;
    if (somaDaFoto > 0) pior = Math.max(pior, (somaDaFoto - somaQueSome) / somaDaFoto);
  }
  if (variacao / (2 * (largura - 1) * (altura - 1)) < VARIACAO_MINIMA) return null;
  return Math.round((1 - pior) * 1000) / 1000;
}

/** Os avisos da qualidade de uma mídia (sem a correção da pessoa: quem chama tira os avisos da foto marcada "está boa"). */
export function avisosDaQualidade(a: { clara: number | null; nitidez: number | null; largura: number; video: boolean }): AvisoDaQualidade[] {
  const avisos: AvisoDaQualidade[] = [];
  if (a.clara !== null && a.clara < LIMIAR_DA_PARTE_CLARA) avisos.push('escura');
  if (!a.video && a.nitidez !== null && a.nitidez < NITIDEZ_MINIMA) avisos.push('tremida');
  if (!a.video && a.largura < BRAND_PHOTO_LIMITS.instagramWidth) avisos.push('pequena');
  return avisos;
}

// ---------------------------------------------------------------- o quase igual

/**
 * Os pedaços do pHash para o banco achar as candidatas (o índice GIN): o pHash de 64 bits em 5 pedaços (13, 13, 13, 13
 * e 12 bits). Duas imagens com até 4 bits de diferença têm ao menos um pedaço igual (5 pedaços, 4 bits trocados), então
 * a quase igual nunca fica de fora da procura; o banco só devolve as que dividem um pedaço, e a conta inteira (o pHash e
 * o mapa) decide. Cada pedaço leva o lugar dele (`lugar × 8.192 + valor`): o mesmo valor em outro lugar não é candidato.
 */
export const PEDACOS_DO_PHASH = LIMIAR_DO_REPETIDO_PHASH + 1;
const BITS_DOS_PEDACOS = [13, 13, 13, 13, 12] as const;

export function pedacosDoPhash(phash: string): number[] | null {
  if (typeof phash !== 'string' || phash.length !== 16) return null;
  let bits: bigint;
  try {
    bits = BigInt(`0x${phash}`);
  } catch {
    return null;
  }
  const pedacos: number[] = [];
  let resto = 64;
  BITS_DOS_PEDACOS.forEach((n, lugar) => {
    resto -= n;
    const valor = Number((bits >> BigInt(resto)) & ((1n << BigInt(n)) - 1n));
    pedacos.push(lugar * 8192 + valor);
  });
  return pedacos;
}

/** A lista em texto do Postgres (`{1,2,3}`), para ir num parâmetro só (V16: a lista do Drizzle vira vários). */
export const listaDoPostgres = (valores: readonly number[]): string => `{${valores.map((v) => String(Math.trunc(v))).join(',')}}`;

/**
 * As duas imagens são quase iguais pela régua da PC2 (o pHash até 4 bits e o mapa de cores até 1,5)? Devolve as
 * distâncias, ou nulo quando não são.
 */
export function quaseIguais(a: { phash: string; layout: string }, b: { phash: string; layout: string }): { phash: number; mapa: number } | null {
  const phash = distanciaDoPhash(a.phash, b.phash);
  if (phash > LIMIAR_DO_REPETIDO_PHASH) return null;
  const mapa = distanciaDoMapa(a.layout, b.layout);
  if (mapa > LIMIAR_DO_REPETIDO_MAPA) return null;
  return { phash, mapa: Math.round(mapa * 100) / 100 };
}

/**
 * Os grupos das quase iguais: quem é quase igual a quem, juntado (a quase igual da quase igual entra no mesmo grupo).
 * Devolve o grupo de cada foto que tem par; o grupo é o menor id do grupo (o uuidv7 da foto mais antiga). O par que a
 * pessoa marcou "não é igual" não entra (quem chama tira antes).
 */
export function gruposDasQuaseIguais(pares: ReadonlyArray<readonly [string, string]>): Map<string, string> {
  const pai = new Map<string, string>();
  const raiz = (x: string): string => {
    let r = x;
    while (pai.get(r) !== r) r = pai.get(r)!;
    let y = x;
    while (pai.get(y) !== r) {
      const proximo = pai.get(y)!;
      pai.set(y, r);
      y = proximo;
    }
    return r;
  };
  for (const [a, b] of pares) {
    if (!pai.has(a)) pai.set(a, a);
    if (!pai.has(b)) pai.set(b, b);
    const ra = raiz(a);
    const rb = raiz(b);
    if (ra !== rb) {
      if (ra < rb) pai.set(rb, ra);
      else pai.set(ra, rb);
    }
  }
  const grupos = new Map<string, string>();
  for (const id of pai.keys()) grupos.set(id, raiz(id));
  return grupos;
}

/**
 * Uma foto de cada grupo de quase iguais, na ordem da lista (o carrossel não leva duas quase iguais): a que é do grupo de
 * uma já escolhida (`jaUsados`, ou uma anterior da lista) fica de fora; a sem grupo sempre entra.
 */
export function umaPorGrupo<T extends { grupo: string | null }>(lista: readonly T[], jaUsados: Iterable<string>): T[] {
  const usados = new Set(jaUsados);
  return lista.filter((f) => {
    if (!f.grupo) return true;
    if (usados.has(f.grupo)) return false;
    usados.add(f.grupo);
    return true;
  });
}

// ---------------------------------------------------------------- o descanso (a R4 com o grupo)

/**
 * O dia em que a foto pode voltar a um post pela R4: 21 dias depois do último uso dela ou de uma quase igual do grupo
 * (o mais tarde, também o agendado). Nulo quando ela já pode (nenhum uso, ou o dia já chegou).
 */
export function voltaEm(ultimoDoGrupo: string | null, hoje: string): string | null {
  if (!ultimoDoGrupo) return null;
  const dia = new Date(Date.parse(`${ultimoDoGrupo}T12:00:00Z`) + DIAS_SEM_REPETIR_FOTO * 86_400_000).toISOString().slice(0, 10);
  return diasEntre(hoje, dia) > 0 ? dia : null;
}

// ---------------------------------------------------------------- a escolha automática do plano (PC3, parte 2)

/** Por que a escolha automática do plano deixa a foto de lado: um aviso da qualidade em aberto, ou ela foi mal. */
export const MOTIVOS_DE_LADO = ['aviso', 'foi_mal'] as const;
export type MotivoDeLado = (typeof MOTIVOS_DE_LADO)[number];

/**
 * Os motivos de a escolha automática do plano de conteúdo deixar a foto de lado (D-PC-37, segunda metade; §6.1). Vale
 * para o Estrategista do calendário, para a troca de foto do ajuste do plano (PC8) e para a escolha das peças da semana
 * (a substituta e as fotos a mais do carrossel, PC6). A pessoa pode escolher a foto mesmo assim (o "Novo post", "Marcar a
 * foto que chegou", "A produzir"): o plano só não a escolhe sozinho.
 *   - `aviso`: um aviso da qualidade em aberto (escura, tremida ou pequena para o Instagram), sem a marca "a foto está boa".
 *     Só com a análise feita (`analisada`): a foto ainda sem análise (na fila, a que falhou, o vídeo sem capa) entra na
 *     escolha, como entrava antes da PC3. A análise é o que acende os avisos no plano: sem ela, a foto está "a conferir", e
 *     a biblioteca de uma marca que ainda não foi analisada (a que acabou de ligar o plano, com as fotos antigas na fila de
 *     10 em 10 minutos) dá ao plano a mesma lista de antes, letra por letra; o tamanho sozinho é a régua de Fotos de antes
 *     (ADR-021), que sempre avisou e nunca tirou a foto do plano. A quase igual NÃO conta aqui: ela já descansa junto com a
 *     outra pela R4 (o grupo), e não é um defeito da foto.
 *   - `foi_mal`: a última medida decidida dela num post do plano ficou abaixo da conta (`comoFoi`). A §6.1 diz "a que foi
 *     bem pode voltar depois de um tempo; a que foi mal fica de lado": só a que foi bem ganha prazo (os 21 dias da R4).
 *     Então a que foi mal fica de lado SEM prazo, até a própria pessoa a trazer de volta: escolhendo-a (num post feito à
 *     mão, ou ligando-a a um item do plano) e ela saindo de novo com a medida decidida na média ou acima, quando a última
 *     medida deixa de ser "abaixo". O tempo sozinho não traz de volta, e "a foto está boa" também não (é a correção da
 *     qualidade, não do resultado). O veredito é o da própria foto (o que a tela mostra): a quase igual dela não herda.
 */
export function motivosDeLado(f: { analisada: boolean; avisos: readonly string[]; marcadaBoa: boolean; veredito: string | null }): MotivoDeLado[] {
  const motivos: MotivoDeLado[] = [];
  const qualidade = new Set<string>(AVISOS_DA_QUALIDADE);
  if (f.analisada && !f.marcadaBoa && f.avisos.some((a) => qualidade.has(a))) motivos.push('aviso');
  if (f.veredito === 'mal') motivos.push('foi_mal');
  return motivos;
}

// ---------------------------------------------------------------- foi bem / foi mal

/** O resultado de um uso: o selo da medida da PC8 (`acima`, `na_media`, `abaixo`, `sem_media`, `sem_numero`, `esperando`) ou nulo sem medida. */
export type UsoMedido = { dia: string; resultado: string | null };

/**
 * Como a foto foi (§6.1: "a que foi bem pode voltar depois de um tempo; a que foi mal fica de lado"): pela última vez
 * em que ela saiu com a medida do plano decidida, de acima ou abaixo da conta. `bem`: a última ficou acima da conta
 * (20% ou mais, D-PC-27); `mal`: abaixo; nulo nas outras (na média, sem a base, sem número, medindo ou sem medida: nada
 * a dizer). Um uso fora do plano (o post feito à mão) não tem medida e não conta.
 */
export function comoFoi(usos: readonly UsoMedido[]): 'bem' | 'mal' | null {
  const medidos = usos.filter((u) => u.resultado === 'acima' || u.resultado === 'abaixo' || u.resultado === 'na_media').sort((a, b) => b.dia.localeCompare(a.dia));
  const ultimo = medidos[0];
  if (!ultimo) return null;
  if (ultimo.resultado === 'acima') return 'bem';
  if (ultimo.resultado === 'abaixo') return 'mal';
  return null;
}
