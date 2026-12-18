import {
  CONTENT_CHANGE_REQUEST_MAX,
  CONTENT_MEDIA_REDO_LIMITS,
  type ChangeContentPlanItemRequest,
  type ContentPlan,
  type ContentPlanItem,
  type EditContentPlanItemResponse,
  FOTO_EDICAO_PEDIDO_MAX,
} from '@liame/contracts';
import type { Problema } from '@/lib/api';
import { avisoDaEdicao } from './decisao-textos';
import { conferirPedidoDaMidia, FORMATOS_COM_AJUSTE, nivelQueVale, podeRefazer, type SituacaoDoGraph } from './ia-na-midia-textos';

// "Pedir alteração" de um item (PC21, parte 1; §19.7 do `plano-conteudo.md`; D-PC-82 e D-PC-93; o P51 v3, aprovado pelo
// dono em 14/12/2026): os textos do diálogo (os dois campos, "Vai ao", os limites e o custo), a conferência antes de
// mandar (V74: a mesma régua do servidor, `pedirAlteracao`), as recusas e os avisos, e "A versão nova ao lado da
// anterior" da gaveta. Tudo sai do que o item e o plano gravam (`change`, `ai_requests_used`, `ai_media_requests_used`).
// Funções puras.

export type Alteracao = NonNullable<ContentPlanItem['change']>;
export type DestinoDoTexto = Alteracao['to'];

/** Os tetos dos dois campos (os do contrato): o texto ou a ideia em 300 letras; a imagem em 200, como o "Refazer esta mídia". */
export const ALTERACAO_TEXTO_MAX = CONTENT_CHANGE_REQUEST_MAX;
export const ALTERACAO_MIDIA_MAX = FOTO_EDICAO_PEDIDO_MAX;

/**
 * A quem vai o pedido do texto e quanto custa (o medido nas rodadas pagas: o post do Social media perto de US$ 0,009, a
 * troca do Estrategista US$ 0,028 em média e US$ 0,055 no máximo; `evals/README.md`). A ideia muda no mesmo dia, hora e
 * formato (o servidor não muda nenhum dos três por aqui).
 */
export const DESTINO_DO_TEXTO: Readonly<Record<DestinoDoTexto, { nome: string; o: string; custo: string }>> = {
  social: { nome: 'Social media', o: 'o texto do post', custo: 'perto de US$ 0,01' },
  estrategista: { nome: 'Estrategista', o: 'a ideia, no mesmo dia, hora e formato', custo: 'cerca de US$ 0,03 (no máximo US$ 0,06)' },
};
export const DESTINOS_DO_TEXTO: readonly DestinoDoTexto[] = ['social', 'estrategista'];

/** O que a pessoa escreveu no diálogo. */
export type PedidoNaTela = { texto: string; para: DestinoDoTexto | null; midia: string };

/** O corpo do pedido (sem o `content_hash` e a `key`, que a tela põe): só os campos com texto; o destino só com o texto. */
export function corpoDaAlteracao(p: PedidoNaTela): Omit<ChangeContentPlanItemRequest, 'content_hash' | 'key'> {
  const texto = p.texto.trim();
  const midia = p.midia.trim();
  return {
    ...(texto ? { text: texto } : {}),
    ...(texto && p.para ? { text_to: p.para } : {}),
    ...(midia ? { media: midia } : {}),
  };
}

/** A tentativa guardada do pedido (V149): o item, o corpo que foi e a chave dela. */
export type TentativaDaAlteracao = { id: string; corpo: string; key: string };

/**
 * A chave do pedido: a mesma só quando o pedido de antes ficou sem resposta e a pessoa manda de novo o MESMO pedido do mesmo
 * item (o servidor devolve o que a primeira fez); qualquer outro pedido ganha chave nova. O pedido do dia (PC21, parte 2)
 * usa a mesma regra, com o dia no lugar do item.
 */
export function tentativaDaAlteracao(antes: TentativaDaAlteracao | null, id: string, pedido: object, nova: () => string): TentativaDaAlteracao {
  const corpo = JSON.stringify(pedido);
  return { id, corpo, key: antes && antes.id === id && antes.corpo === corpo ? antes.key : nova() };
}

/** Só a falha sem resposta (ou do servidor, 5xx) guarda a chave; a resposta que decidiu (o 2xx e o 4xx) libera para um pedido novo. */
export const guardaATentativa = (r: { ok: true } | { ok: false; problema: Pick<Problema, 'status'> }): boolean => !r.ok && (r.problema.status <= 0 || r.problema.status >= 500);

export type ErrosDaAlteracao = Partial<Record<'text' | 'text_to' | 'media', string>>;

/**
 * A conferência antes de mandar, na ordem das recusas 422 do servidor (V74): o pedido vazio, o texto sem destino, a régua
 * da foto no pedido da imagem e a ideia junto com a imagem. Vazio quando pode ir.
 */
export function conferirAlteracao(p: PedidoNaTela): ErrosDaAlteracao {
  const texto = p.texto.trim();
  const midia = p.midia.trim();
  if (!texto && !midia) return { text: 'Escreva o que mudar em pelo menos um dos campos.' };
  if (texto && !p.para) return { text_to: 'Escolha a quem vai o pedido do texto: ao Social media (o texto do post) ou ao Estrategista (a ideia do item).' };
  if (texto.length > ALTERACAO_TEXTO_MAX) return { text: `O pedido tem até ${ALTERACAO_TEXTO_MAX} letras: encurte e mande de novo.` };
  if (midia) {
    const daFoto = conferirPedidoDaMidia(midia);
    if (daFoto) return { media: daFoto };
  }
  if (texto && p.para === 'estrategista' && midia) return { media: 'A ideia nova pode trazer outra mídia: peça a ideia agora e, depois de ficar com uma das versões, a mudança na imagem.' };
  return {};
}

/** Quantos pedidos à IA o item e o plano já usaram (o "Pedir alteração" e o "Refazer esta mídia" dividem os dois limites). */
export function pedidosDaAlteracao(item: Pick<ContentPlanItem, 'ai_requests_used' | 'ai_work'>, plano: Pick<ContentPlan, 'ai_media_requests_used'>): { item: number; plano: number; acabou: string | null } {
  const doItem = item.ai_requests_used ?? item.ai_work?.requests_used ?? 0;
  const doPlano = plano.ai_media_requests_used ?? 0;
  const acabou =
    doItem >= CONTENT_MEDIA_REDO_LIMITS.item
      ? `Este item já usou os ${CONTENT_MEDIA_REDO_LIMITS.item} pedidos para a IA: edite à mão ou troque o item.`
      : doPlano >= CONTENT_MEDIA_REDO_LIMITS.plan
        ? `O plano já usou os ${CONTENT_MEDIA_REDO_LIMITS.plan} pedidos para a IA: edite à mão ou troque o item.`
        : null;
  return { item: doItem, plano: doPlano, acabou };
}

export const frasePedidosDaAlteracao = (n: { item: number; plano: number }): string =>
  `Neste item: ${n.item} de ${CONTENT_MEDIA_REDO_LIMITS.item} pedidos usados · No plano: ${n.plano} de ${CONTENT_MEDIA_REDO_LIMITS.plan}. Os dois campos juntos contam como 1 pedido; trocar o item não conta.`;

/**
 * Por que um destino do texto não vale agora (a mesma ordem das recusas 409 do servidor que a tela já sabe), ou nulo. O
 * texto do Social media pede a peça pronta e com texto; a ideia, o calendário proposto e nenhuma troca em andamento.
 */
export function destinoIndisponivel(
  para: DestinoDoTexto,
  item: Pick<ContentPlanItem, 'format' | 'alternatives_status'>,
  plano: Pick<ContentPlan, 'status'>,
  pecaPronta: boolean,
): string | null {
  if (para === 'social') {
    // A mesma frase do servidor (`edicao.ts`, `STORY_SEM_LEGENDA`; ERR-320): o Story de foto leva o texto curto do Social media.
    if (item.format === 'story') return 'O Story não tem legenda para escrever de novo, e o texto curto na imagem do Story de foto não muda por este pedido.';
    if (!pecaPronta) return 'O texto do post chega com a peça: peça a alteração do texto quando ela estiver pronta.';
    return null;
  }
  if (plano.status !== 'proposto') return 'A ideia muda só no calendário que espera a sua aprovação. Aqui, peça a mudança do texto ao Social media ou use o "Editar".';
  if (item.alternatives_status === 'pedido') return 'O Estrategista já está montando as alternativas deste item.';
  return null;
}

/**
 * Por que o pedido da imagem não vale neste item, ou nulo (a mesma régua de "Refazer esta mídia": o formato, o nível do
 * item em "Ajustes com IA", a foto, a IA em curso, a versão esperando e o DMS Graph). Os limites de pedidos ficam com
 * `pedidosDaAlteracao`.
 */
export function midiaIndisponivel(
  item: Pick<ContentPlanItem, 'format' | 'photo_id' | 'ai_work' | 'ai_level' | 'ai_requests_used'>,
  plano: Pick<ContentPlan, 'ai_level' | 'ai_adjust_originals' | 'ai_media_requests_used'>,
  graph: SituacaoDoGraph,
): string | null {
  if (!item.photo_id) return 'Este item ainda não tem mídia: mande o material ou use outra de Fotos.';
  if (!FORMATOS_COM_AJUSTE.includes(item.format)) return 'A mudança na imagem com IA vale, por enquanto, só na foto do feed e do Story.';
  if (nivelQueVale(item, plano) !== 'ajustes') return 'Para mudar a imagem, ponha este item em "Ajustes com IA", na parte "A IA nesta foto".';
  // Os limites já aparecem na linha dos pedidos: aqui, só o que é da foto.
  const r = podeRefazer({ ...item, ai_work: item.ai_work ? { ...item.ai_work, requests_used: 0 } : item.ai_work }, { ai_media_requests_used: 0 }, graph);
  return r;
}

export const AVISO_DA_ALTERACAO = 'Pedido mandado: a versão nova chega ao lado desta em alguns minutos, e você fica com uma das duas.';

/**
 * O aviso de "Ficar com esta" (a nova ou a anterior), pelo que o servidor fez (`escolherAlteracao`): a ideia nova entra pela
 * troca (o mesmo dia, hora e formato; a peça se refaz), o texto novo aceita o item, e o texto de antes volta pela edição do
 * "Editar" (sem o texto guardado, o pedido só fecha).
 */
export function avisoDaEscolhaDaAlteracao(keep: 'new' | 'previous', para: DestinoDoTexto, r: Pick<EditContentPlanItemResponse, 'changed' | 'piece' | 'unscheduled'>): string {
  if (para === 'estrategista') {
    if (keep === 'previous') return 'A ideia de antes ficou no item.';
    return `A ideia nova entrou no item, no mesmo dia, hora e formato.${r.piece === 'refeita' ? ' A peça é feita de novo pelo Social media.' : ''}`;
  }
  if (keep === 'new') return 'O texto novo ficou no post e o item foi aceito.';
  return r.changed ? `O texto de antes voltou ao post. ${avisoDaEdicao(r)}` : 'O pedido foi fechado; o texto do post ficou como está.';
}

/** As recusas que pedem ler o plano de novo (o que a tela mostrava não é mais o que está no servidor). */
const RELER = new Set([
  'plano-mudou',
  'item-fora',
  'nao-encontrado',
  'alteracao-esperando',
  'alternativas-em-andamento',
  'ideia-so-no-proposto',
  'peca-nao-pronta',
  'peca-sem-texto',
  'post-saindo',
  'midia-em-andamento',
  'versao-esperando',
  'versao-chegando',
  'sem-versao-nova',
  'limite-de-pedidos',
  'nivel-sem-ia',
  'pedido-repetido',
  'funcao-desligada',
]);

/** A recusa do pedido: as de campo (422) no campo delas; as outras no topo do diálogo (ou na parte da gaveta). */
export function erroDaAlteracao(p: Problema): { topo: string | null; campos: ErrosDaAlteracao; reler: boolean } {
  if (p.code === 'plano-mudou') return { topo: 'O calendário mudou desde que você abriu: a página leu de novo. Confira o item e tente de novo.', campos: {}, reler: true };
  const campos: ErrosDaAlteracao = {};
  if (p.status === 422) {
    for (const e of p.errors ?? []) {
      if ((e.path === 'text' || e.path === 'text_to' || e.path === 'media') && !campos[e.path]) campos[e.path] = e.message;
    }
    if (Object.keys(campos).length) return { topo: null, campos, reler: false };
  }
  const topo = p.status >= 500 && p.trace_id ? `${p.detail ?? p.title} Código de rastreio: ${p.trace_id}` : (p.detail ?? p.errors?.[0]?.message ?? p.title);
  return { topo, campos, reler: RELER.has(p.code) };
}

/** A recusa de "Ficar com esta" (fica na parte da gaveta). */
export function erroDaEscolhaDaAlteracao(p: Problema): { texto: string; reler: boolean } {
  const e = erroDaAlteracao(p);
  return { texto: e.topo ?? Object.values(e.campos)[0] ?? p.title, reler: e.reler || p.status === 422 };
}

/** A situação da versão nova, na frase da gaveta. */
export function fraseDaAlteracao(a: Alteracao): string {
  const quem = DESTINO_DO_TEXTO[a.to].nome;
  if (a.state === 'refazendo') return a.to === 'social' ? `O ${quem} está escrevendo o texto de novo; a versão nova chega aqui, ao lado desta.` : `O ${quem} está pensando na ideia nova; ela chega aqui, ao lado desta.`;
  if (a.state === 'falhou')
    return a.to === 'social'
      ? 'A versão nova do texto não veio (a conferência barrou ou a peça não ficou pronta). Fique com a anterior; o pedido continua contado.'
      : 'A ideia nova não veio: nenhuma passou nas regras do plano. Fique com a anterior; o pedido continua contado e a troca não.';
  return 'Fique com uma das duas; a outra não volta.';
}
