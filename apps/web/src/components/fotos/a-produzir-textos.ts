import { BRAND_VIDEO_LIMITS, type BrandPhoto, type BrandPhotoRequest } from '@liame/contracts';
import { prazoDaFoto } from '@/components/plano-conteudo/pecas-textos';
import { diaCurto } from '@/components/plano-conteudo/textos';
import type { Problema } from '@/lib/api';
import { aceita, TIPOS_ACEITOS, TIPOS_DE_VIDEO } from './textos';

// "A produzir" na tela de Fotos (plano de conteúdo, PC3, parte 2; mockups/prototipo-raio-x-biblioteca.html, P48, estado
// `fotos-produzir`, aprovado em 28/11/2026; D-PC-39). Funções puras: o que `GET /v1/brand-photos/to-produce` manda vira o
// formato, o prazo e o porquê de cada pedido, e a recusa da ligação vira a frase da tela. O servidor decide o que é pedido,
// o prazo e a ligação; aqui só se escreve o que ele respondeu.

/** O formato que o pedido pede (P48: "Foto 4:5", "Foto 9:16"; o vídeo com os limites de Fotos, que são os que valem). */
export function formatoDoPedido(p: Pick<BrandPhotoRequest, 'media' | 'item'>): string {
  if (p.media === 'video' || p.item.format === 'reels') return `Vídeo em pé (9:16), de ${BRAND_VIDEO_LIMITS.minDurationMs / 1000} a ${BRAND_VIDEO_LIMITS.maxDurationMs / 1000} segundos`;
  if (p.item.format === 'story') return 'Foto em pé (9:16)';
  return 'Foto em pé (4:5)';
}

/** "foto" ou "vídeo", com o artigo: o que o pedido espera. */
export const aMidia = (p: Pick<BrandPhotoRequest, 'media'>): string => (p.media === 'video' ? 'o vídeo' : 'a foto');
export const estaMidia = (p: Pick<BrandPhotoRequest, 'media'>): string => (p.media === 'video' ? 'este vídeo' : 'esta foto');

/** O item do plano que espera a mídia: "O carrossel de sex 04/12, às 18:00" (todos os formatos são masculinos, V121). */
export function oItemDoPedido(p: Pick<BrandPhotoRequest, 'item'>): string {
  const nome: Record<string, string> = { foto: 'post de foto', carrossel: 'carrossel', reels: 'Reels', story: 'Story' };
  return `O ${nome[p.item.format] ?? p.item.format} de ${diaCurto(p.item.day)}, às ${p.item.time}`;
}

/** O porquê do pedido (P48): o porquê do item, como o Estrategista escreveu, e o item que espera a mídia. */
export function porqueDoPedido(p: Pick<BrandPhotoRequest, 'media' | 'item'>): string {
  const porque = p.item.why.trim();
  const ponto = porque && !['.', '!', '?'].includes(porque.at(-1) ?? '') ? `${porque}.` : porque;
  return `${ponto ? `${ponto} ` : ''}${oItemDoPedido(p)} do plano espera ${estaMidia(p)}.`;
}

/** O prazo em palavras, e se ele já passou (a peça ainda não foi feita: dá para ligar, mas o Social media pode usar outra). */
export function prazoDoPedido(p: Pick<BrandPhotoRequest, 'due_at'>, agora: Date): { texto: string; passou: boolean } {
  return { texto: prazoDaFoto(p.due_at), passou: new Date(p.due_at).getTime() <= agora.getTime() };
}

/** O que o seletor de arquivo do pedido aceita: o Reels, só vídeo; o Story, foto ou vídeo (com a função); o resto, foto. */
export function aceitaDoPedido(p: Pick<BrandPhotoRequest, 'media' | 'item'>, comVideo: boolean): string {
  if (p.media === 'video' || p.item.format === 'reels') return TIPOS_DE_VIDEO.join(',');
  if (p.item.format === 'story') return aceita(comVideo);
  return TIPOS_ACEITOS.join(',');
}

/** O rótulo da aba (P48: "A produzir (3)"); sem pedido, só o nome. */
export const rotuloDaAba = (n: number | null): string => (n ? `A produzir (${n})` : 'A produzir');

/** As mídias de Fotos que servem ao pedido (a regra do servidor, `midiaServe`): a mais nova primeiro, como em Fotos. */
export function fotosParaOPedido(fotos: readonly BrandPhoto[], p: Pick<BrandPhotoRequest, 'item'>): BrandPhoto[] {
  return fotos.filter((f) => {
    const tipo = f.kind ?? 'foto_produto';
    if (tipo !== 'foto_produto' && tipo !== 'video') return false;
    if (p.item.format === 'reels') return tipo === 'video';
    if (p.item.format === 'story') return true;
    return tipo === 'foto_produto';
  });
}

/** As recusas que mudam o pedido (ele saiu da lista ou já foi atendido): a tela lê a lista de novo. */
const RELER = new Set(['plano-nao-aprovado', 'item-fora', 'item-com-foto', 'peca-ja-feita', 'pedido-vencido', 'pedido-atendido', 'pedido-nao-encontrado', 'funcao-desligada']);

/** A recusa da ligação em palavras (o motivo do servidor; o 5xx com o código de rastreio, V60) e se pede ler de novo. */
export function erroDaLigacao(p: Problema): { texto: string; reler: boolean } {
  const motivo = p.detail ?? p.errors?.[0]?.message ?? p.title;
  const texto = p.status >= 500 && p.trace_id ? `${motivo} Código de rastreio: ${p.trace_id}` : p.status === 0 ? 'Sem conexão agora. Confira a internet e tente de novo.' : motivo;
  return { texto, reler: RELER.has(p.code) };
}

/** O que a lista do envio diz do pedido que a foto enviada atende. */
export type LigacaoDoEnvio = 'esperando' | 'ligando' | 'ligada' | 'nao_ligou';

export function textoDaLigacao(ligacao: LigacaoDoEnvio, oQue: string, motivo?: string): string {
  if (ligacao === 'esperando') return `Para o pedido "${oQue}": liga quando a conferência terminar.`;
  if (ligacao === 'ligando') return `Ligando ao pedido "${oQue}"…`;
  if (ligacao === 'ligada') return `Ligada ao pedido "${oQue}": o item do plano voltou a ter mídia.`;
  return `Não ligou ao pedido "${oQue}": ${motivo ?? 'tente de novo em A produzir.'} A foto continua em Fotos.`;
}
