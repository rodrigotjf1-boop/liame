-- 0196 · A IA no material (plano de conteúdo, PC15, parte 2; `docs/plano-conteudo.md` §18.4, §18.5, §18.6 e §18.8;
-- D-PC-71 e D-PC-82; protótipo P51): o nível de IA do plano e do item, o trabalho da IA na foto do item (a receita do
-- Criativo da mídia, a edição pelo DMS Graph e o Compliance da imagem) e "Refazer esta mídia".
-- (1) `content_plan.ai_level`: `originais` ("Só os originais") ou `ajustes` ("Ajustes com IA"); nula no plano de antes,
--     que vale como `originais`. O nível que mexe na mídia nunca começa sozinho: sem a escolha da pessoa, `originais`.
-- (2) `content_plan.ai_media_requests`: quantos "Refazer esta mídia" o plano já usou (até 40, D-PC-82).
-- (3) `content_plan_item.ai_level`: o nível do próprio item ("cada item pode mudar o nível na gaveta dele"); nula = o do
--     plano.
-- (4) `content_plan_item.ai_media_*`: o trabalho da IA na foto do item. `ai_media_status` (`na_fila`, `fazendo`, `feita`,
--     `mantida`, `original`, `barrada`, `falhou`) com o motivo (`ai_media_reason`), a explicação do Criativo, os passos da
--     receita como o código os conferiu (`ai_media_steps`), os problemas que o Compliance da imagem achou
--     (`ai_media_compliance`), o pedido da pessoa (`ai_media_request`, até 200 letras, com a chave do pedido), a versão
--     nova ao lado da atual (`ai_media_candidate_id`), quantos pedidos o item usou (até 5), as tentativas e a vez na fila
--     (`ai_media_next_at`, que a reserva empurra: o worker que cai no meio devolve o item à fila sozinho).
-- O pedido da pessoa é texto livre dela: a tabela já é PERSONAL em `data-classes.ts` (desde a 0193). As colunas vivem
-- nas tabelas do plano (RLS forçada desde a 0172); nenhuma tabela nova. Idempotente; uma transação por arquivo
-- (ADR-018). Sem `drop`.

alter table liame.content_plan add column if not exists ai_level text;
alter table liame.content_plan add column if not exists ai_media_requests smallint not null default 0;

alter table liame.content_plan_item add column if not exists ai_level text;
alter table liame.content_plan_item add column if not exists ai_media_status text;
alter table liame.content_plan_item add column if not exists ai_media_reason text;
alter table liame.content_plan_item add column if not exists ai_media_explanation text;
alter table liame.content_plan_item add column if not exists ai_media_steps jsonb;
alter table liame.content_plan_item add column if not exists ai_media_compliance text[];
alter table liame.content_plan_item add column if not exists ai_media_request text;
alter table liame.content_plan_item add column if not exists ai_media_request_key uuid;
alter table liame.content_plan_item add column if not exists ai_media_candidate_id uuid references liame.brand_photo (id) on delete set null;
alter table liame.content_plan_item add column if not exists ai_media_requests smallint not null default 0;
alter table liame.content_plan_item add column if not exists ai_media_attempts smallint not null default 0;
alter table liame.content_plan_item add column if not exists ai_media_next_at timestamptz;

do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan'::regclass and conname = 'content_plan_nivel_da_ia') then
    alter table liame.content_plan add constraint content_plan_nivel_da_ia
      check ((ai_level is null or ai_level in ('originais', 'ajustes')) and ai_media_requests between 0 and 40);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan_item'::regclass and conname = 'content_plan_item_ia_na_midia') then
    alter table liame.content_plan_item add constraint content_plan_item_ia_na_midia
      check ((ai_level is null or ai_level in ('originais', 'ajustes'))
             and (ai_media_status is null or ai_media_status in ('na_fila', 'fazendo', 'feita', 'mantida', 'original', 'barrada', 'falhou'))
             and (ai_media_reason is null or char_length(ai_media_reason) between 1 and 60)
             and (ai_media_explanation is null or char_length(ai_media_explanation) between 1 and 400)
             and (ai_media_request is null or char_length(ai_media_request) between 1 and 200)
             and ai_media_requests between 0 and 5
             and ai_media_attempts between 0 and 10
             and (ai_media_next_at is null or ai_media_status in ('na_fila', 'fazendo')));
  end if;
end $$;

-- A fila do worker da IA no material: só os itens que esperam a vez, pela hora da vez.
create index if not exists idx_content_plan_item_ia_na_fila on liame.content_plan_item (ai_media_next_at)
  where ai_media_status in ('na_fila', 'fazendo');

-- (5) As rotas de modelo das duas tarefas novas (ADR-006 item 8; `evals/README.md`), no molde da 0166. Regra do produto:
-- modelo só entra numa tarefa depois de passar no eval dela, com duas rodadas aprovadas seguidas e o mesmo prompt.
-- As rodadas de 07/12/2026, autorizadas pelo dono (teto de US$ 15 na PR), na chave do workspace de testes: Sonnet 5.5,
-- esforço baixo, só nos Estados Unidos (D-A3-13), as fotos desenhadas pelo eval indo como parte `file`, nenhuma foto de
-- gente de verdade.
-- - `compliance_imagem` (prompt `compliance.imagem` v2; 17 casos): 17 de 17 e 17 de 17 (a v1 deu 15 de 17: o produto maior,
--   que a v2 resolve comparando com o prato e contando as camadas, e um caso com uma cena que o desenho não fazia, ERR-288).
-- - `criativo_midia` (prompt `criativo.midia` v4; os arquivos `criativo_midia`, 14 casos, e `criativo_midia_pedido`, 11):
--   14 de 14 e 11 de 11, duas vezes. A v2 escrevia "sem texto, sem pessoas" no pedido (a regra do código o recusa, 10 de 11);
--   a v3 cortava em 1:1 a foto deitada do feed (13 de 14); a v4 diz as duas coisas.
-- As rotas entram com a nota da rodada de confirmação (1,0000). As rodadas da PR custaram perto de US$ 1,31.
-- A finalidade das duas é `analise` ("Análise e decisão"): nenhuma escreve texto ao público; a receita decide o que fazer
-- com a foto e o Compliance decide se a foto ajustada serve. A saída é a da rodada (600 tokens; a resposta fica perto de
-- 130). O teto de custo é o de UMA chamada com uma foto (a receita) ou duas (o antes e o depois): perto de US$ 0,007 nas
-- rodadas, com folga, 20000 micro-dólares. O tempo, 60 segundos. Sem reserva e sem modelo econômico: o Haiku 5.5 não foi
-- medido nestas tarefas.
-- Nada muda para quem não ligou: as rotas só são chamadas na empresa com as funções `criacao_ia` e `ia` ligadas, o nível
-- "Ajustes com IA" escolhido pela pessoa e o DMS Graph conectado com franquia. Se a tarefa já tiver outra rota ativa (um
-- banco de desenvolvimento com rota de teste), esta entra como rascunho, sem tirar a que está valendo.
-- As rotas são da distribuição, em tabela com RLS forçada (V20).
select set_config('app.scope', 'sistema', true);

insert into liame.ai_model_route (id, task, version, status, purpose, provider, model, effort, max_output_tokens, timeout_ms,
                                  max_cost_usd_micros, fallback, eval_threshold, eval_score, created_by, deployed_at)
select v.id::uuid, v.task, 1, case when o.task is null then 'ativa' else 'rascunho' end, v.purpose, 'anthropic', 'claude-sonnet-5-5', 'low',
       v.max_output_tokens, v.timeout_ms, v.max_cost_usd_micros, '[]'::jsonb, 0.95, v.eval_score,
       'distribuição: evals de 07/12/2026 (migration 0196)', case when o.task is null then now() end
  from (values
    ('019af500-0000-7000-8000-000000001961', 'criativo_midia', 'analise', 600, 60000, 20000, 1.0000),
    ('019af500-0000-7000-8000-000000001962', 'compliance_imagem', 'analise', 600, 60000, 20000, 1.0000)
  ) as v(id, task, purpose, max_output_tokens, timeout_ms, max_cost_usd_micros, eval_score)
  left join (select distinct task from liame.ai_model_route where status = 'ativa') o on o.task = v.task
on conflict do nothing;

-- ------------------------------------------------------------ conferência

do $$ begin
  if (select count(*) from information_schema.columns where table_schema = 'liame' and table_name = 'content_plan'
       and column_name in ('ai_level', 'ai_media_requests')) <> 2 then
    raise exception '0196: as colunas do nível de IA do plano não entraram';
  end if;
  if (select count(*) from information_schema.columns where table_schema = 'liame' and table_name = 'content_plan_item'
       and column_name in ('ai_level', 'ai_media_status', 'ai_media_reason', 'ai_media_explanation', 'ai_media_steps', 'ai_media_compliance',
                           'ai_media_request', 'ai_media_request_key', 'ai_media_candidate_id', 'ai_media_requests', 'ai_media_attempts', 'ai_media_next_at')) <> 12 then
    raise exception '0196: as colunas da IA no material do item não entraram';
  end if;
  if (select count(*) from pg_constraint where conname in ('content_plan_nivel_da_ia', 'content_plan_item_ia_na_midia')) <> 2 then
    raise exception '0196: as regras do nível de IA não entraram';
  end if;
  if not exists (select 1 from pg_indexes where schemaname = 'liame' and indexname = 'idx_content_plan_item_ia_na_fila') then
    raise exception '0196: o índice da fila da IA no material não entrou';
  end if;
  if (select count(distinct task) from liame.ai_model_route where task in ('criativo_midia', 'compliance_imagem')
       and created_by = 'distribuição: evals de 07/12/2026 (migration 0196)') <> 2 then
    raise exception '0196: as rotas da receita e do Compliance da imagem não entraram';
  end if;
  -- As colunas novas vivem em tabelas com a segurança por linha forçada: a conferência garante que continua assim.
  if (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'liame' and c.relname in ('content_plan', 'content_plan_item', 'ai_model_route')
         and c.relrowsecurity and c.relforcerowsecurity) <> 3 then
    raise exception '0196: a segurança por linha forçada falta numa das tabelas do plano ou das rotas';
  end if;
end $$;
