-- supabase/tests/recolecciones.sql
-- Pruebas del módulo 2, etapa D: recogidas y saldo por recoger.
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

-- Recibo con un neto dado, sin conceptos: el total es neto + p_descuadre (0 = cuadra).
create or replace function pg_temp.recibo(p_fecha date, p_neto bigint, p_descuadre bigint default 0)
returns uuid language sql as $$
  select public.guardar_registro_diario(jsonb_build_object(
    'vehiculo_id', 'a4100000-0000-0000-0000-000000000001', 'fecha_servicio', p_fecha, 'estado_dia', 'trabajo',
    'conductor_id', 'ca400000-0000-0000-0000-000000000001', 'pasajeros', 1, 'viajes', 1,
    'total_recibo', p_neto + p_descuadre, 'neto_recibo', p_neto));
$$;

create or replace function pg_temp.saldo()
returns public.saldo_por_recoger language sql stable as $$
  select s from public.saldo_por_recoger s where s.vehiculo_id = 'a4100000-0000-0000-0000-000000000001';
$$;

insert into auth.users (id, email) values
  ('a4000000-0000-0000-0000-000000000001', 'prop.a4@prueba.local'),
  ('b4000000-0000-0000-0000-000000000001', 'prop.b4@prueba.local'),
  ('c4000000-0000-0000-0000-000000000001', 'cond.a4@prueba.local');
insert into public.organizacion (id, nombre) values
  ('aa400000-0000-0000-0000-000000000001', 'Org A4'),
  ('bb400000-0000-0000-0000-000000000001', 'Org B4');
insert into public.membresia (organizacion_id, usuario_id, rol) values
  ('aa400000-0000-0000-0000-000000000001', 'a4000000-0000-0000-0000-000000000001', 'propietario'),
  ('aa400000-0000-0000-0000-000000000001', 'c4000000-0000-0000-0000-000000000001', 'conductor'),
  ('bb400000-0000-0000-0000-000000000001', 'b4000000-0000-0000-0000-000000000001', 'propietario');
insert into public.vehiculo (id, organizacion_id, placa) values
  ('a4100000-0000-0000-0000-000000000001', 'aa400000-0000-0000-0000-000000000001', 'AAA441'),
  ('a4100000-0000-0000-0000-000000000002', 'aa400000-0000-0000-0000-000000000001', 'AAA442'),
  ('b4100000-0000-0000-0000-000000000001', 'bb400000-0000-0000-0000-000000000001', 'BBB441');
insert into public.conductor (id, organizacion_id, usuario_id, nombre, cedula) values
  ('ca400000-0000-0000-0000-000000000001', 'aa400000-0000-0000-0000-000000000001', 'c4000000-0000-0000-0000-000000000001', 'Conductor Ficticio', '9401');

-- ---------------------------------------------------------------- 1. Saldo y recogidas

do $$
declare
  bus  uuid := 'a4100000-0000-0000-0000-000000000001';
  bus2 uuid := 'a4100000-0000-0000-0000-000000000002';
  hoy  date := public.hoy('aa400000-0000-0000-0000-000000000001');
  d0   date := hoy - 5;
  s public.saldo_por_recoger; rec uuid; rec2 uuid; reg uuid; n int;
begin
  perform pg_temp.entrar('a4000000-0000-0000-0000-000000000001');
  set local role authenticated;

  -- Punto de partida
  perform pg_temp.recibo(d0 - 1, 900000);
  s := pg_temp.saldo();
  perform pg_temp.ok(s.placa = 'AAA441' and s.desde is null and s.saldo is null, 'RN-REC-01 sin punto de partida no hay saldo');
  perform pg_temp.ok(pg_temp.falla(format('select public.registrar_recoleccion(%L, %L, 1000, null)', bus, hoy)) = 'recoleccion_sin_inicio',
    'RN-REC-01 no se registra una recogida sin punto de partida');
  perform pg_temp.ok(pg_temp.falla(format('select public.fijar_inicio_recoleccion(%L, %L, -1)', bus, d0)) = 'recoleccion_inicio_saldo_valido',
    'El saldo inicial no es negativo');
  perform pg_temp.ok(pg_temp.falla(format('select public.fijar_inicio_recoleccion(%L, %L, 0)', bus, hoy + 1)) = 'recoleccion_fecha_futura',
    'RN-REC-03 el punto de partida no puede ser futuro');
  perform public.fijar_inicio_recoleccion(bus, d0, 50000);
  s := pg_temp.saldo();
  perform pg_temp.ok(s.saldo = 50000 and s.netos = 0, 'RN-REC-02 los recibos anteriores al punto de partida no cuentan');

  -- Netos
  perform pg_temp.recibo(d0, 100000);
  perform pg_temp.recibo(d0 + 1, 200000);
  reg := pg_temp.recibo(d0 + 2, 40000, 5000);
  s := pg_temp.saldo();
  perform pg_temp.ok(s.saldo = 390000 and s.netos = 340000, 'RN-REC-02 saldo = inicial + netos, incluido el primer día');
  perform pg_temp.ok(s.dias_por_revisar = 1, 'El saldo avisa los recibos por revisar');
  perform pg_temp.ok(s.dias_sin_dato = 2, 'El saldo avisa los días sin dato, sin contar hoy');
  perform pg_temp.recibo(hoy, 10000);
  s := pg_temp.saldo();
  perform pg_temp.ok(s.saldo = 400000 and s.dias_sin_dato = 2, 'El recibo de hoy suma al saldo y no altera los días faltantes');
  perform public.anular_registro_diario(reg, 'prueba');
  s := pg_temp.saldo();
  perform pg_temp.ok(s.saldo = 360000 and s.dias_sin_dato = 3, 'RN-REC-02 un recibo anulado no cuenta');

  -- Recogidas
  rec := public.registrar_recoleccion(bus, d0, 150000, '  ');
  rec2 := public.registrar_recoleccion(bus, hoy, 60000, 'parcial');
  s := pg_temp.saldo();
  perform pg_temp.ok(s.saldo = 150000 and s.recogido = 210000 and s.ultima_recogida = hoy, 'RN-REC-02 las recogidas bajan el saldo');
  perform pg_temp.ok((select observaciones is null from public.recoleccion where id = rec), 'Una observación en blanco se guarda vacía');
  perform pg_temp.ok(pg_temp.falla(format('select public.registrar_recoleccion(%L, %L, 0, null)', bus, hoy)) = 'recoleccion_valor_positivo', 'Una recogida vale más de cero');
  perform pg_temp.ok(pg_temp.falla(format('select public.registrar_recoleccion(%L, %L, 1, null)', bus, hoy + 1)) = 'recoleccion_fecha_futura', 'RN-REC-03 no se registran recogidas futuras');
  perform pg_temp.ok(pg_temp.falla(format('select public.registrar_recoleccion(%L, %L, 1, null)', bus, d0 - 1)) = 'recoleccion_antes_del_inicio',
    'RN-REC-03 no se registran recogidas anteriores al punto de partida');

  -- Anular
  perform pg_temp.ok(pg_temp.falla(format('select public.anular_recoleccion(%L, %L)', rec2, ' ')) = 'registro_motivo_requerido', 'RN-DAT-08 anular una recogida exige motivo');
  perform public.anular_recoleccion(rec2, 'Valor equivocado');
  s := pg_temp.saldo();
  perform pg_temp.ok(s.saldo = 210000 and s.ultima_recogida = d0, 'RN-REC-02 una recogida anulada no cuenta');
  perform pg_temp.ok((select anulado_motivo = 'Valor equivocado' and anulado_por = 'a4000000-0000-0000-0000-000000000001' from public.recoleccion where id = rec2),
    'RN-DAT-08 la recogida anulada se conserva con motivo y usuario');
  perform pg_temp.ok(pg_temp.falla(format('select public.anular_recoleccion(%L, %L)', rec2, 'otra vez')) = 'recoleccion_anulada', 'No se anula dos veces');

  -- Recoger más de lo registrado se permite: puede faltar digitar recibos.
  rec2 := public.registrar_recoleccion(bus, hoy, 300000, null);
  perform pg_temp.ok((pg_temp.saldo()).saldo = -90000, 'RN-REC-04 se puede recoger más de lo registrado: el saldo queda negativo');

  -- Mover el punto de partida
  perform public.fijar_inicio_recoleccion(bus, d0 + 1, 0);
  s := pg_temp.saldo();
  perform pg_temp.ok(s.netos = 210000 and s.recogido = 300000 and s.saldo = -90000, 'Al mover el punto de partida, lo anterior deja de contar');
  select count(*) into n from public.recoleccion_inicio;
  perform pg_temp.ok(n = 1, 'Hay un solo punto de partida por bus');

  -- Cada bus por aparte
  perform public.fijar_inicio_recoleccion(bus2, d0, 7000);
  perform pg_temp.ok((select saldo from public.saldo_por_recoger where vehiculo_id = bus2) = 7000, 'El saldo de un bus no se mezcla con el de otro');

  -- Escritura directa cerrada
  perform pg_temp.ok(pg_temp.falla('update public.recoleccion set valor = 1') = '42501' and pg_temp.falla('delete from public.recoleccion') = '42501'
    and pg_temp.falla('update public.recoleccion_inicio set saldo = 1') = '42501' and pg_temp.falla('delete from public.recoleccion_inicio') = '42501',
    'RN-DAT-08 las recogidas no se editan ni se borran directamente');
  select count(*) into n from public.auditoria where tabla in ('recoleccion', 'recoleccion_inicio');
  perform pg_temp.ok(n >= 7, 'RN-DAT-09 recogidas y puntos de partida quedan en la auditoría');
  reset role;
end $$;

-- ---------------------------------------------------------------- 2. Aislamiento y roles

do $$
declare
  bus uuid := 'a4100000-0000-0000-0000-000000000001'; hoy date := public.hoy('aa400000-0000-0000-0000-000000000001');
  rec uuid; n int; quien uuid;
begin
  select id into rec from public.recoleccion where anulado_en is null limit 1;
  foreach quien in array array['b4000000-0000-0000-0000-000000000001', 'c4000000-0000-0000-0000-000000000001']::uuid[] loop
    perform pg_temp.entrar(quien);
    set local role authenticated;
    select (select count(*) from public.recoleccion) + (select count(*) from public.recoleccion_inicio)
         + (select count(*) from public.saldo_por_recoger where organizacion_id = 'aa400000-0000-0000-0000-000000000001') into n;
    perform pg_temp.ok(n = 0, format('%s no ve recogidas ni saldos de A', left(quien::text, 2)));
    perform pg_temp.ok(pg_temp.falla(format('select public.fijar_inicio_recoleccion(%L, %L, 0)', bus, hoy)) = '42501'
      and pg_temp.falla(format('select public.registrar_recoleccion(%L, %L, 1, null)', bus, hoy)) = '42501'
      and pg_temp.falla(format('select public.anular_recoleccion(%L, %L)', rec, 'x')) = '42501',
      format('%s no escribe recogidas en A', left(quien::text, 2)));
    reset role;
  end loop;

  set local role anon;
  perform pg_temp.ok(pg_temp.falla('select * from public.recoleccion') = '42501' and pg_temp.falla('select * from public.recoleccion_inicio') = '42501'
    and pg_temp.falla('select * from public.saldo_por_recoger') = '42501', 'RN-ACC-04 anon no lee las recogidas');
  perform pg_temp.ok(pg_temp.falla(format('select public.registrar_recoleccion(%L, %L, 1, null)', bus, hoy)) = '42501', 'RN-ACC-04 anon no llama a las funciones');
  reset role;
end $$;

do $$ begin raise notice '=== TODAS LAS PRUEBAS PASARON ==='; end $$;

rollback;
