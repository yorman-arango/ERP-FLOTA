-- supabase/tests/aislamiento_y_reglas.sql
-- Pruebas del módulo 1: aislamiento entre organizaciones, roles y reglas de integridad.
--
-- Cómo correrlo:
--   * Local con Supabase CLI:  psql "$(supabase status -o env | grep DB_URL | cut -d= -f2 | tr -d '"')" -f supabase/tests/aislamiento_y_reglas.sql
--   * Proyecto de PRUEBAS en la nube: pegarlo en el SQL Editor de Supabase.
--   * NUNCA contra producción.
--
-- Todo ocurre dentro de una transacción que termina en ROLLBACK: no deja datos.
-- Si una comprobación falla, la ejecución se detiene con un error que dice cuál.
-- Si termina sin error, verás una línea "OK" por comprobación y al final "TODAS LAS PRUEBAS PASARON".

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

-- ---------------------------------------------------------------- datos de prueba (como superusuario)
-- Org A: usuario A (propietario) y usuario C (conductor).  Org B: usuario B (propietario).

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'prop.a@prueba.local'),
  ('b0000000-0000-0000-0000-000000000001', 'prop.b@prueba.local'),
  ('c0000000-0000-0000-0000-000000000001', 'cond.a@prueba.local');

insert into public.organizacion (id, nombre) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Org A'),
  ('bbbbbbbb-0000-0000-0000-000000000001', 'Org B');

insert into public.membresia (organizacion_id, usuario_id, rol) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'propietario'),
  ('bbbbbbbb-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'propietario'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'conductor');

insert into public.vehiculo (id, organizacion_id, placa, movil) values
  ('a1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ABC123', '101'),
  ('a1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'DEF456', '102'),
  -- Misma placa que A1 pero en OTRA organización: debe permitirse.
  ('b1000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001', 'ABC123', '201');

insert into public.conductor (id, organizacion_id, usuario_id, nombre, cedula) values
  ('ca000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001',
     'c0000000-0000-0000-0000-000000000001', 'Conductor Uno', '1001'),
  ('ca000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001',
     null, 'Conductor Dos', '1002'),
  ('cb000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001',
     null, 'Conductor B', '2001');

-- El conductor Uno maneja el vehículo A1 desde hace meses (asignación vigente).
insert into public.asignacion (organizacion_id, vehiculo_id, conductor_id, rol, fecha_inicio, salario_mensual, comision_por_pasajero)
values ('aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001',
        'ca000000-0000-0000-0000-000000000001', 'principal', '2026-01-01', 1500000, 120);

-- ---------------------------------------------------------------- 1. Aislamiento entre organizaciones

do $$
declare n int; filas int;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', 'a0000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into n from public.vehiculo;
  perform pg_temp.ok(n = 2, 'Usuario A ve solo los 2 vehículos de su organización');

  select count(*) into n from public.vehiculo where organizacion_id = 'bbbbbbbb-0000-0000-0000-000000000001';
  perform pg_temp.ok(n = 0, 'Usuario A no ve ningún vehículo de la organización B');

  select count(*) into n from public.conductor where organizacion_id = 'bbbbbbbb-0000-0000-0000-000000000001';
  perform pg_temp.ok(n = 0, 'Usuario A no ve conductores de la organización B');

  select count(*) into n from public.organizacion;
  perform pg_temp.ok(n = 1, 'Usuario A ve únicamente su organización');

  select count(*) into n from public.membresia where organizacion_id = 'bbbbbbbb-0000-0000-0000-000000000001';
  perform pg_temp.ok(n = 0, 'Usuario A no ve miembros de la organización B');

  -- Escritura cruzada: insertar en la organización B debe ser rechazado.
  begin
    insert into public.vehiculo (organizacion_id, placa)
    values ('bbbbbbbb-0000-0000-0000-000000000001', 'HAK999');
    raise exception 'FALLO: el usuario A pudo insertar un vehículo en la organización B';
  exception when insufficient_privilege then
    perform pg_temp.ok(true, 'Usuario A no puede insertar vehículos en la organización B (RLS)');
  end;

  update public.vehiculo set movil = 'HACK' where id = 'b1000000-0000-0000-0000-000000000001';
  get diagnostics filas = row_count;
  perform pg_temp.ok(filas = 0, 'Usuario A no puede modificar vehículos de la organización B');

  delete from public.vehiculo where id = 'b1000000-0000-0000-0000-000000000001';
  get diagnostics filas = row_count;
  perform pg_temp.ok(filas = 0, 'Usuario A no puede borrar vehículos de la organización B');

  reset role;
end $$;

do $$
declare n int;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', 'b0000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into n from public.vehiculo;
  perform pg_temp.ok(n = 1, 'Usuario B ve solo su vehículo (la placa repetida de otra organización no se mezcla)');

  select count(*) into n from public.asignacion;
  perform pg_temp.ok(n = 0, 'Usuario B no ve asignaciones de la organización A');

  reset role;
end $$;

-- ---------------------------------------------------------------- 2. Rol conductor: mínimo privilegio

do $$
declare n int; filas int;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', 'c0000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into n from public.vehiculo;
  perform pg_temp.ok(n = 1, 'El conductor ve únicamente el vehículo que tiene asignado');

  select count(*) into n from public.vehiculo where id = 'a1000000-0000-0000-0000-000000000002';
  perform pg_temp.ok(n = 0, 'El conductor no ve otros vehículos de su propia organización');

  select count(*) into n from public.asignacion;
  perform pg_temp.ok(n = 0, 'El conductor no puede ver asignaciones (contienen salario y comisión)');

  select count(*) into n from public.conductor;
  perform pg_temp.ok(n = 1, 'El conductor ve solo su propia ficha');

  select count(*) into n from public.membresia;
  perform pg_temp.ok(n = 1, 'El conductor ve solo su propia membresía');

  select count(*) into n from public.auditoria;
  perform pg_temp.ok(n = 0, 'El conductor no puede leer la auditoría');

  begin
    insert into public.vehiculo (organizacion_id, placa)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'NEW111');
    raise exception 'FALLO: el conductor pudo crear un vehículo';
  exception when insufficient_privilege then
    perform pg_temp.ok(true, 'El conductor no puede crear vehículos');
  end;

  update public.vehiculo set movil = 'X' where id = 'a1000000-0000-0000-0000-000000000001';
  get diagnostics filas = row_count;
  perform pg_temp.ok(filas = 0, 'El conductor no puede modificar vehículos');

  reset role;
end $$;

-- ---------------------------------------------------------------- 3. Reglas de integridad

do $$
declare v_placa text;
begin
  -- Placa normalizada automáticamente.
  insert into public.vehiculo (organizacion_id, placa)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'xyz 789') returning placa into v_placa;
  perform pg_temp.ok(v_placa = 'XYZ789', 'La placa se guarda en forma canónica (''xyz 789'' -> ''XYZ789'')');

  -- Placa duplicada dentro de la misma organización.
  begin
    insert into public.vehiculo (organizacion_id, placa)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'abc-123');
    raise exception 'FALLO: se permitió una placa duplicada en la misma organización';
  exception when unique_violation then
    perform pg_temp.ok(true, 'No se permite repetir la placa dentro de una organización (incluso escrita distinto)');
  end;

  -- Vehículo inactivo sin motivo.
  begin
    insert into public.vehiculo (organizacion_id, placa, activo)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'INA000', false);
    raise exception 'FALLO: se permitió inactivar un vehículo sin motivo';
  exception when check_violation then
    perform pg_temp.ok(true, 'Un vehículo inactivo exige motivo de inactivación');
  end;

  -- Cédula duplicada y canónica.
  begin
    insert into public.conductor (organizacion_id, nombre, cedula)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'Repetido', '1.001');
    raise exception 'FALLO: se permitió una cédula duplicada';
  exception when unique_violation then
    perform pg_temp.ok(true, 'No se permite repetir la cédula dentro de una organización (''1.001'' = ''1001'')');
  end;
end $$;

do $$
begin
  -- Vehículo A2: ciclo de asignaciones sin traslape.
  insert into public.asignacion (organizacion_id, vehiculo_id, conductor_id, rol, fecha_inicio, fecha_fin)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002',
          'ca000000-0000-0000-0000-000000000001', 'principal', '2026-01-01', '2026-05-31');

  insert into public.asignacion (organizacion_id, vehiculo_id, conductor_id, rol, fecha_inicio)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002',
          'ca000000-0000-0000-0000-000000000002', 'principal', '2026-06-01');
  perform pg_temp.ok(true, 'Dos asignaciones principales consecutivas (sin traslape) se aceptan');

  -- Un secundario puede coexistir con el principal.
  insert into public.asignacion (organizacion_id, vehiculo_id, conductor_id, rol, fecha_inicio)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002',
          'ca000000-0000-0000-0000-000000000001', 'secundario', '2026-06-01');
  perform pg_temp.ok(true, 'Un conductor secundario puede coexistir con el principal');

  -- Traslape de principales en el mismo vehículo.
  begin
    insert into public.asignacion (organizacion_id, vehiculo_id, conductor_id, rol, fecha_inicio, fecha_fin)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002',
            'ca000000-0000-0000-0000-000000000001', 'principal', '2026-03-01', '2026-07-01');
    raise exception 'FALLO: se permitió traslapar dos conductores principales';
  exception when exclusion_violation then
    perform pg_temp.ok(true, 'No se permiten dos conductores principales con fechas traslapadas en un vehículo');
  end;

  -- Fechas invertidas.
  begin
    insert into public.asignacion (organizacion_id, vehiculo_id, conductor_id, rol, fecha_inicio, fecha_fin)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001',
            'ca000000-0000-0000-0000-000000000002', 'secundario', '2026-09-01', '2026-08-01');
    raise exception 'FALLO: se permitió una asignación con fecha_fin anterior a fecha_inicio';
  exception when check_violation then
    perform pg_temp.ok(true, 'fecha_fin no puede ser anterior a fecha_inicio');
  end;

  -- Enlace entre organizaciones distintas (vehículo de B, conductor de A).
  begin
    insert into public.asignacion (organizacion_id, vehiculo_id, conductor_id, fecha_inicio)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'b1000000-0000-0000-0000-000000000001',
            'ca000000-0000-0000-0000-000000000001', '2026-01-01');
    raise exception 'FALLO: se permitió enlazar un vehículo de otra organización';
  exception when foreign_key_violation then
    perform pg_temp.ok(true, 'Es imposible asignar un vehículo de otra organización (clave foránea compuesta)');
  end;

  -- Dinero negativo.
  begin
    insert into public.asignacion (organizacion_id, vehiculo_id, conductor_id, rol, fecha_inicio, salario_mensual)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001',
            'ca000000-0000-0000-0000-000000000002', 'secundario', '2026-01-01', -5);
    raise exception 'FALLO: se permitió un salario negativo';
  exception when check_violation then
    perform pg_temp.ok(true, 'El salario no puede ser negativo');
  end;
end $$;

-- ---------------------------------------------------------------- 4. Auditoría

do $$
declare n int;
begin
  -- Las operaciones anteriores deben haber dejado rastro (disparado por triggers).
  select count(*) into n from public.auditoria
  where organizacion_id = 'aaaaaaaa-0000-0000-0000-000000000001' and tabla = 'vehiculo' and accion = 'INSERT';
  perform pg_temp.ok(n >= 3, 'Cada vehículo creado quedó registrado en la auditoría');

  begin
    update public.auditoria set tabla = 'manipulado';
    raise exception 'FALLO: se pudo modificar la auditoría';
  exception when insufficient_privilege then
    perform pg_temp.ok(true, 'La auditoría no se puede modificar');
  end;

  begin
    delete from public.auditoria;
    raise exception 'FALLO: se pudo borrar la auditoría';
  exception when insufficient_privilege then
    perform pg_temp.ok(true, 'La auditoría no se puede borrar');
  end;

  begin
    truncate public.auditoria;
    raise exception 'FALLO: se pudo vaciar la auditoría';
  exception when insufficient_privilege then
    perform pg_temp.ok(true, 'La auditoría no se puede vaciar');
  end;
end $$;

do $$
declare n int; n_b int;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', 'a0000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into n from public.auditoria;
  select count(*) into n_b from public.auditoria where organizacion_id = 'bbbbbbbb-0000-0000-0000-000000000001';
  perform pg_temp.ok(n > 0, 'El propietario puede leer la auditoría de su organización');
  perform pg_temp.ok(n_b = 0, 'El propietario no ve la auditoría de otra organización');

  reset role;
end $$;

-- ---------------------------------------------------------------- 5. Alta de organización por RPC

do $$
declare v_org uuid; v_rol public.rol_membresia;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', 'a0000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
  set local role authenticated;

  v_org := public.crear_organizacion('Org Nueva');
  select rol into v_rol from public.membresia where organizacion_id = v_org;
  perform pg_temp.ok(v_rol = 'propietario', 'crear_organizacion deja al usuario como propietario de la nueva organización');

  reset role;

  -- Sin sesión (anon) no se puede ejecutar.
  set local role anon;
  begin
    perform public.crear_organizacion('Intento anónimo');
    raise exception 'FALLO: un usuario anónimo pudo crear una organización';
  exception when insufficient_privilege then
    perform pg_temp.ok(true, 'Un usuario anónimo no puede crear organizaciones');
  end;
  reset role;

  -- Autenticado pero sin sub en el token.
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.crear_organizacion('Intento sin usuario');
    raise exception 'FALLO: se creó una organización sin usuario identificado';
  exception when invalid_authorization_specification then
    perform pg_temp.ok(true, 'No se crea una organización sin un usuario identificado');
  end;
  reset role;
end $$;

do $$ begin raise notice '=== TODAS LAS PRUEBAS PASARON ==='; end $$;

rollback;
