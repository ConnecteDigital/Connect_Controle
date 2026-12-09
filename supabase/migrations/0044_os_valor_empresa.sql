-- 0044: serviço terceirizado conta só o que entrou pra empresa.
-- valor_empresa = total - o que ficou com o terceiro - aluguel de máquina.
-- O total (preço pro cliente) continua no documento; faturamento, recebido
-- e "a receber" usam valor_empresa.
alter table public.ordens_servico add column if not exists valor_empresa numeric(12,2)
  generated always as (greatest(total - coalesce(terceiro_valor, 0) - coalesce(aluguel_maquina, 0), 0)) stored;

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
  v_empresa numeric(12,2);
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
  -- terceirizado: o que ficou com o terceiro e o aluguel de máquina não passam
  -- pelo caixa da empresa; a OS fica paga quando entra a parte da empresa
  v_empresa := greatest(new.total - coalesce(new.terceiro_valor, 0) - coalesce(new.aluguel_maquina, 0), 0);
  new.status_pagamento := case
    when new.total > 0 and new.valor_pago >= v_empresa
         and (v_empresa > 0 or coalesce(new.terceiro_valor, 0) + coalesce(new.aluguel_maquina, 0) > 0) then 'pago'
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

CREATE OR REPLACE FUNCTION public.faturado_por_dia(p_inicio date, p_fim date, p_praca uuid DEFAULT NULL::uuid, p_marca uuid DEFAULT NULL::uuid)
 RETURNS TABLE(dia date, total numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select os.data_execucao, sum(os.valor_empresa)
  from public.ordens_servico os
  join public.chamados ch on ch.id = os.chamado_id and ch.excluido_em is null
  where os.empresa_id = (select public.minha_empresa())
    and os.data_execucao between p_inicio and p_fim
    and (p_praca is null or ch.praca_id = p_praca)
    and (p_marca is null or ch.marca_id = p_marca)
  group by 1 order by 1
$function$;

CREATE OR REPLACE FUNCTION public.ranking(p_dimensao text, p_inicio date, p_fim date, p_praca uuid DEFAULT NULL::uuid, p_marca uuid DEFAULT NULL::uuid)
 RETURNS TABLE(chave text, nome text, chamados bigint, executados bigint, faturado numeric, ticket_medio numeric, taxa_conversao numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with emp as (select public.minha_empresa() as id),
  ids as (
    -- chamados do período + chamados cuja OS foi feita no período
    select ch.id from public.chamados ch, emp
    where ch.empresa_id = emp.id and ch.excluido_em is null and ch.data_contato between p_inicio and p_fim
    union
    select os.chamado_id from public.ordens_servico os, emp
    where os.empresa_id = emp.id and os.data_execucao between p_inicio and p_fim
  ),
  base as (
    select ch.*,
      case p_dimensao
        when 'atendente' then coalesce(ch.atendente_id::text, 'nome:' || public.normaliza_texto(ch.atendente_nome))
        when 'tecnico' then ch.tecnico_id::text
        when 'praca' then ch.praca_id::text
        when 'marca' then ch.marca_id::text
        when 'servico' then public.normaliza_texto(ch.problema)
      end as k
    from public.chamados ch join ids on ids.id = ch.id
    where ch.excluido_em is null
      and (p_praca is null or ch.praca_id = p_praca)
      and (p_marca is null or ch.marca_id = p_marca)
  ),
  c as (
    select k, count(*) as chamados, count(*) filter (where status = 'executado') as executados
    from base where data_contato between p_inicio and p_fim and k is not null group by k
  ),
  o as (
    select b.k, sum(os.valor_empresa) as faturado, count(*) as os_qtd
    from public.ordens_servico os join base b on b.id = os.chamado_id
    where os.data_execucao between p_inicio and p_fim and b.k is not null
    group by b.k
  ),
  nomes as (
    select k, max(case p_dimensao
      when 'atendente' then coalesce((select nome from public.profiles where id = b.atendente_id), b.atendente_nome)
      when 'tecnico' then (select nome from public.tecnicos where id = b.tecnico_id)
      when 'praca' then (select nome from public.pracas where id = b.praca_id)
      when 'marca' then (select nome_curto from public.marcas where id = b.marca_id)
      when 'servico' then initcap(lower(b.problema))
    end) as nome
    from base b where k is not null group by k
  )
  select coalesce(c.k, o.k), n.nome,
    coalesce(c.chamados, 0), coalesce(c.executados, 0), coalesce(o.faturado, 0),
    case when coalesce(o.os_qtd, 0) > 0 then round(o.faturado / o.os_qtd, 2) else 0 end,
    case when coalesce(c.chamados, 0) > 0 then round(100.0 * c.executados / c.chamados, 1) else 0 end
  from c full join o on o.k = c.k
  left join nomes n on n.k = coalesce(c.k, o.k)
  order by coalesce(o.faturado, 0) desc, coalesce(c.chamados, 0) desc
$function$;

CREATE OR REPLACE FUNCTION public.relatorio_grupos(p_inicio date, p_fim date, p_praca uuid DEFAULT NULL::uuid, p_marca uuid DEFAULT NULL::uuid)
 RETURNS TABLE(praca_id uuid, marca_id uuid, status text, canal text, turno text, problema text, agendou boolean, motivo text, parceiro text, qtd bigint, faturado numeric, com_os bigint, valor_terceirizado numeric, receita_terceirizado numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select ch.praca_id, ch.marca_id, ch.status, ch.canal, ch.turno, nullif(trim(ch.problema), ''),
    ch.agendado_data is not null,
    m.nome, ch.parceiro,
    count(*), coalesce(sum(os.valor_empresa), 0), count(*) filter (where os.total > 0),
    coalesce(sum(ch.valor_terceirizado), 0), coalesce(sum(ch.receita_terceirizado), 0)
  from public.chamados ch
  left join public.motivos m on m.id = ch.motivo_id
  left join public.ordens_servico os on os.chamado_id = ch.id
  where ch.empresa_id = (select public.minha_empresa())
    and ch.excluido_em is null and not ch.retorno
    and ch.data_contato between p_inicio and p_fim
    and (p_praca is null or ch.praca_id = p_praca)
    and (p_marca is null or ch.marca_id = p_marca)
  group by 1, 2, 3, 4, 5, 6, 7, 8, 9
$function$;

CREATE OR REPLACE FUNCTION public.resumo_financeiro(p_inicio date, p_fim date, p_praca uuid DEFAULT NULL::uuid)
 RETURNS TABLE(receita_os numeric, recebido_os numeric, a_receber_os numeric, entradas_avulsas numeric, saidas_pagas numeric, saidas_pendentes numeric, comissoes_a_pagar numeric, receita_terceirizado numeric, saldo numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with os as (
    select coalesce(sum(o.valor_empresa), 0) as receita, coalesce(sum(least(o.valor_pago, o.valor_empresa)), 0) as recebido,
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

CREATE OR REPLACE FUNCTION public.resumo_pracas(p_inicio date, p_fim date, p_praca uuid DEFAULT NULL::uuid, p_marca uuid DEFAULT NULL::uuid)
 RETURNS TABLE(praca_id uuid, praca text, marca_id uuid, marca text, chamados bigint, em_chamado bigint, orcamentos bigint, agendados bigint, no_local bigint, executados bigint, terceirizados bigint, cancelados bigint, receita_terceirizado numeric, faturado numeric, recebido numeric, a_receber numeric, os_qtd bigint, ticket_medio numeric, taxa_conversao numeric, faturado_anteriores numeric, os_anteriores bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with s as (
    select s.praca_id, s.marca_id, p.nome as praca, m.nome_curto as marca, p.ordem as po, m.ordem as mo
    from public.sites s
    join public.pracas p on p.id = s.praca_id
    join public.marcas m on m.id = s.marca_id
    where s.empresa_id = (select public.minha_empresa()) and s.ativo
      and (p_praca is null or s.praca_id = p_praca)
      and (p_marca is null or s.marca_id = p_marca)
  ),
  c as (
    select ch.praca_id, ch.marca_id,
      count(*) as chamados,
      count(*) filter (where status = 'chamado') as em_chamado,
      count(*) filter (where status = 'orcamento') as orcamentos,
      count(*) filter (where status = 'agendado') as agendados,
      count(*) filter (where status = 'no_local' and motivo_id is null) as no_local,
      count(*) filter (where status = 'executado') as executados,
      count(*) filter (where status = 'terceirizado') as terceirizados,
      sum(receita_terceirizado) filter (where status = 'terceirizado') as receita_terceirizado,
      count(*) filter (where status = 'cancelado' or (status = 'no_local' and motivo_id is not null)) as cancelados
    from public.chamados ch
    where ch.empresa_id = (select public.minha_empresa()) and ch.excluido_em is null and not ch.retorno
      and ch.data_contato between p_inicio and p_fim
    group by 1, 2
  ),
  o as (
    select ch.praca_id, ch.marca_id,
      sum(os.valor_empresa) as faturado,
      sum(least(os.valor_pago, os.valor_empresa)) as recebido,
      count(*) as os_qtd,
      -- serviço feito no período de chamado que entrou antes do período
      sum(os.valor_empresa) filter (where ch.data_contato < p_inicio) as faturado_ant,
      count(*) filter (where ch.data_contato < p_inicio) as os_ant
    from public.ordens_servico os
    join public.chamados ch on ch.id = os.chamado_id and ch.excluido_em is null
    where os.empresa_id = (select public.minha_empresa())
      and os.data_execucao between p_inicio and p_fim
    group by 1, 2
  )
  select s.praca_id, s.praca, s.marca_id, s.marca,
    coalesce(c.chamados, 0), coalesce(c.em_chamado, 0), coalesce(c.orcamentos, 0), coalesce(c.agendados, 0),
    coalesce(c.no_local, 0), coalesce(c.executados, 0), coalesce(c.terceirizados, 0), coalesce(c.cancelados, 0),
    coalesce(c.receita_terceirizado, 0),
    coalesce(o.faturado, 0), coalesce(o.recebido, 0), coalesce(o.faturado, 0) - coalesce(o.recebido, 0),
    coalesce(o.os_qtd, 0),
    case when coalesce(o.os_qtd, 0) > 0 then round(o.faturado / o.os_qtd, 2) else 0 end,
    case when coalesce(c.chamados, 0) > 0 then round(100.0 * c.executados / c.chamados, 1) else 0 end,
    coalesce(o.faturado_ant, 0), coalesce(o.os_ant, 0)
  from s
  left join c on c.praca_id = s.praca_id and c.marca_id = s.marca_id
  left join o on o.praca_id = s.praca_id and o.marca_id = s.marca_id
  order by s.po, s.praca, s.mo
$function$;

CREATE OR REPLACE FUNCTION public.resumo_zonas(p_praca uuid, p_marca uuid DEFAULT NULL::uuid, p_inicio date DEFAULT NULL::date, p_fim date DEFAULT NULL::date)
 RETURNS TABLE(regiao_id uuid, status text, tem_motivo boolean, qtd bigint, faturado numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select ch.regiao_id, ch.status, ch.motivo_id is not null,
    count(*), coalesce(sum(os.valor_empresa) filter (where ch.status = 'executado'), 0)
  from public.chamados ch
  left join public.ordens_servico os on os.chamado_id = ch.id
  where ch.praca_id = p_praca and ch.excluido_em is null
    and (p_marca is null or ch.marca_id = p_marca)
    and (p_inicio is null or ch.data_contato >= p_inicio)
    and (p_fim is null or ch.data_contato <= p_fim)
  group by 1, 2, 3
$function$;

-- recalcula o status das OS terceirizadas que já existem
update public.ordens_servico set updated_at = now()
 where terceiro_valor is not null or aluguel_maquina is not null;
