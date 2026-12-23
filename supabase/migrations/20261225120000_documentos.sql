-- 20261225120000_documentos.sql
-- Módulo 4, etapa A: documentos de buses y conductores, con vencimiento.
--
-- * Una fila por versión: renovar agrega un documento, no cambia el anterior (RN-ALE-09).
-- * Estado y días restantes se calculan (RN-ALE-07).
-- * Un documento obligatorio sin registrar aparece como 'falta' (RN-ALE-10).

-- ---------------------------------------------------------------- tipo de documento

create table public.tipo_documento (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references public.organizacion (id) on delete restrict,
  nombre           text not null,
  aplica_a         text not null,
  obligatorio      boolean not null default true,
  activo           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint tipo_documento_org_id_unico unique (organizacion_id, id),
  constraint tipo_documento_aplica_valido check (aplica_a in ('vehiculo', 'conductor')),
  constraint tipo_documento_nombre_valido check (length(btrim(nombre)) > 0 and nombre = btrim(nombre))
);

create unique index tipo_documento_nombre_unico on public.tipo_documento (organizacion_id, aplica_a, lower(nombre));

create trigger tipo_documento_updated_at before update on public.tipo_documento
  for each row execute function public.set_updated_at();
create trigger auditar_tipo_documento after insert or update or delete on public.tipo_documento
  for each row execute function public.auditar();

-- ---------------------------------------------------------------- documento

create table public.documento (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references public.organizacion (id) on delete restrict,
  tipo_id          uuid not null,
  vehiculo_id      uuid,
  conductor_id     uuid,
  numero           text,
  expedido_por     text,
  desde            date,
  vence            date not null,     -- último día en que sirve
  anulado_en       timestamptz,
  anulado_por      uuid,
  anulado_motivo   text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint documento_tipo_fk
    foreign key (organizacion_id, tipo_id) references public.tipo_documento (organizacion_id, id) on delete restrict,
  constraint documento_vehiculo_fk
    foreign key (organizacion_id, vehiculo_id) references public.vehiculo (organizacion_id, id) on delete restrict,
  constraint documento_conductor_fk
    foreign key (organizacion_id, conductor_id) references public.conductor (organizacion_id, id) on delete restrict,
  constraint documento_de_uno_solo check (num_nonnulls(vehiculo_id, conductor_id) = 1),
  constraint documento_fechas_validas check (vence >= desde),
  constraint documento_anulacion_completa
    check ((anulado_en is null) = (nullif(btrim(anulado_motivo), '') is null))
);

-- La misma versión no se registra dos veces.
create unique index documento_version_unica on public.documento (tipo_id, coalesce(vehiculo_id, conductor_id), vence)
  where anulado_en is null;

create trigger documento_updated_at before update on public.documento
  for each row execute function public.set_updated_at();
create trigger auditar_documento after insert or update or delete on public.documento
  for each row execute function public.auditar();

-- ---------------------------------------------------------------- valores iniciales

-- Desde cuántos días antes un documento se muestra «por vencer». Es de toda la organización.
alter table public.parametro_operativo
  drop constraint parametro_clave_valida,
  add constraint parametro_clave_valida
    check (clave in ('pasaje', 'alistada', 'tolerancia_cuadre', 'dias_gasto_repetido',
                     'dias_aviso_mantenimiento', 'km_aviso_mantenimiento', 'dias_aviso_documento'));

create or replace function public.documentos_inicial(p_org uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.tipo_documento (organizacion_id, nombre, aplica_a) values
    (p_org, 'SOAT', 'vehiculo'),
    (p_org, 'Revisión técnico-mecánica', 'vehiculo'),
    (p_org, 'Tarjeta de operación', 'vehiculo'),
    (p_org, 'Póliza de responsabilidad civil contractual', 'vehiculo'),
    (p_org, 'Póliza de responsabilidad civil extracontractual', 'vehiculo'),
    (p_org, 'Licencia de conducción', 'conductor');
  insert into public.parametro_operativo (organizacion_id, clave, valor, vigente_desde)
  values (p_org, 'dias_aviso_documento', 30, date '2000-01-01');
$$;

revoke all on function public.documentos_inicial(uuid) from public, anon, authenticated;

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
  return null;
end;
$$;

select public.documentos_inicial(o.id) from public.organizacion o;

-- ---------------------------------------------------------------- RLS

alter table public.tipo_documento enable row level security;
alter table public.documento      enable row level security;

revoke all on public.tipo_documento, public.documento from anon, authenticated;
grant select on public.tipo_documento, public.documento to authenticated;
-- Los tipos se inactivan, no se borran. A quién aplica no cambia: ya puede tener documentos.
grant insert (organizacion_id, nombre, aplica_a, obligatorio) on public.tipo_documento to authenticated;
grant update (nombre, obligatorio, activo) on public.tipo_documento to authenticated;

create policy tipo_documento_todo on public.tipo_documento
  for all to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]))
  with check (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));
create policy documento_select on public.documento
  for select to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));

-- ---------------------------------------------------------------- consulta
-- Una fila por bus o conductor activo y tipo activo: la versión que vence más tarde.
-- Si no hay ninguna, sale solo cuando el tipo es obligatorio, con documento_id null y estado 'falta'.

create view public.documento_vigente
with (security_invoker = true)
as
select
  t.organizacion_id, t.id as tipo_id, t.nombre as tipo_nombre, t.aplica_a, t.obligatorio,
  s.vehiculo_id, s.conductor_id, s.nombre as titular,
  d.id as documento_id, d.numero, d.expedido_por, d.desde, d.vence, d.vence - h.hoy as dias_restantes,
  case
    when d.id is null then 'falta'
    when d.vence < h.hoy then 'vencido'
    when d.vence - h.hoy <= public.parametro_vigente(t.organizacion_id, null, 'dias_aviso_documento', h.hoy) then 'por_vencer'
    else 'al_dia'
  end as estado
from public.tipo_documento t
join (
  select v.organizacion_id, 'vehiculo' as clase, v.id as vehiculo_id, null::uuid as conductor_id, v.placa as nombre
  from public.vehiculo v where v.activo
  union all
  select c.organizacion_id, 'conductor', null, c.id, c.nombre
  from public.conductor c where c.activo
) s on s.organizacion_id = t.organizacion_id and s.clase = t.aplica_a
cross join lateral (select public.hoy(t.organizacion_id) as hoy) h
left join lateral (
  select x.*
  from public.documento x
  where x.organizacion_id = t.organizacion_id and x.tipo_id = t.id and x.anulado_en is null
    and (x.vehiculo_id = s.vehiculo_id or x.conductor_id = s.conductor_id)
  order by x.vence desc
  limit 1
) d on true
where t.activo and (d.id is not null or t.obligatorio);

revoke all on public.documento_vigente from anon, authenticated;
grant select on public.documento_vigente to authenticated;

-- ---------------------------------------------------------------- escritura

-- Sin id registra una versión; con id corrige sus datos (el tipo y el titular no cambian: se anula y se registra otro).
create or replace function public.guardar_documento(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id        uuid := (p ->> 'id')::uuid;
  v_org       uuid := (p ->> 'organizacion_id')::uuid;
  v_vehiculo  uuid := (p ->> 'vehiculo_id')::uuid;
  v_tipo      public.tipo_documento;
  v_antes     public.documento;
begin
  if v_org is null or not public.tiene_rol(v_org, array['propietario', 'administrador']::public.rol_membresia[]) then
    raise exception 'documento_sin_permiso' using errcode = '42501';
  end if;

  if v_id is not null then
    select * into v_antes from public.documento d where d.id = v_id and d.organizacion_id = v_org for update;
    if not found then
      raise exception 'documento_no_encontrado' using errcode = '42501';
    end if;
    if v_antes.anulado_en is not null then
      raise exception 'documento_anulado' using errcode = 'P0001';
    end if;
    update public.documento d set
      numero = nullif(btrim(p ->> 'numero'), ''), expedido_por = nullif(btrim(p ->> 'expedido_por'), ''),
      desde = (p ->> 'desde')::date, vence = (p ->> 'vence')::date
    where d.id = v_id;
    return v_id;
  end if;

  select * into v_tipo from public.tipo_documento t where t.organizacion_id = v_org and t.id = (p ->> 'tipo_id')::uuid;
  if v_tipo.aplica_a <> (case when v_vehiculo is not null then 'vehiculo' else 'conductor' end) then
    raise exception 'documento_tipo_no_aplica' using errcode = 'P0001';
  end if;
  if not v_tipo.activo then
    raise exception 'documento_tipo_inactivo' using errcode = 'P0001';
  end if;
  insert into public.documento (organizacion_id, tipo_id, vehiculo_id, conductor_id, numero, expedido_por, desde, vence)
  values (v_org, (p ->> 'tipo_id')::uuid, v_vehiculo, (p ->> 'conductor_id')::uuid, nullif(btrim(p ->> 'numero'), ''),
          nullif(btrim(p ->> 'expedido_por'), ''), (p ->> 'desde')::date, (p ->> 'vence')::date)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.anular_documento(p_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.documento;
begin
  select * into v_doc from public.documento d where d.id = p_id for update;
  if not found or not public.tiene_rol(v_doc.organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]) then
    raise exception 'documento_no_encontrado' using errcode = '42501';
  end if;
  if v_doc.anulado_en is not null then
    raise exception 'documento_anulado' using errcode = 'P0001';
  end if;
  if nullif(btrim(p_motivo), '') is null then
    raise exception 'registro_motivo_requerido' using errcode = 'P0001';
  end if;
  update public.documento d set
    anulado_en = now(), anulado_por = (select auth.uid()), anulado_motivo = btrim(p_motivo)
  where d.id = p_id;
end;
$$;

revoke all on function public.guardar_documento(jsonb)     from public, anon;
revoke all on function public.anular_documento(uuid, text) from public, anon;
grant execute on function public.guardar_documento(jsonb)     to authenticated;
grant execute on function public.anular_documento(uuid, text) to authenticated;
