-- 0179 · A identidade visual no dossiê (plano de conteúdo, PC2, parte 2; `docs/plano-conteudo.md` §5.4; D-PC-31 e
-- D-PC-32, aprovadas pelo dono em 28/11/2026 com o protótipo P48, estados 11 e 12). Minha marca ganha uma parte, a
-- "Identidade visual" (as cores por papel, os modelos que a marca usa e as observações de estilo): ela mora no conteúdo
-- de cada versão do dossiê (`brand_dossier_version.content`, a chave `visual`, contrato `BrandDossierContent` na versão
-- 2; a versão 1 guardada abre sem ela), sem coluna nova ali. O que muda aqui é a sugestão:
-- (1) `brand_dossier_suggestion.section` aceita a parte nova, `identidade_visual` (a proposta do raio-x das imagens, que
--     o sistema refaz quando o raio-x muda; a pendente antiga fica `substituida`, como nas outras partes);
-- (2) `brand_dossier_suggestion.proposal`: a proposta inteira (a identidade, contrato `VisualIdentity`), que só a
--     sugestão da identidade visual tem; os itens continuam sendo as frases de onde veio cada cor e cada modelo.
-- Nenhum dado pessoal: cores, nomes de modelo e observações (o servidor recusa telefone, e-mail, documento e CEP).
-- Nenhuma tabela nova (a classe e o prazo de `brand_dossier_suggestion` não mudam). Das empresas.
-- Idempotente; uma transação por arquivo (ADR-018). Tem `drop constraint`: aplicar na nuvem pelo executor oficial (V52).

-- ------------------------------------------------------------ (1) a parte nova nas sugestões

-- A regra de antes (a da 0033, com o nome que o Postgres deu) sai; a nova tem nome próprio, com as dez partes.
alter table liame.brand_dossier_suggestion drop constraint if exists brand_dossier_suggestion_section_check;
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'liame.brand_dossier_suggestion'::regclass and conname = 'brand_dossier_suggestion_secao') then
    alter table liame.brand_dossier_suggestion add constraint brand_dossier_suggestion_secao
      check (section in ('identidade', 'voz', 'produtos', 'ofertas', 'provas', 'proibido', 'concorrentes', 'regiao', 'datas', 'identidade_visual'));
  end if;
end $$;

-- ------------------------------------------------------------ (2) a proposta inteira da identidade visual

alter table liame.brand_dossier_suggestion add column if not exists proposal jsonb;
-- Só a sugestão da identidade visual tem a proposta, e ela sempre a tem; a proposta é um objeto. (O nulo não chega à
-- comparação: `is not null` é sempre verdadeiro ou falso, e o tipo só é lido com a proposta presente.)
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'liame.brand_dossier_suggestion'::regclass and conname = 'brand_dossier_suggestion_proposta') then
    alter table liame.brand_dossier_suggestion add constraint brand_dossier_suggestion_proposta
      check (((section = 'identidade_visual') = (proposal is not null)) and (proposal is null or jsonb_typeof(proposal) = 'object'));
  end if;
end $$;

-- ------------------------------------------------------------ conferência

do $$ begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'liame' and table_name = 'brand_dossier_suggestion' and column_name = 'proposal' and data_type = 'jsonb') then
    raise exception '0179: a coluna da proposta não entrou';
  end if;
  if (select count(*) from pg_constraint where conrelid = 'liame.brand_dossier_suggestion'::regclass
       and conname in ('brand_dossier_suggestion_secao', 'brand_dossier_suggestion_proposta')) <> 2 then
    raise exception '0179: as regras da parte e da proposta não entraram';
  end if;
  -- Nenhuma outra regra limita a lista das partes (a de antes saiu): só uma regra cita a parte "datas", e ela aceita a nova.
  if (select count(*) from pg_constraint where conrelid = 'liame.brand_dossier_suggestion'::regclass and contype = 'c'
       and pg_get_constraintdef(oid) like '%''datas''%') <> 1 then
    raise exception '0179: sobrou uma regra antiga da parte nas sugestões';
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'liame.brand_dossier_suggestion'::regclass and conname = 'brand_dossier_suggestion_secao'
                  and pg_get_constraintdef(oid) like '%''identidade_visual''%') then
    raise exception '0179: a regra da parte não aceita a identidade visual';
  end if;
  -- A aplicação continua alcançando a tabela (a coluna nova herda os privilégios da tabela).
  if not (has_table_privilege('liame_app', 'liame.brand_dossier_suggestion', 'select') and has_table_privilege('liame_app', 'liame.brand_dossier_suggestion', 'insert')
          and has_table_privilege('liame_app', 'liame.brand_dossier_suggestion', 'update')) then
    raise exception '0179: o liame_app não alcança as sugestões do dossiê';
  end if;
end $$;
