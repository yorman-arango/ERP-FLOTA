-- 20261202120000_base.sql
-- Extensiones y utilidades compartidas. No crea tablas de negocio.

-- Necesaria para las restricciones de exclusión (rangos de fechas sin traslape).
create extension if not exists btree_gist;

-- Mantiene updated_at al día en cualquier tabla que tenga esa columna.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Placa en forma canónica: mayúsculas, sin espacios ni guiones.
-- Una sola definición para toda la base de datos (regla RN-DAT-03).
create or replace function public.normalizar_placa(p text)
returns text
language sql
immutable
as $$
  select upper(regexp_replace(coalesce(p, ''), '[^A-Za-z0-9]', '', 'g'));
$$;
