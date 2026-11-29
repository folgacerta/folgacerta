-- Folga Certa: limpeza de dados de teste
--
-- Remove somente empresas de teste:
--   - nome começando com "Teste "
--   - com pelo menos um membro cujo e-mail termina em @teste.com
--
-- Funcionários, setores, escalas e vínculos são removidos em cascata
-- (as chaves estrangeiras já têm on delete cascade).
--
-- As contas de login (auth.users) NÃO são removidas por este script.
-- Para apagá-las, use Authentication > Users no painel do Supabase.
--
-- Ordem de uso:
--   1. Rode o PASSO 1 (prévia). Não apaga nada.
--   2. Confira os números.
--   3. Rode o PASSO 2 (remoção).

-- ===============================================================
-- PASSO 1: PRÉVIA (somente leitura)
-- ===============================================================
with alvo as (
  select e.id
  from empresas e
  where e.nome like 'Teste %'
    and exists (
      select 1
      from empresa_membros m
      join auth.users u on u.id = m.user_id
      where m.empresa_id = e.id
        and u.email like '%@teste.com'
    )
)
select
  (select count(*) from alvo)                                                   as empresas_a_remover,
  (select count(*) from funcionarios where empresa_id in (select id from alvo)) as funcionarios_a_remover,
  (select count(*) from setores       where empresa_id in (select id from alvo)) as setores_a_remover,
  (select count(*) from escalas       where empresa_id in (select id from alvo)) as escalas_a_remover;

-- ===============================================================
-- PASSO 2: REMOÇÃO (rode só depois de conferir a prévia)
-- Tudo acontece numa transação: se algo der errado, use rollback;
-- ===============================================================
begin;

create temp table empresas_teste on commit drop as
select e.id
from empresas e
where e.nome like 'Teste %'
  and exists (
    select 1
    from empresa_membros m
    join auth.users u on u.id = m.user_id
    where m.empresa_id = e.id
      and u.email like '%@teste.com'
  );

with removidas as (
  delete from empresas
  where id in (select id from empresas_teste)
  returning id
)
select count(*) as empresas_removidas from removidas;

commit;

-- Confirmação final (esperado: 0)
select count(*) as empresas_de_teste_restantes
from empresas e
where e.nome like 'Teste %';
