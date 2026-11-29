-- Testes de regras de negócio e permissões (rodados por scripts/db-test.sh).
-- Cada bloco falha com exception se a regra não se comportar como esperado.

-- ---------- preparação: usuários ---------------------------------------
create or replace function pg_temp.como(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_uid::text, ''), false);
  execute 'set role authenticated';
end $$;

create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(cond, false) then raise exception 'FALHOU: %', msg; end if;
end $$;

do $$
declare v_emp uuid := (select id from public.empresas where slug = 'sos-desentupidora');
begin
  insert into auth.users (id, email, raw_user_meta_data) values
    ('00000000-0000-0000-0000-00000000000a', 'gestor@x', jsonb_build_object('empresa_id', v_emp, 'nome', 'Gestor', 'papel', 'master')),
    ('00000000-0000-0000-0000-0000000000a1', 'ana@x', jsonb_build_object('empresa_id', v_emp, 'nome', 'Ana Julia')),
    ('00000000-0000-0000-0000-0000000000a2', 'emanuelly@x', jsonb_build_object('empresa_id', v_emp, 'nome', 'Emanuelly'));
  insert into public.tecnicos (empresa_id, praca_id, nome, percentual_comissao)
  values (v_emp, (select id from public.pracas where nome = 'Rio de Janeiro'), 'Ricardo', 10);

  -- outra empresa, para testar isolamento
  insert into public.empresas (nome, slug) values ('Outra', 'outra');
  insert into auth.users (id, email, raw_user_meta_data) values
    ('00000000-0000-0000-0000-0000000000b1', 'x@outra', jsonb_build_object('empresa_id', (select id from public.empresas where slug = 'outra'), 'nome', 'X'));
end $$;

-- ---------- seed ----------------------------------------------------------
select pg_temp.check((select count(*) from public.pracas) = 7, '7 praças');
select pg_temp.check((select count(*) from public.sites) = 13, '13 sites (interior SP só SOS)');
select pg_temp.check((select count(*) from public.profiles) = 4, 'profiles criados pelo trigger');
select pg_temp.check((select papel from public.profiles where nome = 'Ana Julia') = 'atendente', 'papel padrão atendente');

-- ---------- utilitários ---------------------------------------------------
select pg_temp.check(public.normaliza_telefone('+55 (21) 97171-1247') = '21971711247', 'normaliza telefone com DDI');
select pg_temp.check(public.normaliza_telefone('21971711247') = '21971711247', 'normaliza telefone limpo');
select pg_temp.check(public.normaliza_texto('  São   Cristóvão ') = 'SAO CRISTOVAO', 'normaliza texto');

-- ---------- atendente 1 cria chamado no Rio · SOS --------------------------
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');

do $$
declare
  c public.chamados;
  v_rio uuid := (select id from public.pracas where nome = 'Rio de Janeiro');
  v_sos uuid := (select id from public.marcas where nome_curto = 'SOS');
begin
  -- 2026-11-28 é sábado
  c := public.criar_chamado(jsonb_build_object(
    'praca_id', v_rio, 'marca_id', v_sos, 'nome_contato', 'Maria Souza',
    'telefone', '(21) 98888-7777', 'bairro', 'copacabana', 'cidade', 'Rio de Janeiro',
    'data_contato', '2026-11-28', 'hora_contato', '10:30', 'problema', 'Pia da cozinha'));
  perform pg_temp.check(c.numero = 'CH-000001', 'numeração CH-000001');
  perform pg_temp.check(c.turno = 'fim_de_semana', 'sábado = fim de semana');
  perform pg_temp.check((select nome from public.regioes where id = c.regiao_id) = 'Zona Sul', 'Copacabana → Zona Sul');
  perform pg_temp.check(c.cliente_id is not null, 'cliente criado');
  perform pg_temp.check(c.atendente_nome = 'Ana Julia', 'nome da atendente gravado');
  perform pg_temp.check(c.status = 'chamado', 'status inicial chamado');

  -- dia útil à noite / comercial / turno manual
  c := public.criar_chamado(jsonb_build_object('praca_id', v_rio, 'marca_id', v_sos,
    'telefone', '21 3333-4444', 'nome_contato', 'João', 'data_contato', '2026-11-26', 'hora_contato', '20:15', 'cidade', 'Duque de Caxias'));
  perform pg_temp.check(c.turno = 'noite', 'quinta 20h = noite');
  perform pg_temp.check((select nome from public.regioes where id = c.regiao_id) = 'Baixada', 'Duque de Caxias → Baixada (por cidade)');

  c := public.criar_chamado(jsonb_build_object('praca_id', v_rio, 'marca_id', v_sos,
    'telefone', '21 3333-5555', 'data_contato', '2026-11-26', 'hora_contato', '10:00'));
  perform pg_temp.check(c.turno = 'comercial', 'quinta 10h = comercial');
  perform pg_temp.check(c.cliente_id is not null and (select nome from public.clientes where id = c.cliente_id) like 'Cliente %', 'cliente sem nome usa o telefone');

  c := public.criar_chamado(jsonb_build_object('praca_id', v_rio, 'marca_id', v_sos,
    'telefone', '21 3333-6666', 'data_contato', '2026-11-26', 'hora_contato', '10:00', 'turno', 'noite'));
  perform pg_temp.check(c.turno = 'noite' and c.turno_manual, 'turno manual respeitado');

  -- agendado sem data é recusado
  begin
    perform public.criar_chamado(jsonb_build_object('praca_id', v_rio, 'marca_id', v_sos, 'telefone', '21999990000', 'status', 'agendado'));
    raise exception 'FALHOU: agendado sem data deveria falhar';
  exception when check_violation then null;
  end;

  -- marca que não existe na praça (Rápido no interior de SP) é recusada
  begin
    perform public.criar_chamado(jsonb_build_object(
      'praca_id', (select id from public.pracas where nome = 'Interior de SP'),
      'marca_id', (select id from public.marcas where nome_curto = 'Rápido'), 'telefone', '14999990000'));
    raise exception 'FALHOU: site inexistente deveria falhar';
  exception when foreign_key_violation then null;
  end;
end $$;

-- atendente não mexe em cadastro
do $$
declare n int;
begin
  begin
    insert into public.pracas (empresa_id, nome) values (public.minha_empresa(), 'Hackeada');
    raise exception 'FALHOU: atendente inseriu praça';
  exception when insufficient_privilege then null;
  end;
  update public.tecnicos set percentual_comissao = 99;
  get diagnostics n = row_count;
  perform pg_temp.check(n = 0, 'atendente não altera técnico');
  update public.profiles set papel = 'admin' where id = auth.uid();
  perform pg_temp.check((select papel from public.profiles where id = auth.uid()) = 'atendente', 'atendente não se promove');
end $$;

-- ---------- atendente 2 recebe o mesmo cliente pelo Rápido ----------------
select pg_temp.como('00000000-0000-0000-0000-0000000000a2');

do $$
declare
  c public.chamados;
  b jsonb;
  v_rio uuid := (select id from public.pracas where nome = 'Rio de Janeiro');
  v_rap uuid := (select id from public.marcas where nome_curto = 'Rápido');
  v_primeiro uuid := (select id from public.chamados where numero = 'CH-000001');
begin
  b := public.buscar_por_telefone('21988887777');
  perform pg_temp.check(b -> 'cliente' ->> 'nome' = 'Maria Souza', 'duplicado: acha o cliente pelo telefone');
  perform pg_temp.check(jsonb_array_length(b -> 'chamados') = 1, 'duplicado: mostra o chamado existente');
  perform pg_temp.check(b -> 'chamados' -> 0 ->> 'marca' = 'SOS', 'duplicado: diz que veio pela SOS');

  c := public.criar_chamado(jsonb_build_object('praca_id', v_rio, 'marca_id', v_rap,
    'telefone', '+55 21 98888-7777', 'nome_contato', 'Maria', 'bairro', 'Botafogo', 'cep', '22250-040'));
  perform pg_temp.check(c.cliente_id = (select cliente_id from public.chamados where id = v_primeiro), 'mesmo cliente reaproveitado');
  perform pg_temp.check((select cep from public.clientes where id = c.cliente_id) = '22250-040', 'cadastro do cliente completado');
  perform pg_temp.check(jsonb_array_length(public.buscar_por_telefone('21988887777') -> 'chamados') = 2, 'agora 2 chamados no histórico');

  -- edita e muda status do chamado da outra atendente: pode
  update public.chamados set status = 'agendado', agendado_data = '2026-11-29', agendado_hora = '09:00',
         tecnico_id = (select id from public.tecnicos where nome = 'Ricardo')
   where id = v_primeiro;
  perform pg_temp.check((select status from public.chamados where id = v_primeiro) = 'agendado', 'outra atendente muda status');
  perform pg_temp.check(exists (select 1 from public.chamado_historico where chamado_id = v_primeiro and acao = 'status' and de = 'chamado' and para = 'agendado' and usuario_nome = 'Emanuelly'), 'histórico de status com autor');
  perform pg_temp.check(exists (select 1 from public.chamado_historico where chamado_id = v_primeiro and acao = 'editado' and 'tecnico_id' = any (campos)), 'histórico de campos editados');

  -- não pode excluir chamado da outra
  begin
    perform public.excluir_chamado(v_primeiro);
    raise exception 'FALHOU: excluiu chamado de outra atendente';
  exception when insufficient_privilege then null;
  end;

  -- apagar de verdade: nada acontece (só gestor)
  delete from public.chamados where id = v_primeiro;
  perform pg_temp.check(exists (select 1 from public.chamados where id = v_primeiro), 'atendente não apaga fisicamente');

  -- busca por nome sem acento
  perform pg_temp.check(exists (select 1 from public.buscar_clientes('maria souza')), 'busca cliente por nome');
  perform pg_temp.check(exists (select 1 from public.buscar_clientes('8888-7777')), 'busca cliente por pedaço do telefone');
end $$;

-- ---------- atendente 1 exclui o próprio chamado ---------------------------
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
do $$
declare v uuid := (select id from public.chamados where numero = 'CH-000003');
begin
  perform public.excluir_chamado(v);
  perform pg_temp.check(not exists (select 1 from public.chamados where id = v), 'excluído some para a atendente');
end $$;

-- ---------- OS: totais, pagamento, comissão --------------------------------
do $$
declare
  v_ch uuid := (select id from public.chamados where numero = 'CH-000001');
  v_os public.ordens_servico;
begin
  insert into public.ordens_servico (chamado_id, tecnico_id, desconto, pagamentos, comissao_paga, comissao_percentual)
  values (v_ch, (select id from public.tecnicos where nome = 'Ricardo'), 50, '[{"metodo":"pix","valor":250}]', true, 50)
  returning * into v_os;
  insert into public.os_itens (os_id, descricao, quantidade, unidade, valor_unitario)
  values (v_os.id, 'Desobstrução pia', 2, 'M', 150);
  select * into v_os from public.ordens_servico where id = v_os.id;

  perform pg_temp.check(v_os.numero = 'OS-000001', 'numeração OS');
  perform pg_temp.check(v_os.subtotal = 300 and v_os.total = 250, 'total = itens - desconto');
  perform pg_temp.check(v_os.status_pagamento = 'pago' and v_os.valor_pago = 250, 'pagamento completo = pago');
  perform pg_temp.check(v_os.comissao_percentual = 10 and v_os.comissao_valor = 25, 'comissão pelo % do técnico (atendente não escolhe %)');
  perform pg_temp.check(not v_os.comissao_paga, 'atendente não marca comissão paga');
  perform pg_temp.check((select status from public.chamados where id = v_ch) = 'executado', 'OS marca chamado como executado');
  perform pg_temp.check(exists (select 1 from public.chamado_historico where chamado_id = v_ch and acao = 'os' and para = 'OS-000001'), 'histórico registra a OS');

  update public.ordens_servico set pagamentos = '[{"metodo":"pix","valor":100}]' where id = v_os.id;
  perform pg_temp.check((select status_pagamento from public.ordens_servico where id = v_os.id) = 'parcial', 'pagamento parcial');
end $$;

-- ---------- gestor ----------------------------------------------------------
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
do $$
declare r record;
begin
  perform pg_temp.check(exists (select 1 from public.chamados where numero = 'CH-000003' and excluido_em is not null), 'gestor vê a lixeira');
  perform pg_temp.check(exists (select 1 from public.chamado_historico h join public.chamados c on c.id = h.chamado_id where c.numero = 'CH-000003' and h.acao = 'excluido' and h.usuario_nome = 'Ana Julia'), 'histórico registra quem excluiu');
  update public.ordens_servico set comissao_paga = true, comissao_paga_em = '2026-11-30';
  perform pg_temp.check((select bool_and(comissao_paga) from public.ordens_servico), 'gestor marca comissão paga');

  select * into r from public.resumo_pracas('2026-11-01', '2026-11-30')
   where praca = 'Rio de Janeiro' and marca = 'SOS';
  perform pg_temp.check(r.chamados = 3, 'resumo: 3 chamados Rio·SOS no mês (o excluído não conta)');
  perform pg_temp.check(r.executados = 1, 'resumo: 1 executado');
  perform pg_temp.check(r.faturado = 250 and r.recebido = 100 and r.a_receber = 150, 'resumo: faturado/recebido/a receber');
  perform pg_temp.check(r.ticket_medio = 250, 'resumo: ticket médio');
  perform pg_temp.check((select count(*) from public.resumo_pracas('2026-11-01', '2026-11-30')) = 13, 'resumo: um card por site');

  select * into r from public.ranking('atendente', '2026-11-01', '2026-11-30') limit 1;
  perform pg_temp.check(r.nome = 'Ana Julia' and r.faturado = 250, 'ranking de atendente');
  select * into r from public.ranking('tecnico', '2026-11-01', '2026-11-30') where nome = 'Ricardo';
  perform pg_temp.check(r.faturado = 250, 'ranking de técnico');

  insert into public.pracas (empresa_id, nome) values (public.minha_empresa(), 'Praça Teste');
  delete from public.pracas where nome = 'Praça Teste';
end $$;

-- ---------- terceirizado: empresa fica com 50% -----------------------------
do $$
declare c public.chamados; r record;
begin
  c := public.criar_chamado(jsonb_build_object(
    'praca_id', (select id from public.pracas where nome = 'Cuiabá'),
    'marca_id', (select id from public.marcas where nome_curto = 'SOS'),
    'telefone', '65999990000', 'data_contato', '2026-11-20', 'status', 'terceirizado',
    'parceiro', 'Caminhão Sucção Ltda', 'valor_terceirizado', 800));
  perform pg_temp.check(c.percentual_terceirizado = 50 and c.receita_terceirizado = 400, 'terceirizado: 50% de 800 = 400');
  select * into r from public.resumo_pracas('2026-11-01', '2026-11-30') where praca = 'Cuiabá' and marca = 'SOS';
  perform pg_temp.check(r.terceirizados = 1 and r.receita_terceirizado = 400 and r.faturado = 0, 'resumo: receita de terceirizado separada do faturado');
end $$;

-- ---------- isolamento entre empresas ---------------------------------------
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
do $$
begin
  perform pg_temp.check((select count(*) from public.chamados) = 0, 'outra empresa não vê chamados');
  perform pg_temp.check((select count(*) from public.clientes) = 0, 'outra empresa não vê clientes');
  perform pg_temp.check((select count(*) from public.pracas) = 0, 'outra empresa não vê praças');
  perform pg_temp.check(public.buscar_por_telefone('21988887777') -> 'cliente' = 'null'::jsonb, 'busca por telefone isolada');
end $$;

-- ---------- sem login --------------------------------------------------------
select pg_temp.como(null);
do $$
begin
  perform pg_temp.check((select count(*) from public.chamados) = 0, 'sem login não vê nada');
  begin
    perform public.criar_chamado('{}'::jsonb);
    raise exception 'FALHOU: sem login criou chamado';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
select 'todos os testes passaram' as resultado;
