-- 0198 · Por qual chave foi cada chamada de IA (A7, W15b; `docs/plano-a7.md` §3.1, D-A7-113 a D-A7-115):
-- o registro de uso continua medindo tudo, e cada linha de `ai_usage` passa a dizer por qual chave foi.
-- (1) `credential`: `liame` (a chave da distribuição; conta na franquia e no teto da empresa) ou `empresa` (a chave da
--     empresa; fica fora da franquia e conta no teto próprio da chave). As linhas de antes são todas `liame`.
-- (2) `credential_id`: a chave da empresa usada (nula pela do Liame). Sem chave estrangeira de propósito: o registro de
--     uso é só acréscimo e sobrevive à chave apagada (a chave nunca se apaga da tabela; só a situação muda).
-- (3) `key_fallback`: a chamada foi pela do Liame porque a da empresa caiu e o Dono ligou a reserva (D-A7-114).
-- A regra entra `not valid` e é validada depois, para não segurar a tabela grande com uma trava longa. O índice parcial
-- soma o teto próprio do mês (só as linhas da chave da empresa). Idempotente; uma transação por arquivo (ADR-018). Sem
-- `drop`.

alter table liame.ai_usage add column if not exists credential text not null default 'liame';
alter table liame.ai_usage add column if not exists credential_id uuid;
alter table liame.ai_usage add column if not exists key_fallback boolean not null default false;

do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'liame.ai_usage'::regclass and conname = 'ai_usage_credential_check') then
    -- A da empresa diz qual; a do Liame, não. A reserva só existe pela do Liame.
    alter table liame.ai_usage add constraint ai_usage_credential_check
      check (credential in ('liame', 'empresa')
             and (credential = 'empresa') = (credential_id is not null)
             and (not key_fallback or credential = 'liame')) not valid;
  end if;
end $$;
alter table liame.ai_usage validate constraint ai_usage_credential_check;

-- O teto próprio da chave: o gasto do mês pela chave da empresa.
create index if not exists idx_ai_usage_chave_da_empresa on liame.ai_usage (credential_id, occurred_at) where credential = 'empresa';

-- ------------------------------------------------------------ conferência

do $$ begin
  if (select count(*) from information_schema.columns where table_schema = 'liame' and table_name = 'ai_usage'
       and column_name in ('credential', 'credential_id', 'key_fallback')) <> 3 then
    raise exception '0198: as colunas da chave no registro de uso não entraram';
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.ai_usage'::regclass and conname = 'ai_usage_credential_check' and convalidated) then
    raise exception '0198: a regra da chave no registro de uso não foi validada';
  end if;
  if not exists (select 1 from pg_indexes where schemaname = 'liame' and indexname = 'idx_ai_usage_chave_da_empresa') then
    raise exception '0198: o índice do teto próprio não entrou';
  end if;
end $$;
