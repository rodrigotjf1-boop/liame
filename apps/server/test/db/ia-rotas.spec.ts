import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runMigrations } from '@liame/database';
import { beforeAll, describe, expect, it } from 'vitest';
import { TAREFA_CONVERSA } from '../../src/ai/conversa/prompt.js';
import { TAREFA_CRIATIVO_GOOGLE } from '../../src/ai/criativo/google.js';
import { TAREFA_CRIATIVO_CRIAR } from '../../src/ai/criativo/criar.js';
import { TAREFA_CRIATIVO_MIDIA } from '../../src/ai/criativo/midia.js';
import { TAREFA_CRIATIVO_TEXTO } from '../../src/ai/criativo/prompt.js';
import { TAREFA_CRIATIVO_BEBIDA } from '../../src/ai/criativo/prompt-bebida.js';
import { TAREFA_CRM_MENSAGEM } from '../../src/ai/crm/prompt.js';
import { TAREFA_ESTRATEGISTA_CONTEUDO } from '../../src/ai/estrategista/conteudo.js';
import { TAREFA_ESTRATEGISTA } from '../../src/ai/estrategista/prompt.js';
import { TAREFA_EXPLICAR_RESULTADOS } from '../../src/ai/explicar/prompt.js';
import { TAREFA_CRIAR_IMAGEM, TAREFA_CRIAR_IMAGEM_GRAPH, TAREFA_CRIAR_VIDEO, TAREFA_CRIAR_VIDEO_GRAPH } from '../../src/ai/midia-criada/gerador.js';
import { aceitaGeo } from '../../src/ai/modelos.js';
import { TAREFA_PESQUISADOR, TAREFA_PESQUISADOR_DIRECAO, TAREFA_PESQUISADOR_LEGENDAS } from '../../src/ai/pesquisador/prompt.js';
import { TAREFA_COMPLIANCE_CRIADA } from '../../src/ai/revisor/criada.js';
import { TAREFA_COMPLIANCE_IMAGEM } from '../../src/ai/revisor/imagem.js';
import { TAREFA_REVISAO } from '../../src/ai/revisor/prompt.js';
import { TAREFA_SOCIAL_COMENTARIO, TAREFA_SOCIAL_COMENTARIO_TIPO, TAREFA_SOCIAL_POST, TAREFA_SOCIAL_RESPOSTA } from '../../src/ai/social/prompt.js';
import { TAREFA_SOCIAL_CORTES } from '../../src/ai/social/cortes.js';
import { TAREFA_SOCIAL_DIRECT } from '../../src/ai/social/direct.js';
import { TAREFA_SOCIAL_CARTOES } from '../../src/ai/social/cartoes.js';
import { TAREFA_SOCIAL_STORY } from '../../src/ai/social/story.js';
import { TAREFA_SOCIAL_VIDEO } from '../../src/ai/social/video.js';
import { ownerQuery } from '../helpers/api.js';
import { hasDb, OWNER_URL } from './env.js';

// As rotas de modelo que a distribuição publica (migration 0046, as cinco tarefas da A3; 0051, o Criativo de texto; 0061, o
// funcionário de CRM e mensageria; 0084, o Social media nas respostas às avaliações; 0113, a versão 2 com o Haiku 5.5 como
// modelo econômico do Compliance, do Pesquisador e do Criativo de texto; 0116, o Social media nos posts; 0126, o Social
// media nas respostas aos comentários; 0127, o tipo do comentário, com o Haiku 5.5 como modelo da rota; 0153, os textos
// da campanha nova no Google e os do vídeo montado; 0158, a sugestão do Social media no Direct e no Messenger; 0166, os
// cortes dos melhores momentos; 0182, o Estrategista no calendário do plano de conteúdo; 0196, a receita do Criativo da
// mídia e o Compliance da imagem; 0199, o Criativo no anúncio de bebida alcoólica; 0200, o Pesquisador nas legendas das
// contas de referência; 0202, a mídia criada do zero, em rascunho até os evals; 0203, a criação pela franquia do DMS Graph,
// também em rascunho; 0204, o piloto da criação pelo Graph: a versão 2 do Criativo e do Compliance da criação e dos dois
// geradores do Graph, valendo sem a nota do eval, por decisão do dono em 12/12/2026, D-A7-142; 0205, o Pesquisador na
// direção do plano de conteúdo; 0206, a Social media no texto na imagem do Story; 0207, nos cartões do carrossel criado): uma
// por tarefa de IA do código, com o modelo que passou no eval da tarefa. No banco de teste a linha da distribuição pode
// estar em três situações: ativa (banco novo), aposentada (outro arquivo a tirou do caminho para usar o modelo simulado)
// ou rascunho (a migration achou uma rota de teste ativa na tarefa e não a derrubou). Em produção não há rota de teste:
// todas entram ativas.

const MIGRATIONS = resolve(process.cwd(), '../../packages/database/migrations');
const DA_DISTRIBUICAO = `created_by like 'distribuição:%'`;

/**
 * As migrations de rota que também mexem em tabela (a 0196 cria as colunas da IA no material em `content_plan` e
 * `content_plan_item`; a 0199, a tabela do ajuste da bebida e as colunas da bebida no pedido e na versão da peça e na
 * campanha nova; a 0200, as colunas dos temas em `content_plan_reference`): reaplicá-las inteiras travaria essas tabelas (`alter table` pega a trava exclusiva mesmo com
 * `if not exists`) no meio das outras suítes, que dividem o banco e usam o plano e as peças. Este teste confere só as
 * rotas: reaplica o bloco delas, entre as duas marcas do arquivo, e recusa o recorte que ainda mexe em tabela.
 */
const BLOCO_DAS_ROTAS: Readonly<Record<string, readonly [string, string]>> = {
  '0196_ia_no_material.sql': ['-- (5) As rotas de modelo', '-- ------------------------------------------------------------ conferência'],
  '0199_anuncio_bebida.sql': ['-- (6) A rota de modelo', '-- ------------------------------------------------------------ conferência'],
  '0200_temas_do_nicho.sql': ['-- (3) A rota de modelo', '-- ------------------------------------------------------------ conferência'],
  // Na 0202, o bloco das rotas termina onde começam os preços (5), que acrescentam a coluna da tarifa da mídia.
  '0202_criar_do_zero.sql': ['-- (4) As rotas de modelo das quatro tarefas, em rascunho', '-- (5) Os preços, por milhão de tokens'],
  // Na 0203, as rotas do Graph e os preços zerados delas (só `insert`); as colunas da fonte e do símbolo vêm antes.
  '0203_criar_pelo_graph.sql': ['-- (5) As rotas de modelo do caminho do Graph, em rascunho', '-- ------------------------------------------------------------ conferência'],
  // Na 0205, a rota do leitor da direção; as colunas do plano e as tabelas da leitura e dos modelos vêm antes.
  '0205_formas_e_direcao.sql': ['-- ------------------------------------------------------------ (6) a rota do leitor da direção', '-- ------------------------------------------------------------ conferência'],
  // Na 0206, a rota do texto do Story; as colunas do texto e das cores no `social_post` vêm antes.
  '0206_texto_na_imagem.sql': ['-- ------------------------------------------------------------ (2) a rota do texto do Story', '-- ------------------------------------------------------------ conferência'],
  // Na 0207, a rota dos cartões do carrossel; as colunas do plano e do item vêm antes.
  '0207_plano_completo.sql': ['-- ------------------------------------------------------------ (7) a rota dos cartões do carrossel', '-- ------------------------------------------------------------ conferência'],
};

/**
 * Os geradores da mídia criada do zero pela chave da empresa (A7, W15d; migration 0202): em RASCUNHO até os evals da imagem
 * e do vídeo passarem nas duas rodadas pagas (sem a nota, sem a data de publicação). Até lá o gateway não os chama e a tela
 * diz "Em avaliação". No Google, com a OpenAI como a outra opção da imagem.
 */
const EM_AVALIACAO: Readonly<Record<string, Partial<Rota>>> = {
  [TAREFA_CRIAR_IMAGEM]: { provider: 'google', model: 'gemini-nano-banana-3', effort: 'medium', purpose: 'imagem', fallback: [{ provider: 'openai', model: 'gpt-image-2.6-sunburst' }] },
  [TAREFA_CRIAR_VIDEO]: { provider: 'google', model: 'gemini-omni-1.2-flash', effort: null, purpose: 'video', fallback: [] },
};

/** O texto da versão 2 das rotas do piloto (migration 0204). */
const DO_PILOTO = 'distribuição: piloto da criação pelo DMS Graph, sem a rodada paga (dono, 12/12/2026; migration 0204)';

/**
 * O piloto da criação pelo DMS Graph (A7, W15g; D-A7-142, migration 0204): o Criativo e o Compliance da criação (da 0202) e
 * os dois geradores do Graph (da 0203) valem na versão 2, igual à 1, SEM a nota do eval: o dono decidiu em 12/12/2026 fazer o
 * piloto na empresa dele no lugar da rodada paga, e confere cada peça antes de aprovar. Só a empresa com a `criacao_ia` e o
 * Graph conectado com a permissão de criar chega a elas.
 */
const PILOTO: Readonly<Record<string, Partial<Rota>>> = {
  [TAREFA_CRIATIVO_CRIAR]: { provider: 'anthropic', model: 'claude-sonnet-5-5', effort: 'low', purpose: 'analise', fallback: [] },
  [TAREFA_COMPLIANCE_CRIADA]: { provider: 'anthropic', model: 'claude-sonnet-5-5', effort: 'low', purpose: 'analise', fallback: [] },
  [TAREFA_CRIAR_IMAGEM_GRAPH]: { provider: 'dms_graph', model: 'gemini-nano-banana-2.1', effort: null, purpose: 'imagem', fallback: [] },
  [TAREFA_CRIAR_VIDEO_GRAPH]: { provider: 'dms_graph', model: 'gemini-omni-1.2-flash', effort: null, purpose: 'video', fallback: [] },
};
function soAsRotas(arquivo: string, texto: string): string {
  const marcas = BLOCO_DAS_ROTAS[arquivo];
  if (!marcas) return texto;
  const ini = texto.indexOf(marcas[0]);
  const fim = texto.indexOf(marcas[1]);
  if (ini < 0 || fim <= ini) throw new Error(`${arquivo}: as marcas do bloco das rotas não estão no arquivo`);
  const bloco = texto.slice(ini, fim);
  if (/\b(alter|create|drop)\s+(table|index)\b/i.test(bloco)) throw new Error(`${arquivo}: o bloco das rotas mexe em tabela`);
  return bloco;
}

type Rota = {
  task: string;
  status: string;
  version: number;
  purpose: string;
  provider: string;
  model: string;
  effort: string | null;
  max_output_tokens: number;
  timeout_ms: number;
  max_cost: number;
  fallback: unknown[];
  economy_model: string | null;
  eval_threshold: number;
  eval_score: number;
  publicada: boolean;
};

// As tarefas em que o Haiku 5.5 passou nas duas rodadas (28/10 e 03/11/2026) e virou o modelo econômico (migration 0113).
const COM_ECONOMICO = new Set([TAREFA_REVISAO, TAREFA_PESQUISADOR, TAREFA_CRIATIVO_TEXTO]);
// O modelo de cada tarefa: o Sonnet 5.5, menos o tipo do comentário, que classifica e roda no Haiku 5.5 (D-A6-87; o mais
// barato que passou nas duas rodadas de 10/11/2026, migration 0127), com a saída de uma palavra.
const MODELO_DA_TAREFA = (task: string): string => (task === TAREFA_SOCIAL_COMENTARIO_TIPO ? 'claude-haiku-5-5' : 'claude-sonnet-5-5');
// A saída da rodada do eval de cada tarefa (os `responder-*` de `ai/evals/`): 1.500 na maioria; 1.200 nos textos do Google;
// 600 nos do vídeo (título, preço e chamada, curtos); 300 no tipo do comentário (uma palavra); 6.000 no calendário do plano
// de conteúdo (até 31 dias de itens); 600 na receita do Criativo da mídia e no Compliance da imagem (a resposta fica perto de
// 130); 2.000 no Criativo da bebida (até quatro peças, como o de texto).
const SAIDA_DA_RODADA: Record<string, number> = {
  [TAREFA_SOCIAL_COMENTARIO_TIPO]: 300,
  [TAREFA_SOCIAL_VIDEO]: 600,
  [TAREFA_CRIATIVO_GOOGLE]: 1200,
  [TAREFA_ESTRATEGISTA_CONTEUDO]: 6000,
  [TAREFA_CRIATIVO_MIDIA]: 600,
  [TAREFA_COMPLIANCE_IMAGEM]: 600,
  [TAREFA_CRIATIVO_BEBIDA]: 2000,
  [TAREFA_PESQUISADOR_DIRECAO]: 2000,
  [TAREFA_SOCIAL_STORY]: 300,
  [TAREFA_SOCIAL_CARTOES]: 500,
};
const SAIDA_MINIMA = (task: string): number => SAIDA_DA_RODADA[task] ?? 1500;

describe.skipIf(!hasDb)('rotas de modelo da distribuição (A3, I3; A4, X6 e X10; A5, Y6 e Y9; A6, Z6, Z11, Z15 e Z16; PC16; migrations 0046, 0051, 0061, 0084, 0113, 0116, 0126, 0127, 0153, 0158, 0166, 0182, 0196, 0199, 0200, 0202, 0203, 0204, 0205, 0206 e 0207) e o preço novo do Sonnet (0083)', () => {
  /** A versão mais nova da distribuição em cada tarefa (a 0113 aposenta a 1 e põe a 2 nas tarefas com o econômico). */
  const rotas = () =>
    ownerQuery<Rota>(
      `select distinct on (task) task, status, version, purpose, provider, model, effort, max_output_tokens, timeout_ms, max_cost_usd_micros::int as max_cost,
              fallback, economy_model, eval_threshold::float8 as eval_threshold, eval_score::float8 as eval_score, deployed_at is not null as publicada
         from liame.ai_model_route where ${DA_DISTRIBUICAO} order by task, version desc`,
    );

  beforeAll(async () => {
    await runMigrations({ connectionString: OWNER_URL, dir: MIGRATIONS });
  });

  it('cada tarefa de IA do código tem a rota da rodada dos evals: modelo com preço, que aceita rodar só nos Estados Unidos, e a nota acima do limiar', async () => {
    const r = await rotas();
    // As tarefas são as do código: tarefa nova sem rota, ou rota de tarefa que não existe, aparece aqui.
    expect(r.map((x) => x.task)).toEqual(
      [
        TAREFA_REVISAO,
        TAREFA_COMPLIANCE_IMAGEM,
        TAREFA_CONVERSA,
        TAREFA_CRIATIVO_BEBIDA,
        TAREFA_CRIATIVO_GOOGLE,
        TAREFA_CRIATIVO_MIDIA,
        TAREFA_CRIATIVO_TEXTO,
        TAREFA_CRM_MENSAGEM,
        TAREFA_ESTRATEGISTA,
        TAREFA_ESTRATEGISTA_CONTEUDO,
        TAREFA_EXPLICAR_RESULTADOS,
        TAREFA_PESQUISADOR,
        TAREFA_PESQUISADOR_DIRECAO,
        TAREFA_PESQUISADOR_LEGENDAS,
        TAREFA_SOCIAL_CARTOES,
        TAREFA_SOCIAL_COMENTARIO,
        TAREFA_SOCIAL_COMENTARIO_TIPO,
        TAREFA_SOCIAL_CORTES,
        TAREFA_SOCIAL_DIRECT,
        TAREFA_SOCIAL_POST,
        TAREFA_SOCIAL_RESPOSTA,
        TAREFA_SOCIAL_STORY,
        TAREFA_SOCIAL_VIDEO,
        ...Object.keys(EM_AVALIACAO),
        ...Object.keys(PILOTO),
      ].sort(),
    );
    for (const x of r) {
      const avaliando = EM_AVALIACAO[x.task];
      if (avaliando) {
        expect(x, x.task).toMatchObject({ ...avaliando, status: 'rascunho', version: 1, publicada: false, eval_threshold: 0.95, eval_score: null, economy_model: null });
        expect(x.max_cost, x.task).toBeGreaterThan(0);
        continue;
      }
      const noPiloto = PILOTO[x.task];
      if (noPiloto) {
        expect(x, x.task).toMatchObject({ ...noPiloto, eval_threshold: 0.95, eval_score: null, economy_model: null });
        expect(x.max_cost, x.task).toBeGreaterThan(0);
        if (x.version === 1) {
          // Banco em que uma rota de teste já valia na tarefa antes da 0204: a 0204 não a derruba e a 1 segue em rascunho.
          expect(x, x.task).toMatchObject({ status: 'rascunho', publicada: false });
          const [outra] = await ownerQuery<{ n: number }>(`select count(*)::int as n from liame.ai_model_route where task = $1 and status = 'ativa' and created_by = 'testes'`, [x.task]);
          expect({ task: x.task, n: outra!.n }).toEqual({ task: x.task, n: 1 });
          continue;
        }
        // Publicada, sem a nota do eval (D-A7-142). No banco de teste, outro arquivo pode tê-la aposentado para usar o simulado.
        expect(x, x.task).toMatchObject({ version: 2, publicada: true });
        expect(['ativa', 'aposentada'], x.task).toContain(x.status);
        continue;
      }
      expect(x).toMatchObject({ task: x.task, provider: 'anthropic', model: MODELO_DA_TAREFA(x.task), effort: 'low', fallback: [], eval_threshold: 0.95 });
      if (COM_ECONOMICO.has(x.task) && x.version === 2) expect(x.economy_model).toBe('claude-haiku-5-5');
      else expect(x).toMatchObject({ version: 1, economy_model: null });
      // A que entrou valendo tem a data da publicação; o rascunho, não.
      expect(['ativa', 'aposentada', 'rascunho']).toContain(x.status);
      expect(x.publicada).toBe(x.status !== 'rascunho');
      // Regra do produto: modelo só entra numa tarefa depois de passar no eval dela.
      expect(x.eval_score).toBeGreaterThanOrEqual(x.eval_threshold);
      // D-A3-13: só entra em rota o modelo que aceita rodar só nos Estados Unidos (o gateway não chamaria outro).
      expect(aceitaGeo(x.provider, x.model)).toBe(true);
      // O da rodada do eval de cada tarefa: 2.000 nas da A3, A4 e A5; 1.500 nas sugestões de resposta (uma ou duas, curtas),
      // nos posts (o texto de cada canal e a foto) e nas respostas aos comentários (até três, curtas); 300 no tipo do
      // comentário (uma palavra).
      expect({ task: x.task, cabe: x.max_output_tokens >= SAIDA_MINIMA(x.task) }).toEqual({ task: x.task, cabe: true });
      expect(x.timeout_ms).toBeGreaterThanOrEqual(30_000);
      expect(x.max_cost).toBeGreaterThan(0);
    }
    expect(Object.fromEntries(r.map((x) => [x.task, x.purpose]))).toEqual({
      [TAREFA_REVISAO]: 'analise',
      [TAREFA_CONVERSA]: 'conversa',
      // O Criativo escreve: a finalidade dele é texto criativo (ADR-016).
      [TAREFA_CRIATIVO_TEXTO]: 'texto',
      // E no anúncio de bebida alcoólica, com o prompt próprio e a cláusula posta pelo código (migration 0199, sem modelo
      // econômico: o Haiku 5.5 não foi medido nesta tarefa).
      [TAREFA_CRIATIVO_BEBIDA]: 'texto',
      // O funcionário de CRM também escreve: a mensagem de WhatsApp é texto criativo.
      [TAREFA_CRM_MENSAGEM]: 'texto',
      // E o Social media: a resposta pública a uma avaliação, na voz da marca.
      [TAREFA_SOCIAL_RESPOSTA]: 'texto',
      // E nos posts: o texto do Instagram e o da Página, na voz da marca (migration 0116, sem modelo econômico: o Haiku 5.5
      // reprovou na segunda rodada).
      [TAREFA_SOCIAL_POST]: 'texto',
      // E nas respostas aos comentários: as sugestões públicas de uma pergunta ou de uma reclamação (migration 0126, sem
      // modelo econômico: o volume é pequeno e o Haiku 5.5 não foi medido nesta tarefa).
      [TAREFA_SOCIAL_COMENTARIO]: 'texto',
      // O tipo do comentário classifica, não escreve (migration 0127).
      [TAREFA_SOCIAL_COMENTARIO_TIPO]: 'analise',
      // Os textos da campanha nova no Google e os do vídeo montado também são texto criativo (migration 0153, sem modelo
      // econômico: o Haiku 5.5 não foi medido nessas tarefas).
      [TAREFA_CRIATIVO_GOOGLE]: 'texto',
      [TAREFA_SOCIAL_VIDEO]: 'texto',
      // E a pergunta ou a chamada escrita na imagem do Story do plano (migration 0206, sem modelo econômico: o Haiku 5.5 não
      // foi medido nesta tarefa).
      [TAREFA_SOCIAL_STORY]: 'texto',
      // E os textos dos cartões do carrossel criado (migration 0207, sem modelo econômico pelo mesmo motivo).
      [TAREFA_SOCIAL_CARTOES]: 'texto',
      // E a sugestão do Social media numa conversa do Direct ou do Messenger, a pedido de quem atende (migration 0158, sem
      // modelo econômico: o volume é pequeno e o Haiku 5.5 não foi medido nesta tarefa).
      [TAREFA_SOCIAL_DIRECT]: 'texto',
      // E os cortes dos melhores momentos: os pedaços e as legendas que o Social media propõe a partir dos quadros (migration
      // 0166, sem modelo econômico: escolher o corte pelo quadro pede visão boa, e o Haiku 5.5 não foi medido nesta tarefa).
      [TAREFA_SOCIAL_CORTES]: 'texto',
      [TAREFA_ESTRATEGISTA]: 'analise',
      // O Estrategista no calendário do plano de conteúdo também planeja (migration 0182, sem modelo econômico: o Haiku 5.5
      // não foi medido nesta tarefa); a pessoa confere e aprova o calendário.
      [TAREFA_ESTRATEGISTA_CONTEUDO]: 'analise',
      [TAREFA_EXPLICAR_RESULTADOS]: 'analise',
      [TAREFA_PESQUISADOR]: 'analise',
      // O Pesquisador nas legendas das contas de referência também lê e resume (os temas): não escreve texto ao público
      // (migration 0200, sem modelo econômico: o Haiku 5.5 não foi medido nesta tarefa).
      [TAREFA_PESQUISADOR_LEGENDAS]: 'analise',
      // E na direção do plano de conteúdo: lê o texto da pessoa e devolve a lista do que entendeu, sem texto ao público
      // (migration 0205, sem modelo econômico: o Haiku 5.5 não foi medido nesta tarefa).
      [TAREFA_PESQUISADOR_DIRECAO]: 'analise',
      // A receita do Criativo da mídia e o Compliance da imagem decidem sobre a foto, sem texto ao público (migration 0196, sem
      // modelo econômico: o Haiku 5.5 não foi medido nestas tarefas).
      [TAREFA_CRIATIVO_MIDIA]: 'analise',
      [TAREFA_COMPLIANCE_IMAGEM]: 'analise',
      // A mídia criada do zero (migration 0202): o Criativo e o Compliance decidem (no piloto da 0204); os geradores pela
      // chave da empresa criam (em rascunho).
      [TAREFA_CRIATIVO_CRIAR]: 'analise',
      [TAREFA_COMPLIANCE_CRIADA]: 'analise',
      [TAREFA_CRIAR_IMAGEM]: 'imagem',
      [TAREFA_CRIAR_VIDEO]: 'video',
      // E pela franquia do DMS Graph (migration 0203; no piloto da 0204).
      [TAREFA_CRIAR_IMAGEM_GRAPH]: 'imagem',
      [TAREFA_CRIAR_VIDEO_GRAPH]: 'video',
    });
    // Sem preço cadastrado o gateway não chama o modelo (custo que não se mede não se gasta): cada modelo de rota tem o
    // dele, e os geradores também (o principal e a outra opção).
    const modelos = new Set(r.flatMap((x) => [`${x.provider}/${x.model}`, ...(x.fallback as Array<{ provider: string; model: string }>).map((f) => `${f.provider}/${f.model}`)]));
    for (const modelo of modelos) {
      const [provider, model] = modelo.split('/');
      const [preco] = await ownerQuery<{ n: number }>(
        `select count(*)::int as n from liame.ai_model_price where provider = $1 and model = $2 and valid_from <= (now() at time zone 'UTC')::date`,
        [provider, model],
      );
      expect({ modelo, n: preco!.n > 0 }).toEqual({ modelo, n: true });
    }
  });

  it('a migration é idempotente: rodar de novo não duplica a rota nem reativa a que saiu do caminho', async () => {
    const antes = await ownerQuery<{ task: string; status: string }>(`select task, status from liame.ai_model_route where ${DA_DISTRIBUICAO} order by task`);
    for (const arquivo of ['0046_rotas_de_modelo.sql', '0051_rota_do_criativo.sql', '0061_rota_do_crm.sql', '0084_rota_do_social.sql', '0113_haiku_economico.sql', '0116_rota_dos_posts.sql', '0126_rota_dos_comentarios.sql', '0127_rota_do_tipo_do_comentario.sql', '0153_rotas_dos_textos_do_google_e_do_video.sql', '0158_rota_da_sugestao_no_direct.sql', '0166_rota_dos_cortes.sql', '0182_rota_do_estrategista_do_calendario.sql', '0196_ia_no_material.sql', '0199_anuncio_bebida.sql', '0200_temas_do_nicho.sql', '0202_criar_do_zero.sql', '0203_criar_pelo_graph.sql', '0204_piloto_do_graph.sql', '0205_formas_e_direcao.sql', '0206_texto_na_imagem.sql', '0207_plano_completo.sql']) {
      const sql = soAsRotas(arquivo, readFileSync(resolve(MIGRATIONS, arquivo), 'utf8'));
      await ownerQuery(sql);
      await ownerQuery(sql);
    }
    const depois = await ownerQuery<{ task: string; status: string }>(`select task, status from liame.ai_model_route where ${DA_DISTRIBUICAO} order by task`);
    expect(depois.map((x) => x.task)).toEqual(antes.map((x) => x.task));
    expect(new Set(depois.map((x) => x.task)).size).toBe(29);
    // Nunca duas ativas na mesma tarefa (o índice único garante; aqui fica dito).
    const ativas = await ownerQuery<{ task: string; n: number }>(`select task, count(*)::int as n from liame.ai_model_route where status = 'ativa' group by task having count(*) > 1`);
    expect(ativas).toEqual([]);
  });

  it('o Haiku 5.5 é o modelo econômico só do Compliance, do Pesquisador e do Criativo de texto, com preço e só nos Estados Unidos (migration 0113)', async () => {
    const versoes = await ownerQuery<{ task: string; version: number; status: string; economy_model: string | null; created_by: string }>(
      `select task, version, status, economy_model, created_by from liame.ai_model_route where ${DA_DISTRIBUICAO} order by task, version`,
    );
    const da = (task: string) => versoes.filter((v) => v.task === task);
    for (const task of new Set(versoes.map((v) => v.task))) {
      const vs = da(task);
      if (PILOTO[task]) {
        if (vs.length === 1) {
          // Banco em que uma rota de teste já valia na tarefa antes da 0204: a 0204 não mexe (a 1 segue em rascunho).
          expect(vs[0]!, task).toMatchObject({ version: 1, status: 'rascunho', economy_model: null });
          continue;
        }
        // As quatro do piloto (migration 0204): a versão 1 saiu do caminho e a 2, igual, sem econômico.
        expect(vs.map((v) => [v.version, v.economy_model]), task).toEqual([[1, null], [2, null]]);
        expect(vs[0]!.status, task).toBe('aposentada');
        expect(vs[1]!.created_by, task).toBe(DO_PILOTO);
        continue;
      }
      if (!COM_ECONOMICO.has(task)) {
        // As outras tarefas seguem só com a versão 1, sem econômico (o Haiku reprovou nelas em 28/10).
        expect(vs.map((v) => [v.version, v.economy_model])).toEqual([[1, null]]);
        continue;
      }
      const v2 = vs.find((v) => v.version === 2);
      if (!v2) {
        // Banco em que a versão 1 já tinha saído do caminho (um teste a aposentou antes): a 0113 não mexe.
        expect(vs[0]!.status).not.toBe('ativa');
        continue;
      }
      expect(v2).toMatchObject({ economy_model: 'claude-haiku-5-5', created_by: 'distribuição: evals de 28/10 e 03/11/2026 (migration 0113)' });
      // A versão 1 saiu do caminho: nunca duas valendo.
      expect(vs.find((v) => v.version === 1)!.status).toBe('aposentada');
    }
    // O gateway só chama o econômico com preço cadastrado e que rode só nos Estados Unidos (D-A3-13).
    expect(aceitaGeo('anthropic', 'claude-haiku-5-5')).toBe(true);
    const [preco] = await ownerQuery<{ n: number }>(
      `select count(*)::int as n from liame.ai_model_price where provider = 'anthropic' and model = 'claude-haiku-5-5' and valid_from <= (now() at time zone 'UTC')::date`,
    );
    expect(preco!.n).toBeGreaterThan(0);
  });

  it('a flag do funcionário de CRM e mensageria nasce desligada para todos, e não é flag de escrita (migration 0061)', async () => {
    const flag = await ownerQuery<{ default_value: unknown; is_write: boolean; owner: string; regras: number }>(
      `select f.default_value, f.is_write, f.owner, (select count(*)::int from liame.feature_flag_rule r where r.flag_key = f.key and r.created_by <> 'testes') as regras
         from liame.feature_flag f where f.key = 'crm'`,
    );
    expect(flag).toEqual([{ default_value: false, is_write: false, owner: 'mensageria', regras: 0 }]);
  });

  it('o preço do Sonnet 5.5 que vale hoje lê o cache a 0,05× a entrada; o de 01/10/2026 fica como estava, e rodar de novo não duplica (migration 0083)', async () => {
    const sql = readFileSync(resolve(MIGRATIONS, '0083_preco_novo_do_sonnet.sql'), 'utf8');
    await ownerQuery(sql);
    await ownerQuery(sql);
    const linhas = await ownerQuery<{ valid_from: string; input: number; output: number; cache_read: number; write_5m: number; write_1h: number }>(
      `select to_char(valid_from, 'YYYY-MM-DD') as valid_from, input_usd_micros_per_mtok::int as input, output_usd_micros_per_mtok::int as output,
              cache_read_usd_micros_per_mtok::int as cache_read, cache_write_5m_usd_micros_per_mtok::int as write_5m,
              cache_write_1h_usd_micros_per_mtok::int as write_1h
         from liame.ai_model_price where provider = 'anthropic' and model = 'claude-sonnet-5-5' order by valid_from`,
    );
    expect(linhas).toEqual([
      // A da página de 02/10/2026: o custo já registrado com ela não muda.
      { valid_from: '2026-10-01', input: 2_000_000, output: 10_000_000, cache_read: 200_000, write_5m: 2_500_000, write_1h: 4_000_000 },
      // A da página de 28/10/2026: só a leitura do cache mudou.
      { valid_from: '2026-10-28', input: 2_000_000, output: 10_000_000, cache_read: 100_000, write_5m: 2_500_000, write_1h: 4_000_000 },
    ]);
    // A que o gateway usa hoje, pela mesma regra dele: a mais nova que já começou.
    const [hoje] = await ownerQuery<{ cache_read: number }>(
      `select cache_read_usd_micros_per_mtok::int as cache_read from liame.ai_model_price
        where provider = 'anthropic' and model = 'claude-sonnet-5-5' and valid_from <= (now() at time zone 'UTC')::date
        order by valid_from desc limit 1`,
    );
    expect(hoje).toEqual({ cache_read: 100_000 });
  });

  it('o Haiku 5.5 entra com a faixa do prompt longo; a faixa vem inteira ou não vem, e rodar de novo não duplica (migration 0089)', async () => {
    const sql = readFileSync(resolve(MIGRATIONS, '0089_preco_do_haiku_por_faixa.sql'), 'utf8');
    await ownerQuery(sql);
    await ownerQuery(sql);
    const linhas = await ownerQuery<Record<string, number | string>>(
      `select to_char(valid_from, 'YYYY-MM-DD') as valid_from, input_usd_micros_per_mtok::int as input, output_usd_micros_per_mtok::int as output,
              cache_read_usd_micros_per_mtok::int as cache_read, cache_write_5m_usd_micros_per_mtok::int as write_5m,
              cache_write_1h_usd_micros_per_mtok::int as write_1h, long_prompt_above_tokens as acima_de,
              long_input_usd_micros_per_mtok::int as l_input, long_output_usd_micros_per_mtok::int as l_output,
              long_cache_read_usd_micros_per_mtok::int as l_cache_read, long_cache_write_5m_usd_micros_per_mtok::int as l_write_5m,
              long_cache_write_1h_usd_micros_per_mtok::int as l_write_1h
         from liame.ai_model_price where provider = 'anthropic' and model = 'claude-haiku-5-5' order by valid_from`,
    );
    expect(linhas).toEqual([
      {
        valid_from: '2026-10-29', input: 100_000, output: 500_000, cache_read: 10_000, write_5m: 125_000, write_1h: 200_000,
        acima_de: 100_000, l_input: 500_000, l_output: 2_500_000, l_cache_read: 50_000, l_write_5m: 625_000, l_write_1h: 1_000_000,
      },
    ]);
    // Os outros modelos da distribuição seguem sem faixa (o preço é o mesmo em todo o contexto).
    const comFaixa = await ownerQuery<{ model: string }>(
      `select model from liame.ai_model_price where provider = 'anthropic' and long_prompt_above_tokens is not null group by model order by model collate "C"`,
    );
    expect(comFaixa).toEqual([{ model: 'claude-haiku-5-5' }]);

    // A restrição (V119): a faixa pela metade, o limite zerado e o preço negativo não entram; a inteira entra.
    const gravar = (faixa: string) =>
      ownerQuery(
        `select set_config('app.scope', 'sistema', true);
         insert into liame.ai_model_price (id, provider, model, valid_from, input_usd_micros_per_mtok, output_usd_micros_per_mtok,
                cache_read_usd_micros_per_mtok, cache_write_5m_usd_micros_per_mtok, cache_write_1h_usd_micros_per_mtok,
                long_prompt_above_tokens, long_input_usd_micros_per_mtok, long_output_usd_micros_per_mtok,
                long_cache_read_usd_micros_per_mtok, long_cache_write_5m_usd_micros_per_mtok, long_cache_write_1h_usd_micros_per_mtok, source, checked_on)
         values (gen_random_uuid(), 'teste', 'faixa-0089', '2026-10-29', 1, 1, 1, 1, 1, ${faixa}, 'https://exemplo.test/precos', '2026-10-29')`,
      );
    await expect(gravar('100000, 5, 5, 5, 5, null')).rejects.toThrow(/ai_model_price_faixa_check/);
    await expect(gravar('0, 5, 5, 5, 5, 5')).rejects.toThrow(/ai_model_price_faixa_check/);
    await expect(gravar('100000, 5, -1, 5, 5, 5')).rejects.toThrow(/ai_model_price_faixa_check/);
    await gravar('100000, 5, 5, 5, 5, 5');
    await ownerQuery(`select set_config('app.scope', 'sistema', true); delete from liame.ai_model_price where provider = 'teste' and model = 'faixa-0089'`);
  });
});
