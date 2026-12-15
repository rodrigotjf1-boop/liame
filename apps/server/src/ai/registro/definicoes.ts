import type { RiskLevel } from '@liame/contracts';
import { z } from 'zod';
import { TOOLS } from '../../actions/tools.js';
import { canonicalJson, sha256 } from '../../audit/audit.js';
import { PROPOR_CUPOM } from '../conversa/cupom.defs.js';
import { ABRIR_DEMANDA } from '../conversa/demanda.defs.js';
import { LIA, PROMPT_CONVERSA_LIA } from '../conversa/prompt.js';
import { PROMPT_CRIATIVO_GOOGLE } from '../criativo/google.js';
import { PROMPT_CRIATIVO_CRIAR } from '../criativo/criar.js';
import { PROMPT_CRIATIVO_MIDIA } from '../criativo/midia.js';
import { CRIATIVO, PROMPT_CRIATIVO_TEXTO } from '../criativo/prompt.js';
import { PROMPT_CRIATIVO_BEBIDA } from '../criativo/prompt-bebida.js';
import { CRM, PROMPT_CRM_MENSAGEM } from '../crm/prompt.js';
import { ESTRATEGISTA, PROMPT_ESTRATEGISTA, PROMPT_ESTRATEGISTA_CONTEUDO } from '../estrategista/prompt.js';
import { ANALISTA, PROMPT_EXPLICAR_RESULTADOS } from '../explicar/prompt.js';
import { PESQUISADOR, PROMPT_PESQUISADOR, PROMPT_PESQUISADOR_DIRECAO, PROMPT_PESQUISADOR_LEGENDAS } from '../pesquisador/prompt.js';
import { PROMPT_REVISOR } from '../revisor/prompt.js';
import { PROMPT_COMPLIANCE_CRIADA } from '../revisor/criada.js';
import { PROMPT_COMPLIANCE_IMAGEM } from '../revisor/imagem.js';
import { PROMPT_SOCIAL_CORTES } from '../social/cortes.js';
import { PROMPT_SOCIAL_DIRECT } from '../social/direct.js';
import { PROMPT_SOCIAL_ESTILO } from '../social/estilo.js';
import { PROMPT_SOCIAL_COMENTARIO, PROMPT_SOCIAL_COMENTARIO_TIPO, PROMPT_SOCIAL_POST, PROMPT_SOCIAL_RESPOSTA, SOCIAL } from '../social/prompt.js';
import { PROMPT_SOCIAL_STORY } from '../social/story.js';
import { PROMPT_SOCIAL_CARTOES } from '../social/cartoes.js';
import { PROMPT_SOCIAL_VIDEO } from '../social/video.js';
import { LEITURAS } from './leituras.defs.js';

// Registros da IA (arquitetura §3, `ai-architecture.md` §1 e §8): ferramenta, prompt e funcionário são
// definições com versão, escritas aqui e revisadas em PR. Mudou a descrição, os parâmetros ou o texto?
// Sobe a versão: o teste do registro (`ia-registro.lock.json`) reprova mudança sem versão nova, e o
// worker grava cada versão que foi ao ar em `tool_registry`, `prompt_version` e `agent_definition`.

export interface FerramentaDef {
  name: string;
  version: number;
  description: string;
  /** R0 leitura · R1 escrita reversível · R2 irreversível ou mensagem a clientes · R3 financeira. */
  risk: RiskLevel;
  /** Permissão que a pessoa precisa ter para a ferramenta ser oferecida; nula nas de escrita (quem decide é o Action Service). */
  permission: string | null;
  owner: string;
  input: z.ZodType;
}

export interface PromptDef {
  key: string;
  version: number;
  /** Tarefa que o prompt atende: a mesma da rota de modelo. */
  task: string;
  content: string;
}

export interface FuncionarioDef {
  key: string;
  version: number;
  name: string;
  cargo: string;
  responsabilidades: string[];
  /** Subconjunto do registro de ferramentas (pelo nome). */
  ferramentas: string[];
  /** O que ele faz: tarefa (rota de modelo) e o prompt de cada uma. */
  tarefas: Array<{ task: string; prompt: string }>;
  /** Vale para a empresa que não tem linha em `agent_activation`. */
  ativoPorPadrao: boolean;
}

/**
 * Os prompts e os funcionários entram com o primeiro uso real de cada um. Estar aqui não põe ninguém para
 * trabalhar: sem rota de modelo ativa para a tarefa (publicada só depois do eval, I3), a tela usa o texto sem IA.
 * O revisor de IA do Compliance tem prompt e não é funcionário do registro: o Compliance trabalha por regra e não
 * desliga; o revisor é o segundo olhar dele, para a empresa com a flag `revisor` (I9). O Criativo (A4, X6) só
 * trabalha para a empresa com as flags `ia` e `criativo`; a rota de modelo dele entrou na migration 0051. O funcionário
 * de CRM e mensageria (A5, Y6) só trabalha para a empresa com as flags `ia`, `crm`, `mensageria` e `whatsapp_campaign`;
 * a rota de modelo dele entrou na migration 0061, depois da rodada do eval, e quem o chama é a rotina do worker
 * (`worker/escrita-do-crm.service.ts`). O Social media (A6, Z6) entrou com o eval das sugestões de resposta às
 * avaliações, antes da rotina que o chama: o texto que vai ao eval fica preso à versão na trava; a rota dele só entra
 * depois da rodada do eval com modelo de verdade, e até lá nenhuma chamada sai. Os posts dele (`social.post`, A6, Z6,
 * os posts) entram do mesmo jeito: o prompt e o eval antes da rotina; a rota da tarefa `social_post` entrou depois das
 * duas rodadas, na migration 0116. As respostas aos comentários (`social.comentario`, A6, Z11, parte 2d-1) também: o
 * prompt e o eval antes da rotina; a rota da tarefa `social_comentario` entrou depois das duas rodadas pagas, autorizadas
 * pelo dono, na migration 0126, com a versão 2 do prompt (a 1 reprovou na primeira rodada). O tipo do comentário pela
 * IA (`social.comentario_tipo`, A6, Z11, parte 2d-4a) do mesmo jeito: o prompt e o eval antes da rotina; a rota entrou
 * depois das duas rodadas pagas, na migration 0127, com o Haiku 5.5 (o mais barato que passou). O estilo das miniaturas
 * (`social.estilo`, plano de conteúdo, PC2, parte 4) do mesmo jeito: o prompt, a rotina e o eval antes; a rota da tarefa
 * `estilo_das_miniaturas` só depois das duas rodadas pagas aprovadas pelo dono, e até lá a leitura fica "ainda não liberada".
 * O anúncio de bebida alcoólica (`criativo.bebida`, A4, X10) é um prompt à parte do `criativo.texto` (D-A4-58), com o eval
 * `criativo_bebida` e a rota própria, que só fica ativa com duas rodadas pagas aprovadas; a função `anuncio_bebida` e a
 * declaração da marca abrem o caminho, e a cláusula de advertência é posta pelo código, nunca pela IA.
 * Os temas das legendas das contas de referência (`pesquisador.legendas`, plano de conteúdo, PC16, parte 2) do mesmo jeito:
 * o prompt, a rotina e o eval antes; a rota da tarefa `pesquisador_legendas` entra pela migration 0200, ativa só depois de
 * duas rodadas pagas aprovadas seguidas com o mesmo prompt, e sem ela a conta fica só com os números (`sem_rota`).
 * A direção do plano de conteúdo (`pesquisador.direcao`, PC18) do mesmo jeito: o prompt, a conferência do código e o eval
 * antes; a rota da tarefa `pesquisador_direcao` entra pela migration 0205, ativa só depois das duas rodadas pagas, e sem
 * ela a leitura responde `sem_rota` e o plano não leva a direção.
 * O texto na imagem do Story (`social.story`, PC19) do mesmo jeito: o prompt, a conferência do código e o eval antes; a
 * rota da tarefa `social_story` entra pela migration 0206, ativa só depois das duas rodadas pagas, e sem ela o Story sai
 * só com a foto, como antes.
 * Os cartões do carrossel criado (`social.cartoes`, PC20, parte 3; D-PC-87) do mesmo jeito: a rota da tarefa
 * `social_cartoes` entra pela migration 0207, ativa só depois das duas rodadas pagas, e sem ela o carrossel criado sai
 * como foto do fundo, com a nota.
 */
export const PROMPTS: PromptDef[] = [
  PROMPT_EXPLICAR_RESULTADOS,
  PROMPT_CONVERSA_LIA,
  PROMPT_ESTRATEGISTA,
  PROMPT_ESTRATEGISTA_CONTEUDO,
  PROMPT_PESQUISADOR,
  PROMPT_PESQUISADOR_LEGENDAS,
  PROMPT_PESQUISADOR_DIRECAO,
  PROMPT_REVISOR,
  PROMPT_CRIATIVO_TEXTO,
  PROMPT_CRIATIVO_GOOGLE,
  PROMPT_CRM_MENSAGEM,
  PROMPT_SOCIAL_RESPOSTA,
  PROMPT_SOCIAL_POST,
  PROMPT_SOCIAL_STORY,
  PROMPT_SOCIAL_CARTOES,
  PROMPT_SOCIAL_COMENTARIO,
  PROMPT_SOCIAL_COMENTARIO_TIPO,
  PROMPT_SOCIAL_VIDEO,
  PROMPT_SOCIAL_DIRECT,
  PROMPT_SOCIAL_CORTES,
  PROMPT_SOCIAL_ESTILO,
  PROMPT_CRIATIVO_MIDIA,
  PROMPT_COMPLIANCE_IMAGEM,
  PROMPT_CRIATIVO_BEBIDA,
  PROMPT_CRIATIVO_CRIAR,
  PROMPT_COMPLIANCE_CRIADA,
];
export const FUNCIONARIOS: FuncionarioDef[] = [ANALISTA, LIA, ESTRATEGISTA, PESQUISADOR, CRIATIVO, CRM, SOCIAL];

/**
 * Todas as ferramentas: as de escrita em plataforma (Action Service), as de leitura dos funcionários de IA e as
 * escritas da conversa (abrir uma demanda, I10; propor um cupom, que vira pedido no Action Service, I10b), que a
 * conversa oferece pela permissão da pessoa.
 */
export function ferramentas(): FerramentaDef[] {
  const escrita = Object.values(TOOLS).map((t): FerramentaDef => ({ name: t.name, version: t.version, description: t.description, risk: t.risk, permission: null, owner: t.owner, input: t.params }));
  return [...escrita, ...LEITURAS, ABRIR_DEMANDA, PROPOR_CUPOM];
}

export interface Registro {
  ferramentas: FerramentaDef[];
  prompts: PromptDef[];
  funcionarios: FuncionarioDef[];
}

export function registroAtual(): Registro {
  return { ferramentas: ferramentas(), prompts: PROMPTS, funcionarios: FUNCIONARIOS };
}

/** O formato dos parâmetros como o modelo e o MCP o recebem (JSON Schema); a entrada é a que o código valida. */
export function schemaDaFerramenta(f: FerramentaDef): Record<string, unknown> {
  return z.toJSONSchema(f.input, { io: 'input', unrepresentable: 'any' }) as Record<string, unknown>;
}

// O hash é do conteúdo, sem a versão: conteúdo diferente com a mesma versão é o que o registro recusa.
export const hashDaFerramenta = (f: FerramentaDef): string =>
  sha256(canonicalJson({ description: f.description, risk: f.risk, permission: f.permission, owner: f.owner, input: schemaDaFerramenta(f) }));
export const hashDoPrompt = (p: PromptDef): string => sha256(canonicalJson({ task: p.task, content: p.content }));
export const conteudoDoFuncionario = (f: FuncionarioDef): Record<string, unknown> => ({
  cargo: f.cargo,
  responsabilidades: f.responsabilidades,
  ferramentas: f.ferramentas,
  tarefas: f.tarefas,
  ativo_por_padrao: f.ativoPorPadrao,
});
export const hashDoFuncionario = (f: FuncionarioDef): string => sha256(canonicalJson({ name: f.name, ...conteudoDoFuncionario(f) }));

export interface Trava {
  ferramentas: Record<string, { version: number; hash: string }>;
  prompts: Record<string, { version: number; hash: string }>;
  funcionarios: Record<string, { version: number; hash: string }>;
}

const ordenado = <T>(pares: Array<[string, T]>): Record<string, T> => Object.fromEntries(pares.sort(([a], [b]) => a.localeCompare(b)));

/** O que o arquivo `ia-registro.lock.json` precisa dizer para este código. */
export function travaDe(r: Registro): Trava {
  return {
    ferramentas: ordenado(r.ferramentas.map((f) => [f.name, { version: f.version, hash: hashDaFerramenta(f) }])),
    prompts: ordenado(r.prompts.map((p) => [p.key, { version: p.version, hash: hashDoPrompt(p) }])),
    funcionarios: ordenado(r.funcionarios.map((f) => [f.key, { version: f.version, hash: hashDoFuncionario(f) }])),
  };
}

/**
 * O que está errado entre o código e a trava. Conteúdo mudou com a mesma versão: sobe a versão. Versão
 * nova ou item novo: a trava precisa ser atualizada no mesmo PR (`pnpm --filter @liame/server ia:lock`).
 */
export function conferirTrava(atual: Trava, gravada: Trava): string[] {
  const problemas: string[] = [];
  for (const grupo of ['ferramentas', 'prompts', 'funcionarios'] as const) {
    for (const [nome, a] of Object.entries(atual[grupo])) {
      const g = gravada[grupo][nome];
      if (!g) problemas.push(`${grupo}.${nome}: novo, falta na trava`);
      else if (a.version === g.version && a.hash !== g.hash) problemas.push(`${grupo}.${nome}: o conteúdo mudou sem subir a versão (segue ${a.version})`);
      else if (a.version < g.version) problemas.push(`${grupo}.${nome}: a versão voltou de ${g.version} para ${a.version}`);
      else if (a.version > g.version) problemas.push(`${grupo}.${nome}: versão ${a.version} no código, ${g.version} na trava`);
    }
    for (const nome of Object.keys(gravada[grupo])) {
      if (!atual[grupo][nome]) problemas.push(`${grupo}.${nome}: está na trava e saiu do código`);
    }
  }
  return problemas;
}

/** Nomes repetidos e referências a ferramenta, prompt ou tarefa que não existem. */
export function conferirRegistro(r: Registro): string[] {
  const problemas: string[] = [];
  const repetidos = (nomes: string[]) => nomes.filter((n, i) => nomes.indexOf(n) !== i);
  for (const n of repetidos(r.ferramentas.map((f) => f.name))) problemas.push(`ferramenta repetida: ${n}`);
  for (const n of repetidos(r.prompts.map((p) => p.key))) problemas.push(`prompt repetido: ${n}`);
  for (const n of repetidos(r.funcionarios.map((f) => f.key))) problemas.push(`funcionário repetido: ${n}`);
  const nomes = new Set(r.ferramentas.map((f) => f.name));
  const prompts = new Map(r.prompts.map((p) => [p.key, p]));
  for (const f of r.ferramentas) {
    if (f.risk === 'R0' && !f.permission) problemas.push(`ferramenta ${f.name}: leitura sem permissão declarada`);
  }
  for (const f of r.funcionarios) {
    for (const t of f.ferramentas) if (!nomes.has(t)) problemas.push(`funcionário ${f.key}: ferramenta desconhecida ${t}`);
    for (const t of f.tarefas) {
      const p = prompts.get(t.prompt);
      if (!p) problemas.push(`funcionário ${f.key}: prompt desconhecido ${t.prompt}`);
      else if (p.task !== t.task) problemas.push(`funcionário ${f.key}: o prompt ${t.prompt} é da tarefa ${p.task}, não de ${t.task}`);
    }
  }
  return problemas;
}
