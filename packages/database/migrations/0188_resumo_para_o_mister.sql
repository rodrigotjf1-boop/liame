-- 0188 · O resumo do marketing para o Mister do Regem (plano de conteúdo, PC10; `docs/plano-conteudo.md` §9, §10 e §13;
-- D-PC-12 a D-PC-14 e D-PC-40 a D-PC-49, aprovadas pelo dono em 28/11/2026 com o protótipo P49). O Liame monta por código
-- (nunca pela IA) os blocos A a I com os números que as telas dele mostram e manda ao Regem pela rota da PC11a de lá
-- (`POST /integracao/marketing/resumo`, permissão `marketing.resumo.enviar`, só pela ligação da loja): o resumo da semana na
-- segunda às 07:00, uma atualização pequena a cada dia e os avisos na hora (abrem e fecham pela chave). Só números
-- agregados, os links das telas do Liame e as sugestões: nenhum dado de cliente, texto de comentário ou de Direct, segredo
-- ou token.
-- (1) A função `resumo_mister`, desligada e de escrita (grava no Regem): nada sai para o Regem sem ela e sem a
--     `plano_conteudo`. Quem liga é o dono, por empresa.
-- (2) `marketing_summary_turn`: a vez de cada loja do Regem na rotina do resumo (a fila: `next_at`, SKIP LOCKED na própria
--     linha; a reserva empurra para a frente, a falha espera mais), a situação da última volta e a parada pela recusa do
--     Regem (403 `permissao-retirada`): quando e o resumo da credencial daquela hora (volta quando a credencial da loja muda
--     ou um dia depois, sem alarde).
-- (3) `marketing_summary_dispatch`: a fila durável do envio, um por loja, tipo e referência (o índice único: a rotina que
--     roda duas vezes não gera dois). O corpo congelado na geração (só o que o formato do Regem aceita), o resumo dele, o
--     estado do aviso (aberto ou fechado, desde quando), os blocos que ficaram de fora e por quê, a situação (`pendente`,
--     `gravado`, `ignorado`, `sem_permissao`, `sem_acesso`, `recusado` ou `vencido`), as tentativas, a próxima, o motivo
--     em código e, na recusa, a frase do Regem (é defeito do Liame: a distribuição vê), e o que o Regem respondeu (o id e
--     quando recebeu). "Enviado" só com o 200 do Regem conferido.
-- Das empresas (RLS forçada). Idempotente; uma transação por arquivo (ADR-018). Sem instrução destrutiva além das políticas.

-- A semente grava em tabela com RLS forçada (V20).
select set_config('app.scope', 'sistema', true);

-- ------------------------------------------------------------ (1) a função

insert into liame.feature_flag (key, kind, default_value, description, owner, is_write)
values ('resumo_mister', 'boolean', 'false', 'Resumo do marketing para o Mister do Regem (plano de conteúdo, PC10): o resumo da semana, a atualização do dia e os avisos, pela ligação da loja com a permissão marketing.resumo.enviar; junto com a função plano_conteudo; da distribuição', 'social', true)
on conflict (key) do nothing;

-- ------------------------------------------------------------ (2) a vez de cada loja

create table if not exists liame.marketing_summary_turn (
  connected_account_id uuid primary key references liame.connected_account (id) on delete cascade,
  tenant_id       uuid not null references liame.organization (id) on delete cascade,
  brand_id        uuid not null references liame.brand (id) on delete cascade,
  -- A próxima volta da rotina para a loja (a fila; a reserva empurra para a frente, e a falha espera mais).
  next_at         timestamptz not null,
  -- As falhas fora do previsto seguidas (zera na volta que dá certo) e a última, em código.
  attempts        smallint not null default 0,
  last_error      text,
  -- A situação da última volta, em código (`feito`, `desligada`, `sem_permissao`, `outra_loja_da_marca`, `parada`...).
  last_state      text,
  -- O Regem respondeu 403 `permissao-retirada`: quando e o resumo (sha256) da credencial da loja naquela hora.
  paused_at       timestamptz,
  paused_credential text,
  checked_at      timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint marketing_summary_turn_tentativas check (attempts between 0 and 1000),
  constraint marketing_summary_turn_erro check (last_error is null or last_error ~ '^[a-z_]{2,40}$'),
  constraint marketing_summary_turn_situacao check (last_state is null or last_state ~ '^[a-z_]{2,40}$'),
  -- A parada tem as duas coisas, ou nenhuma (o `is null` dos dois lados: o nulo nunca chega à comparação, V119).
  constraint marketing_summary_turn_parada check ((paused_at is null) = (paused_credential is null)),
  constraint marketing_summary_turn_credencial check (paused_credential is null or paused_credential ~ '^[0-9a-f]{64}$')
);
create index if not exists idx_marketing_summary_turn_fila on liame.marketing_summary_turn (next_at);
create index if not exists idx_marketing_summary_turn_tenant on liame.marketing_summary_turn (tenant_id);
create index if not exists idx_marketing_summary_turn_marca on liame.marketing_summary_turn (brand_id);

alter table liame.marketing_summary_turn enable row level security;
alter table liame.marketing_summary_turn force row level security;
drop policy if exists marketing_summary_turn_isolamento on liame.marketing_summary_turn;
create policy marketing_summary_turn_isolamento on liame.marketing_summary_turn
  using (tenant_id = liame.current_tenant_id() or liame.system_scope())
  with check (tenant_id = liame.current_tenant_id() or liame.system_scope());
grant select, insert, update on liame.marketing_summary_turn to liame_app;

-- ------------------------------------------------------------ (3) a fila do envio

create table if not exists liame.marketing_summary_dispatch (
  id              uuid primary key,
  tenant_id       uuid not null references liame.organization (id) on delete cascade,
  brand_id        uuid not null references liame.brand (id) on delete cascade,
  connected_account_id uuid not null references liame.connected_account (id) on delete cascade,
  -- `semana`, `dia` ou `aviso`, e a referência do Regem (semana: a segunda; dia: o último dia; aviso: a chave).
  kind            text not null,
  reference       text not null,
  period_from     date,
  period_to       date,
  -- A hora em que o Liame gerou o corpo (vai no `gerado_em`; a repetição manda a mesma, e o Regem responde igual).
  generated_at    timestamptz not null,
  body            jsonb not null,
  body_hash       text not null,
  -- O aviso: aberto ou fechado, desde quando foi visto e o resumo do que ele diz (a quantidade, o prazo).
  notice_state    text,
  notice_since    timestamptz,
  notice_hash     text,
  -- Os blocos que ficaram de fora, com o motivo em código (`{"objetivo": "realizado_da_meta_nao_calculado"}`).
  missing         jsonb not null default '{}'::jsonb,
  status          text not null,
  attempts        smallint not null default 0,
  next_at         timestamptz,
  last_error      text,
  -- A frase da recusa do Regem (409, 413, 422) ou da conferência antes de sair: defeito do Liame, a distribuição vê.
  error_detail    text,
  regem_id        text,
  regem_received_at timestamptz,
  sent_at         timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint marketing_summary_dispatch_tipo check (kind in ('semana', 'dia', 'aviso')),
  constraint marketing_summary_dispatch_referencia check (reference ~ '^[a-z0-9][a-z0-9._:-]{0,79}$'),
  -- A semana e o dia têm o período; o aviso, não (os dois `is null` comparados: o nulo nunca chega ao `=`, V119).
  constraint marketing_summary_dispatch_periodo check (
    ((kind = 'aviso') = (period_from is null)) and ((period_from is null) = (period_to is null))
    and (period_from is null or period_to >= period_from)),
  -- O aviso tem o estado e o "desde"; os outros, nenhum dos dois.
  constraint marketing_summary_dispatch_aviso check (
    ((kind = 'aviso') = (notice_state is not null)) and ((notice_state is null) = (notice_since is null))
    and (notice_state is null or notice_state in ('aberto', 'fechado'))),
  constraint marketing_summary_dispatch_corpo check (jsonb_typeof(body) = 'object' and jsonb_typeof(missing) = 'object'),
  constraint marketing_summary_dispatch_resumo check (body_hash ~ '^[0-9a-f]{64}$' and (notice_hash is null or notice_hash ~ '^[0-9a-f]{64}$')),
  constraint marketing_summary_dispatch_situacao check (status in ('pendente', 'gravado', 'ignorado', 'sem_permissao', 'sem_acesso', 'recusado', 'vencido')),
  -- Só a pendente tem a próxima tentativa; a que o Regem gravou (ou ignorou) tem a hora do envio.
  constraint marketing_summary_dispatch_vez check ((status = 'pendente') = (next_at is not null)),
  constraint marketing_summary_dispatch_enviado check (status not in ('gravado', 'ignorado') or sent_at is not null),
  constraint marketing_summary_dispatch_tentativas check (attempts between 0 and 1000),
  -- Em código: o do Liame (`velho_demais`, `permissao_retirada`) ou o problema do Regem (`resumo-em-conflito`, `http_409`).
  constraint marketing_summary_dispatch_erro check (last_error is null or last_error ~ '^[a-z][a-z0-9_-]{1,59}$'),
  constraint marketing_summary_dispatch_frase check (error_detail is null or length(error_detail) between 1 and 500),
  constraint marketing_summary_dispatch_regem check (regem_id is null or length(regem_id) between 1 and 100)
);
-- Um por loja, tipo e referência (V24): a rotina grava com `on conflict`.
create unique index if not exists uq_marketing_summary_dispatch on liame.marketing_summary_dispatch (connected_account_id, kind, reference);
-- A fila: só as pendentes, pela próxima tentativa (a condição no `where`, com índice: V84 do Regem, V106 do Liame).
create index if not exists idx_marketing_summary_dispatch_fila on liame.marketing_summary_dispatch (next_at) where status = 'pendente';
create index if not exists idx_marketing_summary_dispatch_tenant on liame.marketing_summary_dispatch (tenant_id);
create index if not exists idx_marketing_summary_dispatch_marca on liame.marketing_summary_dispatch (brand_id);
-- A limpeza das antigas (as que acabaram há mais de 90 dias).
create index if not exists idx_marketing_summary_dispatch_antigas on liame.marketing_summary_dispatch (updated_at) where status <> 'pendente';

alter table liame.marketing_summary_dispatch enable row level security;
alter table liame.marketing_summary_dispatch force row level security;
drop policy if exists marketing_summary_dispatch_isolamento on liame.marketing_summary_dispatch;
create policy marketing_summary_dispatch_isolamento on liame.marketing_summary_dispatch
  using (tenant_id = liame.current_tenant_id() or liame.system_scope())
  with check (tenant_id = liame.current_tenant_id() or liame.system_scope());
grant select, insert, update, delete on liame.marketing_summary_dispatch to liame_app;

-- ------------------------------------------------------------ conferência

do $$ begin
  if not exists (select 1 from liame.feature_flag where key = 'resumo_mister' and default_value = 'false'::jsonb and is_write) then
    raise exception '0188: a função resumo_mister não entrou desligada e de escrita';
  end if;
  if to_regclass('liame.marketing_summary_turn') is null or to_regclass('liame.marketing_summary_dispatch') is null then
    raise exception '0188: as tabelas do resumo para o Mister não entraram';
  end if;
  if (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'liame' and c.relname in ('marketing_summary_turn', 'marketing_summary_dispatch') and c.relrowsecurity and c.relforcerowsecurity) <> 2 then
    raise exception '0188: a RLS forçada do resumo para o Mister não entrou';
  end if;
  if to_regclass('liame.uq_marketing_summary_dispatch') is null or to_regclass('liame.idx_marketing_summary_dispatch_fila') is null then
    raise exception '0188: os índices da fila do resumo não entraram';
  end if;
  if (select count(*) from pg_constraint where conrelid = 'liame.marketing_summary_dispatch'::regclass and conname like 'marketing_summary_dispatch_%') < 13 then
    raise exception '0188: as regras da fila do resumo não entraram';
  end if;
end $$;
