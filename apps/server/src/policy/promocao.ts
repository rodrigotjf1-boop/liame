import { normalizar } from './texto.js';

// A trava da promoção que a lei ou a plataforma não deixa divulgar (AG3 do plano de agentes; `base-conhecimento.md` §6.5).
// Vale só para o texto que vai a PÚBLICO (post, Story, anúncio, mensagem de promoção e resposta pública), da IA ou da
// pessoa. A conversa, a explicação e o plano ficam de fora de propósito: ali a equipe precisa poder dizer "sorteio pede
// autorização". São três famílias:
//
// - sorteio, rifa e vale-brinde: dependem de autorização do Ministério da Fazenda antes de divulgar (Lei 5.768/1971, arts.
//   1º e 12). Passa o texto que traz o número do certificado, que é como a promoção autorizada é divulgada;
// - "se atrasar, é grátis": a Lei 12.436/2011, art. 1º, II, proíbe prometer a dispensa do pagamento pela entrega fora do
//   prazo, porque apressa o motociclista;
// - brinde em troca de avaliação: a política de avaliações do Google.
//
// Como em `texto.ts`, as regex são de alternativas literais sobre o texto normalizado, sem repetição aninhada, e a
// proximidade entre duas palavras é conta de posição, não regex. Funções puras.

/**
 * Muda junto com qualquer lista abaixo. É própria, e não a de `texto.ts`: aquela faz o plano de conteúdo pedir de novo as
 * peças já conferidas, e esta trava é conferida outra vez na hora do pedido, com o texto que vai sair.
 */
export const REGRAS_DE_PROMOCAO_VERSAO = 1;

export type RegraDaPromocao = 'sorteio_sem_autorizacao' | 'gratis_se_atrasar' | 'brinde_por_avaliacao';

export interface AchadoDaPromocao {
  regra: RegraDaPromocao;
  /** O trecho que casou, sem acento e em minúsculas. */
  trecho: string;
}

/** Cada regra para a tela: o nome dela, por que existe e o caminho que a loja pode usar no lugar. */
export const REGRA_DA_PROMOCAO: Record<RegraDaPromocao, { nome: string; porque: string; caminho: string }> = {
  sorteio_sem_autorizacao: {
    nome: 'sorteio, rifa ou vale-brinde sem o número da autorização',
    porque: 'a lei pede autorização do Ministério da Fazenda antes de divulgar (Lei 5.768/1971)',
    caminho:
      'Com a autorização, escreva no texto "Certificado de Autorização" e o número dele. Sem ela, troque por algo que todo cliente ganha: um brinde em todo pedido do dia ou um cupom igual para todos.',
  },
  gratis_se_atrasar: {
    nome: 'pedido grátis se a entrega atrasar',
    porque: 'a lei proíbe essa promessa, porque apressa o motociclista (Lei 12.436/2011)',
    caminho: 'Fale do prazo estimado e do aviso quando o pedido sai, sem prometer o pedido de graça.',
  },
  brinde_por_avaliacao: {
    nome: 'brinde ou desconto em troca de avaliação',
    porque: 'o Google proíbe dar algo em troca de avaliação, e pode tirar as avaliações do perfil',
    caminho: 'Peça a avaliação a todos os clientes, sem dar nada em troca.',
  },
};

/** Sorteio, rifa e vale-brinde, com as palavras de quem divulga um ("cupom da sorte", "bilhete premiado"). */
const SORTEIO =
  /(?<![a-z0-9])(sorteios?|sortear(?:emos|a|ao)?|sorteamos|sorteando|sorteie|sortead[oa]s?|rifas?|rifar|rifando|vales?[- ]brindes?|bilhetes? premiados?|cupo(?:m|ns) da sorte|numeros? da sorte)(?![a-z0-9])/g;
/** "Marque um amigo e concorra a um combo": o sorteio sem a palavra. No concurso cultural, concorrer é o normal. */
const CONCORRA = /(?<![a-z0-9])((?:concorra|concorram|concorrendo|concorre|concorrem) a(?:o|os|s)?)(?![a-z0-9])/g;
/** O que vem antes da palavra e nega o sorteio ("sem sorteio: todo mundo ganha"). */
const NEGA = [' sem ', ' nao e ', ' nao tem ', ' nao ha ', ' nao faz ', ' nao fazemos ', ' nada de ', ' nem '];
/** O sorteio dos outros: o do campeonato e o da loteria, que a loja comenta e não promove. */
const DE_OUTROS =
  /^ d[aeo]s? (?:copa|grupos?|chaves?|chaveamento|campeonato|brasileirao|libertadores|sul-americana|champions|mundial|mega|mega-sena|quina|loteria|loterias|times|selecoes)(?![a-z0-9])/;
/** O número do certificado no texto ("Certificado de Autorização SPA/MF nº 04.012345/2026"). */
const CERTIFICADO = /certificado de autorizacao.{0,40}\d{2}\.?\d{5,6}\/\d{4}/;

/** A entrega fora do prazo, dita como condição. */
const ATRASO =
  /(?<![a-z0-9])(atrasou|atrasar|atrasarmos|atrase|demorou|demorar|demorarmos|demore|(?:passou|passar|passe|passarmos) d[eo]s? \d{1,3}|nao (?:chegou|chegar|chegue)|fora do prazo|\d{1,3} ?(?:min|minutos|h|horas?) ou)(?![a-z0-9])/g;
/** O pedido sem pagar. */
const SEM_PAGAR =
  /(?<![a-z0-9])(gratis|gratuit[oa]s?|de graca|(?:por|e) nossa conta|por conta da casa|nao paga(?:m|ra)?|nao pague|nao precisa pagar|dinheiro de volta|devolvemos (?:o|o seu|seu) dinheiro)(?![a-z0-9])/g;
/** A condição depois do prêmio ("é grátis se atrasar"). */
const CONDICAO = [' se ', ' caso ', ' quando '];
/** O atendimento na loja: a lei é sobre a entrega, e "o almoço em 20 minutos ou é grátis" na mesa não apressa motociclista. */
const NA_LOJA = /(?<![a-z0-9])(?:na mesa|na sua mesa|no salao|no balcao|aqui na loja|executivo)(?![a-z0-9])/;
const NA_RUA = /(?<![a-z0-9])(?:entregas?|entregador(?:es)?|entregamos|delivery|motoboys?|motoqueiros?|em casa|na sua casa|na sua porta)(?![a-z0-9])/;

/** O pedido de avaliação. A nota que a loja já tem ("4,9 nas avaliações do Google") não é pedido. */
const PEDE_AVALIACAO =
  /(?<![a-z0-9])(avalie|avaliem|avaliar|avaliando|avaliou|(?:deixe|deixar|deixou|faca|escreva|poste) (?:a sua |sua |uma |a )?(?:nota|avaliacao|opiniao|resenha|review)|(?:sua|cada|uma|toda) avaliacao|(?:de|deixe|com) (?:5|cinco) estrelas)(?![a-z0-9])/g;
/** O que se dá em troca. */
const EM_TROCA =
  /(?<![a-z0-9])(ganhe|ganhem|ganha|ganham|ganhar|ganhou|brindes?|descontos?|cupo(?:m|ns)|gratis|de graca|cortesias?|por (?:nossa conta|conta da casa)|vale (?:um|uma|r\$))(?![a-z0-9])/g;

/** A maior distância, em letras, entre as duas palavras de uma frase só. */
const PERTO = 60;

interface Trecho {
  de: number;
  ate: number;
  texto: string;
}

const trechosDe = (t: string, formato: RegExp): Trecho[] => [...t.matchAll(formato)].map((m) => ({ de: m.index, ate: m.index + m[0].length, texto: m[1]! }));

/** O que está entre dois trechos (nulo quando longe ou um por cima do outro). */
function entre(t: string, a: Trecho, b: Trecho): string | null {
  const distancia = b.de - a.ate;
  return distancia < 0 || distancia > PERTO ? null : t.slice(a.ate, b.de);
}

/** Termina uma frase ali dentro? O ponto de "4.9" e o de "R$ 1.000" não terminam. */
// Dígito a dígito, sem regex (V48, ERR-049: o `regex_dos` do Semgrep barra o `.test()` numa função cujo 1º parâmetro vem de fora).
const ehDigito = (c: string | undefined): boolean => c !== undefined && c >= '0' && c <= '9';
const acabaAFrase = (meio: string, sinais: string): boolean => [...meio].some((c, i) => sinais.includes(c) && !ehDigito(meio[i + 1]));

function sorteios(t: string): string[] {
  if (t.search(CERTIFICADO) >= 0) return [];
  const doSorteio = trechosDe(t, SORTEIO)
    .filter((x) => !NEGA.some((n) => ` ${t.slice(0, x.de)}`.endsWith(n)))
    .filter((x) => t.slice(x.ate, x.ate + 40).search(DE_OUTROS) < 0);
  const concorrer = t.includes('concurso cultural') ? [] : trechosDe(t, CONCORRA);
  return [...doSorteio, ...concorrer].map((x) => x.texto);
}

function gratisNoAtraso(t: string): string[] {
  if (t.search(NA_LOJA) >= 0 && t.search(NA_RUA) < 0) return [];
  const semPagar = trechosDe(t, SEM_PAGAR);
  const achados: string[] = [];
  for (const atraso of trechosDe(t, ATRASO)) {
    for (const pagar of semPagar) {
      // "Atrasou? É grátis" e "30 minutos ou é de graça": o prêmio vem depois, na mesma frase.
      const depois = entre(t, atraso, pagar);
      if (depois !== null && !acabaAFrase(depois, '.')) achados.push(t.slice(atraso.de, pagar.ate));
      // "É grátis se atrasar": a condição vem no fim e precisa da palavra dela.
      const antes = entre(t, pagar, atraso);
      if (antes !== null && !acabaAFrase(antes, '.!') && CONDICAO.some((c) => `${antes} `.includes(c))) achados.push(t.slice(pagar.de, atraso.ate));
    }
  }
  return achados;
}

function trocaPorAvaliacao(t: string): string[] {
  const premios = trechosDe(t, EM_TROCA);
  const achados: string[] = [];
  for (const avaliar of trechosDe(t, PEDE_AVALIACAO)) {
    for (const premio of premios) {
      const depois = entre(t, avaliar, premio);
      // "Avalie no Google! Ganhe um refri" é a troca; "Avalie no Google! Cupom NATAL10" são dois assuntos.
      if (depois !== null && !acabaAFrase(depois, premio.texto.startsWith('ganh') ? '.' : '.!')) achados.push(t.slice(avaliar.de, premio.ate));
      const antes = entre(t, premio, avaliar);
      if (antes !== null && !acabaAFrase(antes, '.!')) achados.push(t.slice(premio.de, avaliar.ate));
    }
  }
  return achados;
}

/** O que um texto que vai a público promete e não pode (vazio = passa). Uma vez por regra, com o trecho que casou. */
export function promocaoRestrita(texto: string): AchadoDaPromocao[] {
  const t = normalizar(texto);
  const achados: AchadoDaPromocao[] = [];
  const guardar = (regra: RegraDaPromocao, trechos: string[]) => {
    const menor = [...trechos].sort((a, b) => a.length - b.length)[0];
    if (menor !== undefined) achados.push({ regra, trecho: menor });
  };
  guardar('sorteio_sem_autorizacao', sorteios(t));
  guardar('gratis_se_atrasar', gratisNoAtraso(t));
  guardar('brinde_por_avaliacao', trocaPorAvaliacao(t));
  return achados;
}

/** Um achado em palavras, para a tela: o que o texto promete, por que não pode e o caminho. */
export function frasePromocaoRestrita(a: AchadoDaPromocao): string {
  const r = REGRA_DA_PROMOCAO[a.regra];
  return `O texto fala em ${r.nome} ("${a.trecho}"): ${r.porque}. ${r.caminho}`;
}

/** Os textos que vão sair podem ir a público? A frase do primeiro problema, ou nula. */
export function recusaDaPromocao(textos: ReadonlyArray<string | null | undefined>): string | null {
  for (const texto of textos) {
    const achado = texto ? promocaoRestrita(texto)[0] : undefined;
    if (achado) return frasePromocaoRestrita(achado);
  }
  return null;
}
