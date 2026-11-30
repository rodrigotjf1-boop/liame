import type { ContentStylePost, ContentStyleResponse } from '@liame/contracts';
import { inteiro } from '@/lib/formato';
import { diaDoInstante, proximaLeitura, quandoFoiLido } from './textos';

// A descrição do estilo com IA na tela (mockups/prototipo-raio-x-biblioteca.html, P48 aprovado em 28/11/2026, estados 8 a
// 10; plano de conteúdo, PC2, parte 4; D-PC-7 e D-PC-33): os textos e as contas puras, sem React, para a tela e para os
// testes. Tudo vem pronto do servidor (`GET /v1/content/instagram-xray/style`): a situação da leitura e o motivo, o preço
// (o estimado, no máximo, e o medido), o custo da última leitura, quando "Ler de novo" libera e a descrição com os posts
// que cada item cita. A tela só escreve com isso; quem decide os prazos e o preço é o servidor.

/** A resposta do estilo, vinda da tela: carregando, pronta ou o erro da leitura da rota. */
export type CargaDoEstilo = { tipo: 'carregando' } | { tipo: 'ok'; r: ContentStyleResponse } | { tipo: 'erro'; texto: string };

/** O espaço fixo entre "US$" e o valor (V63). */
const ESPACO = String.fromCharCode(160);
const MICROS_POR_CENTAVO = 10_000n;

const emDolar = (centavos: bigint): string => `US$${ESPACO}${inteiro(centavos / 100n)},${(centavos % 100n).toString().padStart(2, '0')}`;

/** O preço "no máximo", arredondado para cima nos centavos (nunca mostra menos do que pode custar). */
export function dolarParaCima(micros: string): string {
  const v = BigInt(micros);
  return emDolar((v + MICROS_POR_CENTAVO - 1n) / MICROS_POR_CENTAVO);
}

/** O preço medido e o custo de uma leitura: arredondados nos centavos; abaixo de meio centavo, "menos de US$ 0,01". */
export function dolar(micros: string): string {
  const v = BigInt(micros);
  if (v < MICROS_POR_CENTAVO / 2n) return `menos de US$${ESPACO}0,01`;
  return emDolar((v + MICROS_POR_CENTAVO / 2n) / MICROS_POR_CENTAVO);
}

/**
 * O preço de uma leitura, como o selo e o diálogo dizem: o medido ("Cerca de", a média das leituras da empresa) quando já
 * houve leitura; senão, o estimado ("Até", o maior pedido possível pela tabela de preço do Liame). Sem preço, nulo.
 */
export function precoDaLeitura(r: ContentStyleResponse): { curto: string; explica: string } | null {
  const ate = r.estimate ? dolarParaCima(r.estimate.usd_micros) : null;
  if (r.measured) {
    const n = r.measured.readings;
    return {
      curto: `Cerca de ${dolar(r.measured.usd_micros)} por leitura`,
      explica: `a média ${n === 1 ? 'da leitura' : `das ${inteiro(n)} leituras`} desta empresa nos últimos 90 dias${ate ? `; no máximo ${ate}, pelo tamanho do pedido` : ''}`,
    };
  }
  if (!r.estimate || !ate) return null;
  return {
    curto: `Até ${ate} por leitura`,
    explica:
      r.estimate.basis === 'rota'
        ? 'o maior pedido possível, com as miniaturas e os números do raio-x, pela tabela de preço do Liame; o preço medido aparece depois da primeira leitura'
        : 'o maior pedido possível, com as miniaturas e os números do raio-x, pela tabela de preço do Liame, no modelo mais caro dela, porque o modelo ainda não foi escolhido; o preço medido aparece depois da primeira leitura',
  };
}

/** A leitura está a caminho (na fila ou lendo): a tela relê de tempo em tempo. */
export const estiloLendo = (r: ContentStyleResponse): boolean => r.enabled && (r.situation === 'na_fila' || r.situation === 'lendo');

/** A leitura pedida espera a semana fechar (ligou de novo antes de uma semana). */
export function leituraEspera(r: ContentStyleResponse, agora: Date): boolean {
  return r.situation === 'na_fila' && r.next_at !== null && new Date(r.next_at).getTime() - agora.getTime() > 2 * 60_000;
}

/** O selo do título: a palavra e o tom (nenhum estado só pela cor). */
export function seloDoEstilo(r: ContentStyleResponse, agora: Date): { texto: string; classe: string } {
  if (!r.enabled) return { texto: 'Desligada', classe: 'st--espera' };
  switch (r.situation) {
    case 'na_fila':
      return leituraEspera(r, agora) ? { texto: 'Ligada · espera a semana', classe: 'st--aguardando' } : { texto: 'Lendo', classe: 'st--ia' };
    case 'lendo':
      return { texto: 'Lendo', classe: 'st--ia' };
    case 'pronta':
      return { texto: 'Ligada', classe: 'st--concluido' };
    case 'nao_liberada':
      return { texto: 'Ligada · ainda não liberada', classe: 'st--aguardando' };
    case 'esperando':
      return { texto: 'Ligada · esperando', classe: 'st--aguardando' };
    case 'falhou':
      return { texto: 'Ligada · a leitura não deu certo', classe: 'st--perigo' };
    default:
      return { texto: 'Ligada', classe: 'st--info' };
  }
}

/** Por que a leitura espera, em palavras (o que acontece e se custa). */
const ESPERA: Record<string, string> = {
  sem_rota: 'A leitura ainda não foi liberada pelo Liame: ela sai sozinha quando for. Nada é cobrado até lá.',
  funcao_desligada: 'O plano de conteúdo está desligado para esta empresa: a leitura espera, sem custo.',
  ia_desligada: 'A inteligência artificial está desligada nesta empresa: a leitura espera, sem custo.',
  funcionario_desligado: 'O Social media está desligado nesta marca, em Sua equipe: a leitura espera, sem custo, até ele voltar.',
  travada: 'A IA está parada pela trava de emergência: a leitura espera, sem custo.',
  teto: 'O limite de uso de IA da empresa foi atingido: a leitura espera, sem custo.',
  limite_usuario: 'Você pediu muitas respostas de IA na última hora: a leitura espera um pouco.',
  sem_conta: 'A marca não tem uma conta do Instagram ligada (ou tem duas): a leitura espera.',
  imagens_lendo: 'As imagens do raio-x ainda estão sendo lidas: a descrição sai depois delas.',
  poucas_miniaturas: 'Ainda há poucos posts com a imagem lida (menos de seis): a descrição espera mais posts.',
  sem_miniaturas: 'Não deu para baixar as miniaturas da Meta agora: o Liame tenta de novo, sem custo.',
};

/** Por que a leitura não deu certo, em palavras. A descrição recusada não aparece; o custo da leitura fica anotado. */
const FALHA: Record<string, string> = {
  indisponivel: 'O modelo de IA não respondeu, mesmo depois de tentar de novo.',
  entrada_grande: 'O pedido ficou grande demais para o modelo.',
  formato: 'A descrição não passou na conferência do Liame: veio fora do formato.',
  miniatura_fora: 'A descrição não passou na conferência do Liame: citou uma miniatura que não foi enviada.',
  numero_fora: 'A descrição não passou na conferência do Liame: trazia um número que não veio do raio-x.',
  link: 'A descrição não passou na conferência do Liame: trazia um endereço ou o @ de um perfil.',
  dado_pessoal: 'A descrição não passou na conferência do Liame: trazia um dado pessoal.',
  pessoa_descrita: 'A descrição não passou na conferência do Liame: descrevia quem aparece nas fotos.',
};

/** A frase da espera, com quando o Liame olha de novo. */
export function fraseDaEspera(r: ContentStyleResponse, agora: Date): string {
  const base = (r.reason && ESPERA[r.reason]) || 'A leitura espera.';
  return r.next_at ? `${base} O Liame olha de novo ${proximaLeitura(r.next_at, agora)}.` : base;
}

/** A frase da falha: o motivo e o que acontece depois (a próxima leitura ou a nova tentativa). */
export function fraseDaFalha(r: ContentStyleResponse, agora: Date): string {
  const base = (r.reason && FALHA[r.reason]) || 'A leitura não deu certo.';
  const depois = r.next_at ? ` A próxima leitura sai ${proximaLeitura(r.next_at, agora)}.` : '';
  return `${base} Nada foi mostrado.${r.last_reading ? ' O custo da leitura ficou anotado.' : ''}${depois}`;
}

/** Quando "Ler de novo" (e ligar de novo) libera ("a partir de 05/12 às 10:12"); nulo quando pode agora. */
export function quandoLibera(r: ContentStyleResponse, agora: Date): string | null {
  if (!r.read_again_from) return null;
  const d = new Date(r.read_again_from);
  return `a partir de ${diaDoInstante(r.read_again_from, agora)} às ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** A linha da fonte da descrição pronta: quando foi lida, quanto custou e quando sai a próxima. */
export function fonteDaDescricao(r: ContentStyleResponse, agora: Date): string {
  const partes: string[] = [];
  if (r.described_at) partes.push(`Lida ${quandoFoiLido(r.described_at, agora)}`);
  if (r.last_reading) partes.push(`a última leitura custou ${dolar(r.last_reading.cost_usd_micros)}`);
  if (r.situation === 'pronta' && r.next_at) partes.push(`a próxima leitura sai ${proximaLeitura(r.next_at, agora)} (a cada 30 dias)`);
  return `${partes.join(' · ')}. Os números do raio-x continuam sendo os do código.`;
}

export const NOME_DO_ASPECTO: Record<string, string> = {
  luz: 'Luz',
  enquadramento: 'Enquadramento',
  close_do_produto: 'Close do produto',
  pessoas: 'Pessoas',
  ambiente: 'Ambiente',
};
export const NOME_DO_TEMA: Record<string, string> = { produto: 'Produto', promocao: 'Promoção', bastidor: 'Bastidor', cliente: 'Cliente', data: 'Datas' };
export const NOME_DA_FREQUENCIA: Record<string, string> = { quase_sempre: 'quase sempre', as_vezes: 'às vezes', raramente: 'raramente', nunca: 'nunca' };

/** O nome do link de um post citado ("o post de 12/10"); sem o dia, "um post". */
export const nomeDoPostCitado = (p: ContentStylePost, agora: Date): string => (p.published_at ? `o post de ${diaDoInstante(p.published_at, agora)}` : 'um post');

/** Os posts citados que têm o endereço no Instagram (o que saiu da conta fica sem link). */
export const postsComLink = (ps: readonly ContentStylePost[]): Array<ContentStylePost & { permalink: string }> =>
  ps.filter((p): p is ContentStylePost & { permalink: string } => typeof p.permalink === 'string' && p.permalink.startsWith('https://www.instagram.com/'));
