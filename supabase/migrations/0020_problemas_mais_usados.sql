-- 0020: "O que entupiu" — os mais usados pela equipe à mostra no novo chamado
-- (todos viram botões; os novos entram depois dos 12 que já existiam).
update public.problemas set ordem = ordem + 20
where nome in ('Ralo da cozinha', 'Tanque', 'Coluna predial', 'Esgoto da rua') and ordem < 20;

insert into public.problemas (empresa_id, nome, ordem, ativo)
select e.id, v.nome, v.ordem, true
from public.empresas e
cross join (values
  ('Ralo da cobertura', 13), ('Ralo da área de serviço', 14), ('Lavabo', 15),
  ('Ramal predial', 16), ('Tubulação das calhas', 17), ('Tanque da área de serviço', 18)
) v(nome, ordem)
where not exists (select 1 from public.problemas p where p.empresa_id = e.id and lower(p.nome) = lower(v.nome));

update public.problemas set ordem = 15, ativo = true where nome = 'Lavabo';
