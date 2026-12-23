-- supabase/tests/pendientes.sql
-- Pruebas del módulo 4, etapa B: todo lo pendiente en un solo lugar.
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

create or replace function pg_temp.p(p_clase text, p_asunto text)
returns public.pendiente language sql stable as $$ select * from public.pendiente where clase = p_clase and asunto = p_asunto; $$;
create or replace function pg_temp.cat(p_codigo text)
returns uuid language sql stable as $$ select id from public.categoria_gasto where codigo = p_codigo and organizacion_id = 'aa000000-0000-0000-0000-00000000000a'; $$;
create or replace function pg_temp.factura(p_numero text, p_vence date)
returns uuid language sql as $$
  select public.guardar_factura(jsonb_build_object('organizacion_id', 'aa000000-0000-0000-0000-00000000000a', 'numero', p_numero,
    'proveedor_id', 'a0200000-0000-0000-0000-00000000000a', 'fecha_emision', '2026-01-10', 'fecha_vencimiento', p_vence,
    'gastos_nuevos', jsonb_build_array(jsonb_build_object('vehiculo_id', 'a0100000-0000-0000-0000-00000000000a', 'categoria_id', pg_temp.cat('mantenimiento'), 'valor', 1000))));
$$;
create or replace function pg_temp.serv(p_tipo text, p_cambios jsonb)
returns uuid language sql as $$
  select public.guardar_servicio(jsonb_build_object('vehiculo_id', 'a0100000-0000-0000-0000-00000000000a', 'fecha_servicio', '2026-01-10',
    'proveedor_id', 'a0200000-0000-0000-0000-00000000000a',
    'tipo_id', (select id from public.tipo_mantenimiento where nombre = p_tipo and organizacion_id = 'aa000000-0000-0000-0000-00000000000a')) || p_cambios);
$$;

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000000a', 'prop.a10@prueba.local'),
  ('b0000000-0000-0000-0000-00000000000a', 'prop.b10@prueba.local'),
  ('c0000000-0000-0000-0000-00000000000a', 'cond.a10@prueba.local');
insert into public.organizacion (id, nombre) values
  ('aa000000-0000-0000-0000-00000000000a', 'Org A10'),
  ('bb000000-0000-0000-0000-00000000000a', 'Org B10');
insert into public.membresia (organizacion_id, usuario_id, rol) values
  ('aa000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-00000000000a', 'propietario'),
  ('aa000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a', 'conductor'),
  ('bb000000-0000-0000-0000-00000000000a', 'b0000000-0000-0000-0000-00000000000a', 'propietario');
insert into public.vehiculo (id, organizacion_id, placa) values
  ('a0100000-0000-0000-0000-00000000000a', 'aa000000-0000-0000-0000-00000000000a', 'AAA010');
insert into public.proveedor (id, organizacion_id, nombre) values
  ('a0200000-0000-0000-0000-00000000000a', 'aa000000-0000-0000-0000-00000000000a', 'Proveedor Ficticio');

do $$
declare
  org uuid := 'aa000000-0000-0000-0000-00000000000a';
  bus uuid := 'a0100000-0000-0000-0000-00000000000a';
  hoy date := public.hoy('aa000000-0000-0000-0000-00000000000a');
  mes date := public.mes_de(public.hoy('aa000000-0000-0000-0000-00000000000a'));
  soat uuid; f1 uuid; f2 uuid; fijo uuid; r public.pendiente; quien uuid;
begin
  perform pg_temp.entrar('a0000000-0000-0000-0000-00000000000a');
  set local role authenticated;

  -- Documentos
  perform pg_temp.ok((select count(*) = 5 and bool_and(clase = 'documento' and situacion = 'falta') from public.pendiente), 'Lo obligatorio sin registrar es un pendiente');
  update public.tipo_documento set obligatorio = false where nombre <> 'SOAT';
  select id into soat from public.tipo_documento where nombre = 'SOAT';
  perform public.guardar_documento(jsonb_build_object('organizacion_id', org, 'tipo_id', soat, 'vehiculo_id', bus, 'vence', hoy - 2));
  r := pg_temp.p('documento', 'SOAT');
  perform pg_temp.ok(r.situacion = 'vencido' and r.dias_restantes = -2 and r.titular = 'AAA010' and r.referencia_id = soat, 'Un documento vencido');
  perform public.guardar_documento(jsonb_build_object('organizacion_id', org, 'tipo_id', soat, 'vehiculo_id', bus, 'vence', hoy + 10));
  perform pg_temp.ok((pg_temp.p('documento', 'SOAT')).situacion = 'proximo', 'Un documento por vencer');
  perform public.guardar_documento(jsonb_build_object('organizacion_id', org, 'tipo_id', soat, 'vehiculo_id', bus, 'vence', hoy + 365));
  perform pg_temp.ok((select count(*) from public.pendiente) = 0, 'Al renovar el documento sale de pendientes');

  -- Facturas
  perform pg_temp.factura('F8', hoy + 8);
  perform pg_temp.factura('SIN', null);
  perform pg_temp.ok((select count(*) from public.pendiente) = 0, 'Una factura a 8 días o sin vencimiento todavía no aparece');
  f1 := pg_temp.factura('F7', hoy + 7);
  f2 := pg_temp.factura('F0', hoy);
  perform pg_temp.factura('FV', hoy - 1);
  r := pg_temp.p('factura', 'F7');
  perform pg_temp.ok(r.situacion = 'proximo' and r.dias_restantes = 7 and r.valor = 1000 and r.titular = 'Proveedor Ficticio' and r.referencia_id = f1, 'Una factura a 7 días aparece con su saldo');
  perform pg_temp.ok((pg_temp.p('factura', 'F0')).situacion = 'proximo' and (pg_temp.p('factura', 'FV')).situacion = 'vencido', 'La factura vence al día siguiente de su fecha');
  perform public.registrar_pago(jsonb_build_object('fecha_caja', hoy, 'aplicaciones', jsonb_build_array(jsonb_build_object('factura_id', f2, 'valor', 400))));
  perform pg_temp.ok((pg_temp.p('factura', 'F0')).valor = 600, 'Una factura abonada aparece con lo que falta');
  perform public.registrar_pago(jsonb_build_object('fecha_caja', hoy, 'aplicaciones', jsonb_build_array(jsonb_build_object('factura_id', f2, 'valor', 600))));
  perform pg_temp.ok((pg_temp.p('factura', 'F0')).clase is null, 'Una factura pagada sale de pendientes');
  insert into public.parametro_operativo (organizacion_id, clave, valor, vigente_desde) values (org, 'dias_aviso_factura', 8, hoy);
  perform pg_temp.ok((pg_temp.p('factura', 'F8')).clase is not null, 'Los días de aviso de facturas se cambian en Configuración');

  -- Mantenimientos
  perform pg_temp.serv('Llantas', jsonb_build_object('proxima_fecha', hoy + 200));
  perform pg_temp.serv('Frenos', jsonb_build_object('proxima_fecha', hoy + 5));
  perform pg_temp.serv('Aceite y filtros', jsonb_build_object('proximo_km', 1000));
  perform pg_temp.ok((pg_temp.p('mantenimiento', 'Llantas')).clase is null and (pg_temp.p('mantenimiento', 'Frenos')).situacion = 'proximo'
    and (pg_temp.p('mantenimiento', 'Aceite y filtros')).situacion = 'falta', 'Mantenimientos: al día no aparece, cerca sí, y sin kilometraje falta');
  perform public.registrar_km(bus, hoy, 1200);
  r := pg_temp.p('mantenimiento', 'Aceite y filtros');
  perform pg_temp.ok(r.situacion = 'vencido' and r.km_restantes = -200, 'Un mantenimiento pasado de kilometraje está vencido');

  -- Gastos fijos
  fijo := public.guardar_gasto_fijo(jsonb_build_object('organizacion_id', org, 'nombre', 'Seguro', 'vehiculo_id', bus, 'categoria_id', pg_temp.cat('seguros'),
    'valor', 5000, 'dia', 1, 'desde', (mes - interval '1 month')::date));
  perform pg_temp.ok((select count(*) = 2 and bool_and(situacion = 'falta' and valor = 5000) from public.pendiente where clase = 'gasto_fijo'), 'Un gasto fijo sin confirmar aparece una vez por mes');
  perform public.confirmar_gasto_fijo(jsonb_build_object('gasto_fijo_id', fijo, 'mes', mes, 'valor', 5000, 'fecha_servicio', mes, 'fecha_caja', mes));
  perform pg_temp.ok((select count(*) from public.pendiente where clase = 'gasto_fijo') = 1, 'Al confirmarlo sale de pendientes');
  if hoy < (mes + interval '1 month' - interval '1 day')::date then
    perform public.guardar_gasto_fijo(jsonb_build_object('organizacion_id', org, 'nombre', 'Por venir', 'vehiculo_id', bus, 'categoria_id', pg_temp.cat('seguros'), 'valor', 1, 'dia', 31, 'desde', mes));
  end if;
  perform pg_temp.ok((pg_temp.p('gasto_fijo', 'Por venir')).clase is null, 'Un gasto fijo que aún no toca no aparece');

  perform pg_temp.ok((select count(*) = count(distinct clave) and count(distinct clase) = 3 and bool_and(urgencia = case situacion when 'vencido' then 1 when 'falta' then 2 when 'proximo' then 3 end) from public.pendiente),
    'Cada pendiente tiene clave única y lo vencido va primero');
  -- Deja un «falta» para que el aislamiento se pruebe con algo que no depende de la fecha.
  update public.tipo_documento set obligatorio = true where nombre = 'Tarjeta de operación';
  perform pg_temp.ok((pg_temp.p('documento', 'Tarjeta de operación')).situacion = 'falta', 'Volver obligatorio un documento lo muestra como falta');
  reset role;

  foreach quien in array array['b0000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000a']::uuid[] loop
    perform pg_temp.entrar(quien);
    set local role authenticated;
    perform pg_temp.ok((select count(*) from public.pendiente where organizacion_id = org) = 0, format('RN-ACC-02 %s no ve los pendientes de A', left(quien::text, 2)));
    reset role;
  end loop;
  set local role anon;
  perform pg_temp.ok(pg_temp.falla('select * from public.pendiente') = '42501', 'RN-ACC-04 anon no lee pendientes');
  reset role;
end $$;

do $$ begin raise notice '=== TODAS LAS PRUEBAS PASARON ==='; end $$;

rollback;
