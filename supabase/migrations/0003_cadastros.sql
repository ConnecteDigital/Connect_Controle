-- =====================================================================
-- Connect Controle — 0003: apoio às telas de Clientes e Configurações.
-- Idempotente. Rodar depois da 0002. O app funciona sem ela (com menos
-- recursos): sem e-mail na lista de usuários, sem "vincular usuário" e
-- com a lista de clientes calculada no servidor do app.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Clientes: lista com nº de chamados e último contato
-- ---------------------------------------------------------------------
-- p_filtro: 'todos' | 'negativados' | 'recorrentes' (2+ chamados)
-- Busca igual a buscar_clientes (nome sem acento, telefone) + bairro.
create or replace function public.listar_clientes(
  p_q text default null,
  p_filtro text default 'todos',
  p_limite int default 100,
  p_offset int default 0
)
returns table (
  id uuid, nome text, telefone text, telefone2 text, email text, cpf_cnpj text,
  cep text, logradouro text, numero text, complemento text, bairro text, cidade text, uf text, referencia text,
  negativado boolean, motivo_negativo text, observacoes text, created_at timestamptz,
  chamados_qtd bigint, ultimo_contato date
)
language sql stable security invoker set search_path = public as $$
  with base as (
    select c.*,
      (select count(*) from public.chamados ch where ch.cliente_id = c.id and ch.excluido_em is null) as qtd,
      (select max(ch.data_contato) from public.chamados ch where ch.cliente_id = c.id and ch.excluido_em is null) as ultimo
    from public.clientes c
    where c.empresa_id = public.minha_empresa()
      and (coalesce(trim(p_q), '') = ''
        or public.normaliza_texto(c.nome) like '%' || public.normaliza_texto(p_q) || '%'
        or public.normaliza_texto(c.bairro) like '%' || public.normaliza_texto(p_q) || '%'
        or (length(public.normaliza_telefone(p_q)) >= 4 and c.telefone_norm like '%' || public.normaliza_telefone(p_q) || '%'))
      and (p_filtro is distinct from 'negativados' or c.negativado)
  )
  select b.id, b.nome, b.telefone, b.telefone2, b.email, b.cpf_cnpj,
    b.cep, b.logradouro, b.numero, b.complemento, b.bairro, b.cidade, b.uf, b.referencia,
    b.negativado, b.motivo_negativo, b.observacoes, b.created_at, b.qtd, b.ultimo
  from base b
  where p_filtro is distinct from 'recorrentes' or b.qtd >= 2
  order by b.ultimo desc nulls last, b.created_at desc
  limit greatest(1, least(p_limite, 300)) offset greatest(0, p_offset)
$$;

-- contagens dos chips (Todos / Negativados / Recorrentes)
create or replace function public.contar_clientes()
returns table (todos bigint, negativados bigint, recorrentes bigint)
language sql stable security invoker set search_path = public as $$
  select
    (select count(*) from public.clientes where empresa_id = public.minha_empresa()),
    (select count(*) from public.clientes where empresa_id = public.minha_empresa() and negativado),
    (select count(*) from (
      select ch.cliente_id from public.chamados ch
      where ch.empresa_id = public.minha_empresa() and ch.cliente_id is not null and ch.excluido_em is null
      group by ch.cliente_id having count(*) >= 2) r)
$$;

-- ---------------------------------------------------------------------
-- Usuários (só master): e-mail e último acesso vêm de auth.users
-- ---------------------------------------------------------------------
create or replace function public.usuarios_da_empresa()
returns table (id uuid, nome text, papel text, ativo boolean, email text, ultimo_acesso timestamptz, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.sou_gestor() then
    raise exception 'Só o master vê os usuários.' using errcode = '42501';
  end if;
  return query
    select p.id, p.nome, p.papel, p.ativo, u.email::text, u.last_sign_in_at, p.created_at
    from public.profiles p
    left join auth.users u on u.id = p.id
    where p.empresa_id = public.minha_empresa()
    order by p.ativo desc, p.nome;
end $$;

revoke all on function public.usuarios_da_empresa() from public, anon;
grant execute on function public.usuarios_da_empresa() to authenticated;

-- Vincula à empresa um usuário criado no painel do Supabase
-- (Authentication → Add user não deixa informar metadata, então o
-- trigger handle_new_user não cria o perfil sozinho).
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
  if p_papel not in ('master', 'atendente', 'financeiro', 'visualizador') then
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
