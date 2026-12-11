-- 0197 · A chave de IA da empresa (A7, W15a e W15e; `docs/plano-a7.md` §3.1, D-A7-110 a D-A7-124; protótipo P52):
-- o Dono informa a chave da conta da empresa num provedor do catálogo (a Anthropic para o texto; o Google e a OpenAI ficam
-- "Em avaliação" até os evals da W15d). A chave é conferida na hora, sem gerar conteúdo, e guardada no cofre (ADR-011).
-- (1) `ai_credential`: uma linha por chave informada. Guarda só o provedor, os 4 últimos caracteres, a situação, o teto
--     próprio do mês em dólar (microdólares), a reserva pelo Liame (só texto, nasce desligada, D-A7-114), o aceite do
--     nível pago do Google (D-A7-122) e as datas. **A chave mora no cofre** (`secret`, propósito `ia_chave_provedor`):
--     esta tabela nunca tem a chave, e a conferência no fim recusa uma coluna com o nome dela. Uma viva por provedor e
--     empresa (`status <> 'apagada'`). Trocar apaga a antiga e grava a nova na mesma transação (`replaced_by`).
-- (2) `ai_credential_notice`: as entregas dos e-mails ao Dono (W15e, D-A7-120): a chave informada, trocada, apagada, que
--     caiu, que voltou e o teto próprio (70% e 100%), uma vez por chave, aviso, evento e pessoa. Nasce `pendente` na
--     mesma transação do evento; o worker reserva (`enviando`), manda e marca, como o aviso do apagamento (0161).
-- (3) A permissão `ia_chave.gerenciar` só para o Dono (D-A7-110; fora do parceiro, no código) e a função `chave_ia`,
--     por empresa, desligada (D-A7-124).
-- RLS forçada por empresa. Idempotente; uma transação por arquivo (ADR-018). Sem `drop`.

create table if not exists liame.ai_credential (
  id                        uuid primary key,
  tenant_id                 uuid not null references liame.organization (id) on delete cascade,
  -- O provedor do catálogo (D-A7-112).
  provider                  text not null,
  -- O segredo no cofre. A apagada perde o segredo (o cofre o revoga na hora); o expurgo do cofre pode levá-lo depois.
  secret_id                 uuid references liame.secret (id) on delete set null,
  -- Só os 4 últimos caracteres, para a pessoa reconhecer a chave (D-A7-117).
  key_last4                 text not null,
  -- `conferida` (em uso), `recusada` (401, 403, vencida, vazada), `sem_credito` (402, cota, limite de gasto da conta da
  -- empresa) ou `apagada` (pelo Dono, ou trocada por outra).
  status                    text not null default 'conferida',
  -- O teto próprio do mês, em microdólares, estimado pela tabela de preços do Liame (D-A7-115). Obrigatório e > 0.
  monthly_limit_usd_micros  bigint not null,
  -- "Usar a do Liame se a minha cair" (D-A7-114): só o texto, nasce desligada.
  liame_fallback            boolean not null default false,
  -- O aceite do Dono de que a chave do Google é de um projeto com faturamento ativo (D-A7-122).
  paid_tier_accepted_at     timestamptz,
  created_by                uuid references liame.app_user (id) on delete set null,
  -- A última conferência que passou.
  verified_at               timestamptz not null,
  -- A última falha: o código em letras (`http_401`, `billing_error`, `insufficient_quota`…), nunca a mensagem do provedor.
  last_failure_code         text,
  failed_at                 timestamptz,
  deleted_at                timestamptz,
  deleted_by                uuid references liame.app_user (id) on delete set null,
  -- A chave nova que a substituiu (trocar).
  replaced_by               uuid references liame.ai_credential (id) on delete set null,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),
  constraint ai_credential_provedor check (provider in ('anthropic', 'google', 'openai')),
  constraint ai_credential_situacao check (status in ('conferida', 'recusada', 'sem_credito', 'apagada')),
  constraint ai_credential_final check (key_last4 ~ '^[A-Za-z0-9_-]{4}$'),
  constraint ai_credential_teto check (monthly_limit_usd_micros > 0 and monthly_limit_usd_micros <= 100000000000),
  constraint ai_credential_codigo check (last_failure_code is null or last_failure_code ~ '^[a-z0-9_.]{2,60}$'),
  -- A que caiu tem a hora da queda e o código.
  constraint ai_credential_caiu check ((status in ('recusada', 'sem_credito')) <= (failed_at is not null and last_failure_code is not null)),
  -- A apagada tem a hora; as outras, o segredo no cofre.
  constraint ai_credential_apagada check ((status = 'apagada') = (deleted_at is not null)),
  constraint ai_credential_segredo check (status = 'apagada' or secret_id is not null),
  -- A reserva pelo Liame é só do texto (a Anthropic).
  constraint ai_credential_reserva check (not liame_fallback or provider = 'anthropic'),
  -- O Google só com o aceite do nível pago.
  constraint ai_credential_google check (provider <> 'google' or paid_tier_accepted_at is not null)
);
create index if not exists idx_ai_credential_tenant on liame.ai_credential (tenant_id);
-- Uma chave viva por provedor e empresa (V24).
create unique index if not exists uq_ai_credential_viva on liame.ai_credential (tenant_id, provider) where status <> 'apagada';
-- A reconferência diária (W15e): as conferidas, pela última conferência.
create index if not exists idx_ai_credential_reconferir on liame.ai_credential (verified_at) where status = 'conferida';

alter table liame.ai_credential enable row level security;
alter table liame.ai_credential force row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'liame' and tablename = 'ai_credential' and policyname = 'ai_credential_isolamento') then
    create policy ai_credential_isolamento on liame.ai_credential
      using (tenant_id = liame.current_tenant_id() or liame.system_scope())
      with check (tenant_id = liame.current_tenant_id() or liame.system_scope());
  end if;
end $$;
grant select, insert, update on liame.ai_credential to liame_app;

create table if not exists liame.ai_credential_notice (
  id             uuid primary key,
  tenant_id      uuid not null references liame.organization (id) on delete cascade,
  credential_id  uuid not null references liame.ai_credential (id) on delete cascade,
  -- `informada`, `trocada`, `apagada`, `caiu`, `voltou`, `teto_70` ou `teto_100`.
  kind           text not null,
  -- O evento de que o aviso fala: `unico` (informada, trocada, apagada), a hora da queda ou da volta, o mês do teto.
  event_key      text not null,
  -- Só o que o e-mail precisa e que não está na linha da chave: o motivo da queda (`recusada`/`sem_credito`).
  reason         text,
  user_id        uuid not null references liame.app_user (id) on delete cascade,
  -- `pendente` (gravado com o evento), `enviando` (reservada por uma volta do worker; a que caiu no meio é retomada),
  -- `enviado` ou `falhou` (tenta de novo até o limite).
  status         text not null default 'pendente',
  attempts       integer not null default 0,
  -- O tipo do erro do envio (o nome da exceção), nunca o endereço nem a mensagem do provedor.
  error          text,
  claimed_at     timestamptz,
  sent_at        timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint ai_credential_notice_uma_vez unique (credential_id, kind, event_key, user_id),
  constraint ai_credential_notice_tipo check (kind in ('informada', 'trocada', 'apagada', 'caiu', 'voltou', 'teto_70', 'teto_100')),
  constraint ai_credential_notice_evento check (event_key ~ '^[A-Za-z0-9:._+-]{1,40}$'),
  constraint ai_credential_notice_motivo check (reason is null or reason in ('recusada', 'sem_credito')),
  constraint ai_credential_notice_situacao check (status in ('pendente', 'enviando', 'enviado', 'falhou')),
  constraint ai_credential_notice_tentativas check (attempts between 0 and 10),
  constraint ai_credential_notice_erro check (error is null or length(error) between 1 and 100),
  constraint ai_credential_notice_enviado check ((status = 'enviado') = (sent_at is not null))
);
create index if not exists idx_ai_credential_notice_tenant on liame.ai_credential_notice (tenant_id);
create index if not exists idx_ai_credential_notice_chave on liame.ai_credential_notice (credential_id);
-- A fila do worker: o que espera o envio.
create index if not exists idx_ai_credential_notice_fila on liame.ai_credential_notice (created_at) where status in ('pendente', 'enviando', 'falhou');

alter table liame.ai_credential_notice enable row level security;
alter table liame.ai_credential_notice force row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'liame' and tablename = 'ai_credential_notice' and policyname = 'ai_credential_notice_isolamento') then
    create policy ai_credential_notice_isolamento on liame.ai_credential_notice
      using (tenant_id = liame.current_tenant_id() or liame.system_scope())
      with check (tenant_id = liame.current_tenant_id() or liame.system_scope());
  end if;
end $$;
grant select, insert, update on liame.ai_credential_notice to liame_app;

-- ------------------------------------------------------------ a permissão e a função (sementes com RLS forçada: V20)

select set_config('app.scope', 'sistema', true);

insert into liame.role_permission (tenant_id, role_key, permission)
values (null, 'dono', 'ia_chave.gerenciar')
on conflict do nothing;

insert into liame.feature_flag (key, kind, default_value, description, owner, is_write)
values ('chave_ia', 'boolean', 'false', 'A chave de IA da empresa (A7, W15): o Dono informa a chave da conta da empresa num provedor do catálogo, guardada no cofre; o uso por ela fica fora da franquia, com teto próprio; da distribuição, por empresa', 'ia', false)
on conflict (key) do nothing;

-- ------------------------------------------------------------ conferência

do $$ begin
  if exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
              where n.nspname = 'liame' and c.relname in ('ai_credential', 'ai_credential_notice')
                and not (c.relrowsecurity and c.relforcerowsecurity)) then
    raise exception '0197: as tabelas da chave de IA não entraram com a RLS forçada';
  end if;
  if (select count(*) from pg_policies where schemaname = 'liame'
       and policyname in ('ai_credential_isolamento', 'ai_credential_notice_isolamento')) <> 2 then
    raise exception '0197: as políticas de isolamento da chave de IA não entraram';
  end if;
  if not exists (select 1 from pg_indexes where schemaname = 'liame' and indexname = 'uq_ai_credential_viva') then
    raise exception '0197: a regra de uma chave viva por provedor não entrou';
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'liame' and table_name in ('ai_credential', 'ai_credential_notice')
              and column_name in ('key', 'api_key', 'secret', 'plaintext', 'token', 'ciphertext')) then
    raise exception '0197: a chave mora no cofre, nunca numa coluna destas tabelas';
  end if;
  if not exists (select 1 from liame.role_permission where tenant_id is null and role_key = 'dono' and permission = 'ia_chave.gerenciar') then
    raise exception '0197: a permissão do Dono não entrou';
  end if;
  if not exists (select 1 from liame.feature_flag where key = 'chave_ia' and default_value = 'false'::jsonb) then
    raise exception '0197: a função chave_ia não entrou desligada';
  end if;
end $$;
