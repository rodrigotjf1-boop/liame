-- 0177 · Medir e ajustar o plano de conteúdo (PC8, parte 1; `docs/plano-conteudo.md` §7.5 e §13; D-PC-27 e D-PC-28,
-- aprovadas pelo dono em 28/11/2026 com o protótipo P47). Cada item publicado do plano é medido pelo código, sem IA, e
-- toda segunda às 9h, no fuso da loja, o código propõe o ajuste do resto do plano, que a pessoa aprova com um clique.
-- (1) `content_plan_measure`: a medida de cada item publicado, uma por item e janela (`content_plan_measure_vez`: a
--     rotina que roda duas vezes não mede em dobro): em 48 horas e em 7 dias; o Story, antes de 24 horas (depois o
--     Instagram apaga os números). Guarda o número da métrica do item (`value`), a base da conta no mesmo formato
--     (`baseline`: a mediana do alcance e a média por mil alcançados do raio-x; o Story e os pedidos, pelas medidas
--     anteriores da marca), quantas publicações fizeram a base, a diferença em % e o selo (`acima`, `na_media` ou
--     `abaixo`, com 20% ou mais de diferença; `sem_media` sem a base, com o número; `sem_numero` com o motivo, quando a
--     Meta não deu). Os números lidos ficam em `numbers` (o alcance, as vezes vistas, as curtidas, os comentários, os
--     envios, os salvos e os pedidos pelo link), só contagens. A fila do worker é a própria linha (`next_at`, SKIP
--     LOCKED).
-- (2) `content_plan_adjustment`: o ajuste da semana, um por plano e segunda-feira (`content_plan_adjustment_semana`), com
--     a situação (`proposto`, `aprovado`, `recusado`, `expirado` ou `sem_mudanca`), as mudanças (cada uma com a regra
--     que a puxou, o antes e o depois), as regras do "o que mudar" com a nota de cada uma, os números que as decidiram,
--     o mix antes e depois, o hash do que a pessoa aprova (`content_hash`), o hash do calendário aprovado antes e depois,
--     até quando vale (a segunda seguinte às 9h) e quem decidiu. Um proposto por plano (`uq_content_plan_adjustment_proposto`).
-- Nenhum texto de cliente: as frases das mudanças saem do código, com os números. Nada publica nem gasta por aqui: o
-- ajuste muda só os itens das semanas cujo lote ainda não abriu, com a aprovação de uma pessoa. Sob a função
-- `plano_conteudo` (desligada). Das empresas. Idempotente; uma transação por arquivo (ADR-018).

-- ------------------------------------------------------------ (1) a medida de cada item

create table if not exists liame.content_plan_measure (
  id              uuid primary key,
  tenant_id       uuid not null references liame.organization (id) on delete cascade,
  plan_id         uuid not null references liame.content_plan (id) on delete cascade,
  item_id         uuid not null references liame.content_plan_item (id) on delete cascade,
  -- O post medido (o da peça); o post apagado depois deixa a medida (V185).
  post_id         uuid references liame.social_post (id) on delete set null,
  -- A janela: `24h` (o Story, lido antes de sumir), `48h` ou `7d`.
  span            text not null,
  -- O formato e a métrica do item quando a medida nasceu (D-PC-27: a métrica de cada item é a dele).
  format          text not null,
  metric          text not null,
  -- A marca da janela (a publicação + 48 horas, + 7 dias ou, no Story, + 20 horas) e até quando a leitura pode chegar.
  due_at          timestamptz not null,
  deadline_at     timestamptz not null,
  -- `esperando` (a fila) ou `feito`.
  status          text not null default 'esperando',
  next_at         timestamptz,
  -- O selo: `acima`, `na_media`, `abaixo`, `sem_media` (o número sem a base) ou `sem_numero`.
  result          text,
  -- O porquê do `sem_media` e do `sem_numero`, em código (`sem_dados`, `sem_permissao`, `metrica_nao_lida`…).
  reason          text,
  -- O número da métrica do item (o alcance, os pedidos ou a taxa por mil alcançados), a base e a diferença em %.
  value           numeric(14, 1),
  baseline        numeric(14, 1),
  baseline_posts  integer,
  diff_pct        numeric(9, 1),
  -- Os números lidos: `{"reach", "views", "likes", "comments", "shares", "saves", "orders"}`, só contagens.
  numbers         jsonb,
  -- Quando foi feita a leitura dos números usada na medida.
  read_at         timestamptz,
  measured_at     timestamptz,
  attempts        smallint not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  -- Uma medida por item e janela: a rotina que roda duas vezes não mede em dobro (V24).
  constraint content_plan_measure_vez unique (item_id, span),
  constraint content_plan_measure_janela check (span in ('24h', '48h', '7d')),
  constraint content_plan_measure_formato check (format in ('reels', 'carrossel', 'foto', 'story')),
  constraint content_plan_measure_metrica check (metric in ('alcance', 'envios', 'salvos', 'comentarios', 'seguidores', 'pedidos')),
  -- O Story só tem a medida antes de 24 horas; os outros formatos, só as de 48 horas e 7 dias.
  constraint content_plan_measure_story check ((span = '24h') = (format = 'story')),
  constraint content_plan_measure_prazo check (deadline_at >= due_at),
  constraint content_plan_measure_situacao check (status in ('esperando', 'feito')),
  constraint content_plan_measure_resultado check (result is null or result in ('acima', 'na_media', 'abaixo', 'sem_media', 'sem_numero')),
  constraint content_plan_measure_motivo check (reason is null or reason ~ '^[a-z_]{2,40}$'),
  -- A medida feita tem o selo e a hora, sem fila; a que espera tem a fila, sem selo. (Escrita como implicação: a situação
  -- fora da lista fica só com a regra dela, `content_plan_measure_situacao`.)
  constraint content_plan_measure_fim check (
    (status <> 'feito' or (result is not null and measured_at is not null and next_at is null))
    and (status <> 'esperando' or (result is null and measured_at is null and next_at is not null))),
  -- O selo com o número, a base e a diferença; o `sem_media` com o número e o motivo; o `sem_numero` só com o motivo.
  -- (Também como implicação: o selo fora da lista fica só com `content_plan_measure_resultado`; o nulo passa.)
  constraint content_plan_measure_selo check (
    (result not in ('acima', 'na_media', 'abaixo') or (value is not null and baseline is not null and diff_pct is not null and reason is null))
    and (result <> 'sem_media' or (value is not null and baseline is null and diff_pct is null and reason is not null))
    and (result <> 'sem_numero' or (value is null and baseline is null and diff_pct is null and reason is not null))),
  constraint content_plan_measure_numeros check (numbers is null or jsonb_typeof(numbers) = 'object'),
  constraint content_plan_measure_base check (baseline_posts is null or baseline_posts between 0 and 100000),
  constraint content_plan_measure_tentativas check (attempts between 0 and 1000)
);
create index if not exists idx_content_plan_measure_tenant on liame.content_plan_measure (tenant_id);
create index if not exists idx_content_plan_measure_plano on liame.content_plan_measure (plan_id);
-- A chave estrangeira do post (apagar o post procura as medidas dele).
create index if not exists idx_content_plan_measure_post on liame.content_plan_measure (post_id) where post_id is not null;
-- A fila da rotina: as medidas que esperam, pela próxima volta.
create index if not exists idx_content_plan_measure_fila on liame.content_plan_measure (next_at) where status = 'esperando';

alter table liame.content_plan_measure enable row level security;
alter table liame.content_plan_measure force row level security;
drop policy if exists content_plan_measure_isolamento on liame.content_plan_measure;
create policy content_plan_measure_isolamento on liame.content_plan_measure
  using (tenant_id = liame.current_tenant_id() or liame.system_scope())
  with check (tenant_id = liame.current_tenant_id() or liame.system_scope());
grant select, insert, update on liame.content_plan_measure to liame_app;

-- ------------------------------------------------------------ (2) o ajuste da semana

create table if not exists liame.content_plan_adjustment (
  id               uuid primary key,
  tenant_id        uuid not null references liame.organization (id) on delete cascade,
  plan_id          uuid not null references liame.content_plan (id) on delete cascade,
  -- A segunda-feira do ajuste, no fuso da loja do plano (D-PC-28: toda segunda às 9h).
  week_start       date not null,
  -- `proposto` (espera a pessoa), `aprovado`, `recusado`, `expirado` (ninguém respondeu até a segunda seguinte, ou o
  -- plano saiu de `aprovado`) ou `sem_mudanca` (as regras olharam e não há o que mudar).
  status           text not null,
  -- As segundas-feiras das semanas que o ajuste pode mudar: as do plano cujo lote ainda não abriu.
  weeks            jsonb not null default '[]'::jsonb,
  -- As mudanças: `[{"item_id", "day", "rule", "kind", "before", "after", "reason", "outcome", "skipped_reason"}]`.
  changes          jsonb not null default '[]'::jsonb,
  -- As regras do "o que mudar", cada uma com quantas mudanças puxou e a nota (o porquê de não se aplicar também).
  rules            jsonb not null default '[]'::jsonb,
  -- Os números que decidiram as regras (os formatos por semana, as faixas de hora, o tema que foi bem).
  basis            jsonb not null default '{}'::jsonb,
  -- Quantos de cada formato o plano tinha e passa a ter (D-PC-21).
  mix_before       jsonb not null,
  mix_after        jsonb not null,
  -- O hash do que a pessoa vê e aprova (as mudanças e o mix depois): a aprovação confere.
  content_hash     text not null,
  -- O hash do calendário aprovado quando o ajuste nasceu, e o recalculado depois de aprovado.
  plan_hash_before text,
  plan_hash_after  text,
  expires_at       timestamptz not null,
  decided_by       uuid references liame.app_user (id) on delete set null,
  decided_at       timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  -- Um ajuste por plano e segunda-feira: a rotina que roda duas vezes não propõe em dobro (V24).
  constraint content_plan_adjustment_semana unique (plan_id, week_start),
  constraint content_plan_adjustment_segunda check (extract(isodow from week_start) = 1),
  constraint content_plan_adjustment_situacao check (status in ('proposto', 'aprovado', 'recusado', 'expirado', 'sem_mudanca')),
  -- O tamanho só é lido de uma lista (`case`: a ordem do `and` não é garantida, e o tamanho de um objeto é erro).
  constraint content_plan_adjustment_semanas check (case when jsonb_typeof(weeks) = 'array' then jsonb_array_length(weeks) <= 6 else false end),
  constraint content_plan_adjustment_mudancas check (case when jsonb_typeof(changes) = 'array' then jsonb_array_length(changes) <= 60 else false end),
  -- O ajuste sem mudança é o `sem_mudanca`; os outros têm ao menos uma.
  constraint content_plan_adjustment_com_mudanca check (
    (status = 'sem_mudanca') = (case when jsonb_typeof(changes) = 'array' then jsonb_array_length(changes) = 0 else false end)),
  constraint content_plan_adjustment_regras check (case when jsonb_typeof(rules) = 'array' then jsonb_array_length(rules) <= 10 else false end),
  constraint content_plan_adjustment_base check (jsonb_typeof(basis) = 'object'),
  constraint content_plan_adjustment_mix check (jsonb_typeof(mix_before) = 'object' and jsonb_typeof(mix_after) = 'object'),
  constraint content_plan_adjustment_hash check (
    content_hash ~ '^[0-9a-f]{64}$'
    and (plan_hash_before is null or plan_hash_before ~ '^[0-9a-f]{64}$')
    and (plan_hash_after is null or plan_hash_after ~ '^[0-9a-f]{64}$')),
  -- Quem decidiu tem a hora em que decidiu; o resto, não (a pessoa que sai da empresa deixa a hora: V185).
  constraint content_plan_adjustment_decisao check ((decided_at is not null) = (status in ('aprovado', 'recusado'))),
  -- O aprovado tem o hash do calendário recalculado.
  constraint content_plan_adjustment_aprovado check (status <> 'aprovado' or plan_hash_after is not null)
);
create index if not exists idx_content_plan_adjustment_tenant on liame.content_plan_adjustment (tenant_id);
-- Um ajuste esperando a pessoa por plano: o novo só nasce depois de o anterior expirar (V24).
create unique index if not exists uq_content_plan_adjustment_proposto on liame.content_plan_adjustment (plan_id) where status = 'proposto';
-- A fila da expiração: os propostos, pelo prazo.
create index if not exists idx_content_plan_adjustment_prazo on liame.content_plan_adjustment (expires_at) where status = 'proposto';

alter table liame.content_plan_adjustment enable row level security;
alter table liame.content_plan_adjustment force row level security;
drop policy if exists content_plan_adjustment_isolamento on liame.content_plan_adjustment;
create policy content_plan_adjustment_isolamento on liame.content_plan_adjustment
  using (tenant_id = liame.current_tenant_id() or liame.system_scope())
  with check (tenant_id = liame.current_tenant_id() or liame.system_scope());
grant select, insert, update on liame.content_plan_adjustment to liame_app;

-- ------------------------------------------------------------ conferência

do $$ begin
  if (select count(*) from information_schema.columns
       where table_schema = 'liame' and table_name = 'content_plan_measure'
         and column_name in ('id', 'tenant_id', 'plan_id', 'item_id', 'post_id', 'span', 'format', 'metric', 'due_at', 'deadline_at', 'status', 'next_at',
                             'result', 'reason', 'value', 'baseline', 'baseline_posts', 'diff_pct', 'numbers', 'read_at', 'measured_at', 'attempts',
                             'created_at', 'updated_at')) <> 24 then
    raise exception '0177: as colunas da medida de cada item não entraram';
  end if;
  if (select count(*) from pg_constraint where conrelid = 'liame.content_plan_measure'::regclass
       and conname in ('content_plan_measure_vez', 'content_plan_measure_janela', 'content_plan_measure_formato', 'content_plan_measure_metrica',
                       'content_plan_measure_story', 'content_plan_measure_prazo', 'content_plan_measure_situacao', 'content_plan_measure_resultado',
                       'content_plan_measure_motivo', 'content_plan_measure_fim', 'content_plan_measure_selo', 'content_plan_measure_numeros',
                       'content_plan_measure_base', 'content_plan_measure_tentativas')) <> 14 then
    raise exception '0177: as regras da medida de cada item não entraram';
  end if;
  if (select count(*) from information_schema.columns
       where table_schema = 'liame' and table_name = 'content_plan_adjustment'
         and column_name in ('id', 'tenant_id', 'plan_id', 'week_start', 'status', 'weeks', 'changes', 'rules', 'basis', 'mix_before', 'mix_after',
                             'content_hash', 'plan_hash_before', 'plan_hash_after', 'expires_at', 'decided_by', 'decided_at', 'created_at',
                             'updated_at')) <> 19 then
    raise exception '0177: as colunas do ajuste da semana não entraram';
  end if;
  if (select count(*) from pg_constraint where conrelid = 'liame.content_plan_adjustment'::regclass
       and conname in ('content_plan_adjustment_semana', 'content_plan_adjustment_segunda', 'content_plan_adjustment_situacao',
                       'content_plan_adjustment_semanas', 'content_plan_adjustment_mudancas', 'content_plan_adjustment_com_mudanca',
                       'content_plan_adjustment_regras', 'content_plan_adjustment_base', 'content_plan_adjustment_mix', 'content_plan_adjustment_hash',
                       'content_plan_adjustment_decisao', 'content_plan_adjustment_aprovado')) <> 12 then
    raise exception '0177: as regras do ajuste da semana não entraram';
  end if;
  if (select count(*) from pg_class where oid in ('liame.content_plan_measure'::regclass, 'liame.content_plan_adjustment'::regclass)
       and relrowsecurity and relforcerowsecurity) <> 2 then
    raise exception '0177: a RLS da medida e do ajuste não está ligada e forçada';
  end if;
  if (select count(*) from pg_policies where schemaname = 'liame'
       and policyname in ('content_plan_measure_isolamento', 'content_plan_adjustment_isolamento')
       and tablename in ('content_plan_measure', 'content_plan_adjustment')) <> 2 then
    raise exception '0177: as políticas da medida e do ajuste não entraram';
  end if;
  -- Um privilégio por vez: com a lista, o `has_table_privilege` responde sim com qualquer um deles.
  if not (has_table_privilege('liame_app', 'liame.content_plan_measure', 'select') and has_table_privilege('liame_app', 'liame.content_plan_measure', 'insert')
          and has_table_privilege('liame_app', 'liame.content_plan_measure', 'update')
          and has_table_privilege('liame_app', 'liame.content_plan_adjustment', 'select') and has_table_privilege('liame_app', 'liame.content_plan_adjustment', 'insert')
          and has_table_privilege('liame_app', 'liame.content_plan_adjustment', 'update')) then
    raise exception '0177: o liame_app não alcança a medida e o ajuste';
  end if;
  if (select count(*) from pg_indexes where schemaname = 'liame'
       and indexname in ('idx_content_plan_measure_fila', 'idx_content_plan_measure_post', 'uq_content_plan_adjustment_proposto', 'idx_content_plan_adjustment_prazo')) <> 4 then
    raise exception '0177: os índices da medida e do ajuste não entraram';
  end if;
end $$;
