-- supabase/tests/documentos.sql
-- Pruebas del módulo 4, etapa A: documentos de buses y conductores.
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

create or replace function pg_temp.tipo(p_nombre text, p_org uuid default 'aa900000-0000-0000-0000-000000000001')
returns uuid language sql stable as $$ select id from public.tipo_documento where nombre = p_nombre and organizacion_id = p_org; $$;

-- SOAT del bus 1.
create or replace function pg_temp.doc(p_vence date, p_cambios jsonb default '{}')
returns jsonb language sql stable as $$
  select jsonb_build_object('organizacion_id', 'aa900000-0000-0000-0000-000000000001', 'tipo_id', pg_temp.tipo('SOAT'),
    'vehiculo_id', 'a9100000-0000-0000-0000-000000000001', 'vence', p_vence) || p_cambios;
$$;
create or replace function pg_temp.falla_doc(p jsonb)
returns text language sql as $$ select pg_temp.falla(format('select public.guardar_documento(%L::jsonb)', p)); $$;
create or replace function pg_temp.estado(p_tipo text, p_titular text default 'AAA991')
returns text language sql stable as $$ select estado from public.documento_vigente where tipo_nombre = p_tipo and titular = p_titular; $$;

insert into auth.users (id, email) values
  ('a9000000-0000-0000-0000-000000000001', 'prop.a9@prueba.local'),
  ('b9000000-0000-0000-0000-000000000001', 'prop.b9@prueba.local'),
  ('c9000000-0000-0000-0000-000000000001', 'cond.a9@prueba.local');
insert into public.organizacion (id, nombre) values
  ('aa900000-0000-0000-0000-000000000001', 'Org A9'),
  ('bb900000-0000-0000-0000-000000000001', 'Org B9');
insert into public.membresia (organizacion_id, usuario_id, rol) values
  ('aa900000-0000-0000-0000-000000000001', 'a9000000-0000-0000-0000-000000000001', 'propietario'),
  ('aa900000-0000-0000-0000-000000000001', 'c9000000-0000-0000-0000-000000000001', 'conductor'),
  ('bb900000-0000-0000-0000-000000000001', 'b9000000-0000-0000-0000-000000000001', 'propietario');
insert into public.vehiculo (id, organizacion_id, placa) values
  ('a9100000-0000-0000-0000-000000000001', 'aa900000-0000-0000-0000-000000000001', 'AAA991'),
  ('a9100000-0000-0000-0000-000000000002', 'aa900000-0000-0000-0000-000000000001', 'AAA992'),
  ('b9100000-0000-0000-0000-000000000001', 'bb900000-0000-0000-0000-000000000001', 'BBB991');
insert into public.conductor (id, organizacion_id, usuario_id, nombre, cedula) values
  ('ca900000-0000-0000-0000-000000000001', 'aa900000-0000-0000-0000-000000000001', 'c9000000-0000-0000-0000-000000000001', 'Conductor Ficticio', '9901');
insert into public.asignacion (organizacion_id, vehiculo_id, conductor_id, fecha_inicio) values
  ('aa900000-0000-0000-0000-000000000001', 'a9100000-0000-0000-0000-000000000001', 'ca900000-0000-0000-0000-000000000001', '2026-01-01');

-- ---------------------------------------------------------------- 1. Estados, renovación y tipos

do $$
declare
  org uuid := 'aa900000-0000-0000-0000-000000000001';
  cond uuid := 'ca900000-0000-0000-0000-000000000001';
  hoy date := public.hoy('aa900000-0000-0000-0000-000000000001');
  d1 uuid; d2 uuid; n int;
begin
  perform pg_temp.entrar('a9000000-0000-0000-0000-000000000001');
  set local role authenticated;

  perform pg_temp.ok((select count(*) from public.tipo_documento) = 6 and public.parametro_vigente(org, null, 'dias_aviso_documento', hoy) = 30, 'Una organización nueva nace con tipos de documento y su aviso');
  perform pg_temp.ok((select count(*) = 11 and bool_and(estado = 'falta') from public.documento_vigente), 'RN-ALE-10 lo obligatorio sin registrar falta: 5 por bus y 1 por conductor');

  -- RN-ALE-07: estado calculado
  d1 := public.guardar_documento(pg_temp.doc(hoy - 1));
  perform pg_temp.ok(pg_temp.estado('SOAT') = 'vencido' and (select dias_restantes from public.documento_vigente where documento_id = d1) = -1, 'RN-ALE-07 venció ayer');
  perform public.guardar_documento(pg_temp.doc(hoy, jsonb_build_object('id', d1)));
  perform pg_temp.ok(pg_temp.estado('SOAT') = 'por_vencer', 'RN-ALE-07 el último día todavía sirve');
  perform public.guardar_documento(pg_temp.doc(hoy + 30, jsonb_build_object('id', d1)));
  perform pg_temp.ok(pg_temp.estado('SOAT') = 'por_vencer', 'RN-ALE-07 a 30 días está por vencer');
  perform public.guardar_documento(pg_temp.doc(hoy + 31, jsonb_build_object('id', d1, 'numero', ' 123 ')));
  perform pg_temp.ok(pg_temp.estado('SOAT') = 'al_dia' and (select numero from public.documento where id = d1) = '123', 'RN-ALE-07 a 31 días está al día');
  insert into public.parametro_operativo (organizacion_id, clave, valor, vigente_desde) values (org, 'dias_aviso_documento', 40, hoy);
  perform pg_temp.ok(pg_temp.estado('SOAT') = 'por_vencer', 'Los días de aviso se cambian en Configuración');

  -- RN-ALE-09: renovar
  d2 := public.guardar_documento(pg_temp.doc(hoy + 396, jsonb_build_object('desde', hoy + 31)));
  perform pg_temp.ok((select documento_id = d2 and estado = 'al_dia' from public.documento_vigente where tipo_nombre = 'SOAT' and titular = 'AAA991')
    and (select count(*) from public.documento) = 2, 'RN-ALE-09 renovar deja la versión anterior en el historial');
  perform pg_temp.ok(pg_temp.falla_doc(pg_temp.doc(hoy + 396)) = 'documento_version_unica', 'La misma versión no se registra dos veces');
  perform pg_temp.ok(pg_temp.falla(format('select public.anular_documento(%L, %L)', d2, ' ')) = 'registro_motivo_requerido', 'Anular exige motivo');
  perform public.anular_documento(d2, 'Era de otro bus');
  perform pg_temp.ok((select documento_id = d1 from public.documento_vigente where tipo_nombre = 'SOAT' and titular = 'AAA991'), 'Al anular la última versión vuelve la anterior');
  perform pg_temp.ok(pg_temp.falla(format('select public.anular_documento(%L, %L)', d2, 'x')) = 'documento_anulado'
    and pg_temp.falla_doc(pg_temp.doc(hoy, jsonb_build_object('id', d2))) = 'documento_anulado', 'Lo anulado no se corrige ni se anula otra vez');

  -- Titular
  perform public.guardar_documento(pg_temp.doc(hoy + 100, jsonb_build_object('tipo_id', pg_temp.tipo('Licencia de conducción'), 'vehiculo_id', null, 'conductor_id', cond)));
  perform pg_temp.ok(pg_temp.estado('Licencia de conducción', 'Conductor Ficticio') = 'al_dia', 'La licencia es del conductor');
  perform pg_temp.ok(pg_temp.falla_doc(pg_temp.doc(hoy, jsonb_build_object('tipo_id', pg_temp.tipo('Licencia de conducción')))) = 'documento_tipo_no_aplica'
    and pg_temp.falla_doc(pg_temp.doc(hoy, jsonb_build_object('vehiculo_id', null, 'conductor_id', cond))) = 'documento_tipo_no_aplica', 'Un documento de bus no va en un conductor, ni al revés');
  perform pg_temp.ok(pg_temp.falla_doc(pg_temp.doc(hoy, jsonb_build_object('conductor_id', cond))) = 'documento_de_uno_solo', 'Un documento tiene un solo titular');
  perform pg_temp.ok(pg_temp.falla_doc(pg_temp.doc(hoy, jsonb_build_object('desde', hoy + 1))) = 'documento_fechas_validas', 'No vence antes de empezar');

  -- Tipos
  perform pg_temp.ok(pg_temp.falla(format('insert into public.tipo_documento (organizacion_id, nombre, aplica_a) values (%L, %L, %L)', org, 'soat', 'vehiculo')) = 'tipo_documento_nombre_unico'
    and pg_temp.falla('update public.tipo_documento set aplica_a = ''conductor''') = '42501' and pg_temp.falla('delete from public.tipo_documento') = '42501', 'Los tipos no se repiten, no se borran ni cambian de titular');
  update public.tipo_documento set obligatorio = false where nombre in ('SOAT', 'Tarjeta de operación');
  perform pg_temp.ok(pg_temp.estado('Tarjeta de operación') is null and pg_temp.estado('SOAT') is not null, 'Uno opcional solo aparece si está registrado');
  update public.tipo_documento set activo = false where nombre = 'SOAT';
  perform pg_temp.ok(pg_temp.estado('SOAT') is null and pg_temp.falla_doc(pg_temp.doc(hoy)) = 'documento_tipo_inactivo', 'Un tipo inactivo no aparece ni se usa');

  -- RN-ALE-11
  update public.vehiculo set activo = false, motivo_inactivacion = 'prueba' where placa = 'AAA992';
  perform pg_temp.ok(not exists (select 1 from public.documento_vigente where titular = 'AAA992'), 'RN-ALE-11 un bus inactivo no aparece');
  update public.conductor set activo = false, motivo_inactivacion = 'prueba' where id = cond;
  perform pg_temp.ok(not exists (select 1 from public.documento_vigente where aplica_a = 'conductor'), 'RN-ALE-11 un conductor inactivo no aparece');

  perform pg_temp.ok(pg_temp.falla('update public.documento set vence = current_date') = '42501' and pg_temp.falla('delete from public.documento') = '42501', 'Los documentos no se escriben directamente');
  select count(distinct tabla) into n from public.auditoria where tabla in ('documento', 'tipo_documento') and usuario_id = 'a9000000-0000-0000-0000-000000000001';
  perform pg_temp.ok(n = 2, 'RN-DAT-09 documentos y tipos quedan en la auditoría');
  reset role;
end $$;

-- ---------------------------------------------------------------- 2. Aislamiento y roles

do $$
declare
  org uuid := 'aa900000-0000-0000-0000-000000000001'; orgb uuid := 'bb900000-0000-0000-0000-000000000001';
  busb uuid := 'b9100000-0000-0000-0000-000000000001';
  d uuid; n int; quien uuid; soatb uuid := pg_temp.tipo('SOAT', 'bb900000-0000-0000-0000-000000000001'); ta uuid := pg_temp.tipo('Tarjeta de operación');
begin
  select id into d from public.documento where organizacion_id = org and anulado_en is null and vehiculo_id is not null;

  foreach quien in array array['b9000000-0000-0000-0000-000000000001', 'c9000000-0000-0000-0000-000000000001']::uuid[] loop
    perform pg_temp.entrar(quien);
    set local role authenticated;
    select (select count(*) from public.documento) + (select count(*) from public.tipo_documento where organizacion_id = org)
         + (select count(*) from public.documento_vigente where organizacion_id = org) into n;
    perform pg_temp.ok(n = 0, format('RN-ACC-02 %s no ve los documentos de A', left(quien::text, 2)));
    perform pg_temp.ok(pg_temp.falla_doc(jsonb_build_object('organizacion_id', org, 'tipo_id', ta, 'vehiculo_id', 'a9100000-0000-0000-0000-000000000001', 'vence', '2030-01-01')) = '42501'
      and pg_temp.falla(format('select public.anular_documento(%L, %L)', d, 'x')) = '42501'
      and pg_temp.falla(format('insert into public.tipo_documento (organizacion_id, nombre, aplica_a) values (%L, %L, %L)', org, 'Z', 'vehiculo')) = '42501', format('%s no escribe documentos en A', left(quien::text, 2)));
    reset role;
  end loop;

  perform pg_temp.entrar('b9000000-0000-0000-0000-000000000001');
  set local role authenticated;
  perform pg_temp.ok(pg_temp.falla_doc(jsonb_build_object('organizacion_id', orgb, 'tipo_id', ta, 'vehiculo_id', busb, 'vence', '2030-01-01')) = 'documento_tipo_fk'
    and pg_temp.falla_doc(jsonb_build_object('organizacion_id', orgb, 'tipo_id', soatb, 'vehiculo_id', 'a9100000-0000-0000-0000-000000000001', 'vence', '2030-01-01')) = 'documento_vehiculo_fk'
    and pg_temp.falla_doc(jsonb_build_object('organizacion_id', orgb, 'tipo_id', pg_temp.tipo('Licencia de conducción', orgb), 'conductor_id', 'ca900000-0000-0000-0000-000000000001', 'vence', '2030-01-01')) = 'documento_conductor_fk',
    'RN-DAT-07 B no usa un tipo, un bus ni un conductor de A');
  perform pg_temp.ok(pg_temp.falla_doc(jsonb_build_object('id', d, 'organizacion_id', orgb, 'vence', '2030-01-01')) = '42501', 'B no corrige un documento de A');
  reset role;

  set local role anon;
  perform pg_temp.ok(pg_temp.falla('select * from public.documento') = '42501' and pg_temp.falla('select * from public.tipo_documento') = '42501'
    and pg_temp.falla('select * from public.documento_vigente') = '42501' and pg_temp.falla_doc('{}') = '42501'
    and pg_temp.falla(format('select public.anular_documento(%L, %L)', d, 'x')) = '42501', 'RN-ACC-04 anon no lee ni escribe documentos');
  reset role;
end $$;

do $$ begin raise notice '=== TODAS LAS PRUEBAS PASARON ==='; end $$;

rollback;
