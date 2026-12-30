-- 20261230180000_tarjeta_integral.sql
-- Lo que cobra la transportadora cada mes por cada bus, comparado con los anticipos que se separaron.
--
-- * El documento trae el mes en que se cobra; el servicio es del mes anterior (RN-TIE-03).
-- * Falta por pagar = valor − lo que ya descontó la empresa − anticipos del mes − lo que sobró del mes anterior. No se guarda.
-- * Es gasto del mes del servicio. Un cobro que ya está en los recibos diarios se marca y no se cuenta otra vez.
-- * Para corregir una tarjeta se anula y se registra otra vez.

-- ---------------------------------------------------------------- qué es cada cobro

create table public.tarjeta_concepto (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references public.organizacion (id) on delete restrict,
  nombre           text not null,
  -- Solo letras y números: el lector puede cambiar un espacio o una tilde.
  clave            text generated always as (
                     regexp_replace(translate(upper(nombre), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNAEIOUUN'), '[^A-Z0-9]', '', 'g')) stored,
  categoria_id     uuid not null,
  en_recibos       boolean not null default false,   -- ya se descuenta en el recibo diario
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint tarjeta_concepto_org_id_unico unique (organizacion_id, id),
  constraint tarjeta_concepto_unico unique (organizacion_id, clave),
  constraint tarjeta_concepto_nombre_valido
    check (nombre = btrim(nombre) and regexp_replace(translate(upper(nombre), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNAEIOUUN'), '[^A-Z0-9]', '', 'g') <> ''),
  constraint tarjeta_concepto_categoria_fk
    foreign key (organizacion_id, categoria_id) references public.categoria_gasto (organizacion_id, id) on delete restrict
);

create trigger tarjeta_concepto_updated_at before update on public.tarjeta_concepto
  for each row execute function public.set_updated_at();
create trigger auditar_tarjeta_concepto after insert or update or delete on public.tarjeta_concepto
  for each row execute function public.auditar();

-- ---------------------------------------------------------------- la tarjeta

create table public.tarjeta_integral (
  id                   uuid primary key default gen_random_uuid(),
  organizacion_id      uuid not null references public.organizacion (id) on delete restrict,
  vehiculo_id          uuid not null,
  mes                  date not null,              -- mes del servicio
  periodo_documento    date not null,              -- el que dice el documento
  numero               text,
  total                bigint not null,
  anticipos_documento  bigint not null default 0,  -- los que ya descontó la empresa en el documento
  archivo              text,                       -- ruta en el depósito «tarjetas», no URL
  pago_fecha           date,
  pago_valor           bigint,
  anulado_en           timestamptz,
  anulado_por          uuid,
  anulado_motivo       text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),

  constraint tarjeta_org_id_unico unique (organizacion_id, id),
  constraint tarjeta_vehiculo_fk
    foreign key (organizacion_id, vehiculo_id) references public.vehiculo (organizacion_id, id) on delete restrict,
  constraint tarjeta_mes_anterior check (periodo_documento = public.mes_de(periodo_documento) and mes = (periodo_documento - interval '1 month')::date),
  constraint tarjeta_total_positivo check (total > 0),
  constraint tarjeta_anticipos_validos check (anticipos_documento between 0 and total),
  constraint tarjeta_archivo_propio check (starts_with(archivo, organizacion_id::text || '/')),
  constraint tarjeta_pago_completo check ((pago_fecha is null) = (pago_valor is null) and pago_valor >= 0),
  constraint tarjeta_anulacion_completa check ((anulado_en is null) = (nullif(btrim(anulado_motivo), '') is null))
);

create unique index tarjeta_una_por_mes on public.tarjeta_integral (organizacion_id, vehiculo_id, mes) where anulado_en is null;
create unique index tarjeta_numero_unico on public.tarjeta_integral (organizacion_id, numero) where anulado_en is null;

create trigger tarjeta_integral_updated_at before update on public.tarjeta_integral
  for each row execute function public.set_updated_at();
create trigger auditar_tarjeta_integral after insert or update or delete on public.tarjeta_integral
  for each row execute function public.auditar();

create table public.tarjeta_linea (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references public.organizacion (id) on delete restrict,
  tarjeta_id       uuid not null,
  concepto_id      uuid not null,
  valor            bigint not null,   -- negativo si es un descuento a favor
  orden            integer not null,

  constraint tarjeta_linea_tarjeta_fk
    foreign key (organizacion_id, tarjeta_id) references public.tarjeta_integral (organizacion_id, id) on delete restrict,
  constraint tarjeta_linea_concepto_fk
    foreign key (organizacion_id, concepto_id) references public.tarjeta_concepto (organizacion_id, id) on delete restrict,
  constraint tarjeta_linea_valor_valido check (valor <> 0),
  constraint tarjeta_linea_orden_unico unique (tarjeta_id, orden)
);

create trigger auditar_tarjeta_linea after insert or update or delete on public.tarjeta_linea
  for each row execute function public.auditar();

alter table public.tarjeta_concepto enable row level security;
alter table public.tarjeta_integral enable row level security;
alter table public.tarjeta_linea    enable row level security;
revoke all on public.tarjeta_concepto, public.tarjeta_integral, public.tarjeta_linea from anon, authenticated;
grant select on public.tarjeta_concepto, public.tarjeta_integral, public.tarjeta_linea to authenticated;
grant update (categoria_id, en_recibos) on public.tarjeta_concepto to authenticated;

create policy tarjeta_concepto_select on public.tarjeta_concepto
  for select to authenticated using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));
create policy tarjeta_concepto_update on public.tarjeta_concepto
  for update to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]))
  with check (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));
-- Las tarjetas se escriben solo por funciones.
create policy tarjeta_integral_select on public.tarjeta_integral
  for select to authenticated using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));
create policy tarjeta_linea_select on public.tarjeta_linea
  for select to authenticated using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));

-- ---------------------------------------------------------------- el documento: depósito privado, una carpeta por organización
-- Trae la cédula del propietario y el nombre del conductor: solo lo ven el propietario y el administrador.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tarjetas', 'tarjetas', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);

create or replace function public.ruta_de_mi_organizacion(p_ruta text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select case
    when split_part(p_ruta, '/', 1) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      then public.tiene_rol(split_part(p_ruta, '/', 1)::uuid, array['propietario', 'administrador']::public.rol_membresia[])
    else false
  end;
$$;

-- Sin update ni delete: un soporte no se cambia ni se borra desde la app.
create policy tarjetas_leer on storage.objects
  for select to authenticated using (bucket_id = 'tarjetas' and public.ruta_de_mi_organizacion(name));
create policy tarjetas_subir on storage.objects
  for insert to authenticated with check (bucket_id = 'tarjetas' and public.ruta_de_mi_organizacion(name));

-- ---------------------------------------------------------------- gastos: se suma un origen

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
  union all
  -- La tarjeta integral cuenta en el mes del servicio, no en el que se paga. Lo que ya está en los recibos no se repite.
  -- pendiente = 0: cuánto falta por pagar lo dice tarjetas_mes(), porque los anticipos ya lo cubren en parte.
  select 'tarjeta', tl.id, tl.organizacion_id, ti.vehiculo_id, (ti.mes + interval '1 month' - interval '1 day')::date, ti.pago_fecha,
         tc.categoria_id, tc.nombre, null, tl.valor, null, 0::bigint
  from public.tarjeta_linea tl
  join public.tarjeta_integral ti on ti.organizacion_id = tl.organizacion_id and ti.id = tl.tarjeta_id
  join public.tarjeta_concepto tc on tc.organizacion_id = tl.organizacion_id and tc.id = tl.concepto_id
  where ti.anulado_en is null and not tc.en_recibos
) x
join public.categoria_gasto c on c.organizacion_id = x.organizacion_id and c.id = x.categoria_id
left join public.proveedor p on p.organizacion_id = x.organizacion_id and p.id = x.proveedor_id
left join public.vehiculo v on v.organizacion_id = x.organizacion_id and v.id = x.vehiculo_id
left join public.factura f on f.organizacion_id = x.organizacion_id and f.id = x.factura_id;

-- Los gastos de la liquidación ahora incluyen la tarjeta: es otra versión del motor. Los meses cerrados conservan su foto.
create or replace function public.motor_liquidacion_version()
returns integer
language sql
immutable
set search_path = ''
as $$ select 2; $$;

-- ---------------------------------------------------------------- cuánto falta por pagar (única fuente)
-- Lo que sobra solo pasa al mes siguiente si ese mes tiene su tarjeta: sin ella no se sabe cuánto sobró.

create or replace function public.tarjetas_mes(p_org uuid, p_mes date)
returns table (
  tipo text, vehiculo_id uuid, placa text, movil text, tarjeta_id uuid,
  total bigint, anticipos_documento bigint, anticipos bigint, saldo_anterior bigint, falta bigint, sobra bigint,
  pagado bigint, pago_fecha date, por_pagar bigint, anterior_sin_tarjeta boolean
)
language sql
stable
set search_path = ''
as $$
  with recursive m as (
    select public.mes_de(p_mes) as mes, (public.mes_de(p_mes) - interval '1 month')::date as anterior
  ), t as (
    select x.* from public.tarjeta_integral x, m where x.organizacion_id = p_org and x.anulado_en is null and x.mes <= m.mes
  ), a as (
    select r.vehiculo_id, date_trunc('month', r.fecha_servicio)::date as mes, sum(r.anticipo)::bigint as valor
    from public.registro_diario r, m
    where r.organizacion_id = p_org and r.anulado_en is null and r.anticipo > 0 and r.fecha_servicio < (m.mes + interval '1 month')::date
    group by 1, 2
  ), cadena as (
    select t.vehiculo_id, t.mes, greatest(0, coalesce(a.valor, 0) + t.anticipos_documento - t.total)::bigint as sobra
    from t
    left join a on a.vehiculo_id = t.vehiculo_id and a.mes = t.mes
    where not exists (select 1 from t p where p.vehiculo_id = t.vehiculo_id and p.mes = (t.mes - interval '1 month')::date)
    union all
    select t.vehiculo_id, t.mes, greatest(0, c.sobra + coalesce(a.valor, 0) + t.anticipos_documento - t.total)::bigint
    from cadena c
    join t on t.vehiculo_id = c.vehiculo_id and t.mes = (c.mes + interval '1 month')::date
    left join a on a.vehiculo_id = t.vehiculo_id and a.mes = t.mes
  ), filas as (
    select v.id, v.placa, v.movil, t.id as tarjeta_id, t.total, t.anticipos_documento,
      coalesce(a.valor, 0) as anticipos, coalesce(c.sobra, 0) as saldo_anterior,
      greatest(0, t.total - t.anticipos_documento - coalesce(a.valor, 0) - coalesce(c.sobra, 0))::bigint as falta,
      s.sobra, t.pago_valor, t.pago_fecha, c.vehiculo_id is null as anterior_sin_tarjeta
    from public.vehiculo v
    cross join m
    left join t on t.vehiculo_id = v.id and t.mes = m.mes
    left join a on a.vehiculo_id = v.id and a.mes = m.mes
    left join cadena c on c.vehiculo_id = v.id and c.mes = m.anterior
    left join cadena s on s.vehiculo_id = v.id and s.mes = m.mes
    where v.organizacion_id = p_org and public.tiene_rol(p_org, array['propietario', 'administrador']::public.rol_membresia[])
      and (v.activo or t.id is not null or a.valor is not null or c.sobra > 0)
  ), todo as (
    select 2 as orden, 'vehiculo' as tipo, f.id, f.placa, f.movil, f.tarjeta_id, f.total, f.anticipos_documento, f.anticipos, f.saldo_anterior,
      case when f.tarjeta_id is not null then f.falta end as falta, f.sobra, f.pago_valor, f.pago_fecha,
      case when f.tarjeta_id is not null then greatest(0, f.falta - coalesce(f.pago_valor, 0))::bigint end as por_pagar, f.anterior_sin_tarjeta
    from filas f
  )
  select x.tipo, x.id, x.placa, x.movil, x.tarjeta_id, x.total, x.anticipos_documento, x.anticipos, x.saldo_anterior, x.falta, x.sobra,
    x.pago_valor, x.pago_fecha, x.por_pagar, x.anterior_sin_tarjeta
  from (
    select * from todo
    union all
    select 1, 'total', null, null, null, null, coalesce(sum(y.total), 0)::bigint, coalesce(sum(y.anticipos_documento), 0)::bigint,
      sum(y.anticipos)::bigint, sum(y.saldo_anterior)::bigint, coalesce(sum(y.falta), 0)::bigint, coalesce(sum(y.sobra), 0)::bigint,
      coalesce(sum(y.pago_valor), 0)::bigint, null, coalesce(sum(y.por_pagar), 0)::bigint, bool_or(y.anterior_sin_tarjeta)
    from todo y having count(*) > 0
  ) x
  order by x.orden, x.placa;
$$;

create view public.tarjeta_linea_detalle
with (security_invoker = true)
as
select l.id, l.organizacion_id, l.tarjeta_id, l.orden, l.valor, l.concepto_id, c.nombre, c.en_recibos, k.nombre as categoria_nombre
from public.tarjeta_linea l
join public.tarjeta_concepto c on c.organizacion_id = l.organizacion_id and c.id = l.concepto_id
join public.categoria_gasto k on k.organizacion_id = c.organizacion_id and k.id = c.categoria_id;

revoke all on public.tarjeta_linea_detalle from anon, authenticated;
grant select on public.tarjeta_linea_detalle to authenticated;

-- ---------------------------------------------------------------- escritura

-- lineas: [{nombre, valor}]. Un cobro que no se conocía se agrega en Administración; se cambia desde la tarjeta.
create or replace function public.guardar_tarjeta(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bus     uuid := (p ->> 'vehiculo_id')::uuid;
  v_org     uuid := (select v.organizacion_id from public.vehiculo v where v.id = (p ->> 'vehiculo_id')::uuid);
  v_periodo date := (p ->> 'periodo')::date;
  v_mes     date := ((p ->> 'periodo')::date - interval '1 month')::date;
  v_id      uuid;
begin
  if v_org is null or not public.tiene_rol(v_org, array['propietario', 'administrador']::public.rol_membresia[]) then
    raise exception 'tarjeta_sin_permiso' using errcode = '42501';
  end if;
  if v_mes > public.hoy(v_org) then
    raise exception 'tarjeta_mes_futuro' using errcode = 'P0001';
  end if;
  perform public.exigir_mes_abierto(v_org, v_mes);
  -- Si los cobros no suman el total, algo se leyó mal.
  if (select sum((l ->> 'valor')::bigint) from jsonb_array_elements(p -> 'lineas') l) is distinct from (p ->> 'total')::bigint then
    raise exception 'tarjeta_no_suma' using errcode = 'P0001';
  end if;

  insert into public.tarjeta_integral (organizacion_id, vehiculo_id, mes, periodo_documento, numero, total, anticipos_documento, archivo)
  values (v_org, v_bus, v_mes, v_periodo, nullif(btrim(p ->> 'numero'), ''), (p ->> 'total')::bigint,
          coalesce((p ->> 'anticipos_documento')::bigint, 0), p ->> 'archivo')
  returning id into v_id;

  insert into public.tarjeta_concepto (organizacion_id, nombre, categoria_id)
  select v_org, btrim(l ->> 'nombre'),
    (select c.id from public.categoria_gasto c where c.organizacion_id = v_org and c.codigo = 'administracion')
  from jsonb_array_elements(p -> 'lineas') l
  on conflict on constraint tarjeta_concepto_unico do nothing;

  insert into public.tarjeta_linea (organizacion_id, tarjeta_id, concepto_id, valor, orden)
  select v_org, v_id, c.id, (l.linea ->> 'valor')::bigint, l.orden
  from jsonb_array_elements(p -> 'lineas') with ordinality as l(linea, orden)
  join public.tarjeta_concepto c on c.organizacion_id = v_org
    and c.clave = regexp_replace(translate(upper(l.linea ->> 'nombre'), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNAEIOUUN'), '[^A-Z0-9]', '', 'g');
  return v_id;
end;
$$;

-- Un mes cerrado sí se puede pagar: no cambia su resultado. Sin fecha ni valor, quita el pago.
create or replace function public.pagar_tarjeta(p_id uuid, p_fecha date, p_valor bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t public.tarjeta_integral;
begin
  select * into v_t from public.tarjeta_integral t where t.id = p_id for update;
  if not found or not public.tiene_rol(v_t.organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]) then
    raise exception 'tarjeta_sin_permiso' using errcode = '42501';
  end if;
  if v_t.anulado_en is not null then
    raise exception 'tarjeta_anulada' using errcode = 'P0001';
  end if;
  if p_fecha > public.hoy(v_t.organizacion_id) then
    raise exception 'pago_fecha_futura' using errcode = 'P0001';
  end if;
  update public.tarjeta_integral t set pago_fecha = p_fecha, pago_valor = p_valor where t.id = p_id;
end;
$$;

create or replace function public.anular_tarjeta(p_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t public.tarjeta_integral;
begin
  select * into v_t from public.tarjeta_integral t where t.id = p_id for update;
  if not found or not public.tiene_rol(v_t.organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]) then
    raise exception 'tarjeta_sin_permiso' using errcode = '42501';
  end if;
  if v_t.anulado_en is not null then
    raise exception 'tarjeta_anulada' using errcode = 'P0001';
  end if;
  if nullif(btrim(p_motivo), '') is null then
    raise exception 'registro_motivo_requerido' using errcode = 'P0001';
  end if;
  perform public.exigir_mes_abierto(v_t.organizacion_id, v_t.mes);
  update public.tarjeta_integral t set anulado_en = now(), anulado_por = (select auth.uid()), anulado_motivo = btrim(p_motivo) where t.id = p_id;
end;
$$;

revoke all on function public.ruta_de_mi_organizacion(text)     from public, anon;
revoke all on function public.tarjetas_mes(uuid, date)          from public, anon;
revoke all on function public.guardar_tarjeta(jsonb)            from public, anon;
revoke all on function public.pagar_tarjeta(uuid, date, bigint) from public, anon;
revoke all on function public.anular_tarjeta(uuid, text)        from public, anon;
grant execute on function public.ruta_de_mi_organizacion(text)     to authenticated;
grant execute on function public.tarjetas_mes(uuid, date)          to authenticated;
grant execute on function public.guardar_tarjeta(jsonb)            to authenticated;
grant execute on function public.pagar_tarjeta(uuid, date, bigint) to authenticated;
grant execute on function public.anular_tarjeta(uuid, text)        to authenticated;
