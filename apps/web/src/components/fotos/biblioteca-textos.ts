import { BRAND_PHOTO_LIMITS as L, BRAND_PHOTO_QUALITY as Q, type BrandPhoto, type BrandPhotoUse } from '@liame/contracts';
import { inteiro, quandoComHora } from '@/lib/formato';

// A biblioteca de Fotos por código na tela (plano de conteúdo, PC3, parte 1; mockups/prototipo-raio-x-biblioteca.html,
// P48, estados `fotos`, `fotos-avisos`, `fotos-envio` e `fotos-gaveta`, aprovado em 28/11/2026; D-PC-36 e D-PC-37). Funções
// puras: o que `GET /v1/brand-photos` manda em `quality` e `usage` vira os selos do cartão, o filtro, a linha do uso, o
// aviso do envio e os blocos da gaveta. O servidor decide os avisos, o quase igual, o descanso e o "foi bem / foi mal"
// (só código, nenhuma IA); aqui só se escreve o que ele respondeu.

const AVISOS_DA_QUALIDADE = new Set(['escura', 'tremida', 'pequena']);
const umaCasa = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const duasCasas = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** A foto tem um aviso da qualidade (escura, tremida ou pequena), sem a correção da pessoa. */
export const temAvisoDeQualidade = (f: Pick<BrandPhoto, 'quality'>): boolean => Boolean(f.quality?.warnings.some((w) => AVISOS_DA_QUALIDADE.has(w)));
/** A foto tem uma quase igual em Fotos (sem as marcadas "não é igual"). */
export const temQuaseIgual = (f: Pick<BrandPhoto, 'quality'>): boolean => (f.quality?.similar.length ?? 0) > 0;
/** A foto descansa pela R4 (ela ou a quase igual saiu a menos de 21 dias). */
export const descansando = (f: Pick<BrandPhoto, 'usage'>, hoje: string): boolean => Boolean(f.usage?.rests_until && f.usage.rests_until > hoje);

// ------------------------------------------------------------------ o filtro (P48, estado 19)

export type FiltroDaBiblioteca = 'todas' | 'aviso' | 'quase' | 'descansando';

export const ROTULOS_DO_FILTRO: ReadonlyArray<[FiltroDaBiblioteca, string]> = [
  ['todas', 'Todas'],
  ['aviso', 'Com aviso'],
  ['quase', 'Quase iguais'],
  ['descansando', 'Descansando'],
];

export function daBiblioteca<T extends Pick<BrandPhoto, 'quality' | 'usage'>>(fotos: T[], filtro: FiltroDaBiblioteca, hoje: string): T[] {
  if (filtro === 'aviso') return fotos.filter(temAvisoDeQualidade);
  if (filtro === 'quase') return fotos.filter(temQuaseIgual);
  if (filtro === 'descansando') return fotos.filter((f) => descansando(f, hoje));
  return fotos;
}

/** Quantas de cada filtro (o número ao lado do rótulo). */
export function contagensDaBiblioteca(fotos: Pick<BrandPhoto, 'quality' | 'usage'>[], hoje: string): Record<FiltroDaBiblioteca, number> {
  return {
    todas: fotos.length,
    aviso: fotos.filter(temAvisoDeQualidade).length,
    quase: fotos.filter(temQuaseIgual).length,
    descansando: fotos.filter((f) => descansando(f, hoje)).length,
  };
}

// ------------------------------------------------------------------ o cartão (P48, estado 15)

export type SeloDaFoto = { tipo: 'aviso' | 'ok' | 'info'; icone: 'copy' | 'alert' | 'trend-up' | 'trend-down'; texto: string };

/**
 * Os selos do cartão: "Foi bem" ou "Foi mal" e os avisos (a quase igual, escura, tremida). O aviso de pequena para o
 * Instagram já é a linha que o cartão de Fotos tem.
 */
export function selosDaFoto(f: Pick<BrandPhoto, 'quality' | 'usage'>): SeloDaFoto[] {
  const s: SeloDaFoto[] = [];
  if (f.usage?.verdict === 'bem') s.push({ tipo: 'ok', icone: 'trend-up', texto: 'Foi bem' });
  if (f.usage?.verdict === 'mal') s.push({ tipo: 'info', icone: 'trend-down', texto: 'Foi mal' });
  const w = f.quality?.warnings ?? [];
  if (w.includes('quase_igual')) s.push({ tipo: 'aviso', icone: 'copy', texto: 'Quase igual a outra' });
  if (w.includes('escura')) s.push({ tipo: 'aviso', icone: 'alert', texto: 'Escura' });
  if (w.includes('tremida')) s.push({ tipo: 'aviso', icone: 'alert', texto: 'Tremida' });
  return s;
}

/** O que o cartão mostra da biblioteca, para o nome do cartão no leitor de tela (o nome do botão cobre o que está dentro). */
export function rotuloDaBiblioteca(f: Pick<BrandPhoto, 'quality' | 'usage'>, hoje: string, agora: Date): string {
  const partes = selosDaFoto(f).map((s) => s.texto.toLowerCase());
  const uso = linhaDoUso(f, hoje, agora);
  if (uso) partes.push(uso.toLowerCase());
  return partes.length ? `, ${partes.join(', ')}` : '';
}

/** A foto marcada "está boa" fica sem o aviso de pequena: a correção da pessoa vence (sem a análise, vale o do servidor). */
export const mostraPequena = (f: Pick<BrandPhoto, 'quality' | 'narrow_for_instagram'>): boolean => f.narrow_for_instagram && (!f.quality || f.quality.warnings.includes('pequena'));

/** "17/12" de "2026-12-17" (o dia que o servidor manda, no fuso da loja). */
export function diaCurto(dia: string): string {
  const [, m, d] = dia.split('-');
  return `${d}/${m}`;
}

/** Quantos dias de `hoje` até `dia` (os dois em AAAA-MM-DD, no fuso da loja). */
export function diasAte(hoje: string, dia: string): number {
  return Math.round((Date.parse(`${dia}T12:00:00Z`) - Date.parse(`${hoje}T12:00:00Z`)) / 86_400_000);
}

/** A linha do uso no cartão (P48): "Nunca usada", "Usada 3× · a última em 26/11 · volta em 17/12" ou com a quase igual. */
export function linhaDoUso(f: Pick<BrandPhoto, 'usage'>, hoje: string, agora: Date): string | null {
  const u = f.usage;
  if (!u) return null;
  const volta = u.rests_until && u.rests_until > hoje ? u.rests_until : null;
  if (!u.total) return volta ? `Nunca usada · descansa com a quase igual até ${diaCurto(volta)}` : 'Nunca usada';
  const ultimo = u.items[0]!;
  const quando = ultimo.status === 'agendado' ? `agendada para ${quandoComHora(ultimo.at, agora)}` : `a última em ${quandoComHora(ultimo.at, agora).split(',')[0]}`;
  return `Usada ${u.total}× · ${quando}${volta ? ` · volta em ${diaCurto(volta)}` : ''}`;
}

// ------------------------------------------------------------------ o envio (P48, estado 23)

export const SUBTITULO_DO_ENVIO = 'A luz, a nitidez e a foto quase igual são conferidas no servidor do Liame em até 1 minuto depois de a foto entrar, sem IA.';
export const CONFERINDO_A_FOTO = 'Entrou. Conferindo a luz, a nitidez e se há uma quase igual…';
/** Quanto tempo a lista do envio espera a conferência (a fila do worker é olhada de 15 em 15 segundos). */
export const ESPERA_DA_CONFERENCIA_MS = 3 * 60_000;
/** A conferência que passou do tempo: a lista para de esperar, e o resultado aparece na grade quando sair. */
export const CONFERENCIA_DEMOROU = 'Entrou. A conferência da luz e da nitidez aparece na grade quando sair.';

/** O nome de uma foto para os avisos ("quase igual a …"): o que aparece nela ou o produto. */
export function nomeDaFoto(f: Pick<BrandPhoto, 'description' | 'product'> | undefined): string {
  if (!f) return 'outra foto de Fotos';
  return f.description.trim() || f.product || 'Sem produto';
}

/**
 * O que a lista do envio diz depois da análise: os avisos em palavras, com a outra foto pelo nome ("quase igual a
 * Smash de lado"). Sem aviso, "Entrou."; nulo enquanto confere.
 */
export function textoDoEnvioAnalisado(f: Pick<BrandPhoto, 'quality' | 'narrow_for_instagram'>, nomeDa: (id: string) => string): { fase: 'ok' | 'aviso'; texto: string } | null {
  const q = f.quality;
  if (!q || q.status === 'analisando') return null;
  if (q.status === 'falhou') return { fase: 'ok', texto: 'Entrou. Não deu para conferir a luz e a nitidez desta foto.' };
  if (q.status !== 'pronta') return { fase: 'ok', texto: 'Entrou.' };
  const partes: string[] = [];
  if (q.warnings.includes('escura')) partes.push('está escura');
  if (q.warnings.includes('tremida')) partes.push('está tremida');
  if (q.warnings.includes('pequena')) partes.push(`tem menos de ${inteiro(L.instagramWidth)} px de largura (no Instagram, pode sair sem nitidez)`);
  const outra = q.similar[0];
  if (outra) partes.push(`é quase igual a "${nomeDa(outra.id)}" (as duas descansam juntas)`);
  if (!partes.length) return { fase: 'ok', texto: 'Entrou. A luz e a nitidez estão boas.' };
  return { fase: 'aviso', texto: `Entrou, mas ${juntar(partes)}.` };
}

function juntar(partes: string[]): string {
  if (partes.length <= 1) return partes.join('');
  return `${partes.slice(0, -1).join(', ')} e ${partes.at(-1)}`;
}

// ------------------------------------------------------------------ a gaveta (P48, estado 20)

/** A situação da análise, quando ela não está pronta. */
export function situacaoDaAnalise(f: Pick<BrandPhoto, 'quality' | 'kind'>): string | null {
  const s = f.quality?.status;
  if (s === 'analisando') return 'Conferindo a luz, a nitidez e se há uma quase igual. Sai em até 1 minuto.';
  if (s === 'sem_capa') return 'A análise do vídeo é a da capa: ela sai quando a capa chegar.';
  if (s === 'falhou') return 'Não deu para conferir esta foto. Ela continua em Fotos e pode ir a um post.';
  return null;
}

/** A luz em palavras: "Escura" ou "Boa", com os números no Pro. */
export function textoDaLuz(f: Pick<BrandPhoto, 'quality'>, pro: boolean): string {
  const q = f.quality;
  if (!q || q.light_mean === null || q.light_high === null) return 'Ainda não conferida';
  const escura = q.warnings.includes('escura') || q.light_high < Q.lightHighMin;
  const base = escura ? 'Escura' : 'Boa';
  return pro ? `${base} · média ${umaCasa.format(q.light_mean)} de 100; a parte mais clara, ${umaCasa.format(q.light_high)} (o mínimo é ${Q.lightHighMin})` : base;
}

/** A nitidez em palavras: "Tremida" ou "Boa", com o número no Pro; o vídeo não tem. */
export function textoDaNitidez(f: Pick<BrandPhoto, 'quality' | 'kind'>, pro: boolean): string {
  const q = f.quality;
  if (f.kind === 'video') return 'Não é medida no vídeo (o quadro da capa tem o movimento do vídeo)';
  if (!q || q.status !== 'pronta') return 'Ainda não conferida';
  if (q.sharpness === null) return 'Sem bordas para medir';
  const base = q.sharpness < Q.sharpnessMin ? 'Tremida' : 'Boa';
  return pro ? `${base} · ${duasCasas.format(q.sharpness)} (o mínimo é ${duasCasas.format(Q.sharpnessMin)})` : base;
}

/** O tamanho, como o Instagram mostra (ERR-152: pela largura). */
export function textoDoTamanho(f: Pick<BrandPhoto, 'width' | 'height' | 'narrow_for_instagram' | 'kind'>): string {
  const medidas = `${inteiro(f.width)} × ${inteiro(f.height)} px`;
  if (f.kind === 'video') return medidas;
  return `${medidas} · ${f.narrow_for_instagram ? 'menos' : 'mais'} que os ${inteiro(L.instagramWidth)} px de largura do Instagram`;
}

/** O texto da faixa de cada aviso da qualidade. */
export function textoDoAviso(aviso: 'escura' | 'tremida' | 'pequena', f: Pick<BrandPhoto, 'quality'>): { titulo: string; texto: string } {
  const q = f.quality;
  if (aviso === 'escura') {
    const clara = q?.light_high;
    return {
      titulo: 'A foto está escura',
      texto: `${clara !== null && clara !== undefined ? `A parte mais clara dela chega a ${umaCasa.format(clara)} de 100, e o mínimo é ${Q.lightHighMin}.` : 'A luz ficou abaixo do mínimo.'} No celular, o produto pode sumir.`,
    };
  }
  if (aviso === 'tremida') return { titulo: 'A foto está tremida', texto: 'A nitidez ficou abaixo do mínimo: no celular, a foto pode sair borrada.' };
  return { titulo: 'A foto é pequena para o Instagram', texto: `Tem menos de ${inteiro(L.instagramWidth)} px de largura: no Instagram, pode sair sem nitidez.` };
}

/** Onde saiu: "Post no Instagram e na Página", "Carrossel no Instagram", "Story no Instagram" ou "Num vídeo montado pelo Liame". */
export function ondeSaiu(u: Pick<BrandPhotoUse, 'kind' | 'channels'>): string {
  if (u.kind === 'video_montado') return 'Num vídeo montado pelo Liame';
  // A foto trazida do Instagram (PC3, parte 3; D-PC-38): o post de onde ela veio é o primeiro uso.
  if (u.kind === 'origem_post') return 'Post no Instagram, de onde ela veio';
  if (u.kind === 'origem_carrossel') return 'Carrossel no Instagram, de onde ela veio';
  const tipo = u.kind === 'carrossel' ? 'Carrossel' : u.kind === 'story' ? 'Story' : u.kind === 'reels' ? 'Reels' : 'Post';
  const canais = u.channels.map((c) => (c === 'instagram' ? 'no Instagram' : c === 'facebook' ? 'na Página' : c));
  return canais.length ? `${tipo} ${juntar(canais)}` : tipo;
}

/** O descanso da R4 em palavras (a foto ou a quase igual dela saiu a menos de 21 dias). */
export function textoDoDescanso(f: Pick<BrandPhoto, 'usage'>, hoje: string, nomeDa: (id: string) => string): string | null {
  const u = f.usage;
  if (!u?.rests_until || u.rests_until <= hoje) return null;
  const faltam = diasAte(hoje, u.rests_until);
  const quem = u.rests_because_of ? ` da quase igual "${nomeDa(u.rests_because_of)}"` : '';
  // A que foi mal não volta sozinha depois do descanso (PC3, parte 2; §6.1): só a pessoa a escolhe.
  const depois = foiMalNoPlano(f)
    ? 'Depois, como foi mal, o plano também não a escolhe sozinho; você pode escolher.'
    : u.verdict === 'bem'
      ? 'Como foi bem, ela pode voltar a um post depois.'
      : 'Depois, ela pode voltar a um post.';
  return `Descansa até ${diaCurto(u.rests_until)} (${faltam === 1 ? 'falta 1 dia' : `faltam ${faltam} dias`}): ${Q.restDays} dias depois do último uso${quem}. O plano de conteúdo não usa antes. ${depois}`;
}

// ------------------------------------------------------------------ a escolha do plano (PC3, parte 2; D-PC-37)

/** O texto do P48 na gaveta (a escura e a tremida): a escolha automática deixa a foto de lado, e a pessoa pode escolher. */
export const PLANO_NAO_ESCOLHE = 'O plano não escolhe esta foto sozinho; você pode escolher.';

/** A escolha automática do plano deixa a foto de lado por um aviso da qualidade em aberto (o servidor decide: `left_out`). */
export const avisoDeixaDeLado = (f: Pick<BrandPhoto, 'usage'>): boolean => Boolean(f.usage?.left_out?.includes('aviso'));
/** ... ou porque ela foi mal. */
export const foiMalNoPlano = (f: Pick<BrandPhoto, 'usage'>): boolean => Boolean(f.usage?.left_out?.includes('foi_mal'));

/**
 * Por que o plano não escolhe a mídia sozinho, numa frase (na gaveta "Escolher de Fotos" de "A produzir", ao escolher):
 * "O plano não escolhe esta foto sozinho (está escura); você pode escolher." Nulo quando o plano pode escolher.
 */
export function textoDeLado(f: Pick<BrandPhoto, 'usage' | 'quality' | 'kind'>): string | null {
  const porque: string[] = [];
  if (avisoDeixaDeLado(f)) {
    const w = f.quality?.warnings ?? [];
    if (w.includes('escura')) porque.push('está escura');
    if (w.includes('tremida')) porque.push('está tremida');
    if (w.includes('pequena')) porque.push('é pequena para o Instagram');
  }
  if (foiMalNoPlano(f)) porque.push('foi mal na última vez');
  if (!porque.length && !avisoDeixaDeLado(f)) return null;
  const midia = f.kind === 'video' ? 'este vídeo' : 'esta foto';
  return `O plano não escolhe ${midia} sozinho${porque.length ? ` (${juntar(porque)})` : ''}; você pode escolher.`;
}

/**
 * "Foi bem" e "foi mal" em palavras (a regra do servidor: a última medida decidida, acima ou abaixo da conta). Quando ela
 * é a do post do Instagram de onde a foto foi trazida (o primeiro uso, PC3, parte 3), a frase diz isso.
 */
export function textoDoVeredito(veredito: string | null | undefined, daOrigem = false): string | null {
  const onde = daOrigem ? 'no post do Instagram de onde ela veio' : 'num post do plano de conteúdo';
  if (veredito === 'bem') return `Foi bem: a última vez que saiu ${onde}, ficou acima da conta.`;
  if (veredito === 'mal') return `Foi mal: a última vez que saiu ${onde}, ficou abaixo da conta.`;
  return null;
}

/** A última medida decidida (acima, na média ou abaixo) da foto é a do post de origem (PC3, parte 3; os usos vêm do mais novo). */
export function vereditoDaOrigem(f: Pick<BrandPhoto, 'usage'>): boolean {
  const decidida = f.usage?.items.find((u) => u.result === 'acima' || u.result === 'abaixo' || u.result === 'na_media');
  return Boolean(decidida && (decidida.kind === 'origem_post' || decidida.kind === 'origem_carrossel'));
}
