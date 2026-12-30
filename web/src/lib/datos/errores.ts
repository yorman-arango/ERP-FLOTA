// Traduce los errores de Supabase/Postgres a mensajes claros en español.
// La base de datos es la que impone las reglas (UNIQUE, CHECK, RLS); aquí solo se explican.

export class ErrorDeDatos extends Error {
  readonly codigo: string | undefined

  constructor(mensaje: string, codigo?: string) {
    super(mensaje)
    this.name = 'ErrorDeDatos'
    this.codigo = codigo
  }
}

// Forma mínima de los errores de PostgREST (PostgrestError) y de Supabase Auth (AuthError).
export type ErrorCrudo = {
  code?: string
  message?: string
  details?: string | null
  hint?: string | null
}

// Mensaje por nombre de restricción de la base de datos.
const MENSAJES_RESTRICCION: Record<string, (detalle: string | undefined) => string> = {
  vehiculo_placa_unica: (detalle) => {
    const placa = detalle?.match(/\(organizacion_id, placa\)=\([^,]+, ([^)]+)\)/)?.[1]
    return placa
      ? `Ya existe un vehículo con la placa ${placa}.`
      : 'Ya existe un vehículo con esa placa.'
  },
  vehiculo_placa_canonica: () => 'La placa debe tener al menos 5 letras o números.',
  vehiculo_inactivo_requiere_motivo: () => 'Indica por qué se inactiva el vehículo.',
  organizacion_nombre_check: () => 'Escribe el nombre de la organización.',

  conductor_cedula_unica: (detalle) => {
    const cedula = detalle?.match(/\(organizacion_id, cedula\)=\([^,]+, ([^)]+)\)/)?.[1]
    return cedula
      ? `Ya existe un conductor con la cédula ${cedula}.`
      : 'Ya existe un conductor con esa cédula.'
  },
  conductor_cedula_canonica: () => 'Escribe la cédula (solo números y letras).',
  conductor_nombre_check: () => 'Escribe el nombre del conductor.',
  conductor_inactivo_requiere_motivo: () => 'Indica por qué se inactiva el conductor.',

  asignacion_sin_traslape_vehiculo: () =>
    'Ese vehículo ya tiene un conductor con ese rol en esas fechas. Termina esa asignación antes o cambia las fechas.',
  asignacion_fechas_validas: () => 'La fecha de fin no puede ser anterior a la fecha de inicio.',
  asignacion_salario_mensual_check: () => 'El salario no puede ser negativo.',
  asignacion_comision_por_pasajero_check: () => 'La comisión no puede ser negativa.',
  asignacion_vehiculo_fk: () => 'El vehículo elegido no existe en esta organización.',
  asignacion_conductor_fk: () => 'El conductor elegido no existe en esta organización.',

  asignacion_valor_por_viaje_check: () => 'El valor por viaje no puede ser negativo.',

  afiliacion_sin_traslape: () =>
    'Ese bus ya está afiliado a una empresa en esas fechas. Termina esa afiliación antes o cambia las fechas.',
  afiliacion_fechas_validas: () => 'La fecha de fin no puede ser anterior a la fecha de inicio.',
  afiliacion_vehiculo_fk: () => 'El vehículo elegido no existe en esta organización.',
  parametro_fecha_unica: () => 'Ya hay un valor que empieza en esa fecha. Edítalo en lugar de crear otro.',
  parametro_valor_no_negativo: () => 'El valor no puede ser negativo.',
  parametro_empresa_segun_clave: () => 'Elige la empresa a la que corresponde ese valor.',
  concepto_nombre_unico: () => 'Ya existe un concepto con ese nombre.',
  concepto_nombre_valido: () => 'Escribe el nombre del concepto.',
  concepto_basico_activo: () => 'El sueldo y la alistada no se pueden inactivar: los usa el recibo diario.',

  categoria_nombre_unico: () => 'Ya existe una categoría con ese nombre.',
  categoria_nombre_valido: () => 'Escribe el nombre de la categoría.',
  categoria_basica_activa: () => 'ACPM y Otros no se pueden inactivar: los usa el sistema.',
  registro_diario_apartado_valido: () => 'El anticipo y el fondo no pueden ser negativos.',
  proveedor_nombre_unico: () => 'Ya existe un proveedor con ese nombre. Búscalo en la lista.',
  proveedor_nombre_valido: () => 'Escribe el nombre del proveedor.',
  proveedor_nit_unico: () => 'Ya existe un proveedor con ese NIT.',
  proveedor_nit_canonico: () => 'El NIT debe tener entre 5 y 15 números, sin letras.',
  tarjeta_una_por_mes: () => 'Ese bus ya tiene la tarjeta de ese mes. Para cambiarla, anúlala y regístrala otra vez.',
  tarjeta_numero_unico: () => 'Una tarjeta con ese número ya está registrada.',
  tarjeta_total_positivo: () => 'El total debe ser mayor que cero.',
  tarjeta_anticipos_validos: () => 'Los anticipos que descontó la empresa no pueden pasar del total.',
  tarjeta_pago_completo: () => 'Escribe la fecha y el valor del pago.',
  tarjeta_linea_valor_valido: () => 'Un cobro no puede quedar en cero. Quítalo si no aplica.',
  tarjeta_concepto_nombre_valido: () => 'Escribe el nombre de cada cobro.',
  fondo_inicial_valor_valido: () => 'El valor no puede ser negativo.',
  emergencia_detalle_valido: () => 'Escribe qué pasó.',
  emergencia_fondo_positivo: () => 'Escribe cuánto puso el fondo. Si no puso nada, regístralo en Gastos.',
  emergencia_partes_validas: () => 'Lo que pusieron el fondo y tú no puede pasar del costo total.',
  parametro_porcentaje_valido: () => 'El porcentaje no puede pasar de 100.',
  gasto_valor_positivo: () => 'El valor debe ser mayor que cero.',
  tipo_mantenimiento_nombre_unico: () => 'Ya existe un tipo de mantenimiento con ese nombre.',
  tipo_mantenimiento_nombre_valido: () => 'Escribe el nombre del tipo de mantenimiento.',
  tipo_mantenimiento_cada_valido: () => 'La frecuencia debe ser mayor que cero.',
  lectura_km_valida: () => 'Ese kilometraje no es válido. Revisa que no sobren números.',
  servicio_km_valido: () => 'Ese kilometraje no es válido. Revisa que no sobren números.',
  servicio_proximo_km_valido: () => 'El próximo kilometraje debe ser mayor que el del servicio, sin números de más.',
  servicio_proxima_fecha_valida: () => 'La próxima fecha debe ser posterior a la del servicio.',
  servicio_gasto_fk: () => 'Ese gasto está en un servicio de taller del mismo bus. Quítalo del servicio antes de cambiar el bus.',

  tipo_documento_nombre_unico: () => 'Ya existe un documento con ese nombre.',
  tipo_documento_nombre_valido: () => 'Escribe el nombre del documento.',
  documento_version_unica: () => 'Ya registraste ese documento con esa fecha de vencimiento.',
  documento_fechas_validas: () => 'La fecha de vencimiento no puede ser anterior a la de inicio.',
  gasto_fijo_nombre_valido: () => 'Escribe el nombre del gasto fijo.',
  gasto_fijo_valor_positivo: () => 'El valor debe ser mayor que cero.',
  gasto_fijo_dia_valido: () => 'El día debe estar entre 1 y 31.',
  gasto_fijo_meses_validos: () => 'Revisa los meses: el último no puede ser antes del primero, ni el primero antes de 2020.',
  gasto_fijo_una_vez_por_mes: () => 'Ese gasto fijo ya está confirmado en ese mes.',
  gasto_fijo_omitido_unico: () => 'Ese mes ya estaba marcado como no cobrado.',
  gasto_fijo_fk: () => 'Este gasto fijo ya se usó: no se puede borrar. Ponle un último mes para que no se proponga más.',
  gasto_fijo_omitido_fijo_fk: () => 'Este gasto fijo ya se usó: no se puede borrar. Ponle un último mes para que no se proponga más.',

  gasto_factura_fk: () => 'Ese gasto está en una factura de otro proveedor. Sácalo de la factura o corrige el proveedor allá.',
  gasto_factura_con_proveedor: () => 'Ese gasto está en una factura: necesita proveedor.',
  linea_factura_descuento: () => 'Ese concepto está en una factura. Sácalo de la factura antes de cambiarlo.',
  factura_numero_unico: () => 'Ya registraste una factura con ese número de ese proveedor.',
  factura_vencimiento_valido: () => 'La fecha límite de pago no puede ser anterior a la fecha de la factura.',
  aplicacion_valor_positivo: () => 'Cada abono debe ser mayor que cero.',
  gasto_deuda_con_proveedor: () => 'Si el gasto se debe, elige a quién.',

  prestamo_un_deudor: () => 'Elige a quién se le prestó.',
  prestamo_tercero_valido: () => 'Escribe el nombre de la persona.',
  movimiento_valor_positivo: () => 'El valor debe ser mayor que cero.',
  movimiento_linea_unica: () => 'Ese descuento ya está marcado como préstamo. Actualiza la página.',

  recoleccion_valor_positivo: () => 'El valor recogido debe ser mayor que cero.',
  recoleccion_inicio_saldo_valido: () => 'El valor por recoger no puede ser negativo.',
  registro_diario_unico: () => 'Ese bus ya tiene un registro para ese día. Vuelve al mes y ábrelo para corregirlo.',
  registro_diario_trabajo_completo: () => 'Faltan datos del recibo: conductor, pasajeros, viajes, total y neto.',
  registro_diario_conductor_fk: () => 'El conductor elegido no existe en esta organización.',

  invitacion_pendiente_unica: () => 'Ya hay una invitación pendiente para ese correo. Puedes reenviarla o anularla.',
  invitacion_correo_canonico: () => 'Escribe un correo válido.',
  invitacion_rol_permitido: () => 'Por ahora solo se puede invitar como propietario o administrador.',
}

// Reglas que la base lanza con errcode P0001 y una clave fija como mensaje.
const MENSAJES_REGLA: Record<string, string> = {
  invitacion_ya_es_miembro: 'Esa persona ya es miembro activo de la organización.',
  invitacion_no_modificable: 'Una invitación no se puede cambiar: anúlala y crea otra.',
  invitacion_cerrada: 'Esa invitación ya fue aceptada o anulada.',
  documento_anulado: 'Ese documento ya fue anulado.',
  documento_tipo_no_aplica: 'Ese documento no es para ese bus o conductor. Elige otro.',
  documento_tipo_inactivo: 'Ese tipo de documento está inactivo. Actívalo en Configuración.',
  gasto_fijo_no_cambia_bus: 'Un gasto fijo no cambia de bus. Termínalo y crea otro.',
  gasto_fijo_fuera_de_meses: 'Ese gasto fijo no aplica en ese mes.',
  gasto_fijo_gasto_no_disponible: 'Ese gasto ya no se puede usar: fue anulado, es de otro bus o ya confirmó otro gasto fijo.',
  gasto_fijo_otro_mes: 'La fecha debe ser del mes que estás confirmando.',
  servicio_fecha_futura: 'La fecha no puede ser posterior a hoy.',
  servicio_tipo_inactivo: 'Ese tipo de mantenimiento está inactivo. Elige otro.',
  servicio_costo_no_disponible: 'Ese gasto fue anulado o es de otro bus. Elige otro.',
  servicio_anulado: 'Ese servicio ya fue anulado.',
  factura_con_abonos: 'Hay una factura con abonos de por medio. Primero anula los abonos en la factura.',
  abonos_superan_factura: 'Los abonos no pueden pasar de lo que se debe en la factura.',
  factura_anulada: 'Esa factura ya fue anulada.',
  factura_fecha_futura: 'La fecha de la factura no puede ser posterior a hoy.',
  factura_gasto_no_disponible: 'Ese gasto ya está en una factura, es de otro proveedor o fue anulado. Actualiza la página.',
  factura_decidir_gastos: 'Elige qué pasa con los gastos de la factura.',
  pago_un_proveedor: 'Un pago solo puede cubrir facturas del mismo proveedor.',
  pago_sin_facturas: 'Escribe cuánto se pagó.',
  pago_fecha_futura: 'La fecha de pago no puede ser posterior a hoy.',
  pago_anulado: 'Ese abono ya fue anulado.',
  prestamo_abono_supera: 'El abono no puede pasar de lo que se debe.',
  prestamo_con_abonos: 'Esa entrega ya tiene abonos. Primero anula los abonos.',
  prestamo_fecha_futura: 'La fecha no puede ser posterior a hoy.',
  prestamo_movimiento_anulado: 'Ese movimiento ya fue anulado.',
  prestamo_linea_no_disponible: 'Ese descuento no se puede marcar: está en una factura o en un trabajo de taller, o el recibo cambió.',
  prestamo_supera_linea: 'El préstamo no puede ser mayor que lo que dice el recibo.',
  prestamo_linea_fija: 'Una parte de este recibo está marcada como préstamo. Primero anula esa entrega en Préstamos.',
  tarjeta_no_suma: 'Los cobros no suman el total de la tarjeta. Compáralos con el documento.',
  tarjeta_mes_futuro: 'Esa tarjeta es de un mes que todavía no llega. Revisa el periodo.',
  tarjeta_anulada: 'Esa tarjeta ya fue anulada.',
  fondo_insuficiente: 'El fondo no tiene tanta plata. Pon menos del fondo o completa el resto.',
  emergencia_anulada: 'Esa emergencia ya fue anulada.',
  gasto_de_emergencia: 'Ese gasto se pagó con el fondo. Para cambiarlo, anula la emergencia en Fondo y regístrala otra vez.',
  gasto_fecha_futura: 'Las fechas no pueden ser posteriores a hoy.',
  gasto_acpm_en_recibo: 'El ACPM se registra en el recibo diario del bus, no como gasto.',
  gasto_categoria_inactiva: 'Esa categoría está inactiva. Elige otra.',
  gasto_anulado: 'Ese gasto ya fue anulado.',
  recoleccion_fecha_futura: 'La fecha no puede ser posterior a hoy.',
  recoleccion_sin_inicio: 'Primero indica desde cuándo contar.',
  recoleccion_antes_del_inicio: 'Esa fecha es anterior al día desde el que se cuenta. Cambia primero la fecha de inicio.',
  recoleccion_anulada: 'Esa recogida ya fue anulada.',
  registro_fecha_futura: 'No se puede registrar un día que todavía no llega.',
  registro_anulado: 'Ese registro ya fue anulado. Vuelve al mes y ábrelo de nuevo.',
  registro_parte_no_encontrada: 'Alguien cambió este recibo mientras lo editabas. Vuelve al mes y ábrelo de nuevo.',
  registro_bus_y_fecha_fijos: 'El bus y la fecha no se pueden cambiar: anula el registro y crea otro.',
  registro_no_trabajo_con_movimientos: 'Un día sin trabajar no puede llevar conceptos ni combustible.',
  registro_sin_tanqueo_con_cargas: 'Marcaste que no tanqueó, pero hay un tanqueo registrado.',
  periodo_cerrado: 'Ese mes está cerrado y no admite cambios. El propietario lo puede reabrir en Liquidación.',
  cierre_mes_sin_terminar: 'Solo se puede cerrar un mes que ya terminó.',
  cierre_ya_cerrado: 'Ese mes ya está cerrado. Actualiza la página.',
  cierre_no_cerrado: 'Ese mes ya está abierto. Actualiza la página.',
  cierre_incompleto_sin_motivo: 'A ese mes le faltan datos. Actualiza la página y escribe por qué lo cierras así.',
  cierre_anio_sin_terminar: 'Solo se puede cerrar un año que ya terminó.',
  cierre_anio_ya_cerrado: 'Ese año ya está cerrado. Actualiza la página.',
  cierre_anio_no_cerrado: 'Ese año ya está abierto. Actualiza la página.',
  cierre_anio_cerrado: 'El año de ese mes está cerrado. Primero reábrelo en Informe anual.',
  registro_motivo_requerido: 'Escribe el motivo.',
  registro_sin_diferencia: 'Este recibo ya no tiene diferencias por aceptar.',
  membresia_ultimo_propietario: 'La organización debe tener al menos un propietario activo.',
}

const MENSAJES_AUTH: Record<string, string> = {
  invalid_credentials: 'Correo o contraseña incorrectos.',
  email_not_confirmed: 'Tu correo todavía no está confirmado. Revisa tu bandeja de entrada.',
  user_banned: 'Tu usuario está bloqueado. Habla con el propietario de la organización.',
  over_request_rate_limit: 'Demasiados intentos. Espera unos minutos y vuelve a intentar.',
  over_email_send_rate_limit: 'Se enviaron demasiados correos. Espera unos minutos y vuelve a intentar.',
  weak_password: 'La contraseña es muy débil. Usa al menos 8 caracteres, con letras y números.',
  same_password: 'La contraseña nueva debe ser distinta de la anterior.',
  session_not_found: 'El enlace venció o ya se usó. Pide uno nuevo.',
}

/** Nombre de la restricción de Postgres que causó el error, si la hay. */
export function restriccionDe(error: unknown): string | undefined {
  const mensaje = (typeof error === 'object' && error !== null ? (error as ErrorCrudo).message : undefined) ?? ''
  return mensaje.match(/constraint "([^"]+)"/)?.[1]
}

export function traducirError(error: unknown): ErrorDeDatos {
  if (error instanceof ErrorDeDatos) return error

  if (error instanceof TypeError && /fetch/i.test(error.message)) {
    return new ErrorDeDatos('No hay conexión. Revisa tu internet e intenta de nuevo.', 'sin_conexion')
  }

  const e = (typeof error === 'object' && error !== null ? error : {}) as ErrorCrudo
  const codigo = e.code

  if (codigo && MENSAJES_AUTH[codigo]) return new ErrorDeDatos(MENSAJES_AUTH[codigo], codigo)

  const restriccion = restriccionDe(e)
  if (restriccion && MENSAJES_RESTRICCION[restriccion]) {
    return new ErrorDeDatos(MENSAJES_RESTRICCION[restriccion](e.details ?? undefined), codigo)
  }

  if (codigo === 'P0001' && e.message && MENSAJES_REGLA[e.message]) {
    return new ErrorDeDatos(MENSAJES_REGLA[e.message], codigo)
  }

  switch (codigo) {
    case '23P01':
      return new ErrorDeDatos('Las fechas se cruzan con otro registro.', codigo)
    case '23503':
      return new ErrorDeDatos('Uno de los datos elegidos no existe o pertenece a otra organización.', codigo)
    case '23505':
      return new ErrorDeDatos('Ese registro ya existe.', codigo)
    case '23514':
      return new ErrorDeDatos('Algún dato no cumple las reglas. Revisa el formulario.', codigo)
    case '42501':
      return new ErrorDeDatos('No tienes permiso para esta acción.', codigo)
    case '28000':
    case 'PGRST301':
      return new ErrorDeDatos('Tu sesión terminó. Vuelve a iniciar sesión.', codigo)
    case 'PGRST116':
      return new ErrorDeDatos('No se encontró el registro o no tienes permiso para verlo.', codigo)
  }

  return new ErrorDeDatos('Ocurrió un error inesperado. Intenta de nuevo.', codigo)
}
