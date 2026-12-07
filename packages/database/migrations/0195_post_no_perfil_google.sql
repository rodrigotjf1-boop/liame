-- 0195 · O post no Perfil da Empresa no Google, o terceiro canal do post (A6, Z5; P19, aprovado pelo dono em 21/10/2026;
-- `plano-a6.md` D-A6-20 a D-A6-24). O Threads fica de fora: pede uma autorização nova da Meta.
-- (1) `social_post_channel`: o canal `google` (a loja do Perfil ligada à marca, provedor `google_business`). A regra do
--     canal troca (drop constraint if exists + add constraint, como na 0090); a do pacote não muda: o `google` é um canal
--     que o Liame publica, com a conta ligada, e nunca fica `pronto`.
--     O id do post na rede (`external_id`) passa de 120 para até 300 caracteres: o do Perfil é o nome inteiro
--     (`accounts/{a}/locations/{l}/localPosts/{p}`), que a referência não limita; com 120, o post que saiu com um nome
--     maior não se gravaria, e a nova tentativa não saberia que ele saiu. Só alarga: nenhuma linha antiga deixa de valer.
-- (2) Uma capacidade nova no registro: publicar, listar e apagar o post da loja (`localPosts` da My Business API v4, a
--     mesma versão das avaliações). Só pelo trilho de ação, com a flag dos posts (`social_write`) e a do Perfil
--     (`perfil_google`): nenhuma flag nova.
-- Conferido na referência oficial em 07/12/2026 (base de conhecimento §2.2): `POST …/v4/{parent=accounts/*/locations/*}/localPosts`
-- (volta o `LocalPost` com `name`, `state` e `searchUrl`); `GET …/localPosts` (`pageSize` até 100); `DELETE …/localPosts/*`
-- (volta o objeto vazio; "Returns NOT_FOUND if the local post does not exist"); escopo `business.manage`.
-- Idempotente; uma transação por arquivo (ADR-018). RLS como está.

-- As sementes gravam em tabelas com RLS forçada (V20).
select set_config('app.scope', 'sistema', true);

-- ------------------------------------------------------------ (1) o canal `google`

alter table liame.social_post_channel drop constraint if exists social_post_channel_channel_check;
alter table liame.social_post_channel add constraint social_post_channel_channel_check check (channel in ('instagram', 'facebook', 'google', 'tiktok', 'youtube'));
alter table liame.social_post_channel drop constraint if exists social_post_channel_external_id_check;
alter table liame.social_post_channel add constraint social_post_channel_external_id_check check (external_id is null or length(external_id) between 1 and 300);

-- ------------------------------------------------------------ (2) a capacidade

insert into liame.connector_capability (provider, capability, api_version, read, write, required_scope, access_level, sunset_at, source_url, verified_at, notes) values
  ('google_business', 'local_posts', 'v4', true, true, '{https://www.googleapis.com/auth/business.manage}', 'Acesso básico à API, liberado por pedido (0 QPM antes)', null,
   'https://developers.google.com/my-business/reference/rest/v4/accounts.locations.localPosts', '2026-12-07',
   'My Business API v4: o post da loja (POST …/localPosts com languageCode, summary, topicType STANDARD, media com mediaFormat PHOTO e sourceUrl, e o callToAction ORDER com o link do post), a lista dos posts (GET, para a conferência de "já saiu") e apagar (DELETE). A resposta traz name, state (LIVE, PROCESSING, REJECTED) e searchUrl. Só pelo trilho de ação, com as flags social_write e perfil_google')
on conflict (provider, capability) do nothing;

-- ------------------------------------------------------------ conferência

do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'liame.social_post_channel'::regclass and conname = 'social_post_channel_channel_check'
                  and pg_get_constraintdef(oid) like '%google%') then
    raise exception '0195: a regra do canal não aceita o google';
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.social_post_channel'::regclass and conname = 'social_post_channel_external_id_check'
                  and pg_get_constraintdef(oid) like '%300%') then
    raise exception '0195: o id do post na rede não chega a 300 caracteres';
  end if;
  if (select count(*) from pg_constraint where conrelid = 'liame.social_post_channel'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%length(external_id)%') <> 1 then
    raise exception '0195: sobrou outra regra do tamanho do id do post na rede';
  end if;
  if not exists (select 1 from liame.connector_capability where provider = 'google_business' and capability = 'local_posts' and api_version = 'v4') then
    raise exception '0195: a capacidade do post no Perfil não entrou';
  end if;
end $$;
