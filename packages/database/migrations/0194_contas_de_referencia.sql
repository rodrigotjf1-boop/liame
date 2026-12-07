-- 0194 · As contas de referência do plano de conteúdo (PC16, parte 1; `docs/plano-conteudo.md` §18.3 "A análise do nicho" e
-- D-PC-68): com a função `criacao_ia`, a pessoa indica no pedido do plano até 5 contas profissionais do Instagram
-- (concorrentes ou inspirações). O worker lê cada uma pelo Business Discovery da Meta (base §20.6 item 3), pela conexão da
-- própria marca, sem segurar o Estrategista, e o código calcula o padrão do nicho dos últimos 90 dias.
-- (1) `content_plan_reference`: uma linha por plano e conta, na ordem do pedido (`position`, de 1 a 5), com o @ já
--     normalizado (`username`: minúsculas, sem o "@", letras, números, ponto e sublinhado, até 30), a situação (`na_fila`,
--     `lida`, `nao_encontrada`, `sem_permissao`, `limite` ou `erro`), as tentativas e a próxima vez (a fila do worker, com
--     SKIP LOCKED na própria linha), o motivo em código (`last_error`) e o código da Meta (`meta_code`), os números públicos
--     da conta (`followers_count`, `media_count`), o padrão calculado (`pattern`: as contagens por formato, os posts por
--     semana, as horas no fuso da marca, os números de cada formato para as medianas e as hashtags mais usadas) e quando
--     foi lida (`read_at`).
-- **A legenda não se guarda**, nem as imagens, os vídeos, os endereços ou os ids das mídias de outra pessoa: só o padrão.
-- Guarda: 90 dias desde a leitura (ou desde o pedido, se nunca foi lida), pelo expurgo diário (`conta_referencia`); sai
-- também com o plano (`on delete cascade`). RLS forçada por empresa. Idempotente; uma transação por arquivo (ADR-018).
-- Sem `drop`: a política entra só se ainda não existe.

create table if not exists liame.content_plan_reference (
  id              uuid primary key,
  tenant_id       uuid not null references liame.organization (id) on delete cascade,
  plan_id         uuid not null references liame.content_plan (id) on delete cascade,
  -- A ordem em que a pessoa indicou a conta (de 1 a 5).
  position        smallint not null,
  -- O @ normalizado: minúsculas, sem o "@"; o formato do nome do Instagram.
  username        text not null,
  -- `na_fila` (espera a leitura), `lida`, `nao_encontrada` (não existe, não é profissional ou a Meta não devolve),
  -- `sem_permissao` (a conexão da Meta da marca não pode ler: reconectar), `limite` (a cota da Meta: espera e tenta de
  -- novo) ou `erro` (com o código da Meta em `meta_code`).
  status          text not null default 'na_fila',
  -- O porquê da espera ou da falha, em código (`sem_conta`, `funcao_desligada`, `transitorio`…).
  last_error      text,
  -- O código da Meta da última recusa (`110` ou `110/2207013`, o código e o subcódigo), para o log e o suporte.
  meta_code       text,
  attempts        smallint not null default 0,
  next_attempt_at timestamptz,
  followers_count bigint,
  media_count     bigint,
  -- O padrão calculado pelo código (`conteudo/padrao-do-nicho.ts`): só números, horas, formatos e hashtags.
  pattern         jsonb,
  read_at         timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  -- Uma vez por plano cada conta e cada posição (V24).
  constraint content_plan_reference_conta unique (plan_id, username),
  constraint content_plan_reference_ordem unique (plan_id, position),
  constraint content_plan_reference_posicao check (position between 1 and 5),
  constraint content_plan_reference_nome check (username ~ '^[a-z0-9._]{1,30}$'),
  constraint content_plan_reference_situacao check (status in ('na_fila', 'lida', 'nao_encontrada', 'sem_permissao', 'limite', 'erro')),
  constraint content_plan_reference_motivo check (last_error is null or last_error ~ '^[a-z_]{2,40}$'),
  constraint content_plan_reference_codigo check (meta_code is null or meta_code ~ '^[0-9]{1,10}(/[0-9]{1,12})?$'),
  constraint content_plan_reference_tentativas check (attempts between 0 and 1000),
  constraint content_plan_reference_numeros check ((followers_count is null or followers_count >= 0) and (media_count is null or media_count >= 0)),
  -- A lida tem o padrão e a hora da leitura; as outras, não.
  constraint content_plan_reference_lida check ((status = 'lida') = (pattern is not null and read_at is not null)),
  constraint content_plan_reference_padrao check (pattern is null or jsonb_typeof(pattern) = 'object')
);
create index if not exists idx_content_plan_reference_tenant on liame.content_plan_reference (tenant_id);
-- A fila do worker: as contas que esperam a leitura, pela próxima vez.
create index if not exists idx_content_plan_reference_fila on liame.content_plan_reference (next_attempt_at) where status in ('na_fila', 'limite');

alter table liame.content_plan_reference enable row level security;
alter table liame.content_plan_reference force row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'liame' and tablename = 'content_plan_reference' and policyname = 'content_plan_reference_isolamento') then
    create policy content_plan_reference_isolamento on liame.content_plan_reference
      using (tenant_id = liame.current_tenant_id() or liame.system_scope())
      with check (tenant_id = liame.current_tenant_id() or liame.system_scope());
  end if;
end $$;
grant select, insert, update, delete on liame.content_plan_reference to liame_app;

-- ------------------------------------------------------------ conferência

do $$ begin
  if not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
                  where n.nspname = 'liame' and c.relname = 'content_plan_reference' and c.relrowsecurity and c.relforcerowsecurity) then
    raise exception '0194: a tabela das contas de referência não entrou com a RLS forçada';
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'liame' and tablename = 'content_plan_reference' and policyname = 'content_plan_reference_isolamento') then
    raise exception '0194: a política de isolamento das contas de referência não entrou';
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan_reference'::regclass and conname = 'content_plan_reference_lida') then
    raise exception '0194: a regra da conta lida não entrou';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'liame' and table_name = 'content_plan_reference' and column_name = 'pattern') then
    raise exception '0194: a coluna do padrão não entrou';
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'liame' and table_name = 'content_plan_reference' and column_name in ('caption', 'media_url', 'thumbnail_url', 'permalink')) then
    raise exception '0194: a tabela não guarda a legenda nem os endereços das mídias de outra pessoa';
  end if;
end $$;
