-- Conferência rápida depois de uma importação (rodar como postgres).
\pset footer off
select p.nome as praca, m.nome_curto as marca, to_char(c.data_contato, 'YYYY-MM') as mes,
       count(*) as chamados,
       count(*) filter (where c.status = 'executado') as executados,
       coalesce(sum(o.total), 0) as faturado
from public.chamados c
join public.pracas p on p.id = c.praca_id
join public.marcas m on m.id = c.marca_id
left join public.ordens_servico o on o.chamado_id = c.id
where c.origem_importacao like 'planilha:%'
group by 1, 2, 3 order by 1, 3, 2;

select coalesce(r.nome, '(sem região)') as regiao, count(*)
from public.chamados c left join public.regioes r on r.id = c.regiao_id
where c.origem_importacao like 'planilha:%' group by 1 order by 2 desc;

select count(*) filter (where negativado) as clientes_negativos, count(*) as clientes from public.clientes;
