-- 0183 · Trazer do Instagram para Fotos (plano de conteúdo, PC3, parte 3; `docs/plano-conteudo.md` §6.1; D-PC-38,
-- aprovada pelo dono em 28/11/2026 com o protótipo P48, estado `fotos-instagram`). Na aba "Do seu Instagram" de Fotos, a
-- empresa traz para Fotos os próprios posts da conta do Instagram ligada à marca, um por um ou "todos os que dá". O
-- carrossel entra item por item; o Reels sem o arquivo (a Meta não entrega o vídeo com música licenciada) e o vídeo ficam
-- de fora, com o motivo. A foto trazida é uma foto de Fotos como a enviada (`brand_photo`, a mesma cópia regravada, a
-- mesma chave de objeto, o mesmo prazo e o mesmo expurgo), com a origem marcada aqui: o post e a data, e o resultado
-- daquele post, que conta como o PRIMEIRO USO da foto (a regra dos 21 dias, o "foi bem / foi mal" e a lista de usos).
-- A que já está em Fotos (o mesmo arquivo, pelo índice `brand_photo_repetida`) não entra de novo. Sob as funções
-- `fotos`, `videos` e `plano_conteudo` (desligadas). Sem IA.
-- (1) `brand_photo_import`: o pedido de trazer cada post (um por post na marca: o mesmo post não é trazido duas vezes).
--     A fila do worker é a própria linha (`status` `na_fila`, `next_at`, SKIP LOCKED), com a vez do "um por um" (0) na
--     frente da de "todos os que dá" (1). Guarda o post como estava quando foi pedido (o tipo, o endereço e a data: a
--     leitura de "Do seu Instagram" tira da lista o que sai das mais novas) e o resultado dele, medido pelo código como a
--     medida do plano (o alcance contra a mediana da conta no mesmo formato, sem o próprio post; acima ou abaixo com 20%),
--     com a próxima medida (`result_due_at`) enquanto ele ainda está contando.
-- (2) `brand_photo_import_item`: cada item do post (a foto, ou cada item do carrossel), uma linha por item: `entrou` (a
--     foto nova, que tem esta linha como a origem), `ja_esta` (o mesmo arquivo já estava em Fotos: a foto que já estava) ou
--     `nao_da` (o vídeo, a foto pequena demais, o arquivo que não abre; com o motivo). Sai com o pedido.
-- Nenhuma imagem, nenhum texto de terceiro (a legenda não é guardada aqui). Das empresas. Idempotente; uma transação por
-- arquivo (ADR-018).

-- ------------------------------------------------------------ (1) o pedido de trazer cada post

create table if not exists liame.brand_photo_import (
  id                    uuid primary key,
  tenant_id             uuid not null references liame.organization (id) on delete cascade,
  brand_id              uuid not null references liame.brand (id) on delete cascade,
  -- A conta do Instagram de onde o post vem (a desligada deixa o pedido sem conta: a vez dele termina sem baixar nada).
  connected_account_id  uuid references liame.connected_account (id) on delete set null,
  -- O id do post no Instagram.
  media_id              text not null,
  -- `foto`, `carrossel`, `video` ou `reels`, como a leitura de "Do seu Instagram" gravou.
  kind                  text not null,
  permalink             text,
  published_at          timestamptz not null,
  -- `na_fila` (a fila do worker), `trazido` (os itens foram tratados: algum entrou ou já estava), `nao_da` (nenhum item
  -- dá: o vídeo, a foto pequena demais; com o motivo) ou `falhou` (a Meta não deu o post; com o motivo).
  status                text not null default 'na_fila',
  reason                text,
  -- 0: "Trazer para Fotos" de um post (a pessoa espera na tela); 1: "Trazer todos os que dá" (atrás).
  priority              smallint not null default 0,
  next_at               timestamptz,
  attempts              smallint not null default 0,
  -- Quantos itens o post tem (o carrossel), conhecido depois de a Meta responder.
  items                 smallint,
  -- O resultado do post, o primeiro uso da foto: `acima`, `na_media`, `abaixo`, `sem_media`, `sem_numero` ou `esperando`
  -- (o post ainda contando), com o motivo do `sem_*` em código, o alcance e a base da conta.
  result                text,
  result_reason         text,
  result_reach          bigint,
  result_baseline       numeric(14, 1),
  result_at             timestamptz,
  -- Quando o resultado se mede de novo (o post com menos de 7 dias); nulo quando ele é o final.
  result_due_at         timestamptz,
  -- Quem pediu (a foto que entra leva o nome dele em "quem enviou").
  requested_by          uuid references liame.app_user (id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint brand_photo_import_post unique (brand_id, media_id),
  constraint brand_photo_import_id_do_post check (media_id ~ '^[0-9]{1,40}$'),
  constraint brand_photo_import_tipo check (kind in ('foto', 'carrossel', 'video', 'reels')),
  constraint brand_photo_import_endereco check (permalink is null or length(permalink) between 1 and 500),
  constraint brand_photo_import_situacao check (status in ('na_fila', 'trazido', 'nao_da', 'falhou')),
  constraint brand_photo_import_motivo check (reason is null or reason ~ '^[a-z_]{2,40}$'),
  -- A fila: só o que espera tem a próxima volta.
  constraint brand_photo_import_fila check ((status = 'na_fila') = (next_at is not null)),
  -- O que não deu e o que falhou têm o motivo.
  constraint brand_photo_import_sem_motivo check (status not in ('nao_da', 'falhou') or reason is not null),
  constraint brand_photo_import_vez check (priority in (0, 1)),
  constraint brand_photo_import_tentativas check (attempts between 0 and 1000),
  constraint brand_photo_import_itens check (items is null or items between 1 and 20),
  constraint brand_photo_import_resultado check (
    result is null or result in ('acima', 'na_media', 'abaixo', 'sem_media', 'sem_numero', 'esperando')),
  constraint brand_photo_import_motivo_do_resultado check (result_reason is null or result_reason ~ '^[a-z_]{2,40}$'),
  constraint brand_photo_import_numeros check (coalesce(result_reach, 0) >= 0 and coalesce(result_baseline, 0) >= 0),
  -- A próxima medida só existe com um resultado (escrita como implicação: o resultado nulo nunca chega a ela).
  constraint brand_photo_import_proxima_medida check (result_due_at is null or result is not null)
);
create index if not exists idx_brand_photo_import_tenant on liame.brand_photo_import (tenant_id, brand_id);
-- A fila da rotina: o que espera, a vez do "um por um" primeiro e o mais atrasado antes.
create index if not exists idx_brand_photo_import_fila on liame.brand_photo_import (priority, next_at) where status = 'na_fila';
-- A medida de novo do resultado (o post que ainda estava contando quando entrou).
create index if not exists idx_brand_photo_import_medida on liame.brand_photo_import (result_due_at) where result_due_at is not null;
-- A conta (a chave estrangeira).
create index if not exists idx_brand_photo_import_conta on liame.brand_photo_import (connected_account_id) where connected_account_id is not null;

alter table liame.brand_photo_import enable row level security;
alter table liame.brand_photo_import force row level security;
drop policy if exists brand_photo_import_isolamento on liame.brand_photo_import;
create policy brand_photo_import_isolamento on liame.brand_photo_import
  using (tenant_id = liame.current_tenant_id() or liame.system_scope())
  with check (tenant_id = liame.current_tenant_id() or liame.system_scope());
grant select, insert, update on liame.brand_photo_import to liame_app;

-- ------------------------------------------------------------ (2) cada item do post

create table if not exists liame.brand_photo_import_item (
  import_id   uuid not null references liame.brand_photo_import (id) on delete cascade,
  -- O id do item no Instagram (o do próprio post, na foto; o de cada item, no carrossel).
  item_id     text not null,
  tenant_id   uuid not null references liame.organization (id) on delete cascade,
  brand_id    uuid not null references liame.brand (id) on delete cascade,
  -- A posição no post (1 na foto; de 1 a 20 no carrossel).
  position    smallint not null,
  -- `entrou` (a foto nova de Fotos), `ja_esta` (o mesmo arquivo já estava em Fotos) ou `nao_da` (com o motivo).
  status      text not null,
  reason      text,
  -- A foto de Fotos: a que entrou (esta linha é a origem dela) ou a que já estava. A foto apagada de vez deixa a linha sem
  -- ela (o post pode ser trazido de novo).
  photo_id    uuid references liame.brand_photo (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (import_id, item_id),
  constraint brand_photo_import_item_id check (item_id ~ '^[0-9]{1,40}$'),
  constraint brand_photo_import_item_posicao check (position between 1 and 20),
  constraint brand_photo_import_item_situacao check (status in ('entrou', 'ja_esta', 'nao_da')),
  constraint brand_photo_import_item_motivo check (reason is null or reason ~ '^[a-z_]{2,40}$'),
  constraint brand_photo_import_item_sem_motivo check (status <> 'nao_da' or reason is not null)
);
create index if not exists idx_brand_photo_import_item_tenant on liame.brand_photo_import_item (tenant_id, brand_id);
-- A origem de cada foto: uma linha só por foto que entrou (a lista de Fotos e a R4 leem por ela).
create unique index if not exists brand_photo_import_item_origem on liame.brand_photo_import_item (photo_id) where status = 'entrou';
-- A foto que já estava (a chave estrangeira).
create index if not exists idx_brand_photo_import_item_foto on liame.brand_photo_import_item (photo_id) where photo_id is not null;

alter table liame.brand_photo_import_item enable row level security;
alter table liame.brand_photo_import_item force row level security;
drop policy if exists brand_photo_import_item_isolamento on liame.brand_photo_import_item;
create policy brand_photo_import_item_isolamento on liame.brand_photo_import_item
  using (tenant_id = liame.current_tenant_id() or liame.system_scope())
  with check (tenant_id = liame.current_tenant_id() or liame.system_scope());
grant select, insert, update on liame.brand_photo_import_item to liame_app;

-- ------------------------------------------------------------ conferência

do $$ begin
  if (select count(*) from information_schema.columns
       where table_schema = 'liame' and table_name = 'brand_photo_import'
         and column_name in ('id', 'tenant_id', 'brand_id', 'connected_account_id', 'media_id', 'kind', 'permalink', 'published_at', 'status',
                             'reason', 'priority', 'next_at', 'attempts', 'items', 'result', 'result_reason', 'result_reach', 'result_baseline',
                             'result_at', 'result_due_at', 'requested_by', 'created_at', 'updated_at')) <> 23 then
    raise exception '0183: as colunas do pedido de trazer do Instagram não entraram';
  end if;
  if (select count(*) from information_schema.columns
       where table_schema = 'liame' and table_name = 'brand_photo_import_item'
         and column_name in ('import_id', 'item_id', 'tenant_id', 'brand_id', 'position', 'status', 'reason', 'photo_id', 'created_at',
                             'updated_at')) <> 10 then
    raise exception '0183: as colunas dos itens trazidos do Instagram não entraram';
  end if;
  if (select count(*) from pg_constraint where conrelid = 'liame.brand_photo_import'::regclass
       and conname in ('brand_photo_import_post', 'brand_photo_import_id_do_post', 'brand_photo_import_tipo', 'brand_photo_import_endereco',
                       'brand_photo_import_situacao', 'brand_photo_import_motivo', 'brand_photo_import_fila', 'brand_photo_import_sem_motivo',
                       'brand_photo_import_vez', 'brand_photo_import_tentativas', 'brand_photo_import_itens', 'brand_photo_import_resultado',
                       'brand_photo_import_motivo_do_resultado', 'brand_photo_import_numeros', 'brand_photo_import_proxima_medida')) <> 15 then
    raise exception '0183: as regras do pedido de trazer do Instagram não entraram';
  end if;
  if (select count(*) from pg_constraint where conrelid = 'liame.brand_photo_import_item'::regclass
       and conname in ('brand_photo_import_item_id', 'brand_photo_import_item_posicao', 'brand_photo_import_item_situacao',
                       'brand_photo_import_item_motivo', 'brand_photo_import_item_sem_motivo')) <> 5 then
    raise exception '0183: as regras dos itens trazidos do Instagram não entraram';
  end if;
  if (select count(*) from pg_class where oid in ('liame.brand_photo_import'::regclass, 'liame.brand_photo_import_item'::regclass)
       and relrowsecurity and relforcerowsecurity) <> 2 then
    raise exception '0183: a RLS de trazer do Instagram não está ligada e forçada';
  end if;
  if (select count(*) from pg_policies where schemaname = 'liame'
       and policyname in ('brand_photo_import_isolamento', 'brand_photo_import_item_isolamento')) <> 2 then
    raise exception '0183: as políticas de trazer do Instagram não entraram';
  end if;
  -- Um privilégio por vez: com a lista, o `has_table_privilege` responde sim com qualquer um deles.
  if not (has_table_privilege('liame_app', 'liame.brand_photo_import', 'select') and has_table_privilege('liame_app', 'liame.brand_photo_import', 'insert')
          and has_table_privilege('liame_app', 'liame.brand_photo_import', 'update')
          and has_table_privilege('liame_app', 'liame.brand_photo_import_item', 'select')
          and has_table_privilege('liame_app', 'liame.brand_photo_import_item', 'insert')
          and has_table_privilege('liame_app', 'liame.brand_photo_import_item', 'update')) then
    raise exception '0183: o liame_app não alcança trazer do Instagram';
  end if;
  if (select count(*) from pg_indexes where schemaname = 'liame'
       and indexname in ('idx_brand_photo_import_tenant', 'idx_brand_photo_import_fila', 'idx_brand_photo_import_medida', 'idx_brand_photo_import_conta',
                         'idx_brand_photo_import_item_tenant', 'brand_photo_import_item_origem', 'idx_brand_photo_import_item_foto')) <> 7 then
    raise exception '0183: os índices de trazer do Instagram não entraram';
  end if;
end $$;
