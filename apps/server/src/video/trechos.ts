import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BRAND_VIDEO_SEGMENTS } from '@liame/contracts';
import { type ChamadaDoFf, chamarPeloRemotion, filtroDaImagem, type Sondagem, sondarVideo, VideoQueNaoReduz } from './redutor.js';

// Os trechos de cada vídeo de Fotos (plano de conteúdo, PC3, parte 4; `docs/plano-conteudo.md` §6.1 e §12.7; P48, estado
// `fotos-video`), pela troca de cena e pela força do som, sem IA. O ffmpeg que vem com o Remotion, no serviço
// `liame-render` (o mesmo da cópia do Instagram e dos quadros dos cortes), lê o vídeo duas vezes:
//   - a imagem: girada como aparece, nas cores do SDR, reduzida ao lado menor de 320 px e a 5 quadros por segundo, em
//     YUV 4:2:0 cru pela saída padrão. Aqui, quadro a quadro, a nota da troca de cena (a conta do filtro `scdet` do
//     FFmpeg, refeita nos três planos), a nota da cor (o histograma) e a parte da imagem que mudou (o movimento). Na mesma
//     leitura, a miniatura de cada segundo, numa pasta temporária (a de cada trecho sai dali);
//   - o som: em PCM mono de 24 kHz pela saída padrão; aqui, a energia de cada janela de 100 ms.
// Por que a conta é feita aqui e não pelos filtros: o ffmpeg do Remotion vem compilado com uma lista curta de filtros
// (`--disable-filters`): `scdet`, `ebur128`, `select`, `showinfo`, `astats`, `volumedetect` e `fps` não existem nele
// (conferido em 30/11/2026, §12.7); `scale`, `format`, `split`, `zscale` e `aresample` sim. A regra dos trechos
// (`trechosDasMedidas`) é pura; os limiares estão aqui, com o porquê, e a medida em vídeos gerados está no §12.7.

/** Quantos quadros por segundo a análise lê (poucos: a VPS tem 2 núcleos; a troca fica no meio de dois, a até 0,1 s). */
export const QUADROS_POR_SEGUNDO = 5;
/** O lado menor da cópia que a análise lê (a imagem maior não muda a troca de cena; o menor não sobe). */
export const LADO_MENOR_DA_ANALISE = 320;
/**
 * A nota da troca de cena (de 0 a 100) a partir da qual há um corte: a do `scdet` (o padrão dele é 10). Medida em vídeos
 * gerados (§12.7): nas trocas, de 10,7 a 33,7 (com a câmera parada ou devagar); sem troca, até 0,34, com a câmera andando
 * até 200 px/s. Ela não vê a troca que acontece com a câmera andando rápido (a diferença já era alta antes: 3,0): para
 * essa, a nota da cor.
 */
export const LIMIAR_DA_CENA = 10;
/**
 * A nota da cor (de 0 a 100): o quanto as cores dos dois quadros (o histograma dos três planos) são diferentes. A câmera
 * andando pela mesma cena muda pouco as cores; a troca para outra cena, muito. A partir dela, também há um corte. Medida
 * em vídeos gerados (§12.7): nas trocas de cor, de 30,6 a 100 (a câmera rápida para uma cor: 91,5); sem troca, até 3,2;
 * a troca para a mesma cor de fundo fica baixa (8,1), e essa o `scdet` pega (20,1).
 */
export const LIMIAR_DA_COR = 25;
/** As faixas do histograma: 32 na luz e 16 em cada cor. */
const FAIXAS_DA_LUZ = 32;
const FAIXAS_DA_COR = 16;
/** A força do som é medida no miolo do trecho: sem 0,2 s de cada ponta (o corte fica no meio de dois quadros, a até 0,1 s). */
export const PONTA_DO_SOM_MS = 200;
/** A diferença de luz (de 0 a 255) a partir da qual um pixel conta como mudado no movimento (acima do ruído da câmera). */
export const LIMIAR_DO_PIXEL = 10;
/** O trecho mais curto: o corte mais fraco em volta de um trecho menor sai, e ele se junta ao vizinho. */
export const TRECHO_MINIMO_MS = BRAND_VIDEO_SEGMENTS.minMs;
/** O trecho mais longo: o longo se divide em partes iguais de até 10 s, cada corte puxado para a maior mudança a até 1 s. */
export const TRECHO_MAXIMO_MS = BRAND_VIDEO_SEGMENTS.maxMs;
/** A parte ideal da divisão do trecho longo (com o corte puxado até 1 s para cada lado, nenhuma passa dos 12 s). */
export const PARTE_DA_DIVISAO_MS = 10_000;
export const FOLGA_DA_DIVISAO_MS = 1_000;
/** Quantos trechos um vídeo tem no máximo (o de 15 minutos com troca a cada segundo fica com os 100 cortes mais fortes). */
export const TRECHOS_MAXIMOS = BRAND_VIDEO_SEGMENTS.max;
/** "Mais movimento": a parte da imagem que muda a cada 0,2 s, na média do trecho, de 0 a 100. Abaixo, "Calmo". */
export const MOVIMENTO_FORTE = BRAND_VIDEO_SEGMENTS.motionStrong;
/**
 * A força do som do trecho, em dBFS (a média da energia no trecho; no meio do espectro, perto do LUFS do `ebur128`: o seno
 * de 1 kHz dá o mesmo número). Abaixo de -60 dB (o ruído de fundo padrão do `silencedetect`): sem som. A partir de -23 (o
 * volume de referência da EBU R128): forte. O médio começa em -40 (perto do meio do caminho entre os dois).
 */
export const SOM_SILENCIO_DB = -60;
export const SOM_MEDIO_DB = -40;
export const SOM_FORTE_DB = -23;
/** A janela da força do som e a taxa do PCM lido. */
export const JANELA_DO_SOM_MS = 100;
export const TAXA_DO_SOM = 24_000;
/** A miniatura de cada trecho: um quadro do meio dele, pequeno, em JPEG. */
export const LADO_MAIOR_DA_MINIATURA = 240;
/** Os prazos do ffmpeg: a imagem (com as miniaturas) de um vídeo de 15 minutos e o som. */
const TEMPO_DA_IMAGEM_MS = 15 * 60_000;
const TEMPO_DO_SOM_MS = 5 * 60_000;
/** O teto dos quadros lidos (o vídeo de 15 minutos tem 4.500; a folga cobre a duração que o arquivo não disse direito). */
const QUADROS_MAXIMOS_LIDOS = 6_000;

export type SomDoTrecho = 'forte' | 'medio' | 'baixo' | 'sem_som';
/** Como o trecho começa: no começo do vídeo, numa troca de cena ou na divisão do trecho longo. */
export type ComecoDoTrecho = 'inicio' | 'cena' | 'tamanho';

export type Trecho = {
  posicao: number;
  inicioMs: number;
  fimMs: number;
  comeca: ComecoDoTrecho;
  /** A nota da mudança no começo dele (de 0 a 100); nula no primeiro. */
  nota: number | null;
  som: SomDoTrecho;
  /** A força do som em dBFS (uma casa); nula sem a faixa de som. */
  forcaDb: number | null;
  /** A parte da imagem que muda a cada 0,2 s, na média do trecho, de 0 a 100. */
  movimento: number;
};

/** O que a leitura do vídeo mede, quadro a quadro e janela a janela (a entrada da regra dos trechos). */
export type MedidasDoVideo = {
  duracaoMs: number;
  /** Quantos quadros por segundo foram lidos. */
  fps: number;
  /** A nota da troca entre o quadro `k - 1` e o `k` (a do `scdet`, de 0 a 100); a do quadro 0 é 0. */
  notas: number[];
  /** A nota da cor entre o quadro `k - 1` e o `k` (o histograma, de 0 a 100); a do quadro 0 é 0. */
  notasDaCor: number[];
  /** A parte da imagem (de 0 a 1) que mudou entre o quadro `k - 1` e o `k`; a do quadro 0 é 0. */
  mudancas: number[];
  /** A energia de cada janela de 100 ms (o quadrado médio da amostra, de 0 a 1); nula sem a faixa de som. */
  energias: number[] | null;
};

// ------------------------------------------------------------------ as contas de cada quadro e de cada janela

/**
 * A nota da troca de cena do `scdet` (o `vf_scdet.c` do FFmpeg): a diferença média por pixel entre os dois quadros, de 0
 * a 100 (`mafd`), e a nota é a menor entre ela e o quanto ela mudou desde o par anterior. A câmera que anda o tempo todo
 * tem a diferença alta e constante: a nota fica baixa; a troca de cena é um pico isolado.
 */
export function notaDaTroca(mafdAnterior: number, mafd: number): number {
  const nota = Math.min(mafd, Math.abs(mafd - mafdAnterior));
  return Math.max(0, Math.min(100, nota));
}

/**
 * A nota da cor entre dois quadros: a metade da soma das diferenças de cada faixa do histograma, em cada plano (de 0 a 1),
 * na média dos três planos, de 0 a 100.
 */
export function notaDaCor(a: Uint32Array, b: Uint32Array, luz: number, cor: number): number {
  let dLuz = 0;
  let dU = 0;
  let dV = 0;
  for (let i = 0; i < FAIXAS_DA_LUZ; i++) dLuz += Math.abs(a[i]! - b[i]!);
  for (let i = FAIXAS_DA_LUZ; i < FAIXAS_DA_LUZ + FAIXAS_DA_COR; i++) dU += Math.abs(a[i]! - b[i]!);
  for (let i = FAIXAS_DA_LUZ + FAIXAS_DA_COR; i < a.length; i++) dV += Math.abs(a[i]! - b[i]!);
  return ((dLuz / (2 * luz) + dU / (2 * cor) + dV / (2 * cor)) / 3) * 100;
}

/**
 * Lê os quadros em YUV 4:2:0 cru, de `largura` × `altura` (pares), em pedaços como chegam da saída padrão, e mede cada
 * par: a diferença média dos três planos (o `mafd` do `scdet`, sobre 256, como lá), a nota da cor (o histograma) e a parte
 * do plano da luz que mudou mais que `LIMIAR_DO_PIXEL`. Guarda só o quadro anterior.
 */
export class LeitorDeQuadros {
  readonly notas: number[] = [];
  readonly notasDaCor: number[] = [];
  readonly mudancas: number[] = [];
  private atual: Uint8Array;
  private anterior: Uint8Array;
  private histograma = new Uint32Array(FAIXAS_DA_LUZ + 2 * FAIXAS_DA_COR);
  private histogramaAnterior = new Uint32Array(FAIXAS_DA_LUZ + 2 * FAIXAS_DA_COR);
  private cheio = 0;
  private temAnterior = false;
  private mafdAnterior = 0;
  private readonly luz: number;
  private readonly cor: number;

  constructor(
    readonly largura: number,
    readonly altura: number,
    private readonly maximo = QUADROS_MAXIMOS_LIDOS,
  ) {
    this.luz = largura * altura;
    this.cor = (largura / 2) * (altura / 2);
    const tamanho = this.luz + 2 * this.cor;
    this.atual = new Uint8Array(tamanho);
    this.anterior = new Uint8Array(tamanho);
  }

  /** Quantos quadros inteiros já chegaram. */
  get quadros(): number {
    return this.notas.length;
  }

  receber(pedaco: Uint8Array): void {
    let de = 0;
    while (de < pedaco.length) {
      const cabe = Math.min(this.atual.length - this.cheio, pedaco.length - de);
      this.atual.set(pedaco.subarray(de, de + cabe), this.cheio);
      this.cheio += cabe;
      de += cabe;
      if (this.cheio === this.atual.length) this.fecharQuadro();
    }
  }

  private fecharQuadro(): void {
    if (this.notas.length >= this.maximo) throw new Error(`o vídeo passou de ${this.maximo} quadros na análise`);
    const b = this.atual;
    const h = this.histograma;
    h.fill(0);
    // O histograma deste quadro: a luz em 32 faixas (de 8 níveis) e cada cor em 16 (de 16).
    for (let i = 0; i < this.luz; i++) h[b[i]! >> 3]! += 1;
    for (let i = this.luz; i < this.luz + this.cor; i++) h[FAIXAS_DA_LUZ + (b[i]! >> 4)]! += 1;
    for (let i = this.luz + this.cor; i < b.length; i++) h[FAIXAS_DA_LUZ + FAIXAS_DA_COR + (b[i]! >> 4)]! += 1;
    if (!this.temAnterior) {
      this.notas.push(0);
      this.notasDaCor.push(0);
      this.mudancas.push(0);
    } else {
      const a = this.anterior;
      let soma = 0;
      let mudou = 0;
      for (let i = 0; i < this.luz; i++) {
        const d = a[i]! > b[i]! ? a[i]! - b[i]! : b[i]! - a[i]!;
        soma += d;
        if (d > LIMIAR_DO_PIXEL) mudou += 1;
      }
      for (let i = this.luz; i < b.length; i++) soma += a[i]! > b[i]! ? a[i]! - b[i]! : b[i]! - a[i]!;
      const mafd = (soma * 100) / b.length / 256;
      this.notas.push(notaDaTroca(this.mafdAnterior, mafd));
      this.notasDaCor.push(notaDaCor(this.histogramaAnterior, h, this.luz, this.cor));
      this.mudancas.push(mudou / this.luz);
      this.mafdAnterior = mafd;
    }
    const troca = this.anterior;
    this.anterior = this.atual;
    this.atual = troca;
    const trocaH = this.histogramaAnterior;
    this.histogramaAnterior = this.histograma;
    this.histograma = trocaH;
    this.temAnterior = true;
    this.cheio = 0;
  }
}

/**
 * Lê o WAV de 16 bits mono que o ffmpeg escreve na saída padrão (o tamanho no cabeçalho é desconhecido: o pedaço `data`
 * vai até o fim) e soma a energia de cada janela de `amostrasPorJanela` amostras.
 */
export class LeitorDoSom {
  private cabecalho: Uint8Array | null = new Uint8Array(0);
  private dentroDosDados = false;
  private sobra: number | null = null;
  private soma = 0;
  private naJanela = 0;
  readonly energias: number[] = [];

  constructor(private readonly amostrasPorJanela: number) {}

  receber(pedaco: Uint8Array): void {
    let dados = pedaco;
    if (!this.dentroDosDados) {
      const junto = new Uint8Array((this.cabecalho?.length ?? 0) + pedaco.length);
      junto.set(this.cabecalho ?? new Uint8Array(0));
      junto.set(pedaco, this.cabecalho?.length ?? 0);
      const inicio = inicioDosDados(junto);
      if (inicio === null) {
        if (junto.length > 4096) throw new Error('o som não veio em WAV');
        this.cabecalho = junto;
        return;
      }
      this.dentroDosDados = true;
      this.cabecalho = null;
      dados = junto.subarray(inicio);
    }
    let i = 0;
    if (this.sobra !== null && dados.length > 0) {
      this.amostra(((dados[0]! << 8) | this.sobra) << 16 >> 16);
      this.sobra = null;
      i = 1;
    }
    for (; i + 1 < dados.length; i += 2) this.amostra(((dados[i + 1]! << 8) | dados[i]!) << 16 >> 16);
    if (i < dados.length) this.sobra = dados[i]!;
  }

  private amostra(v: number): void {
    const x = v / 32768;
    this.soma += x * x;
    this.naJanela += 1;
    if (this.naJanela === this.amostrasPorJanela) this.fecharJanela();
  }

  private fecharJanela(): void {
    if (this.naJanela > 0) this.energias.push(this.soma / this.naJanela);
    this.soma = 0;
    this.naJanela = 0;
  }

  /** O fim do som: a última janela, mesmo incompleta, conta. */
  terminar(): number[] {
    this.fecharJanela();
    return this.energias;
  }
}

/** Onde começam as amostras no WAV (depois do pedaço `data`), ou nulo se o cabeçalho ainda não chegou inteiro. */
function inicioDosDados(b: Uint8Array): number | null {
  if (b.length < 12) return null;
  const texto = (de: number) => String.fromCharCode(b[de]!, b[de + 1]!, b[de + 2]!, b[de + 3]!);
  if (texto(0) !== 'RIFF' || texto(8) !== 'WAVE') throw new Error('o som não veio em WAV');
  let pos = 12;
  while (pos + 8 <= b.length) {
    const id = texto(pos);
    if (id === 'data') return pos + 8;
    const tamanho = (b[pos + 4]! | (b[pos + 5]! << 8) | (b[pos + 6]! << 16) | (b[pos + 7]! << 24)) >>> 0;
    pos += 8 + tamanho + (tamanho % 2);
  }
  return null;
}

/** A energia (o quadrado médio) em dBFS, com uma casa; o silêncio digital fica em -120. */
export function forcaEmDb(energia: number): number {
  return Math.round(10 * Math.log10(Math.max(energia, 1e-12)) * 10) / 10;
}

/** O som do trecho pela força: sem a faixa de som, ou abaixo de -60 dB, sem som. */
export function somPelaForca(db: number | null): SomDoTrecho {
  if (db === null || db < SOM_SILENCIO_DB) return 'sem_som';
  if (db >= SOM_FORTE_DB) return 'forte';
  if (db >= SOM_MEDIO_DB) return 'medio';
  return 'baixo';
}

// ------------------------------------------------------------------ a regra dos trechos

type Corte = { ms: number; nota: number; comeca: 'cena' | 'tamanho' };

/** Onde fica a troca entre o quadro `k - 1` e o `k`: no meio dos dois. */
function tempoDaTroca(k: number, fps: number): number {
  return Math.round(((k - 0.5) * 1000) / fps);
}

/** A nota da mudança entre o quadro `k - 1` e o `k`: a maior entre a do `scdet` e a da cor. */
function notaDaMudanca(m: MedidasDoVideo, k: number): number {
  return Math.max(m.notas[k] ?? 0, m.notasDaCor[k] ?? 0);
}

/** Há troca de cena entre o quadro `k - 1` e o `k`: a nota do `scdet` ou a da cor passam do limiar delas. */
function ehTroca(m: MedidasDoVideo, k: number): boolean {
  return (m.notas[k] ?? 0) >= LIMIAR_DA_CENA || (m.notasDaCor[k] ?? 0) >= LIMIAR_DA_COR;
}

/**
 * Os trechos a partir das medidas (pura):
 *   1. os cortes são as trocas (a nota do `scdet` a partir de `LIMIAR_DA_CENA`, ou a da cor a partir de `LIMIAR_DA_COR`), no
 *      meio dos dois quadros, com a maior das duas notas;
 *   2. o trecho mais curto que 1 s se junta ao vizinho: sai o corte mais fraco em volta dele, o mais curto primeiro;
 *   3. o trecho mais longo que 12 s se divide em partes iguais de até 10 s, e cada corte é puxado para a maior mudança a
 *      até 1 s do ponto (o empate fica com a mais perto do ponto): nenhuma parte passa de 12 s;
 *   4. com mais de 100 trechos, saem os cortes mais fracos;
 *   5. cada trecho: o movimento (a parte da imagem que muda, na média dos pares dentro dele, de 0 a 100) e o som (a força
 *      média da energia das janelas no miolo dele, sem 0,2 s de cada ponta).
 */
export function trechosDasMedidas(m: MedidasDoVideo): Trecho[] {
  const fps = m.fps;
  const fim = m.duracaoMs > 0 ? Math.round(m.duracaoMs) : Math.round((m.notas.length * 1000) / fps);
  if (!(fim > 0) || !(fps > 0)) return [];

  // 1. As trocas de cena.
  let cortes: Corte[] = [];
  for (let k = 1; k < m.notas.length; k++) {
    const ms = tempoDaTroca(k, fps);
    if (ms > 0 && ms < fim && ehTroca(m, k)) cortes.push({ ms, nota: notaDaMudanca(m, k), comeca: 'cena' });
  }

  // 2. O curto demais: o mais curto primeiro, o corte mais fraco em volta dele sai (no empate, o de antes).
  for (;;) {
    const limites = [0, ...cortes.map((c) => c.ms), fim];
    let curto = -1;
    let menor = Number.POSITIVE_INFINITY;
    for (let i = 0; i + 1 < limites.length; i++) {
      const d = limites[i + 1]! - limites[i]!;
      if (d < TRECHO_MINIMO_MS && d < menor) {
        menor = d;
        curto = i;
      }
    }
    if (curto < 0 || !cortes.length) break;
    const antes = curto - 1;
    const depois = curto < cortes.length ? curto : -1;
    const tirar = antes < 0 ? depois : depois < 0 ? antes : cortes[antes]!.nota <= cortes[depois]!.nota ? antes : depois;
    cortes.splice(tirar, 1);
  }

  // 3. O longo demais: partes iguais de até 10 s, com o corte puxado para a maior mudança perto do ponto.
  const divisoes: Corte[] = [];
  const limites = [0, ...cortes.map((c) => c.ms), fim];
  for (let i = 0; i + 1 < limites.length; i++) {
    const de = limites[i]!;
    const ate = limites[i + 1]!;
    if (ate - de <= TRECHO_MAXIMO_MS) continue;
    const partes = Math.ceil((ate - de) / PARTE_DA_DIVISAO_MS);
    for (let p = 1; p < partes; p++) {
      const ponto = Math.round(de + ((ate - de) * p) / partes);
      let melhor: Corte = { ms: ponto, nota: 0, comeca: 'tamanho' };
      let achou = false;
      for (let k = 1; k < m.notas.length; k++) {
        const ms = tempoDaTroca(k, fps);
        if (Math.abs(ms - ponto) > FOLGA_DA_DIVISAO_MS || ms <= de || ms >= ate) continue;
        const nota = notaDaMudanca(m, k);
        if (!achou || nota > melhor.nota || (nota === melhor.nota && Math.abs(ms - ponto) < Math.abs(melhor.ms - ponto))) {
          melhor = { ms, nota, comeca: 'tamanho' };
          achou = true;
        }
      }
      divisoes.push(melhor);
    }
  }
  cortes = [...cortes, ...divisoes].sort((a, b) => a.ms - b.ms);

  // 4. O teto: saem os cortes mais fracos (no empate, o mais tarde).
  while (cortes.length + 1 > TRECHOS_MAXIMOS) {
    let fraco = 0;
    for (let i = 1; i < cortes.length; i++) if (cortes[i]!.nota <= cortes[fraco]!.nota) fraco = i;
    cortes.splice(fraco, 1);
  }

  // 5. O movimento e o som de cada trecho.
  const inicios: Array<{ ms: number; comeca: ComecoDoTrecho; nota: number | null }> = [{ ms: 0, comeca: 'inicio', nota: null }, ...cortes.map((c) => ({ ms: c.ms, comeca: c.comeca, nota: c.nota }))];
  return inicios.map((ini, i) => {
    const ate = i + 1 < inicios.length ? inicios[i + 1]!.ms : fim;
    let soma = 0;
    let pares = 0;
    for (let k = 1; k < m.mudancas.length; k++) {
      const ms = tempoDaTroca(k, fps);
      if (ms > ini.ms && ms < ate) {
        soma += m.mudancas[k]!;
        pares += 1;
      }
    }
    const forcaDb = forcaDoTrecho(m.energias, ini.ms, ate);
    return {
      posicao: i + 1,
      inicioMs: ini.ms,
      fimMs: ate,
      comeca: ini.comeca,
      nota: ini.nota === null ? null : Math.round(ini.nota * 100) / 100,
      som: somPelaForca(forcaDb),
      forcaDb,
      movimento: pares ? Math.round((soma / pares) * 100) : 0,
    };
  });
}

/**
 * A força média do som do trecho de `inicio` a `fim`: as janelas de 100 ms que começam no miolo dele (sem 0,2 s de cada
 * ponta: o corte fica a até 0,1 s da troca, e uma janela do trecho vizinho, mais alto, puxaria a média). Nula sem a faixa.
 */
function forcaDoTrecho(energias: number[] | null, inicio: number, fim: number): number | null {
  if (!energias) return null;
  const de = inicio + PONTA_DO_SOM_MS;
  const ate = fim - PONTA_DO_SOM_MS;
  let soma = 0;
  let n = 0;
  for (let j = Math.floor(de / JANELA_DO_SOM_MS); j < energias.length && j * JANELA_DO_SOM_MS < ate; j++) {
    if (j * JANELA_DO_SOM_MS < de) continue;
    soma += energias[j]!;
    n += 1;
  }
  return n ? forcaEmDb(soma / n) : null;
}

// ------------------------------------------------------------------ o ffmpeg

/** As medidas da cópia da análise: o lado menor em 320 px (o menor não sobe), na mesma proporção, com os lados pares. */
export function medidasDaAnalise(largura: number, altura: number): { largura: number; altura: number } {
  const menor = Math.min(largura, altura);
  const escala = menor > LADO_MENOR_DA_ANALISE ? LADO_MENOR_DA_ANALISE / menor : 1;
  const par = (n: number) => Math.max(2, 2 * Math.round((n * escala) / 2));
  return { largura: par(largura), altura: par(altura) };
}

/** As medidas da miniatura do trecho: o lado maior em até 240 px, na mesma proporção, com os lados pares. */
export function medidasDaMiniatura(largura: number, altura: number): { largura: number; altura: number } {
  const maior = Math.max(largura, altura);
  const escala = maior > LADO_MAIOR_DA_MINIATURA ? LADO_MAIOR_DA_MINIATURA / maior : 1;
  const par = (n: number) => Math.max(2, 2 * Math.round((n * escala) / 2));
  return { largura: par(largura), altura: par(altura) };
}

/**
 * Os argumentos da leitura da imagem, numa decodificação só (em 2 linhas: os 2 núcleos do serviço), girada como aparece:
 *   - a cópia da análise: reduzida e nas cores do SDR (`filtro`, o `filtroDaImagem`: o HDR do celular convertido, como nos
 *     quadros dos cortes), em YUV 4:2:0 de 8 bits, a 5 quadros por segundo (o `-r` da saída; o filtro `fps` não existe no
 *     ffmpeg do Remotion), crua pela saída padrão;
 *   - com `pastaDasMiniaturas`, a mesma imagem (o `split`) reduzida à miniatura, em JPEG, a 1 quadro por segundo, na pasta
 *     (`m00001.jpg` é o segundo 0): a miniatura de cada trecho sai daí, sem abrir o vídeo de novo para cada uma.
 * O `-frame_drop_threshold 0.01`: no padrão (-1,1), a conversão só descarta o quadro atrasado mais de 1,1 vez, e o quadro de
 * cada vez chegava até 0,3 s atrasado (medido no vídeo de 10 quadros por segundo; §12.7); com 0,01, cada vez pega o quadro
 * da própria hora (conferido com 10, 24, 30 e 60 por segundo).
 */
export function argumentosDaImagem(entrada: string, filtro: string, miniatura: { largura: number; altura: number } | null, pastaDasMiniaturas: string | null): string[] {
  const comMiniaturas = miniatura !== null && pastaDasMiniaturas !== null;
  const grafo = comMiniaturas
    ? `[0:v:0]${filtro},split=2[analise][reduzir];[reduzir]scale=${miniatura.largura}:${miniatura.altura}:flags=area,format=yuvj420p[miniatura]`
    : `[0:v:0]${filtro}[analise]`;
  return [
    '-hide_banner',
    '-nostdin',
    '-v',
    'error',
    '-threads',
    '2',
    '-i',
    entrada,
    '-filter_complex',
    grafo,
    '-frame_drop_threshold',
    '0.01',
    '-map',
    '[analise]',
    '-r',
    String(QUADROS_POR_SEGUNDO),
    '-f',
    'image2pipe',
    '-c:v',
    'rawvideo',
    '-pix_fmt',
    'yuv420p',
    'pipe:1',
    ...(comMiniaturas ? ['-map', '[miniatura]', '-r', '1', '-c:v', 'mjpeg', '-q:v', '4', '-map_metadata', '-1', '-f', 'image2', join(pastaDasMiniaturas, 'm%05d.jpg')] : []),
  ];
}

/** Os argumentos da leitura do som: só o primeiro som, em PCM de 16 bits, mono, a 24 kHz, em WAV pela saída padrão. */
export function argumentosDoSom(entrada: string): string[] {
  return ['-hide_banner', '-nostdin', '-v', 'error', '-i', entrada, '-map', '0:a:0', '-vn', '-sn', '-dn', '-ac', '1', '-ar', String(TAXA_DO_SOM), '-c:a', 'pcm_s16le', '-map_metadata', '-1', '-f', 'wav', 'pipe:1'];
}

/** Uma chamada ao ffmpeg que entrega a saída padrão em pedaços, à medida que ela sai (trocável nos testes). */
export type ChamadaEmFluxo = (args: string[], tempoMs: number, aoReceber: (pedaco: Uint8Array) => void) => Promise<void>;

/**
 * O ffmpeg do Remotion com a saída padrão em fluxo (o `execa` sem guardar a saída): cada pedaço vai para `aoReceber` na
 * hora, e só o fim do erro do ffmpeg é guardado. O pedaço que `aoReceber` recusa para o ffmpeg.
 */
export const chamarEmFluxoPeloRemotion: ChamadaEmFluxo = async (args, tempoMs, aoReceber) => {
  const { RenderInternals } = await import('@remotion/renderer');
  const task = RenderInternals.callFf({ bin: 'ffmpeg', args, indent: false, logLevel: 'error', binariesDirectory: null, cancelSignal: undefined, options: { buffer: false, timeout: tempoMs } });
  let erro = '';
  task.stderr?.on('data', (p: Buffer) => {
    erro = (erro + p.toString('utf8')).slice(-400);
  });
  let recusa: unknown = null;
  const lendo = new Promise<void>((resolve) => {
    if (!task.stdout) return resolve();
    task.stdout.on('data', (p: Buffer) => {
      if (recusa !== null) return;
      try {
        aoReceber(p);
      } catch (err) {
        recusa = err;
        task.kill();
      }
    });
    task.stdout.on('end', () => resolve());
    task.stdout.on('close', () => resolve());
  });
  try {
    await Promise.all([task, lendo]);
  } catch (err) {
    if (recusa !== null) throw recusa;
    const e = err as { timedOut?: boolean; message?: string };
    throw new Error(`ffmpeg${e.timedOut ? ' passou do tempo' : ' falhou'}: ${erro.trim() || e.message || String(err)}`);
  }
  if (recusa !== null) throw recusa;
};

/**
 * As medidas do vídeo no disco: a sondagem (as medidas, a duração e o som) e as duas leituras. Com `pastaDasMiniaturas`, a
 * leitura da imagem grava também a miniatura de cada segundo nela (`miniaturasDaPasta` escolhe a de cada trecho).
 */
export async function medirVideo(
  arquivo: string,
  pastaDasMiniaturas: string | null = null,
  chamar: ChamadaDoFf = chamarPeloRemotion,
  emFluxo: ChamadaEmFluxo = chamarEmFluxoPeloRemotion,
): Promise<{ sondagem: Sondagem; medidas: MedidasDoVideo }> {
  let sondagem: Sondagem;
  try {
    sondagem = await sondarVideo(arquivo, chamar);
  } catch (err) {
    // O arquivo que o ffprobe não abre (como na cópia do Instagram): tentar de novo não adianta.
    if (err instanceof VideoQueNaoReduz) throw err;
    throw new VideoQueNaoReduz(err instanceof Error ? err.message : String(err));
  }
  const { largura, altura } = medidasDaAnalise(sondagem.largura, sondagem.altura);
  const miniatura = medidasDaMiniatura(largura, altura);
  const quadros = new LeitorDeQuadros(largura, altura);
  const args = argumentosDaImagem(arquivo, filtroDaImagem(sondagem, largura, altura), miniatura, pastaDasMiniaturas);
  await emFluxo(args, TEMPO_DA_IMAGEM_MS, (p) => quadros.receber(p));
  if (quadros.quadros < 1) throw new Error('o ffmpeg não devolveu nenhum quadro do vídeo');
  let energias: number[] | null = null;
  if (sondagem.temAudio) {
    const som = new LeitorDoSom(Math.round((TAXA_DO_SOM * JANELA_DO_SOM_MS) / 1000));
    await emFluxo(argumentosDoSom(arquivo), TEMPO_DO_SOM_MS, (p) => som.receber(p));
    energias = som.terminar();
  }
  return {
    sondagem,
    medidas: { duracaoMs: sondagem.duracaoMs, fps: QUADROS_POR_SEGUNDO, notas: quadros.notas, notasDaCor: quadros.notasDaCor, mudancas: quadros.mudancas, energias },
  };
}

const ehJpeg = (b: Uint8Array): boolean => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

/**
 * A miniatura de cada trecho, das que a leitura da imagem gravou na pasta (uma por segundo: `m00001.jpg` é o segundo 0): a
 * do segundo mais perto do meio do trecho (no trecho de 1 s ou mais, ele cai dentro). Girada como aparece, nas cores do
 * SDR, com o lado maior em até 240 px, em JPEG. Sem o arquivo daquele segundo (o fim do vídeo), a do segundo antes; a que
 * não há fica nula (a tela mostra o trecho sem ela).
 */
export async function miniaturasDaPasta(pasta: string, trechos: readonly Trecho[]): Promise<Array<Uint8Array | null>> {
  const ler = async (segundo: number): Promise<Uint8Array | null> => {
    try {
      const jpeg = new Uint8Array(await readFile(join(pasta, `m${String(segundo + 1).padStart(5, '0')}.jpg`)));
      return ehJpeg(jpeg) ? jpeg : null;
    } catch {
      return null;
    }
  };
  const saida: Array<Uint8Array | null> = [];
  for (const t of trechos) {
    const segundo = Math.round((t.inicioMs + t.fimMs) / 2000);
    saida.push((await ler(segundo)) ?? (segundo > 0 && (segundo - 1) * 1000 >= t.inicioMs ? await ler(segundo - 1) : null));
  }
  return saida;
}

/**
 * Os trechos de um vídeo no disco: a sondagem, as duas leituras (a da imagem grava as miniaturas de cada segundo numa pasta
 * temporária, que sai no fim), a regra e a miniatura de cada trecho. O vídeo que o ffprobe não abre, ou sem imagem, derruba
 * com `VideoQueNaoReduz` (tentar de novo não adianta).
 */
export async function lerTrechosDoVideo(
  arquivo: string,
  chamar: ChamadaDoFf = chamarPeloRemotion,
  emFluxo: ChamadaEmFluxo = chamarEmFluxoPeloRemotion,
): Promise<{ trechos: Trecho[]; temAudio: boolean; miniaturas: Array<Uint8Array | null> }> {
  const pasta = await mkdtemp(join(tmpdir(), 'liame-trechos-'));
  try {
    const { sondagem, medidas } = await medirVideo(arquivo, pasta, chamar, emFluxo);
    const trechos = trechosDasMedidas(medidas);
    const miniaturas = await miniaturasDaPasta(pasta, trechos);
    return { trechos, temAudio: sondagem.temAudio, miniaturas };
  } finally {
    await rm(pasta, { recursive: true, force: true }).catch(() => undefined);
  }
}
