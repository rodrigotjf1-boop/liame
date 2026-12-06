-- 0193 · A decisão de cada item (plano de conteúdo, PC14, parte 1; `docs/plano-conteudo.md` §18.6 e §18.7): com a função
-- `criacao_ia` ligada, a pessoa decide item a item antes do "Aprovar e agendar" (aceitar, editar à mão ou recusar com o
-- motivo), e só o item aceito ou editado entra na aprovação única.
-- (1) `content_plan_item.decision`: `aceito` ou `editado`; nula = sem decisão (o padrão). O item recusado é o tirado
--     (`status = 'tirado'`), como hoje.
-- (2) `content_plan_item.decision_before`: a decisão que o item tinha quando foi tirado, para o "voltar" devolvê-la.
-- (3) `content_plan_item.removal_reason` e `removal_note`: o motivo da recusa (um dos 5 códigos do protótipo) e o texto
--     da pessoa, até 300 letras, guardado como dado (nunca vai a um modelo de IA). Só no item tirado; o "voltar" apaga.
--     Vale com a função ligada ou não.
-- (4) `content_plan_item.person_text`: o texto do post escrito pela pessoa na edição (com as hashtags), até 2.200 letras.
--     Com ele, a peça é montada com esse texto, sem chamar o Social media: a IA nunca o sobrescreve.
-- (5) `content_plan_item.cover_photo_id` e `cover_offset_ms`: a capa do Reels escolhida na edição (uma foto de Fotos ou
--     um quadro do vídeo do item, em milissegundos), uma só; a peça manda ao post como o "Novo post" já aceita.
-- O texto do motivo e o texto do post são textos livres da pessoa: a tabela passa a PERSONAL em `data-classes.ts`.
-- Nenhuma tabela nova. Idempotente; uma transação por arquivo (ADR-018). Sem `drop`.

alter table liame.content_plan_item add column if not exists decision text;
alter table liame.content_plan_item add column if not exists decision_before text;
alter table liame.content_plan_item add column if not exists removal_reason text;
alter table liame.content_plan_item add column if not exists removal_note text;
alter table liame.content_plan_item add column if not exists person_text text;
alter table liame.content_plan_item add column if not exists cover_photo_id uuid references liame.brand_photo (id) on delete set null;
alter table liame.content_plan_item add column if not exists cover_offset_ms integer;

do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan_item'::regclass and conname = 'content_plan_item_decisao') then
    alter table liame.content_plan_item add constraint content_plan_item_decisao
      check ((decision is null or decision in ('aceito', 'editado'))
             and (decision_before is null or decision_before in ('aceito', 'editado')));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan_item'::regclass and conname = 'content_plan_item_recusa') then
    alter table liame.content_plan_item add constraint content_plan_item_recusa
      check ((removal_reason is null or removal_reason in ('nao_combina_com_a_marca', 'nao_quero_este_produto_agora', 'imagem_nao_ficou_boa', 'dia_ou_hora_nao_servem', 'outro_motivo'))
             and (removal_note is null or char_length(removal_note) between 1 and 300)
             and (status = 'tirado' or (removal_reason is null and removal_note is null and decision_before is null)));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan_item'::regclass and conname = 'content_plan_item_texto_da_pessoa') then
    alter table liame.content_plan_item add constraint content_plan_item_texto_da_pessoa
      check (person_text is null or char_length(person_text) between 1 and 2200);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan_item'::regclass and conname = 'content_plan_item_capa') then
    alter table liame.content_plan_item add constraint content_plan_item_capa
      check ((cover_offset_ms is null or cover_offset_ms between 0 and 900000)
             and (cover_photo_id is null or cover_offset_ms is null));
  end if;
end $$;

-- ------------------------------------------------------------ conferência

do $$ begin
  if (select count(*) from information_schema.columns where table_schema = 'liame' and table_name = 'content_plan_item'
       and column_name in ('decision', 'decision_before', 'removal_reason', 'removal_note', 'person_text', 'cover_photo_id', 'cover_offset_ms')) <> 7 then
    raise exception '0193: as colunas da decisão do item não entraram';
  end if;
  if (select count(*) from pg_constraint where conrelid = 'liame.content_plan_item'::regclass
       and conname in ('content_plan_item_decisao', 'content_plan_item_recusa', 'content_plan_item_texto_da_pessoa', 'content_plan_item_capa')) <> 4 then
    raise exception '0193: as regras da decisão do item não entraram';
  end if;
end $$;
