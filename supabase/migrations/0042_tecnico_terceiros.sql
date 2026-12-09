-- "Terceiros": serviço passado para outra empresa/pessoa. Não é técnico da
-- equipe: sem praça (aparece na escolha de técnicos de todas) e sem comissão.
insert into public.tecnicos (empresa_id, praca_id, nome, percentual_comissao, ativo)
select e.id, null, 'Terceiros', 0, true
from public.empresas e
where not exists (select 1 from public.tecnicos t where t.empresa_id = e.id and lower(t.nome) = 'terceiros');
