-- Folga Certa: migração 0002
-- 1) Onboarding seguro: o usuário cria a empresa por função, não por insert direto.
-- 2) Consultas de verificação do isolamento entre empresas.

-- ---------------------------------------------------------------
-- Criação de empresa: cria a empresa e vincula o usuário como admin, em uma operação
-- ---------------------------------------------------------------
create or replace function criar_empresa(p_nome text, p_documento text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_empresa_id uuid;
begin
  if auth.uid() is null then
    raise exception 'usuario nao autenticado';
  end if;

  if coalesce(trim(p_nome), '') = '' then
    raise exception 'nome da empresa obrigatorio';
  end if;

  insert into empresas (nome, documento)
  values (trim(p_nome), nullif(trim(coalesce(p_documento, '')), ''))
  returning id into v_empresa_id;

  insert into empresa_membros (user_id, empresa_id, papel)
  values (auth.uid(), v_empresa_id, 'admin');

  return v_empresa_id;
end;
$$;

-- só usuários logados podem chamar a função
revoke execute on function criar_empresa(text, text) from public;
revoke execute on function criar_empresa(text, text) from anon;
grant execute on function criar_empresa(text, text) to authenticated;

-- ---------------------------------------------------------------
-- Verificações de segurança (rodar no SQL Editor e conferir o resultado)
-- ---------------------------------------------------------------

-- 1. Todas as tabelas de dados devem aparecer com rowsecurity = true
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
order by tablename;

-- 2. Cada tabela de dados deve ter pelo menos uma política
select tablename, policyname, cmd
from pg_policies
where schemaname = 'public'
order by tablename, policyname;

-- 3. Não deve existir política de INSERT direto em empresas nem em empresa_membros
--    (a criação passa pela função criar_empresa)
select tablename, policyname, cmd
from pg_policies
where schemaname = 'public'
  and tablename in ('empresas', 'empresa_membros')
  and cmd in ('INSERT', 'ALL');
-- resultado esperado: nenhuma linha
