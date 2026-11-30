-- 0181 · A biblioteca de Fotos por código: a qualidade, a foto quase igual e o descanso junto (plano de conteúdo, PC3,
-- parte 1; `docs/plano-conteudo.md` §6.1 e §12.6; D-PC-36 e D-PC-37, aprovadas pelo dono em 28/11/2026 com o protótipo
-- P48). Cada foto e cada vídeo de Fotos é analisado uma vez, no worker, sem IA: a impressão digital da imagem (o pHash e
-- o mapa de cores, pela conta da PC2), a luz e a nitidez (o vídeo, pela capa). Sob a função `plano_conteudo`.
-- (1) `brand_photo_analysis`: a análise de cada mídia de Fotos, uma por mídia (a chave é a da própria foto; sai com ela
--     pela chave estrangeira). A fila do worker é a própria linha (`status` `na_fila`, `next_at`, SKIP LOCKED), com a vez
--     da foto que acabou de entrar na frente das que já estavam na biblioteca (`priority`: 0 e 1). Guarda só o resultado:
--     o pHash, os 5 pedaços dele com o lugar de cada um (`phash_blocks`, o índice GIN que acha as candidatas a quase
--     igual sem comparar todas com todas), o mapa de cores, a luz média e a da parte mais clara (de 0 a 100) e a nitidez
--     (de 0 a 1; nula no vídeo e na imagem sem bordas). O grupo das quase iguais (`similar_group`, o menor id do grupo),
--     refeito a cada análise e a cada "não é igual". A correção da pessoa: "a foto está boa" (`marked_ok_at` e quem),
--     que tira os avisos da qualidade daquela foto e não volta sozinha. A imagem NUNCA é guardada aqui.
-- (2) `brand_photo_similar`: os pares de quase iguais da marca (a menor chave primeiro), com as distâncias, e o "não é
--     igual" da pessoa (`dismissed_at` e quem): o par marcado sai do grupo e não volta sozinho (a análise de novo não
--     o refaz). Sai com qualquer uma das duas fotos.
-- Nenhuma imagem, nenhum texto. Das empresas. Idempotente; uma transação por arquivo (ADR-018).

-- ------------------------------------------------------------ (1) a análise de cada mídia

create table if not exists liame.brand_photo_analysis (
  photo_id       uuid primary key references liame.brand_photo (id) on delete cascade,
  tenant_id      uuid not null references liame.organization (id) on delete cascade,
  brand_id       uuid not null references liame.brand (id) on delete cascade,
  -- `na_fila` (a fila do worker), `lida`, `falhou` (com o motivo) ou `sem_capa` (o vídeo sem a capa: volta à fila quando
  -- a capa chega).
  status         text not null default 'na_fila',
  -- O porquê do `falhou`, em código (`nao_abre`, `grande_demais`, `sem_arquivo`, `nao_leu`), e o da última tentativa.
  reason         text,
  -- 0: a mídia que acabou de entrar (a pessoa espera o aviso); 1: a que já estava na biblioteca (a vez dela não passa na
  -- frente das novas).
  priority       smallint not null default 0,
  next_at        timestamptz,
  attempts       smallint not null default 0,
  -- A impressão digital: o pHash (64 bits em hexadecimal), os 5 pedaços dele com o lugar e o mapa de cores (4 × 4).
  phash          text,
  phash_blocks   integer[],
  layout         text,
  -- A luz média e a da parte mais clara (o nível que só os 5% de pixels mais claros passam), de 0 a 100.
  light_mean     numeric(4, 1),
  light_high     numeric(4, 1),
  -- A nitidez, de 0 a 1 (nula no vídeo e na imagem sem bordas para medir).
  sharpness      numeric(4, 3),
  took_ms        integer,
  analyzed_at    timestamptz,
  -- O grupo das quase iguais (o menor id do grupo); nulo sem quase igual.
  similar_group  uuid,
  -- "A foto está boa": a correção da pessoa tira os avisos da qualidade desta foto (não volta sozinha).
  marked_ok_at   timestamptz,
  marked_ok_by   uuid references liame.app_user (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint brand_photo_analysis_situacao check (status in ('na_fila', 'lida', 'falhou', 'sem_capa')),
  constraint brand_photo_analysis_motivo check (reason is null or reason ~ '^[a-z_]{2,40}$'),
  constraint brand_photo_analysis_vez check (priority in (0, 1)),
  -- A fila: só a que espera tem a próxima volta.
  constraint brand_photo_analysis_fila check ((status = 'na_fila') = (next_at is not null)),
  -- A lida tem o resultado inteiro e a hora, sem motivo; a que falhou tem o motivo. (Escritas como implicação.)
  constraint brand_photo_analysis_lida check (
    status <> 'lida' or (phash is not null and phash_blocks is not null and layout is not null and light_mean is not null
                         and light_high is not null and analyzed_at is not null and reason is null)),
  constraint brand_photo_analysis_falhou check (status <> 'falhou' or reason is not null),
  -- O resultado e o grupo só existem na lida (a mídia que volta à fila sai do grupo até a análise nova).
  constraint brand_photo_analysis_resultado check (
    status = 'lida' or (phash is null and phash_blocks is null and layout is null and light_mean is null and light_high is null
                        and sharpness is null and similar_group is null)),
  constraint brand_photo_analysis_phash check (phash is null or phash ~ '^[0-9a-f]{16}$'),
  -- O tamanho só é lido de uma lista não nula (`case`: a ordem do `and` não é garantida).
  constraint brand_photo_analysis_pedacos check (phash_blocks is null or case when array_ndims(phash_blocks) = 1 then cardinality(phash_blocks) = 5 else false end),
  constraint brand_photo_analysis_mapa check (layout is null or layout ~ '^[0-9a-f]{96}$'),
  constraint brand_photo_analysis_medidas check (
    (light_mean is null or light_mean between 0 and 100) and (light_high is null or light_high between 0 and 100)
    and (sharpness is null or sharpness between 0 and 1) and (took_ms is null or took_ms between 0 and 3600000)),
  -- Quem marcou "a foto está boa" só existe com a marca (a pessoa que sai deixa a marca, sem o nome).
  constraint brand_photo_analysis_boa check (marked_ok_at is not null or marked_ok_by is null),
  constraint brand_photo_analysis_tentativas check (attempts between 0 and 1000)
);
create index if not exists idx_brand_photo_analysis_tenant on liame.brand_photo_analysis (tenant_id);
create index if not exists idx_brand_photo_analysis_marca on liame.brand_photo_analysis (tenant_id, brand_id);
-- A fila da rotina: as que esperam, a vez das novas primeiro e a mais atrasada antes.
create index if not exists idx_brand_photo_analysis_fila on liame.brand_photo_analysis (priority, next_at) where status = 'na_fila';
-- A procura das candidatas a quase igual: as que dividem um pedaço do pHash (no mesmo lugar).
create index if not exists idx_brand_photo_analysis_pedacos on liame.brand_photo_analysis using gin (phash_blocks);
-- O grupo: as outras do grupo de uma foto (a R4 do Estrategista e das peças).
create index if not exists idx_brand_photo_analysis_grupo on liame.brand_photo_analysis (similar_group) where similar_group is not null;

alter table liame.brand_photo_analysis enable row level security;
alter table liame.brand_photo_analysis force row level security;
drop policy if exists brand_photo_analysis_isolamento on liame.brand_photo_analysis;
create policy brand_photo_analysis_isolamento on liame.brand_photo_analysis
  using (tenant_id = liame.current_tenant_id() or liame.system_scope())
  with check (tenant_id = liame.current_tenant_id() or liame.system_scope());
grant select, insert, update on liame.brand_photo_analysis to liame_app;

-- ------------------------------------------------------------ (2) os pares de quase iguais

create table if not exists liame.brand_photo_similar (
  photo_id         uuid not null references liame.brand_photo (id) on delete cascade,
  other_id         uuid not null references liame.brand_photo (id) on delete cascade,
  tenant_id        uuid not null references liame.organization (id) on delete cascade,
  brand_id         uuid not null references liame.brand (id) on delete cascade,
  -- As distâncias da régua da PC2: o pHash (bits) e o mapa de cores (ΔE76 médio por quadro).
  phash_distance   smallint not null,
  layout_distance  numeric(5, 2) not null,
  created_at       timestamptz not null default now(),
  -- "Não é igual": a correção da pessoa tira o par do grupo e do aviso (não volta sozinha).
  dismissed_at     timestamptz,
  dismissed_by     uuid references liame.app_user (id) on delete set null,
  primary key (photo_id, other_id),
  -- Um par uma vez só: a menor chave primeiro.
  constraint brand_photo_similar_ordem check (photo_id < other_id),
  constraint brand_photo_similar_distancias check (phash_distance between 0 and 64 and layout_distance between 0 and 100),
  constraint brand_photo_similar_correcao check (dismissed_at is not null or dismissed_by is null)
);
create index if not exists idx_brand_photo_similar_tenant on liame.brand_photo_similar (tenant_id, brand_id);
-- A outra ponta do par (a chave estrangeira e os pares de uma foto).
create index if not exists idx_brand_photo_similar_outra on liame.brand_photo_similar (other_id);

alter table liame.brand_photo_similar enable row level security;
alter table liame.brand_photo_similar force row level security;
drop policy if exists brand_photo_similar_isolamento on liame.brand_photo_similar;
create policy brand_photo_similar_isolamento on liame.brand_photo_similar
  using (tenant_id = liame.current_tenant_id() or liame.system_scope())
  with check (tenant_id = liame.current_tenant_id() or liame.system_scope());
-- O `delete`: a análise de novo (a capa nova do vídeo) refaz os pares da mídia que a pessoa não corrigiu.
grant select, insert, update, delete on liame.brand_photo_similar to liame_app;

-- ------------------------------------------------------------ conferência

do $$ begin
  if (select count(*) from information_schema.columns
       where table_schema = 'liame' and table_name = 'brand_photo_analysis'
         and column_name in ('photo_id', 'tenant_id', 'brand_id', 'status', 'reason', 'priority', 'next_at', 'attempts', 'phash', 'phash_blocks',
                             'layout', 'light_mean', 'light_high', 'sharpness', 'took_ms', 'analyzed_at', 'similar_group', 'marked_ok_at',
                             'marked_ok_by', 'created_at', 'updated_at')) <> 21 then
    raise exception '0181: as colunas da análise das fotos não entraram';
  end if;
  if (select count(*) from information_schema.columns
       where table_schema = 'liame' and table_name = 'brand_photo_similar'
         and column_name in ('photo_id', 'other_id', 'tenant_id', 'brand_id', 'phash_distance', 'layout_distance', 'created_at',
                             'dismissed_at', 'dismissed_by')) <> 9 then
    raise exception '0181: as colunas dos pares de quase iguais não entraram';
  end if;
  if (select count(*) from pg_constraint where conrelid = 'liame.brand_photo_analysis'::regclass
       and conname in ('brand_photo_analysis_situacao', 'brand_photo_analysis_motivo', 'brand_photo_analysis_vez', 'brand_photo_analysis_fila',
                       'brand_photo_analysis_lida', 'brand_photo_analysis_falhou', 'brand_photo_analysis_resultado', 'brand_photo_analysis_phash',
                       'brand_photo_analysis_pedacos', 'brand_photo_analysis_mapa', 'brand_photo_analysis_medidas', 'brand_photo_analysis_boa',
                       'brand_photo_analysis_tentativas')) <> 13 then
    raise exception '0181: as regras da análise das fotos não entraram';
  end if;
  if (select count(*) from pg_constraint where conrelid = 'liame.brand_photo_similar'::regclass
       and conname in ('brand_photo_similar_ordem', 'brand_photo_similar_distancias', 'brand_photo_similar_correcao')) <> 3 then
    raise exception '0181: as regras dos pares de quase iguais não entraram';
  end if;
  if (select count(*) from pg_class where oid in ('liame.brand_photo_analysis'::regclass, 'liame.brand_photo_similar'::regclass)
       and relrowsecurity and relforcerowsecurity) <> 2 then
    raise exception '0181: a RLS da análise das fotos não está ligada e forçada';
  end if;
  if (select count(*) from pg_policies where schemaname = 'liame'
       and policyname in ('brand_photo_analysis_isolamento', 'brand_photo_similar_isolamento')) <> 2 then
    raise exception '0181: as políticas da análise das fotos não entraram';
  end if;
  -- Um privilégio por vez: com a lista, o `has_table_privilege` responde sim com qualquer um deles.
  if not (has_table_privilege('liame_app', 'liame.brand_photo_analysis', 'select') and has_table_privilege('liame_app', 'liame.brand_photo_analysis', 'insert')
          and has_table_privilege('liame_app', 'liame.brand_photo_analysis', 'update')
          and has_table_privilege('liame_app', 'liame.brand_photo_similar', 'select') and has_table_privilege('liame_app', 'liame.brand_photo_similar', 'insert')
          and has_table_privilege('liame_app', 'liame.brand_photo_similar', 'update')
          and has_table_privilege('liame_app', 'liame.brand_photo_similar', 'delete')) then
    raise exception '0181: o liame_app não alcança a análise das fotos';
  end if;
  if (select count(*) from pg_indexes where schemaname = 'liame'
       and indexname in ('idx_brand_photo_analysis_tenant', 'idx_brand_photo_analysis_marca', 'idx_brand_photo_analysis_fila',
                         'idx_brand_photo_analysis_pedacos', 'idx_brand_photo_analysis_grupo', 'idx_brand_photo_similar_tenant',
                         'idx_brand_photo_similar_outra')) <> 7 then
    raise exception '0181: os índices da análise das fotos não entraram';
  end if;
end $$;
