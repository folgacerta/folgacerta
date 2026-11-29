-- Folga Certa: migração 0008
-- Turnos (madrugada, manhã, tarde, noite) e descanso entre jornadas.
--
-- Flag da empresa: configuracoes.usa_turnos
-- Restrição por pessoa: funcionarios.turnos_permitidos (null = pode fazer qualquer turno)
-- Cada dia trabalhado em escala com turnos guarda turno_id, inicio e fim.

create table if not exists turnos (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references empresas(id) on delete cascade,
  nome        text not null,
  inicio      time not null,
  fim         time not null,
  ativo       boolean not null default true,
  criado_em   timestamptz not null default now(),
  check (inicio <> fim)
);

alter table turnos enable row level security;

create policy "membros leem turnos" on turnos
  for select using (empresa_id in (select minhas_empresas()));

create policy "membros criam turnos" on turnos
  for insert with check (empresa_id in (select minhas_empresas()));

create policy "membros alteram turnos" on turnos
  for update using (empresa_id in (select minhas_empresas()))
  with check (empresa_id in (select minhas_empresas()));

grant select, insert, update on turnos to authenticated;
revoke all on turnos from anon;

alter table configuracoes
  add column if not exists usa_turnos boolean not null default false;

alter table funcionarios
  add column if not exists turnos_permitidos uuid[];

alter table escala_itens
  add column if not exists turno_id uuid references turnos(id) on delete set null;
