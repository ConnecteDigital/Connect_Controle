-- =====================================================================
-- NFS-e Nacional (Sefin) emitida pelo próprio sistema.
--
-- * nfse_config: dados do prestador, códigos do serviço, ambiente e o
--   certificado A1 (.pfx + senha) CIFRADO com AES-256-GCM. A chave fica só
--   na Vercel (NFSE_CHAVE); o banco guarda texto ilegível sem ela.
--   Só o master mexe. O texto cifrado nunca sai por select comum: só pela
--   função nfse_certificado(), que o servidor chama na hora de emitir.
-- * notas_fiscais: ganha chave de acesso, DPS, ISS, tomador e o XML da nota.
--   Atendentes emitem (pode_operar), pelas funções abaixo.
-- =====================================================================

create table if not exists public.nfse_config (
  empresa_id        uuid primary key references public.empresas(id) on delete cascade,
  ambiente          text not null default 'homologacao' check (ambiente in ('homologacao', 'producao')),
  -- prestador
  cnpj              text not null,
  razao_social      text not null,
  inscricao_municipal text,
  fone              text,
  email             text,
  cep               text,
  logradouro        text,
  numero            text,
  bairro            text,
  cidade            text,
  uf                text,
  ibge              text not null,              -- município do prestador (cLocEmi)
  -- Simples Nacional
  op_simp_nac       smallint not null default 3 check (op_simp_nac in (1, 2, 3)),
  reg_ap_trib_sn    smallint not null default 1 check (reg_ap_trib_sn in (1, 2, 3)),
  reg_esp_trib      smallint not null default 0,
  p_tot_trib_sn     numeric(5,2) not null default 0,
  -- serviço
  ctribnac          text not null default '071301',
  cnbs              text not null default '118032100',
  aliquota_iss      numeric(5,2) not null default 2,
  -- ISS retido pelo tomador só quando ele é CNPJ deste município
  ibge_retencao     text,
  -- série da DPS: 70000+ é do emissor web; aqui usamos outra
  serie             text not null default '1' check (serie ~ '^[0-9]{1,5}$'),
  -- certificado A1
  cert_cifrado      text,
  cert_titular      text,
  cert_cnpj         text,
  cert_validade     timestamptz,
  cert_enviado_em   timestamptz,
  cert_enviado_por  uuid references public.profiles(id) on delete set null,
  updated_at        timestamptz not null default now()
);

alter table public.nfse_config enable row level security;

drop policy if exists nfse_config_select on public.nfse_config;
create policy nfse_config_select on public.nfse_config for select using (empresa_id = public.minha_empresa());
drop policy if exists nfse_config_write on public.nfse_config;
create policy nfse_config_write on public.nfse_config for all
  using (empresa_id = public.minha_empresa() and public.sou_gestor())
  with check (empresa_id = public.minha_empresa() and public.sou_gestor());

-- o texto cifrado não sai por select: só as outras colunas
revoke all on public.nfse_config from anon, authenticated;
grant select (
  empresa_id, ambiente, cnpj, razao_social, inscricao_municipal, fone, email, cep, logradouro, numero, bairro,
  cidade, uf, ibge, op_simp_nac, reg_ap_trib_sn, reg_esp_trib, p_tot_trib_sn, ctribnac, cnbs, aliquota_iss,
  ibge_retencao, serie, cert_titular, cert_cnpj, cert_validade, cert_enviado_em, cert_enviado_por, updated_at
) on public.nfse_config to authenticated;
grant insert, update on public.nfse_config to authenticated;

drop trigger if exists nfse_config_updated_at on public.nfse_config;
create trigger nfse_config_updated_at before update on public.nfse_config
  for each row execute function public.set_updated_at();

-- dados do prestador (das notas emitidas pelo emissor web)
insert into public.nfse_config (empresa_id, cnpj, razao_social, fone, email, cep, logradouro, numero, bairro, cidade, uf, ibge, ibge_retencao)
select id, '49573820000161', 'DESENTUPIDORA E DEDETIZADORA SERVICE LTDA', '14996577841', 'jautec@live.com',
       '17056030', 'RUA ROSEVALDO DE ABREU RIBEIRO', '536', 'JARDIM OURO VERDE', 'Bauru', 'SP', '3506003', '3506003'
from public.empresas where slug = 'sos-desentupidora'
on conflict (empresa_id) do nothing;

-- ---------------------------------------------------------------------
-- notas_fiscais: campos da NFS-e nacional
-- ---------------------------------------------------------------------
alter table public.notas_fiscais
  add column if not exists ambiente        text not null default 'producao' check (ambiente in ('homologacao', 'producao')),
  add column if not exists serie           text,
  add column if not exists numero_dps      bigint,
  add column if not exists dps_id          text,
  add column if not exists chave_acesso    text,
  add column if not exists competencia     date,
  add column if not exists descricao       text,
  add column if not exists tomador         jsonb,     -- {tipo, doc, nome, cep, logradouro, numero, complemento, bairro, cidade, uf, ibge, email, fone}
  add column if not exists local_ibge      text,      -- local da prestação
  add column if not exists local_nome      text,
  add column if not exists iss_retido      boolean not null default false,
  add column if not exists aliquota        numeric(5,2),
  add column if not exists valor_iss       numeric(12,2) not null default 0,
  add column if not exists valor_liquido   numeric(12,2),
  add column if not exists xml             text,      -- XML da NFS-e autorizada
  add column if not exists atualizada_em   timestamptz;

-- uma nota valendo por OS e ambiente (erro e cancelada não contam)
drop index if exists public.notas_fiscais_os_ativa;
create unique index if not exists notas_fiscais_os_valendo
  on public.notas_fiscais (os_id, ambiente) where status in ('processando', 'emitida');
create unique index if not exists notas_fiscais_dps on public.notas_fiscais (empresa_id, ambiente, dps_id) where dps_id is not null;
create index if not exists notas_fiscais_empresa on public.notas_fiscais (empresa_id, created_at desc);

-- escrita direta só do master; atendente passa pelas funções
drop policy if exists notas_fiscais_write on public.notas_fiscais;
create policy notas_fiscais_write on public.notas_fiscais for all
  using (empresa_id = public.minha_empresa() and public.sou_gestor())
  with check (empresa_id = public.minha_empresa() and public.sou_gestor());

create or replace function public.pode_emitir_nota()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select papel in ('master', 'atendente', 'financeiro') from public.profiles where id = auth.uid() and ativo), false)
$$;

-- Texto cifrado do certificado, para o servidor decifrar na hora de emitir.
create or replace function public.nfse_certificado()
returns text language plpgsql stable security definer set search_path = public as $$
begin
  if not public.pode_emitir_nota() then raise exception 'Sem permissão para emitir nota'; end if;
  return (select cert_cifrado from public.nfse_config where empresa_id = public.minha_empresa());
end $$;

-- Guarda o certificado (já cifrado pelo servidor) e o que se lê dele.
create or replace function public.nfse_salvar_certificado(p_cifrado text, p_titular text, p_cnpj text, p_validade timestamptz)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.sou_gestor() then raise exception 'Só o master configura o certificado'; end if;
  update public.nfse_config
     set cert_cifrado = p_cifrado, cert_titular = p_titular, cert_cnpj = p_cnpj, cert_validade = p_validade,
         cert_enviado_em = now(), cert_enviado_por = auth.uid()
   where empresa_id = public.minha_empresa();
  if not found then raise exception 'Configuração da nota não encontrada'; end if;
end $$;

-- Começa a emissão de uma OS: reserva o número da DPS e cria a nota em "processando".
-- p: {descricao, tomador, local_ibge, local_nome, iss_retido, aliquota, valor_iss, valor_liquido, competencia}
create or replace function public.nfse_iniciar(p_os uuid, p jsonb)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_emp uuid := public.minha_empresa();
  v_cfg public.nfse_config;
  v_os public.ordens_servico;
  v_num bigint;
  v_id uuid;
begin
  if not public.pode_emitir_nota() then raise exception 'Sem permissão para emitir nota'; end if;
  select * into v_cfg from public.nfse_config where empresa_id = v_emp;
  if not found then raise exception 'Nota fiscal não configurada'; end if;
  select * into v_os from public.ordens_servico where id = p_os and empresa_id = v_emp for update;
  if not found then raise exception 'OS não encontrada'; end if;
  if v_os.total <= 0 then raise exception 'OS sem valor'; end if;
  if exists (select 1 from public.notas_fiscais where os_id = p_os and ambiente = v_cfg.ambiente and status = 'emitida') then
    raise exception 'Essa OS já tem nota emitida';
  end if;
  if exists (select 1 from public.notas_fiscais where os_id = p_os and ambiente = v_cfg.ambiente and status = 'processando') then
    raise exception 'Já tem uma emissão em andamento para essa OS';
  end if;

  v_num := public.proxima_sequencia(v_emp, 'nfse_dps_' || v_cfg.ambiente || '_' || v_cfg.serie);

  insert into public.notas_fiscais (
    empresa_id, os_id, status, valor, tomador_nome, tomador_doc, provedor, ambiente, serie, numero_dps,
    competencia, descricao, tomador, local_ibge, local_nome, iss_retido, aliquota, valor_iss, valor_liquido, atualizada_em
  ) values (
    v_emp, p_os, 'processando', v_os.total, p->'tomador'->>'nome', nullif(p->'tomador'->>'doc', ''), 'nfse_nacional',
    v_cfg.ambiente, v_cfg.serie, v_num,
    coalesce((p->>'competencia')::date, (now() at time zone 'America/Sao_Paulo')::date),
    p->>'descricao', p->'tomador', p->>'local_ibge', p->>'local_nome',
    coalesce((p->>'iss_retido')::boolean, false), nullif(p->>'aliquota', '')::numeric,
    coalesce(nullif(p->>'valor_iss', '')::numeric, 0), coalesce(nullif(p->>'valor_liquido', '')::numeric, v_os.total), now()
  ) returning id into v_id;

  return json_build_object('id', v_id, 'serie', v_cfg.serie, 'numero_dps', v_num, 'ambiente', v_cfg.ambiente);
end $$;

-- Registra o resultado do envio.
-- p: {status: emitida|erro|processando, dps_id, numero, chave_acesso, xml, mensagem, emitida_em}
create or replace function public.nfse_resultado(p_nota uuid, p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_status text := p->>'status';
begin
  if not public.pode_emitir_nota() then raise exception 'Sem permissão para emitir nota'; end if;
  if v_status not in ('emitida', 'erro', 'processando') then raise exception 'Status inválido'; end if;
  update public.notas_fiscais n
     set status = v_status,
         dps_id = coalesce(p->>'dps_id', n.dps_id),
         numero = coalesce(p->>'numero', n.numero),
         chave_acesso = coalesce(p->>'chave_acesso', n.chave_acesso),
         xml = coalesce(p->>'xml', n.xml),
         mensagem = p->>'mensagem',
         emitida_em = case when v_status = 'emitida' then coalesce((p->>'emitida_em')::timestamptz, now()) else n.emitida_em end,
         provedor_ref = coalesce(p->>'chave_acesso', n.provedor_ref),
         atualizada_em = now()
   where n.id = p_nota and n.empresa_id = public.minha_empresa()
     -- nota emitida não volta atrás por aqui
     and n.status <> 'emitida';
  if not found then raise exception 'Nota não encontrada ou já emitida'; end if;

  -- guarda o CPF/CNPJ no cadastro do cliente, se ainda não tinha
  if v_status = 'emitida' then
    update public.clientes c
       set cpf_cnpj = n.tomador_doc
      from public.notas_fiscais n
      join public.ordens_servico o on o.id = n.os_id
      join public.chamados ch on ch.id = o.chamado_id
     where n.id = p_nota and c.id = ch.cliente_id and n.tomador_doc is not null
       and coalesce(c.cpf_cnpj, '') = '';
  end if;
end $$;

revoke all on function public.pode_emitir_nota() from public, anon;
revoke all on function public.nfse_certificado() from public, anon;
revoke all on function public.nfse_salvar_certificado(text, text, text, timestamptz) from public, anon;
revoke all on function public.nfse_iniciar(uuid, jsonb) from public, anon;
revoke all on function public.nfse_resultado(uuid, jsonb) from public, anon;
grant execute on function public.pode_emitir_nota() to authenticated;
grant execute on function public.nfse_certificado() to authenticated;
grant execute on function public.nfse_salvar_certificado(text, text, text, timestamptz) to authenticated;
grant execute on function public.nfse_iniciar(uuid, jsonb) to authenticated;
grant execute on function public.nfse_resultado(uuid, jsonb) to authenticated;
