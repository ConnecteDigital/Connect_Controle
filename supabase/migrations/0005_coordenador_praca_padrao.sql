-- Coordenadora: vê a operação de todas as bases (chamados, agenda, OS,
-- painel, relatórios), mas não cria nem altera nada. Leitura já é aberta
-- para a empresa toda; as escritas dependem de pode_operar()/pode_financeiro(),
-- que não incluem esse papel.
alter table public.profiles drop constraint if exists profiles_papel_check;
alter table public.profiles
  add constraint profiles_papel_check check (papel in ('master', 'atendente', 'financeiro', 'visualizador', 'coordenador'));

-- Praça em que a atendente cai ao entrar (pode trocar a qualquer hora)
alter table public.profiles add column if not exists praca_padrao_id uuid references public.pracas(id) on delete set null;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.raw_user_meta_data ? 'empresa_id' then
    insert into public.profiles (id, empresa_id, nome, papel)
    values (
      new.id,
      (new.raw_user_meta_data ->> 'empresa_id')::uuid,
      coalesce(new.raw_user_meta_data ->> 'nome', split_part(new.email, '@', 1)),
      case when new.raw_user_meta_data ->> 'papel' in ('master', 'atendente', 'financeiro', 'visualizador', 'coordenador')
           then new.raw_user_meta_data ->> 'papel' else 'atendente' end
    )
    on conflict (id) do nothing;
  end if;
  return new;
end $$;

-- vincular_usuario (0003) passa a aceitar o papel novo
create or replace function public.vincular_usuario(p_email text, p_nome text, p_papel text default 'atendente')
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_empresa uuid := public.minha_empresa();
begin
  if not public.sou_gestor() then
    raise exception 'Só o master adiciona usuários.' using errcode = '42501';
  end if;
  if p_papel not in ('master', 'atendente', 'financeiro', 'visualizador', 'coordenador') then
    raise exception 'Papel inválido.' using errcode = '22023';
  end if;
  select id into v_id from auth.users where lower(email) = lower(trim(p_email));
  if v_id is null then
    raise exception 'Nenhum usuário com esse e-mail no Supabase. Crie primeiro em Authentication → Users.' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.profiles where id = v_id and empresa_id <> v_empresa) then
    raise exception 'Esse usuário pertence a outra empresa.' using errcode = '42501';
  end if;
  insert into public.profiles (id, empresa_id, nome, papel, ativo)
  values (v_id, v_empresa, coalesce(nullif(trim(p_nome), ''), split_part(p_email, '@', 1)), p_papel, true)
  on conflict (id) do update set nome = excluded.nome, papel = excluded.papel, ativo = true;
  return v_id;
end $$;
revoke all on function public.vincular_usuario(text, text, text) from public, anon;
grant execute on function public.vincular_usuario(text, text, text) to authenticated;
