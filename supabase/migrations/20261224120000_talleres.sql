-- 20261224120000_talleres.sql
-- Módulo 3, etapa C: servicios de taller, kilometraje y próximos mantenimientos.
--
-- * Un servicio NO guarda su costo: apunta al gasto o a la línea del recibo que lo pagó.
--   Dos trabajos de la misma visita pueden apuntar al mismo gasto.
-- * Un taller es un proveedor marcado como taller.
-- * El próximo mantenimiento sale del último servicio de cada tipo; el estado se calcula, no se guarda.

-- ---------------------------------------------------------------- tipo de mantenimiento

create table public.tipo_mantenimiento (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references public.organizacion (id) on delete restrict,
  nombre           text not null,
  -- Cada cuánto toca. Solo sirven para proponer el próximo; null = no se propone.
  cada_km          integer,
  cada_dias        integer,
  activo           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint tipo_mantenimiento_org_id_unico unique (organizacion_id, id),
  constraint tipo_mantenimiento_nombre_valido check (length(btrim(nombre)) > 0 and nombre = btrim(nombre)),
  constraint tipo_mantenimiento_cada_valido check (cada_km > 0 and cada_dias > 0)
);

create unique index tipo_mantenimiento_nombre_unico on public.tipo_mantenimiento (organizacion_id, lower(nombre));

create trigger tipo_mantenimiento_updated_at before update on public.tipo_mantenimiento
  for each row execute function public.set_updated_at();
create trigger auditar_tipo_mantenimiento after insert or update or delete on public.tipo_mantenimiento
  for each row execute function public.auditar();

-- ---------------------------------------------------------------- lectura de kilometraje

create table public.lectura_km (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references public.organizacion (id) on delete restrict,
  vehiculo_id      uuid not null,
  fecha_servicio   date not null,
  km               integer not null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint lectura_km_vehiculo_fk
    foreign key (organizacion_id, vehiculo_id) references public.vehiculo (organizacion_id, id) on delete restrict,
  -- Volver a escribir la del mismo día la corrige.
  constraint lectura_km_unica unique (vehiculo_id, fecha_servicio),
  constraint lectura_km_valida check (km between 0 and 9999999)
);

create trigger lectura_km_updated_at before update on public.lectura_km
  for each row execute function public.set_updated_at();
create trigger auditar_lectura_km after insert or update or delete on public.lectura_km
  for each row execute function public.auditar();

-- ---------------------------------------------------------------- servicio de taller

-- Permite exigir que el gasto enlazado sea del mismo bus.
alter table public.gasto add constraint gasto_org_id_vehiculo_unico unique (organizacion_id, id, vehiculo_id);

create table public.servicio_taller (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references public.organizacion (id) on delete restrict,
  vehiculo_id      uuid not null,
  tipo_id          uuid not null,
  proveedor_id     uuid,              -- null = no se hizo en un taller
  fecha_servicio   date not null,
  km               integer,
  trabajo          text,
  proximo_km       integer,
  proxima_fecha    date,
  gasto_id         uuid,
  linea_id         uuid,
  anulado_en       timestamptz,
  anulado_por      uuid,
  anulado_motivo   text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint servicio_vehiculo_fk
    foreign key (organizacion_id, vehiculo_id) references public.vehiculo (organizacion_id, id) on delete restrict,
  constraint servicio_tipo_fk
    foreign key (organizacion_id, tipo_id) references public.tipo_mantenimiento (organizacion_id, id) on delete restrict,
  constraint servicio_proveedor_fk
    foreign key (organizacion_id, proveedor_id) references public.proveedor (organizacion_id, id) on delete restrict,
  constraint servicio_gasto_fk
    foreign key (organizacion_id, gasto_id, vehiculo_id) references public.gasto (organizacion_id, id, vehiculo_id) on delete restrict,
  constraint servicio_linea_fk
    foreign key (organizacion_id, linea_id) references public.registro_diario_linea (organizacion_id, id) on delete restrict,
  constraint servicio_un_costo check (gasto_id is null or linea_id is null),
  constraint servicio_km_valido check (km between 0 and 9999999),
  constraint servicio_proximo_km_valido check (proximo_km <= 9999999 and proximo_km > coalesce(km, 0)),
  constraint servicio_proxima_fecha_valida check (proxima_fecha > fecha_servicio),
  constraint servicio_anulacion_completa
    check ((anulado_en is null) = (nullif(btrim(anulado_motivo), '') is null))
);

create index servicio_vehiculo_fecha_idx on public.servicio_taller (organizacion_id, vehiculo_id, fecha_servicio)
  where anulado_en is null;

create trigger servicio_taller_updated_at before update on public.servicio_taller
  for each row execute function public.set_updated_at();
create trigger auditar_servicio_taller after insert or update or delete on public.servicio_taller
  for each row execute function public.auditar();

-- ---------------------------------------------------------------- valores iniciales

-- Con cuánta anticipación se avisa un mantenimiento. Son de toda la organización.
alter table public.parametro_operativo
  drop constraint parametro_clave_valida,
  drop constraint parametro_empresa_segun_clave,
  add constraint parametro_clave_valida
    check (clave in ('pasaje', 'alistada', 'tolerancia_cuadre', 'dias_gasto_repetido',
                     'dias_aviso_mantenimiento', 'km_aviso_mantenimiento')),
  add constraint parametro_empresa_segun_clave
    check ((clave in ('pasaje', 'alistada')) = (transportadora_id is not null));

create or replace function public.talleres_inicial(p_org uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.tipo_mantenimiento (organizacion_id, nombre) values
    (p_org, 'Aceite y filtros'),
    (p_org, 'Frenos'),
    (p_org, 'Llantas'),
    (p_org, 'Suspensión'),
    (p_org, 'Motor'),
    (p_org, 'Eléctrico'),
    (p_org, 'Latonería y pintura'),
    (p_org, 'Revisión general');
  insert into public.parametro_operativo (organizacion_id, clave, valor, vigente_desde) values
    (p_org, 'dias_aviso_mantenimiento', 15, date '2000-01-01'),
    (p_org, 'km_aviso_mantenimiento', 500, date '2000-01-01');
$$;

revoke all on function public.talleres_inicial(uuid) from public, anon, authenticated;

create or replace function public.organizacion_configuracion_inicial()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.gastos_inicial(new.id);
  perform public.configuracion_inicial(new.id);
  perform public.talleres_inicial(new.id);
  return null;
end;
$$;

select public.talleres_inicial(o.id) from public.organizacion o;

-- ---------------------------------------------------------------- RLS

alter table public.tipo_mantenimiento enable row level security;
alter table public.lectura_km         enable row level security;
alter table public.servicio_taller    enable row level security;

revoke all on public.tipo_mantenimiento, public.lectura_km, public.servicio_taller from anon, authenticated;
grant select on public.tipo_mantenimiento, public.lectura_km, public.servicio_taller to authenticated;
-- Los tipos se inactivan, no se borran.
grant insert (organizacion_id, nombre, cada_km, cada_dias) on public.tipo_mantenimiento to authenticated;
grant update (nombre, cada_km, cada_dias, activo) on public.tipo_mantenimiento to authenticated;

create policy tipo_mantenimiento_todo on public.tipo_mantenimiento
  for all to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]))
  with check (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));
create policy lectura_km_select on public.lectura_km
  for select to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));
create policy servicio_taller_select on public.servicio_taller
  for select to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));

-- ---------------------------------------------------------------- consultas

-- El kilometraje de un bus es el dato más reciente, venga de una lectura, de un servicio o de un tanqueo.
create view public.km_vehiculo
with (security_invoker = true)
as
select
  v.id as vehiculo_id, v.organizacion_id, v.placa, v.movil, v.activo, k.km, k.fecha as fecha_km
from public.vehiculo v
left join lateral (
  select x.km, x.fecha
  from (
    select l.km, l.fecha_servicio as fecha from public.lectura_km l where l.vehiculo_id = v.id
    union all
    select s.km, s.fecha_servicio from public.servicio_taller s
    where s.vehiculo_id = v.id and s.anulado_en is null and s.km is not null
    union all
    select c.km, c.fecha_servicio from public.carga_combustible c
    where c.vehiculo_id = v.id and c.anulado_en is null and c.km is not null
  ) x
  order by x.fecha desc, x.km desc
  limit 1
) k on true
-- El conductor ve su bus, pero no esta información.
where public.tiene_rol(v.organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]);

-- El costo sale del gasto o de la línea del recibo. Si se anularon, el servicio queda sin costo.
create view public.servicio_detalle
with (security_invoker = true)
as
select
  s.id, s.organizacion_id, s.vehiculo_id, v.placa, s.tipo_id, t.nombre as tipo_nombre,
  s.proveedor_id, p.nombre as proveedor_nombre, s.fecha_servicio, s.km, s.trabajo, s.proximo_km, s.proxima_fecha,
  d.origen as costo_origen, d.id as costo_id, d.valor as costo, d.fecha_servicio as costo_fecha,
  -- El mismo gasto pagó otro trabajo: su valor no se debe sumar dos veces.
  d.id is not null and exists (
    select 1 from public.servicio_taller o
    where o.vehiculo_id = s.vehiculo_id and o.id <> s.id and o.anulado_en is null
      and (o.gasto_id = s.gasto_id or o.linea_id = s.linea_id)
  ) as costo_compartido
from public.servicio_taller s
join public.vehiculo v on v.organizacion_id = s.organizacion_id and v.id = s.vehiculo_id
join public.tipo_mantenimiento t on t.organizacion_id = s.organizacion_id and t.id = s.tipo_id
left join public.proveedor p on p.organizacion_id = s.organizacion_id and p.id = s.proveedor_id
left join public.gasto_detalle d on d.organizacion_id = s.organizacion_id
  and d.id = coalesce(s.gasto_id, s.linea_id)
  and d.origen = case when s.gasto_id is not null then 'gasto' else 'recibo' end
where s.anulado_en is null;

-- Uno por bus activo y tipo: el que dejó programado su último servicio. Vence por fecha o por km, lo que llegue primero.
create view public.mantenimiento_proximo
with (security_invoker = true)
as
select
  x.*,
  case x.estado when 'vencido' then 1 when 'cerca' then 2 when 'falta_km' then 3 else 4 end as urgencia
from (
  select
    u.id as servicio_id, u.organizacion_id, u.vehiculo_id, k.placa, u.tipo_id, t.nombre as tipo_nombre,
    u.fecha_servicio as ultimo, u.proximo_km, u.proxima_fecha, k.km as km_actual, k.fecha_km,
    case
      when u.proxima_fecha < h.hoy or k.km >= u.proximo_km then 'vencido'
      when u.proxima_fecha - h.hoy <= public.parametro_vigente(u.organizacion_id, null, 'dias_aviso_mantenimiento', h.hoy)
        or u.proximo_km - k.km <= public.parametro_vigente(u.organizacion_id, null, 'km_aviso_mantenimiento', h.hoy) then 'cerca'
      when u.proximo_km is not null and k.km is null then 'falta_km'
      else 'al_dia'
    end as estado
  from (
    select distinct on (s.vehiculo_id, s.tipo_id) s.*
    from public.servicio_taller s
    where s.anulado_en is null
    order by s.vehiculo_id, s.tipo_id, s.fecha_servicio desc, s.created_at desc, s.id
  ) u
  join public.km_vehiculo k on k.vehiculo_id = u.vehiculo_id and k.activo
  join public.tipo_mantenimiento t on t.organizacion_id = u.organizacion_id and t.id = u.tipo_id
  cross join lateral (select public.hoy(u.organizacion_id) as hoy) h
  where u.proximo_km is not null or u.proxima_fecha is not null
) x;

revoke all on public.km_vehiculo, public.servicio_detalle, public.mantenimiento_proximo from anon, authenticated;
grant select on public.km_vehiculo, public.servicio_detalle, public.mantenimiento_proximo to authenticated;

-- ---------------------------------------------------------------- escritura

create or replace function public.registrar_km(p_vehiculo uuid, p_fecha date, p_km integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select v.organizacion_id into v_org from public.vehiculo v where v.id = p_vehiculo;
  if v_org is null or not public.tiene_rol(v_org, array['propietario', 'administrador']::public.rol_membresia[]) then
    raise exception 'vehiculo_no_encontrado' using errcode = '42501';
  end if;
  if p_fecha > public.hoy(v_org) then
    raise exception 'servicio_fecha_futura' using errcode = 'P0001';
  end if;
  insert into public.lectura_km (organizacion_id, vehiculo_id, fecha_servicio, km)
  values (v_org, p_vehiculo, p_fecha, p_km)
  on conflict on constraint lectura_km_unica do update set km = excluded.km;
end;
$$;

-- Crea o corrige un servicio. El costo es uno de: gasto_id, linea_id, gasto_nuevo {categoria_id, valor, fecha_caja}, o ninguno.
create or replace function public.guardar_servicio(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id        uuid := (p ->> 'id')::uuid;
  v_org       uuid;
  v_vehiculo  uuid := (p ->> 'vehiculo_id')::uuid;
  v_tipo      uuid := (p ->> 'tipo_id')::uuid;
  v_proveedor uuid := (p ->> 'proveedor_id')::uuid;
  v_nuevo     text := nullif(btrim(p ->> 'proveedor_nuevo'), '');
  v_fecha     date := (p ->> 'fecha_servicio')::date;
  v_gasto     uuid := (p ->> 'gasto_id')::uuid;
  v_linea     uuid := (p ->> 'linea_id')::uuid;
  v_trabajo   text := nullif(btrim(p ->> 'trabajo'), '');
  v_antes     public.servicio_taller;
  v_cat       public.tipo_mantenimiento;
begin
  select v.organizacion_id into v_org from public.vehiculo v where v.id = v_vehiculo;
  if v_org is null or not public.tiene_rol(v_org, array['propietario', 'administrador']::public.rol_membresia[]) then
    raise exception 'vehiculo_no_encontrado' using errcode = '42501';
  end if;
  if v_id is not null then
    select * into v_antes from public.servicio_taller s where s.id = v_id and s.organizacion_id = v_org for update;
    if not found then
      raise exception 'servicio_no_encontrado' using errcode = '42501';
    end if;
    if v_antes.anulado_en is not null then
      raise exception 'servicio_anulado' using errcode = 'P0001';
    end if;
  end if;
  if v_fecha > public.hoy(v_org) then
    raise exception 'servicio_fecha_futura' using errcode = 'P0001';
  end if;
  select * into v_cat from public.tipo_mantenimiento t where t.organizacion_id = v_org and t.id = v_tipo;
  if not v_cat.activo and v_tipo is distinct from v_antes.tipo_id then
    raise exception 'servicio_tipo_inactivo' using errcode = 'P0001';
  end if;

  if v_nuevo is not null then
    insert into public.proveedor (organizacion_id, nombre, es_taller) values (v_org, v_nuevo, true) returning id into v_proveedor;
  else
    update public.proveedor t set es_taller = true where t.organizacion_id = v_org and t.id = v_proveedor and not t.es_taller;
  end if;

  if p -> 'gasto_nuevo' is not null and p -> 'gasto_nuevo' <> 'null'::jsonb then
    -- Pasa por guardar_gasto() para cumplir sus mismas reglas.
    v_linea := null;
    v_gasto := public.guardar_gasto(jsonb_build_object(
      'organizacion_id', v_org, 'vehiculo_id', v_vehiculo, 'categoria_id', p -> 'gasto_nuevo' ->> 'categoria_id',
      'valor', p -> 'gasto_nuevo' ->> 'valor', 'proveedor_id', v_proveedor, 'fecha_servicio', v_fecha,
      'fecha_caja', p -> 'gasto_nuevo' ->> 'fecha_caja', 'detalle', concat_ws(' · ', v_cat.nombre, v_trabajo)));
  -- El costo tiene que ser de este bus y estar vigente.
  elsif (v_gasto is not null and not exists (
           select 1 from public.gasto g
           where g.id = v_gasto and g.organizacion_id = v_org and g.vehiculo_id = v_vehiculo and g.anulado_en is null))
     or (v_linea is not null and not exists (
           select 1 from public.registro_diario_linea l
           join public.registro_diario r on r.organizacion_id = l.organizacion_id and r.id = l.registro_id
           where l.id = v_linea and l.organizacion_id = v_org and r.vehiculo_id = v_vehiculo
             and l.sentido = 'descuento' and l.anulado_en is null and r.anulado_en is null)) then
    raise exception 'servicio_costo_no_disponible' using errcode = 'P0001';
  end if;

  if v_id is null then
    insert into public.servicio_taller
      (organizacion_id, vehiculo_id, tipo_id, proveedor_id, fecha_servicio, km, trabajo, proximo_km, proxima_fecha, gasto_id, linea_id)
    values (v_org, v_vehiculo, v_tipo, v_proveedor, v_fecha, (p ->> 'km')::integer, v_trabajo,
            (p ->> 'proximo_km')::integer, (p ->> 'proxima_fecha')::date, v_gasto, v_linea)
    returning id into v_id;
  else
    update public.servicio_taller s set
      vehiculo_id = v_vehiculo, tipo_id = v_tipo, proveedor_id = v_proveedor, fecha_servicio = v_fecha,
      km = (p ->> 'km')::integer, trabajo = v_trabajo, proximo_km = (p ->> 'proximo_km')::integer,
      proxima_fecha = (p ->> 'proxima_fecha')::date, gasto_id = v_gasto, linea_id = v_linea
    where s.id = v_id;
  end if;
  return v_id;
end;
$$;

-- El gasto que lo pagó no se toca: se anula aparte si tampoco existió.
create or replace function public.anular_servicio(p_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_servicio public.servicio_taller;
begin
  select * into v_servicio from public.servicio_taller s where s.id = p_id for update;
  if not found or not public.tiene_rol(v_servicio.organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]) then
    raise exception 'servicio_no_encontrado' using errcode = '42501';
  end if;
  if v_servicio.anulado_en is not null then
    raise exception 'servicio_anulado' using errcode = 'P0001';
  end if;
  if nullif(btrim(p_motivo), '') is null then
    raise exception 'registro_motivo_requerido' using errcode = 'P0001';
  end if;
  update public.servicio_taller s set
    anulado_en = now(), anulado_por = (select auth.uid()), anulado_motivo = btrim(p_motivo),
    -- Suelta el gasto, para que corregir su bus no choque con un servicio anulado.
    gasto_id = null, linea_id = null
  where s.id = p_id;
end;
$$;

revoke all on function public.registrar_km(uuid, date, integer) from public, anon;
revoke all on function public.guardar_servicio(jsonb)           from public, anon;
revoke all on function public.anular_servicio(uuid, text)       from public, anon;
grant execute on function public.registrar_km(uuid, date, integer) to authenticated;
grant execute on function public.guardar_servicio(jsonb)           to authenticated;
grant execute on function public.anular_servicio(uuid, text)       to authenticated;
