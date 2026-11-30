-- Folha mensal dos técnicos (regra da Desentupidora SOS):
--   técnico: salário fixo + % sobre as fichas do mês (soma das OS que executou),
--            com a faixa definida pelo total; V.A. só a partir de certa faixa.
--   ajudante: salário fixo + V.A.
-- A regra fica em empresas.config.folha (editável), padrão:
--   salário 2.200 · V.A. 800 · < 80 mil = 10% sem V.A. · ≥ 80 mil = 13% + V.A. · ≥ 100 mil = 15% + V.A.

alter table public.tecnicos add column if not exists funcao text not null default 'tecnico';
alter table public.tecnicos drop constraint if exists tecnicos_funcao_check;
alter table public.tecnicos add constraint tecnicos_funcao_check check (funcao in ('tecnico', 'ajudante'));

update public.empresas
   set config = config || jsonb_build_object('folha', jsonb_build_object(
     'salario_fixo', 2200, 'va', 800,
     'faixas', jsonb_build_array(
       jsonb_build_object('a_partir', 0, 'percentual', 10, 'va', false),
       jsonb_build_object('a_partir', 80000, 'percentual', 13, 'va', true),
       jsonb_build_object('a_partir', 100000, 'percentual', 15, 'va', true))))
 where not (config ? 'folha');

create table if not exists public.folhas_tecnicos (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references public.empresas(id) on delete cascade,
  tecnico_id     uuid not null references public.tecnicos(id) on delete cascade,
  mes            date not null,                 -- primeiro dia do mês
  fichas         numeric(12,2) not null default 0,
  os_qtd         int not null default 0,
  percentual     numeric(5,2) not null default 0,
  comissao       numeric(12,2) not null default 0,
  va             numeric(12,2) not null default 0,
  salario        numeric(12,2) not null default 0,
  total          numeric(12,2) not null default 0,
  pago_em        date not null,
  lancamento_id  uuid references public.lancamentos(id) on delete set null,
  created_by     uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at     timestamptz not null default now(),
  unique (tecnico_id, mes)
);
alter table public.folhas_tecnicos enable row level security;
grant select, insert, update, delete on public.folhas_tecnicos to authenticated;
drop policy if exists folhas_select on public.folhas_tecnicos;
create policy folhas_select on public.folhas_tecnicos for select
  using (empresa_id = public.minha_empresa() and public.meu_papel() in ('master', 'financeiro'));
drop policy if exists folhas_write on public.folhas_tecnicos;
create policy folhas_write on public.folhas_tecnicos for all
  using (empresa_id = public.minha_empresa() and public.pode_financeiro())
  with check (empresa_id = public.minha_empresa() and public.pode_financeiro());

-- Folha do mês: uma linha por técnico/ajudante ativo (ou que teve OS no mês).
-- Fichas = soma do total das OS executadas no mês, em todas as praças.
create or replace function public.folha_tecnicos(p_mes date)
returns table (tecnico_id uuid, nome text, praca text, funcao text, ativo boolean, os_qtd bigint, fichas numeric,
               percentual numeric, comissao numeric, va numeric, salario numeric, total numeric,
               pago_em date, total_pago numeric)
language plpgsql stable security invoker set search_path = public as $$
declare
  v_ini date := date_trunc('month', p_mes)::date;
  v_fim date := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
  v_cfg jsonb := coalesce((select config -> 'folha' from public.empresas where id = public.minha_empresa()), '{}'::jsonb);
  v_sal numeric := coalesce((v_cfg ->> 'salario_fixo')::numeric, 0);
  v_va numeric := coalesce((v_cfg ->> 'va')::numeric, 0);
begin
  if not public.pode_financeiro() then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  return query
  with prod as (
    select o.tecnico_id, count(*) qtd, coalesce(sum(o.total), 0) fichas
    from public.ordens_servico o join public.chamados c on c.id = o.chamado_id and c.excluido_em is null
    where o.empresa_id = public.minha_empresa() and o.data_execucao between v_ini and v_fim and o.tecnico_id is not null
    group by o.tecnico_id
  ), base as (
    select t.id, t.nome, p.nome praca, t.funcao, t.ativo, coalesce(pr.qtd, 0) qtd, coalesce(pr.fichas, 0) fichas
    from public.tecnicos t
    left join public.pracas p on p.id = t.praca_id
    left join prod pr on pr.tecnico_id = t.id
    where t.empresa_id = public.minha_empresa() and (t.ativo or pr.tecnico_id is not null)
  ), faixa as (
    select b.*,
      (select f from jsonb_array_elements(v_cfg -> 'faixas') f
        where b.fichas >= (f ->> 'a_partir')::numeric order by (f ->> 'a_partir')::numeric desc limit 1) f
    from base b
  )
  select fx.id, fx.nome, fx.praca, fx.funcao, fx.ativo, fx.qtd, fx.fichas,
    case when fx.funcao = 'ajudante' then 0 else coalesce((fx.f ->> 'percentual')::numeric, 0) end,
    case when fx.funcao = 'ajudante' then 0 else round(fx.fichas * coalesce((fx.f ->> 'percentual')::numeric, 0) / 100, 2) end,
    case when fx.funcao = 'ajudante' or coalesce((fx.f ->> 'va')::boolean, false) then v_va else 0 end,
    v_sal,
    v_sal + case when fx.funcao = 'ajudante' then v_va
                 else round(fx.fichas * coalesce((fx.f ->> 'percentual')::numeric, 0) / 100, 2)
                      + case when coalesce((fx.f ->> 'va')::boolean, false) then v_va else 0 end end,
    fl.pago_em, fl.total
  from faixa fx
  left join public.folhas_tecnicos fl on fl.tecnico_id = fx.id and fl.mes = v_ini
  order by fx.funcao, fx.fichas desc, fx.nome;
end $$;

-- Paga a folha do mês de um técnico: grava o fechamento, lança a saída no
-- financeiro e marca a comissão das OS do mês como paga.
create or replace function public.pagar_folha(p_tecnico uuid, p_mes date, p_data date default null)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  v_ini date := date_trunc('month', p_mes)::date;
  v_fim date := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
  v_data date := coalesce(p_data, (now() at time zone 'America/Sao_Paulo')::date);
  r record;
  v_lanc uuid;
  v_cat uuid;
begin
  if not public.pode_financeiro() then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  if exists (select 1 from public.folhas_tecnicos where tecnico_id = p_tecnico and mes = v_ini) then
    raise exception 'A folha desse mês já foi paga.' using errcode = 'P0001';
  end if;
  select * into r from public.folha_tecnicos(v_ini) f where f.tecnico_id = p_tecnico;
  if r.tecnico_id is null then raise exception 'Técnico não encontrado.' using errcode = 'P0002'; end if;

  select id into v_cat from public.categorias_financeiras
   where empresa_id = public.minha_empresa() and tipo = 'saida' and nome = 'Salários';
  insert into public.lancamentos (empresa_id, tipo, categoria_id, descricao, valor, data_competencia, vencimento, status,
    pago_em, tecnico_id, praca_id)
  values (public.minha_empresa(), 'saida', v_cat,
    'Folha ' || to_char(v_ini, 'MM/YYYY') || ' · ' || r.nome ||
      case when r.comissao > 0 then ' (fixo + ' || r.percentual::int || '% de R$ ' || to_char(r.fichas, 'FM999G999G990D00') || ')' else ' (fixo)' end,
    r.total, v_fim, v_data, 'pago', v_data, p_tecnico, (select praca_id from public.tecnicos where id = p_tecnico))
  returning id into v_lanc;

  insert into public.folhas_tecnicos (empresa_id, tecnico_id, mes, fichas, os_qtd, percentual, comissao, va, salario, total, pago_em, lancamento_id)
  values (public.minha_empresa(), p_tecnico, v_ini, r.fichas, r.os_qtd, r.percentual, r.comissao, r.va, r.salario, r.total, v_data, v_lanc);

  update public.ordens_servico set comissao_paga = true, comissao_paga_em = v_data
   where tecnico_id = p_tecnico and data_execucao between v_ini and v_fim and not comissao_paga
     and empresa_id = public.minha_empresa();
  return v_lanc;
end $$;

-- Desfaz um pagamento de folha (apaga o lançamento e libera as OS).
create or replace function public.desfazer_folha(p_tecnico uuid, p_mes date)
returns void language plpgsql security invoker set search_path = public as $$
declare
  v_ini date := date_trunc('month', p_mes)::date;
  v_fim date := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
  v_lanc uuid;
begin
  if not public.pode_financeiro() then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  delete from public.folhas_tecnicos where tecnico_id = p_tecnico and mes = v_ini returning lancamento_id into v_lanc;
  if v_lanc is not null then delete from public.lancamentos where id = v_lanc; end if;
  update public.ordens_servico set comissao_paga = false, comissao_paga_em = null
   where tecnico_id = p_tecnico and data_execucao between v_ini and v_fim and empresa_id = public.minha_empresa();
end $$;

revoke all on function public.folha_tecnicos(date) from public, anon;
revoke all on function public.pagar_folha(uuid, date, date) from public, anon;
revoke all on function public.desfazer_folha(uuid, date) from public, anon;
grant execute on function public.folha_tecnicos(date) to authenticated;
grant execute on function public.pagar_folha(uuid, date, date) to authenticated;
grant execute on function public.desfazer_folha(uuid, date) to authenticated;
