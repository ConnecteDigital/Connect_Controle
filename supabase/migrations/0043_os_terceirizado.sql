-- Serviço terceirizado: quanto ficou com quem fez e o aluguel de máquina.
-- Só pra uso interno: os_publica lista os campos um a um, então nada disso
-- aparece no link da OS que vai pro cliente.
alter table public.ordens_servico add column if not exists terceiro_nome text;
alter table public.ordens_servico add column if not exists terceiro_valor numeric(12,2);
alter table public.ordens_servico add column if not exists aluguel_maquina numeric(12,2);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'ordens_servico_terceiro_valor_chk') then
    alter table public.ordens_servico add constraint ordens_servico_terceiro_valor_chk
      check (terceiro_valor is null or terceiro_valor >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'ordens_servico_aluguel_maquina_chk') then
    alter table public.ordens_servico add constraint ordens_servico_aluguel_maquina_chk
      check (aluguel_maquina is null or aluguel_maquina >= 0);
  end if;
end $$;
