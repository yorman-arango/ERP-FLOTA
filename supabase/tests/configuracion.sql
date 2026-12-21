-- supabase/tests/configuracion.sql
-- Pruebas del módulo 2, etapa A: afiliación, valores con vigencia, conceptos y pago por viaje.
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

-- Ejecuta un SQL que DEBE fallar y devuelve la restricción violada (o el código del error si no hay restricción).
create or replace function pg_temp.falla(p_sql text)
returns text language plpgsql as $$
declare v_restriccion text; v_codigo text;
begin
  begin
    execute p_sql;
  exception when others then
    get stacked diagnostics v_restriccion = constraint_name, v_codigo = returned_sqlstate;
    return coalesce(nullif(v_restriccion, ''), v_codigo);
  end;
  return 'no falló';
end;
$$;

insert into auth.users (id, email) values
  ('a2000000-0000-0000-0000-000000000001', 'prop.a2@prueba.local'),
  ('b2000000-0000-0000-0000-000000000001', 'prop.b2@prueba.local'),
  ('c2000000-0000-0000-0000-000000000001', 'cond.a2@prueba.local'),
  ('d2000000-0000-0000-0000-000000000001', 'admin.a2@prueba.local');

insert into public.organizacion (id, nombre) values
  ('aa200000-0000-0000-0000-000000000001', 'Org A2'),
  ('bb200000-0000-0000-0000-000000000001', 'Org B2');

insert into public.membresia (organizacion_id, usuario_id, rol) values
  ('aa200000-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000001', 'propietario'),
  ('aa200000-0000-0000-0000-000000000001', 'd2000000-0000-0000-0000-000000000001', 'administrador'),
  ('aa200000-0000-0000-0000-000000000001', 'c2000000-0000-0000-0000-000000000001', 'conductor'),
  ('bb200000-0000-0000-0000-000000000001', 'b2000000-0000-0000-0000-000000000001', 'propietario');

insert into public.vehiculo (id, organizacion_id, placa) values
  ('a2100000-0000-0000-0000-000000000001', 'aa200000-0000-0000-0000-000000000001', 'AAA111'),
  ('a2100000-0000-0000-0000-000000000002', 'aa200000-0000-0000-0000-000000000001', 'AAA222'),
  ('b2100000-0000-0000-0000-000000000001', 'bb200000-0000-0000-0000-000000000001', 'BBB111');

insert into public.conductor (id, organizacion_id, usuario_id, nombre, cedula) values
  ('ca200000-0000-0000-0000-000000000001', 'aa200000-0000-0000-0000-000000000001',
   'c2000000-0000-0000-0000-000000000001', 'Conductor Ficticio', '9001');

insert into public.transportadora (id, nombre) values
  ('ee200000-0000-0000-0000-000000000001', 'Empresa Ficticia Uno'),
  ('ee200000-0000-0000-0000-000000000002', 'Empresa Ficticia Dos');

-- La organización B tiene sus propios datos, que A nunca debe ver.
insert into public.afiliacion (organizacion_id, vehiculo_id, transportadora_id, fecha_inicio) values
  ('bb200000-0000-0000-0000-000000000001', 'b2100000-0000-0000-0000-000000000001', 'ee200000-0000-0000-0000-000000000001', '2026-01-01');
insert into public.parametro_operativo (organizacion_id, transportadora_id, clave, valor, vigente_desde) values
  ('bb200000-0000-0000-0000-000000000001', 'ee200000-0000-0000-0000-000000000001', 'pasaje', 7777, '2026-01-01');

-- ---------------------------------------------------------------- 1. Propietario

do $$
declare
  org  constant uuid := 'aa200000-0000-0000-0000-000000000001';
  orgb constant uuid := 'bb200000-0000-0000-0000-000000000001';
  bus  constant uuid := 'a2100000-0000-0000-0000-000000000001';
  bus2 constant uuid := 'a2100000-0000-0000-0000-000000000002';
  e1   constant uuid := 'ee200000-0000-0000-0000-000000000001';
  e2   constant uuid := 'ee200000-0000-0000-0000-000000000002';
  n int; filas int; v_texto text;
begin
  perform pg_temp.entrar('a2000000-0000-0000-0000-000000000001');
  set local role authenticated;

  -- Configuración inicial
  select count(*) into n from public.concepto where codigo is not null;
  perform pg_temp.ok(n = 9, 'Una organización nueva nace con sus 9 conceptos (y solo ve los suyos)');
  perform pg_temp.ok(public.parametro_vigente(org, null, 'tolerancia_cuadre', '2026-10-01') = 999,
    'Una organización nueva nace con la tolerancia de cuadre');

  -- Transportadora: catálogo de solo lectura
  select count(*) into n from public.transportadora where nombre = 'Transportes Medellín';
  perform pg_temp.ok(n = 1, 'El catálogo de transportadoras es visible');
  perform pg_temp.ok(pg_temp.falla($q$insert into public.transportadora (nombre) values ('X')$q$) = '42501',
    'Un usuario no puede agregar transportadoras');

  -- Afiliación (RN-CFG-01)
  insert into public.afiliacion (organizacion_id, vehiculo_id, transportadora_id, fecha_inicio, fecha_fin)
  values (org, bus, e1, '2026-01-01', '2026-06-30'), (org, bus, e2, '2026-07-01', null);
  perform pg_temp.ok(public.transportadora_vigente(bus, '2026-06-30') = e1, 'RN-CFG-01 último día en la primera empresa');
  perform pg_temp.ok(public.transportadora_vigente(bus, '2026-07-01') = e2, 'RN-CFG-01 primer día en la segunda empresa');
  perform pg_temp.ok(public.transportadora_vigente(bus, '2025-12-31') is null, 'RN-CFG-01 antes de afiliarse no hay empresa');
  perform pg_temp.ok(public.transportadora_vigente(bus2, '2026-07-01') is null, 'Un bus sin afiliación es válido');
  perform pg_temp.ok(pg_temp.falla(format(
    'insert into public.afiliacion (organizacion_id, vehiculo_id, transportadora_id, fecha_inicio) values (%L, %L, %L, %L)',
    org, bus, e1, '2026-06-30')) = 'afiliacion_sin_traslape', 'RN-CFG-01 un bus no puede estar en dos empresas a la vez');
  perform pg_temp.ok(pg_temp.falla(format(
    'insert into public.afiliacion (organizacion_id, vehiculo_id, transportadora_id, fecha_inicio, fecha_fin) values (%L, %L, %L, %L, %L)',
    org, bus2, e1, '2026-06-30', '2026-06-01')) = 'afiliacion_fechas_validas', 'La fecha de fin no puede ser anterior al inicio');
  perform pg_temp.ok(pg_temp.falla(format(
    'insert into public.afiliacion (organizacion_id, vehiculo_id, transportadora_id, fecha_inicio, fecha_fin) values (%L, %L, %L, %L, %L)',
    org, 'b2100000-0000-0000-0000-000000000001', e1, '2025-01-01', '2025-02-01')) = 'afiliacion_vehiculo_fk',
    'No se puede afiliar un bus de otra organización');
  perform pg_temp.ok(pg_temp.falla('delete from public.afiliacion') = '42501', 'Las afiliaciones no se borran');

  -- Valores con vigencia (RN-CFG-02)
  insert into public.parametro_operativo (organizacion_id, transportadora_id, clave, valor, vigente_desde) values
    (org, e1, 'pasaje', 2000, '2026-01-01'),
    (org, e1, 'pasaje', 2500, '2026-03-01'),
    (org, e1, 'pasaje', 9000, '2999-01-01');
  perform pg_temp.ok(public.parametro_vigente(org, e1, 'pasaje', '2026-02-28') = 2000, 'RN-CFG-02 antes del cambio rige el valor viejo');
  perform pg_temp.ok(public.parametro_vigente(org, e1, 'pasaje', '2026-03-01') = 2500, 'RN-CFG-02 el día del cambio rige el nuevo');
  perform pg_temp.ok(public.parametro_vigente(org, e1, 'pasaje', '2025-12-31') is null, 'RN-CFG-02 sin valor vigente devuelve null, no cero');
  perform pg_temp.ok(public.parametro_vigente(org, e2, 'pasaje', '2026-03-01') is null, 'RN-CFG-03 el valor de una empresa no se usa en otra');
  select string_agg(estado, ',' order by vigente_desde) into v_texto from public.parametro_detalle where clave = 'pasaje';
  perform pg_temp.ok(v_texto = 'anterior,vigente,programado', 'El estado de cada valor se calcula');
  perform pg_temp.ok(pg_temp.falla(format(
    'insert into public.parametro_operativo (organizacion_id, transportadora_id, clave, valor, vigente_desde) values (%L, %L, %L, 1, %L)',
    org, e1, 'pasaje', '2026-03-01')) = 'parametro_fecha_unica', 'RN-CFG-02 no hay dos valores desde la misma fecha');
  perform pg_temp.ok(pg_temp.falla(format(
    'insert into public.parametro_operativo (organizacion_id, clave, valor, vigente_desde) values (%L, %L, 1, %L)',
    org, 'tolerancia_cuadre', '2000-01-01')) = 'parametro_fecha_unica', 'Tampoco dos tolerancias desde la misma fecha');
  perform pg_temp.ok(pg_temp.falla(format(
    'insert into public.parametro_operativo (organizacion_id, clave, valor, vigente_desde) values (%L, %L, 1, %L)',
    org, 'pasaje', '2026-05-01')) = 'parametro_empresa_segun_clave', 'RN-CFG-03 el pasaje exige empresa');
  perform pg_temp.ok(pg_temp.falla(format(
    'insert into public.parametro_operativo (organizacion_id, transportadora_id, clave, valor, vigente_desde) values (%L, %L, %L, -1, %L)',
    org, e1, 'alistada', '2026-05-01')) = 'parametro_valor_no_negativo', 'Un valor no puede ser negativo');

  -- Conceptos (RN-CFG-04)
  insert into public.concepto (organizacion_id, nombre) values (org, 'Parqueadero');
  perform pg_temp.ok(true, 'El propietario agrega un concepto propio');
  perform pg_temp.ok(pg_temp.falla(format('insert into public.concepto (organizacion_id, nombre) values (%L, %L)', org, 'PARQUEADERO'))
    = 'concepto_nombre_unico', 'RN-CFG-04 no se repite un concepto aunque cambien las mayúsculas');
  perform pg_temp.ok(pg_temp.falla(format('insert into public.concepto (organizacion_id, nombre, codigo) values (%L, %L, %L)', org, 'Y', 'y'))
    = '42501', 'El código de un concepto solo lo asigna el sistema');
  perform pg_temp.ok(pg_temp.falla($q$update public.concepto set activo = false where codigo = 'sueldo'$q$)
    = 'concepto_basico_activo', 'Sueldo y alistada no se pueden inactivar');
  update public.concepto set activo = false where codigo = 'rifa';
  get diagnostics filas = row_count;
  perform pg_temp.ok(filas = 1, 'Los demás conceptos sí se pueden inactivar');
  perform pg_temp.ok(pg_temp.falla('delete from public.concepto') = '42501', 'Los conceptos no se borran');

  -- Pago por viaje
  insert into public.asignacion (organizacion_id, vehiculo_id, conductor_id, fecha_inicio, valor_por_viaje)
  values (org, bus, 'ca200000-0000-0000-0000-000000000001', '2026-01-01', 1000);
  select valor_por_viaje into n from public.asignacion_detalle where vehiculo_id = bus;
  perform pg_temp.ok(n = 1000, 'La asignación guarda el valor por viaje');
  perform pg_temp.ok(pg_temp.falla('update public.asignacion set valor_por_viaje = -1') = 'asignacion_valor_por_viaje_check',
    'El valor por viaje no puede ser negativo');

  -- Aislamiento
  select count(*) into n from public.afiliacion where organizacion_id = orgb;
  perform pg_temp.ok(n = 0, 'A no ve afiliaciones de B');
  select count(*) into n from public.afiliacion_detalle where organizacion_id = orgb;
  perform pg_temp.ok(n = 0, 'A no ve afiliaciones de B por la vista');
  select count(*) into n from public.parametro_operativo where organizacion_id = orgb;
  perform pg_temp.ok(n = 0, 'A no ve valores de B');
  select count(*) into n from public.parametro_detalle where organizacion_id = orgb;
  perform pg_temp.ok(n = 0, 'A no ve valores de B por la vista');
  select count(*) into n from public.concepto where organizacion_id = orgb;
  perform pg_temp.ok(n = 0, 'A no ve conceptos de B');
  perform pg_temp.ok(public.parametro_vigente(orgb, e1, 'pasaje', '2026-05-01') is null, 'A no obtiene valores de B por la función');
  perform pg_temp.ok(public.transportadora_vigente('b2100000-0000-0000-0000-000000000001', '2026-05-01') is null,
    'A no obtiene la empresa de un bus de B por la función');
  perform pg_temp.ok(pg_temp.falla(format(
    'insert into public.afiliacion (organizacion_id, vehiculo_id, transportadora_id, fecha_inicio, fecha_fin) values (%L, %L, %L, %L, %L)',
    orgb, 'b2100000-0000-0000-0000-000000000001', e1, '2025-01-01', '2025-02-01')) = '42501', 'A no escribe afiliaciones en B');
  perform pg_temp.ok(pg_temp.falla(format(
    'insert into public.parametro_operativo (organizacion_id, transportadora_id, clave, valor, vigente_desde) values (%L, %L, %L, 1, %L)',
    orgb, e1, 'alistada', '2026-01-01')) = '42501', 'A no escribe valores en B');
  perform pg_temp.ok(pg_temp.falla(format('insert into public.concepto (organizacion_id, nombre) values (%L, %L)', orgb, 'Z'))
    = '42501', 'A no escribe conceptos en B');
  perform pg_temp.ok(pg_temp.falla(format('select public.configuracion_inicial(%L)', orgb)) = '42501',
    'La configuración inicial no se puede llamar desde la app');

  -- Quitar un valor digitado por error queda en la auditoría
  delete from public.parametro_operativo where valor = 9000;
  select count(*) into n from public.auditoria where tabla = 'parametro_operativo' and accion = 'DELETE' and (antes ->> 'valor') = '9000';
  perform pg_temp.ok(n = 1, 'RN-DAT-09 quitar un valor queda en la auditoría');

  reset role;
end $$;

-- ---------------------------------------------------------------- 2. Administrador y conductor

do $$
declare n int;
begin
  perform pg_temp.entrar('d2000000-0000-0000-0000-000000000001');
  set local role authenticated;
  insert into public.parametro_operativo (organizacion_id, transportadora_id, clave, valor, vigente_desde)
  values ('aa200000-0000-0000-0000-000000000001', 'ee200000-0000-0000-0000-000000000001', 'alistada', 500, '2026-01-01');
  perform pg_temp.ok(true, 'El administrador puede configurar valores');
  reset role;
end $$;

do $$
declare n int;
begin
  perform pg_temp.entrar('c2000000-0000-0000-0000-000000000001');
  set local role authenticated;
  select (select count(*) from public.afiliacion) + (select count(*) from public.parametro_operativo)
       + (select count(*) from public.concepto) + (select count(*) from public.parametro_detalle)
       + (select count(*) from public.afiliacion_detalle) into n;
  perform pg_temp.ok(n = 0, 'RN-ACC-02 el conductor no ve afiliaciones, valores ni conceptos');
  perform pg_temp.ok(pg_temp.falla(
    $q$insert into public.concepto (organizacion_id, nombre) values ('aa200000-0000-0000-0000-000000000001', 'W')$q$) = '42501',
    'El conductor no puede crear conceptos');
  reset role;
end $$;

-- ---------------------------------------------------------------- 3. Anónimo

do $$
begin
  set local role anon;
  perform pg_temp.ok(pg_temp.falla('select * from public.transportadora') = '42501', 'RN-ACC-04 anon no lee transportadoras');
  perform pg_temp.ok(pg_temp.falla('select * from public.afiliacion') = '42501', 'RN-ACC-04 anon no lee afiliaciones');
  perform pg_temp.ok(pg_temp.falla('select * from public.parametro_operativo') = '42501', 'RN-ACC-04 anon no lee valores');
  perform pg_temp.ok(pg_temp.falla('select * from public.concepto') = '42501', 'RN-ACC-04 anon no lee conceptos');
  perform pg_temp.ok(pg_temp.falla('select * from public.parametro_detalle') = '42501', 'RN-ACC-04 anon no lee la vista de valores');
  perform pg_temp.ok(pg_temp.falla('select * from public.afiliacion_detalle') = '42501', 'RN-ACC-04 anon no lee la vista de afiliaciones');
  reset role;
end $$;

do $$ begin raise notice '=== TODAS LAS PRUEBAS PASARON ==='; end $$;

rollback;
