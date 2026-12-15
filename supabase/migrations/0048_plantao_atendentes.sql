-- =====================================================================
-- 0048 · Plantão de fim de semana das atendentes
--
-- Comissão extra do plantão: entra só o chamado PEGO no sábado ou no
-- domingo (data do contato). O serviço pode ser feito depois (pegou no
-- sábado, fez na quarta: entra). Pegou na sexta e agendou pro sábado:
-- não entra. Retorno de garantia não conta.
--
-- Quem vê: profiles.ve_plantao (a gerente). A função respeita a RLS de
-- chamados de quem chama.
-- =====================================================================

alter table public.profiles add column if not exists ve_plantao boolean not null default false;
comment on column public.profiles.ve_plantao is 'Vê a aba Plantão (comissão de fim de semana das atendentes) em Comissões.';

create or replace function public.plantao_fim_de_semana(p_inicio date, p_fim date)
returns table (
  chamado_id uuid, numero text, data_contato date, fim_de_semana date, praca text, atendente_id uuid, atendente text,
  cliente text, problema text, status text, feito boolean, data_execucao date, faturado numeric
)
language sql stable set search_path = public as $$
  select ch.id, ch.numero, ch.data_contato,
         (ch.data_contato - (extract(isodow from ch.data_contato)::int - 6))::date,
         p.nome, ch.atendente_id, coalesce(nullif(trim(pr.nome), ''), nullif(trim(ch.atendente_nome), ''), 'Sem atendente'),
         nullif(trim(ch.nome_contato), ''), ch.problema, ch.status,
         o.qtd > 0, o.execucao, coalesce(o.valor, 0)
    from public.chamados ch
    left join public.pracas p on p.id = ch.praca_id
    left join public.profiles pr on pr.id = ch.atendente_id
    left join lateral (
      select count(*) qtd, max(os.data_execucao) execucao, sum(os.valor_empresa) valor
        from public.ordens_servico os where os.chamado_id = ch.id
    ) o on true
   where ch.empresa_id = (select public.minha_empresa())
     and ch.excluido_em is null and not ch.retorno
     and ch.data_contato between p_inicio and p_fim
     and extract(isodow from ch.data_contato) in (6, 7)
   order by ch.data_contato, ch.created_at
$$;

revoke execute on function public.plantao_fim_de_semana(date, date) from public, anon;
grant execute on function public.plantao_fim_de_semana(date, date) to authenticated;

notify pgrst, 'reload schema';
