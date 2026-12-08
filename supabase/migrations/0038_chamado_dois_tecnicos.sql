-- 0038: chamado com até 2 técnicos responsáveis (o 2º vai para a OS como tecnico2_id,
-- metade do serviço pra cada — ver 0037).
alter table public.chamados
  add column if not exists tecnico2_id uuid references public.tecnicos(id) on delete set null;

CREATE OR REPLACE FUNCTION public._chamado_tecnico2()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.tecnico_id is null and new.tecnico2_id is not null then
    new.tecnico_id := new.tecnico2_id;
    new.tecnico2_id := null;
  end if;
  if new.tecnico2_id = new.tecnico_id then new.tecnico2_id := null; end if;
  if new.tecnico2_id is not null and not exists (
       select 1 from public.tecnicos where id = new.tecnico2_id and empresa_id = new.empresa_id) then
    raise exception 'Técnico inválido.' using errcode = '23503';
  end if;
  return new;
end $function$;

drop trigger if exists chamados_c_tecnico2 on public.chamados;
create trigger chamados_c_tecnico2 before insert or update of tecnico_id, tecnico2_id on public.chamados
  for each row execute function public._chamado_tecnico2();

-- novo chamado já com os 2 técnicos
CREATE OR REPLACE FUNCTION public.criar_chamado(p jsonb)
 RETURNS chamados
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_empresa uuid := public.minha_empresa();
  v_cliente uuid := nullif(p ->> 'cliente_id', '')::uuid;
  v_tel text := public.normaliza_telefone(p ->> 'telefone');
  v_row public.chamados;
begin
  if v_empresa is null then
    raise exception 'Usuário sem empresa.' using errcode = '42501';
  end if;

  if v_cliente is null and v_tel is not null then
    select id into v_cliente from public.clientes where empresa_id = v_empresa and telefone_norm = v_tel;
  end if;

  if v_cliente is null and coalesce(nullif(trim(p ->> 'nome_contato'), ''), v_tel) is not null then
    insert into public.clientes (empresa_id, nome, telefone, cep, logradouro, numero, complemento, bairro, cidade, uf, referencia)
    values (v_empresa,
            coalesce(nullif(trim(p ->> 'nome_contato'), ''), 'Cliente ' || v_tel),
            p ->> 'telefone', p ->> 'cep', p ->> 'logradouro', p ->> 'numero_endereco',
            p ->> 'complemento', p ->> 'bairro', p ->> 'cidade', p ->> 'uf', p ->> 'referencia')
    returning id into v_cliente;
  elsif v_cliente is not null then
    -- completa o cadastro com o que veio de novo (não apaga o que já tinha)
    update public.clientes c set
      cep = coalesce(nullif(p ->> 'cep', ''), c.cep),
      logradouro = coalesce(nullif(p ->> 'logradouro', ''), c.logradouro),
      numero = coalesce(nullif(p ->> 'numero_endereco', ''), c.numero),
      complemento = coalesce(nullif(p ->> 'complemento', ''), c.complemento),
      bairro = coalesce(nullif(p ->> 'bairro', ''), c.bairro),
      cidade = coalesce(nullif(p ->> 'cidade', ''), c.cidade),
      uf = coalesce(nullif(p ->> 'uf', ''), c.uf),
      referencia = coalesce(nullif(p ->> 'referencia', ''), c.referencia)
    where c.id = v_cliente;
  end if;

  insert into public.chamados (
    empresa_id, praca_id, marca_id, cliente_id, canal, data_contato, hora_contato,
    turno, turno_manual, nome_contato, telefone, cep, logradouro, numero_endereco,
    complemento, bairro, cidade, uf, referencia, problema, status, agendado_data,
    agendado_hora, tecnico_id, tecnico2_id, valor_orcamento, motivo_id, motivo_obs, parceiro, valor_terceirizado,
    percentual_terceirizado, observacoes
  ) values (
    v_empresa,
    (p ->> 'praca_id')::uuid,
    (p ->> 'marca_id')::uuid,
    v_cliente,
    coalesce(nullif(p ->> 'canal', ''), 'whatsapp'),
    coalesce(nullif(p ->> 'data_contato', '')::date, (now() at time zone 'America/Sao_Paulo')::date),
    coalesce(nullif(p ->> 'hora_contato', '')::time, date_trunc('minute', now() at time zone 'America/Sao_Paulo')::time),
    nullif(p ->> 'turno', ''),
    nullif(p ->> 'turno', '') is not null,
    nullif(trim(p ->> 'nome_contato'), ''),
    nullif(p ->> 'telefone', ''),
    nullif(p ->> 'cep', ''), nullif(p ->> 'logradouro', ''), nullif(p ->> 'numero_endereco', ''),
    nullif(p ->> 'complemento', ''), nullif(p ->> 'bairro', ''), nullif(p ->> 'cidade', ''),
    nullif(p ->> 'uf', ''), nullif(p ->> 'referencia', ''),
    nullif(p ->> 'problema', ''),
    coalesce(nullif(p ->> 'status', ''), 'chamado'),
    nullif(p ->> 'agendado_data', '')::date,
    nullif(p ->> 'agendado_hora', '')::time,
    nullif(p ->> 'tecnico_id', '')::uuid,
    nullif(p ->> 'tecnico2_id', '')::uuid,
    nullif(p ->> 'valor_orcamento', '')::numeric,
    nullif(p ->> 'motivo_id', '')::uuid,
    nullif(p ->> 'motivo_obs', ''),
    nullif(p ->> 'parceiro', ''),
    nullif(p ->> 'valor_terceirizado', '')::numeric,
    coalesce(nullif(p ->> 'percentual_terceirizado', '')::numeric, 50),
    nullif(p ->> 'observacoes', '')
  ) returning * into v_row;

  return v_row;
end $function$;
