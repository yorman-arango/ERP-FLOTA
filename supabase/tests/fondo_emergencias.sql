-- supabase/tests/fondo_emergencias.sql
-- Pruebas del fondo de emergencias.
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
returns uuid language sql stable as $$
  select id from public.categoria_gasto where codigo = p_codigo and organizacion_id = 'aa170000-0000-0000-0000-000000000001';
$$;

insert into auth.users (id, email) values
  ('a1700000-0000-0000-0000-000000000001', 'prop.a17@prueba.local'),
  ('b1700000-0000-0000-0000-000000000001', 'prop.b17@prueba.local'),
  ('c1700000-0000-0000-0000-000000000001', 'cond.a17@prueba.local');
insert into public.organizacion (id, nombre) values
  ('aa170000-0000-0000-0000-000000000001', 'Org A17'),
  ('bb170000-0000-0000-0000-000000000001', 'Org B17');
insert into public.membresia (organizacion_id, usuario_id, rol) values
  ('aa170000-0000-0000-0000-000000000001', 'a1700000-0000-0000-0000-000000000001', 'propietario'),
  ('aa170000-0000-0000-0000-000000000001', 'c1700000-0000-0000-0000-000000000001', 'conductor'),
  ('bb170000-0000-0000-0000-000000000001', 'b1700000-0000-0000-0000-000000000001', 'propietario');
insert into public.vehiculo (id, organizacion_id, placa) values
  ('a1710000-0000-0000-0000-000000000001', 'aa170000-0000-0000-0000-000000000001', 'AAA171'),
  ('a1710000-0000-0000-0000-000000000002', 'aa170000-0000-0000-0000-000000000001', 'AAA172'),
  ('b1710000-0000-0000-0000-000000000001', 'bb170000-0000-0000-0000-000000000001', 'BBB171');
insert into public.proveedor (id, organizacion_id, nombre) values
  ('a1720000-0000-0000-0000-000000000001', 'aa170000-0000-0000-0000-000000000001', 'Taller Uno');
insert into public.conductor (id, organizacion_id, usuario_id, nombre, cedula) values
  ('ca170000-0000-0000-0000-000000000001', 'aa170000-0000-0000-0000-000000000001', 'c1700000-0000-0000-0000-000000000001', 'Conductor Ficticio', '9171');
insert into public.asignacion (organizacion_id, vehiculo_id, conductor_id, fecha_inicio) values
  ('aa170000-0000-0000-0000-000000000001', 'a1710000-0000-0000-0000-000000000001', 'ca170000-0000-0000-0000-000000000001', '2026-01-01');


create or replace function pg_temp.aporte(p_bus uuid, p_fecha text, p_fondo bigint)
returns uuid language sql as $$
  select public.guardar_registro_diario(jsonb_build_object('vehiculo_id', p_bus, 'fecha_servicio', p_fecha, 'estado_dia', 'trabajo',
    'conductor_id', 'ca170000-0000-0000-0000-000000000001', 'pasajeros', 1, 'viajes', 1, 'total_recibo', 9000000, 'neto_recibo', 9000000,
    'sin_tanqueo', true, 'fondo', p_fondo, 'lineas', '[]'::jsonb));
$$;
-- Daño de 2.000.000 en el bus 1: la mitad del fondo.
create or replace function pg_temp.dano(p_cambios jsonb default '{}')
returns jsonb language sql stable as $$
  select jsonb_build_object('vehiculo_id', 'a1710000-0000-0000-0000-000000000001', 'categoria_id', pg_temp.cat('mantenimiento'),
    'fecha', '2026-03-10', 'detalle', 'Choque', 'costo_total', 2000000, 'valor_fondo', 1000000) || p_cambios;
$$;
create or replace function pg_temp.falla_dano(p jsonb)
returns text language sql as $$ select pg_temp.falla(format('select public.registrar_emergencia(%L::jsonb)', pg_temp.dano(p))); $$;

-- ---------------------------------------------------------------- 1. Aportes, usos y saldos

do $$
declare
  org uuid := 'aa170000-0000-0000-0000-000000000001';
  bus uuid := 'a1710000-0000-0000-0000-000000000001'; bus2 uuid := 'a1710000-0000-0000-0000-000000000002';
  f record; reg uuid; eme uuid; gas uuid; e public.emergencia_detalle; g public.gasto;
begin
  perform pg_temp.entrar('a1700000-0000-0000-0000-000000000001');
  set local role authenticated;

  perform pg_temp.ok(public.parametro_vigente(org, null, 'porcentaje_fondo', '2026-03-10') = 50, 'Una organización nueva propone sacar el 50 %');
  perform pg_temp.ok(pg_temp.falla(format('insert into public.parametro_operativo (organizacion_id, clave, valor, vigente_desde) values (%L, ''porcentaje_fondo'', 101, ''2026-01-01'')', org))
    = 'parametro_porcentaje_valido', 'El porcentaje no pasa de 100');
  perform pg_temp.ok((select queda from public.fondo_saldos(org) where tipo = 'total') = 0 and (select count(*) from public.fondo_saldos(org)) = 3, 'El fondo empieza en cero, con todos los buses');

  perform public.fijar_fondo_inicial(bus, 5000000);
  perform public.fijar_fondo_inicial(bus, 6000000);
  perform pg_temp.aporte(bus, '2026-02-28', 400000);
  perform pg_temp.aporte(bus, '2026-03-01', 600000);
  reg := pg_temp.aporte(bus2, '2026-03-01', 4000000);
  select * into f from public.fondo_saldos(org) where vehiculo_id = bus;
  perform pg_temp.ok(f.inicial = 6000000 and f.aportes = 1000000 and f.aportado = 7000000 and f.usado = 0 and f.queda = 7000000,
    'RN-FON-01 lo aportado por el bus es su saldo inicial más los aportes de todos los meses');
  perform pg_temp.ok((select aportado from public.fondo_saldos(org) where vehiculo_id = bus2) = 4000000
    and (select aportado from public.fondo_saldos(org) where tipo = 'total') = 11000000, 'RN-FON-01 el fondo global suma lo de todos los buses');
  perform pg_temp.ok(pg_temp.falla(format('select public.fijar_fondo_inicial(%L, -1)', bus)) = 'fondo_inicial_valor_valido', 'El saldo inicial no es negativo');

  -- El ejemplo del cliente
  eme := public.registrar_emergencia(pg_temp.dano());
  select * into f from public.fondo_saldos(org) where vehiculo_id = bus;
  perform pg_temp.ok(f.aportado = 7000000 and f.usado = 1000000 and f.queda = 6000000, 'RN-FON-02 lo usado baja lo que le queda al bus, no lo que aportó');
  select * into f from public.fondo_saldos(org) where tipo = 'total';
  perform pg_temp.ok(f.aportado = 11000000 and f.usado = 1000000 and f.queda = 10000000, 'RN-FON-02 y baja el fondo global');
  select * into e from public.emergencia_detalle where id = eme;
  select * into g from public.gasto where id = e.gasto_id;
  perform pg_temp.ok(e.valor_empresa = 1000000 and e.placa = 'AAA171' and g.valor = 1000000 and g.vehiculo_id = bus and g.fecha_caja = '2026-03-10' and g.detalle = 'Choque',
    'RN-FON-03 lo que cubre la empresa no es gasto del bus');
  perform pg_temp.ok((select gastos from public.liquidacion_mes(org, '2026-03-01') where vehiculo_id = bus) = 1000000
    and (select gastos from public.liquidacion_mes(org, '2026-02-01') where vehiculo_id = bus) = 0, 'RN-GAS-03 el daño es gasto; aportar al fondo no');

  -- El propietario pone una parte
  gas := public.registrar_emergencia(pg_temp.dano('{"valor_fondo": 300, "valor_propietario": 200, "costo_total": 500}'));
  gas := (select gasto_id from public.emergencia_detalle where id = gas);
  perform pg_temp.ok((select valor from public.gasto where id = gas) = 500, 'RN-FON-03 lo que pone el propietario también es gasto');

  -- Límites
  perform pg_temp.ok(pg_temp.falla_dano('{"valor_fondo": 9999701, "costo_total": 20000000}') = 'fondo_insuficiente', 'RN-FON-04 no se saca más de lo que hay en el fondo');
  perform public.registrar_emergencia(pg_temp.dano(jsonb_build_object('vehiculo_id', bus2, 'valor_fondo', 9999700, 'costo_total', 20000000)));
  perform pg_temp.ok((select queda from public.fondo_saldos(org) where vehiculo_id = bus2) = -5999700 and (select queda from public.fondo_saldos(org) where tipo = 'total') = 0,
    'RN-FON-04 un bus puede usar más de lo que aportó mientras alcance el fondo');
  perform public.anular_emergencia((select id from public.emergencia_detalle where vehiculo_id = bus2), 'prueba');
  perform pg_temp.ok(pg_temp.falla_dano('{"valor_fondo": 1500000, "valor_propietario": 500001}') = 'emergencia_partes_validas', 'Las partes no pasan del costo');
  perform pg_temp.ok(pg_temp.falla_dano('{"valor_fondo": 0, "valor_propietario": 5}') = 'emergencia_fondo_positivo', 'Si no salió plata del fondo no es una emergencia');
  perform pg_temp.ok(pg_temp.falla_dano('{"detalle": " "}') = 'emergencia_detalle_valido', 'Hay que decir qué pasó');
  perform pg_temp.ok(pg_temp.falla_dano(jsonb_build_object('fecha', public.hoy(org) + 1)) = 'gasto_fecha_futura', 'La fecha no es futura');

  -- El gasto no se cambia por otro lado
  perform pg_temp.ok(pg_temp.falla(format('select public.anular_gasto(%L, ''x'')', e.gasto_id)) = 'gasto_de_emergencia', 'RN-FON-05 el gasto no se anula desde Gastos');
  perform pg_temp.ok(pg_temp.falla(format('select public.guardar_gasto(%L::jsonb)', jsonb_build_object('id', g.id, 'organizacion_id', org, 'vehiculo_id', bus,
    'categoria_id', g.categoria_id, 'valor', 5, 'fecha_servicio', '2026-03-10', 'fecha_caja', '2026-03-10'))) = 'gasto_de_emergencia', 'RN-FON-05 ni se le cambia el valor');
  perform public.guardar_gasto(jsonb_build_object('id', g.id, 'organizacion_id', org, 'vehiculo_id', bus,
    'categoria_id', pg_temp.cat('otros'), 'valor', 1000000, 'fecha_servicio', '2026-03-10', 'fecha_caja', '2026-03-10', 'detalle', 'Otro'));
  perform pg_temp.ok((select detalle from public.gasto where id = g.id) = 'Otro', 'Sí se le corrige la categoría y el detalle');

  -- Anular
  perform pg_temp.ok(pg_temp.falla(format('select public.anular_emergencia(%L, '' '')', eme)) = 'registro_motivo_requerido', 'Anular exige motivo');
  perform public.anular_emergencia(eme, 'prueba');
  perform pg_temp.ok((select usado from public.fondo_saldos(org) where vehiculo_id = bus) = 300 and (select anulado_en is not null from public.gasto where id = g.id)
    and not exists (select 1 from public.emergencia_detalle where id = eme), 'Al anular vuelve la plata al fondo y se anula el gasto');
  perform pg_temp.ok(pg_temp.falla(format('select public.anular_emergencia(%L, ''x'')', eme)) = 'emergencia_anulada', 'No se anula dos veces');
  perform public.anular_registro_diario(reg, 'prueba');
  perform pg_temp.ok((select aportado from public.fondo_saldos(org) where vehiculo_id = bus2) = 0, 'RN-FON-01 un recibo anulado no aporta');

  update public.vehiculo set activo = false, motivo_inactivacion = 'prueba' where organizacion_id = org;
  perform pg_temp.ok((select count(*) from public.fondo_saldos(org) where tipo = 'vehiculo') = 1 and (select aportado from public.fondo_saldos(org) where tipo = 'total') = 7000000,
    'Lo que aportó un bus inactivo sigue en el fondo');
  perform public.cerrar_mes(org, '2026-03-01', 'prueba');
  perform pg_temp.ok(pg_temp.falla_dano('{"valor_fondo": 1}') = 'periodo_cerrado', 'RN-OPE-03 un mes cerrado no admite emergencias');
  reset role;
end $$;

-- ---------------------------------------------------------------- 2. Aislamiento

do $$
declare
  quien uuid; org uuid := 'aa170000-0000-0000-0000-000000000001'; bus uuid := 'a1710000-0000-0000-0000-000000000001';
  eme uuid := (select id from public.emergencia where anulado_en is null);
begin
  foreach quien in array array['b1700000-0000-0000-0000-000000000001', 'c1700000-0000-0000-0000-000000000001']::uuid[] loop
    perform pg_temp.entrar(quien);
    set local role authenticated;
    perform pg_temp.ok((select count(*) from public.fondo_saldos(org)) + (select count(*) from public.fondo_inicial) + (select count(*) from public.emergencia)
      + (select count(*) from public.emergencia_detalle) = 0, format('%s no ve el fondo de A', left(quien::text, 2)));
    perform pg_temp.ok(pg_temp.falla(format('select public.fijar_fondo_inicial(%L, 1)', bus)) = '42501' and pg_temp.falla_dano('{"valor_fondo": 1}') = '42501'
      and pg_temp.falla(format('select public.anular_emergencia(%L, ''x'')', eme)) = '42501', format('%s no escribe en el fondo de A', left(quien::text, 2)));
    reset role;
  end loop;
  perform pg_temp.entrar('a1700000-0000-0000-0000-000000000001');
  set local role authenticated;
  perform pg_temp.ok(pg_temp.falla('update public.emergencia set valor_fondo = 1') = '42501' and pg_temp.falla('update public.fondo_inicial set valor = 1') = '42501',
    'Las tablas no se escriben directamente');
  reset role;
  set local role anon;
  perform pg_temp.ok(pg_temp.falla(format('select * from public.fondo_saldos(%L)', org)) = '42501' and pg_temp.falla('select * from public.emergencia_detalle') = '42501',
    'RN-ACC-04 anon no lee el fondo');
  reset role;
end $$;

do $$ begin raise notice '=== TODAS LAS PRUEBAS PASARON ==='; end $$;

rollback;
