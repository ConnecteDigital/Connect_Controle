-- =====================================================================
-- Connect Controle — estrutura do banco (migration inicial única)
-- =====================================================================
-- Modelo:
--   empresa (o cliente, ex.: rede SOS) → praças (Rio, Cuiabá...)
--   → sites = praça × marca (SOS / Desentope Rápido), cada um com telefone
--   → chamados (todo contato) → ordem de serviço (quando executado)
--
-- Regras de negócio que moram no banco (uma fonte só da verdade):
--   numeração CH-/OS-, turno (comercial/noite/fim de semana), região pelo
--   bairro/cidade, histórico de alterações, quem pode excluir, resumo do
--   painel e rankings.
--
-- Rodar inteiro no SQL Editor do Supabase (é idempotente onde dá).
-- Fuso dos cálculos "do dia": America/Sao_Paulo.
-- =====================================================================

-- No Supabase as extensões ficam no schema "extensions".
create schema if not exists extensions;
create extension if not exists unaccent with schema extensions;
create extension if not exists pg_trgm with schema extensions;
grant usage on schema extensions to anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- Utilitários
-- ---------------------------------------------------------------------

-- Só dígitos, sem DDI 55. "(21) 97171-1247" → "21971711247"
create or replace function public.normaliza_telefone(p text)
returns text
language sql immutable parallel safe
as $$
  select nullif(
    case
      when length(d) in (12, 13) and left(d, 2) = '55' then substr(d, 3)
      else d
    end, '')
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) s
$$;

-- Texto para comparação: sem acento, maiúsculo, espaços simples.
-- (unaccent não é immutable; o wrapper com dicionário fixo permite índice)
create or replace function public.normaliza_texto(p text)
returns text
language sql immutable parallel safe
as $$
  select nullif(upper(regexp_replace(trim(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(p, ''))), '\s+', ' ', 'g')), '')
$$;

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Empresa (cliente do Connect Controle) e usuários
-- ---------------------------------------------------------------------

create table if not exists public.empresas (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null,
  slug        text not null unique,
  -- configurações: horario_comercial, romaneio_modelo, etc.
  config      jsonb not null default '{}'::jsonb,
  ativo       boolean not null default true,
  created_at  timestamptz not null default now()
);

comment on column public.empresas.config is
  'horario_comercial: {"dias":[1,2,3,4,5],"inicio":"08:00","fim":"18:00"} (dias ISO: 1=seg..7=dom). romaneio_modelo: texto com {campos}.';

create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  empresa_id  uuid not null references public.empresas(id) on delete restrict,
  nome        text not null,
  -- atendente: lança e acompanha chamados
  -- gestor: tudo da empresa + cadastros + painel master
  -- admin: gestor + gerencia usuários
  papel       text not null default 'atendente' check (papel in ('atendente', 'gestor', 'admin')),
  ativo       boolean not null default true,
  created_at  timestamptz not null default now()
);

create index if not exists profiles_empresa on public.profiles (empresa_id);

-- Helpers de RLS (security definer para não recursar nas policies)
create or replace function public.minha_empresa()
returns uuid language sql stable security definer set search_path = public as $$
  select empresa_id from public.profiles where id = auth.uid() and ativo
$$;

create or replace function public.meu_papel()
returns text language sql stable security definer set search_path = public as $$
  select papel from public.profiles where id = auth.uid() and ativo
$$;

create or replace function public.sou_gestor()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select papel in ('gestor', 'admin') from public.profiles where id = auth.uid() and ativo), false)
$$;

-- Cria o profile quando o usuário é criado com metadata
-- { empresa_id, nome, papel } (via painel/admin API).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.raw_user_meta_data ? 'empresa_id' then
    insert into public.profiles (id, empresa_id, nome, papel)
    values (
      new.id,
      (new.raw_user_meta_data ->> 'empresa_id')::uuid,
      coalesce(new.raw_user_meta_data ->> 'nome', split_part(new.email, '@', 1)),
      coalesce(new.raw_user_meta_data ->> 'papel', 'atendente')
    )
    on conflict (id) do nothing;
  end if;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- Estrutura da rede: marcas, praças, sites, regiões
-- ---------------------------------------------------------------------

create table if not exists public.marcas (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresas(id) on delete cascade,
  nome        text not null,            -- "SOS Desentupidora", "Desentope Rápido"
  nome_curto  text not null,            -- "SOS", "Rápido" (chips, relatórios)
  cor         text,                     -- hex, para identificar no visual
  logo_url    text,
  ordem       int not null default 0,
  ativo       boolean not null default true,
  created_at  timestamptz not null default now(),
  unique (empresa_id, nome)
);

create table if not exists public.pracas (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresas(id) on delete cascade,
  nome        text not null,            -- "Rio de Janeiro"
  uf          text,
  cidades     text[] not null default '{}',  -- cidades atendidas (ajuda a sugerir praça pelo CEP)
  ordem       int not null default 0,
  ativo       boolean not null default true,
  created_at  timestamptz not null default now(),
  unique (empresa_id, nome)
);

-- Site = linha de atendimento de uma marca numa praça (tem telefone próprio).
create table if not exists public.sites (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresas(id) on delete cascade,
  praca_id    uuid not null references public.pracas(id) on delete cascade,
  marca_id    uuid not null references public.marcas(id) on delete cascade,
  telefone    text,
  url         text,
  ativo       boolean not null default true,
  created_at  timestamptz not null default now(),
  unique (praca_id, marca_id)
);

-- Regiões internas de uma praça (ex.: Rio → Zona Sul/Norte/Oeste/Baixada).
-- Só organização: não aparecem nos relatórios.
create table if not exists public.regioes (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresas(id) on delete cascade,
  praca_id    uuid not null references public.pracas(id) on delete cascade,
  nome        text not null,
  ordem       int not null default 0,
  unique (praca_id, nome)
);

-- Regras para descobrir a região pelo endereço.
-- tipo 'bairro' compara com o bairro; 'cidade' com a cidade.
-- Bairro tem prioridade sobre cidade.
create table if not exists public.regiao_regras (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresas(id) on delete cascade,
  regiao_id   uuid not null references public.regioes(id) on delete cascade,
  tipo        text not null check (tipo in ('bairro', 'cidade')),
  valor       text not null,            -- guardado normalizado (normaliza_texto)
  unique (regiao_id, tipo, valor)
);

create index if not exists regiao_regras_busca on public.regiao_regras (empresa_id, tipo, valor);

create or replace function public._regiao_regras_normaliza()
returns trigger language plpgsql as $$
begin
  new.valor := public.normaliza_texto(new.valor);
  return new;
end $$;

drop trigger if exists regiao_regras_normaliza on public.regiao_regras;
create trigger regiao_regras_normaliza before insert or update on public.regiao_regras
  for each row execute function public._regiao_regras_normaliza();

-- Região pelo endereço (bairro primeiro, depois cidade). Null se não achar.
create or replace function public.regiao_do_endereco(p_praca_id uuid, p_bairro text, p_cidade text)
returns uuid language sql stable as $$
  select r.id
  from public.regioes r
  join public.regiao_regras rr on rr.regiao_id = r.id
  where r.praca_id = p_praca_id
    and (
      (rr.tipo = 'bairro' and rr.valor = public.normaliza_texto(p_bairro))
      or (rr.tipo = 'cidade' and rr.valor = public.normaliza_texto(p_cidade))
    )
  order by (rr.tipo = 'bairro') desc
  limit 1
$$;

-- ---------------------------------------------------------------------
-- Cadastros de apoio: técnicos, problemas, serviços (catálogo), motivos
-- ---------------------------------------------------------------------

create table if not exists public.tecnicos (
  id                    uuid primary key default gen_random_uuid(),
  empresa_id            uuid not null references public.empresas(id) on delete cascade,
  praca_id              uuid references public.pracas(id) on delete set null,
  nome                  text not null,
  telefone              text,
  grupo_whatsapp_url    text,           -- link do grupo onde vai o romaneio
  percentual_comissao   numeric(5,2) not null default 0 check (percentual_comissao between 0 and 100),
  ativo                 boolean not null default true,
  created_at            timestamptz not null default now()
);

create index if not exists tecnicos_praca on public.tecnicos (empresa_id, praca_id);

-- "O que entupiu" (pia da cozinha, vaso, caixa de gordura...). Sugestões
-- rápidas no chamado; o chamado guarda o texto.
create table if not exists public.problemas (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresas(id) on delete cascade,
  nome        text not null,
  ordem       int not null default 0,
  ativo       boolean not null default true,
  unique (empresa_id, nome)
);

-- Catálogo de serviços da OS. modelo_texto monta a descrição sozinha:
-- "Desobstrução de {local} com {equipamento}, {quantidade} {unidade}..."
-- campos: lista dos {campos} que a atendente preenche além de qtd/valor.
create table if not exists public.servicos (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null references public.empresas(id) on delete cascade,
  nome            text not null,
  modelo_texto    text,
  campos          text[] not null default '{}',
  unidade         text not null default 'UN',   -- UN, M (metro), H...
  valor_padrao    numeric(12,2),
  ordem           int not null default 0,
  ativo           boolean not null default true,
  created_at      timestamptz not null default now(),
  unique (empresa_id, nome)
);

-- Motivos padronizados por status (por que ficou só em chamado, por que
-- cancelou...). 'erro' = não atendemos a região/serviço, contato errado.
create table if not exists public.motivos (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresas(id) on delete cascade,
  status      text not null check (status in ('chamado', 'orcamento', 'no_local', 'cancelado', 'terceirizado')),
  nome        text not null,
  ordem       int not null default 0,
  ativo       boolean not null default true,
  unique (empresa_id, status, nome)
);

-- ---------------------------------------------------------------------
-- Numeração por empresa
-- ---------------------------------------------------------------------

create table if not exists public.sequencias (
  empresa_id  uuid not null references public.empresas(id) on delete cascade,
  nome        text not null,
  valor       bigint not null default 0,
  primary key (empresa_id, nome)
);

create or replace function public.proxima_sequencia(p_empresa uuid, p_nome text)
returns bigint language plpgsql security definer set search_path = public as $$
declare v bigint;
begin
  insert into public.sequencias (empresa_id, nome, valor) values (p_empresa, p_nome, 1)
  on conflict (empresa_id, nome) do update set valor = public.sequencias.valor + 1
  returning valor into v;
  return v;
end $$;

revoke all on function public.proxima_sequencia(uuid, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Clientes
-- ---------------------------------------------------------------------

create table if not exists public.clientes (
  id                uuid primary key default gen_random_uuid(),
  empresa_id        uuid not null references public.empresas(id) on delete cascade,
  nome              text not null,
  telefone          text,                 -- como foi digitado
  telefone_norm     text generated always as (public.normaliza_telefone(telefone)) stored,
  telefone2         text,
  cpf_cnpj          text,
  email             text,
  cep               text,
  logradouro        text,
  numero            text,
  complemento       text,
  bairro            text,
  cidade            text,
  uf                text,
  referencia        text,
  negativado        boolean not null default false,   -- "clientes negativos"
  motivo_negativo   text,
  observacoes       text,
  created_by        uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- Um cliente por telefone na empresa (é a chave da detecção de duplicado).
create unique index if not exists clientes_telefone_unico
  on public.clientes (empresa_id, telefone_norm) where telefone_norm is not null;
create index if not exists clientes_nome_trgm
  on public.clientes using gin (public.normaliza_texto(nome) extensions.gin_trgm_ops);

drop trigger if exists clientes_updated_at on public.clientes;
create trigger clientes_updated_at before update on public.clientes
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Chamados (todo contato que chega)
-- ---------------------------------------------------------------------
-- Funil:
--   chamado → agendado → no_local → executado
--   chamado/no_local → orcamento (passou preço, não fechou)
--   qualquer um → cancelado (motivo) | terceirizado (passado a parceiro)
-- ---------------------------------------------------------------------

create table if not exists public.chamados (
  id                uuid primary key default gen_random_uuid(),
  empresa_id        uuid not null references public.empresas(id) on delete cascade,
  numero            text,                 -- CH-000001 (trigger)
  praca_id          uuid not null references public.pracas(id),
  marca_id          uuid not null references public.marcas(id),
  regiao_id         uuid references public.regioes(id) on delete set null,
  regiao_manual     boolean not null default false,
  cliente_id        uuid references public.clientes(id) on delete set null,

  -- contato
  canal             text not null default 'whatsapp' check (canal in ('whatsapp', 'ligacao')),
  data_contato      date not null default (now() at time zone 'America/Sao_Paulo')::date,
  hora_contato      time not null default date_trunc('minute', now() at time zone 'America/Sao_Paulo')::time,
  turno             text check (turno in ('comercial', 'noite', 'fim_de_semana')),
  turno_manual      boolean not null default false,
  nome_contato      text,
  telefone          text,
  telefone_norm     text generated always as (public.normaliza_telefone(telefone)) stored,

  -- endereço do serviço (cópia no momento do chamado)
  cep               text,
  logradouro        text,
  numero_endereco   text,
  complemento       text,
  bairro            text,
  cidade            text,
  uf                text,
  referencia        text,

  -- o quê e quando
  problema          text,                 -- "pia da cozinha"
  status            text not null default 'chamado'
                    check (status in ('chamado', 'orcamento', 'agendado', 'no_local', 'executado', 'terceirizado', 'cancelado')),
  motivo_id         uuid references public.motivos(id) on delete set null,
  motivo_obs        text,
  agendado_data     date,
  agendado_hora     time,
  tecnico_id        uuid references public.tecnicos(id) on delete set null,
  valor_orcamento   numeric(12,2),
  parceiro          text,                 -- terceirizado: para quem foi passado
  -- terceirizado: valor do serviço feito pelo parceiro e a parte da empresa (padrão 50%)
  valor_terceirizado      numeric(12,2),
  percentual_terceirizado numeric(5,2) not null default 50 check (percentual_terceirizado between 0 and 100),
  receita_terceirizado    numeric(12,2) generated always as (round(coalesce(valor_terceirizado, 0) * percentual_terceirizado / 100, 2)) stored,
  observacoes       text,
  pos_venda         boolean not null default false,
  romaneio_enviado_em timestamptz,

  -- importação de planilha / sistema antigo
  os_legado         text,
  origem_importacao text,

  -- autoria e exclusão lógica
  atendente_id      uuid default auth.uid() references public.profiles(id) on delete set null,
  atendente_nome    text,                 -- nome no momento (e nas importações)
  updated_by        uuid references public.profiles(id) on delete set null,
  excluido_em       timestamptz,
  excluido_por      uuid references public.profiles(id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),

  constraint chamados_site_fk foreign key (praca_id, marca_id) references public.sites (praca_id, marca_id),
  constraint chamados_agendado_tem_data check (status <> 'agendado' or agendado_data is not null)
);

create unique index if not exists chamados_numero on public.chamados (empresa_id, numero);
create index if not exists chamados_contexto on public.chamados (empresa_id, praca_id, marca_id, data_contato desc) where excluido_em is null;
create index if not exists chamados_telefone on public.chamados (empresa_id, telefone_norm, created_at desc) where excluido_em is null;
create index if not exists chamados_cliente on public.chamados (cliente_id);
create index if not exists chamados_agenda on public.chamados (empresa_id, agendado_data) where status = 'agendado' and excluido_em is null;

-- Turno pelo horário do contato e pelo horário comercial da empresa.
-- fim de semana: dia fora de "dias"; noite: dia útil fora do intervalo.
create or replace function public.turno_de(p_empresa uuid, p_data date, p_hora time)
returns text language sql stable as $$
  with cfg as (
    select coalesce(config -> 'horario_comercial', '{}'::jsonb) as h
    from public.empresas where id = p_empresa
  ), v as (
    select
      coalesce((select array_agg(x::int) from jsonb_array_elements_text(h -> 'dias') x), array[1,2,3,4,5]) as dias,
      coalesce((h ->> 'inicio')::time, '08:00') as inicio,
      coalesce((h ->> 'fim')::time, '18:00') as fim
    from cfg
  )
  select case
    when not (extract(isodow from p_data)::int = any (v.dias)) then 'fim_de_semana'
    when p_hora < v.inicio or p_hora >= v.fim then 'noite'
    else 'comercial'
  end
  from v
$$;

-- BEFORE INSERT/UPDATE: numeração, turno, região, telefone/cliente, autoria,
-- e proteção dos campos que ninguém pode mexer.
create or replace function public._chamados_before()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    if new.numero is null then
      new.numero := 'CH-' || lpad(public.proxima_sequencia(new.empresa_id, 'chamado')::text, 6, '0');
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
end $$;

drop trigger if exists chamados_before on public.chamados;
create trigger chamados_before before insert or update on public.chamados
  for each row execute function public._chamados_before();

-- ---------------------------------------------------------------------
-- Histórico de alterações do chamado (quem mudou o quê)
-- ---------------------------------------------------------------------

create table if not exists public.chamado_historico (
  id          bigint generated always as identity primary key,
  empresa_id  uuid not null references public.empresas(id) on delete cascade,
  chamado_id  uuid not null references public.chamados(id) on delete cascade,
  usuario_id  uuid references public.profiles(id) on delete set null,
  usuario_nome text,
  acao        text not null,      -- criado | status | editado | excluido | restaurado | os
  de          text,
  para        text,
  campos      text[],
  created_at  timestamptz not null default now()
);

create index if not exists chamado_historico_chamado on public.chamado_historico (chamado_id, created_at);

create or replace function public._chamados_historico()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_nome text := (select nome from public.profiles where id = auth.uid());
  v_campos text[];
begin
  if tg_op = 'INSERT' then
    insert into public.chamado_historico (empresa_id, chamado_id, usuario_id, usuario_nome, acao, para)
    values (new.empresa_id, new.id, v_uid, coalesce(v_nome, new.atendente_nome), 'criado', new.status);
    return new;
  end if;

  if new.excluido_em is distinct from old.excluido_em then
    insert into public.chamado_historico (empresa_id, chamado_id, usuario_id, usuario_nome, acao)
    values (new.empresa_id, new.id, v_uid, v_nome, case when new.excluido_em is null then 'restaurado' else 'excluido' end);
  end if;

  if new.status is distinct from old.status then
    insert into public.chamado_historico (empresa_id, chamado_id, usuario_id, usuario_nome, acao, de, para)
    values (new.empresa_id, new.id, v_uid, v_nome, 'status', old.status, new.status);
  end if;

  select array_agg(n.key order by n.key) into v_campos
  from jsonb_each(to_jsonb(new)) n
  join jsonb_each(to_jsonb(old)) o using (key)
  where n.value is distinct from o.value
    and n.key not in ('status', 'updated_at', 'updated_by', 'excluido_em', 'excluido_por', 'turno', 'regiao_id', 'telefone_norm');

  if v_campos is not null then
    insert into public.chamado_historico (empresa_id, chamado_id, usuario_id, usuario_nome, acao, campos)
    values (new.empresa_id, new.id, v_uid, v_nome, 'editado', v_campos);
  end if;

  return new;
end $$;

drop trigger if exists chamados_historico on public.chamados;
create trigger chamados_historico after insert or update on public.chamados
  for each row execute function public._chamados_historico();

-- ---------------------------------------------------------------------
-- Ordem de serviço (quando o chamado é executado)
-- ---------------------------------------------------------------------

create table if not exists public.ordens_servico (
  id                  uuid primary key default gen_random_uuid(),
  empresa_id          uuid not null references public.empresas(id) on delete cascade,
  chamado_id          uuid not null unique references public.chamados(id) on delete cascade,
  numero              text,                 -- OS-000001 (trigger)
  data_execucao       date not null default (now() at time zone 'America/Sao_Paulo')::date,
  tecnico_id          uuid references public.tecnicos(id) on delete set null,
  subtotal            numeric(12,2) not null default 0,
  desconto            numeric(12,2) not null default 0,
  total               numeric(12,2) not null default 0,
  -- pagamento dividido: [{"metodo":"pix|dinheiro|cartao_credito|cartao_debito|boleto","valor":100,"parcelas":1}]
  pagamentos          jsonb not null default '[]'::jsonb,
  status_pagamento    text not null default 'pendente' check (status_pagamento in ('pago', 'parcial', 'pendente')),
  valor_pago          numeric(12,2) not null default 0,
  garantia            text,
  observacoes         text,
  -- comissão do técnico (% do cadastro no momento da OS, sobre o total)
  comissao_percentual numeric(5,2),
  comissao_valor      numeric(12,2) not null default 0,
  comissao_paga       boolean not null default false,
  comissao_paga_em    date,
  created_by          uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create unique index if not exists ordens_servico_numero on public.ordens_servico (empresa_id, numero);
create index if not exists ordens_servico_data on public.ordens_servico (empresa_id, data_execucao);

create table if not exists public.os_itens (
  id              uuid primary key default gen_random_uuid(),
  os_id           uuid not null references public.ordens_servico(id) on delete cascade,
  servico_id      uuid references public.servicos(id) on delete set null,
  descricao       text not null,
  quantidade      numeric(12,2) not null default 1,
  unidade         text not null default 'UN',
  valor_unitario  numeric(12,2) not null default 0,
  total           numeric(12,2) generated always as (round(quantidade * valor_unitario, 2)) stored,
  ordem           int not null default 0
);

create index if not exists os_itens_os on public.os_itens (os_id);

-- Totais e comissão calculados pelo banco (o app só manda itens/desconto).
create or replace function public._os_before()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_itens numeric(12,2);
  v_pct numeric(5,2);
begin
  if tg_op = 'INSERT' then
    select empresa_id into new.empresa_id from public.chamados where id = new.chamado_id;
    if new.numero is null then
      new.numero := 'OS-' || lpad(public.proxima_sequencia(new.empresa_id, 'os')::text, 6, '0');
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
end $$;

drop trigger if exists os_before on public.ordens_servico;
create trigger os_before before insert or update on public.ordens_servico
  for each row execute function public._os_before();

-- Itens mudaram → recalcula a OS (toca o updated_at para disparar o trigger)
create or replace function public._os_itens_after()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.ordens_servico set updated_at = now()
  where id = coalesce(new.os_id, old.os_id);
  return null;
end $$;

drop trigger if exists os_itens_after on public.os_itens;
create trigger os_itens_after after insert or update or delete on public.os_itens
  for each row execute function public._os_itens_after();

-- OS criada → chamado vira executado e herda o técnico; registra no histórico.
create or replace function public._os_after()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update public.chamados
       set status = 'executado',
           tecnico_id = coalesce(new.tecnico_id, tecnico_id)
     where id = new.chamado_id and status <> 'executado';
    insert into public.chamado_historico (empresa_id, chamado_id, usuario_id, usuario_nome, acao, para)
    values (new.empresa_id, new.chamado_id, auth.uid(),
            (select nome from public.profiles where id = auth.uid()), 'os', new.numero);
  end if;
  return null;
end $$;

drop trigger if exists os_after on public.ordens_servico;
create trigger os_after after insert on public.ordens_servico
  for each row execute function public._os_after();

-- ---------------------------------------------------------------------
-- RPCs usadas pelo app
-- ---------------------------------------------------------------------

-- Cria (ou reaproveita pelo telefone) o cliente e abre o chamado numa
-- transação só. p = { praca_id, marca_id, canal, data_contato, hora_contato,
--   turno?, nome_contato, telefone, cep, logradouro, numero_endereco,
--   complemento, bairro, cidade, uf, referencia, problema, status,
--   agendado_data, agendado_hora, tecnico_id, valor_orcamento, motivo_id,
--   motivo_obs, parceiro, observacoes, cliente_id? }
create or replace function public.criar_chamado(p jsonb)
returns public.chamados
language plpgsql security invoker set search_path = public as $$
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
    agendado_hora, tecnico_id, valor_orcamento, motivo_id, motivo_obs, parceiro, valor_terceirizado,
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
    nullif(p ->> 'valor_orcamento', '')::numeric,
    nullif(p ->> 'motivo_id', '')::uuid,
    nullif(p ->> 'motivo_obs', ''),
    nullif(p ->> 'parceiro', ''),
    nullif(p ->> 'valor_terceirizado', '')::numeric,
    coalesce(nullif(p ->> 'percentual_terceirizado', '')::numeric, 50),
    nullif(p ->> 'observacoes', '')
  ) returning * into v_row;

  return v_row;
end $$;

-- Detecção de duplicado / ficha rápida pelo telefone.
-- Devolve o cliente (se houver), se é negativado, e os últimos chamados dele
-- em QUALQUER praça/marca (só o essencial), para avisar a atendente.
create or replace function public.buscar_por_telefone(p_telefone text)
returns jsonb
language sql stable security invoker set search_path = public as $$
  with t as (select public.normaliza_telefone(p_telefone) as tel),
  cli as (
    select c.* from public.clientes c, t
    where c.empresa_id = public.minha_empresa() and c.telefone_norm = t.tel
    limit 1
  ),
  ch as (
    select ch.id, ch.numero, ch.status, ch.data_contato, ch.hora_contato, ch.created_at,
           ch.problema, ch.bairro, ch.cidade, ch.atendente_nome,
           p.nome as praca, m.nome_curto as marca, ch.praca_id, ch.marca_id
    from public.chamados ch
    join public.pracas p on p.id = ch.praca_id
    join public.marcas m on m.id = ch.marca_id
    , t
    where ch.empresa_id = public.minha_empresa()
      and ch.excluido_em is null
      and (ch.telefone_norm = t.tel or ch.cliente_id = (select id from cli))
    order by ch.created_at desc
    limit 10
  )
  select jsonb_build_object(
    'telefone', (select tel from t),
    'cliente', (select to_jsonb(cli) from cli),
    'negativado', coalesce((select negativado from cli), false),
    'chamados', coalesce((select jsonb_agg(to_jsonb(ch) order by ch.created_at desc) from ch), '[]'::jsonb)
  )
$$;

-- Busca de cliente por nome (sem acento, parcial) ou telefone.
create or replace function public.buscar_clientes(p_q text, p_limite int default 10)
returns setof public.clientes
language sql stable security invoker set search_path = public as $$
  select c.*
  from public.clientes c
  where c.empresa_id = public.minha_empresa()
    and (
      public.normaliza_texto(c.nome) like '%' || public.normaliza_texto(p_q) || '%'
      or (length(public.normaliza_telefone(p_q)) >= 4 and c.telefone_norm like '%' || public.normaliza_telefone(p_q) || '%')
    )
  order by extensions.similarity(public.normaliza_texto(c.nome), public.normaliza_texto(p_q)) desc, c.created_at desc
  limit greatest(1, least(p_limite, 50))
$$;

-- Exclusão lógica (vai para a lixeira do gestor). Só quem criou ou gestor;
-- a checagem está no trigger _chamados_before. Restaurar: só gestor.
create or replace function public.excluir_chamado(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.chamados where id = p_id and empresa_id = public.minha_empresa()) then
    raise exception 'Chamado não encontrado.' using errcode = 'P0002';
  end if;
  update public.chamados set excluido_em = now() where id = p_id and excluido_em is null;
end $$;

create or replace function public.restaurar_chamado(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.sou_gestor() then
    raise exception 'Só gestor restaura chamado.' using errcode = '42501';
  end if;
  update public.chamados set excluido_em = null
  where id = p_id and empresa_id = public.minha_empresa();
end $$;

-- Resumo para o painel (um card por praça × marca).
-- Contagens pela data do contato; faturamento pela data de execução da OS.
-- É a ÚNICA fórmula de faturamento/ticket do sistema.
create or replace function public.resumo_pracas(
  p_inicio date, p_fim date,
  p_praca uuid default null, p_marca uuid default null
)
returns table (
  praca_id uuid, praca text, marca_id uuid, marca text,
  chamados bigint, em_chamado bigint, orcamentos bigint, agendados bigint, no_local bigint,
  executados bigint, terceirizados bigint, cancelados bigint,
  receita_terceirizado numeric,
  faturado numeric, recebido numeric, a_receber numeric, os_qtd bigint, ticket_medio numeric,
  taxa_conversao numeric
)
language sql stable security invoker set search_path = public as $$
  with s as (
    select s.praca_id, s.marca_id, p.nome as praca, m.nome_curto as marca, p.ordem as po, m.ordem as mo
    from public.sites s
    join public.pracas p on p.id = s.praca_id
    join public.marcas m on m.id = s.marca_id
    where s.empresa_id = public.minha_empresa() and s.ativo
      and (p_praca is null or s.praca_id = p_praca)
      and (p_marca is null or s.marca_id = p_marca)
  ),
  c as (
    select ch.praca_id, ch.marca_id,
      count(*) as chamados,
      count(*) filter (where status = 'chamado') as em_chamado,
      count(*) filter (where status = 'orcamento') as orcamentos,
      count(*) filter (where status = 'agendado') as agendados,
      count(*) filter (where status = 'no_local') as no_local,
      count(*) filter (where status = 'executado') as executados,
      count(*) filter (where status = 'terceirizado') as terceirizados,
      sum(receita_terceirizado) filter (where status = 'terceirizado') as receita_terceirizado,
      count(*) filter (where status = 'cancelado') as cancelados
    from public.chamados ch
    where ch.empresa_id = public.minha_empresa() and ch.excluido_em is null
      and ch.data_contato between p_inicio and p_fim
    group by 1, 2
  ),
  o as (
    select ch.praca_id, ch.marca_id,
      sum(os.total) as faturado,
      sum(least(os.valor_pago, os.total)) as recebido,
      count(*) as os_qtd
    from public.ordens_servico os
    join public.chamados ch on ch.id = os.chamado_id and ch.excluido_em is null
    where os.empresa_id = public.minha_empresa()
      and os.data_execucao between p_inicio and p_fim
    group by 1, 2
  )
  select s.praca_id, s.praca, s.marca_id, s.marca,
    coalesce(c.chamados, 0), coalesce(c.em_chamado, 0), coalesce(c.orcamentos, 0), coalesce(c.agendados, 0),
    coalesce(c.no_local, 0), coalesce(c.executados, 0), coalesce(c.terceirizados, 0), coalesce(c.cancelados, 0),
    coalesce(c.receita_terceirizado, 0),
    coalesce(o.faturado, 0), coalesce(o.recebido, 0), coalesce(o.faturado, 0) - coalesce(o.recebido, 0),
    coalesce(o.os_qtd, 0),
    case when coalesce(o.os_qtd, 0) > 0 then round(o.faturado / o.os_qtd, 2) else 0 end,
    case when coalesce(c.chamados, 0) > 0 then round(100.0 * c.executados / c.chamados, 1) else 0 end
  from s
  left join c on c.praca_id = s.praca_id and c.marca_id = s.marca_id
  left join o on o.praca_id = s.praca_id and o.marca_id = s.marca_id
  order by s.po, s.praca, s.mo
$$;

-- Rankings: p_dimensao = 'atendente' | 'tecnico' | 'praca' | 'marca' | 'servico'
-- (serviço = "o que entupiu"). Faturado/ticket pela OS; chamados pelo contato.
create or replace function public.ranking(
  p_dimensao text, p_inicio date, p_fim date,
  p_praca uuid default null, p_marca uuid default null
)
returns table (chave text, nome text, chamados bigint, executados bigint, faturado numeric, ticket_medio numeric, taxa_conversao numeric)
language sql stable security invoker set search_path = public as $$
  with base as (
    select ch.*,
      case p_dimensao
        when 'atendente' then coalesce(ch.atendente_id::text, 'nome:' || public.normaliza_texto(ch.atendente_nome))
        when 'tecnico' then ch.tecnico_id::text
        when 'praca' then ch.praca_id::text
        when 'marca' then ch.marca_id::text
        when 'servico' then public.normaliza_texto(ch.problema)
      end as k
    from public.chamados ch
    where ch.empresa_id = public.minha_empresa() and ch.excluido_em is null
      and (p_praca is null or ch.praca_id = p_praca)
      and (p_marca is null or ch.marca_id = p_marca)
  ),
  c as (
    select k, count(*) as chamados, count(*) filter (where status = 'executado') as executados
    from base where data_contato between p_inicio and p_fim and k is not null group by k
  ),
  o as (
    select b.k, sum(os.total) as faturado, count(*) as os_qtd
    from public.ordens_servico os join base b on b.id = os.chamado_id
    where os.data_execucao between p_inicio and p_fim and b.k is not null
    group by b.k
  ),
  nomes as (
    select k, max(case p_dimensao
      when 'atendente' then coalesce((select nome from public.profiles where id = b.atendente_id), b.atendente_nome)
      when 'tecnico' then (select nome from public.tecnicos where id = b.tecnico_id)
      when 'praca' then (select nome from public.pracas where id = b.praca_id)
      when 'marca' then (select nome_curto from public.marcas where id = b.marca_id)
      when 'servico' then initcap(lower(b.problema))
    end) as nome
    from base b where k is not null group by k
  )
  select coalesce(c.k, o.k), n.nome,
    coalesce(c.chamados, 0), coalesce(c.executados, 0), coalesce(o.faturado, 0),
    case when coalesce(o.os_qtd, 0) > 0 then round(o.faturado / o.os_qtd, 2) else 0 end,
    case when coalesce(c.chamados, 0) > 0 then round(100.0 * c.executados / c.chamados, 1) else 0 end
  from c full join o on o.k = c.k
  left join nomes n on n.k = coalesce(c.k, o.k)
  order by coalesce(o.faturado, 0) desc, coalesce(c.chamados, 0) desc
$$;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
-- Todo mundo enxerga só a própria empresa. O "contexto" praça × marca da
-- atendente é filtro de tela (ela troca à vontade, ex.: sábado).
-- Cadastros (marcas, praças, sites, regiões, técnicos, catálogos): escrita
-- só gestor/admin. Chamados: qualquer um da empresa cria e edita; excluir
-- (lógico) só quem criou ou gestor (trigger). DELETE físico: só gestor.
-- ---------------------------------------------------------------------

alter table public.empresas enable row level security;
alter table public.profiles enable row level security;
alter table public.marcas enable row level security;
alter table public.pracas enable row level security;
alter table public.sites enable row level security;
alter table public.regioes enable row level security;
alter table public.regiao_regras enable row level security;
alter table public.tecnicos enable row level security;
alter table public.problemas enable row level security;
alter table public.servicos enable row level security;
alter table public.motivos enable row level security;
alter table public.sequencias enable row level security;
alter table public.clientes enable row level security;
alter table public.chamados enable row level security;
alter table public.chamado_historico enable row level security;
alter table public.ordens_servico enable row level security;
alter table public.os_itens enable row level security;

-- empresas
drop policy if exists empresas_select on public.empresas;
create policy empresas_select on public.empresas for select using (id = public.minha_empresa());
drop policy if exists empresas_update on public.empresas;
create policy empresas_update on public.empresas for update
  using (id = public.minha_empresa() and public.sou_gestor())
  with check (id = public.minha_empresa());

-- profiles
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select using (empresa_id = public.minha_empresa());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update
  using (empresa_id = public.minha_empresa() and (id = auth.uid() or public.meu_papel() = 'admin'))
  with check (empresa_id = public.minha_empresa());

-- impede atendente de se promover
create or replace function public._profiles_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and public.meu_papel() is distinct from 'admin' then
    new.papel := old.papel;
    new.ativo := old.ativo;
    new.empresa_id := old.empresa_id;
  end if;
  return new;
end $$;
drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles
  for each row execute function public._profiles_guard();

-- cadastros: leitura da empresa, escrita de gestor
do $$
declare t text;
begin
  foreach t in array array['marcas', 'pracas', 'sites', 'regioes', 'regiao_regras', 'tecnicos', 'problemas', 'servicos', 'motivos']
  loop
    execute format('drop policy if exists %1$s_select on public.%1$s', t);
    execute format('create policy %1$s_select on public.%1$s for select using (empresa_id = public.minha_empresa())', t);
    execute format('drop policy if exists %1$s_write on public.%1$s', t);
    execute format('create policy %1$s_write on public.%1$s for all using (empresa_id = public.minha_empresa() and public.sou_gestor()) with check (empresa_id = public.minha_empresa() and public.sou_gestor())', t);
  end loop;
end $$;

-- sequencias: ninguém acessa direto (só via funções security definer)

-- clientes
drop policy if exists clientes_select on public.clientes;
create policy clientes_select on public.clientes for select using (empresa_id = public.minha_empresa());
drop policy if exists clientes_insert on public.clientes;
create policy clientes_insert on public.clientes for insert with check (empresa_id = public.minha_empresa());
drop policy if exists clientes_update on public.clientes;
create policy clientes_update on public.clientes for update
  using (empresa_id = public.minha_empresa()) with check (empresa_id = public.minha_empresa());
drop policy if exists clientes_delete on public.clientes;
create policy clientes_delete on public.clientes for delete using (empresa_id = public.minha_empresa() and public.sou_gestor());

-- chamados (excluídos só aparecem para gestor, na lixeira)
drop policy if exists chamados_select on public.chamados;
create policy chamados_select on public.chamados for select
  using (empresa_id = public.minha_empresa() and (excluido_em is null or public.sou_gestor()));
drop policy if exists chamados_insert on public.chamados;
create policy chamados_insert on public.chamados for insert
  with check (empresa_id = public.minha_empresa() and (atendente_id = auth.uid() or public.sou_gestor()));
drop policy if exists chamados_update on public.chamados;
create policy chamados_update on public.chamados for update
  using (empresa_id = public.minha_empresa() and (excluido_em is null or public.sou_gestor()))
  with check (empresa_id = public.minha_empresa());
drop policy if exists chamados_delete on public.chamados;
create policy chamados_delete on public.chamados for delete
  using (empresa_id = public.minha_empresa() and public.sou_gestor());

-- histórico: só leitura (escrito pelos triggers)
drop policy if exists chamado_historico_select on public.chamado_historico;
create policy chamado_historico_select on public.chamado_historico for select using (empresa_id = public.minha_empresa());

-- OS e itens
drop policy if exists ordens_servico_select on public.ordens_servico;
create policy ordens_servico_select on public.ordens_servico for select using (empresa_id = public.minha_empresa());
drop policy if exists ordens_servico_insert on public.ordens_servico;
create policy ordens_servico_insert on public.ordens_servico for insert
  with check (exists (select 1 from public.chamados c where c.id = chamado_id and c.empresa_id = public.minha_empresa()));
drop policy if exists ordens_servico_update on public.ordens_servico;
create policy ordens_servico_update on public.ordens_servico for update
  using (empresa_id = public.minha_empresa()) with check (empresa_id = public.minha_empresa());
drop policy if exists ordens_servico_delete on public.ordens_servico;
create policy ordens_servico_delete on public.ordens_servico for delete
  using (empresa_id = public.minha_empresa() and public.sou_gestor());

drop policy if exists os_itens_all on public.os_itens;
create policy os_itens_all on public.os_itens for all
  using (exists (select 1 from public.ordens_servico o where o.id = os_id and o.empresa_id = public.minha_empresa()))
  with check (exists (select 1 from public.ordens_servico o where o.id = os_id and o.empresa_id = public.minha_empresa()));

-- Comissão: só gestor marca como paga / muda percentual
create or replace function public._os_comissao_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.sou_gestor() then
    if tg_op = 'INSERT' then
      new.comissao_percentual := null;  -- vem do cadastro do técnico
      new.comissao_paga := false;
      new.comissao_paga_em := null;
    else
      if new.tecnico_id is not distinct from old.tecnico_id then
        new.comissao_percentual := old.comissao_percentual;
      end if;
      new.comissao_paga := old.comissao_paga;
      new.comissao_paga_em := old.comissao_paga_em;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists os_comissao_guard on public.ordens_servico;
drop trigger if exists os_a_comissao_guard on public.ordens_servico;
-- nome com "a_": triggers BEFORE rodam em ordem alfabética, este vem antes de os_before
create trigger os_a_comissao_guard before insert or update on public.ordens_servico
  for each row execute function public._os_comissao_guard();

-- Grants (Supabase já concede ao role authenticated; explícito por clareza)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on function public.criar_chamado(jsonb) to authenticated;
grant execute on function public.buscar_por_telefone(text) to authenticated;
grant execute on function public.buscar_clientes(text, int) to authenticated;
grant execute on function public.resumo_pracas(date, date, uuid, uuid) to authenticated;
grant execute on function public.ranking(text, date, date, uuid, uuid) to authenticated;
grant execute on function public.turno_de(uuid, date, time) to authenticated;
grant execute on function public.excluir_chamado(uuid) to authenticated;
grant execute on function public.restaurar_chamado(uuid) to authenticated;
grant execute on function public.regiao_do_endereco(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- Endurecimento (recomendações do Security Advisor do Supabase)
-- ---------------------------------------------------------------------
-- search_path fixo em todas as funções
alter function public.normaliza_telefone(text) set search_path = public;
alter function public.normaliza_texto(text) set search_path = public;
alter function public.set_updated_at() set search_path = public;
alter function public._regiao_regras_normaliza() set search_path = public;
alter function public.regiao_do_endereco(uuid, text, text) set search_path = public;
alter function public.turno_de(uuid, date, time) set search_path = public;

-- Ninguém sem login executa função nenhuma; funções internas e de trigger
-- não são chamáveis pela API (triggers continuam funcionando).
revoke execute on all functions in schema public from public, anon;
revoke execute on function
  public._chamados_before(), public._chamados_historico(), public._os_before(), public._os_after(),
  public._os_itens_after(), public._os_comissao_guard(), public._profiles_guard(),
  public._regiao_regras_normaliza(), public.set_updated_at(), public.handle_new_user(),
  public.proxima_sequencia(uuid, text)
from authenticated;

-- O que o app (usuário logado) usa:
grant execute on function
  public.minha_empresa(), public.meu_papel(), public.sou_gestor(),
  public.normaliza_telefone(text), public.normaliza_texto(text),
  public.criar_chamado(jsonb), public.buscar_por_telefone(text), public.buscar_clientes(text, int),
  public.resumo_pracas(date, date, uuid, uuid), public.ranking(text, date, date, uuid, uuid),
  public.turno_de(uuid, date, time), public.regiao_do_endereco(uuid, text, text),
  public.excluir_chamado(uuid), public.restaurar_chamado(uuid)
to authenticated;

-- funções novas também nascem fechadas para anon
alter default privileges in schema public revoke execute on functions from public, anon;

notify pgrst, 'reload schema';
