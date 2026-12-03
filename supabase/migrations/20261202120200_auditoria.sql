-- 20261202120200_auditoria.sql
-- Auditoría única y de solo inserción (reemplaza HistorialCambio y las auditorías sueltas de Base44).
-- Para auditar una tabla nueva basta con agregarle el trigger auditar().

create table public.auditoria (
  id               bigint generated always as identity primary key,
  organizacion_id  uuid,
  usuario_id       uuid,
  tabla            text not null,
  registro_id      text,
  accion           text not null check (accion in ('INSERT', 'UPDATE', 'DELETE')),
  antes            jsonb,
  despues          jsonb,
  created_at       timestamptz not null default now()
);

create index auditoria_org_fecha_idx on public.auditoria (organizacion_id, created_at desc);
create index auditoria_tabla_registro_idx on public.auditoria (tabla, registro_id);

create or replace function public.auditar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fila jsonb;
  v_org  uuid;
begin
  v_fila := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;

  -- La tabla organizacion no tiene organizacion_id: su propia fila es la organización.
  v_org := coalesce(
    (v_fila ->> 'organizacion_id'),
    case when tg_table_name = 'organizacion' then v_fila ->> 'id' end
  )::uuid;

  insert into public.auditoria (organizacion_id, usuario_id, tabla, registro_id, accion, antes, despues)
  values (
    v_org,
    (select auth.uid()),
    tg_table_name,
    v_fila ->> 'id',
    tg_op,
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );

  return null;
end;
$$;

-- Nadie (ni siquiera un rol con permisos de escritura) modifica o borra la auditoría.
create or replace function public.auditoria_inmutable()
returns trigger
language plpgsql
as $$
begin
  raise exception 'La auditoría es de solo inserción' using errcode = '42501';
end;
$$;

create trigger auditoria_sin_update_delete
  before update or delete on public.auditoria
  for each row execute function public.auditoria_inmutable();

create trigger auditoria_sin_truncate
  before truncate on public.auditoria
  for each statement execute function public.auditoria_inmutable();

alter table public.auditoria enable row level security;

revoke all on public.auditoria from anon, authenticated;
grant select on public.auditoria to authenticated;

create policy auditoria_select on public.auditoria
  for select to authenticated
  using (public.tiene_rol(organizacion_id,
          array['propietario', 'administrador']::public.rol_membresia[]));

-- Auditoría de las tablas ya creadas.
create trigger auditar_organizacion after insert or update or delete on public.organizacion
  for each row execute function public.auditar();
create trigger auditar_membresia after insert or update or delete on public.membresia
  for each row execute function public.auditar();
