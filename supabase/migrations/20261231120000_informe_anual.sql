-- 20261231120000_informe_anual.sql
-- Informe anual: todo el año, de la flota y de cada bus, en una sola consulta.
--
-- * No calcula el mes por su cuenta: usa liquidacion_mes() y liquidacion_categorias() (RN-LIQ-01),
--   así un mes cerrado sale con su foto y el informe da lo mismo que la Liquidación.
-- * Un mes sin datos no es un mes en cero: no entra en el promedio ni en la comparación (RN-LIQ-15).

-- Una fila por la flota, cada bus y los gastos generales; y por cada una, sus doce meses (mes) y el año (mes = null).
-- Devuelve un solo jsonb para que la lista no se corte a las 1.000 filas. Sin permiso: null.
-- cambio: contra el mismo mes del año anterior; en el año, solo con los meses que se pueden comparar.
create or replace function public.informe_anual(p_org uuid, p_anio integer)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with h as materialized (
    select public.mes_de(public.hoy(p_org)) as actual, make_date(p_anio, 1, 1) as enero
  ), l as materialized (
    select m.mes, x.*, x.producido <> 0 or x.reposiciones <> 0 or x.gastos <> 0 or x.dias_trabajados > 0 as con_datos
    from (
      select (h.enero + make_interval(months => n))::date as mes
      from h cross join generate_series(-12, 11) n
      where (h.enero + make_interval(months => n))::date <= h.actual
    ) m
    -- Un mes vacío no se calcula: con muchos buses, recorrer sus días tarda y no aporta nada.
    cross join lateral (
      select l.* from public.liquidacion_mes(p_org, m.mes) l
      where exists (select 1 from public.registro_diario r where r.organizacion_id = p_org and r.anulado_en is null
                      and r.fecha_servicio >= m.mes and r.fecha_servicio < (m.mes + interval '1 month')::date)
         or exists (select 1 from public.gasto g where g.organizacion_id = p_org and g.anulado_en is null
                      and g.fecha_servicio >= m.mes and g.fecha_servicio < (m.mes + interval '1 month')::date)
         or exists (select 1 from public.carga_combustible k where k.organizacion_id = p_org and k.anulado_en is null
                      and k.fecha_servicio >= m.mes and k.fecha_servicio < (m.mes + interval '1 month')::date)
         or exists (select 1 from public.tarjeta_integral t where t.organizacion_id = p_org and t.anulado_en is null and t.mes = m.mes)
    ) x
  ), quien as (
    select distinct l.tipo, l.vehiculo_id, l.placa, l.movil from l cross join h where l.mes >= h.enero
  ), ta as (
    select t.vehiculo_id, t.mes, sum(t.total) as valor
    from public.tarjeta_integral t cross join h
    where t.organizacion_id = p_org and t.anulado_en is null and t.mes >= h.enero and t.mes < (h.enero + interval '1 year')::date
    group by t.vehiculo_id, t.mes
  ), re as (
    select r.vehiculo_id, public.mes_de(r.fecha_servicio) as mes, sum(r.anticipo) as anticipos, sum(r.fondo) as aportes
    from public.registro_diario r cross join h
    where r.organizacion_id = p_org and r.anulado_en is null and r.fecha_servicio >= h.enero and r.fecha_servicio < (h.enero + interval '1 year')::date
    group by 1, 2
  ), em as (
    select e.vehiculo_id, public.mes_de(e.fecha) as mes, sum(e.valor_fondo) as valor
    from public.emergencia e cross join h
    where e.organizacion_id = p_org and e.anulado_en is null and e.fecha >= h.enero and e.fecha < (h.enero + interval '1 year')::date
    group by 1, 2
  ), meses as (
    select
      q.tipo, q.vehiculo_id, q.placa, q.movil, m.mes,
      coalesce(a.producido, 0) as producido, coalesce(a.reposiciones, 0) as reposiciones,
      coalesce(a.gastos, 0) as gastos, coalesce(a.utilidad, 0) as utilidad,
      coalesce(a.dias_trabajados, 0) as dias_trabajados,
      -- Un mes que va por la mitad no se promedia ni se compara.
      coalesce(a.con_datos, false) and m.mes < h.actual as cuenta,
      coalesce(a.con_datos and b.con_datos, false) and m.mes < h.actual as comparable,
      a.utilidad - b.utilidad as cambio,
      case
        when m.mes > h.actual then 'futuro'
        when m.mes = h.actual then 'en_curso'
        when a.con_datos is not true then 'sin_datos'
        when c.cerrado then 'cerrado'
        when a.provisional then 'incompleto'
        else 'completo'
      end as estado, c.cerrado,
      (select coalesce(sum(ta.valor), 0) from ta where ta.mes = m.mes and (q.tipo = 'total' or ta.vehiculo_id = q.vehiculo_id)) as tarjetas,
      (select coalesce(sum(re.anticipos), 0) from re where re.mes = m.mes and (q.tipo = 'total' or re.vehiculo_id = q.vehiculo_id)) as anticipos,
      (select coalesce(sum(re.aportes), 0) from re where re.mes = m.mes and (q.tipo = 'total' or re.vehiculo_id = q.vehiculo_id)) as fondo_aportes,
      (select coalesce(sum(em.valor), 0) from em where em.mes = m.mes and (q.tipo = 'total' or em.vehiculo_id = q.vehiculo_id)) as fondo_usado
    from quien q
    cross join h
    cross join lateral (select (h.enero + make_interval(months => n))::date as mes from generate_series(0, 11) n) m
    cross join lateral (
      select exists (select 1 from public.cierre_periodo k
                     where k.organizacion_id = p_org and k.mes = m.mes and k.reabierto_en is null) as cerrado
    ) c
    left join l a on a.mes = m.mes and a.tipo = q.tipo and a.vehiculo_id is not distinct from q.vehiculo_id
    left join l b on b.mes = (m.mes - interval '1 year')::date and b.tipo = q.tipo and b.vehiculo_id is not distinct from q.vehiculo_id
  ), filas as (
    select
      x.tipo, x.vehiculo_id, x.placa, x.movil, x.mes, x.estado, x.cerrado, x.producido, x.reposiciones, x.gastos, x.utilidad, x.dias_trabajados,
      null::bigint as promedio, null::bigint as meses_con_datos,
      case when x.comparable then x.cambio end as cambio, null::bigint as meses_comparables,
      x.tarjetas, x.anticipos, x.fondo_aportes, x.fondo_usado
    from meses x
    union all
    select
      x.tipo, x.vehiculo_id, x.placa, x.movil, null, null, bool_and(x.cerrado), sum(x.producido), sum(x.reposiciones), sum(x.gastos), sum(x.utilidad), sum(x.dias_trabajados),
      round(avg(x.utilidad) filter (where x.cuenta))::bigint, count(*) filter (where x.cuenta),
      sum(x.cambio) filter (where x.comparable), count(*) filter (where x.comparable),
      sum(x.tarjetas), sum(x.anticipos), sum(x.fondo_aportes), sum(x.fondo_usado)
    from meses x
    group by x.tipo, x.vehiculo_id, x.placa, x.movil
  )
  select jsonb_build_object(
    'primer_anio', coalesce(extract(year from least(
      (select min(r.fecha_servicio) from public.registro_diario r where r.organizacion_id = p_org and r.anulado_en is null),
      (select min(g.fecha_servicio) from public.gasto g where g.organizacion_id = p_org and g.anulado_en is null),
      (select min(k.fecha_servicio) from public.carga_combustible k where k.organizacion_id = p_org and k.anulado_en is null),
      (select min(t.mes) from public.tarjeta_integral t where t.organizacion_id = p_org and t.anulado_en is null)
    )), extract(year from (select h.actual from h)))::integer,
    'filas', (
      select coalesce(jsonb_agg(to_jsonb(f) || jsonb_build_object(
          'ingresos', f.producido + f.reposiciones,
          -- De cada $100 que entraron, cuántos quedaron.
          'de_cada_100', case when f.producido + f.reposiciones > 0 then round(100.0 * f.utilidad / (f.producido + f.reposiciones)) end)
        order by case f.tipo when 'total' then 1 when 'vehiculo' then 2 else 3 end, f.placa, f.mes nulls first), '[]')
      from filas f))
  where public.tiene_rol(p_org, array['propietario', 'administrador']::public.rol_membresia[]);
$$;

-- En qué se gastó en el año, de toda la organización o de un bus. Un solo mes: liquidacion_categorias().
create or replace function public.informe_categorias(p_org uuid, p_anio integer, p_vehiculo uuid default null)
returns table (categoria_id uuid, nombre text, valor bigint)
language sql
stable
set search_path = ''
as $$
  select c.categoria_id, c.nombre, sum(c.valor)::bigint
  from generate_series(0, 11) n
  cross join lateral (select (make_date(p_anio, 1, 1) + make_interval(months => n))::date as mes) m
  cross join lateral public.liquidacion_categorias(p_org, m.mes, p_vehiculo) c
  where m.mes <= public.mes_de(public.hoy(p_org))
  group by c.categoria_id, c.nombre
  order by 3 desc, 2;
$$;

revoke all on function public.informe_anual(uuid, integer)            from public, anon;
revoke all on function public.informe_categorias(uuid, integer, uuid) from public, anon;
grant execute on function public.informe_anual(uuid, integer)            to authenticated;
grant execute on function public.informe_categorias(uuid, integer, uuid) to authenticated;
