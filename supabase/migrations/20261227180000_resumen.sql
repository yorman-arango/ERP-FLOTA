-- 20261227180000_resumen.sql
-- Resumen con gráficas: varios meses y los gastos más grandes, en una sola consulta cada uno.
-- También acelera las cuentas del mes, que tardaban varios segundos con muchos buses.
--
-- No calcula nada por su cuenta: usa liquidacion_mes() y liquidacion_categorias() (RN-LIQ-01),
-- así un mes cerrado también sale con su foto.

-- ================================================================ velocidad
-- Las mismas cuentas, sin recorrer los recibos de todos los años:
-- * El mes se busca como un rango de fechas, no calculando mes_de() en cada fila.
-- * Sin "set search_path", Postgres integra estas dos funciones en la consulta en vez de llamarlas fila por fila.
--   Es seguro: no son security definer y todo lo que nombran lleva su esquema.
-- El resultado no cambia, por eso motor_liquidacion_version() sigue igual.

alter function public.mes_de(date) reset search_path;
alter function public.cuadre_registro(uuid, uuid, date, uuid, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, boolean) reset search_path;

create or replace function public.mes_operacion(p_vehiculo uuid, p_mes date)
returns table (
  fecha date, estado text, registro_id uuid, conductor_nombre text, pasajeros integer, viajes integer,
  total_recibo bigint, neto_recibo bigint, diferencia_neto bigint, falta_acpm boolean
)
language sql
stable
set search_path = ''
as $$
  select
    dia.fecha,
    coalesce(d.estado, case when dia.fecha > public.hoy(v.organizacion_id) then 'futuro' else 'sin_dato' end),
    d.id, d.conductor_nombre, d.pasajeros, d.viajes, d.total_recibo, d.neto_recibo, d.diferencia_neto,
    coalesce(d.falta_acpm, false)
  from public.vehiculo v
  cross join lateral (
    select g::date as fecha
    from generate_series(public.mes_de(p_mes)::timestamp,
                         public.mes_de(p_mes)::timestamp + interval '1 month' - interval '1 day', interval '1 day') g
  ) dia
  left join public.registro_diario_detalle d on d.vehiculo_id = v.id and d.fecha_servicio = dia.fecha
    and d.fecha_servicio >= public.mes_de(p_mes) and d.fecha_servicio < (public.mes_de(p_mes) + interval '1 month')::date
  where v.id = p_vehiculo
  order by dia.fecha;
$$;

create or replace function public.resumen_mes_operacion(p_vehiculo uuid, p_mes date)
returns table (
  dias_trabajados integer, dias_no_trabajados integer, dias_sin_dato integer, dias_por_revisar integer,
  dias_sin_acpm integer, pasajeros bigint, viajes bigint, total_recibo bigint, sueldo bigint,
  otros_descuentos bigint, adiciones bigint, acpm_producido bigint, acpm_otro bigint,
  neto_calculado bigint, neto_recibo bigint, provisional boolean
)
language sql
stable
set search_path = ''
as $$
  with dias as (
    select
      count(*) filter (where m.estado in ('cuadra', 'aceptado', 'por_revisar'))::integer as trabajados,
      count(*) filter (where m.estado = 'no_trabajo')::integer  as no_trabajados,
      count(*) filter (where m.estado = 'sin_dato')::integer    as sin_dato,
      count(*) filter (where m.estado = 'por_revisar')::integer as por_revisar,
      count(*) filter (where m.falta_acpm)::integer             as sin_acpm,
      count(*) filter (where m.estado = 'futuro')::integer      as futuros,
      count(*)::integer                                         as total
    from public.mes_operacion(p_vehiculo, p_mes) m
  ), sumas as (
    select
      coalesce(sum(d.pasajeros), 0)::bigint      as pasajeros,
      coalesce(sum(d.viajes), 0)::bigint         as viajes,
      coalesce(sum(d.total_recibo), 0)::bigint   as total_recibo,
      coalesce(sum(d.sueldo), 0)::bigint         as sueldo,
      coalesce(sum(d.descuentos), 0)::bigint     as descuentos,
      coalesce(sum(d.adiciones), 0)::bigint      as adiciones,
      coalesce(sum(d.acpm_producido), 0)::bigint as acpm_producido,
      coalesce(sum(d.acpm_otro), 0)::bigint      as acpm_otro,
      coalesce(sum(d.neto_calculado), 0)::bigint as neto_calculado,
      coalesce(sum(d.neto_recibo), 0)::bigint    as neto_recibo
    from public.registro_diario_detalle d
    where d.vehiculo_id = p_vehiculo and d.fecha_servicio >= public.mes_de(p_mes) and d.fecha_servicio < (public.mes_de(p_mes) + interval '1 month')::date
  )
  select
    dias.trabajados, dias.no_trabajados, dias.sin_dato, dias.por_revisar, dias.sin_acpm,
    s.pasajeros, s.viajes, s.total_recibo, s.sueldo, s.descuentos - s.sueldo, s.adiciones,
    s.acpm_producido, s.acpm_otro, s.neto_calculado, s.neto_recibo,
    dias.sin_dato + dias.por_revisar + dias.sin_acpm + dias.futuros > 0
  from dias cross join sumas s
  where dias.total > 0;
$$;

create or replace function public.liquidacion_calculada(p_org uuid, p_mes date)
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
  with g as (
    select d.vehiculo_id, sum(d.valor)::bigint as valor
    from public.gasto_detalle d
    where d.organizacion_id = p_org and d.fecha_servicio >= public.mes_de(p_mes) and d.fecha_servicio < (public.mes_de(p_mes) + interval '1 month')::date
    group by d.vehiculo_id
  ), f as (
    select m.vehiculo_id, count(*)::integer as n
    from public.gasto_fijo_mes m
    where m.organizacion_id = p_org and m.mes = public.mes_de(p_mes) and m.estado = 'pendiente'
    group by m.vehiculo_id
  ), filas as (
    select
      'vehiculo' as tipo, v.id as vehiculo_id, v.placa, v.movil,
      r.total_recibo as producido, r.adiciones as reposiciones, coalesce(g.valor, 0) as gastos,
      r.neto_calculado - r.neto_recibo as diferencia_neto,
      r.dias_trabajados, r.dias_sin_dato, r.dias_por_revisar, r.dias_sin_acpm, coalesce(f.n, 0) as fijos,
      r.provisional
    from public.vehiculo v
    cross join lateral public.resumen_mes_operacion(v.id, p_mes) r
    left join g on g.vehiculo_id = v.id
    left join f on f.vehiculo_id = v.id
    where v.organizacion_id = p_org
      -- Un bus inactivo solo aparece en los meses en que tuvo movimiento.
      and (v.activo or r.dias_trabajados + r.dias_no_trabajados > 0 or g.valor is not null or f.n is not null)
    union all
    select
      'generales', null, null, null, 0, 0, coalesce((select g.valor from g where g.vehiculo_id is null), 0), 0,
      0, 0, 0, 0, coalesce((select f.n from f where f.vehiculo_id is null), 0), false
  ), todo as (
    select * from filas
    union all
    select
      'total', null, null, null, sum(x.producido)::bigint, sum(x.reposiciones)::bigint, sum(x.gastos)::bigint, sum(x.diferencia_neto)::bigint,
      sum(x.dias_trabajados)::integer, sum(x.dias_sin_dato)::integer, sum(x.dias_por_revisar)::integer, sum(x.dias_sin_acpm)::integer,
      sum(x.fijos)::integer, bool_or(x.provisional)
    from filas x
  )
  select
    t.tipo, t.vehiculo_id, t.placa, t.movil, t.producido, t.reposiciones, t.gastos,
    t.producido + t.reposiciones - t.gastos, t.diferencia_neto,
    t.dias_trabajados, t.dias_sin_dato, t.dias_por_revisar, t.dias_sin_acpm, t.fijos,
    -- El mes en curso siempre es provisional: todavía pueden llegar gastos.
    t.provisional or t.fijos > 0 or public.mes_de(p_mes) >= public.mes_de(public.hoy(p_org))
  from todo t
  where public.tiene_rol(p_org, array['propietario', 'administrador']::public.rol_membresia[])
  order by case t.tipo when 'total' then 1 when 'vehiculo' then 2 else 3 end, t.placa;
$$;

create or replace function public.gastos_mes(p_org uuid, p_mes date, p_vehiculo uuid default null, p_generales boolean default false)
returns table (tipo text, id uuid, nombre text, valor bigint)
language sql
stable
set search_path = ''
as $$
  with g as (
    select d.*
    from public.gasto_detalle d
    where d.organizacion_id = p_org
      and d.fecha_servicio >= public.mes_de(p_mes) and d.fecha_servicio < (public.mes_de(p_mes) + interval '1 month')::date
      and (p_vehiculo is null or d.vehiculo_id = p_vehiculo)
      and (not p_generales or d.vehiculo_id is null)
  )
  select 'total', null::uuid, null::text, coalesce(sum(g.valor), 0)::bigint from g
  union all
  select 'pendiente', null, null, coalesce(sum(g.pendiente), 0)::bigint from g
  union all
  select 'reposicion', null, null, coalesce(sum(l.valor), 0)::bigint
  from public.registro_diario_linea l
  join public.registro_diario r on r.organizacion_id = l.organizacion_id and r.id = l.registro_id
  where l.organizacion_id = p_org and l.sentido = 'adicion' and l.anulado_en is null and r.anulado_en is null
    and r.fecha_servicio >= public.mes_de(p_mes) and r.fecha_servicio < (public.mes_de(p_mes) + interval '1 month')::date
    and (p_vehiculo is null or r.vehiculo_id = p_vehiculo)
    and not p_generales
  union all
  (select 'categoria', g.categoria_id, g.categoria_nombre, sum(g.valor)::bigint
   from g group by g.categoria_id, g.categoria_nombre order by 4 desc, 3)
  union all
  (select 'vehiculo', g.vehiculo_id, g.placa, sum(g.valor)::bigint
   from g group by g.vehiculo_id, g.placa order by g.placa nulls last);
$$;

-- ================================================================ resumen

-- El total de la flota en cada mes, del más viejo al más nuevo, terminando en p_hasta.
-- cambio: diferencia con el mes anterior (null en el primero). incompleto: abierto y con datos por completar.
create or replace function public.resumen_meses(p_org uuid, p_hasta date, p_meses integer default 6)
returns table (
  mes date, producido bigint, reposiciones bigint, gastos bigint, utilidad bigint, cambio bigint, incompleto boolean, cerrado boolean
)
language sql
stable
set search_path = ''
as $$
  select
    m.mes, l.producido, l.reposiciones, l.gastos, l.utilidad,
    l.utilidad - lag(l.utilidad) over (order by m.mes),
    l.provisional and not c.cerrado, c.cerrado
  from (
    select (public.mes_de(p_hasta) - make_interval(months => n))::date as mes
    from generate_series(0, least(greatest(p_meses, 1), 12) - 1) n
  ) m
  cross join lateral (
    select exists (select 1 from public.cierre_periodo x
                   where x.organizacion_id = p_org and x.mes = m.mes and x.reabierto_en is null) as cerrado
  ) c
  cross join lateral public.liquidacion_mes(p_org, m.mes) l
  where l.tipo = 'total'
  order by m.mes;
$$;

-- Las p_cuantas categorías más grandes y, en una fila sin id, la suma de las demás.
-- Si solo sobra una, sale con su nombre: agruparla no ahorra espacio.
create or replace function public.resumen_categorias(p_org uuid, p_mes date, p_cuantas integer default 4)
returns table (categoria_id uuid, nombre text, valor bigint)
language sql
stable
set search_path = ''
as $$
  with c as (
    select k.*, row_number() over (order by k.valor desc, k.nombre) as puesto, count(*) over () as total
    from public.liquidacion_categorias(p_org, p_mes) k
  ), g as (
    select c.*, c.puesto <= p_cuantas or c.total = p_cuantas + 1 as propia from c
  )
  select x.categoria_id, x.nombre, x.valor
  from (
    select g.categoria_id, g.nombre, g.valor, g.puesto from g where g.propia
    union all
    select null, null, sum(g.valor)::bigint, max(g.puesto) from g where not g.propia having count(*) > 0
  ) x
  order by x.puesto;
$$;

revoke all on function public.resumen_meses(uuid, date, integer)      from public, anon;
revoke all on function public.resumen_categorias(uuid, date, integer) from public, anon;
grant execute on function public.resumen_meses(uuid, date, integer)      to authenticated;
grant execute on function public.resumen_categorias(uuid, date, integer) to authenticated;
