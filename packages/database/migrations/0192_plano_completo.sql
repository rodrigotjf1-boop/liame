-- 0192 · O plano completo (plano de conteúdo, PC13; `docs/plano-conteudo.md` §18.7 e §18.10, D-PC-74 e D-PC-76): com a
-- função nova `criacao_ia` ligada, as peças de todas as semanas são feitas quando o calendário fica pronto (proposto), e
-- uma aprovação só, com a chave de acesso ou o código do app, aprova o calendário e agenda as peças prontas. Antes de
-- publicar um post aprovado assim, o código confere de novo o produto à venda, a mídia em Fotos, a conta conectada e a
-- versão das regras de texto.
-- (1) A função `criacao_ia`, desligada (0 regras) e sem escrita: ela não escreve fora; a publicação continua pela função
--     `social_write` e pelo trilho de ações. Quem liga é a distribuição, por empresa.
-- (2) `content_plan_item.piece_rules_version`: a versão das regras de texto (`REGRAS_DE_TEXTO_VERSAO`) com que o texto da
--     peça foi conferido, gravada só nas peças feitas com a função ligada (nula no Story, que não leva texto, e nas peças
--     de antes). A aprovação única e a conferência antes de publicar comparam com a versão de agora.
-- (3) `content_plan_item.piece_approved_at`: quando a aprovação única agendou a peça. Marca os posts que passam pela
--     conferência antes de publicar; nula nas peças aprovadas pelo lote da semana ou sozinhas.
-- (4) `content_plan_item.piece_checked_at` e `piece_check_failed`: a última conferência antes de publicar (a hora e os
--     itens que falharam, em código e na ordem: produto_fora_de_venda, midia_fora_de_fotos, conta_desconectada,
--     regras_mudaram; vazio quando passou), para a tela mostrar cada item da conferência (o P51). Só na peça agendada
--     pela aprovação única; as duas juntas.
-- Das empresas; nenhuma tabela nova e nenhum dado de pessoa. Idempotente; uma transação por arquivo (ADR-018). Sem `drop`.

-- A flag é semente numa tabela com RLS forçada (V20).
select set_config('app.scope', 'sistema', true);

insert into liame.feature_flag (key, kind, default_value, description, owner, is_write)
values ('criacao_ia', 'boolean', 'false', 'A IA cria com você (plano de conteúdo, PC13 em diante): as peças de todas as semanas feitas junto do calendário, a aprovação única com o código e a conferência antes de publicar; junto com a função plano_conteudo; da distribuição', 'social', false)
on conflict (key) do nothing;

alter table liame.content_plan_item add column if not exists piece_rules_version smallint;
alter table liame.content_plan_item add column if not exists piece_approved_at timestamptz;
alter table liame.content_plan_item add column if not exists piece_checked_at timestamptz;
alter table liame.content_plan_item add column if not exists piece_check_failed text[];

do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan_item'::regclass and conname = 'content_plan_item_peca_regras') then
    alter table liame.content_plan_item add constraint content_plan_item_peca_regras
      check (piece_rules_version is null or piece_rules_version between 1 and 1000);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan_item'::regclass and conname = 'content_plan_item_peca_conferida') then
    alter table liame.content_plan_item add constraint content_plan_item_peca_conferida
      check ((piece_checked_at is null) = (piece_check_failed is null)
             and (piece_checked_at is null or piece_approved_at is not null)
             and (piece_check_failed is null
                  or (cardinality(piece_check_failed) <= 4
                      and piece_check_failed <@ array['produto_fora_de_venda', 'midia_fora_de_fotos', 'conta_desconectada', 'regras_mudaram']::text[])));
  end if;
end $$;

-- ------------------------------------------------------------ conferência

do $$ begin
  if not exists (select 1 from liame.feature_flag where key = 'criacao_ia' and default_value = 'false'::jsonb and not is_write) then
    raise exception '0192: a função criacao_ia não entrou desligada';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'liame' and table_name = 'content_plan_item' and column_name = 'piece_rules_version') then
    raise exception '0192: a coluna piece_rules_version do item não entrou';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'liame' and table_name = 'content_plan_item' and column_name = 'piece_approved_at') then
    raise exception '0192: a coluna piece_approved_at do item não entrou';
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan_item'::regclass and conname = 'content_plan_item_peca_regras') then
    raise exception '0192: a regra da versão das regras da peça não entrou';
  end if;
  if (select count(*) from information_schema.columns where table_schema = 'liame' and table_name = 'content_plan_item'
       and column_name in ('piece_checked_at', 'piece_check_failed')) <> 2 then
    raise exception '0192: as colunas da conferência antes de publicar não entraram';
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan_item'::regclass and conname = 'content_plan_item_peca_conferida') then
    raise exception '0192: a regra da conferência antes de publicar não entrou';
  end if;
end $$;
