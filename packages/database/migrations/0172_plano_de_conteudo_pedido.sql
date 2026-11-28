-- 0172 · O plano de conteúdo: o pedido e o calendário (`docs/plano-conteudo.md`, PC5, parte 1; aprovado pelo dono em
-- 28/11/2026 com o protótipo P47 e as decisões D-PC-19 a D-PC-29). A pessoa pede um plano de uma semana a 31 dias com o
-- objetivo, o destaque, os formatos e o teto por dia; o Estrategista monta o calendário (parte 2) e a pessoa aprova o
-- calendário com um clique (D-PC-22) e as peças por semana, num lote (D-PC-3). Nada publica nem gasta por aqui.
-- (1) `content_plan`: o pedido e em que pé está. Um plano montando ou proposto por marca (D-PC-20).
-- (2) `content_plan_item`: cada item do calendário (dia, hora, formato, mídia, ideia, o porquê e as conferências do código).
-- Das empresas. Sob a função `plano_conteudo` (migration 0171). Idempotente; uma transação por arquivo (ADR-018).

-- ------------------------------------------------------------ (1) o pedido do plano

create table if not exists liame.content_plan (
  id             uuid primary key,
  tenant_id      uuid not null references liame.organization (id) on delete cascade,
  brand_id       uuid not null references liame.brand (id) on delete cascade,
  -- A loja do plano (o fuso e o cardápio dela); nula = a primeira loja da marca.
  unit_id        uuid references liame.unit (id) on delete set null,
  -- `montando` (espera o Estrategista), `proposto` (espera a pessoa), `aprovado` (o calendário valendo), `recusado` (a pessoa
  -- pediu outro ou tirou tudo), `falhou` (o motivo em `error`), `encerrado` (o fim do intervalo passou) ou `cancelado`.
  status         text not null default 'montando',
  -- O intervalo, de 1 a 31 dias (D-PC-4), no fuso da loja.
  from_day       date not null,
  to_day         date not null,
  -- O objetivo: `marca`, `engajamento`, `seguidores`, `produto` (divulgar um produto) ou `sugerir` (o Liame escolhe).
  objective      text not null,
  -- O destaque opcional: `{"kind": "produto"|"oferta"|"evento", "ref": "...", "label": "..."}`.
  highlight      jsonb,
  -- Os canais: `["instagram", "pagina"]` e as cópias opcionais `threads` e `google`.
  channels       jsonb not null default '["instagram"]'::jsonb,
  -- Quantos de cada formato o plano pede: `{"reels": n, "carrossel": n, "foto": n, "story": n}` (D-PC-21).
  mix            jsonb not null,
  -- O teto por dia: `{"feed": 1, "stories": 3}` (D-PC-21), com o espaço mínimo entre posts do feed em minutos.
  daily_cap      jsonb not null default '{"feed": 1, "stories": 3, "feed_gap_min": 180}'::jsonb,
  -- A meta proposta pelo código e ajustada pela pessoa (D-PC-15): `{"metric": "...", "target": n}`.
  goal           jsonb,
  -- O hash dos itens que a pessoa viu quando aprovou o calendário: item mudado depois derruba a aprovação.
  content_hash   text,
  approved_by    uuid references liame.app_user (id) on delete set null,
  approved_at    timestamptz,
  -- Quanto a IA custou para montar (microdólares), para o pedido seguinte mostrar a estimativa (D-PC-29).
  ai_cost_usd_micros bigint,
  error          text,
  created_by     uuid references liame.app_user (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint content_plan_situacao check (status in ('montando', 'proposto', 'aprovado', 'recusado', 'falhou', 'encerrado', 'cancelado')),
  constraint content_plan_intervalo check (to_day >= from_day and to_day - from_day <= 30),
  constraint content_plan_objetivo check (objective in ('marca', 'engajamento', 'seguidores', 'produto', 'sugerir')),
  constraint content_plan_destaque check (highlight is null or (jsonb_typeof(highlight) = 'object' and highlight ->> 'kind' in ('produto', 'oferta', 'evento'))),
  constraint content_plan_canais check (jsonb_typeof(channels) = 'array' and jsonb_array_length(channels) between 1 and 4),
  constraint content_plan_mix check (jsonb_typeof(mix) = 'object'),
  constraint content_plan_teto check (jsonb_typeof(daily_cap) = 'object'),
  constraint content_plan_meta check (goal is null or jsonb_typeof(goal) = 'object'),
  constraint content_plan_hash check (content_hash is null or content_hash ~ '^[0-9a-f]{64}$'),
  constraint content_plan_aprovado check ((status = 'aprovado') = (approved_at is not null and content_hash is not null) or status in ('encerrado', 'cancelado')),
  constraint content_plan_erro check (coalesce(length(error), 0) <= 500)
);
create index if not exists idx_content_plan_tenant on liame.content_plan (tenant_id);
create index if not exists idx_content_plan_marca on liame.content_plan (brand_id, created_at desc);
-- Um plano montando ou proposto por marca (D-PC-20): o próximo começa depois do fim do atual.
create unique index if not exists content_plan_um_por_marca on liame.content_plan (brand_id) where status in ('montando', 'proposto');
-- A fila do worker: só os que esperam o Estrategista.
create index if not exists idx_content_plan_fila on liame.content_plan (created_at) where status = 'montando';

alter table liame.content_plan enable row level security;
alter table liame.content_plan force row level security;
drop policy if exists content_plan_isolamento on liame.content_plan;
create policy content_plan_isolamento on liame.content_plan
  using (tenant_id = liame.current_tenant_id() or liame.system_scope())
  with check (tenant_id = liame.current_tenant_id() or liame.system_scope());
grant select, insert, update on liame.content_plan to liame_app;

-- ------------------------------------------------------------ (2) os itens do calendário

create table if not exists liame.content_plan_item (
  id             uuid primary key,
  tenant_id      uuid not null references liame.organization (id) on delete cascade,
  plan_id        uuid not null references liame.content_plan (id) on delete cascade,
  position       smallint not null,
  day            date not null,
  -- A hora do post no fuso da loja ('HH:MM').
  time_local     time not null,
  -- `reels`, `carrossel`, `foto` ou `story`.
  format         text not null,
  -- O pilar: `produto`, `bastidor`, `prova`, `oferta`, `data` ou `comunidade`.
  pillar         text not null,
  -- A métrica que mede o item (D-PC-27): `alcance`, `envios`, `salvos`, `comentarios`, `seguidores` ou `pedidos`.
  metric         text not null,
  -- A foto ou o vídeo de Fotos; nulo com "Foto a produzir" (R5).
  photo_id       uuid references liame.brand_photo (id) on delete set null,
  -- "Foto a produzir": `{"what": "...", "format": "...", "due": "AAAA-MM-DD"}` (D-PC-24).
  photo_to_produce jsonb,
  template       text,
  idea           text not null,
  cta            text,
  link_url       text,
  -- O produto pelo código do Regem (D-PC-35), quando o item é de produto.
  product_code   text,
  -- A data ligada (do calendário do Liame ou do Pulso), pela chave.
  date_ref       text,
  -- O porquê, com o número que o sustenta.
  why            text not null,
  -- O Reels de teste (D-PC-17) e as contas convidadas na colaboração (até 3).
  trial_reel     boolean not null default false,
  collaborators  jsonb,
  -- `proposto`, `trocado` (a pessoa trocou por outra ideia), `tirado` (fora do plano) ou `aprovado`.
  status         text not null default 'proposto',
  -- As conferências do código (R1 a R7) quando o item foi proposto: `[{"rule": "R1", "ok": true, "note": "..."}, ...]`.
  checks         jsonb not null default '[]'::jsonb,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint content_plan_item_formato check (format in ('reels', 'carrossel', 'foto', 'story')),
  constraint content_plan_item_pilar check (pillar in ('produto', 'bastidor', 'prova', 'oferta', 'data', 'comunidade')),
  constraint content_plan_item_metrica check (metric in ('alcance', 'envios', 'salvos', 'comentarios', 'seguidores', 'pedidos')),
  constraint content_plan_item_midia check (photo_id is not null or photo_to_produce is not null),
  constraint content_plan_item_produzir check (photo_to_produce is null or jsonb_typeof(photo_to_produce) = 'object'),
  constraint content_plan_item_ideia check (length(idea) between 3 and 600),
  constraint content_plan_item_porque check (length(why) between 3 and 600),
  constraint content_plan_item_link check (link_url is null or length(link_url) between 8 and 500),
  constraint content_plan_item_colaboracao check (collaborators is null or (jsonb_typeof(collaborators) = 'array' and jsonb_array_length(collaborators) between 1 and 3)),
  constraint content_plan_item_situacao check (status in ('proposto', 'trocado', 'tirado', 'aprovado')),
  constraint content_plan_item_conferencias check (jsonb_typeof(checks) = 'array')
);
create index if not exists idx_content_plan_item_tenant on liame.content_plan_item (tenant_id);
create index if not exists idx_content_plan_item_plano on liame.content_plan_item (plan_id, day, time_local);

alter table liame.content_plan_item enable row level security;
alter table liame.content_plan_item force row level security;
drop policy if exists content_plan_item_isolamento on liame.content_plan_item;
create policy content_plan_item_isolamento on liame.content_plan_item
  using (tenant_id = liame.current_tenant_id() or liame.system_scope())
  with check (tenant_id = liame.current_tenant_id() or liame.system_scope());
grant select, insert, update on liame.content_plan_item to liame_app;

-- ------------------------------------------------------------ conferência

do $$ begin
  if not exists (select 1 from pg_tables where schemaname = 'liame' and tablename = 'content_plan')
     or not exists (select 1 from pg_tables where schemaname = 'liame' and tablename = 'content_plan_item') then
    raise exception '0172: as tabelas do plano de conteúdo não entraram';
  end if;
  if not exists (select 1 from pg_indexes where schemaname = 'liame' and indexname = 'content_plan_um_por_marca') then
    raise exception '0172: o índice de um plano por marca não entrou';
  end if;
end $$;
