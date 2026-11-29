-- 0175 · O carrossel no trilho (PC7, parte 1; `docs/plano-conteudo.md` §13, D-PC-5; base de conhecimento §2.2,
-- reconferida em 28/11/2026 nas páginas oficiais da Meta). O post da marca (`social_post`, migration 0086) passa a poder
-- ser um carrossel de 2 a 10 fotos prontas de Fotos, da mesma marca, no Instagram e na Página do Facebook (sem Story e
-- sem o pacote). Sai pelo mesmo trilho do post: aprovado com o código do app, uma vez só, na hora marcada.
-- (1) `social_post.media` aceita `carrossel`; `carousel_aspect` guarda a proporção de todos os itens no Instagram (`1:1`
--     ou `4:5`, a da primeira foto: "Carousel images are all cropped based on the first image in the carousel"). No
--     carrossel, `photo_id` e `photo_sha256` são os da primeira foto (a capa na Agenda), e o recorte é de cada item
--     (`crop_pos` do post fica nulo). As regras antigas da mídia saem e voltam com o valor novo; o post de foto, o de
--     vídeo e o Story seguem como estão.
-- (2) `social_post_item`: as fotos do carrossel, na ordem (`position`, de 1 a 10): a foto de Fotos (nula quando é
--     apagada depois: o post não sai), o resumo do arquivo na hora do pedido (o que sai é o aprovado, A6-10), a posição
--     do recorte do Instagram na proporção do carrossel (nula = a foto já está nela, ou o post não vai ao Instagram) e o
--     arquivo do recorte que vai ao Instagram (gravado na publicação e apagado, com a chave, quando o canal termina).
-- (3) A capacidade `pagina_feed` no registro (v26.0, a das outras da Meta): o post da Página com várias fotos
--     (`POST /{page-id}/feed` com `message` e `attached_media`, cada foto enviada antes com `published=false`). No
--     Instagram, o carrossel usa o contêiner e o `media_publish` de sempre (`instagram_publish`); a conferência de "já
--     saiu" na Página lê os posts dela (`pagina_posts`, migration 0123).
-- Nada sai sem a função `plano_conteudo` (desligada) e a `social_write`. Nada de dado pessoal: as fotos são as que a
-- empresa enviou. Da distribuição (o registro) e das empresas (o post). Idempotente; uma transação por arquivo (ADR-018).

-- A semente grava em tabela com RLS forçada (V20).
select set_config('app.scope', 'sistema', true);

-- ------------------------------------------------------------ (1) o post em carrossel

alter table liame.social_post add column if not exists carousel_aspect text;

do $$ begin
  -- A mídia: a foto, o vídeo ou o carrossel. A regra antiga (foto ou vídeo) sai só se ainda não aceita o carrossel.
  if exists (select 1 from pg_constraint where conrelid = 'liame.social_post'::regclass and conname = 'social_post_media_check'
              and pg_get_constraintdef(oid) not like '%carrossel%') then
    alter table liame.social_post drop constraint social_post_media_check;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.social_post'::regclass and conname = 'social_post_media_check') then
    alter table liame.social_post add constraint social_post_media_check check (media in ('foto', 'video', 'carrossel'));
  end if;
  -- Os campos de cada mídia (0120): a foto e o carrossel sempre com o resumo e sem capa (o carrossel, com o da primeira
  -- foto e sem o recorte do post, que é de cada item); o vídeo sem o resumo e sem recorte, com no máximo uma capa presa.
  if exists (select 1 from pg_constraint where conrelid = 'liame.social_post'::regclass and conname = 'social_post_midia_check'
              and pg_get_constraintdef(oid) not like '%carrossel%') then
    alter table liame.social_post drop constraint social_post_midia_check;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.social_post'::regclass and conname = 'social_post_midia_check') then
    alter table liame.social_post add constraint social_post_midia_check check (
      (media = 'foto' and photo_sha256 is not null and cover_photo_id is null and cover_sha256 is null and cover_version is null)
      or (media = 'carrossel' and photo_sha256 is not null and crop_pos is null
          and cover_photo_id is null and cover_sha256 is null and cover_version is null)
      or (media = 'video' and photo_sha256 is null and crop_pos is null
          and (cover_photo_id is null) = (cover_sha256 is null)
          and (cover_sha256 is null or cover_sha256 ~ '^[0-9a-f]{64}$')
          and (cover_version is null or (cover_version >= 0 and cover_photo_id is null))));
  end if;
  -- O carrossel é um post do Liame (nunca o pacote, nunca o Story) e tem a proporção; fora dele, ela não existe.
  if not exists (select 1 from pg_constraint where conrelid = 'liame.social_post'::regclass and conname = 'social_post_carrossel_check') then
    alter table liame.social_post add constraint social_post_carrossel_check check (
      (media = 'carrossel') = (carousel_aspect is not null)
      and (media <> 'carrossel' or (kind = 'post' and format = 'post' and carousel_aspect in ('1:1', '4:5'))));
  end if;
end $$;

-- ------------------------------------------------------------ (2) os itens do carrossel

create table if not exists liame.social_post_item (
  id                   uuid primary key,
  tenant_id            uuid not null references liame.organization (id) on delete cascade,
  post_id              uuid not null references liame.social_post (id) on delete cascade,
  -- A ordem no carrossel: a primeira foto decide a proporção de todas.
  position             smallint not null constraint social_post_item_posicao check (position between 1 and 10),
  -- A foto de Fotos; nula quando ela é apagada depois (o plano muda e o post não sai).
  photo_id             uuid references liame.brand_photo (id) on delete set null,
  -- O resumo do arquivo da foto na hora do pedido: o que sai é o aprovado (A6-10).
  photo_sha256         text not null constraint social_post_item_resumo check (photo_sha256 ~ '^[0-9a-f]{64}$'),
  -- A posição do recorte do Instagram na proporção do carrossel, de 0 a 100 ao longo do lado que sobra; nula = a foto já
  -- está na proporção, ou o post não vai ao Instagram.
  crop_pos             smallint constraint social_post_item_recorte check (crop_pos between 0 and 100),
  -- O arquivo do recorte que vai ao Instagram, ao lado das fotos da marca; só enquanto o Instagram busca a imagem.
  instagram_object_key text constraint social_post_item_chave check (instagram_object_key is null or length(instagram_object_key) between 1 and 300),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint social_post_item_ordem unique (post_id, position),
  constraint social_post_item_foto unique (post_id, photo_id)
);

create index if not exists idx_social_post_item_tenant on liame.social_post_item (tenant_id, post_id);
-- A chave estrangeira da foto (apagar a foto procura os itens dela).
create index if not exists idx_social_post_item_foto on liame.social_post_item (photo_id) where photo_id is not null;

alter table liame.social_post_item enable row level security;
alter table liame.social_post_item force row level security;
drop policy if exists social_post_item_isolamento on liame.social_post_item;
create policy social_post_item_isolamento on liame.social_post_item
  using (tenant_id = liame.current_tenant_id() or liame.system_scope())
  with check (tenant_id = liame.current_tenant_id() or liame.system_scope());
drop policy if exists social_post_item_apaga_so_sistema on liame.social_post_item;
create policy social_post_item_apaga_so_sistema on liame.social_post_item as restrictive for delete using (liame.system_scope());
grant select, insert, update, delete on liame.social_post_item to liame_app;

-- ------------------------------------------------------------ (3) a capacidade da Página

insert into liame.connector_capability (provider, capability, api_version, read, write, required_scope, access_level, sunset_at, source_url, verified_at, notes) values
  ('meta_ads', 'pagina_feed', 'v26.0', false, true, '{pages_manage_posts,pages_read_engagement,pages_show_list}', 'Standard (testadores) ou Advanced', null,
   'https://developers.facebook.com/docs/graph-api/reference/page/feed/', '2026-11-28',
   'Graph API: o post da Página com várias fotos (o carrossel do Liame). Cada foto: POST /{page-id}/photos com url e published=false (a foto fica sem post, guardada cerca de 24 horas). O post: POST /{page-id}/feed com message e attached_media (a lista de media_fbid), que devolve o id do post. Token da Página de quem tem a tarefa CREATE_CONTENT. Fotos até 4 MB; o limite de itens não está escrito na página (o Liame manda até 10); só pelo trilho de ação, com as flags social_write e plano_conteudo')
on conflict (provider, capability) do nothing;

-- ------------------------------------------------------------ conferência

do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'liame' and table_name = 'social_post' and column_name = 'carousel_aspect') then
    raise exception '0175: a proporção do carrossel não entrou';
  end if;
  if (select count(*) from pg_constraint where conrelid = 'liame.social_post'::regclass
       and conname in ('social_post_media_check', 'social_post_midia_check', 'social_post_carrossel_check')
       and (conname = 'social_post_carrossel_check' or pg_get_constraintdef(oid) like '%carrossel%')) <> 3 then
    raise exception '0175: as regras do post em carrossel não entraram';
  end if;
  if (select count(*) from information_schema.columns
       where table_schema = 'liame' and table_name = 'social_post_item'
         and column_name in ('id', 'tenant_id', 'post_id', 'position', 'photo_id', 'photo_sha256', 'crop_pos', 'instagram_object_key', 'created_at', 'updated_at')) <> 10 then
    raise exception '0175: as colunas dos itens do carrossel não entraram';
  end if;
  if (select count(*) from pg_constraint where conrelid = 'liame.social_post_item'::regclass
       and conname in ('social_post_item_posicao', 'social_post_item_resumo', 'social_post_item_recorte', 'social_post_item_chave', 'social_post_item_ordem', 'social_post_item_foto')) <> 6 then
    raise exception '0175: as regras dos itens do carrossel não entraram';
  end if;
  if not exists (select 1 from pg_class where oid = 'liame.social_post_item'::regclass and relrowsecurity and relforcerowsecurity) then
    raise exception '0175: a RLS dos itens do carrossel não está ligada e forçada';
  end if;
  if (select count(*) from pg_policies where schemaname = 'liame' and tablename = 'social_post_item'
       and policyname in ('social_post_item_isolamento', 'social_post_item_apaga_so_sistema')) <> 2 then
    raise exception '0175: as políticas dos itens do carrossel não entraram';
  end if;
  -- Um privilégio por vez: com a lista, o `has_table_privilege` responde sim com qualquer um deles.
  if not (has_table_privilege('liame_app', 'liame.social_post_item', 'select') and has_table_privilege('liame_app', 'liame.social_post_item', 'insert')
          and has_table_privilege('liame_app', 'liame.social_post_item', 'update')) then
    raise exception '0175: o liame_app não alcança os itens do carrossel';
  end if;
  if not exists (select 1 from liame.connector_capability where provider = 'meta_ads' and capability = 'pagina_feed' and write and not read) then
    raise exception '0175: a capacidade do post com várias fotos na Página não entrou';
  end if;
end $$;
