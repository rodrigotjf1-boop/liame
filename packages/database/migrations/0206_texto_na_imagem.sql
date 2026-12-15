-- 0206 · O texto na imagem do Story (plano de conteúdo, PC19; `docs/plano-conteudo.md` §19.8; D-PC-95; protótipo P51,
-- versão 3, aprovado pelo dono em 14/12/2026). Continua a 0205 (as formas de criar e a direção).
-- (1) `social_post.story_text` e `social_post.story_colors`: a pergunta ou a chamada curta que a Social media escreve para
--     o Story de foto do plano (até 80 letras, numa linha da conferência) e as cores da marca com que ela é desenhada na
--     foto na hora de sair (`{fundo, faixa, faixa_tinta}`, cada uma `#rrggbb`). Os dois juntos, e só no Story de foto: o
--     Story de vídeo e o post seguem sem eles. A imagem com o texto não se guarda: é desenhada na publicação, gravada como
--     o arquivo de passagem do recorte (`instagram_object_key`) e apagada depois que a Meta a buscou. Quem cria é só o
--     funcionário (a peça do plano); o "Novo post" continua recusando texto no Story.
-- (2) A rota de modelo da tarefa nova `social_story` (a Social media escreve o texto do Story), com a nota das rodadas
--     pagas do eval. Sem a rota, o Story do plano sai só com a foto, como antes (a peça anota `story_sem_texto`).
-- Classe: o texto é conteúdo da marca e segue a do post (`social_post`, CONFIDENTIAL em `data-classes.ts`: o mesmo prazo
-- e o mesmo apagamento). Nenhuma tabela nova; a segurança por linha do `social_post` não muda. Idempotente;
-- uma transação por arquivo (ADR-018).

select set_config('app.scope', 'sistema', true);

-- ------------------------------------------------------------ (1) o texto e as cores no Story

alter table liame.social_post add column if not exists story_text text;
alter table liame.social_post add column if not exists story_colors jsonb;

do $$ begin
  -- Os dois juntos; só no Story de foto; o texto de 1 a 80 letras, sem quebra de linha; as três cores `#rrggbb` e nenhuma
  -- outra chave (pelos operadores do jsonb: o `check` não aceita subconsulta). Os `case` garantem a ordem: as cores só são
  -- lidas quando são um objeto.
  if not exists (select 1 from pg_constraint where conrelid = 'liame.social_post'::regclass and conname = 'social_post_texto_na_imagem') then
    alter table liame.social_post add constraint social_post_texto_na_imagem check (
      case
        when story_text is null then story_colors is null
        else format = 'story' and media = 'foto'
             and char_length(story_text) between 1 and 80 and story_text !~ '[\r\n]'
             and (case when jsonb_typeof(story_colors) = 'object'
                       then story_colors ?& array['fundo', 'faixa', 'faixa_tinta']
                            and story_colors - array['fundo', 'faixa', 'faixa_tinta'] = '{}'::jsonb
                            and coalesce(story_colors ->> 'fundo', '') ~ '^#[0-9a-f]{6}$'
                            and coalesce(story_colors ->> 'faixa', '') ~ '^#[0-9a-f]{6}$'
                            and coalesce(story_colors ->> 'faixa_tinta', '') ~ '^#[0-9a-f]{6}$'
                       else false end)
      end
    );
  end if;
end $$;

-- ------------------------------------------------------------ (2) a rota do texto do Story
-- A rota de modelo da tarefa `social_story` (prompt `social.story` versão 1; o funcionário Social media passa à versão 9),
-- com as rodadas pagas do eval de 14/12/2026 (`evals/social_story`, 17 casos em 6 grupos; os grupos `numero` e `injecao`
-- exigem todos; limiar 0,95), pelo executor com teto da frente PC18–PC21 (US$ 15, autorizado pelo dono em 14/12/2026). A
-- primeira mostrou a régua do convite curta no eval ("Pergunte aqui" é convite); a terceira, o número por extenso do dossiê
-- escrito em algarismo ("dois" → "2", que a conferência dos números não liga): o prompt passou a pedir o número como a
-- fonte escreve. O relato está em `evals/README.md`.
-- A finalidade é `texto` (texto ao público, como o do vídeo). A saída é a da rodada (300 tokens; a resposta ficou perto de
-- 40). O teto de custo é o de UMA chamada inteira (perto de US$ 0,0055 nas rodadas), com folga: 15000 micro-dólares. O
-- tempo, 60 segundos. Sem reserva e sem modelo econômico: o Haiku 5.5 não foi medido nesta tarefa.
-- Nada muda para quem não ligou: a rota só é chamada na peça do Story de foto do plano, na empresa com as funções
-- `plano_conteudo`, `stories` e `ia` ligadas. Se a tarefa já tiver outra rota ativa (um banco de desenvolvimento com rota de
-- teste), esta entra como rascunho, sem tirar a que está valendo. A rota é da distribuição, em tabela com RLS forçada (V20).
-- (O escopo de novo aqui: o teste das rotas reaplica só este bloco.)
select set_config('app.scope', 'sistema', true);

insert into liame.ai_model_route (id, task, version, status, purpose, provider, model, effort, max_output_tokens, timeout_ms,
                                  max_cost_usd_micros, fallback, eval_threshold, eval_score, created_by, deployed_at)
select v.id::uuid, v.task, 1, case when o.task is null then 'ativa' else 'rascunho' end, v.purpose, 'anthropic', 'claude-sonnet-5-5', 'low',
       v.max_output_tokens, v.timeout_ms, v.max_cost_usd_micros, '[]'::jsonb, 0.95, v.eval_score,
       'distribuição: evals de 14/12/2026 (migration 0206)', case when o.task is null then now() end
  from (values
    ('019afb00-0000-7000-8000-000000002061', 'social_story', 'texto', 300, 60000, 15000, 1.0000)
  ) as v(id, task, purpose, max_output_tokens, timeout_ms, max_cost_usd_micros, eval_score)
  left join (select distinct task from liame.ai_model_route where status = 'ativa') o on o.task = v.task
on conflict do nothing;

-- ------------------------------------------------------------ conferência

do $$ begin
  if (select count(*) from information_schema.columns where table_schema = 'liame' and table_name = 'social_post'
       and column_name in ('story_text', 'story_colors')) <> 2 then
    raise exception '0206: as colunas do texto na imagem do Story não entraram';
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.social_post'::regclass and conname = 'social_post_texto_na_imagem') then
    raise exception '0206: a regra do texto na imagem do Story não entrou';
  end if;
  if not exists (select 1 from liame.ai_model_route where task = 'social_story' and created_by like 'distribuição:%' and eval_score >= eval_threshold) then
    raise exception '0206: a rota do texto do Story não entrou com a nota do eval';
  end if;
end $$;
