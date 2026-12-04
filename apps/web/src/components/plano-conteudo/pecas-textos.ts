import { ACTIONS_BATCH_APPROVE_LIMIT, type ApproveActionsBatchRequest, type BrandPhoto, type ContentPlan, type ContentPlanItem, type ContentPlanPiece, type ContentPlanWeek } from '@liame/contracts';
import { ddmm, quando, somaDias } from '@/components/agenda/textos';
import { erroDaDecisao } from '@/components/aprovacoes/textos';
import type { Prova } from '@/lib/chave-de-acesso';
import type { Problema } from '@/lib/api';
import { diaCurto, emFrase, formatoDoItem } from './textos';

// As peças da semana na tela (mockups/prototipo-plano-conteudo.html, P47 estados 18 e 19, aprovado em 28/11/2026; plano de
// conteúdo, PC6, parte 2; D-PC-3, D-PC-22, D-PC-24 e D-PC-25). Funções puras: o que `GET /v1/content/plans/{id}/pieces`
// manda vira a situação do lote de cada semana e de cada peça, e o que a pessoa marca vira o corpo de
// `POST /v1/actions/approve-batch`. Quem decide é o servidor (tudo ou nada, o hash de cada pedido, a peça de um plano
// aprovado); aqui só se diz o que ele respondeu, e cada recusa volta à peça certa pelo caminho `items.<posição>`.

/** As semanas das peças vão de segunda a domingo, como o servidor (`semanasDoPlano` de `conteudo/pecas.ts`). */
export function semanasDasPecas(p: Pick<ContentPlan, 'from' | 'to'>): string[] {
  const semanas: string[] = [];
  for (let s = segundaDe(p.from); s <= p.to && semanas.length < 6; s = somaDias(s, 7)) semanas.push(s);
  return semanas;
}

/** A segunda-feira da semana do dia. */
export function segundaDe(dia: string): string {
  const d = new Date(`${dia}T12:00:00Z`).getUTCDay();
  return somaDias(dia, -((d + 6) % 7));
}

/** O número da semana no plano (1 em diante), pela segunda-feira dela; 0 fora do plano. */
export function numeroDaSemana(p: Pick<ContentPlan, 'from' | 'to'>, semana: string): number {
  return semanasDasPecas(p).indexOf(semana) + 1;
}

/** Os dias da semana que o plano cobre (a primeira e a última semana podem ser mais curtas): "30/11 a 06/12". */
export function diasDaSemana(p: Pick<ContentPlan, 'from' | 'to'>, semana: string): { de: string; ate: string; texto: string } {
  const fim = somaDias(semana, 6);
  const de = semana > p.from ? semana : p.from;
  const ate = fim < p.to ? fim : p.to;
  return { de, ate, texto: de === ate ? ddmm(de) : `${ddmm(de)} a ${ddmm(ate)}` };
}

/** O endereço da página das peças de uma semana. */
export const enderecoDasPecas = (planoId: string, semana: string): string => `/agenda/pecas?plano=${encodeURIComponent(planoId)}&semana=${encodeURIComponent(semana)}`;

// ------------------------------------------------------------------ instantes (no relógio de quem vê, como o calendário)

const doisDigitos = (n: number): string => String(n).padStart(2, '0');
function localDe(iso: string): { dia: string; hora: string } {
  const d = new Date(iso);
  return { dia: `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`, hora: `${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}` };
}
const hojeDe = (agora: Date): string => localDe(agora.toISOString()).dia;

/** "hoje, às 21:40", "amanhã, às 00:00" ou "quarta, 25/11, às 00:00". */
export function quandoDoInstante(iso: string, agora: Date): string {
  const l = localDe(iso);
  return quando(l.dia, l.hora, hojeDe(agora));
}

/**
 * O prazo da "Foto a produzir" (D-PC-24): o começo do dia do lote é o fim da véspera ("ter 24/11, até 23:59"); na semana da
 * aprovação, a véspera do item às 14h ("dom 29/11, até 14:00").
 */
export function prazoDaFoto(iso: string): string {
  const l = localDe(iso);
  return l.hora === '00:00' ? `${diaCurto(somaDias(l.dia, -1))}, até 23:59` : `${diaCurto(l.dia)}, até ${l.hora}`;
}

// ------------------------------------------------------------------ a peça

/** As situações em que a peça acabou (o servidor não volta a prepará-la). */
const ACABOU = new Set(['pronta', 'barrada', 'fora', 'falhou']);
export const pecaAcabou = (p: Pick<ContentPlanPiece, 'status'>): boolean => ACABOU.has(p.status);

/** A peça entra no lote: pronta, com o pedido esperando a aprovação e o hash do plano que vai junto. */
export const pecaAprovavel = (p: Pick<ContentPlanPiece, 'status' | 'request'>): boolean => p.status === 'pronta' && p.request?.status === 'aguardando_aprovacao' && !!p.request.plan_hash;

/** O pedido aprovado (ou já indo, ou já saído): a peça vai sair, ou saiu. */
const APROVADO = new Set(['aprovada', 'executando', 'executada', 'concluida']);

/** O porquê da peça que saiu do lote, que falhou ou que espera, em palavras (o código fica fora da tela). */
const MOTIVO_DA_PECA: Record<string, string> = {
  hora_passou: 'A hora do item passou antes de a peça ficar pronta.',
  sem_foto_que_sirva: 'A foto a produzir não chegou no prazo, e nenhuma foto de Fotos serve ao item.',
  sem_video_que_sirva: 'O vídeo a produzir não chegou no prazo, e nenhum vídeo de Fotos serve ao item.',
  foto_nao_combina: 'O Social media achou que a foto não combina com a ideia do item.',
  stories_desligados: 'Os Stories estão desligados para esta empresa.',
  videos_desligados: 'Os vídeos estão desligados para esta empresa.',
  grande_demais: 'O pedido ao Social media ficou grande demais.',
  ia_fora_do_ar: 'A IA não respondeu depois de 3 tentativas.',
  erro: 'Não deu para montar o post depois de 3 tentativas.',
  video_preparando: 'O vídeo ainda está sendo preparado para o Instagram.',
  posts_desligados: 'Os posts estão desligados para esta empresa.',
  foto_a_produzir: 'A foto a produzir ainda não chegou.',
  video_a_produzir: 'O vídeo a produzir ainda não chegou.',
  video_montando: 'O Liame está montando o vídeo do Reels com as fotos do produto.',
  limite_de_videos: 'O limite de vídeos montados de hoje acabou: o vídeo do Reels é montado amanhã.',
  montagem_nao_deu: 'Não deu para montar o vídeo do Reels com as fotos, e nenhum vídeo de Fotos serve ao item.',
};

/** O motivo em palavras; o que começa por `ia_` (desligada, no limite) é a IA que espera. */
export function motivoDaPeca(codigo: string | null): string | null {
  if (!codigo) return null;
  if (MOTIVO_DA_PECA[codigo]) return MOTIVO_DA_PECA[codigo]!;
  if (codigo.startsWith('ia_')) return 'A IA está desligada ou no limite agora: a peça espera.';
  return null;
}

/** O que barrou o texto da peça (os itens da conferência do post; o texto barrado não é guardado). */
const BARROU: Record<string, string> = {
  politica_da_empresa: 'a política da empresa não deixa o Social media pedir este post',
  regras_do_post: 'fugia das regras do post (link escrito, hashtags demais, promoção ou valor que não está em Minha marca)',
  regras_da_liame: 'fugia das regras da Liame para todo texto (como dado pessoal, bebida alcoólica ou concorrente)',
  regras_da_marca: 'dizia o que Minha marca pede para nunca dizer',
  numeros: 'trazia um número que não está no item nem em Minha marca',
  dado_pessoal: 'trazia dado pessoal',
};

/** "A conferência barrou o texto: dizia o que Minha marca pede para nunca dizer." */
export function barradaPor(notas: readonly string[]): string {
  const frases = notas.flatMap((n) => (BARROU[n] ? [BARROU[n]!] : []));
  return frases.length ? `A conferência barrou o texto: ${emFrase(frases)}. A peça não sai.` : 'A conferência barrou o texto. A peça não sai.';
}

/** O que mudou na peça (as notas `outra_foto` e `virou_foto`), em frases. */
export function notasDaPeca(p: Pick<ContentPlanPiece, 'status' | 'notes'>): string[] {
  if (p.status === 'barrada') return [];
  const n: string[] = [];
  if (p.notes.includes('outra_foto')) n.push('A foto a produzir não chegou no prazo: a peça usa outra de Fotos.');
  if (p.notes.includes('virou_foto')) n.push('Faltaram fotos do mesmo produto em Fotos: o carrossel saiu como foto.');
  return n;
}

export type SituacaoDaPeca = {
  rotulo: string;
  classe: string;
  /** A frase de baixo; nula quando o selo basta. */
  texto: string | null;
  /** A peça não vai sair (tirada, fora, barrada, falhou, não saiu): o cartão fica tracejado, sem a prévia. */
  fim: boolean;
};

/**
 * A situação de uma peça: antes de a semana abrir, preparando, esperando a foto, pronta (pela situação do pedido em
 * Aprovações), barrada, fora ou falhou. `oQue`: a "Foto a produzir" do item, quando ele tem. `abre`: quando o lote abre.
 */
export function situacaoDaPeca(p: ContentPlanPiece, ctx: { podeAprovar: boolean; abre: string | null; agora: Date; oQue: string | null }): SituacaoDaPeca {
  const motivo = motivoDaPeca(p.reason);
  switch (p.status) {
    case 'no_plano':
      return { rotulo: 'No plano', classe: 'st--espera', texto: ctx.abre ? `A peça chega com o lote, ${quandoDoInstante(ctx.abre, ctx.agora)}.` : 'A peça chega com o lote da semana.', fim: false };
    case 'esperando':
      return { rotulo: 'Preparando', classe: 'st--info', texto: `O Social media está preparando esta peça.${motivo ? ` ${motivo}` : ''}`, fim: false };
    case 'esperando_foto': {
      const falta = ctx.oQue ? `Falta ${p.format === 'reels' ? 'o vídeo' : 'a foto'}: ${ctx.oQue}` : `Falta ${p.format === 'reels' ? 'o vídeo' : 'a foto'} a produzir`;
      const prazo = p.photo_due_at ? `, prazo ${prazoDaFoto(p.photo_due_at)}` : '';
      return { rotulo: p.format === 'reels' ? 'Espera o vídeo' : 'Espera a foto', classe: 'st--aguardando', texto: `${falta}${prazo}. A peça entra sozinha no lote quando ${p.format === 'reels' ? 'ele chegar' : 'ela chegar'}.`, fim: false };
    }
    case 'barrada':
      return { rotulo: 'Barrada', classe: 'st--perigo', texto: barradaPor(p.notes), fim: true };
    case 'fora':
      return { rotulo: 'Fora do lote', classe: 'st--espera', texto: motivo ?? 'O item saiu do lote e não sai.', fim: true };
    case 'falhou':
      return { rotulo: 'Não deu para preparar', classe: 'st--perigo', texto: `${motivo ?? 'O Liame não conseguiu preparar a peça.'} O item não sai.`, fim: true };
    case 'pronta':
      return situacaoDoPedido(p, ctx.podeAprovar);
    default:
      return { rotulo: p.status, classe: 'st--espera', texto: null, fim: false };
  }
}

/** A peça pronta, pela situação do pedido de publicar em Aprovações. */
function situacaoDoPedido(p: ContentPlanPiece, podeAprovar: boolean): SituacaoDaPeca {
  const sai = `${diaCurto(p.day)}, às ${p.time}`;
  switch (p.request?.status) {
    case 'aguardando_aprovacao':
      return { rotulo: podeAprovar ? 'Espera a sua aprovação' : 'Espera a aprovação', classe: 'st--aguardando', texto: `Sai ${sai}, uma vez só, depois de aprovada.`, fim: false };
    case 'aprovada':
      return { rotulo: 'Aprovada', classe: 'st--concluido', texto: `Sai ${sai}.`, fim: false };
    case 'executando':
      return { rotulo: 'Publicando', classe: 'st--info', texto: null, fim: false };
    case 'executada':
    case 'concluida':
      return { rotulo: 'Saiu', classe: 'st--concluido', texto: null, fim: false };
    case 'cancelada':
      return { rotulo: 'Tirada: não sai', classe: 'st--espera', texto: null, fim: true };
    case 'expirada':
      return { rotulo: 'Não saiu', classe: 'st--perigo', texto: 'Ninguém aprovou até a hora.', fim: true };
    case 'falhou':
      return { rotulo: 'Não saiu', classe: 'st--perigo', texto: 'A publicação falhou. O post fica na Agenda, com o motivo.', fim: true };
    case undefined:
      return { rotulo: 'Pronta', classe: 'st--info', texto: 'O pedido desta peça não está em Aprovações.', fim: false };
    default:
      return { rotulo: 'Pronta', classe: 'st--info', texto: null, fim: false };
  }
}

/** O formato da peça pelo item do calendário (o Reels de teste tem o nome dele); sem o item, pelo formato da peça. */
export function formatoDaPeca(p: Pick<ContentPlanPiece, 'format'>, item: Pick<ContentPlanItem, 'format' | 'trial_reel'> | undefined) {
  return formatoDoItem(item ?? { format: p.format, trial_reel: false });
}

// ------------------------------------------------------------------ o lote

export type SituacaoDoLote = {
  rotulo: string;
  classe: string;
  /** As frases da linha do lote, juntas por " · " na tela. */
  linhas: string[];
  /** Quantas peças esperam a aprovação (entram no lote). */
  esperam: number;
  /** O lote já chegou (nenhuma peça sendo preparada; as que esperam a foto entram depois). */
  chegou: boolean;
};

const peca = (n: number): string => (n === 1 ? 'peça' : 'peças');

/**
 * A situação do lote de uma semana (o P47: "No plano · a peça chega até …", "Peça em Aprovações: espera você", "Aprovado"):
 * esperando (a abrir, preparando), chegou (com as peças que esperam a aprovação), aprovado, ou descartado. Quem não aprova
 * lê "esperam a aprovação" (V128).
 */
export function situacaoDoLote(w: ContentPlanWeek, ctx: { podeAprovar: boolean; agora: Date }): SituacaoDoLote {
  const esperam = w.pieces.filter(pecaAprovavel).length;
  const aprovadas = w.pieces.filter((p) => p.status === 'pronta' && APROVADO.has(p.request?.status ?? '')).length;
  const foto = w.pieces.filter((p) => p.status === 'esperando_foto').length;
  const preparando = w.pieces.filter((p) => p.status === 'esperando').length;
  const comFoto = foto ? [`${foto} ${foto === 1 ? 'espera' : 'esperam'} a foto`] : [];
  if (w.status === 'descartada') return { rotulo: 'Descartado', classe: 'st--espera', linhas: ['O plano saiu de aprovado: as peças desta semana não saem'], esperam: 0, chegou: false };
  if (!w.pieces.length) return { rotulo: 'Sem itens', classe: 'st--espera', linhas: ['Nenhum item do calendário nesta semana'], esperam: 0, chegou: false };
  if (w.status === 'a_abrir') {
    return { rotulo: 'Esperando', classe: 'st--espera', linhas: [w.opens_at ? `O lote chega ${quandoDoInstante(w.opens_at, ctx.agora)}` : 'O lote abre depois que o calendário for aprovado'], esperam, chegou: false };
  }
  const chegou = !!w.arrived_at || w.status === 'pronta';
  if (!chegou) {
    const prontas = esperam ? [`${esperam} ${peca(esperam)} já ${esperam === 1 ? 'espera' : 'esperam'} ${ctx.podeAprovar ? 'a sua aprovação' : 'a aprovação'}`] : [];
    return { rotulo: 'Preparando', classe: 'st--info', linhas: [`O Social media está preparando ${preparando || w.pieces.length} ${peca(preparando || w.pieces.length)}`, ...prontas, ...comFoto], esperam, chegou };
  }
  const quandoChegou = w.arrived_at ? [`Chegou ${quandoDoInstante(w.arrived_at, ctx.agora)}`] : [];
  if (esperam) {
    return { rotulo: 'Chegou', classe: 'st--aguardando', linhas: [...quandoChegou, `${esperam} ${peca(esperam)} ${esperam === 1 ? 'espera' : 'esperam'} ${ctx.podeAprovar ? 'a sua aprovação' : 'a aprovação'}`, ...comFoto], esperam, chegou };
  }
  if (aprovadas) return { rotulo: 'Aprovado', classe: 'st--concluido', linhas: [`${aprovadas} ${peca(aprovadas)} ${aprovadas === 1 ? 'aprovada' : 'aprovadas'}`, ...comFoto], esperam, chegou };
  if (foto) return { rotulo: 'Chegou', classe: 'st--aguardando', linhas: [...quandoChegou, ...comFoto], esperam, chegou };
  return { rotulo: 'Nada sai', classe: 'st--espera', linhas: [...quandoChegou, 'Nenhuma peça desta semana vai sair'], esperam, chegou };
}

/** A frase do topo da página, pela situação da semana. */
export function fraseDaSemana(w: ContentPlanWeek, agora: Date): string {
  if (w.status === 'descartada') return 'O plano saiu de aprovado: as peças desta semana não saem.';
  if (w.status === 'a_abrir') return w.opens_at ? `O lote desta semana chega ${quandoDoInstante(w.opens_at, agora)}, 5 dias antes dela. Até lá, cada item fica no plano.` : 'O lote desta semana abre depois que o calendário for aprovado.';
  const primeira = w.first ? ' A semana começava em menos de 5 dias quando o calendário foi aprovado: o lote veio em até 24 horas.' : '';
  if (!w.arrived_at && w.status !== 'pronta') return `O Social media está preparando as peças a partir do calendário aprovado. Esta página lê de novo sozinha.${primeira}`;
  return `Preparadas pelo Social media a partir do calendário aprovado.${w.arrived_at ? ` O lote chegou ${quandoDoInstante(w.arrived_at, agora)}.` : ''}${primeira}`;
}

/** A semana ainda tem peça sendo preparada: a página lê de novo (a fila das peças roda a cada minuto). */
export const semanaPreparando = (w: ContentPlanWeek): boolean => w.status !== 'descartada' && (w.pieces.some((p) => p.status === 'esperando') || (w.status === 'preparando' && !w.arrived_at));

/** As peças que vão no lote: as que entram e que a pessoa não desmarcou, na ordem da semana. */
export function pecasDoLote(w: Pick<ContentPlanWeek, 'pieces'>, desmarcadas: ReadonlySet<string>, comPrevia: (p: ContentPlanPiece) => boolean = () => true): ContentPlanPiece[] {
  return w.pieces.filter((p) => pecaAprovavel(p) && comPrevia(p) && !desmarcadas.has(p.item_id));
}

/** O corpo de `POST /v1/actions/approve-batch`: cada pedido com o hash do plano que a pessoa viu, e a prova. */
export function corpoDoLote(pecas: readonly ContentPlanPiece[], prova: Prova): ApproveActionsBatchRequest {
  return { items: pecas.map((p) => ({ id: p.request!.id, plan_hash: p.request!.plan_hash! })), ...prova };
}

/** O lote cabe numa aprovação (o teto do servidor). */
export const LIMITE_DO_LOTE = ACTIONS_BATCH_APPROVE_LIMIT;

const comMaiuscula = (s: string): string => (s ? `${s.charAt(0).toUpperCase()}${s.slice(1)}` : s);

/**
 * A recusa do lote: 409 `lote-recusado` traz o motivo de cada pedido em `items.<posição>` (a posição no corpo enviado):
 * cada um volta à peça dele, e nenhuma foi aprovada (a confirmação não foi gasta). O código errado vai ao campo; o resto,
 * à frase do bloco. `reler`: a semana mudou por baixo.
 */
export function erroDoLote(p: Problema, enviadas: readonly ContentPlanPiece[]): { texto: string; noCodigo: boolean; reler: boolean; porPeca: Record<string, string> } {
  if (p.code === 'lote-recusado') {
    const porPeca: Record<string, string> = {};
    for (const e of p.errors ?? []) {
      const m = /^items\.(\d+)$/.exec(e.path);
      const alvo = m ? enviadas[Number(m[1])] : undefined;
      if (alvo) porPeca[alvo.item_id] = `Não entrou no lote: ${e.message.replace(/\.$/, '')}.`;
    }
    const n = Object.keys(porPeca).length || (p.errors?.length ?? 1);
    const quantas = n === 1 ? 'uma peça não pode entrar' : `${n} peças não podem entrar`;
    return { texto: `Nenhuma peça foi aprovada: ${quantas} no lote, e o código não foi usado. O motivo está em cada uma: desmarque e aprove de novo.`, noCodigo: false, reler: true, porPeca };
  }
  const d = erroDaDecisao(p);
  const texto = p.status >= 500 && p.trace_id ? `${p.detail ?? p.title} Código de rastreio: ${p.trace_id}` : d.texto;
  return { texto: comMaiuscula(texto), noCodigo: d.noCodigo, reler: d.recarregar, porPeca: {} };
}

/** O motivo que vai na recusa do pedido da peça tirada (fica no pedido e na auditoria). */
export const MOTIVO_DE_TIRAR = 'Tirada do lote da semana';

// ------------------------------------------------------------------ a foto que chegou

/** A foto de Fotos serve ao item (como o servidor, `midiaServe`): o Reels pede um vídeo; a foto e o carrossel, uma foto; o Story, os dois. */
export function fotoServe(formato: string, f: Pick<BrandPhoto, 'kind'>): boolean {
  const tipo = f.kind ?? 'foto_produto';
  if (tipo !== 'foto_produto' && tipo !== 'video') return false;
  if (formato === 'reels') return tipo === 'video';
  if (formato === 'story') return true;
  return tipo === 'foto_produto';
}

/** As fotos de Fotos que servem ao item, na ordem de Fotos (a mais nova primeiro). */
export function fotosQueServem(fotos: readonly BrandPhoto[], formato: string): BrandPhoto[] {
  return fotos.filter((f) => fotoServe(formato, f));
}

export type FotoDoItem =
  | { estado: 'falta'; prazo: string | null; podeMarcar: boolean }
  | { estado: 'chegou' | 'outra' | 'saiu' | 'pronta'; texto: string };

/**
 * A "Foto a produzir" de um item do calendário aprovado, pela peça (D-PC-24): chegou (marcada), não chegou no prazo (a
 * peça usa outra de Fotos, ou o item saiu), ou ainda falta (com o prazo da peça, que é o de agora). Marcar só enquanto a
 * peça não acabou (`peca-ja-feita`).
 */
export function fotoDoItem(peca: ContentPlanPiece): FotoDoItem {
  if (peca.produced_photo_id) return { estado: 'chegou', texto: 'Chegou em Fotos e está ligada ao item.' };
  if (pecaAcabou(peca)) {
    if (peca.notes.includes('outra_foto')) return { estado: 'outra', texto: 'Não chegou no prazo: a peça usa outra de Fotos.' };
    if (peca.status === 'fora' || peca.status === 'falhou' || peca.status === 'barrada') {
      const motivo = peca.status === 'fora' ? motivoDaPeca(peca.reason) : null;
      return { estado: 'saiu', texto: `${motivo ? `${motivo} ` : ''}O item saiu do lote.` };
    }
    return { estado: 'pronta', texto: 'A peça já ficou pronta com a mídia de Fotos.' };
  }
  return { estado: 'falta', prazo: peca.photo_due_at ? prazoDaFoto(peca.photo_due_at) : null, podeMarcar: true };
}

/** A recusa de marcar a foto: o que pede ler de novo (a peça mudou, o plano saiu de aprovado). */
export function erroDaFoto(p: Problema): { texto: string; reler: boolean } {
  const texto = p.status >= 500 && p.trace_id ? `${p.detail ?? p.title} Código de rastreio: ${p.trace_id}` : (p.detail ?? p.errors?.[0]?.message ?? p.title);
  // A PC3, parte 2, acrescentou à ligação a hora do item que passou e a foto já ligada por Fotos › A produzir.
  return { texto, reler: ['plano-nao-aprovado', 'item-com-foto', 'peca-ja-feita', 'nao-encontrado', 'funcao-desligada', 'pedido-vencido', 'pedido-atendido'].includes(p.code) };
}

/** As peças de uma resposta, pelo item (para a "Foto a produzir" do calendário). */
export function pecasPorItem(weeks: readonly ContentPlanWeek[]): Map<string, ContentPlanPiece> {
  return new Map(weeks.flatMap((w) => w.pieces.map((p) => [p.item_id, p] as const)));
}

/** A resposta de marcar a foto traz só a semana do item: ela entra no lugar da mesma semana. */
export function juntarSemanas(antes: readonly ContentPlanWeek[], novas: readonly ContentPlanWeek[]): ContentPlanWeek[] {
  const porInicio = new Map(novas.map((w) => [w.start, w]));
  return antes.map((w) => porInicio.get(w.start) ?? w);
}
