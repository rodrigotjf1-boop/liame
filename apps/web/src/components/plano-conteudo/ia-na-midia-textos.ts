import {
  CONTENT_MEDIA_REDO_LIMITS,
  type ContentAiLevel,
  type ContentPlan,
  type ContentPlanItem,
  type DmsGraphSituation,
  type EditContentPlanItemResponse,
  FOTO_EDICAO_PEDIDO_MAX,
  problemaDoPedidoDaFoto,
} from '@liame/contracts';
import { oQueMudou } from '@/components/fotos/edicao';
import type { Problema } from '@/lib/api';
import { avisoDaEdicao } from './decisao-textos';

// A IA no material (PC15, parte 2; §18.4, §18.5 e §18.6 do `plano-conteudo.md`; D-PC-71 e D-PC-82; o P51): os textos da
// pergunta do pedido do plano ("Como a IA pode usar o seu material?"), do nível de cada item, do que a IA fez na foto (a
// receita do Criativo, o Compliance da imagem e o motivo de cada desfecho), de "Refazer esta mídia" e de "Ficar com esta".
// Tudo sai do que o item e o plano gravam (`ai_level`, `ai_work`, `ai_media_requests_used`) e da situação do DMS Graph
// (`GET /v1/dms-graph`, a ligação e a franquia): a tela não promete o que o servidor não faz. Funções puras.

export type AiWork = NonNullable<ContentPlanItem['ai_work']>;
/** A situação do DMS Graph lida pela tela: nula quando não foi lida (a leitura falhou ou ainda não veio). */
export type SituacaoDoGraph = Pick<DmsGraphSituation, 'enabled' | 'link' | 'quota'> | null;

/** Os formatos em que "Ajustes com IA" vale, por enquanto (o mesmo do servidor, `conteudo/ia-na-midia.ts`). */
export const FORMATOS_COM_AJUSTE: readonly string[] = ['foto', 'story'];
/** A situação da IA que ainda vai mudar sozinha: a tela lê o plano de novo enquanto houver uma. */
export const IA_EM_CURSO: readonly string[] = ['na_fila', 'fazendo'];
export const PEDIDO_DA_MIDIA_MAX = FOTO_EDICAO_PEDIDO_MAX;

/** O custo medido nas rodadas pagas (Sonnet 5.5, 07/12/2026): uma receita e uma conferência por foto, cada uma perto de US$ 0,007. */
const CUSTO_DA_IA_POR_FOTO = 'cerca de US$ 0,014 da receita do Criativo e da conferência do Compliance (o medido na avaliação)';
const PRECO_DA_FOTO = 'perto de R$ 0,30 por foto editada, da franquia de imagem do DMS Graph';

// ------------------------------------------------------------------ o nível (o plano e o item)

export const NOME_DO_NIVEL: Readonly<Record<ContentAiLevel, string>> = { originais: 'Só os originais', ajustes: 'Ajustes com IA' };
/** No item, o P51 diz "Só o original". */
export const NOME_DO_NIVEL_DO_ITEM: Readonly<Record<ContentAiLevel, string>> = { originais: 'Só o original', ajustes: 'Ajustes com IA' };

export const ehNivel = (x: unknown): x is ContentAiLevel => x === 'originais' || x === 'ajustes';

/**
 * O nível que o plano dá aos itens com material da marca (PC20; a mesma régua do servidor, `nivelDoPlano`): "Ajustes com
 * IA" na forma 2, na forma 5 e nas formas 3 e 4 com "Ajustar também os originais"; "Só os originais" no resto.
 */
export function nivelDoPlano(plano: Pick<ContentPlan, 'ai_level' | 'ai_adjust_originals'>): ContentAiLevel {
  if (plano.ai_level === 'ajustes' || plano.ai_level === 'tudo_ia') return 'ajustes';
  return (plano.ai_level === 'completar' || plano.ai_level === 'misturar') && plano.ai_adjust_originals === true ? 'ajustes' : 'originais';
}

/** A foto do item é a criada do zero pela IA (W15g; PC20): ela não passa pelos ajustes (a mesma régua do servidor). */
export const fotoCriadaPelaIa = (i: Pick<ContentPlanItem, 'photo_id' | 'ai_create'>): boolean => !!i.photo_id && i.ai_create?.media_id === i.photo_id;

/** O nível que vale no item: o dele, senão o do plano, senão "Só os originais" (a mesma régua do servidor). */
export function nivelQueVale(item: Pick<ContentPlanItem, 'ai_level'>, plano: Pick<ContentPlan, 'ai_level' | 'ai_adjust_originals'>): ContentAiLevel {
  if (ehNivel(item.ai_level)) return item.ai_level;
  return nivelDoPlano(plano);
}

/** O Graph pronto para editar: a função dele ligada e a conexão feita. */
export const graphConectado = (g: SituacaoDoGraph): boolean => !!g?.enabled && !!g.link;
const franquiaAcabou = (g: SituacaoDoGraph): boolean => !!g?.quota && g.quota.total > 0 && g.quota.used >= g.quota.total;

/** O custo de "Ajustes com IA", antes de escolher: o preço da foto e a franquia de agora, ou por que a IA não vai editar. */
export function custoDosAjustes(g: SituacaoDoGraph): string {
  if (g && !g.enabled) return 'A edição de foto pelo DMS Graph ainda não está liberada para a sua empresa: sem ela, cada foto fica como está, com o motivo no item.';
  if (g && !graphConectado(g)) return 'O DMS Graph não está conectado: conecte em Contas conectadas para a IA ajustar as fotos. Sem ele, cada foto fica como está, com o motivo no item.';
  if (franquiaAcabou(g)) return `A franquia de imagem do mês acabou (${g!.quota!.used} de ${g!.quota!.total}, dividida com o Regem): até o mês que vem, as fotos ficam como estão, com o motivo no item.`;
  const franquia = g?.quota ? ` (${g.quota.used} de ${g.quota.total} usadas neste mês, dividida com o Regem)` : ' (dividida com o Regem)';
  return `${PRECO_DA_FOTO[0]!.toUpperCase()}${PRECO_DA_FOTO.slice(1)}${franquia}, e ${CUSTO_DA_IA_POR_FOTO}.`;
}

export type OpcaoDoNivel = { valor: ContentAiLevel; rotulo: string; texto: string; custo: string; recomendada: boolean };

/** As duas respostas de "Como a IA pode usar o seu material?" (D-PC-71: nenhuma vem marcada; "Ajustes com IA" é a recomendada). */
export function opcoesDoNivel(g: SituacaoDoGraph): OpcaoDoNivel[] {
  return [
    {
      valor: 'originais',
      rotulo: NOME_DO_NIVEL.originais,
      texto: 'A mídia como está. O Liame só recorta para o formato, comprime, põe a marca e monta: o carrossel, o vídeo com fotos, os trechos e a capa.',
      custo: 'Sem custo de mídia: roda no servidor do Liame.',
      recomendada: false,
    },
    {
      valor: 'ajustes',
      rotulo: NOME_DO_NIVEL.ajustes,
      texto:
        'Tudo do anterior, mais, na foto do feed e do Story: luz e cor, fundo limpo (tirando o que distrai, nunca o produto) e o enquadramento do formato. O Criativo faz a receita de cada foto, e o Compliance da imagem confere o antes e o depois antes de a foto entrar no item.',
      custo: custoDosAjustes(g),
      recomendada: true,
    },
  ];
}

export const ERRO_SEM_NIVEL = 'Escolha como a IA pode usar o seu material.';

/** A recusa do servidor no nível do pedido (409 `funcao-desligada` em `ai_level`, 422 do valor): a frase do campo, ou nula. */
export function erroDoNivel(p: Problema): string | null {
  const doCampo = (p.errors ?? []).find((e) => e.path === 'ai_level');
  return doCampo ? doCampo.message : null;
}

/** A dica do nível na gaveta do item: o nível do plano e o que mudar aqui faz. */
export function dicaDoNivelDoItem(plano: Pick<ContentPlan, 'ai_level'>, g: SituacaoDoGraph): string {
  const doPlano = ehNivel(plano.ai_level) ? plano.ai_level : 'originais';
  return `O plano está em "${NOME_DO_NIVEL[doPlano]}". Mudar aqui vale só para este item; o selo e a marca de IA acompanham. Com "Ajustes com IA": ${custoDosAjustes(g).replace(/^./, (c) => c.toLowerCase())}`;
}

/** O aviso depois de mudar o nível do item. */
export function avisoDoNivel(nivel: ContentAiLevel, item: Pick<ContentPlanItem, 'photo_id'>): string {
  if (nivel === 'originais') return 'O item passou a "Só o original": a IA não mexe na foto dele. O que já foi ajustado fica; para voltar à foto de antes, use "Usar o original".';
  return item.photo_id
    ? 'O item passou a "Ajustes com IA": a IA ajusta a foto em alguns minutos, e o resultado aparece aqui.'
    : 'O item passou a "Ajustes com IA": a IA ajusta a foto quando ela chegar em Fotos.';
}

// ------------------------------------------------------------------ o que a IA fez

/** Por que a foto ficou como estava (ou a IA tenta de novo), em palavras simples: o código que o servidor grava em `reason`. */
const MOTIVO: Readonly<Record<string, string>> = {
  item_fora: 'o item saiu do calendário antes',
  nivel: 'o item está em "Só o original"',
  formato: 'os ajustes com IA valem, por enquanto, só na foto do feed e do Story',
  foto: 'a mídia do item não é uma foto de produto pronta em Fotos',
  original_saiu: 'a foto original saiu de Fotos',
  funcao_desligada: 'a criação com IA está desligada para a marca',
  criativo_desligado: 'o Criativo está desligado em Sua equipe',
  receita_recusada: 'a receita do Criativo não passou na conferência do código, duas vezes',
  graph_desligado: 'o DMS Graph não está ligado nem conectado (Contas conectadas)',
  graph_sem_permissao: 'a conexão com o DMS Graph não tem a permissão de editar foto',
  graph_indisponivel: 'o DMS Graph não respondeu',
  franquia_acabou: 'a franquia de imagem do mês acabou',
  foto_recusada: 'o DMS Graph não aceita esta foto (ela já foi editada, é grande demais, ou o Google recusa editá-la, como as com pessoas reconhecíveis)',
  resultado_recusado: 'o DMS Graph devolveu uma imagem que não serve',
  pedido_recusado: 'o DMS Graph recusou o pedido',
  armazem: 'a foto ajustada não pôde ser guardada',
  ia_desligada: 'a IA está desligada para a empresa',
  ia_teto: 'o teto de gasto de IA do mês foi atingido',
  ia_limite_usuario: 'o limite de uso de IA foi atingido',
  ia_travada: 'a IA está pausada pela distribuição',
  ia_indisponivel: 'a IA não respondeu',
  ia_entrada_grande: 'a foto é grande demais para a IA',
  ia_sem_rota: 'a IA desta tarefa ainda não está liberada',
  ia_parada: 'a IA parou no meio',
  erro: 'deu um erro inesperado',
};
export const motivoDaIa = (reason: string | null): string => (reason ? (MOTIVO[reason] ?? 'por um motivo do sistema') : 'por um motivo do sistema');

/** O que o Compliance da imagem achou (`ai_work.compliance`). */
const PROBLEMA_DA_IMAGEM: Readonly<Record<string, string>> = {
  produto_mudou: 'o produto mudou',
  pessoa: 'uma pessoa foi criada ou alterada',
  texto_na_arte: 'apareceu texto novo na foto',
  formato: 'a conferência voltou num formato que não dá para ler',
};
export function problemasDaImagem(compliance: readonly string[]): string {
  const partes = compliance.map((c) => PROBLEMA_DA_IMAGEM[c] ?? 'um problema na imagem');
  if (!partes.length) return 'um problema na imagem';
  return partes.length === 1 ? partes[0]! : `${partes.slice(0, -1).join(', ')} e ${partes[partes.length - 1]}`;
}

/** As frases da situação: a do servidor que não estiver aqui vira uma frase neutra, nunca some. */
const DO_MANTER: Readonly<Record<string, string>> = {
  ja_serve: 'O Criativo viu que a foto já serve ao formato: a IA não mexeu nela.',
  pedido_sem_ajuste: 'Nada do seu pedido cabia nas regras: a IA não mexeu na foto.',
  ja_ajustada: 'A foto do item já foi ajustada com IA: a IA não ajusta de novo sem um pedido seu.',
};

export type SituacaoDaIa = { rotulo: string; classe: string; frase: string; emCurso: boolean };

export function situacaoDaIa(w: AiWork): SituacaoDaIa {
  const tentaDeNovo = w.reason ? ` Da última vez, ${motivoDaIa(w.reason)}; a IA tenta de novo em alguns minutos.` : '';
  switch (w.status) {
    case 'na_fila':
      return {
        rotulo: 'Na fila da IA',
        classe: 'st--espera',
        frase: w.request
          ? `O seu pedido está na fila: o Criativo faz a receita, o DMS Graph ajusta a foto original e o Compliance da imagem confere. A versão nova chega ao lado desta.${tentaDeNovo}`
          : `Na fila: o Criativo faz a receita desta foto, o DMS Graph ajusta e o Compliance da imagem confere antes de a foto entrar no item.${tentaDeNovo}`,
        emCurso: true,
      };
    case 'fazendo':
      return { rotulo: 'A IA está ajustando', classe: 'st--trabalhando', frase: 'O Criativo, o DMS Graph e o Compliance da imagem estão nesta foto agora. O resultado aparece aqui em alguns minutos.', emCurso: true };
    case 'feita':
      return {
        rotulo: 'Ajustada com IA',
        classe: 'st--ia',
        frase: w.candidate_id ? 'A versão nova chegou ao lado da atual: fique com uma das duas.' : 'A foto ajustada entrou no item, e a original continua em Fotos.',
        emCurso: false,
      };
    case 'mantida':
      return { rotulo: 'A foto já servia', classe: 'st--info', frase: DO_MANTER[w.reason ?? ''] ?? 'A IA não mexeu na foto.', emCurso: false };
    case 'barrada':
      return {
        rotulo: 'Barrada pelo Compliance da imagem',
        classe: 'st--perigo',
        frase: `O Compliance da imagem barrou o ajuste: ${problemasDaImagem(w.compliance)}. A foto de antes ficou no item, e o ajuste não entrou em Fotos.`,
        emCurso: false,
      };
    case 'original':
    case 'falhou':
      return { rotulo: 'Com a foto de antes', classe: 'st--neutro', frase: `A foto ficou como estava: ${motivoDaIa(w.reason)}.`, emCurso: false };
    default:
      return { rotulo: 'IA na foto', classe: 'st--info', frase: 'A IA passou por esta foto.', emCurso: false };
  }
}

/**
 * A foto do item é a que a IA do plano ajustou (a rotina do Criativo, conferida pelo Compliance da imagem), e não uma foto
 * editada antes em Fotos: o trabalho da IA terminou sem versão esperando, e a edição da foto é a da receita (as mesmas
 * opções e o mesmo pedido).
 */
export function ajustadaPeloPlano(item: Pick<ContentPlanItem, 'ai_media' | 'ai_work'>): boolean {
  const m = item.ai_media ?? null;
  const w = item.ai_work ?? null;
  if (!m || !w || w.status !== 'feita' || w.candidate_id) return false;
  return w.steps.some((p) => p.options.light === m.options.light && p.options.background === m.options.background && p.options.framing === m.options.framing && (p.prompt ?? null) === (m.prompt ?? null));
}

/** O custo da foto ajustada pela IA do plano (a franquia e a receita com a conferência). */
export const CUSTO_DA_FOTO_DO_PLANO = `A foto foi ajustada pela IA do plano: ${PRECO_DA_FOTO}, e ${CUSTO_DA_IA_POR_FOTO}; o custo de IA soma no custo do plano.`;

/** A receita, em palavras (Lite) ou com a ferramenta (Pro): o que o código conferiu e mandou ao DMS Graph. */
export function receitaEmPalavras(w: Pick<AiWork, 'steps'>, pro: boolean): string[] {
  return w.steps.map((p) => {
    const mudou = oQueMudou(p.options);
    const pedido = p.prompt ? ` O pedido ao editor: “${p.prompt}”.` : '';
    if (pro) return `${p.tool} (DMS Graph): ${mudou}.${pedido}`;
    return mudou === 'só o pedido escrito' ? `Ajustar a foto só pelo pedido.${pedido}` : `Ajustar ${mudou}.${pedido}`;
  });
}

// ------------------------------------------------------------------ "Refazer esta mídia" e "Ficar com esta"

export const pedidosUsados = (item: Pick<ContentPlanItem, 'ai_work'>, plano: Pick<ContentPlan, 'ai_media_requests_used'>): string =>
  `Pedidos para a IA: ${item.ai_work?.requests_used ?? 0} de ${CONTENT_MEDIA_REDO_LIMITS.item} neste item e ${plano.ai_media_requests_used ?? 0} de ${CONTENT_MEDIA_REDO_LIMITS.plan} no plano.`;

export const DICA_DO_REFAZER = `Vai ao Criativo, depois das regras fixas: refaz só esta foto, a partir da original, e a versão nova chega ao lado desta. Custo: ${PRECO_DA_FOTO}, e ${CUSTO_DA_IA_POR_FOTO}.`;

/**
 * Se "Refazer esta mídia" pode ir agora, e o porquê quando não pode (a mesma ordem das recusas do servidor que a tela já
 * sabe: a foto, a IA em curso, a versão esperando, os limites; e o DMS Graph). O nível e o formato decidem antes se o
 * pedido aparece.
 */
export function podeRefazer(item: Pick<ContentPlanItem, 'photo_id' | 'ai_work'>, plano: Pick<ContentPlan, 'ai_media_requests_used'>, g: SituacaoDoGraph): string | null {
  const w = item.ai_work ?? null;
  if (!item.photo_id) return 'Este item ainda não tem foto de Fotos para a IA ajustar.';
  if (w && IA_EM_CURSO.includes(w.status)) return 'A IA ainda está nesta foto. Espere o resultado para pedir de novo.';
  if (w?.candidate_id) return 'Fique com uma das duas versões desta foto antes de pedir outra.';
  if ((w?.requests_used ?? 0) >= CONTENT_MEDIA_REDO_LIMITS.item) return `Este item já usou os ${CONTENT_MEDIA_REDO_LIMITS.item} pedidos para a IA.`;
  if ((plano.ai_media_requests_used ?? 0) >= CONTENT_MEDIA_REDO_LIMITS.plan) return `O plano já usou os ${CONTENT_MEDIA_REDO_LIMITS.plan} pedidos para a IA.`;
  if (g && !g.enabled) return 'A edição de foto pelo DMS Graph ainda não está liberada para a sua empresa.';
  if (g && !graphConectado(g)) return 'Conecte o DMS Graph em Contas conectadas para a IA refazer a foto.';
  if (franquiaAcabou(g)) return 'A franquia de imagem do mês acabou: o pedido volta a valer no mês que vem.';
  return null;
}

/** A conferência do pedido antes de mandar (V74: a mesma régua do servidor, `problemaDoPedidoDaFoto`). */
export function conferirPedidoDaMidia(texto: string): string | null {
  const t = texto.trim();
  if (!t) return 'Escreva o que mudar na foto: a luz, o fundo, o cenário ou o enquadramento.';
  // O campo já corta em 200 letras; o texto colado por outro caminho recebe a mesma recusa que o servidor daria (422).
  if (t.length > FOTO_EDICAO_PEDIDO_MAX) return `O pedido tem até ${FOTO_EDICAO_PEDIDO_MAX} letras: encurte e mande de novo.`;
  return problemaDoPedidoDaFoto(t)?.frase ?? null;
}

export const AVISO_DO_REFAZER = 'Pedido mandado: a versão nova chega ao lado desta em alguns minutos, e você fica com uma das duas.';

export function avisoDaEscolha(keep: 'new' | 'previous', r: Pick<EditContentPlanItemResponse, 'changed' | 'piece' | 'unscheduled'>): string {
  return keep === 'previous' ? 'A foto de antes ficou no item. A versão nova continua em Fotos.' : `A versão nova entrou no item. ${avisoDaEdicao(r)}`;
}

/** As recusas que pedem ler o plano de novo (o que a tela mostrava não é mais o que está no servidor). */
const RELER = new Set(['plano-mudou', 'item-fora', 'nao-encontrado', 'midia-em-andamento', 'versao-esperando', 'sem-versao-nova', 'limite-de-pedidos', 'nivel-sem-ia', 'pedido-repetido', 'funcao-desligada']);

/** A recusa do nível, do "Refazer esta mídia" e do "Ficar com esta": no campo (o pedido), ou na parte da IA da gaveta. */
export function erroDaIaNaMidia(p: Problema): { texto: string; noCampo: boolean; reler: boolean } {
  if (p.code === 'plano-mudou') return { texto: 'O calendário mudou desde que você abriu: a página leu de novo. Confira o item e tente de novo.', noCampo: false, reler: true };
  // A recusa no campo do pedido mostra a frase do campo (como a do nível, `erroDoNivel`), não o resumo do problema.
  const doCampo = p.status === 422 ? (p.errors ?? []).find((e) => e.path === 'prompt') : undefined;
  if (doCampo) return { texto: doCampo.message, noCampo: true, reler: RELER.has(p.code) };
  const texto = p.status >= 500 && p.trace_id ? `${p.detail ?? p.title} Código de rastreio: ${p.trace_id}` : (p.detail ?? p.errors?.[0]?.message ?? p.title);
  return { texto, noCampo: false, reler: RELER.has(p.code) };
}
