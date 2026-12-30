-- 20261229180000_directorio_talleres.sql
-- Directorio de talleres: con quién hablar, dónde queda, qué ha hecho y cuánto se le ha pagado.
--
-- * Un taller sigue siendo un proveedor marcado como taller: no hay otra tabla (RN-DAT-01).
-- * Los servicios y el gasto no se guardan: salen de servicio_taller y de gasto_detalle.

alter table public.proveedor
  add column contacto  text,   -- con quién se habla
  add column direccion text,
  add column trabajos  text,   -- qué hace: «frenos y suspensión»
  add column notas     text;

grant insert (contacto, direccion, trabajos, notas) on public.proveedor to authenticated;
grant update (contacto, direccion, trabajos, notas) on public.proveedor to authenticated;

-- gastado: cada gasto cuenta una sola vez, aunque haya pagado varios trabajos.
-- Un gasto es del taller si lo tiene como proveedor o, cuando no tiene proveedor, si pagó un servicio suyo.
create view public.taller_detalle
with (security_invoker = true)
as
with costo as (
  select d.organizacion_id, d.proveedor_id as taller_id, d.origen, d.id, d.valor, d.pendiente
  from public.gasto_detalle d
  where d.proveedor_id is not null
  union
  select d.organizacion_id, s.proveedor_id, d.origen, d.id, d.valor, d.pendiente
  from public.servicio_taller s
  join public.gasto_detalle d on d.organizacion_id = s.organizacion_id
    and d.id = coalesce(s.gasto_id, s.linea_id)
    and d.origen = case when s.gasto_id is not null then 'gasto' else 'recibo' end
  where s.anulado_en is null and s.proveedor_id is not null and d.proveedor_id is null
), g as (
  select c.organizacion_id, c.taller_id, sum(c.valor)::bigint as gastado, sum(c.pendiente)::bigint as pendiente
  from costo c
  group by c.organizacion_id, c.taller_id
), s as (
  select x.organizacion_id, x.proveedor_id, count(*)::integer as servicios, max(x.fecha_servicio) as ultimo_servicio
  from public.servicio_taller x
  where x.anulado_en is null
  group by x.organizacion_id, x.proveedor_id
)
select
  p.id, p.organizacion_id, p.nombre, p.nit, p.telefono, p.es_taller, p.activo, p.contacto, p.direccion, p.trabajos, p.notas,
  coalesce(s.servicios, 0) as servicios, s.ultimo_servicio,
  coalesce(g.gastado, 0) as gastado, coalesce(g.pendiente, 0) as pendiente
from public.proveedor p
left join g on g.organizacion_id = p.organizacion_id and g.taller_id = p.id
left join s on s.organizacion_id = p.organizacion_id and s.proveedor_id = p.id
where p.es_taller;

revoke all on public.taller_detalle from anon, authenticated;
grant select on public.taller_detalle to authenticated;
