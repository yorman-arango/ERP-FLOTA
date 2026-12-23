-- 20261225180000_pendientes.sql
-- Módulo 4, etapa B: todo lo pendiente de la flota en un solo lugar.
--
-- * No guarda nada: reúne lo que ya calculan documentos, facturas, taller y gastos fijos (RN-ALE-07).
-- * Cada clase conserva su propia regla de cuándo avisar; aquí no se repite ninguna.

-- Desde cuántos días antes aparece una factura por vencer. Es de toda la organización.
alter table public.parametro_operativo
  drop constraint parametro_clave_valida,
  add constraint parametro_clave_valida
    check (clave in ('pasaje', 'alistada', 'tolerancia_cuadre', 'dias_gasto_repetido',
                     'dias_aviso_mantenimiento', 'km_aviso_mantenimiento', 'dias_aviso_documento', 'dias_aviso_factura'));

create or replace function public.pendientes_inicial(p_org uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.parametro_operativo (organizacion_id, clave, valor, vigente_desde)
  values (p_org, 'dias_aviso_factura', 7, date '2000-01-01');
$$;

revoke all on function public.pendientes_inicial(uuid) from public, anon, authenticated;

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
  perform public.documentos_inicial(new.id);
  perform public.pendientes_inicial(new.id);
  return null;
end;
$$;

select public.pendientes_inicial(o.id) from public.organizacion o;

-- ---------------------------------------------------------------- consulta
-- situacion: 'vencido' (ya pasó), 'falta' (hay que registrar o confirmar algo) o 'proximo'.
-- referencia_id: tipo de documento, factura, servicio de taller o gasto fijo, según la clase.

create view public.pendiente
with (security_invoker = true)
as
select
  x.*,
  case x.situacion when 'vencido' then 1 when 'falta' then 2 else 3 end as urgencia,
  concat_ws(':', x.clase, x.referencia_id, coalesce(x.vehiculo_id, x.conductor_id), x.mes) as clave
from (
  select
    d.organizacion_id, 'documento' as clase, d.tipo_id as referencia_id, d.vehiculo_id, d.conductor_id,
    d.titular, d.tipo_nombre as asunto, d.vence as fecha, d.dias_restantes, null::date as mes,
    null::integer as km_restantes, null::bigint as valor,
    case d.estado when 'por_vencer' then 'proximo' else d.estado end as situacion
  from public.documento_vigente d
  where d.estado <> 'al_dia'
  union all
  select
    f.organizacion_id, 'factura', f.id, null, null,
    f.proveedor_nombre, f.numero, f.fecha_vencimiento, f.fecha_vencimiento - h.hoy, null, null, f.saldo,
    case when f.estado = 'vencida' then 'vencido' else 'proximo' end
  from public.factura_detalle f
  cross join lateral (select public.hoy(f.organizacion_id) as hoy) h
  where f.saldo > 0
    and f.fecha_vencimiento - h.hoy <= public.parametro_vigente(f.organizacion_id, null, 'dias_aviso_factura', h.hoy)
  union all
  select
    m.organizacion_id, 'mantenimiento', m.servicio_id, m.vehiculo_id, null,
    m.placa, m.tipo_nombre, m.proxima_fecha, m.proxima_fecha - h.hoy, null, m.proximo_km - m.km_actual, null,
    case m.estado when 'vencido' then 'vencido' when 'cerca' then 'proximo' else 'falta' end
  from public.mantenimiento_proximo m
  cross join lateral (select public.hoy(m.organizacion_id) as hoy) h
  where m.estado <> 'al_dia'
  union all
  select
    g.organizacion_id, 'gasto_fijo', g.gasto_fijo_id, g.vehiculo_id, null,
    g.placa, g.nombre, g.fecha_propuesta, g.fecha_propuesta - h.hoy, g.mes, null, g.valor_propuesto,
    'falta'
  from public.gasto_fijo_mes g
  cross join lateral (select public.hoy(g.organizacion_id) as hoy) h
  where g.estado = 'pendiente'
) x;

revoke all on public.pendiente from anon, authenticated;
grant select on public.pendiente to authenticated;
