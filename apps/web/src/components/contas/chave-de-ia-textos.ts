import { AI_KEY_LIMIT_MAX_USD, type AiCredential, type AiCredentialProvider, type AiCredentialsResponse, type AiKeyProvider } from '@liame/contracts';
import { usdDeMicros } from '@/components/equipe/textos';
import type { NomeIcone } from '@/components/ui/icone';
import { quandoComHora } from '@/lib/formato';

// A chave de IA da empresa (A7, W15f; protótipo P52 aprovado em 07/12/2026, com as duas mudanças aceitas: a confirmação
// conferida antes de a chave ir ao provedor e o formato da chave). Os textos do cartão em Contas conectadas, da gaveta
// "Informar a chave", do teto e das faixas, em funções puras: os testes do web conferem. A chave nunca chega à tela: só
// os 4 últimos caracteres, e só ao Dono. Tudo o que aqui fala de dados e de responsabilidade diz o mesmo que a Política
// 7.21, os Termos 6.6 e o Contrato de operador 6.4.

export interface Provedor {
  /** O nome na linha do cartão. */
  nome: string;
  /** "a Anthropic", "o Google", "a OpenAI". */
  o: string;
  /** "na Anthropic", "no Google", "na OpenAI". */
  na: string;
  /** "da Anthropic", "do Google", "da OpenAI". */
  da: string;
  icone: NomeIcone;
  faz: string;
  /** O que passa a ir pela conta da empresa. */
  oQueVai: string;
  /** Como a chave é conferida, sem gerar conteúdo (base-conhecimento §10.3). */
  conferir: string;
  /** "Onde pegar a chave": os passos no provedor. */
  ajuda: string[];
  ajudaUrl: string;
  ajudaRot: string;
  /** Sem a chave da empresa, como fica. */
  semChave: string;
  /** A linha em avaliação (o Google e a OpenAI, até a avaliação dos modelos de imagem e vídeo). */
  emAvaliacao: string;
  /** O que a pessoa confere quando o provedor recusa a chave. */
  confiraNaRecusa: string;
}

export const PROVEDORES: Record<AiKeyProvider, Provedor> = {
  anthropic: {
    nome: 'Anthropic',
    o: 'a Anthropic',
    na: 'na Anthropic',
    da: 'da Anthropic',
    icone: 'sparkles',
    faz: 'Escrever, conversar, analisar e enxergar as fotos',
    oQueVai: 'o texto da IA (escrever, conversar, analisar e enxergar as fotos)',
    conferir: 'Conferir conta os tokens de uma frase curta em cada modelo: não gera conteúdo e é grátis na Anthropic.',
    ajuda: [
      'No Console da Anthropic, abra um workspace da empresa (ou crie um só para o Liame).',
      'Crie a chave nesse workspace, de preferência sem validade: a chave vencida é recusada, e a IA para.',
      'Se quiser, ponha um limite de gasto no workspace. Ele vale junto com o teto que você define aqui.',
      'Copie a chave inteira (começa com sk-ant-) e cole abaixo.',
    ],
    ajudaUrl: 'https://platform.claude.com/docs/en/manage-claude/api-keys',
    ajudaRot: 'Como criar a chave (página da Anthropic)',
    semChave: 'Sem a chave da empresa, o texto da IA vai pela chave do Liame, dentro da franquia do plano.',
    emAvaliacao: '',
    confiraNaRecusa: 'Confira se copiou a chave inteira e se ela foi criada dentro de um workspace.',
  },
  google: {
    nome: 'Google (Gemini API)',
    o: 'o Google',
    na: 'no Google',
    da: 'do Google',
    icone: 'video',
    faz: 'Criar imagem e vídeo do zero',
    oQueVai: 'criar imagem e vídeo do zero',
    conferir: 'Conferir lista os modelos da conta: não gera conteúdo.',
    ajuda: [
      'No Google AI Studio, use um projeto com faturamento ativo (o nível pago). No gratuito, o Google usa os dados para melhorar os produtos dele.',
      'Crie a chave restrita à "Gemini API only": desde 28/05/2026, o Google recusa a chave sem restrição.',
      'Ponha crédito no projeto. Com o crédito pré-pago em zero, todas as chaves da conta de faturamento param.',
      'Copie a chave e cole abaixo.',
    ],
    ajudaUrl: 'https://aistudio.google.com/docs/api-key',
    ajudaRot: 'Como criar a chave (página do Google)',
    semChave: 'Sem a chave da empresa, a imagem sem produto vai pelo DMS Graph, na franquia, e o vídeo do zero não existe.',
    emAvaliacao:
      'Criar imagem e vídeo do zero entra depois da avaliação dos modelos de imagem e vídeo. Até lá, a imagem sem produto segue pelo DMS Graph, na franquia.',
    confiraNaRecusa: 'Confira se copiou a chave inteira e se ela é restrita à Gemini API.',
  },
  openai: {
    nome: 'OpenAI',
    o: 'a OpenAI',
    na: 'na OpenAI',
    da: 'da OpenAI',
    icone: 'image',
    faz: 'Criar imagem do zero',
    oQueVai: 'criar imagem do zero',
    conferir: 'Conferir lista os modelos da conta: não gera conteúdo.',
    ajuda: ['Na plataforma da OpenAI, crie a chave num projeto da empresa.', 'Se quiser, ponha um limite de gasto no projeto.', 'Copie a chave e cole abaixo.'],
    ajudaUrl: 'https://developers.openai.com/api/reference/overview',
    ajudaRot: 'Como a chave funciona (página da OpenAI)',
    semChave: 'Sem a chave da empresa, a imagem sem produto vai pelo DMS Graph, na franquia.',
    emAvaliacao: 'Criar imagem do zero entra depois da avaliação dos modelos de imagem. Até lá, a imagem sem produto segue pelo DMS Graph, na franquia.',
    confiraNaRecusa: 'Confira se copiou a chave inteira.',
  },
};

/** A frase do cofre (P52), a mesma da Política 7.21: a chave nunca volta. */
export const FRASE_DO_COFRE = 'Fica no cofre do Liame. Depois de guardada, ninguém a vê de novo, nem você: só os 4 últimos caracteres.';

/**
 * A confirmação vem antes de a chave ir ao provedor (mudança aceita no P52, 08/12/2026; Termos 6.6 e Política 7.21): o
 * código do app vale uma vez, então a chave recusada pede um código novo.
 */
export const FRASE_DA_CONFIRMACAO =
  'O Liame confere primeiro que é você (a chave de acesso ou o código do app) e só depois manda a chave ao provedor. Se o provedor recusar a chave, o código já foi usado: digite o próximo código do app.';

/** O formato da chave (mudança aceita no P52; o mesmo `ChaveColada` do contrato). */
export const FRASE_DO_FORMATO = 'A chave tem de 20 a 300 caracteres: só letras, números, hífen e sublinhado.';

export type Situacao = { rotulo: string; classe: string };

/** O selo da linha: Conferida, Caiu (sem crédito ou recusada), Em avaliação ou Sem chave. */
export function situacaoDa(p: AiCredentialProvider): Situacao {
  const c = p.credential;
  if (!c) return p.available ? { rotulo: 'Sem chave', classe: 'st--espera' } : { rotulo: 'Em avaliação', classe: 'st--espera' };
  if (c.status === 'conferida') return { rotulo: 'Conferida', classe: 'st--concluido' };
  if (c.status === 'sem_credito') return { rotulo: 'Caiu: sem crédito', classe: 'st--perigo' };
  return { rotulo: 'Caiu: recusada', classe: 'st--perigo' };
}

export function caiu(c: AiCredential | null): boolean {
  return c !== null && c.status !== 'conferida';
}

/** "US$ 50,00" de micros em texto. */
export function dolares(micros: string): string {
  return usdDeMicros(micros);
}

/** "termina em 7Qx2", só com os 4 últimos caracteres (que só o Dono recebe). */
export function finalDa(c: AiCredential): string | null {
  return c.key_last4 ? `termina em ${c.key_last4}` : null;
}

/** "Se a chave cair": o que a reserva faz (D-A7-114; só a Anthropic). */
export function fraseDaReserva(c: AiCredential): string {
  return c.liame_fallback
    ? 'O texto vai pela chave do Liame, dentro da franquia do plano, com um aviso a cada queda.'
    : 'A IA espera e você recebe um aviso; nada passa para a chave do Liame.';
}

export const TEXTO_PARA_LIGAR_A_RESERVA = 'Se a sua chave cair, o texto passa a contar na franquia do plano, com um aviso a cada queda.';

/** O subtítulo do cartão: quem cuida (o Dono) e o que a chave faz. */
export function subtituloDoCartao(podeCuidar: boolean): string {
  return podeCuidar
    ? 'Use a conta da empresa num provedor de IA. O que é desse provedor passa a ir pela conta da empresa, e a fatura é dele. Sem chave, a IA usa a do Liame, dentro da franquia do plano.'
    : 'A empresa pode usar a própria conta num provedor de IA. Quem cuida da chave de IA é o Dono da empresa.';
}

export interface FaixaDaChave {
  chave: string;
  tipo: 'acao' | 'atencao' | 'perigo';
  icone: NomeIcone;
  titulo: string;
  texto: string;
}

/**
 * A faixa da chave que caiu (W15e; P52 "sem-credito", "caiu-equipe", "caiu-reserva" e "caiu-gestor"): nada passa calado
 * para a chave do Liame. O Dono vê o motivo; quem não cuida da chave sabe só que a IA espera e quem resolve.
 */
export function faixasDaQueda(r: AiCredentialsResponse, onde: 'contas' | 'equipe', agora: Date): FaixaDaChave[] {
  if (!r.enabled) return [];
  const faixas: FaixaDaChave[] = [];
  for (const p of r.providers) {
    const c = p.credential;
    if (!c || !caiu(c)) continue;
    const prov = PROVEDORES[p.provider];
    const reserva = p.provider === 'anthropic' && c.liame_fallback;
    const desde = c.failed_at ? `Desde ${quandoComHora(c.failed_at, agora)}. ` : '';
    if (!r.can_manage) {
      faixas.push({
        chave: `caiu-${p.provider}`,
        tipo: reserva ? 'atencao' : 'perigo',
        icone: reserva ? 'alert' : 'pause',
        titulo: reserva ? 'A chave de IA da empresa caiu, e o texto está indo pela chave do Liame' : 'A IA está esperando: a chave de IA da empresa caiu',
        texto: 'Quem cuida da chave é o Dono da empresa, e ele já recebeu o aviso. As telas, os números e as aprovações seguem funcionando.',
      });
      continue;
    }
    const motivo = c.status === 'sem_credito' ? 'a conta está sem crédito' : 'o provedor recusou a chave';
    const resolver =
      c.status === 'sem_credito'
        ? `Ponha crédito na conta da empresa ${prov.na} e toque em "Tentar de novo agora"${onde === 'equipe' ? ', em Contas conectadas › Chave de IA da empresa' : ''}. Ou troque a chave.`
        : `Troque a chave${onde === 'equipe' ? ' em Contas conectadas › Chave de IA da empresa' : ''}, ou confira ${prov.na} se ela foi apagada, desativada ou venceu.`;
    faixas.push(
      reserva
        ? {
            chave: `caiu-${p.provider}`,
            tipo: 'atencao',
            icone: 'alert',
            titulo: `A sua chave ${prov.na} caiu, e o texto está indo pela chave do Liame`,
            texto: `${desde}Você ligou essa reserva: o texto conta na franquia do plano. Criar imagem e vídeo do zero não usa a reserva. ${resolver}`,
          }
        : {
            chave: `caiu-${p.provider}`,
            tipo: 'perigo',
            icone: 'alert',
            titulo: `A sua chave ${prov.na} caiu: ${motivo}`,
            texto: `${desde}O que vai por ela espera, e nada passou para a chave do Liame. As telas, os números e as aprovações seguem funcionando. ${resolver}`,
          },
    );
  }
  return faixas;
}

/** O nome do mês ("dezembro") do primeiro dia do mês da resposta ("2026-12-01"). */
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export function mesDaResposta(r: AiCredentialsResponse): string {
  const m = Number(r.month.from.slice(5, 7));
  return MESES[m - 1] ?? '';
}

/**
 * As faixas do teto da chave da empresa (W15c; P52 "uso-70" e "uso-teto"): 70% avisa, 80% passa ao modelo econômico do
 * mesmo provedor, 100% para até o mês virar. Contadas só sobre o que foi pela chave da empresa, estimado pela tabela de
 * preços do Liame. Só o Dono vê os valores.
 */
export function faixasDoTeto(r: AiCredentialsResponse): FaixaDaChave[] {
  if (!r.enabled || !r.can_manage) return [];
  const mes = mesDaResposta(r);
  const faixas: FaixaDaChave[] = [];
  for (const p of r.providers) {
    const c = p.credential;
    if (!c || caiu(c) || c.band === 'livre') continue;
    const prov = PROVEDORES[p.provider];
    const valores = `${dolares(c.spent_usd_micros)} de ${dolares(c.monthly_limit_usd_micros)} em ${mes}, estimado.`;
    if (c.band === 'bloqueado') {
      faixas.push({
        chave: `teto-${p.provider}`,
        tipo: 'perigo',
        icone: 'alert',
        titulo: `A sua chave ${prov.na} chegou ao teto que você definiu`,
        texto: `${valores} O que vai pela sua chave para até o mês virar ou até você aumentar o teto. Nada passou para a chave do Liame.`,
      });
    } else {
      faixas.push({
        chave: `teto-${p.provider}`,
        tipo: 'atencao',
        icone: 'alert',
        titulo: `O uso pela sua chave ${prov.na} passou de ${c.band === 'economico' ? '80%' : '70%'} do teto que você definiu`,
        texto: `${valores} Com 80%, a IA passa ao modelo econômico; com 100%, o que vai pela sua chave para até o mês virar.`,
      });
    }
  }
  return faixas;
}

// ------------------------------------------------------------------ o que a pessoa digita

const MAX_EM_MICROS = BigInt(AI_KEY_LIMIT_MAX_USD) * 1_000_000n;

function ehDigito(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

function soDigitos(texto: string): boolean {
  return texto.length > 0 && [...texto].every(ehDigito);
}

/** A chave como vai à API: sem o espaço e a quebra de linha que sobram da cópia nas pontas. */
export function chaveLimpa(colada: string): string {
  return colada.trim();
}

/** O erro da chave colada, com as mesmas regras do contrato (`ChaveColada`); nulo quando serve. Nunca repete a chave. */
export function erroDaChave(colada: string): string | null {
  const chave = chaveLimpa(colada);
  if (!chave) return 'Cole a chave da API.';
  if (chave.length < 20) return 'A chave parece curta demais. Copie a chave inteira no provedor.';
  if (chave.length > 300) return 'A chave parece longa demais. Copie só a chave.';
  const valeCaractere = (ch: string) => ehDigito(ch) || (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '-' || ch === '_';
  if (![...chave].every(valeCaractere)) return 'A chave tem só letras, números, hífen e sublinhado, sem espaço. Copie só a chave.';
  return null;
}

/**
 * O teto digitado em dólar ("50", "49,90", "1.000" ou "1.000,50") em micros, sem ponto flutuante: `null` quando não é um
 * valor. A vírgula é a casa decimal; o ponto, o milhar (ou a casa decimal, quando vem com 1 ou 2 números depois).
 */
export function microsDoTeto(digitado: string): bigint | null {
  let t = digitado.trim();
  if (t.startsWith('US$')) t = t.slice(3).trim();
  else if (t.startsWith('$')) t = t.slice(1).trim();
  if (!t) return null;
  let inteira: string;
  let fracao = '';
  const virgula = t.indexOf(',');
  if (virgula >= 0) {
    if (t.indexOf(',', virgula + 1) >= 0) return null;
    inteira = t.slice(0, virgula);
    fracao = t.slice(virgula + 1);
    const grupos = inteira.split('.');
    if (grupos.length > 1 && grupos.slice(1).some((g) => g.length !== 3)) return null;
    inteira = grupos.join('');
  } else {
    const grupos = t.split('.');
    if (grupos.length === 2 && grupos[1]!.length >= 1 && grupos[1]!.length <= 2) {
      inteira = grupos[0]!;
      fracao = grupos[1]!;
    } else {
      if (grupos.slice(1).some((g) => g.length !== 3)) return null;
      inteira = grupos.join('');
    }
  }
  if (!soDigitos(inteira) || fracao.length > 2 || (fracao.length > 0 && !soDigitos(fracao))) return null;
  return BigInt(inteira) * 1_000_000n + BigInt(fracao.padEnd(2, '0')) * 10_000n;
}

/** O erro do teto digitado; nulo quando serve. */
export function erroDoTeto(digitado: string): string | null {
  if (!digitado.trim()) return 'Escolha o teto da sua chave: ele segura o gasto pela conta da empresa.';
  const micros = microsDoTeto(digitado);
  if (micros === null) return 'Escreva o teto em dólar, só com números. Ex.: 50 ou 49,90.';
  if (micros <= 0n) return 'O teto precisa ser maior que zero, em dólar.';
  if (micros > MAX_EM_MICROS) return `O teto vai até ${dolares(MAX_EM_MICROS.toString())} por mês.`;
  return null;
}

/** O teto gravado, como a pessoa edita ("50" ou "49,90"). */
export function tetoParaEditar(micros: string): string {
  const v = BigInt(micros);
  const centavos = (v + 5_000n) / 10_000n;
  const reais = centavos / 100n;
  const resto = centavos % 100n;
  return resto === 0n ? reais.toString() : `${reais},${resto.toString().padStart(2, '0')}`;
}

// ------------------------------------------------------------------ as respostas da API, em palavras de gente

/** O que dizer depois de "Conferir de novo" ou "Tentar de novo agora", pela situação que voltou. */
export function avisoDaConferencia(provider: AiKeyProvider, r: AiCredentialsResponse): { tipo: 'ok' | 'erro'; texto: string } {
  const prov = PROVEDORES[provider];
  const c = r.providers.find((p) => p.provider === provider)?.credential ?? null;
  if (!c) return { tipo: 'erro', texto: 'A chave não está mais na empresa. Abra a tela de novo.' };
  if (c.status === 'conferida') return { tipo: 'ok', texto: 'Conferida de novo agora. A chave voltou a valer; conferir não gera conteúdo.' };
  if (c.status === 'sem_credito') return { tipo: 'erro', texto: `${maiuscula(prov.o)} disse que a conta da empresa está sem crédito. Ponha crédito ${prov.na} e tente de novo.` };
  return { tipo: 'erro', texto: `${maiuscula(prov.o)} recusou a chave. ${prov.confiraNaRecusa} Ou troque a chave.` };
}

export function maiuscula(texto: string): string {
  return texto ? texto[0]!.toUpperCase() + texto.slice(1) : texto;
}
