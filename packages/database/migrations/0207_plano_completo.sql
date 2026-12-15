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

-- ------------------------------------------------------------ conferência

do $$ begin
  if (select count(*) from information_schema.columns where table_schema = 'liame' and table_name = 'content_plan'
       and column_name in ('ai_create_source', 'ai_create_image_provider', 'ai_create_video_provider')) <> 3 then
    raise exception '0207: as colunas da fonte da criação no plano não entraram';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'liame' and table_name = 'content_plan_item' and column_name = 'ai_create_by') then
    raise exception '0207: a coluna de quem pediu a criação do item não entrou';
  end if;
  if (select count(*) from pg_constraint where conname in ('content_plan_fonte_da_criacao', 'content_plan_item_quem_cria')
       and conrelid in ('liame.content_plan'::regclass, 'liame.content_plan_item'::regclass)) <> 2 then
    raise exception '0207: as regras da fonte da criação não entraram';
  end if;
end $$;
