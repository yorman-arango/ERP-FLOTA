-- supabase/tests/liquidacion.sql
-- Pruebas del módulo 5, etapa A: cuánto dejó cada bus en el mes.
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

create or replace function pg_temp.cat(p_codigo text)
returns uuid language sql stable as $$ select id from public.categoria_gasto where codigo = p_codigo and organizacion_id = 'aa110000-0000-0000-0000-000000000001'; $$;
-- Fila de la liquidación: placa, 'total' o 'generales'.
create or replace function pg_temp.liq(p_cual text, p_mes date default '2026-02-10')
returns table (producido bigint, reposiciones bigint, gastos bigint, utilidad bigint, diferencia_neto bigint, dias_trabajados integer,
  dias_sin_dato integer, dias_por_revisar integer, dias_sin_acpm integer, fijos integer, provisional boolean)
language sql stable as $$
  select l.producido, l.reposiciones, l.gastos, l.utilidad, l.diferencia_neto, l.dias_trabajados, l.dias_sin_dato, l.dias_por_revisar,
         l.dias_sin_acpm, l.fijos_por_confirmar, l.provisional
  from public.liquidacion_mes('aa110000-0000-0000-0000-000000000001', p_mes) l where coalesce(l.placa, l.tipo) = p_cual;
$$;
create or replace function pg_temp.gasto(p_valor bigint, p_cambios jsonb default '{}')
returns uuid language sql as $$
  select public.guardar_gasto(jsonb_build_object('organizacion_id', 'aa110000-0000-0000-0000-000000000001', 'vehiculo_id', 'a1110000-0000-0000-0000-000000000001',
    'categoria_id', pg_temp.cat('mantenimiento'), 'valor', p_valor, 'fecha_servicio', '2026-02-15', 'fecha_caja', '2026-02-15') || p_cambios);
$$;
-- Un recibo de 500.000 con sueldo 100.000, devolución 10.000, reposición 20.000, ACPM 150.000 del producido y 40.000 del chip.
create or replace function pg_temp.recibo(p_bus uuid, p_fecha date, p_neto bigint)
returns uuid language sql as $$
  select public.guardar_registro_diario(jsonb_build_object(
    'vehiculo_id', p_bus, 'fecha_servicio', p_fecha, 'estado_dia', 'trabajo', 'conductor_id', 'ca110000-0000-0000-0000-000000000001',
    'pasajeros', 1, 'viajes', 1, 'total_recibo', 500000, 'neto_recibo', p_neto,
    'lineas', (select jsonb_agg(jsonb_build_object('concepto_id', c.id, 'sentido', c.sentido, 'valor', x.v))
               from (values ('sueldo', 100000), ('devolucion', 10000), ('reposicion', 20000)) x(k, v)
               join public.concepto c on c.codigo = x.k and c.organizacion_id = 'aa110000-0000-0000-0000-000000000001'),
    'cargas', '[{"valor": 150000, "pagado_con": "producido"}, {"valor": 40000, "pagado_con": "otro_medio"}]'::jsonb));
$$;

insert into auth.users (id, email) values
  ('a1100000-0000-0000-0000-000000000001', 'prop.a11@prueba.local'),
  ('b1100000-0000-0000-0000-000000000001', 'prop.b11@prueba.local'),
  ('c1100000-0000-0000-0000-000000000001', 'cond.a11@prueba.local');
insert into public.organizacion (id, nombre) values
  ('aa110000-0000-0000-0000-000000000001', 'Org A11'),
  ('bb110000-0000-0000-0000-000000000001', 'Org B11');
insert into public.membresia (organizacion_id, usuario_id, rol) values
  ('aa110000-0000-0000-0000-000000000001', 'a1100000-0000-0000-0000-000000000001', 'propietario'),
  ('aa110000-0000-0000-0000-000000000001', 'c1100000-0000-0000-0000-000000000001', 'conductor'),
  ('bb110000-0000-0000-0000-000000000001', 'b1100000-0000-0000-0000-000000000001', 'propietario');
insert into public.vehiculo (id, organizacion_id, placa) values
  ('a1110000-0000-0000-0000-000000000001', 'aa110000-0000-0000-0000-000000000001', 'AAA111'),
  ('a1110000-0000-0000-0000-000000000002', 'aa110000-0000-0000-0000-000000000001', 'AAA112');
insert into public.conductor (id, organizacion_id, usuario_id, nombre, cedula) values
  ('ca110000-0000-0000-0000-000000000001', 'aa110000-0000-0000-0000-000000000001', 'c1100000-0000-0000-0000-000000000001', 'Conductor Ficticio', '91101');
insert into public.asignacion (organizacion_id, vehiculo_id, conductor_id, fecha_inicio) values
  ('aa110000-0000-0000-0000-000000000001', 'a1110000-0000-0000-0000-000000000001', 'ca110000-0000-0000-0000-000000000001', '2026-01-01');

do $$
declare
  org uuid := 'aa110000-0000-0000-0000-000000000001';
  bus1 uuid := 'a1110000-0000-0000-0000-000000000001';
  bus2 uuid := 'a1110000-0000-0000-0000-000000000002';
  hoy date := public.hoy('aa110000-0000-0000-0000-000000000001');
  r record; g uuid; reg uuid; fijo uuid; quien uuid; d date;
begin
  perform pg_temp.entrar('a1100000-0000-0000-0000-000000000001');
  set local role authenticated;

  -- Calculado a mano. Neto de cada recibo: 500.000 + 20.000 − 110.000 − 150.000 = 260.000.
  -- Gastos de cada recibo: 100.000 + 10.000 + 150.000 + 40.000 = 300.000. Deja 220.000.
  perform pg_temp.recibo(bus1, '2026-02-01', 260000);
  reg := pg_temp.recibo(bus1, '2026-02-02', 255000);
  select * into r from pg_temp.liq('AAA111');
  perform pg_temp.ok(r.producido = 1000000 and r.reposiciones = 40000 and r.gastos = 600000 and r.utilidad = 440000, 'RN-LIQ-09 utilidad = producido + reposiciones − gastos');
  perform pg_temp.ok(r.diferencia_neto = 5000, 'Lo que faltó en los recibos se muestra aparte, no cambia la utilidad');
  perform pg_temp.ok(r.dias_trabajados = 2 and r.dias_sin_dato = 26 and r.dias_por_revisar = 1 and r.provisional, 'RN-LIQ-12 un mes incompleto es provisional y dice qué falta');

  perform pg_temp.ok((select provisional from pg_temp.liq('total')), 'RN-LIQ-12 si a un bus le falta algo, el total de la flota también es provisional');

  -- Gastos fuera del recibo
  g := pg_temp.gasto(50000);
  perform pg_temp.gasto(30000, '{"fecha_caja": null, "proveedor_nuevo": "Taller Ficticio"}');
  perform pg_temp.gasto(7000, '{"fecha_servicio": "2026-01-31"}');
  select * into r from pg_temp.liq('AAA111');
  perform pg_temp.ok(r.gastos = 680000 and r.utilidad = 360000, 'RN-LIQ-09 lo fiado resta en su mes; lo de otro mes no, aunque se pague en este');
  perform public.anular_gasto(g, 'Prueba');
  perform pg_temp.ok((select utilidad from pg_temp.liq('AAA111')) = 410000, 'Un gasto anulado no resta');

  -- Generales y otro bus
  perform pg_temp.gasto(9000, '{"vehiculo_id": null}');
  perform pg_temp.recibo(bus2, '2026-02-01', 260000);
  select * into r from pg_temp.liq('generales');
  perform pg_temp.ok(r.gastos = 9000 and r.utilidad = -9000 and (select utilidad from pg_temp.liq('AAA111')) = 410000, 'RN-LIQ-11 los gastos generales van aparte, sin repartirse');
  select * into r from pg_temp.liq('total');
  perform pg_temp.ok(r.producido = 1500000 and r.reposiciones = 60000 and r.gastos = 939000 and r.utilidad = 621000, 'RN-LIQ-10 total de la flota: 410.000 + 220.000 − 9.000');
  perform pg_temp.ok(r.utilidad = (select sum(l.utilidad) from public.liquidacion_mes(org, '2026-02-01') l where l.tipo <> 'total'), 'RN-LIQ-10 los buses más los generales dan el total');

  -- Una sola cifra en todas las pantallas
  perform pg_temp.ok((select bool_and(l.gastos = (select m.valor from public.gastos_mes(org, '2026-02-01', l.vehiculo_id) m where m.tipo = 'total'))
    from public.liquidacion_mes(org, '2026-02-01') l where l.tipo = 'vehiculo')
    and r.gastos = (select valor from public.gastos_mes(org, '2026-02-01') where tipo = 'total')
    and r.reposiciones = (select valor from public.gastos_mes(org, '2026-02-01') where tipo = 'reposicion'), 'RN-LIQ-01 Gastos y Liquidación dan lo mismo');
  perform pg_temp.ok((select l.producido = o.total_recibo and l.dias_sin_dato = o.dias_sin_dato from public.liquidacion_mes(org, '2026-02-01') l, public.resumen_mes_operacion(bus1, '2026-02-01') o where l.vehiculo_id = bus1), 'RN-LIQ-01 Registro diario y Liquidación dan lo mismo');

  perform public.anular_registro_diario(reg, 'Prueba');
  perform pg_temp.ok((select producido from pg_temp.liq('AAA111')) = 500000, 'Un recibo anulado no cuenta');

  -- Mes completo: solo entonces deja de ser provisional
  for d in select generate_series('2026-02-02'::timestamp, '2026-02-28', '1 day')::date loop
    perform public.guardar_registro_diario(jsonb_build_object('vehiculo_id', bus1, 'fecha_servicio', d, 'estado_dia', 'no_trabajo'));
    perform public.guardar_registro_diario(jsonb_build_object('vehiculo_id', bus2, 'fecha_servicio', d, 'estado_dia', 'no_trabajo'));
  end loop;
  perform pg_temp.ok(not (select provisional from pg_temp.liq('AAA111')) and not (select provisional from pg_temp.liq('total')), 'Un mes completo no es provisional');
  fijo := public.guardar_gasto_fijo(jsonb_build_object('organizacion_id', org, 'nombre', 'Seguro', 'vehiculo_id', bus1, 'categoria_id', pg_temp.cat('seguros'),
    'valor', 60000, 'dia', 5, 'desde', '2026-02-01', 'hasta', '2026-02-01'));
  select * into r from pg_temp.liq('AAA111');
  perform pg_temp.ok(r.fijos = 1 and r.provisional and r.gastos = 330000 and (select provisional and fijos = 1 from pg_temp.liq('total'))
    and not (select provisional from pg_temp.liq('AAA112')), 'RN-LIQ-12 un gasto fijo sin confirmar no resta, pero deja el mes provisional');
  perform public.confirmar_gasto_fijo(jsonb_build_object('gasto_fijo_id', fijo, 'mes', '2026-02-01', 'valor', 60000, 'fecha_servicio', '2026-02-05', 'fecha_caja', '2026-02-05'));
  select * into r from pg_temp.liq('AAA111');
  perform pg_temp.ok(r.fijos = 0 and not r.provisional and r.gastos = 390000, 'Al confirmarlo resta y el mes queda completo');
  perform pg_temp.ok((select bool_and(provisional) from public.liquidacion_mes(org, hoy)), 'El mes en curso siempre es provisional');

  -- Buses inactivos
  update public.vehiculo set activo = false, motivo_inactivacion = 'prueba' where id = bus2;
  perform pg_temp.ok((select utilidad from pg_temp.liq('AAA112')) = 220000 and not exists (select 1 from pg_temp.liq('AAA112', '2026-01-01')), 'Un bus inactivo aparece solo en los meses en que tuvo movimiento');
  perform pg_temp.gasto(4000, jsonb_build_object('vehiculo_id', bus2, 'fecha_servicio', '2026-01-10'));
  perform pg_temp.ok((select gastos from pg_temp.liq('AAA112', '2026-01-01')) = 4000 and (select gastos from pg_temp.liq('total', '2026-01-01')) = 11000, 'Un gasto de un bus inactivo no desaparece del total');
  reset role;

  foreach quien in array array['b1100000-0000-0000-0000-000000000001', 'c1100000-0000-0000-0000-000000000001']::uuid[] loop
    perform pg_temp.entrar(quien);
    set local role authenticated;
    perform pg_temp.ok((select count(*) from public.liquidacion_mes(org, '2026-02-01')) = 0, format('RN-ACC-02 %s no ve la liquidación de A', left(quien::text, 2)));
    reset role;
  end loop;
  set local role anon;
  perform pg_temp.ok(pg_temp.falla(format('select * from public.liquidacion_mes(%L, %L)', org, '2026-02-01')) = '42501', 'RN-ACC-04 anon no usa la liquidación');
  reset role;
end $$;

do $$ begin raise notice '=== TODAS LAS PRUEBAS PASARON ==='; end $$;

rollback;
