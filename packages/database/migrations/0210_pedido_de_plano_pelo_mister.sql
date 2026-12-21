-- 0210 · O pedido do próximo plano de conteúdo pelo Mister do Regem (P55; `docs/plano-conteudo.md` §20; D-PC-97 a D-PC-102,
-- aprovadas pelo dono em 21/12/2026 com as recomendadas). O presidente da loja pede "um igual" pelo WhatsApp do Mister; o
-- Regem guarda o pedido e avisa (o aviso é só gatilho); o Liame busca o pedido pela ligação da loja (a permissão
-- `marketing.plano.atender`), cria o plano pelo mesmo serviço da tela, com o limite de custo e o de pedidos por mês, e
-- responde. O plano nasce montando e espera a aprovação de sempre: nada publica sozinho.
-- (1) `mister_plan_setting`: a escolha de cada marca, DESLIGADA de nascença: ligado ou não, o limite de IA por plano (US$ 1,00
--     de início, D-PC-99), os pedidos por mês (3 de início) e quem ligou (o plano fica em nome dessa pessoa). Sem a linha, a
--     marca vale como desligada, com os limites de início.
-- (2) `mister_plan_turn`: a vez de cada loja do Regem na leitura dos pedidos (a fila: `next_at`, SKIP LOCKED na própria linha;
--     a hora do último aviso, que põe a loja na vez na hora) e a parada pela recusa do Regem (403 `permissao-retirada`).
-- (3) `mister_plan_request`: cada pedido, UM por id do Regem (o índice único: o mesmo pedido nunca vira dois planos), os campos
--     dele (o período, os formatos, o objetivo e o produto), quem pediu (o nome, só para mostrar: nunca vai à IA), a situação, o
--     plano que nasceu (um plano é de um pedido só), o mês em que contou no limite e a resposta congelada com a fila dela.
-- Das empresas (RLS forçada). Idempotente; uma transação por arquivo (ADR-018). Sem semente e sem instrução destrutiva além das
-- políticas.

-- ------------------------------------------------------------ (1) a escolha da marca

create table if not exists liame.mister_plan_setting (
  brand_id        uuid primary key references liame.brand (id) on delete cascade,
  tenant_id       uuid not null references liame.organization (id) on delete cascade,
  enabled         boolean not null default false,
  -- Micros de dólar: o limite de IA de um plano pedido pelo Mister (D-PC-99).
  cost_limit_usd_micros bigint not null default 1000000,
  monthly_limit   smallint not null default 3,
  enabled_by      uuid references liame.app_user (id) on delete set null,
  enabled_at      timestamptz,
  updated_by      uuid references liame.app_user (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint mister_plan_setting_custo check (cost_limit_usd_micros between 100000 and 20000000),
  constraint mister_plan_setting_mes check (monthly_limit between 1 and 10),
  -- Ligada, a marca tem a hora em que ligou (quem ligou pode ter saído do Liame: o `set null` acima).
  constraint mister_plan_setting_ligada check (not enabled or enabled_at is not null)
);
create index if not exists idx_mister_plan_setting_tenant on liame.mister_plan_setting (tenant_id);

alter table liame.mister_plan_setting enable row level security;
alter table liame.mister_plan_setting force row level security;
drop policy if exists mister_plan_setting_isolamento on liame.mister_plan_setting;
create policy mister_plan_setting_isolamento on liame.mister_plan_setting
  using (tenant_id = liame.current_tenant_id() or liame.system_scope())
  with check (tenant_id = liame.current_tenant_id() or liame.system_scope());
grant select, insert, update on liame.mister_plan_setting to liame_app;

-- ------------------------------------------------------------ (2) a vez de cada loja

create table if not exists liame.mister_plan_turn (
  connected_account_id uuid primary key references liame.connected_account (id) on delete cascade,
  tenant_id       uuid not null references liame.organization (id) on delete cascade,
  brand_id        uuid not null references liame.brand (id) on delete cascade,
  -- A próxima leitura da lista de pedidos da loja (o aviso traz para agora; a reserva empurra para a frente).
  next_at         timestamptz not null,
  -- O último aviso do Regem: chegado no meio de uma leitura, ele põe a loja na vez de novo logo depois dela.
  notified_at     timestamptz,
  attempts        smallint not null default 0,
  last_error      text,
  last_state      text,
  -- O Regem respondeu 403 `permissao-retirada`: quando e o resumo (sha256) da credencial da loja naquela hora.
  paused_at       timestamptz,
  paused_credential text,
  checked_at      timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint mister_plan_turn_tentativas check (attempts between 0 and 1000),
  constraint mister_plan_turn_erro check (last_error is null or last_error ~ '^[a-z_]{2,40}$'),
  constraint mister_plan_turn_situacao check (last_state is null or last_state ~ '^[a-z_]{2,40}$'),
  constraint mister_plan_turn_parada check ((paused_at is null) = (paused_credential is null)),
  constraint mister_plan_turn_credencial check (paused_credential is null or paused_credential ~ '^[0-9a-f]{64}$')
);
create index if not exists idx_mister_plan_turn_fila on liame.mister_plan_turn (next_at);
create index if not exists idx_mister_plan_turn_tenant on liame.mister_plan_turn (tenant_id);
create index if not exists idx_mister_plan_turn_marca on liame.mister_plan_turn (brand_id);

alter table liame.mister_plan_turn enable row level security;
alter table liame.mister_plan_turn force row level security;
drop policy if exists mister_plan_turn_isolamento on liame.mister_plan_turn;
create policy mister_plan_turn_isolamento on liame.mister_plan_turn
  using (tenant_id = liame.current_tenant_id() or liame.system_scope())
  with check (tenant_id = liame.current_tenant_id() or liame.system_scope());
grant select, insert, update on liame.mister_plan_turn to liame_app;

-- ------------------------------------------------------------ (3) os pedidos

create table if not exists liame.mister_plan_request (
  id              uuid primary key,
  tenant_id       uuid not null references liame.organization (id) on delete cascade,
  brand_id        uuid not null references liame.brand (id) on delete cascade,
  connected_account_id uuid not null references liame.connected_account (id) on delete cascade,
  -- O id do pedido no Regem: um pedido só, uma linha só, no Liame inteiro.
  request_id      uuid not null,
  period_from     date not null,
  period_to       date not null,
  -- [{"formato": "foto", "quantidade": 6}], como o Regem manda (a forma é conferida antes de gravar).
  formats         jsonb not null,
  -- O objetivo e o produto como vieram: DADO de outro sistema, nunca instrução; o plano só usa o que o Liame conhece (D-PC-98).
  objective       text,
  highlight_name  text,
  -- O nome de quem pediu no Regem: só se mostra; nunca vai à IA nem a log.
  requester_name  text not null,
  requested_at    timestamptz not null,
  -- Até quando o Regem aceita a resposta.
  expires_at      timestamptz not null,
  status          text not null default 'recebido',
  -- O motivo do "não deu", da lista do Regem.
  reason          text,
  -- O motivo mais fino, do Liame, em código: a tela diz o que resolver (`sem_plano_anterior`, `periodo_longo`…).
  detail          text,
  -- O que do pedido não entrou no plano, em código (`objetivo_do_plano_atual`, `sem_o_produto`, `comeca_hoje`).
  notes           jsonb not null default '[]'::jsonb,
  -- O plano que nasceu deste pedido (o `ja_havia` não tem: o plano é de outro pedido).
  content_plan_id uuid references liame.content_plan (id) on delete set null,
  -- O primeiro dia do mês (no fuso da marca) em que o pedido contou no limite: só o que virou plano conta.
  counted_month   date,
  -- A fila do pedido: a próxima volta (criar, acompanhar a montagem ou responder); nula quando acabou.
  next_at         timestamptz,
  attempts        smallint not null default 0,
  last_error      text,
  -- A resposta congelada quando o desfecho sai (a repetição manda a mesma) e como ela terminou.
  answer          jsonb,
  answer_status   text,
  answered_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint mister_plan_request_periodo check (period_to >= period_from),
  constraint mister_plan_request_formatos check (jsonb_typeof(formats) = 'array' and jsonb_typeof(notes) = 'array'),
  constraint mister_plan_request_objetivo check (objective is null or objective ~ '^[a-z][a-z0-9_]{0,39}$'),
  constraint mister_plan_request_produto check (highlight_name is null or length(highlight_name) between 1 and 80),
  constraint mister_plan_request_nome check (length(requester_name) between 1 and 60),
  constraint mister_plan_request_situacao check (status in ('recebido', 'montando', 'pronto', 'nao_deu', 'ja_havia', 'vencido')),
  constraint mister_plan_request_motivo check (
    ((status = 'nao_deu') = (reason is not null))
    and (reason is null or reason in ('montagem_falhou', 'limite_do_mes', 'limite_de_custo', 'formato_desligado', 'conta_desconectada', 'funcao_desligada', 'outro'))),
  constraint mister_plan_request_detalhe check (detail is null or (reason is not null and detail ~ '^[a-z][a-z0-9_-]{1,59}$')),
  constraint mister_plan_request_mes check (counted_month is null or extract(day from counted_month) = 1),
  constraint mister_plan_request_tentativas check (attempts between 0 and 1000),
  constraint mister_plan_request_erro check (last_error is null or last_error ~ '^[a-z][a-z0-9_-]{1,59}$'),
  -- A resposta existe quando há desfecho (o vencido não tem o que responder), com a situação dela.
  constraint mister_plan_request_resposta check (
    ((answer is null) = (answer_status is null)) and (answer is null or jsonb_typeof(answer) = 'object')
    and ((status in ('pronto', 'nao_deu', 'ja_havia')) = (answer is not null))),
  constraint mister_plan_request_entrega check (answer_status is null or answer_status in ('pendente', 'entregue', 'vencida', 'recusada', 'sem_permissao', 'sem_acesso')),
  constraint mister_plan_request_entregue check (answer_status is null or (answer_status = 'entregue') = (answered_at is not null)),
  -- Na fila enquanto há o que fazer: criar, acompanhar ou responder.
  constraint mister_plan_request_vez check ((status in ('recebido', 'montando') or coalesce(answer_status = 'pendente', false)) = (next_at is not null))
);
-- O mesmo pedido nunca vira dois planos: a rotina grava com `on conflict do nothing`.
create unique index if not exists uq_mister_plan_request on liame.mister_plan_request (request_id);
-- Um plano é de um pedido só.
create unique index if not exists uq_mister_plan_request_plano on liame.mister_plan_request (content_plan_id) where content_plan_id is not null;
create index if not exists idx_mister_plan_request_fila on liame.mister_plan_request (next_at) where next_at is not null;
create index if not exists idx_mister_plan_request_tenant on liame.mister_plan_request (tenant_id);
-- A lista da tela (os últimos 90 dias) e a conta do mês, por marca.
create index if not exists idx_mister_plan_request_marca on liame.mister_plan_request (brand_id, requested_at desc);
create index if not exists idx_mister_plan_request_conta on liame.mister_plan_request (connected_account_id);
-- A limpeza dos antigos (os que acabaram há mais de 90 dias, como a lista da tela).
create index if not exists idx_mister_plan_request_antigos on liame.mister_plan_request (updated_at) where next_at is null;

alter table liame.mister_plan_request enable row level security;
alter table liame.mister_plan_request force row level security;
drop policy if exists mister_plan_request_isolamento on liame.mister_plan_request;
create policy mister_plan_request_isolamento on liame.mister_plan_request
  using (tenant_id = liame.current_tenant_id() or liame.system_scope())
  with check (tenant_id = liame.current_tenant_id() or liame.system_scope());
grant select, insert, update, delete on liame.mister_plan_request to liame_app;

-- ------------------------------------------------------------ conferência

do $$ begin
  if to_regclass('liame.mister_plan_setting') is null or to_regclass('liame.mister_plan_turn') is null or to_regclass('liame.mister_plan_request') is null then
    raise exception '0210: as tabelas do pedido de plano pelo Mister não entraram';
  end if;
  if (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'liame' and c.relname in ('mister_plan_setting', 'mister_plan_turn', 'mister_plan_request') and c.relrowsecurity and c.relforcerowsecurity) <> 3 then
    raise exception '0210: a RLS forçada do pedido de plano pelo Mister não entrou';
  end if;
  if (select count(*) from pg_policies where schemaname = 'liame' and tablename in ('mister_plan_setting', 'mister_plan_turn', 'mister_plan_request')) <> 3 then
    raise exception '0210: as políticas do pedido de plano pelo Mister não entraram';
  end if;
  if to_regclass('liame.uq_mister_plan_request') is null or to_regclass('liame.uq_mister_plan_request_plano') is null or to_regclass('liame.idx_mister_plan_request_fila') is null then
    raise exception '0210: os índices do pedido de plano pelo Mister não entraram';
  end if;
  if (select column_default from information_schema.columns where table_schema = 'liame' and table_name = 'mister_plan_setting' and column_name = 'enabled') is distinct from 'false' then
    raise exception '0210: a escolha da marca não nasce desligada';
  end if;
end $$;
