-- supabase/tests/gastos.sql
-- Pruebas del módulo 3, etapa A: categorías, proveedores, gastos y gastos del mes.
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

create or replace function pg_temp.falla_gasto(p jsonb)
returns text language sql as $$ select pg_temp.falla(format('select public.guardar_gasto(%L::jsonb)', p)); $$;

create or replace function pg_temp.cat(p_codigo text)
returns uuid language sql stable as $$
  select id from public.categoria_gasto where codigo = p_codigo and organizacion_id = 'aa500000-0000-0000-0000-000000000001';
$$;

-- Gasto normal: $80.000 de mantenimiento del bus 1, pagado el mismo día.
create or replace function pg_temp.gasto(p_cambios jsonb default '{}')
returns jsonb language sql stable as $$
  select jsonb_build_object('organizacion_id', 'aa500000-0000-0000-0000-000000000001',
    'vehiculo_id', 'a5100000-0000-0000-0000-000000000001', 'categoria_id', pg_temp.cat('mantenimiento'),
    'valor', 80000, 'fecha_servicio', '2026-03-10', 'fecha_caja', '2026-03-10', 'detalle', 'Prueba') || p_cambios;
$$;

-- Total del mes por tipo (y nombre, si se da).
create or replace function pg_temp.total(p_tipo text, p_nombre text default null, p_vehiculo uuid default null, p_generales boolean default false, p_mes date default '2026-03-15')
returns bigint language sql stable as $$
  select sum(m.valor)::bigint from public.gastos_mes('aa500000-0000-0000-0000-000000000001', p_mes, p_vehiculo, p_generales) m
  where m.tipo = p_tipo and (p_nombre is null or m.nombre = p_nombre);
$$;

insert into auth.users (id, email) values
  ('a5000000-0000-0000-0000-000000000001', 'prop.a5@prueba.local'),
  ('b5000000-0000-0000-0000-000000000001', 'prop.b5@prueba.local'),
  ('c5000000-0000-0000-0000-000000000001', 'cond.a5@prueba.local');
insert into public.organizacion (id, nombre) values
  ('aa500000-0000-0000-0000-000000000001', 'Org A5'),
  ('bb500000-0000-0000-0000-000000000001', 'Org B5');
insert into public.membresia (organizacion_id, usuario_id, rol) values
  ('aa500000-0000-0000-0000-000000000001', 'a5000000-0000-0000-0000-000000000001', 'propietario'),
  ('aa500000-0000-0000-0000-000000000001', 'c5000000-0000-0000-0000-000000000001', 'conductor'),
  ('bb500000-0000-0000-0000-000000000001', 'b5000000-0000-0000-0000-000000000001', 'propietario');
insert into public.vehiculo (id, organizacion_id, placa) values
  ('a5100000-0000-0000-0000-000000000001', 'aa500000-0000-0000-0000-000000000001', 'AAA551'),
  ('a5100000-0000-0000-0000-000000000002', 'aa500000-0000-0000-0000-000000000001', 'AAA552'),
  ('b5100000-0000-0000-0000-000000000001', 'bb500000-0000-0000-0000-000000000001', 'BBB551');
insert into public.conductor (id, organizacion_id, usuario_id, nombre, cedula) values
  ('ca500000-0000-0000-0000-000000000001', 'aa500000-0000-0000-0000-000000000001', 'c5000000-0000-0000-0000-000000000001', 'Conductor Ficticio', '9501');

-- ---------------------------------------------------------------- 1. Categorías, proveedores y gastos

do $$
declare
  org uuid := 'aa500000-0000-0000-0000-000000000001';
  bus uuid := 'a5100000-0000-0000-0000-000000000001';
  bus2 uuid := 'a5100000-0000-0000-0000-000000000002';
  hoy date := public.hoy('aa500000-0000-0000-0000-000000000001');
  reg uuid; g1 uuid; g2 uuid; n int; prov uuid; otra uuid;
begin
  perform pg_temp.entrar('a5000000-0000-0000-0000-000000000001');
  set local role authenticated;

  -- Categorías y conceptos
  select count(*) into n from public.categoria_gasto;
  perform pg_temp.ok(n = 8, 'RN-GAS-01 una organización nueva nace con sus 8 categorías (y solo ve las suyas)');
  perform pg_temp.ok((select categoria_id from public.concepto where codigo = 'sueldo') = pg_temp.cat('conductor')
    and (select categoria_id from public.concepto where codigo = 'repuestos') = pg_temp.cat('mantenimiento')
    and (select categoria_id from public.concepto where codigo = 'devolucion') = pg_temp.cat('otros'), 'Cada concepto del recibo cae en su categoría');
  insert into public.concepto (organizacion_id, nombre) values (org, 'Parqueadero');
  perform pg_temp.ok((select categoria_id from public.concepto where nombre = 'Parqueadero') = pg_temp.cat('otros'), 'Un concepto nuevo empieza en Otros');
  insert into public.categoria_gasto (organizacion_id, nombre) values (org, 'Llantas') returning id into otra;
  perform pg_temp.ok(pg_temp.falla(format('insert into public.categoria_gasto (organizacion_id, nombre) values (%L, %L)', org, 'LLANTAS')) = 'categoria_nombre_unico', 'No se repite el nombre de una categoría');
  perform pg_temp.ok(pg_temp.falla($q$update public.categoria_gasto set activo = false where codigo = 'acpm'$q$) = 'categoria_basica_activa', 'ACPM y Otros no se inactivan');
  perform pg_temp.ok(pg_temp.falla($q$update public.categoria_gasto set codigo = 'x'$q$) = '42501'
    and pg_temp.falla('delete from public.categoria_gasto') = '42501' and pg_temp.falla('delete from public.proveedor') = '42501',
    'El código no se edita; categorías y proveedores no se borran');

  -- Proveedores
  insert into public.proveedor (organizacion_id, nombre, nit) values (org, 'Taller Ficticio', '900111') returning id into prov;
  perform pg_temp.ok(pg_temp.falla(format('insert into public.proveedor (organizacion_id, nombre, nit) values (%L, %L, %L)', org, 'Otro', '900111')) = 'proveedor_nit_unico', 'El NIT no se repite');
  perform pg_temp.ok(pg_temp.falla(format('insert into public.proveedor (organizacion_id, nombre, nit) values (%L, %L, %L)', org, 'Otro', '900.111')) = 'proveedor_nit_canonico', 'El NIT va solo con números');
  insert into public.proveedor (organizacion_id, nombre) values (org, 'Sin nit 1'), (org, 'Sin nit 2');
  perform pg_temp.ok(true, 'Puede haber varios proveedores sin NIT');

  -- Recibo: sueldo 50.000, repuestos 30.000, devolución 8.000, reposición +20.000, ACPM 40.000 (producido) y 10.000 (chip)
  reg := public.guardar_registro_diario(jsonb_build_object(
    'vehiculo_id', bus, 'fecha_servicio', '2026-03-10', 'estado_dia', 'trabajo', 'conductor_id', 'ca500000-0000-0000-0000-000000000001',
    'pasajeros', 1, 'viajes', 1, 'total_recibo', 200000, 'neto_recibo', 92000,
    'lineas', (select jsonb_agg(jsonb_build_object('concepto_id', c.id, 'sentido', c.sentido, 'valor', x.v))
               from (values ('sueldo', 50000), ('repuestos', 30000), ('devolucion', 8000), ('reposicion', 20000)) x(k, v)
               join public.concepto c on c.codigo = x.k),
    'cargas', '[{"valor": 40000, "pagado_con": "producido"}, {"valor": 10000, "pagado_con": "otro_medio"}]'::jsonb));

  -- RN-GAS-02: cada gasto cuenta una vez
  g1 := public.guardar_gasto(pg_temp.gasto());
  perform pg_temp.ok(pg_temp.total('total', null, bus) = 218000, 'RN-GAS-02 el total suma recibo, ACPM y gastos, una vez cada uno');
  perform pg_temp.ok(pg_temp.total('categoria', 'ACPM', bus) = 50000, 'El ACPM del chip también cuenta como gasto');
  perform pg_temp.ok(pg_temp.total('categoria', 'Mantenimiento', bus) = 110000, 'Los repuestos del recibo y los gastos caen en la misma categoría');
  perform pg_temp.ok(pg_temp.total('categoria', 'Otros', bus) = 8000 and pg_temp.total('reposicion', null, bus) = 20000,
    'RN-GAS-14 la devolución es gasto; la reposición es un ingreso aparte');
  update public.concepto set categoria_id = otra where codigo = 'repuestos';
  perform pg_temp.ok(pg_temp.total('categoria', 'Llantas', bus) = 30000 and pg_temp.total('total', null, bus) = 218000, 'Cambiar la categoría de un concepto reclasifica sin cambiar el total');

  -- RN-GAS-11: mes de servicio
  g2 := public.guardar_gasto(pg_temp.gasto('{"fecha_servicio": "2026-03-31", "fecha_caja": "2026-04-05", "valor": 1000}'));
  perform pg_temp.ok(pg_temp.total('total', null, bus) = 219000 and pg_temp.total('total', null, bus, false, '2026-04-01') = 0,
    'RN-GAS-11 un gasto cuenta en el mes en que ocurrió, no en el que se pagó');

  -- Lo que se debe
  perform pg_temp.ok(pg_temp.falla_gasto(pg_temp.gasto('{"fecha_caja": null}')) = 'gasto_deuda_con_proveedor', 'Si se debe, hay que decir a quién');
  g2 := public.guardar_gasto(pg_temp.gasto(jsonb_build_object('fecha_caja', null, 'valor', 7000, 'proveedor_id', prov)));
  perform pg_temp.ok(pg_temp.total('total', null, bus) = 226000 and pg_temp.total('pendiente', null, bus) = 7000, 'Lo que se debe cuenta como gasto y se muestra pendiente');
  perform public.guardar_gasto(pg_temp.gasto(jsonb_build_object('id', g2, 'valor', 7000, 'proveedor_id', prov, 'fecha_caja', '2026-03-20')));
  perform pg_temp.ok(pg_temp.total('pendiente', null, bus) = 0 and pg_temp.total('total', null, bus) = 226000, 'Al pagarlo deja de estar pendiente y no se suma otra vez');

  -- RN-GAS-12: generales aparte
  perform public.guardar_gasto(pg_temp.gasto('{"vehiculo_id": null, "valor": 5000, "proveedor_nuevo": " Papelería Ficticia "}'));
  perform public.guardar_gasto(pg_temp.gasto(jsonb_build_object('vehiculo_id', bus2, 'valor', 3000)));
  perform pg_temp.ok(pg_temp.total('total', null, bus) = 226000 and pg_temp.total('total', null, null, true) = 5000, 'RN-GAS-12 un gasto general no se carga a ningún bus');
  perform pg_temp.ok(pg_temp.total('total') = 234000 and pg_temp.total('vehiculo') = 234000 and pg_temp.total('categoria') = 234000,
    'Los desgloses por bus y por categoría suman lo mismo que el total');
  perform pg_temp.ok((select count(*) from public.gastos_mes(org, '2026-03-01') where tipo = 'vehiculo') = 3, 'Los generales salen como un grupo aparte de los buses');
  perform pg_temp.ok(pg_temp.total('reposicion', null, null, true) = 0, 'Los gastos generales no llevan reposiciones');
  perform pg_temp.ok((select count(*) from public.proveedor where nombre = 'Papelería Ficticia') = 1, 'El proveedor nuevo se crea con el gasto');
  perform pg_temp.ok(pg_temp.falla_gasto(pg_temp.gasto('{"valor": 0, "proveedor_nuevo": "Fantasma"}')) = 'gasto_valor_positivo'
    and not exists (select 1 from public.proveedor where nombre = 'Fantasma'), 'Si el gasto falla, no queda el proveedor suelto');

  -- Reglas
  perform pg_temp.ok(pg_temp.falla_gasto(pg_temp.gasto(jsonb_build_object('categoria_id', pg_temp.cat('acpm')))) = 'gasto_acpm_en_recibo', 'RN-GAS-10 el ACPM no se registra como gasto');
  perform pg_temp.ok(pg_temp.falla_gasto(pg_temp.gasto(jsonb_build_object('fecha_servicio', hoy + 1))) = 'gasto_fecha_futura'
    and pg_temp.falla_gasto(pg_temp.gasto(jsonb_build_object('fecha_caja', hoy + 1))) = 'gasto_fecha_futura', 'No se registran gastos ni pagos futuros');
  g2 := public.guardar_gasto(pg_temp.gasto(jsonb_build_object('categoria_id', otra, 'valor', 500, 'fecha_servicio', '2026-02-01')));
  update public.categoria_gasto set activo = false where id = otra;
  perform pg_temp.ok(pg_temp.falla_gasto(pg_temp.gasto(jsonb_build_object('categoria_id', otra))) = 'gasto_categoria_inactiva', 'No se usa una categoría inactiva en un gasto nuevo');
  perform public.guardar_gasto(pg_temp.gasto(jsonb_build_object('id', g2, 'categoria_id', otra, 'valor', 600, 'fecha_servicio', '2026-02-01')));
  perform pg_temp.ok((select valor from public.gasto where id = g2) = 600, 'Un gasto viejo conserva su categoría inactiva al corregirlo');

  -- RN-GAS-13: posible repetido
  perform pg_temp.ok((select count(*) from public.gastos_parecidos(org, bus, 80000, '2026-03-13')) = 1
    and (select count(*) from public.gastos_parecidos(org, bus, 80000, '2026-03-14')) = 0, 'RN-GAS-13 avisa si hay otro igual a 3 días o menos');
  perform pg_temp.ok((select origen from public.gastos_parecidos(org, bus, 30000, '2026-03-11')) = 'recibo', 'RN-GAS-13 también compara con lo que trae el recibo');
  perform pg_temp.ok((select count(*) from public.gastos_parecidos(org, bus2, 80000, '2026-03-10')) = 0
    and (select count(*) from public.gastos_parecidos(org, bus, 40000, '2026-03-10')) = 0
    and (select count(*) from public.gastos_parecidos(org, bus, 80000, '2026-03-10', g1)) = 0, 'RN-GAS-13 no compara con otro bus, con el ACPM ni consigo mismo');

  -- Anular
  perform pg_temp.ok(pg_temp.falla(format('select public.anular_gasto(%L, %L)', g1, '')) = 'registro_motivo_requerido', 'RN-DAT-08 anular un gasto exige motivo');
  perform public.anular_gasto(g1, 'Repetido');
  perform pg_temp.ok(pg_temp.total('total', null, bus) = 146000 and exists (select 1 from public.gasto where id = g1 and anulado_motivo = 'Repetido'),
    'RN-DAT-08 un gasto anulado no suma, pero se conserva');
  perform pg_temp.ok(pg_temp.falla_gasto(pg_temp.gasto(jsonb_build_object('id', g1))) = 'gasto_anulado'
    and pg_temp.falla(format('select public.anular_gasto(%L, %L)', g1, 'x')) = 'gasto_anulado', 'Un gasto anulado no se edita ni se anula otra vez');
  perform public.anular_registro_diario(reg, 'prueba');
  perform pg_temp.ok(pg_temp.total('total', null, bus) = 8000 and pg_temp.total('reposicion', null, bus) = 0, 'Al anular un recibo, sus gastos dejan de contar');

  perform pg_temp.ok(pg_temp.falla('update public.gasto set valor = 1') = '42501' and pg_temp.falla('delete from public.gasto') = '42501', 'Los gastos no se escriben directamente');
  select count(*) into n from public.auditoria where tabla in ('gasto', 'proveedor', 'categoria_gasto') and usuario_id = 'a5000000-0000-0000-0000-000000000001';
  perform pg_temp.ok(n >= 12, 'RN-DAT-09 gastos, proveedores y categorías quedan en la auditoría');
  reset role;
end $$;

-- ---------------------------------------------------------------- 2. Aislamiento y roles

do $$
declare
  org uuid := 'aa500000-0000-0000-0000-000000000001'; orgb uuid := 'bb500000-0000-0000-0000-000000000001';
  cat uuid := pg_temp.cat('mantenimiento'); catb uuid; prov uuid; g uuid; n int; quien uuid;
begin
  select id into prov from public.proveedor where nombre = 'Taller Ficticio';
  select id into g from public.gasto where anulado_en is null and organizacion_id = org limit 1;
  select id into catb from public.categoria_gasto where organizacion_id = orgb and codigo = 'otros';

  foreach quien in array array['b5000000-0000-0000-0000-000000000001', 'c5000000-0000-0000-0000-000000000001']::uuid[] loop
    perform pg_temp.entrar(quien);
    set local role authenticated;
    select (select count(*) from public.gasto) + (select count(*) from public.proveedor)
         + (select count(*) from public.categoria_gasto where organizacion_id = org) + (select count(*) from public.gasto_detalle)
         + (select coalesce(sum(m.valor), 0) from public.gastos_mes(org, '2026-03-01') m)
         + (select count(*) from public.gastos_parecidos(org, 'a5100000-0000-0000-0000-000000000001', 7000, '2026-03-10')) into n;
    perform pg_temp.ok(n = 0, format('RN-ACC-02 %s no ve gastos ni proveedores de A', left(quien::text, 2)));
    perform pg_temp.ok(pg_temp.falla_gasto(pg_temp.gasto(jsonb_build_object('categoria_id', cat))) = '42501'
      and pg_temp.falla(format('select public.anular_gasto(%L, %L)', g, 'x')) = '42501'
      and pg_temp.falla(format('insert into public.proveedor (organizacion_id, nombre) values (%L, %L)', org, 'Z')) = '42501'
      and pg_temp.falla(format('insert into public.categoria_gasto (organizacion_id, nombre) values (%L, %L)', org, 'Z')) = '42501',
      format('%s no escribe gastos en A', left(quien::text, 2)));
    reset role;
  end loop;

  -- B, en su propia organización, no mezcla datos de A.
  perform pg_temp.entrar('b5000000-0000-0000-0000-000000000001');
  set local role authenticated;
  perform pg_temp.ok(pg_temp.falla_gasto(pg_temp.gasto(jsonb_build_object('organizacion_id', orgb, 'categoria_id', catb))) = 'gasto_vehiculo_fk', 'RN-DAT-07 B no usa un bus de A');
  perform pg_temp.ok(pg_temp.falla_gasto(pg_temp.gasto(jsonb_build_object('organizacion_id', orgb, 'vehiculo_id', null, 'categoria_id', cat))) = 'gasto_categoria_fk', 'RN-DAT-07 B no usa una categoría de A');
  perform pg_temp.ok(pg_temp.falla_gasto(pg_temp.gasto(jsonb_build_object('organizacion_id', orgb, 'vehiculo_id', null, 'categoria_id', catb, 'proveedor_id', prov))) = 'gasto_proveedor_fk', 'RN-DAT-07 B no usa un proveedor de A');
  perform pg_temp.ok(pg_temp.falla_gasto(pg_temp.gasto(jsonb_build_object('organizacion_id', orgb, 'id', g, 'vehiculo_id', null, 'categoria_id', catb))) = '42501', 'B no corrige un gasto de A diciendo que es suyo');
  reset role;

  set local role anon;
  perform pg_temp.ok(pg_temp.falla('select * from public.gasto') = '42501' and pg_temp.falla('select * from public.proveedor') = '42501'
    and pg_temp.falla('select * from public.categoria_gasto') = '42501' and pg_temp.falla('select * from public.gasto_detalle') = '42501', 'RN-ACC-04 anon no lee los gastos');
  perform pg_temp.ok(pg_temp.falla($q$select public.guardar_gasto('{}')$q$) = '42501'
    and pg_temp.falla(format('select public.gastos_mes(%L, %L)', org, '2026-03-01')) = '42501', 'RN-ACC-04 anon no llama a las funciones');
  reset role;
end $$;

do $$ begin raise notice '=== TODAS LAS PRUEBAS PASARON ==='; end $$;

rollback;
