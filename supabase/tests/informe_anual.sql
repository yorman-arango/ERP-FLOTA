-- supabase/tests/informe_anual.sql
-- Pruebas del informe anual: suma lo mismo que la Liquidación, y un mes sin datos no es un mes en cero.
-- Se corre igual que aislamiento_y_reglas.sql. NUNCA contra producción. Termina en ROLLBACK: no deja datos.
-- Todos los datos y valores son ficticios. Usa el año pasado y el anterior para no depender del día en que se corre.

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

create or replace function pg_temp.org() returns uuid language sql immutable as $$ select 'aa190000-0000-0000-0000-000000000001'::uuid; $$;
create or replace function pg_temp.bus(n integer) returns uuid language sql immutable as $$ select ('a191000' || n || '-0000-0000-0000-000000000001')::uuid; $$;
-- El año pasado. pg_temp.dia(3, 10) = 10 de marzo de ese año.
create or replace function pg_temp.anio() returns integer language sql stable as $$ select extract(year from public.hoy(pg_temp.org()))::integer - 1; $$;
create or replace function pg_temp.dia(p_mes integer, p_dia integer, p_antes integer default 0)
returns date language sql stable as $$ select make_date(pg_temp.anio() - p_antes, p_mes, p_dia); $$;
create or replace function pg_temp.gasto(p_bus uuid, p_valor bigint, p_fecha date, p_codigo text default 'otros')
returns uuid language sql as $$
  select public.guardar_gasto(jsonb_build_object('organizacion_id', pg_temp.org(), 'vehiculo_id', p_bus, 'valor', p_valor, 'fecha_servicio', p_fecha, 'fecha_caja', p_fecha,
    'categoria_id', (select id from public.categoria_gasto where codigo = p_codigo and organizacion_id = pg_temp.org())));
$$;
create or replace function pg_temp.recibo(p_bus uuid, p_total bigint, p_fecha date, p_anticipo bigint default 0, p_fondo bigint default 0)
returns void language plpgsql as $$
begin
  perform public.guardar_registro_diario(jsonb_build_object('vehiculo_id', p_bus, 'fecha_servicio', p_fecha, 'estado_dia', 'trabajo',
    'conductor_id', 'ca190000-0000-0000-0000-000000000001', 'pasajeros', 1, 'viajes', 1, 'total_recibo', p_total, 'neto_recibo', p_total + 5000 - 50000, 'sin_tanqueo', true,
    'anticipo', p_anticipo, 'fondo', p_fondo,
    'lineas', jsonb_build_array(
      jsonb_build_object('sentido', 'adicion', 'valor', 5000, 'concepto_id', (select id from public.concepto where codigo = 'reposicion' and organizacion_id = pg_temp.org())),
      jsonb_build_object('sentido', 'descuento', 'valor', 50000, 'concepto_id', (select id from public.concepto where codigo = 'sueldo' and organizacion_id = pg_temp.org())))));
end;
$$;
-- Una cifra del informe. p_quien: 'total', 'generales' o el id de un bus. p_mes = 0: el año.
create or replace function pg_temp.i(p_campo text, p_mes integer default 0, p_quien text default 'total', p_anio integer default pg_temp.anio())
returns text language sql stable as $$
  select f ->> p_campo
  from jsonb_array_elements(public.informe_anual(pg_temp.org(), p_anio) -> 'filas') f
  where coalesce(f ->> 'vehiculo_id', f ->> 'tipo') = p_quien
    and f ->> 'mes' is not distinct from case when p_mes > 0 then make_date(p_anio, p_mes, 1)::text end;
$$;

insert into auth.users (id, email) values
  ('a1900000-0000-0000-0000-000000000001', 'prop.a19@prueba.local'),
  ('a1900000-0000-0000-0000-000000000002', 'admin.a19@prueba.local'),
  ('b1900000-0000-0000-0000-000000000001', 'prop.b19@prueba.local'),
  ('c1900000-0000-0000-0000-000000000001', 'cond.a19@prueba.local');
insert into public.organizacion (id, nombre) values
  ('aa190000-0000-0000-0000-000000000001', 'Org A19'),
  ('bb190000-0000-0000-0000-000000000001', 'Org B19');
insert into public.membresia (organizacion_id, usuario_id, rol) values
  ('aa190000-0000-0000-0000-000000000001', 'a1900000-0000-0000-0000-000000000001', 'propietario'),
  ('aa190000-0000-0000-0000-000000000001', 'a1900000-0000-0000-0000-000000000002', 'administrador'),
  ('aa190000-0000-0000-0000-000000000001', 'c1900000-0000-0000-0000-000000000001', 'conductor'),
  ('bb190000-0000-0000-0000-000000000001', 'b1900000-0000-0000-0000-000000000001', 'propietario');
insert into public.vehiculo (id, organizacion_id, placa) values
  (pg_temp.bus(1), pg_temp.org(), 'AAA191'), (pg_temp.bus(2), pg_temp.org(), 'AAA192'), (pg_temp.bus(3), pg_temp.org(), 'AAA193');
insert into public.conductor (id, organizacion_id, nombre, cedula) values
  ('ca190000-0000-0000-0000-000000000001', pg_temp.org(), 'Conductor Ficticio', '91901');

do $$
declare
  org uuid := pg_temp.org(); b1 uuid := pg_temp.bus(1); b2 uuid := pg_temp.bus(2);
  anio integer := pg_temp.anio(); quien uuid; j jsonb;
begin
  perform pg_temp.entrar('a1900000-0000-0000-0000-000000000002');
  set local role authenticated;
  perform pg_temp.ok((public.informe_anual(org, anio) ->> 'primer_anio')::integer = anio + 1, 'Sin datos, el primer año es el actual');

  -- Bus 1: ene 305.000, feb −20.000, dic 155.000 = 440.000. Bus 2: ene 155.000. Generales: marzo −30.000.
  perform pg_temp.recibo(b1, 350000, pg_temp.dia(1, 1), 10000, 2000);
  perform pg_temp.gasto(b1, 20000, pg_temp.dia(2, 28));
  perform pg_temp.recibo(b1, 200000, pg_temp.dia(12, 31), 5000, 1000);
  perform pg_temp.recibo(b2, 200000, pg_temp.dia(1, 10), 7000, 500);
  perform pg_temp.gasto(null, 30000, pg_temp.dia(3, 5), 'seguros');
  -- El año anterior: el bus 1 dejó 105.000 en enero y −8.000 en abril.
  perform pg_temp.recibo(b1, 150000, pg_temp.dia(1, 5, 1));
  perform pg_temp.gasto(b1, 8000, pg_temp.dia(4, 5, 1));

  j := public.informe_anual(org, anio);
  perform pg_temp.ok((j ->> 'primer_anio')::integer = anio - 1, 'Dice desde qué año hay datos');
  perform pg_temp.ok(jsonb_array_length(j -> 'filas') = 5 * 13, 'La flota, los tres buses y los generales, cada uno con doce meses y el año');
  perform pg_temp.ok(pg_temp.i('utilidad') = '565000' and pg_temp.i('ingresos') = '765000' and pg_temp.i('producido') = '750000'
    and pg_temp.i('reposiciones') = '15000' and pg_temp.i('gastos') = '200000', 'RN-LIQ-09 el año de la flota');
  perform pg_temp.ok(pg_temp.i('utilidad', 0, b1::text) = '440000' and pg_temp.i('utilidad', 0, b2::text) = '155000' and pg_temp.i('utilidad', 0, 'generales') = '-30000', 'El año de cada bus y los generales aparte');
  perform pg_temp.ok((select bool_and((f ->> 'utilidad')::bigint = l.utilidad and (f ->> 'producido')::bigint = l.producido and (f ->> 'gastos')::bigint = l.gastos)
      and count(*) = 60
    from jsonb_array_elements(j -> 'filas') f
    cross join lateral public.liquidacion_mes(org, (f ->> 'mes')::date) l
    where f ->> 'mes' is not null and l.tipo = f ->> 'tipo' and l.vehiculo_id is not distinct from (f ->> 'vehiculo_id')::uuid), 'RN-LIQ-01 cada mes da lo mismo que Liquidación');
  perform pg_temp.ok((select bool_and((select sum((m ->> 'utilidad')::bigint) from jsonb_array_elements(j -> 'filas') m
      where m ->> 'mes' is not null and m ->> 'tipo' = f ->> 'tipo' and m ->> 'vehiculo_id' is not distinct from f ->> 'vehiculo_id') = (f ->> 'utilidad')::bigint)
    from jsonb_array_elements(j -> 'filas') f where f ->> 'mes' is null), 'RN-LIQ-15 el año es la suma de sus meses');
  perform pg_temp.ok(pg_temp.i('de_cada_100') = '74' and pg_temp.i('de_cada_100', 2) is null, 'De cada $100 quedaron 74; sin ingresos no se calcula');

  -- Un mes sin datos no es un mes en cero
  perform pg_temp.ok(pg_temp.i('estado', 1) = 'incompleto' and pg_temp.i('estado', 5) = 'sin_datos' and pg_temp.i('estado', 1, pg_temp.bus(3)::text) = 'sin_datos', 'RN-LIQ-15 dice qué meses no tienen datos');
  perform pg_temp.ok(pg_temp.i('meses_con_datos') = '4' and pg_temp.i('promedio') = '141250', 'RN-LIQ-15 el promedio solo cuenta los meses con datos');
  perform pg_temp.ok(pg_temp.i('meses_con_datos', 0, pg_temp.bus(3)::text) = '0' and pg_temp.i('promedio', 0, pg_temp.bus(3)::text) is null, 'Un bus sin datos no tiene promedio');

  -- Contra el año anterior solo con los meses que están en los dos
  perform pg_temp.ok(pg_temp.i('cambio', 1) = '355000' and pg_temp.i('cambio', 2) is null and pg_temp.i('cambio', 4) is null, 'Cada mes se compara con el mismo mes del año anterior');
  perform pg_temp.ok(pg_temp.i('cambio') = '355000' and pg_temp.i('meses_comparables') = '1' and pg_temp.i('cambio', 0, b1::text) = '200000', 'RN-LIQ-15 el año se compara solo con los meses que están en los dos');
  perform pg_temp.ok(pg_temp.i('cambio', 0, b2::text) is null and pg_temp.i('meses_comparables', 0, b2::text) = '0', 'Sin con qué comparar no hay cambio');

  -- El año en curso
  perform pg_temp.gasto(b1, 9000, public.hoy(org));
  perform pg_temp.ok(pg_temp.i('estado', extract(month from public.hoy(org))::integer, 'total', anio + 1) = 'en_curso'
    and pg_temp.i('utilidad', 0, 'total', anio + 1) = '-9000' and pg_temp.i('meses_con_datos', 0, 'total', anio + 1) = '0'
    and pg_temp.i('meses_comparables', 0, 'total', anio + 1) = '0', 'El mes en curso suma, pero no se promedia ni se compara');
  perform pg_temp.ok((select count(*) from jsonb_array_elements(public.informe_anual(org, anio + 1) -> 'filas') f where f ->> 'tipo' = 'total' and f ->> 'estado' = 'futuro')
    = 12 - extract(month from public.hoy(org)), 'Los meses que no han llegado se marcan');

  -- Lo que va aparte
  perform public.guardar_tarjeta(jsonb_build_object('vehiculo_id', b1, 'periodo', pg_temp.dia(12, 1), 'total', 90000,
    'lineas', '[{"nombre": "Administración", "valor": 90000}]'::jsonb));
  perform public.registrar_emergencia(jsonb_build_object('vehiculo_id', b1, 'fecha', pg_temp.dia(1, 20), 'detalle', 'Daño ficticio', 'costo_total', 3000, 'valor_fondo', 1500,
    'categoria_id', (select id from public.categoria_gasto where codigo = 'mantenimiento' and organizacion_id = org)));
  perform pg_temp.ok(pg_temp.i('tarjetas') = '90000' and pg_temp.i('tarjetas', 11, b1::text) = '90000' and pg_temp.i('tarjetas', 0, b2::text) = '0', 'La tarjeta sale en el mes de su servicio y en su bus');
  perform pg_temp.ok(pg_temp.i('anticipos') = '22000' and pg_temp.i('anticipos', 0, b1::text) = '15000' and pg_temp.i('fondo_aportes') = '3500' and pg_temp.i('fondo_aportes', 1, b2::text) = '500', 'Anticipos y aportes al fondo, de la flota y del bus');
  perform pg_temp.ok(pg_temp.i('fondo_usado') = '1500' and pg_temp.i('fondo_usado', 1, b1::text) = '1500' and pg_temp.i('fondo_usado', 0, 'generales') = '0', 'Lo que se pagó con el fondo');
  perform pg_temp.ok(pg_temp.i('gastos') = '291500' and pg_temp.i('utilidad') = '473500', 'La tarjeta y el fondo no se cuentan dos veces');

  -- Categorías
  perform pg_temp.ok((select sum(c.valor) from public.informe_categorias(org, anio) c) = 291500 and (select sum(c.valor) from public.informe_categorias(org, anio, b1) c) = 211500, 'RN-LIQ-01 las categorías suman los gastos del informe');
  perform pg_temp.ok((select count(*) = count(distinct c.categoria_id) and count(*) > 2 from public.informe_categorias(org, anio) c), 'Cada categoría sale una vez en el año');

  -- Mes cerrado: sale la foto
  perform pg_temp.entrar('a1900000-0000-0000-0000-000000000001');
  perform public.cerrar_mes(org, pg_temp.dia(2, 1), 'Prueba');
  reset role;
  update public.cierre_periodo set totales_snapshot = replace(totales_snapshot::text, '-20000', '-19000')::jsonb where organizacion_id = org;
  set local role authenticated;
  perform pg_temp.ok(pg_temp.i('estado', 2) = 'cerrado' and pg_temp.i('estado', 1) = 'incompleto' and pg_temp.i('utilidad') = '474500', 'RN-LIQ-14 un mes cerrado entra con su foto');
  perform public.cerrar_mes(org, pg_temp.dia(6, 1), 'Prueba');
  perform pg_temp.ok(pg_temp.i('estado', 6) = 'sin_datos' and pg_temp.i('cerrado', 6) = 'true' and pg_temp.i('cerrado', 5) = 'false' and pg_temp.i('cerrado') = 'false', 'Un mes sin datos también puede estar cerrado');
  perform public.reabrir_mes(org, pg_temp.dia(2, 1), 'Prueba');
  perform pg_temp.ok(pg_temp.i('estado', 2) = 'incompleto' and pg_temp.i('utilidad') = '473500', 'Al reabrirlo vuelve a calcularse');
  reset role;

  foreach quien in array array['b1900000-0000-0000-0000-000000000001', 'c1900000-0000-0000-0000-000000000001']::uuid[] loop
    perform pg_temp.entrar(quien);
    set local role authenticated;
    perform pg_temp.ok(public.informe_anual(org, anio) is null and not exists (select 1 from public.informe_categorias(org, anio)), format('RN-ACC-02 %s no ve el informe de A', left(quien::text, 2)));
    reset role;
  end loop;
  set local role anon;
  perform pg_temp.ok(pg_temp.falla('select public.informe_anual(null, 2026)') = '42501' and pg_temp.falla('select * from public.informe_categorias(null, 2026)') = '42501', 'RN-ACC-04 anon no usa el informe');
  reset role;
end $$;

do $$ begin raise notice '=== TODAS LAS PRUEBAS PASARON ==='; end $$;

rollback;
