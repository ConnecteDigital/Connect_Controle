-- =====================================================================
-- Recebimentos das OS linha a linha (base do Financeiro e da tela de OS).
-- recebimentos_os_por_os: cada parte paga, no dia em que foi paga, por OS
-- (mesma regra da 0054: sem data = dia do serviço; cada OS limitada ao
-- valor da empresa). Serve para a tela de OS mostrar, no mês, as OS de
-- outros meses que tiveram parcela paga nele (ex.: serviço de outubro com
-- boleto pago em dezembro).
-- =====================================================================

create or replace function public.recebimentos_os_por_os(p_inicio date, p_fim date, p_praca uuid default null, p_marca uuid default null)
returns table (os_id uuid, data_execucao date, dia date, valor numeric)
language sql stable set search_path = public as $$
  with os as (
    select o.id, o.data_execucao, coalesce(o.valor_empresa, o.total) as teto, o.valor_pago,
           case when jsonb_typeof(o.pagamentos) = 'array' then o.pagamentos else '[]'::jsonb end as pags
    from public.ordens_servico o
    join public.chamados c on c.id = o.chamado_id and c.excluido_em is null
    where o.empresa_id = public.minha_empresa()
      and (p_praca is null or c.praca_id = p_praca)
      and (p_marca is null or c.marca_id = p_marca)
      -- parcela paga até 2 anos depois do serviço (ou sinal até 3 meses antes)
      and o.data_execucao between p_inicio - 730 and p_fim + 92
  ),
  pagas as (
    select o.id, o.data_execucao, o.teto, l.n,
           coalesce(case when l.v->>'data' ~ '^\d{4}-\d{2}-\d{2}$' then (l.v->>'data')::date end, o.data_execucao) as dia,
           coalesce((l.v->>'valor')::numeric, 0) as valor
    from os o cross join lateral jsonb_array_elements(o.pags) with ordinality as l(v, n)
    where coalesce(l.v->>'pendente', 'false') <> 'true'
  ),
  acumulado as (
    select id, data_execucao, dia, valor, teto, sum(valor) over (partition by id order by dia, n) as ate_aqui from pagas
  ),
  linhas as (
    -- o que passa do valor da OS (juros do cartão) e a parte do terceiro não contam
    select id, data_execucao, dia, greatest(least(valor, teto - (ate_aqui - valor)), 0) as valor from acumulado
    union all
    select o.id, o.data_execucao, o.data_execucao, least(o.valor_pago, o.teto)
    from os o where jsonb_array_length(o.pags) = 0 and o.valor_pago > 0
  )
  select id, data_execucao, dia, valor from linhas where dia between p_inicio and p_fim and valor > 0
$$;

grant execute on function public.recebimentos_os_por_os(date, date, uuid, uuid) to authenticated;

create or replace function public.recebimentos_os(p_inicio date, p_fim date, p_praca uuid default null)
returns table (dia date, valor numeric)
language sql stable set search_path = public as $$
  select dia, round(sum(valor), 2) from public.recebimentos_os_por_os(p_inicio, p_fim, p_praca, null) group by dia order by dia
$$;
