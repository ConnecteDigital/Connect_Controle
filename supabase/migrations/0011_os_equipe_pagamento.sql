-- Campos da OS que aparecem no documento (mesmo formato do sistema antigo):
-- equipe (outros técnicos/ajudantes) e o texto livre "Dados de pagamento".
alter table public.ordens_servico add column if not exists equipe text;
alter table public.ordens_servico add column if not exists dados_pagamento text;
