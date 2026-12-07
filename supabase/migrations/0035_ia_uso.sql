-- Uso da IA (Gemini): uma linha por vez que alguém aperta Gravar / Colar /
-- Enviar áudio. Guarda tokens e custo, o que a IA respondeu e, quando o
-- chamado/OS é salvo, o formulário logo depois da IA x o que foi salvo
-- (para ver onde a IA erra e ajustar as instruções).
-- Quem vê tudo: o master. A atendente só grava e liga ao chamado as próprias.
create table if not exists public.ia_uso (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null default public.minha_empresa() references public.empresas(id),
  usuario_id     uuid not null default auth.uid() references public.profiles(id),
  criado_em      timestamptz not null default now(),
  tipo           text not null check (tipo in ('chamado', 'os')),
  origem         text check (origem is null or origem in ('gravacao', 'texto', 'arquivo')),
  modelo         text,
  ok             boolean not null,
  erro           text,
  segundos       numeric(6, 1),
  tokens_entrada integer not null default 0,
  tokens_saida   integer not null default 0,
  custo_usd      numeric(12, 6) not null default 0,
  resposta       jsonb,
  chamado_id     uuid references public.chamados(id) on delete set null,
  sugerido       jsonb,
  final          jsonb,
  salvo_em       timestamptz
);

create index if not exists ia_uso_empresa_data on public.ia_uso (empresa_id, criado_em desc);
create index if not exists ia_uso_chamado on public.ia_uso (chamado_id) where chamado_id is not null;

alter table public.ia_uso enable row level security;

drop policy if exists ia_uso_ver on public.ia_uso;
create policy ia_uso_ver on public.ia_uso for select to authenticated
  using (empresa_id = public.minha_empresa() and (public.sou_gestor() or usuario_id = auth.uid()));

drop policy if exists ia_uso_gravar on public.ia_uso;
create policy ia_uso_gravar on public.ia_uso for insert to authenticated
  with check (empresa_id = public.minha_empresa() and usuario_id = auth.uid());

drop policy if exists ia_uso_ligar on public.ia_uso;
create policy ia_uso_ligar on public.ia_uso for update to authenticated
  using (empresa_id = public.minha_empresa() and usuario_id = auth.uid())
  with check (empresa_id = public.minha_empresa() and usuario_id = auth.uid());

grant select, insert, update on public.ia_uso to authenticated;
