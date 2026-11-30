-- Desempenho das regras de acesso (RLS): as funções sem argumento
-- (minha_empresa, sou_gestor, pode_operar...) passam a rodar UMA vez por
-- consulta (initplan, via "(select f())") em vez de uma vez por linha.
-- A trava por praça (0006) usa a lista de praças calculada uma vez.

create or replace function public.minhas_pracas()
returns uuid[] language sql stable security definer set search_path = public as $$
  select pracas_permitidas from public.profiles where id = auth.uid()
$$;
create or replace function public.acesso_total()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select pracas_permitidas is null from public.profiles where id = auth.uid()), false)
$$;
revoke all on function public.minhas_pracas() from public, anon;
revoke all on function public.acesso_total() from public, anon;
grant execute on function public.minhas_pracas() to authenticated;
grant execute on function public.acesso_total() to authenticated;

drop policy if exists chamados_praca on public.chamados;
create policy chamados_praca on public.chamados as restrictive for all to authenticated
  using ((select public.acesso_total()) or praca_id = any (coalesce((select public.minhas_pracas()), '{}'::uuid[])))
  with check ((select public.acesso_total()) or praca_id = any (coalesce((select public.minhas_pracas()), '{}'::uuid[])));

drop policy if exists orcamentos_praca on public.orcamentos;
create policy orcamentos_praca on public.orcamentos as restrictive for all to authenticated
  using ((select public.acesso_total()) or praca_id = any (coalesce((select public.minhas_pracas()), '{}'::uuid[])))
  with check ((select public.acesso_total()) or praca_id = any (coalesce((select public.minhas_pracas()), '{}'::uuid[])));

drop policy if exists ordens_servico_praca on public.ordens_servico;
create policy ordens_servico_praca on public.ordens_servico as restrictive for all to authenticated
  using ((select public.acesso_total()) or exists (select 1 from public.chamados c where c.id = chamado_id and c.praca_id = any (coalesce((select public.minhas_pracas()), '{}'::uuid[]))))
  with check ((select public.acesso_total()) or exists (select 1 from public.chamados c where c.id = chamado_id and c.praca_id = any (coalesce((select public.minhas_pracas()), '{}'::uuid[]))));

drop policy if exists chamado_historico_praca on public.chamado_historico;
create policy chamado_historico_praca on public.chamado_historico as restrictive for select to authenticated
  using ((select public.acesso_total()) or exists (select 1 from public.chamados c where c.id = chamado_id and c.praca_id = any (coalesce((select public.minhas_pracas()), '{}'::uuid[]))));

-- Reescreve as demais políticas do schema public trocando f() por (select f())
do $$
declare
  r record;
  v_qual text;
  v_check text;
  v_sql text;
begin
  for r in select schemaname, tablename, policyname, qual, with_check from pg_policies where schemaname = 'public' loop
    v_qual := r.qual;
    v_check := r.with_check;
    if v_qual is not null then
      v_qual := regexp_replace(v_qual, '(?<!select )\m(minha_empresa|sou_gestor|pode_operar|pode_financeiro|meu_papel)\(\)', '(select public.\1())', 'g');
    end if;
    if v_check is not null then
      v_check := regexp_replace(v_check, '(?<!select )\m(minha_empresa|sou_gestor|pode_operar|pode_financeiro|meu_papel)\(\)', '(select public.\1())', 'g');
    end if;
    if v_qual is distinct from r.qual or v_check is distinct from r.with_check then
      v_sql := format('alter policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
      if v_qual is not null then v_sql := v_sql || ' using (' || v_qual || ')'; end if;
      if v_check is not null then v_sql := v_sql || ' with check (' || v_check || ')'; end if;
      execute v_sql;
    end if;
  end loop;
end $$;
