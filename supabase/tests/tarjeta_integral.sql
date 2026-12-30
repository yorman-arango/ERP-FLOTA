-- supabase/tests/tarjeta_integral.sql
-- Pruebas de la tarjeta integral.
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
  select id from public.categoria_gasto where codigo = p_codigo and organizacion_id = 'aa180000-0000-0000-0000-000000000001';
$$;

insert into auth.users (id, email) values
  ('a1800000-0000-0000-0000-000000000001', 'prop.a18@prueba.local'),
  ('b1800000-0000-0000-0000-000000000001', 'prop.b18@prueba.local'),
  ('c1800000-0000-0000-0000-000000000001', 'cond.a18@prueba.local');
insert into public.organizacion (id, nombre) values
  ('aa180000-0000-0000-0000-000000000001', 'Org A18'),
  ('bb180000-0000-0000-0000-000000000001', 'Org B18');
insert into public.membresia (organizacion_id, usuario_id, rol) values
  ('aa180000-0000-0000-0000-000000000001', 'a1800000-0000-0000-0000-000000000001', 'propietario'),
  ('aa180000-0000-0000-0000-000000000001', 'c1800000-0000-0000-0000-000000000001', 'conductor'),
  ('bb180000-0000-0000-0000-000000000001', 'b1800000-0000-0000-0000-000000000001', 'propietario');
insert into public.vehiculo (id, organizacion_id, placa) values
  ('a1810000-0000-0000-0000-000000000001', 'aa180000-0000-0000-0000-000000000001', 'AAA181'),
  ('a1810000-0000-0000-0000-000000000002', 'aa180000-0000-0000-0000-000000000001', 'AAA182'),
  ('b1810000-0000-0000-0000-000000000001', 'bb180000-0000-0000-0000-000000000001', 'BBB181');
insert into public.proveedor (id, organizacion_id, nombre) values
  ('a1820000-0000-0000-0000-000000000001', 'aa180000-0000-0000-0000-000000000001', 'Taller Uno');
insert into public.conductor (id, organizacion_id, usuario_id, nombre, cedula) values
  ('ca180000-0000-0000-0000-000000000001', 'aa180000-0000-0000-0000-000000000001', 'c1800000-0000-0000-0000-000000000001', 'Conductor Ficticio', '9181');
insert into public.asignacion (organizacion_id, vehiculo_id, conductor_id, fecha_inicio) values
  ('aa180000-0000-0000-0000-000000000001', 'a1810000-0000-0000-0000-000000000001', 'ca180000-0000-0000-0000-000000000001', '2026-01-01');



create or replace function pg_temp.anticipo(p_bus uuid, p_fecha text, p_valor bigint)
returns uuid language sql as $$
  select public.guardar_registro_diario(jsonb_build_object('vehiculo_id', p_bus, 'fecha_servicio', p_fecha, 'estado_dia', 'trabajo',
    'conductor_id', 'ca180000-0000-0000-0000-000000000001', 'pasajeros', 1, 'viajes', 1, 'total_recibo', 9000, 'neto_recibo', 9000,
    'sin_tanqueo', true, 'anticipo', p_valor, 'lineas', '[]'::jsonb));
$$;
-- Tarjeta del bus 1 que se cobra en marzo: es del servicio de febrero.
create or replace function pg_temp.tar(p_cambios jsonb default '{}')
returns jsonb language sql stable as $$
  select jsonb_build_object('vehiculo_id', 'a1810000-0000-0000-0000-000000000001', 'periodo', '2026-03-01', 'numero', 'T-1', 'total', 1000,
    'lineas', '[{"nombre": "Administración", "valor": 700}, {"nombre": "NOMINA CONDUCTOR", "valor": 300}]'::jsonb) || p_cambios;
$$;
create or replace function pg_temp.falla_tar(p jsonb)
returns text language sql as $$ select pg_temp.falla(format('select public.guardar_tarjeta(%L::jsonb)', pg_temp.tar(p))); $$;

-- ---------------------------------------------------------------- 1. Comparación, arrastre y gasto

do $$
declare
  org uuid := 'aa180000-0000-0000-0000-000000000001';
  bus uuid := 'a1810000-0000-0000-0000-000000000001'; bus2 uuid := 'a1810000-0000-0000-0000-000000000002';
  f record; t1 uuid; t2 uuid; t3 uuid; reg uuid; una jsonb := '[{"nombre": "ADMINISTRACION", "valor": 100}]';
begin
  perform pg_temp.entrar('a1800000-0000-0000-0000-000000000001');
  set local role authenticated;

  perform pg_temp.anticipo(bus, '2026-01-31', 5000);
  perform pg_temp.anticipo(bus, '2026-02-01', 100);
  perform pg_temp.anticipo(bus, '2026-02-28', 200);
  perform pg_temp.anticipo(bus, '2026-03-01', 60);
  select * into f from public.tarjetas_mes(org, '2026-02-10') where vehiculo_id = bus;
  perform pg_temp.ok(f.tarjeta_id is null and f.anticipos = 300 and f.falta is null and f.sobra is null and f.por_pagar is null and f.anterior_sin_tarjeta,
    'Sin tarjeta se ven los anticipos, pero no cuánto falta');

  t1 := public.guardar_tarjeta(pg_temp.tar());
  perform pg_temp.ok((select mes from public.tarjeta_integral where id = t1) = '2026-02-01' and (select periodo_documento from public.tarjeta_integral where id = t1) = '2026-03-01',
    'RN-TIE-03 el servicio es del mes anterior al del documento');
  select * into f from public.tarjetas_mes(org, '2026-02-10') where vehiculo_id = bus;
  perform pg_temp.ok(f.total = 1000 and f.anticipos = 300 and f.saldo_anterior = 0 and f.falta = 700 and f.sobra = 0 and f.por_pagar = 700,
    'RN-APA-04 falta por pagar = tarjeta menos los anticipos de su mes');

  -- Gasto
  perform pg_temp.ok((select gastos from public.liquidacion_mes(org, '2026-02-01') where vehiculo_id = bus) = 1000
    and (select gastos from public.liquidacion_mes(org, '2026-03-01') where vehiculo_id = bus) = 0, 'RN-TAR-01 es gasto del mes del servicio, por su valor completo');
  perform pg_temp.ok((select categoria_id from public.tarjeta_concepto where clave = 'ADMINISTRACION') = pg_temp.cat('administracion'), 'Un cobro nuevo va a Administración');
  update public.tarjeta_concepto set en_recibos = true where clave = 'NOMINACONDUCTOR';
  update public.tarjeta_concepto set categoria_id = pg_temp.cat('seguros') where clave = 'ADMINISTRACION';
  perform pg_temp.ok((select gastos from public.liquidacion_mes(org, '2026-02-01') where vehiculo_id = bus) = 700
    and (select valor from public.gastos_mes(org, '2026-02-01') where tipo = 'categoria' and id = pg_temp.cat('seguros')) = 700,
    'RN-TAR-02 lo que ya está en los recibos no se cuenta otra vez');
  perform pg_temp.ok((select falta from public.tarjetas_mes(org, '2026-02-01') where vehiculo_id = bus) = 700, 'RN-TAR-02 pero sí hay que pagarlo');

  -- Lo que sobra pasa al mes siguiente
  t2 := public.guardar_tarjeta(pg_temp.tar(jsonb_build_object('periodo', '2026-02-01', 'numero', 'T-0', 'total', 100, 'lineas', una)));
  select * into f from public.tarjetas_mes(org, '2026-01-01') where vehiculo_id = bus;
  perform pg_temp.ok(f.falta = 0 and f.sobra = 4900 and f.por_pagar = 0, 'Si los anticipos superan la tarjeta, sobra');
  select * into f from public.tarjetas_mes(org, '2026-02-01') where vehiculo_id = bus;
  perform pg_temp.ok(f.saldo_anterior = 4900 and f.falta = 0 and f.sobra = 4200 and not f.anterior_sin_tarjeta, 'RN-APA-05 lo que sobra pasa al mes siguiente');
  t3 := public.guardar_tarjeta(pg_temp.tar('{"periodo": "2026-04-01", "numero": "T-3", "total": 5000, "lineas": [{"nombre": "Administracion ", "valor": 5100}, {"nombre": "Ajuste", "valor": -100}]}'));
  select * into f from public.tarjetas_mes(org, '2026-03-01') where vehiculo_id = bus;
  perform pg_temp.ok(f.saldo_anterior = 4200 and f.anticipos = 60 and f.falta = 740 and f.sobra = 0, 'RN-APA-05 y se arrastra varios meses hasta gastarse');
  perform pg_temp.ok((select count(*) from public.tarjeta_concepto) = 3, 'El mismo cobro con otra tilde o espacio no se repite');
  select * into f from public.tarjetas_mes(org, '2026-05-01') where vehiculo_id = bus;
  perform pg_temp.ok(f.saldo_anterior = 0 and f.anterior_sin_tarjeta, 'RN-APA-05 sin la tarjeta del mes anterior no se arrastra nada');

  -- Lo que ya descontó la empresa, y el total de la flota
  perform pg_temp.anticipo(bus2, '2026-02-05', 50);
  perform public.guardar_tarjeta(pg_temp.tar(jsonb_build_object('vehiculo_id', bus2, 'numero', 'T-9', 'total', 100, 'anticipos_documento', 20, 'lineas', una)));
  perform pg_temp.ok((select falta from public.tarjetas_mes(org, '2026-02-01') where vehiculo_id = bus2) = 30, 'También resta lo que ya descontó la empresa');
  select * into f from public.tarjetas_mes(org, '2026-02-01') where tipo = 'total';
  perform pg_temp.ok(f.total = 1100 and f.anticipos = 350 and f.falta = 30 and f.sobra = 4200 and f.por_pagar = 30, 'El total suma los buses: lo que le sobra a uno no paga lo de otro');

  -- Pago
  perform public.pagar_tarjeta(t3, '2026-04-15', 700);
  select * into f from public.tarjetas_mes(org, '2026-03-01') where vehiculo_id = bus;
  perform pg_temp.ok(f.pagado = 700 and f.por_pagar = 40 and f.falta = 740, 'El pago baja lo que queda por pagar');
  perform public.pagar_tarjeta(t3, null, null);
  perform pg_temp.ok((select por_pagar from public.tarjetas_mes(org, '2026-03-01') where vehiculo_id = bus) = 740, 'Un pago mal puesto se puede quitar');
  perform pg_temp.ok(pg_temp.falla(format('select public.pagar_tarjeta(%L, %L, 1)', t3, public.hoy(org) + 1)) = 'pago_fecha_futura', 'No se paga en el futuro');
  perform pg_temp.ok(pg_temp.falla(format('select public.pagar_tarjeta(%L, null, 1)', t3)) = 'tarjeta_pago_completo', 'El pago lleva fecha y valor');

  -- Lo que no se admite
  perform pg_temp.ok(pg_temp.falla_tar('{"periodo": "2026-06-01", "numero": "X", "total": 1001}') = 'tarjeta_no_suma', 'RN-TAR-03 los cobros deben sumar el total');
  perform pg_temp.ok(pg_temp.falla_tar('{"periodo": "2026-06-01", "numero": "X", "lineas": []}') = 'tarjeta_no_suma', 'RN-TAR-03 y no pueden faltar');
  perform pg_temp.ok(pg_temp.falla_tar('{"numero": "X"}') = 'tarjeta_una_por_mes', 'RN-TAR-04 una tarjeta por bus y mes');
  perform pg_temp.ok(pg_temp.falla_tar('{"periodo": "2026-06-01"}') = 'tarjeta_numero_unico', 'RN-TAR-04 el mismo documento no entra dos veces');
  perform pg_temp.ok(pg_temp.falla_tar(jsonb_build_object('numero', 'X', 'periodo', (public.mes_de(public.hoy(org)) + interval '2 months')::date)) = 'tarjeta_mes_futuro', 'No de un mes que no ha llegado');
  perform pg_temp.ok(pg_temp.falla_tar('{"numero": "X", "periodo": "2026-06-02"}') = 'tarjeta_mes_anterior', 'El periodo es un mes');
  perform pg_temp.ok(pg_temp.falla_tar('{"periodo": "2026-06-01", "numero": "X", "archivo": "bb180000-0000-0000-0000-000000000001/x.pdf"}') = 'tarjeta_archivo_propio', 'El archivo es de la propia organización');

  -- Anular y cerrar
  perform pg_temp.ok(pg_temp.falla(format('select public.anular_tarjeta(%L, '''')', t2)) = 'registro_motivo_requerido', 'Anular exige motivo');
  perform public.anular_tarjeta(t2, 'prueba');
  select * into f from public.tarjetas_mes(org, '2026-02-01') where vehiculo_id = bus;
  perform pg_temp.ok(f.saldo_anterior = 0 and f.falta = 700 and (select gastos from public.liquidacion_mes(org, '2026-01-01') where vehiculo_id = bus) = 0,
    'Una tarjeta anulada no cuenta ni arrastra saldo');
  perform pg_temp.ok(pg_temp.falla(format('select public.anular_tarjeta(%L, ''x'')', t2)) = 'tarjeta_anulada'
    and pg_temp.falla(format('select public.pagar_tarjeta(%L, ''2026-03-01'', 1)', t2)) = 'tarjeta_anulada', 'Una anulada no se anula ni se paga');
  perform public.guardar_tarjeta(pg_temp.tar(jsonb_build_object('periodo', '2026-02-01', 'numero', 'T-0', 'total', 100, 'lineas', una)));
  perform pg_temp.ok(true, 'Después de anular se registra otra vez');
  perform public.cerrar_mes(org, '2026-02-01', 'prueba');
  perform pg_temp.ok(pg_temp.falla(format('select public.anular_tarjeta(%L, ''x'')', t1)) = 'periodo_cerrado'
    and pg_temp.falla_tar('{"numero": "X"}') = 'periodo_cerrado', 'RN-OPE-03 un mes cerrado no admite tarjetas');
  perform public.pagar_tarjeta(t1, '2026-03-15', 0);
  update public.tarjeta_concepto set en_recibos = false;
  perform pg_temp.ok((select gastos from public.liquidacion_mes(org, '2026-02-01') where vehiculo_id = bus) = 700, 'RN-LIQ-14 pagar o cambiar cómo cuenta un cobro no mueve un mes cerrado');
  reset role;
end $$;

-- ---------------------------------------------------------------- 2. Aislamiento y archivos

do $$
declare
  quien uuid; n int; org uuid := 'aa180000-0000-0000-0000-000000000001';
  t uuid := (select id from public.tarjeta_integral where numero = 'T-3');
begin
  perform pg_temp.entrar('a1800000-0000-0000-0000-000000000001');
  set local role authenticated;
  insert into storage.objects (bucket_id, name) values ('tarjetas', org::text || '/a.pdf');
  perform pg_temp.ok((select count(*) from storage.objects where bucket_id = 'tarjetas' and name = org::text || '/a.pdf') = 1, 'El propietario sube y ve el documento');
  perform pg_temp.ok(pg_temp.falla('insert into storage.objects (bucket_id, name) values (''tarjetas'', ''suelto.pdf'')') = '42501', 'No se sube fuera de la carpeta de la organización');
  perform pg_temp.ok(pg_temp.falla('update public.tarjeta_integral set total = 1') = '42501' and pg_temp.falla('update public.tarjeta_linea set valor = 1') = '42501'
    and pg_temp.falla('update public.tarjeta_concepto set nombre = ''x''') = '42501', 'Las tarjetas no se escriben directamente');
  reset role;
  foreach quien in array array['b1800000-0000-0000-0000-000000000001', 'c1800000-0000-0000-0000-000000000001']::uuid[] loop
    perform pg_temp.entrar(quien);
    set local role authenticated;
    perform pg_temp.ok((select count(*) from public.tarjetas_mes(org, '2026-02-01')) + (select count(*) from public.tarjeta_integral) + (select count(*) from public.tarjeta_linea)
      + (select count(*) from public.tarjeta_concepto) + (select count(*) from public.tarjeta_linea_detalle)
      + (select count(*) from public.gasto_detalle where organizacion_id = org) = 0, format('%s no ve las tarjetas de A', left(quien::text, 2)));
    update public.tarjeta_concepto set en_recibos = true;
    get diagnostics n = row_count;
    perform pg_temp.ok(n = 0 and pg_temp.falla_tar('{"periodo": "2026-06-01", "numero": "X"}') = '42501' and pg_temp.falla(format('select public.anular_tarjeta(%L, ''x'')', t)) = '42501'
      and pg_temp.falla(format('select public.pagar_tarjeta(%L, ''2026-04-01'', 1)', t)) = '42501', format('%s no escribe en las tarjetas de A', left(quien::text, 2)));
    perform pg_temp.ok((select count(*) from storage.objects where bucket_id = 'tarjetas') = 0
      and pg_temp.falla(format('insert into storage.objects (bucket_id, name) values (''tarjetas'', %L)', org::text || '/b.pdf')) = '42501', format('%s no ve ni sube documentos de A', left(quien::text, 2)));
    reset role;
  end loop;
  perform pg_temp.ok(not (select public from storage.buckets where id = 'tarjetas'), 'El depósito de documentos es privado');
  set local role anon;
  perform pg_temp.ok(pg_temp.falla(format('select * from public.tarjetas_mes(%L, ''2026-02-01'')', org)) = '42501' and pg_temp.falla('select * from public.tarjeta_integral') = '42501'
    and pg_temp.falla('select * from public.tarjeta_linea_detalle') = '42501', 'RN-ACC-04 anon no lee las tarjetas');
  reset role;
end $$;

do $$ begin raise notice '=== TODAS LAS PRUEBAS PASARON ==='; end $$;

rollback;
