-- Liga um usuário já criado no Supabase (Authentication → Users → Add user,
-- marcando "Auto Confirm User") à empresa, com nome e papel.
-- Papéis: 'atendente' | 'gestor' | 'admin'
-- Troque o e-mail, o nome e o papel e rode no SQL Editor.

insert into public.profiles (id, empresa_id, nome, papel)
select u.id,
       (select id from public.empresas where slug = 'sos-desentupidora'),
       'Ana Julia',          -- nome que aparece no sistema e nos rankings
       'atendente'           -- papel
from auth.users u
where u.email = 'ana.julia@exemplo.com'
on conflict (id) do update
  set nome = excluded.nome, papel = excluded.papel, ativo = true;

-- Desativar alguém (sem apagar o histórico):
-- update public.profiles set ativo = false where id = (select id from auth.users where email = '...');
