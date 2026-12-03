-- 20261202120400_conductores_asignaciones.sql
-- Conductor y asignación conductor-vehículo.
-- La asignación es la ÚNICA fuente de verdad de "quién maneja qué bus" y de su salario/comisión
-- (Base44 lo repetía en Bus, ConductorERP y AsignacionConductorVehiculo).

-- ---------------------------------------------------------------- conductor

create table public.conductor (
  id                 uuid primary key default gen_random_uuid(),
  organizacion_id    uuid not null references public.organizacion (id) on delete restrict,
  -- Usuario con el que el conductor inicia sesión (opcional: no todos tienen cuenta).
  usuario_id         uuid references auth.users (id) on delete set null,
  nombre             text not null check (length(btrim(nombre)) > 0),
  cedula             text not null,
  telefono           text,
  fecha_ingreso      date,
  eps                text,
  arl                text,
  caja_compensacion  text,
  activo             boolean not null default true,
  motivo_inactivacion text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),

  constraint conductor_cedula_canonica
    check (cedula = regexp_replace(cedula, '[^0-9A-Za-z]', '', 'g') and length(cedula) > 0),
  constraint conductor_inactivo_requiere_motivo
    check (activo or nullif(btrim(motivo_inactivacion), '') is not null),
  constraint conductor_cedula_unica unique (organizacion_id, cedula),
  constraint conductor_org_id_unico unique (organizacion_id, id)
);

create unique index conductor_usuario_unico
  on public.conductor (organizacion_id, usuario_id)
  where usuario_id is not null;

create or replace function public.conductor_normalizar()
returns trigger
language plpgsql
as $$
begin
  new.cedula := regexp_replace(coalesce(new.cedula, ''), '[^0-9A-Za-z]', '', 'g');
  return new;
end;
$$;

create trigger conductor_normalizar before insert or update on public.conductor
  for each row execute function public.conductor_normalizar();
create trigger conductor_updated_at before update on public.conductor
  for each row execute function public.set_updated_at();
create trigger auditar_conductor after insert or update or delete on public.conductor
  for each row execute function public.auditar();

-- ---------------------------------------------------------------- asignación

create table public.asignacion (
  id                     uuid primary key default gen_random_uuid(),
  organizacion_id        uuid not null,
  vehiculo_id            uuid not null,
  conductor_id           uuid not null,
  rol                    text not null default 'principal'
                           check (rol in ('principal', 'secundario')),
  fecha_inicio           date not null,
  fecha_fin              date,           -- null = vigente
  motivo_fin             text,
  -- Dinero en pesos enteros (nunca decimales flotantes).
  salario_mensual        bigint check (salario_mensual is null or salario_mensual >= 0),
  comision_por_pasajero  bigint check (comision_por_pasajero is null or comision_por_pasajero >= 0),
  -- Estructura de tramos pendiente de confirmar con el cliente (ver docs/preguntas-abiertas.md).
  comision_tramos        jsonb,
  observaciones          text,
  soporte_path           text,
  creado_por             uuid,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),

  constraint asignacion_vehiculo_fk
    foreign key (organizacion_id, vehiculo_id)
    references public.vehiculo (organizacion_id, id) on delete restrict,
  constraint asignacion_conductor_fk
    foreign key (organizacion_id, conductor_id)
    references public.conductor (organizacion_id, id) on delete restrict,
  constraint asignacion_fechas_validas
    check (fecha_fin is null or fecha_fin >= fecha_inicio),
  -- Un vehículo no puede tener dos conductores con el mismo rol en fechas que se traslapan.
  constraint asignacion_sin_traslape_vehiculo
    exclude using gist (
      vehiculo_id with =,
      rol with =,
      daterange(fecha_inicio, fecha_fin, '[]') with &&
    )
);

-- DECISIÓN PENDIENTE (docs/preguntas-abiertas.md, P-05): ¿un conductor puede estar
-- asignado a dos vehículos a la vez? Si NO, agregar:
--   alter table public.asignacion add constraint asignacion_sin_traslape_conductor
--     exclude using gist (conductor_id with =, daterange(fecha_inicio, fecha_fin, '[]') with &&);

create index asignacion_vehiculo_idx  on public.asignacion (organizacion_id, vehiculo_id);
create index asignacion_conductor_idx on public.asignacion (organizacion_id, conductor_id);

create or replace function public.asignacion_creado_por()
returns trigger
language plpgsql
as $$
begin
  new.creado_por := coalesce(new.creado_por, (select auth.uid()));
  return new;
end;
$$;

create trigger asignacion_creado_por before insert on public.asignacion
  for each row execute function public.asignacion_creado_por();
create trigger asignacion_updated_at before update on public.asignacion
  for each row execute function public.set_updated_at();
create trigger auditar_asignacion after insert or update or delete on public.asignacion
  for each row execute function public.auditar();

-- ---------------------------------------------------------------- vehículos del conductor
-- Vehículos con asignación vigente hoy para el usuario conductor actual.

create or replace function public.mis_vehiculos_asignados()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select a.vehiculo_id
  from public.asignacion a
  join public.conductor c
    on c.organizacion_id = a.organizacion_id and c.id = a.conductor_id
  where c.usuario_id = (select auth.uid())
    and c.activo
    and a.fecha_inicio <= public.hoy(a.organizacion_id)
    and (a.fecha_fin is null or a.fecha_fin >= public.hoy(a.organizacion_id));
$$;

revoke all on function public.mis_vehiculos_asignados() from public, anon;
grant execute on function public.mis_vehiculos_asignados() to authenticated;

-- ---------------------------------------------------------------- RLS

alter table public.conductor  enable row level security;
alter table public.asignacion enable row level security;

revoke all on public.conductor, public.asignacion from anon;

grant select, insert, update, delete on public.conductor  to authenticated;
grant select, insert, update, delete on public.asignacion to authenticated;

-- vehiculo: propietario/administrador ven todos; el conductor solo el suyo vigente.
create policy vehiculo_select on public.vehiculo
  for select to authenticated
  using (
    public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[])
    or id in (select public.mis_vehiculos_asignados())
  );

create policy vehiculo_insert on public.vehiculo
  for insert to authenticated
  with check (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));

create policy vehiculo_update on public.vehiculo
  for update to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]))
  with check (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));

-- Solo el propietario borra; en la práctica se desactiva (activo = false).
create policy vehiculo_delete on public.vehiculo
  for delete to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario']::public.rol_membresia[]));

-- conductor: propietario/administrador ven todos; el conductor solo su propia ficha.
create policy conductor_select on public.conductor
  for select to authenticated
  using (
    public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[])
    or usuario_id = (select auth.uid())
  );

create policy conductor_insert on public.conductor
  for insert to authenticated
  with check (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));

create policy conductor_update on public.conductor
  for update to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]))
  with check (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));

create policy conductor_delete on public.conductor
  for delete to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario']::public.rol_membresia[]));

-- asignacion: contiene salario y comisión, así que el conductor NO la ve.
create policy asignacion_todo on public.asignacion
  for all to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]))
  with check (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));
