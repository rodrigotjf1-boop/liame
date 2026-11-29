-- 0174 · Trocar um item do calendário (PC5, parte 3b; `docs/plano-conteudo.md` D-PC-23): a pessoa pede ao Estrategista 3
-- alternativas para um item do calendário que espera a aprovação e escolhe uma; até 20 trocas por plano.
-- (1) `content_plan.swaps_used`: quantas alternativas a pessoa já pediu no plano (o teto de 20 é da aplicação e do banco).
-- (2) `content_plan_item.alternatives_status` (`pedido`, `pronto` ou `falhou`), `alternatives` (até 3, conferidas pelo
--     código como o calendário), `alternatives_error` (o motivo para a pessoa) e `alternatives_requested_at` (a reserva
--     da fila do worker).
-- (3) O índice da fila das alternativas pedidas.
-- Nada muda para ninguém: sem a rota de modelo de `estrategista_conteudo`, o pedido de alternativas espera e, depois de
-- uma hora sem resposta, falha com o motivo (a troca volta para a pessoa pedir de novo).
-- Das empresas. Idempotente; uma transação por arquivo (ADR-018).

-- ------------------------------------------------------------ (1) as trocas do plano

alter table liame.content_plan add column if not exists swaps_used smallint not null default 0;
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan'::regclass and conname = 'content_plan_trocas') then
    alter table liame.content_plan add constraint content_plan_trocas check (swaps_used between 0 and 20);
  end if;
end $$;

-- ------------------------------------------------------------ (2) as alternativas de cada item

alter table liame.content_plan_item add column if not exists alternatives_status text;
alter table liame.content_plan_item add column if not exists alternatives jsonb;
alter table liame.content_plan_item add column if not exists alternatives_error text;
alter table liame.content_plan_item add column if not exists alternatives_requested_at timestamptz;
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan_item'::regclass and conname = 'content_plan_item_alternativas_situacao') then
    alter table liame.content_plan_item add constraint content_plan_item_alternativas_situacao check (alternatives_status is null or alternatives_status in ('pedido', 'pronto', 'falhou'));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan_item'::regclass and conname = 'content_plan_item_alternativas') then
    alter table liame.content_plan_item add constraint content_plan_item_alternativas check (alternatives is null or (jsonb_typeof(alternatives) = 'array' and jsonb_array_length(alternatives) between 1 and 3));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan_item'::regclass and conname = 'content_plan_item_alternativas_erro') then
    alter table liame.content_plan_item add constraint content_plan_item_alternativas_erro check (coalesce(length(alternatives_error), 0) <= 300);
  end if;
end $$;

-- ------------------------------------------------------------ (3) a fila das alternativas

create index if not exists idx_content_plan_item_alternativas on liame.content_plan_item (alternatives_requested_at) where alternatives_status = 'pedido';

-- ------------------------------------------------------------ conferência

do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'liame' and table_name = 'content_plan' and column_name = 'swaps_used')
     or (select count(*) from information_schema.columns
          where table_schema = 'liame' and table_name = 'content_plan_item'
            and column_name in ('alternatives_status', 'alternatives', 'alternatives_error', 'alternatives_requested_at')) <> 4 then
    raise exception '0174: as colunas das trocas do plano de conteúdo não entraram';
  end if;
  if not exists (select 1 from pg_indexes where schemaname = 'liame' and indexname = 'idx_content_plan_item_alternativas') then
    raise exception '0174: o índice da fila das alternativas não entrou';
  end if;
end $$;
