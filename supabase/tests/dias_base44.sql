-- supabase/tests/dias_base44.sql
-- Pruebas de los días traídos de Base44: pueden no tener conductor, viajes ni neto (RN-OPE-17).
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

insert into auth.users (id, email) values ('a2200000-0000-0000-0000-000000000001', 'prop.a22@prueba.local');
insert into public.organizacion (id, nombre) values ('aa220000-0000-0000-0000-000000000001', 'Org A22');
insert into public.membresia (organizacion_id, usuario_id, rol) values
  ('aa220000-0000-0000-0000-000000000001', 'a2200000-0000-0000-0000-000000000001', 'propietario');
insert into public.vehiculo (id, organizacion_id, placa) values
  ('a2210000-0000-0000-0000-000000000001', 'aa220000-0000-0000-0000-000000000001', 'AAA221');
insert into public.conductor (id, organizacion_id, nombre, cedula) values
  ('ca220000-0000-0000-0000-000000000001', 'aa220000-0000-0000-0000-000000000001', 'Conductor Ficticio', '92201');

create or replace function pg_temp.dia(p_fecha date, p_cambios jsonb default '{}')
returns uuid language sql as $$
  select public.guardar_registro_diario(jsonb_build_object(
    'vehiculo_id', 'a2210000-0000-0000-0000-000000000001', 'fecha_servicio', p_fecha, 'estado_dia', 'trabajo', 'origen', 'base44',
    'total_recibo', 100000, 'anticipo', 20000, 'fondo', 5000, 'sin_tanqueo', true,
    'lineas', (select jsonb_build_array(jsonb_build_object('concepto_id', k.id, 'sentido', 'descuento', 'valor', 30000))
               from public.concepto k where k.organizacion_id = 'aa220000-0000-0000-0000-000000000001' and k.codigo = 'sueldo')) || p_cambios);
$$;

do $$
declare
  bus uuid := 'a2210000-0000-0000-0000-000000000001';
  org uuid := 'aa220000-0000-0000-0000-000000000001';
  v uuid; r record;
begin
  perform pg_temp.entrar('a2200000-0000-0000-0000-000000000001');
  set local role authenticated;
  v := pg_temp.dia('2026-03-10');
  perform pg_temp.ok(v is not null, 'RN-OPE-17 un día de Base44 se guarda sin conductor, viajes ni neto');
  perform pg_temp.ok(pg_temp.falla($q$select pg_temp.dia('2026-03-11', '{"origen": "recibo"}')$q$) = 'registro_diario_trabajo_completo',
    'RN-OPE-17 un recibo nuevo sí los exige');
  perform pg_temp.ok(pg_temp.falla($q$select pg_temp.dia('2026-03-11', '{"total_recibo": null}')$q$) = 'registro_diario_trabajo_completo',
    'RN-OPE-17 el total sí se exige siempre');

  select * into r from public.registro_diario_detalle d where d.id = v;
  perform pg_temp.ok(r.conductor_id is null and r.viajes is null and r.neto_recibo is null, 'Lo que no se sabe queda vacío, no en cero');
  perform pg_temp.ok(r.neto_calculado = 70000 and r.queda = 45000, 'Lo que queda sale del neto que da la cuenta');
  perform pg_temp.ok(r.estado = 'por_revisar', 'Queda por revisar hasta que alguien lo acepte');
  perform public.aceptar_diferencia(v, 'Traído de Base44');
  perform pg_temp.ok((select d.estado from public.registro_diario_detalle d where d.id = v) = 'aceptado', 'Se acepta con un motivo');

  select * into r from public.liquidacion_mes(org, '2026-03-01') l where l.tipo = 'vehiculo';
  perform pg_temp.ok(r.producido = 100000 and r.gastos = 30000 and r.utilidad = 70000, 'Cuenta en la liquidación del mes');
  perform pg_temp.ok(r.diferencia_neto = 0, 'No tener el neto no es una diferencia de plata');
  select * into r from public.semana_operacion(bus, '2026-03-10') s where s.tipo = 'mes';
  perform pg_temp.ok(r.neto = 70000 and r.queda = 45000, 'La semana y el mes usan el neto que da la cuenta');

  perform public.fijar_inicio_recoleccion(bus, '2026-03-01', 0);
  perform pg_temp.ok((select x.saldo from public.saldo_por_recoger x where x.vehiculo_id = bus) = 45000, 'Lo que falta por recoger también cuenta ese día');

  -- Un recibo completo sigue igual: manda su neto, aunque no cuadre.
  perform pg_temp.dia('2026-03-12', '{"origen": "recibo", "conductor_id": "ca220000-0000-0000-0000-000000000001", "pasajeros": 50, "viajes": 3, "neto_recibo": 60000}');
  select * into r from public.resumen_mes_operacion(bus, '2026-03-01');
  perform pg_temp.ok(r.neto_recibo = 130000 and r.neto_calculado = 140000, 'En un recibo completo manda el neto escrito');
  perform pg_temp.ok((select l.diferencia_neto from public.liquidacion_mes(org, '2026-03-01') l where l.tipo = 'vehiculo') = 10000,
    'La diferencia de un recibo completo se sigue viendo');
end;
$$;

rollback;
