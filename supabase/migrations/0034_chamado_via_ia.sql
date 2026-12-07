-- Chamado preenchido com a IA (gravação, conversa colada ou arquivo de áudio).
-- Só para o gestor acompanhar o uso; não entra no histórico de edições.
alter table public.chamados
  add column if not exists via_ia text check (via_ia is null or via_ia in ('gravacao', 'texto', 'arquivo'));

create or replace function public._chamados_historico()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_nome text := (select nome from public.profiles where id = auth.uid());
  v_campos text[];
begin
  if tg_op = 'INSERT' then
    insert into public.chamado_historico (empresa_id, chamado_id, usuario_id, usuario_nome, acao, para)
    values (new.empresa_id, new.id, v_uid, coalesce(v_nome, new.atendente_nome), 'criado', new.status);
    return new;
  end if;

  if new.excluido_em is distinct from old.excluido_em then
    insert into public.chamado_historico (empresa_id, chamado_id, usuario_id, usuario_nome, acao)
    values (new.empresa_id, new.id, v_uid, v_nome, case when new.excluido_em is null then 'restaurado' else 'excluido' end);
  end if;

  if new.status is distinct from old.status then
    insert into public.chamado_historico (empresa_id, chamado_id, usuario_id, usuario_nome, acao, de, para)
    values (new.empresa_id, new.id, v_uid, v_nome, 'status', old.status, new.status);
  end if;

  select array_agg(n.key order by n.key) into v_campos
  from jsonb_each(to_jsonb(new)) n
  join jsonb_each(to_jsonb(old)) o using (key)
  where n.value is distinct from o.value
    and n.key not in ('status', 'updated_at', 'updated_by', 'excluido_em', 'excluido_por', 'turno', 'regiao_id', 'telefone_norm', 'via_ia');

  if v_campos is not null then
    insert into public.chamado_historico (empresa_id, chamado_id, usuario_id, usuario_nome, acao, campos)
    values (new.empresa_id, new.id, v_uid, v_nome, 'editado', v_campos);
  end if;

  return new;
end $function$;
