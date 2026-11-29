-- Folga Certa: migração 0007
-- Configurações por empresa, editadas pelo gestor.
--   minimo_por_dia: quantas pessoas precisam trabalhar em cada dia (0 a 50)
--   preferir_folga_domingo: distribui folgas de domingo entre a equipe
--   usar_liminar_8h24: ativa a liminar de 8h24 por dia (decisão provisória)

create table if not exists configuracoes (
  empresa_id              uuid primary key references empresas(id) on delete cascade,
  minimo_por_dia          int not null default 1 check (minimo_por_dia between 0 and 50),
  preferir_folga_domingo  boolean not null default true,
  usar_liminar_8h24       boolean not null default false,
  atualizado_em           timestamptz not null default now()
);

alter table configuracoes enable row level security;

create policy "membros leem configuracoes" on configuracoes
  for select using (empresa_id in (select minhas_empresas()));

create policy "membros criam configuracoes" on configuracoes
  for insert with check (empresa_id in (select minhas_empresas()));

create policy "membros atualizam configuracoes" on configuracoes
  for update using (empresa_id in (select minhas_empresas()))
  with check (empresa_id in (select minhas_empresas()));

grant select, insert, update on configuracoes to authenticated;
revoke all on configuracoes from anon;
