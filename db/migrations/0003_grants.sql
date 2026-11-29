-- Folga Certa: migração 0003
-- Concede permissões de tabela ao papel "authenticated" (usuários logados).
-- O RLS continua valendo: a permissão só libera a tabela, a política define quais linhas.
-- Sem essa migração, o Data API responde "permission denied for table ...".

-- Acesso ao schema público
grant usage on schema public to authenticated;

-- Empresas e vínculos: somente leitura direta.
-- A criação passa pela função criar_empresa (security definer).
grant select on empresas        to authenticated;
grant select on empresa_membros to authenticated;

-- Dados operacionais da empresa: leitura e escrita, filtradas pelo RLS
grant select, insert, update, delete on setores      to authenticated;
grant select, insert, update, delete on funcionarios to authenticated;
grant select, insert, update, delete on escalas      to authenticated;
grant select, insert, update, delete on escala_itens to authenticated;

-- Regras globais: somente leitura
grant select on regras to authenticated;

-- Usuários anônimos (sem login) não acessam nenhuma tabela de dados
revoke all on empresas, empresa_membros, setores, funcionarios,
             escalas, escala_itens, regras
  from anon;

-- Sequências (caso alguma coluna use serial no futuro; as tabelas atuais usam uuid)
-- grant usage on all sequences in schema public to authenticated;
