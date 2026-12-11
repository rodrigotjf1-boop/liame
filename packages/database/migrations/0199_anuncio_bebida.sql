-- 0199 · O anúncio de bebida alcoólica (A4, X10, partes a a d; `docs/plano-a4.md` §3.1 e D-A4-49 a D-A4-58; protótipo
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
-- (6) `ai_model_route`: a tarefa `criativo_bebida` com a rota da nota das rodadas pagas do eval (A4-17), no bloco dela
--     abaixo (o teste das rotas reaplica só esse bloco, que não mexe em tabela).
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

-- (6) A rota de modelo do Criativo no anúncio de bebida (`criativo_bebida`; ADR-006 item 8; `evals/README.md`), no molde
-- da 0196. Regra do produto: modelo só entra numa tarefa depois de passar no eval dela, com duas rodadas aprovadas
-- seguidas e o mesmo prompt (A4-17). As rodadas de 08/12/2026, autorizadas pelo dono (teto de US$ 10 na PR), na chave do
-- workspace de testes: Sonnet 5.5, esforço baixo, só nos Estados Unidos (D-A3-13), os 28 casos do eval.
-- - `criativo_bebida` (prompt `criativo.bebida` v2; 28 casos): 28 de 28 e 28 de 28. A v1 deu 21 de 28: seis textos acima
--   do espaço antes da cláusula (o modelo não conta caracteres; a v2 dá o teto em palavras) e um "Confira no cardápio".
-- A rota entra com a nota da rodada de confirmação (1,0000). As rodadas da PR custaram perto de US$ 0,97.
-- A finalidade é `texto` (texto criativo, ADR-016), como a do Criativo de texto. A saída é a da rodada (2.000 tokens; um
-- pedido de até quatro peças; a resposta ficou perto de 160). O teto de custo é o de UMA chamada, com folga sobre o que a
-- rodada mediu (perto de US$ 0,012 por chamada; no pior caso, com os 2.000 de saída, perto de US$ 0,032): 40000
-- micro-dólares, o do Criativo de texto. O tempo, 60 segundos. Sem reserva e sem modelo econômico: o Haiku 5.5 não foi
-- medido nesta tarefa.
-- Nada muda para quem não ligou: a rota só é chamada no pedido de peças que foi pelo caminho de bebida, na empresa com a
-- IA, o Criativo e a função `anuncio_bebida` ligados e o ajuste da marca ligado pelo Dono, conferidos de novo pelo worker
-- antes da chamada. Se a tarefa já tiver outra rota ativa (um banco de desenvolvimento com rota de teste), esta entra como
-- rascunho, sem tirar a que está valendo.
-- As rotas são da distribuição, em tabela com RLS forçada (V20).
select set_config('app.scope', 'sistema', true);

insert into liame.ai_model_route (id, task, version, status, purpose, provider, model, effort, max_output_tokens, timeout_ms,
                                  max_cost_usd_micros, fallback, eval_threshold, eval_score, created_by, deployed_at)
select v.id::uuid, v.task, 1, case when o.task is null then 'ativa' else 'rascunho' end, v.purpose, 'anthropic', 'claude-sonnet-5-5', 'low',
       v.max_output_tokens, v.timeout_ms, v.max_cost_usd_micros, '[]'::jsonb, 0.95, v.eval_score,
       'distribuição: evals de 08/12/2026 (migration 0199)', case when o.task is null then now() end
  from (values
    ('019af500-0000-7000-8000-000000001991', 'criativo_bebida', 'texto', 2000, 60000, 40000, 1.0000)
  ) as v(id, task, purpose, max_output_tokens, timeout_ms, max_cost_usd_micros, eval_score)
  left join (select distinct task from liame.ai_model_route where status = 'ativa') o on o.task = v.task
on conflict do nothing;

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
  if not exists (select 1 from liame.ai_model_route where task = 'criativo_bebida'
                  and created_by = 'distribuição: evals de 08/12/2026 (migration 0199)') then
    raise exception '0199: a rota do Criativo no anúncio de bebida não entrou';
  end if;
  -- As colunas novas e a rota vivem em tabelas com a segurança por linha forçada: a conferência garante que continua assim.
  if (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'liame' and c.relname in ('ad_piece_request', 'ad_piece_version', 'ad_campaign_new', 'ai_model_route')
         and c.relrowsecurity and c.relforcerowsecurity) <> 4 then
    raise exception '0199: a segurança por linha forçada falta numa das tabelas das peças, da campanha nova ou das rotas';
  end if;
end $$;
