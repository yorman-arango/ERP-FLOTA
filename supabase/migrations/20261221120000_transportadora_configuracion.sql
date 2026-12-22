-- 20261221120000_transportadora_configuracion.sql
-- Módulo 2, etapa A: a qué empresa está afiliado cada bus y con qué valores trabaja.
-- Lo propio de una transportadora (pasaje, alistada) es configuración con fecha de vigencia,
-- nunca un número en el código. Un bus sin afiliación es válido: simplemente no tiene esos valores.

-- ---------------------------------------------------------------- transportadora
-- Catálogo de la plataforma (sin organizacion_id): solo lectura para los usuarios, se amplía con migraciones.

create table public.transportadora (
  id          uuid primary key default gen_random_uuid(),
  nombre      text not null check (length(btrim(nombre)) > 0),
  created_at  timestamptz not null default now(),
  constraint transportadora_nombre_unico unique (nombre)
);

insert into public.transportadora (nombre) values ('Transportes Medellín');

alter table public.transportadora enable row level security;
revoke all on public.transportadora from anon, authenticated;
grant select on public.transportadora to authenticated;

create policy transportadora_select on public.transportadora
  for select to authenticated using (true);

-- ---------------------------------------------------------------- afiliación

create table public.afiliacion (
  id                 uuid primary key default gen_random_uuid(),
  organizacion_id    uuid not null references public.organizacion (id) on delete restrict,
  vehiculo_id        uuid not null,
  transportadora_id  uuid not null references public.transportadora (id) on delete restrict,
  fecha_inicio       date not null,
  fecha_fin          date,           -- null = vigente
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),

  constraint afiliacion_org_id_unico unique (organizacion_id, id),
  constraint afiliacion_vehiculo_fk
    foreign key (organizacion_id, vehiculo_id)
    references public.vehiculo (organizacion_id, id) on delete restrict,
  constraint afiliacion_fechas_validas
    check (fecha_fin is null or fecha_fin >= fecha_inicio),
  -- Un bus pertenece a una sola empresa en cada fecha (RN-CFG-01).
  constraint afiliacion_sin_traslape
    exclude using gist (vehiculo_id with =, daterange(fecha_inicio, fecha_fin, '[]') with &&)
);

create index afiliacion_vehiculo_idx on public.afiliacion (organizacion_id, vehiculo_id);

create trigger afiliacion_updated_at before update on public.afiliacion
  for each row execute function public.set_updated_at();
create trigger auditar_afiliacion after insert or update or delete on public.afiliacion
  for each row execute function public.auditar();

-- ---------------------------------------------------------------- parámetro operativo
-- Cada fila dice "desde esta fecha, el valor es X" y rige hasta el siguiente cambio.
-- Así no puede haber traslapes ni huecos entre dos valores (RN-CFG-02).

create table public.parametro_operativo (
  id                 uuid primary key default gen_random_uuid(),
  organizacion_id    uuid not null references public.organizacion (id) on delete restrict,
  transportadora_id  uuid references public.transportadora (id) on delete restrict,
  clave              text not null,
  valor              bigint not null,
  vigente_desde      date not null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),

  constraint parametro_org_id_unico unique (organizacion_id, id),
  constraint parametro_clave_valida check (clave in ('pasaje', 'alistada', 'tolerancia_cuadre')),
  constraint parametro_valor_no_negativo check (valor >= 0),
  -- La tolerancia es de toda la organización; los demás valores dependen de la empresa.
  constraint parametro_empresa_segun_clave
    check ((clave = 'tolerancia_cuadre') = (transportadora_id is null)),
  constraint parametro_fecha_unica
    unique nulls not distinct (organizacion_id, transportadora_id, clave, vigente_desde)
);

create trigger parametro_operativo_updated_at before update on public.parametro_operativo
  for each row execute function public.set_updated_at();
create trigger auditar_parametro_operativo after insert or update or delete on public.parametro_operativo
  for each row execute function public.auditar();

-- ---------------------------------------------------------------- concepto
-- Qué puede aparecer en un recibo. Los que llevan codigo los usa el sistema; el usuario agrega los suyos.
-- El ACPM no es un concepto: cada tanqueo irá en carga_combustible (RN-COM-01).

create table public.concepto (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references public.organizacion (id) on delete restrict,
  codigo           text,
  nombre           text not null,
  -- Sentido sugerido al agregarlo a un recibo: resta (descuento) o suma (adicion) al neto.
  sentido          text not null default 'descuento',
  activo           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint concepto_org_id_unico unique (organizacion_id, id),
  constraint concepto_codigo_unico unique (organizacion_id, codigo),
  constraint concepto_nombre_valido check (length(btrim(nombre)) > 0 and nombre = btrim(nombre)),
  constraint concepto_sentido_valido check (sentido in ('descuento', 'adicion')),
  constraint concepto_basico_activo check (activo or codigo is null or codigo not in ('sueldo', 'alistada'))
);

create unique index concepto_nombre_unico on public.concepto (organizacion_id, lower(nombre));

create trigger concepto_updated_at before update on public.concepto
  for each row execute function public.set_updated_at();
create trigger auditar_concepto after insert or update or delete on public.concepto
  for each row execute function public.auditar();

-- ---------------------------------------------------------------- valores iniciales de cada organización

create or replace function public.configuracion_inicial(p_org uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.concepto (organizacion_id, codigo, nombre, sentido) values
    (p_org, 'sueldo',       'Sueldo del conductor',       'descuento'),
    (p_org, 'alistada',     'Alistada',                   'descuento'),
    (p_org, 'varios',       'Varios (viáticos)',          'descuento'),
    (p_org, 'repuestos',    'Repuestos y reparaciones',   'descuento'),
    (p_org, 'lavado',       'Lavado',                     'descuento'),
    (p_org, 'rifa',         'Rifa',                       'descuento'),
    (p_org, 'devolucion',   'Devolución a la empresa',    'descuento'),
    (p_org, 'reposicion',   'Reposición de la empresa',   'adicion'),
    (p_org, 'otro',         'Otro',                       'descuento');

  -- Los recibos se redondean a miles: hasta $999 de diferencia cuadra. Cada organización puede cambiarlo.
  insert into public.parametro_operativo (organizacion_id, clave, valor, vigente_desde)
  values (p_org, 'tolerancia_cuadre', 999, date '2000-01-01');
$$;

revoke all on function public.configuracion_inicial(uuid) from public, anon, authenticated;

create or replace function public.organizacion_configuracion_inicial()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.configuracion_inicial(new.id);
  return null;
end;
$$;

revoke all on function public.organizacion_configuracion_inicial() from public, anon, authenticated;

create trigger organizacion_configuracion_inicial after insert on public.organizacion
  for each row execute function public.organizacion_configuracion_inicial();

-- Organizaciones que ya existían.
select public.configuracion_inicial(o.id) from public.organizacion o;

-- ---------------------------------------------------------------- pago por viaje

alter table public.asignacion
  add column valor_por_viaje bigint,
  add constraint asignacion_valor_por_viaje_check check (valor_por_viaje is null or valor_por_viaje >= 0);

-- ---------------------------------------------------------------- consultas por fecha
-- security invoker (por defecto): respetan la RLS de quien consulta.

create or replace function public.transportadora_vigente(p_vehiculo uuid, p_fecha date)
returns uuid
language sql
stable
set search_path = ''
as $$
  select a.transportadora_id
  from public.afiliacion a
  where a.vehiculo_id = p_vehiculo
    and a.fecha_inicio <= p_fecha
    and (a.fecha_fin is null or a.fecha_fin >= p_fecha);
$$;

-- El valor que regía en p_fecha, o null si no hay ninguno. Nunca "el último registro" (RN-GAS-06).
create or replace function public.parametro_vigente(p_org uuid, p_transportadora uuid, p_clave text, p_fecha date)
returns bigint
language sql
stable
set search_path = ''
as $$
  select p.valor
  from public.parametro_operativo p
  where p.organizacion_id = p_org
    and p.transportadora_id is not distinct from p_transportadora
    and p.clave = p_clave
    and p.vigente_desde <= p_fecha
  order by p.vigente_desde desc
  limit 1;
$$;

revoke all on function public.transportadora_vigente(uuid, date)                from public, anon;
revoke all on function public.parametro_vigente(uuid, uuid, text, date)         from public, anon;
grant execute on function public.transportadora_vigente(uuid, date)             to authenticated;
grant execute on function public.parametro_vigente(uuid, uuid, text, date)      to authenticated;

-- ---------------------------------------------------------------- vistas de lectura (estado calculado)

create view public.afiliacion_detalle
with (security_invoker = true)
as
select
  a.id,
  a.organizacion_id,
  a.vehiculo_id,
  a.transportadora_id,
  a.fecha_inicio,
  a.fecha_fin,
  v.placa,
  v.movil,
  t.nombre as transportadora_nombre,
  case
    when a.fecha_inicio > public.hoy(a.organizacion_id) then 'programada'
    when a.fecha_fin is not null and a.fecha_fin < public.hoy(a.organizacion_id) then 'terminada'
    else 'vigente'
  end as estado
from public.afiliacion a
join public.vehiculo v on v.organizacion_id = a.organizacion_id and v.id = a.vehiculo_id
join public.transportadora t on t.id = a.transportadora_id;

create view public.parametro_detalle
with (security_invoker = true)
as
select
  p.id,
  p.organizacion_id,
  p.transportadora_id,
  p.clave,
  p.valor,
  p.vigente_desde,
  t.nombre as transportadora_nombre,
  case
    when p.vigente_desde > public.hoy(p.organizacion_id) then 'programado'
    when p.vigente_desde = max(p.vigente_desde) filter (where p.vigente_desde <= public.hoy(p.organizacion_id))
      over (partition by p.organizacion_id, p.transportadora_id, p.clave) then 'vigente'
    else 'anterior'
  end as estado
from public.parametro_operativo p
left join public.transportadora t on t.id = p.transportadora_id;

-- Misma vista del módulo 1 con la columna nueva al final.
create or replace view public.asignacion_detalle
with (security_invoker = true)
as
select
  a.id,
  a.organizacion_id,
  a.vehiculo_id,
  a.conductor_id,
  a.rol,
  a.fecha_inicio,
  a.fecha_fin,
  a.motivo_fin,
  a.salario_mensual,
  a.comision_por_pasajero,
  a.observaciones,
  v.placa,
  v.movil,
  c.nombre  as conductor_nombre,
  c.cedula  as conductor_cedula,
  case
    when a.fecha_inicio > public.hoy(a.organizacion_id) then 'programada'
    when a.fecha_fin is not null and a.fecha_fin < public.hoy(a.organizacion_id) then 'terminada'
    else 'vigente'
  end as estado,
  a.valor_por_viaje
from public.asignacion a
join public.vehiculo  v on v.organizacion_id = a.organizacion_id and v.id = a.vehiculo_id
join public.conductor c on c.organizacion_id = a.organizacion_id and c.id = a.conductor_id;

revoke all on public.afiliacion_detalle, public.parametro_detalle from anon, authenticated;
grant select on public.afiliacion_detalle, public.parametro_detalle to authenticated;

-- ---------------------------------------------------------------- RLS

alter table public.afiliacion          enable row level security;
alter table public.parametro_operativo enable row level security;
alter table public.concepto            enable row level security;

revoke all on public.afiliacion, public.parametro_operativo, public.concepto from anon, authenticated;

-- Las afiliaciones se terminan y los conceptos se inactivan: no se borran.
-- Un valor digitado por error sí se puede quitar (queda en la auditoría).
grant select, insert, update on public.afiliacion to authenticated;
grant select, insert, update, delete on public.parametro_operativo to authenticated;
-- El codigo lo asigna solo el sistema.
grant select on public.concepto to authenticated;
grant insert (organizacion_id, nombre, sentido) on public.concepto to authenticated;
grant update (nombre, sentido, activo) on public.concepto to authenticated;

create policy afiliacion_todo on public.afiliacion
  for all to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]))
  with check (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));

create policy parametro_operativo_todo on public.parametro_operativo
  for all to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]))
  with check (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));

create policy concepto_todo on public.concepto
  for all to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]))
  with check (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));
