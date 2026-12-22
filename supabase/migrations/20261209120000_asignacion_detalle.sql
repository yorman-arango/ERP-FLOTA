-- 20261209120000_asignacion_detalle.sql
-- Vista de lectura de asignaciones para las pantallas: añade placa, móvil y nombre del conductor
-- (leídos por id, no copiados) y el estado de la asignación, que es CALCULADO y no se guarda (RN-DAT-02).
-- El estado usa hoy(org), la fecha según la zona horaria de la organización (RN-TIE-06).
--
-- security_invoker = true: la vista respeta la RLS de asignacion, vehiculo y conductor
-- del usuario que consulta. El conductor no ve ninguna fila (asignacion no le es visible).

create view public.asignacion_detalle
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
  end as estado
from public.asignacion a
join public.vehiculo  v on v.organizacion_id = a.organizacion_id and v.id = a.vehiculo_id
join public.conductor c on c.organizacion_id = a.organizacion_id and c.id = a.conductor_id;

revoke all on public.asignacion_detalle from anon, authenticated;
grant select on public.asignacion_detalle to authenticated;
