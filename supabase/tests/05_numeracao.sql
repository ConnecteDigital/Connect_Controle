-- Numeração: contador único até a data de corte; depois, um por praça
-- começando em 0001, sem colidir com os números antigos.
begin;
do $$
declare
  e uuid := (select empresa_id from public.sites group by 1 having count(distinct praca_id) >= 2 limit 1);
  p1 uuid; p2 uuid; n text; ch uuid; ch2 uuid; os_num text;
begin
  select praca_id into p1 from public.sites where empresa_id = e order by praca_id limit 1;
  select praca_id into p2 from public.sites where empresa_id = e and praca_id <> p1 order by praca_id limit 1;
  insert into public.sequencias (empresa_id, nome, valor) values (e, 'chamado', 33193), (e, 'os', 14440)
  on conflict (empresa_id, nome) do update set valor = excluded.valor;

  -- antes do corte: contador único, 6 dígitos
  update public.empresas set config = config || '{"numeracao_por_praca_desde": "2999-01-01T00:00:00-03:00"}' where id = e;
  n := public.numero_documento(e, p1, 'chamado', 'CH-');
  if n <> 'CH-033194' then raise exception 'antes do corte: %', n; end if;

  -- depois do corte: cada praça começa em 0001
  update public.empresas set config = config || '{"numeracao_por_praca_desde": "2000-01-01T00:00:00-03:00"}' where id = e;
  n := public.numero_documento(e, p1, 'chamado', 'CH-');
  if n <> 'CH-0001' then raise exception 'praça 1: % (config %)', n, (select config from public.empresas where id = e); end if;
  if public.numero_documento(e, p1, 'chamado', 'CH-') <> 'CH-0002' then raise exception 'praça 1 seq'; end if;
  if public.numero_documento(e, p2, 'chamado', 'CH-') <> 'CH-0001' then raise exception 'praça 2'; end if;
  if public.numero_documento(e, p1, 'os', 'OS-') <> 'OS-0001' then raise exception 'os praça 1'; end if;
  -- 10000 em diante sem zero à esquerda
  update public.sequencias set valor = 9999 where empresa_id = e and nome = 'os:' || p1;
  if public.numero_documento(e, p1, 'os', 'OS-') <> 'OS-10000' then raise exception '5 dígitos'; end if;

  -- mesmo número em praças diferentes pode; na mesma praça não
  insert into public.chamados (empresa_id, praca_id, marca_id, numero, canal)
  select e, p1, st.marca_id, 'CH-7777', 'whatsapp' from public.sites st where st.praca_id = p1 limit 1 returning id into ch;
  insert into public.chamados (empresa_id, praca_id, marca_id, numero, canal)
  select e, p2, st.marca_id, 'CH-7777', 'whatsapp' from public.sites st where st.praca_id = p2 limit 1 returning id into ch2;
  begin
    insert into public.chamados (empresa_id, praca_id, marca_id, numero, canal)
    select e, p1, st.marca_id, 'CH-7777', 'whatsapp' from public.sites st where st.praca_id = p1 limit 1;
    raise exception 'devia recusar número repetido na mesma praça';
  exception when unique_violation then null;
  end;

  -- mudou de praça: ganha o número da praça nova
  update public.chamados set praca_id = p2, marca_id = (select marca_id from public.sites where praca_id = p2 limit 1) where id = ch;
  select numero into n from public.chamados where id = ch;
  if n <> 'CH-0002' then raise exception 'troca de praça: %', n; end if;

  -- OS nasce com a praça e o número do chamado (CH-7777 → OS-7777)
  insert into public.ordens_servico (chamado_id) values (ch2) returning numero into os_num;
  if os_num <> 'OS-7777' or (select praca_id from public.ordens_servico where chamado_id = ch2) <> p2 then
    raise exception 'OS: % ', os_num;
  end if;
  -- o chamado que mudou de praça (agora CH-0002 em p2) → OS-0002
  insert into public.ordens_servico (chamado_id) values (ch) returning numero into os_num;
  if os_num <> 'OS-0002' then raise exception 'OS do chamado que trocou de praça: %', os_num; end if;
end $$;
rollback;
