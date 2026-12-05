-- 0030: painel e relatórios mais rápidos.
-- * ranking: só olha os chamados do período (antes varria o histórico inteiro a cada consulta)
-- * minha_empresa() avaliada uma vez por consulta, não por linha
-- * índice por data do contato para a rede toda
-- * agregações no banco: faturado por dia, relatório e zonas (antes vinham linha a linha em lotes)

create index if not exists chamados_data_contato on public.chamados (empresa_id, data_contato) where excluido_em is null;

create or replace function public.ranking(p_dimensao text, p_inicio date, p_fim date, p_praca uuid default null, p_marca uuid default null)
 returns table(chave text, nome text, chamados bigint, executados bigint, faturado numeric, ticket_medio numeric, taxa_conversao numeric)
 language sql stable set search_path to 'public'
as $function$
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
    select b.k, sum(os.total) as faturado, count(*) as os_qtd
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
      sum(os.total) as faturado,
      sum(least(os.valor_pago, os.total)) as recebido,
      count(*) as os_qtd,
      -- serviço feito no período de chamado que entrou antes do período
      sum(os.total) filter (where ch.data_contato < p_inicio) as faturado_ant,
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

-- gráfico do painel: faturado por dia de execução
create or replace function public.faturado_por_dia(p_inicio date, p_fim date, p_praca uuid default null, p_marca uuid default null)
 returns table(dia date, total numeric)
 language sql stable set search_path to 'public'
as $function$
  select os.data_execucao, sum(os.total)
  from public.ordens_servico os
  join public.chamados ch on ch.id = os.chamado_id and ch.excluido_em is null
  where os.empresa_id = (select public.minha_empresa())
    and os.data_execucao between p_inicio and p_fim
    and (p_praca is null or ch.praca_id = p_praca)
    and (p_marca is null or ch.marca_id = p_marca)
  group by 1 order by 1
$function$;

-- relatórios: chamados do período já agrupados (o app só junta os grupos)
create or replace function public.relatorio_grupos(p_inicio date, p_fim date, p_praca uuid default null, p_marca uuid default null)
 returns table(praca_id uuid, marca_id uuid, status text, canal text, turno text, problema text, agendou boolean,
   motivo text, parceiro text, qtd bigint, faturado numeric, com_os bigint, valor_terceirizado numeric, receita_terceirizado numeric)
 language sql stable set search_path to 'public'
as $function$
  select ch.praca_id, ch.marca_id, ch.status, ch.canal, ch.turno, nullif(trim(ch.problema), ''),
    ch.agendado_data is not null,
    m.nome, ch.parceiro,
    count(*), coalesce(sum(os.total), 0), count(*) filter (where os.total > 0),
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

-- relatórios por zona (Rio): chamados agrupados por zona e situação
create or replace function public.resumo_zonas(p_praca uuid, p_marca uuid default null, p_inicio date default null, p_fim date default null)
 returns table(regiao_id uuid, status text, tem_motivo boolean, qtd bigint, faturado numeric)
 language sql stable set search_path to 'public'
as $function$
  select ch.regiao_id, ch.status, ch.motivo_id is not null,
    count(*), coalesce(sum(os.total) filter (where ch.status = 'executado'), 0)
  from public.chamados ch
  left join public.ordens_servico os on os.chamado_id = ch.id
  where ch.praca_id = p_praca and ch.excluido_em is null
    and (p_marca is null or ch.marca_id = p_marca)
    and (p_inicio is null or ch.data_contato >= p_inicio)
    and (p_fim is null or ch.data_contato <= p_fim)
  group by 1, 2, 3
$function$;

grant execute on function public.ranking(text, date, date, uuid, uuid) to authenticated;
grant execute on function public.resumo_pracas(date, date, uuid, uuid) to authenticated;
grant execute on function public.faturado_por_dia(date, date, uuid, uuid) to authenticated;
grant execute on function public.relatorio_grupos(date, date, uuid, uuid) to authenticated;
grant execute on function public.resumo_zonas(uuid, uuid, date, date) to authenticated;
revoke execute on function public.faturado_por_dia(date, date, uuid, uuid) from anon, public;
revoke execute on function public.relatorio_grupos(date, date, uuid, uuid) from anon, public;
revoke execute on function public.resumo_zonas(uuid, uuid, date, date) from anon, public;
