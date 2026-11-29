-- Folga Certa: migração 0004
-- Planos por conta e limite de empresas.
--   gratuito: 1 empresa por conta (padrão para quem não tem registro)
--   pago:     sem limite de empresas
-- Só o painel/SQL (service role) altera o plano. O usuário apenas lê o próprio.

-- ---------------------------------------------------------------
-- Tabela de planos por conta
-- ---------------------------------------------------------------
create table if not exists contas (
  user_id       uuid primary key references auth.users(id) on delete cascade,
  plano         text not null default 'gratuito' check (plano in ('gratuito', 'pago')),
  atualizado_em timestamptz not null default now()
);

alter table contas enable row level security;

create policy "usuario ve o proprio plano" on contas
  for select using (user_id = auth.uid());

grant select on contas to authenticated;
revoke all on contas from anon;

-- ---------------------------------------------------------------
-- Criação de empresa com regra de plano
-- ---------------------------------------------------------------
create or replace function criar_empresa(p_nome text, p_documento text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user       uuid := auth.uid();
  v_plano      text;
  v_qtd_admin  int;
  v_empresa_id uuid;
begin
  if v_user is null then
    raise exception 'usuario nao autenticado';
  end if;

  if coalesce(trim(p_nome), '') = '' then
    raise exception 'nome da empresa obrigatorio';
  end if;

  -- trava por usuário: evita que dois cliques rápidos criem duas empresas no plano gratuito
  perform pg_advisory_xact_lock(hashtext(v_user::text));

  select coalesce((select c.plano from contas c where c.user_id = v_user), 'gratuito')
    into v_plano;

  if v_plano = 'gratuito' then
    select count(*) into v_qtd_admin
    from empresa_membros
    where user_id = v_user and papel = 'admin';

    if v_qtd_admin >= 1 then
      raise exception 'Seu plano gratuito permite apenas uma empresa. Entre em contato para liberar mais empresas.';
    end if;
  end if;

  insert into empresas (nome, documento)
  values (trim(p_nome), nullif(trim(coalesce(p_documento, '')), ''))
  returning id into v_empresa_id;

  insert into empresa_membros (user_id, empresa_id, papel)
  values (v_user, v_empresa_id, 'admin');

  return v_empresa_id;
end;
$$;

revoke execute on function criar_empresa(text, text) from public;
revoke execute on function criar_empresa(text, text) from anon;
grant execute on function criar_empresa(text, text) to authenticated;

-- ---------------------------------------------------------------
-- Como liberar o plano pago para um cliente (rodar no SQL Editor, com o e-mail dele)
-- ---------------------------------------------------------------
-- insert into contas (user_id, plano)
-- select id, 'pago' from auth.users where email = 'cliente@empresa.com.br'
-- on conflict (user_id) do update set plano = 'pago', atualizado_em = now();
