-- =====================================================================
-- 0052 · Plantão: serviço pago em parte entra com a parte já paga
--
-- Entra todo chamado pego no sábado ou domingo que virou serviço, com o
-- valor JÁ PAGO (feito e pago quando for). Pago pela metade: entra a
-- metade; a outra metade fica "aguardando pagamento" (fora_valor) e entra
-- sozinha quando o recebimento for lançado na OS. Nada pago: não entra.
-- Pegou na sexta e agendou pro sábado: não entra.
--
-- Valor = valor da empresa (sem terceiros) × parte paga do total da OS.
-- valor_os = valor da empresa cheio das OS que entram (para mostrar
-- "R$ 990 de R$ 1.980").
-- =====================================================================

drop function if exists public.plantao_fim_de_semana(date, date);

create function public.plantao_fim_de_semana(p_inicio date, p_fim date)
returns table (
  chamado_id uuid, numero text, data_contato date, fim_de_semana date, praca text, atendente_id uuid, atendente text,
  cliente text, problema text, status text,
  feito boolean, os_numeros text, tecnico text, data_execucao date, pago_em date, formas text, faturado numeric,
  valor_os numeric, fora_motivo text, fora_valor numeric
)
language sql stable set search_path = public as $$
  with ch as (
    select ch.*, (ch.data_contato - (extract(isodow from ch.data_contato)::int - 6))::date as sab
      from public.chamados ch
     where ch.empresa_id = (select public.minha_empresa())
       and ch.excluido_em is null and not ch.retorno
       and ch.data_contato between p_inicio and p_fim
       and extract(isodow from ch.data_contato) in (6, 7)
  ),
  base as (
    select os.chamado_id, os.numero, os.data_execucao, coalesce(os.valor_empresa, 0) as valor, t.nome as tecnico,
           coalesce(pg.ultimo, os.data_execucao) as ultimo_pg, pg.formas,
           case
             when os.status_pagamento = 'pago' and not coalesce(pg.pendente, false) then 1::numeric
             when coalesce(os.total, 0) <= 0 then 0::numeric
             else least(1, greatest(0, coalesce(os.valor_pago, 0) / os.total))
           end as fracao
      from public.ordens_servico os
      join ch on ch.id = os.chamado_id
      left join public.tecnicos t on t.id = os.tecnico_id
      left join lateral (
        select bool_or(coalesce((l->>'pendente')::boolean, false)) as pendente,
               max(coalesce(nullif(l->>'data', '')::date, os.data_execucao))
                 filter (where not coalesce((l->>'pendente')::boolean, false)) as ultimo,
               string_agg(distinct case l->>'metodo'
                   when 'pix' then 'Pix' when 'dinheiro' then 'Dinheiro' when 'cartao_credito' then 'Crédito'
                   when 'cartao_debito' then 'Débito' when 'boleto' then 'Boleto' else l->>'metodo' end, ', ')
                 filter (where not coalesce((l->>'pendente')::boolean, false)) as formas
          from jsonb_array_elements(case when jsonb_typeof(os.pagamentos) = 'array' then os.pagamentos else '[]'::jsonb end) l
         where coalesce((l->>'valor')::numeric, 0) > 0
      ) pg on true
  ),
  os as (
    select b.*, round(b.valor * b.fracao, 2) as pago, b.valor - round(b.valor * b.fracao, 2) as falta from base b
  )
  select ch.id, ch.numero, ch.data_contato, ch.sab,
         p.nome, ch.atendente_id, coalesce(nullif(trim(pr.nome), ''), nullif(trim(ch.atendente_nome), ''), 'Sem atendente'),
         nullif(trim(ch.nome_contato), ''), ch.problema, ch.status,
         coalesce(ok.qtd, 0) > 0, ok.numeros, ok.tecnicos, ok.execucao, ok.pago_em, ok.formas, coalesce(ok.pago, 0),
         coalesce(ok.valor, 0),
         case when coalesce(fora.falta, 0) > 0.009 then 'falta receber' end, coalesce(fora.falta, 0)
    from ch
    left join public.pracas p on p.id = ch.praca_id
    left join public.profiles pr on pr.id = ch.atendente_id
    left join lateral (
      select count(*) as qtd, string_agg(o.numero, ', ' order by o.numero) as numeros,
             string_agg(distinct o.tecnico, ', ') as tecnicos, max(o.data_execucao) as execucao,
             max(o.ultimo_pg) as pago_em, string_agg(distinct o.formas, ', ') as formas,
             sum(o.pago) as pago, sum(o.valor) as valor
        from os o where o.chamado_id = ch.id and o.fracao > 0
    ) ok on true
    left join lateral (
      select sum(o.falta) as falta from os o where o.chamado_id = ch.id
    ) fora on true
   order by ch.data_contato, ch.created_at
$$;

revoke execute on function public.plantao_fim_de_semana(date, date) from public, anon;
grant execute on function public.plantao_fim_de_semana(date, date) to authenticated;

notify pgrst, 'reload schema';
