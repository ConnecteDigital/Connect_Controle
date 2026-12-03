-- 0025 — Nº da OS = Nº do chamado
-- A equipe manda a ficha no grupo com o número do chamado (CH-0026) e a OS
-- saía com a sequência própria de OS da praça (OS-0005). Agora a OS herda o
-- número do chamado. As OS emitidas desde 01/12 (numeração nova) são
-- renumeradas para o número do chamado delas.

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
    select coalesce(sum((p ->> 'valor')::numeric), 0) into new.valor_pago
    from jsonb_array_elements(new.pagamentos) p;
  end if;
  new.status_pagamento := case
    when new.total > 0 and new.valor_pago >= new.total then 'pago'
    when new.valor_pago > 0 then 'parcial'
    else new.status_pagamento  -- importação pode marcar 'pago' sem linhas
  end;

  if new.comissao_percentual is null or (tg_op = 'UPDATE' and new.tecnico_id is distinct from old.tecnico_id) then
    select percentual_comissao into v_pct from public.tecnicos where id = new.tecnico_id;
    new.comissao_percentual := coalesce(v_pct, 0);
  end if;
  new.comissao_valor := round(new.total * new.comissao_percentual / 100, 2);

  return new;
end $function$;

-- renumera as OS da numeração nova (OS-0001…) para o número do chamado.
-- Os triggers da OS travam o número; desliga só durante a troca.
alter table public.ordens_servico disable trigger user;

create temp table _renum as
select o.id, o.numero as antigo, 'OS-' || substr(c.numero, 4) as novo
from public.ordens_servico o
join public.chamados c on c.id = o.chamado_id
join public.empresas e on e.id = o.empresa_id
where o.created_at >= (e.config ->> 'numeracao_por_praca_desde')::timestamptz
  and c.numero ~ '^CH-[0-9]+$'
  and o.numero <> 'OS-' || substr(c.numero, 4);

-- dois passos para não colidir no índice único (OS-0005 ↔ OS-0026…)
update public.ordens_servico o set numero = r.id::text from _renum r where o.id = r.id;
update public.ordens_servico o set numero = r.novo from _renum r where o.id = r.id;

drop table _renum;
alter table public.ordens_servico enable trigger user;
