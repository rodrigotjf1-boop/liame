-- 0209 · O Vigia de integrações no idioma certo (B3 do AG0 da DMS; PS-58, PS-73, PS-87). Continua a 0020 (o Vigia).
-- O Vigia lia as páginas oficiais na língua que o site escolhia: o Google redireciona para a língua do pedido e a Meta
-- responde na do lugar, e a mesma página "mudava" inteira de uma leitura para a outra (em produção, até 18/12/2026,
-- 7.509 trechos numa página só, que nunca mudou de verdade). Agora o Vigia pede a página em inglês e recusa a que vem
-- em outro idioma (`vigia-trechos.ts`).
-- (1) `watch_snapshot.leitura`: o jeito de ler com que a base foi gravada (`LEITURA_DO_VIGIA`, hoje `en-1`). A base sem a
--     marca (a de antes desta) ou de outro jeito não se compara: a leitura seguinte vira a base nova, sem alerta, uma vez.
-- (2) As três páginas da Meta mudaram de endereço (301 para `/documentation/...`, conferido em 18/12/2026): a fonte passa
--     ao endereço novo (o Vigia segue o redirecionamento, mas a consulta do idioma se perde nele).
-- Classe: a coluna é do estado técnico do Vigia, como a tabela (`watch_snapshot` em `data-classes.ts`, PUBLIC). Nenhuma
-- tabela nova; a segurança por linha não muda. Idempotente; uma transação por arquivo (ADR-018). Sem `drop`.

select set_config('app.scope', 'sistema', true);

-- ------------------------------------------------------------ (1) o jeito de ler gravado com a base

alter table liame.watch_snapshot add column if not exists leitura text;

do $$ begin
  -- Só operadores e funções de valor (ERR-314).
  if not exists (select 1 from pg_constraint where conrelid = 'liame.watch_snapshot'::regclass and conname = 'watch_snapshot_leitura') then
    alter table liame.watch_snapshot add constraint watch_snapshot_leitura check (leitura is null or leitura ~ '^[a-z0-9-]{1,20}$');
  end if;
end $$;

-- ------------------------------------------------------------ (2) os endereços novos da Meta

update liame.watch_source s
   set url = n.nova
  from (values
    ('https://developers.facebook.com/docs/graph-api/changelog',
     'https://developers.facebook.com/documentation/development/graph-api/changelog'),
    ('https://developers.facebook.com/docs/marketing-api/marketing-api-changelog',
     'https://developers.facebook.com/documentation/ads-commerce/marketing-api/marketing-api-changelog'),
    ('https://developers.facebook.com/docs/marketing-api/overview/rate-limiting',
     'https://developers.facebook.com/documentation/ads-commerce/marketing-api/overview/rate-limiting')
  ) as n (velha, nova)
 where s.url = n.velha
   and not exists (select 1 from liame.watch_source o where o.url = n.nova);
