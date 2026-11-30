-- =====================================================================
-- OS virtual: documento da ordem de serviço para o cliente ver e assinar
-- pelo celular (link público com token), no mesmo formato da OS impressa
-- do sistema antigo.
--
--   sites.dados_os           cabeçalho do documento por praça × marca
--   ordens_servico.token_*   link público + assinatura do cliente
--   os_publica(token)        tudo para montar o documento (anon pode)
--   assinar_os(token, ...)   grava a assinatura uma única vez (anon pode)
--
-- O anon NÃO lê tabela nenhuma: só essas duas funções, e só com o token.
-- Idempotente.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Cabeçalho da OS por site (praça × marca)
-- {razao, cnpj, endereco, telefones, email, site, rodape}
-- ---------------------------------------------------------------------
alter table public.sites add column if not exists dados_os jsonb not null default '{}'::jsonb;

comment on column public.sites.dados_os is
  'Cabeçalho da OS impressa/virtual: {"razao","cnpj","endereco","telefones","email","site","rodape"} (texto livre). Vazio = usa nome da marca e telefone do site.';

-- Padrão com o que já se sabe (nome da marca, telefone e endereço do site);
-- o resto o master preenche em Configurações → Praças e sites.
update public.sites s
   set dados_os = jsonb_strip_nulls(jsonb_build_object(
         'razao', m.nome,
         'telefones', s.telefone,
         'site', s.url,
         'rodape', m.nome))
  from public.marcas m
 where m.id = s.marca_id
   and s.dados_os = '{}'::jsonb;

-- ---------------------------------------------------------------------
-- Ordem de serviço: link público, assinatura e campos do documento
-- ---------------------------------------------------------------------
alter table public.ordens_servico add column if not exists token_publico uuid not null default gen_random_uuid();
alter table public.ordens_servico add column if not exists assinatura_png text;        -- data URL (image/png)
alter table public.ordens_servico add column if not exists assinado_em timestamptz;
alter table public.ordens_servico add column if not exists assinado_nome text;
alter table public.ordens_servico add column if not exists assinado_documento text;
alter table public.ordens_servico add column if not exists assinado_ip text;
-- (também na 0011; "if not exists" deixa rodar as duas em qualquer ordem)
alter table public.ordens_servico add column if not exists dados_pagamento text;   -- "PAGAMENTO EFETUADO VIA BOLETO 11/08/2026"
alter table public.ordens_servico add column if not exists equipe text;            -- outros técnicos/ajudantes: "Roger, Lucas"

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'ordens_servico_token_publico_key') then
    alter table public.ordens_servico add constraint ordens_servico_token_publico_key unique (token_publico);
  end if;
end $$;

-- A assinatura só é gravada por assinar_os (security definer). Quem está
-- logado não pode forjar nem apagar a assinatura pelo update comum.
create or replace function public._os_assinatura_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and coalesce(current_setting('app.assinando_os', true), '') <> 'sim' then
    if tg_op = 'INSERT' then
      new.assinatura_png := null;
      new.assinado_em := null;
      new.assinado_nome := null;
      new.assinado_documento := null;
      new.assinado_ip := null;
    else
      new.token_publico := old.token_publico;
      new.assinatura_png := old.assinatura_png;
      new.assinado_em := old.assinado_em;
      new.assinado_nome := old.assinado_nome;
      new.assinado_documento := old.assinado_documento;
      new.assinado_ip := old.assinado_ip;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists os_b_assinatura_guard on public.ordens_servico;
create trigger os_b_assinatura_guard before insert or update on public.ordens_servico
  for each row execute function public._os_assinatura_guard();

revoke execute on function public._os_assinatura_guard() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- os_publica(token): o documento inteiro em jsonb (null se o token não vale)
-- ---------------------------------------------------------------------
create or replace function public.os_publica(p_token uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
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
      'equipe', nullif(trim(o.equipe), '')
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
$$;

-- ---------------------------------------------------------------------
-- assinar_os: grava a assinatura do cliente (uma vez só)
-- p_ip é opcional (o app manda o IP de quem abriu o link; é só registro).
-- ---------------------------------------------------------------------
drop function if exists public.assinar_os(uuid, text, text, text);
create or replace function public.assinar_os(p_token uuid, p_nome text, p_documento text, p_png text, p_ip text default null)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_os public.ordens_servico;
  v_nome text := nullif(regexp_replace(trim(coalesce(p_nome, '')), '\s+', ' ', 'g'), '');
  v_doc text := nullif(trim(coalesce(p_documento, '')), '');
  v_ip text := left(nullif(trim(coalesce(p_ip,
                 split_part(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-forwarded-for', ',', 1), '')), ''), 60);
  v_quando timestamptz := now();
begin
  if p_token is null then
    raise exception 'Link de assinatura inválido.' using errcode = '22023';
  end if;
  if v_nome is null or length(v_nome) < 3 then
    raise exception 'Informe o nome completo de quem assina.' using errcode = '22023';
  end if;
  if length(v_nome) > 120 then
    raise exception 'Nome muito longo.' using errcode = '22023';
  end if;
  if v_doc is not null and length(v_doc) > 30 then
    raise exception 'CPF/CNPJ inválido.' using errcode = '22023';
  end if;
  if p_png is null or left(p_png, 22) <> 'data:image/png;base64,' then
    raise exception 'Assinatura inválida.' using errcode = '22023';
  end if;
  if length(p_png) < 200 then
    raise exception 'Faça a assinatura no quadro.' using errcode = '22023';
  end if;
  if length(p_png) > 400 * 1024 then
    raise exception 'Assinatura muito grande. Limpe e assine de novo.' using errcode = '22023';
  end if;
  if substr(p_png, 23) !~ '^[A-Za-z0-9+/]+={0,2}$' then
    raise exception 'Assinatura inválida.' using errcode = '22023';
  end if;

  select o.* into v_os
    from public.ordens_servico o
    join public.chamados c on c.id = o.chamado_id and c.excluido_em is null
   where o.token_publico = p_token
   for update of o;
  if not found then
    raise exception 'Ordem de serviço não encontrada.' using errcode = 'P0002';
  end if;
  if v_os.assinado_em is not null then
    raise exception 'Esta ordem de serviço já foi assinada.' using errcode = '23505';
  end if;

  perform set_config('app.assinando_os', 'sim', true);
  update public.ordens_servico
     set assinatura_png = p_png,
         assinado_em = v_quando,
         assinado_nome = v_nome,
         assinado_documento = v_doc,
         assinado_ip = v_ip
   where id = v_os.id;
  perform set_config('app.assinando_os', '', true);

  insert into public.chamado_historico (empresa_id, chamado_id, usuario_id, usuario_nome, acao, de, para)
  values (v_os.empresa_id, v_os.chamado_id, null, v_nome, 'os', v_os.numero, 'assinada');

  return jsonb_build_object('ok', true, 'assinado_em', v_quando, 'assinado_nome', v_nome);
end $$;

-- Só essas duas ficam abertas para quem não tem login.
revoke all on function public.os_publica(uuid) from public;
revoke all on function public.assinar_os(uuid, text, text, text, text) from public;
grant execute on function public.os_publica(uuid) to anon, authenticated;
grant execute on function public.assinar_os(uuid, text, text, text, text) to anon, authenticated;
