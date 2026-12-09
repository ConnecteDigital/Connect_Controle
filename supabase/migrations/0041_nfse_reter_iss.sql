-- Retenção do ISS: por orientação do contador a SOS não retém (nem de empresa).
-- 'nunca'      = toda nota sai "não retido"; se a prefeitura exigir, a emissão para e avisa.
-- 'prefeitura' = segue a regra da prefeitura (o sistema inverte se a Sefin recusar).
alter table public.nfse_config
  add column if not exists reter_iss text not null default 'nunca' check (reter_iss in ('nunca', 'prefeitura'));
grant select (reter_iss) on public.nfse_config to authenticated;
