-- 20261231180000_cierre_anio.sql
-- Cerrar el año con un clic: cierra los meses que falten y deja el año fijo.
--
-- * No guarda totales: el año es la suma de sus meses y cada mes cerrado ya tiene su foto (RN-LIQ-02, RN-LIQ-15).
-- * Con el año cerrado ningún mes se reabre sin reabrir antes el año, con un motivo (RN-LIQ-16).

create table public.cierre_anio (
  id                 uuid primary key default gen_random_uuid(),
  organizacion_id    uuid not null references public.organizacion (id) on delete restrict,
  anio               integer not null,
  motivo_incompleto  text,             -- por qué se cerró aunque faltaran datos
  cerrado_en         timestamptz not null default now(),
  cerrado_por        uuid,
  reabierto_en       timestamptz,
  reabierto_por      uuid,
  reabierto_motivo   text,

  constraint cierre_anio_valido check (anio between 2000 and 2999),
  constraint cierre_anio_reapertura_completa
    check ((reabierto_en is null) = (nullif(btrim(reabierto_motivo), '') is null))
);

create unique index cierre_anio_vigente_unico on public.cierre_anio (organizacion_id, anio) where reabierto_en is null;

create trigger auditar_cierre_anio after insert or update or delete on public.cierre_anio
  for each row execute function public.auditar();

-- Se escribe solo por cerrar_anio() y reabrir_anio().
alter table public.cierre_anio enable row level security;
revoke all on public.cierre_anio from anon, authenticated;
grant select on public.cierre_anio to authenticated;
create policy cierre_anio_select on public.cierre_anio
  for select to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));

-- Quien cierra el año y quien reabre uno de sus meses se esperan.
create or replace function public.clave_de_anio(p_org uuid, p_anio integer)
returns bigint
language sql
immutable
set search_path = ''
as $$
  select hashtextextended(p_org::text || ':' || p_anio, 0);
$$;

-- Todo o nada: si un mes no se puede cerrar, no se cierra ninguno.
create or replace function public.cerrar_anio(p_org uuid, p_anio integer, p_motivo text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_motivo text := nullif(btrim(p_motivo), '');
  v_mes    date;
  v_falta  boolean;
  v_id     uuid;
begin
  if not public.tiene_rol(p_org, array['propietario']::public.rol_membresia[]) then
    raise exception 'cierre_solo_propietario' using errcode = '42501';
  end if;
  if p_anio is null or p_anio >= extract(year from public.hoy(p_org)) then
    raise exception 'cierre_anio_sin_terminar' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(public.clave_de_anio(p_org, p_anio));
  if exists (select 1 from public.cierre_anio a where a.organizacion_id = p_org and a.anio = p_anio and a.reabierto_en is null) then
    raise exception 'cierre_anio_ya_cerrado' using errcode = 'P0001';
  end if;

  for v_mes in
    select m.mes
    from (select (make_date(p_anio, 1, 1) + make_interval(months => n))::date as mes from generate_series(0, 11) n) m
    where not exists (select 1 from public.cierre_periodo c where c.organizacion_id = p_org and c.mes = m.mes and c.reabierto_en is null)
    order by m.mes
  loop
    perform public.cerrar_mes(p_org, v_mes, v_motivo);
  end loop;

  -- El motivo solo se guarda si a algún mes le faltaban datos.
  select bool_or(c.motivo_incompleto is not null) into v_falta
  from public.cierre_periodo c
  where c.organizacion_id = p_org and c.mes >= make_date(p_anio, 1, 1) and c.mes < make_date(p_anio + 1, 1, 1) and c.reabierto_en is null;

  insert into public.cierre_anio (organizacion_id, anio, motivo_incompleto, cerrado_por)
  values (p_org, p_anio, case when v_falta then v_motivo end, (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;

-- Los meses siguen cerrados: después se reabre solo el que haya que corregir.
create or replace function public.reabrir_anio(p_org uuid, p_anio integer, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.tiene_rol(p_org, array['propietario']::public.rol_membresia[]) then
    raise exception 'cierre_solo_propietario' using errcode = '42501';
  end if;
  if nullif(btrim(p_motivo), '') is null then
    raise exception 'registro_motivo_requerido' using errcode = 'P0001';
  end if;
  update public.cierre_anio a set
    reabierto_en = now(), reabierto_por = (select auth.uid()), reabierto_motivo = btrim(p_motivo)
  where a.organizacion_id = p_org and a.anio = p_anio and a.reabierto_en is null;
  if not found then
    raise exception 'cierre_anio_no_cerrado' using errcode = 'P0001';
  end if;
end;
$$;

-- Igual que antes, y además respeta el año cerrado.
create or replace function public.reabrir_mes(p_org uuid, p_mes date, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_anio integer := extract(year from p_mes)::integer;
begin
  if not public.tiene_rol(p_org, array['propietario']::public.rol_membresia[]) then
    raise exception 'cierre_solo_propietario' using errcode = '42501';
  end if;
  if nullif(btrim(p_motivo), '') is null then
    raise exception 'registro_motivo_requerido' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(public.clave_de_anio(p_org, v_anio));
  if exists (select 1 from public.cierre_anio a where a.organizacion_id = p_org and a.anio = v_anio and a.reabierto_en is null) then
    raise exception 'cierre_anio_cerrado' using errcode = 'P0001';
  end if;
  update public.cierre_periodo c set
    reabierto_en = now(), reabierto_por = (select auth.uid()), reabierto_motivo = btrim(p_motivo)
  where c.organizacion_id = p_org and c.mes = public.mes_de(p_mes) and c.reabierto_en is null;
  if not found then
    raise exception 'cierre_no_cerrado' using errcode = 'P0001';
  end if;
end;
$$;

-- Los cierres de un año, primero el vigente. SECURITY DEFINER para leer el nombre de quien cerró.
create or replace function public.cierres_anio(p_org uuid, p_anio integer)
returns table (
  id uuid, motivo_incompleto text, cerrado_en timestamptz, cerrado_por_nombre text,
  reabierto_en timestamptz, reabierto_por_nombre text, reabierto_motivo text
)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.motivo_incompleto, a.cerrado_en, p.nombre, a.reabierto_en, q.nombre, a.reabierto_motivo
  from public.cierre_anio a
  left join public.perfil p on p.usuario_id = a.cerrado_por
  left join public.perfil q on q.usuario_id = a.reabierto_por
  where a.organizacion_id = p_org and a.anio = p_anio
    and public.tiene_rol(p_org, array['propietario', 'administrador']::public.rol_membresia[])
  order by a.reabierto_en desc nulls first, a.cerrado_en desc;
$$;

revoke all on function public.clave_de_anio(uuid, integer)       from public, anon, authenticated;
revoke all on function public.cerrar_anio(uuid, integer, text)   from public, anon;
revoke all on function public.reabrir_anio(uuid, integer, text)  from public, anon;
revoke all on function public.cierres_anio(uuid, integer)        from public, anon;
grant execute on function public.cerrar_anio(uuid, integer, text)  to authenticated;
grant execute on function public.reabrir_anio(uuid, integer, text) to authenticated;
grant execute on function public.cierres_anio(uuid, integer)       to authenticated;
