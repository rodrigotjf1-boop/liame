-- 0199 · O anúncio de bebida alcoólica (A4, X10, partes a a c; `docs/plano-a4.md` §3.1 e D-A4-49 a D-A4-58; protótipo
-- P53, aprovado pelo dono em 07/12/2026). A parte 0 (D-A4-59) entrou antes, sem migration.
-- (1) A função `anuncio_bebida`, desligada, que a distribuição liga por empresa depois do eval e dos textos (D-A4-50).
-- (2) `brand_alcohol_ads`: o ajuste "Anúncios com bebida alcoólica" de Minha marca, um por marca (vale para todas as lojas
--     dela). Só o Dono liga, com a chave de acesso ou o código do app (`confirmed_with`), e com a declaração da empresa: a
--     loja tem as licenças, não vende nem serve a menores de 18 e responde pelo anúncio que aprova. Guarda a versão do
--     texto declarado (`declaration_version`), a frase da cláusula escolhida (`warning`, uma das 6 frases comuns às
--     Resoluções 01, 02 e 03 de 2008 do CONAR; `moderacao` de padrão), quem ligou e quando, e quem desligou e quando.
--     Desligar não apaga a linha: a declaração de antes fica, e ligar de novo pede outra.
-- (3) `ad_piece_request.alcohol`: o pedido de peça que foi pelo caminho de bebida (`criativo.bebida`).
-- (4) `ad_piece_version.warning`: a frase da cláusula da versão da peça de bebida, posta pelo código no fim do texto e
--     na faixa da foto; nula na peça de sempre. A versão é só leitura e inserção: a frase é a de quando foi escrita.
-- (5) `ad_campaign_new.media_confirmation`: o que a pessoa confirmou sobre a mídia no pedido da campanha (`sem_bebida`,
--     D-A4-59, ou `so_a_bebida_da_oferta`, na peça de bebida, D-A4-53); nula nos pedidos de antes. O conector confere
--     antes de criar.
-- Quem ligou e desligou é pessoa: a tabela nova é PERSONAL em `data-classes.ts`. RLS forçada por empresa. Idempotente;
-- uma transação por arquivo (ADR-018). Sem `drop`: a política e as regras entram só se ainda não existem.

-- A flag é semente numa tabela com RLS forçada (V20).
select set_config('app.scope', 'sistema', true);

insert into liame.feature_flag (key, kind, default_value, description, owner, is_write)
values ('anuncio_bebida', 'boolean', 'false', 'Anúncio de bebida alcoólica (A4, X10): o Criativo escreve a peça com a cláusula de advertência posta pelo código e a campanha vai só para maiores de 18, nos Feeds, para o cardápio; junto com a função criativo e a declaração do Dono em Minha marca; da distribuição', 'midia', false)
on conflict (key) do nothing;

create table if not exists liame.brand_alcohol_ads (
  brand_id            uuid primary key references liame.brand (id) on delete cascade,
  tenant_id           uuid not null references liame.organization (id) on delete cascade,
  enabled             boolean not null default false,
  -- A frase da cláusula (a chave das 6 frases em `policy/anuncio.ts`, `CLAUSULAS`).
  warning             text not null default 'moderacao',
  -- A versão do texto da declaração que o Dono confirmou (`DECLARACAO_DA_BEBIDA_VERSAO` no servidor).
  declaration_version smallint,
  enabled_by          uuid references liame.app_user (id) on delete set null,
  enabled_at          timestamptz,
  -- Como o Dono confirmou que era ele: a chave de acesso (`chave`) ou o código do app (`totp`).
  confirmed_with      text,
  disabled_by         uuid references liame.app_user (id) on delete set null,
  disabled_at         timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint brand_alcohol_ads_frase check (warning in ('moderacao', 'adultos', 'excesso', 'exagero', 'menos', 'dirigir')),
  constraint brand_alcohol_ads_versao check (declaration_version is null or declaration_version between 1 and 1000),
  constraint brand_alcohol_ads_confirmacao check (confirmed_with is null or confirmed_with in ('chave', 'totp')),
  -- Ligado só com a declaração, a hora e a confirmação de quem ligou.
  constraint brand_alcohol_ads_ligado check (not enabled or (declaration_version is not null and enabled_at is not null and confirmed_with is not null))
);
create index if not exists idx_brand_alcohol_ads_tenant on liame.brand_alcohol_ads (tenant_id);

alter table liame.brand_alcohol_ads enable row level security;
alter table liame.brand_alcohol_ads force row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'liame' and tablename = 'brand_alcohol_ads' and policyname = 'brand_alcohol_ads_isolamento') then
    create policy brand_alcohol_ads_isolamento on liame.brand_alcohol_ads
      using (tenant_id = liame.current_tenant_id() or liame.system_scope())
      with check (tenant_id = liame.current_tenant_id() or liame.system_scope());
  end if;
end $$;
grant select, insert, update on liame.brand_alcohol_ads to liame_app;

alter table liame.ad_piece_request add column if not exists alcohol boolean not null default false;
alter table liame.ad_piece_version add column if not exists warning text;
alter table liame.ad_campaign_new add column if not exists media_confirmation text;

do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'liame.ad_piece_version'::regclass and conname = 'ad_piece_version_clausula') then
    alter table liame.ad_piece_version add constraint ad_piece_version_clausula
      check (warning is null or warning in ('moderacao', 'adultos', 'excesso', 'exagero', 'menos', 'dirigir'));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.ad_campaign_new'::regclass and conname = 'ad_campaign_new_confirmacao_da_midia') then
    alter table liame.ad_campaign_new add constraint ad_campaign_new_confirmacao_da_midia
      check (media_confirmation is null or media_confirmation in ('sem_bebida', 'so_a_bebida_da_oferta'));
  end if;
end $$;

-- ------------------------------------------------------------ conferência

do $$ begin
  if not exists (select 1 from liame.feature_flag where key = 'anuncio_bebida' and default_value = 'false'::jsonb) then
    raise exception '0199: a função do anúncio de bebida não entrou desligada';
  end if;
  if not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
                  where n.nspname = 'liame' and c.relname = 'brand_alcohol_ads' and c.relrowsecurity and c.relforcerowsecurity) then
    raise exception '0199: a tabela do ajuste da bebida não entrou com a RLS forçada';
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'liame' and tablename = 'brand_alcohol_ads' and policyname = 'brand_alcohol_ads_isolamento') then
    raise exception '0199: a política de isolamento do ajuste da bebida não entrou';
  end if;
  if (select count(*) from pg_constraint where conrelid = 'liame.brand_alcohol_ads'::regclass
       and conname in ('brand_alcohol_ads_frase', 'brand_alcohol_ads_versao', 'brand_alcohol_ads_confirmacao', 'brand_alcohol_ads_ligado')) <> 4 then
    raise exception '0199: as regras do ajuste da bebida não entraram';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'liame' and table_name = 'ad_piece_request' and column_name = 'alcohol') then
    raise exception '0199: a coluna do pedido de bebida não entrou';
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.ad_piece_version'::regclass and conname = 'ad_piece_version_clausula') then
    raise exception '0199: a frase da cláusula da versão da peça não entrou';
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.ad_campaign_new'::regclass and conname = 'ad_campaign_new_confirmacao_da_midia') then
    raise exception '0199: a confirmação da mídia da campanha nova não entrou';
  end if;
  -- As colunas novas vivem em tabelas com a segurança por linha forçada: a conferência garante que continua assim.
  if (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'liame' and c.relname in ('ad_piece_request', 'ad_piece_version', 'ad_campaign_new')
         and c.relrowsecurity and c.relforcerowsecurity) <> 3 then
    raise exception '0199: a segurança por linha forçada falta numa das tabelas das peças ou da campanha nova';
  end if;
end $$;
