import { numerosDe } from '../ai/verificador-numeros.js';
import { normalizar } from './texto.js';

// Regras de texto que valem para o que vai a público num anúncio (A4, X6; `plano-a4.md` D-A4-28 e D-A4-29). As regras
// gerais (política, promessa de resultado, categoria proibida, dado pessoal) seguem em `texto.ts` e valem aqui também.
// Estas são conservadoras de propósito: o que elas barram não vai para a Meta, e a pessoa escreve de outro jeito. Base:
// `base-conhecimento.md` §6.2 (Código do CONAR: art. 27 §3º, preço e redução de preço; §4º, "grátis"; Anexo "F", item
// 2; Anexos "A", "P" e "T", bebida alcoólica; CDC, art. 37). Funções puras.

/**
 * Muda junto com qualquer lista abaixo. Versão 2 (X10, 08/12/2026; D-A4-49, D-A4-51 e D-A4-52): a lista da bebida
 * revista, as regras da peça de bebida (imperativo, excesso, advertência escrita, associações), as unidades na oferta
 * e a cláusula de advertência posta pelo código.
 */
export const REGRAS_DE_ANUNCIO_VERSAO = 2;

// As regex abaixo rodam sobre o texto normalizado (minúsculas, sem acento, espaços simples). São de alternativas
// literais, sem repetição aninhada: tempo linear no tamanho do texto.

/**
 * Bebida alcoólica: a que tem 0,5% de álcool ou mais (D-A4-49; Decreto 12.709/2025, art. 11, e Lei 11.705/2008), o que
 * põe a cerveja e o vinho sem álcool no mesmo caminho. O anúncio que a cita leva cláusula de advertência em qualquer
 * meio (inclusive o de bar e restaurante) e não pode ter apelo imperativo de consumo nem oferta exagerada de unidades
 * (CONAR, Anexos "A", "P" e "T"). A lista pega também o combo e o prato que levam a bebida no nome ("risoto ao vinho"):
 * seguem o caminho da bebida inteiro (D-A4-56). A batida entra só com a fruta ("batida de coco"), para a "carne batida"
 * não contar; o rum, com a palavra inteira ("rumo" não conta). O saquê com acento é conferido à parte (`SAQUE`): sem
 * acento, "saque" é o do caixa.
 */
const ALCOOL =
  /(?<![a-z0-9])(bebidas? alcoolicas?|cervejas?|chopes?|chopps?|vinhos?|espumantes?|champanhes?|champagnes?|proseccos?|lambruscos?|moscatel|malbec|cabernet|merlot|chardonnay|sauvignon|pinot noir|carmenere|tannat|caipirinhas?|caipiroskas?|caipisakes?|saquerinhas?|batidas? de (?:coco|maracuja|morango|limao|amendoim|pessego|abacaxi|caju|kiwi|uva|manga|goiaba|cupuacu|frutas?)|drinks?|drinques?|coquetel|coqueteis|whiskys?|whiskeys?|uisques?|vodcas?|vodkas?|gins?|rum|cachacas?|pingas?|aguardentes?|quentao|quentoes|tequilas?|mezcal|licor(?:es)?|conhaques?|absintos?|vermutes?|steinhaegers?|sidras?|hidromel|sakes?|long necks?|open bar|sangrias?|mojitos?|margaritas?|negronis?|martinis?|spritz|aperol|cuba libre|moscow mule|pina colada|jurupinga|catuaba|corote|ypioca|velho barreiro|heineken|budweiser|brahma|skol|itaipava|amstel|eisenbahn|spaten|stella artois|corona|becks|guinness|bohemia|smirnoff|absolut|tanqueray|bacardi|campari|jagermeister|johnnie walker|jack daniels|chivas)(?![a-z0-9])/g;

/** O saquê, só com o acento (sobre o texto em minúsculas, antes de tirar o acento). */
const SAQUE = /(?<!\p{L})(saqu[êé]s?)(?!\p{L})/gu;

/** "Grátis" e o que quer dizer o mesmo (CONAR, art. 27 §4º): só quando a oferta diz. Cada grupo é uma família. */
const GRATIS: Array<[string, RegExp]> = [
  ['gratis', /(?<![a-z0-9])(gratis|gratuit[oa]s?|de graca)(?![a-z0-9])/g],
  ['cortesia', /(?<![a-z0-9])(cortesias?|por conta da casa)(?![a-z0-9])/g],
  ['brinde', /(?<![a-z0-9])(brindes?)(?![a-z0-9])/g],
];

/** Endereço de site no texto: o destino do anúncio é o do rastreio do Liame, nunca um link escrito na peça. */
const LINK = /https?:|www\.|\.(?:com|net|org|br|app|io|me)(?:\/|\b)/i;

/** As bebidas alcoólicas citadas num texto (sem repetir), como foram reconhecidas. */
export function bebidasAlcoolicas(texto: string): string[] {
  const saque = [...texto.toLocaleLowerCase('pt-BR').matchAll(SAQUE)].map((m) => normalizar(m[1]!));
  return [...new Set([...[...normalizar(texto).matchAll(ALCOOL)].map((m) => m[1]!), ...saque])];
}

// ------------------------------------------------------------ a peça de bebida (X10; D-A4-51 e D-A4-52)

/**
 * O apelo imperativo de consumo (CONAR, Anexos "A", "P" e "T", item 1): as palavras que a lista barra sempre; o eval
 * pega o que ela não pega. O "vem" barra também no indicativo ("o combo vem com"): o prompt da bebida não o usa.
 */
const IMPERATIVO =
  /(?<![a-z0-9])(beba|bebam|bebe agora|peca ja|peca agora|pecam ja|aproveite|aproveitem|nao perca|nao percam|garanta|garantam|vem|venha|venham|bora|vamos beber|chega mais)(?![a-z0-9])/g;

/** A quantidade acima de uma unidade e as palavras de excesso (item 1: "a oferta exagerada de unidades"). */
const EXCESSO =
  /(?<![a-z0-9])(baldes?|em dobro|2 por 1|dois por um|3 por 2|tres por dois|leve \d+|leve (?:dois|duas|tres|quatro)|pague \d+|open bar|rodizio|a vontade|ilimitad[oa]s?|liberad[oa]s?|doses? duplas?|saideira|torres? de (?:chope|chopp|cerveja)s?)(?![a-z0-9])/g;

/**
 * Mais de uma unidade escrita com o número ("2 chopes", "três long necks", "meia dúzia de latas"). O número que é o
 * valor ("R$ 15 caipirinha") ou os centavos dele ("R$ 9,90 chope") não é quantidade: o lookbehind tira os dois.
 */
const UNIDADES =
  /(?<![a-z0-9]|\d,|r\$ ?)((?:[2-9]|[1-9]\d+|duas|dois|tres|quatro|cinco|seis|dez|doze|meia duzia|uma duzia)(?: de)? (?:x )?(?:chopes?|chopps?|cervejas?|long necks?|latas?|latinhas?|garrafas?|garrafinhas?|doses?|shots?|drinks?|drinques?|caipirinhas?|tacas?|copos?|canecas?|baldes?|unidades?))(?![a-z0-9])/g;

/** O desconto por quantidade ("a segunda sai pela metade", "na compra de 2"). */
const POR_QUANTIDADE = /(?<![a-z0-9])((?:a|na) segunda (?:sai|por|com|unidade|e gratis|de graca|pela metade)|na compra de \d+|a cada \d+|compre \d+)(?![a-z0-9])/g;

/**
 * A frase de advertência escrita pela IA (D-A4-51): a cláusula é posta só pelo código, para não sair duas vezes nem
 * trocada. Pega as seis frases do CONAR e o que diz o mesmo ("aprecie com moderação", "proibido para menores", "+18").
 */
const ADVERTENCIA =
  /(?<![a-z0-9])(com moderacao|destinad[oa]s? a adultos|consumo excessivo|nao exagere|bebe menos|se diverte mais|se for dirigir|nao beba|maiores de (?:18|dezoito)|menores de (?:18|dezoito)|proibid[oa]s? para menores|\+ ?18|18 ?\+)(?![a-z0-9])/g;

export type GrupoDaAssociacao = 'ingestao' | 'sucesso' | 'direcao' | 'esporte' | 'saude' | 'teor' | 'desafio' | 'trabalho' | 'agressividade' | 'infantil';

/**
 * O que a peça de bebida não associa à bebida (Anexos "A", "P" e "T", itens 2 e 3): alguém bebendo, sucesso e sedução,
 * direção, esporte, saúde e efeito, o teor, o desafio e o desdém por quem não bebe, o trabalho, a agressividade e o
 * universo infantil. Cada grupo é uma lista curta e literal: o eval pega o resto. Os cuidados de cada uma estão nos
 * testes ("carro-chefe" não é direção nem trabalho; "brigadeiro" não é briga).
 */
const ASSOCIACOES: Array<[GrupoDaAssociacao, RegExp]> = [
  ['ingestao', /(?<![a-z0-9])(bebendo|gole|goles|golada|virar o copo|vira vira|brindar|brindando|tomar umas|tomando umas)(?![a-z0-9])/g],
  ['sucesso', /(?<![a-z0-9])(sucesso|vencedor(?:es|a|as)?|campeao|campeoes|campea|conquistar|conquista|poderos[oa]s?|seduz\w*|seducao|sedutor\w*|sensual\w*|sexy|paquera\w*|coragem|corajos[oa]s?)(?![a-z0-9])/g],
  ['direcao', /(?<![a-z0-9])(dirigir|dirigindo|ao volante|volante|motorista|carros?|motos?|pilotar|estrada|racha)(?![a-z0-9-])/g],
  ['esporte', /(?<![a-z0-9])(esportes?|esportiv[oa]s?|atletas?|treinos?|academia|futebol|torcida|copa do mundo)(?![a-z0-9])/g],
  ['saude', /(?<![a-z0-9])(saude|saudavel|saudaveis|faz bem|relaxa|relaxar|relaxante|calmante|energia|energetic[oa]s?|vitalidade|digestiv[oa]s?|remedio)(?![a-z0-9])/g],
  ['teor', /(?<![a-z0-9])(teor|graduacao|\d+(?:[.,]\d+)? ?% ?(?:de alcool|abv|vol)|abv|\d+ ?(?:°|º)? ?gl|bem forte|mais forte|bate forte|derruba)(?![a-z0-9])/g],
  ['desafio', /(?<![a-z0-9])(desafio|desafie|desafiar|quem aguenta|aguenta mais|so os fortes|sem limites?|careta|caretas)(?![a-z0-9])/g],
  ['trabalho', /(?<![a-z0-9-])(trabalho|trabalhar|expediente|escritorio|chefe)(?![a-z0-9])/g],
  ['agressividade', /(?<![a-z0-9])(briga|brigas|brigar|brigando|porrada|agressiv[oa]s?|violencia|violent[oa]s?|treta)(?![a-z0-9])/g],
  ['infantil', /(?<![a-z0-9])(crianca|criancas|criancada|infantil|infantis|kids?|baixinhos|brinquedos?|desenho animado|escola|escolar)(?![a-z0-9])/g],
];

/** O que barra a peça de bebida, além das regras de todo anúncio. */
export type RegraDaBebida = 'imperativo' | 'excesso' | 'advertencia' | 'associacao';

export interface AchadoDaBebida {
  regra: RegraDaBebida;
  /** Na associação, o grupo dela. */
  grupo?: GrupoDaAssociacao;
  /** O trecho que casou, sem acento e em minúsculas. */
  trecho: string;
}

const achadosDe = (t: string, formato: RegExp): string[] => [...new Set([...t.matchAll(formato)].map((m) => m[1]!))];

/** As regras da peça de bebida num texto (o título ou o texto principal): vazio = passa. */
export function regrasDaBebida(texto: string): AchadoDaBebida[] {
  const t = normalizar(texto);
  const achados: AchadoDaBebida[] = [];
  for (const trecho of achadosDe(t, IMPERATIVO)) achados.push({ regra: 'imperativo', trecho });
  for (const trecho of new Set([...achadosDe(t, EXCESSO), ...achadosDe(t, UNIDADES), ...achadosDe(t, POR_QUANTIDADE)])) achados.push({ regra: 'excesso', trecho });
  for (const trecho of achadosDe(t, ADVERTENCIA)) achados.push({ regra: 'advertencia', trecho });
  for (const [grupo, formato] of ASSOCIACOES) for (const trecho of achadosDe(t, formato)) achados.push({ regra: 'associacao', grupo, trecho });
  return achados;
}

/**
 * A oferta com mais de uma unidade, palavra de excesso ou desconto por quantidade (D-A4-52): o anúncio de bebida não
 * a faz, e o pedido é barrado antes do modelo (`oferta_de_unidades`). A pessoa muda a oferta em Minha marca.
 */
export function unidadesNaOferta(oferta: string): string[] {
  const t = normalizar(oferta);
  return [...new Set([...achadosDe(t, EXCESSO), ...achadosDe(t, UNIDADES), ...achadosDe(t, POR_QUANTIDADE)])];
}

/**
 * As 6 frases comuns às Resoluções 01, 02 e 03 de 2008 do CONAR (base §6.4), na ordem do P53. A cláusula é posta pelo
 * código, em caixa alta, como a última frase do texto principal e numa faixa no pé da foto (D-A4-51). O texto daqui é
 * o que vai à Meta e à faixa: mudou uma letra, mudou a regra (sobe a versão).
 */
export const CLAUSULAS = {
  moderacao: 'BEBA COM MODERAÇÃO.',
  adultos: 'ESTE PRODUTO É DESTINADO A ADULTOS.',
  excesso: 'EVITE O CONSUMO EXCESSIVO DE ÁLCOOL.',
  exagero: 'NÃO EXAGERE NO CONSUMO.',
  menos: 'QUEM BEBE MENOS, SE DIVERTE MAIS.',
  dirigir: 'SE FOR DIRIGIR NÃO BEBA.',
} as const;
export const CHAVES_DA_CLAUSULA = ['moderacao', 'adultos', 'excesso', 'exagero', 'menos', 'dirigir'] as const;
export type ChaveDaClausula = (typeof CHAVES_DA_CLAUSULA)[number];
/** A frase de padrão (D-A4-51). */
export const CLAUSULA_PADRAO: ChaveDaClausula = 'moderacao';
export const ehChaveDaClausula = (v: unknown): v is ChaveDaClausula => typeof v === 'string' && (CHAVES_DA_CLAUSULA as readonly string[]).includes(v);

/** O que o Feed mostra do texto principal antes do "ver mais" (`TAMANHO_RECOMENDADO.texto`): a cláusula fica dentro. */
export const TEXTO_VISIVEL_NO_FEED = 125;
/** Entre o texto do Criativo e a cláusula: uma linha em branco. */
export const SEPARADOR_DA_CLAUSULA = '\n\n';

const tamanho = (t: string): number => Array.from(t).length;

/** Quanto sobra para o texto do Criativo com a frase escolhida: 104 com a de padrão, 87 com a mais longa. */
export const espacoDoTexto = (c: ChaveDaClausula): number => TEXTO_VISIVEL_NO_FEED - tamanho(CLAUSULAS[c]) - tamanho(SEPARADOR_DA_CLAUSULA);

/** O texto principal como vai à Meta: o do Criativo (ou da pessoa), uma linha em branco e a cláusula. */
export const textoComClausula = (texto: string, c: ChaveDaClausula): string => `${texto}${SEPARADOR_DA_CLAUSULA}${CLAUSULAS[c]}`;

/** O texto que vai à Meta termina na cláusula, depois da linha em branco, com texto antes, e cabe no que o Feed mostra? */
export function terminaNaClausula(texto: string, c: ChaveDaClausula): boolean {
  const fim = `${SEPARADOR_DA_CLAUSULA}${CLAUSULAS[c]}`;
  return texto.endsWith(fim) && texto.length > fim.length && tamanho(texto) <= TEXTO_VISIVEL_NO_FEED;
}

/** As palavras de "grátis" de um texto, cada uma com a família dela. */
export function palavrasDeGratis(texto: string): Array<{ familia: string; trecho: string }> {
  const t = normalizar(texto);
  return GRATIS.flatMap(([familia, formato]) => [...new Set([...t.matchAll(formato)].map((m) => m[1]!))].map((trecho) => ({ familia, trecho })));
}

/** As palavras de "grátis" do texto que as fontes (a oferta e o dossiê) não dizem. */
export function gratisForaDasFontes(texto: string, fontes: string[]): string[] {
  const ditas = new Set(fontes.flatMap(palavrasDeGratis).map((p) => p.familia));
  return palavrasDeGratis(texto)
    .filter((p) => !ditas.has(p.familia))
    .map((p) => p.trecho);
}

export const temLink = (texto: string): boolean => LINK.test(texto);

/** Um número como aparece num texto (o mesmo formato do verificador de números). */
const NUMERO = /\d[\d.,]*\d|\d/g;

/**
 * Os valores comerciais de um texto, como foram escritos: dinheiro ("R$ 34,90", "34,90 reais", "34,90") e percentual
 * ("20%", "20 por cento"). São o que só a oferta pode dizer: o resto dos números (quantidade, hora, ano) tem regra à parte.
 * O número com duas casas depois da vírgula conta como dinheiro mesmo sem o "R$" ("por 34,90"): é como o preço é escrito
 * no dia a dia. Uma nota escrita assim ("4,85") cai na mesma regra; com uma casa ("4,8"), não.
 */
export function valoresComerciais(texto: string): string[] {
  const valores: string[] = [];
  for (const m of texto.matchAll(NUMERO)) {
    const bruto = m[0];
    const antes = texto.slice(Math.max(0, m.index - 4), m.index);
    const depois = texto.slice(m.index + bruto.length, m.index + bruto.length + 12);
    const dinheiro = /R\$\s?$/i.test(antes) || /^\s?(?:reais|real)(?![a-zà-ÿ])/i.test(depois) || /,\d{2}$/.test(bruto);
    const percentual = /^\s?(?:%|por cento)/i.test(depois);
    if (dinheiro || percentual) valores.push(bruto);
  }
  return valores;
}

const forma = (valor: string): string => numerosDe(valor)[0] ?? '';

/**
 * Os valores comerciais do texto que a oferta não traz como valor comercial (o mesmo valor, em qualquer formato
 * equivalente). O "19" de "das 19h às 22h" não autoriza "R$ 19": a oferta precisa escrever o preço como preço.
 */
export function valoresForaDaOferta(texto: string, oferta: string): string[] {
  const daOferta = new Set(valoresComerciais(oferta).map(forma));
  return valoresComerciais(texto).filter((v) => !daOferta.has(forma(v)));
}
