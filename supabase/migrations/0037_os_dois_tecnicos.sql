-- 0037: dois técnicos no mesmo serviço (OS dividida).
-- tecnico2_id = quem dividiu o serviço com o responsável. Cada um ganha o
-- próprio percentual sobre METADE do total (OS de R$ 1.000 conta R$ 500 pra cada).
-- A comissão do segundo fica em comissao2_* (paga separada).
-- os_tecnicos: uma linha por técnico por OS (base das comissões e da tela de técnicos).

alter table public.ordens_servico
  add column if not exists tecnico2_id uuid references public.tecnicos(id) on delete set null,
  add column if not exists comissao2_percentual numeric(5,2),
  add column if not exists comissao2_valor numeric(12,2) not null default 0,
  add column if not exists comissao2_paga boolean not null default false,
  add column if not exists comissao2_paga_em date;

create index if not exists ordens_servico_tecnico2_idx on public.ordens_servico (tecnico2_id) where tecnico2_id is not null;


CREATE OR REPLACE FUNCTION public._os_comissao_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is not null and not public.pode_financeiro() then
    if tg_op = 'INSERT' then
      new.comissao_percentual := null;
      new.comissao_paga := false;
      new.comissao_paga_em := null;
      new.comissao2_percentual := null;
      new.comissao2_paga := false;
      new.comissao2_paga_em := null;
    else
      if new.tecnico_id is not distinct from old.tecnico_id then
        new.comissao_percentual := old.comissao_percentual;
      end if;
      if new.tecnico2_id is not distinct from old.tecnico2_id then
        new.comissao2_percentual := old.comissao2_percentual;
      else
        new.comissao2_percentual := null;
      end if;
      new.comissao_paga := old.comissao_paga;
      new.comissao_paga_em := old.comissao_paga_em;
      new.comissao2_paga := old.comissao2_paga;
      new.comissao2_paga_em := old.comissao2_paga_em;
    end if;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public._os_before()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_itens numeric(12,2);
  v_pct numeric(5,2);
  v_ch text;
  v_base numeric(12,2);
begin
  if tg_op = 'INSERT' then
    select empresa_id, praca_id, numero into new.empresa_id, new.praca_id, v_ch
    from public.chamados where id = new.chamado_id;
    -- a OS leva o número do chamado (CH-0026 → OS-0026); só se esse número já
    -- estiver ocupado na praça (OS antiga importada) cai na sequência própria
    if new.numero is null and v_ch ~ '^CH-[0-9]+$' then
      new.numero := 'OS-' || substr(v_ch, 4);
      if exists (select 1 from public.ordens_servico o
                 where o.empresa_id = new.empresa_id and o.praca_id is not distinct from new.praca_id and o.numero = new.numero) then
        new.numero := null;
      end if;
    end if;
    if new.numero is null then
      new.numero := public.numero_documento(new.empresa_id, new.praca_id, 'os', 'OS-');
    end if;
  else
    new.empresa_id := old.empresa_id;
    new.numero := old.numero;
    new.chamado_id := old.chamado_id;
    new.praca_id := old.praca_id;
    new.updated_at := now();
  end if;

  select coalesce(sum(total), 0) into v_itens from public.os_itens where os_id = new.id;
  -- sem itens (ex.: importação) vale o subtotal informado
  if v_itens > 0 then new.subtotal := v_itens; end if;
  new.total := greatest(new.subtotal - coalesce(new.desconto, 0), 0);

  -- pagamento: soma das linhas define pago/parcial/pendente
  if jsonb_typeof(new.pagamentos) = 'array' and jsonb_array_length(new.pagamentos) > 0 then
    -- linha "a receber" (pendente, com vencimento) não entra no que já foi pago
    select coalesce(sum((p ->> 'valor')::numeric), 0) into new.valor_pago
    from jsonb_array_elements(new.pagamentos) p
    where not coalesce((p ->> 'pendente')::boolean, false);
  end if;
  new.status_pagamento := case
    when new.total > 0 and new.valor_pago >= new.total then 'pago'
    when new.valor_pago > 0 then 'parcial'
    else new.status_pagamento  -- importação pode marcar 'pago' sem linhas
  end;

  -- segundo técnico (serviço dividido): só vale junto com o primeiro e diferente dele
  if new.tecnico_id is null and new.tecnico2_id is not null then
    new.tecnico_id := new.tecnico2_id;
    new.tecnico2_id := null;
  end if;
  if new.tecnico2_id = new.tecnico_id then new.tecnico2_id := null; end if;
  if new.tecnico2_id is not null and not exists (
       select 1 from public.tecnicos where id = new.tecnico2_id and empresa_id = new.empresa_id) then
    raise exception 'Técnico inválido.' using errcode = '23503';
  end if;

  if new.comissao_percentual is null or (tg_op = 'UPDATE' and new.tecnico_id is distinct from old.tecnico_id) then
    select percentual_comissao into v_pct from public.tecnicos where id = new.tecnico_id;
    new.comissao_percentual := coalesce(v_pct, 0);
  end if;
  if new.tecnico2_id is null then
    new.comissao2_percentual := null;
    new.comissao2_valor := 0;
    new.comissao2_paga := false;
    new.comissao2_paga_em := null;
  elsif new.comissao2_percentual is null or (tg_op = 'UPDATE' and new.tecnico2_id is distinct from old.tecnico2_id) then
    select percentual_comissao into v_pct from public.tecnicos where id = new.tecnico2_id;
    new.comissao2_percentual := coalesce(v_pct, 0);
  end if;
  -- dividido: cada um ganha o próprio percentual sobre a metade do total
  v_base := case when new.tecnico2_id is null then new.total else new.total / 2 end;
  new.comissao_valor := round(v_base * new.comissao_percentual / 100, 2);
  if new.tecnico2_id is not null then
    new.comissao2_valor := round(v_base * new.comissao2_percentual / 100, 2);
  end if;

  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.os_publica(p_token uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'numero', o.numero,
    'data_execucao', o.data_execucao,
    'emitida_em', o.created_at,
    'cabecalho', jsonb_build_object(
      'marca', m.nome,
      'marca_curta', m.nome_curto,
      'cor', m.cor,
      'logo_url', m.logo_url,
      'praca', p.nome,
      'praca_uf', p.uf,
      'praca_zona', (select r.nome from public.regioes r where r.id = c.regiao_id),
      'telefone_site', s.telefone,
      'razao', coalesce(nullif(trim(s.dados_os ->> 'razao'), ''), m.nome),
      'cnpj', nullif(trim(s.dados_os ->> 'cnpj'), ''),
      'endereco', nullif(trim(s.dados_os ->> 'endereco'), ''),
      'telefones', coalesce(nullif(trim(s.dados_os ->> 'telefones'), ''), s.telefone),
      'email', nullif(trim(s.dados_os ->> 'email'), ''),
      'site', coalesce(nullif(trim(s.dados_os ->> 'site'), ''), s.url),
      'rodape', coalesce(nullif(trim(s.dados_os ->> 'rodape'), ''), nullif(trim(s.dados_os ->> 'razao'), ''), m.nome)
    ),
    'cliente', jsonb_build_object(
      'nome', coalesce(nullif(trim(cl.nome), ''), nullif(trim(c.nome_contato), '')),
      'contato', nullif(trim(c.nome_contato), ''),
      'telefone', coalesce(nullif(trim(c.telefone), ''), cl.telefone),
      'cpf_cnpj', nullif(trim(cl.cpf_cnpj), ''),
      'endereco', nullif(concat_ws(' - ',
          nullif(concat_ws(', ', nullif(trim(c.logradouro), ''), nullif(trim(c.numero_endereco), '')), ''),
          nullif(trim(c.complemento), ''),
          nullif(trim(c.bairro), ''),
          nullif(trim(c.cidade), '')
        ), ''),
      'cep', nullif(trim(c.cep), '')
    ),
    'responsavel', jsonb_build_object(
      'tecnico', nullif(concat_ws(' e ', t.nome, t2.nome), ''),
      'equipe', nullif(trim(o.equipe), ''),
      'atendente', nullif(trim(c.atendente_nome), '')
    ),
    'itens', coalesce((
      select jsonb_agg(jsonb_build_object(
               'descricao', i.descricao,
               'quantidade', i.quantidade,
               'unidade', i.unidade,
               'valor_unitario', i.valor_unitario,
               'total', i.total,
               'ordem', i.ordem) order by i.ordem, i.id)
      from public.os_itens i where i.os_id = o.id), '[]'::jsonb),
    'subtotal', o.subtotal,
    'desconto', o.desconto,
    'total', o.total,
    'dados_pagamento', nullif(trim(o.dados_pagamento), ''),
    'pagamentos', o.pagamentos,
    'status_pagamento', o.status_pagamento,
    'valor_pago', o.valor_pago,
    'garantia', nullif(trim(o.garantia), ''),
    'assinada', o.assinado_em is not null,
    'assinatura', case when o.assinado_em is null then null else jsonb_build_object(
      'assinado_em', o.assinado_em,
      'assinado_nome', o.assinado_nome,
      'assinado_documento', o.assinado_documento,
      'png', o.assinatura_png) end
  )
  from public.ordens_servico o
  join public.chamados c on c.id = o.chamado_id and c.excluido_em is null
  join public.marcas m on m.id = c.marca_id
  join public.pracas p on p.id = c.praca_id
  left join public.sites s on s.praca_id = c.praca_id and s.marca_id = c.marca_id
  left join public.clientes cl on cl.id = c.cliente_id
  left join public.tecnicos t on t.id = o.tecnico_id
  left join public.tecnicos t2 on t2.id = o.tecnico2_id
  where p_token is not null and o.token_publico = p_token
$function$;

-- uma linha por técnico por OS
create or replace view public.os_tecnicos with (security_invoker = true) as
  select o.id as os_id, 1 as posicao, o.tecnico_id, o.tecnico2_id as parceiro_id,
    o.empresa_id, o.chamado_id, o.numero, o.data_execucao, o.created_at, o.total, o.status_pagamento,
    case when o.tecnico2_id is null then o.total else round(o.total / 2, 2) end as base,
    o.comissao_percentual, o.comissao_valor, o.comissao_paga, o.comissao_paga_em,
    c.praca_id, c.nome_contato as cliente, c.bairro, c.problema
  from public.ordens_servico o
  join public.chamados c on c.id = o.chamado_id and c.excluido_em is null
  where o.tecnico_id is not null
  union all
  select o.id, 2, o.tecnico2_id, o.tecnico_id,
    o.empresa_id, o.chamado_id, o.numero, o.data_execucao, o.created_at, o.total, o.status_pagamento,
    round(o.total / 2, 2),
    o.comissao2_percentual, o.comissao2_valor, o.comissao2_paga, o.comissao2_paga_em,
    c.praca_id, c.nome_contato, c.bairro, c.problema
  from public.ordens_servico o
  join public.chamados c on c.id = o.chamado_id and c.excluido_em is null
  where o.tecnico2_id is not null;

revoke all on public.os_tecnicos from anon;
grant select on public.os_tecnicos to authenticated;

CREATE OR REPLACE FUNCTION public.comissoes(p_inicio date, p_fim date, p_praca uuid DEFAULT NULL::uuid)
 RETURNS TABLE(tecnico_id uuid, tecnico text, praca text, percentual numeric, os_qtd bigint, faturado numeric, comissao numeric, paga numeric, a_pagar numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select t.id, t.nome, p.nome, t.percentual_comissao,
    count(o.os_id), coalesce(sum(o.base), 0), coalesce(sum(o.comissao_valor), 0),
    coalesce(sum(o.comissao_valor) filter (where o.comissao_paga), 0),
    coalesce(sum(o.comissao_valor) filter (where not o.comissao_paga), 0)
  from public.tecnicos t
  left join public.pracas p on p.id = t.praca_id
  join public.os_tecnicos o on o.tecnico_id = t.id and o.data_execucao between p_inicio and p_fim
  where t.empresa_id = public.minha_empresa() and (p_praca is null or o.praca_id = p_praca)
  group by t.id, t.nome, p.nome, t.percentual_comissao
  order by coalesce(sum(o.comissao_valor) filter (where not o.comissao_paga), 0) desc, t.nome
$function$;

CREATE OR REPLACE FUNCTION public.pagar_comissoes(p_tecnico uuid, p_os uuid[], p_data date DEFAULT NULL::date)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_total numeric(12,2);
  v_nome text;
  v_lanc uuid;
  v_cat uuid;
  v_data date := coalesce(p_data, (now() at time zone 'America/Sao_Paulo')::date);
begin
  if not public.pode_financeiro() then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  select coalesce(sum(case when tecnico_id = p_tecnico and not comissao_paga then comissao_valor else 0 end), 0)
       + coalesce(sum(case when tecnico2_id = p_tecnico and not comissao2_paga then comissao2_valor else 0 end), 0)
    into v_total
  from public.ordens_servico
  where id = any (p_os) and (tecnico_id = p_tecnico or tecnico2_id = p_tecnico) and empresa_id = public.minha_empresa();
  if v_total <= 0 then raise exception 'Nada a pagar para esse técnico.' using errcode = 'P0001'; end if;

  update public.ordens_servico set comissao_paga = true, comissao_paga_em = v_data
  where id = any (p_os) and tecnico_id = p_tecnico and not comissao_paga and empresa_id = public.minha_empresa();
  update public.ordens_servico set comissao2_paga = true, comissao2_paga_em = v_data
  where id = any (p_os) and tecnico2_id = p_tecnico and not comissao2_paga and empresa_id = public.minha_empresa();

  select nome into v_nome from public.tecnicos where id = p_tecnico;
  select id into v_cat from public.categorias_financeiras
   where empresa_id = public.minha_empresa() and tipo = 'saida' and nome = 'Comissão de técnico';
  insert into public.lancamentos (empresa_id, tipo, categoria_id, descricao, valor, data_competencia, vencimento, status, tecnico_id,
    praca_id)
  values (public.minha_empresa(), 'saida', v_cat, 'Comissão · ' || coalesce(v_nome, 'técnico') || ' · ' || array_length(p_os, 1) || ' OS',
    v_total, v_data, v_data, 'pago', p_tecnico, (select praca_id from public.tecnicos where id = p_tecnico))
  returning id into v_lanc;
  return v_lanc;
end $function$;

CREATE OR REPLACE FUNCTION public.resumo_financeiro(p_inicio date, p_fim date, p_praca uuid DEFAULT NULL::uuid)
 RETURNS TABLE(receita_os numeric, recebido_os numeric, a_receber_os numeric, entradas_avulsas numeric, saidas_pagas numeric, saidas_pendentes numeric, comissoes_a_pagar numeric, receita_terceirizado numeric, saldo numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with os as (
    select coalesce(sum(o.total), 0) as receita, coalesce(sum(least(o.valor_pago, o.total)), 0) as recebido,
           coalesce(sum(o.comissao_valor) filter (where not o.comissao_paga), 0)
           + coalesce(sum(o.comissao2_valor) filter (where not o.comissao2_paga), 0) as comissoes
    from public.ordens_servico o
    join public.chamados c on c.id = o.chamado_id and c.excluido_em is null
    where o.empresa_id = public.minha_empresa() and o.data_execucao between p_inicio and p_fim
      and (p_praca is null or c.praca_id = p_praca)
  ),
  terc as (
    select coalesce(sum(receita_terceirizado), 0) as v from public.chamados
    where empresa_id = public.minha_empresa() and excluido_em is null and status = 'terceirizado'
      and data_contato between p_inicio and p_fim and (p_praca is null or praca_id = p_praca)
  ),
  l as (
    select
      coalesce(sum(valor) filter (where tipo = 'entrada' and status = 'pago'), 0) as entradas,
      coalesce(sum(valor) filter (where tipo = 'saida' and status = 'pago'), 0) as saidas_pagas,
      coalesce(sum(valor) filter (where tipo = 'saida' and status = 'pendente'), 0) as saidas_pend
    from public.lancamentos
    where empresa_id = public.minha_empresa() and vencimento between p_inicio and p_fim
      and (p_praca is null or praca_id = p_praca or praca_id is null and p_praca is null)
  )
  select os.receita, os.recebido, os.receita - os.recebido, l.entradas, l.saidas_pagas, l.saidas_pend,
         os.comissoes, terc.v, os.recebido + l.entradas + terc.v - l.saidas_pagas
  from os, l, terc
$function$;
