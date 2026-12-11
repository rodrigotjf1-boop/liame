-- 0202 · Criar a imagem e o vídeo do zero pela chave de IA da empresa (A7, W15d; `docs/plano-a7.md`; os limites L1 a L6
-- do `docs/plano-conteudo.md` §18; protótipo P52, "Criar a imagem com IA" e "Criar o vídeo com IA"; os provedores
-- relidos em 11/12/2026, `docs/base-conhecimento.md` §10.3).
-- (1) `content_plan_item.ai_create_*`: a criação do item sem produto. O tipo (`imagem` ou `video`), o provedor (`google`
--     ou `openai`), o tamanho ou a duração (`ai_create_options`), a situação (`na_fila`, `fazendo`; no vídeo, `quadros` e
--     `tirando` — o serviço `liame-render` tira os quadros —, `conferir` e `conferindo` — o Compliance olha os quadros —;
--     depois `feita`, `usada` ("Usar esta imagem"), `deixada`, `barrada` pelo Compliance ou `falhou`), o motivo, a
--     explicação do Criativo, os problemas do Compliance, o pedido da pessoa (até 200 letras, com a chave do pedido), a
--     mídia criada, o custo pela chave da empresa, as criações do item (até 3 na API; a regra aceita até 10), as
--     tentativas, a vez na fila e os quadros prontos do vídeo. Separada do `ai_media_*` da PC15 (o ajuste da foto pelo DMS
--     Graph): as duas filas não se misturam.
-- (2) `brand_photo.ai_created_*`: a mídia criada pela IA (L3: leva o selo e sai marcada como IA no Instagram). O provedor,
--     o modelo, o pedido que foi ao gerador (até 1.500 letras), o custo e a conferência do Compliance da mídia criada: só
--     fica `pronta` com ela gravada (como a foto editada da 0164, ERR-291). Nunca é foto editada.
-- (3) O índice da fila: só os itens com a criação em curso, pela hora da vez.
-- (4) As rotas de modelo das quatro tarefas novas, TODAS em rascunho: `criativo_criar` (o Criativo escreve o pedido ao
--     gerador), `compliance_criada` (o Compliance da mídia criada), `criar_imagem` (o Google, com a OpenAI como a outra
--     opção) e `criar_video` (o Google). Regra do produto: modelo só entra numa tarefa depois de passar no eval dela, com
--     duas rodadas aprovadas seguidas. Os evals (`evals/criar_imagem` e `evals/criar_video`) estão prontos no modo gravado;
--     a rodada paga espera as chaves de teste da DMS no Google e na OpenAI. Até lá a tela diz "Em avaliação", e uma
--     migration de rota publica a versão que passar.
-- (5) Os preços dos três modelos dos geradores (por milhão de tokens; lidos em 11/12/2026), com a coluna nova da tarifa da
--     mídia em `ai_model_price` (`media_output_usd_micros_per_mtok`): o gerador cobra a imagem ou o vídeo por uma tarifa e o
--     texto e o raciocínio por outra. O código não leva tarifa nem id de modelo (A3-1): o modelo vem da rota, e o preço, daqui.
-- O pedido da pessoa e o pedido ao gerador são texto livre: as tabelas já são PERSONAL em `data-classes.ts`. As colunas vivem
-- em tabelas com RLS forçada; nenhuma tabela nova. Idempotente; uma transação por arquivo (ADR-018). Sem `drop`.

alter table liame.content_plan_item add column if not exists ai_create_kind text;
alter table liame.content_plan_item add column if not exists ai_create_provider text;
alter table liame.content_plan_item add column if not exists ai_create_options jsonb;
alter table liame.content_plan_item add column if not exists ai_create_status text;
alter table liame.content_plan_item add column if not exists ai_create_reason text;
alter table liame.content_plan_item add column if not exists ai_create_explanation text;
alter table liame.content_plan_item add column if not exists ai_create_compliance text[];
alter table liame.content_plan_item add column if not exists ai_create_request text;
alter table liame.content_plan_item add column if not exists ai_create_request_key uuid;
alter table liame.content_plan_item add column if not exists ai_create_media_id uuid references liame.brand_photo (id) on delete set null;
alter table liame.content_plan_item add column if not exists ai_create_cost_usd_micros bigint not null default 0;
alter table liame.content_plan_item add column if not exists ai_create_requests smallint not null default 0;
alter table liame.content_plan_item add column if not exists ai_create_attempts smallint not null default 0;
alter table liame.content_plan_item add column if not exists ai_create_next_at timestamptz;
alter table liame.content_plan_item add column if not exists ai_create_frames smallint not null default 0;

alter table liame.brand_photo add column if not exists ai_created_at timestamptz;
alter table liame.brand_photo add column if not exists ai_created_provider text;
alter table liame.brand_photo add column if not exists ai_created_model text;
alter table liame.brand_photo add column if not exists ai_created_prompt text;
alter table liame.brand_photo add column if not exists ai_created_cost_usd_micros bigint;
alter table liame.brand_photo add column if not exists ai_created_confirmed_at timestamptz;

do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan_item'::regclass and conname = 'content_plan_item_criada_check') then
    alter table liame.content_plan_item add constraint content_plan_item_criada_check
      check ((ai_create_kind is null or ai_create_kind in ('imagem', 'video'))
             and (ai_create_provider is null or ai_create_provider in ('google', 'openai'))
             and (ai_create_status is null or ai_create_status in ('na_fila', 'fazendo', 'quadros', 'tirando', 'conferir', 'conferindo', 'feita', 'usada', 'deixada', 'barrada', 'falhou'))
             and (ai_create_status is null or (ai_create_kind is not null and ai_create_provider is not null and jsonb_typeof(ai_create_options) = 'object'))
             and (ai_create_reason is null or char_length(ai_create_reason) between 1 and 60)
             and (ai_create_explanation is null or char_length(ai_create_explanation) between 1 and 400)
             and (ai_create_request is null or char_length(ai_create_request) between 1 and 200)
             and ai_create_cost_usd_micros >= 0
             and ai_create_requests between 0 and 10
             and ai_create_attempts between 0 and 10
             and ai_create_frames between 0 and 16
             and (ai_create_next_at is null or ai_create_status in ('na_fila', 'fazendo', 'quadros', 'tirando', 'conferir', 'conferindo')));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.brand_photo'::regclass and conname = 'brand_photo_criada_check') then
    alter table liame.brand_photo add constraint brand_photo_criada_check
      check (ai_created_at is null
             or (ai_created_provider in ('google', 'openai') and char_length(ai_created_model) between 1 and 100
                 and char_length(ai_created_prompt) between 1 and 1500 and coalesce(ai_created_cost_usd_micros, -1) >= 0
                 and edited_at is null and kind in ('foto_produto', 'video')));
  end if;
  -- A mídia criada só fica pronta com a conferência do Compliance gravada (como a foto editada, ERR-291).
  if not exists (select 1 from pg_constraint where conrelid = 'liame.brand_photo'::regclass and conname = 'brand_photo_criada_conferida_check') then
    alter table liame.brand_photo add constraint brand_photo_criada_conferida_check
      check (status <> 'pronta' or ai_created_at is null or ai_created_confirmed_at is not null);
  end if;
end $$;

-- A fila da criação: só os itens com a criação em curso, pela hora da vez (o worker e o `liame-render` leem por aqui).
create index if not exists idx_content_plan_item_criada_na_fila on liame.content_plan_item (ai_create_next_at)
  where ai_create_status in ('na_fila', 'fazendo', 'quadros', 'tirando', 'conferir', 'conferindo');

-- (4) As rotas de modelo das quatro tarefas, em rascunho (sem a nota do eval, sem data de publicação). As do Criativo e
-- do Compliance são da Anthropic, no modelo das rotas de 07/12/2026 da PC15 (Sonnet 5.5, esforço baixo): a finalidade é
-- `analise` (decidem sobre a mídia, sem texto ao público). Os geradores têm a finalidade `imagem` e `video`: a saída e o
-- teto de tokens não vão ao provedor (a imagem e o vídeo não têm esse limite na API); o teto de custo é o de UMA criação,
-- conferido pela estimativa ANTES de pedir (a imagem de 2K no Nano Banana 3 sai a US$ 0,0504, e a OpenAI não dá o preço por
-- imagem: o teto da faixa de mercado, US$ 0,24, com folga; o vídeo de 8 s em 720p sai a perto de US$ 0,56, com o
-- raciocínio). O tempo: 3 minutos na imagem ("até 2 minutos" na OpenAI) e 10 no vídeo (o teto das rotas).
-- As rotas são da distribuição, em tabela com RLS forçada (V20).
select set_config('app.scope', 'sistema', true);

insert into liame.ai_model_route (id, task, version, status, purpose, provider, model, effort, max_output_tokens, timeout_ms,
                                  max_cost_usd_micros, fallback, eval_threshold, eval_score, created_by, deployed_at)
select v.id::uuid, v.task, 1, 'rascunho', v.purpose, v.provider, v.model, v.effort, v.max_output_tokens, v.timeout_ms, v.max_cost_usd_micros,
       v.fallback::jsonb, 0.95, null, 'distribuição: W15d, em avaliação até os evals (migration 0202)', null
  from (values
    ('019b0d00-0000-7000-8000-000000002021', 'criativo_criar', 'analise', 'anthropic', 'claude-sonnet-5-5', 'low', 600, 60000, 20000, '[]'),
    ('019b0d00-0000-7000-8000-000000002022', 'compliance_criada', 'analise', 'anthropic', 'claude-sonnet-5-5', 'low', 600, 60000, 40000, '[]'),
    ('019b0d00-0000-7000-8000-000000002023', 'criar_imagem', 'imagem', 'google', 'gemini-nano-banana-3', 'medium', 8000, 180000, 300000,
     '[{"provider": "openai", "model": "gpt-image-2.6-sunburst"}]'),
    ('019b0d00-0000-7000-8000-000000002024', 'criar_video', 'video', 'google', 'gemini-omni-1.2-flash', null, 8000, 600000, 800000, '[]')
  ) as v(id, task, purpose, provider, model, effort, max_output_tokens, timeout_ms, max_cost_usd_micros, fallback)
on conflict do nothing;

-- (5) Os preços, por milhão de tokens (micro-dólares). O gerador cobra a mídia que sai (a imagem ou o vídeo) por uma tarifa
-- e o texto e o raciocínio que saem por outra (o Google cobra o raciocínio "por padrão" e não deixa desligar no Nano Banana
-- 3). Como nos modelos de texto, `output_usd_micros_per_mtok` é a do texto e do raciocínio; a coluna nova
-- `media_output_usd_micros_per_mtok` é a da mídia (nula nos modelos de texto, que o gateway lê como sempre). As páginas:
-- Nano Banana 3, "Output price ... $7.50 (text and thinking)", "$30.00 (images)", entrada de texto US$ 1,50; Gemini Omni
-- 1.2 Flash, "Output price (including thinking tokens) ... $9.00 (text) $12.00 (video)" (a página não diz qual das duas vale
-- para o raciocínio [NC]: conta a de texto), entrada US$ 1,50; gpt-image-2.6-sunburst, US$ 30 na saída de imagem e US$ 5 na
-- entrada de texto, sem saída de texto (a de texto fica igual à da imagem, pelo lado de cima). O cache não existe nestes
-- modelos (zero).
alter table liame.ai_model_price add column if not exists media_output_usd_micros_per_mtok bigint;
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'liame.ai_model_price'::regclass and conname = 'ai_model_price_midia_check') then
    alter table liame.ai_model_price add constraint ai_model_price_midia_check
      check (media_output_usd_micros_per_mtok is null or media_output_usd_micros_per_mtok >= 0);
  end if;
end $$;

insert into liame.ai_model_price (id, provider, model, valid_from, input_usd_micros_per_mtok, output_usd_micros_per_mtok,
                                  cache_read_usd_micros_per_mtok, cache_write_5m_usd_micros_per_mtok, cache_write_1h_usd_micros_per_mtok,
                                  media_output_usd_micros_per_mtok, source, checked_on)
values
  ('019b0d00-0000-7000-8000-000000002031', 'google', 'gemini-nano-banana-3', '2026-12-08', 1500000, 7500000, 0, 0, 0, 30000000,
   'https://aistudio.google.com/docs/models/gemini-nano-banana-3', '2026-12-11'),
  ('019b0d00-0000-7000-8000-000000002032', 'google', 'gemini-omni-1.2-flash', '2026-11-05', 1500000, 9000000, 0, 0, 0, 12000000,
   'https://aistudio.google.com/docs/pricing', '2026-12-11'),
  ('019b0d00-0000-7000-8000-000000002033', 'openai', 'gpt-image-2.6-sunburst', '2026-12-11', 5000000, 30000000, 0, 0, 0, 30000000,
   'https://developers.openai.com/api/docs/pricing', '2026-12-11')
on conflict (provider, model, valid_from) do nothing;

-- ------------------------------------------------------------ conferência

do $$ begin
  if (select count(*) from information_schema.columns where table_schema = 'liame' and table_name = 'content_plan_item'
       and column_name in ('ai_create_kind', 'ai_create_provider', 'ai_create_options', 'ai_create_status', 'ai_create_reason', 'ai_create_explanation',
                           'ai_create_compliance', 'ai_create_request', 'ai_create_request_key', 'ai_create_media_id', 'ai_create_cost_usd_micros',
                           'ai_create_requests', 'ai_create_attempts', 'ai_create_next_at', 'ai_create_frames')) <> 15 then
    raise exception '0202: as colunas da criação no item não entraram';
  end if;
  if (select count(*) from information_schema.columns where table_schema = 'liame' and table_name = 'brand_photo'
       and column_name in ('ai_created_at', 'ai_created_provider', 'ai_created_model', 'ai_created_prompt', 'ai_created_cost_usd_micros', 'ai_created_confirmed_at')) <> 6 then
    raise exception '0202: as colunas da mídia criada não entraram';
  end if;
  if (select count(*) from pg_constraint where conname in ('content_plan_item_criada_check', 'brand_photo_criada_check', 'brand_photo_criada_conferida_check', 'ai_model_price_midia_check')) <> 4 then
    raise exception '0202: as regras da criação não entraram';
  end if;
  if not exists (select 1 from pg_indexes where schemaname = 'liame' and indexname = 'idx_content_plan_item_criada_na_fila') then
    raise exception '0202: o índice da fila da criação não entrou';
  end if;
  if (select count(*) from liame.ai_model_route where task in ('criativo_criar', 'compliance_criada', 'criar_imagem', 'criar_video')
       and created_by = 'distribuição: W15d, em avaliação até os evals (migration 0202)') <> 4 then
    raise exception '0202: as rotas em rascunho da criação não entraram';
  end if;
  -- Nenhuma das quatro entra valendo por esta migration: só depois dos evals.
  if exists (select 1 from liame.ai_model_route where created_by = 'distribuição: W15d, em avaliação até os evals (migration 0202)' and status <> 'rascunho') then
    raise exception '0202: uma rota da criação entrou fora do rascunho';
  end if;
  if (select count(*) from liame.ai_model_price where (provider, model) in (('google', 'gemini-nano-banana-3'), ('google', 'gemini-omni-1.2-flash'), ('openai', 'gpt-image-2.6-sunburst'))
       and media_output_usd_micros_per_mtok is not null) < 3 then
    raise exception '0202: os preços dos geradores não entraram (com a tarifa da mídia)';
  end if;
  if (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'liame' and c.relname in ('content_plan_item', 'brand_photo', 'ai_model_route', 'ai_model_price')
         and c.relrowsecurity and c.relforcerowsecurity) <> 4 then
    raise exception '0202: a segurança por linha forçada falta numa das tabelas';
  end if;
end $$;
