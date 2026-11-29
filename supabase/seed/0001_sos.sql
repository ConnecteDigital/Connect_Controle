-- =====================================================================
-- Dados iniciais da rede SOS Desentupidora / Desentope Rápido
-- Rodar DEPOIS de migrations/0001_estrutura.sql. Idempotente.
-- =====================================================================

do $$
declare
  v_emp uuid;
  v_sos uuid;
  v_rap uuid;
  v_praca uuid;
  r record;
begin
  -- Empresa ------------------------------------------------------------
  insert into public.empresas (nome, slug, config)
  values ('SOS Desentupidora', 'sos-desentupidora', jsonb_build_object(
    -- A CONFIRMAR com o cliente: horário comercial. Fora disso = noite;
    -- dias fora da lista = fim de semana.
    'horario_comercial', jsonb_build_object('dias', jsonb_build_array(1,2,3,4,5), 'inicio', '08:00', 'fim', '18:00')
  ))
  on conflict (slug) do nothing;
  select id into v_emp from public.empresas where slug = 'sos-desentupidora';

  -- Marcas -------------------------------------------------------------
  insert into public.marcas (empresa_id, nome, nome_curto, cor, ordem) values
    (v_emp, 'SOS Desentupidora', 'SOS', '#f97316', 1),
    (v_emp, 'Desentope Rápido', 'Rápido', '#2563eb', 2)
  on conflict (empresa_id, nome) do nothing;
  select id into v_sos from public.marcas where empresa_id = v_emp and nome = 'SOS Desentupidora';
  select id into v_rap from public.marcas where empresa_id = v_emp and nome = 'Desentope Rápido';

  -- Praças e telefones -------------------------------------------------
  for r in
    select * from (values
      (1, 'Rio de Janeiro', 'RJ',
         array['Rio de Janeiro','Niterói','São Gonçalo','Maricá','Itaboraí','Duque de Caxias','Nova Iguaçu','São João de Meriti','Belford Roxo','Nilópolis','Mesquita','Queimados','Japeri','Magé','Seropédica','Itaguaí','Paracambi','Guapimirim'],
         '(21) 97171-1247', '(21) 99907-0443'),
      (2, 'Petrópolis', 'RJ', array['Petrópolis'], '(24) 99919-0828', '(24) 99903-8282'),
      (3, 'Vila Velha', 'ES', array['Vila Velha','Vitória','Serra','Cariacica'], '(27) 99714-9978', '(27) 99703-6946'),
      (4, 'Cuiabá', 'MT', array['Cuiabá','Várzea Grande'], '(65) 99919-7435', '(65) 99812-7656'),
      (5, 'Juiz de Fora', 'MG', array['Juiz de Fora'], '(32) 99855-1328', '(32) 99819-2822'),
      (6, 'João Pessoa', 'PB', array['João Pessoa'], '(83) 99135-8502', '(83) 99136-7518'),
      -- Interior de SP: só SOS (telefone a informar)
      (7, 'Interior de SP', 'SP', array['Bauru','Marília','Lençóis Paulista'], null, 'SEM_RAPIDO')
    ) as t(ordem, nome, uf, cidades, tel_sos, tel_rap)
  loop
    insert into public.pracas (empresa_id, nome, uf, cidades, ordem)
    values (v_emp, r.nome, r.uf, r.cidades, r.ordem)
    on conflict (empresa_id, nome) do update set uf = excluded.uf, cidades = excluded.cidades, ordem = excluded.ordem;
    select id into v_praca from public.pracas where empresa_id = v_emp and nome = r.nome;

    insert into public.sites (empresa_id, praca_id, marca_id, telefone)
    values (v_emp, v_praca, v_sos, r.tel_sos)
    on conflict (praca_id, marca_id) do update set telefone = coalesce(excluded.telefone, public.sites.telefone);

    if r.tel_rap is distinct from 'SEM_RAPIDO' then
      insert into public.sites (empresa_id, praca_id, marca_id, telefone)
      values (v_emp, v_praca, v_rap, r.tel_rap)
      on conflict (praca_id, marca_id) do update set telefone = coalesce(excluded.telefone, public.sites.telefone);
    end if;
  end loop;

  -- Regiões do Rio (só organização interna, não vão para relatório) -----
  select id into v_praca from public.pracas where empresa_id = v_emp and nome = 'Rio de Janeiro';
  insert into public.regioes (empresa_id, praca_id, nome, ordem) values
    (v_emp, v_praca, 'Zona Sul', 1),
    (v_emp, v_praca, 'Zona Norte', 2),
    (v_emp, v_praca, 'Zona Oeste', 3),
    (v_emp, v_praca, 'Baixada', 4)
  on conflict (praca_id, nome) do nothing;

  -- Regras montadas a partir do histórico das planilhas (aba em que cada
  -- bairro mais apareceu) + bairros oficiais. Gestor pode ajustar depois.
  insert into public.regiao_regras (empresa_id, regiao_id, tipo, valor)
  select v_emp, g.id, x.tipo, x.valor
  from (values
    -- Zona Sul (inclui Centro, como as atendentes já usam)
    ('Zona Sul','bairro','Copacabana'),('Zona Sul','bairro','Ipanema'),('Zona Sul','bairro','Leblon'),
    ('Zona Sul','bairro','Leme'),('Zona Sul','bairro','Botafogo'),('Zona Sul','bairro','Flamengo'),
    ('Zona Sul','bairro','Glória'),('Zona Sul','bairro','Humaitá'),('Zona Sul','bairro','Laranjeiras'),
    ('Zona Sul','bairro','Catete'),('Zona Sul','bairro','Cosme Velho'),('Zona Sul','bairro','Urca'),
    ('Zona Sul','bairro','Gávea'),('Zona Sul','bairro','Jardim Botânico'),('Zona Sul','bairro','Lagoa'),
    ('Zona Sul','bairro','São Conrado'),('Zona Sul','bairro','Rocinha'),('Zona Sul','bairro','Vidigal'),
    ('Zona Sul','bairro','Santa Teresa'),('Zona Sul','bairro','Lapa'),('Zona Sul','bairro','Centro'),
    ('Zona Sul','bairro','Estácio'),('Zona Sul','bairro','Catumbi'),('Zona Sul','bairro','Gamboa'),
    ('Zona Sul','bairro','Saúde'),('Zona Sul','bairro','Cidade Nova'),
    -- Zona Norte (inclui Niterói/São Gonçalo/Maricá/Itaboraí, como na planilha)
    ('Zona Norte','bairro','Tijuca'),('Zona Norte','bairro','Grajaú'),('Zona Norte','bairro','Vila Isabel'),
    ('Zona Norte','bairro','Maracanã'),('Zona Norte','bairro','Andaraí'),('Zona Norte','bairro','Praça da Bandeira'),
    ('Zona Norte','bairro','Alto da Boa Vista'),('Zona Norte','bairro','Rio Comprido'),('Zona Norte','bairro','Méier'),
    ('Zona Norte','bairro','Engenho de Dentro'),('Zona Norte','bairro','Engenho Novo'),('Zona Norte','bairro','Cachambi'),
    ('Zona Norte','bairro','Lins de Vasconcelos'),('Zona Norte','bairro','Todos os Santos'),('Zona Norte','bairro','Riachuelo'),
    ('Zona Norte','bairro','Sampaio'),('Zona Norte','bairro','Rocha'),('Zona Norte','bairro','Jacaré'),
    ('Zona Norte','bairro','Pilares'),('Zona Norte','bairro','Abolição'),('Zona Norte','bairro','Piedade'),
    ('Zona Norte','bairro','Encantado'),('Zona Norte','bairro','Água Santa'),('Zona Norte','bairro','Quintino Bocaiúva'),
    ('Zona Norte','bairro','Cascadura'),('Zona Norte','bairro','Madureira'),('Zona Norte','bairro','Campinho'),
    ('Zona Norte','bairro','Oswaldo Cruz'),('Zona Norte','bairro','Bento Ribeiro'),('Zona Norte','bairro','Marechal Hermes'),
    ('Zona Norte','bairro','Rocha Miranda'),('Zona Norte','bairro','Honório Gurgel'),('Zona Norte','bairro','Turiaçu'),
    ('Zona Norte','bairro','Vaz Lobo'),('Zona Norte','bairro','Irajá'),('Zona Norte','bairro','Vicente de Carvalho'),
    ('Zona Norte','bairro','Vila da Penha'),('Zona Norte','bairro','Vista Alegre'),('Zona Norte','bairro','Brás de Pina'),
    ('Zona Norte','bairro','Penha'),('Zona Norte','bairro','Penha Circular'),('Zona Norte','bairro','Olaria'),
    ('Zona Norte','bairro','Ramos'),('Zona Norte','bairro','Bonsucesso'),('Zona Norte','bairro','Manguinhos'),
    ('Zona Norte','bairro','Maré'),('Zona Norte','bairro','Complexo do Alemão'),('Zona Norte','bairro','Inhaúma'),
    ('Zona Norte','bairro','Engenho da Rainha'),('Zona Norte','bairro','Tomás Coelho'),('Zona Norte','bairro','Del Castilho'),
    ('Zona Norte','bairro','Maria da Graça'),('Zona Norte','bairro','Higienópolis'),('Zona Norte','bairro','Benfica'),
    ('Zona Norte','bairro','São Cristóvão'),('Zona Norte','bairro','Vasco da Gama'),('Zona Norte','bairro','Mangueira'),
    ('Zona Norte','bairro','Cordovil'),('Zona Norte','bairro','Vigário Geral'),('Zona Norte','bairro','Parada de Lucas'),
    ('Zona Norte','bairro','Jardim América'),('Zona Norte','bairro','Pavuna'),('Zona Norte','bairro','Coelho Neto'),
    ('Zona Norte','bairro','Acari'),('Zona Norte','bairro','Barros Filho'),('Zona Norte','bairro','Costa Barros'),
    ('Zona Norte','bairro','Guadalupe'),('Zona Norte','bairro','Anchieta'),('Zona Norte','bairro','Ricardo de Albuquerque'),
    ('Zona Norte','bairro','Colégio'),('Zona Norte','bairro','Ilha do Governador'),('Zona Norte','bairro','Jardim Carioca'),
    ('Zona Norte','bairro','Portuguesa'),('Zona Norte','bairro','Zumbi'),('Zona Norte','bairro','Cidade Universitária'),
    ('Zona Norte','bairro','Engenheiro Leal'),('Zona Norte','bairro','Santo Cristo'),('Zona Norte','bairro','Caju'),
    ('Zona Norte','cidade','Niterói'),('Zona Norte','cidade','São Gonçalo'),('Zona Norte','cidade','Maricá'),
    ('Zona Norte','cidade','Itaboraí'),
    -- Zona Oeste
    ('Zona Oeste','bairro','Barra da Tijuca'),('Zona Oeste','bairro','Recreio dos Bandeirantes'),('Zona Oeste','bairro','Recreio'),
    ('Zona Oeste','bairro','Jacarepaguá'),('Zona Oeste','bairro','Taquara'),('Zona Oeste','bairro','Pechincha'),
    ('Zona Oeste','bairro','Freguesia'),('Zona Oeste','bairro','Freguesia (Jacarepaguá)'),('Zona Oeste','bairro','Anil'),
    ('Zona Oeste','bairro','Gardênia Azul'),('Zona Oeste','bairro','Cidade de Deus'),('Zona Oeste','bairro','Curicica'),
    ('Zona Oeste','bairro','Praça Seca'),('Zona Oeste','bairro','Vila Valqueire'),('Zona Oeste','bairro','Tanque'),
    ('Zona Oeste','bairro','Itanhangá'),('Zona Oeste','bairro','Vargem Grande'),('Zona Oeste','bairro','Vargem Pequena'),
    ('Zona Oeste','bairro','Camorim'),('Zona Oeste','bairro','Grumari'),('Zona Oeste','bairro','Barra Olímpica'),
    ('Zona Oeste','bairro','Jardim Sulacap'),('Zona Oeste','bairro','Sulacap'),('Zona Oeste','bairro','Realengo'),
    ('Zona Oeste','bairro','Padre Miguel'),('Zona Oeste','bairro','Bangu'),('Zona Oeste','bairro','Senador Camará'),
    ('Zona Oeste','bairro','Santíssimo'),('Zona Oeste','bairro','Campo Grande'),('Zona Oeste','bairro','Cosmos'),
    ('Zona Oeste','bairro','Inhoaíba'),('Zona Oeste','bairro','Paciência'),('Zona Oeste','bairro','Santa Cruz'),
    ('Zona Oeste','bairro','Sepetiba'),('Zona Oeste','bairro','Guaratiba'),('Zona Oeste','bairro','Pedra de Guaratiba'),
    ('Zona Oeste','bairro','Barra de Guaratiba'),('Zona Oeste','bairro','Ilha de Guaratiba'),('Zona Oeste','bairro','Magalhães Bastos'),
    ('Zona Oeste','bairro','Vila Militar'),('Zona Oeste','bairro','Deodoro'),('Zona Oeste','bairro','Senador Vasconcelos'),
    ('Zona Oeste','bairro','Campo dos Afonsos'),('Zona Oeste','bairro','Gericinó'),
    ('Zona Oeste','cidade','Itaguaí'),
    -- Baixada Fluminense
    ('Baixada','cidade','Duque de Caxias'),('Baixada','cidade','Nova Iguaçu'),('Baixada','cidade','São João de Meriti'),
    ('Baixada','cidade','Belford Roxo'),('Baixada','cidade','Nilópolis'),('Baixada','cidade','Mesquita'),
    ('Baixada','cidade','Queimados'),('Baixada','cidade','Japeri'),('Baixada','cidade','Magé'),
    ('Baixada','cidade','Seropédica'),('Baixada','cidade','Paracambi'),('Baixada','cidade','Guapimirim')
  ) as x(regiao, tipo, valor)
  join public.regioes g on g.praca_id = v_praca and g.nome = x.regiao
  on conflict (regiao_id, tipo, valor) do nothing;

  -- "O que entupiu" (os mais frequentes da planilha) --------------------
  insert into public.problemas (empresa_id, nome, ordem)
  select v_emp, nome, ordem from (values
    ('Pia da cozinha',1),('Vaso sanitário',2),('Ralo do banheiro',3),('Caixa de esgoto',4),
    ('Caixa de gordura',5),('Rede de esgoto',6),('Fossa',7),('Ralo externo',8),('Caixa de passagem',9),
    ('Ralo da varanda',10),('Ralo do box',11),('Ralo pluvial',12),('Ralo da cozinha',13),('Tanque',14),
    ('Coluna predial',15),('Esgoto da rua',16),('Lavabo',17),('Outro',99)
  ) as t(nome, ordem)
  on conflict (empresa_id, nome) do nothing;

  -- Motivos ------------------------------------------------------------
  insert into public.motivos (empresa_id, status, nome, ordem)
  select v_emp, status, nome, ordem from (values
    ('chamado','Parou de responder',1),('chamado','Não quis visita',2),('chamado','Só queria preço',3),
    ('chamado','Já resolveu',4),
    ('orcamento','Achou caro',1),('orcamento','Vai pensar / retornar',2),('orcamento','Fechou com outra empresa',3),
    ('no_local','Cliente ausente',1),('no_local','Serviço sem êxito',2),('no_local','Não aprovou no local',3),
    ('cancelado','Erro: região que não atendemos',1),('cancelado','Erro: serviço que não fazemos',2),
    ('cancelado','Erro: contato errado / spam',3),('cancelado','Demora no atendimento',4),
    ('cancelado','Desistiu',5),('cancelado','Cliente não estava no local',6),('cancelado','Outro',99),
    ('terceirizado','Caminhão de sucção',1),('terceirizado','Serviço que não fazemos',2)
  ) as t(status, nome, ordem)
  on conflict (empresa_id, status, nome) do nothing;

  -- Catálogo de serviços da OS (texto montado sozinho) ------------------
  insert into public.servicos (empresa_id, nome, modelo_texto, campos, unidade, ordem)
  select v_emp, nome, modelo, campos, unidade, ordem from (values
    ('Desobstrução (valor fechado)',
     'Referente à execução do serviço de manutenção, desobstrução, limpeza e higienização da tubulação {local}, mediante a utilização do equipamento {equipamento}, ao custo de {valor}.',
     array['local','equipamento'], 'UN', 1),
    ('Desobstrução por metro',
     'Referente à execução do serviço de manutenção, desobstrução, limpeza e higienização da tubulação {local}, mediante a utilização do equipamento {equipamento} ao custo de {valor_unitario} por metro linear, foram utilizados {quantidade} metros, totalizando {valor}.',
     array['local','equipamento'], 'M', 2),
    ('Hidrojateamento',
     'Referente à execução do serviço de hidrojateamento da tubulação {local}, ao custo de {valor}.',
     array['local'], 'UN', 3),
    ('Limpeza de caixa de gordura',
     'Referente à limpeza e higienização da caixa de gordura, ao custo de {valor}.',
     array[]::text[], 'UN', 4),
    ('Limpeza de fossa / sucção',
     'Referente à limpeza de fossa com caminhão de sucção, {quantidade} {unidade}, ao custo de {valor}.',
     array[]::text[], 'UN', 5),
    ('Visita técnica',
     'Visita técnica para avaliação, ao custo de {valor}.',
     array[]::text[], 'UN', 6)
  ) as t(nome, modelo, campos, unidade, ordem)
  on conflict (empresa_id, nome) do nothing;
  -- Categorias financeiras (a migration 0002 cria para empresas que já existiam)
  if to_regclass('public.categorias_financeiras') is not null then
    insert into public.categorias_financeiras (empresa_id, tipo, nome, ordem)
    select v_emp, c.tipo, c.nome, c.ordem from (values
      ('saida', 'Comissão de técnico', 1), ('saida', 'Combustível', 2), ('saida', 'Google Ads', 3),
      ('saida', 'Salários', 4), ('saida', 'Aluguel', 5), ('saida', 'Material e peças', 6),
      ('saida', 'Manutenção de equipamento', 7), ('saida', 'Impostos', 8), ('saida', 'Telefone e internet', 9),
      ('saida', 'Outros', 99),
      ('entrada', 'Repasse de terceirizado', 1), ('entrada', 'Serviço avulso', 2), ('entrada', 'Outros', 99)
    ) as c(tipo, nome, ordem)
    on conflict (empresa_id, tipo, nome) do nothing;
  end if;
end $$;
