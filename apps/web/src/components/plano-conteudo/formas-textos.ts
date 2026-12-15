import {
  CONTENT_PLAN_AI_SHARES,
  CONTENT_PLAN_FORMS,
  CONTENT_PLAN_FORMS_THAT_CREATE,
  type ContentPlan,
  type ContentPlanAiShare,
  type ContentPlanForm,
  type ContentPlanMaterialCheck,
  type CustoDaForma,
  type CustoDasFormas,
  custoDasFormas,
  type DmsGraphSituation,
  SEGUNDOS_DO_VIDEO_CRIADO,
} from '@liame/contracts';
import type { Problema } from '@/lib/api';
import { usdEstimado } from './criar-com-ia-textos';

// "Como criar as peças?" (PC18; `plano-conteudo.md` §19.2, §19.3 e §19.9; D-PC-83 a D-PC-86, D-PC-89 e D-PC-96; o P51 v3):
// as cinco formas, nenhuma marcada, cada uma com a frase, o custo e a franquia, pela MESMA conta do servidor
// (`custoDasFormas`, do `@liame/contracts`; V74) sobre a conferência do material do pedido e a situação do DMS Graph. Só
// com a função `formas_e_direcao` (sem ela, a gaveta pergunta os dois níveis de antes). As formas 3 a 5 pedem a fonte para
// criar (`creation` da conferência: a chave de IA da empresa ou o DMS Graph com a criação liberada); sem ela, ficam
// desligadas e dizem o que resolve. Funções puras.

export const NOME_DA_FORMA: Readonly<Record<ContentPlanForm, string>> = {
  originais: 'Só os originais',
  ajustes: 'Originais com ajustes da IA',
  completar: 'A IA completa o que falta',
  misturar: 'Originais e criados pela IA',
  tudo_ia: 'Tudo pela IA',
};

export const FRASE_DA_FORMA: Readonly<Record<ContentPlanForm, string>> = {
  originais: 'O seu material como está: o código recorta, comprime e monta. O que faltar vira pedido de material.',
  ajustes: 'A IA ajusta a luz, a cor, o fundo e o corte do seu material, nunca o produto. O que faltar vira pedido de material.',
  completar: 'O seu material como está, e a IA cria o que falta.',
  misturar: 'O seu material e uma parte criada pela IA, para variar.',
  tudo_ia: 'A IA cria as peças. Do seu material, só a foto real do produto entra, como base (L1).',
};

/** O número da forma na tela ("3 · A IA completa o que falta"). */
export const numeroDaForma = (f: ContentPlanForm): number => CONTENT_PLAN_FORMS.indexOf(f) + 1;
export const ehForma = (x: unknown): x is ContentPlanForm => typeof x === 'string' && (CONTENT_PLAN_FORMS as readonly string[]).includes(x);
export const criaDoZero = (f: ContentPlanForm): boolean => CONTENT_PLAN_FORMS_THAT_CREATE.includes(f);

export const PARTES_DA_IA: ReadonlyArray<{ valor: ContentPlanAiShare; rotulo: string }> = CONTENT_PLAN_AI_SHARES.map((v) => ({
  valor: v,
  rotulo: v === 25 ? '1 em 4' : v === 50 ? 'Metade' : '3 em 4',
}));

export const ERRO_SEM_FORMA = 'Escolha como criar as peças.';

/** A situação do DMS Graph que a gaveta lê (a ligação, a franquia de imagem e a de vídeo). Nula sem a leitura. */
export type GraphDasFormas = Pick<DmsGraphSituation, 'enabled' | 'link' | 'quota' | 'create'> | null;
export type CriacaoDaConferencia = NonNullable<ContentPlanMaterialCheck['creation']>;

const resto = (q: { used: number; total: number } | null | undefined): number | null => (q ? Math.max(0, q.total - q.used) : null);

/** A franquia de imagem do mês acabou (com o DMS Graph como fonte): as formas 3 a 5 só pela chave da empresa. */
export function franquiaAcabou(criacao: CriacaoDaConferencia | null, graph: GraphDasFormas): boolean {
  return criacao?.source === 'graph' && !!graph?.quota && graph.quota.total > 0 && resto(graph.quota) === 0;
}

export interface EscolhaDasFormas {
  parte: ContentPlanAiShare;
  ajustar: boolean;
  direcao: boolean;
}

/**
 * O custo das cinco formas pela conta do contrato. A fonte vem da conferência do material (`creation`); a franquia que
 * resta, do DMS Graph (nula pela chave da empresa ou quando o Graph não respondeu: o servidor confere antes de gastar).
 * Com a franquia de imagem acabada, as formas 3 a 5 ficam desligadas (o P51: só pela chave da empresa).
 */
export function formasDoPedido(conferencia: Pick<ContentPlanMaterialCheck, 'formats' | 'creation'>, graph: GraphDasFormas, e: EscolhaDasFormas): CustoDasFormas {
  const criacao = conferencia.creation ?? null;
  const acabou = franquiaAcabou(criacao, graph);
  const fonte = acabou ? null : criacao?.source === 'chave' || criacao?.source === 'graph' ? criacao.source : null;
  const imagens = resto(graph?.quota);
  const segundos = resto(graph?.create?.video_quota);
  return custoDasFormas({
    conferencia,
    fonte,
    video: criacao?.video === true,
    restam: fonte === 'graph' && imagens !== null ? { imagens, segundos: segundos ?? 0 } : null,
    parte: e.parte,
    ajustar: e.ajustar,
    direcao: e.direcao,
  });
}

const plural = (n: number, um: string, varios: string): string => `${n} ${n === 1 ? um : varios}`;
const usd = (v: number): string => usdEstimado(Math.round(v * 1_000_000));

/** "3 imagens e 12 s", "3 imagens", "12 s de vídeo". */
export function franquiaCurta(imagens: number, segundos: number): string {
  if (imagens && segundos) return `${plural(imagens, 'imagem', 'imagens')} e ${segundos} s`;
  if (imagens) return plural(imagens, 'imagem', 'imagens');
  return `${segundos} s de vídeo`;
}

/** Por que as formas 3 a 5 estão desligadas e o que resolve (o P51 v3, §19.2). */
export function motivoSemFonte(criacao: CriacaoDaConferencia | null, graph: GraphDasFormas): string {
  if (franquiaAcabou(criacao, graph)) {
    const volta = graph?.create?.resets_on ? ` Volta em ${dataCurta(graph.create.resets_on)}.` : '';
    return `a franquia de imagem do DMS Graph neste mês acabou.${volta} Até lá, só pela chave de IA da empresa, em Contas conectadas.`;
  }
  if (graphSemCriar(criacao, graph)) return 'libere a criação no cartão do DMS Graph (Contas conectadas › DMS Graph › "Liberar criar imagem e vídeo") ou informe a chave de IA da empresa em Contas conectadas.';
  if (criacao?.reason === 'em_avaliacao') return 'a criação pelo DMS Graph ainda não foi liberada pelo Liame. Até lá, só pela chave de IA da empresa, em Contas conectadas.';
  return 'conecte o DMS Graph ou informe a chave de IA da empresa, em Contas conectadas.';
}

/**
 * O DMS Graph está conectado só para ajustar (sem a permissão de criar imagem): pelo motivo da conferência, ou pela situação
 * do Graph quando a pessoa a vê.
 */
export const graphSemCriar = (criacao: CriacaoDaConferencia | null, graph: GraphDasFormas): boolean =>
  criacao?.reason === 'sem_permissao' || (!criacao?.source && !!graph?.link && !graph.create?.image);

/** A faixa do topo das formas sem fonte para criar (o P51 v3): o título e o texto; nula com a fonte ou sem a função. */
export function faixaSemFonte(criacao: CriacaoDaConferencia | null, graph: GraphDasFormas): { titulo: string; texto: string } | null {
  if (!criacao || criacao.reason === 'funcao') return null;
  if (franquiaAcabou(criacao, graph)) {
    const q = graph!.quota!;
    const volta = graph?.create?.resets_on ? `; volta em ${dataCurta(graph.create.resets_on)}` : '';
    return {
      titulo: 'A franquia de imagem do DMS Graph acabou',
      texto: `Foram ${q.used} de ${q.total} imagens neste mês, divididas com o Regem e com a edição de foto${volta}. Até lá, as formas 3 a 5 ficam desligadas, a não ser pela chave de IA da empresa. As formas 1 e 2 continuam.`,
    };
  }
  if (criacao.source) return null;
  if (graphSemCriar(criacao, graph))
    return {
      titulo: 'A criação não está liberada no DMS Graph',
      texto: 'O DMS Graph está conectado só para ajustar. Para as formas 3 a 5, libere a criação no cartão dele (Contas conectadas › DMS Graph › "Liberar criar imagem e vídeo") ou informe a chave de IA da empresa em Contas conectadas. As formas 1 e 2 continuam.',
    };
  if (criacao.reason === 'em_avaliacao')
    return {
      titulo: 'A criação pelo DMS Graph ainda não foi liberada',
      texto: 'O DMS Graph está pronto, mas o Liame ainda não liberou a criação por ele. Até lá, as formas 3 a 5 só pela chave de IA da empresa, em Contas conectadas. As formas 1 e 2 continuam.',
    };
  return {
    titulo: 'Falta uma fonte para criar',
    texto: 'As formas 3 a 5 pedem o DMS Graph conectado, com a criação liberada, ou a chave de IA da empresa. As duas ficam em Contas conectadas. As formas 1 e 2 continuam.',
  };
}

/** A linha da franquia do mês, embaixo das formas: o que já foi usado (nula sem a leitura do DMS Graph). */
export function linhaDaFranquia(graph: GraphDasFormas): string | null {
  const q = graph?.quota;
  if (!graph?.link || !q || !q.total) return null;
  const v = graph.create?.video_quota;
  const video = v && v.total ? ` e ${v.used} de ${v.total} s de vídeo` : '';
  return `A franquia do DMS Graph neste mês: ${q.used} de ${q.total} imagens${video} já usados, divididos com o Regem e com a edição de foto. Cada forma diz acima quanto usa.`;
}

function dataCurta(iso: string): string {
  const [a, m, d] = iso.split('-');
  return a && m && d ? `${d}/${m}/${a}` : iso;
}

/** A linha do custo de uma forma, como a opção mostra (o custo de IA do Liame e o que usa da franquia ou da chave). */
export function custoDaOpcao(cf: CustoDaForma, fonte: 'chave' | 'graph' | null): string {
  const imagens = cf.imagens.cabem;
  const segundos = cf.videos.segundos;
  // Só o texto da opção na tela (o servidor refaz a conta e decide o que cabe): nada de acesso decidido aqui.
  // nosemgrep: ajinabraham.njsscan.generic.logic_bypass.node_logic_bypass
  const naoCabe = cf.imagens.cabem < cf.imagens.pedidas ? `; cabem ${cf.imagens.cabem} das ${cf.imagens.pedidas} imagens` : '';
  if (!imagens && !segundos) return `Perto de ${usd(cf.usd)} de IA.`;
  if (fonte === 'chave') return `Perto de ${usd(cf.usd)} de IA, e ${franquiaCurta(imagens, segundos)} pela chave de IA da empresa, ao preço do provedor.`;
  const t = franquiaCurta(imagens, segundos);
  return `${t.charAt(0).toUpperCase()}${t.slice(1)} da franquia, e perto de ${usd(cf.usd)} de IA${naoCabe}.`;
}

const cap = (t: string): string => `${t.charAt(0).toUpperCase()}${t.slice(1)}`;

/**
 * A franquia da forma escolhida, dita antes de pedir (D-PC-89; o P51 v3): o que o plano usa e o que resta no mês. Pela chave,
 * o que vai ao provedor dela. O que não cabe segue a forma de baixo, pela mesma conta do contrato (o ajuste fica com o
 * original; a peça que faltava espera material). Nula quando a forma não usa imagem nem vídeo.
 */
export function franquiaDaForma(cf: CustoDaForma, fonte: 'chave' | 'graph' | null, graph: GraphDasFormas): { texto: string; detalhe: string | null; naoCabe: boolean } | null {
  const imagens = cf.imagens.cabem;
  const segundos = cf.videos.segundos;
  const fora = cf.imagens.pedidas - cf.imagens.cabem + (cf.videos.pedidos - cf.videos.cabem);
  if (!imagens && !segundos && !fora) return null;
  if (fonte === 'chave') return { texto: `Pela chave de IA da empresa: ${franquiaCurta(imagens, segundos)}.`, detalhe: 'Não usa a franquia do DMS Graph; vale o preço do provedor da chave.', naoCabe: false };
  const ri = resto(graph?.quota);
  const rs = resto(graph?.create?.video_quota);
  const resta = ri !== null ? `Restam ${plural(ri, 'imagem', 'imagens')}${rs !== null ? ` e ${rs} s de vídeo` : ''} neste mês, divididos com o Regem e com a edição de foto.` : null;
  if (!fora) return { texto: `${cap(franquiaCurta(imagens, segundos))} da franquia do DMS Graph.`, detalhe: resta, naoCabe: false };
  const segue = fora === 1 ? 'A outra segue' : `As outras ${fora} seguem`;
  return {
    texto: `Dá para criar ${imagens + cf.videos.cabem} das ${cf.imagens.pedidas + cf.videos.pedidos}.`,
    detalhe: `${resta ? `${resta} ` : ''}A IA faz as que cabem, na ordem dos dias. ${segue} a forma de baixo: o ajuste fica com o original, e a peça que faltava vira pedido de material.`,
    naoCabe: true,
  };
}

/** O que a forma 3 ou 4 faz com "Ajustar também os originais": o que soma antes de marcar, ou que já está no custo. */
export function somaDoAjuste(com: CustoDaForma, sem: CustoDaForma, ajustar: boolean): string {
  if (ajustar) return 'Já está no custo acima.';
  const di = Math.abs(com.imagens.cabem - sem.imagens.cabem);
  const dv = Math.abs(com.videos.segundos - sem.videos.segundos);
  if (!di && !dv) return 'Não muda o custo deste plano.';
  return `Soma ${franquiaCurta(di, dv)} da franquia e perto de ${usd(Math.abs(com.usd - sem.usd))} de IA.`;
}

/** A frase da parte da forma 4: quantas a IA cria, e por que menos que a parte (o produto ela não cria). */
export function fraseDaParte(cf: CustoDaForma, parte: ContentPlanAiShare): string {
  const alvo = Math.round((parte / 100) * cf.pecas);
  const menos = cf.criadas < alvo ? ': o máximo sem o produto, que ela não cria' : '';
  return `Neste plano, a IA cria ${cf.criadas} das ${cf.pecas} peças${menos}. Se o seu material não der, ela cria o resto, nunca o produto.`;
}

/**
 * "A IA cria N" na conferência do material (PC20, parte 3; o P51 v3), depois da frase do material: pela forma escolhida, as
 * imagens e os vídeos que a IA cria e cabem (na franquia, ou pela chave). Nula sem a forma, com a forma que não cria ou
 * desligada, e quando ela não cria nenhuma.
 */
export function fraseDaCriacao(cf: Pick<CustoDaForma, 'disponivel' | 'criadas' | 'imagens' | 'videos'> | null): string | null {
  if (!cf || !cf.disponivel || !cf.criadas) return null;
  const partes = [
    cf.imagens.cabem ? plural(cf.imagens.cabem, 'imagem', 'imagens') : '',
    cf.videos.cabem ? `${plural(cf.videos.cabem, 'vídeo', 'vídeos')} de ${SEGUNDOS_DO_VIDEO_CRIADO} s` : '',
  ].filter(Boolean);
  return `A IA cria ${cf.criadas}: ${partes.join(' e ')}.`;
}

/** Uma linha de "A franquia do DMS Graph" em "O que o plano cobre": o que o plano criou e o que restava no pedido. */
export type LinhaDaFranquia = { nome: string; usou: string; conta: string; parte: number | null; rotulo: string; nota: string };

/**
 * "A franquia do DMS Graph" em "O que o plano cobre" (PC20, parte 3; D-PC-89; o P51 v3): pela chave da empresa, uma frase;
 * pelo Graph, as imagens e o vídeo que o plano criou contra o que restava da franquia quando a pessoa pediu (o que o plano
 * guardou; a franquia do mês, ao vivo, fica no cartão do DMS Graph). Nula no plano que não cria.
 */
export function franquiaDoPlano(
  criacao: ContentPlan['create_source'],
  imagens: number,
  videos: number,
): { via: 'chave'; texto: string } | { via: 'graph'; linhas: LinhaDaFranquia[]; semLeitura: boolean } | null {
  if (!criacao) return null;
  const segundos = videos * SEGUNDOS_DO_VIDEO_CRIADO;
  if (criacao.source === 'chave') {
    const usou = imagens || segundos ? franquiaCurta(imagens, segundos) : 'nenhuma peça criada até agora';
    return { via: 'chave', texto: `Pela chave de IA da empresa: ${usou}. Não usa a franquia do DMS Graph; vale o preço do provedor da chave.` };
  }
  const q = criacao.quota;
  const parte = (n: number, total: number | undefined): number | null => (total ? Math.min(100, Math.round((n / total) * 100)) : null);
  const linhas: LinhaDaFranquia[] = [
    {
      nome: 'Imagens',
      usou: `este plano: ${imagens}`,
      conta: q ? `${imagens} de ${q.images}` : plural(imagens, 'imagem', 'imagens'),
      parte: parte(imagens, q?.images),
      rotulo: q ? `${imagens} das ${q.images} imagens que restavam no pedido` : `${plural(imagens, 'imagem criada', 'imagens criadas')} pelo plano`,
      nota: q ? `Restavam ${plural(q.images, 'imagem', 'imagens')} quando o plano foi pedido, divididas com o Regem e com a edição de foto.` : '',
    },
  ];
  if (segundos || (q && q.seconds > 0))
    linhas.push({
      nome: 'Vídeo',
      usou: `este plano: ${segundos} s`,
      conta: q ? `${segundos} de ${q.seconds} s` : `${segundos} s`,
      parte: parte(segundos, q?.seconds),
      rotulo: q ? `${segundos} dos ${q.seconds} segundos de vídeo que restavam no pedido` : `${segundos} segundos de vídeo criados pelo plano`,
      nota: q ? `Restavam ${q.seconds} s quando o plano foi pedido.` : '',
    });
  return { via: 'graph', linhas, semLeitura: !q };
}

/** A etiqueta "Para quem está começando" (D-PC-84): a conta do material, sem marcar a forma. */
export const fraseDoComecando = (c: Pick<CustoDasFormas, 'pecas' | 'comMaterial'>): string =>
  `O seu material cobre ${c.comMaterial} das ${c.pecas} peças.`;

/**
 * "A forma de criar" em "O que o plano cobre" (o P51 v3): o nome e a frase da forma do plano, com a parte mínima da IA (forma
 * 4) e o "Ajustar também os originais" (formas 3 e 4). O plano de antes da PC18 é "Só os originais" ou "Ajustes".
 */
export function formaDoPlano(p: Pick<ContentPlan, 'ai_level' | 'ai_share' | 'ai_adjust_originals'>): { nome: string; texto: string } {
  const f: ContentPlanForm = ehForma(p.ai_level) ? p.ai_level : 'originais';
  const rotulo = PARTES_DA_IA.find((x) => x.valor === p.ai_share)?.rotulo;
  const parte = f === 'misturar' && p.ai_share ? ` A parte mínima da IA: ${rotulo ? rotulo.toLowerCase() : `${p.ai_share}%`}.` : '';
  const ajuste = f === 'completar' || f === 'misturar' ? (p.ai_adjust_originals ? ' O seu material também é ajustado ("Ajustar também os originais").' : ' O seu material é usado como está.') : '';
  return { nome: NOME_DA_FORMA[f], texto: `${FRASE_DA_FORMA[f]}${parte}${ajuste}` };
}

/** A recusa do servidor nas formas (409 `funcao-desligada` em `ai_level`, 422 `parte-da-ia`, 422 `ajustar-os-originais`). */
export function erroDaForma(p: Problema): string | null {
  const doCampo = (p.errors ?? []).find((e) => e.path === 'ai_level' || e.path === 'ai_share' || e.path === 'ai_adjust_originals');
  return doCampo ? doCampo.message : null;
}

/** O corpo das formas no pedido do plano: só o que a forma escolhida usa (V158: o servidor recusa o resto). */
export function corpoDasFormas(forma: ContentPlanForm, parte: ContentPlanAiShare, ajustar: boolean): { ai_level: ContentPlanForm; ai_share?: ContentPlanAiShare; ai_adjust_originals?: boolean } {
  return {
    ai_level: forma,
    ...(forma === 'misturar' ? { ai_share: parte } : {}),
    ...((forma === 'completar' || forma === 'misturar') && ajustar ? { ai_adjust_originals: true } : {}),
  };
}
