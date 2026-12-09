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

-- ---------------------------------------------------------------- 6. Vista asignacion_detalle (estado calculado)

-- Una asignación que empieza en el futuro (como superusuario).
insert into public.asignacion (organizacion_id, vehiculo_id, conductor_id, rol, fecha_inicio)
values ('aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001',
        'ca000000-0000-0000-0000-000000000002', 'secundario', '2099-01-01');

do $$
declare n int; v_estado text; v_placa text; v_nombre text;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', 'a0000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into n from public.asignacion_detalle;
  perform pg_temp.ok(n = (select count(*) from public.asignacion), 'El propietario ve en la vista las mismas asignaciones que en la tabla');

  select estado, placa, conductor_nombre into v_estado, v_placa, v_nombre
  from public.asignacion_detalle
  where vehiculo_id = 'a1000000-0000-0000-0000-000000000001' and rol = 'principal';
  perform pg_temp.ok(v_estado = 'vigente', 'Asignación sin fecha de fin y ya iniciada: estado «vigente»');
  perform pg_temp.ok(v_placa = 'ABC123' and v_nombre = 'Conductor Uno', 'La vista trae placa y nombre leídos por id');

  select estado into v_estado from public.asignacion_detalle
  where vehiculo_id = 'a1000000-0000-0000-0000-000000000002' and rol = 'principal' and fecha_fin = '2026-05-31';
  perform pg_temp.ok(v_estado = 'terminada', 'Asignación con fecha de fin pasada: estado «terminada»');

  select estado into v_estado from public.asignacion_detalle where fecha_inicio = '2099-01-01';
  perform pg_temp.ok(v_estado = 'programada', 'Asignación que empieza en el futuro: estado «programada»');

  reset role;
end $$;

do $$
declare n int;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', 'c0000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.asignacion_detalle;
  perform pg_temp.ok(n = 0, 'El conductor no ve asignaciones en la vista (salario y comisión)');
  reset role;

  perform set_config('request.jwt.claims',
    json_build_object('sub', 'b0000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.asignacion_detalle;
  perform pg_temp.ok(n = 0, 'Usuario B no ve en la vista asignaciones de la organización A');
  reset role;

  set local role anon;
  begin
    select count(*) into n from public.asignacion_detalle;
    raise exception 'FALLO: un usuario anónimo pudo leer asignacion_detalle';
  exception when insufficient_privilege then
    perform pg_temp.ok(true, 'Un usuario anónimo no puede leer asignacion_detalle');
  end;
  reset role;
end $$;

-- ---------------------------------------------------------------- 7. Invitaciones y miembros

-- Usuarios que llegarán por invitación. D y F con correo verificado; E sin verificar.
insert into auth.users (id, email, email_confirmed_at) values
  ('d0000000-0000-0000-0000-000000000001', 'admin.a@prueba.local',  now()),
  ('e0000000-0000-0000-0000-000000000001', 'nuevo@prueba.local',    null),
  ('f0000000-0000-0000-0000-000000000001', 'vencida@prueba.local',  now());

do $$
declare v_correo text; v_por uuid; n int; filas int;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', 'a0000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
  set local role authenticated;

  insert into public.invitacion (organizacion_id, correo, rol)
  values ('aaaaaaaa-0000-0000-0000-000000000001', '  Admin.A@Prueba.LOCAL ', 'administrador')
  returning correo, invitado_por into v_correo, v_por;
  perform pg_temp.ok(v_correo = 'admin.a@prueba.local', 'El correo de la invitación se guarda en minúsculas y sin espacios');
  perform pg_temp.ok(v_por = 'a0000000-0000-0000-0000-000000000001', 'La invitación registra quién invitó');

  begin
    insert into public.invitacion (organizacion_id, correo, rol)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'admin.a@prueba.local', 'propietario');
    raise exception 'FALLO: se permitieron dos invitaciones pendientes para el mismo correo';
  exception when unique_violation then
    perform pg_temp.ok(true, 'Solo una invitación pendiente por correo en cada organización');
  end;

  begin
    insert into public.invitacion (organizacion_id, correo, rol)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'otro@prueba.local', 'conductor');
    raise exception 'FALLO: se permitió invitar con rol conductor';
  exception when check_violation then
    perform pg_temp.ok(true, 'Por ahora no se invita con rol conductor (conductores solo como datos)');
  end;

  begin
    insert into public.invitacion (organizacion_id, correo, rol)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'no-es-un-correo', 'administrador');
    raise exception 'FALLO: se aceptó un correo inválido';
  exception when check_violation then
    perform pg_temp.ok(true, 'La invitación exige un correo con forma válida');
  end;

  begin
    insert into public.invitacion (organizacion_id, correo, rol)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'cond.a@prueba.local', 'administrador');
    raise exception 'FALLO: se invitó a alguien que ya es miembro activo';
  exception when raise_exception then
    perform pg_temp.ok(sqlerrm = 'invitacion_ya_es_miembro', 'No se invita a quien ya es miembro activo de la organización');
  end;

  begin
    insert into public.invitacion (organizacion_id, correo, rol)
    values ('bbbbbbbb-0000-0000-0000-000000000001', 'intruso@prueba.local', 'administrador');
    raise exception 'FALLO: el usuario A pudo invitar a la organización B';
  exception when insufficient_privilege then
    perform pg_temp.ok(true, 'Usuario A no puede invitar a la organización B');
  end;

  -- Invitación para un correo sin verificar y otra ya vencida.
  insert into public.invitacion (organizacion_id, correo, rol)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'nuevo@prueba.local', 'administrador');
  insert into public.invitacion (organizacion_id, correo, rol, vence_en)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'vencida@prueba.local', 'administrador', now() - interval '1 day');
  -- Se guarda el id para que otros usuarios intenten tocarla más abajo.
  perform set_config('pruebas.inv_nuevo',
    (select id::text from public.invitacion where correo = 'nuevo@prueba.local'), false);

  -- Nadie puede marcar una invitación como aceptada por su cuenta.
  begin
    update public.invitacion set aceptada_en = now(), usuario_id = 'a0000000-0000-0000-0000-000000000001'
    where correo = 'nuevo@prueba.local';
    raise exception 'FALLO: el propietario pudo marcar una invitación como aceptada';
  exception when raise_exception then
    perform pg_temp.ok(sqlerrm = 'invitacion_no_modificable', 'Una invitación solo se acepta con aceptar_invitaciones()');
  end;

  begin
    update public.invitacion set rol = 'propietario' where correo = 'nuevo@prueba.local';
    raise exception 'FALLO: se pudo cambiar el rol de una invitación ya creada';
  exception when raise_exception then
    perform pg_temp.ok(sqlerrm = 'invitacion_no_modificable', 'El correo y el rol de una invitación no se cambian (se anula y se crea otra)');
  end;

  begin
    delete from public.invitacion where correo = 'nuevo@prueba.local';
    raise exception 'FALLO: se pudo borrar una invitación';
  exception when insufficient_privilege then
    perform pg_temp.ok(true, 'Las invitaciones no se borran: se anulan');
  end;

  select count(*) into n from public.invitacion;
  perform pg_temp.ok(n = 3, 'El propietario ve las invitaciones de su organización');

  reset role;
end $$;

do $$
declare n int;
begin
  -- Usuario B: no ve las invitaciones de A.
  perform set_config('request.jwt.claims',
    json_build_object('sub', 'b0000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.invitacion;
  perform pg_temp.ok(n = 0, 'Usuario B no ve invitaciones de la organización A');
  select count(*) into n from public.miembros_organizacion('aaaaaaaa-0000-0000-0000-000000000001');
  perform pg_temp.ok(n = 0, 'Usuario B no puede listar los miembros de la organización A');
  perform pg_temp.ok(
    public.renovar_invitacion(current_setting('pruebas.inv_nuevo')::uuid) is null,
    'Usuario B no puede renovar invitaciones de la organización A');
  reset role;

  -- Conductor de A: ni ve ni crea invitaciones.
  perform set_config('request.jwt.claims',
    json_build_object('sub', 'c0000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.invitacion;
  perform pg_temp.ok(n = 0, 'El conductor no ve invitaciones');
  begin
    insert into public.invitacion (organizacion_id, correo, rol)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'amigo@prueba.local', 'propietario');
    raise exception 'FALLO: el conductor pudo invitar';
  exception when insufficient_privilege then
    perform pg_temp.ok(true, 'El conductor no puede invitar');
  end;
  select count(*) into n from public.miembros_organizacion('aaaaaaaa-0000-0000-0000-000000000001');
  perform pg_temp.ok(n = 0, 'El conductor no puede listar los miembros');
  reset role;

  -- Anónimo: no acepta invitaciones.
  set local role anon;
  begin
    perform public.aceptar_invitaciones();
    raise exception 'FALLO: un anónimo pudo ejecutar aceptar_invitaciones';
  exception when insufficient_privilege then
    perform pg_temp.ok(true, 'Un usuario anónimo no puede aceptar invitaciones');
  end;
  reset role;
end $$;

do $$
declare n int; v_rol public.rol_membresia; filas int;
begin
  -- D acepta: queda como administrador de A.
  perform set_config('request.jwt.claims',
    json_build_object('sub', 'd0000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into n from public.aceptar_invitaciones();
  perform pg_temp.ok(n = 1, 'Al aceptar, el invitado queda vinculado a una organización');
  select rol into v_rol from public.membresia
  where usuario_id = 'd0000000-0000-0000-0000-000000000001' and organizacion_id = 'aaaaaaaa-0000-0000-0000-000000000001';
  perform pg_temp.ok(v_rol = 'administrador', 'La membresía creada tiene el rol de la invitación');

  select count(*) into n from public.aceptar_invitaciones();
  perform pg_temp.ok(n = 0, 'Aceptar dos veces no crea nada nuevo');

  -- Como administrador ve los miembros, pero no invita ni ve invitaciones.
  select count(*) into n from public.miembros_organizacion('aaaaaaaa-0000-0000-0000-000000000001');
  perform pg_temp.ok(n = 3, 'El administrador puede listar los miembros de su organización');
  select count(*) into n from public.invitacion;
  perform pg_temp.ok(n = 0, 'El administrador no ve invitaciones (solo el propietario)');
  begin
    insert into public.invitacion (organizacion_id, correo, rol)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'socio@prueba.local', 'propietario');
    raise exception 'FALLO: el administrador pudo invitar';
  exception when insufficient_privilege then
    perform pg_temp.ok(true, 'El administrador no puede invitar (RN-ACC-03)');
  end;
  update public.membresia set activa = false where usuario_id = 'a0000000-0000-0000-0000-000000000001';
  get diagnostics filas = row_count;
  perform pg_temp.ok(filas = 0, 'El administrador no puede desactivar miembros');
  reset role;

  -- E: correo sin verificar, no acepta.
  perform set_config('request.jwt.claims',
    json_build_object('sub', 'e0000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.aceptar_invitaciones();
  perform pg_temp.ok(n = 0, 'Una invitación no se acepta con un correo sin verificar');
  reset role;

  -- F: invitación vencida, no acepta.
  perform set_config('request.jwt.claims',
    json_build_object('sub', 'f0000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.aceptar_invitaciones();
  perform pg_temp.ok(n = 0, 'Una invitación vencida no se acepta');
  select count(*) into n from public.membresia;
  perform pg_temp.ok(n = 0, 'Quien no aceptó ninguna invitación no tiene membresías');
  reset role;
end $$;

do $$
declare v_por uuid; n int; v_correo text; v_total bigint;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', 'a0000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- Anular una invitación pendiente.
  update public.invitacion set anulada_en = now() where correo = 'nuevo@prueba.local'
  returning anulada_por into v_por;
  perform pg_temp.ok(v_por = 'a0000000-0000-0000-0000-000000000001', 'Anular una invitación registra quién la anuló');

  begin
    update public.invitacion set vence_en = now() + interval '7 days' where correo = 'nuevo@prueba.local';
    raise exception 'FALLO: se pudo modificar una invitación anulada';
  exception when raise_exception then
    perform pg_temp.ok(sqlerrm = 'invitacion_cerrada', 'Una invitación anulada o aceptada ya no cambia');
  end;

  -- Renovar una invitación vencida sí se puede.
  perform pg_temp.ok(
    public.renovar_invitacion((select id from public.invitacion where correo = 'vencida@prueba.local')) is not null,
    'El propietario puede renovar una invitación pendiente');
  perform pg_temp.ok(
    (select vence_en > now() from public.invitacion where correo = 'vencida@prueba.local'),
    'Al renovar, la invitación vencida vuelve a estar vigente');

  -- Tras anular, se puede invitar de nuevo el mismo correo.
  insert into public.invitacion (organizacion_id, correo, rol)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'nuevo@prueba.local', 'propietario');
  perform pg_temp.ok(true, 'Después de anular se puede volver a invitar el mismo correo');

  -- Miembros con correo y total (paginación).
  select correo, total into v_correo, v_total
  from public.miembros_organizacion('aaaaaaaa-0000-0000-0000-000000000001', 0, 1);
  perform pg_temp.ok(v_total = 3 and v_correo is not null, 'miembros_organizacion pagina y dice el total');

  -- La organización nunca queda sin propietario.
  begin
    update public.membresia set activa = false
    where usuario_id = 'a0000000-0000-0000-0000-000000000001' and organizacion_id = 'aaaaaaaa-0000-0000-0000-000000000001';
    raise exception 'FALLO: el único propietario pudo desactivarse';
  exception when raise_exception then
    perform pg_temp.ok(sqlerrm = 'membresia_ultimo_propietario', 'El único propietario no puede desactivarse');
  end;
  begin
    update public.membresia set rol = 'administrador'
    where usuario_id = 'a0000000-0000-0000-0000-000000000001' and organizacion_id = 'aaaaaaaa-0000-0000-0000-000000000001';
    raise exception 'FALLO: el único propietario pudo quitarse el rol';
  exception when raise_exception then
    perform pg_temp.ok(sqlerrm = 'membresia_ultimo_propietario', 'El único propietario no puede cambiarse de rol');
  end;

  -- El propietario sí puede desactivar a otro miembro.
  update public.membresia set activa = false where usuario_id = 'd0000000-0000-0000-0000-000000000001';
  select count(*) into n from public.membresia where usuario_id = 'd0000000-0000-0000-0000-000000000001' and activa;
  perform pg_temp.ok(n = 0, 'El propietario puede desactivar a un administrador');

  reset role;
end $$;

do $$
declare n int;
begin
  -- Un miembro desactivado ya no ve datos de la organización (RN-ACC-01).
  perform set_config('request.jwt.claims',
    json_build_object('sub', 'd0000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.vehiculo;
  perform pg_temp.ok(n = 0, 'Un administrador desactivado no ve vehículos');
  reset role;
end $$;

do $$ begin raise notice '=== TODAS LAS PRUEBAS PASARON ==='; end $$;

rollback;
