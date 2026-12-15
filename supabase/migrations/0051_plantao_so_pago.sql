-- =====================================================================
-- 0051 · Plantão: serviço com pagamento pendente não entra
--
-- Entra todo chamado pego no sábado ou domingo que virou serviço JÁ PAGO
-- (feito e pago quando for: pegou no sábado, fez na quinta, pagou na
-- terça: entra). OS com pagamento pendente ou parcial não entra; vem em
-- fora_motivo = 'pagamento pendente' / fora_valor para conferência.
-- Pegou na sexta e agendou pro sábado: não entra.
-- =====================================================================

create or replace function public.plantao_fim_de_semana(p_inicio date, p_fim date)
returns table (
  chamado_id uuid, numero text, data_contato date, fim_de_semana date, praca text, atendente_id uuid, atendente text,
  cliente text, problema text, status text,
  feito boolean, os_numeros text, tecnico text, data_execucao date, pago_em date, formas text, faturado numeric,
  fora_motivo text, fora_valor numeric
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
  os as (
    select os.chamado_id, os.numero, os.data_execucao, coalesce(os.valor_empresa, 0) as valor, t.nome as tecnico,
           coalesce(pg.ultimo, os.data_execucao) as ultimo_pg, pg.formas,
           os.status_pagamento = 'pago' and not coalesce(pg.pendente, false) as quitada,
           case when not (os.status_pagamento = 'pago' and not coalesce(pg.pendente, false)) then 'pagamento pendente' end as motivo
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
  )
  select ch.id, ch.numero, ch.data_contato, ch.sab,
         p.nome, ch.atendente_id, coalesce(nullif(trim(pr.nome), ''), nullif(trim(ch.atendente_nome), ''), 'Sem atendente'),
         nullif(trim(ch.nome_contato), ''), ch.problema, ch.status,
         coalesce(ok.qtd, 0) > 0, ok.numeros, ok.tecnicos, ok.execucao, ok.pago_em, ok.formas, coalesce(ok.valor, 0),
         fora.motivos, fora.valor
    from ch
    left join public.pracas p on p.id = ch.praca_id
    left join public.profiles pr on pr.id = ch.atendente_id
    left join lateral (
      select count(*) as qtd, string_agg(o.numero, ', ' order by o.numero) as numeros,
             string_agg(distinct o.tecnico, ', ') as tecnicos, max(o.data_execucao) as execucao,
             case when bool_and(o.quitada) then max(o.ultimo_pg) end as pago_em, string_agg(distinct o.formas, ', ') as formas, sum(o.valor) as valor
        from os o where o.chamado_id = ch.id and o.motivo is null
    ) ok on true
    left join lateral (
      select string_agg(distinct o.motivo, ', ') as motivos, sum(o.valor) as valor
        from os o where o.chamado_id = ch.id and o.motivo is not null
    ) fora on true
   order by ch.data_contato, ch.created_at
$$;

revoke execute on function public.plantao_fim_de_semana(date, date) from public, anon;
grant execute on function public.plantao_fim_de_semana(date, date) to authenticated;

notify pgrst, 'reload schema';
