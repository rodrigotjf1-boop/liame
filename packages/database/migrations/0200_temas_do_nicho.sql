-- 0200 · Os temas do nicho e o padrão no Estrategista (plano de conteúdo, PC16, parte 2; `docs/plano-conteudo.md` §18.3 "A
-- análise do nicho" e §18.16; D-PC-68; protótipo P51). Continua a 0194.
-- (1) `content_plan_reference.themes`: os temas que o Pesquisador tirou das legendas da conta e passaram na conferência do
--     código (`ai/pesquisador/legendas.ts`): `{versao: 1, temas: [{tema, posts}], legendas, descartados}`, até 8 temas de
--     até 60 letras, cada um com de quantas legendas saiu (pelo menos 3). Só o assunto: sem nome, @, link, hashtag, dado
--     pessoal nem número que as legendas não tenham. **As legendas não se guardam**: vão ao modelo só na memória da vez da
--     conta, e o registro da chamada fica só com o tamanho e o sha256 (`ai/sem-conteudo.ts`).
-- (2) `content_plan_reference.themes_status`: a situação dos temas da conta lida: `lidos`, `nenhum` (leu e nenhum tema
--     passou), `sem_legendas`, `instrucao` (legenda com ordens: nada é usado), `ia_desligada`, `ia_pausada`, `sem_rota`,
--     `teto`, `limite`, `pesquisador_desligado` ou `falhou`. Nula na conta não lida e na lida antes desta migration.
-- (3) `content_plan_reference.used_in_plan`: o Estrategista usou o padrão desta conta no plano (marcado quando ele começa a
--     montar o calendário, com as contas já lidas naquele instante e com pelo menos um post no período; todas as partes e a
--     troca de um item usam as mesmas).
-- (4) `content_plan.niche_accounts_used`: de quantas contas o Estrategista usou o padrão (0 = montou sem ele, porque nenhuma
--     estava lida com post no período quando começou); nula no plano de antes desta migration e no que ainda não começou. É
--     o que fica do uso depois que as contas saem, em 90 dias: o número, nunca o @.
-- Classe: os temas descrevem o que uma conta identificada publica, e ela pode ser de um criador (pessoa): a classe da linha
-- continua PERSONAL (`data-classes.ts`), com o mesmo prazo (90 dias desde a leitura, pelo expurgo `conta_referencia`) e com
-- o plano. As colunas vivem em tabelas com RLS forçada (0172 e 0194); nenhuma tabela nova. Idempotente; uma transação por
-- arquivo (ADR-018). Sem `drop`.

alter table liame.content_plan_reference add column if not exists themes jsonb;
alter table liame.content_plan_reference add column if not exists themes_status text;
alter table liame.content_plan_reference add column if not exists used_in_plan boolean not null default false;
alter table liame.content_plan add column if not exists niche_accounts_used smallint;

do $$ begin
  -- A situação dos temas só na conta lida; os temas só em `lidos` (de 1 a 8) e em `nenhum` (a lista vazia). Os `case`
  -- garantem a ordem: o tamanho da lista só é medido quando ela é uma lista.
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan_reference'::regclass and conname = 'content_plan_reference_temas') then
    alter table liame.content_plan_reference add constraint content_plan_reference_temas check (
      case
        when themes_status is null then themes is null
        when status <> 'lida' then false
        when themes_status in ('lidos', 'nenhum') then
          case when jsonb_typeof(themes) = 'object' and jsonb_typeof(themes -> 'temas') = 'array' then
            case when themes_status = 'lidos' then jsonb_array_length(themes -> 'temas') between 1 and 8
                 else jsonb_array_length(themes -> 'temas') = 0 end
          else false end
        when themes_status in ('sem_legendas', 'instrucao', 'ia_desligada', 'ia_pausada', 'sem_rota', 'teto', 'limite', 'pesquisador_desligado', 'falhou') then themes is null
        else false
      end
    );
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan_reference'::regclass and conname = 'content_plan_reference_usada') then
    alter table liame.content_plan_reference add constraint content_plan_reference_usada check (not used_in_plan or status = 'lida');
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan'::regclass and conname = 'content_plan_contas_do_nicho') then
    alter table liame.content_plan add constraint content_plan_contas_do_nicho check (niche_accounts_used is null or niche_accounts_used between 0 and 5);
  end if;
end $$;

-- ------------------------------------------------------------ conferência

do $$ begin
  if (select count(*) from information_schema.columns where table_schema = 'liame' and table_name = 'content_plan_reference'
       and column_name in ('themes', 'themes_status', 'used_in_plan')) <> 3 then
    raise exception '0200: as colunas dos temas e do uso das contas de referência não entraram';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'liame' and table_name = 'content_plan' and column_name = 'niche_accounts_used') then
    raise exception '0200: a coluna das contas usadas pelo Estrategista não entrou';
  end if;
  if (select count(*) from pg_constraint where conname in ('content_plan_reference_temas', 'content_plan_reference_usada', 'content_plan_contas_do_nicho')) <> 3 then
    raise exception '0200: as regras dos temas e do uso não entraram';
  end if;
  -- A legenda continua fora: nenhuma coluna dela nem dos endereços das mídias de outra pessoa.
  if exists (select 1 from information_schema.columns where table_schema = 'liame' and table_name = 'content_plan_reference' and column_name in ('caption', 'captions', 'media_url', 'thumbnail_url', 'permalink')) then
    raise exception '0200: a tabela não guarda a legenda nem os endereços das mídias de outra pessoa';
  end if;
  -- As colunas novas vivem em tabelas com a segurança por linha forçada: a conferência garante que continua assim.
  if (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'liame' and c.relname in ('content_plan', 'content_plan_reference', 'ai_model_route')
         and c.relrowsecurity and c.relforcerowsecurity) <> 3 then
    raise exception '0200: a segurança por linha forçada falta numa das tabelas do plano ou das rotas';
  end if;
end $$;
