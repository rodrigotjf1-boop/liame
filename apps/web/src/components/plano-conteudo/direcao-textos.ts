import { CONTENT_PLAN_DIRECTION_LIMITS, type ContentPlanDirectionItem, type ContentPlanDirectionReading } from '@liame/contracts';
import type { Problema } from '@/lib/api';

// "A direção do plano (opcional)" (PC18; `plano-conteudo.md` §19.6; D-PC-91 a D-PC-93; o P51 v3): o texto de até 4.000
// letras, "Ver o que o Liame entendeu" (a leitura do Pesquisador em quarentena, `POST /v1/content/plans/direction-reading`),
// os modelos da marca e "Guardar esta direção como modelo da marca". A leitura vale para o MESMO texto (o servidor confere
// pelo sha256) e por 7 dias; o texto que mudou depois dela é lido de novo antes de pedir (D-PC-91). Funções puras.

export const LIMITES_DA_DIRECAO = CONTENT_PLAN_DIRECTION_LIMITS;

/** Quem segue a direção, no nome que a pessoa vê em Sua equipe. */
export const NOME_DO_AGENTE: Readonly<Record<string, string>> = { estrategista: 'Estrategista', criativo: 'Criativo', social_media: 'Social media' };
export const nomeDoAgente = (who: string | null): string => (who && NOME_DO_AGENTE[who]) || 'Estrategista';

/** A leitura guardada na tela: o texto que foi lido (sem os espaços das pontas) e a resposta do servidor. */
export interface LeituraNaTela {
  texto: string;
  r: ContentPlanDirectionReading;
}

/** A leitura vale para pedir o plano com este texto: deu certo, é do mesmo texto e não venceu. */
export function leituraVale(l: LeituraNaTela | null, texto: string, agora: Date): boolean {
  if (!l || !l.r.id || l.texto !== texto.trim()) return false;
  return !l.r.expires_at || new Date(l.r.expires_at).getTime() > agora.getTime();
}

/** O texto mudou depois da leitura (a lista na tela é de outro texto). */
export const textoMudou = (l: LeituraNaTela | null, texto: string): boolean => !!l && l.texto !== texto.trim();

const plural = (n: number, um: string, varios: string): string => `${n} ${n === 1 ? um : varios}`;

/** "7 direções: 4 vão seguir e 3 não dá." */
export function contaDaLeitura(itens: readonly ContentPlanDirectionItem[]): string {
  const ok = itens.filter((x) => x.status === 'segue').length;
  return `${plural(itens.length, 'direção', 'direções')}: ${ok} ${ok === 1 ? 'vai' : 'vão'} seguir e ${itens.length - ok} não dá.`;
}

/** Por que a leitura não saiu (o `status` do servidor), e o que fazer. */
export function fraseDaLeituraQueNaoSaiu(status: string): string {
  switch (status) {
    case 'instrucao':
      return 'O texto tenta dar ordens à IA, e nada dele é seguido. Escreva o que você quer no plano (a história, o modelo de postagens, o tom), sem ordens ao Liame.';
    case 'pesquisador_desligado':
      return 'O Pesquisador está desligado nesta marca: sem ele, o Liame não lê a direção. Ligue-o em Sua equipe, ou peça o plano sem a direção.';
    case 'sem_rota':
      return 'O Liame ainda não liberou a leitura da direção. Peça o plano sem ela, ou tente mais tarde.';
    case 'ia_desligada':
      return 'A IA está desligada nesta empresa: peça o plano sem a direção.';
    case 'ia_pausada':
      return 'A IA está pausada agora. Tente de novo mais tarde, ou peça o plano sem a direção.';
    case 'teto':
      return 'O teto de gasto com IA da empresa chegou. Tente de novo depois, ou peça o plano sem a direção.';
    case 'limite':
      return 'Foram muitas leituras seguidas. Espere um pouco e tente de novo.';
    default:
      return 'A leitura não saiu. Tente de novo, ou peça o plano sem a direção.';
  }
}

/** A leitura saiu sem nenhuma direção. */
export const SEM_DIRECOES = 'O Liame não achou direções no texto: escreva frases com o que você quer no plano.';
/** Pedir o plano com o texto ainda sem leitura: o Liame lê primeiro e mostra a lista (D-PC-91). */
export const CONFIRA_A_LEITURA = 'O Liame leu a direção. Confira o que ele entendeu e peça o plano de novo.';
export const ESCREVA_A_DIRECAO = 'Escreva ou cole a direção antes de ver o que o Liame entende.';
export const PERIODO_ANTES = 'Escolha o intervalo e quantos de cada formato antes de ver o que o Liame entende: a leitura confere a direção contra o tamanho do plano.';
export const LEITURA_NAO_SAIU_AO_PEDIR = 'A leitura da direção não saiu. Tente de novo, ou tire a direção para pedir o plano sem ela.';
export const NOME_DO_MODELO_VAZIO = 'Dê um nome ao modelo, com até 60 letras.';
export const GUARDAR_SEM_TEXTO = 'Escreva a direção para guardar como modelo, ou desmarque "Guardar esta direção como modelo da marca".';

/**
 * O que falta conferir na direção antes de pedir o plano, pela tela (o servidor confere de novo): o modelo novo sem nome e
 * o modelo novo sem o texto. Nulo quando está certo.
 */
export function conferirDirecao(d: { texto: string; guardar: boolean; nomeGuardar: string }): { campo: 'direcao' | 'guardar'; texto: string } | null {
  if (!d.guardar) return null;
  if (!d.texto.trim()) return { campo: 'direcao', texto: GUARDAR_SEM_TEXTO };
  if (!nomeLimpo(d.nomeGuardar)) return { campo: 'guardar', texto: NOME_DO_MODELO_VAZIO };
  return null;
}

/** "1.234 de 4.000 letras". */
export const contadorDeLetras = (n: number, max: number): string => `${n.toLocaleString('pt-BR')} de ${max.toLocaleString('pt-BR')} letras`;

/** O campo da direção a que a recusa do servidor pertence: o texto, o modelo novo ou o modelo usado. */
export type CampoDaDirecao = 'direcao' | 'guardar' | 'modelo';

/** A recusa do servidor na direção do pedido (409 `direcao-sem-leitura`, `modelos-no-limite`, `modelo-repetido`; 422; 404). */
export function erroDaDirecao(p: Problema): { campo: CampoDaDirecao; texto: string; lerDeNovo: boolean } | null {
  const e = (p.errors ?? []).find((x) => ['direction', 'direction_reading_id', 'save_direction_as', 'direction_model_id'].includes(x.path));
  if (!e) return null;
  const campo: CampoDaDirecao = e.path === 'save_direction_as' ? 'guardar' : e.path === 'direction_model_id' ? 'modelo' : 'direcao';
  return { campo, texto: e.message, lerDeNovo: e.path === 'direction_reading_id' };
}

/** A recusa do servidor no nome de um modelo (renomear: 409 `modelo-repetido`, 422 `nome-vazio`). */
export function erroDoNome(p: Problema): string {
  return (p.errors ?? []).find((x) => x.path === 'name')?.message ?? p.detail ?? p.title;
}

/** O começo do texto do modelo na lista (até 150 letras, sem quebra de linha). */
export function resumoDoModelo(texto: string): string {
  const t = texto.replace(/\s+/g, ' ').trim();
  return t.length > 150 ? `${t.slice(0, 149).trimEnd()}…` : t;
}

/** O nome do modelo novo: o que o servidor guarda (espaços juntos, sem as pontas). */
export const nomeLimpo = (nome: string): string => nome.replace(/\s+/g, ' ').trim();

/** O corpo da direção no pedido do plano: nada sem texto; com texto, a leitura que vale e o modelo usado ou guardado. */
export function corpoDaDirecao(d: { texto: string; leituraId: string | null; modeloId: string | null; guardarComo: string | null }): {
  direction?: string;
  direction_reading_id?: string;
  direction_model_id?: string;
  save_direction_as?: string;
} {
  const texto = d.texto.trim();
  if (!texto) return {};
  return {
    direction: texto,
    ...(d.leituraId ? { direction_reading_id: d.leituraId } : {}),
    ...(d.modeloId ? { direction_model_id: d.modeloId } : {}),
    ...(d.guardarComo !== null ? { save_direction_as: nomeLimpo(d.guardarComo) } : {}),
  };
}
