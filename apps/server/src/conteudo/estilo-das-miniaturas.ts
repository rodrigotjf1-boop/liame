import type { ContentImageTemplate } from '@liame/contracts';
import { tokensDaImagem } from '../ai/imagens.js';
import { custoMicros, type PrecoModelo, type TokensUsados } from '../ai/precos.js';
import {
  LADO_DA_MINIATURA,
  legendaParaOEstilo,
  LIMITES_DO_ESTILO,
  MINIATURAS_DO_ESTILO,
  type MiniaturaDoEstilo,
  type MotivoDaMiniatura,
  PROMPT_SOCIAL_ESTILO,
} from '../ai/social/estilo.js';
import { type CorDaImagem, nomeDaCor } from './imagens.js';
import { diaEHoraNoFuso, MELHORES_E_PIORES, type PublicacaoDoRaioX, rankingDoEngajamento } from './raio-x.js';

// O estilo das miniaturas com IA (plano de conteúdo, PC2, parte 4; §5.3; D-PC-7 e D-PC-33; P48, estados 8 a 10): as regras
// puras do código, sem banco e sem modelo. (1) A escolha das miniaturas que contam a história da conta: os 5 que mais e
// os 5 que menos trouxeram envios e salvos por mil alcançados (a régua dos melhores e dos piores do raio-x), um post de
// cada modelo de arte que a marca repete e, até 30, os seguintes do ranking, alternando os de cima e os de baixo, e por
// fim os mais novos; sem repetir. (2) O que cada miniatura leva ao modelo: os números do Instagram, as cores, o texto na
// arte e a legenda, escritos pelo código. (3) Os prazos de D-PC-33: a leitura ao ligar, a cada 30 dias e "Ler de novo"
// uma vez por semana. (4) O preço estimado da leitura, pelo tamanho máximo do pedido e pela tabela de preço do Liame.

/** A leitura volta sozinha a cada 30 dias (D-PC-33). */
export const DIAS_DA_RELEITURA = 30;
/** "Ler de novo" (e ligar de novo) vale uma vez por semana (D-PC-33). */
export const DIAS_DO_LER_DE_NOVO = 7;
const DIA_MS = 24 * 60 * 60 * 1000;

/** Uma publicação com a leitura da imagem (a PC2, parte 1) e o endereço da miniatura na Meta. */
export type PublicacaoDoEstilo = PublicacaoDoRaioX & {
  colors: CorDaImagem[];
  text_pct: number;
  has_price: boolean;
  /** O endereço da miniatura na Meta (o worker baixa de novo, na hora da leitura); nulo sem miniatura. */
  thumbnail_url: string | null;
};

/** Uma miniatura escolhida: o post, por que entrou e, quando é de um modelo que se repete, a descrição dele. */
export type MiniaturaEscolhida = { id: string; motivo: MotivoDaMiniatura; modelo: string | null };

/**
 * A escolha das miniaturas (§5.3: "os melhores, os piores e um de cada modelo repetido"), sem repetir e só entre os posts
 * com a imagem lida e a miniatura: primeiro os 5 melhores e os 5 piores pelo ranking do raio-x; depois um post de cada
 * modelo (o mais novo do grupo que pode ir; os grupos na ordem do raio-x, os maiores primeiro, a mesma imagem de novo
 * também); depois, até o máximo, os seguintes do ranking, um de cima e um de baixo por vez; e, sobrando lugar, os mais
 * novos. A ordem da lista é a ordem do contexto.
 */
export function escolherMiniaturas(
  publicacoes: readonly PublicacaoDoEstilo[],
  modelos: readonly ContentImageTemplate[],
  agora: Date,
  maximo = MINIATURAS_DO_ESTILO,
): MiniaturaEscolhida[] {
  const podem = publicacoes.filter((p) => p.colors.length > 0 && Boolean(p.thumbnail_url));
  const podeIr = new Set(podem.map((p) => p.id));
  const escolhidas: MiniaturaEscolhida[] = [];
  const ja = new Set<string>();
  const pegar = (id: string, motivo: MotivoDaMiniatura, modelo: string | null = null): boolean => {
    if (escolhidas.length >= maximo || ja.has(id) || !podeIr.has(id)) return false;
    ja.add(id);
    escolhidas.push({ id, motivo, modelo });
    return true;
  };
  const ranking = rankingDoEngajamento(podem, agora).map((r) => r.id);
  // Os 5 melhores e os 5 piores, como o raio-x os mostra (o pior que também é melhor fica só como melhor).
  const melhores = ranking.slice(0, MELHORES_E_PIORES);
  const piores = ranking.length > MELHORES_E_PIORES ? [...ranking].reverse().slice(0, MELHORES_E_PIORES) : [];
  for (const id of melhores) pegar(id, 'melhor');
  for (const id of piores) pegar(id, 'pior');
  // Um post de cada modelo que se repete: o mais novo do grupo que ainda não entrou.
  for (const m of modelos) {
    const id = m.media_ids.find((x) => podeIr.has(x) && !ja.has(x));
    if (id) pegar(id, 'modelo', m.description);
  }
  // O resto do ranking, alternando os de cima e os de baixo, até o máximo.
  let cima = 0;
  let baixo = ranking.length - 1;
  while (escolhidas.length < maximo && cima <= baixo) {
    pegar(ranking[cima]!, 'mais_envios');
    cima += 1;
    if (cima <= baixo && escolhidas.length < maximo) {
      pegar(ranking[baixo]!, 'menos_envios');
      baixo -= 1;
    }
  }
  // Sobrando lugar (os posts sem os números não entram no ranking), os mais novos.
  for (const p of [...podem].sort((a, b) => b.published_at.localeCompare(a.published_at) || a.id.localeCompare(b.id))) {
    if (escolhidas.length >= maximo) break;
    pegar(p.id, 'recente');
  }
  return escolhidas;
}

/** O dia em DD/MM/AAAA, no fuso da loja. */
function diaDoPost(instante: string, fuso: string): string {
  const d = diaEHoraNoFuso(instante, fuso).data;
  return `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
}

/** O nome das cores que mais pesam na imagem (até três, as que pesam ao menos 5% da área), sem repetir o nome. */
export function coresDaMiniatura(cores: readonly CorDaImagem[]): string[] {
  const nomes: string[] = [];
  for (const c of [...cores].sort((a, b) => b.weight - a.weight)) {
    if (c.weight < 0.05) continue;
    const nome = nomeDaCor(c.hex);
    if (!nomes.includes(nome)) nomes.push(nome);
    if (nomes.length === 3) break;
  }
  return nomes;
}

/** A miniatura como vai ao contexto (sem a referência, que sai depois do download, e sem a imagem). */
export function miniaturaDoPost(p: PublicacaoDoEstilo, e: MiniaturaEscolhida, fuso: string): Omit<MiniaturaDoEstilo, 'rotulo'> {
  const comNumeros = p.metrics_read_at !== null && p.reach !== null;
  const alcance = comNumeros ? p.reach! : null;
  return {
    id: p.id,
    motivo: e.motivo,
    formato: p.kind,
    data: diaDoPost(p.published_at, fuso),
    alcance,
    engajamento: alcance && alcance > 0 ? Math.round((((p.shares ?? 0) + (p.saved ?? 0)) * 1000 * 10) / alcance) / 10 : null,
    comentarios: comNumeros ? (p.comments ?? 0) : null,
    cores: coresDaMiniatura(p.colors),
    textoNaArte: Math.round(p.text_pct * 10) / 10,
    comPreco: p.has_price,
    modelo: e.modelo,
    legenda: legendaParaOEstilo(p.caption),
  };
}

// ------------------------------------------------------------ os prazos (D-PC-33)

const depoisDe = (d: Date, dias: number) => new Date(d.getTime() + dias * DIA_MS);

/**
 * Quando "Ler de novo" libera: uma semana depois da última leitura pedida por uma pessoa (ao ligar ou no "Ler de novo");
 * nulo quando nenhuma foi pedida. A leitura dos 30 dias, que ninguém pede, não conta.
 */
export function lerDeNovoLiberaEm(pedidaEm: Date | null): Date | null {
  return pedidaEm ? depoisDe(pedidaEm, DIAS_DO_LER_DE_NOVO) : null;
}

/** "Ler de novo" pode agora? */
export function podeLerDeNovo(pedidaEm: Date | null, agora: Date): boolean {
  const libera = lerDeNovoLiberaEm(pedidaEm);
  return libera === null || libera.getTime() <= agora.getTime();
}

/**
 * A leitura de quem liga: agora, ou, se a última leitura pedida foi há menos de uma semana (ligou, desligou e ligou de
 * novo), quando a semana fecha. Ligar e desligar não viram um jeito de ler (e pagar) mais de uma vez por semana.
 */
export function leituraAoLigar(pedidaEm: Date | null, agora: Date): Date {
  const libera = lerDeNovoLiberaEm(pedidaEm);
  return libera && libera.getTime() > agora.getTime() ? libera : agora;
}

/** A releitura dos 30 dias, contados da última descrição pronta. */
export function proximaReleitura(descritaEm: Date): Date {
  return depoisDe(descritaEm, DIAS_DA_RELEITURA);
}

// ------------------------------------------------------------ o preço estimado

/**
 * Caracteres por token na conta do tamanho máximo: o português fica perto de 3,5 a 4 no tokenizador da Anthropic; 3 dá
 * folga para cima (a estimativa é "até", nunca menos do que custa).
 */
export const CARACTERES_POR_UNIDADE_DO_MODELO = 3;
/** A saída máxima quando a tarefa ainda não tem rota (a rota traz o limite dela). */
export const SAIDA_PADRAO_DO_ESTILO = 2_000;
/** O texto da mensagem: o pedido, as marcas e a referência antes de cada miniatura. */
const MENSAGEM_MAXIMA = 400;

/**
 * Os tokens do maior pedido possível: o prompt, o contexto no limite (o código corta o dossiê para caber), a mensagem e as
 * 30 miniaturas no maior tamanho (512 × 512 px, pela regra da Anthropic, largura × altura / 750), mais a saída máxima.
 */
export function tokensMaximosDaLeitura(saidaMaxima: number): TokensUsados {
  const texto = PROMPT_SOCIAL_ESTILO.content.length + LIMITES_DO_ESTILO.contexto + MENSAGEM_MAXIMA;
  return {
    input: Math.ceil(texto / CARACTERES_POR_UNIDADE_DO_MODELO) + MINIATURAS_DO_ESTILO * tokensDaImagem(LADO_DA_MINIATURA, LADO_DA_MINIATURA),
    cacheRead: 0,
    cacheWrite: 0,
    output: saidaMaxima,
    reasoning: 0,
  };
}

/**
 * O preço estimado de uma leitura (em micros de dólar): o maior pedido possível pelo preço de cada candidato (o modelo da
 * rota; sem rota, os modelos da tabela de preço do Liame, e vale o mais caro), com a região de cada um (só nos Estados
 * Unidos custa 10% a mais). Sem preço, nulo: a tela não mostra número inventado.
 */
export function estimativaDaLeitura(candidatos: ReadonlyArray<{ preco: PrecoModelo; geo: 'us' | 'global' }>, saidaMaxima: number): bigint | null {
  if (!candidatos.length) return null;
  const tokens = tokensMaximosDaLeitura(saidaMaxima);
  return candidatos.reduce((maior, c) => {
    const custo = custoMicros(c.preco, tokens, { geo: c.geo });
    return custo > maior ? custo : maior;
  }, 0n);
}
