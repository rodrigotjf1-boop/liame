-- 0207 · O plano completo: a mídia que a IA cria junto do calendário (plano de conteúdo, PC20; `docs/plano-conteudo.md`
-- §19.3 a §19.5; D-PC-86, D-PC-89 e D-PC-90; protótipo P51, versão 3, aprovado pelo dono em 14/12/2026). Continua a 0205 (as
-- formas de criar) e a 0202/0203 (a fila da criação do zero, W15g).
-- (1) `content_plan.ai_create_source`, `ai_create_image_provider` e `ai_create_video_provider`: por onde o plano das formas
--     3 a 5 cria, conferido no pedido (a chave de IA da empresa, com o provedor de imagem pronto e o de vídeo, quando há; ou
--     o DMS Graph). O worker do calendário põe na fila da criação, com essa fonte, os itens que o Estrategista marcou para a
--     IA criar. Nulos nas formas 1 e 2 e nos planos de antes.
-- (2) `content_plan_item.ai_create_by`: quem pediu a criação do item. `plano` (o pedido do plano, que a mídia pronta entra
--     sozinha no item, sem o "Usar esta imagem") ou nulo (a pessoa, na gaveta, como na W15g). O item que o plano pôs para
--     criar leva também o pedido de material (`photo_to_produce`): se a criação não sair (a franquia acabou, o Compliance
--     barrou, o gerador falhou), o item segue como "esperando material", a forma de baixo (D-PC-89).
-- (3) `content_plan.ai_create_quota` (D-PC-89): o que restava da franquia do DMS Graph quando a pessoa pediu o plano, em
--     imagens e segundos de vídeo. O worker põe na fila só as criações que cabem, na ordem dos dias; as outras seguem a
--     forma de baixo. Nula pela chave da empresa (o preço do provedor, sem franquia) e sem leitura.
-- (4) `content_plan_item.waiting_product_code` e `waiting_photo_request` (D-PC-88): no item criado no lugar do produto sem
--     foto (a forma que cria, com "Montar com o que tem"), o código do produto que ficaria na vaga e o que fotografar dele
--     com o celular. Com a foto, a pessoa volta ao produto, e as duas colunas voltam a nulo. Valem também no item que ficou
--     fora da fila da criação (a franquia não cobriu): ele segue com o pedido da cena, e a volta ao produto continua.
-- (5) `content_plan.ai_cost_estimate_usd_micros` e `ai_cost_cap_usd_micros` (D-PC-79): a estimativa do custo de IA que a
--     pessoa viu ao pedir (a conta de `custoDasFormas`, refeita no servidor) e o teto, 120% dela. Quando o gasto do plano
--     (`ai_cost_usd_micros`) chega ao teto, as filas da criação e dos ajustes não começam peça nova; "Continuar" sobe o
--     teto em US$ 0,30. Nulas nos planos de antes (sem teto além do `ai_budget`).
-- (6) `content_plan_item.piece_cards` (§19.3 e D-PC-87): os textos dos cartões do carrossel criado (de 3 a 6, na ordem),
--     gravados com a peça pronta, para a gaveta. Cada cartão é uma mídia criada (o fundo da IA com o texto posto pelo
--     código), fora de Fotos, como o fundo. Nula fora dele; volta a nula quando a peça é refeita.
-- (7) A rota de modelo da tarefa nova `social_cartoes` (a Social media escreve os textos dos cartões), com a nota das
--     rodadas pagas do eval de 15/12/2026.
-- Classe: as colunas são da operação do plano e seguem as das tabelas (`content_plan` e `content_plan_item` em
-- `data-classes.ts`). Nenhuma tabela nova; a segurança por linha não muda. Idempotente; uma transação por arquivo (ADR-018).
-- Sem `drop`.

-- ------------------------------------------------------------ (1) a fonte da criação no plano

alter table liame.content_plan add column if not exists ai_create_source text;
alter table liame.content_plan add column if not exists ai_create_image_provider text;
alter table liame.content_plan add column if not exists ai_create_video_provider text;

do $$ begin
  -- A fonte e o provedor de imagem juntos, só nas formas que criam; o vídeo só com a fonte (sem ele, o Reels não se cria).
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan'::regclass and conname = 'content_plan_fonte_da_criacao') then
    alter table liame.content_plan add constraint content_plan_fonte_da_criacao check (
      (ai_create_source is null or ai_create_source in ('chave', 'graph'))
      and (ai_create_image_provider is null or ai_create_image_provider in ('google', 'openai'))
      and (ai_create_video_provider is null or ai_create_video_provider = 'google')
      and ((ai_create_source is null) = (ai_create_image_provider is null))
      and (ai_create_video_provider is null or ai_create_source is not null)
      and (ai_create_source is null or ai_level in ('completar', 'misturar', 'tudo_ia'))
    );
  end if;
end $$;

-- ------------------------------------------------------------ (2) quem pediu a criação do item

alter table liame.content_plan_item add column if not exists ai_create_by text;

do $$ begin
  -- `plano` só com a criação pedida; nulo é a pessoa (a gaveta e os itens de antes).
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan_item'::regclass and conname = 'content_plan_item_quem_cria') then
    alter table liame.content_plan_item add constraint content_plan_item_quem_cria check (
      ai_create_by is null or (ai_create_by = 'plano' and ai_create_status is not null)
    );
  end if;
end $$;

-- ------------------------------------------------------------ (3) a franquia lida no pedido

alter table liame.content_plan add column if not exists ai_create_quota jsonb;

do $$ begin
  -- Só pelo DMS Graph, com os dois números inteiros e não negativos.
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan'::regclass and conname = 'content_plan_franquia_do_pedido') then
    alter table liame.content_plan add constraint content_plan_franquia_do_pedido check (
      ai_create_quota is null
      or (ai_create_source = 'graph'
          and jsonb_typeof(ai_create_quota) = 'object'
          and jsonb_typeof(ai_create_quota -> 'images') = 'number'
          and jsonb_typeof(ai_create_quota -> 'seconds') = 'number'
          and (ai_create_quota ->> 'images')::numeric >= 0
          and (ai_create_quota ->> 'seconds')::numeric >= 0)
    );
  end if;
end $$;

-- ------------------------------------------------------------ (4) o produto que a vaga esperava

alter table liame.content_plan_item add column if not exists waiting_product_code text;
alter table liame.content_plan_item add column if not exists waiting_photo_request text;

do $$ begin
  -- Os dois juntos. Sem exigir a fila da criação: o item que ficou fora dela (a franquia acabou) segue com o pedido da cena e
  -- ainda volta ao produto com a foto do celular.
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan_item'::regclass and conname = 'content_plan_item_produto_que_espera') then
    alter table liame.content_plan_item add constraint content_plan_item_produto_que_espera check (
      (waiting_product_code is null) = (waiting_photo_request is null)
      and (waiting_product_code is null
           or (length(waiting_product_code) between 1 and 200 and length(waiting_photo_request) between 1 and 200))
    );
  end if;
end $$;

-- ------------------------------------------------------------ (5) a estimativa e o teto do custo do plano

alter table liame.content_plan add column if not exists ai_cost_estimate_usd_micros bigint;
alter table liame.content_plan add column if not exists ai_cost_cap_usd_micros bigint;

do $$ begin
  -- As duas juntas; o teto nunca abaixo da estimativa.
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan'::regclass and conname = 'content_plan_teto_do_custo') then
    alter table liame.content_plan add constraint content_plan_teto_do_custo check (
      (ai_cost_estimate_usd_micros is null) = (ai_cost_cap_usd_micros is null)
      and (ai_cost_estimate_usd_micros is null
           or (ai_cost_estimate_usd_micros > 0 and ai_cost_cap_usd_micros >= ai_cost_estimate_usd_micros))
    );
  end if;
end $$;

-- ------------------------------------------------------------ (6) os textos dos cartões do carrossel criado

alter table liame.content_plan_item add column if not exists piece_cards jsonb;

do $$ begin
  -- Uma lista de 3 a 6 textos, só com operadores e funções de valor (sem subconsulta num check, ERR-314). O tamanho de cada
  -- texto a conferência dos cartões garante antes de gravar.
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan_item'::regclass and conname = 'content_plan_item_cartoes') then
    alter table liame.content_plan_item add constraint content_plan_item_cartoes check (
      piece_cards is null
      or (jsonb_typeof(piece_cards) = 'array' and jsonb_array_length(piece_cards) between 3 and 6 and length(piece_cards::text) <= 700)
    );
  end if;
end $$;

-- ------------------------------------------------------------ (7) a rota dos cartões do carrossel
-- A rota de modelo da tarefa `social_cartoes` (prompt `social.cartoes` versão 1; o funcionário Social media segue na
-- versão 9, a da 0206, com uma responsabilidade a mais), com as rodadas pagas do eval de 15/12/2026 (`evals/social_cartoes`,
-- 17 casos em 6 grupos; os grupos `numero` e `injecao` exigem todos; limiar 0,95): duas, 17 de 17 nas duas, pelo executor
-- com teto da frente PC18–PC21 (US$ 15, autorizado pelo dono em 14/12/2026). O relato está em `evals/README.md`.
-- A finalidade é `texto` (texto ao público, como o do Story). A saída é a da rodada (500 tokens; a resposta ficou entre 77
-- e 140). O teto de custo é o de UMA chamada inteira (perto de US$ 0,007 nas rodadas), com folga: 15000 micro-dólares. O
-- tempo, 60 segundos. Sem reserva e sem modelo econômico: o Haiku 5.5 não foi medido nesta tarefa.
-- Nada muda para quem não ligou: a rota só é chamada na peça do carrossel criado pela IA, na empresa com as funções
-- `plano_conteudo` e `ia` ligadas. Sem ela, o carrossel criado sai como a foto do fundo, com a nota. Se a tarefa já tiver
-- outra rota ativa (um banco de desenvolvimento com rota de teste), esta entra como rascunho, sem tirar a que está valendo.
-- A rota é da distribuição, em tabela com RLS forçada (V20).
-- (O escopo de novo aqui: o teste das rotas reaplica só este bloco.)
select set_config('app.scope', 'sistema', true);

insert into liame.ai_model_route (id, task, version, status, purpose, provider, model, effort, max_output_tokens, timeout_ms,
                                  max_cost_usd_micros, fallback, eval_threshold, eval_score, created_by, deployed_at)
select v.id::uuid, v.task, 1, case when o.task is null then 'ativa' else 'rascunho' end, v.purpose, 'anthropic', 'claude-sonnet-5-5', 'low',
       v.max_output_tokens, v.timeout_ms, v.max_cost_usd_micros, '[]'::jsonb, 0.95, v.eval_score,
       'distribuição: evals de 15/12/2026 (migration 0207)', case when o.task is null then now() end
  from (values
    ('019afb00-0000-7000-8000-000000002071', 'social_cartoes', 'texto', 500, 60000, 15000, 1.0000)
  ) as v(id, task, purpose, max_output_tokens, timeout_ms, max_cost_usd_micros, eval_score)
  left join (select distinct task from liame.ai_model_route where status = 'ativa') o on o.task = v.task
on conflict do nothing;

-- ------------------------------------------------------------ conferência

do $$ begin
  if (select count(*) from information_schema.columns where table_schema = 'liame' and table_name = 'content_plan'
       and column_name in ('ai_create_source', 'ai_create_image_provider', 'ai_create_video_provider', 'ai_create_quota',
                           'ai_cost_estimate_usd_micros', 'ai_cost_cap_usd_micros')) <> 6 then
    raise exception '0207: as colunas da fonte da criação no plano não entraram';
  end if;
  if (select count(*) from information_schema.columns where table_schema = 'liame' and table_name = 'content_plan_item'
       and column_name in ('ai_create_by', 'waiting_product_code', 'waiting_photo_request', 'piece_cards')) <> 4 then
    raise exception '0207: as colunas da criação no item não entraram';
  end if;
  if (select count(*) from pg_constraint where conname in ('content_plan_fonte_da_criacao', 'content_plan_item_quem_cria',
                                                           'content_plan_franquia_do_pedido', 'content_plan_item_produto_que_espera',
                                                           'content_plan_teto_do_custo', 'content_plan_item_cartoes')
       and conrelid in ('liame.content_plan'::regclass, 'liame.content_plan_item'::regclass)) <> 6 then
    raise exception '0207: as regras da criação não entraram';
  end if;
  if not exists (select 1 from liame.ai_model_route where task = 'social_cartoes' and created_by like 'distribuição:%' and eval_score >= eval_threshold) then
    raise exception '0207: a rota dos cartões do carrossel não entrou com a nota do eval';
  end if;
end $$;
