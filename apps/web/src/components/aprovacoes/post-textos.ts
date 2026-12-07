import type { ActionResponse } from '@liame/contracts';
import {
  ANTECEDENCIA_MINIMA_MIN,
  DIAS_DE_ANTECEDENCIA,
  ehDia,
  instanteNoFuso,
  NO_CANAL,
  NOME_DO_CANAL,
  noFuso,
  podeTentarDeNovo,
  quando,
  situacaoDoPost,
  situacaoNaTela,
} from '@/components/agenda/textos';
import { ehCarrossel } from '@/components/agenda/carrossel-do-post';
import { ehStory } from '@/components/agenda/story-do-post';
import { ehPostComVideo, PREPARANDO, SEM_PREPARO, videoSemPreparo } from '@/components/agenda/video-do-post';
import { type PedidoApresentado, recusaDe } from './textos';

// O pedido de post em Aprovações (mockups/prototipo-post.html, P19 aprovado em 21/10/2026; A6, Z5c, parte 4). O servidor
// manda o post do pedido (`post`: a foto, o recorte, a hora, cada canal com a conta, o texto e a situação, e o fuso da
// empresa); aqui isso vira o título ("Post de amanhã, às 19:00"), a frase do modo simples, a etiqueta da lista e o
// resultado depois da decisão. A hora é sempre a do fuso da empresa, como na Agenda.

type Acao = ActionResponse;
export type AcaoDePost = Acao & { post: NonNullable<Acao['post']> };
type Post = AcaoDePost['post'];

/**
 * O pedido é de publicar um post do Liame, a nova tentativa dele no canal que não saiu (A6, Z5d), ou apagá-lo das redes
 * (A6, Z5d, parte 7), e o post ainda está no Liame?
 */
export function ehPedidoDePost(a: Acao): a is AcaoDePost {
  return (a.tool === 'post_publicar' || a.tool === 'post_tentar_de_novo' || a.tool === 'post_apagar') && Boolean(a.post);
}

/** A nova tentativa de um post no canal que não saiu (A6, Z5d; D-A6-54): pedida por uma pessoa, sem o código do app. */
export const ehNovaTentativa = (a: Pick<Acao, 'tool'>): boolean => a.tool === 'post_tentar_de_novo';

/** O pedido de apagar o post das redes (A6, Z5d, parte 7; D-A6-57): pedido e aprovado junto, com o código do app. */
export const ehApagarDasRedes = (a: Pick<Acao, 'tool'>): boolean => a.tool === 'post_apagar';

/** O que o post publicado diz sobre desfazer (P19): apagar das redes, com o código do app. */
const DESFAZER_DO_POST = 'Depois de publicado, dá para apagar das redes, com o código do app. Quem já viu, viu.';

/**
 * Como foi o pedido de apagar das redes: o do post, quando este é o pedido de apagar mais novo dele (o servidor diz pelos
 * canais); senão, pelo próprio pedido.
 */
export function situacaoDoApagar(a: AcaoDePost): string {
  if (a.post.removal?.action_id === a.id) return a.post.removal.status;
  if (a.status === 'executada') return 'apagado';
  return a.status === 'aprovada' || a.status === 'executando' ? 'apagando' : 'nao_apagou';
}
const ETIQUETA_DO_APAGAR: Record<string, string> = { apagando: 'Apagando das redes', apagado: 'Apagado das redes', em_parte: 'Apagado em parte', nao_apagou: 'Não apagou' };

/** O canal da nova tentativa, pelo provedor do pedido (a conta do canal que não saiu; o Perfil no Google, A6, Z5). */
const CANAL_DO_PROVEDOR: Record<string, string> = { instagram: 'instagram', facebook_page: 'facebook', google_business: 'google' };

/** O começo do motivo do pedido trocado por um novo quando a hora do post mudou (A6, Z5d, parte 3; D-A6-55). */
const HORA_MUDADA = 'hora mudada para ';

/** O pedido aprovado que saiu de cena porque a hora do post mudou (o post seguiu num pedido novo, aprovado de novo). */
export const ehHoraMudada = (a: Pick<Acao, 'status' | 'status_reason'>): boolean => a.status === 'cancelada' && Boolean(a.status_reason?.startsWith(HORA_MUDADA));

/**
 * A hora nova do "Mudar a hora" (P19; D-A6-23 e D-A6-55), conferida antes de mandar: o código com 6 números, a hora das
 * 8h às 22h, daqui a pelo menos 15 minutos, até 60 dias e diferente da marcada. O servidor confere de novo. Nulo: pode
 * mandar; senão, a frase e o campo que recebe o foco. `codigo` nulo: a pessoa confirma com a chave de acesso (A7, W9,
 * parte 9c3; D-A7-56), e só o dia e a hora são conferidos.
 */
export function erroDaHoraNova(
  n: { dia: string; hora: string; codigo: string | null },
  post: { publish_at: string; timezone: string },
  agora: Date,
): { campo: 'dia' | 'hora' | 'codigo'; texto: string } | null {
  if (!ehDia(n.dia)) return { campo: 'dia', texto: 'Escolha o dia.' };
  if (!ehHoraDoRelogio(n.hora) || n.hora < '08:00' || n.hora > '22:00') return { campo: 'hora', texto: 'Escolha uma hora entre 8h e 22h.' };
  const instante = instanteNoFuso(n.dia, n.hora, post.timezone).getTime();
  if (instante < agora.getTime() + ANTECEDENCIA_MINIMA_MIN * 60_000) return { campo: 'hora', texto: `Escolha uma hora daqui a pelo menos ${ANTECEDENCIA_MINIMA_MIN} minutos.` };
  if (instante > agora.getTime() + DIAS_DE_ANTECEDENCIA * 86_400_000) return { campo: 'dia', texto: `O post pode ser marcado para até ${DIAS_DE_ANTECEDENCIA} dias.` };
  if (instante === new Date(post.publish_at).getTime()) return { campo: 'hora', texto: 'O post já está marcado para essa hora.' };
  if (n.codigo !== null && (n.codigo.length !== 6 || !soDigitos(n.codigo))) return { campo: 'codigo', texto: 'Digite os 6 números do app.' };
  return null;
}

/** Só algarismos, conferidos um a um (sem expressão regular sobre o que a pessoa digita). */
const soDigitos = (v: string): boolean => [...v].every((d) => d >= '0' && d <= '9');
/** `HH:MM`, como o campo de hora do navegador devolve. */
const ehHoraDoRelogio = (v: string): boolean => v.length === 5 && v[2] === ':' && soDigitos(v.slice(0, 2) + v.slice(3));

/** Os motivos prontos da recusa de um post (os do P19). */
export const MOTIVOS_DO_POST = ['Quero outro texto', 'Quero outra foto', 'Não é o momento'];

/** "hoje, às 19:00", "amanhã, às 08:30", "sexta, 30/10, às 19:00": a hora marcada, no fuso da empresa. */
export function quandoDoPost(post: Post, agora: Date): string {
  const hoje = noFuso(agora, post.timezone).dia;
  const { dia, hora } = noFuso(new Date(post.publish_at), post.timezone);
  return quando(dia, hora, hoje);
}

/** "no Instagram", "no Instagram e na Página do Facebook" (V121: o nome com a preposição dele). */
export function ondeSai(post: Pick<Post, 'channels'>): string {
  const n = post.channels.map((c) => NO_CANAL[c.channel] ?? c.channel);
  return n.length <= 1 ? (n[0] ?? '') : `${n.slice(0, -1).join(', ')} e ${n.at(-1)}`;
}

/** "Instagram · Página do Facebook · Perfil no Google": os canais, na linha da lista. */
export function canaisDaLista(post: Pick<Post, 'channels'>): string {
  return post.channels.map((c) => NOME_DO_CANAL[c.channel] ?? c.channel).join(' · ');
}

/**
 * A hora marcada já passou (o pedido esperou): aprovado agora, ele sai em seguida, ou às 8h, se for fora da janela das 8h
 * às 22h (D-A6-33, como o servidor faz).
 */
export function horaJaPassou(post: Pick<Post, 'publish_at'>, agora: Date): boolean {
  return new Date(post.publish_at).getTime() <= agora.getTime();
}

/** Quando o post sai, na frase depois de aprovar. */
function quandoSaiAprovado(post: Post, agora: Date): string {
  return horaJaPassou(post, agora) ? 'em seguida (entre 8h e 22h, no fuso da empresa)' : quandoDoPost(post, agora);
}

export function postApresentado(a: AcaoDePost, agora: Date): PedidoApresentado {
  const post = a.post;
  const quando = quandoDoPost(post, agora);
  if (ehApagarDasRedes(a)) {
    return {
      titulo: `Apagar das redes: post de ${quando}`,
      resumo: 'Apagar tira o post de cada canal em que o Liame o publicou, com o código do app de quem apaga. Quem já viu, viu.',
      impacto: null,
      mudancas: [],
      desfazer: 'Apagar não se desfaz: o post não volta, nem as curtidas e os comentários dele.',
      depoisDeAprovar: '',
    };
  }
  if (ehNovaTentativa(a)) {
    // Com o post no ar em algum canal, os que ainda faltam (com o Perfil no Google, podem ser dois, que tentam juntos);
    // senão (o vídeo sem preparo a tempo), o da conta do pedido, como antes.
    const noAr = post.channels.some((c) => c.status === 'publicado');
    const faltam = noAr ? post.channels.filter((c) => c.status !== 'publicado' && c.status !== 'apagado' && c.status !== 'cancelado').map((c) => NO_CANAL[c.channel] ?? c.channel) : [];
    const no = faltam.length > 1 ? `${faltam.slice(0, -1).join(', ')} e ${faltam.at(-1)}` : (NO_CANAL[CANAL_DO_PROVEDOR[a.provider] ?? ''] ?? 'no canal que faltou');
    return {
      titulo: `De novo ${no}: post de ${quando}`,
      resumo: `A nova tentativa manda o mesmo post aprovado só ${no}, sem o código do app: o texto, a foto e o canal são os que a aprovação cobriu.`,
      impacto: null,
      mudancas: [],
      desfazer: DESFAZER_DO_POST,
      depoisDeAprovar: '',
    };
  }
  // O Story (P41; A6, Z13): sem texto, 24 horas no ar.
  if (ehStory(post)) {
    return {
      titulo: `Story de ${quando}`,
      resumo: `Você vai publicar um Story ${ondeSai(post)}, ${quando}. Ele é público e sai em nome da empresa. Se você aprovar, o Liame publica na hora marcada, e ele fica no ar por 24 horas.`,
      impacto: null,
      mudancas: [],
      desfazer: 'Depois de publicado, dá para tirar do ar antes das 24 horas, com o código do app. Quem já viu, viu.',
      depoisDeAprovar: `O Story sai ${quandoSaiAprovado(post, agora)} e fica no ar por 24 horas.`,
    };
  }
  // O carrossel (PC7, parte 2): o título e a frase dizem que é um carrossel, com quantas fotos.
  if (ehCarrossel(post)) {
    const n = post.items?.length ?? 0;
    return {
      titulo: `Carrossel de ${quando}`,
      resumo: `Você vai publicar um carrossel de ${n} ${n === 1 ? 'foto' : 'fotos'} ${ondeSai(post)}, ${quando}. Ele é público e sai em nome da empresa. Se você aprovar, o Liame publica na hora marcada, com as fotos nesta ordem.`,
      impacto: null,
      mudancas: [],
      desfazer: DESFAZER_DO_POST,
      depoisDeAprovar: `O carrossel sai ${quandoSaiAprovado(post, agora)}.`,
    };
  }
  // O post com vídeo (P37, parte B): o título e a frase dizem que é um vídeo.
  const video = ehPostComVideo(post);
  return {
    titulo: `${video ? 'Post com vídeo' : 'Post'} de ${quando}`,
    resumo: `Você vai publicar ${video ? 'um vídeo' : 'um post'} ${ondeSai(post)}, ${quando}. Ele é público e sai em nome da empresa. Se você aprovar, o Liame publica na hora marcada.`,
    impacto: null,
    mudancas: [],
    desfazer: DESFAZER_DO_POST,
    depoisDeAprovar: `O post sai ${quandoSaiAprovado(post, agora)}.`,
  };
}

/** A segunda linha do pedido de post decidido, na lista: a situação do post (a mesma da Agenda), ou a do apagar. */
export function etiquetaDoPost(a: AcaoDePost): string {
  // O pedido trocado pela hora nova não diz a situação do post: ela é a do pedido novo.
  if (ehHoraMudada(a)) return 'Hora mudada';
  if (ehApagarDasRedes(a)) return ETIQUETA_DO_APAGAR[situacaoDoApagar(a)] ?? 'Apagar das redes';
  return situacaoNaTela(a.post).rotulo;
}

/** O que aconteceu com o post depois da decisão, no detalhe: o tom, o ícone e a frase. */
export type ResultadoDoPost = { tom: 'ok' | 'espera' | 'falha' | ''; icone: 'check' | 'clock' | 'alert' | 'x' | 'undo'; titulo: string; texto: string };

/** "Rodrigo, hoje, às 14:05": quem e quando o post saiu das redes (a hora em que saiu do último canal). */
function quemApagou(post: Post, quem: string | null, agora: Date): string {
  const saiu = post.channels.map((c) => c.removed_at).filter((x): x is string => typeof x === 'string').sort().at(-1);
  const hoje = noFuso(agora, post.timezone).dia;
  const em = saiu ? noFuso(new Date(saiu), post.timezone) : null;
  return `${quem ? ` por ${quem}` : ''}${em ? `, ${quando(em.dia, em.hora, hoje)}` : ''}`;
}

/** O pedido de apagar das redes, no detalhe (A6, Z5d, parte 7). */
function resultadoDoApagar(a: AcaoDePost, agora: Date): ResultadoDoPost {
  const s = situacaoDoApagar(a);
  if (s === 'apagando') return { tom: 'espera', icone: 'clock', titulo: 'Apagando das redes…', texto: 'O Liame tira o post de cada canal em que ele está no ar.' };
  if (s === 'apagado') {
    return { tom: '', icone: 'undo', titulo: `Apagado das redes${quemApagou(a.post, a.requested_by.name, agora)}.`, texto: 'O post não aparece mais nas redes. Quem já viu, viu.' };
  }
  const porque = a.status_reason ?? 'Veja abaixo em cada canal.';
  return { tom: 'falha', icone: 'alert', titulo: s === 'em_parte' ? 'Apagado em parte.' : 'Não apagou.', texto: porque };
}

export function resultadoDoPost(a: AcaoDePost, agora: Date): ResultadoDoPost {
  const post = a.post;
  const recusa = recusaDe(a);
  const aprovacao = [...a.approvals].reverse().find((x) => x.current_plan && x.sufficient) ?? a.approvals.at(-1) ?? null;
  // A hora da aprovação também no fuso da empresa, como a do post.
  const quem = aprovacao ? `Aprovado por ${aprovacao.approver_name} às ${noFuso(new Date(aprovacao.created_at), post.timezone).hora}.` : 'Aprovado.';
  const quantos = post.channels.length > 1 ? `nos ${post.channels.length === 2 ? 'dois' : post.channels.length === 3 ? 'três' : String(post.channels.length)} canais` : ondeSai(post);
  if (ehApagarDasRedes(a)) return resultadoDoApagar(a, agora);
  if (ehHoraMudada(a)) {
    return { tom: '', icone: 'clock', titulo: 'Hora mudada.', texto: 'Este pedido foi trocado por um novo, com a hora nova, aprovado de novo com o código do app. O post segue no pedido novo.' };
  }
  if (post.status === 'apagado') {
    return { tom: '', icone: 'undo', titulo: `Apagado das redes${quemApagou(post, post.removal?.requested_by_name ?? null, agora)}.`, texto: 'Saiu publicado; depois, foi apagado de cada canal. Quem já viu, viu.' };
  }
  switch (post.status) {
    case 'recusado':
      return { tom: '', icone: 'x', titulo: 'Recusado.', texto: recusa?.motivo ? `Por ${recusa.quem}: “${recusa.motivo}”. Nada foi publicado.` : `Por ${recusa?.quem ?? 'quem aprova'}. Nada foi publicado.` };
    case 'agendado':
      return {
        tom: 'espera',
        icone: 'clock',
        titulo: `${quem} Sai ${quandoSaiAprovado(post, agora)}, ${quantos}.`,
        texto: 'Antes de publicar, o Liame consulta o limite de posts do dia do Instagram; no limite, o post espera, e o motivo aparece aqui.',
      };
    case 'publicando':
      // O vídeo (P37, parte B): a Meta prepara antes de publicar.
      if (ehPostComVideo(post)) return { tom: 'espera', icone: 'clock', titulo: PREPARANDO.titulo, texto: PREPARANDO.texto };
      return { tom: 'espera', icone: 'clock', titulo: 'Publicando…', texto: `O Liame manda ${ehCarrossel(post) ? 'as fotos' : 'a foto'} e o texto para cada canal, uma vez só em cada um.` };
    case 'publicado':
      return {
        tom: 'ok',
        icone: 'check',
        titulo: 'Publicado.',
        texto: ehStory(post)
          ? `Saiu exatamente ${ehPostComVideo(post) ? 'o vídeo aprovado' : 'a foto aprovada'}, e fica no ar por 24 horas. Veja abaixo em cada canal.`
          : `Saiu exatamente ${ehPostComVideo(post) ? 'o texto, o vídeo e a capa aprovados' : ehCarrossel(post) ? 'o texto e as fotos aprovados, na ordem' : 'o texto e a foto aprovados'}. Veja abaixo em cada canal.`,
      };
    case 'em_parte':
      return {
        tom: 'falha',
        icone: 'alert',
        titulo: 'Saiu em parte.',
        // Com o Perfil no Google (A6, Z5), o post pode ter três canais.
        texto: post.channels.length > 2 ? 'Em algum canal o post não saiu; em outro, está no ar. Veja abaixo o motivo de cada um.' : 'Um canal não saiu; no outro, o post está no ar. Veja abaixo o motivo.',
      };
    case 'nao_saiu':
      // O vídeo que a Meta não terminou de preparar (P37; D-A6-76): "Tentar de novo" manda o mesmo, sem o código.
      if (videoSemPreparo(post, (c) => podeTentarDeNovo(c, agora))) return { tom: 'falha', icone: 'alert', titulo: SEM_PREPARO.titulo, texto: SEM_PREPARO.texto };
      return { tom: 'falha', icone: 'alert', titulo: 'Não saiu.', texto: 'Veja abaixo o motivo em cada canal.' };
    case 'cancelado':
      return { tom: '', icone: 'x', titulo: 'Cancelado antes de sair.', texto: 'Nada foi publicado.' };
    case 'expirado':
      return { tom: '', icone: 'x', titulo: 'Expirou sem aprovação.', texto: 'Ninguém aprovou no prazo, e nada foi publicado.' };
    default:
      return { tom: '', icone: 'clock', titulo: situacaoDoPost(post.status).rotulo, texto: '' };
  }
}
