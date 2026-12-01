-- 0021: praça "Vila Velha" vira "Espírito Santo" — a campanha roda no estado
-- todo (Vila Velha, Vitória, Serra, Cariacica, Guarapari...). Nessa praça o
-- chamado pede a cidade (lista dos 78 municípios do ES, as principais
-- primeiro) e a lista mostra/filtra por cidade, como as zonas do Rio.
alter table public.pracas add column if not exists por_cidade boolean not null default false;
comment on column public.pracas.por_cidade is 'A praça cobre várias cidades: o novo chamado pede a cidade e a lista mostra/filtra por cidade.';

update public.pracas
set nome = 'Espírito Santo', por_cidade = true,
    cidades = array['Vila Velha', 'Vitória', 'Serra', 'Cariacica', 'Guarapari', 'Viana', 'Afonso Cláudio', 'Alegre', 'Alfredo Chaves', 'Alto Rio Novo', 'Anchieta', 'Apiacá', 'Aracruz', 'Atílio Vivácqua', 'Baixo Guandu', 'Barra de São Francisco', 'Boa Esperança', 'Bom Jesus do Norte', 'Brejetuba', 'Cachoeiro de Itapemirim', 'Castelo', 'Colatina', 'Conceição da Barra', 'Conceição do Castelo', 'Divino de São Lourenço', 'Domingos Martins', 'Dores do Rio Preto', 'Ecoporanga', 'Fundão', 'Governador Lindenberg', 'Guaçuí', 'Ibatiba', 'Ibiraçu', 'Ibitirama', 'Iconha', 'Irupi', 'Itaguaçu', 'Itapemirim', 'Itarana', 'Iúna', 'Jaguaré', 'Jerônimo Monteiro', 'João Neiva', 'Laranja da Terra', 'Linhares', 'Mantenópolis', 'Marataízes', 'Marechal Floriano', 'Marilândia', 'Mimoso do Sul', 'Montanha', 'Mucurici', 'Muniz Freire', 'Muqui', 'Nova Venécia', 'Pancas', 'Pedro Canário', 'Pinheiros', 'Piúma', 'Ponto Belo', 'Presidente Kennedy', 'Rio Bananal', 'Rio Novo do Sul', 'Santa Leopoldina', 'Santa Maria de Jetibá', 'Santa Teresa', 'Sooretama', 'São Domingos do Norte', 'São Gabriel da Palha', 'São José do Calçado', 'São Mateus', 'São Roque do Canaã', 'Vargem Alta', 'Venda Nova do Imigrante', 'Vila Pavão', 'Vila Valério', 'Água Doce do Norte', 'Águia Branca']
where nome = 'Vila Velha' and uf = 'ES';
