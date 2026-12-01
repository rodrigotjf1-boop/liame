-- 0186 · As sugestões de campanha do plano de conteúdo (PC9, parte 2; `docs/plano-conteudo.md` §8, §10 e §13; protótipo
-- P50 aprovado pelo dono em 30/11/2026, com as decisões D-PC-52 a D-PC-65 na recomendada). O código, sem IA, sugere a
-- campanha a partir do que já foi bem ("Impulsionar o que foi bem": o post entre os 20% melhores dos últimos 50 lidos, por
-- envios e salvos por mil alcançados, ou com 3 pedidos ou mais no caixa, de 24 horas a 7 dias depois de publicado; D-PC-57
-- e D-PC-58) e pelo cardápio (o ranking da PC4, D-PC-62). Nada vira campanha sozinho: "Usar a sugestão" abre a gaveta da
-- campanha nova, e o pedido vai a Aprovações, como sempre.
-- (1) `content_campaign_suggestion`: uma sugestão por post e uma por produto da marca (os índices únicos: a rotina que roda
--     duas vezes, ou duas pessoas ao mesmo tempo, não sugere em dobro), com a situação (`na_fila`, `aberta`, `usada`,
--     `dispensada` ou `vencida`), a ordem da fila (D-PC-53: o post que trouxe pedidos, o melhor por envios e salvos, o
--     cardápio), o porquê com os números e a data da leitura (`why`, só números e códigos, nenhum texto de cliente), a
--     semana em que abriu (o limite de 3 novas por semana, de segunda a domingo no fuso da loja), até quando vale (o post:
--     7 dias depois de publicado) e quem dispensou ou usou e quando; o produto dispensado volta em 28 dias (`returns_at`,
--     D-PC-54).
-- (2) `content_campaign_suggestion_turn`: a vez de cada marca na rotina das sugestões (a fila: `next_at`, com SKIP LOCKED
--     na própria linha), as falhas seguidas e a última conferência; a mesma linha serializa a rotina e as ações das pessoas
--     (dispensar, desfazer, usar), que mexem nas vagas da marca.
-- (3) `ad_campaign_new`: a campanha pedida a partir de uma sugestão guarda a sugestão (`suggestion_id`, uma campanha por
--     sugestão) e a origem com o porquê congelados (`origin`, D-PC-65), que vão também no estado aprovado; e a hora em que a
--     Meta respondeu que o post não pode virar anúncio (`boost_refused_at`), para a sugestão não voltar a oferecê-lo.
-- Sob a função `plano_conteudo` (desligada); a campanha nasce pela `campanha_nova` (desligada). Das empresas. Idempotente;
-- uma transação por arquivo (ADR-018).

-- ------------------------------------------------------------ (1) a sugestão

create table if not exists liame.content_campaign_suggestion (
  id              uuid primary key,
  tenant_id       uuid not null references liame.organization (id) on delete cascade,
  brand_id        uuid not null references liame.brand (id) on delete cascade,
  -- `post` (Impulsionar o que foi bem) ou `cardapio` (a sugestão pelo cardápio).
  kind            text not null,
  -- O porquê em código: no post, `pedidos` (3 ou mais no caixa) ou `engajamento` (os 20% melhores); no cardápio, o
  -- destaque do ranking (`vende_bem_nunca_apareceu`, `margem_boa_pouca_venda` ou `subindo`).
  reason          text not null,
  -- O post do Instagram da marca: o id, o tipo (`reels`, `foto` ou `carrossel`) e quando saiu.
  instagram_media_id text,
  instagram_kind  text,
  published_at    timestamptz,
  -- O produto do cardápio: o código do Regem e o nome dele na hora da sugestão.
  product_code    text,
  product_name    text,
  status          text not null,
  -- A ordem da fila (D-PC-53): 1, o post que trouxe pedidos; 2, o melhor por envios e salvos; 3, o cardápio. No mesmo
  -- grupo, a nota maior primeiro (os pedidos, a taxa por mil alcançados ou a posição do ranking ao contrário).
  priority        smallint not null,
  score           numeric(14, 1) not null,
  -- O porquê: os números e a data da leitura (do Instagram ou do ranking), só números, datas e códigos.
  why             jsonb not null,
  -- A segunda-feira da semana em que abriu (no fuso da loja): o limite de 3 novas por semana conta por ela.
  week_start      date,
  opened_at       timestamptz,
  -- O post vale até 7 dias depois de publicado (D-PC-57); o produto, sem prazo (sai quando deixa o ranking).
  expires_at      timestamptz,
  decided_by      uuid references liame.app_user (id) on delete set null,
  decided_at      timestamptz,
  -- O produto dispensado volta depois disto, se ainda estiver no ranking com o mesmo porquê (D-PC-54).
  returns_at      timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint content_campaign_suggestion_tipo check (kind in ('post', 'cardapio')),
  constraint content_campaign_suggestion_porque check (
    (kind <> 'post' or reason in ('pedidos', 'engajamento'))
    and (kind <> 'cardapio' or reason in ('vende_bem_nunca_apareceu', 'margem_boa_pouca_venda', 'subindo'))),
  -- O post tem o post e não o produto; o produto, o contrário (o `is not null` primeiro: com o nulo, o `in` dá nulo, V119).
  constraint content_campaign_suggestion_do_post check (
    kind <> 'post' or (instagram_media_id is not null and instagram_kind is not null and published_at is not null and expires_at is not null
                       and instagram_kind in ('reels', 'foto', 'carrossel') and product_code is null and product_name is null)),
  constraint content_campaign_suggestion_do_produto check (
    kind <> 'cardapio' or (product_code is not null and product_name is not null and instagram_media_id is null and instagram_kind is null and published_at is null)),
  constraint content_campaign_suggestion_post_id check (instagram_media_id is null or instagram_media_id ~ '^[0-9]{1,40}$'),
  constraint content_campaign_suggestion_produto_tamanho check (
    (product_code is null or length(product_code) between 1 and 120) and (product_name is null or length(product_name) between 1 and 300)),
  constraint content_campaign_suggestion_situacao check (status in ('na_fila', 'aberta', 'usada', 'dispensada', 'vencida')),
  constraint content_campaign_suggestion_ordem check (priority between 1 and 9),
  constraint content_campaign_suggestion_numeros check (jsonb_typeof(why) = 'object'),
  constraint content_campaign_suggestion_segunda check (week_start is null or extract(isodow from week_start) = 1),
  -- A aberta tem a semana e a hora em que abriu; a da fila, nenhuma das duas (o "Desfazer" que devolve a última à fila
  -- devolve a vaga da semana também). Escrito como implicação: a situação fora da lista fica só com a regra dela.
  constraint content_campaign_suggestion_vaga check (
    (status <> 'aberta' or (week_start is not null and opened_at is not null))
    and (status <> 'na_fila' or (week_start is null and opened_at is null and decided_at is null))),
  -- A usada e a dispensada têm a hora da decisão (quem decidiu pode sair da empresa: V185).
  constraint content_campaign_suggestion_decisao check (status not in ('usada', 'dispensada') or decided_at is not null),
  -- A volta em 28 dias é só do produto dispensado.
  constraint content_campaign_suggestion_volta check (returns_at is null or (kind = 'cardapio' and status = 'dispensada'))
);
-- Uma sugestão por post e uma por produto da marca (V24): a rotina grava com `on conflict do nothing`.
create unique index if not exists uq_content_campaign_suggestion_post on liame.content_campaign_suggestion (brand_id, instagram_media_id) where kind = 'post';
create unique index if not exists uq_content_campaign_suggestion_produto on liame.content_campaign_suggestion (brand_id, product_code) where kind = 'cardapio';
create index if not exists idx_content_campaign_suggestion_tenant on liame.content_campaign_suggestion (tenant_id);
-- As da marca por situação: as abertas, a fila e as da semana (o cartão e as vagas).
create index if not exists idx_content_campaign_suggestion_marca on liame.content_campaign_suggestion (brand_id, status);
create index if not exists idx_content_campaign_suggestion_quem on liame.content_campaign_suggestion (decided_by) where decided_by is not null;

alter table liame.content_campaign_suggestion enable row level security;
alter table liame.content_campaign_suggestion force row level security;
drop policy if exists content_campaign_suggestion_isolamento on liame.content_campaign_suggestion;
create policy content_campaign_suggestion_isolamento on liame.content_campaign_suggestion
  using (tenant_id = liame.current_tenant_id() or liame.system_scope())
  with check (tenant_id = liame.current_tenant_id() or liame.system_scope());
grant select, insert, update on liame.content_campaign_suggestion to liame_app;

-- ------------------------------------------------------------ (2) a vez de cada marca

create table if not exists liame.content_campaign_suggestion_turn (
  brand_id        uuid primary key references liame.brand (id) on delete cascade,
  tenant_id       uuid not null references liame.organization (id) on delete cascade,
  -- A próxima volta da rotina para a marca (a fila; a reserva empurra para a frente, e a falha espera mais).
  next_at         timestamptz not null,
  -- As falhas fora do previsto seguidas (zera na volta que dá certo) e a última, em código.
  attempts        smallint not null default 0,
  last_error      text,
  -- A última conferência feita (o cartão diz quando o Liame olhou).
  checked_at      timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint content_campaign_suggestion_turn_tentativas check (attempts between 0 and 1000),
  constraint content_campaign_suggestion_turn_erro check (last_error is null or last_error ~ '^[a-z_]{2,40}$')
);
create index if not exists idx_content_campaign_suggestion_turn_fila on liame.content_campaign_suggestion_turn (next_at);
create index if not exists idx_content_campaign_suggestion_turn_tenant on liame.content_campaign_suggestion_turn (tenant_id);

alter table liame.content_campaign_suggestion_turn enable row level security;
alter table liame.content_campaign_suggestion_turn force row level security;
drop policy if exists content_campaign_suggestion_turn_isolamento on liame.content_campaign_suggestion_turn;
create policy content_campaign_suggestion_turn_isolamento on liame.content_campaign_suggestion_turn
  using (tenant_id = liame.current_tenant_id() or liame.system_scope())
  with check (tenant_id = liame.current_tenant_id() or liame.system_scope());
grant select, insert, update on liame.content_campaign_suggestion_turn to liame_app;

-- ------------------------------------------------------------ (3) a campanha nova que nasceu de uma sugestão

alter table liame.ad_campaign_new add column if not exists suggestion_id uuid references liame.content_campaign_suggestion (id) on delete set null;
-- A origem e o porquê como estavam quando a pessoa pediu (D-PC-65): ficam mesmo se a sugestão sair.
alter table liame.ad_campaign_new add column if not exists origin jsonb;
-- A Meta respondeu que o post não pode virar anúncio (`boost_eligibility_info`): a campanha não foi criada.
alter table liame.ad_campaign_new add column if not exists boost_refused_at timestamptz;

do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'liame.ad_campaign_new'::regclass and conname = 'ad_campaign_new_origem_da_sugestao') then
    -- Com a sugestão, a origem; a origem fica quando a sugestão sai (o `set null`), e é sempre um objeto.
    alter table liame.ad_campaign_new add constraint ad_campaign_new_origem_da_sugestao
      check ((suggestion_id is null or origin is not null) and (origin is null or jsonb_typeof(origin) = 'object'));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.ad_campaign_new'::regclass and conname = 'ad_campaign_new_meta_recusou') then
    -- Só a campanha de um post, não criada.
    alter table liame.ad_campaign_new add constraint ad_campaign_new_meta_recusou
      check (boost_refused_at is null or (instagram_media_id is not null and status = 'nao_criada'));
  end if;
end $$;
-- Uma campanha por sugestão (V24), e a chave estrangeira (apagar a sugestão procura as campanhas dela).
create unique index if not exists uq_ad_campaign_new_sugestao on liame.ad_campaign_new (suggestion_id) where suggestion_id is not null;

-- ------------------------------------------------------------ conferência

do $$ begin
  if to_regclass('liame.content_campaign_suggestion') is null or to_regclass('liame.content_campaign_suggestion_turn') is null then
    raise exception '0186: as tabelas das sugestões não entraram';
  end if;
  if (select count(*) from information_schema.columns
       where table_schema = 'liame' and table_name = 'ad_campaign_new' and column_name in ('suggestion_id', 'origin', 'boost_refused_at')) <> 3 then
    raise exception '0186: as colunas da campanha nova não entraram';
  end if;
  if not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
                  where n.nspname = 'liame' and c.relname = 'content_campaign_suggestion' and c.relrowsecurity and c.relforcerowsecurity) then
    raise exception '0186: a RLS forçada das sugestões não entrou';
  end if;
  if not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
                  where n.nspname = 'liame' and c.relname = 'content_campaign_suggestion_turn' and c.relrowsecurity and c.relforcerowsecurity) then
    raise exception '0186: a RLS forçada da vez das sugestões não entrou';
  end if;
  if to_regclass('liame.uq_content_campaign_suggestion_post') is null or to_regclass('liame.uq_content_campaign_suggestion_produto') is null
     or to_regclass('liame.uq_ad_campaign_new_sugestao') is null then
    raise exception '0186: os índices únicos das sugestões não entraram';
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.ad_campaign_new'::regclass and conname = 'ad_campaign_new_origem_da_sugestao')
     or not exists (select 1 from pg_constraint where conrelid = 'liame.ad_campaign_new'::regclass and conname = 'ad_campaign_new_meta_recusou') then
    raise exception '0186: as regras da campanha nova não entraram';
  end if;
end $$;
