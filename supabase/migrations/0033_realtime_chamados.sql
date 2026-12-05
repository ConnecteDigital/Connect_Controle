-- Telas se atualizam sozinhas: o navegador escuta mudanças em chamados e OS
-- (cada um só recebe o que a RLS deixa ver).
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'chamados') then
    alter publication supabase_realtime add table public.chamados;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'ordens_servico') then
    alter publication supabase_realtime add table public.ordens_servico;
  end if;
end $$;
