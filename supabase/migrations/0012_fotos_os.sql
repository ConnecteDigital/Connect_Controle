-- Fotos do serviço (foto do técnico, comprovante do cartão...) no Storage.
-- Caminho: <empresa_id>/<chamado_id>/<arquivo>. Bucket privado; quem vê é
-- quem é da empresa e pode ver o chamado (praça liberada).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('os-fotos', 'os-fotos', false, 8388608, array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

drop policy if exists os_fotos_select on storage.objects;
create policy os_fotos_select on storage.objects for select to authenticated
  using (bucket_id = 'os-fotos' and (storage.foldername(name))[1] = (select public.minha_empresa())::text
         and exists (select 1 from public.chamados c where c.id::text = (storage.foldername(name))[2]));

drop policy if exists os_fotos_insert on storage.objects;
create policy os_fotos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'os-fotos' and (storage.foldername(name))[1] = (select public.minha_empresa())::text
              and (select public.pode_operar() or public.pode_financeiro())
              and exists (select 1 from public.chamados c where c.id::text = (storage.foldername(name))[2]));

drop policy if exists os_fotos_delete on storage.objects;
create policy os_fotos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'os-fotos' and (storage.foldername(name))[1] = (select public.minha_empresa())::text
         and (select public.pode_operar())
         and exists (select 1 from public.chamados c where c.id::text = (storage.foldername(name))[2]));
