import {
  type BrandPhoto,
  captionWordSpans,
  type InstagramMedia,
  instagramKindForCampaign,
  NEW_CAMPAIGN_DISTRICTS_MAX,
  type NewCampaignInstagramKind,
  type NewCampaignAudienceResponse,
  type NewCampaignDistrict,
  type NewCampaignObjective,
  type NewCampaignOptionsResponse,
  type NewCampaignResponse,
  type NewCampaignUnitOption,
} from '@liame/contracts';
import type { Problema } from '@/lib/api';
import { reaisDeMicros } from '@/lib/formato';
import { microsDeReais } from '@/components/links/cupons-textos';
import { SEM_CONFIRMACAO_DA_BEBIDA, SO_CARDAPIO_NA_CAMPANHA_DE_BEBIDA, SO_FOTO_NA_CAMPANHA_DE_BEBIDA } from './bebida-textos';

// Os textos da campanha nova na Meta, criada pausada (A4, X5, parte 5; protótipo P42 aprovado em 11/11/2026, D-A4-42 a
// D-A4-46): a gaveta em Criativos, a situação na peça e o pedido em Aprovações. As recusas são as do servidor
// (`campanhas-novas.service.ts`): a tela confere o mesmo antes de mandar, e o servidor confere de novo.

export const OBJETIVOS: Record<NewCampaignObjective, { rotulo: string; icone: 'external' | 'message' | 'megaphone' | 'user-plus'; botao: string; rastreio: string }> = {
  cardapio: { rotulo: 'Pedidos pelo cardápio', icone: 'external', botao: 'Pedir agora', rastreio: 'Vai junto, nos parâmetros de URL do anúncio' },
  whatsapp: { rotulo: 'Conversas no WhatsApp', icone: 'message', botao: 'Enviar mensagem', rastreio: 'Pela conversa que o anúncio abre' },
  // R6 do plano da região (D-RG-48): os objetivos do topo do funil.
  alcance: { rotulo: 'Ser conhecido no raio', icone: 'megaphone', botao: 'Pedir agora', rastreio: 'Pelo alcance e pela frequência, em Resultados' },
  seguidores: { rotulo: 'Seguidores no Instagram', icone: 'user-plus', botao: 'Ver perfil', rastreio: 'Pelos seguidores, em Minha marca › Região' },
};

/** Os objetivos do topo do funil, que dividem até 25% do teto do mês (D-RG-49). */
export const DO_TOPO: readonly NewCampaignObjective[] = ['alcance', 'seguidores'];
/** A frequência do alcance (D-RG-51), como o servidor manda à Meta. */
export const FREQUENCIA_DO_ALCANCE = 'No máximo 2 vezes por pessoa a cada 7 dias';

/**
 * A linha do teto de alcance e seguidores (R6, D-RG-49) com a verba diária da gaveta: quanto cabe no mês e quanto esta
 * usaria até o fim dele. `passa` quando a soma passa do teto (o servidor recusa com as mesmas contas).
 */
export function linhaDoTopo(t: NonNullable<NewCampaignOptionsResponse['top_of_funnel']>, verbaDiariaMicros: number | string | null): { texto: string; passa: boolean } {
  const esta = (verbaDiariaMicros === null ? 0 : Number(verbaDiariaMicros)) * t.days_left;
  const passa = t.used_micros + esta > t.cap_micros;
  const base = `Alcance e seguidores: até 25% do teto do mês (${reaisDeMicros(String(t.cap_micros))}). Já há ${reaisDeMicros(String(t.used_micros))} reservados em campanhas assim`;
  if (!passa) return { texto: `${base}; esta usa até ${reaisDeMicros(String(esta))} até o fim do mês.`, passa };
  const maximo = t.days_left > 0 ? Math.max(0, Math.floor((t.cap_micros - t.used_micros) / t.days_left / 10_000) * 10_000) : 0;
  return { texto: `${base}. Esta passa do teto: ${maximo > 0 ? `diminua a verba diária para até ${reaisDeMicros(String(maximo))}` : 'deixe para o mês que vem'}.`, passa };
}

/** Os raios da gaveta: 3, 5 e 8 km, e o raio de entrega da loja quando ela informou (D-A4-43). */
export function raiosDaLoja(loja: NewCampaignUnitOption | null): { km: number; rotulo: string; entrega: boolean }[] {
  const fixos = [3, 5, 8].map((km) => ({ km, rotulo: `${km} km`, entrega: false }));
  const r = loja?.delivery_radius_km;
  if (!r || r < 1 || r > 15 || !Number.isInteger(r * 2) || [3, 5, 8].includes(r)) return fixos;
  return [...fixos, { km: r, rotulo: `Raio de entrega (${kmEscrito(r)})`, entrega: true }];
}

export const kmEscrito = (km: number): string => `${km.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`;

export function dicaDoRaio(km: number, loja: NewCampaignUnitOption): string {
  if (!loja.has_address) return `O raio sai do ponto da ${loja.name}, que ainda não está no endereço: ajuste o endereço antes.`;
  const onde = loja.address ? `${loja.name} (${loja.address})` : loja.name;
  return `Pessoas de 18 anos ou mais, num raio de ${kmEscrito(km)} em volta da ${onde}. O público ampliado da Meta fica desligado: dentro do raio, a Meta escolhe para quem mostrar.`;
}

/** Pessoas escritas de forma curta, como no protótipo: "760", "1.500", "182 mil", "1,2 milhão". */
export function pessoasEscritas(n: number): string {
  if (n < 10_000) return n.toLocaleString('pt-BR');
  const mil = Math.round(n / 1000);
  if (mil < 1000) return `${mil.toLocaleString('pt-BR')} mil`;
  const milhoes = Math.round(n / 100_000) / 10;
  return `${milhoes.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ${milhoes < 2 ? 'milhão' : 'milhões'}`;
}

/**
 * A linha da estimativa de público no raio, debaixo de "Quem vê" (R6, D-RG-50). `pequeno` impede o pedido, com a mesma
 * frase da recusa do servidor (`publico-pequeno`); sem a estimativa agora, o pedido pode seguir sem ela.
 */
export function linhaDaEstimativa(
  e: NewCampaignAudienceResponse | 'falhou',
  km: number,
  loja: string,
  /** Nos bairros (R6, parte 3): quantos estão marcados; a frase fala deles, e não do raio. */
  bairros: number | null = null,
): { tom: 'ok' | 'pequeno' | 'sem'; titulo: string | null; destaque: string | null; texto: string } {
  if (bairros !== null && e !== 'falhou' && e.status === 'pronta' && e.lower !== null && e.upper !== null) {
    const onde = bairros === 1 ? 'no bairro escolhido' : `nos ${bairros} bairros escolhidos`;
    if (e.enough === false) {
      return {
        tom: 'pequeno',
        titulo: 'Público pequeno demais nos bairros',
        destaque: null,
        texto: `A Meta estima de ${e.lower.toLocaleString('pt-BR')} a ${e.upper.toLocaleString('pt-BR')} pessoas de 18 anos ou mais ${onde}: com menos de ${e.minimum.toLocaleString('pt-BR')} pessoas, ela não entrega bem. Escolha mais bairros.`,
      };
    }
    return {
      tom: 'ok',
      titulo: null,
      destaque: `Cerca de ${pessoasEscritas(e.lower)} a ${pessoasEscritas(e.upper)} pessoas`,
      texto: ` de 18 anos ou mais ${onde}, pela estimativa da Meta (lida agora, todos os lugares juntos). Com menos de ${e.minimum.toLocaleString('pt-BR')} pessoas, o pedido não sai.`,
    };
  }
  if (e !== 'falhou' && e.status === 'pronta' && e.lower !== null && e.upper !== null) {
    if (e.enough === false) {
      return {
        tom: 'pequeno',
        titulo: 'Público pequeno demais no raio',
        destaque: null,
        texto: `A Meta estima de ${e.lower.toLocaleString('pt-BR')} a ${e.upper.toLocaleString('pt-BR')} pessoas de 18 anos ou mais num raio de ${kmEscrito(km)} em volta da ${loja}: com menos de ${e.minimum.toLocaleString('pt-BR')} pessoas, ela não entrega bem. Aumente o raio.`,
      };
    }
    return {
      tom: 'ok',
      titulo: null,
      destaque: `Cerca de ${pessoasEscritas(e.lower)} a ${pessoasEscritas(e.upper)} pessoas`,
      texto: ` de 18 anos ou mais no raio de ${kmEscrito(km)}, pela estimativa da Meta (lida agora). O Liame não usa mais o mínimo de 100 mil pessoas: num raio de loja, quem decide é a estimativa.`,
    };
  }
  if (e !== 'falhou' && e.status === 'sem_estimativa') {
    return { tom: 'sem', titulo: null, destaque: null, texto: 'A Meta não deu a estimativa deste raio agora: o pedido pode seguir sem ela.' };
  }
  return { tom: 'sem', titulo: null, destaque: null, texto: 'Não deu para ler a estimativa da Meta agora: o pedido pode seguir sem ela.' };
}

/** O bairro pode ser marcado: o centro foi achado (vai como o bairro da Meta ou como um círculo). */
export const bairroEscolhivel = (b: Pick<NewCampaignDistrict, 'how'>): boolean => b.how === 'meta' || b.how === 'circulo';

/** Como o bairro vai para a Meta (D-RG-54), com as palavras da revisão R6-3 da P42. */
export function comoVaiNaMeta(b: Pick<NewCampaignDistrict, 'how' | 'radius_km'>): string {
  if (b.how === 'meta') return 'na Meta, o bairro dela';
  if (b.how === 'circulo' && b.radius_km !== null) return `na Meta, um círculo de ${kmEscrito(b.radius_km)} no centro`;
  if (b.how === 'procurando') return 'procurando o centro do bairro no mapa…';
  return 'o mapa não achou o centro deste bairro: não dá para escolher';
}

/** De onde o bairro veio: a área de entrega e os pedidos (Sua região); sem nenhum dos dois, da busca. */
export function deOndeVemOBairro(b: Pick<NewCampaignDistrict, 'delivery_area' | 'orders' | 'orders_days'>): string {
  const partes = [b.delivery_area ? 'área de entrega' : null, b.orders ? `${b.orders.toLocaleString('pt-BR')} pedidos em ${b.orders_days ?? 30} dias` : null];
  return partes.filter(Boolean).join(' · ') || 'da busca';
}

/** A frase de quem vê nos bairros (D-RG-54), debaixo da lista. */
export function dicaDosBairros(marcados: number): string {
  return `${marcados} de até ${NEW_CAMPAIGN_DISTRICTS_MAX} bairros. Pessoas de 18 anos ou mais que estão nos bairros marcados. Onde a Meta tem o bairro (a busca de lugares dela acha o nome na mesma cidade), o anúncio vai para o bairro dela; onde não tem, o Liame usa um círculo no centro do bairro, do tamanho dele pelo IBGE (de 1 a 3 km), que pode pegar um pedaço do vizinho. O público ampliado da Meta fica desligado.`;
}

/** Quem vê nos bairros, em Aprovações: cada bairro com o jeito de ir para a Meta. */
export function bairrosEmAprovacoes(bairros: NonNullable<NewCampaignResponse['districts']>): string {
  return bairros.map((b) => `${b.name} (${b.meta ? 'o bairro da Meta' : `círculo de ${kmEscrito(b.radius_km)}`})`).join(', ');
}

/** "1 bairro", "3 bairros". */
export const bairrosEscritos = (n: number): string => `${n} ${n === 1 ? 'bairro' : 'bairros'}`;

/** Para onde o anúncio leva, com as palavras do P42. */
export function destinoDoObjetivo(objetivo: NewCampaignObjective, loja: NewCampaignUnitOption | null, pagina: string | null): { leva: string; onde: string } {
  if (objetivo === 'whatsapp') return { leva: `A conversa no WhatsApp da Página ${pagina ?? ''}`.trim(), onde: 'o número do WhatsApp ligado à Página' };
  if (objetivo === 'seguidores') return { leva: 'O perfil da marca no Instagram', onde: 'o perfil ligado à Página, para a pessoa seguir' };
  return { leva: `O cardápio online da ${loja?.name ?? 'loja'}`, onde: 'onde a pessoa faz o pedido' };
}

export function dicaDoObjetivo(objetivo: NewCampaignObjective, loja: NewCampaignUnitOption | null, pagina: string | null): string {
  if (objetivo === 'whatsapp') return `Abre uma conversa no WhatsApp da Página ${pagina ?? ''}. A Página precisa ter o número do WhatsApp ligado, e a Meta confere ao criar.`.replace('  ', ' ');
  if (objetivo === 'alcance') return `Mostra o anúncio para o máximo de pessoas do raio, no máximo 2 vezes por pessoa a cada 7 dias; o botão leva ao cardápio online da ${loja?.name ?? 'loja'}. Conta no teto de 25% da verba do mês para alcance e seguidores.`;
  if (objetivo === 'seguidores') return 'Leva ao perfil da marca no Instagram, para a pessoa seguir; a Meta mostra para quem costuma visitar perfis. Conta no teto de 25% da verba do mês. O Liame confere com a Meta antes de criar.';
  return `Leva ao cardápio online da ${loja?.name ?? 'loja'}, onde a pessoa faz o pedido.`;
}

export const ehVideo = (m: BrandPhoto): boolean => m.kind === 'video';
export const temCapa = (m: BrandPhoto): boolean => !ehVideo(m) || Boolean(m.video?.has_cover);

export function duracaoCurta(ms: number): string {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export type CamposDaCampanha = {
  midia: string | null;
  loja: string | null;
  nome: string;
  objetivo: NewCampaignObjective;
  raio: number;
  /** Quem vê (R6, parte 3; D-RG-53): o raio em volta da loja ou os bairros marcados (os códigos do IBGE). */
  quem: 'raio' | 'bairros';
  bairros: string[];
  verba: string;
  fim: string;
  /** A pessoa confirmou que a mídia não mostra bebida alcoólica (D-A4-59): nasce desmarcada. */
  confirmou: boolean;
};
export type CampoComErro = 'midia' | 'confirmacao' | 'loja' | 'nome' | 'objetivo' | 'bairros' | 'verba' | 'fim';
export type ErrosDaCampanha = Partial<Record<CampoComErro, string>>;

/**
 * Confere antes de mandar (o servidor confere de novo, com as mesmas regras): a mídia (o vídeo com capa), a confirmação
 * de que ela não mostra bebida, a loja no endereço, o cardápio da loja, o nome, a verba (sem fração de centavo, dentro do
 * teto) e o fim depois de hoje. `tipoDoPost`: o tipo do post do Instagram, para as palavras da confirmação. `deBebida`: a
 * peça de bebida (X10; D-A4-53 e D-A4-54), que vai só com foto, só para o cardápio e com a confirmação dela.
 */
export function conferirCampanha(
  c: CamposDaCampanha,
  opcoes: NewCampaignOptionsResponse,
  midias: BrandPhoto[],
  hoje: string,
  doReels = false,
  tipoDoPost: string | null = null,
  deBebida = false,
): ErrosDaCampanha {
  const e: ErrosDaCampanha = {};
  // No Reels, a mídia é o próprio post (D-A4-46): não há foto nem vídeo de Fotos a escolher.
  const m = doReels ? null : (midias.find((x) => x.id === c.midia) ?? null);
  if (!doReels) {
    if (!m) e.midia = deBebida ? 'Escolha uma foto de Fotos.' : 'Escolha uma foto ou um vídeo de Fotos.';
    else if (deBebida && ehVideo(m)) e.midia = SO_FOTO_NA_CAMPANHA_DE_BEBIDA;
    else if (!temCapa(m)) e.midia = 'O anúncio de vídeo leva a capa: escolha a capa do vídeo em Fotos, ou use outro vídeo.';
  }
  if (!c.confirmou) e.confirmacao = deBebida ? SEM_CONFIRMACAO_DA_BEBIDA : semConfirmacao(doReels ? (tipoDoPost ?? 'post') : null, m ? ehVideo(m) : false);
  const loja = opcoes.units.find((u) => u.id === c.loja);
  if (!loja) e.loja = 'Escolha a loja.';
  else if (!loja.has_address) e.loja = 'A campanha mostra o anúncio em volta da loja, e o ponto dela ainda não está no endereço. Ajuste o endereço da loja em Minha marca antes.';
  else if ((c.objetivo === 'cardapio' || c.objetivo === 'alcance') && !loja.menu_available) e.objetivo = loja.menu_block ?? 'A loja não tem o cardápio online ligado ao Liame.';
  if (deBebida && c.objetivo !== 'cardapio' && !e.objetivo) e.objetivo = SO_CARDAPIO_NA_CAMPANHA_DE_BEBIDA;
  if (c.objetivo === 'seguidores' && !opcoes.instagram) {
    e.objetivo = 'Seguidores no Instagram leva ao perfil do Instagram ligado à Página da marca. Ligue o Instagram à Página na Meta e conecte de novo em Contas conectadas.';
  }
  if (c.quem === 'bairros') {
    if (c.bairros.length === 0) e.bairros = 'Marque pelo menos um bairro, ou volte para o raio em volta da loja.';
    else if (c.bairros.length > NEW_CAMPAIGN_DISTRICTS_MAX) e.bairros = `Até ${NEW_CAMPAIGN_DISTRICTS_MAX} bairros por campanha.`;
  }
  if (!c.nome.trim()) e.nome = 'Dê um nome à campanha.';
  else if ([...c.nome.trim()].length > 80) e.nome = 'O nome vai até 80 caracteres.';
  const micros = microsDeReais(c.verba);
  if (micros === null || BigInt(micros) < 10_000n) e.verba = 'Digite a verba diária em reais, como 30,00.';
  else if (opcoes.campaign_cap_micros !== null && BigInt(micros) > BigInt(opcoes.campaign_cap_micros)) {
    e.verba = `A verba diária passa do teto por campanha, que é de ${reaisDeMicros(BigInt(opcoes.campaign_cap_micros))} por dia. Quem muda o teto é o Dono ou o Administrador, em Verba do mês.`;
  } else if (DO_TOPO.includes(c.objetivo) && opcoes.top_of_funnel) {
    const topo = linhaDoTopo(opcoes.top_of_funnel, micros);
    if (topo.passa) e.verba = topo.texto;
  }
  if (c.fim && c.fim <= hoje) e.fim = 'A data de fim precisa ser depois de hoje.';
  return e;
}

/** A recusa do servidor no campo certo (o `code` do Problem Details); o resto vai no erro geral da gaveta. */
export function erroDoPedido(p: Problema): { campo: CampoComErro | null; texto: string } {
  const texto = p.detail ?? p.title ?? 'Não foi possível pedir a campanha agora.';
  const porCodigo: Record<string, CampoComErro> = {
    'midia-fora-das-fotos': 'midia',
    'midia-sem-confirmacao': 'confirmacao',
    // A peça de bebida (X10): só foto e só o cardápio.
    'bebida-so-foto': 'midia',
    'bebida-so-cardapio': 'objetivo',
    'acima-do-teto-do-topo': 'verba',
    'sem-instagram-na-pagina': 'objetivo',
    'video-sem-capa': 'midia',
    'loja-nao-encontrada': 'loja',
    'loja-sem-endereco': 'loja',
    'sem-cardapio': 'objetivo',
    'verba-invalida': 'verba',
    'acima-do-teto': 'verba',
    'fim-no-passado': 'fim',
    'bairro-sem-centro': 'bairros',
    'bairro-fora-da-cidade': 'bairros',
  };
  return { campo: (p.code && porCodigo[p.code]) || null, texto };
}

// ------------------------------------------- a campanha a partir de um post do Instagram (A4, X5, parte 6; PC9, parte 1)

/** O dia em que o post foi publicado, no fuso da loja: "18/09". */
export const diaDoReels = (publicadoEm: string): string =>
  new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' }).format(new Date(publicadoEm));

/**
 * O post vira campanha nova por aqui: o Reels (X5, parte 6) e, desde a PC9, parte 1, a foto e o carrossel. A mesma
 * regra do servidor (`instagramKindForCampaign`, no contrato): o vídeo do feed fica de fora, e o Story não está na aba.
 */
export const postViraCampanha = (p: Pick<InstagramMedia, 'kind'>): boolean => instagramKindForCampaign(p.kind) !== null;

/**
 * As palavras de cada tipo de post nas frases da campanha, com o gênero dele (V121: o artigo vai junto com o nome). O
 * Reels fica com as palavras do P42; a foto e o carrossel dizem o que são, sem estado novo. `post`: quando o tipo não
 * veio (a campanha de antes da 0185 não chega aqui sem ele; é a reserva).
 */
export type PalavrasDoPost = {
  /** "Reels de 18/09", "Foto de 18/09" (o nome do post e o da campanha sugerida). */
  nome: string;
  /** Como a aba "Do seu Instagram" chama o cartão: "Reels de 18/09" ou "post de 18/09". */
  cartao: string;
  o: string;
  um: string;
  este: string;
  ele: string;
  pelo: string;
  /** "onde o Reels foi postado", "onde a foto foi postada". */
  postado: string;
  /** O que fica como está no post (o primeiro item de "o que fica"). */
  fica: string;
  /** O nome da miniatura na prévia (o texto alternativo). */
  capa: string;
  /** A miniatura que não veio. */
  semCapa: string;
  /** Para outro texto, o caminho. */
  outroTexto: string;
};

const OUTRO_TEXTO_DA_FOTO = 'Para outro texto, o caminho é uma peça aprovada em Criativos, com uma foto de Fotos.';

export const PALAVRAS_DO_POST: Record<NewCampaignInstagramKind | 'post', PalavrasDoPost> = {
  reels: {
    nome: 'Reels',
    cartao: 'Reels',
    o: 'o Reels',
    um: 'um Reels',
    este: 'este Reels',
    ele: 'ele',
    pelo: 'pelo Reels',
    postado: 'onde o Reels foi postado',
    fica: 'O vídeo e a legenda',
    capa: 'Capa do Reels',
    semCapa: 'A capa do Reels não veio do Instagram.',
    outroTexto: 'Para outro texto, o caminho é um vídeo novo, com o texto no próprio vídeo, e um anúncio com ele.',
  },
  foto: {
    nome: 'Foto',
    cartao: 'post',
    o: 'a foto',
    um: 'uma foto',
    este: 'esta foto',
    ele: 'ela',
    pelo: 'pela foto',
    postado: 'onde a foto foi postada',
    fica: 'A foto e a legenda',
    capa: 'Foto',
    semCapa: 'A foto não veio do Instagram.',
    outroTexto: OUTRO_TEXTO_DA_FOTO,
  },
  carrossel: {
    nome: 'Carrossel',
    cartao: 'post',
    o: 'o carrossel',
    um: 'um carrossel',
    este: 'este carrossel',
    ele: 'ele',
    pelo: 'pelo carrossel',
    postado: 'onde o carrossel foi postado',
    fica: 'Os itens do carrossel e a legenda',
    capa: 'Capa do carrossel',
    semCapa: 'A capa do carrossel não veio do Instagram.',
    outroTexto: OUTRO_TEXTO_DA_FOTO,
  },
  post: {
    nome: 'Post',
    cartao: 'post',
    o: 'o post',
    um: 'um post',
    este: 'este post',
    ele: 'ele',
    pelo: 'pelo post',
    postado: 'onde o post foi publicado',
    fica: 'A mídia e a legenda',
    capa: 'Miniatura do post',
    semCapa: 'A miniatura do post não veio do Instagram.',
    outroTexto: OUTRO_TEXTO_DA_FOTO,
  },
};

/** As palavras do post pelo tipo (o da aba ou o que a campanha guardou); sem um tipo que vire campanha, as de "post". */
export const palavrasDoPost = (kind: string | null | undefined): PalavrasDoPost => PALAVRAS_DO_POST[instagramKindForCampaign(kind ?? '') ?? 'post'];

/** A primeira letra em maiúscula ("O Reels", "A foto"). */
export const comMaiuscula = (t: string): string => t.charAt(0).toLocaleUpperCase('pt-BR') + t.slice(1);

/** O nome que a gaveta sugere: "Reels de 18/09 · novembro", "Foto de 18/09 · novembro" (o mês de hoje, como na peça). */
export function nomeDaCampanhaDoPost(kind: string, publicadoEm: string, hoje: string): string {
  const mes = new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' }).format(new Date(`${hoje}T12:00:00Z`));
  return `${palavrasDoPost(kind).nome} de ${diaDoReels(publicadoEm)} · ${mes}`.slice(0, 80);
}

/** A legenda fala do link da bio: no anúncio, o botão já leva ao destino (a nota da prévia, P42). */
export const falaDoLinkDaBio = (legenda: string): boolean => /link\s+(na|da)\s+bio/i.test(legenda);

export function notaDoLinkDaBio(objetivo: NewCampaignObjective): string {
  return `A legenda fala do link da bio, porque é a do post. No anúncio, o botão “${OBJETIVOS[objetivo].botao}” já leva ${objetivo === 'whatsapp' ? 'à conversa' : 'ao cardápio'}.`;
}

/**
 * A Meta pergunta antes (D-A4-46; PC9, parte 1): a nota da gaveta. O guia "Use Posts as Instagram Ads" dá os mesmos
 * motivos para qualquer post: a música protegida e os elementos interativos, como os filtros.
 */
export function notaDaElegibilidade(kind: string): string {
  const p = palavrasDoPost(kind);
  return `Antes, o Liame pergunta à Meta se ${p.este} pode virar anúncio: ${p.o} com música do Instagram ou com filtro interativo não pode.`;
}

/** A recusa da Página sem o Instagram ligado: a mesma frase do servidor (`sem-instagram-na-pagina`). */
export const SEM_INSTAGRAM_NA_PAGINA =
  'O anúncio de um post do Instagram sai em nome do Instagram ligado à Página da marca. Ligue o Instagram à Página na Meta e conecte de novo em Contas conectadas.';

/** O que a campanha vai fazer, em palavras (o efeito do P10): nasce pausada; ativada, quanto gasta por dia. */
export function efeitoDaCampanha(verba: string): string {
  const base = 'A campanha nasce pausada: não aparece para ninguém e não gasta. Ativar é outro pedido, com outra aprovação.';
  const micros = microsDeReais(verba);
  if (micros === null || BigInt(micros) <= 0n) return `${base} Digite a verba diária para ver quanto ela gasta depois de ativada.`;
  return `${base} Ativada, ela gasta até ${reaisDeMicros(BigInt(micros))} por dia.`;
}

// ------------------------------- a bebida alcoólica em toda campanha (D-A4-59, a parte 0 do anúncio de bebida; P53)

/** A mídia nas frases da confirmação: o post do Instagram (com o gênero dele, V121) ou a foto ou o vídeo de Fotos. */
function palavrasDaMidia(tipoDoPost: string | null, video: boolean): { a: string; ela: string; outra: string } {
  if (tipoDoPost !== null) {
    const p = palavrasDoPost(tipoDoPost);
    return { a: p.o, ela: p.ele, outra: 'outro post' };
  }
  return video ? { a: 'o vídeo', ela: 'ele', outra: 'outro vídeo' } : { a: 'a foto', ela: 'ela', outra: 'outra foto' };
}

/** A caixa da confirmação, com as palavras do P53: o que a pessoa confirma que a mídia não mostra. */
export function textoDaConfirmacao(tipoDoPost: string | null, video: boolean): string {
  return `Confirmo que ${palavrasDaMidia(tipoDoPost, video).a} não mostra bebida alcoólica: nem copo, garrafa ou lata de bebida, nem alguém bebendo.`;
}

/** A dica da confirmação (P53): por que ela existe e onde fica (a auditoria do pedido, `campanhas-novas.service.ts`). */
export function dicaDaConfirmacao(tipoDoPost: string | null, video: boolean): string {
  const m = palavrasDaMidia(tipoDoPost, video);
  return `Se ${m.a} mostra bebida, a Meta conta o anúncio como de bebida alcoólica, que pede a cláusula de advertência: escolha ${m.outra}. O Liame não vê o que ${m.a} mostra; a sua confirmação fica na auditoria do pedido.`;
}

/** A recusa sem a confirmação: a mesma frase do servidor (`midia-sem-confirmacao`, `semConfirmacaoDaMidia`). */
export function semConfirmacao(tipoDoPost: string | null, video: boolean): string {
  const m = palavrasDaMidia(tipoDoPost, video);
  return `Confirme o que ${m.a} mostra. Se ${m.ela} mostra bebida, escolha ${m.outra}.`;
}

/** O post que não vira anúncio pela legenda (D-A4-59; o estado `post-legenda` do P53): a faixa da gaveta. */
export function recusaDaLegenda(kind: string): { titulo: string; porque: string } {
  return {
    titulo: `${comMaiuscula(palavrasDoPost(kind).este)} não vira anúncio: a legenda cita bebida alcoólica.`,
    porque: 'O anúncio a partir de um post usa a legenda como está, sem lugar para a cláusula de advertência.',
  };
}

export const VALE_PARA_TODO_POST = 'Vale para toda campanha a partir de um post ou Reels, com os anúncios de bebida ligados ou não.';
/** Só no Pro (P53): de onde vem a recusa, com a versão das regras de anúncio que o servidor usou (`ad_block.rules_version`). */
export function detectorDaLegenda(versao?: number | null): string {
  return `A legenda passa pelo mesmo detector das regras de anúncio${versao ? ` (versão ${versao})` : ''} antes de virar pedido.`;
}
/** A oferta de mais de uma unidade na legenda (`ad_block.units`, X10): "E “em dobro” é oferta de mais de uma unidade." */
export function unidadesDaLegenda(unidades: readonly string[] | undefined): string | null {
  const u = [...new Set(unidades ?? [])].slice(0, 3);
  if (!u.length) return null;
  const lista = u.length === 1 ? `“${u[0]}”` : `${u.slice(0, -1).map((x) => `“${x}”`).join(', ')} e “${u.at(-1)}”`;
  return `E ${lista} ${u.length === 1 ? 'é oferta' : 'são ofertas'} de mais de uma unidade.`;
}
/**
 * O que fazer (P53, com a X10): anunciar a bebida pela peça do Criativo, que leva a cláusula, vai só para maiores de 18 e
 * mostra uma unidade só. A peça só sai com os anúncios de bebida ligados em Minha marca: o pedido diz o que falta.
 */
export function paraAnunciarABebida(palavras: readonly string[]): string {
  const p = palavras[0];
  return `Para anunciar a bebida${p ? ` (${p})` : ''}, use “Pedir uma peça”: a peça do Criativo leva a cláusula, vai só para maiores de 18 e mostra uma unidade só.`;
}
/** O "Pedir uma peça" do post barrado: abre o pedido em Criativos, com a marca do post. */
export const enderecoDoPedirPeca = (brandId: string): string => `/criativos?pedir=1&marca=${encodeURIComponent(brandId)}`;

/**
 * A legenda em partes, com as palavras do aviso marcadas (`ad_block.words`), na ordem: a mesma conta de onde elas estão
 * que o servidor usa (`captionWordSpans`, no contrato). Os trechos que se encostam viram um só.
 */
export function partesDaLegenda(legenda: string, palavras: readonly string[]): { texto: string; marcada: boolean }[] {
  const partes: { texto: string; marcada: boolean }[] = [];
  let fim = 0;
  for (const t of captionWordSpans(legenda, palavras)) {
    if (t.start < fim) {
      // Dentro do trecho anterior, ou passando dele: o anterior cresce.
      if (t.end > fim) {
        partes[partes.length - 1]!.texto += legenda.slice(fim, t.end);
        fim = t.end;
      }
      continue;
    }
    if (t.start > fim) partes.push({ texto: legenda.slice(fim, t.start), marcada: false });
    partes.push({ texto: legenda.slice(t.start, t.end), marcada: true });
    fim = t.end;
  }
  if (fim < legenda.length) partes.push({ texto: legenda.slice(fim), marcada: false });
  return partes;
}

// ---------------------------------------------------------------- a situação da campanha (a peça e Aprovações)

/** O tom da etiqueta (as classes `st--*` que a tela já tem). */
export type Tom = 'aguardando' | 'trabalhando' | 'concluido' | 'pausado' | 'perigo' | 'neutro';

export function situacaoDaCampanha(c: Pick<NewCampaignResponse, 'status' | 'active'>): { rotulo: string; tom: Tom } {
  if (c.status === 'criada') return c.active ? { rotulo: 'Ativa na Meta', tom: 'concluido' } : { rotulo: 'Criada e pausada', tom: 'neutro' };
  if (c.status === 'criando') return { rotulo: 'Criando na Meta', tom: 'trabalhando' };
  if (c.status === 'nao_criada') return { rotulo: 'Não criada', tom: 'perigo' };
  if (c.status === 'cancelada') return { rotulo: 'Cancelada', tom: 'neutro' };
  return { rotulo: 'Espera a aprovação', tom: 'aguardando' };
}

export type Passo = { rotulo: string; estado: 'feito' | 'agora' | 'pendente'; detalhe: string };

/**
 * A criação passo a passo (D-A4-44): a campanha, o conjunto, o vídeo (só no vídeo), o criativo e o anúncio, na ordem em
 * que o Liame cria. O primeiro que falta é o de agora enquanto a campanha está `criando`.
 */
export function passosDaCriacao(c: NewCampaignResponse, video: boolean): Passo[] {
  // O rótulo, o id na Meta e o que diz quando já existe (a concordância de cada um).
  const lista: [string, string | null, string][] = [
    ['A campanha', c.meta.campaign_id, 'criada na Meta, pausada'],
    ['O conjunto', c.meta.adset_id, 'criado na Meta, pausado'],
    ...(video ? ([['O vídeo', c.meta.video_id, 'enviado à Meta']] as [string, string | null, string][]) : []),
    ['O criativo', c.meta.creative_id, 'criado na Meta'],
    ['O anúncio', c.meta.ad_id, 'criado na Meta, pausado'],
  ];
  let agoraMarcado = false;
  return lista.map(([rotulo, id, feito]) => {
    if (id) return { rotulo, estado: 'feito', detalhe: feito };
    if (c.status === 'criando' && !agoraMarcado) {
      agoraMarcado = true;
      return { rotulo, estado: 'agora', detalhe: rotulo === 'O vídeo' ? 'a Meta prepara o vídeo (até 15 minutos)' : 'o Liame cria agora' };
    }
    return { rotulo, estado: 'pendente', detalhe: c.status === 'nao_criada' ? 'não foi criado' : 'pendente' };
  });
}

/** O id da campanha nova a partir do recurso do pedido em Aprovações (`campanha_nova:<id>`). */
export function idDaCampanhaNova(resourceId: string | null | undefined): string | null {
  const m = /^campanha_nova:([0-9a-f-]{36})$/.exec(resourceId ?? '');
  return m ? m[1]! : null;
}

export const FERRAMENTAS_DA_CAMPANHA_NOVA = ['campanha_criar', 'campanha_nova_ativar', 'campanha_nova_pausar'] as const;

/**
 * O link da campanha no Gerenciador de Anúncios da Meta: a conta (`act`, sem o prefixo `act_`) e a campanha. Sem a
 * conta, a Meta abre na última conta usada por quem clica.
 */
export function linkDoGerenciador(campanha: string, conta: string | null): string {
  const act = conta ? `act=${encodeURIComponent(conta.replace(/^act_/, ''))}&` : '';
  return `https://adsmanager.facebook.com/adsmanager/manage/campaigns?${act}selected_campaign_ids=${encodeURIComponent(campanha)}`;
}
