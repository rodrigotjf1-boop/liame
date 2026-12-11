import type { AdPieceFinding, AdPieceOptionsResponse, AdPieceVersion, AlcoholWarning, BrandAlcoholAdsResponse } from '@liame/contracts';
import { quandoComHora } from '@/lib/formato';

// O anúncio de bebida alcoólica nas telas (A4, X10; protótipo P53, aprovado pelo dono em 07/12/2026; D-A4-48 a
// D-A4-59): os textos do ajuste em Minha marca, do pedido da peça, da peça aberta, da campanha nova e de Sua equipe. As
// frases saem do que a API manda (`GET /v1/brand-alcohol-ads` e `GET /v1/ad-pieces/options`); quem decide é o servidor,
// de novo em cada pedido. A cláusula de advertência é posta pelo Liame, nunca pela IA, e a tela só a mostra.

type Opcoes = AdPieceOptionsResponse;
type BebidaDasOpcoes = NonNullable<Opcoes['alcohol']>;
type Oferta = Opcoes['offers'][number];
type Ajuste = BrandAlcoholAdsResponse;

const emLista = (itens: string[]) => (itens.length < 2 ? itens.join('') : `${itens.slice(0, -1).join(', ')} e ${itens.at(-1)}`);
const aspas = (t: string) => `“${t}”`;
const contar = (t: string) => [...t].length;

/** A frase sem o ponto do fim, como ela vai na faixa da foto ("BEBA COM MODERAÇÃO"). */
export const fraseDaFaixa = (t: string): string => t.replace(/\.$/, '');

/** O tom da etiqueta (as classes `st--*` que a tela já tem). */
export type TomDaBebida = 'espera' | 'concluido' | 'ia' | 'perigo';

// ------------------------------------------------------------------ Minha marca: o ajuste (D-A4-50 e D-A4-51)

export const TITULO_DO_AJUSTE = 'Anúncios com bebida alcoólica';
export const SUB_DO_AJUSTE = 'O anúncio das ofertas que citam bebida alcoólica, com a cláusula de advertência e só para maiores de 18. Vale para todas as lojas da marca.';

/** A situação do ajuste: a função da distribuição primeiro, depois o ajuste da marca. */
export function situacaoDaBebida(b: Pick<Ajuste, 'available' | 'enabled'>): { rotulo: string; tom: TomDaBebida } {
  if (!b.available) return { rotulo: 'Ainda não disponível', tom: 'espera' };
  return b.enabled ? { rotulo: 'Ligado', tom: 'concluido' } : { rotulo: 'Desligado', tom: 'espera' };
}

export const AINDA_NAO_DISPONIVEL =
  'O Criativo ainda não escreve anúncio de bebida alcoólica. A DMS libera para cada empresa depois da avaliação do Criativo e do texto novo dos Termos de uso. Até lá, a oferta que cita bebida não vira anúncio.';
export const LIBERA_DEPOIS = 'Libera depois da avaliação';

/** O que muda ao ligar (P53, o cartão desligado). */
export const O_QUE_MUDA_AO_LIGAR = [
  'O Criativo passa a escrever o anúncio das ofertas que citam bebida alcoólica, com a cláusula de advertência posta pelo Liame no fim do texto e numa faixa no pé da foto.',
  'O anúncio vai só para maiores de 18, só com foto, só nos Feeds do Facebook e do Instagram, e só para o cardápio, com o botão “Saiba mais”.',
  'Ficam de fora o vídeo, o post, o Google, o WhatsApp e a oferta com mais de uma unidade. O post e as mensagens continuam sem falar de bebida.',
] as const;

/** Quem liga (D-A4-50), para quem não é o Dono: "Só o Dono, Rodrigo, liga, com a declaração da empresa." */
export function soODonoLiga(dono: string | null): string {
  return dono ? `Só o Dono, ${dono}, liga, com a declaração da empresa.` : 'Só o Dono liga, com a declaração da empresa.';
}
/** Quem vem de uma agência só vê a situação (D-A4-50). */
export const agenciaSoVe = (marca: string): string => `Quem liga é o Dono da ${marca}; o Dono e o Administrador da empresa desligam.`;
export const ADMINISTRADOR_DESLIGA = 'Desligar não pede código. Ligar de novo é só com o Dono.';

/** "Rodrigo (Dono), hoje, 16:20": quem ligou e quando (só o Dono liga). */
export function ligadoPor(b: Pick<Ajuste, 'enabled_by_name' | 'enabled_at'>, agora: Date): string | null {
  if (!b.enabled_by_name || !b.enabled_at) return null;
  return `${b.enabled_by_name} (Dono), ${quandoComHora(b.enabled_at, agora)}`;
}

/** A declaração guardada: a versão e do que ela trata. */
export function linhaDaDeclaracao(versao: number | null): string {
  return versao ? `Versão ${versao}: as licenças, nada a menores de 18 e o anúncio que a empresa aprova` : 'Ainda não declarada';
}

export const campanhasNoArEmTexto = (n: number): string => (n === 0 ? 'Nenhuma' : String(n));

/**
 * A faixa depois de desligar (P53; D-A4-48): as campanhas de bebida que seguem no ar e o botão que pede a pausa de cada
 * uma. O Liame não pausa sozinho; o pedido de pausar é a volta da ativação, em Aprovações. Nula com o caminho aberto ou
 * sem campanha no ar. `rotulo` nulo: todas já têm o pedido de pausar esperando.
 */
export function faixaDasCampanhasNoAr(b: Pick<Ajuste, 'available' | 'enabled' | 'live_campaigns' | 'live_campaign_activations'>): { titulo: string; texto: string; rotulo: string | null } | null {
  const n = b.live_campaigns;
  if ((b.available && b.enabled) || n === 0) return null;
  const m = b.live_campaign_activations.length;
  const esperando = Math.max(0, n - m);
  const um = n === 1;
  const texto = um
    ? 'O Liame não pausa sozinho. Sem o ajuste, ela não recebe peça nova e não pode ser ativada de novo.'
    : 'O Liame não pausa sozinho. Sem o ajuste, elas não recebem peça nova e não podem ser ativadas de novo.';
  const jaPedidas = esperando === 0 ? '' : esperando === 1 ? ' Uma já tem o pedido de pausar em Aprovações.' : ` ${esperando} já têm o pedido de pausar em Aprovações.`;
  return {
    titulo: um ? 'Desligado. 1 campanha de bebida segue no ar' : `Desligado. ${n} campanhas de bebida seguem no ar`,
    texto: `${texto}${jaPedidas}`,
    rotulo: m === 0 ? null : m === 1 ? (um ? 'Pausar a campanha' : 'Pausar 1') : `Pausar as ${m}`,
  };
}

/** Depois de pedir a volta de cada ativação: os pedidos de pausar esperam a aprovação com o código do app, em Aprovações. */
export function depoisDePausar(pedidos: number, falhas: number): { texto: string; tipo: 'ok' | 'perigo' } {
  if (pedidos === 0) return { texto: 'Nenhum pedido de pausar saiu. Tente de novo, ou desfaça a ativação de cada campanha em Aprovações.', tipo: 'perigo' };
  const base = pedidos === 1 ? 'O pedido de pausar está em Aprovações' : `Os ${pedidos} pedidos de pausar estão em Aprovações`;
  const resto = falhas === 0 ? '' : falhas === 1 ? ' Um não saiu: desfaça a ativação dele em Aprovações.' : ` ${falhas} não saíram: desfaça a ativação deles em Aprovações.`;
  return { texto: `${base}: aprove com o código do app para pausar na Meta.${resto}`, tipo: falhas ? 'perigo' : 'ok' };
}

// ------------------------------------------------------------------ a gaveta "Ligar" (P53)

export const NOTA_DO_LIGAR =
  'O Criativo passa a escrever o anúncio das ofertas que citam bebida alcoólica (o chope, o combo com chope, o prato com vinho no nome). Cada anúncio leva a cláusula de advertência, posta pelo Liame, e vai só para maiores de 18, só com foto, só nos Feeds e só para o cardápio. Vale para todas as lojas da marca.';
export const CONTINUA_DE_FORA = [
  'O vídeo, o Reels, o post do Instagram e o carrossel.',
  'O Google e o WhatsApp.',
  'O post, as respostas e as mensagens aos clientes sobre bebida: o Social media e as mensagens continuam sem falar disso.',
  'A oferta com mais de uma unidade (“em dobro”, “2 por 1”, balde).',
] as const;
export const DICA_DA_DECLARACAO = 'Fica registrada com o seu nome, a hora e a versão do texto. Os Termos de uso tratam disso nos itens 2, 7.8 e 13.1.';
export const FALTA_DECLARAR = 'Marque as três declarações para ligar. Elas ficam registradas com o seu nome e a hora.';
export const FRASE_DE_PADRAO_LITE = 'É a de padrão. No Pro, você escolhe outra das 6 frases do CONAR.';

/** A dica da frase no Pro: o espaço do texto vai da frase mais longa à mais curta. */
export function dicaDaFrase(frases: AlcoholWarning[]): string {
  const espacos = frases.map((f) => f.body_max);
  if (!espacos.length) return 'Cada peça pode usar outra, no Pro.';
  return `Cada peça pode usar outra, no Pro. A frase mais longa deixa menos espaço ao texto: de ${Math.min(...espacos)} a ${Math.max(...espacos)} caracteres.`;
}

/** Depois de ligar (P53): a faixa de sucesso. */
export function depoisDeLigar(frase: string): { titulo: string; texto: string } {
  return {
    titulo: 'Anúncios com bebida alcoólica ligados',
    texto: `O Criativo passa a escrever o anúncio das ofertas que citam bebida, com ${aspas(frase)} no fim do texto e na faixa da foto, só para maiores de 18.`,
  };
}

// ------------------------------------------------------------------ as ofertas (Minha marca e o pedido da peça)

/**
 * A marca da oferta que cita bebida (P53): a de mais de uma unidade não vira anúncio; com o caminho aberto, a de bebida
 * vai com a cláusula, só para maiores de 18; com ele fechado, não vira anúncio. Nula na oferta que não cita bebida.
 */
export function marcaDaOferta(o: Pick<Oferta, 'problems' | 'alcohol_words'>, bebida: Pick<BebidaDasOpcoes, 'available' | 'enabled'> | undefined): { rotulo: string; tom: TomDaBebida } | null {
  if (!o.alcohol_words?.length) return null;
  if (o.problems.some((p) => p.reason === 'oferta_de_unidades')) return { rotulo: 'Mais de uma unidade: sem anúncio', tom: 'perigo' };
  if (bebida?.available && bebida.enabled && !o.problems.length) return { rotulo: 'Bebida: anúncio com a cláusula, 18+', tom: 'ia' };
  return { rotulo: 'Cita bebida: sem anúncio', tom: 'espera' };
}

/** A oferta vai pelo caminho da bebida: cita bebida, o caminho está aberto e nada a impede. */
export const ofertaDeBebida = (o: Pick<Oferta, 'problems' | 'alcohol_words'>, bebida: Pick<BebidaDasOpcoes, 'available' | 'enabled'> | undefined): boolean =>
  Boolean(o.alcohol_words?.length) && Boolean(bebida?.available && bebida.enabled) && !o.problems.length;

/**
 * Por que a oferta de bebida não vai ao Criativo (P53, `bloqueioDoPedido`), com o que fazer. Nulo quando ela não cita
 * bebida ou quando vai pelo caminho da bebida. `souDono`: quem pede é quem liga.
 */
export function bloqueioDaOfertaDeBebida(o: Pick<Oferta, 'problems' | 'alcohol_words'>, bebida: BebidaDasOpcoes | undefined): { forte: string; texto: string; irParaMinhaMarca: boolean } | null {
  const palavras = o.alcohol_words ?? [];
  if (!palavras.length) return null;
  const cita = `esta oferta cita ${emLista(palavras.slice(0, 3))}`;
  const unidades = o.problems.find((p) => p.reason === 'oferta_de_unidades');
  if (unidades) {
    return {
      forte: `A oferta tem mais de uma unidade (${aspas(unidades.excerpt)}).`,
      texto: 'O anúncio de bebida mostra uma unidade só, sem palavra de excesso. Mude a oferta em Minha marca.',
      irParaMinhaMarca: true,
    };
  }
  if (!bebida?.available) {
    return { forte: 'Ainda não disponível.', texto: `O Criativo não escreve anúncio que cita bebida alcoólica (${cita}). A DMS libera esse anúncio para cada empresa depois da avaliação.`, irParaMinhaMarca: false };
  }
  if (!bebida.enabled) {
    const quem = bebida.can_enable ? 'Você liga lá, com a declaração da empresa.' : bebida.owner_name ? `Quem liga é o Dono, ${bebida.owner_name}.` : 'Quem liga é o Dono.';
    return {
      forte: 'O Criativo não escreve anúncio de bebida alcoólica',
      texto: `(${cita}) enquanto “Anúncios com bebida alcoólica” estiver desligado em Minha marca. ${quem}`,
      irParaMinhaMarca: true,
    };
  }
  return null;
}

/** A nota da oferta que vai pelo caminho da bebida (P53, `notaBebida`). */
export function notaDaOfertaDeBebida(o: Pick<Oferta, 'alcohol_words'>, bebida: Pick<BebidaDasOpcoes, 'warning_text' | 'body_max'>): string {
  const palavras = emLista((o.alcohol_words ?? []).slice(0, 3));
  return `Esta oferta cita bebida alcoólica (${palavras}): a peça segue o caminho da bebida. O Liame põe a cláusula ${aspas(bebida.warning_text)} no fim do texto e numa faixa no pé da foto; o texto do Criativo fica com até ${bebida.body_max} caracteres; a campanha vai só para maiores de 18, só nos Feeds, para o cardápio, com “Saiba mais”.`;
}

export const SO_CARDAPIO_NA_BEBIDA = 'O anúncio de bebida leva só ao cardápio da loja, com o botão “Saiba mais”: o WhatsApp fica de fora.';
export const SO_FOTO_NA_BEBIDA = 'Na peça de bebida, só foto: o vídeo fica fora nesta fase.';
export const INSTRUCAO_NA_BEBIDA =
  'Na peça de bebida, a instrução não pede apelo para beber, mais de uma unidade, associação (como trabalho, direção, saúde ou sucesso) nem frase de advertência: a cláusula é posta pelo Liame.';

// ------------------------------------------------------------------ a peça aberta (D-A4-51)

/** O total que o Feed mostra antes do "ver mais": o espaço do texto, a linha em branco e a frase. */
const limiteDoFeed = (w: Pick<AlcoholWarning, 'text' | 'body_max'>): number => w.body_max + 2 + contar(w.text);

/**
 * A contagem da peça de bebida (P53): o texto do Criativo no espaço que a frase deixa e o texto com a cláusula nos 125
 * caracteres que o Feed mostra. `frases`: as 6, para achar o espaço da frase da versão; sem ela, só o total.
 */
export function contagemDaClausula(v: Pick<AdPieceVersion, 'body' | 'warning'>, frases: AlcoholWarning[]): { texto: string; acima: boolean } | null {
  const w = v.warning;
  if (!w) return null;
  const total = contar(w.full_body);
  const frase = frases.find((f) => f.key === w.key);
  const limite = frase ? limiteDoFeed(frase) : 125;
  const texto = frase ? `Texto do Criativo: ${contar(v.body)} de ${frase.body_max} · com a cláusula: ${total} de ${limite} caracteres, o que o Feed mostra antes do “ver mais”` : `Com a cláusula: ${total} de ${limite} caracteres, o que o Feed mostra antes do “ver mais”`;
  return { texto, acima: total > limite };
}

/** Na escolha da frase (Pro): cabe neste texto ou não, e por quê. */
export function cabeAFrase(corpo: string, w: Pick<AlcoholWarning, 'text' | 'body_max'>): { cabe: boolean; texto: string } {
  const total = contar(corpo) + 2 + contar(w.text);
  const limite = limiteDoFeed(w);
  return total <= limite
    ? { cabe: true, texto: `Cabe: ${total} de ${limite} caracteres.` }
    : { cabe: false, texto: `Não cabe neste texto: daria ${total} de ${limite}. Com ela, o texto do Criativo fica com até ${w.body_max}; peça outra versão com esta frase.` };
}

export const ONDE_FICA_A_CLAUSULA = [
  ['No fim do texto principal', ', em caixa alta, depois de uma linha em branco.'],
  ['Numa faixa no pé da foto', ', com pelo menos 10% da altura. O Liame compõe a faixa numa cópia; a sua foto em Fotos fica como está.'],
  ['Quem põe é o Liame', ', nunca o Criativo, e ela não se edita: editar a peça muda só o texto do Criativo.'],
] as const;
export const POSTA_PELO_LIAME = 'posta pelo Liame';
/** A frase da peça, no Lite: qual é, e onde se escolhe outra. */
export const fraseNoLite = (frase: string): string => `A frase desta peça é ${aspas(frase)}. No Pro, dá para escolher outra das 6 frases do CONAR nesta peça.`;
export const FRASE_MUDA_NO_EDITAR = 'Para usar outra das 6 frases, edite o texto: a peça ganha uma versão nova, conferida de novo.';
export const TESTE_SEM_BEBIDA = 'O teste de criativo e o de região não aceitam a peça de bebida nesta fase: eles mudam o público e os criativos.';
export const BOTAO_DA_BEBIDA = 'No anúncio de bebida, o botão é sempre “Saiba mais”, para o cardápio.';

/** A contagem do texto do Criativo na peça de bebida: o espaço que a frase deixa antes dela. */
export function contagemDoTextoDaBebida(n: number, espaco: number): { texto: string; acima: boolean } {
  return { texto: `${n} de ${espaco} caracteres antes da cláusula${n > espaco ? ' (passa do espaço)' : ''}`, acima: n > espaco };
}

/** As 6 conferências do item "Bebida alcoólica" (P53, a lista `BEB`), na ordem das regras do servidor. */
export const CONFERENCIAS_DA_BEBIDA = [
  'Sem apelo imperativo de consumo',
  'Uma unidade só, sem palavra de excesso',
  'Ninguém bebendo; sem sucesso, sedução ou coragem',
  'Sem direção, esporte, saúde, desempenho, teor ou efeito',
  'Sem desafio, trabalho, agressividade ou universo infantil',
  'Sem frase de advertência escrita pela IA',
] as const;

// Os achados do item, como o servidor os explica (`criativo/base.ts`, `mensagemDoAchado`).
const ACHADO_DA_BEBIDA: Record<string, string> = {
  bebida_imperativo: 'apelo imperativo de consumo',
  bebida_excesso: 'mais de uma unidade ou palavra de excesso',
  bebida_advertencia: 'frase de advertência escrita pelo Criativo, e a cláusula é posta só pelo Liame',
  bebida_associacao: 'associação que o CONAR não deixa',
};

/** O item "Bebida alcoólica" da conferência: passou, ou o que barrou, com o trecho. */
export function itemDaBebida(situacao: 'ok' | 'aviso' | 'falha', achados: AdPieceFinding[]): { titulo: string; texto: string } {
  if (situacao === 'ok') {
    return { titulo: 'Segue as regras da peça de bebida', texto: `${CONFERENCIAS_DA_BEBIDA.join('; ')}. E o texto com a cláusula cabe no que o Feed mostra antes do “ver mais”.` };
  }
  const partes = achados.map((f) =>
    f.kind === 'aviso_fora_do_feed'
      ? `mais caracteres do que cabem antes da cláusula (${f.excerpt}): com ela, passaria do que o Feed mostra antes do “ver mais”`
      : `${ACHADO_DA_BEBIDA[f.kind] ?? f.kind.replaceAll('_', ' ')} (${aspas(f.excerpt)})`,
  );
  return { titulo: 'Bate numa regra da peça de bebida', texto: `O texto tem ${emLista(partes) || 'um trecho que a regra da bebida não deixa'}.` };
}

// ------------------------------------------------------------------ a campanha nova da peça de bebida (D-A4-53 a D-A4-55)

export const AVISO_18 = 'É anúncio de bebida alcoólica: a idade, o público, onde ele aparece e o botão são postos pelo Liame e conferidos de novo antes de ativar.';
export const CONFIRMACAO_DA_BEBIDA = 'Confirmo que a foto mostra só a bebida da oferta, sem ninguém bebendo e sem pessoa que pareça ter menos de 25 anos.';
export const DICA_DA_CONFIRMACAO_DA_BEBIDA =
  'O CONAR pede que quem aparece seja e pareça maior de 25 anos e que o anúncio não mostre ninguém bebendo. O Liame não reconhece pessoas nem bebidas na foto: a confirmação é sua e fica na auditoria.';
/** A recusa sem a confirmação, como a do servidor (`midia-sem-confirmacao`). */
export const SEM_CONFIRMACAO_DA_BEBIDA = 'Confirme o que a foto mostra. O Liame não reconhece pessoas nem bebidas na foto.';
export const MIDIA_DA_BEBIDA = 'Na peça de bebida, só foto com a faixa. O vídeo na internet segue a regra da TV (a cláusula no fim, com 1/10 da duração), e o post vai como está, sem lugar para a cláusula.';
/** As recusas da conferência da gaveta, antes de mandar (o servidor recusa com `bebida-so-foto` e `bebida-so-cardapio`). */
export const SO_FOTO_NA_CAMPANHA_DE_BEBIDA = 'Na peça de bebida, só foto: escolha uma foto de Fotos. A faixa da cláusula vai no pé dela.';
export const SO_CARDAPIO_NA_CAMPANHA_DE_BEBIDA = 'O anúncio de bebida leva só ao cardápio da loja, com o botão “Saiba mais”.';
/** A dica do "O que você quer do anúncio" na peça de bebida: o destino e o botão, e por que o WhatsApp fica fora. */
export const DESTINO_DA_BEBIDA = 'O anúncio de bebida leva só ao cardápio da loja, com o botão “Saiba mais”: o “Pedir agora” é um imperativo de compra na própria peça.';
export const WHATSAPP_FORA_DA_BEBIDA = 'O WhatsApp fica fora: ele só aceita bebida pela Plataforma, com licença e nunca a menores de 18, e a conversa cai no número da loja.';

/** "Quem vê e onde aparece" na campanha de bebida (P53), sem a linha do país (o desvio do plano: só o raio ou os bairros). */
export const QUEM_VE_NA_BEBIDA: readonly (readonly [string, string])[] = [
  ['Idade', '18 anos ou mais, posta pelo Liame'],
  ['Público ampliado', 'Desligado: a Meta não leva o anúncio além da idade e do raio'],
  ['Onde aparece', 'Só nos Feeds do Facebook e do Instagram. Nos Stories e nos Reels, a tela cobre o pé da foto, onde fica a faixa.'],
  ['Melhorias do criativo', 'Desligadas: a Meta não muda o texto nem a foto, nem tira a cláusula'],
];
export const PEDIDO_A_META_NA_BEBIDA =
  'O pedido à Meta: age_min: 18, advantage_audience: 0, as melhorias em OPT_OUT, publisher_platforms: facebook, instagram, facebook_positions: feed, instagram_positions: stream e call_to_action: LEARN_MORE; a validate_only vem antes.';
export const GOOGLE_SEM_BEBIDA =
  'No Google, não: a Performance Max combina os textos e as imagens sozinha, e o Liame não garante a cláusula em cada combinação. O teste de criativo e o de região também não aceitam a peça de bebida nesta fase.';

/** Depois de criar o pedido da campanha de bebida (P53): o que o Liame confere com a Meta antes de criar. */
export const CONFERE_ANTES_DE_CRIAR = [
  'só maiores de 18, sem o público ampliado e com as melhorias do criativo desligadas;',
  'o raio em volta da loja (ou os bairros dela);',
  'só os Feeds do Facebook e do Instagram, o cardápio e o botão “Saiba mais”;',
  'a foto com a faixa, a sua confirmação e o texto terminado na cláusula.',
] as const;
export const SE_NAO_BATER = 'Se algo não bater, a campanha não é criada, e o motivo aparece no pedido. Ativar é outro pedido, com o código, que confere tudo de novo, e a Meta revisa o anúncio antes de mostrar.';

/** A peça de bebida na mini prévia da campanha. */
export function pecaDeBebidaNaCampanha(w: Pick<NonNullable<AdPieceVersion['warning']>, 'text'>): string {
  return `O texto termina com ${aspas(w.text)}, e a foto leva a faixa.`;
}

// ------------------------------------------------------------------ Sua equipe (P53)

/** O caminho da bebida para a equipe: a função da distribuição e o ajuste de Minha marca. */
export type BebidaNaEquipe = 'ligado' | 'desligado' | 'indisponivel';
export const bebidaDoAjuste = (b: Pick<Ajuste, 'available' | 'enabled'>): BebidaNaEquipe => (!b.available ? 'indisponivel' : b.enabled ? 'ligado' : 'desligado');

/** O que o Criativo e o Gestor de tráfego fazem com a bebida, com o ajuste ligado ou não. */
export function bebidaNaEquipe(situacao: BebidaNaEquipe): { criativo: string; gestor: string | null; sub: string } {
  if (situacao === 'ligado') {
    return {
      criativo: 'Ele escreve anúncio de bebida com o aviso obrigatório, só para maiores de 18.',
      gestor: 'Na campanha de bebida, ele põe 18+, só os Feeds, o cardápio e “Saiba mais”, e confere tudo antes de criar e de ativar.',
      sub: 'Os anúncios com bebida alcoólica estão ligados em Minha marca.',
    };
  }
  return {
    criativo: 'Ele não escreve anúncio de bebida alcoólica.',
    gestor: null,
    sub: situacao === 'desligado' ? 'Os anúncios com bebida alcoólica estão desligados em Minha marca.' : 'Os anúncios com bebida alcoólica ainda não estão disponíveis para a empresa.',
  };
}
export const SOCIAL_SEM_BEBIDA = 'Ele não escreve post nem resposta sobre bebida alcoólica.';
export const BEBIDA_NO_CRIATIVO_PRO = 'A tarefa criativo_bebida e o prompt criativo.bebida, com a rota e o eval próprios; o criativo.texto continua recusando.';
export const MENSAGENS_SEM_BEBIDA = 'As mensagens aos clientes também não falam de bebida alcoólica: o WhatsApp só aceita bebida pela Plataforma, e o Liame não sabe a idade de quem recebe.';
