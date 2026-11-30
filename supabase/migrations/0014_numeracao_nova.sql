-- 0014: numeração nova a partir de 01/12/2026 00:00 (horário de Brasília).
-- Chamados e OS recomeçam em 0001 (CH-0001, OS-0001), um contador só para a
-- empresa (todas as bases). Os números antigos (CH-033193, OS-014440: sempre
-- 6 dígitos começando com 0) continuam valendo e nunca colidem com os novos:
-- 0001..9999 têm 4 dígitos, 10000..99999 têm 5 e de 100000 em diante o
-- primeiro dígito não é 0.
-- O recomeço é feito pelo próprio banco no primeiro número pedido depois de
-- sequencias.reiniciar_em (nada para rodar à meia-noite).

alter table public.sequencias add column if not exists reiniciar_em timestamptz;
alter table public.sequencias add column if not exists digitos int not null default 6;

create or replace function public.proximo_numero(p_empresa uuid, p_nome text, p_prefixo text)
returns text language plpgsql security definer set search_path = public as $$
declare v bigint; d int;
begin
  insert into public.sequencias as s (empresa_id, nome, valor) values (p_empresa, p_nome, 1)
  on conflict (empresa_id, nome) do update set
    valor        = case when s.reiniciar_em is not null and now() >= s.reiniciar_em then 1 else s.valor + 1 end,
    digitos      = case when s.reiniciar_em is not null and now() >= s.reiniciar_em then 4 else s.digitos end,
    reiniciar_em = case when s.reiniciar_em is not null and now() >= s.reiniciar_em then null else s.reiniciar_em end
  returning valor, digitos into v, d;
  return p_prefixo || case when length(v::text) >= d then v::text else lpad(v::text, d, '0') end;
end $$;
revoke all on function public.proximo_numero(uuid, text, text) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public._chamados_before()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    if new.numero is null then
      new.numero := public.proximo_numero(new.empresa_id, 'chamado', 'CH-');
    end if;
    if new.atendente_nome is null and new.atendente_id is not null then
      select nome into new.atendente_nome from public.profiles where id = new.atendente_id;
    end if;
  else
    -- imutáveis
    new.empresa_id := old.empresa_id;
    new.numero := old.numero;
    new.atendente_id := old.atendente_id;
    new.created_at := old.created_at;
    -- excluir/restaurar: só gestor ou quem criou
    if new.excluido_em is distinct from old.excluido_em then
      if v_uid is not null and not (public.sou_gestor() or old.atendente_id = v_uid) then
        raise exception 'Só quem criou o chamado ou um gestor pode excluí-lo.' using errcode = '42501';
      end if;
      new.excluido_por := case when new.excluido_em is null then null else v_uid end;
    end if;
    new.updated_by := coalesce(v_uid, new.updated_by);
    new.updated_at := now();
  end if;

  if not new.turno_manual or new.turno is null then
    new.turno := public.turno_de(new.empresa_id, new.data_contato, new.hora_contato);
  end if;

  if not new.regiao_manual then
    new.regiao_id := public.regiao_do_endereco(new.praca_id, new.bairro, new.cidade);
  end if;

  if new.status = 'agendado' and new.agendado_data is null then
    raise exception 'Chamado agendado precisa de data.' using errcode = '23514';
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
begin
  if tg_op = 'INSERT' then
    select empresa_id into new.empresa_id from public.chamados where id = new.chamado_id;
    if new.numero is null then
      new.numero := public.proximo_numero(new.empresa_id, 'os', 'OS-');
    end if;
  else
    new.empresa_id := old.empresa_id;
    new.numero := old.numero;
    new.chamado_id := old.chamado_id;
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

-- agenda o recomeço de chamados e OS de todas as empresas
insert into public.sequencias (empresa_id, nome, valor)
select e.id, n.nome, 0 from public.empresas e cross join (values ('chamado'), ('os')) n(nome)
on conflict (empresa_id, nome) do nothing;
update public.sequencias set reiniciar_em = timestamptz '2026-12-01 00:00:00-03:00'
where nome in ('chamado', 'os') and digitos = 6 and reiniciar_em is null;
