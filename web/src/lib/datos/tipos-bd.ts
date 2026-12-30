// Tipos de la base de datos para el cliente de Supabase.
//
// Escritos a mano a partir de supabase/migrations/ (solo las tablas que usa la web hoy).
// Cuando haya acceso a la CLI de Supabase, reemplazar por los generados con:
//   npx supabase gen types typescript --project-id <id> > src/lib/datos/tipos-bd.ts
// Si una migración cambia una de estas tablas, este archivo debe cambiar en el mismo commit.

export type RolMembresia = 'propietario' | 'administrador' | 'conductor'
export type RolAsignacion = 'principal' | 'secundario'
export type EstadoAsignacion = 'vigente' | 'programada' | 'terminada'
export type ClaveParametro = 'pasaje' | 'alistada' | 'tolerancia_cuadre' | 'dias_gasto_repetido' | 'dias_aviso_mantenimiento' | 'km_aviso_mantenimiento' | 'dias_aviso_documento' | 'dias_aviso_factura' | 'porcentaje_fondo'
export type TitularDocumento = 'vehiculo' | 'conductor'
export type EstadoParametro = 'vigente' | 'programado' | 'anterior'
export type SentidoConcepto = 'descuento' | 'adicion'
export type PagadoCon = 'producido' | 'otro_medio'

/** Fila única de resumen_deudas(). `vencido` es parte de `en_facturas`. */
export type ResumenDeudas = { total: number; en_facturas: number; vencido: number; sin_factura: number }

/** Fila única de resumen_prestamos(): lo que falta por devolver y en cuántos préstamos. */
export type ResumenPrestamos = { total: number; prestamos: number }

/** Fila de liquidacion_categorias(). */
export type CategoriaLiquidacion = { categoria_id: string; nombre: string; valor: number }

export type EstadoMesInforme = 'futuro' | 'en_curso' | 'sin_datos' | 'cerrado' | 'incompleto' | 'completo'

/**
 * Fila de informe_anual(): un mes, o todo el año si `mes` es null. `cambio` es contra el año anterior, solo con
 * los meses que tienen datos en los dos. `promedio` y los conteos de meses solo vienen en la fila del año.
 */
export type FilaInforme = {
  tipo: 'total' | 'vehiculo' | 'generales'
  vehiculo_id: string | null
  placa: string | null
  movil: string | null
  mes: string | null
  estado: EstadoMesInforme | null
  /** Un mes sin datos también puede estar cerrado. En la fila del año: si lo están los doce. */
  cerrado: boolean
  producido: number
  reposiciones: number
  ingresos: number
  gastos: number
  utilidad: number
  de_cada_100: number | null
  dias_trabajados: number
  promedio: number | null
  meses_con_datos: number | null
  cambio: number | null
  meses_comparables: number | null
  tarjetas: number
  anticipos: number
  fondo_aportes: number
  fondo_usado: number
}
export type InformeAnual = { primer_anio: number; filas: FilaInforme[] }

/** Fila de resumen_meses(). `cambio`: diferencia con el mes anterior; null en el primero. */
export type MesResumen = {
  mes: string
  producido: number
  reposiciones: number
  gastos: number
  utilidad: number
  cambio: number | null
  incompleto: boolean
  cerrado: boolean
}

/** Fila de resumen_categorias(). Sin id ni nombre: la suma de las demás. */
export type CategoriaResumen = { categoria_id: string | null; nombre: string | null; valor: number }

/** Fila de cierres_mes(). El cierre vigente es el que no tiene `reabierto_en`. */
export type CierreMes = {
  id: string
  utilidad: number
  motor_version: number
  motivo_incompleto: string | null
  cerrado_en: string
  cerrado_por_nombre: string | null
  reabierto_en: string | null
  reabierto_por_nombre: string | null
  reabierto_motivo: string | null
}

/** Fila de cierres_anio(). Sin `reabierto_en`: el cierre vigente. */
export type CierreAnio = Omit<CierreMes, 'utilidad' | 'motor_version'>

/** Fila de liquidacion_mes(). El resultado se llama `utilidad`; `diferencia_neto` no entra en él. */
export type FilaLiquidacion = {
  tipo: 'total' | 'vehiculo' | 'generales'
  vehiculo_id: string | null
  placa: string | null
  movil: string | null
  producido: number
  reposiciones: number
  gastos: number
  utilidad: number
  diferencia_neto: number
  dias_trabajados: number
  dias_sin_dato: number
  dias_por_revisar: number
  dias_sin_acpm: number
  fijos_por_confirmar: number
  provisional: boolean
}

/** Fila de gastos_mes(). En 'vehiculo', id null son los gastos generales. */
export type TotalGastos = {
  tipo: 'total' | 'pendiente' | 'reposicion' | 'categoria' | 'vehiculo'
  id: string | null
  nombre: string | null
  valor: number
}
/** Fila de semana_operacion(). 'semana' y 'mes' son totales, sin fecha. Los valores son null en un día sin recibo. */
export type FilaSemana = {
  tipo: 'dia' | 'semana' | 'mes'
  fecha: string | null
  estado: EstadoDia | null
  producido: number | null
  gastos: number | null
  neto: number | null
  anticipo: number | null
  fondo: number | null
  queda: number | null
}

/** Fila de apartados_mes(): el anticipo y el fondo que se separaron en un mes. */
export type FilaApartado = {
  tipo: 'total' | 'vehiculo'
  vehiculo_id: string | null
  placa: string | null
  movil: string | null
  anticipo: number
  dias_con_anticipo: number
  fondo: number
  dias_con_fondo: number
}

/** Fila de fondo_saldos(): lo que se ha puesto y usado del fondo, por bus y en total. queda negativo = usó más de lo que aportó. */
export type FilaFondo = {
  tipo: 'total' | 'vehiculo'
  vehiculo_id: string | null
  placa: string | null
  movil: string | null
  inicial: number
  aportes: number
  aportado: number
  usado: number
  queda: number
}

/** Fila de tarjetas_mes(). Sin tarjeta, total, falta, sobra y por_pagar son null. */
export type FilaTarjetaMes = {
  tipo: 'total' | 'vehiculo'
  vehiculo_id: string | null
  placa: string | null
  movil: string | null
  tarjeta_id: string | null
  total: number | null
  /** Los que ya descontó la empresa en el documento. */
  anticipos_documento: number | null
  /** Los separados en los recibos de ese mes. */
  anticipos: number
  saldo_anterior: number
  falta: number | null
  sobra: number | null
  pagado: number | null
  pago_fecha: string | null
  por_pagar: number | null
  /** No se sabe cuánto sobró el mes anterior porque falta esa tarjeta. */
  anterior_sin_tarjeta: boolean
}

export type EstadoDia = 'cuadra' | 'aceptado' | 'por_revisar' | 'no_trabajo' | 'sin_dato' | 'futuro'

/** Respuesta de cuadre_registro(). null = no se pudo comprobar (falta un valor vigente). */
export type CuadreRecibo = {
  neto_calculado: number | null
  diferencia_neto: number | null
  total_esperado: number | null
  diferencia_total: number | null
  sueldo_esperado: number | null
  diferencia_sueldo: number | null
  neto_cuadra: boolean | null
  total_cuadra: boolean | null
  sueldo_cuadra: boolean | null
  cuadra: boolean
  falta_acpm: boolean
}

export type DiaOperacion = {
  fecha: string
  estado: EstadoDia
  registro_id: string | null
  conductor_nombre: string | null
  pasajeros: number | null
  viajes: number | null
  total_recibo: number | null
  neto_recibo: number | null
  diferencia_neto: number | null
  falta_acpm: boolean
}

export type ResumenMes = {
  dias_trabajados: number
  dias_no_trabajados: number
  dias_sin_dato: number
  dias_por_revisar: number
  dias_sin_acpm: number
  pasajeros: number
  viajes: number
  total_recibo: number
  sueldo: number
  otros_descuentos: number
  adiciones: number
  acpm_producido: number
  acpm_otro: number
  neto_calculado: number
  neto_recibo: number
  provisional: boolean
}

type DatosContacto = { contacto: string | null; direccion: string | null; trabajos: string | null; notas: string | null }
type Marcas = { created_at: string; updated_at: string }

export type Database = {
  public: {
    Tables: {
      organizacion: {
        Row: {
          id: string
          nombre: string
          nombre_legal: string | null
          nit: string | null
          zona_horaria: string
          moneda: string
          modulos_activos: string[]
          activa: boolean
        } & Marcas
        // No hay INSERT directo: se crea con crear_organizacion().
        Insert: never
        Update: {
          nombre?: string
          nombre_legal?: string | null
          nit?: string | null
          zona_horaria?: string
        }
        Relationships: []
      }
      membresia: {
        Row: {
          id: string
          organizacion_id: string
          usuario_id: string
          rol: RolMembresia
          activa: boolean
        } & Marcas
        Insert: {
          organizacion_id: string
          usuario_id: string
          rol: RolMembresia
          activa?: boolean
        }
        Update: { rol?: RolMembresia; activa?: boolean }
        Relationships: []
      }
      vehiculo: {
        Row: {
          id: string
          organizacion_id: string
          placa: string
          movil: string | null
          nombre: string | null
          numero_ruta: string | null
          color: string | null
          imagen_path: string | null
          tipo_control_operativo: string | null
          activo: boolean
          motivo_inactivacion: string | null
        } & Marcas
        Insert: {
          organizacion_id: string
          placa: string
          movil?: string | null
          nombre?: string | null
          numero_ruta?: string | null
          color?: string | null
          activo?: boolean
          motivo_inactivacion?: string | null
        }
        Update: {
          placa?: string
          movil?: string | null
          nombre?: string | null
          numero_ruta?: string | null
          color?: string | null
          activo?: boolean
          motivo_inactivacion?: string | null
        }
        Relationships: []
      }
      conductor: {
        Row: {
          id: string
          organizacion_id: string
          usuario_id: string | null
          nombre: string
          cedula: string
          telefono: string | null
          fecha_ingreso: string | null
          eps: string | null
          arl: string | null
          caja_compensacion: string | null
          activo: boolean
          motivo_inactivacion: string | null
        } & Marcas
        Insert: {
          organizacion_id: string
          nombre: string
          cedula: string
          telefono?: string | null
          fecha_ingreso?: string | null
          eps?: string | null
          arl?: string | null
          caja_compensacion?: string | null
          activo?: boolean
          motivo_inactivacion?: string | null
        }
        Update: {
          nombre?: string
          cedula?: string
          telefono?: string | null
          fecha_ingreso?: string | null
          eps?: string | null
          arl?: string | null
          caja_compensacion?: string | null
          activo?: boolean
          motivo_inactivacion?: string | null
        }
        Relationships: []
      }
      asignacion: {
        Row: {
          id: string
          organizacion_id: string
          vehiculo_id: string
          conductor_id: string
          rol: RolAsignacion
          fecha_inicio: string
          fecha_fin: string | null
          motivo_fin: string | null
          salario_mensual: number | null
          comision_por_pasajero: number | null
          comision_tramos: unknown
          valor_por_viaje: number | null
          observaciones: string | null
          soporte_path: string | null
          creado_por: string | null
        } & Marcas
        Insert: {
          organizacion_id: string
          vehiculo_id: string
          conductor_id: string
          rol?: RolAsignacion
          fecha_inicio: string
          fecha_fin?: string | null
          motivo_fin?: string | null
          salario_mensual?: number | null
          comision_por_pasajero?: number | null
          valor_por_viaje?: number | null
          observaciones?: string | null
        }
        Update: {
          vehiculo_id?: string
          conductor_id?: string
          rol?: RolAsignacion
          fecha_inicio?: string
          fecha_fin?: string | null
          motivo_fin?: string | null
          salario_mensual?: number | null
          comision_por_pasajero?: number | null
          valor_por_viaje?: number | null
          observaciones?: string | null
        }
        Relationships: []
      }
      invitacion: {
        Row: {
          id: string
          organizacion_id: string
          correo: string
          rol: RolMembresia
          invitado_por: string | null
          vence_en: string
          aceptada_en: string | null
          usuario_id: string | null
          anulada_en: string | null
          anulada_por: string | null
        } & Marcas
        Insert: {
          organizacion_id: string
          correo: string
          rol: RolMembresia
        }
        // anulada_en: la base pone la hora del servidor; basta con enviar un valor no nulo.
        Update: { anulada_en?: string }
        Relationships: []
      }
      transportadora: {
        Row: { id: string; nombre: string; created_at: string }
        // Catálogo de la plataforma: se amplía con migraciones.
        Insert: never
        Update: never
        Relationships: []
      }
      afiliacion: {
        Row: {
          id: string
          organizacion_id: string
          vehiculo_id: string
          transportadora_id: string
          fecha_inicio: string
          fecha_fin: string | null
        } & Marcas
        Insert: {
          organizacion_id: string
          vehiculo_id: string
          transportadora_id: string
          fecha_inicio: string
          fecha_fin?: string | null
        }
        Update: { vehiculo_id?: string; transportadora_id?: string; fecha_inicio?: string; fecha_fin?: string | null }
        Relationships: []
      }
      parametro_operativo: {
        Row: {
          id: string
          organizacion_id: string
          transportadora_id: string | null
          clave: ClaveParametro
          valor: number
          vigente_desde: string
        } & Marcas
        Insert: {
          organizacion_id: string
          transportadora_id?: string | null
          clave: ClaveParametro
          valor: number
          vigente_desde: string
        }
        Update: { transportadora_id?: string | null; clave?: ClaveParametro; valor?: number; vigente_desde?: string }
        Relationships: []
      }
      concepto: {
        Row: {
          id: string
          organizacion_id: string
          codigo: string | null
          nombre: string
          sentido: SentidoConcepto
          activo: boolean
          categoria_id: string
        } & Marcas
        // codigo no se puede escribir: lo asigna el sistema.
        Insert: { organizacion_id: string; nombre: string; sentido?: SentidoConcepto }
        Update: { nombre?: string; sentido?: SentidoConcepto; activo?: boolean; categoria_id?: string }
        Relationships: []
      }
      categoria_gasto: {
        Row: {
          id: string
          organizacion_id: string
          codigo: string | null
          nombre: string
          activo: boolean
        } & Marcas
        // codigo no se puede escribir: lo asigna el sistema.
        Insert: { organizacion_id: string; nombre: string }
        Update: { nombre?: string; activo?: boolean }
        Relationships: []
      }
      proveedor: {
        Row: {
          id: string
          organizacion_id: string
          nombre: string
          nit: string | null
          telefono: string | null
          es_taller: boolean
          activo: boolean
        } & DatosContacto &
          Marcas
        Insert: { organizacion_id: string; nombre: string; nit?: string | null; telefono?: string | null; es_taller?: boolean } & Partial<DatosContacto>
        Update: { nombre?: string; nit?: string | null; telefono?: string | null; es_taller?: boolean; activo?: boolean } & Partial<DatosContacto>
        Relationships: []
      }
      tipo_mantenimiento: {
        Row: {
          id: string
          organizacion_id: string
          nombre: string
          cada_km: number | null
          cada_dias: number | null
          activo: boolean
        } & Marcas
        Insert: { organizacion_id: string; nombre: string; cada_km?: number | null; cada_dias?: number | null }
        Update: { nombre?: string; cada_km?: number | null; cada_dias?: number | null; activo?: boolean }
        Relationships: []
      }
      // Sin escritura directa: solo por guardar_gasto() y anular_gasto().
      gasto: {
        Row: {
          id: string
          organizacion_id: string
          vehiculo_id: string | null
          categoria_id: string
          proveedor_id: string | null
          valor: number
          fecha_servicio: string
          fecha_caja: string | null
          detalle: string | null
          factura_id: string | null
          gasto_fijo_id: string | null
          anulado_en: string | null
          anulado_por: string | null
          anulado_motivo: string | null
        } & Marcas
        Insert: never
        Update: never
        Relationships: []
      }
      tipo_documento: {
        Row: {
          id: string
          organizacion_id: string
          nombre: string
          aplica_a: TitularDocumento
          obligatorio: boolean
          activo: boolean
        } & Marcas
        Insert: { organizacion_id: string; nombre: string; aplica_a: TitularDocumento; obligatorio?: boolean }
        Update: { nombre?: string; obligatorio?: boolean; activo?: boolean }
        Relationships: []
      }
      // Una fila por versión. Se escribe por guardar_documento() y anular_documento().
      documento: {
        Row: {
          id: string
          organizacion_id: string
          tipo_id: string
          vehiculo_id: string | null
          conductor_id: string | null
          numero: string | null
          expedido_por: string | null
          desde: string | null
          vence: string
          anulado_en: string | null
          anulado_por: string | null
          anulado_motivo: string | null
        } & Marcas
        Insert: never
        Update: never
        Relationships: []
      }
      // Se crea y corrige por guardar_gasto_fijo().
      gasto_fijo: {
        Row: {
          id: string
          organizacion_id: string
          nombre: string
          vehiculo_id: string | null
          categoria_id: string
          proveedor_id: string | null
          valor: number
          dia: number
          desde: string
          hasta: string | null
        } & Marcas
        Insert: never
        Update: never
        Relationships: []
      }
      gasto_fijo_omitido: {
        Row: { id: string; organizacion_id: string; gasto_fijo_id: string; mes: string; created_at: string }
        Insert: { organizacion_id: string; gasto_fijo_id: string; mes: string }
        Update: never
        Relationships: []
      }
      // Sin escritura directa: solo por registrar_recoleccion() y anular_recoleccion().
      recoleccion: {
        Row: {
          id: string
          organizacion_id: string
          vehiculo_id: string
          fecha_caja: string
          valor: number
          observaciones: string | null
          anulado_en: string | null
          anulado_por: string | null
          anulado_motivo: string | null
        } & Marcas
        Insert: never
        Update: never
        Relationships: []
      }
      // Sin escritura directa: solo por guardar_registro_diario() y compañía.
      registro_diario_linea: {
        Row: {
          id: string
          organizacion_id: string
          registro_id: string
          concepto_id: string
          sentido: SentidoConcepto
          valor: number
          detalle: string | null
          anulado_en: string | null
          anulado_por: string | null
        } & Marcas
        Insert: never
        Update: never
        Relationships: []
      }
      carga_combustible: {
        Row: {
          id: string
          organizacion_id: string
          vehiculo_id: string
          fecha_servicio: string
          fecha_caja: string
          valor: number
          galones: number | null
          km: number | null
          pagado_con: PagadoCon
          anulado_en: string | null
          anulado_por: string | null
        } & Marcas
        Insert: never
        Update: never
        Relationships: []
      }
      tarjeta_integral: {
        // Se escribe solo por guardar_tarjeta(), pagar_tarjeta() y anular_tarjeta().
        Row: {
          id: string
          organizacion_id: string
          vehiculo_id: string
          mes: string
          periodo_documento: string
          numero: string | null
          total: number
          anticipos_documento: number
          archivo: string | null
          pago_fecha: string | null
          pago_valor: number | null
          anulado_en: string | null
        } & Marcas
        Insert: never
        Update: never
        Relationships: []
      }
      tarjeta_concepto: {
        Row: { id: string; organizacion_id: string; nombre: string; clave: string; categoria_id: string; en_recibos: boolean } & Marcas
        Insert: never
        Update: { categoria_id?: string; en_recibos?: boolean }
        Relationships: []
      }
    }
    Views: {
      tarjeta_linea_detalle: {
        Row: {
          id: string
          organizacion_id: string
          tarjeta_id: string
          orden: number
          valor: number
          concepto_id: string
          nombre: string
          en_recibos: boolean
          categoria_nombre: string
        }
        Relationships: []
      }
      // referencia_id: tipo de documento, factura, servicio de taller o gasto fijo, según la clase.
      pendiente: {
        Row: {
          organizacion_id: string
          clave: string
          clase: 'documento' | 'factura' | 'mantenimiento' | 'gasto_fijo'
          referencia_id: string
          vehiculo_id: string | null
          conductor_id: string | null
          titular: string | null
          asunto: string | null
          fecha: string | null
          dias_restantes: number | null
          mes: string | null
          km_restantes: number | null
          valor: number | null
          situacion: 'vencido' | 'falta' | 'proximo'
          urgencia: number
        }
        Relationships: []
      }
      prestamo_detalle: {
        Row: {
          id: string
          organizacion_id: string
          conductor_id: string | null
          vehiculo_id: string | null
          tercero: string | null
          detalle: string | null
          deudor: string
          entregado: number
          abonado: number
          saldo: number
          ultimo: string | null
          estado: 'debe' | 'pagado' | 'sin_movimientos'
        }
        Relationships: []
      }
      // Lo que empieza por recibo_ y registro_id son null si la plata no salió de un recibo.
      movimiento_prestamo_detalle: {
        Row: {
          id: string
          organizacion_id: string
          prestamo_id: string
          deudor: string
          tipo: 'entrega' | 'abono'
          valor: number
          fecha_caja: string
          detalle: string | null
          linea_id: string | null
          registro_id: string | null
          recibo_vehiculo_id: string | null
          recibo_placa: string | null
          recibo_concepto: string | null
          anulado_en: string | null
          anulado_motivo: string | null
        }
        Relationships: []
      }
      // documento_id, vence y dias_restantes son null si es obligatorio y falta.
      documento_vigente: {
        Row: {
          organizacion_id: string
          tipo_id: string
          tipo_nombre: string
          aplica_a: TitularDocumento
          obligatorio: boolean
          vehiculo_id: string | null
          conductor_id: string | null
          titular: string
          documento_id: string | null
          numero: string | null
          expedido_por: string | null
          desde: string | null
          vence: string | null
          dias_restantes: number | null
          estado: 'falta' | 'vencido' | 'por_vencer' | 'al_dia'
        }
        Relationships: []
      }
      // Una fila por gasto fijo y mes, hasta el mes actual.
      gasto_fijo_mes: {
        Row: {
          gasto_fijo_id: string
          organizacion_id: string
          mes: string
          nombre: string
          vehiculo_id: string | null
          placa: string | null
          categoria_id: string
          categoria_nombre: string
          proveedor_id: string | null
          proveedor_nombre: string | null
          valor_propuesto: number
          fecha_propuesta: string
          gasto_id: string | null
          valor_confirmado: number | null
          fecha_confirmada: string | null
          omitido_id: string | null
          estado: 'pendiente' | 'por_venir' | 'confirmado' | 'omitido' | 'cerrado'
        }
        Relationships: []
      }
      // km y fecha_km son null si nunca se ha registrado.
      km_vehiculo: {
        Row: {
          vehiculo_id: string
          organizacion_id: string
          placa: string
          movil: string | null
          activo: boolean
          km: number | null
          fecha_km: string | null
        }
        Relationships: []
      }
      // costo_* son null si no tiene costo o si su gasto se anuló.
      servicio_detalle: {
        Row: {
          id: string
          organizacion_id: string
          vehiculo_id: string
          placa: string
          tipo_id: string
          tipo_nombre: string
          proveedor_id: string | null
          proveedor_nombre: string | null
          fecha_servicio: string
          km: number | null
          trabajo: string | null
          proximo_km: number | null
          proxima_fecha: string | null
          costo_origen: 'gasto' | 'recibo' | null
          costo_id: string | null
          costo: number | null
          costo_fecha: string | null
          costo_compartido: boolean
        }
        Relationships: []
      }
      mantenimiento_proximo: {
        Row: {
          servicio_id: string
          organizacion_id: string
          vehiculo_id: string
          placa: string
          tipo_id: string
          tipo_nombre: string
          ultimo: string
          proximo_km: number | null
          proxima_fecha: string | null
          km_actual: number | null
          fecha_km: string | null
          estado: 'vencido' | 'cerca' | 'falta_km' | 'al_dia'
          /** 1 vencido … 4 al día: solo para ordenar. */
          urgencia: number
        }
        Relationships: []
      }
      gasto_detalle: {
        Row: {
          origen: 'gasto' | 'recibo' | 'acpm' | 'tarjeta'
          id: string
          organizacion_id: string
          vehiculo_id: string | null
          fecha_servicio: string
          mes: string
          fecha_caja: string | null
          categoria_id: string
          categoria_nombre: string
          descripcion: string | null
          proveedor_id: string | null
          proveedor_nombre: string | null
          valor: number
          placa: string | null
          factura_id: string | null
          factura_numero: string | null
          /** Lo que falta por pagar, ya descontados los abonos de su factura. */
          pendiente: number
        }
        Relationships: []
      }
      factura_detalle: {
        Row: {
          id: string
          organizacion_id: string
          proveedor_id: string
          proveedor_nombre: string
          numero: string | null
          fecha_emision: string
          fecha_vencimiento: string | null
          detalle: string | null
          total: number
          pagado: number
          saldo: number
          estado: 'sin_gastos' | 'pagada' | 'vencida' | 'abonada' | 'pendiente'
        }
        Relationships: []
      }
      // Un renglón por factura cubierta; un pago puede cubrir varias.
      pago_detalle: {
        Row: {
          id: string
          organizacion_id: string
          factura_id: string
          pago_id: string
          valor: number
          fecha_caja: string
          detalle: string | null
          anulado_en: string | null
          anulado_motivo: string | null
          total_pago: number
          facturas: number
        }
        Relationships: []
      }
      // desde, saldo_inicial, saldo y dias_sin_dato son null si el bus no tiene punto de partida.
      saldo_por_recoger: {
        Row: {
          vehiculo_id: string
          organizacion_id: string
          placa: string
          movil: string | null
          activo: boolean
          desde: string | null
          saldo_inicial: number | null
          netos: number
          recogido: number
          saldo: number | null
          ultima_recogida: string | null
          dias_sin_dato: number | null
          dias_por_revisar: number
          apartado: number
        }
        Relationships: []
      }
      emergencia_detalle: {
        Row: {
          id: string
          organizacion_id: string
          vehiculo_id: string
          placa: string
          movil: string | null
          fecha: string
          detalle: string
          costo_total: number
          valor_fondo: number
          valor_propietario: number
          valor_empresa: number
          gasto_id: string
          categoria_nombre: string
          proveedor_nombre: string | null
        }
        Relationships: []
      }
      // Solo los proveedores marcados como taller.
      taller_detalle: {
        Row: {
          id: string
          organizacion_id: string
          nombre: string
          nit: string | null
          telefono: string | null
          es_taller: boolean
          activo: boolean
          servicios: number
          ultimo_servicio: string | null
          gastado: number
          pendiente: number
        } & DatosContacto
        Relationships: []
      }
      registro_diario_detalle: {
        Row: {
          id: string
          organizacion_id: string
          vehiculo_id: string
          fecha_servicio: string
          estado_dia: 'trabajo' | 'no_trabajo'
          conductor_id: string | null
          pasajeros: number | null
          viajes: number | null
          total_recibo: number | null
          neto_recibo: number | null
          origen: 'recibo' | 'base44'
          sin_tanqueo: boolean
          observaciones: string | null
          diferencia_aceptada_motivo: string | null
          placa: string
          movil: string | null
          conductor_nombre: string | null
          descuentos: number
          adiciones: number
          sueldo: number
          acpm_producido: number
          acpm_otro: number
          estado: Exclude<EstadoDia, 'sin_dato' | 'futuro'>
          anticipo: number
          fondo: number
          queda: number | null
        } & Omit<CuadreRecibo, 'cuadra'>
        Relationships: []
      }
      asignacion_detalle: {
        Row: {
          id: string
          organizacion_id: string
          vehiculo_id: string
          conductor_id: string
          rol: RolAsignacion
          fecha_inicio: string
          fecha_fin: string | null
          motivo_fin: string | null
          salario_mensual: number | null
          comision_por_pasajero: number | null
          observaciones: string | null
          placa: string
          movil: string | null
          conductor_nombre: string
          conductor_cedula: string
          estado: EstadoAsignacion
          valor_por_viaje: number | null
        }
        Relationships: []
      }
      afiliacion_detalle: {
        Row: {
          id: string
          organizacion_id: string
          vehiculo_id: string
          transportadora_id: string
          fecha_inicio: string
          fecha_fin: string | null
          placa: string
          movil: string | null
          transportadora_nombre: string
          estado: EstadoAsignacion
        }
        Relationships: []
      }
      parametro_detalle: {
        Row: {
          id: string
          organizacion_id: string
          transportadora_id: string | null
          clave: ClaveParametro
          valor: number
          vigente_desde: string
          transportadora_nombre: string | null
          estado: EstadoParametro
        }
        Relationships: []
      }
    }
    Functions: {
      hoy: { Args: { org: string }; Returns: string }
      transportadora_vigente: { Args: { p_vehiculo: string; p_fecha: string }; Returns: string | null }
      parametro_vigente: {
        Args: { p_org: string; p_transportadora: string | null; p_clave: ClaveParametro; p_fecha: string }
        Returns: number | null
      }
      mes_operacion: { Args: { p_vehiculo: string; p_mes: string }; Returns: DiaOperacion[] }
      resumen_mes_operacion: { Args: { p_vehiculo: string; p_mes: string }; Returns: ResumenMes[] }
      semana_operacion: { Args: { p_vehiculo: string; p_fecha: string }; Returns: FilaSemana[] }
      apartados_mes: { Args: { p_org: string; p_mes: string }; Returns: FilaApartado[] }
      calcular_registro_diario: { Args: { p: object }; Returns: CuadreRecibo[] }
      guardar_registro_diario: { Args: { p: object }; Returns: string }
      aceptar_diferencia: { Args: { p_id: string; p_motivo: string }; Returns: undefined }
      anular_registro_diario: { Args: { p_id: string; p_motivo: string }; Returns: undefined }
      fijar_inicio_recoleccion: { Args: { p_vehiculo: string; p_desde: string; p_saldo: number }; Returns: undefined }
      registrar_recoleccion: {
        Args: { p_vehiculo: string; p_fecha: string; p_valor: number; p_observaciones: string }
        Returns: string
      }
      anular_recoleccion: { Args: { p_id: string; p_motivo: string }; Returns: undefined }
      liquidacion_mes: { Args: { p_org: string; p_mes: string }; Returns: FilaLiquidacion[] }
      liquidacion_categorias: {
        Args: { p_org: string; p_mes: string; p_vehiculo: string | null }
        Returns: CategoriaLiquidacion[]
      }
      resumen_meses: { Args: { p_org: string; p_hasta: string }; Returns: MesResumen[] }
      resumen_categorias: { Args: { p_org: string; p_mes: string }; Returns: CategoriaResumen[] }
      informe_anual: { Args: { p_org: string; p_anio: number }; Returns: InformeAnual | null }
      informe_categorias: { Args: { p_org: string; p_anio: number; p_vehiculo: string | null }; Returns: CategoriaLiquidacion[] }
      cierres_anio: { Args: { p_org: string; p_anio: number }; Returns: CierreAnio[] }
      cerrar_anio: { Args: { p_org: string; p_anio: number; p_motivo: string | null }; Returns: string }
      reabrir_anio: { Args: { p_org: string; p_anio: number; p_motivo: string }; Returns: undefined }
      cierres_mes: { Args: { p_org: string; p_mes: string }; Returns: CierreMes[] }
      cerrar_mes: { Args: { p_org: string; p_mes: string; p_motivo: string | null }; Returns: string }
      reabrir_mes: { Args: { p_org: string; p_mes: string; p_motivo: string }; Returns: undefined }
      gastos_mes: {
        Args: { p_org: string; p_mes: string; p_vehiculo: string | null; p_generales: boolean }
        Returns: TotalGastos[]
      }
      gastos_parecidos: {
        Args: { p_org: string; p_vehiculo: string | null; p_valor: number; p_fecha: string; p_excluir: string | null }
        Returns: Database['public']['Views']['gasto_detalle']['Row'][]
      }
      tarjetas_mes: { Args: { p_org: string; p_mes: string }; Returns: FilaTarjetaMes[] }
      guardar_tarjeta: { Args: { p: object }; Returns: string }
      pagar_tarjeta: { Args: { p_id: string; p_fecha: string | null; p_valor: number | null }; Returns: undefined }
      anular_tarjeta: { Args: { p_id: string; p_motivo: string }; Returns: undefined }
      fondo_saldos: { Args: { p_org: string }; Returns: FilaFondo[] }
      fijar_fondo_inicial: { Args: { p_vehiculo: string; p_valor: number }; Returns: undefined }
      registrar_emergencia: { Args: { p: object }; Returns: string }
      anular_emergencia: { Args: { p_id: string; p_motivo: string }; Returns: undefined }
      guardar_gasto: { Args: { p: object }; Returns: string }
      anular_gasto: { Args: { p_id: string; p_motivo: string }; Returns: undefined }
      resumen_deudas: { Args: { p_org: string }; Returns: ResumenDeudas[] }
      guardar_factura: { Args: { p: object }; Returns: string }
      enlazar_a_factura: { Args: { p_factura: string; p_gastos: string[]; p_lineas: string[] }; Returns: undefined }
      quitar_de_factura: { Args: { p_factura: string; p_origen: string; p_id: string }; Returns: undefined }
      anular_factura: { Args: { p_id: string; p_motivo: string; p_anular_gastos: boolean }; Returns: undefined }
      registrar_pago: { Args: { p: object }; Returns: string }
      anular_pago: { Args: { p_id: string; p_motivo: string }; Returns: undefined }
      resumen_prestamos: { Args: { p_org: string }; Returns: ResumenPrestamos[] }
      registrar_movimiento_prestamo: { Args: { p: object }; Returns: string }
      guardar_prestamo: { Args: { p: object }; Returns: undefined }
      anular_movimiento_prestamo: { Args: { p_id: string; p_motivo: string }; Returns: undefined }
      guardar_documento: { Args: { p: object }; Returns: string }
      anular_documento: { Args: { p_id: string; p_motivo: string }; Returns: undefined }
      guardar_gasto_fijo: { Args: { p: object }; Returns: string }
      confirmar_gasto_fijo: { Args: { p: object }; Returns: string }
      soltar_gasto_fijo: { Args: { p_gasto: string }; Returns: undefined }
      registrar_km: { Args: { p_vehiculo: string; p_fecha: string; p_km: number }; Returns: undefined }
      guardar_servicio: { Args: { p: object }; Returns: string }
      anular_servicio: { Args: { p_id: string; p_motivo: string }; Returns: undefined }
      crear_organizacion: { Args: { p_nombre: string }; Returns: string }
      aceptar_invitaciones: { Args: Record<string, never>; Returns: string[] }
      renovar_invitacion: { Args: { p_id: string }; Returns: string | null }
      miembros_organizacion: {
        Args: { p_org: string; p_desde?: number; p_limite?: number }
        Returns: {
          membresia_id: string
          usuario_id: string
          nombre: string | null
          correo: string
          rol: RolMembresia
          activa: boolean
          desde: string
          total: number
        }[]
      }
    }
    Enums: { rol_membresia: RolMembresia }
    CompositeTypes: Record<string, never>
  }
}

export type FilaVehiculo = Database['public']['Tables']['vehiculo']['Row']
export type FilaConductor = Database['public']['Tables']['conductor']['Row']
export type FilaAsignacionDetalle = Database['public']['Views']['asignacion_detalle']['Row']
export type FilaAfiliacionDetalle = Database['public']['Views']['afiliacion_detalle']['Row']
export type FilaParametroDetalle = Database['public']['Views']['parametro_detalle']['Row']
export type FilaConcepto = Database['public']['Tables']['concepto']['Row']
export type FilaRegistroDetalle = Database['public']['Views']['registro_diario_detalle']['Row']
export type FilaSaldoPorRecoger = Database['public']['Views']['saldo_por_recoger']['Row']
export type FilaRecoleccion = Database['public']['Tables']['recoleccion']['Row']
export type FilaCategoria = Database['public']['Tables']['categoria_gasto']['Row']
export type FilaProveedor = Database['public']['Tables']['proveedor']['Row']
export type FilaGasto = Database['public']['Tables']['gasto']['Row']
export type FilaGastoDetalle = Database['public']['Views']['gasto_detalle']['Row']
export type FilaFacturaDetalle = Database['public']['Views']['factura_detalle']['Row']
export type FilaPagoDetalle = Database['public']['Views']['pago_detalle']['Row']
export type FilaPrestamo = Database['public']['Views']['prestamo_detalle']['Row']
export type FilaMovimientoPrestamo = Database['public']['Views']['movimiento_prestamo_detalle']['Row']
export type FilaPendiente = Database['public']['Views']['pendiente']['Row']
export type FilaTipoDocumento = Database['public']['Tables']['tipo_documento']['Row']
export type FilaDocumento = Database['public']['Tables']['documento']['Row']
export type FilaDocumentoVigente = Database['public']['Views']['documento_vigente']['Row']
export type FilaGastoFijo = Database['public']['Tables']['gasto_fijo']['Row']
export type FilaGastoFijoMes = Database['public']['Views']['gasto_fijo_mes']['Row']
export type FilaTipoMantenimiento = Database['public']['Tables']['tipo_mantenimiento']['Row']
export type FilaKmVehiculo = Database['public']['Views']['km_vehiculo']['Row']
export type FilaTallerDetalle = Database['public']['Views']['taller_detalle']['Row']
export type FilaEmergencia = Database['public']['Views']['emergencia_detalle']['Row']
export type FilaServicioDetalle = Database['public']['Views']['servicio_detalle']['Row']
export type FilaMantenimientoProximo = Database['public']['Views']['mantenimiento_proximo']['Row']
export type FilaLinea = Database['public']['Tables']['registro_diario_linea']['Row']
export type FilaCarga = Database['public']['Tables']['carga_combustible']['Row']
export type FilaInvitacion = Database['public']['Tables']['invitacion']['Row']
