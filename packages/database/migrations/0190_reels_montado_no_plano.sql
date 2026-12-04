-- 0190 · O material primeiro, parte 1 (plano de conteúdo, PC12; `docs/plano-conteudo.md` §18.3 e a R8 da §18.5): o Reels
-- do calendário com fotos vira o vídeo montado pelo Liame (A6 · Z15, migration 0143), pedido pela peça da semana. Em
-- 02/12/2026, o primeiro plano real da Mister Burgers pôs uma foto em 2 Reels, e a peça do Reels só aceita vídeo.
-- (1) `video_montage.plan_item_id`: o item do calendário que pediu a montagem (a peça do Reels com fotos); nulo no pedido
--     da pessoa. Um pedido por item (`video_montage_do_item`): a vez da peça que se repete, ou duas voltas ao mesmo tempo,
--     não pedem dois vídeos. `on delete set null` (V185): nenhuma regra da tabela exige a coluna.
-- (2) A regra das fotos do pedido: de 1 a 8 (era de 1 a 4, a regra sem nome da 0143). O pedido da pessoa continua de 1 a 4
--     pelo modelo (a rota e o contrato); o da peça leva de 3 a 8 fotos do mesmo produto, no modelo "Combo".
-- (3) `content_plan_item.template` (0172, sem uso até aqui; "o modelo de montagem" da §7.2) ganha a regra do formato:
--     `montagem` marca o Reels do calendário que leva fotos e sai como o vídeo montado.
-- Das empresas; nenhuma tabela nova e nenhum dado de pessoa. Idempotente; uma transação por arquivo (ADR-018).
-- Atenção: com `drop constraint` (a regra das fotos se troca por outra com nome): pelo executor oficial, nunca pelo MCP (V52).

-- ------------------------------------------------------------ (1) o item do plano que pediu a montagem

alter table liame.video_montage add column if not exists plan_item_id uuid references liame.content_plan_item (id) on delete set null;
create unique index if not exists video_montage_do_item on liame.video_montage (plan_item_id) where plan_item_id is not null;

-- ------------------------------------------------------------ (2) de 1 a 8 fotos no pedido

alter table liame.video_montage drop constraint if exists video_montage_media_ids_check;
alter table liame.video_montage drop constraint if exists video_montage_midias;
alter table liame.video_montage add constraint video_montage_midias check (cardinality(media_ids) between 1 and 8);

-- ------------------------------------------------------------ (3) o modelo de montagem do item do calendário

do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan_item'::regclass and conname = 'content_plan_item_modelo') then
    alter table liame.content_plan_item add constraint content_plan_item_modelo check (template is null or template ~ '^[a-z_]{2,40}$');
  end if;
end $$;

-- ------------------------------------------------------------ conferência

do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'liame' and table_name = 'video_montage' and column_name = 'plan_item_id') then
    raise exception '0190: a coluna plan_item_id do vídeo montado não entrou';
  end if;
  if not exists (select 1 from pg_indexes where schemaname = 'liame' and indexname = 'video_montage_do_item') then
    raise exception '0190: o índice de um pedido por item não entrou';
  end if;
  if exists (select 1 from pg_constraint where conrelid = 'liame.video_montage'::regclass and conname = 'video_montage_media_ids_check') then
    raise exception '0190: a regra antiga das fotos (de 1 a 4) não saiu';
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.video_montage'::regclass and conname = 'video_montage_midias') then
    raise exception '0190: a regra das fotos (de 1 a 8) não entrou';
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan_item'::regclass and conname = 'content_plan_item_modelo') then
    raise exception '0190: a regra do modelo do item não entrou';
  end if;
end $$;
