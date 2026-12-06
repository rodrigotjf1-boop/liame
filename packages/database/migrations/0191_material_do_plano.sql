-- 0191 · O material primeiro, parte 2 (plano de conteúdo, PC12; `docs/plano-conteudo.md` §18.3): a escolha do material no
-- pedido do plano. A conferência do material (por código, sem IA) conta, por formato, o que sai com o que a marca tem em
-- Fotos, o que o Liame monta e o que falta; no pedido, a pessoa escolhe:
--   - `montar_e_pedir` (o padrão, o comportamento de antes): o que falta vira "Foto a produzir";
--   - `montar_com_o_que_tem`: o código ajusta o mix ao material antes do Estrategista (tira as vagas do formato sem material
--     e põe no formato com material, mantendo o total quando dá; senão, reduz). `mix` passa a guardar o mix ajustado (o que
--     o Estrategista recebe) e `mix_changes`, o "de → para" de cada formato que mudou, para "o plano diz o que mudou".
-- (1) `content_plan.material_choice`: a escolha, `montar_e_pedir` nos planos de antes (o default preenche sem regravar).
-- (2) `content_plan.mix_changes`: nulo sem ajuste; com ajuste, de 1 a 4 entradas `{"format", "from", "to"}`, só com
--     `montar_com_o_que_tem`.
-- Das empresas; nenhuma tabela nova e nenhum dado de pessoa. Idempotente; uma transação por arquivo (ADR-018). Sem `drop`.

alter table liame.content_plan add column if not exists material_choice text not null default 'montar_e_pedir';
alter table liame.content_plan add column if not exists mix_changes jsonb;

do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan'::regclass and conname = 'content_plan_escolha_do_material') then
    alter table liame.content_plan add constraint content_plan_escolha_do_material
      check (material_choice in ('montar_com_o_que_tem', 'montar_e_pedir'));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan'::regclass and conname = 'content_plan_mudancas_do_mix') then
    alter table liame.content_plan add constraint content_plan_mudancas_do_mix
      check (mix_changes is null
             or (material_choice = 'montar_com_o_que_tem' and jsonb_typeof(mix_changes) = 'array'
                 and jsonb_array_length(mix_changes) between 1 and 4));
  end if;
end $$;

-- ------------------------------------------------------------ conferência

do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'liame' and table_name = 'content_plan' and column_name = 'material_choice'
                   and is_nullable = 'NO') then
    raise exception '0191: a coluna material_choice do plano não entrou';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'liame' and table_name = 'content_plan' and column_name = 'mix_changes') then
    raise exception '0191: a coluna mix_changes do plano não entrou';
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan'::regclass and conname = 'content_plan_escolha_do_material') then
    raise exception '0191: a regra da escolha do material não entrou';
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.content_plan'::regclass and conname = 'content_plan_mudancas_do_mix') then
    raise exception '0191: a regra do "de → para" do mix não entrou';
  end if;
end $$;
