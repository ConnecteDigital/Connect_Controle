-- 0016: numeração por praça (cada base com a sua).
-- A partir de empresas.config.numeracao_por_praca_desde (01/12/2026 00:00,
-- horário de Brasília) cada praça tem seu contador de chamados e de OS,
-- começando em 0001: CH-0001 do Rio e CH-0001 de Cuiabá convivem.
-- Antes disso continua o contador único (6 dígitos). Substitui o recomeço
-- único agendado na 0014.
-- Números antigos (CH-033193, OS-014440: 6 dígitos com 0 na frente) não
-- colidem com os novos (4 dígitos até 9999, 5 até 99999).

-- a OS guarda a praça em que foi numerada (para o número ser único por praça)
alter table public.ordens_servico add column if not exists praca_id uuid references public.pracas(id) on delete set null;
alter table public.ordens_servico disable trigger user;
update public.ordens_servico o set praca_id = c.praca_id
from public.chamados c where c.id = o.chamado_id and o.praca_id is null;
alter table public.ordens_servico enable trigger user;

drop index if exists public.chamados_numero;
create unique index chamados_numero on public.chamados (empresa_id, praca_id, numero);
drop index if exists public.ordens_servico_numero;
create unique index ordens_servico_numero on public.ordens_servico (empresa_id, praca_id, numero);

-- o recomeço único da 0014 sai: agora o recomeço é por praça
update public.sequencias set reiniciar_em = null where nome in ('chamado', 'os');

create or replace function public.numero_documento(p_empresa uuid, p_praca uuid, p_tipo text, p_prefixo text)
returns text language plpgsql security definer set search_path = public as $$
declare v bigint; v_desde timestamptz;
begin
  select nullif(config ->> 'numeracao_por_praca_desde', '')::timestamptz into v_desde
  from public.empresas where id = p_empresa;
  if p_praca is null or v_desde is null or now() < v_desde then
    return public.proximo_numero(p_empresa, p_tipo, p_prefixo);
  end if;
  insert into public.sequencias as s (empresa_id, nome, valor, digitos)
  values (p_empresa, p_tipo || ':' || p_praca, 1, 4)
  on conflict (empresa_id, nome) do update set valor = s.valor + 1
  returning valor into v;
  return p_prefixo || case when v < 10000 then lpad(v::text, 4, '0') else v::text end;
end $$;
revoke all on function public.numero_documento(uuid, uuid, text, text) from public, anon, authenticated;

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
      new.numero := public.numero_documento(new.empresa_id, new.praca_id, 'chamado', 'CH-');
    end if;
    if new.atendente_nome is null and new.atendente_id is not null then
      select nome into new.atendente_nome from public.profiles where id = new.atendente_id;
    end if;
  else
    -- imutáveis
    new.empresa_id := old.empresa_id;
    new.numero := old.numero;
    -- mudou de praça com a numeração nova: pega o número da praça nova
    if new.praca_id is distinct from old.praca_id and old.numero !~ '^CH-[0-9]{6}$' then
      new.numero := public.numero_documento(new.empresa_id, new.praca_id, 'chamado', 'CH-');
    end if;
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
    select empresa_id, praca_id into new.empresa_id, new.praca_id from public.chamados where id = new.chamado_id;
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

update public.empresas
set config = config || jsonb_build_object('numeracao_por_praca_desde', '2026-12-01T00:00:00-03:00')
where not (config ? 'numeracao_por_praca_desde');
