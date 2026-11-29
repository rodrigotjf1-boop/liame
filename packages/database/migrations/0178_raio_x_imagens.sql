-- 0178 · O raio-x das imagens (plano de conteúdo, PC2, parte 1; `docs/plano-conteudo.md` §5.2, §5.4 e §12; D-PC-7 e
-- D-PC-32, aprovadas pelo dono em 28/11/2026 com o protótipo P48). As miniaturas das publicações que a leitura de "Do seu
-- Instagram" guarda (até 300 ou 12 meses com a função `plano_conteudo`) são lidas por código, no worker, sem IA: as
-- cores com o peso, a impressão digital (o pHash e o mapa de cores 4 × 4), onde há texto na arte e se há preço escrito.
-- (1) `instagram_media_image`: a leitura da imagem de cada publicação, uma por publicação (a chave da própria
--     publicação; sai com ela, pela chave estrangeira, quando a leitura do Instagram a tira ou a conta é desligada). A
--     imagem NUNCA é guardada: o worker baixa a miniatura do endereço da Meta, calcula e descarta. O texto lido também
--     não: fica só onde ele está (`text_grid`, a grade 6 × 6 da arte), quanto da arte ele cobre (`text_pct`), quantas
--     linhas e se há preço escrito (`has_price`). A fila do worker é a própria linha (`status` `na_fila`, `next_at`,
--     SKIP LOCKED); a mídia lida fica em `source` (o caminho da miniatura no endereço da Meta, sem o servidor e sem a
--     assinatura): a mídia que muda tem outro caminho e volta para a fila (reler só se a mídia mudou). O tempo e a
--     memória de cada imagem ficam anotados (`took_ms`, `ocr_ms`, `rss_mb`, `bytes`), para conferir na VPS.
-- Nenhum texto de cliente, nenhuma pessoa, nenhum arquivo. Sob a função `plano_conteudo` (desligada). Das empresas.
-- Idempotente; uma transação por arquivo (ADR-018).

-- ------------------------------------------------------------ (1) a leitura da imagem de cada publicação

create table if not exists liame.instagram_media_image (
  connected_account_id  uuid not null,
  media_id              text not null,
  tenant_id             uuid not null references liame.organization (id) on delete cascade,
  brand_id              uuid not null references liame.brand (id) on delete cascade,
  -- A mídia lida: o caminho da miniatura no endereço da Meta, sem o servidor e sem a assinatura (vazio sem miniatura).
  source                text not null default '',
  -- `na_fila` (a fila do worker), `lido` ou `falhou` (com o motivo; volta à fila só se a mídia mudar).
  status                text not null default 'na_fila',
  -- O porquê do `falhou`, em código (`sem_miniatura`, `fora_da_meta`, `grande_demais`, `nao_abre`, `tempo_esgotado`,
  -- `nao_baixou`, `nao_leu`), e o da última tentativa que volta para a fila.
  reason                text,
  next_at               timestamptz,
  attempts              smallint not null default 0,
  -- As cores da imagem, as maiores primeiro: `[{"hex": "#1c1a17", "weight": 0.31}]` (a parte da área, de 0 a 1).
  colors                jsonb,
  -- A impressão digital: o pHash (64 bits em hexadecimal) e o mapa de cores (4 × 4 quadros em Lab, 3 bytes cada).
  phash                 text,
  layout                text,
  -- O texto na arte: a grade 6 × 6 (1 = há texto no quadro, linha por linha, de cima para baixo), a parte da arte com
  -- texto (%), quantas linhas e se há preço escrito (o padrão do Real). O texto lido não é guardado.
  text_grid             text,
  text_pct              numeric(4, 1),
  text_lines            smallint,
  has_price             boolean,
  -- O tamanho da miniatura baixada e a medida da leitura (para conferir na VPS, sem dado pessoal).
  width                 integer,
  height                integer,
  bytes                 integer,
  took_ms               integer,
  ocr_ms                integer,
  rss_mb                integer,
  read_at               timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  primary key (connected_account_id, media_id),
  -- A leitura sai com a publicação (a leitura do Instagram tira o que saiu da conta, e a conta desligada leva tudo).
  constraint instagram_media_image_publicacao foreign key (connected_account_id, media_id)
    references liame.instagram_media (connected_account_id, media_id) on delete cascade,
  constraint instagram_media_image_origem check (length(source) <= 2000),
  constraint instagram_media_image_situacao check (status in ('na_fila', 'lido', 'falhou')),
  constraint instagram_media_image_motivo check (reason is null or reason ~ '^[a-z_]{2,40}$'),
  -- A fila: só a que espera tem a próxima volta.
  constraint instagram_media_image_fila check ((status = 'na_fila') = (next_at is not null)),
  -- A lida tem o resultado inteiro e a hora, sem motivo; a que falhou tem o motivo. (Escritas como implicação: a
  -- situação fora da lista fica só com a regra dela, `instagram_media_image_situacao`.)
  constraint instagram_media_image_lido check (
    status <> 'lido' or (colors is not null and phash is not null and layout is not null and text_grid is not null and text_pct is not null
                         and text_lines is not null and has_price is not null and read_at is not null and reason is null)),
  constraint instagram_media_image_falhou check (status <> 'falhou' or reason is not null),
  -- O resultado só existe na lida (a mídia que muda volta à fila sem o de antes).
  constraint instagram_media_image_resultado check (status = 'lido' or (colors is null and phash is null and layout is null and text_grid is null)),
  -- O tamanho só é lido de uma lista (`case`: a ordem do `and` não é garantida, e o tamanho de um objeto é erro).
  constraint instagram_media_image_cores check (colors is null or case when jsonb_typeof(colors) = 'array' then jsonb_array_length(colors) between 1 and 8 else false end),
  constraint instagram_media_image_phash check (phash is null or phash ~ '^[0-9a-f]{16}$'),
  constraint instagram_media_image_mapa check (layout is null or layout ~ '^[0-9a-f]{96}$'),
  constraint instagram_media_image_grade check (text_grid is null or text_grid ~ '^[01]{36}$'),
  constraint instagram_media_image_texto check (
    (text_pct is null or text_pct between 0 and 100) and (text_lines is null or text_lines between 0 and 500)),
  constraint instagram_media_image_medidas check (
    (width is null or width between 1 and 20000) and (height is null or height between 1 and 20000)
    and (bytes is null or bytes between 0 and 104857600)
    and (took_ms is null or took_ms between 0 and 3600000) and (ocr_ms is null or ocr_ms between 0 and 3600000)
    and (rss_mb is null or rss_mb between 0 and 1000000)),
  constraint instagram_media_image_tentativas check (attempts between 0 and 1000)
);
create index if not exists idx_instagram_media_image_tenant on liame.instagram_media_image (tenant_id);
-- A marca (a rotina que abre a vez procura as marcas com publicação para ler).
create index if not exists idx_instagram_media_image_marca on liame.instagram_media_image (tenant_id, brand_id);
-- A fila da rotina: as que esperam, pela próxima volta.
create index if not exists idx_instagram_media_image_fila on liame.instagram_media_image (next_at) where status = 'na_fila';

alter table liame.instagram_media_image enable row level security;
alter table liame.instagram_media_image force row level security;
drop policy if exists instagram_media_image_isolamento on liame.instagram_media_image;
create policy instagram_media_image_isolamento on liame.instagram_media_image
  using (tenant_id = liame.current_tenant_id() or liame.system_scope())
  with check (tenant_id = liame.current_tenant_id() or liame.system_scope());
grant select, insert, update on liame.instagram_media_image to liame_app;

-- ------------------------------------------------------------ conferência

do $$ begin
  if (select count(*) from information_schema.columns
       where table_schema = 'liame' and table_name = 'instagram_media_image'
         and column_name in ('connected_account_id', 'media_id', 'tenant_id', 'brand_id', 'source', 'status', 'reason', 'next_at', 'attempts',
                             'colors', 'phash', 'layout', 'text_grid', 'text_pct', 'text_lines', 'has_price', 'width', 'height', 'bytes',
                             'took_ms', 'ocr_ms', 'rss_mb', 'read_at', 'created_at', 'updated_at')) <> 25 then
    raise exception '0178: as colunas da leitura das imagens não entraram';
  end if;
  if (select count(*) from pg_constraint where conrelid = 'liame.instagram_media_image'::regclass
       and conname in ('instagram_media_image_publicacao', 'instagram_media_image_origem', 'instagram_media_image_situacao',
                       'instagram_media_image_motivo', 'instagram_media_image_fila', 'instagram_media_image_lido', 'instagram_media_image_falhou',
                       'instagram_media_image_resultado', 'instagram_media_image_cores', 'instagram_media_image_phash', 'instagram_media_image_mapa',
                       'instagram_media_image_grade', 'instagram_media_image_texto', 'instagram_media_image_medidas',
                       'instagram_media_image_tentativas')) <> 15 then
    raise exception '0178: as regras da leitura das imagens não entraram';
  end if;
  if not exists (select 1 from pg_class where oid = 'liame.instagram_media_image'::regclass and relrowsecurity and relforcerowsecurity) then
    raise exception '0178: a RLS da leitura das imagens não está ligada e forçada';
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'liame' and tablename = 'instagram_media_image' and policyname = 'instagram_media_image_isolamento') then
    raise exception '0178: a política da leitura das imagens não entrou';
  end if;
  -- Um privilégio por vez: com a lista, o `has_table_privilege` responde sim com qualquer um deles.
  if not (has_table_privilege('liame_app', 'liame.instagram_media_image', 'select') and has_table_privilege('liame_app', 'liame.instagram_media_image', 'insert')
          and has_table_privilege('liame_app', 'liame.instagram_media_image', 'update')) then
    raise exception '0178: o liame_app não alcança a leitura das imagens';
  end if;
  if (select count(*) from pg_indexes where schemaname = 'liame'
       and indexname in ('idx_instagram_media_image_tenant', 'idx_instagram_media_image_marca', 'idx_instagram_media_image_fila')) <> 3 then
    raise exception '0178: os índices da leitura das imagens não entraram';
  end if;
end $$;
