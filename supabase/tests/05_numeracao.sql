-- Numeração nova: recomeça em 0001 depois de reiniciar_em, sem colidir com os números antigos.
begin;
do $$
declare e uuid := (select id from public.empresas limit 1); n text;
begin
  -- (no banco local o seed cria a empresa depois das migrations)
  insert into public.sequencias (empresa_id, nome, valor, reiniciar_em) values
    (e, 'chamado', 0, null), (e, 'os', 0, timestamptz '2026-12-01 00:00:00-03')
  on conflict (empresa_id, nome) do nothing;
  -- antes do recomeço: segue o contador antigo com 6 dígitos
  update public.sequencias set valor = 33193, digitos = 6, reiniciar_em = now() + interval '1 hour' where empresa_id = e and nome = 'chamado';
  n := public.proximo_numero(e, 'chamado', 'CH-');
  if n <> 'CH-033194' then raise exception 'antes do recomeço: %', n; end if;
  -- passou da hora: recomeça
  update public.sequencias set reiniciar_em = now() - interval '1 second' where empresa_id = e and nome = 'chamado';
  n := public.proximo_numero(e, 'chamado', 'CH-');
  if n <> 'CH-0001' then raise exception 'recomeço: %', n; end if;
  n := public.proximo_numero(e, 'chamado', 'CH-');
  if n <> 'CH-0002' then raise exception 'depois do recomeço: %', n; end if;
  if (select reiniciar_em from public.sequencias where empresa_id = e and nome = 'chamado') is not null then
    raise exception 'reiniciar_em devia ter sido limpo';
  end if;
  -- 10000 em diante: sem zero à esquerda (não colide com CH-010000 antigo)
  update public.sequencias set valor = 9999 where empresa_id = e and nome = 'chamado';
  n := public.proximo_numero(e, 'chamado', 'CH-');
  if n <> 'CH-10000' then raise exception '5 dígitos: %', n; end if;
  -- OS agendada para o 01/12
  if (select reiniciar_em from public.sequencias where empresa_id = e and nome = 'os') <> timestamptz '2026-12-01 00:00:00-03' then
    raise exception 'OS sem recomeço agendado';
  end if;
end $$;
rollback;
