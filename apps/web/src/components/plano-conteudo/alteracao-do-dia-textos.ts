import {
  type ChangeContentPlanDayResponse,
  type ChooseContentPlanDayChangesResponse,
  CONTENT_CHANGE_REQUEST_MAX,
  CONTENT_MEDIA_REDO_LIMITS,
  type ContentDayChangeTarget,
  type ContentDayLeftOut,
  type ContentPlan,
  type ContentPlanItem,
  type ContentPlanPiece,
  conferirPedidoDoDia,
  destinoNoPedidoDoDia,
  FOTO_EDICAO_PEDIDO_MAX,
  type PartesDoPedidoDoDia,
  type PostDoPedidoDoDia,
  prontoParaFicarComAsNovas,
} from '@liame/contracts';
import { ddmm } from '@/components/agenda/textos';
import type { Problema } from '@/lib/api';
import { CRIACAO_EM_CURSO } from './criar-com-ia-textos';
import { FORMATOS_COM_AJUSTE, IA_EM_CURSO, nivelQueVale } from './ia-na-midia-textos';

// "Pedir alteração do dia" (PC21, parte 2; §19.7 do `plano-conteudo.md`; D-PC-94; o P51 v3, aprovado pelo dono em
// 14/12/2026): os textos do diálogo do dia (os posts que entram e os que ficam de fora, o que refazer, o custo e os limites),
// a conferência antes de mandar e quem entra (V74: as MESMAS funções do servidor, `conferirPedidoDoDia` e
// `destinoNoPedidoDoDia`, com o item e a peça traduzidos como o servidor traduz as colunas), as recusas, os avisos e o
// "Ficar com as novas (N)" (`prontoParaFicarComAsNovas`, a régua do servidor). Funções puras.

/** O que a pessoa marcou: a ideia vai sozinha (ela traz o texto e a mídia dela); o texto e a imagem, juntos ou não. */
export const PARTES_DE_INICIO: PartesDoPedidoDoDia = { idea: false, text: true, media: true };

/** Com 2 ou mais versões novas prontas no dia, "Ficar com as novas (N)" aparece na faixa e na gaveta (com 1, "Ficar com esta"). */
export const NOVAS_PARA_O_DIA = 2;

/**
 * O post como a régua do pedido do dia lê (`destinoNoPedidoDoDia`), do item e da peça como a tela os recebe — a mesma leitura
 * que o servidor faz das colunas (`postParaOPedidoDoDia`). Sem a peça lida, o texto não entra (o servidor confere de novo).
 */
export function postDoPedidoDoDia(
  item: Pick<ContentPlanItem, 'status' | 'format' | 'photo_id' | 'ai_level' | 'ai_work' | 'ai_create' | 'change' | 'alternatives_status' | 'ai_requests_used'>,
  peca: Pick<ContentPlanPiece, 'status' | 'post' | 'request' | 'produced_photo_id'> | null | undefined,
  plano: Pick<ContentPlan, 'ai_level' | 'ai_adjust_originals'>,
): PostDoPedidoDoDia {
  const w = item.ai_work ?? null;
  return {
    tirado: item.status === 'tirado',
    saindo: peca?.request?.status === 'executando' || peca?.request?.status === 'executada',
    criando: !!item.ai_create && CRIACAO_EM_CURSO.includes(item.ai_create.status),
    semMidia: !item.photo_id && !peca?.produced_photo_id,
    alteracaoAberta:
      !!item.change || item.alternatives_status === 'pedido' || item.alternatives_status === 'pronto' || (!!w && (IA_EM_CURSO.includes(w.status) || !!w.candidate_id)),
    pedidosUsados: item.ai_requests_used ?? w?.requests_used ?? 0,
    textoRefazivel: item.format !== 'story' && peca?.status === 'pronta' && !!peca.post,
    midiaRefazivel: nivelQueVale(item, plano) === 'ajustes' && FORMATOS_COM_AJUSTE.includes(item.format) && !!item.photo_id,
  };
}

export type PostDoDia = { item: ContentPlanItem; post: PostDoPedidoDoDia };
export type ContaDoDia = { entram: Array<{ item: ContentPlanItem; to: ContentDayChangeTarget[] }>; fora: Array<{ item: ContentPlanItem; reason: ContentDayLeftOut }> };

/** Quem entra no pedido do dia com o que foi marcado, e quem fica de fora com o motivo, na ordem da hora. */
export function contaDoDia(posts: readonly PostDoDia[], partes: PartesDoPedidoDoDia): ContaDoDia {
  const conta: ContaDoDia = { entram: [], fora: [] };
  for (const p of [...posts].sort((a, b) => a.item.time.localeCompare(b.item.time) || a.item.id.localeCompare(b.item.id))) {
    const d = destinoNoPedidoDoDia(p.post, partes);
    if (d.ok) conta.entram.push({ item: p.item, to: d.to });
    else conta.fora.push({ item: p.item, reason: d.reason });
  }
  return conta;
}

/**
 * O dia pode receber o pedido: algum post entra com o texto e a imagem marcados, ou com a ideia (só no calendário proposto),
 * e o plano ainda tem pedido. O botão do cabeçalho do dia e o da gaveta só aparecem assim.
 */
export function podePedirODia(posts: readonly PostDoDia[], plano: Pick<ContentPlan, 'status' | 'ai_media_requests_used'>): boolean {
  if ((plano.ai_media_requests_used ?? 0) >= CONTENT_MEDIA_REDO_LIMITS.plan) return false;
  const com = (partes: PartesDoPedidoDoDia) => posts.some((p) => destinoNoPedidoDoDia(p.post, partes).ok);
  return com(PARTES_DE_INICIO) || (plano.status === 'proposto' && com({ idea: true, text: false, media: false }));
}

/** O teto do pedido como ele vai: 200 letras com a imagem marcada (o do "Refazer esta mídia"), 300 sem ela. */
export const tetoDoPedidoDoDia = (partes: PartesDoPedidoDoDia): number => (partes.media ? FOTO_EDICAO_PEDIDO_MAX : CONTENT_CHANGE_REQUEST_MAX);

export type ErrosDoDia = Partial<Record<'request' | 'parts', string>>;

/** A conferência antes de mandar (a do servidor, `conferirPedidoDoDia`), no campo dela; vazio quando pode ir. */
export function conferirODia(pedido: string, partes: PartesDoPedidoDoDia): ErrosDoDia {
  const r = conferirPedidoDoDia(pedido, partes);
  return r ? { [r.path]: r.frase } : {};
}

/** O corpo do pedido (sem o `content_hash` e a `key`, que a tela põe). */
export const corpoDoDia = (dia: string, pedido: string, partes: PartesDoPedidoDoDia) => ({ day: dia, request: pedido.trim(), parts: { ...partes } });

const QUEM: Readonly<Record<ContentDayChangeTarget, string>> = { estrategista: 'o Estrategista', social: 'o Social media', criativo: 'o Criativo' };
const O_QUE: Readonly<Record<ContentDayChangeTarget, string>> = { estrategista: 'a ideia', social: 'o texto', criativo: 'a imagem' };

const juntar = (l: readonly string[]): string => (l.length <= 1 ? (l[0] ?? '') : `${l.slice(0, -1).join(', ')} e ${l.at(-1)}`);

/** Quem refaz o post e o quê, na linha da lista ("O Social media refaz o texto e o Criativo, a imagem"). */
export function quemRefaz(to: readonly ContentDayChangeTarget[]): string {
  const partes = to.map((t, n) => `${n === 0 ? QUEM[t].replace(/^o/, 'O') : QUEM[t]}${n === 0 ? ' refaz ' : ', '}${O_QUE[t]}`);
  return juntar(partes);
}

/** Por que o post fica de fora, em palavras (o que vai entre parênteses na frase dos de fora). */
export function porQueFora(reason: ContentDayLeftOut, item: Pick<ContentPlanItem, 'format'>, partes: PartesDoPedidoDoDia): string {
  switch (reason) {
    case 'recusado':
      return 'recusado';
    case 'ja_saiu':
      return 'já saiu';
    case 'ia_criando':
      return 'a IA ainda cria a mídia';
    case 'espera_material':
      return 'espera o material';
    case 'alteracao_aberta':
      return 'já tem uma alteração aberta';
    case 'limite_do_item':
      return `chegou aos ${CONTENT_MEDIA_REDO_LIMITS.item} pedidos`;
    case 'nada_a_refazer': {
      // O Story não tem legenda; o texto curto na imagem do Story de foto (PC19) não muda por este pedido (ERR-320).
      const texto = item.format === 'story' ? 'o Story não tem legenda' : 'o texto chega com a peça';
      const midia = 'a imagem muda só em "Ajustes com IA"';
      if (partes.text && partes.media) return `${texto}, e ${midia}`;
      return partes.text ? texto : midia;
    }
  }
}

const nomeDoFormato = (f: string): string => ({ reels: 'o Reels', carrossel: 'o carrossel', foto: 'a foto', story: 'o Story' })[f] ?? 'o post';

/** A frase dos posts que ficam de fora, ou nula. */
export function fraseDosDeFora(fora: ContaDoDia['fora'], partes: PartesDoPedidoDoDia): string | null {
  if (!fora.length) return null;
  const l = fora.map((x) => `${nomeDoFormato(x.item.format)} das ${x.item.time} (${porQueFora(x.reason, x.item, partes)})`);
  return `Fica${fora.length > 1 ? 'm' : ''} de fora: ${l.join('; ')}.`;
}

const dolar = (v: number): string => `US$ ${Math.max(v, 0.01).toFixed(2).replace('.', ',')}`;

/**
 * O custo antes (o medido nas rodadas pagas, `evals/README.md`): a ideia, cerca de US$ 0,03 por post (no máximo US$ 0,06);
 * o texto, perto de US$ 0,01; a imagem, a receita do Criativo e a conferência do Compliance (perto de US$ 0,014) e 1
 * imagem da franquia do DMS Graph por post.
 */
export function custoDoDia(entram: ContaDoDia['entram'], dia: string): string {
  if (!entram.length) return 'nada: nenhum post deste dia entra com o que foi marcado.';
  const n = (t: ContentDayChangeTarget) => entram.filter((x) => x.to.includes(t)).length;
  const ideia = n('estrategista');
  const texto = n('social');
  const midia = n('criativo');
  const quem = entram.length === 1 ? 'o post' : `os ${entram.length} posts`;
  const usd = ideia * 0.03 + texto * 0.01 + midia * 0.014;
  const teto = ideia ? ` (no máximo ${dolar(ideia * 0.06 + texto * 0.01 + midia * 0.014)})` : '';
  const franquia = midia ? ` e ${midia === 1 ? '1 imagem' : `${midia} imagens`} da franquia do DMS Graph` : ', sem usar a franquia';
  return `refazer ${quem} de ${ddmm(dia)} custa ${ideia ? 'cerca de' : 'perto de'} ${dolar(usd)}${teto} de IA${franquia}.`;
}

/** A linha dos limites: cada post refeito conta 1 pedido; o que não cabe no plano, a frase do servidor (409 `limite-de-pedidos`). */
export function limitesDoDia(entram: number, plano: Pick<ContentPlan, 'ai_media_requests_used'>): { frase: string; naoCabe: string | null } {
  const usados = plano.ai_media_requests_used ?? 0;
  const resta = Math.max(CONTENT_MEDIA_REDO_LIMITS.plan - usados, 0);
  const naoCabe =
    entram > resta ? `Restam ${resta} pedidos no plano, e o dia tem ${entram} posts para refazer: peça a alteração de cada post na gaveta dele.` : null;
  return {
    frase: `Conta 1 pedido para cada post refeito: no plano, ${usados} de ${CONTENT_MEDIA_REDO_LIMITS.plan} usados; em cada post, até ${CONTENT_MEDIA_REDO_LIMITS.item}. Cada um ganha a versão nova ao lado da anterior.`,
    naoCabe,
  };
}

/** O aviso depois do pedido do dia, pelo que o servidor fez. */
export function avisoDoPedidoDoDia(r: Pick<ChangeContentPlanDayResponse, 'changed' | 'items' | 'left_out' | 'unscheduled'>, dia: string): string {
  if (!r.changed) return `O pedido do dia ${ddmm(dia)} já tinha sido mandado: as versões novas chegam ao lado das anteriores.`;
  const alvos = (['estrategista', 'social', 'criativo'] as const).filter((t) => r.items.some((x) => x.to.includes(t)));
  const quem = juntar(alvos.map((t) => QUEM[t]));
  const posts = r.items.length === 1 ? 'o post' : `os ${r.items.length} posts`;
  const fora = r.left_out.length ? ` ${r.left_out.length === 1 ? '1 post ficou' : `${r.left_out.length} posts ficaram`} de fora.` : '';
  const agenda = r.unscheduled
    ? ` ${r.unscheduled === 1 ? '1 post saiu da agenda e volta' : `${r.unscheduled} posts saíram da agenda e voltam`} para "Aprovar e agendar".`
    : '';
  return `Pedido do dia mandado: ${quem} ${alvos.length > 1 ? 'refazem' : 'refaz'} ${posts} de ${ddmm(dia)}. As versões novas chegam ao lado das anteriores.${fora}${agenda}`;
}

/** As versões novas do item, como o "Ficar com as novas (N)" lê (a mesma leitura do servidor, `versoesDoPost`). */
export function versoesDoItem(item: Pick<ContentPlanItem, 'change' | 'ai_work'>): Parameters<typeof prontoParaFicarComAsNovas>[0] {
  const w = item.ai_work ?? null;
  return {
    textoNovo: item.change?.state === 'nova',
    textoChegando: item.change?.state === 'refazendo',
    fotoNova: !!w?.candidate_id,
    fotoChegando: !!w && IA_EM_CURSO.includes(w.status),
  };
}

/** Quantos posts do dia o "Ficar com as novas" leva (os de versão nova pronta, nenhuma outra chegando). */
export const novasDoDia = (items: readonly ContentPlanItem[], dia: string): number =>
  items.filter((i) => i.day === dia && i.status !== 'tirado' && prontoParaFicarComAsNovas(versoesDoItem(i))).length;

/** Os dias com 2 ou mais versões novas prontas, na ordem: a faixa do plano mostra um por dia. */
export function diasComNovas(items: readonly ContentPlanItem[]): Array<{ dia: string; n: number }> {
  const dias = [...new Set(items.map((i) => i.day))].sort();
  return dias.map((dia) => ({ dia, n: novasDoDia(items, dia) })).filter((x) => x.n >= NOVAS_PARA_O_DIA);
}

/** O aviso depois do "Ficar com as novas (N)". */
export function avisoDoFicarDoDia(r: Pick<ChooseContentPlanDayChangesResponse, 'kept' | 'unscheduled'>, dia: string): string {
  const ficou = r.kept === 1 ? `Ficou a versão nova do post de ${ddmm(dia)}.` : `Ficaram as ${r.kept} versões novas dos posts de ${ddmm(dia)}.`;
  const agenda = r.unscheduled
    ? ` ${r.unscheduled === 1 ? '1 post saiu da agenda e volta' : `${r.unscheduled} posts saíram da agenda e voltam`} para "Aprovar e agendar".`
    : '';
  return `${ficou}${agenda}`;
}

/** As recusas que pedem ler o plano de novo (o que a tela mostrava não é mais o que está no servidor). */
const RELER = new Set([
  'plano-mudou',
  'nao-encontrado',
  'plano-nao-editavel',
  'funcao-desligada',
  'ideia-so-no-proposto',
  'nada-a-refazer',
  'limite-de-pedidos',
  'pedido-repetido',
  'sem-versao-nova',
  'versao-barrada',
]);

/** A recusa do pedido do dia: as de campo (422) no campo delas; as outras no topo do diálogo. */
export function erroDoPedidoDoDia(p: Problema): { topo: string | null; campos: ErrosDoDia; reler: boolean } {
  if (p.code === 'plano-mudou') return { topo: 'O calendário mudou desde que você abriu: a página leu de novo. Confira o dia e tente de novo.', campos: {}, reler: true };
  if (p.status === 422) {
    const campos: ErrosDoDia = {};
    for (const e of p.errors ?? []) if ((e.path === 'request' || e.path === 'parts') && !campos[e.path]) campos[e.path] = e.message;
    if (Object.keys(campos).length) return { topo: null, campos, reler: false };
  }
  const topo = p.status >= 500 && p.trace_id ? `${p.detail ?? p.title} Código de rastreio: ${p.trace_id}` : (p.detail ?? p.errors?.[0]?.message ?? p.title);
  return { topo, campos: {}, reler: RELER.has(p.code) };
}

/** A recusa do "Ficar com as novas (N)" (fica na faixa e na parte do dia da gaveta). */
export function erroDoFicarDoDia(p: Problema): { texto: string; reler: boolean } {
  const e = erroDoPedidoDoDia(p);
  return { texto: e.topo ?? Object.values(e.campos)[0] ?? p.title, reler: e.reler };
}
