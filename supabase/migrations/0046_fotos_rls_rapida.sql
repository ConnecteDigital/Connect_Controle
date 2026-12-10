-- 0046: a regra das fotos comparava c.id::text com a pasta, o que não usa o
-- índice: cada foto listada varria os 20 mil chamados (com a RLS deles).
-- Agora compara uuid com uuid (pasta que não é uuid não casa com nada).
create or replace function public._uuid_ou_nulo(t text)
returns uuid language sql immutable parallel safe as $$
  select case when t ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then t::uuid end
$$;

drop policy if exists os_fotos_select on storage.objects;
create policy os_fotos_select on storage.objects for select to authenticated
  using (bucket_id = 'os-fotos' and (storage.foldername(name))[1] = (select public.minha_empresa())::text
         and exists (select 1 from public.chamados c where c.id = public._uuid_ou_nulo((storage.foldername(name))[2])));

drop policy if exists os_fotos_insert on storage.objects;
create policy os_fotos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'os-fotos' and (storage.foldername(name))[1] = (select public.minha_empresa())::text
              and (select public.pode_operar() or public.pode_financeiro())
              and exists (select 1 from public.chamados c where c.id = public._uuid_ou_nulo((storage.foldername(name))[2])));

drop policy if exists os_fotos_delete on storage.objects;
create policy os_fotos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'os-fotos' and (storage.foldername(name))[1] = (select public.minha_empresa())::text
         and (select public.pode_operar())
         and exists (select 1 from public.chamados c where c.id = public._uuid_ou_nulo((storage.foldername(name))[2])));
