-- Localização exata do cliente (link do mapa ou coordenadas que ele manda no
-- WhatsApp). Quando preenchida, é o link que vai no romaneio para o técnico,
-- no lugar da busca pelo endereço digitado (que o Google erra em conjunto
-- habitacional, rua com número no nome etc.).
alter table public.chamados
  add column if not exists localizacao text
  check (localizacao is null or length(localizacao) <= 600);
