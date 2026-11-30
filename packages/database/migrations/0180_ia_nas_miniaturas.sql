-- 0180 · A IA nas miniaturas: a descrição do estilo da marca pelas miniaturas dos posts (plano de conteúdo, PC2, parte 4;
-- `docs/plano-conteudo.md` §5.3; D-PC-7 e D-PC-33, aprovadas pelo dono em 28/11/2026 com o protótipo P48, estados 8 a 10).
-- Uma linha por marca, em `instagram_style_description`: se a descrição está ligada (o Dono ou o Administrador liga, vendo
-- o preço; desligada por padrão), a fila do worker (a própria linha: `status`, `next_at`, SKIP LOCKED, como a 0178), a
-- descrição conferida (o estilo das fotos, os temas, o tom das legendas e o jeito da marca, cada item com os posts que o
-- mostram, pelo id da publicação), as miniaturas que foram ao modelo (o id e por que entrou), quando foi pedida a última
-- leitura por uma pessoa ("Ler de novo" vale uma vez por semana) e o custo da última leitura que chegou ao modelo.
-- A imagem NUNCA é guardada: o worker baixa a miniatura do endereço da Meta na hora da leitura, reduz, manda ao modelo e
-- descarta. Desligar apaga a descrição e as miniaturas (o custo e a hora da última leitura pedida ficam, para a regra da
-- semana e para o preço medido). Nenhum dado de cliente: a descrição é do estilo dos posts da própria marca, e a
-- conferência do servidor recusa dado pessoal, link e a descrição de quem aparece. Quem ligou e quem pediu a leitura
-- ficam ligados à pessoa (`on delete set null`). A rota de modelo da tarefa `estilo_das_miniaturas` NÃO entra aqui: ela
-- nasce numa migration própria, depois das duas rodadas pagas da avaliação aprovadas pelo dono; até lá, a leitura volta
-- "ainda não liberada" (`nao_liberada`) e nada é cobrado. Sob a função `plano_conteudo` (desligada). Das empresas.
-- Idempotente; uma transação por arquivo (ADR-018). Tem `drop policy if exists`: aplicar na nuvem pelo executor oficial (V52).

-- ------------------------------------------------------------ a descrição do estilo de cada marca

create table if not exists liame.instagram_style_description (
  brand_id          uuid primary key references liame.brand (id) on delete cascade,
  tenant_id         uuid not null references liame.organization (id) on delete cascade,
  -- Ligada pelo Dono ou pelo Administrador (D-PC-33); desligada por padrão.
  enabled           boolean not null default false,
  enabled_at        timestamptz,
  enabled_by        uuid references liame.app_user (id) on delete set null,
  -- A situação da leitura: `desligada`, `na_fila`, `lendo` (reservada pelo worker), `pronta`, `nao_liberada` (a tarefa
  -- sem rota de modelo), `esperando` (a IA desligada, o Social media desligado, o limite, as imagens lendo…) ou `falhou`.
  status            text not null default 'desligada',
  -- O porquê da espera ou da falha, em código (`sem_rota`, `ia_desligada`, `numero_fora`…).
  reason            text,
  -- A fila: quando o worker olha a marca de novo (a leitura pedida, a releitura dos 30 dias, a próxima tentativa).
  next_at           timestamptz,
  -- A marca da reserva do worker (só na `lendo`): só a vez que reservou termina a leitura.
  reserved_at       timestamptz,
  attempts          smallint not null default 0,
  -- A última leitura pedida por uma pessoa (ao ligar ou no "Ler de novo"): "Ler de novo" libera uma semana depois.
  asked_at          timestamptz,
  -- Quem pediu a leitura de agora (o limite de chamadas da pessoa vale para ela); nulo na releitura dos 30 dias.
  requested_by      uuid references liame.app_user (id) on delete set null,
  -- A descrição conferida (`{"style", "themes", "captions_tone", "brand_way"}`, contrato no servidor) e quando ficou pronta.
  description       jsonb,
  described_at      timestamptz,
  -- As miniaturas que foram ao modelo: `[{"id": "<publicação>", "reason": "melhor"}]`, até 30 (a imagem não).
  media             jsonb,
  -- O custo da última leitura que chegou ao modelo (micros de dólar, a soma das tentativas), quando, a linha de uso e o prompt.
  cost_usd_micros   bigint,
  cost_at           timestamptz,
  usage_id          uuid,
  prompt_version    text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint instagram_style_description_situacao check (status in ('desligada', 'na_fila', 'lendo', 'pronta', 'nao_liberada', 'esperando', 'falhou')),
  -- Ligada é toda situação menos `desligada`; só a desligada fica fora da fila.
  constraint instagram_style_description_ligada check (enabled = (status <> 'desligada') and (status = 'desligada') = (next_at is null)),
  -- A reserva só existe na `lendo`.
  constraint instagram_style_description_reserva check ((status = 'lendo') = (reserved_at is not null)),
  constraint instagram_style_description_motivo check (reason is null or reason ~ '^[a-z_]{2,40}$'),
  -- A descrição é um objeto, com a hora em que ficou pronta, e só existe ligada.
  constraint instagram_style_description_descricao check (
    (description is null) = (described_at is null) and (description is null or (enabled and jsonb_typeof(description) = 'object'))),
  -- As miniaturas são uma lista de até 30 e só existem com a descrição (o tamanho só é lido de uma lista: `case`).
  constraint instagram_style_description_miniaturas check (
    media is null or (description is not null and case when jsonb_typeof(media) = 'array' then jsonb_array_length(media) between 1 and 30 else false end)),
  constraint instagram_style_description_custo check ((cost_usd_micros is null) = (cost_at is null) and (cost_usd_micros is null or cost_usd_micros >= 0)),
  constraint instagram_style_description_prompt check (prompt_version is null or length(prompt_version) <= 80),
  constraint instagram_style_description_tentativas check (attempts between 0 and 1000)
);
create index if not exists idx_instagram_style_description_tenant on liame.instagram_style_description (tenant_id);
-- A fila da rotina: as ligadas, pela próxima volta.
create index if not exists idx_instagram_style_description_fila on liame.instagram_style_description (next_at) where enabled;

alter table liame.instagram_style_description enable row level security;
alter table liame.instagram_style_description force row level security;
drop policy if exists instagram_style_description_isolamento on liame.instagram_style_description;
create policy instagram_style_description_isolamento on liame.instagram_style_description
  using (tenant_id = liame.current_tenant_id() or liame.system_scope())
  with check (tenant_id = liame.current_tenant_id() or liame.system_scope());
grant select, insert, update on liame.instagram_style_description to liame_app;

-- ------------------------------------------------------------ conferência

do $$ begin
  if (select count(*) from information_schema.columns
       where table_schema = 'liame' and table_name = 'instagram_style_description'
         and column_name in ('brand_id', 'tenant_id', 'enabled', 'enabled_at', 'enabled_by', 'status', 'reason', 'next_at', 'reserved_at',
                             'attempts', 'asked_at', 'requested_by', 'description', 'described_at', 'media', 'cost_usd_micros', 'cost_at',
                             'usage_id', 'prompt_version', 'created_at', 'updated_at')) <> 21 then
    raise exception '0180: as colunas da descrição do estilo não entraram';
  end if;
  if (select count(*) from pg_constraint where conrelid = 'liame.instagram_style_description'::regclass
       and conname in ('instagram_style_description_situacao', 'instagram_style_description_ligada', 'instagram_style_description_reserva',
                       'instagram_style_description_motivo', 'instagram_style_description_descricao', 'instagram_style_description_miniaturas',
                       'instagram_style_description_custo', 'instagram_style_description_prompt', 'instagram_style_description_tentativas')) <> 9 then
    raise exception '0180: as regras da descrição do estilo não entraram';
  end if;
  if not exists (select 1 from pg_class where oid = 'liame.instagram_style_description'::regclass and relrowsecurity and relforcerowsecurity) then
    raise exception '0180: a RLS da descrição do estilo não está ligada e forçada';
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'liame' and tablename = 'instagram_style_description' and policyname = 'instagram_style_description_isolamento') then
    raise exception '0180: a política da descrição do estilo não entrou';
  end if;
  -- Um privilégio por vez: com a lista, o `has_table_privilege` responde sim com qualquer um deles.
  if not (has_table_privilege('liame_app', 'liame.instagram_style_description', 'select')
          and has_table_privilege('liame_app', 'liame.instagram_style_description', 'insert')
          and has_table_privilege('liame_app', 'liame.instagram_style_description', 'update')) then
    raise exception '0180: o liame_app não alcança a descrição do estilo';
  end if;
  if (select count(*) from pg_indexes where schemaname = 'liame'
       and indexname in ('idx_instagram_style_description_tenant', 'idx_instagram_style_description_fila')) <> 2 then
    raise exception '0180: os índices da descrição do estilo não entraram';
  end if;
  -- A rota de modelo da tarefa nova não entra nesta migration (ela espera as duas rodadas pagas aprovadas pelo dono).
  if exists (select 1 from liame.ai_model_route where task = 'estilo_das_miniaturas' and created_by like '%migration 0180%') then
    raise exception '0180: a rota de modelo da descrição do estilo não pode nascer aqui';
  end if;
end $$;
