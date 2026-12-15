-- 0208 · "Pedir alteração" de um item do plano (plano de conteúdo, PC21, parte 1; `docs/plano-conteudo.md` §19.7; D-PC-82;
-- protótipo P51, versão 3, aprovado pelo dono em 14/12/2026). Continua a 0196 (a IA no material: o "Refazer esta mídia" e o
-- limite de 5 pedidos por item e 40 por plano, que o pedido de alteração passa a dividir) e a 0174 (as alternativas da troca).
-- (1) `content_plan_item.change_request` e `change_to`: o que a pessoa pediu para o texto ou a ideia do item (até 300
--     letras) e a quem vai: `social` (o Social media escreve o texto do post de novo, com o pedido como dado) ou
--     `estrategista` (o Estrategista refaz a ideia do item, no mesmo dia, hora e formato, com o pedido como dado). Os dois
--     juntos; nulos sem pedido em aberto. O pedido para a mídia segue no `ai_media_request` da 0196 (o Criativo).
-- (2) `content_plan_item.change_key`: a chave do último "Pedir alteração" (gerada pela tela a cada pedido): a mesma chave de
--     novo não conta de novo; com outro pedido, 409 (V149).
-- (3) `content_plan_item.change_previous_text`: o texto do post antes do pedido ao Social media, para a versão nova chegar ao
--     lado da anterior e o "Ficar com a anterior" voltar a ele. Só com `change_to = 'social'`.
-- O pedido em aberto sai quando a pessoa fica com uma das versões. Classe: as colunas são da operação do plano e seguem as
-- da tabela (`content_plan_item` em `data-classes.ts`); o pedido é texto da empresa, como a nota da recusa. Nenhuma tabela
-- nova; a segurança por linha não muda. Idempotente; uma transação por arquivo (ADR-018). Sem `drop`.

-- ------------------------------------------------------------ (1) a (3) o pedido de alteração no item

alter table liame.content_plan_item add column if not exists change_request text;
alter table liame.content_plan_item add column if not exists change_to text;
alter table liame.content_plan_item add column if not exists change_key uuid;
alter table liame.content_plan_item add column if not exists change_previous_text text;

do $$ begin
  -- O pedido e o destino juntos; o texto de antes só no pedido ao Social media. Só operadores e funções de valor (ERR-314).
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan_item'::regclass and conname = 'content_plan_item_pedido_de_alteracao') then
    alter table liame.content_plan_item add constraint content_plan_item_pedido_de_alteracao check (
      (change_request is null or char_length(change_request) between 1 and 300)
      and (change_to is null or change_to in ('social', 'estrategista'))
      and ((change_request is null) = (change_to is null))
      and (change_previous_text is null or (change_to = 'social' and char_length(change_previous_text) between 1 and 4000))
    );
  end if;
end $$;

-- ------------------------------------------------------------ conferência

do $$ begin
  if (select count(*) from information_schema.columns where table_schema = 'liame' and table_name = 'content_plan_item'
       and column_name in ('change_request', 'change_to', 'change_key', 'change_previous_text')) <> 4 then
    raise exception '0208: as colunas do pedido de alteração não entraram';
  end if;
  if not exists (select 1 from pg_constraint where conname = 'content_plan_item_pedido_de_alteracao' and conrelid = 'liame.content_plan_item'::regclass) then
    raise exception '0208: a regra do pedido de alteração não entrou';
  end if;
end $$;
