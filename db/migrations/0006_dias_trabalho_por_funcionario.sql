-- Folga Certa: migração 0006
-- Dias de trabalho por semana, configurados por funcionário.
-- Padrão 5 (escala 5x2). Máximo 5, porque a lei garante 2 descansos semanais.
-- Quem trabalha menos dias tem mais folgas: folgas = 7 - dias_trabalho_semana.

alter table funcionarios
  add column if not exists dias_trabalho_semana int not null default 5
  check (dias_trabalho_semana between 1 and 5);
