-- 20261229120000_anticipos_fondo.sql
-- Lo que el propietario separa cada día del producido: el anticipo para la tarjeta integral y el fondo.
--
-- * Un valor de cada uno por bus y día, dentro del recibo: se corrigen, se anulan y se bloquean con él.
-- * Se separan DESPUÉS del neto: el papel no los trae, así que no entran en el cuadre.
-- * No son gastos (RN-GAS-03): bajan la plata disponible, no lo que dejó el bus. El gasto es la tarjeta.
--   Por eso la liquidación y su versión del motor no cambian.

-- ---------------------------------------------------------------- columnas

alter table public.registro_diario
  add column anticipo bigint not null default 0,
  add column fondo    bigint not null default 0,
  add constraint registro_diario_apartado_valido check (anticipo >= 0 and fondo >= 0),
  -- RN-OPE-12: un día sin trabajar no lleva nada.
  add constraint registro_diario_no_trabajo_sin_apartado check (estado_dia <> 'no_trabajo' or anticipo + fondo = 0);

-- ---------------------------------------------------------------- consulta de recibos: se agregan tres columnas al final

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
  r.anticipo, r.fondo, r.neto_recibo - r.anticipo - r.fondo as queda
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

-- ---------------------------------------------------------------- por recoger: lo separado ya no está por recoger (RN-REC-02)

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
    coalesce(sum(d.neto_recibo), 0)::bigint as netos,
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

-- ---------------------------------------------------------------- guardar el recibo: lo mismo, más anticipo y fondo

create or replace function public.guardar_registro_diario(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id       uuid := (p ->> 'id')::uuid;
  v_vehiculo uuid := (p ->> 'vehiculo_id')::uuid;
  v_fecha    date := (p ->> 'fecha_servicio')::date;
  v_estado   text := p ->> 'estado_dia';
  v_lineas   jsonb := coalesce(p -> 'lineas', '[]');
  v_cargas   jsonb := coalesce(p -> 'cargas', '[]');
  v_sin_tanqueo boolean := coalesce((p ->> 'sin_tanqueo')::boolean, false);
  v_usuario  uuid := (select auth.uid());
  v_org      uuid;
  v_reg      public.registro_diario;
  v_item     jsonb;
  v_vivas    uuid[] := '{}';
  v_hija     uuid;
begin
  select v.organizacion_id into v_org from public.vehiculo v where v.id = v_vehiculo;
  if v_org is null or not public.tiene_rol(v_org, array['propietario', 'administrador']::public.rol_membresia[]) then
    raise exception 'vehiculo_no_encontrado' using errcode = '42501';
  end if;
  if v_fecha > public.hoy(v_org) then
    raise exception 'registro_fecha_futura' using errcode = 'P0001';
  end if;
  if v_estado = 'no_trabajo' and (jsonb_array_length(v_lineas) > 0 or jsonb_array_length(v_cargas) > 0) then
    raise exception 'registro_no_trabajo_con_movimientos' using errcode = 'P0001';
  end if;
  if v_sin_tanqueo and jsonb_array_length(v_cargas) > 0 then
    raise exception 'registro_sin_tanqueo_con_cargas' using errcode = 'P0001';
  end if;

  if v_id is null then
    insert into public.registro_diario
      (organizacion_id, vehiculo_id, fecha_servicio, estado_dia, conductor_id, pasajeros, viajes,
       total_recibo, neto_recibo, anticipo, fondo, origen, sin_tanqueo, observaciones)
    values
      (v_org, v_vehiculo, v_fecha, v_estado, (p ->> 'conductor_id')::uuid, (p ->> 'pasajeros')::integer,
       (p ->> 'viajes')::integer, (p ->> 'total_recibo')::bigint, (p ->> 'neto_recibo')::bigint,
       coalesce((p ->> 'anticipo')::bigint, 0), coalesce((p ->> 'fondo')::bigint, 0),
       coalesce(p ->> 'origen', 'recibo'), v_sin_tanqueo, nullif(btrim(p ->> 'observaciones'), ''))
    returning id into v_id;
  else
    v_reg := public.registro_para_escribir(v_id);
    -- El bus y la fecha identifican el recibo: si estaban mal, se anula y se crea otro.
    if v_reg.vehiculo_id <> v_vehiculo or v_reg.fecha_servicio <> v_fecha then
      raise exception 'registro_bus_y_fecha_fijos' using errcode = 'P0001';
    end if;
    update public.registro_diario r set
      estado_dia = v_estado,
      conductor_id = (p ->> 'conductor_id')::uuid,
      pasajeros = (p ->> 'pasajeros')::integer,
      viajes = (p ->> 'viajes')::integer,
      total_recibo = (p ->> 'total_recibo')::bigint,
      neto_recibo = (p ->> 'neto_recibo')::bigint,
      -- Una app sin actualizar no los envía: en ese caso no se pierden.
      anticipo = case when p ? 'anticipo' then coalesce((p ->> 'anticipo')::bigint, 0) when v_estado = 'no_trabajo' then 0 else r.anticipo end,
      fondo = case when p ? 'fondo' then coalesce((p ->> 'fondo')::bigint, 0) when v_estado = 'no_trabajo' then 0 else r.fondo end,
      origen = coalesce(p ->> 'origen', r.origen),
      sin_tanqueo = v_sin_tanqueo,
      observaciones = nullif(btrim(p ->> 'observaciones'), ''),
      -- RN-OPE-11: si el recibo cambia, la diferencia aceptada ya no vale.
      diferencia_aceptada_en = null, diferencia_aceptada_por = null, diferencia_aceptada_motivo = null
    where r.id = v_id;
  end if;

  for v_item in select * from jsonb_array_elements(v_lineas) loop
    v_hija := (v_item ->> 'id')::uuid;
    if v_hija is null then
      insert into public.registro_diario_linea (organizacion_id, registro_id, concepto_id, sentido, valor, detalle)
      values (v_org, v_id, (v_item ->> 'concepto_id')::uuid, v_item ->> 'sentido', (v_item ->> 'valor')::bigint,
              nullif(btrim(v_item ->> 'detalle'), ''))
      returning id into v_hija;
    else
      update public.registro_diario_linea l set
        concepto_id = (v_item ->> 'concepto_id')::uuid, sentido = v_item ->> 'sentido',
        valor = (v_item ->> 'valor')::bigint, detalle = nullif(btrim(v_item ->> 'detalle'), '')
      where l.id = v_hija and l.registro_id = v_id and l.anulado_en is null;
      if not found then
        raise exception 'registro_parte_no_encontrada' using errcode = 'P0001';
      end if;
    end if;
    v_vivas := v_vivas || v_hija;
  end loop;
  update public.registro_diario_linea l set anulado_en = now(), anulado_por = v_usuario
  where l.registro_id = v_id and l.anulado_en is null and l.id <> all (v_vivas);

  v_vivas := '{}';
  for v_item in select * from jsonb_array_elements(v_cargas) loop
    v_hija := (v_item ->> 'id')::uuid;
    if v_hija is null then
      insert into public.carga_combustible
        (organizacion_id, vehiculo_id, fecha_servicio, fecha_caja, valor, galones, km, pagado_con)
      values (v_org, v_vehiculo, v_fecha, coalesce((v_item ->> 'fecha_caja')::date, v_fecha), (v_item ->> 'valor')::bigint,
              (v_item ->> 'galones')::numeric, (v_item ->> 'km')::integer, v_item ->> 'pagado_con')
      returning id into v_hija;
    else
      update public.carga_combustible g set
        fecha_caja = coalesce((v_item ->> 'fecha_caja')::date, v_fecha), valor = (v_item ->> 'valor')::bigint,
        galones = (v_item ->> 'galones')::numeric, km = (v_item ->> 'km')::integer, pagado_con = v_item ->> 'pagado_con'
      where g.id = v_hija and g.vehiculo_id = v_vehiculo and g.fecha_servicio = v_fecha and g.anulado_en is null;
      if not found then
        raise exception 'registro_parte_no_encontrada' using errcode = 'P0001';
      end if;
    end if;
    v_vivas := v_vivas || v_hija;
  end loop;
  update public.carga_combustible g set anulado_en = now(), anulado_por = v_usuario
  where g.vehiculo_id = v_vehiculo and g.fecha_servicio = v_fecha and g.anulado_en is null and g.id <> all (v_vivas);

  return v_id;
end;
$$;

-- ---------------------------------------------------------------- la semana de un bus, para verla mientras se digita

-- Siete filas 'dia' (de lunes a domingo), una 'semana' con su total y una 'mes' con lo que va del mes de p_fecha.
-- gastos: lo que se descontó del producido, con el ACPM pagado con él. Lo pagado por otro medio no baja el neto.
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
    select d.fecha_servicio, d.estado, d.total_recibo, d.descuentos + d.acpm_producido as gastos, d.neto_recibo, d.anticipo, d.fondo, d.queda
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

-- ---------------------------------------------------------------- lo separado en un mes, por bus y en total

create or replace function public.apartados_mes(p_org uuid, p_mes date)
returns table (tipo text, vehiculo_id uuid, placa text, movil text, anticipo bigint, dias_con_anticipo integer, fondo bigint, dias_con_fondo integer)
language sql
stable
set search_path = ''
as $$
  with filas as (
    select v.id, v.placa, v.movil, v.activo,
      coalesce(sum(r.anticipo), 0)::bigint as anticipo, count(*) filter (where r.anticipo > 0)::integer as dias_anticipo,
      coalesce(sum(r.fondo), 0)::bigint as fondo, count(*) filter (where r.fondo > 0)::integer as dias_fondo
    from public.vehiculo v
    left join public.registro_diario r on r.organizacion_id = v.organizacion_id and r.vehiculo_id = v.id and r.anulado_en is null
      and r.fecha_servicio >= public.mes_de(p_mes) and r.fecha_servicio < (public.mes_de(p_mes) + interval '1 month')::date
    where v.organizacion_id = p_org and public.tiene_rol(p_org, array['propietario', 'administrador']::public.rol_membresia[])
    group by v.id, v.placa, v.movil, v.activo
  ), todo as (
    select 1 as orden, 'total' as tipo, null::uuid as id, null::text as placa, null::text as movil,
      sum(f.anticipo)::bigint as anticipo, sum(f.dias_anticipo)::integer as dias_anticipo,
      sum(f.fondo)::bigint as fondo, sum(f.dias_fondo)::integer as dias_fondo
    from filas f having count(*) > 0
    union all
    select 2, 'vehiculo', f.id, f.placa, f.movil, f.anticipo, f.dias_anticipo, f.fondo, f.dias_fondo
    from filas f
    -- Un bus inactivo solo aparece si ese mes separó algo.
    where f.activo or f.anticipo + f.fondo > 0
  )
  select t.tipo, t.id, t.placa, t.movil, t.anticipo, t.dias_anticipo, t.fondo, t.dias_fondo
  from todo t
  order by t.orden, t.placa;
$$;

revoke all on function public.semana_operacion(uuid, date) from public, anon;
revoke all on function public.apartados_mes(uuid, date)    from public, anon;
grant execute on function public.semana_operacion(uuid, date) to authenticated;
grant execute on function public.apartados_mes(uuid, date)    to authenticated;
