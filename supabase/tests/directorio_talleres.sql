-- supabase/tests/directorio_talleres.sql
-- Pruebas del directorio de talleres.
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
  select id from public.tipo_mantenimiento where nombre = p_nombre and organizacion_id = 'aa160000-0000-0000-0000-000000000001';
$$;
create or replace function pg_temp.cat(p_codigo text)
returns uuid language sql stable as $$
  select id from public.categoria_gasto where codigo = p_codigo and organizacion_id = 'aa160000-0000-0000-0000-000000000001';
$$;

-- Cambio de aceite del bus 1, sin costo.
create or replace function pg_temp.serv(p_cambios jsonb default '{}')
returns jsonb language sql stable as $$
  select jsonb_build_object('vehiculo_id', 'a1610000-0000-0000-0000-000000000001', 'tipo_id', pg_temp.tipo('Aceite y filtros'),
    'fecha_servicio', '2026-03-10') || p_cambios;
$$;
create or replace function pg_temp.falla_serv(p jsonb)
returns text language sql as $$ select pg_temp.falla(format('select public.guardar_servicio(%L::jsonb)', p)); $$;

insert into auth.users (id, email) values
  ('a1600000-0000-0000-0000-000000000001', 'prop.a16@prueba.local'),
  ('b1600000-0000-0000-0000-000000000001', 'prop.b16@prueba.local'),
  ('c1600000-0000-0000-0000-000000000001', 'cond.a16@prueba.local');
insert into public.organizacion (id, nombre) values
  ('aa160000-0000-0000-0000-000000000001', 'Org A16'),
  ('bb160000-0000-0000-0000-000000000001', 'Org B16');
insert into public.membresia (organizacion_id, usuario_id, rol) values
  ('aa160000-0000-0000-0000-000000000001', 'a1600000-0000-0000-0000-000000000001', 'propietario'),
  ('aa160000-0000-0000-0000-000000000001', 'c1600000-0000-0000-0000-000000000001', 'conductor'),
  ('bb160000-0000-0000-0000-000000000001', 'b1600000-0000-0000-0000-000000000001', 'propietario');
insert into public.vehiculo (id, organizacion_id, placa) values
  ('a1610000-0000-0000-0000-000000000001', 'aa160000-0000-0000-0000-000000000001', 'AAA161'),
  ('a1610000-0000-0000-0000-000000000002', 'aa160000-0000-0000-0000-000000000001', 'AAA162'),
  ('b1610000-0000-0000-0000-000000000001', 'bb160000-0000-0000-0000-000000000001', 'BBB161');
insert into public.proveedor (id, organizacion_id, nombre) values
  ('a1620000-0000-0000-0000-000000000001', 'aa160000-0000-0000-0000-000000000001', 'Taller Uno');
insert into public.conductor (id, organizacion_id, usuario_id, nombre, cedula) values
  ('ca160000-0000-0000-0000-000000000001', 'aa160000-0000-0000-0000-000000000001', 'c1600000-0000-0000-0000-000000000001', 'Conductor Ficticio', '9161');
insert into public.asignacion (organizacion_id, vehiculo_id, conductor_id, fecha_inicio) values
  ('aa160000-0000-0000-0000-000000000001', 'a1610000-0000-0000-0000-000000000001', 'ca160000-0000-0000-0000-000000000001', '2026-01-01');

-- ---------------------------------------------------------------- 1. Datos, servicios y gasto

do $$
declare
  org uuid := 'aa160000-0000-0000-0000-000000000001'; uno uuid := 'a1620000-0000-0000-0000-000000000001';
  bus uuid := 'a1610000-0000-0000-0000-000000000001';
  t public.taller_detalle; dos uuid; gas uuid; ser uuid; lin uuid; reg uuid;
begin
  perform pg_temp.entrar('a1600000-0000-0000-0000-000000000001');
  set local role authenticated;

  perform pg_temp.ok((select count(*) from public.taller_detalle) = 0, 'Un proveedor que no es taller no sale en el directorio');
  update public.proveedor set es_taller = true, contacto = 'Persona Ficticia', direccion = 'Calle 1', trabajos = 'Frenos', notas = 'Abre sábados' where id = uno;
  insert into public.proveedor (organizacion_id, nombre, es_taller, contacto, direccion, trabajos, notas)
    values (org, 'Taller Dos', true, 'Otra', 'Calle 2', 'Llantas', 'x') returning id into dos;
  select * into t from public.taller_detalle where id = uno;
  perform pg_temp.ok(t.contacto = 'Persona Ficticia' and t.direccion = 'Calle 1' and t.trabajos = 'Frenos' and t.notas = 'Abre sábados'
    and t.servicios = 0 and t.ultimo_servicio is null and t.gastado = 0 and t.pendiente = 0, 'El taller guarda sus datos y empieza en cero');

  -- Un gasto que paga dos trabajos
  perform public.guardar_servicio(pg_temp.serv(jsonb_build_object('proveedor_id', uno,
    'gasto_nuevo', jsonb_build_object('categoria_id', pg_temp.cat('mantenimiento'), 'valor', 100000, 'fecha_caja', '2026-03-10'))));
  gas := (select gasto_id from public.servicio_taller where proveedor_id = uno);
  ser := public.guardar_servicio(pg_temp.serv(jsonb_build_object('proveedor_id', uno, 'tipo_id', pg_temp.tipo('Frenos'), 'gasto_id', gas, 'fecha_servicio', '2026-03-12')));
  select * into t from public.taller_detalle where id = uno;
  perform pg_temp.ok(t.servicios = 2 and t.ultimo_servicio = '2026-03-12' and t.gastado = 100000, 'RN-MAN-06 un gasto que pagó dos trabajos cuenta una vez');

  -- Gasto directo al taller, sin servicio, y todavía por pagar
  perform public.guardar_gasto(jsonb_build_object('organizacion_id', org, 'vehiculo_id', bus, 'categoria_id', pg_temp.cat('mantenimiento'),
    'valor', 40000, 'proveedor_id', uno, 'fecha_servicio', '2026-03-15', 'fecha_caja', null));
  select * into t from public.taller_detalle where id = uno;
  perform pg_temp.ok(t.gastado = 140000 and t.pendiente = 40000 and t.servicios = 2, 'RN-MAN-06 también cuenta lo comprado sin registrar un servicio, y lo que se debe');

  -- Pagado en el recibo: la línea no tiene proveedor
  reg := public.guardar_registro_diario(jsonb_build_object('vehiculo_id', bus, 'fecha_servicio', '2026-03-16', 'estado_dia', 'trabajo',
    'conductor_id', 'ca160000-0000-0000-0000-000000000001', 'pasajeros', 1, 'viajes', 1, 'total_recibo', 9000, 'neto_recibo', 0, 'sin_tanqueo', true,
    'lineas', jsonb_build_array(jsonb_build_object('concepto_id', (select id from public.concepto where codigo = 'varios' and organizacion_id = org), 'sentido', 'descuento', 'valor', 9000))));
  lin := (select id from public.registro_diario_linea where registro_id = reg);
  perform public.guardar_servicio(pg_temp.serv(jsonb_build_object('proveedor_id', dos, 'linea_id', lin, 'fecha_servicio', '2026-03-16')));
  select * into t from public.taller_detalle where id = dos;
  perform pg_temp.ok(t.gastado = 9000 and t.servicios = 1, 'RN-MAN-06 lo pagado en el recibo cuenta para el taller del servicio');

  -- El gasto es de su proveedor, aunque el servicio diga otro taller
  perform public.guardar_servicio(pg_temp.serv(jsonb_build_object('proveedor_id', dos, 'gasto_id', gas, 'fecha_servicio', '2026-03-17')));
  perform pg_temp.ok((select sum(gastado) from public.taller_detalle) = 149000, 'RN-MAN-06 un mismo gasto no se cuenta en dos talleres');

  perform public.anular_servicio(ser, 'prueba');
  perform public.anular_registro_diario(reg, 'prueba');
  select * into t from public.taller_detalle where id = uno;
  perform pg_temp.ok(t.servicios = 1 and t.ultimo_servicio = '2026-03-10' and t.gastado = 140000
    and (select gastado from public.taller_detalle where id = dos) = 0, 'Lo anulado no cuenta');
  reset role;
end $$;

-- ---------------------------------------------------------------- 2. Aislamiento

do $$
declare
  quien uuid; n int;
begin
  foreach quien in array array['b1600000-0000-0000-0000-000000000001', 'c1600000-0000-0000-0000-000000000001']::uuid[] loop
    perform pg_temp.entrar(quien);
    set local role authenticated;
    perform pg_temp.ok((select count(*) from public.taller_detalle) = 0, format('%s no ve los talleres de A', left(quien::text, 2)));
    update public.proveedor set notas = 'intruso' where organizacion_id = 'aa160000-0000-0000-0000-000000000001';
    get diagnostics n = row_count;
    perform pg_temp.ok(n = 0, format('%s no edita los talleres de A', left(quien::text, 2)));
    reset role;
  end loop;
  set local role anon;
  perform pg_temp.ok(pg_temp.falla('select * from public.taller_detalle') = '42501', 'RN-ACC-04 anon no lee el directorio');
  reset role;
end $$;

do $$ begin raise notice '=== TODAS LAS PRUEBAS PASARON ==='; end $$;

rollback;
