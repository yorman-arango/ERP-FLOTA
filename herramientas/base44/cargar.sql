-- Carga de la copia de Base44 en el ERP. Lo llena preparar.mjs: el archivo que se corre queda en la carpeta de la copia.
-- Todo o nada: si algo falla, no queda nada a medias. No se puede correr dos veces.
-- Usa las mismas funciones que la app, con los permisos del propietario, para cumplir las mismas reglas.
do $carga$
declare
  d        jsonb := $datos$__DATOS__$datos$;
  v_org    uuid;
  v_dueno  uuid;
  buses    jsonb := '{}';
  provs    jsonb := '{}';
  gastos   jsonb := '{}';     -- referencia → gasto
  lineas   jsonb := '{}';     -- referencia → línea del recibo
  usadas   uuid[] := '{}';
  conc     jsonb;
  cats     jsonb;
  x        jsonb;
  y        jsonb;
  v        uuid;
  v_parte  uuid;
begin
  if (select count(*) from public.organizacion) <> 1 then
    raise exception 'Debe haber una sola organización, y hay %', (select count(*) from public.organizacion);
  end if;
  select o.id into v_org from public.organizacion o;
  select m.usuario_id into v_dueno from public.membresia m where m.organizacion_id = v_org and m.rol = 'propietario' order by m.usuario_id limit 1;
  if v_dueno is null then
    raise exception 'La organización no tiene propietario';
  end if;
  if exists (select 1 from public.registro_diario) or exists (select 1 from public.gasto)
     or exists (select 1 from public.factura) or exists (select 1 from public.tarjeta_integral) then
    raise exception 'El ERP ya tiene recibos, gastos, facturas o tarjetas: esta carga es solo para empezar de cero';
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v_dueno, 'role', 'authenticated')::text, true);
  set local role authenticated;

  for x in select * from jsonb_array_elements(d -> 'vehiculos') loop
    insert into public.vehiculo (organizacion_id, placa, movil, numero_ruta)
    values (v_org, public.normalizar_placa(x ->> 'placa'), x ->> 'movil', x ->> 'ruta')
    on conflict (organizacion_id, placa) do nothing;
    select t.id into v from public.vehiculo t where t.organizacion_id = v_org and t.placa = public.normalizar_placa(x ->> 'placa');
    buses := buses || jsonb_build_object(x ->> 'clave', v);
  end loop;

  for x in select * from jsonb_array_elements(d -> 'proveedores') loop
    select t.id into v from public.proveedor t where t.organizacion_id = v_org and lower(t.nombre) = lower(x ->> 'nombre');
    if v is null then
      insert into public.proveedor (organizacion_id, nombre, es_taller, telefono, contacto, direccion, trabajos, notas)
      values (v_org, x ->> 'nombre', (x ->> 'es_taller')::boolean, x ->> 'telefono', x ->> 'contacto', x ->> 'direccion', x ->> 'trabajos', x ->> 'notas')
      returning id into v;
    end if;
    provs := provs || jsonb_build_object(x ->> 'clave', v);
  end loop;

  select jsonb_object_agg(k.codigo, k.id) into conc from public.concepto k where k.organizacion_id = v_org and k.codigo is not null;
  select jsonb_object_agg(k.codigo, k.id) into cats from public.categoria_gasto k where k.organizacion_id = v_org and k.codigo is not null;

  for x in select * from jsonb_array_elements(d -> 'recibos') loop
    v := public.guardar_registro_diario(jsonb_build_object(
      'vehiculo_id', buses ->> (x ->> 'bus'), 'fecha_servicio', x ->> 'fecha', 'estado_dia', x ->> 'estado', 'origen', 'base44',
      'total_recibo', x -> 'total', 'pasajeros', x -> 'pasajeros', 'anticipo', x -> 'anticipo', 'fondo', x -> 'fondo',
      'lineas', (select coalesce(jsonb_agg(jsonb_build_object('concepto_id', conc ->> (l ->> 'concepto'), 'sentido', 'descuento',
                   'valor', l -> 'valor', 'detalle', l -> 'detalle')), '[]') from jsonb_array_elements(coalesce(x -> 'lineas', '[]')) l),
      'cargas', (select coalesce(jsonb_agg(t || '{"pagado_con": "producido"}'), '[]') from jsonb_array_elements(coalesce(x -> 'tanqueos', '[]')) t)));
    if x ->> 'estado' = 'trabajo' then
      perform public.aceptar_diferencia(v, 'Traído de Base44: allá no se anotaba el conductor, los viajes ni el neto');
    end if;
    -- Las partes que también son factura o servicio de taller.
    for y in select l from jsonb_array_elements(coalesce(x -> 'lineas', '[]')) l where l ->> 'ref' is not null loop
      select l.id into strict v_parte from public.registro_diario_linea l
      where l.registro_id = v and l.concepto_id = (conc ->> (y ->> 'concepto'))::uuid and l.valor = (y ->> 'valor')::bigint
        and l.detalle is not distinct from y ->> 'detalle' and l.id <> all (usadas) limit 1;
      usadas := usadas || v_parte;
      lineas := lineas || jsonb_build_object(y ->> 'ref', v_parte);
    end loop;
  end loop;

  -- Gastos de días sin ingresos: no hay recibo donde ponerlos.
  for x in select * from jsonb_array_elements(d -> 'gastos') loop
    v := public.guardar_gasto(jsonb_build_object(
      'organizacion_id', v_org, 'vehiculo_id', buses ->> (x ->> 'bus'), 'valor', x -> 'valor', 'fecha_servicio', x ->> 'fecha',
      'fecha_caja', coalesce(x ->> 'caja', x ->> 'fecha'), 'detalle', x ->> 'detalle',
      'categoria_id', (select k.categoria_id from public.concepto k where k.id = (conc ->> (x ->> 'concepto'))::uuid)));
    if x ->> 'ref' is not null then
      gastos := gastos || jsonb_build_object(x ->> 'ref', v);
    end if;
  end loop;

  for x in select * from jsonb_array_elements(d -> 'facturas') loop
    v := public.guardar_factura(jsonb_build_object(
      'organizacion_id', v_org, 'proveedor_id', provs ->> (x ->> 'proveedor'), 'numero', x ->> 'numero', 'fecha_emision', x ->> 'emision',
      'fecha_vencimiento', x ->> 'vence', 'detalle', x ->> 'detalle',
      'gastos_nuevos', case when x ->> 'ref' is null then jsonb_build_array(jsonb_build_object(
        'vehiculo_id', buses ->> (x ->> 'bus'), 'categoria_id', cats ->> 'mantenimiento', 'valor', x -> 'valor', 'detalle', x ->> 'detalle')) else '[]'::jsonb end));
    if x ->> 'ref' is not null then
      perform public.enlazar_a_factura(v, array_remove(array[(gastos ->> (x ->> 'ref'))::uuid], null), array_remove(array[(lineas ->> (x ->> 'ref'))::uuid], null));
    end if;
    for y in select * from jsonb_array_elements(coalesce(x -> 'abonos', '[]')) loop
      perform public.registrar_pago(jsonb_build_object('fecha_caja', y ->> 'fecha',
        'aplicaciones', jsonb_build_array(jsonb_build_object('factura_id', v, 'valor', y -> 'valor'))));
    end loop;
  end loop;

  for x in select * from jsonb_array_elements(d -> 'servicios') loop
    perform public.guardar_servicio(jsonb_build_object(
      'vehiculo_id', buses ->> (x ->> 'bus'), 'proveedor_id', provs ->> (x ->> 'proveedor'), 'fecha_servicio', x ->> 'fecha', 'trabajo', x ->> 'trabajo',
      'tipo_id', (select t.id from public.tipo_mantenimiento t where t.organizacion_id = v_org and t.nombre = x ->> 'tipo'),
      'gasto_id', gastos ->> (x ->> 'ref'), 'linea_id', lineas ->> (x ->> 'ref')));
  end loop;

  for x in select * from jsonb_array_elements(d -> 'documentos') loop
    perform public.guardar_documento(jsonb_build_object(
      'organizacion_id', v_org, 'vehiculo_id', buses ->> (x ->> 'bus'), 'numero', x ->> 'numero', 'desde', x ->> 'desde', 'vence', x ->> 'vence',
      'tipo_id', (select t.id from public.tipo_documento t where t.organizacion_id = v_org and t.nombre = x ->> 'tipo')));
  end loop;

  for x in select * from jsonb_array_elements(d -> 'tarjetas') loop
    v := public.guardar_tarjeta(jsonb_build_object(
      'vehiculo_id', buses ->> (x ->> 'bus'), 'periodo', x ->> 'periodo', 'total', x -> 'total', 'lineas', x -> 'lineas'));
    if x -> 'pago' is not null then
      perform public.pagar_tarjeta(v, (x -> 'pago' ->> 'fecha')::date, (x -> 'pago' ->> 'valor')::bigint);
    end if;
  end loop;

  -- Al final: un proveedor inactivo no se deja usar.
  for x in select * from jsonb_array_elements(d -> 'proveedores') loop
    if not (x ->> 'activo')::boolean then
      update public.proveedor t set activo = false where t.id = (provs ->> (x ->> 'clave'))::uuid;
    end if;
  end loop;
  reset role;
end;
$carga$;
