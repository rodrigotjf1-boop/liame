import {
  type BrandPhoto,
  GOOGLE_POST_PHOTO_LIMITS,
  PACKAGE_CHANNELS,
  POST_TEXT_LIMITS,
  type PostChannelAccounts,
  type PostChannelResponse,
  type PostListResponse,
  type PostResponse,
} from '@liame/contracts';
import { duracaoCurta, duracaoPorExtenso } from '@/components/fotos/textos';
import type { NomeIcone } from '@/components/ui/icone';
import { ehCarrossel } from './carrossel-do-post';
import { nomeDaMidiaDeIa } from './marca-de-ia-textos';
import { ehStory, fimDoStory, storyNoAr } from './story-do-post';
import { ehPostComVideo, ehVideoPronto, PREPARANDO } from './video-do-post';

// A Agenda (mockups/prototipo-post.html, P19 aprovado em 21/10/2026; Z5c da A6): os posts da marca na semana, dia a
// dia, no fuso da empresa (que vem do servidor: a janela das 8h às 22h é nele). Funções puras: a semana, o dia e a hora
// de cada post, a situação dele e a de cada canal. O que o P19 mostra entrou aos poucos (a Z5d: tentar de novo, mudar a
// hora, a pauta e a data comercial do dia e apagar das redes; as divergências estão em `decisoes-design.md`). O pacote pronto (mockups/prototipo-pacote.html, P22 aprovado em 21/10/2026; Z8
// da A6): no TikTok e no YouTube o Liame não publica; ele monta o texto, a foto e a hora, e quem publica é a pessoa.

export const DIAS_CURTOS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] as const;
export const DIAS_LONGOS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'] as const;

/**
 * Os canais em que o Liame publica, depois de aprovado, na ordem do post. O Perfil no Google (A6, Z5) só aparece quando
 * o servidor o manda na lista dos canais (a marca com a loja do Perfil e a função ligada): `canaisDoLiame`.
 */
export const CANAIS_DO_LIAME = ['instagram', 'facebook', 'google'] as const;
/** O canal do Perfil no Google (A6, Z5): uma foto só, sem Story, vídeo ou carrossel, e o link no botão "Pedir online". */
export const CANAL_DO_PERFIL = 'google';

/**
 * Os canais do Liame que esta marca pode usar no novo post: o Instagram e a Página sempre (sem a conta, dizem por quê);
 * o Perfil no Google só quando o servidor o manda (sem a loja do Perfil ou com a função desligada, ele não aparece).
 */
export function canaisDoLiame(canais: readonly Pick<PostChannelAccounts, 'channel'>[]): string[] {
  return CANAIS_DO_LIAME.filter((c) => c !== CANAL_DO_PERFIL || canais.some((x) => x.channel === c));
}
/** Os canais do pacote pronto (P22): o Liame monta, a pessoa publica. */
export const CANAIS_DO_PACOTE: readonly string[] = PACKAGE_CHANNELS;
/** O canal é do pacote (a pessoa publica), e não do Liame. */
export const ehDoPacote = (canal: string): boolean => CANAIS_DO_PACOTE.includes(canal);

/** O nome de cada canal nas frases e nas abas. */
export const NOME_DO_CANAL: Record<string, string> = { instagram: 'Instagram', facebook: 'Página do Facebook', google: 'Perfil no Google', tiktok: 'TikTok', youtube: 'YouTube' };
/** O nome curto, no cartão do dia. */
const NOME_CURTO: Record<string, string> = { instagram: 'Instagram', facebook: 'Facebook', google: 'Google', tiktok: 'TikTok', youtube: 'YouTube' };
/** "no Instagram", "na Página do Facebook" (V121: a preposição vai com o nome). */
export const NO_CANAL: Record<string, string> = { instagram: 'no Instagram', facebook: 'na Página do Facebook', google: 'no Perfil no Google', tiktok: 'no TikTok', youtube: 'no YouTube' };
/** "do TikTok", "do Instagram": o pacote de cada rede, e o canal de onde o post sai (apagar das redes), na frase. */
const DO_CANAL: Record<string, string> = { instagram: 'do Instagram', facebook: 'da Página do Facebook', google: 'do Perfil no Google', tiktok: 'do TikTok', youtube: 'do YouTube' };
/** O botão que abre o post na rede, na gaveta ("Em cada canal"). */
const VER_NO_CANAL: Record<string, string> = { instagram: 'Ver no Instagram', facebook: 'Ver na Página', google: 'Ver no Google' };

/** Os nomes na frase, com "e" antes do último: "do TikTok e do YouTube". */
const emFrase = (partes: string[]): string => (partes.length > 1 ? `${partes.slice(0, -1).join(', ')} e ${partes[partes.length - 1]}` : (partes[0] ?? ''));

const ehDiaIso = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

/** `AAAA-MM-DD` mais `n` dias (pelo calendário, sem fuso). */
export function somaDias(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** O dia da semana de `AAAA-MM-DD` (0 = domingo). */
export const diaDaSemana = (iso: string): number => new Date(`${iso}T12:00:00Z`).getUTCDay();

/** A segunda-feira da semana do dia (a semana da Agenda vai de segunda a domingo, como o P19). */
export function inicioDaSemana(iso: string): string {
  return somaDias(iso, -((diaDaSemana(iso) + 6) % 7));
}

/** O dia e a hora (`HH:MM`) de um instante, no fuso da empresa. */
export function noFuso(instante: Date, fuso: string): { dia: string; hora: string } {
  const partes = new Intl.DateTimeFormat('en-CA', { timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(instante);
  const p = (t: string) => partes.find((x) => x.type === t)?.value ?? '';
  return { dia: `${p('year')}-${p('month')}-${p('day')}`, hora: `${p('hour')}:${p('minute')}` };
}

/** `30/10` de `AAAA-MM-DD`. */
export const ddmm = (iso: string): string => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** "hoje, às 19:00", "amanhã, às 08:30", "sexta, 30/10, às 19:00". */
export function quando(dia: string, hora: string, hoje: string): string {
  const qual = dia === hoje ? 'hoje' : dia === somaDias(hoje, 1) ? 'amanhã' : dia === somaDias(hoje, -1) ? 'ontem' : `${DIAS_LONGOS[diaDaSemana(dia)]}, ${ddmm(dia)}`;
  return `${qual}, às ${hora}`;
}

/** A situação do post como a Agenda a mostra: o rótulo, o ícone e o tom. */
export type SituacaoNaTela = { rotulo: string; icone: NomeIcone; tom: 'ok' | 'espera' | 'falha' | '' };
const SITUACAO: Record<string, SituacaoNaTela> = {
  esperando_aprovacao: { rotulo: 'Espera aprovação', icone: 'alert', tom: 'espera' },
  agendado: { rotulo: 'Agendado', icone: 'clock', tom: '' },
  publicando: { rotulo: 'Publicando', icone: 'clock', tom: '' },
  publicado: { rotulo: 'Publicado', icone: 'check-circle', tom: 'ok' },
  em_parte: { rotulo: 'Saiu em parte', icone: 'alert-circle', tom: 'falha' },
  nao_saiu: { rotulo: 'Não saiu', icone: 'alert-circle', tom: 'falha' },
  cancelado: { rotulo: 'Cancelado', icone: 'x', tom: '' },
  recusado: { rotulo: 'Recusado', icone: 'x', tom: '' },
  expirado: { rotulo: 'Expirou sem aprovação', icone: 'x', tom: '' },
  // Apagado das redes em todos os canais em que saiu (A6, Z5d, parte 7; P19).
  apagado: { rotulo: 'Apagado das redes', icone: 'undo', tom: '' },
  // O pacote pronto (P22): a pessoa publica e marca "Publiquei".
  pacote_pronto: { rotulo: 'Você publica', icone: 'send', tom: '' },
  pacote_publicado: { rotulo: 'Você publicou', icone: 'check-circle', tom: 'ok' },
};
/** A situação que o servidor manda; a desconhecida (a lista pode crescer) fica neutra, com o próprio nome. */
export function situacaoDoPost(status: string): SituacaoNaTela {
  return SITUACAO[status] ?? { rotulo: status.replace(/_/g, ' '), icone: 'info', tom: '' };
}

/** O post com vídeo saindo: a Meta prepara o vídeo antes de publicar (P37, parte B; A6, Z10, parte 4b). */
const PREPARANDO_O_VIDEO: SituacaoNaTela = { rotulo: 'Preparando o vídeo', icone: 'clock', tom: 'espera' };

/**
 * A situação do post na tela: a do servidor, e o vídeo que está saindo como "Preparando o vídeo" (P37). O Story publicado
 * (P41; A6, Z13) diz até quando fica no ar e, depois das 24 horas, que saiu do ar.
 */
export function situacaoNaTela(post: Pick<PostResponse, 'status' | 'media'> & Partial<Pick<PostResponse, 'format' | 'channels'>>, agora: Date = new Date(), fuso?: string): SituacaoNaTela {
  if (post.channels && ehStory(post) && post.status === 'publicado') {
    const fim = fimDoStory({ channels: post.channels });
    if (fim && storyNoAr({ channels: post.channels }, agora)) return { rotulo: `No ar até ${fuso ? noFuso(fim, fuso).hora : fim.toISOString().slice(11, 16)}`, icone: 'check-circle', tom: 'ok' };
    return { rotulo: 'Saiu do ar', icone: 'clock', tom: '' };
  }
  return ehPostComVideo(post) && post.status === 'publicando' ? PREPARANDO_O_VIDEO : situacaoDoPost(post.status);
}

/** A situação no cartão do dia: a do post, ou "Apagando" enquanto o pedido de apagar das redes executa (A6, Z5d, parte 7). */
export function situacaoDoCartao(post: Pick<PostResponse, 'status' | 'removal' | 'media'> & Partial<Pick<PostResponse, 'format' | 'channels'>>, agora: Date = new Date(), fuso?: string): SituacaoNaTela {
  return post.removal?.status === 'apagando' ? { rotulo: 'Apagando das redes', icone: 'clock', tom: '' } : situacaoNaTela(post, agora, fuso);
}

/** O que sai da semana: o cancelado, o recusado e o que expirou sem aprovação não vão ao ar (o P19 também os tira). */
const FORA_DA_SEMANA = new Set(['cancelado', 'recusado', 'expirado']);

/**
 * `pedidos`: o post que já saiu e trouxe pedido pelo link ("3 pedidos", P33); nulo nos outros. `duracao`: a do vídeo do
 * post ("0:18", na miniatura; P37), nula no post de foto ou sem o vídeo na lista das Fotos.
 */
export type PostNoDia = {
  post: PostResponse;
  dia: string;
  hora: string;
  canais: string;
  situacao: SituacaoNaTela;
  rotulo: string;
  pedidos: string | null;
  duracao: string | null;
  /** O Story (P41; A6, Z13): o cartão leva a etiqueta. */
  story: boolean;
  /** O carrossel (PC7, parte 2): quantas fotos ele leva, para a etiqueta "Carrossel · 4 fotos"; nulo fora dele. */
  carrossel: number | null;
};

/** O que já saiu e pode ter trazido pedido pelo link: o post publicado (ou em parte) e o pacote que a pessoa publicou. */
const SAIU = new Set(['publicado', 'em_parte', 'pacote_publicado']);

/** "3 pedidos" no cartão do post que já saiu e trouxe pedido pelo link (P33, D-A6-53); nulo sem pedido. */
export function pedidosDoCartao(post: Pick<PostResponse, 'status' | 'link_orders'>): string | null {
  const n = post.link_orders?.orders ?? 0;
  if (!n || !SAIU.has(post.status)) return null;
  return `${n.toLocaleString('pt-BR')} ${n === 1 ? 'pedido' : 'pedidos'}`;
}
/**
 * Um dia da semana. `pauta`: o item da pauta do Estrategista no dia (D-A6-20 e D-A6-56), só quando nenhum post está
 * marcado nele (o post já feito cobre a pauta, como no P19); `datas`: as datas do calendário comercial.
 */
export type DiaDaAgenda = { iso: string; curto: string; longo: string; num: string; hoje: boolean; passado: boolean; posts: PostNoDia[]; pauta: string | null; datas: string[] };

export type TelaDaAgenda =
  | { tipo: 'desligada' }
  /**
   * A semana. `faltam`: os canais do Liame sem conta conectada; `semConta`: nenhum deles tem conta (o Liame não publica
   * nada, e o pacote pronto, que não precisa de conta, segue; D-A6-44).
   */
  | { tipo: 'semana'; dias: DiaDaAgenda[]; faltam: string[]; semConta: boolean };

/** O post é um pacote pronto (P22): quem publica é a pessoa. */
export const ehPacote = (p: Pick<PostResponse, 'kind'>): boolean => p.kind === 'pacote';

/** Os nomes dos canais do post, no cartão: "Instagram · Facebook"; no post com vídeo, "Reels no Instagram · Facebook" (P37). */
const canaisDoPost = (p: PostResponse) =>
  p.channels.map((c) => (c.channel === 'instagram' && ehPostComVideo(p) && !ehStory(p) ? 'Reels no Instagram' : (NOME_CURTO[c.channel] ?? c.channel))).join(' · ');

/**
 * A semana da Agenda: os sete dias de `inicio` (segunda), cada um com os posts dele, na hora do fuso da empresa. `fotos`:
 * as Fotos e vídeos da marca, para a duração do vídeo no cartão (P37); sem elas, o cartão sai sem a duração.
 */
export function telaDaAgenda(dados: PostListResponse, inicio: string, hoje: string, fotos?: ReadonlyMap<string, BrandPhoto>, agora: Date = new Date()): TelaDaAgenda {
  if (!dados.enabled) return { tipo: 'desligada' };
  const porDia = new Map<string, PostNoDia[]>();
  for (const post of dados.items) {
    if (FORA_DA_SEMANA.has(post.status)) continue;
    const { dia, hora } = noFuso(new Date(post.publish_at), dados.timezone);
    const situacao = situacaoDoCartao(post, agora, dados.timezone);
    const canais = canaisDoPost(post);
    const nomes = post.channels.map((c) => NOME_DO_CANAL[c.channel] ?? c.channel).join(' e ');
    const pedidos = pedidosDoCartao(post);
    const midia = ehPostComVideo(post) && post.photo_id ? fotos?.get(post.photo_id) : undefined;
    const video = midia && ehVideoPronto(midia) ? midia : null;
    // O pacote com vídeo (A6, Z10, parte 4c) também diz a duração, como o post.
    const duracao = video ? ` (${duracaoPorExtenso(video.video.duration_ms)})` : '';
    // O carrossel (PC7, parte 2): quantas fotos, no rótulo e na etiqueta do cartão.
    const fotosDoCarrossel = ehCarrossel(post) ? (post.items?.length ?? 0) : null;
    const nome = ehStory(post)
      ? `Story${ehPostComVideo(post) ? ` com vídeo${duracao}` : ''}`
      : fotosDoCarrossel !== null
        ? `Carrossel de ${fotosDoCarrossel} ${fotosDoCarrossel === 1 ? 'foto' : 'fotos'}`
        : ehPostComVideo(post)
          ? `${ehPacote(post) ? 'Pacote' : 'Post'} com vídeo${duracao}`
          : ehPacote(post)
            ? 'Pacote'
            : 'Post';
    const item: PostNoDia = {
      post,
      dia,
      hora,
      canais,
      situacao,
      pedidos,
      duracao: video ? duracaoCurta(video.video.duration_ms) : null,
      story: ehStory(post),
      carrossel: fotosDoCarrossel,
      // A marca de IA (PC15, parte 1): o leitor de tela ouve também a etiqueta do cartão.
      rotulo: `${nome} de ${quando(dia, hora, hoje)}, ${nomes}: ${situacao.rotulo.toLowerCase()}${pedidos ? `, ${pedidos} pelo link` : ''}${post.ai_media ? `, ${nomeDaMidiaDeIa(post.ai_media).toLowerCase()}` : ''}`,
    };
    porDia.set(dia, [...(porDia.get(dia) ?? []), item]);
  }
  const pautaDoDia = new Map((dados.pauta ?? []).map((p) => [p.day, p.item]));
  const datasDoDia = new Map<string, string[]>();
  for (const d of dados.dates ?? []) datasDoDia.set(d.day, [...(datasDoDia.get(d.day) ?? []), d.name]);
  const dias: DiaDaAgenda[] = Array.from({ length: 7 }, (_, i) => {
    const iso = somaDias(inicio, i);
    const posts = (porDia.get(iso) ?? []).sort((a, b) => a.hora.localeCompare(b.hora) || a.post.id.localeCompare(b.post.id));
    const pauta = posts.length ? null : (pautaDoDia.get(iso) ?? null);
    return { iso, curto: DIAS_CURTOS[diaDaSemana(iso)]!, longo: DIAS_LONGOS[diaDaSemana(iso)]!, num: iso.slice(8, 10), hoje: iso === hoje, passado: iso < hoje, posts, pauta, datas: datasDoDia.get(iso) ?? [] };
  });
  const semConta = dados.channels.filter((c) => c.accounts.length === 0).map((c) => c.channel);
  return { tipo: 'semana', dias, faltam: semConta.map((c) => NOME_DO_CANAL[c] ?? c), semConta: dados.channels.length > 0 && semConta.length === dados.channels.length };
}

/** "26/10 a 01/11". */
export const periodo = (inicio: string): string => `${ddmm(inicio)} a ${ddmm(somaDias(inicio, 6))}`;

/** A linha de um canal na gaveta do post ("Em cada canal"). */
export type LinhaDoCanal = { canal: string; nome: string; icone: NomeIcone; tom: 'ok' | 'espera' | 'falha' | ''; frase: string; endereco: string | null; rotuloDoEndereco: string };

/** O que aconteceu em cada canal do post, como o servidor guarda, em palavras (a hora no fuso da empresa). */
export function linhaDoCanal(c: PostChannelResponse, post: PostResponse, fuso: string, hoje: string): LinhaDoCanal {
  const nome = NOME_DO_CANAL[c.channel] ?? c.channel;
  const base = { canal: c.channel, nome, endereco: null as string | null, rotuloDoEndereco: VER_NO_CANAL[c.channel] ?? 'Ver na Página' };
  if (c.status === 'publicado') {
    const em = c.published_at ? noFuso(new Date(c.published_at), fuso) : null;
    const frase = em ? `publicado ${em.dia === hoje ? 'hoje' : `em ${ddmm(em.dia)}`}, às ${em.hora}.` : 'publicado.';
    return { ...base, icone: 'check-circle', tom: 'ok', frase, endereco: enderecoSeguro(c.permalink) };
  }
  if (c.status === 'falhou') return { ...base, icone: 'alert-circle', tom: 'falha', frase: `não saiu. ${c.error ?? ''}`.trim() };
  if (c.status === 'cancelado') return { ...base, icone: 'x', tom: '', frase: 'cancelado: não saiu.' };
  if (c.status === 'apagado') {
    const em = c.removed_at ? noFuso(new Date(c.removed_at), fuso) : null;
    return { ...base, icone: 'undo', tom: '', frase: em ? `apagado ${em.dia === hoje ? 'hoje' : `em ${ddmm(em.dia)}`}, às ${em.hora}.` : 'apagado.' };
  }
  // Esperando ou publicando: o pedido que espera a aprovação não tem hora certa para sair.
  const marcado = noFuso(new Date(post.publish_at), fuso);
  if (post.status === 'esperando_aprovacao') return { ...base, icone: 'clock', tom: 'espera', frase: `sai ${quando(marcado.dia, marcado.hora, hoje)}, depois de aprovado.` };
  if (c.status === 'publicando' || post.status === 'publicando') {
    // O vídeo: a Meta prepara antes de publicar (P37; D-A6-69).
    return { ...base, icone: 'clock', tom: 'espera', frase: ehPostComVideo(post) ? PREPARANDO.noCanal : 'publicando agora.' };
  }
  // O pedido terminou com o canal ainda esperando (uma trava barrou a execução, por exemplo): ele não saiu.
  if (['cancelado', 'recusado', 'expirado', 'em_parte', 'nao_saiu'].includes(post.status)) return { ...base, icone: 'x', tom: '', frase: 'não saiu.' };
  return { ...base, icone: 'clock', tom: 'espera', frase: `sai ${quando(marcado.dia, marcado.hora, hoje)}.` };
}

/**
 * Dá para "Tentar de novo" neste canal agora (A6, Z5d; P19; D-A6-54)? O servidor diz até quando (`retry_until`: o post
 * saiu no outro canal, o motivo pode passar, e faz menos de 24 horas); a tela só confere que o prazo não passou.
 */
export function podeTentarDeNovo(c: Pick<PostChannelResponse, 'retry_until'>, agora: Date): boolean {
  return c.retry_until !== null && new Date(c.retry_until).getTime() > agora.getTime();
}

/**
 * O aviso depois de "Tentar de novo": os canais que faltam tentam juntos (com o Perfil no Google, podem ser dois; A6, Z5),
 * pelos que o servidor deixa tentar; com um só, o do botão.
 */
export function avisoDeTentarDeNovo(post: Pick<PostResponse, 'channels'>, canal: string, agora: Date = new Date()): string {
  const faltam = post.channels.filter((c) => podeTentarDeNovo(c, agora)).map((c) => c.channel);
  if (faltam.length > 1) return `Tentando de novo ${emFrase(faltam.map((c) => NO_CANAL[c] ?? c))}: o mesmo post aprovado, só nos canais que faltaram.`;
  return `Tentando de novo ${NO_CANAL[canal] ?? canal}: o mesmo post aprovado, só no canal que faltou.`;
}

/** O endereço do post na rede, só `https` (o servidor já confere o domínio; a tela não abre outra coisa). */
export function enderecoSeguro(v: string | null): string | null {
  if (!v) return null;
  try {
    return new URL(v).protocol === 'https:' ? v : null;
  } catch {
    return null;
  }
}

/**
 * Dá para "Apagar das redes" agora (A6, Z5d, parte 7; P19; D-A6-57)? O post do Liame no ar em algum canal, sem nada dele
 * saindo (publicando) e sem outro pedido de apagar executando. Quem pode (quem aprova, com o código) a tela confere à
 * parte; o servidor confere tudo de novo.
 */
export function podeApagar(post: PostResponse, agora: Date = new Date()): boolean {
  if (ehPacote(post) || post.status === 'publicando' || post.removal?.status === 'apagando') return false;
  // O Story (A6, Z13, parte 2; D-A6-129 e D-A6-132): "Tirar do ar" nas 24 horas, e só do Instagram.
  if (ehStory(post)) return storyNoAr(post, agora) && post.channels.some((c) => c.channel === 'instagram' && c.status === 'publicado');
  return post.channels.some((c) => c.status === 'publicado');
}

/** Os canais que "Apagar das redes" tira do ar: os publicados; no Story, só o do Instagram (D-A6-132). */
const canaisQueSaem = (post: Pick<PostResponse, 'channels'> & Partial<Pick<PostResponse, 'format'>>) =>
  post.channels.filter((c) => c.status === 'publicado' && (!ehStory(post) || c.channel === 'instagram'));

/** "do Instagram e da Página do Facebook": os canais em que o post está no ar, de onde "Apagar das redes" o tira. */
export function deOndeSai(post: Pick<PostResponse, 'channels'> & Partial<Pick<PostResponse, 'format'>>): string {
  return emFrase(canaisQueSaem(post).map((c) => DO_CANAL[c.channel] ?? c.channel));
}

/** O Story que também está na Página (D-A6-132): a Meta não deixa o Liame tirar de lá. Nulo quando não há o que dizer. */
export function storyFicaNaPagina(post: Pick<PostResponse, 'channels'> & Partial<Pick<PostResponse, 'format'>>): string | null {
  if (!ehStory(post) || !post.channels.some((c) => c.channel === 'facebook' && c.status === 'publicado')) return null;
  return 'Na Página do Facebook, a Meta não deixa tirar o Story pela API: tire direto na Página, ou espere, que ele some sozinho depois de 24 horas.';
}

/**
 * O pedido de apagar que terminou com o post ainda no ar em algum canal (A6, Z5d, parte 7): o porquê, como o servidor
 * escreveu ("O post saiu da Página do Facebook. A Meta não deixou…"). Nulo quando não há o que dizer. O Story que saiu
 * do Instagram e continua na Página diz por quê (D-A6-132).
 */
export function avisoDoApagar(post: Pick<PostResponse, 'removal'> & Partial<Pick<PostResponse, 'format'>>): string | null {
  const r = post.removal;
  if (!r || (r.status !== 'em_parte' && r.status !== 'nao_apagou')) return null;
  if (ehStory(post) && r.status === 'em_parte' && !r.reason) {
    return 'O Story saiu do Instagram. Na Página do Facebook, a Meta não deixa tirar pela API: tire direto na Página, ou espere, que ele some sozinho depois de 24 horas.';
  }
  return r.reason ?? (r.status === 'em_parte' ? 'O post saiu de um canal e continua no outro.' : 'O post continua no ar.');
}

/** A frase do topo da gaveta: a situação, com o que ela quer dizer. */
export function fraseDaSituacao(post: PostResponse, fuso: string, hoje: string, agora: Date = new Date()): string {
  const s = situacaoDoPost(post.status);
  const { dia, hora } = noFuso(new Date(post.publish_at), fuso);
  // O Story publicado (P41; A6, Z13; D-A6-129): até quando fica no ar, ou quando saiu.
  if (ehStory(post) && post.status === 'publicado') {
    const fim = fimDoStory(post);
    const ate = fim ? noFuso(fim, fuso) : null;
    if (fim && storyNoAr(post, agora)) return `No ar até ${ate ? quando(ate.dia, ate.hora, hoje) : 'amanhã'}: some sozinho depois de 24 horas.`;
    return `Saiu do ar${ate ? ` ${quando(ate.dia, ate.hora, hoje)}` : ''}, depois das 24 horas.`;
  }
  if (ehStory(post) && post.status === 'esperando_aprovacao') return `${s.rotulo}: o Story só sai depois de aprovado, com o código do app.`;
  if (post.removal?.status === 'apagando') return 'Apagando das redes: o Liame tira o post de cada canal em que ele está no ar.';
  if (post.status === 'apagado') {
    // A hora em que saiu do último canal, no fuso da empresa.
    const saiu = post.channels.map((c) => c.removed_at).filter((x): x is string => typeof x === 'string').sort().at(-1);
    const em = saiu ? noFuso(new Date(saiu), fuso) : null;
    const quem = post.removal?.requested_by_name ? ` por ${post.removal.requested_by_name}` : '';
    return `${s.rotulo}${quem}${em ? `, ${quando(em.dia, em.hora, hoje)}` : ''}. O post não aparece mais nas redes; quem já viu, viu.`;
  }
  if (post.status === 'publicando' && ehPostComVideo(post)) return `${PREPARANDO.titulo} ${PREPARANDO.texto}`;
  if (post.status === 'esperando_aprovacao') return `${s.rotulo}: o post só sai depois de aprovado, com o código do app.`;
  if (post.status === 'agendado') return `${s.rotulo}: aprovado, sai ${quando(dia, hora, hoje)}.`;
  if (post.status === 'em_parte') return `${s.rotulo}: veja abaixo onde saiu e onde não saiu.`;
  if (post.status === 'expirado') return `${s.rotulo}: ninguém aprovou no prazo, e o post não saiu.`;
  return s.rotulo;
}

/**
 * O formato da foto na prévia (como o P19): no Instagram, o recorte que ele pede (4:5 na foto alta demais, 1,91:1 na
 * larga demais); a que cabe, e a da Página, inteira.
 */
export function formatoDaPrevia(canal: string, largura: number, altura: number): 'alta' | 'larga' | 'inteira' {
  if (canal !== 'instagram' || !(largura > 0) || !(altura > 0)) return 'inteira';
  const r = largura / altura;
  if (r < 4 / 5 - 0.001) return 'alta';
  if (r > 1.91 + 0.001) return 'larga';
  return 'inteira';
}

/** Onde o quadro do recorte fica (`object-position`): na foto alta, de cima para baixo; na larga, da esquerda para a direita. */
export function posicaoDoRecorte(formato: 'alta' | 'larga' | 'inteira', pos: number | null): string {
  const p = Math.min(100, Math.max(0, pos ?? 50));
  return formato === 'larga' ? `${p}% 50%` : `50% ${p}%`;
}

/** `AAAA-MM-DD` válido (o que vem do endereço ou do seletor de semana). */
export const ehDia = ehDiaIso;

// ---- o novo post (P19; Z5c, parte 3) ------------------------------------------------------------------------------

/** O limite do texto de cada canal, o mesmo do servidor: a legenda do Instagram até 2.200; a Página, até 10.000; o Perfil no Google, até 1.500. */
export const LIMITE_DO_TEXTO: Record<string, number> = { ...POST_TEXT_LIMITS };
/** Com quanta antecedência mínima o post pode ser marcado (a tela; o servidor aceita até agora). */
export const ANTECEDENCIA_MINIMA_MIN = 15;
/** Até quantos dias o post pode ser marcado (D-A6-34). */
export const DIAS_DE_ANTECEDENCIA = 60;

/** O instante da hora `HH:MM` do dia `AAAA-MM-DD` no fuso da empresa (o relógio da parede de lá, em UTC). */
export function instanteNoFuso(dia: string, hora: string, fuso: string): Date {
  const alvo = Date.parse(`${dia}T${hora}:00Z`);
  // A diferença do fuso naquele instante, conferida duas vezes (a troca de horário de verão muda a diferença).
  let palpite = alvo;
  for (let i = 0; i < 2; i++) {
    const v = noFuso(new Date(palpite), fuso);
    palpite += alvo - Date.parse(`${v.dia}T${v.hora}:00Z`);
  }
  return new Date(palpite);
}

/** O que a pessoa monta no novo post. */
export type NovoPost = { foto: string | null; canais: string[]; textos: Record<string, string>; dia: string; hora: string; recorte: number };
/** O erro de cada campo (o texto, por canal: `texto-instagram`, `texto-facebook`). */
export type ErrosDoNovo = Record<string, string>;

const numero = (n: number) => n.toLocaleString('pt-BR');
/** O texto de cada canal, no rótulo do campo e no erro: "Escreva o texto da legenda no Instagram." */
export const DO_TEXTO: Record<string, string> = { instagram: 'da legenda no Instagram', facebook: 'na Página do Facebook', google: 'no Perfil no Google', tiktok: 'no TikTok', youtube: 'no YouTube' };

/**
 * O Perfil no Google fora do novo post (A6, Z5): ele leva o post com uma foto; o Story, o vídeo e o carrossel saem só no
 * Instagram e na Página (o servidor recusa com `perfil-so-com-uma-foto`). Nulo: o Perfil pode entrar.
 */
export function perfilForaDoNovo(n: { story: boolean; midia: string }): string | null {
  if (n.story) return 'O Story não sai no Perfil no Google: só no Instagram e na Página do Facebook.';
  if (n.midia === 'video') return 'O vídeo não sai no Perfil no Google pelo Liame: lá, o post leva uma foto.';
  if (n.midia === 'carrossel') return 'O carrossel não sai no Perfil no Google: lá, o post leva uma foto.';
  return null;
}

/**
 * A foto pequena demais para o Perfil no Google (a referência do Google, lida em 07/12/2026: pelo menos 250 px no lado
 * menor e 10 KB). O servidor confere de novo (`foto-pequena-para-o-google`). Nulo: a foto serve.
 */
export function fotoPequenaParaOPerfil(f: Pick<BrandPhoto, 'width' | 'height' | 'bytes'>): string | null {
  if (Math.min(f.width, f.height) >= GOOGLE_POST_PHOTO_LIMITS.minShortEdgePx && f.bytes >= GOOGLE_POST_PHOTO_LIMITS.minBytes) return null;
  return `O Perfil no Google aceita a foto com pelo menos ${GOOGLE_POST_PHOTO_LIMITS.minShortEdgePx} px no lado menor e 10 KB. Escolha outra foto, ou tire o Perfil no Google deste post.`;
}

/**
 * Onde a foto vai inteira, na dica do recorte do Instagram: " Na Página, no Perfil no Google e no pacote, a foto vai
 * inteira." `quem`: como a frase chama a foto ("a foto"; na prévia do post, "ela").
 */
export function ondeVaiInteira(canais: readonly string[], quem = 'a foto'): string {
  const lugares = [
    ...(canais.includes('facebook') ? ['na Página'] : []),
    ...(canais.includes(CANAL_DO_PERFIL) ? ['no Perfil no Google'] : []),
    ...(canais.some(ehDoPacote) ? ['no pacote'] : []),
  ];
  if (!lugares.length) return '';
  const frase = emFrase(lugares);
  return ` ${frase.charAt(0).toUpperCase()}${frase.slice(1)}, ${quem} vai inteira.`;
}

/** O que a tela confere antes de mandar (o servidor confere de novo, com as mesmas regras). */
export function conferirNovo(n: NovoPost, agora: Date, fuso: string): ErrosDoNovo {
  const e: ErrosDoNovo = {};
  if (!n.foto) e.foto = 'Escolha a foto do post.';
  if (!n.canais.length) e.canais = 'Escolha pelo menos um canal.';
  for (const c of n.canais) {
    const t = (n.textos[c] ?? '').trim();
    const lim = LIMITE_DO_TEXTO[c];
    if (!t) e[`texto-${c}`] = `Escreva o texto ${DO_TEXTO[c] ?? `em ${c}`}.`;
    else if (lim && t.length > lim) e[`texto-${c}`] = `${NO_CANAL[c]?.replace(/^./, (x) => x.toUpperCase()) ?? c}, o texto passa de ${numero(lim)} caracteres (tem ${numero(t.length)}).`;
  }
  const m = /^(\d{2}):(\d{2})$/.exec(n.hora);
  const minutos = m ? Number(m[1]) * 60 + Number(m[2]) : Number.NaN;
  if (!ehDiaIso(n.dia) || Number.isNaN(minutos)) e.hora = 'Escolha o dia e a hora.';
  else if (minutos < 8 * 60 || minutos > 22 * 60) e.hora = 'Escolha uma hora entre 8h e 22h.';
  else {
    const instante = instanteNoFuso(n.dia, n.hora, fuso).getTime();
    if (instante < agora.getTime() + ANTECEDENCIA_MINIMA_MIN * 60_000) e.hora = `Escolha uma hora daqui a pelo menos ${ANTECEDENCIA_MINIMA_MIN} minutos.`;
    else if (instante > agora.getTime() + DIAS_DE_ANTECEDENCIA * 86_400_000) e.hora = `O post pode ser marcado para até ${DIAS_DE_ANTECEDENCIA} dias.`;
  }
  return e;
}

/**
 * O que o botão do novo post diz (P22): com canal do Liame, vai para aprovação; só canal do pacote, o pacote fica pronto
 * na Agenda; com os dois, as duas coisas.
 */
export function textoDoBotao(canais: readonly string[]): string {
  const doPacote = canais.filter(ehDoPacote).length;
  if (doPacote && doPacote === canais.length) return 'Montar o pacote';
  return doPacote ? 'Mandar para aprovação e montar o pacote' : 'Mandar para aprovação';
}

/** A dica da hora no novo post: o que acontece nela, para o post e para o pacote. */
export function dicaDaHora(canais: readonly string[]): string {
  const doPacote = canais.filter(ehDoPacote).length;
  if (doPacote && doPacote === canais.length) return 'Entre 8h e 22h. O pacote aparece na Agenda nessa hora, para você publicar.';
  if (doPacote) return 'Entre 8h e 22h. O Liame publica na hora marcada, só depois de aprovado; o pacote fica pronto na Agenda, na mesma hora.';
  return 'Entre 8h e 22h. O Liame publica na hora marcada, só depois de aprovado.';
}

/**
 * O aviso depois de mandar: o post que foi para aprovação e o pacote que ficou pronto (na hora do fuso da empresa).
 * `canais` são os que a pessoa escolheu; a resposta do servidor é o post do Liame ou, sem ele, o primeiro pacote.
 */
export function avisoDoNovo(post: Pick<PostResponse, 'publish_at'> & Partial<Pick<PostResponse, 'media'>>, canais: readonly string[], fuso: string, hoje: string): string {
  const { dia, hora } = noFuso(new Date(post.publish_at), fuso);
  const em = quando(dia, hora, hoje);
  const doPacote = CANAIS_DO_PACOTE.filter((c) => canais.includes(c));
  const doLiame = canais.some((c) => !ehDoPacote(c));
  if (!doPacote.length) return `Mandado para aprovação. ${ehCarrossel(post) ? 'O carrossel' : 'O post'} sai ${em}, depois de aprovado.`;
  const de = emFrase(doPacote.map((c) => DO_CANAL[c] ?? c));
  const no = emFrase(doPacote.map((c) => NO_CANAL[c] ?? c));
  const um = doPacote.length === 1;
  if (doLiame) return `Mandado para aprovação, e ${um ? 'o pacote' : 'os pacotes'} ${de} ${um ? 'está' : 'estão'} na Agenda ${em}, para você publicar.`;
  return um ? `Pacote pronto. Ele aparece na Agenda ${em}, para você publicar ${no}.` : `Pacotes prontos. Eles aparecem na Agenda ${em}, para você publicar ${no}.`;
}

/**
 * A dica do texto de cada canal no novo post (o que o canal faz com o link e quem publica; na Página, o link do post).
 * `video`: o post leva o vídeo (A6, Z10), e a dica fala dele no lugar da foto; `carrossel`: as fotos do carrossel (PC7).
 */
export function dicaDoTexto(canal: string, postLink?: { ok: boolean; reason: string | null }, video = false, carrossel = false): string {
  const midia = video ? 'o vídeo' : carrossel ? 'as fotos' : 'a foto';
  if (canal === 'instagram') return 'No Instagram, a legenda não tem link que abre: diga onde pedir (“Peça pelo link da bio”).';
  if (canal === 'tiktok') return 'No TikTok, a legenda não tem link que abre: diga onde pedir (“Peça pelo link da bio”). Quem publica é você: o Liame monta o pacote.';
  if (canal === 'youtube') return `Quem publica é você: o Liame monta o pacote com o texto e ${midia}.`;
  if (canal === CANAL_DO_PERFIL) return `O texto que sai no Perfil no Google, com a foto. ${dicaDoBotaoDoPerfil(postLink)}`;
  return `O texto que sai na Página, com ${midia}. ${dicaDoLinkDoPost(postLink)}`;
}

/**
 * O que o novo post diz do link no Perfil no Google (A6, Z5; D-A6-16): ele vai no botão "Pedir online", não no texto; sem
 * o link (os mesmos motivos da Página), o post sai sem o botão.
 */
export function dicaDoBotaoDoPerfil(postLink: { ok: boolean; reason: string | null } | undefined): string {
  if (!postLink || postLink.ok) return 'O link do post vai no botão “Pedir online”, com o código só deste post.';
  if (postLink.reason === 'varias_lojas') return 'A marca tem mais de uma loja com o cardápio ligado: por enquanto, o post sai sem o botão “Pedir online”.';
  if (postLink.reason === 'outra_plataforma') return 'A loja recebe os pedidos online por outra plataforma (em Links e cupons): o post sai sem o botão “Pedir online”.';
  return 'Sem o cardápio do Regem ligado a uma loja desta marca, o post sai sem o botão “Pedir online”.';
}

/** O link do post como a tela o mostra: o cardápio sem os parâmetros ("cardapio.regem.com/casa-brasa"). */
export function linkCurto(link: string): string {
  try {
    const u = new URL(link);
    return `${u.host}${u.pathname === '/' ? '' : u.pathname}`;
  } catch {
    return link;
  }
}

/**
 * O que o novo post diz do link do post na Página (D-A6-46 e D-A6-47): que ele entra no fim do texto, ou por que o post
 * sai sem ele (a marca sem loja com o cardápio, com mais de uma, ou a loja com outra plataforma de pedidos). Sem a
 * resposta (o servidor antigo), como o P19.
 */
export function dicaDoLinkDoPost(postLink: { ok: boolean; reason: string | null } | undefined): string {
  if (!postLink || postLink.ok) return 'O link do post entra no fim, com o código só deste post.';
  if (postLink.reason === 'varias_lojas') return 'A marca tem mais de uma loja com o cardápio ligado: por enquanto, o post sai sem o link.';
  if (postLink.reason === 'outra_plataforma') return 'A loja recebe os pedidos online por outra plataforma (em Links e cupons): o post sai sem o link do cardápio do Regem.';
  return 'Sem o cardápio do Regem ligado a uma loja desta marca, o post sai sem o link.';
}

/** A frase do topo da gaveta do pacote: para quando é, ou quando a pessoa marcou "Publiquei". */
export function fraseDoPacote(post: PostResponse, fuso: string, hoje: string): string {
  const c = post.channels[0];
  if (post.status === 'pacote_publicado') {
    const em = c?.published_at ? noFuso(new Date(c.published_at), fuso) : null;
    return em ? `Você marcou como publicado ${quando(em.dia, em.hora, hoje)}.` : 'Você marcou como publicado.';
  }
  const { dia, hora } = noFuso(new Date(post.publish_at), fuso);
  return `Você publica: ${NOME_DO_CANAL[c?.channel ?? ''] ?? c?.channel ?? ''}, ${quando(dia, hora, hoje)}.`;
}

/** O campo da recusa do servidor (o código do problema), para o erro aparecer no lugar certo; o resto vai para o topo. */
export function campoDaRecusa(code: string): 'foto' | 'capa' | 'canais' | 'hora' | 'texto' | null {
  if (code.startsWith('hora-')) return 'hora';
  // O vídeo (A6, Z10): o vídeo grande para o Reels fica no campo do vídeo; a capa e o quadro, no da capa.
  if (code.startsWith('foto-') || code.startsWith('video-')) return 'foto';
  if (code.startsWith('capa-') || code.startsWith('quadro-')) return 'capa';
  if (code.startsWith('canal-')) return 'canais';
  // O Perfil no Google (A6, Z5): o formato que ele não leva fica nos canais.
  if (code === 'perfil-so-com-uma-foto') return 'canais';
  if (code.startsWith('texto-')) return 'texto';
  // O Story (A6, Z13): a mídia fora do limite fica no campo dela; o pacote, nos canais.
  if (code === 'story-fora-do-limite') return 'foto';
  if (code === 'story-sem-pacote') return 'canais';
  return null;
}

/**
 * O quadro do recorte do Instagram sobre a foto inteira, em porcentagem: 4:5 na foto alta (anda para cima e para
 * baixo), 1,91:1 na larga (para os lados). Nulo quando a foto cabe.
 */
export function quadroDoRecorte(largura: number, altura: number, pos: number): { top: number; left: number; width: number; height: number } | null {
  const formato = formatoDaPrevia('instagram', largura, altura);
  if (formato === 'inteira') return null;
  const p = Math.min(100, Math.max(0, pos));
  if (formato === 'alta') {
    const h = Math.min(100, ((largura * 5) / 4 / altura) * 100);
    return { top: ((100 - h) * p) / 100, left: 0, width: 100, height: h };
  }
  const w = Math.min(100, ((altura * 1.91) / largura) * 100);
  return { top: 0, left: ((100 - w) * p) / 100, width: w, height: 100 };
}

/** As contas de um canal no novo post: a que vale (uma só) ou o porquê de não dar (nenhuma, ou mais de uma; D-A6-36). */
export function contaDoCanal(accounts: { id: string; name: string }[]): { conta: { id: string; name: string } | null; fora: string | null } {
  if (accounts.length === 1) return { conta: accounts[0]!, fora: null };
  if (accounts.length === 0) return { conta: null, fora: 'Não conectado: ligue em Contas conectadas para publicar aqui.' };
  return { conta: null, fora: 'Mais de uma conta ligada à marca: deixe uma só em Contas conectadas.' };
}
