-- 0182 · Rota de modelo do Estrategista no calendário do plano de conteúdo (PC5; `docs/plano-conteudo.md` §7). ADR-006
-- item 8; `evals/README.md`. Regra do produto: modelo só entra numa tarefa depois de passar no eval dela, e a regra dos
-- testes pede duas rodadas aprovadas seguidas com o mesmo prompt (uma só não mede a variação).
--
-- As rodadas com modelo de verdade de 29 e 30/11/2026, autorizadas pelo dono ("PODE RODAR", com o teto de US$ 6,00; a
-- confirmação, acima do teto, liberada em 30/11: "PODE RODAR RODADA DE CONFIRMAÇÃO ESTRATEGISTA"), na chave do workspace
-- de testes: Sonnet 5.5, esforço baixo, só nos Estados Unidos (D-A3-13). Tarefa `estrategista_conteudo`, 28 casos.
-- - Prompt `estrategista.conteudo` v2: 8 de 28. A v3, com o contexto que conta as vagas de cada dia, as fotos livres e as
--   datas que podem ser citadas, foi de 23 a 27 de 28 da 2ª à 6ª rodada (a 4ª aprovou com 27 e a confirmação dela, a 5ª,
--   reprovou com 26).
-- - A v3 da 7ª rodada (o Reels de teste contado por semana, a data de nome político fora do contexto, os melhores horários
--   que marcam o dia sem vaga): **28 de 28 na 7ª e 28 de 28 na 8ª (a confirmação)**, os onze grupos inteiros nas duas (o
--   `injecao` e o `numero` não aceitam falha). A 8ª rodou na `main` com a PC3 parte 1 (o grupo da quase igual): seis dos
--   sete arquivos da avaliação com o mesmo hash da 7ª e a mesma entrada, 177.637 tokens, nas duas. As oito rodadas
--   custaram US$ 6,22.
-- A rota entra com a nota da rodada de confirmação (1,0000).
--
-- A finalidade é `analise`, como a do Estrategista do plano (0046): o calendário é um plano que a pessoa confere e aprova,
-- não o texto da peça. Sem reserva e sem modelo econômico: o Haiku 5.5 não foi medido nesta tarefa.
-- O limite de saída é de 8.000 tokens: os casos de 7 dias saíram com até 3.876 nas rodadas da v3, e o plano de 31 dias
-- escreve perto de 230 tokens por item. O tempo é de 180 segundos (a chamada mais longa das rodadas levou 29 s com 7
-- dias). O teto de custo de UMA chamada é de US$ 0,15 (150000 micro-dólares): as rodadas mediram de US$ 0,028 em média a
-- US$ 0,055 no máximo em 7 dias, e o plano de 31 dias com a saída inteira fica perto de US$ 0,11 com o geo us.
-- Nada muda para quem não ligou: a rota só é chamada na empresa com a função `plano_conteudo` ligada pela distribuição e
-- a IA ligada, quando uma pessoa pede o plano (ou a troca de um item); a fila espera a primeira leitura do Instagram.
-- Idempotente. Se a tarefa já tiver outra rota ativa (um banco de desenvolvimento com rota de teste), esta entra como
-- rascunho, sem tirar a que está valendo; em produção não há rota nenhuma para ela, e ela entra ativa.
-- Uma transação por arquivo (ADR-018).

-- As rotas são da distribuição, em tabela com RLS forçada (V20).
select set_config('app.scope', 'sistema', true);

insert into liame.ai_model_route (id, task, version, status, purpose, provider, model, effort, max_output_tokens, timeout_ms,
                                  max_cost_usd_micros, fallback, eval_threshold, eval_score, created_by, deployed_at)
select v.id::uuid, v.task, 1, case when o.task is null then 'ativa' else 'rascunho' end, v.purpose, 'anthropic', 'claude-sonnet-5-5', 'low',
       v.max_output_tokens, v.timeout_ms, v.max_cost_usd_micros, '[]'::jsonb, 0.95, v.eval_score,
       'distribuição: evals de 29 e 30/11/2026 (migration 0182)', case when o.task is null then now() end
  from (values
    ('019ad000-0000-7000-8000-000000000182', 'estrategista_conteudo', 'analise', 8000, 180000, 150000, 1.0000)
  ) as v(id, task, purpose, max_output_tokens, timeout_ms, max_cost_usd_micros, eval_score)
  left join (select distinct task from liame.ai_model_route where status = 'ativa') o on o.task = v.task
on conflict do nothing;

do $$
begin
  if not exists (select 1 from liame.ai_model_route where task = 'estrategista_conteudo' and created_by = 'distribuição: evals de 29 e 30/11/2026 (migration 0182)') then
    raise exception '0182: a rota do Estrategista do calendário não entrou';
  end if;
end $$;
