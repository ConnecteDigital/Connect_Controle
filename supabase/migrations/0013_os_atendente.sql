-- 0013: nome da atendente que fechou o serviço na OS (documento impresso / link do cliente).
-- Mesma função de 0010, só acrescenta responsavel.atendente.
CREATE OR REPLACE FUNCTION public.os_publica(p_token uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'numero', o.numero,
    'data_execucao', o.data_execucao,
    'emitida_em', o.created_at,
    'cabecalho', jsonb_build_object(
      'marca', m.nome,
      'marca_curta', m.nome_curto,
      'cor', m.cor,
      'logo_url', m.logo_url,
      'praca', p.nome,
      'telefone_site', s.telefone,
      'razao', coalesce(nullif(trim(s.dados_os ->> 'razao'), ''), m.nome),
      'cnpj', nullif(trim(s.dados_os ->> 'cnpj'), ''),
      'endereco', nullif(trim(s.dados_os ->> 'endereco'), ''),
      'telefones', coalesce(nullif(trim(s.dados_os ->> 'telefones'), ''), s.telefone),
      'email', nullif(trim(s.dados_os ->> 'email'), ''),
      'site', coalesce(nullif(trim(s.dados_os ->> 'site'), ''), s.url),
      'rodape', coalesce(nullif(trim(s.dados_os ->> 'rodape'), ''), nullif(trim(s.dados_os ->> 'razao'), ''), m.nome)
    ),
    'cliente', jsonb_build_object(
      'nome', coalesce(nullif(trim(cl.nome), ''), nullif(trim(c.nome_contato), '')),
      'contato', nullif(trim(c.nome_contato), ''),
      'telefone', coalesce(nullif(trim(c.telefone), ''), cl.telefone),
      'cpf_cnpj', nullif(trim(cl.cpf_cnpj), ''),
      'endereco', nullif(concat_ws(' - ',
          nullif(concat_ws(', ', nullif(trim(c.logradouro), ''), nullif(trim(c.numero_endereco), '')), ''),
          nullif(trim(c.complemento), ''),
          nullif(trim(c.bairro), ''),
          nullif(concat_ws('/', nullif(trim(c.cidade), ''), nullif(trim(c.uf), '')), '')
        ), ''),
      'cep', nullif(trim(c.cep), '')
    ),
    'responsavel', jsonb_build_object(
      'tecnico', t.nome,
      'equipe', nullif(trim(o.equipe), ''),
      'atendente', nullif(trim(c.atendente_nome), '')
    ),
    'itens', coalesce((
      select jsonb_agg(jsonb_build_object(
               'descricao', i.descricao,
               'quantidade', i.quantidade,
               'unidade', i.unidade,
               'valor_unitario', i.valor_unitario,
               'total', i.total,
               'ordem', i.ordem) order by i.ordem, i.id)
      from public.os_itens i where i.os_id = o.id), '[]'::jsonb),
    'subtotal', o.subtotal,
    'desconto', o.desconto,
    'total', o.total,
    'dados_pagamento', nullif(trim(o.dados_pagamento), ''),
    'pagamentos', o.pagamentos,
    'status_pagamento', o.status_pagamento,
    'valor_pago', o.valor_pago,
    'garantia', nullif(trim(o.garantia), ''),
    'assinada', o.assinado_em is not null,
    'assinatura', case when o.assinado_em is null then null else jsonb_build_object(
      'assinado_em', o.assinado_em,
      'assinado_nome', o.assinado_nome,
      'assinado_documento', o.assinado_documento,
      'png', o.assinatura_png) end
  )
  from public.ordens_servico o
  join public.chamados c on c.id = o.chamado_id and c.excluido_em is null
  join public.marcas m on m.id = c.marca_id
  join public.pracas p on p.id = c.praca_id
  left join public.sites s on s.praca_id = c.praca_id and s.marca_id = c.marca_id
  left join public.clientes cl on cl.id = c.cliente_id
  left join public.tecnicos t on t.id = o.tecnico_id
  where p_token is not null and o.token_publico = p_token
$function$;
