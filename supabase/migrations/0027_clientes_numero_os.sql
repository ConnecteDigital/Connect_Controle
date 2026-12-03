-- 0027: lista de clientes devolve o nº da última OS (ou do último chamado),
-- mostrado no lugar das iniciais do nome. Muda o retorno → drop + create.
drop function if exists public.listar_clientes(text, text, integer, integer);
CREATE OR REPLACE FUNCTION public.listar_clientes(p_q text DEFAULT NULL::text, p_filtro text DEFAULT 'todos'::text, p_limite integer DEFAULT 100, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, nome text, telefone text, telefone2 text, email text, cpf_cnpj text, cep text, logradouro text, numero text, complemento text, bairro text, cidade text, uf text, referencia text, negativado boolean, motivo_negativo text, observacoes text, created_at timestamp with time zone, chamados_qtd bigint, ultimo_contato date, ultimo_numero text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with por_numero as (
    -- nº da OS (OS-0016, 0016) ou do chamado (CH-0016) → cliente
    select ch.cliente_id from public.ordens_servico o
      join public.chamados ch on ch.id = o.chamado_id and ch.excluido_em is null
    where length(trim(coalesce(p_q, ''))) >= 3 and o.empresa_id = public.minha_empresa()
      and o.numero ilike '%' || trim(p_q) || '%'
    union
    select ch.cliente_id from public.chamados ch
    where length(trim(coalesce(p_q, ''))) >= 3 and ch.empresa_id = public.minha_empresa() and ch.excluido_em is null
      and ch.numero ilike '%' || trim(p_q) || '%'
  ),
  base as (
    select c.*,
      (select count(*) from public.chamados ch where ch.cliente_id = c.id and ch.excluido_em is null) as qtd,
      (select max(ch.data_contato) from public.chamados ch where ch.cliente_id = c.id and ch.excluido_em is null) as ultimo,
      -- nº da última OS do cliente (ou do último chamado, se ainda não tem OS)
      coalesce(
        (select o.numero from public.ordens_servico o join public.chamados ch on ch.id = o.chamado_id and ch.excluido_em is null
          where ch.cliente_id = c.id order by o.created_at desc limit 1),
        (select ch.numero from public.chamados ch where ch.cliente_id = c.id and ch.excluido_em is null
          order by ch.created_at desc limit 1)) as ult_num
    from public.clientes c
    where c.empresa_id = public.minha_empresa()
      and (coalesce(trim(p_q), '') = ''
        or public.normaliza_texto(c.nome) like '%' || public.normaliza_texto(p_q) || '%'
        or public.normaliza_texto(c.bairro) like '%' || public.normaliza_texto(p_q) || '%'
        or (length(public.normaliza_telefone(p_q)) >= 4 and c.telefone_norm like '%' || public.normaliza_telefone(p_q) || '%')
        or c.id in (select cliente_id from por_numero where cliente_id is not null))
      and (p_filtro is distinct from 'negativados' or c.negativado)
  )
  select b.id, b.nome, b.telefone, b.telefone2, b.email, b.cpf_cnpj,
    b.cep, b.logradouro, b.numero, b.complemento, b.bairro, b.cidade, b.uf, b.referencia,
    b.negativado, b.motivo_negativo, b.observacoes, b.created_at, b.qtd, b.ultimo, b.ult_num
  from base b
  where p_filtro is distinct from 'recorrentes' or b.qtd >= 2
  order by b.ultimo desc nulls last, b.created_at desc
  limit greatest(1, least(p_limite, 300)) offset greatest(0, p_offset)
$function$;
