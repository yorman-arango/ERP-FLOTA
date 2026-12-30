-- 20261231210000_dias_base44.sql
-- Días traídos de Base44: esa versión no guardaba el conductor, los viajes ni el neto del recibo.
--
-- * Solo los días con origen 'base44' pueden no tenerlos. Un recibo nuevo los sigue exigiendo todos (RN-OPE-17).
-- * No se inventan: quedan vacíos. Donde hace falta el neto para sumar, se usa el que da la cuenta.
-- * Para los recibos completos no cambia ningún cálculo.

alter table public.registro_diario
  drop constraint registro_diario_trabajo_completo,
  add constraint registro_diario_trabajo_completo
    check (estado_dia <> 'trabajo'
           or num_nulls(conductor_id, pasajeros, viajes, total_recibo, neto_recibo) = 0
           or (origen = 'base44' and total_recibo is not null));

create or replace view public.registro_diario_detalle
with (security_invoker = true)
as
select
  r.id, r.organizacion_id, r.vehiculo_id, r.fecha_servicio, r.estado_dia, r.conductor_id,
  r.pasajeros, r.viajes, r.total_recibo, r.neto_recibo, r.origen, r.sin_tanqueo, r.observaciones,
  r.diferencia_aceptada_motivo,
  v.placa, v.movil,
  c.nombre as conductor_nombre,
  l.descuentos, l.adiciones, l.sueldo,
  g.acpm_producido, g.acpm_otro,
  q.neto_calculado, q.diferencia_neto, q.total_esperado, q.diferencia_total,
  q.sueldo_esperado, q.diferencia_sueldo, q.neto_cuadra, q.total_cuadra, q.sueldo_cuadra,
  case
    when r.estado_dia = 'no_trabajo' then 'no_trabajo'
    when q.cuadra then 'cuadra'
    when r.diferencia_aceptada_en is not null then 'aceptado'
    else 'por_revisar'
  end as estado,
  r.estado_dia = 'trabajo' and q.falta_acpm as falta_acpm,
  r.anticipo, r.fondo, coalesce(r.neto_recibo, q.neto_calculado) - r.anticipo - r.fondo as queda
from public.registro_diario r
join public.vehiculo v on v.organizacion_id = r.organizacion_id and v.id = r.vehiculo_id
left join public.conductor c on c.organizacion_id = r.organizacion_id and c.id = r.conductor_id
cross join lateral (
  select
    coalesce(sum(x.valor) filter (where x.sentido = 'descuento'), 0)::bigint as descuentos,
    coalesce(sum(x.valor) filter (where x.sentido = 'adicion'), 0)::bigint   as adiciones,
    coalesce(sum(x.valor) filter (where k.codigo = 'sueldo'), 0)::bigint     as sueldo
  from public.registro_diario_linea x
  join public.concepto k on k.organizacion_id = x.organizacion_id and k.id = x.concepto_id
  where x.registro_id = r.id and x.anulado_en is null
) l
cross join lateral (
  -- RN-OPE-05: el ACPM del día es la suma de sus tanqueos.
  select
    coalesce(sum(x.valor) filter (where x.pagado_con = 'producido'), 0)::bigint  as acpm_producido,
    coalesce(sum(x.valor) filter (where x.pagado_con = 'otro_medio'), 0)::bigint as acpm_otro
  from public.carga_combustible x
  where x.vehiculo_id = r.vehiculo_id and x.fecha_servicio = r.fecha_servicio and x.anulado_en is null
) g
cross join lateral public.cuadre_registro(
  r.organizacion_id, r.vehiculo_id, r.fecha_servicio, r.conductor_id,
  r.pasajeros, r.viajes, r.total_recibo, r.neto_recibo,
  l.descuentos, l.adiciones, l.sueldo, g.acpm_producido, g.acpm_otro, r.sin_tanqueo) q
where r.anulado_en is null;

create or replace function public.semana_operacion(p_vehiculo uuid, p_fecha date)
returns table (
  tipo text, fecha date, estado text, producido bigint, gastos bigint, neto bigint, anticipo bigint, fondo bigint, queda bigint
)
language sql
stable
set search_path = ''
as $$
  with v as (
    select x.id, x.organizacion_id, date_trunc('week', p_fecha::timestamp)::date as lunes, public.mes_de(p_fecha) as mes
    from public.vehiculo x
    where x.id = p_vehiculo and public.tiene_rol(x.organizacion_id, array['propietario', 'administrador']::public.rol_membresia[])
  ), r as (
    select d.fecha_servicio, d.estado, d.total_recibo, d.descuentos + d.acpm_producido as gastos, coalesce(d.neto_recibo, d.neto_calculado) as neto_recibo, d.anticipo, d.fondo, d.queda
    from v
    join public.registro_diario_detalle d on d.vehiculo_id = v.id
      and d.fecha_servicio >= least(v.lunes, v.mes)
      and d.fecha_servicio < greatest(v.lunes + 7, (v.mes + interval '1 month')::date)
  ), filas as (
    select 1 as orden, 'dia' as tipo, v.lunes + n as fecha,
      coalesce(r.estado, case when v.lunes + n > public.hoy(v.organizacion_id) then 'futuro' else 'sin_dato' end) as estado,
      r.total_recibo, r.gastos, r.neto_recibo, r.anticipo, r.fondo, r.queda
    from v cross join generate_series(0, 6) n
    left join r on r.fecha_servicio = v.lunes + n
    union all
    select t.orden, t.tipo, null, null, coalesce(sum(r.total_recibo), 0)::bigint, coalesce(sum(r.gastos), 0)::bigint,
      coalesce(sum(r.neto_recibo), 0)::bigint, coalesce(sum(r.anticipo), 0)::bigint, coalesce(sum(r.fondo), 0)::bigint, coalesce(sum(r.queda), 0)::bigint
    from v
    cross join lateral (values (2, 'semana', v.lunes, v.lunes + 7), (3, 'mes', v.mes, (v.mes + interval '1 month')::date)) t(orden, tipo, desde, hasta)
    left join r on r.fecha_servicio >= t.desde and r.fecha_servicio < t.hasta
    group by t.orden, t.tipo
  )
  select f.tipo, f.fecha, f.estado, f.total_recibo, f.gastos, f.neto_recibo, f.anticipo, f.fondo, f.queda
  from filas f
  order by f.orden, f.fecha;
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
      coalesce(sum(coalesce(d.neto_recibo, d.neto_calculado)), 0)::bigint as neto_recibo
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

create or replace view public.saldo_por_recoger
with (security_invoker = true)
as
select
  v.id as vehiculo_id, v.organizacion_id, v.placa, v.movil, v.activo,
  i.desde,
  i.saldo as saldo_inicial,
  n.netos,
  c.recogido,
  i.saldo + n.netos - n.apartado - c.recogido as saldo,
  c.ultima_recogida,
  -- Avisos: con recibos sin digitar o por revisar, el saldo puede cambiar.
  -- El día de hoy no cuenta como faltante: su recibo todavía puede no haber llegado.
  greatest(public.hoy(v.organizacion_id) - i.desde, 0) - n.dias_antes_de_hoy as dias_sin_dato,
  n.dias_por_revisar,
  n.apartado
from public.vehiculo v
left join public.recoleccion_inicio i on i.organizacion_id = v.organizacion_id and i.vehiculo_id = v.id
cross join lateral (
  select
    coalesce(sum(coalesce(d.neto_recibo, d.neto_calculado)), 0)::bigint as netos,
    coalesce(sum(d.anticipo + d.fondo), 0)::bigint as apartado,
    count(*) filter (where d.fecha_servicio < public.hoy(v.organizacion_id))::integer as dias_antes_de_hoy,
    count(*) filter (where d.estado = 'por_revisar')::integer as dias_por_revisar
  from public.registro_diario_detalle d
  where d.vehiculo_id = v.id and d.fecha_servicio >= i.desde
) n
cross join lateral (
  select coalesce(sum(r.valor), 0)::bigint as recogido, max(r.fecha_caja) as ultima_recogida
  from public.recoleccion r
  where r.vehiculo_id = v.id and r.fecha_caja >= i.desde and r.anulado_en is null
) c
where public.tiene_rol(v.organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]);
