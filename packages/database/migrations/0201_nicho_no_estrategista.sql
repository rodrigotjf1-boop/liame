-- 0201 · O padrão do nicho no Estrategista (plano de conteúdo, PC16, parte 2, o uso no calendário; `docs/plano-conteudo.md`
-- §18.3 "A análise do nicho" e §18.16; D-PC-68; protótipo P51). Continua a 0200 (os temas das contas, já no ar): o uso do
-- padrão pelo Estrategista ficou de fora dela, porque o portão do eval do calendário não fechou nas rodadas pagas de
-- 08/12/2026; entra aqui, com a segunda chamada ao Estrategista quando a conferência tira um item (a saída (b), aprovada
-- pelo dono em 11/12/2026; `evals/README.md`).
-- (1) `content_plan_reference.used_in_plan`: o Estrategista usou o padrão desta conta no plano (marcado quando ele começa a
--     montar o calendário, com as contas já lidas naquele instante e com pelo menos um post no período; todas as partes e a
--     troca de um item usam as mesmas).
-- (2) `content_plan.niche_accounts_used`: de quantas contas o Estrategista usou o padrão (0 = montou sem ele, porque nenhuma
--     estava lida com post no período quando começou); nula no plano de antes desta migration e no que ainda não começou. É
--     o que fica do uso depois que as contas saem, em 90 dias: o número, nunca o @.
-- Classe: a conta de referência continua PERSONAL (`data-classes.ts`), com o mesmo prazo (90 dias desde a leitura, pelo
-- expurgo `conta_referencia`) e com o plano; o número de contas do plano é da marca. As colunas vivem em tabelas com RLS
-- forçada (0172 e 0194); nenhuma tabela nova. Idempotente; uma transação por arquivo (ADR-018). Sem `drop`.

alter table liame.content_plan_reference add column if not exists used_in_plan boolean not null default false;
alter table liame.content_plan add column if not exists niche_accounts_used smallint;

do $$ begin
  -- Só a conta lida entra no padrão; e o plano usa no máximo as cinco contas que ele aceita (`CONTENT_PLAN_REFERENCE_MAX`).
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan_reference'::regclass and conname = 'content_plan_reference_usada') then
    alter table liame.content_plan_reference add constraint content_plan_reference_usada check (not used_in_plan or status = 'lida');
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan'::regclass and conname = 'content_plan_contas_do_nicho') then
    alter table liame.content_plan add constraint content_plan_contas_do_nicho check (niche_accounts_used is null or niche_accounts_used between 0 and 5);
  end if;
end $$;

-- ------------------------------------------------------------ conferência

do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'liame' and table_name = 'content_plan_reference' and column_name = 'used_in_plan') then
    raise exception '0201: a coluna do uso das contas de referência não entrou';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'liame' and table_name = 'content_plan' and column_name = 'niche_accounts_used') then
    raise exception '0201: a coluna das contas usadas pelo Estrategista não entrou';
  end if;
  if (select count(*) from pg_constraint where conname in ('content_plan_reference_usada', 'content_plan_contas_do_nicho')) <> 2 then
    raise exception '0201: as regras do uso do padrão não entraram';
  end if;
  -- As colunas novas vivem em tabelas com a segurança por linha forçada: a conferência garante que continua assim.
  if (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'liame' and c.relname in ('content_plan', 'content_plan_reference')
         and c.relrowsecurity and c.relforcerowsecurity) <> 2 then
    raise exception '0201: a segurança por linha forçada falta numa das tabelas do plano';
  end if;
end $$;
