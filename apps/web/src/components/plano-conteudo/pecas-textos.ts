import {
  ACTIONS_BATCH_APPROVE_LIMIT,
  type ApproveActionsBatchRequest,
  type ApproveAndScheduleContentPlanRequest,
  type ApproveAndScheduleContentPlanResponse,
  type BrandPhoto,
  CONTENT_PLAN_SCHEDULE_LIMIT,
  type ContentPlan,
  type ContentPlanItem,
  type ContentPlanPiece,
  type ContentPlanPiecesResponse,
  type ContentPlanWeek,
} from '@liame/contracts';
import { ddmm, quando, somaDias } from '@/components/agenda/textos';
import { erroDaDecisao } from '@/components/aprovacoes/textos';
import type { Prova } from '@/lib/chave-de-acesso';
import type { Problema } from '@/lib/api';
import { diaCurto, emFrase, formatoDoItem, produtoEmPalavras, TROCAS_POR_PLANO } from './textos';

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

/**
 * O que mudou na peça, em frases: `outra_foto`, `virou_foto` e o vídeo do Reels montado pelo Liame (PC12): com os melhores
 * trechos dos vídeos do produto (`video_trechos`, parte 2) ou, sem os trechos, com as fotos (`video_montado`, parte 1).
 */
export function notasDaPeca(p: Pick<ContentPlanPiece, 'status' | 'notes'>): string[] {
  if (p.status === 'barrada') return [];
  const n: string[] = [];
  if (p.notes.includes('outra_foto')) n.push('A foto a produzir não chegou no prazo: a peça usa outra de Fotos.');
  if (p.notes.includes('virou_foto')) n.push('Faltaram fotos do mesmo produto em Fotos: o carrossel saiu como foto.');
  if (p.notes.includes('video_trechos')) n.push('Vídeo montado com os melhores trechos dos vídeos do produto.');
  else if (p.notes.includes('video_montado')) n.push('Vídeo montado com as fotos do produto.');
  // O texto na imagem do Story (PC19): o do Liame não passou na conferência, ou a IA não respondeu; sai só com a foto.
  if (p.notes.includes('story_sem_texto')) n.push('O texto na imagem ficou de fora (a conferência barrou ou a IA não respondeu): o Story sai só com a foto.');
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
  // A peça agendada pela aprovação única que parou na conferência antes de publicar (PC13): o aviso vem à parte, com cada item.
  if (paradaNaConferencia(p)) return { rotulo: 'Parado na conferência', classe: 'st--perigo', texto: null, fim: false };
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
      // A agendada pelo "Aprovar e agendar" (PC13) passa de novo pela conferência antes de sair.
      return p.scheduled_at
        ? { rotulo: 'Agendada', classe: 'st--concluido', texto: `Sai ${sai}, depois da conferência de antes de publicar.`, fim: false }
        : { rotulo: 'Aprovada', classe: 'st--concluido', texto: `Sai ${sai}.`, fim: false };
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

/** A frase da semana no calendário proposto com a aprovação única (PC13): as peças se fazem junto com o calendário. */
export function fraseDaSemanaProposta(w: ContentPlanWeek): string {
  return semanaPreparando(w)
    ? 'O Social media está fazendo as peças junto com o calendário proposto. Esta página lê de novo sozinha.'
    : 'Feitas pelo Social media junto com o calendário proposto. Nada sai antes da aprovação.';
}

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

// ------------------------------------------------------------------ outro texto (P47; D-PC-23)

/**
 * "Outro texto" na peça, pela regra do servidor (`PlanoDeConteudoService.outroTexto`, V74): a peça pronta que espera a
 * aprovação, fora do Story (sem legenda; o texto curto na imagem não muda por aqui, ERR-320), com troca sobrando no plano
 * (o teto de 20, D-PC-23).
 */
export const pecaComOutroTexto = (p: Pick<ContentPlanPiece, 'status' | 'request' | 'format'>, trocasUsadas: number): boolean =>
  pecaAprovavel(p) && p.format !== 'story' && trocasUsadas < TROCAS_POR_PLANO;

/** O que a confirmação na linha diz antes de pedir: o texto de agora sai e a troca conta. */
export const fraseDoOutroTexto = (trocasUsadas: number): string =>
  `Pedir outro texto ao Social media? O texto de agora sai, também o que foi editado à mão, e a peça volta para a aprovação quando o novo ficar pronto. Conta como uma troca deste plano (usadas: ${trocasUsadas} de ${TROCAS_POR_PLANO}).`;

/** O aviso depois do pedido, com as trocas que o servidor devolveu. */
export const avisoDoOutroTexto = (trocasUsadas: number): string =>
  `Outro texto pedido. A peça volta para a aprovação quando o Social media terminar. Trocas usadas neste plano: ${trocasUsadas} de ${TROCAS_POR_PLANO}.`;

/** A recusa do "Outro texto" fica na peça; a que diz que a peça ou o plano mudou lê a semana de novo. */
export function erroDoOutroTexto(p: Problema): { texto: string; reler: boolean } {
  const texto = p.status >= 500 && p.trace_id ? `${p.detail ?? p.title} Código de rastreio: ${p.trace_id}` : (p.detail ?? p.errors?.[0]?.message ?? p.title);
  return { texto, reler: ['plano-nao-editavel', 'item-fora', 'peca-sem-texto', 'peca-aprovada', 'peca-nao-pronta', 'trocas-esgotadas', 'nao-encontrado', 'funcao-desligada'].includes(p.code) };
}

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

// ------------------------------------------------------------------ a aprovação única (PC13; P51; só com `criacao_ia`)

/**
 * O plano usa a aprovação única (a função `criacao_ia` ligada para a marca). Nenhuma rota diz a função; a leitura das peças
 * diz por ela: no calendário proposto, o servidor só devolve peças com a função; no aprovado, a peça agendada pelo
 * "Aprovar e agendar" (`scheduled_at`) só existe com ela. Sem isso, a tela segue como antes (o lote de cada semana).
 */
export function comAprovacaoUnica(r: Pick<ContentPlanPiecesResponse, 'plan_status' | 'weeks'>): boolean {
  if (r.plan_status === 'proposto') return r.weeks.some((w) => w.pieces.length > 0);
  if (r.plan_status === 'aprovado') return r.weeks.some((w) => w.pieces.some((p) => p.scheduled_at !== null));
  return false;
}

/**
 * Os itens que vão no "Aprovar e agendar": a peça pronta, com o pedido esperando a aprovação e o hash que a tela mostrou, na
 * ordem do plano. Com a decisão de cada item (PC14, parte 2), só os decididos (`decididos`: o aceito e o editado).
 */
export function pecasParaAgendar(weeks: readonly ContentPlanWeek[], decididos: ReadonlySet<string> | null = null): ContentPlanPiece[] {
  return weeks
    .filter((w) => w.status !== 'descartada')
    .flatMap((w) => w.pieces.filter((p) => pecaAprovavel(p) && p.scheduled_at === null && (!decididos || decididos.has(p.item_id))));
}

/** O corpo de `POST /v1/content/plans/{id}/approve-and-schedule`: cada item com o `plan_hash` do pedido da peça que a tela mostrou, e a prova. */
export function corpoDeAgendar(pecas: readonly ContentPlanPiece[], prova: Prova): ApproveAndScheduleContentPlanRequest {
  return { items: pecas.map((p) => ({ item_id: p.item_id, plan_hash: p.request!.plan_hash! })), ...prova };
}

/** Quantos itens cabem numa aprovação (o teto do servidor; um calendário cabe inteiro). */
export const LIMITE_DE_AGENDAR = CONTENT_PLAN_SCHEDULE_LIMIT;

const ainda = (p: Pick<ContentPlanPiece, 'day' | 'time'>, agora: Date): boolean => new Date(`${p.day}T${p.time}:00`) > agora;

/**
 * O que fica de fora antes de aprovar e se aprova depois (P51: "Ficam de fora e são aprovados depois, sozinhos ou juntos"):
 * a peça esperando o material e a que ainda está sendo feita, só nos itens cuja hora não passou (como o `left_out`).
 */
export function deForaAntes(weeks: readonly ContentPlanWeek[], agora: Date): string[] {
  const pecas = weeks.filter((w) => w.status !== 'descartada').flatMap((w) => w.pieces.filter((p) => ainda(p, agora)));
  const material = pecas.filter((p) => p.status === 'esperando_foto').length;
  const fazendo = pecas.filter((p) => p.status === 'esperando' || p.status === 'no_plano').length;
  const fora: string[] = [];
  if (material) fora.push(`${material} esperando material`);
  if (fazendo) fora.push(`${fazendo} com a peça sendo feita`);
  return fora;
}

/** O que ficou de fora depois da aprovação e ainda pode entrar (o "Ainda esperam" do P51), pelo `left_out` do servidor. */
export function aindaEsperam(l: ApproveAndScheduleContentPlanResponse['left_out']): string[] {
  const e: string[] = [];
  if (l.waiting_material) e.push(`${l.waiting_material} esperando material`);
  if (l.in_production) e.push(`${l.in_production} com a peça sendo feita`);
  if (l.ready_not_sent) e.push(`${l.ready_not_sent} ${l.ready_not_sent === 1 ? 'que ficou pronta' : 'que ficaram prontas'} depois que você abriu a página`);
  return e;
}

/** O que ficou de fora e não sai sem mudar o item (a peça que não ficou pronta, o item tirado). */
export function naoSaem(l: ApproveAndScheduleContentPlanResponse['left_out']): string[] {
  const e: string[] = [];
  if (l.not_ready) e.push(`${l.not_ready} que não ${l.not_ready === 1 ? 'ficou pronta' : 'ficaram prontas'}`);
  if (l.removed) e.push(`${l.removed} ${l.removed === 1 ? 'tirado' : 'tirados'} do calendário`);
  return e;
}

/**
 * A faixa depois do "Aprovar e agendar" (P51): quantos foram agendados, o que já estava agendado (a repetição não é erro: o
 * servidor não agenda de novo nem gasta o código) e o que ficou de fora, por motivo.
 */
export function resultadoDeAgendar(r: Pick<ApproveAndScheduleContentPlanResponse, 'scheduled' | 'already_scheduled' | 'left_out'>): { titulo: string; texto: string } {
  const n = r.scheduled.length;
  const k = r.already_scheduled.length;
  const partes: string[] = [];
  if (n) partes.push('Cada um sai na hora marcada, depois da conferência de antes de publicar.');
  if (k && n) partes.push(k === 1 ? 'Um já estava agendado por uma aprovação anterior.' : `${k} já estavam agendados por uma aprovação anterior.`);
  if (k && !n) partes.push(`${k === 1 ? 'O item já estava agendado' : `Os ${k} itens já estavam agendados`} por uma aprovação anterior: nada foi agendado de novo, e o código não foi usado.`);
  const esperam = aindaEsperam(r.left_out);
  if (esperam.length) partes.push(`Ainda esperam: ${esperam.join(' · ')}; quando ficarem prontos, aparecem em "Aprovar e agendar".`);
  const saem = naoSaem(r.left_out);
  if (saem.length) partes.push(`Não saem: ${saem.join(' · ')}.`);
  const titulo = n ? `${n} ${n === 1 ? 'item agendado' : 'itens agendados'}` : k ? 'Nada novo para agendar' : 'Nada foi agendado';
  return { titulo, texto: partes.join(' ') };
}

/** Um item recusado pelo servidor, na lista do bloco: "Reels de ter 01/12, 18:00: a peça mudou depois que você abriu." */
export type ItemRecusado = { itemId: string; texto: string };

/**
 * A recusa do "Aprovar e agendar": 409 `itens-recusados` traz o motivo de cada item em `items.<posição>` (a posição no corpo
 * enviado), nada foi agendado e o código não foi gasto; a página lê as peças de novo. O código errado vai ao campo; a função
 * desligada e o plano que mudou de situação pedem ler de novo.
 */
export function erroDeAgendar(p: Problema, enviadas: readonly ContentPlanPiece[]): { texto: string; noCodigo: boolean; reler: boolean; recusados: ItemRecusado[] } {
  if (p.code === 'itens-recusados') {
    const recusados: ItemRecusado[] = [];
    for (const e of p.errors ?? []) {
      const m = /^items\.(\d+)$/.exec(e.path);
      const alvo = m ? enviadas[Number(m[1])] : undefined;
      if (alvo) recusados.push({ itemId: alvo.item_id, texto: `${formatoDaPeca(alvo, undefined).nome} de ${diaCurto(alvo.day)}, ${alvo.time}: ${e.message.replace(/\.$/, '')}.` });
    }
    const n = recusados.length || (p.errors?.length ?? 1);
    const quantos = n === 1 ? 'um item não pode ser aprovado assim' : `${n} itens não podem ser aprovados assim`;
    return { texto: `Nada foi agendado, e o código não foi usado: ${quantos}. O motivo de cada um está na lista, e a página leu as peças de novo: confira e aprove de novo.`, noCodigo: false, reler: true, recusados };
  }
  const d = erroDaDecisao(p);
  const texto = p.status >= 500 && p.trace_id ? `${p.detail ?? p.title} Código de rastreio: ${p.trace_id}` : d.texto;
  const reler = d.recarregar || ['funcao-desligada', 'plano-nao-aprovavel', 'plano-vazio'].includes(p.code);
  return { texto: comMaiuscula(texto), noCodigo: d.noCodigo, reler, recusados: [] };
}

// ------------------------------------------------------------------ a conferência antes de publicar (PC13; §18.7)

/** A peça agendada parou na conferência antes de publicar: algum dos quatro itens falhou, e o post não sai. */
export const paradaNaConferencia = (p: Pick<ContentPlanPiece, 'pre_publish_check'>): boolean => !!p.pre_publish_check?.failed.length;

/** As peças de hoje que pararam na conferência (a faixa do calendário; as de outros dias ficam com a etiqueta no item). */
export function paradasDeHoje(weeks: readonly ContentPlanWeek[], hoje: string): ContentPlanPiece[] {
  return weeks.flatMap((w) => w.pieces.filter((p) => p.day === hoje && paradaNaConferencia(p)));
}

/** O título da faixa do item parado (P51): "O Reels de hoje, 18:00, parou antes de publicar" ("A Foto", no feminino). */
export function tituloDoParado(p: Pick<ContentPlanPiece, 'format' | 'day' | 'time'>, item: Pick<ContentPlanItem, 'format' | 'trial_reel'> | undefined, hoje: string): string {
  const nome = formatoDaPeca(p, item).nome;
  return `${nome === 'Foto' ? 'A' : 'O'} ${nome} ${p.day === hoje ? 'de hoje' : `de ${diaCurto(p.day)}`}, ${p.time}, parou antes de publicar`;
}

/**
 * Os quatro itens da conferência, na ordem do servidor (`MOTIVOS_DA_CONFERENCIA`), com o que cada falha quer dizer e o que
 * conferir (as regras que mudaram não têm o que conferir: o texto passa de novo pela conferência no post novo).
 */
const ITENS_DA_CONFERENCIA: ReadonlyArray<{ codigo: string; rotulo: string; falhou: (produto: string | null) => string; fazer: string | null }> = [
  {
    codigo: 'produto_fora_de_venda',
    rotulo: 'O produto está à venda (R7)',
    falhou: (produto) => (produto ? `o produto ${produto} está pausado ou saiu do cardápio no Regem (R7)` : 'o produto do post está pausado ou saiu do cardápio no Regem (R7)'),
    fazer: 'confira o produto no Regem',
  },
  { codigo: 'midia_fora_de_fotos', rotulo: 'A mídia continua em Fotos', falhou: () => 'a foto ou o vídeo do post saiu de Fotos', fazer: 'confira a mídia em Fotos' },
  { codigo: 'conta_desconectada', rotulo: 'A conta continua conectada', falhou: () => 'a conta de um canal do post não está conectada à marca', fazer: 'confira em Contas conectadas' },
  { codigo: 'regras_mudaram', rotulo: 'A versão das regras é a mesma da aprovação', falhou: () => 'as regras de texto do Liame mudaram depois que a peça foi feita, e o texto precisa passar pela conferência de novo', fazer: null },
];

/**
 * O produto do item parado em palavras: o nome que a conferência guardou (`pre_publish_check.product`, PC14: o código e o
 * nome das vendas, quando o servidor o tem), senão o que a tela já sabe (pelo ranking, que pode ter só o código), senão o
 * código que a conferência guardou. A hora da pausa o servidor não sabe: a tela não a mostra.
 */
export function produtoDoParado(p: Pick<ContentPlanPiece, 'pre_publish_check'>, produto: string | null): string | null {
  const doServidor = p.pre_publish_check?.product;
  if (doServidor?.name) return produtoEmPalavras(doServidor.code, new Map([[doServidor.code, doServidor.name]]));
  if (produto) return produto;
  return doServidor ? produtoEmPalavras(doServidor.code, new Map()) : null;
}

/**
 * A tela usa a aprovação única (PC13)? Desde a PC14 o detalhe diz a função (`creation_ai`), e ela vale; sem o campo (o
 * servidor de antes), a dedução pelas peças (`comAprovacaoUnica`) ou a função já vista neste plano. Só no calendário
 * proposto e no aprovado.
 */
export function usaAprovacaoUnica(o: { funcao: boolean | undefined; pelasPecas: boolean; vistaNestePlano: boolean; status: string }): boolean {
  if (o.status !== 'proposto' && o.status !== 'aprovado') return false;
  return o.funcao ?? (o.pelasPecas || o.vistaNestePlano);
}

/** Cada item da conferência antes de publicar, com passou ou falhou e, no que falhou, o porquê (P51: a lista com ✓ e ✗). */
export function conferenciaAntesDePublicar(p: Pick<ContentPlanPiece, 'pre_publish_check'>, produto: string | null = null): Array<{ codigo: string; rotulo: string; ok: boolean; nota: string | null }> {
  const falhas = new Set(p.pre_publish_check?.failed ?? []);
  const oProduto = produtoDoParado(p, produto);
  return ITENS_DA_CONFERENCIA.map((i) => {
    const ok = !falhas.has(i.codigo);
    const nota = ok ? null : i.falhou(oProduto);
    return { codigo: i.codigo, rotulo: i.rotulo, ok, nota: nota ? `${nota.charAt(0).toUpperCase()}${nota.slice(1)}.` : null };
  });
}

/**
 * O aviso do item parado (P51): o que falhou, que o post não sai e que nada muda sozinho, com o que a pessoa pode fazer
 * agora. Um código que a tela não conhece conta como "um item da conferência" (a lista de cima não o mostra).
 */
export function avisoDoParado(p: Pick<ContentPlanPiece, 'pre_publish_check'>, produto: string | null = null): string {
  const falhas = p.pre_publish_check?.failed ?? [];
  const conhecidas = ITENS_DA_CONFERENCIA.filter((i) => falhas.includes(i.codigo));
  const oProduto = produtoDoParado(p, produto);
  const motivos = conhecidas.map((i) => i.falhou(oProduto));
  if (falhas.length > conhecidas.length) motivos.push('outro item da conferência falhou');
  const fazer = [...conhecidas.flatMap((i) => (i.fazer ? [i.fazer] : [])), 'faça um post novo na Agenda, se ainda quiser este conteúdo'];
  return `Parou na conferência de antes de publicar: ${emFrase(motivos)}. O post não sai, e nada muda sozinho: ${emFrase(fazer)}.`;
}
