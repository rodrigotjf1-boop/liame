import { BRAND_VIDEO_SEGMENTS, type BrandVideoSegment, type BrandVideoSegmentsResponse } from '@liame/contracts';

// Os textos dos trechos do vídeo na gaveta de Fotos (plano de conteúdo, PC3, parte 4; P48, estado `fotos-video`): o tempo
// de cada trecho, o som, o selo do movimento, os números do Pro e as situações da leitura. A regra do selo é a do contrato
// (`BRAND_VIDEO_SEGMENTS.motionStrong`), a mesma do servidor.

const umaCasa = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Um instante do trecho: em segundos com uma casa ("2,4") no vídeo de até 1 minuto; em minutos ("1:02,4") no maior. */
function instante(ms: number, longo: boolean): string {
  const decimos = Math.round(ms / 100);
  if (!longo) return umaCasa(decimos / 10);
  const s = Math.floor(decimos / 10);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')},${decimos % 10}`;
}

/** O tempo do trecho como o P48 escreve: "0,0–2,4 s" (ou "1:02,4–1:10,0" no vídeo de mais de 1 minuto). */
export function intervaloDoTrecho(t: Pick<BrandVideoSegment, 'start_ms' | 'end_ms'>, duracaoMs: number): string {
  const longo = duracaoMs >= 60_000;
  return `${instante(t.start_ms, longo)}–${instante(t.end_ms, longo)}${longo ? '' : ' s'}`;
}

/** O som do trecho: "som forte", "som médio", "som baixo" ou "sem som". */
export function somDoTrecho(som: string): string {
  if (som === 'forte') return 'som forte';
  if (som === 'medio') return 'som médio';
  if (som === 'baixo') return 'som baixo';
  return 'sem som';
}

/** O selo do movimento: "Mais movimento" a partir de 70 (de 100); abaixo, "Calmo". */
export function seloDoMovimento(motion: number): { texto: string; forte: boolean } {
  const forte = motion >= BRAND_VIDEO_SEGMENTS.motionStrong;
  return { texto: forte ? 'Mais movimento' : 'Calmo', forte };
}

/** Os números por trás do trecho, no Pro: o movimento, a força do som e a mudança no começo dele. */
export function numerosDoTrecho(t: Pick<BrandVideoSegment, 'motion' | 'loudness_db' | 'starts_by' | 'cut_score'>): string {
  const partes = [`movimento ${t.motion} de 100`];
  if (t.loudness_db !== null) partes.push(`força ${umaCasa(t.loudness_db)} dB`);
  if (t.starts_by === 'cena' && t.cut_score !== null) partes.push(`troca de cena ${umaCasa(t.cut_score)} de 100`);
  if (t.starts_by === 'tamanho') partes.push('começa onde o trecho longo foi dividido');
  return partes.join(' · ');
}

/**
 * A situação que não é a lista: lendo, falhou (com o motivo) ou nada a mostrar. `parouDeOlhar`: a parte olhou por 3 minutos
 * e o vídeo segue na fila (a vez dos vídeos antigos fica atrás dos novos, e a falha passageira espera até 4 horas).
 */
export function situacaoDosTrechos(r: Pick<BrandVideoSegmentsResponse, 'status' | 'reason'>, parouDeOlhar = false): { tipo: 'lendo' | 'falhou'; texto: string } | null {
  if (r.status === 'lendo' && parouDeOlhar) {
    return { tipo: 'lendo', texto: 'Os trechos deste vídeo ainda estão na fila do serviço de vídeo do Liame. Eles aparecem aqui quando a leitura terminar.' };
  }
  if (r.status === 'lendo') return { tipo: 'lendo', texto: 'Lendo os trechos deste vídeo (a troca de cena e o som). Leva alguns minutos; esta parte atualiza sozinha.' };
  if (r.status !== 'falhou') return null;
  if (r.reason === 'nao_abre') return { tipo: 'falhou', texto: 'O Liame não conseguiu abrir este vídeo para achar os trechos. O vídeo segue em Fotos; os trechos ficam de fora.' };
  if (r.reason === 'sem_arquivo') return { tipo: 'falhou', texto: 'O arquivo deste vídeo não está mais no armazenamento: os trechos ficam de fora.' };
  return { tipo: 'falhou', texto: 'A leitura dos trechos falhou mais de uma vez. O vídeo segue em Fotos; os trechos ficam de fora.' };
}

/**
 * A nota de cima da lista, quando cabe: o vídeo de uma cena só (um trecho), o longo sem troca de cena (pedaços de até 12 s)
 * e o vídeo sem a faixa de som.
 */
export function notasDosTrechos(r: Pick<BrandVideoSegmentsResponse, 'has_audio' | 'scene_cuts' | 'items'>): { umaCena: string | null; semSom: string | null } {
  const semTroca = r.scene_cuts === 0;
  const umaCena = r.items.length <= 1 ? 'O vídeo é uma cena só: não há troca de cena para separar trechos. Ele entra inteiro.' : semTroca ? 'O vídeo não tem troca de cena: os trechos são pedaços de até 12 s.' : null;
  const semSom = r.has_audio === false ? 'Este vídeo não tem som: os trechos ficam sem a força do som.' : null;
  return { umaCena, semSom };
}

/** A nota do fim (P48): de onde os trechos saem e o que o Social media faz nos Melhores momentos. */
export const NOTA_DOS_TRECHOS = 'Os trechos saem da troca de cena e da força do som (ffmpeg), sem IA. Nos Melhores momentos, o Social media escolhe os cortes vendo quadros do vídeo.';
