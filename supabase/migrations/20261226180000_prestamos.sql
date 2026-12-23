-- 20261226180000_prestamos.sql
-- Módulo 5, etapa B: préstamos a conductores, a buses propios o a terceros.
--
-- * Un préstamo no es un gasto (RN-GAS-08) y ninguno de sus movimientos cambia la utilidad (RN-LIQ-06).
-- * Se entrega y se abona con movimientos; el saldo se calcula y nunca queda por debajo de cero.
-- * Una entrega puede salir de una línea del recibo: el recibo no cambia, pero esa parte deja de contar como gasto.

-- ---------------------------------------------------------------- tablas

create table public.prestamo (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references public.organizacion (id) on delete restrict,
  -- Quién debe: uno solo de los tres.
  conductor_id     uuid,
  vehiculo_id      uuid,
  tercero          text,
  detalle          text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint prestamo_org_id_unico unique (organizacion_id, id),
  constraint prestamo_conductor_fk
    foreign key (organizacion_id, conductor_id) references public.conductor (organizacion_id, id) on delete restrict,
  constraint prestamo_vehiculo_fk
    foreign key (organizacion_id, vehiculo_id) references public.vehiculo (organizacion_id, id) on delete restrict,
  constraint prestamo_un_deudor check (num_nonnulls(conductor_id, vehiculo_id, tercero) = 1),
  constraint prestamo_tercero_valido check (length(tercero) > 0 and tercero = btrim(tercero))
);

create index prestamo_org_idx on public.prestamo (organizacion_id);

create table public.movimiento_prestamo (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references public.organizacion (id) on delete restrict,
  prestamo_id      uuid not null,
  tipo             text not null,
  valor            bigint not null,
  fecha_caja       date not null,
  detalle          text,
  linea_id         uuid,             -- la línea del recibo de donde salió la plata, si salió de ahí
  anulado_en       timestamptz,
  anulado_por      uuid,
  anulado_motivo   text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint movimiento_prestamo_fk
    foreign key (organizacion_id, prestamo_id) references public.prestamo (organizacion_id, id) on delete restrict,
  constraint movimiento_linea_fk
    foreign key (organizacion_id, linea_id) references public.registro_diario_linea (organizacion_id, id) on delete restrict,
  constraint movimiento_tipo_valido check (tipo in ('entrega', 'abono')),
  constraint movimiento_valor_positivo check (valor > 0),
  constraint movimiento_linea_entrega check (linea_id is null or tipo = 'entrega'),
  constraint movimiento_anulacion_completa
    check ((anulado_en is null) = (nullif(btrim(anulado_motivo), '') is null))
);

create index movimiento_prestamo_idx on public.movimiento_prestamo (prestamo_id);
create unique index movimiento_linea_unica on public.movimiento_prestamo (linea_id) where anulado_en is null;

create trigger prestamo_updated_at before update on public.prestamo
  for each row execute function public.set_updated_at();
create trigger movimiento_prestamo_updated_at before update on public.movimiento_prestamo
  for each row execute function public.set_updated_at();
create trigger auditar_prestamo after insert or update or delete on public.prestamo
  for each row execute function public.auditar();
create trigger auditar_movimiento_prestamo after insert or update or delete on public.movimiento_prestamo
  for each row execute function public.auditar();

-- ---------------------------------------------------------------- RLS: se escribe solo por funciones

alter table public.prestamo            enable row level security;
alter table public.movimiento_prestamo enable row level security;

revoke all on public.prestamo, public.movimiento_prestamo from anon, authenticated;
grant select on public.prestamo, public.movimiento_prestamo to authenticated;

create policy prestamo_select on public.prestamo
  for select to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));
create policy movimiento_prestamo_select on public.movimiento_prestamo
  for select to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));

-- ---------------------------------------------------------------- consulta

-- Único lugar donde se calcula lo que falta por devolver.
create view public.prestamo_detalle
with (security_invoker = true)
as
select
  p.id, p.organizacion_id, p.conductor_id, p.vehiculo_id, p.tercero, p.detalle,
  coalesce(c.nombre, v.placa, p.tercero) as deudor,
  m.entregado, m.abonado, m.entregado - m.abonado as saldo, m.ultimo,
  case
    when m.entregado = 0 then 'sin_movimientos'   -- se anuló todo
    when m.entregado = m.abonado then 'pagado'
    else 'debe'
  end as estado
from public.prestamo p
left join public.conductor c on c.organizacion_id = p.organizacion_id and c.id = p.conductor_id
left join public.vehiculo v on v.organizacion_id = p.organizacion_id and v.id = p.vehiculo_id
cross join lateral (
  select
    coalesce(sum(x.valor) filter (where x.tipo = 'entrega'), 0)::bigint as entregado,
    coalesce(sum(x.valor) filter (where x.tipo = 'abono'), 0)::bigint   as abonado,
    max(x.fecha_caja) as ultimo
  from public.movimiento_prestamo x
  where x.prestamo_id = p.id and x.anulado_en is null
) m;

-- Incluye los anulados. Los datos del recibo salen solo si la entrega vino de uno.
create view public.movimiento_prestamo_detalle
with (security_invoker = true)
as
select
  m.id, m.organizacion_id, m.prestamo_id, p.deudor, m.tipo, m.valor, m.fecha_caja, m.detalle,
  m.linea_id, l.registro_id, r.vehiculo_id as recibo_vehiculo_id, v.placa as recibo_placa, k.nombre as recibo_concepto,
  m.anulado_en, m.anulado_motivo
from public.movimiento_prestamo m
join public.prestamo_detalle p on p.organizacion_id = m.organizacion_id and p.id = m.prestamo_id
left join public.registro_diario_linea l on l.organizacion_id = m.organizacion_id and l.id = m.linea_id
left join public.registro_diario r on r.organizacion_id = l.organizacion_id and r.id = l.registro_id
left join public.vehiculo v on v.organizacion_id = r.organizacion_id and v.id = r.vehiculo_id
left join public.concepto k on k.organizacion_id = l.organizacion_id and k.id = l.concepto_id;

revoke all on public.prestamo_detalle, public.movimiento_prestamo_detalle from anon, authenticated;
grant select on public.prestamo_detalle, public.movimiento_prestamo_detalle to authenticated;

create or replace function public.resumen_prestamos(p_org uuid)
returns table (total bigint, prestamos integer)
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(d.saldo), 0)::bigint, count(*)::integer
  from public.prestamo_detalle d
  where d.organizacion_id = p_org and d.estado = 'debe';
$$;

-- RN-GAS-08: de una línea del recibo solo es gasto lo que no fue préstamo. Lo demás queda igual que en Facturas.
create or replace view public.gasto_detalle
with (security_invoker = true)
as
select
  x.origen, x.id, x.organizacion_id, x.vehiculo_id, x.fecha_servicio, public.mes_de(x.fecha_servicio) as mes,
  x.fecha_caja, x.categoria_id, c.nombre as categoria_nombre, x.descripcion, x.proveedor_id, p.nombre as proveedor_nombre,
  x.valor, v.placa,
  x.factura_id, f.numero as factura_numero, x.pendiente
from (
  select 'gasto' as origen, g.id, g.organizacion_id, g.vehiculo_id, g.fecha_servicio, g.fecha_caja, g.categoria_id,
         g.detalle as descripcion, g.proveedor_id, g.valor, g.factura_id,
         case
           when g.fecha_caja is not null then 0::bigint
           when g.factura_id is null then g.valor
           -- Lo acumulado hasta este gasto, menos lo abonado a la factura.
           else least(g.valor, greatest(0, (
             select sum(h.valor)
             from public.gasto h
             where h.factura_id = g.factura_id and h.anulado_en is null and h.fecha_caja is null
               and (h.fecha_servicio, h.id) <= (g.fecha_servicio, g.id)
           ) - public.abonado_factura(g.factura_id)))::bigint
         end as pendiente
  from public.gasto g
  where g.anulado_en is null
  union all
  select 'recibo', l.id, l.organizacion_id, r.vehiculo_id, r.fecha_servicio, r.fecha_servicio, k.categoria_id,
         concat_ws(' · ', k.nombre, l.detalle), lf.proveedor_id, l.valor - coalesce(mp.valor, 0), l.factura_id, 0::bigint
  from public.registro_diario_linea l
  join public.registro_diario r on r.organizacion_id = l.organizacion_id and r.id = l.registro_id
  join public.concepto k on k.organizacion_id = l.organizacion_id and k.id = l.concepto_id
  left join public.factura lf on lf.organizacion_id = l.organizacion_id and lf.id = l.factura_id
  left join public.movimiento_prestamo mp
    on mp.organizacion_id = l.organizacion_id and mp.linea_id = l.id and mp.anulado_en is null
  where l.anulado_en is null and r.anulado_en is null and l.sentido = 'descuento'
    and l.valor > coalesce(mp.valor, 0)
  union all
  select 'acpm', a.id, a.organizacion_id, a.vehiculo_id, a.fecha_servicio, a.fecha_caja, ca.id, null, null, a.valor, null, 0::bigint
  from public.carga_combustible a
  join public.categoria_gasto ca on ca.organizacion_id = a.organizacion_id and ca.codigo = 'acpm'
  where a.anulado_en is null
) x
join public.categoria_gasto c on c.organizacion_id = x.organizacion_id and c.id = x.categoria_id
left join public.proveedor p on p.organizacion_id = x.organizacion_id and p.id = x.proveedor_id
left join public.vehiculo v on v.organizacion_id = x.organizacion_id and v.id = x.vehiculo_id
left join public.factura f on f.organizacion_id = x.organizacion_id and f.id = x.factura_id;

-- ---------------------------------------------------------------- lo que fue préstamo no cambia por otro lado
-- Primero se quita la marca de préstamo; después se corrige el recibo, se factura o se usa en el taller.

create or replace function public.linea_es_prestamo(p_linea uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.movimiento_prestamo m where m.linea_id = p_linea and m.anulado_en is null);
$$;

create or replace function public.linea_prestada_fija()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.linea_es_prestamo(new.id) then
    raise exception 'prestamo_linea_fija' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create or replace function public.servicio_sin_prestamo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Espera a quien esté marcando la misma línea en este momento.
  perform 1 from public.registro_diario_linea l where l.id = new.linea_id for key share;
  if public.linea_es_prestamo(new.linea_id) then
    raise exception 'prestamo_linea_fija' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- El concepto y el detalle sí se pueden corregir: no cambian la plata.
create trigger linea_prestada_fija before update on public.registro_diario_linea
  for each row when (
    old.valor is distinct from new.valor or old.sentido is distinct from new.sentido
    or old.anulado_en is distinct from new.anulado_en or old.factura_id is distinct from new.factura_id)
  execute function public.linea_prestada_fija();
create trigger servicio_sin_prestamo before insert or update on public.servicio_taller
  for each row when (new.linea_id is not null and new.anulado_en is null)
  execute function public.servicio_sin_prestamo();

-- ---------------------------------------------------------------- escritura

-- Bloquea y devuelve un préstamo que el usuario puede escribir.
create or replace function public.prestamo_para_escribir(p_id uuid)
returns public.prestamo
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prestamo public.prestamo;
begin
  select * into v_prestamo from public.prestamo p where p.id = p_id for update;
  if not found or not public.tiene_rol(v_prestamo.organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]) then
    raise exception 'prestamo_no_encontrado' using errcode = '42501';
  end if;
  return v_prestamo;
end;
$$;

-- Registra una entrega o un abono. Sin prestamo_id crea el préstamo con esos datos del deudor.
-- Con linea_id, la fecha es la del recibo y el valor puede ser solo una parte de la línea.
create or replace function public.registrar_movimiento_prestamo(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prestamo uuid := (p ->> 'prestamo_id')::uuid;
  v_org      uuid := (p ->> 'organizacion_id')::uuid;
  v_linea    uuid := (p ->> 'linea_id')::uuid;
  v_valor    bigint := (p ->> 'valor')::bigint;
  v_fecha    date := (p ->> 'fecha_caja')::date;
  v_en_linea bigint;
begin
  if v_prestamo is not null then
    v_org := (public.prestamo_para_escribir(v_prestamo)).organizacion_id;
  elsif v_org is null or not public.tiene_rol(v_org, array['propietario', 'administrador']::public.rol_membresia[]) then
    raise exception 'prestamo_sin_permiso' using errcode = '42501';
  else
    insert into public.prestamo (organizacion_id, conductor_id, vehiculo_id, tercero, detalle)
    values (v_org, (p ->> 'conductor_id')::uuid, (p ->> 'vehiculo_id')::uuid, nullif(btrim(p ->> 'tercero'), ''),
            nullif(btrim(p ->> 'prestamo_detalle'), ''))
    returning id into v_prestamo;
  end if;

  if v_linea is not null then
    select l.valor, r.fecha_servicio into v_en_linea, v_fecha
    from public.registro_diario_linea l
    join public.registro_diario r on r.organizacion_id = l.organizacion_id and r.id = l.registro_id
    where l.id = v_linea and l.organizacion_id = v_org and l.sentido = 'descuento' and l.factura_id is null
      and l.anulado_en is null and r.anulado_en is null
    for update of l;
    if not found or exists (select 1 from public.servicio_taller s where s.linea_id = v_linea and s.anulado_en is null) then
      raise exception 'prestamo_linea_no_disponible' using errcode = 'P0001';
    end if;
    if v_valor > v_en_linea then
      raise exception 'prestamo_supera_linea' using errcode = 'P0001';
    end if;
  end if;
  if v_fecha > public.hoy(v_org) then
    raise exception 'prestamo_fecha_futura' using errcode = 'P0001';
  end if;

  insert into public.movimiento_prestamo (organizacion_id, prestamo_id, tipo, valor, fecha_caja, detalle, linea_id)
  values (v_org, v_prestamo, p ->> 'tipo', v_valor, v_fecha, nullif(btrim(p ->> 'detalle'), ''), v_linea);

  if (select d.saldo from public.prestamo_detalle d where d.id = v_prestamo) < 0 then
    raise exception 'prestamo_abono_supera' using errcode = 'P0001';
  end if;
  return v_prestamo;
end;
$$;

-- Corrige a quién se le prestó o el detalle. Los valores se corrigen anulando el movimiento.
create or replace function public.guardar_prestamo(p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prestamo public.prestamo := public.prestamo_para_escribir((p ->> 'id')::uuid);
begin
  update public.prestamo x set
    conductor_id = (p ->> 'conductor_id')::uuid, vehiculo_id = (p ->> 'vehiculo_id')::uuid,
    tercero = nullif(btrim(p ->> 'tercero'), ''), detalle = nullif(btrim(p ->> 'detalle'), '')
  where x.id = v_prestamo.id;
end;
$$;

-- Si la entrega salió de un recibo, esa parte vuelve a contar como gasto.
create or replace function public.anular_movimiento_prestamo(p_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prestamo public.prestamo := public.prestamo_para_escribir(
    (select m.prestamo_id from public.movimiento_prestamo m where m.id = p_id));
begin
  if nullif(btrim(p_motivo), '') is null then
    raise exception 'registro_motivo_requerido' using errcode = 'P0001';
  end if;
  update public.movimiento_prestamo m set
    anulado_en = now(), anulado_por = (select auth.uid()), anulado_motivo = btrim(p_motivo)
  where m.id = p_id and m.anulado_en is null;
  if not found then
    raise exception 'prestamo_movimiento_anulado' using errcode = 'P0001';
  end if;
  if (select d.saldo from public.prestamo_detalle d where d.id = v_prestamo.id) < 0 then
    raise exception 'prestamo_con_abonos' using errcode = 'P0001';
  end if;
end;
$$;

-- ---------------------------------------------------------------- permisos

revoke all on function public.linea_es_prestamo(uuid)              from public, anon, authenticated;
revoke all on function public.linea_prestada_fija()                from public, anon, authenticated;
revoke all on function public.servicio_sin_prestamo()              from public, anon, authenticated;
revoke all on function public.prestamo_para_escribir(uuid)         from public, anon, authenticated;
revoke all on function public.resumen_prestamos(uuid)              from public, anon;
revoke all on function public.registrar_movimiento_prestamo(jsonb) from public, anon;
revoke all on function public.guardar_prestamo(jsonb)              from public, anon;
revoke all on function public.anular_movimiento_prestamo(uuid, text) from public, anon;
grant execute on function public.resumen_prestamos(uuid)              to authenticated;
grant execute on function public.registrar_movimiento_prestamo(jsonb) to authenticated;
grant execute on function public.guardar_prestamo(jsonb)              to authenticated;
grant execute on function public.anular_movimiento_prestamo(uuid, text) to authenticated;
