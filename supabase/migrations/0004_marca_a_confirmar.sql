-- Chamados importados sem marca definida (ex.: OS do sistema antigo que não
-- estavam na planilha). Aparecem nas duas marcas da praça até a atendente
-- dizer se foi SOS ou Rápido.
alter table public.chamados add column if not exists marca_a_confirmar boolean not null default false;
create index if not exists chamados_marca_a_confirmar on public.chamados (praca_id) where marca_a_confirmar and excluido_em is null;
