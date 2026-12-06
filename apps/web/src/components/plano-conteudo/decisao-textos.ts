import {
  CONTENT_PLAN_HASHTAGS_MAX,
  CONTENT_PLAN_REMOVAL_NOTE_MAX,
  CONTENT_PLAN_REMOVAL_REASONS,
  CONTENT_PLAN_TEXT_MAX,
  type ContentPlanItem,
  type ContentPlanPiece,
  type EditContentPlanItemRequest,
  type EditContentPlanItemResponse,
} from '@liame/contracts';
import type { Problema } from '@/lib/api';

/** O código do motivo da recusa (o `index` do pacote exporta só a lista; o tipo sai dela). */
type ContentPlanRemovalReason = (typeof CONTENT_PLAN_REMOVAL_REASONS)[number];

// A decisão de cada item na tela (mockups/prototipo-plano-cria-com-ia.html, P51 aprovado em 04/12/2026; plano de conteúdo,
// PC14, parte 2; só com a função `criacao_ia`, menos o motivo da recusa, que vale sempre): o selo da decisão, o motivo da
// recusa, quem pode ser aceito, o "Aceitar todos", o que o "Aprovar e agendar" leva e a edição à mão (o corpo só com o que
// mudou, a resposta e as recusas campo a campo). O servidor decide; aqui, o que a tela escreve e manda.

/** Os motivos da recusa, como a pessoa lê (o código fica no servidor). */
export const NOME_DO_MOTIVO: Record<ContentPlanRemovalReason, string> = {
  nao_combina_com_a_marca: 'Não combina com a marca',
  nao_quero_este_produto_agora: 'Não quero este produto agora',
  imagem_nao_ficou_boa: 'A imagem não ficou boa',
  dia_ou_hora_nao_servem: 'O dia ou a hora não servem',
  outro_motivo: 'Outro motivo',
};
export const MOTIVOS_DA_RECUSA = CONTENT_PLAN_REMOVAL_REASONS;
export const NOTA_DA_RECUSA_MAX = CONTENT_PLAN_REMOVAL_NOTE_MAX;
export const TEXTO_MAX = CONTENT_PLAN_TEXT_MAX;
export const HASHTAGS_MAX = CONTENT_PLAN_HASHTAGS_MAX;

const ehMotivo = (m: string | null | undefined): m is ContentPlanRemovalReason => !!m && (CONTENT_PLAN_REMOVAL_REASONS as readonly string[]).includes(m);

export type DecisaoNaTela = 'sem_decisao' | 'aceito' | 'editado' | 'recusado';

/** A decisão do item: o tirado é o recusado; o resto, pelo campo `decision`. */
export function decisaoDoItem(i: Pick<ContentPlanItem, 'status' | 'decision'>): DecisaoNaTela {
  if (i.status === 'tirado') return 'recusado';
  if (i.decision === 'aceito') return 'aceito';
  if (i.decision === 'editado') return 'editado';
  return 'sem_decisao';
}

/** O selo da decisão no cartão e na gaveta (P51: "Proposto: espera a sua decisão", "Aceito", "Editado por você", "Recusado"). */
export function seloDaDecisao(i: Pick<ContentPlanItem, 'status' | 'decision'>): { rotulo: string; classe: string } {
  switch (decisaoDoItem(i)) {
    case 'aceito':
      return { rotulo: 'Aceito', classe: 'st--concluido' };
    case 'editado':
      return { rotulo: 'Editado por você', classe: 'st--info' };
    case 'recusado':
      return { rotulo: 'Recusado', classe: 'st--espera' };
    default:
      return { rotulo: 'Sem decisão', classe: 'st--aguardando' };
  }
}

/** O motivo do item tirado, na frase do cartão e da gaveta ("Não combina com a marca: “A foto saiu escura.”"); nulo sem motivo. */
export function motivoDaRecusa(i: Pick<ContentPlanItem, 'status' | 'removal'>): string | null {
  if (i.status !== 'tirado' || !i.removal) return null;
  const nome = ehMotivo(i.removal.reason) ? NOME_DO_MOTIVO[i.removal.reason] : null;
  const nota = i.removal.note?.trim() || null;
  if (nome && nota) return `${nome}: “${nota}”`;
  return nome ?? (nota ? `“${nota}”` : null);
}

/** A peça pronta e ainda não agendada (o servidor aceita só com a peça pronta: 409 `peca-nao-pronta`). */
const pecaPronta = (p: Pick<ContentPlanPiece, 'status' | 'scheduled_at'> | null | undefined): boolean => !!p && p.status === 'pronta' && p.scheduled_at === null;

/** O item pode ser aceito: no calendário, sem decisão e com a peça pronta, ainda não agendada. */
export function podeAceitar(i: Pick<ContentPlanItem, 'status' | 'decision'>, peca: Pick<ContentPlanPiece, 'status' | 'scheduled_at'> | null | undefined): boolean {
  return decisaoDoItem(i) === 'sem_decisao' && pecaPronta(peca);
}

/** O aceite se desfaz até o item ser agendado (o editado não volta pelo "Desfazer": 409 `edicao-nao-desfaz`). */
export function podeDesfazerAceite(i: Pick<ContentPlanItem, 'status' | 'decision'>, peca: Pick<ContentPlanPiece, 'scheduled_at'> | null | undefined): boolean {
  return decisaoDoItem(i) === 'aceito' && !peca?.scheduled_at;
}

/** Os itens que o "Aceitar todos" aceita (a mesma régua do servidor): sem decisão, com a peça pronta e não agendada. */
export function aceitaveis(itens: readonly ContentPlanItem[], pecaDoItem: ReadonlyMap<string, ContentPlanPiece> | null): string[] {
  return itens.filter((i) => podeAceitar(i, pecaDoItem?.get(i.id))).map((i) => i.id);
}

/** O aviso do "Aceitar todos" (P51), com o "Desfazer" ao lado. */
export function avisoDoAceitarTodos(n: number): { titulo: string; texto: string } {
  return { titulo: n === 1 ? '1 item aceito.' : `${n} itens aceitos.`, texto: 'Os que esperam material ou alteração ficam de fora.' };
}

/**
 * O que o "Aprovar e agendar" leva e o que fica de fora pela decisão (P51): só o aceito e o editado entram; o sem decisão e
 * o recusado ficam de fora, contados. `prontas` são as peças que a tela mandaria (prontas, esperando a aprovação).
 */
export function contaDaDecisao(prontas: readonly Pick<ContentPlanPiece, 'item_id'>[], itens: readonly ContentPlanItem[]): { aceitos: number; editados: number; semDecisao: number; recusados: number } {
  const porId = new Map(itens.map((i) => [i.id, i]));
  let aceitos = 0;
  let editados = 0;
  let semDecisao = 0;
  for (const p of prontas) {
    const d = porId.get(p.item_id);
    if (!d) continue;
    const x = decisaoDoItem(d);
    if (x === 'aceito') aceitos += 1;
    else if (x === 'editado') editados += 1;
    else if (x === 'sem_decisao') semDecisao += 1;
  }
  return { aceitos, editados, semDecisao, recusados: itens.filter((i) => i.status === 'tirado').length };
}

/** Os itens que entram no "Aprovar e agendar" pela decisão: o aceito e o editado, no calendário. */
export function itensDecididos(itens: readonly Pick<ContentPlanItem, 'id' | 'status' | 'decision'>[]): Set<string> {
  return new Set(itens.filter((i) => decisaoDoItem(i) === 'aceito' || decisaoDoItem(i) === 'editado').map((i) => i.id));
}

/** "Leva 3 aceitos e 1 editado por você, com a peça pronta." (P51). */
export function linhaDoQueLeva(c: { aceitos: number; editados: number }): string {
  const partes: string[] = [];
  if (c.aceitos) partes.push(`${c.aceitos} ${c.aceitos === 1 ? 'aceito' : 'aceitos'}`);
  if (c.editados) partes.push(`${c.editados} ${c.editados === 1 ? 'editado' : 'editados'} por você`);
  return `Leva ${partes.join(' e ')}, com a peça pronta.`;
}

/** O que fica de fora pela decisão, na lista do bloco ("2 sem decisão", "1 recusado, que não sai"). */
export function foraPelaDecisao(c: { semDecisao: number; recusados: number }): string[] {
  const fora: string[] = [];
  if (c.semDecisao) fora.push(`${c.semDecisao} sem decisão`);
  if (c.recusados) fora.push(c.recusados === 1 ? '1 recusado, que não sai' : `${c.recusados} recusados, que não saem`);
  return fora;
}

// ------------------------------------------------------------------ a edição à mão

/** As hashtags, como o servidor conta (`#` e letras, números ou `_`). */
const HASHTAG = /#[\p{L}\p{N}_]+/gu;
const HASHTAG_INTEIRA = /^#[\p{L}\p{N}_]{1,100}$/u;

/** O texto do post separado em texto e hashtags (a edição mostra os dois campos; o servidor junta as hashtags no fim). */
export function separarHashtags(texto: string): { base: string; hashtags: string } {
  const tags = texto.match(HASHTAG) ?? [];
  const base = texto
    .replace(HASHTAG, '')
    .split('\n')
    .map((l) => l.replace(/[ \t]+/g, ' ').trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { base, hashtags: tags.join(' ') };
}

/** As hashtags do campo, separadas por espaço (vazio = nenhuma). */
export const listaDeHashtags = (campo: string): string[] => campo.split(/\s+/).filter(Boolean);

/** O texto inteiro do post, como o servidor grava: o texto e, depois de uma linha em branco, as hashtags. */
export function textoComHashtags(base: string, hashtags: readonly string[]): string {
  const limpo = base.trim();
  if (!hashtags.length) return limpo;
  return limpo ? `${limpo}\n\n${hashtags.join(' ')}` : hashtags.join(' ');
}

/** As letras como o servidor conta (um emoji conta um). */
export const letras = (t: string): number => Array.from(t).length;

/** Os campos do diálogo "Editar". */
export type CamposDaEdicao = {
  day: string;
  time: string;
  format: string;
  photoId: string | null;
  texto: string;
  hashtags: string;
  /** A capa do Reels: a do próprio vídeo, um quadro (em segundos) ou uma foto de Fotos. */
  capa: 'video' | 'quadro' | 'foto';
  quadroSeg: string;
  capaFotoId: string | null;
};

/** Os campos de partida: o item como está, o texto da peça (sem ele, vazio) e a capa guardada. */
export function camposDoItem(i: ContentPlanItem, textoDaPeca: string | null): CamposDaEdicao {
  const t = separarHashtags(textoDaPeca ?? '');
  const capa = i.cover_photo_id ? 'foto' : i.cover_offset_ms !== null && i.cover_offset_ms !== undefined ? 'quadro' : 'video';
  return {
    day: i.day,
    time: i.time,
    format: i.format,
    photoId: i.photo_id,
    texto: t.base,
    hashtags: t.hashtags,
    capa,
    quadroSeg: i.cover_offset_ms !== null && i.cover_offset_ms !== undefined ? String(i.cover_offset_ms / 1000) : '',
    capaFotoId: i.cover_photo_id ?? null,
  };
}

/** Os erros que a tela vê antes de mandar (o servidor confere de novo): a hashtag, as 5, o tamanho e o quadro da capa. */
export function errosLocais(c: CamposDaEdicao): Record<string, string> {
  const e: Record<string, string> = {};
  const tags = listaDeHashtags(c.hashtags);
  if (tags.some((t) => !HASHTAG_INTEIRA.test(t))) e.hashtags = 'Cada hashtag começa com # e não tem espaço.';
  else if (tags.length > HASHTAGS_MAX) e.hashtags = `Até ${HASHTAGS_MAX} hashtags (R2).`;
  if (letras(textoComHashtags(c.texto, tags)) > TEXTO_MAX) e.text = `O texto vai até ${TEXTO_MAX.toLocaleString('pt-BR')} letras.`;
  if (!c.day) e.day = 'Escolha o dia.';
  if (!c.time) e.time = 'Escolha a hora.';
  if (c.format === 'reels' && c.capa === 'quadro') {
    const s = Number(c.quadroSeg.replace(',', '.'));
    if (c.quadroSeg.trim() === '' || !Number.isFinite(s) || s < 0 || s > 900) e.cover_offset_ms = 'Diga o segundo do vídeo, de 0 a 900.';
  }
  if (c.format === 'reels' && c.capa === 'foto' && !c.capaFotoId) e.cover_photo_id = 'Escolha a foto da capa.';
  return e;
}

/**
 * O corpo da edição, só com o que mudou (o servidor recusa o resto e repete sem mudar nada), com o `content_hash` que a
 * pessoa viu. O texto: só o texto mudou, vai inteiro com as hashtags de agora; só as hashtags, vai a lista; os dois, os dois.
 * A capa, só no Reels. Nulo quando nada mudou.
 */
export function corpoDaEdicao(antes: CamposDaEdicao, agora: CamposDaEdicao, hash: string): EditContentPlanItemRequest | null {
  const corpo: EditContentPlanItemRequest = { content_hash: hash };
  if (agora.day !== antes.day) corpo.day = agora.day;
  if (agora.time !== antes.time) corpo.time = agora.time;
  if (agora.format !== antes.format) corpo.format = agora.format as EditContentPlanItemRequest['format'];
  if (agora.photoId && agora.photoId !== antes.photoId) corpo.photo_id = agora.photoId;
  const tags = listaDeHashtags(agora.hashtags);
  const mudouTexto = agora.texto.trim() !== antes.texto.trim();
  const mudouTags = tags.join(' ') !== listaDeHashtags(antes.hashtags).join(' ');
  if (mudouTexto && mudouTags) {
    corpo.text = agora.texto.trim();
    corpo.hashtags = tags;
  } else if (mudouTexto) corpo.text = textoComHashtags(agora.texto, tags);
  else if (mudouTags) corpo.hashtags = tags;
  if (agora.format === 'reels') {
    const quadro = agora.capa === 'quadro' ? Math.round(Number(agora.quadroSeg.replace(',', '.')) * 1000) : null;
    const foto = agora.capa === 'foto' ? agora.capaFotoId : null;
    const quadroAntes = antes.capa === 'quadro' ? Math.round(Number(antes.quadroSeg.replace(',', '.')) * 1000) : null;
    const fotoAntes = antes.capa === 'foto' ? antes.capaFotoId : null;
    if (foto !== fotoAntes || quadro !== quadroAntes) {
      if (foto) corpo.cover_photo_id = foto;
      else if (quadro !== null) corpo.cover_offset_ms = quadro;
      else {
        corpo.cover_photo_id = null;
        corpo.cover_offset_ms = null;
      }
    }
  }
  return Object.keys(corpo).length > 1 ? corpo : null;
}

/** O aviso da edição salva (P51), com o que aconteceu com a peça e com a agenda. */
export function avisoDaEdicao(r: Pick<EditContentPlanItemResponse, 'changed' | 'piece' | 'unscheduled'>): string {
  if (!r.changed) return 'Nada mudou: o item já estava assim.';
  const partes = ['Salvo e conferido de novo: R1 a R8 e a conferência do texto. O item ficou como editado por você.'];
  if (r.piece === 'com_o_seu_texto') partes.push('A peça é montada de novo com o seu texto, sem a IA.');
  else if (r.piece === 'refeita') partes.push('A peça é feita de novo pelo Social media.');
  if (r.unscheduled) partes.push('O item saiu da agenda e volta para "Aprovar e agendar".');
  return partes.join(' ');
}

/** Os campos do diálogo que recebem o erro do servidor; o resto vai ao topo. */
const CAMPOS_DA_EDICAO = new Set(['day', 'time', 'format', 'photo_id', 'text', 'hashtags', 'cover_photo_id', 'cover_offset_ms']);

/**
 * A recusa da edição: 422 `edicao-barrada` com o topo ("A reconferência barrou N pontos; nada foi salvo.") e o erro de cada
 * campo; 409 `plano-mudou` pede ler de novo (o que a pessoa digitou fica); 409 `post-saindo`, o post já está saindo. O
 * resto, a frase do servidor (o 5xx com o rastreio). `reler`: a página lê o calendário de novo.
 */
export function erroDaEdicao(p: Problema): { topo: string; campos: Record<string, string>; reler: boolean } {
  if (p.code === 'edicao-barrada') {
    const campos: Record<string, string> = {};
    const soltos: string[] = [];
    for (const e of p.errors ?? []) {
      const campo = e.path.split('.')[0] ?? '';
      if (CAMPOS_DA_EDICAO.has(campo)) campos[campo] = campos[campo] ? `${campos[campo]} ${e.message}` : e.message;
      else soltos.push(e.message);
    }
    const n = p.errors?.length ?? 0;
    const topo = p.detail ?? `A reconferência barrou ${n} ${n === 1 ? 'ponto' : 'pontos'}; nada foi salvo.`;
    return { topo: soltos.length ? `${topo} ${soltos.join(' ')}` : topo, campos, reler: false };
  }
  if (p.code === 'plano-mudou') {
    return { topo: 'O calendário mudou desde que você abriu: a página leu de novo. O que você escreveu continua aqui: confira e salve de novo.', campos: {}, reler: true };
  }
  if (p.code === 'post-saindo') {
    return { topo: 'O post deste item já está saindo ou já saiu: a edição não muda mais nada. Nada foi salvo.', campos: {}, reler: true };
  }
  if (p.status === 400) {
    const campos: Record<string, string> = {};
    for (const e of p.errors ?? []) {
      const campo = e.path.split('.')[0] ?? '';
      if (CAMPOS_DA_EDICAO.has(campo)) campos[campo] = e.message;
    }
    return { topo: `${p.detail ?? p.title} Nada foi salvo.`, campos, reler: false };
  }
  const texto = p.status >= 500 && p.trace_id ? `${p.detail ?? p.title} Código de rastreio: ${p.trace_id}` : (p.detail ?? p.title);
  return { topo: texto, campos: {}, reler: ['funcao-desligada', 'plano-nao-editavel', 'item-fora', 'nao-encontrado'].includes(p.code) };
}

/** O título do diálogo (P51: "Editar · Reels de ter 01/12"). */
export const tituloDaEdicao = (formato: string, dia: string): string => `Editar · ${formato} de ${dia}`;

/** O motivo escolhido no formulário da recusa ("" = sem motivo) e o texto: o corpo de `remove` (nada, quando os dois faltam). */
export function corpoDaRecusa(motivo: string, nota: string): { reason?: ContentPlanRemovalReason; note?: string } | undefined {
  const corpo: { reason?: ContentPlanRemovalReason; note?: string } = {};
  if (ehMotivo(motivo)) corpo.reason = motivo;
  const t = nota.trim();
  if (t) corpo.note = t.slice(0, NOTA_DA_RECUSA_MAX);
  return Object.keys(corpo).length ? corpo : undefined;
}
