import type {
  ContentDirectionModel,
  ContentDirectionModelsResponse,
  ContentPlanDirectionReading,
  ContentPlanDirectionReadingRequest,
  DeletedContentDirectionModel,
} from '@liame/contracts';
import { type Database, uuidv7 } from '@liame/database';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { AiError, AiGateway } from '../ai/gateway.js';
import { naTransacaoDaEmpresa } from '../ai/na-empresa.js';
import { conferirDirecoes, type DescartesDaDirecao, LeituraDaDirecao, mensagemDaDirecao, shaDoTexto, textoComInstrucao, WORKFLOW_DA_DIRECAO } from '../ai/pesquisador/direcao.js';
import { situacaoDaFalha } from '../ai/pesquisador/legendas.js';
import { PESQUISADOR, PROMPT_PESQUISADOR_DIRECAO, TAREFA_PESQUISADOR_DIRECAO } from '../ai/pesquisador/prompt.js';
import { registrarRecusa } from '../ai/recusas.js';
import { funcionarioAtivo } from '../ai/registro/ativacao.js';
import { type AuthContext, currentTx } from '../context/request-context.js';
import { DATABASE } from '../database/database.module.js';
import { AppProblem } from '../errors/problems.js';
import { FlagService } from '../flags/flag.service.js';
import { REGRAS_DE_TEXTO_VERSAO } from '../policy/texto.js';
import { conferirModeloNovo, DIAS_DA_LEITURA, formasLigadas, HORAS_DO_DESFAZER, LIMITE_DE_MODELOS, nomeLimpo, planoDaDirecao } from './direcao-do-plano.js';
import { PlanoDeConteudoService } from './plano-de-conteudo.service.js';

// A direção do plano de conteúdo (PC18; `docs/plano-conteudo.md` §19.6; D-PC-91 a D-PC-93; protótipo P51 v3): o "Ver o que
// o Liame entendeu" (a leitura do Pesquisador em quarentena, conferida pelo código) e os modelos de direção da marca. Tudo
// sob a função `formas_e_direcao`. A leitura guarda só o sha256 do texto, a lista conferida e o custo; o texto fica com o
// plano, quando a pessoa pede o plano com ele.

const MS_DO_DIA = 86_400_000;

function empresaDe(auth: AuthContext): string {
  if (!auth.tenantId) throw new AppProblem(403, 'sem-empresa', 'Sem empresa ativa', 'Escolha uma empresa para continuar.');
  return auth.tenantId;
}

type LinhaDoModelo = { id: string; name: string; body: string; created_at: Date | string; updated_at: Date | string };

const paraOModelo = (l: LinhaDoModelo): ContentDirectionModel => ({
  id: l.id,
  name: l.name,
  text: l.body,
  created_at: new Date(l.created_at).toISOString(),
  updated_at: new Date(l.updated_at).toISOString(),
});

@Injectable()
export class DirecaoDoPlanoService {
  private readonly logger = new Logger('direcao-do-plano');

  constructor(
    @Inject(DATABASE) private readonly database: Database | null,
    private readonly flags: FlagService,
    private readonly gateway: AiGateway,
    private readonly planos: PlanoDeConteudoService,
  ) {}

  /** A função `formas_e_direcao` ligada para a marca (a lista e o detalhe do plano dizem à tela). */
  ligadas(auth: AuthContext, brandId: string): Promise<boolean> {
    return formasLigadas(this.flags, auth, brandId);
  }

  private async exigirLigadas(auth: AuthContext, brandId: string, campo: string): Promise<void> {
    if (await this.ligadas(auth, brandId)) return;
    const frase = 'A direção do plano ainda não está ligada para esta empresa. Peça o plano sem ela.';
    throw new AppProblem(409, 'funcao-desligada', 'Função desligada', frase, {}, [{ path: campo, message: frase }]);
  }

  /**
   * "Ver o que o Liame entendeu": a leitura da direção pelo Pesquisador em quarentena. A marca, as funções, a loja, o
   * período e o mix do pedido são conferidos como no pedido do plano, numa transação curta; a chamada ao modelo vem depois,
   * sem transação aberta (a rota é `@SemTransacao`), pelo gateway (a flag `ia`, a trava, a rota da tarefa, o limite de quem
   * pede e o teto da empresa). O texto que a regra do código pega como ordem não vai à IA. A leitura que deu certo grava só o
   * sha256 do texto, a lista conferida, quantas a conferência tirou e o custo, e vale 7 dias para pedir o plano. Sem a
   * leitura, a resposta diz o motivo (`status`) e o plano sai sem a direção.
   */
  async ler(auth: AuthContext, body: ContentPlanDirectionReadingRequest, agora = new Date()): Promise<ContentPlanDirectionReading> {
    if (!this.database) throw new Error('direcao: sem banco');
    const database = this.database;
    const tenantId = empresaDe(auth);
    const texto = body.text.trim();
    if (!texto) {
      const frase = 'Escreva a direção antes de pedir a leitura.';
      throw new AppProblem(422, 'direcao-vazia', 'Direção vazia', frase, {}, [{ path: 'text', message: frase }]);
    }
    const lido = await naTransacaoDaEmpresa(database, { tenantId, userId: auth.userId }, async () => {
      await this.planos.conferirPedido(auth, body, agora);
      await this.exigirLigadas(auth, body.brand_id, 'text');
      const pesquisador = await funcionarioAtivo(currentTx(), { tenantId, brandId: body.brand_id, agentKey: PESQUISADOR.key, ativoPorPadrao: PESQUISADOR.ativoPorPadrao });
      return { pesquisador };
    });
    const sem = (status: string, custo = 0): ContentPlanDirectionReading => ({
      id: null,
      status,
      items: [],
      discarded: 0,
      ai_cost_usd: custo / 1_000_000,
      read_at: agora.toISOString(),
      expires_at: null,
    });
    if (!lido.pesquisador) return sem('pesquisador_desligado');
    // A primeira barreira, sem custo: o texto que tenta dar ordens à IA não vai a ela (o log leva só a marca).
    if (textoComInstrucao(texto)) {
      this.logger.warn(`direção da marca ${body.brand_id}: texto que tenta dar ordens (regra); nada dele é seguido`);
      return sem('instrucao');
    }
    const plano = planoDaDirecao(body.from, body.to, body.mix);
    let r: Awaited<ReturnType<AiGateway['structured']>>;
    try {
      r = await this.gateway.structured({
        tenantId,
        brandId: body.brand_id,
        userId: auth.userId,
        workflow: WORKFLOW_DA_DIRECAO,
        task: TAREFA_PESQUISADOR_DIRECAO,
        promptVersion: `${PROMPT_PESQUISADOR_DIRECAO.key}@${PROMPT_PESQUISADOR_DIRECAO.version}`,
        instructions: PROMPT_PESQUISADOR_DIRECAO.content,
        messages: [{ role: 'user', content: mensagemDaDirecao(texto, plano) }],
        schema: LeituraDaDirecao,
      });
    } catch (err) {
      // Só o código: a mensagem de um erro de fora poderia repetir o que foi enviado.
      const codigo = err instanceof AiError ? err.code : null;
      this.logger.warn(`direção da marca ${body.brand_id}: sem a leitura (${codigo ?? (err instanceof Error ? err.name : 'falha')})`);
      return sem(situacaoDaFalha(codigo), err instanceof AiError ? (err.detalhe.custoUsdMicros ?? 0) : 0);
    }
    const custo = r.costUsdMicros;
    const leitura = LeituraDaDirecao.safeParse(r.object);
    if (!leitura.success) return sem('falhou', custo);
    if (leitura.data.instrucao_no_texto) {
      this.logger.warn(`direção da marca ${body.brand_id}: o Pesquisador marcou texto que tenta dar ordens; nada dele é seguido; uso ${r.usageId}`);
      return sem('instrucao', custo);
    }
    const { itens, descartes } = conferirDirecoes(leitura.data, texto, plano);
    await this.registrarDescartes(tenantId, body.brand_id, auth.userId, r.usageId, descartes);
    const id = uuidv7();
    const vence = new Date(agora.getTime() + DIAS_DA_LEITURA * MS_DO_DIA);
    const tirou = Object.values(descartes).reduce((n, x) => n + x, 0);
    await naTransacaoDaEmpresa(database, { tenantId, userId: auth.userId }, () =>
      currentTx().execute(sql`
        insert into liame.content_direction_reading (id, tenant_id, brand_id, text_sha256, items, discarded, cost_usd_micros, usage_id, created_by, created_at, expires_at)
        values (${id}, ${tenantId}, ${body.brand_id}, ${shaDoTexto(texto)}, ${JSON.stringify(itens)}::jsonb, ${Math.min(100, tirou)}, ${custo}::bigint,
                ${r.usageId}, ${auth.userId}, ${agora.toISOString()}::timestamptz, ${vence.toISOString()}::timestamptz)`),
    );
    this.logger.log(`direção da marca ${body.brand_id}: ${itens.length} direção(ões); ${tirou} tirada(s) na conferência`);
    return { id, status: 'lida', items: itens, discarded: Math.min(100, tirou), ai_cost_usd: custo / 1_000_000, read_at: agora.toISOString(), expires_at: vence.toISOString() };
  }

  /** Uma linha por motivo, com quantas direções saíram (D-A3-15), sem o texto; dado pessoal é do Compliance. */
  private async registrarDescartes(tenantId: string, brandId: string, userId: string | null, usageId: string, d: DescartesDaDirecao): Promise<void> {
    const database = this.database;
    if (!database) return;
    for (const [motivo, n] of Object.entries(d)) {
      if (!n) continue;
      const pessoal = motivo === 'dado_pessoal';
      await registrarRecusa(database, {
        tenantId,
        brandId,
        userId,
        usageId,
        member: PESQUISADOR.key,
        workflow: WORKFLOW_DA_DIRECAO,
        kind: pessoal ? 'compliance' : motivo === 'numero' ? 'numero_fora' : motivo,
        rules: pessoal ? ['dado_pessoal'] : [],
        rulesVersion: pessoal ? REGRAS_DE_TEXTO_VERSAO : null,
        items: n,
      });
    }
  }

  /** Os modelos de direção da marca (D-PC-93), do mais novo ao mais antigo; com a função desligada, a lista vazia. */
  async modelos(auth: AuthContext, brandId: string): Promise<ContentDirectionModelsResponse> {
    const marca = await currentTx().execute<{ id: string }>(sql`select id from liame.brand where id = ${brandId} and archived_at is null`);
    if (!marca.rows[0]) throw new AppProblem(404, 'nao-encontrado', 'Não encontramos', 'Marca não encontrada nesta empresa.');
    const base = { brand_id: brandId, limit: LIMITE_DE_MODELOS };
    if (!(await this.ligadas(auth, brandId))) return { ...base, availability: { status: 'desligado_pela_liame' }, models: [] };
    const linhas = (
      await currentTx().execute<LinhaDoModelo>(sql`
        select id, name, body, created_at, updated_at from liame.content_direction_model
         where brand_id = ${brandId} and deleted_at is null
         order by created_at desc, id desc limit ${LIMITE_DE_MODELOS}`)
    ).rows;
    return { ...base, availability: { status: 'disponivel' }, models: linhas.map(paraOModelo) };
  }

  /** O modelo (não apagado, ou apagado se `apagado`), travado; 404 sem ele. */
  private async modelo(id: string, apagado: boolean): Promise<{ brand_id: string; name: string; deleted_at: Date | string | null }> {
    const r = await currentTx().execute<{ brand_id: string; name: string; deleted_at: Date | string | null }>(sql`
      select brand_id, name, deleted_at from liame.content_direction_model
       where id = ${id} and ${apagado ? sql`deleted_at is not null` : sql`deleted_at is null`}
       for update`);
    if (!r.rows[0]) throw new AppProblem(404, 'nao-encontrado', 'Não encontramos', 'Modelo de direção não encontrado nesta empresa.');
    return r.rows[0];
  }

  /** Muda o nome de um modelo da marca: o nome livre na marca (409 `modelo-repetido`). */
  async renomear(auth: AuthContext, id: string, nome: string): Promise<ContentDirectionModel> {
    const limpo = nomeLimpo(nome);
    if (!limpo) {
      const frase = 'Escreva o nome do modelo.';
      throw new AppProblem(422, 'nome-vazio', 'Nome vazio', frase, {}, [{ path: 'name', message: frase }]);
    }
    const m = await this.modelo(id, false);
    await this.exigirLigadas(auth, m.brand_id, 'name');
    if (m.name !== limpo) {
      const r = await currentTx().execute<{ repetido: boolean }>(sql`
        select exists (select 1 from liame.content_direction_model
                        where brand_id = ${m.brand_id} and deleted_at is null and id <> ${id} and lower(name) = lower(${limpo})) as repetido`);
      if (r.rows[0]?.repetido) {
        const frase = 'A marca já tem um modelo com esse nome. Escolha outro nome.';
        throw new AppProblem(409, 'modelo-repetido', 'Nome repetido', frase, {}, [{ path: 'name', message: frase }]);
      }
    }
    try {
      const r = await currentTx().execute<LinhaDoModelo>(sql`
        update liame.content_direction_model set name = ${limpo}, updated_at = now() where id = ${id}
        returning id, name, body, created_at, updated_at`);
      return paraOModelo(r.rows[0]!);
    } catch (e) {
      if ((e as { code?: string }).code === '23505') {
        const frase = 'A marca já tem um modelo com esse nome. Escolha outro nome.';
        throw new AppProblem(409, 'modelo-repetido', 'Nome repetido', frase, {}, [{ path: 'name', message: frase }]);
      }
      throw e;
    }
  }

  /** Apaga o modelo (marca a hora); ele volta com "Desfazer" por 1 dia, e o expurgo tira depois. */
  async apagar(auth: AuthContext, id: string, agora = new Date()): Promise<DeletedContentDirectionModel> {
    const m = await this.modelo(id, false);
    await this.exigirLigadas(auth, m.brand_id, 'id');
    await currentTx().execute(sql`update liame.content_direction_model set deleted_at = ${agora.toISOString()}::timestamptz where id = ${id}`);
    return { id, restorable_until: new Date(agora.getTime() + HORAS_DO_DESFAZER * 3_600_000).toISOString() };
  }

  /**
   * "Desfazer" o apagar, até 1 dia depois: o modelo volta se ainda cabe na marca (até 10) e o nome está livre (409
   * `modelos-no-limite` ou `modelo-repetido`); passado o dia, 409 `desfazer-vencido`.
   */
  async restaurar(auth: AuthContext, id: string, agora = new Date()): Promise<ContentDirectionModel> {
    const m = await this.modelo(id, true);
    await this.exigirLigadas(auth, m.brand_id, 'id');
    if (new Date(m.deleted_at!).getTime() + HORAS_DO_DESFAZER * 3_600_000 <= agora.getTime()) {
      throw new AppProblem(409, 'desfazer-vencido', 'Não dá mais para desfazer', 'O modelo foi apagado há mais de 1 dia e não volta mais.');
    }
    await conferirModeloNovo(currentTx(), m.brand_id, m.name, 'id', id);
    try {
      const r = await currentTx().execute<LinhaDoModelo>(sql`
        update liame.content_direction_model set deleted_at = null, updated_at = now() where id = ${id}
        returning id, name, body, created_at, updated_at`);
      return paraOModelo(r.rows[0]!);
    } catch (e) {
      if ((e as { code?: string }).code === '23505') {
        throw new AppProblem(409, 'modelo-repetido', 'Nome repetido', 'A marca já tem outro modelo com esse nome. Mude o nome dele antes de desfazer.');
      }
      throw e;
    }
  }
}
