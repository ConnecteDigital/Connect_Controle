-- Técnico que também atende outras praças (ex.: o time do Rio vai a Petrópolis).
alter table public.tecnicos add column if not exists pracas_extra uuid[] not null default '{}';
