-- 0029: pagamento dividido com parte a receber.
-- Uma linha de pagamento pode ser {"pendente": true, "vencimento": "yyyy-mm-dd"}:
-- o boleto/PIX/cartão que o cliente ainda vai pagar. Ela fica registrada na OS
-- (sai no documento com o vencimento) mas não conta em valor_pago — a OS fica
-- "parcial" até o financeiro registrar o recebimento.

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

  if new.comissao_percentual is null or (tg_op = 'UPDATE' and new.tecnico_id is distinct from old.tecnico_id) then
    select percentual_comissao into v_pct from public.tecnicos where id = new.tecnico_id;
    new.comissao_percentual := coalesce(v_pct, 0);
  end if;
  new.comissao_valor := round(new.total * new.comissao_percentual / 100, 2);

  return new;
end $function$;
