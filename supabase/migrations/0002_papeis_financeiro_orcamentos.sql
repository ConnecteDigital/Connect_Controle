-- =====================================================================
-- Connect Controle — 0002: papéis por função, orçamentos, financeiro,
-- comissões e notas fiscais (estrutura). Rodar depois da 0001.
-- =====================================================================
--
-- Papéis (profiles.papel):
--   master       → tudo, inclusive usuários, técnicos e configurações
--   atendente    → chamados, agenda, orçamentos, clientes, OS
--   financeiro   → financeiro, OS (pagamento), comissões, notas, relatórios
--   visualizador → só leitura (painel e relatórios)
-- Os antigos 'gestor' e 'admin' viram 'master'.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Papéis
-- ---------------------------------------------------------------------
alter table public.profiles drop constraint if exists profiles_papel_check;
update public.profiles set papel = 'master' where papel in ('gestor', 'admin');
alter table public.profiles
  add constraint profiles_papel_check check (papel in ('master', 'atendente', 'financeiro', 'visualizador'));

-- sou_gestor() continua existindo (usada nas policies da 0001) e passa a
-- significar "master".
create or replace function public.sou_gestor()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select papel = 'master' from public.profiles where id = auth.uid() and ativo), false)
$$;

-- pode lançar/editar chamados, clientes, OS e orçamentos
create or replace function public.pode_operar()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select papel in ('master', 'atendente') from public.profiles where id = auth.uid() and ativo), false)
$$;

-- pode mexer no financeiro (lançamentos, pagamento de OS, comissões, notas)
create or replace function public.pode_financeiro()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select papel in ('master', 'financeiro') from public.profiles where id = auth.uid() and ativo), false)
$$;

-- novo usuário sem papel informado vira atendente (trigger da 0001)
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.raw_user_meta_data ? 'empresa_id' then
    insert into public.profiles (id, empresa_id, nome, papel)
    values (
      new.id,
      (new.raw_user_meta_data ->> 'empresa_id')::uuid,
      coalesce(new.raw_user_meta_data ->> 'nome', split_part(new.email, '@', 1)),
      case when new.raw_user_meta_data ->> 'papel' in ('master', 'atendente', 'financeiro', 'visualizador')
           then new.raw_user_meta_data ->> 'papel' else 'atendente' end
    )
    on conflict (id) do nothing;
  end if;
  return new;
end $$;

-- só master muda papel/ativo de alguém
create or replace function public._profiles_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.sou_gestor() then
    new.papel := old.papel;
    new.ativo := old.ativo;
    new.empresa_id := old.empresa_id;
  end if;
  return new;
end $$;

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update
  using (empresa_id = public.minha_empresa() and (id = auth.uid() or public.sou_gestor()))
  with check (empresa_id = public.minha_empresa());

-- Escrita por papel nas tabelas da operação (leitura continua da empresa toda)
drop policy if exists clientes_insert on public.clientes;
create policy clientes_insert on public.clientes for insert
  with check (empresa_id = public.minha_empresa() and public.pode_operar());
drop policy if exists clientes_update on public.clientes;
create policy clientes_update on public.clientes for update
  using (empresa_id = public.minha_empresa() and public.pode_operar())
  with check (empresa_id = public.minha_empresa());

drop policy if exists chamados_insert on public.chamados;
create policy chamados_insert on public.chamados for insert
  with check (empresa_id = public.minha_empresa() and public.pode_operar()
              and (atendente_id = auth.uid() or public.sou_gestor()));
drop policy if exists chamados_update on public.chamados;
create policy chamados_update on public.chamados for update
  using (empresa_id = public.minha_empresa() and public.pode_operar() and (excluido_em is null or public.sou_gestor()))
  with check (empresa_id = public.minha_empresa());

drop policy if exists ordens_servico_insert on public.ordens_servico;
create policy ordens_servico_insert on public.ordens_servico for insert
  with check (public.pode_operar() and exists (select 1 from public.chamados c where c.id = chamado_id and c.empresa_id = public.minha_empresa()));
drop policy if exists ordens_servico_update on public.ordens_servico;
create policy ordens_servico_update on public.ordens_servico for update
  using (empresa_id = public.minha_empresa() and (public.pode_operar() or public.pode_financeiro()))
  with check (empresa_id = public.minha_empresa());

drop policy if exists os_itens_all on public.os_itens;
create policy os_itens_select on public.os_itens for select
  using (exists (select 1 from public.ordens_servico o where o.id = os_id and o.empresa_id = public.minha_empresa()));
create policy os_itens_write on public.os_itens for all
  using (public.pode_operar() and exists (select 1 from public.ordens_servico o where o.id = os_id and o.empresa_id = public.minha_empresa()))
  with check (public.pode_operar() and exists (select 1 from public.ordens_servico o where o.id = os_id and o.empresa_id = public.minha_empresa()));

-- comissão: quem marca como paga é master ou financeiro
create or replace function public._os_comissao_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.pode_financeiro() then
    if tg_op = 'INSERT' then
      new.comissao_percentual := null;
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

-- ---------------------------------------------------------------------
-- Orçamentos
-- ---------------------------------------------------------------------
create table if not exists public.orcamentos (
  id                  uuid primary key default gen_random_uuid(),
  empresa_id          uuid not null references public.empresas(id) on delete cascade,
  numero              text,                  -- ORC-000001 (trigger)
  praca_id            uuid not null references public.pracas(id),
  marca_id            uuid not null references public.marcas(id),
  chamado_id          uuid references public.chamados(id) on delete set null,
  cliente_id          uuid references public.clientes(id) on delete set null,
  nome_contato        text,
  telefone            text,
  cep text, logradouro text, numero_endereco text, complemento text, bairro text, cidade text, uf text, referencia text,
  problema            text,
  -- [{"servico_id":null,"descricao":"…","quantidade":1,"unidade":"UN","valor_unitario":100}]
  itens               jsonb not null default '[]'::jsonb,
  subtotal            numeric(12,2) not null default 0,
  desconto            numeric(12,2) not null default 0,
  total               numeric(12,2) not null default 0,
  validade            date,
  condicoes           text,                  -- forma/condições de pagamento
  garantia            text,
  observacoes         text,
  status              text not null default 'aberto'
                      check (status in ('aberto', 'enviado', 'aprovado', 'recusado', 'expirado')),
  motivo_recusa       text,
  enviado_em          timestamptz,
  decidido_em         timestamptz,
  created_by          uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint orcamentos_site_fk foreign key (praca_id, marca_id) references public.sites (praca_id, marca_id)
);

create unique index if not exists orcamentos_numero on public.orcamentos (empresa_id, numero);
create index if not exists orcamentos_contexto on public.orcamentos (empresa_id, praca_id, marca_id, created_at desc);

create or replace function public._orcamentos_before()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.numero is null then
      new.numero := 'ORC-' || lpad(public.proxima_sequencia(new.empresa_id, 'orcamento')::text, 6, '0');
    end if;
  else
    new.empresa_id := old.empresa_id;
    new.numero := old.numero;
    new.updated_at := now();
  end if;
  select coalesce(sum(round(coalesce((i ->> 'quantidade')::numeric, 1) * coalesce((i ->> 'valor_unitario')::numeric, 0), 2)), 0)
    into new.subtotal
  from jsonb_array_elements(case when jsonb_typeof(new.itens) = 'array' then new.itens else '[]'::jsonb end) i;
  new.total := greatest(new.subtotal - coalesce(new.desconto, 0), 0);
  if new.status is distinct from coalesce(old.status, 'aberto') then
    if new.status = 'enviado' and new.enviado_em is null then new.enviado_em := now(); end if;
    if new.status in ('aprovado', 'recusado') then new.decidido_em := now(); end if;
  end if;
  return new;
end $$;

drop trigger if exists orcamentos_before on public.orcamentos;
create trigger orcamentos_before before insert or update on public.orcamentos
  for each row execute function public._orcamentos_before();

-- Aprovar: liga a um chamado (cria um se não houver) e o deixa pronto para agendar.
create or replace function public.aprovar_orcamento(p_id uuid)
returns uuid language plpgsql security invoker set search_path = public as $$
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
      numero_endereco, complemento, bairro, cidade, uf, referencia, problema, status, valor_orcamento, observacoes)
    values (o.empresa_id, o.praca_id, o.marca_id, o.cliente_id, o.nome_contato, o.telefone, o.cep, o.logradouro,
      o.numero_endereco, o.complemento, o.bairro, o.cidade, o.uf, o.referencia, o.problema, 'chamado', o.total,
      'Orçamento ' || o.numero || ' aprovado')
    returning id into v_chamado;
  else
    update public.chamados set valor_orcamento = o.total,
      status = case when status in ('orcamento', 'cancelado') then 'chamado' else status end
    where id = v_chamado;
  end if;

  update public.orcamentos set status = 'aprovado', chamado_id = v_chamado where id = p_id;
  return v_chamado;
end $$;

-- ---------------------------------------------------------------------
-- Financeiro: categorias e lançamentos (entradas e saídas avulsas).
-- A receita dos serviços vem das OS; aqui ficam despesas, comissões pagas,
-- repasses de terceirizado e outras entradas.
-- ---------------------------------------------------------------------
create table if not exists public.categorias_financeiras (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresas(id) on delete cascade,
  tipo        text not null check (tipo in ('entrada', 'saida')),
  nome        text not null,
  cor         text,
  ordem       int not null default 0,
  ativo       boolean not null default true,
  unique (empresa_id, tipo, nome)
);

create table if not exists public.lancamentos (
  id                uuid primary key default gen_random_uuid(),
  empresa_id        uuid not null references public.empresas(id) on delete cascade,
  tipo              text not null check (tipo in ('entrada', 'saida')),
  categoria_id      uuid references public.categorias_financeiras(id) on delete set null,
  descricao         text not null,
  valor             numeric(12,2) not null check (valor >= 0),
  data_competencia  date not null default (now() at time zone 'America/Sao_Paulo')::date,
  vencimento        date not null default (now() at time zone 'America/Sao_Paulo')::date,
  pago_em           date,
  status            text not null default 'pendente' check (status in ('pendente', 'pago', 'cancelado')),
  forma_pagamento   text,
  praca_id          uuid references public.pracas(id) on delete set null,   -- null = geral da rede
  marca_id          uuid references public.marcas(id) on delete set null,
  fornecedor        text,
  tecnico_id        uuid references public.tecnicos(id) on delete set null, -- pagamento de comissão
  os_id             uuid references public.ordens_servico(id) on delete set null,
  recorrente        boolean not null default false,                         -- conta fixa do mês
  observacoes       text,
  created_by        uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists lancamentos_periodo on public.lancamentos (empresa_id, vencimento);
create index if not exists lancamentos_praca on public.lancamentos (empresa_id, praca_id, vencimento);

create or replace function public._lancamentos_before()
returns trigger language plpgsql as $$
begin
  if new.status = 'pago' and new.pago_em is null then
    new.pago_em := (now() at time zone 'America/Sao_Paulo')::date;
  elsif new.status <> 'pago' then
    new.pago_em := null;
  end if;
  if tg_op = 'UPDATE' then new.updated_at := now(); end if;
  return new;
end $$;

drop trigger if exists lancamentos_before on public.lancamentos;
create trigger lancamentos_before before insert or update on public.lancamentos
  for each row execute function public._lancamentos_before();

-- Pagar comissões de um técnico: marca as OS e lança a saída de uma vez.
create or replace function public.pagar_comissoes(p_tecnico uuid, p_os uuid[], p_data date default null)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  v_total numeric(12,2);
  v_nome text;
  v_lanc uuid;
  v_cat uuid;
  v_data date := coalesce(p_data, (now() at time zone 'America/Sao_Paulo')::date);
begin
  if not public.pode_financeiro() then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  select coalesce(sum(comissao_valor), 0) into v_total
  from public.ordens_servico
  where id = any (p_os) and tecnico_id = p_tecnico and not comissao_paga and empresa_id = public.minha_empresa();
  if v_total <= 0 then raise exception 'Nada a pagar para esse técnico.' using errcode = 'P0001'; end if;

  update public.ordens_servico set comissao_paga = true, comissao_paga_em = v_data
  where id = any (p_os) and tecnico_id = p_tecnico and not comissao_paga and empresa_id = public.minha_empresa();

  select nome into v_nome from public.tecnicos where id = p_tecnico;
  select id into v_cat from public.categorias_financeiras
   where empresa_id = public.minha_empresa() and tipo = 'saida' and nome = 'Comissão de técnico';
  insert into public.lancamentos (empresa_id, tipo, categoria_id, descricao, valor, data_competencia, vencimento, status, tecnico_id,
    praca_id)
  values (public.minha_empresa(), 'saida', v_cat, 'Comissão · ' || coalesce(v_nome, 'técnico') || ' · ' || array_length(p_os, 1) || ' OS',
    v_total, v_data, v_data, 'pago', p_tecnico, (select praca_id from public.tecnicos where id = p_tecnico))
  returning id into v_lanc;
  return v_lanc;
end $$;

-- Comissões por técnico no período (data de execução da OS).
create or replace function public.comissoes(p_inicio date, p_fim date, p_praca uuid default null)
returns table (tecnico_id uuid, tecnico text, praca text, percentual numeric, os_qtd bigint, faturado numeric,
               comissao numeric, paga numeric, a_pagar numeric)
language sql stable security invoker set search_path = public as $$
  select t.id, t.nome, p.nome, t.percentual_comissao,
    count(o.id), coalesce(sum(o.total), 0), coalesce(sum(o.comissao_valor), 0),
    coalesce(sum(o.comissao_valor) filter (where o.comissao_paga), 0),
    coalesce(sum(o.comissao_valor) filter (where not o.comissao_paga), 0)
  from public.tecnicos t
  left join public.pracas p on p.id = t.praca_id
  join public.ordens_servico o on o.tecnico_id = t.id and o.data_execucao between p_inicio and p_fim
  join public.chamados c on c.id = o.chamado_id and c.excluido_em is null
  where t.empresa_id = public.minha_empresa() and (p_praca is null or c.praca_id = p_praca)
  group by t.id, t.nome, p.nome, t.percentual_comissao
  order by coalesce(sum(o.comissao_valor) filter (where not o.comissao_paga), 0) desc, t.nome
$$;

-- Resumo do financeiro no período (regime de caixa para pagos, competência p/ pendentes).
-- Entradas = OS recebidas (pela data de execução) + lançamentos de entrada pagos.
create or replace function public.resumo_financeiro(p_inicio date, p_fim date, p_praca uuid default null)
returns table (
  receita_os numeric, recebido_os numeric, a_receber_os numeric,
  entradas_avulsas numeric, saidas_pagas numeric, saidas_pendentes numeric,
  comissoes_a_pagar numeric, receita_terceirizado numeric, saldo numeric
)
language sql stable security invoker set search_path = public as $$
  with os as (
    select coalesce(sum(o.total), 0) as receita, coalesce(sum(least(o.valor_pago, o.total)), 0) as recebido,
           coalesce(sum(o.comissao_valor) filter (where not o.comissao_paga), 0) as comissoes
    from public.ordens_servico o
    join public.chamados c on c.id = o.chamado_id and c.excluido_em is null
    where o.empresa_id = public.minha_empresa() and o.data_execucao between p_inicio and p_fim
      and (p_praca is null or c.praca_id = p_praca)
  ),
  terc as (
    select coalesce(sum(receita_terceirizado), 0) as v from public.chamados
    where empresa_id = public.minha_empresa() and excluido_em is null and status = 'terceirizado'
      and data_contato between p_inicio and p_fim and (p_praca is null or praca_id = p_praca)
  ),
  l as (
    select
      coalesce(sum(valor) filter (where tipo = 'entrada' and status = 'pago'), 0) as entradas,
      coalesce(sum(valor) filter (where tipo = 'saida' and status = 'pago'), 0) as saidas_pagas,
      coalesce(sum(valor) filter (where tipo = 'saida' and status = 'pendente'), 0) as saidas_pend
    from public.lancamentos
    where empresa_id = public.minha_empresa() and vencimento between p_inicio and p_fim
      and (p_praca is null or praca_id = p_praca or praca_id is null and p_praca is null)
  )
  select os.receita, os.recebido, os.receita - os.recebido, l.entradas, l.saidas_pagas, l.saidas_pend,
         os.comissoes, terc.v, os.recebido + l.entradas + terc.v - l.saidas_pagas
  from os, l, terc
$$;

-- ---------------------------------------------------------------------
-- Notas fiscais (estrutura; a emissão via API entra depois)
-- ---------------------------------------------------------------------
create table if not exists public.notas_fiscais (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null references public.empresas(id) on delete cascade,
  os_id           uuid not null references public.ordens_servico(id) on delete cascade,
  status          text not null default 'rascunho' check (status in ('rascunho', 'processando', 'emitida', 'erro', 'cancelada')),
  numero          text,
  valor           numeric(12,2) not null default 0,
  tomador_nome    text,
  tomador_doc     text,
  emitida_em      timestamptz,
  pdf_url         text,
  xml_url         text,
  provedor        text,
  provedor_ref    text,
  mensagem        text,
  created_by      uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now()
);
create unique index if not exists notas_fiscais_os_ativa on public.notas_fiscais (os_id) where status <> 'cancelada';

-- ---------------------------------------------------------------------
-- RLS dos módulos novos
-- ---------------------------------------------------------------------
alter table public.orcamentos enable row level security;
alter table public.categorias_financeiras enable row level security;
alter table public.lancamentos enable row level security;
alter table public.notas_fiscais enable row level security;

drop policy if exists orcamentos_select on public.orcamentos;
create policy orcamentos_select on public.orcamentos for select using (empresa_id = public.minha_empresa());
drop policy if exists orcamentos_write on public.orcamentos;
create policy orcamentos_write on public.orcamentos for all
  using (empresa_id = public.minha_empresa() and public.pode_operar())
  with check (empresa_id = public.minha_empresa() and public.pode_operar());

drop policy if exists categorias_financeiras_select on public.categorias_financeiras;
create policy categorias_financeiras_select on public.categorias_financeiras for select using (empresa_id = public.minha_empresa());
drop policy if exists categorias_financeiras_write on public.categorias_financeiras;
create policy categorias_financeiras_write on public.categorias_financeiras for all
  using (empresa_id = public.minha_empresa() and public.pode_financeiro())
  with check (empresa_id = public.minha_empresa() and public.pode_financeiro());

-- financeiro: só master/financeiro/visualizador leem (atendente não vê despesas)
drop policy if exists lancamentos_select on public.lancamentos;
create policy lancamentos_select on public.lancamentos for select
  using (empresa_id = public.minha_empresa() and public.meu_papel() in ('master', 'financeiro', 'visualizador'));
drop policy if exists lancamentos_write on public.lancamentos;
create policy lancamentos_write on public.lancamentos for all
  using (empresa_id = public.minha_empresa() and public.pode_financeiro())
  with check (empresa_id = public.minha_empresa() and public.pode_financeiro());

drop policy if exists notas_fiscais_select on public.notas_fiscais;
create policy notas_fiscais_select on public.notas_fiscais for select using (empresa_id = public.minha_empresa());
drop policy if exists notas_fiscais_write on public.notas_fiscais;
create policy notas_fiscais_write on public.notas_fiscais for all
  using (empresa_id = public.minha_empresa() and public.pode_financeiro())
  with check (empresa_id = public.minha_empresa() and public.pode_financeiro());

-- ---------------------------------------------------------------------
-- Categorias padrão (para toda empresa existente)
-- ---------------------------------------------------------------------
insert into public.categorias_financeiras (empresa_id, tipo, nome, ordem)
select e.id, c.tipo, c.nome, c.ordem
from public.empresas e
cross join (values
  ('saida', 'Comissão de técnico', 1), ('saida', 'Combustível', 2), ('saida', 'Google Ads', 3),
  ('saida', 'Salários', 4), ('saida', 'Aluguel', 5), ('saida', 'Material e peças', 6),
  ('saida', 'Manutenção de equipamento', 7), ('saida', 'Impostos', 8), ('saida', 'Telefone e internet', 9),
  ('saida', 'Outros', 99),
  ('entrada', 'Repasse de terceirizado', 1), ('entrada', 'Serviço avulso', 2), ('entrada', 'Outros', 99)
) as c(tipo, nome, ordem)
on conflict (empresa_id, tipo, nome) do nothing;

-- ---------------------------------------------------------------------
-- Grants e endurecimento das funções novas
-- ---------------------------------------------------------------------
grant select, insert, update, delete on public.orcamentos, public.categorias_financeiras, public.lancamentos, public.notas_fiscais to authenticated;
alter function public._lancamentos_before() set search_path = public;
revoke execute on all functions in schema public from public, anon;
revoke execute on function public._orcamentos_before(), public._lancamentos_before() from authenticated;
grant execute on function
  public.pode_operar(), public.pode_financeiro(), public.sou_gestor(),
  public.aprovar_orcamento(uuid), public.pagar_comissoes(uuid, uuid[], date),
  public.comissoes(date, date, uuid), public.resumo_financeiro(date, date, uuid)
to authenticated;

notify pgrst, 'reload schema';
