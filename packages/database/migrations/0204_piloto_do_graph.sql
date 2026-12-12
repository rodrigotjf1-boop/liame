-- 0204 · O piloto da criação pelo DMS Graph, sem a rodada paga (A7, W15g; D-A7-142, que muda a D-A7-134 por decisão do dono
-- em 12/12/2026; `plano-a7.md` §3.1 e §7).
-- O portão da W15g (D-A7-134) pedia duas rodadas aprovadas do eval, por uma conta de teste da DMS no Graph, antes de as rotas
-- do Graph saírem de `rascunho`. O dono decidiu em 12/12/2026 não usar conta de teste e fazer o piloto na empresa dele; como o
-- Graph aceita uma ligação viva por conta e aplicativo e entrega o segredo só no endereço de volta de produção, a rodada
-- automática nessa conta não tem como rodar do computador da distribuição (`andamento.md`, 12/12/2026). No lugar dela, o piloto:
-- as quatro rotas do caminho do Graph passam a valer, SEM a nota do eval (`eval_score` nulo), e a criação é conferida pelo dono,
-- peça a peça, antes de aprovar o plano (a aprovação é sempre de uma pessoa). As rodadas ficam para quando o Graph tiver a
-- ligação só de avaliação (o passo a passo no `andamento.md`).
-- As quatro: o Criativo que escreve o pedido (`criativo_criar`) e o Compliance da mídia criada (`compliance_criada`), as duas da
-- 0202, e os dois geradores do Graph (`criar_imagem_graph` e `criar_video_graph`), da 0203. Cada uma ganha a versão 2, igual à
-- 1 (o mesmo modelo, os mesmos limites), ativa e publicada; a 1, em rascunho, é aposentada. Os geradores pela chave da empresa
-- (`criar_imagem` e `criar_video`, Google e OpenAI) seguem em rascunho: esperam as rodadas da W15d.
-- Quem usa: só a empresa com a função `criacao_ia` ligada e o Graph conectado com a permissão de criar. Hoje, só a empresa do
-- piloto; nas outras, a `criacao_ia` só liga depois de valer a versão dos textos com a Política 7.23 (`docs/juridico/README.md`).
-- Idempotente: rodar de novo não acha mais a versão 1 em rascunho com a 2 faltando e não faz nada; a tarefa com outra rota ativa
-- (um banco de desenvolvimento com rota de teste) fica como está, como na 0113. Uma transação por arquivo (ADR-018).

-- As rotas são da distribuição, em tabela com RLS forçada (V20).
select set_config('app.scope', 'sistema', true);

-- (1) A versão 2 das quatro tarefas, ativa; a 1 sai do caminho
do $$
declare
  r record;
begin
  for r in
    select *
      from liame.ai_model_route
     where status = 'rascunho' and version = 1
       and task in ('criativo_criar', 'compliance_criada', 'criar_imagem_graph', 'criar_video_graph')
       and created_by in ('distribuição: W15d, em avaliação até os evals (migration 0202)',
                          'distribuição: W15g, em avaliação até os evals pelo DMS Graph (migration 0203)')
     order by task
       for update
  loop
    -- A versão seguinte já existe (outra rodada desta migration): não mexe.
    continue when exists (select 1 from liame.ai_model_route o where o.task = r.task and o.version = r.version + 1);
    -- Outra rota já vale na tarefa (rota de teste num banco de desenvolvimento): não a derruba.
    continue when exists (select 1 from liame.ai_model_route o where o.task = r.task and o.status = 'ativa');
    update liame.ai_model_route set status = 'aposentada' where id = r.id;
    insert into liame.ai_model_route (id, task, version, status, purpose, provider, model, effort, max_output_tokens, timeout_ms,
                                      max_cost_usd_micros, fallback, economy_provider, economy_model, eval_threshold, eval_score,
                                      created_by, deployed_at)
    values (
      case r.task
        when 'criativo_criar' then '019b0d00-0000-7000-8000-000000002051'::uuid
        when 'compliance_criada' then '019b0d00-0000-7000-8000-000000002052'::uuid
        when 'criar_imagem_graph' then '019b0d00-0000-7000-8000-000000002053'::uuid
        else '019b0d00-0000-7000-8000-000000002054'::uuid
      end,
      r.task, r.version + 1, 'ativa', r.purpose, r.provider, r.model, r.effort, r.max_output_tokens, r.timeout_ms,
      r.max_cost_usd_micros, r.fallback, r.economy_provider, r.economy_model, r.eval_threshold, null,
      'distribuição: piloto da criação pelo DMS Graph, sem a rodada paga (dono, 12/12/2026; migration 0204)', now()
    );
  end loop;
end $$;

-- ------------------------------------------------------------ conferência

do $$ begin
  -- Cada uma das quatro tem a versão 2 do piloto, ou outra rota valendo (banco de desenvolvimento com rota de teste).
  if exists (
    select 1 from unnest(array['criativo_criar', 'compliance_criada', 'criar_imagem_graph', 'criar_video_graph']) as t(task)
     where not exists (select 1 from liame.ai_model_route r where r.task = t.task and r.version = 2
                          and r.created_by = 'distribuição: piloto da criação pelo DMS Graph, sem a rodada paga (dono, 12/12/2026; migration 0204)')
       and not exists (select 1 from liame.ai_model_route r where r.task = t.task and r.status = 'ativa')
  ) then
    raise exception '0204: uma das quatro rotas do piloto não entrou';
  end if;
  -- A versão 2 é a 1 publicada: o mesmo provedor e modelo, sem nota do eval.
  if exists (
    select 1 from liame.ai_model_route v2
      join liame.ai_model_route v1 on v1.task = v2.task and v1.version = 1
     where v2.created_by = 'distribuição: piloto da criação pelo DMS Graph, sem a rodada paga (dono, 12/12/2026; migration 0204)'
       and (v2.provider <> v1.provider or v2.model <> v1.model or v2.eval_score is not null or v2.deployed_at is null
            or v1.status <> 'aposentada')
  ) then
    raise exception '0204: uma rota do piloto não é a da versão 1 publicada';
  end if;
  -- Os geradores pela chave da empresa seguem em avaliação (W15d).
  if exists (select 1 from liame.ai_model_route where task in ('criar_imagem', 'criar_video') and status = 'ativa' and created_by like 'distribuição:%') then
    raise exception '0204: um gerador pela chave da empresa entrou valendo';
  end if;
end $$;
