-- 20261223180000_facturas.sql
-- Módulo 3, etapa B: facturas, pagos y abonos.
--
-- * Una factura NO tiene valor propio: agrupa gastos y líneas del recibo que apuntan a ella (factura_id).
--   Conciliar es enlazar, nunca crear otro gasto (RN-GAS-02).
-- * Un pago tampoco guarda su total: es la suma de lo que aplica a cada factura (RN-FAC-03).
-- * Lo que falta por pagar sale de gasto_detalle.pendiente. Los abonos cubren primero el gasto más antiguo de la factura,
--   así la deuda de cada bus y de cada mes suma exactamente el saldo de las facturas.

-- ---------------------------------------------------------------- factura

create table public.factura (
  id                 uuid primary key default gen_random_uuid(),
  organizacion_id    uuid not null references public.organizacion (id) on delete restrict,
  proveedor_id       uuid not null,
  numero             text,             -- null = el proveedor no la numera
  fecha_emision      date not null,
  fecha_vencimiento  date,
  detalle            text,
  anulado_en         timestamptz,
  anulado_por        uuid,
  anulado_motivo     text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),

  constraint factura_org_id_unico unique (organizacion_id, id),
  constraint factura_org_id_proveedor_unico unique (organizacion_id, id, proveedor_id),
  constraint factura_proveedor_fk
    foreign key (organizacion_id, proveedor_id) references public.proveedor (organizacion_id, id) on delete restrict,
  constraint factura_numero_valido check (length(numero) > 0 and numero = btrim(numero)),
  constraint factura_vencimiento_valido check (fecha_vencimiento >= fecha_emision),
  constraint factura_anulacion_completa
    check ((anulado_en is null) = (nullif(btrim(anulado_motivo), '') is null))
);

-- RN-FAC-07
create unique index factura_numero_unico on public.factura (organizacion_id, proveedor_id, lower(numero))
  where anulado_en is null;

create trigger factura_updated_at before update on public.factura
  for each row execute function public.set_updated_at();
create trigger auditar_factura after insert or update or delete on public.factura
  for each row execute function public.auditar();

-- ---------------------------------------------------------------- qué gastos pertenecen a cada factura

-- El proveedor del gasto es siempre el de su factura; si se corrige en la factura, se corrige en sus gastos.
alter table public.gasto
  add column factura_id uuid,
  add constraint gasto_factura_fk foreign key (organizacion_id, factura_id, proveedor_id)
    references public.factura (organizacion_id, id, proveedor_id) on update cascade on delete restrict,
  add constraint gasto_factura_con_proveedor check (factura_id is null or proveedor_id is not null);

alter table public.registro_diario_linea
  add column factura_id uuid,
  add constraint linea_factura_fk foreign key (organizacion_id, factura_id)
    references public.factura (organizacion_id, id) on delete restrict,
  add constraint linea_factura_descuento check (factura_id is null or sentido = 'descuento');

create index gasto_factura_idx on public.gasto (factura_id) where factura_id is not null;
create index linea_factura_idx on public.registro_diario_linea (factura_id) where factura_id is not null;

-- ---------------------------------------------------------------- pago y a qué facturas se aplica

create table public.pago (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references public.organizacion (id) on delete restrict,
  fecha_caja       date not null,
  detalle          text,
  anulado_en       timestamptz,
  anulado_por      uuid,
  anulado_motivo   text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint pago_org_id_unico unique (organizacion_id, id),
  constraint pago_anulacion_completa
    check ((anulado_en is null) = (nullif(btrim(anulado_motivo), '') is null))
);

create table public.aplicacion_pago (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references public.organizacion (id) on delete restrict,
  pago_id          uuid not null,
  factura_id       uuid not null,
  valor            bigint not null,
  created_at       timestamptz not null default now(),

  constraint aplicacion_pago_fk
    foreign key (organizacion_id, pago_id) references public.pago (organizacion_id, id) on delete restrict,
  constraint aplicacion_factura_fk
    foreign key (organizacion_id, factura_id) references public.factura (organizacion_id, id) on delete restrict,
  constraint aplicacion_unica unique (pago_id, factura_id),
  constraint aplicacion_valor_positivo check (valor > 0)
);

create index aplicacion_factura_idx on public.aplicacion_pago (factura_id);

create trigger pago_updated_at before update on public.pago
  for each row execute function public.set_updated_at();
create trigger auditar_pago after insert or update or delete on public.pago
  for each row execute function public.auditar();
create trigger auditar_aplicacion_pago after insert or update or delete on public.aplicacion_pago
  for each row execute function public.auditar();

-- ---------------------------------------------------------------- RLS: se escribe solo por funciones

alter table public.factura         enable row level security;
alter table public.pago            enable row level security;
alter table public.aplicacion_pago enable row level security;

revoke all on public.factura, public.pago, public.aplicacion_pago from anon, authenticated;
grant select on public.factura, public.pago, public.aplicacion_pago to authenticated;

create policy factura_select on public.factura
  for select to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));
create policy pago_select on public.pago
  for select to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));
create policy aplicacion_pago_select on public.aplicacion_pago
  for select to authenticated
  using (public.tiene_rol(organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]));

-- ---------------------------------------------------------------- cálculo

-- Suma de abonos vigentes. Al anular un pago, todo lo que aplicó deja de contar (RN-FAC-04).
create or replace function public.abonado_factura(p_factura uuid)
returns bigint
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(a.valor), 0)::bigint
  from public.aplicacion_pago a
  join public.pago p on p.organizacion_id = a.organizacion_id and p.id = a.pago_id
  where a.factura_id = p_factura and p.anulado_en is null;
$$;

-- Se agregan al final factura_id, factura_numero y pendiente; lo demás queda igual que en la etapa A.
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
         concat_ws(' · ', k.nombre, l.detalle), lf.proveedor_id, l.valor, l.factura_id, 0::bigint
  from public.registro_diario_linea l
  join public.registro_diario r on r.organizacion_id = l.organizacion_id and r.id = l.registro_id
  join public.concepto k on k.organizacion_id = l.organizacion_id and k.id = l.concepto_id
  left join public.factura lf on lf.organizacion_id = l.organizacion_id and lf.id = l.factura_id
  where l.anulado_en is null and r.anulado_en is null and l.sentido = 'descuento'
  union all
  select 'acpm', a.id, a.organizacion_id, a.vehiculo_id, a.fecha_servicio, a.fecha_caja, ca.id, null, null, a.valor, null, 0::bigint
  from public.carga_combustible a
  join public.categoria_gasto ca on ca.organizacion_id = a.organizacion_id and ca.codigo = 'acpm'
  where a.anulado_en is null
) x
join public.categoria_gasto c on c.organizacion_id = x.organizacion_id and c.id = x.categoria_id
left join public.proveedor p on p.organizacion_id = x.organizacion_id and p.id = x.proveedor_id
left join public.vehiculo v on v.organizacion_id = x.organizacion_id and v.id = x.vehiculo_id
left join public.factura f on f.organizacion_id = x.organizacion_id and f.id = x.factura_id;

-- RN-FAC-02: total, pagado, saldo y estado se calculan. No incluye anuladas.
create view public.factura_detalle
with (security_invoker = true)
as
select
  f.id, f.organizacion_id, f.proveedor_id, p.nombre as proveedor_nombre, f.numero, f.fecha_emision, f.fecha_vencimiento,
  f.detalle, t.total, t.total - t.saldo as pagado, t.saldo,
  case
    when t.total = 0 then 'sin_gastos'
    when t.saldo = 0 then 'pagada'
    when f.fecha_vencimiento < public.hoy(f.organizacion_id) then 'vencida'
    when t.saldo < t.total then 'abonada'
    else 'pendiente'
  end as estado
from public.factura f
join public.proveedor p on p.organizacion_id = f.organizacion_id and p.id = f.proveedor_id
cross join lateral (
  select coalesce(sum(d.valor), 0)::bigint as total, coalesce(sum(d.pendiente), 0)::bigint as saldo
  from public.gasto_detalle d
  where d.organizacion_id = f.organizacion_id and d.factura_id = f.id
) t
where f.anulado_en is null;

-- Un renglón por factura cubierta. total_pago y facturas avisan que un pago cubrió varias.
create view public.pago_detalle
with (security_invoker = true)
as
select
  a.id, a.organizacion_id, a.factura_id, a.pago_id, a.valor, p.fecha_caja, p.detalle, p.anulado_en, p.anulado_motivo,
  t.total_pago, t.facturas
from public.aplicacion_pago a
join public.pago p on p.organizacion_id = a.organizacion_id and p.id = a.pago_id
cross join lateral (
  select sum(b.valor)::bigint as total_pago, count(*)::integer as facturas
  from public.aplicacion_pago b where b.pago_id = a.pago_id
) t;

revoke all on public.factura_detalle, public.pago_detalle from anon, authenticated;
grant select on public.factura_detalle, public.pago_detalle to authenticated;

-- 'pendiente' ahora descuenta los abonos; lo demás queda igual que en la etapa A.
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
  select 'pendiente', null, null, coalesce(sum(g.pendiente), 0)::bigint from g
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

-- Todo lo que se debe hoy: en facturas, lo vencido (parte de las facturas) y los gastos que se deben sin factura.
create or replace function public.resumen_deudas(p_org uuid)
returns table (total bigint, en_facturas bigint, vencido bigint, sin_factura bigint)
language sql
stable
set search_path = ''
as $$
  select
    coalesce(sum(d.pendiente), 0)::bigint,
    coalesce(sum(d.pendiente) filter (where d.factura_id is not null), 0)::bigint,
    coalesce(sum(d.pendiente) filter (where f.fecha_vencimiento < public.hoy(p_org)), 0)::bigint,
    coalesce(sum(d.pendiente) filter (where d.factura_id is null), 0)::bigint
  from public.gasto_detalle d
  left join public.factura f on f.organizacion_id = d.organizacion_id and f.id = d.factura_id
  where d.organizacion_id = p_org and d.origen = 'gasto';
$$;

-- ---------------------------------------------------------------- los abonos nunca pasan de lo que se debe
-- Son triggers para que valgan también cuando se corrige el gasto o el recibo desde otra pantalla.
-- Se bloquea la factura: dos abonos al mismo tiempo no pueden pasar juntos el saldo.

create or replace function public.verificar_factura(p_factura uuid, p_sale boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_abonado bigint;
begin
  perform 1 from public.factura f where f.id = p_factura for update;
  v_abonado := public.abonado_factura(p_factura);
  -- RN-FAC-06: primero se deshacen los abonos.
  if p_sale and v_abonado > 0 then
    raise exception 'factura_con_abonos' using errcode = 'P0001';
  end if;
  -- RN-FAC-05
  if v_abonado > (select coalesce(sum(g.valor), 0) from public.gasto g
                  where g.factura_id = p_factura and g.anulado_en is null and g.fecha_caja is null) then
    raise exception 'abonos_superan_factura' using errcode = 'P0001';
  end if;
end;
$$;

-- Sirve para gasto y para registro_diario_linea: las dos tienen factura_id y anulado_en.
-- Anular un recibo anula también sus líneas, así que queda cubierto.
create or replace function public.parte_de_factura_cambia()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.verificar_factura(old.factura_id,
    new.factura_id is distinct from old.factura_id or (new.anulado_en is not null and old.anulado_en is null));
  return null;
end;
$$;

create or replace function public.abono_aplicado()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.verificar_factura(new.factura_id, false);
  return null;
end;
$$;

create trigger gasto_verificar_factura after update on public.gasto
  for each row when (old.factura_id is not null) execute function public.parte_de_factura_cambia();
create trigger linea_verificar_factura after update on public.registro_diario_linea
  for each row when (old.factura_id is not null) execute function public.parte_de_factura_cambia();
create trigger aplicacion_verificar_factura after insert on public.aplicacion_pago
  for each row execute function public.abono_aplicado();

-- ---------------------------------------------------------------- escritura

-- Bloquea y devuelve una factura vigente que el usuario puede escribir.
create or replace function public.factura_para_escribir(p_id uuid)
returns public.factura
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_factura public.factura;
begin
  select * into v_factura from public.factura f where f.id = p_id for update;
  if not found or not public.tiene_rol(v_factura.organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]) then
    raise exception 'factura_no_encontrada' using errcode = '42501';
  end if;
  if v_factura.anulado_en is not null then
    raise exception 'factura_anulada' using errcode = 'P0001';
  end if;
  return v_factura;
end;
$$;

-- Enlaza lo que ya existe: no crea ni cambia valores (RN-GAS-02).
create or replace function public.enlazar_a_factura(p_factura uuid, p_gastos uuid[] default '{}', p_lineas uuid[] default '{}')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_factura public.factura := public.factura_para_escribir(p_factura);
  v_n integer;
begin
  update public.gasto g set factura_id = v_factura.id, proveedor_id = v_factura.proveedor_id
  where g.id = any (p_gastos) and g.organizacion_id = v_factura.organizacion_id
    and g.anulado_en is null and g.factura_id is null
    and (g.proveedor_id is null or g.proveedor_id = v_factura.proveedor_id);
  get diagnostics v_n = row_count;
  if v_n <> cardinality(p_gastos) then
    raise exception 'factura_gasto_no_disponible' using errcode = 'P0001';
  end if;

  update public.registro_diario_linea l set factura_id = v_factura.id
  from public.registro_diario r
  where l.id = any (p_lineas) and l.organizacion_id = v_factura.organizacion_id
    and r.organizacion_id = l.organizacion_id and r.id = l.registro_id
    and l.anulado_en is null and r.anulado_en is null and l.factura_id is null and l.sentido = 'descuento';
  get diagnostics v_n = row_count;
  if v_n <> cardinality(p_lineas) then
    raise exception 'factura_gasto_no_disponible' using errcode = 'P0001';
  end if;
end;
$$;

-- El gasto o la línea siguen existiendo, solo dejan de pertenecer a la factura.
create or replace function public.quitar_de_factura(p_factura uuid, p_origen text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_factura public.factura := public.factura_para_escribir(p_factura);
begin
  if p_origen = 'gasto' then
    update public.gasto g set factura_id = null where g.id = p_id and g.factura_id = v_factura.id and g.anulado_en is null;
  else
    update public.registro_diario_linea l set factura_id = null
    where l.id = p_id and l.factura_id = v_factura.id and l.anulado_en is null;
  end if;
  if not found then
    raise exception 'factura_gasto_no_disponible' using errcode = 'P0001';
  end if;
end;
$$;

-- Crea o corrige una factura. gastos_nuevos: [{vehiculo_id, categoria_id, valor, detalle}], con la fecha de la factura.
create or replace function public.guardar_factura(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id        uuid := (p ->> 'id')::uuid;
  v_org       uuid := (p ->> 'organizacion_id')::uuid;
  v_proveedor uuid := (p ->> 'proveedor_id')::uuid;
  v_nuevo     text := nullif(btrim(p ->> 'proveedor_nuevo'), '');
  v_emision   date := (p ->> 'fecha_emision')::date;
  v_antes     public.factura;
  v_item      jsonb;
  v_gasto     uuid;
begin
  if v_id is not null then
    v_antes := public.factura_para_escribir(v_id);
    v_org := v_antes.organizacion_id;
  elsif v_org is null or not public.tiene_rol(v_org, array['propietario', 'administrador']::public.rol_membresia[]) then
    raise exception 'factura_sin_permiso' using errcode = '42501';
  end if;
  if v_emision > public.hoy(v_org) then
    raise exception 'factura_fecha_futura' using errcode = 'P0001';
  end if;
  if v_nuevo is not null then
    insert into public.proveedor (organizacion_id, nombre) values (v_org, v_nuevo) returning id into v_proveedor;
  end if;

  if v_id is null then
    insert into public.factura (organizacion_id, proveedor_id, numero, fecha_emision, fecha_vencimiento, detalle)
    values (v_org, v_proveedor, nullif(btrim(p ->> 'numero'), ''), v_emision, (p ->> 'fecha_vencimiento')::date,
            nullif(btrim(p ->> 'detalle'), ''))
    returning id into v_id;
  else
    if v_proveedor is distinct from v_antes.proveedor_id and public.abonado_factura(v_id) > 0 then
      raise exception 'factura_con_abonos' using errcode = 'P0001';
    end if;
    update public.factura f set
      proveedor_id = v_proveedor, numero = nullif(btrim(p ->> 'numero'), ''), fecha_emision = v_emision,
      fecha_vencimiento = (p ->> 'fecha_vencimiento')::date, detalle = nullif(btrim(p ->> 'detalle'), '')
    where f.id = v_id;
  end if;

  -- Pasan por guardar_gasto() para cumplir sus mismas reglas.
  for v_item in select * from jsonb_array_elements(coalesce(p -> 'gastos_nuevos', '[]')) loop
    v_gasto := public.guardar_gasto(jsonb_build_object(
      'organizacion_id', v_org, 'vehiculo_id', v_item ->> 'vehiculo_id', 'categoria_id', v_item ->> 'categoria_id',
      'valor', v_item ->> 'valor', 'detalle', v_item ->> 'detalle', 'proveedor_id', v_proveedor,
      'fecha_servicio', v_emision, 'fecha_caja', null));
    perform public.enlazar_a_factura(v_id, array[v_gasto]);
  end loop;
  return v_id;
end;
$$;

-- p_anular_gastos: true = la factura y sus gastos no existieron; false = los gastos quedan, sin factura.
-- Las líneas del recibo nunca se anulan aquí: se corrigen en el recibo.
create or replace function public.anular_factura(p_id uuid, p_motivo text, p_anular_gastos boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_factura public.factura := public.factura_para_escribir(p_id);
  v_usuario uuid := (select auth.uid());
begin
  if nullif(btrim(p_motivo), '') is null then
    raise exception 'registro_motivo_requerido' using errcode = 'P0001';
  end if;
  if p_anular_gastos is null then
    raise exception 'factura_decidir_gastos' using errcode = 'P0001';
  end if;
  if public.abonado_factura(p_id) > 0 then
    raise exception 'factura_con_abonos' using errcode = 'P0001';
  end if;
  if p_anular_gastos then
    update public.gasto g set anulado_en = now(), anulado_por = v_usuario, anulado_motivo = btrim(p_motivo)
    where g.factura_id = p_id and g.anulado_en is null;
  else
    update public.gasto g set factura_id = null where g.factura_id = p_id and g.anulado_en is null;
  end if;
  update public.registro_diario_linea l set factura_id = null where l.factura_id = p_id and l.anulado_en is null;
  update public.factura f set anulado_en = now(), anulado_por = v_usuario, anulado_motivo = btrim(p_motivo)
  where f.id = p_id;
end;
$$;

-- p: {fecha_caja, detalle, aplicaciones: [{factura_id, valor}]}. Todas las facturas, del mismo proveedor.
create or replace function public.registrar_pago(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_aplicaciones jsonb := coalesce(p -> 'aplicaciones', '[]');
  v_fecha   date := (p ->> 'fecha_caja')::date;
  v_primera public.factura;
  v_factura public.factura;
  v_item    jsonb;
  v_id      uuid;
begin
  -- En orden de factura, para que dos pagos a la vez no se bloqueen entre sí.
  for v_item in select e from jsonb_array_elements(v_aplicaciones) e order by e ->> 'factura_id' loop
    v_factura := public.factura_para_escribir((v_item ->> 'factura_id')::uuid);
    if v_id is null then
      if v_fecha > public.hoy(v_factura.organizacion_id) then
        raise exception 'pago_fecha_futura' using errcode = 'P0001';
      end if;
      v_primera := v_factura;
      insert into public.pago (organizacion_id, fecha_caja, detalle)
      values (v_factura.organizacion_id, v_fecha, nullif(btrim(p ->> 'detalle'), ''))
      returning id into v_id;
    elsif v_factura.proveedor_id <> v_primera.proveedor_id then
      raise exception 'pago_un_proveedor' using errcode = 'P0001';
    end if;
    insert into public.aplicacion_pago (organizacion_id, pago_id, factura_id, valor)
    values (v_factura.organizacion_id, v_id, v_factura.id, (v_item ->> 'valor')::bigint);
  end loop;
  if v_id is null then
    raise exception 'pago_sin_facturas' using errcode = 'P0001';
  end if;
  return v_id;
end;
$$;

create or replace function public.anular_pago(p_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pago public.pago;
begin
  select * into v_pago from public.pago x where x.id = p_id for update;
  if not found or not public.tiene_rol(v_pago.organizacion_id, array['propietario', 'administrador']::public.rol_membresia[]) then
    raise exception 'pago_no_encontrado' using errcode = '42501';
  end if;
  if v_pago.anulado_en is not null then
    raise exception 'pago_anulado' using errcode = 'P0001';
  end if;
  if nullif(btrim(p_motivo), '') is null then
    raise exception 'registro_motivo_requerido' using errcode = 'P0001';
  end if;
  update public.pago x set anulado_en = now(), anulado_por = (select auth.uid()), anulado_motivo = btrim(p_motivo)
  where x.id = p_id;
end;
$$;

-- Internas: nadie las llama directamente.
revoke all on function public.verificar_factura(uuid, boolean)     from public, anon, authenticated;
revoke all on function public.parte_de_factura_cambia()            from public, anon, authenticated;
revoke all on function public.abono_aplicado()                     from public, anon, authenticated;
revoke all on function public.factura_para_escribir(uuid)          from public, anon, authenticated;

revoke all on function public.abonado_factura(uuid)                from public, anon;
revoke all on function public.resumen_deudas(uuid)                 from public, anon;
revoke all on function public.guardar_factura(jsonb)               from public, anon;
revoke all on function public.enlazar_a_factura(uuid, uuid[], uuid[]) from public, anon;
revoke all on function public.quitar_de_factura(uuid, text, uuid)  from public, anon;
revoke all on function public.anular_factura(uuid, text, boolean)  from public, anon;
revoke all on function public.registrar_pago(jsonb)                from public, anon;
revoke all on function public.anular_pago(uuid, text)              from public, anon;
grant execute on function public.abonado_factura(uuid)                to authenticated;
grant execute on function public.resumen_deudas(uuid)                 to authenticated;
grant execute on function public.guardar_factura(jsonb)               to authenticated;
grant execute on function public.enlazar_a_factura(uuid, uuid[], uuid[]) to authenticated;
grant execute on function public.quitar_de_factura(uuid, text, uuid)  to authenticated;
grant execute on function public.anular_factura(uuid, text, boolean)  to authenticated;
grant execute on function public.registrar_pago(jsonb)                to authenticated;
grant execute on function public.anular_pago(uuid, text)              to authenticated;
