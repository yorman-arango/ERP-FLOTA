-- supabase/tests/resumen.sql
-- Pruebas del Resumen con gráficas: varios meses, categorías más grandes y días de los bordes del mes.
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

create or replace function pg_temp.org() returns uuid language sql immutable as $$ select 'aa140000-0000-0000-0000-000000000001'::uuid; $$;
create or replace function pg_temp.gasto(p_codigo text, p_valor bigint, p_fecha date default '2026-03-10')
returns uuid language sql as $$
  select public.guardar_gasto(jsonb_build_object('organizacion_id', pg_temp.org(), 'vehiculo_id', null, 'valor', p_valor, 'fecha_servicio', p_fecha, 'fecha_caja', p_fecha,
    'categoria_id', (select id from public.categoria_gasto where codigo = p_codigo and organizacion_id = pg_temp.org())));
$$;
create or replace function pg_temp.categorias(p_cuantas integer default 4)
returns text language sql stable as $$
  select string_agg(coalesce(c.nombre, 'LAS DEMÁS') || ' ' || c.valor, ', ') from public.resumen_categorias(pg_temp.org(), '2026-03-20', p_cuantas) c;
$$;

insert into auth.users (id, email) values
  ('a1400000-0000-0000-0000-000000000001', 'prop.a14@prueba.local'),
  ('a1400000-0000-0000-0000-000000000002', 'admin.a14@prueba.local'),
  ('b1400000-0000-0000-0000-000000000001', 'prop.b14@prueba.local'),
  ('c1400000-0000-0000-0000-000000000001', 'cond.a14@prueba.local');
insert into public.organizacion (id, nombre) values
  ('aa140000-0000-0000-0000-000000000001', 'Org A14'),
  ('bb140000-0000-0000-0000-000000000001', 'Org B14');
insert into public.membresia (organizacion_id, usuario_id, rol) values
  ('aa140000-0000-0000-0000-000000000001', 'a1400000-0000-0000-0000-000000000001', 'propietario'),
  ('aa140000-0000-0000-0000-000000000001', 'a1400000-0000-0000-0000-000000000002', 'administrador'),
  ('aa140000-0000-0000-0000-000000000001', 'c1400000-0000-0000-0000-000000000001', 'conductor'),
  ('bb140000-0000-0000-0000-000000000001', 'b1400000-0000-0000-0000-000000000001', 'propietario');
insert into public.vehiculo (id, organizacion_id, placa) values
  ('a1410000-0000-0000-0000-000000000001', 'aa140000-0000-0000-0000-000000000001', 'AAA141');
insert into public.conductor (id, organizacion_id, nombre, cedula) values
  ('ca140000-0000-0000-0000-000000000001', 'aa140000-0000-0000-0000-000000000001', 'Conductor Ficticio', '91401');

do $$
declare
  org uuid := pg_temp.org();
  r record; quien uuid; dia date;
begin
  perform pg_temp.entrar('a1400000-0000-0000-0000-000000000002');
  set local role authenticated;
  -- Enero: −20.000. Febrero: 500.000 + 10.000 − 100.000 = 410.000. Marzo: −150.000.
  perform pg_temp.gasto('otros', 20000, '2026-01-31');
  -- En el primer y el último día del mes.
  foreach dia in array array['2026-02-01', '2026-02-28']::date[] loop
    perform public.guardar_registro_diario(jsonb_build_object('vehiculo_id', 'a1410000-0000-0000-0000-000000000001', 'fecha_servicio', dia, 'estado_dia', 'trabajo',
      'conductor_id', 'ca140000-0000-0000-0000-000000000001', 'pasajeros', 1, 'viajes', 1, 'total_recibo', 250000, 'neto_recibo', 205000, 'sin_tanqueo', true,
      'lineas', jsonb_build_array(jsonb_build_object('sentido', 'adicion', 'valor', 5000,
        'concepto_id', (select id from public.concepto where codigo = 'reposicion' and organizacion_id = org)), jsonb_build_object('sentido', 'descuento', 'valor', 50000,
        'concepto_id', (select id from public.concepto where codigo = 'sueldo' and organizacion_id = org)))));
  end loop;
  perform pg_temp.gasto('conductor', 50000, '2026-03-01');
  perform pg_temp.gasto('mantenimiento', 40000);
  perform pg_temp.gasto('seguros', 30000);
  perform pg_temp.gasto('varios', 20000);
  perform pg_temp.gasto('otros', 10000);

  perform pg_temp.ok((select array_agg(m.mes order by m.mes) from public.resumen_meses(org, '2026-03-20', 3) m) = array['2026-01-01', '2026-02-01', '2026-03-01']::date[], 'Trae los meses pedidos, hasta el indicado');
  perform pg_temp.ok((select array_agg(m.utilidad) from public.resumen_meses(org, '2026-03-20', 3) m) = array[-20000, 410000, -150000]::bigint[], 'El resultado de cada mes, del más viejo al más nuevo');
  perform pg_temp.ok((select array_agg(m.cambio) from public.resumen_meses(org, '2026-03-20', 3) m) = array[null, 430000, -560000]::bigint[], 'El cambio es contra el mes anterior');
  perform pg_temp.ok((select count(*) from public.resumen_meses(org, '2026-03-20')) = 6 and (select min(m.mes) from public.resumen_meses(org, '2026-03-20') m) = '2025-10-01', 'Por defecto son seis meses, aunque cambien de año');
  perform pg_temp.ok((select count(*) from public.resumen_meses(org, '2026-03-20', 500)) = 12 and (select count(*) from public.resumen_meses(org, '2026-03-20', 0)) = 1, 'La cantidad de meses tiene límite');
  perform pg_temp.ok((select bool_and(m.utilidad = l.utilidad and m.producido = l.producido and m.gastos = l.gastos and m.reposiciones = l.reposiciones)
    from public.resumen_meses(org, '2026-03-20') m cross join lateral public.liquidacion_mes(org, m.mes) l where l.tipo = 'total'), 'RN-LIQ-01 Resumen y Liquidación dan lo mismo');
  perform pg_temp.ok((select bool_and(m.incompleto and not m.cerrado) from public.resumen_meses(org, '2026-03-20') m), 'RN-LIQ-12 un mes con datos por completar se marca');

  -- Los días de los bordes caen en su mes
  select * into r from public.liquidacion_mes(org, '2026-02-10') l where l.tipo = 'vehiculo';
  perform pg_temp.ok(r.dias_trabajados = 2 and r.dias_sin_dato = 26 and r.producido = 500000 and r.gastos = 100000, 'RN-TIE-02 el primer y el último día del mes entran en su mes');
  perform pg_temp.ok((select jsonb_object_agg(g.tipo, g.valor) from public.gastos_mes(org, '2026-02-10') g where g.tipo in ('total', 'reposicion')) = '{"total": 100000, "reposicion": 10000}', 'Gastos usa los mismos días');
  perform pg_temp.ok((select g.valor from public.gastos_mes(org, '2026-01-10') g where g.tipo = 'total') = 20000 and (select g.valor from public.gastos_mes(org, '2026-01-10') g where g.tipo = 'reposicion') = 0
    and (select g.valor from public.gastos_mes(org, '2026-03-10') g where g.tipo = 'total') = 150000, 'Lo del último día no pasa al mes siguiente ni lo del primero al anterior');

  -- Categorías: 50.000, 40.000, 30.000, 20.000 y 10.000
  perform pg_temp.ok(pg_temp.categorias(3) = 'Conductor 50000, Mantenimiento 40000, Seguros e impuestos 30000, LAS DEMÁS 30000', 'Las más grandes por su nombre y el resto sumado al final');
  perform pg_temp.ok(pg_temp.categorias(4) = 'Conductor 50000, Mantenimiento 40000, Seguros e impuestos 30000, Varios 20000, Otros 10000', 'Si solo sobra una, sale con su nombre');
  perform pg_temp.ok(pg_temp.categorias(9) = pg_temp.categorias(4) and pg_temp.categorias(1) = 'Conductor 50000, LAS DEMÁS 100000', 'Las demás pueden sumar más que la primera y siguen al final');
  perform pg_temp.ok((select sum(c.valor) from public.resumen_categorias(org, '2026-03-20', 2) c) = (select l.gastos from public.liquidacion_mes(org, '2026-03-01') l where l.tipo = 'total'), 'RN-LIQ-01 las categorías suman los gastos de Liquidación');
  perform pg_temp.ok(not exists (select 1 from public.resumen_categorias(org, '2025-12-01')), 'Un mes sin gastos no trae categorías');

  -- Mes cerrado: sale la foto
  perform pg_temp.entrar('a1400000-0000-0000-0000-000000000001');
  perform public.cerrar_mes(org, '2026-02-01', 'Prueba');
  select * into r from public.resumen_meses(org, '2026-03-20') m where m.mes = '2026-02-01';
  perform pg_temp.ok(r.cerrado and not r.incompleto and r.utilidad = 410000, 'Un mes cerrado ya no sale como incompleto');
  reset role;
  update public.cierre_periodo set totales_snapshot = replace(totales_snapshot::text, '410000', '399999')::jsonb where organizacion_id = org;
  set local role authenticated;
  perform pg_temp.ok((select m.utilidad from public.resumen_meses(org, '2026-03-20') m where m.mes = '2026-02-01') = 399999, 'RN-LIQ-14 un mes cerrado muestra su foto');
  perform public.reabrir_mes(org, '2026-02-01', 'Prueba');
  select * into r from public.resumen_meses(org, '2026-03-20') m where m.mes = '2026-02-01';
  perform pg_temp.ok(not r.cerrado and r.incompleto, 'Al reabrirlo vuelve a salir como incompleto');
  reset role;

  foreach quien in array array['b1400000-0000-0000-0000-000000000001', 'c1400000-0000-0000-0000-000000000001']::uuid[] loop
    perform pg_temp.entrar(quien);
    set local role authenticated;
    perform pg_temp.ok((select count(*) from public.resumen_meses(org, '2026-03-20')) + (select count(*) from public.resumen_categorias(org, '2026-03-20')) = 0, format('RN-ACC-02 %s no ve el resumen de A', left(quien::text, 2)));
    reset role;
  end loop;
  set local role anon;
  perform pg_temp.ok(pg_temp.falla('select * from public.resumen_meses(null, null)') = '42501' and pg_temp.falla('select * from public.resumen_categorias(null, null)') = '42501', 'RN-ACC-04 anon no usa el resumen');
  reset role;
end $$;

do $$ begin raise notice '=== TODAS LAS PRUEBAS PASARON ==='; end $$;

rollback;
