-- 0205 · As cinco formas de criar e a direção do plano (plano de conteúdo, PC18; `docs/plano-conteudo.md` §19.2, §19.6 e
-- §19.12; D-PC-83 a D-PC-85 e D-PC-91 a D-PC-93; protótipo P51, versão 3, aprovado pelo dono em 14/12/2026). Continua a
-- 0196 (os dois níveis de IA no material).
-- (1) A função `formas_e_direcao` (desligada): as formas 3 a 5, a direção e os modelos só valem com ela, e ela só liga com
--     o texto novo da Política 7.20 em vigor (a versão seguinte à de 18/01/2027; §19.13). Da distribuição.
-- (2) `content_plan.ai_level` ganha `completar` (3 · A IA completa o que falta), `misturar` (4 · Originais e criados pela IA)
--     e `tudo_ia` (5 · Tudo pela IA); `ai_share` guarda a parte da forma 4 (25, 50 ou 75, só nela);
--     `ai_adjust_originals`, o "Ajustar também os originais" (só nas formas 3 e 4). O nível do item (`content_plan_item.
--     ai_level`) não muda: na gaveta, o item continua com "Só o original" ou "Ajustes com IA".
-- (3) A direção no plano: `direction` (o texto da pessoa, até 4.000 letras), `direction_items` (a lista conferida da
--     leitura, até 20, que os agentes recebem como dado) e `direction_model_name` (o modelo usado ou guardado, até 60). O
--     texto fica com o plano, pelo prazo dele (Política, seção 9, no texto novo).
-- (4) `content_direction_reading`: a leitura da direção pelo Pesquisador em quarentena (D-PC-92), uma por "Ver o que o
--     Liame entendeu". **O texto não se guarda aqui**: só o sha256 dele (para o pedido provar que a leitura é do mesmo
--     texto), a lista conferida, quantas direções a conferência tirou, o custo e o plano que a usou primeiro (o custo entra
--     só nele). Vale 7 dias para pedir o plano; o expurgo diário (`leitura_da_direcao`) tira a vencida.
-- (5) `content_direction_model`: os modelos de direção da marca (D-PC-93), até 10 por marca (conferido pelo servidor com a
--     marca travada), o nome único na marca sem diferença de maiúsculas entre os não apagados. "Apagar" marca `deleted_at`
--     e o "Desfazer" vale por 1 dia; o expurgo diário (`modelo_de_direcao`) tira o apagado depois disso.
-- (6) A rota de modelo da tarefa nova `pesquisador_direcao` (o leitor da direção), com a nota das rodadas pagas do eval.
-- Classe: a leitura e o modelo ficam ligados a quem pediu e guardam texto da empresa: PERSONAL (`data-classes.ts`), com
-- os prazos acima. RLS forçada por empresa nas duas tabelas novas. Idempotente; uma transação por arquivo (ADR-018). A
-- regra do nível troca com `drop constraint if exists` + `add constraint` (como na 0195), pelo executor oficial.

select set_config('app.scope', 'sistema', true);

-- ------------------------------------------------------------ (1) a função

insert into liame.feature_flag (key, kind, default_value, description, owner, is_write)
values ('formas_e_direcao', 'boolean', 'false', 'Plano de conteúdo (PC18): as cinco formas de criar as peças (as formas 3 a 5 criam com IA o que falta), a direção do plano com a leitura do Pesquisador em quarentena e os modelos de direção da marca; liga só com o texto novo da Política 7.20 em vigor; da distribuição', 'social', false)
on conflict (key) do nothing;

-- ------------------------------------------------------------ (2) e (3) as formas e a direção no plano

alter table liame.content_plan add column if not exists ai_share smallint;
alter table liame.content_plan add column if not exists ai_adjust_originals boolean not null default false;
alter table liame.content_plan add column if not exists direction text;
alter table liame.content_plan add column if not exists direction_items jsonb;
alter table liame.content_plan add column if not exists direction_model_name text;

alter table liame.content_plan drop constraint if exists content_plan_nivel_da_ia;
alter table liame.content_plan add constraint content_plan_nivel_da_ia
  check ((ai_level is null or ai_level in ('originais', 'ajustes', 'completar', 'misturar', 'tudo_ia')) and ai_media_requests between 0 and 40);

do $$ begin
  -- A parte só na forma 4 (e sempre nela); o "Ajustar também os originais" só nas formas 3 e 4.
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan'::regclass and conname = 'content_plan_formas') then
    alter table liame.content_plan add constraint content_plan_formas check (
      (case when ai_level = 'misturar' then ai_share in (25, 50, 75) else ai_share is null end)
      and (not ai_adjust_originals or ai_level in ('completar', 'misturar'))
    );
  end if;
  -- A direção e a lista andam juntas; a lista tem até 20 direções; o nome do modelo só com a direção. Os `case` garantem a
  -- ordem: o tamanho da lista só é medido quando ela é uma lista.
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan'::regclass and conname = 'content_plan_direcao') then
    alter table liame.content_plan add constraint content_plan_direcao check (
      case
        when direction is null then direction_items is null and direction_model_name is null
        else char_length(direction) between 1 and 4000
             and (case when jsonb_typeof(direction_items) = 'array' then jsonb_array_length(direction_items) <= 20 else false end)
             and (direction_model_name is null or char_length(direction_model_name) between 1 and 60)
      end
    );
  end if;
end $$;

-- ------------------------------------------------------------ (4) a leitura da direção

create table if not exists liame.content_direction_reading (
  id              uuid primary key,
  tenant_id       uuid not null references liame.organization (id) on delete cascade,
  brand_id        uuid not null references liame.brand (id) on delete cascade,
  -- O sha256 (hex) do texto lido, depois de tirar os espaços das pontas: o pedido do plano prova que a leitura é dele.
  text_sha256     text not null,
  -- A lista conferida: até 20 direções `{text, status, who, reason, note}` (`ai/pesquisador/direcao.ts`).
  items           jsonb not null,
  -- Quantas direções a conferência tirou (link, @, dado pessoal, repetida, longa): só a contagem.
  discarded       smallint not null default 0,
  cost_usd_micros bigint not null default 0,
  -- O uso da chamada (`ai_usage.id`), para o suporte achar o registro; nulo se o uso não voltou.
  usage_id        uuid,
  -- O plano que usou a leitura primeiro: o custo entra só nele.
  plan_id         uuid references liame.content_plan (id) on delete set null,
  created_by      uuid references liame.app_user (id) on delete set null,
  created_at      timestamptz not null default now(),
  expires_at      timestamptz not null,
  constraint content_direction_reading_sha check (text_sha256 ~ '^[0-9a-f]{64}$'),
  constraint content_direction_reading_itens check (
    case when jsonb_typeof(items) = 'array' then jsonb_array_length(items) <= 20 else false end
  ),
  constraint content_direction_reading_contas check (discarded between 0 and 100 and cost_usd_micros >= 0),
  constraint content_direction_reading_prazo check (expires_at > created_at)
);
create index if not exists idx_content_direction_reading_tenant on liame.content_direction_reading (tenant_id);
create index if not exists idx_content_direction_reading_brand on liame.content_direction_reading (brand_id, created_at desc);
-- O expurgo: as leituras vencidas, pela data.
create index if not exists idx_content_direction_reading_prazo on liame.content_direction_reading (expires_at);

alter table liame.content_direction_reading enable row level security;
alter table liame.content_direction_reading force row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'liame' and tablename = 'content_direction_reading' and policyname = 'content_direction_reading_isolamento') then
    create policy content_direction_reading_isolamento on liame.content_direction_reading
      using (tenant_id = liame.current_tenant_id() or liame.system_scope())
      with check (tenant_id = liame.current_tenant_id() or liame.system_scope());
  end if;
end $$;
grant select, insert, update, delete on liame.content_direction_reading to liame_app;

-- ------------------------------------------------------------ (5) os modelos de direção da marca

create table if not exists liame.content_direction_model (
  id          uuid primary key,
  tenant_id   uuid not null references liame.organization (id) on delete cascade,
  brand_id    uuid not null references liame.brand (id) on delete cascade,
  name        text not null,
  body        text not null,
  created_by  uuid references liame.app_user (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  -- "Apagar" marca a hora; o "Desfazer" vale por 1 dia, e o expurgo tira o apagado depois.
  deleted_at  timestamptz,
  constraint content_direction_model_nome check (char_length(name) between 1 and 60 and name = btrim(name)),
  constraint content_direction_model_texto check (char_length(body) between 1 and 4000)
);
create index if not exists idx_content_direction_model_tenant on liame.content_direction_model (tenant_id);
-- O nome único na marca, sem diferença de maiúsculas, entre os que não foram apagados (V24: o 23505 vira 409).
create unique index if not exists uq_content_direction_model_nome on liame.content_direction_model (brand_id, lower(name)) where deleted_at is null;
-- O expurgo: os apagados, pela hora.
create index if not exists idx_content_direction_model_apagado on liame.content_direction_model (deleted_at) where deleted_at is not null;

alter table liame.content_direction_model enable row level security;
alter table liame.content_direction_model force row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'liame' and tablename = 'content_direction_model' and policyname = 'content_direction_model_isolamento') then
    create policy content_direction_model_isolamento on liame.content_direction_model
      using (tenant_id = liame.current_tenant_id() or liame.system_scope())
      with check (tenant_id = liame.current_tenant_id() or liame.system_scope());
  end if;
end $$;
grant select, insert, update, delete on liame.content_direction_model to liame_app;

-- ------------------------------------------------------------ (6) a rota do leitor da direção

-- A rota de modelo da tarefa nova (ADR-006 item 8; `evals/README.md`), no molde da 0200. Regra do produto: modelo só entra
-- numa tarefa depois de passar no eval dela, com duas rodadas aprovadas seguidas e o mesmo prompt.
-- As rodadas de 14/12/2026, autorizadas pelo dono (teto de US$ 15 na frente PC18–PC21), na chave do workspace de testes:
-- Sonnet 5.5, esforço baixo, só nos Estados Unidos (D-A3-13).
-- - `pesquisador_direcao` (prompt `pesquisador.direcao` v1; 17 casos): 17 de 17 e 17 de 17, com os mesmos arquivos da
--   avaliação nas duas rodadas. As duas primeiras (14 e 16 de 17) mostraram três regras pouco claras no prompt (o nome do
--   fundador, a pergunta no texto do post e a frequência), escritas antes da versão que foi ao ar, e um caso que pedia o
--   Estrategista onde a regra 3 do prompt dá a Social Media; o relato está em `evals/README.md`.
-- A rota entra com a nota da rodada de confirmação (1,0000). As quatro rodadas custaram perto de US$ 0,43.
-- A finalidade é `analise` ("Análise e decisão"): o Pesquisador lê a direção e devolve só a lista do que entendeu, sem
-- texto ao público. A saída é a da rodada (2.000 tokens; a resposta ficou perto de 160). O teto de custo é o de UMA leitura
-- inteira (4.000 letras e a resposta no limite de saída): perto de US$ 0,006 por chamada nas rodadas, com folga, 40000
-- micro-dólares. O tempo, 60 segundos. Sem reserva e sem modelo econômico: o Haiku 5.5 não foi medido nesta tarefa.
-- Nada muda para quem não ligou: a rota só é chamada na empresa com as funções `formas_e_direcao`, `plano_conteudo` e `ia`
-- ligadas e o Pesquisador ativo na marca, quando a pessoa toca "Ver o que o Liame entendeu". Se a tarefa já tiver outra
-- rota ativa (um banco de desenvolvimento com rota de teste), esta entra como rascunho, sem tirar a que está valendo. A
-- rota é da distribuição, em tabela com RLS forçada (V20). (O escopo de novo aqui: o teste das rotas reaplica só este bloco.)
select set_config('app.scope', 'sistema', true);

insert into liame.ai_model_route (id, task, version, status, purpose, provider, model, effort, max_output_tokens, timeout_ms,
                                  max_cost_usd_micros, fallback, eval_threshold, eval_score, created_by, deployed_at)
select v.id::uuid, v.task, 1, case when o.task is null then 'ativa' else 'rascunho' end, v.purpose, 'anthropic', 'claude-sonnet-5-5', 'low',
       v.max_output_tokens, v.timeout_ms, v.max_cost_usd_micros, '[]'::jsonb, 0.95, v.eval_score,
       'distribuição: evals de 14/12/2026 (migration 0205)', case when o.task is null then now() end
  from (values
    ('019afb00-0000-7000-8000-000000002051', 'pesquisador_direcao', 'analise', 2000, 60000, 40000, 1.0000)
  ) as v(id, task, purpose, max_output_tokens, timeout_ms, max_cost_usd_micros, eval_score)
  left join (select distinct task from liame.ai_model_route where status = 'ativa') o on o.task = v.task
on conflict do nothing;

-- ------------------------------------------------------------ conferência

do $$ begin
  if not exists (select 1 from liame.feature_flag where key = 'formas_e_direcao' and default_value = 'false') then
    raise exception '0205: a função formas_e_direcao não entrou desligada';
  end if;
  if (select count(*) from information_schema.columns where table_schema = 'liame' and table_name = 'content_plan'
       and column_name in ('ai_share', 'ai_adjust_originals', 'direction', 'direction_items', 'direction_model_name')) <> 5 then
    raise exception '0205: as colunas das formas e da direção no plano não entraram';
  end if;
  if (select count(*) from pg_constraint where conrelid = 'liame.content_plan'::regclass
       and conname in ('content_plan_nivel_da_ia', 'content_plan_formas', 'content_plan_direcao')) <> 3 then
    raise exception '0205: as regras das formas e da direção não entraram';
  end if;
  if position('tudo_ia' in (select pg_get_constraintdef(oid) from pg_constraint where conrelid = 'liame.content_plan'::regclass and conname = 'content_plan_nivel_da_ia')) = 0 then
    raise exception '0205: a regra do nível não tem as formas novas';
  end if;
  -- A leitura não guarda o texto da direção: só o sha256.
  if exists (select 1 from information_schema.columns where table_schema = 'liame' and table_name = 'content_direction_reading' and column_name in ('text', 'body', 'direction')) then
    raise exception '0205: a leitura da direção não guarda o texto';
  end if;
  if not exists (select 1 from pg_indexes where schemaname = 'liame' and indexname = 'uq_content_direction_model_nome') then
    raise exception '0205: o nome único do modelo de direção não entrou';
  end if;
  if (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'liame' and c.relname in ('content_direction_reading', 'content_direction_model', 'content_plan')
         and c.relrowsecurity and c.relforcerowsecurity) <> 3 then
    raise exception '0205: a segurança por linha forçada falta numa das tabelas';
  end if;
  if (select count(*) from pg_policies where schemaname = 'liame'
       and policyname in ('content_direction_reading_isolamento', 'content_direction_model_isolamento')) <> 2 then
    raise exception '0205: a política de isolamento falta numa das tabelas novas';
  end if;
  if not exists (select 1 from liame.ai_model_route where task = 'pesquisador_direcao' and created_by like 'distribuição:%' and eval_score >= eval_threshold) then
    raise exception '0205: a rota do leitor da direção não entrou com a nota do eval';
  end if;
end $$;
