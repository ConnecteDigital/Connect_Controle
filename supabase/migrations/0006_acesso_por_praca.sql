-- Atendente fixa: só vê e lança nas praças dela (as duas marcas).
-- pracas_permitidas null = todas (master, coordenadora, financeiro, plantonista).
alter table public.profiles add column if not exists pracas_permitidas uuid[];

create or replace function public.praca_liberada(p_praca uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select pr.pracas_permitidas is null or p_praca = any(pr.pracas_permitidas)
                   from public.profiles pr where pr.id = auth.uid()), false)
$$;
revoke all on function public.praca_liberada(uuid) from public, anon;
grant execute on function public.praca_liberada(uuid) to authenticated;

-- políticas restritivas: somam (AND) às que já existem
drop policy if exists chamados_praca on public.chamados;
create policy chamados_praca on public.chamados as restrictive for all to authenticated
  using (public.praca_liberada(praca_id)) with check (public.praca_liberada(praca_id));

drop policy if exists orcamentos_praca on public.orcamentos;
create policy orcamentos_praca on public.orcamentos as restrictive for all to authenticated
  using (public.praca_liberada(praca_id)) with check (public.praca_liberada(praca_id));

drop policy if exists ordens_servico_praca on public.ordens_servico;
create policy ordens_servico_praca on public.ordens_servico as restrictive for all to authenticated
  using (exists (select 1 from public.chamados c where c.id = chamado_id and public.praca_liberada(c.praca_id)))
  with check (exists (select 1 from public.chamados c where c.id = chamado_id and public.praca_liberada(c.praca_id)));

drop policy if exists chamado_historico_praca on public.chamado_historico;
create policy chamado_historico_praca on public.chamado_historico as restrictive for select to authenticated
  using (exists (select 1 from public.chamados c where c.id = chamado_id and public.praca_liberada(c.praca_id)));

-- só o master define as praças de alguém
create or replace function public._profiles_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.sou_gestor() then
    new.papel := old.papel;
    new.ativo := old.ativo;
    new.empresa_id := old.empresa_id;
    new.pracas_permitidas := old.pracas_permitidas;
  end if;
  return new;
end $$;
