-- 0019: a coordenadora (gerente) também opera como atendente — cadastra
-- chamados, agenda, abre e edita OS — porque cobre as faltas das atendentes.
-- Continua sem financeiro e sem configurações.
create or replace function public.pode_operar()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select papel in ('master', 'atendente', 'coordenador') from public.profiles where id = auth.uid() and ativo), false)
$$;
