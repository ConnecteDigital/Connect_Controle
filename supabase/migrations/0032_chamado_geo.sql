-- Coordenadas do endereço do chamado, achadas pelo Google a partir do
-- endereço digitado. Ficam numa tabela à parte para não sujar o histórico
-- do chamado nem mexer no updated_at. "chave" é o endereço que foi
-- procurado: mudou o endereço, procura de novo.
create table if not exists public.chamado_geo (
  chamado_id uuid primary key references public.chamados(id) on delete cascade,
  empresa_id uuid not null default public.minha_empresa() references public.empresas(id) on delete cascade,
  chave      text not null,
  lat        double precision,
  lng        double precision,
  -- exato: achou a casa; rua: só a rua; aproximado: bairro/cidade (não serve); nao_achou
  precisao   text not null check (precisao in ('exato', 'rua', 'aproximado', 'nao_achou')),
  endereco_google text,
  created_at timestamptz not null default now()
);

alter table public.chamado_geo enable row level security;

drop policy if exists chamado_geo_select on public.chamado_geo;
create policy chamado_geo_select on public.chamado_geo for select
  using (empresa_id = (select public.minha_empresa()));
drop policy if exists chamado_geo_insert on public.chamado_geo;
create policy chamado_geo_insert on public.chamado_geo for insert
  with check (empresa_id = (select public.minha_empresa())
    and exists (select 1 from public.chamados c where c.id = chamado_id and c.empresa_id = (select public.minha_empresa())));
drop policy if exists chamado_geo_update on public.chamado_geo;
create policy chamado_geo_update on public.chamado_geo for update
  using (empresa_id = (select public.minha_empresa()))
  with check (empresa_id = (select public.minha_empresa()));

grant select, insert, update on public.chamado_geo to authenticated;
revoke all on public.chamado_geo from anon;
