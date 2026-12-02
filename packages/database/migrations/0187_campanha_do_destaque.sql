-- 0187 · A campanha do destaque, o cupom exclusivo e as campanhas no resumo do plano (PC9, parte 3; `docs/plano-conteudo.md`
-- §8, §10 e §13; protótipo P50 aprovado pelo dono em 30/11/2026, com as decisões D-PC-52 a D-PC-65 na recomendada).
-- (1) `content_campaign_suggestion` ganha o tipo `destaque` (D-PC-59): a campanha que o plano com destaque (produto, oferta
--     ou evento) ou com o objetivo "Divulgar um produto" propõe junto, escolhida pelo código na segunda às 9h, com o ajuste
--     da semana, entre os posts do destaque da semana anterior (D-PC-60). Ela é do post escolhido (o post, o tipo e quando
--     saiu, como a do post) e do plano (`plan_id`): uma por plano (o índice único). O porquê em código é o tipo do destaque
--     (`produto`, `oferta`, `evento` ou `objetivo`).
-- (2) `content_plan_highlight_choice`: a escolha de cada semana (uma por plano e segunda-feira, o índice único): o que a
--     régua conferiu em cada post do destaque daquela semana (o formato, a medida de 48 horas da PC8, os pedidos e o
--     veredito, só números, datas e códigos), a situação (`escolhido`, `sem_acima` ou, na falha fora do previsto, `falhou`,
--     com as tentativas e a próxima vez) e o post escolhido. Só uma `escolhido` por plano (o índice único): sem post acima
--     da conta, a escolha passa para a semana seguinte.
-- (3) `ad_campaign_new` ganha o cupom exclusivo (D-PC-61): a regra como a pessoa pediu (o código, o mesmo desconto do cupom
--     da oferta, a validade e a loja do Regem), congelada no pedido de Aprovações; o cupom na lista do Liame depois de
--     criado no Regem (`coupon_id`, um por campanha), quando foi criado e quando foi desativado (a campanha que não nasceu).
-- Sob a função `plano_conteudo` (desligada); a campanha nasce pela `campanha_nova` (desligada); o cupom, pela escrita no
-- Regem (`regem_write`). Das empresas. Idempotente; uma transação por arquivo (ADR-018).

-- ------------------------------------------------------------ (1) a sugestão do destaque

alter table liame.content_campaign_suggestion add column if not exists plan_id uuid references liame.content_plan (id) on delete cascade;

-- As regras do tipo, do porquê e do post passam a aceitar o destaque (a regra nova no lugar da antiga, na mesma transação).
alter table liame.content_campaign_suggestion drop constraint if exists content_campaign_suggestion_tipo;
alter table liame.content_campaign_suggestion add constraint content_campaign_suggestion_tipo check (kind in ('post', 'cardapio', 'destaque'));
alter table liame.content_campaign_suggestion drop constraint if exists content_campaign_suggestion_porque;
alter table liame.content_campaign_suggestion add constraint content_campaign_suggestion_porque check (
  (kind <> 'post' or reason in ('pedidos', 'engajamento'))
  and (kind <> 'cardapio' or reason in ('vende_bem_nunca_apareceu', 'margem_boa_pouca_venda', 'subindo'))
  and (kind <> 'destaque' or reason in ('produto', 'oferta', 'evento', 'objetivo')));
-- O destaque é de um post, como a do post (o `is not null` primeiro: com o nulo, o `in` dá nulo, V119).
alter table liame.content_campaign_suggestion drop constraint if exists content_campaign_suggestion_do_post;
alter table liame.content_campaign_suggestion add constraint content_campaign_suggestion_do_post check (
  kind not in ('post', 'destaque') or (instagram_media_id is not null and instagram_kind is not null and published_at is not null and expires_at is not null
                                       and instagram_kind in ('reels', 'foto', 'carrossel') and product_code is null and product_name is null));
-- Só o destaque tem o plano, e o destaque sempre tem (o plano apagado leva a sugestão junto: `on delete cascade`).
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_campaign_suggestion'::regclass and conname = 'content_campaign_suggestion_do_plano') then
    alter table liame.content_campaign_suggestion add constraint content_campaign_suggestion_do_plano check ((kind = 'destaque') = (plan_id is not null));
  end if;
end $$;
-- Uma campanha do destaque por plano (D-PC-59, V24): a rotina grava com `on conflict do nothing`.
create unique index if not exists uq_content_campaign_suggestion_destaque on liame.content_campaign_suggestion (plan_id) where kind = 'destaque';

-- ------------------------------------------------------------ (2) a escolha de cada semana

create table if not exists liame.content_plan_highlight_choice (
  id              uuid primary key,
  tenant_id       uuid not null references liame.organization (id) on delete cascade,
  brand_id        uuid not null references liame.brand (id) on delete cascade,
  plan_id         uuid not null references liame.content_plan (id) on delete cascade,
  -- A segunda-feira da escolha (às 9h, no fuso da loja) e a segunda da semana dos posts que ela confere (a anterior).
  week_start      date not null,
  posts_from      date not null,
  -- `escolhido`, `sem_acima` (nenhum post do destaque acima da conta: passa para a semana seguinte) ou `falhou` (a falha
  -- fora do previsto: espera e tenta de novo, com as tentativas contadas).
  status          text not null,
  -- O que a régua conferiu em cada post do destaque da semana: o item, o formato, o dia e a hora, o post, a medida de 48
  -- horas (o selo, o número, a base e a diferença), os pedidos e a receita no caixa e o veredito, em código.
  candidates      jsonb not null default '[]'::jsonb,
  chosen_item_id  uuid references liame.content_plan_item (id) on delete set null,
  chosen_media_id text,
  suggestion_id   uuid references liame.content_campaign_suggestion (id) on delete set null,
  attempts        smallint not null default 0,
  last_error      text,
  next_at         timestamptz,
  decided_at      timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint content_plan_highlight_choice_situacao check (status in ('escolhido', 'sem_acima', 'falhou')),
  constraint content_plan_highlight_choice_segunda check (extract(isodow from week_start) = 1 and posts_from = week_start - 7),
  constraint content_plan_highlight_choice_candidatos check (jsonb_typeof(candidates) = 'array'),
  constraint content_plan_highlight_choice_post_id check (chosen_media_id is null or chosen_media_id ~ '^[0-9]{1,40}$'),
  -- Escolhido tem o post e a hora da decisão; sem post acima, nenhum post; a falha espera a próxima vez (o item e a
  -- sugestão podem sair depois: as chaves com `set null` ficam fora das regras, V185).
  constraint content_plan_highlight_choice_escolhido check (status <> 'escolhido' or (chosen_media_id is not null and decided_at is not null)),
  constraint content_plan_highlight_choice_sem_acima check (status <> 'sem_acima' or (chosen_media_id is null and decided_at is not null)),
  constraint content_plan_highlight_choice_falhou check (status <> 'falhou' or (chosen_media_id is null and next_at is not null and attempts >= 1)),
  constraint content_plan_highlight_choice_tentativas check (attempts between 0 and 1000),
  constraint content_plan_highlight_choice_erro check (last_error is null or last_error ~ '^[a-z_]{2,40}$'),
  -- Uma escolha por plano e segunda (V24): a rotina que roda duas vezes não escolhe em dobro.
  constraint content_plan_highlight_choice_vez unique (plan_id, week_start)
);
-- Uma escolhida por plano (D-PC-59).
create unique index if not exists uq_content_plan_highlight_choice_escolhido on liame.content_plan_highlight_choice (plan_id) where status = 'escolhido';
create index if not exists idx_content_plan_highlight_choice_tenant on liame.content_plan_highlight_choice (tenant_id);
create index if not exists idx_content_plan_highlight_choice_marca on liame.content_plan_highlight_choice (brand_id);
-- A falha que espera a próxima vez (a rotina pula a que ainda não chegou, na consulta).
create index if not exists idx_content_plan_highlight_choice_falhou on liame.content_plan_highlight_choice (next_at) where status = 'falhou';
create index if not exists idx_content_plan_highlight_choice_item on liame.content_plan_highlight_choice (chosen_item_id) where chosen_item_id is not null;
create index if not exists idx_content_plan_highlight_choice_sugestao on liame.content_plan_highlight_choice (suggestion_id) where suggestion_id is not null;

alter table liame.content_plan_highlight_choice enable row level security;
alter table liame.content_plan_highlight_choice force row level security;
drop policy if exists content_plan_highlight_choice_isolamento on liame.content_plan_highlight_choice;
create policy content_plan_highlight_choice_isolamento on liame.content_plan_highlight_choice
  using (tenant_id = liame.current_tenant_id() or liame.system_scope())
  with check (tenant_id = liame.current_tenant_id() or liame.system_scope());
grant select, insert, update on liame.content_plan_highlight_choice to liame_app;

-- ------------------------------------------------------------ (3) o cupom exclusivo da campanha

-- A regra do cupom como a pessoa pediu (D-PC-61): `{"code", "rule", "account_id", "source": {"code", "coupon_id"}}`, só
-- códigos, números e datas.
alter table liame.ad_campaign_new add column if not exists coupon jsonb;
alter table liame.ad_campaign_new add column if not exists coupon_id uuid references liame.coupon (id) on delete set null;
alter table liame.ad_campaign_new add column if not exists coupon_created_at timestamptz;
alter table liame.ad_campaign_new add column if not exists coupon_deactivated_at timestamptz;

do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'liame.ad_campaign_new'::regclass and conname = 'ad_campaign_new_cupom') then
    -- O cupom é um objeto; criado e desativado só com a regra pedida; desativado só depois de criado.
    alter table liame.ad_campaign_new add constraint ad_campaign_new_cupom
      check ((coupon is null or jsonb_typeof(coupon) = 'object')
             and (coupon_created_at is null or coupon is not null)
             and (coupon_deactivated_at is null or coupon_created_at is not null));
  end if;
end $$;
-- Um cupom por campanha (V24), e a chave estrangeira (apagar o cupom procura as campanhas dele).
create unique index if not exists uq_ad_campaign_new_cupom on liame.ad_campaign_new (coupon_id) where coupon_id is not null;

-- ------------------------------------------------------------ conferência

do $$ begin
  if to_regclass('liame.content_plan_highlight_choice') is null then
    raise exception '0187: a tabela da escolha do destaque não entrou';
  end if;
  if not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
                  where n.nspname = 'liame' and c.relname = 'content_plan_highlight_choice' and c.relrowsecurity and c.relforcerowsecurity) then
    raise exception '0187: a RLS forçada da escolha do destaque não entrou';
  end if;
  if (select count(*) from information_schema.columns
       where table_schema = 'liame' and table_name = 'content_campaign_suggestion' and column_name = 'plan_id') <> 1 then
    raise exception '0187: o plano da sugestão não entrou';
  end if;
  if (select count(*) from information_schema.columns
       where table_schema = 'liame' and table_name = 'ad_campaign_new' and column_name in ('coupon', 'coupon_id', 'coupon_created_at', 'coupon_deactivated_at')) <> 4 then
    raise exception '0187: as colunas do cupom da campanha nova não entraram';
  end if;
  if to_regclass('liame.uq_content_campaign_suggestion_destaque') is null or to_regclass('liame.uq_content_plan_highlight_choice_escolhido') is null
     or to_regclass('liame.uq_ad_campaign_new_cupom') is null then
    raise exception '0187: os índices únicos do destaque e do cupom não entraram';
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_campaign_suggestion'::regclass and conname = 'content_campaign_suggestion_do_plano')
     or pg_get_constraintdef((select oid from pg_constraint where conrelid = 'liame.content_campaign_suggestion'::regclass and conname = 'content_campaign_suggestion_tipo')) not like '%destaque%'
     or not exists (select 1 from pg_constraint where conrelid = 'liame.ad_campaign_new'::regclass and conname = 'ad_campaign_new_cupom') then
    raise exception '0187: as regras do destaque e do cupom não entraram';
  end if;
end $$;
