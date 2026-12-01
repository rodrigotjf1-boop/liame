-- 0185 · Impulsionar a foto e o carrossel já publicados (plano de conteúdo, PC9, parte 1; a X5, parte 6, estendida; P42
-- como referência, sem tela nova). A campanha nova a partir de um post do Instagram (`instagram_media_id`, 0147) deixa de
-- ser só o Reels: a foto e o carrossel de Fotos › Do seu Instagram viram campanha pela mesma gaveta, como estão no post
-- (o guia "Use Posts as Instagram Ads" da Meta, lido em 30/11/2026, aceita o post do feed com uma foto, um vídeo, um
-- carrossel ou um Reels). A campanha guarda o tipo do post quando ele é pedido (`instagram_media_kind`): o estado que a
-- pessoa aprova diz o que vai virar anúncio (o Reels, a foto ou o carrossel) e não muda se o post sair da leitura do
-- Instagram depois; Aprovações também diz o tipo sem depender da leitura. As campanhas de antes, todas de Reels, ficam
-- com `reels`. Idempotente; uma transação por arquivo (ADR-018).

-- As campanhas que já existem ganham o tipo numa tabela com RLS forçada (V20): sem o escopo, o `update` não vê nada.
select set_config('app.scope', 'sistema', true);

alter table liame.ad_campaign_new add column if not exists instagram_media_kind text;

-- Antes desta migration, só o Reels virava campanha a partir de um post (0147).
update liame.ad_campaign_new set instagram_media_kind = 'reels' where instagram_media_id is not null and instagram_media_kind is null;

-- O tipo anda junto com o post: com o post, um dos três tipos (o `is not null` primeiro: com o nulo, o `in` dá nulo e a
-- regra passaria, V119); sem o post (a campanha com a peça), nulo.
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'liame.ad_campaign_new'::regclass and conname = 'ad_campaign_new_instagram_media_kind_check') then
    alter table liame.ad_campaign_new add constraint ad_campaign_new_instagram_media_kind_check
      check ((instagram_media_id is null and instagram_media_kind is null)
          or (instagram_media_id is not null and instagram_media_kind is not null and instagram_media_kind in ('reels', 'foto', 'carrossel')));
  end if;
end $$;

-- ------------------------------------------------------------ conferência

do $$ begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'liame' and table_name = 'ad_campaign_new' and column_name = 'instagram_media_kind') then
    raise exception '0185: a coluna instagram_media_kind não entrou';
  end if;
  if (select pg_get_constraintdef(oid) from pg_constraint
       where conrelid = 'liame.ad_campaign_new'::regclass and conname = 'ad_campaign_new_instagram_media_kind_check') not like '%carrossel%' then
    raise exception '0185: a regra do tipo do post não entrou';
  end if;
  if exists (select 1 from liame.ad_campaign_new where instagram_media_id is not null and instagram_media_kind is null) then
    raise exception '0185: ficou campanha de post sem o tipo';
  end if;
end $$;
