-- 20261222180000_recolecciones.sql
-- Módulo 2, etapa D: lo que el propietario recoge de cada bus y cuánto queda por recoger.
--
-- * El saldo NO se guarda: sale de la vista saldo_por_recoger.
-- * Cada bus tiene un punto de partida (fecha y saldo). Sin él no hay saldo: contar desde el primer recibo
--   mostraría como pendiente plata que ya se recogió.
-- * No se registra quién guarda ni quién recoge el neto (decisión del 2026-12-22, P-20).

-- ---------------------------------------------------------------- punto de partida

create table public.recoleccion_inicio (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references public.organizacion (id) on delete restrict,
  vehiculo_id      uuid not null,
  desde            date not null,     -- se cuentan los recibos y las recogidas desde este día, incluido
  saldo            bigint not null,   -- lo que había por recoger al empezar ese día
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint recoleccion_inicio_unico unique (organizacion_id, vehiculo_id),
  constraint recoleccion_inicio_vehiculo_fk
    foreign key (organizacion_id, vehiculo_id) references public.vehiculo (organizacion_id, id) on delete restrict,
  constraint recoleccion_inicio_saldo_valido check (saldo >= 0)
);

-- ---------------------------------------------------------------- recogidas
-- No se editan: si una quedó mal, se anula y se registra otra (RN-DAT-08).

create table public.recoleccion (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references public.organizacion (id) on delete restrict,
  vehiculo_id      uuid not null,
  fecha_caja       date not null,
  valor            bigint not null,
  observaciones    text,
  anulado_en       timestamptz,
  anulado_por      uuid,
  anulado_motivo   text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint recoleccion_org_id_unico unique (organizacion_id, id),
  constraint recoleccion_vehiculo_fk
    foreign key (organizacion_id, vehiculo_id) references public.vehiculo (organizacion_id, id) on delete restrict,
  constraint recoleccion_valor_positivo check (valor > 0),
  constraint recoleccion_anulacion_completa
    check ((anulado_en is null) = (nullif(btrim(anulado_motivo), '') is null))
);

create index recoleccion_vehiculo_fecha_idx on public.recoleccion (vehiculo_id, fecha_caja) where anulado_en is null;

-- ---------------------------------------------------------------- triggers comunes

create trigger recoleccion_inicio_updated_at before update on public.recoleccion_inicio
  for each row execute function public.set_updated_at();
create trigger recoleccion_updated_at before update on public.recoleccion
  for each row execute function public.set_updated_at();
create trigger auditar_recoleccion_inicio after insert or update or delete on public.recoleccion_inicio
  for each row execute function public.auditar();
create trigger auditar_recoleccion after insert or update or delete on public.recoleccion
  for each row execute function public.auditar();

-- ---------------------------------------------------------------- RLS: leer; escribir solo por las funciones

alter table public.recoleccion_inicio enable row level security;
alter table public.recoleccion        enable row level security;

revoke all on public.recoleccion_inicio, public.recoleccion from anon, authenticated;
grant select on public.recoleccion_inicio, public.recoleccion to authenticated;

create policy recoleccion_inicio_select on public.recoleccion_inicio
  for select to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));
create policy recoleccion_select on public.recoleccion
  for select to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));

-- ---------------------------------------------------------------- saldo por recoger (una fila por bus)
-- Se usa el neto que dice el recibo: es la plata que se entregó. Sin punto de partida, el saldo es null.

create view public.saldo_por_recoger
with (security_invoker = true)
as
select
  v.id as vehiculo_id, v.organizacion_id, v.placa, v.movil, v.activo,
  i.desde,
  i.saldo as saldo_inicial,
  n.netos,
  c.recogido,
  i.saldo + n.netos - c.recogido as saldo,
  c.ultima_recogida,
  -- Avisos: con recibos sin digitar o por revisar, el saldo puede cambiar.
  -- El día de hoy no cuenta como faltante: su recibo todavía puede no haber llegado.
  greatest(public.hoy(v.organizacion_id) - i.desde, 0) - n.dias_antes_de_hoy as dias_sin_dato,
  n.dias_por_revisar
from public.vehiculo v
left join public.recoleccion_inicio i on i.organizacion_id = v.organizacion_id and i.vehiculo_id = v.id
cross join lateral (
  select
    coalesce(sum(d.neto_recibo), 0)::bigint as netos,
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

revoke all on public.saldo_por_recoger from anon, authenticated;
grant select on public.saldo_por_recoger to authenticated;

-- ---------------------------------------------------------------- escritura
-- SECURITY DEFINER: las tablas no admiten escritura directa. Cada función comprueba el rol primero.

create or replace function public.fijar_inicio_recoleccion(p_vehiculo uuid, p_desde date, p_saldo bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select v.organizacion_id into v_org from public.vehiculo v where v.id = p_vehiculo;
  if v_org is null or not public.tiene_rol(v_org, array['propietario', 'administrador']::public.rol_membresia[]) then
    raise exception 'vehiculo_no_encontrado' using errcode = '42501';
  end if;
  if p_desde > public.hoy(v_org) then
    raise exception 'recoleccion_fecha_futura' using errcode = 'P0001';
  end if;
  insert into public.recoleccion_inicio (organizacion_id, vehiculo_id, desde, saldo)
  values (v_org, p_vehiculo, p_desde, p_saldo)
  on conflict (organizacion_id, vehiculo_id) do update set desde = excluded.desde, saldo = excluded.saldo;
end;
$$;

create or replace function public.registrar_recoleccion(p_vehiculo uuid, p_fecha date, p_valor bigint, p_observaciones text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org   uuid;
  v_desde date;
  v_id    uuid;
begin
  select v.organizacion_id into v_org from public.vehiculo v where v.id = p_vehiculo;
  if v_org is null or not public.tiene_rol(v_org, array['propietario', 'administrador']::public.rol_membresia[]) then
    raise exception 'vehiculo_no_encontrado' using errcode = '42501';
  end if;
  if p_fecha > public.hoy(v_org) then
    raise exception 'recoleccion_fecha_futura' using errcode = 'P0001';
  end if;
  select i.desde into v_desde from public.recoleccion_inicio i where i.vehiculo_id = p_vehiculo;
  if v_desde is null then
    raise exception 'recoleccion_sin_inicio' using errcode = 'P0001';
  end if;
  -- Una recogida anterior no cambiaría el saldo: se rechaza en vez de ignorarla en silencio.
  if p_fecha < v_desde then
    raise exception 'recoleccion_antes_del_inicio' using errcode = 'P0001';
  end if;
  insert into public.recoleccion (organizacion_id, vehiculo_id, fecha_caja, valor, observaciones)
  values (v_org, p_vehiculo, p_fecha, p_valor, nullif(btrim(p_observaciones), ''))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.anular_recoleccion(p_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rec public.recoleccion;
begin
  select * into v_rec from public.recoleccion r where r.id = p_id for update;
  if not found or not public.tiene_rol(v_rec.organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]) then
    raise exception 'recoleccion_no_encontrada' using errcode = '42501';
  end if;
  if v_rec.anulado_en is not null then
    raise exception 'recoleccion_anulada' using errcode = 'P0001';
  end if;
  if nullif(btrim(p_motivo), '') is null then
    raise exception 'registro_motivo_requerido' using errcode = 'P0001';
  end if;
  update public.recoleccion r set
    anulado_en = now(), anulado_por = (select auth.uid()), anulado_motivo = btrim(p_motivo)
  where r.id = p_id;
end;
$$;

revoke all on function public.fijar_inicio_recoleccion(uuid, date, bigint)      from public, anon;
revoke all on function public.registrar_recoleccion(uuid, date, bigint, text)   from public, anon;
revoke all on function public.anular_recoleccion(uuid, text)                    from public, anon;
grant execute on function public.fijar_inicio_recoleccion(uuid, date, bigint)    to authenticated;
grant execute on function public.registrar_recoleccion(uuid, date, bigint, text) to authenticated;
grant execute on function public.anular_recoleccion(uuid, text)                  to authenticated;
