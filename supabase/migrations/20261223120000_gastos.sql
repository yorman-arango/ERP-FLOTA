-- 20261223120000_gastos.sql
-- Módulo 3, etapa A: categorías, proveedores, gastos y cuánto costó cada bus en el mes.
--
-- * Cada valor vive en un solo lugar: lo del recibo en registro_diario_linea, el ACPM en carga_combustible
--   y todo lo demás en gasto. La vista gasto_detalle los une sin copiarlos (RN-GAS-02).
-- * Los totales salen solo de gastos_mes().
-- * Un gasto cuenta en el mes de su fecha_servicio; fecha_caja dice cuándo se pagó (null = se debe).

-- ---------------------------------------------------------------- categoría

create table public.categoria_gasto (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references public.organizacion (id) on delete restrict,
  codigo           text,             -- solo las que usa el sistema
  nombre           text not null,
  activo           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint categoria_org_id_unico unique (organizacion_id, id),
  constraint categoria_codigo_unico unique (organizacion_id, codigo),
  constraint categoria_nombre_valido check (length(btrim(nombre)) > 0 and nombre = btrim(nombre)),
  -- ACPM recibe los tanqueos; Otros, lo que no tiene categoría propia.
  constraint categoria_basica_activa check (activo or codigo is null or codigo not in ('acpm', 'otros'))
);

create unique index categoria_nombre_unico on public.categoria_gasto (organizacion_id, lower(nombre));

create trigger categoria_gasto_updated_at before update on public.categoria_gasto
  for each row execute function public.set_updated_at();
create trigger auditar_categoria_gasto after insert or update or delete on public.categoria_gasto
  for each row execute function public.auditar();

-- ---------------------------------------------------------------- cada concepto del recibo cae en una categoría

alter table public.concepto add column categoria_id uuid;
alter table public.concepto add constraint concepto_categoria_fk
  foreign key (organizacion_id, categoria_id) references public.categoria_gasto (organizacion_id, id) on delete restrict;

-- Si no se indica, se asigna según el concepto; los que agrega el usuario empiezan en Otros.
create or replace function public.concepto_categoria_inicial()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.categoria_id is null then
    select c.id into new.categoria_id
    from public.categoria_gasto c
    where c.organizacion_id = new.organizacion_id
      and c.codigo = case new.codigo
        when 'sueldo'    then 'conductor'
        when 'alistada'  then 'alistadas'
        when 'varios'    then 'varios'
        when 'repuestos' then 'mantenimiento'
        when 'lavado'    then 'mantenimiento'
        else 'otros'
      end;
  end if;
  return new;
end;
$$;

revoke all on function public.concepto_categoria_inicial() from public, anon, authenticated;

create trigger concepto_categoria_inicial before insert or update of categoria_id on public.concepto
  for each row execute function public.concepto_categoria_inicial();

-- ---------------------------------------------------------------- valores iniciales

-- Días de cercanía para avisar de un gasto que parece repetido (RN-GAS-13). Es de toda la organización.
alter table public.parametro_operativo
  drop constraint parametro_clave_valida,
  drop constraint parametro_empresa_segun_clave,
  add constraint parametro_clave_valida
    check (clave in ('pasaje', 'alistada', 'tolerancia_cuadre', 'dias_gasto_repetido')),
  add constraint parametro_empresa_segun_clave
    check ((clave in ('tolerancia_cuadre', 'dias_gasto_repetido')) = (transportadora_id is null));

create or replace function public.gastos_inicial(p_org uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.categoria_gasto (organizacion_id, codigo, nombre) values
    (p_org, 'acpm',           'ACPM'),
    (p_org, 'conductor',      'Conductor'),
    (p_org, 'alistadas',      'Alistadas'),
    (p_org, 'varios',         'Varios'),
    (p_org, 'mantenimiento',  'Mantenimiento'),
    (p_org, 'seguros',        'Seguros e impuestos'),
    (p_org, 'administracion', 'Administración'),
    (p_org, 'otros',          'Otros');
  insert into public.parametro_operativo (organizacion_id, clave, valor, vigente_desde)
  values (p_org, 'dias_gasto_repetido', 3, date '2000-01-01');
$$;

revoke all on function public.gastos_inicial(uuid) from public, anon, authenticated;

-- Las categorías van primero: los conceptos las necesitan.
create or replace function public.organizacion_configuracion_inicial()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.gastos_inicial(new.id);
  perform public.configuracion_inicial(new.id);
  return null;
end;
$$;

-- Organizaciones que ya existían. El update dispara concepto_categoria_inicial.
select public.gastos_inicial(o.id) from public.organizacion o;
update public.concepto set categoria_id = null;
alter table public.concepto alter column categoria_id set not null;

-- ---------------------------------------------------------------- proveedor

create table public.proveedor (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references public.organizacion (id) on delete restrict,
  nombre           text not null,
  nit              text,              -- solo números, sin dígito de verificación
  telefono         text,
  es_taller        boolean not null default false,
  activo           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint proveedor_org_id_unico unique (organizacion_id, id),
  constraint proveedor_nit_unico unique (organizacion_id, nit),
  constraint proveedor_nombre_valido check (length(btrim(nombre)) > 0 and nombre = btrim(nombre)),
  constraint proveedor_nit_canonico check (nit ~ '^[0-9]{5,15}$')
);

create unique index proveedor_nombre_unico on public.proveedor (organizacion_id, lower(nombre));

create trigger proveedor_updated_at before update on public.proveedor
  for each row execute function public.set_updated_at();
create trigger auditar_proveedor after insert or update or delete on public.proveedor
  for each row execute function public.auditar();

-- ---------------------------------------------------------------- gasto

create table public.gasto (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references public.organizacion (id) on delete restrict,
  vehiculo_id      uuid,              -- null = gasto general, no es de un bus (RN-GAS-12)
  categoria_id     uuid not null,
  proveedor_id     uuid,
  valor            bigint not null,
  fecha_servicio   date not null,
  fecha_caja       date,              -- null = todavía se debe
  detalle          text,
  anulado_en       timestamptz,
  anulado_por      uuid,
  anulado_motivo   text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint gasto_org_id_unico unique (organizacion_id, id),
  constraint gasto_vehiculo_fk
    foreign key (organizacion_id, vehiculo_id) references public.vehiculo (organizacion_id, id) on delete restrict,
  constraint gasto_categoria_fk
    foreign key (organizacion_id, categoria_id) references public.categoria_gasto (organizacion_id, id) on delete restrict,
  constraint gasto_proveedor_fk
    foreign key (organizacion_id, proveedor_id) references public.proveedor (organizacion_id, id) on delete restrict,
  constraint gasto_valor_positivo check (valor > 0),
  -- Si se debe, hay que saber a quién.
  constraint gasto_deuda_con_proveedor check (fecha_caja is not null or proveedor_id is not null),
  constraint gasto_anulacion_completa
    check ((anulado_en is null) = (nullif(btrim(anulado_motivo), '') is null))
);

create index gasto_org_fecha_idx on public.gasto (organizacion_id, fecha_servicio) where anulado_en is null;

create trigger gasto_updated_at before update on public.gasto
  for each row execute function public.set_updated_at();
create trigger auditar_gasto after insert or update or delete on public.gasto
  for each row execute function public.auditar();

-- ---------------------------------------------------------------- RLS

alter table public.categoria_gasto enable row level security;
alter table public.proveedor       enable row level security;
alter table public.gasto           enable row level security;

revoke all on public.categoria_gasto, public.proveedor, public.gasto from anon, authenticated;

-- Categorías y proveedores se inactivan, no se borran. El codigo lo asigna solo el sistema.
grant select on public.categoria_gasto, public.proveedor, public.gasto to authenticated;
grant insert (organizacion_id, nombre) on public.categoria_gasto to authenticated;
grant update (nombre, activo) on public.categoria_gasto to authenticated;
grant insert (organizacion_id, nombre, nit, telefono, es_taller) on public.proveedor to authenticated;
grant update (nombre, nit, telefono, es_taller, activo) on public.proveedor to authenticated;
grant insert (categoria_id), update (categoria_id) on public.concepto to authenticated;

create policy categoria_gasto_todo on public.categoria_gasto
  for all to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]))
  with check (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));
create policy proveedor_todo on public.proveedor
  for all to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]))
  with check (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));
-- Los gastos se escriben solo por guardar_gasto() y anular_gasto().
create policy gasto_select on public.gasto
  for select to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));

-- ---------------------------------------------------------------- todos los gastos, vengan de donde vengan (sin anulados)
-- Las adiciones del recibo (reposición) no son gastos: gastos_mes() las muestra como ingreso (RN-GAS-14).

create view public.gasto_detalle
with (security_invoker = true)
as
select
  x.origen, x.id, x.organizacion_id, x.vehiculo_id, x.fecha_servicio, public.mes_de(x.fecha_servicio) as mes,
  x.fecha_caja, x.categoria_id, c.nombre as categoria_nombre, x.descripcion, x.proveedor_id, p.nombre as proveedor_nombre,
  x.valor, v.placa
from (
  select 'gasto' as origen, g.id, g.organizacion_id, g.vehiculo_id, g.fecha_servicio, g.fecha_caja, g.categoria_id,
         g.detalle as descripcion, g.proveedor_id, g.valor
  from public.gasto g
  where g.anulado_en is null
  union all
  select 'recibo', l.id, l.organizacion_id, r.vehiculo_id, r.fecha_servicio, r.fecha_servicio, k.categoria_id,
         concat_ws(' · ', k.nombre, l.detalle), null, l.valor
  from public.registro_diario_linea l
  join public.registro_diario r on r.organizacion_id = l.organizacion_id and r.id = l.registro_id
  join public.concepto k on k.organizacion_id = l.organizacion_id and k.id = l.concepto_id
  where l.anulado_en is null and r.anulado_en is null and l.sentido = 'descuento'
  union all
  select 'acpm', a.id, a.organizacion_id, a.vehiculo_id, a.fecha_servicio, a.fecha_caja, ca.id, null, null, a.valor
  from public.carga_combustible a
  join public.categoria_gasto ca on ca.organizacion_id = a.organizacion_id and ca.codigo = 'acpm'
  where a.anulado_en is null
) x
join public.categoria_gasto c on c.organizacion_id = x.organizacion_id and c.id = x.categoria_id
left join public.proveedor p on p.organizacion_id = x.organizacion_id and p.id = x.proveedor_id
left join public.vehiculo v on v.organizacion_id = x.organizacion_id and v.id = x.vehiculo_id;

revoke all on public.gasto_detalle from anon, authenticated;
grant select on public.gasto_detalle to authenticated;

-- ---------------------------------------------------------------- totales del mes (única fuente, RN-LIQ-01)
-- p_vehiculo: solo ese bus. p_generales: solo los gastos sin bus. Ninguno: toda la organización.
-- tipo: 'total' (siempre una fila), 'pendiente' (lo que se debe, ya incluido en el total),
--       'reposicion' (ingreso aparte), 'categoria' y 'vehiculo' (id null = gastos generales).

create or replace function public.gastos_mes(p_org uuid, p_mes date, p_vehiculo uuid default null, p_generales boolean default false)
returns table (tipo text, id uuid, nombre text, valor bigint)
language sql
stable
set search_path = ''
as $$
  with g as (
    select d.*
    from public.gasto_detalle d
    where d.organizacion_id = p_org
      and d.mes = public.mes_de(p_mes)
      and (p_vehiculo is null or d.vehiculo_id = p_vehiculo)
      and (not p_generales or d.vehiculo_id is null)
  )
  select 'total', null::uuid, null::text, coalesce(sum(g.valor), 0)::bigint from g
  union all
  select 'pendiente', null, null, coalesce(sum(g.valor) filter (where g.fecha_caja is null), 0)::bigint from g
  union all
  select 'reposicion', null, null, coalesce(sum(l.valor), 0)::bigint
  from public.registro_diario_linea l
  join public.registro_diario r on r.organizacion_id = l.organizacion_id and r.id = l.registro_id
  where l.organizacion_id = p_org and l.sentido = 'adicion' and l.anulado_en is null and r.anulado_en is null
    and public.mes_de(r.fecha_servicio) = public.mes_de(p_mes)
    and (p_vehiculo is null or r.vehiculo_id = p_vehiculo)
    and not p_generales
  union all
  (select 'categoria', g.categoria_id, g.categoria_nombre, sum(g.valor)::bigint
   from g group by g.categoria_id, g.categoria_nombre order by 4 desc, 3)
  union all
  (select 'vehiculo', g.vehiculo_id, g.placa, sum(g.valor)::bigint
   from g group by g.vehiculo_id, g.placa order by g.placa nulls last);
$$;

-- ---------------------------------------------------------------- posible repetido (RN-GAS-13): avisa, no impide
-- El ACPM no se compara: sus valores redondos coinciden por casualidad.

create or replace function public.gastos_parecidos(p_org uuid, p_vehiculo uuid, p_valor bigint, p_fecha date, p_excluir uuid default null)
returns setof public.gasto_detalle
language sql
stable
set search_path = ''
as $$
  select d.*
  from public.gasto_detalle d
  where d.organizacion_id = p_org
    and d.vehiculo_id is not distinct from p_vehiculo
    and d.valor = p_valor
    and d.origen <> 'acpm'
    and d.id is distinct from p_excluir
    and abs(d.fecha_servicio - p_fecha) <= coalesce(public.parametro_vigente(p_org, null, 'dias_gasto_repetido', p_fecha), 0)
  order by d.fecha_servicio, d.id
  limit 5;
$$;

-- ---------------------------------------------------------------- escritura

-- Crea o corrige un gasto. proveedor_nuevo crea el proveedor en la misma operación.
create or replace function public.guardar_gasto(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id        uuid := (p ->> 'id')::uuid;
  v_org       uuid := (p ->> 'organizacion_id')::uuid;
  v_categoria uuid := (p ->> 'categoria_id')::uuid;
  v_proveedor uuid := (p ->> 'proveedor_id')::uuid;
  v_nuevo     text := nullif(btrim(p ->> 'proveedor_nuevo'), '');
  v_servicio  date := (p ->> 'fecha_servicio')::date;
  v_caja      date := (p ->> 'fecha_caja')::date;
  v_antes     public.gasto;
  v_cat       public.categoria_gasto;
begin
  if v_org is null or not public.tiene_rol(v_org, array['propietario', 'administrador']::public.rol_membresia[]) then
    raise exception 'gasto_sin_permiso' using errcode = '42501';
  end if;
  if v_id is not null then
    select * into v_antes from public.gasto g where g.id = v_id and g.organizacion_id = v_org for update;
    if not found then
      raise exception 'gasto_no_encontrado' using errcode = '42501';
    end if;
    if v_antes.anulado_en is not null then
      raise exception 'gasto_anulado' using errcode = 'P0001';
    end if;
  end if;
  if greatest(v_servicio, v_caja) > public.hoy(v_org) then
    raise exception 'gasto_fecha_futura' using errcode = 'P0001';
  end if;

  select * into v_cat from public.categoria_gasto c where c.organizacion_id = v_org and c.id = v_categoria;
  -- RN-GAS-10: el ACPM se registra en el recibo diario; aquí se contaría dos veces.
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
    insert into public.gasto (organizacion_id, vehiculo_id, categoria_id, proveedor_id, valor, fecha_servicio, fecha_caja, detalle)
    values (v_org, (p ->> 'vehiculo_id')::uuid, v_categoria, v_proveedor, (p ->> 'valor')::bigint, v_servicio, v_caja,
            nullif(btrim(p ->> 'detalle'), ''))
    returning id into v_id;
  else
    update public.gasto g set
      vehiculo_id = (p ->> 'vehiculo_id')::uuid, categoria_id = v_categoria, proveedor_id = v_proveedor,
      valor = (p ->> 'valor')::bigint, fecha_servicio = v_servicio, fecha_caja = v_caja,
      detalle = nullif(btrim(p ->> 'detalle'), '')
    where g.id = v_id;
  end if;
  return v_id;
end;
$$;

create or replace function public.anular_gasto(p_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gasto public.gasto;
begin
  select * into v_gasto from public.gasto g where g.id = p_id for update;
  if not found or not public.tiene_rol(v_gasto.organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]) then
    raise exception 'gasto_no_encontrado' using errcode = '42501';
  end if;
  if v_gasto.anulado_en is not null then
    raise exception 'gasto_anulado' using errcode = 'P0001';
  end if;
  if nullif(btrim(p_motivo), '') is null then
    raise exception 'registro_motivo_requerido' using errcode = 'P0001';
  end if;
  update public.gasto g set
    anulado_en = now(), anulado_por = (select auth.uid()), anulado_motivo = btrim(p_motivo)
  where g.id = p_id;
end;
$$;

revoke all on function public.gastos_mes(uuid, date, uuid, boolean)              from public, anon;
revoke all on function public.gastos_parecidos(uuid, uuid, bigint, date, uuid)   from public, anon;
revoke all on function public.guardar_gasto(jsonb)                               from public, anon;
revoke all on function public.anular_gasto(uuid, text)                           from public, anon;
grant execute on function public.gastos_mes(uuid, date, uuid, boolean)            to authenticated;
grant execute on function public.gastos_parecidos(uuid, uuid, bigint, date, uuid) to authenticated;
grant execute on function public.guardar_gasto(jsonb)                             to authenticated;
grant execute on function public.anular_gasto(uuid, text)                         to authenticated;
