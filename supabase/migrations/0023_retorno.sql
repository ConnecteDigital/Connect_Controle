-- 0023: retorno de serviço.
-- O retorno é um chamado marcado (retorno = true), ligado ao serviço original
-- quando ele existe no sistema (retorno_de). Vai para a agenda e para o
-- romaneio como qualquer agendado; se for só o retorno, é concluído sem OS e
-- sem valor; se tiver serviço a mais, vira OS normal. Retornos não contam
-- como contato novo no painel nem nos relatórios.
alter table public.chamados add column if not exists retorno boolean not null default false;
alter table public.chamados add column if not exists retorno_de uuid references public.chamados(id) on delete set null;
create index if not exists chamados_retorno_de on public.chamados (retorno_de) where retorno_de is not null;

CREATE OR REPLACE FUNCTION public.resumo_pracas(p_inicio date, p_fim date, p_praca uuid DEFAULT NULL::uuid, p_marca uuid DEFAULT NULL::uuid)
 RETURNS TABLE(praca_id uuid, praca text, marca_id uuid, marca text, chamados bigint, em_chamado bigint, orcamentos bigint, agendados bigint, no_local bigint, executados bigint, terceirizados bigint, cancelados bigint, receita_terceirizado numeric, faturado numeric, recebido numeric, a_receber numeric, os_qtd bigint, ticket_medio numeric, taxa_conversao numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with s as (
    select s.praca_id, s.marca_id, p.nome as praca, m.nome_curto as marca, p.ordem as po, m.ordem as mo
    from public.sites s
    join public.pracas p on p.id = s.praca_id
    join public.marcas m on m.id = s.marca_id
    where s.empresa_id = public.minha_empresa() and s.ativo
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
    where ch.empresa_id = public.minha_empresa() and ch.excluido_em is null and not ch.retorno
      and ch.data_contato between p_inicio and p_fim
    group by 1, 2
  ),
  o as (
    select ch.praca_id, ch.marca_id,
      sum(os.total) as faturado,
      sum(least(os.valor_pago, os.total)) as recebido,
      count(*) as os_qtd
    from public.ordens_servico os
    join public.chamados ch on ch.id = os.chamado_id and ch.excluido_em is null
    where os.empresa_id = public.minha_empresa()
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
    case when coalesce(c.chamados, 0) > 0 then round(100.0 * c.executados / c.chamados, 1) else 0 end
  from s
  left join c on c.praca_id = s.praca_id and c.marca_id = s.marca_id
  left join o on o.praca_id = s.praca_id and o.marca_id = s.marca_id
  order by s.po, s.praca, s.mo
$function$;
