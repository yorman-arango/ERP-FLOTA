-- 20261227120000_cierre_periodo.sql
-- Módulo 5, etapa C: cerrar el mes para que su resultado no cambie.
--
-- * Se cierra el mes de toda la organización. Al cerrar se guarda una foto de la liquidación y la versión del motor (RN-LIQ-02).
-- * Un mes cerrado no admite escrituras que cambien su resultado (RN-OPE-03). Pagar, abonar, facturar y recoger sí se puede.
-- * Cada cierre es una fila nueva: al reabrir y volver a cerrar, la foto anterior se conserva.

-- ---------------------------------------------------------------- tabla

create table public.cierre_periodo (
  id                 uuid primary key default gen_random_uuid(),
  organizacion_id    uuid not null references public.organizacion (id) on delete restrict,
  mes                date not null,
  -- {filas: lo que dio la liquidación, categorias: [{vehiculo_id, categoria_id, valor}]}.
  -- Solo ids: la placa y el nombre de la categoría se leen de su tabla.
  totales_snapshot   jsonb not null,
  motor_version      integer not null,
  motivo_incompleto  text,             -- por qué se cerró aunque faltaran datos
  cerrado_en         timestamptz not null default now(),
  cerrado_por        uuid,
  reabierto_en       timestamptz,
  reabierto_por      uuid,
  reabierto_motivo   text,

  constraint cierre_mes_valido check (mes = public.mes_de(mes)),
  constraint cierre_reapertura_completa
    check ((reabierto_en is null) = (nullif(btrim(reabierto_motivo), '') is null))
);

create unique index cierre_vigente_unico on public.cierre_periodo (organizacion_id, mes) where reabierto_en is null;

create trigger auditar_cierre_periodo after insert or update or delete on public.cierre_periodo
  for each row execute function public.auditar();

-- Se escribe solo por cerrar_mes() y reabrir_mes().
alter table public.cierre_periodo enable row level security;
revoke all on public.cierre_periodo from anon, authenticated;
grant select on public.cierre_periodo to authenticated;
create policy cierre_periodo_select on public.cierre_periodo
  for select to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));

-- ---------------------------------------------------------------- un mes cerrado no admite escrituras (RN-OPE-03)

-- Quien escribe y quien cierra se esperan: ningún dato entra al mes mientras se toma la foto.
create or replace function public.clave_de_mes(p_org uuid, p_mes date)
returns bigint
language sql
immutable
set search_path = ''
as $$
  select hashtextextended(p_org::text || ':' || to_char(p_mes, 'YYYY-MM'), 0);
$$;

create or replace function public.exigir_mes_abierto(p_org uuid, p_fecha date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock_shared(public.clave_de_mes(p_org, public.mes_de(p_fecha)));
  if exists (select 1 from public.cierre_periodo c
             where c.organizacion_id = p_org and c.mes = public.mes_de(p_fecha) and c.reabierto_en is null) then
    raise exception 'periodo_cerrado' using errcode = 'P0001';
  end if;
end;
$$;

create or replace function public.bloquear_mes_cerrado()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fecha date;
begin
  if tg_table_name = 'gasto_fijo_omitido' then
    if tg_op = 'DELETE' then
      perform public.exigir_mes_abierto(old.organizacion_id, old.mes);
      return old;
    end if;
    v_fecha := new.mes;
  elsif tg_table_name = 'registro_diario_linea' then
    select r.fecha_servicio into v_fecha from public.registro_diario r where r.id = new.registro_id;
  elsif tg_table_name = 'movimiento_prestamo' then
    select r.fecha_servicio into v_fecha
    from public.registro_diario_linea l
    join public.registro_diario r on r.organizacion_id = l.organizacion_id and r.id = l.registro_id
    where l.id = new.linea_id;
  else
    v_fecha := new.fecha_servicio;
    -- Tampoco se puede sacar algo de un mes cerrado cambiándole la fecha.
    if tg_op = 'UPDATE' and old.fecha_servicio <> new.fecha_servicio then
      perform public.exigir_mes_abierto(old.organizacion_id, old.fecha_servicio);
    end if;
  end if;
  perform public.exigir_mes_abierto(new.organizacion_id, v_fecha);
  return new;
end;
$$;

create trigger registro_mes_abierto before insert or update on public.registro_diario
  for each row execute function public.bloquear_mes_cerrado();
create trigger carga_mes_abierto before insert or update on public.carga_combustible
  for each row execute function public.bloquear_mes_cerrado();
create trigger omitido_mes_abierto before insert or delete on public.gasto_fijo_omitido
  for each row execute function public.bloquear_mes_cerrado();

create trigger linea_nueva_mes_abierto before insert on public.registro_diario_linea
  for each row execute function public.bloquear_mes_cerrado();
-- Enlazarla a una factura no cambia el resultado del mes.
create trigger linea_mes_abierto before update on public.registro_diario_linea
  for each row when (
    old.concepto_id is distinct from new.concepto_id or old.sentido is distinct from new.sentido
    or old.valor is distinct from new.valor or old.detalle is distinct from new.detalle
    or old.anulado_en is distinct from new.anulado_en)
  execute function public.bloquear_mes_cerrado();

create trigger gasto_nuevo_mes_abierto before insert on public.gasto
  for each row execute function public.bloquear_mes_cerrado();
-- Sí se puede pagar, enlazar a una factura, o corregir el proveedor y el detalle.
create trigger gasto_mes_abierto before update on public.gasto
  for each row when (
    old.vehiculo_id is distinct from new.vehiculo_id or old.categoria_id is distinct from new.categoria_id
    or old.valor is distinct from new.valor or old.fecha_servicio is distinct from new.fecha_servicio
    or old.anulado_en is distinct from new.anulado_en or old.gasto_fijo_id is distinct from new.gasto_fijo_id)
  execute function public.bloquear_mes_cerrado();

-- Marcar o desmarcar una línea del recibo como préstamo cambia el gasto de ese mes. Los demás movimientos, no.
create trigger movimiento_mes_abierto before insert or update on public.movimiento_prestamo
  for each row when (new.linea_id is not null)
  execute function public.bloquear_mes_cerrado();

-- ---------------------------------------------------------------- la liquidación: calculada o la foto

-- Se sube cada vez que una migración cambie liquidacion_calculada().
create or replace function public.motor_liquidacion_version()
returns integer
language sql
immutable
set search_path = ''
as $$ select 1; $$;

-- El motor de la etapa A no cambia; solo pasa a llamarse así.
alter function public.liquidacion_mes(uuid, date) rename to liquidacion_calculada;

-- Lo que muestran las pantallas: la foto si el mes está cerrado (RN-LIQ-03, RN-LIQ-14); si no, el cálculo.
create or replace function public.liquidacion_mes(p_org uuid, p_mes date)
returns table (
  tipo text, vehiculo_id uuid, placa text, movil text,
  producido bigint, reposiciones bigint, gastos bigint, utilidad bigint, diferencia_neto bigint,
  dias_trabajados integer, dias_sin_dato integer, dias_por_revisar integer, dias_sin_acpm integer,
  fijos_por_confirmar integer, provisional boolean
)
language sql
stable
set search_path = ''
as $$
  with c as (
    select x.totales_snapshot
    from public.cierre_periodo x
    where x.organizacion_id = p_org and x.mes = public.mes_de(p_mes) and x.reabierto_en is null
  ), t as (
    select
      f.tipo, f.vehiculo_id, v.placa, v.movil, f.producido, f.reposiciones, f.gastos, f.utilidad, f.diferencia_neto,
      f.dias_trabajados, f.dias_sin_dato, f.dias_por_revisar, f.dias_sin_acpm, f.fijos_por_confirmar, f.provisional
    from c
    cross join lateral jsonb_to_recordset(c.totales_snapshot -> 'filas') as f(
      tipo text, vehiculo_id uuid, producido bigint, reposiciones bigint, gastos bigint, utilidad bigint, diferencia_neto bigint,
      dias_trabajados integer, dias_sin_dato integer, dias_por_revisar integer, dias_sin_acpm integer,
      fijos_por_confirmar integer, provisional boolean)
    left join public.vehiculo v on v.organizacion_id = p_org and v.id = f.vehiculo_id
    union all
    select l.* from public.liquidacion_calculada(p_org, p_mes) l where not exists (select 1 from c)
  )
  select t.* from t
  order by case t.tipo when 'total' then 1 when 'vehiculo' then 2 else 3 end, t.placa;
$$;

-- En qué se gastó, de toda la organización o de un bus. Sigue la misma regla que liquidacion_mes().
create or replace function public.liquidacion_categorias(p_org uuid, p_mes date, p_vehiculo uuid default null)
returns table (categoria_id uuid, nombre text, valor bigint)
language sql
stable
set search_path = ''
as $$
  with c as (
    select x.totales_snapshot
    from public.cierre_periodo x
    where x.organizacion_id = p_org and x.mes = public.mes_de(p_mes) and x.reabierto_en is null
  )
  select k.id, k.nombre, sum(f.valor)::bigint as valor
  from c
  cross join lateral jsonb_to_recordset(c.totales_snapshot -> 'categorias') as f(vehiculo_id uuid, categoria_id uuid, valor bigint)
  join public.categoria_gasto k on k.organizacion_id = p_org and k.id = f.categoria_id
  where p_vehiculo is null or f.vehiculo_id = p_vehiculo
  group by k.id, k.nombre
  union all
  select g.id, g.nombre, g.valor
  from public.gastos_mes(p_org, p_mes, p_vehiculo) g
  where g.tipo = 'categoria' and not exists (select 1 from c)
  order by valor desc, nombre;
$$;

-- ---------------------------------------------------------------- cerrar y reabrir

create or replace function public.cerrar_mes(p_org uuid, p_mes date, p_motivo text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mes    date := public.mes_de(p_mes);
  v_motivo text := nullif(btrim(p_motivo), '');
  v_falta  boolean;
  v_foto   jsonb;
  v_id     uuid;
begin
  if not public.tiene_rol(p_org, array['propietario']::public.rol_membresia[]) then
    raise exception 'cierre_solo_propietario' using errcode = '42501';
  end if;
  -- RN-LIQ-13
  if v_mes is null or v_mes >= public.mes_de(public.hoy(p_org)) then
    raise exception 'cierre_mes_sin_terminar' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(public.clave_de_mes(p_org, v_mes));
  if exists (select 1 from public.cierre_periodo c where c.organizacion_id = p_org and c.mes = v_mes and c.reabierto_en is null) then
    raise exception 'cierre_ya_cerrado' using errcode = 'P0001';
  end if;

  select bool_or(l.provisional), jsonb_build_object(
    'filas', jsonb_agg(to_jsonb(l) - 'placa' - 'movil'),
    'categorias', (
      select coalesce(jsonb_agg(to_jsonb(g)), '[]')
      from (select d.vehiculo_id, d.categoria_id, sum(d.valor)::bigint as valor
            from public.gasto_detalle d
            where d.organizacion_id = p_org and d.mes = v_mes
            group by d.vehiculo_id, d.categoria_id) g))
  into v_falta, v_foto
  from public.liquidacion_calculada(p_org, v_mes) l;
  -- RN-LIQ-12
  if v_falta and v_motivo is null then
    raise exception 'cierre_incompleto_sin_motivo' using errcode = 'P0001';
  end if;

  insert into public.cierre_periodo (organizacion_id, mes, totales_snapshot, motor_version, motivo_incompleto, cerrado_por)
  values (p_org, v_mes, v_foto, public.motor_liquidacion_version(), case when v_falta then v_motivo end, (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;

-- RN-LIQ-04. La fila queda como historia; al volver a cerrar se crea otra.
create or replace function public.reabrir_mes(p_org uuid, p_mes date, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.tiene_rol(p_org, array['propietario']::public.rol_membresia[]) then
    raise exception 'cierre_solo_propietario' using errcode = '42501';
  end if;
  if nullif(btrim(p_motivo), '') is null then
    raise exception 'registro_motivo_requerido' using errcode = 'P0001';
  end if;
  update public.cierre_periodo c set
    reabierto_en = now(), reabierto_por = (select auth.uid()), reabierto_motivo = btrim(p_motivo)
  where c.organizacion_id = p_org and c.mes = public.mes_de(p_mes) and c.reabierto_en is null;
  if not found then
    raise exception 'cierre_no_cerrado' using errcode = 'P0001';
  end if;
end;
$$;

-- Los cierres de un mes, del más nuevo al más viejo. SECURITY DEFINER para leer el nombre de quien cerró.
create or replace function public.cierres_mes(p_org uuid, p_mes date)
returns table (
  id uuid, utilidad bigint, motor_version integer, motivo_incompleto text, cerrado_en timestamptz, cerrado_por_nombre text,
  reabierto_en timestamptz, reabierto_por_nombre text, reabierto_motivo text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    c.id,
    (select (f ->> 'utilidad')::bigint from jsonb_array_elements(c.totales_snapshot -> 'filas') f where f ->> 'tipo' = 'total'),
    c.motor_version, c.motivo_incompleto, c.cerrado_en, p.nombre, c.reabierto_en, q.nombre, c.reabierto_motivo
  from public.cierre_periodo c
  left join public.perfil p on p.usuario_id = c.cerrado_por
  left join public.perfil q on q.usuario_id = c.reabierto_por
  where c.organizacion_id = p_org and c.mes = public.mes_de(p_mes)
    and public.tiene_rol(p_org, array['propietario', 'administrador']::public.rol_membresia[])
  order by c.reabierto_en desc nulls first, c.cerrado_en desc;
$$;

-- ---------------------------------------------------------------- gastos fijos de un mes cerrado
-- Los que quedaron sin confirmar ya no se pueden confirmar: dejan de salir como pendientes. Lo demás queda igual.

create or replace view public.gasto_fijo_mes
with (security_invoker = true)
as
select
  f.id as gasto_fijo_id, f.organizacion_id, m.mes, f.nombre, f.vehiculo_id, v.placa, f.categoria_id, c.nombre as categoria_nombre,
  f.proveedor_id, p.nombre as proveedor_nombre, f.valor as valor_propuesto, d.fecha as fecha_propuesta,
  g.id as gasto_id, g.valor as valor_confirmado, g.fecha_servicio as fecha_confirmada, o.id as omitido_id,
  case
    when g.id is not null then 'confirmado'
    when o.id is not null then 'omitido'
    when exists (select 1 from public.cierre_periodo x
                 where x.organizacion_id = f.organizacion_id and x.mes = m.mes and x.reabierto_en is null) then 'cerrado'
    when d.fecha > h.hoy then 'por_venir'
    else 'pendiente'
  end as estado
from public.gasto_fijo f
cross join lateral (select public.hoy(f.organizacion_id) as hoy) h
cross join lateral (
  select s::date as mes
  from generate_series(f.desde::timestamp, least(f.hasta, public.mes_de(h.hoy))::timestamp, interval '1 month') s
) m
cross join lateral (
  select least(m.mes + f.dia - 1, (m.mes + interval '1 month' - interval '1 day')::date) as fecha
) d
join public.categoria_gasto c on c.organizacion_id = f.organizacion_id and c.id = f.categoria_id
left join public.vehiculo v on v.organizacion_id = f.organizacion_id and v.id = f.vehiculo_id
left join public.proveedor p on p.organizacion_id = f.organizacion_id and p.id = f.proveedor_id
left join public.gasto g on g.gasto_fijo_id = f.id and g.anulado_en is null and public.mes_de(g.fecha_servicio) = m.mes
left join public.gasto_fijo_omitido o on o.gasto_fijo_id = f.id and o.mes = m.mes;

-- ---------------------------------------------------------------- permisos

revoke all on function public.clave_de_mes(uuid, date)       from public, anon, authenticated;
revoke all on function public.exigir_mes_abierto(uuid, date) from public, anon, authenticated;
revoke all on function public.bloquear_mes_cerrado()         from public, anon, authenticated;
revoke all on function public.motor_liquidacion_version()    from public, anon, authenticated;
revoke all on function public.liquidacion_mes(uuid, date)    from public, anon;
revoke all on function public.liquidacion_categorias(uuid, date, uuid) from public, anon;
revoke all on function public.cerrar_mes(uuid, date, text)   from public, anon;
revoke all on function public.reabrir_mes(uuid, date, text)  from public, anon;
revoke all on function public.cierres_mes(uuid, date)        from public, anon;
grant execute on function public.liquidacion_mes(uuid, date)    to authenticated;
grant execute on function public.liquidacion_categorias(uuid, date, uuid) to authenticated;
grant execute on function public.cerrar_mes(uuid, date, text)   to authenticated;
grant execute on function public.reabrir_mes(uuid, date, text)  to authenticated;
grant execute on function public.cierres_mes(uuid, date)        to authenticated;
