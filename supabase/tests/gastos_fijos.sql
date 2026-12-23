-- supabase/tests/gastos_fijos.sql
-- Pruebas del módulo 3, etapa D: gastos fijos del mes.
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
  select id from public.categoria_gasto where codigo = p_codigo and organizacion_id = 'aa800000-0000-0000-0000-000000000001';
$$;

-- Seguro del bus 1 desde enero de 2026, el día 31.
create or replace function pg_temp.fijo(p_cambios jsonb default '{}')
returns jsonb language sql stable as $$
  select jsonb_build_object('organizacion_id', 'aa800000-0000-0000-0000-000000000001', 'nombre', 'Seguro', 'vehiculo_id', 'a8100000-0000-0000-0000-000000000001',
    'categoria_id', pg_temp.cat('seguros'), 'valor', 100000, 'dia', 31, 'desde', '2026-01-01') || p_cambios;
$$;
create or replace function pg_temp.falla_fijo(p jsonb)
returns text language sql as $$ select pg_temp.falla(format('select public.guardar_gasto_fijo(%L::jsonb)', p)); $$;
create or replace function pg_temp.conf(p_fijo uuid, p_mes date, p_cambios jsonb default '{}')
returns jsonb language sql stable as $$
  select jsonb_build_object('gasto_fijo_id', p_fijo, 'mes', p_mes, 'valor', 100000, 'fecha_servicio', p_mes + 9, 'fecha_caja', p_mes + 9) || p_cambios;
$$;
create or replace function pg_temp.falla_conf(p jsonb)
returns text language sql as $$ select pg_temp.falla(format('select public.confirmar_gasto_fijo(%L::jsonb)', p)); $$;
create or replace function pg_temp.estado(p_fijo uuid, p_mes date)
returns text language sql stable as $$ select estado from public.gasto_fijo_mes where gasto_fijo_id = p_fijo and mes = p_mes; $$;
create or replace function pg_temp.total(p_mes date)
returns bigint language sql stable as $$
  select valor from public.gastos_mes('aa800000-0000-0000-0000-000000000001', p_mes) where tipo = 'total';
$$;

insert into auth.users (id, email) values
  ('a8000000-0000-0000-0000-000000000001', 'prop.a8@prueba.local'),
  ('b8000000-0000-0000-0000-000000000001', 'prop.b8@prueba.local'),
  ('c8000000-0000-0000-0000-000000000001', 'cond.a8@prueba.local');
insert into public.organizacion (id, nombre) values
  ('aa800000-0000-0000-0000-000000000001', 'Org A8'),
  ('bb800000-0000-0000-0000-000000000001', 'Org B8');
insert into public.membresia (organizacion_id, usuario_id, rol) values
  ('aa800000-0000-0000-0000-000000000001', 'a8000000-0000-0000-0000-000000000001', 'propietario'),
  ('aa800000-0000-0000-0000-000000000001', 'c8000000-0000-0000-0000-000000000001', 'conductor'),
  ('bb800000-0000-0000-0000-000000000001', 'b8000000-0000-0000-0000-000000000001', 'propietario');
insert into public.vehiculo (id, organizacion_id, placa) values
  ('a8100000-0000-0000-0000-000000000001', 'aa800000-0000-0000-0000-000000000001', 'AAA881'),
  ('a8100000-0000-0000-0000-000000000002', 'aa800000-0000-0000-0000-000000000001', 'AAA882'),
  ('b8100000-0000-0000-0000-000000000001', 'bb800000-0000-0000-0000-000000000001', 'BBB881');
insert into public.proveedor (id, organizacion_id, nombre) values
  ('a8200000-0000-0000-0000-000000000001', 'aa800000-0000-0000-0000-000000000001', 'Aseguradora Ficticia');

-- ---------------------------------------------------------------- 1. Proponer, confirmar, enlazar y omitir

do $$
declare
  org uuid := 'aa800000-0000-0000-0000-000000000001';
  bus2 uuid := 'a8100000-0000-0000-0000-000000000002';
  prov uuid := 'a8200000-0000-0000-0000-000000000001';
  hoy date := public.hoy('aa800000-0000-0000-0000-000000000001');
  mes date := public.mes_de(public.hoy('aa800000-0000-0000-0000-000000000001'));
  f1 uuid; f2 uuid; f3 uuid; g uuid; g2 uuid; n int;
begin
  perform pg_temp.entrar('a8000000-0000-0000-0000-000000000001');
  set local role authenticated;

  -- Datos del gasto fijo
  perform pg_temp.ok(pg_temp.falla_fijo(pg_temp.fijo('{"dia": 32}')) = 'gasto_fijo_dia_valido' and pg_temp.falla_fijo(pg_temp.fijo('{"valor": 0}')) = 'gasto_fijo_valor_positivo'
    and pg_temp.falla_fijo(pg_temp.fijo('{"nombre": " "}')) = 'gasto_fijo_nombre_valido', 'El gasto fijo necesita nombre, valor y un día del mes');
  perform pg_temp.ok(pg_temp.falla_fijo(pg_temp.fijo('{"desde": "2026-01-15"}')) = 'gasto_fijo_meses_validos'
    and pg_temp.falla_fijo(pg_temp.fijo('{"hasta": "2025-12-01"}')) = 'gasto_fijo_meses_validos', 'Empieza y termina en meses, y no termina antes de empezar');
  perform pg_temp.ok(pg_temp.falla_fijo(pg_temp.fijo(jsonb_build_object('categoria_id', pg_temp.cat('acpm')))) = 'gasto_acpm_en_recibo', 'RN-GAS-10 el ACPM no puede ser un gasto fijo');

  -- Propuesta
  f1 := public.guardar_gasto_fijo(pg_temp.fijo('{"hasta": "2026-06-01"}'));
  perform pg_temp.ok((select count(*) = 6 and min(m.mes) = '2026-01-01' and max(m.mes) = '2026-06-01' from public.gasto_fijo_mes m where gasto_fijo_id = f1), 'Se propone solo en los meses en que aplica');
  perform pg_temp.ok((select fecha_propuesta = '2026-02-28' from public.gasto_fijo_mes where gasto_fijo_id = f1 and gasto_fijo_mes.mes = '2026-02-01')
    and (select fecha_propuesta = '2026-03-31' from public.gasto_fijo_mes where gasto_fijo_id = f1 and gasto_fijo_mes.mes = '2026-03-01'), 'En un mes corto se propone el último día');
  perform pg_temp.ok(pg_temp.total('2026-01-01') = 0 and pg_temp.estado(f1, '2026-01-01') = 'pendiente', 'Un gasto fijo sin confirmar no suma');

  -- RN-GAS-15
  g := public.confirmar_gasto_fijo(pg_temp.conf(f1, '2026-01-01', '{"valor": 120000}'));
  perform pg_temp.ok(pg_temp.total('2026-01-01') = 120000 and pg_temp.estado(f1, '2026-01-01') = 'confirmado'
    and (select detalle = 'Seguro' and fecha_servicio = '2026-01-10' and categoria_id = pg_temp.cat('seguros') and vehiculo_id = 'a8100000-0000-0000-0000-000000000001' from public.gasto where id = g),
    'Al confirmar se crea el gasto, con el valor que se escribió');
  perform pg_temp.ok(pg_temp.falla_conf(pg_temp.conf(f1, '2026-01-01', '{"fecha_servicio": "2026-01-20"}')) = 'gasto_fijo_una_vez_por_mes' and pg_temp.total('2026-01-01') = 120000,
    'RN-GAS-15 no se confirma dos veces en el mismo mes, ni queda un gasto suelto');
  g2 := public.confirmar_gasto_fijo(pg_temp.conf(f1, '2026-02-01'));
  perform pg_temp.ok(pg_temp.falla(format('select public.guardar_gasto(%L::jsonb)', jsonb_build_object('id', g2, 'organizacion_id', org, 'categoria_id', pg_temp.cat('seguros'),
    'valor', 100000, 'fecha_servicio', '2026-01-20', 'fecha_caja', '2026-01-20'))) = 'gasto_fijo_una_vez_por_mes', 'RN-GAS-15 tampoco al mover el gasto a un mes ya confirmado');
  perform public.guardar_gasto_fijo(pg_temp.fijo(jsonb_build_object('id', f1, 'valor', 200000, 'hasta', '2026-06-01')));
  perform pg_temp.ok(pg_temp.total('2026-01-01') = 120000 and pg_temp.total('2026-02-01') = 100000, 'Cambiar el gasto fijo no toca los meses confirmados');
  perform public.anular_gasto(g2, 'x');
  perform pg_temp.ok(pg_temp.estado(f1, '2026-02-01') = 'pendiente', 'Si se anula el gasto, el mes vuelve a estar pendiente');
  g2 := public.confirmar_gasto_fijo(pg_temp.conf(f1, '2026-02-01'));
  perform pg_temp.ok(pg_temp.estado(f1, '2026-02-01') = 'confirmado', 'Un mes anulado se puede confirmar otra vez');

  perform pg_temp.ok(pg_temp.falla_conf(pg_temp.conf(f1, '2026-03-01', '{"fecha_servicio": "2026-04-01"}')) = 'gasto_fijo_otro_mes', 'La fecha debe ser del mes que se confirma');
  perform pg_temp.ok(pg_temp.falla_conf(pg_temp.conf(f1, '2026-07-01')) = 'gasto_fijo_fuera_de_meses' and pg_temp.falla_conf(pg_temp.conf(f1, '2025-12-01')) = 'gasto_fijo_fuera_de_meses', 'No se confirma un mes en que no aplica');
  perform pg_temp.ok(pg_temp.falla_conf(pg_temp.conf(f1, '2026-03-01', '{"fecha_caja": null}')) = 'gasto_deuda_con_proveedor', 'Para dejarlo debiendo hay que saber a quién');
  f2 := public.guardar_gasto_fijo(pg_temp.fijo(jsonb_build_object('proveedor_id', prov, 'nombre', 'Póliza', 'desde', '2026-03-01', 'hasta', '2026-03-01')));
  perform public.confirmar_gasto_fijo(pg_temp.conf(f2, '2026-03-01', '{"fecha_caja": null}'));
  perform pg_temp.ok((select valor from public.gastos_mes(org, '2026-03-01') where tipo = 'pendiente') = 100000, 'Con proveedor puede quedar debiendo');

  -- Enlazar uno que ya estaba registrado (RN-GAS-02)
  g := public.guardar_gasto(jsonb_build_object('organizacion_id', org, 'vehiculo_id', 'a8100000-0000-0000-0000-000000000001', 'categoria_id', pg_temp.cat('seguros'), 'valor', 90000, 'fecha_servicio', '2026-04-05', 'fecha_caja', '2026-04-05'));
  perform pg_temp.ok(pg_temp.falla_conf(jsonb_build_object('gasto_fijo_id', f1, 'mes', '2026-05-01', 'gasto_id', g)) = 'gasto_fijo_otro_mes', 'No se enlaza un gasto de otro mes');
  perform public.confirmar_gasto_fijo(jsonb_build_object('gasto_fijo_id', f1, 'mes', '2026-04-01', 'gasto_id', g));
  perform pg_temp.ok(pg_temp.total('2026-04-01') = 90000 and (select valor_confirmado = 90000 and gasto_id = g from public.gasto_fijo_mes where gasto_fijo_id = f1 and gasto_fijo_mes.mes = '2026-04-01'),
    'RN-GAS-02 enlazar un gasto que ya existe no lo suma otra vez');
  f3 := public.guardar_gasto_fijo(pg_temp.fijo(jsonb_build_object('vehiculo_id', bus2, 'desde', '2026-04-01', 'hasta', '2026-05-01')));
  g2 := public.guardar_gasto_fijo(pg_temp.fijo('{"nombre": "Otro del mismo bus", "desde": "2026-04-01", "hasta": "2026-04-01"}'));
  perform pg_temp.ok(pg_temp.falla_conf(jsonb_build_object('gasto_fijo_id', g2, 'mes', '2026-04-01', 'gasto_id', g)) = 'gasto_fijo_gasto_no_disponible', 'No se enlaza un gasto que ya confirmó otro');
  perform public.soltar_gasto_fijo(g);
  perform pg_temp.ok(pg_temp.estado(f1, '2026-04-01') = 'pendiente' and pg_temp.total('2026-04-01') = 90000, 'Soltar un gasto mal enlazado no lo borra');
  perform pg_temp.ok(pg_temp.falla_conf(jsonb_build_object('gasto_fijo_id', f3, 'mes', '2026-04-01', 'gasto_id', g)) = 'gasto_fijo_gasto_no_disponible', 'No se enlaza un gasto de otro bus');
  perform public.anular_gasto(g, 'x');
  perform pg_temp.ok(pg_temp.falla_conf(jsonb_build_object('gasto_fijo_id', f1, 'mes', '2026-04-01', 'gasto_id', g)) = 'gasto_fijo_gasto_no_disponible', 'No se enlaza un gasto anulado');

  -- Meses sin cobro
  insert into public.gasto_fijo_omitido (organizacion_id, gasto_fijo_id, mes) values (org, f1, '2026-05-01');
  perform pg_temp.ok(pg_temp.estado(f1, '2026-05-01') = 'omitido' and pg_temp.total('2026-05-01') = 0, 'Un mes sin cobro deja de estar pendiente y no suma');
  perform public.confirmar_gasto_fijo(pg_temp.conf(f1, '2026-05-01'));
  perform pg_temp.ok(pg_temp.estado(f1, '2026-05-01') = 'confirmado' and not exists (select 1 from public.gasto_fijo_omitido), 'Si al final se cobró, se confirma');

  -- Mes actual
  f2 := public.guardar_gasto_fijo(pg_temp.fijo(jsonb_build_object('nombre', 'Administración', 'vehiculo_id', null, 'desde', mes, 'dia', 1)));
  perform pg_temp.ok((select count(*) from public.gasto_fijo_mes where gasto_fijo_id = f2) = 1 and pg_temp.estado(f2, mes) = 'pendiente', 'Sin mes final se propone hasta el mes actual, no más');
  perform public.guardar_gasto_fijo(pg_temp.fijo(jsonb_build_object('id', f2, 'nombre', 'Administración', 'vehiculo_id', null, 'desde', mes, 'dia', 31)));
  perform pg_temp.ok(pg_temp.estado(f2, mes) = case when hoy = (mes + interval '1 month' - interval '1 day')::date then 'pendiente' else 'por_venir' end, 'Antes de su día aparece como por venir');
  perform pg_temp.ok(pg_temp.falla_conf(pg_temp.conf(f2, mes, jsonb_build_object('fecha_servicio', hoy + 1))) in ('gasto_fecha_futura', 'gasto_fijo_otro_mes'), 'No se confirma con fecha futura');
  perform public.confirmar_gasto_fijo(pg_temp.conf(f2, mes, jsonb_build_object('fecha_servicio', hoy, 'fecha_caja', hoy)));
  perform pg_temp.ok(pg_temp.estado(f2, mes) = 'confirmado' and (select valor from public.gastos_mes(org, mes, null, true) where tipo = 'total') = 100000, 'Un gasto fijo general se confirma y suma en los generales');

  -- Corregir y borrar
  perform pg_temp.ok(pg_temp.falla_fijo(pg_temp.fijo(jsonb_build_object('id', f1, 'vehiculo_id', bus2))) = 'gasto_fijo_no_cambia_bus', 'Un gasto fijo no cambia de bus');
  perform pg_temp.ok(pg_temp.falla(format('delete from public.gasto_fijo where id = %L', f1)) = 'gasto_fijo_fk', 'Un gasto fijo que ya se usó no se borra');
  delete from public.gasto_fijo where id = f3;
  perform pg_temp.ok(not exists (select 1 from public.gasto_fijo where id = f3), 'Uno creado por error y sin usar sí se borra');
  update public.categoria_gasto set activo = false where codigo = 'seguros' and organizacion_id = org;
  perform pg_temp.ok(pg_temp.falla_fijo(pg_temp.fijo()) = 'gasto_categoria_inactiva', 'No se usa una categoría inactiva en un gasto fijo nuevo');
  update public.categoria_gasto set activo = true where codigo = 'seguros' and organizacion_id = org;

  perform pg_temp.ok(pg_temp.falla('update public.gasto_fijo set valor = 1') = '42501' and pg_temp.falla('update public.gasto set gasto_fijo_id = null') = '42501', 'Los gastos fijos no se corrigen directamente');
  select count(distinct tabla) into n from public.auditoria where tabla in ('gasto_fijo', 'gasto_fijo_omitido') and usuario_id = 'a8000000-0000-0000-0000-000000000001';
  perform pg_temp.ok(n = 2, 'RN-DAT-09 los gastos fijos y los meses sin cobro quedan en la auditoría');
  reset role;
end $$;

-- ---------------------------------------------------------------- 2. Aislamiento y roles

do $$
declare
  org uuid := 'aa800000-0000-0000-0000-000000000001'; orgb uuid := 'bb800000-0000-0000-0000-000000000001';
  busb uuid := 'b8100000-0000-0000-0000-000000000001';
  f uuid; fb uuid; g uuid; suelto uuid; general uuid; catb uuid; n int; quien uuid;
begin
  select id into f from public.gasto_fijo where organizacion_id = org and nombre = 'Seguro';
  select id into g from public.gasto where gasto_fijo_id = f and anulado_en is null limit 1;
  -- Sin enlazar: uno del mismo bus de f y uno general.
  insert into public.gasto (organizacion_id, vehiculo_id, categoria_id, valor, fecha_servicio, fecha_caja)
  values (org, 'a8100000-0000-0000-0000-000000000001', pg_temp.cat('seguros'), 5000, '2026-03-05', '2026-03-05') returning id into suelto;
  insert into public.gasto (organizacion_id, categoria_id, valor, fecha_servicio, fecha_caja)
  values (org, pg_temp.cat('seguros'), 5000, '2026-01-05', '2026-01-05') returning id into general;
  select id into catb from public.categoria_gasto where organizacion_id = orgb and codigo = 'seguros';
  insert into public.gasto_fijo_omitido (organizacion_id, gasto_fijo_id, mes) values (org, f, '2026-06-01');

  foreach quien in array array['b8000000-0000-0000-0000-000000000001', 'c8000000-0000-0000-0000-000000000001']::uuid[] loop
    perform pg_temp.entrar(quien);
    set local role authenticated;
    select (select count(*) from public.gasto_fijo) + (select count(*) from public.gasto_fijo_omitido) + (select count(*) from public.gasto_fijo_mes) into n;
    perform pg_temp.ok(n = 0, format('RN-ACC-02 %s no ve los gastos fijos de A', left(quien::text, 2)));
    perform pg_temp.ok(pg_temp.falla_fijo(jsonb_build_object('organizacion_id', org, 'nombre', 'Z', 'valor', 1, 'dia', 1, 'desde', '2026-01-01')) = '42501'
      and pg_temp.falla_conf(pg_temp.conf(f, '2026-03-01')) = '42501'
      and pg_temp.falla_conf(jsonb_build_object('gasto_fijo_id', f, 'mes', '2026-03-01', 'gasto_id', suelto)) = '42501'
      and pg_temp.falla(format('select public.soltar_gasto_fijo(%L)', g)) = '42501'
      and pg_temp.falla(format('insert into public.gasto_fijo_omitido (organizacion_id, gasto_fijo_id, mes) values (%L, %L, %L)', org, f, '2026-03-01')) = '42501',
      format('%s no escribe gastos fijos en A', left(quien::text, 2)));
    delete from public.gasto_fijo_omitido;
    delete from public.gasto_fijo;
    reset role;
    perform pg_temp.ok((select count(*) from public.gasto_fijo_omitido where organizacion_id = org) = 1, format('%s no borra nada de A', left(quien::text, 2)));
  end loop;

  perform pg_temp.entrar('b8000000-0000-0000-0000-000000000001');
  set local role authenticated;
  perform pg_temp.ok(pg_temp.falla_fijo(jsonb_build_object('organizacion_id', orgb, 'nombre', 'Z', 'valor', 1, 'dia', 1, 'desde', '2026-01-01', 'categoria_id', catb, 'vehiculo_id', 'a8100000-0000-0000-0000-000000000001')) = 'gasto_fijo_vehiculo_fk'
    and pg_temp.falla_fijo(jsonb_build_object('organizacion_id', orgb, 'nombre', 'Z', 'valor', 1, 'dia', 1, 'desde', '2026-01-01', 'categoria_id', catb, 'proveedor_id', 'a8200000-0000-0000-0000-000000000001')) = 'gasto_fijo_proveedor_fk',
    'RN-DAT-07 B no usa un bus ni un proveedor de A');
  perform pg_temp.ok(pg_temp.falla_fijo(jsonb_build_object('id', f, 'organizacion_id', orgb, 'nombre', 'Z', 'valor', 1, 'dia', 1, 'desde', '2026-01-01', 'categoria_id', catb)) = '42501', 'B no corrige un gasto fijo de A');
  fb := public.guardar_gasto_fijo(jsonb_build_object('organizacion_id', orgb, 'nombre', 'Z', 'valor', 1, 'dia', 1, 'desde', '2026-01-01', 'categoria_id', catb));
  perform pg_temp.ok(pg_temp.falla_conf(jsonb_build_object('gasto_fijo_id', fb, 'mes', '2026-01-01', 'gasto_id', general)) = 'gasto_fijo_gasto_no_disponible', 'RN-DAT-07 B no enlaza un gasto de A');
  perform pg_temp.ok(pg_temp.falla(format('insert into public.gasto_fijo_omitido (organizacion_id, gasto_fijo_id, mes) values (%L, %L, %L)', orgb, f, '2026-03-01')) = 'gasto_fijo_omitido_fijo_fk', 'RN-DAT-07 B no omite un gasto fijo de A');
  reset role;

  set local role anon;
  perform pg_temp.ok(pg_temp.falla('select * from public.gasto_fijo') = '42501' and pg_temp.falla('select * from public.gasto_fijo_omitido') = '42501'
    and pg_temp.falla('select * from public.gasto_fijo_mes') = '42501' and pg_temp.falla_fijo('{}') = '42501' and pg_temp.falla_conf('{}') = '42501'
    and pg_temp.falla(format('select public.soltar_gasto_fijo(%L)', g)) = '42501', 'RN-ACC-04 anon no lee ni escribe gastos fijos');
  reset role;
end $$;

do $$ begin raise notice '=== TODAS LAS PRUEBAS PASARON ==='; end $$;

rollback;
