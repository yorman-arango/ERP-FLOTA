-- supabase/tests/anticipos_fondo.sql
-- Pruebas del anticipo y el fondo que se separan cada día.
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

-- Recibo de 200.000 con 30.000 de rifa y 20.000 de ACPM del producido: el neto es 150.000.
create or replace function pg_temp.recibo(p_fecha date, p_cambios jsonb default '{}', p_bus uuid default 'a1510000-0000-0000-0000-000000000001')
returns uuid language sql as $$
  select public.guardar_registro_diario(jsonb_build_object(
    'vehiculo_id', p_bus, 'fecha_servicio', p_fecha, 'estado_dia', 'trabajo',
    'conductor_id', 'ca150000-0000-0000-0000-000000000001', 'pasajeros', 1, 'viajes', 1,
    'total_recibo', 200000, 'neto_recibo', 150000,
    'lineas', jsonb_build_array(jsonb_build_object('concepto_id', (select id from public.concepto where codigo = 'alistada' and organizacion_id = 'aa150000-0000-0000-0000-000000000001'),
      'sentido', 'descuento', 'valor', 30000)),
    'cargas', jsonb_build_array(jsonb_build_object('valor', 20000, 'pagado_con', 'producido'))) || p_cambios);
$$;

insert into auth.users (id, email) values
  ('a1500000-0000-0000-0000-000000000001', 'prop.a15@prueba.local'),
  ('b1500000-0000-0000-0000-000000000001', 'prop.b15@prueba.local'),
  ('c1500000-0000-0000-0000-000000000001', 'cond.a15@prueba.local');
insert into public.organizacion (id, nombre) values
  ('aa150000-0000-0000-0000-000000000001', 'Org A15'),
  ('bb150000-0000-0000-0000-000000000001', 'Org B15');
insert into public.membresia (organizacion_id, usuario_id, rol) values
  ('aa150000-0000-0000-0000-000000000001', 'a1500000-0000-0000-0000-000000000001', 'propietario'),
  ('aa150000-0000-0000-0000-000000000001', 'c1500000-0000-0000-0000-000000000001', 'conductor'),
  ('bb150000-0000-0000-0000-000000000001', 'b1500000-0000-0000-0000-000000000001', 'propietario');
insert into public.vehiculo (id, organizacion_id, placa) values
  ('a1510000-0000-0000-0000-000000000001', 'aa150000-0000-0000-0000-000000000001', 'AAA151'),
  ('a1510000-0000-0000-0000-000000000002', 'aa150000-0000-0000-0000-000000000001', 'AAA152'),
  ('b1510000-0000-0000-0000-000000000001', 'bb150000-0000-0000-0000-000000000001', 'BBB151');
insert into public.conductor (id, organizacion_id, usuario_id, nombre, cedula) values
  ('ca150000-0000-0000-0000-000000000001', 'aa150000-0000-0000-0000-000000000001', 'c1500000-0000-0000-0000-000000000001', 'Conductor Ficticio', '9151');

-- El conductor tiene bus asignado: ve el bus, pero no la plata.
insert into public.asignacion (organizacion_id, vehiculo_id, conductor_id, fecha_inicio) values
  ('aa150000-0000-0000-0000-000000000001', 'a1510000-0000-0000-0000-000000000001', 'ca150000-0000-0000-0000-000000000001', '2026-01-01');

-- ---------------------------------------------------------------- 1. Reglas y cuentas
-- Marzo de 2026: el 2 es lunes. Abril: el 1 es miércoles.

do $$
declare
  org  uuid := 'aa150000-0000-0000-0000-000000000001';
  bus  uuid := 'a1510000-0000-0000-0000-000000000001';
  bus2 uuid := 'a1510000-0000-0000-0000-000000000002';
  d public.registro_diario_detalle; f record; reg uuid; reg2 uuid; antes bigint; n int; nota text;
begin
  perform pg_temp.entrar('a1500000-0000-0000-0000-000000000001');
  set local role authenticated;

  reg := pg_temp.recibo('2026-03-31');
  select * into d from public.registro_diario_detalle where id = reg;
  perform pg_temp.ok(d.anticipo = 0 and d.fondo = 0 and d.queda = 150000 and d.estado = 'cuadra', 'Un recibo sin anticipo ni fondo queda en cero');
  select utilidad into antes from public.liquidacion_mes(org, '2026-03-01') where tipo = 'total';

  perform public.fijar_inicio_recoleccion(bus, '2026-03-31', 0);
  perform pg_temp.recibo('2026-03-31', jsonb_build_object('id', reg, 'anticipo', 100000, 'fondo', 10000,
    'lineas', '[]'::jsonb, 'cargas', '[]'::jsonb, 'sin_tanqueo', true, 'total_recibo', 150000));
  perform pg_temp.recibo('2026-03-31', jsonb_build_object('id', reg, 'anticipo', 100000, 'fondo', 10000));
  select * into d from public.registro_diario_detalle where id = reg;
  perform pg_temp.ok(d.anticipo = 100000 and d.fondo = 10000 and d.queda = 40000, 'RN-APA-01 queda = neto del recibo menos anticipo y fondo');
  perform pg_temp.ok(d.estado = 'cuadra' and d.neto_calculado = 150000 and d.neto_recibo = 150000, 'RN-APA-01 separar plata no descuadra el recibo');
  perform pg_temp.ok((select utilidad from public.liquidacion_mes(org, '2026-03-01') where tipo = 'total') = antes
    and (select valor from public.gastos_mes(org, '2026-03-01') where tipo = 'total') = 50000, 'RN-GAS-03 el anticipo y el fondo no son gasto ni bajan lo que dejó el bus');
  select * into f from public.saldo_por_recoger where vehiculo_id = bus;
  perform pg_temp.ok(f.netos = 150000 and f.apartado = 110000 and f.saldo = 40000, 'RN-APA-02 lo separado ya no está por recoger');

  -- Una app sin actualizar no envía los campos.
  perform pg_temp.recibo('2026-03-31', jsonb_build_object('id', reg, 'pasajeros', 2));
  select * into d from public.registro_diario_detalle where id = reg;
  perform pg_temp.ok(d.pasajeros = 2 and d.anticipo = 100000 and d.fondo = 10000, 'Corregir sin enviar los campos no borra lo separado');
  perform pg_temp.recibo('2026-03-31', jsonb_build_object('id', reg, 'anticipo', null, 'fondo', 0));
  select * into d from public.registro_diario_detalle where id = reg;
  perform pg_temp.ok(d.anticipo = 0 and d.fondo = 0, 'Dejar los campos vacíos sí los borra');
  perform pg_temp.recibo('2026-03-31', jsonb_build_object('id', reg, 'anticipo', 100000, 'fondo', 10000));

  perform pg_temp.ok(pg_temp.falla($q$select pg_temp.recibo('2026-03-20', '{"anticipo": -1}')$q$) = 'registro_diario_apartado_valido'
    and pg_temp.falla($q$select pg_temp.recibo('2026-03-20', '{"fondo": -1}')$q$) = 'registro_diario_apartado_valido', 'RN-APA-01 no hay anticipo ni fondo negativos');
  nota := '{"estado_dia":"no_trabajo","conductor_id":null,"pasajeros":null,"viajes":null,"total_recibo":null,"neto_recibo":null,"lineas":[],"cargas":[]}';
  perform pg_temp.ok(pg_temp.falla(format('select pg_temp.recibo(%L, %L::jsonb || %L)', '2026-03-20', nota, '{"anticipo": 5}')) = 'registro_diario_no_trabajo_sin_apartado',
    'RN-OPE-12 un día sin trabajar no lleva anticipo');
  reg2 := pg_temp.recibo('2026-03-29', '{"anticipo": 7000, "fondo": 1000}');
  perform pg_temp.recibo('2026-03-29', nota::jsonb || jsonb_build_object('id', reg2));
  perform pg_temp.ok((select anticipo + fondo from public.registro_diario where id = reg2) = 0, 'Pasar un día a «no trabajó» quita lo separado');

  -- Semana del lunes 30 de marzo al domingo 5 de abril
  perform pg_temp.recibo('2026-03-30', '{"anticipo": 1}');
  perform pg_temp.recibo('2026-03-01', '{"anticipo": 20}');
  perform pg_temp.recibo('2026-04-05', '{"anticipo": 300, "fondo": 5}');
  perform pg_temp.recibo('2026-04-06', '{"anticipo": 4000}');
  perform pg_temp.recibo('2026-04-30', '{"anticipo": 50000}');
  perform pg_temp.recibo('2026-05-01', '{"anticipo": 600000}');
  select count(*), min(fecha)::text || ' ' || max(fecha)::text into n, nota from public.semana_operacion(bus, '2026-04-02') where tipo = 'dia';
  perform pg_temp.ok(n = 7 and nota = '2026-03-30 2026-04-05', 'La semana va de lunes a domingo, aunque cambie el mes');
  select * into f from public.semana_operacion(bus, '2026-03-31') where fecha = '2026-03-31';
  perform pg_temp.ok(f.producido = 200000 and f.gastos = 50000 and f.neto = 150000 and f.anticipo = 100000 and f.fondo = 10000 and f.queda = 40000 and f.estado = 'cuadra',
    'La semana muestra producido, gastos con ACPM, neto, anticipo, fondo y lo que queda');
  perform pg_temp.ok((select estado from public.semana_operacion(bus, '2026-03-31') where fecha = '2026-04-01') = 'sin_dato'
    and (select estado from public.semana_operacion(bus, public.hoy(org) + 7) where fecha = public.hoy(org) + 7) = 'futuro', 'La semana distingue «sin dato» de los días por venir');
  select * into f from public.semana_operacion(bus, '2026-03-31') where tipo = 'semana';
  perform pg_temp.ok(f.anticipo = 100301 and f.fondo = 10005 and f.producido = 600000 and f.queda = 450000 - 110306, 'El total de la semana suma solo sus siete días');
  perform pg_temp.ok((select anticipo from public.semana_operacion(bus, '2026-04-02') where tipo = 'semana') = 100301, 'El total de la semana no toma el lunes siguiente');
  perform pg_temp.ok((select anticipo from public.semana_operacion(bus, '2026-03-31') where tipo = 'mes') = 100021
    and (select anticipo from public.semana_operacion(bus, '2026-04-02') where tipo = 'mes') = 54300, 'El acumulado del mes va del primero al último día');

  -- Mes por bus
  perform pg_temp.recibo('2026-04-10', '{"anticipo": 9, "fondo": 2}', bus2);
  select * into f from public.apartados_mes(org, '2026-04-15') where tipo = 'total';
  perform pg_temp.ok(f.anticipo = 54309 and f.dias_con_anticipo = 4 and f.fondo = 7 and f.dias_con_fondo = 2, 'RN-APA-03 el acumulado del mes suma todos los buses');
  select * into f from public.apartados_mes(org, '2026-04-01') where vehiculo_id = bus2;
  perform pg_temp.ok(f.placa = 'AAA152' and f.anticipo = 9 and f.dias_con_anticipo = 1, 'RN-APA-03 y se ve por bus');
  update public.vehiculo set activo = false, motivo_inactivacion = 'prueba' where id = bus2;
  perform pg_temp.ok((select count(*) from public.apartados_mes(org, '2026-04-01')) = 3 and (select count(*) from public.apartados_mes(org, '2026-03-01')) = 2,
    'Un bus inactivo solo aparece en los meses en que separó algo');

  -- Anular y cerrar
  perform public.anular_registro_diario(reg, 'prueba');
  perform pg_temp.ok((select anticipo from public.semana_operacion(bus, '2026-03-31') where tipo = 'mes') = 21
    and (select anticipo from public.apartados_mes(org, '2026-03-01') where tipo = 'total') = 21, 'Al anular el recibo se va lo que separó');
  perform public.cerrar_mes(org, '2026-03-01', 'prueba');
  reg := (select id from public.registro_diario where vehiculo_id = bus and fecha_servicio = '2026-03-30');
  perform pg_temp.ok(pg_temp.falla(format('select pg_temp.recibo(%L, %L)', '2026-03-30', json_build_object('id', reg, 'anticipo', 2))) = 'periodo_cerrado',
    'RN-OPE-03 en un mes cerrado no se cambia el anticipo');
  reset role;
end $$;

-- ---------------------------------------------------------------- 2. Aislamiento

do $$
declare
  quien uuid; bus uuid := 'a1510000-0000-0000-0000-000000000001'; org uuid := 'aa150000-0000-0000-0000-000000000001';
begin
  foreach quien in array array['b1500000-0000-0000-0000-000000000001', 'c1500000-0000-0000-0000-000000000001']::uuid[] loop
    perform pg_temp.entrar(quien);
    set local role authenticated;
    perform pg_temp.ok((select count(*) from public.semana_operacion(bus, '2026-04-02')) = 0 and (select count(*) from public.apartados_mes(org, '2026-04-01')) = 0,
      format('%s no ve lo separado en A', left(quien::text, 2)));
    reset role;
  end loop;
  set local role anon;
  perform pg_temp.ok(pg_temp.falla(format('select * from public.semana_operacion(%L, %L)', bus, '2026-04-02')) = '42501'
    and pg_temp.falla(format('select * from public.apartados_mes(%L, %L)', org, '2026-04-01')) = '42501', 'RN-ACC-04 anon no llama a las funciones');
  reset role;
end $$;

do $$ begin raise notice '=== TODAS LAS PRUEBAS PASARON ==='; end $$;

rollback;
