-- 0184 · Os trechos de cada vídeo de Fotos, pela troca de cena e pelo som (plano de conteúdo, PC3, parte 4;
-- `docs/plano-conteudo.md` §6.1 e §12.7; protótipo P48, estado `fotos-video`, aprovado pelo dono em 28/11/2026). Cada
-- vídeo de Fotos ganha os trechos uma vez, no serviço de montagem (`liame-render`, o ffmpeg que vem com o Remotion), sem
-- IA: o começo e o fim de cada um pela troca de cena, o som (forte, médio, baixo ou sem som) pela força medida e o
-- movimento ("Mais movimento" ou "Calmo") pela parte da imagem que muda. Sob a função `plano_conteudo`.
-- (1) `brand_photo_analysis` ganha a fila dos trechos, só do vídeo (a foto fica com tudo nulo), na própria linha da
--     análise da PC3: `segments_status` (`na_fila`, `lidos` ou `falhou`, com o motivo), `segments_next_at` (a vez, SKIP
--     LOCKED; a do envio na frente pela `priority` da análise), as tentativas, o tempo da leitura, quando foi lida e se o
--     vídeo tem som. O vídeo de antes desta parte ganha a vez pela rotina da biblioteca, atrás dos novos.
-- (2) `brand_photo_segment`: um trecho por linha (a posição, de 1 a 100; o começo e o fim em milissegundos; como ele começa
--     e a nota da mudança ali; o som e a força em dBFS; o movimento de 0 a 100; e se a miniatura existe). A miniatura é um
--     quadro do meio do trecho, pequeno, em JPEG, guardado no armazenamento com a chave derivada da do vídeo
--     (`{vídeo}-trecho-{n}.jpg`), que a rotina de Fotos apaga junto com o vídeo. Sai com o vídeo (a chave estrangeira).
-- Nenhum texto, nenhuma imagem no banco. Das empresas. Idempotente; uma transação por arquivo (ADR-018).

-- ------------------------------------------------------------ (1) a fila dos trechos, na análise

alter table liame.brand_photo_analysis add column if not exists segments_status text;
alter table liame.brand_photo_analysis add column if not exists segments_next_at timestamptz;
alter table liame.brand_photo_analysis add column if not exists segments_attempts smallint not null default 0;
alter table liame.brand_photo_analysis add column if not exists segments_reason text;
alter table liame.brand_photo_analysis add column if not exists segments_took_ms integer;
alter table liame.brand_photo_analysis add column if not exists segments_at timestamptz;
alter table liame.brand_photo_analysis add column if not exists segments_audio boolean;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'brand_photo_analysis_trechos' and conrelid = 'liame.brand_photo_analysis'::regclass) then
    alter table liame.brand_photo_analysis add constraint brand_photo_analysis_trechos
      check (segments_status is null or segments_status in ('na_fila', 'lidos', 'falhou'));
  end if;
  -- A fila: só o que espera tem a próxima volta (o nulo da situação também fica sem ela: `is not distinct from`).
  if not exists (select 1 from pg_constraint where conname = 'brand_photo_analysis_trechos_fila' and conrelid = 'liame.brand_photo_analysis'::regclass) then
    alter table liame.brand_photo_analysis add constraint brand_photo_analysis_trechos_fila
      check ((segments_status is not distinct from 'na_fila') = (segments_next_at is not null));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'brand_photo_analysis_trechos_motivo' and conrelid = 'liame.brand_photo_analysis'::regclass) then
    alter table liame.brand_photo_analysis add constraint brand_photo_analysis_trechos_motivo
      check (segments_reason is null or segments_reason ~ '^[a-z_]{2,40}$');
  end if;
  -- O que falhou tem o motivo; o lido tem a hora e se o vídeo tem som. (Escritas como implicação.)
  if not exists (select 1 from pg_constraint where conname = 'brand_photo_analysis_trechos_falhou' and conrelid = 'liame.brand_photo_analysis'::regclass) then
    alter table liame.brand_photo_analysis add constraint brand_photo_analysis_trechos_falhou
      check (segments_status is distinct from 'falhou' or segments_reason is not null);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'brand_photo_analysis_trechos_lidos' and conrelid = 'liame.brand_photo_analysis'::regclass) then
    alter table liame.brand_photo_analysis add constraint brand_photo_analysis_trechos_lidos
      check (segments_status is distinct from 'lidos' or (segments_at is not null and segments_audio is not null));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'brand_photo_analysis_trechos_numeros' and conrelid = 'liame.brand_photo_analysis'::regclass) then
    alter table liame.brand_photo_analysis add constraint brand_photo_analysis_trechos_numeros
      check (segments_attempts between 0 and 1000 and (segments_took_ms is null or segments_took_ms between 0 and 3600000));
  end if;
end $$;

-- A fila do serviço de montagem: os vídeos que esperam, a vez do envio primeiro e o mais atrasado antes.
create index if not exists idx_brand_photo_analysis_trechos on liame.brand_photo_analysis (priority, segments_next_at) where segments_status = 'na_fila';

-- ------------------------------------------------------------ (2) os trechos

create table if not exists liame.brand_photo_segment (
  photo_id       uuid not null references liame.brand_photo (id) on delete cascade,
  -- A posição do trecho no vídeo, de 1 a 100 (o número da miniatura no armazenamento).
  position       smallint not null,
  tenant_id      uuid not null references liame.organization (id) on delete cascade,
  brand_id       uuid not null references liame.brand (id) on delete cascade,
  -- O começo e o fim, em milissegundos desde o começo do vídeo (até os 15 minutos de `brand_photo.duration_ms`).
  start_ms       integer not null,
  end_ms         integer not null,
  -- Como o trecho começa: `inicio` (o começo do vídeo), `cena` (uma troca de cena) ou `tamanho` (a divisão do longo).
  starts_by      text not null,
  -- A nota da mudança no começo dele (de 0 a 100, a conta do `scdet`); nula no primeiro.
  cut_score      numeric(5, 2),
  -- O som: `forte`, `medio`, `baixo` ou `sem_som`, pela força em dBFS (nula sem a faixa de som).
  sound          text not null,
  loudness_db    numeric(4, 1),
  -- A parte da imagem que muda a cada 0,2 s, na média do trecho, de 0 a 100 ("Mais movimento" a partir de 70).
  motion         smallint not null,
  -- A miniatura (um quadro do meio do trecho) está no armazenamento, na chave derivada da do vídeo.
  has_thumbnail  boolean not null default false,
  created_at     timestamptz not null default now(),
  primary key (photo_id, position),
  constraint brand_photo_segment_posicao check (position between 1 and 100),
  constraint brand_photo_segment_tempos check (start_ms >= 0 and end_ms > start_ms and end_ms <= 900000),
  constraint brand_photo_segment_comeco check (starts_by in ('inicio', 'cena', 'tamanho')),
  -- O primeiro (e só ele) começa no começo do vídeo, sem nota; os outros têm a nota.
  constraint brand_photo_segment_primeiro check ((starts_by = 'inicio') = (start_ms = 0) and (starts_by = 'inicio') = (cut_score is null)),
  constraint brand_photo_segment_nota check (cut_score is null or cut_score between 0 and 100),
  constraint brand_photo_segment_som check (sound in ('forte', 'medio', 'baixo', 'sem_som')),
  constraint brand_photo_segment_forca check (loudness_db is null or loudness_db between -120 and 0),
  constraint brand_photo_segment_movimento check (motion between 0 and 100)
);
create index if not exists idx_brand_photo_segment_tenant on liame.brand_photo_segment (tenant_id, brand_id);

alter table liame.brand_photo_segment enable row level security;
alter table liame.brand_photo_segment force row level security;
drop policy if exists brand_photo_segment_isolamento on liame.brand_photo_segment;
create policy brand_photo_segment_isolamento on liame.brand_photo_segment
  using (tenant_id = liame.current_tenant_id() or liame.system_scope())
  with check (tenant_id = liame.current_tenant_id() or liame.system_scope());
-- O `delete`: a leitura de novo (depois de uma tentativa que falhou no meio) troca os trechos do vídeo.
grant select, insert, delete on liame.brand_photo_segment to liame_app;

-- ------------------------------------------------------------ conferência

do $$ begin
  if (select count(*) from information_schema.columns
       where table_schema = 'liame' and table_name = 'brand_photo_analysis'
         and column_name in ('segments_status', 'segments_next_at', 'segments_attempts', 'segments_reason', 'segments_took_ms', 'segments_at',
                             'segments_audio')) <> 7 then
    raise exception '0184: as colunas da fila dos trechos não entraram';
  end if;
  if (select count(*) from information_schema.columns
       where table_schema = 'liame' and table_name = 'brand_photo_segment'
         and column_name in ('photo_id', 'position', 'tenant_id', 'brand_id', 'start_ms', 'end_ms', 'starts_by', 'cut_score', 'sound', 'loudness_db',
                             'motion', 'has_thumbnail', 'created_at')) <> 13 then
    raise exception '0184: as colunas dos trechos não entraram';
  end if;
  if (select count(*) from pg_constraint where conrelid = 'liame.brand_photo_analysis'::regclass
       and conname in ('brand_photo_analysis_trechos', 'brand_photo_analysis_trechos_fila', 'brand_photo_analysis_trechos_motivo',
                       'brand_photo_analysis_trechos_falhou', 'brand_photo_analysis_trechos_lidos', 'brand_photo_analysis_trechos_numeros')) <> 6 then
    raise exception '0184: as regras da fila dos trechos não entraram';
  end if;
  if (select count(*) from pg_constraint where conrelid = 'liame.brand_photo_segment'::regclass
       and conname in ('brand_photo_segment_posicao', 'brand_photo_segment_tempos', 'brand_photo_segment_comeco', 'brand_photo_segment_primeiro',
                       'brand_photo_segment_nota', 'brand_photo_segment_som', 'brand_photo_segment_forca', 'brand_photo_segment_movimento')) <> 8 then
    raise exception '0184: as regras dos trechos não entraram';
  end if;
  if not exists (select 1 from pg_class where oid = 'liame.brand_photo_segment'::regclass and relrowsecurity and relforcerowsecurity) then
    raise exception '0184: a RLS dos trechos não está ligada e forçada';
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'liame' and policyname = 'brand_photo_segment_isolamento') then
    raise exception '0184: a política dos trechos não entrou';
  end if;
  -- Um privilégio por vez: com a lista, o `has_table_privilege` responde sim com qualquer um deles.
  if not (has_table_privilege('liame_app', 'liame.brand_photo_segment', 'select') and has_table_privilege('liame_app', 'liame.brand_photo_segment', 'insert')
          and has_table_privilege('liame_app', 'liame.brand_photo_segment', 'delete')) then
    raise exception '0184: o liame_app não alcança os trechos';
  end if;
  if (select count(*) from pg_indexes where schemaname = 'liame'
       and indexname in ('idx_brand_photo_analysis_trechos', 'idx_brand_photo_segment_tenant')) <> 2 then
    raise exception '0184: os índices dos trechos não entraram';
  end if;
end $$;
