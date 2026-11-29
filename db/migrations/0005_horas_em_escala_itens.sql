-- Folga Certa: migração 0005
-- O motor de escalas calcula horas por dia (ex.: 8, 8.4 ou 0 em folga).
-- A coluna não existia em escala_itens; esta migração a adiciona.

alter table escala_itens
  add column if not exists horas numeric(4, 2) not null default 0
  check (horas >= 0 and horas <= 24);
