-- Atendente fixa só vê e lança nas praças dela (0006).
create or replace function pg_temp.como(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_uid::text, ''), false);
  execute 'set role authenticated';
end $$;
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(cond, false) then raise exception 'FALHOU: %', msg; end if;
end $$;

reset role;
do $$
declare v_emp uuid := (select id from public.empresas where slug = 'sos-desentupidora');
begin
  insert into auth.users (id, email, raw_user_meta_data) values
    ('00000000-0000-0000-0000-0000000000a9', 'fixa@x', jsonb_build_object('empresa_id', v_emp, 'nome', 'Fixa Cuiabá', 'papel', 'atendente'));
  update public.profiles set pracas_permitidas = array[(select id from public.pracas where nome = 'Cuiabá')]
   where id = '00000000-0000-0000-0000-0000000000a9';
end $$;

select pg_temp.como('00000000-0000-0000-0000-0000000000a9');
do $$
declare
  v_cba uuid := (select id from public.pracas where nome = 'Cuiabá');
  v_rio uuid := (select id from public.pracas where nome = 'Rio de Janeiro');
  v_sos uuid := (select id from public.marcas where nome_curto = 'SOS');
  c public.chamados;
begin
  c := public.criar_chamado(jsonb_build_object('praca_id', v_cba, 'marca_id', v_sos, 'telefone', '65933334444', 'nome_contato', 'Fixa ok'));
  perform pg_temp.check(c.id is not null, 'fixa lança na praça dela');
  perform pg_temp.check(not exists (select 1 from public.chamados where praca_id <> v_cba), 'fixa não enxerga outras praças');
  begin
    perform public.criar_chamado(jsonb_build_object('praca_id', v_rio, 'marca_id', v_sos, 'telefone', '21933334444'));
    raise exception 'FALHOU: fixa lançou em outra praça';
  exception when insufficient_privilege then null;
  end;
  -- não consegue se liberar sozinha
  update public.profiles set pracas_permitidas = null where id = auth.uid();
  perform pg_temp.check((select pracas_permitidas from public.profiles where id = auth.uid()) is not null, 'fixa não muda as próprias praças');
end $$;
reset role;
