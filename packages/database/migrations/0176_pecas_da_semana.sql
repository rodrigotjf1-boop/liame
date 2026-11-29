-- 0176 · As peças da semana (PC6, parte 1; `docs/plano-conteudo.md` §7.4 e §13; D-PC-3, D-PC-22, D-PC-24 e D-PC-25,
-- aprovadas pelo dono em 28/11/2026). O Social media prepara a peça de cada item do plano de conteúdo aprovado pelo mesmo
-- caminho dos posts dele (o prompt `social.post`, a conferência do código, o post na Agenda e o pedido `post_publicar` em
-- Aprovações, feito em nome de quem aprovou o calendário), e as peças de cada semana (de segunda a domingo, no fuso da
-- loja) vão a Aprovações num lote, aprovado de uma vez com a chave de acesso ou o código do app (`approve-batch`).
-- (1) `content_plan_item`: a peça de cada item: a situação (`piece_status`), o porquê em código (`piece_reason`), o que
--     mudou na peça ou o que a conferência barrou, só os nomes (`piece_notes`), as tentativas e a próxima volta
--     (`piece_attempts`, `piece_next_at`: a nova tentativa ou o prazo da "Foto a produzir"), quando a peça acabou
--     (`piece_done_at`), o post que saiu dela (`post_id`, um item por post) e a foto que chegou de Fotos para a "Foto a
--     produzir" (`produced_photo_id`, `produced_at`; a PC3 ligará sozinha, e por ora uma pessoa marca). O calendário
--     aprovado não muda: a foto que chegou fica à parte, fora do hash da aprovação.
-- (2) `content_plan_week`: a vez de cada semana do plano, uma por plano e semana (`content_plan_week_semana`: a rotina que
--     roda duas vezes não abre em dobro), com a fila do worker (SKIP LOCKED na própria linha), a semana que abriu na
--     aprovação (`first_week`: a que começa em menos de 5 dias, com o lote em até 24 horas e a foto até a véspera do item
--     às 14h) e quando o lote chegou (`ready_at`: nenhuma peça mais sendo preparada, fora as que esperam a foto).
-- NENHUM texto: o da peça fica no post (`social_post_channel.body`). Nada publica por aqui: o post só sai com a aprovação
-- de uma pessoa, com a chave de acesso ou o código do app. Sob as funções `plano_conteudo` (desligada) e `social_write`,
-- e com a `ia`. Das empresas. Idempotente; uma transação por arquivo (ADR-018).

-- ------------------------------------------------------------ (1) a peça de cada item

alter table liame.content_plan_item add column if not exists piece_status text;
alter table liame.content_plan_item add column if not exists piece_reason text;
alter table liame.content_plan_item add column if not exists piece_notes text[];
alter table liame.content_plan_item add column if not exists piece_attempts smallint not null default 0;
alter table liame.content_plan_item add column if not exists piece_next_at timestamptz;
alter table liame.content_plan_item add column if not exists piece_done_at timestamptz;
alter table liame.content_plan_item add column if not exists post_id uuid references liame.social_post (id) on delete set null;
alter table liame.content_plan_item add column if not exists produced_photo_id uuid references liame.brand_photo (id) on delete set null;
alter table liame.content_plan_item add column if not exists produced_at timestamptz;

do $$ begin
  -- Onde a peça está: nula antes de a semana abrir; `esperando` (o Social media prepara), `esperando_foto` (a "Foto a
  -- produzir" até o prazo), `pronta` (o post na Agenda e o pedido em Aprovações), `barrada` (a conferência barrou),
  -- `fora` (o item saiu, com o motivo) ou `falhou` (depois das tentativas).
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan_item'::regclass and conname = 'content_plan_item_peca_situacao') then
    alter table liame.content_plan_item add constraint content_plan_item_peca_situacao
      check (piece_status is null or piece_status in ('esperando', 'esperando_foto', 'pronta', 'barrada', 'fora', 'falhou'));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan_item'::regclass and conname = 'content_plan_item_peca_motivo') then
    alter table liame.content_plan_item add constraint content_plan_item_peca_motivo check (piece_reason is null or piece_reason ~ '^[a-z_]{2,40}$');
  end if;
  -- Os nomes do que mudou na peça (`outra_foto`, `virou_foto`) ou do que a conferência barrou; nunca o texto.
  -- (O tamanho é conferido à parte: a expressão regular do Postgres não aceita repetição acima de 255.)
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan_item'::regclass and conname = 'content_plan_item_peca_notas') then
    alter table liame.content_plan_item add constraint content_plan_item_peca_notas
      check (piece_notes is null or (cardinality(piece_notes) between 1 and 20 and array_to_string(piece_notes, ',') ~ '^[a-z_,]+$'
                                     and length(array_to_string(piece_notes, ',')) <= 840));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan_item'::regclass and conname = 'content_plan_item_peca_tentativas') then
    alter table liame.content_plan_item add constraint content_plan_item_peca_tentativas check (piece_attempts between 0 and 20);
  end if;
  -- A peça que acabou tem a hora em que acabou; a que espera (ou ainda não abriu), não.
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan_item'::regclass and conname = 'content_plan_item_peca_fim') then
    alter table liame.content_plan_item add constraint content_plan_item_peca_fim
      check ((piece_done_at is not null) = coalesce(piece_status in ('pronta', 'barrada', 'fora', 'falhou'), false));
  end if;
  -- O post é só da peça pronta. Nula aceita qualquer situação: o post apagado (`on delete set null`, V185) não trava nada.
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan_item'::regclass and conname = 'content_plan_item_peca_post') then
    alter table liame.content_plan_item add constraint content_plan_item_peca_post check (post_id is null or coalesce(piece_status = 'pronta', false));
  end if;
  -- A foto que chegou tem a hora em que chegou (a foto apagada depois deixa a hora, sem travar nada: V185).
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan_item'::regclass and conname = 'content_plan_item_foto_produzida') then
    alter table liame.content_plan_item add constraint content_plan_item_foto_produzida check (produced_photo_id is null or produced_at is not null);
  end if;
end $$;

-- Uma peça por post: o post que saiu de um item não serve a outro (V24).
create unique index if not exists uq_content_plan_item_post on liame.content_plan_item (post_id) where post_id is not null;
-- A chave estrangeira da foto que chegou (apagar a foto procura os itens dela).
create index if not exists idx_content_plan_item_foto_produzida on liame.content_plan_item (produced_photo_id) where produced_photo_id is not null;

-- ------------------------------------------------------------ (2) a vez de cada semana

create table if not exists liame.content_plan_week (
  id              uuid primary key,
  tenant_id       uuid not null references liame.organization (id) on delete cascade,
  plan_id         uuid not null references liame.content_plan (id) on delete cascade,
  -- A segunda-feira da semana, no fuso da loja do plano.
  week_start      date not null,
  -- A semana que começa em menos de 5 dias quando o calendário é aprovado (D-PC-24 e D-PC-25): o lote abre na aprovação
  -- (chega em até 24 horas) e a "Foto a produzir" vai até a véspera do item, às 14h.
  first_week      boolean not null default false,
  -- `preparando` (a vez está aberta: peças sendo preparadas ou esperando a foto), `pronta` (toda peça acabou) ou
  -- `descartada` (o plano saiu de `aprovado` antes).
  status          text not null default 'preparando',
  -- O porquê da espera ou do descarte, em código (`ia_desligada`, `sem_canal`, `plano_encerrado`…).
  reason          text,
  -- As falhas fora do previsto seguidas (a volta espera mais a cada uma); o sucesso zera.
  attempts        smallint not null default 0,
  next_attempt_at timestamptz,
  -- Quando o lote chegou: nenhuma peça mais sendo preparada (as que esperam a foto entram depois, sozinhas).
  ready_at        timestamptz,
  finished_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  -- Uma vez por semana do plano: a rotina que roda duas vezes não abre em dobro (V24).
  constraint content_plan_week_semana unique (plan_id, week_start),
  constraint content_plan_week_segunda check (extract(isodow from week_start) = 1),
  constraint content_plan_week_situacao check (status in ('preparando', 'pronta', 'descartada')),
  constraint content_plan_week_motivo check (reason is null or reason ~ '^[a-z_]{2,40}$'),
  constraint content_plan_week_tentativas check (attempts between 0 and 1000),
  -- Quem acabou tem a hora em que acabou; quem prepara, não.
  constraint content_plan_week_fim check ((finished_at is not null) = (status <> 'preparando'))
);
create index if not exists idx_content_plan_week_tenant on liame.content_plan_week (tenant_id);
-- A fila da rotina: as semanas que preparam, pela próxima volta.
create index if not exists idx_content_plan_week_fila on liame.content_plan_week (next_attempt_at) where status = 'preparando';

alter table liame.content_plan_week enable row level security;
alter table liame.content_plan_week force row level security;
drop policy if exists content_plan_week_isolamento on liame.content_plan_week;
create policy content_plan_week_isolamento on liame.content_plan_week
  using (tenant_id = liame.current_tenant_id() or liame.system_scope())
  with check (tenant_id = liame.current_tenant_id() or liame.system_scope());
grant select, insert, update on liame.content_plan_week to liame_app;

-- ------------------------------------------------------------ (3) a foto de Fotos apagada de vez (ERR-253, da 0172)

-- A regra `content_plan_item_midia` (a foto de Fotos OU a "Foto a produzir") esbarrava no `on delete set null` da foto:
-- quando a rotina de Fotos apagava de vez uma foto usada num item sem "Foto a produzir", o `delete` da foto falhava. A
-- regra sai do banco: a R5 é conferida pelo código quando o Estrategista propõe o item, e a peça sem a foto espera o
-- prazo e troca por outra de Fotos, ou o item sai (D-PC-24, a rotina das peças).
alter table liame.content_plan_item drop constraint if exists content_plan_item_midia;

-- ------------------------------------------------------------ conferência

do $$ begin
  if exists (select 1 from pg_constraint where conrelid = 'liame.content_plan_item'::regclass and conname = 'content_plan_item_midia') then
    raise exception '0176: a regra da mídia do item ainda trava a foto apagada';
  end if;
  if (select count(*) from information_schema.columns
       where table_schema = 'liame' and table_name = 'content_plan_item'
         and column_name in ('piece_status', 'piece_reason', 'piece_notes', 'piece_attempts', 'piece_next_at', 'piece_done_at', 'post_id',
                             'produced_photo_id', 'produced_at')) <> 9 then
    raise exception '0176: as colunas da peça de cada item não entraram';
  end if;
  if (select count(*) from pg_constraint where conrelid = 'liame.content_plan_item'::regclass
       and conname in ('content_plan_item_peca_situacao', 'content_plan_item_peca_motivo', 'content_plan_item_peca_notas', 'content_plan_item_peca_tentativas',
                       'content_plan_item_peca_fim', 'content_plan_item_peca_post', 'content_plan_item_foto_produzida')) <> 7 then
    raise exception '0176: as regras da peça de cada item não entraram';
  end if;
  if not exists (select 1 from pg_indexes where schemaname = 'liame' and indexname = 'uq_content_plan_item_post') then
    raise exception '0176: o índice de uma peça por post não entrou';
  end if;
  if (select count(*) from information_schema.columns
       where table_schema = 'liame' and table_name = 'content_plan_week'
         and column_name in ('id', 'tenant_id', 'plan_id', 'week_start', 'first_week', 'status', 'reason', 'attempts', 'next_attempt_at', 'ready_at',
                             'finished_at', 'created_at', 'updated_at')) <> 13 then
    raise exception '0176: as colunas da vez de cada semana não entraram';
  end if;
  if (select count(*) from pg_constraint where conrelid = 'liame.content_plan_week'::regclass
       and conname in ('content_plan_week_semana', 'content_plan_week_segunda', 'content_plan_week_situacao', 'content_plan_week_motivo',
                       'content_plan_week_tentativas', 'content_plan_week_fim')) <> 6 then
    raise exception '0176: as regras da vez de cada semana não entraram';
  end if;
  if not exists (select 1 from pg_class where oid = 'liame.content_plan_week'::regclass and relrowsecurity and relforcerowsecurity) then
    raise exception '0176: a RLS da vez de cada semana não está ligada e forçada';
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'liame' and tablename = 'content_plan_week' and policyname = 'content_plan_week_isolamento') then
    raise exception '0176: a política da vez de cada semana não entrou';
  end if;
  -- Um privilégio por vez: com a lista, o `has_table_privilege` responde sim com qualquer um deles.
  if not (has_table_privilege('liame_app', 'liame.content_plan_week', 'select') and has_table_privilege('liame_app', 'liame.content_plan_week', 'insert')
          and has_table_privilege('liame_app', 'liame.content_plan_week', 'update')) then
    raise exception '0176: o liame_app não alcança a vez de cada semana';
  end if;
  if not exists (select 1 from pg_indexes where schemaname = 'liame' and indexname = 'idx_content_plan_week_fila') then
    raise exception '0176: o índice da fila das semanas não entrou';
  end if;
end $$;
