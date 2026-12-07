import { CONTENT_PLAN_REFERENCE_MAX, type ContentPlanNiche, type ContentPlanNichePattern, type ContentPlanReferenceAccount, INSTAGRAM_HANDLE_MAX } from '@liame/contracts';
import type { Problema } from '@/lib/api';
import { inteiro, quandoComHora } from '@/lib/formato';

// As contas de referência do pedido do plano e o padrão do nicho (PC16, parte 1; P51; D-PC-68): a conferência da gaveta
// (a mesma regra do servidor, `apps/server/src/conteudo/padrao-do-nicho.ts`, para a tela avisar antes; o servidor confere
// de novo e cada recusa dele volta à conta certa), a linha do andamento e o bloco "O padrão do nicho" no resumo do plano.
// O que a tela diz é o que acontece hoje: o Liame lê os números públicos das contas pelo Business Discovery da Meta; o
// Pesquisador ainda não os usa (a parte 2), e o plano é montado sem esperar a leitura.

/** O máximo de contas num pedido (o mesmo do servidor). */
export const MAXIMO_DE_CONTAS = CONTENT_PLAN_REFERENCE_MAX;

export const ERRO_SEM_NOME = 'Escreva o @ da conta.';
export const ERRO_DO_FORMATO = 'Use o @ da conta do Instagram, sem espaços: letras, números, ponto e sublinhado, até 30.';
export const ERRO_REPETIDA = 'Essa conta já está na lista.';

/** Letras minúsculas, números, ponto e sublinhado (conferidas uma a uma, como no servidor). */
function letraDoNome(c: string): boolean {
  return (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c === '.' || c === '_';
}

/** O @ como a pessoa escreveu, normalizado como o servidor guarda: sem espaços, sem o "@" da frente e em minúsculas. */
export function normalizarConta(bruta: string): string {
  let sem = '';
  for (const c of bruta) {
    if (c.trim() === '') continue;
    sem += c;
  }
  while (sem.startsWith('@')) sem = sem.slice(1);
  return sem.toLowerCase();
}

/** A conta escrita, conferida antes de entrar na lista: a normalizada, ou o erro do campo. */
export function conferirContaNova(bruta: string, lista: readonly string[]): { conta: string } | { erro: string } {
  const conta = normalizarConta(bruta);
  if (conta === '') return { erro: ERRO_SEM_NOME };
  if (conta.length > INSTAGRAM_HANDLE_MAX) return { erro: ERRO_DO_FORMATO };
  for (const c of conta) if (!letraDoNome(c)) return { erro: ERRO_DO_FORMATO };
  if (lista.includes(conta)) return { erro: ERRO_REPETIDA };
  return { conta };
}

/** "2 de 5." e, cheia, "5 de 5: o máximo." */
export function contagemDasContas(n: number): string {
  return `${n} de ${MAXIMO_DE_CONTAS}${n >= MAXIMO_DE_CONTAS ? ': o máximo' : ''}.`;
}

/**
 * As contas do pedido de agora: as do "Pedir de novo" (o plano que falhou), senão as do último pedido (o próximo começa
 * delas), sempre normalizadas, sem repetir e no máximo 5.
 */
export function contasIniciais(base: { reference_accounts?: string[] } | null, ultimo: { reference_accounts?: string[] } | null): string[] {
  const fonte = base ? (base.reference_accounts ?? []) : (ultimo?.reference_accounts ?? []);
  const lista: string[] = [];
  for (const bruta of fonte) {
    const r = conferirContaNova(bruta, lista);
    if ('conta' in r && lista.length < MAXIMO_DE_CONTAS) lista.push(r.conta);
  }
  return lista;
}

/** As recusas do servidor nas contas: a do campo inteiro (o máximo, a função desligada) e a de cada conta, pela posição. */
export type ErrosDasContas = { campo: string | null; porConta: Record<number, string> };

/**
 * A recusa do pedido que é das contas: o 422 `contas-de-referencia` (cada conta pelo caminho `reference_accounts.<i>`, na
 * ordem do que foi enviado; o máximo no campo inteiro) e o 409 `funcao-desligada` no caminho `reference_accounts`. Outra
 * recusa: nula (vai para a regra de sempre do pedido).
 */
export function errosDasContas(p: Problema): ErrosDasContas | null {
  const dasContas = (p.errors ?? []).filter((e) => e.path === 'reference_accounts' || e.path.startsWith('reference_accounts.'));
  if (p.code !== 'contas-de-referencia' && !(p.code === 'funcao-desligada' && dasContas.length > 0)) return null;
  const erros: ErrosDasContas = { campo: null, porConta: {} };
  for (const e of dasContas) {
    const i = e.path === 'reference_accounts' ? NaN : Number(e.path.slice('reference_accounts.'.length));
    if (Number.isInteger(i) && i >= 0) erros.porConta[i] = e.message;
    else erros.campo = e.message;
  }
  if (!erros.campo && Object.keys(erros.porConta).length === 0) erros.campo = p.detail ?? p.title;
  return erros;
}

// ------------------------------------------------------------------ o andamento e o padrão

const PROBLEMAS = new Set(['nao_encontrada', 'sem_permissao', 'erro']);
const NA_FILA = new Set(['na_fila', 'limite']);

/**
 * A linha do andamento da leitura: "As 3 contas de referência: 1 lida, 1 na fila e 1 com problema." Sem a situação (ainda
 * sem o detalhe), só quantas são. O Estrategista não espera a leitura nem usa os números (D-PC-68, a parte 1).
 */
export function andamentoDasContas(contas: readonly string[], nicho: ContentPlanNiche | null | undefined): string {
  const n = contas.length;
  const quem = n === 1 ? 'A conta de referência' : `As ${n} contas de referência`;
  if (!nicho || nicho.accounts.length === 0) return `${quem}: o Liame lê os números públicos ${n === 1 ? 'dela' : 'delas'} pela Meta. O Estrategista não espera essa leitura.`;
  const lidas = nicho.accounts.filter((c) => c.status === 'lida').length;
  const fila = nicho.accounts.filter((c) => NA_FILA.has(c.status)).length;
  const problema = nicho.accounts.filter((c) => PROBLEMAS.has(c.status)).length;
  const partes: string[] = [];
  if (lidas) partes.push(`${lidas} ${lidas === 1 ? 'lida' : 'lidas'}`);
  if (fila) partes.push(`${fila} na fila`);
  if (problema) partes.push(`${problema} com problema`);
  const outras = nicho.accounts.length - lidas - fila - problema;
  if (outras > 0) partes.push(`${outras} em outra situação`);
  const lista = partes.length > 1 ? `${partes.slice(0, -1).join(', ')} e ${partes.at(-1)}` : (partes[0] ?? '');
  return `${quem}: ${lista}. O Estrategista não espera essa leitura${problema ? '; o que fazer com cada uma está no resumo do plano' : ''}.`;
}

/** A situação de cada conta, em palavras, e o que fazer (a situação nova que o servidor venha a ter, pelo código). */
export function situacaoDaConta(c: Pick<ContentPlanReferenceAccount, 'status' | 'meta_code'>): { nome: string; tipo: 'ok' | 'espera' | 'problema'; oQueFazer: string | null } {
  switch (c.status) {
    case 'lida':
      return { nome: 'Lida', tipo: 'ok', oQueFazer: null };
    case 'na_fila':
      return { nome: 'Na fila', tipo: 'espera', oQueFazer: 'O Liame lê em alguns minutos.' };
    case 'limite':
      return { nome: 'Esperando a Meta', tipo: 'espera', oQueFazer: 'A Meta pediu uma pausa nas leituras; o Liame tenta de novo sozinho.' };
    case 'nao_encontrada':
      return {
        nome: 'Não encontrada',
        tipo: 'problema',
        oQueFazer: 'A Meta não devolveu a conta: ela não é profissional (comercial ou de criador) ou tem restrição de idade. Tire a conta ou troque por outra no próximo pedido.',
      };
    case 'sem_permissao':
      return {
        nome: 'Sem permissão',
        tipo: 'problema',
        oQueFazer: 'A conexão com a Meta não deixa ler outras contas (ou o Instagram da marca não está conectado). Conecte a Meta de novo em Contas conectadas e peça o próximo plano.',
      };
    case 'erro':
      return {
        nome: 'Não deu para ler',
        tipo: 'problema',
        oQueFazer: `A Meta recusou a leitura${c.meta_code ? ` (código ${c.meta_code})` : ''}. Confira o @; se estiver certo, a conta pode não ser profissional: tire ou troque por outra no próximo pedido.`,
      };
    default:
      return { nome: `Situação "${c.status}"`, tipo: 'espera', oQueFazer: null };
  }
}

const FORMATO_EM_PALAVRAS: Record<string, [string, string]> = {
  reels: ['Reels', 'Reels'],
  carrossel: ['carrossel', 'carrosséis'],
  foto: ['foto', 'fotos'],
  video: ['vídeo do feed', 'vídeos do feed'],
};
const nomeDoFormato = (f: string, plural = false): string => FORMATO_EM_PALAVRAS[f]?.[plural ? 1 : 0] ?? f;
const umaCasa = (n: number): string => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const pct = (fatia: number): string => `${Math.round(fatia * 100)}%`;
const posts = (n: number): string => `${inteiro(n)} ${n === 1 ? 'post' : 'posts'}`;

/** A fonte do padrão, com a data da leitura mais nova e o que é verdade hoje (o Pesquisador ainda não usa). */
export function fonteDoNicho(nicho: Pick<ContentPlanNiche, 'source' | 'read_at' | 'used_by_strategist'>, agora = new Date()): string {
  const fonte = nicho.source === 'business_discovery' ? 'Business Discovery da Meta' : nicho.source;
  const quando = nicho.read_at ? `, lido ${quandoComHora(nicho.read_at, agora)}` : ', ainda sem leitura';
  const uso = nicho.used_by_strategist
    ? 'O Estrategista usou estes números no plano.'
    : 'O Liame leu só os números públicos das contas; o Estrategista não usou estes números neste plano (o Pesquisador ainda não os lê).';
  return `${fonte}${quando}. ${uso}`;
}

/** As linhas do padrão, na ordem do bloco: [rótulo, valor]. As medianas trazem de quantos posts saíram. */
export function linhasDoPadrao(p: ContentPlanNichePattern): Array<[string, string]> {
  const linhas: Array<[string, string]> = [];
  linhas.push(['Posts no período', `${posts(p.posts)} nos últimos ${inteiro(p.window_days)} dias`]);
  if (p.posts === 0) return linhas;
  linhas.push(['Formatos', p.formats.map((f) => `${nomeDoFormato(f.format, f.posts !== 1)} ${pct(f.share)} (${inteiro(f.posts)})`).join(', ')]);
  linhas.push(['Posts por semana', `${umaCasa(p.per_week)} por conta, em média`]);
  if (p.hours.length) linhas.push(['Horários (no fuso da loja)', p.hours.map((h) => `${h.from}h–${h.to}h: ${pct(h.share)}`).join(', ')]);
  const medianas = (qual: 'comments' | 'views' | 'likes') =>
    p.formats
      .filter((f) => f[qual].median !== null)
      .map((f) => `${nomeDoFormato(f.format, true)} ${umaCasa(f[qual].median!)} (de ${posts(f[qual].posts)})`)
      .join(', ');
  const comentarios = medianas('comments');
  if (comentarios) linhas.push(['Comentários por post (mediana)', comentarios]);
  const visualizacoes = medianas('views');
  if (visualizacoes) linhas.push(['Visualizações por post (mediana)', visualizacoes]);
  // A curtida só quando a Meta manda (a conta que esconde não entra na conta).
  const curtidas = medianas('likes');
  if (curtidas) linhas.push(['Curtidas por post (mediana)', curtidas]);
  if (p.hashtags.length) linhas.push(['Hashtags mais usadas', p.hashtags.map((h) => `#${h.tag} (${inteiro(h.posts)})`).join(', ')]);
  return linhas;
}

/** A linha de cada conta lida: os seguidores e os posts públicos; a do padrão dela, os posts no período. */
export function numerosDaConta(c: Pick<ContentPlanReferenceAccount, 'followers_count' | 'media_count' | 'pattern'>): string | null {
  const partes: string[] = [];
  if (c.followers_count !== null) partes.push(`${inteiro(c.followers_count)} ${c.followers_count === 1 ? 'seguidor' : 'seguidores'}`);
  if (c.pattern) partes.push(`${posts(c.pattern.posts)} em ${inteiro(c.pattern.window_days)} dias`);
  return partes.length ? partes.join(' · ') : null;
}
