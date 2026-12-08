-- nfse_resultado: grava a retenção que a Receita aceitou (quando a prefeitura
-- do serviço manda reter e o sistema ajustou na hora de emitir)
create or replace function public.nfse_resultado(p_nota uuid, p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_status text := p->>'status';
begin
  if not public.pode_emitir_nota() then raise exception 'Sem permissão para emitir nota'; end if;
  if v_status not in ('emitida', 'erro', 'processando') then raise exception 'Status inválido'; end if;
  update public.notas_fiscais n
     set status = v_status,
         dps_id = coalesce(p->>'dps_id', n.dps_id),
         numero = coalesce(p->>'numero', n.numero),
         chave_acesso = coalesce(p->>'chave_acesso', n.chave_acesso),
         xml = coalesce(p->>'xml', n.xml),
         mensagem = p->>'mensagem',
         emitida_em = case when v_status = 'emitida' then coalesce((p->>'emitida_em')::timestamptz, now()) else n.emitida_em end,
         provedor_ref = coalesce(p->>'chave_acesso', n.provedor_ref),
         iss_retido = coalesce((p->>'iss_retido')::boolean, n.iss_retido),
         aliquota = case when p ? 'iss_retido' then nullif(p->>'aliquota', '')::numeric else n.aliquota end,
         valor_iss = coalesce(nullif(p->>'valor_iss', '')::numeric, n.valor_iss),
         valor_liquido = coalesce(nullif(p->>'valor_liquido', '')::numeric, n.valor_liquido),
         atualizada_em = now()
   where n.id = p_nota and n.empresa_id = public.minha_empresa()
     -- nota emitida não volta atrás por aqui
     and n.status <> 'emitida';
  if not found then raise exception 'Nota não encontrada ou já emitida'; end if;

  -- guarda o CPF/CNPJ no cadastro do cliente, se ainda não tinha
  if v_status = 'emitida' then
    update public.clientes c
       set cpf_cnpj = n.tomador_doc
      from public.notas_fiscais n
      join public.ordens_servico o on o.id = n.os_id
      join public.chamados ch on ch.id = o.chamado_id
     where n.id = p_nota and c.id = ch.cliente_id and n.tomador_doc is not null
       and coalesce(c.cpf_cnpj, '') = '';
  end if;
end $$;

revoke all on function public.nfse_resultado(uuid, jsonb) from public, anon;
grant execute on function public.nfse_resultado(uuid, jsonb) to authenticated;
