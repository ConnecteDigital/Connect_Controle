-- =====================================================================
-- Financeiro: o recebido das OS entra no dia em que o dinheiro entrou.
-- Antes contava tudo pela data do serviço; agora cada linha paga de
-- ordens_servico.pagamentos conta pela própria "data" (yyyy-mm-dd) e, sem
-- data, pelo dia do serviço (como antes). Ex.: serviço de outubro em 3
-- boletos — o pago em dezembro entra no saldo de dezembro.
-- OS antiga sem linhas (importada) continua pelo valor_pago no dia do serviço.
-- Como antes, cada OS conta no máximo o valor da empresa (sem juros do cartão
-- nem a parte do terceiro), na ordem em que o dinheiro entrou.
-- =====================================================================

create or replace function public.recebimentos_os(p_inicio date, p_fim date, p_praca uuid default null)
returns table (dia date, valor numeric)
language sql stable set search_path = public as $$
  with os as (
    select o.id, o.data_execucao, coalesce(o.valor_empresa, o.total) as teto, o.valor_pago,
           case when jsonb_typeof(o.pagamentos) = 'array' then o.pagamentos else '[]'::jsonb end as pags
    from public.ordens_servico o
    join public.chamados c on c.id = o.chamado_id and c.excluido_em is null
    where o.empresa_id = public.minha_empresa()
      and (p_praca is null or c.praca_id = p_praca)
      -- parcela paga até 2 anos depois do serviço (ou sinal até 3 meses antes)
      and o.data_execucao between p_inicio - 730 and p_fim + 92
  ),
  pagas as (
    select o.id, o.teto, l.n,
           coalesce(case when l.v->>'data' ~ '^\d{4}-\d{2}-\d{2}$' then (l.v->>'data')::date end, o.data_execucao) as dia,
           coalesce((l.v->>'valor')::numeric, 0) as valor
    from os o cross join lateral jsonb_array_elements(o.pags) with ordinality as l(v, n)
    where coalesce(l.v->>'pendente', 'false') <> 'true'
  ),
  acumulado as (
    select dia, valor, teto, sum(valor) over (partition by id order by dia, n) as ate_aqui from pagas
  ),
  linhas as (
    -- como antes: o que passa do valor da OS (juros do cartão) e a parte do terceiro não contam
    select dia, greatest(least(valor, teto - (ate_aqui - valor)), 0) as valor from acumulado
    union all
    select o.data_execucao, least(o.valor_pago, o.teto)
    from os o where jsonb_array_length(o.pags) = 0 and o.valor_pago > 0
  )
  select dia, round(sum(valor), 2) from linhas where dia between p_inicio and p_fim group by dia order by dia
$$;

grant execute on function public.recebimentos_os(date, date, uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.resumo_financeiro(p_inicio date, p_fim date, p_praca uuid DEFAULT NULL::uuid)
 RETURNS TABLE(receita_os numeric, recebido_os numeric, a_receber_os numeric, entradas_avulsas numeric, saidas_pagas numeric, saidas_pendentes numeric, comissoes_a_pagar numeric, receita_terceirizado numeric, saldo numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with os as (
    -- faturado e a receber: OS feitas no período (pela data do serviço)
    select coalesce(sum(o.valor_empresa), 0) as receita,
           coalesce(sum(greatest(o.valor_empresa - least(o.valor_pago, o.valor_empresa), 0)), 0) as a_receber,
           coalesce(sum(o.comissao_valor) filter (where not o.comissao_paga), 0)
           + coalesce(sum(o.comissao2_valor) filter (where not o.comissao2_paga), 0) as comissoes
    from public.ordens_servico o
    join public.chamados c on c.id = o.chamado_id and c.excluido_em is null
    where o.empresa_id = public.minha_empresa() and o.data_execucao between p_inicio and p_fim
      and (p_praca is null or c.praca_id = p_praca)
  ),
  rec as (
    -- recebido: o dinheiro que entrou no período, de OS de qualquer data
    select coalesce(sum(valor), 0) as v from public.recebimentos_os(p_inicio, p_fim, p_praca)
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
  select os.receita, rec.v, os.a_receber, l.entradas, l.saidas_pagas, l.saidas_pend,
         os.comissoes, terc.v, rec.v + l.entradas + terc.v - l.saidas_pagas
  from os, rec, l, terc
$function$;
