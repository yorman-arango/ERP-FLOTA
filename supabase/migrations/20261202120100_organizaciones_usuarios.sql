-- 20261202120100_organizaciones_usuarios.sql
-- Multi-organización desde el día uno: hoy existe UNA organización (tu cliente),
-- pero toda tabla de negocio lleva organizacion_id y está protegida con RLS.

-- ---------------------------------------------------------------- tablas

create table public.organizacion (
  id               uuid primary key default gen_random_uuid(),
  nombre           text not null check (length(btrim(nombre)) > 0),
  nombre_legal     text,
  nit              text,
  zona_horaria     text not null default 'America/Bogota',
  moneda           text not null default 'COP',
  -- Módulos habilitados para esta organización (ver docs/01-producto.md).
  modulos_activos  text[] not null default array['nucleo'],
  activa           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table public.perfil (
  usuario_id  uuid primary key references auth.users (id) on delete cascade,
  nombre      text,
  telefono    text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create type public.rol_membresia as enum ('propietario', 'administrador', 'conductor');

create table public.membresia (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references public.organizacion (id) on delete cascade,
  usuario_id       uuid not null references auth.users (id) on delete cascade,
  rol              public.rol_membresia not null,
  activa           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (organizacion_id, usuario_id)
);

create index membresia_usuario_idx on public.membresia (usuario_id) where activa;

create trigger organizacion_updated_at before update on public.organizacion
  for each row execute function public.set_updated_at();
create trigger perfil_updated_at before update on public.perfil
  for each row execute function public.set_updated_at();
create trigger membresia_updated_at before update on public.membresia
  for each row execute function public.set_updated_at();

-- Cada usuario nuevo de Supabase Auth recibe su perfil.
create or replace function public.crear_perfil_al_registrar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.perfil (usuario_id, nombre)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'nombre', new.email));
  return new;
end;
$$;

create trigger crear_perfil_al_registrar
  after insert on auth.users
  for each row execute function public.crear_perfil_al_registrar();

-- ---------------------------------------------------------------- funciones de acceso
-- SECURITY DEFINER para poder consultar membresia sin disparar recursión de RLS.
-- Toda política de RLS del proyecto se escribe con estas funciones.

create or replace function public.mis_organizaciones()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.organizacion_id
  from public.membresia m
  where m.usuario_id = (select auth.uid())
    and m.activa;
$$;

create or replace function public.tiene_rol(org uuid, roles public.rol_membresia[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.membresia m
    where m.organizacion_id = org
      and m.usuario_id = (select auth.uid())
      and m.activa
      and m.rol = any (roles)
  );
$$;

-- Fecha "de hoy" según la zona horaria de la organización (no la del servidor).
create or replace function public.hoy(org uuid)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select (now() at time zone coalesce(
            (select o.zona_horaria from public.organizacion o where o.id = org),
            'UTC'))::date;
$$;

-- Crea una organización y deja al usuario actual como propietario.
-- (No hay INSERT directo sobre organizacion: solo se entra por aquí.)
create or replace function public.crear_organizacion(p_nombre text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_org uuid;
begin
  if v_uid is null then
    raise exception 'Se requiere un usuario autenticado' using errcode = '28000';
  end if;

  insert into public.organizacion (nombre) values (p_nombre) returning id into v_org;
  insert into public.membresia (organizacion_id, usuario_id, rol)
  values (v_org, v_uid, 'propietario');

  return v_org;
end;
$$;

revoke all on function public.mis_organizaciones()                           from public, anon;
revoke all on function public.tiene_rol(uuid, public.rol_membresia[])        from public, anon;
revoke all on function public.hoy(uuid)                                      from public, anon;
revoke all on function public.crear_organizacion(text)                       from public, anon;
grant execute on function public.mis_organizaciones()                        to authenticated;
grant execute on function public.tiene_rol(uuid, public.rol_membresia[])     to authenticated;
grant execute on function public.hoy(uuid)                                   to authenticated;
grant execute on function public.crear_organizacion(text)                    to authenticated;

-- ---------------------------------------------------------------- RLS

alter table public.organizacion enable row level security;
alter table public.perfil       enable row level security;
alter table public.membresia    enable row level security;

-- Defensa en profundidad: el rol anónimo no tiene acceso a ninguna tabla.
revoke all on public.organizacion, public.perfil, public.membresia from anon;

grant select, update on public.organizacion to authenticated;
grant select, update on public.perfil       to authenticated;
grant select, insert, update, delete on public.membresia to authenticated;

-- organizacion: la ven sus miembros; la edita propietario/administrador.
create policy organizacion_select on public.organizacion
  for select to authenticated
  using (id in (select public.mis_organizaciones()));

create policy organizacion_update on public.organizacion
  for update to authenticated
  using (public.tiene_rol(id, array['propietario', 'administrador']::public.rol_membresia[]))
  with check (public.tiene_rol(id, array['propietario', 'administrador']::public.rol_membresia[]));

-- perfil: cada uno ve y edita el suyo; propietario/administrador ven los de su organización.
create policy perfil_select on public.perfil
  for select to authenticated
  using (
    usuario_id = (select auth.uid())
    or exists (
      select 1
      from public.membresia m
      where m.usuario_id = perfil.usuario_id
        and public.tiene_rol(m.organizacion_id,
              array['propietario', 'administrador']::public.rol_membresia[])
    )
  );

create policy perfil_update on public.perfil
  for update to authenticated
  using (usuario_id = (select auth.uid()))
  with check (usuario_id = (select auth.uid()));

-- membresia: cada uno ve la suya; propietario/administrador ven todas las de su
-- organización; solo el propietario agrega, cambia o quita miembros.
create policy membresia_select on public.membresia
  for select to authenticated
  using (
    usuario_id = (select auth.uid())
    or public.tiene_rol(organizacion_id,
         array['propietario', 'administrador']::public.rol_membresia[])
  );

create policy membresia_insert on public.membresia
  for insert to authenticated
  with check (public.tiene_rol(organizacion_id, array['propietario']::public.rol_membresia[]));

create policy membresia_update on public.membresia
  for update to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario']::public.rol_membresia[]))
  with check (public.tiene_rol(organizacion_id, array['propietario']::public.rol_membresia[]));

create policy membresia_delete on public.membresia
  for delete to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario']::public.rol_membresia[]));
