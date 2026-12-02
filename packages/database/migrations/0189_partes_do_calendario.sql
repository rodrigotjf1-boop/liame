-- 0189 · As partes do calendário do plano de conteúdo (correção de produção de 02/12/2026; `docs/plano-conteudo.md` §7.6).
-- O Estrategista montava o calendário inteiro numa resposta só. O plano de 28 dias com 40 peças da Mister Burgers passou
-- do limite de saída da rota (8.000 tokens, migration 0182) nas quatro tentativas: a resposta veio cortada, o JSON não
-- fechou, e cada tentativa repetiu o mesmo pedido. O calendário passa a ser montado por partes, uma por semana do período
-- (de segunda a domingo), e a semana que volta cortada vira as duas metades dela (uma vez só).
-- `content_plan_part`: cada parte do plano que está montando (a semana, ou a metade dela), com o período, a parte do mix
-- repartida pelo código, a situação (`esperando`, `pronta` ou `dividida`), os itens que passaram na conferência da parte
-- e o resumo dela (só na pronta), quantos saíram, o custo das chamadas e a última chamada. A parte pronta fica gravada
-- antes da próxima: o worker que cai no meio continua da que falta, sem refazer nem cobrar de novo a que já estava pronta.
-- Das empresas (RLS forçada). Nenhum dado de pessoa: os textos são do Estrategista, como os de `content_plan_item`.
-- Idempotente; uma transação por arquivo (ADR-018). Sem instrução destrutiva: a política nasce só se ainda não existe.

create table if not exists liame.content_plan_part (
  id             uuid primary key,
  tenant_id      uuid not null references liame.organization (id) on delete cascade,
  plan_id        uuid not null references liame.content_plan (id) on delete cascade,
  -- A ordem da semana no período (0, 1, 2...); as duas metades de uma semana ficam com a ordem dela.
  position       smallint not null,
  -- 0 = a semana inteira (ou o período, no plano de uma semana); 1 e 2 = a primeira e a segunda metade dela.
  half           smallint not null default 0,
  from_day       date not null,
  to_day         date not null,
  -- Quantos de cada formato a parte pede: a parte do mix do plano repartida pelo código, pelas vagas de cada semana.
  mix            jsonb not null,
  -- `esperando` (o Estrategista ainda não montou), `pronta` (os itens e o resumo dela) ou `dividida` (voltou cortada pelo
  -- limite de saída e virou as duas metades, que são outras linhas).
  status         text not null default 'esperando',
  -- Os itens que passaram na conferência da parte, como vão para `content_plan_item`, e o resumo do Estrategista.
  items          jsonb,
  summary        text,
  -- Quantos itens a conferência da parte tirou.
  left_out       smallint not null default 0,
  -- O custo das chamadas desta parte (a que a montou e a que voltou cortada), em microdólares; o total está no plano.
  ai_cost_usd_micros bigint not null default 0,
  -- A chamada que montou a parte (`ai_usage.id`), sem chave estrangeira: o uso tem o prazo dele.
  usage_id       uuid,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint content_plan_part_vez unique (plan_id, position, half),
  constraint content_plan_part_ordem check (position between 0 and 9 and half between 0 and 2),
  -- A semana tem de 1 a 7 dias.
  constraint content_plan_part_intervalo check (to_day >= from_day and to_day - from_day <= 6),
  constraint content_plan_part_mix check (jsonb_typeof(mix) = 'object'),
  constraint content_plan_part_situacao check (status in ('esperando', 'pronta', 'dividida')),
  -- A pronta tem os itens (uma lista) e o resumo; as outras, nenhum dos dois (os dois lados sem nulo na comparação, V119).
  constraint content_plan_part_pronta check (
    (status = 'pronta') = (items is not null and summary is not null)
    and (status = 'pronta' or (items is null and summary is null))),
  constraint content_plan_part_itens check (items is null or jsonb_typeof(items) = 'array'),
  constraint content_plan_part_resumo check (summary is null or length(summary) between 1 and 600),
  constraint content_plan_part_contas check (left_out >= 0 and ai_cost_usd_micros >= 0)
);
create index if not exists idx_content_plan_part_tenant on liame.content_plan_part (tenant_id);

alter table liame.content_plan_part enable row level security;
alter table liame.content_plan_part force row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'liame' and tablename = 'content_plan_part' and policyname = 'content_plan_part_isolamento') then
    create policy content_plan_part_isolamento on liame.content_plan_part
      using (tenant_id = liame.current_tenant_id() or liame.system_scope())
      with check (tenant_id = liame.current_tenant_id() or liame.system_scope());
  end if;
end $$;
-- O `delete` é do worker: o calendário inteiro que não passa na conferência reparte e monta de novo na próxima tentativa.
grant select, insert, update, delete on liame.content_plan_part to liame_app;

-- ------------------------------------------------------------ conferência

do $$ begin
  if not exists (select 1 from pg_tables where schemaname = 'liame' and tablename = 'content_plan_part') then
    raise exception '0189: a tabela das partes do calendário não entrou';
  end if;
  if not exists (select 1 from pg_class where oid = 'liame.content_plan_part'::regclass and relrowsecurity and relforcerowsecurity) then
    raise exception '0189: a RLS forçada das partes do calendário não entrou';
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'liame' and tablename = 'content_plan_part' and policyname = 'content_plan_part_isolamento') then
    raise exception '0189: a política das partes do calendário não entrou';
  end if;
  if (select count(*) from pg_constraint where conrelid = 'liame.content_plan_part'::regclass and contype in ('c', 'u')) <> 9 then
    raise exception '0189: as regras das partes do calendário não entraram';
  end if;
end $$;
