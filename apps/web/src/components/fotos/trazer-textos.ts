import { BRAND_VIDEO_LIMITS as V, type BrandPhoto, type InstagramMedia, type InstagramMediaResponse } from '@liame/contracts';
import { inteiro, quandoComHora } from '@/lib/formato';
import { nomeDaFoto } from './biblioteca-textos';

// Trazer do Instagram para Fotos (plano de conteúdo, PC3, parte 3; mockups/prototipo-raio-x-biblioteca.html, P48, estado
// `fotos-instagram`, aprovado em 28/11/2026; D-PC-38): as regras e os textos da aba "Do seu Instagram" para trazer cada
// post, em funções puras. A situação de cada post vem decidida do servidor (`bring`, a mesma régua das duas rotas); aqui
// sai o que a tela escreve: o botão ou o selo, o motivo, a faixa de "Trazendo", a nota das contas e a origem da foto
// trazida na gaveta de Fotos. Os textos são os do P48; o que a tela acrescenta (o pedido que não veio, a nota do vídeo) vai
// escrito ao lado.

/** A aba mostra o que dá para trazer (as funções ligadas). */
export const trazerLigado = (r: Pick<InstagramMediaResponse, 'bring'>): boolean => Boolean(r.bring?.enabled);
/** Quem pede pode trazer (`fotos.enviar`): os botões só aparecem para ele. */
export const podeTrazer = (r: Pick<InstagramMediaResponse, 'bring'>): boolean => Boolean(r.bring?.enabled && r.bring.can_bring);

/** O texto de baixo da aba (P48), sem o número da decisão. */
export const NOTA_DE_TRAZER = 'Traga para Fotos o que quiser usar de novo: entra com a origem marcada e o resultado daquele post como o primeiro uso.';

/** O botão do alto (P48): "Trazer todos os que dá (43)". */
export const rotuloDeTrazerTodos = (n: number): string => `Trazer todos os que dá (${inteiro(n)})`;

/**
 * Por que o vídeo trazido não passou na conferência de Fotos (PC12, parte 1): o servidor manda o motivo da conferência do
 * vídeo enviado com o prefixo `video_` (`motivoDoVideo`, em `apps/server/src/fotos/trazer-do-instagram.ts`).
 */
function motivoDoVideoTrazido(motivo: string): string {
  switch (motivo.slice('video_'.length)) {
    case 'grande':
    case 'grande_demais':
      return `o vídeo passa de ${inteiro(V.maxBytes / (1024 * 1024))} MB`;
    case 'curto':
      return `o vídeo tem menos de ${inteiro(V.minDurationMs / 1000)} segundos`;
    case 'longo':
      return `o vídeo passa de ${inteiro(V.maxDurationMs / 1000)} segundos`;
    case 'resolucao':
      return 'o vídeo passa de 4K';
    case 'codec':
      return 'o vídeo não está em H.264 ou HEVC, com o som em AAC';
    case 'nao_abre':
    case 'formato':
      return 'o arquivo não abre como vídeo';
    case 'fora_da_meta':
    case 'sem_arquivo':
      return 'a Meta não entregou o arquivo';
    default:
      return 'o vídeo não passou na conferência de Fotos';
  }
}

/** Por que o post não dá para trazer, em palavras (o motivo do servidor). */
export function motivoDeNaoDar(motivo: string | null): string {
  if (motivo?.startsWith('video_')) return motivoDoVideoTrazido(motivo);
  switch (motivo) {
    case 'musica':
      return 'a Meta não entrega o vídeo com música licenciada';
    case 'video':
      return 'o vídeo ficou de fora quando só as fotos vinham para Fotos';
    case 'pequena':
      return 'a foto tem menos de 600 px no lado menor';
    case 'grande':
      return 'a foto passa de 10.000 px no lado maior';
    case 'grande_demais':
      return 'o arquivo passa de 10 MB';
    case 'heic':
    case 'formato':
    case 'nao_abre':
      return 'o arquivo não abre como foto';
    case 'sem_arquivo':
    case 'fora_da_meta':
      return 'a Meta não entregou o arquivo';
    default:
      return 'nenhum item deste post dá para trazer';
  }
}

/** Por que o pedido não veio, em palavras (dá para pedir de novo). */
export function motivoDeNaoVir(motivo: string | null): string {
  switch (motivo) {
    case 'sem_permissao':
      return 'a autorização da Meta não deixou ler o post';
    case 'nao_achou':
      return 'o post não está mais no Instagram';
    case 'sem_conta':
      return 'a conta do Instagram foi desligada';
    case 'sem_marca':
      return 'a marca foi arquivada';
    case 'nao_deu':
      return 'não deu certo do lado do Liame';
    default:
      return 'a Meta não respondeu a tempo';
  }
}

/** O que cada post mostra para trazer: o botão (para quem pode) ou o selo, e a nota de baixo. */
export type AcaoDoPost =
  | { tipo: 'botao'; rotulo: string; nota: string | null }
  | { tipo: 'selo'; rotulo: string; tom: 'concluido' | 'espera' | 'info' | 'perigo'; nota: string | null };

/** "de 4 itens (entram um por um)" (P48); antes de o Liame ler o carrossel, sem o número. */
export function notaDoCarrossel(p: Pick<InstagramMedia, 'kind' | 'bring'>): string | null {
  if (p.kind !== 'carrossel') return null;
  const n = p.bring?.items;
  return n ? `Carrossel de ${inteiro(n)} itens (entram um por um)` : 'Carrossel (os itens entram um por um)';
}

/**
 * A ação de um post na aba (P48, estado 24): "Trazer para Fotos" (quem pode); "Trazendo…" na fila; "Em Fotos" depois de
 * trazido (o carrossel com quantos itens entraram); "Já está em Fotos", com a foto igual; "Não dá para trazer", com o
 * motivo; e o pedido que não veio, com o motivo e "Trazer de novo". Nulo sem a função.
 */
export function acaoDoPost(p: Pick<InstagramMedia, 'kind' | 'bring'>, pode: boolean): AcaoDoPost | null {
  const b = p.bring;
  if (!b) return null;
  const carrossel = notaDoCarrossel(p);
  switch (b.status) {
    case 'pode':
      return pode ? { tipo: 'botao', rotulo: 'Trazer para Fotos', nota: carrossel } : null;
    case 'nao_veio':
      return pode
        ? { tipo: 'botao', rotulo: 'Trazer de novo', nota: `Não veio: ${motivoDeNaoVir(b.reason)}.` }
        : { tipo: 'selo', rotulo: 'Não veio', tom: 'perigo', nota: `${motivoDeNaoVir(b.reason)[0]!.toUpperCase()}${motivoDeNaoVir(b.reason).slice(1)}.` };
    case 'na_fila':
      return { tipo: 'selo', rotulo: 'Trazendo…', tom: 'info', nota: carrossel };
    case 'em_fotos': {
      const parte = b.items && b.items > 1 && b.in_photos < b.items ? `${inteiro(b.in_photos)} de ${inteiro(b.items)} itens em Fotos` : null;
      return { tipo: 'selo', rotulo: 'Em Fotos', tom: 'concluido', nota: parte };
    }
    case 'ja_esta': {
      const nome = b.same_as ? nomeDaFoto(b.same_as) : null;
      const nota = nome ? (b.reason === 'publicado_pelo_liame' ? `o Liame publicou com "${nome}"` : `igual à "${nome}"`) : null;
      return { tipo: 'selo', rotulo: 'Já está em Fotos', tom: 'concluido', nota };
    }
    case 'nao_da':
      return { tipo: 'selo', rotulo: 'Não dá para trazer', tom: 'espera', nota: motivoDeNaoDar(b.reason) };
    default:
      return null;
  }
}

/** O nome do botão de um post para quem usa leitor de tela: a ação e qual post. */
export const rotuloDoTrazer = (acao: string, nomeDoPost: string): string => `${acao}: ${nomeDoPost}`;

const plural = (n: number, um: string, varios: string) => (n === 1 ? um : varios);

/**
 * A faixa enquanto a fila anda (P48): "Trazendo 43 posts para Fotos", com o que já estava e o que não dá. Nula sem nada na
 * fila. `parou`: a tela deixou de olhar a fila (passou do tempo), e a faixa diz que ela continua sozinha.
 */
export function faixaDeTrazendo(b: NonNullable<InstagramMediaResponse['bring']>, parou = false): { titulo: string; texto: string } | null {
  if (!b.in_queue) return null;
  const titulo = `Trazendo ${inteiro(b.in_queue)} ${plural(b.in_queue, 'post', 'posts')} para Fotos`;
  const partes: string[] = [];
  if (b.already) partes.push(`${inteiro(b.already)} já ${plural(b.already, 'estava', 'estavam')} em Fotos`);
  if (b.not_possible) partes.push(`${inteiro(b.not_possible)} não dá`);
  const contas = partes.length ? ` ${partes.join(' e ')}.` : '';
  const quando = parou ? ' Continua sozinho: volte daqui a pouco para ver.' : ' Pode sair desta tela: eles chegam sozinhos.';
  return { titulo, texto: `Em segundo plano: cada um entra com a origem e o resultado do post.${contas}${quando}` };
}

/** Uma parte da nota das contas, com o começo em destaque (P48: "<b>3 dos 4 Reels não dá para trazer:</b> …"). */
export type ParteDaNota = { destaque: string; texto: string };

/** A nota das contas da aba (P48): os Reels com música, os vídeos que ainda não vêm e os posts que já estão em Fotos. */
export function notaDasContas(itens: readonly Pick<InstagramMedia, 'kind' | 'bring'>[]): ParteDaNota[] {
  const partes: ParteDaNota[] = [];
  const reels = itens.filter((p) => p.kind === 'reels').length;
  const musica = itens.filter((p) => p.bring?.status === 'nao_da' && p.bring.reason === 'musica').length;
  if (musica) {
    const quem = musica === reels ? (reels === 1 ? 'O Reels' : `Os ${inteiro(reels)} Reels`) : `${inteiro(musica)} dos ${inteiro(reels)} Reels`;
    partes.push({ destaque: `${quem} não dá para trazer:`, texto: 'a Meta não entrega o arquivo do vídeo com música licenciada.' });
  }
  const videos = itens.filter((p) => p.bring?.status === 'nao_da' && p.bring.reason === 'video').length;
  if (videos) {
    partes.push({
      destaque: `${inteiro(videos)} ${plural(videos, 'vídeo ficou de fora', 'vídeos ficaram de fora')}:`,
      texto: 'foram pedidos quando só as fotos vinham para Fotos. Envie o vídeo original em "Enviados por vocês".',
    });
  }
  const ja = itens.filter((p) => p.bring?.status === 'em_fotos' || p.bring?.status === 'ja_esta').length;
  if (ja) partes.push({ destaque: `${inteiro(ja)} ${plural(ja, 'post já está', 'posts já estão')} em Fotos`, texto: '(trazidos antes, ou o mesmo arquivo), e não entram de novo.' });
  return partes;
}

/** O que a tela anuncia depois de pedir (o worker traz em segundo plano). */
export function anuncioDoPedido(todos: boolean, naFila: number): string {
  if (!todos) return 'Na fila para Fotos: entra em alguns segundos, com a origem e o resultado do post.';
  if (!naFila) return 'Nenhum post novo para trazer.';
  return `${inteiro(naFila)} ${plural(naFila, 'post na fila', 'posts na fila')} para Fotos. Cada um entra com a origem e o resultado do post.`;
}

/** A recusa da rota em palavras (V59): a que pede a lista de agora (a situação mudou) e a que pede para tentar de novo. */
export function textoDaRecusa(code: string | undefined, detail: string): { texto: string; reler: boolean } {
  if (code === 'ja-em-fotos' || code === 'nao-da-para-trazer' || code === 'funcao-desligada' || code === 'sem-instagram' || code === 'duas-contas' || code === 'publicacao-nao-encontrada') {
    return { texto: `${detail} A lista foi atualizada.`, reler: true };
  }
  return { texto: detail, reler: false };
}

// ------------------------------------------------------------------ a foto trazida, na gaveta de Fotos

/**
 * A origem da foto trazida (P48: "Do Instagram: …"): o post e a data; no carrossel, a posição dela. Nula na enviada.
 */
export function textoDaOrigem(f: Pick<BrandPhoto, 'origin'>, agora: Date): string | null {
  const o = f.origin;
  if (!o) return null;
  const quando = quandoComHora(o.published_at, agora);
  if (o.kind === 'carrossel') return `Do Instagram: carrossel de ${quando}${o.items ? `, ${o.position}º de ${o.items} itens` : ''}`;
  return `Do Instagram: post de ${quando}`;
}
