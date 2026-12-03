-- 20261202120300_vehiculos.sql
-- Vehículo: una fila por bus. La placa es única por organización y siempre canónica.
-- Todo lo demás (conductores, combustible, gastos...) referencia vehiculo_id, nunca copia nombre/placa/móvil.

create table public.vehiculo (
  id                     uuid primary key default gen_random_uuid(),
  organizacion_id        uuid not null references public.organizacion (id) on delete restrict,
  placa                  text not null,
  movil                  text,
  nombre                 text,
  numero_ruta            text,
  color                  text,
  imagen_path            text,   -- ruta en Supabase Storage, no URL
  tipo_control_operativo text,   -- valores por confirmar con el cliente
  activo                 boolean not null default true,
  motivo_inactivacion    text,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),

  constraint vehiculo_placa_canonica
    check (placa = public.normalizar_placa(placa) and length(placa) >= 5),
  constraint vehiculo_inactivo_requiere_motivo
    check (activo or nullif(btrim(motivo_inactivacion), '') is not null),
  constraint vehiculo_placa_unica unique (organizacion_id, placa),
  -- Permite que otras tablas apunten a (organizacion_id, id) y así
  -- sea imposible enlazar registros de organizaciones distintas.
  constraint vehiculo_org_id_unico unique (organizacion_id, id)
);

create or replace function public.vehiculo_normalizar()
returns trigger
language plpgsql
as $$
begin
  new.placa := public.normalizar_placa(new.placa);
  return new;
end;
$$;

create trigger vehiculo_normalizar before insert or update on public.vehiculo
  for each row execute function public.vehiculo_normalizar();
create trigger vehiculo_updated_at before update on public.vehiculo
  for each row execute function public.set_updated_at();
create trigger auditar_vehiculo after insert or update or delete on public.vehiculo
  for each row execute function public.auditar();

-- RLS de vehiculo se completa en la migración de conductores/asignaciones,
-- porque la política del conductor necesita la tabla de asignaciones.
alter table public.vehiculo enable row level security;
revoke all on public.vehiculo from anon;
grant select, insert, update, delete on public.vehiculo to authenticated;
