-- Folga Certa: migração inicial (v0.1)
-- Destino: Supabase (PostgreSQL). Região recomendada: São Paulo.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------
-- Empresas e membros
-- ---------------------------------------------------------------
create table if not exists empresas (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null,
  documento   text,
  criado_em   timestamptz not null default now()
);

create table if not exists empresa_membros (
  user_id     uuid not null references auth.users(id) on delete cascade,
  empresa_id  uuid not null references empresas(id) on delete cascade,
  papel       text not null check (papel in ('admin', 'gestor')),
  primary key (user_id, empresa_id)
);

-- ---------------------------------------------------------------
-- Setores e funcionários
-- ---------------------------------------------------------------
create table if not exists setores (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references empresas(id) on delete cascade,
  nome        text not null
);

create table if not exists funcionarios (
  id           uuid primary key default gen_random_uuid(),
  empresa_id   uuid not null references empresas(id) on delete cascade,
  setor_id     uuid references setores(id) on delete set null,
  nome         text not null,
  tipo_jornada text not null default 'padrao'
    check (tipo_jornada in ('padrao', '12x36', 'turno_revezamento', 'alto_salario_negociado')),
  ativo        boolean not null default true
);

-- ---------------------------------------------------------------
-- Regras versionadas, com status e vigência
-- ---------------------------------------------------------------
create table if not exists regras (
  id               uuid primary key default gen_random_uuid(),
  codigo           text not null,
  versao           int  not null default 1,
  descricao        text not null,
  parametros       jsonb not null default '{}'::jsonb,
  status           text not null
    check (status in ('vigente', 'liminar', 'pendente', 'nao_verificada')),
  vigencia_inicio  date,
  vigencia_fim     date,
  fonte            text,
  criado_em        timestamptz not null default now(),
  unique (codigo, versao),
  check (vigencia_fim is null or vigencia_inicio is null or vigencia_fim >= vigencia_inicio)
);

-- ---------------------------------------------------------------
-- Escalas geradas e itens
-- ---------------------------------------------------------------
create table if not exists escalas (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references empresas(id) on delete cascade,
  periodo_inicio date not null,
  periodo_fim    date not null,
  regras_versao jsonb not null,  -- snapshot: [{ "codigo": "...", "versao": 1 }, ...]
  gerada_em     timestamptz not null default now(),
  gerada_por    uuid references auth.users(id),
  check (periodo_fim >= periodo_inicio)
);

create table if not exists escala_itens (
  id             uuid primary key default gen_random_uuid(),
  escala_id      uuid not null references escalas(id) on delete cascade,
  funcionario_id uuid not null references funcionarios(id) on delete cascade,
  data           date not null,
  tipo           text not null check (tipo in ('trabalho', 'folga', 'folga_domingo')),
  inicio         time,
  fim            time,
  unique (escala_id, funcionario_id, data)
);

-- ---------------------------------------------------------------
-- Seed das regras iniciais
-- ---------------------------------------------------------------
insert into regras (codigo, versao, descricao, parametros, status, vigencia_inicio, vigencia_fim, fonte) values
  ('JORNADA_MAX_42', 1, 'Jornada máxima de 42 horas semanais',
    '{"horas_semanais": 42}', 'vigente', '2026-12-16', '2027-12-15', 'EC 141/2026, art. 6º, I'),
  ('JORNADA_MAX_40', 1, 'Jornada máxima de 40 horas semanais',
    '{"horas_semanais": 40}', 'vigente', '2027-12-16', null, 'EC 141/2026, art. 6º, II'),
  ('DOIS_RSR', 1, 'Dois descansos semanais remunerados',
    '{"folgas_semanais": 2}', 'vigente', '2026-12-16', null, 'EC 141/2026, art. 10'),
  ('FOLGA_PREFERENCIAL_DOMINGO', 1, 'Uma folga preferencialmente aos domingos',
    '{"preferencia": "domingo"}', 'vigente', '2026-12-16', null, 'EC 141/2026'),
  ('LIMITE_DIARIO_8H', 1, 'Limite diário de 8 horas',
    '{"horas_diarias": 8}', 'vigente', null, null, 'CF, art. 7º, XIII'),
  ('DIVISOR_210', 1, 'Divisor do valor da hora na fase de 42 horas',
    '{"divisor": 210}', 'vigente', '2026-12-16', '2027-12-15', 'Decreto nº 13.173/2026 (conferir texto)'),
  ('DIVISOR_200', 1, 'Divisor do valor da hora na fase de 40 horas',
    '{"divisor": 200}', 'vigente', '2027-12-16', null, 'Decreto nº 13.173/2026 (conferir texto)'),
  ('COMPENSATORIO_CCT', 1, 'Regime compensatório diferente da 5x2 apenas por convenção ou acordo coletivo',
    '{"exige": "convencao_ou_acordo"}', 'vigente', null, null, 'EC 141/2026'),
  ('ALTO_SALARIO_NEGOCIADO', 1, 'Diploma superior com remuneração acima do limite: jornada negociável',
    '{"limite_remuneracao": 21188.87}', 'vigente', null, null, 'Imprensa (conferir redação final)'),
  ('DIARIO_8H24_SEM_ACORDO', 1, 'Distribuição de 42h com 8h24 diárias sem acordo (liminar)',
    '{"horas_diarias": 8.4}', 'liminar', '2026-12-16', '2027-12-15', 'Decisão liminar, ministro Flávio Dino (controversa)'),
  ('REGIME_12X36', 1, 'Escala 12x36: readequação ou negociação',
    '{"ate": "2027-12-16"}', 'pendente', null, '2027-12-16', 'Imprensa; pendente de regulamentação'),
  ('MEI_ME_EPP_TRANSICAO', 1, 'Medidas transitórias para MEI, ME e EPP',
    '{}', 'pendente', null, null, 'EC 141/2026, art. 5º (depende de lei complementar)'),
  ('PRAZOS_NEGOCIACAO_90_180', 1, 'Prazos de renegociação e regulamentação (não verificados)',
    '{}', 'nao_verificada', null, null, 'Não verificado em fonte oficial');

-- ---------------------------------------------------------------
-- Row Level Security: cada usuário só vê as empresas em que é membro
-- ---------------------------------------------------------------
alter table empresas        enable row level security;
alter table empresa_membros enable row level security;
alter table setores         enable row level security;
alter table funcionarios    enable row level security;
alter table escalas         enable row level security;
alter table escala_itens    enable row level security;
alter table regras          enable row level security;

-- função auxiliar: empresas do usuário logado
create or replace function minhas_empresas()
returns setof uuid
language sql stable security definer set search_path = public
as $$
  select empresa_id from empresa_membros where user_id = auth.uid();
$$;

create policy "membros veem sua empresa" on empresas
  for select using (id in (select minhas_empresas()));

create policy "membros veem seus vínculos" on empresa_membros
  for select using (user_id = auth.uid());

create policy "acesso por empresa: setores" on setores
  for all using (empresa_id in (select minhas_empresas()))
  with check (empresa_id in (select minhas_empresas()));

create policy "acesso por empresa: funcionarios" on funcionarios
  for all using (empresa_id in (select minhas_empresas()))
  with check (empresa_id in (select minhas_empresas()));

create policy "acesso por empresa: escalas" on escalas
  for all using (empresa_id in (select minhas_empresas()))
  with check (empresa_id in (select minhas_empresas()));

create policy "acesso por escala: itens" on escala_itens
  for all using (escala_id in (select id from escalas where empresa_id in (select minhas_empresas())))
  with check (escala_id in (select id from escalas where empresa_id in (select minhas_empresas())));

-- regras são globais e somente leitura para usuários autenticados
create policy "regras leitura autenticada" on regras
  for select to authenticated using (true);
