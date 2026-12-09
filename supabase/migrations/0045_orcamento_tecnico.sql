-- Técnico que foi ao cliente e fez o orçamento (sai no PDF: o cliente
-- reconhece quem esteve lá). Ao aprovar, o chamado herda o técnico.
alter table public.orcamentos add column if not exists tecnico_id uuid references public.tecnicos(id) on delete set null;
alter table public.orcamentos add column if not exists tecnico2_id uuid references public.tecnicos(id) on delete set null;

CREATE OR REPLACE FUNCTION public.aprovar_orcamento(p_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  o public.orcamentos;
  v_chamado uuid;
begin
  select * into o from public.orcamentos where id = p_id and empresa_id = public.minha_empresa();
  if o.id is null then raise exception 'Orçamento não encontrado.' using errcode = 'P0002'; end if;
  if not public.pode_operar() then raise exception 'Sem permissão.' using errcode = '42501'; end if;

  v_chamado := o.chamado_id;
  if v_chamado is null then
    insert into public.chamados (empresa_id, praca_id, marca_id, cliente_id, nome_contato, telefone, cep, logradouro,
      numero_endereco, complemento, bairro, cidade, uf, referencia, problema, status, valor_orcamento, observacoes,
      tecnico_id, tecnico2_id)
    values (o.empresa_id, o.praca_id, o.marca_id, o.cliente_id, o.nome_contato, o.telefone, o.cep, o.logradouro,
      o.numero_endereco, o.complemento, o.bairro, o.cidade, o.uf, o.referencia, o.problema, 'chamado', o.total,
      'Orçamento ' || o.numero || ' aprovado', o.tecnico_id, o.tecnico2_id)
    returning id into v_chamado;
  else
    update public.chamados set valor_orcamento = o.total,
      status = case when status in ('orcamento', 'cancelado') then 'chamado' else status end,
      -- chamado ainda sem técnico: fica com o do orçamento
      tecnico2_id = case when tecnico_id is null then o.tecnico2_id else tecnico2_id end,
      tecnico_id = coalesce(tecnico_id, o.tecnico_id)
    where id = v_chamado;
  end if;

  update public.orcamentos set status = 'aprovado', chamado_id = v_chamado where id = p_id;
  return v_chamado;
end $function$;
