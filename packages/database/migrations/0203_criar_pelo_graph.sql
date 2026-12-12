-- 0203 · Criar a imagem e o vídeo do zero pela franquia do DMS Graph, e o símbolo de IA (A7, W15g; `docs/plano-a7.md`
-- §3.1; protótipo P54, aprovado em 11/12/2026 com o símbolo em forma de chip; decisões D-A7-126 a D-A7-141; o contrato
-- do DMS Graph 1.9.0, `docs/base-conhecimento.md` §11).
-- (1) `content_plan_item`: a FONTE da criação (`chave`, a chave de IA da empresa, como na W15d; `graph`, a franquia do DMS
--     Graph), o pedido que o Criativo escreveu ao gerador, guardado ANTES de chamar o Graph (a nova tentativa manda o mesmo
--     pedido com a mesma chave de repetição: com outro, o Graph recusaria, D-A7-132), e o número da tarefa do vídeo no Graph
--     com a hora do pedido (a consulta a cada 15 segundos e o prazo de 10 minutos contam dela). A criação de antes desta
--     migration foi toda pela chave. Um índice parcial acha o vídeo do Graph em curso da empresa (um por vez, D-A7-132).
-- (2) `brand_photo`: a fonte da mídia criada, se ela sai com o símbolo de IA (`ai_mark`, D-A7-137: tirar e pôr não cria de
--     novo nem gasta) e a cópia com o símbolo ao lado do original (`ai_mark_key` e `ai_mark_bytes`; o original fica sem
--     ele, D-A7-137 e D-A7-138). A mídia criada pronta que sai com o símbolo tem a cópia (o que a tela diz é o que sai).
--     Só na mídia criada do zero: a foto real ajustada pelo DMS Graph nunca leva o símbolo (D-A7-136).
-- (3) `brand.ai_mark_default`: o padrão de Minha marca, "Pôr o símbolo de IA na mídia criada do zero", ligado de fábrica.
-- (4) `social_post.ai_mark`: se o post saiu com o símbolo (D-A7-141, a medida do alcance no piloto). Preso na hora do post,
--     como a foto: nulo no post sem mídia criada.
-- (5) As rotas de modelo do caminho do Graph, EM RASCUNHO (D-A7-134): `criar_imagem_graph` e `criar_video_graph`, no
--     provedor `dms_graph`, com o modelo que o Graph usa por padrão (a resposta não diz qual foi: a DMS avisa a troca pelo
--     Hub). Duas rodadas aprovadas seguidas, pela conta de teste da DMS no Graph, antes de uma migration publicar.
-- (6) Os preços do caminho do Graph: zero em dólar para o Liame. A criação conta na franquia da empresa (imagens e segundos
--     de vídeo), que é da DMS; a linha existe porque o gateway não chama modelo sem preço cadastrado.
-- Nenhuma tabela nova: as colunas vivem em tabelas com RLS forçada e já classificadas em `data-classes.ts`. Idempotente;
-- uma transação por arquivo (ADR-018). Sem `drop`.

-- ------------------------------------------------------------ (1) o item

alter table liame.content_plan_item add column if not exists ai_create_source text;
alter table liame.content_plan_item add column if not exists ai_create_prompt text;
alter table liame.content_plan_item add column if not exists ai_create_graph_task uuid;
alter table liame.content_plan_item add column if not exists ai_create_graph_at timestamptz;

-- As linhas com RLS forçada só mudam no escopo do sistema (V20).
select set_config('app.scope', 'sistema', true);
update liame.content_plan_item set ai_create_source = 'chave' where ai_create_status is not null and ai_create_source is null;

do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan_item'::regclass and conname = 'content_plan_item_fonte_check') then
    alter table liame.content_plan_item add constraint content_plan_item_fonte_check
      check ((ai_create_source is null or ai_create_source in ('chave', 'graph'))
             and (ai_create_status is null or ai_create_source is not null)
             and (ai_create_prompt is null or char_length(ai_create_prompt) between 1 and 1500)
             and (ai_create_graph_task is null or (ai_create_source = 'graph' and ai_create_kind = 'video' and ai_create_graph_at is not null))
             and (ai_create_graph_at is null or ai_create_graph_task is not null));
  end if;
end $$;

create index if not exists idx_content_plan_item_graph_em_curso on liame.content_plan_item (tenant_id)
  where ai_create_graph_task is not null and ai_create_status = 'fazendo';

-- ------------------------------------------------------------ (2) a mídia

alter table liame.brand_photo add column if not exists ai_created_source text;
alter table liame.brand_photo add column if not exists ai_mark boolean;
alter table liame.brand_photo add column if not exists ai_mark_key text;
alter table liame.brand_photo add column if not exists ai_mark_bytes bigint;

update liame.brand_photo set ai_created_source = 'chave', ai_mark = false where ai_created_at is not null and ai_created_source is null;

do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'liame.brand_photo'::regclass and conname = 'brand_photo_simbolo_check') then
    alter table liame.brand_photo add constraint brand_photo_simbolo_check
      check ((ai_created_at is null and ai_created_source is null and ai_mark is null and ai_mark_key is null and ai_mark_bytes is null)
             or (ai_created_at is not null and ai_created_source in ('chave', 'graph') and ai_mark is not null
                 and (ai_mark_key is null) = (ai_mark_bytes is null)
                 and (ai_mark_key is null or char_length(ai_mark_key) between 1 and 500)
                 and (ai_mark_bytes is null or ai_mark_bytes > 0)
                 and (status <> 'pronta' or ai_mark = false or ai_mark_key is not null)));
  end if;
end $$;

-- ------------------------------------------------------------ (3) o padrão de Minha marca

alter table liame.brand add column if not exists ai_mark_default boolean not null default true;

-- ------------------------------------------------------------ (4) o post

alter table liame.social_post add column if not exists ai_mark boolean;

-- (5) As rotas de modelo do caminho do Graph, em rascunho
insert into liame.ai_model_route (id, task, version, status, purpose, provider, model, effort, max_output_tokens, timeout_ms,
                                  max_cost_usd_micros, fallback, eval_threshold, eval_score, created_by, deployed_at)
select v.id::uuid, v.task, 1, 'rascunho', v.purpose, 'dms_graph', v.model, null, 8000, v.timeout_ms, 1,
       '[]'::jsonb, 0.95, null, 'distribuição: W15g, em avaliação até os evals pelo DMS Graph (migration 0203)', null
  from (values
    ('019b0d00-0000-7000-8000-000000002041', 'criar_imagem_graph', 'imagem', 'gemini-nano-banana-2.1', 75000),
    ('019b0d00-0000-7000-8000-000000002042', 'criar_video_graph', 'video', 'gemini-omni-1.2-flash', 600000)
  ) as v(id, task, purpose, model, timeout_ms)
on conflict do nothing;

-- (6) Os preços do caminho do Graph
insert into liame.ai_model_price (id, provider, model, valid_from, input_usd_micros_per_mtok, output_usd_micros_per_mtok,
                                  cache_read_usd_micros_per_mtok, cache_write_5m_usd_micros_per_mtok, cache_write_1h_usd_micros_per_mtok,
                                  media_output_usd_micros_per_mtok, source, checked_on)
values
  ('019b0d00-0000-7000-8000-000000002043', 'dms_graph', 'gemini-nano-banana-2.1', '2026-12-11', 0, 0, 0, 0, 0, 0,
   'DMS Graph, contrato 1.9.0: criar_imagem conta 1 na franquia de imagem da empresa (base §11)', '2026-12-11'),
  ('019b0d00-0000-7000-8000-000000002044', 'dms_graph', 'gemini-omni-1.2-flash', '2026-12-11', 0, 0, 0, 0, 0, 0,
   'DMS Graph, contrato 1.9.0: criar_video conta os segundos na franquia de vídeo da empresa (base §11)', '2026-12-11')
on conflict (provider, model, valid_from) do nothing;

-- ------------------------------------------------------------ conferência

do $$ begin
  if (select count(*) from information_schema.columns where table_schema = 'liame' and table_name = 'content_plan_item'
       and column_name in ('ai_create_source', 'ai_create_prompt', 'ai_create_graph_task', 'ai_create_graph_at')) <> 4 then
    raise exception '0203: as colunas do Graph no item não entraram';
  end if;
  if (select count(*) from information_schema.columns where table_schema = 'liame' and table_name = 'brand_photo'
       and column_name in ('ai_created_source', 'ai_mark', 'ai_mark_key', 'ai_mark_bytes')) <> 4 then
    raise exception '0203: as colunas do símbolo na mídia não entraram';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'liame' and table_name = 'brand' and column_name = 'ai_mark_default'
                  and is_nullable = 'NO' and column_default = 'true') then
    raise exception '0203: o padrão do símbolo em Minha marca não entrou';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'liame' and table_name = 'social_post' and column_name = 'ai_mark') then
    raise exception '0203: o símbolo no post não entrou';
  end if;
  if (select count(*) from pg_constraint where conname in ('content_plan_item_fonte_check', 'brand_photo_simbolo_check')) <> 2 then
    raise exception '0203: as regras da fonte e do símbolo não entraram';
  end if;
  if not exists (select 1 from pg_indexes where schemaname = 'liame' and indexname = 'idx_content_plan_item_graph_em_curso') then
    raise exception '0203: o índice do vídeo do Graph em curso não entrou';
  end if;
  if exists (select 1 from liame.content_plan_item where ai_create_status is not null and ai_create_source is null) then
    raise exception '0203: ficou criação sem a fonte';
  end if;
  if (select count(*) from liame.ai_model_route where task in ('criar_imagem_graph', 'criar_video_graph') and provider = 'dms_graph'
       and created_by = 'distribuição: W15g, em avaliação até os evals pelo DMS Graph (migration 0203)') <> 2 then
    raise exception '0203: as rotas em rascunho do Graph não entraram';
  end if;
  -- Nenhuma das duas entra valendo por esta migration: só depois dos evals pelo Graph.
  if exists (select 1 from liame.ai_model_route where created_by = 'distribuição: W15g, em avaliação até os evals pelo DMS Graph (migration 0203)' and status <> 'rascunho') then
    raise exception '0203: uma rota do Graph entrou fora do rascunho';
  end if;
  if (select count(*) from liame.ai_model_price where provider = 'dms_graph' and model in ('gemini-nano-banana-2.1', 'gemini-omni-1.2-flash')
       and media_output_usd_micros_per_mtok = 0) <> 2 then
    raise exception '0203: os preços do caminho do Graph não entraram';
  end if;
  if (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'liame' and c.relname in ('content_plan_item', 'brand_photo', 'brand', 'social_post', 'ai_model_route', 'ai_model_price')
         and c.relrowsecurity and c.relforcerowsecurity) <> 6 then
    raise exception '0203: a segurança por linha forçada falta numa das tabelas';
  end if;
end $$;
