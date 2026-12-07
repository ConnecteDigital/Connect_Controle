-- OS salvas com o técnico só no campo "Equipe" (o PDF mostrava, a lista
-- dizia "sem técnico" e a comissão ficava zerada). Passa para o técnico
-- responsável quando o nome bate com um técnico ativo da mesma praça.
-- A comissão é recalculada pelo trigger da OS (troca de tecnico_id).
with alvo as (
  select o.id, t.id as tecnico_id
  from public.ordens_servico o
  join public.chamados c on c.id = o.chamado_id
  join public.tecnicos t on t.empresa_id = o.empresa_id and t.ativo
    and (t.praca_id = c.praca_id or c.praca_id = any (coalesce(t.pracas_extra, '{}')))
    and lower(unaccent(t.nome)) = lower(unaccent(trim(regexp_replace(o.equipe, '^\s*t[eé]cnico\s+', '', 'i'))))
  where o.tecnico_id is null
    and nullif(trim(o.equipe), '') is not null
    and position(',' in o.equipe) = 0
)
update public.ordens_servico o
   set tecnico_id = a.tecnico_id, equipe = null
  from alvo a
 where o.id = a.id
returning o.numero, o.comissao_percentual, o.comissao_valor;
