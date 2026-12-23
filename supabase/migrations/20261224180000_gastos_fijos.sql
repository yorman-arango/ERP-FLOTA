-- 20261224180000_gastos_fijos.sql
-- Módulo 3, etapa D: gastos que se repiten cada mes.
--
-- * La app los propone y una persona los confirma: ninguno se crea solo.
-- * Confirmar crea el gasto por guardar_gasto(), o enlaza uno que ya se había registrado (RN-GAS-02).
-- * RN-GAS-15: el mes de la confirmación es el de la fecha_servicio del gasto; no se guarda aparte.

-- ---------------------------------------------------------------- gasto fijo

create table public.gasto_fijo (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references public.organizacion (id) on delete restrict,
  nombre           text not null,
  vehiculo_id      uuid,              -- null = gasto general
  categoria_id     uuid not null,
  proveedor_id     uuid,
  valor            bigint not null,   -- lo que se propone; al confirmar se puede cambiar
  dia              integer not null,  -- si el mes es más corto, el último día
  desde            date not null,     -- primer mes
  hasta            date,              -- último mes; null = sigue
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint gasto_fijo_org_id_unico unique (organizacion_id, id),
  constraint gasto_fijo_vehiculo_fk
    foreign key (organizacion_id, vehiculo_id) references public.vehiculo (organizacion_id, id) on delete restrict,
  constraint gasto_fijo_categoria_fk
    foreign key (organizacion_id, categoria_id) references public.categoria_gasto (organizacion_id, id) on delete restrict,
  constraint gasto_fijo_proveedor_fk
    foreign key (organizacion_id, proveedor_id) references public.proveedor (organizacion_id, id) on delete restrict,
  constraint gasto_fijo_nombre_valido check (length(btrim(nombre)) > 0 and nombre = btrim(nombre)),
  constraint gasto_fijo_valor_positivo check (valor > 0),
  constraint gasto_fijo_dia_valido check (dia between 1 and 31),
  constraint gasto_fijo_meses_validos
    check (desde = public.mes_de(desde) and hasta = public.mes_de(hasta) and hasta >= desde and desde >= date '2020-01-01')
);

create trigger gasto_fijo_updated_at before update on public.gasto_fijo
  for each row execute function public.set_updated_at();
create trigger auditar_gasto_fijo after insert or update or delete on public.gasto_fijo
  for each row execute function public.auditar();

-- Meses en que no se cobró: así deja de aparecer como pendiente.
create table public.gasto_fijo_omitido (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references public.organizacion (id) on delete restrict,
  gasto_fijo_id    uuid not null,
  mes              date not null,
  created_at       timestamptz not null default now(),

  constraint gasto_fijo_omitido_fijo_fk
    foreign key (organizacion_id, gasto_fijo_id) references public.gasto_fijo (organizacion_id, id) on delete restrict,
  constraint gasto_fijo_omitido_unico unique (gasto_fijo_id, mes),
  constraint gasto_fijo_omitido_mes_valido check (mes = public.mes_de(mes))
);

create trigger auditar_gasto_fijo_omitido after insert or update or delete on public.gasto_fijo_omitido
  for each row execute function public.auditar();

-- ---------------------------------------------------------------- qué gasto confirmó cada mes

alter table public.gasto add column gasto_fijo_id uuid;
alter table public.gasto add constraint gasto_fijo_fk
  foreign key (organizacion_id, gasto_fijo_id) references public.gasto_fijo (organizacion_id, id) on delete restrict;

-- RN-GAS-15. También impide mover después un gasto a un mes que ya estaba confirmado.
create unique index gasto_fijo_una_vez_por_mes on public.gasto (gasto_fijo_id, public.mes_de(fecha_servicio))
  where anulado_en is null and gasto_fijo_id is not null;

-- ---------------------------------------------------------------- RLS

alter table public.gasto_fijo         enable row level security;
alter table public.gasto_fijo_omitido enable row level security;

revoke all on public.gasto_fijo, public.gasto_fijo_omitido from anon, authenticated;
-- Se crean y corrigen por guardar_gasto_fijo(). Borrar solo funciona si nunca se usó: las claves foráneas lo impiden.
grant select, delete on public.gasto_fijo to authenticated;
grant select, delete on public.gasto_fijo_omitido to authenticated;
grant insert (organizacion_id, gasto_fijo_id, mes) on public.gasto_fijo_omitido to authenticated;

create policy gasto_fijo_todo on public.gasto_fijo
  for all to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]))
  with check (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));
create policy gasto_fijo_omitido_todo on public.gasto_fijo_omitido
  for all to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]))
  with check (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));

-- ---------------------------------------------------------------- consulta
-- Una fila por gasto fijo y mes, hasta el mes actual.
-- estado: 'confirmado', 'omitido', 'pendiente' (ya pasó su día) o 'por_venir'.

create view public.gasto_fijo_mes
with (security_invoker = true)
as
select
  f.id as gasto_fijo_id, f.organizacion_id, m.mes, f.nombre, f.vehiculo_id, v.placa, f.categoria_id, c.nombre as categoria_nombre,
  f.proveedor_id, p.nombre as proveedor_nombre, f.valor as valor_propuesto, d.fecha as fecha_propuesta,
  g.id as gasto_id, g.valor as valor_confirmado, g.fecha_servicio as fecha_confirmada, o.id as omitido_id,
  case
    when g.id is not null then 'confirmado'
    when o.id is not null then 'omitido'
    when d.fecha > h.hoy then 'por_venir'
    else 'pendiente'
  end as estado
from public.gasto_fijo f
cross join lateral (select public.hoy(f.organizacion_id) as hoy) h
cross join lateral (
  select s::date as mes
  from generate_series(f.desde::timestamp, least(f.hasta, public.mes_de(h.hoy))::timestamp, interval '1 month') s
) m
cross join lateral (
  select least(m.mes + f.dia - 1, (m.mes + interval '1 month' - interval '1 day')::date) as fecha
) d
join public.categoria_gasto c on c.organizacion_id = f.organizacion_id and c.id = f.categoria_id
left join public.vehiculo v on v.organizacion_id = f.organizacion_id and v.id = f.vehiculo_id
left join public.proveedor p on p.organizacion_id = f.organizacion_id and p.id = f.proveedor_id
left join public.gasto g on g.gasto_fijo_id = f.id and g.anulado_en is null and public.mes_de(g.fecha_servicio) = m.mes
left join public.gasto_fijo_omitido o on o.gasto_fijo_id = f.id and o.mes = m.mes;

revoke all on public.gasto_fijo_mes from anon, authenticated;
grant select on public.gasto_fijo_mes to authenticated;

-- ---------------------------------------------------------------- escritura

-- Crea o corrige un gasto fijo. Cambiarlo no toca los meses ya confirmados.
create or replace function public.guardar_gasto_fijo(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id        uuid := (p ->> 'id')::uuid;
  v_org       uuid := (p ->> 'organizacion_id')::uuid;
  v_bus       uuid := (p ->> 'vehiculo_id')::uuid;
  v_categoria uuid := (p ->> 'categoria_id')::uuid;
  v_proveedor uuid := (p ->> 'proveedor_id')::uuid;
  v_nuevo     text := nullif(btrim(p ->> 'proveedor_nuevo'), '');
  v_antes     public.gasto_fijo;
  v_cat       public.categoria_gasto;
begin
  if v_org is null or not public.tiene_rol(v_org, array['propietario', 'administrador']::public.rol_membresia[]) then
    raise exception 'gasto_sin_permiso' using errcode = '42501';
  end if;
  if v_id is not null then
    select * into v_antes from public.gasto_fijo f where f.id = v_id and f.organizacion_id = v_org for update;
    if not found then
      raise exception 'gasto_fijo_no_encontrado' using errcode = '42501';
    end if;
    -- Los meses confirmados son de ese bus: para otro bus se crea otro gasto fijo.
    if v_antes.vehiculo_id is distinct from v_bus then
      raise exception 'gasto_fijo_no_cambia_bus' using errcode = 'P0001';
    end if;
  end if;
  select * into v_cat from public.categoria_gasto c where c.organizacion_id = v_org and c.id = v_categoria;
  if v_cat.codigo = 'acpm' then
    raise exception 'gasto_acpm_en_recibo' using errcode = 'P0001';
  end if;
  if not v_cat.activo and v_categoria is distinct from v_antes.categoria_id then
    raise exception 'gasto_categoria_inactiva' using errcode = 'P0001';
  end if;
  if v_nuevo is not null then
    insert into public.proveedor (organizacion_id, nombre) values (v_org, v_nuevo) returning id into v_proveedor;
  end if;

  if v_id is null then
    insert into public.gasto_fijo (organizacion_id, nombre, vehiculo_id, categoria_id, proveedor_id, valor, dia, desde, hasta)
    values (v_org, btrim(p ->> 'nombre'), v_bus, v_categoria, v_proveedor, (p ->> 'valor')::bigint, (p ->> 'dia')::integer,
            (p ->> 'desde')::date, (p ->> 'hasta')::date)
    returning id into v_id;
  else
    update public.gasto_fijo f set
      nombre = btrim(p ->> 'nombre'), categoria_id = v_categoria, proveedor_id = v_proveedor, valor = (p ->> 'valor')::bigint,
      dia = (p ->> 'dia')::integer, desde = (p ->> 'desde')::date, hasta = (p ->> 'hasta')::date
    where f.id = v_id;
  end if;
  return v_id;
end;
$$;

-- Confirma un mes: con gasto_id enlaza uno que ya existe; sin él, crea el gasto con valor, fecha_servicio y fecha_caja.
create or replace function public.confirmar_gasto_fijo(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mes   date := (p ->> 'mes')::date;
  v_gasto uuid := (p ->> 'gasto_id')::uuid;
  v_fecha date := (p ->> 'fecha_servicio')::date;
  v_fijo  public.gasto_fijo;
begin
  select * into v_fijo from public.gasto_fijo f where f.id = (p ->> 'gasto_fijo_id')::uuid for update;
  if not found or not public.tiene_rol(v_fijo.organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]) then
    raise exception 'gasto_fijo_no_encontrado' using errcode = '42501';
  end if;
  if v_mes is null or v_mes < v_fijo.desde or v_mes > v_fijo.hasta then
    raise exception 'gasto_fijo_fuera_de_meses' using errcode = 'P0001';
  end if;

  if v_gasto is not null then
    select g.fecha_servicio into v_fecha
    from public.gasto g
    where g.id = v_gasto and g.organizacion_id = v_fijo.organizacion_id and g.vehiculo_id is not distinct from v_fijo.vehiculo_id
      and g.anulado_en is null and g.gasto_fijo_id is null
    for update;
    if not found then
      raise exception 'gasto_fijo_gasto_no_disponible' using errcode = 'P0001';
    end if;
  end if;
  -- El gasto cuenta en el mes de su fecha: si es de otro mes, este seguiría pendiente.
  if public.mes_de(v_fecha) is distinct from v_mes then
    raise exception 'gasto_fijo_otro_mes' using errcode = 'P0001';
  end if;

  if v_gasto is null then
    v_gasto := public.guardar_gasto(jsonb_build_object(
      'organizacion_id', v_fijo.organizacion_id, 'vehiculo_id', v_fijo.vehiculo_id, 'categoria_id', v_fijo.categoria_id,
      'proveedor_id', v_fijo.proveedor_id, 'valor', p ->> 'valor', 'fecha_servicio', v_fecha, 'fecha_caja', p ->> 'fecha_caja',
      'detalle', v_fijo.nombre));
  end if;
  update public.gasto g set gasto_fijo_id = v_fijo.id where g.id = v_gasto;
  delete from public.gasto_fijo_omitido o where o.gasto_fijo_id = v_fijo.id and o.mes = v_mes;
  return v_gasto;
end;
$$;

-- Si se enlazó el que no era. El gasto queda como un gasto cualquiera y el mes vuelve a estar pendiente.
create or replace function public.soltar_gasto_fijo(p_gasto uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select g.organizacion_id into v_org from public.gasto g where g.id = p_gasto and g.gasto_fijo_id is not null for update;
  if v_org is null or not public.tiene_rol(v_org, array['propietario', 'administrador']::public.rol_membresia[]) then
    raise exception 'gasto_no_encontrado' using errcode = '42501';
  end if;
  update public.gasto g set gasto_fijo_id = null where g.id = p_gasto;
end;
$$;

revoke all on function public.guardar_gasto_fijo(jsonb)   from public, anon;
revoke all on function public.confirmar_gasto_fijo(jsonb) from public, anon;
revoke all on function public.soltar_gasto_fijo(uuid)     from public, anon;
grant execute on function public.guardar_gasto_fijo(jsonb)   to authenticated;
grant execute on function public.confirmar_gasto_fijo(jsonb) to authenticated;
grant execute on function public.soltar_gasto_fijo(uuid)     to authenticated;
