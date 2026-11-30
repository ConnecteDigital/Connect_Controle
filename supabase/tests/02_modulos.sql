-- Papéis por função, orçamentos, financeiro e comissões (depois de 01_regras).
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
    ('00000000-0000-0000-0000-0000000000f1', 'fin@x', jsonb_build_object('empresa_id', v_emp, 'nome', 'Financeiro', 'papel', 'financeiro')),
    ('00000000-0000-0000-0000-0000000000c1', 'ver@x', jsonb_build_object('empresa_id', v_emp, 'nome', 'Dono', 'papel', 'visualizador')),
    ('00000000-0000-0000-0000-0000000000e1', 'esq@x', jsonb_build_object('empresa_id', v_emp, 'nome', 'Esquisito', 'papel', 'hacker'));
end $$;
select pg_temp.check((select papel from public.profiles where nome = 'Esquisito') = 'atendente', 'papel desconhecido vira atendente');
select pg_temp.check((select count(*) from public.categorias_financeiras) >= 13, 'categorias financeiras criadas');

-- ---------- visualizador: só lê ------------------------------------------------
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
do $$
begin
  perform pg_temp.check((select count(*) from public.chamados) > 0, 'visualizador lê chamados');
  perform pg_temp.check((select count(*) from public.resumo_pracas('2026-11-01', '2026-11-30')) > 0, 'visualizador vê o painel');
  begin
    perform public.criar_chamado(jsonb_build_object('praca_id', (select id from public.pracas where nome = 'Cuiabá'),
      'marca_id', (select id from public.marcas where nome_curto = 'SOS'), 'telefone', '65911112222'));
    raise exception 'FALHOU: visualizador criou chamado';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.lancamentos (empresa_id, tipo, descricao, valor) values (public.minha_empresa(), 'saida', 'x', 1);
    raise exception 'FALHOU: visualizador lançou despesa';
  exception when insufficient_privilege then null;
  end;
end $$;

-- ---------- atendente: orçamento sim, financeiro não ----------------------------
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
do $$
declare o public.orcamentos; v_ch uuid;
begin
  perform pg_temp.check((select count(*) from public.lancamentos) = 0, 'atendente não vê lançamentos');
  insert into public.orcamentos (empresa_id, praca_id, marca_id, nome_contato, telefone, itens, desconto)
  values (public.minha_empresa(), (select id from public.pracas where nome = 'Rio de Janeiro'), (select id from public.marcas where nome_curto = 'SOS'),
    'Cliente Orçamento', '21977776666',
    '[{"descricao":"Desobstrução por metro","quantidade":10,"unidade":"M","valor_unitario":120},{"descricao":"Visita","quantidade":1,"valor_unitario":80}]', 30)
  returning * into o;
  perform pg_temp.check(o.numero = 'ORC-000001' and o.subtotal = 1280 and o.total = 1250, 'orçamento: número e totais');
  update public.orcamentos set status = 'enviado' where id = o.id;
  perform pg_temp.check((select enviado_em is not null from public.orcamentos where id = o.id), 'orçamento: data de envio');
  v_ch := public.aprovar_orcamento(o.id);
  perform pg_temp.check((select status = 'aprovado' and chamado_id = v_ch and decidido_em is not null from public.orcamentos where id = o.id), 'orçamento aprovado e ligado');
  perform pg_temp.check((select valor_orcamento = 1250 and status = 'chamado' from public.chamados where id = v_ch), 'aprovar cria chamado com o valor');
  begin
    perform public.pagar_comissoes((select id from public.tecnicos where nome = 'Ricardo'), array[(select id from public.ordens_servico limit 1)]);
    raise exception 'FALHOU: atendente pagou comissão';
  exception when insufficient_privilege then null;
  end;
end $$;

-- ---------- financeiro: lança, paga comissão, não cria chamado -----------------
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
do $$
declare
  v_tec uuid := (select id from public.tecnicos where nome = 'Ricardo');
  v_os uuid := (select id from public.ordens_servico where tecnico_id = (select id from public.tecnicos where nome = 'Ricardo') limit 1);
  r record; v_l uuid;
begin
  insert into public.lancamentos (empresa_id, tipo, categoria_id, descricao, valor, vencimento, status)
  values (public.minha_empresa(), 'saida', (select id from public.categorias_financeiras where nome = 'Combustível'), 'Gasolina', 150, '2026-11-10', 'pago');
  insert into public.lancamentos (empresa_id, tipo, descricao, valor, vencimento) values (public.minha_empresa(), 'saida', 'Aluguel nov', 2000, '2026-11-30');
  perform pg_temp.check((select pago_em from public.lancamentos where descricao = 'Gasolina') is not null, 'pago ganha data de pagamento');

  -- OS do teste 01 (Rio, R$ 250, comissão 10% = 25, já marcada paga pelo master) → reabre para testar
  reset role;
  update public.ordens_servico set comissao_paga = false, comissao_paga_em = null where id = v_os;
  perform pg_temp.como('00000000-0000-0000-0000-0000000000f1');

  select * into r from public.comissoes('2026-11-01', '2026-11-30') where tecnico_id = v_tec;
  perform pg_temp.check(r.comissao = 25 and r.a_pagar = 25, 'comissões: a pagar');
  v_l := public.pagar_comissoes(v_tec, array[v_os], '2026-11-30');
  perform pg_temp.check((select valor = 25 and status = 'pago' and tipo = 'saida' from public.lancamentos where id = v_l), 'pagar comissão lança saída');
  perform pg_temp.check((select comissao_paga from public.ordens_servico where id = v_os), 'OS marcada como comissão paga');
  begin
    perform public.pagar_comissoes(v_tec, array[v_os]);
    raise exception 'FALHOU: pagou duas vezes';
  exception when raise_exception then null;
  end;

  select * into r from public.resumo_financeiro('2026-11-01', '2026-11-30');
  perform pg_temp.check(r.receita_os = 250 and r.recebido_os = 100, 'financeiro: receita das OS');
  perform pg_temp.check(r.saidas_pagas = 175 and r.saidas_pendentes = 2000, 'financeiro: saídas pagas/pendentes');
  perform pg_temp.check(r.receita_terceirizado = 400, 'financeiro: terceirizado');
  perform pg_temp.check(r.saldo = 100 + 400 - 175, 'financeiro: saldo');

  update public.ordens_servico set pagamentos = '[{"metodo":"pix","valor":250}]' where id = v_os;
  perform pg_temp.check((select status_pagamento from public.ordens_servico where id = v_os) = 'pago', 'financeiro dá baixa no pagamento da OS');

  begin
    perform public.criar_chamado(jsonb_build_object('praca_id', (select id from public.pracas where nome = 'Cuiabá'),
      'marca_id', (select id from public.marcas where nome_curto = 'SOS'), 'telefone', '65933334444'));
    raise exception 'FALHOU: financeiro criou chamado';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;

-- ---------- folha mensal dos técnicos (0008) -----------------------------------
reset role;
do $$
declare v_emp uuid := (select id from public.empresas where slug = 'sos-desentupidora');
begin
  -- garante a regra padrão mesmo que o seed rode depois
  update public.empresas set config = config || '{"folha":{"salario_fixo":2200,"va":800,"faixas":[{"a_partir":0,"percentual":10,"va":false},{"a_partir":80000,"percentual":13,"va":true},{"a_partir":100000,"percentual":15,"va":true}]}}'::jsonb where id = v_emp;
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
do $$
declare r record; v_tec uuid; v_mes date := date_trunc('month', (now() at time zone 'America/Sao_Paulo'))::date;
begin
  select f.* into r from public.folha_tecnicos(v_mes) f where f.os_qtd > 0 limit 1;
  if r.tecnico_id is not null then
    perform pg_temp.check(r.percentual = 10 and r.va = 0, 'abaixo de 80 mil: 10% sem V.A.');
    perform pg_temp.check(r.total = 2200 + round(r.fichas * 0.10, 2), 'total = fixo + 10%');
    perform public.pagar_folha(r.tecnico_id, v_mes);
    perform pg_temp.check((select count(*) from public.folhas_tecnicos where tecnico_id = r.tecnico_id) = 1, 'folha paga gravada');
    perform pg_temp.check(exists (select 1 from public.lancamentos where tecnico_id = r.tecnico_id and valor = r.total), 'saída lançada no financeiro');
    perform public.desfazer_folha(r.tecnico_id, v_mes);
    perform pg_temp.check(not exists (select 1 from public.folhas_tecnicos where tecnico_id = r.tecnico_id), 'folha desfeita');
  end if;
end $$;
reset role;
