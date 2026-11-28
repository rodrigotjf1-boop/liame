-- 0173 · A fila do plano de conteúdo (PC5, parte 2; `docs/plano-conteudo.md` seção 7): o Estrategista monta o calendário
-- do plano pedido na 0172. O worker reserva o plano `montando` (SKIP LOCKED na linha que a reserva altera), conta as
-- tentativas recusadas com espera crescente e, na quinta, o plano falha com o motivo em `error`. O resumo do calendário
-- (uma ou duas frases do Estrategista) fica no plano.
-- (1) `content_plan.attempts`, `next_attempt_at` e `last_error` (a fila; `last_error` é o motivo interno, `error` é o que a
--     pessoa lê) e `summary` (o resumo do calendário).
-- (2) O índice da fila passa a seguir a próxima tentativa.
-- Nada muda para ninguém: sem a rota de modelo da tarefa `estrategista_conteudo` (entra depois do eval com modelo de
-- verdade), o plano volta para a fila sem chamar a IA e, se o primeiro dia passar, falha com o motivo.
-- Das empresas. Idempotente; uma transação por arquivo (ADR-018).

-- ------------------------------------------------------------ (1) as colunas da fila e o resumo

alter table liame.content_plan add column if not exists attempts smallint not null default 0;
alter table liame.content_plan add column if not exists next_attempt_at timestamptz;
alter table liame.content_plan add column if not exists last_error text;
alter table liame.content_plan add column if not exists summary text;

do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan'::regclass and conname = 'content_plan_tentativas') then
    alter table liame.content_plan add constraint content_plan_tentativas check (attempts between 0 and 20);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan'::regclass and conname = 'content_plan_ultimo_erro') then
    alter table liame.content_plan add constraint content_plan_ultimo_erro check (coalesce(length(last_error), 0) <= 200);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan'::regclass and conname = 'content_plan_resumo') then
    alter table liame.content_plan add constraint content_plan_resumo check (summary is null or length(summary) between 1 and 600);
  end if;
end $$;

-- ------------------------------------------------------------ (2) o índice da fila

drop index if exists liame.idx_content_plan_fila;
create index if not exists idx_content_plan_fila_proxima on liame.content_plan (coalesce(next_attempt_at, created_at)) where status = 'montando';

-- ------------------------------------------------------------ conferência

do $$ begin
  if (select count(*) from information_schema.columns
       where table_schema = 'liame' and table_name = 'content_plan' and column_name in ('attempts', 'next_attempt_at', 'last_error', 'summary')) <> 4 then
    raise exception '0173: as colunas da fila do plano de conteúdo não entraram';
  end if;
  if not exists (select 1 from pg_indexes where schemaname = 'liame' and indexname = 'idx_content_plan_fila_proxima') then
    raise exception '0173: o índice da fila do plano de conteúdo não entrou';
  end if;
end $$;
