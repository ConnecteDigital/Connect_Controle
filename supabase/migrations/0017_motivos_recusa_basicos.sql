-- 0017: recusa com só as opções que a equipe usa:
-- Chamado · Orçamento · Foi até o local · Cancelado · Erro (+ descrição livre).
-- O status do chamado guarda em que ponto parou; os motivos antigos saem da
-- lista (ficam guardados para o histórico). Os de terceirização continuam.
update public.motivos set ativo = false
where status in ('chamado', 'orcamento', 'no_local', 'cancelado')
  and nome not in ('Chamado', 'Orçamento', 'Foi até o local', 'Cancelado', 'Erro');

insert into public.motivos (empresa_id, status, nome, ordem, ativo)
select e.id, v.status, v.nome, v.ordem, true
from public.empresas e
cross join (values
  ('chamado', 'Chamado', 1),
  ('orcamento', 'Orçamento', 2),
  ('no_local', 'Foi até o local', 3),
  ('cancelado', 'Cancelado', 4),
  ('cancelado', 'Erro', 5)
) v(status, nome, ordem)
on conflict (empresa_id, status, nome) do update set ativo = true, ordem = excluded.ordem;
