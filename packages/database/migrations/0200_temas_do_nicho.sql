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
-- Por fim, a rota de modelo da tarefa nova `pesquisador_legendas`, com a nota das duas rodadas pagas do eval (o bloco 5).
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

-- (5) A rota de modelo da tarefa nova (ADR-006 item 8; `evals/README.md`), no molde da 0196. Regra do produto: modelo só
-- entra numa tarefa depois de passar no eval dela, com duas rodadas aprovadas seguidas e o mesmo prompt.
-- As rodadas de 08/12/2026, autorizadas pelo dono (teto de US$ 8 na PR), na chave do workspace de testes: Sonnet 5.5,
-- esforço baixo, só nos Estados Unidos (D-A3-13).
-- - `pesquisador_legendas` (prompt `pesquisador.legendas` v1; 14 casos): 14 de 14 e 14 de 14, com os mesmos arquivos da
--   avaliação nas duas rodadas.
-- A rota entra com a nota da rodada de confirmação (1,0000). As duas rodadas custaram perto de US$ 0,12.
-- A finalidade é `analise` ("Análise e decisão"): o Pesquisador lê as legendas e devolve só os assuntos, sem texto ao
-- público. A saída é a da rodada (1.500 tokens; a resposta ficou em até 125). O teto de custo é o de UMA leitura inteira
-- (50 legendas de até 500 letras e a resposta no limite de saída): perto de US$ 0,004 por chamada nas rodadas (até 12
-- legendas por caso), com folga, 40000 micro-dólares. O tempo, 60 segundos. Sem reserva e sem modelo econômico: o Haiku
-- 5.5 não foi medido nesta tarefa.
-- Nada muda para quem não ligou: a rota só é chamada na empresa com as funções `criacao_ia` e `ia` ligadas e o Pesquisador
-- ativo na marca, na leitura das contas de referência que a pessoa informou ao pedir o plano de conteúdo. Se a tarefa já
-- tiver outra rota ativa (um banco de desenvolvimento com rota de teste), esta entra como rascunho, sem tirar a que está
-- valendo. A rota é da distribuição, em tabela com RLS forçada (V20).
select set_config('app.scope', 'sistema', true);

insert into liame.ai_model_route (id, task, version, status, purpose, provider, model, effort, max_output_tokens, timeout_ms,
                                  max_cost_usd_micros, fallback, eval_threshold, eval_score, created_by, deployed_at)
select v.id::uuid, v.task, 1, case when o.task is null then 'ativa' else 'rascunho' end, v.purpose, 'anthropic', 'claude-sonnet-5-5', 'low',
       v.max_output_tokens, v.timeout_ms, v.max_cost_usd_micros, '[]'::jsonb, 0.95, v.eval_score,
       'distribuição: evals de 08/12/2026 (migration 0200)', case when o.task is null then now() end
  from (values
    ('019af500-0000-7000-8000-000000002001', 'pesquisador_legendas', 'analise', 1500, 60000, 40000, 1.0000)
  ) as v(id, task, purpose, max_output_tokens, timeout_ms, max_cost_usd_micros, eval_score)
  left join (select distinct task from liame.ai_model_route where status = 'ativa') o on o.task = v.task
on conflict do nothing;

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
  if (select count(distinct task) from liame.ai_model_route where task = 'pesquisador_legendas'
       and created_by = 'distribuição: evals de 08/12/2026 (migration 0200)') <> 1 then
    raise exception '0200: a rota do Pesquisador nas legendas não entrou';
  end if;
  -- As colunas novas vivem em tabelas com a segurança por linha forçada: a conferência garante que continua assim.
  if (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'liame' and c.relname in ('content_plan', 'content_plan_reference', 'ai_model_route')
         and c.relrowsecurity and c.relforcerowsecurity) <> 3 then
    raise exception '0200: a segurança por linha forçada falta numa das tabelas do plano ou das rotas';
  end if;
end $$;
