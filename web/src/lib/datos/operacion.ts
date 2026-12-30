import { supabase } from '../supabase'
import { ErrorDeDatos, traducirError } from './errores'
import { traerTodo } from './comun'
import type {
  CuadreRecibo,
  DiaOperacion,
  FilaApartado,
  FilaCarga,
  FilaLinea,
  FilaRegistroDetalle,
  FilaSemana,
  PagadoCon,
  ResumenMes,
  SentidoConcepto,
} from './tipos-bd'

// Operación diaria: el recibo de un bus en un día y el mes del bus.
// Aquí no se suma ni se compara nada: el cuadre y los totales los calcula la base de datos.

export type Registro = Omit<FilaRegistroDetalle, 'organizacion_id'>
export type LineaRecibo = Pick<FilaLinea, 'id' | 'concepto_id' | 'sentido' | 'valor' | 'detalle'>
export type CargaRecibo = Pick<FilaCarga, 'id' | 'fecha_caja' | 'valor' | 'galones' | 'km' | 'pagado_con'>
export type Recibo = { registro: Registro; lineas: LineaRecibo[]; cargas: CargaRecibo[] }

/** Lo que se envía a la base para previsualizar o guardar. Con id se actualiza; sin id se agrega. */
export type DatosRecibo = {
  id?: string
  vehiculo_id: string
  fecha_servicio: string
  estado_dia: 'trabajo' | 'no_trabajo'
  conductor_id: string | null
  pasajeros: number | null
  viajes: number | null
  total_recibo: number | null
  neto_recibo: number | null
  /** Lo que se separa del neto ese día. No entra en el cuadre. */
  anticipo: number
  fondo: number
  origen: 'recibo' | 'base44'
  sin_tanqueo: boolean
  observaciones: string | null
  lineas: { id?: string; concepto_id: string; sentido: SentidoConcepto; valor: number; detalle: string | null }[]
  cargas: {
    id?: string
    fecha_caja?: string
    valor: number
    galones?: number | null
    km?: number | null
    pagado_con: PagadoCon
  }[]
}

const COLUMNAS_REGISTRO =
  'id, vehiculo_id, fecha_servicio, estado_dia, conductor_id, pasajeros, viajes, total_recibo, neto_recibo, origen, sin_tanqueo, observaciones, diferencia_aceptada_motivo, placa, movil, conductor_nombre, descuentos, adiciones, sueldo, acpm_producido, acpm_otro, neto_calculado, diferencia_neto, total_esperado, diferencia_total, sueldo_esperado, diferencia_sueldo, neto_cuadra, total_cuadra, sueldo_cuadra, estado, falta_acpm, anticipo, fondo, queda'

/** Fecha de hoy según la zona horaria de la organización (RN-TIE-06). */
export async function hoyEnOrganizacion(organizacionId: string): Promise<string> {
  const { data, error } = await supabase.rpc('hoy', { org: organizacionId })
  if (error) throw traducirError(error)
  return data
}

/** Días y totales de un bus en un mes. `mes` es cualquier fecha de ese mes. */
export async function obtenerMes(vehiculoId: string, mes: string): Promise<{ dias: DiaOperacion[]; resumen: ResumenMes }> {
  const args = { p_vehiculo: vehiculoId, p_mes: mes }
  const [dias, resumen] = await Promise.all([
    supabase.rpc('mes_operacion', args),
    supabase.rpc('resumen_mes_operacion', args),
  ])
  if (dias.error) throw traducirError(dias.error)
  if (resumen.error) throw traducirError(resumen.error)
  if (!resumen.data[0]) throw new ErrorDeDatos('No se encontró el bus o no tienes permiso para verlo.', 'no_encontrado')
  return { dias: dias.data, resumen: resumen.data[0] }
}

/** Solo el estado de cada día, sin los totales. `mes` es cualquier fecha de ese mes. */
export async function diasDelMes(vehiculoId: string, mes: string): Promise<DiaOperacion[]> {
  const { data, error } = await supabase.rpc('mes_operacion', { p_vehiculo: vehiculoId, p_mes: mes })
  if (error) throw traducirError(error)
  return data
}

/** La semana de un bus (de lunes a domingo) que contiene `fecha`, con su total y el del mes. */
export async function semanaDelBus(vehiculoId: string, fecha: string): Promise<FilaSemana[]> {
  const { data, error } = await supabase.rpc('semana_operacion', { p_vehiculo: vehiculoId, p_fecha: fecha })
  if (error) throw traducirError(error)
  return data
}

/** Anticipos y fondo separados en un mes ("2026-10"), por bus y en total. */
export async function apartadosDelMes(organizacionId: string, mes: string): Promise<FilaApartado[]> {
  const { data, error } = await supabase.rpc('apartados_mes', { p_org: organizacionId, p_mes: `${mes}-01` })
  if (error) throw traducirError(error)
  return data
}

/** El recibo vigente de un bus en un día, o null si no se ha registrado. */
export async function obtenerRecibo(vehiculoId: string, fecha: string): Promise<Recibo | null> {
  const { data: registro, error } = await supabase
    .from('registro_diario_detalle')
    .select(COLUMNAS_REGISTRO)
    .eq('vehiculo_id', vehiculoId)
    .eq('fecha_servicio', fecha)
    .maybeSingle()
  if (error) throw traducirError(error)
  if (!registro) return null

  const [lineas, cargas] = await Promise.all([
    traerTodo<LineaRecibo>(async (desde, hasta) => {
      const r = await supabase
        .from('registro_diario_linea')
        .select('id, concepto_id, sentido, valor, detalle', { count: 'exact' })
        .eq('registro_id', registro.id)
        .is('anulado_en', null)
        .order('created_at')
        .order('id')
        .range(desde, hasta)
      if (r.error) throw traducirError(r.error)
      return { filas: r.data, total: r.count ?? r.data.length }
    }),
    traerTodo<CargaRecibo>(async (desde, hasta) => {
      const r = await supabase
        .from('carga_combustible')
        .select('id, fecha_caja, valor, galones, km, pagado_con', { count: 'exact' })
        .eq('vehiculo_id', vehiculoId)
        .eq('fecha_servicio', fecha)
        .is('anulado_en', null)
        .order('created_at')
        .order('id')
        .range(desde, hasta)
      if (r.error) throw traducirError(r.error)
      return { filas: r.data, total: r.count ?? r.data.length }
    }),
  ])
  return { registro, lineas, cargas }
}

export type Sugerencias = { conductorId: string | null; alistada: number | null }

/** Valores para prellenar un recibo nuevo (RN-OPE-15): solo sugerencias, manda el papel. */
export async function sugerenciasRecibo(organizacionId: string, vehiculoId: string, fecha: string): Promise<Sugerencias> {
  const [asignacion, transportadora] = await Promise.all([
    supabase
      .from('asignacion_detalle')
      .select('conductor_id')
      .eq('organizacion_id', organizacionId)
      .eq('vehiculo_id', vehiculoId)
      .lte('fecha_inicio', fecha)
      .or(`fecha_fin.is.null,fecha_fin.gte.${fecha}`)
      .order('rol')
      .limit(1),
    supabase.rpc('transportadora_vigente', { p_vehiculo: vehiculoId, p_fecha: fecha }),
  ])
  if (asignacion.error) throw traducirError(asignacion.error)
  if (transportadora.error) throw traducirError(transportadora.error)

  let alistada: number | null = null
  if (transportadora.data) {
    const { data, error } = await supabase.rpc('parametro_vigente', {
      p_org: organizacionId,
      p_transportadora: transportadora.data,
      p_clave: 'alistada',
      p_fecha: fecha,
    })
    if (error) throw traducirError(error)
    alistada = data
  }
  return { conductorId: asignacion.data[0]?.conductor_id ?? null, alistada }
}

/** Dice si el recibo cuadra sin guardarlo. */
export async function calcularRecibo(datos: DatosRecibo): Promise<CuadreRecibo> {
  const { data, error } = await supabase.rpc('calcular_registro_diario', { p: datos })
  if (error) throw traducirError(error)
  if (!data[0]) throw new ErrorDeDatos('No se encontró el bus o no tienes permiso para verlo.', 'no_encontrado')
  return data[0]
}

export async function guardarRecibo(datos: DatosRecibo): Promise<void> {
  const { error } = await supabase.rpc('guardar_registro_diario', { p: datos })
  if (error) throw traducirError(error)
}

export async function aceptarDiferencia(registroId: string, motivo: string): Promise<void> {
  const { error } = await supabase.rpc('aceptar_diferencia', { p_id: registroId, p_motivo: motivo })
  if (error) throw traducirError(error)
}

export async function anularRecibo(registroId: string, motivo: string): Promise<void> {
  const { error } = await supabase.rpc('anular_registro_diario', { p_id: registroId, p_motivo: motivo })
  if (error) throw traducirError(error)
}
