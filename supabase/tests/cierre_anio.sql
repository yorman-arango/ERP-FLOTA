-- supabase/tests/cierre_anio.sql
-- Pruebas del cierre de año: cierra los meses que falten, todo o nada, y protege sus meses.
-- Se corre igual que aislamiento_y_reglas.sql. NUNCA contra producción. Termina en ROLLBACK: no deja datos.
-- Todos los datos y valores son ficticios. Usa el año pasado para no depender del día en que se corre.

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

create or replace function pg_temp.org() returns uuid language sql immutable as $$ select 'aa210000-0000-0000-0000-000000000001'::uuid; $$;
create or replace function pg_temp.anio() returns integer language sql stable as $$ select extract(year from public.hoy(pg_temp.org()))::integer - 1; $$;
create or replace function pg_temp.gasto(p_valor bigint, p_fecha date)
returns uuid language sql as $$
  select public.guardar_gasto(jsonb_build_object('organizacion_id', pg_temp.org(), 'vehiculo_id', null, 'valor', p_valor, 'fecha_servicio', p_fecha, 'fecha_caja', p_fecha,
    'categoria_id', (select id from public.categoria_gasto where codigo = 'otros' and organizacion_id = pg_temp.org())));
$$;
create or replace function pg_temp.cerrar(p_motivo text default null, p_anio integer default pg_temp.anio())
returns text language sql as $$ select pg_temp.falla(format('select public.cerrar_anio(%L, %L, %L)', pg_temp.org(), p_anio, p_motivo)); $$;
create or replace function pg_temp.reabrir(p_motivo text)
returns text language sql as $$ select pg_temp.falla(format('select public.reabrir_anio(%L, %L, %L)', pg_temp.org(), pg_temp.anio(), p_motivo)); $$;
create or replace function pg_temp.reabrir_mes(p_mes date)
returns text language sql as $$ select pg_temp.falla(format('select public.reabrir_mes(%L, %L, %L)', pg_temp.org(), p_mes, 'Prueba')); $$;
create or replace function pg_temp.cerrados() returns bigint language sql stable as $$
  select count(*) from public.cierre_periodo where organizacion_id = pg_temp.org() and reabierto_en is null; $$;

insert into auth.users (id, email) values
  ('a2100000-0000-0000-0000-000000000001', 'prop.a21@prueba.local'),
  ('a2100000-0000-0000-0000-000000000002', 'admin.a21@prueba.local'),
  ('b2100000-0000-0000-0000-000000000001', 'prop.b21@prueba.local'),
  ('c2100000-0000-0000-0000-000000000001', 'cond.a21@prueba.local');
insert into public.organizacion (id, nombre) values
  ('aa210000-0000-0000-0000-000000000001', 'Org A21'),
  ('bb210000-0000-0000-0000-000000000001', 'Org B21');
insert into public.membresia (organizacion_id, usuario_id, rol) values
  ('aa210000-0000-0000-0000-000000000001', 'a2100000-0000-0000-0000-000000000001', 'propietario'),
  ('aa210000-0000-0000-0000-000000000001', 'a2100000-0000-0000-0000-000000000002', 'administrador'),
  ('aa210000-0000-0000-0000-000000000001', 'c2100000-0000-0000-0000-000000000001', 'conductor'),
  ('bb210000-0000-0000-0000-000000000001', 'b2100000-0000-0000-0000-000000000001', 'propietario');
-- Un bus activo sin recibos: todos los meses están incompletos.
insert into public.vehiculo (id, organizacion_id, placa) values
  ('a2110000-0000-0000-0000-000000000001', pg_temp.org(), 'AAA211');

do $$
declare
  org uuid := pg_temp.org(); anio integer := pg_temp.anio(); enero date := make_date(pg_temp.anio(), 1, 1);
  r record; quien uuid; antes jsonb;
begin
  perform pg_temp.entrar('a2100000-0000-0000-0000-000000000002');
  set local role authenticated;
  perform pg_temp.gasto(5000, enero + 40);
  perform pg_temp.ok(pg_temp.cerrar('Prueba') = '42501', 'RN-LIQ-16 un administrador no cierra el año');

  perform pg_temp.entrar('a2100000-0000-0000-0000-000000000001');
  perform pg_temp.ok(pg_temp.cerrar('Prueba', anio + 1) = 'cierre_anio_sin_terminar' and pg_temp.cerrar('Prueba', anio + 2) = 'cierre_anio_sin_terminar', 'RN-LIQ-16 no se cierra el año actual ni uno futuro');
  perform pg_temp.ok(pg_temp.cerrar() = 'cierre_incompleto_sin_motivo' and pg_temp.cerrar('  ') = 'cierre_incompleto_sin_motivo', 'RN-LIQ-12 con datos pendientes exige un motivo');
  perform pg_temp.ok(pg_temp.reabrir('Prueba') = 'cierre_anio_no_cerrado', 'No se reabre un año que no está cerrado');

  -- Marzo ya estaba cerrado, con su propio motivo
  perform public.cerrar_mes(org, enero + 65, 'Marzo aparte');
  antes := public.informe_anual(org, anio) #- '{filas,0,estado}';
  perform public.cerrar_anio(org, anio, ' Se empezó a mitad de año ');
  perform pg_temp.ok(pg_temp.cerrados() = 12, 'RN-LIQ-16 cierra los meses que faltaban');
  perform pg_temp.ok((select count(*) from public.cierre_periodo where organizacion_id = org) = 12
    and (select motivo_incompleto from public.cierre_periodo where organizacion_id = org and mes = make_date(anio, 3, 1)) = 'Marzo aparte', 'El mes que ya estaba cerrado no se toca');
  perform pg_temp.ok((select min(mes) = enero and max(mes) = make_date(anio, 12, 1) from public.cierre_periodo where organizacion_id = org), 'Solo los meses de ese año');
  perform pg_temp.ok((public.informe_anual(org, anio) #>> '{filas,0,utilidad}') = (antes #>> '{filas,0,utilidad}') and (public.informe_anual(org, anio) #>> '{filas,0,cerrado}') = 'true', 'RN-LIQ-15 cerrar el año no cambia su resultado');
  select * into r from public.cierres_anio(org, anio);
  perform pg_temp.ok(r.motivo_incompleto = 'Se empezó a mitad de año' and r.cerrado_en is not null and r.reabierto_en is null, 'Guarda el motivo y cuándo se cerró');
  perform pg_temp.ok(pg_temp.cerrar('Prueba') = 'cierre_anio_ya_cerrado', 'Un año no se cierra dos veces');

  -- Con el año cerrado
  perform pg_temp.ok(pg_temp.reabrir_mes(enero) = 'cierre_anio_cerrado' and pg_temp.reabrir_mes(make_date(anio, 12, 31)) = 'cierre_anio_cerrado', 'RN-LIQ-16 un mes de un año cerrado no se reabre');
  perform pg_temp.ok(pg_temp.falla(format('select pg_temp.gasto(1000, %L)', enero + 100)) = 'periodo_cerrado', 'RN-OPE-03 un año cerrado no admite gastos');
  perform public.cerrar_mes(org, make_date(anio - 1, 12, 1), 'Prueba');
  perform pg_temp.ok(pg_temp.reabrir_mes(make_date(anio - 1, 12, 1)) = 'no falló', 'Los meses de otro año se siguen reabriendo');
  perform pg_temp.ok(pg_temp.falla('update public.cierre_anio set anio = 2001') = '42501' and pg_temp.falla('delete from public.cierre_anio') = '42501'
    and pg_temp.falla('insert into public.cierre_anio (organizacion_id, anio) values (pg_temp.org(), 2001)') = '42501', 'Nadie escribe un cierre de año por fuera de sus funciones');

  -- Reabrir
  perform pg_temp.ok(pg_temp.reabrir('  ') = 'registro_motivo_requerido', 'RN-LIQ-16 reabrir el año exige un motivo');
  perform pg_temp.entrar('a2100000-0000-0000-0000-000000000002');
  perform pg_temp.ok(pg_temp.reabrir('Prueba') = '42501' and (select count(*) from public.cierres_anio(org, anio)) = 1, 'Un administrador lo ve, pero no lo reabre');
  perform pg_temp.entrar('a2100000-0000-0000-0000-000000000001');
  perform public.reabrir_anio(org, anio, ' Apareció un recibo ');
  perform pg_temp.ok(pg_temp.cerrados() = 12, 'Al reabrir el año sus meses siguen cerrados');
  perform pg_temp.entrar('a2100000-0000-0000-0000-000000000002');
  perform pg_temp.ok(pg_temp.cerrar('Prueba') = '42501', 'RN-LIQ-16 un administrador no cierra el año ni con todos los meses cerrados');
  perform pg_temp.entrar('a2100000-0000-0000-0000-000000000001');
  perform public.reabrir_mes(org, enero + 40, 'Prueba');
  perform pg_temp.ok(pg_temp.cerrados() = 11, 'Y ya se puede reabrir el mes que haya que corregir');
  perform pg_temp.gasto(2000, enero + 41);
  perform public.cerrar_anio(org, anio, 'Corregido');
  perform pg_temp.ok(pg_temp.cerrados() = 12 and (public.informe_anual(org, anio) #>> '{filas,0,gastos}') = '7000', 'Al volver a cerrar entra lo corregido');
  perform pg_temp.ok((select array_agg(coalesce(c.reabierto_motivo, 'vigente')) from public.cierres_anio(org, anio) c) = array['vigente', 'Apareció un recibo'], 'La historia conserva los dos cierres, primero el vigente');
  perform public.reabrir_anio(org, anio, 'Otra vez');
  perform public.cerrar_anio(org, anio);
  perform pg_temp.ok((select c.motivo_incompleto is null from public.cierres_anio(org, anio) c where c.reabierto_en is null), 'Con los doce meses cerrados no hace falta motivo');
  reset role;
  perform pg_temp.ok((select count(*) from public.auditoria where tabla = 'cierre_anio' and organizacion_id = org) = 5, 'RN-LIQ-16 cerrar y reabrir quedan auditados');

  -- Todo o nada: si diciembre no se puede cerrar, los demás tampoco
  delete from public.cierre_anio where organizacion_id = org;
  delete from public.cierre_periodo where organizacion_id = org;
  alter table public.cierre_periodo add constraint prueba_diciembre check (extract(month from mes) <> 12) not valid;
  set local role authenticated;
  perform pg_temp.ok(pg_temp.cerrar('Prueba') = 'prueba_diciembre', 'El error de un mes llega completo');
  perform pg_temp.ok(pg_temp.cerrados() = 0, 'RN-LIQ-16 si un mes no se puede cerrar, no se cierra ninguno');
  reset role;
  alter table public.cierre_periodo drop constraint prueba_diciembre;
  set local role authenticated;
  perform public.cerrar_anio(org, anio, 'Prueba');
  reset role;

  foreach quien in array array['b2100000-0000-0000-0000-000000000001', 'c2100000-0000-0000-0000-000000000001']::uuid[] loop
    perform pg_temp.entrar(quien);
    set local role authenticated;
    perform pg_temp.ok((select count(*) from public.cierre_anio) + (select count(*) from public.cierres_anio(org, anio)) = 0
      and pg_temp.cerrar('Prueba') = '42501' and pg_temp.reabrir('Prueba') = '42501', format('RN-ACC-02 %s no ve ni cambia el cierre de A', left(quien::text, 2)));
    reset role;
  end loop;
  set local role anon;
  perform pg_temp.ok(pg_temp.falla('select * from public.cierre_anio') = '42501' and pg_temp.cerrar('Prueba', 2001) = '42501' and pg_temp.falla('select public.reabrir_anio(null, 2001, null)') = '42501'
    and pg_temp.falla('select * from public.cierres_anio(null, 2026)') = '42501', 'RN-ACC-04 anon no usa el cierre de año');
  reset role;
end $$;

do $$ begin raise notice '=== TODAS LAS PRUEBAS PASARON ==='; end $$;

rollback;
