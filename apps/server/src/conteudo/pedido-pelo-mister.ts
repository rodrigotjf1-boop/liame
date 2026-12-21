import { CONTENT_PLAN_MAX_DAYS, CONTENT_PLAN_OBJECTIVES, type ContentPlan, type CreateContentPlanRequest, MISTER_PLAN_LIMITS } from '@liame/contracts';
import type { MotivoDoNaoDeu, RespostaDoPedidoRegem } from '../connectors/regem/pedido-de-plano.js';
import { type FormatoDoResumo, motivoDoTexto } from '../connectors/regem/resumo-marketing.js';
import { decidirAte } from './fim-do-plano.js';
import { somarDias } from './pecas.js';
import { textoComparavel } from './produtos.js';
import { diasEntre } from './regras.js';

// O pedido do próximo plano pelo Mister (P55; §20 de `docs/plano-conteudo.md`; D-PC-97 a D-PC-102): a parte pura. O pedido
// chega do Regem como DADO. Só os campos viram plano: o período, os formatos, o objetivo (um dos cinco do Liame) e o
// produto (só o que existe no ranking de vendas da marca, com o nome e o código DO LIAME). Nenhum texto do pedido chega ao
// Estrategista: o objetivo desconhecido vira o do plano atual, e o produto que não existe fica de fora. O nome de quem
// pediu só se mostra. O resto (como criar as peças, os canais, o teto por dia) é o do plano atual da marca (D-PC-98).

/** O limite de IA por plano e os pedidos por mês, enquanto ninguém mudou (D-PC-99). */
export const LIMITE_DE_CUSTO_PADRAO = MISTER_PLAN_LIMITS.cost_usd_micros.default;
export const LIMITE_DO_MES_PADRAO = MISTER_PLAN_LIMITS.per_month.default;
/** Os pedidos acabados ficam guardados por tantos dias (a lista da tela). */
export const DIAS_DOS_PEDIDOS = MISTER_PLAN_LIMITS.history_days;

/** O que do pedido não entrou no plano como veio, em código (a tela diz em palavras). */
export type NotaDoPedido = 'objetivo_do_plano_atual' | 'sem_o_produto' | 'comeca_hoje';

/** Por que não deu: o motivo do Regem (a lista fechada de lá) e o mais fino, do Liame, para a tela dizer o que resolver. */
export type NaoDeu = { motivo: MotivoDoNaoDeu; detalhe: string };

type MixDoPlano = ContentPlan['mix'];
/** O teto de cada formato no pedido de um plano (o de `Mix`, do contrato). */
const MAXIMO: Record<keyof MixDoPlano, number> = { reels: 31, carrossel: 31, foto: 31, story: 93 };
/** O formato do Regem no nome do Liame; o `video` do Regem não existe no plano. */
const FORMATO_NO_PLANO: Record<FormatoDoResumo, keyof MixDoPlano | null> = { foto: 'foto', carrossel: 'carrossel', reels: 'reels', stories: 'story', video: null };

/** Quantos de cada formato, no mix do plano; o formato que o plano não tem, ou a quantidade acima do teto, não vira plano. */
export function mixDoPedido(formatos: ReadonlyArray<{ formato: string; quantidade: number }>): { mix: MixDoPlano } | NaoDeu {
  const mix: MixDoPlano = { reels: 0, carrossel: 0, foto: 0, story: 0 };
  for (const f of formatos) {
    const chave = Object.hasOwn(FORMATO_NO_PLANO, f.formato) ? FORMATO_NO_PLANO[f.formato as FormatoDoResumo] : null;
    if (!chave) return { motivo: 'formato_desligado', detalhe: 'formato_fora_do_plano' };
    mix[chave] += f.quantidade;
  }
  for (const [chave, n] of Object.entries(mix)) if (n > MAXIMO[chave as keyof MixDoPlano]) return { motivo: 'outro', detalhe: 'quantidade_alta' };
  return { mix };
}

/** Quantas postagens o pedido soma. */
export const postagensPedidas = (formatos: ReadonlyArray<{ quantidade: number }>): number => formatos.reduce((n, f) => n + f.quantidade, 0);

/**
 * O período do plano: o pedido, dentro do que o plano aceita (até 31 dias). O pedido que já começou e ainda não acabou (o
 * plano atual terminou ontem) começa hoje; o que já acabou inteiro não vira plano.
 */
export function periodoDoPedido(p: { de: string; ate: string; hoje: string }): { de: string; ate: string; comecaHoje: boolean } | NaoDeu {
  if (p.ate < p.hoje) return { motivo: 'outro', detalhe: 'periodo_passado' };
  const de = p.de < p.hoje ? p.hoje : p.de;
  if (diasEntre(de, p.ate) + 1 > CONTENT_PLAN_MAX_DAYS) return { motivo: 'outro', detalhe: 'periodo_longo' };
  return { de, ate: p.ate, comecaHoje: de !== p.de };
}

type Objetivo = CreateContentPlanRequest['objective'];
const OBJETIVOS: readonly string[] = CONTENT_PLAN_OBJECTIVES;
const ehObjetivo = (v: string | null | undefined): v is Objetivo => typeof v === 'string' && OBJETIVOS.includes(v);

/** O objetivo do pedido, se é um dos do Liame; senão, o do plano atual (com a nota); sem nenhum, "sugerir". */
export function objetivoDoPedido(pedido: string | null, doPlanoAtual: string | null): { objetivo: Objetivo; nota: NotaDoPedido | null } {
  if (ehObjetivo(pedido)) return { objetivo: pedido, nota: null };
  return { objetivo: ehObjetivo(doPlanoAtual) ? doPlanoAtual : 'sugerir', nota: 'objetivo_do_plano_atual' };
}

/**
 * O produto do pedido no ranking de vendas da marca, pelo nome comparável INTEIRO (sem acento, sem pontuação): o destaque
 * leva o código e o nome do LIAME, nunca o texto que veio. Dois produtos com o mesmo nome, ou nenhum: sem destaque.
 */
export function produtoDoPedido(
  nome: string | null,
  produtos: ReadonlyArray<{ code: string; name: string }>,
): { destaque: NonNullable<ContentPlan['highlight']> | null; nota: NotaDoPedido | null } {
  if (nome === null) return { destaque: null, nota: null };
  const procurado = textoComparavel(nome);
  const achados = procurado ? produtos.filter((p) => textoComparavel(p.name) === procurado) : [];
  if (achados.length !== 1) return { destaque: null, nota: 'sem_o_produto' };
  return { destaque: { kind: 'produto', ref: achados[0]!.code, label: achados[0]!.name }, nota: null };
}

const CONTROLE_OU_ESPACO = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\s]+/gu;

/** Um texto que veio de fora numa linha só: sem caractere de controle, os espaços juntados, até `max` letras; vazio, nulo. */
export function umaLinha(v: string | null, max: number): string | null {
  const inteiro = (v ?? '').slice(0, 1000).replace(CONTROLE_OU_ESPACO, ' ').trim();
  // O contrato conta unidades de 16 bits: junta letra a letra (nunca metade de um caractere) até onde cabe.
  let cabe = '';
  for (const letra of inteiro) {
    if (cabe.length + letra.length > max) break;
    cabe += letra;
  }
  return cabe.trimEnd() || null;
}

/** O nome de quem pediu, para mostrar: uma linha, até 60. Vazio, "Presidente da loja". */
export const nomeParaMostrar = (nome: string): string => umaLinha(nome, 60) ?? 'Presidente da loja';

/** O primeiro nome de quem pediu o plano que já existe, para a resposta ao Regem; nulo quando a régua do texto não deixa. */
export function primeiroNome(nome: string | null | undefined): string | null {
  const primeiro = umaLinha(nome ?? null, 60)?.split(' ')[0] ?? '';
  return primeiro && motivoDoTexto(primeiro, 60) === null ? primeiro : null;
}

/** Micros de dólar em dólares com 2 casas, para cima (o presidente nunca lê menos do que foi gasto). */
export const dolares = (micros: number | string | bigint | null): number => Math.min(1000, Math.ceil(Number(micros ?? 0) / 10_000) / 100);

/** O primeiro dia do mês de um dia (o mês em que o pedido conta no limite). */
export const mesDoDia = (dia: string): string => `${dia.slice(0, 7)}-01`;

/** O último dia para decidir sobre um plano que começa em `de` (a folga das peças, a mesma conta do aviso do fim). */
export function prazoParaDecidir(de: string, hoje: string): string | null {
  const dia = decidirAte(somarDias(de, -1));
  return dia >= hoje ? dia : null;
}

// ---------------------------------------------------------------- a resposta ao Regem

export const respostaNaoDeu = (motivo: MotivoDoNaoDeu): RespostaDoPedidoRegem => ({ situacao: 'nao_deu', motivo });

type PlanoDaResposta = { id: string; de: string; ate: string; postagens: number; custoMicros: number | string | null; fotosFaltando: number };

/** `link` nulo: o app fora do `https` (desenvolvimento), que o Regem não aceita; o resto da resposta segue. */
export function respostaPronto(p: PlanoDaResposta, e: { hoje: string; link: string | null }): RespostaDoPedidoRegem {
  const prazo = prazoParaDecidir(p.de, e.hoje);
  return {
    situacao: 'pronto',
    plano: {
      inicio: p.de,
      fim: p.ate,
      postagens: Math.min(1000, p.postagens),
      custo_usd: dolares(p.custoMicros),
      fotos_faltando: Math.min(1000, p.fotosFaltando),
      ...(prazo ? { decidir_ate: prazo } : {}),
      ...(e.link ? { link: e.link } : {}),
    },
  };
}

/** Já existe um plano para o período: qual, quem pediu (o primeiro nome) e quando. */
export function respostaJaHavia(p: { de: string; ate: string; pedidoPor: string | null; pedidoEm: string | null }, e: { link: string | null }): RespostaDoPedidoRegem {
  const nome = primeiroNome(p.pedidoPor);
  return {
    situacao: 'ja_havia',
    plano: { inicio: p.de, fim: p.ate, ...(e.link ? { link: e.link } : {}) },
    ...(nome ? { quem_pediu: nome } : {}),
    ...(p.pedidoEm ? { pedido_em: p.pedidoEm } : {}),
  };
}

// ---------------------------------------------------------------- o que o pedido do plano recusou

/** O código do problema de `PlanoDeConteudoService.pedir` no motivo do Regem; o resto é `outro`, com o código no detalhe. */
const MOTIVO_DO_PROBLEMA: Readonly<Record<string, MotivoDoNaoDeu>> = {
  'acima-do-limite-de-custo': 'limite_de_custo',
  'stories-desligados': 'formato_desligado',
};

export function naoDeuPeloProblema(codigo: string): NaoDeu {
  const motivo = Object.hasOwn(MOTIVO_DO_PROBLEMA, codigo) ? MOTIVO_DO_PROBLEMA[codigo]! : 'outro';
  const limpo = codigo.toLowerCase().replace(/[^a-z0-9_-]/g, '-').slice(0, 60);
  return { motivo, detalhe: /^[a-z][a-z0-9_-]{1,59}$/.test(limpo) ? limpo : 'recusado' };
}

// ---------------------------------------------------------------- as esperas

/** As esperas da resposta que o Regem não recebeu, em minutos (a última se repete, até o prazo do pedido). */
export const ESPERAS_DA_RESPOSTA_MIN = [1, 2, 5, 10] as const;
export const esperaDaResposta = (n: number): number => ESPERAS_DA_RESPOSTA_MIN[Math.min(Math.max(n, 1), ESPERAS_DA_RESPOSTA_MIN.length) - 1]!;
