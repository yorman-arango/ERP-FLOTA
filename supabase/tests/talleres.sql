-- supabase/tests/talleres.sql
-- Pruebas del módulo 3, etapa C: servicios de taller, kilometraje y próximos mantenimientos.
-- Se corre igual que aislamiento_y_reglas.sql. NUNCA contra producción. Termina en ROLLBACK: no deja datos.
-- Todos los datos y valores son ficticios.

begin;

create or replace function pg_temp.ok(cond boolean, msg text)
returns void language plpgsql as $$
begin
  if cond is not true then
    raise exception 'FALLO: %', msg;
  end if;
  raise notice 'OK    %', msg;
end;
$$;

create or replace function pg_temp.entrar(p_usuario uuid)
returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_usuario, 'role', 'authenticated')::text, true);
$$;

-- Ejecuta un SQL que DEBE fallar y devuelve la restricción violada, la regla (P0001) o el código del error.
create or replace function pg_temp.falla(p_sql text)
returns text language plpgsql as $$
declare v_restriccion text; v_codigo text; v_mensaje text;
begin
  begin
    execute p_sql;
  exception when others then
    get stacked diagnostics v_restriccion = constraint_name, v_codigo = returned_sqlstate, v_mensaje = message_text;
    return coalesce(nullif(v_restriccion, ''), case when v_codigo = 'P0001' then v_mensaje else v_codigo end);
  end;
  return 'no falló';
end;
$$;

create or replace function pg_temp.tipo(p_nombre text)
returns uuid language sql stable as $$
  select id from public.tipo_mantenimiento where nombre = p_nombre and organizacion_id = 'aa700000-0000-0000-0000-000000000001';
$$;
create or replace function pg_temp.cat(p_codigo text)
returns uuid language sql stable as $$
  select id from public.categoria_gasto where codigo = p_codigo and organizacion_id = 'aa700000-0000-0000-0000-000000000001';
$$;

-- Cambio de aceite del bus 1, sin costo.
create or replace function pg_temp.serv(p_cambios jsonb default '{}')
returns jsonb language sql stable as $$
  select jsonb_build_object('vehiculo_id', 'a7100000-0000-0000-0000-000000000001', 'tipo_id', pg_temp.tipo('Aceite y filtros'),
    'fecha_servicio', '2026-03-10') || p_cambios;
$$;
create or replace function pg_temp.falla_serv(p jsonb)
returns text language sql as $$ select pg_temp.falla(format('select public.guardar_servicio(%L::jsonb)', p)); $$;

create or replace function pg_temp.estado(p_tipo text, p_vehiculo uuid default 'a7100000-0000-0000-0000-000000000001')
returns text language sql stable as $$
  select estado from public.mantenimiento_proximo where tipo_nombre = p_tipo and vehiculo_id = p_vehiculo;
$$;
create or replace function pg_temp.total()
returns bigint language sql stable as $$
  select valor from public.gastos_mes('aa700000-0000-0000-0000-000000000001', '2026-03-01') where tipo = 'total';
$$;

insert into auth.users (id, email) values
  ('a7000000-0000-0000-0000-000000000001', 'prop.a7@prueba.local'),
  ('b7000000-0000-0000-0000-000000000001', 'prop.b7@prueba.local'),
  ('c7000000-0000-0000-0000-000000000001', 'cond.a7@prueba.local');
insert into public.organizacion (id, nombre) values
  ('aa700000-0000-0000-0000-000000000001', 'Org A7'),
  ('bb700000-0000-0000-0000-000000000001', 'Org B7');
insert into public.membresia (organizacion_id, usuario_id, rol) values
  ('aa700000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', 'propietario'),
  ('aa700000-0000-0000-0000-000000000001', 'c7000000-0000-0000-0000-000000000001', 'conductor'),
  ('bb700000-0000-0000-0000-000000000001', 'b7000000-0000-0000-0000-000000000001', 'propietario');
insert into public.vehiculo (id, organizacion_id, placa) values
  ('a7100000-0000-0000-0000-000000000001', 'aa700000-0000-0000-0000-000000000001', 'AAA771'),
  ('a7100000-0000-0000-0000-000000000002', 'aa700000-0000-0000-0000-000000000001', 'AAA772'),
  ('b7100000-0000-0000-0000-000000000001', 'bb700000-0000-0000-0000-000000000001', 'BBB771');
insert into public.proveedor (id, organizacion_id, nombre) values
  ('a7200000-0000-0000-0000-000000000001', 'aa700000-0000-0000-0000-000000000001', 'Taller Uno');
insert into public.conductor (id, organizacion_id, usuario_id, nombre, cedula) values
  ('ca700000-0000-0000-0000-000000000001', 'aa700000-0000-0000-0000-000000000001', 'c7000000-0000-0000-0000-000000000001', 'Conductor Ficticio', '9701');
insert into public.asignacion (organizacion_id, vehiculo_id, conductor_id, fecha_inicio) values
  ('aa700000-0000-0000-0000-000000000001', 'a7100000-0000-0000-0000-000000000001', 'ca700000-0000-0000-0000-000000000001', '2026-01-01');

-- ---------------------------------------------------------------- 1. Servicios, costo, kilometraje y próximos

do $$
declare
  org uuid := 'aa700000-0000-0000-0000-000000000001';
  bus uuid := 'a7100000-0000-0000-0000-000000000001';
  bus2 uuid := 'a7100000-0000-0000-0000-000000000002';
  prov uuid := 'a7200000-0000-0000-0000-000000000001';
  hoy date := public.hoy('aa700000-0000-0000-0000-000000000001');
  s1 uuid; s2 uuid; s3 uuid; g uuid; reg uuid; linea uuid; repo uuid; n int;
begin
  perform pg_temp.entrar('a7000000-0000-0000-0000-000000000001');
  set local role authenticated;

  -- Catálogo y parámetros
  select count(*) into n from public.tipo_mantenimiento;
  perform pg_temp.ok(n = 8 and public.parametro_vigente(org, null, 'dias_aviso_mantenimiento', hoy) = 15
    and public.parametro_vigente(org, null, 'km_aviso_mantenimiento', hoy) = 500, 'Una organización nueva nace con tipos de mantenimiento y sus avisos');
  perform pg_temp.ok(pg_temp.falla(format('insert into public.tipo_mantenimiento (organizacion_id, nombre) values (%L, %L)', org, 'FRENOS')) = 'tipo_mantenimiento_nombre_unico'
    and pg_temp.falla(format('insert into public.tipo_mantenimiento (organizacion_id, nombre, cada_km) values (%L, %L, 0)', org, 'X')) = 'tipo_mantenimiento_cada_valido'
    and pg_temp.falla('delete from public.tipo_mantenimiento') = '42501', 'Los tipos no se repiten ni se borran, y su frecuencia es positiva');

  -- RN-MAN-01: el costo es el del gasto o el del recibo
  reg := public.guardar_registro_diario(jsonb_build_object('vehiculo_id', bus, 'fecha_servicio', '2026-03-10', 'estado_dia', 'trabajo',
    'conductor_id', 'ca700000-0000-0000-0000-000000000001', 'pasajeros', 1, 'viajes', 1, 'total_recibo', 100000, 'neto_recibo', 60000, 'sin_tanqueo', true,
    'lineas', (select jsonb_agg(jsonb_build_object('concepto_id', c.id, 'sentido', c.sentido, 'valor', x.v))
               from (values ('repuestos', 50000), ('reposicion', 10000)) x(k, v) join public.concepto c on c.codigo = x.k)));
  select id into linea from public.registro_diario_linea where registro_id = reg and sentido = 'descuento';
  select id into repo from public.registro_diario_linea where registro_id = reg and sentido = 'adicion';
  s1 := public.guardar_servicio(pg_temp.serv(jsonb_build_object('linea_id', linea, 'proveedor_id', prov, 'km', 100000, 'proximo_km', 105000)));
  perform pg_temp.ok((select costo = 50000 and costo_origen = 'recibo' from public.servicio_detalle where id = s1) and pg_temp.total() = 50000,
    'RN-MAN-01 el costo sale del recibo y no se suma otra vez');
  perform pg_temp.ok((select es_taller from public.proveedor where id = prov), 'Un proveedor que hace un servicio queda marcado como taller');
  s2 := public.guardar_servicio(pg_temp.serv(jsonb_build_object('tipo_id', pg_temp.tipo('Frenos'), 'proveedor_nuevo', 'Taller Dos', 'trabajo', 'Pastillas',
    'gasto_nuevo', jsonb_build_object('categoria_id', pg_temp.cat('mantenimiento'), 'valor', 80000))));
  select gasto_id into g from public.servicio_taller where id = s2;
  perform pg_temp.ok(pg_temp.total() = 130000 and (select costo = 80000 from public.servicio_detalle where id = s2)
    and (select detalle = 'Frenos · Pastillas' and fecha_caja is null and proveedor_id = (select id from public.proveedor where nombre = 'Taller Dos' and es_taller) from public.gasto where id = g),
    'RN-MAN-01 el gasto nuevo se crea una sola vez, con el taller y lo que se le debe');
  s3 := public.guardar_servicio(pg_temp.serv(jsonb_build_object('tipo_id', pg_temp.tipo('Llantas'), 'gasto_id', g)));
  perform pg_temp.ok(pg_temp.total() = 130000 and (select costo = 80000 from public.servicio_detalle where id = s3), 'Dos trabajos de la misma visita comparten el gasto sin duplicarlo');
  perform pg_temp.ok((select count(*) from public.servicio_detalle where costo_compartido and id in (s2, s3)) = 2
    and (select not costo_compartido from public.servicio_detalle where id = s1), 'El servicio dice si su gasto pagó también otro trabajo');

  -- RN-MAN-02
  perform pg_temp.ok(pg_temp.falla_serv(pg_temp.serv(jsonb_build_object('vehiculo_id', bus2, 'gasto_id', g))) = 'servicio_costo_no_disponible'
    and pg_temp.falla_serv(pg_temp.serv(jsonb_build_object('vehiculo_id', bus2, 'linea_id', linea))) = 'servicio_costo_no_disponible', 'RN-MAN-02 el costo debe ser del mismo bus');
  perform pg_temp.ok(pg_temp.falla_serv(pg_temp.serv(jsonb_build_object('linea_id', repo))) = 'servicio_costo_no_disponible', 'Una reposición no es el costo de un servicio');
  perform pg_temp.ok(pg_temp.falla_serv(pg_temp.serv(jsonb_build_object('linea_id', linea, 'gasto_id', g))) = 'servicio_un_costo', 'Un servicio tiene un solo costo');
  perform pg_temp.ok(pg_temp.falla(format('select public.guardar_gasto(%L::jsonb)', jsonb_build_object('id', g, 'organizacion_id', org, 'vehiculo_id', bus2,
    'categoria_id', pg_temp.cat('mantenimiento'), 'valor', 80000, 'fecha_servicio', '2026-03-10', 'fecha_caja', '2026-03-10'))) = 'servicio_gasto_fk', 'RN-MAN-02 un gasto no cambia de bus si está en un servicio');

  -- Datos inválidos
  perform pg_temp.ok(pg_temp.falla_serv(pg_temp.serv(jsonb_build_object('fecha_servicio', hoy + 1))) = 'servicio_fecha_futura'
    and pg_temp.falla_serv(pg_temp.serv('{"proxima_fecha": "2026-03-10"}')) = 'servicio_proxima_fecha_valida'
    and pg_temp.falla_serv(pg_temp.serv('{"km": 100, "proximo_km": 100}')) = 'servicio_proximo_km_valido', 'El servicio no es futuro y el próximo va después');
  perform pg_temp.ok(pg_temp.falla_serv(pg_temp.serv('{"proveedor_nuevo": "Fantasma", "km": -1}')) = 'servicio_km_valido'
    and not exists (select 1 from public.proveedor where nombre = 'Fantasma'), 'Si el servicio falla, no queda el taller suelto');
  update public.tipo_mantenimiento set activo = false where nombre = 'Llantas';
  perform pg_temp.ok(pg_temp.falla_serv(pg_temp.serv(jsonb_build_object('tipo_id', pg_temp.tipo('Llantas')))) = 'servicio_tipo_inactivo', 'No se usa un tipo inactivo en un servicio nuevo');
  perform public.guardar_servicio(pg_temp.serv(jsonb_build_object('id', s3, 'tipo_id', pg_temp.tipo('Llantas'), 'gasto_id', g, 'trabajo', 'Rotación')));
  perform pg_temp.ok((select trabajo = 'Rotación' from public.servicio_detalle where id = s3), 'Un servicio viejo conserva su tipo inactivo al corregirlo');

  -- RN-MAN-03: kilometraje
  perform pg_temp.ok((select km = 100000 from public.km_vehiculo where vehiculo_id = bus) and (select km is null from public.km_vehiculo where vehiculo_id = bus2), 'RN-MAN-03 el kilometraje sale del último servicio si no hay lecturas');
  perform public.registrar_km(bus, '2026-03-20', 999999);
  perform public.registrar_km(bus, '2026-03-20', 104000);
  perform public.registrar_km(bus, '2026-03-01', 500000);
  perform pg_temp.ok((select km = 104000 and fecha_km = '2026-03-20' from public.km_vehiculo where vehiculo_id = bus), 'RN-MAN-03 manda la lectura más reciente, y repetir la del día la corrige');
  perform pg_temp.ok(pg_temp.falla(format('select public.registrar_km(%L, %L, 1)', bus, hoy + 1)) = 'servicio_fecha_futura'
    and pg_temp.falla(format('select public.registrar_km(%L, %L, -1)', bus, hoy)) = 'lectura_km_valida', 'La lectura no es futura ni negativa');

  -- RN-MAN-04: aviso por km
  perform pg_temp.ok(pg_temp.estado('Aceite y filtros') = 'al_dia', 'RN-MAN-04 a 1.000 km está al día');
  perform public.registrar_km(bus, '2026-03-21', 104500);
  perform pg_temp.ok(pg_temp.estado('Aceite y filtros') = 'cerca', 'RN-MAN-04 a 500 km avisa que está cerca');
  perform public.registrar_km(bus, '2026-03-22', 105000);
  perform pg_temp.ok(pg_temp.estado('Aceite y filtros') = 'vencido', 'RN-MAN-04 al llegar al kilometraje está vencido');
  -- RN-MAN-04: aviso por fecha
  s2 := public.guardar_servicio(pg_temp.serv(jsonb_build_object('vehiculo_id', bus2, 'proxima_fecha', hoy + 16)));
  perform pg_temp.ok(pg_temp.estado('Aceite y filtros', bus2) = 'al_dia', 'RN-MAN-04 a 16 días está al día');
  perform public.guardar_servicio(pg_temp.serv(jsonb_build_object('id', s2, 'vehiculo_id', bus2, 'proxima_fecha', hoy + 15)));
  perform pg_temp.ok(pg_temp.estado('Aceite y filtros', bus2) = 'cerca', 'RN-MAN-04 a 15 días avisa que está cerca');
  perform public.guardar_servicio(pg_temp.serv(jsonb_build_object('id', s2, 'vehiculo_id', bus2, 'proxima_fecha', hoy - 1, 'proximo_km', 900000)));
  perform pg_temp.ok(pg_temp.estado('Aceite y filtros', bus2) = 'vencido', 'RN-MAN-04 vence por fecha aunque falte el kilometraje: lo que llegue primero');
  perform public.guardar_servicio(pg_temp.serv(jsonb_build_object('id', s2, 'vehiculo_id', bus2, 'proximo_km', 900000)));
  perform pg_temp.ok(pg_temp.estado('Aceite y filtros', bus2) = 'falta_km', 'Sin kilometraje del bus, lo dice en vez de darlo por bueno');
  insert into public.parametro_operativo (organizacion_id, clave, valor, vigente_desde) values (org, 'km_aviso_mantenimiento', 50, hoy);
  perform public.registrar_km(bus2, hoy, 899900);
  perform pg_temp.ok(pg_temp.estado('Aceite y filtros', bus2) = 'al_dia', 'La anticipación del aviso se cambia en Configuración');

  -- RN-MAN-05: solo cuenta el último de cada tipo
  s3 := public.guardar_servicio(pg_temp.serv('{"fecha_servicio": "2026-03-22", "km": 105000, "proximo_km": 110000}'));
  perform pg_temp.ok(pg_temp.estado('Aceite y filtros') = 'al_dia' and (select count(*) from public.mantenimiento_proximo where vehiculo_id = bus) = 1, 'RN-MAN-05 un servicio nuevo reemplaza el aviso del anterior');
  perform public.guardar_servicio(pg_temp.serv(jsonb_build_object('tipo_id', pg_temp.tipo('Motor'), 'fecha_servicio', '2026-03-23')));
  perform pg_temp.ok(pg_temp.estado('Aceite y filtros') = 'al_dia', 'RN-MAN-05 un servicio de otro tipo no cambia el aviso');
  perform pg_temp.ok(pg_temp.falla(format('select public.anular_servicio(%L, %L)', s3, ' ')) = 'registro_motivo_requerido', 'Anular un servicio exige motivo');
  perform public.anular_servicio(s3, 'No se hizo');
  perform pg_temp.ok(pg_temp.estado('Aceite y filtros') = 'vencido' and not exists (select 1 from public.servicio_detalle where id = s3), 'Al anular un servicio vuelve el aviso del anterior');
  perform pg_temp.ok(pg_temp.falla(format('select public.anular_servicio(%L, %L)', s3, 'x')) = 'servicio_anulado'
    and pg_temp.falla_serv(pg_temp.serv(jsonb_build_object('id', s3))) = 'servicio_anulado', 'Un servicio anulado no se corrige ni se anula otra vez');
  update public.vehiculo set activo = false, motivo_inactivacion = 'prueba' where id = bus2;
  perform pg_temp.ok(pg_temp.estado('Aceite y filtros', bus2) is null, 'Un bus inactivo no genera avisos');

  -- El costo anulado
  perform public.anular_gasto(g, 'x');
  perform pg_temp.ok((select count(*) from public.servicio_detalle where costo is null and tipo_nombre in ('Frenos', 'Llantas')) = 2, 'Si se anula el gasto, el servicio queda sin costo');

  perform pg_temp.ok(pg_temp.falla('update public.servicio_taller set km = 1') = '42501' and pg_temp.falla('delete from public.servicio_taller') = '42501'
    and pg_temp.falla('update public.lectura_km set km = 1') = '42501', 'Servicios y lecturas no se escriben directamente');
  select count(distinct tabla) into n from public.auditoria where tabla in ('servicio_taller', 'lectura_km', 'tipo_mantenimiento') and usuario_id = 'a7000000-0000-0000-0000-000000000001';
  perform pg_temp.ok(n = 3, 'RN-DAT-09 servicios, lecturas y tipos quedan en la auditoría');
  reset role;
end $$;

-- ---------------------------------------------------------------- 2. Aislamiento y roles

do $$
declare
  org uuid := 'aa700000-0000-0000-0000-000000000001'; orgb uuid := 'bb700000-0000-0000-0000-000000000001';
  bus uuid := 'a7100000-0000-0000-0000-000000000001'; busb uuid := 'b7100000-0000-0000-0000-000000000001';
  s uuid; tipob uuid; ta uuid := pg_temp.tipo('Motor'); linea uuid; n int; quien uuid;
begin
  select id, linea_id into s, linea from public.servicio_taller where organizacion_id = org and linea_id is not null;
  select id into tipob from public.tipo_mantenimiento where organizacion_id = orgb and nombre = 'Motor';

  foreach quien in array array['b7000000-0000-0000-0000-000000000001', 'c7000000-0000-0000-0000-000000000001']::uuid[] loop
    perform pg_temp.entrar(quien);
    set local role authenticated;
    select (select count(*) from public.servicio_taller) + (select count(*) from public.lectura_km) + (select count(*) from public.servicio_detalle)
         + (select count(*) from public.mantenimiento_proximo) + (select count(*) from public.km_vehiculo where organizacion_id = org)
         + (select count(*) from public.tipo_mantenimiento where organizacion_id = org) into n;
    perform pg_temp.ok(n = 0, format('RN-ACC-02 %s no ve los servicios ni el kilometraje de A', left(quien::text, 2)));
    perform pg_temp.ok(pg_temp.falla_serv(jsonb_build_object('vehiculo_id', bus, 'tipo_id', ta, 'fecha_servicio', '2026-03-10')) = '42501'
      and pg_temp.falla(format('select public.registrar_km(%L, %L, 1)', bus, '2026-03-10')) = '42501'
      and pg_temp.falla(format('select public.anular_servicio(%L, %L)', s, 'x')) = '42501'
      and pg_temp.falla(format('insert into public.tipo_mantenimiento (organizacion_id, nombre) values (%L, %L)', org, 'Z')) = '42501',
      format('%s no escribe servicios en A', left(quien::text, 2)));
    reset role;
  end loop;

  perform pg_temp.entrar('b7000000-0000-0000-0000-000000000001');
  set local role authenticated;
  perform pg_temp.ok(pg_temp.falla_serv(jsonb_build_object('vehiculo_id', busb, 'tipo_id', ta, 'fecha_servicio', '2026-03-10')) = 'servicio_tipo_fk', 'RN-DAT-07 B no usa un tipo de A');
  perform pg_temp.ok(pg_temp.falla_serv(jsonb_build_object('vehiculo_id', busb, 'tipo_id', tipob, 'fecha_servicio', '2026-03-10', 'proveedor_id', 'a7200000-0000-0000-0000-000000000001')) = 'servicio_proveedor_fk', 'RN-DAT-07 B no usa un taller de A');
  perform pg_temp.ok(pg_temp.falla_serv(jsonb_build_object('vehiculo_id', busb, 'tipo_id', tipob, 'fecha_servicio', '2026-03-10', 'linea_id', linea)) = 'servicio_costo_no_disponible', 'RN-DAT-07 B no enlaza un costo de A');
  perform pg_temp.ok(pg_temp.falla_serv(jsonb_build_object('id', s, 'vehiculo_id', busb, 'tipo_id', tipob, 'fecha_servicio', '2026-03-10')) = '42501', 'B no corrige un servicio de A con un bus suyo');
  reset role;

  set local role anon;
  perform pg_temp.ok(pg_temp.falla('select * from public.servicio_taller') = '42501' and pg_temp.falla('select * from public.lectura_km') = '42501'
    and pg_temp.falla('select * from public.tipo_mantenimiento') = '42501' and pg_temp.falla('select * from public.servicio_detalle') = '42501'
    and pg_temp.falla('select * from public.mantenimiento_proximo') = '42501' and pg_temp.falla('select * from public.km_vehiculo') = '42501', 'RN-ACC-04 anon no lee servicios');
  perform pg_temp.ok(pg_temp.falla_serv('{}') = '42501' and pg_temp.falla(format('select public.registrar_km(%L, %L, 1)', bus, '2026-03-10')) = '42501', 'RN-ACC-04 anon no llama a las funciones');
  reset role;
end $$;

do $$ begin raise notice '=== TODAS LAS PRUEBAS PASARON ==='; end $$;

rollback;
