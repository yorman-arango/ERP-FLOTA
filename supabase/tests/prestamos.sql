-- supabase/tests/prestamos.sql
-- Pruebas del módulo 5, etapa B: préstamos, abonos y líneas del recibo que eran un préstamo.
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

create or replace function pg_temp.org() returns uuid language sql immutable as $$ select 'aa120000-0000-0000-0000-000000000001'::uuid; $$;
create or replace function pg_temp.mov(p jsonb)
returns uuid language sql as $$
  select public.registrar_movimiento_prestamo('{"organizacion_id": "aa120000-0000-0000-0000-000000000001", "tipo": "entrega", "valor": 100000, "fecha_caja": "2026-02-05"}'::jsonb || p);
$$;
create or replace function pg_temp.falla_mov(p jsonb)
returns text language sql as $$ select pg_temp.falla(format('select pg_temp.mov(%L::jsonb)', p)); $$;
create or replace function pg_temp.saldo(p_id uuid)
returns bigint language sql stable as $$ select saldo from public.prestamo_detalle where id = p_id; $$;
create or replace function pg_temp.utilidad()
returns bigint language sql stable as $$
  select utilidad from public.liquidacion_mes(pg_temp.org(), '2026-02-01') where placa = 'AAA121';
$$;
-- Recibo del bus 1: total 500.000, varios p_varios y sin tanqueo.
create or replace function pg_temp.recibo(p_varios bigint, p_reg uuid default null, p_linea uuid default null, p_detalle text default null)
returns uuid language sql as $$
  select public.guardar_registro_diario(jsonb_build_object(
    'id', p_reg, 'vehiculo_id', 'a1210000-0000-0000-0000-000000000001', 'fecha_servicio', '2026-02-01', 'estado_dia', 'trabajo',
    'conductor_id', 'ca120000-0000-0000-0000-000000000001', 'pasajeros', 1, 'viajes', 1, 'total_recibo', 500000, 'neto_recibo', 500000 - p_varios,
    'lineas', jsonb_build_array(jsonb_build_object('id', p_linea, 'sentido', 'descuento', 'valor', p_varios, 'detalle', p_detalle,
      'concepto_id', (select id from public.concepto where codigo = 'varios' and organizacion_id = pg_temp.org()))),
    'sin_tanqueo', true));
$$;

insert into auth.users (id, email) values
  ('a1200000-0000-0000-0000-000000000001', 'prop.a12@prueba.local'),
  ('b1200000-0000-0000-0000-000000000001', 'prop.b12@prueba.local'),
  ('c1200000-0000-0000-0000-000000000001', 'cond.a12@prueba.local');
insert into public.organizacion (id, nombre) values
  ('aa120000-0000-0000-0000-000000000001', 'Org A12'),
  ('bb120000-0000-0000-0000-000000000001', 'Org B12');
insert into public.membresia (organizacion_id, usuario_id, rol) values
  ('aa120000-0000-0000-0000-000000000001', 'a1200000-0000-0000-0000-000000000001', 'propietario'),
  ('aa120000-0000-0000-0000-000000000001', 'c1200000-0000-0000-0000-000000000001', 'conductor'),
  ('bb120000-0000-0000-0000-000000000001', 'b1200000-0000-0000-0000-000000000001', 'propietario');
insert into public.vehiculo (id, organizacion_id, placa) values
  ('a1210000-0000-0000-0000-000000000001', 'aa120000-0000-0000-0000-000000000001', 'AAA121'),
  ('a1210000-0000-0000-0000-000000000002', 'aa120000-0000-0000-0000-000000000001', 'AAA122'),
  ('b1210000-0000-0000-0000-000000000001', 'bb120000-0000-0000-0000-000000000001', 'BBB121');
insert into public.conductor (id, organizacion_id, usuario_id, nombre, cedula) values
  ('ca120000-0000-0000-0000-000000000001', 'aa120000-0000-0000-0000-000000000001', 'c1200000-0000-0000-0000-000000000001', 'Conductor Ficticio', '91201'),
  ('cb120000-0000-0000-0000-000000000001', 'bb120000-0000-0000-0000-000000000001', null, 'Conductor Ajeno', '91202');

do $$
declare
  org uuid := pg_temp.org();
  cond jsonb := '{"conductor_id": "ca120000-0000-0000-0000-000000000001"}';
  p1 uuid; p2 uuid; p3 uuid; pl uuid; pb uuid; reg uuid; lin uuid; lin_b uuid; fac uuid; serv uuid; antes bigint; hoy date := public.hoy(pg_temp.org()); quien uuid;
begin
  perform pg_temp.entrar('a1200000-0000-0000-0000-000000000001');
  set local role authenticated;

  -- Entregas, abonos y saldo
  p1 := pg_temp.mov(cond || '{"prestamo_detalle": " Calamidad "}');
  perform pg_temp.ok((select deudor = 'Conductor Ficticio' and detalle = 'Calamidad' and entregado = 100000 and saldo = 100000 and estado = 'debe' from public.prestamo_detalle where id = p1), 'Un préstamo a un conductor nace con su primera entrega');
  perform pg_temp.mov(jsonb_build_object('prestamo_id', p1, 'valor', 50000));
  perform pg_temp.mov(jsonb_build_object('prestamo_id', p1, 'valor', 30000, 'tipo', 'abono'));
  perform pg_temp.ok(pg_temp.saldo(p1) = 120000, 'El saldo se calcula: 100.000 + 50.000 − 30.000');
  perform pg_temp.ok(pg_temp.falla_mov(jsonb_build_object('prestamo_id', p1, 'valor', 120001, 'tipo', 'abono')) = 'prestamo_abono_supera', 'Un abono no puede superar lo que se debe');
  perform pg_temp.ok(pg_temp.falla_mov(cond || '{"tipo": "abono"}') = 'prestamo_abono_supera', 'Un préstamo no puede empezar con un abono');
  perform pg_temp.mov(jsonb_build_object('prestamo_id', p1, 'valor', 120000, 'tipo', 'abono'));
  perform pg_temp.ok((select estado = 'pagado' and saldo = 0 from public.prestamo_detalle where id = p1), 'Al devolver todo queda pagado');

  -- A quién se le presta
  p2 := pg_temp.mov('{"vehiculo_id": "a1210000-0000-0000-0000-000000000002", "valor": 200000}');
  p3 := pg_temp.mov('{"tercero": " Vecino Ficticio ", "valor": 40000}');
  perform pg_temp.ok((select deudor from public.prestamo_detalle where id = p2) = 'AAA122' and (select deudor from public.prestamo_detalle where id = p3) = 'Vecino Ficticio', 'También se presta a un bus propio o a un tercero');
  perform pg_temp.ok((select total = 240000 and prestamos = 2 from public.resumen_prestamos(org)), 'El total suma solo lo que todavía se debe');
  perform pg_temp.ok(pg_temp.falla_mov('{}') = 'prestamo_un_deudor' and pg_temp.falla_mov(cond || '{"tercero": "Otro"}') = 'prestamo_un_deudor', 'El deudor es uno y solo uno');
  perform pg_temp.ok(pg_temp.falla_mov('{"conductor_id": "cb120000-0000-0000-0000-000000000001"}') = 'prestamo_conductor_fk' and pg_temp.falla_mov('{"vehiculo_id": "b1210000-0000-0000-0000-000000000001"}') = 'prestamo_vehiculo_fk', 'No se presta a un conductor o bus de otra organización');
  perform pg_temp.ok(pg_temp.falla_mov(cond || '{"valor": 0}') = 'movimiento_valor_positivo' and pg_temp.falla_mov(cond || '{"tipo": "otro"}') = 'movimiento_tipo_valido', 'Valor mayor que cero y tipo conocido');
  perform pg_temp.ok(pg_temp.falla_mov(cond || jsonb_build_object('fecha_caja', hoy + 1)) = 'prestamo_fecha_futura', 'No se registra con fecha futura');
  perform public.guardar_prestamo(jsonb_build_object('id', p3, 'tercero', 'Vecina Ficticia', 'detalle', 'Corregido'));
  perform pg_temp.ok((select deudor = 'Vecina Ficticia' and saldo = 40000 from public.prestamo_detalle where id = p3), 'Corregir el deudor no cambia el saldo');

  -- RN-LIQ-06
  reg := pg_temp.recibo(320000);
  select id into lin from public.registro_diario_linea where registro_id = reg;
  antes := pg_temp.utilidad();
  perform pg_temp.ok(antes = 180000, 'Utilidad antes de marcar: 500.000 − 320.000');
  perform pg_temp.mov(cond || '{"valor": 90000}');
  perform pg_temp.mov(jsonb_build_object('prestamo_id', p3, 'valor', 40000, 'tipo', 'abono'));
  perform pg_temp.ok(pg_temp.utilidad() = antes and (select valor from public.gastos_mes(org, '2026-02-01') where tipo = 'total') = 320000, 'RN-LIQ-06 entregar o abonar no cambia la utilidad ni los gastos');

  -- RN-GAS-08: parte del «varios» era un préstamo
  perform pg_temp.ok(pg_temp.falla_mov(cond || jsonb_build_object('linea_id', lin, 'valor', 320001)) = 'prestamo_supera_linea', 'No se marca más de lo que dice el recibo');
  perform pg_temp.ok(pg_temp.falla_mov(jsonb_build_object('prestamo_id', p2, 'linea_id', lin, 'tipo', 'abono', 'valor', 1000)) = 'movimiento_linea_entrega', 'Un descuento del recibo no puede ser un abono');
  pl := pg_temp.mov(cond || jsonb_build_object('linea_id', lin, 'valor', 300000, 'fecha_caja', null));
  perform pg_temp.ok(pg_temp.utilidad() = 480000 and (select valor from public.gasto_detalle where id = lin) = 20000, 'RN-GAS-08 solo lo que no fue préstamo sigue siendo gasto');
  perform pg_temp.ok((select g.valor from public.gastos_mes(org, '2026-02-01') g where g.tipo = 'total') = (select l.gastos from public.liquidacion_mes(org, '2026-02-01') l where l.tipo = 'total'), 'RN-LIQ-01 Gastos y Liquidación siguen dando lo mismo');
  perform pg_temp.ok((select fecha_caja = '2026-02-01' and recibo_placa = 'AAA121' and registro_id = reg and deudor = 'Conductor Ficticio' from public.movimiento_prestamo_detalle where prestamo_id = pl), 'La entrega toma la fecha del recibo y lleva a él');
  perform pg_temp.ok((select neto_calculado = 180000 and cuadra from (select d.neto_calculado, d.neto_cuadra as cuadra from public.registro_diario_detalle d where d.id = reg) z), 'El recibo no cambia: la plata sí salió');
  perform pg_temp.ok(pg_temp.falla_mov(cond || jsonb_build_object('linea_id', lin, 'valor', 1000)) = 'movimiento_linea_unica', 'Una línea se marca una sola vez');

  -- Lo marcado no cambia por otro lado
  perform pg_temp.ok(pg_temp.falla(format('select pg_temp.recibo(310000, %L, %L)', reg, lin)) = 'prestamo_linea_fija', 'Primero se quita la marca y luego se corrige el valor en el recibo');
  perform pg_temp.ok(pg_temp.falla(format('select public.anular_registro_diario(%L, ''x'')', reg)) = 'prestamo_linea_fija', 'No se anula un recibo con un préstamo marcado');
  perform pg_temp.recibo(320000, reg, lin, 'Con detalle');
  perform pg_temp.ok((select detalle from public.registro_diario_linea where id = lin) = 'Con detalle', 'Lo que no cambia la plata sí se puede corregir en el recibo');
  fac := public.guardar_factura(jsonb_build_object('organizacion_id', org, 'proveedor_nuevo', 'Taller Ficticio', 'fecha_emision', '2026-02-01'));
  perform pg_temp.ok(pg_temp.falla(format('select public.enlazar_a_factura(%L, ''{}'', array[%L]::uuid[])', fac, lin)) = 'prestamo_linea_fija', 'Un préstamo no entra en una factura');
  perform pg_temp.ok(pg_temp.falla(format('select public.guardar_servicio(%L::jsonb)', jsonb_build_object('organizacion_id', org, 'vehiculo_id', 'a1210000-0000-0000-0000-000000000001',
    'tipo_id', (select t.id from public.tipo_mantenimiento t where t.organizacion_id = org limit 1), 'fecha_servicio', '2026-02-01', 'linea_id', lin))) = 'prestamo_linea_fija', 'Un préstamo no es el costo de un trabajo de taller');

  -- Anular
  perform pg_temp.mov(jsonb_build_object('prestamo_id', pl, 'valor', 10000, 'tipo', 'abono'));
  perform pg_temp.ok(pg_temp.falla(format('select public.anular_movimiento_prestamo(%L, ''x'')', (select id from public.movimiento_prestamo where linea_id = lin))) = 'prestamo_con_abonos', 'No se anula una entrega que ya tiene abonos');
  perform pg_temp.ok(pg_temp.falla(format('select public.anular_movimiento_prestamo(%L, '' '')', (select id from public.movimiento_prestamo where prestamo_id = pl and tipo = 'abono'))) = 'registro_motivo_requerido', 'RN-DAT-08 anular exige motivo');
  perform public.anular_movimiento_prestamo((select id from public.movimiento_prestamo where prestamo_id = pl and tipo = 'abono'), 'Prueba');
  perform pg_temp.ok(pg_temp.saldo(pl) = 300000, 'Al anular un abono se vuelve a deber');
  perform public.anular_movimiento_prestamo((select id from public.movimiento_prestamo where linea_id = lin), 'Prueba');
  perform pg_temp.ok(pg_temp.utilidad() = antes and (select estado from public.prestamo_detalle where id = pl) = 'sin_movimientos', 'Al quitar la marca, el recibo vuelve a contar completo como gasto');
  perform pg_temp.ok(pg_temp.falla(format('select public.anular_movimiento_prestamo(%L, ''x'')', (select id from public.movimiento_prestamo where linea_id = lin))) = 'prestamo_movimiento_anulado', 'No se anula dos veces');
  perform pg_temp.mov(jsonb_build_object('prestamo_id', pl, 'linea_id', lin, 'valor', 320000));
  perform pg_temp.ok(pg_temp.utilidad() = 500000 and not exists (select 1 from public.gasto_detalle where id = lin), 'RN-GAS-08 si todo fue préstamo, no aparece en Gastos');
  perform public.anular_movimiento_prestamo((select id from public.movimiento_prestamo where linea_id = lin and anulado_en is null), 'Prueba');

  -- Líneas que no se pueden marcar
  perform public.enlazar_a_factura(fac, '{}', array[lin]);
  perform pg_temp.ok(pg_temp.falla_mov(cond || jsonb_build_object('linea_id', lin, 'valor', 1000)) = 'prestamo_linea_no_disponible', 'Lo que está en una factura no se marca como préstamo');
  perform public.quitar_de_factura(fac, 'recibo', lin);
  serv := public.guardar_servicio(jsonb_build_object('organizacion_id', org, 'vehiculo_id', 'a1210000-0000-0000-0000-000000000001',
    'tipo_id', (select t.id from public.tipo_mantenimiento t where t.organizacion_id = org limit 1), 'fecha_servicio', '2026-02-01', 'linea_id', lin));
  perform pg_temp.ok(pg_temp.falla_mov(cond || jsonb_build_object('linea_id', lin, 'valor', 1000)) = 'prestamo_linea_no_disponible', 'Lo que pagó un trabajo de taller no se marca como préstamo');
  perform public.anular_servicio(serv, 'Prueba');
  perform public.anular_registro_diario(reg, 'Prueba');
  perform pg_temp.ok(pg_temp.falla_mov(cond || jsonb_build_object('linea_id', lin, 'valor', 1000)) = 'prestamo_linea_no_disponible', 'No se marca una línea de un recibo anulado');

  -- Escritura solo por funciones, y auditada
  perform pg_temp.ok(pg_temp.falla('update public.movimiento_prestamo set valor = 1') = '42501' and pg_temp.falla('delete from public.prestamo') = '42501', 'Los préstamos no se cambian ni se borran directamente');
  perform pg_temp.ok((select count(*) from public.auditoria where tabla = 'movimiento_prestamo' and accion = 'UPDATE') = 3, 'Las anulaciones quedan en la auditoría');

  -- Aislamiento
  reg := pg_temp.recibo(50000);
  select id into lin from public.registro_diario_linea where registro_id = reg;
  perform pg_temp.entrar('b1200000-0000-0000-0000-000000000001');
  pb := public.registrar_movimiento_prestamo('{"organizacion_id": "bb120000-0000-0000-0000-000000000001", "tipo": "entrega", "valor": 5000, "fecha_caja": "2026-02-05", "tercero": "Ajeno"}');
  perform pg_temp.ok(pg_temp.falla(format('select public.registrar_movimiento_prestamo(%L::jsonb)', jsonb_build_object('prestamo_id', pb, 'tipo', 'entrega', 'valor', 1000, 'linea_id', lin))) = 'prestamo_linea_no_disponible', 'No se marca la línea de un recibo de otra organización');
  foreach quien in array array['b1200000-0000-0000-0000-000000000001', 'c1200000-0000-0000-0000-000000000001']::uuid[] loop
    perform pg_temp.entrar(quien);
    perform pg_temp.ok((select count(*) from public.prestamo where organizacion_id = org) + (select count(*) from public.movimiento_prestamo where organizacion_id = org)
      + (select count(*) from public.prestamo_detalle where organizacion_id = org) + (select count(*) from public.movimiento_prestamo_detalle where organizacion_id = org) = 0
      and (select total from public.resumen_prestamos(org)) = 0, 'Ni otra organización ni un conductor ven los préstamos');
    perform pg_temp.ok(pg_temp.falla_mov(cond) = '42501' and pg_temp.falla_mov(jsonb_build_object('prestamo_id', p2)) = '42501'
      and pg_temp.falla(format('select public.guardar_prestamo(%L::jsonb)', jsonb_build_object('id', p2, 'tercero', 'x'))) = '42501'
      and pg_temp.falla(format('select public.anular_movimiento_prestamo(%L, ''x'')', gen_random_uuid())) = '42501', 'Ni otra organización ni un conductor los escriben');
  end loop;
  reset role;
  select id into lin_b from public.movimiento_prestamo where prestamo_id = p2;
  perform pg_temp.entrar('b1200000-0000-0000-0000-000000000001');
  set local role authenticated;
  perform pg_temp.ok(pg_temp.falla(format('select public.anular_movimiento_prestamo(%L, ''x'')', lin_b)) = '42501', 'No se anula un movimiento de otra organización');
  reset role;
end;
$$;

do $$ begin raise notice '=== TODAS LAS PRUEBAS PASARON ==='; end $$;

rollback;
