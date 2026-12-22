-- supabase/tests/facturas.sql
-- Pruebas del módulo 3, etapa B: facturas, pagos y abonos.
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
  select id from public.categoria_gasto where codigo = p_codigo and organizacion_id = 'aa600000-0000-0000-0000-000000000001';
$$;

create or replace function pg_temp.f(p_id uuid)
returns public.factura_detalle language sql stable as $$ select * from public.factura_detalle where id = p_id; $$;

-- Factura del proveedor 1 con un gasto nuevo por valor, del bus 1.
create or replace function pg_temp.factura(p_valor bigint, p_cambios jsonb default '{}')
returns jsonb language sql stable as $$
  select jsonb_build_object('organizacion_id', 'aa600000-0000-0000-0000-000000000001',
    'proveedor_id', 'a6200000-0000-0000-0000-000000000001', 'fecha_emision', '2026-03-10',
    'gastos_nuevos', jsonb_build_array(jsonb_build_object('vehiculo_id', 'a6100000-0000-0000-0000-000000000001',
      'categoria_id', pg_temp.cat('mantenimiento'), 'valor', p_valor))) || p_cambios;
$$;
create or replace function pg_temp.falla_factura(p jsonb)
returns text language sql as $$ select pg_temp.falla(format('select public.guardar_factura(%L::jsonb)', p)); $$;

create or replace function pg_temp.pago(p_factura uuid, p_valor bigint, p_fecha date default '2026-04-05')
returns jsonb language sql immutable as $$
  select jsonb_build_object('fecha_caja', p_fecha, 'aplicaciones', jsonb_build_array(jsonb_build_object('factura_id', p_factura, 'valor', p_valor)));
$$;
create or replace function pg_temp.falla_pago(p jsonb)
returns text language sql as $$ select pg_temp.falla(format('select public.registrar_pago(%L::jsonb)', p)); $$;

create or replace function pg_temp.total(p_tipo text, p_vehiculo uuid default null)
returns bigint language sql stable as $$
  select sum(m.valor)::bigint from public.gastos_mes('aa600000-0000-0000-0000-000000000001', '2026-03-01', p_vehiculo) m where m.tipo = p_tipo;
$$;

insert into auth.users (id, email) values
  ('a6000000-0000-0000-0000-000000000001', 'prop.a6@prueba.local'),
  ('b6000000-0000-0000-0000-000000000001', 'prop.b6@prueba.local'),
  ('c6000000-0000-0000-0000-000000000001', 'cond.a6@prueba.local');
insert into public.organizacion (id, nombre) values
  ('aa600000-0000-0000-0000-000000000001', 'Org A6'),
  ('bb600000-0000-0000-0000-000000000001', 'Org B6');
insert into public.membresia (organizacion_id, usuario_id, rol) values
  ('aa600000-0000-0000-0000-000000000001', 'a6000000-0000-0000-0000-000000000001', 'propietario'),
  ('aa600000-0000-0000-0000-000000000001', 'c6000000-0000-0000-0000-000000000001', 'conductor'),
  ('bb600000-0000-0000-0000-000000000001', 'b6000000-0000-0000-0000-000000000001', 'propietario');
insert into public.vehiculo (id, organizacion_id, placa) values
  ('a6100000-0000-0000-0000-000000000001', 'aa600000-0000-0000-0000-000000000001', 'AAA661'),
  ('a6100000-0000-0000-0000-000000000002', 'aa600000-0000-0000-0000-000000000001', 'AAA662');
insert into public.proveedor (id, organizacion_id, nombre) values
  ('a6200000-0000-0000-0000-000000000001', 'aa600000-0000-0000-0000-000000000001', 'Taller Uno'),
  ('a6200000-0000-0000-0000-000000000002', 'aa600000-0000-0000-0000-000000000001', 'Taller Dos'),
  ('b6200000-0000-0000-0000-000000000001', 'bb600000-0000-0000-0000-000000000001', 'Taller B');
insert into public.conductor (id, organizacion_id, usuario_id, nombre, cedula) values
  ('ca600000-0000-0000-0000-000000000001', 'aa600000-0000-0000-0000-000000000001', 'c6000000-0000-0000-0000-000000000001', 'Conductor Ficticio', '9601');

-- ---------------------------------------------------------------- 1. Facturas, abonos y enlaces

do $$
declare
  org uuid := 'aa600000-0000-0000-0000-000000000001';
  bus uuid := 'a6100000-0000-0000-0000-000000000001';
  bus2 uuid := 'a6100000-0000-0000-0000-000000000002';
  prov uuid := 'a6200000-0000-0000-0000-000000000001';
  prov2 uuid := 'a6200000-0000-0000-0000-000000000002';
  hoy date := public.hoy('aa600000-0000-0000-0000-000000000001');
  f1 uuid; f2 uuid; f3 uuid; f4 uuid; p1 uuid; p2 uuid; g uuid; g2 uuid; reg uuid; linea uuid; repo uuid; n int; rec jsonb;
begin
  perform pg_temp.entrar('a6000000-0000-0000-0000-000000000001');
  set local role authenticated;

  -- El ejemplo del plan: repuesto de 200.000; 50.000 salieron del recibo del día y el resto se debe.
  rec := jsonb_build_object('vehiculo_id', bus, 'fecha_servicio', '2026-03-10', 'estado_dia', 'trabajo',
    'conductor_id', 'ca600000-0000-0000-0000-000000000001', 'pasajeros', 1, 'viajes', 1, 'total_recibo', 100000, 'neto_recibo', 60000,
    'sin_tanqueo', true,
    'lineas', (select jsonb_agg(jsonb_build_object('concepto_id', c.id, 'sentido', c.sentido, 'valor', x.v))
               from (values ('repuestos', 50000), ('reposicion', 10000)) x(k, v) join public.concepto c on c.codigo = x.k));
  reg := public.guardar_registro_diario(rec);
  select id into linea from public.registro_diario_linea where registro_id = reg and sentido = 'descuento';
  select id into repo from public.registro_diario_linea where registro_id = reg and sentido = 'adicion';

  f1 := public.guardar_factura(pg_temp.factura(150000, '{"numero": " FV-1 "}'));
  perform public.enlazar_a_factura(f1, '{}', array[linea]);
  perform pg_temp.ok((pg_temp.f(f1)).total = 200000 and (pg_temp.f(f1)).pagado = 50000 and (pg_temp.f(f1)).saldo = 150000
    and (pg_temp.f(f1)).estado = 'abonada', 'RN-FAC-02 la factura suma sus gastos y lo del recibo ya cuenta como pagado');
  perform pg_temp.ok(pg_temp.total('total', bus) = 200000, 'RN-GAS-02 un repuesto en el recibo y en la factura se cuenta una sola vez');
  p1 := public.registrar_pago(pg_temp.pago(f1, 100000));
  perform pg_temp.ok((pg_temp.f(f1)).saldo = 50000 and pg_temp.total('pendiente', bus) = 50000, 'RN-FAC-02 un abono baja el saldo y lo que debe el bus');
  perform public.registrar_pago(pg_temp.pago(f1, 50000));
  perform pg_temp.ok((pg_temp.f(f1)).saldo = 0 and (pg_temp.f(f1)).estado = 'pagada' and pg_temp.total('total', bus) = 200000
    and pg_temp.total('pendiente', bus) = 0, 'Pagada en dos abonos queda en cero y con un solo gasto');

  -- RN-FAC-05
  perform pg_temp.ok(pg_temp.falla_pago(pg_temp.pago(f1, 1)) = 'abonos_superan_factura', 'RN-FAC-05 no se abona más que el saldo');
  select id into g from public.gasto where factura_id = f1;
  perform pg_temp.ok(pg_temp.falla(format('select public.guardar_gasto(%L::jsonb)', jsonb_build_object('id', g, 'organizacion_id', org, 'vehiculo_id', bus,
    'categoria_id', pg_temp.cat('mantenimiento'), 'proveedor_id', prov, 'valor', 149999, 'fecha_servicio', '2026-03-10'))) = 'abonos_superan_factura',
    'RN-FAC-05 bajar el valor de un gasto no puede dejar abonos de más');
  perform pg_temp.ok(pg_temp.falla(format('select public.guardar_gasto(%L::jsonb)', jsonb_build_object('id', g, 'organizacion_id', org, 'vehiculo_id', bus,
    'categoria_id', pg_temp.cat('mantenimiento'), 'proveedor_id', prov, 'valor', 150000, 'fecha_servicio', '2026-03-10', 'fecha_caja', '2026-03-10'))) = 'abonos_superan_factura',
    'RN-FAC-05 un gasto ya abonado no se marca además como pagado');

  -- RN-FAC-06
  perform pg_temp.ok(pg_temp.falla(format('select public.anular_gasto(%L, %L)', g, 'x')) = 'factura_con_abonos', 'RN-FAC-06 no se anula un gasto de una factura con abonos');
  perform pg_temp.ok(pg_temp.falla(format('select public.anular_registro_diario(%L, %L)', reg, 'x')) = 'factura_con_abonos', 'RN-FAC-06 no se anula el recibo si su línea está en una factura con abonos');
  perform pg_temp.ok(pg_temp.falla(format('select public.guardar_registro_diario(%L::jsonb)', rec || jsonb_build_object('id', reg, 'lineas', '[]'::jsonb))) = 'factura_con_abonos', 'RN-FAC-06 tampoco se borra esa línea al corregir el recibo');
  perform pg_temp.ok(pg_temp.falla(format('select public.quitar_de_factura(%L, %L, %L)', f1, 'recibo', linea)) = 'factura_con_abonos'
    and pg_temp.falla(format('select public.quitar_de_factura(%L, %L, %L)', f1, 'gasto', g)) = 'factura_con_abonos', 'RN-FAC-06 con abonos no se saca nada de la factura');
  perform pg_temp.ok(pg_temp.falla(format('select public.anular_factura(%L, %L, true)', f1, 'x')) = 'factura_con_abonos', 'RN-FAC-06 no se anula una factura con abonos');
  perform pg_temp.ok(pg_temp.falla_factura(jsonb_build_object('id', f1, 'proveedor_id', prov2, 'fecha_emision', '2026-03-10')) = 'factura_con_abonos', 'Con abonos no se cambia el proveedor');

  -- RN-FAC-07
  perform pg_temp.ok(pg_temp.falla_factura(pg_temp.factura(1, '{"numero": "fv-1"}')) = 'factura_numero_unico', 'RN-FAC-07 no se repite el número con el mismo proveedor');
  f2 := public.guardar_factura(pg_temp.factura(1000, jsonb_build_object('numero', 'FV-1', 'proveedor_id', prov2)));
  perform pg_temp.ok((pg_temp.f(f2)).estado = 'pendiente', 'Otro proveedor sí puede usar ese número');
  perform public.guardar_factura(jsonb_build_object('id', f2, 'proveedor_id', prov, 'numero', 'FV-2', 'fecha_emision', '2026-03-10', 'fecha_vencimiento', '2026-03-20'));
  perform pg_temp.ok((select proveedor_id = prov from public.gasto where factura_id = f2), 'Al corregir el proveedor de la factura se corrige en sus gastos');
  perform pg_temp.ok((pg_temp.f(f2)).estado = 'vencida' and (select vencido = 1000 and en_facturas = 1000 from public.resumen_deudas(org)), 'Una factura con saldo y fecha pasada está vencida');

  -- RN-FAC-03 y RN-FAC-04: un pago para dos facturas, de dos buses
  f3 := public.guardar_factura(pg_temp.factura(3000) || jsonb_build_object('gastos_nuevos', jsonb_build_array(
    jsonb_build_object('vehiculo_id', bus, 'categoria_id', pg_temp.cat('mantenimiento'), 'valor', 2000),
    jsonb_build_object('vehiculo_id', bus2, 'categoria_id', pg_temp.cat('otros'), 'valor', 3000))));
  p2 := public.registrar_pago(jsonb_build_object('fecha_caja', '2026-04-05', 'aplicaciones', jsonb_build_array(
    jsonb_build_object('factura_id', f2, 'valor', 1000), jsonb_build_object('factura_id', f3, 'valor', 2500))));
  perform pg_temp.ok((pg_temp.f(f2)).estado = 'pagada' and (pg_temp.f(f3)).saldo = 2500, 'RN-FAC-03 un pago puede cubrir varias facturas');
  perform pg_temp.ok(pg_temp.total('pendiente', bus) + pg_temp.total('pendiente', bus2) = 2500 and pg_temp.total('pendiente') = 2500, 'Lo que deben los buses suma el saldo de la factura');
  perform pg_temp.ok((select total_pago = 3500 and facturas = 2 from public.pago_detalle where factura_id = f2), 'El detalle dice que el pago cubrió otra factura');
  perform pg_temp.ok(pg_temp.falla(format('select public.anular_pago(%L, %L)', p2, ' ')) = 'registro_motivo_requerido', 'Anular un pago exige motivo');
  perform public.anular_pago(p2, 'No se hizo');
  perform pg_temp.ok((pg_temp.f(f2)).saldo = 1000 and (pg_temp.f(f3)).saldo = 5000 and (select count(*) from public.pago_detalle where pago_id = p2) = 2,
    'RN-FAC-04 anular un pago devuelve el saldo a todas sus facturas y conserva el registro');
  perform pg_temp.ok(pg_temp.falla(format('select public.anular_pago(%L, %L)', p2, 'x')) = 'pago_anulado', 'Un pago no se anula dos veces');

  -- Pagos inválidos
  f4 := public.guardar_factura(pg_temp.factura(4000, jsonb_build_object('proveedor_id', prov2)));
  perform pg_temp.ok(pg_temp.falla_pago(jsonb_build_object('fecha_caja', '2026-04-05', 'aplicaciones', jsonb_build_array(
    jsonb_build_object('factura_id', f3, 'valor', 1), jsonb_build_object('factura_id', f4, 'valor', 1)))) = 'pago_un_proveedor', 'Un pago es para un solo proveedor');
  perform pg_temp.ok(pg_temp.falla_pago('{"fecha_caja": "2026-04-05"}') = 'pago_sin_facturas' and pg_temp.falla_pago(pg_temp.pago(f3, 0)) = 'aplicacion_valor_positivo'
    and pg_temp.falla_pago(pg_temp.pago(f3, 1, hoy + 1)) = 'pago_fecha_futura', 'Un pago lleva factura, valor positivo y fecha que no sea futura');

  -- Enlazar lo que ya existe
  g := public.guardar_gasto(jsonb_build_object('organizacion_id', org, 'categoria_id', pg_temp.cat('otros'), 'valor', 700, 'fecha_servicio', '2026-03-12', 'fecha_caja', '2026-03-12'));
  perform public.enlazar_a_factura(f3, array[g]);
  perform pg_temp.ok((pg_temp.f(f3)).total = 5700 and (pg_temp.f(f3)).pagado = 700 and (select proveedor_id = prov from public.gasto where id = g), 'Un gasto ya pagado entra a la factura como pagado');
  g2 := public.guardar_gasto(jsonb_build_object('organizacion_id', org, 'categoria_id', pg_temp.cat('otros'), 'valor', 5, 'fecha_servicio', '2026-03-12', 'proveedor_id', prov2));
  perform pg_temp.ok(pg_temp.falla(format('select public.enlazar_a_factura(%L, array[%L]::uuid[])', f3, g2)) = 'factura_gasto_no_disponible'
    and pg_temp.falla(format('select public.enlazar_a_factura(%L, array[%L]::uuid[])', f4, g)) = 'factura_gasto_no_disponible'
    and pg_temp.falla(format('select public.enlazar_a_factura(%L, %L, array[%L]::uuid[])', f3, '{}', linea)) = 'factura_gasto_no_disponible',
    'No se enlaza un gasto de otro proveedor ni algo que ya está en una factura');
  perform pg_temp.ok(pg_temp.falla(format('select public.enlazar_a_factura(%L, %L, array[%L]::uuid[])', f3, '{}', repo)) = 'factura_gasto_no_disponible', 'Una reposición no se enlaza: no es un gasto');
  perform pg_temp.ok((select sin_factura = 5 and total = en_facturas + 5 from public.resumen_deudas(org)), 'Lo que se debe sin factura se muestra aparte');
  perform public.quitar_de_factura(f3, 'gasto', g);
  perform pg_temp.ok((pg_temp.f(f3)).total = 5000 and exists (select 1 from public.gasto where id = g and factura_id is null and anulado_en is null), 'Sacar un gasto de la factura no lo borra');
  perform pg_temp.ok(pg_temp.falla(format('select public.guardar_gasto(%L::jsonb)', jsonb_build_object('id', (select id from public.gasto where factura_id = f4), 'organizacion_id', org,
    'categoria_id', pg_temp.cat('otros'), 'proveedor_id', prov, 'valor', 4000, 'fecha_servicio', '2026-03-10'))) = 'gasto_factura_fk', 'Un gasto no cambia a un proveedor distinto al de su factura');

  -- Crear: reglas del gasto y todo o nada
  perform pg_temp.ok(pg_temp.falla_factura(pg_temp.factura(1, jsonb_build_object('fecha_emision', hoy + 1))) = 'factura_fecha_futura'
    and pg_temp.falla_factura(pg_temp.factura(1, '{"fecha_vencimiento": "2026-03-09"}')) = 'factura_vencimiento_valido', 'Las fechas de la factura son coherentes');
  perform pg_temp.ok(pg_temp.falla_factura(pg_temp.factura(0, '{"numero": "X", "proveedor_nuevo": "Fantasma"}')) = 'gasto_valor_positivo'
    and not exists (select 1 from public.proveedor where nombre = 'Fantasma') and not exists (select 1 from public.factura where numero = 'X'), 'Si un gasto falla, no queda la factura a medias');
  g2 := public.guardar_factura(pg_temp.factura(1, '{"gastos_nuevos": []}'));
  perform pg_temp.ok((pg_temp.f(g2)).estado = 'sin_gastos', 'Una factura puede empezar sin gastos, para enlazarlos después');

  -- Anular
  perform pg_temp.ok(pg_temp.falla(format('select public.anular_factura(%L, %L, null)', f3, 'x')) = 'factura_decidir_gastos'
    and pg_temp.falla(format('select public.anular_factura(%L, %L, true)', f3, '')) = 'registro_motivo_requerido', 'Al anular una factura se da el motivo y se decide qué pasa con sus gastos');
  perform public.anular_factura(f3, 'Repetida', true);
  perform pg_temp.ok(pg_temp.total('total', bus2) = 0 and (select count(*) from public.gasto where factura_id = f3 and anulado_motivo = 'Repetida') = 2, 'Anular con sus gastos los saca del total y conserva el registro');
  perform public.anular_factura(f4, 'Mal hecha', false);
  perform pg_temp.ok((select count(*) from public.gasto where valor = 4000 and factura_id is null and anulado_en is null) = 1, 'Anular sin sus gastos los deja como estaban, sin factura');
  perform pg_temp.ok(pg_temp.falla_pago(pg_temp.pago(f3, 1)) = 'factura_anulada' and pg_temp.falla_factura(jsonb_build_object('id', f3)) = 'factura_anulada', 'Una factura anulada no se paga ni se corrige');
  perform public.anular_pago(p1, 'x');
  perform public.anular_pago((select pago_id from public.pago_detalle where factura_id = f1 and anulado_en is null), 'x');
  perform public.anular_registro_diario(reg, 'x');
  perform pg_temp.ok((pg_temp.f(f1)).total = 150000 and (pg_temp.f(f1)).saldo = 150000, 'Sin abonos, el recibo sí se anula y su línea deja de contar en la factura');

  perform pg_temp.ok(pg_temp.falla('update public.factura set detalle = null') = '42501' and pg_temp.falla('delete from public.pago') = '42501'
    and pg_temp.falla('update public.aplicacion_pago set valor = 1') = '42501' and pg_temp.falla('update public.registro_diario_linea set factura_id = null') = '42501'
    and pg_temp.falla(format('select public.verificar_factura(%L, false)', f1)) = '42501', 'Facturas y pagos no se escriben directamente');
  select count(distinct tabla) into n from public.auditoria where tabla in ('factura', 'pago', 'aplicacion_pago') and usuario_id = 'a6000000-0000-0000-0000-000000000001';
  perform pg_temp.ok(n = 3, 'RN-DAT-09 facturas y pagos quedan en la auditoría');
  reset role;
end $$;

-- ---------------------------------------------------------------- 2. Aislamiento y roles

do $$
declare
  org uuid := 'aa600000-0000-0000-0000-000000000001'; orgb uuid := 'bb600000-0000-0000-0000-000000000001';
  fa uuid; pa uuid; ga uuid; fb uuid; suelto uuid; n int; quien uuid;
begin
  select id, (select id from public.gasto where factura_id = f.id limit 1) into fa, ga from public.factura f where numero = 'FV-1' and anulado_en is null;
  perform pg_temp.entrar('a6000000-0000-0000-0000-000000000001');
  pa := public.registrar_pago(pg_temp.pago(fa, 10));
  suelto := public.guardar_gasto(jsonb_build_object('organizacion_id', org, 'categoria_id', pg_temp.cat('otros'), 'valor', 1, 'fecha_servicio', '2026-03-10', 'fecha_caja', '2026-03-10'));

  foreach quien in array array['b6000000-0000-0000-0000-000000000001', 'c6000000-0000-0000-0000-000000000001']::uuid[] loop
    perform pg_temp.entrar(quien);
    set local role authenticated;
    select (select count(*) from public.factura) + (select count(*) from public.pago) + (select count(*) from public.aplicacion_pago)
         + (select count(*) from public.factura_detalle) + (select count(*) from public.pago_detalle)
         + public.abonado_factura(fa) + (select total from public.resumen_deudas(org)) into n;
    perform pg_temp.ok(n = 0, format('RN-ACC-02 %s no ve facturas ni pagos de A', left(quien::text, 2)));
    perform pg_temp.ok(pg_temp.falla_factura(jsonb_build_object('organizacion_id', org, 'proveedor_id', 'a6200000-0000-0000-0000-000000000001', 'fecha_emision', '2026-03-10')) = '42501'
      and pg_temp.falla_factura(jsonb_build_object('id', fa, 'organizacion_id', orgb, 'fecha_emision', '2026-03-10')) = '42501'
      and pg_temp.falla_pago(pg_temp.pago(fa, 1)) = '42501'
      and pg_temp.falla(format('select public.anular_pago(%L, %L)', pa, 'x')) = '42501'
      and pg_temp.falla(format('select public.anular_factura(%L, %L, true)', fa, 'x')) = '42501'
      and pg_temp.falla(format('select public.enlazar_a_factura(%L)', fa)) = '42501'
      and pg_temp.falla(format('select public.quitar_de_factura(%L, %L, %L)', fa, 'gasto', ga)) = '42501',
      format('%s no escribe facturas ni pagos en A', left(quien::text, 2)));
    reset role;
  end loop;

  perform pg_temp.entrar('b6000000-0000-0000-0000-000000000001');
  set local role authenticated;
  perform pg_temp.ok(pg_temp.falla_factura(jsonb_build_object('organizacion_id', orgb, 'proveedor_id', 'a6200000-0000-0000-0000-000000000001', 'fecha_emision', '2026-03-10')) = 'factura_proveedor_fk', 'RN-DAT-07 B no usa un proveedor de A');
  fb := public.guardar_factura(jsonb_build_object('organizacion_id', orgb, 'proveedor_id', 'b6200000-0000-0000-0000-000000000001', 'fecha_emision', '2026-03-10'));
  perform pg_temp.ok(pg_temp.falla(format('select public.enlazar_a_factura(%L, array[%L]::uuid[])', fb, suelto)) = 'factura_gasto_no_disponible', 'RN-DAT-07 B no enlaza un gasto de A');
  reset role;

  set local role anon;
  perform pg_temp.ok(pg_temp.falla('select * from public.factura') = '42501' and pg_temp.falla('select * from public.pago') = '42501'
    and pg_temp.falla('select * from public.aplicacion_pago') = '42501' and pg_temp.falla('select * from public.factura_detalle') = '42501'
    and pg_temp.falla('select * from public.pago_detalle') = '42501', 'RN-ACC-04 anon no lee facturas ni pagos');
  perform pg_temp.ok(pg_temp.falla_factura('{}') = '42501' and pg_temp.falla_pago('{}') = '42501'
    and pg_temp.falla(format('select * from public.resumen_deudas(%L)', org)) = '42501', 'RN-ACC-04 anon no llama a las funciones');
  reset role;
end $$;

do $$ begin raise notice '=== TODAS LAS PRUEBAS PASARON ==='; end $$;

rollback;
