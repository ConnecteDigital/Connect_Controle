-- OS virtual (0010): link público com token, leitura e assinatura pelo anon.
create or replace function pg_temp.como(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_uid::text, ''), false);
  execute 'set role authenticated';
end $$;
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(cond, false) then raise exception 'FALHOU: %', msg; end if;
end $$;

-- prepara: uma OS com cabeçalho do site preenchido; o token vai para uma
-- tabela temporária que o anon consegue ler (só para o teste)
reset role;
create temp table t_os as
select o.id, o.token_publico, o.chamado_id, o.numero
  from public.ordens_servico o
  join public.chamados c on c.id = o.chamado_id and c.excluido_em is null
 order by o.created_at limit 1;
grant select on t_os to anon, authenticated;

do $$
declare r record;
begin
  select * into r from t_os;
  perform pg_temp.check(r.id is not null, 'existe OS para testar (01_regras cria)');
  perform pg_temp.check(r.token_publico is not null, 'OS ganha token público');
  update public.sites s set dados_os = jsonb_build_object('razao', 'Desentupidora Teste Ltda', 'cnpj', '00.000.000/0001-00', 'endereco', 'Rua Teste, 1')
    from public.chamados c where c.id = r.chamado_id and s.praca_id = c.praca_id and s.marca_id = c.marca_id;
  update public.ordens_servico set equipe = 'Roger, Lucas', dados_pagamento = 'PAGAMENTO VIA PIX' where id = r.id;
end $$;

-- ---------- anon lê com o token certo; token errado = null --------------
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$
declare
  v_tok uuid := (select token_publico from t_os);
  d jsonb;
begin
  d := public.os_publica(v_tok);
  perform pg_temp.check(d is not null, 'anon lê a OS com o token');
  perform pg_temp.check(d ->> 'numero' = (select numero from t_os), 'número da OS');
  perform pg_temp.check(d -> 'cabecalho' ->> 'razao' = 'Desentupidora Teste Ltda', 'cabeçalho vem do site');
  perform pg_temp.check(d -> 'cabecalho' ->> 'cnpj' = '00.000.000/0001-00', 'CNPJ do cabeçalho');
  perform pg_temp.check(d -> 'cabecalho' ->> 'marca' is not null, 'nome da marca');
  perform pg_temp.check(d -> 'responsavel' ->> 'equipe' = 'Roger, Lucas', 'equipe');
  perform pg_temp.check(d -> 'responsavel' ->> 'tecnico' = 'Ricardo', 'técnico responsável');
  perform pg_temp.check(jsonb_array_length(d -> 'itens') >= 1, 'itens da OS');
  perform pg_temp.check(d ->> 'dados_pagamento' = 'PAGAMENTO VIA PIX', 'dados de pagamento');
  perform pg_temp.check(not (d ->> 'assinada')::boolean and d -> 'assinatura' = 'null'::jsonb, 'ainda não assinada, sem PNG');
  perform pg_temp.check(d -> 'cliente' ->> 'nome' is not null, 'nome do cliente');
  perform pg_temp.check(not (d ? 'observacoes') and not (d ? 'comissao_valor'), 'não expõe observações internas nem comissão');

  perform pg_temp.check(public.os_publica(gen_random_uuid()) is null, 'token errado → null');
  perform pg_temp.check(public.os_publica(null) is null, 'token nulo → null');
end $$;

-- ---------- anon não lê tabelas diretamente --------------------------------
do $$
declare
  t text;
  n int;
begin
  foreach t in array array['ordens_servico', 'os_itens', 'chamados', 'clientes', 'sites', 'chamado_historico', 'tecnicos', 'empresas', 'profiles'] loop
    begin
      execute format('select count(*) from public.%I', t) into n;
      perform pg_temp.check(n = 0, 'anon não enxerga linhas de ' || t);
    exception when insufficient_privilege then null;
    end;
  end loop;
  -- nem funções internas
  begin
    perform public.minha_empresa();
    raise exception 'FALHOU: anon executou minha_empresa()';
  exception when insufficient_privilege then null;
  end;
end $$;

-- ---------- assinatura: validações, uma vez só -------------------------------
do $$
declare
  v_tok uuid := (select token_publico from t_os);
  v_png text := 'data:image/png;base64,' || repeat('iVBORw0KGgo', 40);
  r jsonb;
  d jsonb;
begin
  -- token errado
  begin
    perform public.assinar_os(gen_random_uuid(), 'Fulano de Tal', null, v_png);
    raise exception 'FALHOU: assinou com token errado';
  exception when no_data_found then null;
  end;
  -- png inválido
  begin
    perform public.assinar_os(v_tok, 'Fulano de Tal', null, 'data:image/jpeg;base64,AAAA');
    raise exception 'FALHOU: aceitou imagem que não é PNG';
  exception when invalid_parameter_value then null;
  end;
  -- png grande demais
  begin
    perform public.assinar_os(v_tok, 'Fulano de Tal', null, 'data:image/png;base64,' || repeat('A', 420000));
    raise exception 'FALHOU: aceitou PNG gigante';
  exception when invalid_parameter_value then null;
  end;
  -- sem nome
  begin
    perform public.assinar_os(v_tok, '  ', null, v_png);
    raise exception 'FALHOU: aceitou sem nome';
  exception when invalid_parameter_value then null;
  end;

  r := public.assinar_os(v_tok, '  Fulano   de Tal ', '123.456.789-00', v_png);
  perform pg_temp.check((r ->> 'ok')::boolean, 'assina a OS');

  d := public.os_publica(v_tok);
  perform pg_temp.check((d ->> 'assinada')::boolean, 'OS aparece assinada');
  perform pg_temp.check(d -> 'assinatura' ->> 'assinado_nome' = 'Fulano de Tal', 'nome limpo gravado');
  perform pg_temp.check(d -> 'assinatura' ->> 'png' = v_png, 'PNG volta depois de assinada');
  perform pg_temp.check(d -> 'assinatura' ->> 'assinado_documento' = '123.456.789-00', 'documento gravado');

  begin
    perform public.assinar_os(v_tok, 'Outra Pessoa', null, v_png);
    raise exception 'FALHOU: assinou duas vezes';
  exception when unique_violation then null;
  end;
end $$;

-- ---------- histórico e proteção da assinatura ------------------------------
reset role;
do $$
declare r record;
begin
  select * into r from t_os;
  perform pg_temp.check(exists (select 1 from public.chamado_historico
    where chamado_id = r.chamado_id and acao = 'os' and para = 'assinada' and de = r.numero and usuario_nome = 'Fulano de Tal'), 'histórico registra a assinatura');
  perform pg_temp.check((select assinado_nome from public.ordens_servico where id = r.id) = 'Fulano de Tal', 'segunda tentativa não trocou o nome');
end $$;

-- usuário logado não apaga nem forja a assinatura pelo update comum
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
do $$
declare r record;
begin
  select * into r from t_os;
  update public.ordens_servico set assinado_em = null, assinado_nome = 'Forjado', assinatura_png = null, token_publico = gen_random_uuid()
   where id = r.id;
  perform pg_temp.check((select assinado_nome from public.ordens_servico where id = r.id) = 'Fulano de Tal', 'update comum não mexe na assinatura');
  perform pg_temp.check((select token_publico from public.ordens_servico where id = r.id) = r.token_publico, 'update comum não troca o token');
  perform pg_temp.check(public.os_publica(r.token_publico) is not null, 'logado também lê pelo token');
end $$;
reset role;
