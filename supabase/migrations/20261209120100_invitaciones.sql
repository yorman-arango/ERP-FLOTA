-- 20261209120100_invitaciones.sql
-- Alta de usuarios por invitación (RN-ACC-06) y administración de miembros.
--
-- Flujo:
--   1. El propietario crea una fila en `invitacion` (correo + rol).
--   2. La Edge Function `invitar-usuario` envía el correo de Supabase Auth (necesita la service_role,
--      que nunca llega al navegador).
--   3. Cuando la persona inicia sesión con ese correo verificado, la app llama a
--      `aceptar_invitaciones()`, que crea su membresía.
--
-- Decisión 2026-12-09: por ahora los conductores son solo datos (ficha + asignación) y NO reciben acceso.
-- Solo se invita como propietario o administrador. Si el cliente decide que los conductores registren
-- la operación (P-04), una migración nueva amplía `invitacion_rol_permitido` y enlaza la ficha del conductor.
--
-- Errores propios de reglas: se lanzan con errcode P0001 y el mensaje es una clave fija
-- (p. ej. 'invitacion_ya_es_miembro') que la web traduce a español (web/src/lib/datos/errores.ts).

-- ---------------------------------------------------------------- tabla

-- Cuánto dura una invitación antes de vencer. Una sola definición (la usan el valor por defecto y renovar).
create or replace function public.invitacion_vigencia()
returns interval
language sql
immutable
as $$ select interval '7 days' $$;

create table public.invitacion (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references public.organizacion (id) on delete cascade,
  correo           text not null,
  rol              public.rol_membresia not null,
  -- invitado_por, usuario_id y anulada_por no llevan FK a auth.users (igual que asignacion.creado_por):
  -- así borrar un usuario de Auth no choca con la regla de que una invitación cerrada no cambia.
  invitado_por     uuid,
  vence_en         timestamptz not null default now() + public.invitacion_vigencia(),
  -- Aceptación: la llena solo aceptar_invitaciones().
  aceptada_en      timestamptz,
  usuario_id       uuid,
  -- Anulación: no se borran invitaciones, se anulan.
  anulada_en       timestamptz,
  anulada_por      uuid,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint invitacion_correo_canonico
    check (correo = lower(btrim(correo)) and correo ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  constraint invitacion_rol_permitido
    check (rol in ('propietario', 'administrador')),
  constraint invitacion_aceptada_o_anulada
    check (aceptada_en is null or anulada_en is null),
  constraint invitacion_org_id_unico unique (organizacion_id, id)
);

-- Una sola invitación pendiente por correo en cada organización.
create unique index invitacion_pendiente_unica
  on public.invitacion (organizacion_id, correo)
  where aceptada_en is null and anulada_en is null;

create index invitacion_correo_idx on public.invitacion (correo)
  where aceptada_en is null and anulada_en is null;

-- ---------------------------------------------------------------- triggers

create or replace function public.invitacion_antes_de_insertar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.correo := lower(btrim(coalesce(new.correo, '')));
  new.invitado_por := coalesce(new.invitado_por, (select auth.uid()));

  -- No se invita a quien ya es miembro activo de la organización.
  if exists (
    select 1
    from public.membresia m
    join auth.users u on u.id = m.usuario_id
    where m.organizacion_id = new.organizacion_id
      and m.activa
      and lower(u.email) = new.correo
  ) then
    raise exception 'invitacion_ya_es_miembro' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

-- Después de creada, una invitación solo cambia para anularse o renovar su vencimiento.
-- La aceptación solo la hace aceptar_invitaciones() (que corre como dueño de la función).
create or replace function public.invitacion_antes_de_actualizar()
returns trigger
language plpgsql
as $$
begin
  if new.organizacion_id <> old.organizacion_id
     or new.correo <> old.correo
     or new.rol <> old.rol
     or new.invitado_por is distinct from old.invitado_por
     or new.created_at <> old.created_at then
    raise exception 'invitacion_no_modificable' using errcode = 'P0001';
  end if;

  if old.aceptada_en is not null or old.anulada_en is not null then
    raise exception 'invitacion_cerrada' using errcode = 'P0001';
  end if;

  if current_user in ('authenticated', 'anon')
     and (new.aceptada_en is not null or new.usuario_id is not null) then
    raise exception 'invitacion_no_modificable' using errcode = 'P0001';
  end if;

  -- Al anular se usa la hora del servidor, no la del dispositivo.
  if new.anulada_en is not null then
    new.anulada_en  := now();
    new.anulada_por := coalesce(new.anulada_por, (select auth.uid()));
  end if;

  return new;
end;
$$;

create trigger invitacion_antes_de_insertar before insert on public.invitacion
  for each row execute function public.invitacion_antes_de_insertar();
create trigger invitacion_antes_de_actualizar before update on public.invitacion
  for each row execute function public.invitacion_antes_de_actualizar();
create trigger invitacion_updated_at before update on public.invitacion
  for each row execute function public.set_updated_at();
create trigger auditar_invitacion after insert or update or delete on public.invitacion
  for each row execute function public.auditar();

-- ---------------------------------------------------------------- membresía: siempre un propietario

-- Una organización no puede quedar sin propietario activo (desactivarlo, cambiarle el rol o quitarlo).
create or replace function public.membresia_conservar_propietario()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.rol = 'propietario' and old.activa
     and (tg_op = 'DELETE' or not new.activa or new.rol <> 'propietario')
     -- Si la organización misma se está borrando (cascada), no aplica.
     and exists (select 1 from public.organizacion o where o.id = old.organizacion_id)
     and not exists (
       select 1 from public.membresia m
       where m.organizacion_id = old.organizacion_id
         and m.id <> old.id
         and m.activa
         and m.rol = 'propietario'
     ) then
    raise exception 'membresia_ultimo_propietario' using errcode = 'P0001';
  end if;

  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger membresia_conservar_propietario before update or delete on public.membresia
  for each row execute function public.membresia_conservar_propietario();

-- ---------------------------------------------------------------- funciones

-- Acepta las invitaciones vigentes del usuario actual (por su correo VERIFICADO).
-- Devuelve los id de las organizaciones a las que quedó vinculado. Se llama al iniciar sesión.
create or replace function public.aceptar_invitaciones()
returns setof uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_correo text;
  r        record;
begin
  if v_uid is null then
    raise exception 'Se requiere un usuario autenticado' using errcode = '28000';
  end if;

  select lower(u.email) into v_correo
  from auth.users u
  where u.id = v_uid and u.email_confirmed_at is not null;

  if v_correo is null then
    return;
  end if;

  for r in
    select i.id, i.organizacion_id, i.rol
    from public.invitacion i
    where i.correo = v_correo
      and i.aceptada_en is null
      and i.anulada_en is null
      and i.vence_en > now()
    order by i.created_at
    for update
  loop
    insert into public.membresia (organizacion_id, usuario_id, rol)
    values (r.organizacion_id, v_uid, r.rol)
    on conflict (organizacion_id, usuario_id)
      do update set rol = excluded.rol, activa = true;

    update public.invitacion
    set aceptada_en = now(), usuario_id = v_uid
    where id = r.id;

    return next r.organizacion_id;
  end loop;
end;
$$;

-- Miembros de una organización con su correo (leído de auth.users, no copiado), paginado.
-- Solo para propietario y administrador; a los demás no les devuelve filas.
create or replace function public.miembros_organizacion(p_org uuid, p_desde int default 0, p_limite int default 25)
returns table (
  membresia_id uuid,
  usuario_id   uuid,
  nombre       text,
  correo       text,
  rol          public.rol_membresia,
  activa       boolean,
  desde        timestamptz,
  total        bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select m.id, m.usuario_id, p.nombre, u.email::text, m.rol, m.activa, m.created_at,
         count(*) over ()
  from public.membresia m
  join auth.users u on u.id = m.usuario_id
  left join public.perfil p on p.usuario_id = m.usuario_id
  where m.organizacion_id = p_org
    and public.tiene_rol(p_org, array['propietario', 'administrador']::public.rol_membresia[])
  order by m.activa desc, u.email
  offset greatest(p_desde, 0)
  limit least(greatest(p_limite, 1), 100);
$$;

-- Renueva el vencimiento de una invitación pendiente (al reenviarla). Corre con los permisos de quien
-- la llama: la RLS deja hacerlo solo al propietario. Devuelve null si no pudo (sin permiso o no existe).
create or replace function public.renovar_invitacion(p_id uuid)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  update public.invitacion
  set vence_en = now() + public.invitacion_vigencia()
  where id = p_id
  returning id;
$$;

revoke all on function public.renovar_invitacion(uuid)                  from public, anon;
grant execute on function public.renovar_invitacion(uuid)               to authenticated;
revoke all on function public.aceptar_invitaciones()                    from public, anon;
revoke all on function public.miembros_organizacion(uuid, int, int)     from public, anon;
grant execute on function public.aceptar_invitaciones()                 to authenticated;
grant execute on function public.miembros_organizacion(uuid, int, int)  to authenticated;

-- ---------------------------------------------------------------- RLS

alter table public.invitacion enable row level security;

-- Supabase da permisos amplios por defecto en public: se recortan explícitamente (sin DELETE).
revoke all on public.invitacion from anon, authenticated;
grant select, insert, update on public.invitacion to authenticated;

-- Solo el propietario invita y administra invitaciones (RN-ACC-03). No hay DELETE: se anulan.
create policy invitacion_select on public.invitacion
  for select to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario']::public.rol_membresia[]));

create policy invitacion_insert on public.invitacion
  for insert to authenticated
  with check (
    public.tiene_rol(organizacion_id, array['propietario']::public.rol_membresia[])
    and aceptada_en is null and usuario_id is null and anulada_en is null
  );

create policy invitacion_update on public.invitacion
  for update to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario']::public.rol_membresia[]))
  with check (public.tiene_rol(organizacion_id, array['propietario']::public.rol_membresia[]));
