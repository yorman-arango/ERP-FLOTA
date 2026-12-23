-- 20261226120000_liquidacion.sql
-- Módulo 5, etapa A: cuánto dejó cada bus en el mes.
--
-- * Único lugar donde se calcula la utilidad (RN-LIQ-01). No guarda nada.
-- * No vuelve a sumar por otro camino: usa resumen_mes_operacion() y gasto_detalle, como Registro diario y Gastos.
-- * Utilidad = producido + reposiciones − gastos del mes de servicio, pagados o no (RN-LIQ-09).

-- Una fila por bus, una de gastos generales (sin repartir, RN-LIQ-11) y una con el total de la flota.
-- diferencia_neto: neto calculado menos neto de los recibos; positiva, en los recibos faltó plata. No entra en la utilidad.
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
  with g as (
    select d.vehiculo_id, sum(d.valor)::bigint as valor
    from public.gasto_detalle d
    where d.organizacion_id = p_org and d.mes = public.mes_de(p_mes)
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

revoke all on function public.liquidacion_mes(uuid, date) from public, anon;
grant execute on function public.liquidacion_mes(uuid, date) to authenticated;
