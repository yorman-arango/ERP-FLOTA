-- supabase/tests/registro_diario.sql
-- Pruebas del módulo 2, etapa B: recibo diario, cuadre, combustible y mes del bus.
-- Se corre igual que aislamiento_y_reglas.sql. NUNCA contra producción. Termina en ROLLBACK: no deja datos.
-- Todos los datos y valores son ficticios: pasaje $2.000, viaje $10.000, tolerancia $999.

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

create or replace function pg_temp.falla_guardar(p jsonb)
returns text language sql as $$ select pg_temp.falla(format('select public.guardar_registro_diario(%L::jsonb)', p)); $$;

-- Recibo que cuadra: 100 pasajeros × 2.000 = 200.000; menos sueldo 50.000, alistada 5.000 y ACPM 40.000 = 105.000.
create or replace function pg_temp.recibo(p_fecha date, p_cambios jsonb default '{}')
returns jsonb language sql stable as $$
  select jsonb_build_object(
    'vehiculo_id', 'a3100000-0000-0000-0000-000000000001', 'fecha_servicio', p_fecha, 'estado_dia', 'trabajo',
    'conductor_id', 'ca300000-0000-0000-0000-000000000001', 'pasajeros', 100, 'viajes', 5,
    'total_recibo', 200000, 'neto_recibo', 105000,
    'lineas', jsonb_build_array(
      jsonb_build_object('concepto_id', (select id from public.concepto where codigo = 'sueldo' and organizacion_id = 'aa300000-0000-0000-0000-000000000001'), 'sentido', 'descuento', 'valor', 50000),
      jsonb_build_object('concepto_id', (select id from public.concepto where codigo = 'alistada' and organizacion_id = 'aa300000-0000-0000-0000-000000000001'), 'sentido', 'descuento', 'valor', 5000)),
    'cargas', jsonb_build_array(jsonb_build_object('valor', 40000, 'pagado_con', 'producido'))
  ) || p_cambios;
$$;

create or replace function pg_temp.ver(p_id uuid)
returns public.registro_diario_detalle language sql stable as $$
  select d from public.registro_diario_detalle d where d.id = p_id;
$$;

insert into auth.users (id, email) values
  ('a3000000-0000-0000-0000-000000000001', 'prop.a3@prueba.local'),
  ('b3000000-0000-0000-0000-000000000001', 'prop.b3@prueba.local'),
  ('c3000000-0000-0000-0000-000000000001', 'cond.a3@prueba.local');
insert into public.organizacion (id, nombre) values
  ('aa300000-0000-0000-0000-000000000001', 'Org A3'),
  ('bb300000-0000-0000-0000-000000000001', 'Org B3');
insert into public.membresia (organizacion_id, usuario_id, rol) values
  ('aa300000-0000-0000-0000-000000000001', 'a3000000-0000-0000-0000-000000000001', 'propietario'),
  ('aa300000-0000-0000-0000-000000000001', 'c3000000-0000-0000-0000-000000000001', 'conductor'),
  ('bb300000-0000-0000-0000-000000000001', 'b3000000-0000-0000-0000-000000000001', 'propietario');
insert into public.vehiculo (id, organizacion_id, placa) values
  ('a3100000-0000-0000-0000-000000000001', 'aa300000-0000-0000-0000-000000000001', 'AAA331'),
  ('a3100000-0000-0000-0000-000000000002', 'aa300000-0000-0000-0000-000000000001', 'AAA332'),
  ('b3100000-0000-0000-0000-000000000001', 'bb300000-0000-0000-0000-000000000001', 'BBB331');
insert into public.conductor (id, organizacion_id, usuario_id, nombre, cedula) values
  ('ca300000-0000-0000-0000-000000000001', 'aa300000-0000-0000-0000-000000000001', 'c3000000-0000-0000-0000-000000000001', 'Conductor Ficticio', '9301'),
  ('cb300000-0000-0000-0000-000000000001', 'bb300000-0000-0000-0000-000000000001', null, 'Conductor B', '9302');
insert into public.transportadora (id, nombre) values ('ee300000-0000-0000-0000-000000000001', 'Empresa Ficticia Tres');
-- Solo el bus 1 está afiliado; el bus 2 no tiene empresa.
insert into public.afiliacion (organizacion_id, vehiculo_id, transportadora_id, fecha_inicio) values
  ('aa300000-0000-0000-0000-000000000001', 'a3100000-0000-0000-0000-000000000001', 'ee300000-0000-0000-0000-000000000001', '2026-01-01');
insert into public.parametro_operativo (organizacion_id, transportadora_id, clave, valor, vigente_desde) values
  ('aa300000-0000-0000-0000-000000000001', 'ee300000-0000-0000-0000-000000000001', 'pasaje', 2000, '2026-01-01');
insert into public.asignacion (organizacion_id, vehiculo_id, conductor_id, fecha_inicio, valor_por_viaje) values
  ('aa300000-0000-0000-0000-000000000001', 'a3100000-0000-0000-0000-000000000001', 'ca300000-0000-0000-0000-000000000001', '2026-01-01', 10000);

-- ---------------------------------------------------------------- 1. Guardar y cuadrar

do $$
declare
  org uuid := 'aa300000-0000-0000-0000-000000000001';
  bus uuid := 'a3100000-0000-0000-0000-000000000001';
  bus2 uuid := 'a3100000-0000-0000-0000-000000000002';
  otro uuid; repo uuid; varios uuid;
  id1 uuid; id2 uuid; idx uuid; v public.registro_diario_detalle; q record; p jsonb; n int; r record;
begin
  perform pg_temp.entrar('a3000000-0000-0000-0000-000000000001');
  set local role authenticated;
  select id into otro   from public.concepto where codigo = 'otro';
  select id into repo   from public.concepto where codigo = 'reposicion';
  select id into varios from public.concepto where codigo = 'varios';

  -- RN-OPE-07: neto calculado
  id1 := public.guardar_registro_diario(pg_temp.recibo('2026-03-01'));
  v := pg_temp.ver(id1);
  perform pg_temp.ok(v.neto_calculado = 105000 and v.diferencia_neto = 0 and v.estado = 'cuadra' and not v.falta_acpm,
    'RN-OPE-07 un recibo completo cuadra');
  select * into q from public.calcular_registro_diario(pg_temp.recibo('2026-03-01'));
  perform pg_temp.ok(q.neto_calculado = v.neto_calculado and q.cuadra, 'La vista previa da lo mismo que lo guardado');

  -- RN-OPE-10: tolerancia
  p := pg_temp.recibo('2026-03-02', '{"neto_recibo": 104001}');
  select * into q from public.calcular_registro_diario(p);
  perform pg_temp.ok(q.cuadra and q.diferencia_neto = 999, 'RN-OPE-10 una diferencia de $999 cuadra');
  p := p || '{"neto_recibo": 104000}';
  select * into q from public.calcular_registro_diario(p);
  perform pg_temp.ok(not q.cuadra and q.diferencia_neto = 1000, 'RN-OPE-10 una diferencia de $1.000 no cuadra');
  p := p || '{"neto_recibo": 106000}';
  select * into q from public.calcular_registro_diario(p);
  perform pg_temp.ok(not q.cuadra and q.diferencia_neto = -1000, 'RN-OPE-10 tampoco cuadra si sobra plata');

  -- RN-OPE-08 y 09: pasaje y sueldo
  select * into q from public.calcular_registro_diario(pg_temp.recibo('2026-03-02', '{"pasajeros": 90}'));
  perform pg_temp.ok(q.neto_cuadra and not q.total_cuadra and not q.cuadra and q.total_esperado = 180000,
    'RN-OPE-08 el total debe ser pasajeros × pasaje');
  select * into q from public.calcular_registro_diario(pg_temp.recibo('2026-03-02', '{"viajes": 6}'));
  perform pg_temp.ok(q.neto_cuadra and not q.sueldo_cuadra and not q.cuadra and q.sueldo_esperado = 60000,
    'RN-OPE-09 el sueldo debe ser viajes × valor por viaje');

  -- Devolución resta, reposición suma
  p := pg_temp.recibo('2026-03-02', '{"neto_recibo": 125000}');
  p := jsonb_set(p, '{lineas}', (p -> 'lineas') || jsonb_build_array(jsonb_build_object('concepto_id', repo, 'sentido', 'adicion', 'valor', 20000)));
  select * into q from public.calcular_registro_diario(p);
  perform pg_temp.ok(q.cuadra and q.neto_calculado = 125000, 'RN-OPE-07 una reposición suma al neto');

  -- ACPM: por otro medio no baja el neto, pero cuenta; sin ACPM se avisa
  id2 := public.guardar_registro_diario(pg_temp.recibo('2026-03-02',
    '{"neto_recibo": 145000, "cargas": [{"valor": 30000, "pagado_con": "otro_medio"}, {"valor": 10000, "pagado_con": "otro_medio", "galones": 1.5, "km": 1000}]}'));
  v := pg_temp.ver(id2);
  perform pg_temp.ok(v.estado = 'cuadra' and v.acpm_otro = 40000 and v.acpm_producido = 0 and not v.falta_acpm,
    'RN-OPE-05 el ACPM es la suma de los tanqueos; el del chip no baja el neto');
  id2 := public.guardar_registro_diario(pg_temp.recibo('2026-03-03', '{"neto_recibo": 145000, "cargas": []}'));
  v := pg_temp.ver(id2);
  perform pg_temp.ok(v.estado = 'cuadra' and v.falta_acpm, 'RN-OPE-16 sin ACPM el recibo cuadra, pero se avisa que falta');
  perform public.guardar_registro_diario(pg_temp.recibo('2026-03-03',
    jsonb_build_object('id', id2, 'neto_recibo', 145000, 'cargas', '[]'::jsonb, 'sin_tanqueo', true)));
  perform pg_temp.ok(not (pg_temp.ver(id2)).falta_acpm, 'RN-OPE-16 confirmar que no tanqueó quita el aviso');
  perform pg_temp.ok(pg_temp.falla_guardar(pg_temp.recibo('2026-03-04', '{"sin_tanqueo": true}')) = 'registro_sin_tanqueo_con_cargas',
    'No se puede marcar "no tanqueó" y registrar un tanqueo');

  -- Bus sin empresa y conductor sin valor por viaje: solo se comprueba el neto
  idx := public.guardar_registro_diario(pg_temp.recibo('2026-03-01', jsonb_build_object('vehiculo_id', bus2, 'pasajeros', 1, 'viajes', 99)));
  v := pg_temp.ver(idx);
  perform pg_temp.ok(v.estado = 'cuadra' and v.total_esperado is null and v.sueldo_esperado is null and v.total_cuadra is null,
    'Un bus sin empresa se registra: solo se comprueba el neto');

  -- RN-OPE-01, 12, 14 y datos completos
  perform pg_temp.ok(pg_temp.falla_guardar(pg_temp.recibo('2026-03-01')) = 'registro_diario_unico', 'RN-OPE-01 un solo recibo por bus y día');
  perform pg_temp.ok(pg_temp.falla_guardar(pg_temp.recibo(public.hoy(org) + 1)) = 'registro_fecha_futura', 'RN-OPE-14 no se registran fechas futuras');
  perform pg_temp.ok(pg_temp.falla_guardar(pg_temp.recibo('2026-03-05', '{"viajes": null}')) = 'registro_diario_trabajo_completo',
    'Un día trabajado exige todos los datos del recibo');
  perform pg_temp.ok(pg_temp.falla_guardar(pg_temp.recibo('2026-03-05', '{"pasajeros": -1}')) = 'registro_diario_valores_validos', 'Sin pasajeros negativos');
  perform pg_temp.ok(pg_temp.falla_guardar(pg_temp.recibo('2026-03-05', '{"estado_dia": "no_trabajo"}')) = 'registro_no_trabajo_con_movimientos',
    'RN-OPE-12 un día sin trabajar no lleva conceptos ni combustible');
  perform pg_temp.ok(pg_temp.falla_guardar(pg_temp.recibo('2026-03-05', '{"estado_dia": "no_trabajo", "lineas": [], "cargas": []}'))
    = 'registro_diario_no_trabajo_vacio', 'RN-OPE-12 un día sin trabajar no lleva pasajeros ni dinero');
  perform pg_temp.ok(pg_temp.falla_guardar(pg_temp.recibo('2026-03-05', '{"cargas": [{"valor": 0, "pagado_con": "producido"}]}'))
    = 'carga_valores_validos', 'Un tanqueo no puede valer cero');
  select count(*) into n from public.registro_diario where fecha_servicio = '2026-03-05';
  perform pg_temp.ok(n = 0, 'Si una parte falla, no queda guardado medio recibo');
  idx := public.guardar_registro_diario(jsonb_build_object('vehiculo_id', bus, 'fecha_servicio', '2026-03-05', 'estado_dia', 'no_trabajo'));
  v := pg_temp.ver(idx);
  perform pg_temp.ok(v.estado = 'no_trabajo' and not v.falta_acpm, 'RN-OPE-12 "no trabajó" se registra sin más datos');

  -- RN-OPE-11: aceptar una diferencia y perderla al corregir
  idx := public.guardar_registro_diario(pg_temp.recibo('2026-03-06', '{"neto_recibo": 80000}'));
  perform pg_temp.ok((pg_temp.ver(idx)).estado = 'por_revisar' and (pg_temp.ver(idx)).diferencia_neto = 25000,
    'RN-OPE-10 un recibo que no cuadra se guarda "por revisar"');
  perform pg_temp.ok(pg_temp.falla(format('select public.aceptar_diferencia(%L, %L)', idx, '  ')) = 'registro_motivo_requerido', 'RN-OPE-11 aceptar exige motivo');
  perform pg_temp.ok(pg_temp.falla(format('select public.aceptar_diferencia(%L, %L)', id1, 'x')) = 'registro_sin_diferencia', 'RN-OPE-11 no se acepta lo que ya cuadra');
  perform public.aceptar_diferencia(idx, 'El conductor no trajo el soporte');
  perform pg_temp.ok((pg_temp.ver(idx)).estado = 'aceptado', 'RN-OPE-11 la diferencia aceptada deja de estar por revisar');
  perform public.guardar_registro_diario(pg_temp.recibo('2026-03-06', jsonb_build_object('id', idx, 'neto_recibo', 70000)));
  perform pg_temp.ok((pg_temp.ver(idx)).estado = 'por_revisar', 'RN-OPE-11 si el recibo cambia, la aceptación se pierde');

  -- Corregir: se conserva el id de lo que sigue, se anula lo que se quita, nada se borra
  p := pg_temp.recibo('2026-03-06', jsonb_build_object('id', idx, 'neto_recibo', 98000, 'cargas', '[]'::jsonb, 'lineas',
    (select jsonb_agg(jsonb_build_object('id', l.id, 'concepto_id', l.concepto_id, 'sentido', l.sentido, 'valor', l.valor))
     from public.registro_diario_linea l where l.registro_id = idx and l.anulado_en is null)
    || jsonb_build_array(jsonb_build_object('concepto_id', varios, 'sentido', 'descuento', 'valor', 7000),
                         jsonb_build_object('concepto_id', otro, 'sentido', 'descuento', 'valor', 40000))));
  select count(*) into n from public.registro_diario_linea where registro_id = idx;
  perform public.guardar_registro_diario(p);
  perform pg_temp.ok((pg_temp.ver(idx)).estado = 'cuadra' and (pg_temp.ver(idx)).neto_calculado = 98000, 'Corregir un recibo recalcula el cuadre');
  perform pg_temp.ok((select count(*) from public.registro_diario_linea where registro_id = idx) = n + 2, 'Las líneas que siguen conservan su id');
  perform pg_temp.ok((select count(*) from public.carga_combustible where vehiculo_id = bus and fecha_servicio = '2026-03-06' and anulado_en is null) = 0
    and (select count(*) from public.carga_combustible where vehiculo_id = bus and fecha_servicio = '2026-03-06') > 0,
    'RN-DAT-08 lo que se quita queda anulado, no borrado');
  perform pg_temp.ok(pg_temp.falla_guardar(pg_temp.recibo('2026-03-07', jsonb_build_object('id', idx))) = 'registro_bus_y_fecha_fijos',
    'El bus y la fecha de un recibo no cambian');
  perform pg_temp.ok(pg_temp.falla_guardar(jsonb_set(pg_temp.recibo('2026-03-03', jsonb_build_object('id', id2, 'neto_recibo', 145000, 'cargas', '[]'::jsonb)),
    '{lineas,0,id}', to_jsonb((select l.id from public.registro_diario_linea l where l.registro_id = idx and l.anulado_en is null limit 1)))) = 'registro_parte_no_encontrada',
    'No se puede tomar una línea de otro recibo');

  -- Anular y volver a crear
  perform pg_temp.ok(pg_temp.falla(format('select public.anular_registro_diario(%L, null)', idx)) = 'registro_motivo_requerido', 'RN-DAT-08 anular exige motivo');
  perform public.anular_registro_diario(idx, 'Era de otro bus');
  perform pg_temp.ok((pg_temp.ver(idx)).id is null, 'Un recibo anulado sale de las consultas');
  perform pg_temp.ok((select count(*) from public.registro_diario where id = idx and anulado_motivo is not null) = 1, 'RN-DAT-08 el recibo anulado se conserva con su motivo');
  perform pg_temp.ok(pg_temp.falla_guardar(pg_temp.recibo('2026-03-06', jsonb_build_object('id', idx))) = 'registro_anulado', 'Un recibo anulado no se edita');
  idx := public.guardar_registro_diario(pg_temp.recibo('2026-03-06', '{"neto_recibo": 80000}'));
  perform pg_temp.ok(idx is not null, 'RN-OPE-01 después de anular se puede registrar ese día otra vez');

  -- Escritura directa cerrada
  perform pg_temp.ok(pg_temp.falla('update public.registro_diario set neto_recibo = 1') = '42501', 'No se puede escribir un recibo sin pasar por la función');
  perform pg_temp.ok(pg_temp.falla('delete from public.registro_diario_linea') = '42501', 'RN-DAT-08 no se pueden borrar líneas');
  perform pg_temp.ok(pg_temp.falla('delete from public.carga_combustible') = '42501', 'RN-DAT-08 no se pueden borrar tanqueos');

  -- Mes: 1 y 2 cuadran, 3 confirmado sin tanqueo, 5 no trabajó, 6 por revisar; el resto sin dato (RN-OPE-13)
  select count(*) into n from public.mes_operacion(bus, '2026-03-15');
  perform pg_temp.ok(n = 31, 'El mes trae un renglón por día');
  select count(*) into n from public.mes_operacion(bus, '2026-02-01');
  perform pg_temp.ok(n = 28, 'Febrero trae 28 días');
  perform pg_temp.ok((select estado from public.mes_operacion(bus, '2026-03-01') where fecha = '2026-03-04') = 'sin_dato'
    and (select estado from public.mes_operacion(bus, '2026-03-01') where fecha = '2026-03-05') = 'no_trabajo',
    'RN-OPE-13 "sin dato" no es "no trabajó"');
  perform pg_temp.ok((select estado from public.mes_operacion(bus, '2999-01-01') limit 1) = 'futuro', 'Los días por venir no son días sin dato');
  select * into r from public.resumen_mes_operacion(bus, '2026-03-31');
  perform pg_temp.ok(r.dias_trabajados = 4 and r.dias_no_trabajados = 1 and r.dias_sin_dato = 26 and r.dias_por_revisar = 1 and r.dias_sin_acpm = 0,
    'El resumen cuenta los días de cada estado');
  perform pg_temp.ok(r.pasajeros = 400 and r.total_recibo = 800000 and r.sueldo = 200000 and r.otros_descuentos = 20000
    and r.acpm_producido = 80000 and r.acpm_otro = 40000 and r.neto_calculado = 500000 and r.neto_recibo = 475000,
    'RN-LIQ-01 los totales del mes no cuentan lo anulado');
  perform pg_temp.ok(r.provisional, 'RN-OPE-13 con días sin dato el mes es provisional');
  perform pg_temp.ok(public.mes_de('2026-02-28') = '2026-02-01' and public.mes_de('2026-03-01') = '2026-03-01', 'RN-TIE-02 el mes sale de una sola función');

  select count(*) into n from public.auditoria where tabla in ('registro_diario', 'registro_diario_linea', 'carga_combustible') and usuario_id = 'a3000000-0000-0000-0000-000000000001';
  perform pg_temp.ok(n > 10, 'RN-DAT-09 los recibos quedan en la auditoría con su usuario');
  reset role;
end $$;

-- Un mes completo, revisado y con ACPM deja de ser provisional.
do $$
declare d date; r record;
begin
  perform pg_temp.entrar('a3000000-0000-0000-0000-000000000001');
  set local role authenticated;
  for d in select g::date from generate_series(timestamp '2026-04-01', timestamp '2026-04-30', interval '1 day') g loop
    perform public.guardar_registro_diario(pg_temp.recibo(d));
  end loop;
  select * into r from public.resumen_mes_operacion('a3100000-0000-0000-0000-000000000001', '2026-04-01');
  perform pg_temp.ok(r.dias_trabajados = 30 and not r.provisional and r.neto_recibo = 30 * 105000, 'Un mes completo y cuadrado no es provisional');
  reset role;
end $$;

-- ---------------------------------------------------------------- 2. Aislamiento y roles

do $$
declare n int; reg uuid;
begin
  select id into reg from public.registro_diario where fecha_servicio = '2026-03-06' and anulado_en is null;

  -- Otra organización
  perform pg_temp.entrar('b3000000-0000-0000-0000-000000000001');
  set local role authenticated;
  select (select count(*) from public.registro_diario) + (select count(*) from public.registro_diario_linea)
       + (select count(*) from public.carga_combustible) + (select count(*) from public.registro_diario_detalle)
       + (select count(*) from public.mes_operacion('a3100000-0000-0000-0000-000000000001', '2026-03-01'))
       + (select count(*) from public.resumen_mes_operacion('a3100000-0000-0000-0000-000000000001', '2026-03-01')) into n;
  perform pg_temp.ok(n = 0, 'B no ve nada de la operación de A');
  perform pg_temp.ok(pg_temp.falla_guardar(pg_temp.recibo('2026-03-08', '{"lineas": []}')) = '42501', 'B no registra recibos en un bus de A');
  perform pg_temp.ok(pg_temp.falla(format('select public.aceptar_diferencia(%L, %L)', reg, 'x')) = '42501', 'B no acepta diferencias de A');
  perform pg_temp.ok(pg_temp.falla(format('select public.anular_registro_diario(%L, %L)', reg, 'x')) = '42501', 'B no anula recibos de A');
  perform pg_temp.ok(pg_temp.falla(format('select public.registro_para_escribir(%L)', reg)) = '42501', 'La función interna no se puede llamar desde la app');
  -- B, en su propio bus, no puede usar conductor de A.
  perform pg_temp.ok(pg_temp.falla_guardar(pg_temp.recibo('2026-03-08', '{"vehiculo_id": "b3100000-0000-0000-0000-000000000001", "lineas": []}'))
    = 'registro_diario_conductor_fk', 'RN-DAT-07 no se mezcla un bus de B con un conductor de A');
  reset role;

  -- Conductor de A
  perform pg_temp.entrar('c3000000-0000-0000-0000-000000000001');
  set local role authenticated;
  select (select count(*) from public.registro_diario) + (select count(*) from public.registro_diario_linea)
       + (select count(*) from public.carga_combustible) + (select count(*) from public.registro_diario_detalle) into n;
  perform pg_temp.ok(n = 0, 'RN-ACC-02 el conductor no ve los recibos');
  perform pg_temp.ok(pg_temp.falla_guardar(pg_temp.recibo('2026-03-08', '{"lineas": []}')) = '42501', 'El conductor no registra recibos');
  perform pg_temp.ok(pg_temp.falla(format('select public.anular_registro_diario(%L, %L)', reg, 'x')) = '42501', 'El conductor no anula recibos');
  reset role;

  -- Anónimo
  set local role anon;
  perform pg_temp.ok(pg_temp.falla('select * from public.registro_diario') = '42501'
    and pg_temp.falla('select * from public.registro_diario_linea') = '42501'
    and pg_temp.falla('select * from public.carga_combustible') = '42501'
    and pg_temp.falla('select * from public.registro_diario_detalle') = '42501', 'RN-ACC-04 anon no lee la operación');
  perform pg_temp.ok(pg_temp.falla($q$select public.guardar_registro_diario('{}')$q$) = '42501', 'RN-ACC-04 anon no llama a las funciones');
  reset role;
end $$;

do $$ begin raise notice '=== TODAS LAS PRUEBAS PASARON ==='; end $$;

rollback;
