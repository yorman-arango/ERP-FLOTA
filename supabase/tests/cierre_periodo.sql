-- supabase/tests/cierre_periodo.sql
-- Pruebas del módulo 5, etapa C: cierre del mes, bloqueo y reapertura.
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

create or replace function pg_temp.org() returns uuid language sql immutable as $$ select 'aa130000-0000-0000-0000-000000000001'::uuid; $$;
create or replace function pg_temp.bus() returns uuid language sql immutable as $$ select 'a1310000-0000-0000-0000-000000000001'::uuid; $$;
create or replace function pg_temp.cat(p_codigo text)
returns uuid language sql stable as $$ select id from public.categoria_gasto where codigo = p_codigo and organizacion_id = pg_temp.org(); $$;
create or replace function pg_temp.gasto(p jsonb default '{}')
returns uuid language sql as $$
  select public.guardar_gasto(jsonb_build_object('organizacion_id', pg_temp.org(), 'vehiculo_id', pg_temp.bus(), 'categoria_id', pg_temp.cat('mantenimiento'),
    'valor', 50000, 'fecha_servicio', '2026-02-15', 'fecha_caja', '2026-02-15') || p);
$$;
create or replace function pg_temp.falla_gasto(p jsonb default '{}')
returns text language sql as $$ select pg_temp.falla(format('select pg_temp.gasto(%L::jsonb)', p)); $$;
-- Recibo: total 500.000, varios 80.000 y ACPM 150.000 del producido. Gastos: 230.000. Deja 270.000.
create or replace function pg_temp.recibo(p_fecha date, p jsonb default '{}')
returns uuid language sql as $$
  select public.guardar_registro_diario(jsonb_build_object(
    'vehiculo_id', pg_temp.bus(), 'fecha_servicio', p_fecha, 'estado_dia', 'trabajo', 'conductor_id', 'ca130000-0000-0000-0000-000000000001',
    'pasajeros', 1, 'viajes', 1, 'total_recibo', 500000, 'neto_recibo', 270000,
    'lineas', jsonb_build_array(jsonb_build_object('sentido', 'descuento', 'valor', 80000,
      'concepto_id', (select id from public.concepto where codigo = 'varios' and organizacion_id = pg_temp.org()))),
    'cargas', '[{"valor": 150000, "pagado_con": "producido"}]'::jsonb) || p);
$$;
create or replace function pg_temp.utilidad(p_cual text default 'total', p_mes date default '2026-02-10')
returns bigint language sql stable as $$
  select utilidad from public.liquidacion_mes(pg_temp.org(), p_mes) where coalesce(placa, tipo) = p_cual;
$$;
create or replace function pg_temp.cerrar(p_motivo text default null, p_mes date default '2026-02-10')
returns text language sql as $$ select pg_temp.falla(format('select public.cerrar_mes(%L, %L, %L)', pg_temp.org(), p_mes, p_motivo)); $$;
create or replace function pg_temp.reabrir(p_motivo text)
returns text language sql as $$ select pg_temp.falla(format('select public.reabrir_mes(%L, %L, %L)', pg_temp.org(), '2026-02-01', p_motivo)); $$;

insert into auth.users (id, email) values
  ('a1300000-0000-0000-0000-000000000001', 'prop.a13@prueba.local'),
  ('a1300000-0000-0000-0000-000000000002', 'admin.a13@prueba.local'),
  ('b1300000-0000-0000-0000-000000000001', 'prop.b13@prueba.local'),
  ('c1300000-0000-0000-0000-000000000001', 'cond.a13@prueba.local');
insert into public.organizacion (id, nombre) values
  ('aa130000-0000-0000-0000-000000000001', 'Org A13'),
  ('bb130000-0000-0000-0000-000000000001', 'Org B13');
insert into public.membresia (organizacion_id, usuario_id, rol) values
  ('aa130000-0000-0000-0000-000000000001', 'a1300000-0000-0000-0000-000000000001', 'propietario'),
  ('aa130000-0000-0000-0000-000000000001', 'a1300000-0000-0000-0000-000000000002', 'administrador'),
  ('aa130000-0000-0000-0000-000000000001', 'c1300000-0000-0000-0000-000000000001', 'conductor'),
  ('bb130000-0000-0000-0000-000000000001', 'b1300000-0000-0000-0000-000000000001', 'propietario');
insert into public.vehiculo (id, organizacion_id, placa) values
  ('a1310000-0000-0000-0000-000000000001', 'aa130000-0000-0000-0000-000000000001', 'AAA131'),
  ('b1310000-0000-0000-0000-000000000001', 'bb130000-0000-0000-0000-000000000001', 'BBB131');
insert into public.conductor (id, organizacion_id, nombre, cedula) values
  ('ca130000-0000-0000-0000-000000000001', 'aa130000-0000-0000-0000-000000000001', 'Conductor Ficticio', '91301');

do $$
declare
  org uuid := pg_temp.org();
  hoy date := public.hoy(pg_temp.org());
  prop uuid := 'a1300000-0000-0000-0000-000000000001';
  admin uuid := 'a1300000-0000-0000-0000-000000000002';
  reg uuid; reg3 uuid; linea uuid; g uuid; fiado uuid; de_marzo uuid; fijo uuid; omitido uuid; prestamo uuid; mov uuid; fac uuid; quien uuid; d date;
  recibo2 jsonb; antes jsonb; r record;
begin
  perform pg_temp.entrar(admin);
  set local role authenticated;

  -- Febrero: 2 recibos, un gasto pagado, uno fiado, un fijo sin confirmar, otro omitido y un préstamo salido de un recibo.
  reg := pg_temp.recibo('2026-02-01');
  perform pg_temp.recibo('2026-02-02');
  g := pg_temp.gasto();
  fiado := pg_temp.gasto('{"valor": 30000, "fecha_caja": null, "proveedor_nuevo": "Taller Ficticio"}');
  de_marzo := pg_temp.gasto('{"fecha_servicio": "2026-03-01", "fecha_caja": "2026-03-01", "vehiculo_id": null, "valor": 9000}');
  fijo := public.guardar_gasto_fijo(jsonb_build_object('organizacion_id', org, 'nombre', 'Seguro', 'vehiculo_id', pg_temp.bus(), 'categoria_id', pg_temp.cat('seguros'),
    'valor', 60000, 'dia', 5, 'desde', '2026-02-01', 'hasta', '2026-02-01'));
  insert into public.gasto_fijo_omitido (organizacion_id, gasto_fijo_id, mes) values (org, public.guardar_gasto_fijo(jsonb_build_object('organizacion_id', org,
    'nombre', 'Parqueadero', 'categoria_id', pg_temp.cat('otros'), 'valor', 1000, 'dia', 5, 'desde', '2026-02-01', 'hasta', '2026-02-01')), '2026-02-01') returning id into omitido;
  select l.id into linea from public.registro_diario_linea l where l.registro_id = reg;
  prestamo := public.registrar_movimiento_prestamo(jsonb_build_object('organizacion_id', org, 'tipo', 'entrega', 'valor', 60000, 'linea_id', linea, 'tercero', 'Persona Ficticia'));
  select id into mov from public.movimiento_prestamo where prestamo_id = prestamo;
  -- A mano: 2 × 270.000 + 60.000 del préstamo − 50.000 − 30.000
  perform pg_temp.ok(pg_temp.utilidad() = 520000, 'Antes de cerrar, el resultado se calcula');

  -- Quién y cuándo
  perform pg_temp.ok(pg_temp.cerrar('Prueba') = '42501' and pg_temp.reabrir('Prueba') = '42501', 'RN-LIQ-04 el administrador no cierra ni reabre');
  perform pg_temp.entrar(prop);
  perform pg_temp.ok(pg_temp.cerrar('Prueba', hoy) = 'cierre_mes_sin_terminar', 'RN-LIQ-13 el mes en curso no se cierra');
  perform pg_temp.ok(pg_temp.cerrar('Prueba', (hoy + interval '1 month')::date) = 'cierre_mes_sin_terminar', 'RN-LIQ-13 un mes futuro no se cierra');
  perform pg_temp.ok(pg_temp.cerrar() = 'cierre_incompleto_sin_motivo' and pg_temp.cerrar('  ') = 'cierre_incompleto_sin_motivo', 'RN-LIQ-12 un mes incompleto no se cierra sin motivo');
  perform pg_temp.ok(pg_temp.reabrir('Prueba') = 'cierre_no_cerrado', 'No se reabre un mes que no está cerrado');

  select jsonb_agg(to_jsonb(l)) into antes from public.liquidacion_mes(org, '2026-02-01') l;
  perform pg_temp.ok((select count(*) from public.pendiente where clase = 'gasto_fijo') = 1, 'El gasto fijo sin confirmar está pendiente');
  perform public.cerrar_mes(org, '2026-02-20', ' Faltan recibos ');
  perform pg_temp.ok((select jsonb_agg(to_jsonb(l)) from public.liquidacion_mes(org, '2026-02-01') l) = antes, 'RN-LIQ-02 la foto es igual a lo que se veía antes de cerrar');
  select * into r from public.cierre_periodo where organizacion_id = org;
  perform pg_temp.ok(r.mes = '2026-02-01' and r.motor_version = 1 and r.cerrado_por = prop and r.motivo_incompleto = 'Faltan recibos', 'RN-LIQ-02 el cierre guarda mes, versión del motor, quién y motivo');
  perform pg_temp.ok(r.totales_snapshot::text not like '%AAA131%', 'La foto no copia la placa');
  perform pg_temp.ok((select sum(c.valor) from public.liquidacion_categorias(org, '2026-02-01') c) = 480000
    and (select c.valor from public.liquidacion_categorias(org, '2026-02-01', pg_temp.bus()) c where c.categoria_id = pg_temp.cat('varios')) = 100000, 'La foto guarda en qué se gastó: 2 × 80.000 − 60.000 en Varios');
  perform pg_temp.ok(not exists (select 1 from public.liquidacion_categorias(org, '2026-02-01', gen_random_uuid())), 'En qué se gastó se puede pedir de un solo bus');
  perform pg_temp.ok((select c.valor from public.liquidacion_categorias(org, '2026-03-01') c) = 9000 and not exists (select 1 from public.liquidacion_categorias(org, '2026-03-01', pg_temp.bus())), 'En un mes abierto, en qué se gastó se calcula');
  perform pg_temp.ok(pg_temp.cerrar('Prueba') = 'cierre_ya_cerrado', 'Un mes no se cierra dos veces');
  perform pg_temp.ok(not exists (select 1 from public.pendiente where clase = 'gasto_fijo'), 'Lo que quedó sin confirmar ya no sale como pendiente');

  -- RN-OPE-03: también para el propietario
  perform pg_temp.ok(pg_temp.falla('select pg_temp.recibo(''2026-02-03'')') = 'periodo_cerrado', 'RN-OPE-03 no se crea un recibo');
  perform pg_temp.ok(pg_temp.falla(format('select public.guardar_registro_diario(%L::jsonb)', jsonb_build_object('vehiculo_id', pg_temp.bus(), 'fecha_servicio', '2026-02-03', 'estado_dia', 'no_trabajo'))) = 'periodo_cerrado', 'RN-OPE-03 no se registra un día sin trabajar');
  recibo2 := jsonb_build_object('id', reg, 'lineas', jsonb_build_array(jsonb_build_object('id', linea, 'sentido', 'descuento', 'valor', 80000,
    'concepto_id', (select id from public.concepto where codigo = 'varios' and organizacion_id = org))));
  perform pg_temp.ok(pg_temp.falla(format('select pg_temp.recibo(''2026-02-01'', %L::jsonb)', recibo2)) = 'periodo_cerrado', 'RN-OPE-03 no se corrige un recibo');
  perform pg_temp.ok(pg_temp.falla(format('select public.anular_registro_diario(%L, ''Prueba'')', reg)) = 'periodo_cerrado', 'RN-OPE-03 no se anula un recibo');
  perform pg_temp.ok(pg_temp.falla_gasto() = 'periodo_cerrado', 'RN-OPE-03 no se crea un gasto');
  perform pg_temp.ok(pg_temp.falla_gasto(jsonb_build_object('id', g, 'valor', 1)) = 'periodo_cerrado', 'RN-OPE-03 no se cambia el valor de un gasto');
  perform pg_temp.ok(pg_temp.falla_gasto(jsonb_build_object('id', g, 'vehiculo_id', null)) = 'periodo_cerrado', 'RN-OPE-03 no se cambia el bus de un gasto');
  perform pg_temp.ok(pg_temp.falla_gasto(jsonb_build_object('id', g, 'categoria_id', pg_temp.cat('otros'))) = 'periodo_cerrado', 'RN-OPE-03 no se cambia la categoría de un gasto');
  perform pg_temp.ok(pg_temp.falla_gasto(jsonb_build_object('id', g, 'fecha_servicio', '2026-03-15')) = 'periodo_cerrado', 'RN-OPE-03 un gasto no se saca de un mes cerrado');
  perform pg_temp.ok(pg_temp.falla_gasto(jsonb_build_object('id', de_marzo, 'vehiculo_id', null, 'fecha_servicio', '2026-02-15')) = 'periodo_cerrado', 'RN-OPE-03 un gasto no se mete a un mes cerrado');
  perform pg_temp.ok(pg_temp.falla(format('select public.anular_gasto(%L, ''Prueba'')', g)) = 'periodo_cerrado', 'RN-OPE-03 no se anula un gasto');
  perform pg_temp.ok(pg_temp.falla(format('select public.confirmar_gasto_fijo(%L::jsonb)', jsonb_build_object('gasto_fijo_id', fijo, 'mes', '2026-02-01', 'gasto_id', g))) = 'periodo_cerrado', 'RN-OPE-03 no se confirma un gasto fijo con un gasto que ya existía');
  perform pg_temp.ok(pg_temp.falla(format('insert into public.gasto_fijo_omitido (organizacion_id, gasto_fijo_id, mes) values (%L, %L, ''2026-02-01'')', org, fijo)) = 'periodo_cerrado', 'RN-OPE-03 no se omite un gasto fijo');
  perform pg_temp.ok(pg_temp.falla(format('delete from public.gasto_fijo_omitido where id = %L', omitido)) = 'periodo_cerrado', 'RN-OPE-03 no se deshace una omisión');
  perform pg_temp.ok(pg_temp.falla(format('select public.anular_movimiento_prestamo(%L, ''Prueba'')', mov)) = 'periodo_cerrado', 'RN-OPE-03 no se quita la marca de préstamo de un recibo');
  select l.id into linea from public.registro_diario_linea l join public.registro_diario x on x.id = l.registro_id where x.vehiculo_id = pg_temp.bus() and x.fecha_servicio = '2026-02-02';
  perform pg_temp.ok(pg_temp.falla(format('select public.registrar_movimiento_prestamo(%L::jsonb)', jsonb_build_object('prestamo_id', prestamo, 'tipo', 'entrega', 'valor', 5000, 'linea_id', linea))) = 'periodo_cerrado', 'RN-OPE-03 no se marca una línea como préstamo');
  reset role;
  perform pg_temp.ok(pg_temp.falla(format('update public.registro_diario_linea set valor = 1 where id = %L', linea)) = 'periodo_cerrado', 'RN-OPE-03 no se cambia una línea del recibo');
  perform pg_temp.ok(pg_temp.falla(format('insert into public.registro_diario_linea (organizacion_id, registro_id, concepto_id, sentido, valor) select organizacion_id, registro_id, concepto_id, sentido, 1 from public.registro_diario_linea where id = %L', linea)) = 'periodo_cerrado', 'RN-OPE-03 no se agrega una línea al recibo');
  perform pg_temp.ok(pg_temp.falla('update public.carga_combustible set valor = 1 where vehiculo_id = pg_temp.bus()') = 'periodo_cerrado', 'RN-OPE-03 no se cambia un tanqueo');
  set local role authenticated;
  perform pg_temp.ok((select jsonb_agg(to_jsonb(l)) from public.liquidacion_mes(org, '2026-02-01') l) = antes, 'RN-LIQ-03 después de todos los intentos, el mes no se movió');

  -- Lo que no cambia el resultado sí se puede
  fac := public.guardar_factura(jsonb_build_object('organizacion_id', org, 'proveedor_id', (select proveedor_id from public.gasto where id = fiado), 'fecha_emision', '2026-03-01'));
  perform public.enlazar_a_factura(fac, array[fiado], array[linea]);
  perform public.registrar_pago(jsonb_build_object('fecha_caja', '2026-03-10', 'aplicaciones', jsonb_build_array(jsonb_build_object('factura_id', fac, 'valor', 30000))));
  perform pg_temp.ok((select saldo from public.factura_detalle where id = fac) = 0, 'Una deuda de un mes cerrado se puede facturar y pagar');
  perform pg_temp.gasto(jsonb_build_object('id', g, 'fecha_caja', '2026-03-05', 'detalle', 'Se pagó después'));
  perform pg_temp.ok((select fecha_caja from public.gasto where id = g) = '2026-03-05', 'La fecha de pago y el detalle de un gasto sí se corrigen');
  perform public.registrar_movimiento_prestamo(jsonb_build_object('prestamo_id', prestamo, 'tipo', 'abono', 'valor', 10000, 'fecha_caja', '2026-02-20'));
  perform pg_temp.ok((select saldo from public.prestamo_detalle where id = prestamo) = 50000, 'Un préstamo de un mes cerrado se puede abonar');
  perform pg_temp.recibo('2026-03-01');
  perform pg_temp.gasto('{"fecha_servicio": "2026-01-31"}');
  perform pg_temp.ok(pg_temp.utilidad('AAA131', '2026-03-01') = 270000 and pg_temp.utilidad('AAA131', '2026-01-01') = -50000, 'Los demás meses siguen abiertos');
  perform pg_temp.ok((select jsonb_agg(to_jsonb(l)) from public.liquidacion_mes(org, '2026-02-01') l) = antes, 'RN-LIQ-03 pagar, facturar y abonar no mueven el mes');
  update public.concepto set categoria_id = pg_temp.cat('otros') where organizacion_id = org and codigo = 'varios';
  perform pg_temp.ok((select c.valor from public.liquidacion_categorias(org, '2026-02-01') c where c.categoria_id = pg_temp.cat('varios')) = 100000, 'RN-LIQ-03 cambiar la categoría de un concepto no mueve un mes cerrado');
  update public.concepto set categoria_id = pg_temp.cat('varios') where organizacion_id = org and codigo = 'varios';

  -- Otro motor: el mes cerrado sigue con su foto
  reset role;
  execute replace(pg_get_functiondef('public.liquidacion_calculada(uuid, date)'::regprocedure), 't.producido + t.reposiciones - t.gastos', 't.producido + 0');
  set local role authenticated;
  perform pg_temp.ok(pg_temp.utilidad('AAA131', '2026-03-01') = 500000 and pg_temp.utilidad() = 520000, 'RN-LIQ-14 si el motor cambia, el mes cerrado conserva su resultado');
  reset role;
  execute replace(pg_get_functiondef('public.liquidacion_calculada(uuid, date)'::regprocedure), 't.producido + 0', 't.producido + t.reposiciones - t.gastos');
  set local role authenticated;

  -- Reabrir, corregir y volver a cerrar
  perform pg_temp.ok(pg_temp.reabrir(' ') = 'registro_motivo_requerido', 'RN-LIQ-04 reabrir exige un motivo');
  perform public.reabrir_mes(org, '2026-02-01', 'Apareció un recibo');
  perform pg_temp.ok((select count(*) from public.pendiente where clase = 'gasto_fijo') = 1, 'Al reabrir, lo que falta vuelve a estar pendiente');
  perform public.anular_gasto(g, 'Prueba');
  perform pg_temp.ok(pg_temp.utilidad() = 570000, 'RN-LIQ-04 al reabrir se puede corregir y el resultado se calcula otra vez');
  for d in select generate_series('2026-02-03'::timestamp, '2026-02-28', '1 day')::date loop
    perform public.guardar_registro_diario(jsonb_build_object('vehiculo_id', pg_temp.bus(), 'fecha_servicio', d, 'estado_dia', 'no_trabajo'));
  end loop;
  perform public.confirmar_gasto_fijo(jsonb_build_object('gasto_fijo_id', fijo, 'mes', '2026-02-01', 'valor', 60000, 'fecha_servicio', '2026-02-05', 'fecha_caja', '2026-02-05'));
  perform public.cerrar_mes(org, '2026-02-01', 'No hace falta');
  select jsonb_agg(to_jsonb(c)) into antes from public.cierres_mes(org, '2026-02-01') c;
  perform pg_temp.ok(jsonb_array_length(antes) = 2 and (antes -> 0 ->> 'utilidad')::bigint = 510000 and (antes -> 1 ->> 'utilidad')::bigint = 520000, 'RN-LIQ-04 la foto anterior se conserva');
  perform pg_temp.ok(antes -> 0 ->> 'motivo_incompleto' is null and antes -> 1 ->> 'reabierto_motivo' = 'Apareció un recibo' and antes -> 1 ->> 'reabierto_por_nombre' = 'prop.a13@prueba.local', 'Un mes completo se cierra sin motivo, y la historia dice quién reabrió y por qué');
  perform pg_temp.ok((select count(*) from public.auditoria where tabla = 'cierre_periodo' and organizacion_id = org) = 3, 'RN-LIQ-04 cerrar y reabrir quedan auditados');
  perform pg_temp.ok(pg_temp.falla('update public.cierre_periodo set motor_version = 9') = '42501' and pg_temp.falla('delete from public.cierre_periodo') = '42501'
    and pg_temp.falla('insert into public.cierre_periodo (organizacion_id, mes, totales_snapshot, motor_version) values (pg_temp.org(), ''2026-01-01'', ''{}'', 1)') = '42501', 'Nadie escribe un cierre por fuera de sus funciones');

  perform public.reabrir_mes(org, '2026-02-01', 'Segunda vez');
  perform pg_temp.ok((select array_agg(c.reabierto_motivo order by c.reabierto_motivo) from public.cierres_mes(org, '2026-02-01') c) = array['Apareció un recibo', 'Segunda vez'], 'RN-LIQ-04 reabrir otra vez no cambia la historia');
  perform public.cerrar_mes(org, '2026-02-01');

  -- Un bus inactivo no desaparece de la foto
  update public.vehiculo set activo = false, motivo_inactivacion = 'prueba' where id = pg_temp.bus();
  perform pg_temp.ok(pg_temp.utilidad('AAA131') = 510000, 'Un bus inactivo sigue en su mes cerrado');

  -- Aislamiento
  perform pg_temp.entrar(admin);
  perform pg_temp.ok(pg_temp.utilidad() = 510000 and (select count(*) from public.cierres_mes(org, '2026-02-01')) = 3, 'El administrador ve el mes cerrado y su historia');
  reset role;
  foreach quien in array array['b1300000-0000-0000-0000-000000000001', 'c1300000-0000-0000-0000-000000000001']::uuid[] loop
    perform pg_temp.entrar(quien);
    set local role authenticated;
    perform pg_temp.ok((select count(*) from public.cierre_periodo) + (select count(*) from public.cierres_mes(org, '2026-02-01')) + (select count(*) from public.liquidacion_mes(org, '2026-02-01'))
      + (select count(*) from public.liquidacion_categorias(org, '2026-02-01')) = 0, format('RN-ACC-02 %s no ve los cierres de A', left(quien::text, 2)));
    perform pg_temp.ok(pg_temp.cerrar('Prueba', '2026-01-01') = '42501' and pg_temp.reabrir('Prueba') = '42501', format('RN-ACC-02 %s no cierra ni reabre en A', left(quien::text, 2)));
    reset role;
  end loop;
  perform pg_temp.entrar('b1300000-0000-0000-0000-000000000001');
  set local role authenticated;
  perform public.guardar_registro_diario('{"vehiculo_id": "b1310000-0000-0000-0000-000000000001", "fecha_servicio": "2026-02-03", "estado_dia": "no_trabajo"}');
  perform pg_temp.ok(true, 'El cierre de A no bloquea el mismo mes de B');
  reset role;
  set local role anon;
  perform pg_temp.ok(pg_temp.falla('select * from public.cierre_periodo') = '42501' and pg_temp.cerrar('Prueba') = '42501' and pg_temp.reabrir('Prueba') = '42501'
    and pg_temp.falla('select * from public.cierres_mes(null, null)') = '42501' and pg_temp.falla('select * from public.liquidacion_categorias(null, null)') = '42501', 'RN-ACC-04 anon no usa los cierres');
  reset role;
end $$;

do $$ begin raise notice '=== TODAS LAS PRUEBAS PASARON ==='; end $$;

rollback;
