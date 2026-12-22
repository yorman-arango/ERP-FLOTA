-- 20261222120000_registro_diario.sql
-- Módulo 2, etapa B: el recibo diario de cada bus, sus conceptos y el combustible.
--
-- * Lo que dice el recibo (total y neto) se guarda tal cual. Lo que calcula el sistema NO se guarda.
-- * Todo el cálculo vive en cuadre_registro(): lo usan la vista previa, la consulta y los totales del mes.
-- * Solo se escribe por guardar_registro_diario(), aceptar_diferencia() y anular_registro_diario(),
--   para que un recibo y sus partes se guarden completos o no se guarden.

-- ---------------------------------------------------------------- mes de una fecha (RN-TIE-02)

create or replace function public.mes_de(p_fecha date)
returns date
language sql
immutable
set search_path = ''
as $$
  select date_trunc('month', p_fecha::timestamp)::date;
$$;

-- ---------------------------------------------------------------- registro diario

create table public.registro_diario (
  id                  uuid primary key default gen_random_uuid(),
  organizacion_id     uuid not null references public.organizacion (id) on delete restrict,
  vehiculo_id         uuid not null,
  fecha_servicio      date not null,
  estado_dia          text not null,
  conductor_id        uuid,
  pasajeros           integer,
  viajes              integer,
  total_recibo        bigint,          -- lo que dice el recibo
  neto_recibo         bigint,          -- lo que dice el recibo (puede ser negativo si los gastos superan lo recogido)
  origen              text not null default 'recibo',
  -- Confirma que ese día no se tanqueó: sin esto, un día trabajado sin ACPM se avisa como incompleto.
  sin_tanqueo         boolean not null default false,
  observaciones       text,
  diferencia_aceptada_en      timestamptz,
  diferencia_aceptada_por     uuid,
  diferencia_aceptada_motivo  text,
  anulado_en          timestamptz,
  anulado_por         uuid,
  anulado_motivo      text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),

  constraint registro_diario_org_id_unico unique (organizacion_id, id),
  constraint registro_diario_vehiculo_fk
    foreign key (organizacion_id, vehiculo_id) references public.vehiculo (organizacion_id, id) on delete restrict,
  constraint registro_diario_conductor_fk
    foreign key (organizacion_id, conductor_id) references public.conductor (organizacion_id, id) on delete restrict,
  constraint registro_diario_estado_valido check (estado_dia in ('trabajo', 'no_trabajo')),
  constraint registro_diario_origen_valido check (origen in ('recibo', 'base44')),
  constraint registro_diario_valores_validos
    check (pasajeros >= 0 and viajes >= 0 and total_recibo >= 0),
  constraint registro_diario_trabajo_completo
    check (estado_dia <> 'trabajo'
           or num_nulls(conductor_id, pasajeros, viajes, total_recibo, neto_recibo) = 0),
  -- RN-OPE-12: un día sin trabajar no lleva nada.
  constraint registro_diario_no_trabajo_vacio
    check (estado_dia <> 'no_trabajo'
           or (num_nonnulls(conductor_id, pasajeros, viajes, total_recibo, neto_recibo) = 0 and not sin_tanqueo)),
  constraint registro_diario_aceptacion_completa
    check ((diferencia_aceptada_en is null) = (nullif(btrim(diferencia_aceptada_motivo), '') is null)),
  constraint registro_diario_anulacion_completa
    check ((anulado_en is null) = (nullif(btrim(anulado_motivo), '') is null))
);

-- RN-OPE-01: un recibo por bus y día (los anulados no cuentan).
create unique index registro_diario_unico
  on public.registro_diario (vehiculo_id, fecha_servicio) where anulado_en is null;

-- ---------------------------------------------------------------- conceptos del recibo
-- Se pagan con el producido del día: su fecha_caja es la fecha_servicio del recibo.

create table public.registro_diario_linea (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null,
  registro_id      uuid not null,
  concepto_id      uuid not null,
  sentido          text not null,
  valor            bigint not null,
  detalle          text,
  anulado_en       timestamptz,
  anulado_por      uuid,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint registro_linea_org_id_unico unique (organizacion_id, id),
  constraint registro_linea_registro_fk
    foreign key (organizacion_id, registro_id) references public.registro_diario (organizacion_id, id) on delete restrict,
  constraint registro_linea_concepto_fk
    foreign key (organizacion_id, concepto_id) references public.concepto (organizacion_id, id) on delete restrict,
  constraint registro_linea_sentido_valido check (sentido in ('descuento', 'adicion')),
  constraint registro_linea_valor_positivo check (valor > 0)
);

create index registro_linea_registro_idx on public.registro_diario_linea (registro_id) where anulado_en is null;

-- ---------------------------------------------------------------- combustible
-- Un tanqueo por fila (RN-COM-01). Pertenece a un bus y un día, no al recibo: más adelante llegarán
-- también tanqueos importados. "otro_medio" es todo lo que no sale del producido (por ejemplo, el chip).

create table public.carga_combustible (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references public.organizacion (id) on delete restrict,
  vehiculo_id      uuid not null,
  fecha_servicio   date not null,
  fecha_caja       date not null,
  valor            bigint not null,
  galones          numeric(8, 3),
  km               integer,
  pagado_con       text not null,
  anulado_en       timestamptz,
  anulado_por      uuid,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint carga_org_id_unico unique (organizacion_id, id),
  constraint carga_vehiculo_fk
    foreign key (organizacion_id, vehiculo_id) references public.vehiculo (organizacion_id, id) on delete restrict,
  constraint carga_valores_validos check (valor > 0 and galones > 0 and km >= 0),
  constraint carga_pagado_con_valido check (pagado_con in ('producido', 'otro_medio')),
  constraint carga_producido_mismo_dia check (pagado_con <> 'producido' or fecha_caja = fecha_servicio)
);

create index carga_vehiculo_fecha_idx on public.carga_combustible (vehiculo_id, fecha_servicio) where anulado_en is null;

-- ---------------------------------------------------------------- triggers comunes

create trigger registro_diario_updated_at before update on public.registro_diario
  for each row execute function public.set_updated_at();
create trigger registro_diario_linea_updated_at before update on public.registro_diario_linea
  for each row execute function public.set_updated_at();
create trigger carga_combustible_updated_at before update on public.carga_combustible
  for each row execute function public.set_updated_at();

create trigger auditar_registro_diario after insert or update or delete on public.registro_diario
  for each row execute function public.auditar();
create trigger auditar_registro_diario_linea after insert or update or delete on public.registro_diario_linea
  for each row execute function public.auditar();
create trigger auditar_carga_combustible after insert or update or delete on public.carga_combustible
  for each row execute function public.auditar();

-- ---------------------------------------------------------------- RLS: leer; escribir solo por las funciones

alter table public.registro_diario       enable row level security;
alter table public.registro_diario_linea enable row level security;
alter table public.carga_combustible     enable row level security;

revoke all on public.registro_diario, public.registro_diario_linea, public.carga_combustible from anon, authenticated;
grant select on public.registro_diario, public.registro_diario_linea, public.carga_combustible to authenticated;

create policy registro_diario_select on public.registro_diario
  for select to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));
create policy registro_diario_linea_select on public.registro_diario_linea
  for select to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));
create policy carga_combustible_select on public.carga_combustible
  for select to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));

-- ---------------------------------------------------------------- el cálculo (uno solo, RN-LIQ-01)
-- Un dato que no se puede comprobar (bus sin empresa, conductor sin valor por viaje) queda en null
-- y no impide que el recibo cuadre.

create or replace function public.cuadre_registro(
  p_org uuid, p_vehiculo uuid, p_fecha date, p_conductor uuid,
  p_pasajeros bigint, p_viajes bigint, p_total bigint, p_neto bigint,
  p_descuentos bigint, p_adiciones bigint, p_sueldo bigint,
  p_acpm_producido bigint, p_acpm_otro bigint, p_sin_tanqueo boolean
)
returns table (
  neto_calculado    bigint,
  diferencia_neto   bigint,   -- positiva: falta plata por explicar; negativa: sobra
  total_esperado    bigint,
  diferencia_total  bigint,
  sueldo_esperado   bigint,
  diferencia_sueldo bigint,
  neto_cuadra       boolean,
  total_cuadra      boolean,
  sueldo_cuadra     boolean,
  cuadra            boolean,
  falta_acpm        boolean
)
language sql
stable
set search_path = ''
as $$
  with valores as (
    select
      p_total - p_descuentos + p_adiciones - p_acpm_producido as neto_calc,
      p_pasajeros * public.parametro_vigente(
        p_org, public.transportadora_vigente(p_vehiculo, p_fecha), 'pasaje', p_fecha) as total_esp,
      p_viajes * (
        select a.valor_por_viaje
        from public.asignacion a
        where a.vehiculo_id = p_vehiculo
          and a.conductor_id = p_conductor
          and a.fecha_inicio <= p_fecha
          and (a.fecha_fin is null or a.fecha_fin >= p_fecha)
        order by a.rol
        limit 1) as sueldo_esp,
      coalesce(public.parametro_vigente(p_org, null, 'tolerancia_cuadre', p_fecha), 0) as tolerancia
  ), comprobado as (
    select v.*,
      abs(v.neto_calc - p_neto) <= v.tolerancia  as neto_ok,
      abs(v.total_esp - p_total) <= v.tolerancia as total_ok,
      v.sueldo_esp = p_sueldo                    as sueldo_ok
    from valores v
  )
  select
    c.neto_calc, c.neto_calc - p_neto,
    c.total_esp, c.total_esp - p_total,
    c.sueldo_esp, c.sueldo_esp - p_sueldo,
    c.neto_ok, c.total_ok, c.sueldo_ok,
    coalesce(c.neto_ok, false) and coalesce(c.total_ok, true) and coalesce(c.sueldo_ok, true),
    p_acpm_producido + p_acpm_otro = 0 and not p_sin_tanqueo
  from comprobado c;
$$;

-- ---------------------------------------------------------------- consulta de recibos (sin anulados)

create view public.registro_diario_detalle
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
  r.estado_dia = 'trabajo' and q.falta_acpm as falta_acpm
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

revoke all on public.registro_diario_detalle from anon, authenticated;
grant select on public.registro_diario_detalle to authenticated;

-- ---------------------------------------------------------------- vista previa mientras se digita (no guarda nada)

create or replace function public.calcular_registro_diario(p jsonb)
returns table (
  neto_calculado bigint, diferencia_neto bigint, total_esperado bigint, diferencia_total bigint,
  sueldo_esperado bigint, diferencia_sueldo bigint, neto_cuadra boolean, total_cuadra boolean,
  sueldo_cuadra boolean, cuadra boolean, falta_acpm boolean
)
language sql
stable
set search_path = ''
as $$
  select q.*
  from public.vehiculo v
  cross join lateral (
    select
      coalesce(sum((x ->> 'valor')::bigint) filter (where x ->> 'sentido' = 'descuento'), 0)::bigint as descuentos,
      coalesce(sum((x ->> 'valor')::bigint) filter (where x ->> 'sentido' = 'adicion'), 0)::bigint   as adiciones,
      coalesce(sum((x ->> 'valor')::bigint) filter (where k.codigo = 'sueldo'), 0)::bigint           as sueldo
    from jsonb_array_elements(coalesce(p -> 'lineas', '[]')) x
    left join public.concepto k on k.organizacion_id = v.organizacion_id and k.id = (x ->> 'concepto_id')::uuid
  ) l
  cross join lateral (
    select
      coalesce(sum((x ->> 'valor')::bigint) filter (where x ->> 'pagado_con' = 'producido'), 0)::bigint  as producido,
      coalesce(sum((x ->> 'valor')::bigint) filter (where x ->> 'pagado_con' = 'otro_medio'), 0)::bigint as otro
    from jsonb_array_elements(coalesce(p -> 'cargas', '[]')) x
  ) g
  cross join lateral public.cuadre_registro(
    v.organizacion_id, v.id, (p ->> 'fecha_servicio')::date, (p ->> 'conductor_id')::uuid,
    (p ->> 'pasajeros')::bigint, (p ->> 'viajes')::bigint, (p ->> 'total_recibo')::bigint, (p ->> 'neto_recibo')::bigint,
    l.descuentos, l.adiciones, l.sueldo, g.producido, g.otro, coalesce((p ->> 'sin_tanqueo')::boolean, false)) q
  where v.id = (p ->> 'vehiculo_id')::uuid;
$$;

-- ---------------------------------------------------------------- escritura
-- SECURITY DEFINER: las tablas no admiten escritura directa. Cada función comprueba el rol antes de hacer nada.

-- Devuelve la organización del registro si el usuario puede administrarla; si no, rechaza (exista o no).
create or replace function public.registro_para_escribir(p_id uuid)
returns public.registro_diario
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reg public.registro_diario;
begin
  select * into v_reg from public.registro_diario r where r.id = p_id for update;
  if not found or not public.tiene_rol(v_reg.organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]) then
    raise exception 'registro_no_encontrado' using errcode = '42501';
  end if;
  if v_reg.anulado_en is not null then
    raise exception 'registro_anulado' using errcode = 'P0001';
  end if;
  return v_reg;
end;
$$;

-- Crea o corrige un recibo completo. En una corrección, las líneas y tanqueos que traen id se actualizan,
-- los nuevos se agregan y los que faltan se anulan (RN-DAT-08: nada se borra).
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
       total_recibo, neto_recibo, origen, sin_tanqueo, observaciones)
    values
      (v_org, v_vehiculo, v_fecha, v_estado, (p ->> 'conductor_id')::uuid, (p ->> 'pasajeros')::integer,
       (p ->> 'viajes')::integer, (p ->> 'total_recibo')::bigint, (p ->> 'neto_recibo')::bigint,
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

create or replace function public.aceptar_diferencia(p_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reg public.registro_diario := public.registro_para_escribir(p_id);
begin
  if nullif(btrim(p_motivo), '') is null then
    raise exception 'registro_motivo_requerido' using errcode = 'P0001';
  end if;
  if (select d.estado from public.registro_diario_detalle d where d.id = v_reg.id) <> 'por_revisar' then
    raise exception 'registro_sin_diferencia' using errcode = 'P0001';
  end if;
  update public.registro_diario r set
    diferencia_aceptada_en = now(), diferencia_aceptada_por = (select auth.uid()), diferencia_aceptada_motivo = btrim(p_motivo)
  where r.id = v_reg.id;
end;
$$;

create or replace function public.anular_registro_diario(p_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reg     public.registro_diario := public.registro_para_escribir(p_id);
  v_usuario uuid := (select auth.uid());
begin
  if nullif(btrim(p_motivo), '') is null then
    raise exception 'registro_motivo_requerido' using errcode = 'P0001';
  end if;
  update public.registro_diario_linea l set anulado_en = now(), anulado_por = v_usuario
  where l.registro_id = v_reg.id and l.anulado_en is null;
  update public.carga_combustible g set anulado_en = now(), anulado_por = v_usuario
  where g.vehiculo_id = v_reg.vehiculo_id and g.fecha_servicio = v_reg.fecha_servicio and g.anulado_en is null;
  update public.registro_diario r set anulado_en = now(), anulado_por = v_usuario, anulado_motivo = btrim(p_motivo)
  where r.id = v_reg.id;
end;
$$;

-- ---------------------------------------------------------------- el mes de un bus

-- Un renglón por día del calendario. "sin_dato" (falta el registro) no es lo mismo que "no_trabajo" (RN-OPE-13).
create or replace function public.mes_operacion(p_vehiculo uuid, p_mes date)
returns table (
  fecha date, estado text, registro_id uuid, conductor_nombre text, pasajeros integer, viajes integer,
  total_recibo bigint, neto_recibo bigint, diferencia_neto bigint, falta_acpm boolean
)
language sql
stable
set search_path = ''
as $$
  select
    dia.fecha,
    coalesce(d.estado, case when dia.fecha > public.hoy(v.organizacion_id) then 'futuro' else 'sin_dato' end),
    d.id, d.conductor_nombre, d.pasajeros, d.viajes, d.total_recibo, d.neto_recibo, d.diferencia_neto,
    coalesce(d.falta_acpm, false)
  from public.vehiculo v
  cross join lateral (
    select g::date as fecha
    from generate_series(public.mes_de(p_mes)::timestamp,
                         public.mes_de(p_mes)::timestamp + interval '1 month' - interval '1 day', interval '1 day') g
  ) dia
  left join public.registro_diario_detalle d on d.vehiculo_id = v.id and d.fecha_servicio = dia.fecha
  where v.id = p_vehiculo
  order by dia.fecha;
$$;

-- Totales del mes. Es provisional mientras haya días sin dato, por revisar, sin ACPM o por venir.
create or replace function public.resumen_mes_operacion(p_vehiculo uuid, p_mes date)
returns table (
  dias_trabajados integer, dias_no_trabajados integer, dias_sin_dato integer, dias_por_revisar integer,
  dias_sin_acpm integer, pasajeros bigint, viajes bigint, total_recibo bigint, sueldo bigint,
  otros_descuentos bigint, adiciones bigint, acpm_producido bigint, acpm_otro bigint,
  neto_calculado bigint, neto_recibo bigint, provisional boolean
)
language sql
stable
set search_path = ''
as $$
  with dias as (
    select
      count(*) filter (where m.estado in ('cuadra', 'aceptado', 'por_revisar'))::integer as trabajados,
      count(*) filter (where m.estado = 'no_trabajo')::integer  as no_trabajados,
      count(*) filter (where m.estado = 'sin_dato')::integer    as sin_dato,
      count(*) filter (where m.estado = 'por_revisar')::integer as por_revisar,
      count(*) filter (where m.falta_acpm)::integer             as sin_acpm,
      count(*) filter (where m.estado = 'futuro')::integer      as futuros,
      count(*)::integer                                         as total
    from public.mes_operacion(p_vehiculo, p_mes) m
  ), sumas as (
    select
      coalesce(sum(d.pasajeros), 0)::bigint      as pasajeros,
      coalesce(sum(d.viajes), 0)::bigint         as viajes,
      coalesce(sum(d.total_recibo), 0)::bigint   as total_recibo,
      coalesce(sum(d.sueldo), 0)::bigint         as sueldo,
      coalesce(sum(d.descuentos), 0)::bigint     as descuentos,
      coalesce(sum(d.adiciones), 0)::bigint      as adiciones,
      coalesce(sum(d.acpm_producido), 0)::bigint as acpm_producido,
      coalesce(sum(d.acpm_otro), 0)::bigint      as acpm_otro,
      coalesce(sum(d.neto_calculado), 0)::bigint as neto_calculado,
      coalesce(sum(d.neto_recibo), 0)::bigint    as neto_recibo
    from public.registro_diario_detalle d
    where d.vehiculo_id = p_vehiculo and public.mes_de(d.fecha_servicio) = public.mes_de(p_mes)
  )
  select
    dias.trabajados, dias.no_trabajados, dias.sin_dato, dias.por_revisar, dias.sin_acpm,
    s.pasajeros, s.viajes, s.total_recibo, s.sueldo, s.descuentos - s.sueldo, s.adiciones,
    s.acpm_producido, s.acpm_otro, s.neto_calculado, s.neto_recibo,
    dias.sin_dato + dias.por_revisar + dias.sin_acpm + dias.futuros > 0
  from dias cross join sumas s
  where dias.total > 0;
$$;

-- ---------------------------------------------------------------- permisos de las funciones

revoke all on function public.mes_de(date) from public, anon;
revoke all on function public.cuadre_registro(uuid, uuid, date, uuid, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, boolean) from public, anon;
revoke all on function public.calcular_registro_diario(jsonb)       from public, anon;
revoke all on function public.registro_para_escribir(uuid)          from public, anon, authenticated;
revoke all on function public.guardar_registro_diario(jsonb)        from public, anon;
revoke all on function public.aceptar_diferencia(uuid, text)        from public, anon;
revoke all on function public.anular_registro_diario(uuid, text)    from public, anon;
revoke all on function public.mes_operacion(uuid, date)             from public, anon;
revoke all on function public.resumen_mes_operacion(uuid, date)     from public, anon;

grant execute on function public.mes_de(date) to authenticated;
grant execute on function public.cuadre_registro(uuid, uuid, date, uuid, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, boolean) to authenticated;
grant execute on function public.calcular_registro_diario(jsonb)    to authenticated;
grant execute on function public.guardar_registro_diario(jsonb)     to authenticated;
grant execute on function public.aceptar_diferencia(uuid, text)     to authenticated;
grant execute on function public.anular_registro_diario(uuid, text) to authenticated;
grant execute on function public.mes_operacion(uuid, date)          to authenticated;
grant execute on function public.resumen_mes_operacion(uuid, date)  to authenticated;
