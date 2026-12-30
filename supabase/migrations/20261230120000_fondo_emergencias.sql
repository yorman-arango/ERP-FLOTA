-- 20261230120000_fondo_emergencias.sql
-- El fondo de emergencias: cuánto ha puesto cada bus, qué se pagó con él y cuánto queda.
--
-- * Es uno solo para toda la flota. Ningún saldo se guarda: sale de los recibos, del saldo inicial y de las emergencias.
-- * Aportar no es un gasto (RN-GAS-03); el daño sí. El gasto del bus es lo que puso el fondo más lo que puso el propietario:
--   lo que cubre la empresa no lo pagó el bus.

-- ---------------------------------------------------------------- qué parte se propone sacar del fondo

alter table public.parametro_operativo
  drop constraint parametro_clave_valida,
  add constraint parametro_clave_valida
    check (clave in ('pasaje', 'alistada', 'tolerancia_cuadre', 'dias_gasto_repetido',
                     'dias_aviso_mantenimiento', 'km_aviso_mantenimiento', 'dias_aviso_documento', 'dias_aviso_factura',
                     'porcentaje_fondo')),
  add constraint parametro_porcentaje_valido check (clave <> 'porcentaje_fondo' or valor <= 100);

create or replace function public.fondo_configuracion_inicial(p_org uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.parametro_operativo (organizacion_id, clave, valor, vigente_desde)
  values (p_org, 'porcentaje_fondo', 50, date '2000-01-01');
$$;

revoke all on function public.fondo_configuracion_inicial(uuid) from public, anon, authenticated;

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
  perform public.fondo_configuracion_inicial(new.id);
  return null;
end;
$$;

select public.fondo_configuracion_inicial(o.id) from public.organizacion o;

-- ---------------------------------------------------------------- tablas

-- Lo que cada bus ya había puesto antes de anotarlo en los recibos de esta app.
create table public.fondo_inicial (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references public.organizacion (id) on delete restrict,
  vehiculo_id      uuid not null,
  valor            bigint not null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint fondo_inicial_vehiculo_unico unique (organizacion_id, vehiculo_id),
  constraint fondo_inicial_vehiculo_fk
    foreign key (organizacion_id, vehiculo_id) references public.vehiculo (organizacion_id, id) on delete restrict,
  constraint fondo_inicial_valor_valido check (valor >= 0)
);

create trigger fondo_inicial_updated_at before update on public.fondo_inicial
  for each row execute function public.set_updated_at();
create trigger auditar_fondo_inicial after insert or update or delete on public.fondo_inicial
  for each row execute function public.auditar();

create table public.emergencia (
  id                 uuid primary key default gen_random_uuid(),
  organizacion_id    uuid not null references public.organizacion (id) on delete restrict,
  vehiculo_id        uuid not null,
  fecha              date not null,
  detalle            text not null,
  costo_total        bigint not null,
  valor_fondo        bigint not null,
  valor_propietario  bigint not null default 0,   -- el resto lo cubrió la empresa
  gasto_id           uuid not null,
  anulado_en         timestamptz,
  anulado_por        uuid,
  anulado_motivo     text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),

  constraint emergencia_vehiculo_fk
    foreign key (organizacion_id, vehiculo_id) references public.vehiculo (organizacion_id, id) on delete restrict,
  constraint emergencia_gasto_fk
    foreign key (organizacion_id, gasto_id) references public.gasto (organizacion_id, id) on delete restrict,
  constraint emergencia_gasto_unico unique (gasto_id),
  constraint emergencia_detalle_valido check (length(btrim(detalle)) > 0),
  constraint emergencia_fondo_positivo check (valor_fondo > 0),
  constraint emergencia_partes_validas check (valor_propietario >= 0 and valor_fondo + valor_propietario <= costo_total),
  constraint emergencia_anulacion_completa check ((anulado_en is null) = (nullif(btrim(anulado_motivo), '') is null))
);

create index emergencia_org_fecha_idx on public.emergencia (organizacion_id, fecha) where anulado_en is null;

create trigger emergencia_updated_at before update on public.emergencia
  for each row execute function public.set_updated_at();
create trigger auditar_emergencia after insert or update or delete on public.emergencia
  for each row execute function public.auditar();

-- Las dos se escriben solo por funciones.
alter table public.fondo_inicial enable row level security;
alter table public.emergencia    enable row level security;
revoke all on public.fondo_inicial, public.emergencia from anon, authenticated;
grant select on public.fondo_inicial, public.emergencia to authenticated;
create policy fondo_inicial_select on public.fondo_inicial
  for select to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));
create policy emergencia_select on public.emergencia
  for select to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));

-- ---------------------------------------------------------------- cuánto hay (única fuente)
-- aportado = inicial + aportes de los recibos vigentes. queda = aportado − usado; negativo: ese bus usó plata de los demás.

create or replace function public.fondo_saldos(p_org uuid)
returns table (
  tipo text, vehiculo_id uuid, placa text, movil text, inicial bigint, aportes bigint, aportado bigint, usado bigint, queda bigint
)
language sql
stable
set search_path = ''
as $$
  with r as (
    select x.vehiculo_id, sum(x.fondo) as valor
    from public.registro_diario x
    where x.organizacion_id = p_org and x.anulado_en is null and x.fondo > 0
    group by x.vehiculo_id
  ), e as (
    select x.vehiculo_id, sum(x.valor_fondo) as valor
    from public.emergencia x
    where x.organizacion_id = p_org and x.anulado_en is null
    group by x.vehiculo_id
  ), filas as (
    select v.id, v.placa, v.movil, coalesce(i.valor, 0)::bigint as inicial, coalesce(r.valor, 0)::bigint as aportes, coalesce(e.valor, 0)::bigint as usado
    from public.vehiculo v
    left join public.fondo_inicial i on i.organizacion_id = v.organizacion_id and i.vehiculo_id = v.id
    left join r on r.vehiculo_id = v.id
    left join e on e.vehiculo_id = v.id
    where v.organizacion_id = p_org and public.tiene_rol(p_org, array['propietario', 'administrador']::public.rol_membresia[])
      -- Un bus inactivo sigue contando si alguna vez aportó o usó.
      and (v.activo or coalesce(i.valor, 0) + coalesce(r.valor, 0) + coalesce(e.valor, 0) > 0)
  ), todo as (
    select 1 as orden, 'total' as tipo, null::uuid as id, null::text as placa, null::text as movil,
      sum(f.inicial)::bigint as inicial, sum(f.aportes)::bigint as aportes, sum(f.usado)::bigint as usado
    from filas f having count(*) > 0
    union all
    select 2, 'vehiculo', f.id, f.placa, f.movil, f.inicial, f.aportes, f.usado from filas f
  )
  select t.tipo, t.id, t.placa, t.movil, t.inicial, t.aportes, t.inicial + t.aportes, t.usado, t.inicial + t.aportes - t.usado
  from todo t
  order by t.orden, t.placa;
$$;

create view public.emergencia_detalle
with (security_invoker = true)
as
select
  e.id, e.organizacion_id, e.vehiculo_id, v.placa, v.movil, e.fecha, e.detalle, e.costo_total, e.valor_fondo, e.valor_propietario,
  e.costo_total - e.valor_fondo - e.valor_propietario as valor_empresa,
  e.gasto_id, c.nombre as categoria_nombre, p.nombre as proveedor_nombre
from public.emergencia e
join public.vehiculo v on v.organizacion_id = e.organizacion_id and v.id = e.vehiculo_id
join public.gasto g on g.organizacion_id = e.organizacion_id and g.id = e.gasto_id
join public.categoria_gasto c on c.organizacion_id = g.organizacion_id and c.id = g.categoria_id
left join public.proveedor p on p.organizacion_id = g.organizacion_id and p.id = g.proveedor_id
where e.anulado_en is null;

revoke all on public.emergencia_detalle from anon, authenticated;
grant select on public.emergencia_detalle to authenticated;

-- ---------------------------------------------------------------- escritura

create or replace function public.fijar_fondo_inicial(p_vehiculo uuid, p_valor bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := (select v.organizacion_id from public.vehiculo v where v.id = p_vehiculo);
begin
  if v_org is null or not public.tiene_rol(v_org, array['propietario', 'administrador']::public.rol_membresia[]) then
    raise exception 'fondo_sin_permiso' using errcode = '42501';
  end if;
  insert into public.fondo_inicial (organizacion_id, vehiculo_id, valor) values (v_org, p_vehiculo, p_valor)
  on conflict (organizacion_id, vehiculo_id) do update set valor = excluded.valor;
end;
$$;

-- Registra la emergencia y su gasto en la misma operación. Para corregirla se anula y se registra otra vez.
create or replace function public.registrar_emergencia(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bus    uuid := (p ->> 'vehiculo_id')::uuid;
  v_org    uuid := (select v.organizacion_id from public.vehiculo v where v.id = (p ->> 'vehiculo_id')::uuid);
  v_fondo  bigint := (p ->> 'valor_fondo')::bigint;
  v_propio bigint := coalesce((p ->> 'valor_propietario')::bigint, 0);
  v_gasto  uuid;
  v_id     uuid;
begin
  if v_org is null or not public.tiene_rol(v_org, array['propietario', 'administrador']::public.rol_membresia[]) then
    raise exception 'fondo_sin_permiso' using errcode = '42501';
  end if;
  -- Dos personas a la vez no pueden sacar la misma plata.
  perform pg_advisory_xact_lock(hashtextextended('fondo:' || v_org::text, 0));
  if v_fondo > (select s.queda from public.fondo_saldos(v_org) s where s.tipo = 'total') then
    raise exception 'fondo_insuficiente' using errcode = 'P0001';
  end if;
  -- Pasa por guardar_gasto() para cumplir sus mismas reglas.
  v_gasto := public.guardar_gasto(jsonb_build_object(
    'organizacion_id', v_org, 'vehiculo_id', v_bus, 'categoria_id', p ->> 'categoria_id',
    'proveedor_id', p ->> 'proveedor_id', 'proveedor_nuevo', p ->> 'proveedor_nuevo',
    'valor', v_fondo + v_propio, 'fecha_servicio', p ->> 'fecha', 'fecha_caja', p ->> 'fecha', 'detalle', p ->> 'detalle'));
  insert into public.emergencia (organizacion_id, vehiculo_id, fecha, detalle, costo_total, valor_fondo, valor_propietario, gasto_id)
  values (v_org, v_bus, (p ->> 'fecha')::date, btrim(p ->> 'detalle'), (p ->> 'costo_total')::bigint, v_fondo, v_propio, v_gasto)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.anular_emergencia(p_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_e public.emergencia;
begin
  select * into v_e from public.emergencia e where e.id = p_id for update;
  if not found or not public.tiene_rol(v_e.organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]) then
    raise exception 'fondo_sin_permiso' using errcode = '42501';
  end if;
  if v_e.anulado_en is not null then
    raise exception 'emergencia_anulada' using errcode = 'P0001';
  end if;
  if nullif(btrim(p_motivo), '') is null then
    raise exception 'registro_motivo_requerido' using errcode = 'P0001';
  end if;
  update public.emergencia e set anulado_en = now(), anulado_por = (select auth.uid()), anulado_motivo = btrim(p_motivo) where e.id = p_id;
  perform public.anular_gasto(v_e.gasto_id, p_motivo);
end;
$$;

-- El gasto de una emergencia no se cambia por otro lado: el fondo quedaría con otra cifra.
create or replace function public.gasto_de_emergencia_fijo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.emergencia e where e.gasto_id = old.id and e.anulado_en is null) then
    raise exception 'gasto_de_emergencia' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger gasto_de_emergencia_fijo before update on public.gasto
  for each row when (
    old.vehiculo_id is distinct from new.vehiculo_id or old.valor is distinct from new.valor
    or old.fecha_servicio is distinct from new.fecha_servicio or old.fecha_caja is distinct from new.fecha_caja
    or old.anulado_en is distinct from new.anulado_en)
  execute function public.gasto_de_emergencia_fijo();

revoke all on function public.gasto_de_emergencia_fijo()          from public, anon, authenticated;
revoke all on function public.fondo_saldos(uuid)                  from public, anon;
revoke all on function public.fijar_fondo_inicial(uuid, bigint)   from public, anon;
revoke all on function public.registrar_emergencia(jsonb)         from public, anon;
revoke all on function public.anular_emergencia(uuid, text)       from public, anon;
grant execute on function public.fondo_saldos(uuid)                to authenticated;
grant execute on function public.fijar_fondo_inicial(uuid, bigint) to authenticated;
grant execute on function public.registrar_emergencia(jsonb)       to authenticated;
grant execute on function public.anular_emergencia(uuid, text)     to authenticated;
